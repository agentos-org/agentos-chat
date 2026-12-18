import { memo, useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import type { Completions, ModelInfo } from 'agentos-sdk-ts'
import Markdown from 'react-markdown'
import config from '../vitul.conf.json'
import { ChatImageError, maxChatImageBytes, maxChatImages, readChatImage, supportsChatImages, type ChatImage, type ChatImagePickerIssue } from './chat-attachments'
import { ChatComposer } from './ChatComposer'
import { FloatingMenu } from './FloatingMenu'
import { HistoryChatRow } from './HistoryChatRow'
import { HistoryDialog } from './HistoryDialog'
import { Icon } from './Icon'
import { ImagePreview } from './ImagePreview'
import { MessageActions } from './MessageActions'
import { MessageEditor } from './MessageEditor'
import { SettingsDialog } from './SettingsDialog'
import { sameModels } from './composer-model'
import {
  conversationTitle, loadAppearance, loadConnection, loadConversations, newId, recentContext,
  saveAppearance, saveConnection, saveConversations, savePendingReplies,
  type Appearance, type Message, type MessageImage, type PendingReply,
} from './chat-storage'
import { applyAppearance, getHostContext, subscribeHostContext } from './host-context'
import { loadChatImage, removeChatImages, storeChatImages } from './image-history'
import { createAgentOSClient } from './lib/agentos'
import { ChatGateway } from './lib/chat-gateway'

type Feedback = { text: string; error?: boolean }
type Connection = 'loading' | 'online' | 'offline'
type Run = { id: string; controller: AbortController; reply: Message; startedAt: number; stopping: boolean }
type RunControl = { id: string; controller: AbortController; discarded: boolean }
type ImageDraft = { images: ChatImage[]; loading: boolean }
type HistoryAction = { id: string; kind: 'rename' | 'delete' }
type MessageEdit = { messageId: string; images: ChatImage[] | 'loading' | 'missing' }

const assistantPrompt = 'You are the AgentOS Chat assistant. Answer the user clearly and use Markdown when helpful.'
const pendingSaveDelayMs = 400
const noMessages: readonly Message[] = []
const noImages: ChatImage[] = []
const imageSizeMb = maxChatImageBytes / 1024 ** 2
const native = '__TAURI_INTERNALS__' in window
const nativeMac = native && navigator.platform.startsWith('Mac')
const nativeWindows = native && navigator.platform.startsWith('Win')

const copy = {
  zh: {
    history: '历史会话', historyEmpty: '还没有会话', newChat: '新建聊天', openHistory: '打开会话列表',
    closeHistory: '关闭会话列表', welcome: '有什么可以帮你？', assistant: 'AI 助手', you: '你',
    transcript: '聊天记录', running: '正在执行', processed: '已处理', stopping: '正在停止', halted: '已停止', failed: '回复中断',
    reasoning: '推理过程', stopped: '已停止生成。', emptyReply: '模型没有返回文字，请重试。',
    offline: 'AgentOS 未连接', online: 'AgentOS 已连接', loading: '正在连接 AgentOS', settings: '设置', reconnect: '重新连接 AgentOS',
    imageLimit: `每条消息最多添加 ${maxChatImages} 张图片。`, imageSize: `每张图片不能超过 ${imageSizeMb} MB。`,
    imageError: '部分图片无法读取，请选择支持的图片文件。', imageMissing: '图片无法显示',
    previewImage: '预览图片', imageTitle: '[图片]',
    editImagesMissing: '原消息的图片无法读取。', editImagesUnsupported: '请选择支持图片的模型来重新发送。',
    window: '窗口操作', minimize: '最小化', maximize: '最大化或还原', close: '关闭窗口',
  },
  en: {
    history: 'Chat history', historyEmpty: 'No conversations yet', newChat: 'New chat', openHistory: 'Open conversations',
    closeHistory: 'Close conversations', welcome: 'How can I help?', assistant: 'AI assistant', you: 'You',
    transcript: 'Conversation', running: 'Running', processed: 'Processed', stopping: 'Stopping', halted: 'Stopped', failed: 'Reply interrupted',
    reasoning: 'Reasoning', stopped: 'Generation stopped.', emptyReply: 'The model returned no text. Try again.',
    offline: 'AgentOS offline', online: 'AgentOS connected', loading: 'Connecting to AgentOS', settings: 'Settings', reconnect: 'Reconnect to AgentOS',
    imageLimit: `You can attach up to ${maxChatImages} images per message.`, imageSize: `Images must be ${imageSizeMb} MB or less.`,
    imageError: 'Some images could not be read. Choose a supported image file.', imageMissing: 'Image unavailable',
    previewImage: 'Preview image', imageTitle: '[Image]',
    editImagesMissing: 'Could not read the original message’s images.', editImagesUnsupported: 'Choose a model that supports images to resend.',
    window: 'Window controls', minimize: 'Minimize', maximize: 'Maximize or restore', close: 'Close window',
  },
}

function App() {
  const { locale } = useSyncExternalStore(subscribeHostContext, getHostContext)
  const chinese = locale === 'zh-CN'
  const t = chinese ? copy.zh : copy.en
  const [chats, setChats] = useState(loadConversations)
  const [emptyId, setEmptyId] = useState(newId)
  const [activeId, setActiveId] = useState(() => chats[0]?.id ?? emptyId)
  const [drafts, setDrafts] = useState<Record<string, string>>({})
  const [imageDrafts, setImageDrafts] = useState<Record<string, ImageDraft>>({})
  const [preferences, setPreferences] = useState(loadConnection)
  const [appearance, setAppearance] = useState(loadAppearance)
  const [attempt, setAttempt] = useState(0)
  const [connection, setConnection] = useState<Connection>('loading')
  const [modelConnection, setModelConnection] = useState<Connection>('loading')
  const [models, setModels] = useState<ModelInfo[]>([])
  const [feedback, setFeedback] = useState<Record<string, Feedback | undefined>>({})
  const [completions, setCompletions] = useState<Record<string, Completions | undefined>>({})
  const [runs, setRuns] = useState<Record<string, Run | undefined>>({})
  const [imagePreview, setImagePreview] = useState<{ src: string; name: string }>()
  const [messageEdit, setMessageEdit] = useState<MessageEdit>()
  const [historyAction, setHistoryAction] = useState<HistoryAction>()
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [drawerOpen, setDrawerOpen] = useState(false)
  // Each conversation can have at most one reply in flight, but different conversations reply concurrently.
  const controls = useRef(new Map<string, RunControl>())
  const pendingReplies = useRef<Record<string, PendingReply>>({})
  const pendingSave = useRef<number>(undefined)
  const closing = useRef(false)
  const modelRequest = useRef(0)
  const modelsLoaded = useRef(false)
  const imageReads = useRef(new Set<string>())
  const newChatButton = useRef<HTMLButtonElement>(null)
  const log = useRef<HTMLDivElement>(null)
  const workspace = useRef<HTMLElement>(null)
  const nearEnd = useRef(true)

  const gateway = useMemo(() => new ChatGateway(createAgentOSClient(preferences.endpoint), config.identifier), [preferences.endpoint, attempt])
  const loadTools = useCallback(() => gateway.tools(), [gateway])
  // Opening the model picker reloads the catalog. The previous list stays visible and is replaced in place.
  const refreshModels = useCallback(async () => {
    if (connection !== 'online') return
    const request = ++modelRequest.current
    try {
      const available = await gateway.models()
      if (request !== modelRequest.current) return
      modelsLoaded.current = true
      setModels(previous => sameModels(previous, available) ? previous : available)
      setModelConnection('online')
    } catch {
      // Keep showing the last known catalog; only report a failure when nothing has been loaded yet.
      if (request === modelRequest.current && !modelsLoaded.current) setModelConnection('offline')
    }
  }, [gateway, connection])
  const messages = chats.find(chat => chat.id === activeId)?.messages ?? noMessages
  const activeRun = runs[activeId]
  const replying = Object.keys(runs).length > 0
  const selectedModel = models.find(model => model.id === preferences.modelId)
  const historyTarget = historyAction && chats.find(chat => chat.id === historyAction.id)
  const supportsImages = supportsChatImages(selectedModel)
  const draft = drafts[activeId] ?? ''
  const images = imageDrafts[activeId]?.images ?? noImages
  const readingImages = imageDrafts[activeId]?.loading ?? false
  const canGenerate = connection === 'online' && modelConnection === 'online'
  let lastUserIndex = messages.length - 1
  while (lastUserIndex >= 0 && messages[lastUserIndex].role !== 'user') lastUserIndex--
  const lastUserMessage = messages[lastUserIndex]
  const edit = messageEdit?.messageId === lastUserMessage?.id ? messageEdit : undefined
  const editImages = Array.isArray(edit?.images) ? edit.images : undefined
  const editError = edit?.images === 'missing' ? t.editImagesMissing
    : canGenerate && lastUserMessage?.images?.length && !supportsImages ? t.editImagesUnsupported : undefined
  const editCanSend = canGenerate && editImages !== undefined && !editError

  const flushPendingReplies = useCallback(() => {
    window.clearTimeout(pendingSave.current)
    pendingSave.current = undefined
    savePendingReplies(pendingReplies.current)
  }, [])

  function schedulePendingSave() {
    pendingSave.current ??= window.setTimeout(flushPendingReplies, pendingSaveDelayMs)
  }

  useEffect(() => {
    saveConversations(chats)
    // A run record is only dropped once its reply is part of the saved conversation, so a reload
    // in between still finds either the record or the saved reply.
    let settled = false
    for (const [id, { reply }] of Object.entries(pendingReplies.current)) {
      if (chats.some(chat => chat.id === id && chat.messages.some(message => message.id === reply.id))) {
        delete pendingReplies.current[id]
        settled = true
      }
    }
    if (settled) flushPendingReplies()
  }, [chats, flushPendingReplies])
  useEffect(() => saveConnection(preferences), [preferences])
  useEffect(() => {
    const activeControls = controls.current
    return () => {
      for (const control of activeControls.values()) control.controller.abort()
    }
  }, [])

  // A reload or shutdown skips React cleanup, so replies that are still streaming are written out here.
  useEffect(() => {
    function flushWhenHidden() {
      if (document.visibilityState === 'hidden') flushPendingReplies()
    }

    // Closing the page cuts the reply stream. That transport error says nothing about the reply itself,
    // so from here on the run records must be kept for the next load to restore.
    function flushOnClose() {
      closing.current = true
      flushPendingReplies()
    }

    function reopened(event: PageTransitionEvent) {
      if (event.persisted) closing.current = false
    }

    window.addEventListener('pagehide', flushOnClose)
    window.addEventListener('beforeunload', flushOnClose)
    window.addEventListener('pageshow', reopened)
    document.addEventListener('visibilitychange', flushWhenHidden)
    return () => {
      window.removeEventListener('pagehide', flushOnClose)
      window.removeEventListener('beforeunload', flushOnClose)
      window.removeEventListener('pageshow', reopened)
      document.removeEventListener('visibilitychange', flushWhenHidden)
      window.clearTimeout(pendingSave.current)
      pendingSave.current = undefined
    }
  }, [flushPendingReplies])

  useEffect(() => {
    const root = document.documentElement
    const menuNavigationKeys = ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Home', 'End']

    function showKeyboardFocus(event: KeyboardEvent) {
      if (event.isComposing) return
      const key = event.key
      const target = event.target instanceof Element ? event.target : null
      const navigatingMenu = menuNavigationKeys.includes(key) && target?.closest('[role="menu"], [role="tablist"]')
      const openingMenu = (key === 'ArrowUp' || key === 'ArrowDown') && target?.closest('[aria-haspopup="menu"]')
      const activatingControl = (key === 'Enter' || key === ' ') && target?.closest('button, a[href]')
      if (key === 'Tab' || navigatingMenu || openingMenu || activatingControl) root.setAttribute('data-keyboard-focus', '')
    }

    function hideKeyboardFocus() {
      root.removeAttribute('data-keyboard-focus')
    }

    document.addEventListener('keydown', showKeyboardFocus, true)
    document.addEventListener('pointerdown', hideKeyboardFocus, true)
    return () => {
      document.removeEventListener('keydown', showKeyboardFocus, true)
      document.removeEventListener('pointerdown', hideKeyboardFocus, true)
      hideKeyboardFocus()
    }
  }, [])

  useEffect(() => {
    let current = true
    let timer: number | undefined
    // A new gateway always starts with an unloaded catalog and ignores answers to older requests.
    modelsLoaded.current = false
    modelRequest.current++

    async function check() {
      try {
        await gateway.checkConnection()
        if (!current) return
        setConnection('online')
        if (!modelsLoaded.current) {
          const request = ++modelRequest.current
          try {
            const available = await gateway.models()
            if (!current || request !== modelRequest.current) return
            modelsLoaded.current = true
            setModels(previous => sameModels(previous, available) ? previous : available)
            setModelConnection('online')
          } catch {
            if (current && request === modelRequest.current) setModelConnection('offline')
          }
        }
      } catch {
        if (!current) return
        modelsLoaded.current = false
        modelRequest.current++
        setConnection('offline')
        setModelConnection('loading')
        setModels(previous => previous.length ? [] : previous)
      } finally {
        if (current) timer = window.setTimeout(check, 15_000)
      }
    }

    void check()
    return () => {
      current = false
      window.clearTimeout(timer)
    }
  }, [gateway])

  useLayoutEffect(() => {
    nearEnd.current = true
    scrollToEnd()
  }, [activeId])

  useLayoutEffect(() => {
    if (nearEnd.current) scrollToEnd()
  }, [messages, activeRun])

  function scrollToEnd() {
    if (log.current) log.current.scrollTop = log.current.scrollHeight
  }

  function selectChat(id: string) {
    if (id !== activeId) setMessageEdit(undefined)
    setActiveId(id)
    setDrawerOpen(false)
    if (id !== activeId || !edit) focusComposer()
  }

  function focusComposer() {
    requestAnimationFrame(() => workspace.current?.querySelector<HTMLTextAreaElement>('.composer-entry textarea')?.focus())
  }

  function previewImage(src: string, name: string, trigger: HTMLButtonElement) {
    trigger.focus({ preventScroll: true })
    setImagePreview({ src, name })
  }

  function renameChat(id: string, title: string) {
    setChats(list => list.map(chat => chat.id === id ? { ...chat, title } : chat))
    setHistoryAction(undefined)
  }

  function deleteChat(id: string) {
    const index = chats.findIndex(chat => chat.id === id)
    if (index < 0) return

    discardReply(id)
    gateway.resetSession(id)
    imageReads.current.delete(id)
    setDrafts(current => withoutConversation(current, id))
    setImageDrafts(current => withoutConversation(current, id))
    setFeedback(current => withoutConversation(current, id))
    setCompletions(current => withoutConversation(current, id))
    setChats(list => list.filter(chat => chat.id !== id))
    setHistoryAction(undefined)

    const imageIds = chats[index].messages.flatMap(message => message.images?.map(image => image.id) ?? [])
    void removeChatImages(imageIds).catch(error => console.warn('Could not remove saved chat images.', error))

    if (activeId === id) selectChat(chats[index + 1]?.id ?? chats[index - 1]?.id ?? emptyId)
    else requestAnimationFrame(() => newChatButton.current?.focus())
  }

  function discardReply(id: string) {
    // A discarded reply must not be restored after a reload.
    if (pendingReplies.current[id]) {
      delete pendingReplies.current[id]
      flushPendingReplies()
    }
    const control = controls.current.get(id)
    if (!control) return
    control.discarded = true
    controls.current.delete(id)
    setRuns(current => withoutConversation(current, id))
    control.controller.abort()
  }

  function append(id: string, message: Message) {
    const updatedAt = Date.now()
    setChats(list => {
      const current = list.find(chat => chat.id === id)
      return [
        { ...current, id, updatedAt, messages: [...(current?.messages ?? []), message] },
        ...list.filter(chat => chat.id !== id),
      ]
    })
  }

  function addImages(files: File[], pickerIssue?: ChatImagePickerIssue) {
    const id = activeId
    if (!supportsImages || imageReads.current.has(id) || (!files.length && !pickerIssue)) return
    const slots = maxChatImages - images.length
    if (slots <= 0) {
      setFeedback(current => ({ ...current, [id]: { text: t.imageLimit, error: true } }))
      return
    }

    const pickerMessage = pickerIssue && {
      'too-large': t.imageSize, unreadable: t.imageError, limit: t.imageLimit,
    }[pickerIssue]
    if (!files.length) {
      if (pickerMessage) setFeedback(current => ({ ...current, [id]: { text: pickerMessage, error: true } }))
      return
    }

    imageReads.current.add(id)
    setImageDrafts(current => ({ ...current, [id]: { images, loading: true } }))
    setFeedback(current => ({ ...current, [id]: undefined }))
    void Promise.allSettled(files.slice(0, slots).map(readChatImage)).then(results => {
      if (!imageReads.current.delete(id)) return
      const added = results.flatMap(result => result.status === 'fulfilled' ? [result.value] : [])
      const failed = results.find(result => result.status === 'rejected')
      const error = failed?.reason
      const oversized = pickerIssue === 'too-large' || (error instanceof ChatImageError && error.code === 'too-large')
      const text = oversized ? t.imageSize
        : failed || pickerIssue === 'unreadable' ? t.imageError : files.length > slots ? t.imageLimit : pickerMessage
      setImageDrafts(current => ({ ...current, [id]: { images: [...(current[id]?.images ?? []), ...added], loading: false } }))
      if (text) setFeedback(current => ({ ...current, [id]: { text, error: true } }))
    })
  }

  function removeImage(imageId: string) {
    setImageDrafts(current => {
      const entry = current[activeId]
      if (!entry) return current
      return { ...current, [activeId]: { ...entry, images: entry.images.filter(image => image.id !== imageId) } }
    })
  }

  function editLastMessage(message: Message) {
    const attachments = message.images ?? []
    const requested: MessageEdit = { messageId: message.id, images: attachments.length ? 'loading' : noImages }
    setMessageEdit(requested)
    if (!attachments.length) return
    void Promise.all(attachments.map(image => loadChatImage(image.id))).then(loaded => {
      const images = loaded.filter((image): image is ChatImage => Boolean(image?.dataUrl))
      setMessageEdit(current => current === requested
        ? { ...requested, images: images.length === attachments.length ? images : 'missing' }
        : current)
    })
  }

  function cancelMessageEdit() {
    setMessageEdit(undefined)
    requestAnimationFrame(() => workspace.current?.querySelector<HTMLButtonElement>('.message-edit-action')?.focus({ preventScroll: true }))
  }

  function resendMessage(text: string) {
    const question = text.trim()
    if (!editCanSend || !editImages || (!question && !editImages.length)) return

    const id = activeId
    const previous = messages.slice(0, lastUserIndex)
    const replacement = { ...lastUserMessage, text: question }
    const updatedAt = Date.now()
    discardReply(id)
    gateway.resetSession(id)
    setChats(list => {
      const current = list.find(chat => chat.id === id)
      if (!current) return list
      return [
        { ...current, updatedAt, messages: [...previous, replacement] },
        ...list.filter(chat => chat.id !== id),
      ]
    })
    setMessageEdit(undefined)
    setCompletions(current => withoutConversation(current, id))
    startReply(id, question, editImages, previous)
    focusComposer()
  }

  function send() {
    const question = draft.trim()
    if ((!question && !images.length) || (images.length && !supportsImages) || readingImages ||
      controls.current.has(activeId) || edit || !canGenerate) return

    const id = activeId
    if (id === emptyId) setEmptyId(newId())
    setDrafts(current => ({ ...current, [id]: '' }))
    setImageDrafts(current => current[id] ? { ...current, [id]: { images: [], loading: false } } : current)
    storeChatImages(images)
    append(id, {
      id: newId(), role: 'user', text: question,
      ...(images.length ? { images: images.map(({ id, name }) => ({ id, name })) } : {}),
    })
    startReply(id, question, images, messages)
  }

  function startReply(id: string, question: string, images: ChatImage[], previous: readonly Message[]) {
    const controller = new AbortController()
    const { signal } = controller
    const startedAt = Date.now()
    const reply: Message = { id: newId(), role: 'assistant', text: '' }
    const control: RunControl = { id, controller, discarded: false }
    controls.current.set(id, control)
    // Write the run record before anything is generated so even a reload before the first chunk is recoverable.
    pendingReplies.current[id] = { reply, startedAt }
    flushPendingReplies()
    nearEnd.current = true
    setFeedback(current => ({ ...current, [id]: undefined }))
    setRuns(current => ({ ...current, [id]: { id, controller, reply: { ...reply }, startedAt, stopping: false } }))

    function updateReply() {
      schedulePendingSave()
      setRuns(current => {
        const run = current[id]
        return run?.controller === controller ? { ...current, [id]: { ...run, reply: { ...reply } } } : current
      })
    }

    void gateway.generate({
      prompt: assistantPrompt,
      question,
      images,
      signal,
      modelId: selectedModel?.id ?? '',
      supportsToolCall: selectedModel?.capabilities.tool_call,
      sessionKey: id,
      previousConversation: recentContext(previous),
      onText: text => {
        if (signal.aborted) return
        reply.text = text
        updateReply()
      },
      onReasoning: text => {
        if (signal.aborted) return
        reply.reasoning = text
        updateReply()
      },
      onCompletions: value => {
        if (control.discarded) return
        setCompletions(current => {
          const previous = current[id]
          if (!value.usage && previous?.usage && (!value.model || value.model === previous.model)) return current
          return { ...current, [id]: value }
        })
      },
    }).then(text => {
      if (control.discarded) return
      if (text) reply.text = text
      if (!reply.text.trim()) setFeedback(current => ({ ...current, [id]: { text: t.emptyReply } }))
    }).catch((error: unknown) => {
      if (control.discarded) return
      const stopped = signal.aborted && error === signal.reason
      reply.outcome = stopped ? 'stopped' : 'failed'
      const text = stopped ? t.stopped : error instanceof Error ? error.message : String(error)
      setFeedback(current => ({ ...current, [id]: { text, error: !stopped } }))
    }).finally(() => {
      const keep = !control.discarded && Boolean(reply.text.trim() || reply.reasoning?.trim())
      if (keep) append(id, { ...reply, durationMs: Date.now() - startedAt })
      if (controls.current.get(id) === control) {
        controls.current.delete(id)
        setRuns(current => withoutConversation(current, id))
      }
      // A reply that is kept leaves its run record to the conversation save effect. One that produced
      // nothing has nothing to restore, so its record goes right away, unless the stream only ended
      // because the page is closing: then the record is what keeps the turn from coming back blank.
      if (!keep && !closing.current && pendingReplies.current[id]?.reply === reply) {
        delete pendingReplies.current[id]
        flushPendingReplies()
      }
    })
  }

  function stop() {
    if (!activeRun || activeRun.stopping) return
    const id = activeId
    const { controller } = activeRun
    setRuns(current => {
      const run = current[id]
      return run?.controller === controller ? { ...current, [id]: { ...run, stopping: true } } : current
    })
    controller.abort()
  }

  function reconnect() {
    if (controls.current.size) return
    modelsLoaded.current = false
    modelRequest.current++
    setConnection('loading')
    setModelConnection('loading')
    setModels([])
    setCompletions({})
    setAttempt(value => value + 1)
  }

  function changeAppearance(next: Appearance) {
    setAppearance(next)
    applyAppearance(next)
    saveAppearance(next)
  }

  function pickModel(modelId: string) {
    if (modelId === preferences.modelId) return
    setCompletions({})
    setPreferences(previous => ({ ...previous, modelId }))
  }

  const transcript = activeRun ? [...messages, activeRun.reply] : messages
  return (
    <div className={['chat-layout', nativeMac && 'native-mac', nativeWindows && 'native-windows', drawerOpen && 'sidebar-open'].filter(Boolean).join(' ')}>
      {drawerOpen && <button className="sidebar-scrim" type="button" onClick={() => setDrawerOpen(false)} aria-label={t.closeHistory} />}
      <aside id="conversations" className="chat-sidebar" aria-label={t.history}>
        {native && <div className="sidebar-drag-region" data-tauri-drag-region aria-hidden="true" />}
        <div className="sidebar-top">
          <button ref={newChatButton} type="button" className="new-chat" onClick={() => selectChat(emptyId)}><Icon name="add" />{t.newChat}</button>
        </div>
        <section className="history" aria-labelledby="history-title">
          <h2 id="history-title">{t.history}</h2>
          {chats.length ? <ul>
            {chats.map(chat => <li key={chat.id}>
              <HistoryChatRow title={conversationTitle(chat, t.imageTitle) || t.newChat} selected={chat.id === activeId}
                running={Boolean(runs[chat.id])} chinese={chinese} onSelect={() => selectChat(chat.id)}
                onRename={() => setHistoryAction({ id: chat.id, kind: 'rename' })}
                onDelete={() => setHistoryAction({ id: chat.id, kind: 'delete' })} />
            </li>)}
          </ul> : <p className="history-empty">{t.historyEmpty}</p>}
        </section>
        <SidebarControls labels={t} connection={connection} busy={replying}
          onSettings={() => setSettingsOpen(true)} onReconnect={reconnect} />
      </aside>

      <main className="chat-workspace" ref={workspace}>
        {native && <div className="workspace-drag-region" data-tauri-drag-region aria-hidden="true" />}
        <button type="button" className="icon-button sidebar-toggle" aria-label={drawerOpen ? t.closeHistory : t.openHistory}
          aria-controls="conversations" aria-expanded={drawerOpen} onClick={() => setDrawerOpen(value => !value)}>
          <Icon name="sidebar" />
        </button>
        {nativeWindows && <WindowControls labels={t} />}
        <div className="transcript" role="region" aria-label={t.transcript} ref={log} onScroll={event => {
          const element = event.currentTarget
          nearEnd.current = element.scrollHeight - element.scrollTop - element.clientHeight < 72
        }}>
          {transcript.length === 0 ? (
            <div className="welcome">
              <div className="welcome-icon"><Icon name="chatFilled" /></div>
              <h1>{t.welcome}</h1>
            </div>
          ) : (
            <div className="transcript-content">
              {transcript.map(message => {
                if (message.role === 'user') {
                  const isEditing = edit?.messageId === message.id
                  const canEdit = message.id === lastUserMessage?.id
                  const attachments = message.images?.length ? <div className="message-images">
                    {message.images.map(image => <SentImage image={image} fallback={t.imageMissing} key={image.id}
                      previewLabel={t.previewImage} onPreview={previewImage}
                      onLoad={() => { if (nearEnd.current) scrollToEnd() }} />)}
                  </div> : undefined

                  return <div className="message-item" data-role="user" data-editing={isEditing || undefined} key={message.id}>
                    {isEditing ? <MessageEditor text={message.text} chinese={chinese} canSend={editCanSend}
                      pending={edit?.images === 'loading'} error={editError} onCancel={cancelMessageEdit} onSend={resendMessage}>
                      {attachments}
                    </MessageEditor> : <>
                      <article className="chat-message user-message" aria-label={t.you}>
                        {attachments}
                        {message.text && <div>{message.text}</div>}
                      </article>
                      {(message.text.trim() || canEdit) && <MessageActions text={message.text} chinese={chinese}
                        onEdit={canEdit ? () => editLastMessage(message) : undefined} />}
                    </>}
                  </div>
                }

                return <div className="assistant-turn" key={message.id}>
                  {(message.id === activeRun?.reply.id || message.durationMs !== undefined || message.reasoning?.trim()) &&
                    <ReplyProcess labels={t} chinese={chinese} message={message}
                      active={message.id === activeRun?.reply.id ? activeRun : undefined} />}
                  {message.text.trim() && <div className="message-item" data-role="assistant">
                    <article className="chat-message assistant-message" aria-label={t.assistant}>
                      <div className="assistant-icon"><Icon name="chatFilled" /></div>
                      <ReplyMarkdown text={message.text} />
                    </article>
                    <MessageActions text={message.text} chinese={chinese} />
                  </div>}
                </div>
              })}
            </div>
          )}
        </div>
        <ChatComposer key={activeId} chinese={chinese} draft={draft} editingMessage={Boolean(edit)}
          running={Boolean(activeRun)}
          stopping={Boolean(activeRun?.stopping)} connection={connection} modelConnection={modelConnection} feedback={feedback[activeId]}
          models={models} selected={selectedModel} completions={completions[activeId]}
          supportsImages={supportsImages} readingImages={readingImages} images={images} onAddImages={addImages} onRemoveImage={removeImage}
          onPreviewImage={previewImage}
          onDraft={value => setDrafts(current => ({ ...current, [activeId]: value }))}
          onSend={send} onStop={stop} onPickModel={pickModel} onOpenModels={refreshModels} onRetry={replying ? undefined : reconnect} />
      </main>
      {imagePreview && <ImagePreview image={imagePreview} chinese={chinese} onClose={() => setImagePreview(undefined)} />}
      {historyAction && historyTarget && <HistoryDialog kind={historyAction.kind} chinese={chinese}
        title={conversationTitle(historyTarget, t.imageTitle) || t.newChat} onClose={() => setHistoryAction(undefined)}
        onRename={title => renameChat(historyTarget.id, title)} onDelete={() => deleteChat(historyTarget.id)} />}
      {settingsOpen && <SettingsDialog chinese={chinese} appearance={appearance} loadTools={loadTools}
        onAppearance={changeAppearance} onClose={() => setSettingsOpen(false)} />}
    </div>
  )
}

function withoutConversation<T>(values: Record<string, T>, id: string) {
  if (!Object.hasOwn(values, id)) return values
  const next = { ...values }
  delete next[id]
  return next
}

function SentImage({ image, fallback, previewLabel, onLoad, onPreview }: {
  image: MessageImage
  fallback: string
  previewLabel: string
  onLoad: () => void
  onPreview: (src: string, name: string, trigger: HTMLButtonElement) => void
}) {
  const [url, setUrl] = useState<string | null>()
  useEffect(() => {
    let current = true
    void loadChatImage(image.id).then(result => {
      if (current) setUrl(result?.dataUrl ?? null)
    })
    return () => { current = false }
  }, [image.id])

  if (url === undefined) return null
  if (!url) return <span className="message-image-fallback" title={fallback}>{image.name}</span>
  return <button type="button" className="image-preview-trigger message-image-thumbnail"
    aria-label={`${previewLabel} ${image.name}`.trim()} title={image.name}
    onClick={event => onPreview(url, image.name, event.currentTarget)}>
    <img src={url} alt={image.name} decoding="async" onLoad={onLoad} onError={() => setUrl(null)} />
  </button>
}

type Labels = (typeof copy)['en'] | (typeof copy)['zh']

const ReplyMarkdown = memo(function ReplyMarkdown({ text, className }: { text: string; className?: string }) {
  return <div className={className ? `markdown ${className}` : 'markdown'}>
    <Markdown skipHtml disallowedElements={['img']} components={{
      a: ({ href, children }) => <a href={href} target="_blank" rel="noreferrer">{children}</a>,
    }}>{text}</Markdown>
  </div>
})

function ReplyProcess({ labels, chinese, message, active }: {
  labels: Labels
  chinese: boolean
  message: Message
  active?: Run
}) {
  const [now, setNow] = useState(Date.now)
  const [preference, setPreference] = useState<{ running: boolean; expanded: boolean }>()
  const id = useId()
  const startedAt = active?.startedAt
  const running = startedAt !== undefined
  const expanded = preference?.running === running ? preference.expanded : running
  const reasoning = message.reasoning?.trim()

  useEffect(() => {
    if (startedAt === undefined) return
    const timer = window.setInterval(() => setNow(Date.now()), 1000)
    return () => window.clearInterval(timer)
  }, [startedAt])

  const duration = running ? now - startedAt : message.durationMs
  const seconds = duration === undefined ? undefined : Math.max(0, Math.round(duration / 1000))
  const elapsed = seconds === undefined ? '' : seconds < 60 ? (chinese ? `${seconds} 秒` : `${seconds}s`)
    : chinese ? `${Math.floor(seconds / 60)} 分 ${seconds % 60} 秒` : `${Math.floor(seconds / 60)}m ${seconds % 60}s`
  const status = active ? (active.stopping ? labels.stopping : labels.running)
    : message.outcome === 'stopped' ? labels.halted : message.outcome === 'failed' ? labels.failed : labels.processed
  const caption = <>
    {running && <span className="reply-process-spinner" aria-hidden="true" />}
    <span role={running ? 'status' : undefined}>{status}</span>
    {elapsed && <span className="reply-process-time">{elapsed}</span>}
  </>

  return <div className="reply-process">
    <div className="reply-process-heading">
      {reasoning ? <button type="button" className="reply-process-caption reply-process-toggle" title={labels.reasoning}
        aria-expanded={expanded} aria-controls={id} onClick={() => setPreference({ running, expanded: !expanded })}>
        {caption}<Icon name="dropdown" />
      </button> : <div className="reply-process-caption">{caption}</div>}
      <span className="reply-process-rule" aria-hidden="true" />
    </div>
    {reasoning && <div id={id} hidden={!expanded} role="region" aria-label={labels.reasoning}>
      {expanded && <ReplyMarkdown text={reasoning} className="reply-process-content" />}
    </div>}
  </div>
}

function SidebarControls({ labels, connection, busy, onSettings, onReconnect }: {
  labels: Labels
  connection: Connection
  busy: boolean
  onSettings: () => void
  onReconnect: () => void
}) {
  const [menuOpen, setMenuOpen] = useState(false)
  const trigger = useRef<HTMLButtonElement>(null)
  const id = useId()
  const label = labels[connection]

  return (
    <div className="sidebar-footer">
      <button type="button" className="sidebar-settings" onClick={onSettings}>
        <Icon name="settings" />{labels.settings}
      </button>
      <button ref={trigger} type="button" className="connection-trigger" aria-label={label} title={label}
        aria-haspopup="menu" aria-expanded={menuOpen} aria-controls={menuOpen ? id : undefined}
        onClick={() => setMenuOpen(open => !open)} onKeyDown={event => {
          if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return
          event.preventDefault()
          setMenuOpen(true)
        }}>
        <span className={`connection-dot ${connection}`} aria-hidden="true" />
      </button>
      <FloatingMenu anchor={trigger} open={menuOpen} onClose={() => setMenuOpen(false)} id={id} label={label} side="top" align="end">
        <button type="button" className="floating-menu-action" role="menuitem" tabIndex={-1} disabled={busy} onClick={() => {
          setMenuOpen(false)
          trigger.current?.focus()
          onReconnect()
        }}>
          <Icon name="refresh" /><span>{labels.reconnect}</span>
        </button>
      </FloatingMenu>
    </div>
  )
}

function WindowControls({ labels }: { labels: Labels }) {
  function action(command: string) {
    const internals = (window as Window & { __TAURI_INTERNALS__?: { invoke: (command: string, args: object) => Promise<unknown> } }).__TAURI_INTERNALS__
    void internals?.invoke(`plugin:window|${command}`, {}).catch(console.error)
  }

  return (
    <div className="window-controls" role="group" aria-label={labels.window}>
      <button type="button" aria-label={labels.minimize} title={labels.minimize} onClick={() => action('minimize')}>–</button>
      <button type="button" aria-label={labels.maximize} title={labels.maximize} onClick={() => action('toggle_maximize')}>□</button>
      <button type="button" aria-label={labels.close} title={labels.close} onClick={() => action('close')}><Icon name="close" /></button>
    </div>
  )
}

export default App

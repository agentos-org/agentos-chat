import { useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react'
import type { Completions, ModelInfo } from 'agentos-sdk-ts'
import { chatImageAccept, maxChatImages, type ChatImage, type ChatImagePickerIssue } from './chat-attachments'
import { Icon } from './Icon'
import { ModelPicker } from './ModelPicker'

const copy = {
  zh: {
    placeholder: '发送消息…', send: '发送', stop: '停止生成',
    loading: '正在连接 AgentOS…', offline: '无法连接 AgentOS', modelsOffline: '无法加载模型', retry: '重试',
    attach: '添加图片', remove: '移除', reading: '正在读取图片…', full: `已添加 ${maxChatImages} 张图片`,
    preview: '预览图片',
    unsupportedImages: '当前模型不支持图片。请选择支持图片的模型，或移除附件。',
  },
  en: {
    placeholder: 'Message AgentOS…', send: 'Send', stop: 'Stop generating',
    loading: 'Connecting to AgentOS…', offline: 'Could not connect to AgentOS', modelsOffline: 'Could not load models', retry: 'Retry',
    attach: 'Add images', remove: 'Remove', reading: 'Reading images…', full: `${maxChatImages} images attached`,
    preview: 'Preview image',
    unsupportedImages: 'Choose a model that supports images, or remove the attachments.',
  },
}

interface Props {
  chinese: boolean
  draft: string
  editingMessage: boolean
  running: boolean
  stopping: boolean
  connection: 'loading' | 'online' | 'offline'
  modelConnection: 'loading' | 'online' | 'offline'
  feedback?: { text: string; error?: boolean }
  models: readonly ModelInfo[]
  selected?: ModelInfo
  completions?: Completions
  supportsImages: boolean
  readingImages: boolean
  images: readonly ChatImage[]
  onAddImages: (files: File[], pickerIssue?: ChatImagePickerIssue) => void
  onRemoveImage: (id: string) => void
  onPreviewImage: (src: string, name: string, trigger: HTMLButtonElement) => void
  onDraft: (value: string) => void
  onSend: () => void
  onStop: () => void
  onPickModel: (id: string) => void
  onOpenModels: () => void
  onRetry?: () => void
}

interface NativeImageSelection {
  files: { name: string; data: string }[]
  issue?: ChatImagePickerIssue
}

export function ChatComposer({ chinese, draft, editingMessage, running, stopping, connection, modelConnection, feedback,
  models, selected, completions, supportsImages, readingImages, images, onAddImages, onRemoveImage, onPreviewImage,
  onDraft, onSend, onStop, onPickModel, onOpenModels, onRetry }: Props) {
  const t = chinese ? copy.zh : copy.en
  const composing = useRef(false)
  const fileInput = useRef<HTMLInputElement>(null)
  const picking = useRef(false)
  const addSelectedImages = useRef(onAddImages)
  const [pickingImages, setPickingImages] = useState(false)
  const catalog = connection === 'online' ? modelConnection : connection
  const imageMismatch = images.length > 0 && catalog === 'online' && !supportsImages
  const canSend = catalog === 'online' && !editingMessage && !running && !readingImages && !pickingImages && !imageMismatch &&
    Boolean(draft.trim() || images.length)
  const imageLimitReached = images.length >= maxChatImages
  const offline = connection === 'offline'
  const canRetry = catalog === 'offline' && !running && Boolean(onRetry)
  const issue = offline ? t.offline : catalog === 'offline' ? t.modelsOffline : imageMismatch ? t.unsupportedImages
    : readingImages ? t.reading
    : feedback?.text || (connection === 'loading' ? t.loading : '')
  const hasError = catalog === 'offline' || imageMismatch || (connection === 'online' && !readingImages && Boolean(feedback?.error))

  useLayoutEffect(() => {
    addSelectedImages.current = onAddImages
  }, [onAddImages])

  useLayoutEffect(() => () => { picking.current = false }, [])

  async function pickImages() {
    const tauri = (window as Window & {
      __TAURI_INTERNALS__?: { invoke: (command: string, args: { limit: number }) => Promise<NativeImageSelection> }
    }).__TAURI_INTERNALS__
    if (!tauri || !navigator.platform.startsWith('Mac')) {
      fileInput.current?.click()
      return
    }

    // The macOS Wry open panel does not apply the HTML file input's accept filter.
    if (picking.current) return
    picking.current = true
    setPickingImages(true)
    try {
      const selection = await tauri.invoke('pick_chat_images', { limit: maxChatImages - images.length })
      if (!picking.current) return
      const files = selection.files.map(({ name, data }) => {
        const decoded = atob(data)
        const bytes = new Uint8Array(decoded.length)
        for (let index = 0; index < decoded.length; index++) bytes[index] = decoded.charCodeAt(index)
        return new File([bytes], name)
      })
      addSelectedImages.current(files, selection.issue)
    } catch {
      if (picking.current) addSelectedImages.current([], 'unreadable')
    } finally {
      if (picking.current) {
        picking.current = false
        setPickingImages(false)
      }
    }
  }

  function handleInputKey(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key !== 'Enter' || event.shiftKey) return
    if (composing.current || event.nativeEvent.isComposing || event.nativeEvent.keyCode === 229) return
    event.preventDefault()
    if (canSend) onSend()
  }

  return <div className="composer-area">
    <form className="composer" onSubmit={event => {
      event.preventDefault()
      if (canSend && !composing.current) onSend()
    }}>
      {images.length > 0 && <ul className="composer-images">
        {images.map(image => <li className="composer-image" key={image.id}>
          <button type="button" className="image-preview-trigger composer-image-preview"
            aria-label={`${t.preview} ${image.name}`} title={image.name}
            onClick={event => onPreviewImage(image.dataUrl, image.name, event.currentTarget)}>
            <img src={image.dataUrl} alt={image.name} />
          </button>
          <button type="button" className="remove-image" aria-label={`${t.remove} ${image.name}`} title={`${t.remove} ${image.name}`}
            onClick={() => onRemoveImage(image.id)}><Icon name="close" /></button>
        </li>)}
      </ul>}
      <div className="composer-entry">
        <textarea rows={1} aria-label={t.placeholder} placeholder={t.placeholder} value={draft}
          onChange={event => onDraft(event.target.value)} onKeyDown={handleInputKey}
          onCompositionStart={() => { composing.current = true }}
          onCompositionEnd={() => { composing.current = false }}
          onBlur={() => { composing.current = false }} />
      </div>
      {issue && <div className={`composer-status${hasError ? ' error' : ''}`}>
        <span role={hasError ? 'alert' : 'status'}>{issue}</span>
        {canRetry && <button type="button" onClick={onRetry}>{t.retry}</button>}
      </div>}
      <div className="composer-footer">
        <div className="composer-controls">
          {supportsImages && <>
            <input ref={fileInput} type="file" accept={chatImageAccept} multiple hidden onChange={event => {
              const files = Array.from(event.currentTarget.files ?? [])
              event.currentTarget.value = ''
              onAddImages(files)
            }} />
            <button type="button" className="attach-images" aria-label={t.attach} title={imageLimitReached ? t.full : t.attach}
              disabled={running || readingImages || pickingImages || imageLimitReached} onClick={pickImages}>
              <Icon name="add" />
            </button>
          </>}
          <ModelPicker chinese={chinese} models={models} selected={selected} completions={completions}
            connection={catalog} disabled={running || pickingImages} onPick={onPickModel} onOpen={onOpenModels} />
        </div>
        {running ? <button type="button" className="primary stop-button" disabled={stopping} aria-label={t.stop} title={t.stop} onClick={onStop}>
          <Icon name="stop" />
        </button> : <button type="submit" className="primary send-button" disabled={!canSend} aria-label={t.send} title={t.send}>
          <Icon name="send" />
        </button>}
      </div>
    </form>
  </div>
}

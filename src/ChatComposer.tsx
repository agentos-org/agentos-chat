import { useRef, type KeyboardEvent } from 'react'
import type { Completions, ModelInfo } from 'agentos-sdk-ts'
import { chatImageAccept, maxChatImages, type ChatImage } from './chat-attachments'
import { Icon } from './Icon'
import { ModelPicker } from './ModelPicker'

const copy = {
  zh: {
    placeholder: '发送消息…', send: '发送', stop: '停止生成',
    loading: '正在连接 AgentOS…', offline: '无法连接 AgentOS', modelsOffline: '无法加载模型', retry: '重试',
    attach: '添加图片', remove: '移除', reading: '正在读取图片…', full: `已添加 ${maxChatImages} 张图片`,
    unsupportedImages: '当前模型不支持图片。请选择支持图片的模型，或移除附件。',
  },
  en: {
    placeholder: 'Message AgentOS…', send: 'Send', stop: 'Stop generating',
    loading: 'Connecting to AgentOS…', offline: 'Could not connect to AgentOS', modelsOffline: 'Could not load models', retry: 'Retry',
    attach: 'Add images', remove: 'Remove', reading: 'Reading images…', full: `${maxChatImages} images attached`,
    unsupportedImages: 'Choose a model that supports images, or remove the attachments.',
  },
}

interface Props {
  chinese: boolean
  draft: string
  running: boolean
  active: boolean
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
  onAddImages: (files: File[]) => void
  onRemoveImage: (id: string) => void
  onDraft: (value: string) => void
  onSend: () => void
  onStop: () => void
  onPickModel: (id: string) => void
  onRetry: () => void
}

export function ChatComposer({ chinese, draft, running, active, stopping, connection, modelConnection, feedback,
  models, selected, completions, supportsImages, readingImages, images, onAddImages, onRemoveImage,
  onDraft, onSend, onStop, onPickModel, onRetry }: Props) {
  const t = chinese ? copy.zh : copy.en
  const composing = useRef(false)
  const fileInput = useRef<HTMLInputElement>(null)
  const catalog = connection === 'online' ? modelConnection : connection
  const imageMismatch = images.length > 0 && catalog === 'online' && !supportsImages
  const canSend = catalog === 'online' && !running && !readingImages && !imageMismatch && Boolean(draft.trim() || images.length)
  const imageLimitReached = images.length >= maxChatImages
  const offline = connection === 'offline'
  const canRetry = catalog === 'offline' && !running
  const issue = offline ? t.offline : catalog === 'offline' ? t.modelsOffline : imageMismatch ? t.unsupportedImages
    : readingImages ? t.reading
    : feedback?.text || (connection === 'loading' ? t.loading : '')
  const hasError = catalog === 'offline' || imageMismatch || (connection === 'online' && !readingImages && Boolean(feedback?.error))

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
          <img src={image.dataUrl} alt={image.name} title={image.name} />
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
              disabled={running || readingImages || imageLimitReached} onClick={() => fileInput.current?.click()}>
              <Icon name="add" />
            </button>
          </>}
          <ModelPicker chinese={chinese} models={models} selected={selected} completions={completions}
            connection={catalog} disabled={running} onPick={onPickModel} />
        </div>
        {active ? <button type="button" className="primary stop-button" disabled={stopping} aria-label={t.stop} title={t.stop} onClick={onStop}>
          <Icon name="stop" />
        </button> : <button type="submit" className="primary send-button" disabled={!canSend} aria-label={t.send} title={t.send}>
          <Icon name="send" />
        </button>}
      </div>
    </form>
  </div>
}

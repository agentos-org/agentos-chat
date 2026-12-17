import { Children, useId, useLayoutEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'
import './message-editor.css'

interface Props {
  text: string
  chinese: boolean
  canSend: boolean
  pending: boolean
  error?: string
  onCancel: () => void
  onSend: (text: string) => void
  children?: ReactNode
}

export function MessageEditor({ text, chinese, canSend, pending, error, onCancel, onSend, children }: Props) {
  const [draft, setDraft] = useState(text)
  const input = useRef<HTMLTextAreaElement>(null)
  const composing = useRef(false)
  const errorId = useId()
  const question = draft.trim()
  const canSubmit = canSend && !pending && Boolean(question || Children.toArray(children).length)

  useLayoutEffect(() => {
    const field = input.current
    if (!field) return
    field.focus({ preventScroll: true })
    field.setSelectionRange(field.value.length, field.value.length)
  }, [])

  function submit() {
    if (canSubmit && !composing.current) onSend(question)
  }

  function handleKeys(event: KeyboardEvent<HTMLFormElement>) {
    if (composing.current || event.nativeEvent.isComposing || event.nativeEvent.keyCode === 229) return
    if (event.key === 'Escape') {
      event.preventDefault()
      event.stopPropagation()
      onCancel()
    } else if (event.target === input.current && event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault()
      submit()
    }
  }

  return <form className="message-editor" aria-busy={pending} onKeyDown={handleKeys} onSubmit={event => {
    event.preventDefault()
    submit()
  }}>
    {children}
    <textarea ref={input} rows={3} aria-label={chinese ? '编辑消息' : 'Edit message'}
      aria-describedby={error ? errorId : undefined} value={draft}
      onChange={event => setDraft(event.target.value)}
      onCompositionStart={() => { composing.current = true }}
      onCompositionEnd={() => { composing.current = false }}
      onBlur={() => { composing.current = false }} />
    {error && <p id={errorId} className="message-editor-error" role="alert">{error}</p>}
    <div className="message-editor-actions">
      <button type="button" onClick={onCancel}>{chinese ? '取消' : 'Cancel'}</button>
      <button type="submit" disabled={!canSubmit}>{chinese ? '重新发送' : 'Resend'}</button>
    </div>
  </form>
}

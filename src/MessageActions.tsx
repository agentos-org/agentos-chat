import { useEffect, useRef, useState } from 'react'
import { Icon } from './Icon'

const copy = {
  zh: { actions: '消息操作', copy: '复制消息', edit: '编辑消息', copied: '已复制', failed: '复制失败' },
  en: { actions: 'Message actions', copy: 'Copy message', edit: 'Edit message', copied: 'Copied', failed: 'Couldn’t copy' },
}

export function MessageActions({ text, chinese, onEdit }: { text: string; chinese: boolean; onEdit?: () => void }) {
  const t = chinese ? copy.zh : copy.en
  const [feedback, setFeedback] = useState<'copied' | 'failed'>()
  const attempt = useRef(0)
  const reset = useRef<number | undefined>(undefined)

  useEffect(() => () => {
    attempt.current += 1
    window.clearTimeout(reset.current)
  }, [])

  async function copyMessage() {
    const currentAttempt = ++attempt.current
    window.clearTimeout(reset.current)
    setFeedback(undefined)
    const copied = await writeClipboard(text)
    if (currentAttempt !== attempt.current) return
    setFeedback(copied ? 'copied' : 'failed')
    reset.current = window.setTimeout(() => setFeedback(undefined), 1800)
  }

  return <div className="message-actions" role="group" aria-label={t.actions} data-feedback={feedback}>
    {!!text.trim() && <button type="button" className="message-action" aria-label={t.copy} title={t.copy} onClick={copyMessage}>
      <Icon name={feedback === 'copied' ? 'check' : 'copy'} />
    </button>}
    {onEdit && <button type="button" className="message-action message-edit-action" aria-label={t.edit} title={t.edit} onClick={onEdit}>
      <Icon name="edit" />
    </button>}
    <span className="message-action-feedback" role="status">{feedback && t[feedback]}</span>
  </div>
}

async function writeClipboard(text: string): Promise<boolean> {
  const tauri = (window as Window & {
    __TAURI_INTERNALS__?: { invoke: (command: string, args: { text: string }) => Promise<void> }
  }).__TAURI_INTERNALS__

  if (tauri && navigator.platform.startsWith('Mac')) {
    try {
      await tauri.invoke('write_clipboard_text', { text })
      return true
    } catch {
      // Hosted pages and older desktop builds may only have the web clipboard.
    }
  }
  if (navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text)
      return true
    } catch {
      // Some embedded views restrict the asynchronous Clipboard API.
    }
  }
  if (typeof document.execCommand !== 'function') return false

  const previouslyFocused = document.activeElement
  const selection = document.getSelection()
  const savedRanges = selection
    ? Array.from({ length: selection.rangeCount }, (_, index) => selection.getRangeAt(index).cloneRange())
    : []
  const field = document.createElement('textarea')
  field.value = text
  field.readOnly = true
  field.tabIndex = -1
  field.style.cssText = 'position: fixed; top: 0; left: 0; width: 1px; height: 1px; opacity: 0; pointer-events: none;'
  document.body.append(field)
  try {
    field.focus({ preventScroll: true })
    field.select()
    return document.execCommand('copy')
  } catch {
    return false
  } finally {
    field.remove()
    if (previouslyFocused instanceof HTMLElement) previouslyFocused.focus({ preventScroll: true })
    if (savedRanges.length && selection) {
      selection.removeAllRanges()
      for (const range of savedRanges) selection.addRange(range)
    }
  }
}

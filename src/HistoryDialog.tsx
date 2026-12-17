import { useId, useLayoutEffect, useRef, useState } from 'react'
import './history-dialog.css'

const copy = {
  zh: {
    rename: '重命名会话', delete: '删除会话', name: '会话名称',
    cancel: '取消', save: '保存', remove: '删除',
    deleteDescription: '此会话及其中的消息和图片将从本机删除。',
  },
  en: {
    rename: 'Rename conversation', delete: 'Delete conversation', name: 'Chat name',
    cancel: 'Cancel', save: 'Save', remove: 'Delete',
    deleteDescription: 'This conversation and its messages and images will be deleted from this device.',
  },
}

interface HistoryDialogProps {
  kind: 'rename' | 'delete'
  title: string
  chinese: boolean
  onClose: () => void
  onRename: (title: string) => void
  onDelete: () => void
}

export function HistoryDialog({ kind, title, chinese, onClose, onRename, onDelete }: HistoryDialogProps) {
  const t = chinese ? copy.zh : copy.en
  const dialog = useRef<HTMLDialogElement>(null)
  const id = useId()
  const [name, setName] = useState(title)
  const renaming = kind === 'rename'
  const trimmedName = name.trim()

  useLayoutEffect(() => {
    const node = dialog.current
    if (!node) return
    node.showModal()
    const initialFocus = node.querySelector<HTMLElement>('[data-initial-focus]')
    initialFocus?.focus()
    if (initialFocus instanceof HTMLInputElement) initialFocus.select()
    return () => node.close()
  }, [])

  return <dialog ref={dialog} className="history-dialog" aria-labelledby={id}
    aria-describedby={renaming ? undefined : `${id}-description`}
    onCancel={event => { event.preventDefault(); onClose() }}
    onClick={event => { if (event.target === event.currentTarget) onClose() }}>
    <form onSubmit={event => {
      event.preventDefault()
      if (!renaming) onDelete()
      else if (trimmedName) onRename(trimmedName)
    }}>
      <h2 id={id}>{t[kind]}</h2>
      {renaming ? <label className="history-dialog-field">
        {t.name}
        <input data-initial-focus type="text" value={name} onChange={event => setName(event.target.value)} />
      </label> : <div id={`${id}-description`} className="history-dialog-description">
        <strong title={title}>{title}</strong>
        <p>{t.deleteDescription}</p>
      </div>}
      <div className="history-dialog-actions">
        <button type="button" data-initial-focus={renaming ? undefined : ''} onClick={onClose}>{t.cancel}</button>
        <button type="submit" data-danger={!renaming} disabled={renaming && !trimmedName}>
          {renaming ? t.save : t.remove}
        </button>
      </div>
    </form>
  </dialog>
}

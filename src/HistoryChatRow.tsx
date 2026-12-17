import { useId, useRef, useState } from 'react'
import { FloatingMenu } from './FloatingMenu'
import { Icon } from './Icon'

interface HistoryChatRowProps {
  title: string
  selected: boolean
  running: boolean
  chinese: boolean
  onSelect: () => void
  onRename: () => void
  onDelete: () => void
}

export function HistoryChatRow({ title, selected, running, chinese, onSelect, onRename, onDelete }: HistoryChatRowProps) {
  const [open, setOpen] = useState(false)
  const trigger = useRef<HTMLButtonElement>(null)
  const menuId = useId()
  const label = chinese ? `“${title}”的会话操作` : `Actions for ${title}`
  const activity = chinese ? '正在回复…' : 'Generating a reply…'

  function choose(action: () => void) {
    setOpen(false)
    trigger.current?.focus({ preventScroll: true })
    action()
  }

  return (
    <div className="history-chat-row" data-selected={selected || undefined}>
      <button type="button" className="history-chat" aria-current={selected ? 'true' : undefined}
        aria-description={running ? activity : undefined} onClick={onSelect} title={title}>
        <Icon name="chat" />
        <span>{title}</span>
      </button>
      <button ref={trigger} type="button" className="history-chat-more" aria-label={label}
        aria-description={running ? activity : undefined} title={running ? `${label} · ${activity}` : label}
        aria-haspopup="menu" aria-expanded={open} aria-controls={open ? menuId : undefined}
        onClick={() => setOpen(current => !current)} onKeyDown={event => {
          if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
            event.preventDefault()
            setOpen(true)
          }
        }}>
        {running ? <span className="history-chat-spinner" aria-hidden="true" /> : <Icon name="more" />}
      </button>
      <FloatingMenu anchor={trigger} open={open} onClose={() => setOpen(false)} id={menuId} label={label}
        side="bottom" align="end" width={152} className="history-chat-menu">
        <button type="button" className="floating-menu-action" role="menuitem" tabIndex={-1} onClick={() => choose(onRename)}>
          <Icon name="edit" /><span>{chinese ? '重命名' : 'Rename'}</span>
        </button>
        <button type="button" className="floating-menu-action history-chat-menu-delete"
          role="menuitem" tabIndex={-1} onClick={() => choose(onDelete)}>
          <Icon name="trash" /><span>{chinese ? '删除' : 'Delete'}</span>
        </button>
      </FloatingMenu>
    </div>
  )
}

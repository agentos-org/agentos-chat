import { useEffect, useLayoutEffect, useRef, type KeyboardEvent, type ReactNode, type RefObject } from 'react'
import { createPortal } from 'react-dom'

interface FloatingMenuProps {
  anchor: RefObject<HTMLElement | null>
  open: boolean
  onClose: () => void
  id: string
  label: string
  side?: 'top' | 'bottom'
  align?: 'start' | 'end'
  width?: number
  className?: string
  panelRef?: RefObject<HTMLDivElement | null>
  adjacent?: ReactNode
  onKeyDown?: (event: KeyboardEvent<HTMLDivElement>) => void
  children: ReactNode
}

const itemSelector = '[role^="menuitem"]:not(:disabled):not([aria-disabled="true"])'
const margin = 8
const gap = 7

export function moveMenuFocus(event: KeyboardEvent<HTMLDivElement>) {
  if (!['ArrowUp', 'ArrowDown', 'Home', 'End'].includes(event.key)) return
  const items = Array.from(event.currentTarget.querySelectorAll<HTMLElement>(itemSelector))
  if (!items.length) return
  const current = items.findIndex(item => item === document.activeElement)
  const next = event.key === 'Home' ? 0
    : event.key === 'End' ? items.length - 1
    : event.key === 'ArrowDown' ? (current + 1) % items.length
    : current <= 0 ? items.length - 1 : current - 1
  event.preventDefault()
  items[next].focus()
}

export function FloatingMenu({
  anchor, open, onClose, id, label, side = 'bottom', align = 'start', width = 200, className,
  panelRef, adjacent, onKeyDown, children,
}: FloatingMenuProps) {
  const internalPanel = useRef<HTMLDivElement>(null)
  const menu = panelRef ?? internalPanel
  const layer = useRef<HTMLDivElement>(null)

  useLayoutEffect(() => {
    if (!open || !anchor.current || !menu.current) return
    const trigger = anchor.current
    const node = menu.current

    function place() {
      const box = trigger.getBoundingClientRect()
      const view = document.documentElement
      const menuWidth = Math.min(width, view.clientWidth - margin * 2)
      const above = Math.max(0, box.top - margin - gap)
      const below = Math.max(0, view.clientHeight - box.bottom - margin - gap)
      const desiredHeight = Math.min(node.scrollHeight + 2, 360)
      const usable = side === 'top' ? above : below
      const other = side === 'top' ? below : above
      const placement = usable < desiredHeight && other > usable ? (side === 'top' ? 'bottom' : 'top') : side
      const maxHeight = Math.min(360, placement === 'top' ? above : below)
      const start = align === 'start' ? box.left : box.right - menuWidth

      node.style.width = `${menuWidth}px`
      node.style.maxHeight = `${maxHeight}px`
      node.style.left = `${Math.max(margin, Math.min(start, view.clientWidth - menuWidth - margin))}px`
      node.style.top = `${placement === 'top' ? box.top - node.offsetHeight - gap : box.bottom + gap}px`
      node.style.visibility = maxHeight > 0 && getComputedStyle(trigger).visibility === 'visible' ? 'visible' : 'hidden'
    }

    place()
    const initial = node.querySelector<HTMLElement>(`[aria-checked="true"]:is(${itemSelector})`)
      ?? node.querySelector<HTMLElement>(itemSelector)
      ?? node
    initial.focus({ preventScroll: true })

    const resize = new ResizeObserver(place)
    resize.observe(trigger)
    resize.observe(node)
    window.addEventListener('resize', place)
    window.addEventListener('scroll', place, true)
    return () => {
      resize.disconnect()
      window.removeEventListener('resize', place)
      window.removeEventListener('scroll', place, true)
    }
  }, [open, anchor, align, side, width, menu])

  useEffect(() => {
    if (!open) return
    function closeOutside(event: PointerEvent | FocusEvent) {
      const target = event.target
      if (target instanceof Node && !anchor.current?.contains(target) && !layer.current?.contains(target)) {
        onClose()
      }
    }
    document.addEventListener('pointerdown', closeOutside)
    document.addEventListener('focusin', closeOutside)
    return () => {
      document.removeEventListener('pointerdown', closeOutside)
      document.removeEventListener('focusin', closeOutside)
    }
  }, [open, anchor, onClose])

  function handleKey(event: KeyboardEvent<HTMLDivElement>) {
    onKeyDown?.(event)
    if (event.defaultPrevented) return
    if (event.key === 'Escape' || event.key === 'Tab') {
      if (event.key === 'Escape') {
        event.preventDefault()
        event.stopPropagation()
      }
      anchor.current?.focus({ preventScroll: true })
      onClose()
      return
    }
    moveMenuFocus(event)
  }

  if (!open) return null
  const host = anchor.current?.closest('dialog') ?? document.body
  return createPortal(
    <div ref={layer}>
      <div ref={menu} id={id} role="menu" aria-label={label} tabIndex={-1}
        className={className ? `floating-menu ${className}` : 'floating-menu'} onKeyDown={handleKey}>
        {children}
      </div>
      {adjacent}
    </div>,
    host,
  )
}

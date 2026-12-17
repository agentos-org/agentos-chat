import { useId, useLayoutEffect, useRef } from 'react'
import { Icon } from './Icon'
import './image-preview.css'

interface Props {
  image: { src: string; name: string }
  chinese: boolean
  onClose: () => void
}

export function ImagePreview({ image, chinese, onClose }: Props) {
  const dialog = useRef<HTMLDialogElement>(null)
  const closeButton = useRef<HTMLButtonElement>(null)
  const pressingBackdrop = useRef(false)
  const titleId = useId()
  const title = image.name.trim() || (chinese ? '图片预览' : 'Image preview')
  const closeLabel = chinese ? '关闭图片预览' : 'Close image preview'

  useLayoutEffect(() => {
    const node = dialog.current
    if (!node) return
    const opener = document.activeElement
    node.showModal()
    closeButton.current?.focus({ preventScroll: true })
    return () => {
      if (node.open) node.close()
      if (opener instanceof HTMLElement && opener.isConnected && opener !== document.activeElement) {
        opener.focus({ preventScroll: true })
      }
    }
  }, [])

  return <dialog className="image-preview" ref={dialog} aria-labelledby={titleId}
    onCancel={event => {
      event.preventDefault()
      onClose()
    }}
    onKeyDown={event => {
      if (event.key !== 'Tab' || event.ctrlKey || event.altKey || event.metaKey) return
      event.preventDefault()
      closeButton.current?.focus({ preventScroll: true })
    }}
    onPointerDown={event => {
      pressingBackdrop.current = event.target === event.currentTarget
    }}
    onClick={event => {
      if (event.target === event.currentTarget && pressingBackdrop.current) onClose()
      pressingBackdrop.current = false
    }}>
    <header className="image-preview-toolbar">
      <h2 id={titleId} title={title}>{title}</h2>
      <button ref={closeButton} type="button" className="image-preview-close" aria-label={closeLabel}
        title={closeLabel} onClick={onClose}><Icon name="close" /></button>
    </header>
    <img src={image.src} alt={title} draggable={false} />
  </dialog>
}

import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react'
import type { Completions, ModelInfo } from 'agentos-sdk-ts'
import { FloatingMenu, moveMenuFocus } from './FloatingMenu'
import { Icon } from './Icon'
import { supportsChatImages } from './chat-attachments'
import { contextUsage, formatContextWindow, modelLabel, modelMenuGroups, type ModelSubmenu } from './composer-model'
import './model-picker.css'

const copy = {
  zh: {
    title: '选择模型', auto: '自动', unnamed: '未命名模型', back: '返回模型列表',
    local: '本地', custom: '远端 · 自定义', platform: '远端 · 系统', app: '应用',
    loading: '正在加载模型…', offline: '无法加载模型', empty: '没有可用的聊天模型', usage: '上下文用量',
    free: '免费', 'in plan': '套餐', 'pay as you go': '按量付费', 'benefit card': '权益卡',
    textInput: '纯文本输入', imageInput: '支持图片输入', contextWindow: '上下文窗口大小',
  },
  en: {
    title: 'Select model', auto: 'Auto', unnamed: 'Unnamed model', back: 'Back to model list',
    local: 'Local', custom: 'Remote · Custom', platform: 'Remote · System', app: 'App',
    loading: 'Loading models…', offline: 'Could not load models', empty: 'No chat models available', usage: 'Context usage',
    free: 'Free', 'in plan': 'Plan', 'pay as you go': 'Pay as you go', 'benefit card': 'Benefit card',
    textInput: 'Text-only input', imageInput: 'Supports image input', contextWindow: 'Context window size',
  },
}

interface Props {
  chinese: boolean
  models: readonly ModelInfo[]
  selected?: ModelInfo
  completions?: Completions
  connection: 'loading' | 'online' | 'offline'
  disabled: boolean
  onPick: (id: string) => void
  onOpen: () => void
}

type SideMenu = { edge: 'right' | 'left'; width: number }
type SubmenuSelection = { id: string; via: 'hover' | 'activation' }
const menuWidth = 280
const submenuMinWidth = 224
const submenuGap = 7
const viewportMargin = 8

function branchButton(menu: HTMLDivElement | null, id: string) {
  return Array.from(menu?.querySelectorAll<HTMLButtonElement>('[data-model-submenu]') ?? [])
    .find(button => button.dataset.modelSubmenu === id)
}

export function ModelPicker({ chinese, models, selected, completions, connection, disabled, onPick, onOpen }: Props) {
  const t = chinese ? copy.zh : copy.en
  const [open, setOpen] = useState(false)
  const [selection, setSelection] = useState<SubmenuSelection>()
  const [sideMenu, setSideMenu] = useState<SideMenu>()
  const trigger = useRef<HTMLButtonElement>(null)
  const primary = useRef<HTMLDivElement>(null)
  const secondary = useRef<HTMLDivElement>(null)
  const compactBack = useRef<HTMLButtonElement>(null)
  const hoverTimer = useRef<number>(undefined)
  const id = useId()
  const submenuId = `${id}-submenu`
  const previousCompact = useRef<string>(undefined)
  const primaryScroll = useRef(0)
  const expanded = open && !disabled
  const completionModel = completions?.model
  const reported = completionModel
    ? models.find(model => model.id === completionModel || model.name === completionModel || model.alias === completionModel)
    : undefined
  const displayModel = selected ?? reported
  const label = displayModel ? modelLabel(displayModel) || t.unnamed : t.auto
  const usage = contextUsage(completions, displayModel)
  const groups = modelMenuGroups(models, t)
  const submenu = groups.flatMap(group => group.entries)
    .find((entry): entry is ModelSubmenu => entry.kind === 'submenu' && entry.id === selection?.id)
  const adjacent = sideMenu ? submenu : undefined
  const compact = !sideMenu && selection?.via === 'activation' ? submenu : undefined
  const adjacentId = adjacent?.id
  const compactId = compact?.id

  const cancelHover = useCallback(() => {
    window.clearTimeout(hoverTimer.current)
    hoverTimer.current = undefined
  }, [])

  const close = useCallback(() => {
    cancelHover()
    setSelection(undefined)
    setOpen(false)
  }, [cancelHover])

  useEffect(() => cancelHover, [expanded, cancelHover])

  useLayoutEffect(() => {
    const menu = primary.current
    if (!expanded || !menu) return

    function measure() {
      if (!menu) return
      const rect = menu.getBoundingClientRect()
      const right = document.documentElement.clientWidth - viewportMargin - rect.right - submenuGap
      const left = rect.left - viewportMargin - submenuGap
      const space = right >= submenuMinWidth ? right : left
      const next = space >= submenuMinWidth
        ? { edge: right >= submenuMinWidth ? 'right' as const : 'left' as const, width: Math.min(menuWidth, Math.floor(space)) }
        : undefined
      setSideMenu(current => current?.edge === next?.edge && current?.width === next?.width ? current : next)
    }

    measure()
    const resize = new ResizeObserver(measure)
    resize.observe(menu)
    if (trigger.current) resize.observe(trigger.current)
    window.addEventListener('resize', measure)
    window.addEventListener('scroll', measure, true)
    return () => {
      resize.disconnect()
      window.removeEventListener('resize', measure)
      window.removeEventListener('scroll', measure, true)
    }
  }, [expanded])

  useLayoutEffect(() => {
    const previous = previousCompact.current
    previousCompact.current = compactId
    const menu = primary.current
    if (!expanded || !menu) return
    if (compactId) {
      menu.scrollTop = 0
      compactBack.current?.focus({ preventScroll: true })
    } else if (previous) {
      menu.scrollTop = primaryScroll.current
      branchButton(menu, previous)?.focus()
    }
  }, [compactId, expanded])

  useLayoutEffect(() => {
    const menu = primary.current
    const panel = secondary.current
    const row = adjacentId && branchButton(menu, adjacentId)
    if (!expanded || !menu || !panel || !row || !sideMenu) return
    const { edge, width } = sideMenu

    function place() {
      if (!menu || !panel || !row) return
      const bounds = menu.getBoundingClientRect()
      const anchor = row.getBoundingClientRect()
      if (anchor.bottom <= bounds.top || anchor.top >= bounds.bottom) {
        if (panel.contains(document.activeElement)) menu.focus({ preventScroll: true })
        setSelection(undefined)
        return
      }
      const bottom = Math.min(bounds.bottom, document.documentElement.clientHeight - viewportMargin)
      panel.style.width = `${width}px`
      panel.style.maxHeight = `${Math.min(360, bottom - viewportMargin)}px`
      panel.style.left = `${edge === 'right' ? bounds.right + submenuGap : bounds.left - width - submenuGap}px`
      panel.style.top = `${Math.max(viewportMargin, Math.min(anchor.top, bottom - panel.offsetHeight))}px`
      panel.style.visibility = 'visible'
    }

    place()
    const resize = new ResizeObserver(place)
    resize.observe(menu)
    resize.observe(row)
    resize.observe(panel)
    window.addEventListener('resize', place)
    window.addEventListener('scroll', place, true)
    return () => {
      resize.disconnect()
      window.removeEventListener('resize', place)
      window.removeEventListener('scroll', place, true)
    }
  }, [adjacentId, expanded, sideMenu])

  useLayoutEffect(() => {
    const panel = secondary.current
    if (!expanded || !adjacentId || selection?.via !== 'activation' || !panel) return
    const target = panel.querySelector<HTMLButtonElement>('[aria-checked="true"]')
      ?? panel.querySelector<HTMLButtonElement>('[role="menuitemradio"]')
    target?.focus()
  }, [adjacentId, expanded, selection])

  function openMenu() {
    setOpen(true)
    onOpen()
  }

  function focusBranch(id?: string) {
    if (id) branchButton(primary.current, id)?.focus({ preventScroll: true })
  }

  function openSubmenu(idToOpen: string) {
    cancelHover()
    primaryScroll.current = primary.current?.scrollTop ?? 0
    setSelection({ id: idToOpen, via: 'activation' })
  }

  function scheduleHover(idToOpen?: string) {
    cancelHover()
    if (!sideMenu) return
    hoverTimer.current = window.setTimeout(() => {
      hoverTimer.current = undefined
      if (secondary.current?.contains(document.activeElement) && idToOpen !== selection?.id) focusBranch(selection?.id)
      setSelection(current => current?.id === idToOpen ? current : idToOpen ? { id: idToOpen, via: 'hover' } : undefined)
    }, 120)
  }

  function returnToList() {
    cancelHover()
    focusBranch(adjacentId)
    setSelection(undefined)
  }

  function handleMenuKey(event: KeyboardEvent<HTMLDivElement>) {
    if ((adjacent || compact) && (event.key === 'Escape' || event.key === 'ArrowLeft')) {
      event.preventDefault()
      event.stopPropagation()
      returnToList()
    }
  }

  function handleSubmenuKey(event: KeyboardEvent<HTMLDivElement>) {
    handleMenuKey(event)
    if (event.defaultPrevented) return
    if (event.key === 'Tab') {
      trigger.current?.focus({ preventScroll: true })
      close()
    } else {
      moveMenuFocus(event)
    }
  }

  function option(model?: ModelInfo, inSubmenu = false) {
    const active = model?.id === selected?.id
    const name = model ? modelLabel(model) : ''
    const alias = model?.alias?.trim()
    const title = model ? alias || name || t.unnamed : t.auto
    const secondaryName = alias && alias !== name ? name : ''
    const tooltip = [title, secondaryName, model?.description].filter(Boolean).join('\n')
    const billing = !inSubmenu ? model?.billingType : undefined
    const imageInput = supportsChatImages(model)
    const inputLabel = imageInput ? t.imageInput : t.textInput
    const planName = chinese ? model?.planNameZh || model?.planNameEn : model?.planNameEn || model?.planNameZh
    const detail = billing ? planName || t[billing] : undefined
    const contextWindow = formatContextWindow(model?.contextWindowSize)
    return <button type="button" className="model-option" role="menuitemradio" tabIndex={-1}
      aria-checked={active} key={model?.id ?? 'auto'} onPointerEnter={event => {
        if (!inSubmenu && event.pointerType !== 'touch') scheduleHover()
      }} onClick={() => {
        onPick(model?.id ?? '')
        close()
        trigger.current?.focus()
      }}>
      {model && <span className="model-input-icon" role="img" aria-label={inputLabel} title={inputLabel}>
        <Icon name={imageInput ? 'image' : 'modelText'} />
      </span>}
      <span className={inSubmenu ? 'model-option-identity' : 'model-option-identity single-line'} title={tooltip}>
        <span className="model-option-title">{title}</span>
        {secondaryName && <span className="model-option-secondary">{secondaryName}</span>}
      </span>
      {detail && <span className="model-badge" title={detail}>{detail}</span>}
      {contextWindow && <span className="model-option-context-window" title={t.contextWindow}>{contextWindow}</span>}
      {active && <Icon name="check" />}
    </button>
  }

  function submenuOption(entry: ModelSubmenu) {
    const chosen = entry.models.find(model => model.id === selected?.id)
    const chosenLabel = chosen ? modelLabel(chosen) || t.unnamed : undefined
    const isOpen = adjacentId === entry.id
    return <button type="button" className="model-option" role="menuitem" tabIndex={-1} key={entry.id}
      data-model-submenu={entry.id} aria-haspopup="menu" aria-expanded={isOpen} aria-controls={isOpen ? submenuId : undefined}
      onPointerEnter={event => { if (event.pointerType !== 'touch') scheduleHover(entry.id) }}
      onClick={() => openSubmenu(entry.id)} onKeyDown={event => {
        if (event.key !== 'ArrowRight') return
        event.preventDefault()
        openSubmenu(entry.id)
      }}>
      <span className="model-option-name" title={entry.label}>{entry.label}</span>
      {chosenLabel && <span className="model-submenu-selection" title={chosenLabel}>{chosenLabel}</span>}
      {chosen && <Icon name="check" />}
      <Icon name="dropdown" className={isOpen && sideMenu?.edge === 'left' ? 'model-submenu-chevron left' : 'model-submenu-chevron'} />
    </button>
  }

  return <div className="model-picker">
    <button className="model-trigger" ref={trigger} type="button" aria-label={`${t.title} · ${label}`}
      aria-haspopup="menu" aria-expanded={expanded} aria-controls={expanded ? id : undefined}
      disabled={disabled} onClick={() => expanded ? close() : openMenu()} onKeyDown={event => {
        if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
          event.preventDefault()
          if (!expanded) openMenu()
        }
      }}>
      <Icon name={supportsChatImages(displayModel) ? 'image' : 'modelText'} />
      <span className="model-trigger-name" title={label}>{label}</span>
      <Icon name="dropdown" />
    </button>
    <span className="model-context" title={`${t.usage} · ${usage}`}>{usage}</span>
    <FloatingMenu anchor={trigger} open={expanded} onClose={close} id={id} label={compact?.label ?? t.title}
      side="top" align="start" width={menuWidth} panelRef={primary} onKeyDown={handleMenuKey} className="model-menu"
      adjacent={adjacent && <div key={adjacent.id} ref={secondary} id={submenuId} role="menu" aria-label={adjacent.label}
        className="floating-menu model-side-menu" tabIndex={-1} onPointerEnter={cancelHover} onKeyDown={handleSubmenuKey}>
        {adjacent.models.map(model => option(model, true))}
      </div>}>
      {compact ? <>
        <div className="model-submenu-header">
          <button type="button" role="menuitem" tabIndex={-1} className="model-submenu-back" ref={compactBack}
            aria-label={t.back} title={t.back} onClick={returnToList}>
            <Icon name="back" />
          </button>
          <span title={compact.label}>{compact.label}</span>
        </div>
        {compact.models.map(model => option(model, true))}
      </> : <>
        {option()}
        {connection !== 'online' && <p className="model-menu-state" role="status">{t[connection]}</p>}
        {connection === 'online' && !models.length && <p className="model-menu-state">{t.empty}</p>}
        {groups.map(group => <div className="model-group" key={group.source} role="group" aria-label={t[group.source]}>
          <h3>{t[group.source]}</h3>
          {group.entries.map(entry => entry.kind === 'model' ? option(entry.model) : submenuOption(entry))}
        </div>)}
      </>}
    </FloatingMenu>
  </div>
}

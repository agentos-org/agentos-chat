import { useEffect, useId, useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react'
import type { ToolDto } from 'agentos-sdk-ts'
import appIcon from '../app-icon.png'
import packageInfo from '../package.json'
import config from '../vitul.conf.json'
import { FloatingMenu } from './FloatingMenu'
import { Icon } from './Icon'
import type { Appearance } from './host-context'
import './settings.css'

const copy = {
  zh: {
    title: '设置', close: '关闭', appearance: '外观', tools: '工具', about: '关于',
    language: '语言', theme: '主题', system: '跟随系统', light: '浅色', dark: '深色',
    toolStatus: '工具状态', refresh: '刷新工具状态',
    toolsLoading: '正在读取工具状态…', toolsError: '无法读取工具状态。', toolsEmpty: '未检测到可显示的工具。',
    toolDescriptions: {
      'opentool-server-websearch': '搜索公开网页。',
      'opentool-server-crawler': '将网页内容提取为 Markdown。',
      'opentool-server-markitdown': '将常见文档转换为 Markdown。',
    },
    statuses: {
      running: '运行中', starting: '启动中', stopping: '停止中', notrunning: '未启动',
      unavailable: '不可用', failed: '启动失败', notfound: '未安装', stopped: '已停止',
    },
    unknownStatus: '状态未知', summary: 'AgentOS AI 聊天客户端', version: '版本',
  },
  en: {
    title: 'Settings', close: 'Close', appearance: 'Appearance', tools: 'Tools', about: 'About',
    language: 'Language', theme: 'Theme', system: 'Follow system', light: 'Light', dark: 'Dark',
    toolStatus: 'Tool status', refresh: 'Refresh tool status',
    toolsLoading: 'Checking tool status…', toolsError: 'Could not read tool status.', toolsEmpty: 'No tools found.',
    toolDescriptions: {
      'opentool-server-websearch': 'Searches the public web.',
      'opentool-server-crawler': 'Extracts web pages as Markdown.',
      'opentool-server-markitdown': 'Converts common documents to Markdown.',
    },
    statuses: {
      running: 'Running', starting: 'Starting', stopping: 'Stopping', notrunning: 'Not running',
      unavailable: 'Unavailable', failed: 'Failed', notfound: 'Not installed', stopped: 'Stopped',
    },
    unknownStatus: 'Status unknown', summary: 'AI chat powered by AgentOS', version: 'Version',
  },
}

const tabs = [
  { id: 'appearance', icon: 'appearance' },
  { id: 'tools', icon: 'tool' },
  { id: 'about', icon: 'info' },
] as const

type SettingsTab = typeof tabs[number]['id']
type SettingsStrings = typeof copy.en

interface SettingsDialogProps {
  chinese: boolean
  appearance: Appearance
  loadTools: () => Promise<ToolDto[]>
  onAppearance: (appearance: Appearance) => void
  onClose: () => void
}

function PreferenceMenu<T extends string>({ label, value, items, onChange }: {
  label: string
  value: T
  items: readonly { value: T; label: string }[]
  onChange: (value: T) => void
}) {
  const [open, setOpen] = useState(false)
  const trigger = useRef<HTMLButtonElement>(null)
  const menuId = useId()
  const selectedLabel = items.find(item => item.value === value)?.label

  return <div className="settings-preference">
    <span>{label}</span>
    <button ref={trigger} className="settings-picker" type="button" aria-label={`${label}, ${selectedLabel}`}
      aria-haspopup="menu" aria-expanded={open} aria-controls={open ? menuId : undefined}
      onClick={() => setOpen(current => !current)} onKeyDown={event => {
        if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
          event.preventDefault()
          setOpen(true)
        }
      }}>
      <span>{selectedLabel}</span><Icon name="dropdown" />
    </button>
    <FloatingMenu anchor={trigger} open={open} onClose={() => setOpen(false)} id={menuId} label={label}
      side="bottom" align="end" width={180}>
      {items.map(item => <button key={item.value} className="settings-option" type="button" role="menuitemradio"
        aria-checked={item.value === value} tabIndex={-1} onClick={() => {
          onChange(item.value)
          setOpen(false)
          trigger.current?.focus()
        }}>
        <span>{item.label}</span>{item.value === value && <Icon name="check" />}
      </button>)}
    </FloatingMenu>
  </div>
}

function AppearanceSettings({ t, appearance, onAppearance }: {
  t: SettingsStrings
  appearance: Appearance
  onAppearance: SettingsDialogProps['onAppearance']
}) {
  return <>
    <h3 className="settings-section-title">{t.appearance}</h3>
    <div className="settings-preferences">
      <PreferenceMenu<Appearance['language']> label={t.language} value={appearance.language}
        onChange={language => onAppearance({ ...appearance, language })} items={[
          { value: 'system', label: t.system }, { value: 'en-US', label: 'English' }, { value: 'zh-CN', label: '简体中文' },
        ]} />
      <PreferenceMenu<Appearance['theme']> label={t.theme} value={appearance.theme}
        onChange={theme => onAppearance({ ...appearance, theme })} items={[
          { value: 'system', label: t.system }, { value: 'light', label: t.light }, { value: 'dark', label: t.dark },
        ]} />
    </div>
  </>
}

function ToolList({ t, loadTools }: { t: SettingsStrings; loadTools: SettingsDialogProps['loadTools'] }) {
  const [attempt, setAttempt] = useState(0)
  const [catalog, setCatalog] = useState<'loading' | 'error' | ToolDto[]>('loading')
  const headingId = useId()

  useEffect(() => {
    let current = true
    setCatalog('loading')
    void loadTools().then(tools => {
      if (current) setCatalog(tools)
    }).catch(() => {
      if (current) setCatalog('error')
    })
    return () => { current = false }
  }, [loadTools, attempt])

  return <section aria-labelledby={headingId}>
    <div className="settings-section-header">
      <h3 className="settings-section-title" id={headingId}>{t.toolStatus}</h3>
      <button className="icon-button" type="button" aria-label={t.refresh} title={t.refresh} disabled={catalog === 'loading'}
        onClick={() => setAttempt(value => value + 1)}><Icon name="refresh" /></button>
    </div>
    {catalog === 'loading' ? <p className="settings-state" role="status">{t.toolsLoading}</p>
      : catalog === 'error' ? <p className="settings-state settings-error" role="alert">{t.toolsError}</p>
        : !catalog.length ? <p className="settings-state" role="status">{t.toolsEmpty}</p>
          : <ul className="settings-tool-list">
            {catalog.map(tool => {
              const name = tool.server?.name || tool.id
              const description = Object.hasOwn(t.toolDescriptions, name)
                ? t.toolDescriptions[name as keyof SettingsStrings['toolDescriptions']]
                : undefined
              const key = tool.status?.toLowerCase().replace(/[-_ ]/g, '') ?? ''
              const status = Object.hasOwn(t.statuses, key) ? t.statuses[key as keyof SettingsStrings['statuses']] : tool.status || t.unknownStatus
              return <li key={tool.id} className="settings-tool-row">
                <span className="settings-tool-description">
                  <strong>{name}</strong>
                  {description && <small>{description}</small>}
                </span>
                <span className="settings-tool-status" data-running={key === 'running'}>{status}</span>
              </li>
            })}
          </ul>}
  </section>
}

function AboutSettings({ t }: { t: SettingsStrings }) {
  return <div className="settings-about">
    <img src={appIcon} alt="" width="64" height="64" />
    <h3>{config.productName}</h3>
    <p>{t.summary}</p>
    <dl>
      <div><dt>{t.version}</dt><dd>{config.version}</dd></div>
      <div><dt>AgentOS SDK</dt><dd>{packageInfo.dependencies['agentos-sdk-ts']}</dd></div>
      <div><dt>Vitul CLI</dt><dd>{packageInfo.devDependencies['@litevar/vitul-cli']}</dd></div>
    </dl>
  </div>
}

export function SettingsDialog({ chinese, appearance, loadTools, onAppearance, onClose }: SettingsDialogProps) {
  const t = chinese ? copy.zh : copy.en
  const dialog = useRef<HTMLDialogElement>(null)
  const heading = useRef<HTMLHeadingElement>(null)
  const titleId = useId()
  const tabId = useId()
  const [tab, setTab] = useState<SettingsTab>('appearance')

  useLayoutEffect(() => {
    const node = dialog.current
    if (!node) return
    if (!node.open) node.showModal()
    heading.current?.focus({ preventScroll: true })
    return () => {
      if (node.open) node.close()
    }
  }, [])

  function moveTab(event: KeyboardEvent<HTMLDivElement>) {
    const index = tabs.findIndex(item => item.id === tab)
    let next = index
    switch (event.key) {
      case 'ArrowLeft':
      case 'ArrowUp': next = (index + tabs.length - 1) % tabs.length; break
      case 'ArrowRight':
      case 'ArrowDown': next = (index + 1) % tabs.length; break
      case 'Home': next = 0; break
      case 'End': next = tabs.length - 1; break
      default: return
    }
    event.preventDefault()
    setTab(tabs[next].id)
    event.currentTarget.querySelectorAll<HTMLButtonElement>('[role="tab"]')[next]?.focus()
  }

  return <dialog ref={dialog} className="settings-dialog" aria-labelledby={titleId} onCancel={event => {
    event.preventDefault()
    onClose()
  }} onClick={event => {
    if (event.target === event.currentTarget) onClose()
  }}>
    <div className="settings-frame">
      <header className="settings-dialog-header">
        <h2 ref={heading} id={titleId} tabIndex={-1}>{t.title}</h2>
        <button type="button" className="icon-button" aria-label={t.close} title={t.close} onClick={onClose}><Icon name="close" /></button>
      </header>
      <div className="settings-layout">
        <div className="settings-tabs" role="tablist" aria-label={t.title} onKeyDown={moveTab}>
          {tabs.map(item => <button key={item.id} id={`${tabId}-${item.id}`} type="button" role="tab"
            aria-selected={item.id === tab} aria-controls={`${tabId}-${item.id}-panel`} tabIndex={item.id === tab ? 0 : -1}
            onClick={() => setTab(item.id)}><Icon name={item.icon} />{t[item.id]}</button>)}
        </div>
        {tabs.map(item => <div key={item.id} className="settings-content" role="tabpanel" id={`${tabId}-${item.id}-panel`}
          aria-labelledby={`${tabId}-${item.id}`} hidden={tab !== item.id} tabIndex={0}>
          {tab === item.id && (tab === 'appearance' ? <AppearanceSettings t={t} appearance={appearance} onAppearance={onAppearance} />
            : tab === 'tools' ? <ToolList t={t} loadTools={loadTools} />
              : <AboutSettings t={t} />)}
        </div>)}
      </div>
    </div>
  </dialog>
}

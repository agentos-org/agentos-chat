import type { Completions, ModelInfo, ModelSource } from 'agentos-sdk-ts'

const modelSources: readonly ModelSource[] = ['local', 'custom', 'platform', 'app']
const billingOrder = { free: 0, 'in plan': 1, 'pay as you go': 2, 'benefit card': 4 }
const windowSizeFormatter = new Intl.NumberFormat('en', { notation: 'compact', maximumFractionDigits: 0 })

export function modelLabel(model: ModelInfo): string {
  return model.name.trim()
}

// Reloaded catalogs are usually identical, so callers can keep the previous array to skip re-rendering.
export function sameModels(left: readonly ModelInfo[], right: readonly ModelInfo[]): boolean {
  return left.length === right.length && JSON.stringify(left) === JSON.stringify(right)
}

export function formatContextWindow(tokens?: number): string {
  return tokens !== undefined && Number.isFinite(tokens) && tokens > 0 ? windowSizeFormatter.format(tokens) : ''
}

export function modelGroups(models: readonly ModelInfo[]) {
  return modelSources.flatMap(source => {
    const members = models.filter(model => model.source === source)
    if (source === 'platform') {
      const order = (model: ModelInfo) => model.billingType ? billingOrder[model.billingType] ?? 3 : 3
      members.sort((left, right) => order(left) - order(right) || (left.cardName ?? '').localeCompare(right.cardName ?? ''))
    } else if (source === 'app') {
      const app = (model: ModelInfo) => model.appName || model.appBundleId || ''
      members.sort((left, right) => app(left).localeCompare(app(right)))
    }
    return members.length ? [{ source, models: members }] : []
  })
}

interface ModelSubmenuLabels {
  app: string
  'benefit card': string
  'pay as you go': string
}

export interface ModelSubmenu {
  kind: 'submenu'
  id: string
  label: string
  models: ModelInfo[]
}

function submenuFor(model: ModelInfo, labels: ModelSubmenuLabels) {
  if (model.source === 'app') {
    const bundle = model.appBundleId?.trim()
    const name = model.appName?.trim()
    return { id: bundle ? `bundle:${bundle}` : `app:${name ?? ''}`, label: name || bundle || labels.app }
  }
  if (model.source === 'platform' && model.billingType === 'benefit card') {
    const card = model.cardName?.trim()
    return { id: `benefit-card:${card ?? ''}`, label: card || labels['benefit card'] }
  }
  if (model.source === 'platform' && model.billingType === 'pay as you go') {
    return { id: 'pay-as-you-go', label: labels['pay as you go'] }
  }
}

export function modelMenuGroups(models: readonly ModelInfo[], labels: ModelSubmenuLabels) {
  return modelGroups(models).map(({ source, models }) => {
    const entries: ({ kind: 'model'; model: ModelInfo } | ModelSubmenu)[] = []
    const submenus = new Map<string, ModelSubmenu>()
    for (const model of models) {
      const submenu = submenuFor(model, labels)
      if (!submenu) {
        entries.push({ kind: 'model', model })
        continue
      }
      const existing = submenus.get(submenu.id)
      if (existing) {
        existing.models.push(model)
      } else {
        const entry: ModelSubmenu = { kind: 'submenu', ...submenu, models: [model] }
        submenus.set(entry.id, entry)
        entries.push(entry)
      }
    }
    return { source, entries }
  })
}

function compactTokens(value?: number): string {
  if (value === undefined || !Number.isFinite(value) || value < 0) return '--'
  if (value < 1000) return String(value)
  const [scale, suffix] = value < 1_000_000 ? [1000, 'K'] as const : [1_000_000, 'M'] as const
  const scaled = value / scale
  return `${scaled.toFixed(scaled < 10 ? 1 : 0)}${suffix}`
}

export function contextUsage(completions?: Completions, model?: ModelInfo): string {
  const reportedTokens = completions?.usage?.promptTokens
  const tokens = reportedTokens !== undefined && Number.isFinite(reportedTokens) && reportedTokens >= 0
    ? reportedTokens : undefined
  const reportedRatio = completions?.usage?.contextUsageRatio
  const ratio = reportedRatio !== undefined && Number.isFinite(reportedRatio) && reportedRatio >= 0
    ? reportedRatio : undefined
  if (tokens === undefined && ratio === undefined) return '--/-- · --%'

  const window = [completions?.limits?.contextWindowSize, model?.contextWindowSize]
    .find(value => value !== undefined && Number.isFinite(value) && value > 0)
  const usedFraction = ratio ?? (tokens !== undefined && window !== undefined ? tokens / window : undefined)
  const percentage = usedFraction === undefined ? undefined : usedFraction * 100
  const percent = percentage === undefined || !Number.isFinite(percentage) ? '--%' : `${Math.round(percentage)}%`
  return `${compactTokens(tokens)}/${compactTokens(window)} · ${percent}`
}

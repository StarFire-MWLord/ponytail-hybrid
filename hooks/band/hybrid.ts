export type Obj = Record<string, unknown>
export type Window = { label: string; remainingPercent: number | null; resetAt: string | null; observedAt: string | null }
type Model = { id: string; windows: Window[] }
export type HybridState = { open: boolean; combo: string; models: Model[]; error: string; fetchedAt: string }
export const BASE = 'http://localhost:20128'
export const obj = (v: unknown): Obj => v !== null && typeof v === 'object' && !Array.isArray(v) ? v as Obj : {}
export const list = (v: unknown): unknown[] => Array.isArray(v) ? v : []
export const str = (v: unknown) => typeof v === 'string' ? v : ''
const num = (v: unknown) => typeof v === 'number' && Number.isFinite(v) ? v : null
export const validModel = (id: string) => /^[A-Za-z0-9][A-Za-z0-9._:/-]{0,199}$/.test(id)

export function collectModels(combo: Obj, combos: Obj[], connections: Obj[], caches: Obj): Model[] {
  const result = new Map<string, Model>()
  const visited = new Set<string>()
  function visit(c: Obj, depth: number) {
    if (depth > 8 || visited.has(str(c.name))) return
    visited.add(str(c.name))
    for (const raw of list(c.models)) {
      const step = obj(raw)
      if (step.kind === 'combo-ref') {
        const nested = combos.find(x => x.name === step.comboName)
        if (nested) visit(nested, depth + 1)
        continue
      }
      // Wildcards need a model catalog lookup; don't invent models.
      if (step.kind === 'provider-wildcard') continue
      let id = typeof raw === 'string' ? raw : str(step.model)
      const nested = combos.find(x => x.name === id)
      if (nested && !id.includes('/') && step.kind !== 'model') { visit(nested, depth + 1); continue }
      const provider = str(step.providerId) || (id.includes('/') ? id.split('/')[0] : '')
      if (provider && !id.includes('/')) id = provider + '/' + id
      if (!validModel(id) || result.has(id)) continue
      const pins = list(step.allowedConnectionIds).filter(x => typeof x === 'string')
      if (!pins.length && str(step.connectionId)) pins.push(step.connectionId)
      const matches = connections.filter(x => x.isActive !== false && (pins.length ? pins.includes(x.id) : provider !== '' && [x.provider, x.providerId, x.providerPrefix, x.prefix, x.alias].includes(provider)))
      const windows: Window[] = []
      for (const [index, account] of matches.entries()) {
        const cache = obj(caches[str(account.id)])
        for (const [name, rawWindow] of Object.entries(obj(cache.quotas))) {
          const q = obj(rawWindow)
          const remaining = num(q.remainingPercentage) ?? (num(q.total) === 100 ? num(q.remaining) : null)
          const pct = q.fractionReported === false || q.unlimited === true || remaining === null ? null : Math.max(0, Math.min(100, remaining))
          windows.push({ label: (matches.length > 1 ? 'Account ' + (index + 1) + ' ' : '') + (str(q.displayName) || name), remainingPercent: pct, resetAt: str(q.resetAt) || null, observedAt: str(cache.fetchedAt) || null })
        }
      }
      result.set(id, { id, windows })
    }
  }
  visit(combo, 0)
  return [...result.values()]
}

export function quotaLabel(w: Window, now: number): string {
  const observed = w.observedAt ? Date.parse(w.observedAt) : NaN
  const reset = w.resetAt ? Date.parse(w.resetAt) : NaN
  const minutes = Math.ceil((reset - now) / 60000)
  const expired = Number.isFinite(reset) && minutes <= 0
  const age = Number.isFinite(observed) ? Math.max(0, Math.floor((now - observed) / 60000)) : null
  const left = w.remainingPercent === null || expired ? 'remaining unknown' : Math.round(w.remainingPercent) + '% left'
  const until = !Number.isFinite(reset) ? 'reset unknown' : expired ? 'reset passed; refresh pending' : 'resets in ' + Math.floor(minutes / 60) + 'h ' + minutes % 60 + 'm'
  return w.label + ': ' + left + ', ' + until + (age === null ? ', age unknown' : ', read ' + age + 'm ago')
}


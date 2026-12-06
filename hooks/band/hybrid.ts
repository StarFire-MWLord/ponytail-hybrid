import { atom, read, update } from 'claude-code'
import type { EngineInterface } from 'claude-code'

type Obj = Record<string, unknown>
export type Window = { label: string; remainingPercent: number | null; resetAt: string | null; observedAt: string | null }
type Model = { id: string; windows: Window[] }
export type HybridState = { open: boolean; combo: string; models: Model[]; error: string; fetchedAt: string }
export const hybridState = atom({ plugin: 'ponytail-hybrid', key: 'hybrid' } as const, { open: false, combo: '', models: [], error: '', fetchedAt: '' } as HybridState)
const BASE = 'http://127.0.0.1:20128'
const obj = (v: unknown): Obj => v !== null && typeof v === 'object' && !Array.isArray(v) ? v as Obj : {}
const list = (v: unknown): unknown[] => Array.isArray(v) ? v : []
const str = (v: unknown) => typeof v === 'string' ? v : ''
const num = (v: unknown) => typeof v === 'number' && Number.isFinite(v) ? v : null
const validModel = (id: string) => /^[A-Za-z0-9][A-Za-z0-9._:/-]{0,199}$/.test(id)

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

export async function refreshHybrid($: EngineInterface, options: Obj): Promise<boolean> {
  // Only the user's local gateway. Never forward credentials elsewhere, follow redirects,
  // inspect provider credentials or issue paid requests to obtain quota readings.
  const key = str(options.omniManagementKey).trim()
  const comboName = str(options.omniCombo).trim() || 'Auto-Coding'
  const get = async (path: string) => {
    const response = await $.http.fetch(BASE + path, { method: 'GET', redirect: 'error', headers: key ? { Authorization: 'Bearer ' + key } : {} })
    if (!response.ok) throw new Error('OmniRoute returned HTTP ' + response.status)
    return obj(await response.json())
  }
  try {
    const data = await get('/api/combos')
    const combos = list(data.combos).map(obj)
    const combo = combos.find(x => x.name === comboName)
    if (!combo) throw new Error('Combo not found; check its exact name in plugin settings')
    let connections: Obj[] = []
    let caches: Obj = {}
    let error = ''
    try {
      const [providers, limits] = await Promise.all([get('/api/providers'), get('/api/usage/provider-limits')])
      connections = list(providers.connections).map(obj)
      caches = obj(limits.caches)
    } catch { error = 'Quota readings unavailable; check local gateway authorization' }
    const fetchedAt = new Date(await $.clock.now()).toISOString()
    await update($, hybridState, h => ({ ...h, combo: comboName, models: collectModels(combo, combos, connections, caches), error, fetchedAt }))
    return true
  } catch {
    await update($, hybridState, h => ({ ...h, combo: '', models: [], fetchedAt: '', error: 'OmniRoute unavailable or unauthorized. Check the local server, Combo name and management key.' }))
    return false
  }
}

// Use OmniRoute's documented daemon command via its installed executable, only
// when explicitly enabled in the plugin configuration. No dependency installation.
export async function startHybrid($: EngineInterface, options: Obj) {
  if (options.omniAutoStart === false) return
  const gateway = await $.env.get('ANTHROPIC_BASE_URL').catch(() => '')
  // Do not silently switch a direct Anthropic session or start services on unrelated installs.
  if (!/^http:\/\/(localhost|127\.0\.0\.1):20128(?:\/v1)?\/?$/.test(gateway ?? '')) return
  let listening = false
  try { const res = await $.http.fetch(BASE + '/api/monitoring/health', { method: 'GET', redirect: 'error' }); listening = res.ok || res.status === 401 || res.status === 403 } catch {}
  if (!listening) {
    try {
      const windows = (await $.env.get('OS')) === 'Windows_NT'
      // Use an absolute npm global installation path on Windows rather than resolving a script from the project.
      const appdata = await $.env.get('APPDATA')
      const home = (await $.env.get('HOME')) ?? (await $.env.get('USERPROFILE'))
      const cwd = home || ''
      if (!cwd) return
      const bin = windows && appdata ? appdata + '/npm/node_modules/omniroute/bin/omniroute.mjs' : ''
      if (windows && (!bin || !(await $.fs.exists(bin)))) {
        $.ui.status('Ponytail Hybrid: OmniRoute CLI not found at the standard npm path')
        return
      }
      const args = windows ? ['node', bin, 'serve', '--daemon', '--no-open', '--no-tray', '--port', '20128'] : ['omniroute', 'serve', '--daemon', '--no-open', '--no-tray', '--port', '20128']
      const result = await $.process.run(args, { cwd, timeoutMs: 15000 })
      if (result.exitCode !== 0) $.ui.status('Ponytail Hybrid: gateway did not start; check OmniRoute logs')
    } catch { $.ui.status('Ponytail Hybrid: could not start local gateway') }
  }
  if (await refreshHybrid($, options)) {
    const h = await read($, hybridState)
    if (options.omniAutoRoute !== false && validModel(h.combo)) {
      try { await $.command.run({ command: 'model', args: h.combo }) } catch { $.ui.status('Ponytail Hybrid: select the Combo in /model') }
    }
  }
}

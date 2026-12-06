export type Tests = {
  state: 'none' | 'pass' | 'fail' | 'stale'
  passed?: number
  failed?: number
}

export type Tokens = { input: number; output: number; cacheRead: number; cacheWrite: number }
export type HybridWindow = { label: string; remainingPercent: number | null; resetAt: string | null; observedAt: string | null }
export type HybridState = { open: boolean; combo: string; models: { id: string; windows: HybridWindow[] }[]; error: string; fetchedAt: string }

export type Band = {
  level: string
  model: string
  cost: number
  spent: number
  turns: number
  turnCosts: number[]
  tokens: Tokens
  busyMs: number
  name: string
  project: string
  session: string
  transcript: string
  reused: string[]
  created: string[]
  removed: string[]
  openCallers: string[]
  tests: Tests
  details: boolean
}

declare module 'claude-code' {
  interface PluginState {
    'ponytail-hybrid': { band: Band; hybrid: HybridState }
  }
}

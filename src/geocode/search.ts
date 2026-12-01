import type { LatLon } from '../geo/geo.ts'
import { buildPhotonUrl, MIN_CHARS, parsePhoton, withinRange, type SearchLang, type Suggestion } from './photon.ts'

export { MIN_CHARS }
/** Quiet time after the last key before a request is sent (osm-etiquette.md, Photon). */
export const DEBOUNCE_MS = 300
/** A request that has not answered by now is given up. */
export const REQUEST_TIMEOUT_MS = 8000
/** Answers kept in memory for the session. */
export const MEMORY_ENTRIES = 20

export type SearchStatus = 'idle' | 'short' | 'loading' | 'results' | 'empty' | 'far' | 'offline' | 'error'
export type SearchState = { status: SearchStatus; /** The trimmed text the state is about. */ query: string; results: readonly Suggestion[] }

export type SearchDeps = {
  fetch: typeof globalThis.fetch
  /** Where results are biased to: the start (the player's location). Read when a request is sent. */
  bias: () => LatLon
  lang: () => SearchLang
  online: () => boolean
  /** Results farther than this from the bias are dropped. */
  maxRangeM: number
}

const IDLE: SearchState = { status: 'idle', query: '', results: [] }

/**
 * Search as you type, politely: 3 characters, 300 ms of quiet, one request in flight (a newer query aborts the older),
 * answers of an older query ignored, the last 20 answers remembered. Pure: no DOM, timers from the global scope.
 */
export class DestinationSearch {
  private state: SearchState = IDLE
  private listeners = new Set<() => void>()
  private seq = 0
  private timer: ReturnType<typeof setTimeout> | undefined
  private deadline: ReturnType<typeof setTimeout> | undefined
  private controller: AbortController | undefined
  private memory = new Map<string, Suggestion[]>()

  private deps: SearchDeps

  constructor(deps: SearchDeps) {
    this.deps = deps
  }

  /** Newer sources for where, which language and whether there is a network (read when a request is sent). */
  configure(next: Partial<Pick<SearchDeps, 'bias' | 'lang' | 'online'>>): void {
    this.deps = { ...this.deps, ...next }
  }

  getState = (): SearchState => this.state

  subscribe = (fn: () => void): (() => void) => {
    this.listeners.add(fn)
    return () => this.listeners.delete(fn)
  }

  setQuery(text: string): void {
    const query = text.trim().replace(/\s+/g, ' ')
    if (query === this.state.query && this.state.status !== 'idle') return
    this.cancel()
    const mine = ++this.seq
    if (!query) return this.set(IDLE)
    if ([...query].length < MIN_CHARS) return this.set({ status: 'short', query, results: [] })
    const key = this.key(query)
    const hit = this.memory.get(key)
    if (hit) return this.set(this.answer(query, hit))
    this.set({ status: 'loading', query, results: [] })
    this.timer = setTimeout(() => void this.send(query, mine, key), DEBOUNCE_MS)
  }

  /** Forget the query (a suggestion was chosen, or the field was emptied). */
  clear(): void {
    this.cancel()
    this.seq++
    this.set(IDLE)
  }

  dispose(): void {
    this.clear()
    this.listeners.clear()
  }

  private key(query: string): string {
    const b = this.deps.bias()
    return `${this.deps.lang()}|${b.lat.toFixed(2)},${b.lon.toFixed(2)}|${query.toLowerCase()}`
  }

  private answer(query: string, raw: readonly Suggestion[]): SearchState {
    if (!raw.length) return { status: 'empty', query, results: [] }
    const results = withinRange(raw, this.deps.bias(), this.deps.maxRangeM)
    return results.length ? { status: 'results', query, results } : { status: 'far', query, results: [] }
  }

  private cancel(): void {
    clearTimeout(this.timer)
    clearTimeout(this.deadline)
    this.timer = this.deadline = undefined
    this.controller?.abort()
    this.controller = undefined
  }

  private async send(query: string, mine: number, key: string): Promise<void> {
    this.timer = undefined
    if (!this.deps.online()) return this.finish(mine, { status: 'offline', query, results: [] })
    const controller = new AbortController()
    this.controller = controller
    this.deadline = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS)
    try {
      const res = await this.deps.fetch(buildPhotonUrl(query, this.deps.bias(), this.deps.lang(), this.deps.maxRangeM), { signal: controller.signal, headers: { Accept: 'application/json' } })
      if (!res.ok) throw new Error(`status ${res.status}`)
      const raw = parsePhoton(await res.json())
      if (mine !== this.seq) return
      this.memory.delete(key)
      this.memory.set(key, raw)
      if (this.memory.size > MEMORY_ENTRIES) this.memory.delete(this.memory.keys().next().value!)
      this.finish(mine, this.answer(query, raw))
    } catch {
      this.finish(mine, { status: 'error', query, results: [] })
    }
  }

  /** Apply an outcome only if its query is still the latest one typed. */
  private finish(mine: number, next: SearchState): void {
    if (mine !== this.seq) return
    clearTimeout(this.deadline)
    this.deadline = undefined
    this.controller = undefined
    this.set(next)
  }

  private set(next: SearchState): void {
    this.state = next
    for (const fn of [...this.listeners]) fn()
  }
}

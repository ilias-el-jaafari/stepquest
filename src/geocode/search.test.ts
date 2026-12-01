import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import fc from 'fast-check'
import { DEBOUNCE_MS, DestinationSearch, type SearchDeps } from './search.ts'

const START = { lat: 39.4699, lon: -0.3763 }
const collection = (marker: string, near = true) => ({
  features: [
    { geometry: { coordinates: [near ? -0.3789 : -0.6, near ? 39.4743 : 39.9] }, properties: { name: `${marker} uno`, city: 'València' } },
    { geometry: { coordinates: [near ? -0.38 : -0.6, near ? 39.47 : 39.91] }, properties: { name: `${marker} dos`, city: 'València' } },
  ],
})
const ok = (body: unknown) => ({ ok: true, status: 200, json: async () => body }) as Response

/** A fetch whose answers are released by hand, in any order. */
function manualFetch(ignoreAbort = false) {
  const calls: { url: URL; signal: AbortSignal | undefined; settle: (r: Response | Error) => void }[] = []
  const fetch = vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
    return new Promise<Response>((resolve, reject) => {
      if (!ignoreAbort) init?.signal?.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')))
      calls.push({ url: new URL(String(input)), signal: init?.signal ?? undefined, settle: (r) => (r instanceof Error ? reject(r) : resolve(r)) })
    })
  })
  return { fetch: fetch as unknown as typeof globalThis.fetch, calls, spy: fetch }
}

function make(over: Partial<SearchDeps> = {}, ignoreAbort = false) {
  const m = manualFetch(ignoreAbort)
  const search = new DestinationSearch({ fetch: m.fetch, bias: () => START, lang: () => 'es', online: () => true, maxRangeM: 10_000, ...over })
  return { search, ...m }
}
const flush = async () => {
  for (let i = 0; i < 5; i++) await Promise.resolve()
}

beforeEach(() => vi.useFakeTimers())
afterEach(() => vi.useRealTimers())

describe('DestinationSearch', () => {
  it('waits for 3 characters', async () => {
    const { search, spy } = make()
    search.setQuery('')
    expect(search.getState().status).toBe('idle')
    search.setQuery('me')
    expect(search.getState().status).toBe('short')
    search.setQuery('  me ')
    await vi.advanceTimersByTimeAsync(2000)
    expect(spy).not.toHaveBeenCalled()
  })

  it('debounces: one request, 300 ms after the last key', async () => {
    const { search, spy } = make()
    search.setQuery('mer')
    await vi.advanceTimersByTimeAsync(200)
    search.setQuery('merc')
    await vi.advanceTimersByTimeAsync(200)
    search.setQuery('merca')
    expect(search.getState().status).toBe('loading')
    await vi.advanceTimersByTimeAsync(DEBOUNCE_MS - 1)
    expect(spy).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(1)
    expect(spy).toHaveBeenCalledTimes(1)
    expect(DEBOUNCE_MS).toBeGreaterThanOrEqual(300)
  })

  it('sends the query, the bias, the language and shows the results', async () => {
    const { search, calls } = make({ lang: () => 'en' })
    search.setQuery('Mercado Central')
    await vi.advanceTimersByTimeAsync(DEBOUNCE_MS)
    expect(calls[0]!.url.searchParams.get('q')).toBe('Mercado Central')
    expect(calls[0]!.url.searchParams.get('lang')).toBe('en')
    expect(calls[0]!.url.searchParams.get('lat')).toBe('39.4699')
    expect(calls[0]!.url.searchParams.get('bbox')).toMatch(/^-?[\d.]+,-?[\d.]+,-?[\d.]+,-?[\d.]+$/)
    calls[0]!.settle(ok(collection('Mercado')))
    await flush()
    expect(search.getState().status).toBe('results')
    expect(search.getState().results.map((r) => r.label)).toEqual(['Mercado uno, València', 'Mercado dos, València'])
  })

  it('aborts the older request when a newer query starts, and ignores its late answer', async () => {
    const { search, calls } = make()
    search.setQuery('aaa')
    await vi.advanceTimersByTimeAsync(DEBOUNCE_MS)
    search.setQuery('bbb')
    expect(calls[0]!.signal!.aborted).toBe(true)
    await vi.advanceTimersByTimeAsync(DEBOUNCE_MS)
    calls[1]!.settle(ok(collection('bbb')))
    await flush()
    calls[0]!.settle(ok(collection('aaa')))
    await flush()
    expect(search.getState().query).toBe('bbb')
    expect(search.getState().results.every((r) => r.label.startsWith('bbb'))).toBe(true)
  })

  it('keeps one request in flight at a time', async () => {
    const { search, calls } = make()
    let open = 0
    let max = 0
    for (const q of ['abc', 'abcd', 'abcde']) {
      search.setQuery(q)
      await vi.advanceTimersByTimeAsync(DEBOUNCE_MS)
      open = calls.filter((c) => !c.signal!.aborted).length
      max = Math.max(max, open)
    }
    expect(max).toBe(1)
  })

  it('drops results beyond the planning range; says "far" when all are', async () => {
    const { search, calls } = make()
    search.setQuery('lejos')
    await vi.advanceTimersByTimeAsync(DEBOUNCE_MS)
    calls[0]!.settle(ok(collection('lejos', false)))
    await flush()
    expect(search.getState()).toMatchObject({ status: 'far', results: [] })
    search.setQuery('mixto')
    await vi.advanceTimersByTimeAsync(DEBOUNCE_MS)
    const mixed = collection('mixto')
    mixed.features.push(...collection('mixto', false).features)
    calls[1]!.settle(ok(mixed))
    await flush()
    expect(search.getState().results).toHaveLength(2)
  })

  it('says "empty" when Photon knows nothing', async () => {
    const { search, calls } = make()
    search.setQuery('zzzzzz')
    await vi.advanceTimersByTimeAsync(DEBOUNCE_MS)
    calls[0]!.settle(ok({ features: [] }))
    await flush()
    expect(search.getState().status).toBe('empty')
  })

  it('says "error" on a network failure, a bad status and bad JSON, and recovers on the next query', async () => {
    const { search, calls } = make()
    search.setQuery('abc')
    await vi.advanceTimersByTimeAsync(DEBOUNCE_MS)
    calls[0]!.settle(new TypeError('Failed to fetch'))
    await flush()
    expect(search.getState().status).toBe('error')
    search.setQuery('abcd')
    await vi.advanceTimersByTimeAsync(DEBOUNCE_MS)
    calls[1]!.settle({ ok: false, status: 429, json: async () => ({}) } as Response)
    await flush()
    expect(search.getState().status).toBe('error')
    search.setQuery('abcde')
    await vi.advanceTimersByTimeAsync(DEBOUNCE_MS)
    calls[2]!.settle({ ok: true, status: 200, json: async () => Promise.reject(new SyntaxError('bad')) } as unknown as Response)
    await flush()
    expect(search.getState().status).toBe('error')
    search.setQuery('abcdef')
    await vi.advanceTimersByTimeAsync(DEBOUNCE_MS)
    calls[3]!.settle(ok(collection('ok')))
    await flush()
    expect(search.getState().status).toBe('results')
  })

  it('says "offline" and sends nothing without a connection', async () => {
    const { search, spy } = make({ online: () => false })
    search.setQuery('mercado')
    await vi.advanceTimersByTimeAsync(DEBOUNCE_MS)
    expect(search.getState().status).toBe('offline')
    expect(spy).not.toHaveBeenCalled()
  })

  it('gives up on a request that never answers', async () => {
    const { search } = make()
    search.setQuery('mercado')
    await vi.advanceTimersByTimeAsync(DEBOUNCE_MS + 9000)
    expect(search.getState().status).toBe('error')
  })

  it('serves a repeated query from memory without a request', async () => {
    const { search, calls, spy } = make()
    search.setQuery('mercado')
    await vi.advanceTimersByTimeAsync(DEBOUNCE_MS)
    calls[0]!.settle(ok(collection('m')))
    await flush()
    search.setQuery('otro')
    search.setQuery('Mercado ')
    expect(search.getState().status).toBe('results')
    await vi.advanceTimersByTimeAsync(2000)
    expect(spy).toHaveBeenCalledTimes(1)
  })

  it('clear() forgets the query and cancels what is out', async () => {
    const { search, calls } = make()
    search.setQuery('mercado')
    await vi.advanceTimersByTimeAsync(DEBOUNCE_MS)
    search.clear()
    expect(calls[0]!.signal!.aborted).toBe(true)
    calls[0]!.settle(ok(collection('m')))
    await flush()
    expect(search.getState()).toMatchObject({ status: 'idle', query: '', results: [] })
  })

  it('tells listeners about every change', async () => {
    const { search } = make()
    const seen: string[] = []
    const off = search.subscribe(() => seen.push(search.getState().status))
    search.setQuery('mercado')
    off()
    search.setQuery('otro mas')
    expect(seen).toEqual(['loading'])
  })

  it.each([false, true])('property: whatever the order the answers arrive in, the results shown always belong to the latest query (fetch honours abort: %s)', async (honours) => {
    await fc.assert(
      fc.asyncProperty(fc.integer({ min: 2, max: 6 }), fc.infiniteStream(fc.nat()), fc.array(fc.boolean(), { minLength: 6, maxLength: 6 }), async (n, rng, failures) => {
        const { search, calls } = make({}, !honours)
        const queries = Array.from({ length: n }, (_, i) => `q${String.fromCharCode(97 + i)}${i}x`)
        const it = rng[Symbol.iterator]()
        const shown: { query: string; labels: string[] }[] = []
        search.subscribe(() => {
          const s = search.getState()
          shown.push({ query: s.query, labels: s.results.map((r) => r.label) })
        })
        // Type every query (each long enough to start a request), releasing answers at random moments.
        const pending = new Set<number>()
        for (const [i, q] of queries.entries()) {
          search.setQuery(q)
          await vi.advanceTimersByTimeAsync(DEBOUNCE_MS)
          pending.add(i)
          if (it.next().value! % 2 === 0 && pending.size) {
            const pick = [...pending][it.next().value! % pending.size]!
            pending.delete(pick)
            calls[pick]!.settle(failures[pick] ? new TypeError('x') : ok(collection(queries[pick]!)))
            await flush()
          }
        }
        // The rest arrive in a random order.
        while (pending.size) {
          const pick = [...pending][it.next().value! % pending.size]!
          pending.delete(pick)
          calls[pick]!.settle(failures[pick] ? new TypeError('x') : ok(collection(queries[pick]!)))
          await flush()
        }
        const last = queries[n - 1]!
        expect(search.getState().query).toBe(last)
        for (const s of shown) for (const label of s.labels) expect(label.startsWith(s.query), `${label} under ${s.query}`).toBe(true)
        const final = search.getState()
        if (failures[n - 1]) expect(final.status).toBe('error')
        else expect(final.results.map((r) => r.label)).toEqual([`${last} uno, València`, `${last} dos, València`])
        search.dispose()
      }),
      { numRuns: 60 },
    )
  })
})

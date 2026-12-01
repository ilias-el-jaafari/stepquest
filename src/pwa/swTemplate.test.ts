import { describe, expect, it, vi } from 'vitest'
import indexHtml from '../../index.html?raw'
import template from './sw.template.js?raw'

/** Routing requirement 17.12: search answers from Photon never reach the service worker's cache. */
function load() {
  const source = template
  const listeners: Record<string, (e: unknown) => void> = {}
  const self = { location: { origin: 'https://ilias.github.io' }, registration: { scope: 'https://ilias.github.io/stepquest/' }, addEventListener: (t: string, fn: (e: unknown) => void) => (listeners[t] = fn), skipWaiting: () => {}, clients: { claim: async () => {} } }
  new Function('self', 'caches', 'fetch', 'URL', source)(self, { match: async () => undefined }, async () => ({ ok: false }), URL)
  return listeners
}

describe('service worker template', () => {
  it('leaves the Photon search (a cross-origin GET) to the network: no respondWith, so nothing is cached', () => {
    const { fetch } = load()
    const respondWith = vi.fn()
    fetch!({ request: { method: 'GET', mode: 'cors', url: 'https://photon.komoot.io/api/?q=mercado&limit=5&lang=es' }, respondWith })
    expect(respondWith).not.toHaveBeenCalled()
  })

  it('still handles its own files', () => {
    const { fetch } = load()
    const respondWith = vi.fn()
    fetch!({ request: { method: 'GET', mode: 'no-cors', url: 'https://ilias.github.io/stepquest/assets/app.js' }, respondWith })
    expect(respondWith).toHaveBeenCalledTimes(1)
  })

  it('needs no content security policy change: the page has none', () => {
    expect(indexHtml).not.toMatch(/Content-Security-Policy/i)
  })
})

import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import App from './App.tsx'
import { AudioEngine, setAudioEngineForTests } from './audio/engine.ts'
import { loadAudioSettings } from './audio/settings.ts'
import { en } from './i18n/en.ts'
import { es } from './i18n/es.ts'
import { I18nProvider } from './i18n/index.ts'
import { DEMO_AREA } from './osm/demoArea.ts'

/**
 * Routing requirement 17 (task L1): the walk starts where you are, and A → B asks "Where do you want to go?".
 * Photon is a mocked `fetch`: no test touches the network.
 */

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean
}

let host: HTMLDivElement
let root: Root
let photon: ReturnType<typeof vi.fn>

const END = DEMO_AREA.defaultEnd
const collection = (...names: string[]) => ({
  features: names.map((name, i) => ({ geometry: { coordinates: [END.lon + i * 0.0004, END.lat] }, properties: { name, street: 'Carrer de Ejemplo', housenumber: String(i + 1), city: 'València' } })),
})

function mockPhoton(answer: () => Promise<unknown>) {
  photon = vi.fn(async (input: RequestInfo | URL) => {
    if (!String(input).startsWith('https://photon.komoot.io/api/')) throw new TypeError('no network in tests')
    const body = await answer()
    return { ok: true, status: 200, json: async () => body } as Response
  })
  vi.stubGlobal('fetch', photon)
}

beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  localStorage.clear()
  localStorage.setItem('stepquest.locale', 'en')
  localStorage.setItem('stepquest.onboarded', '1')
  setAudioEngineForTests(new AudioEngine(loadAudioSettings()))
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
})

afterEach(async () => {
  await act(async () => root.unmount())
  host.remove()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

async function waitFor(check: () => boolean, ms = 10_000) {
  const start = Date.now()
  while (!check()) {
    if (Date.now() - start > ms) throw new Error('timed out')
    await act(async () => new Promise((r) => setTimeout(r, 50)))
  }
}
const button = (text: string) => [...host.querySelectorAll('button')].find((b) => b.textContent?.includes(text))
const field = () => host.querySelector<HTMLInputElement>('input[role="combobox"]')
const options = () => [...host.querySelectorAll('[role="option"]')]

async function mount() {
  await act(async () => root.render(<I18nProvider><App /></I18nProvider>))
  await waitFor(() => !!button('Plan quest') && !button('Plan quest')!.disabled)
}
async function goOneWay() {
  await act(async () => host.querySelector<HTMLButtonElement>('[role="radio"]:not([aria-checked="true"])')!.click())
}
async function type(value: string) {
  const input = field()!
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, value)
    input.dispatchEvent(new Event('input', { bubbles: true }))
  })
}
const key = (k: string) => act(async () => void field()!.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true })))

describe('the start is where you are (requirement 17.1)', () => {
  it('shows no way to place, type or load a start, in either mode', async () => {
    await mount()
    for (const mode of ['loop', 'oneway']) {
      if (mode === 'oneway') await goOneWay()
      const text = host.textContent ?? ''
      expect(host.querySelector('[aria-label="Tap the map to place"]'), mode).toBeNull()
      expect(button('Load this area'), mode).toBeUndefined()
      expect(host.querySelector('details.advanced'), mode).toBeNull()
      expect(text).not.toMatch(/Pick a start|set your start|Coordinates|Load live map/i)
    }
  })

  it('has no start-picking words left in the dictionaries', () => {
    for (const [name, table] of [['en', en], ['es', es]] as const) {
      for (const key of ['place.label', 'place.start', 'place.end', 'area.load', 'area.outside', 'data.coords', 'data.load', 'data.badCoords'])
        expect(Object.keys(table), `${name} ${key}`).not.toContain(key)
      for (const [k, v] of Object.entries(table)) expect(v, `${name} ${k}`).not.toMatch(/(set|pick|move|nudge) (the|your) start|(poner|elige|mueve|colocar)\b.*\b(la|tu) salida/i)
    }
  })

  it('says what to do when the location is denied, and offers no start to pick', async () => {
    Object.defineProperty(navigator, 'geolocation', {
      configurable: true,
      value: { getCurrentPosition: (_ok: unknown, fail: (e: unknown) => void) => fail({ code: 1, message: 'denied' }) },
    })
    await act(async () => root.render(<I18nProvider><App /></I18nProvider>))
    await waitFor(() => !!button('Use my location'))
    await act(async () => button('Use my location')!.click())
    await waitFor(() => !!host.querySelector('[data-testid="locate-error"]'))
    const text = host.querySelector('[data-testid="locate-error"]')!.textContent!
    expect(text).toContain(en['loc.err.denied'])
    expect(text).toMatch(/turn it on/i)
    expect(text).toMatch(/demo/i)
    expect(text).not.toMatch(/tap the map/i)
  })
})

describe('destination search (requirement 17.4 to 17.10)', () => {
  it('appears only in A → B, in the app language', async () => {
    await mount()
    expect(field()).toBeNull()
    await goOneWay()
    expect(field()).not.toBeNull()
    expect(host.textContent).toContain(en['dest.label'])
    expect(field()!.getAttribute('aria-autocomplete')).toBe('list')
    expect(field()!.getAttribute('aria-expanded')).toBe('false')
  })

  it('speaks Spanish', async () => {
    localStorage.setItem('stepquest.locale', 'es')
    await act(async () => root.render(<I18nProvider><App /></I18nProvider>))
    await waitFor(() => !!button('Planear misión'))
    await act(async () => host.querySelector<HTMLButtonElement>('[role="radio"]:not([aria-checked="true"])')!.click())
    expect(host.textContent).toContain('¿A dónde quieres ir?')
  })

  it('waits for 3 characters, then lists suggestions with the credit, and sends nothing before the pause', async () => {
    mockPhoton(async () => collection('Mercado Central', 'Mercado de Colón'))
    await mount()
    await goOneWay()
    await type('me')
    expect(host.querySelector('[data-testid="dest-hint"]')?.textContent).toBe(en['dest.min'])
    await type('merc')
    expect(photon).not.toHaveBeenCalled()
    await waitFor(() => options().length === 2)
    expect(photon).toHaveBeenCalledTimes(1)
    const url = new URL(String(photon.mock.calls[0]![0]))
    expect(url.searchParams.get('q')).toBe('merc')
    expect(url.searchParams.get('lang')).toBe('en')
    expect(url.searchParams.get('bbox')).not.toBeNull()
    expect(url.searchParams.get('limit')).toBe('5')
    expect(url.searchParams.get('lat')).toBe(String(Number(DEMO_AREA.defaultStart.lat.toFixed(5))))
    expect(options().map((o) => o.textContent)).toEqual(['Mercado Central, Carrer de Ejemplo 1, València', 'Mercado de Colón, Carrer de Ejemplo 2, València'])
    expect(host.querySelector('[data-testid="dest-credit"]')?.textContent).toBe('Search: Photon · © OpenStreetMap')
    expect(field()!.getAttribute('aria-expanded')).toBe('true')
    expect(host.querySelector('[role="listbox"]')!.id).toBe(field()!.getAttribute('aria-controls'))
  })

  it('moves with the arrow keys and plans the chosen place with Enter', async () => {
    mockPhoton(async () => collection('Mercado Central', 'Mercado de Colón'))
    await mount()
    await goOneWay()
    await type('mercado')
    await waitFor(() => options().length === 2)
    await key('ArrowDown')
    await key('ArrowDown')
    expect(options()[1]!.getAttribute('aria-selected')).toBe('true')
    expect(field()!.getAttribute('aria-activedescendant')).toBe(options()[1]!.id)
    await key('Enter')
    expect(field()!.value).toBe('Mercado de Colón, Carrer de Ejemplo 2, València')
    await waitFor(() => !!button('Start quest'), 20_000)
    expect(host.querySelector('[data-testid="plan-error"]')).toBeNull()
  })

  it('plans when a suggestion is tapped, and names the finish on the map', async () => {
    mockPhoton(async () => collection('Mercado Central'))
    await mount()
    await goOneWay()
    await type('mercado')
    await waitFor(() => options().length === 1)
    await act(async () => (options()[0] as HTMLElement).click())
    await waitFor(() => !!button('Start quest'), 20_000)
    expect(host.querySelector('[data-testid="finish-note"]')?.textContent).toContain('Mercado Central')
    expect(options()).toHaveLength(0)
  })

  it('Escape closes the list', async () => {
    mockPhoton(async () => collection('Mercado Central'))
    await mount()
    await goOneWay()
    await type('mercado')
    await waitFor(() => options().length === 1)
    await key('Escape')
    expect(field()!.getAttribute('aria-expanded')).toBe('false')
  })

  it.each([
    ['finds nothing', async () => ({ features: [] }), 'dest.empty'],
    ['fails', async () => Promise.reject(new TypeError('Failed to fetch')), 'dest.error'],
    ['finds only places out of range', async () => ({ features: [{ geometry: { coordinates: [2.17, 41.38] }, properties: { name: 'Barcelona' } }] }), 'dest.far'],
  ] as const)('a search that %s says so in Wisp’s voice, with the way out', async (_what, answer, copy) => {
    mockPhoton(answer as () => Promise<unknown>)
    await mount()
    await goOneWay()
    await type('lugar raro')
    await waitFor(() => !!host.querySelector('[data-testid="dest-error"]'))
    expect(host.querySelector('[data-testid="dest-error"]')!.textContent).toBe(en[copy])
    expect(en[copy]).toMatch(/tap the map/i)
    // The planner stays usable.
    expect(button('Plan quest')).toBeDefined()
  })

  it('offline: says so and sends nothing', async () => {
    mockPhoton(async () => collection('x'))
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false)
    await mount()
    await goOneWay()
    await type('mercado')
    await waitFor(() => !!host.querySelector('[data-testid="dest-error"]'))
    expect(host.querySelector('[data-testid="dest-error"]')!.textContent).toBe(en['dest.offline'])
    expect(photon).not.toHaveBeenCalled()
  })
})

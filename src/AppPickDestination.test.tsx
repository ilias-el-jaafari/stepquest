import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import App from './App.tsx'
import { AudioEngine, setAudioEngineForTests } from './audio/engine.ts'
import { loadAudioSettings } from './audio/settings.ts'
import type { LatLon } from './geo/geo.ts'
import { en } from './i18n/en.ts'
import { es } from './i18n/es.ts'
import { I18nProvider } from './i18n/index.ts'
import { DEMO_AREA } from './osm/demoArea.ts'

/** Routing requirement 18 (task N1): pick the destination on the map, review the pin, confirm it. */

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean
}

type MapProps = { onTap: (p: LatLon, zoom: number) => void; onLongPress?: (p: LatLon, zoom: number) => void; longPress?: boolean; markers: { end?: LatLon; pending?: LatLon } }
const seen = vi.hoisted(() => ({ props: undefined as unknown as MapProps, spot: { lat: 0, lon: 0 } as { lat: number; lon: number } }))
const END = DEMO_AREA.defaultEnd
const SPOT = { lat: END.lat + 0.002, lon: END.lon }
const SPOT2 = { lat: END.lat - 0.002, lon: END.lon + 0.001 }

// The map is replaced by buttons that tap and long-press a place on it (the real map reads touch gestures; mapInput tests cover those).
vi.mock('./ui/MapView.tsx', async () => {
  const { memo } = await import('react')
  return {
    MapView: memo(function MapView(p: MapProps) {
      seen.props = p
      return (
        <div data-testid="map-canvas">
          <button type="button" data-testid="tap" onClick={() => p.onTap(seen.spot, 16)}>tap</button>
          <button type="button" data-testid="long" onClick={() => p.onLongPress?.(seen.spot, 16)}>long</button>
        </div>
      )
    }),
  }
})

let host: HTMLDivElement
let root: Root

beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  localStorage.clear()
  localStorage.setItem('stepquest.onboarded', '1')
  setAudioEngineForTests(new AudioEngine(loadAudioSettings()))
  seen.spot = SPOT
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
  vi.stubGlobal('fetch', vi.fn(async () => { throw new TypeError('no network in tests') }))
})
afterEach(async () => {
  await act(async () => root.unmount())
  host.remove()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

async function waitFor(check: () => boolean, ms = 20_000) {
  const start = Date.now()
  while (!check()) {
    if (Date.now() - start > ms) throw new Error('timed out')
    await act(async () => new Promise((r) => setTimeout(r, 50)))
  }
}
const q = (id: string) => host.querySelector<HTMLElement>(`[data-testid="${id}"]`)
const button = (text: string) => [...host.querySelectorAll('button')].find((b) => b.textContent?.includes(text))
const press = (el: Element | null | undefined) => act(async () => void (el as HTMLElement).click())
const key = (k: string) => act(async () => void document.body.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true })))
const planner = () => host.querySelector('.sheet.planner')!

async function mount(locale: 'en' | 'es' = 'en') {
  localStorage.setItem('stepquest.locale', locale)
  await act(async () => root.render(<I18nProvider><App /></I18nProvider>))
  const plan = locale === 'en' ? 'Plan quest' : 'Planear misión'
  await waitFor(() => !!button(plan) && !button(plan)!.disabled)
}
const goOneWay = () => press(host.querySelector('[role="radio"]:not([aria-checked="true"])'))
const spotAt = (p: LatLon) => void (seen.spot = p)

describe('the "Pick on map" button and the hint (requirement 18.1, 18.8)', () => {
  it('A → B shows the button next to the search field, labelled, with the hint while no finish is set', async () => {
    await mount()
    expect(q('dest-pick')).toBeNull()
    await goOneWay()
    const b = q('dest-pick')!
    expect(b.textContent).toBe(en['dest.pick'])
    expect(b.getAttribute('aria-label')).toBe(en['dest.pickAria'])
    expect(b.closest('.input-row')?.querySelector('input[role="combobox"]')).not.toBeNull()
  })

  it('Spanish names the button and the banner', async () => {
    await mount('es')
    await goOneWay()
    expect(q('dest-pick')!.textContent).toBe(es['dest.pick'])
    await press(q('dest-pick'))
    expect(q('dest-banner')!.textContent).toContain('Toca el mapa para elegir a dónde vas')
  })

  it('pressing it collapses the planner, shows the banner and turns pick mode on', async () => {
    await mount()
    await goOneWay()
    expect(planner().classList.contains('collapsed')).toBe(false)
    await press(q('dest-pick'))
    expect(planner().classList.contains('collapsed')).toBe(true)
    expect(q('dest-banner')!.textContent).toContain(en['dest.pickBanner'])
    expect(q('dest-bar')).toBeNull()
  })

  it('Cancel (button and Escape) leaves pick mode and shows the planner again', async () => {
    await mount()
    await goOneWay()
    await press(q('dest-pick'))
    await press(q('dest-pick-cancel'))
    expect(q('dest-banner')).toBeNull()
    expect(planner().classList.contains('collapsed')).toBe(false)
    await press(q('dest-pick'))
    await key('Escape')
    expect(q('dest-banner')).toBeNull()
    expect(planner().classList.contains('collapsed')).toBe(false)
  })
})

describe('a pending pin (requirement 18.2, 18.4, 18.5)', () => {
  it.each([['tap'], ['long']])('a %s drops a pin that is not the finish until "Go here"', async (how) => {
    await mount()
    await goOneWay()
    const endBefore = seen.props.markers.end
    await press(q(how))
    expect(q('dest-bar')).not.toBeNull()
    expect(seen.props.markers.pending).toBeDefined()
    expect(seen.props.markers.end).toEqual(endBefore)
    expect(q('finish-note')).toBeNull()
    expect(button('Start quest')).toBeUndefined()
  })

  it('a second tap moves the pin; Cancel removes it and changes nothing else', async () => {
    await mount()
    await goOneWay()
    const endBefore = seen.props.markers.end
    await press(q('tap'))
    const first = seen.props.markers.pending
    spotAt(SPOT2)
    await press(q('tap'))
    expect(seen.props.markers.pending).not.toEqual(first)
    await press(q('dest-pin-cancel'))
    expect(q('dest-bar')).toBeNull()
    expect(seen.props.markers.pending).toBeUndefined()
    expect(seen.props.markers.end).toEqual(endBefore)
  })

  it('the pin works at any time in A → B, with no pick mode: no banner, planner not collapsed', async () => {
    await mount()
    await goOneWay()
    await press(q('long'))
    expect(q('dest-banner')).toBeNull()
    expect(planner().classList.contains('collapsed')).toBe(false)
    expect(q('dest-bar')).not.toBeNull()
  })

  it('Go here (and Enter) sets the finish as a chosen result does, plans at once and shows the planner with the result', async () => {
    await mount()
    await goOneWay()
    await press(q('dest-pick'))
    await press(q('tap'))
    await press(button(en['dest.go']))
    expect(q('dest-bar')).toBeNull()
    expect(q('dest-banner')).toBeNull()
    expect(planner().classList.contains('collapsed')).toBe(false)
    await waitFor(() => !!button('Start quest'))
    expect(seen.props.markers.pending).toBeUndefined()
    expect(seen.props.markers.end).toEqual(SPOT)

    spotAt(SPOT2)
    await press(q('tap'))
    await key('Enter')
    expect(q('dest-bar')).toBeNull()
    await waitFor(() => !!button('Start quest'))
  })

  it('a pending pin is forgotten on a mode change and on leaving the map tab', async () => {
    await mount()
    await goOneWay()
    await press(q('tap'))
    await press(host.querySelector('[role="radio"]:not([aria-checked="true"])'))
    expect(q('dest-bar')).toBeNull()
    await goOneWay()
    expect(q('dest-bar')).toBeNull()
    await press(q('tap'))
    expect(q('dest-bar')).not.toBeNull()
    await press([...host.querySelectorAll<HTMLElement>('[role="tab"]')].find((t) => /Bag/.test(t.textContent ?? '')))
    expect(seen.props.markers.pending).toBeUndefined()
  })

  it('a pending pin is forgotten when the plan starts', async () => {
    await mount()
    await goOneWay()
    await press(q('tap'))
    await press(button('Plan quest'))
    expect(q('dest-bar')).toBeNull()
  })
})

describe('Loop mode (requirement 18.7)', () => {
  it('has no button, ignores taps and long-presses, and turns the long-press guard off', async () => {
    await mount()
    expect(q('dest-pick')).toBeNull()
    expect(seen.props.longPress).toBe(false)
    await press(q('tap'))
    await press(q('long'))
    expect(q('dest-bar')).toBeNull()
    expect(q('dest-banner')).toBeNull()
    expect(seen.props.markers.pending).toBeUndefined()
    await goOneWay()
    expect(seen.props.longPress).toBe(true)
  })
})

import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { I18nProvider } from '../i18n/index.ts'
import { DAYLIGHT_MINUTES, resetForceDayPref, setForceDayOn } from '../render/forceDay.ts'
import { MapRenderer } from '../render/MapRenderer.ts'
import { TileGrid } from '../tiles/grid.ts'
import { MapView } from './MapView.tsx'

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean
}

let host: HTMLDivElement
let root: Root
beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  localStorage.clear()
  localStorage.setItem('stepquest.locale', 'en')
  resetForceDayPref()
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
})
afterEach(async () => {
  await act(async () => root.unmount())
  host.remove()
  vi.restoreAllMocks()
  localStorage.clear()
  resetForceDayPref()
})

const grid = new TileGrid({ south: 39.49, west: -0.4, north: 39.5, east: -0.39 })
const start = { lat: 39.491, lon: -0.399 }
const show = () =>
  act(async () =>
    root.render(
      <I18nProvider>
        <MapView map={grid} route={undefined} markers={{ start }} focus={[start]} focusKey="f" onTap={() => {}} home={start} />
      </I18nProvider>,
    ),
  )

describe('map lighting clock with force daytime', () => {
  it('uses local noon when the toggle is on at mount', async () => {
    setForceDayOn(true)
    const spy = vi.spyOn(MapRenderer.prototype, 'setClockOverride')
    await show()
    expect(spy).toHaveBeenLastCalledWith(DAYLIGHT_MINUTES)
  })

  it('keeps the real clock when off, and follows a toggle on an open map at once', async () => {
    const spy = vi.spyOn(MapRenderer.prototype, 'setClockOverride')
    await show()
    expect(spy).toHaveBeenLastCalledWith(undefined)
    await act(async () => setForceDayOn(true))
    expect(spy).toHaveBeenLastCalledWith(DAYLIGHT_MINUTES)
    await act(async () => setForceDayOn(false))
    expect(spy).toHaveBeenLastCalledWith(undefined)
  })

  it('does not touch the demo clock', async () => {
    setForceDayOn(true)
    const at = vi.spyOn(MapRenderer.prototype, 'setClockAt')
    await show()
    expect(at).not.toHaveBeenCalled()
  })
})

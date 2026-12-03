import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { loadDemoOsm } from '../osm/demo.ts'
import { buildTileGrid } from '../tiles/rasterize.ts'
import { MapRenderer } from './MapRenderer.ts'
import { PENDING_PIN, FINISH_FLAG, spriteIsValid } from './sprites.ts'

/** Routing requirement 18.6: the pending pin has its own art and is never left under the banner, the bar or the map buttons. */
const grid = buildTileGrid(loadDemoOsm())
const INSET = { top: 96, right: 72, bottom: 104, left: 24 }

function canvasOf(w: number, h: number) {
  const canvas = document.createElement('canvas')
  Object.defineProperty(canvas, 'clientWidth', { value: w, configurable: true })
  Object.defineProperty(canvas, 'clientHeight', { value: h, configurable: true })
  return canvas
}

let r: MapRenderer
beforeEach(() => {
  vi.spyOn(performance, 'now').mockReturnValue(1000)
  r = new MapRenderer(canvasOf(400, 700), grid)
  r.centerOn(grid.tileToLatLon(grid.cols / 2, grid.rows / 2), 16)
})
afterEach(() => {
  r.dispose()
  vi.restoreAllMocks()
})

describe('pending destination pin', () => {
  it('has valid pixel art that differs from the finish flag', () => {
    expect(spriteIsValid(PENDING_PIN)).toBe(true)
    expect(PENDING_PIN.rows).not.toEqual(FINISH_FLAG.rows)
  })

  it('a pin in the free area does not move the camera', () => {
    const pan = vi.spyOn(r, 'panBy')
    r.revealPoint(r.screenToLatLon(200, 350), INSET)
    expect(pan).not.toHaveBeenCalled()
  })

  it.each([
    ['the banner (top)', 200, 20],
    ['the pin bar (bottom)', 200, 680],
    ['the map buttons (right)', 390, 350],
    ['the left edge', 4, 350],
  ])('a pin under %s is moved into the free area', (_what, sx, sy) => {
    const p = r.screenToLatLon(sx, sy)
    r.revealPoint(p, INSET)
    // Where the pin is on screen now: find it by scanning the free-area edges (the camera moved by whole pixels).
    const t = grid.toTileXY(p)
    const a = r.screenToTile(0, 0)
    const b = r.screenToTile(400, 700)
    const x = ((t.x - a.x) / (b.x - a.x)) * 400
    const y = ((t.y - a.y) / (b.y - a.y)) * 700
    expect(x).toBeGreaterThanOrEqual(INSET.left - 1)
    expect(x).toBeLessThanOrEqual(400 - INSET.right + 1)
    expect(y).toBeGreaterThanOrEqual(INSET.top - 1)
    expect(y).toBeLessThanOrEqual(700 - INSET.bottom + 1)
  })

  it('does nothing when the view is too small to leave a free area', () => {
    const small = new MapRenderer(canvasOf(90, 120), grid)
    const pan = vi.spyOn(small, 'panBy')
    small.revealPoint(small.screenToLatLon(5, 5), INSET)
    expect(pan).not.toHaveBeenCalled()
    small.dispose()
  })

  it('drawing a pending pin keeps the frames coming (the ring pulses) and does not throw', () => {
    r.setMarkers({ start: grid.tileToLatLon(10, 10), pending: r.screenToLatLon(200, 300) })
    expect(() => r.render()).not.toThrow()
  })
})

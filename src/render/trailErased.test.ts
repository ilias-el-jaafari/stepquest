import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { loadDemoOsm } from '../osm/demo.ts'
import { cumulativeDistances, pointAlong } from '../routing/checkpoints.ts'
import { buildTileGrid } from '../tiles/rasterize.ts'
import { FADE_TOLERANCE_PX, FOOT_SIZE } from './footprintLayer.ts'
import type { Lighting } from './daylight.ts'
import type { LightingLayer } from './lightingLayer.ts'
import { OverlayLayer } from './overlayLayer.ts'
import { installSoftCanvas } from './testing/softCanvas.ts'
import type { View } from './view.ts'

// The footprint trail fades at the hero's feet (map-rendering requirement 6a.4): bright prints never lie
// behind the *shown* hero, faded prints never lie ahead of it. The cutoff follows the glide, not the last fix.
const grid = buildTileGrid(loadDemoOsm())
const at = (tx: number, ty: number) => grid.tileToLatLon(tx, ty)
const cx = Math.floor(grid.cols / 2)
const cy = Math.floor(grid.rows / 2)
const pts = [at(cx, cy), at(cx + 80, cy), at(cx + 80, cy + 80)]
const cum = cumulativeDistances(pts)
const total = cum.at(-1)!
const route = { points: pts, checkpoints: [{ index: 1, point: pts[2]!, distanceM: total, isFinish: true }] }
const SCALE = 16
const START = grid.toTileXY(pts[0]!)
// Tile (0, 0) sits so that the route start is at (100, 1000): the whole east leg (80 tiles = 1280 px) is on screen.
const view: View = { w: 2000, h: 2000, dpr: 1, zoom: 16, cssW: 2000, cssH: 2000, scale: SCALE, originX: 100 - START.x * SCALE, originY: 1000 - START.y * SCALE, camX: 0, camY: 0, detail: true }
type Trail = { draw(c: CanvasRenderingContext2D, v: View, px: number, m: number): number }
const trailOf = (o: OverlayLayer) => (o as unknown as { trail: Trail }).trail

let now = 0
let restore: () => void
beforeEach(() => {
  restore = installSoftCanvas()
  now = 0
  vi.spyOn(performance, 'now').mockImplementation(() => now)
})
afterEach(() => {
  restore()
  vi.restoreAllMocks()
})

/** Walk 60 s on the first (east) leg; at every 250 ms frame return the smallest print-to-hero gap (px) and the lead of the sprite over the fix. */
function walk(simulated: boolean) {
  const o = new OverlayLayer(grid, {} as LightingLayer)
  o.setRoute(route)
  const mps = simulated ? 5 : 1.6
  const fixEvery = simulated ? 1000 : 2000
  let worstBright = Infinity
  let worstFadedAhead = -Infinity
  let lead = 0
  let drawnAny = 0
  let fadedAny = 0
  for (let t = 0; t <= 60_000; t += 250) {
    now = t
    if (t % fixEvery === 0) {
      const a = (mps * t) / 1000
      o.setQuest({ player: pointAlong(pts, cum, a), accuracyM: simulated ? undefined : 5, collected: 0, alongM: a, simMps: simulated ? mps : undefined })
    }
    const hero = o.walkerTile(t)!
    const shown = o.heroAlongM(t)!
    lead = Math.max(lead, shown - ((mps * Math.floor(t / fixEvery) * fixEvery) / 1000))
    // The whole overlay frame; footprint stamps are the 3-argument blits of a 9 × 9 canvas (px = 1 at this zoom).
    const bright: number[] = []
    const faded: number[] = []
    const ctx = new Proxy({} as Record<string, unknown>, {
      get: (target, k) =>
        k === 'drawImage'
          ? (img: { width: number; height: number }, x: number, ...rest: number[]) => {
              if (rest.length === 1 && img.width === FOOT_SIZE && img.height === FOOT_SIZE) {
                ;((Number(target.globalAlpha) < 1 ? faded : bright)).push(x + FOOT_SIZE / 2)
              }
            }
          : typeof k === 'string' && k in target ? target[k] : () => ({ addColorStop: () => {} }),
      set: (target, k, val) => ((target[k as string] = val), true),
    }) as unknown as CanvasRenderingContext2D
    o.draw(ctx, view, { lamps: 0 } as Lighting, t)
    const heroX = view.originX + hero.x * SCALE
    const onLeg = (x: number) => x < view.originX + (START.x + 80) * SCALE
    drawnAny += bright.length + faded.length
    // Bright prints on the east leg must not sit behind the sprite; faded prints must not sit ahead of it.
    for (const x of bright.filter(onLeg)) worstBright = Math.min(worstBright, x - heroX)
    for (const x of faded.filter(onLeg)) worstFadedAhead = Math.max(worstFadedAhead, x - heroX)
    fadedAny += faded.length
  }
  return { worstBright, worstFadedAhead, lead, drawnAny, fadedAny }
}

describe('footprints fade at the shown hero', () => {
  for (const simulated of [true, false]) {
    it(`${simulated ? 'simulated walk' : 'real GPS walk'}: bright prints stay at or ahead of the sprite, faded prints stay at or behind it, and the sprite leads the fix`, () => {
      const { worstBright, worstFadedAhead, lead, drawnAny, fadedAny } = walk(simulated)
      expect(drawnAny).toBeGreaterThan(100)
      expect(fadedAny).toBeGreaterThan(100)
      expect(lead).toBeGreaterThan(0.5) // the sprite really is ahead of the last fix, else the test proves nothing
      expect(worstBright).toBeGreaterThanOrEqual(-FADE_TOLERANCE_PX - 1)
      expect(worstFadedAhead).toBeLessThanOrEqual(FADE_TOLERANCE_PX + 1)
    })
  }

  it('draws the whole trail while no hero progress is known (planner)', () => {
    const o = new OverlayLayer(grid, {} as LightingLayer)
    o.setRoute(route)
    const n = vi.fn()
    expect(trailOf(o).draw({ drawImage: n, globalAlpha: 1 } as unknown as CanvasRenderingContext2D, view, 1, -Infinity)).toBeGreaterThan(100)
    expect(n).toHaveBeenCalled()
  })
})

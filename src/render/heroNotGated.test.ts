import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ghostAlongM, paceFor, pausePacer, resumePacer, startPacer, type PacerPlan } from '../ghost/pacer.ts'
import type { GhostPose } from '../ghost/art.ts'
import { loadDemoOsm } from '../osm/demo.ts'
import { cumulativeDistances, pointAlong } from '../routing/checkpoints.ts'
import { buildTileGrid } from '../tiles/rasterize.ts'
import type { LightingLayer } from './lightingLayer.ts'
import { OverlayLayer } from './overlayLayer.ts'
import { installSoftCanvas } from './testing/softCanvas.ts'

// Task 94 (ghost-guide G9): the hero moves only with the player's steps; nothing on Wisp's side may stall it.
const grid = buildTileGrid(loadDemoOsm())
const at = (tx: number, ty: number) => grid.tileToLatLon(tx, ty)
const cx = Math.floor(grid.cols / 2)
const cy = Math.floor(grid.rows / 2)
const pts = [at(cx, cy), at(cx + 80, cy), at(cx + 80, cy + 80)]
const cum = cumulativeDistances(pts)
const total = cum.at(-1)!
const route = { points: pts, checkpoints: [{ index: 1, point: pts[2]!, distanceM: total, isFinish: true }] }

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

/** Metres along the first leg (east from the start) of a shown position, in tiles. */
const metres = (p: { x: number }) => (p.x - grid.toTileXY(pts[0]!).x) * grid.metresPerTile

/**
 * Walk the hero at `kmh` for 40 s (a fix every second, real GPS or the simulator), with Wisp at 5 km/h. Every
 * 300 ms something changes on Wisp's side: its pose (a line it says), a pause and resume of its clock, or a
 * re-render that hands the overlay the same fix again. Returns the shown progress every 100 ms and Wisp's.
 */
function walk(kmh: number, simulated: boolean) {
  const o = new OverlayLayer(grid, {} as LightingLayer)
  o.setRoute(route)
  const mps = kmh / 3.6
  let plan: PacerPlan = startPacer(0, paceFor(0.75))
  const poses: GhostPose[] = ['float', 'happy', 'boo']
  const hero: number[] = []
  const ghost: number[] = []
  let fix = { player: pts[0], accuracyM: simulated ? undefined : 5, collected: 0, alongM: 0, simMps: simulated ? mps : undefined }
  for (let t = 0; t <= 40_000; t += 100) {
    now = t
    if (t % 1000 === 0) {
      const a = (mps * t) / 1000
      fix = { ...fix, player: pointAlong(pts, cum, a), alongM: a }
      o.setQuest(fix)
    } else if (t % 300 === 0) {
      const k = (t / 300) % 3
      if (k === 0) o.setGhost({ plan, pose: poses[(t / 300) % 3]! })
      if (k === 1) {
        plan = resumePacer(pausePacer(plan, t), t)
        o.setGhost({ plan, pose: 'float' })
      }
      // The same fix again (a new object, as React makes on a re-render).
      if (k === 2) o.setQuest({ ...fix })
    }
    hero.push(metres(o.walkerTile(t)!))
    ghost.push(ghostAlongM(plan, t, total))
  }
  return { hero, ghost }
}

describe('the hero never waits for Wisp (G9, task 94)', () => {
  for (const simulated of [false, true]) {
    for (const kmh of [6.5, 3.5]) {
      it(`${simulated ? 'simulated' : 'real GPS'} walker at ${kmh} km/h advances with every step, before and after the overtake`, () => {
        const { hero, ghost } = walk(kmh, simulated)
        const mps = kmh / 3.6
        // Faster than Wisp: the hero overtakes it; slower: Wisp stays ahead.
        const crossed = hero.findIndex((h, i) => h > ghost[i]!)
        if (kmh > 5) expect(crossed).toBeGreaterThan(0)
        else expect(crossed).toBe(-1)
        // After the start-up second: progress never goes back and never stands still for a 200 ms window.
        for (let i = 12; i < hero.length; i++) {
          expect(hero[i]!).toBeGreaterThanOrEqual(hero[i - 1]! - 1e-6)
          expect(hero[i]! - hero[i - 2]!).toBeGreaterThan(0.5 * mps * 0.2)
        }
        // And it keeps up with the steps: within 2 s of walking of where the player is.
        expect(hero.at(-1)!).toBeGreaterThan(mps * 40 - 2 * mps - 3)
      })
    }
  }

  it('a hero update with the same fix does not re-aim the glide', () => {
    const o = new OverlayLayer(grid, {} as LightingLayer)
    o.setRoute(route)
    const q = (a: number) => ({ player: pointAlong(pts, cum, a), accuracyM: 5, collected: 0, alongM: a })
    for (let t = 0; t <= 3000; t += 1000) {
      now = t
      o.setQuest(q(1.8 * (t / 1000)))
    }
    now = 3400
    const before = o.walkerTile(3500)!
    o.setQuest(q(1.8 * 3))
    expect(o.walkerTile(3500)).toEqual(before)
  })

  it("reports the hero's shown progress for Wisp's gap, and none off the line with real GPS", () => {
    const o = new OverlayLayer(grid, {} as LightingLayer)
    o.setRoute(route)
    o.setQuest({ player: pts[0], accuracyM: undefined, collected: 0, alongM: 0, simMps: 2 })
    now = 1000
    o.setQuest({ player: pointAlong(pts, cum, 1), accuracyM: undefined, collected: 0, alongM: 1, simMps: 2 })
    expect(o.heroAlongM(2000)).toBeCloseTo(2 * 2, 6)
    const r = new OverlayLayer(grid, {} as LightingLayer)
    r.setRoute(route)
    r.setQuest({ player: pts[0], accuracyM: 5, collected: 0, alongM: 0, offRoute: true })
    expect(r.heroAlongM(0)).toBeUndefined()
  })
})

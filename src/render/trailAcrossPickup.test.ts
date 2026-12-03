import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { loadDemoOsm } from '../osm/demo.ts'
import { createQuest } from '../quest/quest.ts'
import { QuestSession } from '../quest/session.ts'
import type { QuestRoute } from '../quest/types.ts'
import { cumulativeDistances, placeCheckpoints, pointAlong } from '../routing/checkpoints.ts'
import { buildTileGrid } from '../tiles/rasterize.ts'
import { questOverlay } from '../ui/questOverlay.ts'
import type { Lighting } from './daylight.ts'
import { FADE_TOLERANCE_PX, FOOT_SIZE } from './footprintLayer.ts'
import type { LightingLayer } from './lightingLayer.ts'
import { OverlayLayer } from './overlayLayer.ts'
import { RouteLine } from './routeWalker.ts'
import { installSoftCanvas } from './testing/softCanvas.ts'
import type { View } from './view.ts'

// Map-rendering 6a.4 d: the bright/faded boundary stays at the shown hero on every leg, across gem pickups, the
// pickup dialogue (a re-render that hands the map the same fix), the last leg to the flag and a rebuilt map.
const grid = buildTileGrid(loadDemoOsm())
const at = (tx: number, ty: number) => grid.tileToLatLon(tx, ty)
const cx = Math.floor(grid.cols / 2) - 60
const cy = Math.floor(grid.rows / 2) - 60
// A "Z": east, south, east, 60 tiles (300 m) each. Three checkpoints: gem 1 and gem 2 at the corners, the flag at the end.
const pts = [at(cx, cy), at(cx + 60, cy), at(cx + 60, cy + 60), at(cx + 120, cy + 60)]
const cum = cumulativeDistances(pts)
const total = cum.at(-1)!
const route: QuestRoute = { mode: 'oneway', points: pts, distanceM: total, steps: Math.round(total / 0.75), targetSteps: Math.round(total / 0.75), checkpoints: placeCheckpoints(pts, 3) }
const line = new RouteLine(pts.map((p) => grid.toTileXY(p)), total)
const SCALE = 16
const corners = pts.slice(1, -1).map((p) => grid.toTileXY(p))
const NO_STORE = { getItem: () => null, setItem: () => {}, removeItem: () => {} }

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

/** Draw one overlay frame centred on the hero; return the centres (tile units) of the footprint stamps. */
function frame(o: OverlayLayer, t: number): { x: number; y: number; faded: boolean }[] {
  const hero = o.walkerTile(t)!
  const view: View = { w: 1200, h: 1200, dpr: 1, zoom: 16, cssW: 1200, cssH: 1200, scale: SCALE, originX: Math.round(600 - hero.x * SCALE), originY: Math.round(600 - hero.y * SCALE), camX: hero.x, camY: hero.y, detail: true }
  const out: { x: number; y: number; faded: boolean }[] = []
  const ctx = new Proxy({} as Record<string, unknown>, {
    get: (target, k) =>
      k === 'drawImage'
        ? (img: { width: number; height: number }, x: number, y: number, ...rest: number[]) => {
            // Footprint stamps are the 3-argument blits of a 9 × 9 canvas (px = 1 at this zoom).
            if (rest.length === 0 && img.width === FOOT_SIZE && img.height === FOOT_SIZE) {
              out.push({ x: (x + FOOT_SIZE / 2 - view.originX) / SCALE, y: (y + FOOT_SIZE / 2 - view.originY) / SCALE, faded: Number(target.globalAlpha) < 1 })
            }
          }
        : typeof k === 'string' && k in target ? target[k] : () => ({ addColorStop: () => {} }),
    set: (target, k, val) => ((target[k as string] = val), true),
  }) as unknown as CanvasRenderingContext2D
  o.draw(ctx, view, { lamps: 0 } as Lighting, t)
  return out
}

/**
 * Device px by which a stamp lies behind (positive) or ahead of (negative) the sprite, measured on the route
 * geometry (where the print is drawn), among stamps within 6 tiles of the hero and away from corners.
 */
function alongPx(stamps: { x: number; y: number }[], hero: { x: number; y: number }, shownM: number): number[] {
  const out: number[] = []
  for (const s of stamps) {
    if (Math.hypot(s.x - hero.x, s.y - hero.y) > 6) continue
    // The trail cuts each corner diagonally, so a print there is nearer the leg before it than its own: skip them.
    if (corners.some((c) => Math.hypot(s.x - c.x, s.y - c.y) < 2)) continue
    const p = line.project(s, shownM, 40, 40)
    if (p.offsetU > 1) continue
    out.push(((shownM - p.alongM) / grid.metresPerTile) * SCALE)
  }
  return out
}

type Leg = { worstBrightBehind: number; worstFadedAhead: number; faded: number; lead: number; prints: number; frames: number }

/**
 * Walk the whole route through the real quest session, a frame every 250 ms. The map gets exactly what the quest
 * screen gives it (`questOverlay`); after each pickup the dialogue's re-render hands it the same fix again, and
 * every 300 ms Wisp's side re-renders too. Returns per leg (gems collected) the worst print behind the sprite,
 * the sprite's largest lead over the last fix, and whether the shown progress ever went back.
 */
function walk(simulated: boolean, hooks: { atFix?: (o: OverlayLayer, t: number) => OverlayLayer } = {}) {
  let o = new OverlayLayer(grid, {} as LightingLayer)
  o.setRoute(route)
  const mps = simulated ? 5 : 1.6
  const fixEvery = simulated ? 1000 : 2000
  // ×3.6 makes the simulator walk 5 m/s (5 km/h × 3.6), the speed `questOverlay` reports to the map.
  const q0 = createQuest(route, { strideM: 0.75, area: { kind: 'demo' }, simulated, now: 0, id: 'trail', sim: simulated ? { timeScale: 3.6, noiseM: 0 } : undefined })
  const session = new QuestSession(q0, { store: NO_STORE, now: () => now })
  o.setQuest(questOverlay(session.state))
  const legs: Leg[] = []
  let back = 0
  let lastShown = -Infinity
  let pickedAt = -Infinity
  let finishedAt = Infinity
  for (let t = 0; t <= finishedAt + 5000 && t < 800_000; t += 250) {
    now = t
    if (t % fixEvery === 0 && session.running) {
      const truth = Math.min(total, (mps * t) / 1000)
      const out = session.handleFix({ ...pointAlong(pts, cum, truth), accuracy: 5, timestamp: t })
      if (out.events.some((e) => e.type === 'collected')) pickedAt = t
      if (out.events.some((e) => e.type === 'finished')) finishedAt = t
      o.setQuest(questOverlay(session.state))
      if (hooks.atFix) o = hooks.atFix(o, t)
    }
    // The pickup dialogue types out and closes about 3 s later: each step re-renders the screen.
    if (t - pickedAt > 0 && t - pickedAt <= 5000 && t % 500 === 0) o.setQuest(questOverlay(session.state))
    if (t % 300 === 0) o.setQuest({ ...questOverlay(session.state) })
    const stamps = frame(o, t)
    const hero = o.walkerTile(t)!
    const shown = o.heroAlongM(t)!
    if (shown < lastShown - 1e-9) back = Math.max(back, lastShown - shown)
    lastShown = Math.max(lastShown, shown)
    const leg = (legs[session.state.collected] ??= { worstBrightBehind: -Infinity, worstFadedAhead: -Infinity, faded: 0, lead: 0, prints: 0, frames: 0 })
    leg.frames++
    leg.prints += stamps.length
    leg.faded += stamps.filter((s) => s.faded).length
    leg.lead = Math.max(leg.lead, shown - session.state.alongM)
    for (const d of alongPx(stamps.filter((s) => !s.faded), hero, shown)) leg.worstBrightBehind = Math.max(leg.worstBrightBehind, d)
    for (const d of alongPx(stamps.filter((s) => s.faded), hero, shown)) leg.worstFadedAhead = Math.max(leg.worstFadedAhead, -d)
  }
  return { legs, back, finished: finishedAt < Infinity, collected: session.state.collected }
}

describe('footprints fade at the shown hero across gem pickups (6a.4 d)', () => {
  for (const simulated of [true, false]) {
    it(`${simulated ? 'simulated walk' : 'real GPS walk'}: every leg, to the flag, fades behind the sprite, stays bright ahead, and the progress never goes back`, () => {
      const { legs, back, finished, collected } = walk(simulated)
      expect(finished).toBe(true)
      expect(collected).toBe(3)
      // Legs 0 to 2 end at gem 1, gem 2 and the flag.
      for (const k of [0, 1, 2]) {
        const leg = legs[k]!
        expect(leg.frames).toBeGreaterThan(100)
        expect(leg.prints).toBeGreaterThan(1000)
        expect(leg.faded).toBeGreaterThan(100)
        expect(leg.lead).toBeGreaterThan(0.5) // the sprite leads the last fix, so a cutoff at the fix would fail
        expect(leg.worstBrightBehind).toBeLessThanOrEqual(FADE_TOLERANCE_PX + 1)
        expect(leg.worstFadedAhead).toBeLessThanOrEqual(FADE_TOLERANCE_PX + 1)
      }
      expect(back).toBe(0)
    })
  }

  it('a map rebuilt mid-leg after a pickup (moved frame) keeps the hero where it was shown and the fade there', () => {
    let rebuilt: { before: number; after: number; fix: number } | undefined
    const { legs, back } = walk(true, {
      atFix: (o, t) => {
        // Halfway along the second leg, after gem 1: the map view builds a new renderer on the moved frame.
        if (t !== 90_000) return o
        const carry = o.heroCarry(t)
        const next = new OverlayLayer(grid, {} as LightingLayer)
        next.resumeHero(carry)
        next.setRoute(route)
        const q = (o as unknown as { quest: Parameters<OverlayLayer['setQuest']>[0] }).quest
        next.setQuest(q)
        rebuilt = { before: carry!.alongM, after: next.heroAlongM(t)!, fix: q!.alongM }
        return next
      },
    })
    expect(rebuilt).toBeDefined()
    expect(rebuilt!.before - rebuilt!.fix).toBeGreaterThan(0.5) // the old map showed the hero ahead of the fix
    expect(rebuilt!.after).toBeCloseTo(rebuilt!.before, 6)
    expect(back).toBe(0)
    expect(legs[1]!.worstBrightBehind).toBeLessThanOrEqual(FADE_TOLERANCE_PX + 1)
    expect(legs[1]!.worstFadedAhead).toBeLessThanOrEqual(FADE_TOLERANCE_PX + 1)
    expect(legs[1]!.faded).toBeGreaterThan(100)
  })

  it('a carried progress only applies to the same route, and setting the same route again keeps the hero', () => {
    const o = new OverlayLayer(grid, {} as LightingLayer)
    o.setRoute(route)
    o.setQuest({ player: pts[0], accuracyM: undefined, collected: 0, alongM: 0, simMps: 5 })
    now = 4000
    const shown = o.heroAlongM(now)!
    expect(shown).toBeGreaterThan(15)
    o.setRoute(route)
    expect(o.heroAlongM(now)).toBe(shown)

    const other = { ...route, points: [...pts] }
    const fresh = new OverlayLayer(grid, {} as LightingLayer)
    fresh.resumeHero(o.heroCarry(now))
    fresh.setRoute(other)
    fresh.setQuest({ player: pts[0], accuracyM: undefined, collected: 0, alongM: 0, simMps: 5 })
    expect(fresh.heroAlongM(now)).toBe(0)
  })
})

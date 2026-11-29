// Test helper (task 93): run a simulated quest the way the app does (simulator → applyFix → RouteWalker on the
// frame clock) and record what the screen shows, to check that the walker takes every turn.
import { destination, type LatLon } from '../geo/geo.ts'
import { RouteLine, RouteWalker } from '../render/routeWalker.ts'
import { placeCheckpoints } from '../routing/checkpoints.ts'
import { applyFix, createQuest, trackFor, type QuestState } from './quest.ts'
import { SimWalker } from './simulate.ts'
import type { QuestRoute } from './types.ts'

const ORIGIN: LatLon = { lat: 39.4935, lon: -0.392 }

/** A polyline from legs of [bearing°, metres]. */
export function polyline(legs: readonly (readonly [number, number])[], origin = ORIGIN): LatLon[] {
  let p = origin
  const out = [p]
  for (const [bearing, m] of legs) {
    p = destination(p, bearing, m)
    out.push(p)
  }
  return out
}

export function routeOf(points: LatLon[], gems = 4): QuestRoute {
  const track = trackFor({ points } as QuestRoute)
  return { mode: 'oneway', points, distanceM: track.total, steps: Math.round(track.total / 0.75), targetSteps: Math.round(track.total / 0.75), checkpoints: placeCheckpoints(points, gems) }
}

export type SimRun = {
  quest: QuestState
  totalM: number
  /** Route line in local metres (x east, y north), 1 unit = 1 m. */
  line: RouteLine
  /** Shown walker every frame, in metres. */
  shown: { x: number; y: number; alongM: number }[]
  /** Quest progress after every fix, and the simulator's true progress then. */
  fixes: { alongM: number; trueM: number }[]
}

/** Simulate a whole walk at `timeScale` (fix every 2 simulated seconds, frames every `frameMs` real ms). */
export function simulateWalk(route: QuestRoute, opts: { noiseM: number; seed?: number; timeScale?: number; frameMs?: number; speedKmh?: number } = { noiseM: 0 }): SimRun {
  const timeScale = opts.timeScale ?? 20
  const frameMs = opts.frameMs ?? 50
  const speedKmh = opts.speedKmh ?? 5
  const track = trackFor(route)
  const line = new RouteLine(track.xy, track.total)
  const sim = new SimWalker(track, { noiseM: opts.noiseM, seed: opts.seed ?? 7, speedKmh })
  let quest = createQuest(route, { strideM: 0.75, area: { kind: 'demo' }, simulated: true, now: 0, id: 'turns', sim: { timeScale, noiseM: opts.noiseM } })
  const walker = new RouteWalker()
  walker.setLine(line)
  walker.setSim((speedKmh / 3.6) * timeScale)
  walker.observe(quest.alongM, 0)
  const shown: SimRun['shown'] = []
  const fixes: SimRun['fixes'] = []
  let emitted = -2
  const endS = track.total / (speedKmh / 3.6) + 30
  for (let real = 0; (real / 1000) * timeScale <= endS; real += frameMs) {
    const simS = (real / 1000) * timeScale
    while (emitted + 2 <= simS && quest.finishedAt === undefined) {
      emitted += 2
      quest = applyFix(quest, sim.fixAt(emitted)).state
      fixes.push({ alongM: quest.alongM, trueM: sim.alongAt(emitted) })
      walker.observe(quest.alongM, real)
    }
    const p = walker.at(real)!
    shown.push({ x: p.x, y: p.y, alongM: p.alongM })
  }
  return { quest, totalM: track.total, line, shown, fixes }
}

/** Distance from a point to the polyline, metres. */
export function offLine(line: RouteLine, p: { x: number; y: number }): number {
  let best = Infinity
  for (let i = 1; i < line.pts.length; i++) {
    const a = line.pts[i - 1]!
    const b = line.pts[i]!
    const vx = b.x - a.x
    const vy = b.y - a.y
    const len2 = vx * vx + vy * vy
    const k = len2 === 0 ? 0 : Math.max(0, Math.min(1, ((p.x - a.x) * vx + (p.y - a.y) * vy) / len2))
    best = Math.min(best, Math.hypot(p.x - (a.x + vx * k), p.y - (a.y + vy * k)))
  }
  return best
}

/** Length of the drawn path (sum of the frame-to-frame moves), metres. */
export function pathLength(shown: SimRun['shown']): number {
  let s = 0
  for (let i = 1; i < shown.length; i++) s += Math.hypot(shown[i]!.x - shown[i - 1]!.x, shown[i]!.y - shown[i - 1]!.y)
  return s
}

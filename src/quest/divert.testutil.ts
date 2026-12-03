// Test helper: a synthetic walker that follows a straight route, then leaves it at a chosen angle.
import { destination, type LatLon } from '../geo/geo.ts'
import { placeCheckpoints } from '../routing/checkpoints.ts'
import { applyFix, createQuest, type QuestEvent, type QuestState } from './quest.ts'
import { prng } from './simulate.ts'
import type { GpsFix, QuestRoute } from './types.ts'

export const ORIGIN: LatLon = { lat: 39.4935, lon: -0.392 }

/** Straight 2 km due east (bearing 90°), 4 gems. */
export function eastRoute(): QuestRoute {
  const points = Array.from({ length: 21 }, (_, i) => destination(ORIGIN, 90, i * 100))
  return { mode: 'oneway', points, distanceM: 2000, steps: 2667, targetSteps: 2667, checkpoints: placeCheckpoints(points, 4) }
}

export const newQuest = (route: QuestRoute = eastRoute()): QuestState => createQuest(route, { strideM: 0.75, area: { kind: 'demo' }, simulated: false, now: 0, id: 'div' })

export type Leg = { bearing: number; metres: number }

export type Walk = {
  legs: Leg[]
  speedMps: number
  intervalS: number
  accuracy: number
  /** Jitter radius around the true position, metres (uniform in a disc, seeded). */
  jitterM?: number
  seed?: number
  /** Perpendicular wobble (amplitude m, period s) added to the true position, relative to the first leg. */
  wobble?: { ampM: number; periodS: number }
  start?: LatLon
  /** After the legs, keep emitting fixes at the last position for this long (a standing walker), seconds. */
  standS?: number
}

export type Step = { fix: GpsFix; walkedM: number; trueAt: LatLon }

/** The fixes of a walk, with the true distance walked at each. */
export function fixesOf(w: Walk): Step[] {
  const rand = prng(w.seed ?? 1)
  const out: Step[] = []
  let p = w.start ?? ORIGIN
  let walked = 0
  let t = 0
  const total = w.legs.reduce((m, l) => m + l.metres, 0)
  let legIdx = 0
  let legDone = 0
  const standUntil = (w.standS ?? 0) * 1000
  let endedAt: number | undefined
  while (walked < total - 1e-9 || (endedAt !== undefined && t < endedAt + standUntil)) {
    const dt = w.intervalS
    let move = w.speedMps * dt
    t += dt * 1000
    while (move > 1e-9 && legIdx < w.legs.length) {
      const leg = w.legs[legIdx]!
      const step = Math.min(move, leg.metres - legDone)
      p = destination(p, leg.bearing, step)
      legDone += step
      move -= step
      walked += step
      if (legDone >= leg.metres - 1e-9) {
        legIdx++
        legDone = 0
      }
    }
    let q = p
    if (w.wobble) q = destination(q, (w.legs[0]!.bearing + 90) % 360, w.wobble.ampM * Math.sin((2 * Math.PI * t) / 1000 / w.wobble.periodS))
    const j = w.jitterM ?? 0
    if (j > 0) q = destination(q, rand() * 360, j * Math.sqrt(rand()))
    out.push({ fix: { lat: q.lat, lon: q.lon, accuracy: w.accuracy, timestamp: t }, walkedM: walked, trueAt: p })
    if (walked >= total - 1e-9 && endedAt === undefined) endedAt = t
  }
  return out
}

export type RunResult = {
  state: QuestState
  /** Per fix: events and the true walked distance. */
  log: { events: QuestEvent[]; walkedM: number; timestamp: number; state: QuestState }[]
}

export function runWalk(steps: Step[], q: QuestState = newQuest(), cfg?: Parameters<typeof applyFix>[2]): RunResult {
  const log: RunResult['log'] = []
  for (const s of steps) {
    const r = applyFix(q, s.fix, cfg)
    q = r.state
    log.push({ events: r.events, walkedM: s.walkedM, timestamp: s.fix.timestamp, state: q })
  }
  return { state: q, log }
}

/** A walk along the route for `alongM`, then straight at `angle` degrees left of the route bearing (180 = back the way it came). */
export function leaving(angleDeg: number, o: Partial<Walk> & { alongM?: number; awayM?: number } = {}): Walk {
  const alongM = o.alongM ?? 100
  return {
    legs: [
      { bearing: 90, metres: alongM },
      { bearing: (90 - angleDeg + 360) % 360, metres: o.awayM ?? 120 },
    ],
    speedMps: 1.4,
    intervalS: 1,
    accuracy: 5,
    ...o,
  }
}

/** True walked distance at the first fix with a reroute event, minus the distance walked along the route, or undefined. */
export function firstRequestAfter(r: RunResult, alongM: number): { walkedAway: number; timestamp: number } | undefined {
  const hit = r.log.find((l) => l.events.some((e) => e.type === 'reroute'))
  return hit ? { walkedAway: hit.walkedM - alongM, timestamp: hit.timestamp } : undefined
}

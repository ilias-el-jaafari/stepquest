import { describe, expect, it } from 'vitest'
import { destination, haversine } from '../geo/geo.ts'
import { DEMO_AREA } from '../osm/demoArea.ts'
import { loadDemoOsm } from '../osm/demo.ts'
import { WalkGraph } from '../routing/graph.ts'
import { planRoute } from '../routing/planner.ts'
import { safetyContext } from '../routing/safety.ts'
import { createQuest, trackFor } from './quest.ts'
import { patchFits, planReroute } from './reroute.ts'
import { QuestSession } from './session.ts'
import { bearingBetween } from '../routing/planner.ts'
import { pointAt } from './testWalk.testutil.ts'
import type { GpsFix, QuestRoute } from './types.ts'

const NOW = Date.UTC(2026, 10, 22, 12)
const data = loadDemoOsm()
const graph = new WalkGraph(data)
const ctx = safetyContext(graph, data)
const world = { graph, ctx, data, bbox: DEMO_AREA.bbox }
const planned = planRoute(graph, { mode: 'loop', start: DEMO_AREA.defaultStart, targetSteps: 10_000, strideM: 0.75, seed: 1 }, DEMO_AREA.bbox)
if (!planned.ok) throw new Error('route')
const r = planned.route
const route: QuestRoute = { mode: r.mode, points: r.points, distanceM: r.distanceM, steps: r.steps, targetSteps: r.targetSteps, checkpoints: r.checkpoints }
const store = { getItem: () => null, setItem: () => {}, removeItem: () => {} }

/** A walker on the planned route who turns 90° left after `alongM` and walks on, a fix per second at 1.4 m/s. */
function sidewaysWalk(alongM: number, awayFixes: number): GpsFix[] {
  const track = trackFor(route)
  const out: GpsFix[] = []
  let t = 0
  for (let d = 1.4; d <= alongM; d += 1.4) {
    const p = pointAt(track.points, track.cumulative, d)
    out.push({ ...p, accuracy: 5, timestamp: (t += 1000) })
  }
  const last = pointAt(track.points, track.cumulative, alongM)
  const ahead = pointAt(track.points, track.cumulative, alongM + 5)
  const bearing = (bearingBetween(last, ahead) + 270) % 360
  for (let k = 1; k <= awayFixes; k++) out.push({ ...destination(last, bearing, 1.4 * k), accuracy: 5, timestamp: (t += 1000) })
  return out
}

describe('worker and session: a patch computed after a sideways departure (quest 6m)', () => {
  it.each([600, 3500, 5000])('is applied (patchFits) and the next fix is on the new route (departure at %i m)', (alongM) => {
    let clock = 0
    const q = createQuest(route, { strideM: 0.75, area: { kind: 'demo' }, simulated: false, now: 0, id: 'int' })
    const session = new QuestSession(q, { store, credit: () => {}, now: () => clock })
    const fixes = sidewaysWalk(alongM, 60)
    let asked: { ticket: number; snapshot: ReturnType<QuestSession['startReroute']>['snapshot'] } | undefined
    let askedAtFix = -1
    let i = 0
    for (; i < fixes.length; i++) {
      clock = fixes[i]!.timestamp
      const o = session.handleFix(fixes[i]!)
      if (o.wantsReroute) {
        asked = session.startReroute()
        askedAtFix = i
        break
      }
    }
    expect(asked).toBeDefined()
    // The request comes soon after the sideways turn (about 20 m), not after the old 60 m.
    const turnAt = fixes.length - 60
    expect(askedAtFix - turnAt).toBeLessThan(30)
    expect(asked!.snapshot.offRoute).toBe(true)

    // The worker computes the patch from the snapshot (here: the same code, synchronously).
    const patch = planReroute(asked!.snapshot, world, { avoid: [], now: NOW })
    expect(patch).toBeDefined()

    // The walker keeps walking while the worker works (5 fixes, about 7 m).
    for (let k = 1; k <= 5 && i + k < fixes.length; k++) {
      clock = fixes[i + k]!.timestamp
      session.handleFix(fixes[i + k]!)
    }
    expect(patchFits(session.state, patch!)).toBe(true)
    const applied = session.settleReroute(asked!.ticket, patch)
    expect(applied).toBeDefined()
    expect(applied!.offRoute).toBe(false)
    expect(applied!.rerouted).toBe(1)
    expect(applied!.lost).toBe(false)

    // The next fix, on the new route a few metres from its start, stays on it.
    const start = patch!.route.points[0]!
    const next = patch!.route.points[1]!
    const onNew = destination(start, bearingBetween(start, next), Math.min(6, haversine(start, next) / 2))
    clock += 1000
    const after = session.handleFix({ ...onNew, accuracy: 5, timestamp: clock })
    expect(after.state.offRoute).toBe(false)
    expect(after.wantsReroute).toBe(false)
  })
})

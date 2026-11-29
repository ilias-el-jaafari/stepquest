import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { destination, type LatLon } from '../geo/geo.ts'
import { toleranceFor, withinTolerance } from '../geo/steps.ts'
import { placeCheckpoints } from '../routing/checkpoints.ts'
import { gemTotal } from './gems.ts'
import { questGoalSteps } from './goal.ts'
import { applyFix, createQuest, trackFor } from './quest.ts'
import { pointAt } from './testWalk.testutil.ts'
import type { QuestRoute } from './types.ts'

/** Quest requirements 6j and 6k (task K1): a short route is a whole quest. */

const origin = { lat: 39.4935, lon: -0.392 }
const square = (sideM: number): LatLon[] => {
  const b = destination(origin, 90, sideM)
  const c = destination(b, 0, sideM)
  const d = destination(origin, 0, sideM)
  return [origin, b, c, d, origin]
}

describe('questGoalSteps', () => {
  it('keeps the typed goal for a route inside the match window', () => {
    expect(questGoalSteps({ targetSteps: 1000, steps: 1330, withinTolerance: true })).toBe(1000)
  })
  it('uses the real steps of a closest route', () => {
    expect(questGoalSteps({ targetSteps: 500, steps: 1330, withinTolerance: false })).toBe(1330)
  })
  it('property: the quest goal is always inside the match window of the route it plays', () => {
    fc.assert(
      fc.property(fc.integer({ min: 100, max: 20_000 }), fc.integer({ min: 100, max: 20_000 }), (target, steps) => {
        const within = withinTolerance(steps, target, toleranceFor(target))
        const goal = questGoalSteps({ targetSteps: target, steps, withinTolerance: within })
        expect(withinTolerance(steps, goal, toleranceFor(goal))).toBe(true)
      }),
    )
  })
})

describe('a short closest route as a quest', () => {
  const points = square(250) // 1,000 m, 1,333 steps
  const route = (): QuestRoute => ({ mode: 'loop', points, distanceM: 1000, steps: 1333, targetSteps: questGoalSteps({ targetSteps: 500, steps: 1333, withinTolerance: false }), checkpoints: placeCheckpoints(points, 2) })

  it('plays against the route steps, with gems counted once', () => {
    const q = createQuest(route(), { strideM: 0.75, area: { kind: 'demo' }, simulated: true, now: 0, id: 'short' })
    expect(q.route.targetSteps).toBe(1333)
    expect(gemTotal(q.route)).toBe(2)
  })

  it('keeps the 90 % / 50 % arrival rule: not finished at 85 %, finished after the whole loop', () => {
    const r = route()
    const track = trackFor(r)
    const run = (toM: number) => {
      let q = createQuest(r, { strideM: 0.75, area: { kind: 'demo' }, simulated: true, now: 0, id: 'short' })
      let t = 0
      for (let d = 0; d <= toM + 1e-9; d += 10) q = applyFix(q, { ...pointAt(track.points, track.cumulative, Math.min(d, track.total)), accuracy: 5, timestamp: (t += 10_000) }).state
      return q
    }
    expect(run(0).finishedAt).toBeUndefined()
    expect(run(r.distanceM * 0.85).finishedAt).toBeUndefined()
    expect(run(r.distanceM).finishedAt).toBeDefined()
  })
})

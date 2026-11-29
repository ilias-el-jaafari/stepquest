import { describe, expect, it } from 'vitest'
import { destination } from '../geo/geo.ts'
import { applyFix, createQuest } from './quest.ts'
import { plausibleAheadM } from './snap.ts'
import { ARRIVAL_MIN_WALKED, ARRIVAL_PROGRESS } from './collect.ts'
import { offLine, pathLength, polyline, routeOf, simulateWalk } from './cornerTurn.testutil.ts'

// Task 93 (demo-mode D9, quest 6i): the simulated walker takes every turn and covers the whole route.
const ROUTES = {
  L: polyline([[0, 200], [90, 200]]),
  /** Out and back along a street with the two legs 8 m apart: the return leg is close to the way out. */
  U: polyline([[0, 300], [90, 8], [180, 300]]),
  /** A square wave: legs of 40 m with the parallel legs 10 m apart. */
  zigzag: polyline([[0, 40], [90, 10], [180, 40], [90, 10], [0, 40], [90, 10], [180, 40], [90, 10], [0, 40]]),
} as const

describe('simulated walker at sharp turns (regression, task 93)', () => {
  for (const [name, points] of Object.entries(ROUTES)) {
    for (const noiseM of [0, 4]) {
      it(`${name} route, ${noiseM} m of GPS noise: stays on the line, walks its whole length, takes every turn`, () => {
        const run = simulateWalk(routeOf(points), { noiseM })
        // On the polyline at every frame.
        for (const p of run.shown) expect(offLine(run.line, p)).toBeLessThan(0.5)
        // The drawn path is as long as the route: no corner was cut.
        expect(pathLength(run.shown)).toBeGreaterThan(run.totalM * 0.98)
        expect(pathLength(run.shown)).toBeLessThan(run.totalM * 1.02)
        // The shown walker never moves back and never jumps.
        for (let i = 1; i < run.shown.length; i++) {
          const d = run.shown[i]!.alongM - run.shown[i - 1]!.alongM
          expect(d).toBeGreaterThanOrEqual(-1e-9)
          expect(d).toBeLessThan(3)
        }
        // The quest's progress follows the simulator: never a later leg of the route.
        let prev = 0
        for (const f of run.fixes) {
          expect(f.alongM).toBeGreaterThanOrEqual(prev)
          expect(f.alongM - f.trueM).toBeLessThan(3 * noiseM + 12)
          prev = f.alongM
        }
        // Arrival rule intact: finished, with the progress and the odometer it asks for.
        expect(run.quest.finishedAt).toBeDefined()
        expect(run.quest.alongM).toBeGreaterThanOrEqual(ARRIVAL_PROGRESS * run.totalM)
        expect(run.quest.odometer.totalM).toBeGreaterThanOrEqual(ARRIVAL_MIN_WALKED * run.totalM)
        expect(run.quest.collected).toBe(run.quest.route.checkpoints.length)
      })
    }
  }
})

describe('real GPS progress at a U-turn (audit, quest 6i)', () => {
  it('a fix nearer the return leg does not jump progress to it, and no gem on the skipped stretch is taken', () => {
    const route = routeOf(ROUTES.U, 4)
    let q = createQuest(route, { strideM: 0.75, area: { kind: 'demo' }, simulated: false, now: 0, id: 'u' })
    let t = 0
    // Walk 150 m up the way out, a fix every 2 s at 5 km/h.
    for (let m = 0; m <= 150; m += 2.8) q = applyFix(q, { ...destination(ROUTES.U[0]!, 0, m), accuracy: 5, timestamp: (t += 2000) }).state
    const before = q.alongM
    expect(before).toBeGreaterThan(130)
    expect(before).toBeLessThan(160)
    // Two fixes 6 m to the east: closer to the return leg (8 m east) than to the way out.
    for (let k = 0; k < 2; k++) {
      const next = applyFix(q, { ...destination(destination(ROUTES.U[0]!, 0, 153 + k * 2.8), 90, 6), accuracy: 5, timestamp: (t += 2000) }).state
      expect(next.alongM - q.alongM).toBeLessThanOrEqual(plausibleAheadM(2, 5))
      expect(next.alongM).toBeLessThan(200)
      q = next
    }
    expect(q.collected).toBeLessThanOrEqual(route.checkpoints.filter((c) => c.distanceM <= 200).length)
  })
  it('the look-ahead window grows with the time since the last fix and the accuracy', () => {
    expect(plausibleAheadM(2, 5)).toBe(40)
    expect(plausibleAheadM(60, 10)).toBe(200)
    expect(plausibleAheadM(Number.NaN, Number.NaN)).toBe(40)
  })
})

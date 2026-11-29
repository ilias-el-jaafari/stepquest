import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { offLine, pathLength, polyline, routeOf, simulateWalk } from './cornerTurn.testutil.ts'

// Task 93 (demo-mode D9): over random polylines with sharp turns the walker stays on the line and walks all of it.
const sharpRoute = fc
  .record({
    start: fc.integer({ min: 0, max: 359 }),
    legs: fc.array(fc.tuple(fc.integer({ min: 30, max: 80 }), fc.integer({ min: 100, max: 175 }), fc.boolean()), { minLength: 4, maxLength: 8 }),
  })
  .map(({ start, legs }) => {
    let bearing = start
    return polyline(
      legs.map(([m, turn, left]) => {
        const leg = [bearing, m] as const
        bearing = (bearing + (left ? -turn : turn) + 360) % 360
        return leg
      }),
    )
  })

describe('simulated walker on random routes with sharp turns (property, task 93)', () => {
  it('stays on the polyline, never moves back, and its path length equals the route length', () => {
    fc.assert(
      fc.property(sharpRoute, fc.integer({ min: 0, max: 4 }), fc.integer({ min: 1, max: 1000 }), (points, noiseM, seed) => {
        const run = simulateWalk(routeOf(points, 3), { noiseM, seed })
        for (const p of run.shown) expect(offLine(run.line, p)).toBeLessThan(0.5)
        for (let i = 1; i < run.shown.length; i++) expect(run.shown[i]!.alongM).toBeGreaterThanOrEqual(run.shown[i - 1]!.alongM - 1e-9)
        const len = pathLength(run.shown)
        expect(Math.abs(len - run.totalM)).toBeLessThan(run.totalM * 0.02 + 1)
        for (const f of run.fixes) expect(f.alongM - f.trueM).toBeLessThan(3 * noiseM + 12)
        expect(run.quest.finishedAt).toBeDefined()
      }),
      { seed: 93, numRuns: 60 },
    )
  })
})

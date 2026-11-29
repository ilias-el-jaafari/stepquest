import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { ENTER_M, EXIT_M, GHOST_LEAD_M, WARMUP_MS, ghostAlongM, nextPacerStatus, pacerAlongM, pacerGapM, paceFor, startPacer, type PacerStatus } from './pacer.ts'

// Task 94 (ghost-guide G6.3, G6.6, G9): Wisp's place is a pure function of the pacer clock.
const pace = paceFor(0.75)

describe("Wisp's place on the route (property)", () => {
  it('is 6 m + pace × elapsed, monotonic in time, clamped to the route and the place it is drawn', () => {
    fc.assert(
      fc.property(fc.array(fc.integer({ min: 0, max: 120_000 }), { minLength: 1, maxLength: 60 }), fc.integer({ min: 1, max: 20 }), fc.integer({ min: 50, max: 20_000 }), (dts, rate, routeM) => {
        const plan = startPacer(0, pace, { rate })
        let t = 0
        let last = -Infinity
        for (const dt of dts) {
          t += dt
          const along = pacerAlongM(plan, t, routeM)
          expect(along).toBeGreaterThanOrEqual(last)
          expect(along).toBeGreaterThanOrEqual(0)
          expect(along).toBeLessThanOrEqual(routeM)
          expect(along).toBeCloseTo(Math.min(routeM, GHOST_LEAD_M + (pace.mps * t * rate) / 1000), 6)
          expect(ghostAlongM(plan, t, routeM)).toBe(along)
          last = along
        }
      }),
    )
  })

  it('does not depend on where the hero is: the gap is hero progress minus that place, for any hero', () => {
    fc.assert(
      fc.property(fc.integer({ min: 0, max: 3_600_000 }), fc.array(fc.double({ min: 0, max: 20_000, noNaN: true }), { minLength: 1, maxLength: 20 }), (t, heroes) => {
        const plan = startPacer(0, pace)
        const routeM = 30_000
        const place = pacerAlongM(plan, t, routeM)
        for (const hero of heroes) {
          // Asking about a hero (ahead or behind) changes nothing about Wisp.
          expect(pacerGapM(plan, t, hero, routeM)).toBeCloseTo(hero - place, 6)
          expect(pacerAlongM(plan, t, routeM)).toBe(place)
        }
      }),
    )
  })
})

describe('chip status thresholds (G6.6)', () => {
  const run = (gaps: number[], start: PacerStatus = 'on') => {
    let s = start
    return gaps.map((g) => (s = nextPacerStatus(s, g, WARMUP_MS + 1)))
  }
  it('says "about level" within 10 m, with hysteresis at 12 and 8 m', () => {
    expect(ENTER_M).toBe(12)
    expect(EXIT_M).toBe(8)
    expect(run([0, 9, -9, 11.9, -11.9])).toEqual(['on', 'on', 'on', 'on', 'on'])
    expect(run([12, 9, 8.5, 8, 0])).toEqual(['ahead', 'ahead', 'ahead', 'on', 'on'])
    expect(run([-12, -9, -8])).toEqual(['behind', 'behind', 'on'])
  })
  it('property: noise of ±3 m around the 10 m border makes at most one change', () => {
    fc.assert(
      fc.property(fc.array(fc.double({ min: 9, max: 11.9, noNaN: true }), { minLength: 2, maxLength: 100 }), (gaps) => {
        const out = run([12, ...gaps], 'on')
        expect(new Set(out)).toEqual(new Set(['ahead']))
      }),
    )
  })
})

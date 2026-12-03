import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { ENTER_M, EXIT_M, GHOST_LEAD_M, WARMUP_MS, ghostAlongM, nextPacerStatus, pacerAlongM, pacerDistanceM, pacerGapM, pausePacer, resumePacer, paceFor, startPacer, type PacerStatus } from './pacer.ts'

// Task 94 (ghost-guide G6.3, G6.6, G9): Wisp's place is a pure function of the pacer clock.
const pace = paceFor(0.75)

describe("Wisp's place on the route (property)", () => {
  it('is 2 m + pace × elapsed, monotonic in time, clamped to the route and the place it is drawn', () => {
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

describe('the start of a walk (task N2, G6.8, G6.9)', () => {
  const paces = fc.double({ min: 3, max: 7, noNaN: true })

  it('puts Wisp exactly 2 m ahead of the anchor at t = 0, for any pace and route', () => {
    fc.assert(
      fc.property(paces, fc.integer({ min: 50, max: 20_000 }), fc.double({ min: 0, max: 5, noNaN: true }), (kmh, routeM, alongM) => {
        const p = paceFor(0.75, { distanceM: kmh, durationMin: 60 })
        const plan = startPacer(123, p, { alongM })
        expect(pacerAlongM(plan, 123, routeM)).toBeCloseTo(Math.min(routeM, alongM + 2), 6)
      }),
    )
  })

  it('is never more than 2 m ahead of the hero at the start moment, whatever the hero progress', () => {
    fc.assert(
      fc.property(fc.double({ min: 0, max: 5_000, noNaN: true }), paces, (hero, kmh) => {
        const p = paceFor(0.75, { distanceM: kmh, durationMin: 60 })
        const plan = startPacer(5_000, p, { alongM: hero })
        expect(pacerGapM(plan, 5_000, hero, 100_000)).toBeGreaterThanOrEqual(-GHOST_LEAD_M - 1e-6)
        expect(pacerGapM(plan, 5_000, hero, 100_000)).toBeLessThanOrEqual(-GHOST_LEAD_M + 1e-6)
      }),
    )
  })

  it('after the start Wisp is at most hero + 2 m + (pace - hero speed) × t', () => {
    fc.assert(
      fc.property(fc.double({ min: 0, max: 400, noNaN: true }), fc.double({ min: 0.5, max: 3, noNaN: true }), fc.integer({ min: 0, max: 3_600 }), (alongM, heroMps, sec) => {
        const plan = startPacer(0, pace, { alongM })
        const hero = alongM + heroMps * sec
        const wisp = pacerAlongM(plan, sec * 1000, 1e9)
        expect(wisp).toBeLessThanOrEqual(hero + GHOST_LEAD_M + (pace.mps - heroMps) * sec + 1e-6)
      }),
    )
  })

  it('never depends on the hero once running: distance equals pace × clock, pauses included', () => {
    fc.assert(
      fc.property(fc.double({ min: 0, max: 500, noNaN: true }), fc.integer({ min: 0, max: 600_000 }), fc.integer({ min: 0, max: 600_000 }), (alongM, run, hidden) => {
        let plan = startPacer(1_000, pace, { alongM })
        plan = pausePacer(plan, 1_000 + run)
        plan = resumePacer(plan, 1_000 + run + hidden)
        // The hidden time did not count.
        expect(pacerDistanceM(plan, 1_000 + run + hidden)).toBeCloseTo(alongM + (pace.mps * run) / 1000, 6)
      }),
    )
  })
})

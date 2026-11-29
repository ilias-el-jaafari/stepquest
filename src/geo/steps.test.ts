import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import {
  clampStride,
  DEFAULT_STRIDE_M,
  MAX_STEPS,
  MAX_TOLERANCE,
  MIN_STEPS,
  TARGET_TOLERANCE,
  toleranceFor,
  metresToSteps,
  stepsToMetres,
  strideFromHeightCm,
  withinTolerance,
} from './steps.ts'

describe('steps and distance', () => {
  it('uses a 0.75 m default stride', () => {
    expect(DEFAULT_STRIDE_M).toBe(0.75)
    expect(stepsToMetres(10_000)).toBe(7500)
    expect(metresToSteps(7500)).toBe(10_000)
  })
  it('honours a custom stride', () => {
    expect(stepsToMetres(10_000, 0.7)).toBeCloseTo(7000, 6)
    expect(metresToSteps(7000, 0.7)).toBe(10_000)
  })
  it('round-trips for many targets', () => {
    for (const steps of [500, 1234, 8000, 10_000, 25_000]) {
      expect(metresToSteps(stepsToMetres(steps, 0.8), 0.8)).toBe(steps)
    }
  })
  it('returns zero for non-positive or invalid input', () => {
    expect(stepsToMetres(0)).toBe(0)
    expect(stepsToMetres(-5)).toBe(0)
    expect(stepsToMetres(Number.NaN)).toBe(0)
    expect(metresToSteps(-1)).toBe(0)
  })
  it('clamps absurd strides', () => {
    expect(clampStride(0.1)).toBe(0.4)
    expect(clampStride(3)).toBe(1.2)
    expect(clampStride(Number.NaN)).toBe(DEFAULT_STRIDE_M)
  })
  it('estimates stride from height', () => {
    expect(strideFromHeightCm(180)).toBeCloseTo(0.75, 2)
    expect(strideFromHeightCm(160)).toBeCloseTo(0.66, 2)
  })
  it('checks the ±5% tolerance', () => {
    expect(withinTolerance(7500, 7500)).toBe(true)
    expect(withinTolerance(7870, 7500)).toBe(true)
    expect(withinTolerance(7880, 7500)).toBe(false)
    expect(withinTolerance(7120, 7500)).toBe(false)
    expect(withinTolerance(10, 0)).toBe(false)
  })
})

describe('toleranceFor (task K1)', () => {
  it('is 5 % from 5,000 steps up and about ±400 steps at 1,000', () => {
    expect(toleranceFor(5000)).toBe(TARGET_TOLERANCE)
    expect(toleranceFor(10_000)).toBe(TARGET_TOLERANCE)
    expect(toleranceFor(60_000)).toBe(TARGET_TOLERANCE)
    expect(toleranceFor(1000) * 1000).toBeCloseTo(400, 6)
    expect(toleranceFor(1000)).toBe(MAX_TOLERANCE)
    expect(toleranceFor(500)).toBe(MAX_TOLERANCE)
  })
  it('accepts a 1,330-step loop for a 1,000-step goal but not for 500', () => {
    expect(withinTolerance(1330, 1000, toleranceFor(1000))).toBe(true)
    expect(withinTolerance(1330, 500, toleranceFor(500))).toBe(false)
  })
  it('handles bad input without NaN', () => {
    for (const v of [Number.NaN, -5, 0, Number.POSITIVE_INFINITY]) {
      const t = toleranceFor(v)
      expect(t).toBeGreaterThanOrEqual(TARGET_TOLERANCE)
      expect(t).toBeLessThanOrEqual(MAX_TOLERANCE)
    }
  })
  it('never falls below 5 % or rises above the cap', () => {
    fc.assert(
      fc.property(fc.integer({ min: MIN_STEPS, max: MAX_STEPS }), (t) => {
        const f = toleranceFor(t)
        expect(f).toBeGreaterThanOrEqual(TARGET_TOLERANCE)
        expect(f).toBeLessThanOrEqual(MAX_TOLERANCE)
      }),
    )
  })
  it('is non-increasing as a fraction of the goal', () => {
    fc.assert(
      fc.property(fc.integer({ min: MIN_STEPS, max: MAX_STEPS }), fc.integer({ min: 0, max: 5000 }), (a, d) => {
        expect(toleranceFor(a + d)).toBeLessThanOrEqual(toleranceFor(a) + 1e-12)
      }),
    )
  })
  it('is continuous: one step of goal moves it by less than 0.001', () => {
    fc.assert(
      fc.property(fc.integer({ min: MIN_STEPS, max: MAX_STEPS }), (t) => {
        expect(Math.abs(toleranceFor(t + 1) - toleranceFor(t))).toBeLessThan(0.001)
      }),
    )
  })
  it('keeps the window in steps sensible: at least the 5 % window, at most 500 from 1,000 to 5,000', () => {
    fc.assert(
      fc.property(fc.integer({ min: MIN_STEPS, max: MAX_STEPS }), (t) => {
        const band = t * toleranceFor(t)
        expect(band).toBeGreaterThanOrEqual(t * TARGET_TOLERANCE - 1e-9)
        if (t >= 1000 && t <= 5000) expect(band).toBeLessThanOrEqual(500)
        // Below 1,000 the window never exceeds the goal's own 40 %.
        if (t < 1000) expect(band).toBeLessThanOrEqual(t * MAX_TOLERANCE + 1e-9)
      }),
    )
  })
  it('keeps the window in steps non-decreasing up to 1,000 steps', () => {
    fc.assert(
      fc.property(fc.integer({ min: MIN_STEPS, max: 999 }), (t) => {
        expect((t + 1) * toleranceFor(t + 1)).toBeGreaterThanOrEqual(t * toleranceFor(t))
      }),
    )
  })
})

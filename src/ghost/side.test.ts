import { describe, expect, it } from 'vitest'
import { WISP_SIDE_FAR_M, WISP_SIDE_NEAR_M, pickSide, sideFade, sideLimit, sideOffset, type Side } from './side.ts'

// Task N4 (ghost-guide G11): Wisp is drawn beside the hero while the two are close.
const S = 32
const W = 48
const base = { dirX: 1, dirY: 0, side: 1 as Side, heroSize: S, wispSize: W, lift: 6, bob: 2 }

describe('sideFade', () => {
  it('is 1 inside 6 m, 0 from 14 m on, and smooth between', () => {
    expect(WISP_SIDE_NEAR_M).toBe(6)
    expect(WISP_SIDE_FAR_M).toBe(14)
    expect(sideFade(0)).toBe(1)
    expect(sideFade(-5.9)).toBe(1)
    expect(sideFade(10)).toBeCloseTo(0.5, 6)
    expect(sideFade(-14)).toBe(0)
    expect(sideFade(30)).toBe(0)
  })
})

describe('sideOffset', () => {
  it('goes to the left of travel: heading right puts Wisp above, heading down puts it on the screen right', () => {
    const r = sideOffset({ ...base, gapM: 0 })
    expect(r.x).toBeCloseTo(0, 6)
    expect(r.y).toBeLessThan(0)
    const d = sideOffset({ ...base, gapM: 0, dirX: 0, dirY: 1 })
    expect(d.y).toBeCloseTo(0, 6)
    expect(d.x).toBeGreaterThan(0)
  })
  it('is mirrored on the other side', () => {
    const a = sideOffset({ ...base, gapM: 0, dirX: 0, dirY: 1 })
    const b = sideOffset({ ...base, gapM: 0, dirX: 0, dirY: 1, side: -1 })
    expect(b.x).toBeCloseTo(-a.x, 6)
  })
  it('is zero for a far ghost', () => {
    expect(sideOffset({ ...base, gapM: 20 })).toEqual({ x: 0, y: 0 })
    expect(sideOffset({ ...base, gapM: -14 })).toEqual({ x: 0, y: 0 })
  })
  it('stays within the limit', () => {
    for (const [dx, dy] of [[1, 0], [0, 1], [1, 1], [-1, 2], [0.6, 0.8]] as const) {
      for (const side of [1, -1] as const) {
        const o = sideOffset({ ...base, gapM: 0, dirX: dx, dirY: dy, side })
        expect(Math.hypot(o.x, o.y)).toBeLessThanOrEqual(sideLimit(S, W))
      }
    }
  })
  it('copes with a route of no direction', () => {
    const o = sideOffset({ ...base, gapM: 0, dirX: 0, dirY: 0 })
    expect(Number.isFinite(o.x + o.y)).toBe(true)
  })
})

describe('pickSide', () => {
  const always = () => true
  it('stays on the left when it fits', () => expect(pickSide(1, always, 10)).toBe(1))
  it('flips to the right only when the left does not fit and the right does', () => {
    expect(pickSide(1, (s) => s === -1, 10)).toBe(-1)
    expect(pickSide(1, () => false, 10)).toBe(1)
  })
  it('returns to the left only with room to spare', () => {
    const fits = (s: Side, slack: number) => s === -1 || slack === 0
    expect(pickSide(-1, fits, 10)).toBe(-1)
    expect(pickSide(-1, always, 10)).toBe(1)
  })
})

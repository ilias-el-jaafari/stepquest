import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { WISP_SIDE_FAR_M, WISP_SIDE_NEAR_M, pickSide, sideFade, sideLimit, sideOffset, type Side } from './side.ts'

// Task N4 (ghost-guide G11).
const size = fc.integer({ min: 8, max: 120 })
const dir = fc.double({ min: -1, max: 1, noNaN: true })
const input = fc.record({ heroSize: size, k: fc.double({ min: 1.2, max: 2, noNaN: true }), dirX: dir, dirY: dir, side: fc.constantFrom<Side>(1, -1), liftF: fc.double({ min: 0, max: 0.2, noNaN: true }), bob: fc.integer({ min: 0, max: 4 }) })
const build = (i: { heroSize: number; k: number; dirX: number; dirY: number; side: Side; liftF: number; bob: number }, gapM: number) => {
  const wispSize = i.heroSize * i.k
  return { gapM, dirX: i.dirX, dirY: i.dirY, side: i.side, heroSize: i.heroSize, wispSize, lift: Math.round(wispSize * i.liftF), bob: i.bob }
}

describe('Wisp beside the hero (property)', () => {
  it('is zero beyond the far distance', () => {
    fc.assert(fc.property(input, fc.double({ min: WISP_SIDE_FAR_M, max: 500, noNaN: true }), fc.boolean(), (i, g, neg) => {
      expect(sideOffset(build(i, neg ? -g : g))).toEqual({ x: 0, y: 0 })
    }))
  })
  it('fades monotonically with the distance', () => {
    fc.assert(fc.property(input, fc.double({ min: 0, max: 20, noNaN: true }), fc.double({ min: 0, max: 20, noNaN: true }), (i, a, b) => {
      const [lo, hi] = a < b ? [a, b] : [b, a]
      expect(sideFade(lo)).toBeGreaterThanOrEqual(sideFade(hi))
      const m = (g: number) => Math.hypot(sideOffset(build(i, g)).x, sideOffset(build(i, g)).y)
      expect(m(lo)).toBeGreaterThanOrEqual(m(hi) - 1e-9)
    }))
  })
  it('is bounded', () => {
    fc.assert(fc.property(input, fc.double({ min: -30, max: 30, noNaN: true }), (i, g) => {
      const o = sideOffset(build(i, g))
      const b = build(i, g)
      expect(Math.hypot(o.x, o.y)).toBeLessThanOrEqual(sideLimit(b.heroSize, b.wispSize) + 1e-9)
    }))
  })
  it('never overlaps the hero box at gap 0 (bob up or down)', () => {
    fc.assert(fc.property(input, fc.double({ min: -WISP_SIDE_NEAR_M, max: WISP_SIDE_NEAR_M, noNaN: true }), fc.integer({ min: -1, max: 1 }), (i, g, bobSign) => {
      const b = build(i, g)
      const o = sideOffset(b)
      // Hero stands on (0, 0); Wisp's ground point is shifted by o and it is drawn `lift` and `bob` above it.
      const hero = { x0: -b.heroSize / 2, x1: b.heroSize / 2, y0: -b.heroSize, y1: 0 }
      const top = o.y - b.wispSize - b.lift - bobSign * b.bob
      const wisp = { x0: o.x - b.wispSize / 2, x1: o.x + b.wispSize / 2, y0: top, y1: top + b.wispSize }
      const apart = wisp.x1 <= hero.x0 || wisp.x0 >= hero.x1 || wisp.y1 <= hero.y0 || wisp.y0 >= hero.y1
      expect(apart).toBe(true)
    }))
  })
  it('keeps its side for a steady heading (same half-plane for every gap in range)', () => {
    fc.assert(fc.property(input, fc.double({ min: -5.9, max: 5.9, noNaN: true }), fc.double({ min: -5.9, max: 5.9, noNaN: true }), (i, g1, g2) => {
      const a = sideOffset(build(i, g1))
      const c = sideOffset(build(i, g2))
      expect(a.x * c.x + a.y * c.y).toBeGreaterThanOrEqual(-1e-9)
      // Same normal side: the offset is a multiple of the left (or right) normal, whatever the gap.
      const len = Math.hypot(i.dirX, i.dirY)
      if (len > 1e-6) expect((a.x * i.dirX + a.y * i.dirY) / len).toBeCloseTo(0, 6)
    }))
  })
  it('never flips without the screen edge forcing it', () => {
    fc.assert(fc.property(fc.constantFrom<Side>(1, -1), fc.double({ min: 0, max: 50, noNaN: true }), (prev, slack) => {
      expect(pickSide(1, () => true, slack)).toBe(1)
      // Right side only when the left does not fit.
      if (pickSide(prev, (s) => s === 1, slack) === -1) throw new Error('flipped although the left fits')
    }))
  })
})

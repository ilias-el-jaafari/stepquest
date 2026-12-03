/**
 * Wisp beside the hero (ghost-guide G11). Pure: when the two are close along the route Wisp's sprite (bigger than
 * the hero's and lifted) would hide the hero, so it is drawn shifted sideways. A draw offset only: nothing here
 * touches the pace point, the gap or the chip.
 */

/** Closer than this (metres of gap) Wisp is fully beside the hero. */
export const WISP_SIDE_NEAR_M = 6
/** From this gap on Wisp sits exactly on the route. */
export const WISP_SIDE_FAR_M = 14

export type Side = 1 | -1

/** 1 inside the near distance, 0 beyond the far one, smoothstep in between. */
export function sideFade(gapM: number): number {
  const g = Math.abs(gapM)
  if (!(g < WISP_SIDE_FAR_M)) return 0
  if (g <= WISP_SIDE_NEAR_M) return 1
  const t = (g - WISP_SIDE_NEAR_M) / (WISP_SIDE_FAR_M - WISP_SIDE_NEAR_M)
  return 1 - t * t * (3 - 2 * t)
}

export type SideInput = {
  /** Hero progress minus Wisp's, metres. */
  gapM: number
  /** Route direction at Wisp's place, screen axes (y down); need not be unit length. */
  dirX: number
  dirY: number
  /** +1: left of the direction of travel, -1: right. */
  side: Side
  /** Hero sprite size and Wisp sprite size, device px (both square, standing on the same ground point). */
  heroSize: number
  wispSize: number
  /** Wisp is drawn this far above its ground point, and bobs by up to `bob` more or less. */
  lift: number
  bob: number
}

/** The largest shift is this times `0.9 × hero + wisp / 2` (a diagonal route needs more than a straight one). */
export const SIDE_MAX_FACTOR = 1.5

/** The unit normal to the direction of travel on the given side (left of travel for +1, screen y down). */
export function sideNormal(dirX: number, dirY: number, side: Side): { x: number; y: number } {
  const len = Math.hypot(dirX, dirY)
  const ux = len > 1e-9 ? dirX / len : 1
  const uy = len > 1e-9 ? dirY / len : 0
  return { x: side * uy, y: -side * ux }
}

/** The shortest shift along the normal after which Wisp's box and the hero's box no longer touch, device px. */
export function fullShift(n: { x: number; y: number }, heroSize: number, wispSize: number, lift: number, bob: number): number {
  const pad = Math.max(1, heroSize * 0.06)
  const eps = 1e-6
  let m = Infinity
  // Side by side: the boxes are centred on the same x, so |shift x| must pass the half widths.
  if (Math.abs(n.x) > eps) m = ((heroSize + wispSize) / 2 + pad) / Math.abs(n.x)
  // Below the hero: Wisp's top (shift - wisp - lift - bob) reaches the hero's ground line.
  if (n.y > eps) m = Math.min(m, (wispSize + lift + bob + pad) / n.y)
  // Above it: Wisp's bottom (shift - lift + bob) reaches the hero's top (-hero).
  if (n.y < -eps) m = Math.min(m, (heroSize - lift + bob + pad) / -n.y)
  return Math.max(0, m)
}

/** The draw offset (device px) to add to Wisp's place. Zero beyond `WISP_SIDE_FAR_M`. */
export function sideOffset(i: SideInput): { x: number; y: number } {
  const f = sideFade(i.gapM)
  if (f === 0) return { x: 0, y: 0 }
  const n = sideNormal(i.dirX, i.dirY, i.side)
  const m = f * fullShift(n, i.heroSize, i.wispSize, i.lift, i.bob)
  return { x: n.x * m, y: n.y * m }
}

/** The largest shift `sideOffset` can return for these sizes. */
export function sideLimit(heroSize: number, wispSize: number): number {
  return SIDE_MAX_FACTOR * (0.9 * heroSize + wispSize / 2)
}

/**
 * The side to draw Wisp on: the left of travel unless the screen edge forces the right, and back to the left only
 * when it fits with room to spare (`fits(side, slack)`: the shifted box is inside the screen with `slack` px around).
 */
export function pickSide(prev: Side, fits: (side: Side, slack: number) => boolean, slack: number): Side {
  if (prev === 1) return fits(1, 0) || !fits(-1, 0) ? 1 : -1
  if (fits(1, slack)) return 1
  return fits(-1, 0) ? -1 : 1
}

import { LocalProjection, type LatLon } from '../geo/geo.ts'
import { cumulativeDistances } from '../routing/checkpoints.ts'
import { bearingBetween } from '../routing/planner.ts'

/** Precomputed route geometry for fast snapping. */
export type RouteTrack = {
  points: LatLon[]
  cumulative: number[]
  total: number
  projection: LocalProjection
  xy: { x: number; y: number }[]
}

export function makeTrack(points: LatLon[]): RouteTrack {
  const projection = new LocalProjection(points[0] ?? { lat: 0, lon: 0 })
  const cumulative = cumulativeDistances(points)
  return {
    points,
    cumulative,
    total: cumulative[cumulative.length - 1] ?? 0,
    projection,
    xy: points.map((p) => projection.toXY(p)),
  }
}

export type Snap = {
  /** Closest point on the route. */
  point: LatLon
  /** Distance along the route to that point, metres. */
  alongM: number
  /** Distance from the position to the route, metres. */
  offsetM: number
}

/** Never look less far ahead than this, metres. */
export const MIN_AHEAD_M = 40
/** Brisk running pace that bounds how far a walker can have gone since the previous fix, m/s. */
export const PLAUSIBLE_MPS = 3

/**
 * How far ahead of the last progress a fix may be matched (quest 6i.1): what a walker could plausibly have
 * covered since the previous fix, plus twice the accuracy, never under `MIN_AHEAD_M`. A fixed 400 m window
 * let a noisy fix near the return leg of a U-turn or a zig-zag jump progress to that later leg (task 93).
 */
export function plausibleAheadM(sinceLastS: number, accuracyM: number): number {
  const dt = Number.isFinite(sinceLastS) ? Math.max(0, sinceLastS) : 0
  const acc = Number.isFinite(accuracyM) ? Math.max(0, accuracyM) : 0
  return Math.max(MIN_AHEAD_M, PLAUSIBLE_MPS * dt + 2 * acc)
}

/**
 * Snap a position to the route. With `nearAlongM`, only segments within a
 * window around the walker's last progress are considered first, so a loop
 * that crosses itself does not make the walker jump to the other pass.
 */
export function snapToRoute(track: RouteTrack, p: LatLon, nearAlongM?: number, behindM = 60, aheadM = 400): Snap {
  const windowed = nearAlongM === undefined ? undefined : bestSnap(track, p, nearAlongM - behindM, nearAlongM + aheadM, nearAlongM)
  if (windowed && windowed.offsetM <= 60) return windowed
  const global = bestSnap(track, p, -Infinity, Infinity)!
  if (!windowed) return global
  // Prefer the windowed answer unless the global one is much closer.
  return global.offsetM + 25 < windowed.offsetM ? global : windowed
}

/**
 * Inside the window, a segment counts this many metres of offset per metre between it and the last progress
 * (ahead or behind) when segments are compared (each keeps its own perpendicular point, so there is no bias along
 * the line). Where two legs of the route pass close together, the one the walker is on wins (task 93).
 */
export const ALONG_COST = 0.25

function bestSnap(track: RouteTrack, p: LatLon, fromM: number, toM: number, nearM?: number): Snap | undefined {
  const { x: px, y: py } = track.projection.toXY(p)
  let best: Snap | undefined
  let bestD = Infinity
  for (let i = 1; i < track.xy.length; i++) {
    const c0 = track.cumulative[i - 1]!
    const c1 = track.cumulative[i]!
    if (c1 < fromM || c0 > toM) continue
    const a = track.xy[i - 1]!
    const b = track.xy[i]!
    const vx = b.x - a.x
    const vy = b.y - a.y
    const len2 = vx * vx + vy * vy
    let t = len2 === 0 ? 0 : ((px - a.x) * vx + (py - a.y) * vy) / len2
    t = Math.max(0, Math.min(1, t))
    const sx = a.x + t * vx
    const sy = a.y + t * vy
    const d = Math.hypot(px - sx, py - sy)
    const alongM = c0 + t * (c1 - c0)
    const cost = nearM === undefined ? d : d + ALONG_COST * Math.abs(alongM - nearM)
    if (cost < bestD) {
      bestD = cost
      best = { point: track.projection.toLatLon(sx, sy), alongM, offsetM: d }
    }
  }
  if (!best && track.points.length === 1) {
    const only = track.points[0]!
    const { x, y } = track.xy[0]!
    return { point: only, alongM: 0, offsetM: Math.hypot(px - x, py - y) }
  }
  return best
}

/** Bearing of the route at `alongM`, in the direction of travel (the segment that contains it), degrees. */
export function routeBearingAt(track: RouteTrack, alongM: number): number | undefined {
  const n = track.points.length
  if (n < 2) return undefined
  let i = 1
  while (i < n - 1 && track.cumulative[i]! < alongM) i++
  // Skip zero-length segments.
  while (i < n - 1 && track.cumulative[i]! - track.cumulative[i - 1]! < 1e-6) i++
  return bearingBetween(track.points[i - 1]!, track.points[i]!)
}

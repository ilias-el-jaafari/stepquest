import { haversine, type LatLon } from '../geo/geo.ts'
import { bearingBetween } from '../routing/planner.ts'
import { effectiveAccuracy } from './gpsFilter.ts'
import { DEFAULT_QUEST_CONFIG, type OffStart, type QuestConfig, type RecentFix } from './state.ts'

/** Smallest angle between two bearings, degrees (0–180). */
export function angleDiff(a: number, b: number): number {
  const d = Math.abs((((a - b) % 360) + 540) % 360 - 180)
  return d
}

/**
 * Off the line: has the walker gone far enough to decide? From `decideM` of real walking (the odometer
 * ignores GPS jitter) the verdict is `toward` (heading for the next checkpoint, so no message) or `away`.
 * Both ask for a new route; only `away` can show the message (the machine adds the 6 s wait).
 */
export function judgeDeviation(off: OffStart, position: LatLon, odoM: number, goal: LatLon, cfg: QuestConfig = DEFAULT_QUEST_CONFIG): 'wait' | 'toward' | 'away' {
  const walked = odoM - off.odoM
  if (walked < cfg.decideM) return 'wait'
  const goalNow = haversine(position, goal)
  const heading = angleDiff(bearingBetween(off.point, position), bearingBetween(off.point, goal))
  const closer = goalNow <= off.goalM + cfg.goalSlackM
  return heading <= cfg.towardDeg || closer ? 'toward' : 'away'
}

/** Distance from the line that counts as off: `max(offRouteM, 1.5 × accuracy)`, at most `offRouteMaxM`. */
export function offRouteThreshold(accuracyM: number, cfg: QuestConfig = DEFAULT_QUEST_CONFIG): number {
  return Math.min(cfg.offRouteMaxM, Math.max(cfg.offRouteM, effectiveAccuracy(accuracyM) * 1.5))
}

/** Offset above which the heading rule may fire: `max(10 m, 1.2 × accuracy)`. */
export function headingOffsetFloor(accuracyM: number, cfg: QuestConfig = DEFAULT_QUEST_CONFIG): number {
  return Math.max(cfg.headingOffsetM, effectiveAccuracy(accuracyM) * cfg.headingAccFactor)
}

/**
 * On the route? With hysteresis: a walker who is already off the line (`wasOff`) has to
 * come within `returnFactor` of the threshold, so one noisy fix does not end a deviation.
 */
export function isOnRoute(offsetM: number, thresholdM: number, wasOff: boolean, returnFactor = DEFAULT_QUEST_CONFIG.returnFactor): boolean {
  return offsetM <= (wasOff ? thresholdM * returnFactor : thresholdM)
}

/** Two off fixes in a row, or (if more are asked for) at least two over `offRouteMs`: the sooner of the two. */
export function offRouteReached(count: number, firstAt: number | undefined, now: number, cfg: QuestConfig = DEFAULT_QUEST_CONFIG): boolean {
  if (count >= cfg.offRouteFixes) return true
  return count >= 2 && firstAt !== undefined && now - firstAt >= cfg.offRouteMs
}

export type Divergence = {
  /** The walk heading is known (the window covers `headingWalkM` of odometer distance). */
  heading: number | undefined
  /** Odometer reading at the window start (where the divergence began, at the latest). */
  startOdoM?: number
  /** This fix says the walker leaves the route (sideways or against it). */
  diverging: boolean
}

/** Shortest straight line the window must span, so a back-and-forth walk has no heading, metres. */
const MIN_DISPLACEMENT_M = 8

/**
 * Heading rule (quest 6m.2 to 6m.4). The heading comes from the latest earlier position that is at least
 * `headingWalkM` of odometer distance behind, never from one fix: a standing or jittering walker (odometer
 * not moving) has none. Diverging = heading more than `headingDeg` from the route bearing AND an offset above
 * `max(10 m, 1.2 × accuracy)` that has grown by a quarter of the walked distance; or walking against the
 * route (more than `reverseDeg`, progress not advancing), where the offset stays small.
 */
export function divergence(args: {
  recent: readonly RecentFix[] | undefined
  position: LatLon
  odoM: number
  offsetM: number
  alongM: number
  routeBearing: number | undefined
  accuracyM: number
  cfg?: QuestConfig
}): Divergence {
  const cfg = args.cfg ?? DEFAULT_QUEST_CONFIG
  // The latest earlier position that is both `headingWalkM` behind on the odometer (real walking, not jitter) and
  // `minLineM` away in a straight line. The odometer counts in chunks, so the very latest entries can miss one.
  const windowFor = (minLineM: number) => args.recent?.findLast((e) => args.odoM - e.odoM >= cfg.headingWalkM && haversine(e, args.position) >= minLineM)
  const from = windowFor(MIN_DISPLACEMENT_M)
  if (!from) return { heading: undefined, diverging: false }
  const heading = bearingBetween(from, args.position)
  if (args.routeBearing === undefined) return { heading, startOdoM: from.odoM, diverging: false }
  const displacement = haversine(from, args.position)
  const sideways =
    angleDiff(heading, args.routeBearing) > cfg.headingDeg &&
    args.offsetM > headingOffsetFloor(args.accuracyM, cfg) &&
    args.offsetM - from.offsetM >= 0.25 * displacement
  // No offset gate protects walking against the route from noise, so its line must clear twice the accuracy.
  const back = windowFor(Math.max(MIN_DISPLACEMENT_M, 2 * effectiveAccuracy(args.accuracyM)))
  const against = !!back && angleDiff(bearingBetween(back, args.position), args.routeBearing) > cfg.reverseDeg && args.alongM <= back.alongM + 2
  return { heading, startOdoM: (against && !sideways ? back : from)!.odoM, diverging: sideways || against }
}

/**
 * Time to send a request? Off the line for `decideM` of walking (any heading); then at most one per
 * `requestGapMs`; after a request, again only after `retryM` more walking or `retryMs`, whichever comes first.
 */
export function rerouteDue(off: OffStart, odoM: number, nowMs: number, lastRequestAt: number | undefined, cfg: QuestConfig = DEFAULT_QUEST_CONFIG): boolean {
  if (odoM - off.odoM < cfg.decideM) return false
  if (lastRequestAt !== undefined && nowMs - lastRequestAt < cfg.requestGapMs) return false
  if (off.triedAt === undefined || off.triedM === undefined) return true
  return odoM - off.triedM >= cfg.retryM || nowMs - off.triedAt >= cfg.retryMs
}

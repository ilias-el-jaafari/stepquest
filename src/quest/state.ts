import type { BBox, LatLon } from '../geo/geo.ts'
import { DEFAULT_FILTER, type FilterConfig, type FilterState, type Odometer, type RejectReason } from './gpsFilter.ts'
import { makeTrack, type RouteTrack } from './snap.ts'
import type { QuestRoute } from './types.ts'

export const QUEST_VERSION = 2

export type SimSettings = { timeScale: number; noiseM: number; /** Real ms between simulator ticks (default 250). */ tickMs?: number }

/** Which map the quest was planned on, so a reload can bring the same map back. */
export type AreaRef = { kind: 'demo' } | { kind: 'live'; bbox: BBox }

/** Everything about a running quest; plain JSON so it can live in localStorage. */
export type QuestState = {
  v: typeof QUEST_VERSION
  id: string
  route: QuestRoute
  strideM: number
  area: AreaRef
  simulated: boolean
  /** Simulation settings, so a reload resumes the same demo walk. */
  sim: SimSettings | undefined
  startedAt: number
  lastFixAt: number | undefined
  finishedAt: number | undefined
  /** Number of checkpoints collected; the next one to collect is checkpoints[collected]. */
  collected: number
  filter: FilterState | undefined
  odometer: Odometer
  /** Progress along the route (last on-route snap), metres. */
  alongM: number
  offRouteCount: number
  /** Geometrically off the line (the walker is drawn at the raw position). */
  offRoute: boolean
  /** Where the walker left the line, to judge whether they still head for the goal. */
  offStart?: OffStart
  /** The "you left the route" message shows (no route could be made, or walking away with none arrived). */
  lost?: boolean
  /** First fix of the current off-the-line stretch (odometer, time, point); cleared when on the route. */
  offSince?: OffSince
  /** Latest accepted filtered positions, for the walk heading (at most `RECENT_MAX`, within 60 m of odometer); cleared by a reroute. */
  recent?: RecentFix[]
  /** Latest walk heading over at least `headingWalkM` of odometer distance, degrees. */
  heading?: number
  /** Time of the last reroute request, ms (requests are at least `requestGapMs` apart). */
  lastRerouteAt?: number
  /** The planner returned no route for the last request of this stretch. */
  rerouteFailed?: boolean
  /** How many times the rest of the route was recalculated. */
  rerouted?: number
  /** Walked stretches of the routes left behind by reroutes, so their footprints stay on the map. */
  walkedBefore?: LatLon[][]
  /** Steps of this quest already added to "steps today" (so crediting is done once). */
  creditedSteps?: number
  /** Position to draw the walker at (snapped to the route when on it). */
  player: LatLon | undefined
  /** Accuracy of the last accepted fix, metres. */
  accuracy: number | undefined
  /** Last time a fix was rejected for poor accuracy (drives the "weak GPS" hint). */
  weakSince: number | undefined
}

export type OffSince = { odoM: number; t: number; point: LatLon }

export type RecentFix = { lat: number; lon: number; odoM: number; t: number; offsetM: number; alongM: number }

/** Window of recent positions kept for the heading. */
export const RECENT_MAX = 48

export type OffStart = {
  /** Last point on the route before leaving it. */
  from: LatLon
  /** First fix off the route. */
  point: LatLon
  /** Odometer reading at that fix. */
  odoM: number
  /** Straight-line distance to the next checkpoint at that fix. */
  goalM: number
  /** Odometer reading at the last reroute attempt (to retry only every so often). */
  triedM?: number
  /** Time of the last reroute attempt, ms. */
  triedAt?: number
  /** Marked off-route by the heading rule before the distance threshold was crossed. */
  byHeading?: boolean
}

export type QuestEvent =
  | { type: 'collected'; index: number; isFinish: boolean; point: LatLon }
  | { type: 'finished' }
  | { type: 'rejected'; reason: RejectReason }
  | { type: 'offRoute' }
  | { type: 'backOnRoute' }
  /** Off the line but still heading for the goal: recalculate the rest of the route. */
  | { type: 'reroute' }

export type QuestConfig = {
  filter: FilterConfig
  /** Base pickup radius in metres. */
  baseRadiusM: number
  /** Largest pickup radius, however poor the accuracy. */
  maxRadiusM: number
  /** Off the route by more than this (or 1.5 × accuracy, at most `offRouteMaxM`) counts as off-route. */
  offRouteM: number
  /** The off-route distance never exceeds this, so a bad accuracy cannot switch detection off. */
  offRouteMaxM: number
  /** Consecutive off-route fixes before the walker counts as off the route. */
  offRouteFixes: number
  /** At least 2 off fixes spread over this long also count (the sooner of the two rules). */
  offRouteMs: number
  /** Once off the route, the walker must come within this fraction of the off-route distance to count as on it again. */
  returnFactor: number
  /** "Walked past" a gem: the advance along the route may be this much whatever the time between fixes… */
  maxPassJumpM: number
  /** …or this fast (m/s) times the time since the previous fix, whichever is more. */
  passSpeedMps: number
  /** Walked this far since the first off fix: ask for a new route, whatever the heading. */
  decideM: number
  /** "Heading for the goal": within this many degrees of it… */
  towardDeg: number
  /** …or the goal is no further away than when leaving, give or take this slack. */
  goalSlackM: number
  /** Retry a failed or refused reroute after this much more walking… */
  retryM: number
  /** …or this long, whichever comes first. */
  retryMs: number
  /** At most one request per this long. */
  requestGapMs: number
  /** Walking away with no new route this long after the request shows the message. */
  lostWaitMs: number
  /** Heading rule: odometer distance the window must cover, metres. */
  headingWalkM: number
  /** Heading rule: walk heading further than this from the route bearing, degrees. */
  headingDeg: number
  /** Heading rule: offset above this (or `headingAccFactor` × accuracy), metres. */
  headingOffsetM: number
  headingAccFactor: number
  /** Walking against the route: heading further than this from the route bearing, degrees. */
  reverseDeg: number
}

export const DEFAULT_QUEST_CONFIG: QuestConfig = {
  filter: DEFAULT_FILTER,
  baseRadiusM: 22,
  maxRadiusM: 35,
  offRouteM: 25,
  offRouteMaxM: 60,
  offRouteFixes: 2,
  offRouteMs: 4000,
  returnFactor: 0.7,
  maxPassJumpM: 100,
  passSpeedMps: 3,
  decideM: 10,
  towardDeg: 90,
  goalSlackM: 25,
  retryM: 40,
  retryMs: 12_000,
  requestGapMs: 6000,
  lostWaitMs: 6000,
  headingWalkM: 8,
  headingDeg: 50,
  headingOffsetM: 10,
  headingAccFactor: 1.2,
  reverseDeg: 135,
}

export function createQuest(
  route: QuestRoute,
  opts: { strideM: number; area: AreaRef; simulated: boolean; now: number; id?: string; sim?: SimSettings },
): QuestState {
  return {
    v: QUEST_VERSION,
    id: opts.id ?? `q${opts.now.toString(36)}`,
    route,
    strideM: opts.strideM,
    area: opts.area,
    simulated: opts.simulated,
    sim: opts.sim,
    startedAt: opts.now,
    lastFixAt: undefined,
    finishedAt: undefined,
    collected: 0,
    filter: undefined,
    odometer: { anchor: undefined, totalM: 0 },
    alongM: 0,
    offRouteCount: 0,
    offRoute: false,
    player: route.points[0],
    accuracy: undefined,
    weakSince: undefined,
  }
}

const tracks = new WeakMap<QuestRoute, RouteTrack>()
export function trackFor(route: QuestRoute): RouteTrack {
  let t = tracks.get(route)
  if (!t) {
    t = makeTrack(route.points)
    tracks.set(route, t)
  }
  return t
}


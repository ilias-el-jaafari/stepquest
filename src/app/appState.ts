import { haversine, type BBox, type LatLon } from '../geo/geo.ts'
import { stepsToMetres } from '../geo/steps.ts'
import { unionBox } from '../world/coverage.ts'
import { DEMO_AREA } from '../osm/demoArea.ts'
import type { PlanResult, RouteMode } from '../routing/planner.ts'
import type { SafePlan } from '../routing/safePlanner.ts'
import type { LocationErrorCode } from '../quest/geolocation.ts'
import { addAvoid, loadAvoid } from '../ui/avoidList.ts'
import { hasSeenOnboarding } from '../ui/onboarding.ts'
import { loadSettings, type Settings } from '../ui/settings.ts'
import type { Tab } from '../ui/tabs.ts'

export type LocateStatus =
  | { state: 'idle' }
  | { state: 'locating' }
  | { state: 'loadingArea' }
  /** The location was found but the streets around it did not load (requirement 6e.3). */
  | { state: 'areaError' }
  | { state: 'ok'; accuracy: number; weak: boolean }
  | { state: 'error'; code: LocationErrorCode; accuracy?: number }

/** `running` while a request is out; `failed` after the planner broke (not "no route": that is a result). */
export type PlanStatus = 'idle' | 'running' | 'failed'

/** What a running plan is doing: reading the streets of the area, or searching the route. */
export type PlanPhase = 'streets' | 'route'
/** Why a plan failed: the streets would not load, loading took too long, or the search itself broke. */
export type PlanError = 'streets' | 'timeout' | 'failed'

export type MapStatus = 'loading' | 'ready' | 'failed'

/** A pending destination: the point (snapped to a street when one is known) and the snap answer, as `finishNote` keeps it. */
export type DestPin = { p: LatLon; street?: { name?: string; none?: boolean } }

/**
 * Everything the planning screens remember, as plain data. The loaded map (`World`) is big and
 * not serialisable, so it lives next to this state, not in it.
 */
export type AppState = {
  settings: Settings
  avoid: readonly string[]
  tab: Tab
  intro: boolean
  start: LatLon
  end: LatLon | undefined
  result: PlanResult | undefined
  safePlan: SafePlan | undefined
  usingNormal: boolean
  /**
   * `token` numbers planning requests. Any change to the inputs bumps it, so an answer that
   * arrives for older inputs no longer matches and is dropped.
   */
  plan: { status: PlanStatus; token: number; seed: number; phase?: PlanPhase; progress?: { done: number; total: number }; error?: PlanError }
  plannerOpen: boolean
  pickingAvoid: boolean
  pickNote: { ok: boolean; name?: string } | undefined
  /** The street the A → B finish was snapped to (requirement 25.7); valid while `end` is still `at`. */
  finishNote: { name?: string; /** No walkable street within reach of the tap (map-rendering 26.8). */ none?: boolean; at: LatLon } | undefined
  /** Destination-pick mode: the banner is up and the planner sheet is collapsed (routing requirement 18.1). */
  pickingDest: boolean
  /** A destination pin the walker has not confirmed yet: not the finish until `destConfirm` (requirement 18.5). */
  pin: DestPin | undefined
  isDemo: boolean
  liveBox: BBox | undefined
  askHere: boolean
  locate: LocateStatus
  mapStatus: MapStatus
  /** The quest on screen was restored after a reload. */
  resumed: boolean
  /** A saved quest exists on a live map that could not be loaded. */
  resumeFailed: boolean
}

export type AppAction =
  | { type: 'tab'; tab: Tab }
  | { type: 'intro'; open: boolean }
  | { type: 'settings'; patch: Partial<Settings> }
  | { type: 'mode'; mode: RouteMode }
  | { type: 'avoid'; list: readonly string[] }
  /** The A → B finish: a tap on the map (snapped to a street) or a chosen search result. The start is never set this way (routing requirement 17). */
  | { type: 'finish'; p: LatLon; street?: { name?: string; none?: boolean } }
  /** Destination-pick mode on (the banner, the planner collapsed) or off (routing requirement 18). */
  | { type: 'destPickMode'; on: boolean }
  /** A tap or long-press on the map in A → B drops, or moves, the pending pin. */
  | { type: 'destPin'; p: LatLon; street?: { name?: string; none?: boolean } }
  /** "Go here": the pending pin becomes the finish, as a chosen search result does. */
  | { type: 'destConfirm' }
  | { type: 'destCancel' }
  | { type: 'pickStreet'; name: string | undefined }
  | { type: 'pickMode'; on: boolean }
  | { type: 'pickCancel' }
  | { type: 'planStart'; token: number; seed: number }
  | { type: 'planDone'; token: number; plan: SafePlan }
  | { type: 'planProgress'; token: number; phase: PlanPhase; progress?: { done: number; total: number } }
  | { type: 'planFailed'; token: number; error?: PlanError }
  | { type: 'areaGrown'; box: BBox }
  | { type: 'planCancelled'; token: number }
  | { type: 'useNormal' }
  | { type: 'togglePlanner' }
  | { type: 'locate'; status: LocateStatus }
  | { type: 'located'; p: LatLon }
  | { type: 'askHere'; on: boolean }
  | { type: 'liveRestored'; box: BBox }
  | { type: 'demo' }
  | { type: 'resetPoints' }
  | { type: 'mapStatus'; status: MapStatus }
  | { type: 'resumed' }
  | { type: 'resumeFailed' }
  | { type: 'questStarted' }

/** The state of a self-playing demo run: fixed settings, no intro, nothing read from the device. */
export function demoAppState(settings: Settings): AppState {
  return { ...initialAppState(), settings, avoid: [], intro: false }
}

export function initialAppState(): AppState {
  return {
    settings: loadSettings(),
    avoid: loadAvoid(),
    tab: 'map',
    intro: !hasSeenOnboarding(),
    start: DEMO_AREA.defaultStart,
    end: DEMO_AREA.defaultEnd,
    result: undefined,
    safePlan: undefined,
    usingNormal: false,
    plan: { status: 'idle', token: 0, seed: 0 },
    plannerOpen: false,
    pickingDest: false,
    pin: undefined,
    pickingAvoid: false,
    pickNote: undefined,
    finishNote: undefined,
    isDemo: true,
    liveBox: undefined,
    askHere: false,
    locate: { state: 'idle' },
    mapStatus: 'loading',
    resumed: false,
    resumeFailed: false,
  }
}

/** The inputs changed: forget the route and make any request still out stale. */
function clearPlan(s: AppState): AppState {
  return {
    ...s,
    result: undefined,
    safePlan: undefined,
    usingNormal: false,
    plan: { status: 'idle', token: s.plan.token + 1, seed: s.plan.seed },
  }
}

/** Destination-pick mode and the pending pin, both forgotten (requirement 18.5). */
const noDest = { pickingDest: false, pin: undefined } as const

const sameSettings = (a: Settings, b: Settings) => a.mode === b.mode && a.targetSteps === b.targetSteps && a.strideM === b.strideM

/** A finish that no walk of the goal's length could reach from `start` is forgotten (requirement 12.7). */
const reachable = (start: LatLon, end: LatLon | undefined, settings: Settings): boolean => !!end && haversine(start, end) <= stepsToMetres(settings.targetSteps, settings.strideM) / 1.3

/** The finish the demo area starts with is a place in Benicalap, not one the player chose. */
const isDemoEnd = (end: LatLon | undefined) => !!end && end.lat === DEMO_AREA.defaultEnd.lat && end.lon === DEMO_AREA.defaultEnd.lon

export function appReducer(s: AppState, a: AppAction): AppState {
  switch (a.type) {
    case 'tab':
      if (s.tab === a.tab) return s
      return a.tab === 'map' ? { ...s, tab: a.tab } : { ...s, tab: a.tab, ...noDest }
    case 'intro':
      return s.intro === a.open ? s : { ...s, intro: a.open }
    case 'settings': {
      const settings = { ...s.settings, ...a.patch }
      return sameSettings(settings, s.settings) ? s : clearPlan({ ...s, settings })
    }
    case 'mode': {
      if (a.mode === s.settings.mode) return s
      return clearPlan({ ...s, ...noDest, settings: { ...s.settings, mode: a.mode } })
    }
    case 'avoid':
      return clearPlan({ ...s, avoid: a.list })
    case 'finish':
      // Any way of setting the finish forgets a pending pin (requirement 18.5).
      return clearPlan({ ...s, ...noDest, end: a.p, finishNote: a.street ? { ...a.street, at: a.p } : undefined })
    case 'destPickMode':
      if (!a.on) return s.pickingDest || s.pin ? { ...s, ...noDest } : s
      if (s.settings.mode !== 'oneway') return s
      return { ...s, pickingDest: true, pickingAvoid: false, pickNote: undefined, tab: 'map' }
    case 'destPin':
      if (s.settings.mode !== 'oneway' || s.pickingAvoid) return s
      return { ...s, pin: { p: a.p, ...(a.street ? { street: a.street } : {}) } }
    case 'destConfirm':
      // A point with no walkable street cannot be the finish.
      if (!s.pin || s.pin.street?.none) return s
      return appReducer(s, { type: 'finish', p: s.pin.p, street: s.pin.street })
    case 'destCancel':
      return s.pickingDest || s.pin ? { ...s, ...noDest } : s
    case 'pickStreet': {
      if (!a.name) return { ...s, pickNote: { ok: false } }
      return clearPlan({ ...s, pickNote: { ok: true, name: a.name }, pickingAvoid: false, tab: 'bag', avoid: addAvoid(s.avoid, a.name) })
    }
    case 'pickMode':
      return { ...s, ...(a.on ? noDest : {}), pickingAvoid: a.on, pickNote: undefined, tab: a.on ? 'map' : s.tab }
    case 'pickCancel':
      return { ...s, pickingAvoid: false, pickNote: undefined, tab: 'bag' }
    case 'planStart':
      // One request at a time: a second press while one is out does nothing.
      if (s.plan.status === 'running') return s
      return { ...s, ...noDest, plan: { status: 'running', token: a.token, seed: a.seed, phase: 'route' } }
    case 'planProgress':
      if (a.token !== s.plan.token || s.plan.status !== 'running') return s
      return { ...s, plan: { ...s.plan, phase: a.phase, progress: a.progress } }
    case 'planDone':
      if (a.token !== s.plan.token || s.plan.status !== 'running') return s
      return { ...s, safePlan: a.plan, usingNormal: false, result: a.plan.result, plannerOpen: false, plan: { status: 'idle', token: s.plan.token, seed: s.plan.seed } }
    case 'planFailed':
      if (a.token !== s.plan.token || s.plan.status !== 'running') return s
      return { ...s, plan: { status: 'failed', token: s.plan.token, seed: s.plan.seed, error: a.error ?? 'failed' } }
    case 'planCancelled':
      if (a.token !== s.plan.token || s.plan.status !== 'running') return s
      return { ...s, plan: { status: 'idle', token: s.plan.token, seed: s.plan.seed } }
    case 'useNormal':
      if (!s.safePlan?.normal) return s
      return { ...s, usingNormal: true, result: s.safePlan.normal }
    case 'togglePlanner':
      return { ...s, plannerOpen: !s.plannerOpen }
    case 'locate':
      return { ...s, locate: a.status, askHere: a.status.state === 'locating' ? false : s.askHere }
    case 'located':
      return clearPlan({ ...s, start: a.p, end: reachable(a.p, s.end, s.settings) && !isDemoEnd(s.end) ? s.end : undefined })
    case 'areaGrown':
      return { ...s, isDemo: false, liveBox: s.liveBox ? unionBox([s.liveBox, a.box]) : a.box }
    case 'askHere':
      return s.askHere === a.on ? s : { ...s, askHere: a.on }
    case 'liveRestored':
      return { ...s, isDemo: false, liveBox: a.box }
    case 'demo':
      return clearPlan({ ...s, isDemo: true, liveBox: undefined, start: DEMO_AREA.defaultStart, end: DEMO_AREA.defaultEnd })
    case 'resetPoints':
      return clearPlan({ ...s, start: DEMO_AREA.defaultStart, end: DEMO_AREA.defaultEnd })
    case 'mapStatus':
      return s.mapStatus === a.status ? s : { ...s, mapStatus: a.status }
    case 'resumed':
      return { ...s, resumed: true, resumeFailed: false }
    case 'resumeFailed':
      return { ...s, resumeFailed: true }
    case 'questStarted':
      return s.resumed || s.pin || s.pickingDest ? { ...s, ...noDest, resumed: false } : s
  }
}

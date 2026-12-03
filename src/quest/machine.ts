import { haversine } from '../geo/geo.ts'
import { collectCheckpoints } from './collect.ts'
import { divergence, headingOffsetFloor, isOnRoute, judgeDeviation, offRouteReached, offRouteThreshold, rerouteDue } from './deviation.ts'
import { advanceOdometer, effectiveAccuracy, filterFix } from './gpsFilter.ts'
import { plausibleAheadM, routeBearingAt, snapToRoute } from './snap.ts'
import { DEFAULT_QUEST_CONFIG, RECENT_MAX, trackFor, type OffStart, type QuestConfig, type QuestEvent, type QuestState } from './state.ts'
import type { GpsFix } from './types.ts'

/**
 * The quest state machine: feed one GPS fix, get the next state and what happened
 * (`collected`, `finished`, `rejected`, `offRoute`, `backOnRoute`, `reroute`).
 * Pure apart from a geometry cache: no clock, no storage, no React.
 *
 * Order of work for an accepted fix: filter (gate, speed, smoothing) → snap to the route →
 * off-route count with hysteresis → odometer → deviation verdict (quiet reroute or message)
 * → gem collection → finish. A finished quest ignores every later fix.
 */
export function applyFix(state: QuestState, fix: GpsFix, cfg: QuestConfig = DEFAULT_QUEST_CONFIG): { state: QuestState; events: QuestEvent[] } {
  if (state.finishedAt !== undefined) return { state, events: [] }
  const events: QuestEvent[] = []
  const filtered = filterFix(state.filter, fix, cfg.filter)
  if (!filtered.accepted) {
    events.push({ type: 'rejected', reason: filtered.reason })
    return {
      state: {
        ...state,
        filter: filtered.state,
        weakSince: filtered.reason === 'inaccurate' ? (state.weakSince ?? fix.timestamp) : state.weakSince,
      },
      events,
    }
  }

  const { position } = filtered
  const reported = effectiveAccuracy(fix.accuracy)
  const track = trackFor(state.route)
  const sinceLastS = (fix.timestamp - (state.lastFixAt ?? state.startedAt)) / 1000
  // Only as far ahead as a walker could have gone since the last fix, so a later leg of the route cannot win (quest 6i).
  const snap = snapToRoute(track, position, state.alongM, undefined, plausibleAheadM(sinceLastS, reported))
  const threshold = offRouteThreshold(reported, cfg)
  // A position accepted after agreeing outliers may add only what walking at the speed limit allows.
  const maxAddM = filtered.jumped ? cfg.filter.maxSpeedMps * Math.max(1, sinceLastS) + reported : Infinity
  const odometer = advanceOdometer(state.odometer, position, reported, maxAddM)
  // Heading rule (quest 6m.2 to 6m.4): sideways or against the route, from the window of recent positions.
  const div = divergence({
    recent: state.recent,
    position,
    odoM: odometer.totalM,
    offsetM: snap.offsetM,
    alongM: snap.alongM,
    routeBearing: routeBearingAt(track, snap.alongM),
    accuracyM: reported,
    cfg,
  })
  const wasOff = state.offRouteCount > 0
  // An off-route mark that came from the heading rule ends only when the offset is back under its floor.
  const returned = state.offStart?.byHeading ? snap.offsetM <= headingOffsetFloor(reported, cfg) : true
  const onRoute = isOnRoute(snap.offsetM, threshold, wasOff, cfg.returnFactor) && returned && !div.diverging
  const offRouteCount = onRoute ? 0 : state.offRouteCount + 1
  const offSince = onRoute ? undefined : (state.offSince ?? { odoM: div.diverging ? (div.startOdoM ?? odometer.totalM) : odometer.totalM, t: fix.timestamp, point: position })
  const offRoute = offRouteReached(offRouteCount, offSince?.t, fix.timestamp, cfg)
  const goal = state.route.checkpoints[state.collected]?.point
  let offStart: OffStart | undefined
  let lost = false
  let lastRerouteAt = state.lastRerouteAt
  if (offRoute && goal && offSince) {
    offStart = state.offStart ?? {
      from: state.player ?? position,
      point: offSince.point,
      odoM: offSince.odoM,
      goalM: haversine(offSince.point, goal),
      byHeading: snap.offsetM <= threshold,
    }
    const verdict = judgeDeviation(offStart, position, odometer.totalM, goal, cfg)
    // The message (quest 6m.7): the planner found nothing, or walking away and no route 6 s after the request.
    const waited = offStart.triedAt !== undefined && fix.timestamp - offStart.triedAt >= cfg.lostWaitMs
    lost = state.rerouteFailed === true || (verdict === 'away' && waited) || (state.lost === true && verdict !== 'toward')
    // A new route for any heading, 10 m after leaving (quest 6m.5, 6m.6).
    if (rerouteDue(offStart, odometer.totalM, fix.timestamp, lastRerouteAt, cfg)) {
      offStart = { ...offStart, triedM: odometer.totalM, triedAt: fix.timestamp }
      lastRerouteAt = fix.timestamp
      events.push({ type: 'reroute' })
    }
  }
  if (lost && !state.lost) events.push({ type: 'offRoute' })
  // The message ends: back on the line, or heading for the gem again.
  if (!lost && state.lost) events.push({ type: 'backOnRoute' })

  const prevAlong = state.alongM
  // Progress never goes back (quest 6i.2): a reading behind is noise or a step back, not lost distance.
  const alongM = onRoute ? Math.max(state.alongM, snap.alongM) : state.alongM
  const picked = collectCheckpoints(
    { route: state.route, collected: state.collected, position, prevAlongM: prevAlong, alongM, offsetM: snap.offsetM, onRoute, accuracyM: reported, walkedM: odometer.totalM, elapsedS: sinceLastS },
    cfg,
  )
  events.push(...picked.events)
  const collected = picked.collected
  const finished = state.route.checkpoints.length > 0 && collected >= state.route.checkpoints.length
  if (finished) events.push({ type: 'finished' })

  return {
    state: {
      ...state,
      filter: filtered.state,
      odometer,
      alongM,
      offRouteCount,
      offRoute,
      offStart,
      offSince,
      lost,
      rerouteFailed: offRoute ? state.rerouteFailed : undefined,
      lastRerouteAt,
      heading: div.heading ?? state.heading,
      recent: [...(state.recent ?? []), { lat: position.lat, lon: position.lon, odoM: odometer.totalM, t: fix.timestamp, offsetM: snap.offsetM, alongM: snap.alongM }]
        .filter((e) => odometer.totalM - e.odoM <= 60)
        .slice(-RECENT_MAX),
      collected,
      lastFixAt: fix.timestamp,
      finishedAt: finished ? fix.timestamp : undefined,
      player: offRoute ? position : snap.point,
      accuracy: reported,
      weakSince: undefined,
    },
    events,
  }
}

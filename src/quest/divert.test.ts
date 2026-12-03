import { describe, expect, it } from 'vitest'
import { destination } from '../geo/geo.ts'
import { angleDiff, divergence, offRouteReached, offRouteThreshold, rerouteDue } from './deviation.ts'
import { eastRoute, firstRequestAfter, fixesOf, leaving, newQuest, ORIGIN, runWalk } from './divert.testutil.ts'
import { applyFix, DEFAULT_QUEST_CONFIG as C, type OffStart } from './quest.ts'
import { QuestSession } from './session.ts'
import { prng } from './simulate.ts'
import { makeTrack, routeBearingAt } from './snap.ts'

const events = (r: ReturnType<typeof runWalk>, type: string) => r.log.flatMap((l) => l.events).filter((e) => e.type === type)

describe('the numbers (quest 6m)', () => {
  it('has the new defaults', () => {
    expect([C.offRouteM, C.offRouteMaxM, C.offRouteFixes, C.offRouteMs]).toEqual([25, 60, 2, 4000])
    expect([C.decideM, C.retryM, C.retryMs, C.requestGapMs, C.lostWaitMs]).toEqual([10, 40, 12_000, 6000, 6000])
    expect([C.headingWalkM, C.headingDeg, C.headingOffsetM, C.headingAccFactor, C.reverseDeg]).toEqual([8, 50, 10, 1.2, 135])
  })

  it('off-route distance: max(25 m, 1.5 × accuracy), at most 60 m', () => {
    expect(offRouteThreshold(5)).toBe(25)
    expect(offRouteThreshold(16)).toBe(25)
    expect(offRouteThreshold(30)).toBe(45)
    expect(offRouteThreshold(50)).toBe(60)
    expect(offRouteThreshold(400)).toBe(60)
    // Unknown accuracy counts as 20 m.
    expect(offRouteThreshold(0)).toBe(30)
  })

  it('off-route needs two fixes, or two over 4 s when more fixes are asked for', () => {
    expect(offRouteReached(1, 0, 1000)).toBe(false)
    expect(offRouteReached(2, 0, 1000)).toBe(true)
    const strict = { ...C, offRouteFixes: 5 }
    expect(offRouteReached(3, 0, 3999, strict)).toBe(false)
    expect(offRouteReached(3, 0, 4000, strict)).toBe(true)
    expect(offRouteReached(1, 0, 9000, strict)).toBe(false)
  })

  const off: OffStart = { from: ORIGIN, point: ORIGIN, odoM: 100, goalM: 300 }
  it('asks after 10 m walked, then every 40 m or 12 s, never within 6 s of the last request', () => {
    expect(rerouteDue(off, 109, 20_000, undefined)).toBe(false)
    expect(rerouteDue(off, 110, 20_000, undefined)).toBe(true)
    expect(rerouteDue(off, 110, 20_000, 15_000)).toBe(false)
    expect(rerouteDue(off, 110, 21_000, 15_000)).toBe(true)
    const tried = { ...off, triedM: 110, triedAt: 20_000 }
    expect(rerouteDue(tried, 149, 31_999, 20_000)).toBe(false)
    expect(rerouteDue(tried, 150, 26_000, 20_000)).toBe(true)
    expect(rerouteDue(tried, 120, 32_000, 20_000)).toBe(true)
    // A walker standing still (odometer not moving) never asks.
    expect(rerouteDue({ ...off, odoM: 100 }, 100, 99_999, undefined)).toBe(false)
  })

  it('route bearing at a point of the route, forward', () => {
    const track = makeTrack(eastRoute().points)
    expect(routeBearingAt(track, 250)).toBeCloseTo(90, 0)
    expect(routeBearingAt(track, 0)).toBeCloseTo(90, 0)
    expect(routeBearingAt(track, 5000)).toBeCloseTo(90, 0)
    expect(routeBearingAt(makeTrack([ORIGIN]), 0)).toBeUndefined()
  })

  it('angleDiff is symmetric and at most 180', () => {
    expect(angleDiff(350, 10)).toBe(20)
    expect(angleDiff(0, 180)).toBe(180)
  })
})

describe('the heading rule (quest 6m.2 to 6m.4)', () => {
  const recent = (offsetM: number, alongM: number, odoM: number, at = ORIGIN) => [{ lat: at.lat, lon: at.lon, odoM, t: 0, offsetM, alongM }]
  const base = { routeBearing: 90, accuracyM: 5 }
  it('fires when 8 m were walked at more than 50° off the route with the offset above 10 m and growing', () => {
    const at = destination(ORIGIN, 0, 9)
    const d = divergence({ ...base, recent: recent(4, 100, 100), position: at, odoM: 109, offsetM: 13, alongM: 100 })
    expect(d.diverging).toBe(true)
    expect(d.heading).toBeCloseTo(0, 0)
  })
  it('needs 8 m of odometer: a jittering walker has no heading', () => {
    const at = destination(ORIGIN, 0, 12)
    const d = divergence({ ...base, recent: recent(0, 100, 100), position: at, odoM: 107.9, offsetM: 12, alongM: 100 })
    expect(d).toMatchObject({ heading: undefined, diverging: false })
  })
  it('needs a straight line of 8 m, not 8 m of back and forth', () => {
    const d = divergence({ ...base, recent: recent(0, 100, 100), position: destination(ORIGIN, 0, 5), odoM: 110, offsetM: 12, alongM: 100 })
    expect(d.diverging).toBe(false)
  })
  it('does not fire at 50° or less, or with an offset at 10 m or under, or when the offset is not growing', () => {
    const along50 = destination(ORIGIN, 90 - 50, 12) // 50° off exactly
    expect(divergence({ ...base, recent: recent(0, 100, 100), position: along50, odoM: 112, offsetM: 9.2, alongM: 100 }).diverging).toBe(false)
    const at = destination(ORIGIN, 0, 10)
    expect(divergence({ ...base, recent: recent(0, 100, 100), position: at, odoM: 110, offsetM: 10, alongM: 100 }).diverging).toBe(false)
    expect(divergence({ ...base, recent: recent(12, 100, 100), position: at, odoM: 110, offsetM: 12, alongM: 100 }).diverging).toBe(false)
  })
  it('scales the offset floor with the accuracy (1.2 ×)', () => {
    const at = destination(ORIGIN, 0, 20)
    const r = recent(0, 100, 100)
    expect(divergence({ ...base, accuracyM: 20, recent: r, position: at, odoM: 120, offsetM: 23, alongM: 100 }).diverging).toBe(false)
    expect(divergence({ ...base, accuracyM: 20, recent: r, position: at, odoM: 120, offsetM: 25, alongM: 100 }).diverging).toBe(true)
  })
  it('counts walking against the route as diverging although the offset is small', () => {
    const at = destination(ORIGIN, 270, 12)
    const d = divergence({ ...base, recent: recent(1, 100, 100), position: at, odoM: 112, offsetM: 1, alongM: 88 })
    expect(d.diverging).toBe(true)
    // …but not when the progress along the route still advances.
    expect(divergence({ ...base, recent: recent(1, 100, 100), position: at, odoM: 112, offsetM: 1, alongM: 112 }).diverging).toBe(false)
  })
})

describe('a walker who leaves the route (synthetic walker, 1.4 m/s, a fix per second, accuracy 5)', () => {
  const OLD_DISTANCE_M = 60 // the old rule asked about 60 m after leaving

  it.each([60, 90, 120, 150, 180])('leaving at %i° asks for a new route within 25 m of walking', (angle) => {
    const r = runWalk(fixesOf(leaving(angle)))
    const hit = firstRequestAfter(r, 100)
    expect(hit).toBeDefined()
    expect(hit!.walkedAway).toBeLessThanOrEqual(25)
    expect(hit!.walkedAway).toBeLessThan(OLD_DISTANCE_M)
  })

  it('leaving at 30° asks once the offset passes 25 m plus 10 m of walking (the heading rule needs more than 50°)', () => {
    const hit = firstRequestAfter(runWalk(fixesOf(leaving(30))), 100)
    expect(hit).toBeDefined()
    // 25 m of offset at 30° is 50 m of walking.
    expect(hit!.walkedAway).toBeGreaterThan(40)
    expect(hit!.walkedAway).toBeLessThanOrEqual(75)
  })

  it.each([60, 90, 120, 150, 180])('at %i° the request comes within 12 m of walking or 10 s after the walker is marked off-route', (angle) => {
    const r = runWalk(fixesOf(leaving(angle)))
    const off = r.log.find((l) => l.state.offRoute)!
    const req = r.log.find((l) => l.events.some((e) => e.type === 'reroute'))!
    expect(off).toBeDefined()
    expect(req.walkedM - off.walkedM <= 12 || req.timestamp - off.timestamp <= 10_000).toBe(true)
  })

  it('is first noticed by heading, before the 25 m distance, when going sideways at 90°', () => {
    const r = runWalk(fixesOf(leaving(90)))
    const off = r.log.find((l) => l.state.offRoute)!
    expect(off.state.offStart?.byHeading).toBe(true)
    expect(off.walkedM - 100).toBeLessThan(25)
  })

  it('asks for a new route for every direction, also sideways and opposite (the old rule never did)', () => {
    for (const angle of [60, 90, 120, 150, 180]) expect(events(runWalk(fixesOf(leaving(angle))), 'reroute').length).toBeGreaterThan(0)
  })

  it('shows "you left the route" only when walking away and no route came within 6 s', () => {
    const away = runWalk(fixesOf(leaving(150, { awayM: 150 })))
    const req = away.log.find((l) => l.events.some((e) => e.type === 'reroute'))!
    const lostAt = away.log.find((l) => l.state.lost)
    expect(lostAt).toBeDefined()
    expect(lostAt!.timestamp - req.timestamp).toBeGreaterThanOrEqual(6000)
    // Sideways but toward the gem (45° left of the route, the gem is east): quiet.
    const toward = runWalk(fixesOf(leaving(45, { awayM: 150 })))
    expect(toward.state.lost).toBeFalsy()
    expect(events(toward, 'offRoute')).toHaveLength(0)
    expect(events(toward, 'reroute').length).toBeGreaterThan(0)
  })

  it('a refused or failed answer (the planner found nothing) shows the message at the next fix; the answer of a success clears it', () => {
    const steps = fixesOf(leaving(90, { awayM: 60 }))
    let t0 = 0
    const session = new QuestSession(newQuest(), { store: { getItem: () => null, setItem: () => {}, removeItem: () => {} }, credit: () => {}, now: () => t0 })
    let asked: ReturnType<QuestSession['startReroute']> | undefined
    const seen: string[] = []
    for (const s of steps) {
      t0 = s.fix.timestamp
      const o = session.handleFix(s.fix)
      seen.push(...o.events.map((e) => e.type))
      if (o.wantsReroute && !asked) {
        asked = session.startReroute()
        // The planner found no route.
        expect(session.settleReroute(asked.ticket, undefined)).toBeUndefined()
      }
    }
    expect(asked).toBeDefined()
    expect(session.state.rerouteFailed).toBe(true)
    expect(session.state.lost).toBe(true)
    expect(seen).toContain('offRoute')
  })

  it('a successful reroute clears the message (backOnRoute)', () => {
    const route = eastRoute()
    let q = newQuest(route)
    const steps = fixesOf(leaving(150, { awayM: 150 }))
    let last = steps[0]!
    for (const s of steps) {
      q = applyFix(q, s.fix).state
      last = s
      if (q.lost) break
    }
    expect(q.lost).toBe(true)
    const here = q.player!
    const ahead = destination(here, 90, 400)
    const patch = { questId: q.id, base: 0, collected: q.collected, from: here, kind: 'full' as const, route: { ...route, points: [here, ahead], distanceM: 400, checkpoints: route.checkpoints }, walked: [] }
    const session = new QuestSession(q, { store: { getItem: () => null, setItem: () => {}, removeItem: () => {} }, credit: () => {}, now: () => 0 })
    const { ticket } = session.startReroute()
    const next = session.settleReroute(ticket, patch)
    expect(next).toBeDefined()
    expect(next!.lost).toBe(false)
    expect(next!.offRoute).toBe(false)
    expect(last.fix.timestamp).toBeGreaterThan(0)
  })
})

describe('noise never marks off-route (quest 6m.8)', () => {
  const quiet = (r: ReturnType<typeof runWalk>) => {
    expect(events(r, 'reroute')).toHaveLength(0)
    expect(events(r, 'offRoute')).toHaveLength(0)
    expect(r.log.some((l) => l.state.offRoute)).toBe(false)
  }

  it('a single outlier fix, even with accuracy 5', () => {
    const steps = fixesOf({ legs: [{ bearing: 90, metres: 300 }], speedMps: 1.4, intervalS: 5, accuracy: 5 })
    const bad = steps[20]!
    const moved = destination(bad.trueAt, 0, 45)
    steps[20] = { ...bad, fix: { ...bad.fix, lat: moved.lat, lon: moved.lon } }
    quiet(runWalk(steps))
  })

  it.each([30, 40, 50])('a standing walker with %i m accuracy jitter', (acc) => {
    const rand = prng(acc)
    const steps = Array.from({ length: 200 }, (_, i) => {
      const p = destination(destination(ORIGIN, 90, 150), rand() * 360, acc * Math.sqrt(rand()))
      return { fix: { lat: p.lat, lon: p.lon, accuracy: acc, timestamp: (i + 1) * 1000 }, walkedM: 0, trueAt: ORIGIN }
    })
    quiet(runWalk(steps))
  })

  it.each([5, 15, 30])('GPS drift of up to the accuracy (%i m) while walking along the route', (acc) => {
    quiet(runWalk(fixesOf({ legs: [{ bearing: 90, metres: 400 }], speedMps: 1.4, intervalS: 2, accuracy: acc, jitterM: acc, seed: acc })))
  })

  it('a wobble across the street of up to 15 m while moving along it', () => {
    quiet(runWalk(fixesOf({ legs: [{ bearing: 90, metres: 400 }], speedMps: 1.4, intervalS: 1, accuracy: 5, wobble: { ampM: 15, periodS: 120 } })))
  })
})

describe('applyFix stays pure and deterministic', () => {
  it('gives the same state for the same fixes', () => {
    const steps = fixesOf(leaving(120, { jitterM: 3, seed: 5 }))
    expect(runWalk(steps)).toEqual(runWalk(steps))
  })
})

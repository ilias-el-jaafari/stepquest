import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { destination } from '../geo/geo.ts'
import { eastRoute, firstRequestAfter, fixesOf, leaving, newQuest, runWalk, type Walk } from './divert.testutil.ts'
import { applyFix, DEFAULT_QUEST_CONFIG as C } from './quest.ts'
import { applyReroute } from './reroute.ts'
import { QuestSession } from './session.ts'

const SEED = 20261204
const opts = { seed: SEED, numRuns: 80 }
const speed = fc.double({ min: 0.8, max: 3, noNaN: true })
const interval = fc.integer({ min: 1, max: 5 })
const noEvents = (r: ReturnType<typeof runWalk>) =>
  r.log.every((l) => !l.state.offRoute && l.events.every((e) => e.type !== 'reroute' && e.type !== 'offRoute'))

describe('quest 6m properties', () => {
  it('(a) noise only: jitter within the accuracy along the route, or standing still, never marks off-route or asks', () => {
    fc.assert(
      fc.property(fc.integer({ min: 5, max: 50 }), speed, interval, fc.integer({ min: 1, max: 1e6 }), fc.boolean(), (acc, v, iv, seed, standing) => {
        // Walk 150 m along the route, then (standing) stand there for 100 s, jittering within the accuracy.
        const w: Walk = standing
          ? { legs: [{ bearing: 90, metres: 150 }], speedMps: 1.4, intervalS: iv, accuracy: acc, jitterM: acc, seed, standS: 100 }
          : { legs: [{ bearing: 90, metres: 450 }], speedMps: v, intervalS: iv, accuracy: acc, jitterM: acc, seed }
        const steps = fixesOf(w)
        expect(noEvents(runWalk(steps))).toBe(true)
      }),
      opts,
    )
  })

  it('(b) a straight walk at 60° or more off the route asks within 30 m plus four fix intervals of walking', () => {
    fc.assert(
      fc.property(fc.integer({ min: 60, max: 180 }), speed, interval, fc.integer({ min: 50, max: 300 }), fc.boolean(), (angle, v, iv, along, left) => {
        const w = leaving(left ? angle : -angle, { speedMps: v, intervalS: iv, alongM: along, awayM: 200 })
        const hit = firstRequestAfter(runWalk(fixesOf(w)), along)
        expect(hit).toBeDefined()
        expect(hit!.walkedAway).toBeLessThanOrEqual(30 + 4 * v * iv)
      }),
      opts,
    )
  })

  it('(c) requests are at least 6 s apart (the machine) and never two in flight (the session)', () => {
    fc.assert(
      fc.property(fc.array(fc.record({ bearing: fc.integer({ min: 0, max: 359 }), metres: fc.integer({ min: 20, max: 200 }) }), { minLength: 1, maxLength: 6 }), speed, interval, fc.integer({ min: 0, max: 40 }), (legs, v, iv, delayFixes) => {
        const steps = fixesOf({ legs: [{ bearing: 90, metres: 60 }, ...legs], speedMps: v, intervalS: iv, accuracy: 5 })
        const session = new QuestSession(newQuest(), { store: { getItem: () => null, setItem: () => {}, removeItem: () => {} }, credit: () => {}, now: () => clock })
        let clock = 0
        const times: number[] = []
        let open: { ticket: number; due: number; at: number } | undefined
        let maxOpen = 0
        steps.forEach((s, i) => {
          clock = s.fix.timestamp
          if (open && i >= open.due) {
            session.settleReroute(open.ticket, undefined)
            open = undefined
          }
          const o = session.handleFix(s.fix)
          if (o.events.some((e) => e.type === 'reroute')) times.push(s.fix.timestamp)
          if (o.wantsReroute) {
            // A new request only after the answer, or when the old one was dropped after 20 s without one.
            expect(open === undefined || clock - open.at >= 20_000).toBe(true)
            open = { ticket: session.startReroute().ticket, due: i + delayFixes, at: clock }
          }
          maxOpen = Math.max(maxOpen, open ? 1 : 0)
        })
        for (let i = 1; i < times.length; i++) expect(times[i]! - times[i - 1]!).toBeGreaterThanOrEqual(C.requestGapMs)
        expect(maxOpen).toBeLessThanOrEqual(1)
      }),
      opts,
    )
  })

  it('(d) applying a patch puts the walker on the route again, and the next fix on the new route stays on it', () => {
    fc.assert(
      fc.property(fc.integer({ min: 60, max: 180 }), fc.integer({ min: 50, max: 300 }), (angle, along) => {
        const route = eastRoute()
        const steps = fixesOf(leaving(angle, { alongM: along, awayM: 120 }))
        let q = newQuest(route)
        let k = 0
        for (; k < steps.length && !q.offRoute; k++) q = applyFix(q, steps[k]!.fix).state
        expect(q.offRoute).toBe(true)
        const here = q.player!
        const target = route.checkpoints[q.collected]!.point
        const points = [here, destination(here, 90, 150), target]
        const patch = { questId: q.id, base: 0, collected: q.collected, from: here, kind: 'full' as const, route: { ...route, points, distanceM: 400, checkpoints: route.checkpoints }, walked: [] }
        const next = applyReroute(q, patch)
        expect(next?.offRoute).toBe(false)
        // The walker goes on along the new line.
        const onward = destination(here, 90, 8)
        const after = applyFix(next!, { ...onward, accuracy: 5, timestamp: (steps[k - 1]?.fix.timestamp ?? 0) + 6000 })
        expect(after.state.offRoute).toBe(false)
      }),
      opts,
    )
  })

  it('(e) the machine is deterministic', () => {
    fc.assert(
      fc.property(fc.integer({ min: 0, max: 180 }), speed, interval, fc.integer({ min: 0, max: 8 }), fc.integer({ min: 1, max: 1e6 }), (angle, v, iv, jitter, seed) => {
        const steps = fixesOf(leaving(angle, { speedMps: v, intervalS: iv, jitterM: jitter, seed, accuracy: Math.max(5, jitter) }))
        const a = runWalk(steps)
        const b = runWalk(JSON.parse(JSON.stringify(steps)))
        expect(JSON.parse(JSON.stringify(a))).toEqual(JSON.parse(JSON.stringify(b)))
      }),
      opts,
    )
  })

  it('a walk that stays on the route never asks, whatever the speed and fix interval', () => {
    fc.assert(
      fc.property(speed, interval, fc.integer({ min: 5, max: 12 }), (v, iv, acc) => {
        expect(noEvents(runWalk(fixesOf({ legs: [{ bearing: 90, metres: 600 }], speedMps: v, intervalS: iv, accuracy: acc })))).toBe(true)
      }),
      opts,
    )
  })
})

it('the property seeds are fixed', () => {
  expect(SEED).toBe(20261204)
})

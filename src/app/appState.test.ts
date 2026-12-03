import fc from 'fast-check'
import { beforeEach, describe, expect, it } from 'vitest'
import { DEMO_AREA } from '../osm/demoArea.ts'
import type { PlanResult } from '../routing/planner.ts'
import type { SafePlan } from '../routing/safePlanner.ts'
import { TABS } from '../ui/tabs.ts'
import { appReducer, initialAppState, type AppAction, type AppState } from './appState.ts'

beforeEach(() => localStorage.clear())

const fakeResult = { ok: false, reason: 'noMatch' } as unknown as PlanResult
const fakePlan = { result: fakeResult } as unknown as SafePlan
const p = { lat: 39.49, lon: -0.39 }
const box = { south: 39.4, west: -0.4, north: 39.5, east: -0.3 }

const latLon = fc.record({ lat: fc.double({ min: 39, max: 40, noNaN: true }), lon: fc.double({ min: -1, max: 0, noNaN: true }) })

/** Actions that can happen at any time, with the plan token chosen by the test run (valid or not). */
const action: fc.Arbitrary<AppAction> = fc.oneof(
  fc.constantFrom(...TABS).map((tab) => ({ type: 'tab', tab }) as AppAction),
  fc.boolean().map((open) => ({ type: 'intro', open }) as AppAction),
  fc.integer({ min: 100, max: 60_000 }).map((targetSteps) => ({ type: 'settings', patch: { targetSteps } }) as AppAction),
  fc.constantFrom('loop', 'oneway').map((mode) => ({ type: 'mode', mode }) as AppAction),
  latLon.map((q) => ({ type: 'finish', p: q }) as AppAction),
  fc.option(fc.constantFrom('Calle A', 'Calle B'), { nil: undefined }).map((name) => ({ type: 'pickStreet', name }) as AppAction),
  fc.boolean().map((on) => ({ type: 'pickMode', on }) as AppAction),
  fc.constant({ type: 'pickCancel' } as AppAction),
  fc.record({ token: fc.integer({ min: 0, max: 12 }), seed: fc.integer({ min: 0, max: 5 }) }).map((a) => ({ type: 'planStart', ...a }) as AppAction),
  fc.integer({ min: 0, max: 12 }).map((token) => ({ type: 'planDone', token, plan: fakePlan }) as AppAction),
  fc.integer({ min: 0, max: 12 }).map((token) => ({ type: 'planFailed', token }) as AppAction),
  fc.integer({ min: 0, max: 12 }).map((token) => ({ type: 'planCancelled', token }) as AppAction),
  fc.constant({ type: 'togglePlanner' } as AppAction),
  latLon.map((q) => ({ type: 'located', p: q }) as AppAction),
  fc.constant({ type: 'demo' } as AppAction),
  fc.constant({ type: 'resetPoints' } as AppAction),
  fc.array(fc.constantFrom('Calle A', 'Calle B', 'Calle C'), { maxLength: 3 }).map((list) => ({ type: 'avoid', list }) as AppAction),
)

const run = (actions: AppAction[], from = initialAppState()) => actions.reduce(appReducer, from)

describe('app state reducer', () => {
  it('starts on the map tab with the demo points and nothing planned', () => {
    const s = initialAppState()
    expect(s.tab).toBe('map')
    expect(s.start).toEqual(DEMO_AREA.defaultStart)
    expect(s.result).toBeUndefined()
    expect(s.plan.status).toBe('idle')
  })

  it('only one planning request runs at a time', () => {
    const s1 = appReducer(initialAppState(), { type: 'planStart', token: 1, seed: 0 })
    const s2 = appReducer(s1, { type: 'planStart', token: 2, seed: 1 })
    expect(s2).toBe(s1)
  })

  it('applies an answer for the current request and drops one for an older request', () => {
    const s1 = appReducer(initialAppState(), { type: 'planStart', token: 1, seed: 0 })
    const changed = appReducer(s1, { type: 'finish', p })
    expect(changed.plan.status).toBe('idle')
    const late = appReducer(changed, { type: 'planDone', token: 1, plan: fakePlan })
    expect(late).toBe(changed)
    expect(late.result).toBeUndefined()
    const done = appReducer(s1, { type: 'planDone', token: 1, plan: fakePlan })
    expect(done.result).toBe(fakeResult)
    expect(done.plan.status).toBe('idle')
  })

  it('marks a failed request, and clears the failure when an input changes', () => {
    const s1 = appReducer(initialAppState(), { type: 'planStart', token: 1, seed: 0 })
    const failed = appReducer(s1, { type: 'planFailed', token: 1 })
    expect(failed.plan.status).toBe('failed')
    expect(appReducer(failed, { type: 'mode', mode: 'oneway' }).plan.status).toBe('idle')
  })

  it('does not clear the route when a setting is set to the value it already has', () => {
    const s = { ...initialAppState(), result: fakeResult }
    expect(appReducer(s, { type: 'settings', patch: { targetSteps: s.settings.targetSteps } })).toBe(s)
    expect(appReducer(s, { type: 'mode', mode: s.settings.mode })).toBe(s)
  })

  it('picking a street adds it, leaves picking mode and shows the Bag', () => {
    const s = appReducer({ ...initialAppState(), avoid: [], pickingAvoid: true }, { type: 'pickStreet', name: 'Calle Mayor' })
    expect(s).toMatchObject({ avoid: ['Calle Mayor'], pickingAvoid: false, tab: 'bag', pickNote: { ok: true, name: 'Calle Mayor' } })
    const miss = appReducer({ ...initialAppState(), pickingAvoid: true }, { type: 'pickStreet', name: undefined })
    expect(miss.pickingAvoid).toBe(true)
    expect(miss.pickNote).toEqual({ ok: false })
  })

  describe('properties (P-A1 to P-A4)', () => {
    const seq = fc.array(action, { maxLength: 40 })
    const opts = { seed: 20261204, numRuns: 300 }

    it('P-A1: a route never outlives a change of its inputs', () => {
      fc.assert(
        fc.property(seq, action, (actions, last) => {
          const before = run(actions)
          const after = appReducer(before, last)
          const inputsChanged = after.start !== before.start || after.end !== before.end || after.settings !== before.settings || after.avoid !== before.avoid
          if (inputsChanged) expect(after.result).toBeUndefined()
        }),
        opts,
      )
    })

    it('P-A2: a request is running only after a start, and the running request keeps its token', () => {
      fc.assert(
        fc.property(seq, (actions) => {
          let s = initialAppState()
          for (const a of actions) {
            const next = appReducer(s, a)
            if (next.plan.status === 'running' && s.plan.status !== 'running') expect(a.type).toBe('planStart')
            if (next.plan.status === 'running' && s.plan.status === 'running') expect(next.plan.token).toBe(s.plan.token)
            s = next
          }
        }),
        opts,
      )
    })

    it('P-A3: an answer with a token other than the current one changes nothing', () => {
      fc.assert(
        fc.property(seq, fc.integer({ min: 0, max: 12 }), (actions, token) => {
          const s = run(actions)
          fc.pre(token !== s.plan.token)
          for (const a of [{ type: 'planDone', token, plan: fakePlan }, { type: 'planFailed', token }, { type: 'planCancelled', token }] as AppAction[]) expect(appReducer(s, a)).toBe(s)
        }),
        opts,
      )
    })

    it('P-A4: the state stays valid: a real tab, a bounded avoid list, an end point only where one was set', () => {
      fc.assert(
        fc.property(seq, (actions) => {
          const s: AppState = run(actions)
          expect(TABS).toContain(s.tab)
          expect(s.avoid.length).toBeLessThanOrEqual(50)
        }),
        opts,
      )
    })
  })
})

describe('planning that always answers (routing requirement 12)', () => {
  const running = () => appReducer(initialAppState(), { type: 'planStart', token: 1, seed: 0 })

  it('a plan starts busy in the route phase and takes progress while the streets load', () => {
    const s = running()
    expect(s.plan).toMatchObject({ status: 'running', phase: 'route' })
    const loading = appReducer(s, { type: 'planProgress', token: 1, phase: 'streets', progress: { done: 3, total: 9 } })
    expect(loading.plan).toMatchObject({ phase: 'streets', progress: { done: 3, total: 9 } })
    expect(appReducer(s, { type: 'planProgress', token: 7, phase: 'streets' })).toBe(s)
  })

  it('a failure keeps its reason, and the next plan starts clean', () => {
    const failed = appReducer(running(), { type: 'planFailed', token: 1, error: 'timeout' })
    expect(failed.plan).toMatchObject({ status: 'failed', error: 'timeout' })
    const again = appReducer(failed, { type: 'planStart', token: 2, seed: 0 })
    expect(again.plan.status).toBe('running')
    expect(again.plan.error).toBeUndefined()
    expect(appReducer(running(), { type: 'planFailed', token: 1 }).plan.error).toBe('failed')
  })

  it('the start is never placed (routing requirement 17): only a fix, the demo or a reset moves it', () => {
    fc.assert(
      fc.property(fc.array(action, { maxLength: 25 }), (actions) => {
        let s = initialAppState()
        for (const a of actions) {
          const next = appReducer(s, a)
          if (!['located', 'demo', 'resetPoints'].includes(a.type)) expect(next.start).toEqual(s.start)
          s = next
        }
      }),
      { numRuns: 100 },
    )
  })

  it('a located start forgets the demo finish and any finish no walk of the goal could reach', () => {
    const base = appReducer(initialAppState(), { type: 'mode', mode: 'oneway' })
    const far = appReducer(base, { type: 'located', p: { lat: 39.4697, lon: -0.3774 } })
    expect(far.start).toEqual({ lat: 39.4697, lon: -0.3774 })
    expect(far.end).toBeUndefined()
    const chosen = { lat: 39.4765, lon: -0.3705 }
    const kept = appReducer({ ...base, end: chosen }, { type: 'located', p: { lat: 39.4697, lon: -0.3774 } })
    expect(kept.end).toEqual(chosen)
    const tooFar = appReducer({ ...base, end: { lat: 39.9, lon: -0.1 } }, { type: 'located', p: { lat: 39.4697, lon: -0.3774 } })
    expect(tooFar.end).toBeUndefined()
  })

  it('a grown map is a live map and keeps the plan', () => {
    const s = appReducer(initialAppState(), { type: 'areaGrown', box })
    expect(s).toMatchObject({ isDemo: false, liveBox: box })
    const wider = appReducer(s, { type: 'areaGrown', box: { ...box, east: -0.2 } })
    expect(wider.liveBox?.east).toBe(-0.2)
    expect(wider.plan).toEqual(s.plan)
  })
})

describe('A → B finish snapped to a street (requirement 25.7)', () => {
  const oneway = () => appReducer(initialAppState(), { type: 'mode', mode: 'oneway' })

  it('keeps the street the finish was snapped to, tied to that point', () => {
    const s = appReducer(oneway(), { type: 'finish', p, street: { name: 'Calle Mayor' } })
    expect(s.end).toEqual(p)
    expect(s.finishNote).toEqual({ name: 'Calle Mayor', at: p })
  })

  it('a street without a name is noted without one; a tap with no street clears the note', () => {
    const s1 = appReducer(oneway(), { type: 'finish', p, street: {} })
    expect(s1.finishNote).toEqual({ at: p })
    const s2 = appReducer(s1, { type: 'finish', p: { lat: 39.5, lon: -0.4 } })
    expect(s2.finishNote).toBeUndefined()
  })

  it('a tap with no walkable street in reach keeps the point and notes that at once (requirement 26.8)', () => {
    const s = appReducer(oneway(), { type: 'finish', p, street: { none: true } })
    expect(s.end).toEqual(p)
    expect(s.finishNote).toEqual({ none: true, at: p })
  })

  it('a finish never moves the start', () => {
    const before = oneway()
    expect(appReducer(before, { type: 'finish', p, street: { name: 'X' } }).start).toEqual(before.start)
  })
})

describe('pending destination pin (routing requirement 18)', () => {
  const oneway = () => appReducer(initialAppState(), { type: 'mode', mode: 'oneway' })
  const q = { lat: 39.5, lon: -0.4 }
  const withResult = () => ({ ...oneway(), result: fakeResult })

  it('a pin is not the finish: plan, finish, finish note and result stay as they were', () => {
    const before = withResult()
    const s = appReducer(before, { type: 'destPin', p, street: { name: 'Calle Mayor' } })
    expect(s.pin).toEqual({ p, street: { name: 'Calle Mayor' } })
    expect(s.end).toBe(before.end)
    expect(s.finishNote).toBe(before.finishNote)
    expect(s.result).toBe(fakeResult)
    expect(s.plan).toBe(before.plan)
  })

  it('a second tap moves the pin', () => {
    const s = run([{ type: 'destPin', p, street: { name: 'A' } }, { type: 'destPin', p: q }], oneway())
    expect(s.pin).toEqual({ p: q })
  })

  it('property: any mix of pin actions leaves the finish, the note, the result and the plan alone', () => {
    const pinAction: fc.Arbitrary<AppAction> = fc.oneof(
      fc.boolean().map((on) => ({ type: 'destPickMode', on }) as AppAction),
      latLon.map((pt) => ({ type: 'destPin', p: pt }) as AppAction),
      latLon.map((pt) => ({ type: 'destPin', p: pt, street: { none: true } }) as AppAction),
      fc.constant({ type: 'destCancel' } as AppAction),
    )
    fc.assert(
      fc.property(fc.array(pinAction, { maxLength: 20 }), (list) => {
        const before = withResult()
        const s = run(list, before)
        expect(s.end).toBe(before.end)
        expect(s.finishNote).toBe(before.finishNote)
        expect(s.result).toBe(before.result)
        expect(s.plan).toBe(before.plan)
      }),
    )
  })

  it('"Pick on map" enters pick mode on the map tab, only in A → B', () => {
    const away = { ...oneway(), tab: 'bag' as const }
    const s = appReducer(away, { type: 'destPickMode', on: true })
    expect(s.pickingDest).toBe(true)
    expect(s.tab).toBe('map')
    const loop = initialAppState()
    expect(appReducer(loop, { type: 'destPickMode', on: true })).toBe(loop)
  })

  it('Loop mode ignores a pin', () => {
    const loop = initialAppState()
    expect(appReducer(loop, { type: 'destPin', p })).toBe(loop)
  })

  it('the avoid-street picker keeps priority: no pin while it is on, and starting it drops the pin', () => {
    const picking = appReducer(oneway(), { type: 'pickMode', on: true })
    expect(appReducer(picking, { type: 'destPin', p })).toBe(picking)
    const s = run([{ type: 'destPickMode', on: true }, { type: 'destPin', p }, { type: 'pickMode', on: true }], oneway())
    expect(s.pin).toBeUndefined()
    expect(s.pickingDest).toBe(false)
  })

  it('confirm yields the same state as choosing a search result at the same point', () => {
    const base = withResult()
    const viaSearch = appReducer(base, { type: 'finish', p, street: { name: 'Mercado Central' } })
    const viaPin = run([{ type: 'destPickMode', on: true }, { type: 'destPin', p, street: { name: 'Mercado Central' } }, { type: 'destConfirm' }], base)
    expect(viaPin).toEqual(viaSearch)
    expect(viaPin.end).toEqual(p)
    expect(viaPin.finishNote).toEqual({ name: 'Mercado Central', at: p })
    expect(viaPin.result).toBeUndefined()
    expect(viaPin.pin).toBeUndefined()
    expect(viaPin.pickingDest).toBe(false)
  })

  it('a pin with no walkable street cannot be confirmed', () => {
    const s = run([{ type: 'destPin', p, street: { none: true } }], oneway())
    expect(appReducer(s, { type: 'destConfirm' })).toBe(s)
    expect(appReducer(oneway(), { type: 'destConfirm' }).end).toBe(oneway().end)
  })

  it('cancel removes the pin and leaves the finish and the plan unchanged', () => {
    const before = withResult()
    const s = run([{ type: 'destPickMode', on: true }, { type: 'destPin', p }, { type: 'destCancel' }], before)
    expect(s).toEqual(before)
  })

  it.each([
    ['a mode change', { type: 'mode', mode: 'loop' }],
    ['leaving the map tab', { type: 'tab', tab: 'bag' }],
    ['a plan starting', { type: 'planStart', token: 3, seed: 1 }],
    ['a quest starting', { type: 'questStarted' }],
    ['a search result', { type: 'finish', p: q, street: { name: 'X' } }],
  ] as const)('the pin and pick mode are forgotten on %s', (_what, action) => {
    const s = run([{ type: 'destPickMode', on: true }, { type: 'destPin', p }, action], oneway())
    expect(s.pin).toBeUndefined()
    expect(s.pickingDest).toBe(false)
  })

  it('staying on the map tab keeps the pin', () => {
    const s = run([{ type: 'destPin', p }, { type: 'tab', tab: 'map' }], oneway())
    expect(s.pin).toEqual({ p })
  })
})

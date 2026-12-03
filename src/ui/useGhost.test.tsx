import { act, useEffect } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { destination } from '../geo/geo.ts'
import { audioEngine } from '../audio/engine.ts'
import { GHOST_LEAD_M, START_WALK_M, WARMUP_MS, pacerAlongM } from '../ghost/pacer.ts'
import type { Phase } from '../render/daylight.ts'
import { placeCheckpoints } from '../routing/checkpoints.ts'
import { createQuest, type QuestState } from '../quest/quest.ts'
import type { QuestRoute } from '../quest/types.ts'
import { sightsAlongRoute } from '../sights/route.ts'
import type { SightMark } from '../sights/types.ts'
import { useGhost } from './useGhost.ts'
import type { Pickup } from './useQuestRunner.ts'

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean
}

const origin = { lat: 39.4935, lon: -0.392 }
const points = Array.from({ length: 11 }, (_, i) => destination(origin, 90, i * 100))
const route: QuestRoute = { mode: 'oneway', points, distanceM: 1000, steps: 1333, targetSteps: 1333, checkpoints: placeCheckpoints(points, 4) }
const sim = (): QuestState => createQuest(route, { strideM: 0.75, area: { kind: 'demo' }, simulated: true, now: 0, id: 'g', sim: { timeScale: 1, noiseM: 0 } })

let host: HTMLDivElement
let root: Root
let out: ReturnType<typeof useGhost> | undefined
let now = 0

function Probe(p: { quest: QuestState; pickup?: Pickup; phase: Phase; sights?: readonly SightMark[]; heroProbe?: { current: (() => number | undefined) | undefined } }) {
  const g = useGhost({ quest: p.quest, pickup: p.pickup, phase: p.phase, seed: 3, sights: p.sights, heroProbe: p.heroProbe })
  useEffect(() => {
    out = g
  })
  return null
}
const render = (props: Parameters<typeof Probe>[0]) => act(async () => root.render(<Probe {...props} />))

beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  vi.useFakeTimers()
  now = 0
  vi.spyOn(performance, 'now').mockImplementation(() => now)
  host = document.createElement('div')
  root = createRoot(host)
  out = undefined
})
afterEach(async () => {
  await act(async () => root.unmount())
  vi.useRealTimers()
  vi.restoreAllMocks()
})

const tick = async (ms: number) => {
  now += ms
  await act(async () => void vi.advanceTimersByTime(ms))
}

describe('useGhost', () => {
  it('gives a plan at the quest pace and a quiet status at first', async () => {
    await render({ quest: sim(), phase: 'day' })
    expect(out!.plan).toBeDefined()
    expect(out!.pace.kmh).toBe(5)
    expect(out!.status).toBe('warmup')
  })

  it('tells a hero who stands still that the ghost is waiting, and an on-pace hero that they keep up (no flicker)', async () => {
    const q = sim()
    await render({ quest: q, phase: 'day' })
    await tick(WARMUP_MS + 30_000)
    expect(out!.status).toBe('behind')
    // The hero catches up to the pace point.
    const pace = out!.pace.mps
    await render({ quest: { ...q, alongM: pace * ((WARMUP_MS + 30_000) / 1000) } , phase: 'day' })
    await tick(500)
    expect(out!.status).toBe('on')
  })

  it('comments on a gem, in a bubble that clears by itself', async () => {
    const q = sim()
    await render({ quest: q, phase: 'day' })
    await render({ quest: q, phase: 'day', pickup: { n: 1, point: points[3]!, index: 1, total: 4 } })
    expect(out!.say?.key).toMatch(/^ghost\.cp\./)
    await tick(10_000)
    expect(out!.say).toBeUndefined()
  })

  it('does the friendly scare once at dusk, then points to the lit way', async () => {
    const q = sim()
    await render({ quest: q, phase: 'day' })
    expect(out!.say).toBeUndefined()
    await render({ quest: q, phase: 'dusk' })
    expect(out!.say?.key).toBe('ghost.boo')
    expect(out!.say?.pose).toBe('boo')
    await tick(1600)
    expect(out!.say?.key).toBe('ghost.lit')
    await tick(10_000)
    await render({ quest: q, phase: 'night' })
    expect(out!.say).toBeUndefined()
  })

  it('plays the soft scare jingle once, with the scare', async () => {
    const play = vi.spyOn(audioEngine(), 'playSfx').mockImplementation(() => {})
    const q = sim()
    await render({ quest: q, phase: 'day' })
    expect(play).not.toHaveBeenCalled()
    await render({ quest: q, phase: 'dusk' })
    expect(play).toHaveBeenCalledWith('scare')
    await render({ quest: q, phase: 'night' })
    await render({ quest: q, phase: 'dusk' })
    expect(play.mock.calls.filter(([n]) => n === 'scare')).toHaveLength(1)
  })

  it('waits for the first steps of a real walk and stops at the finish', async () => {
    const real = { ...sim(), simulated: false, sim: undefined }
    await render({ quest: real, phase: 'day' })
    await tick(60_000)
    expect(out!.plan!.pausedAt).toBeDefined()
    // A fix alone (standing at the start) does not start the clock.
    await render({ quest: { ...real, lastFixAt: 1 }, phase: 'day' })
    expect(out!.plan!.pausedAt).toBeDefined()
    await render({ quest: { ...real, lastFixAt: 2, odometer: { anchor: origin, totalM: 3 } }, phase: 'day' })
    expect(out!.plan!.pausedAt).toBeUndefined()
    await render({ quest: { ...real, lastFixAt: 3, finishedAt: 3, odometer: { anchor: origin, totalM: 3 } }, phase: 'day' })
    expect(out!.plan).toBeUndefined()
  })
})

describe('useGhost: the start of a real walk (task N2, G6.8)', () => {
  const real = (): QuestState => ({ ...sim(), simulated: false, sim: undefined })
  const walked = (q: QuestState, totalM: number, alongM: number, fix: number): QuestState => ({ ...q, lastFixAt: fix, alongM, odometer: { anchor: origin, totalM } })
  const place = () => pacerAlongM(out!.plan!, now, 1000)

  it('stays paused while the walker stands, jitter included, however long', async () => {
    const q = real()
    await render({ quest: q, phase: 'day' })
    await tick(30_000)
    // Fixes keep coming; the odometer ignores the jitter, so it stays under 3 m and the hero's progress wobbles.
    for (let i = 1; i <= 10; i++) {
      await render({ quest: walked(q, i % 2 ? 0 : 1.5, i % 3, i), phase: 'day' })
      await tick(10_000)
    }
    expect(out!.plan!.pausedAt).toBeDefined()
    expect(out!.status).toBe('warmup')
    expect(place()).toBeLessThanOrEqual(GHOST_LEAD_M + 1e-6)
  })

  it('starts level with the hero once 3 m are walked, then keeps the pace', async () => {
    const q = real()
    await render({ quest: q, phase: 'day' })
    await tick(40_000)
    await render({ quest: walked(q, START_WALK_M, 3.5, 5), phase: 'day' })
    expect(out!.plan!.pausedAt).toBeUndefined()
    expect(Math.abs(place() - 3.5)).toBeLessThanOrEqual(GHOST_LEAD_M + 1e-6)
    const start = place()
    await tick(10_000)
    expect(place()).toBeCloseTo(start + out!.pace.mps * 10, 3)
    // The chip counts pacer time: still warming up at 10 s, quiet status after 15 s.
    expect(out!.status).toBe('warmup')
  })

  it('does not re-anchor on a later fix (the plan never follows the hero once running)', async () => {
    const q = real()
    await render({ quest: walked(q, 3, 3, 1), phase: 'day' })
    await tick(5_000)
    const before = place()
    await render({ quest: walked(q, 9, 20, 2), phase: 'day' })
    expect(place()).toBeCloseTo(before, 6)
  })
})

describe('useGhost: overtaking Wisp (task 94, G10)', () => {
  /** A hero `aheadM` metres past Wisp's place after `ms` of the quest (Wisp: 2 m + 5 km/h × elapsed). */
  const heroAt = (ms: number, aheadM: number): QuestState => ({ ...sim(), alongM: 2 + (5 / 3.6) * (ms / 1000) + aheadM })

  it('says "ahead", cheers once on the overtake, and never again', async () => {
    await render({ quest: sim(), phase: 'day' })
    await tick(WARMUP_MS + 1000)
    await render({ quest: heroAt(now, -2), phase: 'day' })
    await tick(500)
    expect(out!.status).toBe('on')
    expect(out!.say).toBeUndefined()
    // The hero passes Wisp.
    await render({ quest: heroAt(now, 20), phase: 'day' })
    await tick(500)
    expect(out!.status).toBe('ahead')
    expect(out!.gapM).toBeGreaterThan(12)
    expect(out!.say?.key).toBe('ghost.overtake')
    await tick(10_000)
    expect(out!.say).toBeUndefined()
    // Back level, then ahead again: no second cheer.
    await render({ quest: heroAt(now, 0), phase: 'day' })
    await tick(500)
    expect(out!.status).toBe('on')
    await render({ quest: heroAt(now, 30), phase: 'day' })
    await tick(500)
    expect(out!.status).toBe('ahead')
    expect(out!.say).toBeUndefined()
  })

  it('waits for a showing line to end, then cheers', async () => {
    await render({ quest: sim(), phase: 'day' })
    await tick(WARMUP_MS + 1000)
    await render({ quest: heroAt(now, 0), phase: 'dusk' })
    expect(out!.say?.key).toBe('ghost.boo')
    await render({ quest: heroAt(now, 25), phase: 'dusk' })
    await tick(500)
    expect(out!.status).toBe('ahead')
    expect(out!.say?.key).not.toBe('ghost.overtake')
    await tick(6000)
    expect(out!.say?.key).toBe('ghost.overtake')
  })

  it('keeps the overtake cheer for its full time when a gem line arrives 0.5 s later (G10.4)', async () => {
    await render({ quest: sim(), phase: 'day' })
    await tick(WARMUP_MS + 1000)
    await render({ quest: heroAt(now, 25), phase: 'day' })
    await tick(500)
    expect(out!.say?.key).toBe('ghost.overtake')
    await tick(500)
    await render({ quest: heroAt(now, 25), phase: 'day', pickup: { n: 1, point: points[3]!, index: 1, total: 4 } })
    expect(out!.say?.key).toBe('ghost.overtake')
    await tick(2000)
    expect(out!.say?.key).toBe('ghost.overtake')
    await tick(800)
    expect(out!.say?.key).toMatch(/^ghost\.cp\./)
    await tick(3500)
    expect(out!.say).toBeUndefined()
  })

  it('lets the night scare cut a showing line at once', async () => {
    await render({ quest: sim(), phase: 'day' })
    await tick(WARMUP_MS + 1000)
    await render({ quest: heroAt(now, 25), phase: 'day' })
    await tick(500)
    expect(out!.say?.key).toBe('ghost.overtake')
    await render({ quest: heroAt(now, 25), phase: 'dusk' })
    expect(out!.say?.key).toBe('ghost.boo')
  })

  it('keeps commenting on gems while Wisp is behind the hero', async () => {
    await render({ quest: sim(), phase: 'day' })
    await tick(WARMUP_MS + 1000)
    await render({ quest: heroAt(now, 40), phase: 'day' })
    await tick(10_000)
    expect(out!.status).toBe('ahead')
    await render({ quest: heroAt(now, 40), phase: 'day', pickup: { n: 1, point: points[3]!, index: 1, total: 4 } })
    // A line already showing (the overtake cheer) is not cut: the gem comment follows it (G10.4).
    if (out!.say?.key === 'ghost.overtake') await tick(3300)
    expect(out!.say?.key).toMatch(/^ghost\.cp\./)
  })
})

describe('useGhost: the gap matches the picture', () => {
  it('measures the gap from the hero the map shows when it has one, else from the quest progress', async () => {
    // The quest progress trails (smoothed fixes); the map shows the hero level with Wisp.
    const probe: { current: (() => number | undefined) | undefined } = { current: undefined }
    await render({ quest: sim(), phase: 'day', heroProbe: probe })
    await tick(WARMUP_MS + 5000)
    const wisp = 6 + (5 / 3.6) * (now / 1000)
    probe.current = () => 6 + (5 / 3.6) * (now / 1000)
    await render({ quest: { ...sim(), alongM: wisp - 15 }, phase: 'day', heroProbe: probe })
    await tick(500)
    expect(out!.status).toBe('on')
    probe.current = () => undefined
    await tick(500)
    expect(out!.status).toBe('behind')
  })
})

describe('useGhost: sights', () => {
  const near = destination(destination(origin, 90, 300), 0, 20)
  const far = destination(destination(origin, 90, 700), 0, 30)
  const marks = sightsAlongRoute(
    [
      { kind: 'townHall', lat: near.lat, lon: near.lon },
      { kind: 'university', lat: far.lat, lon: far.lon, name: 'Facultat de Dret' },
    ],
    points,
  )
  // Wisp runs at ×60 here, far ahead of the hero, so no overtake cheer mixes with the sight lines.
  const at = (alongM: number, simulated = true): QuestState => ({ ...sim(), sim: { timeScale: 60, noiseM: 0 }, alongM, simulated, player: destination(origin, 90, alongM) })

  it('says one short line when the hero comes close, and only once per place', async () => {
    await render({ quest: at(0), phase: 'day', sights: marks })
    expect(out!.say).toBeUndefined()
    await render({ quest: at(150), phase: 'day', sights: marks })
    expect(out!.say).toBeUndefined()
    await render({ quest: at(300), phase: 'day', sights: marks })
    expect(out!.say?.key).toBe('ghost.sight.townHall')
    await tick(10_000)
    expect(out!.say).toBeUndefined()
    // Walking on the spot or back again repeats nothing, even after the gap between two sight lines.
    await tick(30_000)
    await render({ quest: at(305), phase: 'day', sights: marks })
    await render({ quest: at(300), phase: 'day', sights: marks })
    expect(out!.say).toBeUndefined()
  })

  it('names a faculty, waits out the gap and does not talk over another line', async () => {
    await render({ quest: at(300), phase: 'day', sights: marks })
    expect(out!.say?.key).toBe('ghost.sight.townHall')
    await tick(10_000)
    // Too soon after the last sight line: nothing yet.
    await render({ quest: at(700), phase: 'day', sights: marks })
    expect(out!.say).toBeUndefined()
    await tick(11_000)
    await render({ quest: at(701), phase: 'day', sights: marks })
    expect(out!.say).toMatchObject({ key: 'ghost.sightNamed.university', name: 'Facultat de Dret' })
  })

  it('leaves a showing line alone', async () => {
    const q = at(10)
    await render({ quest: q, phase: 'day', sights: marks })
    await render({ quest: q, phase: 'dusk', sights: marks })
    expect(out!.say?.key).toBe('ghost.boo')
    await render({ quest: at(300), phase: 'dusk', sights: marks })
    expect(out!.say?.key).toBe('ghost.boo')
  })
})

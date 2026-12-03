import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { destination } from '../geo/geo.ts'
import { I18nProvider } from '../i18n/index.ts'
import { createQuest } from '../quest/quest.ts'
import type { QuestRoute } from '../quest/types.ts'
import type { QuestState } from '../quest/quest.ts'
import { placeCheckpoints } from '../routing/checkpoints.ts'
import { resetForceDayPref, setForceDayOn } from '../render/forceDay.ts'
import { QuestScreen } from './QuestScreen.tsx'

vi.mock('./MapView.tsx', () => ({ MapView: () => null }))

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean
}

const origin = { lat: 39.4935, lon: -0.392 }
const points = Array.from({ length: 11 }, (_, i) => destination(origin, 90, i * 100))
const route: QuestRoute = { mode: 'oneway', points, distanceM: 1000, steps: 1333, targetSteps: 1333, checkpoints: placeCheckpoints(points, 4) }

let host: HTMLDivElement
let root: Root
beforeEach(() => {
  vi.useFakeTimers()
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  localStorage.clear()
  resetForceDayPref()
  localStorage.setItem('stepquest.locale', 'en')
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
})
afterEach(async () => {
  await act(async () => root.unmount())
  host.remove()
  vi.useRealTimers()
  resetForceDayPref()
})

const make = (simulated: boolean): QuestState => ({
  ...createQuest(route, { strideM: 0.75, area: { kind: 'demo' }, simulated, now: 1_000, id: 'q1', sim: simulated ? { timeScale: 1, noiseM: 0 } : undefined }),
  alongM: 250,
})

async function show(quest: QuestState, extra: { demo?: boolean; onSimSpeed?: (x: number) => void } = {}) {
  await act(async () =>
    root.render(
      <I18nProvider>
        <QuestScreen map={{} as never} quest={quest} pickup={undefined} error={undefined} wakeActive={false} resumed={false} walker={{} as never} onEnd={() => {}} onUseSim={() => {}} {...extra} />
      </I18nProvider>,
    ),
  )
}
const control = () => host.querySelector('[data-testid="hud-sim-speed"]')
const unfold = () => act(async () => host.querySelector<HTMLButtonElement>('[data-testid="hud-fold"]')!.click())

describe('simulation speed control (FD5)', () => {
  it('folded simulated quest: no control and no ×4 or ×10', async () => {
    await show(make(true), { onSimSpeed: () => {} })
    expect(control()).toBeNull()
    expect(host.textContent).not.toContain('×4')
    expect(host.textContent).not.toContain('×10')
  })

  it('expanded simulated quest: choosing ×10 calls back; folding hides it again', async () => {
    const chosen: number[] = []
    await show(make(true), { onSimSpeed: (x) => chosen.push(x) })
    await unfold()
    expect(control()).not.toBeNull()
    const labels = [...control()!.querySelectorAll('button')].map((b) => b.textContent)
    expect(labels).toEqual(['×1', '×4', '×10'])
    await act(async () => control()!.querySelectorAll('button')[2]!.click())
    expect(chosen).toEqual([10])
    await unfold()
    expect(control()).toBeNull()
  })

  it('shows in the expanded panel with force-day on, and the status row stays hidden', async () => {
    setForceDayOn(true)
    await show(make(true), { onSimSpeed: () => {} })
    await unfold()
    expect(control()).not.toBeNull()
    expect(host.querySelector('[data-testid="hud-gps"]')).toBeNull()
  })

  it('real-GPS quest: no control even expanded', async () => {
    await show(make(false), { onSimSpeed: () => {} })
    await unfold()
    expect(control()).toBeNull()
  })

  it('demo run: no control even expanded', async () => {
    await show(make(true), { demo: true, onSimSpeed: () => {} })
    await unfold()
    expect(control()).toBeNull()
  })
})

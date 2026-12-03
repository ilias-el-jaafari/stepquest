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

const base = (): QuestState =>
  createQuest(route, { strideM: 0.75, area: { kind: 'demo' }, simulated: true, now: 1_000 })

async function show(wakeActive: boolean) {
  await act(async () =>
    root.render(
      <I18nProvider>
        <QuestScreen
          map={{} as never}
          quest={base()}
          pickup={undefined}
          error={undefined}
          wakeActive={wakeActive}
          resumed={false}
          walker={{} as never}
          onEnd={() => {}}
          onUseSim={() => {}}
        />
      </I18nProvider>,
    ),
  )
}
const hud = () => host.querySelector('[data-testid="hud-gps"]')

describe('force daytime hides the status line (FD4)', () => {
  it('toggle on: no hud-gps node, with or without the wake lock', async () => {
    setForceDayOn(true)
    await show(true)
    expect(hud()).toBeNull()
    expect(host.textContent).not.toContain('Simulation')
    expect(host.textContent).not.toContain('screen kept on')
    await show(false)
    expect(hud()).toBeNull()
  })

  it('toggle off: the simulation badge and the wake-lock note show', async () => {
    await show(true)
    expect(hud()?.textContent).toContain('Simulation ×1')
    expect(hud()?.textContent).toContain('screen kept on')
  })

  it('turning the toggle on while open removes the row', async () => {
    await show(false)
    expect(hud()).not.toBeNull()
    await act(async () => setForceDayOn(true))
    expect(hud()).toBeNull()
  })
})

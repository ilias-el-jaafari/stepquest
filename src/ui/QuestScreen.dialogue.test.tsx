import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { destination } from '../geo/geo.ts'
import { I18nProvider } from '../i18n/index.ts'
import { createQuest } from '../quest/quest.ts'
import type { QuestRoute } from '../quest/types.ts'
import type { QuestState } from '../quest/quest.ts'
import { placeCheckpoints } from '../routing/checkpoints.ts'
import { DEMO_NEXT_LINE_MS } from '../demo/script.ts'
import { QuestScreen } from './QuestScreen.tsx'
import type { Pickup } from './useQuestRunner.ts'

vi.mock('./MapView.tsx', () => ({ MapView: () => null }))

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean
}

const origin = { lat: 39.4935, lon: -0.392 }
const points = Array.from({ length: 11 }, (_, i) => destination(origin, 90, i * 100))
const route: QuestRoute = { mode: 'oneway', points, distanceM: 1000, steps: 1333, targetSteps: 1333, checkpoints: placeCheckpoints(points, 4) }
const total = route.checkpoints.length
const intro = 'Your quest begins!'

let host: HTMLDivElement
let root: Root
beforeEach(() => {
  vi.useFakeTimers()
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  localStorage.clear()
  localStorage.setItem('stepquest.locale', 'en')
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
})
afterEach(async () => {
  await act(async () => root.unmount())
  host.remove()
  vi.useRealTimers()
})

const base = (): QuestState =>
  createQuest(route, { strideM: 0.75, area: { kind: 'demo' }, simulated: true, now: 1_000 })

async function show(collected: number, pickup: Pickup | undefined, demo: boolean) {
  const quest = { ...base(), collected }
  await act(async () =>
    root.render(
      <I18nProvider>
        <QuestScreen
          map={{} as never}
          quest={quest}
          pickup={pickup}
          error={undefined}
          wakeActive={false}
          resumed={false}
          walker={{} as never}
          onEnd={() => {}}
          onUseSim={() => {}}
          demo={demo}
        />
      </I18nProvider>,
    ),
  )
}
const gem = (n: number): Pickup => ({ n, point: points[n]!, index: n, total })
const dialogText = () => host.querySelector('.dialog')?.getAttribute('aria-label') ?? ''
// React applies state inside act() only when it exits, so the typewriter needs many small steps.
const wait = async (ms: number) => {
  for (let t = 0; t < ms; t += 50) await act(async () => void (await vi.advanceTimersByTimeAsync(50)))
}

describe('welcome dialogue shows once per quest (demo requirement D10)', () => {
  it('demo: intro, gem 1, gem 2 ... never shows the intro again', async () => {
    const seen: string[] = []
    const sample = () => seen.push(dialogText())
    await show(0, undefined, true)
    sample()
    expect(dialogText()).toContain(intro)
    await wait(DEMO_NEXT_LINE_MS + 1500) // still inside the intro when the first gem arrives
    for (let n = 1; n < total; n++) {
      await show(n, gem(n), true)
      sample()
      expect(dialogText()).toContain(`${n} of ${total}`)
      for (let s = 0; s < 10; s++) {
        await wait(1000)
        sample()
      }
      expect(host.querySelector('.dialog')).toBeNull() // the box closed, no intro
    }
    expect(seen.filter((x) => x.includes(intro))).toHaveLength(1)
  })

  it('normal quest: a gem reached while the intro is open ends the intro', async () => {
    await show(0, undefined, false)
    expect(dialogText()).toContain(intro)
    await show(1, gem(1), false)
    expect(dialogText()).toContain(`1 of ${total}`)
    await wait(6000) // pickup closes by its timer
    expect(host.querySelector('.dialog')).toBeNull()
    await wait(6000)
    expect(host.querySelector('.dialog')).toBeNull()
  })
})

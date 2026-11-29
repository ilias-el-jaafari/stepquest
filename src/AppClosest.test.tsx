import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import App from './App.tsx'
import { AudioEngine, setAudioEngineForTests } from './audio/engine.ts'
import { loadAudioSettings } from './audio/settings.ts'
import { en } from './i18n/en.ts'
import { I18nProvider } from './i18n/index.ts'
import { loadQuest } from './quest/storage.ts'

/**
 * Routing requirement 16 and quest requirement 6k (task K1). The bundled map has no loop that is longer than a short goal,
 * but an A → B walk with a goal below the direct path is the same situation: no route fits the window, the closest one is
 * the answer. It used to be the red "Casi: te enseño N pasos" with no way to start, and pressing "Plan quest" again changed
 * nothing (same seed, same answer).
 */

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean
}

let host: HTMLDivElement
let root: Root

beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  localStorage.clear()
  localStorage.setItem('stepquest.locale', 'en')
  localStorage.setItem('stepquest.onboarded', '1')
  setAudioEngineForTests(new AudioEngine(loadAudioSettings()))
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
})

afterEach(async () => {
  await act(async () => root.unmount())
  host.remove()
})

async function waitFor(check: () => boolean, ms = 10_000) {
  const start = Date.now()
  while (!check()) {
    if (Date.now() - start > ms) throw new Error('timed out')
    await act(async () => new Promise((r) => setTimeout(r, 50)))
  }
}

const button = (text: string | RegExp) => [...host.querySelectorAll('button')].find((b) => (typeof text === 'string' ? b.textContent?.includes(text) : text.test(b.textContent ?? '')))
const testid = (id: string) => host.querySelector(`[data-testid="${id}"]`)

async function typeSteps(value: string) {
  const input = host.querySelector('input[name="steps"]') as HTMLInputElement
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, value)
    input.dispatchEvent(new Event('input', { bubbles: true }))
  })
  await act(async () => input.blur())
}

describe('a goal no route fits still plans (task K1)', () => {
  it('A → B with a goal below the direct way: the closest route is planned, "Plan quest" again keeps it, and "Start quest" starts it', async () => {
    await act(async () => root.render(<I18nProvider><App /></I18nProvider>))
    await waitFor(() => !!button('Plan quest') && !button('Plan quest')!.disabled)
    await act(async () => button('A → B')!.click())
    await typeSteps('1000')
    await act(async () => button('Plan quest')!.click())
    await waitFor(() => !!testid('plan-closest'))
    // Friendly note, no red error, a route on the quest log, and the start button.
    expect(testid('plan-note')).toBeNull()
    expect(testid('planner')!.querySelector('[data-testid="plan-error"], [data-testid="plan-note"], [data-testid="feasibility"].bad')).toBeNull()
    expect(testid('plan-closest')?.textContent).toMatch(/^[\d,]+ steps: the shortest way to the finish\. A bonus walk!/)
    const steps = Number(testid('steps')!.textContent!.split(' ')[0]!.replace(/[^\d]/g, ''))
    expect(steps).toBeGreaterThan(1400)
    expect(button('Start quest')).toBeDefined()

    // The press that used to do nothing: the plan runs again and the screen still has the route and the start button.
    const flashed = testid('plan-closest')
    await act(async () => button(/^Plan quest$/)!.click())
    await waitFor(() => testid('plan-closest') !== null && testid('plan-closest') !== flashed)
    expect(button('Start quest')).toBeDefined()

    // Start it: the quest plays against the route's real steps.
    await act(async () => button('Start quest')!.click())
    await waitFor(() => !!testid('hud'))
    const saved = loadQuest(Date.now() + 3_600_000)
    expect(saved?.route.targetSteps).toBe(saved?.route.steps)
    expect(saved?.route.steps).toBe(steps)
    expect(saved?.route.checkpoints.length).toBe(Math.max(1, Math.round(steps / 1000)))
    expect(testid('collected')?.textContent).toBe(`0/${saved!.route.checkpoints.length}`)
  })

  it('the old error copy is gone', () => {
    expect(Object.keys(en)).not.toContain('error.noMatch')
  })
})

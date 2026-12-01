import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import App from './App.tsx'
import { AudioEngine, setAudioEngineForTests } from './audio/engine.ts'
import { loadAudioSettings } from './audio/settings.ts'
import { I18nProvider } from './i18n/index.ts'
import { DEMO_AREA } from './osm/demoArea.ts'

/**
 * Routing requirement 15.9 (task K1.7). "Use N steps" on the closest-route note must set the goal, keep the finish (chosen
 * through the search or already on the map), plan again, and leave the start button on screen. It used to clear the plan and
 * stop there: the finish was kept in state but the screen showed no route and no way to start.
 */

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean
}

let host: HTMLDivElement
let root: Root

const photon = {
  features: [{ geometry: { coordinates: [DEMO_AREA.defaultEnd.lon, DEMO_AREA.defaultEnd.lat] }, properties: { name: 'Plaza Test', city: 'València' } }],
}

beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  localStorage.clear()
  setAudioEngineForTests(new AudioEngine(loadAudioSettings()))
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
})

afterEach(async () => {
  await act(async () => root.unmount())
  host.remove()
  vi.unstubAllGlobals()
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
const setValue = (input: HTMLInputElement, value: string) => {
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, value)
  input.dispatchEvent(new Event('input', { bubbles: true }))
}
const stepsInput = () => host.querySelector('input[name="steps"]') as HTMLInputElement
const destInput = () => host.querySelector('input[role="combobox"]') as HTMLInputElement

async function typeSteps(value: string) {
  await act(async () => setValue(stepsInput(), value))
  await act(async () => stepsInput().blur())
}

async function start(locale: 'en' | 'es') {
  localStorage.setItem('stepquest.locale', locale)
  localStorage.setItem('stepquest.onboarded', '1')
  const gen = locale === 'en' ? 'Plan quest' : /Planear/
  await act(async () => root.render(<I18nProvider><App /></I18nProvider>))
  await waitFor(() => !!button(gen) && !button(gen)!.disabled)
  await act(async () => button('A → B')!.click())
  await typeSteps('1000')
}

const stepsButton = (locale: 'en' | 'es') => button(locale === 'en' ? /^Use [\d,.]+ steps$/ : /^Usar [\d,.]+ pasos$/)
const startButton = (locale: 'en' | 'es') => button(locale === 'en' ? 'Start quest' : /Empezar|Iniciar/)

async function pressUse(locale: 'en' | 'es') {
  await waitFor(() => !!testid('plan-closest') && !!stepsButton(locale))
  const n = Number(stepsButton(locale)!.textContent!.replace(/[^\d]/g, ''))
  await act(async () => stepsButton(locale)!.click())
  await waitFor(() => !!startButton(locale) && !testid('plan-closest'))
  expect(stepsInput().value).toBe(String(n))
  expect(testid('plan-closest')).toBeNull()
  expect(testid('route-line')).not.toBeNull()
  return n
}

describe('"Use N steps" keeps the finish and plans again (task K1.7)', () => {
  for (const locale of ['en', 'es'] as const) {
    it(`finish chosen through the search (${locale})`, async () => {
      vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify(photon), { status: 200 })))
      await start(locale)
      await act(async () => setValue(destInput(), 'Plaza Test'))
      await waitFor(() => !!host.querySelector('[role="option"]'))
      await act(async () => (host.querySelector('[role="option"]') as HTMLElement).dispatchEvent(new MouseEvent('mousedown', { bubbles: true })))
      await act(async () => (host.querySelector('[role="option"]') as HTMLElement).click())
      await waitFor(() => !!testid('plan-closest'))
      const label = destInput().value
      expect(label).toContain('Plaza Test')
      await pressUse(locale)
      expect(destInput().value).toBe(label)
    })

    it(`finish already on the map (${locale})`, async () => {
      await start(locale)
      await act(async () => button(locale === 'en' ? 'Plan quest' : /Planear/)!.click())
      await waitFor(() => !!testid('plan-closest'))
      await pressUse(locale)
    })
  }
})

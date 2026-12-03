import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { I18nProvider } from '../i18n/index.ts'
import { FORCE_DAY_STORAGE_KEY, forceDayOn, resetForceDayPref } from '../render/forceDay.ts'
import { BagContent } from './BagSheet.tsx'

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean
}

let host: HTMLDivElement
let root: Root
beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  localStorage.clear()
  resetForceDayPref()
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
})
afterEach(async () => {
  await act(async () => root.unmount())
  host.remove()
  localStorage.clear()
  resetForceDayPref()
})

const noop = () => {}
async function renderBag() {
  await act(async () =>
    root.render(
      <I18nProvider>
        <BagContent
          result={undefined} safePlan={undefined} usingNormal={false} sim={{ simulate: false, speed: 1, noise: false }} mode="loop"
          start={{ lat: 39.49, lon: -0.39 }} end={undefined} isDemo={false} locate={{ state: 'idle' }} avoid={[]} streets={[]} picking={false} pickNote={undefined}
          onUseSteps={noop} onUseNormal={noop} onSim={noop} onLocate={noop} onResetPoints={noop} onAvoid={noop} onUnavoid={noop} onPick={noop}
        />
      </I18nProvider>,
    ),
  )
  return host.querySelector<HTMLInputElement>('[data-testid="force-day-toggle"]')!
}

describe('Bag: force daytime toggle', () => {
  it('shows the English label in its own box, off at first, and toggles with storage', async () => {
    localStorage.setItem('stepquest.locale', 'en')
    const toggle = await renderBag()
    expect(toggle.closest('label')!.textContent).toBe('Force daytime (recording)')
    expect(toggle.closest('.box')!.querySelector('.hint')!.textContent).toMatch(/noon/)
    expect(toggle.closest('.box')!.querySelector('input[type=checkbox]:not([data-testid])')).toBeNull()
    expect(toggle.checked).toBe(false)
    await act(async () => toggle.click())
    expect(toggle.checked).toBe(true)
    expect(forceDayOn()).toBe(true)
    expect(localStorage.getItem(FORCE_DAY_STORAGE_KEY)).toBe('1')
    await act(async () => toggle.click())
    expect(toggle.checked).toBe(false)
    expect(localStorage.getItem(FORCE_DAY_STORAGE_KEY)).toBe('0')
  })

  it('shows the Spanish label', async () => {
    localStorage.setItem('stepquest.locale', 'es')
    const toggle = await renderBag()
    expect(toggle.closest('label')!.textContent).toBe('Forzar día (grabación)')
    expect(toggle.closest('.box')!.querySelector('.hint')!.textContent).toMatch(/mediodía/)
  })

  it('starts on when it was saved on', async () => {
    localStorage.setItem('stepquest.locale', 'en')
    localStorage.setItem(FORCE_DAY_STORAGE_KEY, '1')
    const toggle = await renderBag()
    expect(toggle.checked).toBe(true)
  })
})

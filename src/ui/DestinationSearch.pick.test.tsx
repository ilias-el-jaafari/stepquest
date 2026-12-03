import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { DestinationSearch } from '../geocode/search.ts'
import { en } from '../i18n/en.ts'
import { es } from '../i18n/es.ts'
import { I18nProvider } from '../i18n/index.ts'
import { DestinationField } from './DestinationSearch.tsx'

/** Routing requirement 18.1 and 18.8: the button next to the search field and the hint. */

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean
}

let host: HTMLDivElement
let root: Root
beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  localStorage.clear()
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
})
afterEach(async () => {
  await act(async () => root.unmount())
  host.remove()
})

async function show(locale: 'en' | 'es', finish: { lat: number; lon: number } | undefined, onPickMap = vi.fn()) {
  await act(async () => root.unmount())
  root = createRoot(host)
  localStorage.setItem('stepquest.locale', locale)
  const search = new DestinationSearch({ fetch: vi.fn() as never, bias: () => ({ lat: 39.47, lon: -0.38 }), lang: () => 'en', online: () => true, maxRangeM: 10_000 })
  await act(async () => root.render(<I18nProvider><DestinationField search={search} finish={finish} onChoose={vi.fn()} onPickMap={onPickMap} /></I18nProvider>))
  return onPickMap
}
const hint = () => host.querySelector('[data-testid="dest-hint-pick"]')?.textContent

describe('destination field: pick on map', () => {
  it('shows the one-line hint while no finish is set, in both languages, and hides it once there is one', async () => {
    await show('en', undefined)
    expect(hint()).toBe('Search a place or pick it on the map')
    await show('es', undefined)
    expect(hint()).toBe('Busca un lugar o elígelo en el mapa')
    await show('en', { lat: 39.47, lon: -0.38 })
    expect(hint()).toBeUndefined()
  })

  it.each([['en', en], ['es', es]] as const)('the button in %s has a visible label, an accessible name and calls back', async (locale, t) => {
    const onPickMap = await show(locale, undefined)
    const b = host.querySelector<HTMLButtonElement>('[data-testid="dest-pick"]')!
    expect(b.textContent).toBe(t['dest.pick'])
    expect(b.getAttribute('aria-label')).toBe(t['dest.pickAria'])
    expect(b.querySelector('svg')).not.toBeNull()
    expect(b.closest('.input-row')?.querySelector('input')).not.toBeNull()
    await act(async () => b.click())
    expect(onPickMap).toHaveBeenCalledTimes(1)
  })
})

import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { en } from '../i18n/en.ts'
import { es } from '../i18n/es.ts'
import { I18nProvider } from '../i18n/index.ts'
import css from '../index.css?raw'
import { DestPick } from './DestPick.tsx'

/** Routing requirement 18.1, 18.2, 18.4 and 18.11: the banner and the pin bar. */

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean
}

let host: HTMLDivElement
let root: Root
const p = { lat: 39.47, lon: -0.38 }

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

async function show(locale: 'en' | 'es', props: Partial<Parameters<typeof DestPick>[0]> = {}) {
  const onConfirm = vi.fn()
  const onCancel = vi.fn()
  await act(async () => root.unmount())
  root = createRoot(host)
  localStorage.setItem('stepquest.locale', locale)
  await act(async () => root.render(<I18nProvider><DestPick picking={false} pin={undefined} onConfirm={onConfirm} onCancel={onCancel} {...props} /></I18nProvider>))
  return { onConfirm, onCancel }
}
const q = (id: string) => host.querySelector<HTMLElement>(`[data-testid="${id}"]`)
const key = (k: string, target: EventTarget = document.body) => act(async () => void target.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true })))

describe('destination banner', () => {
  it.each([['en', en], ['es', es]] as const)('says where to tap in %s, with a Cancel button that cancels', async (locale, t) => {
    const { onCancel } = await show(locale, { picking: true })
    expect(q('dest-banner')?.textContent).toContain(t['dest.pickBanner'])
    expect(q('dest-bar')).toBeNull()
    await act(async () => q('dest-pick-cancel')!.click())
    expect(q('dest-pick-cancel')!.textContent).toBe(t['dest.pickCancel'])
    expect(onCancel).toHaveBeenCalledTimes(1)
  })

  it('has the exact words the field test asked for', () => {
    expect(en['dest.pickBanner']).toBe('Tap the map to choose where you are going')
    expect(es['dest.pickBanner']).toBe('Toca el mapa para elegir a dónde vas')
    expect(en['dest.pick']).toBe('Pick on map')
    expect(es['dest.pick']).toBe('Elegir en el mapa')
    expect(en['dest.go']).toBe('Go here')
    expect(es['dest.go']).toBe('Ir aquí')
    expect(en['dest.hintPick']).toBe('Search a place or pick it on the map')
    expect(es['dest.hintPick']).toBe('Busca un lugar o elígelo en el mapa')
  })

  it('shows nothing when nothing is being picked', async () => {
    await show('en')
    expect(host.innerHTML).toBe('')
  })
})

describe('pin bar', () => {
  it.each([['en', en], ['es', es]] as const)('names the street and the distance, with named buttons in %s', async (locale, t) => {
    const { onConfirm, onCancel } = await show(locale, { pin: { p, street: { name: 'Calle Mayor' } }, pinM: 1_234 })
    expect(q('dest-bar-text')?.textContent).toContain('Calle Mayor')
    expect(q('dest-bar-text')?.textContent).toContain(locale === 'en' ? '1.2 km' : '1,2 km')
    expect(q('dest-bar')?.getAttribute('role')).toBe('group')
    expect(q('dest-bar')?.getAttribute('aria-label')).toBe(t['dest.pinBar'])
    expect(q('dest-go')?.textContent).toBe(t['dest.go'])
    expect(q('dest-go')?.getAttribute('aria-label')).toBe(t['dest.goAria'])
    expect(q('dest-pin-cancel')?.textContent).toBe(t['dest.pinCancel'])
    expect(q('dest-pin-cancel')?.getAttribute('aria-label')).toBe(t['dest.pinCancelAria'])
    await act(async () => q('dest-go')!.click())
    expect(onConfirm).toHaveBeenCalledTimes(1)
    await act(async () => q('dest-pin-cancel')!.click())
    expect(onCancel).toHaveBeenCalledTimes(1)
  })

  it('a street without a name is called a street', async () => {
    await show('en', { pin: { p, street: {} } })
    expect(q('dest-bar-text')?.textContent).toBe(en['map.finishStreet'])
  })

  it('no walkable street: says so and "Go here" is disabled and does nothing', async () => {
    const { onConfirm } = await show('en', { pin: { p, street: { none: true } } })
    expect(q('dest-bar-text')?.textContent).toBe(en['map.finishNone'])
    expect((q('dest-go') as HTMLButtonElement).disabled).toBe(true)
    await act(async () => q('dest-go')!.click())
    await key('Enter')
    expect(onConfirm).not.toHaveBeenCalled()
  })

  it('Escape cancels and Enter confirms, in pick mode with a pin and with a pin alone', async () => {
    const a = await show('en', { picking: true, pin: { p } })
    await key('Enter')
    expect(a.onConfirm).toHaveBeenCalledTimes(1)
    await key('Escape')
    expect(a.onCancel).toHaveBeenCalledTimes(1)
    const b = await show('en', { pin: { p } })
    await key('Enter')
    await key('Escape')
    expect(b.onConfirm).toHaveBeenCalledTimes(1)
    expect(b.onCancel).toHaveBeenCalledTimes(1)
  })

  it('Escape cancels the bare banner; Enter does nothing without a pin', async () => {
    const { onConfirm, onCancel } = await show('en', { picking: true })
    await key('Enter')
    expect(onConfirm).not.toHaveBeenCalled()
    await key('Escape')
    expect(onCancel).toHaveBeenCalledTimes(1)
  })

  it('Enter on a focused button keeps that button’s own action, and a handled key is left alone', async () => {
    const { onConfirm, onCancel } = await show('en', { pin: { p } })
    await key('Enter', q('dest-pin-cancel')!)
    expect(onConfirm).not.toHaveBeenCalled()
    const e = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })
    e.preventDefault()
    await act(async () => void document.body.dispatchEvent(e))
    expect(onCancel).not.toHaveBeenCalled()
  })

  it('listens to the keys only while something is being picked', async () => {
    const { onConfirm, onCancel } = await show('en')
    await key('Enter')
    await key('Escape')
    expect(onConfirm).not.toHaveBeenCalled()
    expect(onCancel).not.toHaveBeenCalled()
  })

  it('every button is at least 44 px high by style rule, and the map surface has no selection or callout', () => {
    expect(css).toMatch(/\.dest-touch\s*\{[^}]*min-height:\s*44px/)
    expect(css).toMatch(/\.dest-pick\s*\{[^}]*min-height:\s*44px/)
    expect(css).toMatch(/\.map-canvas\s*\{[^}]*-webkit-touch-callout:\s*none/)
  })
})

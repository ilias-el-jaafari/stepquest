import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { es } from '../i18n/es.ts'
import { I18nProvider } from '../i18n/index.ts'
import { GhostHud } from './GhostHud.tsx'
import type { GhostSay } from './useGhost.ts'

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean
}

let host: HTMLDivElement
let root: Root
beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
})
afterEach(async () => {
  await act(async () => root.unmount())
  host.remove()
  localStorage.clear()
})

async function show(props: Parameters<typeof GhostHud>[0], locale: 'en' | 'es' = 'en') {
  localStorage.setItem('stepquest.locale', locale)
  await act(async () =>
    root.render(
      <I18nProvider key={locale}>
        <GhostHud {...props} />
      </I18nProvider>,
    ),
  )
}
const live = () => host.querySelector('[data-testid="ghost-live"]')!
const say = (key: GhostSay['key'], pose: GhostSay['pose'] = 'float'): GhostSay => ({ key, pose, ms: 1000, id: 1 })

describe('GhostHud', () => {
  it('announces the pace status politely, with the gap, in both languages (task 94)', async () => {
    const chip = () => host.querySelector('.ghost-text')!.textContent
    await show({ say: undefined, status: 'behind', gapM: -25 })
    expect(live().getAttribute('aria-live')).toBe('polite')
    expect(chip()).toBe('Wisp is 25 m ahead')
    expect(live().textContent).toBe('Wisp is 25 m ahead')
    await show({ say: undefined, status: 'ahead', gapM: 31 }, 'es')
    expect(chip()).toBe('Vas por delante del fantasma · +31 m ¡Buen ritmo!')
    await show({ say: undefined, status: 'ahead', gapM: 31 })
    expect(chip()).toBe('Ahead of the ghost · +31 m Nice pace!')
    await show({ say: undefined, status: 'on', gapM: 3 }, 'es')
    expect(chip()).toBe('Al ritmo del fantasma')
    await show({ say: undefined, status: 'on', gapM: -3 })
    expect(chip()).toBe('Keeping pace with the ghost')
  })

  it('keeps the live region on the status words: a new gap alone is not announced again', async () => {
    await show({ say: undefined, status: 'ahead', gapM: 14 })
    expect(live().textContent).toBe('Ahead of the ghost · +14 m Nice pace!')
    await show({ say: undefined, status: 'ahead', gapM: 19 })
    expect(host.querySelector('.ghost-text')!.textContent).toBe('Ahead of the ghost · +19 m Nice pace!')
    expect(live().textContent).toBe('Ahead of the ghost · +14 m Nice pace!')
    await show({ say: undefined, status: 'on', gapM: 2 })
    expect(live().textContent).toBe('Keeping pace with the ghost')
  })

  it('is quiet in the warm-up but keeps the live region', async () => {
    await show({ say: undefined, status: 'warmup' })
    expect(live().textContent).toBe('')
    expect(host.querySelector('.ghost-hud')!.className).toContain('quiet')
  })

  it('lets a line the ghost says win, and pops on a boo', async () => {
    await show({ say: say('ghost.boo', 'boo'), status: 'behind' }, 'es')
    expect(live().textContent).toBe(es['ghost.boo'])
    expect(host.querySelector('.ghost-face')!.className).toContain('pop')
    await show({ say: say('ghost.lit'), status: 'on' }, 'es')
    expect(live().textContent).toBe('Por aquí hay farolas.')
    expect(host.querySelector('.ghost-face')!.className).not.toContain('pop')
  })
})

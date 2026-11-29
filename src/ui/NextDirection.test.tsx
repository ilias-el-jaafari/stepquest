import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { describe, expect, it } from 'vitest'
import { en } from '../i18n/en.ts'
import { es } from '../i18n/es.ts'
import { NextDirection } from './NextDirection.tsx'
import css from '../index.css?raw'
import screen from './QuestScreen.tsx?raw'

/** Quest requirement 6l (task K1.h): "noreste" was shown as "nores…" in the walk HUD. */

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean
}

const POINTS = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'] as const

describe('the next direction in the HUD', () => {
  it.each([['en', en], ['es', es]] as const)('renders all 8 directions in full (%s)', async (_l, table) => {
    globalThis.IS_REACT_ACT_ENVIRONMENT = true
    for (const [i, p] of POINTS.entries()) {
      const label = table[`dir.${p}`]
      const host = document.createElement('div')
      const root = createRoot(host)
      await act(async () => root.render(<NextDirection bearing={i * 45} label={label} />))
      expect(host.querySelector('[data-testid="next-dir"]')?.textContent).toContain(label)
      expect(host.textContent).not.toContain('…')
      await act(async () => root.unmount())
    }
  })

  it('has no ellipsis or no-wrap style: the line wraps instead of being cut', () => {
    const rules = [...css.matchAll(/(^|\})\s*([^{}]*\.hud-dir[^{}]*)\{([^}]*)\}/g)].map((m) => m[3]!)
    expect(rules.length).toBeGreaterThan(0)
    for (const body of rules) {
      expect(body).not.toMatch(/text-overflow|white-space:\s*nowrap|overflow:\s*hidden/)
    }
  })

  it('the direction is not inside the nowrap, ellipsis distance line', () => {
    expect(screen).toMatch(/<NextDirection /)
    expect(screen).not.toMatch(/^\s*\{nextDir\.label\}/m)
  })
})

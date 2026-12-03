import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { en } from '../i18n/en.ts'
import { es } from '../i18n/es.ts'
import { I18nProvider } from '../i18n/index.ts'
import { placeCheckpoints } from '../routing/checkpoints.ts'
import type { InfeasibleReason, PlanResult, Route } from '../routing/planner.ts'
import { DestinationSearch } from '../geocode/search.ts'
import { PlannerPanel, type NumberFields } from './PlannerPanel.tsx'

/**
 * Routing requirement 16 (task K1): no button is enabled and inert. Every planner state is rendered and every enabled
 * button in it is pressed; each press must reach a callback.
 * Field report: after the red "Casi: te enseño 1.330 pasos" the plan button did nothing (same seed, same answer, and no
 * start button because the result was an error).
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
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
})

afterEach(async () => {
  await act(async () => root.unmount())
  host.remove()
})

const A = { lat: 39.47, lon: -0.38 }
const B = { lat: 39.4725, lon: -0.38 }
const points = [A, B, { lat: 39.4725, lon: -0.377 }, A]

function route(over: Partial<Route> = {}): Route {
  return {
    mode: 'loop',
    points,
    nodes: [1, 2, 3, 1],
    distanceM: 1000,
    steps: 1333,
    targetSteps: 1000,
    targetM: 750,
    error: 0.33,
    overlap: 0,
    checkpoints: placeCheckpoints(points, 2),
    withinTolerance: true,
    ...over,
  }
}

const fail = (reason: InfeasibleReason, extra: Partial<Extract<PlanResult, { ok: false }>> = {}): PlanResult => ({ ok: false, reason, ...extra })

const noop = () => {}
const fields = {
  stepsText: '1000',
  strideText: '0.75',
  stepsNote: undefined,
  strideNote: undefined,
  setSteps: noop,
  typeSteps: noop,
  typeStride: noop,
  commitStepsField: () => 1000,
  commitStrideField: () => 0.75,
  stepsOutOfRange: false,
  stepsInvalid: false,
  strideOutOfRange: false,
  strideInvalid: false,
} as unknown as NumberFields

type Spies = ReturnType<typeof spies>
const spies = () => ({
  onMode: vi.fn(),
  onToggle: vi.fn(),
  onPlan: vi.fn(),
  onStart: vi.fn(),
  onUseSteps: vi.fn(),
  onRetryArea: vi.fn(),
  onPickMap: vi.fn(),
  setSteps: vi.fn(),
})

async function mount(over: Record<string, unknown>, s: Spies, token = 1) {
  const props = {
    settings: { mode: 'loop' as const, targetSteps: 1000, strideM: 0.75 },
    finish: undefined,
    search: new DestinationSearch({ fetch: vi.fn() as never, bias: () => ({ lat: 39.47, lon: -0.38 }), lang: () => 'en', online: () => true, maxRangeM: 10_000 }),
    onChoose: vi.fn(),
    onPickMap: s.onPickMap,
    hasEnd: true,
    result: undefined as PlanResult | undefined,
    planning: false,
    planFailed: false,
    onRetryArea: s.onRetryArea,
    onUseSteps: s.onUseSteps,
    folded: false,
    locate: { state: 'idle' as const },
    simulate: false,
    mapReady: true,
    fields: { ...fields, setSteps: s.setSteps } as NumberFields,
    onMode: s.onMode,
    onToggle: s.onToggle,
    onPlan: s.onPlan,
    onStart: s.onStart,
    planToken: token,
    ...over,
  }
  await act(async () => root.render(<I18nProvider><PlannerPanel {...props} /></I18nProvider>))
}

const buttons = () => [...host.querySelectorAll('button')]
const byText = (re: RegExp) => buttons().find((b) => re.test(b.textContent ?? ''))
const total = (s: Spies) => Object.values(s).reduce((n, f) => n + f.mock.calls.length, 0)

/** Press every enabled button, one at a time, and check that each reached a callback. */
async function pressEverything(s: Spies) {
  const enabled = buttons().filter((b) => !b.disabled)
  expect(enabled.length).toBeGreaterThan(0)
  for (const b of enabled) {
    const before = total(s)
    await act(async () => b.click())
    expect(total(s), `an enabled button did nothing: "${b.textContent}"`).toBeGreaterThan(before)
  }
}

describe('PlannerPanel: every enabled button acts (routing requirement 16)', () => {
  const states: [string, Record<string, unknown>][] = [
    ['nothing planned yet', {}],
    ['a route within the window', { result: { ok: true, route: route({ steps: 1050 }) } }],
    ['a closest loop (no match for the goal)', { result: { ok: true, route: route({ withinTolerance: false, targetSteps: 500, steps: 1333 }) } }],
    ['a closest A → B route', { settings: { mode: 'oneway', targetSteps: 1000, strideM: 0.75 }, result: { ok: true, route: route({ mode: 'oneway', withinTolerance: false }) } }],
    ['too short with a suggestion (A → B)', { settings: { mode: 'oneway', targetSteps: 1000, strideM: 0.75 }, result: fail('tooShort', { minSteps: 2533, closest: route({ mode: 'oneway' }) }) }],
    ['too long with a suggestion', { result: fail('tooLong', { maxSteps: 4300, closest: route() }) }],
    ['out of range (no suggestion)', { result: fail('outOfRange', { minSteps: 100, maxSteps: 60000 }) }],
    ['outside the loaded map', { result: fail('outsideArea') }],
    ['no street within reach', { result: fail('unreachable') }],
    ['start and finish are the same', { settings: { mode: 'oneway', targetSteps: 1000, strideM: 0.75 }, result: fail('samePoint') }],
    ['planning failed', { planFailed: true, planError: 'failed' }],
    ['A → B with no finish yet', { settings: { mode: 'oneway', targetSteps: 1000, strideM: 0.75 }, hasEnd: false }],
    ['the map is not ready', { mapReady: false }],
    ['planning is running', { planning: true }],
  ]

  it.each(states)('%s', async (_name, over) => {
    const s = spies()
    await mount(over, s)
    await pressEverything(s)
  })

  it('says why the plan button is disabled, never leaves it silent', async () => {
    const s = spies()
    await mount({ mapReady: false }, s)
    expect(byText(/Plan quest/)?.disabled).toBe(true)
    expect(host.querySelector('[data-testid="plan-hint"]')?.textContent).toBe(en['plan.hintMap'])
    await mount({ settings: { mode: 'oneway', targetSteps: 1000, strideM: 0.75 }, hasEnd: false }, s)
    expect(byText(/Plan quest/)?.disabled).toBe(true)
    expect(host.querySelector('[data-testid="plan-hint"]')?.textContent).toBe(en['plan.hintEnd'])
    await mount({ planning: true }, s)
    expect(byText(/Planning/)?.disabled).toBe(true)
    expect(byText(/Planning/)?.getAttribute('aria-busy')).toBe('true')
  })
})

describe('PlannerPanel: a closest route is a route (the field-report bug)', () => {
  const closest: PlanResult = { ok: true, route: route({ withinTolerance: false, targetSteps: 500, steps: 1333 }) }

  it('shows the friendly note, not the red error, with the start button', async () => {
    const s = spies()
    await mount({ result: closest }, s)
    const note = host.querySelector('[data-testid="plan-closest"]')!
    expect(note.textContent).toBe(en['result.closest'].replace('{steps} {steps|step|steps}', '1,333 steps'))
    expect(note.classList.contains('good')).toBe(true)
    expect(note.classList.contains('bad')).toBe(false)
    expect(host.querySelector('[data-testid="plan-note"]')).toBeNull()
    expect(host.querySelector('[role="alert"]')).toBeNull()
    expect(byText(/Start quest/)).toBeDefined()
    expect(byText(/Another route/)).toBeDefined()
  })

  it('pressing "Plan quest" after a closest route runs the plan again, and "Start quest" starts it', async () => {
    const s = spies()
    await mount({ result: closest }, s)
    await act(async () => byText(/^Plan quest$/)!.click())
    expect(s.onPlan).toHaveBeenCalledWith(false)
    await act(async () => byText(/Start quest/)!.click())
    expect(s.onStart).toHaveBeenCalledTimes(1)
  })

  it('an A → B closest route offers the goal that fits the finish', async () => {
    const s = spies()
    await mount({ settings: { mode: 'oneway', targetSteps: 1000, strideM: 0.75 }, result: { ok: true, route: route({ mode: 'oneway', withinTolerance: false, steps: 2533, targetSteps: 1000 }) } }, s)
    await act(async () => byText(/Use 2,500 steps/)!.click())
    expect(s.onUseSteps).toHaveBeenCalledWith(2500)
  })

  it('shows the Spanish note', async () => {
    localStorage.setItem('stepquest.locale', 'es')
    const s = spies()
    await mount({ result: closest }, s)
    expect(host.querySelector('[data-testid="plan-closest"]')?.textContent).toBe('Ruta de 1333 pasos: el circuito más corto que cabe aquí. ¡Un paseo extra!')
    expect(es['result.closest']).toContain('{steps}')
  })

  it('a repeated answer shows again: the note remounts on every plan', async () => {
    const s = spies()
    const err = { result: fail('tooLong', { maxSteps: 4300, closest: route() }) }
    await mount(err, s, 1)
    const first = host.querySelector('[data-testid="plan-note"]')
    expect(first).not.toBeNull()
    expect(first!.classList.contains('flash')).toBe(true)
    await mount(err, s, 2)
    expect(host.querySelector('[data-testid="plan-note"]')).not.toBe(first)
  })
})

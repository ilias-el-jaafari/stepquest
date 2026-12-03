import fc from 'fast-check'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { LONG_PRESS_MS, TAP_SLOP_PX } from '../render/gestures.ts'
import type { MapRenderer } from '../render/MapRenderer.ts'
import { attachMapInput, type MapInputHandlers } from './mapInput.ts'

/** Routing requirement 18.3 and 18.9: tap, long-press, drag and pinch on the map, with fake timers. */

function fakeRenderer() {
  const r = {
    zoom: 16,
    cssWidth: 400,
    cssHeight: 300,
    zoomStep: vi.fn(),
    zoomTo: vi.fn((z: number) => void (r.zoom = z)),
    panBy: vi.fn(),
    screenToLatLon: vi.fn((x: number, y: number) => ({ lat: y, lon: x })),
  }
  return r
}

let canvas: HTMLCanvasElement
let on: boolean
let handlers: { tap: ReturnType<typeof vi.fn>; longPress: ReturnType<typeof vi.fn>; longPressOn: () => boolean; userPan: ReturnType<typeof vi.fn>; view: ReturnType<typeof vi.fn> }
let detach: () => void
let r: ReturnType<typeof fakeRenderer>

function pointer(type: string, id: number, x: number, y: number, pointerType = 'touch') {
  const e = new MouseEvent(type, { clientX: x, clientY: y, button: 0, bubbles: true, cancelable: true })
  Object.defineProperties(e, { pointerId: { value: id }, pointerType: { value: pointerType } })
  canvas.dispatchEvent(e)
}

beforeEach(() => {
  vi.useFakeTimers()
  on = true
  canvas = document.createElement('canvas')
  canvas.getBoundingClientRect = () => ({ left: 0, top: 0, width: 400, height: 300, right: 400, bottom: 300, x: 0, y: 0, toJSON: () => ({}) })
  canvas.setPointerCapture = () => {}
  r = fakeRenderer()
  handlers = { tap: vi.fn(), longPress: vi.fn(), longPressOn: () => on, userPan: vi.fn(), view: vi.fn() }
  detach = attachMapInput(canvas, r as unknown as MapRenderer, () => handlers as unknown as MapInputHandlers)
})
afterEach(() => {
  detach()
  vi.useRealTimers()
})

describe('long-press on the map', () => {
  it.each(['touch', 'mouse'])('%s: held still for 500 ms it picks the point under it, and the release is not a tap', (kind) => {
    pointer('pointerdown', 1, 120, 80, kind)
    vi.advanceTimersByTime(LONG_PRESS_MS - 1)
    expect(handlers.longPress).not.toHaveBeenCalled()
    vi.advanceTimersByTime(1)
    expect(handlers.longPress).toHaveBeenCalledTimes(1)
    expect(handlers.longPress).toHaveBeenCalledWith({ lat: 80, lon: 120 })
    pointer('pointerup', 1, 120, 80, kind)
    expect(handlers.tap).not.toHaveBeenCalled()
    expect(r.zoomStep).not.toHaveBeenCalled()
  })

  it('a quick tap is a tap and never a long-press', () => {
    pointer('pointerdown', 1, 50, 60)
    vi.advanceTimersByTime(120)
    pointer('pointerup', 1, 50, 60)
    vi.advanceTimersByTime(2000)
    expect(handlers.tap).toHaveBeenCalledTimes(1)
    expect(handlers.longPress).not.toHaveBeenCalled()
  })

  it('small jitter inside the slop still counts as a long-press', () => {
    pointer('pointerdown', 1, 100, 100)
    pointer('pointermove', 1, 102, 101)
    pointer('pointermove', 1, 100, 100)
    vi.advanceTimersByTime(LONG_PRESS_MS)
    expect(handlers.longPress).toHaveBeenCalledTimes(1)
  })

  it('a drag never picks: it pans, and holding still afterwards does not pick either', () => {
    pointer('pointerdown', 1, 100, 100)
    pointer('pointermove', 1, 100 + TAP_SLOP_PX + 2, 100)
    vi.advanceTimersByTime(LONG_PRESS_MS * 2)
    expect(handlers.longPress).not.toHaveBeenCalled()
    expect(r.panBy).toHaveBeenCalled()
    pointer('pointerup', 1, 110, 100)
    expect(handlers.tap).not.toHaveBeenCalled()
  })

  it('a pinch never picks, whichever finger lands second', () => {
    pointer('pointerdown', 1, 100, 100)
    vi.advanceTimersByTime(200)
    pointer('pointerdown', 2, 200, 100)
    vi.advanceTimersByTime(LONG_PRESS_MS * 2)
    expect(handlers.longPress).not.toHaveBeenCalled()
    pointer('pointerup', 2, 200, 100)
    pointer('pointerup', 1, 100, 100)
    expect(handlers.longPress).not.toHaveBeenCalled()
  })

  it('a cancelled pointer (the system took the gesture) never picks', () => {
    pointer('pointerdown', 1, 100, 100)
    vi.advanceTimersByTime(300)
    pointer('pointercancel', 1, 100, 100)
    vi.advanceTimersByTime(1000)
    expect(handlers.longPress).not.toHaveBeenCalled()
  })

  it('does nothing when long-press is off (Loop mode), and leaves the context menu alone', () => {
    on = false
    pointer('pointerdown', 1, 100, 100)
    vi.advanceTimersByTime(LONG_PRESS_MS * 2)
    expect(handlers.longPress).not.toHaveBeenCalled()
    pointer('pointerup', 1, 100, 100)
    const menu = new Event('contextmenu', { bubbles: true, cancelable: true })
    canvas.dispatchEvent(menu)
    expect(menu.defaultPrevented).toBe(false)
  })

  it('does nothing when the handlers have no long-press at all (the quest map)', () => {
    detach()
    const plain = { tap: vi.fn(), userPan: vi.fn(), view: vi.fn() }
    detach = attachMapInput(canvas, r as unknown as MapRenderer, () => plain as unknown as MapInputHandlers)
    pointer('pointerdown', 1, 100, 100)
    vi.advanceTimersByTime(LONG_PRESS_MS * 2)
    pointer('pointerup', 1, 100, 100)
    expect(plain.tap).toHaveBeenCalledTimes(1)
  })

  it('keeps the context menu away while long-press is on, and swallows the click that follows it once', () => {
    const menu = new Event('contextmenu', { bubbles: true, cancelable: true })
    canvas.dispatchEvent(menu)
    expect(menu.defaultPrevented).toBe(true)

    pointer('pointerdown', 1, 100, 100)
    vi.advanceTimersByTime(LONG_PRESS_MS)
    pointer('pointerup', 1, 100, 100)
    const seen = vi.fn()
    canvas.parentElement?.addEventListener('click', seen)
    const click = new MouseEvent('click', { bubbles: true, cancelable: true })
    canvas.dispatchEvent(click)
    expect(click.defaultPrevented).toBe(true)
    // Only that one click: the next one is a normal click.
    const next = new MouseEvent('click', { bubbles: true, cancelable: true })
    canvas.dispatchEvent(next)
    expect(next.defaultPrevented).toBe(false)
  })

  it('a long-press then a new touch starts fresh: a tap is a tap again', () => {
    pointer('pointerdown', 1, 100, 100)
    vi.advanceTimersByTime(LONG_PRESS_MS)
    pointer('pointerup', 1, 100, 100)
    handlers.tap.mockClear()
    pointer('pointerdown', 1, 30, 30)
    pointer('pointerup', 1, 30, 30)
    expect(handlers.tap).toHaveBeenCalledTimes(1)
  })

  it('moves after the long-press fired do not pan the map under the pin', () => {
    pointer('pointerdown', 1, 100, 100)
    vi.advanceTimersByTime(LONG_PRESS_MS)
    pointer('pointermove', 1, 160, 100)
    pointer('pointerup', 1, 160, 100)
    expect(r.panBy).not.toHaveBeenCalled()
    expect(handlers.tap).not.toHaveBeenCalled()
  })

  it('property: any path that travels beyond the slop before 500 ms never yields a pick, one that stays inside always does', () => {
    const step = fc.record({ dx: fc.integer({ min: -30, max: 30 }), dy: fc.integer({ min: -30, max: 30 }), wait: fc.integer({ min: 0, max: 40 }) })
    fc.assert(
      fc.property(fc.array(step, { minLength: 1, maxLength: 12 }), fc.constantFrom('touch', 'mouse'), (steps, kind) => {
        handlers.longPress.mockClear()
        let x = 150
        let y = 150
        let travelled = 0
        let farthest = 0
        pointer('pointerdown', 1, x, y, kind)
        for (const s of steps) {
          vi.advanceTimersByTime(s.wait)
          travelled += Math.abs(s.dx) + Math.abs(s.dy)
          x += s.dx
          y += s.dy
          farthest = Math.max(farthest, Math.hypot(x - 150, y - 150))
          pointer('pointermove', 1, x, y, kind)
        }
        // At most 12 x 40 ms = 480 ms so far: the press is still held when the timer is due.
        vi.advanceTimersByTime(LONG_PRESS_MS * 2)
        if (farthest > TAP_SLOP_PX) expect(handlers.longPress).not.toHaveBeenCalled()
        else if (travelled <= TAP_SLOP_PX) expect(handlers.longPress).toHaveBeenCalledTimes(1)
        pointer('pointerup', 1, x, y, kind)
      }),
      { numRuns: 300 },
    )
  })

  it('property: a press that stays inside the slop and is held for 500 ms always picks', () => {
    fc.assert(
      fc.property(fc.array(fc.record({ dx: fc.integer({ min: -1, max: 1 }), dy: fc.constant(0) }), { maxLength: 3 }), (steps) => {
        handlers.longPress.mockClear()
        pointer('pointerdown', 1, 150, 150)
        let x = 150
        for (const s of steps) {
          x += s.dx
          pointer('pointermove', 1, x, 150)
        }
        vi.advanceTimersByTime(LONG_PRESS_MS)
        expect(handlers.longPress).toHaveBeenCalledTimes(1)
        pointer('pointerup', 1, x, 150)
      }),
    )
  })
})

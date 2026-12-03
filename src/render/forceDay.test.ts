import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { lightingAt } from './daylight.ts'
import { DAYLIGHT_MINUTES, FORCE_DAY_STORAGE_KEY, forceDayOn, forcedDaylightMs, resetForceDayPref, setForceDayOn, subscribeForceDay } from './forceDay.ts'

const VALENCIA = { lat: 39.4699, lon: -0.3763 }

beforeEach(() => {
  localStorage.clear()
  resetForceDayPref()
})
afterEach(() => {
  vi.restoreAllMocks()
  resetForceDayPref()
})

describe('force daytime preference', () => {
  it('uses the key stepquest.forceDay and is off by default', () => {
    expect(FORCE_DAY_STORAGE_KEY).toBe('stepquest.forceDay')
    expect(forceDayOn()).toBe(false)
  })

  it('persists across a reload and tells subscribers', () => {
    const seen = vi.fn()
    const off = subscribeForceDay(seen)
    setForceDayOn(true)
    expect(seen).toHaveBeenCalledTimes(1)
    expect(localStorage.getItem(FORCE_DAY_STORAGE_KEY)).toBe('1')
    resetForceDayPref()
    expect(forceDayOn()).toBe(true)
    setForceDayOn(false)
    resetForceDayPref()
    expect(forceDayOn()).toBe(false)
    off()
    setForceDayOn(true)
    expect(seen).toHaveBeenCalledTimes(2)
  })

  it('does not crash when storage throws, and lasts for the visit', () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('blocked')
    })
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('blocked')
    })
    expect(forceDayOn()).toBe(false)
    expect(() => setForceDayOn(true)).not.toThrow()
    expect(forceDayOn()).toBe(true)
  })
})

describe('forced daylight', () => {
  const night = new Date(2026, 11, 4, 22, 30).getTime() // 4 December, 22:30 local

  it('is local noon of the same day', () => {
    expect(DAYLIGHT_MINUTES).toBe(720)
    const d = new Date(forcedDaylightMs(night))
    expect([d.getFullYear(), d.getMonth(), d.getDate(), d.getHours(), d.getMinutes()]).toEqual([2026, 11, 4, 12, 0])
  })

  it('lights Valencia as day with the lamps off, though the real clock is night', () => {
    expect(lightingAt(night, VALENCIA).phase).toBe('night')
    const l = lightingAt(forcedDaylightMs(night), VALENCIA)
    expect(l.phase).toBe('day')
    expect(l.lamps).toBe(0)
    expect(l.windows).toBe(0)
  })
})

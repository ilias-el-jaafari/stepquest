import { beforeEach, describe, expect, it } from 'vitest'
import { clampSteps, DEFAULT_SETTINGS, loadSettings, sanitizeSettings, saveSettings } from './settings.ts'

describe('settings', () => {
  beforeEach(() => localStorage.clear())
  it('defaults to a 10,000-step loop with a 0.75 m stride', () => {
    expect(loadSettings()).toEqual({ mode: 'loop', targetSteps: 10_000, strideM: 0.75 })
  })
  it('persists and reloads', () => {
    saveSettings({ mode: 'oneway', targetSteps: 6000, strideM: 0.7 })
    expect(loadSettings()).toEqual({ mode: 'oneway', targetSteps: 6000, strideM: 0.7 })
  })
  it('drops the old safe-route and night switches (always on now)', () => {
    expect(sanitizeSettings({ mode: 'loop', targetSteps: 8000, strideM: 0.8, safeRoute: false, nightAware: false })).toEqual({ mode: 'loop', targetSteps: 8000, strideM: 0.8 })
  })
  it('B14: a saved stride is kept in whole centimetres, as the stride field shows it', () => {
    expect(sanitizeSettings({ strideM: 0.7549 }).strideM).toBe(0.75)
    expect(sanitizeSettings({ strideM: 0.755 }).strideM).toBe(0.76)
  })
  it('sanitizes garbage', () => {
    expect(sanitizeSettings({ mode: 'fly', targetSteps: 'x', strideM: 9 })).toEqual({ ...DEFAULT_SETTINGS, strideM: 1.2 })
    expect(sanitizeSettings(null)).toEqual(DEFAULT_SETTINGS)
    expect(clampSteps(10)).toBe(100)
    expect(clampSteps(1e9)).toBe(60_000)
  })
})

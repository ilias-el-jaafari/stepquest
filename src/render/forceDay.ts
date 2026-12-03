import { FORCE_DAY_STORAGE_KEY } from '../config/brand.ts'
import { atLocalMinutes } from './daylight.ts'

/**
 * "Force daytime (recording)" (force-day spec, FD1 to FD3): a temporary aid that lights the map as at
 * local noon so a night walk can be screen-recorded with the day look. Lighting only; routing and the
 * night weights stay on the real clock. Delete this file with the other hook points listed in the design.
 */
export { FORCE_DAY_STORAGE_KEY }

/** Local noon, in minutes after midnight. */
export const DAYLIGHT_MINUTES = 12 * 60

/** The moment at local noon on the same day as `now`. */
export function forcedDaylightMs(now: number): number {
  return atLocalMinutes(now, DAYLIGHT_MINUTES)
}

function stored(): boolean {
  try {
    return localStorage.getItem(FORCE_DAY_STORAGE_KEY) === '1'
  } catch {
    return false
  }
}

let value: boolean | undefined
const listeners = new Set<() => void>()

export function forceDayOn(): boolean {
  if (value === undefined) value = stored()
  return value
}

export function setForceDayOn(on: boolean): void {
  value = on
  try {
    localStorage.setItem(FORCE_DAY_STORAGE_KEY, on ? '1' : '0')
  } catch {
    // Private mode can block storage; the choice lasts for this visit.
  }
  for (const fn of [...listeners]) fn()
}

export function subscribeForceDay(fn: () => void): () => void {
  listeners.add(fn)
  return () => void listeners.delete(fn)
}

/** For tests: forget the cached value so the next read starts from storage again. */
export function resetForceDayPref(): void {
  value = undefined
}

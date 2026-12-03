/**
 * Single source of truth for the product name. The final name is still open,
 * so every user-facing mention of the app reads from here.
 */
export const APP_NAME = 'StepQuest'
export const APP_SLUG = 'stepquest'
export const CONTEST_NAME = 'Kiroween 2026'
export const CONTEST_CATEGORY = 'Resurrection'
export const LOCALE_STORAGE_KEY = `${APP_SLUG}.locale`
export const SETTINGS_STORAGE_KEY = `${APP_SLUG}.settings`
export const AVOID_STORAGE_KEY = `${APP_SLUG}.avoidStreets`
export const ONBOARDING_STORAGE_KEY = `${APP_SLUG}.onboarded`
/** Temporary recording aid (force-day spec): lights the map as at noon. */
export const FORCE_DAY_STORAGE_KEY = `${APP_SLUG}.forceDay`
export const CACHE_DB_NAME = `${APP_SLUG}-osm-cache`

/** Step goals offered as one-tap presets. */
export const STEP_PRESETS = [5000, 8000, 10_000, 12_000]
/** The simulated walk offered when location is denied: time warp and GPS wobble (metres). */
export const SIM_FALLBACK = { timeScale: 20, noiseM: 5 }
/** Average walking speed behind the time estimate and the "will it be dark" check. */
export const WALK_KMH = 4.8

export const DEFAULT_STRIDE_M = 0.75
export const MIN_STRIDE_M = 0.4
export const MAX_STRIDE_M = 1.2
export const MIN_STEPS = 100
export const MAX_STEPS = 60_000
/** The tightest match window: routes land within this fraction of the target from `TOLERANCE_FULL_STEPS` up. */
export const TARGET_TOLERANCE = 0.05
/** The widest match window (goals at or below `TOLERANCE_WIDE_STEPS`): a loop on a street grid cannot be much shorter than 1,300 steps. */
export const MAX_TOLERANCE = 0.4
export const TOLERANCE_WIDE_STEPS = 1000
export const TOLERANCE_FULL_STEPS = 5000

export function clampStride(stride: number): number {
  if (!Number.isFinite(stride)) return DEFAULT_STRIDE_M
  return Math.min(MAX_STRIDE_M, Math.max(MIN_STRIDE_M, stride))
}

/**
 * A stride as the app stores and shows it: inside the bounds and in whole
 * centimetres, so the number on screen is the number the planner uses.
 */
export function roundStride(stride: number): number {
  return Math.round(clampStride(stride) * 100) / 100
}

export function stepsToMetres(steps: number, strideM: number = DEFAULT_STRIDE_M): number {
  if (!Number.isFinite(steps) || steps <= 0) return 0
  return steps * clampStride(strideM)
}

export function metresToSteps(metres: number, strideM: number = DEFAULT_STRIDE_M): number {
  if (!Number.isFinite(metres) || metres <= 0) return 0
  return Math.round(metres / clampStride(strideM))
}

/** Rough stride from body height (a common 0.415 × height rule of thumb). */
export function strideFromHeightCm(heightCm: number): number {
  return clampStride(Math.round(heightCm * 0.415) / 100)
}

/**
 * The match window for a goal, as a fraction of it: 5 % from 5,000 steps up, 40 % at 1,000 and below (±400 steps at 1,000),
 * easing in between with a square so long goals stay tight. Continuous and non-increasing in the goal.
 */
export function toleranceFor(targetSteps: number): number {
  if (!Number.isFinite(targetSteps) || targetSteps <= TOLERANCE_WIDE_STEPS) return MAX_TOLERANCE
  const k = Math.min(1, Math.max(0, (TOLERANCE_FULL_STEPS - targetSteps) / (TOLERANCE_FULL_STEPS - TOLERANCE_WIDE_STEPS)))
  return TARGET_TOLERANCE + (MAX_TOLERANCE - TARGET_TOLERANCE) * k * k
}

/** Within `tolerance` (a fraction; pass `toleranceFor(goalInSteps)` for a step goal) of the target, in any one unit. */
export function withinTolerance(actual: number, target: number, tolerance = TARGET_TOLERANCE): boolean {
  if (target <= 0) return false
  return Math.abs(actual - target) <= target * tolerance
}

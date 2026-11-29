import type { Translate } from '../i18n/index.ts'
import { gemTotal } from '../quest/gems.ts'
import type { PlanResult, Route } from '../routing/planner.ts'
import { formatNumber } from '../i18n/format.ts'
import type { Locale } from '../i18n/index.ts'

export type Feasibility = {
  text: string
  ok: boolean
  suggest?: number
  /** A route that is not within the match window of the goal: friendly info tone, the route can be started (routing requirement 15). */
  closest?: boolean
}

/** The note for a route that is not within the match window: which one it is depends on mode and on which side of the goal it falls. */
export function closestNote(route: Route, t: Translate, locale: Locale): string {
  const longer = route.steps > route.targetSteps
  const steps = formatNumber(route.steps, locale)
  if (!longer) return t('result.closestNear', { steps })
  return route.mode === 'loop' ? t('result.closest', { steps }) : t('result.closestWay', { steps })
}

/** A plan's outcome in words: "Route ready", or why there is none, with the nearest number of steps that fits (requirement 12.5). */
export function feasibility(result: PlanResult | undefined, t: Translate, locale: Locale): Feasibility | undefined {
  if (!result) return undefined
  const n = (v: number) => formatNumber(v, locale)
  if (result.ok && !result.route.withinTolerance) {
    const note: Feasibility = { text: closestNote(result.route, t, locale), ok: true, closest: true }
    // An A → B walk has no "Another route": the way out is the goal that fits this finish.
    if (result.route.mode === 'oneway') note.suggest = Math.max(100, Math.round(result.route.steps / 100) * 100)
    return note
  }
  if (result.ok) return { text: t('result.ready', { n: gemTotal(result.route) }), ok: true }
  switch (result.reason) {
    case 'tooShort':
      return { text: t(result.closest?.mode === 'loop' ? 'error.tooShortLoop' : 'error.tooShort', { min: n(result.minSteps ?? 0) }), ok: false, suggest: Math.ceil((result.minSteps ?? 0) / 100) * 100 }
    case 'tooLong':
      return { text: t('error.tooLong', { max: n(result.maxSteps ?? 0) }), ok: false, suggest: Math.floor((result.maxSteps ?? 0) / 100) * 100 }
    case 'outOfRange':
      return { text: t('error.outOfRange', { min: n(result.minSteps ?? 0), max: n(result.maxSteps ?? 0) }), ok: false }
    case 'noMatch':
      // The app turns a result with a closest route into a route before it gets here; what is left found no loop at all.
      return { text: t('error.unreachable'), ok: false }
    default:
      return { text: t(`error.${result.reason}`), ok: false }
  }
}

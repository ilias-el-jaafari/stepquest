import type { Route } from '../routing/planTypes.ts'

/**
 * The step goal a quest is played against (quest requirement 6j.1). A route within the match window keeps the goal
 * the player typed. A closest route (shorter loops do not exist, routing requirement 15) uses its real steps, so
 * progress, the reroute budget and the summary never ask for steps the route does not have.
 */
export function questGoalSteps(route: Pick<Route, 'targetSteps' | 'steps' | 'withinTolerance'>): number {
  return route.withinTolerance ? route.targetSteps : route.steps
}

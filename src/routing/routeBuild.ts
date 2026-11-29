import type { LatLon } from '../geo/geo.ts'
import { metresToSteps, TARGET_TOLERANCE, toleranceFor, withinTolerance } from '../geo/steps.ts'
import { defaultCheckpointCount, placeCheckpoints } from './checkpoints.ts'
import type { WalkGraph } from './graph.ts'
import type { Route, RouteRequest } from './planTypes.ts'

/**
 * Turning graph paths into a scored `Route`: join legs, discourage reusing
 * streets between legs, measure overlap, place checkpoints. No search here.
 */

/** Cost multiplier for a street already used earlier in the walk (strongly avoids repeats). */
export const REUSE_PENALTY = 25
/** A route repeating at most this share of its length counts as clean. */
export const CLEAN_OVERLAP = 0.04

export type Leg = { nodes: number[]; edges: number[]; length: number }

/** Concatenate legs that share their joint node. Plain loops: spreading a long array into `push` can overflow the call stack. */
export function joinLegs(legs: readonly Leg[]): Leg {
  const nodes: number[] = []
  const edges: number[] = []
  let length = 0
  for (const leg of legs) {
    const from = nodes.length && nodes[nodes.length - 1] === leg.nodes[0] ? 1 : 0
    for (let i = from; i < leg.nodes.length; i++) nodes.push(leg.nodes[i]!)
    for (const e of leg.edges) edges.push(e)
    length += leg.length
  }
  return { nodes, edges, length }
}

/** Share of the distance that walks an edge already walked earlier in the route. */
export function overlapOf(graph: WalkGraph, joined: Leg): number {
  const seen = new Set<number>()
  let repeated = 0
  let total = 0
  for (let i = 1; i < joined.nodes.length; i++) {
    const e = joined.edges[i - 1]
    const len = graph.edgeLength(joined.nodes[i - 1]!, joined.nodes[i]!)
    total += len
    if (e === undefined) continue
    if (seen.has(e)) repeated += len
    else seen.add(e)
  }
  return total === 0 ? 0 : repeated / total
}

/**
 * Route through the given graph nodes in order. After each leg the streets it
 * used cost `REUSE_PENALTY` times more, so later legs avoid them (the caller's
 * `req.cost` is never modified; one working copy is made per call).
 */
export function routeVia(graph: WalkGraph, stops: readonly number[], req: RouteRequest): Leg | undefined {
  const penalty = req.cost ? Float32Array.from(req.cost) : new Float32Array(graph.edgeCount).fill(1)
  const legs: Leg[] = []
  for (let i = 1; i < stops.length; i++) {
    const leg = graph.shortestPath(stops[i - 1]!, stops[i]!, penalty, req.minCost ?? 1)
    if (!leg) return undefined
    for (const e of leg.edges) penalty[e] = (req.cost?.[e] ?? 1) * REUSE_PENALTY
    legs.push(leg)
  }
  return joinLegs(legs)
}

/** Wrap a joined path as a `Route` measured against `targetM`. `targetM` must be positive. */
export function finish(graph: WalkGraph, req: RouteRequest, joined: Leg, targetM: number): Route {
  const points: LatLon[] = joined.nodes.map((n) => graph.point(n))
  const steps = metresToSteps(joined.length, req.strideM)
  return {
    mode: req.mode,
    points,
    nodes: joined.nodes,
    distanceM: joined.length,
    steps,
    targetSteps: req.targetSteps,
    targetM,
    error: (joined.length - targetM) / targetM,
    overlap: overlapOf(graph, joined),
    checkpoints: placeCheckpoints(points, req.checkpoints ?? defaultCheckpointCount(steps)),
    withinTolerance: withinTolerance(joined.length, targetM, toleranceFor(req.targetSteps)),
  }
}

/** Lower is better: hitting the match window (`toleranceFor`) first, then little out-and-back walking. */
export function score(route: Route): number {
  const distance = route.withinTolerance ? Math.abs(route.error) : 1 + Math.abs(route.error)
  // A wide window (short goals) must not let a route 35 % off win just because it repeats a little less street: the weight of
  // out-and-back walking shrinks with the window, and is the old 2 at the 5 % floor.
  const overlapWeight = 2 * Math.sqrt(TARGET_TOLERANCE / toleranceFor(route.targetSteps))
  return distance + route.overlap * overlapWeight
}

/** A route inside the match window that repeats (almost) no street. */
export function isClean(route: Route | undefined): boolean {
  // A wide window (short goals) must not end the search early on a route 35 % off: "clean" also means within the 5 % floor.
  return !!route && route.withinTolerance && Math.abs(route.error) <= TARGET_TOLERANCE && route.overlap < CLEAN_OVERLAP
}

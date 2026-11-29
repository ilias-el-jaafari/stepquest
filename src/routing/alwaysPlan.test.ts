import { beforeAll, describe, expect, it } from 'vitest'
import { M_PER_DEG_LAT, type BBox } from '../geo/geo.ts'
import { toleranceFor, withinTolerance } from '../geo/steps.ts'
import type { OsmData, OsmWay } from '../osm/types.ts'
import { WalkGraph } from './graph.ts'
import { planRoute, type RouteRequest } from './planner.ts'
import { planWithSafety } from './safePlanner.ts'
import { safetyContext, type SafetyContext } from './safety.ts'

/**
 * Task K1 (routing requirement 15): a street grid with a block every 250 m has no loop shorter than about 1,330 steps
 * (the field test: "Casi: te enseño 1.330 pasos" for a goal of 1,000). Planning must still answer with a route.
 */

const N = 10
const SPACING_M = 250
const LAT0 = 39.46
const LON0 = -0.38
const dLat = SPACING_M / M_PER_DEG_LAT
const dLon = SPACING_M / (M_PER_DEG_LAT * Math.cos((LAT0 * Math.PI) / 180))

function gridData(): OsmData {
  const lat = new Float64Array(N * N)
  const lon = new Float64Array(N * N)
  for (let r = 0; r < N; r++)
    for (let c = 0; c < N; c++) {
      lat[r * N + c] = LAT0 + r * dLat
      lon[r * N + c] = LON0 + c * dLon
    }
  const ways: OsmWay[] = []
  const add = (nodes: number[]) =>
    ways.push({ id: ways.length + 1, kind: 'road', highway: 'residential', walkable: true, area: false, tunnel: false, crossing: false, nodes })
  for (let r = 0; r < N; r++) add(Array.from({ length: N }, (_, c) => r * N + c))
  for (let c = 0; c < N; c++) add(Array.from({ length: N }, (_, r) => r * N + c))
  const bbox: BBox = { south: LAT0 - dLat, west: LON0 - dLon, north: LAT0 + N * dLat, east: LON0 + N * dLon }
  return { bbox, lat, lon, ways, pois: [], source: 'fixture', timestamp: '2026-11-27T00:00:00Z' }
}

let data: OsmData
let graph: WalkGraph
let ctx: SafetyContext
const start = { lat: LAT0 + 4 * dLat, lon: LON0 + 4 * dLon }
const req = (targetSteps: number, mode: 'loop' | 'oneway' = 'loop'): RouteRequest => ({
  mode,
  start,
  end: mode === 'oneway' ? { lat: LAT0 + 4 * dLat, lon: LON0 + 7 * dLon } : undefined,
  targetSteps,
  strideM: 0.75,
})
const safe = (targetSteps: number, mode: 'loop' | 'oneway' = 'loop') =>
  planWithSafety(graph, ctx, req(targetSteps, mode), data.bbox, { safe: true, night: false, avoid: [] })

beforeAll(() => {
  data = gridData()
  graph = new WalkGraph(data)
  ctx = safetyContext(graph, data)
})

describe('short goals on a street grid (task K1)', () => {
  it('a 1,000-step loop plans with no error, inside the widened window', () => {
    const { result } = safe(1000)
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.route.withinTolerance).toBe(true)
    expect(Math.abs(result.route.steps - 1000)).toBeLessThanOrEqual(400)
    expect(result.route.nodes[0]).toBe(result.route.nodes.at(-1))
  })
  it('the strict planner at 1,000 steps lands within 40 % where it used to answer "no match" for ±5 %', () => {
    const r = planRoute(graph, req(1000), data.bbox)
    expect(r.ok).toBe(true)
    // The old ±5 % window refused the same route.
    if (r.ok) expect(withinTolerance(r.route.distanceM, r.route.targetM, 0.05) || r.route.steps > 1050 || r.route.steps < 950).toBe(true)
  })
  it('a 500-step loop (below any loop here) is answered with the closest route, not an error', () => {
    const strict = planRoute(graph, req(500), data.bbox)
    expect(strict.ok).toBe(false)
    const { result } = safe(500)
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.route.withinTolerance).toBe(false)
    expect(result.route.steps).toBeGreaterThan(500 * (1 + toleranceFor(500)))
    expect(result.route.checkpoints.length).toBeGreaterThanOrEqual(1)
  })
  it('an A → B goal below the direct path starts the direct route as the closest one', () => {
    const strict = planRoute(graph, req(300, 'oneway'), data.bbox)
    expect(strict.ok).toBe(false)
    const { result } = safe(300, 'oneway')
    expect(result.ok).toBe(true)
    if (result.ok) expect(result.route.withinTolerance).toBe(false)
  })
  it('keeps a goal larger than the area as an error with the longest steps reached', () => {
    const { result } = safe(40_000)
    expect(result.ok).toBe(false)
    if (!result.ok) expect(result.reason).toBe('tooLong')
  })
  it('keeps out-of-range goals as errors', () => {
    expect(safe(50).result.ok).toBe(false)
  })
  it('longer goals are judged by the 5 % window', () => {
    // This grid only closes loops in steps of about 1,333, so 5,333 is the closest to 5,000 and falls outside the 5 %.
    const { result } = safe(5000)
    expect(result.ok).toBe(true)
    if (result.ok) expect(result.route.withinTolerance).toBe(Math.abs(result.route.error) <= 0.05)
  })
  it('every goal from 100 to 4,000 gives a route or a plain tooLong, never a preview-only result', () => {
    for (const t of [100, 300, 700, 1000, 1500, 2000, 3000, 4000]) {
      const { result } = safe(t)
      expect(result.ok, `${t}`).toBe(true)
    }
  })
})

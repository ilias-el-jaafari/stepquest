import type { LatLon } from '../geo/geo.ts'
import { MAX_SNAP_M } from '../routing/planner.ts'
import { cellOf, type CellId } from './cells.ts'

type Cells = { hasWalk(c: CellId): boolean; hasGraph(c: CellId): boolean }
type Graph = { nearestNode(p: LatLon): { distance: number } | undefined }

/**
 * Whether the planner could stand on `p` with what is loaded: the cell has a walking record, or a record of another source (the
 * bundled extract, an Overpass cell) with a street within snapping reach. A cell holding only a partial record of another source
 * is not covered (a finish found by name can be anywhere, and its cell may hold one: routing requirement 17).
 */
export function walkCovered(cells: Cells, graph: Graph, p: LatLon): boolean {
  const c = cellOf(p)
  if (cells.hasWalk(c)) return true
  if (!cells.hasGraph(c)) return false
  const near = graph.nearestNode(p)
  return !!near && near.distance <= MAX_SNAP_M
}

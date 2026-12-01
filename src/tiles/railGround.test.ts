import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { layoutTown } from '../town/layout.ts'
import type { OsmData, OsmWay } from '../osm/types.ts'
import { PARK_STYLES, Terrain, TileGrid } from './grid.ts'
import { RAIL_BED_TILES, RAIL_SHED_TILES, railMask, ringCrossedByRails } from './railGround.ts'
import { rasterizeOsm, type Pt } from './rasterize.ts'

/** Railway ground (map-rendering requirement 29): no building tile under tracks or inside railway land. */

const BALLAST = PARK_STYLES.indexOf('ballast')
const SIZE = 48

function newGrid(): TileGrid {
  return new TileGrid({ south: 39.46, west: -0.38, north: 39.46 + (SIZE * 5) / 111_195, east: -0.38 + (SIZE * 5) / (111_195 * Math.cos((39.46 * Math.PI) / 180)) })
}

type Shape = { kind: OsmWay['kind']; pts: Pt[]; sub?: string; tunnel?: boolean; area?: boolean }

/** Ways given in tile coordinates (the corners of a polygon, the points of a line). */
function dataFor(grid: TileGrid, shapes: Shape[]): OsmData {
  const lat: number[] = []
  const lon: number[] = []
  const ways: OsmWay[] = shapes.map((s, id) => {
    const pts = s.area ? [...s.pts, s.pts[0]!] : s.pts
    const nodes = pts.map((p) => {
      const ll = grid.tileToLatLon(p.x, p.y)
      lat.push(ll.lat)
      lon.push(ll.lon)
      return lat.length - 1
    })
    return { id, kind: s.kind, walkable: false, area: !!s.area, tunnel: !!s.tunnel, crossing: false, ...(s.sub ? { sub: s.sub } : {}), nodes }
  })
  return { bbox: grid.bbox, lat: Float64Array.from(lat), lon: Float64Array.from(lon), ways, pois: [], industrial: [], activity: [], source: 'tiles', timestamp: '' }
}

const rectPts = (x: number, y: number, w: number, h: number): Pt[] => [
  { x, y },
  { x: x + w, y },
  { x: x + w, y: y + h },
  { x, y: y + h },
]
const building = (x: number, y: number, w: number, h: number): Shape => ({ kind: 'building', pts: rectPts(x, y, w, h), area: true })
const rail = (...pts: [number, number][]): Shape => ({ kind: 'rail', pts: pts.map(([x, y]) => ({ x, y })) })

/** Distance from a point to a polyline, in tiles. */
function distTo(p: Pt, line: readonly Pt[]): number {
  let best = Infinity
  for (let i = 1; i < line.length; i++) {
    const a = line[i - 1]!
    const b = line[i]!
    const vx = b.x - a.x
    const vy = b.y - a.y
    const len2 = vx * vx + vy * vy
    const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, ((p.x - a.x) * vx + (p.y - a.y) * vy) / len2))
    best = Math.min(best, Math.hypot(a.x + t * vx - p.x, a.y + t * vy - p.y))
  }
  return best
}

const tilesWhere = (grid: TileGrid, pred: (x: number, y: number, t: number) => boolean): [number, number][] => {
  const out: [number, number][] = []
  for (let y = 0; y < grid.rows; y++) for (let x = 0; x < grid.cols; x++) if (pred(x, y, grid.terrain[grid.index(x, y)]!)) out.push([x, y])
  return out
}

const railArb = fc
  .array(fc.tuple(fc.integer({ min: 2, max: SIZE - 3 }), fc.integer({ min: 2, max: SIZE - 3 })), { minLength: 2, maxLength: 4 })
  .filter((p) => p.some((q, i) => i > 0 && (q[0] !== p[0]![0] || q[1] !== p[0]![1])))
const rectArb = fc.record({ x: fc.integer({ min: 1, max: SIZE - 12 }), y: fc.integer({ min: 1, max: SIZE - 12 }), w: fc.integer({ min: 3, max: 10 }), h: fc.integer({ min: 3, max: 10 }) })

describe('railMask', () => {
  it('marks the tiles whose centre is within the radius of a line, and no others', () => {
    fc.assert(
      fc.property(railArb, fc.double({ min: 0.5, max: 3, noNaN: true }), (pts, radius) => {
        const line = pts.map(([x, y]) => ({ x: x + 0.5, y: y + 0.5 }))
        const mask = railMask([line], SIZE, SIZE, radius)
        for (let y = 0; y < SIZE; y++) {
          for (let x = 0; x < SIZE; x++) {
            const d = distTo({ x: x + 0.5, y: y + 0.5 }, line)
            if (d <= radius - 1e-6) expect(mask[y * SIZE + x]).toBe(1)
            // The centre line of a thick segment is also marked (4-connected), up to one tile off the centres.
            if (d > radius + 1) expect(mask[y * SIZE + x]).toBe(0)
          }
        }
      }),
      { numRuns: 60 },
    )
  })
})

describe('ringCrossedByRails', () => {
  const ring = rectPts(10, 10, 6, 6)
  it('is true for a rail through the ring, a rail ending inside it, and false beside it', () => {
    expect(ringCrossedByRails(ring, [[{ x: 5, y: 13 }, { x: 20, y: 13 }]])).toBe(true)
    expect(ringCrossedByRails(ring, [[{ x: 5, y: 13 }, { x: 12, y: 13 }]])).toBe(true)
    expect(ringCrossedByRails(ring, [[{ x: 12, y: 12 }, { x: 14, y: 14 }]])).toBe(true)
    expect(ringCrossedByRails(ring, [[{ x: 5, y: 8 }, { x: 20, y: 8 }]])).toBe(false)
    expect(ringCrossedByRails(ring, [])).toBe(false)
  })
})

describe('rasterizeOsm: railway ground', () => {
  it('property: no building tile lies within one tile of a rail line, and no house is built there', () => {
    fc.assert(
      fc.property(railArb, fc.array(rectArb, { minLength: 1, maxLength: 4 }), (pts, rects) => {
        const grid = newGrid()
        const line = pts.map(([x, y]) => ({ x: x + 0.5, y: y + 0.5 }))
        rasterizeOsm(grid, dataFor(grid, [...rects.map((r) => building(r.x, r.y, r.w, r.h)), rail(...pts.map(([x, y]) => [x + 0.5, y + 0.5] as [number, number]))]))
        const near = tilesWhere(grid, (x, y, t) => t === Terrain.building && distTo({ x: x + 0.5, y: y + 0.5 }, line) <= RAIL_BED_TILES)
        expect(near).toEqual([])
        const town = layoutTown(grid)
        for (const h of town.houses) {
          for (let y = h.y; y < h.y + h.h; y++) for (let x = h.x; x < h.x + h.w; x++) expect(distTo({ x: x + 0.5, y: y + 0.5 }, line)).toBeGreaterThan(RAIL_BED_TILES)
        }
      }),
      { numRuns: 60 },
    )
  })

  it('property: a building a rail crosses loses every tile within the shed distance', () => {
    fc.assert(
      fc.property(rectArb, fc.integer({ min: 1, max: 8 }), (r, k) => {
        const grid = newGrid()
        const y = r.y + Math.min(k, r.h - 1) + 0.3
        const line = [{ x: r.x - 1, y }, { x: r.x + r.w + 1, y }]
        rasterizeOsm(grid, dataFor(grid, [building(r.x, r.y, r.w, r.h), rail([line[0]!.x, y], [line[1]!.x, y])]))
        const left = tilesWhere(grid, (x, yy, t) => t === Terrain.building && distTo({ x: x + 0.5, y: yy + 0.5 }, line) <= RAIL_SHED_TILES)
        expect(left).toEqual([])
        // What was cleared is ballast, so the rails lie on gravel.
        const i = grid.index(r.x + Math.floor(r.w / 2), Math.floor(y))
        expect(grid.terrain[i]).toBe(Terrain.park)
        expect(grid.style[i]).toBe(BALLAST)
      }),
      { numRuns: 60 },
    )
  })

  it('leaves a building far from the tracks as it was (and keeps the far part of a crossed one)', () => {
    const grid = newGrid()
    rasterizeOsm(grid, dataFor(grid, [building(30, 30, 8, 8), building(2, 2, 40, 5), rail([2, 4.5], [44, 4.5])]))
    const farBuilding = tilesWhere(grid, (x, y, t) => t === Terrain.building && x >= 30 && y >= 30)
    expect(farBuilding.length).toBe(64)
    // The crossed building keeps nothing within 3 tiles of the rail (its whole depth is 5), so it is all gravel here.
    expect(tilesWhere(grid, (_x, y, t) => t === Terrain.building && y < 8)).toEqual([])
    const deep = new TileGrid(grid.bbox)
    rasterizeOsm(deep, dataFor(deep, [building(2, 2, 20, 30), rail([0, 4.3], [30, 4.3])]))
    expect(tilesWhere(deep, (x, y, t) => t === Terrain.building && y >= 10 && x >= 2 && x < 22).length).toBe(20 * 22)
    expect(tilesWhere(deep, (_x, y, t) => t === Terrain.building && y < 7).length).toBe(0)
  })

  it('clears nothing for a tunnel', () => {
    const grid = newGrid()
    rasterizeOsm(grid, dataFor(grid, [building(10, 10, 8, 8), { ...rail([5, 14], [30, 14]), tunnel: true }]))
    expect(tilesWhere(grid, (_x, _y, t) => t === Terrain.building).length).toBe(64)
    expect(grid.rails).toEqual([])
  })

  it('property: no building tile inside railway land, which is ballast, and no house on it', () => {
    fc.assert(
      fc.property(rectArb, fc.array(rectArb, { minLength: 1, maxLength: 4 }), (yard, sheds) => {
        const grid = newGrid()
        rasterizeOsm(grid, dataFor(grid, [...sheds.map((r) => building(r.x, r.y, r.w, r.h)), { kind: 'park', sub: 'ballast', pts: rectPts(yard.x, yard.y, yard.w, yard.h), area: true }]))
        const inside = (x: number, y: number) => x + 0.5 > yard.x && x + 0.5 < yard.x + yard.w && y + 0.5 > yard.y && y + 0.5 < yard.y + yard.h
        expect(tilesWhere(grid, (x, y, t) => t === Terrain.building && inside(x, y))).toEqual([])
        const town = layoutTown(grid)
        for (const h of town.houses) for (let y = h.y; y < h.y + h.h; y++) for (let x = h.x; x < h.x + h.w; x++) expect(inside(x, y)).toBe(false)
        const cx = yard.x + Math.floor(yard.w / 2)
        const cy = yard.y + Math.floor(yard.h / 2)
        if (!sheds.length) return
        expect(grid.style[grid.index(cx, cy)]).toBe(BALLAST)
        expect(grid.terrain[grid.index(cx, cy)]).toBe(Terrain.park)
      }),
      { numRuns: 60 },
    )
  })

  it('draws the same grid whatever the order of the ways', () => {
    const shapes = [building(5, 5, 10, 10), building(30, 30, 6, 6), rail([0, 8.5], [40, 12.5]), { kind: 'park' as const, sub: 'ballast', pts: rectPts(20, 20, 8, 8), area: true }]
    const a = newGrid()
    const b = newGrid()
    rasterizeOsm(a, dataFor(a, shapes))
    rasterizeOsm(b, dataFor(b, [...shapes].reverse()))
    expect([...a.terrain]).toEqual([...b.terrain])
    expect([...a.style]).toEqual([...b.style])
  })
})

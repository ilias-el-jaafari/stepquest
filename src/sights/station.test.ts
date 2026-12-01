import fc from 'fast-check'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { OsmData, OsmWay } from '../osm/types.ts'
import { campusTile, CAMPUS_LIT, CAMPUS_STYLE, styleFor, VARIANTS } from '../render/campusArt.ts'
import { installSoftCanvas, SoftContext, type SoftCanvas } from '../render/testing/softCanvas.ts'
import { PARK_STYLES, Terrain, TileGrid } from '../tiles/grid.ts'
import { distanceToSegment, RAIL_BED_TILES, RAIL_SHED_TILES } from '../tiles/railGround.ts'
import { rasterizeOsm, type Pt } from '../tiles/rasterize.ts'
import { townFor } from '../town/layout.ts'
import { layoutLookup } from '../town/lookup.ts'
import { SIGHT_CROWNS, SIGHT_SPRITES, SIGHT_LIT_SPRITES } from './art.ts'
import { buildCampus, Feat, ICONIC_FEATS, isBuildingRole, MIN_FOOTPRINT_TILES, Role, roleAt, type Campus } from './campus.ts'
import { sightFromPoi, sightFromTags } from './classify.ts'
import { linkSights } from './grounds.ts'
import { placeSights } from './place.ts'
import { SIGHT_KINDS, type Ground, type SightMark } from './types.ts'

/** Railway stations and halts (landmarks requirement L16). Synthetic maps only: no network, no fixture. */

const BALLAST = PARK_STYLES.indexOf('ballast')
const SIZE = 80

const newGrid = (): TileGrid => new TileGrid({ south: 39.46, west: -0.38, north: 39.46 + (SIZE * 5) / 111_195, east: -0.38 + (SIZE * 5) / (111_195 * Math.cos((39.46 * Math.PI) / 180)) })
type Shape = { kind: OsmWay['kind']; pts: Pt[]; area?: boolean; sub?: string }
function world(shapes: Shape[]): TileGrid {
  const grid = newGrid()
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
    return { id, kind: s.kind, walkable: false, area: !!s.area, tunnel: false, crossing: false, ...(s.sub ? { sub: s.sub } : {}), nodes }
  })
  const data: OsmData = { bbox: grid.bbox, lat: Float64Array.from(lat), lon: Float64Array.from(lon), ways, pois: [], industrial: [], activity: [], source: 'tiles', timestamp: '' }
  return rasterizeOsm(grid, data)
}
const rectPts = (x: number, y: number, w: number, h: number): Pt[] => [{ x, y }, { x: x + w, y }, { x: x + w, y: y + h }, { x, y: y + h }]
const building = (x: number, y: number, w: number, h: number): Shape => ({ kind: 'building', pts: rectPts(x, y, w, h), area: true })
const rail = (...pts: [number, number][]): Shape => ({ kind: 'rail', pts: pts.map(([x, y]) => ({ x, y })) })

function stationMark(grid: TileGrid, x: number, y: number, w: number, h: number): SightMark {
  const ring = rectPts(x, y, w, h).flatMap((p) => {
    const ll = grid.tileToLatLon(p.x, p.y)
    return [ll.lat, ll.lon]
  })
  const c = grid.tileToLatLon(x + w / 2, y + h / 2)
  return { id: `station:${x}:${y}`, kind: 'station', lat: c.lat, lon: c.lon, alongM: 0, lateralM: 0, area: { mode: 'footprint', rings: [ring] } }
}
const campusOf = (grid: TileGrid, m: SightMark, keep: ReadonlySet<number> = new Set()): Campus | undefined => {
  const lookup = layoutLookup(townFor(grid))
  return buildCampus(grid, (i) => lookup.houseAt(i), m, keep)
}
const distRail = (grid: TileGrid, gx: number, gy: number): number => Math.min(...grid.rails.flatMap((l) => l.slice(1).map((b, i) => distanceToSegment(gx + 0.5, gy + 0.5, l[i]!, b))))
const onBallast = (grid: TileGrid, gx: number, gy: number): boolean => grid.terrain[grid.index(gx, gy)] === Terrain.park && grid.style[grid.index(gx, gy)] === BALLAST

describe('which railway points are sights', () => {
  it('reads stations and halts from tiles and from OSM tags, and not metro, tram or bus stops', () => {
    expect(sightFromPoi({ class: 'railway', subclass: 'station', name: 'Nord', rank: 2 }, 39.4, -0.3)).toMatchObject({ kind: 'station', name: 'Nord', rank: 2 })
    expect(sightFromPoi({ class: 'railway', subclass: 'halt' }, 39.4, -0.3)?.kind).toBe('halt')
    for (const subclass of ['subway', 'tram_stop', 'subway_entrance', 'light_rail']) expect(sightFromPoi({ class: 'railway', subclass }, 39.4, -0.3), subclass).toBeUndefined()
    expect(sightFromPoi({ class: 'bus', subclass: 'bus_stop' }, 39.4, -0.3)).toBeUndefined()
    expect(sightFromTags({ railway: 'station' }, 39.4, -0.3)?.kind).toBe('station')
    expect(sightFromTags({ railway: 'halt' }, 39.4, -0.3)?.kind).toBe('halt')
    expect(sightFromTags({ public_transport: 'station' }, 39.4, -0.3)?.kind).toBe('station')
    expect(sightFromTags({ public_transport: 'station', station: 'bus' }, 39.4, -0.3)).toBeUndefined()
    expect(sightFromTags({ public_transport: 'station', amenity: 'bus_station' }, 39.4, -0.3)).toBeUndefined()
    expect(sightFromTags({ railway: 'tram_stop' }, 39.4, -0.3)).toBeUndefined()
  })
  it('appends the kinds, so stored indexes keep their meaning', () => {
    expect(SIGHT_KINDS.slice(0, 12)).toEqual(['university', 'school', 'hospital', 'church', 'mosque', 'synagogue', 'temple', 'townHall', 'tower', 'arch', 'statue', 'fountain'])
    expect(SIGHT_KINDS.slice(12)).toEqual(['station', 'halt'])
  })
})

describe('station linking', () => {
  const ring = [39.4667, -0.3775, 39.4667, -0.3765, 39.4650, -0.3765, 39.4650, -0.3775]
  const footprint: Ground = { kind: 'station', mode: 'footprint', ring }
  it('links a station to the building that holds its point, or lies a metre or two off it', () => {
    const inside = linkSights([{ kind: 'station', lat: 39.4660, lon: -0.3770 }], [footprint])
    expect(inside[0]!.area?.mode).toBe('footprint')
    const justOff = linkSights([{ kind: 'station', lat: 39.46671, lon: -0.3770 }], [footprint])
    expect(justOff[0]!.area?.mode).toBe('footprint')
    const far = linkSights([{ kind: 'station', lat: 39.4700, lon: -0.3770 }], [footprint])
    expect(far[0]!.area).toBeUndefined()
  })
  it('joins the pieces of a hall cut by the tile edge, and never gives a halt an area', () => {
    const left: Ground = { kind: 'station', mode: 'footprint', ring: [39.4667, -0.3775, 39.4667, -0.3770, 39.4650, -0.3770, 39.4650, -0.3775] }
    const right: Ground = { kind: 'station', mode: 'footprint', ring: [39.4667, -0.3770, 39.4667, -0.3765, 39.4650, -0.3765, 39.4650, -0.3770] }
    const linked = linkSights([{ kind: 'station', lat: 39.4660, lon: -0.3772 }], [left, right])
    expect(linked[0]!.area?.rings).toHaveLength(2)
    expect(linkSights([{ kind: 'halt', lat: 39.4660, lon: -0.3770 }], [{ ...footprint, kind: 'halt' }])[0]!.area).toBeUndefined()
  })
})

describe('the station map', () => {
  // A hall of 24 × 14 tiles with five parallel tracks running east to west through its southern half.
  const tracks = [0, 1, 2, 3, 4].map((k) => rail([2, 40.3 + k * 2.2], [78, 40.3 + k * 2.2]))
  const scene = () => world([building(20, 28, 24, 22), ...tracks])

  it('keeps every building, paving and step tile off ballast and the bed of a track', () => {
    const grid = scene()
    const c = campusOf(grid, stationMark(grid, 20, 28, 24, 22))!
    expect(c).toBeDefined()
    let built = 0
    for (let gy = c.y0; gy < c.y0 + c.h; gy++) {
      for (let gx = c.x0; gx < c.x0 + c.w; gx++) {
        const r = roleAt(c, gx, gy)
        if (r === Role.none || r === Role.platform) continue
        expect(onBallast(grid, gx, gy), `${gx},${gy}`).toBe(false)
        expect(distRail(grid, gx, gy), `${gx},${gy}`).toBeGreaterThan(RAIL_BED_TILES)
        if (isBuildingRole(r)) built++
      }
    }
    expect(built).toBeGreaterThan(40)
    expect(c.buildings.length).toBeGreaterThan(0)
  })

  it('puts the building only inside the footprint when it is big enough, and never on the route', () => {
    const grid = scene()
    const m = stationMark(grid, 20, 28, 24, 22)
    const keep = new Set<number>()
    for (let x = 20; x < 44; x++) keep.add(grid.index(x, 30))
    const c = campusOf(grid, m, keep)!
    for (let gy = c.y0; gy < c.y0 + c.h; gy++) {
      for (let gx = c.x0; gx < c.x0 + c.w; gx++) {
        if (!isBuildingRole(roleAt(c, gx, gy))) continue
        expect(gx >= 20 && gx < 44 && gy >= 28 && gy < 50, `${gx},${gy}`).toBe(true)
      }
    }
  })

  it('makes platforms of the footprint tiles one to three tiles from a track, facing it', () => {
    const grid = world([building(10, 20, 30, 30), rail([0, 34.3], [79, 34.3])])
    const c = campusOf(grid, stationMark(grid, 10, 20, 30, 30))!
    const platforms: [number, number, number][] = []
    for (let gy = c.y0; gy < c.y0 + c.h; gy++) for (let gx = c.x0; gx < c.x0 + c.w; gx++) if (roleAt(c, gx, gy) === Role.platform) platforms.push([gx, gy, c.feat[(gy - c.y0) * c.w + gx - c.x0]!])
    expect(platforms.length).toBeGreaterThan(20)
    for (const [gx, gy, f] of platforms) {
      const d = distRail(grid, gx, gy)
      expect(d).toBeGreaterThan(RAIL_BED_TILES)
      expect(d).toBeLessThanOrEqual(RAIL_SHED_TILES)
      expect(gx >= 10 && gx < 40 && gy >= 20 && gy < 50).toBe(true)
      // The rail is east to west at y = 34.3: tiles above it face south, tiles below it face north.
      expect(f).toBe(gy + 0.5 < 34.3 ? Feat.platS : Feat.platN)
    }
    // Rows 31 and 32 (2.8 and 1.8 tiles above) and 36 and 37 (2.2 and 3.2: only the first) are platforms.
    expect(roleAt(c, 20, 31)).toBe(Role.platform)
    expect(roleAt(c, 20, 32)).toBe(Role.platform)
    expect(roleAt(c, 20, 33)).toBe(Role.none)
    expect(roleAt(c, 20, 34)).toBe(Role.none)
    expect(roleAt(c, 20, 36)).toBe(Role.platform)
  })

  it('grows a tiny footprint to the station minimum on free ground, never over tracks or ballast', () => {
    const grid = world([building(30, 20, 3, 3), rail([0, 31.3], [79, 31.3]), { kind: 'park', sub: 'ballast', pts: rectPts(0, 29, 80, 6), area: true }])
    const c = campusOf(grid, stationMark(grid, 30, 20, 3, 3))!
    let n = 0
    for (let gy = c.y0; gy < c.y0 + c.h; gy++) {
      for (let gx = c.x0; gx < c.x0 + c.w; gx++) {
        const r = roleAt(c, gx, gy)
        if (r === Role.none || r === Role.platform) continue
        expect(onBallast(grid, gx, gy)).toBe(false)
        if (isBuildingRole(r)) n++
      }
    }
    expect(MIN_FOOTPRINT_TILES.station).toBe(40)
    expect(n).toBeGreaterThanOrEqual(30)
  })

  it('property (any footprint over any tracks): no building on rail ground, roles only in the area, a door when the building is big', () => {
    const arb = fc.record({ x: fc.integer({ min: 10, max: 40 }), y: fc.integer({ min: 10, max: 40 }), w: fc.integer({ min: 2, max: 30 }), h: fc.integer({ min: 2, max: 24 }), ry: fc.integer({ min: 12, max: 60 }), tilt: fc.integer({ min: -8, max: 8 }) })
    fc.assert(
      fc.property(arb, ({ x, y, w, h, ry, tilt }) => {
        const grid = world([building(x, y, w, h), rail([0, ry + 0.3], [79, ry + 0.3 + tilt]), rail([0, ry + 2.7], [79, ry + 2.7 + tilt])])
        const c = campusOf(grid, stationMark(grid, x, y, w, h))
        if (!c) return
        // Tiles of the footprint that are not railway ground: when there are enough, the building needs no growth.
        let free = 0
        for (let gy = y; gy < y + h; gy++) for (let gx = x; gx < x + w; gx++) if (!onBallast(grid, gx, gy) && distRail(grid, gx, gy) > RAIL_BED_TILES) free++
        for (let gy = c.y0; gy < c.y0 + c.h; gy++) {
          for (let gx = c.x0; gx < c.x0 + c.w; gx++) {
            const r = roleAt(c, gx, gy)
            if (r === Role.none) continue
            if (r === Role.platform) {
              const d = distRail(grid, gx, gy)
              expect(d > RAIL_BED_TILES && d <= RAIL_SHED_TILES).toBe(true)
              continue
            }
            expect(onBallast(grid, gx, gy)).toBe(false)
            expect(distRail(grid, gx, gy)).toBeGreaterThan(RAIL_BED_TILES)
            if (isBuildingRole(r) && free >= 40) expect(gx >= x && gx < x + w && gy >= y && gy < y + h).toBe(true)
          }
        }
      }),
      { numRuns: 60 },
    )
  })
})

describe('station art', () => {
  let restore: () => void
  beforeEach(() => {
    restore = installSoftCanvas()
    // The software canvas draws the unrotated (south-facing) art; the quarter turns of the real canvas are no-ops here.
    const proto = SoftContext.prototype as unknown as Record<string, unknown>
    proto.translate ??= () => {}
    proto.rotate ??= () => {}
  })
  afterEach(() => restore())

  const px = (c: HTMLCanvasElement | undefined, x: number, y: number) => (c as unknown as SoftCanvas).pixel(x, y)
  it('draws a tile for every role of the map, whatever the size or shape of the footprint, and nothing for none', () => {
    fc.assert(
      fc.property(fc.record({ x: fc.integer({ min: 8, max: 40 }), y: fc.integer({ min: 8, max: 40 }), w: fc.integer({ min: 2, max: 32 }), h: fc.integer({ min: 2, max: 26 }) }), ({ x, y, w, h }) => {
        const grid = world([building(x, y, w, h), rail([0, y + h * 0.6], [79, y + h * 0.6 + 3])])
        const c = campusOf(grid, stationMark(grid, x, y, w, h))
        if (!c) return
        for (let gy = c.y0; gy < c.y0 + c.h; gy++) {
          for (let gx = c.x0; gx < c.x0 + c.w; gx++) {
            const role = roleAt(c, gx, gy)
            const k = (gy - c.y0) * c.w + gx - c.x0
            const b = c.buildings[c.group[k]!]
            let mask = 0
            if (isBuildingRole(role)) mask = (isBuildingRole(roleAt(c, gx, gy - 1)) ? 1 : 0) | (isBuildingRole(roleAt(c, gx + 1, gy)) ? 2 : 0) | (isBuildingRole(roleAt(c, gx, gy + 1)) ? 4 : 0) | (isBuildingRole(roleAt(c, gx - 1, gy)) ? 8 : 0)
            const tile = campusTile('station', b?.variant ?? 0, role, mask, c.feat[k]!, gx, gy, b?.storeys ?? 1)
            if (role === Role.none) expect(tile).toBeUndefined()
            else expect(tile, `role ${role}`).toBeDefined()
          }
        }
      }),
      { numRuns: 25 },
    )
  })

  it('looks like a station: a vault roof with ribs and a glass band, a brick marquee over the doors, a canopy over the platform', () => {
    const s = CAMPUS_STYLE.station
    expect(s.pattern).toBe('vault')
    expect(VARIANTS.station.length).toBe(3)
    expect(new Set(VARIANTS.station.map((_, i) => styleFor('station', i).roof)).size).toBe(3)
    const roof = campusTile('station', 0, Role.roof, 15, Feat.none, 1, 1)
    expect(px(roof, 0, 3)).toBe(`${s.roofDark}ff`)
    expect(px(roof, 2, 7)).toBe(`${s.roofB}ff`)
    const door = campusTile('station', 0, Role.wall, 5, Feat.door, 1, 1)
    expect(px(door, 8, 3)).toBe(`${s.accent}ff`)
    const platform = campusTile('station', 0, Role.platform, 0, Feat.platS, 1, 1)
    expect(px(platform, 8, 12)).toBe('#ffd84aff')
    expect(px(platform, 3, 1)).toBe(`${s.roof}ff`)
    expect(ICONIC_FEATS.station).toContain(Feat.door)
  })

  it('lights the doors, the skylights and the platform canopy at night, and nothing else of the roof', () => {
    const door = campusTile('station', 0, Role.wall, 5, Feat.door, 1, 1, 1, true)
    expect(px(door, 5, 10)).toBe(`${CAMPUS_LIT}ff`)
    const win = campusTile('station', 0, Role.wall, 5, Feat.none, 1, 1, 1, true)
    expect([...Array(16).keys()].some((y) => [...Array(16).keys()].some((x) => px(win, x, y) === `${CAMPUS_LIT}ff`))).toBe(true)
    const platform = campusTile('station', 0, Role.platform, 0, Feat.platS, 1, 1, 1, true)
    expect(px(platform, 8, 8)).toBe(`${CAMPUS_LIT}ff`)
    expect(campusTile('station', 0, Role.roof, 15, Feat.none, 1, 1, 1, true)).toBeUndefined()
    expect(campusTile('station', 0, Role.roof, 15, Feat.skylight, 1, 1, 1, true)).toBeDefined()
  })

  it('has a crown with a lit clock face, a fixed sprite with lit windows, and a halt shelter that is small', () => {
    expect(SIGHT_CROWNS.station.rows.join('').includes('V')).toBe(true)
    expect(SIGHT_LIT_SPRITES.station.rows.join('').includes('Y')).toBe(true)
    expect(SIGHT_LIT_SPRITES.halt.rows.join('').includes('Y')).toBe(true)
    const w = SIGHT_SPRITES.halt.rows[0]!.length
    expect(w).toBeLessThan(SIGHT_SPRITES.station.rows[0]!.length)
    // No text and no real emblem: every pixel letter is in the palette.
    for (const k of ['station', 'halt'] as const) for (const ch of new Set(SIGHT_SPRITES[k].rows.join(''))) if (ch !== '.') expect(SIGHT_SPRITES[k].colors[ch], `${k} ${ch}`).toBeDefined()
  })
})

describe('fixed sprites and rails', () => {
  it('property: a halt shelter never stands on the bed of a track', () => {
    fc.assert(
      fc.property(fc.record({ x: fc.integer({ min: 20, max: 60 }), y: fc.integer({ min: 20, max: 60 }), ry: fc.integer({ min: 15, max: 65 }), tilt: fc.integer({ min: -10, max: 10 }) }), ({ x, y, ry, tilt }) => {
        const grid = world([rail([0, ry + 0.4], [79, ry + 0.4 + tilt])])
        const ll = grid.tileToLatLon(x + 0.5, y + 0.5)
        const mark: SightMark = { id: 'h', kind: 'halt', lat: ll.lat, lon: ll.lon, alongM: 0, lateralM: 0 }
        for (const p of placeSights([mark], grid, new Set())) {
          for (let j = p.y; j < p.y + p.h; j++) for (let i = p.x; i < p.x + p.w; i++) expect(distRail(grid, i, j), `${i},${j}`).toBeGreaterThan(RAIL_BED_TILES)
        }
      }),
      { numRuns: 60 },
    )
  })
})

import { describe, expect, it } from 'vitest'
import { decodeOsm, encodeOsm } from '../osm/codec.ts'
import { tileToOsm } from './omt.ts'
import { encodeMvt, px, type FixtureFeature } from './testing.ts'
import { latOf, lonOf } from './tileMath.ts'

/** What the z14 tile of València Nord holds near the station (8174/6234), as far as drawing needs it. */
const T = { z: 14, x: 8174, y: 6234 }
const line = (props: Record<string, string | number>, ...pts: [number, number][]): FixtureFeature => ({ type: 2, props, geometry: [pts] })
const rect = (props: Record<string, string | number>, x: number, y: number, w: number, h: number): FixtureFeature => ({ type: 3, props, geometry: [[[x, y], [x + w, y], [x + w, y + h], [x, y + h], [x, y]]] })
const point = (props: Record<string, string | number>, x: number, y: number): FixtureFeature => ({ type: 1, props, geometry: [[[x, y]]] })

const bytes = () =>
  encodeMvt([
    {
      name: 'transportation',
      features: [
        line({ class: 'rail', subclass: 'rail' }, [3300, 900], [2600, 2600]),
        line({ class: 'rail', subclass: 'rail', service: 'yard' }, [2900, 2200], [2800, 2900]),
        rect({ class: 'path', subclass: 'platform' }, 3200, 1000, 40, 300),
        line({ class: 'path', subclass: 'platform' }, [3100, 1000], [3100, 1300]),
        line({ class: 'minor' }, [100, 100], [1000, 100]),
      ],
    },
    { name: 'building', features: [rect({ render_height: 8 }, 3260, 782, 204, 430)] },
    { name: 'landuse', features: [rect({ class: 'railway' }, 2400, 1700, 800, 2000), rect({ class: 'residential' }, 0, 0, 4096, 4096)] },
    {
      name: 'poi',
      features: [
        point({ class: 'railway', subclass: 'station', name: 'Nord' }, 3415, 776),
        point({ class: 'railway', subclass: 'halt', name: 'Apeadero' }, 1000, 3000),
        point({ class: 'railway', subclass: 'subway', name: 'Metro' }, 2000, 500),
        point({ class: 'railway', subclass: 'tram_stop', name: 'Tram' }, 2100, 500),
        point({ class: 'bus', subclass: 'bus_stop', name: 'Bus' }, 2200, 500),
      ],
    },
  ])

describe('railway data of a vector tile (requirement 29, L16)', () => {
  const data = tileToOsm(bytes(), T)

  it('draws landuse railway as a ballast park area', () => {
    const yard = data.ways.filter((w) => w.kind === 'park' && w.sub === 'ballast')
    expect(yard).toHaveLength(1)
    expect(yard[0]!.area).toBe(true)
    // Plain residential landuse is still nothing.
    expect(data.ways.filter((w) => w.kind === 'park')).toHaveLength(1)
  })

  it('draws a platform polygon as paving that nobody walks, and ignores platform lines', () => {
    const platforms = data.ways.filter((w) => w.kind === 'path' && w.sub === 'plaza')
    expect(platforms).toHaveLength(1)
    expect(platforms[0]!.walkable).toBe(false)
    expect(platforms[0]!.area).toBe(true)
    expect(data.ways.filter((w) => w.kind === 'path')).toHaveLength(1)
    // The walking network (streets, paths) is what it was: one street.
    expect(data.ways.filter((w) => w.walkable)).toHaveLength(1)
    expect(data.ways.filter((w) => w.kind === 'rail')).toHaveLength(2)
  })

  it('reads stations and halts as sights, and not metro entrances, tram stops or bus stops', () => {
    expect((data.sights ?? []).map((s) => [s.kind, s.name]).sort()).toEqual([['halt', 'Apeadero'], ['station', 'Nord']])
  })

  it('links a station to the hall building next to its point (1.4 m off) and keeps a halt as a point', () => {
    const footprints = (data.grounds ?? []).filter((g) => g.mode === 'footprint')
    expect(footprints.map((g) => g.kind)).toEqual(['station'])
    const [la, lo] = px(T, (data.sights ?? []).find((s) => s.kind === 'station')!.lat, (data.sights ?? []).find((s) => s.kind === 'station')!.lon)
    expect(Math.abs(la - 3415)).toBeLessThan(2)
    expect(Math.abs(lo - 776)).toBeLessThan(2)
    expect(footprints[0]!.ring.length).toBeGreaterThanOrEqual(8)
    expect(latOf(T.y, T.z)).toBeGreaterThan(footprints[0]!.ring[0]!)
    expect(lonOf(T.x, T.z)).toBeLessThan(footprints[0]!.ring[1]!)
  })

  it('survives the compact codec with the new kinds', () => {
    const back = decodeOsm(encodeOsm(data))
    expect(back.sights?.map((s) => s.kind).sort()).toEqual(['halt', 'station'])
    expect(back.ways.filter((w) => w.sub === 'ballast')).toHaveLength(1)
    expect(back.grounds?.map((g) => g.kind)).toEqual(['station'])
  })
})

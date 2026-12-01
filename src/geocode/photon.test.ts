import { describe, expect, it } from 'vitest'
import fc from 'fast-check'
import { buildPhotonUrl, formatLabel, parsePhoton, withinRange } from './photon.ts'

const START = { lat: 39.4699, lon: -0.3763 }

describe('buildPhotonUrl', () => {
  it('asks Photon with the bias, the limit and the language', () => {
    const url = new URL(buildPhotonUrl('Mercado Central', START, 'es'))
    expect(url.origin + url.pathname).toBe('https://photon.komoot.io/api/')
    expect(url.searchParams.get('q')).toBe('Mercado Central')
    expect(url.searchParams.get('lat')).toBe('39.4699')
    expect(url.searchParams.get('lon')).toBe('-0.3763')
    expect(url.searchParams.get('limit')).toBe('5')
    expect(url.searchParams.has('lang')).toBe(false)
  })

  it('sends lang=en for English only: Photon answers 400 to lang=es (default, de, en, fr are supported)', () => {
    expect(new URL(buildPhotonUrl('mercado', START, 'en')).searchParams.get('lang')).toBe('en')
    expect(new URL(buildPhotonUrl('mercado', START, 'es')).searchParams.has('lang')).toBe(false)
  })

  it('limits the search to a box of the planning range around the start', () => {
    const [w, s, e, n] = new URL(buildPhotonUrl('mercado', START, 'es', 10_000)).searchParams.get('bbox')!.split(',').map(Number)
    expect(s).toBeCloseTo(START.lat - 10_000 / 111_195, 3)
    expect(n).toBeCloseTo(START.lat + 10_000 / 111_195, 3)
    expect(w).toBeLessThan(START.lon)
    expect(e).toBeGreaterThan(START.lon)
    expect(new URL(buildPhotonUrl('mercado', START, 'es')).searchParams.has('bbox')).toBe(false)
  })

  it('never uses Nominatim', () => {
    expect(buildPhotonUrl('x y z', START, 'en')).not.toMatch(/nominatim/i)
  })

  it('escapes the query', () => {
    const url = new URL(buildPhotonUrl('a&b=c #d', START, 'en'))
    expect(url.searchParams.get('q')).toBe('a&b=c #d')
    expect(url.searchParams.get('b')).toBeNull()
  })
})

describe('formatLabel', () => {
  it('joins name, street with house number, and city', () => {
    expect(formatLabel({ name: 'Mercado Central', street: 'Plaza del Mercado', housenumber: '6', city: 'València' })).toBe('Mercado Central, Plaza del Mercado 6, València')
  })
  it('uses the address when there is no name', () => {
    expect(formatLabel({ street: 'Carrer de Colón', housenumber: '12', city: 'València' })).toBe('Carrer de Colón 12, València')
  })
  it('drops a house number without a street and repeated parts', () => {
    expect(formatLabel({ name: 'València', housenumber: '3', city: 'València' })).toBe('València')
    expect(formatLabel({ name: 'Calle Mayor', street: 'Calle Mayor', city: 'Burjassot' })).toBe('Calle Mayor, Burjassot')
  })
  it('gives nothing for a place with no usable text', () => {
    expect(formatLabel({})).toBeUndefined()
    expect(formatLabel({ name: '  ', city: '' })).toBeUndefined()
  })
  it('never throws and never returns blanks for any properties', () => {
    fc.assert(
      fc.property(fc.dictionary(fc.constantFrom('name', 'street', 'housenumber', 'city', 'x'), fc.oneof(fc.string(), fc.constant(undefined), fc.integer())), (props) => {
        const label = formatLabel(props as Record<string, unknown>)
        if (label !== undefined) expect(label.trim()).toBe(label)
        if (label !== undefined) expect(label.length).toBeGreaterThan(0)
      }),
    )
  })
})

describe('parsePhoton', () => {
  const feature = (lon: number, lat: number, properties: Record<string, unknown>) => ({ type: 'Feature', geometry: { type: 'Point', coordinates: [lon, lat] }, properties })

  it('reads features into suggestions, longitude first', () => {
    const out = parsePhoton({ type: 'FeatureCollection', features: [feature(-0.3789, 39.4743, { name: 'Mercado Central', city: 'València', osm_id: 1, osm_type: 'W' })] })
    expect(out).toHaveLength(1)
    expect(out[0]).toMatchObject({ label: 'Mercado Central, València', lat: 39.4743, lon: -0.3789 })
  })
  it('skips broken features and unknown shapes', () => {
    expect(parsePhoton(null)).toEqual([])
    expect(parsePhoton({})).toEqual([])
    expect(parsePhoton({ features: 'no' })).toEqual([])
    const out = parsePhoton({ features: [feature(NaN, 1, { name: 'a' }), { properties: { name: 'b' } }, feature(0, 95, { name: 'c' }), feature(-0.37, 39.47, {}), feature(-0.37, 39.47, { name: 'ok' })] })
    expect(out.map((s) => s.label)).toEqual(['ok'])
  })
  it('drops duplicates of the same label and place', () => {
    const f = feature(-0.37, 39.47, { name: 'Plaza' })
    expect(parsePhoton({ features: [f, f] })).toHaveLength(1)
  })
  it('merges the same name a few metres apart, and keeps the same name far apart', () => {
    const out = parsePhoton({ features: [feature(-0.37, 39.47, { name: 'Mercat' }), feature(-0.3701, 39.4701, { name: 'Mercat' }), feature(-0.3, 39.5, { name: 'Mercat' })] })
    expect(out).toHaveLength(2)
  })
  it('keeps at most 5', () => {
    const features = Array.from({ length: 9 }, (_, i) => feature(-0.37 + i / 1000, 39.47, { name: `P${i}` }))
    expect(parsePhoton({ features })).toHaveLength(5)
  })
})

describe('withinRange', () => {
  const near = { id: 'n', label: 'near', lat: 39.4743, lon: -0.3789 }
  const far = { id: 'f', label: 'far', lat: 39.62, lon: -0.38 }
  it('drops results farther than the range', () => {
    expect(withinRange([near, far], START, 10_000).map((s) => s.id)).toEqual(['n'])
  })
  it('keeps a result exactly inside and drops one just outside', () => {
    fc.assert(
      fc.property(fc.double({ min: -0.3, max: 0.3, noNaN: true }), fc.double({ min: -0.3, max: 0.3, noNaN: true }), (dLat, dLon) => {
        const s = { id: 'x', label: 'x', lat: START.lat + dLat, lon: START.lon + dLon }
        const kept = withinRange([s], START, 10_000).length === 1
        const dy = dLat * 111_195
        const dx = dLon * 111_195 * Math.cos((START.lat * Math.PI) / 180)
        const d = Math.hypot(dx, dy)
        if (d < 9_900) expect(kept).toBe(true)
        if (d > 10_100) expect(kept).toBe(false)
      }),
    )
  })
})

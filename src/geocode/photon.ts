import { destination, haversine, type LatLon } from '../geo/geo.ts'

/** Photon: a free geocoder without a key whose policy allows search as you type (osm-etiquette.md). Never Nominatim. */
export const PHOTON_URL = 'https://photon.komoot.io/api/'
export const MIN_CHARS = 3
export const RESULT_LIMIT = 5

export type Suggestion = { id: string; label: string; lat: number; lon: number }
export type SearchLang = 'es' | 'en'

/**
 * `bias` is the player's start; `rangeM` limits the search to the square of that half-side around it (Photon's `bbox`), so the
 * five answers are places near the player, not the five best matches of the whole country.
 * Photon answers 400 to `lang=es` (it supports default, de, en and fr), so Spanish asks for the default names, which are local.
 */
export function buildPhotonUrl(query: string, bias: LatLon, lang: SearchLang, rangeM?: number): string {
  const url = new URL(PHOTON_URL)
  url.searchParams.set('q', query)
  url.searchParams.set('lat', String(Number(bias.lat.toFixed(5))))
  url.searchParams.set('lon', String(Number(bias.lon.toFixed(5))))
  url.searchParams.set('limit', String(RESULT_LIMIT))
  if (rangeM) {
    const sw = destination(destination(bias, 180, rangeM), 270, rangeM)
    const ne = destination(destination(bias, 0, rangeM), 90, rangeM)
    url.searchParams.set('bbox', [sw.lon, sw.lat, ne.lon, ne.lat].map((n) => n.toFixed(5)).join(','))
  }
  if (lang === 'en') url.searchParams.set('lang', lang)
  return url.toString()
}

const text = (v: unknown): string => (typeof v === 'string' || typeof v === 'number' ? String(v).trim() : '')

/** "Name, Street 12, City": parts that are empty or repeat an earlier part are left out. A house number needs its street. */
export function formatLabel(props: Record<string, unknown>): string | undefined {
  const name = text(props.name)
  const street = text(props.street)
  const number = text(props.housenumber)
  const city = text(props.city)
  const address = street ? (number ? `${street} ${number}` : street) : ''
  const parts: string[] = []
  const seen = new Set<string>()
  for (const part of [name, address, city]) {
    if (!part) continue
    const key = part.toLowerCase()
    if (seen.has(key)) continue
    seen.add(key)
    parts.push(part)
  }
  return parts.length ? parts.join(', ') : undefined
}

/** Photon answers GeoJSON (longitude first). Anything that does not look like a place is skipped. */
export function parsePhoton(json: unknown): Suggestion[] {
  const features = (json as { features?: unknown } | null)?.features
  if (!Array.isArray(features)) return []
  const out: Suggestion[] = []
  const seen = new Set<string>()
  for (const f of features as unknown[]) {
    const feature = f as { geometry?: { coordinates?: unknown }; properties?: Record<string, unknown> } | null
    const c = feature?.geometry?.coordinates
    if (!Array.isArray(c)) continue
    const [lon, lat] = c as unknown[]
    if (typeof lon !== 'number' || typeof lat !== 'number' || !Number.isFinite(lon) || !Number.isFinite(lat) || Math.abs(lat) > 90 || Math.abs(lon) > 180) continue
    const label = formatLabel(feature?.properties ?? {})
    if (!label) continue
    const id = `${label}|${lat.toFixed(4)},${lon.toFixed(4)}`
    // The same name twice a few steps apart (a building and its entrance) is one place to the player.
    if (seen.has(id) || out.some((o) => o.label.toLowerCase() === label.toLowerCase() && haversine(o, { lat, lon }) < 200)) continue
    seen.add(id)
    out.push({ id, label, lat, lon })
    if (out.length === RESULT_LIMIT) break
  }
  return out
}

/** Results farther (straight line) than `maxM` from `from` cannot be planned and are dropped. */
export const withinRange = (list: readonly Suggestion[], from: LatLon, maxM: number): Suggestion[] => list.filter((s) => haversine(from, s) <= maxM)

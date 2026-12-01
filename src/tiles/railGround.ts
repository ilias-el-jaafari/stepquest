/**
 * Railway ground (map-rendering requirement 29): which tiles lie on or beside above-ground tracks. Pure
 * geometry on tile coordinates; the rasterizer uses it to turn building tiles under tracks into ballast, and
 * the sights use it to keep station buildings and fixed sprites off the rails.
 */

type Pt = { x: number; y: number }

/** A building tile whose centre is this close (tiles) to a rail line is railway bed. */
export const RAIL_BED_TILES = 1
/** In a building a rail crosses (a station hall, a platform canopy, a shed), tiles this close (tiles) are railway ground. */
export const RAIL_SHED_TILES = 3

/** Slack for float noise of the lat/lon round trip: a tile at exactly the radius counts. */
const EPS = 1e-6

/** Distance (tiles) from a point to the segment ab. */
export function distanceToSegment(px: number, py: number, a: Pt, b: Pt): number {
  const vx = b.x - a.x
  const vy = b.y - a.y
  const len2 = vx * vx + vy * vy
  const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, ((px - a.x) * vx + (py - a.y) * vy) / len2))
  return Math.hypot(a.x + t * vx - px, a.y + t * vy - py)
}

/**
 * 1 where the centre of a tile of a `cols × rows` grid (offset by `x0, y0` tiles, a `w × h` window; the whole grid by default)
 * lies within `radius` tiles of a rail line. Cost follows the length of the lines times the radius, not the map.
 */
export function railMask(rails: readonly (readonly Pt[])[], cols: number, rows: number, radius: number, win: { x0: number; y0: number; w: number; h: number } = { x0: 0, y0: 0, w: cols, h: rows }): Uint8Array {
  const out = new Uint8Array(win.w * win.h)
  const r = radius + EPS
  for (const line of rails) {
    for (let i = 1; i < line.length; i++) {
      const a = line[i - 1]!
      const b = line[i]!
      if (!Number.isFinite(a.x + a.y + b.x + b.y)) continue
      const x0 = Math.max(win.x0, Math.floor(Math.min(a.x, b.x) - r - 1))
      const x1 = Math.min(win.x0 + win.w - 1, Math.ceil(Math.max(a.x, b.x) + r + 1))
      const y0 = Math.max(win.y0, Math.floor(Math.min(a.y, b.y) - r - 1))
      const y1 = Math.min(win.y0 + win.h - 1, Math.ceil(Math.max(a.y, b.y) + r + 1))
      for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) if (distanceToSegment(x + 0.5, y + 0.5, a, b) <= r) out[(y - win.y0) * win.w + (x - win.x0)] = 1
    }
  }
  return out
}

const side = (p: Pt, q: Pt, r: Pt): number => Math.sign((q.x - p.x) * (r.y - p.y) - (q.y - p.y) * (r.x - p.x))

function segmentsCross(a: Pt, b: Pt, c: Pt, d: Pt): boolean {
  return side(a, b, c) !== side(a, b, d) && side(c, d, a) !== side(c, d, b)
}

function inside(p: Pt, ring: readonly Pt[]): boolean {
  let c = false
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const a = ring[i]!
    const b = ring[j]!
    if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) c = !c
  }
  return c
}

/** Whether a rail line enters the ring: one of its points lies inside, or a segment crosses an edge. */
export function ringCrossedByRails(ring: readonly Pt[], rails: readonly (readonly Pt[])[]): boolean {
  if (ring.length < 3) return false
  let minX = Infinity
  let minY = Infinity
  let maxX = -Infinity
  let maxY = -Infinity
  for (const p of ring) {
    minX = Math.min(minX, p.x)
    maxX = Math.max(maxX, p.x)
    minY = Math.min(minY, p.y)
    maxY = Math.max(maxY, p.y)
  }
  for (const line of rails) {
    // Bounding box pre-test: most lines are nowhere near the ring.
    let lx0 = Infinity
    let ly0 = Infinity
    let lx1 = -Infinity
    let ly1 = -Infinity
    for (const p of line) {
      lx0 = Math.min(lx0, p.x)
      lx1 = Math.max(lx1, p.x)
      ly0 = Math.min(ly0, p.y)
      ly1 = Math.max(ly1, p.y)
    }
    if (lx1 < minX || lx0 > maxX || ly1 < minY || ly0 > maxY) continue
    for (let i = 0; i < line.length; i++) {
      const a = line[i]!
      if (inside(a, ring)) return true
      const b = line[i + 1]
      if (!b) continue
      for (let k = 0, j = ring.length - 1; k < ring.length; j = k++) if (segmentsCross(a, b, ring[j]!, ring[k]!)) return true
    }
  }
  return false
}

/** The rail lines whose bounding box meets the tile box `[x0, x1] × [y0, y1]`, widened by `RAIL_SHED_TILES`. */
export function railsNear(rails: readonly (readonly Pt[])[], x0: number, y0: number, x1: number, y1: number): Pt[][] {
  const m = RAIL_SHED_TILES + 1
  return rails.filter((line) => {
    let lx0 = Infinity
    let ly0 = Infinity
    let lx1 = -Infinity
    let ly1 = -Infinity
    for (const p of line) {
      lx0 = Math.min(lx0, p.x)
      lx1 = Math.max(lx1, p.x)
      ly0 = Math.min(ly0, p.y)
      ly1 = Math.max(ly1, p.y)
    }
    return lx1 >= x0 - m && lx0 <= x1 + m && ly1 >= y0 - m && ly0 <= y1 + m
  }) as Pt[][]
}

/** The nearest point of the rail lines to (px, py): its distance and the vector from the point to it, or undefined with no lines. */
export function nearestOnRails(rails: readonly (readonly Pt[])[], px: number, py: number): { d: number; dx: number; dy: number } | undefined {
  let best: { d: number; dx: number; dy: number } | undefined
  for (const line of rails) {
    for (let i = 1; i < line.length; i++) {
      const a = line[i - 1]!
      const b = line[i]!
      const vx = b.x - a.x
      const vy = b.y - a.y
      const len2 = vx * vx + vy * vy
      const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, ((px - a.x) * vx + (py - a.y) * vy) / len2))
      const dx = a.x + t * vx - px
      const dy = a.y + t * vy - py
      const d = Math.hypot(dx, dy)
      if (!best || d < best.d) best = { d, dx, dy }
    }
  }
  return best
}

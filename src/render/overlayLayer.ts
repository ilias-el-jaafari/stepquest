import type { LatLon } from '../geo/geo.ts'
import type { Route } from '../routing/planner.ts'
import { cumulativeDistances } from '../routing/checkpoints.ts'
import type { TileGrid } from '../tiles/grid.ts'
import { drawBubble, type Anchor } from './bubble.ts'
import type { Lighting } from './daylight.ts'
import { makeCanvas, nowMs, prefersReducedMotion, releaseCanvas } from './env.ts'
import { FootprintLayer } from './footprintLayer.ts'
import type { LightingLayer } from './lightingLayer.ts'
import { WALKER_RGB } from './lights.ts'
import { P } from './palette.ts'
import { routeCells, smoothPolyline } from './routePath.ts'
import { CHECKPOINT, FINISH_FLAG, PENDING_PIN, facingFrom, paintSprite, START_MAT, walkFrame, WALKER, type Facing, type Sprite } from './sprites.ts'
import { artUnit, drawAvoided } from './streetMarks.ts'
import { screenX, screenY, type View } from './view.ts'
import { WalkerMotion } from './walkerMotion.ts'
import { RouteLine, RouteWalker } from './routeWalker.ts'
import { ghostAlongM, type PacerPlan } from '../ghost/pacer.ts'
import { pickSide, sideOffset, sideFade, type Side } from '../ghost/side.ts'
import { ghostBob, ghostPhase, ghostSprite, type GhostPose } from '../ghost/art.ts'

/** `pending` is a destination the walker has not confirmed yet (routing requirement 18). */
export type Markers = { start?: LatLon; end?: LatLon; pending?: LatLon }

/** The parts of a route the renderer draws (planner routes and saved quests both fit). */
export type RouteShape = Pick<Route, 'points' | 'checkpoints'>

/** Live quest overlay: where the walker is and how far they got. */
export type QuestOverlay = {
  player: LatLon | undefined
  accuracyM: number | undefined
  collected: number
  alongM: number
  /** Walked stretches of earlier routes (before a reroute), drawn as walked footprints. */
  walkedBefore?: readonly (readonly LatLon[])[]
  /** Simulated walk: the hero's real speed in m/s (walking speed times time scale). Absent for real GPS. */
  simMps?: number
  /** Real GPS: the hero is off the route line and is drawn where the fix is. */
  offRoute?: boolean
}

/**
 * The guide ghost that paces the walk. It is set apart from the hero (`setGhost`, task 94): nothing on Wisp's
 * side (its pose, its clock pausing, a rebase) may reach the hero's motion.
 */
export type GhostOverlay = { plan: PacerPlan; pose: GhostPose }

const sameSpot = (a: LatLon | undefined, b: LatLon | undefined) => a === b || (a !== undefined && b !== undefined && a.lat === b.lat && a.lon === b.lon)

export const PICKUP_MS = 900
/** Wisp is drawn this much larger than a tile sprite, so it reads next to the hero. */
export const GHOST_SCALE = 1.5

type TilePts = { x: number; y: number }[]

/**
 * Everything drawn over the tinted map: avoided-street tape, the footprint route, numbered gems,
 * start mat, finish flag, the walker with its glow, accuracy halo and speech bubble, and the pickup
 * sparkles. Route and walker keep their full colours at night because they come after the tint.
 */
type GhostPlace = { sx: number; sy: number; size: number; dx: number; dy: number; left: boolean; reduced: boolean; along: number; totalM: number; pose: GhostPose; box: { x: number; y: number; w: number; h: number } }

/** Wisp is placed beside the hero using the route heading over this many metres either side of it. */
const SIDE_HEADING_M = 4
type Box = { x: number; y: number; w: number; h: number }

export class OverlayLayer {
  private route: RouteShape | undefined
  private readonly trail = new FootprintLayer()
  private walked: FootprintLayer[] = []
  private walkedSource: QuestOverlay['walkedBefore']
  /** Avoided streets in tile coordinates. */
  private avoided: TilePts[] = []
  private markers: Markers = {}
  private quest: QuestOverlay | undefined
  private ghost: GhostOverlay | undefined
  /** Which side of the route Wisp is drawn on while beside the hero: +1 left of travel (G11). */
  private ghostSide: Side = 1
  private lastBoxes: { hero: Box; ghost: Box | undefined } | undefined
  private bubble: string | undefined
  private pickups: { point: LatLon; t0: number }[] = []
  private walkerSprites: Record<Facing, Sprite[]> = WALKER
  private readonly sprites = new Map<Sprite, HTMLCanvasElement>()
  readonly walker = new WalkerMotion()
  /** The hero's progress along the route (monotonic; constant pace in a simulation). */
  private readonly routed = new RouteWalker()
  private line: RouteLine | undefined
  /** Shown progress carried over from a previous map for the next `setRoute` of that route. */
  private resume: { route: RouteShape; alongM: number } | undefined
  private facing: Facing = 'down'
  private placedAt = NaN
  private placedValue: { x: number; y: number; moving: boolean; facing: Facing } | undefined

  private readonly grid: TileGrid
  private readonly lighting: LightingLayer

  constructor(grid: TileGrid, lighting: LightingLayer) {
    this.grid = grid
    this.lighting = lighting
  }

  setRoute(route: RouteShape | undefined): void {
    // The same route again (a re-render): nothing to redo, and the hero keeps its shown progress (6a.4 d).
    if (route === this.route && route !== undefined) return
    const resume = this.resume
    this.resume = undefined
    this.route = route
    const cells = route ? routeCells(route.points.map((p) => this.grid.toTileXY(p)), cumulativeDistances(route.points)) : []
    this.trail.setLine(smoothPolyline(cells))
    const total = route ? (cumulativeDistances(route.points).at(-1) ?? 0) : 0
    this.line = route && route.points.length > 1 ? new RouteLine(route.points.map((p) => this.grid.toTileXY(p)), total) : undefined
    this.routed.setLine(this.line)
    // A rebuilt map shows the same route: the hero starts where the old map showed it, not back at the fix.
    if (resume && resume.route === route) this.routed.resumeAt(resume.alongM)
    this.placedAt = NaN
  }

  /** The hero's shown progress on the current route, to hand to a rebuilt map (`resumeHero`); undefined off the line or outside a quest. */
  heroCarry(now: number): { route: RouteShape; alongM: number } | undefined {
    const alongM = this.heroAlongM(now)
    return this.route && alongM !== undefined ? { route: this.route, alongM } : undefined
  }

  /** Before `setRoute` on a new layer: if that route is `carry.route`, the hero resumes at `carry.alongM` (requirement 6a.4 d). */
  resumeHero(carry: { route: RouteShape; alongM: number } | undefined): void {
    this.resume = carry
  }

  /** Streets on the user's avoid list, drawn as hazard tape under the route. */
  setAvoided(lines: readonly (readonly LatLon[])[]): void {
    this.avoided = lines.filter((l) => l.length > 0).map((l) => l.map((p) => this.grid.toTileXY(p)))
  }

  /** Dress the walker (sprites for the four directions). */
  setWalker(sprites: Record<Facing, Sprite[]>): void {
    if (sprites === this.walkerSprites) return
    for (const frames of Object.values(this.walkerSprites)) {
      for (const f of frames) {
        const c = this.sprites.get(f)
        if (c) releaseCanvas(c)
        this.sprites.delete(f)
      }
    }
    this.walkerSprites = sprites
  }

  setMarkers(markers: Markers): void {
    this.markers = markers
  }

  setBubble(text: string | undefined): boolean {
    if (text === this.bubble) return false
    this.bubble = text
    return true
  }

  /** The hero's and Wisp's sprite boxes (device px) as drawn in the last frame, for hit tests and tests. */
  boxes(): { hero: Box; ghost: Box | undefined } | undefined {
    return this.lastBoxes
  }

  /** Wisp, or none. Only stored for the next frame: it never touches the hero (ghost-guide G9). */
  setGhost(ghost: GhostOverlay | undefined): void {
    this.ghost = ghost
  }

  setQuest(quest: QuestOverlay | undefined): void {
    const prev = this.quest?.player
    if (quest?.walkedBefore !== this.walkedSource) {
      this.walkedSource = quest?.walkedBefore
      this.walked = (quest?.walkedBefore ?? [])
        .filter((l) => l.length > 1)
        .map((l) => {
          const layer = new FootprintLayer()
          layer.setLine(smoothPolyline(routeCells(l.map((p) => this.grid.toTileXY(p)), cumulativeDistances([...l]))))
          return layer
        })
    }
    // The same fix again (a re-render, a streamed frame): keep the hero's glide as it is. Re-aiming it at the
    // old fix cut its speed and pulled its target back, so the hero stood still until a later fix (task 94).
    const sameFix = quest !== undefined && this.quest !== undefined && sameSpot(quest.player, prev) && quest.alongM === this.quest.alongM
    if (sameFix) {
      this.quest = quest
      this.routed.setSim(quest.simMps)
      // A walker that has not started on this line yet (a new route set in between) starts on this fix.
      if (quest.player && this.routed.shownM === undefined) this.routed.observe(quest.alongM, nowMs())
      this.placedAt = NaN
      return
    }
    this.quest = quest
    this.routed.setSim(quest?.simMps)
    if (quest?.player) this.routed.observe(quest.alongM, nowMs())
    this.placedAt = NaN
    const next = quest?.player
    if (next) this.walker.moveTo(this.grid.toTileXY(next), prev ? this.grid.toTileXY(prev) : undefined, nowMs(), prefersReducedMotion())
  }

  /**
   * The hero's progress along the route as shown at `now`, metres (what the player sees); undefined outside a
   * quest or while a real-GPS hero is drawn off the line. Wisp's gap is measured from it (ghost-guide G6.5).
   */
  heroAlongM(now: number): number | undefined {
    const q = this.quest
    if (!q?.player || (q.offRoute && !this.routed.isSim)) return undefined
    this.placed(now)
    return this.routed.shownM
  }

  /** Where the walker is shown at `now` (tile units) while a quest runs; undefined outside one. */
  walkerTile(now: number): { x: number; y: number } | undefined {
    return this.placed(now)
  }

  /** The hero as shown at `now`: on the route line (constant pace in a simulation, never back with GPS) or at the fix when off it. */
  private placed(now: number): { x: number; y: number; moving: boolean; facing: Facing } | undefined {
    const q = this.quest
    if (!q?.player) return undefined
    if (now === this.placedAt) return this.placedValue
    const reduced = prefersReducedMotion()
    const glide = this.walker.position(now)
    const sim = this.routed.isSim
    let out: { x: number; y: number; moving: boolean; facing: Facing } | undefined
    if (sim || !q.offRoute) {
      const r = this.routed.at(now, glide)
      if (r) {
        this.facing = facingFrom(r.dx, r.dy, this.facing, 1e-6)
        out = { x: r.x, y: r.y, moving: !reduced && (sim ? r.moving : r.moving || this.walker.isWalking(now, reduced)), facing: this.facing }
      }
    }
    if (!out && glide) out = { x: glide.x, y: glide.y, moving: this.walker.isWalking(now, reduced), facing: this.walker.facing }
    this.placedAt = now
    this.placedValue = out
    return out
  }

  /** Start the sparkle animation for a collected checkpoint. */
  pickup(point: LatLon): void {
    this.pickups.push({ point, t0: nowMs() })
  }

  private sprite(sprite: Sprite): HTMLCanvasElement {
    let c = this.sprites.get(sprite)
    if (!c) {
      c = makeCanvas(16, 16)
      paintSprite(c.getContext('2d')!, sprite, 0, 0)
      this.sprites.set(sprite, c)
    }
    return c
  }

  /** Draw avoided tape, route, gems, walker, bubble and pickups. Returns true when another frame is needed. */
  draw(ctx: CanvasRenderingContext2D, v: View, light: Lighting, now: number = nowMs()): boolean {
    let animating = false
    if (this.avoided.length) drawAvoided(ctx, v, this.avoided)

    // Route: red pixel footprints along the path (faded behind the hero, bright ahead).
    if (!this.trail.isEmpty || this.walked.length) {
      const px = artUnit(v)
      // Walked stretches of routes left behind by a reroute: all walked, under the current route.
      for (const layer of this.walked) layer.drawWalked(ctx, v, px)
      // Faded where the hero's shown progress has passed (not the last fix: the sprite glides ahead of it).
      this.trail.draw(ctx, v, px, this.heroAlongM(now) ?? this.quest?.alongM ?? -Infinity)
    }

    const spriteScale = Math.max(1, Math.round((v.zoom >= 16 ? v.zoom / 16 : 1.5) * v.dpr))
    const drawSprite = (sprite: Sprite, p: LatLon, anchorY = 0.85): Anchor => {
      const t = this.grid.toTileXY(p)
      const sx = screenX(v, t.x)
      const sy = screenY(v, t.y)
      const size = 16 * spriteScale
      if (sprite === CHECKPOINT && light.lamps > 0.02) {
        ctx.globalCompositeOperation = 'lighter'
        this.lighting.drawGlow(ctx, sx, sy - size * 0.4, 2.4, v.scale, WALKER_RGB, light.lamps * 0.8)
        ctx.globalCompositeOperation = 'source-over'
      }
      ctx.drawImage(this.sprite(sprite), Math.round(sx - size / 2), Math.round(sy - size * anchorY), size, size)
      return { x: sx, y: sy, size }
    }

    const route = this.route
    if (route) {
      const fontPx = Math.max(6, Math.round(4 * spriteScale))
      ctx.font = `${fontPx}px "Press Start 2P", monospace`
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      const collected = this.quest?.collected ?? 0
      for (const cp of route.checkpoints) {
        if (cp.isFinish || cp.index <= collected) continue
        const s = drawSprite(CHECKPOINT, cp.point)
        const label = String(cp.index)
        const ly = Math.round(s.y - s.size * 0.95)
        ctx.fillStyle = P.ink
        ctx.fillRect(Math.round(s.x - fontPx * (label.length * 0.5 + 0.4)), ly - fontPx * 0.7, Math.round(fontPx * (label.length + 0.8)), Math.round(fontPx * 1.4))
        ctx.fillStyle = P.white
        ctx.fillText(label, Math.round(s.x), ly + 1)
      }
      const last = route.checkpoints[route.checkpoints.length - 1]
      if (last) drawSprite(FINISH_FLAG, last.point, 0.9)
      const first = route.points[0]
      if (first) drawSprite(START_MAT, first, 0.75)
      const player = this.quest ? this.quest.player : first
      if (player) {
        const acc = this.quest?.accuracyM
        if (acc && acc > 4) {
          // Pixel-stepped accuracy halo.
          const t = this.grid.toTileXY(player)
          const r = Math.max(4, (acc / this.grid.metresPerTile) * v.scale)
          ctx.fillStyle = 'rgba(74, 143, 240, 0.18)'
          ctx.strokeStyle = 'rgba(44, 95, 184, 0.7)'
          ctx.lineWidth = Math.max(1, Math.round(v.dpr))
          ctx.beginPath()
          ctx.arc(Math.round(screenX(v, t.x)), Math.round(screenY(v, t.y)), r, 0, Math.PI * 2)
          ctx.fill()
          ctx.stroke()
        }
        // The ghost is drawn last, over the bubble, and the bubble steps aside from it, so Wisp is never hidden.
        const w = this.drawWalker(ctx, v, player, spriteScale, light, now)
        animating ||= w.animating
        const ghost = this.ghostPlace(v, spriteScale, now, w.at)
        this.lastBoxes = { hero: { x: w.at.x - w.at.size / 2, y: w.at.y - w.at.size, w: w.at.size, h: w.at.size }, ghost: ghost?.box }
        if (this.bubble) drawBubble(ctx, this.bubble, w.at, v.dpr, v.w, v.h, ghost?.box)
        // Not `||=`: that would skip the draw while the walker is already animating.
        if (ghost && this.drawGhost(ctx, v, light, now, ghost)) animating = true
      }
    } else {
      if (this.markers.end) drawSprite(FINISH_FLAG, this.markers.end, 0.9)
      if (this.markers.start) {
        drawSprite(START_MAT, this.markers.start, 0.75)
        const w = this.drawWalker(ctx, v, this.markers.start, spriteScale, light, now)
        animating ||= w.animating
        if (this.bubble) drawBubble(ctx, this.bubble, w.at, v.dpr, v.w, v.h)
      }
    }

    // The pending destination, over the route and the flag: a pulsing ring on its street spot, then the pin.
    const pending = this.markers.pending
    if (pending) {
      const t = this.grid.toTileXY(pending)
      const sx = Math.round(screenX(v, t.x))
      const sy = Math.round(screenY(v, t.y))
      const phase = Math.floor(now / 250) % 4
      const unit = Math.max(1, Math.round(spriteScale))
      const r = (4 + phase * 2) * unit
      ctx.lineWidth = unit * 2
      ctx.strokeStyle = P.ink
      ctx.strokeRect(sx - r - unit, sy - r - unit, (r + unit) * 2, (r + unit) * 2)
      ctx.lineWidth = unit
      ctx.strokeStyle = '#ffd84a'
      ctx.strokeRect(sx - r, sy - r, r * 2, r * 2)
      drawSprite(PENDING_PIN, pending, 0.8)
      animating = true
    }

    // Pickup animation: the gem jumps up and bursts into stepped sparkles.
    if (this.pickups.some((p) => now - p.t0 >= PICKUP_MS)) this.pickups = this.pickups.filter((p) => now - p.t0 < PICKUP_MS)
    for (const p of this.pickups) {
      const k = (now - p.t0) / PICKUP_MS
      const t = this.grid.toTileXY(p.point)
      const sx = screenX(v, t.x)
      const sy = screenY(v, t.y)
      const unit = spriteScale
      const rise = Math.round(Math.sin(Math.min(1, k * 1.4) * Math.PI) * 14) * unit
      if (k < 0.6) {
        const size = 16 * unit
        ctx.drawImage(this.sprite(CHECKPOINT), Math.round(sx - size / 2), Math.round(sy - size - rise), size, size)
      }
      const spread = Math.round(k * 18) * unit
      ctx.fillStyle = Math.floor(k * 10) % 2 ? P.routeGlow : P.white
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2
        const px = Math.round(sx + Math.cos(a) * spread)
        const py = Math.round(sy - 8 * unit + Math.sin(a) * spread)
        const d = Math.max(1, Math.round((1 - k) * 3)) * unit
        ctx.fillRect(px - d / 2, py - d / 2, d, d)
      }
    }
    return animating || this.pickups.length > 0
  }

  private drawWalker(ctx: CanvasRenderingContext2D, v: View, p: LatLon, spriteScale: number, light: Lighting, now: number): { at: Anchor; animating: boolean } {
    const target = this.grid.toTileXY(p)
    // Outside a quest (planning screen) the walker just stands at the start.
    const shown = this.placed(now)
    const pos = shown ?? target
    const moving = shown?.moving ?? false
    const frames = this.walkerSprites[shown ? shown.facing : 'down']
    const sprite = frames[walkFrame(now, moving)] ?? frames[0]!
    const sx = screenX(v, pos.x)
    const sy = screenY(v, pos.y)
    const size = 16 * spriteScale
    // A small lantern glow keeps the walker clear of the dark.
    if (light.lamps > 0.02) {
      ctx.globalCompositeOperation = 'lighter'
      this.lighting.drawGlow(ctx, sx, sy - size * 0.4, 4, v.scale, WALKER_RGB, light.lamps * 0.9)
      ctx.globalCompositeOperation = 'source-over'
    }
    ctx.drawImage(this.sprite(sprite), Math.round(sx - size / 2), Math.round(sy - size), size, size)
    return { at: { x: sx, y: sy, size }, animating: moving || (shown !== undefined && (this.routed.isMoving(now) || this.walker.isTweening(now))) }
  }

  /** Where the guide ghost is this frame (device px) and the box it covers; undefined without a ghost or a route line. */
  private ghostPlace(v: View, spriteScale: number, now: number, hero: Anchor): GhostPlace | undefined {
    const g = this.ghost
    const line = this.line
    if (!g || !line) return undefined
    const reduced = prefersReducedMotion()
    const along = ghostAlongM(g.plan, now, line.totalM)
    const at = line.pointAt(along)
    const size = 16 * spriteScale * GHOST_SCALE
    const bob = ghostBob(now, reduced) * spriteScale
    // Slightly ahead of the ground, as if floating.
    const lift = Math.round(size * 0.12)
    // Beside the hero while the two are close (G11): a draw offset only, from the gap and the route heading.
    const gap = (this.heroAlongM(now) ?? this.quest?.alongM ?? Infinity) - along
    let ox = 0
    let oy = 0
    if (sideFade(gap) === 0) this.ghostSide = 1
    else {
      const a = line.pointAt(Math.max(0, along - SIDE_HEADING_M))
      const b = line.pointAt(Math.min(line.totalM, along + SIDE_HEADING_M))
      let hx = (b.x - a.x) * v.scale
      let hy = (b.y - a.y) * v.scale
      if (Math.hypot(hx, hy) < 1e-9) {
        hx = at.dx
        hy = at.dy
      }
      const input = { gapM: gap, dirX: hx, dirY: hy, side: this.ghostSide, heroSize: hero.size, wispSize: size, lift, bob: spriteScale }
      const px = screenX(v, at.x)
      const py = screenY(v, at.y)
      const fits = (side: Side, slack: number): boolean => {
        const o = sideOffset({ ...input, side })
        const x = px + o.x - size / 2
        const y = py + o.y - size - lift
        return x >= slack && y >= slack && x + size <= v.w - slack && y + size <= v.h - slack
      }
      this.ghostSide = pickSide(this.ghostSide, fits, hero.size / 2)
      const o = sideOffset({ ...input, side: this.ghostSide })
      ox = o.x
      oy = o.y
    }
    const sx = screenX(v, at.x) + ox
    const sy = screenY(v, at.y) + oy
    const dx = Math.round(sx - size / 2)
    const dy = Math.round(sy - size - lift - bob)
    return { sx, sy, size, dx, dy, left: at.dx < 0, reduced, along, totalM: line.totalM, pose: g.pose, box: { x: dx, y: dy, w: size, h: size } }
  }

  /** The guide ghost on the route, a little ahead of the pace point. Only sprite blits and one glow. Returns true while it moves or bobs. */
  private drawGhost(ctx: CanvasRenderingContext2D, v: View, light: Lighting, now: number, p: GhostPlace): boolean {
    const { sx, sy, size, dx, dy, left, reduced } = p
    const sprite = this.sprite(ghostSprite(p.pose, reduced ? 0 : ghostPhase(now)))
    if (light.lamps > 0.02) {
      ctx.globalCompositeOperation = 'lighter'
      this.lighting.drawGlow(ctx, sx, sy - size * 0.5, 5 * GHOST_SCALE, v.scale, WALKER_RGB, light.lamps * 0.5)
      ctx.globalCompositeOperation = 'source-over'
    }
    if (left) {
      ctx.save()
      ctx.translate(dx + size, dy)
      ctx.scale(-1, 1)
      ctx.drawImage(sprite, 0, 0, size, size)
      ctx.restore()
    } else ctx.drawImage(sprite, dx, dy, size, size)
    // Keep drawing while the pace point moves (it always does until the finish) or the ghost bobs.
    return !reduced || p.along < p.totalM
  }

  dispose(): void {
    for (const c of this.sprites.values()) releaseCanvas(c)
    this.sprites.clear()
  }
}

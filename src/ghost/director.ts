import type { SightMark } from '../sights/types.ts'
import type { PlainKey } from '../i18n/en.ts'
import type { Phase } from '../render/daylight.ts'
import type { GhostPose } from './art.ts'
import type { PacerStatus } from './pacer.ts'

/** One thing the ghost says: a dictionary key (no placeholders), how it poses and how long the bubble stays. */
export type SightNamedKey = 'ghost.sightNamed.university' | 'ghost.sightNamed.school' | 'ghost.sightNamed.hospital' | 'ghost.sightNamed.monument'
export type GhostLine = { key: PlainKey | SightNamedKey; pose: GhostPose; ms: number; /** The place's name, for the `{name}` of a sight line. */ name?: string }

const CHECKPOINT_KEYS = ['ghost.cp.1', 'ghost.cp.2', 'ghost.cp.3', 'ghost.cp.4', 'ghost.cp.5'] as const

/** The comment for gem `index` of `total` (the finish counts as the last one). Varies by quest seed, never repeats back to back. */
export function checkpointLine(index: number, total: number, seed: number): GhostLine {
  if (index >= total) return finishLine()
  if (index === total - 1) return { key: 'ghost.cpLast', pose: 'float', ms: 3600 }
  const i = (Math.abs(Math.trunc(seed)) + index) % CHECKPOINT_KEYS.length
  return { key: CHECKPOINT_KEYS[i]!, pose: 'float', ms: 3400 }
}

export function finishLine(): GhostLine {
  return { key: 'ghost.finish', pose: 'happy', ms: 6000 }
}

/** The friendly scare after dusk: a quick "Boo!" pop, then the lit way. A soft jingle goes with it (`scare` in `audio/sfx.ts`, on the effects channel); reduced motion only drops the pop. */
export const NIGHT_LINES: readonly GhostLine[] = [
  { key: 'ghost.boo', pose: 'boo', ms: 1500 },
  { key: 'ghost.lit', pose: 'float', ms: 4200 },
]

/** The scare happens once per quest, the first time the light is dusk or night. */
export function shouldScare(phase: Phase, alreadyScared: boolean): boolean {
  return !alreadyScared && (phase === 'dusk' || phase === 'night')
}

/** Sight kinds whose line names the place when the data has a name. */
const NAMED_SIGHT: Record<string, 'university' | 'school' | 'hospital' | 'monument'> = {
  university: 'university',
  school: 'school',
  hospital: 'hospital',
  tower: 'monument',
  arch: 'monument',
  statue: 'monument',
  fountain: 'monument',
}
/** A name is cut to this many characters so the bubble stays short. */
export const SIGHT_NAME_MAX = 22

/** What Wisp says about a sight the hero passes: a keyed line, with the name when there is one to say. */
export function sightLine(mark: Pick<SightMark, 'kind' | 'name'>): GhostLine {
  const named = NAMED_SIGHT[mark.kind]
  if (named && mark.name) {
    const name = mark.name.length > SIGHT_NAME_MAX ? `${mark.name.slice(0, SIGHT_NAME_MAX - 1).trimEnd()}…` : mark.name
    return { key: `ghost.sightNamed.${named}`, pose: 'float', ms: 4200, name }
  }
  return { key: `ghost.sight.${mark.kind}`, pose: 'float', ms: 3800 }
}

/** At least this long between two lines about sights, so a street of schools is not chatter. */
export const SIGHT_GAP_MS = 20_000

/** Wisp's cheer when the hero overtakes it (ghost-guide G10). */
export function overtakeLine(): GhostLine {
  return { key: 'ghost.overtake', pose: 'happy', ms: 3200 }
}

/**
 * Cheer now? On the first change to "ahead" in a quest, from any other status (the warm-up included: Wisp
 * starts 6 m ahead, so a hero ahead has passed it). The status has hysteresis, so noise cannot repeat it, and
 * `cheered` makes it once per quest.
 */
export function overtakeCheer(prev: PacerStatus, next: PacerStatus, cheered: boolean): boolean {
  return !cheered && next === 'ahead' && prev !== 'ahead'
}

/**
 * Wisp's line queue (G10.4). A line that has started stays for its own `ms`; newer non-urgent lines wait
 * their turn in order and none is dropped. An urgent line (the night scare) cuts the showing line and clears the queue.
 * Pure: the caller passes the clock and schedules `advanceLines` for `since + current.ms`.
 */
export type LineQueue = { current?: GhostLine; /** When `current` started, ms. */ since: number; pending: readonly GhostLine[] }

export function enqueueLines(q: LineQueue, lines: readonly GhostLine[], urgent: boolean, now: number): LineQueue {
  if (lines.length === 0) return q
  if (urgent || !q.current) return { current: lines[0]!, since: now, pending: urgent ? lines.slice(1) : [...q.pending, ...lines.slice(1)] }
  return { ...q, pending: [...q.pending, ...lines] }
}

/** Ends the showing line when its time is up and starts the next one at that exact moment (as many as `now` has passed). */
export function advanceLines(q: LineQueue, now: number): LineQueue {
  let cur = q
  while (cur.current && now >= cur.since + cur.current.ms) {
    const end = cur.since + cur.current.ms
    const [next, ...rest] = cur.pending
    cur = next ? { current: next, since: end, pending: rest } : { since: end, pending: [] }
  }
  return cur
}

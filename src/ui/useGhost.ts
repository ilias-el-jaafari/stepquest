import { useCallback, useEffect, useRef, useState } from 'react'
import { audioEngine } from '../audio/engine.ts'
import { demoGapScript } from '../demo/script.ts'
import { announceNext } from '../sights/route.ts'
import type { SightMark } from '../sights/types.ts'
import { checkpointLine, NIGHT_LINES, overtakeCheer, overtakeLine, shouldScare, advanceLines, enqueueLines, type LineQueue, sightLine, SIGHT_GAP_MS, type GhostLine } from '../ghost/director.ts'
import { nextPacerStatus, pacerElapsedMs, pacerGapM, paceFor, pausePacer, rebasePacer, resumePacer, startPacer, START_WALK_M, type Pace, type PacerPlan, type PacerStatus } from '../ghost/pacer.ts'
import type { Phase } from '../render/daylight.ts'
import { nowMs } from '../render/env.ts'
import type { QuestState } from '../quest/quest.ts'
import type { Pickup } from './useQuestRunner.ts'

/** How often the HUD status is recomputed (the ghost itself is drawn every frame by the map). */
export const STATUS_TICK_MS = 500

export type GhostSay = GhostLine & { id: number }

type Args = {
  quest: QuestState
  pickup: Pickup | undefined
  /** Light phase of the quest's clock (the demo's day cycle, `?time=` or the real time). */
  phase: Phase
  seed: number
  /** Suggested duration of the walk, minutes, when there is one. */
  durationMin?: number
  /** The sights along the route: Wisp points each one out once, when the hero comes close. */
  sights?: readonly SightMark[]
  /** The self-playing demo: the ghost follows the scripted gap so every status shows early. */
  demo?: boolean
  /**
   * Reads the hero's progress as the map shows it, metres. The gap is measured from it, so the chip matches the
   * picture (the quest's own progress trails the smoothed fixes by a few metres); `quest.alongM` when it has none.
   */
  heroProbe?: { current: (() => number | undefined) | undefined }
}

/**
 * Whether the pacer clock runs: always in a simulated walk and the demo; in a real walk only once the hero has
 * really walked `START_WALK_M` (the odometer ignores jitter), so Wisp does not walk off while the player stands.
 */
function hasStarted(q: QuestState): boolean {
  return q.simulated || (q.lastFixAt !== undefined && q.odometer.totalM >= START_WALK_M)
}

/** The pace for a quest: from its stride, and its suggested duration when given. */
export function questPace(quest: QuestState, durationMin?: number): Pace {
  return paceFor(quest.strideM, { distanceM: quest.route.distanceM, durationMin })
}

/**
 * Everything the guide ghost does during a quest: the pacer plan (paused while the page is hidden, before
 * the first steps of a real walk and after the finish), the gap status for the HUD with hysteresis, and the
 * lines it says (gem comments, the night scare, sights and the overtake cheer; the finish is the summary's). The map draws the ghost from `plan`.
 */
export function useGhost({ quest, pickup, phase, seed, durationMin, demo, sights, heroProbe }: Args) {
  const rate = quest.simulated ? (quest.sim?.timeScale ?? 1) : 1
  const [plan, setPlan] = useState<PacerPlan>(() => {
    const p = startPacer(nowMs(), questPace(quest, durationMin), { rate, alongM: quest.alongM })
    if (demo) p.gapScript = demoGapScript(rate)
    // A real walk waits for its first steps; a finished quest has no clock at all.
    return hasStarted(quest) ? (quest.finishedAt !== undefined ? pausePacer(p, nowMs()) : p) : pausePacer(p, nowMs())
  })
  const planRef = useRef(plan)
  const questRef = useRef(quest)
  useEffect(() => {
    planRef.current = plan
    questRef.current = quest
  })
  const update = (fn: (p: PacerPlan) => PacerPlan) => setPlan((p) => fn(p))

  // The first steps of a real walk start the clock, anchored at the hero's progress then (G6.8).
  const started = hasStarted(quest)
  const finished = quest.finishedAt !== undefined
  /** True once the real walk's clock has been anchored (always for a walk that starts running). */
  const begun = useRef(started)
  /** Shows or hides the clock; the first time it may run in a real walk it is anchored at the hero. */
  const sync = useCallback(() => {
    const q = questRef.current
    if (document.hidden || q.finishedAt !== undefined || !hasStarted(q)) update((p) => pausePacer(p, nowMs()))
    else if (!begun.current) update(() => startPacer(nowMs(), questPace(q, durationMin), { rate, alongM: q.alongM }))
    else update((p) => resumePacer(p, nowMs()))
    if (!document.hidden && q.finishedAt === undefined && hasStarted(q)) begun.current = true
  }, [durationMin, rate])
  useEffect(() => {
    sync()
  }, [started, finished, sync])
  useEffect(() => {
    document.addEventListener('visibilitychange', sync)
    return () => document.removeEventListener('visibilitychange', sync)
  }, [sync])

  // The rest of the route was recalculated: the ghost keeps its gap to the hero.
  const lastRoute = useRef({ route: quest.route, along: quest.alongM })
  useEffect(() => {
    const prev = lastRoute.current
    if (prev.route !== quest.route) update((p) => rebasePacer(p, prev.along, quest.alongM))
    lastRoute.current = { route: quest.route, along: quest.alongM }
  }, [quest.route, quest.alongM])

  // Gap status with hysteresis.
  const [status, setStatus] = useState<PacerStatus>('warmup')
  /** Metres between the hero and the pace point along the route (positive: the hero is ahead of Wisp). */
  const [gapM, setGapM] = useState(0)
  useEffect(() => {
    if (finished) return
    const id = setInterval(() => {
      const now = nowMs()
      const p = planRef.current
      const q = questRef.current
      const shown = heroProbe?.current?.()
      const gap = pacerGapM(p, now, shown ?? q.alongM, q.route.distanceM)
      setGapM(Math.round(gap))
      setStatus((prev) => nextPacerStatus(prev, gap, pacerElapsedMs(p, now)))
    }, STATUS_TICK_MS)
    return () => clearInterval(id)
  }, [finished, heroProbe])

  // What the ghost says.
  const [say, setSay] = useState<GhostSay | undefined>()
  const ids = useRef(0)
  const queue = useRef<LineQueue>({ pending: [], since: 0 })
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const clear = useCallback(() => {
    clearTimeout(timer.current)
    timer.current = undefined
  }, [])
  /** Non-urgent lines wait behind a showing line; an urgent one cuts it (G10.4). Stable: it only touches refs and setState. */
  const speak = useCallback((lines: readonly GhostLine[], urgent = false) => {
    /** Shows what the queue says now and schedules the next change. */
    const apply = (next: LineQueue) => {
      const before = queue.current.current
      queue.current = next
      if (next.current === before) return
      clear()
      setSay(next.current ? { ...next.current, id: ++ids.current } : undefined)
      if (next.current) {
        const q = next
        timer.current = setTimeout(() => apply(advanceLines(queue.current, q.since + q.current!.ms)), next.current.ms)
      }
    }
    apply(enqueueLines(advanceLines(queue.current, nowMs()), lines, urgent, nowMs()))
  }, [clear])
  useEffect(() => clear, [clear])

  const lastPickup = useRef(pickup?.n ?? 0)
  useEffect(() => {
    if (!pickup || pickup.n === lastPickup.current) return
    lastPickup.current = pickup.n
    // The finish line is the finish dialogue's; the ghost celebrates from the finished state below.
    if (pickup.index < pickup.total) speak([checkpointLine(pickup.index, pickup.total, seed)])
  }, [pickup, seed, speak])

  const scared = useRef(false)
  useEffect(() => {
    if (finished || !shouldScare(phase, scared.current)) return
    scared.current = true
    // A soft "¡Bu!" jingle on the effects channel (mute and volume apply); the loop steps back for it.
    audioEngine().playSfx('scare')
    speak(NIGHT_LINES, true)
  }, [phase, finished, speak])

  // The overtake (G10): once per quest, on the first change to "ahead"; it queues behind a showing line.
  const prevStatus = useRef<PacerStatus>('warmup')
  const cheered = useRef(false)
  useEffect(() => {
    const cheer = overtakeCheer(prevStatus.current, status, cheered.current)
    prevStatus.current = status
    if (!cheer || finished) return
    cheered.current = true
    speak([overtakeLine()])
  }, [status, finished, speak])

  // Sights: one line per place, never over another line and never closer together than SIGHT_GAP_MS.
  const sayRef = useRef(say)
  const announced = useRef(new Set<string>())
  const lastSightAt = useRef(-Infinity)
  useEffect(() => {
    sayRef.current = say
  })
  const player = quest.player
  useEffect(() => {
    if (finished || !player || !sights?.length || sayRef.current) return
    const now = nowMs()
    if (now - lastSightAt.current < SIGHT_GAP_MS) return
    const mark = announceNext(player, sights, announced.current)
    if (!mark) return
    announced.current.add(mark.id)
    lastSightAt.current = now
    speak([sightLine(mark)])
  }, [player, sights, finished, speak])

  return { plan: finished ? undefined : plan, status: finished ? ('warmup' as const) : status, gapM, say, pace: questPace(quest, durationMin) }
}

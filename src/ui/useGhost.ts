import { useEffect, useRef, useState } from 'react'
import { audioEngine } from '../audio/engine.ts'
import { demoGapScript } from '../demo/script.ts'
import { announceNext } from '../sights/route.ts'
import type { SightMark } from '../sights/types.ts'
import { checkpointLine, NIGHT_LINES, overtakeCheer, overtakeLine, shouldScare, sightLine, SIGHT_GAP_MS, type GhostLine } from '../ghost/director.ts'
import { nextPacerStatus, pacerElapsedMs, pacerGapM, paceFor, pausePacer, rebasePacer, resumePacer, startPacer, type Pace, type PacerPlan, type PacerStatus } from '../ghost/pacer.ts'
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

/** The pace for a quest: from its stride, and its suggested duration when given. */
export function questPace(quest: QuestState, durationMin?: number): Pace {
  return paceFor(quest.strideM, { distanceM: quest.route.distanceM, durationMin })
}

/**
 * Everything the guide ghost does during a quest: the pacer plan (paused while the page is hidden, before
 * the first fix of a real walk and after the finish), the gap status for the HUD with hysteresis, and the
 * lines it says (gem comments, the night scare, sights and the overtake cheer; the finish is the summary's). The map draws the ghost from `plan`.
 */
export function useGhost({ quest, pickup, phase, seed, durationMin, demo, sights, heroProbe }: Args) {
  const rate = quest.simulated ? (quest.sim?.timeScale ?? 1) : 1
  const [plan, setPlan] = useState<PacerPlan>(() => {
    const p = startPacer(nowMs(), questPace(quest, durationMin), { rate, alongM: quest.alongM })
    if (demo) p.gapScript = demoGapScript(rate)
    // A real walk waits for its first fix; a finished quest has no clock at all.
    return quest.simulated || quest.lastFixAt !== undefined ? (quest.finishedAt !== undefined ? pausePacer(p, nowMs()) : p) : pausePacer(p, nowMs())
  })
  const planRef = useRef(plan)
  const questRef = useRef(quest)
  useEffect(() => {
    planRef.current = plan
    questRef.current = quest
  })
  const update = (fn: (p: PacerPlan) => PacerPlan) => setPlan((p) => fn(p))

  // First fix of a real walk starts the clock.
  const started = quest.simulated || quest.lastFixAt !== undefined
  const finished = quest.finishedAt !== undefined
  const hidden = useRef(typeof document !== 'undefined' && document.hidden)
  useEffect(() => {
    if (finished || !started || hidden.current) update((p) => pausePacer(p, nowMs()))
    else update((p) => resumePacer(p, nowMs()))
  }, [started, finished])
  useEffect(() => {
    const onVisibility = () => {
      hidden.current = document.hidden
      const q = questRef.current
      if (document.hidden || q.finishedAt !== undefined || (!q.simulated && q.lastFixAt === undefined)) update((p) => pausePacer(p, nowMs()))
      else update((p) => resumePacer(p, nowMs()))
    }
    document.addEventListener('visibilitychange', onVisibility)
    return () => document.removeEventListener('visibilitychange', onVisibility)
  }, [])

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
  const timers = useRef<ReturnType<typeof setTimeout>[]>([])
  const clear = () => {
    timers.current.forEach(clearTimeout)
    timers.current = []
  }
  const speak = (lines: readonly GhostLine[]) => {
    clear()
    let at = 0
    lines.forEach((line, i) => {
      const show = () => setSay({ ...line, id: ++ids.current })
      if (at === 0) show()
      else timers.current.push(setTimeout(show, at))
      at += line.ms
      if (i === lines.length - 1) timers.current.push(setTimeout(() => setSay(undefined), at))
    })
  }
  useEffect(() => clear, [])

  const lastPickup = useRef(pickup?.n ?? 0)
  useEffect(() => {
    if (!pickup || pickup.n === lastPickup.current) return
    lastPickup.current = pickup.n
    // The finish line is the finish dialogue's; the ghost celebrates from the finished state below.
    if (pickup.index < pickup.total) speak([checkpointLine(pickup.index, pickup.total, seed)])
  }, [pickup, seed])

  const scared = useRef(false)
  useEffect(() => {
    if (finished || !shouldScare(phase, scared.current)) return
    scared.current = true
    // A soft "¡Bu!" jingle on the effects channel (mute and volume apply); the loop steps back for it.
    audioEngine().playSfx('scare')
    speak(NIGHT_LINES)
  }, [phase, finished])

  // The overtake (G10): once per quest, on the first change to "ahead"; it waits for a showing line to end.
  const prevStatus = useRef<PacerStatus>('warmup')
  const cheered = useRef(false)
  const cheerPending = useRef(false)
  useEffect(() => {
    if (overtakeCheer(prevStatus.current, status, cheered.current)) {
      cheered.current = true
      cheerPending.current = true
    }
    prevStatus.current = status
    if (!cheerPending.current || say || finished) return
    cheerPending.current = false
    speak([overtakeLine()])
  }, [status, say, finished])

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
  }, [player, sights, finished])

  return { plan: finished ? undefined : plan, status: finished ? ('warmup' as const) : status, gapM, say, pace: questPace(quest, durationMin) }
}

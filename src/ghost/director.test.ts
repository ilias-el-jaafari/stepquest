import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { advanceLines, enqueueLines } from './director.ts'
import { en } from '../i18n/en.ts'
import { es } from '../i18n/es.ts'
import { checkpointLine, finishLine, NIGHT_LINES, overtakeCheer, overtakeLine, shouldScare } from './director.ts'
import type { PacerStatus } from './pacer.ts'

describe('ghost director', () => {
  it('property: every checkpoint comment exists in English and Spanish and consecutive gems differ', () => {
    fc.assert(
      fc.property(fc.integer({ min: 0, max: 1e6 }), fc.integer({ min: 3, max: 30 }), (seed, total) => {
        let prev = ''
        for (let i = 1; i <= total; i++) {
          const line = checkpointLine(i, total, seed)
          expect(en[line.key]).toBeTruthy()
          expect(es[line.key]).toBeTruthy()
          if (i < total - 1 && prev) expect(line.key).not.toBe(prev)
          prev = line.key
        }
      }),
    )
  })

  it('uses the last-gem and finish lines at the end', () => {
    expect(checkpointLine(4, 5, 1).key).toBe('ghost.cpLast')
    expect(checkpointLine(5, 5, 1)).toEqual(finishLine())
    expect(finishLine().pose).toBe('happy')
  })

  it('scares once, only from dusk on', () => {
    expect(shouldScare('day', false)).toBe(false)
    expect(shouldScare('golden', false)).toBe(false)
    expect(shouldScare('dusk', false)).toBe(true)
    expect(shouldScare('night', false)).toBe(true)
    expect(shouldScare('night', true)).toBe(false)
  })

  it('says boo, then points to the lit way', () => {
    expect(NIGHT_LINES.map((l) => l.key)).toEqual(['ghost.boo', 'ghost.lit'])
    expect(NIGHT_LINES[0]!.pose).toBe('boo')
    expect(es['ghost.boo']).toBe('¡Bu!')
    expect(es['ghost.lit']).toContain('farolas')
  })

  it('cheers the overtake once per quest, on the first change to "ahead" (task 94, G10)', () => {
    expect(overtakeLine()).toMatchObject({ key: 'ghost.overtake', pose: 'happy' })
    expect(en['ghost.overtake']).toBe('You passed me! What legs!')
    expect(es['ghost.overtake']).toBe('¡Me has adelantado! Qué piernas.')
    expect(overtakeCheer('on', 'ahead', false)).toBe(true)
    expect(overtakeCheer('behind', 'ahead', false)).toBe(true)
    expect(overtakeCheer('ahead', 'ahead', false)).toBe(false)
    expect(overtakeCheer('warmup', 'on', false)).toBe(false)
    // Wisp starts 2 m ahead, so a hero ahead right after the warm-up has passed it too.
    expect(overtakeCheer('warmup', 'ahead', false)).toBe(true)
    expect(overtakeCheer('on', 'ahead', true)).toBe(false)
  })

  it('property: over any run of statuses the overtake cheer fires at most once, and once if the hero ever gets ahead', () => {
    const status = fc.constantFrom<PacerStatus>('warmup', 'on', 'ahead', 'behind')
    fc.assert(
      fc.property(fc.array(status, { minLength: 1, maxLength: 200 }), (run) => {
        let prev: PacerStatus = 'warmup'
        let cheered = false
        let n = 0
        for (const next of run) {
          if (overtakeCheer(prev, next, cheered)) {
            cheered = true
            n++
          }
          prev = next
        }
        expect(n).toBeLessThanOrEqual(1)
        if (run.includes('ahead')) expect(n).toBe(1)
      }),
    )
  })
})

describe('line queue (G10.4)', () => {
  const a = { key: 'ghost.overtake', pose: 'happy', ms: 3200 } as const
  const b = { key: 'ghost.cp.1', pose: 'float', ms: 3400 } as const
  it('queues a newer non-urgent line behind a showing one and loses none', () => {
    let q = enqueueLines({ pending: [], since: 0 }, [a], false, 0)
    q = enqueueLines(q, [b], false, 500)
    expect(q.current).toBe(a)
    expect(advanceLines(q, 3199).current).toBe(a)
    const n = advanceLines(q, 3200)
    expect(n.current).toBe(b)
    expect(n.since).toBe(3200)
    expect(advanceLines(n, 6600).current).toBeUndefined()
  })
})

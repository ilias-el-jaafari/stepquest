import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { advanceLines, enqueueLines, type GhostLine, type LineQueue } from './director.ts'

const line = (id: number, ms: number): GhostLine => ({ key: 'ghost.cp.1', pose: 'float', ms, name: String(id) })
const empty: LineQueue = { pending: [], since: 0 }

describe('line queue (G10.4)', () => {
  it('shows every non-urgent line, in order, each for at least its own time', () => {
    fc.assert(
      fc.property(fc.array(fc.record({ gap: fc.integer({ min: 0, max: 5000 }), ms: fc.integer({ min: 1000, max: 6000 }) }), { maxLength: 25 }), (events) => {
        let q = empty
        let t = 0
        const starts = new Map<string, number>()
        const ends = new Map<string, number>()
        const order: string[] = []
        const track = (at: number) => {
          // Walk the clock forward in small steps so that every start and end is seen.
          for (; t < at; t += 50) {
            q = advanceLines(q, t)
            seen(t)
          }
          t = at
          q = advanceLines(q, t)
          seen(t)
        }
        let cur: string | undefined
        const seen = (at: number) => {
          const n = q.current?.name
          if (n === cur) return
          if (cur !== undefined) ends.set(cur, at)
          if (n !== undefined) {
            starts.set(n, at)
            order.push(n)
          }
          cur = n
        }
        events.forEach((e, i) => {
          track(t + e.gap)
          q = enqueueLines(q, [line(i, e.ms)], false, t)
          seen(t)
        })
        track(t + 200_000)
        expect(order).toEqual(events.map((_, i) => String(i)))
        events.forEach((e, i) => {
          expect(ends.get(String(i))! - starts.get(String(i))!).toBeGreaterThanOrEqual(e.ms - 50)
        })
      }),
    )
  })

  it('an urgent line cuts at once and clears the queue', () => {
    let q = enqueueLines(empty, [line(1, 3000)], false, 0)
    q = enqueueLines(q, [line(2, 3000)], false, 100)
    q = enqueueLines(q, [line(3, 1500), line(4, 4000)], true, 200)
    expect(q.current?.name).toBe('3')
    q = advanceLines(q, 200 + 1500)
    expect(q.current?.name).toBe('4')
    q = advanceLines(q, 200 + 5500)
    expect(q.current).toBeUndefined()
  })
})

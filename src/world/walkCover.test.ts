import { describe, expect, it } from 'vitest'
import { cellKey, cellOf } from './cells.ts'
import { walkCovered } from './walkCover.ts'

const P = { lat: 39.4721, lon: -0.3768 }
const cells = (walk: boolean, graph: boolean) => ({ hasWalk: () => walk, hasGraph: () => graph })
const graph = (distance: number | undefined) => ({ nearestNode: () => (distance === undefined ? undefined : { distance }) })

describe('walkCovered (routing requirement 17: a finish found by name can be anywhere)', () => {
  it('a walking record covers the cell', () => {
    expect(walkCovered(cells(true, true), graph(undefined), P)).toBe(true)
  })
  it('a cell with no record is not covered', () => {
    expect(walkCovered(cells(false, false), graph(10), P)).toBe(false)
  })
  it('another source’s record covers it when a street is within reach (the bundled extract)', () => {
    expect(walkCovered(cells(false, true), graph(40), P)).toBe(true)
  })
  it('another source’s partial record does not (field test: 244 m to the nearest street, so the plan said "no street")', () => {
    expect(walkCovered(cells(false, true), graph(244), P)).toBe(false)
    expect(walkCovered(cells(false, true), graph(undefined), P)).toBe(false)
  })
  it('asks about the cell of the point', () => {
    const asked: string[] = []
    walkCovered({ hasWalk: (c) => (asked.push(cellKey(c)), false), hasGraph: () => false }, graph(0), P)
    expect(asked).toEqual([cellKey(cellOf(P))])
  })
})

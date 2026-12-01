import { describe, expect, it } from 'vitest'
import { formatCoord } from './coords.ts'

describe('coordinates', () => {
  it('keep the decimal point and round to the requested digits', () => {
    expect(formatCoord(39.49351234)).toBe('39.4935')
    expect(formatCoord(-0.392, 2)).toBe('-0.39')
  })
})

import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { DEFAULT_LOOK, lookColors } from '../hero/look.ts'
import golden from './walker.golden.json'
import { buildWalker, spriteIsValid, type Facing } from './sprites.ts'
import { COSTUMES, effectiveParts, HAIR_STYLES, HEADWEARS, partsForBody, type WalkerParts } from './walkerParts.ts'

const FACINGS: Facing[] = ['down', 'up', 'left', 'right']
const colors = lookColors(DEFAULT_LOOK)
const base: WalkerParts = { ...partsForBody('boy'), headwear: 'none' }
const rowsOf = (parts: WalkerParts, facing: Facing = 'down', frame = 0) => buildWalker('boy', colors, parts)[facing][frame]!.rows

const partsArb = fc.record({
  hairStyle: fc.constantFrom(...HAIR_STYLES),
  costume: fc.constantFrom(...COSTUMES),
  headwear: fc.constantFrom(...HEADWEARS),
  glasses: fc.boolean(),
  scarf: fc.boolean(),
  backpack: fc.boolean(),
})

describe('walker wardrobe', () => {
  it('lists the options Ilias chose', () => {
    expect([...HAIR_STYLES]).toEqual(['short', 'long', 'ponytail', 'curly', 'buzz', 'bun'])
    expect([...COSTUMES]).toEqual(['none', 'witch', 'vampire', 'skeleton', 'pumpkin'])
    expect([...HEADWEARS]).toEqual(['cap', 'beanie', 'witch', 'tophat', 'none'])
  })

  it('draws the old boy and girl pixel for pixel (looks saved before L2 do not change)', () => {
    for (const body of ['boy', 'girl'] as const) {
      const w = buildWalker(body)
      for (const f of FACINGS) {
        expect(w[f].map((s) => s.rows)).toEqual((golden as Record<string, Record<string, string[][]>>)[body]![f])
      }
    }
  })

  it('builds every combination in all facings and frames with 16×16 valid sprites', () => {
    fc.assert(
      fc.property(partsArb, fc.constantFrom('boy', 'girl'), (parts, body) => {
        const w = buildWalker(body, colors, parts)
        for (const f of FACINGS) {
          expect(w[f]).toHaveLength(3)
          for (const s of w[f]) {
            expect(s.rows).toHaveLength(16)
            expect(spriteIsValid(s)).toBe(true)
            expect(s.rows.some((r) => r !== '.'.repeat(16))).toBe(true)
          }
        }
        // Right is the mirror of left, frame by frame.
        w.right.forEach((s, i) => expect(s.rows).toEqual(w.left[i]!.rows.map((r) => [...r].reverse().join(''))))
      }),
      { numRuns: 200 },
    )
  })

  it('keeps the head and torso still while the legs walk', () => {
    fc.assert(
      fc.property(partsArb, (parts) => {
        for (const f of FACINGS) {
          const [a, b] = [rowsOf(parts, f, 0), rowsOf(parts, f, 1)]
          expect(a.slice(0, 10)).toEqual(b.slice(0, 10))
        }
      }),
      { numRuns: 100 },
    )
  })

  it('applies costume rules without touching the saved choices', () => {
    const p: WalkerParts = { hairStyle: 'curly', costume: 'none', headwear: 'tophat', glasses: true, scarf: true, backpack: true }
    expect(effectiveParts(p)).toMatchObject({ hair: 'curly', headwear: 'tophat', glasses: true, cape: false })
    expect(effectiveParts({ ...p, costume: 'witch' })).toMatchObject({ hair: 'curly', headwear: 'witch', glasses: true, scarf: true, backpack: true })
    expect(effectiveParts({ ...p, costume: 'vampire' })).toMatchObject({ hair: 'curly', headwear: 'tophat', cape: true })
    expect(effectiveParts({ ...p, costume: 'skeleton' })).toMatchObject({ hair: null, headwear: 'tophat', glasses: false, scarf: true })
    expect(effectiveParts({ ...p, costume: 'pumpkin' })).toMatchObject({ hair: null, headwear: 'none', glasses: false, backpack: true })
    expect(p.costume).toBe('none')
  })

  it('pumpkin head hides hair and hat; witch always wears the witch hat; the saved hat does not matter then', () => {
    fc.assert(
      fc.property(partsArb, partsArb, (a, b) => {
        const pumpkin = (x: WalkerParts): WalkerParts => ({ ...x, costume: 'pumpkin', glasses: false })
        const witch = (x: WalkerParts): WalkerParts => ({ ...x, costume: 'witch', headwear: 'none' })
        for (const f of FACINGS) {
          expect(rowsOf(pumpkin({ ...a, hairStyle: b.hairStyle, headwear: b.headwear }), f)).toEqual(rowsOf(pumpkin(a), f))
          expect(rowsOf({ ...witch(a), headwear: 'cap' }, f)).toEqual(rowsOf(witch(a), f))
          expect(rowsOf({ ...a, costume: 'witch', headwear: 'witch' }, f)).toEqual(rowsOf(witch(a), f))
        }
      }),
      { numRuns: 60 },
    )
  })

  it('makes every option visible: each choice draws differently in every facing', () => {
    const differ = (make: (v: string) => WalkerParts, values: readonly string[], facings: Facing[] = FACINGS) => {
      for (const f of facings) {
        const seen = new Set(values.map((v) => rowsOf(make(v), f).join('|')))
        expect(seen.size, `${f}: ${values.join(',')}`).toBe(values.length)
      }
    }
    // Back view has no front fringe, so hair styles are compared in every facing with a bare head.
    differ((v) => ({ ...base, hairStyle: v as WalkerParts['hairStyle'] }), HAIR_STYLES)
    differ((v) => ({ ...base, headwear: v as WalkerParts['headwear'] }), HEADWEARS)
    differ((v) => ({ ...base, costume: v as WalkerParts['costume'] }), COSTUMES)
    for (const key of ['glasses', 'scarf', 'backpack'] as const) {
      for (const f of key === 'glasses' ? (['down', 'left', 'right'] as Facing[]) : FACINGS) {
        expect(rowsOf({ ...base, [key]: true }, f), `${key} ${f}`).not.toEqual(rowsOf(base, f))
      }
    }
  })

  it('layers: backpack and cape never touch the face; from behind they cover the body', () => {
    fc.assert(
      fc.property(partsArb, (p) => {
        for (const f of FACINGS) {
          expect(rowsOf({ ...p, backpack: true }, f).slice(0, 9)).toEqual(rowsOf({ ...p, backpack: false }, f).slice(0, 9))
        }
      }),
      { numRuns: 60 },
    )
    const pack = rowsOf({ ...base, backpack: true }, 'up')
    expect(pack.slice(10, 14).join('')).toContain('a')
    expect(pack.slice(10, 14).join('')).not.toContain('p') // the pack hides the shirt's back, as drawn from behind
    // Cape seen from behind covers the back; seen from the front it frames the body.
    const cape = (f: Facing) => rowsOf({ ...base, costume: 'vampire' }, f).join('')
    expect(cape('up')).toContain('r')
    expect(cape('down')).toContain('r')
    // With both, the backpack sits over the cape (back view).
    const both = rowsOf({ ...base, costume: 'vampire', backpack: true }, 'up')
    expect(both.slice(10, 14).join('')).toContain('a')
    expect(both.slice(10, 14).join('')).toContain('r')
  })

  it('glasses sit on the eyes and hair never covers them', () => {
    const rows = rowsOf({ ...base, hairStyle: 'long', glasses: true }, 'down')
    expect(rows[7]).toContain('G')
    expect(rows[7]).toContain('E')
  })

  it('top hat and witch hat stand above the head (rows 0 to 5)', () => {
    for (const hat of ['tophat', 'witch'] as const) {
      const rows = rowsOf({ ...base, headwear: hat }, 'down')
      expect(rows.slice(0, 5).join('')).toMatch(/[tTuUy]/)
      expect(rows.slice(7, 16)).toEqual(rowsOf(base, 'down').slice(7, 16))
    }
  })

  it('bodies share one wardrobe: the girl has long hair only by default', () => {
    expect(partsForBody('girl').hairStyle).toBe('long')
    expect(partsForBody('boy').hairStyle).toBe('short')
    expect(rowsOf({ ...partsForBody('boy'), hairStyle: 'long' }, 'down')).toEqual(buildWalker('girl', colors).down[0]!.rows)
  })
})

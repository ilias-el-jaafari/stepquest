import { describe, expect, it } from 'vitest'
import { en } from '../i18n/en.ts'
import { es } from '../i18n/es.ts'
import { COSTUMES, HAIR_STYLES, HEADWEARS, LOOK_PARTS, LOOK_TOGGLES } from './look.ts'

describe('wardrobe copy (L2)', () => {
  it('has an English and a Spanish name for every option, group and colour row', () => {
    const keys = [
      ...HAIR_STYLES.map((v) => `look.hairStyle.${v}`),
      ...COSTUMES.map((v) => `look.costume.${v}`),
      ...HEADWEARS.map((v) => `look.headwear.${v}`),
      ...LOOK_TOGGLES.map((v) => `look.acc.${v}`),
      ...LOOK_PARTS.map((v) => `look.${v}`),
      ...['hair', 'costume', 'accessories', 'headwear', 'clothes'].map((g) => `look.group.${g}`),
      'look.covered',
    ]
    for (const k of keys) {
      expect((en as Record<string, string>)[k], `en ${k}`).toBeTruthy()
      expect((es as Record<string, string>)[k], `es ${k}`).toBeTruthy()
    }
    const lookKeys = (d: object) => Object.keys(d).filter((k) => k.startsWith('look.')).sort()
    expect(lookKeys(es)).toEqual(lookKeys(en))
  })
})

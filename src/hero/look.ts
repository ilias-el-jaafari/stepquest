import { APP_SLUG } from '../config/brand.ts'
import { buildWalker, DEFAULT_WALKER_COLORS, type Body, type Facing, type WalkerColors } from '../render/sprites.ts'
import type { Sprite } from '../render/sprites.ts'
import { COSTUME_COLORS, COSTUMES, HAIR_STYLES, HEADWEARS, partsForBody, type Costume, type HairStyle, type Headwear, type WalkerParts } from '../render/walkerParts.ts'

export { COSTUMES, HAIR_STYLES, HEADWEARS }
export type { Costume, HairStyle, Headwear }

/**
 * How the walker is dressed: a body, one swatch per part, a hairstyle, a costume, a hat style and
 * three accessories. Saved on the device. `cap` is the hat colour (it was the cap's before L2);
 * `accent` colours the scarf, straps and backpack.
 */
export type Look = {
  body: Body
  skin: number
  hair: number
  cap: number
  shirt: number
  pants: number
  accent: number
  hairStyle: HairStyle
  costume: Costume
  headwear: Headwear
  glasses: boolean
  scarf: boolean
  backpack: boolean
}
/** The colour parts (palette indices). */
export type LookPart = 'skin' | 'hair' | 'cap' | 'shirt' | 'pants' | 'accent'
export type LookToggle = 'glasses' | 'scarf' | 'backpack'

export const LOOK_STORAGE_KEY = `${APP_SLUG}.look`
export const BODIES: readonly Body[] = ['boy', 'girl']
export const LOOK_PARTS: readonly LookPart[] = ['skin', 'hair', 'cap', 'shirt', 'pants', 'accent']
export const LOOK_TOGGLES: readonly LookToggle[] = ['glasses', 'scarf', 'backpack']

/** Short retro palettes (our own picks), 6–8 swatches each. The first is the default walker. */
export const PALETTES: Record<LookPart, readonly string[]> = {
  skin: ['#f6c79a', '#ffe0c2', '#e8b07c', '#c98b58', '#9a6238', '#6b4126'],
  hair: ['#5a3a2a', '#2a2230', '#8c5a2c', '#e0b850', '#c8482c', '#8a8a9a', '#e8e4dc'],
  cap: ['#2fb3a6', '#e04848', '#3c6ee0', '#f0c030', '#48a850', '#e870a8', '#40404e', '#f08c28'],
  shirt: ['#7b4fc4', '#e04848', '#3c6ee0', '#48a850', '#f0a028', '#30a0b8', '#e870a8', '#e8e4dc'],
  pants: ['#3b4a8a', '#2a2a38', '#6b4a2c', '#4a7a3c', '#8a3c3c', '#5c6878'],
  accent: ['#e04848', '#f08c28', '#f0c030', '#48a850', '#3c6ee0', '#e870a8', '#8a5ad0', '#e8e4dc'],
}

export const DEFAULT_LOOK: Look = {
  body: 'boy',
  skin: 0,
  hair: 0,
  cap: 0,
  shirt: 0,
  pants: 0,
  accent: 0,
  hairStyle: 'short',
  costume: 'none',
  headwear: 'cap',
  glasses: false,
  scarf: false,
  backpack: false,
}

/** The hairstyle a body starts with (and gets back when the body is switched). */
export const defaultHairStyle = (body: Body): HairStyle => partsForBody(body).hairStyle

export function lookParts(look: Look): WalkerParts {
  return { hairStyle: look.hairStyle, costume: look.costume, headwear: look.headwear, glasses: look.glasses, scarf: look.scarf, backpack: look.backpack }
}

/** Mix a hex colour towards white (0…1), for the light shade of a part. */
export function lighten(hex: string, amount: number): string {
  const n = Number.parseInt(hex.slice(1), 16)
  const ch = (shift: number) => {
    const c = (n >> shift) & 255
    return Math.round(c + (255 - c) * amount)
  }
  return `#${((ch(16) << 16) | (ch(8) << 8) | ch(0)).toString(16).padStart(6, '0')}`
}

/** Mix a hex colour towards black (0…1), for the dark shade of a part. */
export function darken(hex: string, amount: number): string {
  const n = Number.parseInt(hex.slice(1), 16)
  const ch = (shift: number) => Math.round(((n >> shift) & 255) * (1 - amount))
  return `#${((ch(16) << 16) | (ch(8) << 8) | ch(0)).toString(16).padStart(6, '0')}`
}

export function lookColors(value: Look): WalkerColors {
  const look = normalizeLook(value)
  const pick = (part: LookPart) => PALETTES[part][look[part]] ?? PALETTES[part][0]!
  return {
    ...DEFAULT_WALKER_COLORS,
    t: pick('cap'),
    T: lighten(pick('cap'), 0.5),
    h: pick('hair'),
    s: pick('skin'),
    p: pick('shirt'),
    P: lighten(pick('shirt'), 0.4),
    b: pick('pants'),
    a: pick('accent'),
    A: lighten(pick('accent'), 0.45),
    z: darken(pick('accent'), 0.4),
    J: lighten(pick('hair'), 0.3),
    ...COSTUME_COLORS[look.costume],
  }
}

const cache = new Map<string, Record<Facing, Sprite[]>>()

/** A stable cache key: every field in a fixed order, from the repaired look. */
export function lookKey(value: Look): string {
  const l = normalizeLook(value)
  return [l.body, l.skin, l.hair, l.cap, l.shirt, l.pants, l.accent, l.hairStyle, l.costume, l.headwear, +l.glasses, +l.scarf, +l.backpack].join('.')
}

/** The walker's sprites for a look (the same object for the same look). */
export function walkerFor(value: Look): Record<Facing, Sprite[]> {
  // Always build from the repaired look, so the cache key and the sprites cannot disagree.
  const look = normalizeLook(value)
  const key = lookKey(look)
  let w = cache.get(key)
  if (!w) {
    w = buildWalker(look.body, lookColors(look), lookParts(look))
    cache.set(key, w)
  }
  return w
}

/** Turn whatever was stored into a valid look. */
export function normalizeLook(value: unknown): Look {
  const v = (value && typeof value === 'object' ? value : {}) as Record<string, unknown>
  const out: Look = { ...DEFAULT_LOOK, body: BODIES.includes(v.body as Body) ? (v.body as Body) : DEFAULT_LOOK.body }
  for (const part of LOOK_PARTS) {
    const i = v[part]
    // `+ 0` turns -0 (which JSON can hold) into 0.
    out[part] = typeof i === 'number' && Number.isInteger(i) && i >= 0 && i < PALETTES[part].length ? i + 0 : 0
  }
  const pick = <T extends string>(list: readonly T[], x: unknown, fallback: T): T => (list.includes(x as T) ? (x as T) : fallback)
  // Looks saved before L2 have none of these: the body decides the hair, the hat is the cap, nothing else is worn.
  out.hairStyle = pick(HAIR_STYLES, v.hairStyle, defaultHairStyle(out.body))
  out.costume = pick(COSTUMES, v.costume, DEFAULT_LOOK.costume)
  out.headwear = pick(HEADWEARS, v.headwear, DEFAULT_LOOK.headwear)
  for (const key of LOOK_TOGGLES) out[key] = v[key] === true
  return out
}

type StorageLike = Pick<Storage, 'getItem' | 'setItem'>

function storage(): StorageLike | undefined {
  try {
    return typeof localStorage === 'undefined' ? undefined : localStorage
  } catch {
    return undefined
  }
}

export function loadLook(store: StorageLike | undefined = storage()): Look {
  try {
    return normalizeLook(JSON.parse(store?.getItem(LOOK_STORAGE_KEY) ?? 'null'))
  } catch {
    return { ...DEFAULT_LOOK }
  }
}

export function saveLook(look: Look, store: StorageLike | undefined = storage()): void {
  try {
    store?.setItem(LOOK_STORAGE_KEY, JSON.stringify(normalizeLook(look)))
  } catch {
    // quota or privacy mode: the look just will not persist
  }
}

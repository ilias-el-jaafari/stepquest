/**
 * The walker's wardrobe: original 16×16 pixel layers (hair, hats, costumes, accessories) composed
 * into the four facings and three walk frames. Pure data and string maths; no DOM.
 *
 * A layer is a list of patches `[row, col, text]` ('.' leaves a pixel alone). Layers are painted in
 * order, later ones over earlier ones. See "The walker's wardrobe" in visual-style.md.
 */
import type { Body } from './sprites.ts'

export const HAIR_STYLES = ['short', 'long', 'ponytail', 'curly', 'buzz', 'bun'] as const
export const COSTUMES = ['none', 'witch', 'vampire', 'skeleton', 'pumpkin'] as const
export const HEADWEARS = ['cap', 'beanie', 'witch', 'tophat', 'none'] as const
export type HairStyle = (typeof HAIR_STYLES)[number]
export type Costume = (typeof COSTUMES)[number]
export type Headwear = (typeof HEADWEARS)[number]

/** What the player chose (saved in the look, without colours). */
export type WalkerParts = { hairStyle: HairStyle; costume: Costume; headwear: Headwear; glasses: boolean; scarf: boolean; backpack: boolean }

/** The walker before L2: a boy with short hair, a girl with long hair, both in the cap. */
export function partsForBody(body: Body): WalkerParts {
  return { hairStyle: body === 'girl' ? 'long' : 'short', costume: 'none', headwear: 'cap', glasses: false, scarf: false, backpack: false }
}

/** What is actually drawn once the costume has had its say. The saved choices are never changed. */
export type EffectiveParts = { hair: HairStyle | null; headwear: Headwear; glasses: boolean; scarf: boolean; backpack: boolean; cape: boolean; costume: Costume }

export function effectiveParts(p: WalkerParts): EffectiveParts {
  const out: EffectiveParts = { hair: p.hairStyle, headwear: p.headwear, glasses: p.glasses, scarf: p.scarf, backpack: p.backpack, cape: false, costume: p.costume }
  switch (p.costume) {
    case 'witch':
      out.headwear = 'witch'
      break
    case 'vampire':
      out.cape = true
      break
    case 'skeleton':
      out.hair = null
      out.glasses = false
      break
    case 'pumpkin':
      out.hair = null
      out.headwear = 'none'
      out.glasses = false
      break
    default:
      break
  }
  return out
}

/** Costume clothes replace shirt, trousers (and the skeleton's skin). */
export const COSTUME_COLORS: Record<Costume, Record<string, string>> = {
  none: {},
  witch: { p: '#4b2a6e', P: '#6e44a0', b: '#2a2230' },
  vampire: { p: '#2a2230', P: '#4a3a5a', b: '#2a2230' },
  skeleton: { p: '#23202e', P: '#3a3650', b: '#23202e', s: '#ece6d4' },
  pumpkin: { p: '#3b2a5a', P: '#5c4590', b: '#2a2230' },
}

/** Fixed colour keys of the costume and accessory art (the swatch-driven keys come from the look). */
export const FIXED_COLORS: Record<string, string> = {
  W: '#f4efe0',
  r: '#b02838',
  R: '#6e1424',
  y: '#ffd84a',
  u: '#4b2a6e',
  U: '#6e44a0',
  O: '#f08c28',
  o: '#c25a14',
  g: '#48a850',
  G: '#5a2d8c',
  J: '#8a6a50',
  a: '#e04848',
  A: '#ff8a80',
  z: '#8c2020',
}

type Patch = readonly [row: number, col: number, text: string]
type Pose = 'down' | 'up' | 'left'
type Grid = string[][]

const SIZE = 16

function blank(): Grid {
  return Array.from({ length: SIZE }, () => Array.from({ length: SIZE }, () => '.'))
}

function paint(grid: Grid, patches: readonly Patch[]): void {
  for (const [row, col, text] of patches) {
    const line = grid[row]
    if (!line) continue
    for (let i = 0; i < text.length; i++) {
      const ch = text[i]!
      if (ch !== '.' && col + i >= 0 && col + i < SIZE) line[col + i] = ch
    }
  }
}

/** A full-width line list starting at a row. */
const lines = (row: number, ...texts: string[]): Patch[] => texts.map((t, i) => [row + i, 0, t] as const)

// ---------------------------------------------------------------- body

const HEAD: Record<Pose, Patch[]> = {
  down: lines(
    1,
    '.....kkkkkk.....',
    '....kssssssk....',
    '....kssssssk....',
    '....kssssssk....',
    '....kssssssk....',
    '....kssssssk....',
    '....ksEssEsk....',
    '....kssssssk....',
    '....kksssskk....',
  ),
  up: lines(
    1,
    '.....kkkkkk.....',
    '....kssssssk....',
    '....kssssssk....',
    '....kssssssk....',
    '....kssssssk....',
    '....kssssssk....',
    '....kssssssk....',
    '....kssssssk....',
    '....kksssskk....',
  ),
  left: lines(
    1,
    '.....kkkkkk.....',
    '....kssssssk....',
    '...ksssssssk....',
    '...kssssssssk...',
    '...kssssssssk...',
    '..ksssssssk.....',
    '..ksEsssssk.....',
    '..ksssssssk.....',
    '...kksssskk.....',
  ),
}

const TORSO: Record<Pose, Patch[]> = {
  down: lines(10, '...kppppppppk...', '..kspppPPpppsk..', '..kskppppppksk..'),
  up: lines(10, '...kpPPPPPPpk...', '..kspPPPPPPpsk..', '..kskpPPPPpksk..'),
  left: lines(10, '....kppppppk....', '....kpPPpppk....', '....ksspppk.....'),
}

/** Legs for the front and back views: standing, left foot forward, right foot forward. */
export const FRONT_LEGS: readonly (readonly string[])[] = [
  ['...kkbbbbbbkk...', '....kbbkkbbk....', '....kkk..kkk....'],
  ['...kkbbbbbbkk...', '....kbbk.kkk....', '....kkk.........'],
  ['...kkbbbbbbkk...', '....kkk.kbbk....', '.........kkk....'],
]
/** Side view: standing, then legs apart (one stride each way). */
export const SIDE_LEGS: readonly (readonly string[])[] = [
  ['....kbbbbbbk....', '.....kbbbbk.....', '.....kkkkkk.....'],
  ['....kbbbbbbk....', '...kbbk..kbbk...', '...kkk....kkk...'],
  ['....kbbbbbbk....', '....kbbkkbbk....', '....kkk..kkk....'],
]

// ---------------------------------------------------------------- hair

type HairArt = { crown: Patch[]; locks: Patch[] }
const NONE: Patch[] = []

const SHORT_DOWN = lines(2, '.....hhhhhh.....', '.....hhJhhh.....', '.....hhhhhh.....', '.....hhhhhh.....')
const SHORT_UP = lines(2, '.....hhhhhh.....', '.....hhJhhh.....', '.....hhhhhh.....', '.....hhhhhh.....', '.....hhhhhh.....', '.....hhhhhh.....', '.....hhhhhh.....', '......hhhh......')
const SHORT_LEFT = lines(2, '.....hhhhhh.....', '....hhhJhhh.....', '....hhhhhhhh....', '....hhhhhhhh....', '.........h......', '........hh......', '.........h......')

const HAIR: Record<HairStyle, Record<Pose, HairArt>> = {
  short: { down: { crown: SHORT_DOWN, locks: NONE }, up: { crown: SHORT_UP, locks: NONE }, left: { crown: SHORT_LEFT, locks: NONE } },
  buzz: {
    down: { crown: lines(2, '.....hhhhhh.....', '.....hhhhhh.....'), locks: NONE },
    up: { crown: lines(2, '.....hhhhhh.....', '.....hhhhhh.....', '.....hhhhhh.....', '.....hhhhhh.....', '.....hhhhhh.....'), locks: NONE },
    left: { crown: lines(2, '.....hhhhhh.....', '....hhhhhhh.....', '........hhhh....', '........hhhh....', '.........h......'), locks: NONE },
  },
  long: {
    down: {
      crown: SHORT_DOWN,
      locks: lines(5, '.....hhhhhh.....', '....h......h....', '....h......h....', '..khh......hhk..', '..khhk....khhk..', '..kh........hk..'),
    },
    up: { crown: SHORT_UP, locks: lines(8, '..khhhhhhhhhhk..', '..khhhhhhhhhhk..', '...khhhhhhhhk...') },
    left: {
      crown: SHORT_LEFT,
      locks: [...lines(5, '.....hhhh.......', '.............k..', '...........hhk..', '.........hhhhk..', '...........hk...', '............k...')],
    },
  },
  ponytail: {
    down: {
      crown: SHORT_DOWN,
      locks: [...lines(6, '............hhk.', '............hhk.', '............hhk.', '............kk..')],
    },
    up: { crown: SHORT_UP, locks: [...lines(6, '.......JJ.......'), ...lines(9, '.....khhhhk.....', '......khhk......', '......khhk......', '.......kk.......')] },
    left: { crown: SHORT_LEFT, locks: lines(4, '............kk..', '...........khhk.', '...........khhk.', '...........khhk.', '............khk.', '.............k..') },
  },
  curly: {
    down: {
      crown: lines(1, '....khkhhkhk....', '..khhhhhhhhhhk..', '..khJhhhhhhJhk..', '..khhhhhhhhhhk..', '..khhhhhhhhhhk..'),
      locks: lines(6, '...kh......hk...', '...kh......hk...'),
    },
    up: {
      crown: lines(1, '....khkhhkhk....', '..khhhhhhhhhhk..', '..khJhhhhhhJhk..', '..khhhhhhhhhhk..', '..khhhhhhhhhhk..', '..khhhhJhhhhhk..', '..khhhhhhhhhhk..', '...khhhhhhhhk...', '....khhhhhhk....'),
      locks: NONE,
    },
    left: {
      crown: lines(1, '....khkhhkhk....', '..khhhhhhhhhhk..', '..khhJhhhhhhhk..', '..khhhhhhhhhhhk.', '..khhhhhhhhhhhk.', '.........hhhhk..', '.........hhhk...', '.........hhk....'),
      locks: NONE,
    },
  },
  bun: {
    down: { crown: [...lines(0, '......khhk......', '.....khhhhk.....'), ...SHORT_DOWN], locks: NONE },
    up: { crown: [...lines(0, '......khhk......', '.....khhhhk.....'), ...SHORT_UP], locks: NONE },
    left: { crown: [...lines(0, '......khhk......', '.....khhhhk.....'), ...SHORT_LEFT], locks: NONE },
  },
}

// ---------------------------------------------------------------- hats

const BEANIE = lines(0, '.......TT.......', '....kkttttkk....', '...ktTtTtTtTk...', '...ktTtTtTtTk...', '...kTTTTTTTTk...', '...kkkkkkkkkk...')
const TOPHAT = lines(0, '......kkkk......', '.....kttttk.....', '.....kttttk.....', '.....kyyyyk.....', '..kttttttttttk..', '...kkkkkkkkkk...')
const WITCH_HAT = lines(0, '.......kk.......', '......kuuk......', '.....kuUuuk.....', '....kuuuuuuk....', '....kyyyyyyk....', '.kkuuuuuuuuuukk.')

const CAP: Record<Pose, Patch[]> = {
  down: lines(1, '.....kkkkkk.....', '....kttttttk....', '...kttTTTTttk...', '...kttttttttk...', '..kHkkkkkkkkHk..', '..kHk......kHk..', '..kHk......kHk..', '...kk......kk...'),
  up: lines(1, '.....kkkkkk.....', '....kttttttk....', '...kttTTTTttk...', '...kttttttttk...', '..kHkttttttkHk..', '..kHk......kHk..', '..kHk......kHk..', '...kk......kk...'),
  left: lines(1, '.....kkkkkk.....', '....kttttttk....', '...kTTTttttk....', '...kttttttttk...', '...kkkkkkkHHk...', '..........kHk...', '..........kHk...', '...........k....'),
}

function hat(kind: Headwear, pose: Pose): Patch[] {
  switch (kind) {
    case 'cap':
      return CAP[pose]
    case 'beanie':
      return BEANIE
    case 'tophat':
      return TOPHAT
    case 'witch':
      return WITCH_HAT
    default:
      return NONE
  }
}

// ---------------------------------------------------------------- costumes

const COSTUME: Record<Exclude<Costume, 'none'>, Record<Pose, Patch[]>> = {
  witch: {
    down: [...lines(12, '..kskpyyyypksk..', '..kpppPPpppppk..')],
    up: [...lines(12, '..kskpyyyypksk..', '..kPPPPPPPPPPk..')],
    left: [...lines(12, '....ksskyyyk.....', '...kpppppppppk..')],
  },
  vampire: {
    down: [...lines(9, '....rr....rr....', '....r.WWWW.r....', '......WWWW......', '.......WW.......')],
    up: [...lines(9, '....rr....rr....')],
    left: [...lines(9, '.....r..........', '.....WW.........', '.....WW.........')],
  },
  skeleton: {
    down: [...lines(10, '.....WWWWWW.....', '.....WpWWpW.....', '.....pWWWWp.....')],
    up: [...lines(10, '.......WW.......', '.....WWWWWW.....', '.......WW.......')],
    left: [...lines(10, '......WW........', '.....WWWW.......', '......WW........')],
  },
  pumpkin: { down: NONE, up: NONE, left: NONE },
}

/** Face details of a costume (fangs, skull). Drawn with the glasses, before the hair. */
const COSTUME_FACE: Partial<Record<Costume, Record<Pose, Patch[]>>> = {
  vampire: { down: [[8, 6, 'W..W']], up: NONE, left: [[8, 3, 'W']] },
  skeleton: {
    down: lines(6, '.....kk..kk.....', '.....kk..kk.....', '.......kk.......', '......kWWk......'),
    up: NONE,
    left: lines(6, '...kk...........', '...kk...........', '...k............', '.....kW.........'),
  },
}

const PUMPKIN_TOP = lines(0, '......kggk......', '....kkkggkkk....', '...kOOOooOOOk...', '.kOOoOOooOOoOOk.')
const PUMPKIN: Record<Pose, Patch[]> = {
  down: [...PUMPKIN_TOP, ...lines(4, '.kOOOyOooOyOOOk.', '.kOOyyOooOyyOOk.', '.kOOOOOooOOOOOk.', '.kOOyyyyyyyyOOk.', '..kOOyoyyoyOOk..', '....kkkkkkkk....')],
  up: [...PUMPKIN_TOP, ...lines(4, '.kOOOOOooOOOOOk.', '.kOOOOOooOOOOOk.', '.kOOOOOooOOOOOk.', '.kOOOOOooOOOOOk.', '..kOOOOooOOOOk..', '....kkkkkkkk....')],
  left: [...PUMPKIN_TOP, ...lines(4, '.kOOyOOOooOOOOk.', '.kOyyOOOooOOOOk.', '.kOOOOOOooOOOOk.', '.kOyyyyyooOOOOk.', '..kOyoyyooOOOk..', '....kkkkkkkk....')],
}

// ---------------------------------------------------------------- accessories

const GLASSES: Record<Pose, Patch[]> = {
  down: [[6, 5, 'GG..GG'], [7, 5, 'GEGGEG'], [8, 5, 'GG..GG']],
  up: NONE,
  left: [[6, 3, 'GGG'], [7, 3, 'GEGGGG'], [8, 3, 'GGG']],
}

const SCARF: Record<Pose, Patch[]> = {
  down: [[9, 4, 'kaaaaaak'], [10, 4, 'aaAaaaaa'], [11, 9, 'aa'], [12, 9, 'za']],
  up: [[9, 4, 'kaaaaaak'], [10, 4, 'aaAaaaaa'], [11, 6, 'aa'], [12, 6, 'za']],
  left: [[9, 4, 'kaaaak'], [10, 4, 'kaaAaaak'], [10, 12, 'aa'], [11, 11, 'aaa'], [12, 11, 'zza']],
}

const STRAPS: Record<Pose, Patch[]> = {
  down: [[10, 5, 'z'], [11, 5, 'z'], [12, 5, 'z'], [10, 10, 'z'], [11, 10, 'z'], [12, 10, 'z']],
  up: NONE,
  left: [[10, 6, 'z'], [11, 6, 'z']],
}

const PACK_BACK: Record<Pose, Patch[]> = {
  down: [[10, 1, 'kaaak'], [11, 0, 'kaaak'], [12, 0, 'kaAak'], [13, 1, 'kaaak'], [10, 10, 'kaaak'], [11, 11, 'kaaak'], [12, 11, 'kaAak'], [13, 10, 'kaaak']],
  up: NONE,
  left: lines(10, '..........kaaaak.', '..........kaAAak.', '..........kaAAak.', '..........kaaaak.', '..........kkkkkk.'),
}
const PACK_OVER_BACK: Patch[] = lines(10, '....kaaaaaak....', '....kaaaaaak....', '....kaAAAAak....', '....kkkkkkkk....')

const CAPE: Record<Pose, Patch[]> = {
  down: lines(10, '..krrrrrrrrrrk..', '.krrrrrrrrrrrrk.', '.krrrrrrrrrrrrk.', '.krrRRrrrrRRrrk.', '.krRRRrrrrRRRrk.', '.kkkkkkkkkkkkkk.'),
  up: lines(10, '...krrrrrrrrk...', '..krrrRrrRrrrk..', '.krrrrRrrRrrrrk.', '.krrrrrrrrrrrrk.', '.krRrrrrrrrrRrk.'),
  left: [[10, 10, 'krrk'], [11, 9, 'krrrrk'], [12, 9, 'krrrrk'], [13, 8, 'krrrrrk'], [14, 8, 'krRRrrk'], [15, 9, 'kkkkkk']],
}

// ---------------------------------------------------------------- compose

const POSES: readonly Pose[] = ['down', 'up', 'left']

function composePose(eff: EffectiveParts, pose: Pose, legs: readonly string[]): string[] {
  const g = blank()
  const front = pose !== 'up'
  const costume = eff.costume === 'none' ? undefined : eff.costume
  // Back accessories: behind the body from the front and the side, over it from behind.
  if (front) {
    if (eff.cape) paint(g, CAPE[pose])
    if (eff.backpack) paint(g, PACK_BACK[pose])
  }
  paint(g, HEAD[pose])
  paint(g, TORSO[pose])
  paint(g, legs.map((t, i) => [13 + i, 0, t] as const))
  if (costume && costume !== 'pumpkin') paint(g, COSTUME[costume][pose])
  if (!front) {
    if (eff.cape) paint(g, CAPE.up)
    if (eff.backpack) paint(g, PACK_OVER_BACK)
  }
  if (eff.scarf) paint(g, SCARF[pose])
  if (eff.backpack && front) paint(g, STRAPS[pose])
  const face = costume ? COSTUME_FACE[costume]?.[pose] : undefined
  if (face) paint(g, face)
  if (eff.glasses) paint(g, GLASSES[pose])
  const hair = eff.hair ? HAIR[eff.hair][pose] : undefined
  if (hair) paint(g, hair.crown)
  paint(g, hat(eff.headwear, pose))
  if (hair) paint(g, hair.locks)
  if (costume === 'pumpkin') paint(g, PUMPKIN[pose])
  return g.map((r) => r.join(''))
}

/** Rows for down, up and left, three frames each (stand, step, other step). Right is the mirror of left. */
export function composeWalker(parts: WalkerParts): Record<Pose, string[][]> {
  const eff = effectiveParts(parts)
  const out = {} as Record<Pose, string[][]>
  for (const pose of POSES) {
    const legsSet = pose === 'left' ? SIDE_LEGS : FRONT_LEGS
    out[pose] = legsSet.map((legs) => composePose(eff, pose, legs))
  }
  return out
}

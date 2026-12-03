import { composeWalker, FIXED_COLORS, partsForBody, type WalkerParts } from './walkerParts.ts'

/**
 * Hand-drawn 16×16 sprites as character grids (our own designs). Each
 * character maps to a colour; '.' is transparent.
 */
export type Sprite = { rows: string[]; colors: Record<string, string> }

export const PLAYER_DOWN: Sprite = {
  // A walker in a teal beanie with headphones and a purple jacket.
  rows: [
    '................',
    '.....kkkkkk.....',
    '....kttttttk....',
    '...kttTTTTttk...',
    '...kttttttttk...',
    '..kHkkkkkkkkHk..',
    '..kHksssssskHk..',
    '..kHksEssEskHk..',
    '...kksssssskk...',
    '....kksssskk....',
    '...kppppppppk...',
    '..kspppPPpppsk..',
    '..kskppppppksk..',
    '...kkbbbbbbkk...',
    '....kbbkkbbk....',
    '....kkk..kkk....',
  ],
  colors: {
    k: '#1b1a2e',
    t: '#2fb3a6',
    T: '#8ff0e2',
    H: '#ffd84a',
    s: '#f6c79a',
    E: '#1b1a2e',
    p: '#7b4fc4',
    P: '#b48cf0',
    b: '#3b4a8a',
  },
}

export type Facing = 'down' | 'up' | 'left' | 'right'
export type Body = 'boy' | 'girl'

const WALKER_COLORS = { ...PLAYER_DOWN.colors, h: '#5a3a2a', ...FIXED_COLORS }

function mirror(rows: readonly string[]): string[] {
  return rows.map((r) => [...r].reverse().join(''))
}

/** Colour keys a walker can be dressed in: t/T hat, h/J hair, s skin, p/P shirt, b trousers, a/A/z accent; the rest are fixed. */
export type WalkerColors = Record<string, string>

/**
 * The walker in four directions, three frames each (stand, step, other step). Original design;
 * the parts (hair, hat, costume, accessories) are layered in `walkerParts.ts`. Right is the mirrored left.
 */
export function buildWalker(body: Body = 'boy', colors: WalkerColors = WALKER_COLORS, parts: WalkerParts = partsForBody(body)): Record<Facing, Sprite[]> {
  const rows = composeWalker(parts)
  const sprites = (frames: string[][]) => frames.map((r) => ({ rows: r, colors }))
  return {
    down: sprites(rows.down),
    up: sprites(rows.up),
    left: sprites(rows.left),
    right: sprites(rows.left.map(mirror)),
  }
}

/** The default walker. */
export const WALKER: Record<Facing, Sprite[]> = buildWalker()
export const DEFAULT_WALKER_COLORS: WalkerColors = WALKER_COLORS

/**
 * Which way the walker faces after moving by (dx, dy) in map units (y grows
 * southwards). Tiny moves keep the previous facing; near-diagonals keep the
 * current axis to avoid flicker.
 */
export function facingFrom(dx: number, dy: number, previous: Facing = 'down', minMove = 0.05): Facing {
  const ax = Math.abs(dx)
  const ay = Math.abs(dy)
  if (Math.max(ax, ay) < minMove) return previous
  const horizontalNow = previous === 'left' || previous === 'right'
  const bias = 1.25
  const horizontal = horizontalNow ? ax * bias >= ay : ax > ay * bias
  if (horizontal) return dx < 0 ? 'left' : 'right'
  return dy < 0 ? 'up' : 'down'
}

/** Walk-cycle frame for a time in ms: stand, step, stand, other step. */
export function walkFrame(ms: number, moving: boolean, frameMs = 140): number {
  if (!moving) return 0
  return [0, 1, 0, 2][Math.floor(ms / frameMs) % 4] ?? 0
}

export const CHECKPOINT: Sprite = {
  // A spinning "step gem" on a small plinth.
  rows: [
    '................',
    '.......kk.......',
    '......kYYk......',
    '.....kYWYYk.....',
    '....kYWYYYOk....',
    '...kYYYYYYOOk...',
    '....kOYYYOOk....',
    '.....kOYOOk.....',
    '......kOOk......',
    '.......kk.......',
    '................',
    '.....kkkkkk.....',
    '....kggggggk....',
    '....kGGGGGGk....',
    '.....kkkkkk.....',
    '................',
  ],
  colors: { k: '#1b1a2e', Y: '#ffd84a', W: '#fffbe0', O: '#e88a2a', g: '#9fd8ff', G: '#4a8ff0' },
}

/** The pending destination: a gold map pin with a ring, apart from the checkered finish flag (routing requirement 18.6). */
export const PENDING_PIN: Sprite = {
  rows: [
    '................',
    '.....kkkkkk.....',
    '....kYYYYYYk....',
    '...kYYWWYYYOk...',
    '...kYWWYYYYOk...',
    '...kYYYkkYYOk...',
    '...kYYYkkYYOk...',
    '...kYYYYYYOOk...',
    '....kYYYYOOk....',
    '....kOYYYOOk....',
    '.....kOYYOk.....',
    '......kOOk......',
    '.......kk.......',
    '................',
    '................',
    '................',
  ],
  colors: { k: '#1b1a2e', Y: '#ffd84a', W: '#fffbe0', O: '#e88a2a' },
}

export const FINISH_FLAG: Sprite = {
  rows: [
    '................',
    '...kk...........',
    '...kwkkkkkkkk...',
    '...kwKwKwKwKk...',
    '...kwwKwKwKwk...',
    '...kwKwKwKwKk...',
    '...kwwKwKwKwk...',
    '...kwkkkkkkkk...',
    '...kwk..........',
    '...kwk..........',
    '...kwk..........',
    '...kwk..........',
    '..kkwkk.........',
    '.kggggggk.......',
    '..kkkkkk........',
    '................',
  ],
  colors: { k: '#1b1a2e', w: '#fbf7ec', K: '#1b1a2e', g: '#5eaf48' },
}

export const START_MAT: Sprite = {
  rows: [
    '................',
    '................',
    '................',
    '................',
    '................',
    '................',
    '................',
    '................',
    '..kkkkkkkkkkkk..',
    '.krrrrrrrrrrrrk.',
    '.krRRRRRRRRRRrk.',
    '.krRrrrrrrrrRrk.',
    '.krRRRRRRRRRRrk.',
    '.krrrrrrrrrrrrk.',
    '..kkkkkkkkkkkk..',
    '................',
  ],
  colors: { k: '#1b1a2e', r: '#ff4f6d', R: '#ffd84a' },
}

export function paintSprite(ctx: CanvasRenderingContext2D, sprite: Sprite, x: number, y: number, scale = 1): void {
  sprite.rows.forEach((row, sy) => {
    for (let sx = 0; sx < row.length; sx++) {
      const color = sprite.colors[row[sx] ?? '.']
      if (!color) continue
      ctx.fillStyle = color
      ctx.fillRect(x + sx * scale, y + sy * scale, scale, scale)
    }
  })
}

/** Rows must be 16 characters so sprites line up with tiles. */
export function spriteIsValid(sprite: Sprite): boolean {
  return sprite.rows.length === 16 && sprite.rows.every((r) => r.length === 16 && [...r].every((c) => c === '.' || c in sprite.colors))
}

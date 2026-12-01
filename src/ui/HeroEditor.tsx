import { useEffect, useState, type CSSProperties, type ReactNode } from 'react'
import { BODIES, COSTUMES, defaultHairStyle, HAIR_STYLES, HEADWEARS, LOOK_TOGGLES, lookParts, PALETTES, walkerFor, type Costume, type HairStyle, type Headwear, type Look, type LookPart, type LookToggle } from '../hero/look.ts'
import { setLook, useLook } from '../hero/useLook.ts'
import { useI18n } from '../i18n/index.ts'
import type { Facing } from '../render/sprites.ts'
import { effectiveParts } from '../render/walkerParts.ts'
import type { PlainKey as TKey } from '../i18n/en.ts'
import { PixelSvg } from './PixelIcons.tsx'

const FRAME_MS = 180
/** Walk cycle per facing (stand, step, stand, other step), turning every two cycles. */
const TURNS: readonly Facing[] = ['down', 'left', 'up', 'right']
const reducedMotion = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches

/** The walker walking on the spot, turning now and then (still with reduced motion). */
export function WalkerPreview({ size }: { size: number }) {
  const { t } = useI18n()
  const look = useLook()
  const [tick, setTick] = useState(0)
  useEffect(() => {
    if (reducedMotion()) return
    const id = setInterval(() => setTick((n) => n + 1), FRAME_MS)
    return () => clearInterval(id)
  }, [])
  const facing = TURNS[Math.floor(tick / 8) % TURNS.length]!
  const frames = walkerFor(look)[facing]
  const frame = frames[[0, 1, 0, 2][tick % 4] ?? 0] ?? frames[0]!
  return (
    <span className="walker-preview" role="img" aria-label={t('look.preview')} data-testid="walker-preview" data-facing={facing}>
      <PixelSvg art={frame} size={size} />
    </span>
  )
}

const PART_KEY = {
  skin: 'look.skin',
  hair: 'look.hair',
  cap: 'look.cap',
  shirt: 'look.shirt',
  pants: 'look.pants',
  accent: 'look.accent',
} as const satisfies Record<LookPart, string>

const HAIR_KEY = {
  short: 'look.hairStyle.short',
  long: 'look.hairStyle.long',
  ponytail: 'look.hairStyle.ponytail',
  curly: 'look.hairStyle.curly',
  buzz: 'look.hairStyle.buzz',
  bun: 'look.hairStyle.bun',
} as const satisfies Record<HairStyle, string>

const COSTUME_KEY = {
  none: 'look.costume.none',
  witch: 'look.costume.witch',
  vampire: 'look.costume.vampire',
  skeleton: 'look.costume.skeleton',
  pumpkin: 'look.costume.pumpkin',
} as const satisfies Record<Costume, string>

const HEADWEAR_KEY = {
  cap: 'look.headwear.cap',
  beanie: 'look.headwear.beanie',
  witch: 'look.headwear.witch',
  tophat: 'look.headwear.tophat',
  none: 'look.headwear.none',
} as const satisfies Record<Headwear, string>

const TOGGLE_KEY = {
  glasses: 'look.acc.glasses',
  scarf: 'look.acc.scarf',
  backpack: 'look.acc.backpack',
} as const satisfies Record<LookToggle, string>

/** Hero tab: dress the walker. Saved on the device; the map and header use it. */
export function HeroEditor() {
  const { t } = useI18n()
  const look = useLook()
  const eff = effectiveParts(lookParts(look))
  const swatches = (part: LookPart) => (
    <div className="look-row" key={part}>
      <span className="look-label" id={`look-${part}`}>
        {t(PART_KEY[part])}
      </span>
      <div className="swatches" role="radiogroup" aria-labelledby={`look-${part}`} data-testid={`swatches-${part}`}>
        {PALETTES[part].map((color, i) => (
          <button
            key={color}
            type="button"
            role="radio"
            aria-checked={look[part] === i}
            aria-label={t('look.swatch', { part: t(PART_KEY[part]), n: i + 1 })}
            className={`swatch ${look[part] === i ? 'on' : ''}`}
            style={{ '--swatch': color } as CSSProperties}
            onClick={() => setLook({ ...look, [part]: i })}
          />
        ))}
      </div>
    </div>
  )
  /** One choice out of a list, as chunky buttons that wrap. */
  const choice = <T extends string>(id: string, list: readonly T[], value: T, keys: Record<T, TKey>, set: (v: T) => Partial<Look>) => (
    <div className="look-opts" role="radiogroup" aria-labelledby={`look-group-${id}`} data-testid={`opts-${id}`}>
      {list.map((v) => (
        <button key={v} type="button" role="radio" aria-checked={value === v} className={`pix-btn ${value === v ? 'on' : ''}`} onClick={() => setLook({ ...look, ...set(v) })}>
          {(t as (k: TKey) => string)(keys[v])}
        </button>
      ))}
    </div>
  )
  const group = (id: string, title: TKey, note: boolean, children: ReactNode) => (
    <div className="look-group" data-testid={`look-group-${id}`}>
      <h3 className="look-group-title" id={`look-group-${id}`}>
        {t(title)}
      </h3>
      {children}
      {note && <p className="hint look-note">{t('look.covered')}</p>}
    </div>
  )
  return (
    <div className="box look-box">
      <h2 className="box-title">{t('look.title')}</h2>
      <div className="look-stage">
        <WalkerPreview size={96} />
      </div>
      {group('hair', 'look.group.hair', eff.hair === null, [
        <div key="s">{choice('hair', HAIR_STYLES, look.hairStyle, HAIR_KEY, (hairStyle) => ({ hairStyle }))}</div>,
        swatches('hair'),
      ])}
      {group('costume', 'look.group.costume', false, choice('costume', COSTUMES, look.costume, COSTUME_KEY, (costume) => ({ costume })))}
      {group('accessories', 'look.group.accessories', look.glasses && !eff.glasses, [
        <div className="look-opts" key="t" data-testid="opts-accessories">
          {LOOK_TOGGLES.map((k) => (
            <button key={k} type="button" role="checkbox" aria-checked={look[k]} className={`pix-btn ${look[k] ? 'on' : ''}`} onClick={() => setLook({ ...look, [k]: !look[k] })}>
              {t(TOGGLE_KEY[k])}
            </button>
          ))}
        </div>,
        swatches('accent'),
      ])}
      {group('headwear', 'look.group.headwear', eff.headwear !== look.headwear, [
        <div key="h">{choice('headwear', HEADWEARS, look.headwear, HEADWEAR_KEY, (headwear) => ({ headwear }))}</div>,
        swatches('cap'),
      ])}
      {group('clothes', 'look.group.clothes', false, [
        <div className="look-row" key="body">
          <span className="look-label" id="look-body">
            {t('look.body')}
          </span>
          <div className="segmented small" role="radiogroup" aria-labelledby="look-body">
            {BODIES.map((b) => (
              <button
                key={b}
                type="button"
                role="radio"
                aria-checked={look.body === b}
                className={`pix-btn ${look.body === b ? 'on' : ''}`}
                onClick={() => setLook({ ...look, body: b, hairStyle: defaultHairStyle(b) })}
              >
                {t(b === 'boy' ? 'look.boy' : 'look.girl')}
              </button>
            ))}
          </div>
        </div>,
        swatches('skin'),
        swatches('shirt'),
        swatches('pants'),
      ])}
    </div>
  )
}

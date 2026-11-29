import { useState } from 'react'
import { ghostSprite, type GhostPose } from '../ghost/art.ts'
import type { SightNamedKey } from '../ghost/director.ts'
import type { PlainKey } from '../i18n/en.ts'
import type { PacerStatus } from '../ghost/pacer.ts'
import { useI18n } from '../i18n/index.ts'
import { PixelSvg } from './PixelIcons.tsx'
import type { GhostSay } from './useGhost.ts'

type Props = {
  say: GhostSay | undefined
  status: PacerStatus
  /** Metres from the hero to Wisp along the route (positive: the hero is ahead). Shown in the status. */
  gapM?: number
}

/**
 * Wisp's chip at the top of the quest's bottom card (always on screen, folded or not, clear of the map buttons). A line the ghost says wins over the pace status:
 * "Ahead of the ghost · +N m Nice pace!", "Wisp is N m ahead" or "Keeping pace with the ghost" (G6.5). The words
 * also go to a polite live region that is always on screen (hidden from sight when empty); it takes them when the
 * status or the line changes, so a gap that grows a metre is not announced every tick. The bubble is decoration.
 */
export function GhostHud({ say, status, gapM }: Props) {
  const { t } = useI18n()
  const m = Math.abs(Math.round(gapM ?? 0))
  const paceText = status === 'ahead' ? t('ghost.pace.ahead', { m }) : status === 'behind' ? t('ghost.pace.behind', { m }) : status === 'on' ? t('ghost.pace.on') : ''
  const text = say ? (say.name !== undefined ? t(say.key as SightNamedKey, { name: say.name }) : t(say.key as PlainKey)) : paceText
  const pose: GhostPose = say?.pose ?? 'float'
  // What the live region says: refreshed only when the status, the line or the language changes.
  const liveKey = `${say?.id ?? 0}|${status}|${t('ghost.label')}`
  const [spoken, setSpoken] = useState({ key: liveKey, text })
  if (spoken.key !== liveKey) setSpoken({ key: liveKey, text })
  return (
    <>
      <div className={`ghost-hud ${text ? '' : 'quiet'} ${status === 'behind' && !say ? 'behind' : ''}`} data-testid="ghost-hud" data-pose={pose} aria-hidden="true">
        <span key={say?.id ?? 0} className={`ghost-face ${pose === 'boo' ? 'pop' : ''}`}>
          <PixelSvg art={ghostSprite(pose)} size={32} />
        </span>
        <span className="ghost-text">{text}</span>
      </div>
      <p className="sr-only" role="status" aria-live="polite" aria-label={t('ghost.label')} data-testid="ghost-live">
        {spoken.key === liveKey ? spoken.text : text}
      </p>
    </>
  )
}

import { useEffect } from 'react'
import { useI18n } from '../i18n/index.ts'
import { formatKmShort } from '../i18n/format.ts'
import type { DestPin } from '../app/appState.ts'

type Props = {
  /** Destination-pick mode: the banner is up. */
  picking: boolean
  /** The pending pin, if one was dropped. */
  pin: DestPin | undefined
  /** Straight-line metres from the start to the pin. */
  pinM?: number
  onConfirm: () => void
  onCancel: () => void
}

/** The elements a key press belongs to: Enter there keeps its own action. */
const ownsEnter = (t: EventTarget | null) => t instanceof HTMLElement && (t.closest('button, a, input, textarea, select, [role="combobox"], [role="option"]') !== null || t.isContentEditable)

/**
 * Destination picking over the map (routing requirement 18): the banner "Tap the map to choose where
 * you are going" and, for a pending pin, the bar with "Go here" and "Cancel". Escape cancels, Enter
 * confirms. Props in, callbacks out.
 */
export function DestPick({ picking, pin, pinM, onConfirm, onCancel }: Props) {
  const { t, locale } = useI18n()
  const none = pin?.street?.none === true
  const active = picking || pin !== undefined

  useEffect(() => {
    if (!active) return
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey) return
      if (e.key === 'Escape') {
        e.preventDefault()
        onCancel()
      } else if (e.key === 'Enter' && pin && !none && !ownsEnter(e.target)) {
        e.preventDefault()
        onConfirm()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [active, pin, none, onConfirm, onCancel])

  const km = pinM === undefined ? undefined : formatKmShort(pinM, locale)
  const street = pin?.street?.name ? t('map.finish', { name: pin.street.name }) : t('map.finishStreet')
  const text = none ? t('map.finishNone') : km ? t('map.finishAt', { text: street, km }) : street
  return (
    <>
      {picking && (
        <div className="map-banner top dest-banner" role="status" data-testid="dest-banner">
          <span>{t('dest.pickBanner')}</span>
          <button type="button" className="pix-btn small-text dest-touch" data-testid="dest-pick-cancel" onClick={onCancel}>
            {t('dest.pickCancel')}
          </button>
        </div>
      )}
      {pin && (
        <div className="map-banner dest-bar" role="group" aria-label={t('dest.pinBar')} data-testid="dest-bar" data-none={none ? 'true' : undefined}>
          <span data-testid="dest-bar-text">{text}</span>
          <button type="button" className="pix-btn small-text primary dest-touch" data-testid="dest-go" aria-label={t('dest.goAria')} disabled={none} onClick={onConfirm}>
            {t('dest.go')}
          </button>
          <button type="button" className="pix-btn small-text dest-touch" data-testid="dest-pin-cancel" aria-label={t('dest.pinCancelAria')} onClick={onCancel}>
            {t('dest.pinCancel')}
          </button>
        </div>
      )}
    </>
  )
}

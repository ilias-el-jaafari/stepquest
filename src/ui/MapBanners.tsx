import { formatKmShort } from '../i18n/format.ts'
import { useI18n } from '../i18n/index.ts'

type Props = {
  picking: boolean
  /** The last avoid-street tap found no street. */
  noStreet: boolean
  /** Map pieces in, of all, while the streets of an area load. */
  loading: { done: number; total: number } | undefined
  /** The street the A → B finish snapped to (requirement 25.7): its name, or none for a street without one. */
  finish?: { name?: string; none?: boolean }
  /** Straight-line metres from the start to the finish (requirement 26.9). */
  finishM?: number
  askHere: boolean
  /** Destination picking is on screen (banner or pin bar): its pieces take the finish note's place (routing requirement 18). */
  destActive?: boolean
  onCancelPick: () => void
  onLocate: () => void
  onDismissAsk: () => void
}

/** Banners over the map: picking a street, loading an area, or offering the walker's position. */
export function MapBanners(p: Props) {
  const { t, locale } = useI18n()
  const pickBanner = p.picking || p.noStreet
  const areaBanner = !p.picking && !p.noStreet && !p.destActive && (p.loading !== undefined || p.askHere)
  const km = p.finishM === undefined ? undefined : formatKmShort(p.finishM, locale)
  const street = p.finish?.name ? t('map.finish', { name: p.finish.name }) : t('map.finishStreet')
  const finishText = p.finish?.none ? t('map.finishNone') : km ? t('map.finishAt', { text: street, km }) : street
  return (
    <>
      {p.finish && !pickBanner && !areaBanner && !p.destActive && (
        <div className="map-banner finish-note" role="status" data-testid="finish-note" data-finish-m={p.finishM === undefined ? undefined : Math.round(p.finishM)}>
          <span>{finishText}</span>
        </div>
      )}
      {pickBanner && (
        <div className="map-banner" role="status">
          <span>{p.picking ? t('safety.picking') : t('safety.noStreet')}</span>
          <button type="button" className="pix-btn small-text" onClick={p.onCancelPick}>
            {t('safety.cancel')}
          </button>
        </div>
      )}
      {areaBanner && (
        <div className="map-banner area-toast" role="status" data-testid="area-toast">
          {p.loading !== undefined ? (
            <span>{p.loading.total > 0 ? t('area.loading', { done: p.loading.done, total: p.loading.total }) : t('plan.streetsStart')}</span>
          ) : (
            <>
              <span>{t('area.askHere')}</span>
              <button type="button" className="pix-btn small-text" onClick={p.onLocate}>
                {t('loc.use')}
              </button>
              <button type="button" className="pix-btn small-text" onClick={p.onDismissAsk} aria-label={t('info.close')}>
                ×
              </button>
            </>
          )}
        </div>
      )}
    </>
  )
}

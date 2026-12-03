import { useSyncExternalStore } from 'react'
import { useI18n } from '../i18n/index.ts'
import { forceDayOn, setForceDayOn, subscribeForceDay } from '../render/forceDay.ts'

/** Temporary recording aid (force-day spec): its own box in the Bag tab, apart from the simulate-walk box. */
export function ForceDayBox() {
  const { t } = useI18n()
  const on = useSyncExternalStore(subscribeForceDay, forceDayOn)
  return (
    <div className="box">
      <h2 className="box-title">{t('forceDay.title')}</h2>
      <p className="hint">{t('forceDay.hint')}</p>
      <label className="check">
        <input type="checkbox" data-testid="force-day-toggle" checked={on} onChange={(e) => setForceDayOn(e.target.checked)} />
        <span>{t('forceDay.label')}</span>
      </label>
    </div>
  )
}

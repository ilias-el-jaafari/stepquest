import { useEffect, useId, useRef, useState, useSyncExternalStore, type KeyboardEvent } from 'react'
import type { LatLon } from '../geo/geo.ts'
import type { DestinationSearch as Search } from '../geocode/search.ts'
import type { Suggestion } from '../geocode/photon.ts'
import { useI18n } from '../i18n/index.ts'
import { GhostNote } from './GhostNote.tsx'
import { PixelIcon } from './PixelIcons.tsx'

type Props = {
  search: Search
  /** The finish on the plan now: when a map tap changes it, the text of an earlier choice is forgotten. */
  finish: LatLon | undefined
  onChoose: (s: Suggestion) => void
  /** "Pick on map": collapse the planner and wait for a tap (routing requirement 18.1). */
  onPickMap: () => void
}

const key = (p: LatLon) => `${p.lat},${p.lon}`

/** "Where do you want to go?": an ARIA combobox over `DestinationSearch` (routing requirement 17). Props in, callbacks out. */
export function DestinationField({ search, finish, onChoose, onPickMap }: Props) {
  const { t } = useI18n()
  const state = useSyncExternalStore(search.subscribe, search.getState)
  const [text, setText] = useState('')
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(-1)
  const chosen = useRef<string>(undefined)
  const id = useId()
  const listId = `${id}-list`
  const optionId = (i: number) => `${id}-opt-${i}`

  // A finish set another way (a map tap, a mode change) is not the text still in the field.
  const finishKey = finish ? key(finish) : undefined
  useEffect(() => {
    if (chosen.current !== undefined && finishKey !== chosen.current) {
      chosen.current = undefined
      setText('')
    }
  }, [finishKey])

  const results = state.status === 'results' ? state.results : []
  const listOpen = open && results.length > 0
  const message =
    state.status === 'short' ? 'dest.min' : state.status === 'loading' ? 'dest.searching' : state.status === 'empty' ? 'dest.empty' : state.status === 'far' ? 'dest.far' : state.status === 'offline' ? 'dest.offline' : state.status === 'error' ? 'dest.error' : undefined
  const failed = state.status === 'empty' || state.status === 'far' || state.status === 'offline' || state.status === 'error'

  const choose = (s: Suggestion) => {
    chosen.current = key(s)
    setText(s.label)
    setOpen(false)
    setActive(-1)
    search.clear()
    onChoose(s)
  }
  const type = (value: string) => {
    chosen.current = undefined
    setText(value)
    setOpen(true)
    setActive(-1)
    search.setQuery(value)
  }
  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown' && results.length) {
      e.preventDefault()
      setOpen(true)
      setActive((a) => (a + 1) % results.length)
    } else if (e.key === 'ArrowUp' && results.length) {
      e.preventDefault()
      setOpen(true)
      setActive((a) => (a <= 0 ? results.length - 1 : a - 1))
    } else if (e.key === 'Enter') {
      const picked = listOpen ? results[active >= 0 ? active : 0] : undefined
      if (picked) {
        e.preventDefault()
        choose(picked)
      }
    } else if (e.key === 'Escape' && listOpen) {
      e.preventDefault()
      e.stopPropagation()
      setOpen(false)
      setActive(-1)
    }
  }

  return (
    <div className="dest" data-testid="dest">
      <label className="field" htmlFor={`${id}-input`}>
        <span className="box-title">{t('dest.label')}</span>
      </label>
      <span className="input-row">
        <input
          id={`${id}-input`}
          type="text"
          role="combobox"
          aria-expanded={listOpen}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={listOpen && active >= 0 ? optionId(active) : undefined}
          autoComplete="off"
          autoCorrect="off"
          spellCheck={false}
          enterKeyHint="search"
          name="destination"
          placeholder={t('dest.placeholder')}
          value={text}
          onChange={(e) => type(e.target.value)}
          onFocus={() => setOpen(true)}
          onBlur={() => setOpen(false)}
          onKeyDown={onKeyDown}
        />
        {text && (
          <button
            type="button"
            className="pix-btn small-text dest-clear"
            aria-label={t('dest.clear')}
            // Keep the focus in the field.
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => {
              chosen.current = undefined
              setText('')
              setOpen(false)
              search.clear()
            }}
          >
            ×
          </button>
        )}
        <button type="button" className="pix-btn small-text dest-pick" data-testid="dest-pick" aria-label={t('dest.pickAria')} onClick={onPickMap}>
          <PixelIcon name="pin" size={20} />
          <span>{t('dest.pick')}</span>
        </button>
      </span>
      <ul id={listId} role="listbox" aria-label={t('dest.results')} className="dest-list" hidden={!listOpen} data-testid="dest-list">
        {results.map((s, i) => (
          <li
            key={s.id}
            id={optionId(i)}
            role="option"
            aria-selected={i === active}
            className={`dest-option ${i === active ? 'on' : ''}`}
            // A press must not blur the field first (that would close the list before the click lands).
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => choose(s)}
          >
            {s.label}
          </li>
        ))}
      </ul>
      <p className="sr-only" role="status" aria-live="polite">
        {listOpen ? t('dest.count', { n: results.length }) : ''}
      </p>
      {listOpen && (
        <p className="dest-credit" data-testid="dest-credit">
          {t('dest.credit')}
        </p>
      )}
      {!finish && !message && (
        <p className="hint" data-testid="dest-hint-pick">
          {t('dest.hintPick')}
        </p>
      )}
      {message && !failed && (
        <p className="hint" role="status" data-testid="dest-hint">
          {t(message)}
        </p>
      )}
      {message && failed && (
        <GhostNote role="status" testId="dest-error">
          <p>{t(message)}</p>
        </GhostNote>
      )}
    </div>
  )
}

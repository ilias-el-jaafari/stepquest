import { useEffect, useState } from 'react'
import type { LatLon } from '../geo/geo.ts'
import { DestinationSearch } from '../geocode/search.ts'
import { R_FAR_M } from '../lod/config.ts'
import type { Locale } from '../i18n/index.ts'

type Args = { bias: () => LatLon; locale: Locale; online: boolean }

/**
 * The destination search of the A → B planner (routing requirement 17): one machine per app, biased to the start (the
 * player's location), limited to the far-pick range, in the app's language. Nothing is requested until someone types.
 */
export function useDestinationSearch({ bias, locale, online }: Args): DestinationSearch {
  const [search] = useState(
    () =>
      new DestinationSearch({
        fetch: (input, init) => globalThis.fetch(input, init),
        bias,
        lang: () => locale,
        online: () => online,
        maxRangeM: R_FAR_M,
      }),
  )
  // The newest language and connection are read when a request is sent.
  useEffect(() => {
    search.configure({ bias, lang: () => locale, online: () => online })
  }, [search, bias, locale, online])
  useEffect(() => () => search.dispose(), [search])
  return search
}

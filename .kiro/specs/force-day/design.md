# Force daytime: Design

Part of the StepQuest specs; see [../README.md](../README.md). Requirements: [requirements.md](requirements.md).

## Shape

One external store, `src/render/forceDay.ts`, modelled on `src/decor/pref.ts`: `forceDayOn`, `setForceDayOn`, `subscribeForceDay`, `resetForceDayPref` (tests), `DAYLIGHT_MINUTES` (12 × 60) and `forcedDaylightMs(now)` (`atLocalMinutes(now, DAYLIGHT_MINUTES)`). Storage key `FORCE_DAY_STORAGE_KEY = stepquest.forceDay` in `src/config/brand.ts`; value `'1'` is on, anything else or a storage error is off. A write that fails keeps the in-memory value for the visit.

The lighting clock has three layers in `LightingLayer`: `clockAt` (demo) over `clockOverride` (`?time=`) over the real clock. The toggle only chooses what is passed to `setClockOverride`, so the demo still wins and nothing in the renderer changes.

## Hook points (delete these to remove the feature)

1. `src/render/forceDay.ts` and `forceDay.test.ts` (the module).
2. `src/config/brand.ts`: `FORCE_DAY_STORAGE_KEY`.
3. `src/ui/ForceDayBox.tsx` and `ForceDayBox.test.tsx` (the Bag box).
4. `src/ui/BagSheet.tsx`: the `ForceDayBox` import and its one element.
5. `src/ui/MapView.tsx`: `applyClock` (replaces the `setClockOverride(parseTimeParam(...))` line) and the `subscribeForceDay` effect; `MapView.forceDay.test.tsx`.
6. `src/ui/QuestScreen.tsx`: the `forceDay` store read and its branch in `lightMs`.
7. `src/i18n/en.ts` and `es.ts`: `forceDay.title`, `forceDay.label`, `forceDay.hint`.
8. This spec folder and its row in `../README.md`.

## Testing

- `forceDay.test.ts`: default off, persistence across a reset, storage failure, `forcedDaylightMs` is local noon, `lightingAt` at that time is phase `day` with lamps 0 for a December night in València.
- `ForceDayBox.test.tsx`: label EN and ES, starts off, click on and off, localStorage written.
- `MapView.forceDay.test.tsx`: the renderer's clock override is noon when on, follows a toggle on an open map, and is the `?time=`/real clock when off.

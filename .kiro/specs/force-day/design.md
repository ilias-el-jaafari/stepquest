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
6. `src/ui/QuestScreen.tsx`: the `forceDay` store read, its branch in `lightMs` and the `!forceDay &&` guard on the `hud-gps` row (FD4); `QuestScreen.forceDay.test.tsx`.
7. `src/i18n/en.ts` and `es.ts`: `forceDay.title`, `forceDay.label`, `forceDay.hint`.
8. FD5: `setSimSpeed` in `src/ui/useQuestRunner.ts`, the `onSimSpeed` prop and `hud-sim-speed` block in `src/ui/QuestScreen.tsx`, its `.hud-sim-speed` rules in `src/index.css`, the `onSimSpeed` line in `src/App.tsx`, the `useQuestRunner.simSpeed` and `QuestScreen.simSpeed` tests.
9. This spec folder and its row in `../README.md`.

## Testing

- `forceDay.test.ts`: default off, persistence across a reset, storage failure, `forcedDaylightMs` is local noon, `lightingAt` at that time is phase `day` with lamps 0 for a December night in València.
- `ForceDayBox.test.tsx`: label EN and ES, starts off, click on and off, localStorage written.
- `MapView.forceDay.test.tsx`: the renderer's clock override is noon when on, follows a toggle on an open map, and is the `?time=`/real clock when off.
- `QuestScreen.forceDay.test.tsx`: a simulated quest with the toggle on has no `hud-gps` node (also with the wake lock active); with it off the badge shows.
- `QuestScreen.simSpeed.test.tsx` and `useQuestRunner.test.tsx`: folded or real-GPS or demo quests have no `hud-sim-speed`; expanded simulated quest has it; choosing ×10 sets `quest.sim.timeScale` to 10 on the same quest (id, `alongM` kept).

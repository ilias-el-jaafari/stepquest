# Demo mode: Tasks

Part of the StepQuest specs; see [../README.md](../README.md). Requirements: [requirements.md](requirements.md), design: [design.md](design.md).

- [x] 77. Self-playing demo run (`?demo=1`)
  - [x] 77.1 Spec: requirements D1 to D6, design, tasks
  - [x] 77.2 `demo/script.ts` and `demo/camera.ts` (pure): URL, constants, time warp, progress, clock, camera blend, timeline, shot; unit tests
    - _Requirements: D1.1, D1.2, D3.2, D3.5, D4.1, D4.2, D5.1, D5.2_
  - [x] 77.3 `LightingLayer.setClockAt` and `MapRenderer.setClockAt` / `autoShot`; `MapView` props `clockAt` and `shot`
    - _Requirements: D4.1, D5.1_
  - [x] 77.4 App wiring: `demoAppState`, no saving, fixed night weights, `useDemoRun`, `useArea` demo (bundled only, no streaming), runner without store, audio armed for the first tap, language from the URL
    - _Requirements: D1, D2, D3.1, D3.7_
  - [x] 77.5 `QuestScreen` demo: clock and camera from progress, tap stops the camera, reduced motion, dialogues move on by themselves (`DialogueBox.autoNextMs`)
    - _Requirements: D3.3, D3.4, D4.3, D4.4_
  - [x] 77.6 App test with failing `fetch`: whole run to the summary, tap, reduced motion, normal visit unchanged
    - _Requirements: D2, D3, D4.3, D4.4, D5.1_
- [x] 79.8 The HUD of the demo run has no "Simulation ×N" badge (`QuestScreen`, `AppDemo.test.tsx`)
  - _Requirements: D7.1, D7.2_

- [x] 85.3 Wisp in the demo: pacer at the demo time scale, night scare at dusk (see [ghost-guide tasks](../ghost-guide/tasks.md))
  - _Requirements: D8.1, D8.2_

- [x] 93. The simulated walker takes every turn (requirement D9, quest 6i)
  - [x] 93.1 Spec: D9, quest 6g.2 amended and 6i, design notes
  - [x] 93.2 Failing tests first: L, U, zig-zag regression and a fast-check property over random polylines with sharp turns (`quest/cornerTurn*.test.ts`)
    - _Requirements: D9.1 to D9.4_
  - [x] 93.3 `RouteWalker`: no placement at observed jumps in a simulation; real-GPS projection capped at the observed progress plus 25 m
    - _Requirements: D9.1, D9.2, quest 6i.3_
  - [x] 93.4 `snapToRoute` window from `plausibleAheadM`, monotonic `alongM` in `applyFix`
    - _Requirements: D9.5, quest 6i.1, 6i.2_
- [x] 94. The welcome dialogue replayed after every gem (requirement D10)
  - [x] 94.1 Spec: D10
  - [x] 94.2 Failing test first: `ui/QuestScreen.dialogue.test.tsx` (demo timing and normal quest, gem while the welcome is open)
    - _Requirements: D10.1_
  - [x] 94.3 `QuestScreen`: the welcome shows only while no gem is collected (the pickup dialogue unmounted it before it could close itself, so `startDone` stayed false)
    - _Requirements: D10.1_

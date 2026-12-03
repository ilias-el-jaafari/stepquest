# Ghost guide: tasks

## Smooth walker (quest requirement 6g)

- [x] 84.1 `RouteLine` and `RouteWalker`: constant pace along the route in a simulation, monotonic progress with a 15 m back tolerance for real GPS
  - _Requirements: quest 6g.1 to 6g.4_
- [x] 84.2 `OverlayLayer` places the hero through `RouteWalker` (facing from the route, off-route fixes drawn where they are); `QuestScreen` passes `simMps` and `offRoute`
  - _Requirements: quest 6g.1 to 6g.4, map-rendering 27.1_
- [x] 84.3 Property tests: monotonic across frames and fixes, ±10 % of speed × dt at ×1, ×5, ×20 with irregular frames, no step back at fix boundaries; golden frames keep their hashes (their quest is marked off-route)
  - _Requirements: quest 6g.5_
- [x] 84.4 Hook `walker-progress-tests` runs these tests when `walkerMotion.ts`, `routeWalker.ts`, `simulate.ts` or `simSource.ts` is saved

## The ghost

- [x] 85.1 `ghost/art.ts`: four sprites, phases, bob; tests for validity
  - _Requirements: G1_
- [x] 85.2 `OverlayLayer.drawGhost`: cached sprite blit, mirror, lantern glow, reduced motion
  - _Requirements: G1, G6.3, G7.2_
- [x] 86.1 `ghost/pacer.ts`: pace, plan, pause, rebase, status with hysteresis; unit and property tests
  - _Requirements: G6.1, G6.3 to G6.6_
- [x] 86.2 `useGhost`, `GhostHud`, planner line "Ghost pace", demo and simulator rates
  - _Requirements: G6.2, G6.4, G6.5, G6.7, G7.1_
- [x] 87.1 `ghost/director.ts`, gem comments, night scare once per quest
  - _Requirements: G3, G5_
- [x] 87.2 Onboarding hosted by Wisp (replayable from Settings), summary guest with spin and sparkles
  - _Requirements: G2, G4_
- [x] 87.3 EN/ES copy (`ghost.*`, `result.ghostPace*`, `summary.ghost`, `onboarding.*`), steering notes (`visual-style.md`, `copy-voice.md`, `structure.md`)
  - _Requirements: G8_
- [x] 87.4 `npm test`, `npx tsc -b`, `npm run lint`, `npm run build`

## Polish from browser review

- [x] 90.1 Wisp's face redrawn (two spaced 2×2 eyes, cheek blush, one-pixel mouth; boo and happy mouths), 1.5× on the map, fainter night glow; `ghost/art.test.ts`
  - _Requirements: G1.3 to G1.5_
- [x] 90.2 Demo choreography: `gapScript` on `PacerPlan`, `DEMO_GAP_KEYS` and `demoGapScript` in `demo/script.ts`, `useGhost({ demo })`; tests in `demo/script.test.ts`
  - _Requirements: D8.2_
- [x] 90.3 Pacer status not readable in the quest. Root cause: `.ghost-hud` was absolutely placed at `top: 112px`, the same place as the top card's second row and the sound or GPS banners, so the card covered it. It is now in the flow of the bottom card (`QuestScreen`), with the gap (`useGhost.gapM`, `ghost.gapAhead` / `ghost.gapBehind`); the dialogue box sits above the card by its measured height (`--hud-h`). Tests in `GhostHud.test.tsx`
  - _Requirements: G6.5_
- [x] 90.4 Wisp hidden in the demo at about 8 s. Root causes: the speech bubble (anchored at the hero) was drawn after Wisp and covered it; and while the hero was animating, `animating ||= this.drawGhost(...)` short-circuited and never drew Wisp at all. Now the ghost is placed first (`ghostPlace`), the bubble steps aside from its box (`drawBubble(..., avoid)`: other side of the hero, then above or below the ghost), and the ghost is drawn last, always. Tests in `bubble.test.ts`, `ghostOverlay.test.ts`
  - _Requirements: G1_

## Polish from browser review (sight mentions)

- [x] 91.4 Wisp's sight mention radius is 35 m (`PASS_M`); the draw radius stays 50 m. See the [landmarks tasks](../landmarks/tasks.md).

## Field test: the hero waited for Wisp (task 94)

- [x] 94.1 Spec: G6.3, G6.5, G6.6 amended, G9 and G10, design "Hero and ghost are separate", copy-voice table
- [x] 94.2 Failing tests first: hero faster and slower than 5 km/h through the overtake with Wisp's pose and plan changing (`render/heroNotGated.test.ts`); pacer properties (pure in time, clamped, independent of the hero); thresholds; overtake once
  - _Requirements: G6.3, G6.6, G9.3, G10.1_
- [x] 94.3 Root cause fix: Wisp out of `QuestOverlay` (`MapView` `ghost` prop, `MapRenderer.setGhost`, `OverlayLayer.setGhost`); `setQuest` re-aims the glide only on a new fix
  - _Requirements: G9.1, G9.2_
- [x] 94.4 Pace point `6 m (now 2 m, N2) + pace × elapsed` drawn as is; thresholds ±12/±8; chip copy `ghost.pace.*` with `{m}` (EN/ES), `ghost.gap*` removed; `ghost.overtake` line once, deferred behind a showing line
  - _Requirements: G6.3, G6.5, G6.6, G10_
- [x] 94.5 The chip's gap is measured from the hero the map shows (`MapRenderer.heroAlongM`, `heroProbe`): with the quest's trailing progress it said "Wisp is 14 m ahead" while both walked together in the simulator
  - _Requirements: G6.5_
- [x] 94.6 `npm test`, `npx tsc -b`, `npm run lint`, `npm run build`; J1 shots (`J1-demo-turn-es-390x844.png`, `J1-ghost-behind-es-390x844.png`), perf `J1-night`

## Bug: a new line cut the overtake cheer short (demo)

- [x] 95.1 Spec: G10.4 (a started line keeps its minimum time; newer non-urgent lines queue; only the night scare cuts)
- [x] 95.2 Failing tests first: `ghost/director.test.ts` (`LineQueue`), `ghost/lineQueue.property.test.ts`, `ui/useGhost.test.tsx` (overtake then gem 0.5 s later; Boo cuts)
  - _Requirements: G10.4_
- [x] 95.3 Fix: `enqueueLines` / `advanceLines` in `ghost/director.ts`, used by `useGhost` for every line
  - _Requirements: G10.4_

## Field test on an iPhone: Wisp started with a big lead (task N2)

- [x] N2.1 Root cause (see design "Start of a real walk"): the real-walk clock started at the first GPS fix while the walker still stood; Wisp gained 1.4 m/s of lead, 20 to 40 m after 15 to 30 s; the constant lead of 6 m added to it
  - _Requirements: G6.8, G6.9_
- [x] N2.2 Spec: G6.3, G6.4, G6.8, G6.9; `GHOST_LEAD_M` 6 m to 2 m in docs, comments and `steering/visual-style.md`
- [x] N2.3 Tests: pacer unit and properties (lead exactly 2 m at t = 0; never more than 2 m ahead at the start; plan independent of the hero), `useGhost` real-walk start (paused until 3 m walked, jitter never starts it, level start, pace x 10 s later); simulator and demo unchanged. Updated tests that encoded 6 m: `ui/useGhost.test.tsx` (`heroAt`, first-fix test), `ghost/pacer.property.test.ts` (title), `ghost/director.test.ts` (comment)
  - _Requirements: G6.8, G6.9_
- [x] N2.4 Fix: `START_WALK_M`, `GHOST_LEAD_M = 2`; `useGhost` re-anchors the plan at the hero's progress when the odometer reaches 3 m
  - _Requirements: G6.8, G6.9_
- [x] N2.5 `npm run lint`, `npx tsc -b`, `npm test`, `TZ=UTC CI=true npx vitest run`, `npm run build`

## Wisp covers the hero when level (task N4)

- [x] N4.1 Spec: G11 (requirements), "Wisp beside the hero" (design)
- [x] N4.2 Tests first: `ghost/side.test.ts`, `ghost/side.property.test.ts`, `render/ghostOverlay.test.ts` (boxes at gap 0 and 30 m)
  - _Requirements: G11.1-G11.5_
- [x] N4.3 Implement: `ghost/side.ts`, `OverlayLayer.ghostPlace` (offset, side state, `boxes()`), hero drawn before Wisp's place is computed
  - _Requirements: G11.1-G11.6_
- [x] N4.4 `npm run lint`, `npx tsc -b`, `npm test`, `TZ=UTC CI=true npx vitest run`, `npm run build`

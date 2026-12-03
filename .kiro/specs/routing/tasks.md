# Routing: Implementation Plan

Part of the StepQuest specs; see [../README.md](../README.md). Task numbers are the original ids from the single spec, so they are not consecutive here. Do not tick a task until `npm test`, `npx tsc -b`, `npm run lint` and `npm run build` pass.

## Phase 1 — Route planner and tile map

- [x] 8. Walking graph, A*, loop and A→B planners tuned to ±5 %, feasibility reasons, checkpoints
  - _Requirements: 3.1–3.8, 4.1, 4.2_

## Phase 3 — Visual polish

- [x] 33. Run planning in a Web Worker if larger live areas make the UI stutter (done with task 54: plans and reroutes run in a worker with a synchronous fallback)

## Mobile design

- [x] 49d. Polish: the planner folds on phones once a route is ready (and the quest HUD starts folded); distance to the next checkpoint measured along the route; long A→B goals hit ±5 % with a side loop; strong penalty for walking a street twice; neutral fallback wording; straight kerbs on shallow diagonal streets; walked footprints kept after a reroute; Pages workflow on Node 24 actions
- [x] 51b. Field fix: routes go around roundabouts (ring detection incl. split arcs and untagged loops, island edges removed from the walking graph, ways split at out-of-box nodes instead of chords); tests on synthetic plazas and the Benicalap fixture
- [x] 54. Fast rerouting (requirement 7c): timing test on the Benicalap map; planning and rerouting in a Web Worker with a typed protocol, latest-wins and an inline fallback; local reconnect to the planned route within the step budget before a full replan; edge-cost cache; off-route decision after 20 m instead of 30 m; tests for the protocol, stale requests, reconnect (budget, gem order, stale patch) and the debounce

## Property-based tests

- [x] 56. Property tests with fast-check (`routing.property.test.ts`, `roundabout.property.test.ts`, `src/quest/reroute.property.test.ts`) for P-R1 to P-R4, P-RA1, P-RA2 and P-RR1 to P-RR3 in `design.md`: random seeds, starts and goals on the Benicalap fixture, random roundabout rings, random off-route positions; fixed seed 20261204. No source bug found in this area; the float32 edge costs versus the float64 `min` needed a `Math.fround` in the test, which is only a precision note.

## Architecture review follow-up (Nov 2026)

Each bug task starts with a failing regression test (fixture-based, Benicalap, no network) before the fix, per the project's quality bar. Performance tasks are measured against `rerouteBench.test.ts`'s approach and a new `planBench.test.ts`. See "Architecture review (Nov 2026)" in `design.md` for the problems and target design; requirement numbers are in `requirements.md`.

- [x] 61.1 Loop mode "too short": failing test first (a target below the smallest triangle size returns `noMatch` today instead of `tooShort`), then make `planLoop` report `tooShort` with `minSteps` below its floor size, mirroring `planOneWay`
  - _Requirements: 3.9_
- [x] 61.2 `maxSteps` on every infeasible Loop result: failing test first (a `noMatch` with no `maxSteps` even though a longest attempt exists), then track and report the longest attempt's steps on every `ok: false` path in `planLoop`, matching `planOneWay`'s existing `longest`/`track` pattern
  - _Requirements: 3.10_
- [x] 61.3 Step-count range guard: failing test first (`targetSteps` below `MIN_STEPS` or above `MAX_STEPS` currently runs the full tuning search), then add a shared guard in `planRoute` returning a new `outOfRange` reason with `minSteps`/`maxSteps` set to the allowed bounds, before any snapping (guard lives in `planLoop` and `planOneWay`; UI strings `error.outOfRange` added in en and es)
  - _Requirements: 8.6_
- [x] 61.4 Empty-graph regression test: a fixture `OsmData` with zero walkable ways builds a zero-size `WalkGraph`, and `planRoute` reports `unreachable` for both modes (no production change expected; this guards problem 8 of the review)
  - _Requirements: 8.7_
- [x] 61.5 Shared-exclusion invariant tests: a property test asserting two `WalkGraph`s built from the same `OsmData` have identical edge sets, and a test asserting no graph edge belongs to a way with `access=no|private` or `foot=no|use_sidepath|private`
  - _Requirements: 8.3_
- [x] 61.6 Crossings (scope set by the product owner: safety and night weights NOT changed): `safetyFactor` is untouched; tests prove crossing ways stay in the graph, join the streets they cross and are routable, and that the crossing flag does not change edge costs; "prefer marked crossings" is written up as an open proposal in `design.md`
  - _Requirements: 9.1_
- [x] 61.7 Plaza interior routing: failing test first (two opposite points on a plaza/square fixture snap to the same graph node, or a route between them only follows the boundary ring), then add interior chords for walkable plaza/square polygons at graph-build time (centroid-node or restricted-triangulation approach from `design.md`), reusing the point-in-polygon and distance-to-ring helpers from `roundabout.ts`
  - _Requirements: 8.4, 8.5_
- [x] 61.8 Reconnect length property: extend the reroute property tests with a check that a local patch's `route.distanceM` equals the sum of its own edge lengths plus the kept tail's haversine length (closes the P-R2-style coverage gap for reroute patches)
  - _Requirements: 7c.4_
- [x] 61.9 Initial-plan timing baseline: add `src/routing/planBench.test.ts` timing a cold `planLoop` and `planOneWay` call on the Benicalap fixture (nearest-node time, edge-cost-copy time, A* time), following the reporting style of `rerouteBench.test.ts`
  - _Requirements: 10.1_
- [x] 61.10 Reduce A* allocation (retargeted after measuring in 61.9: the per-call cost copy is microseconds and `nearestNode` is ~0.1 ms; A* legs dominate): reuse A* working memory per graph with generation stamps, `sqrt` instead of `hypot`; planBench shows A* leg 0.70 to 0.50 ms and plans 20 to 30 % faster
  - _Requirements: 10.2_
- [x] 61.11 Document the snap/offset distance constants: one comment block in `planner.ts` next to `MAX_SNAP_M` (actual names: `snapToRoute` 60/400 m window, `offRouteM`, `decideM`, `retryM`, `JOIN_SNAP_M`) with their ordering (no behaviour change)
  - _Requirements: none (documentation only, supports review problem 11)_
- [x] 61.12 Document the pedestrian-direction gap: add a short note to `.kiro/steering/routing.md`'s OSM tags section stating that `oneway`/`oneway:foot`/`foot:forward`/`foot:backward` are not read and the graph is undirected by design for the common case (no behaviour change)
  - _Requirements: 8.8_

## Geodesy review (Nov 2026, requirement 11)

- [x] 69.13 Review of `geo/geo.ts` written into `design.md` (B10 to B13); one metres-per-degree constant, wrapped longitudes, clamped boxes, finite projection at the poles (failing tests first)
  - _Requirements: 11.1, 11.2, 11.3_
- [x] 69.14 Property tests: projection round trip and distance accuracy against haversine
  - _Requirements: 11.4_

## Planning that always answers (task 78, requirements 12 and 13)

- [x] 78.1 Spec: routing requirements 12 and 13, quest 6e, map-rendering 23, design "Root cause" and "Walking graph from tiles"; `osm-etiquette.md` and `tech.md` amended
  - _Requirements: 12, 13_
- [x] 78.2 Evaluate the tile graph on real València tiles against Overpass (numbers in design.md); decision: tiles primary, Overpass enrichment
  - _Requirements: 13.1, 13.2_
- [x] 78.3 `walkNet.ts` with synthetic and real-fixture tests (snapping, seam joins, dead-end noding, bridges and tunnels left alone, ≥ 95 % main component, seam loop and A → B), `scripts/build-tile-fixture.ts`
  - _Requirements: 13.1, 13.2_
- [x] 78.4 `walkArea.ts` (≤ 4 tiles in flight, retries 1 s and 2 s, 40 s deadline, progress, abort) and `enrichFromOverpass`, with tests
  - _Requirements: 13.5; map-rendering 23.2, 23.5_
- [x] 78.5 `LiveWorld.addWalkNet`, `enrich`, `hasGraph`; `WorldData.retag`, `tileWays`, source `tiles`; `enrich.ts` matcher; tests
  - _Requirements: 13.3, 13.4; map-rendering 23.1, 23.3, 23.5, 23.6_
- [x] 78.6 `nearestNode` by network and planners that stay on the network of their start; test with two networks
  - _Requirements: 3.8, 13.5_
- [x] 78.7 `ensureWalk`, prefetch, locate that loads the streets, `areaGrown`; reducer actions `planProgress`, `planFailed` with a reason, A → B placing, located finish rule
  - _Requirements: 12.1, 12.2, 12.7; quest 6e_
- [x] 78.8 Planner panel: progress line, hints, error with Retry, infeasible result under the planner, chips that wrap; EN and ES copy
  - _Requirements: 12.2 to 12.6_
- [x] 78.9 App-level regression `AppPlanLive.test.tsx` (location outside the extract, Loop and A → B, busy at once, failure and Retry); fails on the code before the fix
  - _Requirements: 12.1 to 12.4; quest 6e.1_
- [x] 78.10 De-flake `AppPlanLive.test.tsx` "when the streets cannot be loaded…" (timed out after ~21 s on a 2-vCPU runner). Cause: the test set `net.tiles = 'down'` after the app had mounted, but the app finds the walker by itself at start-up, so on a slow machine that first locate fetched its tiles before the switch and ended with "Start set to your location" and no area error. Fix: the app is mounted by `mount()` after the network is set; the tile retry delays (`RETRY_MS`, 1 s and 2 s) are a few ms in this file and restored afterwards. No production change. Under 10 busy loops plus a full run: before, 4 of 5 runs failed at ~21.5 s; after, 5 of 5 pass in 1.8 to 3.0 s (6.0 s locally without load, before)
  - _Requirements: 12.1 to 12.4_
- [x] 82 An A → B walk across the city (requirement 14)
  - [x] 82.1 `world/corridor.ts` (cells and tiles along the line), `LiveWorld.addWalkNet` keeps cells outside the frame, deadline per tile; tests with a synthetic 9 km city
    - _Requirements: 14.1, 14.2, 14.3_
  - [x] 82.2 `ensureWalk` loads the corridor for finishes more than 4 km away; app-level test with a finish 8.5 km away; real-tile measurement in `design.md`
    - _Requirements: 14.1 to 14.4_
- [x] 83 A snapped finish always plans (requirement 14.5, 14.6; with map-rendering task 83)
  - [x] 83.1 Property test: the finish cell and the tile of a point 250 m from it are in the corridor, 4 to 10 km, any bearing and goal; app-level test with a finish beside a foot=no primary road (plans after the fix, fails before)
    - _Requirements: 14.5, 14.6_
  - [x] 83.2 Far pick still failed in Chrome ("no walkable street", 2 to 3 s): the corridor skipped cells that held a record of another source, whose streets share no vertex with the tiles', leaving the walk in pieces. Failing test first (`corridor.test.ts`, `routing.test.ts`); `LiveWorld.hasWalk`, `addWalkNet(..., { alongside })`, corridor loads walking records for every cell, `planOneWay` snaps to the network of the finish; measured in Chrome (design.md)
    - _Requirements: 14.5_
- [ ] K1 Short goals: a tolerance that grows, and planning always gives a route (requirements 15 and 16; quest 6j, 6k; error-copy E3)
  - [ ] K1.1 Specs, `copy-voice.md`, `routing.md`, design notes (this task, before code)
  - [ ] K1.2 `toleranceFor` and its property tests (`steps.test.ts`)
    - _Requirements: 15.1, 15.2_
  - [ ] K1.3 Use it in `routeBuild`, `planner`, `reroute`; fixture regression for 1,000 steps and a 500-step closest route
    - _Requirements: 15.3, 15.4_
  - [ ] K1.4 Closest route as `ok` in `safePlanner`; quest goal = actual steps; `result.closest` note, EN/ES parity; remove `error.noMatch`
    - _Requirements: 15.4 to 15.7; quest 6j_
  - [ ] K1.5 Plan button never inert (root cause above): UI test per planner state, App-level test: Plan after a closest result starts the quest
    - _Requirements: 16.1 to 16.4_
  - [ ] K1.6 Goal sanity script `sq-tools/k1goals.mjs`, shots `K1-goal1000-*`, perf once
    - _Requirements: 15.8_
  - [x] K1.7 "Use N steps" sets the goal, keeps the finish and plans again (`App.tsx` `onUseSteps`); App test `AppUseSteps.test.tsx` (search finish and map finish, EN and ES)
    - _Requirements: 15.9_

- [ ] L1 Start is the location; destination search (Photon)
  - [ ] L1.1 Specs, `osm-etiquette.md`, `copy-voice.md`, error-copy table (this task, before code)
    - _Requirements: 17.1 to 17.13_
  - [ ] L1.2 `geocode/photon.ts` and `geocode/search.ts` with tests first (debounce, min chars, stale answers property test, distance filter, labels, errors)
    - _Requirements: 17.5, 17.6, 17.9, 17.12_
  - [ ] L1.3 Remove start picking (chips, Loop tap, coordinates, Load this area, `placing`) and its strings; location-denied copy with the demo way out
    - _Requirements: 17.1 to 17.3_
  - [ ] L1.3b `walkCovered`: a cell with only a partial record of another source is not covered (found in the browser check)
    - _Requirements: 17.13_
  - [ ] L1.4 `DestinationSearch` combobox, wiring in `App.tsx`, choosing plans, EN/ES copy and parity
    - _Requirements: 17.4, 17.7, 17.8, 17.10, 17.11_
  - [ ] L1.5 Service worker pin test, README and submission texts, shots `L1-*`, perf once
    - _Requirements: 17.12, 17.13_


- [x] N1 Pick the destination on the map, next to the search (requirement 18; field test on an iPhone)
  - [x] N1.1 Specs: requirement 18 with the root cause, design "Pick the destination on the map" (this task, before code)
    - _Requirements: 18.1 to 18.11_
  - [x] N1.2 Reducer: `pickingDest`, `pin`, `destPickMode`, `destPin`, `destConfirm`, `destCancel` and the forgetting rules, with tests (confirm equals a chosen search result)
    - _Requirements: 18.2, 18.4, 18.5, 18.7_
  - [x] N1.3 Gestures: long-press with the slop, click swallowed, contextmenu and callout off; fake-timer tests and the fast-check property
    - _Requirements: 18.2, 18.3, 18.9_
  - [x] N1.4 UI: "Pick on map" button and hint, banner, pin bar, Escape/Enter, collapsed planner, pending-pin sprite and `revealPoint`; EN/ES copy and parity
    - _Requirements: 18.1, 18.4, 18.6, 18.8, 18.11_
  - [x] N1.5 App wiring (`dropPin`, confirm plans at once), Loop ignores both, tests that encoded the instant set changed to tap then confirm
    - _Requirements: 18.2, 18.4, 18.7, 18.10_

- [x] N3 Reroute for any direction, faster (quest requirement 6m): reconnect prefers the walk direction; see [quest tasks](../quest/tasks.md) N3
  - _Requirements: 7c.4, 7c.7_

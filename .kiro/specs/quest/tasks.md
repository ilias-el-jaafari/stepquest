# Quest (GPS, gems, simulation): Implementation Plan

Part of the StepQuest specs; see [../README.md](../README.md). Task numbers are the original ids from the single spec, so they are not consecutive here. Do not tick a task until `npm test`, `npx tsc -b`, `npm run lint` and `npm run build` pass.

## Phase 2 — GPS and checkpoints

- [x] 11. "Use my location": one-shot high-accuracy fix, start point set, live Overpass area loaded when outside the map; denied / timeout / unavailable / insecure / unsupported / too-inaccurate messages in EN and ES
  - _Requirements: 6.1, 6.7_
- [x] 12. GPS noise filter: accuracy gate (50 m), max-speed sanity (7 m/s, reset after 3 agreeing outliers), Kalman smoothing, jitter-proof odometer
  - _Requirements: 6.2_
- [x] 13. Route snapping with a progress window (loops that cross themselves), off-route detection with a direction hint
  - _Requirements: 6.3, 6.6_
- [x] 14. Active quest: watchPosition source, walker follows the snapped position, camera follow (drag to unfollow), walked trail turns gold
  - _Requirements: 6.3_
- [x] 15. Checkpoint collection in route order (22 m radius growing with poor accuracy, max 35 m; "walked past" also counts), pickup sparkle + toast + square-wave beep, finish fanfare
  - _Requirements: 6.4, 6.5_
- [x] 16. HUD: next checkpoint, distance and direction, gems collected/total, walked distance, steps (distance ÷ stride), time, pace, GPS status (waiting, weak, lost)
  - _Requirements: 6.5_
- [x] 17. Quest complete screen with stats and "New quest"
  - _Requirements: 6.5_
- [x] 18. Persistence in localStorage (resume after reload or lost signal, same map restored), Screen Wake Lock with re-acquire on visibility change
  - _Requirements: 6.8_
- [x] 19. Walk simulator (speed ×1–×120, optional GPS noise and glitches) for testing and the demo video; resumable
  - _Requirements: 6.9_
- [x] 19b. The Bag box "Demo walk" (checkbox, speed, GPS wobble) is removed; the simulator is offered only as "Simulate instead" when location is denied, with fixed defaults (×20, 5 m noise: `SIM_FALLBACK`). Tests: the Bag and planner offer no simulation; with location denied, "Simulate instead" starts the simulator, which moves and saves; the removed keys are gone from en and es
  - _Requirements: 6.9_
- [x] 20. Tests: filter, snapping, collection (order, radius, accuracy), off-route, persistence and resume, finish condition, simulated walk end-to-end on the fixture, geolocation and wake-lock adapters, App flows
- [x] 21. Screenshots of the HUD mid-route, a pickup and the complete screen in `screenshots/phase2/`

## Phase 3 — Visual polish

- [x] 30. Fix: once the quest is finished, signal and route warnings are hidden and `watchPosition` and the wake lock are released; late fixes are ignored

## Mobile design

- [x] 49c. Field test fixes B: footprints route (walked prints darker), follow mode, adaptive rerouting, map-area loading (auto-load around GPS, "Load this area", mirror race, worker, area cache, progress)

## Architecture review follow-up (Nov 2026)

Findings and rationale: see "Architecture review (Nov 2026)" in [design.md](design.md) and Requirement 6b. Every bug fix starts with a failing regression test.

- [x] 64.1 Split `quest.ts` into `state.ts`, `deviation.ts`, `collect.ts`, `machine.ts`, `stats.ts`; `quest.ts` re-exports them (no behaviour change; existing tests stay green)
  - _Requirements: 6b.15_
- [x] 64.2 Filter hardening: `invalid` reason, unknown accuracy (0, NaN, missing) as 20 m, agreeing outliers, accuracy of both readings in the speed gate, clock set back, age check of browser fixes (`fixFreshness.ts`)
  - _Requirements: 6b.1, 6b.2, 6b.3, 6b.4, 6b.5_
- [x] 64.3 Odometer: no drift while standing (threshold 2 × accuracy, 4 to 30 m), capped share for accepted jumps, never decreases
  - _Requirements: 6b.6_
- [x] 64.4 Gems: time-aware passing, exactly once and in order, finish only after the flag (`collect.ts`)
  - _Requirements: 6b.7, 6b.8_
- [x] 64.5 Off-route hysteresis and `backOnRoute` when the message ends
  - _Requirements: 6b.9_
- [x] 64.6 Reroute race: patch bound to the collected count, to a walker still off the route and near the planned position; rejected requests ignored
  - _Requirements: 6b.10_
- [x] 64.7 Persistence: quest version 2, `migrate.ts` (v1 to v2, newer kept, validation), saved route must fit the loaded map
  - _Requirements: 6b.8, 6b.11_
- [x] 64.8 Steps today credited as walked, for the day of the fix, once (`creditedSteps`)
  - _Requirements: 6b.12_
- [x] 64.9 Wake lock: one sentinel, release after a late resolve, `onChange` for the HUD
  - _Requirements: 6b.13_
- [x] 64.10 Simulator source: stop in the middle of a tick; demo ×20 end to end with noise and glitches
  - _Requirements: 6b.16, 6b.17_
- [x] 64.11 `QuestSession` (pure controller: fixes, save throttle, step credit, reroute tickets) and a thin `useQuestRunner`; `signalStatus` out of `QuestScreen`; hook cleanup (late errors, unmount, timers)
  - _Requirements: 6b.14, 6b.15, 6b.16_
- [x] 64.12 Property tests on random noisy traces: odometer never decreases, no counting while standing, gems once and in order, finish only after the flag, persistence round trip, migration
  - _Requirements: 6b.6, 6b.7, 6b.8, 6b.11_
- [x] 64.13 Dead code (`remainingM`, unused sentinel listener type, `testWalk.ts` renamed `testWalk.testutil.ts`), spec and README sync
  - _Requirements: 6b.15_

## Step counting review (Nov 2026, requirement 6c)

- [x] 69.11 Review of `geo/steps.ts` and its callers written into `design.md`; `roundStride` used by `sanitizeSettings` (B14)
  - _Requirements: 6c.1, 6c.3_
- [x] 69.12 Property tests: steps → metres → steps exact, metres → steps → metres within half a stride, stride and height bounds
  - _Requirements: 6c.2, 6c.3_

## End-of-quest summary (requirement 6d)

- [x] 75.1 `quest/summary.ts`: stats, clamping, titles; unit and property tests
  - _Requirements: 6d.1, 6d.4_
- [x] 75.2 `ui/celebration.ts`: seeded confetti, fireworks and calm twinkles with a particle cap; tests
  - _Requirements: 6d.5_
- [x] 75.3 `fanfare` and `rest` effects in `audio/sfx.ts`
  - _Requirements: 6d.7_
- [x] 75.4 `ui/SummaryScreen.tsx` replaces `CompleteDialog`: hero hop, canvas, reduced motion, sound, two buttons; EN and ES copy; fit tests at 320 and 390
  - _Requirements: 6d.1, 6d.3, 6d.6, 6d.7, 6d.8_
- [x] 75.5 `QuestScreen`: paused variant on "End", "Back to map", "Plan another quest"; App flow tests
  - _Requirements: 6d.2, 6d.3_


## Location prepares the walk (task 78)

- [x] 78.7 "Use my location" loads the streets around the fix before it reports success, a placed start prefetches them, a failed load says so with Retry (see [routing tasks](../routing/tasks.md) 78.7 and 78.9)
  - _Requirements: 6e.1 to 6e.4_


## The walker glides (task 79)

- [x] 79.6 `WalkerMotion` glide and camera follow from the shown position (see [map-rendering tasks](../map-rendering/tasks.md) 79)
  - _Requirements: 6f.1 to 6f.3_


## Steady walker (task 84)

- [x] 84.1 to 84.4 `RouteWalker` and overlay wiring, property tests (see [ghost-guide tasks](../ghost-guide/tasks.md))
  - _Requirements: 6g.1 to 6g.5_

## Circular arrival (task 85, requirement 6h)

- [x] 85.1 Failing tests first: unit, property and App regression for a circular simulated quest (1 000 steps, one gem = the finish, ended at 0 steps)
  - _Requirements: 6h.5_
- [x] 85.2 `canCollect` in `quest/collect.ts` (progress ≥ 90 %, odometer ≥ 50 % for the finish; progress near the gem for the others), wired in `machine.ts`
  - _Requirements: 6h.1 to 6h.4_

## One gem count (task 91.3)

- [x] 91.3 The start bubble said 4 gems while the HUD said 0/5: the bubble left the flag out. `quest/gems.ts` `gemTotal` (the flag is the last gem, so the total is the checkpoint count) now feeds the start lines (`ui/questCopy.ts`), HUD and summary (`questStats`), pickup dialogue, voice callouts, route-ready line and result box. Copy EN/ES says "the last one is the flag"; the result label reads "Gems". Test: `quest/gems.test.ts` (property over route sizes, both languages).

## Progress cannot skip a leg (task 93, requirement 6i)

- [x] 93.4 `plausibleAheadM` window in `applyFix`, non-decreasing `alongM`, real-GPS hero projection capped at the progress plus 25 m; tests on U-turn and zig-zag traces with noise (see [demo-mode tasks](../demo-mode/tasks.md) 93)
  - _Requirements: 6i.1 to 6i.4, demo-mode D9_

## Short routes (task K1, requirements 6j and 6k)

- [ ] K1.q Quest goal from the route's real steps for a closest route; arrival property test for short routes; App-level test: "Plan quest" after a closest route starts the quest (see [routing tasks](../routing/tasks.md) K1)
  - _Requirements: 6j.1 to 6j.4, 6k.1_
- [ ] K1.h Next direction on its own HUD line, never truncated (`NextDirection`, `.hud-dir`); test for all 8 directions in ES and EN; shot `K1-hud-direction-es-390x844.png`
  - _Requirements: 6l.1_



## Faster rerouting for any direction (task N3, requirement 6m)

- [x] N3.1 Specs first: requirement 6m with the root cause, design section, routing 7c.7 and the planner comment
  - _Requirements: 6m.1 to 6m.12_
- [x] N3.2 Config, state fields, `deviation.ts` (threshold, heading window, divergence, due rule), `machine.ts`
  - _Requirements: 6m.1 to 6m.8_
- [x] N3.3 `session.ts` one request in flight and `rerouteFailed`; hook catches a failed answer
  - _Requirements: 6m.6, 6m.7_
- [x] N3.4 `reroute.ts` prefers the walk direction (among the reconnections that fit)
  - _Requirements: 6m.9_
- [x] N3.5 Tests: unit per number, scenario at 30° to 180°, fast-check (a) to (e), session integration; tests that encoded 40 m, 20 m, 60 m and 80 m updated
  - _Requirements: 6m.12_

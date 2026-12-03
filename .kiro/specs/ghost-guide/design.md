# Ghost guide: design

## Modules

| Module | Role |
| --- | --- |
| `src/ghost/art.ts` | The four sprites (`GHOST_FLOAT` ×2, `GHOST_HAPPY`, `GHOST_BOO`), `ghostSprite(pose, phase)`, `ghostPhase`, `ghostBob` (0 when reduced). |
| `src/ghost/pacer.ts` | Pure pacer: `paceFor`, `PacerPlan` (rate, anchor, pause, route offset), `pacerDistanceM`, `pacerAlongM`, `ghostAlongM` (the drawn place = `pacerAlongM`, 2 m head start), `rebasePacer`, `pacerGapM`, `nextPacerStatus` (hysteresis). |
| `src/ghost/director.ts` | Pure choice of lines: `checkpointLine`, `finishLine`, `NIGHT_LINES`, `shouldScare`, `overtakeLine`, `overtakeCheer`. Lines are dictionary keys without placeholders. |
| `src/render/routeWalker.ts` | `RouteLine` (route polyline in tile units with metres, `pointAt`, `project`) and `RouteWalker` (hero progress). Used by the overlay for the hero and the ghost. |
| `src/render/overlayLayer.ts` | Places the hero through `RouteWalker`, draws the ghost (cached sprite canvases, one glow, mirror when heading left). `QuestOverlay` gains `simMps`, `offRoute`; the ghost `{plan, pose}` comes separately through `setGhost` (task 94). |
| `src/ui/useGhost.ts` | Hook: plan state and pauses, 500 ms status tick with hysteresis, line queue (gems, night scare). |
| `src/ui/GhostHud.tsx` | Chip at the top of the bottom stats card (status, gap) plus the always-present `sr-only` live region. |
| `Onboarding.tsx`, `SummaryScreen.tsx`, `PlannerPanel.tsx` | Host, finish guest, and the "Ghost pace" line. |

## Pacer maths

`target(t) = paceMps × elapsed(t)`, `elapsed = anchorElapsed + (t − anchor) × rate` (frozen while `pausedAt`). The frame clock is `performance.now()`, the same one the overlay reads, so the HUD status and the drawn ghost agree. `rate` is the simulator's `timeScale` (1 for a real walk), so at ×20 the ghost walks 20 times faster, like the hero.

On the route (`pacerAlongM`, task 94): `along = clamp(GHOST_LEAD_M + target − offsetM, 0, routeM)`. It reads the plan and the clock only, never the hero, so Wisp neither waits nor jumps; the 2 m (`GHOST_LEAD_M`, was 6 m) is a constant head start, not a lead over the hero. The overlay draws Wisp at exactly that place (`ghostAlongM` = `pacerAlongM`), behind the hero when the hero is faster. A reroute starts a new route whose progress restarts near 0; `rebasePacer` adds `heroAlongBefore − heroAlongAfter` to `offsetM` so the gap is unchanged. The demo's `gapScript` is a function of elapsed time too.

Status: `gap = heroAlong − along`, with `heroAlong` read from the map (`MapRenderer.heroAlongM`, through `MapView`'s `heroProbe`), so the chip matches the picture; `quest.alongM` when the hero is off the line. `nextPacerStatus(prev, gap, elapsed)`: `warmup` under 15 s; `ahead` at gap ≥ 12; `behind` at ≤ −12; from `ahead`/`behind` it returns to `on` only inside ±8. `GhostHud` shows `ghost.pace.ahead {m}`, `ghost.pace.behind {m}` or `ghost.pace.on`.

Overtake (G10): `overtakeCheer(prev, next, cheered)` in `director.ts` is true on the first change to `ahead` from any other status; `useGhost` keeps it pending while another line shows and then says `ghost.overtake` once.

## Start of a real walk (task N2, G6.8)

Root cause of "Wisp starts with a big lead" (verified in `useGhost`): the real-walk clock started at the first GPS fix (`started = quest.lastFixAt !== undefined`), but the walker is still standing there (intro dialogue, putting the phone away), and Wisp walks 1.4 m/s from that moment: 15 to 30 s of standing is 20 to 40 m of lead before the first step. The hero's smoothed position also trails the fixes by a few metres, and the constant lead was 6 m, more than needed.

Fix: `started = simulated || (lastFixAt !== undefined && odometer.totalM >= START_WALK_M)`. The odometer needs a move beyond the noise threshold (4 to 30 m by accuracy, then settling), so jitter around a standing point never starts it. On the change to started, `useGhost` replaces the plan with `startPacer(now, pace, { rate, alongM: quest.alongM })`, so the pace point equals the hero's progress plus `GHOST_LEAD_M`; the pacer stays a pure function of the plan and the clock. A resumed quest (odometer already past 3 m) starts at its first fix as before. The warm-up counts pacer time, so it counts from the first steps. The page-hidden and finish pauses are unchanged.

## Wisp beside the hero (task N4, G11)

`ghost/side.ts` (pure): `sideFade(gap)` = `1 − smoothstep(6, 14, |gap|)`; `sideOffset({gapM, dirX, dirY, side, heroSize, wispSize, lift, bob})` returns the draw offset in device px: the unit normal `side × (dy, −dx)` (side +1 = left of travel, screen y down) times `fade × m`. `m` is the shortest shift along the normal that makes Wisp's box (size `W`, drawn `lift` above the ground point, bobbing by up to `bob`) miss the hero's box (size `S`), found over the horizontal and vertical separations plus a small pad; for a route running across the screen it is `(S + W) / 2` plus the pad, which is below the spec's `0.9 S + W / 2`. `pickSide(prev, fits)` keeps the left side unless the shifted box leaves the screen, flips only if the other side fits, and returns to the left side only when it fits with `S / 2` to spare.

`OverlayLayer.ghostPlace` runs after the hero is drawn (it needs the hero's box), takes the direction from the chord of the route 4 m behind to 4 m ahead of Wisp (a corner turns the shift gradually), the gap from `heroAlongM` (the quest's progress when the hero is off the line), applies the offset to `dx`, `dy`, `sx`, `sy` and so to the box, the glow and the bubble's keep-clear box. The side is the only state; it resets to the left when the shift has faded out. `OverlayLayer.boxes()` reports the last frame's hero and Wisp boxes for tests.

## Hero and ghost are separate (task 94, G9)

`QuestOverlay` holds only the hero (fix, progress, simulator pace, off-route). Wisp goes through `MapView`'s `ghost` prop to `MapRenderer.setGhost` → `OverlayLayer.setGhost`, which only stores it and asks for a frame. `OverlayLayer.setQuest` re-aims the glide (`WalkerMotion.moveTo`) and observes progress only when the fix (player position or progress) really changed, so a re-render, a streamed frame or anything on Wisp's side cannot reset the hero.

## Performance

The ghost adds one `drawImage` of a 16×16 canvas per frame (plus one `lighter` glow at night). Frames are canvases made once per sprite (`OverlayLayer.sprite`). Nothing touches the scene cache: `MapRenderer.updateScene` is unchanged and a walk or pan redraws the overlay only. The status tick is 2 Hz React state; the ghost's position is read from the clock in the frame loop.

## Onboarding

The existing three-screen modal keeps its keys (`onboarding.1..3.*`), now in Wisp's voice and with Wisp as the picture (boo, float, happy). The seen flag is `hasSeenOnboarding` / `markOnboardingSeen` (`ONBOARDING_STORAGE_KEY`); Settings "Show intro" dispatches `intro` again.

## Tests

- `ghost/pacer.test.ts`: pace and steps per minute, distance (rate, pause, resume, monotonic), gap rebasing, hysteresis (properties), ghost placement on the route (property: on the line, ahead of the pace point, monotonic, never past the finish), sprite validity.
- `ghost/director.test.ts`: lines exist in both languages, never repeat back to back, scare once from dusk.
- `ui/useGhost.test.tsx`: status, gem comment, scare once, no clock until 3 m are walked (jitter never starts it), level start, pause at the finish.
- `ui/GhostHud.test.tsx`: polite live region, quiet warm-up, a line wins and pops.
- `ui/Onboarding.test.tsx`, `AppOnboarding.test.tsx`: the intro, the stored flag, replay from Settings. `SummaryScreen.test.tsx`: spin, sparkles, caption, reduced motion.
- `ghost/side.test.ts`, `ghost/side.property.test.ts` (task N4): fade, offset, side choice. `render/ghostOverlay.test.ts` also checks the boxes at gap 0 and 30 m.
- `render/ghostOverlay.test.ts`: the ghost changes the frame, is deterministic, moves with the clock; the simulated hero keeps its pace on the overlay.
- `i18n/*`: key parity, placeholders, unused keys and banned phrases cover the new copy.
- `ghost/pacer.property.test.ts` (task 94): Wisp's place is monotonic in time, clamped to the route and independent of the hero; status thresholds with hysteresis.
- `ghost/director.test.ts`: the overtake cheer fires once. `ui/useGhost.test.tsx`: the overtake line once, after a line already showing, and gem lines while Wisp is behind.
- `render/heroNotGated.test.ts` (task 94): a hero faster and slower than 5 km/h advances with every step through the overtake while Wisp's pose and plan change; a same-fix update does not re-aim the glide.

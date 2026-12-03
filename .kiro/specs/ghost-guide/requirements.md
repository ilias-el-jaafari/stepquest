# Ghost guide: requirements

## Introduction

Floor Mesters (UX, Kiro) judged: "Scare me, then make it easy. I want an interface with a little mischief in it, like a ghost that guides me or an error message that makes me laugh. If I smile and still know what to tap next, you've won me over."

StepQuest gets a small original pixel ghost, **Wisp**. It hosts the first-run intro, comments on gems, celebrates the finish, gives a friendly scare at night and, above all, **paces the walk**: during a quest it floats ahead along the planned route at a brisk-walk pace, and the HUD says how the player is doing against it. Part A of the same change makes the hero's own motion smooth (requirement 6g of [quest](../quest/requirements.md)); the ghost reuses that route-progress model.

## Glossary

- **Wisp**: the ghost guide (our own design, see `visual-style.md`).
- **Pace point**: Wisp's place on the route, a pure function of the pacer clock: `2 m + pace × elapsed`, clamped to the route (a constant 2 m head start so Wisp is not hidden under the hero sprite at the start). It never depends on where the hero is.
- **Gap**: hero progress along the route minus the pace point, metres (positive = hero ahead of Wisp).
- **Hero** (the player's character): the walker sprite; it moves only with the player's steps (real GPS fixes or the simulator).
- **Pacer clock**: elapsed quest time, at the simulator's time scale in simulated walks, frozen while paused.

## Requirements

### Requirement G1: The ghost is original and cheap

1. THE SYSTEM SHALL draw Wisp in code as 16×16 character-grid sprites (a rounded sheet with a wavy hem, two eyes, a blush and a small lantern), in its own colours, with nothing taken from or resembling a character of another game.
2. THE SYSTEM SHALL have four frames: two floating frames (the hem wave alternates every 320 ms), a happy frame and a "boo" frame, each pre-rendered once to an offscreen canvas and then only blitted. The map's scene cache and dirty rendering SHALL stay as they are: the ghost is part of the overlay, never of the scene.
3. WHEN the light is dark, THE SYSTEM SHALL give the lantern a small, faint warm glow (half the walker's strength).
4. THE SYSTEM SHALL draw the face as two separate 2×2 ink eyes (columns 4–5 and 9–10, rows 4–5), a clear row with a pink blush on each cheek, and a one-pixel mouth below, so it never reads as a "+" (a test checks it). The "boo" frame has a 3×2 open mouth; the happy frame a small smile.
5. THE SYSTEM SHALL draw Wisp on the map 1.5 times the size of a tile sprite (`GHOST_SCALE`), so it reads next to the hero.

### Requirement G2: First-run intro (three taps)

1. WHEN the app opens for the first time on a device, THE SYSTEM SHALL show a three-screen intro hosted by Wisp: (1) start where you are, (2) set a goal or search a finish, (3) press plan.
2. THE SYSTEM SHALL let the player skip it at any moment, SHALL remember in `localStorage` (`ONBOARDING_STORAGE_KEY`) that it was seen or skipped, and SHALL NOT show it again by itself.
3. THE SYSTEM SHALL offer it again from Settings ("Show intro").
4. THE SYSTEM SHALL keep the modal behaviour of the existing intro (focus in, Tab trap, Escape, focus back, arrow keys, the app behind is inert). Wisp pops in with a "Boo!" on the first screen; with reduced motion nothing moves.

### Requirement G3: Gem comments

1. WHEN a gem is collected, THE SYSTEM SHALL show one short line from Wisp (a bubble with its face in the HUD) for about 3.5 s, in English or Spanish, chosen from five variants by the quest seed so that two gems in a row never repeat; the gem before the flag has its own line.
2. THE SYSTEM SHALL keep the finish line out of the HUD: it belongs to the summary (G4).

### Requirement G4: Finish celebration

1. WHEN the quest summary of a finished quest opens, THE SYSTEM SHALL show Wisp next to the hero, happy, spinning and surrounded by three twinkling pixel sparkles, with a caption line. The paused summary shows a calm Wisp without sparkles or caption.
2. WHEN the player prefers reduced motion, THE SYSTEM SHALL show Wisp still and without sparkles.

### Requirement G5: Friendly night scare

1. WHEN the quest's light (the demo's day cycle, `?time=` or the real time at the walker's place) first reaches dusk or night, THE SYSTEM SHALL play, once per quest, "Boo!" ("¡Bu!") as a quick pop of Wisp's face and its "boo" pose on the map, and 1.5 s later the line "Don't worry, this way has street lamps." ("Por aquí hay farolas.").
2. THE SYSTEM SHALL make no sound for it and SHALL NOT use a sudden movement across the screen. With reduced motion the line shows without the pop.

### Requirement G6: Ghost pacer

1. THE SYSTEM SHALL compute the target pace as 5.0 km/h by default (about 110 steps a minute at a 0.75 m stride, scaled by the stride setting), or distance over the suggested duration when a duration is given, kept between 3 and 7 km/h.
2. THE SYSTEM SHALL show the pace in the planner summary once a route is ready ("Ghost pace: 5.0 km/h · ~110 steps/min" / "Ritmo fantasma: 5,0 km/h · ~110 pasos/min"), with the steps per minute rounded to 5.
3. WHILE a quest runs, THE SYSTEM SHALL draw Wisp on the planned route at the pace point (`2 m + pace × elapsed`, clamped to `[0, route length]`), mirrored when it heads left, never past the finish, never going back along the route. Wisp's place SHALL be a function of the pacer clock only: Wisp SHALL NOT wait for the hero, slow down for it or jump ahead of it. WHILE the hero is ahead, Wisp SHALL keep walking at its pace behind the hero and SHALL be drawn there, on the route.
4. THE SYSTEM SHALL run the pacer clock at the simulator's time scale in simulated walks and in the demo, and SHALL freeze it while the page is hidden, before a real walk has begun (G6.8) and once the quest is finished. A resumed quest starts with Wisp where the hero is. When the rest of the route is recalculated, Wisp keeps its gap to the hero.
5. THE SYSTEM SHALL show the status as a chip with Wisp's face at the top of the bottom stats card (always on screen, folded or open, never over the map buttons or under a dialogue box), and the same words in a polite live region: hero ahead "Ahead of the ghost · +25 m Nice pace!" (Spanish "Vas por delante del fantasma · +25 m ¡Buen ritmo!"), hero behind "Wisp is 25 m ahead" ("Wisp va 25 m por delante"), about level "Keeping pace with the ghost" ("Al ritmo del fantasma"). The number is the gap in whole metres, measured from the hero as the map shows it (the quest's own progress trails the smoothed fixes by several metres, which made the chip say "Wisp is 14 m ahead" while both walked together in a simulation); the quest progress is used only while the hero is drawn off the line.
6. THE SYSTEM SHALL change the status with hysteresis around ±10 m: to ahead or behind when the gap reaches ±12 m, back to "on pace" only inside ±8 m, and keep quiet during the first 15 s. A line Wisp says (G3, G5, G9, G10) wins over the status while it shows.
7. THE SYSTEM SHALL work in the simulator and in the demo run (`?demo=1`): the hero and Wisp are both on screen from the first seconds.
8. (Task N2, field test on an iPhone: Wisp started with a big lead.) WHEN a real (non-simulated, non-demo) walk begins, THE SYSTEM SHALL keep the pacer clock paused until the hero has actually started walking: the odometer (which ignores GPS jitter) has reached `START_WALK_M` = 3 m of walked distance, with no timeout. WHEN it does, THE SYSTEM SHALL start the clock anchored at the hero's progress at that instant (`alongM = quest.alongM`, as for a resumed quest), so Wisp starts level with the hero (within `GHOST_LEAD_M`) and keeps the target pace from there. WHILE the clock is paused, the chip SHALL stay in its warm-up state and Wisp SHALL be drawn beside the hero, not ahead. The simulator and the demo SHALL keep starting the clock at once. A resumed quest still starts with Wisp where the hero is, a reroute keeps the gap, and a hidden page still pauses the clock.
9. THE SYSTEM SHALL keep the constant head start `GHOST_LEAD_M` at 2 m, only so Wisp is not hidden under the hero sprite. After the start, Wisp's drawn place SHALL be at most hero + 2 m + (pace − hero speed) × t.

### Requirement G9 (task 94): The hero never waits for Wisp

**User Story:** As a walker faster than the ghost, I want my character to keep walking with me when I pass Wisp, so that the map shows where I really am.

Root cause (field test, task 94): Wisp's plan and pose were part of the hero's `QuestOverlay`. Every change on Wisp's side (a line it says changes its pose, the pacer pausing, resuming or being rebased) built a new overlay, and `OverlayLayer.setQuest` treated it as a new GPS fix of the hero: `WalkerMotion.moveTo(same fix)` cut the measured speed by 60 % and moved the glide target back to the last fix, so the projected progress fell behind the shown one and `RouteWalker` (never back within 15 m) held the hero still until a later fix got ahead again. With the overtake line of G10 this happens exactly when the hero passes Wisp.

#### Acceptance Criteria

1. THE SYSTEM SHALL move the hero only with the player's steps (real GPS fixes, or the simulator's walk); Wisp's place, pose, lines and status SHALL NOT clamp, gate, slow, pause or reset the hero.
2. THE SYSTEM SHALL pass Wisp to the map separately from the hero (`MapView` prop `ghost`, `MapRenderer.setGhost`), and a hero update that carries the same fix SHALL NOT re-aim the hero's glide.
3. WHEN the hero overtakes Wisp, faster or slower than 5 km/h, THE SYSTEM SHALL keep the hero's progress increasing with every step, with no stall at or after the overtake.

### Requirement G10 (task 94): Wisp cheers when the hero overtakes it

#### Acceptance Criteria

1. WHEN the status changes to "ahead" for the first time in a quest (from "on pace", "behind", or the warm-up: Wisp starts 2 m ahead, so the hero has passed it), THE SYSTEM SHALL have Wisp say one short cheerful line ("You passed me! What legs!" / "¡Me has adelantado! Qué piernas."), once per quest, whatever the status does later.
2. WHEN another line is showing at that moment, THE SYSTEM SHALL say the overtake line once that line has ended (it SHALL NOT cut it short).
3. THE SYSTEM SHALL keep gem comments, the night scare and the sight lines working while Wisp is behind the hero.
4. WHEN a Wisp line has started and a non-urgent line (gem comment, sight line, overtake cheer) arrives before the first has shown for its own duration (`GhostLine.ms`), THE SYSTEM SHALL queue the newer line, in order, and show it when the first has ended; no queued line SHALL be dropped. Only an urgent line (the night scare "Boo!") SHALL cut the showing line at once, and it clears the queue. (Root cause: a gem comment called `speak` directly, which cleared the timers and replaced the overtake line after ~0.5 s in the demo.)

### Requirement G11 (task N4): Wisp steps aside when it is level with the hero

**User Story:** As a walker, I want to see my own hero when Wisp walks next to it, so that I can tell which one is me.

Root cause (found checking the build after N2): Wisp now starts level with the hero (G6.8). Its sprite is `GHOST_SCALE` (1.5) times the hero's and is drawn above the ground point with a lift, so while the two are within a few metres it covers the hero's body, costume and hat.

#### Acceptance Criteria

1. WHEN the hero and Wisp are close along the route (|gap| less than `WISP_SIDE_NEAR_M` = 6 m), THE SYSTEM SHALL draw Wisp beside the hero instead of over it: shifted sideways, perpendicular to the route direction at Wisp's place, away from the hero sprite and inside the screen, by about 0.9 × the hero sprite width plus half of Wisp's own width (more only when the route runs diagonally or vertically, up to 1.5 times that, so that the two sprite boxes never touch), so that the whole hero sprite stays visible.
2. THE SYSTEM SHALL fade the shift smoothly (smoothstep) to zero as |gap| grows from 6 m to `WISP_SIDE_FAR_M` = 14 m, so a ghost far ahead or behind sits exactly on the route.
3. THE SYSTEM SHALL make the shift a draw offset only: the pace point, the hero's progress, the gap, the chip and the lines SHALL NOT change, and `GHOST_LEAD_M` stays 2 m.
4. THE SYSTEM SHALL NOT jitter: the shift is a smooth function of the gap and of the route direction (taken over a short stretch of route around Wisp, so a corner turns it gradually). The side is the left of the direction of travel, and it flips only when the screen edge forces it, with hysteresis (it returns only when the preferred side fits with room to spare).
5. THE SYSTEM SHALL apply the shift to the box the overlay reports for Wisp (the speech bubble anchor and its stepping aside, the glow, any overlap check), so everything stays attached to the sprite you see.
6. THE SYSTEM SHALL do this in real walks, the simulator and the demo, in every light phase and with reduced motion.

### Requirement G7: Accessibility

1. THE SYSTEM SHALL keep every line Wisp says readable (Press Start 2P 8 px on a paper bubble with an ink outline, 390 px wide phones included) and SHALL put the same text in an always-present `aria-live="polite"` region, so the visual bubble is decoration.
2. THE SYSTEM SHALL turn off the pop, the spin, the sparkles, the bob and the hem wave under `prefers-reduced-motion`; the ghost still moves along the route because that is information.

### Requirement G8: Voice and copy

1. THE SYSTEM SHALL write every ghost line in the voice set in `copy-voice.md` ("Wisp"), in English and Spanish with the same keys (`ghost.*`, `result.ghostPace*`, `summary.ghost`), game-pitch tone, no development talk.
2. THE SYSTEM SHALL keep all ghost text in `src/i18n`.
3. THE SYSTEM SHALL give every error, empty, offline, permission and loading-failure line the same voice (a joke, then what to tap), as set by [error-copy](../error-copy/requirements.md).

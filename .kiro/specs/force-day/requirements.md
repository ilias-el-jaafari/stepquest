# Force daytime (temporary recording aid): Requirements

Part of the StepQuest specs; see [../README.md](../README.md) for the introduction, glossary and index. Requirement ids are prefixed with `FD`.

Related: [safety-night](../safety-night/requirements.md) (night lighting, night weights), [demo-mode](../demo-mode/requirements.md) (`?demo=1` day cycle), [halloween-decor](../halloween-decor/requirements.md) (night budget), [ghost-guide](../ghost-guide/requirements.md) (night scare).

This feature is **temporary**: it exists so the pitch video can be screen-recorded on a real walk at night. It is built to be deleted in one pass (see the design's hook list).

## Requirements

### Requirement FD1: The toggle

**User Story:** As the author recording the pitch video on a real walk after dark, I want to make the map look like noon, so that the recording shows the daytime look.

#### Acceptance Criteria

1. THE Bag tab (Mochila) SHALL show a checkbox in its own box, separate from the "Simulate walk (demo)" box, labelled "Force daytime (recording)" in English and "Forzar día (grabación)" in Spanish, with `data-testid="force-day-toggle"`.
2. THE box SHALL carry a short hint in both languages saying that the toggle lights the map as at noon for a screen recording and should be turned off afterwards.
3. THE toggle SHALL NOT appear in Settings, and every string SHALL live in `src/i18n` with the same keys and placeholders in both languages.

### Requirement FD2: Persistence

#### Acceptance Criteria

1. THE choice SHALL default to off and be kept in `localStorage` under `stepquest.forceDay` (declared in `src/config/brand.ts`), so it survives a reload and closing and reopening the iPhone PWA.
2. IF storage is unavailable (private mode), THEN THE SYSTEM SHALL NOT throw; the choice SHALL last for the current visit only.

### Requirement FD3: Lighting only

#### Acceptance Criteria

1. WHILE the toggle is on, THE map's day-cycle lighting (sky tint, lamps, windows, day palette, Halloween decor night budget) SHALL follow local noon, not the real clock and not `?time=`; turning it on or off on an open map SHALL repaint at once.
2. WHILE the toggle is on, Wisp's night-scare phase in the quest screen SHALL be computed from the same local noon.
3. THE toggle SHALL NOT change routing, safe-routing night weights or the `night` flag, which stay on the real clock.
4. WHEN the demo run sets its own clock (`?demo=1`), THE demo clock SHALL still win, and the demo day cycle SHALL be unchanged.
5. WHILE the toggle is off, THE SYSTEM SHALL behave exactly as before (`?time=` or the real time).

### Requirement FD4: No status line on the recording

**User Story:** As the author screen-recording a simulated walk, I want the red status line gone, so that "Simulation ×1 · screen kept on" does not show on the video.

#### Acceptance Criteria

1. WHILE the toggle is on, THE quest top HUD SHALL NOT render the status row (`data-testid="hud-gps"`) at all, with no empty gap: neither the "Simulation ×N" / "Simulación ×N" badge nor the "screen kept on" / "pantalla encendida" note.
2. WHILE the toggle is off, THE SYSTEM SHALL behave as before: a simulated quest shows the badge (and the note while the wake lock is active); only `?demo=1` hides the badge.

### Requirement FD5: Speed control while recording

**User Story:** As the author recording a simulated walk, I want to speed the simulation up mid-quest and set it back to ×1, so that I reach a gem sooner without the control ever showing on the video.

#### Acceptance Criteria

1. WHILE a simulated quest runs (not `?demo=1`) AND the bottom stats panel is expanded (`hud-fold`), THE quest screen SHALL show a speed control (`data-testid="hud-sim-speed"`, label `quest.simSpeed`) with at least ×1, ×4 and ×10.
2. WHEN a value is chosen, THE SYSTEM SHALL change the live simulator time scale at once, without ending, restarting or resetting the quest (same id, `alongM`, gems and dialogues); the hero, the simulator and Wisp SHALL follow the new scale. The Bag's simulation speed SHALL be kept in step; the Bag's own speed list is unchanged.
3. WHILE the bottom panel is folded, THE SYSTEM SHALL NOT render the control, nor any other badge or indicator of the speed. The `hud-gps` line stays as after FD4.
4. A real-GPS quest and the `?demo=1` run SHALL NOT show the control, expanded or not.


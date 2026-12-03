# Quest (GPS, gems, simulation): Requirements

Part of the StepQuest specs; see [../README.md](../README.md) for the introduction, glossary and index. Requirement ids are kept from the original single spec so history stays traceable.

Related: [routing](../routing/requirements.md) (rerouting, Requirement 7c), [voice-audio](../voice-audio/requirements.md) (callouts), [retro-ui](../retro-ui/requirements.md), [map-rendering](../map-rendering/requirements.md) (streamed cells never disturb an active quest, requirement 19.12).

## Requirements

### Requirement 6 (Phase 2): GPS and checkpoints

**User Story:** As a walker, I want the map to follow me and count my checkpoints, so that the walk plays like a game.

#### Acceptance Criteria

1. WHEN the user presses "Use my location", THE SYSTEM SHALL request one high-accuracy position, use it as the start, and load a live map area (within the Overpass limits of Requirement 1) IF the position is outside the loaded map.
2. WHILE a quest is active, THE SYSTEM SHALL ignore fixes less accurate than 50 m, fixes with stale timestamps, and jumps faster than 7 m/s (unless three consecutive fixes agree), and SHALL smooth accepted fixes.
3. WHILE a quest is active, THE SYSTEM SHALL draw the walker at the position snapped to the route (or at the filtered position when off-route) and keep the camera on the walker until the user drags the map.
4. THE SYSTEM SHALL collect checkpoints only in route order, WHEN the filtered position is within 22 m of the next checkpoint (plus half of any accuracy above 10 m, at most 35 m) OR the walker passes its position along the route while on the route.
5. WHEN a checkpoint is collected, THE SYSTEM SHALL play a pickup animation and sound, and SHALL show next checkpoint, distance, direction, collected/total, distance walked, steps walked (distance ÷ stride), elapsed time and pace. WHEN the final checkpoint (the flag) is collected, THE SYSTEM SHALL show a "Quest complete" screen with stats.
6. WHEN the walker is more than 25 m (or 1.5 × accuracy, at most 60 m) from the route for two fixes in a row, or is diverging by heading (requirement 6m), THE SYSTEM SHALL treat the walker as off the route and ask for a new route (requirement 6m); the "you left the route" hint follows requirement 6m.4. (Task N3 changed 40 m to 25 m.)
7. IF location permission is denied, times out, is unavailable, or the page is not secure, THEN THE SYSTEM SHALL explain it in the user's language and keep the app usable (tap-to-place, the bundled demo map, and "Simulate instead" for a quest on a device without GPS).
8. THE SYSTEM SHALL save the active quest to local storage and resume it after a reload or lost signal (restoring the same map), and SHALL keep the screen on with the Screen Wake Lock API where supported.
9. THE SYSTEM SHALL offer a simulated walk only as the fallback when location is unavailable or denied: the quest screen then shows "Simulate instead", which switches the running quest to the simulator at fixed defaults (time scale ×20, 5 m of GPS noise) and shows the "Simulation ×N" badge. THE SYSTEM SHALL NOT offer a way to start a simulated walk from the Bag or the planner (the Bag box "Demo walk" was removed). The simulator itself (`simulate.ts`, `simSource.ts`) stays for the fallback, the `?demo=1` run and the tests.

### Requirement 6b (review, Nov 2026): A trustworthy quest runner

**User Story:** As a walker, I want my distance, gems and finish to be right even when the GPS is noisy, jumps, goes quiet or the app is reloaded, so that the game never cheats me and never gets stuck.

#### Acceptance Criteria

1. WHEN a fix has a latitude or longitude that is not a finite number in range, THE SYSTEM SHALL reject it with the reason `invalid` and SHALL NOT show the weak-signal hint for it.
2. WHEN a fix reports an accuracy of 0, a negative number, NaN or none, THE SYSTEM SHALL treat the accuracy as unknown and use 20 m for the filter, the pickup radius, the off-route threshold and the odometer, instead of rejecting the fix or trusting it as perfect.
3. WHEN a fix has a timestamp that is not later than the last accepted fix (a duplicate or an out-of-order fix), THE SYSTEM SHALL ignore it. WHEN three fixes in a row are more than 30 s behind the last accepted fix (the device clock was set back), THE SYSTEM SHALL continue from the new clock instead of freezing.
4. WHILE tracking through the browser, THE SYSTEM SHALL drop fixes whose timestamp is more than 30 s older than the device clock (a cached position delivered after the page was in the background) or more than 60 s ahead of it.
5. WHEN a fix is further from the last accepted raw fix than the walking speed limit allows (counting the accuracy of both readings), THE SYSTEM SHALL treat it as an outlier. THE SYSTEM SHALL accept a new position after outliers only WHEN three outliers in a row agree with one another, not merely WHEN three outliers arrive.
6. THE SYSTEM SHALL NOT add distance to the odometer while the walker stands still within the GPS noise: movement counts only once the smoothed position is further than twice the reported accuracy (at least 4 m, at most 30 m) from the last anchor. A position accepted after agreeing outliers SHALL add at most the distance the speed limit allows for the time elapsed. The odometer SHALL never decrease.
7. THE SYSTEM SHALL collect each gem exactly once and in route order. WHEN one fix reaches or passes several gems, THE SYSTEM SHALL collect all of them in that order. WHEN fixes are far apart in time (backgrounded page, tunnel), THE SYSTEM SHALL count a gem as passed when the walker advanced along the route no more than max(100 m, 3 m/s × elapsed time), and SHALL NOT count it for an advance the elapsed time makes implausible.
8. THE SYSTEM SHALL finish a quest only WHEN the last gem (the flag) has been collected, which requires every earlier gem to have been collected. A saved quest whose gem count is inconsistent with its route SHALL be refused instead of finishing at the next fix.
9. WHEN the walker is off the route, THE SYSTEM SHALL need to come within 70 % of the off-route distance to be on the route again (hysteresis), so one noisy fix does not reset the deviation. WHEN the "you left the route" message ends for any reason (back on the route or heading for the gem again), THE SYSTEM SHALL emit `backOnRoute`.
10. WHEN a reroute answer arrives, THE SYSTEM SHALL apply it only WHEN it was computed for this quest, this reroute count and this number of collected gems, the walker is still off the route and still within 60 m of the position it was computed for. A failed reroute request SHALL be ignored without an unhandled rejection.
11. THE SYSTEM SHALL save the quest with a schema version and SHALL migrate saved quests of an older version when loading. A saved quest of a newer version (after an app downgrade) SHALL be left in storage untouched and not resumed. A saved quest with invalid fields SHALL be discarded. A saved quest SHALL NOT be resumed on a map that does not contain its route; a demo-map quest that no longer fits SHALL be discarded.
12. THE SYSTEM SHALL add the steps of a real (not simulated) quest to the "steps today" total as they are walked, once, and for the calendar day of the fix that produced them, so that a walk ended after midnight, a quest left unfinished and an expired save are not lost, not counted twice and not moved to another day. Simulated walks SHALL NOT count.
13. THE SYSTEM SHALL hold at most one screen wake lock, SHALL release it when tracking stops even if the request resolves afterwards, and SHALL report to the UI whenever the lock is gained or lost.
14. THE SYSTEM SHALL show "no signal" WHEN a real quest has had no accepted fix for 30 s, and "weak signal" WHEN fixes have been rejected for poor accuracy for 5 s, from one pure function of the quest state and the clock.
15. THE SYSTEM SHALL keep the quest rules (filter, odometer, gems, off-route, finish, persistence format, step credit, reroute tickets) in pure modules without React or browser APIs, and the React hook SHALL only connect the location source, sound, wake lock and rendering to them.
16. WHEN the quest ends, the page is closed or the hook unmounts, THE SYSTEM SHALL stop the location source and the simulator (also in the middle of a tick), release the wake lock, drop pending reroute answers and ignore late errors and fixes.
17. WHEN the user runs the demo walk at ×1 to ×120, THE SYSTEM SHALL still collect every gem in order and finish, with and without GPS noise and glitches; a gentle reroute toward the next gem SHALL still not show "you left the route".

### Requirement 6c (task 69): Step counting

**User Story:** As a walker, I want the steps on screen to be the steps the app counts, so that 10,000 means the same everywhere.

#### Acceptance Criteria

1. THE SYSTEM SHALL keep the stride between 0.4 m and 1.2 m in whole centimetres wherever it is stored or typed (saved settings included), so the stride shown is the stride used.
2. THE SYSTEM SHALL convert metres to steps by rounding to the nearest whole step, and steps to metres without rounding; steps → metres → steps SHALL return the same number for every goal from 100 to 60,000 steps and every stride in whole centimetres.
3. WHEN the stride or the height is not a finite number, THE SYSTEM SHALL use the default stride.

### Requirement 6d: End-of-quest summary

**User Story:** As a walker, I want a full-screen summary with a small celebration when my quest ends, so that finishing (or stopping early) feels like the end of a level and I can see how I did.

#### Acceptance Criteria

1. WHEN the last gem (the flag) is collected and the finish dialogue closes, OR a finished quest is resumed after a reload, THE SYSTEM SHALL show a full-screen summary ("Quest complete!") with distance walked, steps, time, average pace, gems collected out of the total, and a short title earned.
2. WHEN the player confirms "End" on a running quest, THE SYSTEM SHALL show the same summary as a gentler "Quest paused" variant (calm wording, no fireworks, no jump) instead of leaving the quest at once. The quest SHALL stay as it is until the player chooses a button.
3. THE SYSTEM SHALL offer exactly two buttons: "Back to map" (closes the summary; for a paused quest the walk goes on) and "Plan another quest" (ends the quest and returns to planning, crediting steps as before). THE SYSTEM SHALL NOT offer sharing.
4. THE SYSTEM SHALL compute the summary from the quest stats by one pure function: gems are clamped to 0..total, non-finite numbers count as 0, pace is undefined (shown "--") until 50 m are walked, and the title is a pure function of the variant, steps, pace and gems. A completed quest SHALL never earn a paused-only title and the other way round.
5. THE SYSTEM SHALL draw the celebration in code only: falling confetti pixels and firework bursts on a low-resolution canvas, and the hero (the player's own look) hopping. A paused summary SHALL draw only a few slow twinkling pixels. The drawing SHALL be original (no third-party art) and use a bounded number of particles.
6. WHEN the user prefers reduced motion, THE SYSTEM SHALL draw one still frame of the celebration and SHALL NOT animate the canvas or the hero.
7. WHEN the summary opens, THE SYSTEM SHALL play a short synthesised chiptune fanfare (a softer two-note phrase for the paused variant) through the sound effects bus, so the sound settings (mute, voice only) silence it.
8. THE SYSTEM SHALL write the summary in English and Spanish in the game voice of `copy-voice.md`, name the dialog for assistive technology, move focus into it, and fit at 320×568 and 390×844 (the content scrolls if a short screen needs it).


### Requirement 6e (task 78): "Use my location" prepares the walk

**User Story:** As a walker who taps "Use my location" far from the demo area, I want the first plan to work straight away, so that I am not left on a map I cannot plan on.

#### Acceptance Criteria

1. WHEN a location fix is accepted, THE SYSTEM SHALL set the start to it and check whether the walking graph of the walk around it is on the device (the cells of the graph, not the drawn frame, which is larger); IF not, THE SYSTEM SHALL load it ("Loading streets…" in the locate message) before showing the location as found.
2. WHEN the start is placed by a map tap, by typed coordinates or by a saved quest, THE SYSTEM SHALL start the same load at once, in the background, so that the plan button usually finds the streets already there; a press while it still runs joins it instead of starting another.
3. IF that load fails, THEN the locate message SHALL say so with a "Retry" button, and the plan button SHALL still try again on its own when pressed (requirement 12.4 of [routing](../routing/requirements.md)).
4. THE SYSTEM SHALL keep the start the fix gave: a loaded area SHALL NOT move the start to another place.

### Requirement 6f (task 79): The walker glides

**User Story:** As a walker watching my hero, I want it to move smoothly, so that the quest does not look like a slideshow.

#### Acceptance Criteria

1. THE SYSTEM SHALL draw the walker, and in follow mode the camera, at a position that moves on every frame between fixes, at the speed measured from the last fixes, at ×1 (a fix every 2 s) as at higher speeds, as set out in [map-rendering](../map-rendering/requirements.md) requirement 24.8.
2. THE SYSTEM SHALL decouple that motion from the location source and the simulator: a fix changes the quest state once, and the frame loop reads the shown position from the clock.
3. THE SYSTEM SHALL keep the walk cycle on while fixes keep coming (held for 1.5 fix intervals, at least 1.2 s), and stop it when they stop.


### Requirement 6g (task 84): The hero moves at a steady pace and never steps back

**User Story:** As a walker watching a simulated walk (the "Simulate instead" fallback) at ×1, I want the hero to walk at one pace and never step back, so that the test mode looks like a real walk.

#### Acceptance Criteria

1. WHILE a quest runs on the simulator or the demo, THE SYSTEM SHALL move the hero along the planned route polyline at the constant pace of the simulator (walking speed × time scale), on the frame clock, whatever the fix times, GPS noise or frame times: every frame advances by `speed × dt` within ±10 %, except at a deliberate stop at the end of the route.
2. THE SYSTEM SHALL use fixes in a simulation only to limit how far the hero may run ahead of the newest fix (20 m plus 1.5 s of walking); a resume or a reroute starts a new line and places the hero at its first fix. A late, noisy or far-ahead fix SHALL NOT speed it up, slow it down, move it back or place it ahead (task 93: placing it at a jump made it skip turns, demo-mode D9).
3. WHILE a real GPS quest runs, THE SYSTEM SHALL keep the dead-reckoning glide of requirement 6f, project the glide position onto the route and show route progress that never decreases. A reading behind the shown progress by up to 15 m SHALL be ignored; when the walker truly goes back further, the hero SHALL follow 15 m behind without a jump.
4. WHILE the walker is off the route line (`offRoute`), THE SYSTEM SHALL draw the hero at the glide position, as before.
5. THE SYSTEM SHALL cover requirements 1 to 3 with property tests at ×1, ×5 and ×20 with irregular frame times and noisy fixes.

### Requirement 6i (task 93): Progress cannot skip a leg of the route

**User Story:** As a walker on a route that turns back on itself (a U-turn, a zig-zag, a junction passed twice), I want my progress to follow the way I really walk, so that gems, steps and the finish are not counted early.

Audit (task 93): the real-GPS path had the same fault as the simulator. `applyFix` snapped each fix to the nearest segment up to 400 m ahead, so a noisy fix near the return leg of a U-turn moved `alongM` hundreds of metres ahead (and back again on the next fix); gems on the skipped stretch could be "passed" and the shown hero followed the jump.

#### Acceptance Criteria

1. WHEN a fix is snapped to the route, THE SYSTEM SHALL look ahead of the last progress no further than a walker could plausibly have gone since the previous fix: `max(40 m, 3 m/s × seconds since the previous fix + 2 × accuracy)` (`plausibleAheadM`), and 60 m behind as before. Only when nothing in that window lies within 60 m of the fix SHALL the whole route be searched (a walker who really took another way).
2. THE SYSTEM SHALL keep the quest's progress along the route (`alongM`) non-decreasing.
3. WHILE a real GPS quest runs, THE SYSTEM SHALL project the shown hero only up to the quest's progress plus 25 m, so the hero never runs ahead of the counted progress.
4. THE SYSTEM SHALL keep gem pickup, the odometer and the arrival rule (6h) unchanged otherwise.

### Requirement 6m (task N3): A new route follows the way the walker really goes

**User Story:** As a walker who leaves the planned route on a street the planner did not choose (a different way, sideways or back), I want a new route within a few seconds, so that I never walk on with a map that does not match my street.

Field test (iPhone, task N3): routes did not update fast enough, and no new route came when the walker went a different but not opposite way. Root cause, verified in `machine.ts` and `deviation.ts`:

1. Detection was slow: off-route needed an offset above `max(40 m, 1.5 × accuracy)` for 2 fixes, and `judgeDeviation` then needed 20 m more walking (`decideM`) before any verdict, so the request started about 60 m (40 to 50 s) after the walker had really left.
2. A reroute was requested only for the verdict `toward` (bearing within 90° of the gem, or not further from it by 25 m). For any other direction the verdict stayed `wait` until 60 m were walked (`lostM`), then `away`, which shows only the message. A walker going another way was never given a new route.
3. A failed or refused request was retried only after 80 m (`retryM`), and `patchFits` refused an answer once the walker was 60 m from where it was computed.

#### Acceptance Criteria

1. THE SYSTEM SHALL count a fix as off the line WHEN its offset from the route polyline is above `max(25 m, 1.5 × effective accuracy)`, at most 60 m (so a bad accuracy cannot switch detection off), and SHALL mark the walker off-route WHEN two such fixes follow each other (or, if `offRouteFixes` is raised, WHEN that many follow or at least 2 follow over 4 s: the sooner of the two). A single fix, even with accuracy 5, SHALL NOT mark off-route. A walker already off SHALL need to come within `returnFactor` (70 %) of that threshold to count as on the route again.
2. WHEN the walker has walked at least 8 m by the odometer within the last fixes (a window of the latest accepted filtered positions), the straight line from the window start to the latest position is at least 8 m, the walk heading differs from the route bearing at the snapped point (forward direction) by more than 50°, AND the offset is above `max(10 m, 1.2 × accuracy)` and has grown by at least a quarter of the walked distance, THE SYSTEM SHALL count that fix as diverging and, for two diverging fixes in a row, mark off-route without waiting for the 25 m.
3. THE SYSTEM SHALL compute the heading only from the smoothed positions of the window over at least 8 m of odometer distance, never from one fix. A walker who stands still or only jitters (the odometer does not advance) SHALL NOT trigger it.
4. WHEN the walker walks against the route (heading more than 135° from the route bearing, not advancing along the route, at least 8 m walked and a straight line of at least twice the accuracy, because no offset gate protects this rule from noise), for example a U-turn on the same street, THE SYSTEM SHALL count it as diverging although the offset stays small (heading 180°; the new route starts from there).
5. WHILE off-route, WHEN the odometer shows at least `decideM` = 10 m since the first off fix of this stretch, THE SYSTEM SHALL request a reroute from the current position for any heading (toward the gem, sideways, away or opposite).
6. THE SYSTEM SHALL repeat a request that failed or was refused after 40 m more walking (`retryM`) or 12 s, whichever comes first, SHALL send at most one request per 6 s and SHALL keep at most one request in flight (an answer, an error or 20 s ends it).
7. THE SYSTEM SHALL show the "you left the route" message (event `offRoute`, `lost`) ONLY WHEN the planner returned no route for the request, OR the walker heads away from the next gem (more than 90°) and no new route has arrived 6 s after the request. A reroute that is applied SHALL clear the message (`backOnRoute`) and start the new footprints. The message texts stay. A gentle reroute toward the next gem SHALL show no message (requirement 6b.17).
8. THE SYSTEM SHALL NOT mark off-route for: a single outlier fix; a standing walker whose fixes jitter by 30 to 50 m of accuracy; a walker along the route whose fixes drift by up to the accuracy; a wobble across the street of up to 15 m while moving along it (the walk heading stays within 50° of the route).
9. THE SYSTEM SHALL plan the new route from the current position as before (reconnect to the old route within ±5 % of the remaining steps, otherwise a full plan that avoids the street just left) and, when the walk heading is known, prefer, among the reconnections that fit the budget, one whose first leg continues in that direction (the full plan is unchanged: it avoids the street just left). The safety and night weights SHALL NOT change.
10. THE SYSTEM SHALL keep planning in the worker and the fix handler SHALL NOT wait for it; the reroute timing budget of routing 7c.8 SHALL hold.
11. THE SYSTEM SHALL keep: the GPS filter, odometer jitter immunity, hysteresis, gem collection, reroute tickets, `patchFits` (a patch is still refused once the walker is more than 60 m from where it was computed; at the new cadence a request is made after 10 m, so the walker is within a few metres of it), and the demo walk at ×1 to ×120 (every gem in order, the finish, with and without noise).
12. THE SYSTEM SHALL cover 1 to 9 with unit tests, scenario tests (a synthetic walker leaving at 30°, 60°, 90°, 120°, 150° and 180°), fast-check properties (noise never triggers; a straight walk at 60° or more asks within 30 m walked at 0.8 to 3 m/s and 1 to 5 s fixes; requests are at least 6 s apart and at most one is in flight; applying the patch puts the walker on the route; the machine is deterministic) and a session test that applies a patch computed after a sideways departure.

Limit, stated plainly: at 30° off the route the offset grows by half a metre per metre walked, so the 25 m threshold is crossed after about 50 m; the early rule needs more than 50°. A request for every angle comes within 10 m of walking after detection, not within 25 m of walking.

### Requirement 6h (task 85): Arrival counts only after the route was walked

**User Story:** As a walker on a loop (start = finish) or on an A → B walk whose finish is near the start, I want the quest to end only when I have really walked it, so that the simulated walk, the demo and real GPS never say "you reached the flag" with 0 steps.

#### Acceptance Criteria

1. THE SYSTEM SHALL collect the finish only WHEN route progress (`alongM`, which never decreases while on the route) is at least 90 % of the route length AND the odometer shows at least 50 % of the route length, whatever the distance between the position and the finish.
2. THE SYSTEM SHALL collect any other gem only WHEN route progress has come within `max(2 × pickup radius, 40 m)` of the gem's place along the route, so a gem that lies near the start in a loop is not taken at the start.
3. THE SYSTEM SHALL apply requirements 1 and 2 to real GPS, the simulator and the demo alike (one rule in the quest machine), and after a reroute against the rerouted line.
4. WHEN the whole route has been walked, THE SYSTEM SHALL finish as before.
5. THE SYSTEM SHALL cover requirements 1 to 4 with unit tests, a fast-check property (for any loop and any monotonic progress sequence, no arrival below the threshold, arrival once the whole route is walked) and an App-level regression with a circular simulated quest.

### Requirement 6j (task K1): A short route is a whole quest

**User Story:** As a walker with a 1,000-step goal who is given a 1,330-step loop, I want the quest, the progress and the arrival to follow the route I was given, so that nothing says "75 % done" at the finish or asks for steps that do not exist.

#### Acceptance Criteria

1. WHEN a route is not within the tolerance of the goal (a closest route), THE SYSTEM SHALL start the quest with the route's real steps as its goal (`QuestRoute.targetSteps = route.steps`); a route within the tolerance keeps the typed goal.
2. THE SYSTEM SHALL count gems from the route's real steps in the plan, the quest, the HUD and the summary (one value, `gemTotal(route)`).
3. THE SYSTEM SHALL keep the arrival rule of 6h (90 % of the route and 50 % on the odometer) as it is for routes of any length, including 1,300 steps, and SHALL pace Wisp from the stride only.
4. THE SYSTEM SHALL judge a reroute against the steps still to walk with the same tolerance function as the planner (`toleranceFor(remaining)`).

### Requirement 6k (task K1): Starting a closest route

#### Acceptance Criteria

1. WHEN the plan answer is a closest route (routing 15.4), THE SYSTEM SHALL show the start button and start the quest on that route exactly as for a route within the tolerance.

### Requirement 6l (task K1.h): The next direction is always readable

#### Acceptance Criteria

1. THE SYSTEM SHALL show the compass direction of the next gem in full, in English and Spanish ("noreste", "northeast"), on its own line under the distance in the walk HUD at 390 px wide, wrapping if needed and never cut with an ellipsis or running under the gem count.


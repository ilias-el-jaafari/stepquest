---
inclusion: fileMatch
fileMatchPattern: ["src/routing/**", "src/quest/**", "src/osm/**", "src/geo/**"]
---

# Routing rules

Read this before changing the planners, the safety weights, the reroute logic or the worker protocol. Every planner change needs a fixture test (run on `src/data/benicalap.osm.json`, never the network).

## OSM tags in use

- **Walkable** (`isWalkable` in `src/osm/classify.ts`): `highway` in the road set (`residential`, `living_street`, `service`, `unclassified`, `road`, primary/secondary/tertiary and their links) or the path set (`footway`, `pedestrian`, `path`, `steps`, `track`, `bridleway`). Never walkable: motorway, trunk, busway (and their links), `cycleway` unless `foot` allows it, `access=no|private`, `foot=no|use_sidepath|private`, and rail tracks.
- **Safety proxies** (`safetyFlags`): `lit` (yes/no), `sidewalk*` and `footway=sidewalk`, `highway=service` with an alley-type `service`, `tunnel`, `covered`, `indoor`, `layer < 0`, `tunnel=building_passage`.
- **Liveliness**: `shop` (not vacant) and a small set of `amenity` values within 40 m of a street.
- **Industrial land**: `landuse` values in the industrial set; edges inside count as unattractive.
- **Crossings** (`footway=crossing`, `highway=crossing`, `crossing=*`): kept as ordinary walkable edges joined to the streets they cross; they do not change any safety weight (product decision). A "prefer marked crossings" weight is an open proposal in `.kiro/specs/routing/design.md`.
- **Steps** (`highway=steps`) are walkable; step-free routing is not offered.
- **Pedestrian direction**: `oneway`, `oneway:foot`, `foot:forward` and `foot:backward` are not read. The graph is undirected on purpose (foot traffic is usually exempt from vehicle one-ways). Do not assume direction support.
- **Plazas**: a walkable closed `path` way with `area=yes` gets interior chords in `WalkGraph` (`plazaChords.ts`). `place=square` alone is not walkable.
- **Roundabouts**: `junction=roundabout|circular`.

## Safety weights

- The safety layer (`src/routing/safety.ts`) multiplies each edge cost by a factor between `MIN_FACTOR` (0.6) and `MAX_FACTOR` (6). Lower is preferred. It changes which streets are chosen, never the length arithmetic: the step goal is measured in real metres.
- Lighting is the strongest signal. Main avenues count as lit unless `lit=no`; untagged side streets and paths count as probably dark, so extra steps are spent on lit avenues, not on dark side streets.
- At night (`isDark`) lighting, tunnels, alleys, industrial land and park paths count more. A lit avenue gets only a small bonus (`AVENUE_NIGHT_BONUS`), smaller than a tagged-lit residential or pedestrian street.
- User-avoided street names are a hard avoid, compared without case, accents or extra spaces (`normalizeName`).
- When you change a weight, update `safety.test.ts` and keep the factors pure and documented.

## Roundabout rule

- `findRoundabouts` stitches tagged ring arcs into one ring and also detects small round closed road loops without tags (perimeter 20–220 m, circularity above 0.75, never `service`).
- The walking graph drops any edge that crosses a roundabout island (a path mapped over the island, a chord between ring nodes). Ring ways themselves stay walkable. Never route across an island.

## Step budget

- `TARGET_TOLERANCE` is 0.05 (`src/geo/steps.ts`) and is the floor of `toleranceFor(targetSteps)`: ±5 % from 5,000 steps up, growing smoothly to ±40 % at 1,000 steps and below (about ±400 steps at 1,000), because a loop on a street grid cannot be shorter than about 1,300 steps. A planned route, and a rerouted remainder, must land within `toleranceFor(goal)` of the target. Never read `TARGET_TOLERANCE` directly to judge a route; call `toleranceFor`. Planners tune a size parameter until they do.
- If the goal cannot fit (shorter than the direct A→B path or the smallest loop, or larger than the loaded area allows) return a reason and the nearest feasible number of steps, in plain words. Planning always gives a route: when none is within tolerance, `planWithSafety` returns the closest one as `ok: true` with `route.withinTolerance === false` (reasons `noMatch` and `tooShort`; `tooLong`, `outOfRange`, `outsideArea`, `unreachable`, `samePoint` stay errors), and the UI says so in the `result.closest` note. Never return an out-of-budget route silently. The quest takes the route's real steps as its goal when it is not within tolerance.
- Goals outside `MIN_STEPS`..`MAX_STEPS` (or not finite) return `outOfRange` at once. Infeasible loops carry both `minSteps` and `maxSteps`.
- Code layout: `planner.ts` is the public API; `routeBuild.ts` assembles routes, `tune.ts` holds the size search, `graph.ts` the graph and A* (reused working memory, not reentrant), `plazaChords.ts` plaza geometry. Time changes with `planBench.test.ts`.
- Distance and steps convert only through `src/geo/steps.ts` with the user's stride.

## Rerouting

- Triggered by the quest reducer (`applyFix` in `src/quest/machine.ts`, re-exported by `quest.ts`) when the walker is off the line and still heading toward the next checkpoint. Retry only after `retryM` more walking.
- `planReroute` first tries a local reconnection to the planned route (rejoin points ahead of the walker, not past the next checkpoint). If that breaks the ±5 % budget of the steps left, it replans the remainder to the finish, spreading the uncollected checkpoints evenly and avoiding the street just left.
- Collected checkpoints, walked distance and walked footprints are kept. Below `MIN_REMAINING_STEPS` (150) no replan is attempted.
- A patch is valid only for the quest, reroute count and collected-gem count it was computed from, while the walker is still off the route and within 60 m of the position it was computed for (`patchFits`); otherwise drop it. `QuestSession` also drops all but the newest request.

## Worker protocol

- Planning runs in `planner.worker.ts` on top of `PlanService`, which has no worker code in it so the main-thread fallback runs the same logic. Messages are plain structured-clone data (`planProtocol.ts`): `world` (build graph and safety context once per map), `plan`, `reroute`, `drop`; replies are `ready`, `plan`, `reroute`, `error`.
- `PlanClient` keeps one running job and one waiting job per kind; the newest request wins and an older answer is returned as `stale`. Do not add message types without updating both ends and `planClient.test.ts`.

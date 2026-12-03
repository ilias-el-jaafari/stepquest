# StepQuest specs

## Introduction

StepQuest turns a step goal into an 8-bit overworld quest on real streets. The walk starts where the user is; they choose a loop or an A→B walk (finish by name search or a map tap), a step goal and a stride; the app plans a pedestrian route that matches the goal, places checkpoints along it, and draws it on a pixel-art tile map generated from OpenStreetMap. These specs cover the whole product; Phase 1 (planner and tile map) is implemented first.

## Glossary

- **Stride**: metres per step (default 0.75 m). Target distance = steps × stride.
- **Tolerance**: a route matches the goal when its length is within ±5 % of the target distance.
- **Tile**: a 16×16 pixel cell representing about 5 × 5 m.
- **Blob mask**: an 8-neighbour bitmask where diagonals only count when both adjacent cardinals match, giving 47 distinct tiles.
- **Checkpoint**: a point on the route the walker collects; checkpoint k sits at k/N of the route length, the last one being the finish.

## Feature specs

Each folder holds `requirements.md`, `design.md` and `tasks.md`. Requirement ids and task numbers are the original ones from the former single spec (`step-quest`), so they are not consecutive within a folder. Each id lives in exactly one spec.

| Spec | Covers | Requirements | Tasks |
| --- | --- | --- | --- |
| [routing](routing/requirements.md) | planner, ±5 % budget, loop and A→B, A→B across the city (corridor), checkpoints, roundabouts, fast rerouting, worker | 3, 4, 7b, 7c, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18 | 8, 33, 49d, 51b, 54, 56, 61, 69, 78, 82, 83, K1, L1, N1 |
| [map-rendering](map-rendering/requirements.md) | OSM data, Overpass client and cache, tiles, auto-tiling, chunks, town and landmarks, route path, walker, no black areas, auto-load, streaming multi-area world, map loading v2 (coarse layer first), drawing from OpenFreeMap vector tiles, full detail and street names around the hero (LOD by distance), the far pick (free camera, following frame, focus detail) | 1, 2, 6a, 7a, 9, 10 to 21, 23, 25, 26, 27, 29 | 3 to 7, 10, 22 to 27, 31, 32, 50b, 51, 58, 60, 63, 66, 69, 70, 72, 73, 74, 78, 80, 81, M1 |
| [safety-night](safety-night/requirements.md) | safety weights, night lighting from sunset, avoid-streets list | S1 to S10 | 43 to 48, 49b, 68 |
| [voice-audio](voice-audio/requirements.md) | formant speech, callouts, speech bubbles, chiptune, effects, sound settings, audio engine robustness | 7, 7d, 7e, 7f | 34 to 42, 50, 59, 62 |
| [retro-ui](retro-ui/requirements.md) | planner and app frame, console buttons, dialogue box, hero, i18n EN/ES and plurals, engineering rules, submission | 5, 5b, 5c, 8, 15, 20 | 1, 2, 9, 21a, 28, 29, 49, 49e, 52, 53, 55, 57, 65, 67, 69, L2 |
| [quest](quest/requirements.md) | GPS and filter, snapping, gems, quest state, persistence, wake lock, simulation, finish | 6, 6b, 6c, 6d, 6e, 6f, 6g | 11 to 21, 30, 49c, 64, 69, 75, 78 |
| [ghost-guide](ghost-guide/requirements.md) | Wisp the ghost guide: first-run intro, gem comments, finish celebration, friendly night scare, ghost pacer and its HUD status | G1 to G8 | 84 to 87 |
| [error-copy](error-copy/requirements.md) | mischief in errors: every error, empty, offline, permission and loading-failure line in Wisp's voice with a clear next tap, Wisp's face on error boxes, checked by a test | E1 to E8 | 88 |
| [halloween-decor](halloween-decor/requirements.md) | Halloween map decor: pumpkins, bats, cobwebs, skeletons, graves, fog, candles, crows, lamp-post hats; seeded placement, zoom and day/night budgets, 12 Hz capped animation, setting | H1 to H10 | 89 |
| [chiptune](chiptune/requirements.md) | our own composed quest loop (spooky-cute, minor and whole-tone), gem / scare / finish jingles that duck it, the "Chiptune music" setting, nothing runs while muted, lazy-loaded, loudness budget | C1 to C7 | 90 |
| [demo-mode](demo-mode/requirements.md) | self-playing `?demo=1` run for the video: auto plan and walk, camera script, dusk-to-night clock, summary | D1 to D8 | 77 |
| [force-day](force-day/requirements.md) | temporary "Force daytime (recording)" toggle in the Bag tab: map lighting at local noon for a night screen recording, persisted, lighting only, removable in one pass | FD1 to FD3 | FD1 |

Where a requirement touches another spec (for example the speech bubble is voice behaviour drawn by the map renderer), the owning spec holds it and the others link to it.

## Shared notes

- Tests run on the bundled fixture and never use the network; each spec's design lists what it tests.
- `.kiro/steering/routing.md` and `.kiro/steering/osm-etiquette.md` hold the working rules for routing, safety weights and Overpass.
- The hook `spec-sync` keeps these specs in line with the code.

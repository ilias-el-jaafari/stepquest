---
inclusion: fileMatch
fileMatchPattern: ["src/render/**", "src/ui/**", "**/*.css"]
---

# Visual style

A handheld-RPG overworld, in the spirit of Game Boy Color / Game Boy Advance era monster-collecting games, but **entirely original**. Never copy, trace or sample sprites, tiles, palettes or UI from Nintendo, Game Freak or any other commercial game.

## Map

- 16×16 tiles, top-down with a light 3/4 cheat: buildings show a front wall with windows and doors on their south edge.
- Terrains: pale town ground, park grass (with trees and tufts), water with sand shores, asphalt roads with kerbs, sandy footpaths, zebra crossings.
- Auto-tiling everywhere: area terrains use 8-bit blob masks (outer edges, outer and inner corners); paths use 4-bit masks (ends, straights, corners, tees, crossroads).
- One roof colour per building block (flood-filled), from a small palette of five.
- Nearest-neighbour scaling only. Far zoom switches to a 1-pixel-per-tile "town map" in the same palette.
- The route is a trail of red footprints; checkpoints are numbered gold "step gems"; the finish is a chequered flag; the walker is a small kid with a beanie and yellow headphones (our own design, the default "cap"); the player dresses it in the Hero tab (boy or girl; skin, hair, hat, shirt, trousers and accent from palettes of 6–8 swatches) and the map walker and header avatar wear that look. See "The walker's wardrobe".
- Shallow diagonal streets get one long asphalt wedge per flat run, so kerbs run straight instead of in stairs.

## The ghost guide (Wisp, ghost-guide spec)

- A small rounded sheet ghost, 16×16, our own design: a domed head with a tiny tuft, a wavy two-frame hem, two separate 2×2 ink eyes, a pink blush on each cheek, a one-pixel mouth below, a gold lantern held on its right (mirrored when it walks left). Nothing from any other game's ghosts. On the map it is drawn 1.5 times the size of a tile sprite with a faint glow at night.
- Colours (`src/ghost/art.ts`): ink `#1b1a2e` outline and eyes, sheet `#e9e4ff`, highlight `#ffffff`, shade `#bdb2ee`, blush `#ff8fa3`, lantern gold `#ffd84a`.
- Frames: float (hem wave every 320 ms), happy (arched eyes, finish), boo (open mouth, night scare). It bobs one art pixel in four steps.
- It floats on the route at its pace point (2 m head start plus pace × time), behind the hero when the player is faster, drawn after the hero so it is never hidden, with a warm lantern glow at night. HUD bubble: paper fill, ink outline, 8 px Press Start 2P, the ghost's face on its left.
- Motion is a pop (0.45 s, 3 steps) for "Boo!", a spin and three twinkling sparkles at the finish. Reduced motion removes all of it; only the walk along the route remains. Never a jump-scare. The scare has a soft "¡Bu!" jingle (see Sound below), never a loud or sudden sound.

## Sound (chiptune spec)

- **Tone:** spooky-cute. Minor key with a whole-tone wander, short tip-toe motifs, bouncy answers; playful, never menacing, never a stinger. The music is the walk's background, not a soundtrack that demands attention.
- **Loudness:** low. The loop peaks at 0.12 of full scale at full sliders; jingles stay under 0.5 and the scare is the softest of them; the loop steps back to a third while a jingle or the voice plays. Nothing may clip: new voices and jingles are checked against the budget in the tests.
- **Own work only:** every sound is synthesized in code (pulse 12.5 / 25 / 50 %, triangle, LFSR noise). No samples, no recorded audio, no copyrighted or recognisable melodies; write new motifs from scratch.
- **Consent:** sound starts only after a tap and never while muted. "Chiptune music" has its own switch; the jingles belong to the effects channel.

## Halloween decor (halloween-decor spec)

- Original pixel art in code (`src/decor/art.ts`), painted once into a 128 × 52 px atlas (29 frames). Nothing external or trademarked; no characters from other works. Light from the top-left like the tiles. Art is drawn at its own size for the quest zoom (a tree is about 14 art pixels wide, so a pumpkin is about as wide); never scale a small sprite up.
- Sizes in art pixels (a tile is 16): pumpkin 13×12 (and a small one 8×7 beside it), jack-o'-lantern 13×12 (unlit and lit), bat 13×7 (two wing frames, red eyes), cobweb 8×8 (four corners), sitting skeleton 12×15 (two frames, waving), gravestone 10×12 (arched with a cross, slab, cross-shaped; clusters of one to three), crow 11×9, candle 6×11 (unlit and lit), lantern 9×10 (unlit and lit), witch hat 8×6, fog wisp 20×9, glow 16×16 (three stepped rings), scarecrow 13×20, cauldron 14×12 (by day, and lit with a fire at night), haunted signpost 12×17, picket fence 16×11 with a small pumpkin in front, hanging spider 9×12.
- Decor palette (documented here, defined in `DECOR`): pumpkin `#f08a24` / shade `#b3500f` / light `#ffc060` / rib `#d06a14`, stem `#3f7a2a`, carved face `#4a2410`, lit face `#ffd84a`; bone `#efe9d6`, bone shade `#b9b09a`; bat `#8a78c0`, eyes `#ff5a5a`; stone `#a7a3b5` / shade `#6f6b82` / mark `#4d4a60`, moss `#5d8c4a`; web `#e8e6f2`; crow `#25222f`, sheen `#5b5878`, beak `#e0a030`; wax `#f4ecd0`, flame `#ffb02e` / core `#fff0a0`; lantern `#d9412c` / `#8f2a1e` / off `#a05a2a`; hat `#4b2a6e`, band `#ffd84a`; fog `#cfd6ee`; glow `#ffa23c` (rings at 10, 22 and 40 % alpha); scarecrow sack `#d9b16a`, straw `#e6c45a`, shirt `#b5502e`, patch `#4b7aa8`; wood `#8a5a32` / dark `#5a381e` / light `#b98550`; iron `#3a3850` / light `#6a6890`, brew `#7be04a` / `#c8ff8a`, fire `#ff8a1e`; picket `#efe9d6` / shade `#b9b09a`; spider `#3a2a5e`, mark `#ff6a2e`, thread `#d8d8e8`.
- Anchors: green areas (not pitches, playgrounds, farmland; spiders and bats favour woods), plazas, open garden yards (a front fence is fine), ground near landmarks and at lot corners, building corners (cobwebs), cemeteries (graves, fog), garden trees (spiders). Never on a street, path or crossing, on water or on a house, nor within 1 tile of the route, start or finish; low items (12 px or less) may stand against a house wall; a sprite's width counts, so nothing overhangs a street; animated items keep 1.5 tiles from the hero and a street-free 3×3. The witch hat is the one exception: it sits on one lamp post in five, at night, where the post is drawn. Two items are never closer than 3.8 m.
- Density: hidden below zoom 8; static items per 32-tile chunk 3 at zoom 8, 10 at 12, 26 at 16, 90 at 24 (quest zoom), 120 at 32, 150 at 48; a city screen at quest zoom shows about 40, 10 to 20 of them in the map area free of the HUD cards. By day 85 % of the items (by rank), unlit, only waving skeletons move. At night all of them, lit with stepped additive glows (jack 2.8, candle 2, lantern 2.4, cauldron 3.2 tiles), plus up to five bats per chunk, fog at 38 % opacity, flicker and lamp-post hats.
- Motion: at most 16 animated items per frame, stepping at 12 Hz (bats flap at 6 Hz and orbit in 14 to 22 s within 0.55 tile, fog drifts 0.3 tile over 30 s, skeletons wave at 3 Hz). Reduced motion stops everything (first frames, no drift, no flicker, no timer). Static items live in the cached scene, animated ones in the overlay under the route and the hero.
- Settings: "Halloween decor" / "Decoración de Halloween", on by default; `?decor=0` turns it off for a visit.

## Landmark sprites (landmarks spec)

- Twelve original sprites in code (`src/sights/art.ts`), built from rectangles on a small grid and outlined in ink automatically: university (pediment, four columns, steps), school (bell tower with a flag, long low front), hospital (white block, teal plus sign on a sign, no red cross), church (bell tower with spire and cross, nave with a rose window), mosque (teal dome, minaret with a pointed cap, arched hall), synagogue (blue gable, gold six-pointed star, arched windows), temple (two plum stepped roofs, columns), town hall (clock tower, blue balcony band), tower (crenellated stone), arch (gate with an attic band), statue (gold figure with a torch on a column), fountain (tiered basin with a jet). Generic shapes only: no logos, brands, real facades or other games' art.
- Size: about 14 to 28 art pixels wide and 18 to 30 tall (1 to 2 tiles), drawn at their own size and scaled with the tile art (nearest neighbour). Light from the top-left, ink outline, no sprite wider than 2 tiles.
- Palette (`SIGHT`): ink `#1b1a2e`, wall `#f4ead2` / shade `#d3c3a0`, stone `#cfc8b8` / shade `#a39a86` / light `#ebe5d6`, terracotta `#c8553d` / `#8f3a2c`, blue `#4b6fb5` / `#2f4a82`, teal `#2fa59a` / `#1d6f6a`, gold `#ffd84a` / `#c99a10`, window glass `#5d93c9`, door `#8a5a3a` / `#5a381e`, plum `#8d5bb0` / `#5b3379`, white `#fbf7ec`, moss `#5d8c4a`, water `#7fc4ff` / `#bfe4ff`. Night window light `#ffe27a`.
- Shown only along the planned route (within 50 m of the sight's grounds or footprint, else of its point), from zoom 8. **No names on the map**; names live in Wisp's lines and the end-of-quest "Places discovered" list. Painted into the cached scene before the sky tint, so night darkens them; after the tint the window glass lights up warm and a faint warm halo (four stepped rings, additive) surrounds each special building.
- **Real size (task 92):** a sight with grounds (landuse university, college, school, hospital) or a footprint (the building polygon at its point) is drawn at that area. Building tiles inside become one special building per footprint, built from tileable roof and façade tiles (`src/render/campusArt.ts`, edge masks N/E/S/W, any shape): a 1 px dark outline in the kind's ink on every free edge, a façade row (windows, doors) on the south side, roof detail (ridge every fifth column, parapet band every fourth row, skylights). House lots at least a third inside are replaced whole; the rest of the grounds is campus ground: mown lawn stripes, paving beside buildings, a few trees. The main building carries a crown (the kind's landmark sprite body) at the middle of its south row. A sight with no area keeps the fixed sprite on its paving plate. Decor stays off special building tiles.
- **Materials per kind** (own roof pattern, wall, trim and outline; none uses the house colours `#f1e3c4` / `#d6c39b`): university sandstone, slabs, columns and a dome (roof `#dcbb7b`, wall `#ecd49a`, ink `#46341a`); hospital white with teal `#2fa59a` and green `#3fb56f` bands, ribbon windows (roof `#f4f7f9`, ink `#2d4a55`), no red cross; school brick (roof `#b84c3a`, wall `#cf6c52`, ink `#43160f`) with a clock; church pale stone `#e8e1cd` under slate `#5f6b80` with pointed windows (ink `#232030`); mosque ivory `#f7f0dd` with teal domes on interior roof tiles and arched windows (ink `#103a38`); synagogue blue-grey slate `#8497bd`, arched windows, gold trim (ink `#1d2748`); temple lacquered red `#c2392b` tiers with gold ridge lines and red pillars (ink `#33100b`); town hall grey diamond slate `#8d92a1` on stone `#cdbf9a` with a clock tower, balcony band and flags (ink `#2a2540`). Sprite palettes per kind are `KIND_COLORS` in `src/sights/art.ts`; tile styles are `CAMPUS_STYLE`.
- Standing (fixed sprites): on the nearest free ground within 6 tiles of the point, never on a street, path, crossing or water, never on the route, start, finish or a gem, never overlapping another sight.

## Railway ground and stations (task M1, map-rendering 29, landmarks L16)

- **Ballast** (park style `ballast`): warm grey gravel in two shades with a few darker stones, no outline, never a house, garden, tree or decor on it. Railway land (`landuse=railway`) and every building tile within 1 tile of a rail line, or within 3 tiles of one for a building a rail crosses, is ballast. The rails (steel, sleepers) are drawn over it; tunnels draw nothing.
- **Station** (sight kind `station`, only along the route, like the campus buildings): a long low building with a barrel-vault roof (steel-blue panels `#7fa6b8`, ribs, a pale glass skylight band `#bfe3ee`), a cream façade `#ecdcb4` with arched windows, a brick-red marquee `#b9523a` over the entrance, a clock tower crown with a gold-rimmed clock face `#ffd84a`, ink outline `#2a2236`. Platforms beside the tracks are concrete with a yellow safety line on the track side and a canopy over the other half. Three roof variants (blue, green copper, red tile). No names, no logos, no emblem of any real operator.
- **Halt** (sight kind `halt`): a small shelter on a paving plate: roof, two posts, a bench and a lamp.
- At night the station windows, the clock face and the marquee are lit (warm `#ffe27a`) with the usual faint halo; the platform canopy gets a warm strip.

## Tile rules (task 51)

- Light comes from the top-left: highlights on top and left edges, shade on the bottom and right. Kerbs on the south and east side of a road are bright, north and west are shaded; zebra bars shade their lower or right row.
- Streets: sparse asphalt grain (no checkerboard), pale kerbs with paving joints, a dashed `laneMark` centre line (8 px on, 8 px off) only on streets at least 3 tiles wide. Park paths are packed earth; other footways and plazas are flagstones.
- Grass varies by tile hash only: tufts, stones, flowers, trees with bushes beside them. Never use random numbers or time, so panning never shimmers.
- Water has three ripple frames at 450 ms; with `prefers-reduced-motion` only frame 0 is shown.
- Houses pick one of three roof styles (shingles, seams, clay tiles), shutters, base course, porch and chimney from their seed; some apartment blocks get shop fronts with striped awnings.
- Palette: stay inside `src/render/palette.ts`. Task 51 added `kerbLight #f1f0fa`, `pebble #b7ad9a` and four awning stripe pairs; add colours sparingly and document them here. No external art, nothing resembling another game's tiles.

## UI

- Dark ink background with a subtle dot grid; panels are RPG dialog boxes: black outline with notched 8-bit corners (drawn with offset box-shadows, never border-radius), blue inner rule, warm paper fill, stepped hard drop shadow.
- During a quest the map is the screen of a plain handheld console: plastic body, dark bezel with a power light and two thin stripes. No brand, no logo, no extra console buttons; the existing buttons keep the 8-bit style.
- Press Start 2P for all text, small sizes (7–12 px), no smoothing.
- Buttons are chunky handheld-console buttons, one family on every screen (planner, map controls, quest HUD, Bag/Hero/Settings, dialogs, sound and info menus):
  - **Pill** buttons carry text actions; **round** buttons (48×48) carry icon actions (zoom +/−, fit, home, recenter, sound on/off, info/menu, HUD fold; play/pause art is ready for when a pause control exists).
  - A 3 px near-black outline with stepped pixel corners (a `clip-path` staircase on two pseudo-elements, never `border-radius`), a bright saturated fill, a light bevel on the top and left edges and a dark bevel on the bottom and right edges.
  - Pressed: the bevel inverts and the label or icon moves down 2 px; the button itself does not move. `:focus-visible` keeps a 3 px dashed gold outline offset 5 px.
  - Colours: sky blue (default), gold (selected), coral (primary action), mint (primary action in the planner), orange (danger, sound off), grey (disabled). Labels are always ink `#1b1a2e`, never white, so every label passes WCAG AA (4.5:1) on its fill.
  - Icons are original pixel art (12×12 grids in `src/ui/pixelArt.ts`, drawn as crisp SVG rectangles). No icon fonts, no external images.
  - The press area is at least 48 px on both axes in its own box. Panels keep notched corners; pill and round buttons are the only shapes with larger stepped corners.
- Map data attribution is always visible on the map.

## Palette (see `src/render/palette.ts`)

Ink `#1b1a2e`, paper `#fbf7ec`, frame blue `#5d93c9`, coral `#ff4f6d`, gold `#ffd84a`, grass `#74c45a`, water `#4a8ff0`, asphalt `#8d8ca0`, path `#ecc98f`.

Button colours (CSS variables in `src/index.css`, each as fill / light bevel / dark bevel): sky `#5fc1ff` / `#c4ecff` / `#2a7fc4`, gold `#ffd84a` / `#fff3a8` / `#c99a10`, coral `#ff4f6d` / `#ffb0bd` / `#a8304a`, mint `#4be0b8` / `#b8fff0` / `#12997f`, orange `#ff9a3d` / `#ffd3a0` / `#b34a10`, grey `#c9c6d8` / `#eceaf5` / `#8a879f`. They are mirrored in `src/ui/buttonStyle.ts`, which a test uses to check label contrast.

## Accessibility

- Every control offers at least 48 px to press (its own box, or an invisible `::after` press area for compact buttons). Text remains readable on a 390 px wide phone.
- Presses move the label 2 px down and invert the bevel, click quietly on the effects channel (volume and mute apply) and buzz for 8 ms on Android only.
- Motion is retro and short: 150–250 ms with `steps()` (sheets slide in in steps, the selected tab has a blinking ▶, dialogue boxes a bouncing ▼, the steps meter fills block by block).
- `prefers-reduced-motion` turns all of it off, as well as the walk cycles.
- **Visual pass (task 93):** special buildings are varied and unmistakable. Per building a deterministic variant (roof colour and pattern, wall, roof kind pitched / flat with skylights / terrace; at least four per kind with grounds), inset courtyards in big buildings, one or two rows of windows, columns and a pediment on the main building. Every building has an entrance without a sign on the side that faces the nearest street or route: double doors, steps, a 3 × 2 paved plaza (hospital: ambulance bay striped green; school: fenced yard with a gate; temple: red gate; church: front doors with a rose window above). Outline 2 px in the kind's ink, a drop shadow (translucent dark strip east and south, light from the north-west), light north and dark south roof slopes with a ridge, vertical parts (towers, domes, minarets, cupolas, chimneys, flagpoles in plain colours) above the roof plane. Ordinary houses are unchanged. Town hall: at least 3 lots (3 × 28 tiles) grown around the footprint's centroid on free tiles only, symmetrical façade with a five-tile columned bay, balcony, a tall clock tower with a clock face, two flagpoles, forecourt; at night windows, clock face and doorway are lit and its halo is stronger. No names, no emblems, no real flags.

## The walker's wardrobe (task L2)

- Same 16×16 grid, 1 px dark outline (`k`), flat fills with one highlight shade, original designs only; every part reads at quest zoom on a 390 px phone. The walker faces down, up, left and right (right is the mirrored left) with three walk frames.
- Hairstyles: short, long (shoulder length with fringe), ponytail (tail seen from every side), curly (puffy outline), buzz (close-cropped, higher hairline), bun (knot on top). The hair colour palette is unchanged.
- Hats: cap (the beanie with yellow headphones, default), beanie (ribbed cuff and pompom, no headphones), witch hat (the lamp-post hat: purple `#4b2a6e`/`#6e44a0`, gold band, wide brim), top hat, none. The hat colour swatch tints cap, beanie and top hat; the witch hat is always purple.
- Costumes (fixed colours, they replace shirt and trousers): witch (purple dress with a flared hem, gold belt, always the witch hat), vampire (dark suit, white shirt front, red collar, fangs, red cape behind), skeleton (dark suit, white bones on the ribs, bone-white skin with a skull face), pumpkin head (orange head with a green stem and a carved glowing face; hides hair, hat and glasses).
- Accessories (combinable, drawn in the accent colour except glasses): glasses (square frames round the eyes), scarf (neck band and one tail), backpack (straps in front, bulge at the sides, a pack with a pocket from behind).
- Draw order: back accessories, body, costume, scarf and straps, face and glasses, hair, hat, hair below the hat. A cape or backpack seen from behind is drawn over the body. No faces or marks that copy another game.


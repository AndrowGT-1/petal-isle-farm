# Petal Isle Farm 🌸

A tiny open-world island farm that runs offline in a desktop browser.
Farm, fish, raise animals, tame and ride a pony, run little workshops
(mill, dairy, bakery, textile, jam shop), trade with raw-goods,
finished-goods and occasional special (double-price) merchant trucks at
the station, hire workers and assign them jobs, buy dashed land plots to
till into new fields, and build workshops, roads and fences anywhere on
the island — no unlock gates. Buildings, trees, animals and people are
hand-painted 2.5D sprites; terrain, water and crops are drawn in code.

## Play

Serve the `game/` folder with any static server and open `index.html`:

    python3 -m http.server 8931 --directory game
    # then open http://localhost:8931/

Controls: WASD/arrows move, Shift run, E interact, Tab toggles
preview/click-to-move mode, mouse wheel zooms, B opens the build menu
(R rotates the footprint, 🧨 demolish refunds half for your own buildings
and roads), I opens the backpack (worker hiring and job assignment:
harvest / watering / collecting), 1–6 choose seeds, H help. Workshops
craft in batches with +/− quantity. Press E at the station for the
merchant timetable, and on a dashed land plot to buy and till it.
Click the minimap to set a waypoint and follow the dashed route.

Demo scenes for screenshots: `index.html?scene=farm|village|station|island`.

## Layout

- `game/index.html` + `game/style.css` — page shell and cream-pastel UI
- `game/js/data.js` — items, crops, recipes, buildings, quests
- `game/js/world.js` — island generation, landmarks, animals, NPCs
- `game/js/render.js` — canvas drawing (sprites + code-drawn terrain) and the minimap
- `game/js/main.js` — state, input, systems, panels, save/load
- `game/assets/*.png` — 48 painted sprites (buildings, nature, animals,
  people), generated for this game, chroma-keyed and sliced locally;
  every sprite has a code-drawn fallback while it loads
- `main.ts` — make.fun hand-in program (copies game/ + screenshots/, writes dossier.json)
- `vendor/makefun-game.ts` — make.fun kit library, unchanged
- `screenshots/` — 4 real renders of the game

Sprites are local files and audio is synthesized; the game makes no
network requests. Progress saves in the browser.

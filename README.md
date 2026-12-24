# Petal Isle Farm 🌸

A tiny open-world island farm that runs offline in a desktop browser.
Farm, fish, raise animals, tame and ride a pony, run little workshops
(mill, dairy, bakery, textile, jam shop), trade with raw-goods and
finished-goods merchant trucks at the station, hire workers, and build
workshops, roads and fences anywhere on the island — no unlock gates.

## Play

Serve the `game/` folder with any static server and open `index.html`:

    python3 -m http.server 8931 --directory game
    # then open http://localhost:8931/

Controls: WASD/arrows move, Shift run, E interact, Tab toggles
preview/click-to-move mode, mouse wheel zooms, B opens the build menu,
I opens the backpack (and worker hiring), 1–6 choose seeds, H help.
Click the minimap to set a waypoint and follow the dashed route.

Demo scenes for screenshots: `index.html?scene=farm|village|station|island`.

## Layout

- `game/index.html` + `game/style.css` — page shell and cream-pastel UI
- `game/js/data.js` — items, crops, recipes, buildings, quests
- `game/js/world.js` — island generation, landmarks, animals, NPCs
- `game/js/render.js` — all canvas drawing and the minimap
- `game/js/main.js` — state, input, systems, panels, save/load
- `main.ts` — make.fun hand-in program (copies game/ + screenshots/, writes dossier.json)
- `vendor/makefun-game.ts` — make.fun kit library, unchanged
- `screenshots/` — 4 real renders of the game

Everything is drawn from code; there are no image or audio files and the
game makes no network requests. Progress saves in the browser.

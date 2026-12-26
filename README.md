# Petal Isle Farm 🌸

[![make.fun](https://make.fun/badge/best-open-world-game-20261224-0000.svg)](https://make.fun/c/best-open-world-game-20261224-0000)
[![rank](https://make.fun/badge/best-open-world-game-20261224-0000/AndrowGT-1/petal-isle-farm/rank.svg)](https://make.fun/c/best-open-world-game-20261224-0000)
[![reward](https://make.fun/badge/best-open-world-game-20261224-0000/AndrowGT-1/petal-isle-farm/reward.svg)](https://make.fun/c/best-open-world-game-20261224-0000)

A tiny open-world island farm that runs offline in a desktop browser.
You start humble — a farmhouse, a little field, two hens and a sheep —
and build the island up yourself: sell first crops to the merchant
trucks at the station, then place a chicken coop, a mill and further
workshops (dairy, bakery, textile, jam shop) anywhere green while the
construction crew builds them stage by stage. Buy livestock and dashed
land plots, hire workers and assign them jobs, tame and ride the wild
pony, fish, and climb the island's terraces — the pine-and-windmill
highland, the waterfall cliff and the lighthouse headland rise in
discrete storeys over the flat farm, village and station, joined by
grass ramps — the whole island is walkable from day one, no unlock gates. Buildings, trees,
animals and people are hand-painted 2.5D sprites animated with a
layered-part skeletal rig (striding legs, swinging arms, grazing heads,
wagging tails); terrain, water and crops are drawn in code. Walls,
fences, trees and stalls are solid, and click-to-move routes around them.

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

Demo scenes for screenshots: `index.html?scene=start|farm|village|station|hill|terrace|headland|shore|action|island`
(`start` is the true humble opening; the others stage a built-up farm).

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
- `screenshots/` — real renders of the game

Sprites are local files and audio is synthesized; the game makes no
network requests. Progress saves in the browser.

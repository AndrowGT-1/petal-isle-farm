// Petal Isle Farm — island generation: terrain, zones, trees, animals, NPCs.
// The island is one fixed hand-shaped map (seeded scatter) so the minimap,
// routes and landmarks always match the world the player walks.

export const TILE = 40;
export const MW = 72;          // map width in tiles
export const MH = 54;          // map height in tiles

// Tile kinds
export const T = { WATER: 0, SAND: 1, GRASS: 2, GRASS2: 3, SOIL: 4, SOIL_WET: 5,
                   ROAD: 6, STONE_ROAD: 7, BRIDGE: 8, SALT: 9, PLAZA: 10, FLOWER: 11,
                   MUD: 12 };   // muddy lowland / depression, walkable, puddled

let seed = 20261224;
export function rnd() { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; }
export function rrange(a, b) { return a + rnd() * (b - a); }
export function pick(arr) { return arr[Math.floor(rnd() * arr.length)]; }

export function buildWorld() {
  seed = 20261224;
  const tiles = new Uint8Array(MW * MH);
  const at = (x, y) => tiles[y * MW + x];
  const set = (x, y, v) => { if (x >= 0 && y >= 0 && x < MW && y < MH) tiles[y * MW + x] = v; };

  // Island blob: distance from centre with a wobbly edge.
  for (let y = 0; y < MH; y++) for (let x = 0; x < MW; x++) {
    const dx = (x - MW / 2) / (MW / 2), dy = (y - MH / 2) / (MH / 2);
    const wob = Math.sin(x * 0.35) * 0.05 + Math.cos(y * 0.42) * 0.05 + Math.sin((x + y) * 0.21) * 0.04;
    const d = Math.sqrt(dx * dx + dy * dy) + wob;
    if (d > 0.97) set(x, y, T.WATER);
    else if (d > 0.90) set(x, y, T.SAND);
    else set(x, y, rnd() < 0.35 ? T.GRASS2 : T.GRASS);
  }
  // Lake + waterfall stream in the north-east, river to the sea.
  for (let y = 4; y < 12; y++) for (let x = 52; x < 62; x++) {
    const dx = (x - 57) / 5, dy = (y - 8) / 4;
    if (dx * dx + dy * dy < 1) set(x, y, T.WATER);
  }
  for (let i = 0; i < 16; i++) { set(57 + Math.round(Math.sin(i * 0.7) * 1.5), 11 + i, T.WATER); }
  // Hot spring pool.
  for (let y = 12; y < 16; y++) for (let x = 44; x < 49; x++) {
    const dx = (x - 46) / 2.6, dy = (y - 14) / 1.9;
    if (dx * dx + dy * dy < 1) set(x, y, T.WATER);
  }

  const rect = (x0, y0, w, h, v) => { for (let y = y0; y < y0 + h; y++) for (let x = x0; x < x0 + w; x++) if (at(x, y) !== T.WATER) set(x, y, v); };
  const roadH = (x0, x1, y) => { for (let x = x0; x <= x1; x++) set(x, y, at(x, y) === T.WATER ? T.BRIDGE : T.ROAD); };
  const roadV = (y0, y1, x) => { for (let y = y0; y <= y1; y++) set(x, y, at(x, y) === T.WATER ? T.BRIDGE : T.ROAD); };

  // Humble start (design: 经济起点 = 初始金币 + 基础农场): one small
  // tilled patch by the farmhouse. Everything bigger — more fields,
  // workshops, barn, warehouse — the player buys and builds themselves;
  // dashed land plots till into new fields later. Whole island walkable.
  rect(9, 27, 6, 4, T.SOIL);             // starter patch, 6x4
  rect(30, 30, 10, 6, T.PLAZA);          // village plaza
  rect(46, 34, 12, 5, T.PLAZA);          // station yard
  rect(12, 44, 8, 3, T.SALT);            // salt pans by the beach
  // Main routes: farm -> village -> station, village -> lighthouse, farm -> beach.
  // Roads stay on the flat (level 0): the north road ends at the foot of
  // the windmill ramp, and the east-west road runs along the terrace foot.
  roadH(18, 52, 33); roadV(15, 33, 35); roadV(33, 45, 20); roadH(20, 35, 45);
  roadV(33, 40, 52); roadH(35, 46, 14);
  // Petal River: a real meandering river down the west side of the farm,
  // from the north highland foot to the sea, so the starting view already
  // has the reference art's layers — water below, banks, bridges where
  // the roads cross, fields and farmhouse on the near bank, village
  // beyond. Roads crossing it become plank bridges (walkable); a foot
  // bridge at the farm lane (y=27) keeps both banks reachable on foot.
  for (let y = 15; y <= 49; y++) {
    const cx = 24 + Math.round(Math.sin((y - 15) * 0.32) * 1.6);
    for (const x of [cx, cx + 1]) {           // two tiles wide: a river, not a ditch
      const t = at(x, y);
      if (t === T.ROAD || t === T.PLAZA || y === 27) set(x, y, T.BRIDGE);
      else if (t !== T.SOIL && t !== T.SALT) set(x, y, T.WATER);
    }
    // Muddy bank patches hug one side at a time, alternating with the
    // meander — continuous mud both sides reads as a tiled channel.
    const bx = (y % 4 < 2) ? cx - 1 : cx + 2;
    const bt = at(bx, y);
    if ((bt === T.GRASS || bt === T.GRASS2) && rnd() < 0.62) set(bx, y, T.MUD);
  }
  // Two proper depressions (洼地): a reed hollow south-west of the farm
  // and a muddy dip east of the village — sunken, puddled, darker than
  // the meadow around them, ringed with grass so the dip reads.
  const depression = (cx, cy, rx, ry) => {
    for (let y = Math.floor(cy - ry); y <= cy + ry; y++)
      for (let x = Math.floor(cx - rx); x <= cx + rx; x++) {
        const d = ((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2;
        const t = at(x, y);
        if (d < 1 && (t === T.GRASS || t === T.GRASS2 || t === T.FLOWER))
          set(x, y, d < 0.22 ? T.WATER : T.MUD);
      }
  };
  depression(8, 38, 3.2, 2.2);
  depression(44, 23, 3.4, 2.0);
  depression(58, 31, 2.6, 1.8);
  // Flower meadows grow as islands, not uniform scatter: a handful of
  // drifts with quiet grass between them (terrain study §1.6).
  for (let i = 0; i < 16; i++) {
    const cx = 6 + Math.floor(rnd() * 58), cy = 6 + Math.floor(rnd() * 40);
    const r = 1 + rnd() * 1.6;
    for (let y = Math.floor(cy - r); y <= cy + r; y++)
      for (let x = Math.floor(cx - r); x <= cx + r; x++)
        if (Math.hypot(x - cx, y - cy) < r && rnd() < 0.75 &&
            (at(x, y) === T.GRASS || at(x, y) === T.GRASS2)) set(x, y, T.FLOWER);
  }

  const objects = [];   // trees, rocks, decorations: {kind,x,y,hp}
  const addObj = (kind, x, y) => objects.push({ kind, x: x * TILE + TILE / 2, y: y * TILE + TILE / 2, tx: x, ty: y, hp: 3, shake: 0 });
  const free = (x, y) => { const t = at(x, y); return t === T.GRASS || t === T.GRASS2 || t === T.FLOWER; };
  // Pine forest (north-west), orchard (north), scattered trees & rocks.
  // Density is deliberate: the reference island is lush and busy everywhere,
  // so trees, flower clumps and farm clutter fill most of the grass.
  for (let i = 0; i < 80; i++) { const x = 5 + Math.floor(rnd() * 18), y = 5 + Math.floor(rnd() * 16); if (free(x, y)) addObj('pine', x, y); }
  // Orchard rows: fruit trees planted in a loose grid at one shared scale
  // (apple / peach / pear), so the grove reads tended, not scattered.
  for (let gy = 0; gy < 3; gy++) for (let gx = 0; gx < 4; gx++) {
    const x = 24 + gx * 4, y = 6 + gy * 4;
    if (free(x, y)) addObj(['apple', 'peach', 'pear', 'apple'][(gx + gy) % 4], x, y);
  }
  for (let i = 0; i < 6; i++) { const x = 23 + Math.floor(rnd() * 14), y = 7 + Math.floor(rnd() * 8); if (free(x, y)) addObj(pick(['sakura', 'sakura', 'apple']), x, y); }
  // Wild trees grow in groves with meadow gaps between them, never as an
  // even sprinkle (terrain study: detail in islands, quiet between).
  for (let g = 0; g < 26; g++) {
    const cx = 6 + rnd() * 58, cy = 6 + rnd() * 40;
    const kinds = pick([['tree', 'tree', 'bush'], ['sakura', 'sakura', 'bush'],
      ['tree', 'rock', 'mushroom'], ['bush', 'bush', 'tuft'], ['tree', 'tree', 'tree']]);
    const n = 2 + Math.floor(rnd() * 4);
    for (let i = 0; i < n; i++) {
      const x = Math.round(cx + (rnd() - 0.5) * 5), y = Math.round(cy + (rnd() - 0.5) * 4);
      if (free(x, y)) addObj(pick(kinds), x, y);
    }
  }
  for (let i = 0; i < 5; i++) { const x = 38 + Math.floor(rnd() * 16), y = 17 + Math.floor(rnd() * 11); if (free(x, y)) addObj('beehive', x, y); }
  // Ground clutter: flower clumps, lavender, sunflowers, barrels, hay, crates,
  // lamps, stumps and signs — pure decoration, walk-through, no interaction.
  // Themed islands instead of uniform scatter: a flower drift here, farm
  // clutter there, quiet grass in between. free() keeps it off roads/fields.
  const island = (cx, cy, kinds, n, spread = 3.4) => {
    for (let i = 0; i < n; i++) {
      const x = Math.round(cx + (rnd() - 0.5) * spread), y = Math.round(cy + (rnd() - 0.5) * spread * 0.8);
      if (free(x, y)) addObj(pick(kinds), x, y);
    }
  };
  for (let i = 0; i < 30; i++)
    island(6 + rnd() * 58, 6 + rnd() * 40,
      pick([['flowers', 'flowers', 'tuft'], ['lavender', 'flowers', 'tuft'],
            ['sunflower', 'flowers'], ['tuft', 'tuft', 'mushroom'], ['flowers', 'lavender']]),
      3 + Math.floor(rnd() * 4));
  // Extra clutter hugging the farm, village and station so built-up areas
  // read as lived-in rather than empty lawns between buildings.
  for (let i = 0; i < 12; i++)
    island(9 + rnd() * 18, 18 + rnd() * 22,
      pick([['barrel', 'hay', 'pumpkins'], ['lamp', 'flowers'], ['hay', 'trough', 'barrel'],
            ['flowers', 'flowers', 'lamp']]), 3 + Math.floor(rnd() * 3), 3);
  for (let i = 0; i < 10; i++)
    island(29 + rnd() * 28, 24 + rnd() * 16,
      pick([['lamp', 'flowers'], ['barrel', 'pumpkins'], ['flowers', 'lavender', 'lamp'],
            ['hay', 'barrel']]), 3 + Math.floor(rnd() * 3), 3);
  // Bamboo + sakura grove around the hot spring, palms of colour by the beach.
  for (let i = 0; i < 16; i++) { const x = 42 + Math.floor(rnd() * 11), y = 9 + Math.floor(rnd() * 9);
    if (free(x, y)) addObj(pick(['bamboo', 'bamboo', 'sakura']), x, y); }
  for (let i = 0; i < 12; i++) { const x = 16 + Math.floor(rnd() * 16), y = 42 + Math.floor(rnd() * 6);
    if (free(x, y)) addObj(pick(['sakura', 'tree', 'sunflower']), x, y); }
  // No prebuilt fences: fencing is the player's own craft (build menu,
  // drag a line and it joins up into a neat enclosure with gates).
  // Landmark props.
  addObj('windmill', 35, 7); addObj('lighthouse', 63, 12); addObj('waterfall', 57, 4);
  addObj('hotspring', 46, 11); addObj('pier', 24, 48); addObj('well', 35, 31);
  // Village clock tower + market stalls + scarecrow: the reference scene's
  // storytelling props, placed on the plaza / field edge by hand.
  addObj('clocktower', 34, 28);
  addObj('stall', 32, 33); addObj('stall', 38, 33); addObj('stall', 35, 35);
  addObj('scarecrow', 15, 26);
  addObj('signpost', 21, 32); addObj('signpost', 34, 32); addObj('signpost', 50, 35);
  addObj('trough', 15, 23); addObj('trough', 27, 22);
  addObj('umbrella', 22, 46); addObj('umbrella', 27, 47);
  // Grassy mounds on the flat: low layered hillocks (walk-through) so the
  // farm/village plain has foreground/background relief like the concept
  // art instead of one billiard table. Depth-sorted by base like trees.
  for (const [mx, my] of [[7, 21], [21, 19], [29, 24], [12, 34], [31, 38],
                          [41, 29], [48, 43], [18, 41], [56, 24], [38, 18]])
    if (free(mx, my)) addObj('mound', mx, my);

  const buildings = [];  // placed/prebuilt: {type,x,y,w,h,queue,done,buildT,level}
  const addB = (type, x, y, prebuilt = true) => buildings.push({
    type, tx: x, ty: y, x: x * TILE, y: y * TILE, queue: [], done: [], level: 1,
    buildT: prebuilt ? 0 : 1, smoke: rnd() * 2,
  });
  // Only world facilities stand at the start: your little farmhouse, the
  // station merchants use, and two village cottages (mayor + baker).
  // Coop, barn, warehouse and every workshop are player-built (press B):
  // pay coins + materials, place freely, crew builds over time.
  addB('farmhouse', 17, 23);
  addB('station', 50, 36);
  addB('house', 30, 27); addB('house', 37, 27);

  const animals = [];
  const addA = (kind, x, y, wild = false) => animals.push({
    kind, x: x * TILE, y: y * TILE, homeX: x * TILE, homeY: y * TILE,
    dir: rnd() * 6.28, t: rnd() * 4, state: 'idle', produceT: rrange(18, 40),
    ready: false, happy: 0, wild, tamed: !wild, hearts: 0,
  });
  // Few animals at the start: two hens and one sheep are yours. The rest
  // you buy (backpack panel, key I), breed from pairs, or tame (the pony).
  // Ducks/rabbits/deer/fox are wild island life; cat and dog belong to
  // the village. Pasture fence up north waits for your future herd.
  addA('chicken', 16 + rnd() * 2, 28 + rnd() * 2);
  addA('chicken', 18 + rnd() * 2, 29 + rnd() * 2);
  addA('sheep', 13, 22);
  addA('duck', 54, 14); addA('duck', 56, 16); addA('cat', 34, 32); addA('dog', 33, 35);
  addA('rabbit', 24, 30); addA('rabbit', 44, 26);      // ambient meadow friends
  addA('deer', 12, 13); addA('fox', 47, 21);
  addA('horse', 20, 18, true);            // the wild pony to tame

  const npcs = [
    { id: 'momo',   name: 'Mayor Momo', icon: '🦉', x: 35 * TILE, y: 32 * TILE, color: '#9a7ec8', line: 0 },
    { id: 'baker',  name: 'Baker Bea',  icon: '👩‍🍳', x: 38 * TILE, y: 35 * TILE, color: '#e57ba0', line: 0 },
    { id: 'fisher', name: 'Fisher Finn',icon: '🎣', x: 22 * TILE, y: 46 * TILE, color: '#5a9ec8', line: 0 },
    { id: 'kid',    name: 'Pip',        icon: '🧒', x: 18 * TILE, y: 30 * TILE, color: '#7ec86a', line: 0 },
  ];

  const landmarks = [
    { name: 'Petal Farm', x: 16, y: 30 }, { name: 'Village', x: 35, y: 33 },
    { name: 'Station', x: 52, y: 38 }, { name: 'Windmill Hill', x: 35, y: 7 },
    { name: 'Lighthouse', x: 63, y: 12 }, { name: 'Waterfall', x: 57, y: 5 },
    { name: 'Hot Spring', x: 46, y: 13 }, { name: 'Beach & Pier', x: 22, y: 47 },
    { name: 'Orchard', x: 30, y: 11 }, { name: 'Pine Forest', x: 13, y: 12 },
  ];

  // Terrain height in storeys (render.js lifts each storey ~27px): flat
  // island, three terrace masses, water one storey below the shore.
  // Farm, village, station, fields and roads stay level 0; cliffs block,
  // ramps climb, and the whole island stays reachable from day one.
  const heights = new Float32Array(MW * MH);
  // Discrete terraces, not a continuous heightfield (terrain study P0-1):
  // integer levels 0/1/2, a few large connected masses, most of the island
  // flat. A blob stamps one level inside a wobbly ellipse outline.
  const blob = (cx, cy, rx, ry, level) => {
    for (let y = 0; y < MH; y++) for (let x = 0; x < MW; x++) {
      const dx = (x - cx) / rx, dy = (y - cy) / ry;
      const wob = Math.sin(Math.atan2(dy, dx) * 3 + cx * 1.7) * 0.07
                + Math.cos(Math.atan2(dy, dx) * 5 + cy) * 0.04;
      if (dx * dx + dy * dy < 1 + wob) {
        heights[y * MW + x] = Math.max(heights[y * MW + x], level);
        // A headland is grass to the cliff edge, not a sand shelf: shore
        // sand inside a terrace mass becomes plateau grass (the lighthouse
        // and waterfall knolls sit on the island's sandy rim).
        if (at(x, y) === T.SAND) set(x, y, T.GRASS);
      }
    }
  };
  // Three terrace masses; everything else is the flat the farm, village,
  // station, fields and roads live on (level 0), water one level below.
  // North highland: pine forest + orchard + windmill + hot-spring terrace,
  // one connected mass with two level-2 knolls (pine crest, windmill).
  blob(14, 11, 10, 7, 1);   blob(24, 9, 8, 5, 1);
  blob(35, 8, 7, 5, 1);     blob(46, 13, 6, 4.5, 1);
  blob(13, 10, 5.5, 3.5, 2); blob(35, 7, 3.5, 2.5, 2);
  // Waterfall cliff: a level-1 shelf west of the lake, level 2 behind it,
  // so the falls pour over a real cliff face into the water.
  blob(57, 6, 7.5, 4.5, 1); blob(57, 4, 5, 2.2, 2);
  // Lighthouse headland on the east shore, level 2 under the tower.
  blob(63, 13, 6, 5, 1);    blob(63, 12, 3, 2.5, 2);
  // Small buildable plateaus scattered through the lived-in island, like
  // the reference sheets' raised garden terraces: one on the far (east)
  // bank of Petal River so crossing the bridge climbs to high ground, one
  // north-west of the farm, one south-west above the reed hollow. Flat
  // tops at one level = a house/workshop footprint fits (ghostOk allows
  // any uniform level); each gets a ramp below, so no unlock gates.
  blob(31, 19.5, 3.6, 2.6, 1);   // far-bank highland east of the river
  blob(10, 16.5, 3.4, 2.4, 1);   // north-west farm terrace
  blob(13, 39, 3.6, 2.4, 1);     // south-west terrace over the hollow
  blob(47, 20, 3.2, 2.2, 1);     // east meadow knoll by the depression
  // No smoothing: neighbouring tiles differ by exactly one level at a
  // cliff, or not at all. The contour is the shape; ramps (below) are the
  // only way up, and every mass keeps flat ground around its foot.
  // Carve the flat back out: water sits one level below the shore, and
  // sand, roads, plaza, fields, salt pans and the built-up zones are
  // always level 0 so buildings sit level and routes never climb a cliff.
  const flatZone = (x, y) =>
    (x >= 5 && x <= 28 && y >= 20 && y <= 36) ||    // farm + pasture
    (x >= 27 && x <= 43 && y >= 24 && y <= 40) ||   // village
    (x >= 43 && x <= 61 && y >= 28 && y <= 42) ||   // station yard
    y >= 42;                                        // beach + salt pans
  for (let y = 0; y < MH; y++) for (let x = 0; x < MW; x++) {
    const t = at(x, y), i = y * MW + x;
    if (t === T.WATER) heights[i] = -1;
    else if (t === T.SAND || flatZone(x, y) ||
             [T.PLAZA, T.SOIL, T.SOIL_WET, T.SALT, T.ROAD, T.BRIDGE, T.STONE_ROAD].includes(t))
      heights[i] = 0;
  }
  // Contour cleanup: ellipse rasterisation leaves single-tile spurs and
  // notches that read as glitches in the cliff line. A grass tile whose
  // neighbours mostly sit below it drops to their level; a notch mostly
  // surrounded by higher ground rises to meet it. Carved flat stays flat.
  for (let pass = 0; pass < 2; pass++) {
    const src = Float32Array.from(heights);
    for (let y = 1; y < MH - 1; y++) for (let x = 1; x < MW - 1; x++) {
      const t = at(x, y);
      if (t !== T.GRASS && t !== T.GRASS2 && t !== T.FLOWER) continue;
      if (flatZone(x, y)) continue;
      const h = src[y * MW + x];
      const ns = [src[y * MW + x - 1], src[y * MW + x + 1],
                  src[(y - 1) * MW + x], src[(y + 1) * MW + x]];
      const below = ns.filter(n => n < h).length;
      const above = ns.filter(n => n > h).length;
      if (h >= 1 && below >= 3) heights[y * MW + x] = Math.max(...ns);
      else if (above >= 3) heights[y * MW + x] = Math.min(...ns.filter(n => n > h));
    }
  }
  // Ramps: the walkable way onto each terrace (whole island reachable, no
  // unlock gates). A ramp tile stores the half level between its low and
  // high neighbours, so the existing step rules (block > 0.55, pathfind
  // > 0.55) pass ramps and stop at cliffs. ramps[] codes the uphill
  // direction: 1 = north, 2 = south, 3 = west, 4 = east.
  const ramps = new Int8Array(MW * MH);
  const RAMP_DIR = { N: [0, -1, 1], S: [0, 1, 2], W: [-1, 0, 3], E: [1, 0, 4] };
  const rampList = [
    [14, 18, 'N'], [28, 14, 'N'], [35, 13, 'N'], [46, 17, 'N'],  // north highland foot
    [13, 14, 'N'], [35, 10, 'N'],                                // up to the level-2 knolls
    [14, 5, 'S'], [32, 4, 'S'],                                  // down to the north shore strip
    [50, 6, 'E'], [52, 4, 'E'],                                  // waterfall cliff
    [63, 18, 'N'], [63, 15, 'N'],                                // lighthouse headland
    [31, 23, 'N'], [10, 20, 'N'], [13, 36, 'S'], [47, 23, 'N'],  // small plateaus
  ];
  for (const [x, y, d] of rampList) {
    const [dx, dy, code] = RAMP_DIR[d];
    const hi = heights[(y + dy) * MW + (x + dx)];
    const lo = heights[(y - dy) * MW + (x - dx)];
    heights[y * MW + x] = (hi + lo) / 2;
    ramps[y * MW + x] = code;
    // Keep the ramp and its two mouths clear of trees and clutter so the
    // entrance always reads and never blocks (landmarks stay).
    for (let k = -1; k <= 1; k++) {
      const tx = x + dx * k, ty = y + dy * k;
      for (let i = objects.length - 1; i >= 0; i--)
        if (objects[i].tx === tx && objects[i].ty === ty &&
            !['windmill', 'lighthouse', 'waterfall', 'hotspring'].includes(objects[i].kind))
          objects.splice(i, 1);
    }
  }

  // Final placement audit — no interpenetration anywhere on the island.
  // The painted river band is wider than its water tiles, so a tree on
  // the bank tile still spears its trunk/canopy into the water: big
  // trees and bamboo keep a full clear tile from water and bridges.
  // Nothing stands inside a prebuilt building's footprint either, and
  // two solid objects never share one tile (stacked sprites read as
  // clipping). Landmarks and small ground clutter are exempt.
  const BIG = ['tree', 'pine', 'sakura', 'apple', 'peach', 'pear', 'bamboo'];
  const FOOT = { farmhouse: [4, 3], station: [4, 3], house: [3, 3] };
  const seenTile = new Set();
  for (let i = objects.length - 1; i >= 0; i--) {
    const o = objects[i];
    if (['windmill', 'lighthouse', 'waterfall', 'hotspring', 'pier'].includes(o.kind)) continue;
    let bad = false;
    if (BIG.includes(o.kind)) {
      for (let dy = -1; dy <= 1 && !bad; dy++) for (let dx = -1; dx <= 1; dx++) {
        const t = at(o.tx + dx, o.ty + dy);
        if (t === T.WATER || t === T.BRIDGE) bad = true;
      }
    }
    for (const b of buildings) {
      const [bw, bh] = FOOT[b.type] || [3, 3];
      if (o.tx >= b.tx - 0 && o.tx < b.tx + bw && o.ty >= b.ty - 1 && o.ty < b.ty + bh) bad = true;
    }
    const key = o.tx + ',' + o.ty;
    if (!bad && BIG.concat(['rock', 'beehive', 'barrel', 'hay', 'lamp', 'scarecrow']).includes(o.kind)) {
      if (seenTile.has(key)) bad = true; else seenTile.add(key);
    }
    if (bad) objects.splice(i, 1);
  }

  return { tiles, heights, ramps, objects, buildings, animals, npcs, landmarks };
}

export function tileAt(world, px, py) {
  const x = Math.floor(px / TILE), y = Math.floor(py / TILE);
  if (x < 0 || y < 0 || x >= MW || y >= MH) return T.WATER;
  return world.tiles[y * MW + x];
}
export function walkable(world, px, py) { return tileAt(world, px, py) !== T.WATER; }

// Terrain height at a world position. Terraces are flat, so the height is
// the tile's level; only inside a ramp tile does it slope between the low
// and high mouths. That keeps feet planted on plateau tops and cliff feet
// alike, with a smooth climb exactly where the ramp is drawn.
export function heightAt(world, px, py) {
  if (!world.heights) return 0;
  const tx = Math.max(0, Math.min(MW - 1, Math.floor(px / TILE)));
  const ty = Math.max(0, Math.min(MH - 1, Math.floor(py / TILE)));
  const mid = world.heights[ty * MW + tx];
  const code = world.ramps ? world.ramps[ty * MW + tx] : 0;
  if (!code) return mid;
  const fx = px / TILE - tx, fy = py / TILE - ty;   // 0..1 inside the tile
  const t = code === 1 ? 1 - fy : code === 2 ? fy : code === 3 ? 1 - fx : fx;
  return mid - 0.5 + t;   // low mouth = mid-0.5, high mouth = mid+0.5
}
export function rampAt(world, tx, ty) {
  if (!world.ramps || tx < 0 || ty < 0 || tx >= MW || ty >= MH) return 0;
  return world.ramps[ty * MW + tx];
}
export function tileHeight(world, tx, ty) {
  if (!world.heights || tx < 0 || ty < 0 || tx >= MW || ty >= MH) return 0;
  return world.heights[ty * MW + tx];
}

// True when any neighbouring tile is water (fishing spots, shore checks).
export function nearWater(world, px, py) {
  return [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) =>
    tileAt(world, px + dx * TILE, py + dy * TILE) === T.WATER);
}

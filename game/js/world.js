// Petal Isle Farm — island generation: terrain, zones, trees, animals, NPCs.
// The island is one fixed hand-shaped map (seeded scatter) so the minimap,
// routes and landmarks always match the world the player walks.

export const TILE = 40;
export const MW = 72;          // map width in tiles
export const MH = 54;          // map height in tiles

// Tile kinds
export const T = { WATER: 0, SAND: 1, GRASS: 2, GRASS2: 3, SOIL: 4, SOIL_WET: 5,
                   ROAD: 6, STONE_ROAD: 7, BRIDGE: 8, SALT: 9, PLAZA: 10, FLOWER: 11 };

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

  // Farm fields (west), pasture, orchard, village plaza, station yard.
  rect(8, 26, 12, 8, T.SOIL);            // main fields
  rect(8, 36, 10, 5, T.SOIL);            // south fields
  rect(30, 30, 10, 6, T.PLAZA);          // village plaza
  rect(46, 34, 12, 5, T.PLAZA);          // station yard
  rect(12, 44, 8, 3, T.SALT);            // salt pans by the beach
  // Main routes: farm -> village -> station, village -> lighthouse, farm -> beach.
  roadH(18, 52, 33); roadV(12, 33, 35); roadV(33, 45, 20); roadH(20, 35, 45);
  roadV(33, 40, 52); roadH(35, 46, 14); roadV(8, 14, 35);
  for (let i = 0; i < 260; i++) { const x = 5 + Math.floor(rnd() * 62), y = 5 + Math.floor(rnd() * 44);
    if (at(x, y) === T.GRASS || at(x, y) === T.GRASS2) set(x, y, T.FLOWER); }

  const objects = [];   // trees, rocks, decorations: {kind,x,y,hp}
  const addObj = (kind, x, y) => objects.push({ kind, x: x * TILE + TILE / 2, y: y * TILE + TILE / 2, tx: x, ty: y, hp: 3, shake: 0 });
  const free = (x, y) => { const t = at(x, y); return t === T.GRASS || t === T.GRASS2 || t === T.FLOWER; };
  // Pine forest (north-west), orchard (north), scattered trees & rocks.
  // Density is deliberate: the reference island is lush and busy everywhere,
  // so trees, flower clumps and farm clutter fill most of the grass.
  for (let i = 0; i < 80; i++) { const x = 5 + Math.floor(rnd() * 18), y = 5 + Math.floor(rnd() * 16); if (free(x, y)) addObj('pine', x, y); }
  for (let i = 0; i < 30; i++) { const x = 23 + Math.floor(rnd() * 14), y = 7 + Math.floor(rnd() * 8); if (free(x, y)) addObj(pick(['apple', 'apple', 'sakura']), x, y); }
  for (let i = 0; i < 230; i++) { const x = 5 + Math.floor(rnd() * 62), y = 5 + Math.floor(rnd() * 44);
    if (free(x, y)) addObj(pick(['tree', 'tree', 'tree', 'sakura', 'apple', 'rock', 'bush', 'bush', 'mushroom']), x, y); }
  for (let i = 0; i < 9; i++) { const x = 38 + Math.floor(rnd() * 16), y = 17 + Math.floor(rnd() * 11); if (free(x, y)) addObj('beehive', x, y); }
  // Ground clutter: flower clumps, lavender, sunflowers, barrels, hay, crates,
  // lamps, stumps and signs — pure decoration, walk-through, no interaction.
  const clutter = ['flowers', 'flowers', 'flowers', 'flowers', 'lavender', 'sunflower', 'tuft', 'tuft', 'tuft',
    'barrel', 'hay', 'lamp', 'stump', 'pumpkins', 'trough', 'flowers'];
  for (let i = 0; i < 420; i++) { const x = 5 + Math.floor(rnd() * 62), y = 5 + Math.floor(rnd() * 44);
    if (free(x, y)) addObj(pick(clutter), x, y); }
  // Extra clutter hugging the farm, village and station so built-up areas
  // read as lived-in rather than empty lawns between buildings.
  for (let i = 0; i < 90; i++) { const x = 8 + Math.floor(rnd() * 20), y = 15 + Math.floor(rnd() * 27);
    if (free(x, y)) addObj(pick(clutter), x, y); }
  for (let i = 0; i < 70; i++) { const x = 28 + Math.floor(rnd() * 30), y = 22 + Math.floor(rnd() * 20);
    if (free(x, y)) addObj(pick(clutter), x, y); }
  // Bamboo + sakura grove around the hot spring, palms of colour by the beach.
  for (let i = 0; i < 16; i++) { const x = 42 + Math.floor(rnd() * 11), y = 9 + Math.floor(rnd() * 9);
    if (free(x, y)) addObj(pick(['bamboo', 'bamboo', 'sakura']), x, y); }
  for (let i = 0; i < 12; i++) { const x = 16 + Math.floor(rnd() * 16), y = 42 + Math.floor(rnd() * 6);
    if (free(x, y)) addObj(pick(['sakura', 'tree', 'sunflower']), x, y); }
  // Pasture fence line so the animals read as a farm, not a lawn.
  for (let x = 9; x <= 23; x++) { if (free(x, 19)) addObj('fence', x, 19); if (free(x, 25)) addObj('fence', x, 25); }
  // Landmark props.
  addObj('windmill', 35, 7); addObj('lighthouse', 63, 12); addObj('waterfall', 57, 4);
  addObj('hotspring', 46, 11); addObj('pier', 24, 48); addObj('well', 35, 31);
  // Village clock tower + market stalls + scarecrow: the reference scene's
  // storytelling props, placed on the plaza / field edge by hand.
  addObj('clocktower', 34, 28);
  addObj('stall', 32, 33); addObj('stall', 38, 33); addObj('stall', 35, 35);
  addObj('scarecrow', 19, 28); addObj('scarecrow', 8, 39);
  addObj('signpost', 21, 32); addObj('signpost', 34, 32); addObj('signpost', 50, 35);
  addObj('trough', 15, 23); addObj('trough', 27, 22);
  addObj('umbrella', 22, 46); addObj('umbrella', 27, 47);

  const buildings = [];  // placed/prebuilt: {type,x,y,w,h,queue,done,buildT,level}
  const addB = (type, x, y, prebuilt = true) => buildings.push({
    type, tx: x, ty: y, x: x * TILE, y: y * TILE, queue: [], done: [], level: 1,
    buildT: prebuilt ? 0 : 1, smoke: rnd() * 2,
  });
  addB('farmhouse', 22, 24); addB('coop', 24, 36); addB('barn', 14, 16);
  addB('warehouse', 44, 30); addB('station', 50, 36); addB('mill', 40, 24);
  // Village houses (decorative, NPCs live here).
  addB('house', 30, 27); addB('house', 37, 27); addB('house', 31, 37); addB('house', 38, 37);

  const animals = [];
  const addA = (kind, x, y, wild = false) => animals.push({
    kind, x: x * TILE, y: y * TILE, homeX: x * TILE, homeY: y * TILE,
    dir: rnd() * 6.28, t: rnd() * 4, state: 'idle', produceT: rrange(18, 40),
    ready: false, happy: 0, wild, tamed: !wild, hearts: 0,
  });
  for (let i = 0; i < 5; i++) addA('chicken', 25 + rnd() * 3, 38 + rnd() * 2);
  for (let i = 0; i < 3; i++) addA('cow', 16 + rnd() * 6, 20 + rnd() * 4);
  for (let i = 0; i < 4; i++) addA('sheep', 10 + rnd() * 6, 20 + rnd() * 4);
  for (let i = 0; i < 2; i++) addA('pig', 26 + rnd() * 3, 20 + rnd() * 3);
  addA('duck', 54, 14); addA('duck', 56, 16); addA('cat', 34, 32); addA('dog', 23, 27);
  addA('goat', 21, 22); addA('goat', 24, 21);          // goats give milk too
  addA('rabbit', 17, 32); addA('rabbit', 28, 30);      // ambient meadow friends
  addA('deer', 12, 13); addA('fox', 47, 21);
  addA('horse', 20, 18, true);            // the wild pony to tame

  const npcs = [
    { id: 'momo',   name: 'Mayor Momo', icon: '🦉', x: 35 * TILE, y: 32 * TILE, color: '#9a7ec8', line: 0 },
    { id: 'baker',  name: 'Baker Bea',  icon: '👩‍🍳', x: 38 * TILE, y: 35 * TILE, color: '#e57ba0', line: 0 },
    { id: 'fisher', name: 'Fisher Finn',icon: '🎣', x: 25 * TILE, y: 46 * TILE, color: '#5a9ec8', line: 0 },
    { id: 'kid',    name: 'Pip',        icon: '🧒', x: 18 * TILE, y: 30 * TILE, color: '#7ec86a', line: 0 },
  ];

  const landmarks = [
    { name: 'Petal Farm', x: 16, y: 30 }, { name: 'Village', x: 35, y: 33 },
    { name: 'Station', x: 52, y: 38 }, { name: 'Windmill Hill', x: 35, y: 7 },
    { name: 'Lighthouse', x: 63, y: 12 }, { name: 'Waterfall', x: 57, y: 5 },
    { name: 'Hot Spring', x: 46, y: 13 }, { name: 'Beach & Pier', x: 22, y: 47 },
    { name: 'Orchard', x: 30, y: 11 }, { name: 'Pine Forest', x: 13, y: 12 },
  ];

  return { tiles, objects, buildings, animals, npcs, landmarks };
}

export function tileAt(world, px, py) {
  const x = Math.floor(px / TILE), y = Math.floor(py / TILE);
  if (x < 0 || y < 0 || x >= MW || y >= MH) return T.WATER;
  return world.tiles[y * MW + x];
}
export function walkable(world, px, py) { return tileAt(world, px, py) !== T.WATER; }

// True when any neighbouring tile is water (fishing spots, shore checks).
export function nearWater(world, px, py) {
  return [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) =>
    tileAt(world, px + dx * TILE, py + dy * TILE) === T.WATER);
}

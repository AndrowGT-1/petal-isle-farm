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

  // Humble start (design: 经济起点 = 初始金币 + 基础农场): one small
  // tilled patch by the farmhouse. Everything bigger — more fields,
  // workshops, barn, warehouse — the player buys and builds themselves;
  // dashed land plots till into new fields later. Whole island walkable.
  rect(9, 27, 6, 4, T.SOIL);             // starter patch, 6x4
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
  // Orchard rows: fruit trees planted in a loose grid at one shared scale
  // (apple / peach / pear), so the grove reads tended, not scattered.
  for (let gy = 0; gy < 3; gy++) for (let gx = 0; gx < 4; gx++) {
    const x = 24 + gx * 4, y = 6 + gy * 4;
    if (free(x, y)) addObj(['apple', 'peach', 'pear', 'apple'][(gx + gy) % 4], x, y);
  }
  for (let i = 0; i < 6; i++) { const x = 23 + Math.floor(rnd() * 14), y = 7 + Math.floor(rnd() * 8); if (free(x, y)) addObj(pick(['sakura', 'sakura', 'apple']), x, y); }
  for (let i = 0; i < 230; i++) { const x = 5 + Math.floor(rnd() * 62), y = 5 + Math.floor(rnd() * 44);
    if (free(x, y)) addObj(pick(['tree', 'tree', 'sakura', 'rock', 'bush', 'bush', 'bush', 'mushroom', 'tuft']), x, y); }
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

  // Terrain height (in "storeys", ~13px visual lift each): rolling hills
  // under the pine forest, windmill and lighthouse, a raised orchard and
  // hot-spring terrace, waterfall cliffs, and a low beach. Farm, village,
  // station, fields and roads stay flat terraces so buildings sit level;
  // slopes between are walkable, steep steps act as cliffs.
  const heights = new Float32Array(MW * MH);
  const hill = (cx, cy, r, h) => {
    for (let y = 0; y < MH; y++) for (let x = 0; x < MW; x++) {
      const d = Math.hypot(x - cx, (y - cy) * 1.25) / r;
      if (d < 1) heights[y * MW + x] += h * (Math.cos(d * Math.PI) * 0.5 + 0.5);
    }
  };
  hill(13, 11, 13, 1.55);   // pine forest hill — broad and rolling
  hill(35, 7, 11, 1.7);     // windmill hill
  hill(63, 12, 10, 2.1);    // lighthouse headland
  hill(57, 4, 9, 2.0);      // waterfall cliffs
  hill(46, 13, 9, 0.95);    // hot spring terrace
  hill(29, 10, 11, 0.75);   // orchard slope
  hill(20, 20, 10, 0.45);   // gentle pasture rise
  hill(58, 26, 11, 0.65);   // east meadow rise
  hill(24, 40, 12, 0.35);   // soft southern swell toward the beach
  // Smooth the heightfield hard: neighbouring tiles differ by a whisper,
  // so slopes render as continuous grassy banks, never stair steps.
  for (let pass = 0; pass < 7; pass++) {
    const src = Float32Array.from(heights);
    for (let y = 0; y < MH; y++) for (let x = 0; x < MW; x++) {
      let sum = 0, n = 0;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const nx = x + dx, ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= MW || ny >= MH) continue;
        sum += src[ny * MW + nx]; n++;
      }
      heights[y * MW + x] = src[y * MW + x] * 0.45 + (sum / n) * 0.55;
    }
  }
  // Built-up terraces ease down to level with a soft rim (no hard shelf),
  // roads keep most of the slope they cross so they flow over the hills,
  // and the shore shelves gently into the sea.
  const terrace = (x, y, x0, x1, y0, y1) => {
    const dx = Math.max(x0 - x, 0, x - x1), dy = Math.max(y0 - y, 0, y - y1);
    const d = Math.hypot(dx, dy);
    return d >= 5 ? 1 : 0.08 + 0.92 * (d / 5) * (d / 5);
  };
  for (let y = 0; y < MH; y++) for (let x = 0; x < MW; x++) {
    const t = at(x, y), i = y * MW + x;
    if (t === T.WATER) heights[i] = -0.7;
    else if (t === T.SAND) heights[i] = Math.min(heights[i], -0.22);
    else if ([T.PLAZA, T.SOIL, T.SOIL_WET, T.SALT].includes(t)) heights[i] *= 0.25;
    else if ([T.ROAD, T.BRIDGE, T.STONE_ROAD].includes(t)) heights[i] *= 0.8;
    heights[i] *= Math.min(
      terrace(x, y, 7, 27, 22, 34),    // farm
      terrace(x, y, 28, 42, 25, 38),   // village
      terrace(x, y, 43, 60, 29, 41));  // station
  }

  return { tiles, heights, objects, buildings, animals, npcs, landmarks };
}

export function tileAt(world, px, py) {
  const x = Math.floor(px / TILE), y = Math.floor(py / TILE);
  if (x < 0 || y < 0 || x >= MW || y >= MH) return T.WATER;
  return world.tiles[y * MW + x];
}
export function walkable(world, px, py) { return tileAt(world, px, py) !== T.WATER; }

// Smooth terrain height at a world position (bilinear over tile heights).
export function heightAt(world, px, py) {
  if (!world.heights) return 0;
  const fx = Math.max(0, Math.min(MW - 1.001, px / TILE - 0.5));
  const fy = Math.max(0, Math.min(MH - 1.001, py / TILE - 0.5));
  const x0 = Math.floor(fx), y0 = Math.floor(fy);
  const tx = fx - x0, ty = fy - y0;
  const h = (x, y) => world.heights[Math.min(MH - 1, y) * MW + Math.min(MW - 1, x)];
  return (h(x0, y0) * (1 - tx) + h(x0 + 1, y0) * tx) * (1 - ty)
       + (h(x0, y0 + 1) * (1 - tx) + h(x0 + 1, y0 + 1) * tx) * ty;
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

// Petal Isle Farm — game state, input, systems and UI panels.
// Loop: farm / gather / raise animals -> workshops craft finished goods ->
// merchants buy at the station -> coins build more workshops, hire workers,
// tame and ride the pony, and finish the mayor's quest chain.

import { ITEMS, CROPS, RECIPES, BUILDINGS, QUESTS, NPC_LINES, MERCHANT_NAMES, ANIMAL_SHOP } from './data.js';
import { TILE, MW, MH, T, buildWorld, tileAt, walkable, heightAt, tileHeight, rampAt } from './world.js';
import { drawWorld, drawMinimap, drawInterior, INTERIOR, interiorKind,
         buildingStyle, SQUASH, invalidateGround } from './render.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const $ = id => document.getElementById(id);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const fmtTime = h => `${String(Math.floor(h)).padStart(2, '0')}:${String(Math.floor((h % 1) * 60)).padStart(2, '0')}`;

const G = {
  started: false, time: 0, day: 1, hour: 8, night: 0, dusk: 0, weather: 'sunny',
  world: buildWorld(), crops: new Map(), effects: [], floaters: [], workers: [], crew: [],
  busy: null,   // channelled interaction in progress {t,total,label,x,y,icon,onDone}
  player: { x: 16.5 * TILE, y: 28.5 * TILE, dir: 0, moving: false, riding: false, speed: 215 },
  cam: { x: 16.5 * TILE, y: 28.5 * TILE, zoom: 1.3 },
  // Humble start: enough coins/materials for the first coop after the
  // first sale, not enough to skip the building-up loop.
  coins: 260, inv: { wheat: 4, carrot: 3, wood: 12, stone: 6, egg: 2 },
  mode: 'walk', waypoint: null, questTarget: null, nearLabel: '', near: null,
  merchant: { present: false, kind: 'raw', name: '', x: 52 * TILE, y: 40 * TILE, stayT: 0, nextIn: 75, orders: [], visits: 0 },
  questIdx: 0, questProg: 0,
  stats: { harvest: 0, animal: 0, sold: 0, built: 0, crafted: 0, builtTypes: {} },
  buildGhost: null, buildSel: null, buildRot: false, demolish: false, demolishTile: null,
  panel: null, horse: null, keys: {}, mouse: { x: 0, y: 0 },
  seedSel: 'wheat', toastT: 0,
  combo: { n: 0, t: 0, best: 0 }, petals: [], petalT: 2, petalsGot: 0,
  // Buyable land plots. The island is fully walkable before buying (no
  // unlock gates); buying a plot tills it into farmable soil you can plant.
  plots: [
    { id: 'riverside', name: 'Riverside Plot', tx: 47, ty: 24, w: 7, h: 5, price: 300, owned: false },
    { id: 'orchard',   name: 'Orchard Slope',  tx: 45, ty: 19, w: 8, h: 5, price: 340, owned: false },
    { id: 'south',     name: 'South Field',    tx: 38, ty: 42, w: 9, h: 5, price: 380, owned: false },
    { id: 'east',      name: 'East Meadow',    tx: 59, ty: 20, w: 8, h: 6, price: 420, owned: false },
  ],
  pavedRoads: [],   // "tx,ty" of player-paved stone roads (for save/demolish)
  interior: null,   // {building, kind, px, py, moving, returnX, returnY}
  fenceDrag: null, fenceLine: null,   // drag-to-build fence run
  areaDrag: null, areaTiles: null,    // drag-a-rectangle build (road/lamp/flowerbed)
};
G.horse = G.world.animals.find(a => a.kind === 'horse');
// Your starting livestock (two hens, one sheep); the rest of the island's
// animals are wild or belong to the village until you buy your own.
for (const a of G.world.animals)
  if (a.kind === 'chicken' || a.kind === 'sheep') a.owned = true;
// A handful of starter crops in the little 6x4 patch — the first harvest
// is minutes away, but the field is mostly empty soil waiting for you.
[['wheat', 9, 27], ['wheat', 10, 27], ['carrot', 11, 27], ['strawberry', 12, 27],
 ['wheat', 9, 28], ['carrot', 10, 28], ['wheat', 11, 28], ['sugarcane', 13, 28],
].forEach(([kind, tx, ty], i) => {
  G.crops.set(tx + ',' + ty, { kind, tx, ty, growth: 0.3 + (i % 5) * 0.16, wet: i % 2 === 0 });
});

// ------------------------------------------------------------------ audio
let AC = null;
function beep(freq, dur = 0.12, type = 'sine', vol = 0.05, slide = 0) {
  try {
    AC = AC || new (window.AudioContext || window.webkitAudioContext)();
    const o = AC.createOscillator(), g = AC.createGain();
    o.type = type; o.frequency.value = freq;
    if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(40, freq + slide), AC.currentTime + dur);
    g.gain.setValueAtTime(vol, AC.currentTime);
    g.gain.exponentialRampToValueAtTime(0.0001, AC.currentTime + dur);
    o.connect(g).connect(AC.destination); o.start(); o.stop(AC.currentTime + dur);
  } catch (e) { /* audio is a garnish, never a blocker */ }
}
const sfx = {
  pop: () => beep(620, 0.09, 'sine', 0.05, 260),
  coin: () => { beep(990, 0.09, 'triangle', 0.06); setTimeout(() => beep(1320, 0.14, 'triangle', 0.06), 70); },
  splash: () => beep(320, 0.22, 'sine', 0.04, -180),
  ding: () => beep(1560, 0.25, 'sine', 0.05),
  thud: () => beep(140, 0.14, 'triangle', 0.07, -60),
  fanfare: () => [523, 659, 784, 1046].forEach((f, i) => setTimeout(() => beep(f, 0.22, 'triangle', 0.06), i * 110)),
  horn: () => { beep(392, 0.28, 'square', 0.035); setTimeout(() => beep(392, 0.34, 'square', 0.035), 330); },
};

// ------------------------------------------------------------------ helpers
function toast(msg, sec = 3.2) {
  const el = $('toast'); el.textContent = msg; el.classList.remove('hidden');
  G.toastT = sec;
}
function floater(x, y, text, color) { G.floaters.push({ x, y, text, color, t: 1.6 }); }
function burst(x, y, icon) { G.effects.push({ kind: 'burst', x, y, icon, t: 0.8, total: 0.8, seed: Math.random() * 6 }); }
function gain(item, n, x, y) {
  G.inv[item] = (G.inv[item] || 0) + n;
  if (x !== undefined) floater(x, y - 30, `+${n} ${ITEMS[item].icon} ${ITEMS[item].name}`, '#fff2b8');
  refreshHotbar();
}
function spend(item, n) { if ((G.inv[item] || 0) < n) return false; G.inv[item] -= n; refreshHotbar(); return true; }
// Petal Combo: chaining hands-on work (harvest/collect/fish/chop) within
// 6s builds a combo; every 5th link pays bonus coins. Workers don't count.
function comboHit(x, y) {
  const c = G.combo; c.n = c.t > 0 ? c.n + 1 : 1; c.t = 6; c.best = Math.max(c.best, c.n);
  if (c.n >= 2) floater(x, y - 58, `🌸 Combo ×${c.n}`, '#ffd1e8');
  if (c.n % 5 === 0) { const bonus = 5 + c.n; G.coins += bonus; sfx.coin();
    floater(G.player.x, G.player.y - 86, `+${bonus} 🪙 combo bonus!`, '#ffe27a'); refreshHotbar(); }
}
// Lucky Petals: glowing collectibles that drift onto walkable grass near
// the farm/village, rewarding a short detour while exploring.
function spawnPetal() {
  for (let i = 0; i < 40; i++) {
    const tx = 8 + Math.floor(Math.random() * 48), ty = 14 + Math.floor(Math.random() * 32);
    const x = tx * TILE + 20, y = ty * TILE + 20;
    if (!walkable(G.world, x, y) || solidAt(x, y, 8)) continue;
    G.petals.push({ x, y, t: 45, seed: Math.random() * 6.28 }); return;
  }
}
function updatePetals(dt) {
  const c = G.combo;
  if (c.t > 0 && (c.t -= dt) <= 0) c.n = 0;
  G.petalT -= dt;
  if (G.petalT <= 0) { G.petalT = 14; if (G.petals.length < 5) spawnPetal(); }
  G.petals = G.petals.filter(pt => {
    pt.t -= dt;
    if (dist(G.player, pt) < 34) {
      const coins = 6 + Math.floor(Math.random() * 9);
      G.coins += coins; G.petalsGot++; sfx.coin(); burst(pt.x, pt.y - 18, '🌸');
      floater(pt.x, pt.y - 44, `🌸 Lucky petal +${coins} 🪙`, '#ffd1e8');
      if (G.petalsGot === 1) toast('🌸 Lucky Petals appear around the island — walk over them for coins! Chain work for Combo bonuses.', 5);
      refreshHotbar(); return false;
    }
    return pt.t > 0;
  });
}
function invCount() { return Object.values(G.inv).reduce((a, b) => a + b, 0); }
function storageCap() { return 60 + G.world.buildings.filter(b => b.type === 'warehouse' && b.buildT <= 0).length * 80; }

function questCheck() {
  const q = QUESTS[G.questIdx]; if (!q) return;
  const built = t => !!(G.stats.builtTypes && G.stats.builtTypes[t])
    || G.world.buildings.some(b => b.owned && b.type === t && b.buildT <= 0);
  const done = { meet: G.stats.metMayor, harvest: G.stats.harvest >= 6,
    sell: G.stats.sold >= 1, coop: built('coop'), mill: built('mill'),
    craft: G.stats.crafted >= 3, hire: G.workers.length >= 1,
    expand: G.plots.some(p => p.owned),
    horse: G.stats.rodeHorse, rich: G.coins >= 1500 }[q.id];
  G.questProg = { harvest: G.stats.harvest, craft: G.stats.crafted,
    rich: G.coins }[q.id] ?? (done ? 1 : 0);
  if (done) {
    G.coins += q.reward; sfx.fanfare();
    burst(G.player.x, G.player.y - 30, '🎉');
    toast(`Quest complete! +${q.reward} 🪙 — ${QUESTS[G.questIdx + 1]?.text || 'You did it all!'}`);
    G.questIdx++; G.questProg = 0; updateQuestBox();
  }
}
function updateQuestBox() {
  const q = QUESTS[G.questIdx];
  if (!q) { $('questText').textContent = '🏆 Island legend! Keep farming, building and trading.';
    $('questProg').textContent = ''; G.questTarget = null; return; }
  $('questText').textContent = q.text;
  $('questProg').textContent = q.need ? `Progress ${Math.min(G.questProg, q.need)} / ${q.need} · reward ${q.reward} 🪙`
                                       : `Reward ${q.reward} 🪙`;
  const targets = { meet: G.world.npcs[0], sell: { x: 52 * TILE, y: 39 * TILE },
    horse: G.horse, coop: null, mill: null, craft: null, hire: null,
    expand: { x: 50.5 * TILE, y: 26.5 * TILE },
    harvest: { x: 11 * TILE, y: 28 * TILE }, rich: { x: 52 * TILE, y: 39 * TILE } };
  G.questTarget = targets[q.id] || null;
  if (G.questTarget && !G.waypoint) G.waypoint = { ...G.questTarget };
}

// ------------------------------------------------------------------ hotbar / HUD
const HOT = ['wheat', 'carrot', 'strawberry', 'milk', 'egg', 'wool', 'wood', 'stone'];
function refreshHotbar() {
  $('hotbar').innerHTML = HOT.map((k, i) =>
    `<div class="slot ${G.seedSel === k && CROPS[k] ? 'sel' : ''}" title="${ITEMS[k].name}">
       ${ITEMS[k].icon}<small>${G.inv[k] || 0}${CROPS[k] ? ' · ' + (i + 1) : ''}</small></div>`).join('')
    + `<div class="slot" title="Coins">🪙<small>${G.coins}</small></div>`;
  $('coins').textContent = `🪙 ${G.coins} · 🎒 ${invCount()}/${storageCap()}`;
}
function refreshHud() {
  const icon = G.hour < 5.5 || G.hour > 19.5 ? '🌙' : G.hour < 7.5 ? '🌅' : G.hour > 17.5 ? '🌇' : '☀️';
  $('clock').textContent = `${icon} Day ${G.day} · ${fmtTime(G.hour)}`;
  $('weather').textContent = G.weather === 'rain' ? '🌧️ Rain (crops watered)' : '🌤️ Sunny';
  const comboEl = $('combo');
  if (comboEl) { const show = G.combo.n >= 2 && G.combo.t > 0;
    comboEl.classList.toggle('hidden', !show);
    if (show) comboEl.textContent = `🌸 Combo ×${G.combo.n} · ${G.combo.t.toFixed(0)}s`; }
  $('mode').textContent = G.mode === 'walk' ? '🎮 Walk mode (Tab)' : '🖱️ Preview mode (Tab)';
  const m = G.merchant, alert = $('merchantAlert');
  if (m.present) { alert.classList.remove('hidden');
    alert.textContent = `${m.kind === 'special' ? '✨' : '🚚'} ${m.name} at the station — leaves in ${Math.ceil(m.stayT)}s!`; }
  else if (m.nextIn < 45) { alert.classList.remove('hidden');
    alert.textContent = `🚚 Merchant truck arriving in ${Math.ceil(m.nextIn)}s (about ${nextMerchantClock()})…`; }
  else alert.classList.add('hidden');
}

// ------------------------------------------------------------------ movement
// Collision: water, whole building footprints, tree trunks, fences,
// stalls, landmarks and every upright prop model are solid. The box is
// at the feet, so you can walk behind a house (and be hidden by it) but
// never into its footprint or through its walls. Movement resolves
// per-axis in small substeps, so you slide along walls and fences and
// a fast riding frame can never tunnel through a trunk or fence.
// If an entity somehow ends up inside a solid (building placed over
// them, old save, interior return), tryMove pushes them out toward the
// nearest free ground instead of leaving them stuck inside a model.
const SOLID_OBJECTS = {
  tree: 15, pine: 15, sakura: 15, apple: 15, peach: 15, pear: 15,
  bamboo: 15, bush: 12, sunflower: 10, mushroom: 10, lavender: 12,
  pumpkins: 13, umbrella: 11, crate: 13,
  windmill: 30, lighthouse: 28,
  clocktower: 26, well: 22, beehive: 18, barrel: 15, hay: 20, rock: 19,
  stump: 17, lamp: 10, scarecrow: 12, trough: 18, signpost: 10,
};
function solidAt(x, y, r = 12, fromX, fromY) {
  if (!walkable(G.world, x, y + 8)) return true;
  // A full storey step is a cliff face: blocked everywhere, roads at the
  // terrace foot included. Ramps slope gradually (heightAt inside a ramp
  // tile), so they pass this check step by step.
  if (fromX !== undefined) {
    const dh = Math.abs(heightAt(G.world, x, y) - heightAt(G.world, fromX, fromY));
    if (dh > 0.55) return true;
  }
  for (const b of G.world.buildings) {
    if (b.type === 'gate') continue;   // gates are walk-through
    if (b.type === 'fence' || b.type === 'lamp' || b.type === 'flowerbed') {
      if (b.type === 'fence' && x > b.x - r && x < b.x + TILE + r &&
          y > b.y + TILE * 0.35 - r && y < b.y + TILE + r) return true;
      continue;
    }
    const st = buildingStyle(b.type);
    const bw = (b.w || st.w) * TILE, bh = (b.h || st.h) * TILE;
    // Whole footprint is solid, not just the front strip: the old
    // 58px base band let you walk in from behind and stand inside
    // the house sprite, hidden between models.
    if (x > b.x + 2 - r && x < b.x + bw - 2 + r &&
        y > b.y + 6 - r && y < b.y + bh - 2 + r) return true;
  }
  for (const o of G.world.objects) {
    if (o.kind === 'fence') {
      if (x > o.x - TILE / 2 - r && x < o.x + TILE / 2 + r &&
          y > o.y - 4 - r && y < o.y + 14 + r) return true;
    } else if (o.kind === 'stall') {
      if (x > o.x - 48 - r && x < o.x + 48 + r && y > o.y - 8 - r && y < o.y + 18 + r) return true;
    } else if (SOLID_OBJECTS[o.kind]) {
      const rr2 = SOLID_OBJECTS[o.kind] + r * 0.7;
      if (Math.abs(x - o.x) < rr2 && Math.abs(y - (o.y + 6)) < rr2 * 0.72) return true;
    }
  }
  return false;
}
// Nearest non-solid point to (x, y), searched in widening rings.
// Used to rescue an entity that is already inside a solid: without
// this, every destination is also solid and it can never move again.
function nearestFree(x, y, r = 12) {
  for (let rad = 8; rad <= 280; rad += 8)
    for (let i = 0; i < 24; i++) {
      const a = i / 24 * Math.PI * 2;
      const px = x + Math.cos(a) * rad, py = y + Math.sin(a) * rad;
      if (!solidAt(px, py, r)) return { x: px, y: py };
    }
  return null;
}
// People and big animals are models too: the player cannot walk
// through an NPC, worker or cow. A move that increases the distance
// to whoever is already overlapping is always allowed, so nobody
// can pin the player in place.
function entityBlocked(x, y, fromX, fromY) {
  const bodies = [];
  for (const n of G.world.npcs) bodies.push([n.x, n.y, 20]);
  for (const w of G.workers) bodies.push([w.x, w.y, 20]);
  for (const a of G.world.animals) {
    if (G.player.riding && a === G.horse) continue;
    bodies.push([a.x, a.y, ['cow', 'horse', 'pig', 'sheep', 'goat'].includes(a.kind) ? 23 : 12]);
  }
  for (const [bx, by, br] of bodies) {
    const dNew = Math.hypot(x - bx, y - by);
    if (dNew < br && dNew < Math.hypot(fromX - bx, fromY - by) - 0.01) return true;
  }
  return false;
}
function tryMove(ent, dx, dy, r = 12) {
  // Already inside a solid: squeeze out toward free ground, a few
  // pixels per call, ignoring the solid we are escaping from.
  if (solidAt(ent.x, ent.y, r)) {
    const free = nearestFree(ent.x, ent.y, r);
    if (free) {
      const d = Math.hypot(free.x - ent.x, free.y - ent.y) || 1;
      const step = Math.min(d, Math.max(Math.hypot(dx, dy), 2.4));
      ent.x += (free.x - ent.x) / d * step;
      ent.y += (free.y - ent.y) / d * step;
    }
    return;
  }
  // Substep so one fast frame (riding + shift + road, dt clamped to
  // 0.05s ≈ 40px) cannot jump clean over a trunk, fence or wall.
  const steps = Math.max(1, Math.ceil(Math.max(Math.abs(dx), Math.abs(dy)) / 4));
  const sx = dx / steps, sy = dy / steps;
  const isPlayer = ent === G.player;
  for (let i = 0; i < steps; i++) {
    const nx = ent.x + sx, ny = ent.y + sy;
    if (!solidAt(nx, ent.y, r, ent.x, ent.y) &&
        !(isPlayer && entityBlocked(nx, ent.y, ent.x, ent.y))) ent.x = nx;
    if (!solidAt(ent.x, ny, r, ent.x, ent.y) &&
        !(isPlayer && entityBlocked(ent.x, ny, ent.x, ent.y))) ent.y = ny;
  }
}
// Tile BFS for click-to-move: routes around water, buildings, fences and
// cliffs instead of grinding straight through them.
function findPath(sx, sy, tx, ty) {
  const start = [Math.floor(sx / TILE), Math.floor(sy / TILE)];
  const goal = [Math.floor(tx / TILE), Math.floor(ty / TILE)];
  const key = (x, y) => y * MW + x;
  const pass = (x, y) => {
    if (x < 1 || y < 1 || x >= MW - 1 || y >= MH - 1) return false;
    const px = x * TILE + TILE / 2, py = y * TILE + TILE / 2;
    if (solidAt(px, py, 9)) return false;
    return true;
  };
  let goalNudged = false;
  if (!pass(goal[0], goal[1])) {
    // nudge the goal to the nearest passable neighbour ring
    let found = null;
    for (let rad = 1; rad <= 4 && !found; rad++)
      for (let dy = -rad; dy <= rad && !found; dy++)
        for (let dx = -rad; dx <= rad; dx++)
          if (pass(goal[0] + dx, goal[1] + dy)) { found = [goal[0] + dx, goal[1] + dy]; break; }
    if (!found) return null;
    goal[0] = found[0]; goal[1] = found[1]; goalNudged = true;
  }
  const prev = new Map([[key(start[0], start[1]), null]]);
  const queue = [start];
  while (queue.length) {
    const [x, y] = queue.shift();
    if (x === goal[0] && y === goal[1]) break;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]]) {
      const nx = x + dx, ny = y + dy;
      if (prev.has(key(nx, ny)) || !pass(nx, ny)) continue;
      if (dx && dy && (!pass(x + dx, y) || !pass(x, y + dy))) continue;
      if (Math.abs(tileHeight(G.world, nx, ny) - tileHeight(G.world, x, y)) > 0.55) continue;
      prev.set(key(nx, ny), [x, y]);
      queue.push([nx, ny]);
    }
  }
  if (!prev.has(key(goal[0], goal[1]))) return null;
  const path = [];
  let cur = goal;
  while (cur) { path.push({ x: cur[0] * TILE + TILE / 2, y: cur[1] * TILE + TILE / 2 }); cur = prev.get(key(cur[0], cur[1])); }
  path.reverse();
  // line-of-sight smoothing so the route does not zig-zag tile to tile
  const smooth = [];
  let anchor = { x: sx, y: sy };
  for (let i = 1; i < path.length; i++) {
    const p = path[i];
    let clear = true;
    const steps = Math.ceil(Math.hypot(p.x - anchor.x, p.y - anchor.y) / 14);
    let prevX = anchor.x, prevY = anchor.y;
    for (let s = 1; s < steps; s++) {
      const ix = anchor.x + (p.x - anchor.x) * s / steps;
      const iy = anchor.y + (p.y - anchor.y) * s / steps;
      // a shortcut must not cut across a cliff corner either
      if (solidAt(ix, iy, 10, prevX, prevY)) { clear = false; break; }
      prevX = ix; prevY = iy;
    }
    if (!clear) { smooth.push(path[i - 1]); anchor = path[i - 1]; }
  }
  // A clicked point inside a building/tree must not become the final
  // waypoint, or the player grinds into the wall and never arrives.
  smooth.push(goalNudged || solidAt(tx, ty, 10)
    ? { x: goal[0] * TILE + TILE / 2, y: goal[1] * TILE + TILE / 2 }
    : { x: tx, y: ty });
  return smooth;
}
function updatePlayer(dt) {
  const p = G.player; let mx = 0, my = 0;
  if (G.interior) { updateInterior(dt); return; }
  if (G.busy) { p.moving = false;   // working: feet planted till done
    G.cam.x += (p.x - G.cam.x) * Math.min(1, dt * 5);
    G.cam.y += (p.y - G.cam.y) * Math.min(1, dt * 5);
    return;
  }
  if (G.mode === 'walk' && !G.panel) {
    if (G.keys.a || G.keys.arrowleft) mx -= 1;
    if (G.keys.d || G.keys.arrowright) mx += 1;
    if (G.keys.w || G.keys.arrowup) my -= 1;
    if (G.keys.s || G.keys.arrowdown) my += 1;
    if (mx || my) G.clickTarget = null;
  }
  if (!mx && !my && G.clickTarget) {
    // follow the BFS route waypoint by waypoint (built on click)
    const wp = G.clickTarget.path && G.clickTarget.path[0];
    const target = wp || G.clickTarget;
    const d = dist(p, target);
    if (d < 16 && wp) G.clickTarget.path.shift();
    // 24, not 14: body collision stops you ~20px from a person/animal
    // you clicked on, and arrival (talk/collect) must still trigger.
    else if (d < 24 && !wp) { const cb = G.clickTarget.onArrive; G.clickTarget = null; if (cb) cb(); }
    else if (d >= 1) { mx = (target.x - p.x) / d; my = (target.y - p.y) / d; }
  }
  p.moving = !!(mx || my);
  if (p.moving) {
    const len = Math.hypot(mx, my) || 1;
    const onRoad = [T.ROAD, T.STONE_ROAD, T.BRIDGE, T.PLAZA].includes(tileAt(G.world, p.x, p.y));
    // slopes: climbing is slower, descending a little faster
    const dh = heightAt(G.world, p.x + mx / len * 30, p.y + my / len * 30)
             - heightAt(G.world, p.x, p.y);
    const slope = Math.max(0.68, Math.min(1.15, 1 - dh * 0.38));
    let speed = p.speed * (G.keys.shift ? 1.55 : 1) * (p.riding ? 1.9 : 1) * (onRoad ? 1.25 : 1) * slope;
    tryMove(p, mx / len * speed * dt, my / len * speed * dt);
    p.dir = Math.atan2(my, mx);
    if (p.riding && G.horse) { G.horse.x = p.x; G.horse.y = p.y; G.horse.dir = p.dir; }
    if (G.waypoint && dist(p, G.waypoint) < 46) { G.waypoint = null; sfx.pop(); }
  }
  // camera follows with a touch of look-ahead in the move direction,
  // so you see where you are heading instead of what you just left.
  const la = p.moving ? 46 : 0, lx = Math.cos(p.dir) * la, ly = Math.sin(p.dir) * la * 0.7;
  G.cam.x += (p.x + lx - G.cam.x) * Math.min(1, dt * 4.2);
  G.cam.y += (p.y + ly - G.cam.y) * Math.min(1, dt * 4.2);
}

// ------------------------------------------------------------------ world systems
function updateTime(dt) {
  G.hour += dt / 30;                       // one game hour = 30 real seconds
  if (G.hour >= 24) { G.hour -= 24; G.day++;
    G.workers.forEach(() => { G.coins = Math.max(0, G.coins - 12); });
    if (G.workers.length) toast(`🌅 Day ${G.day}! Worker wages paid (−${G.workers.length * 12} 🪙)`);
    G.weather = Math.random() < 0.3 ? 'rain' : 'sunny';
    saveGame();
  }
  const h = G.hour;
  G.night = h < 5 ? 1 : h < 7 ? 1 - (h - 5) / 2 : h > 20 ? 1 : h > 18.5 ? (h - 18.5) / 1.5 : 0;
  G.dusk = (h > 17 && h < 19.5) || (h > 5.5 && h < 7.5) ? 0.8 : 0;
  if (G.weather === 'rain') for (const c of G.crops.values()) c.wet = true;
}
function updateCrops(dt) {
  for (const c of G.crops.values()) {
    if (c.growth < 1 && c.wet) c.growth = Math.min(1, c.growth + dt / CROPS[c.kind].growSec);
    if (Math.random() < dt * 0.004) c.wet = false;   // soil slowly dries
  }
}
function updateAnimals(dt) {
  for (const a of G.world.animals) {
    if (G.player.riding && a === G.horse) continue;
    a.t -= dt; a.hearts = Math.max(0, a.hearts - dt * 0.5);
    if (a.t <= 0) { a.t = 1.6 + Math.random() * 3.4;
      a.state = ['idle', 'walk', 'graze', 'walk'][Math.floor(Math.random() * 4)];
      a.dir = Math.random() * 6.28; }
    if (a.state === 'walk') {
      const sp = a.kind === 'horse' && a.wild && !a.tamed ? 52 : 30;
      const nx = a.x + Math.cos(a.dir) * sp * dt, ny = a.y + Math.sin(a.dir) * sp * dt;
      const r = a.kind === 'horse' || a.kind === 'cow' ? 15 : 10;
      if (solidAt(a.x, a.y, r)) {
        // Spawned/built over: squeeze out instead of turning forever.
        const free = nearestFree(a.x, a.y, r);
        if (free) { const d = Math.hypot(free.x - a.x, free.y - a.y) || 1;
          a.x += (free.x - a.x) / d * Math.min(d, sp * dt);
          a.y += (free.y - a.y) / d * Math.min(d, sp * dt); }
      } else if (!solidAt(nx, ny, r, a.x, a.y) &&
          Math.hypot(nx - G.player.x, ny - G.player.y) > 20 &&
          Math.hypot(nx - a.homeX, ny - a.homeY) < TILE * 7) { a.x = nx; a.y = ny; }
      else a.dir += 2.4;   // bumped into a fence/tree/wall/player: turn away
    }
    // produce eggs / milk / wool / honey over time
    const produces = { chicken: 'egg', duck: 'egg', cow: 'milk', sheep: 'wool', goat: 'milk' }[a.kind];
    if (produces && !a.ready) {
      const boosted = G.world.buildings.some(b => b.buildT <= 0 &&
        ((b.type === 'coop' && (a.kind === 'chicken' || a.kind === 'duck')) ||
         (b.type === 'barn' && (a.kind === 'cow' || a.kind === 'sheep'))));
      a.produceT -= dt * (boosted ? 1.7 : 1);
      if (a.produceT <= 0) { a.ready = true; a.produceT = 42 + Math.random() * 30; }
    }
  }
}
function updateBuildings(dt) {
  for (const b of G.world.buildings) {
    if (b.buildT > 0) {
      const total = BUILDINGS[b.type]?.buildSec || 10;
      b.buildT -= dt / total;
      if (Math.random() < dt * 2.2) burst(b.x + TILE * 1.5, b.y + TILE, '✨');
      if (b.buildT <= 0) { b.buildT = 0; sfx.fanfare();
        G.crew = G.crew.filter(c => c.site !== b);   // crew packs up and leaves
        G.effects.push({ kind: 'ring', x: b.x + TILE * 1.5, y: b.y + TILE * 2, t: 0.9, total: 0.9 });
        burst(b.x + TILE * 1.5, b.y, '🎊');
        toast(`🎉 ${buildingStyle(b.type).name} finished! ${RECIPES[b.type] ? 'Click it to start crafting.' : 'It is yours now.'}`);
        G.stats.built++;
        G.stats.builtTypes = G.stats.builtTypes || {};
        G.stats.builtTypes[b.type] = true;
        questCheck(); saveGame(); }
      continue;
    }
    if (b.queue.length) {
      const job = b.queue[0];
      job.t -= dt * (1 + (b.level - 1) * 0.5);
      if (job.t <= 0) {
        b.queue.shift(); b.done.push(job.out);
        sfx.ding(); burst(b.x + TILE * 1.5, b.y, ITEMS[job.out].icon);
        toast(`${ITEMS[job.out].icon} ${ITEMS[job.out].name} ready at the ${buildingStyle(b.type).name} — click to collect!`);
        if (G.panel === b) openWorkshop(b);
      }
    }
  }
}
// In-game clock time the next merchant truck is due (1 game hour = 30s).
function nextMerchantClock() {
  return fmtTime((G.hour + G.merchant.nextIn / 30) % 24);
}
const SPECIAL_MERCHANTS = ['Princess Plum', 'The Gilded Fox', 'Madame Aurora', 'Baron Bramble'];
function updateMerchant(dt) {
  const m = G.merchant;
  if (m.present) {
    m.stayT -= dt;
    if (m.stayT <= 0) { m.present = false; m.nextIn = 110 + Math.random() * 70;
      toast(`🚚 ${m.name} drove off. Next truck about ${nextMerchantClock()} (in ${Math.round(m.nextIn)}s).`);
      if (G.panel === 'merchant') closePanel(); }
    return;
  }
  m.nextIn -= dt;
  if (m.nextIn <= 0) {
    m.present = true; m.stayT = 95; m.visits++;
    // Every fourth truck (or a lucky roll) is a special merchant with rare,
    // high-price orders for finished goods and delicacies.
    const special = m.visits % 4 === 0 || Math.random() < 0.12;
    m.kind = special ? 'special' : Math.random() < 0.5 ? 'raw' : 'finished';
    m.name = special ? SPECIAL_MERCHANTS[Math.floor(Math.random() * SPECIAL_MERCHANTS.length)]
                     : MERCHANT_NAMES[m.kind][Math.floor(Math.random() * 4)];
    // each visit wants different goods at different prices
    const pool = Object.keys(ITEMS).filter(k => m.kind === 'special'
      ? ITEMS[k].kind === 'finished' || k === 'honey' || k === 'strawberry'
      : m.kind === 'finished' ? ITEMS[k].kind === 'finished' : ITEMS[k].kind !== 'finished');
    m.orders = pool.sort(() => Math.random() - 0.5).slice(0, special ? 4 : 5).map(k => ({
      item: k, want: special ? 2 + Math.floor(Math.random() * 3) : 2 + Math.floor(Math.random() * 6),
      price: Math.round(ITEMS[k].price * (special ? 2.2 : m.kind === 'finished' ? 1.25 : 1.05)
        * (0.9 + Math.random() * 0.35)),
    }));
    sfx.horn();
    toast(special ? `✨ SPECIAL merchant ${m.name} is at the station — rare orders, double prices!`
      : `🚚 ${m.name} (${m.kind === 'finished' ? 'finished-goods' : 'raw-goods'} merchant) is at the station!`, 5);
    if (!G.waypoint) G.waypoint = { x: m.x - 60, y: m.y };
  }
}
const WORKER_ROLES = {
  harvest: { icon: '🌾', label: 'Harvest' },
  water:   { icon: '💧', label: 'Watering' },
  collect: { icon: '🧺', label: 'Collecting' },
};
function updateWorkers(dt) {
  for (const w of G.workers) {
    w.t -= dt;
    if (!w.target || w.t <= 0) {
      w.t = 2.5;
      // The worker's assigned role decides their job; no role = do anything.
      const ready = [...G.crops.values()].find(c => c.growth >= 1);
      const dry = [...G.crops.values()].find(c => !c.wet && c.growth < 1);
      const animal = G.world.animals.find(a => a.ready);
      const jobs = {
        harvest: ready && { x: ready.tx * TILE + 20, y: ready.ty * TILE + 20, act: () => harvestCrop(ready, true) },
        water: dry && { x: dry.tx * TILE + 20, y: dry.ty * TILE + 20, act: () => { dry.wet = true; splash(dry); } },
        collect: animal && { x: animal.x, y: animal.y, act: () => collectAnimal(animal, true) },
      };
      w.target = jobs[w.role] || jobs.harvest || jobs.water || jobs.collect
        || { x: 20 * TILE + Math.random() * 160, y: 29 * TILE + Math.random() * 120, act: null };
      w.path = null;
    }
    const d = dist(w, w.target);
    w.moving = d > 26;
    if (w.moving) {
      if (!w.path || !w.path.length) w.path = findPath(w.x, w.y, w.target.x, w.target.y);
      const wp = (w.path && w.path[0]) || w.target;
      const wd = dist(w, wp) || 1;
      if (wd < 16 && w.path && w.path.length) w.path.shift();
      tryMove(w, (wp.x - w.x) / wd * 150 * dt, (wp.y - w.y) / wd * 150 * dt);
    }
    else if (w.target.act) { w.target.act(); w.target = null; w.t = 0.4; }
  }
}
// Player work-action for the skeletal rig (hoe swing, watering, fishing…).
function setAction(kind, sec = 0.9) {
  G.player.action = kind; G.player.actionT = sec; G.player.actionStart = G.time;
}
// Channelled interaction: pressing E starts a process, not an instant
// payout. The farmer faces the target and works for `sec` seconds —
// rig action looping, progress ring + label over the target, particles
// flying, movement locked — and only then does the reward land.
function startChannel(sec, action, label, x, y, icon, onDone) {
  if (G.busy) return;
  G.clickTarget = null;
  G.player.dir = Math.atan2(y - G.player.y, x - G.player.x);
  setAction(action, sec + 0.2);
  G.busy = { t: 0, total: sec, label, x, y, icon, onDone, tick: 0 };
  G.effects.push({ kind: 'ring', x, y: y + 10, t: 0.7, total: 0.7 });
}
function updateBusy(dt) {
  const b = G.busy; if (!b) return;
  b.t += dt; b.tick -= dt;
  if (b.tick <= 0) {           // work particles + soft effort sounds
    b.tick = 0.22;
    burst(b.x + (Math.random() - 0.5) * 30, b.y - 14 - Math.random() * 22, b.icon);
    if (Math.random() < 0.5) sfx.pop();
  }
  if (b.t >= b.total) {
    G.busy = null;
    G.effects.push({ kind: 'ring', x: b.x, y: b.y + 10, t: 0.8, total: 0.8 });
    b.onDone();
  }
}
function splash(c) {
  G.effects.push({ kind: 'splash', x: c.tx * TILE + 20, y: c.ty * TILE + 16, t: 0.55, total: 0.55 });
}
function harvestCrop(c, byWorker) {
  const golden = !byWorker && Math.random() < 0.08;
  const n = CROPS[c.kind].yield + (Math.random() < 0.3 ? 1 : 0) + (golden ? 2 : 0);
  if (golden) { burst(c.tx * TILE + 20, c.ty * TILE - 6, '✨');
    floater(c.tx * TILE + 20, c.ty * TILE - 44, '✨ Golden harvest +2!', '#ffe27a'); sfx.ding(); }
  if (!byWorker) comboHit(c.tx * TILE + 20, c.ty * TILE);
  gain(c.kind, n, c.tx * TILE + 20, c.ty * TILE);
  burst(c.tx * TILE + 20, c.ty * TILE + 10, ITEMS[c.kind].icon);
  G.crops.delete(c.tx + ',' + c.ty);
  G.stats.harvest++; if (!byWorker) sfx.pop();
  questCheck();
}
function collectAnimal(a, byWorker) {
  const item = { chicken: 'egg', duck: 'egg', cow: 'milk', sheep: 'wool', goat: 'milk' }[a.kind];
  if (!item || !a.ready) return;
  a.ready = false; a.hearts = 1;
  gain(item, a.kind === 'cow' ? 2 : 1, a.x, a.y);
  burst(a.x, a.y - 24, '💗');
  G.stats.animal++; if (!byWorker) { sfx.pop(); comboHit(a.x, a.y); }
  // Happy pairs sometimes raise a baby — herds grow without only buying.
  const herd = G.world.animals.filter(x => x.kind === a.kind && x.owned);
  if (a.owned && herd.length >= 2 && herd.length < 8 && Math.random() < 0.10) {
    const baby = spawnAnimal(a.kind, a.x + 30, a.y + 16, true);
    baby.produceT = 90;
    burst(baby.x, baby.y - 26, '🐣');
    toast(`💗 A baby ${a.kind} joined the farm!`);
    saveGame();
  }
  questCheck();
}
// New livestock arrives by the farmhouse pasture and settles there.
function spawnAnimal(kind, x, y, owned) {
  const a = { kind, x, y, homeX: x, homeY: y, dir: Math.random() * 6.28,
    t: Math.random() * 4, state: 'idle', produceT: 25 + Math.random() * 25,
    ready: false, happy: 0, wild: false, tamed: true, hearts: 1, owned: !!owned };
  G.world.animals.push(a);
  return a;
}
function buyAnimal(entry) {
  if (G.coins < entry.price) { toast(`Need ${entry.price} 🪙 for a ${entry.name} — sell goods at the station!`); return; }
  G.coins -= entry.price;
  const spot = { chicken: [17, 29], duck: [17, 30], sheep: [14, 22], goat: [16, 22],
    pig: [19, 22], cow: [15, 21], cat: [18, 27], dog: [18, 28] }[entry.kind] || [17, 28];
  const a = spawnAnimal(entry.kind,
    spot[0] * TILE + Math.random() * 60, spot[1] * TILE + Math.random() * 40, true);
  burst(a.x, a.y - 30, entry.icon); sfx.fanfare();
  toast(`${entry.icon} Your new ${entry.name} settled in by the farm! It gives ${entry.gives}.`);
  refreshHotbar(); saveGame(); openBackpack();
}

// ------------------------------------------------------------------ interiors
// Every building opens: E at the door steps inside a painted room; the
// machine crafts, the bed sleeps & saves, shelves show stock, and the door
// mat leads back out to exactly where you stood.
function enterBuilding(b) {
  if (G.player.riding) dismount();
  G.interior = { building: b, kind: interiorKind(b.type),
    px: INTERIOR.door.x, py: INTERIOR.door.y - 56, moving: false,
    returnX: G.player.x, returnY: G.player.y };
  G.clickTarget = null; closePanel(); toggleBuild(false);
  sfx.pop();
  toast(`🚪 Inside the ${buildingStyle(b.type).name} — WASD to walk, E at the glowing spots, door mat to leave.`, 4.5);
}
function exitBuilding() {
  const room = G.interior; if (!room) return;
  G.player.x = room.returnX; G.player.y = room.returnY;
  G.cam.x = room.returnX; G.cam.y = room.returnY;
  G.interior = null; closePanel(); sfx.pop();
}
function interiorSolid(x, y) {
  const f = INTERIOR.floor;
  if (x < f.x || x > f.x + f.w || y < f.y || y > f.y + f.h) return true;
  return INTERIOR[G.interior.kind].solid.some(([sx, sy, sw, sh]) =>
    x > sx && x < sx + sw && y > sy && y < sy + sh);
}
function updateInterior(dt) {
  const room = G.interior; let mx = 0, my = 0;
  if (!G.panel) {
    if (G.keys.a || G.keys.arrowleft) mx -= 1;
    if (G.keys.d || G.keys.arrowright) mx += 1;
    if (G.keys.w || G.keys.arrowup) my -= 1;
    if (G.keys.s || G.keys.arrowdown) my += 1;
  }
  room.moving = !!(mx || my);
  if (room.moving) {
    const len = Math.hypot(mx, my) || 1;
    const speed = 265 * (G.keys.shift ? 1.5 : 1);
    const nx = room.px + mx / len * speed * dt;
    const ny = room.py + my / len * speed * dt;
    // If already inside a furniture rect, always allow walking out.
    const trapped = interiorSolid(room.px, room.py);
    if (trapped || !interiorSolid(nx, room.py)) room.px = nx;
    if (trapped || !interiorSolid(room.px, ny)) room.py = ny;
    G.player.dir = Math.atan2(my, mx);
    // stepping onto the door mat leaves the building
    if (Math.abs(room.px - INTERIOR.door.x) < 56 && room.py > INTERIOR.door.y - 16)
      exitBuilding();
  }
}
function interiorInteract() {
  const room = G.interior; if (!room) return false;
  if (Math.hypot(room.px - INTERIOR.door.x, room.py - INTERIOR.door.y) < 110) {
    exitBuilding(); return true;
  }
  const spot = INTERIOR[room.kind].spots
    .find(s => Math.hypot(room.px - s.x, room.py - s.y) < 130);
  if (!spot) return false;
  const b = room.building;
  if (spot.id === 'machine') {
    if (RECIPES[b.type]) openWorkshop(b);
    else if (b.type === 'warehouse' || b.type === 'barn' || b.type === 'coop') openBackpack();
    else if (b.type === 'station') openStation();
    else toast(`${buildingStyle(b.type).icon} ${buildingStyle(b.type).desc || 'Cosy in here.'}`);
  } else if (spot.id === 'shelves') openBackpack();
  else if (spot.id === 'bed') {
    saveGame(); sfx.ding();
    if (G.hour > 18 || G.hour < 6) {
      G.day++; G.hour = 7; G.weather = Math.random() < 0.3 ? 'rain' : 'sunny';
      toast(`🌅 Slept till morning — Day ${G.day}. Saved. Sweet dreams, farmer.`, 4.5);
    } else toast('💾 Saved. A little rest, then back to the fields.', 3.5);
    burst(room.px, room.py - 60, '💤');
  } else if (spot.id === 'table') {
    G.coins += 5; refreshHotbar(); sfx.coin();
    toast('🍰 Cake and tea. +5 🪙 of good luck!'); burst(room.px, room.py - 60, '🍰');
  } else if (spot.id === 'fire') {
    burst(room.px, room.py - 60, '🔥'); sfx.splash();
    toast('🔥 Warm toes, happy farmer.');
  }
  return true;
}

// ------------------------------------------------------------------ interaction
function findNear() {
  const p = G.player;
  // merchant first: selling is the point
  if (G.merchant.present && dist(p, G.merchant) < 150)
    return { label: `E — Trade with ${G.merchant.name}`, act: openMerchant };
  for (const b of G.world.buildings) {
    const st = buildingStyle(b.type);
    const cx = b.x + (b.w || st.w) * TILE / 2, cy = b.y + (b.h || st.h) * TILE;
    if (Math.hypot(p.x - cx, p.y - cy) < 92) {
      if (b.buildT > 0) return { label: `🔨 ${st.name} under construction…`, act: () => toast('The construction crew is on it!') };
      if (b.type === 'fence' || b.type === 'gate' || b.type === 'lamp' || b.type === 'flowerbed') continue;
      // Every house opens — step inside; crafting/sleeping/stock live there.
      return { label: `E — 🚪 Enter the ${st.name}`, act: () => enterBuilding(b) };
    }
  }
  for (const n of G.world.npcs) if (dist(p, n) < 76)
    return { label: `E — Talk to ${n.name}`, act: () => talkTo(n) };
  const h = G.horse;
  if (h && dist(p, h) < 84) {
    if (G.player.riding) return { label: 'E — Hop off the pony', act: dismount };
    if (!h.tamed) return { label: `E — Offer a carrot 🥕 (${G.inv.carrot || 0} held, ${h.hearts > 0 ? 'warming up…' : 'wild pony'})`, act: feedHorse };
    return { label: 'E — Ride your pony 🐴', act: mount };
  }
  for (const a of G.world.animals) if (a.ready && dist(p, a) < 72)
    return { label: `E — Collect from the ${a.kind}`, act: () =>
      startChannel(1.1, 'work', `Collecting…`, a.x, a.y - 16, '💗', () => collectAnimal(a)) };
  const tx = Math.floor(p.x / TILE), ty = Math.floor(p.y / TILE);
  for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
    const c = G.crops.get((tx + dx) + ',' + (ty + dy));
    if (c) {
      if (c.growth >= 1) return { label: `E — Harvest ${ITEMS[c.kind].name}`,
        act: () => startChannel(1.2, 'work', `Harvesting ${ITEMS[c.kind].name}…`,
          c.tx * TILE + 20, c.ty * TILE + 8, ITEMS[c.kind].icon, () => harvestCrop(c)) };
      if (!c.wet) return { label: `E — Water the ${ITEMS[c.kind].name} 💧`,
        act: () => startChannel(1.3, 'water', `Watering ${ITEMS[c.kind].name}…`,
          c.tx * TILE + 20, c.ty * TILE + 8, '💧',
          () => { c.wet = true; splash(c); sfx.splash();
            floater(c.tx * TILE + 20, c.ty * TILE - 18, '💧 Soil moist', '#bfe8ff'); }) };
    }
  }
  // standing on an unbought land plot: offer to buy and till it
  const plot = G.plots.find(pl => !pl.owned &&
    tx >= pl.tx && tx < pl.tx + pl.w && ty >= pl.ty && ty < pl.ty + pl.h);
  if (plot) return { label: `E — Buy ${plot.name} for ${plot.price} 🪙 (tills ${plot.w * plot.h} farm tiles)`,
    act: () => buyPlot(plot) };
  const tile = tileAt(G.world, p.x, p.y);
  if (tile === T.SOIL || tile === T.SOIL_WET)
    return { label: `E — Plant ${ITEMS[G.seedSel].name} (seed ${CROPS[G.seedSel].seedCost} 🪙, keys 1-6)`, act: () => plantAt(tx, ty) };
  if (tile === T.SALT) return { label: 'E — Harvest salt 🧂', act: () => { gain('salt', 2, p.x, p.y); sfx.pop(); } };
  for (const o of G.world.objects) if (dist(p, o) < 74) {
    const pickFruit = (item, n, icon) => () =>
      startChannel(1.2, 'work', `Picking ${ITEMS[item].name}…`, o.x, o.y - 34, icon,
        () => { o.shake = 1; gain(item, n, o.x, o.y); burst(o.x, o.y - 40, icon); sfx.pop(); });
    const acts = {
      tree: ['Chop wood 🪵', () => chop(o, 'wood')], pine: ['Chop wood 🪵', () => chop(o, 'wood')],
      sakura: ['Shake petals 🌸', () => startChannel(1, 'work', 'Shaking petals…', o.x, o.y - 40, '🌸',
        () => { burst(o.x, o.y - 40, '🌸'); o.shake = 1; sfx.pop(); })],
      apple: ['Pick apples 🍎', pickFruit('apple', 2, '🍎')],
      peach: ['Pick peaches 🍑', pickFruit('peach', 2, '🍑')],
      pear: ['Pick pears 🍐', pickFruit('pear', 2, '🍐')],
      rock: ['Mine stone 🪨', () => chop(o, 'stone')],
      bush: ['Pick berries 🍓', pickFruit('strawberry', 1, '🍓')],
      mushroom: ['Gather mushrooms 🍄', pickFruit('mushroom', 2, '🍄')],
      beehive: ['Collect honey 🍯', () => startChannel(1.4, 'work', 'Collecting honey…', o.x, o.y - 26, '🐝',
        () => { gain('honey', 1, o.x, o.y); burst(o.x, o.y - 30, '🍯'); sfx.pop(); })],
      well: ['Fill watering can 💧', () => { splash({ tx, ty }); sfx.splash(); toast('Crops nearby are watered!'); waterNearby(); }],
      hotspring: ['Soak in the hot spring ♨️', () => { burst(p.x, p.y - 20, '♨️'); sfx.splash(); toast('Warm and relaxed. +10 🪙 of good luck!'); G.coins += 10; refreshHotbar(); }],
      pier: ['Fish off the pier 🎣', fishHere],
      windmill: ['Windmill Hill', () => toast('The old windmill creaks happily. Build your own Mill with B!')],
      lighthouse: ['Lighthouse', () => toast('Its beam sweeps the sea all night.')],
      waterfall: ['Waterfall', () => { sfx.splash(); toast('Cold, clear, and very loud.'); }],
    };
    const a = acts[o.kind];
    if (a) return { label: 'E — ' + a[0], act: a[1] };
  }
  // fishing from any shore
  const nearWater = [[1,0],[-1,0],[0,1],[0,-1]].some(([dx, dy]) =>
    tileAt(G.world, p.x + dx * TILE, p.y + dy * TILE) === T.WATER);
  if (nearWater) return { label: 'E — Fish 🎣', act: fishHere };
  return null;
}
function waterNearby() {
  const p = G.player;
  for (const c of G.crops.values())
    if (Math.hypot(c.tx * TILE - p.x, c.ty * TILE - p.y) < TILE * 4) c.wet = true;
}
function plantAt(tx, ty) {
  const kind = G.seedSel, cost = CROPS[kind].seedCost;
  if (G.coins < cost) { toast('Not enough coins for seeds!'); return; }
  if (G.crops.has(tx + ',' + ty)) return;
  startChannel(1.1, 'work', `Planting ${ITEMS[kind].name}…`, tx * TILE + 20, ty * TILE + 10, '🌱', () => {
    if (G.coins < cost || G.crops.has(tx + ',' + ty)) return;
    G.coins -= cost;
    G.crops.set(tx + ',' + ty, { kind, tx, ty, growth: 0.02, wet: tileAt(G.world, tx * TILE, ty * TILE) === T.SOIL_WET });
    burst(tx * TILE + 20, ty * TILE + 14, '🌱'); sfx.pop(); refreshHotbar();
    floater(tx * TILE + 20, ty * TILE - 16, `${ITEMS[kind].icon} Planted`, '#d8f5c0');
  });
}
function chop(o, item) {
  // Three visible swings with shake, chips and thuds; wood/stone only
  // drops when the work finishes. HP state shows in the label.
  startChannel(1.5, 'hammer', item === 'wood' ? `Chopping… (${o.hp} to fell)` : `Mining… (${o.hp} to crack)`,
    o.x, o.y - 26, item === 'wood' ? '🪵' : '🪨', () => {
      o.hp--; o.shake = 1; sfx.thud();
      gain(item, 2, o.x, o.y); comboHit(o.x, o.y);
      burst(o.x, o.y - 30, item === 'wood' ? '🍃' : '✨');
      if (o.hp <= 0) { o.hp = 3; burst(o.x, o.y - 20, '✨'); toast('It will regrow — the island is generous.'); }
    });
  o.shake = 1; sfx.thud();
}
function fishHere() {
  const p = G.player;
  startChannel(2.2, 'fish', 'Fishing… wait for a bite', p.x, p.y - 18, '💧', () => {
    sfx.splash(); burst(p.x, p.y - 10, '🎣');
    if (Math.random() < 0.78) { gain('fish', 1, p.x, p.y); comboHit(p.x, p.y); sfx.pop(); toast('🐟 Caught a fish! Grill it at a Bakery for 36 🪙.'); }
    else toast('…the fish got away. Try again!');
  });
  sfx.splash();
}
function talkTo(n) {
  const lines = NPC_LINES[n.id];
  toast(`${n.icon} ${n.name}: “${lines[n.line % lines.length]}”`, 5.5);
  n.line++; burst(n.x, n.y - 44, '💬'); sfx.pop();
  if (n.id === 'momo' && !G.stats.metMayor) { G.stats.metMayor = true; questCheck(); }
}
function feedHorse() {
  const h = G.horse;
  if (!spend('carrot', 1)) { toast('You need carrots 🥕 — grow them in the field (key 2, plant with E).'); return; }
  h.hearts = 1; h.tameCount = (h.tameCount || 0) + 1;
  burst(h.x, h.y - 40, '💗'); sfx.pop();
  if (h.tameCount >= 3) { h.tamed = true; h.wild = false; sfx.fanfare();
    toast('🐴 The pony trusts you now! Press E to ride — roads make her fly.'); }
  else toast(`🥕 She munches happily… (${h.tameCount}/3 carrots to tame)`);
}
function mount() {
  G.player.riding = true; G.horse.x = G.player.x; G.horse.y = G.player.y;
  if (!G.stats.rodeHorse) { G.stats.rodeHorse = true; questCheck(); }
  sfx.pop(); toast('🐴 Giddy-up! Shift to gallop, E to hop off.');
}
function dismount() { G.player.riding = false; G.horse.homeX = G.horse.x; G.horse.homeY = G.horse.y; sfx.pop(); }

// Buy a land plot: tills every grass tile in it into plantable soil and
// clears small clutter (trees and beehives stay). No area is ever locked —
// this only converts meadow you could already walk on into farmland.
function buyPlot(plot) {
  if (plot.owned) return;
  if (G.coins < plot.price) { toast(`🗺️ ${plot.name} costs ${plot.price} 🪙 — sell goods at the station first!`); return; }
  G.coins -= plot.price; plot.owned = true;
  const clutter = ['flowers', 'tuft', 'lavender', 'sunflower', 'barrel', 'hay', 'lamp', 'stump', 'pumpkins', 'trough'];
  G.world.objects = G.world.objects.filter(o => !(clutter.includes(o.kind) &&
    o.tx >= plot.tx && o.tx < plot.tx + plot.w && o.ty >= plot.ty && o.ty < plot.ty + plot.h));
  for (let y = plot.ty; y < plot.ty + plot.h; y++) for (let x = plot.tx; x < plot.tx + plot.w; x++) {
    const t = G.world.tiles[y * MW + x];
    if (t === T.GRASS || t === T.GRASS2 || t === T.FLOWER) G.world.tiles[y * MW + x] = T.SOIL;
  }
  invalidateGround();
  sfx.fanfare(); burst((plot.tx + plot.w / 2) * TILE, (plot.ty + plot.h / 2) * TILE, '🎉');
  toast(`🗺️ ${plot.name} is yours! ${plot.w * plot.h} fresh soil tiles — plant with E (keys 1–6 pick the seed).`, 5);
  refreshHotbar(); saveGame();
}

// Demolish a self-built building: half the coins and materials come back.
// Prebuilt island buildings (farmhouse, station, village…) cannot be removed.
function demolishBuilding(b) {
  const st = BUILDINGS[b.type];
  if (!b.owned || !st) { toast('🔒 Only buildings you built yourself can be demolished.'); return false; }
  const refundCoins = Math.floor(st.cost / 2);
  const refundWood = b.type === 'fence' || b.type === 'gate' ? 1 : Math.floor(st.wood / 2);
  const refundStone = Math.floor(st.stone / 2);
  G.coins += refundCoins;
  if (refundWood) gain('wood', refundWood);
  if (refundStone) gain('stone', refundStone);
  G.world.buildings = G.world.buildings.filter(x => x !== b);
  G.crew = G.crew.filter(c => c.site !== b);
  burst(b.x + TILE * 1.5, b.y + TILE, '💨'); sfx.thud();
  toast(`🧨 ${st.name} demolished — refunded ${refundCoins} 🪙${refundWood ? `, ${refundWood} 🪵` : ''}${refundStone ? `, ${refundStone} 🪨` : ''}.`);
  refreshHotbar(); saveGame();
  return true;
}
function demolishRoad(tx, ty) {
  const key = tx + ',' + ty;
  if (!G.pavedRoads.includes(key)) { toast('🔒 Only stone roads you paved can be lifted.'); return false; }
  G.pavedRoads = G.pavedRoads.filter(k => k !== key);
  G.world.tiles[ty * MW + tx] = T.GRASS;
  invalidateGround();
  G.coins += 1; gain('stone', 1);
  burst(tx * TILE + 20, ty * TILE + 10, '💨'); sfx.thud();
  toast('🧨 Road lifted — refunded 1 🪙 and 1 🪨.');
  refreshHotbar(); saveGame();
  return true;
}

// ------------------------------------------------------------------ panels
function showPanel(html) {
  const el = $('panel');
  const wasHidden = el.classList.contains('hidden');
  el.innerHTML = html; el.classList.remove('hidden');
  if (wasHidden) { el.classList.remove('opening'); void el.offsetWidth; el.classList.add('opening'); }
}
// Panel actions take a beat and show it: the button fills with a progress
// bar and locks, then the result lands — never an instant silent swap.
function panelAction(btn, label, ms, fn) {
  if (!btn || btn.classList.contains('busy')) return;
  btn.classList.add('busy'); btn.disabled = true;
  btn.style.setProperty('--busy-ms', ms + 'ms');
  btn.textContent = label;
  setTimeout(fn, ms);
}
function closePanel() { $('panel').classList.add('hidden'); G.panel = null; }
function needsHtml(needs) {
  return Object.entries(needs).map(([k, n]) =>
    `<span class="${(G.inv[k] || 0) >= n ? 'ok' : 'no'}">${ITEMS[k].icon} ${ITEMS[k].name} ${G.inv[k] || 0}/${n}</span>`).join(' · ');
}
function openWorkshop(b) {
  G.panel = b;
  const st = buildingStyle(b.type);
  b.batchQty = b.batchQty || {};   // per-recipe batch size chosen with +/−
  const recipes = RECIPES[b.type].map((r, i) => {
    const qty = b.batchQty[i] || 1;
    const scaled = Object.fromEntries(Object.entries(r.needs).map(([k, n]) => [k, n * qty]));
    const can = Object.entries(scaled).every(([k, n]) => (G.inv[k] || 0) >= n)
      && b.queue.length + qty <= 2 + b.level;
    return `<div class="card"><span class="ic">${ITEMS[r.out].icon}</span>
      <b>${ITEMS[r.out].name}</b>sells ~${ITEMS[r.out].price} 🪙 · ${r.time}s each<br>${needsHtml(scaled)}
      <div style="display:flex;gap:5px;align-items:center;margin-top:5px">
        <button class="small alt" data-qty="${i}:-1" ${qty <= 1 ? 'disabled' : ''}>−</button>
        <b>×${qty}</b>
        <button class="small alt" data-qty="${i}:1" ${qty >= 5 ? 'disabled' : ''}>+</button>
      </div>
      <button class="small" data-craft="${i}" ${can ? '' : 'disabled'}>Craft ×${qty}</button></div>`;
  }).join('');
  const queue = b.queue.map((j, i) => `<div class="queueRow">${ITEMS[j.out].icon} ${ITEMS[j.out].name}
    <div class="bar"><div style="width:${Math.round((1 - j.t / j.total) * 100)}%;background:#5a9ec8"></div></div>
    <span>${Math.ceil(j.t)}s</span>${i === 0 ? '' : `<button class="small alt" data-cancel="${i}">✕</button>`}</div>`).join('')
    || '<p>No jobs queued. Finished goods sell for far more than raw ones!</p>';
  const done = b.done.length
    ? `<button id="collectBtn">🎁 Collect ${b.done.map(d => ITEMS[d].icon).join(' ')} (${b.done.length})</button>` : '';
  showPanel(`<button class="small closeX" onclick="document.getElementById('panel').classList.add('hidden')">✕ Esc</button>
    <h2>${st.icon} ${st.name} <small style="font-size:14px;color:#a98a64">level ${b.level}</small></h2>
    <p>${st.desc}. Queue up to ${2 + b.level} batches; a hired worker keeps things moving.</p>
    <h3>Recipes</h3><div class="grid">${recipes}</div>
    <h3>Production queue</h3>${queue}
    <h3>Finished</h3>${done || '<p>Nothing waiting yet.</p>'}
    <h3>Upgrade</h3><button class="small alt" id="upgradeBtn" ${G.coins >= 150 * b.level ? '' : 'disabled'}>
      ⬆️ Level ${b.level + 1} — faster + bigger queue (${150 * b.level} 🪙)</button>
    ${b.owned ? `<h3>Demolish</h3><button class="small" id="demolishBtn">
      🧨 Demolish — refund half the cost (${Math.floor(BUILDINGS[b.type].cost / 2)} 🪙 + materials)</button>` : ''}`);
  $('panel').querySelectorAll('[data-qty]').forEach(btn => btn.onclick = () => {
    const [i, d] = btn.dataset.qty.split(':').map(Number);
    b.batchQty[i] = Math.max(1, Math.min(5, (b.batchQty[i] || 1) + d));
    openWorkshop(b);
  });
  $('panel').querySelectorAll('[data-craft]').forEach(btn => btn.onclick = () => {
    const i = +btn.dataset.craft, r = RECIPES[b.type][i];
    const qty = b.batchQty[i] || 1;
    if (b.queue.length + qty > 2 + b.level) { toast('Queue is full — collect finished goods first!'); return; }
    for (const [k, n] of Object.entries(r.needs)) if ((G.inv[k] || 0) < n * qty) return;
    panelAction(btn, `🔨 Loading ${ITEMS[r.out].name}…`, 650, () => {
      for (const [k, n] of Object.entries(r.needs)) spend(k, n * qty);
      for (let q = 0; q < qty; q++) b.queue.push({ out: r.out, t: r.time, total: r.time });
      sfx.pop(); burst(G.player.x, G.player.y - 34, ITEMS[r.out].icon);
      toast(`🔨 ${ITEMS[r.out].name} ×${qty} queued — watch the production bar.`);
      openWorkshop(b);
    });
  });
  const db = $('demolishBtn');
  if (db) db.onclick = () => { if (demolishBuilding(b)) closePanel(); };
  $('panel').querySelectorAll('[data-cancel]').forEach(btn => btn.onclick = () => {
    const job = b.queue.splice(+btn.dataset.cancel, 1)[0];
    const r = RECIPES[b.type].find(x => x.out === job.out);
    if (r) for (const [k, n] of Object.entries(r.needs)) gain(k, n);
    openWorkshop(b);
  });
  const cb = $('collectBtn');
  if (cb) cb.onclick = () => panelAction(cb, '🎁 Collecting…', 550, () => {
    const n = b.done.length;
    b.done.forEach(d => { gain(d, 1, G.player.x, G.player.y); G.stats.crafted++; });
    b.done = []; sfx.coin(); questCheck();
    toast(`🎁 Collected ${n} finished good${n > 1 ? 's' : ''} into your backpack.`);
    openWorkshop(b);
  });
  $('upgradeBtn').onclick = () => {
    if (G.coins < 150 * b.level) return;
    G.coins -= 150 * b.level; b.level++; sfx.fanfare(); refreshHotbar(); openWorkshop(b);
  };
}
function openMerchant() {
  G.panel = 'merchant';
  const m = G.merchant;
  const rows = m.orders.map((o, i) => {
    const have = G.inv[o.item] || 0, sellN = Math.min(have, o.want);
    return `<tr><td>${ITEMS[o.item].icon} <b>${ITEMS[o.item].name}</b></td>
      <td>wants ${o.want}</td><td>you have ${have}</td><td><b>${o.price} 🪙</b> each</td>
      <td><button class="small" data-sell="${i}" ${sellN ? '' : 'disabled'}>Sell ${sellN} (+${sellN * o.price} 🪙)</button></td></tr>`;
  }).join('');
  showPanel(`<button class="small closeX" onclick="document.getElementById('panel').classList.add('hidden')">✕ Esc</button>
    <h2>${m.kind === 'special' ? '✨' : '🚚'} ${m.name}</h2>
    <p>${m.kind === 'special' ? 'A <b>special merchant</b> with rare orders — paying about <b>double</b> for finished goods and delicacies. Fill these first!'
      : m.kind === 'finished' ? 'A finished-goods merchant — cakes, cheese and sweaters fetch premium prices.'
                               : 'A raw-goods merchant — buys crops and animal goods in bulk.'}
       Leaving in <b>${Math.ceil(m.stayT)}s</b>. Your coins: <b>${G.coins} 🪙</b></p>
    <table><tr><th>Goods</th><th>Order</th><th>Stock</th><th>Price</th><th></th></tr>${rows}</table>
    <p style="margin-top:10px">Tip: raw wheat sells for ~6 🪙; milled, baked into cake it is worth 68 🪙.</p>`);
  $('panel').querySelectorAll('[data-sell]').forEach(btn => btn.onclick = () => {
    const o = m.orders[+btn.dataset.sell];
    const n = Math.min(G.inv[o.item] || 0, o.want);
    if (!n) return;
    panelAction(btn, '🚚 Loading truck…', 700, () => {
      spend(o.item, n); G.coins += n * o.price; o.want -= n;
      G.stats.sold++; sfx.coin(); burst(G.player.x, G.player.y - 30, '🪙');
      toast(`🪙 Sold ${n} ${ITEMS[o.item].name} for ${n * o.price} coins.`);
      refreshHotbar(); questCheck(); openMerchant();
    });
  });
}
// Station timetable: who is here, when the next truck is due, special visits.
function openStation() {
  G.panel = 'station';
  const m = G.merchant;
  showPanel(`<button class="small closeX" onclick="document.getElementById('panel').classList.add('hidden')">✕ Esc</button>
    <h2>🚉 Petal Isle Station</h2>
    ${m.present
      ? `<p>${m.kind === 'special' ? '✨' : '🚚'} <b>${m.name}</b> is here now
         (${m.kind === 'special' ? 'special rare orders' : m.kind + '-goods merchant'}),
         leaving in <b>${Math.ceil(m.stayT)}s</b>. Walk up and press E to trade.</p>`
      : `<p>🚚 Next merchant truck due about <b>${nextMerchantClock()}</b>
         (in ${Math.ceil(m.nextIn)}s). Raw-goods and finished-goods merchants
         alternate; finished goods earn far more.</p>`}
    <p>✨ About every fourth truck is a <b>special merchant</b> paying roughly
    double for cakes, cheese, sweaters, jam and honey — keep some finished
    goods in stock! Trucks seen so far: <b>${m.visits}</b>.</p>
    <p>🗺️ Land for sale: ${G.plots.filter(p => !p.owned)
      .map(p => `${p.name} ${p.price} 🪙`).join(' · ') || 'all plots bought — the whole island is your farm!'}</p>`);
}
function openBackpack() {
  G.panel = 'backpack';
  const kinds = { crop: '🌾 Crops', animal: '🐄 Animal', finished: '🍰 Finished', material: '🪵 Materials', forage: '🍄 Forage' };
  let html = `<button class="small closeX" onclick="document.getElementById('panel').classList.add('hidden')">✕ Esc</button>
    <h2>🎒 Backpack & Warehouse</h2>
    <p>Coins <b>${G.coins} 🪙</b> · storage ${invCount()}/${storageCap()}
    <div class="bar"><div style="width:${Math.min(100, invCount() / storageCap() * 100)}%;background:${invCount() > storageCap() ? '#e84a4a' : '#6abe6a'}"></div></div></p>
    <h3>👷 Workers (${G.workers.length}) — assign a job each · 12 🪙/day wages</h3>
    ${G.workers.map((w, i) => `<div class="queueRow"><span>👷 Worker ${i + 1}</span>
      ${Object.entries(WORKER_ROLES).map(([role, r]) =>
        `<button class="small ${w.role === role ? '' : 'alt'}" data-role="${i}:${role}">${r.icon} ${r.label}</button>`).join('')}
      </div>`).join('') || '<p>No workers yet. Hire one and give them a job: harvesting, watering or collecting.</p>'}
    <button class="small alt" id="hireBtn" ${G.coins >= 120 ? '' : 'disabled'}>Hire a worker (120 🪙)</button>
    <h3>🐄 Livestock market — your herd: ${G.world.animals.filter(a => a.owned).length} animals</h3>
    <p>Start small, grow by buying and breeding pairs. A coop makes hens lay
    faster, a barn speeds cows and sheep. The pony is tamed, not bought 🥕.</p>
    <div class="grid">${ANIMAL_SHOP.map((e, i) =>
      `<div class="card"><span class="ic">${e.icon}</span><b>${e.name}</b> gives ${e.gives}<br>
       <button class="small" data-animal="${i}" ${G.coins >= e.price ? '' : 'disabled'}>Buy · ${e.price} 🪙</button></div>`).join('')}</div>`;
  for (const [kind, label] of Object.entries(kinds)) {
    const items = Object.keys(ITEMS).filter(k => ITEMS[k].kind === kind && (G.inv[k] || 0) > 0);
    if (!items.length) continue;
    html += `<h3>${label}</h3><div class="grid">` + items.map(k =>
      `<div class="card"><span class="ic">${ITEMS[k].icon}</span><b>${ITEMS[k].name} × ${G.inv[k]}</b>
       sells ~${ITEMS[k].price} 🪙</div>`).join('') + '</div>';
  }
  showPanel(html);
  // Hiring, buying livestock and reassigning jobs all take a beat with a
  // locked progress button, like crafting/selling — no instant swaps.
  $('panel').querySelectorAll('[data-role]').forEach(btn => btn.onclick = () => {
    const [i, role] = btn.dataset.role.split(':');
    const w = G.workers[+i];
    if (!w || w.role === role) return;
    panelAction(btn, `${WORKER_ROLES[role].icon} Assigning…`, 500, () => {
      w.role = role; w.target = null; w.t = 0;
      burst(w.x, w.y - 30, WORKER_ROLES[role].icon); sfx.pop();
      toast(`👷 Worker ${+i + 1} now on ${WORKER_ROLES[role].label.toLowerCase()} duty ${WORKER_ROLES[role].icon}`);
      openBackpack();
    });
  });
  $('panel').querySelectorAll('[data-animal]').forEach(btn => btn.onclick = () => {
    const entry = ANIMAL_SHOP[+btn.dataset.animal];
    if (G.coins < entry.price) { buyAnimal(entry); return; }
    panelAction(btn, `${entry.icon} Bringing home…`, 750, () => buyAnimal(entry));
  });
  $('hireBtn').onclick = (ev) => {
    if (G.coins < 120) return;
    panelAction(ev.currentTarget, '👷 Signing up…', 700, () => {
      if (G.coins < 120) return;
      G.coins -= 120;
      const role = ['harvest', 'water', 'collect'][G.workers.length % 3];
      const w = { x: G.player.x + 40, y: G.player.y, icon: '👷', role,
        phase: Math.random() * 6, t: 0, target: null, moving: false };
      G.workers.push(w);
      sfx.fanfare(); burst(w.x, w.y - 34, '👷');
      toast(`👷 Worker hired on ${WORKER_ROLES[role].label.toLowerCase()} duty — change jobs any time here (I).`);
      refreshHotbar(); saveGame(); openBackpack();
    });
  };
}
function openHelp() {
  G.panel = 'help';
  showPanel(`<button class="small closeX" onclick="document.getElementById('panel').classList.add('hidden')">✕ Esc</button>
  <h2>🌸 How to play Petal Isle Farm</h2>
  <table>
    <tr><td><b>WASD / arrows</b></td><td>Walk (camera follows you) · <b>Shift</b> run · <b>wheel</b> zoom</td></tr>
    <tr><td><b>Tab</b></td><td>Preview mode: click ground to walk there, click things to use them</td></tr>
    <tr><td><b>E</b></td><td>Interact: plant, water, harvest, collect, talk, trade, ride</td></tr>
    <tr><td><b>1–6</b></td><td>Choose seed (wheat, carrot, strawberry, pumpkin, cane, cotton)</td></tr>
    <tr><td><b>B</b></td><td>Build menu — place workshops & roads anywhere green ·
      <b>fences: drag</b> a straight run and it joins into an enclosure, 🚪 gate on a segment to walk through ·
      <b>R</b> rotates the footprint · 🧨 demolish refunds half (your buildings, fences & roads only)</td></tr>
    <tr><td><b>🚪 Doors</b></td><td>Every house opens — press <b>E</b> at a door to step inside:
      craft at the machine, sleep &amp; save in bed, check stock on shelves, leave by the door mat</td></tr>
    <tr><td><b>I</b></td><td>Backpack, warehouse, hiring workers & assigning their jobs
      (🌾 harvest / 💧 water / 🧺 collect)</td></tr>
    <tr><td><b>🗺️ Land</b></td><td>Dashed plots are for sale — stand on one and press E to buy &amp; till it into farmland</td></tr>
    <tr><td><b>🚉 Station</b></td><td>Press E at the station for the timetable; ✨ special merchants pay double</td></tr>
    <tr><td><b>Minimap</b></td><td>Click to set a waypoint; an arrow at the screen edge points the way</td></tr>
    <tr><td><b>Build anywhere</b></td><td>Buildings go on any land, farmland included; drag to paint roads, lamps and flower beds in patches</td></tr>
  </table>
  <h3>The island loop</h3>
  <p>You start with a farmhouse, a little field, two hens and a sheep.
  Grow crops → sell to the merchant trucks at the station → build a coop,
  then a mill (press B; the crew builds while you farm) → craft finished
  goods (milk + salt = cheese 🧀, flour + egg + sugar + milk = cake 🍰,
  wool = sweater 🧥) → buy livestock and land, hire workers, tame the pony
  with carrots. The whole island is walkable from day one: waterfall, hot
  spring, lighthouse, orchard and pine forest are all a walk (or a ride)
  away. Rain waters crops; night brings fireflies.</p>`);
}

// ------------------------------------------------------------------ build mode
function toggleBuild(force) {
  const bar = $('buildbar');
  const show = force !== undefined ? force : bar.classList.contains('hidden');
  bar.classList.toggle('hidden', !show);
  if (!show) { G.buildSel = null; G.buildGhost = null; G.demolish = false; G.demolishTile = null; return; }
  bar.innerHTML = Object.entries(BUILDINGS).map(([k, b]) => {
    const afford = G.coins >= b.cost && (G.inv.wood || 0) >= b.wood && (G.inv.stone || 0) >= b.stone;
    return `<div class="buildItem ${G.buildSel === k ? 'sel' : ''} ${afford ? '' : 'cant'}" data-build="${k}"
      title="${b.desc}"><span class="ic">${b.icon}</span>${b.name}<br>${b.cost}🪙 ${b.wood ? b.wood + '🪵' : ''} ${b.stone ? b.stone + '🪨' : ''}</div>`;
  }).join('')
  + `<div class="buildItem ${G.demolish ? 'sel' : ''}" data-demolish="1"
      title="Demolish your own buildings and roads for a half refund">
      <span class="ic">🧨</span>Demolish<br>½ refund</div>`;
  bar.querySelectorAll('[data-build]').forEach(el => el.onclick = () => {
    G.buildSel = el.dataset.build; G.demolish = false; G.demolishTile = null; toggleBuild(true);
    refreshGhost();
    const b = BUILDINGS[G.buildSel];
    toast(el.dataset.build === 'gate'
      ? `Placing ${b.name}: click one of your fence segments, Esc to cancel.`
      : `Placing ${b.name}: click for one, or drag a rectangle to tile a whole row/block anywhere on land (farmland too)${b.w !== b.h ? ', R rotates' : ''}, Esc to cancel.`);
  });
  bar.querySelector('[data-demolish]').onclick = () => {
    G.demolish = true; G.buildSel = null; G.buildGhost = null; toggleBuild(true);
    toast('🧨 Demolish mode: click one of YOUR buildings or stone roads to remove it for a half refund. Esc to cancel.');
  };
}
// Footprint of the current selection, honouring the R-key rotation.
function ghostSize(type) {
  const st = BUILDINGS[type];
  return G.buildRot && st.w !== st.h ? { w: st.h, h: st.w } : { w: st.w, h: st.h };
}
// (Re)build the placement ghost at the last known mouse position, so the
// preview appears the moment a building is picked or rotated.
function refreshGhost() {
  if (!G.buildSel || !G.mouse.x) return;
  const tx = Math.floor(G.mouse.x / TILE), ty = Math.floor(G.mouse.y / TILE);
  const { w, h } = ghostSize(G.buildSel);
  G.buildGhost = { type: G.buildSel, tx, ty, w, h, ok: ghostOk(G.buildSel, tx, ty) };
}
function ghostOk(type, tx, ty) {
  if (type === 'gate')   // a gate replaces one of your fence segments
    return G.world.buildings.some(b => b.type === 'fence' && b.owned && b.tx === tx && b.ty === ty);
  const { w, h } = ghostSize(type);
  let hMin = 99, hMax = -99;
  for (let y = ty; y < ty + h; y++) for (let x = tx; x < tx + w; x++) {
    if (x < 1 || y < 1 || x >= MW - 1 || y >= MH - 1) return false;
    const t = G.world.tiles[y * MW + x];
    // Free placement anywhere on land — farmland, mud, meadow, even over
    // a dirt road. Only water, bridges and ramps refuse a building.
    if (t === T.WATER || t === T.BRIDGE) return false;
    if (rampAt(G.world, x, y)) return false;   // never build over a ramp
    const th = tileHeight(G.world, x, y);
    hMin = Math.min(hMin, th); hMax = Math.max(hMax, th);
  }
  // Buildings need one level terrace under the whole footprint (a plateau
  // top is fine, a cliff edge is not); fences and roads may follow ground.
  if (type !== 'road' && type !== 'fence' && hMax - hMin > 0.01) return false;
  for (const b of G.world.buildings) {
    const bs = buildingStyle(b.type);
    if (tx < b.tx + (b.w || bs.w) && tx + w > b.tx && ty < b.ty + (b.h || bs.h) && ty + h > b.ty) return false;
  }
  // Never build over a person/animal (that is how the player ended up
  // stuck inside a model) or over a landmark prop the crew cannot
  // clear. Roads are exempt for bodies: paving under your feet is fine.
  const x0 = tx * TILE - 14, x1 = (tx + w) * TILE + 14;
  const y0 = ty * TILE - 14, y1 = (ty + h) * TILE + 14;
  const inside = e => e.x > x0 && e.x < x1 && e.y > y0 && e.y < y1;
  if (type !== 'road' && (inside(G.player) || G.world.npcs.some(inside) ||
      G.workers.some(inside) || G.world.animals.some(inside))) return false;
  const LANDMARK = ['windmill', 'lighthouse', 'waterfall', 'hotspring',
    'clocktower', 'stall', 'well', 'pier'];
  if (G.world.objects.some(o => LANDMARK.includes(o.kind) &&
      o.tx >= tx && o.tx < tx + w && o.ty >= ty && o.ty < ty + h)) return false;
  return true;
}
function placeBuilding(keepSel) {
  const g = G.buildGhost; if (!g || !g.ok) { if (!keepSel) toast('Cannot build there — water, bridges and cliff edges refuse; farmland is fine.'); return false; }
  const st = BUILDINGS[g.type];
  if (G.coins < st.cost || (G.inv.wood || 0) < st.wood || (G.inv.stone || 0) < st.stone) {
    if (!keepSel) toast(`Need ${st.cost} 🪙, ${st.wood} 🪵, ${st.stone} 🪨 — chop trees and mine rocks!`); return false; }
  G.coins -= st.cost; spend('wood', st.wood); spend('stone', st.stone);
  if (g.type === 'gate') {
    const seg = G.world.buildings.find(b => b.type === 'fence' && b.tx === g.tx && b.ty === g.ty);
    if (seg) seg.type = 'gate';
    burst(g.tx * TILE + 20, g.ty * TILE + 10, '🚪'); sfx.pop();
    toast('🚪 Gate hung — walk straight through your fence here.');
  } else if (g.type === 'road') {
    G.world.tiles[g.ty * MW + g.tx] = T.STONE_ROAD;
    G.pavedRoads.push(g.tx + ',' + g.ty);
    invalidateGround();
    burst(g.tx * TILE + 20, g.ty * TILE + 10, '🛣️'); sfx.thud();
  } else {
    const { w, h } = ghostSize(g.type);
    // Building on farmland/mud: the crew clears crops and clutter from
    // the footprint and levels it to grass first.
    let cleared = 0;
    for (let y = g.ty; y < g.ty + h; y++) for (let x = g.tx; x < g.tx + w; x++) {
      if (G.crops.delete(x + ',' + y)) cleared++;
      const t = G.world.tiles[y * MW + x];
      if (t === T.SOIL || t === T.SOIL_WET || t === T.MUD) G.world.tiles[y * MW + x] = T.GRASS;
    }
    G.world.objects = G.world.objects.filter(o =>
      !(o.tx >= g.tx && o.tx < g.tx + w && o.ty >= g.ty && o.ty < g.ty + h)
      || ['windmill', 'lighthouse', 'waterfall', 'hotspring'].includes(o.kind));
    if (cleared) toast(`🌱 Cleared ${cleared} crop${cleared > 1 ? 's' : ''} from the building site.`);
    invalidateGround();
    const site = { type: g.type, tx: g.tx, ty: g.ty, x: g.tx * TILE, y: g.ty * TILE,
      w, h, owned: true, queue: [], done: [], level: 1,
      buildT: st.buildSec >= 8 ? 1 : 0, smoke: 0 };
    G.world.buildings.push(site);
    // The construction crew shows up and hammers until it is done.
    if (st.buildSec >= 8) {
      G.crew.push({ x: site.x + 14, y: site.y + h * TILE - 6, phase: Math.random() * 6, site });
      G.crew.push({ x: site.x + w * TILE - 14, y: site.y + h * TILE - 2, phase: Math.random() * 6, site });
    }
    sfx.thud();
    if (st.buildSec >= 8) toast(`🔨 Construction crew started on the ${st.name}! Foundation → frame → roof (${st.buildSec}s)`);
    else if (g.type === 'fence') toast('🚧 Fence up! Drag to run a whole enclosure, gate from the build menu.');
    if (keepSel || g.type === 'fence' || g.type === 'gate' || g.type === 'lamp' || g.type === 'flowerbed') { /* stays selected */ }
    else { G.buildSel = null; G.buildGhost = null; }
  }
  refreshHotbar(); toggleBuild(true); saveGame();
  return true;
}

// ------------------------------------------------------------------ input
function screenToWorld(e) {
  const r = canvas.getBoundingClientRect();
  const sx = (e.clientX - r.left) / r.width * canvas.width;
  const sy = (e.clientY - r.top) / r.height * canvas.height;
  // Y is divided by SQUASH to match the oblique ground plane in render.js.
  return { x: G.cam.x + (sx - canvas.width / 2) / G.cam.zoom,
           y: G.cam.y + (sy - canvas.height / 2) / (G.cam.zoom * SQUASH), sx, sy };
}
// Drag-to-build fences: press, drag a straight run (horizontal or
// vertical, whichever dominates), release — segments join into one neat
// enclosure side. Corners come from dragging the next side from the end.
function fenceLineTiles(x0, y0, x1, y1) {
  const tiles = [];
  if (Math.abs(x1 - x0) >= Math.abs(y1 - y0)) {
    const step = x1 >= x0 ? 1 : -1;
    for (let x = x0; ; x += step) { tiles.push({ tx: x, ty: y0 }); if (x === x1) break; }
  } else {
    const step = y1 >= y0 ? 1 : -1;
    for (let y = y0; ; y += step) { tiles.push({ tx: x0, ty: y }); if (y === y1) break; }
  }
  return tiles.map(t => ({ ...t, ok: ghostOk('fence', t.tx, t.ty) }));
}
function buildFenceLine() {
  const line = (G.fenceLine || []).filter(s => s.ok);
  G.fenceLine = null; G.fenceDrag = null;
  if (!line.length) return;
  const st = BUILDINGS.fence;
  const afford = Math.min(line.length,
    Math.floor(G.coins / st.cost), Math.floor((G.inv.wood || 0) / st.wood));
  if (!afford) { toast(`Need ${st.cost} 🪙 + ${st.wood} 🪵 per fence segment — chop some wood!`); return; }
  const built = line.slice(0, afford);
  G.coins -= afford * st.cost; spend('wood', afford * st.wood);
  for (const seg of built) G.world.buildings.push({
    type: 'fence', tx: seg.tx, ty: seg.ty, x: seg.tx * TILE, y: seg.ty * TILE,
    w: 1, h: 1, owned: true, queue: [], done: [], level: 1, buildT: 0, smoke: 0 });
  sfx.thud();
  burst(built[built.length - 1].tx * TILE + 20, built[built.length - 1].ty * TILE + 10, '🚧');
  toast(afford < line.length
    ? `🚧 Built ${afford} fence segments (ran out of coins/wood for the rest).`
    : `🚧 Fence run built — ${afford} segments joined. Drag the next side to enclose, add a 🚪 gate to walk through.`);
  refreshHotbar(); saveGame();
}
// Drag-a-rectangle building for everything except fences/gates: 1×1
// pieces paint tile by tile; large buildings tile footprint-by-footprint
// across the dragged rectangle (a row of barns, a block of coops), each
// placement previewed green/red with count and total cost, anywhere on
// land, farmland included.
function areaRectTiles(type, x0, y0, x1, y1) {
  const { w, h } = ghostSize(type);
  const tiles = [];
  const xa = Math.min(x0, x1), xb = Math.max(x0, x1);
  const ya = Math.min(y0, y1), yb = Math.max(y0, y1);
  for (let y = ya; y + h - 1 <= yb || (y === ya && h > 1); y += h) {
    for (let x = xa; x + w - 1 <= xb || (x === xa && w > 1); x += w) {
      tiles.push({ tx: x, ty: y, w, h, ok: ghostOk(type, x, y) });
      if (w === 1 && x >= xb) break;
    }
    if (h === 1 && y >= yb) break;
    if (tiles.length > 400) break;
  }
  return tiles;
}
function buildArea() {
  const type = G.buildSel, st = BUILDINGS[type];
  const tiles = (G.areaTiles || []).filter(s => s.ok);
  G.areaTiles = null; G.areaDrag = null;
  if (!tiles.length || !st) return;
  const { w, h } = ghostSize(type);
  if (w > 1 || h > 1) {   // large buildings: place each tiled footprint
    let built = 0;
    for (const seg of tiles) {
      G.buildGhost = { type, tx: seg.tx, ty: seg.ty, w, h, ok: ghostOk(type, seg.tx, seg.ty) };
      if (placeBuilding(true)) built++;
    }
    G.buildGhost = null;
    toast(built
      ? `🔨 ${st.name} ×${built} sites staked out — crews are building. Drag another block, Esc to stop.`
      : `Need ${st.cost} 🪙, ${st.wood} 🪵, ${st.stone} 🪨 per ${st.name}.`);
    refreshHotbar(); saveGame();
    return;
  }
  let afford = tiles.length;
  if (st.cost) afford = Math.min(afford, Math.floor(G.coins / st.cost));
  if (st.wood) afford = Math.min(afford, Math.floor((G.inv.wood || 0) / st.wood));
  if (st.stone) afford = Math.min(afford, Math.floor((G.inv.stone || 0) / st.stone));
  if (!afford) { toast(`Need ${st.cost} 🪙${st.wood ? ' + ' + st.wood + ' 🪵' : ''}${st.stone ? ' + ' + st.stone + ' 🪨' : ''} each.`); return; }
  const built = tiles.slice(0, afford);
  G.coins -= afford * st.cost;
  if (st.wood) spend('wood', afford * st.wood);
  if (st.stone) spend('stone', afford * st.stone);
  for (const seg of built) {
    G.crops.delete(seg.tx + ',' + seg.ty);
    if (type === 'road') {
      G.world.tiles[seg.ty * MW + seg.tx] = T.STONE_ROAD;
      G.pavedRoads.push(seg.tx + ',' + seg.ty);
    } else {
      const t = G.world.tiles[seg.ty * MW + seg.tx];
      if (t === T.SOIL || t === T.SOIL_WET || t === T.MUD) G.world.tiles[seg.ty * MW + seg.tx] = T.GRASS;
      G.world.buildings.push({ type, tx: seg.tx, ty: seg.ty, x: seg.tx * TILE, y: seg.ty * TILE,
        w: 1, h: 1, owned: true, queue: [], done: [], level: 1, buildT: 0, smoke: 0 });
    }
  }
  invalidateGround(); sfx.thud();
  burst(built[built.length - 1].tx * TILE + 20, built[built.length - 1].ty * TILE + 10, st.icon);
  toast(afford < tiles.length
    ? `${st.icon} Built ${afford} ${st.name} (ran out of resources for the rest).`
    : `${st.icon} ${st.name} ×${afford} built — drag another patch, Esc to stop.`);
  refreshHotbar(); saveGame();
}
canvas.addEventListener('mousedown', e => {
  if (!G.started || G.interior) return;
  const w = screenToWorld(e);
  const tx = Math.floor(w.x / TILE), ty = Math.floor(w.y / TILE);
  if (G.buildSel === 'fence') {
    G.fenceDrag = { tx, ty };
    G.fenceLine = fenceLineTiles(tx, ty, tx, ty);
  } else if (G.buildSel && G.buildSel !== 'gate') {
    G.areaDrag = { tx, ty };
    G.areaTiles = areaRectTiles(G.buildSel, tx, ty, tx, ty);
  }
});
canvas.addEventListener('mouseup', () => {
  if (G.fenceDrag) { buildFenceLine(); G.suppressClick = true; }
  if (G.areaDrag) { buildArea(); G.suppressClick = true; }
});
canvas.addEventListener('mousemove', e => {
  const w = screenToWorld(e); G.mouse = w;
  const tx = Math.floor(w.x / TILE), ty = Math.floor(w.y / TILE);
  if (G.fenceDrag) G.fenceLine = fenceLineTiles(G.fenceDrag.tx, G.fenceDrag.ty, tx, ty);
  if (G.areaDrag) G.areaTiles = areaRectTiles(G.buildSel, G.areaDrag.tx, G.areaDrag.ty, tx, ty);
  if (G.buildSel) {
    const { w: gw, h: gh } = ghostSize(G.buildSel);
    G.buildGhost = { type: G.buildSel, tx, ty, w: gw, h: gh, ok: ghostOk(G.buildSel, tx, ty) };
  }
  if (G.demolish) {
    const b = G.world.buildings.find(b => { const st = buildingStyle(b.type);
      return tx >= b.tx && tx < b.tx + (b.w || st.w) && ty >= b.ty && ty < b.ty + (b.h || st.h); });
    if (b) { const st = buildingStyle(b.type);
      G.demolishTile = { tx: b.tx, ty: b.ty, w: b.w || st.w, h: b.h || st.h, building: b,
        ok: !!b.owned, label: b.owned ? `🧨 Demolish ${st.name} (+${Math.floor(BUILDINGS[b.type].cost / 2)} 🪙)`
                                       : `🔒 ${st.name} is not yours to demolish` };
    } else if (G.pavedRoads.includes(tx + ',' + ty)) {
      G.demolishTile = { tx, ty, w: 1, h: 1, road: true, ok: true, label: '🧨 Lift road (+1 🪙 +1 🪨)' };
    } else G.demolishTile = { tx, ty, w: 1, h: 1, ok: false, label: 'Nothing of yours here' };
  }
  updateTooltip(e, w);
});
canvas.addEventListener('click', e => {
  if (!G.started || G.interior) return;
  if (G.suppressClick) { G.suppressClick = false; return; }
  const w = screenToWorld(e);
  if (G.demolish) {
    const d = G.demolishTile;
    if (d && d.building) demolishBuilding(d.building);
    else if (d && d.road) demolishRoad(d.tx, d.ty);
    else toast('🧨 Nothing of yours there — your buildings and stone roads only.');
    return;
  }
  if (G.buildSel) { placeBuilding(); return; }
  if (G.mode === 'preview') {
    G.waypoint = { x: w.x, y: w.y };
    G.clickTarget = { x: w.x, y: w.y,
      path: findPath(G.player.x, G.player.y, w.x, w.y),
      onArrive: () => { const n = findNear(); if (n) n.act(); } };
    burst(w.x, w.y - 6, '👣');
  }
});
canvas.addEventListener('wheel', e => {
  e.preventDefault();
  G.cam.zoom = clamp(G.cam.zoom * (e.deltaY < 0 ? 1.12 : 0.89), 0.42, 2.3);
}, { passive: false });
$('minimap').addEventListener('click', e => {
  const r = e.target.getBoundingClientRect();
  const wx = (e.clientX - r.left) / r.width * MW * TILE;
  const wy = (e.clientY - r.top) / r.height * MH * TILE;
  G.waypoint = { x: wx, y: wy };
  if (G.mode === 'preview') G.clickTarget = { x: wx, y: wy,
    path: findPath(G.player.x, G.player.y, wx, wy) };
  toast('🚩 Waypoint set — follow the arrow at the screen edge!');
});
const SEED_KEYS = ['wheat', 'carrot', 'strawberry', 'pumpkin', 'sugarcane', 'cotton'];
window.addEventListener('keydown', e => {
  const k = e.key.toLowerCase();
  G.keys[k] = true; if (e.key === 'Shift') G.keys.shift = true;
  if (!G.started) return;
  if (k === 'tab') { e.preventDefault();
    G.mode = G.mode === 'walk' ? 'preview' : 'walk';
    toast(G.mode === 'preview' ? '🖱️ Preview mode: click anywhere to walk & interact.' : '🎮 Walk mode: WASD + E.');
    refreshHud(); }
  else if (k === 'e' && !G.panel) {
    if (G.interior) interiorInteract();
    else { const n = findNear(); if (n) n.act(); }
  }
  else if (k === 'b') toggleBuild();
  else if (k === 'r' && G.buildSel) {
    G.buildRot = !G.buildRot;
    const { w, h } = ghostSize(G.buildSel);
    refreshGhost();
    sfx.pop();
    toast(`🔄 Rotated — footprint now ${w}×${h} tiles.`);
  }
  else if (k === 'i') G.panel ? closePanel() : openBackpack();
  else if (k === 'h') openHelp();
  else if (k === 'escape') { closePanel(); toggleBuild(false); }
  else if (SEED_KEYS[+k - 1]) { G.seedSel = SEED_KEYS[+k - 1]; refreshHotbar();
    toast(`${ITEMS[G.seedSel].icon} Seed: ${ITEMS[G.seedSel].name} (${CROPS[G.seedSel].seedCost} 🪙, grows in ${CROPS[G.seedSel].growSec}s)`); }
});
window.addEventListener('keyup', e => { G.keys[e.key.toLowerCase()] = false; if (e.key === 'Shift') G.keys.shift = false; });

function updateTooltip(e, w) {
  const tip = $('tooltip');
  const tx = Math.floor(w.x / TILE), ty = Math.floor(w.y / TILE);
  const c = G.crops.get(tx + ',' + ty);
  let html = '';
  if (c) {
    const pct = Math.round(Math.min(1, c.growth) * 100);
    const left = Math.max(0, Math.ceil((1 - c.growth) * CROPS[c.kind].growSec));
    const stage = pct >= 100 ? '✨ Mature' : pct >= 70 ? '🌿 Ripening' : pct >= 35 ? '🌱 Growing' : '🌰 Sprouting';
    html = `<b>${ITEMS[c.kind].icon} ${ITEMS[c.kind].name}</b> — ${stage} · maturity ${pct}%
      <div class="bar"><div style="width:${pct}%;background:${pct >= 100 ? '#f2b84b' : c.wet ? '#6abe6a' : '#e8a13c'}"></div></div>
      ${pct >= 100 ? '✨ Ready! Press <b>E</b> nearby to harvest.'
        : `⏳ ~${left}s to mature${c.wet ? '' : ' (paused while dry)'}<br>
           ${c.wet ? '💧 Soil moist — growing well' : '🏜️ Soil dry — press <b>E</b> to water, or wait for rain'}`}
      <br>Expected yield ×${CROPS[c.kind].yield}–${CROPS[c.kind].yield + 1} · sells ${ITEMS[c.kind].price} 🪙 each
      <br>Seed ${CROPS[c.kind].seedCost} 🪙 · full growth ${CROPS[c.kind].growSec}s`;
  } else {
    const a = G.world.animals.find(a => Math.hypot(a.x - w.x, a.y - w.y) < 34);
    if (a) {
      const product = { chicken: 'egg', duck: 'egg', cow: 'milk', sheep: 'wool', goat: 'milk' }[a.kind];
      html = `<b>${a.kind === 'horse' && !a.tamed ? '🐴 Wild pony' : '🐾 ' + a.kind}</b><br>
      ${a.ready ? `✨ ${ITEMS[product].icon} ${ITEMS[product].name} ready — press <b>E</b> nearby to collect!`
        : a.kind === 'horse' ? (a.tamed ? 'Your pony. Press <b>E</b> to ride.' : 'Feed 3 carrots 🥕 (E) to tame her.')
        : product ? `${ITEMS[product].icon} Making ${ITEMS[product].name.toLowerCase()}… ~${Math.max(0, Math.ceil(a.produceT))}s`
        : 'Content and grazing…'}`;
    }
    const b = G.world.buildings.find(b => { const st = buildingStyle(b.type);
      return w.x > b.x && w.x < b.x + (b.w || st.w) * TILE && w.y > b.y && w.y < b.y + (b.h || st.h) * TILE; });
    if (b) { const st = buildingStyle(b.type);
      html = `<b>${st.icon} ${st.name}</b>${b.level > 1 ? ` · level ${b.level}` : ''}${b.buildT > 0 ? ` — under construction ${Math.round((1 - b.buildT) * 100)}%` : ''}
        <br>${st.desc || ''}${b.queue.length ? `<br>⚙️ Crafting ${ITEMS[b.queue[0].out].name} (${b.queue.length} queued)` : ''}
        ${b.done.length ? '<br>🎁 Finished goods waiting — click / E to collect!' : ''}
        ${b.type === 'station' ? (G.merchant.present
          ? `<br>${G.merchant.kind === 'special' ? '✨' : '🚚'} ${G.merchant.name} here, leaves in ${Math.ceil(G.merchant.stayT)}s`
          : `<br>🚚 Next merchant truck about ${nextMerchantClock()} (in ${Math.ceil(G.merchant.nextIn)}s)`) : ''}
        ${b.owned ? '<br>🧨 Yours — demolish via B menu for a half refund' : ''}`; }
    const plot = G.plots.find(pl => !pl.owned && tx >= pl.tx && tx < pl.tx + pl.w && ty >= pl.ty && ty < pl.ty + pl.h);
    if (plot && !html) html = `<b>🗺️ ${plot.name}</b> — for sale, ${plot.price} 🪙<br>
      Stand on the plot and press <b>E</b> to buy &amp; till ${plot.w * plot.h} farm tiles.`;
  }
  if (!html) { tip.classList.add('hidden'); return; }
  const r = canvas.getBoundingClientRect();
  tip.innerHTML = html;
  tip.style.left = (e.clientX - r.left + 18) + 'px';
  tip.style.top = (e.clientY - r.top + 14) + 'px';
  tip.classList.remove('hidden');
}

// ------------------------------------------------------------------ save / load
function saveGame() {
  try { localStorage.setItem('petal-isle-save', JSON.stringify({
    v: 2,   // v2: humble start — functional buildings are player-built
    coins: G.coins, inv: G.inv, day: G.day, questIdx: G.questIdx, stats: G.stats,
    px: G.player.x, py: G.player.y,
    animals: G.world.animals.filter(a => a.owned).map(a => a.kind),
    horseTamed: !!(G.horse && G.horse.tamed),
    // player-made changes to the island (older saves simply lack these)
    buildings: G.world.buildings.filter(b => b.owned)
      .map(b => ({ type: b.type, tx: b.tx, ty: b.ty, w: b.w, h: b.h, level: b.level })),
    roads: G.pavedRoads,
    plots: G.plots.filter(p => p.owned).map(p => p.id),
    workers: G.workers.map(w => w.role || 'harvest'),
  })); } catch (e) { /* private mode */ }
}
function loadGame() {
  try {
    const s = JSON.parse(localStorage.getItem('petal-isle-save') || 'null');
    if (!s) return;
    if (!s.v) G.migrated = true;   // pre-v2 save: island now starts humble
    G.coins = s.coins ?? G.coins; G.inv = s.inv || G.inv; G.day = s.day || 1;
    G.questIdx = s.questIdx || 0; G.stats = { ...G.stats, ...(s.stats || {}) };
    if (s.px) { G.player.x = s.px; G.player.y = s.py; G.cam.x = s.px; G.cam.y = s.py; }
    for (const sb of s.buildings || []) {
      if (!BUILDINGS[sb.type]) continue;
      G.world.buildings.push({ type: sb.type, tx: sb.tx, ty: sb.ty,
        x: sb.tx * TILE, y: sb.ty * TILE, w: sb.w, h: sb.h, owned: true,
        queue: [], done: [], level: sb.level || 1, buildT: 0, smoke: 0 });
    }
    G.pavedRoads = s.roads || [];
    for (const key of G.pavedRoads) {
      const [tx, ty] = key.split(',').map(Number);
      if (tx >= 0 && ty >= 0 && tx < MW && ty < MH) G.world.tiles[ty * MW + tx] = T.STONE_ROAD;
    }
    for (const id of s.plots || []) {
      const plot = G.plots.find(p => p.id === id);
      if (!plot || plot.owned) continue;
      plot.owned = true;
      for (let y = plot.ty; y < plot.ty + plot.h; y++) for (let x = plot.tx; x < plot.tx + plot.w; x++) {
        const t = G.world.tiles[y * MW + x];
        if (t === T.GRASS || t === T.GRASS2 || t === T.FLOWER) G.world.tiles[y * MW + x] = T.SOIL;
      }
    }
    if (G.pavedRoads.length || (s.plots || []).length) invalidateGround();
    // Restore the herd you bought/bred (starter hens+sheep already exist;
    // only the extra animals beyond those three are re-spawned).
    const savedKinds = s.animals || [];
    const starter = ['chicken', 'chicken', 'sheep'];
    for (const k of starter) { const i = savedKinds.indexOf(k); if (i >= 0) savedKinds.splice(i, 1); }
    savedKinds.forEach((kind, i) => spawnAnimal(kind,
      (14 + (i % 6)) * TILE + 20, (21 + Math.floor(i / 6) % 4) * TILE + 20, true));
    if (s.horseTamed && G.horse) { G.horse.tamed = true; G.horse.wild = false; }
    (s.workers || []).forEach((role, i) => G.workers.push({
      x: G.player.x + 40 + i * 26, y: G.player.y + 20, icon: '👷',
      role: WORKER_ROLES[role] ? role : 'harvest',
      phase: Math.random() * 6, t: 0, target: null, moving: false }));
  } catch (e) { /* fresh start */ }
}

// ------------------------------------------------------------------ main loop
let last = performance.now(), hudT = 0;
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.05, (now - last) / 1000); last = now;
  if (G.started) {
    G.time += dt;
    if (G.player.actionT > 0) G.player.actionT -= dt;
    updateTime(dt); updateBusy(dt); updatePlayer(dt); updateCrops(dt); updateAnimals(dt);
    updateBuildings(dt); updateMerchant(dt); updateWorkers(dt); updatePetals(dt);
    for (const o of G.world.objects) o.shake = Math.max(0, o.shake - dt * 2.4);
    G.effects = G.effects.filter(e => (e.t -= dt) > 0);
    G.floaters = G.floaters.filter(f => { f.y -= dt * 34; return (f.t -= dt) > 0; });
    const near = G.panel || G.interior || G.busy ? null : findNear();
    G.near = near; G.nearLabel = near ? near.label : '';
    if (G.toastT > 0 && (G.toastT -= dt) <= 0) $('toast').classList.add('hidden');
    hudT -= dt;
    if (hudT <= 0) { hudT = 0.25; refreshHud(); questCheck(); updateQuestBox();
      drawMinimap($('minimap').getContext('2d'), G); }
  } else {
    // menu backdrop: slow scenic pan across the island
    G.time += dt;
    G.cam.zoom = 0.74;
    G.cam.x = MW * TILE / 2 + Math.sin(G.time * 0.07) * 420;
    G.cam.y = MH * TILE / 2 + Math.cos(G.time * 0.05) * 240;
    G.night = 0; G.dusk = 0.35;
  }
  if (G.interior) drawInterior(ctx, G, canvas.width, canvas.height);
  else drawWorld(ctx, G, canvas.width, canvas.height);
}
requestAnimationFrame(frame);

$('btnPlay').onclick = () => {
  loadGame();
  G.started = true;
  $('menu').classList.add('hidden');
  $('hud').classList.remove('hidden');
  G.cam.zoom = 1.3; G.cam.x = G.player.x; G.cam.y = G.player.y;
  if (!G.petals.length) for (let i = 0; i < 4; i++) spawnPetal();
  refreshHotbar(); refreshHud(); updateQuestBox();
  sfx.fanfare();
  toast(G.migrated
    ? '🌸 Island updated: workshops are now yours to build (B)! Your coins, goods and buildings were kept.'
    : '🌸 Welcome to Petal Isle! A farmhouse, a little field, two hens — follow the edge arrow to Mayor Momo.', 6);
};
$('btnHow').onclick = () => { $('menu').classList.add('hidden'); $('hud').classList.remove('hidden');
  G.started = true; G.cam.zoom = 1.3; refreshHotbar(); updateQuestBox(); openHelp(); };

// Debug/testing hook (also handy for screenshot staging).
window.PETAL = G;
window.PETAL_START = () => $('btnPlay').click();
// Collision self-test hook (copy workspace; harmless in production).
window.PETAL_TEST = { solidAt, tryMove, findPath, ghostOk, TILE, comboHit, spawnPetal, updatePetals, harvestCrop };

// Demo scenes (?scene=start|farm|village|station|island): auto-start and
// stage the island — used for screenshots and quick visual checks.
// 'start' is the true humble opening; the others stage a farm the player
// has built up (coop + mill done, barn under construction with its crew).
const scene = new URLSearchParams(location.search).get('scene');
if (scene) {
  localStorage.removeItem('petal-isle-save');
  $('btnPlay').click();
  if (scene !== 'start') {
    G.coins = 1280; G.inv = { wheat: 14, carrot: 9, strawberry: 8, milk: 7, egg: 11, wool: 6,
      wood: 24, stone: 16, salt: 4, flour: 5, sugar: 4, cheese: 3, cake: 2, sweater: 2, honey: 3, fish: 4 };
    for (const c of G.crops.values()) { c.growth = Math.min(1, c.growth + 0.55); c.wet = true; }
    G.workers.push({ x: 13 * TILE, y: 29 * TILE, icon: '👷', role: 'harvest', phase: 1, t: 0, target: null, moving: false });
    const stageB = (type, tx, ty, buildT = 0) => {
      const st = BUILDINGS[type];
      const b = { type, tx, ty, x: tx * TILE, y: ty * TILE, w: st.w, h: st.h,
        owned: true, queue: [], done: [], level: 1, buildT, smoke: 0 };
      G.world.buildings.push(b);
      if (buildT > 0) {
        G.crew.push({ x: b.x + 14, y: b.y + st.h * TILE - 6, phase: 1, site: b });
        G.crew.push({ x: b.x + st.w * TILE - 14, y: b.y + st.h * TILE - 2, phase: 3, site: b });
      }
      return b;
    };
    stageB('coop', 22, 27);
    // A neat player-built fence enclosure with a gate around the pasture.
    for (let x = 11; x <= 21; x++) {
      stageB(x === 16 ? 'gate' : 'fence', x, 25);
      stageB('fence', x, 19);
    }
    for (let y = 20; y <= 24; y++) { stageB('fence', 11, y); stageB('fence', 21, y); }
    const mill = stageB('mill', 22, 31);
    mill.queue.push({ out: 'flour', t: 6, total: 14 }); mill.done.push('sugar');
    stageB('barn', 11, 17, 0.45);                    // crew mid-build
    stageB('warehouse', 44, 30);
    if (scene === 'plateau') stageB('coop', 29, 18);  // on far-bank terrace
    spawnAnimal('cow', 16 * TILE, 21 * TILE, true);
    spawnAnimal('sheep', 18 * TILE, 22 * TILE, true);
    spawnAnimal('chicken', 23 * TILE, 29.6 * TILE, true);
    spawnAnimal('pig', 20 * TILE, 22.5 * TILE, true);
    G.questIdx = 4;                                  // "Build a Mill" era
  }
  if (scene === 'action') { setAction('work', 999); G.player.dir = 0; }
  if (scene === 'channel') {   // mid-harvest: progress ring + particles
    const c = [...G.crops.values()][0]; c.growth = 1;
    G.player.x = c.tx * TILE + 58; G.player.y = c.ty * TILE + 34;
    startChannel(999, 'work', `Harvesting ${ITEMS[c.kind].name}…`,
      c.tx * TILE + 20, c.ty * TILE + 8, ITEMS[c.kind].icon, () => {});
    G.busy.t = 420;   // frozen mid-process for the screenshot
  }
  const stage = {
    start:   { x: 15.5 * TILE, y: 28.5 * TILE, zoom: 1.18 },
    action:  { x: 15.5 * TILE, y: 28.5 * TILE, zoom: 1.35 },
    channel: { x: 11.5 * TILE, y: 28.5 * TILE, zoom: 1.5 },
    hill:    { x: 33 * TILE, y: 11 * TILE, zoom: 1.05 },
    farm:    { x: 17.5 * TILE, y: 25.5 * TILE, zoom: 0.94 },
    village: { x: 33.6 * TILE, y: 34.2 * TILE, zoom: 1.08 },
    orchard: { x: 30 * TILE, y: 12.5 * TILE, zoom: 1.05 },
    fence:   { x: 16 * TILE, y: 22.5 * TILE, zoom: 0.92 },
    station: { x: 48.6 * TILE, y: 41 * TILE, zoom: 1.12 },
    island:  { x: 36 * TILE, y: 27 * TILE, zoom: 0.46 },
    terrace: { x: 31 * TILE, y: 13.5 * TILE, zoom: 1.02 },
    headland:{ x: 59 * TILE, y: 15.5 * TILE, zoom: 1.02 },
    shore:   { x: 24 * TILE, y: 44.5 * TILE, zoom: 1.05 },
    river:   { x: 25.5 * TILE, y: 25 * TILE, zoom: 0.98 },
    plateau: { x: 28.5 * TILE, y: 21.5 * TILE, zoom: 1.02 },
  }[scene] || { x: 16.5 * TILE, y: 28.5 * TILE, zoom: 1.18 };
  G.player.x = stage.x; G.player.y = stage.y;
  G.cam.x = stage.x; G.cam.y = stage.y; G.cam.zoom = stage.zoom;
  G.waypoint = scene === 'start' ? { x: 35 * TILE, y: 32 * TILE } : { x: 52 * TILE, y: 39 * TILE };
  if (scene === 'station' || scene === 'island') {
    G.merchant.present = true; G.merchant.kind = 'finished';
    G.merchant.name = 'Lady Vesper'; G.merchant.stayT = 72;
  }
  if (scene === 'village') { G.hour = 17.8; }
  if (scene === 'interior' || scene === 'workshop') {
    const b = scene === 'interior'
      ? G.world.buildings.find(x => x.type === 'farmhouse')
      : G.world.buildings.find(x => x.type === 'mill');
    G.player.x = b.x + 60; G.player.y = b.y + 130;
    enterBuilding(b);
    G.interior.px = 520; G.interior.py = 560;
  }
  if (scene === 'dragbuild') {   // large-building rectangle drag preview
    toggleBuild(true);
    G.buildSel = 'coop';
    G.areaDrag = { tx: 26, ty: 36 };
    G.areaTiles = areaRectTiles('coop', 26, 36, 33, 41);
    G.cam.x = 30 * TILE; G.cam.y = 38.5 * TILE; G.cam.zoom = 1.05;
    G.player.x = 25 * TILE; G.player.y = 42 * TILE;
  }
  refreshHotbar(); refreshHud(); updateQuestBox();
}

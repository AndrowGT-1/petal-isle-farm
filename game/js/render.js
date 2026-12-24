// Petal Isle Farm — all canvas drawing: terrain, buildings, animals, people,
// weather, day/night light and the minimap. Kawaii pastel, soft shadows.
//
// Visual direction (from the chosen concept art): a 45-degree oblique view,
// not a flat top-down grid. The world is squashed vertically (SQUASH) so the
// ground reads as a tilted plane. Buildings, trees, animals and people are
// hand-painted 2.5D sprites (assets/*.png, generated for this game and
// chroma-keyed locally); every sprite has a code-drawn fallback so the game
// never shows a blank if an image is still loading. Ground, water, crops,
// waterfall, hot spring and pier stay code-drawn with layered texture.

import { TILE, MW, MH, T, heightAt, tileHeight, rampAt } from './world.js';
import { BUILDINGS, CROPS, ITEMS } from './data.js';

// Vertical squash that fakes the oblique camera. main.js screenToWorld uses
// the same factor so mouse picking stays aligned with what is drawn.
export const SQUASH = 0.84;

// Visual lift per terrain storey. Logical positions never change; things
// on a terrace are simply drawn higher, with a cliff face where the
// ground drops a level. 27px against a 40px tile makes one storey read
// at a glance without swallowing the flat at the terrace foot.
export const ELEV = 27;
// Sprite lift, clamped so things at the water's edge (waterfall, pier, a
// swimming duck) sit in the shallows instead of sinking a full storey.
export function elevAt(G, x, y) { return Math.max(-0.35, heightAt(G.world, x, y)) * ELEV; }

// ------------------------------------------------------------ sprite art
// Local PNG sprites (relative paths, so file:// works offline). Loading is
// fire-and-forget: drawSprite returns false until the image is ready and the
// caller falls back to the code-drawn version for that frame.
const SPRITE_NAMES = ['barn', 'farmhouse', 'windmill', 'lighthouse', 'clocktower',
  'bakery', 'dairy', 'textile', 'mill', 'warehouse', 'station', 'stall',
  'tree', 'pine', 'sakura', 'apple', 'peach', 'pear', 'beehive', 'fence', 'lamp', 'barrel', 'hay',
  'sunflower', 'lavender', 'mushroom', 'rock', 'stump', 'scarecrow', 'umbrella',
  'horse', 'cow', 'sheep', 'pig', 'chicken', 'duck', 'cat', 'dog', 'rabbit',
  'fox', 'deer', 'goat',
  'player', 'boy', 'mayor', 'baker', 'fisher', 'kid', 'worker', 'merchant'];
const SPRITES = {};
for (const name of SPRITE_NAMES) {
  const img = new Image();
  img.src = 'assets/' + name + '.png';
  SPRITES[name] = img;
}
function spriteReady(name) {
  const img = SPRITES[name];
  return !!(img && img.complete && img.naturalWidth > 0);
}
// Draw a sprite anchored at bottom-centre (cx, baseY = feet on the ground).
// The sprite art is already oblique, so we counter the ground SQUASH instead
// of stretching it: on screen the art keeps its true proportions.
// opts: { flip, alpha, rot }.
function drawSpriteW(ctx, name, cx, baseY, w, opts = {}) {
  if (!spriteReady(name)) return false;
  const img = SPRITES[name];
  const h = w * img.naturalHeight / img.naturalWidth;
  ctx.save();
  ctx.translate(cx, baseY);
  ctx.scale(1, 1 / SQUASH);
  if (opts.rot) ctx.rotate(opts.rot);
  if (opts.flip) ctx.scale(-1, 1);
  if (opts.alpha !== undefined) ctx.globalAlpha = opts.alpha;
  ctx.drawImage(img, -w / 2, -h, w, h);
  ctx.restore();
  return true;
}
function drawSpriteH(ctx, name, cx, baseY, h, opts = {}) {
  if (!spriteReady(name)) return false;
  const img = SPRITES[name];
  return drawSpriteW(ctx, name, cx, baseY, h * img.naturalWidth / img.naturalHeight, opts);
}
// Sprite height in world units (for labels/bubbles above a sprite).
function spriteTopY(name, baseY, h) { return baseY - h / SQUASH; }

// ------------------------------------------------------------ skeletal rig
// Layered-part animation: each painted sprite is sliced into body parts
// (head / torso / arms / legs for people; head / body / tail / four legs /
// wing for animals) and every part rotates around its own joint, driven by
// walk/work/idle poses. No whole-sprite rocking: legs stride, arms swing
// against them, heads nod and graze, tails wag, wings flap.
// Part = [x0, y0, x1, y1, jointX, jointY] in normalised sprite coords.
function drawSpritePart(ctx, name, cx, baseY, totalH, part, angle, flip) {
  const img = SPRITES[name];
  const scale = totalH / img.naturalHeight;
  const [x0, y0, x1, y1, jx, jy] = part;
  ctx.save();
  ctx.translate(cx, baseY);
  ctx.scale(flip ? -1 : 1, 1 / SQUASH);
  ctx.translate((jx - 0.5) * img.naturalWidth * scale, -(1 - jy) * totalH);
  if (angle) ctx.rotate(angle);
  ctx.drawImage(img,
    x0 * img.naturalWidth, y0 * img.naturalHeight,
    (x1 - x0) * img.naturalWidth, (y1 - y0) * img.naturalHeight,
    -(jx - x0) * img.naturalWidth * scale, -(jy - y0) * totalH,
    (x1 - x0) * img.naturalWidth * scale, (y1 - y0) * totalH);
  ctx.restore();
}
const PERSON_PARTS = {
  legL:  [0.27, 0.58, 0.53, 1.00, 0.40, 0.63],
  legR:  [0.47, 0.58, 0.73, 1.00, 0.60, 0.63],
  armL:  [0.00, 0.32, 0.27, 0.71, 0.20, 0.37],
  armR:  [0.73, 0.32, 1.00, 0.71, 0.80, 0.37],
  torso: [0.13, 0.29, 0.87, 0.71, 0.50, 0.67],
  head:  [0.11, 0.00, 0.89, 0.43, 0.50, 0.39],
};
// Pose angles for a person. action: idle | walk | work | hammer | water | fish
function personPose(action, t, moving) {
  const ph = t * 10;
  if (moving || action === 'walk') {
    const s = Math.sin(ph);
    return { legL: s * 0.58, legR: -s * 0.58, armL: -s * 0.48, armR: s * 0.48,
      torso: 0.05 + Math.sin(ph * 2) * 0.02, head: -0.04 + Math.sin(ph * 2 + 1) * 0.03 };
  }
  if (action === 'work' || action === 'hammer') {
    const chop = Math.pow(Math.sin(t * 6.4) * 0.5 + 0.5, 1.4);  // raise… strike!
    const arm = -1.65 + chop * 1.25;
    return { legL: 0.16, legR: -0.14, armL: arm + 0.18, armR: arm,
      torso: 0.10 + chop * 0.14, head: 0.06 + chop * 0.08 };
  }
  if (action === 'water') {
    const sway = Math.sin(t * 2.6) * 0.16;
    return { legL: 0.10, legR: -0.10, armL: -0.85 + sway, armR: -0.95 + sway,
      torso: 0.13, head: 0.10 };
  }
  if (action === 'fish') {
    const cast = Math.sin(t * 2.2);
    return { legL: 0.12, legR: -0.12, armL: -0.55 + cast * 0.14, armR: -0.75 + cast * 0.22,
      torso: 0.06 + cast * 0.04, head: 0.05 };
  }
  // idle: breathing torso, gentle arm sway, head looking around
  return { legL: 0.02, legR: -0.02,
    armL: Math.sin(t * 1.9) * 0.07, armR: Math.sin(t * 1.9 + 0.6) * 0.07,
    torso: Math.sin(t * 1.9) * 0.016, head: Math.sin(t * 0.65) * 0.055 };
}
function drawPersonRig(ctx, sprite, x, baseY, h, t, moving, flip, action) {
  if (!spriteReady(sprite)) return false;
  const pose = personPose(action || (moving ? 'walk' : 'idle'), t, moving);
  const P = PERSON_PARTS;
  drawSpritePart(ctx, sprite, x, baseY, h, P.armL, pose.armL, flip);
  drawSpritePart(ctx, sprite, x, baseY, h, P.legL, pose.legL, flip);
  drawSpritePart(ctx, sprite, x, baseY, h, P.legR, pose.legR, flip);
  drawSpritePart(ctx, sprite, x, baseY, h, P.torso, pose.torso, flip);
  drawSpritePart(ctx, sprite, x, baseY, h, P.head, pose.head + pose.torso * 0.5, flip);
  drawSpritePart(ctx, sprite, x, baseY, h, P.armR, pose.armR, flip);
  return true;
}
// Simple held tools so work actions read clearly.
function drawTool(ctx, x, baseY, h, action, t, flip) {
  const dir = flip ? -1 : 1;
  const handX = x + dir * h * 0.30, handY = baseY - h * 0.52 / SQUASH;
  ctx.save();
  ctx.strokeStyle = '#8a5a38'; ctx.lineCap = 'round';
  if (action === 'work' || action === 'hammer') {
    const chop = Math.pow(Math.sin(t * 6.4) * 0.5 + 0.5, 1.4);
    const a = (-0.5 + chop * 1.15) * dir;
    const tipX = handX + Math.sin(a) * h * 0.52, tipY = handY - Math.cos(a) * h * 0.52 + chop * h * 0.30;
    ctx.lineWidth = 5;
    ctx.beginPath(); ctx.moveTo(handX, handY); ctx.lineTo(tipX, tipY); ctx.stroke();
    ctx.strokeStyle = '#9aa5ad'; ctx.lineWidth = 6;
    ctx.beginPath(); ctx.moveTo(tipX - dir * 9, tipY - 3); ctx.lineTo(tipX + dir * 10, tipY + 4); ctx.stroke();
  } else if (action === 'water') {
    ctx.font = `${Math.round(h * 0.30)}px serif`; ctx.textAlign = 'center';
    ctx.save(); ctx.translate(handX + dir * 12, handY + 8);
    ctx.rotate(dir * (0.5 + Math.sin(t * 2.6) * 0.14));
    ctx.fillText('🪣', 0, 0); ctx.restore();
  } else if (action === 'fish') {
    const cast = Math.sin(t * 2.2);
    const tipX = handX + dir * h * 0.78, tipY = handY - h * (0.62 + cast * 0.10);
    ctx.lineWidth = 3.4;
    ctx.beginPath(); ctx.moveTo(handX, handY);
    ctx.quadraticCurveTo(handX + dir * h * 0.4, handY - h * 0.55, tipX, tipY); ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,.85)'; ctx.lineWidth = 1.4;
    ctx.beginPath(); ctx.moveTo(tipX, tipY);
    ctx.quadraticCurveTo(tipX + dir * 16, tipY + h * 0.4, tipX + dir * 30, handY + h * 0.42); ctx.stroke();
    ctx.font = '13px serif'; ctx.textAlign = 'center';
    ctx.fillText('🔴', tipX + dir * 30, handY + h * 0.42);
  }
  ctx.restore();
}
const ANIMAL_PARTS = {
  tail:  [0.00, 0.06, 0.32, 0.54, 0.27, 0.30],
  legBL: [0.13, 0.56, 0.31, 1.00, 0.22, 0.61],
  legBR: [0.27, 0.56, 0.45, 1.00, 0.36, 0.61],
  legFL: [0.55, 0.56, 0.73, 1.00, 0.64, 0.61],
  legFR: [0.69, 0.56, 0.87, 1.00, 0.78, 0.61],
  body:  [0.09, 0.16, 0.84, 0.74, 0.46, 0.68],
  wing:  [0.27, 0.24, 0.68, 0.70, 0.35, 0.33],
  head:  [0.57, 0.00, 1.00, 0.60, 0.67, 0.49],
};
const BIRD_PARTS = {
  tail:  [0.00, 0.00, 0.38, 0.48, 0.32, 0.34],
  legBL: [0.36, 0.66, 0.52, 1.00, 0.44, 0.70],
  legBR: [0.50, 0.66, 0.66, 1.00, 0.58, 0.70],
  legFL: [0.36, 0.66, 0.52, 1.00, 0.44, 0.70],
  legFR: [0.50, 0.66, 0.66, 1.00, 0.58, 0.70],
  body:  [0.12, 0.20, 0.86, 0.78, 0.49, 0.72],
  wing:  [0.24, 0.28, 0.70, 0.74, 0.32, 0.38],
  head:  [0.54, 0.00, 1.00, 0.54, 0.65, 0.46],
};
// Pose angles for an animal by state: walk strides diagonal leg pairs,
// graze drops the head, birds peck and flap, tails always wag.
function animalPose(a, t, moving) {
  const bird = a.kind === 'chicken' || a.kind === 'duck';
  const ph = t * (bird ? 13 : 9) + a.x * 0.05;
  const wag = Math.sin(t * 6 + a.y * 0.05) * (a.kind === 'dog' || a.kind === 'cat' ? 0.42 : 0.26);
  if (moving) {
    const s = Math.sin(ph);
    return { legBL: s * 0.52, legFR: s * 0.52, legBR: -s * 0.52, legFL: -s * 0.52,
      body: Math.sin(ph * 2) * 0.025, head: Math.sin(ph * 2 + 0.8) * 0.07,
      tail: wag, wing: bird ? Math.abs(Math.sin(ph)) * 0.35 : 0 };
  }
  if (a.state === 'graze') {
    return { legBL: 0.04, legBR: -0.04, legFL: -0.04, legFR: 0.04,
      body: 0.03, head: bird ? Math.pow(Math.max(0, Math.sin(t * 3.4 + a.x)), 2) * 0.85 : 0.62,
      tail: wag * 0.7, wing: 0 };
  }
  // idle: breathing, ear/head twitches, occasional wing stretch for birds
  const stretch = bird && Math.sin(t * 0.9 + a.x * 0.1) > 0.93 ? 0.8 : 0;
  return { legBL: 0.02, legBR: -0.02, legFL: -0.02, legFR: 0.02,
    body: Math.sin(t * 2.1 + a.x * 0.05) * 0.014,
    head: bird ? Math.pow(Math.max(0, Math.sin(t * 2.7 + a.x * 0.2)), 3) * 0.7
               : Math.sin(t * 0.8 + a.y * 0.05) * 0.06,
    tail: wag, wing: stretch };
}
function drawAnimalRig(ctx, a, x, baseY, h, t, moving, flip) {
  if (!spriteReady(a.kind)) return false;
  const bird = a.kind === 'chicken' || a.kind === 'duck';
  const P = bird ? BIRD_PARTS : ANIMAL_PARTS;
  const pose = animalPose(a, t, moving);
  drawSpritePart(ctx, a.kind, x, baseY, h, P.tail, pose.tail, flip);
  drawSpritePart(ctx, a.kind, x, baseY, h, P.legBL, pose.legBL, flip);
  drawSpritePart(ctx, a.kind, x, baseY, h, P.legFL, pose.legFL, flip);
  drawSpritePart(ctx, a.kind, x, baseY, h, P.body, pose.body, flip);
  drawSpritePart(ctx, a.kind, x, baseY, h, P.legBR, pose.legBR, flip);
  drawSpritePart(ctx, a.kind, x, baseY, h, P.legFR, pose.legFR, flip);
  if (bird || pose.wing) drawSpritePart(ctx, a.kind, x, baseY, h, P.wing, -pose.wing, flip);
  drawSpritePart(ctx, a.kind, x, baseY, h, P.head, pose.head, flip);
  return true;
}

// One palette for the whole island (terrain study P0-3/P0-4): every
// material is a short ramp, dark ends shift cool, light ends shift warm,
// and the ground stays quieter than the characters and crops on it.
// One light source, from the upper left: top faces take the base tone,
// south/east cliff faces step down and cool, north/west rims catch light.
// Shading is quantized to these steps, never a gradient by height.
const PAL = {
  grassDark: '#5f9e63', grassMid: '#82bb6b', grassLight: '#a9d487',
  grassRim: '#c8eaa6', grassLip: '#4e8657',
  cliffS: '#9c8288', cliffE: '#7f6874', cliffW: '#b09aa0',
  strata: '#c0aab0', strataDark: '#6b5462',
  sand: '#f2dfae', sandDark: '#ecd6a2', sandWet: '#dfc493',
  road: '#e6d3a4', roadDark: '#cbb27f', plaza: '#ecd9b8',
  waterDeep: '#4ea6cf', waterMid: '#63bce2', waterShallow: '#a5dff0',
  soil: '#9c6b3f', soilWet: '#7a4e2c',
};
const SAND_TONES = [PAL.sand, PAL.sandDark];
const WATER_TONES = [PAL.waterMid, PAL.waterDeep];

function rr(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
}
function poly(ctx, pts) {
  ctx.beginPath(); ctx.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
  ctx.closePath();
}
function blob(ctx, x, y, rx, ry, wob, seed) {
  // Smooth organic patch: a rotated ellipse, never a faceted polygon.
  ctx.beginPath();
  ctx.ellipse(x, y, rx, ry, Math.sin(seed * 9) * 0.7, 0, 6.29);
  ctx.closePath();
}
function shadow(ctx, x, y, rx) {
  ctx.fillStyle = 'rgba(52,74,38,.26)';
  ctx.beginPath(); ctx.ellipse(x + rx * 0.18, y, rx, rx * 0.34, 0, 0, 6.29); ctx.fill();
}
function hash(x, y) { let n = (x * 374761393 + y * 668265263) ^ 0x5bf03635; n = (n ^ (n >> 13)) * 1274126177; return ((n ^ (n >> 16)) >>> 0) / 4294967295; }
// Smooth low-frequency value noise: tone drifts span many tiles, so the
// meadow has sunlit and shaded regions instead of a per-tile checker.
function vnoise(x, y) {
  const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi;
  const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
  return (hash(xi, yi) * (1 - u) + hash(xi + 1, yi) * u) * (1 - v)
       + (hash(xi, yi + 1) * (1 - u) + hash(xi + 1, yi + 1) * u) * v;
}
// One texture cluster: a few short strokes that read as a single tuft.
// Texture is clusters with quiet ground between, never scattered dots.
function bladeCluster(ctx, x, y, s, seed) {
  ctx.lineCap = 'round';
  for (let i = 0; i < 4; i++) {
    const bx = x + (hash(seed, i) - 0.5) * 11 * s;
    const bh = (5 + hash(i, seed) * 5) * s;
    ctx.strokeStyle = i % 2 ? 'rgba(70,130,74,.55)' : 'rgba(52,110,62,.5)';
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(bx, y);
    ctx.quadraticCurveTo(bx + 1.5 * s, y - bh * 0.6, bx + (hash(seed + i, 3) - 0.3) * 5 * s, y - bh);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(196,234,166,.65)'; ctx.lineWidth = 1.6;
    ctx.beginPath(); ctx.moveTo(bx + 2.4 * s, y);
    ctx.quadraticCurveTo(bx + 3.4 * s, y - bh * 0.5, bx + 4.6 * s, y - bh * 0.82);
    ctx.stroke();
  }
}
// Darken/lighten a #rrggbb colour by a factor, for roof/wall shading.
function shade(hex, f) {
  const n = parseInt(hex.slice(1), 16);
  const r = Math.min(255, Math.round(((n >> 16) & 255) * f));
  const g = Math.min(255, Math.round(((n >> 8) & 255) * f));
  const b = Math.min(255, Math.round((n & 255) * f));
  return `rgb(${r},${g},${b})`;
}

function tileAtXY(G, x, y) {
  if (x < 0 || y < 0 || x >= MW || y >= MH) return T.WATER;
  return G.world.tiles[y * MW + x];
}
const isGrass = t => t === T.GRASS || t === T.GRASS2 || t === T.FLOWER;

// Draw outlines, not cells (terrain study P0-2/P1-2): a tile top is only
// shaped where its outline runs. Tiles join a group by material class and
// level; inside a group nothing is drawn between tiles. Convex outline
// corners round off (one radius everywhere); a corner whose diagonal
// stays in the group keeps its square shape so the wall below runs
// straight through instead of leaving a crescent of the lower ground.
const CORNER_R = 17;
function matClass(t) {
  if (t === T.WATER) return 0;
  if (t === T.SAND) return 1;
  if (isGrass(t)) return 2;
  if (t === T.SOIL || t === T.SOIL_WET) return 3;
  if (t === T.PLAZA) return 4;
  if (t === T.BRIDGE) return 5;
  if (t === T.SALT) return 6;
  return 7;   // road / stone road
}
function sameGroup(G, x, y, nx, ny) {
  if (nx < 0 || ny < 0 || nx >= MW || ny >= MH) return false;
  return matClass(tileAtXY(G, x, y)) === matClass(tileAtXY(G, nx, ny))
      && Math.round(tileHeight(G.world, x, y)) === Math.round(tileHeight(G.world, nx, ny))
      && !rampAt(G.world, x, y) && !rampAt(G.world, nx, ny);
}
// Path of one tile top (at px,py, already lifted by the caller) with
// rounded convex corners. Water and ramps keep square tops: the shore
// and ramp passes shape those edges instead.
function tileTopPath(ctx, G, x, y, px, py) {
  const t = tileAtXY(G, x, y);
  const round = t !== T.WATER && !rampAt(G.world, x, y);
  const corner = (dx, dy) => round
    && !sameGroup(G, x, y, x + dx, y) && !sameGroup(G, x, y, x, y + dy)
    && !sameGroup(G, x, y, x + dx, y + dy) ? CORNER_R : 0;
  const rNW = corner(-1, -1), rNE = corner(1, -1), rSE = corner(1, 1), rSW = corner(-1, 1);
  ctx.beginPath();
  ctx.moveTo(px + rNW, py);
  ctx.lineTo(px + TILE - rNE, py); ctx.arcTo(px + TILE, py, px + TILE, py + rNE, rNE);
  ctx.lineTo(px + TILE, py + TILE - rSE); ctx.arcTo(px + TILE, py + TILE, px + TILE - rSE, py + TILE, rSE);
  ctx.lineTo(px + rSW, py + TILE); ctx.arcTo(px, py + TILE, px, py + TILE - rSW, rSW);
  ctx.lineTo(px, py + rNW); ctx.arcTo(px, py, px + rNW, py, rNW);
  ctx.closePath();
}
// Base top colour of a tile, for concave fillets that extend the outline.
function tileBaseColor(G, x, y) {
  const t = tileAtXY(G, x, y);
  if (t === T.WATER) return PAL.waterMid;
  if (t === T.SAND) return PAL.sand;
  if (isGrass(t)) return tileHeight(G.world, x, y) >= 1.5 ? PAL.grassLight : PAL.grassMid;
  if (t === T.SOIL_WET) return PAL.soilWet;
  if (t === T.SOIL) return PAL.soil;
  if (t === T.PLAZA) return PAL.plaza;
  if (t === T.SALT) return PAL.sand;
  return PAL.road;
}

function drawFlower(ctx, x, y, r, color) {
  ctx.fillStyle = color;
  for (let i = 0; i < 5; i++) { const a = i / 5 * 6.283;
    ctx.beginPath(); ctx.arc(x + Math.cos(a) * r, y + Math.sin(a) * r * 0.8, r * 0.95, 0, 6.29); ctx.fill(); }
  ctx.fillStyle = '#ffd76a'; ctx.beginPath(); ctx.arc(x, y, r * 0.7, 0, 6.29); ctx.fill();
}
function grassTuft(ctx, x, y, s, t, tone) {
  ctx.strokeStyle = tone || 'rgba(62,138,66,.75)'; ctx.lineWidth = 2; ctx.lineCap = 'round';
  for (let i = -2; i <= 2; i++) {
    const sway = Math.sin(t * 2.1 + x * 0.05 + i) * 2.2;
    ctx.beginPath(); ctx.moveTo(x + i * 3.2 * s, y);
    ctx.quadraticCurveTo(x + i * 4.4 * s + sway * 0.5, y - 8 * s, x + i * 6 * s + sway, y - (12 - Math.abs(i) * 2) * s);
    ctx.stroke();
  }
}

// One ground tile top. The caller lifts it by its level and clips it to
// the outline path, so same-group neighbours merge into one surface and
// only the contour is shaped. Texture discipline (terrain study §1.6/1.8):
// three tones with the mid dominant, clusters not dots, busy tiles mixed
// into quiet ones about 1:3, and the shore/cliff/road edge passes in the
// ground cache own everything that happens at a boundary.
function drawTile(ctx, G, x, y, lod) {
  const tile = tileAtXY(G, x, y), px = x * TILE, py = y * TILE, t = G.time;
  const s = hash(x, y), cx = px + TILE / 2, cy = py + TILE / 2;
  if (tile === T.WATER) {
    // Two tones in slow drifts; the shore pass adds shallow + foam bands,
    // and sparkle arcs animate over the cache each frame.
    const drift = vnoise(x / 6, y / 6);
    ctx.fillStyle = drift > 0.62 ? PAL.waterDeep : PAL.waterMid;
    ctx.fillRect(px - 1, py - 1, TILE + 2, TILE + 2);
    ctx.globalAlpha = 0.35;
    ctx.fillStyle = drift > 0.62 ? PAL.waterMid : PAL.waterDeep;
    blob(ctx, cx + (s - 0.5) * 22, cy + (hash(y, x) - 0.5) * 18, 30, 16, 0.18, s); ctx.fill();
    ctx.globalAlpha = 1;
    if (lod && s > 0.965) { // a rare lily pad with a pink bud
      ctx.fillStyle = '#5da873'; ctx.beginPath(); ctx.ellipse(cx, cy, 10, 6.5, 0.4, 0, 6.29); ctx.fill();
      drawFlower(ctx, cx + 4, cy - 4, 3.2, '#f7c3d9');
    }
    return;
  }
  if (isGrass(tile)) {
    // Three tones only, mid dominant: slow drifts pick dark or light
    // regions, terraces step one tone sunnier per level (quantized, so a
    // plateau reads as one sunlit shelf, not a gradient).
    const level = Math.round(tileHeight(G.world, x, y));
    const drift = vnoise(x / 5.5, y / 5.5) + level * 0.09;
    ctx.fillStyle = PAL.grassMid;
    ctx.fillRect(px - 1, py - 1, TILE + 2, TILE + 2);
    // Dark/light drifts as large soft overlaps whose strength follows the
    // continuous noise, so region boundaries melt with no tile steps.
    if (drift < 0.44 || drift > 0.60) {
      ctx.globalAlpha = Math.min(0.52, Math.abs(drift - 0.52) * 1.9);
      ctx.fillStyle = drift < 0.52 ? PAL.grassDark : PAL.grassLight;
      blob(ctx, cx, cy, 47, 32, 0.22, s); ctx.fill();
      ctx.globalAlpha = 1;
    }
    if (lod) {
      // Busy tiles (about 1 in 4, plus flower-meadow tiles) carry a few
      // blade clusters and one colour of flower; quiet tiles carry at
      // most one cluster. The rest is calm ground for actors to read on.
      const busy = tile === T.FLOWER || s > 0.74;
      const clusters = busy ? 3 : (s > 0.45 ? 1 : 0);
      for (let i = 0; i < clusters; i++)
        bladeCluster(ctx, px + 8 + hash(x * 7 + i, y) * 25,
          py + 14 + hash(x, y * 7 + i) * 22, busy ? 1 : 0.85, x * 31 + y * 17 + i);
      if (busy && hash(x + 40, y) > 0.35) {
        const cols = ['#f49ac1', '#ffffff', '#ffd76a', '#c9a7eb', '#ff9d76'];
        const col = cols[Math.floor(hash(x, y + 40) * 5) % 5];
        const fx = px + 11 + hash(x + 9, y) * 19, fy = py + 12 + hash(x, y + 9) * 18;
        const n = tile === T.FLOWER ? 5 : 3;
        for (let i = 0; i < n; i++)
          drawFlower(ctx, fx + (hash(x + i * 7, y) - 0.5) * 20,
            fy + (hash(x, y + i * 7) - 0.5) * 15, 2.7, col);
      }
    }
    return;
  }
  if (tile === T.SAND) {
    // Quiet cream with slow drifts; wet band + foam live in the shore
    // pass, grass tufts creep in from the grass edge there too.
    ctx.fillStyle = vnoise(x / 5, y / 5) > 0.6 ? PAL.sandDark : PAL.sand;
    ctx.fillRect(px - 1, py - 1, TILE + 2, TILE + 2);
    if (lod) {
      if (s > 0.45) { // one wind-ripple arc, not a pattern
        ctx.strokeStyle = 'rgba(214,182,120,.5)'; ctx.lineWidth = 2; ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.arc(px + 10 + hash(x + 7, y) * 20, py + 14 + hash(x, y + 7) * 16, 9, 3.6, 5.7);
        ctx.stroke();
      }
      if (s > 0.93) { ctx.font = '15px serif'; ctx.textAlign = 'center';
        ctx.fillText(s > 0.965 ? '⭐' : '🐚', cx, cy + 5); }
    }
    return;
  }
  if (tile === T.SOIL || tile === T.SOIL_WET) {
    // Rich tilled earth filling the tile (no crate-like inset border); the
    // raised-bed lip only shows where the field meets grass.
    const wet = tile === T.SOIL_WET;
    ctx.fillStyle = wet ? '#7a4e2c' : '#9c6b3f';
    ctx.fillRect(px - 1, py - 1, TILE + 2, TILE + 2);
    ctx.globalAlpha = 0.5;
    ctx.fillStyle = wet ? '#8a5a38' : '#ab7a4a';
    blob(ctx, cx + (s - 0.5) * 16, cy, 27, 17, 0.2, s); ctx.fill();
    ctx.globalAlpha = 1;
    // soft furrow ridges: dark trough, lit crest, slightly wavy
    for (let i = 0; i < 3; i++) {
      const fy = py + 8 + i * 12;
      ctx.strokeStyle = wet ? 'rgba(56,34,16,.55)' : 'rgba(110,70,38,.5)'; ctx.lineWidth = 5.5; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(px + 2, fy);
      ctx.quadraticCurveTo(cx, fy + (hash(x + i, y) - 0.5) * 4, px + TILE - 2, fy); ctx.stroke();
      ctx.strokeStyle = wet ? 'rgba(200,150,100,.45)' : 'rgba(226,184,128,.5)'; ctx.lineWidth = 2.2;
      ctx.beginPath(); ctx.moveTo(px + 2, fy - 3.4);
      ctx.quadraticCurveTo(cx, fy - 3.4 + (hash(x + i, y) - 0.5) * 4, px + TILE - 2, fy - 3.4); ctx.stroke();
    }
    if (lod && s > 0.4) {
      // a small cluster of crumbs and straw in one furrow, not a sprinkle
      const gx = px + 9 + hash(x + 3, y) * 22, gy = py + 10 + hash(x, y + 3) * 20;
      for (let i = 0; i < 5; i++) {
        ctx.fillStyle = i % 2 ? 'rgba(80,52,30,.45)' : 'rgba(235,220,195,.6)';
        ctx.beginPath();
        ctx.ellipse(gx + (hash(x + i, y) - 0.5) * 14, gy + (hash(x, y + i) - 0.5) * 8,
          2.1, 1.4, hash(i, x) * 3, 0, 6.29); ctx.fill();
      }
      ctx.strokeStyle = 'rgba(232,200,120,.6)'; ctx.lineWidth = 1.6; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(gx - 4, gy + 5); ctx.lineTo(gx + 3, gy + 7.4); ctx.stroke();
    }
    // wooden bed edging only on the field boundary
    ctx.fillStyle = '#a87f4e';
    const isSoil = tt => tt === T.SOIL || tt === T.SOIL_WET;
    if (!isSoil(tileAtXY(G, x, y + 1))) ctx.fillRect(px - 1, py + TILE - 4, TILE + 2, 5);
    if (!isSoil(tileAtXY(G, x, y - 1))) ctx.fillRect(px - 1, py - 1, TILE + 2, 5);
    if (!isSoil(tileAtXY(G, x - 1, y))) ctx.fillRect(px - 1, py - 1, 5, TILE + 2);
    if (!isSoil(tileAtXY(G, x + 1, y))) ctx.fillRect(px + TILE - 4, py - 1, 5, TILE + 2);
    return;
  }
  if (tile === T.ROAD || tile === T.PLAZA || tile === T.STONE_ROAD) {
    // A worn dirt surface in the same warm family as sand and cliff soil.
    // The outline clip rounds its corners; the edge pass lets grass creep
    // in over the boundary so it reads trodden, not taped on.
    ctx.fillStyle = tile === T.PLAZA ? PAL.plaza : PAL.road;
    ctx.fillRect(px - 1, py - 1, TILE + 2, TILE + 2);
    ctx.globalAlpha = 0.3;
    ctx.fillStyle = PAL.roadDark;
    blob(ctx, cx + (s - 0.5) * 20, cy + (hash(y, x) - 0.5) * 18, 28, 20, 0.15, s); ctx.fill();
    ctx.globalAlpha = 1;
    // cobbles in one or two clusters (lit upper-left, shaded lower-right)
    const clusters = tile === T.PLAZA ? 2 : (s > 0.35 ? 1 : 0);
    for (let c = 0; c < clusters; c++) {
      const gx = px + 10 + hash(x * 3 + c, y) * 20, gy = py + 10 + hash(x, y * 3 + c) * 20;
      for (let i = 0; i < 3; i++) {
        const sx = gx + (hash(x + i, y + c) - 0.5) * 15, sy = gy + (hash(x + c, y + i) - 0.5) * 11;
        const sr = 4.5 + hash(x + i, y + i) * 3.4;
        ctx.fillStyle = ['#d8c9a8', '#cfc0a0', '#e2d4b4'][i % 3];
        ctx.beginPath(); ctx.ellipse(sx, sy, sr, sr * 0.72, hash(i, x) * 0.8, 0, 6.29); ctx.fill();
        ctx.fillStyle = 'rgba(255,252,240,.5)';
        ctx.beginPath(); ctx.ellipse(sx - sr * 0.3, sy - sr * 0.32, sr * 0.45, sr * 0.26, 0, 0, 6.29); ctx.fill();
      }
    }
    if (tile === T.ROAD) {
      // wheel ruts follow the road's direction through this tile
      const ew = [T.ROAD, T.STONE_ROAD, T.BRIDGE, T.PLAZA].includes(tileAtXY(G, x - 1, y))
              || [T.ROAD, T.STONE_ROAD, T.BRIDGE, T.PLAZA].includes(tileAtXY(G, x + 1, y));
      ctx.strokeStyle = 'rgba(178,148,102,.4)'; ctx.lineWidth = 4.5; ctx.lineCap = 'round';
      for (const off of [13, 28]) {
        ctx.beginPath();
        if (ew) { ctx.moveTo(px - 1, py + off); ctx.lineTo(px + TILE + 1, py + off); }
        else { ctx.moveTo(px + off, py - 1); ctx.lineTo(px + off, py + TILE + 1); }
        ctx.stroke();
      }
    }
    if (tile === T.PLAZA) { // large pavers: seams every two tiles, faint
      ctx.strokeStyle = 'rgba(190,165,120,.35)'; ctx.lineWidth = 1.8;
      ctx.beginPath();
      if (y % 2 === 0) { ctx.moveTo(px - 1, py); ctx.lineTo(px + TILE + 1, py); }
      if (x % 2 === 0) { ctx.moveTo(px, py - 1); ctx.lineTo(px, py + TILE + 1); }
      ctx.stroke();
    }
    return;
  }
  if (tile === T.BRIDGE) {
    ctx.fillStyle = '#5fb8e0'; ctx.fillRect(px - 1, py - 1, TILE + 2, TILE + 2);
    ctx.fillStyle = 'rgba(70,50,30,.35)';
    ctx.beginPath(); ctx.ellipse(cx, cy + 12, 22, 8, 0, 0, 6.29); ctx.fill();
    // arched plank deck
    for (let i = 0; i < 4; i++) {
      const lift = Math.sin((x % 4 + i / 4) / 4 * Math.PI) * 3;
      ctx.fillStyle = i % 2 ? '#c49a68' : '#d2ab76';
      rr(ctx, px - 1, py + 3 + i * 9 - lift, TILE + 2, 8, 3); ctx.fill();
      ctx.strokeStyle = 'rgba(110,75,40,.55)'; ctx.lineWidth = 1.6;
      ctx.beginPath(); ctx.moveTo(px, py + 11 + i * 9 - lift); ctx.lineTo(px + TILE, py + 11 + i * 9 - lift); ctx.stroke();
    }
    // side rails with posts
    ctx.strokeStyle = '#966f3e'; ctx.lineWidth = 4; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(px - 1, py + 4); ctx.lineTo(px + TILE + 1, py + 4); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(px - 1, py + TILE - 3); ctx.lineTo(px + TILE + 1, py + TILE - 3); ctx.stroke();
    ctx.fillStyle = '#7d5a30';
    [px + 3, px + TILE - 3].forEach(rx => { rr(ctx, rx - 3, py - 3, 6, 12, 3); ctx.fill();
      rr(ctx, rx - 3, py + TILE - 9, 6, 12, 3); ctx.fill(); });
    return;
  }
  if (tile === T.SALT) {
    ctx.fillStyle = '#f2dfae'; ctx.fillRect(px - 1, py - 1, TILE + 2, TILE + 2);
    ctx.fillStyle = '#bfe6f2'; rr(ctx, px + 2, py + 2, TILE - 4, TILE - 4, 6); ctx.fill();
    ctx.fillStyle = '#fdf6ec'; rr(ctx, px + 5, py + 5, TILE - 10, TILE - 10, 5); ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath(); ctx.ellipse(cx, cy + 3, 11 + s * 4, 6 + s * 2, 0, 0, 6.29); ctx.fill();
    ctx.beginPath(); ctx.ellipse(cx, cy - 2, 7, 4.5, 0, 0, 6.29); ctx.fill();
    if (lod) { ctx.fillStyle = 'rgba(255,255,255,.95)';
      ctx.font = '11px serif'; ctx.textAlign = 'center';
      ctx.fillText('✨', px + 9 + s * 22, py + 13); }
    return;
  }
  ctx.fillStyle = '#9ed98a'; ctx.fillRect(px - 1, py - 1, TILE + 2, TILE + 2);
}

// Call after any tile change (e.g. the player paving a road) so the cached
// ground re-renders with the new tile on the next frame.
export function invalidateGround() { drawWorld.groundCache = null; }

// The static ground, pre-rendered once. Passes, back to front:
//   1. tile tops by level (water, flat, terraces), clipped to the outline
//      so same-group tiles merge and only contours are shaped;
//   2. concave fillets rounding the inside corners of each outline;
//   3. ramps, the walkable slopes between levels;
//   4. cliff faces + rims where a terrace drops a level;
//   5. shore bands where flat land meets water;
//   6. soft edges: grass creeping over road/plaza/sand boundaries.
// One light from the upper left throughout (see PAL).
function buildGroundCache(G) {
  const cache = document.createElement('canvas');
  cache.width = MW * TILE; cache.height = MH * TILE;
  const c = cache.getContext('2d');
  const savedTime = G.time; G.time = 0;
  const H = (x, y) => tileHeight(G.world, x, y);
  const lvl = (x, y) => Math.round(H(x, y));
  // Meadow base: rounded-corner cutouts reveal grass, never a hole.
  c.fillStyle = PAL.grassMid; c.fillRect(0, 0, cache.width, cache.height);

  for (const level of [-1, 0, 1, 2])
    for (let y = 0; y < MH; y++) for (let x = 0; x < MW; x++) {
      if (lvl(x, y) !== level || rampAt(G.world, x, y)) continue;
      c.save();
      c.translate(0, -level * ELEV);
      tileTopPath(c, G, x, y, x * TILE, y * TILE);
      c.clip();
      drawTile(c, G, x, y, true);
      c.restore();
    }

  // Concave fillets: where both orthogonal neighbours stay in the group
  // but the diagonal leaves it, a quarter-disc of the group's colour
  // rounds the inside corner over the lower ground.
  for (const level of [0, 1, 2])
    for (let y = 0; y < MH; y++) for (let x = 0; x < MW; x++) {
      if (lvl(x, y) !== level || rampAt(G.world, x, y) || tileAtXY(G, x, y) === T.WATER) continue;
      for (const [dx, dy] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) {
        if (!sameGroup(G, x, y, x + dx, y) || !sameGroup(G, x, y, x, y + dy)
            || sameGroup(G, x, y, x + dx, y + dy)) continue;
        const cxp = x * TILE + (dx > 0 ? TILE : 0);
        const cyp = y * TILE + (dy > 0 ? TILE : 0) - level * ELEV;
        const a0 = Math.atan2(0, dx), a1 = Math.atan2(dy, 0);
        const sector = (oy, style) => {
          c.fillStyle = style; c.beginPath(); c.moveTo(cxp, cyp + oy);
          c.arc(cxp, cyp + oy, CORNER_R, a0, a1, dx * dy < 0); c.closePath(); c.fill();
        };
        if (level >= 1) sector(4, 'rgba(70,58,72,.20)');   // fillet shadow on lower ground
        sector(0, tileBaseColor(G, x, y));
      }
    }

  // Ramps: a grass slope with a trodden dirt strip up its middle, side
  // banks in shade, and tufts at the mouth. Drawn between the low and
  // high edge lifts so feet (heightAt) and surface agree.
  const RAMP_VEC = { 1: [0, -1], 2: [0, 1], 3: [-1, 0], 4: [1, 0] };
  for (let y = 0; y < MH; y++) for (let x = 0; x < MW; x++) {
    const code = rampAt(G.world, x, y);
    if (!code) continue;
    const [dx, dy] = RAMP_VEC[code];
    const px = x * TILE, py = y * TILE;
    const lowLift = (H(x, y) - 0.5) * ELEV, highLift = (H(x, y) + 0.5) * ELEV;
    // corners: low edge (downhill side) and high edge, left/right across
    const cornerPt = (along, across, lift) => [
      px + TILE / 2 + dx * along * TILE / 2 - dy * across * TILE / 2,
      py + TILE / 2 + dy * along * TILE / 2 + dx * across * TILE / 2 - lift];
    const loL = cornerPt(-1, -1, lowLift), loR = cornerPt(-1, 1, lowLift);
    const hiR = cornerPt(1, 1, highLift), hiL = cornerPt(1, -1, highLift);
    c.fillStyle = PAL.grassDark; poly(c, [loL, loR, hiR, hiL]); c.fill();
    const pathPt = (along, across, lift) => [
      px + TILE / 2 + dx * along * TILE / 2 - dy * across * 11,
      py + TILE / 2 + dy * along * TILE / 2 + dx * across * 11 - lift];
    c.fillStyle = PAL.road;
    poly(c, [pathPt(-1, -1, lowLift), pathPt(-1, 1, lowLift),
             pathPt(1, 1, highLift), pathPt(1, -1, highLift)]); c.fill();
    // two worn step lines across the path, quantized like the shading
    c.strokeStyle = 'rgba(170,140,95,.55)'; c.lineWidth = 3; c.lineCap = 'round';
    for (const f of [-0.33, 0.33]) {
      const lift = (lowLift + highLift) / 2 + f * ELEV;
      const a = pathPt(f, -1, lift), b = pathPt(f, 1, lift);
      c.beginPath(); c.moveTo(a[0], a[1]); c.lineTo(b[0], b[1]); c.stroke();
    }
    // shaded side banks + lip tufts at the high mouth
    c.strokeStyle = 'rgba(78,134,87,.8)'; c.lineWidth = 3.4;
    c.beginPath(); c.moveTo(loL[0], loL[1]); c.lineTo(hiL[0], hiL[1]);
    c.moveTo(loR[0], loR[1]); c.lineTo(hiR[0], hiR[1]); c.stroke();
    bladeCluster(c, (loL[0] + loR[0]) / 2 - dy * 14, (loL[1] + loR[1]) / 2 + dx * 14 + 4, 0.9, x * 13 + y);
    bladeCluster(c, (loL[0] + loR[0]) / 2 + dy * 14, (loL[1] + loR[1]) / 2 - dx * 14 + 4, 0.9, x + y * 13);
  }

  // Cliff faces and rims. South face full height, east/west narrow side
  // faces, north edge a lit rim (its face is hidden behind the terrace).
  // Face recipe (terrain study P1-1): grass lip hanging over a thin dark
  // lip line, cold mauve-grey vertical face, broken horizontal strata
  // placed by world coordinate so they run across tile seams, and a
  // shadow band at the foot.
  const strataRow = (x0, x1, yy, seedRow) => {
    for (let seg = Math.floor(x0 / 16); seg * 16 < x1; seg++) {
      if (hash(seg, seedRow) < 0.38) continue;
      c.strokeStyle = hash(seg, seedRow + 9) > 0.5 ? PAL.strata : PAL.strataDark;
      c.lineWidth = 3.1; c.lineCap = 'round';
      const sx = Math.max(x0 + 2, seg * 16 + 2), ex = Math.min(x1 - 2, seg * 16 + 12);
      if (ex - sx < 4) continue;
      c.beginPath(); c.moveTo(sx, yy); c.lineTo(ex, yy); c.stroke();
    }
  };
  const grassLip = (x0, x1, yy, seedRow) => {
    c.fillStyle = PAL.grassLip;
    for (let seg = Math.floor(x0 / 9); seg * 9 < x1; seg++) {
      const cxp = seg * 9 + 4.5 + (hash(seg, seedRow) - 0.5) * 3;
      if (cxp < x0 - 3 || cxp > x1 + 3) continue;
      c.beginPath();
      c.ellipse(cxp, yy + 1.5, 6.2, 3.8 + hash(seg, seedRow + 4) * 2.2, 0, 0, 6.29);
      c.fill();
    }
  };
  for (let y = 0; y < MH; y++) for (let x = 0; x < MW; x++) {
    const level = lvl(x, y);
    if (level < 1 || rampAt(G.world, x, y) || tileAtXY(G, x, y) === T.WATER) continue;
    const px = x * TILE, py = y * TILE, top = py - level * ELEV;
    const dropTo = (nx, ny) => rampAt(G.world, nx, ny) ? 0 : level - lvl(nx, ny);
    // south face
    if (dropTo(x, y + 1) >= 1) {
      const faceTop = top + TILE, faceBot = py + TILE - lvl(x, y + 1) * ELEV;
      c.fillStyle = PAL.cliffS; c.fillRect(px - 1, faceTop, TILE + 2, faceBot - faceTop);
      strataRow(px, px + TILE, faceTop + 13, y * 3 + 1);
      if (faceBot - faceTop > 34) strataRow(px, px + TILE, faceTop + 34, y * 3 + 2);
      c.fillStyle = 'rgba(70,58,72,.20)'; c.fillRect(px - 1, faceBot - 5, TILE + 2, 5);
      grassLip(px, px + TILE, faceTop, y * 7 + 1);
      c.fillStyle = 'rgba(52,84,58,.55)'; c.fillRect(px - 1, faceTop + 5, TILE + 2, 2.4);
      if (tileAtXY(G, x, y + 1) === T.WATER) {   // foam where cliff meets water
        c.strokeStyle = 'rgba(255,255,255,.85)'; c.lineWidth = 3; c.lineCap = 'round';
        for (let seg = Math.floor(px / 14); seg * 14 < px + TILE; seg++) {
          if (hash(seg, y + 30) < 0.3) continue;
          c.beginPath(); c.moveTo(seg * 14 + 2, faceBot + 5); c.lineTo(seg * 14 + 10, faceBot + 5); c.stroke();
        }
      } else {   // foot shadow on the lower ground
        c.fillStyle = 'rgba(70,58,72,.16)'; c.fillRect(px - 1, faceBot, TILE + 2, 4);
        c.fillStyle = 'rgba(70,58,72,.09)'; c.fillRect(px - 1, faceBot + 4, TILE + 2, 4);
      }
    }
    // east / west side faces: narrow strips over the lower neighbour
    for (const dir of [1, -1]) {
      if (dropTo(x + dir, y) < 1) continue;
      const edgeX = dir > 0 ? px + TILE : px;
      const botY = py + TILE - lvl(x + dir, y) * ELEV;
      c.fillStyle = dir > 0 ? PAL.cliffE : PAL.cliffW;
      poly(c, [[edgeX, top + 4], [edgeX + dir * 11, top + 15],
               [edgeX + dir * 11, botY], [edgeX, top + TILE]]); c.fill();
      c.strokeStyle = dir > 0 ? 'rgba(52,84,58,.6)' : PAL.grassRim;
      c.lineWidth = 3; c.lineCap = 'round';
      c.beginPath(); c.moveTo(edgeX, top + 4); c.lineTo(edgeX, top + TILE); c.stroke();
      c.strokeStyle = 'rgba(70,58,72,.16)'; c.lineWidth = 5;
      c.beginPath(); c.moveTo(edgeX + dir * 14, top + 18); c.lineTo(edgeX + dir * 14, botY); c.stroke();
    }
    // north rim: lit edge + a breath of shadow on the flat behind
    if (dropTo(x, y - 1) >= 1) {
      c.fillStyle = 'rgba(70,58,72,.14)'; c.fillRect(px - 1, top - 6, TILE + 2, 6);
      c.fillStyle = PAL.grassRim; c.fillRect(px - 1, top, TILE + 2, 4);
      if (hash(x, y + 50) > 0.45)
        bladeCluster(c, px + 8 + hash(x, y) * 24, top + 9, 0.8, x * 19 + y);
    }
  }

  // Shore bands where flat land meets water (terrain study P1-4): grass
  // or sand lip, wet band, shallow bright water, broken foam dashes.
  // South shores get a shelf in the lift gap; north shores foam at the
  // edge; east/west shores a wet strip and offset foam.
  const foamDashes = (x0, x1, yy, seedRow) => {
    c.strokeStyle = 'rgba(255,255,255,.9)'; c.lineWidth = 3; c.lineCap = 'round';
    for (let seg = Math.floor(x0 / 15); seg * 15 < x1; seg++) {
      if (hash(seg, seedRow) < 0.32) continue;
      const sx = Math.max(x0 + 1, seg * 15 + 2), ex = Math.min(x1 - 1, seg * 15 + 11);
      if (ex - sx < 4) continue;
      c.beginPath(); c.moveTo(sx, yy); c.lineTo(ex, yy); c.stroke();
    }
  };
  for (let y = 0; y < MH; y++) for (let x = 0; x < MW; x++) {
    const tile = tileAtXY(G, x, y);
    if (tile === T.WATER || lvl(x, y) !== 0 || rampAt(G.world, x, y)) continue;
    const px = x * TILE, py = y * TILE;
    const wet = tile === T.SAND ? PAL.sandWet : '#c9b183';
    if (tileAtXY(G, x, y + 1) === T.WATER) {
      c.fillStyle = wet; c.fillRect(px - 1, py + TILE, TILE + 2, 7);
      c.fillStyle = PAL.waterShallow; c.fillRect(px - 1, py + TILE + 7, TILE + 2, ELEV - 7);
      foamDashes(px, px + TILE, py + TILE + 10, y * 5 + 2);
      foamDashes(px, px + TILE, py + TILE + 19, y * 5 + 3);
      if (isGrass(tile)) grassLip(px, px + TILE, py + TILE - 1, y * 11 + 2);
    }
    if (tileAtXY(G, x, y - 1) === T.WATER) {
      c.fillStyle = 'rgba(165,223,240,.55)'; c.fillRect(px - 1, py - 13, TILE + 2, 13);
      c.fillStyle = wet; c.fillRect(px - 1, py, TILE + 2, 6);
      foamDashes(px, px + TILE, py - 5, y * 5 + 4);
      if (isGrass(tile)) grassLip(px, px + TILE, py + 3, y * 11 + 3);
    }
    for (const dir of [1, -1]) {
      if (tileAtXY(G, x + dir, y) !== T.WATER) continue;
      const edgeX = dir > 0 ? px + TILE : px;
      c.fillStyle = wet;
      c.fillRect(dir > 0 ? edgeX - 6 : edgeX, py - 1, 6, TILE + 2);
      c.fillStyle = 'rgba(165,223,240,.5)';
      c.fillRect(dir > 0 ? edgeX : edgeX - 10, py + 6, 10, TILE);
      c.strokeStyle = 'rgba(255,255,255,.7)'; c.lineWidth = 3; c.lineCap = 'round';
      for (let seg = Math.floor(py / 15); seg * 15 < py + TILE; seg++) {
        if (hash(seg, x + dir * 7) < 0.55) continue;
        const fx = edgeX + dir * 5;
        c.beginPath(); c.moveTo(fx, seg * 15 + 9); c.lineTo(fx, seg * 15 + 17); c.stroke();
      }
    }
  }

  // Soft edges: grass creeps over road, plaza and sand boundaries in
  // tufts, with a faint contact shadow, so hard surfaces sit in the
  // meadow instead of on it (terrain study P1-5).
  for (let y = 0; y < MH; y++) for (let x = 0; x < MW; x++) {
    if (!isGrass(tileAtXY(G, x, y)) || rampAt(G.world, x, y)) continue;
    const px = x * TILE, py = y * TILE, lift = lvl(x, y) * ELEV;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nt = tileAtXY(G, x + dx, y + dy);
      if (![T.ROAD, T.STONE_ROAD, T.PLAZA, T.SAND].includes(nt)) continue;
      if (lvl(x + dx, y + dy) !== lvl(x, y)) continue;
      const ex = px + TILE / 2 + dx * TILE / 2, ey = py + TILE / 2 + dy * TILE / 2 - lift;
      c.fillStyle = 'rgba(70,90,50,.13)';
      if (dx) c.fillRect(ex - (dx > 0 ? 0 : 5), ey - TILE / 2, 5, TILE);
      else c.fillRect(ex - TILE / 2, ey - (dy > 0 ? 0 : 5), TILE, 5);
      for (let i = 0; i < 2; i++) {
        if (hash(x * 3 + i, y + dx * 7 + dy * 13) < 0.3) continue;
        const off = -13 + i * 24 + hash(x + i, y) * 7;
        bladeCluster(c, ex + dx * 4 + (dy ? off : 0), ey + dy * 5 + (dx ? off : 0) + 4,
          0.85, x * 23 + y * 7 + i + dx * 3 + dy);
      }
    }
  }
  G.time = savedTime;
  return cache;
}

export function drawWorld(ctx, G, W, H) {
  const { cam } = G;
  const sea = ctx.createLinearGradient(0, 0, 0, H);
  sea.addColorStop(0, '#7ccbe9'); sea.addColorStop(1, '#4fa8d4');
  ctx.fillStyle = sea; ctx.fillRect(0, 0, W, H);
  ctx.save();
  ctx.translate(W / 2, H / 2); ctx.scale(cam.zoom, cam.zoom * SQUASH); ctx.translate(-cam.x, -cam.y);

  const x0 = Math.max(0, Math.floor((cam.x - W / 2 / cam.zoom) / TILE) - 2);
  const x1 = Math.min(MW - 1, Math.ceil((cam.x + W / 2 / cam.zoom) / TILE) + 2);
  const y0 = Math.max(0, Math.floor((cam.y - H / 2 / (cam.zoom * SQUASH)) / TILE) - 3);
  const y1 = Math.min(MH - 1, Math.ceil((cam.y + H / 2 / (cam.zoom * SQUASH)) / TILE) + 2);
  const lod = cam.zoom > 0.58;

  // Static ground is pre-rendered once to an offscreen canvas (the island
  // never changes shape; player-built roads simply draw as sprites/ghost
  // until reload). Only water sparkle animates on top, keeping frame cost
  // low even with this much decoration.
  if (!drawWorld.groundCache) drawWorld.groundCache = buildGroundCache(G);
  ctx.drawImage(drawWorld.groundCache, 0, 0);
  // animated water sparkle + foam shimmer over the cached ground
  ctx.strokeStyle = 'rgba(255,255,255,.7)'; ctx.lineWidth = 2.2; ctx.lineCap = 'round';
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
    if (tileAtXY(G, x, y) !== T.WATER) continue;
    const s = hash(x, y);
    if (s < 0.68) continue; // sparse sparkles, no fish-scale pattern
    const px = x * TILE, py = y * TILE;
    const off = Math.sin(G.time * 1.7 + s * 9) * 5;
    ctx.beginPath();
    ctx.arc(px + 12 + s * 18 + off, py + ELEV + 8 + hash(x, y + 5) * 16, 6.5, 3.5, 5.9); ctx.stroke();
  }

  drawCrops(ctx, G, x0, x1, y0, y1);
  if (G.waypoint) drawRoute(ctx, G);

  // Depth-sorted sprites, culled to the view: objects, buildings, animals,
  // npcs, workers, merchant, player. Tall things sort by their base.
  const vx0 = cam.x - W / 2 / cam.zoom - 220, vx1 = cam.x + W / 2 / cam.zoom + 220;
  const vy0 = cam.y - H / 2 / (cam.zoom * SQUASH) - 160, vy1 = cam.y + H / 2 / (cam.zoom * SQUASH) + 160;
  const inView = (x, y) => x > vx0 && x < vx1 && y > vy0 && y < vy1;
  drawPlots(ctx, G);
  const sprites = [];
  // Everything stands on the terrain: draw lifted by the local height.
  // Depth still sorts by logical base y, so walking behind a building or
  // tree hides you and walking in front covers it — no clipping through.
  const lifted = (x, y, fn) => () => {
    ctx.save(); ctx.translate(0, -elevAt(G, x, y)); fn(); ctx.restore();
  };
  for (const o of G.world.objects) if (inView(o.x, o.y))
    sprites.push({ y: o.y, draw: lifted(o.x, o.y, () => drawObject(ctx, G, o)) });
  for (const b of G.world.buildings) if (inView(b.x + 80, b.y + 60)) {
    const baseY = b.y + (b.h || BUILDINGS[b.type]?.h || 3) * TILE;
    sprites.push({ y: baseY, draw: lifted(b.x + 60, baseY, () => drawBuilding(ctx, G, b)) });
  }
  for (const a of G.world.animals) if (!(G.player.riding && a === G.horse) && inView(a.x, a.y))
    sprites.push({ y: a.y, draw: lifted(a.x, a.y, () => drawAnimal(ctx, G, a)) });
  const NPC_SPRITE = { momo: 'mayor', baker: 'baker', fisher: 'fisher', kid: 'kid' };
  for (const n of G.world.npcs) if (inView(n.x, n.y))
    sprites.push({ y: n.y, draw: lifted(n.x, n.y, () =>
      drawPerson(ctx, n.x, n.y, n.color, n.icon, G.time, false, n.name, NPC_SPRITE[n.id], false, 'idle')) });
  const ROLE_ICON = { harvest: '🌾', water: '💧', collect: '🧺' };
  for (const w of G.workers) if (inView(w.x, w.y))
    sprites.push({ y: w.y, draw: lifted(w.x, w.y, () => drawPerson(ctx, w.x, w.y, '#5da873',
      ROLE_ICON[w.role] || w.icon, G.time + w.phase, w.moving, null, 'worker', false,
      w.moving ? 'walk' : (w.role === 'water' ? 'water' : 'work'))) });
  // Construction crew: two builders hammering at each unfinished site.
  for (const c of G.crew || []) if (inView(c.x, c.y))
    sprites.push({ y: c.y, draw: lifted(c.x, c.y, () => drawPerson(ctx, c.x, c.y, '#e8a13c',
      '🔨', G.time + c.phase, false, null, 'worker', false, 'hammer')) });
  if (G.merchant.present) sprites.push({ y: G.merchant.y,
    draw: lifted(G.merchant.x, G.merchant.y, () => drawMerchant(ctx, G)) });
  sprites.push({ y: G.player.y, draw: lifted(G.player.x, G.player.y, () => drawPlayer(ctx, G)) });
  sprites.sort((a, b) => a.y - b.y).forEach(s => s.draw());

  if (G.buildGhost) drawGhost(ctx, G);
  if (G.demolishTile) drawDemolishMark(ctx, G);
  drawEffects(ctx, G);
  ctx.restore();

  drawAtmosphere(ctx, G, W, H);
}

function drawCrops(ctx, G, x0, x1, y0, y1) {
  // Crops grow as little rows of plants on the bed, each kind with its own
  // silhouette: wheat ears, carrot tops, strawberry bushes, pumpkins, cane,
  // cotton bolls. Sorted back-to-front so rows overlap like the reference.
  const list = [...G.crops.values()]
    .filter(c => c.tx >= x0 && c.tx <= x1 && c.ty >= y0 && c.ty <= y1)
    .sort((a, b) => a.ty - b.ty);
  for (const c of list) {
    const px = c.tx * TILE + TILE / 2;
    const py = c.ty * TILE + TILE / 2 - elevAt(G, px, c.ty * TILE + TILE / 2);
    const def = CROPS[c.kind], g = Math.min(1, c.growth), t = G.time;
    const h = (8 + g * 30 * def.tall) / SQUASH;   // counter the ground squash
    const sway = Math.sin(t * 2 + px * 0.04) * 2.4 * g;
    ctx.fillStyle = 'rgba(70,50,30,.20)';
    ctx.beginPath(); ctx.ellipse(px + 3, py + 13, 17, 5.5, 0, 0, 6.29); ctx.fill();
    for (let i = -1; i <= 1; i++) {
      const bx = px + i * 12, by = py + 11 - Math.abs(i) * 2;
      const topX = bx + i * 3 + sway, topY = by - h;
      // leafy base
      ctx.fillStyle = g > 0.85 && c.kind === 'wheat' ? '#d9b84e' : '#4e9a4e';
      ctx.beginPath(); ctx.ellipse(bx, by - h * 0.32, 8.5, 6 + g * 4, 0, 0, 6.29); ctx.fill();
      ctx.fillStyle = g > 0.85 && c.kind === 'wheat' ? '#e8c85a' : '#63b45e';
      ctx.beginPath(); ctx.ellipse(bx - 3, by - h * 0.45, 6.5, 5 + g * 3.5, -0.4, 0, 6.29); ctx.fill();
      // stalk
      ctx.strokeStyle = g > 0.85 ? '#c9a83c' : '#3f8a4a'; ctx.lineWidth = 2.8; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(bx, by);
      ctx.quadraticCurveTo(bx + sway * 0.5, by - h * 0.6, topX, topY); ctx.stroke();
      if (g > 0.4) {
        if (c.kind === 'wheat' || c.kind === 'sugarcane') {
          ctx.fillStyle = def.color;
          ctx.beginPath(); ctx.ellipse(topX, topY - 4, 4.6, 9 + g * 5, sway * 0.04, 0, 6.29); ctx.fill();
          ctx.strokeStyle = 'rgba(160,120,40,.7)'; ctx.lineWidth = 1.4;
          for (let k = 0; k < 3; k++) { ctx.beginPath();
            ctx.moveTo(topX - 4, topY - 8 + k * 6); ctx.lineTo(topX + 4, topY - 11 + k * 6); ctx.stroke(); }
        } else if (c.kind === 'pumpkin') {
          ctx.fillStyle = def.color;
          ctx.beginPath(); ctx.ellipse(bx + 4, by - 4, 8 + g * 5, 6.5 + g * 4, 0, 0, 6.29); ctx.fill();
          ctx.strokeStyle = 'rgba(170,90,30,.65)'; ctx.lineWidth = 1.8;
          ctx.beginPath(); ctx.ellipse(bx + 4, by - 4, (8 + g * 5) * 0.55, 6.5 + g * 4, 0, 0, 6.29); ctx.stroke();
          ctx.fillStyle = '#4e9a4e'; ctx.fillRect(bx + 2.5, by - 13 - g * 4, 3.4, 6);
        } else if (c.kind === 'carrot') {
          ctx.fillStyle = def.color;
          ctx.beginPath(); ctx.ellipse(bx, by - 3, 5 + g * 3, 4 + g * 2, 0, 0, 6.29); ctx.fill();
          grassTuft(ctx, bx, by - 6, 0.8 + g * 0.5, t, 'rgba(62,150,70,.9)');
        } else { // strawberry / cotton: coloured fruit dots on the bush
          ctx.fillStyle = def.color;
          for (let k = 0; k < 4; k++) { ctx.beginPath();
            ctx.arc(bx - 7 + hash(c.tx + i * 3 + k, c.ty) * 14,
                    by - h * 0.25 - hash(c.tx, c.ty + k) * h * 0.45, 2.6 + g * 2.4, 0, 6.29); ctx.fill(); }
        }
      }
    }
    if (g >= 1) { // ready: glow ring + bouncing marker
      ctx.strokeStyle = 'rgba(255,215,106,.95)'; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.ellipse(px, py + 13, 18 + Math.sin(t * 4) * 2.5, 7, 0, 0, 6.29); ctx.stroke();
      ctx.font = '18px serif'; ctx.textAlign = 'center';
      ctx.fillText(ITEMS[c.kind].icon, px, py - h - 16 - Math.abs(Math.sin(t * 3.4)) * 6);
    } else if (!c.wet) {
      ctx.font = '15px serif'; ctx.textAlign = 'center';
      ctx.fillText('💧', px + 15, py - 18 + Math.sin(t * 3) * 2.5);
    }
    // maturity mini-bar
    ctx.fillStyle = 'rgba(255,250,238,.92)'; rr(ctx, px - 15, py + 16, 30, 6, 3); ctx.fill();
    ctx.fillStyle = g >= 1 ? '#f2b84b' : '#6abe6a'; rr(ctx, px - 14, py + 17, 28 * g, 4, 2); ctx.fill();
  }
}

function drawRoute(ctx, G) {
  const p = G.player, w = G.waypoint;
  const py = p.y - 6 - elevAt(G, p.x, p.y), wy = w.y - 6 - elevAt(G, w.x, w.y);
  ctx.strokeStyle = 'rgba(255,255,255,.95)'; ctx.lineWidth = 4; ctx.setLineDash([2, 12]); ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(p.x, py); ctx.lineTo(w.x, wy); ctx.stroke();
  ctx.setLineDash([]);
  ctx.font = '26px serif'; ctx.textAlign = 'center';
  ctx.fillText('🚩', w.x, wy - 8 - Math.abs(Math.sin(G.time * 3)) * 6);
}

const BUILDING_STYLE = {
  farmhouse: { name: 'Farmhouse', icon: '🏡', roof: '#d65a4a', wall: '#fff3df', w: 4, h: 3 },
  house:     { name: 'Cottage',   icon: '🏠', roof: '#e57ba0', wall: '#fdf3dd', w: 3, h: 3 },
  station:   { name: 'Station',   icon: '🚉', roof: '#5a9ec8', wall: '#eef6fb', w: 5, h: 3 },
};
export function buildingStyle(type) { return BUILDINGS[type] || BUILDING_STYLE[type] || BUILDING_STYLE.house; }

function drawWindow(ctx, x, y, w, h, lit) {
  ctx.fillStyle = '#8a5a38'; rr(ctx, x - 2, y - 2, w + 4, h + 4, 5); ctx.fill();
  ctx.fillStyle = lit ? '#ffe9a8' : '#bfe6f2'; rr(ctx, x, y, w, h, 4); ctx.fill();
  ctx.strokeStyle = 'rgba(138,90,56,.85)'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(x + w / 2, y); ctx.lineTo(x + w / 2, y + h);
  ctx.moveTo(x, y + h / 2); ctx.lineTo(x + w, y + h / 2); ctx.stroke();
  // flower box under the sill
  ctx.fillStyle = '#966f3e'; rr(ctx, x - 3, y + h + 3, w + 6, 8, 3); ctx.fill();
  drawFlower(ctx, x + 4, y + h + 3, 3, '#f49ac1');
  drawFlower(ctx, x + w / 2, y + h + 2, 3, '#ffd76a');
  drawFlower(ctx, x + w - 4, y + h + 3, 3, '#ff9d76');
}
function drawDoor(ctx, cx, base, w, h, color) {
  ctx.fillStyle = shade(color, 0.72);
  ctx.beginPath(); ctx.moveTo(cx - w / 2 - 3, base); ctx.lineTo(cx - w / 2 - 3, base - h + w / 2);
  ctx.arc(cx, base - h + w / 2, w / 2 + 3, Math.PI, 0); ctx.lineTo(cx + w / 2 + 3, base); ctx.closePath(); ctx.fill();
  ctx.fillStyle = color;
  ctx.beginPath(); ctx.moveTo(cx - w / 2, base); ctx.lineTo(cx - w / 2, base - h + w / 2);
  ctx.arc(cx, base - h + w / 2, w / 2, Math.PI, 0); ctx.lineTo(cx + w / 2, base); ctx.closePath(); ctx.fill();
  ctx.strokeStyle = 'rgba(90,55,30,.5)'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(cx, base - h + 6); ctx.lineTo(cx, base); ctx.stroke();
  ctx.fillStyle = '#ffd76a'; ctx.beginPath(); ctx.arc(cx + w / 2 - 7, base - h * 0.42, 3.2, 0, 6.29); ctx.fill();
  // stone step
  ctx.fillStyle = '#cfc4ae'; ctx.beginPath(); ctx.ellipse(cx, base + 4, w * 0.72, 6, 0, 0, 6.29); ctx.fill();
}

// Which painted sprite each building type wears. Coop / jam shop / cottage
// reuse the closest building art (small barn, bakery, farmhouse).
const BUILDING_SPRITE = {
  barn: 'barn', farmhouse: 'farmhouse', bakery: 'bakery', dairy: 'dairy',
  textile: 'textile', mill: 'mill', warehouse: 'warehouse', station: 'station',
  coop: 'barn', jamshop: 'bakery', house: 'farmhouse',
};

// Player-built fence: segments auto-join to neighbours — posts at every
// joint, two rails running to each connected side, corners and T-junctions
// capped with a ball post. Gates hang open and are walk-through. Everything
// sits on the tile grid, so an enclosure comes out ruler-straight.
export function fenceAt(G, tx, ty) {
  return G.world.buildings.find(b => (b.type === 'fence' || b.type === 'gate')
    && b.tx === tx && b.ty === ty);
}
function drawFence(ctx, G, b) {
  const cx = b.x + TILE / 2, base = b.y + TILE - 4;
  const n = { l: fenceAt(G, b.tx - 1, b.ty), r: fenceAt(G, b.tx + 1, b.ty),
              u: fenceAt(G, b.tx, b.ty - 1), d: fenceAt(G, b.tx, b.ty + 1) };
  shadow(ctx, cx, base + 4, 19);
  ctx.save(); ctx.translate(cx, base); ctx.scale(1, 1 / SQUASH);
  const rail = (x0, y0, x1, y1) => {
    ctx.strokeStyle = '#966f3e'; ctx.lineWidth = 7; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke();
    ctx.strokeStyle = '#c49a68'; ctx.lineWidth = 4.4;
    ctx.beginPath(); ctx.moveTo(x0, y0 - 1.6); ctx.lineTo(x1, y1 - 1.6); ctx.stroke();
  };
  const post = (x, tall = 34) => {
    ctx.fillStyle = '#8a6238'; rr(ctx, x - 4, -tall, 8, tall, 3.4); ctx.fill();
    ctx.fillStyle = '#c49a68'; rr(ctx, x - 4, -tall, 3.4, tall, 1.7); ctx.fill();
    ctx.fillStyle = '#a87f4e'; ctx.beginPath(); ctx.arc(x, -tall - 2, 5.4, 0, 6.29); ctx.fill();
    ctx.fillStyle = '#e2c491'; ctx.beginPath(); ctx.arc(x - 1.6, -tall - 3.6, 2, 0, 6.29); ctx.fill();
  };
  if (b.type === 'gate') {
    // Two gate posts and a little door swung open toward the viewer.
    post(-TILE / 2 + 3, 38); post(TILE / 2 - 3, 38);
    ctx.save(); ctx.translate(-TILE / 2 + 3, 0); ctx.rotate(-0.62);
    for (let i = 0; i < 3; i++) { ctx.fillStyle = i % 2 ? '#b08954' : '#c49a68';
      rr(ctx, 3 + i * 10, -30, 8.4, 30, 3); ctx.fill(); }
    ctx.strokeStyle = '#8a6238'; ctx.lineWidth = 4;
    ctx.beginPath(); ctx.moveTo(4, -24); ctx.lineTo(33, -7); ctx.stroke();
    ctx.fillStyle = '#ffd76a'; ctx.beginPath(); ctx.arc(31, -16, 3, 0, 6.29); ctx.fill();
    ctx.restore();
    ctx.restore(); return;
  }
  // rails to each connected neighbour (half-tile each way, they meet)
  if (n.l || (!n.r && !n.u && !n.d)) { rail(-TILE / 2, -26, 0, -26); rail(-TILE / 2, -13, 0, -13); }
  if (n.r || (!n.l && !n.u && !n.d)) { rail(0, -26, TILE / 2, -26); rail(0, -13, TILE / 2, -13); }
  if (n.u) { rail(0, -26, 0, -26 - TILE * 0.42); rail(0, -13, 0, -13 - TILE * 0.42); }
  if (n.d) { rail(0, -26, 0, -26 + TILE * 0.42); rail(0, -13, 0, -13 + TILE * 0.42); }
  // posts: centre joint always; end posts where a run terminates
  post(0);
  if (!n.l && (n.r || n.u || n.d)) post(-TILE / 2 + 2, 30);
  if (!n.r && (n.l || n.u || n.d)) post(TILE / 2 - 2, 30);
  ctx.restore();
}

// Buildings: painted sprite first; the code-drawn 3D box below is the
// fallback while the image loads (and for the construction scaffold).
function drawBuilding(ctx, G, b) {
  const st = buildingStyle(b.type);
  const w = (b.w || st.w) * TILE, h = (b.h || st.h) * TILE, x = b.x, y = b.y;
  if (b.type === 'fence' || b.type === 'gate') { drawFence(ctx, G, b); return; }
  if (b.type === 'lamp' || b.type === 'flowerbed' || b.type === 'road') {
    drawObject(ctx, G, { kind: b.type === 'road' ? 'flowers' : b.type, x: x + TILE / 2, y: y + TILE / 2, tx: b.tx, ty: b.ty, shake: 0 });
    return;
  }
  const spriteName = BUILDING_SPRITE[b.type];
  if (b.buildT <= 0 && spriteName && spriteReady(spriteName)) {
    const base = y + h - 2;
    // Building-to-person scale: a 72px person stands under a ~88px door
    // (door ≈ 1.2× person height) and the whole house towers over them.
    const sw = w * (b.type === 'coop' ? 1.28 : 1.5);
    const img = SPRITES[spriteName];
    const sh = sw * img.naturalHeight / img.naturalWidth;
    shadow(ctx, x + w / 2 + 8, base + 6, w * 0.56);
    drawSpriteW(ctx, spriteName, x + w / 2, base, sw);
    const topY = spriteTopY(spriteName, base, sh);
    // chimney smoke while a workshop is crafting (or the farmhouse is lived in)
    if (b.queue.length || b.type === 'farmhouse' || b.type === 'house') {
      const chx = x + w * 0.74, chy = topY + sh * 0.16 / SQUASH;
      for (let i = 0; i < 4; i++) { const ph = (G.time * 0.32 + i / 4) % 1;
        ctx.fillStyle = `rgba(255,255,255,${0.75 * (1 - ph)})`;
        ctx.beginPath(); ctx.arc(chx + Math.sin(ph * 6 + i) * 8 + ph * 18, chy - ph * 56, 6 + ph * 11, 0, 6.29); ctx.fill(); }
    }
    if (b.queue.length) {
      const job = b.queue[0];
      progressBar(ctx, x + 8, topY - 24, w - 16, 1 - job.t / job.total, '#5a9ec8', ITEMS[job.out].icon);
    }
    if (b.done.length) { ctx.font = '24px serif'; ctx.textAlign = 'center';
      ctx.fillText('🎁', x + w / 2, topY - 12 - Math.abs(Math.sin(G.time * 3.5)) * 6); }
    // wooden name sign at the foot of the sprite
    ctx.font = 'bold 13px Trebuchet MS, sans-serif'; ctx.textAlign = 'center';
    const label = `${st.icon} ${st.name}`;
    const tw = ctx.measureText(label).width + 18;
    ctx.fillStyle = '#a87f4e'; rr(ctx, x + w / 2 - tw / 2, base + 8, tw, 21, 8); ctx.fill();
    ctx.fillStyle = '#fff3df'; rr(ctx, x + w / 2 - tw / 2 + 2.5, base + 10.5, tw - 5, 16, 6); ctx.fill();
    ctx.fillStyle = '#6b4a2b'; ctx.fillText(label, x + w / 2, base + 23);
    // Stepping-stone path to the door — every house can be entered (E).
    ctx.fillStyle = 'rgba(216,201,168,.95)';
    for (let i = 0; i < 3; i++) { ctx.beginPath();
      ctx.ellipse(x + w / 2 + (i % 2 ? 5 : -5), base + 34 + i * 13, 13 - i * 2, 5.5, 0, 0, 6.29); ctx.fill(); }
    return;
  }
  const base = y + h - 4;
  const fw = w - 34;                       // front wall width
  const dx = 30, dy = -22;                 // depth offset for the side wall
  const wallH = (st.h >= 3 ? 78 : 58) / SQUASH;
  const roofH = (b.type === 'barn' ? 62 : 52) / SQUASH;
  const fx = x + 4, top = base - wallH, ridge = top - roofH;
  shadow(ctx, x + w / 2 + 10, base + 6, w * 0.58);
  if (b.buildT > 0) { // construction: foundation, scaffold, rising walls
    const p = 1 - b.buildT;
    ctx.fillStyle = '#cfc4ae'; rr(ctx, fx, base - 12, fw + dx, 14, 5); ctx.fill();
    ctx.fillStyle = shade(st.wall, 0.94);
    ctx.fillRect(fx + 4, base - wallH * p, fw - 8, wallH * p);
    ctx.strokeStyle = '#a87f4e'; ctx.lineWidth = 5; ctx.lineCap = 'round';
    [[fx, base], [fx + fw, base], [fx + fw + dx, base + dy]].forEach(([sx, sy]) => {
      ctx.beginPath(); ctx.moveTo(sx, sy); ctx.lineTo(sx, sy - wallH - roofH * 0.6); ctx.stroke(); });
    ctx.lineWidth = 4;
    ctx.beginPath(); ctx.moveTo(fx, top); ctx.lineTo(fx + fw + dx, top + dy);
    ctx.moveTo(fx, base - wallH * 0.5); ctx.lineTo(fx + fw, base - wallH * 0.5); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(fx, base); ctx.lineTo(fx + fw, top);
    ctx.moveTo(fx + fw, base); ctx.lineTo(fx, top); ctx.stroke();
    ctx.font = '26px serif'; ctx.textAlign = 'center';
    ctx.fillText('🔨', fx + fw / 2 + Math.sin(G.time * 6) * 10, base - wallH * 0.55);
    // staged build, per the design: foundation -> frame -> roof -> done
    const stage = p < 0.3 ? '🧱 Foundation' : p < 0.65 ? '🪵 Framing'
      : p < 0.92 ? '🏠 Roofing' : '🎀 Finishing touches';
    const secsLeft = Math.ceil(b.buildT * (BUILDINGS[b.type]?.buildSec || 10));
    ctx.font = 'bold 14px Trebuchet MS, sans-serif';
    const slabel = `${st.icon} ${st.name} — ${stage} · ${secsLeft}s`;
    const stw = ctx.measureText(slabel).width + 22;
    ctx.fillStyle = 'rgba(80,55,30,.92)'; rr(ctx, x + w / 2 - stw / 2, ridge - 52, stw, 26, 13); ctx.fill();
    ctx.fillStyle = '#fff7e8'; ctx.fillText(slabel, x + w / 2, ridge - 34);
    progressBar(ctx, x + 8, ridge - 18, w - 16, p, '#f2b84b', '🔨');
    return;
  }
  const lit = G.night > 0.2;
  // side wall (darker) then front wall
  ctx.fillStyle = shade(st.wall, 0.82);
  poly(ctx, [[fx + fw, base], [fx + fw + dx, base + dy], [fx + fw + dx, top + dy], [fx + fw, top]]); ctx.fill();
  ctx.fillStyle = st.wall;
  ctx.fillRect(fx, top, fw, wallH);
  // stone foundation strip
  ctx.fillStyle = '#b8ab90'; ctx.fillRect(fx, base - 13, fw, 13);
  ctx.fillStyle = shade('#b8ab90', 0.85);
  poly(ctx, [[fx + fw, base], [fx + fw + dx, base + dy], [fx + fw + dx, base + dy - 13], [fx + fw, base - 13]]); ctx.fill();
  ctx.fillStyle = 'rgba(120,105,80,.5)';
  for (let i = 0; i < Math.floor(fw / 22); i++) { ctx.beginPath();
    ctx.ellipse(fx + 12 + i * 22, base - 6, 8, 4.5, 0, 0, 6.29); ctx.fill(); }
  // timber framing on farm buildings
  if (['farmhouse', 'house', 'barn', 'coop'].includes(b.type)) {
    ctx.strokeStyle = b.type === 'barn' ? 'rgba(190,90,80,.85)' : 'rgba(160,115,70,.75)';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(fx + 3, top + 4); ctx.lineTo(fx + 3, base - 12);
    ctx.moveTo(fx + fw - 3, top + 4); ctx.lineTo(fx + fw - 3, base - 12);
    ctx.moveTo(fx, top + wallH * 0.42); ctx.lineTo(fx + fw, top + wallH * 0.42);
    ctx.moveTo(fx + 4, base - 13); ctx.lineTo(fx + fw * 0.3, top + wallH * 0.42);
    ctx.moveTo(fx + fw - 4, base - 13); ctx.lineTo(fx + fw * 0.7, top + wallH * 0.42);
    ctx.stroke();
  }
  // Roof planes running back to the ridge, then the gable front on top so
  // the house reads as a 3D box with a triangular face, not a pyramid.
  const cxF = fx + fw / 2;
  ctx.fillStyle = shade(st.roof, 0.88);
  poly(ctx, [[cxF, ridge], [fx + fw + 12, top + 6], [fx + fw + dx + 12, top + dy + 6], [cxF + dx, ridge + dy]]); ctx.fill();
  ctx.fillStyle = st.roof;
  poly(ctx, [[fx - 12, top + 6], [cxF, ridge], [cxF + dx, ridge + dy], [fx + dx - 12, top + dy + 6]]); ctx.fill();
  // gable front (cream triangle with timber trim) over the roof planes
  ctx.fillStyle = shade(st.wall, 0.98);
  poly(ctx, [[fx + 2, top + 2], [cxF, ridge + 10], [fx + fw - 2, top + 2]]); ctx.fill();
  ctx.strokeStyle = shade(st.roof, 0.78); ctx.lineWidth = 6; ctx.lineJoin = 'round';
  ctx.beginPath(); ctx.moveTo(fx - 6, top + 4); ctx.lineTo(cxF, ridge + 4); ctx.lineTo(fx + fw + 6, top + 4); ctx.stroke();
  if (['farmhouse', 'house', 'barn'].includes(b.type)) {
    ctx.strokeStyle = b.type === 'barn' ? 'rgba(190,90,80,.85)' : 'rgba(160,115,70,.8)';
    ctx.lineWidth = 4.4;
    ctx.beginPath(); ctx.moveTo(cxF, ridge + 16); ctx.lineTo(cxF, top + 2);
    ctx.moveTo(cxF, ridge + roofH * 0.55); ctx.lineTo(fx + fw * 0.24, top + 2);
    ctx.moveTo(cxF, ridge + roofH * 0.55); ctx.lineTo(fx + fw * 0.76, top + 2); ctx.stroke();
  }
  // tile scallops on both slopes
  ctx.strokeStyle = 'rgba(120,50,40,.35)'; ctx.lineWidth = 2.2;
  for (let row = 1; row <= 4; row++) {
    const f = row / 5;
    const lx = fx - 12 + (cxF - fx + 12) * f, ly = top + 6 + (ridge - top - 6) * f;
    const rx = fx + fw + 12 - (fx + fw + 12 - cxF) * f, ry = ly;
    ctx.beginPath(); ctx.moveTo(lx, ly); ctx.lineTo(lx + dx, ly + dy); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(rx, ry); ctx.lineTo(rx + dx, ry + dy); ctx.stroke();
  }
  // ridge cap
  ctx.strokeStyle = shade(st.roof, 0.7); ctx.lineWidth = 6; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(cxF, ridge); ctx.lineTo(cxF + dx, ridge + dy); ctx.stroke();
  // chimney with drifting smoke
  const chx = fx + fw * 0.72, chy = ridge + roofH * 0.34;
  ctx.fillStyle = '#a89a86'; ctx.fillRect(chx, chy - 34, 17, 38);
  ctx.fillStyle = '#8a7c66'; ctx.fillRect(chx - 3, chy - 40, 23, 9);
  if (b.queue.length || b.type === 'farmhouse' || b.type === 'house') {
    for (let i = 0; i < 4; i++) { const ph = (G.time * 0.32 + i / 4) % 1;
      ctx.fillStyle = `rgba(255,255,255,${0.8 * (1 - ph)})`;
      ctx.beginPath(); ctx.arc(chx + 8 + Math.sin(ph * 6 + i) * 8 + ph * 16, chy - 48 - ph * 52, 6 + ph * 11, 0, 6.29); ctx.fill(); }
  }
  // door + windows by type
  if (b.type === 'barn') {
    // big double doors with X braces + hay loft
    ctx.fillStyle = '#a84a3e'; rr(ctx, cxF - 30, base - 66, 60, 66, 6); ctx.fill();
    ctx.strokeStyle = '#f3d9c8'; ctx.lineWidth = 5;
    ctx.strokeRect(cxF - 30, base - 66, 60, 66);
    ctx.beginPath();
    ctx.moveTo(cxF - 30, base - 66); ctx.lineTo(cxF, base); ctx.moveTo(cxF, base - 66); ctx.lineTo(cxF - 30, base);
    ctx.moveTo(cxF, base - 66); ctx.lineTo(cxF + 30, base); ctx.moveTo(cxF + 30, base - 66); ctx.lineTo(cxF, base);
    ctx.stroke();
    drawWindow(ctx, cxF - 12, ridge + 26, 24, 22, lit);
    ctx.font = '20px serif'; ctx.textAlign = 'center'; ctx.fillText('🐄', cxF, top - 8);
  } else if (b.type === 'station') {
    drawDoor(ctx, cxF, base, 34, 58, '#5a7d9e');
    drawWindow(ctx, fx + 16, top + 26, 26, 26, lit);
    drawWindow(ctx, fx + fw - 42, top + 26, 26, 26, lit);
    // striped platform awning + clock
    for (let i = 0; i < 8; i++) { ctx.fillStyle = i % 2 ? '#fff6ea' : '#e57ba0';
      poly(ctx, [[fx + i * fw / 8, top + 12], [fx + (i + 1) * fw / 8, top + 12],
                 [fx + (i + 1) * fw / 8 + 8, top + 30], [fx + i * fw / 8 + 8, top + 30]]); ctx.fill(); }
    ctx.fillStyle = '#fff6ea'; ctx.beginPath(); ctx.arc(cxF, ridge + 34, 15, 0, 6.29); ctx.fill();
    ctx.strokeStyle = '#8a5a38'; ctx.lineWidth = 3.5; ctx.stroke();
    ctx.beginPath(); ctx.moveTo(cxF, ridge + 34); ctx.lineTo(cxF, ridge + 24);
    ctx.moveTo(cxF, ridge + 34); ctx.lineTo(cxF + 8, ridge + 38); ctx.stroke();
  } else {
    drawDoor(ctx, cxF, base, 32, 56, b.type === 'coop' ? '#c97e3c' : '#9a6a42');
    if (fw > 90) { drawWindow(ctx, fx + 14, top + 30, 24, 24, lit);
      drawWindow(ctx, fx + fw - 38, top + 30, 24, 24, lit); }
    else drawWindow(ctx, fx + 12, top + 24, 22, 22, lit);
    drawWindow(ctx, cxF - 10, ridge + 30, 20, 18, lit);   // attic window
    // side window
    ctx.save(); ctx.translate(fx + fw + dx / 2, top + dy + wallH * 0.4); ctx.transform(1, dy / dx, 0, 1, 0, 0);
    drawWindow(ctx, -10, -12, 20, 22, lit); ctx.restore();
  }
  // bushes, flowers and clutter hugging the base — lived-in, like the art
  const seedB = hash(b.tx, b.ty);
  for (let i = 0; i < 4; i++) {
    const bx = fx + 6 + i * (fw / 3.4) + (hash(b.tx + i, b.ty) - 0.5) * 12;
    if (Math.abs(bx - cxF) < 26) continue;
    ctx.fillStyle = i % 2 ? '#5da873' : '#6abe6a';
    ctx.beginPath(); ctx.arc(bx, base - 8, 13, 0, 6.29); ctx.arc(bx + 11, base - 5, 10, 0, 6.29); ctx.fill();
    drawFlower(ctx, bx - 4, base - 14, 3.2, ['#f49ac1', '#ffd76a', '#ffffff'][i % 3]);
    drawFlower(ctx, bx + 8, base - 10, 2.8, '#ff9d76');
  }
  if (seedB > 0.35) drawObject(ctx, G, { kind: 'barrel', x: fx + fw + dx - 6, y: base + dy + 14, tx: b.tx, ty: b.ty, shake: 0 });
  if (seedB < 0.65) drawObject(ctx, G, { kind: 'crate', x: fx - 2, y: base + 6, tx: b.tx, ty: b.ty, shake: 0 });
  // workshop production progress / finished goods
  if (b.queue.length) {
    const job = b.queue[0];
    progressBar(ctx, x + 8, ridge + dy - 30, w - 16, 1 - job.t / job.total, '#5a9ec8', ITEMS[job.out].icon);
  }
  if (b.done.length) { ctx.font = '22px serif'; ctx.textAlign = 'center';
    ctx.fillText('🎁', cxF, ridge - 14 - Math.abs(Math.sin(G.time * 3.5)) * 6); }
  // wooden name sign
  ctx.font = 'bold 13px Trebuchet MS, sans-serif'; ctx.textAlign = 'center';
  const label = `${st.icon} ${st.name}`;
  const tw = ctx.measureText(label).width + 18;
  ctx.fillStyle = '#a87f4e'; rr(ctx, cxF - tw / 2, base + 8, tw, 21, 8); ctx.fill();
  ctx.fillStyle = '#fff3df'; rr(ctx, cxF - tw / 2 + 2.5, base + 10.5, tw - 5, 16, 6); ctx.fill();
  ctx.fillStyle = '#6b4a2b'; ctx.fillText(label, cxF, base + 23);
}

export function progressBar(ctx, x, y, w, frac, color, icon) {
  ctx.fillStyle = 'rgba(255,250,238,.95)'; rr(ctx, x, y, w, 13, 7); ctx.fill();
  ctx.fillStyle = color; if (frac > 0.02) { rr(ctx, x + 2, y + 2, (w - 4) * Math.min(1, frac), 9, 5); ctx.fill(); }
  if (icon) { ctx.font = '12px serif'; ctx.textAlign = 'left'; ctx.fillText(icon, x + 3, y + 11); }
  ctx.font = 'bold 10px Trebuchet MS, sans-serif'; ctx.fillStyle = '#6b4a2b'; ctx.textAlign = 'right';
  ctx.fillText(Math.round(frac * 100) + '%', x + w - 4, y + 11);
}

// Painted-sprite objects: kind -> [sprite, height] or [sprite, width, 'w'].
// Waterfall / hot spring / pier / well / bush / bamboo / flowers / tuft /
// crate / pumpkins / trough / signpost stay code-drawn (animated water,
// steam and boats read better in code than as a still sprite).
// One shared tree scale: every broadleaf/fruit tree stands 150px (about
// twice a person), pines a little taller, sakura a touch lower — with only
// a ±5% per-tree natural variation, never a jumble of sizes.
const OBJECT_SPRITE = {
  tree: ['tree', 150], pine: ['pine', 170], sakura: ['sakura', 146],
  apple: ['apple', 150], peach: ['peach', 150], pear: ['pear', 150],
  windmill: ['windmill', 210], lighthouse: ['lighthouse', 222], clocktower: ['clocktower', 232],
  stall: ['stall', 132, 'w'], beehive: ['beehive', 58], fence: ['fence', 54, 'w'],
  lamp: ['lamp', 76], barrel: ['barrel', 46], hay: ['hay', 60, 'w'],
  sunflower: ['sunflower', 68], lavender: ['lavender', 58, 'w'], mushroom: ['mushroom', 50],
  rock: ['rock', 58, 'w'], stump: ['stump', 52, 'w'], scarecrow: ['scarecrow', 84],
  umbrella: ['umbrella', 78, 'w'],
};
const SWAY_KINDS = ['tree', 'pine', 'sakura', 'apple', 'peach', 'pear', 'sunflower', 'lavender'];
const TREE_KINDS = ['tree', 'pine', 'sakura', 'apple', 'peach', 'pear'];

function drawObject(ctx, G, o) {
  const { x, y } = o, t = G.time, sway = Math.sin(t * 1.8 + x * 0.03) * 2.4;
  const shake = o.shake > 0 ? Math.sin(t * 40) * 3.5 * o.shake : 0;
  const big = [...TREE_KINDS, 'windmill', 'lighthouse', 'waterfall', 'clocktower'].includes(o.kind);
  shadow(ctx, x, y + 8, big ? 42 : 19);
  const sp = OBJECT_SPRITE[o.kind];
  if (sp && spriteReady(sp[0])) {
    const rot = SWAY_KINDS.includes(o.kind) ? Math.sin(t * 1.6 + x * 0.04) * 0.018 : 0;
    // ±5% natural variation for trees, identical scale otherwise
    const vary = TREE_KINDS.includes(o.kind) ? 0.95 + hash(o.tx, o.ty) * 0.1 : 1;
    if (sp[2] === 'w') drawSpriteW(ctx, sp[0], x + shake, y + 12, sp[1] * vary, { rot });
    else drawSpriteH(ctx, sp[0], x + shake, y + 12, sp[1] * vary, { rot });
    // living overlays the still sprite cannot do itself
    if (o.kind === 'lamp' && G.night > 0.12) {
      const grad = ctx.createRadialGradient(x, y - 62, 3, x, y - 62, 78);
      grad.addColorStop(0, `rgba(255,224,150,${0.55 * G.night + 0.12})`);
      grad.addColorStop(1, 'rgba(255,224,150,0)');
      ctx.fillStyle = grad; ctx.beginPath(); ctx.arc(x, y - 62, 78, 0, 6.29); ctx.fill();
    }
    if (o.kind === 'lighthouse' && G.night > 0.2) {
      const a = t * 0.5, ly = y + 12 - 208 / SQUASH * 0.82;
      const grad = ctx.createRadialGradient(x, ly, 4, x, ly, 250);
      grad.addColorStop(0, 'rgba(255,233,168,.5)'); grad.addColorStop(1, 'rgba(255,233,168,0)');
      ctx.fillStyle = grad; ctx.beginPath(); ctx.moveTo(x, ly);
      ctx.arc(x, ly, 250, a - 0.15, a + 0.15); ctx.closePath(); ctx.fill();
    }
    if (o.kind === 'sakura') {
      ctx.fillStyle = 'rgba(247,195,217,.9)';
      for (let i = 0; i < 5; i++) { const ph = (t * 0.13 + hash(o.tx + i, o.ty)) % 1;
        ctx.beginPath(); ctx.ellipse(x - 26 + ph * 58, y - 84 + ph * 92, 4.2, 2.6, ph * 5, 0, 6.29); ctx.fill(); }
    }
    if (o.kind === 'beehive') {
      for (let i = 0; i < 3; i++) { const a = t * 2.6 + i * 2.1;
        const bx = x + Math.cos(a) * 30, by = y - 34 + Math.sin(a * 1.7) * 11;
        ctx.fillStyle = '#f2c14e'; ctx.beginPath(); ctx.ellipse(bx, by, 4.4, 3.4, a, 0, 6.29); ctx.fill();
        ctx.fillStyle = 'rgba(255,255,255,.85)';
        ctx.beginPath(); ctx.ellipse(bx, by - 4.4, 4.6, 2.2, 0.4, 0, 6.29); ctx.fill(); }
    }
    return;
  }
  ctx.save(); ctx.translate(x + shake, y);
  ctx.scale(1, 1 / SQUASH);   // upright things stand up out of the tilted ground
  if (o.kind === 'pine') {
    ctx.fillStyle = '#7d5230';
    poly(ctx, [[-6, 8], [-3, -18], [3, -18], [6, 8]]); ctx.fill();
    const tiers = [['#2f7d4f', 52, -14], ['#3f9a5f', 42, -40], ['#54b56e', 31, -64], ['#6abe6a', 20, -86]];
    tiers.forEach(([c, w, yy], i) => {
      ctx.fillStyle = c;
      ctx.beginPath();
      ctx.moveTo(-w / 2 + sway * i * 0.35, yy);
      ctx.quadraticCurveTo(-w * 0.22, yy - 16, sway * i * 0.35, yy - 34);
      ctx.quadraticCurveTo(w * 0.22, yy - 16, w / 2 + sway * i * 0.35, yy);
      ctx.quadraticCurveTo(0, yy + 9, -w / 2 + sway * i * 0.35, yy);
      ctx.fill();
      ctx.fillStyle = 'rgba(255,255,220,.20)';
      ctx.beginPath(); ctx.ellipse(-w * 0.16 + sway * i * 0.35, yy - 15, w * 0.2, 7, -0.5, 0, 6.29); ctx.fill();
    });
    grassTuft(ctx, -14, 10, 0.8, t); grassTuft(ctx, 15, 11, 0.7, t);
  } else if (o.kind === 'tree' || o.kind === 'sakura' || o.kind === 'apple') {
    // gnarled trunk with a branch fork
    ctx.fillStyle = '#7d5230';
    poly(ctx, [[-7, 10], [-4, -26], [-13, -44], [-7, -47], [0, -32], [8, -48], [13, -44], [5, -26], [7, 10]]); ctx.fill();
    ctx.fillStyle = 'rgba(90,55,30,.55)';
    ctx.beginPath(); ctx.ellipse(-2, -8, 2.6, 9, 0.2, 0, 6.29); ctx.fill();
    const cols = o.kind === 'sakura' ? ['#f2a9c6', '#f7c3d9', '#fbd9e8', '#f49ac1']
      : o.kind === 'apple' ? ['#4e9a5e', '#5da873', '#7ec86a', '#8fd07c']
      : ['#5da873', '#6abe6a', '#8fd07c', '#a8e294'];
    // layered canopy puffs, dark at the bottom, lit on top-left
    const puffs = [[-24, -46, 24], [24, -46, 24], [0, -58, 30], [-15, -74, 25], [16, -74, 25], [0, -88, 26]];
    puffs.forEach(([pxx, pyy, r], i) => {
      ctx.fillStyle = cols[Math.min(3, Math.floor(i / 2))];
      ctx.beginPath(); ctx.arc(pxx + sway * (0.5 + i * 0.12), pyy, r, 0, 6.29); ctx.fill();
    });
    ctx.fillStyle = 'rgba(255,255,230,.28)';
    ctx.beginPath(); ctx.ellipse(-13 + sway, -86, 17, 10, -0.5, 0, 6.29); ctx.fill();
    ctx.beginPath(); ctx.ellipse(-27 + sway, -58, 11, 7, -0.4, 0, 6.29); ctx.fill();
    // leaf-cluster texture so canopies are not flat lollipops
    for (let i = 0; i < 16; i++) {
      const lx = -34 + hash(o.tx + i * 3, o.ty) * 68, ly = -102 + hash(o.tx, o.ty + i * 3) * 62;
      ctx.fillStyle = i % 3 ? 'rgba(255,255,235,.16)' : 'rgba(40,110,60,.20)';
      ctx.beginPath(); ctx.arc(lx + sway, ly, 4.6 + hash(i, o.tx) * 3.4, 0, 6.29); ctx.fill();
    }
    if (o.kind === 'apple') {
      for (let i = 0; i < 9; i++) {
        const ax = -30 + hash(o.tx + i, o.ty) * 60, ay = -92 + hash(o.tx, o.ty + i) * 52;
        ctx.fillStyle = '#e84a4a'; ctx.beginPath(); ctx.arc(ax, ay, 5, 0, 6.29); ctx.fill();
        ctx.fillStyle = 'rgba(255,255,255,.65)'; ctx.beginPath(); ctx.arc(ax - 1.8, ay - 1.8, 1.7, 0, 6.29); ctx.fill();
      }
    }
    if (o.kind === 'sakura') {
      ctx.fillStyle = 'rgba(247,195,217,.9)';
      for (let i = 0; i < 6; i++) { const ph = (t * 0.13 + hash(o.tx + i, o.ty)) % 1;
        ctx.beginPath(); ctx.ellipse(-24 + ph * 56, -56 + ph * 62, 4.2, 2.6, ph * 5, 0, 6.29); ctx.fill(); }
      ctx.fillStyle = 'rgba(247,195,217,.5)';
      ctx.beginPath(); ctx.ellipse(0, 10, 26, 6, 0, 0, 6.29); ctx.fill();
    }
    grassTuft(ctx, -17, 12, 0.85, t); grassTuft(ctx, 18, 12, 0.75, t);
  } else if (o.kind === 'bamboo') {
    for (let i = -2; i <= 2; i++) {
      const bx = i * 9, bh = 74 - Math.abs(i) * 12 + hash(o.tx + i, o.ty) * 14;
      ctx.strokeStyle = i % 2 ? '#5da873' : '#6abe6a'; ctx.lineWidth = 6; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(bx, 10);
      ctx.quadraticCurveTo(bx + sway, 10 - bh * 0.6, bx + sway * 1.8, 10 - bh); ctx.stroke();
      ctx.strokeStyle = 'rgba(62,138,66,.8)'; ctx.lineWidth = 2.4;
      for (let k = 1; k < 4; k++) { ctx.beginPath();
        ctx.moveTo(bx - 3.5, 10 - bh * k / 4); ctx.lineTo(bx + 3.5, 10 - bh * k / 4); ctx.stroke(); }
      ctx.fillStyle = '#7ec86a';
      ctx.beginPath(); ctx.ellipse(bx + sway * 1.8 - 9, 8 - bh, 11, 4, -0.6, 0, 6.29); ctx.fill();
      ctx.beginPath(); ctx.ellipse(bx + sway * 1.8 + 9, 2 - bh, 11, 4, 0.6, 0, 6.29); ctx.fill();
    }
  } else if (o.kind === 'rock') {
    ctx.fillStyle = '#a8a294';
    poly(ctx, [[-24, 9], [-15, -16], [4, -26], [22, -10], [24, 9]]); ctx.fill();
    ctx.fillStyle = '#c9c2b2';
    poly(ctx, [[-15, -16], [4, -26], [12, -8], [-5, -4]]); ctx.fill();
    ctx.fillStyle = '#8f897c';
    poly(ctx, [[12, -8], [22, -10], [24, 9], [10, 9]]); ctx.fill();
    ctx.fillStyle = 'rgba(110,170,90,.75)';
    ctx.beginPath(); ctx.ellipse(-8, -19, 9, 4, -0.4, 0, 6.29); ctx.fill();
    grassTuft(ctx, -20, 12, 0.7, t); drawFlower(ctx, 19, 8, 3, '#ffffff');
  } else if (o.kind === 'bush' || o.kind === 'mushroom') {
    const cols = ['#4e9a5e', '#5da873', '#7ec86a'];
    [[-14, -8, 17], [13, -7, 15], [0, -18, 19]].forEach(([bx, by, r], i) => {
      ctx.fillStyle = cols[i]; ctx.beginPath(); ctx.arc(bx, by, r, 0, 6.29); ctx.fill(); });
    ctx.fillStyle = 'rgba(255,255,230,.3)';
    ctx.beginPath(); ctx.ellipse(-7, -27, 10, 6, -0.5, 0, 6.29); ctx.fill();
    if (o.kind === 'mushroom') {
      [[-13, 6, 11], [7, 8, 14], [20, 7, 8]].forEach(([mx, my, r]) => {
        ctx.fillStyle = '#fdf3dd'; rr(ctx, mx - 3.5, my - r * 0.7, 7, r * 0.9, 3); ctx.fill();
        ctx.fillStyle = '#e84a4a';
        ctx.beginPath(); ctx.arc(mx, my - r * 0.6, r, Math.PI, 0); ctx.closePath(); ctx.fill();
        ctx.fillStyle = '#ffffff';
        ctx.beginPath(); ctx.arc(mx - r * 0.4, my - r * 1.05, 2.4, 0, 6.29); ctx.fill();
        ctx.beginPath(); ctx.arc(mx + r * 0.35, my - r * 0.9, 1.9, 0, 6.29); ctx.fill();
      });
    } else {
      for (let i = 0; i < 8; i++) {
        const bx = -20 + hash(o.tx + i, o.ty) * 42, by = -30 + hash(o.tx, o.ty + i) * 26;
        ctx.fillStyle = '#7a5ac8'; ctx.beginPath(); ctx.arc(bx, by, 4.4, 0, 6.29); ctx.fill();
        ctx.fillStyle = 'rgba(255,255,255,.6)'; ctx.beginPath(); ctx.arc(bx - 1.5, by - 1.5, 1.5, 0, 6.29); ctx.fill();
      }
    }
  } else if (o.kind === 'fence') {
    ctx.fillStyle = '#c49a68';
    rr(ctx, -21, -16, 42, 6, 3); ctx.fill(); rr(ctx, -21, -5, 42, 6, 3); ctx.fill();
    ctx.fillStyle = 'rgba(255,240,210,.45)'; ctx.fillRect(-21, -16, 42, 2);
    [-18, -3, 12].forEach(fx => {
      ctx.fillStyle = '#966f3e'; rr(ctx, fx, -23, 7.5, 33, 3); ctx.fill();
      ctx.fillStyle = '#b08954';
      poly(ctx, [[fx, -23], [fx + 3.75, -29], [fx + 7.5, -23]]); ctx.fill();
      ctx.fillStyle = 'rgba(90,60,35,.6)'; ctx.beginPath(); ctx.arc(fx + 3.75, -13, 1.6, 0, 6.29); ctx.fill();
    });
    grassTuft(ctx, -12, 12, 0.6, t); drawFlower(ctx, 16, 9, 2.8, '#f49ac1');
  } else if (o.kind === 'beehive') {
    ctx.fillStyle = '#8a5a38'; ctx.fillRect(-3.5, -4, 7, 16);
    ctx.fillRect(-16, -8, 32, 5);
    // stacked golden skep rings
    for (let i = 0; i < 4; i++) {
      const rw = 30 - i * 4.5, ry = -10 - i * 10;
      ctx.fillStyle = i % 2 ? '#eab54a' : '#f2c14e';
      ctx.beginPath(); ctx.ellipse(0, ry, rw / 2, 8.5, 0, 0, 6.29); ctx.fill();
      ctx.fillStyle = 'rgba(255,240,190,.55)';
      ctx.beginPath(); ctx.ellipse(-rw * 0.22, ry - 3, rw * 0.24, 3.4, -0.3, 0, 6.29); ctx.fill();
    }
    ctx.fillStyle = '#6b4a2b'; ctx.beginPath(); ctx.ellipse(0, -16, 4.5, 3.4, 0, 0, 6.29); ctx.fill();
    for (let i = 0; i < 4; i++) { const a = t * 2.6 + i * 1.7;
      const bx = Math.cos(a) * 27, by = -30 + Math.sin(a * 1.7) * 12;
      ctx.fillStyle = '#f2c14e'; ctx.beginPath(); ctx.ellipse(bx, by, 4.4, 3.4, a, 0, 6.29); ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,.8)';
      ctx.beginPath(); ctx.ellipse(bx, by - 4.4, 4.6, 2.2, 0.4, 0, 6.29); ctx.fill();
      ctx.fillStyle = '#3a2c20'; ctx.fillRect(bx - 1, by - 3, 2, 6); }
    drawFlower(ctx, -16, 9, 3, '#ffd76a'); drawFlower(ctx, 17, 10, 3, '#f49ac1');
  } else if (o.kind === 'windmill') {
    // tapered stone tower, tiled cone cap, lattice sails
    ctx.fillStyle = '#f3e3c2';
    poly(ctx, [[-27, 12], [-18, -84], [18, -84], [27, 12]]); ctx.fill();
    ctx.fillStyle = 'rgba(190,160,115,.45)';
    poly(ctx, [[6, -84], [18, -84], [27, 12], [10, 12]]); ctx.fill();
    ctx.fillStyle = '#b8ab90'; ctx.fillRect(-27, -2, 54, 14);
    drawDoor(ctx, 0, 12, 24, 40, '#8a5a38');
    drawWindow(ctx, -9, -66, 18, 20, G.night > 0.2);
    ctx.fillStyle = '#c65a4a';
    poly(ctx, [[-24, -82], [0, -122], [24, -82]]); ctx.fill();
    ctx.strokeStyle = 'rgba(140,60,45,.55)'; ctx.lineWidth = 2.4;
    for (let i = 1; i < 4; i++) { ctx.beginPath();
      ctx.moveTo(-24 + i * 6, -82 - i * 10); ctx.lineTo(24 - i * 6, -82 - i * 10); ctx.stroke(); }
    ctx.save(); ctx.translate(0, -92); ctx.rotate(t * 0.5);
    for (let i = 0; i < 4; i++) {
      ctx.rotate(Math.PI / 2);
      ctx.fillStyle = 'rgba(255,250,238,.96)';
      poly(ctx, [[3, -6], [17, -14], [17, -74], [3, -66]]); ctx.fill();
      ctx.strokeStyle = '#966f3e'; ctx.lineWidth = 3.4; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(3, -72); ctx.stroke();
      ctx.lineWidth = 1.8;
      for (let k = 1; k < 5; k++) { ctx.beginPath();
        ctx.moveTo(3 + k * 0.2, -14 - k * 12); ctx.lineTo(17, -20 - k * 12); ctx.stroke(); }
    }
    ctx.restore();
    ctx.fillStyle = '#8a5a38'; ctx.beginPath(); ctx.arc(0, -92, 8, 0, 6.29); ctx.fill();
    ctx.fillStyle = '#ffd76a'; ctx.beginPath(); ctx.arc(0, -92, 3.6, 0, 6.29); ctx.fill();
    drawFlower(ctx, -30, 10, 4, '#ffd76a'); drawFlower(ctx, 31, 11, 4, '#c9a7eb');
    grassTuft(ctx, -34, 13, 0.9, t); grassTuft(ctx, 35, 13, 0.9, t);
  } else if (o.kind === 'clocktower') {
    // village clock tower: stone shaft, twin clock faces, blue spire, ivy
    ctx.fillStyle = '#e8dcc4'; ctx.fillRect(-26, -118, 52, 130);
    ctx.fillStyle = 'rgba(190,165,125,.5)'; ctx.fillRect(10, -118, 16, 130);
    ctx.fillStyle = '#b8ab90'; ctx.fillRect(-30, -6, 60, 18);
    ctx.strokeStyle = 'rgba(160,140,105,.6)'; ctx.lineWidth = 2;
    for (let i = 0; i < 5; i++) { ctx.beginPath();
      ctx.moveTo(-26, -96 + i * 22); ctx.lineTo(26, -96 + i * 22); ctx.stroke(); }
    drawDoor(ctx, 0, 12, 26, 44, '#7d5a30');
    drawWindow(ctx, -9, -62, 18, 22, G.night > 0.2);
    // clock faces (front + side)
    [[-13, -98, 14], [15, -94, 11]].forEach(([fx, fy, r]) => {
      ctx.fillStyle = '#fff6ea'; ctx.beginPath(); ctx.arc(fx, fy, r, 0, 6.29); ctx.fill();
      ctx.strokeStyle = '#b08954'; ctx.lineWidth = 3.4; ctx.stroke();
      ctx.strokeStyle = '#6b4a2b'; ctx.lineWidth = 2.6; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(fx, fy); ctx.lineTo(fx, fy - r * 0.62);
      ctx.moveTo(fx, fy); ctx.lineTo(fx + r * 0.5, fy + r * 0.28); ctx.stroke();
      ctx.fillStyle = '#c65a4a'; ctx.beginPath(); ctx.arc(fx, fy, 2.6, 0, 6.29); ctx.fill();
    });
    // blue tiled spire with gold finial
    ctx.fillStyle = '#5a9ec8';
    poly(ctx, [[-34, -116], [0, -176], [34, -116]]); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,.3)';
    poly(ctx, [[0, -176], [34, -116], [12, -116]]); ctx.fill();
    ctx.strokeStyle = 'rgba(50,110,160,.6)'; ctx.lineWidth = 2.2;
    for (let i = 1; i < 4; i++) { ctx.beginPath();
      ctx.moveTo(-34 + i * 8.5, -116 - i * 15); ctx.lineTo(34 - i * 8.5, -116 - i * 15); ctx.stroke(); }
    ctx.strokeStyle = '#b08954'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(0, -176); ctx.lineTo(0, -190); ctx.stroke();
    ctx.fillStyle = '#ffd76a'; ctx.beginPath(); ctx.arc(0, -194, 5, 0, 6.29); ctx.fill();
    // climbing ivy + flowers
    ctx.fillStyle = '#5da873';
    for (let i = 0; i < 9; i++) { ctx.beginPath();
      ctx.arc(-24 + hash(i, 3) * 14, -8 - i * 12, 6.5 - i * 0.3, 0, 6.29); ctx.fill(); }
    drawFlower(ctx, -26, -34, 3.4, '#f49ac1'); drawFlower(ctx, -20, -70, 3.2, '#ffd76a');
    drawFlower(ctx, 28, 8, 4, '#f49ac1'); drawFlower(ctx, -30, 10, 4, '#ffffff');
    grassTuft(ctx, 32, 13, 0.9, t);
  } else if (o.kind === 'stall') {
    // market stall: striped awning, counter piled with produce, bunting
    const stripe = hash(o.tx, o.ty) > 0.5 ? '#e57ba0' : '#5a9ec8';
    ctx.fillStyle = '#966f3e';
    ctx.fillRect(-34, -58, 6, 70); ctx.fillRect(28, -58, 6, 70);
    ctx.fillStyle = '#b08954'; rr(ctx, -38, -22, 76, 30, 5); ctx.fill();
    ctx.fillStyle = '#8a6a42'; rr(ctx, -38, -22, 76, 8, 4); ctx.fill();
    // produce piles
    const goods = [['#e84a4a', -24], ['#f2a63c', -8], ['#7ec86a', 8], ['#f7d98a', 24]];
    goods.forEach(([c, gx]) => {
      ctx.fillStyle = '#966f3e'; rr(ctx, gx - 9, -30, 18, 10, 3); ctx.fill();
      ctx.fillStyle = c;
      for (let i = 0; i < 5; i++) { ctx.beginPath();
        ctx.arc(gx - 6 + (i % 3) * 6, -32 - Math.floor(i / 3) * 6, 4.4, 0, 6.29); ctx.fill(); }
    });
    // awning with scalloped edge
    for (let i = 0; i < 6; i++) { ctx.fillStyle = i % 2 ? '#fff6ea' : stripe;
      poly(ctx, [[-42 + i * 14, -58], [-28 + i * 14, -58], [-24 + i * 14, -80], [-38 + i * 14, -80]]); ctx.fill(); }
    ctx.fillStyle = stripe;
    for (let i = 0; i < 6; i++) { ctx.beginPath();
      ctx.arc(-35 + i * 14, -57, 7, 0, Math.PI); ctx.fill(); }
    // bunting
    ctx.strokeStyle = 'rgba(120,90,60,.7)'; ctx.lineWidth = 1.8;
    ctx.beginPath(); ctx.moveTo(-38, -52); ctx.quadraticCurveTo(0, -40, 38, -52); ctx.stroke();
    ['#f49ac1', '#ffd76a', '#7ec86a', '#5a9ec8', '#ff9d76'].forEach((c, i) => {
      const bx = -28 + i * 14, by = -47 + Math.sin(i / 4 * Math.PI) * 5;
      ctx.fillStyle = c; poly(ctx, [[bx - 5, by], [bx + 5, by], [bx, by + 10]]); ctx.fill();
    });
    drawFlower(ctx, -40, 10, 3.4, '#f49ac1'); drawFlower(ctx, 41, 11, 3.4, '#ffd76a');
  } else if (o.kind === 'lighthouse') {
    // rocky base
    ctx.fillStyle = '#a8a294';
    poly(ctx, [[-34, 14], [-22, -6], [20, -8], [34, 14]]); ctx.fill();
    ctx.fillStyle = '#c9c2b2';
    poly(ctx, [[-22, -6], [2, -10], [8, 4], [-12, 6]]); ctx.fill();
    // tapered striped tower with shading
    for (let i = 0; i < 5; i++) {
      const wBot = 42 - i * 4.4, wTop = 42 - (i + 1) * 4.4, yBot = 10 - i * 24, yTop = yBot - 24;
      ctx.fillStyle = i % 2 ? '#e84a4a' : '#fff6ea';
      poly(ctx, [[-wBot / 2, yBot], [wBot / 2, yBot], [wTop / 2, yTop], [-wTop / 2, yTop]]); ctx.fill();
      ctx.fillStyle = 'rgba(120,80,60,.18)';
      poly(ctx, [[wBot * 0.18, yBot], [wBot / 2, yBot], [wTop / 2, yTop], [wTop * 0.18, yTop]]); ctx.fill();
    }
    drawDoor(ctx, 0, 12, 20, 34, '#7d5a30');
    drawWindow(ctx, -7, -66, 14, 16, true);
    // gallery + lamp room + dome
    ctx.fillStyle = '#6b4a2b'; rr(ctx, -20, -118, 40, 8, 4); ctx.fill();
    ctx.strokeStyle = '#6b4a2b'; ctx.lineWidth = 2.4;
    for (let i = -3; i <= 3; i++) { ctx.beginPath();
      ctx.moveTo(i * 6, -118); ctx.lineTo(i * 6, -130); ctx.stroke(); }
    ctx.beginPath(); ctx.moveTo(-20, -130); ctx.lineTo(20, -130); ctx.stroke();
    ctx.fillStyle = '#ffe9a8'; rr(ctx, -13, -146, 26, 20, 5); ctx.fill();
    ctx.fillStyle = '#fff3c4'; ctx.beginPath(); ctx.arc(0, -136, 7.5, 0, 6.29); ctx.fill();
    ctx.fillStyle = '#5a9ec8';
    ctx.beginPath(); ctx.arc(0, -146, 17, Math.PI, 0); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#ffd76a'; ctx.beginPath(); ctx.arc(0, -166, 4.4, 0, 6.29); ctx.fill();
    if (G.night > 0.2) { const a = t * 0.5;
      const grad = ctx.createRadialGradient(0, -136, 4, 0, -136, 230);
      grad.addColorStop(0, 'rgba(255,233,168,.55)'); grad.addColorStop(1, 'rgba(255,233,168,0)');
      ctx.fillStyle = grad; ctx.beginPath(); ctx.moveTo(0, -136);
      ctx.arc(0, -136, 230, a - 0.15, a + 0.15); ctx.closePath(); ctx.fill(); }
    drawFlower(ctx, -30, 12, 3.6, '#f49ac1'); grassTuft(ctx, 30, 14, 0.85, t);
  } else if (o.kind === 'waterfall') {
    // cliff rocks with moss, two-tier falls, plunge pool with foam
    ctx.fillStyle = '#8f897c';
    poly(ctx, [[-58, 22], [-44, -52], [-18, -74], [24, -74], [48, -46], [58, 22]]); ctx.fill();
    ctx.fillStyle = '#a8a294';
    poly(ctx, [[-44, -52], [-18, -74], [2, -40], [-16, 6], [-38, 16]]); ctx.fill();
    ctx.fillStyle = '#c9c2b2';
    poly(ctx, [[24, -74], [48, -46], [38, -6], [16, -30]]); ctx.fill();
    ctx.fillStyle = 'rgba(110,170,90,.8)';
    [[-34, -56, 13], [30, -62, 11], [-46, -18, 10], [44, -22, 9]].forEach(([mx, my, r]) => {
      ctx.beginPath(); ctx.ellipse(mx, my, r, r * 0.45, -0.3, 0, 6.29); ctx.fill(); });
    // upper stream + main fall
    const fall = ctx.createLinearGradient(0, -78, 0, 22);
    fall.addColorStop(0, '#cdeffb'); fall.addColorStop(0.6, '#8fd4f2'); fall.addColorStop(1, '#e8f8ff');
    ctx.fillStyle = fall;
    poly(ctx, [[-17, -78], [15, -78], [20, 20], [-21, 20]]); ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,.9)'; ctx.lineWidth = 3.4; ctx.lineCap = 'round';
    for (let i = 0; i < 5; i++) { const off = (t * 150 + i * 23) % 96;
      ctx.beginPath(); ctx.moveTo(-13 + i * 7, -76 + off); ctx.lineTo(-14 + i * 7.4, -58 + off); ctx.stroke(); }
    // mid ledge splash
    ctx.fillStyle = 'rgba(255,255,255,.75)';
    ctx.beginPath(); ctx.ellipse(0, -26, 21, 6.5, 0, 0, 6.29); ctx.fill();
    // plunge pool foam + mist
    for (let i = 0; i < 7; i++) { ctx.fillStyle = `rgba(255,255,255,${0.85 - i * 0.09})`;
      ctx.beginPath();
      ctx.arc(-24 + i * 8 + Math.sin(t * 3.4 + i * 1.7) * 3.4, 22 + Math.sin(t * 4 + i) * 2.4,
        7.5 + Math.sin(t * 4.4 + i * 2) * 2.2, 0, 6.29); ctx.fill(); }
    for (let i = 0; i < 3; i++) { const ph = (t * 0.4 + i / 3) % 1;
      ctx.fillStyle = `rgba(255,255,255,${0.4 * (1 - ph)})`;
      ctx.beginPath(); ctx.arc(Math.sin(ph * 6 + i * 2) * 16, 12 - ph * 40, 8 + ph * 12, 0, 6.29); ctx.fill(); }
    drawFlower(ctx, -52, 18, 4, '#f49ac1'); drawFlower(ctx, 54, 19, 4, '#c9a7eb');
  } else if (o.kind === 'hotspring') {
    // stone-rimmed steaming pool with a wooden sign
    ctx.fillStyle = '#7ccbe9';
    ctx.beginPath(); ctx.ellipse(0, 2, 46, 24, 0, 0, 6.29); ctx.fill();
    ctx.fillStyle = '#a8dcf2';
    ctx.beginPath(); ctx.ellipse(-8, -3, 32, 16, -0.15, 0, 6.29); ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,.75)'; ctx.lineWidth = 2.6;
    for (let i = 0; i < 3; i++) { ctx.beginPath();
      ctx.arc(-18 + i * 17 + Math.sin(t * 1.8 + i * 2) * 3, 2 + (i % 2) * 7, 7, 3.5, 5.9); ctx.stroke(); }
    for (let i = 0; i < 11; i++) {
      const a = i / 11 * 6.283, rx = Math.cos(a) * 48, ry = 2 + Math.sin(a) * 25;
      ctx.fillStyle = i % 2 ? '#a8a294' : '#bdb5a4';
      ctx.beginPath(); ctx.ellipse(rx, ry, 11, 8.5, a, 0, 6.29); ctx.fill();
      ctx.fillStyle = 'rgba(110,170,90,.7)';
      ctx.beginPath(); ctx.ellipse(rx - 2, ry - 4, 6, 3.2, a, 0, 6.29); ctx.fill();
    }
    ctx.fillStyle = '#966f3e'; ctx.fillRect(-58, -34, 6, 44);
    ctx.fillStyle = '#b08954'; rr(ctx, -74, -56, 38, 26, 6); ctx.fill();
    ctx.font = '19px serif'; ctx.textAlign = 'center'; ctx.fillText('♨️', -55, -37);
    for (let i = 0; i < 4; i++) { const ph = (t * 0.3 + i / 4) % 1;
      ctx.fillStyle = `rgba(255,255,255,${0.65 * (1 - ph)})`;
      ctx.beginPath(); ctx.arc(Math.sin(ph * 7 + i * 1.8) * 20, -12 - ph * 52, 6 + ph * 10, 0, 6.29); ctx.fill(); }
    drawFlower(ctx, 52, 16, 4, '#f49ac1'); drawFlower(ctx, -50, 18, 3.6, '#c9a7eb');
  } else if (o.kind === 'pier') {
    // plank pier on posts, lamp, crates and a bobbing sailboat
    ctx.fillStyle = 'rgba(46,120,170,.4)';
    ctx.beginPath(); ctx.ellipse(6, 58, 44, 13, 0, 0, 6.29); ctx.fill();
    ctx.fillStyle = '#7d5a30';
    [[-20, 6], [16, 6], [-20, 44], [16, 44], [-20, 80], [16, 80]].forEach(([pxx, pyy]) =>
      ctx.fillRect(pxx, pyy, 7, 22));
    for (let i = 0; i < 8; i++) {
      ctx.fillStyle = i % 2 ? '#c49a68' : '#d2ab76';
      rr(ctx, -26, -8 + i * 13, 52, 11.5, 3); ctx.fill();
      ctx.strokeStyle = 'rgba(110,75,40,.5)'; ctx.lineWidth = 1.6;
      ctx.beginPath(); ctx.moveTo(-26, 3.5 + i * 13); ctx.lineTo(26, 3.5 + i * 13); ctx.stroke();
    }
    ctx.strokeStyle = '#966f3e'; ctx.lineWidth = 4; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(-24, -6); ctx.lineTo(-24, 92); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(24, -6); ctx.lineTo(24, 92); ctx.stroke();
    // sailboat alongside
    const bobY = 62 + Math.sin(t * 1.9) * 3.4, tilt = Math.sin(t * 1.9) * 0.045;
    ctx.save(); ctx.translate(58, bobY); ctx.rotate(tilt);
    ctx.fillStyle = '#a86a42';
    poly(ctx, [[-30, 0], [32, 0], [22, 17], [-19, 17]]); ctx.fill();
    ctx.fillStyle = '#c98a5a'; ctx.fillRect(-30, -4, 62, 6);
    ctx.strokeStyle = '#7d5a30'; ctx.lineWidth = 4;
    ctx.beginPath(); ctx.moveTo(0, -2); ctx.lineTo(0, -64); ctx.stroke();
    for (let i = 0; i < 4; i++) { ctx.fillStyle = i % 2 ? '#fff6ea' : '#f49ac1';
      poly(ctx, [[3, -62 + i * 14], [3 + 30 - i * 6, -48 + i * 14], [3, -48 + i * 14]]); ctx.fill(); }
    ctx.fillStyle = '#fff6ea';
    poly(ctx, [[-3, -58], [-24, -8], [-3, -8]]); ctx.fill();
    ctx.fillStyle = '#e84a4a'; poly(ctx, [[0, -64], [15, -59], [0, -54]]); ctx.fill();
    ctx.restore();
    ctx.strokeStyle = 'rgba(255,255,255,.8)'; ctx.lineWidth = 2.4;
    ctx.beginPath(); ctx.ellipse(58, bobY + 22, 34, 7, 0, 0.2, 2.9); ctx.stroke();
  } else if (o.kind === 'well') {
    ctx.fillStyle = '#a8a294'; rr(ctx, -21, -18, 42, 30, 8); ctx.fill();
    ctx.fillStyle = '#c9c2b2';
    for (let i = 0; i < 4; i++) { ctx.beginPath();
      ctx.ellipse(-14 + i * 10, -4 + (i % 2) * 7, 6, 4.4, 0, 0, 6.29); ctx.fill(); }
    ctx.fillStyle = '#4fa8d4'; ctx.beginPath(); ctx.ellipse(0, -17, 17, 7.5, 0, 0, 6.29); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,.6)';
    ctx.beginPath(); ctx.ellipse(-5, -19, 7, 2.8, -0.3, 0, 6.29); ctx.fill();
    ctx.fillStyle = '#8a5a38'; ctx.fillRect(-23, -56, 6, 42); ctx.fillRect(17, -56, 6, 42);
    ctx.strokeStyle = '#7d5a30'; ctx.lineWidth = 4;
    ctx.beginPath(); ctx.moveTo(-20, -48); ctx.lineTo(20, -48); ctx.stroke();
    ctx.strokeStyle = 'rgba(90,65,45,.8)'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(0, -48); ctx.lineTo(0, -30); ctx.stroke();
    ctx.fillStyle = '#966f3e'; rr(ctx, -7, -31, 14, 12, 3); ctx.fill();
    ctx.fillStyle = '#c65a4a';
    poly(ctx, [[-30, -54], [0, -78], [30, -54]]); ctx.fill();
    ctx.strokeStyle = 'rgba(140,60,45,.55)'; ctx.lineWidth = 2.2;
    ctx.beginPath(); ctx.moveTo(-19, -62); ctx.lineTo(19, -62); ctx.stroke();
    drawFlower(ctx, -26, 12, 3.4, '#ffd76a'); grassTuft(ctx, 26, 13, 0.8, t);
  } else if (o.kind === 'flowers' || o.kind === 'flowerbed') {
    const cols = ['#f49ac1', '#ffd76a', '#ffffff', '#c9a7eb', '#ff9d76'];
    grassTuft(ctx, 0, 10, 1.05, t);
    for (let i = 0; i < 7; i++) {
      const fx = -17 + hash(o.tx + i * 3, o.ty) * 34, fy = -2 + hash(o.tx, o.ty + i * 3) * 13;
      ctx.strokeStyle = 'rgba(62,138,66,.8)'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(fx, fy + 8); ctx.lineTo(fx + sway * 0.4, fy); ctx.stroke();
      drawFlower(ctx, fx + sway * 0.4, fy, 3.8, cols[Math.floor(hash(o.tx + i, o.ty + i) * 5) % 5]);
    }
  } else if (o.kind === 'lavender') {
    grassTuft(ctx, 0, 11, 0.9, t);
    for (let i = -3; i <= 3; i++) {
      const lx = i * 5.5, lh = 30 - Math.abs(i) * 3.4;
      ctx.strokeStyle = 'rgba(90,150,90,.85)'; ctx.lineWidth = 2.2; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(lx, 10);
      ctx.quadraticCurveTo(lx + sway * 0.5, 10 - lh * 0.6, lx + sway, 10 - lh); ctx.stroke();
      ctx.fillStyle = i % 2 ? '#9a7ec8' : '#b49ae0';
      ctx.beginPath(); ctx.ellipse(lx + sway, 6 - lh, 3.8, 8.5, sway * 0.03, 0, 6.29); ctx.fill();
    }
  } else if (o.kind === 'sunflower') {
    grassTuft(ctx, 0, 11, 0.9, t);
    [[-9, 40], [8, 50]].forEach(([sx, sh]) => {
      ctx.strokeStyle = '#4e9a4e'; ctx.lineWidth = 3.6; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(sx * 0.4, 10);
      ctx.quadraticCurveTo(sx, 10 - sh * 0.6, sx + sway, 10 - sh); ctx.stroke();
      ctx.fillStyle = '#5da873';
      ctx.beginPath(); ctx.ellipse(sx - 8, 10 - sh * 0.45, 9, 4.4, -0.6, 0, 6.29); ctx.fill();
      ctx.beginPath(); ctx.ellipse(sx + 8, 10 - sh * 0.62, 9, 4.4, 0.6, 0, 6.29); ctx.fill();
      const hx = sx + sway, hy = 8 - sh;
      ctx.fillStyle = '#f2c14e';
      for (let i = 0; i < 10; i++) { const a = i / 10 * 6.283;
        ctx.beginPath(); ctx.ellipse(hx + Math.cos(a) * 10.5, hy + Math.sin(a) * 10.5, 6.4, 3.6, a, 0, 6.29); ctx.fill(); }
      ctx.fillStyle = '#7d5230'; ctx.beginPath(); ctx.arc(hx, hy, 8, 0, 6.29); ctx.fill();
      ctx.fillStyle = '#96683e';
      for (let i = 0; i < 6; i++) { ctx.beginPath();
        ctx.arc(hx - 4 + hash(i, o.tx) * 8, hy - 4 + hash(o.ty, i) * 8, 1.5, 0, 6.29); ctx.fill(); }
    });
  } else if (o.kind === 'tuft') {
    grassTuft(ctx, -8, 10, 1.15, t);
    grassTuft(ctx, 9, 12, 0.9, t, 'rgba(90,170,84,.8)');
    if (hash(o.tx, o.ty) > 0.55) drawFlower(ctx, 2, 2, 3.2, '#ffffff');
  } else if (o.kind === 'barrel') {
    ctx.fillStyle = '#a8743f';
    poly(ctx, [[-13, 10], [-16, -8], [-11, -24], [11, -24], [16, -8], [13, 10]]); ctx.fill();
    ctx.fillStyle = 'rgba(255,235,200,.35)';
    poly(ctx, [[-13, 10], [-16, -8], [-11, -24], [-4, -24], [-6, 10]]); ctx.fill();
    ctx.fillStyle = '#c49a68'; ctx.beginPath(); ctx.ellipse(0, -24, 11.5, 4.6, 0, 0, 6.29); ctx.fill();
    ctx.strokeStyle = '#6b4a2b'; ctx.lineWidth = 3.4;
    [-17, -2].forEach(by => { ctx.beginPath();
      ctx.ellipse(0, by, 15.4, 5.6, 0, 0.15, Math.PI - 0.15); ctx.stroke(); });
    if (hash(o.tx, o.ty) > 0.5) { ctx.fillStyle = '#e84a4a';
      [[-6, -28], [4, -30], [0, -25]].forEach(([ax, ay]) => {
        ctx.beginPath(); ctx.arc(ax, ay, 5, 0, 6.29); ctx.fill(); }); }
  } else if (o.kind === 'hay') {
    ctx.fillStyle = '#e8c85a';
    ctx.beginPath(); ctx.ellipse(0, -6, 21, 15, 0, 0, 6.29); ctx.fill();
    ctx.strokeStyle = 'rgba(180,140,50,.75)'; ctx.lineWidth = 2.4;
    [15, 10, 5].forEach(r => { ctx.beginPath(); ctx.ellipse(0, -6, r, r * 0.7, 0, 0, 6.29); ctx.stroke(); });
    ctx.strokeStyle = '#c9a83c'; ctx.lineWidth = 2.6; ctx.lineCap = 'round';
    for (let i = 0; i < 5; i++) { ctx.beginPath();
      ctx.moveTo(-16 + i * 8, -17); ctx.lineTo(-19 + i * 9, -24 - hash(i, o.tx) * 5); ctx.stroke(); }
  } else if (o.kind === 'crate') {
    ctx.fillStyle = '#b08954'; rr(ctx, -16, -22, 32, 32, 4); ctx.fill();
    ctx.fillStyle = '#c49a68'; rr(ctx, -16, -22, 32, 9, 4); ctx.fill();
    ctx.strokeStyle = '#8a6a42'; ctx.lineWidth = 3.4;
    ctx.strokeRect(-16, -22, 32, 32);
    ctx.beginPath(); ctx.moveTo(-16, -22); ctx.lineTo(16, 10);
    ctx.moveTo(16, -22); ctx.lineTo(-16, 10); ctx.stroke();
    if (hash(o.tx, o.ty) > 0.45) {
      ctx.fillStyle = '#f08a3c';
      [[-8, -26], [3, -29], [10, -24]].forEach(([ax, ay]) => {
        ctx.beginPath(); ctx.arc(ax, ay, 6, 0, 6.29); ctx.fill(); });
      ctx.fillStyle = '#5da873'; ctx.beginPath(); ctx.ellipse(2, -35, 6, 3.4, -0.4, 0, 6.29); ctx.fill();
    }
  } else if (o.kind === 'lamp') {
    ctx.fillStyle = '#6b4a2b'; ctx.fillRect(-2.6, -44, 5.2, 54);
    ctx.fillStyle = '#8a6a42'; rr(ctx, -8, 6, 16, 7, 3); ctx.fill();
    if (G.night > 0.15) {
      const grad = ctx.createRadialGradient(0, -54, 3, 0, -54, 74);
      grad.addColorStop(0, `rgba(255,224,150,${0.55 * G.night + 0.15})`);
      grad.addColorStop(1, 'rgba(255,224,150,0)');
      ctx.fillStyle = grad; ctx.beginPath(); ctx.arc(0, -54, 74, 0, 6.29); ctx.fill();
    }
    ctx.fillStyle = '#ffe9a8'; rr(ctx, -9, -64, 18, 21, 6); ctx.fill();
    ctx.strokeStyle = '#6b4a2b'; ctx.lineWidth = 3; rr(ctx, -9, -64, 18, 21, 6); ctx.stroke();
    ctx.fillStyle = '#fff3c4'; ctx.beginPath(); ctx.arc(0, -53, 5.4, 0, 6.29); ctx.fill();
    ctx.fillStyle = '#8a5a38';
    poly(ctx, [[-13, -63], [0, -76], [13, -63]]); ctx.fill();
    drawFlower(ctx, -12, 11, 3, '#f49ac1'); grassTuft(ctx, 12, 12, 0.7, t);
  } else if (o.kind === 'stump') {
    ctx.fillStyle = '#96683e';
    poly(ctx, [[-17, 11], [-13, -13], [13, -13], [17, 11], [8, 8], [-8, 8]]); ctx.fill();
    ctx.fillStyle = '#e0bd8a'; ctx.beginPath(); ctx.ellipse(0, -13, 13.5, 6, 0, 0, 6.29); ctx.fill();
    ctx.strokeStyle = 'rgba(160,115,70,.8)'; ctx.lineWidth = 2;
    [9, 5.5].forEach(r => { ctx.beginPath(); ctx.ellipse(0, -13, r, r * 0.44, 0, 0, 6.29); ctx.stroke(); });
    ctx.strokeStyle = '#4e9a4e'; ctx.lineWidth = 2.4; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(6, -16); ctx.quadraticCurveTo(8, -24, 12, -27); ctx.stroke();
    ctx.fillStyle = '#7ec86a';
    ctx.beginPath(); ctx.ellipse(9, -26, 5.4, 3.2, -0.7, 0, 6.29); ctx.fill();
    ctx.beginPath(); ctx.ellipse(15, -28, 5.4, 3.2, 0.5, 0, 6.29); ctx.fill();
    grassTuft(ctx, -16, 12, 0.75, t);
  } else if (o.kind === 'pumpkins') {
    [[-13, 4, 13], [11, 6, 11], [0, -8, 12]].forEach(([pxx, pyy, r]) => {
      ctx.fillStyle = '#e87a2e';
      ctx.beginPath(); ctx.ellipse(pxx, pyy, r, r * 0.82, 0, 0, 6.29); ctx.fill();
      ctx.strokeStyle = 'rgba(170,90,30,.65)'; ctx.lineWidth = 2.2;
      ctx.beginPath(); ctx.ellipse(pxx, pyy, r * 0.55, r * 0.82, 0, 0, 6.29); ctx.stroke();
      ctx.beginPath(); ctx.ellipse(pxx, pyy, r * 0.24, r * 0.82, 0, 0, 6.29); ctx.stroke();
      ctx.fillStyle = '#4e9a4e'; rr(ctx, pxx - 2.4, pyy - r * 0.82 - 7, 4.8, 8, 2); ctx.fill();
    });
    grassTuft(ctx, -22, 13, 0.7, t);
  } else if (o.kind === 'trough') {
    ctx.fillStyle = '#966f3e'; rr(ctx, -24, -10, 48, 19, 5); ctx.fill();
    ctx.fillStyle = '#7d5a30'; ctx.fillRect(-20, 8, 6, 8); ctx.fillRect(14, 8, 6, 8);
    ctx.fillStyle = '#8fd4f2'; ctx.beginPath(); ctx.ellipse(0, -9, 21, 6.5, 0, 0, 6.29); ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,.8)'; ctx.lineWidth = 2.2;
    ctx.beginPath(); ctx.arc(-8 + Math.sin(t * 2.2) * 3, -9, 6, 3.5, 5.9); ctx.stroke();
    ctx.beginPath(); ctx.arc(9 - Math.sin(t * 2.2) * 3, -8, 5, 3.5, 5.9); ctx.stroke();
  } else if (o.kind === 'scarecrow') {
    ctx.strokeStyle = '#7d5a30'; ctx.lineWidth = 5; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(0, 12); ctx.lineTo(0, -52); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(-26, -40); ctx.lineTo(26, -46); ctx.stroke();
    ctx.fillStyle = '#5a9ec8';
    poly(ctx, [[-14, -50], [14, -50], [18, -8], [-18, -8]]); ctx.fill();
    ctx.fillStyle = '#e57ba0'; ctx.fillRect(-14, -50, 28, 9);
    ctx.strokeStyle = '#e8c85a'; ctx.lineWidth = 3;
    [-26, 26].forEach(hx => { for (let i = 0; i < 4; i++) { ctx.beginPath();
      ctx.moveTo(hx, hx < 0 ? -40 : -46);
      ctx.lineTo(hx + (hx < 0 ? -7 : 7), (hx < 0 ? -40 : -46) + 5 + i * 3.4); ctx.stroke(); } });
    ctx.fillStyle = '#f2d98a'; ctx.beginPath(); ctx.arc(0, -62, 13, 0, 6.29); ctx.fill();
    ctx.fillStyle = '#3a2c20';
    ctx.beginPath(); ctx.arc(-4.4, -64, 1.9, 0, 6.29); ctx.fill();
    ctx.beginPath(); ctx.arc(4.4, -64, 1.9, 0, 6.29); ctx.fill();
    ctx.strokeStyle = '#3a2c20'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(0, -58, 5.5, 0.25, Math.PI - 0.25); ctx.stroke();
    ctx.fillStyle = 'rgba(244,154,193,.85)';
    ctx.beginPath(); ctx.arc(-8, -58, 3.4, 0, 6.29); ctx.fill();
    ctx.beginPath(); ctx.arc(8, -58, 3.4, 0, 6.29); ctx.fill();
    ctx.fillStyle = '#e8c85a';
    ctx.beginPath(); ctx.ellipse(0, -73, 20, 6, 0, 0, 6.29); ctx.fill();
    ctx.beginPath(); ctx.ellipse(0, -78, 11, 8, 0, Math.PI, 0); ctx.fill();
    ctx.fillStyle = '#c65a4a'; ctx.fillRect(-11, -76, 22, 5);
  } else if (o.kind === 'signpost') {
    ctx.fillStyle = '#7d5a30'; ctx.fillRect(-3, -46, 6, 58);
    ctx.fillStyle = '#b08954';
    poly(ctx, [[-4, -46], [26, -46], [33, -39], [26, -32], [-4, -32]]); ctx.fill();
    poly(ctx, [[4, -28], [-26, -28], [-33, -21], [-26, -14], [4, -14]]); ctx.fill();
    ctx.fillStyle = '#fff3df'; ctx.font = 'bold 11px Trebuchet MS, sans-serif'; ctx.textAlign = 'center';
    ctx.fillText('🌾', 13, -36); ctx.fillText('🏘️', -14, -18);
    grassTuft(ctx, -11, 12, 0.75, t); drawFlower(ctx, 12, 11, 3, '#ffd76a');
  } else if (o.kind === 'umbrella') {
    ctx.strokeStyle = '#966f3e'; ctx.lineWidth = 4.4; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(0, 12); ctx.lineTo(3, -46); ctx.stroke();
    for (let i = 0; i < 6; i++) { ctx.fillStyle = i % 2 ? '#fff6ea' : '#f49ac1';
      poly(ctx, [[3, -66], [3 + Math.cos(i / 6 * Math.PI) * 40, -46 + Math.sin(i / 6 * Math.PI) * 4],
                 [3 + Math.cos((i + 1) / 6 * Math.PI) * 40, -46 + Math.sin((i + 1) / 6 * Math.PI) * 4]]); ctx.fill(); }
    ctx.fillStyle = '#e57ba0'; ctx.beginPath(); ctx.arc(3, -67, 4.4, 0, 6.29); ctx.fill();
    // deck chair + starfish on the sand
    ctx.fillStyle = '#c49a68';
    poly(ctx, [[-30, 12], [-14, -6], [-7, -3], [-20, 12]]); ctx.fill();
    ctx.fillStyle = '#7ccbe9'; rr(ctx, -27, 2, 17, 7, 3); ctx.fill();
    ctx.font = '16px serif'; ctx.textAlign = 'center'; ctx.fillText('⭐', 26, 14);
  }
  ctx.restore();
}

// Fallback (code-drawn) sizes follow the same relative scale as the sprites.
const ANIMAL_STYLE = {
  chicken: { body: '#fff6ea', head: '#fff6ea', size: 0.45, icon: '🥚' },
  cow:     { body: '#fff6ea', head: '#f7d9c4', size: 1.5,  icon: '🥛' },
  sheep:   { body: '#fdf6ec', head: '#8a6a55', size: 1.15, icon: '🧶' },
  pig:     { body: '#f7b8c9', head: '#f7b8c9', size: 1.1,  icon: '💗' },
  duck:    { body: '#fdf3b8', head: '#fdf3b8', size: 0.48, icon: '🥚' },
  cat:     { body: '#f2a65a', head: '#f2a65a', size: 0.55, icon: '💗' },
  dog:     { body: '#c98a5a', head: '#c98a5a', size: 0.75, icon: '💗' },
  horse:   { body: '#e8b48a', head: '#e8b48a', size: 1.7,  icon: '🥕' },
  goat:    { body: '#f3ead8', head: '#f3ead8', size: 1.05, icon: '🥛' },
  rabbit:  { body: '#fdf6ec', head: '#fdf6ec', size: 0.42, icon: '💗' },
  fox:     { body: '#e8873c', head: '#e8873c', size: 0.68, icon: '💗' },
  deer:    { body: '#d9a066', head: '#d9a066', size: 1.35, icon: '💗' },
};
// Painted sprite heights per animal (the art faces right; flip when walking
// left). Sized against the 86px-tall person so relative scale reads true:
// hens/ducks/rabbits are knee-high, cats/dogs mid, sheep/pigs/goats waist
// to chest, deer/cows/horses the biggest things on the island.
const ANIMAL_SPRITE_H = { horse: 76, cow: 66, sheep: 50, pig: 47, chicken: 29,
  duck: 30, cat: 34, dog: 40, goat: 52, rabbit: 27, fox: 39, deer: 64 };

export function drawAnimal(ctx, G, a) {
  const st = ANIMAL_STYLE[a.kind], s = st.size, t = G.time;
  const moving = a.state === 'walk';
  const bob = moving ? Math.abs(Math.sin(t * 9 + a.x * 0.05)) * 3.4 : Math.sin(t * 2 + a.x * 0.05) * 0.9;
  const flip = Math.cos(a.dir) < 0 ? -1 : 1;
  shadow(ctx, a.x, a.y + 8, (ANIMAL_SPRITE_H[a.kind] || 56) * 0.34);
  if (spriteReady(a.kind)) {
    const h = ANIMAL_SPRITE_H[a.kind] || 64;
    const hop = a.ready ? Math.abs(Math.sin(t * 5 + a.x)) * 4 : 0;
    drawAnimalRig(ctx, a, a.x, a.y + 11 - bob - hop, h, t, moving, flip < 0);
    const topY = spriteTopY(a.kind, a.y + 11, h);
    ctx.font = '18px serif'; ctx.textAlign = 'center';
    if (a.ready) ctx.fillText(st.icon, a.x, topY - 8 - Math.abs(Math.sin(t * 3.6)) * 5);
    else if (a.kind === 'horse' && a.wild && !a.tamed) ctx.fillText('🥕?', a.x, topY - 8 + Math.sin(t * 2.6) * 3);
    else if (a.hearts > 0) ctx.fillText('💗', a.x + Math.sin(t * 5) * 6, topY - 6 - (1 - a.hearts) * 16);
    return;
  }
  ctx.save(); ctx.translate(a.x, a.y - bob); ctx.scale(flip * s, s / SQUASH);
  // legs with little hooves/feet
  ctx.strokeStyle = 'rgba(90,65,45,.9)'; ctx.lineWidth = 5; ctx.lineCap = 'round';
  const lp = moving ? Math.sin(t * 10 + a.x * 0.05) * 7 : 0;
  [[-11, lp], [11, -lp], [-5, -lp], [6, lp]].forEach(([lx, ph]) => {
    ctx.beginPath(); ctx.moveTo(lx, 2); ctx.lineTo(lx + ph * 0.6, 13); ctx.stroke(); });
  // tail
  ctx.strokeStyle = a.kind === 'horse' ? '#8a5a38' : st.body; ctx.lineWidth = a.kind === 'horse' ? 6 : 4;
  ctx.beginPath(); ctx.moveTo(-19, -12);
  ctx.quadraticCurveTo(-27, -8 + Math.sin(t * 5 + a.y * 0.05) * 4, -25, 2); ctx.stroke();
  // body (sheep get extra fluff) with a lit back and shaded belly
  ctx.fillStyle = st.body;
  ctx.beginPath(); ctx.ellipse(0, -11, 22, 15.5, 0, 0, 6.29); ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,.45)';
  ctx.beginPath(); ctx.ellipse(-5, -19, 13, 6.5, -0.25, 0, 6.29); ctx.fill();
  ctx.fillStyle = 'rgba(120,90,70,.16)';
  ctx.beginPath(); ctx.ellipse(2, -2, 16, 6, 0, 0, 6.29); ctx.fill();
  if (a.kind === 'sheep') for (let i = 0; i < 9; i++) { ctx.fillStyle = i % 2 ? '#fdf6ec' : '#f3e8d8';
    ctx.beginPath(); ctx.arc(-18 + i * 4.6, -21 + (i % 2) * 6, 9, 0, 6.29); ctx.fill(); }
  if (a.kind === 'chicken' || a.kind === 'duck') { // wing
    ctx.fillStyle = a.kind === 'chicken' ? '#f3e3c2' : '#f7e38a';
    ctx.beginPath(); ctx.ellipse(-3, -12, 12, 8, -0.45 + (moving ? Math.sin(t * 14) * 0.18 : 0), 0, 6.29); ctx.fill();
    ctx.strokeStyle = 'rgba(190,150,90,.6)'; ctx.lineWidth = 1.8;
    ctx.beginPath(); ctx.ellipse(-3, -12, 8, 5, -0.45, 0.4, 2.6); ctx.stroke();
  }
  if (a.kind === 'pig') { // curly tail already drawn; add ear
    ctx.fillStyle = '#ef9db8';
    poly(ctx, [[13, -27], [19, -34], [21, -25]]); ctx.fill();
  }
  if (a.kind === 'cow') { // horns + ears + bell
    ctx.strokeStyle = '#e8dcc4'; ctx.lineWidth = 3.6; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(14, -28); ctx.quadraticCurveTo(10, -36, 5, -37); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(27, -29); ctx.quadraticCurveTo(31, -37, 36, -37); ctx.stroke();
    ctx.fillStyle = '#f7d9c4';
    ctx.beginPath(); ctx.ellipse(11, -22, 6.5, 3.8, -0.6, 0, 6.29); ctx.fill();
    ctx.fillStyle = '#ffd76a'; ctx.beginPath(); ctx.arc(19, -6, 4.2, 0, 6.29); ctx.fill();
  }
  if (a.kind === 'cow') { ctx.fillStyle = '#8a6a55';
    [[-8, -15, 8], [7, -8, 6.5], [1, -19, 5]].forEach(([cx, cy, r]) => {
      ctx.beginPath(); ctx.ellipse(cx, cy, r, r * 0.75, 0.4, 0, 6.29); ctx.fill(); }); }
  if (a.kind === 'horse') { ctx.fillStyle = '#c65a7e'; rr(ctx, -9, -27, 19, 9, 4); ctx.fill(); } // saddle blanket
  // head
  const graze = a.state === 'graze' ? 9 : 0;
  ctx.fillStyle = st.head; ctx.beginPath(); ctx.arc(21, -20 + graze, 10.5, 0, 6.29); ctx.fill();
  if (a.kind === 'horse') { ctx.fillStyle = '#8a5a38';
    ctx.beginPath(); ctx.ellipse(15, -30 + graze, 6, 13, 0.5, 0, 6.29); ctx.fill();
    ctx.fillStyle = st.head; rr(ctx, 24, -24 + graze, 15, 10, 5); ctx.fill(); }
  if (a.kind === 'chicken') { ctx.fillStyle = '#e84a4a';
    ctx.beginPath(); ctx.arc(21, -31, 4.5, 0, 6.29); ctx.fill();
    ctx.fillStyle = '#f2a63c'; ctx.beginPath();
    ctx.moveTo(30, -20); ctx.lineTo(38, -17); ctx.lineTo(30, -14); ctx.closePath(); ctx.fill(); }
  if (a.kind === 'duck') { ctx.fillStyle = '#f2a63c'; rr(ctx, 28, -22, 11, 6, 3); ctx.fill(); }
  if (a.kind === 'pig') { ctx.fillStyle = '#ef9db8'; ctx.beginPath(); ctx.ellipse(30, -19, 5.5, 4.5, 0, 0, 6.29); ctx.fill(); }
  if (a.kind === 'cat' || a.kind === 'dog') { ctx.fillStyle = st.body;
    ctx.beginPath(); ctx.moveTo(14, -28); ctx.lineTo(17, -38); ctx.lineTo(21, -29); ctx.closePath(); ctx.fill();
    ctx.beginPath(); ctx.moveTo(23, -29); ctx.lineTo(27, -38); ctx.lineTo(29, -27); ctx.closePath(); ctx.fill(); }
  // eye + blush
  ctx.fillStyle = '#3a2c20'; ctx.beginPath(); ctx.arc(24, -22 + graze, 2, 0, 6.29); ctx.fill();
  ctx.fillStyle = 'rgba(244,154,193,.75)'; ctx.beginPath(); ctx.arc(19, -16 + graze, 3.4, 0, 6.29); ctx.fill();
  ctx.restore();
  // status bubble
  ctx.font = '17px serif'; ctx.textAlign = 'center';
  if (a.ready) ctx.fillText(st.icon, a.x, a.y - 46 * s - Math.abs(Math.sin(t * 3.6)) * 5);
  else if (a.kind === 'horse' && a.wild && !a.tamed) ctx.fillText('🥕?', a.x, a.y - 52 * s + Math.sin(t * 2.6) * 3);
  else if (a.hearts > 0) ctx.fillText('💗', a.x + Math.sin(t * 5) * 6, a.y - 44 * s - (1 - a.hearts) * 16);
}

export function drawPerson(ctx, x, y, color, icon, t, moving, name, sprite, flip, action) {
  const bob = moving ? Math.abs(Math.sin(t * 10)) * 4.4 : Math.sin(t * 2.2) * 1;
  shadow(ctx, x, y + 15, 18);
  if (sprite && spriteReady(sprite)) {
    // 72px adult: cottage doors (~88px) clear the head by ~1.2×, houses
    // and trees tower properly, animals scale against this.
    // Skeletal rig: legs stride, arms counter-swing, work poses chop/pour.
    const h = sprite === 'kid' ? 56 : 72;
    drawPersonRig(ctx, sprite, x, y + 15 - bob, h, t, moving, !!flip, action);
    if (action && action !== 'idle' && action !== 'walk')
      drawTool(ctx, x, y + 15 - bob, h, action, t, !!flip);
    const topY = spriteTopY(sprite, y + 15, h);
    if (icon) { ctx.font = '19px serif'; ctx.textAlign = 'center';
      ctx.fillText(icon, x + 24, topY + 16 - bob); }
    if (name) {
      ctx.font = 'bold 12.5px Trebuchet MS, sans-serif'; ctx.textAlign = 'center';
      const tw = ctx.measureText(name).width + 15;
      ctx.fillStyle = 'rgba(255,250,238,.9)'; rr(ctx, x - tw / 2, y + 19, tw, 18, 9); ctx.fill();
      ctx.fillStyle = '#6b4a2b'; ctx.fillText(name, x, y + 32.5);
    }
    return;
  }
  ctx.save(); ctx.translate(x, y - bob); ctx.scale(1.38, 1.38 / SQUASH);
  const lp = moving ? Math.sin(t * 10) * 8.5 : 0;
  // legs with shoes
  ctx.strokeStyle = '#5a6a8a'; ctx.lineWidth = 6.4; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(-4.5, 0); ctx.lineTo(-4.5 + lp * 0.7, 12); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(4.5, 0); ctx.lineTo(4.5 - lp * 0.7, 12); ctx.stroke();
  ctx.fillStyle = '#7d5230';
  ctx.beginPath(); ctx.ellipse(-4.5 + lp * 0.7 + 1.6, 13.4, 4.6, 2.6, 0, 0, 6.29); ctx.fill();
  ctx.beginPath(); ctx.ellipse(4.5 - lp * 0.7 + 1.6, 13.4, 4.6, 2.6, 0, 0, 6.29); ctx.fill();
  // arms swinging opposite the legs, skin hands
  ctx.strokeStyle = shade(color, 0.92); ctx.lineWidth = 6;
  ctx.beginPath(); ctx.moveTo(-11, -17); ctx.lineTo(-17, -5 + lp * 0.85); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(11, -17); ctx.lineTo(17, -5 - lp * 0.85); ctx.stroke();
  ctx.fillStyle = '#ffe0bd';
  ctx.beginPath(); ctx.arc(-17, -4 + lp * 0.85, 3.6, 0, 6.29); ctx.fill();
  ctx.beginPath(); ctx.arc(17, -4 - lp * 0.85, 3.6, 0, 6.29); ctx.fill();
  // outfit: shirt with collar, belt and a little apron/pocket detail
  ctx.fillStyle = color; rr(ctx, -12, -24, 24, 27, 10); ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,.35)';
  poly(ctx, [[-6, -24], [0, -17], [6, -24]]); ctx.fill();
  ctx.fillStyle = 'rgba(90,60,35,.55)'; ctx.fillRect(-12, -4, 24, 4.4);
  ctx.fillStyle = '#ffd76a'; rr(ctx, -3.4, -4.6, 6.8, 5.6, 2); ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,.28)'; rr(ctx, -8.5, -14, 6.5, 7, 2.4); ctx.fill();
  // head: big chibi face, hair cap with a fringe, eyes, smile, blush
  ctx.fillStyle = '#ffe0bd'; ctx.beginPath(); ctx.arc(0, -35, 13.5, 0, 6.29); ctx.fill();
  ctx.fillStyle = '#6b4a2b';
  ctx.beginPath(); ctx.arc(0, -39.5, 13.8, Math.PI * 0.98, Math.PI * 2.02); ctx.fill();
  ctx.beginPath(); ctx.ellipse(-8, -44, 6.5, 4.6, -0.5, 0, 6.29); ctx.fill();
  ctx.beginPath(); ctx.ellipse(7, -45, 7, 4.8, 0.45, 0, 6.29); ctx.fill();
  ctx.fillStyle = '#3a2c20';
  ctx.beginPath(); ctx.ellipse(-4.8, -34, 2, 2.7, 0, 0, 6.29); ctx.fill();
  ctx.beginPath(); ctx.ellipse(4.8, -34, 2, 2.7, 0, 0, 6.29); ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.beginPath(); ctx.arc(-5.5, -35.2, 0.85, 0, 6.29); ctx.fill();
  ctx.beginPath(); ctx.arc(4.1, -35.2, 0.85, 0, 6.29); ctx.fill();
  ctx.strokeStyle = '#a86a4a'; ctx.lineWidth = 1.9; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.arc(0, -29.5, 4.2, 0.3, Math.PI - 0.3); ctx.stroke();
  ctx.fillStyle = 'rgba(244,154,193,.85)';
  ctx.beginPath(); ctx.arc(-9, -29.5, 3.7, 0, 6.29); ctx.fill();
  ctx.beginPath(); ctx.arc(9, -29.5, 3.7, 0, 6.29); ctx.fill();
  ctx.restore();
  if (icon) { ctx.font = '19px serif'; ctx.textAlign = 'center';
    ctx.fillText(icon, x + 21, y - 62 - bob); }
  if (name) {
    ctx.font = 'bold 12.5px Trebuchet MS, sans-serif'; ctx.textAlign = 'center';
    const tw = ctx.measureText(name).width + 15;
    ctx.fillStyle = 'rgba(255,250,238,.9)'; rr(ctx, x - tw / 2, y + 17, tw, 18, 9); ctx.fill();
    ctx.fillStyle = '#6b4a2b'; ctx.fillText(name, x, y + 30.5);
  }
}

function drawPlayer(ctx, G) {
  const p = G.player;
  const bob = p.moving ? Math.abs(Math.sin(G.time * 10)) * 4.4 : Math.sin(G.time * 2.2);
  const flip = Math.cos(p.dir) < 0;
  const hatY = (p.riding ? p.y - 58 : p.y) - 92 - bob;
  if (p.riding && G.horse) {
    const h = { ...G.horse, x: p.x, y: p.y, dir: p.dir, state: p.moving ? 'walk' : 'idle' };
    drawAnimal(ctx, G, h);
    // rider sits on the pony's back: torso/head rig, legs draped (idle pose)
    if (spriteReady('player'))
      drawPersonRig(ctx, 'player', p.x - (flip ? -6 : 6), p.y - 30 - bob * 0.7, 68,
        G.time, false, flip, 'idle');
    else drawPerson(ctx, p.x, p.y - 52, '#e57ba0', null, G.time, false);
  } else if (spriteReady('player')) {
    const action = p.actionT > 0 ? p.action : (p.moving ? 'walk' : 'idle');
    drawPerson(ctx, p.x, p.y, '#e57ba0', null, G.time, p.moving && action === 'walk',
      null, 'player', flip, action);
  } else {
    drawPerson(ctx, p.x, p.y, '#e57ba0', null, G.time, p.moving);
    // straw hat with a pink ribbon and flower, like the concept heroine
    const hy = p.y - 66 - bob;
    ctx.fillStyle = '#f2d98a'; ctx.beginPath();
    ctx.ellipse(p.x, hy, 24, 8, 0, 0, 6.29); ctx.fill();
    ctx.fillStyle = '#ecd078'; ctx.beginPath();
    ctx.ellipse(p.x, hy - 5, 14.5, 9.5, 0, Math.PI, 0); ctx.fill();
    ctx.fillStyle = '#e57ba0'; ctx.fillRect(p.x - 14.5, hy - 7.5, 29, 5);
    drawFlower(ctx, p.x + 14, hy - 6, 4.4, '#ffffff');
  }
  if (G.nearLabel) {
    ctx.font = 'bold 15px Trebuchet MS, sans-serif'; ctx.textAlign = 'center';
    const tw = ctx.measureText(G.nearLabel).width + 22;
    ctx.fillStyle = 'rgba(80,55,30,.92)'; rr(ctx, p.x - tw / 2, hatY - 44, tw, 26, 13); ctx.fill();
    ctx.fillStyle = '#fff7e8'; ctx.fillText(G.nearLabel, p.x, hatY - 26);
  }
}

function drawMerchant(ctx, G) {
  const m = G.merchant, t = G.time;
  const body = m.kind === 'special' ? '#d9a441' : m.kind === 'finished' ? '#9a7ec8' : '#5da873';
  shadow(ctx, m.x, m.y + 20, 72);
  ctx.save(); ctx.translate(m.x, m.y); ctx.scale(1, 1 / SQUASH);
  // cargo box with a canvas top and painted goods
  ctx.fillStyle = shade(body, 0.85); rr(ctx, -82, -72, 108, 74, 11); ctx.fill();
  ctx.fillStyle = body; rr(ctx, -82, -72, 108, 62, 11); ctx.fill();
  ctx.fillStyle = '#fff6ea'; rr(ctx, -74, -64, 92, 42, 8); ctx.fill();
  ctx.font = '30px serif'; ctx.textAlign = 'center';
  ctx.fillText(m.kind === 'special' ? '✨🍰' : m.kind === 'finished' ? '🍰🧀' : '🌾🥚', -28, -32);
  ctx.fillStyle = 'rgba(255,255,255,.5)'; rr(ctx, -82, -72, 108, 12, 6); ctx.fill();
  // crates stacked on top
  ctx.fillStyle = '#b08954'; rr(ctx, -72, -92, 30, 22, 4); ctx.fill();
  rr(ctx, -38, -88, 26, 18, 4); ctx.fill();
  ctx.strokeStyle = '#8a6a42'; ctx.lineWidth = 3;
  ctx.strokeRect(-72, -92, 30, 22); ctx.strokeRect(-38, -88, 26, 18);
  // cab with windshield, grille and headlight
  ctx.fillStyle = shade(body, 0.78); rr(ctx, 26, -54, 48, 56, 10); ctx.fill();
  ctx.fillStyle = '#cdeffb'; rr(ctx, 40, -48, 28, 24, 6); ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,.65)';
  poly(ctx, [[44, -48], [54, -48], [46, -24], [40, -24]]); ctx.fill();
  ctx.fillStyle = '#ffe9a8'; ctx.beginPath(); ctx.arc(70, -12, 6, 0, 6.29); ctx.fill();
  ctx.fillStyle = shade(body, 0.6); rr(ctx, 58, -24, 16, 10, 4); ctx.fill();
  // wheels with hubcaps
  [-52, 46].forEach(dx => {
    ctx.fillStyle = '#3a2c20'; ctx.beginPath(); ctx.arc(dx, 6, 15, 0, 6.29); ctx.fill();
    ctx.fillStyle = '#e8e2d4'; ctx.beginPath(); ctx.arc(dx, 6, 7.4, 0, 6.29); ctx.fill();
    ctx.fillStyle = '#b08954'; ctx.beginPath(); ctx.arc(dx, 6, 3.2, 0, 6.29); ctx.fill();
  });
  ctx.restore();
  drawPerson(ctx, m.x + 96, m.y + 6, body, m.kind === 'special' ? '✨' : '💰', t, false, null,
    m.kind === 'raw' ? 'boy' : 'merchant');
  ctx.font = 'bold 15px Trebuchet MS, sans-serif'; ctx.textAlign = 'center';
  const label = `${m.name} · ${m.kind === 'special' ? '✨ Special rare orders'
    : m.kind === 'finished' ? 'Finished goods' : 'Raw goods'} · leaves ${Math.ceil(m.stayT)}s`;
  const tw = ctx.measureText(label).width + 22;
  ctx.fillStyle = 'rgba(255,250,238,.96)'; rr(ctx, m.x - tw / 2, m.y - 128, tw, 26, 13); ctx.fill();
  ctx.fillStyle = '#6b4a2b'; ctx.fillText(label, m.x, m.y - 110);
}

function drawGhost(ctx, G) {
  const g = G.buildGhost, st = buildingStyle(g.type);
  if (G.fenceLine && G.fenceLine.length) {
    // Dragging a fence: preview the whole run, green where it can go.
    for (const seg of G.fenceLine) {
      ctx.fillStyle = seg.ok ? 'rgba(110,220,120,.45)' : 'rgba(235,90,90,.5)';
      const segLift = Math.round(tileHeight(G.world, seg.tx, seg.ty)) * ELEV;
      rr(ctx, seg.tx * TILE + 3, seg.ty * TILE + 3 - segLift, TILE - 6, TILE - 6, 7); ctx.fill();
    }
    const mid = G.fenceLine[Math.floor(G.fenceLine.length / 2)];
    ctx.font = 'bold 15px Trebuchet MS, sans-serif'; ctx.textAlign = 'center';
    const label = `🚧 Fence ×${G.fenceLine.length} — release to build (${G.fenceLine.length * 4} 🪙, ${G.fenceLine.length} 🪵)`;
    const tw = ctx.measureText(label).width + 24;
    ctx.fillStyle = 'rgba(80,55,30,.92)';
    rr(ctx, mid.tx * TILE + 20 - tw / 2, mid.ty * TILE - 40, tw, 27, 13); ctx.fill();
    ctx.fillStyle = '#fff7e8'; ctx.fillText(label, mid.tx * TILE + 20, mid.ty * TILE - 22);
    return;
  }
  const w = (g.w || st.w) * TILE, h = (g.h || st.h) * TILE;
  // the ghost sits on the terrace it would be built on
  ctx.save(); ctx.translate(0, -Math.round(tileHeight(G.world, g.tx, g.ty)) * ELEV);
  ctx.fillStyle = g.ok ? 'rgba(110,220,120,.4)' : 'rgba(235,90,90,.45)';
  rr(ctx, g.tx * TILE, g.ty * TILE, w, h, 8); ctx.fill();
  // footprint grid so the occupied tiles are unambiguous
  ctx.strokeStyle = 'rgba(255,255,255,.55)'; ctx.lineWidth = 1.6;
  for (let i = 1; i < (g.w || st.w); i++) { ctx.beginPath();
    ctx.moveTo(g.tx * TILE + i * TILE, g.ty * TILE); ctx.lineTo(g.tx * TILE + i * TILE, g.ty * TILE + h); ctx.stroke(); }
  for (let i = 1; i < (g.h || st.h); i++) { ctx.beginPath();
    ctx.moveTo(g.tx * TILE, g.ty * TILE + i * TILE); ctx.lineTo(g.tx * TILE + w, g.ty * TILE + i * TILE); ctx.stroke(); }
  ctx.strokeStyle = g.ok ? '#3f9a4e' : '#c0392b'; ctx.lineWidth = 3;
  ctx.setLineDash([8, 6]); rr(ctx, g.tx * TILE, g.ty * TILE, w, h, 8); ctx.stroke(); ctx.setLineDash([]);
  // translucent sprite preview of what will stand here
  const spName = BUILDING_SPRITE[g.type] || (OBJECT_SPRITE[g.type] || [])[0];
  const shown = spName && drawSpriteW(ctx, spName, g.tx * TILE + w / 2, g.ty * TILE + h - 2,
    Math.max(w * 1.1, 54), { alpha: 0.78 });
  if (!shown) { ctx.font = '34px serif'; ctx.textAlign = 'center';
    ctx.fillText(st.icon, g.tx * TILE + w / 2, g.ty * TILE + h / 2 + 12); }
  ctx.font = 'bold 14px Trebuchet MS, sans-serif'; ctx.textAlign = 'center'; ctx.fillStyle = '#fff';
  const rotHint = (g.w || st.w) !== (g.h || st.h) ? ' · R rotate' : '';
  ctx.fillText(g.ok ? `${st.name} — click to build${rotHint}` : 'Cannot build here',
    g.tx * TILE + w / 2, g.ty * TILE - 10);
  ctx.restore();
}

// Red demolition marker over the hovered self-built building / road tile.
function drawDemolishMark(ctx, G) {
  const d = G.demolishTile;
  const w = (d.w || 1) * TILE, h = (d.h || 1) * TILE;
  ctx.fillStyle = d.ok ? 'rgba(235,90,90,.38)' : 'rgba(120,120,120,.3)';
  rr(ctx, d.tx * TILE, d.ty * TILE, w, h, 8); ctx.fill();
  ctx.strokeStyle = d.ok ? '#c0392b' : '#888'; ctx.lineWidth = 3.4;
  ctx.setLineDash([8, 6]); rr(ctx, d.tx * TILE, d.ty * TILE, w, h, 8); ctx.stroke(); ctx.setLineDash([]);
  ctx.font = '30px serif'; ctx.textAlign = 'center';
  ctx.fillText(d.ok ? '🧨' : '🔒', d.tx * TILE + w / 2, d.ty * TILE + h / 2 + 10);
  ctx.font = 'bold 14px Trebuchet MS, sans-serif'; ctx.fillStyle = '#fff';
  ctx.fillText(d.label, d.tx * TILE + w / 2, d.ty * TILE - 10);
}

// Unbought land plots: dashed boundary + price sign. The land is walkable
// either way (no unlock gates) — buying it tills it into farmable soil.
function drawPlots(ctx, G) {
  if (!G.plots) return;
  for (const plot of G.plots) {
    if (plot.owned) continue;
    const x = plot.tx * TILE, y = plot.ty * TILE, w = plot.w * TILE, h = plot.h * TILE;
    ctx.fillStyle = 'rgba(255,240,200,.20)';
    rr(ctx, x, y, w, h, 12); ctx.fill();
    ctx.strokeStyle = 'rgba(255,250,238,.95)'; ctx.lineWidth = 3;
    ctx.setLineDash([12, 9]); rr(ctx, x, y, w, h, 12); ctx.stroke(); ctx.setLineDash([]);
    ctx.font = 'bold 15px Trebuchet MS, sans-serif'; ctx.textAlign = 'center';
    const label = G.cam.zoom < 0.72 ? `🗺️ ${plot.name} · ${plot.price} 🪙`
      : `🗺️ ${plot.name} · ${plot.price} 🪙 — press E here to buy & till`;
    const tw = ctx.measureText(label).width + 24;
    ctx.fillStyle = 'rgba(80,55,30,.92)'; rr(ctx, x + w / 2 - tw / 2, y + h / 2 - 16, tw, 30, 15); ctx.fill();
    ctx.fillStyle = '#fff7e8'; ctx.fillText(label, x + w / 2, y + h / 2 + 5);
  }
}

function drawEffects(ctx, G) {
  for (const e of G.effects) {
    const p = 1 - e.t / e.total;
    if (e.kind === 'burst') {
      ctx.font = `${15 + p * 8}px serif`; ctx.textAlign = 'center';
      ctx.globalAlpha = 1 - p;
      for (let i = 0; i < 6; i++) { const a = i * 1.05 + e.seed;
        ctx.fillText(e.icon, e.x + Math.cos(a) * p * 42, e.y - p * 44 + Math.sin(a) * p * 16); }
      ctx.globalAlpha = 1;
    } else if (e.kind === 'splash') {
      ctx.strokeStyle = `rgba(120,200,240,${1 - p})`; ctx.lineWidth = 3;
      for (let i = 0; i < 7; i++) { const a = -2.6 + i * 0.36;
        ctx.beginPath(); ctx.moveTo(e.x, e.y);
        ctx.quadraticCurveTo(e.x + Math.cos(a) * 26, e.y + Math.sin(a) * 30 - 14,
                             e.x + Math.cos(a) * 44, e.y + 8); ctx.stroke(); }
    } else if (e.kind === 'ring') {
      ctx.strokeStyle = `rgba(255,215,106,${1 - p})`; ctx.lineWidth = 4;
      ctx.beginPath(); ctx.ellipse(e.x, e.y, 14 + p * 56, 6 + p * 22, 0, 0, 6.29); ctx.stroke();
    }
  }
  ctx.textAlign = 'center';
  for (const f of G.floaters) {
    ctx.globalAlpha = Math.min(1, f.t);
    ctx.font = 'bold 17px Trebuchet MS, sans-serif';
    ctx.strokeStyle = 'rgba(80,55,30,.85)'; ctx.lineWidth = 4;
    ctx.strokeText(f.text, f.x, f.y); ctx.fillStyle = f.color || '#fff7e8';
    ctx.fillText(f.text, f.x, f.y);
    ctx.globalAlpha = 1;
  }
}

function drawAtmosphere(ctx, G, W, H) {
  // warm sunlight wash + soft vignette, like the concept art's glow
  if (G.night < 0.6) {
    const sun = ctx.createRadialGradient(W * 0.72, -H * 0.25, 60, W * 0.72, -H * 0.25, H * 1.25);
    sun.addColorStop(0, `rgba(255,240,190,${0.20 * (1 - G.night)})`);
    sun.addColorStop(1, 'rgba(255,240,190,0)');
    ctx.fillStyle = sun; ctx.fillRect(0, 0, W, H);
  }
  const vig = ctx.createRadialGradient(W / 2, H / 2, H * 0.52, W / 2, H / 2, H * 1.05);
  vig.addColorStop(0, 'rgba(60,40,20,0)'); vig.addColorStop(1, 'rgba(60,40,20,.20)');
  ctx.fillStyle = vig; ctx.fillRect(0, 0, W, H);
  // warm dusk / night tint
  if (G.night > 0.02) { ctx.fillStyle = `rgba(28,32,74,${G.night * 0.42})`; ctx.fillRect(0, 0, W, H); }
  if (G.dusk > 0.02) { ctx.fillStyle = `rgba(244,140,90,${G.dusk * 0.16})`; ctx.fillRect(0, 0, W, H); }
  // fireflies at night
  if (G.night > 0.3) { ctx.fillStyle = 'rgba(255,240,160,.9)';
    for (let i = 0; i < 26; i++) { const fx = (hash(i, 7) * W + Math.sin(G.time * 0.7 + i * 2.3) * 26 + W) % W;
      const fy = (hash(i, 13) * H + Math.cos(G.time * 0.9 + i * 1.7) * 20 + H) % H;
      ctx.globalAlpha = 0.35 + 0.65 * Math.abs(Math.sin(G.time * 2 + i));
      ctx.beginPath(); ctx.arc(fx, fy, 2.2, 0, 6.29); ctx.fill(); }
    ctx.globalAlpha = 1; }
  // rain
  if (G.weather === 'rain') {
    ctx.strokeStyle = 'rgba(200,230,250,.65)'; ctx.lineWidth = 1.8; ctx.beginPath();
    for (let i = 0; i < 130; i++) { const rx = (hash(i, 3) * W + G.time * 130) % W;
      const ry = (hash(i, 5) * H + G.time * 520) % H;
      ctx.moveTo(rx, ry); ctx.lineTo(rx - 5, ry + 15); }
    ctx.stroke();
    ctx.fillStyle = 'rgba(90,110,150,.16)'; ctx.fillRect(0, 0, W, H);
  }
}

// ------------------------------------------------------------ interiors
// Every house opens: walk to the door, press E, and you are inside a
// painted room (home / workshop art) with furniture collision, the same
// skeletal character, and interact points — the machine crafts, the bed
// sleeps & saves, shelves show stock. Walk to the door mat to leave.
// Interior logical space is 1280×720, matching the canvas.
const INTERIOR_IMG = {};
for (const name of ['interior-home', 'interior-workshop']) {
  const img = new Image(); img.src = 'assets/' + name + '.jpg';
  INTERIOR_IMG[name] = img;
}
export const INTERIOR = {
  // walkable floor + furniture collision rects [x,y,w,h] + interact spots
  floor: { x: 70, y: 330, w: 1140, h: 340 },
  door: { x: 640, y: 668 },
  home: {
    img: 'interior-home',
    solid: [[10, 300, 400, 190], [470, 400, 340, 150], [880, 330, 390, 190],
            [600, 250, 180, 130]],
    spots: [
      { id: 'bed', x: 210, y: 510, icon: '🛏️', label: 'E — Sleep & save' },
      { id: 'table', x: 640, y: 575, icon: '🍰', label: 'E — Sit & snack (+5 🪙 luck)' },
      { id: 'fire', x: 1060, y: 535, icon: '🔥', label: 'E — Warm by the fire' },
    ],
  },
  workshop: {
    img: 'interior-workshop',
    solid: [[60, 330, 620, 170], [900, 300, 360, 220], [980, 520, 290, 130]],
    spots: [
      { id: 'machine', x: 370, y: 525, icon: '⚙️', label: 'E — Use the machine' },
      { id: 'shelves', x: 1050, y: 545, icon: '📦', label: 'E — Check stock & goods' },
    ],
  },
};
export function interiorKind(type) {
  return ['farmhouse', 'house'].includes(type) ? 'home' : 'workshop';
}
export function drawInterior(ctx, G, W, H) {
  const room = G.interior, def = INTERIOR[room.kind];
  const img = INTERIOR_IMG[def.img];
  ctx.fillStyle = '#3a2a1c'; ctx.fillRect(0, 0, W, H);
  if (img && img.complete && img.naturalWidth) {
    // cover-fit the painted room, gently breathing with a warm light wash
    const s = Math.max(W / img.naturalWidth, H / img.naturalHeight);
    const dw = img.naturalWidth * s, dh = img.naturalHeight * s;
    ctx.drawImage(img, (W - dw) / 2, (H - dh) / 2, dw, dh);
  } else {
    ctx.fillStyle = '#e8d3ae'; ctx.fillRect(0, 0, W, 330);
    ctx.fillStyle = '#b08954'; ctx.fillRect(0, 330, W, H - 330);
  }
  const warm = ctx.createRadialGradient(W / 2, H * 0.32, 80, W / 2, H * 0.4, H);
  warm.addColorStop(0, 'rgba(255,226,160,.16)'); warm.addColorStop(1, 'rgba(70,40,16,.28)');
  ctx.fillStyle = warm; ctx.fillRect(0, 0, W, H);
  if (G.night > 0.05) { ctx.fillStyle = `rgba(40,36,80,${G.night * 0.22})`; ctx.fillRect(0, 0, W, H); }
  // interact spot markers bob over the furniture they belong to
  for (const spot of def.spots) {
    const near = Math.hypot(room.px - spot.x, room.py - spot.y) < 120;
    ctx.font = '26px serif'; ctx.textAlign = 'center';
    ctx.globalAlpha = near ? 1 : 0.75;
    ctx.fillText(spot.icon, spot.x, spot.y - 96 - Math.abs(Math.sin(G.time * 3)) * 7);
    ctx.globalAlpha = 1;
    if (near) {
      ctx.font = 'bold 15px Trebuchet MS, sans-serif';
      const tw = ctx.measureText(spot.label).width + 22;
      ctx.fillStyle = 'rgba(80,55,30,.92)'; rr(ctx, spot.x - tw / 2, spot.y - 132, tw, 26, 13); ctx.fill();
      ctx.fillStyle = '#fff7e8'; ctx.fillText(spot.label, spot.x, spot.y - 114);
    }
  }
  // door mat at the bottom centre — walk onto it (or press E) to leave
  ctx.fillStyle = '#a8574a'; rr(ctx, INTERIOR.door.x - 62, INTERIOR.door.y - 8, 124, 40, 10); ctx.fill();
  ctx.strokeStyle = '#e8c9a0'; ctx.lineWidth = 3; rr(ctx, INTERIOR.door.x - 54, INTERIOR.door.y - 2, 108, 28, 8); ctx.stroke();
  ctx.font = 'bold 15px Trebuchet MS, sans-serif'; ctx.textAlign = 'center';
  ctx.fillStyle = '#fff7e8'; ctx.fillText('🚪 Leave', INTERIOR.door.x, INTERIOR.door.y + 18);
  // the hero, same skeletal rig, sized to the room's furniture
  const flip = Math.cos(G.player.dir) < 0;
  drawPerson(ctx, room.px, room.py, '#e57ba0', null, G.time, room.moving,
    null, 'player', flip, room.moving ? 'walk' : 'idle');
  // room title plaque
  const st = buildingStyle(room.building.type);
  ctx.font = 'bold 19px Trebuchet MS, sans-serif';
  const title = `${st.icon} ${st.name} — inside`;
  const tw = ctx.measureText(title).width + 34;
  ctx.fillStyle = 'rgba(255,250,238,.94)'; rr(ctx, W / 2 - tw / 2, 16, tw, 36, 18); ctx.fill();
  ctx.fillStyle = '#6b4a2b'; ctx.fillText(title, W / 2, 40);
  drawEffects(ctx, G);
}

export function drawMinimap(ctx, G) {
  const W = ctx.canvas.width, H = ctx.canvas.height;
  const sx = W / (MW * TILE), sy = H / (MH * TILE);
  ctx.fillStyle = '#6fc3e7'; ctx.fillRect(0, 0, W, H);
  for (let y = 0; y < MH; y++) for (let x = 0; x < MW; x++) {
    const t = G.world.tiles[y * MW + x];
    if (t === T.WATER) continue;
    const mh = Math.round(tileHeight(G.world, x, y));
    ctx.fillStyle = t === T.SAND ? '#f2dfae' : t === T.SOIL || t === T.SOIL_WET ? '#b07a4e'
      : t === T.ROAD || t === T.PLAZA || t === T.BRIDGE ? '#e2cf9f'
      : mh >= 2 ? '#a9d487' : mh >= 1 ? '#93c474' : '#82bb6b';
    ctx.fillRect(x * TILE * sx, y * TILE * sy, TILE * sx + 1, TILE * sy + 1);
  }
  ctx.fillStyle = '#c65a4a';
  for (const b of G.world.buildings) { const st = buildingStyle(b.type);
    ctx.fillRect(b.x * sx, b.y * sy, (b.w || st.w) * TILE * sx, (b.h || st.h) * TILE * sy); }
  if (G.plots) for (const plot of G.plots) if (!plot.owned) {
    ctx.strokeStyle = '#fff3d6'; ctx.lineWidth = 1.6; ctx.setLineDash([3, 3]);
    ctx.strokeRect(plot.tx * TILE * sx, plot.ty * TILE * sy, plot.w * TILE * sx, plot.h * TILE * sy);
    ctx.setLineDash([]);
  }
  ctx.font = '9px Trebuchet MS, sans-serif'; ctx.textAlign = 'center';
  for (const lm of G.world.landmarks) {
    ctx.fillStyle = 'rgba(255,250,238,.9)';
    const label = lm.name, tw = ctx.measureText(label).width + 6;
    rr(ctx, lm.x * TILE * sx - tw / 2, lm.y * TILE * sy - 6, tw, 11, 5); ctx.fill();
    ctx.fillStyle = '#6b4a2b'; ctx.fillText(label, lm.x * TILE * sx, lm.y * TILE * sy + 3);
  }
  if (G.waypoint) {
    ctx.strokeStyle = '#fff'; ctx.lineWidth = 2; ctx.setLineDash([3, 4]);
    ctx.beginPath(); ctx.moveTo(G.player.x * sx, G.player.y * sy);
    ctx.lineTo(G.waypoint.x * sx, G.waypoint.y * sy); ctx.stroke(); ctx.setLineDash([]);
    ctx.font = '13px serif'; ctx.fillText('🚩', G.waypoint.x * sx, G.waypoint.y * sy);
  }
  if (G.merchant.present) { ctx.font = '15px serif';
    ctx.fillText(G.merchant.kind === 'special' ? '✨' : '🚚',
      G.merchant.x * sx, G.merchant.y * sy - 4 - Math.abs(Math.sin(G.time * 4)) * 3); }
  // quest target marker
  if (G.questTarget) { ctx.font = '15px serif';
    ctx.fillText('❗', G.questTarget.x * sx, G.questTarget.y * sy - 6 - Math.abs(Math.sin(G.time * 4)) * 4); }
  // player dot with white ring
  ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(G.player.x * sx, G.player.y * sy, 6, 0, 6.29); ctx.fill();
  ctx.fillStyle = '#e57ba0'; ctx.beginPath(); ctx.arc(G.player.x * sx, G.player.y * sy, 4.2, 0, 6.29); ctx.fill();
}

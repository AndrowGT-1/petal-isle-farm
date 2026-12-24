// Petal Isle Farm — all canvas drawing: terrain, buildings, animals, people,
// weather, day/night light and the minimap. Kawaii pastel, soft shadows,
// everything drawn from code (no image files, works offline).

import { TILE, MW, MH, T } from './world.js';
import { BUILDINGS, CROPS, ITEMS } from './data.js';

const TILE_COLORS = {
  [T.SAND]: '#f2dfae', [T.GRASS]: '#9ed98a', [T.GRASS2]: '#8fce7c',
  [T.SOIL]: '#b07a4e', [T.SOIL_WET]: '#8a5a38', [T.ROAD]: '#e2cf9f',
  [T.STONE_ROAD]: '#cfc4ae', [T.BRIDGE]: '#c49a68', [T.SALT]: '#fdf6ec',
  [T.PLAZA]: '#ecd9b8', [T.FLOWER]: '#a5dd8f',
};

function rr(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
}
function shadow(ctx, x, y, rx) {
  ctx.fillStyle = 'rgba(60,80,40,.22)';
  ctx.beginPath(); ctx.ellipse(x, y, rx, rx * 0.36, 0, 0, 6.29); ctx.fill();
}
function hash(x, y) { let n = (x * 374761393 + y * 668265263) ^ 0x5bf03635; n = (n ^ (n >> 13)) * 1274126177; return ((n ^ (n >> 16)) >>> 0) / 4294967295; }

export function drawWorld(ctx, G, W, H) {
  const { cam } = G;
  ctx.fillStyle = '#6fc3e7'; ctx.fillRect(0, 0, W, H);
  ctx.save();
  ctx.translate(W / 2, H / 2); ctx.scale(cam.zoom, cam.zoom); ctx.translate(-cam.x, -cam.y);

  const x0 = Math.max(0, Math.floor((cam.x - W / 2 / cam.zoom) / TILE) - 1);
  const x1 = Math.min(MW - 1, Math.ceil((cam.x + W / 2 / cam.zoom) / TILE) + 1);
  const y0 = Math.max(0, Math.floor((cam.y - H / 2 / cam.zoom) / TILE) - 1);
  const y1 = Math.min(MH - 1, Math.ceil((cam.y + H / 2 / cam.zoom) / TILE) + 1);
  const t = G.time;

  // Water with moving sparkle, then land tiles.
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
    const tile = G.world.tiles[y * MW + x], px = x * TILE, py = y * TILE;
    if (tile === T.WATER) {
      ctx.fillStyle = '#6fc3e7'; ctx.fillRect(px, py, TILE + 1, TILE + 1);
      const s = hash(x, y);
      if (s > 0.55) { ctx.strokeStyle = 'rgba(255,255,255,.55)'; ctx.lineWidth = 2;
        const off = Math.sin(t * 1.6 + s * 9) * 4;
        ctx.beginPath(); ctx.arc(px + 10 + s * 20 + off, py + 12 + s * 16, 6, 3.4, 5.9); ctx.stroke(); }
      continue;
    }
    ctx.fillStyle = TILE_COLORS[tile] || '#9ed98a';
    ctx.fillRect(px, py, TILE + 1, TILE + 1);
    const s = hash(x, y);
    if (tile === T.GRASS || tile === T.GRASS2 || tile === T.FLOWER) {
      ctx.strokeStyle = 'rgba(70,140,70,.5)'; ctx.lineWidth = 1.6;
      for (let i = 0; i < 3; i++) { const gx = px + 6 + hash(x * 3 + i, y) * 28, gy = py + 10 + hash(x, y * 3 + i) * 24;
        const sway = Math.sin(t * 2 + gx * 0.05) * 1.6;
        ctx.beginPath(); ctx.moveTo(gx, gy); ctx.quadraticCurveTo(gx + sway, gy - 5, gx + sway * 1.6, gy - 8); ctx.stroke(); }
      if (tile === T.FLOWER || s > 0.86) {
        ctx.fillStyle = ['#f49ac1', '#fff', '#ffd76a', '#c9a7eb'][Math.floor(s * 4) % 4];
        for (let i = 0; i < 4; i++) { const fx = px + 8 + hash(x + i * 7, y) * 24, fy = py + 8 + hash(x, y + i * 7) * 24;
          ctx.beginPath(); ctx.arc(fx, fy, 2.6, 0, 6.29); ctx.fill(); }
      }
    } else if (tile === T.SOIL || tile === T.SOIL_WET) {
      ctx.strokeStyle = tile === T.SOIL ? 'rgba(120,75,40,.55)' : 'rgba(70,42,22,.6)'; ctx.lineWidth = 3;
      for (let i = 0; i < 3; i++) { ctx.beginPath(); ctx.moveTo(px + 3, py + 8 + i * 12); ctx.lineTo(px + TILE - 3, py + 8 + i * 12); ctx.stroke(); }
    } else if (tile === T.ROAD || tile === T.PLAZA || tile === T.STONE_ROAD) {
      ctx.fillStyle = 'rgba(160,130,90,.35)';
      for (let i = 0; i < 3; i++) { ctx.beginPath();
        ctx.ellipse(px + 8 + hash(x + i, y) * 24, py + 8 + hash(x, y + i) * 24, 4, 2.6, 0, 0, 6.29); ctx.fill(); }
    } else if (tile === T.BRIDGE) {
      ctx.strokeStyle = 'rgba(110,75,40,.7)'; ctx.lineWidth = 2;
      for (let i = 0; i < 4; i++) { ctx.beginPath(); ctx.moveTo(px, py + 6 + i * 10); ctx.lineTo(px + TILE, py + 6 + i * 10); ctx.stroke(); }
    } else if (tile === T.SALT) {
      ctx.strokeStyle = 'rgba(190,170,140,.8)'; ctx.lineWidth = 2;
      ctx.strokeRect(px + 3, py + 3, TILE - 6, TILE - 6);
      ctx.fillStyle = 'rgba(255,255,255,.9)';
      ctx.beginPath(); ctx.arc(px + 20, py + 20, 5 + s * 3, 0, 6.29); ctx.fill();
    }
  }

  drawCrops(ctx, G);
  if (G.waypoint) drawRoute(ctx, G);

  // Depth-sorted sprites: objects, buildings, animals, npcs, workers, player.
  const sprites = [];
  for (const o of G.world.objects) sprites.push({ y: o.y, draw: () => drawObject(ctx, G, o) });
  for (const b of G.world.buildings) sprites.push({ y: b.y + (BUILDINGS[b.type]?.h || 3) * TILE, draw: () => drawBuilding(ctx, G, b) });
  for (const a of G.world.animals) if (!(G.player.riding && a === G.horse)) sprites.push({ y: a.y, draw: () => drawAnimal(ctx, G, a) });
  for (const n of G.world.npcs) sprites.push({ y: n.y, draw: () => drawPerson(ctx, n.x, n.y, n.color, n.icon, G.time, false) });
  for (const w of G.workers) sprites.push({ y: w.y, draw: () => drawPerson(ctx, w.x, w.y, '#5da873', w.icon, G.time + w.phase, w.moving) });
  if (G.merchant.present) sprites.push({ y: G.merchant.y, draw: () => drawMerchant(ctx, G) });
  sprites.push({ y: G.player.y, draw: () => drawPlayer(ctx, G) });
  sprites.sort((a, b) => a.y - b.y).forEach(s => s.draw());

  if (G.buildGhost) drawGhost(ctx, G);
  drawEffects(ctx, G);
  ctx.restore();

  drawAtmosphere(ctx, G, W, H);
}

function drawCrops(ctx, G) {
  for (const c of G.crops.values()) {
    const px = c.tx * TILE + TILE / 2, py = c.ty * TILE + TILE / 2;
    const def = CROPS[c.kind], g = Math.min(1, c.growth);
    const h = 6 + g * 22 * def.tall;
    ctx.strokeStyle = g > 0.85 ? '#c9a83c' : '#4e9a4e'; ctx.lineWidth = 2.4;
    for (let i = -1; i <= 1; i++) {
      const sway = Math.sin(G.time * 2 + px * 0.04 + i) * 2 * g;
      ctx.beginPath(); ctx.moveTo(px + i * 9, py + 8);
      ctx.quadraticCurveTo(px + i * 9 + sway, py + 8 - h * 0.6, px + i * 11 + sway, py + 8 - h); ctx.stroke();
    }
    if (g > 0.45) { ctx.fillStyle = def.color;
      for (let i = -1; i <= 1; i++) { ctx.beginPath();
        ctx.arc(px + i * 11, py + 6 - h, 3 + g * 4.5, 0, 6.29); ctx.fill(); } }
    if (g >= 1) { // ready: glow ring + bouncing marker
      ctx.strokeStyle = 'rgba(255,215,106,.9)'; ctx.lineWidth = 2.5;
      ctx.beginPath(); ctx.ellipse(px, py + 9, 15 + Math.sin(G.time * 4) * 2, 6, 0, 0, 6.29); ctx.stroke();
      ctx.font = '15px serif'; ctx.textAlign = 'center';
      ctx.fillText(ITEMS[c.kind].icon, px, py - 26 - Math.abs(Math.sin(G.time * 3.4)) * 5);
    } else if (!c.wet) {
      ctx.font = '13px serif'; ctx.textAlign = 'center';
      ctx.fillText('💧', px + 12, py - 14 + Math.sin(G.time * 3) * 2);
    }
    // maturity mini-bar
    ctx.fillStyle = 'rgba(255,250,238,.9)'; rr(ctx, px - 14, py + 13, 28, 5, 3); ctx.fill();
    ctx.fillStyle = g >= 1 ? '#f2b84b' : '#6abe6a'; rr(ctx, px - 13, py + 14, 26 * g, 3, 2); ctx.fill();
  }
}

function drawRoute(ctx, G) {
  const p = G.player, w = G.waypoint;
  ctx.strokeStyle = 'rgba(255,255,255,.95)'; ctx.lineWidth = 4; ctx.setLineDash([2, 12]); ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(p.x, p.y - 6); ctx.lineTo(w.x, w.y - 6); ctx.stroke();
  ctx.setLineDash([]);
  ctx.font = '26px serif'; ctx.textAlign = 'center';
  ctx.fillText('🚩', w.x, w.y - 14 - Math.abs(Math.sin(G.time * 3)) * 6);
}

const BUILDING_STYLE = {
  farmhouse: { name: 'Farmhouse', icon: '🏡', roof: '#e57ba0', wall: '#fff6ea', w: 4, h: 3 },
  house:     { name: 'Cottage',   icon: '🏠', roof: '#c98a5a', wall: '#fdf3dd', w: 3, h: 3 },
  station:   { name: 'Station',   icon: '🚉', roof: '#5a9ec8', wall: '#eef6fb', w: 5, h: 3 },
};
export function buildingStyle(type) { return BUILDINGS[type] || BUILDING_STYLE[type] || BUILDING_STYLE.house; }

function drawBuilding(ctx, G, b) {
  const st = buildingStyle(b.type);
  const w = st.w * TILE, h = st.h * TILE, x = b.x, y = b.y;
  shadow(ctx, x + w / 2, y + h - 2, w * 0.52);
  if (b.buildT > 0) { // construction: scaffold + progress
    const p = 1 - b.buildT;
    ctx.fillStyle = 'rgba(200,170,130,.5)'; ctx.fillRect(x + 4, y + h * (1 - p), w - 8, h * p);
    ctx.strokeStyle = '#a87f4e'; ctx.lineWidth = 4;
    ctx.strokeRect(x + 4, y + 8, w - 8, h - 12);
    ctx.beginPath(); ctx.moveTo(x + 4, y + h - 4); ctx.lineTo(x + w - 4, y + 8);
    ctx.moveTo(x + w - 4, y + h - 4); ctx.lineTo(x + 4, y + 8); ctx.stroke();
    ctx.font = '24px serif'; ctx.textAlign = 'center';
    ctx.fillText('🔨', x + w / 2 + Math.sin(G.time * 6) * 8, y + h / 2);
    progressBar(ctx, x + 8, y - 14, w - 16, p, '#f2b84b', '🔨');
    return;
  }
  // walls, roof, door, windows
  ctx.fillStyle = st.wall; rr(ctx, x + 4, y + h * 0.34, w - 8, h * 0.62, 6); ctx.fill();
  ctx.fillStyle = st.roof;
  ctx.beginPath(); ctx.moveTo(x - 4, y + h * 0.4); ctx.lineTo(x + w / 2, y - h * 0.16);
  ctx.lineTo(x + w + 4, y + h * 0.4); ctx.closePath(); ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,.35)';
  ctx.beginPath(); ctx.moveTo(x + w / 2, y - h * 0.16); ctx.lineTo(x + w + 4, y + h * 0.4);
  ctx.lineTo(x + w * 0.72, y + h * 0.4); ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#8a5a38'; rr(ctx, x + w / 2 - 11, y + h - 38, 22, 36, 9); ctx.fill();
  ctx.fillStyle = '#ffe9a8';
  rr(ctx, x + 14, y + h * 0.52, 20, 18, 4); ctx.fill();
  rr(ctx, x + w - 34, y + h * 0.52, 20, 18, 4); ctx.fill();
  ctx.strokeStyle = 'rgba(140,100,60,.6)'; ctx.lineWidth = 2;
  ctx.strokeRect(x + 14, y + h * 0.52, 20, 18); ctx.strokeRect(x + w - 34, y + h * 0.52, 20, 18);
  // chimney smoke while a workshop is producing
  if (b.queue.length) {
    ctx.fillStyle = '#b08968'; ctx.fillRect(x + w - 30, y - 6, 14, 26);
    for (let i = 0; i < 3; i++) { const ph = (G.time * 0.5 + i / 3) % 1;
      ctx.fillStyle = `rgba(255,255,255,${0.75 * (1 - ph)})`;
      ctx.beginPath(); ctx.arc(x + w - 23 + Math.sin(ph * 6) * 6, y - 12 - ph * 42, 6 + ph * 9, 0, 6.29); ctx.fill(); }
    const job = b.queue[0];
    progressBar(ctx, x + 8, y - h * 0.16 - 20, w - 16, 1 - job.t / job.total, '#5a9ec8', ITEMS[job.out].icon);
  }
  if (b.done.length) { ctx.font = '20px serif'; ctx.textAlign = 'center';
    ctx.fillText('🎁', x + w / 2, y - h * 0.16 - 8 - Math.abs(Math.sin(G.time * 3.5)) * 5); }
  // name sign
  ctx.font = 'bold 13px Trebuchet MS, sans-serif'; ctx.textAlign = 'center';
  const label = `${st.icon} ${st.name}`;
  const tw = ctx.measureText(label).width + 16;
  ctx.fillStyle = 'rgba(255,250,238,.92)'; rr(ctx, x + w / 2 - tw / 2, y + h + 2, tw, 19, 9); ctx.fill();
  ctx.fillStyle = '#6b4a2b'; ctx.fillText(label, x + w / 2, y + h + 16);
}

export function progressBar(ctx, x, y, w, frac, color, icon) {
  ctx.fillStyle = 'rgba(255,250,238,.95)'; rr(ctx, x, y, w, 13, 7); ctx.fill();
  ctx.fillStyle = color; if (frac > 0.02) { rr(ctx, x + 2, y + 2, (w - 4) * Math.min(1, frac), 9, 5); ctx.fill(); }
  if (icon) { ctx.font = '12px serif'; ctx.textAlign = 'left'; ctx.fillText(icon, x + 3, y + 11); }
  ctx.font = 'bold 10px Trebuchet MS, sans-serif'; ctx.fillStyle = '#6b4a2b'; ctx.textAlign = 'right';
  ctx.fillText(Math.round(frac * 100) + '%', x + w - 4, y + 11);
}

function drawObject(ctx, G, o) {
  const { x, y } = o, t = G.time, sway = Math.sin(t * 1.8 + x * 0.03) * 2;
  const shake = o.shake > 0 ? Math.sin(t * 40) * 3 * o.shake : 0;
  shadow(ctx, x, y + 6, 20);
  ctx.save(); ctx.translate(x + shake, y);
  if (o.kind === 'pine') {
    ctx.fillStyle = '#8a5a38'; ctx.fillRect(-4, -8, 8, 16);
    ctx.fillStyle = '#3f8a5a';
    for (let i = 0; i < 3; i++) { const w = 34 - i * 8, yy = -12 - i * 20;
      ctx.beginPath(); ctx.moveTo(-w / 2 + sway * i * 0.4, yy); ctx.lineTo(w / 2 + sway * i * 0.4, yy);
      ctx.lineTo(sway * i * 0.4, yy - 30); ctx.closePath(); ctx.fill(); }
  } else if (o.kind === 'tree' || o.kind === 'sakura' || o.kind === 'apple') {
    ctx.fillStyle = '#8a5a38'; ctx.fillRect(-4, -10, 8, 18);
    const cols = o.kind === 'sakura' ? ['#f7c3d9', '#f49ac1', '#fbd9e8']
      : o.kind === 'apple' ? ['#5da873', '#7ec86a', '#4e9a5e'] : ['#6abe6a', '#8fd07c', '#5da873'];
    cols.forEach((c, i) => { ctx.fillStyle = c; ctx.beginPath();
      ctx.arc((i - 1) * 15 + sway, -34 - (i === 1 ? 12 : 0), 21 - i * 2, 0, 6.29); ctx.fill(); });
    if (o.kind === 'apple') { ctx.fillStyle = '#e84a4a';
      for (let i = 0; i < 6; i++) { ctx.beginPath();
        ctx.arc(-18 + hash(o.tx + i, o.ty) * 36, -46 + hash(o.tx, o.ty + i) * 26, 3.4, 0, 6.29); ctx.fill(); } }
    if (o.kind === 'sakura') { ctx.fillStyle = 'rgba(247,195,217,.8)';
      for (let i = 0; i < 4; i++) { const ph = (t * 0.14 + hash(o.tx + i, o.ty)) % 1;
        ctx.beginPath(); ctx.ellipse(-16 + ph * 40, -30 + ph * 36, 3.4, 2.2, ph * 5, 0, 6.29); ctx.fill(); } }
  } else if (o.kind === 'rock') {
    ctx.fillStyle = '#b8b2a4'; ctx.beginPath();
    ctx.moveTo(-18, 6); ctx.lineTo(-10, -14); ctx.lineTo(6, -20); ctx.lineTo(18, -4); ctx.lineTo(16, 6); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#cfc9ba'; ctx.beginPath(); ctx.moveTo(-10, -14); ctx.lineTo(6, -20); ctx.lineTo(10, -6); ctx.lineTo(-4, -4); ctx.closePath(); ctx.fill();
  } else if (o.kind === 'bush' || o.kind === 'mushroom') {
    ctx.fillStyle = '#5da873'; ctx.beginPath(); ctx.arc(0, -6, 15, 0, 6.29); ctx.arc(12, -2, 11, 0, 6.29); ctx.fill();
    ctx.fillStyle = o.kind === 'mushroom' ? '#e84a4a' : '#7a5ac8';
    for (let i = 0; i < 5; i++) { ctx.beginPath();
      ctx.arc(-12 + hash(o.tx + i, o.ty) * 26, -14 + hash(o.tx, o.ty + i) * 14, 3.6, 0, 6.29); ctx.fill(); }
  } else if (o.kind === 'fence') {
    ctx.fillStyle = '#b08954';
    ctx.fillRect(-19, -12, 38, 5); ctx.fillRect(-19, -3, 38, 5);
    ctx.fillStyle = '#966f3e';
    [-16, -2, 12].forEach(fx => { ctx.fillRect(fx, -17, 6, 24);
      ctx.beginPath(); ctx.moveTo(fx, -17); ctx.lineTo(fx + 3, -22); ctx.lineTo(fx + 6, -17); ctx.closePath(); ctx.fill(); });
  } else if (o.kind === 'beehive') {
    ctx.fillStyle = '#8a5a38'; ctx.fillRect(-3, -6, 6, 14);
    ctx.fillStyle = '#f2c14e'; rr(ctx, -14, -34, 28, 30, 10); ctx.fill();
    ctx.strokeStyle = '#d9a83c'; ctx.lineWidth = 3;
    for (let i = 0; i < 3; i++) { ctx.beginPath(); ctx.moveTo(-14, -24 + i * 9); ctx.lineTo(14, -24 + i * 9); ctx.stroke(); }
    ctx.fillStyle = '#6b4a2b';
    for (let i = 0; i < 3; i++) { const a = t * 2.4 + i * 2.1;
      ctx.beginPath(); ctx.arc(Math.cos(a) * 24, -22 + Math.sin(a * 1.7) * 9, 2.6, 0, 6.29); ctx.fill(); }
  } else if (o.kind === 'windmill') {
    ctx.fillStyle = '#f7e8cf'; ctx.beginPath();
    ctx.moveTo(-20, 10); ctx.lineTo(-13, -58); ctx.lineTo(13, -58); ctx.lineTo(20, 10); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#c65a4a'; ctx.beginPath(); ctx.moveTo(-16, -56); ctx.lineTo(0, -76); ctx.lineTo(16, -56); ctx.closePath(); ctx.fill();
    ctx.save(); ctx.translate(0, -58); ctx.rotate(t * 0.55);
    ctx.fillStyle = 'rgba(255,250,238,.95)';
    for (let i = 0; i < 4; i++) { ctx.rotate(Math.PI / 2); rr(ctx, -4, -52, 9, 48, 4); ctx.fill(); }
    ctx.restore();
    ctx.fillStyle = '#8a5a38'; ctx.beginPath(); ctx.arc(0, -58, 6, 0, 6.29); ctx.fill();
  } else if (o.kind === 'lighthouse') {
    for (let i = 0; i < 5; i++) { ctx.fillStyle = i % 2 ? '#e84a4a' : '#fff6ea';
      const w = 30 - i * 3; ctx.fillRect(-w / 2, 8 - (i + 1) * 18, w, 18); }
    ctx.fillStyle = '#6b4a2b'; ctx.fillRect(-11, -96, 22, 14);
    ctx.fillStyle = '#ffe9a8'; ctx.beginPath(); ctx.arc(0, -89, 6.5, 0, 6.29); ctx.fill();
    if (G.night > 0.25) { const a = t * 0.5;
      const grad = ctx.createRadialGradient(0, -89, 4, 0, -89, 190);
      grad.addColorStop(0, 'rgba(255,233,168,.5)'); grad.addColorStop(1, 'rgba(255,233,168,0)');
      ctx.fillStyle = grad; ctx.beginPath(); ctx.moveTo(0, -89);
      ctx.arc(0, -89, 190, a - 0.16, a + 0.16); ctx.closePath(); ctx.fill(); }
  } else if (o.kind === 'waterfall') {
    ctx.fillStyle = '#9a938a'; ctx.beginPath();
    ctx.moveTo(-34, 16); ctx.lineTo(-24, -34); ctx.lineTo(24, -34); ctx.lineTo(34, 16); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#a8dcf2'; ctx.fillRect(-13, -34, 26, 52);
    ctx.strokeStyle = 'rgba(255,255,255,.85)'; ctx.lineWidth = 3;
    for (let i = 0; i < 4; i++) { const off = (t * 90 + i * 17) % 52;
      ctx.beginPath(); ctx.moveTo(-9 + i * 6, -34 + off); ctx.lineTo(-9 + i * 6, -24 + off); ctx.stroke(); }
    ctx.fillStyle = 'rgba(255,255,255,.55)';
    for (let i = 0; i < 4; i++) { ctx.beginPath();
      ctx.arc(-12 + i * 8 + Math.sin(t * 3 + i) * 3, 18, 6 + Math.sin(t * 4 + i * 2) * 2, 0, 6.29); ctx.fill(); }
  } else if (o.kind === 'hotspring') {
    ctx.font = '30px serif'; ctx.textAlign = 'center'; ctx.fillText('♨️', 0, -8);
    ctx.fillStyle = 'rgba(255,255,255,.6)';
    for (let i = 0; i < 3; i++) { const ph = (t * 0.3 + i / 3) % 1;
      ctx.beginPath(); ctx.arc(Math.sin(ph * 7 + i) * 12, -16 - ph * 34, 5 + ph * 7, 0, 6.29); ctx.fill(); }
  } else if (o.kind === 'pier') {
    ctx.fillStyle = '#c49a68'; ctx.fillRect(-16, -6, 32, 66);
    ctx.strokeStyle = 'rgba(110,75,40,.7)'; ctx.lineWidth = 2;
    for (let i = 0; i < 6; i++) { ctx.beginPath(); ctx.moveTo(-16, 2 + i * 11); ctx.lineTo(16, 2 + i * 11); ctx.stroke(); }
    ctx.font = '24px serif'; ctx.textAlign = 'center'; ctx.fillText('⛵', 26, 44 + Math.sin(t * 1.8) * 3);
  } else if (o.kind === 'well') {
    ctx.fillStyle = '#b8b2a4'; rr(ctx, -16, -14, 32, 22, 6); ctx.fill();
    ctx.fillStyle = '#5a9ec8'; ctx.beginPath(); ctx.ellipse(0, -13, 12, 5, 0, 0, 6.29); ctx.fill();
    ctx.fillStyle = '#8a5a38'; ctx.fillRect(-17, -40, 4, 28); ctx.fillRect(13, -40, 4, 28);
    ctx.fillStyle = '#c65a4a'; ctx.beginPath(); ctx.moveTo(-22, -38); ctx.lineTo(0, -54); ctx.lineTo(22, -38); ctx.closePath(); ctx.fill();
  }
  ctx.restore();
}

const ANIMAL_STYLE = {
  chicken: { body: '#fff6ea', head: '#fff6ea', size: 0.62, icon: '🥚' },
  cow:     { body: '#fff6ea', head: '#f7d9c4', size: 1.15, icon: '🥛' },
  sheep:   { body: '#fdf6ec', head: '#8a6a55', size: 0.95, icon: '🧶' },
  pig:     { body: '#f7b8c9', head: '#f7b8c9', size: 0.95, icon: '💗' },
  duck:    { body: '#fdf3b8', head: '#fdf3b8', size: 0.6,  icon: '🥚' },
  cat:     { body: '#f2a65a', head: '#f2a65a', size: 0.55, icon: '💗' },
  dog:     { body: '#c98a5a', head: '#c98a5a', size: 0.7,  icon: '💗' },
  horse:   { body: '#e8b48a', head: '#e8b48a', size: 1.3,  icon: '🥕' },
};

export function drawAnimal(ctx, G, a) {
  const st = ANIMAL_STYLE[a.kind], s = st.size, t = G.time;
  const moving = a.state === 'walk';
  const bob = moving ? Math.abs(Math.sin(t * 9 + a.x * 0.05)) * 3 : Math.sin(t * 2 + a.x * 0.05) * 0.8;
  const flip = Math.cos(a.dir) < 0 ? -1 : 1;
  shadow(ctx, a.x, a.y + 8 * s, 20 * s);
  ctx.save(); ctx.translate(a.x, a.y - bob); ctx.scale(flip * s, s);
  // legs
  ctx.strokeStyle = 'rgba(90,65,45,.85)'; ctx.lineWidth = 4.5; ctx.lineCap = 'round';
  const lp = moving ? Math.sin(t * 10 + a.x * 0.05) * 7 : 0;
  [[-11, lp], [11, -lp], [-5, -lp], [6, lp]].forEach(([lx, ph]) => {
    ctx.beginPath(); ctx.moveTo(lx, 2); ctx.lineTo(lx + ph * 0.6, 13); ctx.stroke(); });
  // tail
  ctx.strokeStyle = a.kind === 'horse' ? '#8a5a38' : st.body; ctx.lineWidth = a.kind === 'horse' ? 6 : 4;
  ctx.beginPath(); ctx.moveTo(-19, -12);
  ctx.quadraticCurveTo(-27, -8 + Math.sin(t * 5 + a.y * 0.05) * 4, -25, 2); ctx.stroke();
  // body (sheep get extra fluff)
  ctx.fillStyle = st.body;
  ctx.beginPath(); ctx.ellipse(0, -11, 21, 14.5, 0, 0, 6.29); ctx.fill();
  if (a.kind === 'sheep') for (let i = 0; i < 7; i++) { ctx.beginPath();
    ctx.arc(-16 + i * 5.5, -20 + (i % 2) * 5, 8.5, 0, 6.29); ctx.fill(); }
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

export function drawPerson(ctx, x, y, color, icon, t, moving) {
  const bob = moving ? Math.abs(Math.sin(t * 10)) * 3.4 : Math.sin(t * 2.2) * 0.8;
  shadow(ctx, x, y + 12, 14);
  ctx.save(); ctx.translate(x, y - bob);
  ctx.strokeStyle = '#5a6a8a'; ctx.lineWidth = 6; ctx.lineCap = 'round';
  const lp = moving ? Math.sin(t * 10) * 8 : 0;
  ctx.beginPath(); ctx.moveTo(-4, 2); ctx.lineTo(-4 + lp * 0.7, 13); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(4, 2); ctx.lineTo(4 - lp * 0.7, 13); ctx.stroke();
  ctx.fillStyle = color; rr(ctx, -11, -22, 22, 26, 9); ctx.fill();          // body
  ctx.strokeStyle = color; ctx.lineWidth = 5.5;
  ctx.beginPath(); ctx.moveTo(-11, -16); ctx.lineTo(-16, -4 + lp * 0.8); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(11, -16); ctx.lineTo(16, -4 - lp * 0.8); ctx.stroke();
  ctx.fillStyle = '#ffe0bd'; ctx.beginPath(); ctx.arc(0, -32, 11.5, 0, 6.29); ctx.fill(); // head
  ctx.fillStyle = '#6b4a2b'; ctx.beginPath(); ctx.arc(0, -37, 11.5, Math.PI * 1.02, Math.PI * 1.98); ctx.fill(); // hair
  ctx.fillStyle = '#3a2c20';
  ctx.beginPath(); ctx.arc(-4, -31, 1.7, 0, 6.29); ctx.fill();
  ctx.beginPath(); ctx.arc(4, -31, 1.7, 0, 6.29); ctx.fill();
  ctx.fillStyle = 'rgba(244,154,193,.8)';
  ctx.beginPath(); ctx.arc(-7.5, -27.5, 3, 0, 6.29); ctx.fill();
  ctx.beginPath(); ctx.arc(7.5, -27.5, 3, 0, 6.29); ctx.fill();
  ctx.restore();
  if (icon) { ctx.font = '16px serif'; ctx.textAlign = 'center';
    ctx.fillText(icon, x + 15, y - 40 - bob); }
}

function drawPlayer(ctx, G) {
  const p = G.player;
  if (p.riding && G.horse) {
    const h = { ...G.horse, x: p.x, y: p.y, dir: p.dir, state: p.moving ? 'walk' : 'idle' };
    drawAnimal(ctx, G, h);
    drawPerson(ctx, p.x, p.y - 34, '#e57ba0', null, G.time, false);
  } else {
    drawPerson(ctx, p.x, p.y, '#e57ba0', null, G.time, p.moving);
    // straw hat
    ctx.fillStyle = '#f2d98a'; ctx.beginPath();
    ctx.ellipse(p.x, p.y - 42 - (p.moving ? Math.abs(Math.sin(G.time * 10)) * 3.4 : 0), 16, 5.5, 0, 0, 6.29); ctx.fill();
  }
  if (G.nearLabel) {
    ctx.font = 'bold 14px Trebuchet MS, sans-serif'; ctx.textAlign = 'center';
    const tw = ctx.measureText(G.nearLabel).width + 20;
    ctx.fillStyle = 'rgba(80,55,30,.92)'; rr(ctx, p.x - tw / 2, p.y - 86, tw, 24, 12); ctx.fill();
    ctx.fillStyle = '#fff7e8'; ctx.fillText(G.nearLabel, p.x, p.y - 69);
  }
}

function drawMerchant(ctx, G) {
  const m = G.merchant, t = G.time;
  shadow(ctx, m.x, m.y + 16, 52);
  // truck
  ctx.fillStyle = m.kind === 'finished' ? '#9a7ec8' : '#5da873';
  rr(ctx, m.x - 58, m.y - 46, 84, 52, 9); ctx.fill();
  ctx.fillStyle = '#fff6ea'; rr(ctx, m.x - 52, m.y - 40, 72, 30, 6); ctx.fill();
  ctx.font = '24px serif'; ctx.textAlign = 'center';
  ctx.fillText(m.kind === 'finished' ? '🍰🧀' : '🌾🥚', m.x - 16, m.y - 16);
  ctx.fillStyle = m.kind === 'finished' ? '#7a5ac8' : '#3f7d55';
  rr(ctx, m.x + 26, m.y - 34, 34, 40, 8); ctx.fill();
  ctx.fillStyle = '#cdeffb'; rr(ctx, m.x + 38, m.y - 30, 18, 16, 4); ctx.fill();
  ctx.fillStyle = '#3a2c20';
  [-36, 40].forEach(dx => { ctx.beginPath(); ctx.arc(m.x + dx, m.y + 8, 11, 0, 6.29); ctx.fill();
    ctx.fillStyle = '#e8e2d4'; ctx.beginPath(); ctx.arc(m.x + dx, m.y + 8, 5, 0, 6.29); ctx.fill();
    ctx.fillStyle = '#3a2c20'; });
  drawPerson(ctx, m.x + 74, m.y + 4, m.kind === 'finished' ? '#9a7ec8' : '#5da873', '💰', t, false);
  ctx.font = 'bold 14px Trebuchet MS, sans-serif'; ctx.textAlign = 'center';
  const label = `${m.name} · ${m.kind === 'finished' ? 'Finished goods' : 'Raw goods'} · leaves ${Math.ceil(m.stayT)}s`;
  const tw = ctx.measureText(label).width + 20;
  ctx.fillStyle = 'rgba(255,250,238,.95)'; rr(ctx, m.x - tw / 2, m.y - 84, tw, 24, 12); ctx.fill();
  ctx.fillStyle = '#6b4a2b'; ctx.fillText(label, m.x, m.y - 67);
}

function drawGhost(ctx, G) {
  const g = G.buildGhost, st = buildingStyle(g.type);
  const w = st.w * TILE, h = st.h * TILE;
  ctx.fillStyle = g.ok ? 'rgba(110,220,120,.45)' : 'rgba(235,90,90,.5)';
  rr(ctx, g.tx * TILE, g.ty * TILE, w, h, 8); ctx.fill();
  ctx.strokeStyle = g.ok ? '#3f9a4e' : '#c0392b'; ctx.lineWidth = 3;
  ctx.setLineDash([8, 6]); rr(ctx, g.tx * TILE, g.ty * TILE, w, h, 8); ctx.stroke(); ctx.setLineDash([]);
  ctx.font = '34px serif'; ctx.textAlign = 'center';
  ctx.fillText(st.icon, g.tx * TILE + w / 2, g.ty * TILE + h / 2 + 12);
  ctx.font = 'bold 14px Trebuchet MS, sans-serif'; ctx.fillStyle = '#fff';
  ctx.fillText(g.ok ? `${st.name} — click to build` : 'Cannot build here', g.tx * TILE + w / 2, g.ty * TILE - 10);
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

export function drawMinimap(ctx, G) {
  const W = ctx.canvas.width, H = ctx.canvas.height;
  const sx = W / (MW * TILE), sy = H / (MH * TILE);
  ctx.fillStyle = '#6fc3e7'; ctx.fillRect(0, 0, W, H);
  for (let y = 0; y < MH; y++) for (let x = 0; x < MW; x++) {
    const t = G.world.tiles[y * MW + x];
    if (t === T.WATER) continue;
    ctx.fillStyle = t === T.SAND ? '#f2dfae' : t === T.SOIL || t === T.SOIL_WET ? '#b07a4e'
      : t === T.ROAD || t === T.PLAZA || t === T.BRIDGE ? '#e2cf9f' : '#8fce7c';
    ctx.fillRect(x * TILE * sx, y * TILE * sy, TILE * sx + 1, TILE * sy + 1);
  }
  ctx.fillStyle = '#c65a4a';
  for (const b of G.world.buildings) { const st = buildingStyle(b.type);
    ctx.fillRect(b.x * sx, b.y * sy, st.w * TILE * sx, st.h * TILE * sy); }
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
    ctx.fillText('🚚', G.merchant.x * sx, G.merchant.y * sy - 4 - Math.abs(Math.sin(G.time * 4)) * 3); }
  // quest target marker
  if (G.questTarget) { ctx.font = '15px serif';
    ctx.fillText('❗', G.questTarget.x * sx, G.questTarget.y * sy - 6 - Math.abs(Math.sin(G.time * 4)) * 4); }
  // player dot with white ring
  ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(G.player.x * sx, G.player.y * sy, 6, 0, 6.29); ctx.fill();
  ctx.fillStyle = '#e57ba0'; ctx.beginPath(); ctx.arc(G.player.x * sx, G.player.y * sy, 4.2, 0, 6.29); ctx.fill();
}

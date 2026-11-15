'use strict';
// ============================================================
//  快打 · 虫潮工厂 —— 俯视角射击 + 自动化工厂 + 虫群
// ============================================================

const T = 32, MW = 96, MH = 96, SX = 48, SY = 48;
const GRASS = 0, SAND = 1, WATER = 2, ROCK = 3, IRON = 4, COPPER = 5, STONE = 6;
const DX = [1, 0, -1, 0], DY = [0, 1, 0, -1];
const NX = [1, -1, 0, 0, 1, 1, -1, -1], NY = [0, 0, 1, -1, 1, -1, 1, -1];
const FONT = '"PingFang SC","Microsoft YaHei",sans-serif';

const cv = document.getElementById('game');
const ctx = cv.getContext('2d');
let VW = 0, VH = 0;
function resize() { VW = cv.width = innerWidth; VH = cv.height = innerHeight; }
addEventListener('resize', resize);
resize();

const rand = (a, b) => a + (b - a) * Math.random();
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const dist = (ax, ay, bx, by) => Math.hypot(ax - bx, ay - by);
const pick = arr => arr[Math.floor(Math.random() * arr.length)];
function angDiff(a, b) {
  let d = b - a;
  while (d > Math.PI) d -= 2 * Math.PI;
  while (d < -Math.PI) d += 2 * Math.PI;
  return d;
}

// ---------------- 地图噪声 ----------------
let seed = 1;
function srand() {
  seed = (seed + 0x6D2B79F5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
function makeNoise(cell) {
  const gw = Math.ceil(MW / cell) + 2, gh = Math.ceil(MH / cell) + 2;
  const grid = new Float32Array(gw * gh);
  for (let i = 0; i < grid.length; i++) grid[i] = srand();
  const s = t => t * t * (3 - 2 * t);
  const at = (i, j) => grid[(((j % gh) + gh) % gh) * gw + (((i % gw) + gw) % gw)];
  return (x, y) => {
    const fx = x / cell, fy = y / cell, ix = Math.floor(fx), iy = Math.floor(fy);
    const u = s(fx - ix), v = s(fy - iy);
    const a = at(ix, iy), b = at(ix + 1, iy), c = at(ix, iy + 1), d = at(ix + 1, iy + 1);
    return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
  };
}

// ---------------- 数据定义 ----------------
const ITEM = {
  iron_ore: { name: '铁矿', c: '#7d93ab' },
  copper_ore: { name: '铜矿', c: '#c8743a' },
  stone: { name: '石头', c: '#b9ad8c' },
  iron: { name: '铁板', c: '#d5dde6' },
  copper: { name: '铜板', c: '#f0a060' },
  mag: { name: '弹匣', c: '#e3c84a' },
};
const BLD = {
  belt: { name: '传送带', cost: { iron: 1 }, hp: 40, solid: false, dir: true, desc: '把物品往箭头方向运，可拖动连续铺设' },
  drill: { name: '采矿机', cost: { iron: 8, stone: 5 }, hp: 160, solid: true, dir: true, desc: '放在矿上，产物从箭头方向吐出' },
  furnace: { name: '熔炉', cost: { stone: 10 }, hp: 160, solid: true, dir: true, desc: '矿石 → 板材，从箭头方向吐出' },
  assembler: { name: '弹药厂', cost: { iron: 10, copper: 6 }, hp: 160, solid: true, dir: true, desc: '铁板 + 铜板 → 弹匣（10 发）' },
  turret: { name: '机枪塔', cost: { iron: 12, copper: 8 }, hp: 260, solid: true, dir: false, desc: '吃弹匣（传送带或按 F 装弹），自动打虫' },
  wall: { name: '石墙', cost: { stone: 4 }, hp: 450, solid: true, dir: false, desc: '挡住虫子，虫子会啃它' },
  chest: { name: '箱子', cost: { iron: 3 }, hp: 120, solid: true, dir: false, desc: '收传送带上的东西，按 F 全部取出' },
};
const BLD_ORDER = Object.keys(BLD);
const WEAPONS = [
  { name: '手枪', rate: 4.5, dmg: 15, spread: 0.035, pellets: 1, speed: 950, ammo: 0, shake: 2, len: 13, life: 0.7, kb: 1, snd: 'pistol' },
  { name: '冲锋枪', rate: 12, dmg: 9, spread: 0.08, pellets: 1, speed: 1050, ammo: 1, shake: 2.5, len: 20, life: 0.7, kb: 0.6, snd: 'smg' },
  { name: '霰弹枪', rate: 1.5, dmg: 11, spread: 0.26, pellets: 8, speed: 900, ammo: 3, shake: 8, len: 22, life: 0.4, kb: 2.5, snd: 'shotgun' },
  { name: '喷火器', rate: 28, dmg: 4, spread: 0.22, pellets: 1, speed: 400, ammo: 0.4, shake: 0.6, len: 18, life: 0.5, flame: true, kb: 0, snd: 'flame' },
  { name: '狙击枪', rate: 0.8, dmg: 110, spread: 0.004, pellets: 1, speed: 2600, ammo: 5, shake: 11, len: 32, life: 0.55, kb: 4, pierce: 3, snd: 'sniper' },
];
const FOES = {
  biter: { name: '撕咬虫', hp: 32, spd: 125, r: 10, dmg: 8, rate: 1.4, score: 10, c: '#b0603c', blood: '#7a3a1c' },
  spitter: { name: '喷吐虫', hp: 26, spd: 85, r: 10, dmg: 7, rate: 0.7, range: 6 * T, score: 15, c: '#86b03c', blood: '#4f7a1c' },
  tank: { name: '巨甲虫', hp: 260, spd: 58, r: 19, dmg: 28, rate: 0.8, score: 60, c: '#7a46a0', blood: '#4a1f66' },
};
const GRENADE_COST = { iron: 2, copper: 2 };

// ---------------- 全局状态 ----------------
let G = null;
let tile, amt, bmap, flow;
const gc = document.createElement('canvas');
gc.width = MW * T; gc.height = MH * T;
const g2 = gc.getContext('2d');
const mm = document.createElement('canvas');
mm.width = MW; mm.height = MH;
const mg = mm.getContext('2d');

const inb = (x, y) => x >= 0 && y >= 0 && x < MW && y < MH;
const isOre = t => t === IRON || t === COPPER || t === STONE;
const bget = (x, y) => (inb(x, y) ? bmap[y * MW + x] : null);
function solidTile(x, y) {
  if (!inb(x, y)) return true;
  const t = tile[y * MW + x];
  if (t === WATER || t === ROCK) return true;
  const b = bmap[y * MW + x];
  return !!(b && BLD[b.type].solid);
}
const impassable = i => tile[i] === WATER || tile[i] === ROCK;

// ---------------- 地面绘制 ----------------
const MMC = ['#3f6b34', '#b9a46a', '#2b5c86', '#6a645c', '#8aa0b8', '#d0824a', '#cbbf9c'];
function drawTile(x, y) {
  const t = tile[y * MW + x], px = x * T, py = y * T;
  let h = ((x * 73856093) ^ (y * 19349663)) >>> 0 || 1;
  const r = () => { h ^= h << 13; h >>>= 0; h ^= h >>> 17; h ^= h << 5; h >>>= 0; return h / 4294967296; };
  const base = t === SAND ? '#b9a46a' : t === WATER ? '#2b5c86' : t === ROCK ? '#4a5a3a' : '#3f6b34';
  g2.fillStyle = base;
  g2.fillRect(px, py, T, T);
  if (t === GRASS || isOre(t) || t === ROCK) {
    for (let i = 0; i < 7; i++) {
      g2.fillStyle = r() < 0.5 ? '#4a7a3c' : '#355c2c';
      g2.fillRect(px + r() * T, py + r() * T, 2, 3);
    }
  } else if (t === SAND) {
    for (let i = 0; i < 8; i++) { g2.fillStyle = r() < 0.5 ? '#a8935c' : '#c8b47c'; g2.fillRect(px + r() * T, py + r() * T, 2, 2); }
  } else if (t === WATER) {
    g2.strokeStyle = 'rgba(140,190,230,0.25)';
    g2.lineWidth = 1.5;
    for (let i = 0; i < 2; i++) {
      const yy = py + 8 + r() * 16, xx = px + r() * 12;
      g2.beginPath(); g2.moveTo(xx, yy); g2.quadraticCurveTo(xx + 5, yy - 3, xx + 10, yy); g2.stroke();
    }
  }
  if (t === ROCK) {
    g2.fillStyle = '#5e5852';
    g2.beginPath();
    g2.moveTo(px + 3, py + 22); g2.lineTo(px + 6 + r() * 4, py + 6); g2.lineTo(px + 18, py + 2 + r() * 3);
    g2.lineTo(px + 29, py + 10); g2.lineTo(px + 30, py + 26); g2.lineTo(px + 14, py + 30);
    g2.closePath(); g2.fill();
    g2.fillStyle = '#7d766c';
    g2.beginPath(); g2.moveTo(px + 8, py + 9); g2.lineTo(px + 18, py + 5); g2.lineTo(px + 24, py + 12); g2.lineTo(px + 12, py + 15); g2.closePath(); g2.fill();
    g2.strokeStyle = '#3c3833'; g2.lineWidth = 1;
    g2.beginPath(); g2.moveTo(px + 14, py + 16); g2.lineTo(px + 20, py + 24); g2.stroke();
  }
  if (isOre(t)) {
    const c1 = t === IRON ? '#8fa6be' : t === COPPER ? '#d9864a' : '#d4c8a6';
    const c2 = t === IRON ? '#55677a' : t === COPPER ? '#8e4f26' : '#968a6c';
    for (let i = 0; i < 6; i++) {
      const cx = px + 4 + r() * 24, cy = py + 4 + r() * 24, rr = 2 + r() * 3.5;
      g2.fillStyle = c2; g2.beginPath(); g2.arc(cx + 1, cy + 1, rr, 0, 7); g2.fill();
      g2.fillStyle = c1; g2.beginPath(); g2.arc(cx, cy, rr, 0, 7); g2.fill();
    }
  }
  mg.fillStyle = MMC[t];
  mg.fillRect(x, y, 1, 1);
}
function decal(x, y, r, color, n = 6) {
  g2.fillStyle = color;
  for (let i = 0; i < n; i++) {
    const a = rand(0, 6.28), d = rand(0, r);
    g2.globalAlpha = rand(0.25, 0.6);
    g2.beginPath(); g2.arc(x + Math.cos(a) * d, y + Math.sin(a) * d, rand(r * 0.2, r * 0.55), 0, 7); g2.fill();
  }
  g2.globalAlpha = 1;
}

// ---------------- 地图生成 ----------------
function genMap() {
  seed = (Math.random() * 1e9) | 0;
  tile = new Uint8Array(MW * MH);
  amt = new Uint16Array(MW * MH);
  bmap = new Array(MW * MH).fill(null);
  flow = new Float32Array(MW * MH);
  const n1 = makeNoise(14), n2 = makeNoise(5);
  for (let y = 0; y < MH; y++) for (let x = 0; x < MW; x++) {
    const h = n1(x, y) * 0.72 + n2(x, y) * 0.28, i = y * MW + x;
    let t = GRASS;
    if (h < 0.3) t = WATER; else if (h < 0.35) t = SAND; else if (h > 0.72) t = ROCK;
    if (x === 0 || y === 0 || x === MW - 1 || y === MH - 1) t = ROCK;
    tile[i] = t;
    if (t === ROCK) amt[i] = 4;
  }
  for (let y = 0; y < MH; y++) for (let x = 0; x < MW; x++) {
    if (dist(x, y, SX, SY) < 7.5) { tile[y * MW + x] = GRASS; amt[y * MW + x] = 0; }
  }
  const blob = (cx, cy, type, r, base) => {
    for (let y = Math.floor(cy - r - 2); y <= cy + r + 2; y++) for (let x = Math.floor(cx - r - 2); x <= cx + r + 2; x++) {
      if (!inb(x, y) || x === 0 || y === 0 || x === MW - 1 || y === MH - 1) continue;
      const d = dist(x, y, cx, cy), i = y * MW + x;
      if (d < r * (0.75 + 0.5 * n2(x * 2.3, y * 2.3)) && (tile[i] === GRASS || tile[i] === SAND)) {
        tile[i] = type;
        amt[i] = Math.round(base * (1.2 - (d / r) * 0.6));
      }
    }
  };
  blob(SX + 7, SY - 1, IRON, 3.2, 300);
  blob(SX - 6, SY + 5, COPPER, 2.8, 300);
  blob(SX - 1, SY - 7, STONE, 2.8, 250);
  for (let k = 0; k < 18; k++) {
    let cx, cy, tries = 0;
    do { cx = 4 + srand() * (MW - 8); cy = 4 + srand() * (MH - 8); tries++; } while (dist(cx, cy, SX, SY) < 14 && tries < 50);
    blob(cx, cy, [IRON, COPPER, STONE][k % 3], 2.5 + srand() * 2.5, 600);
  }
  for (let y = 0; y < MH; y++) for (let x = 0; x < MW; x++) drawTile(x, y);
}

function addNest(tx, ty) {
  for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
    const x = tx + dx, y = ty + dy;
    if (!inb(x, y) || x === 0 || y === 0 || x === MW - 1 || y === MH - 1) continue;
    const i = y * MW + x;
    if (tile[i] === ROCK || tile[i] === WATER) { tile[i] = GRASS; amt[i] = 0; drawTile(x, y); }
  }
  G.nests.push({ x: (tx + 0.5) * T, y: (ty + 0.5) * T, r: 24, hp: 500, max: 500, spawnT: rand(2, 6), pulse: Math.random() * 6, flash: 0 });
}
function placeNests(n) {
  let made = 0, tries = 0;
  while (made < n && tries < 3000) {
    tries++;
    const x = 5 + Math.random() * (MW - 10), y = 5 + Math.random() * (MH - 10);
    if (dist(x, y, SX, SY) < 28) continue;
    const tx = Math.floor(x), ty = Math.floor(y);
    if (impassable(ty * MW + tx)) continue;
    if (G.nests.some(o => dist(o.x / T, o.y / T, x, y) < 10)) continue;
    addNest(tx, ty);
    made++;
  }
}

// ---------------- 初始化 ----------------
function init(state) {
  G = {
    t: 0, state,
    player: { x: (SX + 0.5) * T, y: (SY + 0.5) * T, r: 11, hp: 100, max: 100, ang: 0, cd: 0, w: 0, dashT: 0, dashCd: 0, dvx: 0, dvy: 0, inv: 0, hurtT: 9, flash: 0, mineT: 0, hurt: 0, walk: 0 },
    inv: { iron_ore: 0, copper_ore: 0, stone: 25, iron: 20, copper: 6, ammo: 120 },
    buildings: [], enemies: [], nests: [], bullets: [], parts: [], texts: [], grenades: [], toasts: [],
    build: false, sel: 0, dir: 0, lastPlaced: null,
    wave: 0, waveT: 150, warned: false, evo: 0, pollution: 0,
    kills: 0, nestKills: 0, score: 0, combo: 0, comboT: 0, comboBest: 0, comboPop: 0,
    shake: 0, flowT: 0, expandT: 160, banner: null, help: false, paused: false, camX: 0, camY: 0, noAmmoT: 0,
  };
  genMap();
  placeNests(7);
  computeFlow();
  updateCamera();
}

// ---------------- 流场寻路（虫群朝玩家和建筑走） ----------------
const heapI = [], heapD = [];
let hpD = 0;
function hpush(i, d) {
  heapI.push(i); heapD.push(d);
  let k = heapI.length - 1;
  while (k > 0) {
    const p = (k - 1) >> 1;
    if (heapD[p] <= d) break;
    heapI[k] = heapI[p]; heapD[k] = heapD[p]; k = p;
  }
  heapI[k] = i; heapD[k] = d;
}
function hpop() {
  const top = heapI[0];
  hpD = heapD[0];
  const li = heapI.pop(), ld = heapD.pop(), n = heapI.length;
  if (n > 0) {
    let k = 0;
    for (;;) {
      let c = 2 * k + 1;
      if (c >= n) break;
      if (c + 1 < n && heapD[c + 1] < heapD[c]) c++;
      if (heapD[c] >= ld) break;
      heapI[k] = heapI[c]; heapD[k] = heapD[c]; k = c;
    }
    heapI[k] = li; heapD[k] = ld;
  }
  return top;
}
function enterCost(i) {
  const b = bmap[i];
  return b && b.type === 'wall' ? 12 : 1;
}
function computeFlow() {
  flow.fill(1e9);
  heapI.length = 0; heapD.length = 0;
  const p = G.player;
  const pi = Math.floor(p.y / T) * MW + Math.floor(p.x / T);
  flow[pi] = 0; hpush(pi, 0);
  for (const b of G.buildings) {
    if (b.type === 'wall' || b.type === 'belt') continue;
    const i = b.y * MW + b.x;
    flow[i] = 0; hpush(i, 0);
  }
  while (heapI.length) {
    const i = hpop(), d = hpD;
    if (d > flow[i]) continue;
    const x = i % MW, y = (i / MW) | 0, c = enterCost(i);
    for (let k = 0; k < 8; k++) {
      const nx = x + NX[k], ny = y + NY[k];
      if (!inb(nx, ny)) continue;
      const ni = ny * MW + nx;
      if (impassable(ni)) continue;
      if (k >= 4 && (solidTile(x + NX[k], y) || solidTile(x, y + NY[k]))) continue;
      const nd = d + (k >= 4 ? c * 1.414 : c);
      if (nd < flow[ni]) { flow[ni] = nd; hpush(ni, nd); }
    }
  }
}

// ---------------- 碰撞 ----------------
function hitsSolid(o) {
  const x0 = Math.floor((o.x - o.r) / T), x1 = Math.floor((o.x + o.r) / T);
  const y0 = Math.floor((o.y - o.r) / T), y1 = Math.floor((o.y + o.r) / T);
  for (let ty = y0; ty <= y1; ty++) for (let tx = x0; tx <= x1; tx++) {
    if (!solidTile(tx, ty)) continue;
    const nx = clamp(o.x, tx * T, tx * T + T), ny = clamp(o.y, ty * T, ty * T + T);
    if ((o.x - nx) ** 2 + (o.y - ny) ** 2 < o.r * o.r) return true;
  }
  return false;
}
function moveCircle(o, dx, dy) {
  const stuck = hitsSolid(o);
  o.x += dx;
  if (!stuck && hitsSolid(o)) o.x -= dx;
  o.y += dy;
  if (!stuck && hitsSolid(o)) o.y -= dy;
  o.x = clamp(o.x, o.r, MW * T - o.r);
  o.y = clamp(o.y, o.r, MH * T - o.r);
}

// ---------------- 物品 / 背包 ----------------
const sumObj = o => Object.values(o).reduce((a, b) => a + b, 0);
function give(item, n = 1) {
  if (item === 'mag') G.inv.ammo += 10 * n;
  else G.inv[item] = (G.inv[item] || 0) + n;
}
const afford = cost => Object.entries(cost).every(([k, v]) => (G.inv[k] || 0) >= v);
function pay(cost) { for (const [k, v] of Object.entries(cost)) G.inv[k] -= v; }
const costText = cost => Object.entries(cost).map(([k, v]) => `${ITEM[k].name}×${v}`).join(' ');

// ---------------- 特效 ----------------
function part(x, y, vx, vy, life, c, s, o = {}) {
  if (G.parts.length > 1800) return;
  G.parts.push({ x, y, vx, vy, life, max: life, c, s, drag: o.drag ?? 0.9, grow: o.grow ?? 0, glow: !!o.glow });
}
function burst(x, y, n, c, spd, s, life, o) {
  for (let i = 0; i < n; i++) {
    const a = rand(0, 6.28), v = rand(spd * 0.3, spd);
    part(x, y, Math.cos(a) * v, Math.sin(a) * v, rand(life * 0.5, life), c, rand(s * 0.6, s), o);
  }
}
function ftext(x, y, txt, c, size = 13) {
  G.texts.push({ x: x + rand(-6, 6), y, txt, c, life: 0.9, size });
}
function toast(txt, c = '#fff') {
  if (G.toasts.length && G.toasts[G.toasts.length - 1].txt === txt) { G.toasts[G.toasts.length - 1].t = 3; return; }
  G.toasts.push({ txt, c, t: 3 });
  if (G.toasts.length > 4) G.toasts.shift();
}
function shake(n) { G.shake = Math.max(G.shake, n); }

// ---------------- 音效（WebAudio 现场合成，无音频文件） ----------------
const ACtor = globalThis.AudioContext || globalThis.webkitAudioContext;
let AC = null, master = null, noiseBuf = null, muted = false;
const lastSfx = {};
function audioInit() {
  if (AC) { if (AC.state === 'suspended') AC.resume(); return; }
  if (!ACtor) return;
  AC = new ACtor();
  master = AC.createGain();
  master.gain.value = 0.32;
  const comp = AC.createDynamicsCompressor();
  master.connect(comp);
  comp.connect(AC.destination);
  noiseBuf = AC.createBuffer(1, AC.sampleRate, AC.sampleRate);
  const d = noiseBuf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
}
function env(gn, t0, dur, v) {
  gn.gain.setValueAtTime(0.0001, t0);
  gn.gain.exponentialRampToValueAtTime(Math.max(0.0002, v), t0 + 0.004);
  gn.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
}
function tone(f, f2, dur, type, v, delay = 0) {
  const t0 = AC.currentTime + delay, o = AC.createOscillator(), gn = AC.createGain();
  o.type = type;
  o.frequency.setValueAtTime(f, t0);
  if (f2) o.frequency.exponentialRampToValueAtTime(f2, t0 + dur);
  env(gn, t0, dur, v);
  o.connect(gn); gn.connect(master);
  o.start(t0); o.stop(t0 + dur + 0.05);
}
function noise(dur, v, ftype, f, f2, delay = 0, q = 1) {
  const t0 = AC.currentTime + delay, s = AC.createBufferSource(), fl = AC.createBiquadFilter(), gn = AC.createGain();
  s.buffer = noiseBuf;
  fl.type = ftype;
  fl.frequency.setValueAtTime(f, t0);
  if (f2) fl.frequency.exponentialRampToValueAtTime(f2, t0 + dur);
  fl.Q.value = q;
  env(gn, t0, dur, v);
  s.connect(fl); fl.connect(gn); gn.connect(master);
  s.start(t0, Math.random() * 0.4); s.stop(t0 + dur + 0.05);
}
const semis = (base, list, dur, type, v, step) => list.forEach((s, i) => tone(base * 2 ** (s / 12), null, dur, type, v, i * step));
// [最小间隔秒, 合成函数(音量系数)]
const SFX = {
  pistol: [0.04, k => { noise(0.09, 0.5 * k, 'bandpass', 2500, 600, 0, 0.8); tone(320, 80, 0.08, 'square', 0.15 * k); }],
  smg: [0.04, k => { noise(0.06, 0.35 * k, 'bandpass', 3200, 900, 0, 0.9); tone(260, 90, 0.05, 'square', 0.1 * k); }],
  shotgun: [0.1, k => {
    noise(0.3, 0.8 * k, 'lowpass', 3000, 200); tone(120, 40, 0.25, 'sawtooth', 0.3 * k);
    noise(0.05, 0.25 * k, 'highpass', 3000, null, 0.32); noise(0.05, 0.25 * k, 'highpass', 2500, null, 0.45);
  }],
  sniper: [0.1, k => {
    noise(0.5, 1.0 * k, 'lowpass', 7000, 150); tone(200, 35, 0.45, 'sawtooth', 0.35 * k);
    noise(0.7, 0.18 * k, 'bandpass', 1200, 250, 0.06, 2);
    tone(900, 600, 0.04, 'square', 0.06 * k, 0.6); tone(700, 500, 0.04, 'square', 0.06 * k, 0.75);
  }],
  flame: [0.09, k => noise(0.14, 0.2 * k, 'lowpass', 900, 450)],
  turret: [0.06, k => noise(0.05, 0.22 * k, 'bandpass', 2200, 800)],
  hit: [0.03, k => tone(rand(180, 240), 90, 0.05, 'triangle', 0.15 * k)],
  kill: [0.03, k => { noise(0.12, 0.3 * k, 'lowpass', 1200, 200); tone(rand(300, 380), 70, 0.12, 'sawtooth', 0.12 * k); }],
  bigkill: [0.1, k => { noise(0.4, 0.5 * k, 'lowpass', 900, 80); tone(140, 30, 0.4, 'sawtooth', 0.3 * k); }],
  boom: [0.05, k => { noise(0.9, 1.0 * k, 'lowpass', 2500, 60); tone(90, 25, 0.7, 'sine', 0.6 * k); }],
  throw: [0.1, k => tone(500, 900, 0.12, 'sine', 0.12 * k)],
  dash: [0.1, k => noise(0.18, 0.3 * k, 'bandpass', 600, 3000, 0, 1.5)],
  hurt: [0.12, k => { tone(220, 110, 0.18, 'square', 0.2 * k); noise(0.1, 0.2 * k, 'lowpass', 800); }],
  mine: [0.13, k => { tone(rand(700, 900), 400, 0.05, 'triangle', 0.12 * k); noise(0.04, 0.15 * k, 'highpass', 2500); }],
  pop: [0.05, k => tone(600, 1200, 0.07, 'sine', 0.18 * k)],
  place: [0.05, k => { tone(200, 120, 0.08, 'square', 0.15 * k); noise(0.06, 0.2 * k, 'lowpass', 1500); }],
  remove: [0.05, k => tone(500, 250, 0.1, 'triangle', 0.15 * k)],
  clang: [0.08, k => { tone(rand(500, 700), 300, 0.08, 'square', 0.07 * k); noise(0.05, 0.12 * k, 'bandpass', 1500); }],
  crash: [0.1, k => { noise(0.6, 0.7 * k, 'lowpass', 2000, 100); tone(110, 40, 0.4, 'sawtooth', 0.25 * k); }],
  spit: [0.06, k => noise(0.12, 0.2 * k, 'bandpass', 800, 2000, 0, 3)],
  nesthit: [0.06, k => tone(rand(90, 120), 60, 0.1, 'sawtooth', 0.15 * k)],
  nestdie: [0.2, k => { noise(1.2, 1 * k, 'lowpass', 1500, 50); tone(160, 30, 1.0, 'sawtooth', 0.4 * k); tone(80, 20, 1.2, 'sine', 0.5 * k); }],
  siren: [1, k => { for (let i = 0; i < 3; i++) { tone(440, 880, 0.35, 'sawtooth', 0.1 * k, i * 0.7); tone(880, 440, 0.35, 'sawtooth', 0.1 * k, i * 0.7 + 0.35); } }],
  warn: [1, k => { tone(660, null, 0.12, 'square', 0.1 * k); tone(660, null, 0.12, 'square', 0.1 * k, 0.2); }],
  empty: [0.2, k => tone(1400, 1200, 0.03, 'square', 0.08 * k)],
  switch: [0.05, k => { noise(0.04, 0.2 * k, 'highpass', 2000); noise(0.04, 0.2 * k, 'highpass', 3000, null, 0.08); }],
  combo: [0.1, k => semis(440, [0, 4, 7, 12], 0.12, 'square', 0.08 * k, 0.06)],
  win: [1, k => semis(392, [0, 4, 7, 12, 16], 0.3, 'triangle', 0.2 * k, 0.14)],
  lose: [1, k => semis(330, [0, -3, -7, -12], 0.4, 'sawtooth', 0.15 * k, 0.25)],
};
function sfx(name, k = 1) {
  if (!AC || muted || k <= 0.02) return;
  const [gap, fn] = SFX[name], now = AC.currentTime;
  if (now - (lastSfx[name] ?? -9) < gap) return;
  lastSfx[name] = now;
  fn(k);
}
function sfxAt(name, x, y, k = 1) {
  const d = dist(x, y, G.player.x, G.player.y);
  sfx(name, k * clamp(1.15 - d / 900, 0, 1));
}

// ---------------- 建筑 ----------------
function canPlace(type, tx, ty) {
  if (!inb(tx, ty)) return '超出地图';
  const i = ty * MW + tx;
  if (impassable(i)) return '这里不能建';
  if (bmap[i]) return '已有建筑';
  if (type === 'drill' && (!isOre(tile[i]) || amt[i] <= 0)) return '采矿机要放在矿上';
  if (!afford(BLD[type].cost)) return '材料不够：' + costText(BLD[type].cost);
  const p = G.player;
  if (dist(p.x, p.y, (tx + 0.5) * T, (ty + 0.5) * T) > 10 * T) return '太远了';
  if (BLD[type].solid) {
    const nx = clamp(p.x, tx * T, tx * T + T), ny = clamp(p.y, ty * T, ty * T + T);
    if ((p.x - nx) ** 2 + (p.y - ny) ** 2 < p.r * p.r) return '挡到自己了';
  }
  if (G.nests.some(n => dist(n.x, n.y, (tx + 0.5) * T, (ty + 0.5) * T) < 2 * T)) return '离虫巢太近';
  return null;
}
function placeBuilding(type, tx, ty, dir) {
  pay(BLD[type].cost);
  const b = { type, x: tx, y: ty, dir, hp: BLD[type].hp, max: BLD[type].hp, inp: {}, out: [], t: 0, pcd: 0, item: null, p: 0, rounds: 0, ang: -Math.PI / 2, cd: 0, scan: 0, tgt: null, flash: 0, active: false };
  bmap[ty * MW + tx] = b;
  G.buildings.push(b);
  burst((tx + 0.5) * T, (ty + 0.5) * T, 8, '#cfc6a8', 80, 3, 0.4);
  sfx('place');
  G.flowT = 0;
  return b;
}
function removeBuilding(b, refund) {
  bmap[b.y * MW + b.x] = null;
  const i = G.buildings.indexOf(b);
  if (i >= 0) G.buildings.splice(i, 1);
  const cx = (b.x + 0.5) * T, cy = (b.y + 0.5) * T;
  if (refund) {
    for (const [k, v] of Object.entries(BLD[b.type].cost)) give(k, v);
    for (const [k, v] of Object.entries(b.inp)) give(k, v);
    for (const it of b.out) give(it);
    if (b.item) give(b.item);
    if (b.rounds) G.inv.ammo += b.rounds;
    burst(cx, cy, 6, '#cfc6a8', 60, 3, 0.3);
    sfx('remove');
  } else {
    sfxAt('crash', cx, cy);
    burst(cx, cy, 26, '#ff9a3c', 220, 4, 0.6, { glow: true });
    burst(cx, cy, 14, '#555', 90, 7, 1.0, { grow: 6, drag: 0.94 });
    decal(cx, cy, 18, '#1d1a16', 7);
    shake(6);
    toast(`${BLD[b.type].name} 被摧毁了！`, '#ff7a6a');
  }
  G.flowT = 0;
}
function damageBuilding(b, n) {
  b.hp -= n;
  b.flash = 0.1;
  sfxAt('clang', (b.x + 0.5) * T, (b.y + 0.5) * T, 0.8);
  if (b.hp <= 0 && bmap[b.y * MW + b.x] === b) removeBuilding(b, false);
}
function front(b) { return bget(b.x + DX[b.dir], b.y + DY[b.dir]); }
function accept(t, item, from) {
  switch (t.type) {
    case 'belt':
      if (t.item) return false;
      if (from && from.type === 'belt' && from.x === t.x + DX[t.dir] && from.y === t.y + DY[t.dir]) return false;
      t.item = item; t.p = 0; return true;
    case 'furnace':
      if ((item === 'iron_ore' || item === 'copper_ore') && sumObj(t.inp) < 20) { t.inp[item] = (t.inp[item] || 0) + 1; return true; }
      return false;
    case 'assembler':
      if ((item === 'iron' || item === 'copper') && (t.inp[item] || 0) < 20) { t.inp[item] = (t.inp[item] || 0) + 1; return true; }
      return false;
    case 'turret':
      if (item === 'mag' && t.rounds <= 190) { t.rounds += 10; return true; }
      return false;
    case 'chest':
      if (sumObj(t.inp) < 500) { t.inp[item] = (t.inp[item] || 0) + 1; return true; }
      return false;
  }
  return false;
}
function pushOut(b, dt) {
  b.pcd -= dt;
  if (!b.out.length || b.pcd > 0) return;
  const t = front(b);
  if (t && accept(t, b.out[0], b)) { b.out.shift(); b.pcd = 0.2; }
}
function oreItem(t) { return t === IRON ? 'iron_ore' : t === COPPER ? 'copper_ore' : 'stone'; }

function updateBuildings(dt) {
  for (const b of G.buildings) {
    b.flash -= dt;
    switch (b.type) {
      case 'belt':
        if (b.item) {
          b.p = Math.min(1, b.p + dt * 2.4);
          if (b.p >= 1) { const t = front(b); if (t && accept(t, b.item, b)) b.item = null; }
        }
        break;
      case 'drill': {
        const i = b.y * MW + b.x;
        b.active = b.out.length < 4 && amt[i] > 0;
        if (b.active) {
          b.t += dt;
          if (b.t >= 1.8) {
            b.t = 0;
            b.out.push(oreItem(tile[i]));
            amt[i]--;
            G.pollution += 1;
            if (amt[i] <= 0) { tile[i] = GRASS; drawTile(b.x, b.y); toast('一台采矿机把矿挖空了', '#ccc'); }
          }
        }
        pushOut(b, dt);
        break;
      }
      case 'furnace': {
        const k = (b.inp.iron_ore || 0) > 0 ? 'iron_ore' : (b.inp.copper_ore || 0) > 0 ? 'copper_ore' : null;
        b.active = !!k && b.out.length < 10;
        if (b.active) {
          b.t += dt;
          if (b.t >= 1.4) { b.t = 0; b.inp[k]--; b.out.push(k === 'iron_ore' ? 'iron' : 'copper'); G.pollution += 0.6; }
          if (Math.random() < dt * 6) part((b.x + 0.5) * T + rand(-4, 4), b.y * T + 6, rand(-8, 8), rand(-30, -15), 1.2, '#666', 4, { grow: 6, drag: 0.98 });
        }
        pushOut(b, dt);
        break;
      }
      case 'assembler':
        b.active = (b.inp.iron || 0) > 0 && (b.inp.copper || 0) > 0 && b.out.length < 6;
        if (b.active) {
          b.t += dt;
          if (b.t >= 2) { b.t = 0; b.inp.iron--; b.inp.copper--; b.out.push('mag'); G.pollution += 0.4; }
        }
        pushOut(b, dt);
        break;
      case 'turret':
        updateTurret(b, dt);
        break;
    }
  }
}
function updateTurret(b, dt) {
  const cx = (b.x + 0.5) * T, cy = (b.y + 0.5) * T, R = 8 * T;
  b.cd -= dt; b.scan -= dt;
  if (b.tgt && (b.tgt.dead || b.tgt.hp <= 0 || dist(cx, cy, b.tgt.x, b.tgt.y) > R)) b.tgt = null;
  if (b.scan <= 0) {
    b.scan = 0.25;
    let best = null, bd = R;
    for (const e of G.enemies) { const d = dist(cx, cy, e.x, e.y); if (d < bd) { bd = d; best = e; } }
    if (!best) for (const n of G.nests) { const d = dist(cx, cy, n.x, n.y); if (d < bd) { bd = d; best = n; } }
    b.tgt = best;
  }
  if (!b.tgt) return;
  const a = Math.atan2(b.tgt.y - cy, b.tgt.x - cx), d = angDiff(b.ang, a);
  b.ang += clamp(d, -9 * dt, 9 * dt);
  if (b.rounds > 0 && b.cd <= 0 && Math.abs(d) < 0.25) {
    b.cd = 1 / 7;
    b.rounds--;
    const aa = b.ang + rand(-0.05, 0.05);
    G.bullets.push({ x: cx + Math.cos(b.ang) * 16, y: cy + Math.sin(b.ang) * 16, vx: Math.cos(aa) * 1100, vy: Math.sin(aa) * 1100, life: 0.4, dmg: 7, from: 't', r: 3, kb: 0.5 });
    b.flash2 = 0.05;
    sfxAt('turret', cx, cy, 0.7);
  }
  b.flash2 = (b.flash2 || 0) - dt;
}

// ---------------- 玩家 ----------------
function mouseWorld() { return { x: mx + G.camX, y: my + G.camY }; }
function hoverTile() { const w = mouseWorld(); return { tx: Math.floor(w.x / T), ty: Math.floor(w.y / T) }; }

function updatePlayer(dt) {
  const p = G.player;
  let ax = (keys.KeyD || keys.ArrowRight ? 1 : 0) - (keys.KeyA || keys.ArrowLeft ? 1 : 0);
  let ay = (keys.KeyS || keys.ArrowDown ? 1 : 0) - (keys.KeyW || keys.ArrowUp ? 1 : 0);
  const l = Math.hypot(ax, ay);
  let sp = 185;
  if (p.dashT > 0) {
    p.dashT -= dt; sp = 560; ax = p.dvx; ay = p.dvy;
    part(p.x, p.y, 0, 0, 0.25, 'rgba(120,180,255,0.6)', 9, { drag: 1 });
  } else if (l > 0) { ax /= l; ay /= l; }
  moveCircle(p, ax * sp * dt, ay * sp * dt);
  if (l > 0 || p.dashT > 0) p.walk += dt * 12;
  const w = mouseWorld();
  p.ang = Math.atan2(w.y - p.y, w.x - p.x);
  p.dashCd -= dt; p.inv -= dt; p.cd -= dt; p.hurtT += dt; p.flash -= dt; p.hurt -= dt;
  if (p.hurtT > 4) p.hp = Math.min(p.max, p.hp + 4 * dt);
  G.noAmmoT -= dt;
  if (mdown && !G.build && p.cd <= 0) fire();
  if (keys.KeyE) mine(dt); else p.mineT = 0;
}
function dash() {
  const p = G.player;
  if (p.dashCd > 0) return;
  let ax = (keys.KeyD ? 1 : 0) - (keys.KeyA ? 1 : 0), ay = (keys.KeyS ? 1 : 0) - (keys.KeyW ? 1 : 0);
  if (!ax && !ay) { ax = Math.cos(p.ang); ay = Math.sin(p.ang); }
  const l = Math.hypot(ax, ay);
  p.dvx = ax / l; p.dvy = ay / l; p.dashT = 0.16; p.dashCd = 0.9; p.inv = 0.25;
  sfx('dash');
}
function fire() {
  const p = G.player, w = WEAPONS[p.w];
  if (w.ammo > 0 && G.inv.ammo < w.ammo) {
    if (G.noAmmoT <= 0) { toast('没子弹了！按 1 切手枪，或者去造弹药', '#ffcc66'); G.noAmmoT = 2; }
    sfx('empty');
    p.cd = 0.25;
    return;
  }
  G.inv.ammo -= w.ammo;
  p.cd = 1 / w.rate;
  const ox = p.x + Math.cos(p.ang) * (w.len + 8), oy = p.y + Math.sin(p.ang) * (w.len + 8);
  for (let k = 0; k < w.pellets; k++) {
    const a = p.ang + rand(-w.spread, w.spread), s = w.speed * rand(0.88, 1.1);
    G.bullets.push({ x: ox, y: oy, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life: w.life * rand(0.85, 1.1), max: w.life, dmg: w.dmg, from: 'p', r: w.flame ? 7 : 3, flame: !!w.flame, hit: w.flame || w.pierce ? new Set() : null, kb: w.kb, pierce: w.pierce || 0, sniper: !!w.pierce });
  }
  if (!w.flame) {
    p.flash = 0.05;
    const sa = p.ang + Math.PI / 2;
    part(p.x + Math.cos(p.ang) * 8, p.y + Math.sin(p.ang) * 8, Math.cos(sa) * rand(60, 120), Math.sin(sa) * rand(60, 120), 0.5, '#d9b94a', 2, { drag: 0.85 });
  }
  shake(w.shake);
  sfx(w.snd);
}
function throwGrenade() {
  if (!afford(GRENADE_COST)) { toast('手雷需要 ' + costText(GRENADE_COST), '#ffcc66'); return; }
  pay(GRENADE_COST);
  sfx('throw');
  const p = G.player, w = mouseWorld();
  const d = Math.min(dist(p.x, p.y, w.x, w.y), 7 * T);
  G.grenades.push({ sx: p.x, sy: p.y, ex: p.x + Math.cos(p.ang) * d, ey: p.y + Math.sin(p.ang) * d, t: 0, max: 0.35 + d / 900 });
}
function explode(x, y, R, dmg) {
  burst(x, y, 40, '#ffb347', 320, 5, 0.5, { glow: true });
  burst(x, y, 20, '#fff2a0', 160, 4, 0.3, { glow: true });
  burst(x, y, 18, '#444', 120, 9, 1.2, { grow: 10, drag: 0.93 });
  decal(x, y, R * 0.5, '#1d1a16', 9);
  shake(12);
  sfxAt('boom', x, y);
  for (const e of G.enemies) {
    const d = dist(x, y, e.x, e.y);
    if (d < R + e.r) {
      damageEnemy(e, dmg * (1 - (d / (R + e.r)) * 0.6));
      const a = Math.atan2(e.y - y, e.x - x);
      moveCircle(e, Math.cos(a) * 18, Math.sin(a) * 18);
    }
  }
  for (const n of [...G.nests]) if (dist(x, y, n.x, n.y) < R + n.r) damageNest(n, dmg * 0.8);
}
function mine(dt) {
  const p = G.player, { tx, ty } = hoverTile();
  if (!inb(tx, ty)) return;
  const i = ty * MW + tx, t = tile[i];
  if (!(isOre(t) || t === ROCK) || bmap[i] || amt[i] <= 0) { p.mineT = 0; return; }
  if (dist(p.x, p.y, (tx + 0.5) * T, (ty + 0.5) * T) > 3.2 * T) { p.mineT = 0; return; }
  if (tx === 0 || ty === 0 || tx === MW - 1 || ty === MH - 1) return;
  const need = t === ROCK ? 0.9 : 0.45;
  p.mineT += dt;
  p.mineTx = tx; p.mineTy = ty; p.mineNeed = need;
  sfx('mine', 0.8);
  if (Math.random() < dt * 20) {
    const c = t === IRON ? '#8fa6be' : t === COPPER ? '#d9864a' : '#b9ad8c';
    burst((tx + 0.5) * T, (ty + 0.5) * T, 2, c, 90, 2.5, 0.35);
  }
  if (p.mineT >= need) {
    p.mineT = 0;
    const item = oreItem(t), n = t === ROCK ? 2 : 1;
    give(item, n);
    sfx('pop', 0.7);
    ftext((tx + 0.5) * T, ty * T, `+${n} ${ITEM[item].name}`, ITEM[item].c);
    amt[i]--;
    if (amt[i] <= 0) { tile[i] = GRASS; drawTile(tx, ty); G.flowT = 0; }
  }
}
function interact() {
  const p = G.player, { tx, ty } = hoverTile(), b = bget(tx, ty);
  if (!b || dist(p.x, p.y, (tx + 0.5) * T, (ty + 0.5) * T) > 3.5 * T) { toast('靠近建筑、鼠标指着它再按 F', '#ccc'); return; }
  const got = {}, put = {};
  const take = (it, n = 1) => { give(it, n); got[it] = (got[it] || 0) + n; };
  for (const it of b.out) take(it);
  b.out = [];
  if (b.type === 'belt' && b.item) { take(b.item); b.item = null; }
  if (b.type === 'chest') { for (const [k, v] of Object.entries(b.inp)) if (v > 0) take(k, v); b.inp = {}; }
  const feed = (k, cap, total) => {
    while ((G.inv[k] || 0) > 0 && (total ? sumObj(b.inp) : (b.inp[k] || 0)) < cap) {
      G.inv[k]--; b.inp[k] = (b.inp[k] || 0) + 1; put[k] = (put[k] || 0) + 1;
    }
  };
  if (b.type === 'furnace') { feed('iron_ore', 20, true); feed('copper_ore', 20, true); }
  if (b.type === 'assembler') { feed('iron', 20, false); feed('copper', 20, false); }
  if (b.type === 'turret') {
    const n = Math.min(Math.floor(G.inv.ammo), 200 - b.rounds);
    if (n > 0) { b.rounds += n; G.inv.ammo -= n; put.ammo = n; }
  }
  const fmt = o => Object.entries(o).map(([k, v]) => (k === 'mag' ? `弹药+${v * 10}` : k === 'ammo' ? `弹药×${v}` : `${ITEM[k].name}×${v}`)).join(' ');
  const msg = [];
  if (Object.keys(got).length) msg.push('取出 ' + fmt(got));
  if (Object.keys(put).length) msg.push('放入 ' + fmt(put));
  toast(msg.length ? msg.join('，') : `${BLD[b.type].name}：没有可以取放的东西`, msg.length ? '#bff0a0' : '#ccc');
  if (msg.length) sfx('pop');
}
function hurtPlayer(n) {
  const p = G.player;
  if (p.inv > 0 || G.state !== 'play') return;
  p.hp -= n; p.hurtT = 0; p.hurt = 0.3;
  shake(5);
  sfx('hurt');
  burst(p.x, p.y, 6, '#c02020', 120, 3, 0.4);
  if (p.hp <= 0) {
    p.hp = 0;
    G.state = 'dead';
    sfx('lose');
    burst(p.x, p.y, 40, '#c02020', 260, 4, 0.8);
    decal(p.x, p.y, 20, '#6a0f0f', 10);
  }
}

// ---------------- 虫子 ----------------
function pickFoe() {
  const e = G.evo, r = Math.random();
  if (e > 0.2 && r < 0.06 + e * 0.16) return 'tank';
  if (r < 0.3 + e * 0.2) return 'spitter';
  return 'biter';
}
function spawnEnemy(type, x, y, state, nest) {
  const f = FOES[type], hm = 1 + G.evo * 2.5;
  G.enemies.push({ type, x, y, r: f.r, hp: f.hp * hm, max: f.hp * hm, spd: f.spd * (1 + G.evo * 0.25) * rand(0.9, 1.1), state, nest, cd: rand(0, 1), flash: 0, burn: 0, leg: Math.random() * 6, ang: rand(0, 6.28), wx: x, wy: y, wt: 0, scan: 0, bt: null, dead: false });
  if (nest) nest.def = (nest.def || 0) + (state === 'idle' ? 1 : 0);
}
function aggro(e) {
  if (e.state === 'attack') return;
  e.state = 'attack';
  if (e.nest) e.nest.def = Math.max(0, (e.nest.def || 0) - 1);
}
function damageEnemy(e, n, silent) {
  if (e.dead) return;
  e.hp -= n;
  e.flash = 0.07;
  if (!silent) {
    burst(e.x, e.y, 3, FOES[e.type].blood, 110, 3, 0.35);
    ftext(e.x, e.y - e.r - 4, Math.round(n).toString(), n >= 60 ? '#ff6a4a' : '#ffe08a', n >= 60 ? 18 : 12);
    sfxAt('hit', e.x, e.y, 0.8);
  }
  if (e.state === 'idle') {
    aggro(e);
    for (const o of G.enemies) if (o.nest === e.nest && o.state === 'idle') aggro(o);
  }
  if (e.hp <= 0) killEnemy(e);
}
function killEnemy(e) {
  e.dead = true;
  const f = FOES[e.type];
  if (e.state === 'idle' && e.nest) e.nest.def = Math.max(0, (e.nest.def || 0) - 1);
  burst(e.x, e.y, 16 + e.r, f.blood, 200, 4, 0.6);
  burst(e.x, e.y, 6, f.c, 150, 3.5, 0.7);
  decal(e.x, e.y, e.r * 1.3, f.blood, 6);
  G.kills++;
  G.combo++;
  G.comboT = 2.5;
  G.comboPop = 0.25;
  G.comboBest = Math.max(G.comboBest, G.combo);
  const sc = f.score * (1 + Math.floor(G.combo / 5) * 0.5);
  G.score += Math.round(sc);
  ftext(e.x, e.y - 12, '+' + Math.round(sc), '#fff', 14);
  if (e.type === 'tank') shake(7);
  sfxAt(e.type === 'tank' ? 'bigkill' : 'kill', e.x, e.y);
  if (G.combo % 5 === 0) sfx('combo');
}
function damageNest(n, d) {
  if (n.hp <= 0) return;
  n.hp -= d;
  n.flash = 0.08;
  sfxAt('nesthit', n.x, n.y);
  for (const e of G.enemies) if (e.nest === n) aggro(e);
  if (n.hp <= 0) {
    burst(n.x, n.y, 60, '#7a2a6a', 300, 6, 1.0);
    burst(n.x, n.y, 30, '#ffb347', 260, 5, 0.6, { glow: true });
    decal(n.x, n.y, 40, '#3a1030', 14);
    shake(16);
    sfx('nestdie');
    G.nests.splice(G.nests.indexOf(n), 1);
    G.nestKills++;
    G.score += 300;
    G.evo = Math.min(1, G.evo + 0.02);
    G.banner = { txt: '虫巢摧毁！', sub: G.nests.length ? `还剩 ${G.nests.length} 个虫巢` : '全部虫巢已清除', t: 2.5 };
    if (!G.nests.length) { G.state = 'win'; sfx('win', 1); }
  }
}
function updateEnemies(dt) {
  const p = G.player, dm = 1 + G.evo * 1.5;
  for (const e of G.enemies) {
    if (e.dead) continue;
    const f = FOES[e.type];
    e.cd -= dt; e.flash -= dt; e.bite = (e.bite || 0) - dt;
    if (e.burn > 0) {
      e.burn -= dt;
      damageEnemy(e, 9 * dt, true);
      if (Math.random() < dt * 15) part(e.x + rand(-5, 5), e.y + rand(-5, 5), rand(-10, 10), rand(-40, -20), 0.4, '#ff8a2a', 4, { glow: true, grow: -6 });
      if (e.dead) continue;
    }
    const dp = dist(e.x, e.y, p.x, p.y);
    if (e.state === 'idle') {
      if (dp < 8 * T && G.state === 'play') { aggro(e); }
      else {
        e.wt -= dt;
        if (e.wt <= 0 && e.nest) { e.wt = rand(1.5, 4); e.wx = e.nest.x + rand(-3, 3) * T; e.wy = e.nest.y + rand(-3, 3) * T; }
        const d = dist(e.x, e.y, e.wx, e.wy);
        if (d > 6) {
          e.ang = Math.atan2(e.wy - e.y, e.wx - e.x);
          moveCircle(e, Math.cos(e.ang) * e.spd * 0.35 * dt, Math.sin(e.ang) * e.spd * 0.35 * dt);
          e.leg += dt * 8;
        }
        continue;
      }
    }
    if (e.type === 'spitter') {
      e.scan -= dt;
      if (e.scan <= 0) {
        e.scan = 0.5; e.bt = null;
        let bd = f.range;
        for (const b of G.buildings) {
          const d = dist(e.x, e.y, (b.x + 0.5) * T, (b.y + 0.5) * T);
          if (d < bd) { bd = d; e.bt = b; }
        }
      }
      if (e.bt && bmap[e.bt.y * MW + e.bt.x] !== e.bt) e.bt = null;
      let tgt = null;
      if (dp < f.range && G.state === 'play') tgt = p;
      else if (e.bt) tgt = { x: (e.bt.x + 0.5) * T, y: (e.bt.y + 0.5) * T };
      if (tgt) {
        e.ang = Math.atan2(tgt.y - e.y, tgt.x - e.x);
        if (e.cd <= 0) {
          e.cd = 1 / f.rate;
          const s = 330;
          sfxAt('spit', e.x, e.y, 0.7);
          G.bullets.push({ x: e.x + Math.cos(e.ang) * 10, y: e.y + Math.sin(e.ang) * 10, vx: Math.cos(e.ang) * s, vy: Math.sin(e.ang) * s, life: (f.range + 40) / s, dmg: f.dmg * dm, from: 'e', r: 5 });
        }
        if (dp < f.range * 0.5) moveCircle(e, -Math.cos(e.ang) * e.spd * 0.6 * dt, -Math.sin(e.ang) * e.spd * 0.6 * dt);
        continue;
      }
    }
    if (dp < e.r + p.r + 4 && G.state === 'play') {
      e.ang = Math.atan2(p.y - e.y, p.x - e.x);
      if (e.cd <= 0) { e.cd = 1 / f.rate; hurtPlayer(f.dmg * dm); e.bite = 0.15; }
      continue;
    }
    let tx = p.x, ty = p.y, tb = null;
    if (dp > 4 * T || G.state !== 'play') {
      const cx = Math.floor(e.x / T), cy = Math.floor(e.y / T);
      let best = inb(cx, cy) ? flow[cy * MW + cx] : 1e9, bi = -1;
      for (let k = 0; k < 8; k++) {
        const nx = cx + NX[k], ny = cy + NY[k];
        if (!inb(nx, ny)) continue;
        if (k >= 4 && (solidTile(cx + NX[k], cy) || solidTile(cx, cy + NY[k]))) continue;
        const v = flow[ny * MW + nx];
        if (v < best) { best = v; bi = ny * MW + nx; }
      }
      if (bi >= 0) {
        const b = bmap[bi];
        if (b && BLD[b.type].solid) tb = b;
        tx = ((bi % MW) + 0.5) * T; ty = (Math.floor(bi / MW) + 0.5) * T;
      }
    }
    if (tb && dist(e.x, e.y, tx, ty) < T * 0.75 + e.r) {
      e.ang = Math.atan2(ty - e.y, tx - e.x);
      if (e.cd <= 0) { e.cd = 1 / f.rate; damageBuilding(tb, f.dmg * dm); e.bite = 0.15; burst(tx, ty, 3, '#bbb', 60, 2, 0.3); }
      continue;
    }
    const a = Math.atan2(ty - e.y, tx - e.x);
    e.ang += angDiff(e.ang, a) * Math.min(1, dt * 10);
    moveCircle(e, Math.cos(a) * e.spd * dt, Math.sin(a) * e.spd * dt);
    e.leg += dt * e.spd * 0.08;
  }
  // 互相推开
  const es = G.enemies;
  for (let i = 0; i < es.length; i++) {
    const a = es[i];
    if (a.dead) continue;
    for (let j = i + 1; j < es.length; j++) {
      const b = es[j];
      if (b.dead) continue;
      const dx = b.x - a.x, dy = b.y - a.y, rr = a.r + b.r;
      if (Math.abs(dx) > rr || Math.abs(dy) > rr) continue;
      const d = Math.hypot(dx, dy) || 0.01;
      if (d < rr) {
        const push = (rr - d) * 0.5, ux = dx / d, uy = dy / d;
        const wa = b.r / rr, wb = a.r / rr;
        moveCircle(a, -ux * push * wa, -uy * push * wa);
        moveCircle(b, ux * push * wb, uy * push * wb);
      }
    }
  }
  G.enemies = G.enemies.filter(e => !e.dead);
}
function updateNests(dt) {
  for (const n of G.nests) {
    n.pulse += dt; n.flash -= dt; n.spawnT -= dt;
    if (n.spawnT <= 0) {
      n.spawnT = rand(6, 10);
      if ((n.def || 0) < 3 + G.evo * 5 && G.enemies.length < 220) spawnEnemy(pickFoe(), n.x + rand(-20, 20), n.y + rand(-20, 20), 'idle', n);
    }
  }
  G.expandT -= dt;
  if (G.expandT <= 0) { G.expandT = rand(120, 180); tryExpand(); }
}
function tryExpand() {
  if (G.nests.length >= 14 || !G.nests.length) return;
  const src = pick(G.nests);
  for (let k = 0; k < 40; k++) {
    const a = rand(0, 6.28), d = rand(6, 11);
    const tx = Math.floor(src.x / T + Math.cos(a) * d), ty = Math.floor(src.y / T + Math.sin(a) * d);
    if (!inb(tx, ty) || tx < 2 || ty < 2 || tx > MW - 3 || ty > MH - 3) continue;
    const i = ty * MW + tx;
    if (impassable(i) || bmap[i]) continue;
    if (dist((tx + 0.5) * T, (ty + 0.5) * T, G.player.x, G.player.y) < 16 * T) continue;
    if (G.buildings.some(b => Math.abs(b.x - tx) + Math.abs(b.y - ty) < 14)) continue;
    if (G.nests.some(n => dist(n.x, n.y, (tx + 0.5) * T, (ty + 0.5) * T) < 5 * T)) continue;
    addNest(tx, ty);
    toast('虫群扩张了：地图上出现新的虫巢', '#ff7a6a');
    return;
  }
}
function launchWave() {
  G.wave++;
  let cx = G.player.x, cy = G.player.y;
  if (G.buildings.length) {
    cx = 0; cy = 0;
    for (const b of G.buildings) { cx += (b.x + 0.5) * T; cy += (b.y + 0.5) * T; }
    cx /= G.buildings.length; cy /= G.buildings.length;
  }
  const ns = [...G.nests].sort((a, b) => dist(a.x, a.y, cx, cy) - dist(b.x, b.y, cx, cy)).slice(0, 3);
  if (!ns.length) return;
  const count = Math.max(0, Math.min(70, Math.floor(3 + G.wave * 2.2 + G.pollution / 120), 300 - G.enemies.length));
  for (let k = 0; k < count; k++) {
    const n = ns[k % ns.length];
    spawnEnemy(pickFoe(), n.x + rand(-30, 30), n.y + rand(-30, 30), 'attack', n);
  }
  sfx('siren');
  G.banner = { txt: `第 ${G.wave} 波虫潮来袭`, sub: `${count} 只虫子正朝你的工厂爬过来`, t: 3, red: true };
  shake(6);
}

// ---------------- 子弹 / 手雷 / 粒子 ----------------
function updateBullets(dt) {
  const p = G.player;
  for (const b of G.bullets) {
    if (b.flame) { b.vx *= Math.pow(0.08, dt); b.vy *= Math.pow(0.08, dt); }
    b.x += b.vx * dt; b.y += b.vy * dt; b.life -= dt;
    const tx = Math.floor(b.x / T), ty = Math.floor(b.y / T);
    if (!inb(tx, ty) || tile[ty * MW + tx] === ROCK) {
      if (!b.flame) burst(b.x, b.y, 3, '#ddd', 80, 2, 0.2);
      b.life = 0; continue;
    }
    if (b.from === 'e') {
      if (dist(b.x, b.y, p.x, p.y) < p.r + b.r && G.state === 'play') { hurtPlayer(b.dmg); b.life = 0; burst(b.x, b.y, 6, '#9ad04a', 90, 3, 0.4); continue; }
      const bd = bmap[ty * MW + tx];
      if (bd) { damageBuilding(bd, b.dmg); b.life = 0; burst(b.x, b.y, 6, '#9ad04a', 90, 3, 0.4); }
      continue;
    }
    for (const e of G.enemies) {
      if (e.dead) continue;
      if (Math.abs(e.x - b.x) > e.r + b.r || Math.abs(e.y - b.y) > e.r + b.r) continue;
      if (dist(e.x, e.y, b.x, b.y) >= e.r + b.r) continue;
      if (b.flame) {
        if (b.hit.has(e)) continue;
        b.hit.add(e); e.burn = 2.2; damageEnemy(e, b.dmg, true);
      } else {
        if (b.hit && b.hit.has(e)) continue;
        const s = Math.hypot(b.vx, b.vy);
        moveCircle(e, (b.vx / s) * b.kb * 3 * (12 / e.r), (b.vy / s) * b.kb * 3 * (12 / e.r));
        damageEnemy(e, b.dmg);
        if (b.pierce > 0) { b.pierce--; b.hit.add(e); burst(e.x, e.y, 8, FOES[e.type].blood, 260, 3, 0.4); continue; }
        b.life = 0;
        break;
      }
    }
    if (b.life <= 0) continue;
    for (const n of G.nests) {
      if (dist(n.x, n.y, b.x, b.y) < n.r + b.r) {
        if (b.flame) { if (!b.hit.has(n)) { b.hit.add(n); damageNest(n, b.dmg * 2); } }
        else { damageNest(n, b.dmg); burst(b.x, b.y, 4, '#7a2a6a', 90, 3, 0.3); b.life = 0; }
        break;
      }
    }
  }
  G.bullets = G.bullets.filter(b => b.life > 0);
  for (const gr of G.grenades) {
    gr.t += dt;
    if (gr.t >= gr.max) { gr.done = true; explode(gr.ex, gr.ey, 80, 110); }
  }
  G.grenades = G.grenades.filter(gr => !gr.done);
}
function updateParts(dt) {
  for (const q of G.parts) {
    q.x += q.vx * dt; q.y += q.vy * dt;
    const k = Math.pow(q.drag, dt * 60);
    q.vx *= k; q.vy *= k;
    q.s = Math.max(0.1, q.s + q.grow * dt);
    q.life -= dt;
  }
  G.parts = G.parts.filter(q => q.life > 0);
  for (const t of G.texts) { t.y -= 40 * dt; t.life -= dt; }
  G.texts = G.texts.filter(t => t.life > 0);
  for (const t of G.toasts) t.t -= dt;
  G.toasts = G.toasts.filter(t => t.t > 0);
}

// ---------------- 主更新 ----------------
function update(dt) {
  G.t += dt;
  updatePlayer(dt);
  if (G.build && mdown) tryBuildAtMouse(true);
  if (G.state !== 'play') return;
  updateBuildings(dt);
  G.flowT -= dt;
  if (G.flowT <= 0) { G.flowT = 0.4; computeFlow(); }
  updateEnemies(dt);
  updateNests(dt);
  updateBullets(dt);
  updateParts(dt);
  const polluters = G.buildings.filter(b => b.active).length;
  G.evo = Math.min(1, G.evo + dt / 1100 + polluters * dt / 40000);
  G.waveT -= dt;
  if (G.waveT <= 10 && !G.warned) { G.warned = true; toast('虫潮将在 10 秒后来袭！', '#ff6a5a'); sfx('warn'); }
  if (G.waveT <= 0) { launchWave(); G.waveT = Math.max(45, 100 - G.wave * 5); G.warned = false; }
  G.comboT -= dt;
  G.comboPop -= dt;
  if (G.comboT <= 0) G.combo = 0;
  if (G.banner) { G.banner.t -= dt; if (G.banner.t <= 0) G.banner = null; }
  G.shake *= Math.pow(0.86, dt * 60);
  updateCamera();
}
function updateCamera() {
  const p = G.player;
  G.camX = clamp(p.x - VW / 2, 0, Math.max(0, MW * T - VW));
  G.camY = clamp(p.y - VH / 2, 0, Math.max(0, MH * T - VH));
}

// ---------------- 建造输入 ----------------
function tryBuildAtMouse(drag) {
  const type = BLD_ORDER[G.sel], { tx, ty } = hoverTile();
  if (drag && G.lastPlaced && G.lastPlaced.x === tx && G.lastPlaced.y === ty) return;
  const lp = G.lastPlaced;
  if (drag && type === 'belt' && lp && lp.type === 'belt' && bmap[lp.y * MW + lp.x] === lp && Math.abs(lp.x - tx) + Math.abs(lp.y - ty) === 1) {
    const d = DX.findIndex((dx, k) => dx === tx - lp.x && DY[k] === ty - lp.y);
    lp.dir = d; G.dir = d;
  }
  const err = canPlace(type, tx, ty);
  if (err) {
    if (!drag) toast(err, '#ffcc66');
    return;
  }
  G.lastPlaced = placeBuilding(type, tx, ty, BLD[type].dir ? G.dir : 0);
}
function deconstructAtMouse() {
  const { tx, ty } = hoverTile(), b = bget(tx, ty);
  if (!b) return;
  if (dist(G.player.x, G.player.y, (tx + 0.5) * T, (ty + 0.5) * T) > 10 * T) { toast('太远了', '#ffcc66'); return; }
  removeBuilding(b, true);
}

// ---------------- 输入 ----------------
const keys = {};
let mx = 0, my = 0, mdown = false;
addEventListener('keydown', e => {
  if (e.code === 'Tab' || e.code === 'Space') e.preventDefault();
  if (keys[e.code]) return;
  keys[e.code] = true;
  audioInit();
  if (e.code === 'KeyM') { muted = !muted; if (G) toast(muted ? '音效：关' : '音效：开', '#ccc'); return; }
  if (G.state === 'title') { G.state = 'play'; return; }
  if (G.state === 'dead' || G.state === 'win') { if (e.code === 'Enter') init('play'); return; }
  if (e.code === 'KeyH' || e.code === 'Tab') { G.help = !G.help; return; }
  if (e.code === 'KeyP' || e.code === 'Escape') { G.paused = !G.paused; return; }
  if (G.help || G.paused) return;
  if (e.code === 'KeyB' || e.code === 'KeyQ') { G.build = !G.build; G.lastPlaced = null; return; }
  if (e.code.startsWith('Digit')) {
    const n = parseInt(e.code.slice(5), 10) - 1;
    if (G.build) { if (n >= 0 && n < BLD_ORDER.length) G.sel = n; }
    else if (n >= 0 && n < WEAPONS.length && G.player.w !== n) { G.player.w = n; sfx('switch'); }
    return;
  }
  if (e.code === 'KeyR' && G.build) { G.dir = (G.dir + 1) % 4; return; }
  if (e.code === 'KeyF') interact();
  if (e.code === 'KeyG') throwGrenade();
  if (e.code === 'Space') dash();
});
addEventListener('keyup', e => { keys[e.code] = false; });
addEventListener('blur', () => { for (const k in keys) keys[k] = false; mdown = false; });
cv.addEventListener('mousemove', e => { mx = e.clientX; my = e.clientY; });
cv.addEventListener('mousedown', e => {
  mx = e.clientX; my = e.clientY;
  audioInit();
  if (G.state === 'title') { G.state = 'play'; return; }
  if (G.state !== 'play' || G.help || G.paused) return;
  if (e.button === 0) {
    mdown = true;
    if (G.build) { G.lastPlaced = null; tryBuildAtMouse(false); }
  } else if (e.button === 2 && G.build) deconstructAtMouse();
});
addEventListener('mouseup', e => { if (e.button === 0) { mdown = false; G.lastPlaced = null; } });
cv.addEventListener('contextmenu', e => e.preventDefault());
cv.addEventListener('wheel', e => {
  e.preventDefault();
  const s = Math.sign(e.deltaY);
  if (G.build) G.sel = (G.sel + s + BLD_ORDER.length) % BLD_ORDER.length;
  else { G.player.w = (G.player.w + s + WEAPONS.length) % WEAPONS.length; sfx('switch'); }
}, { passive: false });

// ============================================================
//  渲染
// ============================================================
function rr(x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
}
function arrow(cx, cy, dir, s, c) {
  ctx.save(); ctx.translate(cx, cy); ctx.rotate(dir * Math.PI / 2);
  ctx.fillStyle = c;
  ctx.beginPath(); ctx.moveTo(s, 0); ctx.lineTo(-s * 0.4, -s * 0.7); ctx.lineTo(-s * 0.4, s * 0.7); ctx.closePath(); ctx.fill();
  ctx.restore();
}
function drawItem(item, x, y, s = 5) {
  ctx.fillStyle = '#111';
  ctx.fillRect(x - s - 1, y - s - 1, 2 * s + 2, 2 * s + 2);
  ctx.fillStyle = ITEM[item].c;
  if (item.endsWith('_ore') || item === 'stone') { ctx.beginPath(); ctx.arc(x, y, s, 0, 7); ctx.fill(); }
  else if (item === 'mag') { ctx.fillRect(x - s * 0.6, y - s, s * 1.2, s * 2); ctx.fillStyle = '#8a6a1a'; ctx.fillRect(x - s * 0.6, y - s, s * 1.2, s * 0.5); }
  else { ctx.fillRect(x - s, y - s * 0.6, s * 2, s * 1.2); }
}
function drawBuilding(b, alpha) {
  const px = b.x * T, py = b.y * T, cx = px + T / 2, cy = py + T / 2, t = G.t;
  ctx.globalAlpha = alpha ?? 1;
  switch (b.type) {
    case 'belt': {
      ctx.fillStyle = '#2e2e30'; ctx.fillRect(px + 1, py + 3, T - 2, T - 6);
      ctx.save(); ctx.translate(cx, cy); ctx.rotate(b.dir * Math.PI / 2);
      ctx.fillStyle = '#444'; ctx.fillRect(-16, -13, 32, 3); ctx.fillRect(-16, 10, 32, 3);
      const off = (t * 2.4 * T) % 16;
      ctx.strokeStyle = '#c9a227'; ctx.lineWidth = 2.5;
      for (let k = 0; k < 2; k++) {
        const pos = ((off + k * 16) % 32) - 16;
        if (pos < -12 || pos > 10) continue;
        ctx.beginPath(); ctx.moveTo(pos - 3, -6); ctx.lineTo(pos + 3, 0); ctx.lineTo(pos - 3, 6); ctx.stroke();
      }
      ctx.restore();
      break;
    }
    case 'drill': {
      ctx.fillStyle = '#6b5d2a'; rr(px + 2, py + 2, 28, 28, 4); ctx.fill();
      ctx.fillStyle = '#c8a73a'; rr(px + 4, py + 4, 24, 24, 3); ctx.fill();
      ctx.save(); ctx.translate(cx, cy); ctx.rotate(b.active ? t * 6 : 0);
      ctx.fillStyle = '#555'; ctx.beginPath(); ctx.arc(0, 0, 8, 0, 7); ctx.fill();
      ctx.strokeStyle = '#ddd'; ctx.lineWidth = 2;
      for (let k = 0; k < 3; k++) { ctx.rotate(2.094); ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(7, 0); ctx.stroke(); }
      ctx.restore();
      arrow(cx + DX[b.dir] * 12, cy + DY[b.dir] * 12, b.dir, 5, '#fff');
      break;
    }
    case 'furnace': {
      ctx.fillStyle = '#5a3a2e'; rr(px + 2, py + 2, 28, 28, 4); ctx.fill();
      ctx.fillStyle = '#8a5a44';
      for (let r = 0; r < 3; r++) for (let c = 0; c < 2; c++) ctx.fillRect(px + 4 + c * 12 + (r % 2) * 5, py + 4 + r * 8, 10, 6);
      const glow = b.active ? 0.6 + 0.4 * Math.sin(t * 10) : 0.15;
      ctx.fillStyle = `rgba(255,140,40,${glow})`; rr(px + 10, py + 12, 12, 10, 3); ctx.fill();
      arrow(cx + DX[b.dir] * 12, cy + DY[b.dir] * 12, b.dir, 5, '#fff');
      break;
    }
    case 'assembler': {
      ctx.fillStyle = '#2f4a66'; rr(px + 2, py + 2, 28, 28, 4); ctx.fill();
      ctx.fillStyle = '#4a7099'; rr(px + 4, py + 4, 24, 24, 3); ctx.fill();
      ctx.save(); ctx.translate(cx, cy); ctx.rotate(b.active ? t * 3 : 0);
      ctx.fillStyle = '#cfd8e3';
      for (let k = 0; k < 8; k++) { ctx.rotate(Math.PI / 4); ctx.fillRect(-2, -10, 4, 5); }
      ctx.beginPath(); ctx.arc(0, 0, 6.5, 0, 7); ctx.fill();
      ctx.fillStyle = '#4a7099'; ctx.beginPath(); ctx.arc(0, 0, 2.5, 0, 7); ctx.fill();
      ctx.restore();
      arrow(cx + DX[b.dir] * 12, cy + DY[b.dir] * 12, b.dir, 5, '#fff');
      break;
    }
    case 'turret': {
      ctx.fillStyle = '#3a3f44'; rr(px + 2, py + 2, 28, 28, 6); ctx.fill();
      ctx.fillStyle = '#5a6168'; ctx.beginPath(); ctx.arc(cx, cy, 11, 0, 7); ctx.fill();
      ctx.save(); ctx.translate(cx, cy); ctx.rotate(b.ang);
      ctx.fillStyle = '#22262a'; ctx.fillRect(2, -4, 16, 3); ctx.fillRect(2, 1, 16, 3);
      ctx.fillStyle = '#7d868f'; ctx.beginPath(); ctx.arc(0, 0, 7, 0, 7); ctx.fill();
      if ((b.flash2 || 0) > 0) { ctx.fillStyle = '#fff3a0'; ctx.beginPath(); ctx.arc(21, 0, 5, 0, 7); ctx.fill(); }
      ctx.restore();
      ctx.fillStyle = '#111'; ctx.fillRect(px + 4, py + 27, 24, 3);
      ctx.fillStyle = b.rounds > 0 ? '#e3c84a' : '#c03030'; ctx.fillRect(px + 4, py + 27, 24 * Math.min(1, b.rounds / 200), 3);
      if (b.rounds <= 0 && alpha === undefined && Math.sin(t * 6) > 0) { ctx.fillStyle = '#ff5a4a'; ctx.font = `bold 10px ${FONT}`; ctx.textAlign = 'center'; ctx.fillText('缺弹', cx, py - 2); }
      break;
    }
    case 'wall': {
      ctx.fillStyle = '#6e685e'; ctx.fillRect(px, py, T, T);
      ctx.fillStyle = '#8c857a';
      ctx.fillRect(px + 2, py + 2, 13, 8); ctx.fillRect(px + 17, py + 2, 13, 8);
      ctx.fillRect(px + 2, py + 12, 6, 8); ctx.fillRect(px + 10, py + 12, 13, 8); ctx.fillRect(px + 25, py + 12, 5, 8);
      ctx.fillRect(px + 2, py + 22, 13, 8); ctx.fillRect(px + 17, py + 22, 13, 8);
      break;
    }
    case 'chest': {
      ctx.fillStyle = '#5a3c1e'; rr(px + 4, py + 6, 24, 22, 3); ctx.fill();
      ctx.fillStyle = '#8a5e2e'; ctx.fillRect(px + 6, py + 8, 20, 7); ctx.fillRect(px + 6, py + 17, 20, 9);
      ctx.fillStyle = '#d4b04a'; ctx.fillRect(px + 14, py + 13, 4, 5);
      break;
    }
  }
  if (b.flash > 0) { ctx.fillStyle = 'rgba(255,80,60,0.45)'; ctx.fillRect(px, py, T, T); }
  ctx.globalAlpha = 1;
  if (alpha === undefined && b.hp < b.max) {
    ctx.fillStyle = '#111'; ctx.fillRect(px + 3, py - 5, 26, 4);
    ctx.fillStyle = b.hp / b.max > 0.4 ? '#5ad05a' : '#e04a3a'; ctx.fillRect(px + 3, py - 5, 26 * (b.hp / b.max), 4);
  }
}
function drawEnemy(e) {
  const f = FOES[e.type], s = e.r / 10;
  ctx.save(); ctx.translate(e.x, e.y);
  ctx.fillStyle = 'rgba(0,0,0,0.25)'; ctx.beginPath(); ctx.ellipse(2, 3, e.r * 1.1, e.r * 0.8, 0, 0, 7); ctx.fill();
  ctx.rotate(e.ang);
  ctx.strokeStyle = '#2a1a10'; ctx.lineWidth = 1.6 * s;
  for (let k = -1; k <= 1; k++) for (const side of [-1, 1]) {
    const sw = Math.sin(e.leg + k * 2 + (side > 0 ? 3.14 : 0)) * 3 * s;
    ctx.beginPath(); ctx.moveTo(k * 4 * s, side * 4 * s); ctx.lineTo(k * 5 * s + sw, side * 12 * s); ctx.stroke();
  }
  const hit = e.flash > 0;
  ctx.fillStyle = hit ? '#fff' : f.c;
  ctx.beginPath(); ctx.ellipse(-3 * s, 0, 8 * s, 6.5 * s, 0, 0, 7); ctx.fill();
  ctx.fillStyle = hit ? '#fff' : shadeColor(f.c, -30);
  ctx.beginPath(); ctx.ellipse(5 * s, 0, 5 * s, 4.5 * s, 0, 0, 7); ctx.fill();
  if (e.type === 'spitter') { ctx.fillStyle = hit ? '#fff' : '#c8f060'; ctx.beginPath(); ctx.arc(-6 * s, 0, 4 * s, 0, 7); ctx.fill(); }
  if (e.type === 'tank') {
    ctx.strokeStyle = '#3a1f50'; ctx.lineWidth = 2;
    for (let k = 0; k < 3; k++) { ctx.beginPath(); ctx.arc(-3 * s, 0, (3 + k * 2) * s, -1.2, 1.2); ctx.stroke(); }
  }
  const bite = (e.bite || 0) > 0 ? 3 * s : 0;
  ctx.strokeStyle = '#1a0f08'; ctx.lineWidth = 2 * s;
  ctx.beginPath(); ctx.moveTo(8 * s, -3 * s); ctx.lineTo(13 * s + bite, -4 * s - bite); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(8 * s, 3 * s); ctx.lineTo(13 * s + bite, 4 * s + bite); ctx.stroke();
  ctx.fillStyle = '#ff3a2a'; ctx.beginPath(); ctx.arc(7 * s, -2 * s, 1.2 * s, 0, 7); ctx.arc(7 * s, 2 * s, 1.2 * s, 0, 7); ctx.fill();
  ctx.restore();
  if (e.hp < e.max) {
    ctx.fillStyle = '#111'; ctx.fillRect(e.x - e.r, e.y - e.r - 8, e.r * 2, 3);
    ctx.fillStyle = '#e04a3a'; ctx.fillRect(e.x - e.r, e.y - e.r - 8, e.r * 2 * Math.max(0, e.hp / e.max), 3);
  }
}
const shadeCache = {};
function shadeColor(hex, amt0) {
  const key = hex + amt0;
  if (shadeCache[key]) return shadeCache[key];
  const n = parseInt(hex.slice(1), 16);
  const c = v => clamp(v + amt0, 0, 255);
  return (shadeCache[key] = `rgb(${c(n >> 16)},${c((n >> 8) & 255)},${c(n & 255)})`);
}
function drawNest(n) {
  const pu = Math.sin(n.pulse * 3) * 2;
  ctx.save(); ctx.translate(n.x, n.y);
  ctx.fillStyle = 'rgba(60,10,50,0.35)'; ctx.beginPath(); ctx.arc(0, 0, n.r + 14, 0, 7); ctx.fill();
  ctx.fillStyle = n.flash > 0 ? '#fff' : '#5a2a4a';
  ctx.beginPath();
  for (let k = 0; k < 14; k++) {
    const a = (k / 14) * 6.283, r = (k % 2 ? n.r + 6 + pu : n.r - 2);
    k ? ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r) : ctx.moveTo(Math.cos(a) * r, Math.sin(a) * r);
  }
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = n.flash > 0 ? '#fff' : '#8a3a6a'; ctx.beginPath(); ctx.arc(0, 0, n.r - 6 + pu * 0.5, 0, 7); ctx.fill();
  ctx.fillStyle = '#e0608a';
  for (let k = 0; k < 5; k++) { const a = k * 1.256 + n.pulse * 0.3; ctx.beginPath(); ctx.arc(Math.cos(a) * 9, Math.sin(a) * 9, 3 + Math.sin(n.pulse * 4 + k) * 1, 0, 7); ctx.fill(); }
  ctx.fillStyle = '#1a0510'; ctx.beginPath(); ctx.arc(0, 0, 6, 0, 7); ctx.fill();
  ctx.restore();
  ctx.fillStyle = '#111'; ctx.fillRect(n.x - 24, n.y - n.r - 16, 48, 5);
  ctx.fillStyle = '#c04ad0'; ctx.fillRect(n.x - 24, n.y - n.r - 16, 48 * (n.hp / n.max), 5);
}
function drawLaser() {
  const p = G.player, w = WEAPONS[p.w];
  if (!w.pierce || G.build || G.state !== 'play') return;
  const ca = Math.cos(p.ang), sa = Math.sin(p.ang), x0 = p.x + ca * (w.len + 8), y0 = p.y + sa * (w.len + 8);
  const maxL = w.speed * w.life;
  let L = 0;
  for (; L < maxL; L += 8) {
    const tx = Math.floor((x0 + ca * L) / T), ty = Math.floor((y0 + sa * L) / T);
    if (!inb(tx, ty) || tile[ty * MW + tx] === ROCK) break;
  }
  const ready = p.cd <= 0;
  ctx.strokeStyle = ready ? 'rgba(255,40,40,0.55)' : 'rgba(255,40,40,0.18)';
  ctx.lineWidth = 1;
  ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x0 + ca * L, y0 + sa * L); ctx.stroke();
  ctx.fillStyle = ready ? '#ff3030' : 'rgba(255,48,48,0.4)';
  ctx.beginPath(); ctx.arc(x0 + ca * L, y0 + sa * L, 2.5, 0, 7); ctx.fill();
}
function drawPlayer() {
  const p = G.player, w = WEAPONS[p.w];
  if (G.state === 'dead') return;
  ctx.save(); ctx.translate(p.x, p.y);
  ctx.fillStyle = 'rgba(0,0,0,0.3)'; ctx.beginPath(); ctx.ellipse(2, 4, 13, 10, 0, 0, 7); ctx.fill();
  ctx.rotate(p.ang);
  const blink = p.inv > 0 && Math.sin(G.t * 60) > 0;
  ctx.globalAlpha = blink ? 0.5 : 1;
  const st = Math.sin(p.walk) * 4;
  ctx.fillStyle = '#2a2a2a';
  ctx.beginPath(); ctx.ellipse(st, -6, 5, 3.5, 0, 0, 7); ctx.fill();
  ctx.beginPath(); ctx.ellipse(-st, 6, 5, 3.5, 0, 0, 7); ctx.fill();
  ctx.fillStyle = w.flame ? '#7a3a1a' : '#1d1d1d';
  ctx.fillRect(6, -2.5, w.len + 2, 5);
  if (p.w === 2) ctx.fillRect(6, -3.5, 10, 7);
  if (p.w === 4) { ctx.fillStyle = '#3a4a5a'; ctx.fillRect(12, -5.5, 12, 3); ctx.fillStyle = '#9adfff'; ctx.fillRect(23, -5.5, 1.5, 3); }
  if (w.flame) { ctx.fillStyle = '#c05a2a'; ctx.beginPath(); ctx.arc(-9, 0, 5, 0, 7); ctx.fill(); }
  ctx.fillStyle = p.hurt > 0 ? '#ff6a5a' : '#3d5a80';
  ctx.beginPath(); ctx.ellipse(0, 0, 9, 12, 0, 0, 7); ctx.fill();
  ctx.fillStyle = '#e0b48a';
  ctx.beginPath(); ctx.arc(9, -6, 3, 0, 7); ctx.arc(12, 4, 3, 0, 7); ctx.fill();
  ctx.fillStyle = '#4a6b3a'; ctx.beginPath(); ctx.arc(0, 0, 7, 0, 7); ctx.fill();
  ctx.fillStyle = '#5d8549'; ctx.beginPath(); ctx.arc(1, -1, 4, 0, 7); ctx.fill();
  if (p.flash > 0) {
    ctx.fillStyle = '#fff6b0';
    ctx.beginPath();
    const fx = w.len + 10;
    ctx.moveTo(fx, 0); ctx.lineTo(fx + 12, -5); ctx.lineTo(fx + 8, 0); ctx.lineTo(fx + 12, 5); ctx.closePath(); ctx.fill();
    ctx.beginPath(); ctx.arc(fx + 2, 0, 5, 0, 7); ctx.fill();
  }
  ctx.restore();
  ctx.globalAlpha = 1;
}

function render() {
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.fillStyle = '#111'; ctx.fillRect(0, 0, VW, VH);
  if (!G) return;
  const sx = (Math.random() - 0.5) * G.shake * 2, sy = (Math.random() - 0.5) * G.shake * 2;
  const cx = G.camX, cy = G.camY;
  const sw = Math.min(VW, MW * T - cx), sh = Math.min(VH, MH * T - cy);
  ctx.drawImage(gc, cx, cy, sw, sh, sx, sy, sw, sh);
  ctx.save();
  ctx.translate(-cx + sx, -cy + sy);
  const x0 = Math.floor(cx / T) - 1, x1 = Math.ceil((cx + VW) / T) + 1, y0 = Math.floor(cy / T) - 1, y1 = Math.ceil((cy + VH) / T) + 1;
  const inView = (x, y, m = 40) => x > cx - m && x < cx + VW + m && y > cy - m && y < cy + VH + m;
  const vis = G.buildings.filter(b => b.x >= x0 && b.x <= x1 && b.y >= y0 && b.y <= y1);
  for (const b of vis) if (b.type === 'belt') drawBuilding(b);
  for (const b of vis) if (b.type === 'belt' && b.item) {
    const k = b.p - 0.5;
    drawItem(b.item, (b.x + 0.5) * T + DX[b.dir] * k * T, (b.y + 0.5) * T + DY[b.dir] * k * T);
  }
  for (const b of vis) if (b.type !== 'belt') drawBuilding(b);
  for (const n of G.nests) if (inView(n.x, n.y, 60)) drawNest(n);
  // 采矿进度
  const p = G.player;
  if (p.mineT > 0) {
    const mx0 = (p.mineTx + 0.5) * T, my0 = (p.mineTy + 0.5) * T;
    ctx.strokeStyle = '#fff'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.arc(mx0, my0, 12, -Math.PI / 2, -Math.PI / 2 + (p.mineT / p.mineNeed) * 6.283); ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,0.3)'; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(mx0, my0); ctx.stroke();
  }
  for (const e of G.enemies) if (!e.dead && inView(e.x, e.y)) drawEnemy(e);
  drawLaser();
  drawPlayer();
  // 子弹
  for (const b of G.bullets) {
    if (!inView(b.x, b.y)) continue;
    if (b.flame) {
      const k = 1 - b.life / b.max;
      ctx.globalCompositeOperation = 'lighter';
      ctx.fillStyle = `rgba(255,${Math.round(200 - k * 150)},40,${0.5 * (1 - k)})`;
      ctx.beginPath(); ctx.arc(b.x, b.y, 5 + k * 14, 0, 7); ctx.fill();
      ctx.globalCompositeOperation = 'source-over';
    } else if (b.from === 'e') {
      ctx.fillStyle = '#9ad04a'; ctx.beginPath(); ctx.arc(b.x, b.y, b.r, 0, 7); ctx.fill();
      ctx.fillStyle = 'rgba(154,208,74,0.35)'; ctx.beginPath(); ctx.arc(b.x - b.vx * 0.02, b.y - b.vy * 0.02, b.r * 0.8, 0, 7); ctx.fill();
    } else {
      const tr = b.sniper ? 0.05 : 0.018;
      ctx.strokeStyle = b.sniper ? '#bfeaff' : b.from === 't' ? '#ffd27a' : '#fff6c0'; ctx.lineWidth = b.sniper ? 3.5 : 2.5;
      ctx.beginPath(); ctx.moveTo(b.x, b.y); ctx.lineTo(b.x - b.vx * tr, b.y - b.vy * tr); ctx.stroke();
    }
  }
  // 手雷
  for (const gr of G.grenades) {
    const k = gr.t / gr.max, x = gr.sx + (gr.ex - gr.sx) * k, y = gr.sy + (gr.ey - gr.sy) * k, z = Math.sin(k * Math.PI) * 40;
    ctx.fillStyle = 'rgba(0,0,0,0.3)'; ctx.beginPath(); ctx.arc(x, y, 4, 0, 7); ctx.fill();
    ctx.fillStyle = '#3a4a2a'; ctx.beginPath(); ctx.arc(x, y - z, 5, 0, 7); ctx.fill();
    ctx.fillStyle = '#ff4a3a'; ctx.fillRect(x - 1, y - z - 7, 2, 3);
  }
  // 粒子
  for (const q of G.parts) {
    if (!inView(q.x, q.y)) continue;
    ctx.globalAlpha = clamp(q.life / q.max, 0, 1);
    if (q.glow) ctx.globalCompositeOperation = 'lighter';
    ctx.fillStyle = q.c;
    ctx.beginPath(); ctx.arc(q.x, q.y, q.s, 0, 7); ctx.fill();
    ctx.globalCompositeOperation = 'source-over';
  }
  ctx.globalAlpha = 1;
  ctx.textAlign = 'center';
  for (const t of G.texts) {
    ctx.globalAlpha = clamp(t.life / 0.5, 0, 1);
    ctx.font = `bold ${t.size}px ${FONT}`;
    ctx.fillStyle = '#000'; ctx.fillText(t.txt, t.x + 1, t.y + 1);
    ctx.fillStyle = t.c; ctx.fillText(t.txt, t.x, t.y);
  }
  ctx.globalAlpha = 1;
  if (G.build && G.state === 'play') drawGhost();
  ctx.restore();
  drawHUD();
}
function drawGhost() {
  const type = BLD_ORDER[G.sel], { tx, ty } = hoverTile(), p = G.player;
  ctx.strokeStyle = 'rgba(255,255,255,0.12)'; ctx.lineWidth = 1;
  ctx.beginPath(); ctx.arc(p.x, p.y, 10 * T, 0, 7); ctx.stroke();
  if (!inb(tx, ty)) return;
  const existing = bget(tx, ty);
  const err = canPlace(type, tx, ty);
  if (!existing) drawBuilding({ type, x: tx, y: ty, dir: BLD[type].dir ? G.dir : 0, hp: 1, max: 1, ang: -Math.PI / 2, active: false, rounds: 1 }, 0.55);
  ctx.fillStyle = err ? 'rgba(255,60,60,0.25)' : 'rgba(80,255,120,0.22)';
  ctx.fillRect(tx * T, ty * T, T, T);
  ctx.strokeStyle = err ? '#ff5a4a' : '#6aff8a'; ctx.lineWidth = 2;
  ctx.strokeRect(tx * T + 1, ty * T + 1, T - 2, T - 2);
  if (BLD[type].dir && !existing) arrow((tx + 0.5) * T + DX[G.dir] * 22, (ty + 0.5) * T + DY[G.dir] * 22, G.dir, 6, err ? '#ff5a4a' : '#6aff8a');
  if (type === 'turret') { ctx.strokeStyle = 'rgba(255,220,120,0.25)'; ctx.beginPath(); ctx.arc((tx + 0.5) * T, (ty + 0.5) * T, 8 * T, 0, 7); ctx.stroke(); }
}

function panel(x, y, w, h) {
  ctx.fillStyle = 'rgba(15,18,22,0.78)'; rr(x, y, w, h, 8); ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.08)'; ctx.lineWidth = 1; ctx.stroke();
}
function txt(s, x, y, c = '#fff', size = 13, align = 'left', bold = false) {
  ctx.font = `${bold ? 'bold ' : ''}${size}px ${FONT}`;
  ctx.textAlign = align;
  ctx.fillStyle = c;
  ctx.fillText(s, x, y);
}
function drawHUD() {
  const p = G.player, inv = G.inv;
  // 受伤红晕
  const low = p.hp / p.max;
  if (p.hurt > 0 || low < 0.3) {
    const a = Math.max(p.hurt > 0 ? p.hurt * 1.2 : 0, low < 0.3 ? (0.3 - low) * 1.5 * (0.6 + 0.4 * Math.sin(G.t * 6)) : 0);
    const grd = ctx.createRadialGradient(VW / 2, VH / 2, Math.min(VW, VH) * 0.3, VW / 2, VH / 2, Math.max(VW, VH) * 0.7);
    grd.addColorStop(0, 'rgba(200,0,0,0)'); grd.addColorStop(1, `rgba(200,0,0,${clamp(a, 0, 0.6)})`);
    ctx.fillStyle = grd; ctx.fillRect(0, 0, VW, VH);
  }
  // 左上：血量 + 背包
  panel(12, 12, 250, 112);
  txt('HP', 24, 36, '#ff8a7a', 13, 'left', true);
  ctx.fillStyle = '#300'; ctx.fillRect(50, 25, 198, 14);
  ctx.fillStyle = low > 0.4 ? '#4ad06a' : '#e04a3a'; ctx.fillRect(50, 25, 198 * low, 14);
  txt(`${Math.ceil(p.hp)} / ${p.max}`, 149, 37, '#fff', 11, 'center', true);
  const items = [['iron_ore', inv.iron_ore], ['copper_ore', inv.copper_ore], ['stone', inv.stone], ['iron', inv.iron], ['copper', inv.copper]];
  items.forEach(([k, v], i) => {
    const x = 24 + (i % 3) * 78, y = 60 + Math.floor(i / 3) * 24;
    drawItem(k, x + 6, y - 4, 6);
    txt(`${ITEM[k].name} ${v}`, x + 18, y, '#ddd', 12);
  });
  drawItem('mag', 24 + 2 * 78 + 6, 84 - 4, 6);
  txt(`弹药 ${Math.floor(inv.ammo)}`, 24 + 2 * 78 + 18, 84, inv.ammo < 20 ? '#ff8a6a' : '#ffe08a', 12, 'left', true);
  txt(`分数 ${G.score}   击杀 ${G.kills}`, 24, 112, '#aaa', 12);

  // 顶部中间：波次
  const wt = Math.max(0, Math.ceil(G.waveT));
  const top = `第 ${G.wave} 波  ·  下一波 ${Math.floor(wt / 60)}:${String(wt % 60).padStart(2, '0')}  ·  进化 ${Math.round(G.evo * 100)}%  ·  虫巢 ${G.nests.length}`;
  ctx.font = `bold 14px ${FONT}`;
  const tw = ctx.measureText(top).width + 32;
  panel(VW / 2 - tw / 2, 12, tw, 30);
  txt(top, VW / 2, 32, G.waveT < 10 ? '#ff6a5a' : '#fff', 14, 'center', true);
  G.toasts.forEach((t, i) => {
    ctx.globalAlpha = clamp(t.t, 0, 1);
    ctx.font = `bold 14px ${FONT}`;
    const w = ctx.measureText(t.txt).width + 24;
    panel(VW / 2 - w / 2, 52 + i * 30, w, 24);
    txt(t.txt, VW / 2, 69 + i * 30, t.c, 14, 'center', true);
    ctx.globalAlpha = 1;
  });

  // 右上：小地图
  const MS = 180, mx0 = VW - MS - 12, my0 = 12, s = MS / MW;
  panel(mx0 - 4, my0 - 4, MS + 8, MS + 8);
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(mm, mx0, my0, MS, MS);
  ctx.imageSmoothingEnabled = true;
  for (const b of G.buildings) { ctx.fillStyle = b.type === 'turret' ? '#ffe08a' : b.type === 'belt' ? '#999' : '#6ad0ff'; ctx.fillRect(mx0 + b.x * s, my0 + b.y * s, Math.max(1.5, s), Math.max(1.5, s)); }
  ctx.fillStyle = '#ff3a3a';
  for (const n of G.nests) { ctx.beginPath(); ctx.arc(mx0 + (n.x / T) * s, my0 + (n.y / T) * s, 3.5, 0, 7); ctx.fill(); }
  ctx.fillStyle = '#ff8a6a';
  for (const e of G.enemies) if (e.state === 'attack') ctx.fillRect(mx0 + (e.x / T) * s - 1, my0 + (e.y / T) * s - 1, 2, 2);
  ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(mx0 + (p.x / T) * s, my0 + (p.y / T) * s, 3, 0, 7); ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.5)'; ctx.lineWidth = 1;
  ctx.strokeRect(mx0 + (G.camX / T) * s, my0 + (G.camY / T) * s, (VW / T) * s, (VH / T) * s);

  // 底部：快捷栏
  const list = G.build ? BLD_ORDER : WEAPONS;
  const SW = G.build ? 92 : 104, SH = 58, n = list.length, bx0 = VW / 2 - (n * (SW + 6)) / 2;
  for (let i = 0; i < n; i++) {
    const x = bx0 + i * (SW + 6), y = VH - SH - 14, sel = G.build ? G.sel === i : p.w === i;
    ctx.fillStyle = sel ? 'rgba(255,210,90,0.25)' : 'rgba(15,18,22,0.78)'; rr(x, y, SW, SH, 8); ctx.fill();
    ctx.strokeStyle = sel ? '#ffd25a' : 'rgba(255,255,255,0.1)'; ctx.lineWidth = sel ? 2 : 1; ctx.stroke();
    txt(String(i + 1), x + 7, y + 15, '#888', 11, 'left', true);
    if (G.build) {
      const k = list[i], d = BLD[k];
      ctx.save(); ctx.translate(x + SW / 2 - T * 0.35, y + 6); ctx.scale(0.7, 0.7);
      drawBuilding({ type: k, x: 0, y: 0, dir: 0, hp: 1, max: 1, ang: -0.6, active: false, rounds: 200 }, 1);
      ctx.restore();
      txt(d.name, x + SW / 2, y + 38, '#fff', 12, 'center', true);
      txt(costText(d.cost), x + SW / 2, y + 52, afford(d.cost) ? '#9ad08a' : '#e07a6a', 10, 'center');
    } else {
      const w = list[i];
      txt(w.name, x + SW / 2, y + 30, '#fff', 14, 'center', true);
      txt(w.ammo ? `每发 ${w.ammo} 弹药` : '无限弹药', x + SW / 2, y + 48, w.ammo && inv.ammo < w.ammo ? '#e07a6a' : '#aaa', 11, 'center');
    }
  }
  const modeTxt = G.build
    ? `建造模式 [B 退出]  R 旋转（当前 ${'→↓←↑'[G.dir]}）  左键放置/拖动铺带  右键拆除（全额返还）`
    : `战斗模式 [B 建造]  E 采矿  F 交互  G 手雷  空格 冲刺  M 静音${muted ? '（已静音）' : ''}  H 帮助`;
  txt(modeTxt, VW / 2, VH - SH - 24, G.build ? '#ffd25a' : '#bbb', 12, 'center', true);
  if (G.build) txt(BLD[BLD_ORDER[G.sel]].desc, VW / 2, VH - SH - 42, '#ddd', 12, 'center');

  // 悬停信息
  const { tx, ty } = hoverTile(), hb = bget(tx, ty);
  if (hb && G.state === 'play') {
    const lines = [`${BLD[hb.type].name}  ${Math.ceil(hb.hp)}/${hb.max}`];
    const inpS = Object.entries(hb.inp).filter(([, v]) => v > 0).map(([k, v]) => `${ITEM[k].name}×${v}`).join(' ');
    if (inpS) lines.push((hb.type === 'chest' ? '存货 ' : '原料 ') + inpS);
    if (hb.out.length) lines.push(`产物 ${hb.out.length} 个`);
    if (hb.type === 'turret') lines.push(`弹药 ${hb.rounds}/200`);
    if (hb.type === 'drill') lines.push(`矿量 ${amt[hb.y * MW + hb.x]}`);
    drawTip(lines);
  } else if (inb(tx, ty) && (isOre(tile[ty * MW + tx]) || tile[ty * MW + tx] === ROCK) && amt[ty * MW + tx] > 0) {
    const t0 = tile[ty * MW + tx];
    drawTip([`${t0 === ROCK ? '岩石' : ITEM[oreItem(t0)].name}  剩余 ${amt[ty * MW + tx]}`, '按住 E 采集']);
  }

  // 连杀
  if (G.combo >= 2) {
    const sc = 1 + Math.max(0, G.comboPop) * 2;
    const title = G.combo >= 30 ? '无双！' : G.combo >= 20 ? '暴走！' : G.combo >= 10 ? '杀戮！' : G.combo >= 5 ? '连斩！' : '';
    ctx.save(); ctx.translate(VW - 130, VH / 2 - 40); ctx.scale(sc, sc); ctx.rotate(-0.08);
    ctx.font = `italic bold 46px ${FONT}`; ctx.textAlign = 'center';
    ctx.lineWidth = 6; ctx.strokeStyle = '#000'; ctx.strokeText(`${G.combo}`, 0, 0);
    ctx.fillStyle = G.combo >= 10 ? '#ff5a3a' : '#ffd25a'; ctx.fillText(`${G.combo}`, 0, 0);
    ctx.font = `bold 18px ${FONT}`; ctx.lineWidth = 4; ctx.strokeText('连杀 HITS', 0, 24); ctx.fillStyle = '#fff'; ctx.fillText('连杀 HITS', 0, 24);
    if (title) { ctx.font = `italic bold 26px ${FONT}`; ctx.strokeText(title, 0, 56); ctx.fillStyle = '#ff7a3a'; ctx.fillText(title, 0, 56); }
    ctx.restore();
    ctx.fillStyle = '#ffd25a'; ctx.fillRect(VW - 190, VH / 2 + 30, 120 * (G.comboT / 2.5), 3);
  }

  // 横幅
  if (G.banner) {
    const b = G.banner, a = clamp(b.t, 0, 1);
    ctx.globalAlpha = a;
    ctx.fillStyle = b.red ? 'rgba(120,0,0,0.55)' : 'rgba(0,0,0,0.55)';
    ctx.fillRect(0, VH * 0.3, VW, 90);
    ctx.font = `italic bold 40px ${FONT}`; ctx.textAlign = 'center';
    ctx.lineWidth = 6; ctx.strokeStyle = '#000'; ctx.strokeText(b.txt, VW / 2, VH * 0.3 + 48);
    ctx.fillStyle = b.red ? '#ff5a4a' : '#ffd25a'; ctx.fillText(b.txt, VW / 2, VH * 0.3 + 48);
    txt(b.sub, VW / 2, VH * 0.3 + 76, '#fff', 15, 'center', true);
    ctx.globalAlpha = 1;
  }

  // 准星
  if (G.state === 'play') {
    ctx.strokeStyle = G.build ? '#6aff8a' : '#fff'; ctx.lineWidth = 2;
    const r0 = G.build ? 5 : 8 + (p.cd > 0 ? 3 : 0);
    ctx.beginPath(); ctx.arc(mx, my, r0, 0, 7); ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(mx - r0 - 5, my); ctx.lineTo(mx - r0 + 2, my); ctx.moveTo(mx + r0 - 2, my); ctx.lineTo(mx + r0 + 5, my);
    ctx.moveTo(mx, my - r0 - 5); ctx.lineTo(mx, my - r0 + 2); ctx.moveTo(mx, my + r0 - 2); ctx.lineTo(mx, my + r0 + 5);
    ctx.stroke();
  }

  if (G.state === 'title') drawTitle();
  else if (G.help) drawHelp('帮助（H 关闭）');
  else if (G.paused) bigOverlay('暂停', '按 P 继续');
  else if (G.state === 'dead') bigOverlay('你倒下了', `存活 ${fmtTime(G.t)} · 第 ${G.wave} 波 · 击杀 ${G.kills} · 摧毁虫巢 ${G.nestKills} · 最高连杀 ${G.comboBest} · 分数 ${G.score}`, '按 Enter 重新开始', '#ff5a4a');
  else if (G.state === 'win') bigOverlay('虫巢全灭！', `用时 ${fmtTime(G.t)} · 击杀 ${G.kills} · 最高连杀 ${G.comboBest} · 分数 ${G.score}`, '按 Enter 再来一局', '#ffd25a');
}
const fmtTime = s => `${Math.floor(s / 60)} 分 ${Math.floor(s % 60)} 秒`;
function drawTip(lines) {
  ctx.font = `12px ${FONT}`;
  const w = Math.max(...lines.map(l => ctx.measureText(l).width)) + 16, h = lines.length * 17 + 8;
  const x = Math.min(mx + 18, VW - w - 4), y = Math.min(my + 18, VH - h - 4);
  panel(x, y, w, h);
  lines.forEach((l, i) => txt(l, x + 8, y + 18 + i * 17, i ? '#ccc' : '#fff', 12, 'left', i === 0));
}
function bigOverlay(title, sub, hint, c = '#fff') {
  ctx.fillStyle = 'rgba(0,0,0,0.65)'; ctx.fillRect(0, 0, VW, VH);
  ctx.font = `italic bold 64px ${FONT}`; ctx.textAlign = 'center';
  ctx.lineWidth = 8; ctx.strokeStyle = '#000'; ctx.strokeText(title, VW / 2, VH / 2 - 20);
  ctx.fillStyle = c; ctx.fillText(title, VW / 2, VH / 2 - 20);
  txt(sub, VW / 2, VH / 2 + 24, '#ddd', 16, 'center', true);
  if (hint) txt(hint, VW / 2, VH / 2 + 60, '#aaa', 14, 'center');
}
const HELP = [
  ['移动 / 瞄准', 'WASD 移动，鼠标瞄准，按住左键射击，空格冲刺（短暂无敌）'],
  ['武器', '1 手枪（无限） 2 冲锋枪 3 霰弹枪 4 喷火器（点燃） 5 狙击枪（穿透 4 只）  G 手雷  M 静音'],
  ['采集', '鼠标指着矿或岩石，按住 E 采集（距离 3 格内）'],
  ['交互', '鼠标指着建筑按 F：取出产物 / 放入原料 / 给机枪塔装弹'],
  ['建造', 'B 进入建造模式：1–7 选建筑，R 旋转，左键放置（拖动铺传送带会自动转向），右键拆除'],
  ['生产链', '采矿机 → 传送带 → 熔炉（矿 → 板）→ 弹药厂（铁板 + 铜板 → 弹匣）→ 机枪塔 / 箱子'],
  ['虫群', '虫巢会定期派出虫潮攻击你和工厂；工厂运转产生污染，虫子进化更快、虫潮更大'],
  ['目标', '守住工厂，摧毁地图上全部虫巢（小地图红点）。虫巢还会扩张，别拖太久'],
];
function drawHelp(title) {
  ctx.fillStyle = 'rgba(0,0,0,0.72)'; ctx.fillRect(0, 0, VW, VH);
  const w = Math.min(820, VW - 40), x = VW / 2 - w / 2, y = VH / 2 - 190;
  panel(x, y, w, 380);
  txt(title, VW / 2, y + 36, '#ffd25a', 20, 'center', true);
  HELP.forEach(([k, v], i) => {
    txt(k, x + 28, y + 80 + i * 34, '#ffd25a', 14, 'left', true);
    txt(v, x + 120, y + 80 + i * 34, '#ddd', 14);
  });
}
function drawTitle() {
  drawHelp('操作说明');
  ctx.font = `italic bold 72px ${FONT}`; ctx.textAlign = 'center';
  const y = VH / 2 - 230;
  ctx.lineWidth = 10; ctx.strokeStyle = '#000'; ctx.strokeText('快打 · 虫潮工厂', VW / 2, y);
  const grd = ctx.createLinearGradient(0, y - 60, 0, y);
  grd.addColorStop(0, '#ffe08a'); grd.addColorStop(1, '#ff6a3a');
  ctx.fillStyle = grd; ctx.fillText('快打 · 虫潮工厂', VW / 2, y);
  if (Math.sin(performance.now() / 300) > -0.3) txt('点击或按任意键开始', VW / 2, VH / 2 + 230, '#fff', 18, 'center', true);
}

// ---------------- 启动 ----------------
init('title');
let last = performance.now();
function frame(now) {
  const dt = Math.min(0.033, (now - last) / 1000);
  last = now;
  if (G.state === 'play' && !G.paused && !G.help) update(dt);
  else if (G.state === 'dead' || G.state === 'win') { updateParts(dt); G.shake *= 0.9; }
  render();
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

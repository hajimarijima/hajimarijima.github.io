// マンション（A：木の外廊下 3 階・C：屋上テラス 7 階。テスト：config.village.apts か ?apts=1。js/play/village.js の家並みで、家が置けなくなったら建てる）。単位は村の動画の単位（村人の背 3.8・小屋 6.6×5.6）
import * as THREE from 'three';

const mats = new Map();
const M = (c) => { if (!mats.has(c)) mats.set(c, new THREE.MeshStandardMaterial({ color: c, roughness: 0.85, metalness: 0 })); return mats.get(c); };
const GLASSM = new THREE.MeshStandardMaterial({ color: 0x7fb4cf, roughness: 0.25, metalness: 0.2 });
const BOX = new THREE.BoxGeometry(1, 1, 1);
export function vbox(p, x0, x1, y0, y1, z0, z1, c) {
  const m = new THREE.Mesh(BOX, c === 'glass' ? GLASSM : M(c));
  m.scale.set(x1 - x0, y1 - y0, z1 - z0); m.position.set((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
  m.castShadow = true; m.receiveShadow = true; p.add(m); return m;
}
// 向きつきの小さな部品用：g の中で (x,y,z) に置き、ry で回す
const grp = (p, x, y, z, ry = 0) => { const g = new THREE.Group(); g.position.set(x, y, z); g.rotation.y = ry; p.add(g); return g; };

// 窓：外へ出た枠＋奥のガラス＋桟＋窓台（g の +z が外）
function win(p, x, y, z, ry, w, h, FR, { sill = true, mull = true, shutter = null } = {}) {
  const g = grp(p, x, y, z, ry);
  vbox(g, -w / 2, w / 2, -h / 2, h / 2, -0.02, 0.04, 'glass');
  vbox(g, -w / 2 - 0.16, w / 2 + 0.16, h / 2, h / 2 + 0.16, 0, 0.24, FR);
  vbox(g, -w / 2 - 0.16, -w / 2, -h / 2, h / 2, 0, 0.24, FR); vbox(g, w / 2, w / 2 + 0.16, -h / 2, h / 2, 0, 0.24, FR);
  vbox(g, -w / 2 - 0.16, w / 2 + 0.16, -h / 2 - 0.12, -h / 2, 0, 0.24, FR);
  if (mull) vbox(g, -0.05, 0.05, -h / 2, h / 2, 0.02, 0.12, FR);
  if (sill) vbox(g, -w / 2 - 0.28, w / 2 + 0.28, -h / 2 - 0.26, -h / 2 - 0.1, 0, 0.42, FR);
  if (shutter) for (const s of [-1, 1]) vbox(g, s * (w / 2 + 0.2), s * (w / 2 + 0.2 + w * 0.42), -h / 2, h / 2, 0.02, 0.14, shutter);
  return g;
}
// 玄関ドア（へこんだ枠・取っ手）
function door(p, x, y, z, ry, w, h, C, FR) {
  const g = grp(p, x, y, z, ry);
  vbox(g, -w / 2, w / 2, 0, h, -0.02, 0.06, C);
  vbox(g, -w / 2 - 0.18, w / 2 + 0.18, h, h + 0.18, 0, 0.26, FR);
  vbox(g, -w / 2 - 0.18, -w / 2, 0, h, 0, 0.26, FR); vbox(g, w / 2, w / 2 + 0.18, 0, h, 0, 0.26, FR);
  vbox(g, w / 2 - 0.32, w / 2 - 0.18, h * 0.45, h * 0.5, 0.06, 0.16, 0xd8c070);
  vbox(g, -w / 2 + 0.2, w / 2 - 0.2, h * 0.62, h * 0.85, 0.05, 0.08, 'glass');
  return g;
}
// 切妻屋根：妻の三角（壁の色）＋厚みのある屋根板 2 枚＋棟＋軒のふち
function gable(p, x0, x1, z0, z1, y, rise, WALL, ROOF, oh = 0.9, FAS = null) {
  const zc = (z0 + z1) / 2, hd = (z1 - z0) / 2;
  const sh = new THREE.Shape(); sh.moveTo(z0, 0); sh.lineTo(z1, 0); sh.lineTo(zc, rise); sh.closePath();
  const tri = new THREE.Mesh(new THREE.ExtrudeGeometry(sh, { depth: x1 - x0, bevelEnabled: false }), M(WALL));
  tri.rotation.y = -Math.PI / 2; tri.position.set(x1, y, 0); tri.castShadow = tri.receiveShadow = true; p.add(tri);
  const a = Math.atan2(rise, hd), T = 0.4, len = Math.hypot(hd, rise) + oh / Math.cos(a);
  for (const s of [1, -1]) {
    const m = new THREE.Mesh(BOX, M(ROOF)); m.scale.set(x1 - x0 + 2 * oh, T, len);
    const ux = s * Math.cos(a), uy = -Math.sin(a); // 棟から軒への向き（z, y）
    const mid = len / 2 - 0.05;
    m.position.set((x0 + x1) / 2, y + rise + uy * mid + Math.cos(a) * T / 2 + 0.02, zc + ux * mid + s * Math.sin(a) * T / 2);
    m.rotation.x = s * a; m.castShadow = m.receiveShadow = true; p.add(m);
    if (FAS) { // 軒先のふち
      const ez = zc + ux * (len - 0.05), ey = y + rise + uy * (len - 0.05);
      vbox(p, x0 - oh, x1 + oh, ey - 0.25, ey + 0.2, ez - 0.12 * s - 0.1, ez - 0.12 * s + 0.1, FAS);
    }
  }
  vbox(p, x0 - oh - 0.1, x1 + oh + 0.1, y + rise + 0.25, y + rise + 0.65, zc - 0.35, zc + 0.35, FAS ?? ROOF);
  // 破風板（妻側の屋根のふち）
  if (FAS) for (const x of [x0 - oh, x1 + oh]) for (const s of [1, -1]) {
    const b = new THREE.Mesh(BOX, M(FAS)); b.scale.set(0.22, 0.45, len);
    const mid = len / 2 - 0.05;
    b.position.set(x + (x < x0 ? -0.11 : 0.11), y + rise - Math.sin(a) * mid + 0.1, zc + s * Math.cos(a) * mid);
    b.rotation.x = s * a; b.castShadow = true; p.add(b);
  }
}
// 手すり（a→b、高さ h、柱の間隔 sp）
function rail(p, ax, az, bx, bz, y, h, C, sp = 0.5, t = 0.06) {
  const len = Math.hypot(bx - ax, bz - az), n = Math.max(1, Math.round(len / sp));
  for (let k = 0; k <= n; k++) { const x = ax + (bx - ax) * k / n, z = az + (bz - az) * k / n; vbox(p, x - t, x + t, y, y + h, z - t, z + t, C); }
  vbox(p, Math.min(ax, bx) - 0.08, Math.max(ax, bx) + 0.08, y + h - 0.04, y + h + 0.1, Math.min(az, bz) - 0.08, Math.max(az, bz) + 0.08, C);
}
function planter(p, x, z, y, w, d) {
  vbox(p, x - w / 2, x + w / 2, y, y + 0.7, z - d / 2, z + d / 2, 0x8a5a34);
  vbox(p, x - w / 2 + 0.12, x + w / 2 - 0.12, y + 0.6, y + 0.72, z - d / 2 + 0.12, z + d / 2 - 0.12, 0x5a3e28);
  const n = Math.max(1, Math.round(w / 0.9));
  for (let i = 0; i < n; i++) {
    const s = new THREE.Mesh(new THREE.IcosahedronGeometry(0.42 + (i % 2) * 0.1, 0), M(i % 3 ? 0x4f8f3a : 0x6aa84a));
    s.position.set(x - w / 2 + (i + 0.5) * w / n, y + 1.0, z + ((i % 2) - 0.5) * 0.15); s.castShadow = true; p.add(s);
  }
}

// ---------- 案 A：3 階の低いマンション（木の外廊下・切妻屋根） ----------
export function makeAptA() {
  const G = new THREE.Group();
  const W = 20, D = 8, FH = 3.6, NF = 3, B = 0.5, H = B + FH * NF;
  const x0 = -W / 2, x1 = W / 2, z0 = -D / 2, z1 = D / 2;
  const PL = 0xeee3cc, WOOD = 0x8f6038, DK = 0x5e4026, STONE = 0xa29a8c, FR = 0x6e4a2c;
  vbox(G, x0 - 0.35, x1 + 0.35, 0, B, z0 - 0.35, z1 + 0.35, STONE);
  vbox(G, x0, x1, B, H, z0, z1, PL);
  // 木の柱と階の帯（小屋の丸太に合わせた色）
  for (const x of [x0, -W / 6, W / 6, x1]) for (const z of [z0, z1]) vbox(G, x - 0.28, x + 0.28, B, H, z - 0.28, z + 0.28, WOOD);
  for (let f = 1; f <= NF; f++) vbox(G, x0 - 0.2, x1 + 0.2, B + f * FH - 0.22, B + f * FH + 0.08, z0 - 0.2, z1 + 0.2, WOOD);
  // 前の外廊下（2・3 階）と、その下が 1 階のひさしになる
  const CD = 1.7, UN = 4, UW = W / UN;
  for (let f = 1; f < NF; f++) {
    const y = B + f * FH;
    vbox(G, x0 - 0.1, x1 + 2.6, y - 0.3, y, z1, z1 + CD, 0xbfb6a6);
    vbox(G, x0 - 0.1, x1 + 2.6, y - 0.42, y - 0.3, z1 + CD - 0.12, z1 + CD, WOOD);
    rail(G, x0 - 0.05, z1 + CD - 0.1, x1 + 2.55, z1 + CD - 0.1, y, 1.15, WOOD, 0.42);
    rail(G, x0 - 0.05, z1 + 0.1, x0 - 0.05, z1 + CD - 0.1, y, 1.15, WOOD, 0.42);
  }
  for (const x of [x0 + 0.1, 0, x1 + 2.45]) vbox(G, x - 0.18, x + 0.18, B, B + (NF - 1) * FH - 0.3, z1 + CD - 0.36, z1 + CD, WOOD);
  // 外階段（東のはし）
  // おり返し：外の列で手前から奥の踊り場へ、壁ぎわの列で手前へ戻ると上の階の廊下。段の両わきに側板（宙に浮かない）
  const SX0 = x1 + 0.2, SX1 = x1 + 2.6, SM = (SX0 + SX1) / 2, ZB = z0 + 1.2;
  const flight = (xa, xb, za, zb, ya, yb, railX) => {
    const n = 9, run = zb - za, L = Math.hypot(run, yb - ya), a = Math.atan2(yb - ya, Math.abs(run));
    for (let i = 0; i < n; i++) { const p = za + run * i / n, q = za + run * (i + 1) / n, y = ya + (yb - ya) * (i + 1) / n; vbox(G, xa + 0.1, xb - 0.1, y - 0.16, y, Math.min(p, q) - 0.03, Math.max(p, q) + 0.03, 0xa8a090); }
    const beam = (x, dy, h, t) => { const m = new THREE.Mesh(BOX, M(WOOD)); m.scale.set(t, h, L); m.position.set(x, (ya + yb) / 2 + dy, (za + zb) / 2); m.rotation.x = run > 0 ? -a : a; m.castShadow = m.receiveShadow = true; G.add(m); };
    for (const x of [xa + 0.06, xb - 0.06]) beam(x, -0.22, 0.42, 0.12);
    if (railX != null) { beam(railX, 1.05, 0.12, 0.14); for (let i = 1; i < n; i += 2) { const z = za + run * i / n, y = ya + (yb - ya) * i / n; vbox(G, railX - 0.05, railX + 0.05, y, y + 1.05, z - 0.05, z + 0.05, WOOD); } }
  };
  for (let f = 0; f < NF - 1; f++) {
    const yb = B + f * FH, ym = yb + FH / 2;
    flight(SM, SX1, z1 + 0.3, ZB, f ? yb : 0.1, ym, SX1 - 0.06);
    vbox(G, SX0, SX1, ym - 0.3, ym, z0 - 0.3, ZB, 0xbfb6a6); // 踊り場
    vbox(G, SX0, SX1, ym - 0.42, ym - 0.3, z0 - 0.3, z0 - 0.18, WOOD);
    rail(G, SX0, z0 - 0.24, SX1 - 0.05, z0 - 0.24, ym, 1.1, WOOD, 0.45);
    rail(G, SX1 - 0.06, z0 - 0.24, SX1 - 0.06, ZB, ym, 1.1, WOOD, 0.45);
    flight(SX0, SM, ZB, z1, ym, yb + FH, null);
  }
  for (const x of [SX0 + 0.15, SX1 - 0.15]) vbox(G, x - 0.15, x + 0.15, B, B + (NF - 2) * FH + FH / 2 - 0.3, z0 - 0.15, z0 + 0.15, WOOD);
  vbox(G, SX0, SX1, 0, 0.1, z0 - 0.5, z1 + CD + 0.2, STONE);
  // 部屋ごとのドア・小窓（前）、窓（後ろ・横）
  for (let f = 0; f < NF; f++) {
    const y = B + f * FH;
    for (let u = 0; u < UN; u++) {
      const cx = x0 + (u + 0.5) * UW;
      door(G, cx - 1.1, y + 0.02, z1, 0, 1.2, 2.5, 0x7a4e2e, FR);
      win(G, cx + 1.05, y + 1.9, z1, 0, 1.4, 1.3, FR, { mull: false });
      vbox(G, cx - 0.28, cx - 0.12, y + 2.2, y + 2.5, z1, z1 + 0.25, 0xf2d9a0); // 表札の明かり
      win(G, cx, y + 1.9, z0, Math.PI, 2.2, 1.6, FR, { shutter: 0x6b8a5a });
    }
    for (const s of [-1, 1]) win(G, s > 0 ? x1 : x0, y + 1.9, 0, s * Math.PI / 2, 1.5, 1.5, FR, { shutter: 0x6b8a5a });
  }
  gable(G, x0 - 0.3, x1 + 0.3, z0 - 0.3, z1 + 0.3, H, 3.0, PL, DK, 0.9, 0x4a3220);
  G.userData = { name: 'A：木の外廊下 3 階', rooms: UN * NF, size: [W + 3, D + CD], height: H + 3.6 };
  return G;
}

// ---------- 案 B：5 階・ベランダ付き（ふかい軒・中央の入口） ----------
export function makeAptB() {
  const G = new THREE.Group();
  const W = 18, D = 10, FH = 3.6, NF = 5, B = 0.6, H = B + FH * NF;
  const x0 = -W / 2, x1 = W / 2, z0 = -D / 2, z1 = D / 2;
  const WALL = 0xe8d9bd, BAND = 0xcdb894, WOOD = 0x8a5a34, STONE = 0x9c968a, FR = 0x5d4330, ROOF = 0x5e4026;
  vbox(G, x0 - 0.35, x1 + 0.35, 0, B, z0 - 0.35, z1 + 0.35, STONE);
  vbox(G, x0, x1, B, H, z0, z1, WALL);
  vbox(G, x0 - 0.05, x1 + 0.05, B, B + FH, z0 - 0.05, z1 + 0.05, 0xb88a64); // 1 階はレンガ色
  for (let f = 1; f <= NF; f++) vbox(G, x0 - 0.18, x1 + 0.18, B + f * FH - 0.2, B + f * FH + 0.12, z0 - 0.18, z1 + 0.18, BAND);
  for (const x of [x0, x1]) for (const z of [z0, z1]) vbox(G, x - 0.32, x + 0.32, B, H, z - 0.32, z + 0.32, BAND);
  const UN = 4, UW = W / UN;
  // ベランダ（2 階から上）：床板・腰の板・手すり・仕切り・大きな窓
  for (let f = 1; f < NF; f++) {
    const y = B + f * FH;
    for (let u = 0; u < UN; u++) {
      const a = x0 + u * UW + 0.25, b = x0 + (u + 1) * UW - 0.25, BD = 1.5;
      vbox(G, a, b, y - 0.25, y + 0.05, z1, z1 + BD, 0xd6ccb8);
      vbox(G, a, b, y + 0.05, y + 0.75, z1 + BD - 0.14, z1 + BD, WOOD);
      for (const xx of [a, b - 0.14]) vbox(G, xx, xx + 0.14, y + 0.05, y + 0.75, z1, z1 + BD, WOOD);
      rail(G, a + 0.07, z1 + BD - 0.07, b - 0.07, z1 + BD - 0.07, y + 0.75, 0.45, 0x3e3a36, 0.35, 0.03);
      win(G, (a + b) / 2, y + 1.45, z1, 0, UW - 1.6, 2.3, FR);
      vbox(G, b - 0.9, b - 0.3, y + 0.05, y + 0.75, z1 + 0.4, z1 + 0.9, 0x6aa84a); // 鉢植え
      if (u % 2 === 0) vbox(G, a + 0.3, a + 1.6, y + 1.9, y + 1.95, z1 + 0.6, z1 + 0.65, 0xffffff); // 物干し
    }
  }
  // 1 階：両わきに窓、まん中が入口（ガラス戸・ひさし・柱・ステップ）
  for (const u of [0, 3]) win(G, x0 + (u + 0.5) * UW, B + 1.8, z1, 0, 2.4, 1.6, FR, { shutter: 0x6b5a3a });
  for (const u of [1, 2]) win(G, x0 + (u + 0.5) * UW + (u === 1 ? -0.9 : 0.9), B + 1.8, z1, 0, 1.2, 1.6, FR);
  const EW = 4.2;
  vbox(G, -EW / 2, EW / 2, B, B + 2.9, z1 - 0.02, z1 + 0.04, 'glass');
  vbox(G, -0.06, 0.06, B, B + 2.9, z1, z1 + 0.12, FR);
  for (const x of [-EW / 2 - 0.2, EW / 2]) vbox(G, x, x + 0.2, B, B + 2.9, z1, z1 + 0.3, FR);
  vbox(G, -EW / 2 - 0.9, EW / 2 + 0.9, B + 3.0, B + 3.3, z1, z1 + 2.6, WOOD);
  vbox(G, -EW / 2 - 1.0, EW / 2 + 1.0, B + 3.3, B + 3.45, z1 - 0.05, z1 + 2.75, ROOF);
  for (const x of [-EW / 2 - 0.6, EW / 2 + 0.6]) vbox(G, x - 0.16, x + 0.16, 0, B + 3.0, z1 + 2.2, z1 + 2.5, WOOD);
  vbox(G, -EW / 2 - 1.0, EW / 2 + 1.0, 0, B, z1 + 0.3, z1 + 2.8, STONE);
  vbox(G, -EW / 2 - 0.6, EW / 2 + 0.6, 0, B * 0.5, z1 + 2.8, z1 + 3.5, STONE);
  // 横と後ろの窓
  for (let f = 0; f < NF; f++) {
    const y = B + f * FH + 1.8;
    for (const s of [-1, 1]) for (const zz of [-2.4, 2.4]) win(G, s > 0 ? x1 : x0, y, zz, s * Math.PI / 2, 1.3, 1.5, FR);
    for (let u = 0; u < UN; u++) win(G, x0 + (u + 0.5) * UW, y, z0, Math.PI, 1.8, 1.5, FR);
  }
  // 屋根：ふかい軒の寄棟っぽい低い屋根（軒の板＋上の低い切妻）
  vbox(G, x0 - 1.2, x1 + 1.2, H, H + 0.35, z0 - 1.2, z1 + 2.0, 0x4a3220);
  vbox(G, x0 - 1.25, x1 + 1.25, H - 0.25, H, z0 - 1.25, z1 + 2.05, BAND);
  gable(G, x0 - 0.2, x1 + 0.2, z0 - 0.4, z1 + 1.2, H + 0.35, 2.4, WALL, ROOF, 0.6, 0x4a3220);
  G.userData = { name: 'B：ベランダ付き 5 階', rooms: UN * (NF - 1) + 2, size: [W + 2.4, D + 3.5], height: H + 3.4 };
  return G;
}

// ---------- 案 C：7 階・屋上テラス（入口の大きいひさし・角のベランダ） ----------
export function makeAptC() {
  const G = new THREE.Group();
  const W = 14, D = 12, FH = 3.6, NF = 7, B = 0.6, H = B + FH * NF;
  const x0 = -W / 2, x1 = W / 2, z0 = -D / 2, z1 = D / 2;
  const WALL = 0xf1ede4, PIL = 0xc9b08a, BRICK = 0xa55c40, STONE = 0x9a958b, FR = 0x4f4a45, WOOD = 0x8a5a34;
  vbox(G, x0 - 0.4, x1 + 0.4, 0, B, z0 - 0.4, z1 + 0.4, STONE);
  vbox(G, x0, x1, B, H, z0, z1, WALL);
  vbox(G, x0 - 0.06, x1 + 0.06, B, B + FH, z0 - 0.06, z1 + 0.06, BRICK);
  // 縦の柱（前と横）と階の帯
  for (const x of [x0, -W / 6, W / 6, x1]) vbox(G, x - 0.35, x + 0.35, B, H, z1 - 0.1, z1 + 0.35, PIL);
  for (const z of [z0, 0, z1]) for (const x of [x0, x1]) vbox(G, x - 0.35, x + 0.35, B, H, z - 0.35, z + 0.35, PIL);
  for (let f = 1; f <= NF; f++) vbox(G, x0 - 0.2, x1 + 0.2, B + f * FH - 0.18, B + f * FH + 0.12, z0 - 0.2, z1 + 0.2, 0xd8d2c6);
  const cols = [x0 + W / 6, 0, x1 - W / 6];
  for (let f = 1; f < NF; f++) {
    const y = B + f * FH;
    cols.forEach((cx, i) => {
      if (i === 1) { // まん中：窓だけ（へこんだ縦長の窓 2 つ）
        win(G, cx - 1.0, y + 1.6, z1, 0, 1.2, 2.2, FR); win(G, cx + 1.0, y + 1.6, z1, 0, 1.2, 2.2, FR);
        return;
      }
      // 両わき：ベランダ（ガラスの手すり風・角を回りこむ）
      const a = cx - W / 6 + 0.35, b = cx + W / 6 - 0.35, BD = 1.4, Z = z1 + 0.35;
      vbox(G, a, b, y - 0.22, y + 0.06, Z, Z + BD, 0xdedad2);
      vbox(G, a, b, y - 0.34, y - 0.22, Z + BD - 0.12, Z + BD, 0x8d8780); // 床のふち
      vbox(G, a + 0.08, b - 0.08, y + 0.06, y + 1.05, Z + BD - 0.08, Z + BD - 0.04, 'glass');
      for (const ex of [a + 0.05, b - 0.05]) vbox(G, ex - 0.05, ex + 0.05, y + 0.06, y + 1.15, Z, Z + BD, FR);
      for (let k = 1; k < 4; k++) { const xx = a + (b - a) * k / 4; vbox(G, xx - 0.04, xx + 0.04, y + 0.06, y + 1.05, Z + BD - 0.1, Z + BD - 0.02, FR); }
      vbox(G, a, b, y + 1.05, y + 1.15, Z + BD - 0.12, Z + BD + 0.02, FR);
      win(G, cx, y + 1.5, z1 + 0.35, 0, W / 3 - 1.8, 2.4, FR, { sill: false });
    });
  }
  // 1 階の入口：大きなガラス・ひさし・柱・植えこみ
  vbox(G, -3.2, 3.2, B, B + 3.0, z1 - 0.02, z1 + 0.05, 'glass');
  for (const x of [-3.2, -1.1, 1.1, 3.2]) vbox(G, x - 0.1, x + 0.1, B, B + 3.0, z1, z1 + 0.18, FR);
  vbox(G, -4.4, 4.4, B + 3.1, B + 3.45, z1, z1 + 3.4, 0x3e3a36);
  vbox(G, -4.5, 4.5, B + 3.45, B + 3.6, z1 - 0.05, z1 + 3.5, 0x2e2b28);
  for (const x of [-4.0, 4.0]) vbox(G, x - 0.18, x + 0.18, 0, B + 3.1, z1 + 2.9, z1 + 3.25, FR);
  vbox(G, -4.6, 4.6, 0, B, z1 + 0.35, z1 + 3.6, STONE);
  for (const x of [x0 + 1.4, x1 - 1.4]) planter(G, x, z1 + 1.4, 0, 2.2, 1.2);
  for (const x of [x0 + W / 6 - 0.4, x1 - W / 6 + 0.4]) win(G, x, B + 1.8, z1, 0, 1.6, 1.6, FR);
  // 横と後ろの窓
  for (let f = 0; f < NF; f++) {
    const y = B + f * FH + 1.7;
    for (const s of [-1, 1]) for (const zz of [-3, 3]) win(G, s > 0 ? x1 : x0, y, zz, s * Math.PI / 2, 1.6, 1.6, FR);
    for (const xx of [-4, 0, 4]) win(G, xx, y, z0, Math.PI, 1.6, 1.6, FR);
  }
  // 屋上：ふち（2 段）・手すり・木のパーゴラ・植えこみ・階段室・水のタンク
  vbox(G, x0 - 0.45, x1 + 0.45, H, H + 0.4, z0 - 0.45, z1 + 0.45, PIL);
  const RT = H + 0.4;
  for (const [ax, az, bx, bz] of [[x0, z1, x1, z1], [x0, z0, x1, z0], [x0, z0, x0, z1], [x1, z0, x1, z1]]) {
    vbox(G, Math.min(ax, bx) - 0.3, Math.max(ax, bx) + 0.3, RT, RT + 0.6, Math.min(az, bz) - 0.3, Math.max(az, bz) + 0.3, WALL);
  }
  vbox(G, x0 + 0.05, x1 - 0.05, RT, RT + 0.12, z0 + 0.05, z1 - 0.05, 0xb5a58a); // 屋上の床
  rail(G, x0 - 0.1, z1 + 0.1, x1 + 0.1, z1 + 0.1, RT + 0.6, 0.6, FR, 0.6, 0.04);
  vbox(G, x0 + 0.6, x0 + 4.4, RT, RT + 3.2, z0 + 0.6, z0 + 4.2, WALL); // 階段室
  vbox(G, x0 + 0.4, x0 + 4.6, RT + 3.2, RT + 3.5, z0 + 0.4, z0 + 4.4, 0x5e4026);
  door(G, x0 + 2.5, RT + 0.12, z0 + 4.2, 0, 1.1, 2.3, 0x7a4e2e, FR);
  const tk = new THREE.Mesh(new THREE.CylinderGeometry(1.0, 1.0, 1.8, 14), M(0x8fa3ad)); tk.position.set(x1 - 1.8, RT + 1.4, z0 + 1.8); tk.castShadow = true; G.add(tk);
  for (const [dx, dz] of [[-0.6, -0.6], [0.6, -0.6], [-0.6, 0.6], [0.6, 0.6]]) vbox(G, x1 - 1.8 + dx - 0.07, x1 - 1.8 + dx + 0.07, RT + 0.12, RT + 0.5, z0 + 1.8 + dz - 0.07, z0 + 1.8 + dz + 0.07, FR);
  // パーゴラ（屋上の前半分）
  const PX0 = x0 + 1.2, PX1 = x1 - 1.2, PZ0 = 0.2, PZ1 = z1 - 1.0, PH = 2.7;
  for (const x of [PX0, PX1]) for (const z of [PZ0, PZ1]) vbox(G, x - 0.14, x + 0.14, RT + 0.12, RT + PH, z - 0.14, z + 0.14, WOOD);
  for (const z of [PZ0, PZ1]) vbox(G, PX0 - 0.3, PX1 + 0.3, RT + PH, RT + PH + 0.25, z - 0.12, z + 0.12, WOOD);
  for (let i = 0; i <= 8; i++) { const x = PX0 + (PX1 - PX0) * i / 8; vbox(G, x - 0.07, x + 0.07, RT + PH + 0.25, RT + PH + 0.42, PZ0 - 0.5, PZ1 + 0.5, WOOD); }
  for (const x of [-2, 2]) { vbox(G, x - 1.0, x + 1.0, RT + 0.12, RT + 0.55, 2.0, 2.8, WOOD); } // ベンチ
  planter(G, 0, z1 - 0.6, RT + 0.12, W - 3, 0.7);
  planter(G, x1 - 0.8, 1.5, RT + 0.12, 0.8, 3.0);
  G.userData = { name: 'C：屋上テラス 7 階', rooms: 6 * 6 + 2, size: [W + 1, D + 3.6], height: RT + 3.5 };
  return G;
}

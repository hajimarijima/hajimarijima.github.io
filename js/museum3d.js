// 博物館の 3D（町の画面 js/town.js）と、建設中の姿（ほかの建物でも使える）。
//   どれもボクセル（箱）の作り。箱どうしは面でぴったり接し、めり込み・すき間を作らない。光は上から（色の明るさを面ごとに変えて立体感）。
//   向き：ローカルの +z が正面（町の画面は建物を広場・拠点の方へ向ける）。
//   makeBuildSite(opts)：建設中（木の足場・半分の壁と骨組み・低い柵・材木と石の山・看板）。博物館の 150 人待ちと、
//     「何を建てる？」で決まって材料を集めている間の建物（state.plan）で使う
//   makeMuseum(opts)：できあがった博物館（柱の並ぶ正面・段々の屋根・正面の大きな水そうの窓。まん中にサメ）
import * as THREE from 'three';

const mats = {};
const mat = (c) => mats[c] || (mats[c] = new THREE.MeshLambertMaterial({ color: c }));
function box(w, h, d, color, x, y, z, parent) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), typeof color === 'object' ? color : mat(color));
  m.position.set(x, y, z); m.castShadow = true; m.receiveShadow = true;
  parent.add(m);
  return m;
}
const shade = (hex, f) => { const c = new THREE.Color(hex); c.multiplyScalar(f); return c.getHex(); };
const r2 = (v) => Math.round(v * 1000) / 1000;

// 看板の字（1 行ずつ。はばに合わせて字を小さくし、折り返さない）
export function fitLine(ctx, text, maxW, size, min = 18) {
  let s = size;
  for (; s > min; s -= 2) { ctx.font = `bold ${s}px "Hiragino Sans", "Noto Sans JP", "Yu Gothic", sans-serif`; if (ctx.measureText(text).width <= maxW) break; }
  ctx.font = `bold ${s}px "Hiragino Sans", "Noto Sans JP", "Yu Gothic", sans-serif`;
  return s;
}
function signTexture(title, sub, prog) {
  const cv = typeof document !== 'undefined' ? document.createElement('canvas') : null;
  if (!cv) return null;
  cv.width = 1024; cv.height = 360;
  const g = cv.getContext('2d');
  // 板（木目の帯）
  g.fillStyle = '#e9d3a2'; g.fillRect(0, 0, 1024, 360);
  for (let i = 0; i < 6; i++) { g.fillStyle = i % 2 ? '#e2c993' : '#ecd8ab'; g.fillRect(0, i * 60, 1024, 60); }
  g.fillStyle = '#5a3d1e'; g.textAlign = 'center'; g.textBaseline = 'middle';
  fitLine(g, title, 960, 92); g.fillText(title, 512, 96);
  if (sub) { fitLine(g, sub, 600, 84); g.fillText(sub, 512, 214); }
  if (prog != null) { // 進み具合の帯
    g.fillStyle = '#7a5a34'; g.fillRect(132, 284, 760, 44);
    g.fillStyle = '#f6ecd2'; g.fillRect(140, 292, 744, 28);
    g.fillStyle = '#6aa84f'; g.fillRect(140, 292, Math.round(744 * Math.max(0, Math.min(1, prog))), 28);
  }
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
}

// 建設中の姿。opts：{ w, d, h（できあがりの大きさ）, wall（壁の色）, prog（壁の高さ 0〜1。既定 0.5）, title, sub, signProg（看板の帯 0〜1）, seed }
//   返す Group の userData.sign：看板の板（町の画面が名札を出す時の目印）、userData.r：囲いの半径
export function makeBuildSite(opts = {}) {
  const W = Math.max(3, opts.w || 6), D = Math.max(3, opts.d || 5), H = Math.max(2, opts.h || 3.2);
  const prog = Math.max(0.15, Math.min(0.85, opts.prog ?? 0.5));
  const wallC = opts.wall ? new THREE.Color(opts.wall).getHex() : 0xd8cfbd;
  const wood = 0x9b6b3d, woodD = 0x7c5230, woodL = 0xb88752, stone = 0x9a9da2;
  const g = new THREE.Group();
  const F = 0.42; // 土台の高さ
  // ならした地面（土）・土台（石）
  const padW = W + 4.6, padD = D + 5.2;
  box(padW, 0.06, padD, 0xb59a72, 0, 0.03, 0.3, g).castShadow = false;
  box(W, F - 0.06, D, stone, 0, 0.06 + (F - 0.06) / 2, 0, g);
  box(W + 0.02, 0.06, D + 0.02, shade(stone, 1.12), 0, F - 0.03 + 0.001, 0, g); // 土台の上のふち（明るい）
  // 骨組み：柱（四すみと、長い辺のまん中）・上の梁
  const P = 0.3, top = F + H;
  const colsX = [-W / 2 + P / 2, W / 2 - P / 2], colsZ = [-D / 2 + P / 2, D / 2 - P / 2];
  for (const x of colsX) for (const z of colsZ) box(P, H, P, woodD, x, F + H / 2, z, g);
  box(P, H, P, woodD, 0, F + H / 2, -D / 2 + P / 2, g); // うしろの辺のまん中（正面のまん中は入口）
  for (const x of [-W / 2 + P / 2, W / 2 - P / 2]) box(P, H, P, woodD, x, F + H / 2, 0, g); // 短い辺のまん中
  // 梁（柱の上に載る。柱の外のふちにそろえる）
  box(W, 0.24, P, wood, 0, top + 0.12, -D / 2 + P / 2, g); box(W, 0.24, P, wood, 0, top + 0.12, D / 2 - P / 2, g);
  box(P, 0.24, D - 2 * P, wood, -W / 2 + P / 2, top + 0.12, 0, g); box(P, 0.24, D - 2 * P, wood, W / 2 - P / 2, top + 0.12, 0, g);
  // 屋根の骨（梁の上に 3 本。まだ屋根板はない）
  for (const x of [-W / 4, 0, W / 4]) box(0.2, 0.2, D, woodL, x, top + 0.24 + 0.1, 0, g);
  // 半分だけできた壁：柱と柱の間に石のような段（1 段ごとに少し色を変える）。正面のまん中は入口をあけて、上がまだの所は段々
  const wh = H * prog, rows = Math.max(2, Math.round(wh / 0.42)), rh = wh / rows;
  const span = (a, b, fixed, alongX, idx) => { // a〜b の間（柱の内側）に段を積む
    const L = b - a; if (L <= 0.05) return;
    for (let i = 0; i < rows; i++) {
      const cut = i >= rows - 2 ? (idx + i) % 3 === 0 ? 0.5 : 0 : 0; // いちばん上の 2 段は、ところどころ短い（積んでいるとちゅう）
      const LL = L * (1 - cut); if (LL <= 0.05) continue;
      const c = shade(wallC, i % 2 ? 0.93 : 1.03), y = F + rh * i + rh / 2, mid = a + LL / 2;
      if (alongX) box(LL, rh, 0.26, c, mid, y, fixed, g); else box(0.26, rh, LL, c, fixed, y, mid, g);
    }
  };
  const xa = -W / 2 + P, xb = W / 2 - P, gate = Math.min(1, W / 2 - P - 0.6);
  const zf = D / 2 - P / 2, zb = -D / 2 + P / 2;
  span(xa, -P / 2, zb, true, 0); span(P / 2, xb, zb, true, 1); // うしろ（まん中の柱の左右）
  span(xa, -gate, zf, true, 2); span(gate, xb, zf, true, 3); // 正面（まん中は入口）
  span(-D / 2 + P, -P / 2, -W / 2 + P / 2, false, 4); span(P / 2, D / 2 - P, -W / 2 + P / 2, false, 5); // 左
  span(-D / 2 + P, -P / 2, W / 2 - P / 2, false, 6); span(P / 2, D / 2 - P, W / 2 - P / 2, false, 7); // 右
  // 入口の枠（壁のはしに接する左右の柱と、その上に載る横木）
  const dh = H * 0.72;
  box(0.22, dh, 0.3, woodD, -gate + 0.11, F + dh / 2, zf, g); box(0.22, dh, 0.3, woodD, gate - 0.11, F + dh / 2, zf, g);
  box(gate * 2, 0.2, 0.3, wood, 0, F + dh + 0.1, zf, g);
  // 足場：建物のまわり 0.9 はなれた所に支柱、2 段の横木、その上に歩み板
  const so = 0.9, sw = W / 2 + so, sd = D / 2 + so, sh = top + 0.9, pole = 0.14;
  const nx = Math.max(2, Math.round((sw * 2) / 2.6)), nz = Math.max(2, Math.round((sd * 2) / 2.6));
  const polesX = Array.from({ length: nx + 1 }, (_, i) => -sw + (i * 2 * sw) / nx), polesZ = Array.from({ length: nz + 1 }, (_, i) => -sd + (i * 2 * sd) / nz);
  const poleAt = new Set();
  const addPole = (x, z) => { const k = r2(x) + ',' + r2(z); if (poleAt.has(k)) return; poleAt.add(k); box(pole, sh, pole, 0x8a5a33, x, sh / 2, z, g); };
  for (const x of polesX) { addPole(x, -sd); addPole(x, sd); }
  for (const z of polesZ) { addPole(-sw, z); addPole(sw, z); }
  const levels = [Math.min(top - 0.6, F + 1.5), top - 0.05].filter((y, i, a) => i === 0 || y - a[0] > 0.8);
  for (const y of levels) {
    // 横木（支柱の内側に接する：支柱の中心から半分ずらす）
    const lw = 0.12;
    box(sw * 2 + pole, lw, lw, 0x8a5a33, 0, y, -sd + pole / 2 + lw / 2, g); box(sw * 2 + pole, lw, lw, 0x8a5a33, 0, y, sd - pole / 2 - lw / 2, g);
    box(lw, lw, sd * 2 - pole - 2 * lw, 0x8a5a33, -sw + pole / 2 + lw / 2, y, 0, g); box(lw, lw, sd * 2 - pole - 2 * lw, 0x8a5a33, sw - pole / 2 - lw / 2, y, 0, g);
    // 歩み板（横木の上に載る。建物の壁と支柱の間）
    const pt = 0.07, py = y + lw / 2 + pt / 2, inner = so - pole / 2 - lw;
    box(sw * 2 - pole, pt, inner, woodL, 0, py, -sd + pole / 2 + inner / 2, g); box(sw * 2 - pole, pt, inner, woodL, 0, py, sd - pole / 2 - inner / 2, g);
    box(inner, pt, sd * 2 - pole - 2 * inner, shade(woodL, 0.94), -sw + pole / 2 + inner / 2, py, 0, g); box(inner, pt, sd * 2 - pole - 2 * inner, shade(woodL, 0.94), sw - pole / 2 - inner / 2, py, 0, g);
  }
  // 筋かい（正面と左右に 1 本ずつ。両はしは支柱にふれる）
  const brace = (x0, z0, x1, z1, y0, y1) => {
    const L = Math.hypot(x1 - x0, z1 - z0, y1 - y0), m = box(0.08, L, 0.08, woodD, (x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2, g);
    m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(x1 - x0, y1 - y0, z1 - z0).normalize());
  };
  brace(polesX[0], -sd - pole / 2 - 0.04, polesX[1], -sd - pole / 2 - 0.04, 0.2, levels[0]);
  brace(-sw - pole / 2 - 0.04, polesZ[0], -sw - pole / 2 - 0.04, polesZ[1], 0.2, levels[0]);
  brace(sw + pole / 2 + 0.04, polesZ[nz], sw + pole / 2 + 0.04, polesZ[nz - 1], 0.2, levels[0]);
  // 低い柵（ならした地面のふち。正面のまん中はあける）
  const fw = padW / 2 - 0.25, fd0 = -padD / 2 + 0.3 + 0.25, fd1 = padD / 2 + 0.3 - 0.25, fh = 0.7, fp = 0.12;
  const fence = (x0, z0, x1, z1) => {
    const L = Math.hypot(x1 - x0, z1 - z0), n = Math.max(1, Math.round(L / 1.3)), ax = (x1 - x0) / L, az = (z1 - z0) / L;
    for (let i = 0; i <= n; i++) box(fp, fh, fp, woodD, x0 + ((x1 - x0) * i) / n, fh / 2 + 0.06, z0 + ((z1 - z0) * i) / n, g);
    for (const y of [0.3, 0.58]) box(Math.abs(ax) > 0.5 ? L : 0.07, 0.08, Math.abs(az) > 0.5 ? L : 0.07, wood, (x0 + x1) / 2, y + 0.06, (z0 + z1) / 2, g); // 横木は柱の穴に通す
  };
  fence(-fw, fd0, fw, fd0); fence(-fw, fd0, -fw, fd1); fence(fw, fd0, fw, fd1);
  fence(-fw, fd1, -1.6, fd1); fence(1.6, fd1, fw, fd1);
  // 材木の山（井桁に積む：段ごとに向きを変え、下の段の上にぴったり載せる）・石の山（下の段の上に小さく）
  const lx = -W / 2 - 0.2, lz = D / 2 + 1.75, lt = 0.2;
  for (let k = 0; k < 4; k++) for (let i = 0; i < 3; i++) {
    const y = 0.06 + lt / 2 + k * lt, o = (i - 1) * 0.42, c = shade(woodL, k % 2 ? 0.9 : 1.04);
    if (k % 2) box(0.3, lt, 1.2, c, lx + o, y, lz, g); else box(1.2, lt, 0.3, c, lx, y, lz + o, g);
  }
  // 石の山：右の足場と柵の間（下に 2×3 個、その上に 2 個。上の石は下の石の上にぴったり載る）
  const stx = W / 2 + 1.45, s0 = 0.4;
  for (let j = 0; j < 3; j++) for (let i = 0; i < 2; i++) box(s0, s0, s0, shade(stone, 0.9 + ((i + j) % 3) * 0.06), stx + (i - 0.5) * s0, 0.06 + s0 / 2, (j - 1) * s0, g);
  for (let j = 0; j < 2; j++) box(s0, s0, s0, shade(stone, 1.05 - j * 0.08), stx, 0.06 + s0 * 1.5, (j - 0.5) * s0, g);
  // 看板（入口の右手前。2 本の脚の上に板。字は 1 行ずつ）
  const bw = 3.4, bh = 1.2, bx = Math.min(2.9, fw - bw / 2 - 0.15), bz = padD / 2 + 0.3 - 0.9, by = 1.25;
  for (const sx of [-1, 1]) box(0.14, by + bh / 2, 0.14, woodD, bx + sx * (bw / 2 - 0.25), (by + bh / 2) / 2 + 0.06, bz - 0.12, g);
  box(bw + 0.16, bh + 0.16, 0.1, woodD, bx, by + 0.06, bz - 0.12 + 0.07 + 0.05, g); // 板のふち
  const tex = signTexture(opts.title || '建設中', opts.sub || '', opts.signProg ?? null);
  const face = box(bw, bh, 0.04, tex ? new THREE.MeshLambertMaterial({ map: tex }) : mat(0xe9d3a2), bx, by + 0.06, bz - 0.12 + 0.07 + 0.1 + 0.02, g);
  face.castShadow = false;
  g.userData.sign = face; g.userData.r = Math.hypot(padW, padD) / 2;
  return g;
}

// できあがった博物館。opts：{ center: 水そうのまん中の物（あれば大きなサメ）, fish: 並んでいる魚の数 }
export const MUSEUM_SIZE = { w: 8.4, d: 6.6, h: 3.4 };
export function makeMuseum(opts = {}) {
  const { w: W, d: D, h: H } = MUSEUM_SIZE;
  const g = new THREE.Group();
  const stone = 0xbdb6a8, wall = 0xefe6d2, trim = 0xd8ccb2, roof = 0x6f7f8f, gold = 0xd6a93a;
  // 段の土台（下の段の上に次の段がぴったり載る）
  box(W + 0.8, 0.3, D + 0.8, shade(stone, 0.9), 0, 0.15, 0, g);
  box(W + 0.4, 0.3, D + 0.4, stone, 0, 0.45, 0, g);
  const F = 0.6;
  // 正面の階段（下の段の前の面に接する）
  box(3.2, 0.3, 0.5, shade(stone, 0.95), 0, 0.15, D / 2 + 0.4 + 0.25, g);
  box(3.2, 0.15, 0.25, shade(stone, 1.05), 0, 0.3 + 0.075, D / 2 + 0.4 + 0.125, g);
  // 本体（正面の柱の列のぶん、うしろに下げる）
  const bd = D - 1.6, bz = -D / 2 + bd / 2, front = bz + bd / 2;
  box(W, H, bd, wall, 0, F + H / 2, bz, g);
  // 壁の下と上の帯（少し出して影ができるように）
  box(W + 0.06, 0.24, bd + 0.06, trim, 0, F + 0.12, bz, g);
  // 柱（5 本）：台・柱・頭
  const cz = D / 2 - 0.5;
  for (let i = 0; i < 5; i++) {
    const x = -W / 2 + 0.5 + (i * (W - 1)) / 4;
    box(0.62, 0.2, 0.62, trim, x, F + 0.1, cz, g);
    box(0.42, H - 0.4, 0.42, 0xf6f0e2, x, F + 0.2 + (H - 0.4) / 2, cz, g);
    box(0.62, 0.2, 0.62, trim, x, F + H - 0.1, cz, g);
  }
  // 梁の帯（本体と柱の上に載る）・段々の屋根（正面から見ると三角）
  box(W + 0.3, 0.5, D + 0.3, trim, 0, F + H + 0.25, 0, g);
  box(W + 0.36, 0.08, D + 0.36, shade(trim, 0.85), 0, F + H + 0.04, 0, g);
  const rt = F + H + 0.5;
  for (let k = 0; k < 4; k++) {
    const ww = (W + 0.3) * (1 - (k + 1) / 5.2), hh = 0.34;
    box(ww, hh, D + 0.3, shade(roof, 1 - k * 0.05), 0, rt + hh / 2 + k * hh, 0, g);
    box(ww + 0.001, hh, 0.06, shade(trim, 1.02), 0, rt + hh / 2 + k * hh, (D + 0.3) / 2 + 0.03, g); // 正面の三角の面（明るい）
  }
  // 正面の大きな水そうの窓：枠（4 本）・ガラス（青。夜は少し光る）・中の魚
  const tw = 3.2, th = 2.0, ty = F + 0.5 + th / 2;
  const glass = new THREE.MeshLambertMaterial({ color: 0x6fc3e0, emissive: 0x0b3a52 });
  box(tw, th, 0.04, glass, 0, ty, front + 0.02, g);
  box(tw + 0.32, 0.16, 0.16, 0x5d6b78, 0, ty + th / 2 + 0.08, front + 0.08, g); box(tw + 0.32, 0.16, 0.16, 0x5d6b78, 0, ty - th / 2 - 0.08, front + 0.08, g);
  box(0.16, th, 0.16, 0x5d6b78, -tw / 2 - 0.08, ty, front + 0.08, g); box(0.16, th, 0.16, 0x5d6b78, tw / 2 + 0.08, ty, front + 0.08, g);
  box(tw, 0.18, 0.06, 0xe2cf98, 0, ty - th / 2 + 0.09, front + 0.07, g); // 底の砂
  const fishG = new THREE.Group(); fishG.position.set(0, ty, front + 0.07); g.add(fishG);
  if (opts.center) { // まん中の大きなサメ（体・背びれ・尾びれ・白いお腹）
    box(1.3, 0.36, 0.05, 0x6d7f8f, 0, 0.08, 0, fishG); box(1.0, 0.12, 0.05, 0xe9eef2, 0.05, -0.16, 0, fishG);
    box(0.22, 0.26, 0.05, 0x5b6c7b, -0.05, 0.38, 0, fishG); box(0.18, 0.4, 0.05, 0x5b6c7b, -0.74, 0.1, 0, fishG);
    box(0.06, 0.06, 0.055, 0x1b2330, 0.5, 0.14, 0, fishG);
  }
  const nf = Math.max(0, Math.min(8, opts.fish || 0)), cols = [0xf0a040, 0xe0e070, 0x9fd0ff, 0xf07a7a, 0xb0f090];
  for (let i = 0; i < nf; i++) { const x = -1.25 + (i % 4) * 0.8 + (i > 3 ? 0.4 : 0), y = i > 3 ? -0.5 : 0.6; box(0.32, 0.14, 0.05, cols[i % cols.length], x, y, 0, fishG); box(0.08, 0.16, 0.05, shade(cols[i % cols.length], 0.8), x - 0.2, y, 0, fishG); }
  g.userData.fish = fishG;
  // 入口（右）と金の札（左）
  box(1.1, 2.1, 0.06, 0x6b4a2e, 2.9, F + 1.05, front + 0.03, g);
  box(1.3, 0.12, 0.1, trim, 2.9, F + 2.16, front + 0.05, g);
  box(1.4, 0.5, 0.06, gold, -2.9, F + 1.9, front + 0.03, g);
  // 横の窓（左右に 2 つずつ）
  for (const sx of [-1, 1]) for (const z of [bz - bd / 4, bz + bd / 4]) box(0.06, 1.0, 0.9, glass, sx * (W / 2 + 0.03), F + 1.9, z, g);
  g.userData.tankPos = new THREE.Vector3(0, ty + th / 2 + 0.6, front + 0.3);
  return g;
}

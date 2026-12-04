// 野菜畑（テスト。config.farming.garden）の 3D：6 つの区画・野菜（にんじん・かぶ・じゃがいも・トマト・かぼちゃ）・柵・かかし・水がめ・直売所と、
// 畑の係が 耕す（くわを振り上げて振り下ろす・土が跳ねる）・種をまく（手からぱらぱら）・水やり（じょうろ・水の粒・土が濃くなる）・
// 収穫（引っこ抜く・持ち上げる・かごに入れる）をする動き。
//   区画の段階は js/workshop.js の vegStage（まいた日から何日たったか）で決める。きょうの係の仕事は world.garden.log（tools/garden.js）の時刻に見せる。
//   町の本体（town.js）は updatePerson の始めに window.TOWN.gardenStep を呼ぶ。true を返すと、その人は町の本体では動かさない。
//   道具・手が地面や野菜を突き抜けないよう、体ごとの手の届く所・くわの刃の届く所を、その人の模型で測ってから立つ所を決める。
//   歩く時は進む向きを向いてから進む（横歩き・後ろ歩きはしない）。畑の中は柵の内側の通り道（前・まん中・うしろの 3 本と左右）だけを歩く。
import * as THREE from 'three';
import { box, mat, rnd, shade } from './world3d.js';
import { animate, holdCan } from './character.js';
import { gardenCfg, vegStage, dayNo } from './workshop.js';

const PX = 1 / 16;
// ---------- 形の決まり（畑の中の座標。+z が門＝前） ----------
export const GL = {
  FX: 6.1, FZ: 4.7, // 柵（半分）
  PW: 2.6, PD: 2.0, COLS: [-3.1, 0, 3.1], ROWS: [2.0, -2.0], // 区画（g0〜g2 が前の段、g3〜g5 がうしろの段）
  RZ: 0.48, CX: [-0.8, 0, 0.8], // うね（区画の中の z）と株（x）
  LANE: { front: 4.15, mid: 0, back: -4.15, side: 5.25 }, GATE: 1.1,
  SOIL_TOP: 0.34, // うねの上の高さ
};
const DAY_H = [6.5, 17.5]; // 係が畑にいる時間
const SPEED = 1.5, WORK_SPEED = 1.1;
export const plotLocal = (i) => ({ x: GL.COLS[i % 3], z: GL.ROWS[Math.floor(i / 3)] });
const T = () => window.TOWN || {};

// ---------- 色（明・中・暗で立体に） ----------
const C = {
  soil: 0x7a5636, soilD: 0x5a3c22, soilL: 0x94704a, wet: 0x4e331c, wetD: 0x3a2614, wetL: 0x5e4026,
  board: 0x8a5e36, boardL: 0xa8784a, boardD: 0x6a4626, grass: 0x6aa84a, grassL: 0x86c45c, grassD: 0x4f8a36,
  leaf: 0x4f9a3a, leafL: 0x6cbc4c, leafD: 0x3a7a2a, stem: 0x5a8a34,
};
const M = new Map();
const lam = (c, extra) => { const k = c + (extra ? JSON.stringify(extra) : ''); if (!M.has(k)) M.set(k, new THREE.MeshLambertMaterial({ color: c, ...(extra || {}) })); return M.get(k); };
const bx = (w, h, d, c, x, y, z, parent, cast = true) => { const m = box(w, h, d, typeof c === 'object' ? c : lam(c), x, y, z, parent); m.castShadow = cast; return m; };

// ---------- 野菜の模型（株ごと。原点は土の上、+y が上） ----------
// st：'seed' | 'sprout' | 'grow' | 'ripe'、k：0..1。返す group の userData：{ sway（ゆれの大きさ）, veg（抜いた時に手に持つ部分）, top（てっぺんの高さ） }
function leafFan(g, n, h, w, colors, spread = 0.42, ph = 0) {
  for (let i = 0; i < n; i++) {
    const a = ph + (i / n) * Math.PI * 2, f = new THREE.Group(); f.rotation.y = a; g.add(f);
    const tilt = new THREE.Group(); tilt.rotation.z = spread * (0.8 + 0.4 * ((i * 7) % 3) / 2); f.add(tilt);
    bx(w, h, 0.05, colors[i % colors.length], 0, h / 2, 0, tilt);
    bx(w * 0.7, h * 0.35, 0.06, shade(colors[i % colors.length], 1.18), 0, h * 0.82, 0, tilt, false); // 葉先は明るく
  }
}
export function makePlant(crop, st, k = 1, seed = 1) {
  const g = new THREE.Group(), R = rnd(crop + st + seed);
  g.userData = { sway: 0.05, veg: null, top: 0.1, crop, st };
  if (st === 'seed') { // まいたばかり：土のくぼみと、少しのぞく種
    bx(0.14, 0.02, 0.14, C.soilD, 0, 0.005, 0, g, false);
    for (let i = 0; i < 3; i++) bx(0.035, 0.03, 0.035, 0xe8d8a8, (R() - 0.5) * 0.08, 0.02, (R() - 0.5) * 0.08, g, false);
    g.userData.sway = 0; return g;
  }
  if (st === 'sprout') { // 芽：細い茎と、ふた葉
    const s = 0.6 + 0.4 * k;
    bx(0.03, 0.16 * s, 0.03, C.stem, 0, 0.08 * s, 0, g);
    for (const sg of [1, -1]) { const l = bx(0.12 * s, 0.025, 0.07 * s, sg > 0 ? C.leafL : C.leaf, sg * 0.06 * s, 0.17 * s, 0, g); l.rotation.z = sg * 0.35; }
    g.userData.sway = 0.09; g.userData.top = 0.2 * s; return g;
  }
  const ripe = st === 'ripe', kk = ripe ? 1 : 0.35 + 0.65 * k;
  if (crop === 'carrot') {
    const h = 0.18 + 0.36 * kk;
    leafFan(g, 5, h, 0.07, [C.leaf, C.leafD, C.leafL], 0.38, R());
    for (let i = 0; i < 4; i++) bx(0.05, 0.05, 0.05, C.leafL, (R() - 0.5) * 0.22, h * (0.7 + R() * 0.3), (R() - 0.5) * 0.22, g, false); // 細かい葉
    const veg = new THREE.Group(); g.add(veg); veg.userData.part = 'carrot';
    const sz = ripe ? 1 : 0.5 + 0.4 * k, col = ripe ? 0xe8742a : 0xd89048;
    [[0.17, 0.12, 0], [0.14, 0.14, -0.13], [0.1, 0.14, -0.27], [0.06, 0.12, -0.4], [0.03, 0.08, -0.5]].forEach(([w, hh, y], i) => { bx(w * sz, hh * sz, w * sz, i % 2 ? shade(col, 0.9) : col, 0, (y + 0.02) * sz, 0, veg); });
    bx(0.12 * sz, 0.03, 0.12 * sz, shade(col, 1.2), -0.015, 0.075 * sz, -0.015, veg, false); // 肩の光
    g.userData.veg = veg; g.userData.top = h;
  } else if (crop === 'turnip') {
    const h = 0.2 + 0.36 * kk;
    for (let i = 0; i < 4; i++) { // 丸い大きな葉
      const f = new THREE.Group(); f.rotation.y = R() * 0.5 + i * Math.PI / 2; g.add(f);
      const t = new THREE.Group(); t.rotation.z = 0.45; f.add(t);
      bx(0.035, h, 0.035, C.stem, 0, h / 2, 0, t);
      bx(0.2, h * 0.55, 0.05, i % 2 ? C.leaf : C.leafD, 0, h * 0.72, 0, t); bx(0.14, h * 0.25, 0.06, C.leafL, 0, h * 0.86, 0, t, false);
    }
    const veg = new THREE.Group(); g.add(veg); veg.userData.part = 'turnip';
    const sz = ripe ? 1 : 0.45 + 0.45 * k;
    bx(0.3 * sz, 0.22 * sz, 0.3 * sz, 0xf2efe6, 0, -0.02 * sz, 0, veg); // 白いかぶ
    bx(0.22 * sz, 0.08 * sz, 0.22 * sz, 0xdcd8cc, 0, -0.16 * sz, 0, veg); bx(0.04, 0.12 * sz, 0.04, 0xd8d2c2, 0, -0.26 * sz, 0, veg); // 下の細い根
    bx(0.31 * sz, 0.09 * sz, 0.31 * sz, 0xa45aa6, 0, 0.09 * sz, 0, veg); bx(0.2 * sz, 0.03, 0.2 * sz, 0xc07ac0, -0.02, 0.14 * sz, -0.02, veg, false); // 上の紫と光
    g.userData.veg = veg; g.userData.top = h;
  } else if (crop === 'potato') {
    const h = 0.3 + 0.5 * kk;
    bx(0.05, h, 0.05, C.stem, 0, h / 2, 0, g);
    for (let i = 0; i < 7; i++) { const a = i * 2.4 + R(), r = 0.1 + R() * 0.14, y = h * (0.35 + 0.65 * (i / 7)); bx(0.2, 0.12, 0.2, [C.leaf, C.leafD, C.leafL][i % 3], Math.cos(a) * r, y, Math.sin(a) * r, g); bx(0.14, 0.03, 0.14, shade(C.leafL, 1.1), Math.cos(a) * r - 0.02, y + 0.07, Math.sin(a) * r - 0.02, g, false); }
    if (ripe) for (let i = 0; i < 3; i++) { const a = i * 2.1 + 0.4; bx(0.07, 0.05, 0.07, 0xf4f0f8, Math.cos(a) * 0.14, h + 0.04, Math.sin(a) * 0.14, g, false); bx(0.03, 0.03, 0.03, 0xf2d040, Math.cos(a) * 0.14, h + 0.07, Math.sin(a) * 0.14, g, false); } // 白い花
    const veg = new THREE.Group(); g.add(veg); veg.userData.part = 'potato';
    if (ripe || k > 0.6) [[-0.12, -0.12, 0.04], [0.1, -0.16, -0.05], [0.02, -0.26, 0.08]].forEach(([x, y, z], i) => { bx(0.15, 0.12, 0.13, i % 2 ? 0xb88a50 : 0xc49a5a, x, y, z, veg); bx(0.08, 0.03, 0.07, 0xd8b478, x - 0.02, y + 0.06, z - 0.02, veg, false); });
    g.userData.veg = veg; g.userData.top = h + 0.06;
  } else if (crop === 'tomato') {
    const h = 0.4 + 0.95 * kk;
    bx(0.05, h + 0.25, 0.05, 0x9b6b3d, 0.13, (h + 0.25) / 2, -0.05, g); bx(0.055, 0.04, 0.055, 0xb8864e, 0.13, h + 0.25, -0.05, g, false); // 支柱
    for (let i = 0; i < 4; i++) bx(0.045, h / 4 + 0.02, 0.045, C.stem, Math.sin(i * 1.7) * 0.04, h / 8 + i * h / 4, 0, g); // 茎（少しくねる）
    for (let i = 0; i < 6; i++) { const y = h * (0.25 + 0.12 * i), sg = i % 2 ? 1 : -1; const l = bx(0.26, 0.04, 0.12, [C.leaf, C.leafD][i % 2], sg * 0.12, y, (i % 3 - 1) * 0.05, g); l.rotation.z = sg * -0.3; bx(0.12, 0.03, 0.1, C.leafL, sg * 0.15, y + 0.03, (i % 3 - 1) * 0.05, g, false); }
    const veg = new THREE.Group(); g.add(veg); veg.userData.part = 'tomato';
    if (k > 0.3 || ripe) [[-0.1, 0.45, 0.1], [0.08, 0.6, 0.12], [-0.06, 0.78, -0.1], [0.1, 0.36, -0.08]].forEach(([x, y, z], i) => {
      const c = ripe ? (i === 3 ? 0xe07a2a : 0xd8382c) : 0x7cb04a, s = ripe ? 1 : 0.7;
      bx(0.17 * s, 0.15 * s, 0.17 * s, c, x, y * h / 1.35, z, veg); bx(0.08 * s, 0.04, 0.08 * s, shade(c, 1.3), x - 0.03, (y * h / 1.35) + 0.07 * s, z - 0.03, veg, false); bx(0.07, 0.03, 0.07, 0x3a7a2a, x, (y * h / 1.35) + 0.09 * s, z, veg, false);
    });
    g.userData.veg = veg; g.userData.top = h + 0.25; g.userData.sway = 0.035;
  } else { // pumpkin
    const sz = ripe ? 1 : 0.3 + 0.6 * k;
    for (let i = 0; i < 5; i++) { const a = i * 1.3 + R(), r = 0.22 + R() * 0.12; const l = bx(0.3, 0.05, 0.3, [C.leaf, C.leafD, C.leafL][i % 3], Math.cos(a) * r, 0.06 + (i % 2) * 0.04, Math.sin(a) * r, g); l.rotation.y = a; bx(0.04, 0.1, 0.04, C.stem, Math.cos(a) * r * 0.5, 0.05, Math.sin(a) * r * 0.5, g, false); }
    const veg = new THREE.Group(); g.add(veg); veg.userData.part = 'pumpkin'; veg.position.set(0.06, 0, 0.02);
    const col = ripe ? 0xe8822a : 0x8aa848, w = 0.52 * sz, hh = 0.36 * sz;
    bx(w, hh, w * 0.92, col, 0, hh / 2, 0, veg);
    for (const [x, z] of [[w * 0.36, 0], [-w * 0.36, 0], [0, w * 0.33], [0, -w * 0.33]]) bx(Math.abs(x) > 0 ? w * 0.18 : w * 0.85, hh * 1.04, Math.abs(z) > 0 ? w * 0.18 : w * 0.85, shade(col, x > 0 || z > 0 ? 1.12 : 0.82), x, hh / 2, z, veg); // うね（明るい面・暗い面）
    bx(w * 0.4, 0.03, w * 0.4, shade(col, 1.25), -w * 0.1, hh + 0.01, -w * 0.1, veg, false);
    bx(0.06, 0.12 * sz + 0.04, 0.06, 0x6a5a2a, 0, hh + 0.05, 0, veg); // へた
    g.userData.veg = veg; g.userData.top = hh + 0.15; g.userData.sway = 0.02;
  }
  return g;
}

// ---------- 区画 ----------
function makePlot(i) {
  const root = new THREE.Group(), pl = plotLocal(i);
  root.position.set(pl.x, 0, pl.z);
  const mats = { base: new THREE.MeshLambertMaterial({ color: C.soilD }), ridge: new THREE.MeshLambertMaterial({ color: C.soil }), top: new THREE.MeshLambertMaterial({ color: C.soilL }) };
  bx(GL.PW - 0.1, 0.2, GL.PD - 0.1, mats.base, 0, 0.1, 0, root);
  // 木のわく（前後は長い板・左右は短い板。角は重ならない）
  for (const s of [1, -1]) { bx(GL.PW, 0.26, 0.08, C.board, 0, 0.13, s * (GL.PD / 2 - 0.04), root); bx(GL.PW, 0.03, 0.09, C.boardL, 0, 0.27, s * (GL.PD / 2 - 0.04), root, false); bx(0.08, 0.26, GL.PD - 0.16, C.boardD, s * (GL.PW / 2 - 0.04), 0.13, 0, root); }
  const cells = [0, 1].map((r) => [0, 1, 2].map((c) => {
    const g = new THREE.Group(); g.position.set(GL.CX[c], 0, (r ? 1 : -1) * GL.RZ); root.add(g);
    return { r, c, g, ground: null, plant: null, st: null, crop: null, k: 0, pulled: false };
  }));
  return { i, root, mats, cells, wet: 0, wetGoal: 0 };
}
function setGround(cell, st, mats) {
  if (cell.ground) { cell.g.remove(cell.ground); cell.ground = null; }
  const g = new THREE.Group();
  if (st === 'grass') { // 耕す前：草のかたまり
    bx(0.8, 0.08, 0.9, C.grass, 0, 0.24, 0, g); bx(0.7, 0.02, 0.6, C.grassL, -0.03, 0.29, -0.05, g, false);
    for (let k = 0; k < 4; k++) bx(0.05, 0.12, 0.05, k % 2 ? C.grassD : C.grassL, -0.28 + k * 0.19, 0.33, (k % 2 ? 0.2 : -0.18), g, false);
  } else { // うね（土を盛った列）
    bx(0.8, 0.14, 0.62, mats.ridge, 0, 0.27, 0, g); bx(0.78, 0.02, 0.4, mats.top, 0, 0.345, 0, g, false);
  }
  cell.g.add(g); cell.ground = g;
}
function setCell(P, cell, st, crop, k) {
  const gst = st === 'grass' ? 'grass' : 'soil';
  if (!cell.ground || cell.ground.userData.k !== gst) { setGround(cell, st, P.mats); cell.ground.userData.k = gst; }
  const want = ['seed', 'sprout', 'grow', 'ripe'].includes(st) ? st + ':' + crop + ':' + (st === 'grow' ? Math.round(k * 4) : 0) : '';
  if (cell.key === want) return;
  if (cell.plant) { cell.g.remove(cell.plant); cell.plant = null; }
  cell.key = want; cell.st = st; cell.crop = crop; cell.k = k; cell.pulled = false;
  if (!want) return;
  const pl = makePlant(crop, st, k, P.i * 7 + cell.r * 3 + cell.c);
  pl.position.y = GL.SOIL_TOP; pl.rotation.y = (P.i * 3 + cell.c * 5 + cell.r) % 4 * 0.4;
  pl.userData.ph = (P.i * 1.7 + cell.c * 0.9 + cell.r * 2.3);
  cell.g.add(pl); cell.plant = pl;
}

// ---------- 柵・かかし・水がめ・道具かけ ----------
function makeFence(g) {
  const { FX, FZ, GATE } = GL, post = (x, z) => { bx(0.2, 1.0, 0.2, 0x6e4a2a, x, 0.5, z, g); bx(0.24, 0.06, 0.24, 0x8a5e36, x, 1.02, z, g, false); };
  for (let x = -FX; x <= FX + 1e-6; x += FX / 4) { post(x, -FZ); if (Math.abs(x) > GATE) post(x, FZ); }
  for (let z = -FZ + FZ / 3; z < FZ - 1e-6; z += FZ / 3) { post(-FX, z); post(FX, z); }
  for (const y of [0.42, 0.8]) {
    bx(FX * 2, 0.1, 0.07, 0xa47a4a, 0, y, -FZ, g); bx(0.07, 0.1, FZ * 2, 0xa47a4a, -FX, y, 0, g); bx(0.07, 0.1, FZ * 2, 0x946c3e, FX, y, 0, g);
    for (const s of [1, -1]) bx(FX - GATE, 0.1, 0.07, 0xa47a4a, s * (FX + GATE) / 2, y, FZ, g);
  }
  // 門の柱（太め）と上のはり・札をかける板
  for (const s of [1, -1]) { bx(0.26, 1.7, 0.26, 0x5e3d20, s * GATE, 0.85, FZ, g); bx(0.3, 0.07, 0.3, 0x7a5230, s * GATE, 1.72, FZ, g, false); }
  bx(GATE * 2 + 0.5, 0.18, 0.2, 0x7a5230, 0, 1.62, FZ, g); bx(GATE * 2 + 0.54, 0.05, 0.22, 0x9b6b3d, 0, 1.73, FZ, g, false);
  bx(1.3, 0.42, 0.06, 0xe9dcb8, 0, 1.3, FZ + 0.12, g); bx(1.36, 0.05, 0.07, 0x9b6b3d, 0, 1.53, FZ + 0.12, g, false);
}
function makeProps(g) {
  // かかし（うしろの左の角。麦わら帽子・青い服・横木の腕）
  const sc = new THREE.Group(); sc.position.set(-GL.FX + 1.6, 0, -GL.FZ - 0.8); g.add(sc); // 柵のうしろの外から畑を見守る
  bx(0.12, 2.1, 0.12, 0x6b4628, 0, 1.05, 0, sc); bx(1.3, 0.1, 0.1, 0x6b4628, 0, 1.6, 0, sc);
  bx(0.6, 0.72, 0.32, 0x3f6fa8, 0, 1.45, 0, sc); bx(0.62, 0.14, 0.34, 0x2f5585, 0, 1.08, 0, sc); bx(0.2, 0.2, 0.02, 0xd8b45a, 0.12, 1.5, 0.17, sc, false);
  bx(0.4, 0.42, 0.4, 0xe2cf9a, 0, 2.05, 0, sc); for (const s of [1, -1]) bx(0.07, 0.07, 0.02, 0x2a2420, s * 0.1, 2.08, 0.21, sc, false);
  bx(0.74, 0.06, 0.74, 0xd8b45a, 0, 2.28, 0, sc); bx(0.38, 0.2, 0.38, 0xc89f44, 0, 2.39, 0, sc); bx(0.4, 0.05, 0.4, 0xb04a3a, 0, 2.31, 0, sc, false);
  for (const s of [1, -1]) bx(0.1, 0.12, 0.46, 0xd8c070, s * 0.7, 1.58, 0, sc);
  // 水がめ（前の右の角の内側）と、くわ・じょうろをかける台（前の左の角の内側）
  const wb = new THREE.Group(); wb.position.set(-GL.FX - 0.7, 0, 3.0); g.add(wb); // 水がめ・道具かけ・種のふくろは左の柵の外（中の通り道にかからない）
  bx(0.7, 0.62, 0.7, 0x6b4628, 0, 0.31, 0, wb); bx(0.74, 0.06, 0.74, 0x3a3a3e, 0, 0.5, 0, wb, false); bx(0.74, 0.06, 0.74, 0x3a3a3e, 0, 0.14, 0, wb, false); bx(0.58, 0.04, 0.58, 0x4f8fc0, 0, 0.6, 0, wb, false);
  const rk = new THREE.Group(); rk.position.set(-GL.FX - 0.55, 0, 1.3); g.add(rk);
  for (const z of [-0.45, 0.45]) bx(0.1, 1.1, 0.1, 0x6b4628, 0, 0.55, z, rk); bx(0.08, 0.08, 1.1, 0x8a5e36, 0, 1.02, 0, rk);
  bx(0.06, 1.0, 0.06, 0x9b6b3d, 0.06, 0.55, -0.25, rk); bx(0.08, 0.1, 0.26, 0x8d9196, 0.06, 0.06, -0.17, rk); // かけたくわ（刃は地面の上）
  bx(0.24, 0.22, 0.3, 0x7d858d, 0.08, 0.13, 0.25, rk); bx(0.25, 0.03, 0.31, 0xa8b0b8, 0.08, 0.25, 0.25, rk, false); // じょうろ
  // 種のふくろ（門の内側の左）
  const sk = new THREE.Group(); sk.position.set(-GL.FX - 0.6, 0, 0.1); sk.rotation.y = -Math.PI / 2; g.add(sk);
  bx(0.4, 0.42, 0.32, 0xd8c08a, 0, 0.21, 0, sk); bx(0.3, 0.08, 0.24, 0xc4a870, 0, 0.46, 0, sk); bx(0.12, 0.12, 0.02, 0x7cb04a, 0, 0.24, 0.17, sk, false);
}

// ---------- 直売所（博物館のとなり：畑の門の右の外） ----------
export function makeStand() {
  const g = new THREE.Group();
  bx(2.6, 0.9, 1.0, 0x8a5e36, 0, 0.45, 0, g); bx(2.7, 0.08, 1.1, 0xa8784a, 0, 0.94, 0, g); // 台
  for (let i = 0; i < 4; i++) bx(0.6, 0.86, 0.02, i % 2 ? 0x7a5230 : 0x946a40, -0.95 + i * 0.63, 0.45, 0.51, g, false); // 前板
  for (const s of [1, -1]) { bx(0.12, 2.3, 0.12, 0x6e4a2a, s * 1.25, 1.15, -0.45, g); bx(0.12, 2.0, 0.12, 0x6e4a2a, s * 1.25, 1.0, 0.45, g); }
  // 赤と白のしまの屋根（前へ少し下がる）
  const roof = new THREE.Group(); roof.position.set(0, 2.15, 0); roof.rotation.x = 0.28; g.add(roof);
  for (let i = 0; i < 7; i++) bx(0.42, 0.06, 1.5, i % 2 ? 0xf4f0e6 : 0xd8463a, -1.26 + i * 0.42, 0, 0.05, roof);
  for (let i = 0; i < 7; i++) bx(0.42, 0.16, 0.04, i % 2 ? 0xe6e0d4 : 0xb83a30, -1.26 + i * 0.42, -0.08, 0.8, roof, false); // 前のひだ
  // 台の上のかご（野菜の山）
  const crate = (x, col, n, s) => { const c = new THREE.Group(); c.position.set(x, 0.98, 0.05); g.add(c); bx(0.62, 0.22, 0.58, 0xb8864e, 0, 0.11, 0, c); bx(0.64, 0.04, 0.6, 0xd2a066, 0, 0.23, 0, c, false); for (let k = 0; k < n; k++) bx(s, s * 0.8, s, k % 2 ? shade(col, 0.88) : col, -0.17 + (k % 3) * 0.17, 0.26 + Math.floor(k / 3) * 0.08, -0.12 + (k % 2) * 0.22, c); };
  crate(-0.9, 0xe8742a, 6, 0.14); crate(-0.3, 0xf2efe6, 5, 0.16); crate(0.3, 0xd8382c, 6, 0.13);
  const pk = new THREE.Group(); pk.position.set(0.92, 0.98, 0.05); g.add(pk); bx(0.5, 0.36, 0.46, 0xe8822a, 0, 0.18, 0, pk); bx(0.12, 0.38, 0.48, 0xf09a44, 0.16, 0.19, 0, pk); bx(0.12, 0.38, 0.48, 0xc86a1e, -0.16, 0.19, 0, pk); bx(0.06, 0.12, 0.06, 0x6a5a2a, 0, 0.42, 0, pk);
  // 値札の黒板（台の右の前）
  const bd = new THREE.Group(); bd.position.set(1.65, 0, 0.55); bd.rotation.y = -0.3; g.add(bd);
  bx(0.08, 1.0, 0.08, 0x6e4a2a, -0.3, 0.5, 0, bd); bx(0.08, 1.0, 0.08, 0x6e4a2a, 0.3, 0.5, 0, bd); bx(0.7, 0.5, 0.06, 0x2f3a32, 0, 0.85, 0.02, bd); bx(0.76, 0.05, 0.08, 0x9b6b3d, 0, 1.12, 0.02, bd, false);
  for (let r = 0; r < 3; r++) bx(0.4 - r * 0.08, 0.035, 0.01, 0xf0ece0, -0.06, 0.96 - r * 0.11, 0.06, bd, false);
  g.traverse((m) => { if (m.isMesh) m.receiveShadow = true; });
  return g;
}

// ---------- 小さな粒（土・種・水・草） ----------
const PARTS = [], PMAX = 140;
let partGroup = null;
const PGEO = new THREE.BoxGeometry(1, 1, 1);
const PMAT = { soil: lam(0x6e4a2c), soilL: lam(0x8c6442), seed: lam(0xeadcaa), water: new THREE.MeshLambertMaterial({ color: 0x8fd0ff, transparent: true, opacity: 0.85, emissive: 0x1d4a6e }), grass: lam(0x6aa84a) };
function spawn(kind, at, v, size = 0.07, life = 1.2) {
  if (!partGroup) return;
  let p = PARTS.find((q) => !q.on);
  if (!p) { if (PARTS.length >= PMAX) return; const m = new THREE.Mesh(PGEO, PMAT.soil); m.castShadow = false; partGroup.add(m); p = { m }; PARTS.push(p); }
  p.on = true; p.kind = kind; p.m.material = PMAT[kind] || PMAT.soil; p.m.visible = true; p.m.scale.setScalar(size); if (kind === 'water') p.m.scale.set(size * 0.8, size * 2, size * 0.8);
  p.m.position.copy(at); p.v = v.clone(); p.life = life; p.floor = GL.SOIL_TOP + 0.01; p.rest = 0;
}
function stepParts(dt, onLand) {
  for (const p of PARTS) {
    if (!p.on) continue;
    p.life -= dt;
    if (p.rest > 0) { p.rest -= dt; if (p.rest <= 0 || p.life <= 0) { p.on = false; p.m.visible = false; } continue; }
    p.v.y -= 9.5 * dt; p.m.position.addScaledVector(p.v, dt);
    p.m.rotation.x += dt * 6; p.m.rotation.z += dt * 4;
    if (p.m.position.y <= p.floor) { // 土に落ちた：水と種はすぐ消え、土は少し残ってから消える
      p.m.position.y = p.floor; if (onLand) onLand(p);
      if (p.kind === 'soil' || p.kind === 'soilL' || p.kind === 'grass') { p.rest = 0.35; p.v.set(0, 0, 0); } else { p.on = false; p.m.visible = false; }
    }
    if (p.life <= 0) { p.on = false; p.m.visible = false; }
  }
}

// ---------- きらっ（実った区画の上に、ときどき 4 つの光の星） ----------
let starTex = null;
function starTexture() {
  if (starTex) return starTex;
  const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d');
  const gr = x.createRadialGradient(32, 32, 0, 32, 32, 30); gr.addColorStop(0, 'rgba(255,255,240,1)'); gr.addColorStop(0.25, 'rgba(255,236,150,0.85)'); gr.addColorStop(1, 'rgba(255,220,120,0)');
  x.fillStyle = gr; x.beginPath(); for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4, r = i % 2 ? 6 : 31; x.lineTo(32 + Math.cos(a) * r, 32 + Math.sin(a) * r); } x.closePath(); x.fill();
  starTex = new THREE.CanvasTexture(c); starTex.colorSpace = THREE.SRGBColorSpace; return starTex;
}

// ---------- 畑ぜんぶ ----------
// G：world.garden。opts.today：日の番号（なければ日本時間のきょう）。返す API は window.TOWN_GARDEN（確かめ・動画用）
export function makeGarden(G, config, opts = {}) {
  const group = new THREE.Group();
  group.position.set(G.x, 0, G.z); group.rotation.y = G.rot || 0;
  // 地面：畑の中は土の通り道（少し明るい土色・ふちは草）
  const path = new THREE.Mesh(new THREE.BoxGeometry(GL.FX * 2 - 0.1, 0.04, GL.FZ * 2 - 0.1), lam(0xb49a72)); path.position.y = 0.02; path.receiveShadow = true; group.add(path);
  for (let i = 0; i < 26; i++) { const R = rnd('gp' + i); bx(0.3 + R() * 0.3, 0.02, 0.2 + R() * 0.3, i % 2 ? 0xa48a62 : 0xc2aa82, (R() - 0.5) * GL.FX * 1.8, 0.045, (R() - 0.5) * GL.FZ * 1.8, group, false); }
  makeFence(group); makeProps(group);
  const plots = G.plots.map((p, i) => { const P = makePlot(i); P.id = p.id; group.add(P.root); return P; });
  const sparkG = new THREE.Group(); group.add(sparkG);
  partGroup = new THREE.Group(); group.add(partGroup);
  const sparks = [];
  for (let i = 0; i < 18; i++) { const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: starTexture(), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending })); s.visible = false; s.userData.ph = i * 0.37; sparkG.add(s); sparks.push(s); }
  const today = opts.today != null ? opts.today : dayNo(jstDate());
  const toWorld = (lx, lz) => { const c = Math.cos(group.rotation.y), s = Math.sin(group.rotation.y); return { x: group.position.x + lx * c + lz * s, z: group.position.z - lx * s + lz * c }; };
  const toLocal = (x, z) => { const c = Math.cos(group.rotation.y), s = Math.sin(group.rotation.y), dx = x - group.position.x, dz = z - group.position.z; return { x: dx * c - dz * s, z: dx * s + dz * c }; };
  const API = {
    group, plots, G, config, today, toWorld, toLocal,
    // 区画 i の見た目を段階に（全部の株）。info：vegStage の答え（st・k）と crop
    setPlot(i, info, crop) { const P = plots[i]; for (const row of P.cells) for (const cell of row) setCell(P, cell, info.st, crop, info.k); P.state = { ...info, crop }; },
    setCell(i, r, c, st, crop, k = 1) { const P = plots[i]; setCell(P, P.cells[r][c], st, crop, k); },
    stageOf(i) { return vegStage(config, G.plots[i], API.today); },
    refresh() { G.plots.forEach((p, i) => { const s = vegStage(config, p, API.today); API.setPlot(i, s, p.crop); API.setWet(i, (p.wet || []).includes(API.today) ? 1 : 0, true); }); },
    setWet(i, k, now = false) { const P = plots[i]; P.wetGoal = k; if (now) { P.wet = k; tintWet(P); } },
    plantWorld(i, r, c, y = GL.SOIL_TOP) { const pl = plotLocal(i), w = toWorld(pl.x + GL.CX[c], pl.z + (r ? 1 : -1) * GL.RZ); return new THREE.Vector3(w.x, y, w.z); },
    spawn: (kind, at, v, size, life) => spawn(kind, toLocalV(at), rotV(v, -group.rotation.y), size, life),
    update(t, dt) {
      for (const P of plots) {
        if (Math.abs(P.wet - P.wetGoal) > 0.001) { P.wet += Math.sign(P.wetGoal - P.wet) * Math.min(Math.abs(P.wetGoal - P.wet), dt / 6); tintWet(P); }
        for (const row of P.cells) for (const cell of row) {
          const pl = cell.plant; if (!pl || cell.pulled) continue;
          const a = pl.userData.sway * (1 + 0.5 * Math.sin(t * 0.37 + 1.3)); // 風：ときどき強く
          pl.rotation.z = Math.sin(t * 1.9 + pl.userData.ph) * a; pl.rotation.x = Math.sin(t * 1.3 + pl.userData.ph * 1.7) * a * 0.6;
        }
      }
      // きらっ：実った株の上に、順番に光る
      const ripe = [];
      plots.forEach((P) => P.cells.forEach((row) => row.forEach((cell) => { if (cell.st === 'ripe' && cell.plant && !cell.pulled) ripe.push({ P, cell }); })));
      sparks.forEach((s, n) => {
        if (!ripe.length) { s.visible = false; return; }
        const u = (t * 0.55 + s.userData.ph) % 1, slot = ripe[(Math.floor(t * 0.55 + s.userData.ph) * 7 + n * 3) % ripe.length];
        const k = u < 0.18 ? Math.sin(u / 0.18 * Math.PI) : 0;
        s.visible = k > 0.02;
        if (!s.visible) return;
        const pl = plotLocal(slot.P.i), top = (slot.cell.plant.userData.top || 0.3);
        s.position.set(pl.x + GL.CX[slot.cell.c] + ((n % 3) - 1) * 0.12, GL.SOIL_TOP + top * 0.7 + 0.15 + (n % 2) * 0.1, pl.z + (slot.cell.r ? 1 : -1) * GL.RZ + ((n % 2) - 0.5) * 0.15);
        s.scale.setScalar(0.12 + 0.36 * k); s.material.rotation = t * 2 + n;
      });
      stepParts(dt, (p) => { if (p.kind === 'water' && API.onWater) API.onWater(p.m.position); });
    },
  };
  function toLocalV(v) { const l = toLocal(v.x, v.z); return new THREE.Vector3(l.x, v.y, l.z); }
  function rotV(v, a) { const c = Math.cos(a), s = Math.sin(a); return new THREE.Vector3(v.x * c + v.z * s, v.y, -v.x * s + v.z * c); }
  API.refresh();
  return API;
}
function tintWet(P) {
  const k = Math.max(0, Math.min(1, P.wet));
  P.mats.base.color.setHex(C.soilD).lerp(new THREE.Color(C.wetD), k);
  P.mats.ridge.color.setHex(C.soil).lerp(new THREE.Color(C.wet), k);
  P.mats.top.color.setHex(C.soilL).lerp(new THREE.Color(C.wetL), k);
}
export function jstDate(ms = Date.now()) { return new Date(ms + 9 * 3600e3).toISOString().slice(0, 10); }

// 町の当たり：柵（門はあける）と直売所。{ x, z, r } の丸を並べる
export function gardenSolids(GA) {
  const out = [], { FX, FZ, GATE } = GL, add = (lx, lz, r = 0.45) => { const w = GA.toWorld(lx, lz); out.push({ x: w.x, z: w.z, r, garden: true }); };
  for (let x = -FX; x <= FX + 1e-6; x += 0.7) { add(x, -FZ); if (Math.abs(x) > GATE + 0.2) add(x, FZ); }
  for (let z = -FZ; z <= FZ + 1e-6; z += 0.7) { add(-FX, z); add(FX, z); }
  return out;
}
export const STAND_LOCAL = { x: GL.FX + 2.0, z: GL.FZ - 1.3, rot: 0 }; // 直売所：畑の右の柵の外（博物館の横）。台の前は畑の前（門・博物館）の方

// =====================================================================
// 畑の係の動き
// =====================================================================
// 測る：その人の模型で、収穫の構え（腰を曲げて手を下へ）の手の位置と、くわを振り下ろした時の刃のいちばん下
const _v = new THREE.Vector3(), _b = new THREE.Box3();
function rel(ch, w) { const dx = w.x - ch.position.x, dz = w.z - ch.position.z, a = -ch.rotation.y; return { side: dx * Math.cos(a) - dz * Math.sin(a), fwd: dx * Math.sin(a) + dz * Math.cos(a), y: w.y }; }
function bendWaist(P, th) {
  const hip = P.rleg.position.y, bz = -2 * PX * P.torso.scale.z, c = Math.cos(th), s = Math.sin(th);
  for (const k of ['torso', 'head', 'rarm', 'larm']) { const o = P[k], dy = o.position.y - hip, dz = o.position.z - bz; o.position.y = hip + dy * c - dz * s; o.position.z = bz + dy * s + dz * c; o.rotation.x += th; }
}
// しゃがむ：脚を前後に開いて腰を下げる（足は地面のまま）
function squat(P, a) {
  const L = 12 * PX * P.rleg.scale.y;
  P.rleg.rotation.x = -a; P.lleg.rotation.x = a * 0.8;
  P.body.position.y = -L * (1 - Math.cos(a));
}
// 収穫の構え：腰を th 曲げて、右手をまっすぐ下（armRel：胴に対する腕の角度）
function poseGrab(ch, th, reach = 0, both = false) {
  const P = ch.userData.parts;
  squat(P, 0.42);
  P.rarm.rotation.set(-th - reach, 0, 0.05); P.larm.rotation.set(both ? -th - reach : -0.3, 0, both ? -0.05 : -0.1);
  bendWaist(P, th);
  P.head.rotation.x -= th * 0.45; // 顔は手元へ（首を起こしすぎない）
}
// 畑のくわ（立体。柄・金具・下へ下がる刃。刃の明るい縁）。手の中の向きは町の道具と同じ（rotation.x = PI/2 で柄が前）
function gardenHoe() {
  const g = new THREE.Group();
  bx(0.06, 0.86, 0.06, 0x9b6b3d, 0, 0.27, 0, g); bx(0.025, 0.8, 0.062, 0xb8864e, -0.018, 0.27, 0, g, false); // 柄（光の当たる面）
  bx(0.08, 0.09, 0.08, 0x5e5a56, 0, 0.66, 0, g); // 金具
  bx(0.07, 0.06, 0.2, 0x7d858d, 0, 0.68, 0.09, g); // 刃の根もと
  const blade = bx(0.2, 0.18, 0.04, 0x8d9196, 0, 0.6, 0.19, g); g.userData.blade = blade; // 下へ下がる刃（幅広）
  bx(0.21, 0.03, 0.045, 0xc8ced4, 0, 0.515, 0.19, g, false); // 刃先の光る縁
  bx(0.2, 0.03, 0.01, 0xb0b6bc, 0, 0.675, 0.215, g, false);
  g.rotation.x = Math.PI / 2;
  return g;
}
function setHoe(ch, on) {
  const P = ch.userData.parts; if (!P) return;
  if (on && !P.gTool) { P.gTool = gardenHoe(); P.hand.add(P.gTool); }
  if (!on && P.gTool) { P.hand.remove(P.gTool); P.gTool = null; }
}
function measure(p) {
  const ch = p.ch, P = ch.userData.parts; if (!P) return null;
  if (ch.userData.gm) return ch.userData.gm;
  const save = { y: ch.rotation.y };
  const out = { grab: [], hoe: null };
  animate(ch, 'idle', 0);
  for (const th of [0.15, 0.3, 0.45, 0.6, 0.75, 0.9, 1.05, 1.2, 1.35, 1.5]) {
    animate(ch, 'idle', 0); poseGrab(ch, th); ch.updateMatrixWorld(true);
    P.hand.getWorldPosition(_v); const r = rel(ch, _v);
    out.grab.push({ th, fwd: r.fwd, y: r.y });
  }
  // くわ：振り下ろした角度 a ごとに、刃のいちばん下の高さと前への遠さ
  out.hoeA = [];
  const had = !!P.gTool; setHoe(ch, true);
  for (let a = -2.2; a <= -0.2; a += 0.1) {
    animate(ch, 'idle', 0); poseTill(ch, 0, a, true); ch.updateMatrixWorld(true);
    _b.setFromObject(P.gTool.userData.blade); const lowY = _b.min.y; _b.getCenter(_v); const r = rel(ch, _v);
    out.hoeA.push({ a, low: lowY, fwd: r.fwd }); // 刃のいちばん下の高さと、刃の前への遠さ
  }
  if (!had) setHoe(ch, false);
  ch.rotation.y = save.y;
  ch.userData.gm = out;
  return out;
}
// くわ：ph 0..1 の 1 回分（振り上げる → 振り下ろす → 土に当てて止める → もどす）。hitA：当てた時の腕の角度
function poseTill(ch, ph, hitA, still = false) {
  const P = ch.userData.parts;
  const up = -2.9, rest = -0.95, H0 = 0.42, H1 = 0.6, H2 = 0.74;
  let a, lean;
  if (still) { a = hitA; lean = 0.28; }
  else if (ph < H0) { const k = ph / H0, e = k * k * (3 - 2 * k); a = rest + (up - rest) * e; lean = -0.1 * e; }
  else if (ph < H1) { const k = (ph - H0) / (H1 - H0); a = up + (hitA - up) * k * k; lean = -0.1 + 0.38 * k * k; }
  else if (ph < H2) { a = hitA - Math.sin((ph - H1) / (H2 - H1) * Math.PI) * 0.06; lean = 0.28; }
  else { const k = (ph - H2) / (1 - H2), e = k * k * (3 - 2 * k); a = hitA + (rest - hitA) * e; lean = 0.28 * (1 - e); }
  P.rarm.rotation.set(a, 0, 0.42); P.larm.rotation.set(a - 0.05, 0, -0.42);
  const tl = P.gTool || P.tool;
  if (tl) tl.rotation.x = Math.PI / 2 + (still ? 0.2 : (ph < H0 ? -0.2 * (ph / H0) : ph < H1 ? -0.2 + 0.4 * (ph - H0) / (H1 - H0) : 0.2));
  P.body.rotation.x = lean;
  P.rleg.rotation.x = 0.26 - lean * 0.4; P.lleg.rotation.x = -0.3 - lean * 0.4;
  P.body.position.y = -Math.abs(lean) * 0.06;
  P.head.rotation.x = 0.25 + lean * 0.3;
}
// 種をまく：左手に種のふくろ、右手で種をつまんで前へ「ぱらっ」
function poseSow(ch, ph) {
  const P = ch.userData.parts;
  const k = ph < 0.35 ? ph / 0.35 : ph < 0.55 ? 1 : 1 - (ph - 0.55) / 0.45; // 0：ふくろへ、1：前へ出してまく
  const e = k * k * (3 - 2 * k);
  P.larm.rotation.set(-0.75, 0, -0.32); // ふくろを体の前で持つ
  P.rarm.rotation.set(-0.55 - 0.75 * e, 0.0, 0.35 - 0.45 * e);
  P.body.rotation.x = 0.1 + 0.08 * e; P.head.rotation.x = 0.35;
  P.rleg.rotation.x = 0.1; P.lleg.rotation.x = -0.1;
}
function seedBag(ch, on) {
  const P = ch.userData.parts; if (!P) return;
  if (on && !P.gBag) { const g = new THREE.Group(); g.position.set(0, -11 * PX, 1.4 * PX); bx(0.15, 0.16, 0.12, 0xd8c08a, 0, -0.06, 0, g); bx(0.11, 0.04, 0.09, 0xc4a870, 0, 0.03, 0, g); bx(0.06, 0.06, 0.005, 0x7cb04a, 0, -0.06, 0.062, g, false); P.larm.add(g); P.gBag = g; }
  if (!on && P.gBag) { P.larm.remove(P.gBag); P.gBag = null; }
}
// かご（収穫）：両手で前に抱える大きさ（腕の内側にすき間なく入る幅）。地面に置いても持っても同じ形
export const BASKET = { w: 0.86, d: 0.56, h: 0.36 };
export function makeBasket() {
  const g = new THREE.Group(), { w, d, h } = BASKET;
  bx(w, h, d, 0xb8864e, 0, h / 2, 0, g); bx(w + 0.04, 0.05, d + 0.04, 0xd2a066, 0, h + 0.005, 0, g, false);
  for (let i = 0; i < 3; i++) { bx(w + 0.01, 0.035, d + 0.01, 0x8a5e36, 0, 0.07 + i * 0.1, 0, g, false); }
  for (let i = 0; i < 5; i++) bx(0.035, h - 0.02, d + 0.012, 0x9b6b3d, -w / 2 + 0.1 + i * (w - 0.2) / 4, h / 2, 0, g, false); // 編み目（縦）
  bx(w - 0.08, 0.02, d - 0.08, 0x5a3c22, 0, h - 0.04, 0, g, false); // 中の影
  const pile = new THREE.Group(); pile.position.y = h - 0.05; g.add(pile); g.userData.pile = pile; g.userData.n = 0;
  return g;
}
const VEG_COLOR = { carrot: 0xe8742a, turnip: 0xf2efe6, potato: 0xc49a5a, tomato: 0xd8382c, pumpkin: 0xe8822a };
export function basketAdd(bk, crop) {
  const n = bk.userData.n++, c = VEG_COLOR[crop] || 0xe8742a, pile = bk.userData.pile;
  if (crop === 'pumpkin') { const k = n % 2; bx(0.32, 0.24, 0.3, c, (k - 0.5) * 0.4, 0.1 + Math.floor(n / 2) * 0.12, 0, pile, false); bx(0.06, 0.08, 0.06, 0x6a5a2a, (k - 0.5) * 0.4, 0.26 + Math.floor(n / 2) * 0.12, 0, pile, false); return; }
  const x = ((n % 4) - 1.5) * 0.18, z = ((Math.floor(n / 4) % 2) - 0.5) * 0.2, y = Math.floor(n / 8) * 0.07;
  if (crop === 'carrot') { const m = new THREE.Group(); m.position.set(x, y + 0.06, z); m.rotation.y = n * 0.9; m.rotation.z = Math.PI / 2 - 0.25; pile.add(m); bx(0.1, 0.24, 0.1, c, 0, 0, 0, m, false); bx(0.06, 0.1, 0.06, shade(c, 0.85), 0, -0.16, 0, m, false); bx(0.05, 0.1, 0.05, 0x4f9a3a, 0, 0.16, 0, m, false); return; }
  const s = crop === 'turnip' ? 0.15 : 0.13;
  bx(s, s * 0.85, s, n % 2 ? shade(c, 0.9) : c, x, y + s * 0.42, z, pile, false);
  if (crop === 'turnip') { bx(s * 1.02, s * 0.3, s * 1.02, 0xa45aa6, x, y + s * 0.75, z, pile, false); bx(0.04, 0.08, 0.04, 0x4f9a3a, x, y + s * 0.95, z, pile, false); }
  if (crop === 'tomato') bx(0.05, 0.03, 0.05, 0x3a7a2a, x, y + s * 0.9, z, pile, false);
}

// ---------- 道順（畑の中は通り道の線の上だけ） ----------
// 畑の中の座標で：いまの所 → 通り道 → 目的地。通り道は 前（front）・まん中（mid）・うしろ（back）の 3 本の横の線と、左右の縦の線
function laneOf(z) { const L = GL.LANE; return [['front', L.front], ['mid', L.mid], ['back', L.back]].reduce((b, [k, v]) => (Math.abs(z - v) < Math.abs(z - b[1]) ? [k, v] : b), ['front', L.front]); }
export function innerRoute(from, to) {
  const L = GL.LANE, a = laneOf(from.z), b = laneOf(to.z), pts = [];
  if (a[0] === b[0] && Math.abs(from.z - to.z) < 0.6) return [{ x: to.x, z: to.z }]; // 同じ通り道の上で横へ（区画のふちにそって次の株へ）
  const onA = { x: Math.max(-L.side, Math.min(L.side, from.x)), z: a[1] };
  if (Math.hypot(onA.x - from.x, onA.z - from.z) > 0.05) pts.push(onA);
  if (a[0] !== b[0]) { const sx = (from.x + to.x) / 2 >= 0 ? L.side : -L.side; pts.push({ x: sx, z: a[1] }, { x: sx, z: b[1] }); }
  pts.push({ x: to.x, z: b[1] });
  if (Math.hypot(to.x - pts[pts.length - 1].x, to.z - pts[pts.length - 1].z) > 0.02) pts.push({ x: to.x, z: to.z });
  return pts;
}

// 立つ所（畑の中の座標）：区画 i の うね r・株 c を、その側（side：'out' 外の通り道・'mid' まん中の通り道）から。d：株からの前への遠さ
export function standAt(i, side, c, d) {
  const pl = plotLocal(i), front = pl.z > 0, nz = (side === 'out') === front ? 1 : -1; // 通り道の向き（+z か -z）
  const r = nz > 0 ? 1 : 0, plantZ = pl.z + (r ? 1 : -1) * GL.RZ;
  return { x: pl.x + GL.CX[c], z: plantZ + nz * d, yaw: nz > 0 ? Math.PI : 0, r }; // yaw：区画の方を向く（畑の中の向き）
}

// ---------- 係ひとり分の仕事の列 ----------
// 仕事：{ t: 'till' | 'sow' | 'water' | 'harvest' | 'look' | 'grow', plot, side, crop? }。区画の両側（外・まん中）を順にする
function tasksFor(GA, keys, me) {
  const out = [];
  const mine = GA.G.plots.map((p, i) => ({ p, i })).filter(({ p }) => !p.owner || p.owner === me || !keys.includes(p.owner));
  for (const { i } of mine) {
    const s = GA.plots[i].state || {}, cr = GA.G.plots[i].crop;
    const t = s.st === 'grass' ? 'till' : s.st === 'tilled' ? 'sow' : s.st === 'ripe' ? 'look' : 'water';
    if (t === 'water' && GA.plots[i].wetGoal >= 1) continue; // きょうはもう水をやった
    for (const side of ['out', 'mid']) out.push({ t, plot: i, side, crop: t === 'sow' ? (GA.nextCrop ? GA.nextCrop(i) : 'turnip') : cr });
  }
  if (!out.length) for (const { i } of mine) out.push({ t: 'look', plot: i, side: 'out', crop: GA.G.plots[i].crop });
  return out;
}

const ease = (k) => { k = Math.max(0, Math.min(1, k)); return k * k * (3 - 2 * k); };
const _q0 = new THREE.Quaternion(), _q1 = new THREE.Quaternion(), _e = new THREE.Euler(), _v2 = new THREE.Vector3(), _v3 = new THREE.Vector3(), _m = new THREE.Matrix4();
// 左手の位置（左の腕には手の入れ物がないので、腕の先の点を出す）
function leftHand(P, out) { _m.copy(P.larm.matrixWorld); return out.set(0, -11 * PX, 0.5 * PX).applyMatrix4(_m); }

// =====================================================================
// 町の本体から：係の人の 1 コマ（true を返すと町の本体では動かさない）
// =====================================================================
export function makeGardenWork(GA, staffKeys, opts = {}) {
  const W = () => T().walk || {};
  const workers = new Map(); // 村人の key → 状態
  const busy = new Map(); // 「区画:側」→ だれ（同じ所で 2 人が重ならない）
  const S = { demo: opts.demo || null, onAct: opts.onAct || null };
  const gateIn = { x: 0, z: GL.LANE.front }, gateOut = { x: 0, z: GL.FZ + 1.4 };
  const STASH = { x: STAND_LOCAL.x, bz: STAND_LOCAL.z + 1.05, yaw: Math.PI }; // かごの置き場（門の内側の右。柵の横木と柱にふれない所）。立つ所はその手前（stashStand）

  const hourNow = () => (T().hourNow ? T().hourNow() : 12);
  const parts = (p) => p.lod === 'full' && p.ch.userData.parts;
  function want(p) {
    if (!staffKeys.includes(p.v.key)) return false;
    if (S.demo) return !!(S.demo.on && S.demo.who.includes(p.v.key));
    const h = hourNow();
    return p.mode === 'day' && !p.party && !p.visit && !p.emote && p.ch.visible && h >= DAY_H[0] && h < DAY_H[1];
  }
  const faceYaw = (y) => y + GA.group.rotation.y; // 畑の中の向き → 世界の向き
  const yawTo = (p, lx, lz) => { const w = GA.toWorld(lx, lz); return Math.atan2(w.x - p.pos.x, w.z - p.pos.z); };

  // 歩く（畑の中）：向きを変えてから進む。着いたら true
  function walkIn(p, w, dt, speed = SPEED) {
    const tgt = w.route && w.route[w.ri]; if (!tgt) { w.moving = false; return true; }
    const wp = GA.toWorld(tgt.x, tgt.z), dx = wp.x - p.pos.x, dz = wp.z - p.pos.z, d = Math.hypot(dx, dz);
    if (d < 0.03) { w.ri++; w.moving = false; return w.ri >= w.route.length; }
    const left = W().turnTo(p.ch, Math.atan2(dx, dz), dt);
    w.moving = left < 0.1;
    if (w.moving) { const st = Math.min(d, speed * dt); p.pos.x += dx / d * st; p.pos.z += dz / d * st; }
    return false;
  }
  const outside = (q) => Math.abs(q.x) > GL.FX || Math.abs(q.z) > GL.FZ;
  // 柵の外どうし：まっすぐ行くと柵の角をかすめる時は、角の外を回る（柵に体がめりこまない）
  function around(p, q) {
    const hits = () => { for (let i = 1; i < 20; i++) { const u = i / 20, x = p.x + (q.x - p.x) * u, z = p.z + (q.z - p.z) * u; if (Math.abs(x) < GL.FX + 0.45 && Math.abs(z) < GL.FZ + 0.45) return true; } return false; };
    if (!hits()) return [];
    const sx = Math.abs(p.x) > GL.FX ? Math.sign(p.x) : Math.abs(q.x) > GL.FX ? Math.sign(q.x) : 0;
    return sx ? [{ x: sx * (GL.FX + 0.9), z: GL.FZ + 0.9 }] : [];
  }
  function goto(p, w, tgt, extra = []) {
    const here = GA.toLocal(p.pos.x, p.pos.z), a = outside(here), b = outside(tgt);
    let r;
    if (!a && !b) r = innerRoute(here, tgt);
    else if (!a && b) r = innerRoute(here, gateIn).concat([gateOut], around(gateOut, tgt), [tgt]);
    else if (a && !b) r = around(here, gateOut).concat([gateOut, gateIn], innerRoute(gateIn, tgt));
    else r = around(here, tgt).concat([tgt]);
    w.route = r.concat(extra); w.ri = 0;
  }

  // ---------- かご ----------
  // 持つ：両手で体の前（腕の内側にぴったり）。持っている間は腕を前へ
  function holdBasket(p, w) { const P = parts(p); if (!P || !w.basket) return; P.front.add(w.basket); w.basket.position.set(0, 0.03, 0.36); w.basket.rotation.set(0, 0, 0); w.basket.scale.setScalar(1 / 1.9); w.bMode = 'carry'; }
  function armsCarry(P) { P.rarm.rotation.set(-1.2, 0, 0.02); P.larm.rotation.set(-1.2, 0, -0.02); }
  // 地面の上の、その人の正面 f の所（世界）
  function aheadOf(p, f) { const y = p.ch.rotation.y; return { x: p.pos.x + Math.sin(y) * f, z: p.pos.z + Math.cos(y) * f }; }
  function basketTo(w, x, z, y = 0.02) { const l = GA.toLocal(x, z); if (w.basket.parent !== GA.group) GA.group.attach(w.basket); w.basket.position.set(l.x, y, l.z); w.basket.scale.setScalar(1); w.basket.rotation.set(0, (w.bYaw || 0) - GA.group.rotation.y, 0); }

  function nextTask(p, w) {
    if (S.demo) return S.demo.next(p.v.key) || null;
    if (!w.queue || !w.queue.length) w.queue = tasksFor(GA, staffKeys, p.v.key);
    for (let n = 0; n < w.queue.length; n++) { const t = w.queue[n], k = t.plot + ':' + t.side; if (!busy.has(k) || busy.get(k) === p.v.key) { w.queue.splice(n, 1); return t; } }
    return { t: 'wait', dur: 2 };
  }
  function release(w) { if (w.task) { const k = w.task.plot + ':' + w.task.side; if (busy.get(k) === w.key) busy.delete(k); } }

  function step(p, dt, time) {
    const on = want(p);
    let w = workers.get(p.v.key);
    if (!on && !w) return false;
    const P = parts(p);
    if (!on) { // 帰る：かごを置き場に置いて（持っていれば）、門の外まで歩いてから町の本体へ
      if (!w.leaving) { release(w); w.leaving = true; seedBag(p.ch, false); if (w.basket) { dropAtStash(w); } goto(p, w, gateOut); }
      if (P) { W().setTool(p.ch, null); setHoe(p.ch, false); }
      const done = walkIn(p, w, dt);
      p.ch.position.set(p.pos.x, 0, p.pos.z);
      if (P) animate(p.ch, w.moving ? 'walk' : 'idle', time);
      if (done) { workers.delete(p.v.key); return false; }
      return true;
    }
    if (!w || w.leaving) { w = { key: p.v.key, state: 'come', route: null, ri: 0, task: null, t: 0, queue: null }; workers.set(p.v.key, w); }
    // 1) 門の外まで（町の道。町の本体と同じ歩き方）
    if (w.state === 'come') {
      const gw = GA.toWorld(gateOut.x, gateOut.z);
      if (!w.route) { w.route = W().safeRoute ? W().safeRoute({ ...p.pos }, gw) : [gw]; w.ri = 0; }
      const ri = p.ri; p.ri = w.ri; const done = !w.route.length || W().walkTo(p, w.route, dt); w.ri = p.ri; p.ri = ri;
      if (P) { W().setTool(p.ch, null); W().setCarry && W().setCarry(p.ch, null); }
      p.ch.position.set(p.pos.x, 0, p.pos.z);
      if (P) animate(p.ch, 'walk', time);
      if (done || Math.hypot(p.pos.x - gw.x, p.pos.z - gw.z) < 0.15) { w.state = 'enter'; w.route = [gateOut, gateIn]; w.ri = 0; }
      return true;
    }
    if (w.state === 'enter') { const done = walkIn(p, w, dt); p.ch.position.set(p.pos.x, 0, p.pos.z); if (P) animate(p.ch, w.moving ? 'walk' : 'idle', time); if (done) w.state = 'pick'; return true; }
    // 2) 仕事を選ぶ
    if (w.state === 'pick') {
      release(w); w.task = null;
      const t = nextTask(p, w);
      if (!t) { w.state = 'idle'; w.t = -1e9; }
      else if (t.t === 'wait') { w.state = 'idle'; w.t = -t.dur; }
      else { w.task = t; if (t.plot != null) busy.set(t.plot + ':' + t.side, p.v.key); startTask(p, w, t); }
    }
    if (w.state === 'idle') {
      w.t += dt; p.ch.position.set(p.pos.x, 0, p.pos.z);
      if (P) { W().setTool(p.ch, null); setHoe(p.ch, false); seedBag(p.ch, false); animate(p.ch, 'idle', time); if (w.bMode === 'carry') armsCarry(P); }
      if (w.t > 0) w.state = 'pick';
      return true;
    }
    runTask(p, w, dt, time);
    p.ch.position.set(p.pos.x, 0, p.pos.z);
    return true;
  }

  // ---------- 仕事を始める：道具を持って、最初の株の前へ ----------
  function gmOf(p) { return measure(p) || { grab: [{ th: 1.1, fwd: 1.0, y: 0.5 }], hoeA: [{ a: -1.2, low: GL.SOIL_TOP, fwd: 1.1 }] }; }
  function startTask(p, w, t) {
    w.state = 'task'; w.ci = 0; w.t = 0; w.sub = 'go'; w.hold = null;
    if (w.basket && w.bMode === 'carry' && t.t !== 'harvest') { w.task = { t: 'stash' }; w.after = t; goto(p, w, stashStand(w.bf)); return; } // かごを持ったまま、ほかの仕事はしない
    const gm = gmOf(p), P = parts(p);
    const tool = t.t === 'till' ? 'hoe' : t.t === 'water' ? 'can' : null;
    if (P) { W().setTool(p.ch, tool === 'can' ? 'can' : null); setHoe(p.ch, tool === 'hoe'); }
    w.tool = tool;
    seedBag(p.ch, t.t === 'sow');
    let d = 1.05;
    if (t.t === 'harvest' || t.t === 'look') { const g = pickGrab(gm, t.crop); w.grab = g; d = Math.max(0.85, g.fwd); }
    if (t.t === 'till') { const h = pickHoe(gm); w.hoe = h; d = Math.max(0.9, h.fwd); }
    if (t.t === 'sow') d = 1.15;
    if (t.t === 'water') d = 1.5;
    if (t.t === 'grow') d = 1.3;
    w.d = d;
    w.cols = t.t === 'grow' ? [1] : (GA.plots[t.plot].root.position.x >= 0 ? [2, 1, 0] : [0, 1, 2]); // 区画のはしから（通り道の近い方から）
    w.dir = w.cols.length > 1 ? Math.sign(GL.CX[w.cols[1]] - GL.CX[w.cols[0]]) : 1; // 進む向き（畑の中の x）
    if (t.t === 'harvest') {
      const gb = pickGrab(gm, null, BASKET.h + 0.3); w.bf = gb.fwd; w.bth = gb.th;
      if (!w.basket) { // かごは置き場から取ってくる（なければ置き場に新しいのを置く）
        if (GA.stash) { w.basket = GA.stash; GA.stash = null; } else { w.basket = makeBasket(); const b = GA.toWorld(STASH.x, STASH.bz); w.bYaw = GA.group.rotation.y; basketTo(w, b.x, b.z); }
        w.bMode = 'ground'; w.fetch = true;
      }
    }
    const s = standAt(t.plot, t.side, w.cols[0], d);
    w.r = s.r; w.yaw = s.yaw;
    if (w.fetch) goto(p, w, stashStand(w.bf)); else goto(p, w, s);
  }
  function stashStand(bf) { return { x: STASH.x, z: STASH.bz + (bf || 1) }; }
  // 収穫の構え：手が株の根もと（または実・かごのふち）に届く腰の曲げ
  function pickGrab(gm, crop, wantY0) {
    const wantY = wantY0 != null ? wantY0 : crop === 'pumpkin' ? GL.SOIL_TOP + 0.2 : crop === 'tomato' ? 0.95 : GL.SOIL_TOP + 0.1;
    let best = gm.grab[0];
    for (const g of gm.grab) if (Math.abs(g.y - wantY) < Math.abs(best.y - wantY)) best = g;
    return best;
  }
  // くわ：刃のいちばん下がうねの上ちょうど（突き抜けない）になる振り下ろしの角度
  function pickHoe(gm) {
    let best = null;
    for (const h of gm.hoeA) if (h.low >= GL.SOIL_TOP - 0.01 && (!best || h.low < best.low)) best = h;
    return best || gm.hoeA[gm.hoeA.length - 1];
  }
  function dropAtStash(w) { // 帰る時：持っていたかごは置き場へ（そっと置く）
    if (!w.basket) return;
    const s = GA.toWorld(STASH.x, STASH.bz); w.bYaw = GA.group.rotation.y; basketTo(w, s.x, s.z);
    if (GA.stash && GA.stash !== w.basket && GA.stash.parent) GA.stash.parent.remove(GA.stash);
    GA.stash = w.basket; w.basket = null; w.bMode = null;
  }

  // ---------- 仕事の 1 コマ ----------
  function runTask(p, w, dt, time) {
    const t = w.task, P = parts(p);
    if (w.sub === 'go') {
      const done = walkIn(p, w, dt, w.ci ? WORK_SPEED : SPEED);
      if (P) { animate(p.ch, w.moving ? 'walk' : 'idle', time); if (w.tool === 'can') holdCan(p.ch, p.ch.rotation.y, 0); if (w.bMode === 'carry') armsCarry(P); }
      if (done) { w.sub = 'face'; w.t = 0; }
      return;
    }
    if (w.sub === 'face') { // 畑の方を向く（かごを持っていれば、まず かごを置く方＝来た方を向く）
      const yaw = (t.t === 'stash' || w.fetch) ? faceYaw(STASH.yaw) : w.bMode === 'carry' ? faceYaw(w.dir > 0 ? -Math.PI / 2 : Math.PI / 2) : faceYaw(w.yaw);
      const left = W().turnTo(p.ch, yaw, dt);
      if (P) { animate(p.ch, 'idle', time); if (w.tool === 'can') holdCan(p.ch, p.ch.rotation.y, 0); if (w.bMode === 'carry') armsCarry(P); }
      if (left < 0.02) { w.sub = w.fetch ? 'pickup' : t.t === 'stash' ? 'stash' : w.bMode === 'carry' ? 'setdown' : 'act'; w.t = 0; w.hit = false; w.sd = 0; w.fetch = false; }
      return;
    }
    if (w.sub === 'setdown' || w.sub === 'pickup') { if (basketStep(p, w, dt, time)) return; }
    if (t.t === 'stash') { // 置き場に置く（かがんで）→ 次の仕事へ
      if (w.sub === 'stash') { w.sub = 'setdown'; w.t = 0; w.stashing = true; return; }
      if (w.basket) { if (GA.stash && GA.stash !== w.basket && GA.stash.parent) GA.stash.parent.remove(GA.stash); GA.stash = w.basket; w.basket = null; w.bMode = null; }
      if (w.after) { const a = w.after; w.after = null; w.task = a; startTask(p, w, a); } else w.state = 'pick';
      return;
    }
    if (w.sub === 'turn') { // かごの方 → 畑の方
      const left = W().turnTo(p.ch, faceYaw(w.yaw), dt);
      if (P) animate(p.ch, 'idle', time);
      if (left < 0.02) { w.sub = 'act'; w.t = 0; }
      return;
    }
    // act：株ひとつ分
    w.t += dt;
    const c = w.cols[w.ci], plant = GA.plantWorld(t.plot, w.r, c);
    let doneCell = false;
    if (!P) { // 遠くて模型がない時は、時間だけ進めて結果だけ当てる
      if (w.t > 2.5) { doneCell = true; cellResult(t, w.r, c); }
    } else if (t.t === 'till') {
      const per = 1.3, n = 2, ph = (w.t % per) / per, k = Math.floor(w.t / per);
      animate(p.ch, 'idle', time); poseTill(p.ch, ph, w.hoe.a);
      if (ph > 0.6 && !w.hit && k < n) { // 刃が土に当たった：土が跳ねる（2 回目で草がうねになる）
        w.hit = true;
        P.gTool.updateMatrixWorld(true); _b.setFromObject(P.gTool.userData.blade); const at = new THREE.Vector3((_b.min.x + _b.max.x) / 2, GL.SOIL_TOP + 0.04, (_b.min.z + _b.max.z) / 2);
        const fx = Math.sin(p.ch.rotation.y), fz = Math.cos(p.ch.rotation.y);
        for (let q = 0; q < 9; q++) { const a = (q / 9 - 0.5) * 2.4; GA.spawn(q % 3 ? 'soil' : 'soilL', at, new THREE.Vector3(Math.cos(a) * fz * 0.9 + Math.sin(a) * fx * 0.9 - fx * 0.6, 2.0 + (q % 3) * 0.45, -Math.cos(a) * fx * 0.9 + Math.sin(a) * fz * 0.9 - fz * 0.6), 0.06 + (q % 2) * 0.03, 1.4); }
        const cell = GA.plots[t.plot].cells[w.r][c];
        if (cell.ground && cell.ground.userData.k === 'grass') for (let q = 0; q < 4; q++) GA.spawn('grass', at, new THREE.Vector3((q - 1.5) * 0.5, 2.4, 0.2), 0.06, 1.2);
        if (k === n - 1) { GA.setCell(t.plot, w.r, c, 'tilled', null, 0); if (S.onAct) S.onAct('till', t, c); }
      }
      if (ph < 0.3) w.hit = false;
      if (w.t >= per * n) doneCell = true;
    } else if (t.t === 'sow') {
      const per = 1.1, n = 2, ph = (w.t % per) / per;
      animate(p.ch, 'idle', time); poseSow(p.ch, ph);
      if (ph > 0.48 && ph < 0.72) { // 手から種がぱらぱら（株の所へ）
        w.sd += dt;
        while (w.sd > 0.045) {
          w.sd -= 0.045; p.ch.updateMatrixWorld(true); P.hand.getWorldPosition(_v);
          const dx = plant.x - _v.x, dz = plant.z - _v.z, L = Math.hypot(dx, dz) || 1, tf = Math.sqrt(2 * Math.max(0.2, _v.y - GL.SOIL_TOP) / 9.5) + 0.05, sp = L / tf;
          GA.spawn('seed', _v.clone(), new THREE.Vector3(dx / L * sp + (Math.random() - 0.5) * 0.4, 0.3, dz / L * sp + (Math.random() - 0.5) * 0.4), 0.045, 1.5);
        }
      }
      if (w.t >= per * n) { GA.setCell(t.plot, w.r, c, 'seed', t.crop, 0); doneCell = true; if (S.onAct) S.onAct('sow', t, c); }
    } else if (t.t === 'water') {
      animate(p.ch, 'idle', time);
      P.rarm.rotation.set(-1.15 + Math.sin(time * 1.6) * 0.04, 0, 0); holdCan(p.ch, p.ch.rotation.y);
      const sp = P.tool && P.tool.userData.spout;
      if (sp) { w.sd += dt; while (w.sd > 0.03) { w.sd -= 0.03; p.ch.updateMatrixWorld(true); sp.getWorldPosition(_v); const fx = Math.sin(p.ch.rotation.y), fz = Math.cos(p.ch.rotation.y); GA.spawn('water', _v.clone(), new THREE.Vector3(fx * 1.2 + (Math.random() - 0.5) * 0.4, 0.15 - Math.random() * 0.3, fz * 1.2 + (Math.random() - 0.5) * 0.4), 0.06, 1.5); } }
      if (w.t > 0.4) GA.setWet(t.plot, 1);
      if (w.t >= 2.4) { doneCell = true; if (S.onAct) S.onAct('water', t, c); }
    } else if (t.t === 'look') { // 実った区画の見回り：かがんで葉をのぞく（抜かない）
      animate(p.ch, 'idle', time); poseGrab(p.ch, w.grab.th * 0.7 * ease(Math.min(w.t, 2.2 - w.t) / 0.5), 0.3);
      if (w.t >= 2.2) doneCell = true;
    } else if (t.t === 'grow') { // （見本）育つのを待つ：立って見守る
      animate(p.ch, 'idle', time); P.head.rotation.x = 0.35;
      if (S.demo && S.demo.grow) S.demo.grow(t, w.r, w.t);
      if (w.t >= (t.dur || 6)) doneCell = true;
    } else if (t.t === 'harvest') { if (harvestCell(p, w, dt, time, plant, c)) doneCell = true; }
    if (!doneCell) return;
    // 次の株へ
    w.ci++; w.t = 0; w.hit = false; w.sd = 0;
    if (w.ci >= w.cols.length) {
      if (t.t === 'water' && S.onAct) S.onAct('waterDone', t);
      if (t.t === 'harvest' && w.basket && w.bMode !== 'carry') { w.sub = 'pickup'; w.t = 0; w.endAfterPickup = true; return; }
      w.state = 'pick'; return;
    }
    if (t.t === 'harvest' && w.basket && w.bMode !== 'carry') { w.sub = 'pickup'; w.t = 0; return; }
    goto(p, w, standAt(t.plot, t.side, w.cols[w.ci], w.d)); w.sub = 'go';
  }
  function cellResult(t, r, c) {
    if (t.t === 'till') GA.setCell(t.plot, r, c, 'tilled', null, 0);
    else if (t.t === 'sow') GA.setCell(t.plot, r, c, 'seed', t.crop, 0);
    else if (t.t === 'water') GA.setWet(t.plot, 1);
    else if (t.t === 'harvest') GA.setCell(t.plot, r, c, 'tilled', null, 0);
  }

  // かごを置く（setdown）・持ち上げる（pickup）：かごの方を向いて、腰を曲げて両手で。0.8 秒
  function basketStep(p, w, dt, time) {
    const P = parts(p), D = 0.8;
    w.t += dt;
    const k = ease(w.t / D), down = w.sub === 'setdown' ? k : 1 - k, f = w.bf || 1.0;
    if (w.sub === 'pickup' && w.t <= dt) { const b0 = new THREE.Vector3(); w.basket.getWorldPosition(b0); w.gPos = { x: b0.x, z: b0.z }; const by = Math.atan2(...(() => { const b = new THREE.Vector3(); w.basket.getWorldPosition(b); return [b.x - p.pos.x, b.z - p.pos.z]; })()); w.pickYaw = by; }
    if (w.sub === 'pickup' && w.t < 0.35) { // まず かごの方を向く
      const left = W().turnTo(p.ch, w.pickYaw, dt * 1.6); if (P) animate(p.ch, 'idle', time); if (left > 0.02) { w.t = Math.min(w.t, 0.34); return true; }
    }
    if (P) {
      animate(p.ch, 'idle', time);
      const th = 1.05 * Math.sin(Math.min(1, w.t / D) * Math.PI) * 0.9 + (w.sub === 'setdown' ? 0 : 0);
      poseGrab(p.ch, Math.max(0.0001, th), (1 - Math.sin(Math.min(1, w.t / D) * Math.PI)) * 0.15, true);
      // 腕の内側に、かごの横がぴったり来るように（両手の間＝かごの幅）
      P.rarm.rotation.z = 0.02; P.larm.rotation.z = -0.02;
      p.ch.updateMatrixWorld(true); P.hand.getWorldPosition(_v); leftHand(P, _v2);
      const mx = (_v.x + _v2.x) / 2, mz = (_v.z + _v2.z) / 2, my = Math.min(_v.y, _v2.y) - BASKET.h + 0.06;
      const g = w.sub === 'pickup' && w.gPos ? w.gPos : aheadOf(p, f);
      if (w.sub === 'setdown') w.bYaw = p.ch.rotation.y;
      // 置く時は手から地面へ、持ち上げる時は地面から手へ
      const a = w.sub === 'setdown' ? ease(w.t / D) : 1 - ease(w.t / D);
      const lerp = (u, v) => u + (v - u) * Math.min(1, a * 1.15);
      if (w.sub === 'setdown') basketTo(w, lerp(mx, g.x), lerp(mz, g.z), Math.max(0.02, lerp(my, 0.02)));
      else if (w.t > 0.25) basketTo(w, lerp(mx, g.x), lerp(mz, g.z), Math.max(0.02, lerp(my, 0.02)));
    }
    if (w.t < D) return true;
    if (w.sub === 'setdown') {
      if (!P) { const g = aheadOf(p, f); w.bYaw = p.ch.rotation.y; basketTo(w, g.x, g.z); }
      w.bMode = 'ground'; w.bAt = GA.toLocal(...(() => { const b = new THREE.Vector3(); w.basket.getWorldPosition(b); return [b.x, b.z]; })());
      if (w.stashing) { w.stashing = false; w.sub = 'done'; } else w.sub = 'turn';
      w.t = 0;
    } else {
      holdBasket(p, w); if (!P) w.bMode = 'carry';
      w.t = 0;
      if (w.endAfterPickup) { w.endAfterPickup = false; w.state = 'pick'; return true; }
      goto(p, w, standAt(w.task.plot, w.task.side, w.cols[w.ci], w.d)); w.sub = 'go';
    }
    return true;
  }

  // 収穫：かがむ → つかむ → 引っこ抜く（土が跳ねる）→ 立ち上がって高く見せる → かごの方を向いて入れる → 畑の方へもどる
  function harvestCell(p, w, dt, time, plant, c) {
    const t = w.task, P = parts(p), cell = GA.plots[t.plot].cells[w.r][c], g = w.grab, both = t.crop === 'pumpkin';
    const T1 = 0.7, T2 = 1.3, T3 = 2.0, T4 = 2.7, T5 = 3.5, T6 = 4.1, T7 = 4.7;
    const tt = w.t, e = (a, b) => ease((tt - a) / (b - a));
    animate(p.ch, 'idle', time);
    const bw = GA.toWorld(w.bAt.x, w.bAt.z), yawB = Math.atan2(bw.x - p.pos.x, bw.z - p.pos.z), yawP = faceYaw(w.yaw);
    const lift = both ? -1.25 : -2.3;
    if (tt < T1) poseGrab(p.ch, g.th * e(0, T1), 0, both);
    else if (tt < T2) { // つかんで、引っこ抜く（体を少し起こす）
      poseGrab(p.ch, g.th * (1 - 0.18 * e(T1, T2)), -0.12 * e(T1, T2), both);
      if (!w.hold && cell.plant) {
        const isPart = both || t.crop === 'tomato'; // かぼちゃ・トマトは実だけ（葉とつるは残る）
        const obj = isPart ? cell.plant.userData.veg : cell.plant;
        if (!isPart) { cell.plant = null; cell.key = ''; cell.pulled = true; }
        T().scene.attach(obj);
        p.ch.updateMatrixWorld(true); obj.updateMatrixWorld(true);
        // つかむ所：根の野菜は葉の付け根（原点）、実は実のまん中
        _b.setFromObject(obj); const grip = isPart ? _b.getCenter(new THREE.Vector3()) : obj.getWorldPosition(new THREE.Vector3());
        const handW = both ? handMid(P, new THREE.Vector3()) : P.hand.getWorldPosition(new THREE.Vector3());
        const q0 = obj.quaternion.clone();
        w.hold = { obj, q0, off: obj.position.clone().sub(grip).applyQuaternion(q0.clone().invert()), gap: grip.clone().sub(handW) };
        for (let q = 0; q < (isPart ? 0 : 7); q++) { const a = q / 7 * Math.PI * 2; GA.spawn(q % 2 ? 'soil' : 'soilL', new THREE.Vector3(plant.x, GL.SOIL_TOP + 0.05, plant.z), new THREE.Vector3(Math.cos(a) * 0.7, 1.7 + (q % 3) * 0.4, Math.sin(a) * 0.7), 0.06, 1.2); }
      }
    } else if (tt < T3) { const k = e(T2, T3); poseGrab(p.ch, Math.max(1e-4, g.th * 0.82 * (1 - k)), -0.12 * (1 - k), both); P.rarm.rotation.x = P.rarm.rotation.x * (1 - k) + lift * k; if (both) P.larm.rotation.x = P.larm.rotation.x * (1 - k) + lift * k; }
    else if (tt < T4) { // 見せる（少しゆらす）
      P.rarm.rotation.set(lift + Math.sin(time * 6) * 0.04, 0, both ? 0.02 : 0.1); if (both) P.larm.rotation.set(lift + Math.sin(time * 6) * 0.04, 0, -0.02);
      P.head.rotation.x = both ? 0.2 : -0.2;
    } else if (tt < T5) { // かごの方を向いて、手をかごの上へ
      W().turnTo(p.ch, yawB, dt * 1.3);
      const k = e(T4, T5); poseGrab(p.ch, Math.max(1e-4, w.bth * k), -lift * (1 - k), both);
    } else if (tt < T6) { // 放す：かごの中へ落ちる
      W().turnTo(p.ch, yawB, dt); poseGrab(p.ch, w.bth, 0, both);
      if (w.hold && !w.hold.fall) w.hold.fall = { v: 0 };
    } else if (tt < T7) { const left = W().turnTo(p.ch, yawP, dt * 1.2); poseGrab(p.ch, w.bth * (1 - e(T6, T7)), 0, both); if (tt > T7 - 0.05 && left > 0.02) w.t = T7 - 0.05; }
    else return true;
    if (w.hold) holdStep(p, w, dt, both, tt, T2, T3, t, c);
    return false;
  }
  function handMid(P, out) { P.hand.getWorldPosition(_v3); leftHand(P, out); return out.add(_v3).multiplyScalar(0.5); }
  // 持っている野菜：手（両手の間）に付いて動く。持ち上げる間に、横向き（根の野菜）／立てたまま（かぼちゃ）へ回す
  function holdStep(p, w, dt, both, tt, T2, T3, t, c) {
    const P = parts(p), H = w.hold, o = H.obj;
    p.ch.updateMatrixWorld(true);
    if (H.fall) { // 落ちる：かごの中まで
      H.fall.v += 9.5 * dt; o.position.y -= H.fall.v * dt;
      const b = new THREE.Vector3(); w.basket.getWorldPosition(b);
      if (o.position.y < b.y + BASKET.h + 0.05) { o.parent && o.parent.remove(o); w.hold = null; GA.setCell(t.plot, w.r, c, 'tilled', null, 0); basketAdd(w.basket, t.crop); if (S.onAct) S.onAct('harvest', t, c); }
      return;
    }
    const hand = both ? handMid(P, new THREE.Vector3()) : P.hand.getWorldPosition(new THREE.Vector3());
    const k = ease((tt - T2) / (T3 - T2));
    // 向き：はじめの向き → 見せる向き（根の野菜は横にして葉を外へ、実はそのまま立てる）
    _e.set(0, p.ch.rotation.y, both || t.crop === 'tomato' ? 0 : Math.PI / 2, 'YXZ'); _q1.setFromEuler(_e);
    o.quaternion.copy(H.q0).slerp(_q1, k);
    // 手との間（つかんだ時のずれ）は持ち上げる間に 0 へ（手の中に入る）
    const gap = H.gap.clone().multiplyScalar(1 - k);
    const grip = hand.add(gap);
    if (both) grip.y -= 0.02;
    o.position.copy(grip).add(H.off.clone().applyQuaternion(o.quaternion));
  }

  return { step, workers, S, busy, measure, tasksFor: (k) => tasksFor(GA, staffKeys, k), STASH };
}

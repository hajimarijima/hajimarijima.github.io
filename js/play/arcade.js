// ゲームセンター（遊ぶの村・テスト。EXTRAS の時だけ village.js から読む）
//   入口に近づくと「あそぶ」が出て、押すとゲーセンの画面が開く。クレーンゲーム・もぐらたたき・メダルゲーム。
//   島コインはまだだれも持っていない（L.coin）ので、テスト用の残高を localStorage に置く。1 回 1 枚。
//   点数・ランキング・取ったものも localStorage だけ（サーバー・data/ には書かない）。
//   コインの絵はガチャのページのドット絵のコイン（video/chira/island_coin.svg と同じ）。
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { rouletteGame } from './roulette.js';

// 両替の割合（メダルゲーム）：島コイン coins 枚 → メダル medals 枚。ここを変えるだけで画面の表示も変わる
export const EXCHANGE = { coins: 100, medals: 10 };

const FONT = '"BIZ UDPGothic", "Yu Gothic", "Meiryo", sans-serif';
const COIN_SVG = "<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 16 16' shape-rendering='crispEdges'><rect x='5' y='0' width='6' height='16' fill='#a86a10'/><rect x='0' y='5' width='16' height='6' fill='#a86a10'/><rect x='2' y='2' width='12' height='12' fill='#a86a10'/><rect x='1' y='3' width='14' height='10' fill='#a86a10'/><rect x='3' y='1' width='10' height='14' fill='#a86a10'/><rect x='5' y='1' width='6' height='14' fill='#f0b830'/><rect x='1' y='5' width='14' height='6' fill='#f0b830'/><rect x='3' y='2' width='10' height='12' fill='#f0b830'/><rect x='2' y='3' width='12' height='10' fill='#f0b830'/><rect x='4' y='3' width='8' height='10' fill='#ffd860'/><rect x='3' y='4' width='10' height='8' fill='#ffd860'/><rect x='4' y='2' width='3' height='1' fill='#fff2b8'/><rect x='2' y='4' width='1' height='3' fill='#fff2b8'/><rect x='8' y='7' width='1' height='4' fill='#b07818'/><rect x='5' y='11' width='6' height='1' fill='#b07818'/><rect x='6' y='5' width='2' height='1' fill='#b07818'/><rect x='5' y='6' width='2' height='1' fill='#b07818'/><rect x='9' y='5' width='2' height='1' fill='#b07818'/><rect x='10' y='6' width='1' height='1' fill='#b07818'/><rect x='8' y='6' width='1' height='1' fill='#b07818'/></svg>";
const COIN_URL = 'data:image/svg+xml,' + encodeURIComponent(COIN_SVG);

// ---------- 記録（localStorage だけ） ----------
const KEY = { coins: 'arcade.coins', prizes: 'arcade.prizes', rank: 'arcade.rank' };
const START_COINS = 300; // テスト用の最初の島コイン
const lsGet = (k, d) => { try { const s = localStorage.getItem(k); return s == null ? d : JSON.parse(s); } catch (e) { return d; } };
const lsSet = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* 入らなくても遊べる */ } };
export const wallet = {
  get: () => { const n = lsGet(KEY.coins, null); return Number.isInteger(n) && n >= 0 ? n : START_COINS; },
  spend(k = 1) { const n = wallet.get(); if (n < k) return false; lsSet(KEY.coins, n - k); return true; },
  add(k) { lsSet(KEY.coins, wallet.get() + k); },
};
export const prizeList = { get: () => lsGet(KEY.prizes, []), add(p) { const a = prizeList.get(); a.unshift({ ...p, d: Date.now() }); lsSet(KEY.prizes, a.slice(0, 200)); } };
// ランキング：遊びごとに上から 5 つ（点の高い順・同じ点は先の人が上）
export function addRank(game, score) {
  const r = lsGet(KEY.rank, {}); const a = (r[game] || []).concat([{ s: score, d: Date.now() }]);
  a.sort((x, y) => y.s - x.s || x.d - y.d); r[game] = a.slice(0, 5); lsSet(KEY.rank, r);
  return r[game].findIndex((e) => e.s === score) + 1;
}
const rankOf = (game) => lsGet(KEY.rank, {})[game] || [];

// ---------- 3D の部品 ----------
const M = {};
const mat = (c, o = {}) => {
  const k = [c, o.r, o.m, o.e, o.op].join('_');
  return (M[k] ||= new THREE.MeshStandardMaterial({ color: c, roughness: o.r ?? 0.6, metalness: o.m ?? 0, emissive: o.e ? c : 0x000000, emissiveIntensity: o.e || 0, transparent: o.op != null, opacity: o.op ?? 1, depthWrite: o.op == null }));
};
const sh = (m, cast = true) => { m.castShadow = cast; m.receiveShadow = true; return m; };
function rbox(par, w, h, d, x, y, z, m, r = 0.04) {
  const rr = Math.max(0.002, Math.min(r, w / 2 - 0.001, h / 2 - 0.001, d / 2 - 0.001));
  const o = sh(new THREE.Mesh(new RoundedBoxGeometry(w, h, d, 3, rr), m)); o.position.set(x, y, z); par.add(o); return o;
}
// x0..x1・y0..y1・z0..z1 の角の丸い箱
const rb = (par, x0, x1, y0, y1, z0, z1, m, r) => rbox(par, x1 - x0, y1 - y0, z1 - z0, (x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2, m, r);
function sph(par, r, x, y, z, m, sx = 1, sy = 1, sz = 1, seg = 18) { const o = sh(new THREE.Mesh(new THREE.SphereGeometry(r, seg, Math.round(seg * 0.75)), m)); o.position.set(x, y, z); o.scale.set(sx, sy, sz); par.add(o); return o; }
function cyl(par, rt, rbt, h, x, y, z, m, seg = 20) { const o = sh(new THREE.Mesh(new THREE.CylinderGeometry(rt, rbt, h, seg), m)); o.position.set(x, y, z); par.add(o); return o; }
function textTex(text, w, h, fg, bg) {
  const cv = document.createElement('canvas'); cv.width = 512; cv.height = Math.max(32, Math.round(512 * h / w));
  const g = cv.getContext('2d'); if (bg) { g.fillStyle = bg; g.fillRect(0, 0, cv.width, cv.height); }
  let fs = Math.round(cv.height * 0.78); g.font = `900 ${fs}px ${FONT}`;
  while (fs > 8 && g.measureText(text).width > cv.width * 0.9) { fs -= 2; g.font = `900 ${fs}px ${FONT}`; }
  g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineWidth = fs * 0.14; g.strokeStyle = 'rgba(0,0,0,0.55)'; g.strokeText(text, cv.width / 2, cv.height / 2 + fs * 0.05);
  g.fillStyle = fg; g.fillText(text, cv.width / 2, cv.height / 2 + fs * 0.05);
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}
// 字の板（看板の面に少し浮かせて貼る）
function label(par, text, w, h, x, y, z, fg, glow = 0.6) {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshStandardMaterial({ map: textTex(text, w, h, fg), transparent: true, alphaTest: 0.3, emissive: 0xffffff, emissiveMap: null, emissiveIntensity: 0, roughness: 0.5 }));
  m.material.emissiveMap = m.material.map; m.material.emissiveIntensity = glow; m.position.set(x, y, z); par.add(m); return m;
}
// 電球の列（光る小さな玉。土台の上に半分うめずに乗せる）
function bulbs(par, n, x0, x1, y, z, cols) { for (let i = 0; i < n; i++) { const x = x0 + (x1 - x0) * (n === 1 ? 0.5 : i / (n - 1)); sph(par, 0.035, x, y, z, mat(cols[i % cols.length], { e: 1.2, r: 0.3 }), 1, 1, 1, 10).castShadow = false; } }
// ゲーセンの部屋（床のタイル・奥の壁・ネオンの筋）
function room(scene, w = 14, back = -3.2) {
  const fl = new THREE.Mesh(new THREE.PlaneGeometry(w, 12), mat(0x2e2a48, { r: 0.8 })); fl.rotation.x = -Math.PI / 2; fl.receiveShadow = true; scene.add(fl);
  for (let i = -6; i <= 6; i++) for (let j = -3; j <= 5; j++) if ((i + j) & 1) { const t = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), mat(0x3a3460, { r: 0.8 })); t.rotation.x = -Math.PI / 2; t.position.set(i, 0.002, j); t.receiveShadow = true; scene.add(t); }
  const wall = new THREE.Mesh(new THREE.PlaneGeometry(w, 8), mat(0x241e44, { r: 0.9 })); wall.position.set(0, 4, back); wall.receiveShadow = true; scene.add(wall);
  // 壁のネオンの線は出さない（上から見ると画面の上の字幕に重なるため）
}
function lights(scene, top = 6) {
  scene.add(new THREE.HemisphereLight(0xd8d4ff, 0x40305a, 1.15));
  const d = new THREE.DirectionalLight(0xffffff, 2.0); d.position.set(1.2, top, 3.0); d.castShadow = true;
  d.shadow.mapSize.set(1024, 1024); Object.assign(d.shadow.camera, { left: -3, right: 3, top: 4, bottom: -2, near: 0.5, far: 14 }); d.shadow.bias = -0.0006; d.shadow.normalBias = 0.02;
  scene.add(d); scene.add(d.target); d.target.position.set(0, 1, 0);
  const f = new THREE.DirectionalLight(0xffe8f4, 0.7); f.position.set(-2, 2.5, 5); scene.add(f);
  return d;
}
// カメラ：中心 c・幅 w・高さ h の枠が、たて・よこどちらの画面にも入る遠さ
function fitCam(cam, aspect, c, w, h, dir) {
  const t = Math.tan(THREE.MathUtils.degToRad(cam.fov / 2));
  const dist = Math.max(h / 2 / t, w / 2 / (t * aspect)) * 1.04;
  const v = new THREE.Vector3(...dir).normalize();
  cam.aspect = aspect; cam.position.set(c[0] + v.x * dist, c[1] + v.y * dist, c[2] + v.z * dist); cam.lookAt(c[0], c[1], c[2]); cam.updateProjectionMatrix();
}

// ---------- ぬいぐるみ（足もとが y=0・正面は +z。当たりの玉はどれも縦の軸の上） ----------
export const PRIZES = [
  { k: 'bear', name: 'くま', col: 0xb57a48, sub: 0xf0d2a8 },
  { k: 'bear', name: 'しろくま', col: 0xf3f0ea, sub: 0xd8d2c8 },
  { k: 'cat', name: 'ねこ', col: 0xf2a24a, sub: 0xfff2dc },
  { k: 'rabbit', name: 'うさぎ', col: 0xffc4da, sub: 0xffffff },
  { k: 'chick', name: 'ひよこ', col: 0xffd84a, sub: 0xff9a2a },
  { k: 'penguin', name: 'ペンギン', col: 0x2f3e62, sub: 0xf6f4ee },
];
function makePlush(P) {
  const g = new THREE.Group(), C = mat(P.col, { r: 0.95 }), S = mat(P.sub, { r: 0.95 }), BK = mat(0x1a1420, { r: 0.3 }), PK = mat(0xff8aa8, { r: 0.8 });
  const eyes = (y, z, r = 0.02) => { for (const s of [-1, 1]) { sph(g, r, s * 0.048, y, z, BK, 1, 1, 0.7, 10); sph(g, r * 0.35, s * 0.048 + 0.006, y + 0.007, z + r * 0.6, mat(0xffffff, { e: 0.4 }), 1, 1, 1, 6); } };
  let spheres;
  if (P.k === 'chick') {
    sph(g, 0.2, 0, 0.2, 0, C, 1, 0.98, 0.95);
    for (const s of [-1, 1]) sph(g, 0.07, s * 0.19, 0.2, 0.0, C, 0.5, 1, 1.1);
    const beak = sh(new THREE.Mesh(new THREE.ConeGeometry(0.045, 0.09, 12), S)); beak.rotation.x = Math.PI / 2; beak.position.set(0, 0.25, 0.22); g.add(beak);
    eyes(0.3, 0.17);
    for (const s of [-1, 1]) sph(g, 0.045, s * 0.07, 0.02, 0.08, S, 1, 0.45, 1.4);
    sph(g, 0.035, 0, 0.405, 0, C, 1, 1.4, 1);
    spheres = [{ y: 0.2, r: 0.205 }, { y: 0.36, r: 0.09 }];
  } else if (P.k === 'penguin') {
    sph(g, 0.17, 0, 0.19, 0, C, 1, 1.12, 0.92);
    sph(g, 0.13, 0, 0.17, 0.05, S, 1, 1.15, 0.8);
    sph(g, 0.125, 0, 0.39, 0, C);
    sph(g, 0.08, 0, 0.37, 0.06, S, 1.1, 0.9, 0.75);
    const beak = sh(new THREE.Mesh(new THREE.ConeGeometry(0.03, 0.07, 10), mat(0xffa020, { r: 0.7 }))); beak.rotation.x = Math.PI / 2; beak.position.set(0, 0.37, 0.14); g.add(beak);
    eyes(0.41, 0.105, 0.018);
    for (const s of [-1, 1]) { sph(g, 0.06, s * 0.165, 0.2, 0, C, 0.35, 1.3, 0.8); sph(g, 0.05, s * 0.06, 0.02, 0.07, mat(0xffa020, { r: 0.7 }), 1, 0.4, 1.4); }
    spheres = [{ y: 0.19, r: 0.18 }, { y: 0.39, r: 0.13 }];
  } else {
    sph(g, 0.165, 0, 0.175, 0, C, 1, 1.05, 0.9);
    sph(g, 0.1, 0, 0.15, 0.075, S, 1, 1.1, 0.75);
    sph(g, 0.135, 0, 0.37, 0, C);
    sph(g, 0.06, 0, 0.345, 0.1, S, 1.1, 0.85, 0.8);
    sph(g, 0.02, 0, 0.365, 0.152, P.k === 'bear' ? BK : PK, 1.2, 0.8, 0.8, 10);
    eyes(0.4, 0.112);
    for (const s of [-1, 1]) { sph(g, 0.055, s * 0.155, 0.18, 0.04, C); sph(g, 0.06, s * 0.08, 0.036, 0.07, C, 1, 0.6, 1.25); }
    if (P.k === 'bear') for (const s of [-1, 1]) { sph(g, 0.05, s * 0.095, 0.47, 0, C, 1, 1, 0.7); sph(g, 0.028, s * 0.095, 0.47, 0.025, S, 1, 1, 0.5, 10); }
    if (P.k === 'cat') for (const s of [-1, 1]) { const e = sh(new THREE.Mesh(new THREE.ConeGeometry(0.05, 0.1, 4), C)); e.position.set(s * 0.08, 0.48, 0); e.rotation.set(0, Math.PI / 4, -s * 0.25); g.add(e); }
    if (P.k === 'cat') for (const s of [-1, 1]) for (const k of [0, 1]) { const w = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.004, 0.004), BK); w.position.set(s * 0.085, 0.35 + k * 0.018, 0.12); w.rotation.z = s * (k ? 0.15 : -0.1); g.add(w); }
    if (P.k === 'rabbit') for (const s of [-1, 1]) { const e = sh(new THREE.Mesh(new THREE.CapsuleGeometry(0.035, 0.13, 4, 10), C)); e.position.set(s * 0.05, 0.56, 0); e.rotation.z = -s * 0.12; g.add(e); const ie = sh(new THREE.Mesh(new THREE.CapsuleGeometry(0.018, 0.1, 4, 8), PK)); ie.position.set(s * 0.05, 0.56, 0.022); ie.rotation.z = -s * 0.12; g.add(ie); }
    spheres = [{ y: 0.175, r: 0.17 }, { y: 0.37, r: 0.14 }];
    if (P.k === 'rabbit') spheres.push({ y: 0.56, r: 0.07 });
  }
  const top = Math.max(...spheres.map((s) => s.y + s.r));
  return { g, spheres, top, head: spheres[1].y };
}

// ---------- クレーンゲーム ----------
const FY = 1.02;                                  // 台の床の高さ
const PIT = { x: 1.0, z: 0.8 };                   // 台の中の半分の幅・奥行き
const HOLE = { x0: -1.0, x1: -0.42, z0: 0.22, z1: 0.8 }; // 景品の落とし口（左手前）
const HOME = { x: -0.71, z: 0.51 };
const HY_TOP = 2.3, CLAMP = { x: 0.74, z: 0.54 };
const TH_OPEN = 1.0, TH_SHUT = 0.2, L1 = 0.22, L2 = 0.16;
function craneGame(A) {
  const scene = new THREE.Scene(); scene.background = new THREE.Color(0x1c1736);
  room(scene); lights(scene, 7);
  const BODY = mat(0xff5fa0, { r: 0.45 }), BODY2 = mat(0xd63c80, { r: 0.5 }), WH = mat(0xf4f2fa, { r: 0.4 }), DK = mat(0x231d36, { r: 0.7 }), STEEL = mat(0xc8ccd4, { r: 0.3, m: 0.5 }), GL = mat(0xd8f0ff, { r: 0.05, op: 0.12 });
  const G = new THREE.Group(); scene.add(G);
  // 土台：下の箱と、落とし口の穴が上から通る上の箱（角を丸めた押し出し）・まわりの白い帯・前の板・足
  rb(G, -1.2, 1.2, 0.08, 0.34, -1.0, 1.0, BODY, 0.06);
  { const B = 0.03, s = new THREE.Shape(); s.moveTo(-1.2 + B, -1.0 + B); s.lineTo(1.2 - B, -1.0 + B); s.lineTo(1.2 - B, 1.0 - B); s.lineTo(-1.2 + B, 1.0 - B); s.lineTo(-1.2 + B, -1.0 + B);
    const h = new THREE.Path(); h.moveTo(HOLE.x0 - B, HOLE.z0 - B); h.lineTo(HOLE.x0 - B, HOLE.z1 + B); h.lineTo(HOLE.x1 + B, HOLE.z1 + B); h.lineTo(HOLE.x1 + B, HOLE.z0 - B); h.lineTo(HOLE.x0 - B, HOLE.z0 - B); s.holes.push(h);
    const up = sh(new THREE.Mesh(new THREE.ExtrudeGeometry(s, { depth: (FY - 0.02) - 0.3 - 2 * B, bevelEnabled: true, bevelSize: B, bevelThickness: B, bevelSegments: 2 }), BODY));
    up.rotation.x = Math.PI / 2; up.position.y = FY - 0.02 - B; G.add(up);
    const chute = new THREE.Mesh(new THREE.BoxGeometry(HOLE.x1 - HOLE.x0 - 0.01, FY - 0.34, HOLE.z1 - HOLE.z0 - 0.01), new THREE.MeshStandardMaterial({ color: 0x120e20, side: THREE.BackSide, roughness: 1 }));
    chute.position.set((HOLE.x0 + HOLE.x1) / 2, (FY + 0.34) / 2, (HOLE.z0 + HOLE.z1) / 2); G.add(chute); }
  rb(G, -1.24, 1.24, 0.58, 0.7, 0.98, 1.04, WH, 0.03); rb(G, -1.24, 1.24, 0.58, 0.7, -1.04, -0.98, WH, 0.03);
  for (const sx of [-1, 1]) rb(G, sx * 1.21 - 0.03, sx * 1.21 + 0.03, 0.58, 0.7, -1.04, 1.04, WH, 0.03);
  rb(G, -0.3, 1.0, 0.16, 0.5, 1.0, 1.04, BODY2, 0.02);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) rb(G, sx * 1.1 - 0.08, sx * 1.1 + 0.08, 0, 0.1, sz * 0.9 - 0.08, sz * 0.9 + 0.08, DK, 0.02);
  // 取り出し口（前へ出た箱。中は暗い。前は開いている）
  const PX0 = -0.98, PX1 = -0.42, PY0 = 0.12, PY1 = 0.52, PZ1 = 1.34;
  rb(G, PX0 - 0.06, PX1 + 0.06, PY0 - 0.06, PY0, 1.0, PZ1, WH, 0.02);
  rb(G, PX0 - 0.06, PX1 + 0.06, PY1, PY1 + 0.06, 1.0, PZ1, WH, 0.02);
  for (const x of [PX0 - 0.06, PX1]) rb(G, x, x + 0.06, PY0, PY1, 1.0, PZ1, WH, 0.02);
  rb(G, PX0, PX1, PY0, PY1, 1.0, 1.02, DK, 0.005);
  // 札：口の真上、土台の前の面に出っぱった板（濃いピンクの縁・白い面）。字は大きく 1 行
  rb(G, -1.17, -0.31, 0.72, 0.97, 1.0, 1.045, mat(0xd63c80, { r: 0.5 }), 0.02);
  rb(G, -1.14, -0.34, 0.745, 0.945, 1.045, 1.06, WH, 0.008);
  label(G, 'とりだしぐち', 0.78, 0.19, -0.74, 0.845, 1.064, '#d0206f', 0.05);
  // 操作の台（右手前。レバーとボタン）
  rb(G, 0.05, 1.0, FY - 0.02, FY + 0.1, 0.84, 1.12, BODY2, 0.03);
  cyl(G, 0.018, 0.018, 0.14, 0.32, FY + 0.17, 0.98, STEEL, 10); sph(G, 0.045, 0.32, FY + 0.26, 0.98, mat(0xff3040, { r: 0.3 }));
  cyl(G, 0.07, 0.075, 0.03, 0.72, FY + 0.115, 0.98, mat(0x30303a)); const btn = cyl(G, 0.055, 0.055, 0.04, 0.72, FY + 0.15, 0.98, mat(0x4fd0ff, { e: 0.6, r: 0.3 }));
  // 床（落とし口のところは穴）と、落とし口の囲い（透明の板と縁）
  { const s = new THREE.Shape(); s.moveTo(-PIT.x, -PIT.z); s.lineTo(PIT.x, -PIT.z); s.lineTo(PIT.x, PIT.z); s.lineTo(-PIT.x, PIT.z); s.lineTo(-PIT.x, -PIT.z);
    const h = new THREE.Path(); h.moveTo(HOLE.x0, HOLE.z0); h.lineTo(HOLE.x0, HOLE.z1); h.lineTo(HOLE.x1, HOLE.z1); h.lineTo(HOLE.x1, HOLE.z0); h.lineTo(HOLE.x0, HOLE.z0); s.holes.push(h);
    const fl = sh(new THREE.Mesh(new THREE.ExtrudeGeometry(s, { depth: 0.04, bevelEnabled: false }), mat(0xfff0f6, { r: 0.7 })), false);
    fl.rotation.x = Math.PI / 2; fl.position.y = FY; G.add(fl); }
  const GUARD_H = 0.22, GUARDS = [{ x0: HOLE.x1, x1: HOLE.x1 + 0.03, z0: HOLE.z0, z1: HOLE.z1 }, { x0: HOLE.x0, x1: HOLE.x1 + 0.03, z0: HOLE.z0 - 0.03, z1: HOLE.z0 }];
  for (const q of GUARDS) { const m = new THREE.Mesh(new THREE.BoxGeometry(q.x1 - q.x0, GUARD_H, q.z1 - q.z0), mat(0xbfe8ff, { r: 0.1, op: 0.35 })); m.position.set((q.x0 + q.x1) / 2, FY + GUARD_H / 2, (q.z0 + q.z1) / 2); G.add(m);
    rb(G, q.x0 - 0.008, q.x1 + 0.008, FY + GUARD_H, FY + GUARD_H + 0.025, q.z0 - 0.008, q.z1 + 0.008, mat(0xffd23a, { r: 0.4 }), 0.008); }
  // ガラス・四すみの柱・上の箱（看板と電球）
  for (const s of [-1, 1]) { const f = new THREE.Mesh(new THREE.BoxGeometry(2.04, 1.6, 0.02), GL); f.position.set(0, FY + 0.8, s * 0.82); G.add(f); const sd = new THREE.Mesh(new THREE.BoxGeometry(0.02, 1.6, 1.62), GL); sd.position.set(s * 1.02, FY + 0.8, 0); G.add(sd); }
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) rb(G, sx * 1.03 - 0.05, sx * 1.03 + 0.05, FY, FY + 1.6, sz * 0.83 - 0.05, sz * 0.83 + 0.05, WH, 0.02);
  { const top = rb(G, -1.16, 1.16, FY + 1.6, FY + 2.12, -0.95, 0.95, BODY, 0.07); top.castShadow = false;
    const band = rb(G, -1.2, 1.2, FY + 1.58, FY + 1.66, -0.99, 0.99, WH, 0.03); band.castShadow = false;
    const pan = rb(G, -0.95, 0.95, FY + 1.72, FY + 2.04, 0.95, 0.99, mat(0x2a1c48, { r: 0.6 }), 0.02); pan.castShadow = false;
    label(G, 'クレーンゲーム', 1.8, 0.3, 0, FY + 1.88, 0.995, '#ffe45a', 0.9);
    bulbs(G, 14, -1.04, 1.04, FY + 2.12 + 0.034, 0.84, [0xffe45a, 0xff8ad0, 0x7ae8ff]);
    const lamp = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.02, 1.4), mat(0xffffff, { e: 1.0 })); lamp.position.set(0, FY + 1.59, 0); G.add(lamp); }
  // つり下げのレール（左右）・横の棒・台車
  for (const s of [-1, 1]) rb(G, s * 0.96 - 0.03, s * 0.96 + 0.03, 2.5, 2.56, -0.78, 0.78, STEEL, 0.01).castShadow = false;
  const bar = rbox(G, 1.98, 0.05, 0.06, 0, 2.47, 0, STEEL, 0.01); bar.castShadow = false;
  const cart = rbox(G, 0.18, 0.08, 0.16, 0, 2.44, 0, mat(0x3a3a48, { r: 0.4 }), 0.02);
  const cable = cyl(G, 0.008, 0.008, 1, 0, 2.3, 0, mat(0x222228), 6);
  // つめ（3 本。根もとで開いて、ひざで内へ曲がる）
  const claw = new THREE.Group(); G.add(claw);
  cyl(claw, 0.075, 0.085, 0.12, 0, 0.06, 0, STEEL); cyl(claw, 0.04, 0.04, 0.04, 0, 0.14, 0, mat(0x3a3a48));
  const pivs = [], samples = [];
  for (let i = 0; i < 3; i++) {
    const root = new THREE.Group(); root.rotation.y = i * Math.PI * 2 / 3 + Math.PI / 2; claw.add(root);
    const piv = new THREE.Group(); piv.position.set(0.06, 0.01, 0); root.add(piv); pivs.push(piv);
    rbox(piv, 0.028, L1, 0.045, 0, -L1 / 2, 0, STEEL, 0.01);
    const knee = new THREE.Group(); knee.position.set(0, -L1, 0); knee.rotation.z = -0.7; piv.add(knee);
    sph(knee, 0.024, 0, 0, 0, STEEL, 1, 1, 1, 10);
    rbox(knee, 0.024, L2, 0.04, 0, -L2 / 2, 0, STEEL, 0.01);
    sph(knee, 0.02, 0, -L2, 0, mat(0x3a3a48), 1, 1, 1, 8);
    for (const [p, y] of [[piv, 0], [piv, -L1 / 2], [knee, 0], [knee, -L2 / 2], [knee, -L2]]) { const o = new THREE.Object3D(); o.position.y = y; p.add(o); samples.push(o); }
  }
  for (const [x, z] of [[0, 0], [0.07, 0], [-0.07, 0], [0, 0.07], [0, -0.07]]) { const o = new THREE.Object3D(); o.position.set(x, 0, z); claw.add(o); samples.push(o); }
  // 景品
  const prizes = [];
  const freeAt = (x, z, skip) => Math.abs(x) <= PIT.x - 0.22 && Math.abs(z) <= PIT.z - 0.22 && !(x < HOLE.x1 + 0.25 && z > HOLE.z0 - 0.25) && prizes.every((p) => p === skip || p.state !== 'pit' || Math.hypot(p.x - x, p.z - z) >= 0.5);
  function spot(x0, z0, skip) {
    for (let r = 0; r < 2.4; r += 0.04) for (let i = 0, n = r ? 18 : 1; i < n; i++) { const a = (i / n) * Math.PI * 2, x = x0 + Math.cos(a) * r, z = z0 + Math.sin(a) * r; if (freeAt(x, z, skip)) return { x, z }; }
    return null;
  }
  function addPrize(x, z, P, grow) {
    const b = makePlush(P), s = 0.92 + Math.random() * 0.12, p = { P, ...b, s, x, z, y: FY, yaw: (Math.random() - 0.5) * 0.9, state: 'pit', grow: grow ? 0 : 1 };
    b.g.scale.setScalar(s * (grow ? 0.01 : 1)); G.add(b.g); prizes.push(p); place(p); return p;
  }
  const place = (p) => { p.g.position.set(p.x, p.y, p.z); p.g.rotation.y = p.yaw; };
  { let n = 0; for (let k = 0; k < 400 && n < 10; k++) { const x = (Math.random() * 2 - 1) * (PIT.x - 0.22), z = (Math.random() * 2 - 1) * (PIT.z - 0.22); if (freeAt(x, z)) { addPrize(x, z, PRIZES[n % PRIZES.length]); n++; } } }
  // つめの状態
  const C = { x: HOME.x, z: HOME.z, hy: HY_TOP, th: TH_OPEN, st: 'idle', t: 0, grab: null, win: null, slipAt: -1, input: { x: 0, z: 0 } };
  const _w = new THREE.Vector3();
  function pose() {
    claw.position.set(C.x, C.hy, C.z); pivs.forEach((p) => { p.rotation.z = C.th; });
    bar.position.z = C.z; cart.position.set(C.x, 2.44, C.z);
    const top = C.hy + 0.16, len = 2.4 - top; cable.scale.y = Math.max(0.01, len); cable.position.set(C.x, top + len / 2, C.z);
    G.updateMatrixWorld(true);
    if (C.grab) { C.grab.x = C.x + C.grab.ox; C.grab.z = C.z + C.grab.oz; C.grab.y = C.hy + C.grab.oy; place(C.grab); }
  }
  // つめが物に当たっているか（床・落とし口の囲い・景品の玉）
  function hits(only) {
    for (const o of samples) {
      o.getWorldPosition(_w); if (_w.y < FY + 0.012) return 'floor';
      for (const q of GUARDS) if (_w.x > q.x0 - 0.015 && _w.x < q.x1 + 0.015 && _w.z > q.z0 - 0.015 && _w.z < q.z1 + 0.015 && _w.y < FY + GUARD_H + 0.04) return 'guard';
      if (_w.x > HOLE.x0 && _w.x < HOLE.x1 && _w.z > HOLE.z0 && _w.z < HOLE.z1 && _w.y < FY + 0.05) return 'guard';
      for (const p of prizes) {
        if (p.state !== 'pit' || p === C.grab || (only && p !== only)) continue;
        for (const s of p.spheres) if (Math.hypot(_w.x - p.x, _w.y - (p.y + s.y * p.s), _w.z - p.z) < s.r * p.s + 0.012) return p;
      }
    }
    return null;
  }
  const near = () => { let best = null, bd = 9; for (const p of prizes) if (p.state === 'pit') { const d = Math.hypot(p.x - C.x, p.z - C.z); if (d < bd) { bd = d; best = p; } } return { p: best, d: bd }; };
  function insert() {
    if (C.st !== 'idle') return;
    if (!A.spend()) { A.say('コインが足りません'); return; }
    C.st = 'ready'; A.say('動かして「さげる」'); A.ctlUi();
  }
  function drop() { if (C.st !== 'ready') return; C.st = 'down'; C.input = { x: 0, z: 0 }; A.say('つかめるかな…'); A.ctlUi(); }
  function fall(p, win) {
    p.state = 'fall'; p.vy = 0; p.win = win;
    // 落ちる所：あいている床（ほかの景品に重ならない所）か、落とし口のまん中（囲いに当たらない）。上の方にいる間に横へずれる
    if (!win) { const s = spot(p.x, p.z, p); p.to = s || { x: p.x, z: p.z }; } else p.to = { x: (HOLE.x0 + HOLE.x1) / 2, z: (HOLE.z0 + HOLE.z1) / 2 };
    p.fx = p.x; p.fz = p.z; p.y0 = p.y;
  }
  function done(msg) { C.st = 'home'; A.say(msg); }
  function update(dt) {
    const sp = 0.75;
    btn.material = C.st === 'ready' ? mat(0x4fd0ff, { e: 0.9, r: 0.3 }) : mat(0x4fd0ff, { e: 0.15, r: 0.3 });
    if (C.st === 'ready') {
      C.x = THREE.MathUtils.clamp(C.x + C.input.x * sp * dt, -CLAMP.x, CLAMP.x); C.z = THREE.MathUtils.clamp(C.z + C.input.z * sp * dt, -CLAMP.z, CLAMP.z);
    } else if (C.st === 'down') {
      const y0 = C.hy; C.hy -= 0.85 * dt; pose();
      const h = hits();
      if (h) {
        C.hy = y0; pose();
        // つめの先が頭の玉のまん中より下まで入ったら、つかめるかも
        const { p, d } = near(); let deep = false;
        if (p && d < 0.15) { let low = 9; for (let i = 4; i < 15; i += 5) { samples[i].getWorldPosition(_w); low = Math.min(low, _w.y); } deep = low < p.y + p.head * p.s; }
        C.cand = deep ? p : null; C.cd = d; C.st = 'close'; C.t = 0;
        C.dbg = { deep, d: +d.toFixed(3), hy: +C.hy.toFixed(3), hit: typeof h === 'string' ? h : h === p ? 'target' : 'other' }; // 確かめ用
      } else if (C.hy < FY - 0.2) { C.st = 'close'; C.t = 0; C.cand = null; }
    } else if (C.st === 'close') {
      C.t += dt;
      if (!C.stuck) {
        // 閉じるとつめの先が下がるので、床に当たる分はつめごと少し上げる（床にめりこまない）
        const th0 = C.th, hy0 = C.hy; C.th = Math.max(TH_SHUT, C.th - 1.6 * dt); pose();
        let h = hits(); for (let k = 0; h === 'floor' && k < 30; k++) { C.hy += 0.005; pose(); h = hits(); }
        if (h) { C.th = th0; C.hy = hy0; C.stuck = true; pose(); } else if (C.th <= TH_SHUT) C.stuck = true;
      }
      if (C.t > 0.9) {
        C.stuck = false;
        const luck = A.luck != null ? A.luck : Math.random();
        if (C.cand && luck < 0.88 - C.cd * 3) { const p = C.cand; C.grab = p; p.state = 'held'; p.ox = p.x - C.x; p.oz = p.z - C.z; p.oy = p.y - C.hy; C.slipAt = (A.luck != null ? 1 - A.luck : Math.random()) < 0.28 ? 0.35 + Math.random() * 0.5 : -1; }
        C.st = 'up'; C.t = 0;
      }
    } else if (C.st === 'up') {
      C.hy = Math.min(HY_TOP, C.hy + 0.6 * dt); pose();
      if (C.grab && C.slipAt >= 0 && C.slipAt < 0.2 && C.hy > FY + 0.9) { const p = C.grab; C.grab = null; fall(p, false); A.say('あっ、落ちた！'); }
      if (C.hy >= HY_TOP) { C.st = 'carry'; C.t = 0; if (!C.grab && !A.msgHas('落ちた')) A.say('ざんねん…'); }
    } else if (C.st === 'carry') {
      C.t += dt;
      const dx = HOME.x - C.x, dz = HOME.z - C.z, dl = Math.hypot(dx, dz), st = sp * 0.8 * dt;
      if (dl <= st) { C.x = HOME.x; C.z = HOME.z; C.st = 'release'; C.t = 0; } else { C.x += dx / dl * st; C.z += dz / dl * st; }
      if (C.grab && C.slipAt >= 0.2 && C.t > C.slipAt * 2) { const p = C.grab; C.grab = null; const inHole = p.x > HOLE.x0 + 0.15 && p.x < HOLE.x1 - 0.15 && p.z > HOLE.z0 + 0.15 && p.z < HOLE.z1 - 0.15; fall(p, inHole); A.say(inHole ? 'ラッキー！' : 'あっ、落ちた！'); }
    } else if (C.st === 'release') {
      C.t += dt; C.th = Math.min(TH_OPEN, C.th + 1.6 * dt);
      if (C.grab && C.t > 0.25) { const p = C.grab; C.grab = null; fall(p, true); }
      if (C.t > 1.0 && !prizes.some((p) => p.state === 'fall')) { if (C.st === 'release') { C.st = 'idle'; if (!A.msgHas('取れた') && !A.msgHas('落ちた') && !A.msgHas('ざんねん')) A.say('ざんねん…'); A.ctlUi(); } }
    } else if (C.st === 'home') { C.st = 'idle'; A.ctlUi(); }
    // つめが開くのは「落とし口の上で離す時（release）」と「つかみ損ねた時（つかんでいない up・carry）」と、遊ぶ前だけ。
    //   つかんでいる間（up・carry）は、はさんだ角度のまま閉じておく
    const holding = (C.grab && (C.st === 'up' || C.st === 'carry')) || (C.st === 'up' && C.hy < FY + 0.95); // 低い所ではまわりの景品に当たらないよう、上がりきるまで開かない
    if (C.st !== 'close' && C.st !== 'release' && !holding) C.th = Math.min(TH_OPEN, C.th + 1.6 * dt);
    pose();
    // 落ちる景品
    for (const p of prizes) {
      if (p.state === 'fall') {
        p.vy -= 7.5 * dt; p.y += p.vy * dt;
        if (p.to) { const k = THREE.MathUtils.clamp((p.y0 - p.y) / 0.1, 0, 1), e = k * (2 - k); p.x = p.fx + (p.to.x - p.fx) * e; p.z = p.fz + (p.to.z - p.fz) * e; }
        if (!p.win && p.y <= FY) { p.y = FY; p.state = 'pit'; p.yaw += (Math.random() - 0.5) * 0.6; if (p.to) { p.x = p.to.x; p.z = p.to.z; } }
        if (p.win && p.y < 0.36) { win(p); }
        place(p);
      } else if (p.state === 'port') {
        p.t += dt;
        if (p.t > 2.6) { G.remove(p.g); p.state = 'gone'; }
      }
      if (p.grow < 1) { p.grow = Math.min(1, p.grow + dt * 2.5); p.g.scale.setScalar(p.s * (0.01 + 0.99 * p.grow)); }
    }
    for (let i = prizes.length - 1; i >= 0; i--) if (prizes[i].state === 'gone') prizes.splice(i, 1);
  }
  function win(p) {
    // 取り出し口に出てくる（口の中に入る大きさに小さく）
    p.state = 'port'; p.t = 0; const k = Math.min(0.66, (PY1 - PY0 - 0.04) / (p.top * p.s)); p.g.scale.setScalar(p.s * k);
    p.x = (PX0 + PX1) / 2; p.z = 1.02 + 0.21 * p.s * k + 0.02; p.y = PY0; p.yaw = 0.15; place(p);
    A.prize({ k: p.P.k, name: p.P.name, col: p.P.col });
    A.say(`取れた！ ${p.P.name}`);
    if (C.st === 'release' || C.st === 'carry' || C.st === 'up') { /* つめはそのまま帰る */ }
    setTimeout(() => { const s = spot((Math.random() - 0.3) * 1.2, (Math.random() - 0.5) * 0.9); if (s) addPrize(s.x, s.z, PRIZES[Math.floor(Math.random() * PRIZES.length)], true); }, 900);
  }
  pose();
  return {
    scene, C, prizes,
    view: (cam, aspect) => fitCam(cam, aspect, [0, 1.5, 0.5], 2.75, 4.0, [0, 0.3, 1]), // 横長の画面ではクレーンが高さの 8 割ほど
    update, insert, drop, hits,
    tap() {},
    busy: () => C.st !== 'idle',
    ctl(el) {
      const st = C.st;
      const arr = (deg) => `<svg viewBox="0 0 20 20" width="20" height="20" style="transform:rotate(${deg}deg)"><path d="M6 3 L16 10 L6 17 Z" fill="#fff"/></svg>`;
      el.innerHTML = `<button type="button" class="pad" data-d="-1,0" aria-label="左">${arr(180)}</button><button type="button" class="pad" data-d="0,-1" aria-label="奥">${arr(-90)}</button><button type="button" class="pad" data-d="0,1" aria-label="手前">${arr(90)}</button><button type="button" class="pad" data-d="1,0" aria-label="右">${arr(0)}</button>` +
        (st === 'ready' ? '<button type="button" class="big" data-a="drop">さげる</button>' : `<button type="button" class="big" data-a="ins"${st === 'idle' ? '' : ' disabled'}><img src="${COIN_URL}" alt="">1 枚で遊ぶ</button>`);
      el.querySelectorAll('.pad').forEach((b) => {
        b.disabled = st !== 'ready';
        const [dx, dz] = b.dataset.d.split(',').map(Number);
        const on = (e) => { e.preventDefault(); if (C.st === 'ready') { C.input = { x: dx, z: dz }; b.classList.add('on'); } };
        const off = () => { if (C.input.x === dx && C.input.z === dz) C.input = { x: 0, z: 0 }; b.classList.remove('on'); };
        b.addEventListener('pointerdown', on); for (const ev of ['pointerup', 'pointerleave', 'pointercancel']) b.addEventListener(ev, off);
      });
      const big = el.querySelector('.big'); big.onclick = () => (big.dataset.a === 'drop' ? drop() : insert());
    },
    key(e, down) {
      const m = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
      if (m && C.st === 'ready') { if (down) C.input = { x: m[0], z: m[1] }; else if (C.input.x === m[0] && C.input.z === m[1]) C.input = { x: 0, z: 0 }; return true; }
      if (down && (e.key === ' ' || e.key === 'Enter')) { if (C.st === 'ready') drop(); else insert(); return true; }
      return false;
    },
    hud: () => '',
    start: () => A.say('1 枚入れてね'),
  };
}

// ---------- もぐらたたき ----------
const MOLE_T = 30;
function moleGame(A) {
  const scene = new THREE.Scene(); scene.background = new THREE.Color(0x1c1736);
  room(scene); lights(scene, 7);
  const G = new THREE.Group(); scene.add(G);
  const TOP = 1.0, PT = 0.08, HR = 0.27, W = 3.0, D = 2.2;
  const GRN = mat(0x3bb36a, { r: 0.55 }), GRN2 = mat(0x2a8a50, { r: 0.6 }), WOOD = mat(0xc8894a, { r: 0.7 }), DK = mat(0x15101e, { r: 0.9 });
  // 箱（4 枚の壁と底。中は暗い）・前の看板・足
  rb(G, -W / 2, W / 2, 0.06, 0.12, -D / 2, D / 2, DK, 0.02);
  rb(G, -W / 2, W / 2, 0.06, TOP, D / 2 - 0.12, D / 2, GRN, 0.05); rb(G, -W / 2, W / 2, 0.06, TOP, -D / 2, -D / 2 + 0.12, GRN, 0.05);
  for (const s of [-1, 1]) rb(G, s * W / 2 - (s > 0 ? 0.12 : 0), s * W / 2 + (s < 0 ? 0.12 : 0), 0.06, TOP, -D / 2 + 0.1, D / 2 - 0.1, GRN, 0.05);
  rb(G, -W / 2 - 0.04, W / 2 + 0.04, 0.0, 0.1, -D / 2 - 0.04, D / 2 + 0.04, GRN2, 0.03);
  rb(G, -1.2, 1.2, 0.22, 0.74, D / 2, D / 2 + 0.06, mat(0xffe9a8, { r: 0.6 }), 0.03);
  label(G, 'もぐらたたき', 2.2, 0.42, 0, 0.48, D / 2 + 0.065, '#e2462e', 0.15);
  // 天板（穴が 9 つ・ふちが丸い）
  const COLS = [-0.92, 0, 0.92], ROWS = [-0.62, 0.02, 0.66], holes = [];
  { const s = new THREE.Shape(); s.moveTo(-W / 2 + 0.06, -D / 2 + 0.06); s.lineTo(W / 2 - 0.06, -D / 2 + 0.06); s.lineTo(W / 2 - 0.06, D / 2 - 0.06); s.lineTo(-W / 2 + 0.06, D / 2 - 0.06); s.lineTo(-W / 2 + 0.06, -D / 2 + 0.06);
    for (const z of ROWS) for (const x of COLS) { const h = new THREE.Path(); h.absarc(x, z, HR, 0, Math.PI * 2, true); s.holes.push(h); holes.push({ x, z }); }
    const tp = sh(new THREE.Mesh(new THREE.ExtrudeGeometry(s, { depth: PT - 0.02, bevelEnabled: true, bevelSize: 0.012, bevelThickness: 0.01, bevelSegments: 2, curveSegments: 40 }), WOOD));
    tp.rotation.x = Math.PI / 2; tp.position.y = TOP + PT - 0.01; G.add(tp); }
  const tube = new THREE.MeshStandardMaterial({ color: 0x1a1226, side: THREE.BackSide, roughness: 1 });
  for (const h of holes) {
    const rim = sh(new THREE.Mesh(new THREE.TorusGeometry(HR + 0.01, 0.035, 10, 40), mat(0x8a5a2a, { r: 0.5 }))); rim.rotation.x = Math.PI / 2; rim.position.set(h.x, TOP + PT + 0.012, h.z); G.add(rim);
    const tb = new THREE.Mesh(new THREE.CylinderGeometry(HR - 0.002, HR - 0.002, 0.5, 32, 1, true), tube); tb.position.set(h.x, TOP + PT - 0.25, h.z); G.add(tb);
  }
  // もぐら（カプセルの体・鼻先・目・ほっぺ。金のもぐらはヘルメット）
  const MH = 0.72, UP = TOP + PT + 0.44 - MH / 2, DOWN = TOP - 0.06 - MH / 2;
  const moles = holes.map((h) => {
    const g = new THREE.Group(); g.position.set(h.x, DOWN, h.z); G.add(g);
    const body = sh(new THREE.Mesh(new THREE.CapsuleGeometry(0.2, MH - 0.4, 6, 20), mat(0x7a5236, { r: 0.85 }))); g.add(body);
    sph(g, 0.15, 0, -0.05, 0.08, mat(0xc89a72, { r: 0.85 }), 1, 1.2, 0.8);
    sph(g, 0.085, 0, 0.06, 0.15, mat(0xe8c0a0, { r: 0.8 }), 1.15, 0.85, 0.9);
    sph(g, 0.04, 0, 0.09, 0.225, mat(0xff6a8a, { r: 0.35 }), 1, 0.85, 1);
    for (const s of [-1, 1]) { sph(g, 0.03, s * 0.075, 0.17, 0.165, mat(0x151018, { r: 0.25 }), 1, 1.15, 0.7, 12); sph(g, 0.009, s * 0.075 + 0.008, 0.183, 0.185, mat(0xffffff, { e: 0.5 }), 1, 1, 1, 6); sph(g, 0.035, s * 0.12, 0.06, 0.15, mat(0xff9ab0, { r: 0.9 }), 1, 0.7, 0.5, 10); }
    const hat = new THREE.Group(); g.add(hat); hat.visible = false;
    // ヘルメット：頭の丸みにかぶせる（つばの内側は頭の面にふれる高さ）。目より上
    const HY = MH / 2 - 0.2 + 0.075, dome = sh(new THREE.Mesh(new THREE.SphereGeometry(0.21, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2), mat(0xffd23a, { r: 0.3, m: 0.3 }))); dome.position.y = HY; hat.add(dome);
    const brim = sh(new THREE.Mesh(new THREE.CylinderGeometry(0.23, 0.23, 0.025, 28, 1, true), mat(0xffd23a, { r: 0.3, m: 0.3 }))); brim.position.y = HY; hat.add(brim);
    const brimTop = sh(new THREE.Mesh(new THREE.RingGeometry(Math.sqrt(0.2 * 0.2 - 0.075 * 0.075) - 0.003, 0.23, 28), mat(0xffd23a, { r: 0.3, m: 0.3 }))); brimTop.rotation.x = -Math.PI / 2; brimTop.position.y = HY + 0.0125; hat.add(brimTop);
    const brimBot = brimTop.clone(); brimBot.rotation.x = Math.PI / 2; brimBot.position.y = HY - 0.0125; hat.add(brimBot);
    g.visible = false;
    return { g, body, hat, x: h.x, z: h.z, k: 0, st: 'down', t: 0, life: 0, gold: false };
  });
  // ハンマー（ピコピコ。頭は横の筒・柄は手前へ）
  const ham = new THREE.Group(); scene.add(ham); ham.visible = false;
  { const hd = sh(new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.13, 0.34, 24), mat(0xff4060, { r: 0.4 }))); hd.rotation.z = Math.PI / 2; hd.position.set(0, 0, -0.62); ham.add(hd);
    for (const s of [-1, 1]) { const c = sh(new THREE.Mesh(new THREE.CylinderGeometry(0.135, 0.135, 0.05, 24), mat(0xffe45a, { r: 0.4 }))); c.rotation.z = Math.PI / 2; c.position.set(s * 0.17, 0, -0.62); ham.add(c); }
    const hd2 = sh(new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.5, 12), mat(0xffe45a, { r: 0.5 }))); hd2.rotation.x = Math.PI / 2; hd2.position.set(0, 0, -0.35); ham.add(hd2); }
  const S = { st: 'idle', left: MOLE_T, score: 0, next: 0, hamT: -1 };
  function insert() { if (S.st !== 'idle') return; if (!A.spend()) { A.say('コインが足りません'); return; } Object.assign(S, { st: 'play', left: MOLE_T, score: 0, next: 0.4 }); A.say('出てきたらタップ！'); A.ctlUi(); }
  function update(dt) {
    if (S.st === 'play') {
      S.left -= dt;
      if (S.left <= 0) { S.left = 0; S.st = 'idle'; moles.forEach((m) => { if (m.st !== 'down') m.st = 'hide'; }); const r = addRank('mole', S.score); A.say(`おしまい！ ${S.score} 点${r === 1 ? '（1 位）' : ''}`); A.ctlUi(); }
      S.next -= dt;
      if (S.st === 'play' && S.next <= 0) {
        const free = moles.filter((m) => m.st === 'down'); const sp = 1 - (MOLE_T - S.left) / MOLE_T * 0.45;
        if (free.length) { const m = free[Math.floor(Math.random() * free.length)]; m.st = 'rise'; m.life = (0.75 + Math.random() * 0.55) * sp; m.gold = Math.random() < 0.12; m.hat.visible = m.gold; m.body.material = mat(m.gold ? 0xd8a838 : 0x7a5236, { r: m.gold ? 0.4 : 0.85, m: m.gold ? 0.3 : 0 }); m.g.visible = true; m.g.scale.set(1, 1, 1); }
        S.next = (0.35 + Math.random() * 0.45) * sp;
      }
    }
    for (const m of moles) {
      if (m.st === 'rise') { m.k = Math.min(1, m.k + dt * 6); if (m.k >= 1) { m.st = 'up'; m.t = 0; } }
      else if (m.st === 'up') { m.t += dt; if (m.t > m.life) m.st = 'hide'; }
      else if (m.st === 'hide') { m.k = Math.max(0, m.k - dt * 5); if (m.k <= 0) { m.st = 'down'; m.g.visible = false; } }
      else if (m.st === 'hit') { m.t += dt; m.g.scale.set(1 + 0.15 * Math.max(0, 1 - m.t * 4), Math.max(0.7, 1 - m.t * 2), 1); if (m.t > 0.18) { m.k = Math.max(0, m.k - dt * 7); if (m.k <= 0) { m.st = 'down'; m.g.visible = false; m.g.scale.set(1, 1, 1); } } }
      const e = m.st === 'hit' ? m.k : 1 - Math.pow(1 - m.k, 2.4);
      m.g.position.y = DOWN + (UP - DOWN) * e + (m.st === 'hit' ? -(1 - m.g.scale.y) * MH / 2 : 0);
    }
    if (S.hamT >= 0) {
      S.hamT += dt; const t = S.hamT;
      ham.rotation.x = t < 0.07 ? 0.9 * (1 - t / 0.07) : t < 0.2 ? 0 : Math.min(0.9, (t - 0.2) * 6);
      if (t > 0.42) { ham.visible = false; S.hamT = -1; }
    }
  }
  const ray = new THREE.Raycaster();
  function tap(r) {
    if (S.st !== 'play') return;
    ray.ray.copy(r);
    const live = moles.filter((m) => (m.st === 'up' || m.st === 'rise') && m.k > 0.35);
    const hit = ray.intersectObjects(live.map((m) => m.g), true)[0];
    if (!hit) return;
    let o = hit.object; const m = live.find((q) => { let p = o; while (p) { if (p === q.g) return true; p = p.parent; } return false; });
    if (!m) return;
    m.st = 'hit'; m.t = 0; const pts = m.gold ? 3 : 1; S.score += pts;
    // ハンマーの頭の下が、もぐらの頭のてっぺんにちょうど当たる所
    const topY = m.g.position.y + MH / 2;
    ham.position.set(m.x, topY + 0.13, m.z + 0.62); ham.rotation.x = 0.9; ham.visible = true; S.hamT = 0;
    A.pop(`+${pts}`, new THREE.Vector3(m.x, topY + 0.3, m.z), m.gold ? '#ffd23a' : '#ffffff');
  }
  return {
    scene, S, moles,
    view: (cam, aspect) => fitCam(cam, aspect, [0, 0.85, 0.15], 3.3, 3.1, [0, 1.05, 1]),
    update, insert, tap, busy: () => S.st !== 'idle',
    ctl(el) { el.innerHTML = `<button type="button" class="big" data-a="ins"${S.st === 'idle' ? '' : ' disabled'}><img src="${COIN_URL}" alt="">1 枚で遊ぶ</button>`; el.querySelector('.big').onclick = insert; },
    key: (e, down) => { if (down && (e.key === ' ' || e.key === 'Enter')) { insert(); return true; } return false; },
    hud: () => `<span>のこり ${Math.ceil(S.left)} 秒</span><span>${S.score} 点</span>`,
    start: () => A.say('1 枚で 30 秒'),
  };
}

// ---------- メダルゲーム ----------
//   島コインをメダルに替える（割合は先頭の EXCHANGE）。投入口を左右に動かして「入れる」。台は 3 段：
//   いちばん上のステージ → 2 段目の押し台（前後と左右にゆれる。上のメダルは左右へ流れ、壁で回り込む）→ 下の床。
//   前のふちから落ちたメダルは筒を通って受け皿に出て、持ちメダルにもどる。
//   ステージの前を左右に動くチャンスの穴：メダルが入るとまとめて降る。ときどき出るボールが入ると、上のらせんのタワーを回って下り、
//   下の皿の当たりの穴ならジャックポット（メダルがたくさん降る）、外れの穴なら少しだけ。持ちメダルの数は localStorage。
const MED = { r: 0.058, h: 0.016 };
export const medals = {
  get: () => { const n = lsGet('arcade.medals', 0); return Number.isInteger(n) && n >= 0 ? n : 0; },
  set: (n) => lsSet('arcade.medals', Math.max(0, n | 0)),
};
function medalGame(A) {
  const scene = new THREE.Scene(); scene.background = new THREE.Color(0x1c1736);
  room(scene); const sun = lights(scene, 7); sun.position.set(0.6, 7, 3.2);
  const G = new THREE.Group(); scene.add(G);
  const FY = 1.0, W = 0.9, FE = 0.55, WB = -0.86, PH = 0.13, PZ0 = -0.56, PZ1 = -0.2, STY = 1.5;
  const BODY = mat(0x2f6fd8, { r: 0.45 }), BODY2 = mat(0x1f4fa8, { r: 0.5 }), CHROME = mat(0xdfe4ec, { r: 0.22, m: 0.75 }), GOLDM = mat(0xffc83a, { r: 0.3, m: 0.6 }), DK = mat(0x15122a, { r: 0.8 });
  // 台：土台（前の面は床の前のふちと同じ所）・遊ぶ床・左右の壁（上に光る縁）・前の払い出し口
  rb(G, -1.05, 1.05, 0.08, FY - 0.03, -1.5, FE, BODY, 0.03);
  rb(G, -W, W, FY - 0.03, FY, -1.5, FE, mat(0xb8d8f0, { r: 0.35, m: 0.2 }), 0.004);
  for (const s of [-1, 1]) {
    const X = (a, b) => (s > 0 ? [a, b] : [-b, -a]);
    // 壁：押し台が左右にゆれて入りこむ横の口（押し台の高さ・押し台が動く所だけ）をあけ、外を板でふさぐ
    rb(G, ...X(W, W + 0.1), FY + PH + 0.006, FY + 0.5, -1.5, FE, BODY2, 0.02);
    rb(G, ...X(W, W + 0.1), FY - 0.03, FY + PH + 0.006, PZ1 + 0.004, FE, BODY2, 0.01);
    rb(G, ...X(W, W + 0.2), FY + PH + 0.006, FY + PH + 0.03, -1.5, PZ1 + 0.004, BODY2, 0.006);
    rb(G, ...X(1.05, 1.1), 0.08, FY + PH + 0.03, -1.5, PZ1 + 0.004, BODY2, 0.01);
    const gl = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.6, 1.55), mat(0xd8f0ff, { r: 0.05, op: 0.14 })); gl.position.set(s * (W + 0.05), FY + 0.8, -0.22); G.add(gl);
    rb(G, s * (W + 0.05) - 0.04, s * (W + 0.05) + 0.04, FY + 0.5, FY + 1.1, FE - 0.06, FE + 0.02, CHROME, 0.015);
    rb(G, s > 0 ? W : -W - 0.1, s > 0 ? W + 0.1 : -W, FY + 0.5, FY + 0.515, -1.0, FE - 0.07, mat(0x36e2ff, { e: 1.0, r: 0.3 }), 0.006); // 壁の上の光る縁
  }
  // 払い出し口：前のふちから下へななめの板と、手前の受け皿
  //   受け皿：底・前と左右の低い壁・金のふち（上はあけておく。落ちてくるメダルが通る）
  { rb(G, -0.77, 0.77, 0.3, 0.36, FE, 1.02, CHROME, 0.02);
    rb(G, -0.77, 0.77, 0.36, 0.5, 0.98, 1.02, CHROME, 0.015); for (const s of [-1, 1]) rb(G, s * 0.77 - 0.02, s * 0.77 + 0.02, 0.36, 0.5, FE, 1.02, CHROME, 0.01);
    rb(G, -0.8, 0.8, 0.5, 0.54, 0.97, 1.04, mat(0xffd23a, { r: 0.4 }), 0.015); for (const s of [-1, 1]) rb(G, s * 0.77 - 0.03, s * 0.77 + 0.03, 0.5, 0.54, FE, 1.04, mat(0xffd23a, { r: 0.4 }), 0.01);
    label(G, 'はらいだし', 0.9, 0.12, 0, 0.43, 1.025, '#1f4fa8', 0.1);
    // 落ちる道（筒）：床の前のふちから受け皿の上まで。左右の板・奥の暗い板・前はうすいスモークの板（中を落ちるメダルが見える）と銀のわく
    const CH = { z1: FE + 0.14, y0: 0.56, top: FY + 0.03 };
    for (const s of [-1, 1]) rb(G, s > 0 ? W : -W - 0.04, s > 0 ? W + 0.04 : -W, CH.y0, CH.top, FE, CH.z1 + 0.02, BODY2, 0.01);
    rb(G, -W, W, CH.y0, FY - 0.004, FE, FE + 0.002, DK, 0.001);
    rb(G, -W, W, CH.y0 + 0.02, CH.top - 0.02, CH.z1, CH.z1 + 0.012, mat(0x9ad8ff, { r: 0.08, m: 0.1, op: 0.3 }), 0.004);
    rb(G, -W - 0.04, W + 0.04, CH.top - 0.02, CH.top + 0.01, CH.z1 - 0.002, CH.z1 + 0.024, CHROME, 0.008);
    rb(G, -W - 0.04, W + 0.04, CH.y0 - 0.002, CH.y0 + 0.02, CH.z1 - 0.002, CH.z1 + 0.024, CHROME, 0.008); }
  // うしろの柱と看板・電球・ステージ（入れたメダルが乗る段）とチャンスの穴
  rb(G, -1.05, 1.05, FY + PH + 0.004, 2.45, -1.5, -0.95, BODY, 0.04); // うしろの柱（下は押し台がもぐる口）
  rb(G, -W, W, FY, FY + PH + 0.004, -1.5, -1.46, DK, 0.004);
  rb(G, -0.95, 0.95, 2.0, 2.4, -0.95, -0.9, mat(0x1b1638, { r: 0.6 }), 0.02);
  label(G, 'メダルゲーム', 1.6, 0.32, 0, 2.2, -0.895, '#ffe45a', 0.9);
  bulbs(G, 15, -0.98, 0.98, 2.45 + 0.034, -1.05, [0xffe45a, 0xff8ad0, 0x7ae8ff]);
  rb(G, -W, W, STY - 0.04, STY, -0.95, -0.7, mat(0x7ad0ff, { r: 0.3, m: 0.2 }), 0.01);
  rb(G, -W, W, STY, STY + 0.03, -0.73, -0.7, CHROME, 0.008);
  // チャンスの穴：ステージの前のふちの下に付いたカップ（ステージの下のレールにつるして左右に動く）。ふちから落ちたメダルが入ると当たり
  const PKZ = -0.6, PKY = STY - 0.07, PKR = 0.09;
  rb(G, -W, W, STY - 0.07, STY - 0.04, -0.75, -0.7, CHROME, 0.006);
  const pocket = new THREE.Group(); G.add(pocket);
  { const cup = sh(new THREE.Mesh(new THREE.CylinderGeometry(PKR, PKR * 0.8, 0.08, 24, 1, true), mat(0xff3fae, { r: 0.4, e: 0.25 }))); cup.material = cup.material.clone(); cup.material.side = THREE.DoubleSide; cup.position.set(0, PKY - 0.04, PKZ); pocket.add(cup);
    const bot = sh(new THREE.Mesh(new THREE.CircleGeometry(PKR * 0.8, 24), mat(0x7a1050, { r: 0.6 }))); bot.rotation.x = -Math.PI / 2; bot.position.set(0, PKY - 0.08, PKZ); pocket.add(bot);
    const ring = sh(new THREE.Mesh(new THREE.TorusGeometry(PKR, 0.012, 8, 24), GOLDM)); ring.rotation.x = Math.PI / 2; ring.position.set(0, PKY, PKZ); pocket.add(ring);
    rb(pocket, -0.035, 0.035, PKY - 0.03, STY + 0.03, -0.712, PKZ - PKR + 0.004, CHROME, 0.008); // ステージのふちにかけた金具
    const lamp = sph(pocket, 0.025, 0, PKY + 0.012 + 0.025, PKZ + PKR, mat(0xffe45a, { e: 1.0 }), 1, 1, 1, 10); pocket.userData.lamp = lamp; }
  // 投入口（上で左右に動く。下に細い口）
  const slot = new THREE.Group(); G.add(slot);
  rbox(slot, 0.2, 0.12, 0.14, 0, 1.86, -0.82, mat(0xffd23a, { r: 0.35 }), 0.03);
  rbox(slot, 0.13, 0.02, 0.03, 0, 1.79, -0.82, DK, 0.005);
  rb(G, -W, W, 1.93, 1.97, -0.95, -0.78, CHROME, 0.01);
  // らせんのタワー（うしろの柱の上）：まん中の柱・3 回まわって下りる厚みのある坂・内と外の手すり・下の皿（当たり 1 つ・外れ 5 つの穴）
  //   ボールはチャンスの穴 → 横の透明な筒を上がる → 上のレール → らせんを回って下りる → 皿をぐるぐる回って穴に入る
  const TW = { x: 0, z: -1.225, dy: 2.6, r: 0.2, w: 0.06, rise: 0.6, turns: 3, rd: 0.34, lx: 1.16 };
  const BR = 0.04, HOLES = 6, JP = 0;
  const helixY = (u) => TW.dy + 0.03 + u * TW.rise; // u = 0（下のはし）〜 1（上のはし）の坂の上の面
  const helixA = (u) => u * TW.turns * Math.PI * 2; // 角度（上のはしは +x 向き）
  class Helix extends THREE.Curve {
    constructor(r, dy, u0, u1) { super(); Object.assign(this, { r, dy, u0, u1 }); }
    getPoint(t, o = new THREE.Vector3()) { const u = this.u0 + (this.u1 - this.u0) * t, a = helixA(u); return o.set(TW.x + Math.cos(a) * this.r, helixY(u) + this.dy, TW.z + Math.sin(a) * this.r); }
  }
  {
    const T = new THREE.Group(); G.add(T);
    // 台座と皿（ふちが立った浅い皿）
    cyl(T, 0.13, 0.12, 0.12, TW.x, 2.51, TW.z, BODY2, 28);
    const dish = sh(new THREE.Mesh(new THREE.LatheGeometry([[0, TW.dy - 0.03], [0.43, TW.dy - 0.03], [0.44, TW.dy + 0.03], [0.42, TW.dy + 0.05], [0.40, TW.dy + 0.004], [0.39, TW.dy], [0, TW.dy]].map(([x, y]) => new THREE.Vector2(x, y)), 48), mat(0x2a2060, { r: 0.35, m: 0.3 })));
    dish.position.set(TW.x, 0, TW.z); T.add(dish);
    const gold = mat(0xffc83a, { r: 0.3, m: 0.6, e: 0.15 });
    const rim = sh(new THREE.Mesh(new THREE.TorusGeometry(0.43, 0.012, 8, 48), gold)); rim.rotation.x = Math.PI / 2; rim.position.set(TW.x, TW.dy + 0.045, TW.z); T.add(rim);
    for (let k = 0; k < HOLES; k++) {
      const a = (k / HOLES) * Math.PI * 2 + 0.5, x = TW.x + Math.cos(a) * TW.rd, z = TW.z + Math.sin(a) * TW.rd;
      const hole = new THREE.Mesh(new THREE.CircleGeometry(0.046, 24), mat(0x07050f, { r: 0.9 })); hole.rotation.x = -Math.PI / 2; hole.position.set(x, TW.dy + 0.0008, z); T.add(hole);
      const ring = new THREE.Mesh(new THREE.RingGeometry(0.046, 0.06, 28), k === JP ? mat(0xffd23a, { e: 0.9, r: 0.3 }) : mat(0x4aa8ff, { e: 0.5, r: 0.3 })); ring.rotation.x = -Math.PI / 2; ring.position.set(x, TW.dy + 0.0012, z); T.add(ring);
      if (k === JP) { const sp = new THREE.Mesh(new THREE.PlaneGeometry(0.1, 0.05), new THREE.MeshBasicMaterial({ map: textTex('JP', 0.1, 0.05, '#ffe45a'), transparent: true, alphaTest: 0.3 })); T.add(sp); sp.rotation.x = -Math.PI / 2; sp.rotation.z = -a - Math.PI / 2; sp.position.set(TW.x + Math.cos(a) * 0.405, TW.dy + 0.0015, TW.z + Math.sin(a) * 0.405); }
    }
    // まん中の柱（でこぼこの輪）と上の光る玉
    cyl(T, 0.08, 0.08, TW.rise + 0.2, TW.x, TW.dy + (TW.rise + 0.2) / 2, TW.z, mat(0x8a5cff, { r: 0.3, m: 0.3, e: 0.12 }), 28);
    for (let i = 0; i < 8; i++) { const rg = sh(new THREE.Mesh(new THREE.TorusGeometry(0.08, 0.009, 8, 28), i % 2 ? gold : CHROME)); rg.rotation.x = Math.PI / 2; rg.position.set(TW.x, TW.dy + 0.06 + i * 0.095, TW.z); T.add(rg); }
    sph(T, 0.075, TW.x, TW.dy + TW.rise + 0.25, TW.z, mat(0xff8ad0, { e: 1.0, r: 0.2 }), 1, 1, 1, 20);
    const pl = new THREE.PointLight(0xffd8ff, 3, 2.6, 1); pl.position.set(TW.x, TW.dy + 0.45, TW.z + 0.55); T.add(pl);
    // 坂：厚みのあるらせんの板（上の面・下の面・内と外の側面）
    const N = 220, th = 0.012, pos = [], idx = [];
    for (let i = 0; i <= N; i++) {
      const u = i / N, a = helixA(u), y = helixY(u), c = Math.cos(a), s = Math.sin(a);
      for (const [r, yy] of [[TW.r - TW.w, y], [TW.r + TW.w, y], [TW.r + TW.w, y - th], [TW.r - TW.w, y - th]]) pos.push(TW.x + c * r, yy, TW.z + s * r);
      if (i < N) { const b = i * 4, n = b + 4; for (const [p, q] of [[0, 1], [1, 2], [2, 3], [3, 0]]) idx.push(b + p, n + p, b + q, b + q, n + p, n + q); }
    }
    idx.push(0, 1, 2, 0, 2, 3); const e = N * 4; idx.push(e, e + 2, e + 1, e, e + 3, e + 2);
    const rg = new THREE.BufferGeometry(); rg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); rg.setIndex(idx); rg.computeVertexNormals();
    const ramp = sh(new THREE.Mesh(rg, mat(0x36c8ff, { r: 0.3, m: 0.2, e: 0.1 }))); ramp.material = ramp.material.clone(); ramp.material.side = THREE.DoubleSide; T.add(ramp);
    // 手すり（内・外の丸い棒）。外の手すりは下のはしの手前で切る（ボールが皿へ出る口）
    T.add(sh(new THREE.Mesh(new THREE.TubeGeometry(new Helix(TW.r - TW.w - 0.008, 0.018, 0, 1), 260, 0.01, 8), CHROME)));
    T.add(sh(new THREE.Mesh(new THREE.TubeGeometry(new Helix(TW.r + TW.w + 0.008, 0.018, 0.06, 0.985), 260, 0.01, 8), CHROME)));
    // 坂を柱につなぐ腕（坂の下）と、外の手すりの外の電球
    for (let i = 0; i < TW.turns * 4; i++) { const u = (i + 0.5) / (TW.turns * 4), a = helixA(u), y = helixY(u) - th; const arm = rbox(T, TW.r - TW.w - 0.07, 0.014, 0.02, 0, 0, 0, CHROME, 0.004); arm.position.set(TW.x + Math.cos(a) * (0.08 + (TW.r - TW.w - 0.08) / 2), y - 0.008, TW.z + Math.sin(a) * (0.08 + (TW.r - TW.w - 0.08) / 2)); arm.rotation.y = -a; }
    for (let i = 4; i < TW.turns * 12; i++) { const u = i / (TW.turns * 12), a = helixA(u); sph(T, 0.013, TW.x + Math.cos(a) * (TW.r + TW.w + 0.032), helixY(u) + 0.018, TW.z + Math.sin(a) * (TW.r + TW.w + 0.032), mat([0xffe45a, 0xff8ad0, 0x7ae8ff][i % 3], { e: 1.2 }), 1, 1, 1, 8).castShadow = false; }
    // ボールを上げる透明な筒（右の横）・支え・上のレール（2 本の棒の上をころがる）
    const TT = helixY(1) + BR + 0.03 - BR - 0.012; // 筒の上のはし（ボールが上に出きってからレールへ）
    const tube = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, TT - 1.2, 24, 1, true), mat(0xd8f0ff, { r: 0.05, op: 0.22 })); tube.material = tube.material.clone(); tube.material.side = THREE.DoubleSide; tube.position.set(TW.lx, 1.2 + (TT - 1.2) / 2, TW.z); T.add(tube);
    for (const y of [1.2, 1.9, 2.6, TT]) { const rr = sh(new THREE.Mesh(new THREE.TorusGeometry(0.058, 0.008, 8, 24), CHROME)); rr.rotation.x = Math.PI / 2; rr.position.set(TW.lx, y, TW.z); T.add(rr); }
    for (const y of [1.5, 2.2]) rb(T, 1.05, TW.lx - 0.056, y - 0.02, y + 0.02, TW.z - 0.02, TW.z + 0.02, CHROME, 0.006);
    const ry0 = helixY(1) + BR + 0.03, ry1 = helixY(1) + BR - 0.025;
    for (const dz of [-0.04, 0.04]) { const c = new THREE.LineCurve3(new THREE.Vector3(TW.lx, ry0 - 0.025, TW.z + dz), new THREE.Vector3(TW.r + 0.06, ry1, TW.z + dz)); T.add(sh(new THREE.Mesh(new THREE.TubeGeometry(c, 12, 0.006, 6), CHROME))); }
  }
  // ボール（つやのあるピンクの玉）
  const ballTex = (() => { const cv = document.createElement('canvas'); cv.width = 128; cv.height = 64; const g = cv.getContext('2d'); g.fillStyle = '#ff4fa8'; g.fillRect(0, 0, 128, 64); g.fillStyle = '#fff4fa'; g.fillRect(0, 27, 128, 10); for (const [x, y] of [[20, 12], [64, 12], [108, 12], [42, 52], [86, 52]]) { g.beginPath(); g.arc(x, y, 5, 0, 7); g.fill(); } const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; return t; })();
  const ball = sph(G, BR, 0, -5, 0, new THREE.MeshStandardMaterial({ map: ballTex, roughness: 0.18, metalness: 0.2, emissive: 0xff4fa8, emissiveIntensity: 0.08 }), 1, 1, 1, 24); ball.visible = false; // 白い帯と点の模様（ころがると回って見える）
  // 2 段目の押し台（赤い箱・上は銀の板。前後に動き、左右にもゆれる。うしろは壁の下へ、左右は壁の横の口へもぐる）とうしろの壁
  const PW = W + 0.08, SWAY = 0.06;
  const pusher = new THREE.Group(); G.add(pusher);
  rb(pusher, -PW, PW, FY, FY + PH - 0.012, -0.9, 0, mat(0xe2364a, { r: 0.4 }), 0.012);
  rb(pusher, -PW, PW, FY + PH - 0.012, FY + PH, -0.9, 0, CHROME, 0.004);
  rb(pusher, -PW, PW, FY + 0.02, FY + 0.05, -0.006, 0.004, mat(0xffe45a, { e: 0.6 }), 0.004);
  for (let i = -3; i <= 3; i++) rb(pusher, i * 0.24 - 0.05, i * 0.24 + 0.05, FY + 0.065, FY + 0.095, -0.004, 0.003, mat(i % 2 ? 0x7ae8ff : 0xff8ad0, { e: 0.8 }), 0.003); // 前の面のランプ
  rb(G, -W, W, FY + PH + 0.004, STY - 0.04, -0.95, WB, BODY2, 0.01);
  // メダル（ふちが立った金色の円盤。InstancedMesh）
  const prof = [[0, -MED.h / 2], [MED.r * 0.98, -MED.h / 2], [MED.r, -MED.h * 0.3], [MED.r, MED.h * 0.3], [MED.r * 0.98, MED.h / 2], [MED.r * 0.82, MED.h / 2], [MED.r * 0.78, MED.h * 0.3], [0, MED.h * 0.3]].map(([x, y]) => new THREE.Vector2(x, y));
  const MAX = 260, inst = new THREE.InstancedMesh(new THREE.LatheGeometry(prof, 28), mat(0xf0b830, { r: 0.28, m: 0.65 }), MAX);
  inst.castShadow = true; inst.receiveShadow = true; inst.frustumCulled = false; G.add(inst);
  const ms = [], R2 = MED.r * 2;
  const P = { z: PZ0, x: 0, t: 0, v: 0 };
  const pz = () => P.z; // 押し台の前の面
  const baseAt = (x, z) => (z < pz() && z > -0.95 ? FY + PH : FY);
  function add(x, y, z, st = 'on') { if (ms.length >= MAX) return null; const m = { x, y, z, vx: 0, vy: 0, vz: 0, st, yaw: Math.random() * 6.28, t: 0 }; ms.push(m); return m; }
  // はじめのメダル：床と押し台の上に 1 段ならべ、ところどころ 2 段目
  { const SP = R2 + 0.006, RZ = SP * 0.866; // 少しすき間をあけた六角のならび（ところどころ抜く）
    const row = (z, y, odd, skip, sp = SP) => { for (let x = -W + MED.r + 0.004 + (odd ? sp / 2 : 0); x <= W - MED.r - 0.004; x += sp) if (Math.random() > skip) add(x + (Math.random() - 0.5) * 0.004, y, z); };
    for (let z = WB + MED.r + 0.008, i = 0; z <= PZ0 - MED.r - 0.01; z += RZ, i++) row(z, FY + PH, i % 2, 0.2);
    for (let z = PZ1 + MED.r - 0.035, i = 0; z <= FE - MED.r * 0.25; z += (R2 + 0.0005) * 0.866, i++) row(z, FY, i % 2, 0.04, R2 + 0.0005); } // 床はすき間なく、押し台がいちばん前に来た時より少しうしろから（押すと前まで伝わる）
  for (let k = 0; k < 18; k++) { const b = ms[Math.floor(Math.random() * ms.length)]; const a = Math.random() * 6.28, d = MED.r * 0.7; const x = b.x + Math.cos(a) * d, z = b.z + Math.sin(a) * d; if (Math.abs(x) < W - MED.r && z < FE - 0.1 && z > WB + MED.r) add(x, b.y + MED.h, z); }
  // 1 コマの物理：重力・支え（床・押し台・下のメダル）・同じ段どうしの押し合い・押し台に押される・壁・前のふちから落ちる
  function physics(dt) {
    const pz0 = P.z, px0 = P.x; P.t += dt; P.z = PZ0 + (PZ1 - PZ0) * (0.5 - 0.5 * Math.cos(P.t * 1.6)); P.x = SWAY * Math.sin(P.t * 0.75); const dz = P.z - pz0, dx = P.x - px0;
    pusher.position.set(P.x, 0, P.z);
    for (const m of ms) {
      if (m.st !== 'on') continue;
      // 押し台の上にいるメダルは、押し台といっしょに前後・左右へ動く（うしろと左右の壁でこそげて、左右へ流れる）
      if (m.y >= FY + PH - 0.001 && m.z < P.z && m.y < FY + PH + MED.h * 0.5) { m.z += dz; m.x += dx; }
      m.vy -= 9.8 * dt; m.y += m.vy * dt; m.x += m.vx * dt; m.z += m.vz * dt; m.vx *= 0.9; m.vz *= 0.9;
    }
    for (let it = 0; it < 4; it++) {
      for (const m of ms) {
        if (m.st !== 'on') continue;
        // 壁・うしろの壁（押し台の上）・押し台の前の面
        m.x = Math.max(-W + MED.r, Math.min(W - MED.r, m.x));
        if (m.y < STY - 0.05 && m.z < WB + MED.r) m.z = WB + MED.r;
        if (m.y < FY + PH - 0.02 && m.z - MED.r < P.z + 0.005) { m.z = P.z + 0.005 + MED.r; m.vz = Math.max(m.vz, dz / Math.max(dt, 1e-4)); m.vx += (dx / Math.max(dt, 1e-4) - m.vx) * 0.5; } // 前の面にふれたメダルは、ゆれにつられて横へも流れる
        // 支え
        let sup = baseAt(m.x, m.z);
        // 前のふち：まん中がふちを越えたら、ふちの上をすべって前へ出てから落ちる（ふちの角にめりこまない）
        if (m.z > FE && m.y < FY + 0.02) { if (m.z - MED.r < FE + 0.003) { m.vz = Math.max(m.vz, 0.9); } else sup = -9; }
        if (m.z > FE + 0.14 - MED.r - 0.004) { m.z = FE + 0.14 - MED.r - 0.004; m.vz = 0; } // 筒の前の板より前へは出ない
        for (const o of ms) { if (o === m || o.st !== 'on' || o.y >= m.y - 0.002) continue; const d = Math.hypot(o.x - m.x, o.z - m.z); if (d < MED.r * 1.55) sup = Math.max(sup, o.y + MED.h); }
        if (m.y <= sup) { m.y = sup; m.vy = 0; }
      }
      // 同じ高さで重なったメダルは横へ押し合う。深く重なって動けない時は、片方が上に乗る
      for (let i = 0; i < ms.length; i++) {
        const a = ms[i]; if (a.st !== 'on') continue;
        for (let j = i + 1; j < ms.length; j++) {
          const b = ms[j]; if (b.st !== 'on') continue;
          const dx = b.x - a.x, dzz = b.z - a.z, d = Math.hypot(dx, dzz); if (d >= R2) continue;
          const dy = b.y - a.y; if (Math.abs(dy) >= MED.h - 0.0005) continue;
          if (d < MED.r * 0.9 && it === 3) { const up = a.z < b.z ? a : b, dn = up === a ? b : a; up.y = dn.y + MED.h; continue; }
          const nx = d > 1e-6 ? dx / d : 1, nz = d > 1e-6 ? dzz / d : 0, push = (R2 - d) / 2;
          // 押し台に押されている方（うしろ）は動かさず、前の方を押す
          const aw = a.y < FY + PH - 0.02 && a.z - MED.r <= P.z + 0.006 ? 0 : 1, bw = b.y < FY + PH - 0.02 && b.z - MED.r <= P.z + 0.006 ? 0 : 1, sw = aw + bw || 1;
          a.x -= nx * push * 2 * aw / sw; a.z -= nz * push * 2 * aw / sw; b.x += nx * push * 2 * bw / sw; b.z += nz * push * 2 * bw / sw;
        }
      }
    }
    // 前のふちから落ちたメダル → 払い出し口へ
    for (const m of ms) {
      if (m.st === 'on' && m.y < FY - 0.04 && warm) m.st = 'gone'; // ならし中に落ちた分は数えない
      else if (m.st === 'on' && m.y < FY - 0.04) { m.st = 'out'; m.t = 0; m.vz = 0.5; m.tx = Math.max(-0.66, Math.min(0.66, m.x)); }
      else if (m.st === 'out') {
        // 筒の中を落ちて受け皿へ：皿の中に入るよう横へ寄りながら落ち、底か、先に落ちたメダルの上に重なる
        m.t += dt; m.x += (m.tx - m.x) * Math.min(1, dt * 12);
        if (!m.got) { m.vy -= 9.8 * dt; m.y += m.vy * dt; m.z = Math.min(m.y + MED.h > 0.545 ? FE + 0.14 - MED.r - 0.004 : 0.86, m.z + m.vz * dt); } // 筒の中は前の板の手前まで
        let fl = 0.36; for (const o of ms) if (o !== m && o.st === 'out' && o.got && Math.hypot(o.x - m.x, o.z - m.z) < R2) fl = Math.max(fl, o.y + MED.h);
        if (!m.got && m.y <= fl) { m.y = fl; m.vy = 0; m.got = true; S.gain++; A.medalAdd(1); S.popN++; }
        if (m.t > 2.2) m.st = 'gone';
      } else if (m.st === 'drop') { // 入れたメダル：投入口 → ステージ → 前のふち（チャンスの穴か、押し台の上へ）
        m.t += dt;
        if (m.y > STY && !m.off) { m.vy -= 9.8 * dt; m.y = Math.max(STY, m.y + m.vy * dt); }
        else if (!m.off) { m.vy = 0; m.z += 0.5 * dt; if (m.z > -0.7 + MED.r * 0.2) { m.off = true; const dx = m.x - pocket.position.x; m.inPk = Math.abs(dx) < PKR - MED.r + 0.02; if (!m.inPk) { const clear = PKR + 0.012 + MED.r + 0.004; if (Math.abs(dx) < clear) m.x = pocket.position.x + Math.sign(dx || 1) * clear; } } }
        else if (m.inPk) { m.x = pocket.position.x; m.z += (PKZ - m.z) * Math.min(1, dt * 10); m.vy -= 9.8 * dt; m.y += m.vy * dt; if (m.y < PKY - 0.08) { m.st = 'gone'; chance(); } }
        else { m.st = 'on'; m.vz = 0.3; }
      }
    }
    for (let i = ms.length - 1; i >= 0; i--) if (ms[i].st === 'gone') ms.splice(i, 1);
  }
  const _m4 = new THREE.Matrix4(), _q = new THREE.Quaternion(), _p = new THREE.Vector3(), _s = new THREE.Vector3(1, 1, 1), _y = new THREE.Vector3(0, 1, 0);
  function draw() {
    let n = 0;
    for (const m of ms) { _q.setFromAxisAngle(_y, m.yaw); _p.set(m.x, m.y + MED.h / 2, m.z); _s.setScalar(m.st === 'out' && m.t > 1.1 ? Math.max(0.01, 1 - (m.t - 1.1) * 2) : 1); _m4.compose(_p, _q, _s); inst.setMatrixAt(n++, _m4); }
    inst.count = n; inst.instanceMatrix.needsUpdate = true;
  }
  const S = { slotX: 0, input: 0, gain: 0, fever: 0, cool: 0, popN: 0, popT: 0 };
  function chance() {
    S.fever = 1.2; A.say('チャンス！ メダルがまとめて出た！');
    for (let k = 0; k < 14; k++) { const m = add((Math.random() * 2 - 1) * (W - 0.12), STY + 0.25 + k * 0.03, -0.44 + Math.random() * 0.05); if (m) { m.vz = 0.15 + Math.random() * 0.2; } }
  }
  // ---------- ボール ----------
  //   入れたメダルの数がたまると、投入口からボールが出る。ステージの奥の道を左右にころがり、チャンスの穴の前で跳ねて入る
  //   → 横の筒を上がる → レール → らせんを回って下りる → 皿を回って穴へ。当たり（金の穴）ならジャックポット
  let B = null; Object.assign(S, { nextBall: 6 + Math.floor(Math.random() * 6), ballT: 0, forceHole: null, rain: 0, rainT: 0 });
  const LZ = -0.775, bPrev = new THREE.Vector3(), bQ = new THREE.Quaternion(), bAx = new THREE.Vector3();
  const holeA = (k) => (k / HOLES) * Math.PI * 2 + 0.5;
  const ballBusy = () => S.ballT > 0 || (B && (B.st === 'drop' || B.st === 'lane' || B.st === 'over'));
  function ballOut() { B = { st: 'drop', x: S.slotX, y: 1.74, z: -0.82, vy: 0, vx: (Math.random() < 0.5 ? -1 : 1) * 0.35, t: 0 }; ball.position.set(B.x, B.y, B.z); ball.visible = true; A.say('ボールが出た！'); }
  function ballStep(dt) {
    if (!B) return; B.t += dt; bPrev.copy(ball.position);
    let { x, y, z } = B; const top = helixY(1) + BR;
    if (B.st === 'drop') { B.vy -= 9.8 * dt; y = Math.max(STY + BR, y + B.vy * dt); if (y <= STY + BR) { z = Math.min(LZ, z + 0.4 * dt); if (z >= LZ) { B.st = 'lane'; B.t = 0; } } }
    else if (B.st === 'lane') { // ステージの奥の道を左右にころがる。チャンスの穴の真うしろに来たら入る
      x += B.vx * dt; const lim = W - BR - 0.006; if (Math.abs(x) > lim) { x = Math.sign(x) * lim; B.vx = -B.vx; }
      if (B.t > 0.4 && Math.abs(x - pocket.position.x) < 0.025) { B.st = 'over'; B.t = 0; }
    } else if (B.st === 'over') { // 跳ねて前のふちを越え、カップの上から中へ
      const u = Math.min(1, B.t / 0.7), hi = STY + BR + 0.047; x = pocket.position.x;
      if (u < 0.25) { y = STY + BR + (hi - STY - BR) * Math.sin((u / 0.25) * Math.PI / 2); z = LZ; }
      else if (u < 0.6) { y = hi; z = LZ + (PKZ - LZ) * ((u - 0.25) / 0.35); }
      else { const k = (u - 0.6) / 0.4; y = hi + (PKY - 0.03 - hi) * k * k; z = PKZ; }
      if (u >= 1) { B.st = 'hide'; B.t = 0; ball.visible = false; S.fever = 1.5; A.say('ボールがタワーへ！'); }
    } else if (B.st === 'hide') { if (B.t > 0.5) { B.st = 'lift'; B.t = 0; ball.visible = true; x = TW.lx; z = TW.z; y = 1.25; ball.position.set(x, y, z); bPrev.copy(ball.position); } }
    else if (B.st === 'lift') { x = TW.lx; z = TW.z; y = Math.min(top + 0.03, y + 0.9 * dt); if (y >= top + 0.03) { B.st = 'rail'; B.t = 0; } }
    else if (B.st === 'rail') { // 2 本の棒の上を、らせんの上のはしへ
      x = Math.max(TW.x + TW.r, x - 0.7 * dt); z = TW.z; const k = Math.min(1, (TW.lx - x) / (TW.lx - TW.r - 0.06)); y = top + 0.03 * (1 - k);
      if (x <= TW.x + TW.r) { B.st = 'helix'; B.u = 1; B.w = 1.5; }
    } else if (B.st === 'helix') { // らせんを回って下りる（だんだん速く）
      B.w = Math.min(6, B.w + 4 * dt); B.u = Math.max(0, B.u - B.w * dt / (TW.turns * Math.PI * 2));
      const a = helixA(B.u); x = TW.x + Math.cos(a) * TW.r; z = TW.z + Math.sin(a) * TW.r; y = helixY(B.u) + BR;
      if (B.u <= 0) { B.st = 'exit'; B.ang = 0; }
    } else if (B.st === 'exit') { // 坂の下のはしから外へ出て、皿へ下りる
      B.ang -= B.w * dt * 0.8; const p = Math.min(1, -B.ang / 0.9);
      const r = p < 0.5 ? TW.r + 0.1 * (p / 0.5) : TW.r + 0.1 + (TW.rd - TW.r - 0.1) * ((p - 0.5) / 0.5); y = p < 0.5 ? helixY(0) + BR : helixY(0) + BR + (TW.dy - helixY(0)) * ((p - 0.5) / 0.5);
      x = TW.x + Math.cos(B.ang) * r; z = TW.z + Math.sin(B.ang) * r; if (p >= 1) { B.st = 'dish'; B.t = 0; B.w *= 0.8; }
    } else if (B.st === 'dish' || B.st === 'settle') { // 皿をぐるぐる回り、おそくなったら穴へ
      if (B.st === 'dish') { B.w = Math.max(0.9, B.w - 2.2 * dt); if (B.t > 1.2 && B.w <= 0.9) { let k = S.forceHole; if (k == null) { let best = 9; for (let i = 0; i < HOLES; i++) { let d = B.ang - holeA(i); d = ((d % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2); if (d < best) { best = d; k = i; } } } let ta = holeA(k); while (ta > B.ang) ta -= Math.PI * 2; B.st = 'settle'; B.ta = ta; B.k = k; B.w = Math.max(B.w, (B.ang - ta) / 1.3); } }
      B.ang = B.st === 'settle' ? Math.max(B.ta, B.ang - B.w * dt) : B.ang - B.w * dt;
      x = TW.x + Math.cos(B.ang) * TW.rd; z = TW.z + Math.sin(B.ang) * TW.rd; y = TW.dy + BR;
      if (B.st === 'settle' && B.ang <= B.ta) { B.st = 'sink'; B.t = 0; }
    } else if (B.st === 'sink') { y = TW.dy + BR - Math.min(1, B.t / 0.35) * (BR * 2 + 0.01); if (B.t > 0.35) { ball.visible = false; B.st = 'done'; B.t = 0; if (B.k === JP) { S.rain += 40; S.fever = 4; A.say('ジャックポット！ メダルが降ってくる！'); } else { S.rain += 3; A.say('はずれ… メダル 3 枚'); } } }
    else if (B.st === 'done') { if (B.t > 1) B = null; }
    if (!B) return;
    Object.assign(B, { x, y, z }); ball.position.set(x, y, z);
    // ころがった分だけ回す
    const ddx = x - bPrev.x, ddz = z - bPrev.z, dl = Math.hypot(ddx, ddz);
    if (dl > 1e-5 && B.st !== 'lift') { bAx.set(ddz, 0, -ddx).normalize(); bQ.setFromAxisAngle(bAx, dl / BR); ball.quaternion.premultiply(bQ); }
  }
  // カメラ：ボールがタワーにいる間は、タワーへ寄って見せる（終わったら台ぜんたいへもどる）
  let camRef = null, asp = 1; S.camK = 0;
  const pose = (c, w, h, dir) => { const t = Math.tan(THREE.MathUtils.degToRad(camRef.fov / 2)), d = Math.max(h / 2 / t, w / 2 / (t * asp)) * 1.04, v = new THREE.Vector3(...dir).normalize(), l = new THREE.Vector3(...c); return { p: l.clone().addScaledVector(v, d), l }; };
  const _look = new THREE.Vector3();
  function applyCam() {
    if (!camRef) return; const a = pose([0.06, 1.95, -0.3], 2.62, 4.5, [0, 0.6, 1]), b = pose([0.32, 2.95, -1.2], 1.95, 1.3, [0, 0.38, 1]), k = S.camK * S.camK * (3 - 2 * S.camK);
    camRef.position.lerpVectors(a.p, b.p, k); _look.lerpVectors(a.l, b.l, k); camRef.aspect = asp; camRef.lookAt(_look); camRef.updateProjectionMatrix();
  }
  const TOWER_ST = ['hide', 'lift', 'rail', 'helix', 'exit', 'dish', 'settle', 'sink'];
  function insert() {
    if (S.cool > 0) return;
    if (ballBusy()) { A.say('ボールが通るまで待ってね'); return; }
    if (A.medals() < 1) { A.say('メダルがありません（コインで替えてね）'); return; }
    A.medalAdd(-1); S.cool = 0.25;
    if (--S.nextBall <= 0) { S.nextBall = 8 + Math.floor(Math.random() * 8); if (!B) S.ballT = 0.6; } // ときどきボール
    const m = add(S.slotX, 1.76, -0.82, 'drop'); if (m) m.vy = 0;
    A.say('');
  }
  function exchange() { if (!A.spend(EXCHANGE.coins)) { A.say('コインが足りません'); return; } A.medalAdd(EXCHANGE.medals); A.say(`メダル ${EXCHANGE.medals} 枚に替えました`); }
  let acc = 0, warm = true;
  // はじめに押し台を 1 往復ぶん動かしてならす（開くたびにただでメダルが出ないように）
  for (let i = 0; i < 240; i++) physics(1 / 60);
  warm = false;
  function update(dt) {
    S.cool = Math.max(0, S.cool - dt);
    // 出たメダルの「+N」はまとめて出す（文字が重ならないように）
    S.popT -= dt; if (S.popN && S.popT <= 0) { A.pop(`+${S.popN}`, new THREE.Vector3(0, 0.66, 0.8), '#ffe45a'); S.popN = 0; S.popT = 0.6; }
    S.slotX = THREE.MathUtils.clamp(S.slotX + S.input * 0.9 * dt, -(W - 0.12), W - 0.12); slot.position.x = S.slotX;
    pocket.position.x = Math.sin(P.t * 0.9) * 0.62;
    if (S.fever > 0) { S.fever -= dt; pocket.userData.lamp.visible = Math.sin(P.t * 30) > 0; } else pocket.userData.lamp.visible = true;
    if (S.ballT > 0) { S.ballT -= dt; if (S.ballT <= 0) { S.ballT = 0; if (!B) ballOut(); } }
    ballStep(dt);
    { const tk = B && TOWER_ST.includes(B.st) ? 1 : 0, k0 = S.camK; S.camK += (tk - S.camK) * Math.min(1, dt * 2.2); if (Math.abs(S.camK - k0) > 1e-4) applyCam(); }
    // ジャックポットなどのメダルは、ステージの前から少しずつ降らせる
    if (S.rain > 0) { S.rainT -= dt; if (S.rainT <= 0) { const m = add((Math.random() * 2 - 1) * 0.75, STY + 0.15, -0.5 + Math.random() * 0.25); if (m) m.vz = 0.1 + Math.random() * 0.2; S.rain--; S.rainT = 0.05; } }
    acc += dt; while (acc >= 1 / 60) { physics(1 / 60); acc -= 1 / 60; }
    draw();
  }
  draw();
  return {
    scene, S, ms, physics, P, ballOut, get B() { return B; },
    view: (cam, aspect) => { camRef = cam; asp = aspect; applyCam(); },
    update, insert, tap() {}, busy: () => false,
    ctl(el) {
      const arr = (deg) => `<svg viewBox="0 0 20 20" width="20" height="20" style="transform:rotate(${deg}deg)"><path d="M6 3 L16 10 L6 17 Z" fill="#fff"/></svg>`;
      el.innerHTML = `<button type="button" class="pad" data-d="-1" aria-label="左">${arr(180)}</button><button type="button" class="pad" data-d="1" aria-label="右">${arr(0)}</button>` +
        '<button type="button" class="big" data-a="in">入れる</button>' +
        `<button type="button" class="big sub" data-a="ex"><img src="${COIN_URL}" alt="">${EXCHANGE.coins} 枚→メダル ${EXCHANGE.medals} 枚</button>`;
      el.querySelectorAll('.pad').forEach((b) => {
        const d = +b.dataset.d;
        b.addEventListener('pointerdown', (e) => { e.preventDefault(); S.input = d; b.classList.add('on'); });
        for (const ev of ['pointerup', 'pointerleave', 'pointercancel']) b.addEventListener(ev, () => { if (S.input === d) S.input = 0; b.classList.remove('on'); });
      });
      el.querySelector('[data-a="in"]').onclick = insert; el.querySelector('[data-a="ex"]').onclick = exchange;
    },
    key(e, down) {
      if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { const d = e.key === 'ArrowLeft' ? -1 : 1; if (down) S.input = d; else if (S.input === d) S.input = 0; return true; }
      if (down && (e.key === ' ' || e.key === 'Enter')) { insert(); return true; }
      return false;
    },
    hud: () => `<span>メダル ${A.medals()} 枚</span>`,
    start: () => A.say(A.medals() ? '動かして「入れる」' : `コイン ${EXCHANGE.coins} 枚でメダル ${EXCHANGE.medals} 枚`),
  };
}

// ---------- 画面 ----------
const CSS = `
.arc-go{position:absolute;left:50%;bottom:86px;transform:translateX(-50%);z-index:6;display:flex;align-items:center;gap:8px;padding:12px 30px;border:0;border-radius:999px;background:linear-gradient(#ff6fbc,#e0287f);color:#fff;font:900 18px/1 ${FONT};white-space:nowrap;box-shadow:0 5px 0 #8f1450,0 8px 18px rgba(0,0,0,.35);cursor:pointer}
.arc-go img{width:24px;height:24px;image-rendering:pixelated}
.arc{position:fixed;inset:0;z-index:3000;display:flex;flex-direction:column;background:#1a1533;color:#fff;font:14px/1.2 ${FONT};user-select:none;-webkit-user-select:none;touch-action:manipulation}
.arc *{box-sizing:border-box}
.arc button{font:inherit;white-space:nowrap;border:0;border-radius:10px;cursor:pointer;color:#fff}
.arc button:disabled{opacity:.45;cursor:default}
.arc-top{display:flex;align-items:center;gap:8px;padding:8px 10px;white-space:nowrap}
.arc-ttl{flex:1;font-size:17px;font-weight:900;color:#ffd0ea;letter-spacing:.04em;overflow:hidden}
.arc-coin{display:flex;align-items:center;gap:4px;background:#2c2552;border-radius:999px;padding:3px 12px 3px 4px;font-weight:900;font-size:16px;box-shadow:inset 0 -2px 0 rgba(0,0,0,.3)}
.arc-coin img{width:26px;height:26px;image-rendering:pixelated}
.arc-x{width:38px;height:38px;background:#3a3166;font-size:20px;box-shadow:0 3px 0 #221c44}
.arc-tabs{display:flex;gap:6px;padding:0 10px 8px}
.arc-tabs button{flex:1;min-width:0;padding:9px 2px;background:#2c2552;color:#cfc8ff;font-weight:800;box-shadow:0 3px 0 #1b1638}
.arc-tabs button.on{background:#ff3fae;color:#fff;box-shadow:0 3px 0 #a0206a}
.arc-view{position:relative;flex:1;min-height:0;overflow:hidden}
.arc-view canvas{position:absolute;inset:0;display:block;width:100%;height:100%;touch-action:none}
.arc-hud{position:absolute;top:8px;left:50%;transform:translateX(-50%);display:flex;gap:8px;white-space:nowrap;pointer-events:none}
.arc-hud span{background:rgba(20,16,40,.78);padding:5px 12px;border-radius:999px;font-weight:900;font-size:15px}
.arc-hud:empty{display:none}
.arc-hud:empty + .arc-msg{top:8px}
.arc-msg{position:absolute;top:46px;left:50%;transform:translateX(-50%);background:rgba(20,16,40,.9);box-shadow:0 0 0 6px rgba(20,16,40,.35);padding:7px 16px;border-radius:999px;white-space:nowrap;font-weight:800;font-size:15px;pointer-events:none}
.arc-msg:empty{display:none}
.arc-pt{position:absolute;font-weight:900;font-size:22px;white-space:nowrap;pointer-events:none;text-shadow:0 2px 0 #000,0 0 6px rgba(0,0,0,.6);transform:translate(-50%,-50%)}
.arc-ctl{display:flex;justify-content:center;align-items:center;gap:6px;padding:8px 8px;min-height:66px}
.arc-ctl .pad{display:flex;align-items:center;justify-content:center;padding:0;width:46px;height:46px;flex:none;background:#3a3166;font-size:18px;box-shadow:0 4px 0 #221c44}
.arc-ctl .pad.on{transform:translateY(3px);box-shadow:0 1px 0 #221c44;background:#5a4c9a}
.arc-ctl .big{display:flex;align-items:center;gap:6px;height:50px;padding:0 18px;margin-left:6px;background:linear-gradient(#ff6fbc,#e0287f);font-weight:900;font-size:17px;box-shadow:0 4px 0 #8f1450}
.arc-ctl .big.sub{background:linear-gradient(#ffd84a,#e8a10c);color:#5a3200;box-shadow:0 4px 0 #9a6400;padding:0 12px;font-size:15px}
@media (max-width:420px){.arc-ctl{gap:4px;padding:8px 4px}.arc-ctl .pad{width:40px}.arc-ctl .big{padding:0 12px;margin-left:2px}.arc-ctl .big.sub{padding:0 8px;font-size:13px;gap:3px}}
@media (max-width:420px){.arc-tabs{gap:4px;padding:0 8px 8px}.arc-tabs button{font-size:12px}}
.arc-ctl .big img{width:22px;height:22px;image-rendering:pixelated}
.arc-sub{display:flex;gap:6px;padding:0 10px 10px}
.arc-sub button{flex:1;min-width:0;padding:9px 2px;background:#2c2552;font-size:13px;font-weight:700;box-shadow:0 3px 0 #1b1638}
.arc-pop{position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);width:min(92%,420px);max-height:86%;overflow:auto;background:#251f48;border:2px solid #ff3fae;border-radius:14px;padding:12px;box-shadow:0 10px 30px rgba(0,0,0,.5)}
.arc-pop h3{margin:0 0 8px;font-size:16px;white-space:nowrap}
.arc-pop .row{display:flex;align-items:center;gap:8px;padding:5px 2px;border-top:1px solid #3a3166;white-space:nowrap}
.arc-pop .row img{width:44px;height:44px;border-radius:8px;background:#3a3166}
.arc-pop .row b{min-width:2.2em}
.arc-pop .grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(76px,1fr));gap:6px}
.arc-pop .cell{display:flex;flex-direction:column;align-items:center;gap:2px;background:#2f2858;border-radius:10px;padding:5px 2px;white-space:nowrap;font-size:12px}
.arc-pop .cell img{width:56px;height:56px}
.arc-pop .muted{color:#b8b0e0;white-space:nowrap}
.arc-pop .close{display:block;margin:10px auto 0;padding:8px 26px;background:#3a3166}
`;
let cssOn = false;
const addCss = () => { if (cssOn) return; cssOn = true; const s = document.createElement('style'); s.textContent = CSS; document.head.append(s); };

// 景品の小さな絵（その場で 3D から撮る）
let thumbR = null; const thumbC = {};
function thumb(P) {
  const key = P.k + P.col; if (thumbC[key]) return thumbC[key];
  try {
    if (!thumbR) { thumbR = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true }); thumbR.setSize(112, 112); thumbR.outputColorSpace = THREE.SRGBColorSpace; }
    const sc = new THREE.Scene(); sc.add(new THREE.HemisphereLight(0xffffff, 0x50406a, 1.6)); const d = new THREE.DirectionalLight(0xffffff, 1.8); d.position.set(1, 2, 3); sc.add(d);
    const full = PRIZES.find((q) => q.k === P.k && q.col === P.col) || PRIZES.find((q) => q.k === P.k) || PRIZES[0];
    const b = makePlush(full); b.g.rotation.y = -0.35; sc.add(b.g);
    const cam = new THREE.PerspectiveCamera(30, 1, 0.1, 10); cam.position.set(0, b.top * 0.62, 1.45); cam.lookAt(0, b.top * 0.48, 0);
    thumbR.render(sc, cam); return (thumbC[key] = thumbR.domElement.toDataURL());
  } catch (e) { return COIN_URL; }
}

const GAMES = [['crane', 'クレーン', craneGame], ['mole', 'もぐらたたき', moleGame], ['medal', 'メダル', medalGame], ['roulette', 'ルーレット', rouletteGame]];
const RANK_NAME = { mole: 'もぐらたたき' };

export function openArcade(first = 'crane') {
  addCss();
  const el = document.createElement('div'); el.className = 'arc';
  el.innerHTML = `<div class="arc-top"><span class="arc-ttl">ゲームセンター</span><span class="arc-coin" title="島コイン（テスト）"><img src="${COIN_URL}" alt="島コイン"><b></b></span><button type="button" class="arc-x" aria-label="閉じる">×</button></div>` +
    `<div class="arc-tabs">${GAMES.map(([k, n]) => `<button type="button" data-g="${k}">${n}</button>`).join('')}</div>` +
    '<div class="arc-view"><div class="arc-hud"></div><div class="arc-msg"></div></div><div class="arc-ctl"></div>' +
    '<div class="arc-sub"><button type="button" data-s="prz"></button><button type="button" data-s="rank">ランキング</button><button type="button" data-s="add">テスト +100 枚</button></div>';
  document.body.append(el);
  const $ = (s) => el.querySelector(s), view = $('.arc-view'), hudEl = $('.arc-hud'), msgEl = $('.arc-msg'), ctlEl = $('.arc-ctl');
  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2)); renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap; renderer.outputColorSpace = THREE.SRGBColorSpace;
  view.prepend(renderer.domElement);
  const cam = new THREE.PerspectiveCamera(36, 1, 0.05, 60);
  let game = null, gkey = null, pop = null;
  const coinUi = () => { $('.arc-coin b').textContent = wallet.get(); };
  const przUi = () => { $('[data-s="prz"]').textContent = `取ったもの ${prizeList.get().length}`; };
  const api = {
    luck: null,
    spend(k = 1) { const ok = wallet.spend(k); coinUi(); return ok; },
    medals: () => medals.get(),
    medalAdd(k) { medals.set(medals.get() + k); },
    say(t) { msgEl.textContent = t || ''; },
    msgHas: (w) => msgEl.textContent.includes(w),
    ctlUi() { if (game) game.ctl(ctlEl); },
    prize(p) { prizeList.add(p); przUi(); },
    pop(text, v3, color) {
      const p = v3.clone().project(cam), d = document.createElement('div'); d.className = 'arc-pt'; d.textContent = text; d.style.color = color || '#fff';
      d.style.left = ((p.x * 0.5 + 0.5) * view.clientWidth) + 'px'; d.style.top = ((-p.y * 0.5 + 0.5) * view.clientHeight) + 'px'; view.append(d);
      const t0 = performance.now(); const step = () => { const k = (performance.now() - t0) / 700; d.style.transform = `translate(-50%,${-50 - k * 60}%)`; d.style.opacity = String(1 - Math.max(0, k - 0.5) * 2); if (k < 1) requestAnimationFrame(step); else d.remove(); }; requestAnimationFrame(step);
    },
  };
  function resize() { const w = view.clientWidth, h = view.clientHeight; renderer.setSize(w, h, false); if (game) game.view(cam, w / Math.max(1, h)); }
  function setGame(k) {
    if (game && game.busy()) { api.say('いまの遊びが終わってから'); return; }
    if (game) game.scene.traverse((o) => { if (o.geometry) o.geometry.dispose(); });
    const G = GAMES.find((g) => g[0] === k) || GAMES[0]; gkey = G[0]; game = G[2](api);
    el.querySelectorAll('.arc-tabs button').forEach((b) => b.classList.toggle('on', b.dataset.g === gkey));
    closePop(); resize(); game.ctl(ctlEl); api.say(''); game.start();
  }
  function closePop() { if (pop) { pop.remove(); pop = null; } }
  function showPop(html) { closePop(); pop = document.createElement('div'); pop.className = 'arc-pop'; pop.innerHTML = html + '<button type="button" class="close">閉じる</button>'; view.append(pop); pop.querySelector('.close').onclick = closePop; }
  function showPrizes() {
    const a = prizeList.get();
    if (!a.length) { showPop('<h3>取ったもの</h3><p class="muted">まだありません</p>'); return; }
    const cnt = {}; for (const p of a) { const k = p.k + '_' + p.col; (cnt[k] ||= { p, n: 0 }).n++; }
    showPop(`<h3>取ったもの（${a.length} こ）</h3><div class="grid">${Object.values(cnt).map(({ p, n }) => `<div class="cell"><img src="${thumb(p)}" alt=""><span>${p.name}${n > 1 ? ` ×${n}` : ''}</span></div>`).join('')}</div>`);
  }
  function showRank() {
    const d2 = (t) => { const d = new Date(t); return `${d.getMonth() + 1}/${d.getDate()}`; };
    showPop('<h3>ランキング（この端末）</h3>' + ['mole'].map((g) => { const a = rankOf(g); return `<p class="muted" style="margin:10px 0 4px">${RANK_NAME[g]}</p>` + (a.length ? a.map((e, i) => `<div class="row"><b>${i + 1} 位</b><span>${e.s} 点</span><span class="muted">${d2(e.d)}</span></div>`).join('') : '<div class="row muted">まだありません</div>'); }).join('') +
      `<p class="muted" style="margin:10px 0 4px">クレーン</p><div class="row"><span>取ったもの ${prizeList.get().length} こ</span></div>` +
      `<p class="muted" style="margin:10px 0 4px">メダル</p><div class="row"><span>持っているメダル ${medals.get()} 枚</span></div>`);
  }
  el.querySelectorAll('.arc-tabs button').forEach((b) => (b.onclick = () => setGame(b.dataset.g)));
  el.querySelector('[data-s="prz"]').onclick = showPrizes;
  el.querySelector('[data-s="rank"]').onclick = showRank;
  el.querySelector('[data-s="add"]').onclick = () => { wallet.add(100); coinUi(); api.say('テストのコインを 100 枚足しました'); };
  // タップ（もぐら）
  const rc = new THREE.Raycaster(), ndc = new THREE.Vector2();
  renderer.domElement.addEventListener('pointerdown', (e) => {
    if (pop || !game) return; const r = renderer.domElement.getBoundingClientRect();
    ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1); rc.setFromCamera(ndc, cam); game.tap(rc.ray);
  });
  const onKey = (e) => { if (game && game.key(e, e.type === 'keydown')) e.preventDefault(); };
  addEventListener('keydown', onKey); addEventListener('keyup', onKey);
  const ro = new ResizeObserver(resize); ro.observe(view);
  // 村の 3D は止めておく（重ならないし、軽くなる）
  const P = window.PLAY; const paused = !!(P && P.renderer && P.frame); if (paused) P.renderer.setAnimationLoop(null);
  let last = performance.now(), hudTxt = null;
  function frame(dtFix) {
    const now = performance.now(), dt = dtFix || Math.min(0.05, (now - last) / 1000); last = now;
    if (game) { game.update(dt); const h = game.hud(); if (h !== hudTxt) { hudEl.innerHTML = h; hudTxt = h; } renderer.render(game.scene, cam); }
  }
  const A = { manual: false };
  renderer.setAnimationLoop(() => { if (!A.manual) frame(); });
  function close() {
    if (game && game.busy() && !confirmClose()) return;
    renderer.setAnimationLoop(null); ro.disconnect(); removeEventListener('keydown', onKey); removeEventListener('keyup', onKey);
    renderer.dispose(); el.remove(); if (paused) P.renderer.setAnimationLoop(P.frame);
    window.ARCADE = null; if (A.onClose) A.onClose();
  }
  const confirmClose = () => true; // 遊んでいる途中でも閉じられる（使ったコインはもどらない）
  $('.arc-x').onclick = close;
  coinUi(); przUi(); setGame(first);
  // 確かめ用（撮影の台本から動かす）
  Object.assign(A, { el, api, renderer, cam, close, setGame, frame, step: (dt) => frame(dt), showPrizes, showRank, closePop });
  Object.defineProperty(A, 'game', { get: () => game });
  window.ARCADE = A;
  return A;
}

// 村につなぐ：入口のまわり（x・z・半径 r）に村人がいる時だけ「あそぶ」を出す。返す関数を毎コマ、村人のいる所で呼ぶ
export function attachArcade({ x, z, r, parent }) {
  addCss();
  const host = parent || document.getElementById('stage') || document.body;
  const b = document.createElement('button'); b.type = 'button'; b.className = 'arc-go'; b.innerHTML = `<img src="${COIN_URL}" alt=""><span>あそぶ</span>`; b.hidden = true; host.append(b);
  let seen = 0, near = false, open = null;
  b.onclick = () => { if (open) return; b.hidden = true; open = openArcade(); open.onClose = () => { open = null; }; };
  setInterval(() => { if (!b.hidden && performance.now() - seen > 400) b.hidden = true; }, 200); // 村のタブを離れたら消す
  return (p) => {
    seen = performance.now();
    near = Math.hypot(p.x - x, p.z - z) < r;
    b.hidden = !near || !!open;
  };
}

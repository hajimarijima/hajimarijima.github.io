// ゲームセンター（遊ぶの村・テスト。EXTRAS の時だけ village.js から読む）
//   入口に近づくと「あそぶ」が出て、押すとゲーセンの画面が開く。クレーンゲーム・もぐらたたき・射的。
//   島コインはまだだれも持っていない（L.coin）ので、テスト用の残高を localStorage に置く。1 回 1 枚。
//   点数・ランキング・取ったものも localStorage だけ（サーバー・data/ には書かない）。
//   コインの絵はガチャのページのドット絵のコイン（video/chira/island_coin.svg と同じ）。
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

const FONT = '"BIZ UDPGothic", "Yu Gothic", "Meiryo", sans-serif';
const COIN_SVG = "<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 16 16' shape-rendering='crispEdges'><rect x='5' y='0' width='6' height='16' fill='#a86a10'/><rect x='0' y='5' width='16' height='6' fill='#a86a10'/><rect x='2' y='2' width='12' height='12' fill='#a86a10'/><rect x='1' y='3' width='14' height='10' fill='#a86a10'/><rect x='3' y='1' width='10' height='14' fill='#a86a10'/><rect x='5' y='1' width='6' height='14' fill='#f0b830'/><rect x='1' y='5' width='14' height='6' fill='#f0b830'/><rect x='3' y='2' width='10' height='12' fill='#f0b830'/><rect x='2' y='3' width='12' height='10' fill='#f0b830'/><rect x='4' y='3' width='8' height='10' fill='#ffd860'/><rect x='3' y='4' width='10' height='8' fill='#ffd860'/><rect x='4' y='2' width='3' height='1' fill='#fff2b8'/><rect x='2' y='4' width='1' height='3' fill='#fff2b8'/><rect x='8' y='7' width='1' height='4' fill='#b07818'/><rect x='5' y='11' width='6' height='1' fill='#b07818'/><rect x='6' y='5' width='2' height='1' fill='#b07818'/><rect x='5' y='6' width='2' height='1' fill='#b07818'/><rect x='9' y='5' width='2' height='1' fill='#b07818'/><rect x='10' y='6' width='1' height='1' fill='#b07818'/><rect x='8' y='6' width='1' height='1' fill='#b07818'/></svg>";
const COIN_URL = 'data:image/svg+xml,' + encodeURIComponent(COIN_SVG);

// ---------- 記録（localStorage だけ） ----------
const KEY = { coins: 'arcade.coins', prizes: 'arcade.prizes', rank: 'arcade.rank' };
const START_COINS = 10;
const lsGet = (k, d) => { try { const s = localStorage.getItem(k); return s == null ? d : JSON.parse(s); } catch (e) { return d; } };
const lsSet = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* 入らなくても遊べる */ } };
export const wallet = {
  get: () => { const n = lsGet(KEY.coins, null); return Number.isInteger(n) && n >= 0 ? n : START_COINS; },
  spend() { const n = wallet.get(); if (n < 1) return false; lsSet(KEY.coins, n - 1); return true; },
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
    if (C.st !== 'close' && C.st !== 'release' && C.st !== 'up') C.th = Math.min(TH_OPEN, C.th + 1.6 * dt);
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

// ---------- 射的 ----------
const SHOTS = 10;
function shootGame(A) {
  const scene = new THREE.Scene(); scene.background = new THREE.Color(0x1c1736);
  room(scene, 14, -1.4); const sun = lights(scene, 6); sun.position.set(0.8, 5, 4);
  const G = new THREE.Group(); scene.add(G);
  const WOOD = mat(0xb87a44, { r: 0.7 }), WOOD2 = mat(0x8a5630, { r: 0.75 }), RED = mat(0xc8203a, { r: 0.85 }), RED2 = mat(0xa81830, { r: 0.85 }), WHT = mat(0xf6f0e4, { r: 0.6 });
  // 奥のカーテン（ひだ）・左右の柱・上の日よけ（赤白の段）・看板
  for (let i = 0; i < 16; i++) { const c = sh(new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 2.9, 14), i % 2 ? RED : RED2), false); c.position.set(-1.5 + i * 0.2, 1.45, -0.62); G.add(c); }
  for (const s of [-1, 1]) rb(G, s * 1.75 - 0.08, s * 1.75 + 0.08, 0, 3.05, -0.75, 0.55, WOOD2, 0.03);
  for (let i = 0; i < 9; i++) { const x0 = -1.95 + i * (3.9 / 9); rb(G, x0, x0 + 3.9 / 9, 3.02, 3.14, -0.8, 0.95, i % 2 ? WHT : RED, 0.02); }
  rb(G, -1.97, 1.97, 3.14, 3.22, -0.82, 0.97, WOOD2, 0.02);
  rb(G, -0.75, 0.75, 3.22, 3.7, 0.3, 0.42, mat(0xfff2c8, { r: 0.6 }), 0.04);
  label(G, '射的', 1.2, 0.4, 0, 3.46, 0.425, '#d8203a', 0.15);
  // 棚 3 段（板・前のふち・下の腕木）
  const SHELVES = [0.95, 1.65, 2.35], SD = 0.9, SZ0 = -0.5;
  for (const y of SHELVES) { rb(G, -1.67, 1.67, y - 0.06, y, SZ0, SZ0 + SD, WOOD, 0.015); rb(G, -1.67, 1.67, y - 0.1, y - 0.06, SZ0 + SD - 0.06, SZ0 + SD, WOOD2, 0.01); for (const x of [-1.1, 0, 1.1]) rb(G, x - 0.04, x + 0.04, y - 0.3, y - 0.06, SZ0, SZ0 + 0.3, WOOD2, 0.01); }
  // 手前の台と、台の上のコルク銃（台に立てた支えの上で向きを変える）
  rb(G, -1.9, 1.9, 0, 0.9, 1.5, 2.0, WOOD, 0.04); rb(G, -1.96, 1.96, 0.9, 0.96, 1.44, 2.06, WOOD2, 0.02);
  // 銃は台の右寄り（まん中の的を隠さない）。支えの柱の上で回る。上を向いても台尻が台に当たらない高さ
  const GX = 0.95, GY = 1.4, GZ = 1.75;
  cyl(G, 0.025, 0.045, GY - 0.035 - 0.96, GX, (GY - 0.035 + 0.96) / 2, GZ, mat(0x3a3a44, { r: 0.4, m: 0.4 }), 10);
  cyl(G, 0.08, 0.09, 0.03, GX, 0.975, GZ, mat(0x3a3a44, { r: 0.4, m: 0.4 }), 16);
  const gun = new THREE.Group(); gun.position.set(GX, GY, GZ); G.add(gun);
  rbox(gun, 0.07, 0.07, 0.62, 0, 0.0, -0.1, mat(0x30323a, { r: 0.35, m: 0.5 }), 0.02);
  rbox(gun, 0.1, 0.13, 0.36, 0, -0.03, 0.34, mat(0x9a5a2a, { r: 0.6 }), 0.03);
  const cork0 = cyl(gun, 0.03, 0.026, 0.05, 0, 0, -0.435, mat(0xd8a868, { r: 0.9 }), 12); cork0.rotation.x = Math.PI / 2;
  // コルクのおけ（台の上・左）。コルクはおけの中に入れて、口の上に少し見せる
  cyl(G, 0.16, 0.13, 0.2, -1.2, 1.06, 1.72, mat(0x5a8ad0, { r: 0.5 }), 20);
  cyl(G, 0.15, 0.15, 0.01, -1.2, 1.14, 1.72, mat(0x2a3a5a, { r: 0.9 }), 20);
  for (let i = 0; i < 6; i++) { const c = cyl(G, 0.03, 0.026, 0.05, -1.2 + Math.cos(i) * 0.075, 1.165, 1.72 + Math.sin(i) * 0.075, mat(0xd8a868, { r: 0.9 }), 10); c.rotation.set(0.25 * (i % 3), 0, 0.2 * (i % 2)); }
  // 的（棚の上に立つ。倒れる時は、うしろ下の角を軸にうしろへ倒れて棚の上に寝る）
  const TT = [
    { k: 'can', pts: 3, p: 0.9 }, { k: 'daruma', pts: 2, p: 0.62 }, { k: 'box', pts: 1, p: 0.4 }, { k: 'duck', pts: 2, p: 0.75 }, { k: 'bottle', pts: 3, p: 0.85 },
  ];
  function makeTarget(k) {
    const g = new THREE.Group(); let h, d;
    if (k === 'can') { h = 0.24; d = 0.18; cyl(g, 0.09, 0.09, 0.22, 0, 0.11, d / 2, mat(0xd8dde4, { r: 0.3, m: 0.6 }), 22); cyl(g, 0.091, 0.091, 0.13, 0, 0.11, d / 2, mat(0x2a8ad8, { r: 0.5 }), 22); cyl(g, 0.082, 0.09, 0.02, 0, 0.23, d / 2, mat(0xc8ccd4, { r: 0.3, m: 0.6 }), 22); }
    else if (k === 'bottle') { h = 0.36; d = 0.16; cyl(g, 0.075, 0.08, 0.2, 0, 0.1, d / 2, mat(0x3ab070, { r: 0.25 }), 18); cyl(g, 0.03, 0.075, 0.08, 0, 0.24, d / 2, mat(0x3ab070, { r: 0.25 }), 18); cyl(g, 0.032, 0.032, 0.06, 0, 0.31, d / 2, mat(0xffd23a, { r: 0.4 }), 12); cyl(g, 0.081, 0.081, 0.07, 0, 0.1, d / 2, mat(0xfff2c8, { r: 0.6 }), 18); }
    else if (k === 'daruma') { h = 0.32; d = 0.26; sph(g, 0.13, 0, 0.14, d / 2, mat(0xd82a2a, { r: 0.45 }), 1, 1.08, 1); sph(g, 0.075, 0, 0.17, d / 2 + 0.07, mat(0xfff0dc, { r: 0.6 }), 1, 1, 0.6); for (const s of [-1, 1]) sph(g, 0.016, s * 0.028, 0.18, d / 2 + 0.11, mat(0x151018), 1, 1, 0.6, 8); sph(g, 0.03, 0, 0.065, d / 2 + 0.1, mat(0xffd23a, { r: 0.4 }), 1.6, 0.8, 0.5, 10); }
    else if (k === 'box') { h = 0.36; d = 0.2; rb(g, -0.15, 0.15, 0, 0.36, 0, d, mat(0xffffff, { r: 0.5 }), 0.02); rb(g, -0.155, 0.155, 0, 0.36, d / 2 - 0.03, d / 2 + 0.03, mat(0xff4f9a, { r: 0.5 }), 0.008); rb(g, -0.03, 0.03, 0, 0.365, -0.005, d + 0.005, mat(0xff4f9a, { r: 0.5 }), 0.008); for (const s of [-1, 1]) sph(g, 0.05, s * 0.05, 0.39, d / 2, mat(0xff4f9a, { r: 0.5 }), 1, 0.6, 0.6, 10); }
    else { h = 0.3; d = 0.26; sph(g, 0.12, 0, 0.102, d / 2, mat(0xffd84a, { r: 0.6 }), 1, 0.85, 1.05); sph(g, 0.075, 0, 0.22, d / 2 + 0.04, mat(0xffd84a, { r: 0.6 })); const b = sh(new THREE.Mesh(new THREE.ConeGeometry(0.03, 0.07, 10), mat(0xff8a20, { r: 0.6 }))); b.rotation.x = Math.PI / 2; b.position.set(0, 0.21, d / 2 + 0.135); g.add(b); for (const s of [-1, 1]) sph(g, 0.014, s * 0.035, 0.24, d / 2 + 0.1, mat(0x151018), 1, 1, 0.6, 8); }
    return { g, h, d };
  }
  const targets = [];
  function setup() {
    for (const t of targets) G.remove(t.piv); targets.length = 0;
    const order = [[0, 1, 4, 2, 0, 3], [3, 0, 2, 4, 1], [4, 2, 0, 3, 1, 0]];
    SHELVES.forEach((y, si) => {
      const row = order[si], n = row.length, span = 3.0;
      row.forEach((ti, i) => {
        const T = TT[ti], b = makeTarget(T.k), x = -span / 2 + span * (i + 0.5) / n, zc = 0.13;
        const piv = new THREE.Group(); piv.position.set(x, y, zc - b.d / 2); piv.rotation.y = 0; piv.add(b.g); G.add(piv);
        targets.push({ ...T, ...b, piv, st: 'up', t: 0, ang: 0 });
      });
    });
  }
  setup();
  const corks = [];
  const S = { st: 'idle', shots: 0, score: 0, aim: new THREE.Vector3(0, 1.6, 0) };
  function insert() { if (S.st !== 'idle') return; if (!A.spend()) { A.say('コインが足りません'); return; } setup(); Object.assign(S, { st: 'play', shots: SHOTS, score: 0 }); A.say('的をタップして撃つ'); A.ctlUi(); }
  const ray = new THREE.Raycaster(), _m = new THREE.Vector3();
  function tap(r) {
    if (S.st !== 'play' || S.shots <= 0) return;
    ray.ray.copy(r);
    const up = targets.filter((t) => t.st === 'up' || t.st === 'wob');
    const hit = ray.intersectObjects(up.map((t) => t.piv), true)[0];
    let to, tg = null;
    if (hit) { to = hit.point.clone(); let o = hit.object; tg = up.find((t) => { let p = o; while (p) { if (p === t.piv) return true; p = p.parent; } return false; }); }
    else { const pl = new THREE.Plane(new THREE.Vector3(0, 0, 1), 0.5); to = ray.ray.intersectPlane(pl, new THREE.Vector3()) || r.at(4, new THREE.Vector3()); }
    S.aim.copy(to); S.shots--;
    gun.updateMatrixWorld(true); _m.set(0, 0, -0.45).applyMatrix4(gun.matrixWorld);
    const c = cyl(G, 0.03, 0.026, 0.05, _m.x, _m.y, _m.z, mat(0xd8a868, { r: 0.9 }), 12); c.lookAt(to); c.rotateX(Math.PI / 2);
    corks.push({ m: c, a: _m.clone(), b: to, t: 0, tg, drop: false, vy: 0 });
  }
  function end() { S.st = 'idle'; const r = addRank('shoot', S.score); A.say(`おしまい！ ${S.score} 点${r === 1 ? '（1 位）' : ''}`); A.ctlUi(); }
  function update(dt) {
    // 銃はねらった所へ向く（支えの上で回るだけ）
    const dx = S.aim.x - GX, dy = S.aim.y - GY, dz = S.aim.z - GZ;
    const yaw = Math.atan2(-dx, -dz), pitch = Math.atan2(dy, Math.hypot(dx, dz));
    gun.rotation.order = 'YXZ'; gun.rotation.y += (yaw - gun.rotation.y) * Math.min(1, dt * 12); gun.rotation.x += (THREE.MathUtils.clamp(pitch, -0.2, 0.6) - gun.rotation.x) * Math.min(1, dt * 12);
    cork0.visible = S.st === 'play' && S.shots > 0;
    for (let i = corks.length - 1; i >= 0; i--) {
      const c = corks[i]; c.t += dt;
      if (!c.drop) {
        const u = Math.min(1, c.t / 0.22); c.m.position.lerpVectors(c.a, c.b, u);
        if (u >= 1) {
          c.drop = true; c.t = 0;
          if (c.tg && (c.tg.st === 'up' || c.tg.st === 'wob')) {
            const luck = A.luck != null ? A.luck : Math.random();
            if (luck < c.tg.p) { c.tg.st = 'fall'; c.tg.t = 0; S.score += c.tg.pts; A.pop(`+${c.tg.pts}`, c.b.clone().setY(c.b.y + 0.25), '#ffe45a'); }
            else { c.tg.st = 'wob'; c.tg.t = 0; A.say('おしい！'); }
          }
        }
      } else { c.vy -= 6 * dt; c.m.position.y += c.vy * dt; c.m.position.z += dt * 0.4; c.m.scale.setScalar(Math.max(0.01, 1 - c.t * 2.4)); if (c.t > 0.4) { G.remove(c.m); corks.splice(i, 1); } }
    }
    for (const t of targets) {
      if (t.st === 'fall') { t.t += dt; const u = Math.min(1, t.t / 0.35); t.ang = -Math.PI / 2 * (u * u) ; if (u >= 1) { t.st = 'down'; t.t = 0; } }
      else if (t.st === 'down') { t.t += dt; t.ang = -Math.PI / 2 + Math.sin(Math.min(1, t.t / 0.25) * Math.PI) * 0.12; }
      else if (t.st === 'wob') { t.t += dt; t.ang = -Math.abs(Math.sin(t.t * 18)) * 0.16 * Math.max(0, 1 - t.t / 0.6); if (t.t > 0.6) { t.st = 'up'; t.ang = 0; } }
      t.piv.rotation.x = t.ang;
    }
    if (S.st === 'play' && S.shots <= 0 && !corks.length && !targets.some((t) => t.st === 'fall' || t.st === 'wob')) end();
    if (S.st === 'play' && targets.every((t) => t.st === 'down') && !corks.length) end();
  }
  return {
    scene, S, targets,
    view: (cam, aspect) => fitCam(cam, aspect, [0, 2.0, 0.6], 4.0, 4.6, [0, 0.12, 1]),
    update, insert, tap, busy: () => S.st !== 'idle',
    ctl(el) { el.innerHTML = `<button type="button" class="big" data-a="ins"${S.st === 'idle' ? '' : ' disabled'}><img src="${COIN_URL}" alt="">1 枚で遊ぶ</button>`; el.querySelector('.big').onclick = insert; },
    key: (e, down) => { if (down && (e.key === ' ' || e.key === 'Enter')) { insert(); return true; } return false; },
    hud: () => `<span>のこり ${S.st === 'play' ? S.shots : SHOTS} 発</span><span>${S.score} 点</span>`,
    start: () => A.say('1 枚で 10 発'),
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

const GAMES = [['crane', 'クレーン', craneGame], ['mole', 'もぐらたたき', moleGame], ['shoot', '射的', shootGame]];
const RANK_NAME = { mole: 'もぐらたたき', shoot: '射的' };

export function openArcade(first = 'crane') {
  addCss();
  const el = document.createElement('div'); el.className = 'arc';
  el.innerHTML = `<div class="arc-top"><span class="arc-ttl">ゲームセンター</span><span class="arc-coin" title="島コイン（テスト）"><img src="${COIN_URL}" alt="島コイン"><b></b></span><button type="button" class="arc-x" aria-label="閉じる">×</button></div>` +
    `<div class="arc-tabs">${GAMES.map(([k, n]) => `<button type="button" data-g="${k}">${n}</button>`).join('')}</div>` +
    '<div class="arc-view"><div class="arc-hud"></div><div class="arc-msg"></div></div><div class="arc-ctl"></div>' +
    '<div class="arc-sub"><button type="button" data-s="prz"></button><button type="button" data-s="rank">ランキング</button><button type="button" data-s="add">テスト +10 枚</button></div>';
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
    spend() { const ok = wallet.spend(); coinUi(); return ok; },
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
    showPop('<h3>ランキング（この端末）</h3>' + ['mole', 'shoot'].map((g) => { const a = rankOf(g); return `<p class="muted" style="margin:10px 0 4px">${RANK_NAME[g]}</p>` + (a.length ? a.map((e, i) => `<div class="row"><b>${i + 1} 位</b><span>${e.s} 点</span><span class="muted">${d2(e.d)}</span></div>`).join('') : '<div class="row muted">まだありません</div>'); }).join('') +
      `<p class="muted" style="margin:10px 0 4px">クレーン</p><div class="row"><span>取ったもの ${prizeList.get().length} こ</span></div>`);
  }
  el.querySelectorAll('.arc-tabs button').forEach((b) => (b.onclick = () => setGame(b.dataset.g)));
  el.querySelector('[data-s="prz"]').onclick = showPrizes;
  el.querySelector('[data-s="rank"]').onclick = showRank;
  el.querySelector('[data-s="add"]').onclick = () => { wallet.add(10); coinUi(); api.say('テストのコインを 10 枚足しました'); };
  // タップ（もぐら・射的）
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

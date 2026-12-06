// 占領戦（テスト。EXTRAS の時だけ）：村の北西の海に、まんなか島 1・内の島 2・外の島 2 の 5 島が渦を巻くように並ぶ。外ほど島が大きい。
//   1 つの島に区画（枠）がいくつもある。外の島は 10 区画、内の島は 6、まんなか島は 2。内の区画ほどコインが多い。
//   区画は床の色とふちの色で持ち主が分かる（旗は立てない。戦いの間だけ、守る区画に旗が 1 本立つ）。
//   区画を取るには、その区画の上で「ウェーブ」に挑戦する。今の持ち主の記録より多くのウェーブをクリアすると占領。
//   いろいろな敵（スライム数種・きのこおばけ・カニ・コウモリ・ゴーレム…）が守る旗をめざして来る。近くの敵はピコピコハンマーで自動でたたいて押し返す。
//   ウェーブの合間に「柵を置く／罠を置く／強くなる」から 1 つ選ぶ。旗まで来られたら終わり。
//   挑戦は 1 人 1 日 1 回（日付で判定）。持ち主・記録・回数はこの端末の localStorage だけ（テスト。サーバーには書かない）。
//   島々は村の升（A*）には入れない。島の上の歩きはここで受ける（tap）。床の高さだけ village.js の pads に足す。
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { whoami } from '../mine.js';
import { walkTo } from './hero.js';

// ---------- 決まり（数字はここにまとめる） ----------
export const COINS = [50, 20, 10];                    // 区画 1 つで持ち主が 1 日にもらえるコイン（[まんなか, 内, 外]。テストでは表示だけ）
export const TRIES_PER_DAY = 1;                       // 挑戦は 1 日 1 回（0:00〜23:59）
const RINGS = [                                       // 輪ごと：島の数・島の大きさ・区画の数・まんなかからの遠さ
  { n: 1, R: 5.2, plots: 2, D: 0, names: ['まんなか島'] },
  { n: 2, R: 7.0, plots: 6, D: 17, names: ['さくら島', 'みかん島'] },
  { n: 2, R: 9.6, plots: 10, D: 29, names: ['もり島', 'うみ島'] },
];
const SPIRAL = 0.12, TWIST = 1.4;                     // 渦：同じ輪でも 1 つ進むごとに 12% 外へ・輪ごとに回す角度
const PLOT = 2.5;                                     // 区画の 1 辺
const WAVE = {
  count: (n) => 3 + 2 * n,                            // 敵の数（大きい敵は別）
  hp: (n) => Math.floor((n - 1) / 4),                 // 敵の固さに足す
  speed: (n) => Math.min(1.5, 0.75 + 0.06 * n),       // 進む速さ（1 秒に何マス）。敵ごとの速さをかける
  gap: (n) => Math.max(0.3, 1.2 - 0.07 * n),          // 出てくる間（秒）
  king: (n) => n % 4 === 0,                           // 4 の倍数：王冠スライム（たおすと 2 つに分かれる）
  boss: (n) => n % 5 === 0,                           // 5 の倍数：おおゴーレム
  dirs: (n) => (n <= 2 ? 1 : n <= 5 ? 2 : 3),         // 来る向きの数
  unlock: ['slime', 'puddle', 'shroom', 'crab', 'bat', 'spike', 'golem'], // ウェーブ n で n 番めまでの敵が出る（新しい 4 種がまざる）
};
// 敵：hp 固さ・sp 速さ・r 当たりの広さ・kb 押されやすさ・fly 飛ぶ高さ（柵・罠・物の上を越える）・chew 柵をこわす速さ・split 分かれる数
const KINDS = {
  slime: { name: 'スライム', hp: 1, sp: 1.0, r: 0.41, kb: 1 },
  puddle: { name: 'みずたまりスライム', hp: 1, sp: 1.5, r: 0.46, kb: 1.2 },
  spike: { name: 'とげスライム', hp: 3, sp: 0.85, r: 0.43, kb: 0.8 },
  king: { name: '王冠スライム', hp: 4, sp: 0.65, r: 0.72, kb: 0.45, split: 2 },
  shroom: { name: 'きのこおばけ', hp: 2, sp: 0.9, r: 0.42, kb: 1 },
  crab: { name: 'カニ', hp: 3, sp: 0.75, r: 0.5, kb: 0.55, chew: 2 },
  bat: { name: 'コウモリ', hp: 1, sp: 1.3, r: 0.38, kb: 1.4, fly: 1.25 },
  golem: { name: 'ゴーレム', hp: 5, sp: 0.55, r: 0.55, kb: 0.35, chew: 3 },
  boss: { name: 'おおゴーレム', hp: 10, sp: 0.45, r: 0.95, kb: 0.18, chew: 4 },
};
const HERO = { reach: 1.25, cool: 0.5, push: 5.0 };   // たたける近さ・間・押す力（強くなるごとに増える）
const POWER_MAX = 5;
const NAMES = ['カイ', 'リク', 'ハナ', 'ソラ', 'ミオ', 'ケン', 'ユイ', 'アオ', 'モモ', 'レン', 'サキ', 'タク']; // テストの持ち主（CPU）
const SAMPLE_REC = [9, 4, 1];                         // 輪ごとの見本の記録（+0〜2）
const KEY = 'village.conquest.v3';
const PI = Math.PI;
const PASTEL = [0xf4a6b8, 0x9ccaf2, 0xb6e39a, 0xf6cf7a, 0xc6b0f0, 0x8fd9cf, 0xf5b38a];
const MY_COL = 0xf2c14e, NO_COL = 0xffffff;
const hashS = (s) => { let h = 0; for (const c of s) h = (h * 31 + c.charCodeAt(0)) >>> 0; return h; };
const colOf = (name, me) => (name == null ? NO_COL : name === me ? MY_COL : PASTEL[hashS(name) % PASTEL.length]);
const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const ease = (k) => k * k * (3 - 2 * k);
const angD = (a, b) => { let d = (b - a) % (PI * 2); if (d > PI) d -= PI * 2; if (d < -PI) d += PI * 2; return d; };
const compass = (dx, dz) => ['北', '北東', '東', '南東', '南', '南西', '西', '北西'][((Math.round(Math.atan2(dx, -dz) / (PI / 4)) % 8) + 8) % 8];
const lam = (c, o = {}) => new THREE.MeshLambertMaterial({ color: c, flatShading: true, ...o });
const box = (G, w, h, d, c, x, y, z) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), typeof c === 'number' ? lam(c) : c); m.position.set(x, y, z); m.castShadow = m.receiveShadow = true; G.add(m); return m; };
const hex = (c) => '#' + new THREE.Color(c).getHexString();
const light = (c, k) => new THREE.Color(c).lerp(new THREE.Color(0xffffff), k).getHex();

// 1 行の札（文字の大きさは札に入るまで小さくする）
function plate(w, h, px = 512) {
  const cv = document.createElement('canvas'); cv.width = px; cv.height = Math.round(px * h / w);
  const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8;
  const g = cv.getContext('2d');
  const draw = (t, bg, fg) => { g.fillStyle = bg; g.fillRect(0, 0, cv.width, cv.height); let fs = Math.round(cv.height * 0.6); const F = (n) => `900 ${n}px "BIZ UDPGothic", "Yu Gothic", "Meiryo", sans-serif`; g.font = F(fs);
    while (fs > 10 && g.measureText(t).width > cv.width * 0.9) { fs -= 2; g.font = F(fs); }
    g.fillStyle = fg; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(t, cv.width / 2, cv.height / 2 + fs * 0.05); tex.needsUpdate = true; };
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshLambertMaterial({ map: tex })); m.userData.draw = draw; return m;
}

// ピコピコハンマー（模型）。柄は +y、頭は柄の先で z の向きに長い筒（手に持たせると頭が上下に立ち、打つ面が下を向く＝上から振り下ろす）
function makeHammer() {
  const g = new THREE.Group();
  box(g, 0.055, 0.46, 0.055, 0xf6d27a, 0, 0.17, 0);                  // 柄（黄色）
  box(g, 0.075, 0.07, 0.075, 0xe0a640, 0, -0.07, 0);                  // 柄じり
  const cyl = (r, l, c, z) => { const geo = new THREE.CylinderGeometry(r, r, l, 14); geo.rotateX(PI / 2); const m = new THREE.Mesh(geo, lam(c)); m.position.set(0, 0.47, z); m.castShadow = true; g.add(m); return m; };
  cyl(0.115, 0.3, 0xff8aa6, 0);                                       // 頭（じゃばら）
  for (const z of [-0.085, 0, 0.085]) cyl(0.13, 0.032, 0xe8638a, z);  // じゃばらの山（凹凸）
  for (const s of [-1, 1]) { cyl(0.122, 0.045, 0xffd75e, s * 0.17); cyl(0.07, 0.02, 0xfff3c4, s * 0.2); } // 打つ面（黄色のふた・白い芯）
  g.scale.setScalar(1.55);
  return g;
}

// ---------- 島々をつくる（村を組む時に 1 回） ----------
// C = { scene, K, RI, pads }。返す：{ isles, plots, AC, start(env) }
export function buildArch(C) {
  const { scene, K } = C;
  const RL = RINGS[RINGS.length - 1], ext = RL.D * (1 + SPIRAL * (RL.n - 1)) + RL.R * 1.25; // 島々の広がり
  const dist = C.RI + ext + 14, AC = { x: -dist / Math.SQRT2, z: -dist / Math.SQRT2 }; // 村の北西の海
  const TOP = 0.32, SLAB = 0.14;
  const nv = { x: -AC.x / dist, z: -AC.z / dist }, tv = { x: nv.z, z: -nv.x }; // 村の向き・その横
  // 区画の床（持ち主の色のふちの段＋2×2 の石だたみ）。形は 1 つを使い回す
  const baseGeo = new THREE.BoxGeometry(PLOT, 0.08, PLOT); baseGeo.translate(0, 0.04, 0);
  const tiles = []; for (const a of [-1, 1]) for (const b of [-1, 1]) { const t = new THREE.BoxGeometry(1.08, 0.06, 1.08); t.translate(a * 0.585, 0.11, b * 0.585); tiles.push(t); }
  const topGeo = mergeGeometries(tiles);
  const isles = [], plots = [];
  RINGS.forEach((RG, ring) => {
    for (let j = 0; j < RG.n; j++) {
      const a = ring * TWIST + (j / RG.n) * PI * 2 + 2.2, d = RG.D * (1 + SPIRAL * j);
      isles.push({ id: `${ring}${'abcde'[j]}`, i: isles.length, ring, j, name: RG.names[j], x: AC.x + Math.cos(a) * d, z: AC.z + Math.sin(a) * d, R: RG.R, seed: isles.length * 1.7 + 0.4, coins: COINS[ring], nPlots: RG.plots });
    }
  });
  const rIof = (I, a) => I.R * (1 + 0.05 * Math.sin(3 * a + I.seed) + 0.03 * Math.sin(5 * a + 2 * I.seed));
  const ratio = (I, x, z) => { const dx = x - I.x, dz = z - I.z; return Math.hypot(dx, dz) / rIof(I, Math.atan2(dz, dx)); };
  for (const I of isles) {
    I.walkR = 0.9 - 0.45 / I.R; I.ratio = (x, z) => ratio(I, x, z); I.obs = []; I.plots = [];
    const G = new THREE.Group(); scene.add(G); I.G = G;
    const shape = (s) => { const sh = new THREE.Shape(); for (let k = 0; k <= 72; k++) { const a = (k / 72) * PI * 2, r = rIof(I, a) * s, x = I.x + Math.cos(a) * r, z = I.z + Math.sin(a) * r; if (k) sh.lineTo(x, -z); else sh.moveTo(x, -z); } return sh; };
    const layer = (s, y0, y1, col) => { const geo = new THREE.ExtrudeGeometry(shape(s), { depth: y1 - y0, bevelEnabled: false, curveSegments: 4 }); geo.rotateX(-PI / 2); const m = new THREE.Mesh(geo, lam(col)); m.position.y = y0; m.castShadow = m.receiveShadow = true; G.add(m); };
    // 段々の岸：海の中の砂の棚 → 砂浜 → 土の段 → 草（パステル）
    layer(1.2, -1.4, -0.42, 0xd9c48e); layer(1.08, -1.4, 0.1, 0xf1dfaa); layer(1.06, 0.1, 0.15, 0xf8eac0);
    layer(1.0, 0.1, 0.26, 0xa47c55); layer(0.985, 0.26, TOP, 0x9bd77a);
    // 草のふちの凹凸（小さな草のかたまりを、すき間を空けて並べる）
    const nT = Math.round(I.R * 5);
    for (let k = 0; k < nT; k++) { if (k % 5 === 3) continue; const a = (k / nT) * PI * 2 + I.seed, r = rIof(I, a) * 0.955, h = 0.16 + ((k * 7) % 4) * 0.05, w = 0.4 + (k % 3) * 0.1;
      const m = box(G, w, h, 0.36, [0x8fcf6c, 0xa6dd84, 0x84c463][k % 3], I.x + Math.cos(a) * r, TOP + h / 2 - 0.02, I.z + Math.sin(a) * r); m.rotation.y = -a; }
    // 島の名前の札（村のほうを向く。1 行）。まんなか島は区画のうしろ、ほかは島のまん中
    const sb = I.ring === 0 ? -2.7 : 0, sx = I.x + nv.x * sb, sz = I.z + nv.z * sb;
    const S = new THREE.Group(); S.position.set(sx, TOP, sz); S.rotation.y = Math.atan2(nv.x, nv.z); G.add(S);
    for (const s of [-1, 1]) { box(S, 0.12, 1.25, 0.12, 0x7a5232, s * 1.15, 0.62, 0); box(S, 0.18, 0.06, 0.18, 0x5e3e24, s * 1.15, 1.27, 0); }
    box(S, 2.6, 0.62, 0.12, 0x8d5f36, 0, 1.0, 0); box(S, 2.66, 0.07, 0.16, 0x6a4626, 0, 1.33, 0); box(S, 2.66, 0.07, 0.16, 0x6a4626, 0, 0.67, 0);
    for (const s of [1, -1]) { const pl = plate(2.44, 0.5); pl.position.set(0, 1.0, s * 0.065); if (s < 0) pl.rotation.y = PI; S.add(pl); pl.userData.draw(I.name, '#fff6e2', '#4a3220'); }
    I.obs.push({ x: sx + tv.x * 0.7, z: sz + tv.z * 0.7, r: 0.75, k: 'sign' }, { x: sx - tv.x * 0.7, z: sz - tv.z * 0.7, r: 0.75, k: 'sign' }, { x: sx, z: sz, r: 0.7, k: 'sign' });
    // 木（外の 2 つの輪だけ。札の両はし）
    if (I.ring === RINGS.length - 1) for (const s of [-1, 1]) { const x = sx + tv.x * s * 2.3, z = sz + tv.z * s * 2.3;
      box(G, 0.32, 1.1, 0.32, 0x8a5e3a, x, TOP + 0.55, z);
      box(G, 1.4, 0.9, 1.4, 0x7fcf6a, x, TOP + 1.45, z); box(G, 1.0, 0.7, 1.0, 0x95dc7e, x + 0.08, TOP + 2.2, z - 0.05); box(G, 0.55, 0.4, 0.55, 0xaee69a, x - 0.05, TOP + 2.7, z + 0.05);
      box(G, 0.45, 0.45, 0.45, 0x6cbf5a, x + tv.x * s * 0.62, TOP + 1.3, z + tv.z * s * 0.62);
      I.obs.push({ x, z, r: 0.85, k: 'tree' }); }
    // 区画：まんなか島は横に 2 つ。ほかは島のまわりに輪にならべる（1 辺が島のまん中を向く）
    const list = [];
    if (I.ring === 0) for (const s of [-1, 1]) list.push({ x: I.x + tv.x * s * 1.9, z: I.z + tv.z * s * 1.9, u: { x: tv.x * s, z: tv.z * s } });
    else { const rp = I.R * (I.ring === 1 ? 0.56 : 0.6), a0 = Math.atan2(nv.z, nv.x) + PI / I.nPlots;
      for (let k = 0; k < I.nPlots; k++) { const a = a0 + (k / I.nPlots) * PI * 2; list.push({ x: I.x + Math.cos(a) * rp, z: I.z + Math.sin(a) * rp, u: { x: Math.cos(a), z: Math.sin(a) } }); } }
    list.forEach((q, k) => {
      const P = { id: `${I.id}${k}`, I, k, no: k + 1, ring: I.ring, coins: I.coins, x: q.x, z: q.z, u: q.u, v: { x: -q.u.z, z: q.u.x }, rot: -Math.atan2(q.u.z, q.u.x) };
      P.inside = (x, z, m = 0) => { const dx = x - P.x, dz = z - P.z; return Math.abs(dx * P.u.x + dz * P.u.z) <= PLOT / 2 + m && Math.abs(dx * P.v.x + dz * P.v.z) <= PLOT / 2 + m; };
      const g = new THREE.Group(); g.position.set(P.x, TOP, P.z); g.rotation.y = P.rot; G.add(g);
      P.baseMat = lam(0xc7a77a); const b = new THREE.Mesh(baseGeo, P.baseMat); b.castShadow = b.receiveShadow = true; g.add(b);
      P.topMat = lam(0xffffff); const tp = new THREE.Mesh(topGeo, P.topMat); tp.receiveShadow = true; g.add(tp);
      P.g = g; // 旗は立てない（持ち主は床とふちの色で分かる）
      // 床の高さ
      const hb = PLOT * 0.72;
      C.pads.push({ h: (TOP + SLAB) / K, x0: (P.x - hb) / K, x1: (P.x + hb) / K, z0: (P.z - hb) / K, z1: (P.z + hb) / K, in: (x, z) => P.inside(x * K, z * K) });
      I.plots.push(P); plots.push(P);
    });
    // 来た時に立つ所（札の前）
    I.arrive = { x: I.x + nv.x * (I.ring === 0 ? 0 : 1.7), z: I.z + nv.z * (I.ring === 0 ? 0 : 1.7) };
    const bb = { x0: (I.x - I.R * 1.2) / K, x1: (I.x + I.R * 1.2) / K, z0: (I.z - I.R * 1.2) / K, z1: (I.z + I.R * 1.2) / K };
    C.pads.push({ h: TOP / K, ...bb, in: (x, z) => ratio(I, x * K, z * K) <= 0.985 });
  }
  // 確かめ：島どうしが重ならない（砂浜まで）・区画が島からはみ出さない
  const check = () => { const bad = [];
    for (let a = 0; a < isles.length; a++) for (let b = a + 1; b < isles.length; b++) { const A = isles[a], B = isles[b], g = Math.hypot(A.x - B.x, A.z - B.z) - 1.12 * (A.R + B.R); if (g < 2) bad.push(`${A.name}-${B.name} ${g.toFixed(1)}`); }
    for (const P of plots) for (const s of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) { const x = P.x + (P.u.x * s[0] + P.v.x * s[1]) * PLOT / 2, z = P.z + (P.u.z * s[0] + P.v.z * s[1]) * PLOT / 2; if (P.I.ratio(x, z) > P.I.walkR) bad.push(`${P.id} はみ出し`); }
    for (const P of plots) for (const o of P.I.obs) if (o.P !== P && o.k !== 'pole' && P.inside(o.x, o.z, o.r)) bad.push(`${P.id} ${o.k}`);
    return bad; };
  return { isles, plots, AC, nv, check, start: (env) => startConquest(env, { isles, plots, AC, nv, TOP, SLAB, ext, check }) };
}

// ---------- 敵（模型。前 +z に顔。ブロック調で凹凸をつける） ----------
const eyePair = (g, y, z, gap = 0.15, h = 0.15) => { for (const sx of [-1, 1]) { box(g, 0.1, h, 0.06, 0x2a2430, sx * gap, y, z); box(g, 0.04, 0.05, 0.02, 0xffffff, sx * gap - 0.02, y + h * 0.27, z + 0.035); } };
const blush = (g, y, z, gap = 0.26) => { for (const sx of [-1, 1]) box(g, 0.09, 0.04, 0.02, 0xff9fb4, sx * gap, y, z); };
const sph = (g, r, c, x, y, z, sx = 1, sy = 1, sz = 1, o) => { const m = new THREE.Mesh(new THREE.SphereGeometry(r, 12, 9), lam(c, o)); m.scale.set(sx, sy, sz); m.position.set(x, y, z); m.castShadow = true; g.add(m); return m; };
const cone = (g, r, h, c, x, y, z, seg = 4) => { const m = new THREE.Mesh(new THREE.ConeGeometry(r, h, seg), lam(c)); m.position.set(x, y, z); m.castShadow = true; g.add(m); return m; };
function slimeModel(col, o = {}) {
  const g = new THREE.Group(), dk = new THREE.Color(col).multiplyScalar(0.86).getHex();
  if (o.flat) { // みずたまり：ひらたい体と、まわりの水の輪
    const body = sph(g, 0.5, col, 0, 0.2, 0, 1.15, 0.42, 1.15); g.userData.body = body;
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.62, 0.05, 6, 20), lam(light(col, 0.4), { transparent: true, opacity: 0.85 })); ring.rotation.x = PI / 2; ring.position.y = 0.04; g.add(ring);
    for (const a of [0.6, 2.4, 4.1]) sph(g, 0.06, light(col, 0.3), Math.sin(a) * 0.78, 0.05, Math.cos(a) * 0.78);
    sph(g, 0.13, 0xffffff, -0.2, 0.36, 0.1, 1, 0.5, 1, { transparent: true, opacity: 0.7 });
    eyePair(g, 0.29, 0.5, 0.17, 0.12); blush(g, 0.22, 0.52, 0.32); box(g, 0.1, 0.03, 0.03, 0x7a3a4a, 0, 0.2, 0.55);
    return g;
  }
  const body = sph(g, 0.5, col, 0, 0.39, 0, 1, 0.78, 1); g.userData.body = body;
  sph(g, 0.16, 0xffffff, -0.17, 0.66, 0.12, 1, 0.6, 1, { transparent: true, opacity: 0.7 });
  const skirt = new THREE.Mesh(new THREE.CylinderGeometry(0.47, 0.5, 0.1, 12), lam(dk)); skirt.position.y = 0.06; g.add(skirt);
  eyePair(g, 0.46, 0.435); blush(g, 0.37, 0.44, 0.28); box(g, 0.12, 0.04, 0.05, 0x7a3a4a, 0, 0.33, 0.45);
  if (o.spikes) { // とげ：体の上半分に四角すいのとげ
    const up = new THREE.Vector3(0, 1, 0);
    for (const [a, el] of [[0, 1.45], [0.9, 0.75], [2.5, 0.75], [3.9, 0.75], [5.3, 0.75], [1.7, 0.35], [4.6, 0.35]]) {
      const n = new THREE.Vector3(Math.sin(a) * Math.cos(el), Math.sin(el), Math.cos(a) * Math.cos(el)), p = new THREE.Vector3(n.x * 0.47, 0.39 + n.y * 0.37, n.z * 0.47);
      if (n.z > 0.6 && el < 1) continue; // 顔の前はあける
      const c = cone(g, 0.09, 0.24, dk, p.x, p.y, p.z); c.quaternion.setFromUnitVectors(up, n.normalize()); }
  }
  if (o.crown) { // 王冠：金の輪・とがり・赤い石
    const band = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.22, 0.1, 10), lam(0xf2c14e)); band.position.y = 0.79; band.castShadow = true; g.add(band);
    for (let k = 0; k < 5; k++) { const a = (k / 5) * PI * 2; const c = cone(g, 0.06, 0.14, 0xf6d36a, Math.sin(a) * 0.22, 0.9, Math.cos(a) * 0.22); c.rotation.y = a; }
    box(g, 0.07, 0.07, 0.04, 0xe8506e, 0, 0.79, 0.245);
  }
  return g;
}
function shroomModel() {
  const g = new THREE.Group(), stem = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.3, 0.5, 10), lam(0xfbf1dc)); stem.position.y = 0.45; stem.castShadow = true; g.add(stem); g.userData.body = stem;
  const tail = new THREE.Mesh(new THREE.SphereGeometry(0.27, 10, 8), lam(0xfdf8ee, { transparent: true, opacity: 0.85 })); tail.scale.set(1, 0.8, 1.15); tail.position.set(0, 0.16, -0.06); g.add(tail); // おばけのすそ
  eyePair(g, 0.5, 0.265, 0.1, 0.12); blush(g, 0.42, 0.27, 0.18); box(g, 0.08, 0.03, 0.03, 0x7a3a4a, 0, 0.39, 0.28);
  const cap = new THREE.Mesh(new THREE.SphereGeometry(0.48, 12, 8, 0, PI * 2, 0, PI / 2), lam(0xe8504e)); cap.scale.y = 0.75; cap.position.y = 0.68; cap.castShadow = true; g.add(cap);
  const under = new THREE.Mesh(new THREE.CylinderGeometry(0.48, 0.44, 0.05, 12), lam(0xf3dcb8)); under.position.y = 0.67; g.add(under);
  for (const [a, el] of [[0, 1.4], [0.7, 0.6], [2.2, 0.75], [3.6, 0.6], [5.0, 0.75]]) { const x = Math.sin(a) * Math.cos(el) * 0.47, y = 0.68 + Math.sin(el) * 0.36, z = Math.cos(a) * Math.cos(el) * 0.47; sph(g, 0.085, 0xffffff, x * 0.97, 0.68 + (y - 0.68) * 0.97, z * 0.97, 1, 0.75, 1); } // 白い水玉（かさに半分うまる）
  for (const sx of [-1, 1]) box(g, 0.08, 0.16, 0.08, 0xfbf1dc, sx * 0.3, 0.42, 0.05); // ちいさな手
  return g;
}
function crabModel() {
  const g = new THREE.Group(), O = 0xf0844e, D = 0xd8683a;
  g.userData.body = box(g, 0.7, 0.3, 0.5, O, 0, 0.32, 0); box(g, 0.6, 0.1, 0.42, D, 0, 0.52, -0.02); box(g, 0.3, 0.06, 0.24, 0xf6a070, 0, 0.59, -0.02);
  for (const sx of [-1, 1]) {
    box(g, 0.05, 0.18, 0.05, D, sx * 0.13, 0.62, 0.16); const e = box(g, 0.12, 0.12, 0.12, 0xffffff, sx * 0.13, 0.75, 0.16); box(e, 0.06, 0.07, 0.02, 0x2a2430, 0, -0.01, 0.065);
    const C = new THREE.Group(); C.position.set(sx * 0.4, 0.34, 0.28); g.add(C); (g.userData.claws = g.userData.claws || []).push(C);
    box(C, 0.12, 0.1, 0.22, O, 0, 0, 0); box(C, 0.2, 0.13, 0.17, D, 0, 0.05, 0.17); box(C, 0.17, 0.06, 0.13, D, 0, -0.07, 0.19);
    for (let k = 0; k < 3; k++) { const L = box(g, 0.3, 0.05, 0.06, D, sx * 0.43, 0.2, -0.17 + k * 0.13); L.rotation.z = sx * -0.45; }
  }
  blush(g, 0.36, 0.255, 0.22); box(g, 0.1, 0.03, 0.03, 0x7a3a4a, 0, 0.3, 0.255);
  return g;
}
function batModel() {
  const g = new THREE.Group(), P = 0x9b7ad8, D = 0x7a5ab8;
  g.userData.body = sph(g, 0.22, P, 0, 0, 0, 1, 0.95, 0.95); sph(g, 0.13, light(P, 0.35), 0, -0.05, 0.12, 1, 0.9, 0.5);
  for (const sx of [-1, 1]) { const c = cone(g, 0.06, 0.15, D, sx * 0.1, 0.22, 0); c.rotation.z = sx * -0.25;
    const W = new THREE.Group(); W.position.set(sx * 0.18, 0.03, -0.02); g.add(W); (g.userData.wings = g.userData.wings || []).push(W);
    box(W, 0.36, 0.03, 0.26, D, sx * 0.18, 0, 0); box(W, 0.2, 0.03, 0.16, D, sx * 0.42, -0.02, -0.04); box(W, 0.04, 0.05, 0.28, 0x5e4290, sx * 0.02, 0.01, 0); }
  for (const sx of [-1, 1]) { box(g, 0.08, 0.09, 0.03, 0xffffff, sx * 0.08, 0.04, 0.2); box(g, 0.04, 0.06, 0.02, 0x2a2430, sx * 0.08, 0.035, 0.215); box(g, 0.05, 0.06, 0.05, D, sx * 0.06, -0.22, -0.02); }
  blush(g, -0.02, 0.2, 0.14);
  return g;
}
function golemModel(boss) {
  const g = new THREE.Group(), S = boss ? 0x958f86 : 0xa9a39a, D = boss ? 0x7a746c : 0x8e887f, M = 0x8fcf6c;
  for (const sx of [-1, 1]) box(g, 0.18, 0.18, 0.22, D, sx * 0.14, 0.09, 0);
  g.userData.body = box(g, 0.56, 0.42, 0.4, S, 0, 0.39, 0); box(g, 0.3, 0.12, 0.04, D, 0.05, 0.36, 0.205);
  box(g, 0.42, 0.34, 0.36, S, 0, 0.77, 0.02); box(g, 0.44, 0.07, 0.38, M, 0, 0.96, 0.02); box(g, 0.16, 0.05, 0.14, 0xa6dd84, -0.08, 1.02, 0.05);
  if (boss) { box(g, 0.08, 0.12, 0.08, 0x6cbf5a, 0.1, 1.06, 0); box(g, 0.14, 0.06, 0.14, 0xf7a8c8, 0.1, 1.14, 0); box(g, 0.05, 0.05, 0.05, 0xf6d27a, 0.1, 1.18, 0); }
  for (const sx of [-1, 1]) { const Ar = new THREE.Group(); Ar.position.set(sx * 0.37, 0.56, 0); g.add(Ar); (g.userData.arms = g.userData.arms || []).push(Ar);
    box(Ar, 0.16, 0.36, 0.18, S, 0, -0.16, 0); box(Ar, 0.19, 0.12, 0.2, D, 0, -0.36, 0.01); box(Ar, 0.17, 0.06, 0.19, M, 0, 0.02, 0); }
  for (const sx of [-1, 1]) { box(g, 0.08, 0.09, 0.04, 0x2a2430, sx * 0.1, 0.8, 0.21); box(g, 0.03, 0.03, 0.02, 0xffffff, sx * 0.1 - 0.02, 0.83, 0.235); }
  blush(g, 0.73, 0.205, 0.15); box(g, 0.1, 0.03, 0.03, 0x5a4a40, 0, 0.7, 0.21);
  return g;
}
const SCALE = { slime: 0.82, puddle: 0.88, spike: 0.86, king: 1.45, shroom: 1, crab: 1, bat: 1, golem: 1, boss: 1.75 };
function makeEnemy(kind) {
  const g = kind === 'slime' ? slimeModel(0x8fe3b0) : kind === 'puddle' ? slimeModel(0x9cc8f5, { flat: true }) : kind === 'spike' ? slimeModel(0xc6a0f0, { spikes: true })
    : kind === 'king' ? slimeModel(0xf7a8c8, { crown: true }) : kind === 'shroom' ? shroomModel() : kind === 'crab' ? crabModel() : kind === 'bat' ? batModel() : golemModel(kind === 'boss');
  const s = SCALE[kind]; g.scale.setScalar(s); return { g, r: KINDS[kind].r, s, kind, K: KINDS[kind] };
}

// ---------- 遊び ----------
function startConquest(env, A) {
  const { scene, floorAt } = env;
  const { isles, plots, TOP, nv } = A;
  let me = '見本の村人';
  whoami().then((W) => { if (W && W.villager && W.villager.display) me = W.villager.display; paintAll(); drawMap(); }).catch(() => {});
  const load = () => { try { return JSON.parse(localStorage.getItem(KEY) || 'null') || {}; } catch (e) { return {}; } };
  let save = load(); if (!save.own) save.own = {};
  const putSave = () => { try { localStorage.setItem(KEY, JSON.stringify(save)); } catch (e) { /* なくてもよい */ } };
  const sampleOf = (P) => { const h = hashS(P.id + 'x'); if (P.ring === RINGS.length - 1 && h % 3 === 0) return null; return [NAMES[h % NAMES.length], SAMPLE_REC[P.ring] + ((h >> 4) % 3)]; };
  const ownOf = (P) => { const o = save.own[P.id] || sampleOf(P); return o ? { name: o[0], rec: o[1] } : { name: null, rec: 0 }; };
  const triedToday = () => (save.tries && save.tries.day === today() ? save.tries.n : 0);
  const left = () => Math.max(0, TRIES_PER_DAY - triedToday());
  const mine = (I) => (I ? I.plots : plots).filter((P) => ownOf(P).name === me).length;
  function paint(P) { const o = ownOf(P), c = colOf(o.name, me); P.topMat.color.setHex(o.name == null ? 0xe9dfc8 : o.name === me ? 0xf6d77a : light(c, 0.3)); P.baseMat.color.setHex(o.name == null ? 0xc7a77a : o.name === me ? 0xc9962a : new THREE.Color(c).multiplyScalar(0.72).getHex()); }
  function paintAll() { plots.forEach(paint); }
  paintAll();

  // ---------- 画面 ----------
  const stage = document.getElementById('stage');
  const css = document.createElement('style');
  const FONT = '"BIZ UDPGothic","Yu Gothic",sans-serif';
  css.textContent = `[class^="cq-"][hidden]{display:none!important}
.cq-open{position:absolute;right:8px;bottom:8px;z-index:4;white-space:nowrap;font:900 15px/1 ${FONT};padding:9px 15px;border-radius:18px;border:2px solid #fff;background:linear-gradient(#ff9fb4,#e8607e);color:#fff;box-shadow:0 2px 0 rgba(0,0,0,.25);cursor:pointer}
.cq-back{position:absolute;left:8px;bottom:8px;z-index:4;white-space:nowrap;font:900 15px/1 ${FONT};padding:9px 15px;border-radius:18px;border:2px solid #fff;background:linear-gradient(#9fd0ff,#5f9fe0);color:#fff;box-shadow:0 2px 0 rgba(0,0,0,.25);cursor:pointer}
.cq-panel{position:absolute;right:8px;bottom:50px;z-index:6;width:min(430px,calc(100% - 16px));background:rgba(255,252,245,.97);border-radius:14px;padding:9px 10px;box-shadow:0 4px 16px rgba(0,0,0,.25);font:700 13px/1.3 ${FONT};color:#3a2a1a;box-sizing:border-box}
.cq-panel *{white-space:nowrap}.cq-panel h3{margin:0 0 5px;font:900 15px/1.2 ${FONT};display:flex;align-items:center;gap:6px}.cq-panel h3 img{width:24px;height:24px}
.cq-panel .x{margin-left:auto;border:0;background:#eee4d2;border-radius:10px;font:900 13px/1 ${FONT};padding:5px 8px;cursor:pointer}
.cq-panel .left{font:800 12px/1 ${FONT};color:#7a6a5a;margin-bottom:5px;overflow:hidden;text-overflow:ellipsis}
.cq-panel canvas{display:block;width:100%;aspect-ratio:1/1;border-radius:10px;cursor:pointer;touch-action:manipulation}
.cq-panel .info{margin-top:6px;min-height:36px}.cq-panel .info div{overflow:hidden;text-overflow:ellipsis}.cq-panel .info .t{font:900 14px/1.35 ${FONT}}.cq-panel .info .s{color:#6a5a4a;font:800 12px/1.4 ${FONT}}
.cq-panel .btns{display:flex;gap:6px;margin-top:6px}.cq-panel .btns button{flex:1;border:0;border-radius:11px;padding:8px 6px;font:900 14px/1 ${FONT};color:#fff;cursor:pointer;background:#e8607e}
.cq-panel .btns .mv{background:#5f9fe0}.cq-panel .btns .all{background:#cfc6b6;color:#4a3a2a;flex:0 0 auto;padding:8px 10px}.cq-panel .btns button:disabled{background:#d8d0c2;cursor:default}
.cq-panel .ft{display:flex;gap:6px;margin-top:6px}.cq-panel .ft button{border:0;border-radius:9px;padding:5px 8px;font:800 11px/1 ${FONT};background:#e9e0cf;color:#5a4a3a;cursor:pointer}
.cq-hud{position:absolute;left:50%;top:8px;z-index:5;transform:translateX(-50%);white-space:nowrap;font:900 15px/1 ${FONT};padding:8px 14px;border-radius:16px;background:rgba(255,255,255,.93);color:#3a2a1a;box-shadow:0 2px 8px rgba(0,0,0,.18);display:flex;align-items:center;gap:6px;pointer-events:none}
.cq-hud img{width:22px;height:22px}
.cq-toast{position:absolute;left:50%;top:22%;z-index:5;transform:translateX(-50%);white-space:nowrap;font:900 20px/1 ${FONT};padding:11px 20px;border-radius:20px;background:rgba(255,255,255,.95);color:#e8607e;box-shadow:0 3px 10px rgba(0,0,0,.2);pointer-events:none}
.cq-pick{position:absolute;left:50%;bottom:12px;z-index:6;transform:translateX(-50%);background:rgba(255,252,245,.97);border-radius:16px;padding:10px 12px;box-shadow:0 4px 16px rgba(0,0,0,.25);display:flex;flex-direction:column;gap:6px;align-items:stretch}
.cq-pick *{white-space:nowrap}.cq-pick b{font:900 14px/1.2 ${FONT};color:#3a2a1a;text-align:center}
.cq-pick button{border:0;border-radius:12px;padding:9px 12px;font:900 14px/1 ${FONT};color:#fff;cursor:pointer;text-align:left}
.cq-pick .f{background:#c88a4a}.cq-pick .t{background:#e8a03a}.cq-pick .p{background:#6aa8e0}.cq-pick .q{background:#cfc6b6;color:#4a3a2a}.cq-pick button:disabled{opacity:.45}
.cq-over{position:absolute;inset:0;z-index:7;background:rgba(40,30,30,.42);display:flex;align-items:center;justify-content:center}
.cq-card{background:#fffaf0;border-radius:18px;overflow:hidden;width:min(440px,calc(100% - 24px));box-shadow:0 8px 30px rgba(0,0,0,.35);text-align:center;font:700 13px/1.45 ${FONT};color:#3a2a1a}
.cq-card img.hero{display:block;width:100%;aspect-ratio:16/9;object-fit:cover}.cq-card .in{padding:10px 14px 14px}
.cq-card h2{margin:2px 0 6px;font:900 19px/1.2 ${FONT};white-space:nowrap}.cq-card p{margin:2px 0;white-space:nowrap}
.cq-card .row{display:flex;gap:8px;justify-content:center;margin-top:10px}.cq-card button{border:0;border-radius:14px;padding:10px 18px;font:900 15px/1 ${FONT};white-space:nowrap;cursor:pointer;color:#fff;background:#e8607e}.cq-card button.no{background:#cfc6b6;color:#4a3a2a}
.cq-fade{position:absolute;inset:0;z-index:8;background:#fff;opacity:0;pointer-events:none;transition:opacity .25s}
@media (max-width:420px){.cq-panel{bottom:48px;padding:8px}.cq-panel .info .t{font-size:13px}.cq-panel .btns button{font-size:13px}.cq-hud{font-size:13px;padding:7px 10px}.cq-toast{font-size:16px}.cq-pick button{font-size:13px;padding:8px 10px}.cq-card h2{font-size:17px}.cq-card p{font-size:12px}}`;
  document.head.append(css);
  const el = (tag, cls, html) => { const e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; };
  const openBtn = el('button', 'cq-open', '占領戦の地図'); openBtn.type = 'button';
  const backBtn = el('button', 'cq-back', '村にもどる'); backBtn.type = 'button'; backBtn.hidden = true;
  const panel = el('div', 'cq-panel'); panel.hidden = true;
  const hud = el('div', 'cq-hud'); hud.hidden = true;
  const toast = el('div', 'cq-toast'); toast.hidden = true;
  const pick = el('div', 'cq-pick'); pick.hidden = true;
  const over = el('div', 'cq-over'); over.hidden = true;
  const fade = el('div', 'cq-fade');
  if (stage) stage.append(openBtn, backBtn, panel, hud, toast, pick, over, fade);
  let toastT = 0, toastUntil = 0, nowT = 0; // 知らせは遊びの時計で消す（撮影で時計を止めても合う）
  const say = (t, ms = 2200) => { toast.textContent = t; toast.hidden = false; clearTimeout(toastT); toastUntil = nowT + ms / 1000; if (!window.CQ_HOLD && !G) toastT = setTimeout(() => { toast.hidden = true; }, ms); };

  // ---------- 地図（上から見た島々。島を押すと寄る、区画を押すと選ぶ） ----------
  panel.innerHTML = `<h3><img src="img/conquest/emblem.png" alt="">占領戦の地図（テスト）<button class="x" type="button">とじる</button></h3>
<div class="left"></div><canvas></canvas><div class="info"></div><div class="btns"></div>
<div class="ft"><button type="button" data-r="day">1日1回をリセット（テスト）</button><button type="button" data-r="own">区画をサンプルにもどす</button></div>`;
  const cv = panel.querySelector('canvas'), cx = cv.getContext('2d');
  const info = panel.querySelector('.info'), btns = panel.querySelector('.btns'), leftEl = panel.querySelector('.left');
  const full = { x: A.AC.x, z: A.AC.z, h: A.ext * 1.1 };
  const sel = { I: null, P: null };
  let view = { ...full }, viewTo = null;
  const viewOf = (I) => (I ? { x: I.x, z: I.z, h: I.R * 1.32 } : { ...full });
  const ldImg = (src) => { const im = new Image(); im.onload = () => drawMap(); im.src = src; return im; };
  const MAPIMG = { sea: ldImg('img/conquest/map_sea.jpg'), isle: [0, 1, 2].map((k) => ldImg(`img/conquest/map_isle${k}.webp`)) }; // 地図の絵（Codex。文字なし。名前の札と番号はここで重ねる）
  function zoomTo(I) { viewTo = { from: { ...view }, to: viewOf(I), t0: Date.now() }; requestAnimationFrame(stepView); }
  function stepView() { if (!viewTo) return; const k = Math.min(1, (Date.now() - viewTo.t0) / 280), e = ease(k); for (const key of ['x', 'z', 'h']) view[key] = viewTo.from[key] + (viewTo.to[key] - viewTo.from[key]) * e; drawMap(); if (k < 1) requestAnimationFrame(stepView); else viewTo = null; }
  function drawMap() {
    if (panel.hidden) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1), W = Math.max(10, Math.round(cv.clientWidth * dpr));
    if (cv.width !== W) { cv.width = W; cv.height = W; }
    const sc = W / (2 * view.h), X = (x) => (x - view.x) * sc + W / 2, Y = (z) => (z - view.z) * sc + W / 2, zoomed = view.h < full.h * 0.5;
    // 海（Codex の絵。画面いっぱいにひろげる。全体の時は少し大きくして渦をゆったり見せる）
    if (MAPIMG.sea.complete && MAPIMG.sea.naturalWidth) { const k = zoomed ? 1 : 1.12; cx.drawImage(MAPIMG.sea, (W - W * k) / 2, (W - W * k) / 2, W * k, W * k); } else { cx.fillStyle = '#8fd6f2'; cx.fillRect(0, 0, W, W); }
    // 渦（島を内から外へ点線でつなぐ）
    cx.setLineDash([4 * dpr, 5 * dpr]); cx.strokeStyle = 'rgba(255,255,255,.8)'; cx.lineWidth = 2 * dpr; cx.beginPath(); isles.forEach((I, i) => { if (i) cx.lineTo(X(I.x), Y(I.z)); else cx.moveTo(X(I.x), Y(I.z)); }); cx.stroke(); cx.setLineDash([]);
    for (const I of isles) {
      // 島（Codex の絵。草のふちが 0.4 幅＝R にそろうよう 2.46R の大きさ。島ごとに回して同じに見えないように）
      const img = MAPIMG.isle[Math.min(I.ring, 2)], S = 2.46 * I.R * sc;
      if (img.complete && img.naturalWidth) { cx.save(); cx.translate(X(I.x), Y(I.z)); cx.rotate(I.seed * 2.1); cx.drawImage(img, -S / 2, -S / 2, S, S); cx.restore(); }
      else { cx.beginPath(); cx.arc(X(I.x), Y(I.z), I.R * sc, 0, PI * 2); cx.fillStyle = '#9fd97f'; cx.fill(); }
      if (sel.I === I) { cx.beginPath(); cx.arc(X(I.x), Y(I.z), I.R * 1.1 * sc, 0, PI * 2); cx.strokeStyle = '#e8607e'; cx.lineWidth = 3 * dpr; cx.setLineDash([7 * dpr, 4 * dpr]); cx.stroke(); cx.setLineDash([]); }
      for (const P of I.plots) {
        const o = ownOf(P), c = o.name == null ? 0xece3cf : o.name === me ? 0xf6d77a : light(colOf(o.name, me), 0.15);
        const hw = PLOT / 2 * 0.94, pts = [[1, 1], [1, -1], [-1, -1], [-1, 1]].map(([a, b]) => [X(P.x + (P.u.x * a + P.v.x * b) * hw), Y(P.z + (P.u.z * a + P.v.z * b) * hw)]);
        cx.beginPath(); pts.forEach(([x, y], k) => (k ? cx.lineTo(x, y) : cx.moveTo(x, y))); cx.closePath(); cx.fillStyle = hex(c); cx.globalAlpha = 0.92; cx.fill(); cx.globalAlpha = 1;
        const hit = sel.P === P; cx.lineWidth = (hit ? 3 : o.name === me ? 2 : 1) * dpr; cx.strokeStyle = hit ? '#e8607e' : o.name === me ? '#b8860b' : 'rgba(110,80,40,.75)'; cx.stroke();
        if (zoomed) { const px = X(P.x), py = Y(P.z), fs = Math.max(9, Math.min(16, PLOT * sc * 0.3)); cx.font = `900 ${fs}px ${FONT}`; cx.textAlign = 'center'; cx.textBaseline = 'middle'; cx.fillStyle = '#4a3220'; cx.fillText(String(P.no), px, py); }
      }
    }
    // 自分のいる所
    const H = hero(); if (H && isleOf(H.ch.position.x, H.ch.position.z)) { const x = X(H.ch.position.x), y = Y(H.ch.position.z); cx.beginPath(); cx.arc(x, y, 5 * dpr, 0, PI * 2); cx.fillStyle = '#ff5a7a'; cx.fill(); cx.lineWidth = 2 * dpr; cx.strokeStyle = '#fff'; cx.stroke(); }
    // 島の名前の札（1 行）。島の下 → 上 → 右 → 左の順に、ほかの札・島に重ならない所へ
    cx.font = `900 ${Math.round(12 * dpr)}px ${FONT}`; cx.textAlign = 'center'; cx.textBaseline = 'middle';
    const boxes = [], discs = isles.map((I) => ({ x: X(I.x), y: Y(I.z), r: I.R * 1.08 * sc }));
    const hitB = (b) => boxes.some((o) => b.x0 < o.x1 && b.x1 > o.x0 && b.y0 < o.y1 && b.y1 > o.y0) || discs.some((d, k) => k !== b.k && (Math.max(b.x0, Math.min(d.x, b.x1)) - d.x) ** 2 + (Math.max(b.y0, Math.min(d.y, b.y1)) - d.y) ** 2 < d.r * d.r);
    const order = [...isles].sort((a, b) => (sel.I === b) - (sel.I === a));
    for (const I of order) { const t = I.name, w = cx.measureText(t).width + 12 * dpr, h = 18 * dpr, cxI = X(I.x), cyI = Y(I.z), rI = I.R * 1.1 * sc + 2 * dpr;
      const cands = [[cxI, cyI + rI + h / 2], [cxI, cyI - rI - h / 2], [cxI + rI + w / 2, cyI], [cxI - rI - w / 2, cyI]];
      let at = null; for (const [x, y] of cands) { const b = { x0: x - w / 2, x1: x + w / 2, y0: y - h / 2, y1: y + h / 2, k: I.i }; if (!hitB(b)) { at = b; break; } }
      if (!at) { const [x, y] = cands[0]; at = { x0: x - w / 2, x1: x + w / 2, y0: y - h / 2, y1: y + h / 2 }; }
      boxes.push(at); if (at.x1 < 0 || at.x0 > W || at.y1 < 0 || at.y0 > W) continue;
      cx.fillStyle = sel.I === I ? '#e8607e' : 'rgba(255,255,255,.93)'; rr(at.x0, at.y0, w, h, h / 2); cx.fill(); cx.fillStyle = sel.I === I ? '#fff' : '#4a3220'; cx.fillText(t, (at.x0 + at.x1) / 2, (at.y0 + at.y1) / 2 + dpr); }
  }
  function rr(x, y, w, h, r) { cx.beginPath(); cx.moveTo(x + r, y); cx.arcTo(x + w, y, x + w, y + h, r); cx.arcTo(x + w, y + h, x, y + h, r); cx.arcTo(x, y + h, x, y, r); cx.arcTo(x, y, x + w, y, r); cx.closePath(); }
  function renderInfo() {
    const n = left();
    leftEl.textContent = n > 0 ? `きょうの挑戦：あと ${n} 回・内の区画ほどコインが多い` : 'きょうはもう挑戦しました（0:00 にもどります）';
    const { I, P } = sel;
    if (P) { const o = ownOf(P), my = o.name === me;
      info.innerHTML = `<div class="t">${P.I.name} ${P.no} 番・1 日 ${P.coins} 枚</div><div class="s">${o.name == null ? 'まだだれもいない区画' : `持ち主 ${my ? 'あなた' : o.name}・記録 ウェーブ ${o.rec}`}</div>`;
      btns.innerHTML = `<button type="button" class="go" ${n > 0 && !my && !G ? '' : 'disabled'}>${my ? 'あなたの区画' : '挑戦'}</button><button type="button" class="mv" ${G ? 'disabled' : ''}>移動</button><button type="button" class="all">全体</button>`;
    } else if (I) {
      info.innerHTML = `<div class="t">${I.name}・区画 ${I.plots.length}・1 区画 1 日 ${I.coins} 枚</div><div class="s">あなたの区画 ${mine(I)}・区画を押すと持ち主と記録</div>`;
      btns.innerHTML = `<button type="button" class="mv" ${G ? 'disabled' : ''}>移動</button><button type="button" class="all">全体</button>`;
    } else {
      info.innerHTML = `<div class="t">島 ${isles.length}・区画 ${plots.length}・あなたの区画 ${mine()}</div><div class="s">島を押すと寄ります</div>`;
      btns.innerHTML = '';
    }
    const b = (c) => btns.querySelector(c);
    if (b('.go')) b('.go').onclick = () => intro(sel.P);
    if (b('.mv')) b('.mv').onclick = () => { panel.hidden = true; goVisit(sel.I || sel.P.I, sel.P); };
    if (b('.all')) b('.all').onclick = () => { sel.I = null; sel.P = null; zoomTo(null); renderInfo(); };
  }
  function openMap(I, P) { panel.hidden = false; sel.I = I || null; sel.P = P || null; view = viewOf(sel.I); renderInfo(); drawMap(); }
  cv.addEventListener('click', (e) => {
    const r = cv.getBoundingClientRect(), W = r.width, sc = W / (2 * view.h), x = view.x + (e.clientX - r.left - W / 2) / sc, z = view.z + (e.clientY - r.top - W / 2) / sc;
    const zoomed = view.h < full.h * 0.5;
    if (zoomed) { const P = plots.find((q) => q.inside(x, z, 0.15)); if (P) { sel.P = P; sel.I = P.I; renderInfo(); drawMap(); return; } }
    let best = null, bd = Infinity; for (const I of isles) { const d = I.ratio(x, z); if (d < bd) { bd = d; best = I; } }
    if (best && bd < (zoomed ? 1.1 : 1.35)) { if (sel.I !== best || sel.P) { sel.I = best; sel.P = null; zoomTo(best); renderInfo(); } return; }
    sel.I = null; sel.P = null; zoomTo(null); renderInfo();
  });
  panel.querySelector('.x').onclick = () => { panel.hidden = true; };
  panel.querySelectorAll('[data-r]').forEach((b) => { b.onclick = () => { if (b.dataset.r === 'day') save.tries = null; else save.own = {}; putSave(); paintAll(); renderInfo(); drawMap(); }; });
  addEventListener('resize', () => drawMap());
  openBtn.onclick = () => { if (G) return; if (panel.hidden) { const H = hero(), I = H && isleOf(H.ch.position.x, H.ch.position.z); openMap(I); } else panel.hidden = true; };
  backBtn.onclick = () => { if (!G && visit) leave(); };

  function intro(P) {
    const o = ownOf(P);
    panel.hidden = true;
    over.innerHTML = `<div class="cq-card"><img class="hero" src="img/conquest/start.jpg?v=3" alt=""><div class="in"><h2>${P.I.name} ${P.no} 番に挑戦</h2><p>${o.name == null ? 'まだだれもいない区画です' : `持ち主：${o.name}・記録 ウェーブ ${o.rec}`}</p><p>ウェーブ ${o.rec + 1} までクリアすると占領・1 日 ${P.coins} 枚</p><p>敵が旗まで来たら終わり。近くの敵はハンマーで自動でたたきます</p><div class="row"><button type="button" class="go">はじめる</button><button type="button" class="no">やめる</button></div></div></div>`;
    over.hidden = false;
    over.querySelector('.no').onclick = () => { over.hidden = true; };
    over.querySelector('.go').onclick = () => { over.hidden = true; begin(P); };
  }

  // ---------- 移動（村 ⇔ 島） ----------
  const hero = () => { const P = window.PLAY; return P && P.H && P.H.ch && P.H.ch.parent === scene ? P.H : null; };
  const isleOf = (x, z) => isles.find((I) => Math.abs(x - I.x) < I.R * 1.3 && Math.abs(z - I.z) < I.R * 1.3 && I.ratio(x, z) < 1.05) || null;
  function moveHero(x, z, yaw, cam, look) {
    const H = hero(), P = window.PLAY; if (!H) return;
    const dx = x - H.ch.position.x, dz = z - H.ch.position.z;
    H.path = []; H.turnTo = null; H.mode = 'idle'; H.ch.position.set(x, floorAt(x, z), z); H.yaw = yaw; H.ch.rotation.y = yaw;
    if (P && P.controls) { if (cam) { const nk = innerWidth < innerHeight ? 1.7 : 1; cam = { x: cam.x * nk, y: cam.y * nk, z: cam.z * nk }; // 縦長の画面は横がせまいので引く
       const L = look || { x, z }; P.controls.target.set(L.x, 1, L.z); P.camera.position.set(L.x + cam.x, 1 + cam.y, L.z + cam.z); } else { P.controls.target.x += dx; P.controls.target.z += dz; P.camera.position.x += dx; P.camera.position.z += dz; } P.controls.update(); }
  }
  const warp = (fn) => { fade.style.opacity = '1'; setTimeout(() => { fn(); fade.style.opacity = '0'; }, 260); };
  let visit = null; // { I, back }：島に来ている（戦っていない）
  const villagePos = () => { const H = hero(); return H ? { x: H.ch.position.x, z: H.ch.position.z, yaw: H.yaw } : null; };
  function goVisit(I, P) {
    const H = hero(); if (!H || G) return;
    const back = visit ? visit.back : villagePos();
    warp(() => {
      let at = I.arrive, yaw = Math.atan2(-nv.x, -nv.z);
      if (P) { const c = freeSpot(I, [[-1.85, 0], [-1.85, 0.9], [-1.85, -0.9], [0, 1.85], [0, -1.85]].map(([a, b]) => ({ x: P.x + P.u.x * a + P.v.x * b, z: P.z + P.u.z * a + P.v.z * b })), 0.4); at = c || at; yaw = Math.atan2(P.x - at.x, P.z - at.z); }
      moveHero(at.x, at.z, yaw, { x: nv.x * 8.5 + tvx() * 2, y: 6.5, z: nv.z * 8.5 + tvz() * 2 }, P ? { x: (P.x + at.x) / 2, z: (P.z + at.z) / 2 } : null);
      visit = { I, back }; backBtn.hidden = false; say(`${I.name}に来ました`, 1600);
    });
  }
  const tvx = () => nv.z, tvz = () => -nv.x;
  // 島の上で、ほかの物に重ならない所（最初に見つかった所）
  function freeSpot(I, cands, r) { return cands.find((p) => I.ratio(p.x, p.z) < I.walkR - 0.04 && I.obs.every((o) => Math.hypot(p.x - o.x, p.z - o.z) > o.r + r)) || null; }

  // ---------- 島の上の歩き（村の升の外） ----------
  const _plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -TOP), _p = new THREE.Vector3();
  function heroObs(I) { return [...I.obs.map((o) => ({ x: o.x, z: o.z, r: o.r + 0.28 })), ...(G ? [{ x: G.T.x, z: G.T.z, r: 0.62 }, ...G.traps.map((tr) => ({ x: tr.x, z: tr.z, r: 0.75 })), ...G.posts.map((p) => ({ x: p.x, z: p.z, r: 0.42 }))] : [])]; }
  function clampIn(I, p, r = 0.3) { const R = I.walkR - r / I.R; if (I.ratio(p.x, p.z) > R) { const k = R / I.ratio(p.x, p.z); p.x = I.x + (p.x - I.x) * k; p.z = I.z + (p.z - I.z) * k; } }
  function tap(ray) {
    const H = hero(); if (!H) return null;
    const I = isleOf(H.ch.position.x, H.ch.position.z); if (!I) return null;
    if (!G && !visit) return null;
    if (G && G.phase === 'end') return ' ';
    if (!ray.intersectPlane(_plane, _p)) return ' ';
    const p = { x: _p.x, z: _p.z };
    if (I.ratio(p.x, p.z) > 1.3) return '島の外へは「村にもどる」か地図の「移動」で';
    clampIn(I, p);
    for (const o of heroObs(I)) { const d = Math.hypot(p.x - o.x, p.z - o.z); if (d < o.r) { const k = d > 1e-4 ? o.r / d : 1; p.x = o.x + (p.x - o.x) * k + (d > 1e-4 ? 0 : o.r); p.z = o.z + (p.z - o.z) * k; } }
    clampIn(I, p);
    H.turnTo = null; walkTo(H, [p], () => {});
    return ' ';
  }

  // ---------- 戦い ----------
  let G = null; // いまの挑戦
  const FX = new THREE.Group(); scene.add(FX);
  const puffM = lam(0xffffff, { transparent: true, opacity: 0.9 });
  const puffs = [];
  const puff = (x, y, z, col, n = 7, sp = 2.4) => { for (let k = 0; k < n; k++) { const m = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.12, 0.12), col ? lam(col, { transparent: true }) : puffM.clone()); m.position.set(x, y, z); FX.add(m); const a = (k / n) * PI * 2; puffs.push({ m, vx: Math.cos(a) * sp, vz: Math.sin(a) * sp, vy: 2 + Math.random(), t: 0 }); } };
  const arrows = new THREE.Group(); scene.add(arrows);
  const edgeR = (I, a) => { const dx = Math.sin(a), dz = Math.cos(a); let r = I.R * 0.5; while (r < I.R * 1.3 && I.ratio(I.x + dx * r, I.z + dz * r) < 1) r += 0.1; return r; };
  // 敵が出る所：島のふちの、区画のない所（ほかの物にも重ならない）
  function spawnAt(I, a, s = 0.5) { for (const k of [0.84, 0.8, 0.88, 0.76]) { const r = edgeR(I, a) * k, x = I.x + Math.sin(a) * r, z = I.z + Math.cos(a) * r; if (I.obs.every((o) => Math.hypot(x - o.x, z - o.z) > o.r + s) && I.ratio(x, z) < I.walkR) return { x, z }; } const r = edgeR(I, a) * 0.84; return { x: I.x + Math.sin(a) * r, z: I.z + Math.cos(a) * r }; }
  function showArrows(I, dirs) {
    arrows.clear();
    for (const a of dirs) { const p = spawnAt(I, a, 0.7);
      const Ar = new THREE.Group(); Ar.position.set(p.x, floorAt(p.x, p.z) + 0.03, p.z); Ar.rotation.y = a + PI; arrows.add(Ar);
      for (const k of [0, 1]) { const m1 = box(Ar, 0.16, 0.06, 0.7, 0xff8a5c, -0.22, 0, k * 0.55); m1.rotation.y = -0.7; const m2 = box(Ar, 0.16, 0.06, 0.7, 0xff8a5c, 0.22, 0, k * 0.55); m2.rotation.y = 0.7; } }
  }
  // 来る向き：区画の左右のふちから（まん中の札・木のうしろに隠れず、ほかの区画のあいだを通って来る）。3 つの時は反対がわからも
  const dirsFor = (n) => { const T = G.T, I = T.I, aT = Math.atan2(T.x - I.x, T.z - I.z), sd = Math.random() < 0.5 ? 1 : -1, sp = { 1: [sd * 1.9], 2: [-1.9, 1.9], 3: [-1.9, 1.9, PI] }[n] || [1.9]; return sp.map((o) => aT + o + (Math.random() - 0.5) * 0.4); };
  const dirWords = (dirs) => dirs.map((a) => compass(Math.sin(a), Math.cos(a))).join('・');
  const hammer = makeHammer();
  function holdHammer(on) { const H = hero(); if (!H) return; const P = H.ch.userData.parts; if (!P) return;
    if (on) { hammer.rotation.set(PI / 2, 0, 0); P.hand.add(hammer); if (P.tool) P.tool.visible = false; } else { if (hammer.parent) hammer.parent.remove(hammer); if (P.tool) P.tool.visible = true; } }

  function begin(P) {
    if (left() <= 0) { say('きょうはもう挑戦しました'); return; }
    const H = hero(); if (!H) return;
    save.tries = { day: today(), n: triedToday() + 1 }; putSave();
    const back = visit ? visit.back : villagePos(); visit = null; backBtn.hidden = true;
    const o = ownOf(P), I = P.I;
    G = { T: P, I, rec: o.rec, owner: o.name, wave: 0, cleared: 0, phase: 'intro', slimes: [], queue: [], fences: [], posts: [], traps: [], lv: 0, cool: 0, swing: -1, back, passed: false };
    G.dirs = dirsFor(WAVE.dirs(1));
    openBtn.hidden = true;
    G.flag = makeFlag(P, colOf(o.name, me));
    const ring = new THREE.Mesh(new THREE.RingGeometry(1.0, 1.12, 40), new THREE.MeshBasicMaterial({ color: 0xf08a8a, transparent: true, opacity: 0.8, depthWrite: false })); ring.rotation.x = -PI / 2; ring.position.set(P.x, TOP + A.SLAB + 0.006, P.z); scene.add(ring); G.ring = ring;
    warp(() => {
      const at = freeSpot(I, [[-0.95, 0], [0, 0.95], [0, -0.95], [0.95, 0]].map(([a, b]) => ({ x: P.x + P.u.x * a + P.v.x * b, z: P.z + P.u.z * a + P.v.z * b })), 0.3) || { x: P.x - P.u.x * 0.95, z: P.z - P.u.z * 0.95 };
      const ux = P.u.x, uz = P.u.z; // 区画の外がわからカメラで見る（島のまん中と、敵の来るほうが入る）
      moveHero(at.x, at.z, Math.atan2(-ux, -uz), { x: ux * 6.2 + P.v.x * 1.0, y: 4.6, z: uz * 6.2 + P.v.z * 1.0 }, { x: P.x - ux * 1.2, z: P.z - uz * 1.2 });
      holdHammer(true); showArrows(I, G.dirs);
      hudPaint(); hud.hidden = false; say(`ウェーブ 1・${dirWords(G.dirs)}から来ます`); G.phase = 'ready'; G.readyAt = null; });
  }
  // 守る旗（戦いの間だけ、守る区画のまん中に 1 本）：石の台・竿・金の玉・旗
  const flagTex = new THREE.TextureLoader().load('img/conquest/flag.jpg'); flagTex.colorSpace = THREE.SRGBColorSpace;
  function makeFlag(P, col) {
    const g = new THREE.Group(); g.position.set(P.x, TOP + A.SLAB, P.z); g.rotation.y = P.rot; scene.add(g);
    const st = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.34, 0.16, 8), lam(0xd9d3c6)); st.position.y = 0.08; st.castShadow = st.receiveShadow = true; g.add(st);
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.055, 1.9, 8), lam(0xf4efe6)); pole.position.y = 1.11; pole.castShadow = true; g.add(pole);
    const ball = new THREE.Mesh(new THREE.SphereGeometry(0.1, 10, 7), lam(0xf2c14e)); ball.position.y = 2.11; g.add(ball);
    const fg = new THREE.PlaneGeometry(0.95, 0.58, 6, 2); fg.translate(0.475 + 0.045, 0, 0);
    const flag = new THREE.Mesh(fg, new THREE.MeshLambertMaterial({ map: flagTex, side: THREE.DoubleSide, color: col })); flag.position.y = 1.76; flag.rotation.y = -PI / 2; flag.castShadow = true; g.add(flag);
    g.userData.flag = flag; g.userData.base = fg.attributes.position.array.slice(); return g;
  }
  function hudPaint() { if (!G) return; const rest = G.queue.length + G.slimes.filter((s) => !s.dead).length;
    hud.innerHTML = `<img src="img/conquest/slime.png" alt="">${G.I.name} ${G.T.no} 番・ウェーブ ${Math.max(1, G.wave)}・のこり ${rest}・目標 ${G.rec + 1}`; }
  function startWave() {
    G.wave++; G.phase = 'wave'; arrows.clear();
    const n = G.wave, q = [], c = WAVE.count(n);
    const pool = WAVE.unlock.slice(0, Math.min(n, WAVE.unlock.length)).slice(-4); // 新しい 4 種がまざる
    for (let k = 0; k < c; k++) q.push({ kind: pool[(k * 3 + n) % pool.length], dir: G.dirs[k % G.dirs.length] });
    if (WAVE.king(n)) q.splice(Math.floor(q.length / 2), 0, { kind: 'king', dir: G.dirs[0] });
    if (WAVE.boss(n)) q.push({ kind: 'boss', dir: G.dirs[G.dirs.length - 1] });
    G.queue = G.queueOverride ? G.queueOverride.map((k, i) => ({ kind: k, dir: G.dirs[i % G.dirs.length] })) : q; G.nextAt = 0; hudPaint();
    G.seen = G.seen || new Set(); const nw = [...new Set(G.queue.map((x) => x.kind))].filter((k) => !G.seen.has(k)); nw.forEach((k) => G.seen.add(k));
    return nw.length && G.wave > 1 ? `${KINDS[nw[nw.length - 1]].name}が来る！` : '';
  }
  function spawn(item, t) {
    const p = spawnAt(G.I, item.dir + (Math.random() - 0.5) * 0.5, KINDS[item.kind].r); addEnemy(item.kind, p.x, p.z, t);
  }
  function addEnemy(kind, x, z, t) {
    const n = G.wave, S = makeEnemy(kind), K = S.K;
    const s = { ...S, x, z, yaw: Math.atan2(G.T.x - x, G.T.z - z), vx: 0, vz: 0, vy: 0, y: 0, fly: false, air: K.fly || 0, hp: K.hp + WAVE.hp(n), sp: WAVE.speed(n) * K.sp, born: t, side: Math.random() < 0.5 ? 1 : -1, hitAt: -9, ph: Math.random() * 6 };
    s.g.position.set(s.x, floorAt(s.x, s.z) + s.air, s.z); s.g.rotation.y = s.yaw; s.g.scale.setScalar(0.01); scene.add(s.g); G.slimes.push(s); return s;
  }
  // 柵（区画のまわりの弧。物の上には杭を立てない）・罠（ばね。床の段にまたがらない所）
  const spotFree = (I, x, z, r) => I.ratio(x, z) < I.walkR - 0.02 && Math.hypot(x - G.T.x, z - G.T.z) > 0.6 + r && I.obs.every((o) => Math.hypot(x - o.x, z - o.z) > o.r + r) && G.traps.every((tr) => Math.hypot(x - tr.x, z - tr.z) > 0.9) && G.posts.every((p) => Math.hypot(x - p.x, z - p.z) > 0.3);
  function placeFence(a) {
    const T = G.T, I = G.I, R = 2.2, span = 1.5, n = 6, posts = [];
    for (let k = 0; k <= n; k++) { const b = a - span / 2 + (k / n) * span, x = T.x + Math.sin(b) * R, z = T.z + Math.cos(b) * R; posts.push(spotFree(I, x, z, 0.2) ? { x, z } : null); }
    const F = new THREE.Group(); scene.add(F);
    for (const p of posts) if (p) { const y0 = floorAt(p.x, p.z); box(F, 0.14, 0.82, 0.14, 0x9a6a3e, p.x, y0 + 0.37, p.z); box(F, 0.2, 0.06, 0.2, 0x6e4a2c, p.x, y0 + 0.8, p.z); G.posts.push(p); }
    for (let k = 0; k < n; k++) { const P0 = posts[k], P1 = posts[k + 1]; if (!P0 || !P1) continue;
      const len = Math.hypot(P1.x - P0.x, P1.z - P0.z), mx = (P0.x + P1.x) / 2, mz = (P0.z + P1.z) / 2, yaw = Math.atan2(P1.x - P0.x, P1.z - P0.z), y0 = Math.max(floorAt(P0.x, P0.z), floorAt(P1.x, P1.z));
      const seg = new THREE.Group(); seg.position.set(mx, y0, mz); seg.rotation.y = yaw; F.add(seg);
      box(seg, 0.08, 0.1, len, 0xb07a46, 0, 0.62, 0); box(seg, 0.08, 0.1, len, 0xa57444, 0, 0.32, 0);
      G.fences.push({ ax: P0.x, az: P0.z, bx: P1.x, bz: P1.z, hp: 5, seg }); }
    G.fenceG = G.fenceG || []; G.fenceG.push(F);
  }
  function placeTrap(a) {
    const T = G.T, I = G.I; let at = null;
    for (const r of [3.0, 2.6, 3.4, 2.2, 3.8]) { for (const o of [0, 0.3, -0.3, 0.6, -0.6]) { const x = T.x + Math.sin(a + o) * r, z = T.z + Math.cos(a + o) * r; if (!spotFree(I, x, z, 0.7)) continue;
      const ys = [[1, 1], [1, -1], [-1, 1], [-1, -1], [0, 0]].map(([p, q]) => floorAt(x + p * 0.5, z + q * 0.5)); if (Math.max(...ys) - Math.min(...ys) > 0.01) continue; at = { x, z, y: ys[0] }; break; } if (at) break; }
    if (!at) return false;
    const Tg = new THREE.Group(); Tg.position.set(at.x, at.y, at.z); scene.add(Tg);
    box(Tg, 0.9, 0.12, 0.9, 0xf6b26b, 0, 0.06, 0); box(Tg, 0.96, 0.04, 0.96, 0xe08a3a, 0, 0.13, 0);
    const coil = new THREE.Mesh(new THREE.TorusGeometry(0.2, 0.04, 6, 14), lam(0xa8b0b8)); coil.rotation.x = PI / 2; coil.position.y = 0.2; Tg.add(coil);
    const coil2 = coil.clone(); coil2.position.y = 0.27; Tg.add(coil2);
    const top = box(Tg, 0.72, 0.07, 0.72, 0xff7a8a, 0, 0.34, 0); box(top, 0.2, 0.02, 0.2, 0xffffff, 0, 0.045, 0);
    G.traps.push({ x: at.x, z: at.z, uses: 4, g: Tg, top, fireAt: -9 });
    return true;
  }
  const segDist = (f, x, z) => { const dx = f.bx - f.ax, dz = f.bz - f.az, L = dx * dx + dz * dz, k = Math.max(0, Math.min(1, ((x - f.ax) * dx + (z - f.az) * dz) / L)); return Math.hypot(x - (f.ax + dx * k), z - (f.az + dz * k)); };
  const blockedS = (s, x, z, edgeOk) => { const I = G.I; if (!edgeOk && I.ratio(x, z) > I.walkR + 0.04) return true;
    if (s.air) return false; // 飛ぶ敵は柵・杭・木の上を越える
    for (const f of G.fences) if (f.hp > 0 && segDist(f, x, z) < s.r + 0.1) return f;
    for (const p of G.posts) if (Math.hypot(x - p.x, z - p.z) < s.r + 0.12) return true; // 横木がこわれても杭は残る
    for (const o of I.obs) if (Math.hypot(x - o.x, z - o.z) < o.r + s.r) return true;
    return false; };
  const fenceDir = () => { const p = spawnAt(G.I, G.dirs[0]); return Math.atan2(p.x - G.T.x, p.z - G.T.z); };

  function openPick() {
    G.phase = 'pick'; G.dirs = dirsFor(WAVE.dirs(G.wave + 1)); showArrows(G.I, G.dirs);
    const w = dirWords(G.dirs), first = compass(Math.sin(G.dirs[0]), Math.cos(G.dirs[0]));
    pick.innerHTML = `<b>ウェーブ ${G.wave} クリア！ 次は ${w} から</b>
<button class="f" type="button" data-k="f">柵を置く（${first}）</button>
<button class="t" type="button" data-k="t">罠を置く（${first}）</button>
<button class="p" type="button" data-k="p" ${G.lv >= POWER_MAX ? 'disabled' : ''}>強くなる（速さ・押す力 ${G.lv}→${Math.min(POWER_MAX, G.lv + 1)}）</button>
<button class="q" type="button" data-k="q">ここでやめる（記録 ウェーブ ${G.cleared}）</button>`;
    pick.hidden = false;
    pick.querySelectorAll('button').forEach((b) => { b.onclick = () => choose(b.dataset.k); });
  }
  function choose(k) {
    if (!G || G.phase !== 'pick') return;
    pick.hidden = true;
    if (k === 'q') { finish('quit'); return; }
    if (k === 'f') { placeFence(fenceDir()); say('柵を置きました'); }
    else if (k === 't') { say(placeTrap(fenceDir()) ? '罠を置きました' : '罠を置く所がありません'); }
    else { G.lv = Math.min(POWER_MAX, G.lv + 1); const H = hero(); if (H) H.speedMul = 1 + 0.12 * G.lv; say(`強くなった！（${G.lv}）`); }
    G.phase = 'ready'; G.readyAt = null;
  }
  function finish(why) {
    const P = G.T, I = G.I, rec = G.cleared, win = rec > G.rec;
    G.phase = 'end'; hud.hidden = true; pick.hidden = true; toast.hidden = true; clearTimeout(toastT);
    if (win) { save.own[P.id] = [me, rec]; putSave(); paint(P); }
    const img = win ? 'win.jpg?v=3' : 'start.jpg?v=3';
    const title = win ? `${I.name} ${P.no} 番を占領しました！` : why === 'quit' ? 'ここでやめました' : `ウェーブ ${G.wave} で旗まで来られた…`;
    const sub = win ? `記録 ウェーブ ${rec}・持ち主は 1 日 ${P.coins} 枚` : G.owner == null ? `ウェーブ 1 をクリアすると占領できます` : `${G.owner}さんの記録 ${G.rec} まで、あと ${G.rec + 1 - rec}`;
    over.innerHTML = `<div class="cq-card"><img class="hero" src="img/conquest/${img}" alt=""><div class="in"><h2>${title}</h2><p>${sub}</p><p>挑戦はあしたの 0:00 から、また 1 回できます</p><div class="row"><button type="button" class="stay no">島にのこる</button><button type="button" class="go">村にもどる</button></div></div></div>`;
    over.hidden = false;
    if (win) { G.flag.userData.flag.material.color.setHex(MY_COL); puff(P.x, TOP + 1.2, P.z, MY_COL, 14, 3); }
    over.querySelector('.go').onclick = () => { over.hidden = true; leave(); };
    over.querySelector('.stay').onclick = () => { over.hidden = true; endBattle(); visit = { I, back: G0back }; backBtn.hidden = false; openBtn.hidden = false; };
    const G0back = G.back;
  }
  function endBattle() { const g = G; if (!g) return; for (const s of g.slimes) scene.remove(s.g); for (const f of g.fenceG || []) scene.remove(f); for (const t of g.traps) scene.remove(t.g); arrows.clear(); scene.remove(g.ring); if (g.flag) scene.remove(g.flag);
    holdHammer(false); const H = hero(); if (H) H.speedMul = 1; G = null; }
  function leave() {
    const back = G ? G.back : visit ? visit.back : null; if (!back) return;
    toast.hidden = true; panel.hidden = true;
    warp(() => { endBattle(); moveHero(back.x, back.z, back.yaw); visit = null; backBtn.hidden = true; openBtn.hidden = false; });
  }

  // ---------- 毎コマ ----------
  let last = null, lastFrame = 0;
  const _h = new THREE.Vector3();
  env.anims.push((t) => {
    const dt = last == null ? 0.016 : Math.min(0.05, Math.max(0, t - last)); last = t; lastFrame = performance.now(); nowT = t;
    if (!toast.hidden && toastUntil && t > toastUntil && !window.CQ_HOLD) { toast.hidden = true; toastUntil = 0; }
    for (let i = puffs.length - 1; i >= 0; i--) { const q = puffs[i]; q.t += dt; q.vy -= 7 * dt; q.m.position.x += q.vx * dt; q.m.position.z += q.vz * dt; q.m.position.y += q.vy * dt; q.m.rotation.y += dt * 5; q.m.material.opacity = Math.max(0, 1 - q.t / 0.7); if (q.t > 0.7) { FX.remove(q.m); puffs.splice(i, 1); } }
    const H = hero(); if (!H) return;
    const hp = H.ch.position, here = isleOf(hp.x, hp.z);
    // 守る旗がなびく
    if (G && G.flag) { const f = G.flag.userData.flag, p = f.geometry.attributes.position, b = G.flag.userData.base; for (let k = 0; k < p.count; k++) { const x = b[k * 3]; p.array[k * 3 + 2] = Math.sin(t * 3.2 + x * 3.5) * 0.07 * Math.min(1, (x - 0.045) / 0.6); } p.needsUpdate = true; }
    // 島の上：物にめり込まない・島から出ない
    if (here && (G || visit)) { for (const o of heroObs(here)) { const d = Math.hypot(hp.x - o.x, hp.z - o.z); if (d < o.r && d > 1e-4) { hp.x = o.x + (hp.x - o.x) / d * o.r; hp.z = o.z + (hp.z - o.z) / d * o.r; } } clampIn(here, hp, 0.25);
      if (G) for (const f of G.fences) if (f.hp > 0) { const d = segDist(f, hp.x, hp.z); if (d < 0.5) { const dx = f.bx - f.ax, dz = f.bz - f.az, L = Math.hypot(dx, dz), nx = -dz / L, nz = dx / L, s = ((hp.x - f.ax) * nx + (hp.z - f.az) * nz) >= 0 ? 1 : -1; hp.x += nx * s * (0.5 - d); hp.z += nz * s * (0.5 - d); } } }
    if (!panel.hidden && here && performance.now() % 500 < 20) drawMap();
    if (!G) return;
    const I = G.I, T = G.T;
    if (G.phase === 'ready') { if (G.readyAt == null) G.readyAt = t; if (t - G.readyAt > 2.2) { const nw = startWave(); say(`ウェーブ ${G.wave}！${nw ? ' ' + nw : ''}`, 1600); } }
    if (G.phase === 'wave' && G.queue.length && t >= G.nextAt) { spawn(G.queue.shift(), t); G.nextAt = t + WAVE.gap(G.wave); hudPaint(); }
    // たたく（近くの敵を自動で。ピコピコハンマーを上から振り下ろす）
    G.cool -= dt;
    const reach = HERO.reach + 0.15 * G.lv, push = HERO.push * (1 + 0.3 * G.lv);
    if (G.phase === 'wave' && G.cool <= 0) {
      let best = null, bd = reach; for (const s of G.slimes) { if (s.dead || s.fly) continue; const d = Math.hypot(s.x - hp.x, s.z - hp.z) - s.r * 0.5; if (d < bd) { bd = d; best = s; } }
      if (best) { G.cool = Math.max(0.3, HERO.cool - 0.04 * G.lv); G.swing = t; G.hitAt = t + 0.12; G.hitS = best; const a = Math.atan2(best.x - hp.x, best.z - hp.z); if (!H.path.length) H.turnTo = a; G.hitA = a; }
    }
    // ハンマーが当たった時（振り下ろしの終わり）に押す
    if (G.hitS && t >= G.hitAt) { const best = G.hitS, a = Math.atan2(best.x - hp.x, best.z - hp.z); G.hitS = null;
      if (!best.dead && !best.fly) { best.hp--; best.hitAt = t; const k = push * best.K.kb; best.vx += Math.sin(a) * k; best.vz += Math.cos(a) * k;
        puff(best.x, floorAt(best.x, best.z) + best.air + 0.75 * best.s, best.z, 0xfff0a0, 6, 1.6);
        if (best.hp <= 0) best.dying = t + 0.18; } }
    // 腕：上へ振り上げて → 縦に振り下ろす（ハンマーの頭が上から当たる）
    if (G.swing >= 0) { const k = (t - G.swing) / 0.3, Pp = H.ch.userData.parts; if (k >= 1) { G.swing = -1; Pp.rarm.rotation.set(0, 0, 0); } else { Pp.rarm.rotation.set(k < 0.4 ? -2.7 * ease(k / 0.4) : -2.7 + 2.35 * ease(Math.min(1, (k - 0.4) / 0.35)), 0, 0.12); H.ch.updateMatrixWorld(true); } }
    // 敵
    let lose = false;
    const crowd = G.slimes.filter((o) => !o.dead && !o.fly && !o.air);
    const bump = (s, x, z) => crowd.some((o) => o !== s && Math.hypot(x - o.x, z - o.z) < s.r + o.r && Math.hypot(x - o.x, z - o.z) < Math.hypot(s.x - o.x, s.z - o.z));
    for (const s of G.slimes) {
      if (s.dead) continue;
      const age = t - s.born; if (age < 0.35) s.g.scale.setScalar(s.s * ease(age / 0.35));
      if (s.dying != null && t >= s.dying) { s.dead = true; puff(s.x, floorAt(s.x, s.z) + s.air + 0.3 * s.s, s.z, s.g.userData.body.material.color.getHex(), 9, 2.6); scene.remove(s.g);
        if (s.K.split) for (let k = 0; k < s.K.split; k++) { const a = s.yaw + PI / 2 + k * PI, x = s.x + Math.sin(a) * 0.55, z = s.z + Math.cos(a) * 0.55; if (I.ratio(x, z) < I.walkR) { const c = addEnemy('slime', x, z, t); c.yaw = s.yaw; } } // 王冠スライムは小さなスライムに分かれる
        continue; }
      if (s.fly) { // 罠ではね飛ぶ／海に落ちる
        s.vy -= 16 * dt; s.x += s.vx * dt; s.z += s.vz * dt; s.y += s.vy * dt;
        const inside = I.ratio(s.x, s.z) < 0.97, ground = inside ? floorAt(s.x, s.z) : -0.25;
        if (s.y <= ground - (inside ? 0 : 0.6)) { if (inside && !blockedS(s, s.x, s.z, true)) { s.fly = false; s.y = 0; s.vx *= 0.3; s.vz *= 0.3; } else if (!inside) { s.dead = true; puff(s.x, -0.2, s.z, 0xbfe6ff, 8, 2); scene.remove(s.g); continue; } else s.y = ground; }
        s.g.position.set(s.x, Math.max(s.y, -3), s.z); s.g.rotation.x += dt * 8; continue;
      }
      s.g.rotation.x = 0;
      const sp2 = Math.hypot(s.vx, s.vz);
      if (sp2 > 0.08) { // 押し返されている
        const nx = s.x + s.vx * dt, nz = s.z + s.vz * dt;
        if (I.ratio(nx, nz) > 0.96) { if (s.air) { s.dead = true; puff(s.x, floorAt(s.x, s.z) + s.air, s.z, 0x9b7ad8, 8, 2); scene.remove(s.g); continue; } s.fly = true; s.y = floorAt(s.x, s.z); s.vy = 2.5; s.x = nx; s.z = nz; continue; } // ふちから海へ落ちる（飛ぶ敵は遠くへ飛んでいく）
        const b = blockedS(s, nx, nz, true); if (!b) { s.x = nx; s.z = nz; } else { s.vx = 0; s.vz = 0; }
        const dk = Math.exp(-5 * dt); s.vx *= dk; s.vz *= dk;
      } else {
        s.vx = 0; s.vz = 0;
        const want = Math.atan2(T.x - s.x, T.z - s.z), step = s.sp * dt; let moved = false, chew = null;
        for (const o of [0, 0.5, -0.5, 1.0, -1.0, 1.5, -1.5]) { const a = want + o * s.side, nx = s.x + Math.sin(a) * step * 4, nz = s.z + Math.cos(a) * step * 4; const b = blockedS(s, nx, nz) || (bump(s, s.x + Math.sin(a) * step, s.z + Math.cos(a) * step) ? 'slime' : false);
          if (!b) { const df = angD(s.yaw, a); s.yaw += Math.sign(df) * Math.min(Math.abs(df), 7 * dt); if (Math.abs(df) < 0.6) { s.x += Math.sin(s.yaw) * step; s.z += Math.cos(s.yaw) * step; } moved = true; break; }
          if (typeof b === 'object' && !chew) chew = b; }
        if (!moved && chew) { chew.hp -= dt * (s.K.chew || 1); const df = angD(s.yaw, want); s.yaw += Math.sign(df) * Math.min(Math.abs(df), 7 * dt);
          if (chew.hp <= 0) { const m = chew.seg; m.getWorldPosition(_h); puff(_h.x, _h.y + 0.5, _h.z, 0xb07a46, 8, 2); m.parent.remove(m); } }
      }
      // 村人にぶつかったら押し返される（めり込まない）
      const dh = Math.hypot(s.x - hp.x, s.z - hp.z), minD = s.r + 0.34; if (dh < minD && dh > 1e-4) { s.x = hp.x + (s.x - hp.x) / dh * minD; s.z = hp.z + (s.z - hp.z) / dh * minD; }
      // 罠
      if (!s.air) for (const tr of G.traps) if (tr.uses > 0 && Math.hypot(s.x - tr.x, s.z - tr.z) < 0.55 + s.r * 0.4) { const a = Math.atan2(s.x - T.x, s.z - T.z); s.fly = true; s.y = floorAt(s.x, s.z); s.vy = 6.5; s.vx = Math.sin(a) * 6; s.vz = Math.cos(a) * 6; tr.uses--; tr.fireAt = t; if (tr.uses <= 0) tr.gone = t + 0.4; break; }
      // 旗まで来たら負け
      if (Math.hypot(s.x - T.x, s.z - T.z) < 1.0 + s.r * 0.3) lose = true;
      // 種類ごとの動き：スライムははねる・きのこはふわふわ・カニとゴーレムはのしのし・コウモリははばたく
      const hit = t - s.hitAt < 0.2 ? 1 - (t - s.hitAt) / 0.2 : 0, u = s.g.userData, w = t + s.ph, kd = s.kind, slimey = kd === 'slime' || kd === 'puddle' || kd === 'spike' || kd === 'king';
      let y = floorAt(s.x, s.z), sq = 0; s.g.rotation.z = 0;
      if (slimey) { y += Math.abs(Math.sin((t - s.born) * 6 + s.side)) * 0.1 * s.s; sq = 0.06 * Math.cos((t - s.born) * 12); }
      else if (kd === 'shroom') { y += 0.14 + Math.sin(w * 3) * 0.06; s.g.rotation.z = Math.sin(w * 2) * 0.08; }
      else if (kd === 'bat') { y += s.air + Math.sin(w * 5) * 0.12; for (const [i, W] of (u.wings || []).entries()) W.rotation.z = (i ? -1 : 1) * Math.sin(w * 18) * 0.7; }
      else { const f = kd === 'crab' ? 10 : 4.5; y += Math.abs(Math.sin(w * f)) * 0.035 * s.s; s.g.rotation.z = Math.sin(w * f) * (kd === 'crab' ? 0.06 : 0.05);
        for (const [i, Ar] of (u.arms || []).entries()) Ar.rotation.x = Math.sin(w * 4.5 + i * PI) * 0.4; for (const [i, Cl] of (u.claws || []).entries()) Cl.rotation.y = (i ? 1 : -1) * (0.15 + Math.sin(w * 6) * 0.15); }
      s.g.position.set(s.x, y, s.z); s.g.rotation.y = s.yaw;
      if (age >= 0.35) s.g.scale.set(s.s * (1 + 0.18 * hit), s.s * (1 - sq - 0.3 * hit), s.s * (1 + 0.18 * hit));
    }
    // 敵どうしは重ならない（飛ぶ敵はのぞく）（押し合って横に並ぶ。押された先が物なら横へずらす）
    const live = G.slimes.filter((s) => !s.dead && !s.fly && !s.air);
    const nfree = (s, x, z) => !blockedS(s, x, z, true) && I.ratio(x, z) < 0.95;
    const nudge = (s, ox, oz) => { const nx = s.x + ox, nz = s.z + oz; if (nfree(s, nx, nz)) { s.x = nx; s.z = nz; return true; }
      const L = Math.hypot(ox, oz) || 1e-4; for (const sg of [1, -1]) { const tx = s.x - oz / L * sg * L, tz = s.z + ox / L * sg * L; if (nfree(s, tx, tz)) { s.x = tx; s.z = tz; return true; } } return false; };
    for (let it = 0; it < 3; it++) for (let i = 0; i < live.length; i++) for (let j = i + 1; j < live.length; j++) { const a = live[i], b = live[j], dx = b.x - a.x, dz = b.z - a.z, d = Math.hypot(dx, dz) || 1e-4, m = a.r + b.r; if (d < m) { const k = (m - d) / d;
      const okA = nudge(a, -dx * k / 2, -dz * k / 2), okB = nudge(b, dx * k * (okA ? 0.5 : 1), dz * k * (okA ? 0.5 : 1)); if (!okB && okA) nudge(a, -dx * k / 2, -dz * k / 2); } }
    for (const s of live) s.g.position.set(s.x, s.g.position.y, s.z);
    for (const tr of G.traps) { const k = t - tr.fireAt; tr.top.position.y = 0.34 + (k < 0.3 ? Math.sin((k / 0.3) * PI) * 0.35 : 0); if (tr.gone && t > tr.gone && tr.g.parent) { puff(tr.x, tr.g.position.y + 0.3, tr.z, 0xf6b26b, 7, 2); scene.remove(tr.g); } }
    G.traps = G.traps.filter((tr) => tr.g.parent);
    if (G.phase === 'wave') {
      hudPaint();
      if (lose) { finish('lose'); return; }
      if (!G.queue.length && !G.slimes.some((s) => !s.dead)) { G.cleared = G.wave; G.slimes = G.slimes.filter((s) => !s.dead);
        if (G.cleared > G.rec && !G.passed) { G.passed = true; say(G.owner == null ? '占領できる！' : `${G.owner}さんの記録をこえた！`, 2400); }
        openPick(); }
    }
  });
  // 村の画面でない時は、ボタンを隠す
  setInterval(() => { const on = performance.now() - lastFrame < 500; openBtn.hidden = !on || !!G; backBtn.hidden = !on || !visit || !!G; if (!on) { panel.hidden = true; } }, 300);
  const api = { isles, plots, get G() { return G; }, get visit() { return visit; }, begin, choose, finish, leave, intro, openMap, goVisit, tap, panel, openBtn, backBtn, save: () => save, ownOf, say, WAVE, COINS, hammer, drawMap, check: A.check, get view() { return view; }, get t() { return nowT; },
    dev: { placeFence: (a) => placeFence(a ?? fenceDir()), placeTrap: (a) => placeTrap(a ?? fenceDir()), showArrows: (dirs) => G && showArrows(G.I, dirs), hudPaint, setDirs: (d) => { G.dirs = d; }, addEnemy: (k, x, z) => addEnemy(k, x, z, nowT) } }; // dev：確かめ・撮影用
  window.CQ = api;
  return api;
}

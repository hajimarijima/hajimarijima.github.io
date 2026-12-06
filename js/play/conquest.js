// 占領戦（テスト。EXTRAS の時だけ）：村の北西の海に「まんなか島」1 つと、それを囲む 6 つの島。
//   島を取るには、その島の上で「ウェーブ」に挑戦する。今の持ち主の記録より多くのウェーブをクリアすると占領。
//   スライムが旗をめざして来る。近くのスライムは自動でたたいて押し返す（押し出されて海に落ちるか、たたき切ると消える）。
//   ウェーブの合間に「柵を置く／罠を置く／強くなる」から 1 つ選ぶ。旗まで来られたら終わり。
//   挑戦は 1 人 1 日 1 回（日付で判定）。持ち主・記録・回数はこの端末の localStorage だけ（テスト。サーバーには書かない）。
//   単位は遊びの単位（場面にそのまま置く）。歩ける所・床の高さ・当たりの箱は village.js の仕組みに足す。
import * as THREE from 'three';
import { whoami } from '../mine.js';

// ---------- 決まり（数字はここにまとめる） ----------
export const COINS = { center: 50, outer: 10 };       // 持ち主が 1 日にもらえるコイン（テストでは表示だけ）
export const TRIES_PER_DAY = 1;                       // 挑戦は 1 日 1 回（0:00〜23:59）
const WAVE = {
  count: (n) => 3 + 2 * n,                            // ふつうのスライムの数
  hp: (n) => 1 + Math.floor((n - 1) / 3),             // たたく回数
  speed: (n) => Math.min(1.6, 0.75 + 0.07 * n),       // 進む速さ（1 秒に何マス）
  gap: (n) => Math.max(0.3, 1.2 - 0.07 * n),          // 出てくる間（秒）
  big: (n) => n % 4 === 0,                            // 4 の倍数のウェーブは大きいスライムも来る
  dirs: (n) => (n <= 2 ? 1 : n <= 5 ? 2 : 3),         // 来る向きの数
};
const HERO = { reach: 1.25, cool: 0.5, push: 5.0 };   // たたける近さ・間・押す力（強くなるごとに増える）
const POWER_MAX = 5;
const ISLES = [
  { id: 'c', name: 'まんなか島', center: true },
  { id: 'a', name: 'さくら島' }, { id: 'b', name: 'みかん島' }, { id: 'd', name: 'そら島' },
  { id: 'e', name: 'もり島' }, { id: 'f', name: 'うみ島' }, { id: 'g', name: 'ほし島' },
];
const SAMPLE = { c: ['カイ', 8], a: ['リク', 3], b: ['ハナ', 2], d: ['ソラ', 4], e: ['ミオ', 2], f: ['ケン', 5], g: ['ユイ', 3] }; // テストの持ち主（CPU）
const KEY = 'village.conquest.v1';
const PI = Math.PI;
const PASTEL = [0xf4a6b8, 0x9ccaf2, 0xb6e39a, 0xf6cf7a, 0xc6b0f0, 0x8fd9cf, 0xf5b38a];
const MY_COL = 0xf2c14e;
const colOf = (name, me) => { if (name === me) return MY_COL; let h = 0; for (const c of name) h = (h * 31 + c.charCodeAt(0)) >>> 0; return PASTEL[h % PASTEL.length]; };
const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const ease = (k) => k * k * (3 - 2 * k);
const angD = (a, b) => { let d = (b - a) % (PI * 2); if (d > PI) d -= PI * 2; if (d < -PI) d += PI * 2; return d; };
const compass = (dx, dz) => ['北', '北東', '東', '南東', '南', '南西', '西', '北西'][((Math.round(Math.atan2(dx, -dz) / (PI / 4)) % 8) + 8) % 8];
const lam = (c, o = {}) => new THREE.MeshLambertMaterial({ color: c, flatShading: true, ...o });
const box = (G, w, h, d, c, x, y, z) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), typeof c === 'number' ? lam(c) : c); m.position.set(x, y, z); m.castShadow = m.receiveShadow = true; G.add(m); return m; };

// 1 行の札（文字の大きさは札に入るまで小さくする）
function plate(w, h) {
  const cv = document.createElement('canvas'); cv.width = 1024; cv.height = Math.round(1024 * h / w);
  const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8;
  const g = cv.getContext('2d');
  const draw = (t, bg, fg) => { g.fillStyle = bg; g.fillRect(0, 0, cv.width, cv.height); let fs = Math.round(cv.height * 0.6); const F = (n) => `900 ${n}px "BIZ UDPGothic", "Yu Gothic", "Meiryo", sans-serif`; g.font = F(fs);
    while (fs > 10 && g.measureText(t).width > cv.width * 0.9) { fs -= 2; g.font = F(fs); }
    g.fillStyle = fg; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(t, cv.width / 2, cv.height / 2 + fs * 0.05); tex.needsUpdate = true; };
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshLambertMaterial({ map: tex })); m.userData.draw = draw; return m;
}

// ---------- 島々をつくる（村を組む時に 1 回） ----------
// C = { scene, K, RI, extraWalk, pads, solidRect }。返す：{ reach（遊びの単位）, start(env) }
export function buildArch(C) {
  const { scene, K } = C;
  const dist = C.RI + 42, AC = { x: -dist / Math.SQRT2, z: -dist / Math.SQRT2 }; // 村の北西の海
  const D = 21, TOP = 0.32;
  const flagTex = new THREE.TextureLoader().load('img/conquest/flag.jpg'); flagTex.colorSpace = THREE.SRGBColorSpace;
  const isles = ISLES.map((d, i) => {
    const a = d.center ? 0 : ((i - 1) / 6) * PI * 2 + PI / 6, R = d.center ? 6.5 : 8.5;
    return { ...d, i, x: AC.x + (d.center ? 0 : Math.sin(a) * D), z: AC.z + (d.center ? 0 : Math.cos(a) * D), R, seed: i * 1.7 + 0.4, coins: d.center ? COINS.center : COINS.outer };
  });
  const rIof = (I, a) => I.R * (1 + 0.06 * Math.sin(3 * a + I.seed) + 0.035 * Math.sin(5 * a + 2 * I.seed));
  const ratio = (I, x, z) => { const dx = x - I.x, dz = z - I.z; return Math.hypot(dx, dz) / rIof(I, Math.atan2(dz, dx)); };
  for (const I of isles) {
    I.walkR = 0.9 - 0.45 / I.R; I.ratio = (x, z) => ratio(I, x, z);
    const G = new THREE.Group(); scene.add(G); I.G = G;
    const shape = (s) => { const sh = new THREE.Shape(); for (let k = 0; k <= 72; k++) { const a = (k / 72) * PI * 2, r = rIof(I, a) * s, x = I.x + Math.cos(a) * r, z = I.z + Math.sin(a) * r; if (k) sh.lineTo(x, -z); else sh.moveTo(x, -z); } return sh; };
    const layer = (s, y0, y1, col) => { const geo = new THREE.ExtrudeGeometry(shape(s), { depth: y1 - y0, bevelEnabled: false, curveSegments: 4 }); geo.rotateX(-PI / 2); const m = new THREE.Mesh(geo, lam(col)); m.position.y = y0; m.castShadow = m.receiveShadow = true; G.add(m); };
    // 段々の岸：海の中の砂の棚 → 砂浜 → 土の段 → 草（パステル）
    layer(1.2, -1.4, -0.42, 0xd9c48e); layer(1.08, -1.4, 0.1, 0xf1dfaa); layer(1.06, 0.1, 0.15, 0xf8eac0);
    layer(1.0, 0.1, 0.26, 0xa47c55); layer(0.985, 0.26, TOP, 0x9bd77a);
    // 草のふちの凹凸（小さな草のかたまりを、すき間を空けて並べる）
    for (let k = 0; k < 40; k++) { if (k % 5 === 3) continue; const a = (k / 40) * PI * 2 + I.seed, r = rIof(I, a) * 0.955, h = 0.16 + ((k * 7) % 4) * 0.05, w = 0.4 + (k % 3) * 0.1;
      const m = box(G, w, h, 0.36, [0x8fcf6c, 0xa6dd84, 0x84c463][k % 3], I.x + Math.cos(a) * r, TOP + h / 2 - 0.02, I.z + Math.sin(a) * r); m.rotation.y = -a; }
    // 岩を 2 つ（ごつごつ。当たり）
    I.rocks = [];
    for (const [a0, s] of [[1.1, 0.55], [3.9, 0.45]]) { const a = a0 + I.seed, r = rIof(I, a) * 0.66, x = I.x + Math.cos(a) * r, z = I.z + Math.sin(a) * r;
      const m = new THREE.Mesh(new THREE.DodecahedronGeometry(s, 0), lam(0xc9c2b6)); m.scale.set(1, 0.7, 0.9); m.position.set(x, TOP + s * 0.45, z); m.rotation.y = a; m.castShadow = m.receiveShadow = true; G.add(m);
      const m2 = new THREE.Mesh(new THREE.DodecahedronGeometry(s * 0.55, 0), lam(0xb5ad9f)); m2.position.set(x + s * 0.6, TOP + s * 0.25, z + s * 0.3); m2.castShadow = true; G.add(m2);
      I.rocks.push({ x, z, r: s * 1.15 }); C.solidRect((x - s) / K, (x + s * 1.2) / K, (z - s) / K, (z + s * 0.9) / K, 'rock'); }
    // まん中の旗：八角の台（2 段）・竿・金の玉・旗（持ち主の色）。台のまわりに守る輪
    box(G, 0.01, 0.01, 0.01, 0xffffff, I.x, -5, I.z).visible = false;
    const st1 = new THREE.Mesh(new THREE.CylinderGeometry(0.85, 0.95, 0.3, 8), lam(0xd9d3c6)); st1.position.set(I.x, TOP + 0.15, I.z); st1.castShadow = st1.receiveShadow = true; G.add(st1);
    const st2 = new THREE.Mesh(new THREE.CylinderGeometry(0.6, 0.66, 0.24, 8), lam(0xc4bcad)); st2.position.set(I.x, TOP + 0.42, I.z); st2.castShadow = st2.receiveShadow = true; G.add(st2);
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.07, 3.3, 10), lam(0xf4efe6)); pole.position.set(I.x, TOP + 0.54 + 1.65, I.z); pole.castShadow = true; G.add(pole);
    const ball = new THREE.Mesh(new THREE.SphereGeometry(d0(I) ? 0.2 : 0.14, 12, 8), lam(0xf2c14e)); ball.position.set(I.x, TOP + 0.54 + 3.36, I.z); G.add(ball);
    const fg = new THREE.PlaneGeometry(1.5, 0.92, 10, 3); fg.translate(0.75 + 0.06, 0, 0);
    const flag = new THREE.Mesh(fg, new THREE.MeshLambertMaterial({ map: flagTex, side: THREE.DoubleSide })); flag.position.set(I.x, TOP + 0.54 + 2.75, I.z); flag.castShadow = true; G.add(flag);
    I.flag = flag; I.flagBase = fg.attributes.position.array.slice();
    const ring = new THREE.Mesh(new THREE.RingGeometry(1.0, 1.14, 40), new THREE.MeshBasicMaterial({ color: 0xf08a8a, transparent: true, opacity: 0.75, depthWrite: false })); ring.rotation.x = -PI / 2; ring.position.set(I.x, TOP + 0.012, I.z); G.add(ring);
    C.solidRect((I.x - 0.95) / K, (I.x + 0.95) / K, (I.z - 0.95) / K, (I.z + 0.95) / K, 'flag');
    // 持ち主の札（村のほうを向く。持ち主の名前・記録ウェーブを 1 行）
    const sa = Math.atan2(-I.z, -I.x) + 0.35, sr = rIof(I, sa) * 0.7, sx = I.x + Math.cos(sa) * sr, sz = I.z + Math.sin(sa) * sr, face = Math.atan2(Math.cos(sa), Math.sin(sa));
    const S = new THREE.Group(); S.position.set(sx, TOP, sz); S.rotation.y = face; G.add(S);
    for (const s of [-1, 1]) { box(S, 0.12, 1.25, 0.12, 0x7a5232, s * 1.15, 0.62, 0); box(S, 0.18, 0.06, 0.18, 0x5e3e24, s * 1.15, 1.27, 0); }
    box(S, 2.6, 0.62, 0.12, 0x8d5f36, 0, 1.0, 0); box(S, 2.66, 0.07, 0.16, 0x6a4626, 0, 1.33, 0); box(S, 2.66, 0.07, 0.16, 0x6a4626, 0, 0.67, 0);
    const pl = plate(2.44, 0.5); pl.position.set(0, 1.0, 0.065); S.add(pl);
    const pl2 = plate(2.44, 0.5); pl2.position.set(0, 1.0, -0.065); pl2.rotation.y = PI; S.add(pl2);
    I.sign = [pl, pl2]; I.signAt = { x: sx, z: sz, r: 1.5 };
    // 丸い木を 2 本（ブロックの葉を重ねる。当たり）
    for (const a0 of [2.5, 5.3]) { const a = a0 + I.seed, r = rIof(I, a) * 0.7, x = I.x + Math.cos(a) * r, z = I.z + Math.sin(a) * r; if (Math.hypot(x - sx, z - sz) < 3) continue;
      box(G, 0.32, 1.1, 0.32, 0x8a5e3a, x, TOP + 0.55, z);
      box(G, 1.5, 0.9, 1.5, 0x7fcf6a, x, TOP + 1.45, z); box(G, 1.1, 0.7, 1.1, 0x95dc7e, x + 0.08, TOP + 2.2, z - 0.05); box(G, 0.6, 0.4, 0.6, 0xaee69a, x - 0.05, TOP + 2.7, z + 0.05);
      box(G, 0.5, 0.5, 0.5, 0x6cbf5a, x + 0.72, TOP + 1.3, z + 0.35);
      I.rocks.push({ x, z, r: 0.95 }); C.solidRect((x - 0.85) / K, (x + 0.85) / K, (z - 0.85) / K, (z + 0.85) / K, 'tree'); } // 葉の下に頭が入らないよう、葉の広さで
    C.solidRect((sx - 1.4) / K, (sx + 1.4) / K, (sz - 1.4) / K, (sz + 1.4) / K, 'sign'); // 札は回っているので、まわりを広めに
    I.arrive = (() => { const a = sa - 0.7, r = rIof(I, a) * 0.6; return { x: I.x + Math.cos(a) * r, z: I.z + Math.sin(a) * r }; })();
    // 歩ける所・床
    const bb = { x0: (I.x - I.R * 1.2) / K, x1: (I.x + I.R * 1.2) / K, z0: (I.z - I.R * 1.2) / K, z1: (I.z + I.R * 1.2) / K };
    C.pads.push({ h: TOP / K, ...bb, in: (x, z) => ratio(I, x * K, z * K) <= 0.985 });
  }
  function d0(I) { return !!I.center; }
  C.extraWalk.push((x, z) => { const px = x * K, pz = z * K; if (Math.hypot(px - AC.x, pz - AC.z) > D + 12) return false; return isles.some((I) => ratio(I, px, pz) < I.walkR); });
  const reach = Math.max(Math.abs(AC.x), Math.abs(AC.z)) + D + 12;
  return { reach, isles, AC, start: (env) => startConquest(env, isles, TOP) };
}

// ---------- スライム（模型。前 +z に顔） ----------
const SL_COL = [0x8fe3b0, 0xf7a8c8, 0x9cc8f5, 0xf6d27a];
function makeSlime(big, tier) {
  const g = new THREE.Group(), s = big ? 1.5 : 0.82, col = big ? 0xc4a8f0 : SL_COL[tier % SL_COL.length];
  const body = new THREE.Mesh(new THREE.SphereGeometry(0.5, 12, 9), lam(col)); body.scale.set(1, 0.78, 1); body.position.y = 0.39; body.castShadow = true; g.add(body);
  const shine = new THREE.Mesh(new THREE.SphereGeometry(0.16, 8, 6), lam(0xffffff, { transparent: true, opacity: 0.7 })); shine.scale.set(1, 0.6, 1); shine.position.set(-0.17, 0.66, 0.12); g.add(shine);
  const skirt = new THREE.Mesh(new THREE.CylinderGeometry(0.47, 0.5, 0.1, 12), lam(new THREE.Color(col).multiplyScalar(0.86).getHex())); skirt.position.y = 0.06; g.add(skirt);
  for (const sx of [-1, 1]) { box(g, 0.1, 0.15, 0.06, 0x2a2430, sx * 0.15, 0.46, 0.435); box(g, 0.04, 0.05, 0.02, 0xffffff, sx * 0.15 - 0.02, 0.5, 0.47); }
  box(g, 0.12, 0.04, 0.05, 0x7a3a4a, 0, 0.33, 0.45); box(g, 0.08, 0.04, 0.03, sx2(col), -0.27, 0.36, 0.38).visible = false;
  g.scale.setScalar(s); g.userData.body = body; return { g, r: 0.5 * s, s }; // 当たりは見た目の広さ
  function sx2(c) { return c; }
}

// ---------- 遊び ----------
function startConquest(env, isles, TOP) {
  const { scene, floorAt } = env;
  let me = '見本の村人';
  whoami().then((W) => { if (W && W.villager && W.villager.display) me = W.villager.display; paintAll(); }).catch(() => {});
  const load = () => { try { return JSON.parse(localStorage.getItem(KEY) || 'null') || {}; } catch (e) { return {}; } };
  let save = load(); if (!save.own) save.own = {};
  const putSave = () => { try { localStorage.setItem(KEY, JSON.stringify(save)); } catch (e) { /* なくてもよい */ } };
  const ownOf = (I) => { const o = save.own[I.id]; return o ? { name: o[0], rec: o[1] } : { name: SAMPLE[I.id][0], rec: SAMPLE[I.id][1] }; };
  const triedToday = () => (save.tries && save.tries.day === today() ? save.tries.n : 0);
  const left = () => Math.max(0, TRIES_PER_DAY - triedToday());
  function paint(I) { const o = ownOf(I), c = colOf(o.name, me); I.flag.material.color.setHex(c); const bg = '#' + new THREE.Color(c).lerp(new THREE.Color(0xffffff), 0.55).getHexString();
    for (const p of I.sign) p.userData.draw(`${o.name}・ウェーブ ${o.rec}`, bg, '#3a2a1a'); }
  function paintAll() { isles.forEach(paint); }
  paintAll();

  // ---------- 画面 ----------
  const stage = document.getElementById('stage');
  const css = document.createElement('style');
  const FONT = '"BIZ UDPGothic","Yu Gothic",sans-serif';
  css.textContent = `[class^="cq-"][hidden]{display:none!important}
.cq-open{position:absolute;right:8px;bottom:8px;z-index:4;white-space:nowrap;font:900 15px/1 ${FONT};padding:9px 15px;border-radius:18px;border:2px solid #fff;background:linear-gradient(#ff9fb4,#e8607e);color:#fff;box-shadow:0 2px 0 rgba(0,0,0,.25);cursor:pointer}
.cq-panel{position:absolute;right:8px;bottom:50px;z-index:6;background:rgba(255,252,245,.97);border-radius:14px;padding:10px 12px;box-shadow:0 4px 16px rgba(0,0,0,.25);font:700 13px/1.3 ${FONT};color:#3a2a1a;max-width:calc(100% - 16px);box-sizing:border-box}
.cq-panel *{white-space:nowrap}.cq-panel h3{margin:0 0 6px;font:900 15px/1.2 ${FONT};display:flex;align-items:center;gap:6px}.cq-panel h3 img{width:26px;height:26px}
.cq-panel .x{margin-left:auto;border:0;background:#eee4d2;border-radius:10px;font:900 13px/1 ${FONT};padding:5px 8px;cursor:pointer}
.cq-panel table{border-collapse:collapse}.cq-panel td{padding:3px 4px}.cq-panel td.n{font-weight:900}.cq-panel td.c{color:#9a6a10}
.cq-panel .dot{display:inline-block;width:10px;height:10px;border-radius:5px;margin-right:4px;vertical-align:-1px}
.cq-panel button.go{border:0;border-radius:10px;padding:5px 9px;font:900 12px/1 ${FONT};color:#fff;background:#e8607e;cursor:pointer}.cq-panel button.go:disabled{background:#cfc6b6;cursor:default}
.cq-panel .ft{display:flex;gap:6px;margin-top:6px}.cq-panel .ft button{border:0;border-radius:9px;padding:5px 8px;font:800 11px/1 ${FONT};background:#e9e0cf;color:#5a4a3a;cursor:pointer}
.cq-panel .left{font:800 12px/1 ${FONT};color:#7a6a5a;margin-bottom:4px}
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
@media (max-width:420px){.cq-panel{font-size:12px;padding:8px 8px}.cq-panel td{padding:3px 2px}.cq-hud{font-size:13px;padding:7px 10px}.cq-toast{font-size:16px}.cq-pick button{font-size:13px;padding:8px 10px}.cq-card h2{font-size:17px}}`;
  document.head.append(css);
  const el = (tag, cls, html) => { const e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; };
  const openBtn = el('button', 'cq-open', '占領戦'); openBtn.type = 'button';
  const panel = el('div', 'cq-panel'); panel.hidden = true;
  const hud = el('div', 'cq-hud'); hud.hidden = true;
  const toast = el('div', 'cq-toast'); toast.hidden = true;
  const pick = el('div', 'cq-pick'); pick.hidden = true;
  const over = el('div', 'cq-over'); over.hidden = true;
  const fade = el('div', 'cq-fade');
  if (stage) stage.append(openBtn, panel, hud, toast, pick, over, fade);
  let toastT = 0;
  let toastUntil = 0, nowT = 0; // 知らせは遊びの時計で消す（撮影で時計を止めても合う）
  const say = (t, ms = 2200) => { toast.textContent = t; toast.hidden = false; clearTimeout(toastT); toastUntil = nowT + ms / 1000; if (!window.CQ_HOLD && !G) toastT = setTimeout(() => { toast.hidden = true; }, ms); };

  function renderPanel() {
    const n = left();
    panel.innerHTML = `<h3><img src="img/conquest/emblem.png" alt="">占領戦（テスト）<button class="x" type="button">とじる</button></h3>
<div class="left">${n > 0 ? `きょうの挑戦：あと ${n} 回` : 'きょうはもう挑戦しました（0:00 にもどります）'}</div>
<table>${isles.map((I) => { const o = ownOf(I); return `<tr><td class="n"><span class="dot" style="background:#${new THREE.Color(colOf(o.name, me)).getHexString()}"></span>${I.name}</td><td>${o.name}・ウェーブ ${o.rec}</td><td class="c">1日 ${I.coins} 枚</td><td><button class="go" type="button" data-i="${I.i}" ${n > 0 ? '' : 'disabled'}>挑戦</button></td></tr>`; }).join('')}</table>
<div class="ft"><button type="button" data-r="day">1日1回をリセット（テスト）</button><button type="button" data-r="own">島をサンプルにもどす</button></div>`;
    panel.querySelector('.x').onclick = () => { panel.hidden = true; };
    panel.querySelectorAll('button.go').forEach((b) => { b.onclick = () => intro(isles[+b.dataset.i]); });
    panel.querySelectorAll('[data-r]').forEach((b) => { b.onclick = () => { if (b.dataset.r === 'day') save.tries = null; else save.own = {}; putSave(); paintAll(); renderPanel(); }; });
  }
  openBtn.onclick = () => { if (G) return; panel.hidden = !panel.hidden; if (!panel.hidden) renderPanel(); };

  function intro(I) {
    const o = ownOf(I);
    panel.hidden = true;
    over.innerHTML = `<div class="cq-card"><img class="hero" src="img/conquest/start.jpg" alt=""><div class="in"><h2>${I.name}に挑戦</h2><p>持ち主：${o.name}・記録 ウェーブ ${o.rec}</p><p>ウェーブ ${o.rec + 1} までクリアすると占領できます</p><p>スライムが旗まで来たら終わり。近くの敵は自動でたたきます</p><div class="row"><button type="button" class="go">はじめる</button><button type="button" class="no">やめる</button></div></div></div>`;
    over.hidden = false;
    over.querySelector('.no').onclick = () => { over.hidden = true; };
    over.querySelector('.go').onclick = () => { over.hidden = true; begin(I); };
  }

  // ---------- ワープ（村 ⇔ 島）----------
  const hero = () => { const P = window.PLAY; return P && P.H && P.H.ch && P.H.ch.parent === scene ? P.H : null; };
  function moveHero(x, z, yaw, cam) {
    const H = hero(), P = window.PLAY; if (!H) return;
    const dx = x - H.ch.position.x, dz = z - H.ch.position.z;
    H.path = []; H.turnTo = null; H.mode = 'idle'; H.ch.position.set(x, floorAt(x, z), z); H.yaw = yaw; H.ch.rotation.y = yaw;
    if (P && P.controls) { if (cam) { const nk = innerWidth < innerHeight ? 1.7 : 1; cam = { x: cam.x * nk, y: cam.y * nk, z: cam.z * nk }; // 縦長の画面は横がせまいので引く
       P.controls.target.set(x, 1, z - 1); P.camera.position.set(x + cam.x, 1 + cam.y, z - 1 + cam.z); } else { P.controls.target.x += dx; P.controls.target.z += dz; P.camera.position.x += dx; P.camera.position.z += dz; } P.controls.update(); }
  }
  const warp = (fn) => { fade.style.opacity = '1'; setTimeout(() => { fn(); fade.style.opacity = '0'; }, 260); };

  // ---------- 戦い ----------
  let G = null; // いまの挑戦
  const FX = new THREE.Group(); scene.add(FX);
  const puffM = lam(0xffffff, { transparent: true, opacity: 0.9 });
  const puffs = [];
  const puff = (x, y, z, col, n = 7, sp = 2.4) => { for (let k = 0; k < n; k++) { const m = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.12, 0.12), col ? lam(col, { transparent: true }) : puffM.clone()); m.position.set(x, y, z); FX.add(m); const a = (k / n) * PI * 2; puffs.push({ m, vx: Math.cos(a) * sp, vz: Math.sin(a) * sp, vy: 2 + Math.random(), t: 0 }); } };
  const arrows = new THREE.Group(); scene.add(arrows);
  function showArrows(I, dirs) {
    arrows.clear();
    for (const a of dirs) { const re = rIofI(I, a), free = (k) => { const x = I.x + Math.sin(a) * re * k, z = I.z + Math.cos(a) * re * k; return [...I.rocks, I.signAt].every((o) => Math.hypot(x - o.x, z - o.z) > (o.r || 1.5) + 0.8); };
      const k = [0.8, 0.7, 0.88, 0.6].find(free) || 0.8, r = re * k, x = I.x + Math.sin(a) * r, z = I.z + Math.cos(a) * r; // 岩・木・札に重ならない所
      const A = new THREE.Group(); A.position.set(x, TOP + 0.03, z); A.rotation.y = a + PI; arrows.add(A);
      for (const k of [0, 1]) { const m1 = box(A, 0.16, 0.06, 0.7, 0xff8a5c, -0.22, 0, k * 0.55); m1.rotation.y = -0.7; const m2 = box(A, 0.16, 0.06, 0.7, 0xff8a5c, 0.22, 0, k * 0.55); m2.rotation.y = 0.7; } }
  }
  const rIofI = (I, a) => { const dx = Math.sin(a), dz = Math.cos(a); let r = I.R * 0.5; while (r < I.R * 1.3 && I.ratio(I.x + dx * r, I.z + dz * r) < 1) r += 0.1; return r; };
  const randDirs = (n) => { const base = Math.random() * PI * 2, out = []; for (let k = 0; k < n; k++) out.push(base + (k / n) * PI * 2 + (Math.random() - 0.5) * 0.5); return out; };
  const dirWords = (I, dirs) => dirs.map((a) => compass(Math.sin(a), Math.cos(a))).join('・');

  function begin(I) {
    if (left() <= 0) { say('きょうはもう挑戦しました'); return; }
    save.tries = { day: today(), n: triedToday() + 1 }; putSave();
    const H = hero(); if (!H) return;
    const back = { x: H.ch.position.x, z: H.ch.position.z, yaw: H.yaw };
    const o = ownOf(I);
    G = { I, rec: o.rec, owner: o.name, wave: 0, cleared: 0, phase: 'intro', t0: null, slimes: [], queue: [], fences: [], posts: [], traps: [], lv: 0, cool: 0, swing: -1, back, dirs: randDirs(WAVE.dirs(1)), passed: false };
    openBtn.hidden = true;
    warp(() => { const a = Math.atan2(I.arrive.x - I.x, I.arrive.z - I.z); moveHero(I.arrive.x, I.arrive.z, a + PI, { x: Math.sin(a) * 7.5 + 1.2, y: 5.4, z: Math.cos(a) * 7.5 }); // 少し低く寄せる showArrows(I, G.dirs);
      hudPaint(); hud.hidden = false; say(`ウェーブ 1・${dirWords(I, G.dirs)}から来ます`); G.phase = 'ready'; G.readyAt = null; });
  }
  function hudPaint() { if (!G) return; const rest = G.queue.length + G.slimes.filter((s) => !s.dead).length;
    hud.innerHTML = `<img src="img/conquest/slime.png" alt="">ウェーブ ${Math.max(1, G.wave)}・のこり ${rest}・目標 ${G.rec + 1}`; }
  function startWave() {
    G.wave++; G.phase = 'wave'; arrows.clear();
    const n = G.wave, q = [], c = WAVE.count(n);
    for (let k = 0; k < c; k++) q.push({ big: false, dir: G.dirs[k % G.dirs.length] });
    if (WAVE.big(n)) q.splice(Math.floor(q.length / 2), 0, { big: true, dir: G.dirs[0] });
    G.queue = q; G.nextAt = 0; hudPaint();
  }
  function spawn(item, t) {
    const I = G.I, n = G.wave, a = item.dir + (Math.random() - 0.5) * 0.6, r = rIofI(I, a) * 0.84;
    const S = makeSlime(item.big, Math.floor((n - 1) / 3)); const s = { ...S, x: I.x + Math.sin(a) * r, z: I.z + Math.cos(a) * r, yaw: a + PI, vx: 0, vz: 0, vy: 0, y: 0, fly: false, hp: item.big ? 4 + Math.floor(n / 4) : WAVE.hp(n), sp: WAVE.speed(n) * (item.big ? 0.7 : 1), born: t, side: Math.random() < 0.5 ? 1 : -1, hitAt: -9 };
    s.g.position.set(s.x, floorAt(s.x, s.z), s.z); s.g.rotation.y = s.yaw; s.g.scale.setScalar(0.01); scene.add(s.g); G.slimes.push(s);
  }
  // 柵（弧）・罠（ばね）
  function placeFence(a) {
    const I = G.I, R = I.R * 0.5, span = 1.4, n = 6, posts = [];
    for (let k = 0; k <= n; k++) { const b = a - span / 2 + (k / n) * span; posts.push({ x: I.x + Math.sin(b) * R, z: I.z + Math.cos(b) * R }); }
    const F = new THREE.Group(); scene.add(F);
    for (const p of posts) { box(F, 0.14, 0.78, 0.14, 0x9a6a3e, p.x, TOP + 0.39, p.z); box(F, 0.2, 0.06, 0.2, 0x6e4a2c, p.x, TOP + 0.8, p.z); G.posts.push(p); }
    for (let k = 0; k < n; k++) { const A = posts[k], B = posts[k + 1], len = Math.hypot(B.x - A.x, B.z - A.z), mx = (A.x + B.x) / 2, mz = (A.z + B.z) / 2, yaw = Math.atan2(B.x - A.x, B.z - A.z);
      const seg = new THREE.Group(); seg.position.set(mx, TOP, mz); seg.rotation.y = yaw; F.add(seg);
      box(seg, 0.08, 0.1, len, 0xb07a46, 0, 0.62, 0); box(seg, 0.08, 0.1, len, 0xa57444, 0, 0.32, 0);
      G.fences.push({ ax: A.x, az: A.z, bx: B.x, bz: B.z, hp: 5, seg }); }
    G.fenceG = G.fenceG || []; G.fenceG.push(F);
  }
  function placeTrap(a) {
    const I = G.I, r = I.R * 0.66, x = I.x + Math.sin(a) * r, z = I.z + Math.cos(a) * r, T = new THREE.Group(); T.position.set(x, TOP, z); scene.add(T);
    box(T, 0.9, 0.12, 0.9, 0xf6b26b, 0, 0.06, 0); box(T, 0.96, 0.04, 0.96, 0xe08a3a, 0, 0.13, 0);
    const coil = new THREE.Mesh(new THREE.TorusGeometry(0.2, 0.04, 6, 14), lam(0xa8b0b8)); coil.rotation.x = PI / 2; coil.position.y = 0.2; T.add(coil);
    const coil2 = coil.clone(); coil2.position.y = 0.27; T.add(coil2);
    const top = box(T, 0.72, 0.07, 0.72, 0xff7a8a, 0, 0.34, 0); box(top, 0.2, 0.02, 0.2, 0xffffff, 0, 0.045, 0);
    G.traps.push({ x, z, uses: 4, g: T, top, fireAt: -9 });
  }
  const segDist = (f, x, z) => { const dx = f.bx - f.ax, dz = f.bz - f.az, L = dx * dx + dz * dz, k = Math.max(0, Math.min(1, ((x - f.ax) * dx + (z - f.az) * dz) / L)); return Math.hypot(x - (f.ax + dx * k), z - (f.az + dz * k)); };
  const blockedS = (s, x, z, edgeOk) => { const I = G.I; if (!edgeOk && I.ratio(x, z) > I.walkR + 0.04) return true;
    for (const f of G.fences) if (f.hp > 0 && segDist(f, x, z) < s.r + 0.1) return f;
    for (const p of G.posts) if (Math.hypot(x - p.x, z - p.z) < s.r + 0.12) return true; // 横木がこわれても杭は残る
    for (const r of I.rocks) if (Math.hypot(x - r.x, z - r.z) < r.r + s.r) return true;
    if (Math.hypot(x - I.signAt.x, z - I.signAt.z) < 1.45 + s.r * 0.5) return true;
    return false; };

  function openPick() {
    G.phase = 'pick'; G.dirs = randDirs(WAVE.dirs(G.wave + 1)); showArrows(G.I, G.dirs);
    const w = dirWords(G.I, G.dirs), first = compass(Math.sin(G.dirs[0]), Math.cos(G.dirs[0]));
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
    if (k === 'f') { placeFence(G.dirs[0]); say('柵を置きました'); }
    else if (k === 't') { placeTrap(G.dirs[0]); say('罠を置きました'); }
    else { G.lv = Math.min(POWER_MAX, G.lv + 1); const H = hero(); if (H) H.speedMul = 1 + 0.12 * G.lv; say(`強くなった！（${G.lv}）`); }
    G.phase = 'ready'; G.readyAt = null;
  }
  function finish(why) {
    const I = G.I, rec = G.cleared, win = rec > G.rec;
    G.phase = 'end'; hud.hidden = true; pick.hidden = true; toast.hidden = true; clearTimeout(toastT);
    if (win) { save.own[I.id] = [me, rec]; putSave(); paint(I); }
    const img = win ? 'win.jpg' : 'start.jpg';
    const title = win ? `${I.name}を占領しました！` : why === 'quit' ? 'ここでやめました' : `ウェーブ ${G.wave} で旗まで来られた…`;
    const sub = win ? `記録 ウェーブ ${rec}・持ち主は 1 日 ${I.coins} 枚` : `${G.owner}さんの記録 ${G.rec} まで、あと ${G.rec + 1 - rec}`;
    over.innerHTML = `<div class="cq-card"><img class="hero" src="img/conquest/${img}" alt=""><div class="in"><h2>${title}</h2><p>${sub}</p><p>挑戦はあしたの 0:00 から、また 1 回できます</p><div class="row"><button type="button" class="go">村にもどる</button></div></div></div>`;
    over.hidden = false;
    if (win) { const f = I.flag.position; puff(f.x + 0.8, f.y, f.z, MY_COL, 14, 3); }
    over.querySelector('.go').onclick = () => { over.hidden = true; leave(); };
  }
  function leave() {
    const g = G; if (!g) return;
    toast.hidden = true;
    warp(() => { for (const s of g.slimes) scene.remove(s.g); for (const f of g.fenceG || []) scene.remove(f); for (const t of g.traps) scene.remove(t.g); arrows.clear();
      const H = hero(); if (H) H.speedMul = 1; moveHero(g.back.x, g.back.z, g.back.yaw); G = null; openBtn.hidden = false; });
  }

  // ---------- 毎コマ ----------
  let last = null, lastFrame = 0;
  const _h = new THREE.Vector3();
  env.anims.push((t) => {
    const dt = last == null ? 0.016 : Math.min(0.05, Math.max(0, t - last)); last = t; lastFrame = performance.now(); nowT = t;
    if (!toast.hidden && toastUntil && t > toastUntil && !window.CQ_HOLD) { toast.hidden = true; toastUntil = 0; }
    // 旗がなびく
    for (const I of isles) { const p = I.flag.geometry.attributes.position, b = I.flagBase; for (let k = 0; k < p.count; k++) { const x = b[k * 3]; p.array[k * 3 + 2] = Math.sin(t * 3.2 + x * 3 + I.i) * 0.09 * Math.min(1, (x - 0.06) / 0.8); } p.needsUpdate = true; }
    for (let i = puffs.length - 1; i >= 0; i--) { const q = puffs[i]; q.t += dt; q.vy -= 7 * dt; q.m.position.x += q.vx * dt; q.m.position.z += q.vz * dt; q.m.position.y += q.vy * dt; q.m.rotation.y += dt * 5; q.m.material.opacity = Math.max(0, 1 - q.t / 0.7); if (q.t > 0.7) { FX.remove(q.m); puffs.splice(i, 1); } }
    if (!G) return;
    const H = hero(); if (!H) return;
    const hp = H.ch.position, I = G.I;
    if (G.phase === 'ready') { if (G.readyAt == null) G.readyAt = t; if (t - G.readyAt > 2.2) { startWave(); say(`ウェーブ ${G.wave}！`, 1200); } }
    if (G.phase === 'wave' && G.queue.length && t >= G.nextAt) { spawn(G.queue.shift(), t); G.nextAt = t + WAVE.gap(G.wave); hudPaint(); }
    // 村人は柵・罠にめり込まない（押し出す）
    for (const f of G.fences) if (f.hp > 0) { const d = segDist(f, hp.x, hp.z); if (d < 0.5) { const dx = f.bx - f.ax, dz = f.bz - f.az, L = Math.hypot(dx, dz), nx = -dz / L, nz = dx / L, s = ((hp.x - f.ax) * nx + (hp.z - f.az) * nz) >= 0 ? 1 : -1; hp.x += nx * s * (0.5 - d); hp.z += nz * s * (0.5 - d); } }
    for (const o of [...G.traps.map((tr) => ({ x: tr.x, z: tr.z, r: 0.75 })), ...G.posts.map((p) => ({ x: p.x, z: p.z, r: 0.42 }))]) { const d = Math.hypot(hp.x - o.x, hp.z - o.z); if (d < o.r && d > 1e-4) { hp.x = o.x + (hp.x - o.x) / d * o.r; hp.z = o.z + (hp.z - o.z) / d * o.r; } }
    // たたく（近くのスライムを自動で）
    G.cool -= dt;
    const reach = HERO.reach + 0.15 * G.lv, push = HERO.push * (1 + 0.3 * G.lv);
    if (G.phase === 'wave' && G.cool <= 0) {
      let best = null, bd = reach; for (const s of G.slimes) { if (s.dead || s.fly) continue; const d = Math.hypot(s.x - hp.x, s.z - hp.z) - s.r * 0.5; if (d < bd) { bd = d; best = s; } }
      if (best) { G.cool = Math.max(0.3, HERO.cool - 0.04 * G.lv); G.swing = t; const a = Math.atan2(best.x - hp.x, best.z - hp.z); if (!H.path.length) H.turnTo = a;
        best.hp--; best.hitAt = t; const k = push / (best.s > 1 ? 2.2 : 1); best.vx += Math.sin(a) * k; best.vz += Math.cos(a) * k;
        puff(best.x - Math.sin(a) * best.r, TOP + 0.4 * best.s, best.z - Math.cos(a) * best.r, null, 5, 1.6);
        if (best.hp <= 0) best.dying = t + 0.18; }
    }
    // 腕をふり下ろす（たたく）
    if (G.swing >= 0) { const k = (t - G.swing) / 0.28, P = H.ch.userData.parts; if (k >= 1) { G.swing = -1; P.rarm.rotation.x = 0; } else { P.rarm.rotation.set(k < 0.35 ? -2.6 * ease(k / 0.35) : -2.6 + 2.3 * ease((k - 0.35) / 0.65), 0, 0.1); H.ch.updateMatrixWorld(true); } }
    // スライム
    let lose = false;
    const crowd = G.slimes.filter((o) => !o.dead && !o.fly);
    // ほかのスライムに近づく向きへは進まない（前がつまったら横へ回りこむか、待つ）
    const bump = (s, x, z) => crowd.some((o) => o !== s && Math.hypot(x - o.x, z - o.z) < s.r + o.r && Math.hypot(x - o.x, z - o.z) < Math.hypot(s.x - o.x, s.z - o.z));
    for (const s of G.slimes) {
      if (s.dead) continue;
      const age = t - s.born; if (age < 0.35) s.g.scale.setScalar(s.s * ease(age / 0.35));
      if (s.dying != null && t >= s.dying) { s.dead = true; puff(s.x, TOP + 0.3 * s.s, s.z, s.g.userData.body.material.color.getHex(), 9, 2.6); scene.remove(s.g); continue; }
      if (s.fly) { // 罠ではね飛ぶ／海に落ちる
        s.vy -= 16 * dt; s.x += s.vx * dt; s.z += s.vz * dt; s.y += s.vy * dt;
        const inside = I.ratio(s.x, s.z) < 0.97, ground = inside ? TOP : -0.25;
        if (s.y <= ground - (inside ? 0 : 0.6)) { if (inside) { s.fly = false; s.y = 0; s.vx *= 0.3; s.vz *= 0.3; } else { s.dead = true; puff(s.x, -0.2, s.z, 0xbfe6ff, 8, 2); scene.remove(s.g); continue; } }
        s.g.position.set(s.x, Math.max(s.y, -3), s.z); s.g.rotation.x += dt * 8; continue;
      }
      s.g.rotation.x = 0;
      const sp2 = Math.hypot(s.vx, s.vz);
      if (sp2 > 0.08) { // 押し返されている
        const nx = s.x + s.vx * dt, nz = s.z + s.vz * dt;
        if (I.ratio(nx, nz) > 0.96) { s.fly = true; s.y = TOP; s.vy = 2.5; s.x = nx; s.z = nz; continue; } // ふちから海へ落ちる
        const b = blockedS(s, nx, nz, true); if (!b) { s.x = nx; s.z = nz; } else { s.vx = 0; s.vz = 0; } // 柵・岩・木の手前で止まる（ふちの外へは押し出せる）
        const dk = Math.exp(-5 * dt); s.vx *= dk; s.vz *= dk;
      } else {
        s.vx = 0; s.vz = 0;
        const want = Math.atan2(I.x - s.x, I.z - s.z), step = s.sp * dt; let moved = false, chew = null;
        for (const o of [0, 0.5, -0.5, 1.0, -1.0, 1.5, -1.5]) { const a = want + o * s.side, nx = s.x + Math.sin(a) * step * 4, nz = s.z + Math.cos(a) * step * 4; const b = blockedS(s, nx, nz) || (bump(s, s.x + Math.sin(a) * step, s.z + Math.cos(a) * step) ? 'slime' : false);
          if (!b) { const df = angD(s.yaw, a); s.yaw += Math.sign(df) * Math.min(Math.abs(df), 7 * dt); if (Math.abs(df) < 0.6) { s.x += Math.sin(s.yaw) * step; s.z += Math.cos(s.yaw) * step; moved = true; } else moved = true; break; }
          if (typeof b === 'object' && !chew) chew = b; }
        if (!moved && chew) { chew.hp -= dt; const df = angD(s.yaw, want); s.yaw += Math.sign(df) * Math.min(Math.abs(df), 7 * dt);
          if (chew.hp <= 0) { const m = chew.seg; m.getWorldPosition(_h); puff(_h.x, TOP + 0.5, _h.z, 0xb07a46, 8, 2); m.parent.remove(m); } }
      }
      // 村人にぶつかったら押し返される（めり込まない）
      const dh = Math.hypot(s.x - hp.x, s.z - hp.z), minD = s.r + 0.34; if (dh < minD && dh > 1e-4) { s.x = hp.x + (s.x - hp.x) / dh * minD; s.z = hp.z + (s.z - hp.z) / dh * minD; }
      // 罠
      for (const tr of G.traps) if (tr.uses > 0 && Math.hypot(s.x - tr.x, s.z - tr.z) < 0.55 + s.r * 0.4) { const a = Math.atan2(s.x - I.x, s.z - I.z); s.fly = true; s.y = TOP; s.vy = 6.5; s.vx = Math.sin(a) * 6; s.vz = Math.cos(a) * 6; tr.uses--; tr.fireAt = t; if (tr.uses <= 0) tr.gone = t + 0.4; break; }
      // 旗まで来たら負け
      if (Math.hypot(s.x - I.x, s.z - I.z) < 1.05 + s.r * 0.3) lose = true;
      const hop = Math.abs(Math.sin((t - s.born) * 6 + s.side)) * 0.1 * s.s, hit = t - s.hitAt < 0.2 ? 1 - (t - s.hitAt) / 0.2 : 0;
      s.g.position.set(s.x, floorAt(s.x, s.z) + hop, s.z); s.g.rotation.y = s.yaw;
      if (age >= 0.35) s.g.scale.set(s.s * (1 + 0.18 * hit), s.s * (1 - 0.06 * Math.cos((t - s.born) * 12) - 0.25 * hit), s.s * (1 + 0.18 * hit));
    }
    // スライムどうしは重ならない
    const live = G.slimes.filter((s) => !s.dead && !s.fly);
    // 押し合って横に並ぶ。押された先が柵・岩なら、柵に沿う向き（横）へずらす。それもだめなら相手だけ動く
    const nfree = (s, x, z) => !blockedS(s, x, z, true) && I.ratio(x, z) < 0.95;
    const nudge = (s, ox, oz) => { const nx = s.x + ox, nz = s.z + oz; if (nfree(s, nx, nz)) { s.x = nx; s.z = nz; return true; }
      const L = Math.hypot(ox, oz) || 1e-4; for (const sg of [1, -1]) { const tx = s.x - oz / L * sg * L, tz = s.z + ox / L * sg * L; if (nfree(s, tx, tz)) { s.x = tx; s.z = tz; return true; } } return false; };
    for (let it = 0; it < 3; it++) for (let i = 0; i < live.length; i++) for (let j = i + 1; j < live.length; j++) { const a = live[i], b = live[j], dx = b.x - a.x, dz = b.z - a.z, d = Math.hypot(dx, dz) || 1e-4, m = a.r + b.r; if (d < m) { const k = (m - d) / d;
      const okA = nudge(a, -dx * k / 2, -dz * k / 2), okB = nudge(b, dx * k * (okA ? 0.5 : 1), dz * k * (okA ? 0.5 : 1)); if (!okB && okA) nudge(a, -dx * k / 2, -dz * k / 2); } }
    for (const tr of G.traps) { const k = t - tr.fireAt; tr.top.position.y = 0.34 + (k < 0.3 ? Math.sin((k / 0.3) * PI) * 0.35 : 0); if (tr.gone && t > tr.gone && tr.g.parent) { puff(tr.x, TOP + 0.3, tr.z, 0xf6b26b, 7, 2); scene.remove(tr.g); } }
    G.traps = G.traps.filter((tr) => tr.g.parent);
    if (G.phase === 'wave') {
      hudPaint();
      if (lose) { finish('lose'); return; }
      if (!G.queue.length && !G.slimes.some((s) => !s.dead)) { G.cleared = G.wave; G.slimes = G.slimes.filter((s) => !s.dead);
        if (G.cleared > G.rec && !G.passed) { G.passed = true; say(`${G.owner}さんの記録をこえた！`, 2400); }
        openPick(); }
    }
  });
  // 村の画面でない時は、ボタンを隠す
  setInterval(() => { const on = performance.now() - lastFrame < 500; openBtn.hidden = !on || !!G; if (!on) { panel.hidden = true; } }, 300);
  const api = { isles, get G() { return G; }, begin, choose, finish, leave, intro, renderPanel, panel, openBtn, save: () => save, say, WAVE, COINS, dev: { placeFence: (a) => placeFence(a), placeTrap: (a) => placeTrap(a), showArrows: (dirs) => G && showArrows(G.I, dirs), hudPaint } }; // dev：確かめ・撮影用
  window.CQ = api;
  return api;
}

// 遊ぶの村（テスト・EXTRAS の時だけ）：氷の島・野の動物・つかまえる遊び・動物園の「つかまえた動物」のコーナー。
//   buildWild（村の木・岩を置く前に呼ぶ）：釣り場の T 字の先から木の橋、その先に氷の島（雪の地面・段々の氷の岸・氷山）。
//     動物園の奥に「つかまえた動物」の囲い 7 つと図鑑の板。歩ける所（extraWalk）と床の高さ（pads）を足す。
//   start（村の当たりができてから呼ぶ）：野原・森・岸・氷の島に動物を置き、うろうろ歩かせる（進む向きを向く。当たりの箱には入らない）。
//     自分の村人が近づくと頭の上に「つかまえる」。押すと網をふって、つかまえる（逃げられることもある）。
//     つかまえた記録はこの端末の localStorage だけ（サーバーや data/ には書かない）。つかまえた種類は動物園の囲いに入る。
// 形は動画の単位（村人の背 3.8）で組み、場面には遊びの単位（×K）で置く。前は +z。
import * as THREE from 'three';
import { shoreDist } from '../island.js';
import { whoami } from '../mine.js';

const PI = Math.PI;
export const SPECIES = [
  { id: 'rabbit', name: 'ウサギ', p: 0.25, where: 'land', n: 4, speed: 1.5, roam: 4, net: 0.55 },
  { id: 'squirrel', name: 'リス', p: 0.25, where: 'tree', n: 3, speed: 1.6, roam: 2.5, net: 0.5 },
  { id: 'deer', name: 'シカ', p: 0.15, where: 'land', n: 3, speed: 1.2, roam: 6, net: 1.15 },
  { id: 'crab', name: 'カニ', p: 0.25, where: 'shore', n: 4, speed: 0.6, roam: 2.5, net: 0.5 },
  { id: 'penguin', name: 'ペンギン', p: 0.15, where: 'ice', n: 5, speed: 0.55, roam: 2.5, net: 0.6 },
  { id: 'seal', name: 'アザラシ', p: 0.15, where: 'iceEdge', n: 3, speed: 0.35, roam: 1.6, net: 1.0 },
  { id: 'bear', name: 'シロクマ', p: 0.06, where: 'ice', n: 1, speed: 0.8, roam: 3, net: 1.35 },
];
const SAVE = 'village.critters.v1';
const angD = (a, b) => { let d = (b - a) % (PI * 2); if (d > PI) d -= PI * 2; if (d < -PI) d += PI * 2; return d; };
const ease = (k) => { k = Math.max(0, Math.min(1, k)); return k * k * (3 - 2 * k); };
const loadSave = () => { try { return JSON.parse(localStorage.getItem(SAVE) || '{}') || {}; } catch (e) { return {}; } };
const putSave = (s) => { try { localStorage.setItem(SAVE, JSON.stringify(s)); } catch (e) { /* 保存できない端末もある */ } };

// ---------- 動物の形（動画の単位・前は +z。userData に動かす所） ----------
function legG(par, x, y, z) { const g = new THREE.Group(); g.position.set(x, y, z); par.add(g); return g; }
export function makeCritter(H, id, alt = 0) {
  const { vbox } = H, g = new THREE.Group(), R = new THREE.Group(); g.add(R);
  const U = { R, legs: [], kind: id, hop: false };
  if (id === 'rabbit') {
    const C = alt % 2 ? 0xf2efe8 : 0xb08a60, L2 = 0xf8f5ee, PK = 0xf0a0a8, IN = alt % 2 ? 0xe4ddd0 : 0x9a754e;
    vbox(R, -0.28, 0.28, 0.2, 0.72, -0.42, 0.28, C); vbox(R, -0.2, 0.2, 0.24, 0.62, 0.28, 0.34, L2); vbox(R, -0.22, 0.22, 0.72, 0.76, -0.34, 0.18, IN);
    for (const s of [-1, 1]) { vbox(R, s * 0.2 - 0.1, s * 0.2 + 0.1, 0.02, 0.44, -0.44, -0.02, IN); vbox(R, s * 0.2 - 0.09, s * 0.2 + 0.09, 0, 0.08, -0.06, 0.24, C); vbox(R, s * 0.15 - 0.06, s * 0.15 + 0.06, 0, 0.26, 0.12, 0.26, C); }
    const head = new THREE.Group(); head.position.set(0, 0.6, 0.3); R.add(head);
    vbox(head, -0.21, 0.21, 0, 0.38, -0.12, 0.3, C); vbox(head, -0.11, 0.11, 0.05, 0.17, 0.3, 0.36, L2); vbox(head, -0.04, 0.04, 0.15, 0.21, 0.36, 0.39, PK);
    for (const s of [-1, 1]) { vbox(head, s * 0.21, s * 0.24, 0.2, 0.29, 0.1, 0.19, 0x111111);
      const ear = new THREE.Group(); ear.position.set(s * 0.1, 0.36, -0.02); ear.rotation.set(-0.18, 0, s * 0.14); head.add(ear);
      vbox(ear, -0.065, 0.065, 0, 0.5, -0.04, 0.04, C); vbox(ear, -0.035, 0.035, 0.06, 0.44, 0.04, 0.06, PK); U[s < 0 ? 'earL' : 'earR'] = ear; }
    const tail = new THREE.Mesh(new THREE.SphereGeometry(0.13, 8, 6), H.mat(0xffffff)); tail.position.set(0, 0.56, -0.46); tail.castShadow = true; R.add(tail);
    Object.assign(U, { head, hop: true, h: 1.05 });
  } else if (id === 'squirrel') {
    const C = 0xc0602a, L2 = 0xf2dcc0, DK = 0x8a3e1a;
    vbox(R, -0.15, 0.15, 0.1, 0.42, -0.2, 0.18, C); vbox(R, -0.1, 0.1, 0.12, 0.36, 0.18, 0.22, L2);
    for (const s of [-1, 1]) { vbox(R, s * 0.13 - 0.06, s * 0.13 + 0.06, 0, 0.24, -0.2, 0.0, C); vbox(R, s * 0.1 - 0.04, s * 0.1 + 0.04, 0, 0.18, 0.08, 0.16, C); }
    const head = new THREE.Group(); head.position.set(0, 0.38, 0.16); R.add(head);
    vbox(head, -0.13, 0.13, 0, 0.24, -0.08, 0.18, C); vbox(head, -0.07, 0.07, 0.03, 0.12, 0.18, 0.24, L2); vbox(head, -0.025, 0.025, 0.1, 0.14, 0.24, 0.26, 0x2a1a10);
    for (const s of [-1, 1]) { vbox(head, s * 0.13, s * 0.15, 0.12, 0.18, 0.06, 0.12, 0x111111); vbox(head, s * 0.08 - 0.03, s * 0.08 + 0.03, 0.24, 0.36, -0.04, 0.02, DK); }
    const tail = new THREE.Group(); tail.position.set(0, 0.3, -0.2); R.add(tail); // ふさふさのしっぽ（段に重ねて、上へ巻く）
    [[0, 0.22, -0.1, 0.13], [0.12, 0.42, -0.2, 0.15], [0.34, 0.62, -0.18, 0.15], [0.54, 0.72, -0.04, 0.12]].forEach(([y0, y1, z, w], i) => { vbox(tail, -w, w, y0, y1, z - 0.12, z + 0.12, i % 2 ? C : DK); });
    vbox(tail, -0.1, 0.1, 0.66, 0.76, 0.0, 0.1, L2);
    Object.assign(U, { head, tail, hop: true, h: 1.0 });
  } else if (id === 'deer') {
    const C = 0xa0683a, L2 = 0xe8d2b0, DK = 0x5a3a20, SP = 0xf4ead6;
    vbox(R, -0.4, 0.4, 1.15, 1.9, -0.95, 0.85, C); vbox(R, -0.32, 0.32, 1.08, 1.16, -0.7, 0.6, L2); vbox(R, -0.34, 0.34, 1.9, 1.96, -0.8, 0.7, DK);
    for (const [x, y, z] of [[0.41, 1.7, -0.5], [0.41, 1.55, 0.1], [0.41, 1.75, 0.45], [-0.41, 1.7, -0.3], [-0.41, 1.5, 0.3], [-0.41, 1.78, 0.6]]) vbox(R, x - 0.025, x + 0.025, y - 0.06, y + 0.06, z - 0.08, z + 0.08, SP); // 白い点
    vbox(R, -0.16, 0.16, 1.5, 1.88, -1.0, -0.93, 0xffffff);
    for (const [x, z] of [[-0.24, 0.62], [0.24, 0.62], [-0.24, -0.7], [0.24, -0.7]]) { const l = legG(R, x, 1.2, z); vbox(l, -0.09, 0.09, -1.12, 0, -0.09, 0.09, C); vbox(l, -0.1, 0.1, -1.2, -1.08, -0.1, 0.11, 0x2a1e14); U.legs.push(l); }
    const neck = new THREE.Group(); neck.position.set(0, 1.7, 0.72); neck.rotation.x = 0.5; R.add(neck);
    vbox(neck, -0.17, 0.17, 0, 0.85, -0.18, 0.18, C); vbox(neck, -0.12, 0.12, 0.05, 0.7, 0.18, 0.22, L2);
    const head = new THREE.Group(); head.position.set(0, 0.85, 0.02); head.rotation.x = -0.5; neck.add(head);
    vbox(head, -0.19, 0.19, -0.1, 0.28, -0.16, 0.3, C); vbox(head, -0.12, 0.12, -0.1, 0.12, 0.3, 0.58, C); vbox(head, -0.07, 0.07, 0.0, 0.1, 0.58, 0.62, 0x1a1a1a);
    for (const s of [-1, 1]) { vbox(head, s * 0.19, s * 0.22, 0.08, 0.17, 0.12, 0.22, 0x111111);
      const ear = new THREE.Group(); ear.position.set(s * 0.2, 0.22, -0.06); ear.rotation.z = s * 0.7; head.add(ear); vbox(ear, -0.06, 0.06, 0, 0.3, -0.04, 0.04, C);
      if (alt % 2 === 0) { const a = new THREE.Group(); a.position.set(s * 0.1, 0.28, -0.04); a.rotation.z = s * 0.3; head.add(a); vbox(a, -0.035, 0.035, 0, 0.55, -0.035, 0.035, 0xe8dcc0); vbox(a, -0.03, 0.03, 0.3, 0.5, 0.03, 0.2, 0xe8dcc0); vbox(a, s * 0.03, s * 0.2, 0.5, 0.56, -0.03, 0.03, 0xe8dcc0); } }
    Object.assign(U, { head, neck, h: 2.95 });
  } else if (id === 'crab') {
    const C = 0xd8402a, L2 = 0xf06a4a, DK = 0xa02a1a;
    vbox(R, -0.36, 0.36, 0.16, 0.36, -0.24, 0.24, C); vbox(R, -0.3, 0.3, 0.36, 0.42, -0.18, 0.2, L2); vbox(R, -0.38, 0.38, 0.2, 0.26, -0.26, 0.26, DK);
    for (const s of [-1, 1]) {
      vbox(R, s * 0.12 - 0.03, s * 0.12 + 0.03, 0.36, 0.56, 0.17, 0.23, C); vbox(R, s * 0.12 - 0.05, s * 0.12 + 0.05, 0.54, 0.64, 0.15, 0.25, 0x111111);
      const cl = legG(R, s * 0.34, 0.28, 0.2); cl.rotation.y = s * 0.5; vbox(cl, -0.06, 0.06, -0.06, 0.06, 0, 0.26, C); vbox(cl, -0.12, 0.12, -0.11, 0.11, 0.26, 0.48, C); vbox(cl, -0.05, 0.05, -0.05, 0.05, 0.48, 0.62, DK); U[s < 0 ? 'clL' : 'clR'] = cl;
      for (const z of [-0.16, 0.0, 0.14]) { const l = legG(R, s * 0.36, 0.24, z); vbox(l, 0, s * 0.3, -0.04, 0.04, -0.035, 0.035, C); const f = legG(l, s * 0.3, 0, 0); f.rotation.z = s * -1.1; vbox(f, 0, s * 0.24, -0.03, 0.03, -0.03, 0.03, DK); l.userData.s = s; U.legs.push(l); }
    }
    Object.assign(U, { h: 0.68 });
  } else if (id === 'seal') {
    const C = 0x8a9099, L2 = 0xb8bec6, DK = 0x5a6068;
    vbox(R, -0.34, 0.34, 0.02, 0.6, -0.55, 0.45, C); vbox(R, -0.26, 0.26, 0.0, 0.08, -0.5, 0.42, L2);
    vbox(R, -0.27, 0.27, 0.02, 0.46, -0.95, -0.55, C); vbox(R, -0.17, 0.17, 0.02, 0.3, -1.25, -0.95, C);
    for (const s of [-1, 1]) { const tf = legG(R, s * 0.14, 0.08, -1.25); tf.rotation.y = s * 0.4; vbox(tf, -0.1, 0.1, -0.04, 0.04, -0.4, 0, DK); }
    for (const [x, y, z] of [[0.35, 0.4, -0.2], [0.35, 0.25, 0.2], [-0.35, 0.35, 0.0], [-0.28, 0.3, -0.75], [0.28, 0.22, -0.7]]) vbox(R, x - 0.02, x + 0.02, y - 0.05, y + 0.05, z - 0.07, z + 0.07, DK);
    const head = new THREE.Group(); head.position.set(0, 0.3, 0.42); R.add(head);
    vbox(head, -0.25, 0.25, 0, 0.44, -0.05, 0.36, C); vbox(head, -0.14, 0.14, 0.04, 0.2, 0.36, 0.48, L2); vbox(head, -0.05, 0.05, 0.16, 0.22, 0.47, 0.5, 0x1a1a1a);
    for (const s of [-1, 1]) { vbox(head, s * 0.16 - 0.04, s * 0.16 + 0.04, 0.26, 0.34, 0.34, 0.37, 0x111111); vbox(head, s * 0.14, s * 0.32, 0.1, 0.12, 0.42, 0.44, 0xe8e8e8); }
    const fl = []; for (const s of [-1, 1]) { const f = legG(R, s * 0.34, 0.12, 0.2); vbox(f, 0, s * 0.3, -0.04, 0.04, -0.12, 0.14, DK); fl.push(f); }
    Object.assign(U, { head, fl, h: 0.78 });
  } else if (id === 'bear') {
    const C = 0xf2efe6, SH = 0xdedad0, DK = 0x1a1a1a;
    vbox(R, -0.6, 0.6, 0.95, 2.0, -1.2, 0.95, C); vbox(R, -0.5, 0.5, 2.0, 2.12, -0.4, 0.75, SH); vbox(R, -0.5, 0.5, 0.88, 0.96, -1.0, 0.8, SH);
    vbox(R, -0.36, 0.36, 1.3, 1.75, -1.32, -1.2, SH);
    for (const [x, z] of [[-0.36, 0.62], [0.36, 0.62], [-0.36, -0.85], [0.36, -0.85]]) { const l = legG(R, x, 1.05, z); vbox(l, -0.22, 0.22, -1.0, 0, -0.24, 0.24, C); vbox(l, -0.24, 0.24, -1.05, -0.92, -0.26, 0.32, SH); U.legs.push(l); }
    const head = new THREE.Group(); head.position.set(0, 1.62, 0.92); R.add(head);
    vbox(head, -0.38, 0.38, -0.3, 0.32, 0, 0.6, C); vbox(head, -0.22, 0.22, -0.3, 0.0, 0.6, 0.98, C); vbox(head, -0.1, 0.1, -0.12, 0.02, 0.98, 1.02, DK); vbox(head, -0.16, 0.16, -0.32, -0.26, 0.62, 0.92, SH);
    for (const s of [-1, 1]) { vbox(head, s * 0.18 - 0.05, s * 0.18 + 0.05, 0.08, 0.16, 0.6, 0.62, DK); vbox(head, s * 0.28 - 0.09, s * 0.28 + 0.09, 0.32, 0.46, 0.08, 0.2, C); vbox(head, s * 0.28 - 0.05, s * 0.28 + 0.05, 0.34, 0.42, 0.2, 0.22, SH); }
    Object.assign(U, { head, h: 2.2 });
  } else { // penguin
    const p = H.makePenguin(0.85); g.remove(R); return p;
  }
  g.userData = U;
  return g;
}

// ---------- 柵（木の太い柱・笠・厚い横木）：動物園のと同じ形 ----------
function fence(H, G, ax, az, bx, bz, h = 4.2, n = 5, col = 0x8a5a32, rcol = 0xa8743e, cap = 0x6a4626) {
  const { vbox, lerp } = H, len = Math.hypot(bx - ax, bz - az), m = Math.max(1, Math.round(len / 2.0));
  for (let k = 0; k <= m; k++) { const px = lerp(ax, bx, k / m), pz = lerp(az, bz, k / m); vbox(G, px - 0.16, px + 0.16, 0, h, pz - 0.16, pz + 0.16, col); vbox(G, px - 0.24, px + 0.24, h, h + 0.12, pz - 0.24, pz + 0.24, cap); vbox(G, px - 0.1, px + 0.1, h + 0.12, h + 0.3, pz - 0.1, pz + 0.1, cap); }
  for (let i = 0; i < n; i++) { const y = 0.45 + i * (h - 0.6) / Math.max(1, n - 1); vbox(G, Math.min(ax, bx) - 0.05, Math.max(ax, bx) + 0.05, y, y + 0.18, Math.min(az, bz) - 0.09, Math.max(az, bz) + 0.09, rcol); }
}
// 1 行の字の板（書きかえられる）
function linePlate(w, h, text, o = {}) {
  const cv = document.createElement('canvas'); cv.width = 1024; cv.height = Math.round(1024 * h / w);
  const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8;
  const g = cv.getContext('2d');
  const draw = (t, fg) => { g.fillStyle = o.bg || '#f4ecd6'; g.fillRect(0, 0, cv.width, cv.height); let fs = Math.round(cv.height * 0.62); const F = (n) => `900 ${n}px "BIZ UDPGothic", "Yu Gothic", "Meiryo", sans-serif`; g.font = F(fs);
    while (fs > 10 && g.measureText(t).width > cv.width * 0.92) { fs -= 2; g.font = F(fs); }
    g.fillStyle = fg || o.fg || '#2a2a2a'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(t, cv.width / 2, cv.height / 2 + fs * 0.05); tex.needsUpdate = true; };
  draw(text);
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshLambertMaterial({ map: tex })); m.userData.keep = true; m.userData.draw = draw;
  return m;
}

// ---------- 作る：橋・氷の島・動物園の奥のコーナー ----------
export function buildWild(C) {
  const H = C.H, { vbox, mat, cyl, raisedSign, groupAt, toW, rectW, solidW, mergeStatic, K } = H;
  const { Lsea, DY } = C;
  const G = groupAt(C);
  // 氷の島：中心 (IX, IZ)（釣り場の向きのまま。T 字の先の +z）、雪の上の半径 rI(a)
  const R = 18, IX = 1.5, IZ = Lsea + 70 + R, SNOW = 0.72; // 岸から 70 ほど離す（村からは水平線の手前に小さく見える）（橋はまだ作らない。渡るのはワープ）
  const rI = (a) => R * (1 + 0.07 * Math.sin(3 * a + 0.7) + 0.04 * Math.sin(5 * a + 2.1));
  const toL = (wx, wz) => { const c = Math.cos(C.rot), s = Math.sin(C.rot), dx = wx - C.x, dz = wz - C.z; return { x: dx * c - dz * s, z: dx * s + dz * c }; };
  const ratio = (x, z) => { const dx = x - IX, dz = z - IZ; return Math.hypot(dx, dz) / rI(Math.atan2(dz, dx)); };
  const shape = (s) => { const sh = new THREE.Shape(); for (let i = 0; i <= 72; i++) { const a = (i / 72) * PI * 2, r = rI(a) * s, x = IX + Math.cos(a) * r, z = IZ + Math.sin(a) * r; if (i) sh.lineTo(x, -z); else sh.moveTo(x, -z); } return sh; };
  const layer = (s, y0, y1, col) => { const geo = new THREE.ExtrudeGeometry(shape(s), { depth: y1 - y0, bevelEnabled: false, curveSegments: 4 }); geo.rotateX(-PI / 2); const m = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ color: col, flatShading: true })); m.position.y = y0; m.castShadow = m.receiveShadow = true; G.add(m); return m; };
  // 段々の氷の岸：海の中の棚 → 水の上の段 → もう 1 段 → 雪。段ごとに明るい縁（へり）をつける
  // 色は控えめ（まぶしくない青みの灰白）
  layer(1.32, -1.8, -0.72, 0x7aa8ba); layer(1.2, -1.8, 0.06, 0x98bccb); layer(1.185, 0.06, 0.13, 0xbfd0d9);
  layer(1.1, 0.13, 0.4, 0xa9c4d0); layer(1.085, 0.4, 0.47, 0xc8d5dc); layer(1.0, 0.47, SNOW, 0xd8dfe5);
  const aB = -PI / 2; // 橋の来る向き（-z）
  const nearB = (a) => C.bridge && Math.abs(angD(a, aB)) < 0.32;
  // 段の上の氷のかけら（青く、少し傾ける）
  for (let i = 0; i < 26; i++) { const a = (i / 26) * PI * 2 + 0.1; if (nearB(a)) continue; const r = rI(a) * 1.155, w = 0.35 + (i % 3) * 0.12, h = 0.25 + ((i * 7) % 5) * 0.08;
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, 0.32), new THREE.MeshLambertMaterial({ color: i % 2 ? 0x9dbfcd : 0xbccfd8, flatShading: true })); m.position.set(IX + Math.cos(a) * r, 0.13 + h / 2 - 0.02, IZ + Math.sin(a) * r); m.rotation.set(0.12 * (i % 3 - 1), -a + PI / 2, 0.1 * ((i % 2) * 2 - 1)); m.castShadow = true; G.add(m); }
  // 雪の山（縁に沿って。低いので動物はよける＝当たりの箱）
  // 雪の小山：上が明るく下のふちが暗い盛り上がり＋てっぺんの丸み（上から見てもくぼみに見えないように）
  // 3 段：下のふちは青みの濃い雪 → 中段 → てっぺんは真っ白の丸み（色は段で分ける。まとめて 1 つにする時に頂点色が落ちるため）
  const moundTone = [0xa2b3c2, 0xc6d1da, 0xe1e7ec].map((c) => new THREE.MeshLambertMaterial({ color: c, flatShading: true }));
  const mound = (x, z, r) => {
    let y = SNOW - 0.02;
    [[1, 0.42], [0.74, 0.36], [0.44, 0.3]].forEach(([s, h], i) => {
      const rr = r * s, m = new THREE.Mesh(new THREE.SphereGeometry(rr, 12, 5, 0, PI * 2, 0, PI / 2), moundTone[i]); m.scale.y = (r * h) / rr * 1.2;
      m.position.set(x + r * 0.06 * i, y, z - r * 0.04 * i); m.castShadow = m.receiveShadow = true; G.add(m); y += r * h * 0.9; });
    solidW(C, x - r, x + r, z - r, z + r, 'snow'); };
  [[0.6, 0.8, 1.2], [1.4, 0.78, 1.0], [2.6, 0.82, 1.35], [3.2, 0.76, 0.9], [4.0, 0.8, 1.1], [5.5, 0.82, 1.05], [0.2, 0.45, 1.0], [3.6, 0.45, 0.9]].forEach(([a, k, r]) => mound(IX + Math.cos(a) * rI(a) * k, IZ + Math.sin(a) * rI(a) * k, r));
  // 氷山（島の奥・とがった円すいを 3 つ重ね、土台に段）
  const berg = (x, z, y, h, w, rot, solid = true) => { const B = new THREE.Group(); B.position.set(x, y, z); B.rotation.y = rot; G.add(B);
    const b = new THREE.Mesh(new THREE.CylinderGeometry(w * 1.05, w * 1.2, 0.35, 7), new THREE.MeshLambertMaterial({ color: 0xc4d3dc, flatShading: true })); b.position.y = 0.17; b.castShadow = b.receiveShadow = true; B.add(b);
    for (const [r, hh, dx, dz, c] of [[w, h, 0, 0, 0xd6dfe6], [w * 0.68, h * 0.72, w * 0.42, w * 0.22, 0xbfd0da], [w * 0.55, h * 0.52, -w * 0.45, -w * 0.18, 0xaac2cf]]) { const m = new THREE.Mesh(new THREE.ConeGeometry(r, hh, 5), new THREE.MeshLambertMaterial({ color: c, flatShading: true })); m.position.set(dx, 0.3 + hh / 2, dz); m.rotation.y = dx * 2 + 0.3; m.castShadow = m.receiveShadow = true; B.add(m); }
    if (solid) { const p = { x, z }; solidW(C, p.x - w * 1.25, p.x + w * 1.25, p.z - w * 1.25, p.z + w * 1.25, 'ice'); } };
  berg(IX - 5.5, IZ + 7.5, SNOW - 0.05, 3.6, 1.7, 0.4); berg(IX + 6.5, IZ + 6.5, SNOW - 0.05, 2.6, 1.3, 1.3); berg(IX + 0.8, IZ + 11.5, SNOW - 0.05, 2.2, 1.1, 2.2); // 島の上は低いのを 3 つ
  berg(IX + R * 1.55, IZ + 4.0, -0.62, 2.0, 1.1, 0.7, false); berg(IX - R * 1.5, IZ - 5.0, -0.62, 1.6, 0.9, 2.0, false); // 海に浮かぶ氷山は 2 つ
  for (const [x, z, r] of [[IX - R * 1.42, IZ + 6, 1.0], [IX + R * 0.8, IZ + R * 1.42, 1.1], [IX + R * 1.4, IZ - 8, 0.9]]) { // 流氷（平たい板。上に雪の段）は 3 枚
    const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r * 1.05, 0.3, 7), new THREE.MeshLambertMaterial({ color: 0xb4c8d2, flatShading: true })); m.position.set(x, -0.42, z); m.rotation.y = x; m.castShadow = m.receiveShadow = true; G.add(m);
    const t = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.8, r * 0.84, 0.1, 7), new THREE.MeshLambertMaterial({ color: 0xd3dbe1, flatShading: true })); t.position.set(x, -0.22, z); t.rotation.y = x + 0.3; G.add(t); }
  // 橋（T 字の先の手すりのすき間 x -0.4..3.4 から島の雪の上まで）：板・桁・脚・手すり
  const WOODS = [0x9a6a3e, 0x8d5f36, 0xa57444], POST = 0x6a4626, CAP = 0x5a3a1e, BEAM = 0x6e4a2c, x0 = -0.4, x1 = 3.4;
  const rB = rI(aB), zs = Lsea + 0.14, zEdge = IZ - rB, ze = zEdge + 0.9, zBeam = IZ - rB * 1.1 - 0.35;
  if (C.bridge) { // 橋は別のフラグの時だけ（ふだんはワープで渡る）
  for (let z = zs, k = 0; z < ze - 0.05; z += 0.42, k++) vbox(G, x0, x1, DY - 0.16, DY, z + 0.03, Math.min(ze, z + 0.39), WOODS[k % 3]);
  for (const x of [x0, x1 - 0.14]) vbox(G, x, x + 0.14, DY - 0.4, DY + 0.03, zs, zBeam, BEAM);
  vbox(G, x0 + 0.5, x0 + 0.8, DY - 0.5, DY - 0.16, zs, zBeam, BEAM); vbox(G, x1 - 0.8, x1 - 0.5, DY - 0.5, DY - 0.16, zs, zBeam, BEAM);
  for (let z = zs + 0.25; z < IZ - rB * 1.32 - 0.4; z += 2.3) { for (const x of [x0 + 0.3, x1 - 0.3]) { cyl(G, 0.19, DY - 0.4 + 6.4, POST, x, -6.4, z, 10); cyl(G, 0.24, 0.3, 0x4a3a2a, x, -0.4, z, 10); } // 深い所の脚・横のつなぎ
    vbox(G, x0 + 0.3, x1 - 0.3, -0.05, 0.15, z - 0.1, z + 0.1, BEAM); }
  { const zt = IZ - rB * 1.15; for (const x of [x0 + 0.3, x1 - 0.3]) { cyl(G, 0.17, DY - 0.4 - 0.06, POST, x, 0.06, zt, 10); } } // 水の上の氷の段に立つ短い脚
  { const zt = IZ - rB * 1.04; for (const x of [x0 + 0.3, x1 - 0.3]) vbox(G, x - 0.18, x + 0.18, 0.47, DY - 0.16, zt - 0.18, zt + 0.18, POST); } // 上の段と板の間の台
  const RH = 1.4;
  for (const x of [x0, x1]) { const zEnd = ze - 0.55, m = Math.max(1, Math.round((zEnd - zs) / 2.0));
    for (let k = 0; k <= m; k++) { const z = H.lerp(zs + 0.12, zEnd, k / m); vbox(G, x - 0.11, x + 0.11, DY, DY + RH, z - 0.11, z + 0.11, POST); vbox(G, x - 0.17, x + 0.17, DY + RH, DY + RH + 0.1, z - 0.17, z + 0.17, CAP); }
    vbox(G, x - 0.13, x + 0.13, DY + RH - 0.16, DY + RH, zs + 0.12, zEnd, 0xa57444); vbox(G, x - 0.06, x + 0.06, DY + 0.6, DY + 0.72, zs + 0.12, zEnd, 0x8d5f36); }
  } // 橋ここまで
  // 「氷の島」の札（橋をわたった右。桟橋のほうを向く）
  { const sx = IX + 4.4, sz = zEdge + 2.6; for (const s of [-1, 1]) { vbox(G, sx + s * 1.5 - 0.12, sx + s * 1.5 + 0.12, SNOW, SNOW + 2.6, sz - 0.12, sz + 0.12, POST); vbox(G, sx + s * 1.5 - 0.18, sx + s * 1.5 + 0.18, SNOW + 2.6, SNOW + 2.72, sz - 0.18, sz + 0.18, CAP); }
    raisedSign(G, '氷の島', 3.6, 1.05, { bg: 0xeaf6fb, frame: 0x2a6aa0, fg: 0x1f5a8a, side: 0x123a5a, depth: 0.2, fs: 0.8 }, sx, SNOW + 2.0, sz - 0.12, PI);
    solidW(C, sx - 1.9, sx + 1.9, sz - 0.5, sz + 0.5, 'sign'); }
  mergeStatic(G);
  // 歩ける所（動画の単位・世界の座標）と床
  const inIce = (wx, wz) => { const p = toL(wx, wz); return ratio(p.x, p.z) < 1 - 1.05 / R; };
  const onBridge = (wx, wz) => { const p = toL(wx, wz); return p.x > 0.66 && p.x < 2.34 && p.z > 15.6 && p.z < ze + 0.2; };
  C.extraWalk.push(inIce); if (C.bridge) C.extraWalk.push(onBridge);
  const bb = rectW(C, IX - R * 1.2, IX + R * 1.2, IZ - R * 1.2, IZ + R * 1.2);
  C.pads.push({ h: SNOW, ...bb, in: (x, z) => { const p = toL(x, z); return ratio(p.x, p.z) <= 1.0; } }); if (C.bridge) C.pads.push({ h: DY, ...rectW(C, x0, x1, zs - 0.2, ze) });
  const reach = Math.max(Math.abs(bb.x0), Math.abs(bb.x1), Math.abs(bb.z0), Math.abs(bb.z1));
  const annex = buildAnnex(C.zoo, H);
  // ワープ（テスト）：T 字の上 ⇔ 氷の島の岸の雪の上。yaw は着いた時に向く向き
  const warp = [{ at: toW(C, 0, 13.5), to: toW(C, IX, zEdge + 2.2), yaw: C.rot, label: '氷の島へワープ' }, { at: toW(C, IX, zEdge + 2.2), to: toW(C, 0, 13.5), yaw: C.rot + PI, label: '村へワープ' }];
  const iceC = { C, IX, IZ, R, ratio, toL, SNOW, warp: C.bridge ? [] : warp };
  return { reach, annex, start: (env) => startWild(env, H, iceC, annex) };
}

// 動物園の奥（ZOO のローカル）：道の左右に 4 つずつの囲い。左＝ウサギ・リス・シカ・カニ、右＝ペンギン・アザラシ・シロクマ・図鑑の板
function buildAnnex(C, H) {
  const { vbox, cyl, raisedSign, groupAt, solidW, mergeStatic } = H;
  const G = groupAt(C), A = groupAt(C);
  const E = [-21.5, -27.55, -33.6, -39.65, -45.7], XI = 3.6, XO = 14.2;
  const order = [['rabbit', 'squirrel', 'deer', 'crab'], ['penguin', 'seal', 'bear', 'dex']];
  const GROUND = { rabbit: 0x7cb85a, squirrel: 0x6fae4e, deer: 0x86bc5e, crab: 0xe2cf94, penguin: 0xeef5f9, seal: 0xdcebf2, bear: 0xe8f1f6 };
  const ground = (x0, x1, z0, z1, hex) => { const m = new THREE.Mesh(new THREE.BoxGeometry(Math.abs(x1 - x0), 0.05, Math.abs(z1 - z0)), new THREE.MeshLambertMaterial({ color: hex, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 })); m.position.set((x0 + x1) / 2, 0.035, (z0 + z1) / 2); m.receiveShadow = true; m.userData.keep = true; G.add(m); };
  const pens = {};
  for (const [si, s] of [[0, -1], [1, 1]]) {
    fence(H, G, s * XO, E[0], s * XO, E[4]);
    for (let r = 0; r < 4; r++) {
      const id = order[si][r], z0 = E[r + 1], z1 = E[r], zc = (z0 + z1) / 2, xc = s * (XI + XO) / 2;
      fence(H, G, s * XI, z0, s * XO, z0);
      if (id === 'dex') continue;
      fence(H, G, s * XI, z0, s * XI, z1);
      ground(s * XI, s * XO, z0, z1, GROUND[id]);
      solidW(C, Math.min(s * XI, s * XO) - 0.3, Math.max(s * XI, s * XO) + 0.3, z0 - 0.3, z1 + 0.3, 'zoo');
      penDeco(H, G, id, s, xc, zc);
      // 説明板（道に向けて）：名前・つかまえた人（1 行・書きかえる）
      const bx = s * 3.42, ry = s < 0 ? PI / 2 : -PI / 2, bg = new THREE.Group(); bg.position.set(bx, 0, zc); bg.rotation.y = ry; G.add(bg);
      for (const k of [-1, 1]) { vbox(bg, k * 1.05 - 0.09, k * 1.05 + 0.09, 0, 2.55, 0.02, 0.2, 0x5a3a1e); vbox(bg, k * 1.05 - 0.13, k * 1.05 + 0.13, 2.55, 2.65, -0.02, 0.24, 0x3e2812); }
      const sp = SPECIES.find((q) => q.id === id);
      raisedSign(bg, sp.name, 2.3, 0.72, { bg: 0xfff8e6, frame: 0x2f7a3a, fg: 0x2f7a3a, side: 0x2a2a2a, depth: 0.16, fw: 0.1, fs: 0.82 }, 0, 2.15, 0.2);
      vbox(bg, -1.05, 1.05, 0.9, 1.72, 0.2, 0.3, 0x5a3a1e); vbox(bg, -0.98, 0.98, 0.96, 1.66, 0.3, 0.34, 0xf4ecd6);
      const pl = linePlate(1.9, 0.5, 'まだつかまえていません', { fg: '#8a8070' }); pl.position.set(0, 1.31, 0.345); bg.add(pl);
      solidW(C, bx - 0.5, bx + 0.5, zc - 1.25, zc + 1.25, 'sign');
      pens[id] = { s, xc, zc, plate: pl, animals: [] };
    }
  }
  fence(H, G, -XI, E[4], XI, E[4]); // 道の先
  // 図鑑の板（右の 4 つ目。道のほうを向く）
  let dexDraw = null;
  { const s = 1, zc = (E[3] + E[4]) / 2, bx = 9.6;
    for (const k of [-1, 1]) { vbox(G, bx - 0.12, bx + 0.12, 0, 3.8, zc + k * 2.6 - 0.12, zc + k * 2.6 + 0.12, 0x3a4a3e); vbox(G, bx - 0.18, bx + 0.18, 3.8, 3.92, zc + k * 2.6 - 0.18, zc + k * 2.6 + 0.18, 0x24382c); }
    vbox(G, bx - 0.08, bx + 0.08, 0.7, 3.3, zc - 2.6, zc + 2.6, 0x3a4a3e);
    for (const [y0, y1] of [[0.62, 0.78], [3.22, 3.38]]) vbox(G, bx - 0.2, bx - 0.08, y0, y1, zc - 2.62, zc + 2.62, 0x5a3a1e);
    for (const k of [-1, 1]) vbox(G, bx - 0.2, bx - 0.08, 0.78, 3.22, zc + k * 2.5 - 0.07, zc + k * 2.5 + 0.07, 0x5a3a1e);
    const cv = document.createElement('canvas'); cv.width = 1024; cv.height = 480; const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8;
    const g2 = cv.getContext('2d');
    dexDraw = (save) => {
      g2.fillStyle = '#fbf6e6'; g2.fillRect(0, 0, 1024, 480); const n = SPECIES.filter((q) => save[q.id]).length;
      g2.fillStyle = '#2f7a3a'; g2.font = '900 64px "BIZ UDPGothic", "Yu Gothic", sans-serif'; g2.textAlign = 'center'; g2.textBaseline = 'middle'; g2.fillText(`つかまえた ${n} / ${SPECIES.length} しゅるい`, 512, 56);
      SPECIES.forEach((q, i) => { const col = i < 4 ? 0 : 1, row = i < 4 ? i : i - 4, x = 40 + col * 500, y = 130 + row * 88, got = save[q.id];
        g2.fillStyle = got ? '#e2f2d6' : '#ece6d4'; g2.fillRect(x, y, 450, 74); g2.strokeStyle = '#5a3a1e'; g2.lineWidth = 4; g2.strokeRect(x + 2, y + 2, 446, 70);
        g2.textAlign = 'left'; g2.fillStyle = got ? '#2a2a2a' : '#9a9080'; g2.font = '900 44px "BIZ UDPGothic", "Yu Gothic", sans-serif'; g2.fillText((got ? '● ' : '○ ') + q.name, x + 18, y + 40);
        g2.textAlign = 'right'; g2.font = '700 32px "BIZ UDPGothic", "Yu Gothic", sans-serif'; g2.fillText(got ? `${got.n} ひき` : 'まだ', x + 432, y + 40); });
      tex.needsUpdate = true; };
    const mp = new THREE.Mesh(new THREE.PlaneGeometry(5.0, 2.35), new THREE.MeshLambertMaterial({ map: tex })); mp.position.set(bx - 0.09, 2.0, zc); mp.rotation.y = -PI / 2; mp.userData.keep = true; G.add(mp);
    raisedSign(G, 'どうぶつ図鑑', 3.6, 0.7, { bg: 0x2f7a3a, frame: 0x1a4a22, fg: 0xffffff, side: 0x123018, depth: 0.14, fw: 0.08, fs: 0.8 }, bx - 0.08, 3.38 + 0.37, zc, -PI / 2); // 板の上の枠にのせる
    solidW(C, bx - 0.5, bx + 0.4, zc - 2.9, zc + 2.9, 'sign');
    for (const z of [zc - 2.0, zc + 2.0]) { vbox(G, 12.4, 13.6, 0, 0.6, z - 0.5, z + 0.5, 0xb5643c); vbox(G, 12.32, 13.68, 0.6, 0.7, z - 0.58, z + 0.58, 0xd8c8b0); for (let k = 0; k < 3; k++) { const b = new THREE.Mesh(new THREE.SphereGeometry(0.26, 8, 6), H.mat([0x4f9a3a, 0x5fae45, 0x4f9a3a][k])); b.position.set(12.6 + k * 0.4, 0.86, z + (k % 2 ? 0.12 : -0.12)); b.castShadow = true; G.add(b); } solidW(C, 12.3, 13.7, z - 0.6, z + 0.6, 'planter'); }
    solidW(C, XI, XO + 0.3, E[4] - 0.3, E[4] + 0.3, 'fence'); solidW(C, XO - 0.3, XO + 0.3, E[4], E[3], 'fence'); }
  solidW(C, -XI, XI, E[4] - 0.3, E[4] + 0.3, 'fence');
  mergeStatic(G);
  // 囲いに動物を入れる（つかまえた時・読みこんだ時）
  const tick = [];
  const fill = (id, by) => {
    const P = pens[id]; if (!P) return;
    P.plate.userData.draw(`${by}さんがつかまえた`, '#1f5a2a');
    if (P.animals.length) return;
    const n = id === 'penguin' ? 2 : 1;
    for (let i = 0; i < n; i++) {
      const a = makeCritter(H, id, i); a.scale.setScalar(id === 'penguin' ? 1 : 1); A.add(a); P.animals.push(a);
      const big = id === 'deer' || id === 'bear', rx = 2.3, rz = big ? 0.95 : 1.2, w = (id === 'seal' ? 0.12 : id === 'crab' ? 0.2 : 0.3) * (i ? -1 : 1), ph = i * PI;
      tick.push((t) => { const q = ph + t * w, x = P.xc + rx * Math.cos(q), z = P.zc + rz * Math.sin(q), dx = -rx * Math.sin(q) * Math.sign(w), dz = rz * Math.cos(q) * Math.sign(w);
        a.position.set(x, 0, z); a.rotation.y = Math.atan2(dx, dz); poseCritter(a, t * 1.0 + i, true); });
    }
  };
  return { pens, fill, tick, dexDraw: (s) => dexDraw && dexDraw(s), C };
}
// 囲いの中の物（動物の歩くだ円からはなれた すみに置く）
function penDeco(H, G, id, s, xc, zc) {
  const { vbox, cyl } = H, cx = s * 13.2, cn = s * 4.7;
  const tuft = (x, z) => { for (let k = 0; k < 6; k++) { const a = k * 2.4, r = k ? 0.2 : 0, h = 0.5 + (k % 3) * 0.16; const c = new THREE.Mesh(new THREE.ConeGeometry(0.11, h, 4), H.mat(k % 2 ? 0x5a9a3a : 0x6db04a)); c.position.set(x + Math.cos(a) * r, h / 2, z + Math.sin(a) * r); c.rotation.set(Math.sin(a) * 0.25, a, Math.cos(a) * 0.25); c.castShadow = true; G.add(c); } };
  const rock = (x, z, r, c = 0x8f8a82) => { const m = new THREE.Mesh(new THREE.DodecahedronGeometry(r, 0), new THREE.MeshLambertMaterial({ color: c, flatShading: true })); m.scale.y = 0.7; m.position.set(x, r * 0.55, z); m.rotation.y = x; m.castShadow = m.receiveShadow = true; G.add(m); };
  const iceBlock = (x, z, w, h) => { vbox(G, x - w / 2, x + w / 2, 0, h, z - w / 2, z + w / 2, 0xbfe3f1); vbox(G, x - w / 2 + 0.08, x + w / 2 - 0.08, h, h + 0.08, z - w / 2 + 0.08, z + w / 2 - 0.08, 0xe6f5fb); };
  const tree = (x, z, h, r) => { cyl(G, 0.22, h, 0x6a4626, x, 0, z, 8); for (const [y, rr, c] of [[h - 0.2, r, 0x4f9a3a], [h + 0.5, r * 0.72, 0x5fae45], [h + 1.05, r * 0.42, 0x6ab84e]]) { const m = new THREE.Mesh(new THREE.CylinderGeometry(rr, rr * 1.05, 0.6, 9), H.mat(c)); m.position.set(x, y, z); m.castShadow = m.receiveShadow = true; G.add(m); } };
  if (id === 'rabbit') { // 小屋（屋根が出る）・草
    const x = cx, z = zc - 2.1; vbox(G, x - 0.7, x + 0.7, 0, 0.9, z - 0.55, z + 0.55, 0xb07a44); vbox(G, x - 0.82, x + 0.82, 0.9, 1.02, z - 0.68, z + 0.68, 0x8a3020); vbox(G, x - 0.6, x + 0.6, 1.02, 1.12, z - 0.5, z + 0.5, 0xa03a28);
    vbox(G, x - 0.3, x + 0.3, 0.05, 0.55, z + 0.55, z + 0.6, 0x3a2414); tuft(cx, zc + 2.2); tuft(cn, zc - 2.2);
  } else if (id === 'squirrel') { tree(cx, zc - 2.0, 2.8, 1.0); { const x = cx, z = zc + 2.2; const b = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.3, 1.3, 9), H.mat(0x6e4a2c)); b.rotation.z = PI / 2; b.position.set(x - s * 0.1, 0.3, z); b.castShadow = true; G.add(b); } tuft(cn, zc + 2.2); }
  else if (id === 'deer') { tree(cx, zc + 2.0, 3.2, 1.2); tuft(cx, zc - 2.2); tuft(cn, zc - 2.2); }
  else if (id === 'crab') { rock(cx, zc - 2.1, 0.55); rock(cx, zc + 2.1, 0.45, 0x9a9590); const p = new THREE.Mesh(new THREE.CylinderGeometry(0.75, 0.75, 0.03, 14), H.mat(0x5aa6d0)); p.position.set(cn, 0.06, zc + 2.0); p.userData.keep = true; G.add(p); }
  else if (id === 'penguin') { iceBlock(cx, zc - 2.0, 1.0, 0.8); iceBlock(cx, zc + 2.1, 0.8, 0.6); iceBlock(cn, zc - 2.2, 0.7, 0.5); }
  else if (id === 'seal') { iceBlock(cx, zc + 2.0, 1.0, 0.5); rock(cx, zc - 2.1, 0.6, 0xa8b4bc); }
  else if (id === 'bear') { iceBlock(cx, zc - 2.0, 1.1, 1.0); iceBlock(cx, zc + 2.1, 0.9, 0.7); rock(cn, zc + 2.2, 0.5, 0xb8c4cc); }
}

// 動物の動き（歩く・はねる）。moving：進んでいる
function poseCritter(a, t, moving) {
  const U = a.userData;
  if (U.kind === 'penguin') { U.body.rotation.z = moving ? Math.sin(t * 7) * 0.12 : 0; U.fl.forEach((f, k) => { f.rotation.z = (k ? -1 : 1) * (moving ? 0.35 : Math.max(0, Math.sin(t * 2)) * 0.3); }); U.head.rotation.y = moving ? 0 : Math.sin(t * 0.9) * 0.5; return; }
  if (U.hop) { const k = moving ? Math.abs(Math.sin(t * 6)) : 0; U.R.position.y = k * 0.28; U.R.rotation.x = moving ? -Math.cos(t * 6) * 0.12 * Math.sign(Math.sin(t * 6)) : 0; if (U.head) U.head.rotation.y = moving ? 0 : Math.sin(t * 1.3) * 0.4; if (U.tail) U.tail.rotation.x = Math.sin(t * 3) * 0.12; return; }
  if (U.kind === 'crab') { U.legs.forEach((l, i) => { l.rotation.x = moving ? Math.sin(t * 12 + i * 1.4) * 0.35 : 0; }); for (const c of [U.clL, U.clR]) if (c) c.rotation.x = Math.sin(t * 2.2) * 0.2 - 0.1; return; }
  if (U.kind === 'seal') { U.R.rotation.x = moving ? Math.sin(t * 4) * 0.06 : 0; U.R.position.y = moving ? Math.abs(Math.sin(t * 4)) * 0.06 : 0; U.head.rotation.x = moving ? 0 : -0.25 + Math.sin(t * 0.8) * 0.12; U.fl.forEach((f, k) => { f.rotation.y = (k ? -1 : 1) * (moving ? Math.sin(t * 4) * 0.4 : 0.2); }); return; }
  const ph = t * (U.kind === 'bear' ? 3.2 : 4.5);
  U.legs.forEach((l, i) => { l.rotation.x = moving ? Math.sin(ph + (i === 0 || i === 3 ? 0 : PI)) * 0.4 : 0; });
  if (U.head) U.head.rotation.y = moving ? 0 : Math.sin(t * 0.7) * 0.35;
  if (U.neck) U.neck.rotation.x = 0.5 + (moving ? Math.sin(ph) * 0.05 : 0);
}

// ---------- 野の動物とつかまえる遊び ----------
function startWild(env, H, ice, annex) {
  const { scene, K, walkable, floorAt, isle, SANDW, solids, anims, noGo } = env;
  const save = loadSave(); save.caught ||= {};
  let me = '見本の村人';
  whoami().then((W) => { if (W && W.villager && W.villager.display) me = W.villager.display; }).catch(() => {});
  // 囲い：前につかまえた種類はもう入れておく
  for (const sp of SPECIES) if (save.caught[sp.id]) annex.fill(sp.id, save.caught[sp.id].by || me);
  annex.dexDraw(save.caught);
  // 場所の決まり（遊びの単位）
  const iceL = (x, z) => { const p = ice.toL(x / K, z / K); return ice.ratio(p.x, p.z); };
  const inNoGo = (x, z) => noGo.some((r) => x > r.x0 && x < r.x1 && z > r.z0 && z < r.z1);
  const trees = solids.filter((s) => s.kind === 'tree');
  const nearTree = (x, z) => trees.some((s) => x > s.x0 - 2.2 && x < s.x1 + 2.2 && z > s.z0 - 2.2 && z < s.z1 + 2.2);
  const flat = (x, z) => floorAt(x, z) < 0.005;
  const REG = {
    land: (x, z) => walkable(x, z) && flat(x, z) && shoreDist(isle, x, z) > SANDW + 0.8 && !inNoGo(x, z),
    tree: (x, z) => walkable(x, z) && flat(x, z) && shoreDist(isle, x, z) > SANDW + 0.8 && !inNoGo(x, z) && nearTree(x, z),
    shore: (x, z) => walkable(x, z) && flat(x, z) && shoreDist(isle, x, z) > 1.0 && shoreDist(isle, x, z) < SANDW - 0.4 && !inNoGo(x, z),
    ice: (x, z) => iceL(x, z) < 0.86 && walkable(x, z),
    iceEdge: (x, z) => { const r = iceL(x, z); return r > 0.6 && r < 0.86 && walkable(x, z); },
  };
  const segOk = (f, ax, az, bx, bz) => { const n = Math.ceil(Math.hypot(bx - ax, bz - az) / 0.25); for (let i = 1; i <= n; i++) { const k = i / n; if (!f(ax + (bx - ax) * k, az + (bz - az) * k)) return false; } return true; };
  const span = Math.max(isle.r, 110);
  const randIn = (f, tries = 600) => { for (let i = 0; i < tries; i++) { const x = (Math.random() * 2 - 1) * span, z = (Math.random() * 2 - 1) * span; if (f(x, z)) return { x, z }; } return null; };
  // 氷の島の動物は島の中から探す（広い島全体から探すと見つけにくい）
  const randIce = (f) => { for (let i = 0; i < 400; i++) { const a = Math.random() * PI * 2, r = Math.random() * ice.R, lx = ice.IX + Math.cos(a) * r, lz = ice.IZ + Math.sin(a) * r, c = Math.cos(ice.C.rot), s = Math.sin(ice.C.rot); const wx = (ice.C.x + lx * c + lz * s) * K, wz = (ice.C.z - lx * s + lz * c) * K; if (f(wx, wz)) return { x: wx, z: wz }; } return null; };
  const G = new THREE.Group(); scene.add(G);
  const animals = [];
  for (const sp of SPECIES) for (let i = 0; i < sp.n; i++) {
    const g = makeCritter(H, sp.id, i); g.scale.setScalar(K); G.add(g);
    const a = { sp, g, i, x: 0, z: 0, yaw: Math.random() * PI * 2, tgt: null, wait: Math.random() * 3, state: 'roam', rad: sp.net * 0.7, h: (g.userData.h || 1.25) * K };
    if (!place(a)) { g.visible = false; a.state = 'gone'; a.back = 5; }
    animals.push(a);
  }
  function place(a, avoid) {
    const f = REG[a.sp.where];
    for (let k = 0; k < 6; k++) { const p = a.sp.where.startsWith('ice') ? randIce(f) : randIn(f); if (!p) return false; if (avoid && Math.hypot(p.x - avoid.x, p.z - avoid.z) < 10) continue; a.x = p.x; a.z = p.z; a.tgt = null; a.wait = 1 + Math.random() * 2; a.g.visible = true; a.g.scale.setScalar(K); a.state = 'roam'; a.g.position.set(a.x, floorAt(a.x, a.z), a.z); return true; }
    return false;
  }
  function pick(a, away) {
    const f = REG[a.sp.where], r = a.sp.roam;
    for (let k = 0; k < 10; k++) {
      let ang = Math.random() * PI * 2; if (away) ang = Math.atan2(a.x - away.x, a.z - away.z) + (Math.random() - 0.5) * 1.2;
      const d = (away ? 1.6 : 0.4) * r + Math.random() * r * 0.8, x = a.x + Math.sin(ang) * d, z = a.z + Math.cos(ang) * d;
      if (f(x, z) && segOk(f, a.x, a.z, x, z)) return { x, z };
    }
    return null;
  }
  // ---------- 画面（ボタン・図鑑・知らせ） ----------
  const stage = document.getElementById('stage');
  const css = document.createElement('style');
  css.textContent = `.crit-btn{position:absolute;left:0;top:0;z-index:4;white-space:nowrap;font:900 15px/1 "BIZ UDPGothic","Yu Gothic",sans-serif;padding:8px 14px;border-radius:18px;border:2px solid #fff;background:linear-gradient(#ffb43a,#f07a1a);color:#fff;box-shadow:0 2px 0 rgba(0,0,0,.25);cursor:pointer;transform:translate(-50%,-100%)}
.crit-dex{position:absolute;left:8px;bottom:8px;z-index:4;white-space:nowrap;font:800 13px/1 "BIZ UDPGothic","Yu Gothic",sans-serif;padding:7px 11px;border-radius:14px;border:0;background:rgba(40,60,44,.82);color:#fff;cursor:pointer}
.crit-toast{position:absolute;left:50%;top:14%;z-index:5;transform:translateX(-50%);white-space:nowrap;font:900 18px/1 "BIZ UDPGothic","Yu Gothic",sans-serif;padding:10px 18px;border-radius:20px;background:rgba(255,255,255,.94);color:#2a2a2a;box-shadow:0 3px 10px rgba(0,0,0,.2);pointer-events:none}
.crit-toast.ok{color:#2f7a3a}.crit-toast.ng{color:#b0442a}
.crit-panel{position:absolute;left:8px;bottom:44px;z-index:5;background:rgba(255,253,246,.97);border-radius:12px;padding:8px 10px;box-shadow:0 3px 12px rgba(0,0,0,.25);font:700 13px/1.5 "BIZ UDPGothic","Yu Gothic",sans-serif;color:#2a2a2a;min-width:190px}
.crit-warp{position:absolute;left:50%;bottom:14px;z-index:4;transform:translateX(-50%);white-space:nowrap;font:900 15px/1 "BIZ UDPGothic","Yu Gothic",sans-serif;padding:9px 16px;border-radius:18px;border:2px solid #fff;background:linear-gradient(#5ab8e8,#2a7ab8);color:#fff;box-shadow:0 2px 0 rgba(0,0,0,.25);cursor:pointer}
.crit-fade{position:absolute;inset:0;z-index:6;background:#fff;opacity:0;pointer-events:none;transition:opacity .25s}
.crit-panel b{display:block;white-space:nowrap;margin-bottom:2px;color:#2f7a3a}.crit-panel div{white-space:nowrap;display:flex;justify-content:space-between;gap:12px}.crit-panel .no{color:#a09a8a}`;
  document.head.append(css);
  const btn = document.createElement('button'); btn.type = 'button'; btn.className = 'crit-btn'; btn.textContent = 'つかまえる'; btn.hidden = true;
  const dex = document.createElement('button'); dex.type = 'button'; dex.className = 'crit-dex'; dex.hidden = true;
  const panel = document.createElement('div'); panel.className = 'crit-panel'; panel.hidden = true;
  const toast = document.createElement('div'); toast.className = 'crit-toast'; toast.hidden = true;
  const wbtn = document.createElement('button'); wbtn.type = 'button'; wbtn.className = 'crit-warp'; wbtn.hidden = true;
  const fade = document.createElement('div'); fade.className = 'crit-fade';
  if (stage) stage.append(btn, dex, panel, toast, wbtn, fade);
  // ワープ（テスト）：橋の代わり。T 字の上と氷の島の岸で出る
  let wnear = null;
  const doWarp = (w) => { const Hh = hero(); if (!Hh || !w) return; fade.style.opacity = '1';
    setTimeout(() => { const P = window.PLAY, x = w.to.x * K, z = w.to.z * K, dx = x - Hh.ch.position.x, dz = z - Hh.ch.position.z;
      Hh.path = []; Hh.turnTo = null; Hh.ch.position.set(x, floorAt(x, z), z); Hh.yaw = w.yaw; Hh.ch.rotation.y = w.yaw;
      if (P && P.controls) { P.controls.target.x += dx; P.controls.target.z += dz; P.camera.position.x += dx; P.camera.position.z += dz; P.controls.update(); }
      fade.style.opacity = '0'; }, 260); };
  wbtn.onclick = () => doWarp(wnear);
  const count = () => SPECIES.filter((q) => save.caught[q.id]).length;
  const dexUi = () => { dex.textContent = `図鑑 ${count()}/${SPECIES.length}`; panel.innerHTML = `<b>どうぶつ図鑑 ${count()}/${SPECIES.length}</b>` + SPECIES.map((q) => { const c = save.caught[q.id]; return `<div class="${c ? '' : 'no'}"><span>${c ? '●' : '○'} ${q.name}</span><span>${c ? c.n + ' ひき' : 'まだ'}</span></div>`; }).join(''); };
  dexUi();
  dex.onclick = () => { panel.hidden = !panel.hidden; };
  let toastT = 0;
  const say = (t, cls) => { toast.textContent = t; toast.className = 'crit-toast ' + (cls || ''); toast.hidden = false; clearTimeout(toastT); if (!window.CRIT_HOLD) toastT = setTimeout(() => { toast.hidden = true; }, 2600); }; // CRIT_HOLD：撮影の時は消さない
  // ---------- 網 ----------
  const net = new THREE.Group(); net.visible = false; scene.add(net);
  const hoop = new THREE.Mesh(new THREE.TorusGeometry(1, 0.05, 6, 28), new THREE.MeshLambertMaterial({ color: 0x8a5a32 })); hoop.rotation.x = PI / 2; net.add(hoop);
  const ncv = document.createElement('canvas'); ncv.width = ncv.height = 32; { const g = ncv.getContext('2d'); g.fillStyle = '#ffffff'; g.fillRect(0, 0, 32, 3); g.fillRect(0, 0, 3, 32); }
  const ntex = new THREE.CanvasTexture(ncv); ntex.wrapS = ntex.wrapT = THREE.RepeatWrapping; ntex.repeat.set(14, 5);
  const dome = new THREE.Mesh(new THREE.SphereGeometry(1, 22, 10, 0, PI * 2, 0, PI / 2), new THREE.MeshLambertMaterial({ map: ntex, transparent: true, alphaTest: 0.35, side: THREE.DoubleSide })); net.add(dome);
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 1, 6), new THREE.MeshLambertMaterial({ color: 0xa57444 })); pole.visible = false; scene.add(pole);
  const sparks = []; const sparkM = new THREE.MeshBasicMaterial({ color: 0xffe066 });
  const _h = new THREE.Vector3(), _r = new THREE.Vector3(), _d = new THREE.Vector3(), _UP = new THREE.Vector3(0, 1, 0), _p = new THREE.Vector3();
  const stretch = (m, a, b) => { _d.subVectors(b, a); const l = _d.length(); m.position.copy(a).addScaledVector(_d, 0.5); m.scale.set(1, l, 1); m.quaternion.setFromUnitVectors(_UP, _d.normalize()); };
  let cat = null, near = null, lastFrame = 0, last = null;
  const hero = () => { const P = window.PLAY; return P && P.H && P.H.ch && P.H.ch.parent === scene ? P.H : null; };
  btn.onclick = () => { if (near && !cat) begin(near); };
  function begin(a, force) {
    const Hh = hero(); if (!Hh) return;
    Hh.path = []; Hh.mode = 'idle'; Hh.turnTo = Math.atan2(a.x - Hh.ch.position.x, a.z - Hh.ch.position.z);
    const ok = force != null ? force : Math.random() < a.sp.p;
    cat = { a, t0: null, ok, home: { x: Hh.ch.position.x, z: Hh.ch.position.z } }; a.state = 'held'; btn.hidden = true;
    const rN = a.sp.net, hN = Math.max(rN * 0.9, a.h * 1.25); net.scale.set(rN, 1, rN); dome.scale.set(1, hN, 1);
  }
  function finish(t) {
    const a = cat.a; net.visible = false; pole.visible = false;
    if (cat.ok) {
      const c = (save.caught[a.sp.id] ||= { n: 0, by: me, at: Date.now() }); c.n++; c.by = c.by || me; putSave(save);
      annex.fill(a.sp.id, c.by); annex.dexDraw(save.caught); dexUi();
      say(`${a.sp.name}をつかまえた！ 動物園に入りました（図鑑 ${count()}/${SPECIES.length}）`, 'ok');
      a.g.visible = false; a.state = 'gone'; a.back = t + 18;
    } else { say(`${a.sp.name}に逃げられた…`, 'ng'); }
    const Hh = hero(); if (Hh) { const P = Hh.ch.userData.parts; P.rarm.rotation.set(0, 0, 0); }
    cat = null;
  }
  // ---------- 毎コマ ----------
  anims.push((t) => {
    const dt = last == null ? 0.016 : Math.min(0.05, Math.max(0, t - last)); last = t; lastFrame = performance.now();
    const Hh = hero(), hp = Hh && Hh.ch.position;
    // 動物を動かす
    for (const a of animals) {
      if (a.state === 'gone') { if (t > (a.back || 0)) place(a, hp); continue; }
      if (a.state === 'held') { poseCritter(a.g, t, false); continue; }
      const fleeing = a.state === 'flee';
      const close = hp && !fleeing && Math.hypot(hp.x - a.x, hp.z - a.z) < 3.4;
      let moving = false;
      if (close && !cat) { a.tgt = null; const want = Math.atan2(hp.x - a.x, hp.z - a.z), d = angD(a.yaw, want); if (Math.abs(d) > 0.6) a.yaw += Math.sign(d) * Math.min(Math.abs(d) - 0.6, 2.5 * dt); } // 止まって、村人のほうを少し見る
      else {
        if (!a.tgt) { a.wait -= dt; if (a.wait <= 0) { a.tgt = pick(a); a.wait = 1.5 + Math.random() * 3.5; if (!a.tgt) a.wait = 1; } }
        if (a.tgt) {
          const dx = a.tgt.x - a.x, dz = a.tgt.z - a.z, d = Math.hypot(dx, dz);
          if (d < 0.06) { a.tgt = null; if (fleeing) a.state = 'roam'; }
          else { const want = Math.atan2(dx, dz), df = angD(a.yaw, want); a.yaw += Math.sign(df) * Math.min(Math.abs(df), (fleeing ? 9 : 3.5) * dt);
            if (Math.abs(df) < 0.3) { const s = Math.min(d, a.sp.speed * (fleeing ? 3.2 : 1) * dt), nx = a.x + Math.sin(a.yaw) * s, nz = a.z + Math.cos(a.yaw) * s;
              if (REG[a.sp.where](nx, nz)) { a.x = nx; a.z = nz; moving = true; } else { a.tgt = null; if (fleeing) a.state = 'roam'; } } }
        }
      }
      a.g.position.set(a.x, floorAt(a.x, a.z), a.z); a.g.rotation.y = a.yaw; poseCritter(a.g, t * (fleeing ? 1.8 : 1) + a.i, moving);
    }
    // つかまえる演出：向く → 網をふり上げる → ふり下ろす → かぶせる（つかまえる／逃げる） → もどす
    if (cat && Hh) {
      if (Hh.path.length) { net.visible = false; pole.visible = false; cat.a.state = 'roam'; cat = null; } // 歩き出したらやめる
      else {
        if (cat.t0 == null && Hh.turnTo == null) cat.t0 = t;
        const a = cat.a, k = cat.t0 == null ? -1 : t - cat.t0, P = Hh.ch.userData.parts;
        if (k >= 0) {
          const fy = Math.sin(Hh.yaw), fz = Math.cos(Hh.yaw), ground = floorAt(a.x, a.z);
          let ax = 0; if (k < 0.4) ax = -2.7 * ease(k / 0.4); else if (k < 0.65) ax = -2.7 + 1.9 * ease((k - 0.4) / 0.25); else if (k < 1.7) ax = -0.8; else ax = -0.8 * (1 - ease((k - 1.7) / 0.35));
          P.rarm.rotation.set(ax, 0, 0.12); P.hand.position.x = 0;
          Hh.ch.updateMatrixWorld(true); // 描く前に腕の行列を作り直す（onBeforeRender は行列更新のあとなので、しないと腕が前のコマの形で描かれて柄が手から離れる）
          P.hand.getWorldPosition(_h);
          const up = _p.set(hp.x - fy * 0.3, Hh.ch.position.y + 3.3, hp.z - fz * 0.3), land = _r.set(a.x, ground + 0.03, a.z);
          let tilt = 0;
          if (k < 0.4) { net.position.lerpVectors(_h, up, ease(k / 0.4)); tilt = -0.6; }
          else if (k < 0.65) { const q = ease((k - 0.4) / 0.25); net.position.lerpVectors(up, land, q); net.position.y += Math.sin(q * PI) * 0.6; tilt = -0.6 + 0.6 * q; }
          else if (k < 1.7) net.position.copy(land);
          else { const q = ease((k - 1.7) / 0.35); net.position.lerpVectors(land, _h, q); tilt = -0.5 * q; }
          net.rotation.set(0, Hh.yaw, 0); net.rotateX(tilt); net.visible = k < 2.05;
          // 柄：手から輪の手前のふちへ
          _p.set(-fy, 0, -fz).multiplyScalar(a.sp.net).add(net.position); pole.visible = net.visible; if (pole.visible) stretch(pole, _h, _p);
          if (cat.ok) { if (k > 0.75) { const q = Math.min(1, (k - 0.75) / 0.6); a.g.scale.setScalar(K * (1 - ease(q))); if (q >= 1) a.g.visible = false; }
            if (k > 1.1 && !cat.spark) { cat.spark = true; for (let i = 0; i < 8; i++) { const m = new THREE.Mesh(new THREE.OctahedronGeometry(0.09, 0), sparkM); m.position.set(a.x, ground + 0.4, a.z); scene.add(m); sparks.push({ m, vx: Math.cos(i * 0.785) * 1.2, vz: Math.sin(i * 0.785) * 1.2, vy: 2.2, t0: t }); } } }
          else if (k > 0.45 && a.state === 'held') { a.state = 'flee'; a.tgt = pick(a, hp) || pick(a); if (!a.tgt) a.state = 'roam'; } // 網が届く前に逃げる
          if (k >= 2.05) finish(t);
        }
      }
    }
    for (let i = sparks.length - 1; i >= 0; i--) { const s = sparks[i], q = t - s.t0; s.m.position.x += s.vx * dt; s.m.position.z += s.vz * dt; s.vy -= 6 * dt; s.m.position.y += s.vy * dt; s.m.rotation.y += dt * 6; if (q > 0.9) { scene.remove(s.m); sparks.splice(i, 1); } }
    // 近くの動物に「つかまえる」
    near = null;
    if (Hh && !cat && !Hh.path.length) { let best = 3.0; for (const a of animals) { if (a.state !== 'roam' || !a.g.visible) continue; const d = Math.hypot(hp.x - a.x, hp.z - a.z) - a.rad; if (d < best) { best = d; near = a; } } }
    const P = window.PLAY, cam = P && P.camera;
    if (near && cam && stage) { _p.set(near.x, near.g.position.y + near.h + 0.35, near.z).project(cam); const r = stage.getBoundingClientRect();
      btn.hidden = _p.z > 1; btn.style.left = ((_p.x * 0.5 + 0.5) * r.width) + 'px'; btn.style.top = ((-_p.y * 0.5 + 0.5) * r.height) + 'px'; } else btn.hidden = true;
    dex.hidden = !Hh;
    wnear = null; if (Hh && !cat && !Hh.path.length) for (const w of ice.warp) if (Math.hypot(hp.x - w.at.x * K, hp.z - w.at.z * K) < 2.4) wnear = w;
    wbtn.hidden = !wnear; if (wnear) wbtn.textContent = wnear.label;
    for (const f of annex.tick) f(t);
  });
  // 村の場面を描いていない時（ほかのタブ）は、ボタン・図鑑を隠す
  setInterval(() => { if (performance.now() - lastFrame > 400) { btn.hidden = true; dex.hidden = true; panel.hidden = true; wbtn.hidden = true; } }, 300);
  const api = { animals, save, SPECIES, REG, annex, warp: ice.warp, doWarp, near: () => near, begin: (a, f) => begin(a, f), say, dexUi, panel, btn };
  if (typeof window !== 'undefined') window.CRIT = api; // 確かめ用
  return api;
}

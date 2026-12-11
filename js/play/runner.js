// 島ダッシュ（ゲーセン・テスト。12/11 本人）：5 本の道を、自分の村人（自分のスキンの 3D。js/character.js）が奥へ走る。
//   左右のスワイプ（1 回で 1 本）・矢印キー（PC はボタンも）で道を移り、岩・丸太・柵をよける。ぶつかると速さが落ちる（止まらない。すぐもどる）。
//   岩の並びは、続けて左右に動かないとよけられない形（ジグザグ・片側へ寄せる・大きく移る）。どの列にも、前の列から間に合う あいた道が必ずある。
//   30 秒の時間制。拾う物は時計（+2 秒）と星（+50 点）。スコア＝走った m ＋ 時計 × 20 ＋ 星 × 50。終わったら結果とベスト（この端末）を出す。
//   もらえる島コインは走った距離で決める（12 m で 1 枚。受け口の決まり・1 回と 1 日の上限はそのまま。受け口へは終わりに 1 回だけ）。
//   酔わないように：道の点線はなし・床はほぼ無地でゆっくり流す（速さの感じは横の木・柵で出す）。画面はゆらさない。
//   軽く：木・しげみ・杭は InstancedMesh（それぞれ 1 回で描く）、障害物・時計は 1 つの形にまとめて使い回す。影の地図は村人だけ・512（障害物は足もとのぼかした丸を 1 つの InstancedMesh で）。毎コマ new しない。
//   村人はいつも進む向きを向く（奥へ走る時は背中がこちら。道を移る時は移る方へ少しだけ向く。横向き・後ろ向きでは走らない）。
//   世界の方が手前へ流れ、村人は z=0 にいる。物は地面に置く（すき間なし）。ぶつかった物は横へはじけて消える（村人にめり込まない）。
import * as THREE from 'three';
import { makeHero } from './hero.js';
import { animate } from '../character.js';
import { sfx, sfxUnlock, sfxPreload } from './arcsfx.js';
import { icon } from '../icons.js';

const LANES = 2, LANE = 1.3, SPAWN_Z = -56, KILL_Z = 14, PASS_Z = 0.9, SIDE_SPAN = 66; // 道は -2〜2 の 5 本。PASS_Z：道の物は村人の背中をこえたら消す
const SFX = ['arc-insert', 'arc-tick', 'arc-miss', 'arc-stop', 'arc-small'];

const M = {};
const mat = (c, o = {}) => (M[[c, o.f, o.v].join('_')] ||= new THREE.MeshLambertMaterial({ color: c, flatShading: !!o.f, vertexColors: !!o.v }));
// いくつかの形を 1 つにまとめる（色は頂点の色。描くのは 1 回）
function part(geo, color, { p = [0, 0, 0], r = [0, 0, 0], s = [1, 1, 1] } = {}) {
  const g = geo.index ? geo.toNonIndexed() : geo.clone(); g.deleteAttribute('uv');
  g.applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3(...p), new THREE.Quaternion().setFromEuler(new THREE.Euler(...r)), new THREE.Vector3(...s)));
  const c = new THREE.Color(color), n = g.attributes.position.count, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) { a[i * 3] = c.r; a[i * 3 + 1] = c.g; a[i * 3 + 2] = c.b; }
  g.setAttribute('color', new THREE.BufferAttribute(a, 3)); return g;
}
function merge(parts) {
  const out = new THREE.BufferGeometry(); for (const k of ['position', 'normal', 'color']) { const n = parts.reduce((s, g) => s + g.attributes[k].array.length, 0), a = new Float32Array(n); let o = 0; for (const g of parts) { a.set(g.attributes[k].array, o); o += g.attributes[k].array.length; } out.setAttribute(k, new THREE.BufferAttribute(a, 3)); }
  out.computeBoundingSphere(); return out;
}
// 道・草の絵（その場で描く。くり返して貼り、走った分だけずらす）
function canvasTex(w, h, draw, rx, ry) {
  const cv = document.createElement('canvas'); cv.width = w; cv.height = h; draw(cv.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(cv); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(rx, ry); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}
// ゆるい色むら（大きくぼかした丸。細かい粒は遠くでチカチカするので使わない。12/11 本人「酔いそう」）
const blotch = (g, w, h, n, col, a) => { for (let i = 0; i < n; i++) { const x = Math.random() * w, y = Math.random() * h, r = (0.2 + Math.random() * 0.25) * w; for (const dy of [-h, 0, h]) for (const dx of [-w, 0, w]) { const gr = g.createRadialGradient(x + dx, y + dy, 0, x + dx, y + dy, r); gr.addColorStop(0, `rgba(${col},${a})`); gr.addColorStop(1, `rgba(${col},0)`); g.fillStyle = gr; g.fillRect(0, 0, w, h); } } };

export function runnerGame(A) {
  const scene = new THREE.Scene(); const SKY = 0xbfe6f7;
  scene.background = new THREE.Color(SKY); scene.fog = new THREE.Fog(SKY, 30, 82); // カメラが遠めなので霧も遠く
  scene.add(new THREE.HemisphereLight(0xffffff, 0x7a9a58, 1.5));
  const sun = new THREE.DirectionalLight(0xfff2dc, 2.1); sun.position.set(5, 11, 6); sun.castShadow = true;
  sun.shadow.mapSize.set(512, 512); Object.assign(sun.shadow.camera, { left: -6, right: 6, top: 10, bottom: -10, near: 1, far: 40 }); sun.shadow.bias = -0.0008; sun.shadow.normalBias = 0.03;
  sun.target.position.set(0, 0, -6); scene.add(sun, sun.target);

  // ---------- 地面：5 本の道（ほぼ無地。道ごとにごく うすく色を変える）・両わきの草・木のふち ----------
  const W3 = LANE * (LANES * 2 + 1) + 0.5;
  const pathTex = canvasTex(256, 128, (g, w, h) => {
    const ux = (x) => (0.5 + x / W3) * w;
    g.fillStyle = '#dcbc82'; g.fillRect(0, 0, w, h);
    g.fillStyle = '#e4c790'; for (let l = -LANES; l <= LANES; l += 2) g.fillRect(ux(l * LANE - LANE / 2), 0, ux(LANE) - ux(0), h); // 道のちがいがわかるくらい（線は引かない）
    blotch(g, w, h, 5, '160,120,60', 0.07); blotch(g, w, h, 4, '255,240,210', 0.08);
  }, 1, 110 / 32);
  const path = new THREE.Mesh(new THREE.PlaneGeometry(W3, 110), new THREE.MeshLambertMaterial({ map: pathTex }));
  path.rotation.x = -Math.PI / 2; path.position.set(0, 0.002, -40); path.receiveShadow = true; scene.add(path);
  const grassTex = canvasTex(128, 128, (g, w, h) => { g.fillStyle = '#6cbf4a'; g.fillRect(0, 0, w, h); blotch(g, w, h, 5, '60,130,40', 0.12); blotch(g, w, h, 4, '150,220,110', 0.1); }, 4, 8);
  const grass = new THREE.Mesh(new THREE.PlaneGeometry(80, 110), new THREE.MeshLambertMaterial({ map: grassTex }));
  grass.rotation.x = -Math.PI / 2; grass.position.set(0, 0, -40); grass.receiveShadow = true; scene.add(grass);
  for (const s of [-1, 1]) { // 道のふちの丸太（道に沿って長い。地面の上に半分出す）
    const c = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.13, 110, 8), mat(0x9a6a3c));
    c.rotation.x = Math.PI / 2; c.position.set(s * (W3 / 2 + 0.1), 0.06, -40); scene.add(c);
  }
  // 両わきの木・しげみ・杭：InstancedMesh（流れて手前で消えたら奥へもどす）
  const L1 = 0x3f9a3a, L2 = 0x58b346, L3 = 0x2f7f34, TR = 0x8a5a32;
  const treeGeo = merge([part(new THREE.CylinderGeometry(0.16, 0.22, 2, 6), TR, { p: [0, 1, 0] }),
    ...[[0, 2.5, 0, 0.95, L1], [0.5, 2.15, 0.2, 0.62, L2], [-0.45, 2.25, -0.15, 0.66, L2], [0.05, 3.15, 0, 0.6, L1]].map(([x, y, z, r, c]) => part(new THREE.IcosahedronGeometry(r, 0), c, { p: [x, y, z] }))]);
  const bushGeo = merge([[0, 0, 0.55], [0.45, 0.1, 0.4], [-0.4, -0.05, 0.42]].map(([x, z, r]) => part(new THREE.IcosahedronGeometry(r, 0), L3, { p: [x, r * 0.75, z], s: [1, 0.85, 1] })));
  const postGeo = merge([part(new THREE.BoxGeometry(0.14, 0.7, 0.14), 0xa86e38, { p: [0, 0.35, 0] }), part(new THREE.ConeGeometry(0.1, 0.12, 4), 0xa86e38, { p: [0, 0.76, 0], r: [0, Math.PI / 4, 0] })]);
  const VMAT = mat(0xffffff, { f: 1, v: 1 });
  const dummy = new THREE.Object3D();
  const sideSet = (geo, n, place) => {
    const im = new THREE.InstancedMesh(geo, VMAT, n); im.frustumCulled = false; scene.add(im);
    const it = Array.from({ length: n }, (_, i) => place(i));
    const put = (i) => { const o = it[i]; dummy.position.set(o.x, 0, o.z); dummy.rotation.set(0, o.ry, 0); dummy.scale.setScalar(o.k); dummy.updateMatrix(); im.setMatrixAt(i, dummy.matrix); };
    it.forEach((_, i) => put(i)); im.instanceMatrix.needsUpdate = true;
    return { im, it, put };
  };
  const sides = [
    sideSet(treeGeo, 16, (i) => ({ x: (i % 2 ? 1 : -1) * (W3 / 2 + 2 + Math.random() * 6), z: -i * (SIDE_SPAN / 16) + 6, ry: Math.random() * 6.28, k: 0.85 + Math.random() * 0.35 })),
    sideSet(bushGeo, 8, (i) => ({ x: (i % 2 ? -1 : 1) * (W3 / 2 + 1.3 + Math.random() * 3), z: -i * (SIDE_SPAN / 8) + 2, ry: Math.random() * 6.28, k: 0.9 + Math.random() * 0.3 })),
    sideSet(postGeo, 22, (i) => ({ x: (i % 2 ? 1 : -1) * (W3 / 2 + 0.55), z: -(i >> 1) * (SIDE_SPAN / 11) + 6, ry: 0, k: 1 })), // 6 m おき：細かく流れてチカチカしないように
  ];

  // ---------- 自分の村人 ----------
  const v = (typeof window !== 'undefined' && window.PLAY && window.PLAY.v) || { key: 'sample', skin: 7 };
  const hero = makeHero(v), ch = hero.ch; scene.add(ch); ch.position.set(0, 0, 0); ch.rotation.y = Math.PI;
  // 12/11 粗：スキンの上着の層（半とうめいの点がある）が透けて、胴と腕がにじんだ箱に見えた → 切り抜きだけにして不透明に（この画面の村人だけ）
  ch.traverse((o) => {
    if (!o.isMesh) return; o.castShadow = true;
    const fix = (m) => { if (!m || !m.transparent) return m; const c = m.clone(); c.transparent = false; c.opacity = 1; c.depthWrite = true; c.alphaTest = Math.max(0.5, m.alphaTest || 0); return c; };
    o.material = Array.isArray(o.material) ? o.material.map(fix) : fix(o.material);
  });

  // ---------- 障害物と時計（形は 1 つにまとめ、使い終わった物は取っておいて使い回す） ----------
  const GEO = {
    rock: merge([part(new THREE.IcosahedronGeometry(0.55, 1), 0x8f8b84, { p: [0, 0.55 * 0.78 * 0.92, 0], s: [1.05, 0.78, 0.9] }), part(new THREE.IcosahedronGeometry(0.55, 0), 0x76726c, { p: [0.3, 0.55 * 0.3 * 0.92, 0.42], s: [0.38, 0.3, 0.36] })]),
    log: merge([part(new THREE.CylinderGeometry(0.32, 0.32, 1.15, 12), 0x8a5a32, { p: [0, 0.32, 0], r: [0, 0, Math.PI / 2] }), ...[-1, 1].map((s) => part(new THREE.CircleGeometry(0.3, 12), 0xe0b878, { p: [s * 0.576, 0.32, 0], r: [0, s * Math.PI / 2, 0] })), part(new THREE.CylinderGeometry(0.06, 0.08, 0.28, 6), 0x8a5a32, { p: [0.25, 0.62, 0], r: [0, 0, -0.4] })]),
    fence: merge([...[-1, 1].flatMap((s) => [part(new THREE.BoxGeometry(0.13, 0.95, 0.13), 0xa86e38, { p: [s * 0.5, 0.475, 0] }), part(new THREE.ConeGeometry(0.1, 0.12, 4), 0xa86e38, { p: [s * 0.5, 1.01, 0], r: [0, Math.PI / 4, 0] })]), ...[0.38, 0.74].map((y) => part(new THREE.BoxGeometry(1.2, 0.12, 0.09), 0xc8894a, { p: [0, y, 0] }))]),
    clock: merge([part(new THREE.CylinderGeometry(0.34, 0.34, 0.12, 20), 0xe8423a, { r: [Math.PI / 2, 0, 0] }), ...[1, -1].flatMap((s) => [part(new THREE.CircleGeometry(0.28, 20), 0xfffaf0, { p: [0, 0, s * 0.061], r: [0, s < 0 ? Math.PI : 0, 0] }), part(new THREE.BoxGeometry(0.04, 0.2, 0.02), 0x333333, { p: [0, 0.09, s * 0.072] }), part(new THREE.BoxGeometry(0.04, 0.14, 0.02), 0x333333, { p: [0.06, 0, s * 0.072], r: [0, 0, -Math.PI / 2] })]), ...[-1, 1].map((s) => part(new THREE.SphereGeometry(0.1, 8, 6), 0xe8423a, { p: [s * 0.2, 0.3, 0] }))]),
  };
  // 星（拾うと +50 点）：金の五角の星に厚み（表と裏をふくらませた形）
  {
    const pts = []; for (let i = 0; i < 10; i++) { const a = Math.PI / 2 + (i * Math.PI) / 5, r = i % 2 ? 0.17 : 0.4; pts.push(new THREE.Vector2(Math.cos(a) * r, Math.sin(a) * r)); }
    const star = new THREE.ExtrudeGeometry(new THREE.Shape(pts), { depth: 0.1, bevelEnabled: true, bevelThickness: 0.06, bevelSize: 0.05, bevelSegments: 1 }); star.translate(0, 0, -0.05);
    GEO.star = merge([part(star, 0xffc928), part(new THREE.SphereGeometry(0.08, 8, 6), 0xfff3b0, { p: [0, 0, 0.13], s: [1, 1, 0.4] })]);
  }
  const SIZE = { rock: { d: 1.0, w: 0.9 }, log: { d: 0.66, w: 0.75 }, fence: { d: 0.3, w: 0.8 }, clock: { d: 0.5, w: 1.0 }, star: { d: 0.5, w: 1.0 } };
  const pool = { rock: [], log: [], fence: [], clock: [], star: [] };
  const ITEM = { clock: 1, star: 1 };
  // 足もとの影：障害物の影は日の影（影の地図）を使わず、真下にぼかした丸を置く（12/11 本人「岩の影が動いてる」。影の地図が粗く、流れると影がずれて動いて見えた）。
  //   丸は 1 つの InstancedMesh で、物といっしょに動く（1 回で描く）
  const BLOB = { rock: [1.25, 1.05], log: [1.35, 0.85], fence: [1.45, 0.5] };
  const blobTex = canvasTex(64, 64, (g, w, h) => { const gr = g.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2); gr.addColorStop(0, 'rgba(40,30,15,.55)'); gr.addColorStop(0.6, 'rgba(40,30,15,.3)'); gr.addColorStop(1, 'rgba(40,30,15,0)'); g.fillStyle = gr; g.fillRect(0, 0, w, h); }, 1, 1);
  blobTex.wrapS = blobTex.wrapT = THREE.ClampToEdgeWrapping;
  const blobGeo = new THREE.PlaneGeometry(1, 1); blobGeo.rotateX(-Math.PI / 2);
  const BLOBS = 64, blobs = new THREE.InstancedMesh(blobGeo, new THREE.MeshBasicMaterial({ map: blobTex, transparent: true, depthWrite: false, fog: true }), BLOBS);
  blobs.frustumCulled = false; blobs.renderOrder = 1; blobs.count = 0; scene.add(blobs);
  function take(kind) {
    const o = pool[kind].pop() || (() => { const m = new THREE.Mesh(GEO[kind], VMAT); return { g: m, kind, ...SIZE[kind] }; })();
    o.flyT = null; o.g.scale.setScalar(1); o.g.rotation.set(0, kind === 'rock' ? Math.random() * 3 : 0, 0); o.g.position.y = ITEM[kind] ? 0.82 : 0; return o;
  }
  const objs = [];
  const add = (o, lane, z) => { o.lane = lane; o.x = lane * LANE; o.z = z; o.g.position.x = o.x; o.g.position.z = z; scene.add(o.g); objs.push(o); return o; };
  const drop = (i) => { const o = objs[i]; scene.remove(o.g); pool[o.kind].push(o); objs.splice(i, 1); };
  const clearObjs = () => { for (let i = objs.length - 1; i >= 0; i--) drop(i); };
  // 並び：あいた道（safe）を、型（ジグザグ・片側へ寄せる・大きく移る）で列ごとに動かす。ほかの道はほぼふさぐ
  const clampL = (l) => Math.max(-LANES, Math.min(LANES, l));
  function nextSafe() {
    const P = S.pat;
    if (P.left <= 0) { const r = Math.random(), early = S.sec < 5; Object.assign(P, early ? { type: 'slide', left: 3 } : r < 0.4 ? { type: 'zig', left: 4 + (Math.random() * 3 | 0) } : r < 0.75 ? { type: 'slide', left: 4 + (Math.random() * 3 | 0) } : { type: 'jump', left: 2 }); P.dir = Math.random() < 0.5 ? -1 : 1; }
    P.left--; let n = S.safe;
    if (P.type === 'zig') { n = S.safe + P.dir * 2; if (Math.abs(n) > LANES) n = S.safe + P.dir; P.dir = -P.dir; }
    else if (P.type === 'slide') { if (Math.abs(S.safe + P.dir) > LANES) P.dir = -P.dir; n = S.safe + P.dir; }
    else n = S.safe <= 0 ? LANES - (Math.random() * 2 | 0) : -LANES + (Math.random() * 2 | 0); // 大きく反対側へ
    return clampL(n);
  }
  // 列の間（m）：前の列から k 本移るのに、いまの速さで (0.45 ＋ 0.27k) 秒 ＋ 少し
  //   12/11 本人「間隔狭めていい」→ 0.45＋0.27k＋2.5（最小 9）から 0.36＋0.22k＋1.5（最小 6.5）へ
  const gapFor = (k) => Math.max(6.5, target() * (0.36 + 0.22 * k) + 1.5);
  function spawnRow(z) {
    const safe = S.pend.safe, extra = Math.random() < Math.max(0.15, 0.55 - S.sec / 50) ? clampL(safe + (Math.random() < 0.5 ? -2 : 2)) : null; // ときどき もう 1 本あける（はじめは多め）
    for (let l = -LANES; l <= LANES; l++) if (l !== safe && l !== extra) { const r = Math.random(); add(take(r < 0.6 ? 'rock' : r < 0.8 ? 'log' : 'fence'), l, z); }
    const r2 = Math.random();
    if (r2 < 0.1) add(take('clock'), safe, z); // 12/11 本人「時計多すぎ」→ 0.28 から 0.1 へ // 時計はあいた道に（うまくよけるともらえる）
    else if (r2 < 0.5) add(take('star'), extra != null && Math.random() < 0.6 ? extra : safe, z); // 星は、もう 1 本あいた道（遠回り）に置くことが多い
    S.safe = safe; const n = nextSafe(); S.pend = { safe: n, k: Math.abs(n - safe) }; S.nextRow = gapFor(S.pend.k);
  }

  // ---------- 状態 ----------
  const TIME = 30, CLOCK_ADD = 2, CLOCK_PT = 20, STAR_PT = 50, M_PER_COIN = 12, BEST_KEY = 'arcade.runner.best';
  const S = { st: 'idle', dist: 0, sec: 0, left: TIME, clocks: 0, stars: 0, speed: 0, lane: 0, x: 0, vx: 0, yaw: Math.PI, nextRow: 0, hitT: -9, t: 0, res: null, safe: 0, pend: { safe: 0, k: 0 }, pat: { left: 0 } };
  const score = () => Math.floor(S.dist) + S.clocks * CLOCK_PT + S.stars * STAR_PT;
  let best = 0; const bestGet = () => { try { const n = Number(localStorage.getItem(BEST_KEY)); best = Number.isFinite(n) && n > 0 ? Math.floor(n) : 0; } catch (e) { best = 0; } return best; };
  bestGet();
  // 速さ：時間がたつほど上がる（30 秒で約 1.9 倍、時計でのびた分も 2 倍まで）。いちばん速くても 1 秒 16 m（受け口の maxSpeed と同じ）
  const BASE = 8, MULT_MAX = 2, mult = () => Math.min(MULT_MAX, 1 + (0.9 * S.sec) / TIME);
  const target = () => BASE * mult();
  function reset() {
    clearObjs(); Object.assign(S, { dist: 0, sec: 0, left: TIME, clocks: 0, stars: 0, speed: 0, lane: 0, x: 0, vx: 0, yaw: Math.PI, hitT: -9, safe: 0, pend: { safe: 0, k: 0 }, pat: { left: 0 } }); ch.position.x = 0;
    let z = -24; while (z > SPAWN_Z) { spawnRow(z); z -= S.nextRow; } S.nextRow = Math.max(1, SPAWN_Z - z); // 最初から奥まで並べる。次の列はその続き
  }
  reset();
  // 結果の札（走り終わり）：上の札のすぐ下に出す（横向きでも画面に入る高さ）。次に遊ぶ・ほかへ移ると消える
  let resEl = null;
  const resHide = () => { if (resEl) { resEl.remove(); resEl = null; } };
  function resShow() {
    resHide(); const R = S.res, host = document.querySelector('#arcade .arc-view') || document.querySelector('.arc-view'); if (!R || !host) return;
    resEl = document.createElement('div'); resEl.className = 'rn-res';
    resEl.innerHTML = `<b class="t">けっか</b><b class="s">${R.score} 点</b><span>${R.dist} m・時計 ${R.clocks}・星 ${R.stars}</span>` +
      `<span class="b">${R.newBest ? 'ベスト更新！' : 'ベスト'} ${R.best} 点</span><span class="c">${R.got == null ? '島コイン…' : `島コイン +${R.got}`}</span>`;
    host.appendChild(resEl);
  }
  if (!document.getElementById('rn-css')) { const st = document.createElement('style'); st.id = 'rn-css'; st.textContent = '.rn-res{position:absolute;left:50%;top:52px;transform:translateX(-50%);z-index:5;display:flex;flex-direction:column;align-items:center;gap:2px;min-width:220px;max-width:calc(100% - 24px);padding:10px 18px;border-radius:16px;background:rgba(255,255,255,.94);box-shadow:0 6px 18px rgba(80,60,30,.25);color:#4a3520;white-space:nowrap;pointer-events:none}.rn-res .t{font-size:14px;color:#c0186a}.rn-res .s{font-size:28px;line-height:1.1}.rn-res span{font-size:14px}.rn-res .b{font-weight:700;color:#b06a00}.rn-res .c{font-weight:700}'; document.head.appendChild(st); }
  const TOUCH = typeof matchMedia !== 'undefined' && (matchMedia('(pointer: coarse)').matches || matchMedia('(hover: none)').matches);
  const HINT = TOUCH ? '左右にスワイプしてよけよう' : '← → キーでよけよう';
  // 全画面ボタン（右上）：本当の全画面が使えない時（iPhone など）は、遊ぶ欄を画面いっぱいに広げる
  const D = document; let bigBtn = null;
  const viewEl = () => D.querySelector('#arcade .arc-view') || D.querySelector('.arc-view');
  const isBig = () => { const v = viewEl(); return !!(v && ((D.fullscreenElement || D.webkitFullscreenElement) === v || v.classList.contains('rn-max'))); };
  const bigUi = () => { if (!bigBtn) return; const on = isBig(); bigBtn.innerHTML = icon(on ? 'minimize' : 'maximize', { size: 22 }); bigBtn.setAttribute('aria-label', on ? 'もとの大きさ' : '全画面'); bigBtn.title = on ? 'もとの大きさ' : '全画面'; };
  const bigRe = () => { bigUi(); A.reView(); };
  function bigToggle() {
    const v = viewEl(); if (!v) return;
    const real = D.fullscreenElement || D.webkitFullscreenElement;
    if (real) { (D.exitFullscreen || D.webkitExitFullscreen).call(D); return; }
    if (v.classList.contains('rn-max')) { v.classList.remove('rn-max'); D.body.style.overflow = ''; bigRe(); return; }
    const can = (v.requestFullscreen || v.webkitRequestFullscreen) && (D.fullscreenEnabled || D.webkitFullscreenEnabled);
    const pseudo = () => { v.classList.add('rn-max'); D.body.style.overflow = 'hidden'; bigRe(); };
    if (!can) { pseudo(); return; }
    const p = (v.requestFullscreen || v.webkitRequestFullscreen).call(v); if (p && p.catch) p.catch(pseudo);
  }
  function bigOff() {
    const v = viewEl(); if ((D.fullscreenElement || D.webkitFullscreenElement) && (D.exitFullscreen || D.webkitExitFullscreen)) (D.exitFullscreen || D.webkitExitFullscreen).call(D);
    if (v && v.classList.contains('rn-max')) { v.classList.remove('rn-max'); D.body.style.overflow = ''; }
    if (bigBtn) { bigBtn.remove(); bigBtn = null; }
  }
  function bigMake() {
    const v = viewEl(); if (!v || bigBtn) return;
    bigBtn = D.createElement('button'); bigBtn.type = 'button'; bigBtn.className = 'rn-big'; bigBtn.onclick = bigToggle; v.appendChild(bigBtn); bigUi();
  }
  if (!D.getElementById('rn-css2')) { const st = D.createElement('style'); st.id = 'rn-css2'; st.textContent = '.rn-big{position:absolute;top:6px;right:6px;z-index:6;width:44px;height:44px;padding:0;display:flex;align-items:center;justify-content:center;border:0;border-radius:12px;background:rgba(255,255,255,.92);color:#5a3a1a;box-shadow:0 2px 6px rgba(120,80,40,.3)}.arc-view.rn-max{position:fixed!important;inset:0!important;z-index:9999!important;width:100vw!important;height:100dvh!important;max-height:none!important;min-height:0!important;border-radius:0!important;margin:0!important}.arc-view:fullscreen{border-radius:0}'; D.head.appendChild(st); }
  for (const ev of ['fullscreenchange', 'webkitfullscreenchange']) D.addEventListener(ev, () => { if (bigBtn) bigRe(); });
  function insert() {
    if (S.st !== 'idle') return;
    // 12/11 本人「コインなしで遊べるように」：ゲーセンのコインは使わない（もらえる島コインは受け口の 1 回・1 日の上限のまま）
    resHide(); S.res = null; reset(); S.st = 'run'; S.speed = 6; sfxUnlock(); sfxPreload(SFX); sfx('arc-insert', { vol: 0.7 });
    A.say(HINT); setTimeout(() => { if (A.msgHas(HINT)) A.say(''); }, 2000); A.ctlUi();
  }
  async function end(show = true) {
    if (S.st !== 'run') return;
    S.st = 'idle'; S.speed = 0; A.ctlUi(); sfx('arc-stop', { vol: 0.8 });
    const dist = Math.floor(S.dist), run = { dist, sec: Math.max(0.1, Math.round(S.sec * 10) / 10), coins: Math.floor(dist / M_PER_COIN) }; // 島コインは距離から（受け口の決まりはそのまま）
    const sc = score();
    A.rank('runnerPt', sc); A.best('runner', sc); // ランキングは画面と同じ点（距離＋時計×20＋星×50）。この端末は runnerPt（前の m の記録とまぜない）
    const best0 = bestGet(), newBest = sc > best0; if (newBest) { try { localStorage.setItem(BEST_KEY, String(sc)); } catch (e) { /* 入らなくても遊べる */ } best = sc; }
    S.res = { score: sc, dist, clocks: S.clocks, stars: S.stars, best: Math.max(sc, best0), newBest, got: null };
    A.say(''); if (show) resShow();
    try { const got = await A.payRun(run); if (S.res) { S.res.got = got; if (show && resEl) resShow(); } if (got > 0) sfx('arc-small', { vol: 0.6 }); }
    catch (e) { if (S.res) { S.res.got = 0; if (show && resEl) resShow(); } A.say(e.message || '島コインをもらえませんでした'); }
  }
  function move(d) {
    if (S.st !== 'run') return;
    const nl = clampL(S.lane + d); if (nl === S.lane) return; S.lane = nl;
  }
  const p = new THREE.Vector3();
  function update(dt) {
    S.t += dt;
    const run = S.st === 'run';
    if (run) {
      S.sec += dt; S.left -= dt;
      if (S.left <= 0) { S.left = 0; end(); return; } // 30 秒（時計の分を足して）でおしまい
      S.speed += (target() - S.speed) * Math.min(1, dt * (S.t - S.hitT < 0.25 ? 0 : 1.3)); // ぶつかった直後は落ちたまま、すぐ元の速さへもどる
      const go = S.speed * dt; S.dist += go;
      pathTex.offset.y += (go / 32) * 0.5; grassTex.offset.y += (go / 110) * 8 * 0.5; // 床の模様はゆっくり（酔わないように。速さは横の木・柵で出す）
      for (const st of sides) { const it = st.it; for (let i = 0; i < it.length; i++) { it[i].z += go; if (it[i].z > KILL_Z) it[i].z -= SIDE_SPAN; st.put(i); } st.im.instanceMatrix.needsUpdate = true; }
      S.nextRow -= go; if (S.nextRow <= 0) spawnRow(SPAWN_Z);
      // 道を移る：1 本ずつ、速く気持ちよく（ちょうど止まる）。向きは進む向き（前へ S.speed・横へ vx）
      const want = S.lane * LANE, dx = want - S.x; S.vx = Math.sign(dx) * Math.min(Math.abs(dx) / dt, 4 + Math.abs(dx) * 9); S.x += S.vx * dt;
      S.yaw = Math.PI - Math.max(-0.22, Math.min(0.22, Math.atan2(S.vx, Math.max(4, S.speed)) * 0.4)); // 移る方へ少しだけ（横向きにしない）
    } else { S.vx = 0; S.yaw += (Math.PI - S.yaw) * Math.min(1, dt * 8); }
    ch.position.x = S.x; ch.rotation.y = S.yaw;
    // 走る形：歩く形を速く大きくして、少し前かがみ（ぶつかった直後はのけぞる）
    if (run) {
      animate(ch, 'walk', S.t * (0.9 + S.speed / 9));
      const P = ch.userData.parts, back = Math.max(0, 1 - (S.t - S.hitT) / 0.45);
      P.rleg.rotation.x *= 1.6; P.lleg.rotation.x *= 1.6; P.rarm.rotation.x = P.rarm.rotation.x * 1.7 - 0.2; P.larm.rotation.x = P.larm.rotation.x * 1.7 - 0.2;
      P.rarm.rotation.z = -0.2; P.larm.rotation.z = 0.2; // うしろから見ても腕の振りが見えるよう、少し外へ開く（胴にめり込まない向き）
      P.body.rotation.x = 0.16 - back * 0.4; P.body.position.y += 0.03;
    } else animate(ch, 'idle', S.t);
    // 物を流す・当たり
    for (let i = objs.length - 1; i >= 0; i--) {
      const o = objs[i];
      if (o.flyT != null) { // はじかれた物：横へ飛んで小さくなって消える（村人から離れる向き）
        o.flyT += dt; o.g.position.x += o.vx * dt; o.g.position.y += o.vy * dt; o.vy -= 14 * dt; o.g.position.z += (run ? S.speed * dt : 0) - (S.speed + 3) * dt; o.g.rotation.z += o.spin * dt;
        o.g.scale.setScalar(Math.max(0.01, 1 - Math.max(0, o.flyT - 0.25) * 2.4)); if (o.flyT > 0.7) drop(i);
        continue;
      }
      if (run) { o.z += S.speed * dt; o.g.position.z = o.z; }
      if (o.kind === 'clock') { o.g.rotation.y = Math.sin(S.t * 2 + o.z) * 0.6; o.g.position.y = 0.82 + Math.sin(S.t * 4 + o.z) * 0.06; }
      else if (o.kind === 'star') { o.g.rotation.y = S.t * 3 + o.z * 0.2; o.g.position.y = 0.82 + Math.sin(S.t * 4 + o.z) * 0.06; }
      if (o.z > PASS_Z) { drop(i); continue; }
      if (!run || Math.abs(o.x - S.x) > o.w) continue; // 時計・星は道を移る途中でも、体にかかる所なら取る
      if (o.kind === 'clock') {
        if (Math.abs(o.z) < 0.6) { S.left += CLOCK_ADD; S.clocks++; sfx('arc-small', { vol: 0.5, rate: 1.2 }); A.pop(`+${CLOCK_ADD} 秒`, p.set(o.x, 1.9, 0), '#4ab0ff'); drop(i); }
      } else if (o.kind === 'star') {
        if (Math.abs(o.z) < 0.6) { S.stars++; sfx('arc-small', { vol: 0.5, rate: 1.5 }); A.pop(`+${STAR_PT} 点`, p.set(o.x, 1.9, 0), '#f0a800'); drop(i); }
      } else if (o.z + o.d / 2 > -0.28 && o.z - o.d / 2 < 0.28) { // 体の前の面にふれた所で当たり（中へは入れない。続けて当たった時は速さは落とさず、はじくだけ）
        if (S.t - S.hitT > 0.6) { S.hitT = S.t; S.speed = Math.max(3, S.speed * 0.4); sfx('arc-miss', { vol: 0.55 }); A.pop('ドン！', p.set(S.x, 2.3, 0), '#ff6a4a'); }
        o.flyT = 0; o.vx = (o.x === S.x ? (Math.random() < 0.5 ? -1 : 1) : Math.sign(o.x - S.x)) * 1.2; o.vy = 3.4; o.spin = (Math.random() - 0.5) * 8; // 道の上で前へはねて小さくなる（道の外へ飛ばさない）
        o.g.position.z = Math.min(o.g.position.z, -0.3 - o.d / 2);
      }
    }
    // 足もとの丸い影を物に合わせる（はじかれて浮いた物は影を小さく・うすく）
    let nb = 0;
    for (const o of objs) {
      const b = BLOB[o.kind]; if (!b || nb >= BLOBS) continue;
      const k = o.g.scale.x * Math.max(0.3, 1 - o.g.position.y * 0.35);
      dummy.position.set(o.g.position.x, 0.012, o.g.position.z); dummy.rotation.set(0, o.kind === 'rock' ? o.g.rotation.y : 0, 0); dummy.scale.set(b[0] * k, 1, b[1] * k); dummy.updateMatrix();
      blobs.setMatrixAt(nb++, dummy.matrix);
    }
    blobs.count = nb; blobs.instanceMatrix.needsUpdate = true;
  }
  // カメラ（12/11 本人「酔いそう」）：高く・後ろ・遠めから、地平線を画面の上 1/3 にいつも固定（向きは毎回同じ・ゆらさない）。
  //   視野角はゲーセンのカメラの 36 度のまま（50 度より狭い）。5 本の道が村人の所でおよそ入る遠さ
  function view(cam, aspect) {
    const t = Math.tan(THREE.MathUtils.degToRad(cam.fov / 2)), D = Math.max(10, ((W3 + 0.2) / 2) / (t * aspect));
    // 地平線（霧で地面が消える所）が上から 1/3：まん中から 1/6 上。村人（胸）は縦の画面でまん中から 0.2 下、横の画面（下が切れやすい）は少し上（全画面の時は縦と同じ）
    const k = aspect > 1.2 && !isBig() ? -0.05 : 0.4; let pitch = Math.atan(t / 3), a = 0;
    for (let i = 0; i < 3; i++) { a = pitch + Math.atan(t * k); pitch = Math.atan(t / 3) + Math.atan((0.9 + D * Math.sin(a)) / 80); }
    a = pitch + Math.atan(t * k);
    cam.aspect = aspect; cam.position.set(0, 0.9 + D * Math.sin(a), D * Math.cos(a));
    cam.far = Math.max(cam.far, 95); cam.lookAt(0, cam.position.y - Math.tan(pitch) * 40, cam.position.z - 40); cam.updateProjectionMatrix();
  }
  return {
    scene, S, objs, ch, insert, end, move,
    view, update, tap: () => {}, busy: () => false, // 走っている途中でもほかの遊び・タブへ移れる。移った時（leave・pauseEnd）にそこまでを記録する
    leave: () => { end(false); resHide(); bigOff(); }, pauseEnd: () => { end(false); resHide(); },
    swipe(dx, dy) { if (Math.abs(dx) > 24 && Math.abs(dx) > Math.abs(dy) * 1.2) { move(dx > 0 ? 1 : -1); if (A.msgHas(HINT)) A.say(''); } },
    ctl(el) {
      if (S.st === 'run') {
        if (TOUCH) { el.innerHTML = ''; return; } // スマホはスワイプだけ
        el.innerHTML = '<button type="button" class="pad rpad" data-d="-1" aria-label="左へ">◀</button><button type="button" class="pad rpad" data-d="1" aria-label="右へ">▶</button>';
        el.querySelectorAll('.pad').forEach((b) => b.addEventListener('pointerdown', (e) => { e.preventDefault(); move(Number(b.dataset.d)); b.classList.add('on'); setTimeout(() => b.classList.remove('on'), 120); }));
      } else { el.innerHTML = '<button type="button" class="big" data-a="ins">遊ぶ</button>'; el.querySelector('.big').onclick = insert; }
    },
    key(e, down) {
      if (!down) return ['ArrowLeft', 'ArrowRight', 'a', 'd'].includes(e.key);
      if (e.key === 'ArrowLeft' || e.key === 'a') { move(-1); return true; }
      if (e.key === 'ArrowRight' || e.key === 'd') { move(1); return true; }
      if ((e.key === ' ' || e.key === 'Enter') && S.st === 'idle') { insert(); return true; }
      return false;
    },
    hud: () => (S.st === 'run' ? `<span>${Math.ceil(S.left)} 秒</span><span>${score()} 点</span><span>速さ ×${(Math.floor(mult() * 10) / 10).toFixed(1)}</span>` : best ? `<span>ベスト ${best} 点</span>` : ''),
    start: () => { bigMake(); A.say('30 秒 よけて走る・時計で +2 秒'); },
  };
}

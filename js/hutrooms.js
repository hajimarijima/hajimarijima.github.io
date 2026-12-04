// 小屋の中を見る（町の画面で小屋を押した札の「小屋の中を見る」）。1 軒に 4 部屋、1 部屋に 1 人。
//   まん中に廊下、左右に 2 部屋ずつ。部屋の家具はベッドと、住む人のチェスト（その人の物。町のチェストとは別）だけ。ほかは窓・あかり（家具の置き場所はまだ変えられない）。
//   住んでいる人はベッドのそばに立つ。住む人のいない部屋は「あき部屋」。名前は部屋の上に 1 行で出す。
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { makeCharacter, animate, chibiOf } from './character.js';
import { esc, skinSrc, skinSlim } from './common.js';
import { icon } from './icons.js';

export const ROOMS = 4;
const mat = (c) => new THREE.MeshLambertMaterial({ color: c });
const MATS = new Map();
const M = (c) => { if (!MATS.has(c)) MATS.set(c, mat(c)); return MATS.get(c); };
function box(w, h, d, c, x, y, z, p) { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), typeof c === 'object' ? c : M(c)); m.position.set(x, y, z); m.castShadow = m.receiveShadow = true; p.add(m); return m; }
function cyl(r, h, c, x, y, z, p, seg = 10) { const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, h, seg), M(c)); m.position.set(x, y, z); m.castShadow = m.receiveShadow = true; p.add(m); return m; }
const shade = (c, k) => { const o = new THREE.Color(c); o.multiplyScalar(k); return o.getHex(); };
const GLOW = new THREE.MeshLambertMaterial({ color: 0xfff1b8, emissive: 0xffd77a, emissiveIntensity: 0.55 });

// 1 部屋の広さは、部屋の模様替え（room_test）の部屋と同じ はば 6・奥行き 5。この絵では 1 が K（人を 1.9 倍で出す大きさに合わせる）
export const ROOM_W = 6, ROOM_D = 5;
const K = 2.2, WH = 5.4, PH = 4.6, F = 0.5, HALL = 1.7;
const IW = 2 * (ROOM_W * K + HALL), ID = 2 * ROOM_D * K;
const WOOD = 0x8a5c34, WOOD_D = 0x5e3d22, WOOD_L = 0xa8743f, LOG = 0x9b6b3d, LOG_D = 0x7a5230;
const COLORS = [0xc8484a, 0x3f7ec8, 0x5aa04a, 0xe0a83a];

function logWallX(g, z, x0, x1, top) { for (let y = F + 0.27, i = 0; y < top; y += 0.5, i++) { const l = cyl(0.27, x1 - x0, i % 2 ? LOG : LOG_D, (x0 + x1) / 2, y, z, g); l.rotation.z = Math.PI / 2; } }
function logWallZ(g, x, z0, z1, top) { for (let y = F + 0.27, i = 0; y < top; y += 0.5, i++) { const l = cyl(0.27, z1 - z0, i % 2 ? LOG_D : LOG, x, y, (z0 + z1) / 2, g); l.rotation.x = Math.PI / 2; } }
function windowOn(g, x, z, rotY) {
  const w = new THREE.Group(); w.position.set(x, F + 2.9, z); w.rotation.y = rotY; g.add(w);
  box(2.0, 1.7, 0.2, WOOD_D, 0, 0, 0, w); box(1.7, 1.4, 0.22, 0xbfe3f2, 0, 0, 0, w);
  box(0.1, 1.4, 0.26, WOOD_D, 0, 0, 0, w); box(1.7, 0.1, 0.26, WOOD_D, 0, 0, 0, w);
  box(2.2, 0.16, 0.5, WOOD_L, 0, -0.92, 0.18, w);
}
function partition(g, axis, at, a0, a1, doorAt, doorW = 1.9) { // 板の仕切り（扉の穴あり）
  const segs = doorAt == null ? [[a0, a1]] : [[a0, doorAt - doorW / 2], [doorAt + doorW / 2, a1]];
  for (const [s0, s1] of segs) {
    const len = s1 - s0, mid = (s0 + s1) / 2, n = Math.max(1, Math.round(len / 0.55));
    for (let i = 0; i < n; i++) {
      const p = s0 + len / n * (i + 0.5), c = i % 3 === 0 ? 0xb07a48 : i % 3 === 1 ? 0xa06c3e : 0xba8552;
      if (axis === 'z') box(0.24, PH, len / n - 0.03, c, at, F + PH / 2, p, g); else box(len / n - 0.03, PH, 0.24, c, p, F + PH / 2, at, g);
    }
    if (axis === 'z') { box(0.34, 0.2, len, WOOD_D, at, F + PH + 0.1, mid, g); box(0.32, 0.25, len, WOOD_D, at, F + 0.12, mid, g); }
    else { box(len, 0.2, 0.34, WOOD_D, mid, F + PH + 0.1, at, g); box(len, 0.25, 0.32, WOOD_D, mid, F + 0.12, at, g); }
  }
  if (doorAt != null) {
    const dh = 4.2;
    for (const s of [-1, 1]) { const p = doorAt + s * (doorW / 2 + 0.06); if (axis === 'z') box(0.36, dh, 0.14, WOOD_D, at, F + dh / 2, p, g); else box(0.14, dh, 0.36, WOOD_D, p, F + dh / 2, at, g); }
    if (axis === 'z') { box(0.36, 0.2, doorW + 0.3, WOOD_D, at, F + dh + 0.1, doorAt, g); box(0.24, PH - dh - 0.2, doorW, 0xa06c3e, at, F + dh + 0.2 + (PH - dh - 0.2) / 2, doorAt, g); }
    else { box(doorW + 0.3, 0.2, 0.36, WOOD_D, doorAt, F + dh + 0.1, at, g); box(doorW, PH - dh - 0.2, 0.24, 0xa06c3e, doorAt, F + dh + 0.2 + (PH - dh - 0.2) / 2, at, g); }
  }
}
function door(g, hx, hz, ang, w = 1.85) { // 開いた扉（部屋の内側へ）
  const d = new THREE.Group(); d.position.set(hx, F, hz); d.rotation.y = ang; g.add(d);
  for (let i = 0; i < 4; i++) box(w / 4 - 0.03, 4.0, 0.14, i % 2 ? 0x8a5c34 : 0x7a5030, w / 4 * (i + 0.5), 2.02, 0, d);
  for (const y of [0.8, 3.2]) box(w - 0.1, 0.18, 0.2, WOOD_D, w / 2, y, 0, d);
  box(0.12, 0.12, 0.3, 0xd4af37, w - 0.25, 2.0, 0, d);
}
function bed(g, x, z, color) { // 長さは z 向き、まくらは -z 側
  const b = new THREE.Group(); b.position.set(x, F, z); g.add(b);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) box(0.3, 0.6, 0.3, WOOD_D, sx * 1.1, 0.3, sz * 2.2, b);
  box(2.5, 0.3, 4.7, WOOD, 0, 0.6, 0, b);
  box(2.5, 1.9, 0.24, WOOD_D, 0, 0.95, -2.42, b); box(2.7, 0.2, 0.34, WOOD_L, 0, 1.95, -2.42, b);
  box(2.5, 1.0, 0.2, WOOD_D, 0, 0.55, 2.42, b);
  box(2.3, 0.4, 4.4, 0xf2ece0, 0, 0.95, 0, b);
  box(2.38, 0.14, 2.9, color, 0, 1.2, 0.72, b); box(2.42, 0.1, 0.32, shade(color, 1.25), 0, 1.24, -0.62, b);
  box(1.5, 0.3, 0.8, 0xffffff, 0, 1.3, -1.7, b);
}
// その人のチェスト（四角い木のチェスト。前は +z。原点は床・まん中。はば 1.6・奥行き 1.24（角の木わくまで）・高さ 1.32）
export const CHEST_D = 1.24;
function chest(g, x, z) {
  const c = new THREE.Group(); c.position.set(x, F, z); g.add(c);
  const wood = 0xa0703a, edge = 0x7a5230;
  box(1.56, 0.86, 1.2, wood, 0, 0.43, 0, c); // 箱
  box(1.58, 0.42, 1.22, shade(wood, 1.08), 0, 1.07, 0, c); // ふた
  box(1.6, 0.08, 1.24, WOOD_D, 0, 0.88, 0, c); // ふたと箱のさかい目
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) box(0.12, 1.28, 0.12, edge, sx * 0.74, 0.64, sz * 0.56, c); // 角の木わく
  box(1.6, 0.06, 1.24, edge, 0, 1.29, 0, c); // ふたの上のふち
  for (const sx of [-0.37, 0.37]) box(0.04, 0.7, 0.02, shade(wood, 0.88), sx, 0.43, 0.61, c); // 板の継ぎ目
  box(0.26, 0.34, 0.1, 0xc9c9c9, 0, 0.9, 0.64, c); box(0.12, 0.12, 0.04, 0x3a3a40, 0, 0.86, 0.7, c); // 金具とかぎ穴
  return c;
}
function wallLamp(g, x, z, rotY) { const l = new THREE.Group(); l.position.set(x, F + 3.6, z); l.rotation.y = rotY; g.add(l); box(0.2, 0.14, 0.5, 0x2b2b2e, 0, 0, 0.25, l); box(0.42, 0.55, 0.42, GLOW, 0, 0.32, 0.45, l); box(0.52, 0.1, 0.52, 0x2b2b2e, 0, 0.64, 0.45, l); }

// 4 部屋の場所（0 左奥・1 右奥・2 左手前・3 右手前）
export function roomSpots() {
  const zb = -ID / 4, zf = ID / 4, outer = IW / 2;
  return [[-1, zb], [1, zb], [-1, zf], [1, zf]].map(([sx, z]) => ({
    sx, z, back: z < 0,
    bed: { x: sx * (outer - 1.45), z: z + (z < 0 ? 0.2 : 0.5) },
    // 住む人のチェスト：ベッドの頭のうしろ、部屋の奥の壁ぎわ（奥の部屋は丸太の壁 z = -ID/2、手前の部屋は仕切りの下の横木 z = 0.16 に、すき間 0.03 で）
    chest: { x: sx * (outer - 1.45), z: z < 0 ? -ID / 2 + 0.03 + CHEST_D / 2 : 0.16 + 0.03 + CHEST_D / 2 },
    // ベッドと廊下の間（ベッド・仕切りから 1 マス以上あける）。奥の部屋は、手前の仕切りにかくれないように奥寄り
    stand: { x: sx * (outer - 4.4), z: z < 0 ? z - 1.4 : z + 0.4 },
    // 名前は部屋の手前のふち（奥の部屋は仕切りの上、手前の部屋は低い外壁の上）。人の頭にかぶらない
    label: z < 0 ? { x: sx * (outer - 4.4), y: F + PH + 0.5, z: -0.1 } : { x: sx * (outer - 4.4), y: F + 1.6, z: ID / 2 + 0.3 },
  }));
}

function buildHut() {
  const g = new THREE.Group();
  box(IW + 1.2, F, ID + 1.2, 0x8f8a80, 0, F / 2, 0, g);
  const NP = Math.round(IW / 0.56); for (let i = 0; i < NP; i++) box(IW / NP - 0.03, 0.1, ID, i % 2 ? 0x9a6a3c : 0x8a5c34, -IW / 2 + IW / NP * (i + 0.5), F - 0.04, 0, g);
  logWallX(g, -ID / 2 - 0.27, -IW / 2 - 0.6, IW / 2 + 0.6, F + WH);
  logWallZ(g, -IW / 2 - 0.27, -ID / 2, ID / 2 + 0.55, F + WH);
  logWallZ(g, IW / 2 + 0.27, -ID / 2, ID / 2 + 0.55, F + WH);
  logWallX(g, ID / 2 + 0.27, -IW / 2 - 0.6, -HALL, F + 1.1); logWallX(g, ID / 2 + 0.27, HALL, IW / 2 + 0.6, F + 1.1);
  for (const s of [-1, 1]) box(0.4, 1.3, 0.7, WOOD_D, s * (HALL + 0.05), F + 0.65, ID / 2 + 0.27, g);
  box(HALL * 2, 0.16, 1.4, 0x9a958c, 0, F - 0.05, ID / 2 + 1.0, g);
  const zb = -ID / 4, zf = ID / 4, dz = { b: zb + 1.4, f: zf - 1.4 };
  for (const s of [-1, 1]) {
    partition(g, 'z', s * HALL, -ID / 2, 0, dz.b);
    partition(g, 'z', s * HALL, 0, ID / 2, dz.f);
    partition(g, 'x', 0, s > 0 ? HALL + 0.12 : -IW / 2, s > 0 ? IW / 2 : -HALL - 0.12, null);
    box(0.4, PH + 0.2, 0.4, WOOD_D, s * HALL, F + (PH + 0.2) / 2, 0, g);
    door(g, s * (HALL + 0.12), dz.b - 0.95, s > 0 ? -0.9 : Math.PI + 0.9);
    door(g, s * (HALL + 0.12), dz.f + 0.95, s > 0 ? 0.9 : Math.PI - 0.9);
  }
  const outer = IW / 2;
  roomSpots().forEach((r, k) => {
    bed(g, r.bed.x, r.bed.z, COLORS[k]);
    windowOn(g, r.sx * (outer + 0.05), r.bed.z, r.sx > 0 ? -Math.PI / 2 : Math.PI / 2);
    wallLamp(g, r.sx * (outer - 0.05), r.z + (r.back ? 2.9 : -2.4), r.sx > 0 ? -Math.PI / 2 : Math.PI / 2);
    const pl = new THREE.PointLight(0xffd8a0, 10, 9, 1.5); pl.position.set(r.sx * (outer - 3.5), F + 3.6, r.z); g.add(pl);
  });
  box(2.2, 0.04, ID - 1.0, 0xa83a3a, 0, F + 0.02, 0.3, g); box(1.8, 0.05, ID - 1.4, 0xd8a33a, 0, F + 0.03, 0.3, g); box(1.4, 0.06, ID - 1.8, 0xa83a3a, 0, F + 0.04, 0.3, g);
  windowOn(g, 0, -ID / 2 + 0.05, 0);
  return g;
}

// residents：その小屋に住む村人（住んだ順）。最初の 4 人まで部屋に入る
export function openHutRooms({ name, residents = [], skinUrl = skinSrc }) {
  const people = residents.slice(0, ROOMS);
  const box0 = document.createElement('div');
  box0.className = 'vroom hutrooms'; box0.setAttribute('role', 'dialog'); box0.setAttribute('aria-modal', 'true'); box0.setAttribute('aria-label', name + 'の中');
  box0.innerHTML = `<div class="vr-top hr-top"><b>${esc(name)}の中</b><span>1 軒に ${ROOMS} 部屋。1 人 1 部屋</span>` +
    `<button type="button" class="close hr-close" aria-label="閉じる" title="閉じる">${icon('x', { size: 20 })}</button></div>` +
    '<div class="vr-view"><div class="hr-labels"></div></div>';
  document.body.append(box0); document.documentElement.classList.add('vroom-open');
  const view = box0.querySelector('.vr-view'), labels = box0.querySelector('.hr-labels');

  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2)); renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.setClearColor(0x9fd4f0); view.prepend(renderer.domElement);
  const scene = new THREE.Scene();
  scene.add(new THREE.HemisphereLight(0xdff2ff, 0x5a7a3a, 1.35));
  const sun = new THREE.DirectionalLight(0xfff2da, 2.1); sun.position.set(-16, 30, 20); sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048); Object.assign(sun.shadow.camera, { left: -IW / 2 - 4, right: IW / 2 + 4, top: ID / 2 + 4, bottom: -ID / 2 - 4, near: 1, far: 90 }); sun.shadow.bias = -0.0006;
  scene.add(sun); scene.add(new THREE.AmbientLight(0xffe2b8, 0.45));
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(200, 200), mat(0x6db04c)); ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true; scene.add(ground);
  scene.add(buildHut());

  const spots = roomSpots();
  const chars = [];
  spots.forEach((r, k) => {
    const v = people[k];
    const tag = document.createElement('div');
    tag.className = 'hr-name' + (v ? '' : ' empty');
    tag.textContent = v ? v.display || v.name || '村人' : 'あき部屋';
    labels.append(tag);
    r.tag = tag;
    if (!v) return;
    chest(scene, r.chest.x, r.chest.z).userData.chestOf = v.key || ''; // その人のチェスト（あき部屋には置かない）
    const m = makeCharacter(skinUrl(v), { slim: skinSlim(v), chibi: chibiOf(v) });
    const root = new THREE.Group(); root.scale.setScalar(1.9); root.add(m);
    root.position.set(r.stand.x, F, r.stand.z); root.rotation.y = r.sx * -0.35; // 少し廊下側（まん中）を向く
    m.traverse((o) => { if (o.isMesh) o.castShadow = true; });
    scene.add(root); chars.push({ m, ph: k * 0.7 });
  });

  const cam = new THREE.PerspectiveCamera(38, 1, 0.5, 300);
  const orbit = new OrbitControls(cam, renderer.domElement);
  orbit.enablePan = false; orbit.enableDamping = true;
  orbit.minPolarAngle = 0.25; orbit.maxPolarAngle = 1.0; orbit.minAzimuthAngle = -0.7; orbit.maxAzimuthAngle = 0.7;
  orbit.minDistance = 22; orbit.maxDistance = 60;
  orbit.target.set(0, 0.4, 0.4);
  const size = () => {
    const W = view.clientWidth || 300, H = view.clientHeight || 300;
    renderer.setSize(W, H); cam.aspect = W / H; cam.updateProjectionMatrix();
    // 縦長の画面でも小屋の幅がまるごと入る距離
    const halfW = IW / 2 + 1.5, halfH = ID / 2 + 3;
    const vf = THREE.MathUtils.degToRad(cam.fov) / 2, hf = Math.atan(Math.tan(vf) * cam.aspect);
    const dist = Math.max(halfW / Math.tan(hf), halfH / Math.tan(vf)) + 6;
    orbit.minDistance = Math.min(22, dist * 0.6); orbit.maxDistance = Math.max(60, dist * 1.3); // スマホの縦長では遠くまで引く
    cam.position.set(0, dist * 0.8, dist * 0.6).add(orbit.target); cam.position.sub(orbit.target).setLength(dist).add(orbit.target); // 上から 37° ぐらい（仕切りの向こうも見えて、顔も見える）
    orbit.update();
  };
  const ro = new ResizeObserver(size); ro.observe(view); size();

  const v3 = new THREE.Vector3();
  let raf = 0, t0 = performance.now(), open = true;
  const tick = () => {
    if (!open) return;
    const t = (performance.now() - t0) / 1000;
    for (const c of chars) animate(c.m, 'idle', t + c.ph);
    orbit.update();
    renderer.render(scene, cam);
    const W = view.clientWidth, H = view.clientHeight;
    for (const r of spots) {
      v3.set(r.label.x, r.label.y, r.label.z).project(cam);
      r.tag.style.transform = `translate(${((v3.x + 1) / 2 * W).toFixed(1)}px, ${((1 - v3.y) / 2 * H).toFixed(1)}px) translate(-50%, -50%)`;
    }
    raf = requestAnimationFrame(tick);
  };
  tick();

  return new Promise((resolve) => {
    const close = () => {
      open = false; cancelAnimationFrame(raf); ro.disconnect(); orbit.dispose(); renderer.dispose();
      box0.remove(); document.documentElement.classList.remove('vroom-open');
      document.removeEventListener('keydown', onKey); resolve();
    };
    const onKey = (e) => { if (e.key === 'Escape') close(); };
    document.addEventListener('keydown', onKey);
    box0.querySelector('.hr-close').onclick = close;
    window.__hutrooms = { close, cam, orbit, spots };
  });
}

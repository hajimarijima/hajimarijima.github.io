// 集会所「みんなの舞台」の中（町の画面で集会所を押す → 集会所の画面 → 「舞台の中を見る」）。
//   奥に舞台（板の床・階段・柱と梁・赤い幕と飾り幕・うしろの幕・足もとの明かり・演台）、手前に客席のベンチ（4 列 × 2。まん中は通路と赤いじゅうたん）。
//   作りは js/hutrooms.js と同じ（手前の壁は低くして、上から中が見える）。箱どうしは面で接する（めり込み・すき間なし）。
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { esc } from './common.js';
import { icon } from './icons.js';

const MATS = new Map();
const M = (c) => { if (!MATS.has(c)) MATS.set(c, new THREE.MeshLambertMaterial({ color: c })); return MATS.get(c); };
const GLOW = new THREE.MeshLambertMaterial({ color: 0xfff1b8, emissive: 0xffd77a, emissiveIntensity: 0.6 });
function box(w, h, d, c, x, y, z, p) { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), typeof c === 'object' ? c : M(c)); m.position.set(x, y, z); m.castShadow = m.receiveShadow = true; p.add(m); return m; }
const shade = (c, k) => { const o = new THREE.Color(c); o.multiplyScalar(k); return o.getHex(); };

// 看板の字（1 行。はばに合わせて字を小さくし、折り返さない）
function signMat(text, bg = '#4a2f1a', fg = '#fbe9c4') {
  const cv = document.createElement('canvas'); cv.width = 768; cv.height = 112;
  const g = cv.getContext('2d');
  g.fillStyle = bg; g.fillRect(0, 0, cv.width, cv.height);
  g.strokeStyle = 'rgba(0,0,0,.35)'; g.lineWidth = 8; g.strokeRect(4, 4, cv.width - 8, cv.height - 8);
  g.fillStyle = fg; g.textAlign = 'center'; g.textBaseline = 'middle';
  let s = 70; for (; s > 20; s -= 2) { g.font = `bold ${s}px "Hiragino Sans", "Noto Sans JP", "Yu Gothic", sans-serif`; if (g.measureText(text).width <= cv.width * 0.86) break; }
  g.fillText(text, cv.width / 2, cv.height / 2 + 2);
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return new THREE.MeshLambertMaterial({ map: t });
}

export const HALL_IW = 16, HALL_ID = 12; // 中のはば（x）・奥行き（z）
const IW = HALL_IW, ID = HALL_ID, F = 0.5, WH = 5.6, T = 0.4; // 床の上・壁の高さ・壁の厚み
const WALL = 0xf1e6cc, TIMBER = 0x6b4628, PLANK = 0xa8784a, RED = 0xb8322c, RED_D = 0x8e2420, GOLD = 0xd6a93a;

export function buildHallInside() {
  const g = new THREE.Group();
  // 土台と床板（床の上の面は y = F）
  box(IW + 2 * T + 0.4, F, ID + 2 * T + 0.4, 0x9a958c, 0, F / 2, 0, g);
  const NP = 28; for (let i = 0; i < NP; i++) box(IW / NP, 0.1, ID, i % 2 ? 0x9a6a3c : 0x8a5c34, -IW / 2 + IW / NP * (i + 0.5), F - 0.05 + 0.001, 0, g);
  // 壁：奥と左右は高く、手前は低い（上から中が見える）。手前のまん中は入口
  const top = F + WH;
  box(IW + 2 * T, WH, T, WALL, 0, F + WH / 2, -ID / 2 - T / 2, g);
  for (const s of [-1, 1]) box(T, WH, ID + T, WALL, s * (IW / 2 + T / 2), F + WH / 2, T / 2, g);
  const LW = 1.2, DOOR = 1.7;
  for (const s of [-1, 1]) { const x0 = DOOR, x1 = IW / 2, w = x1 - x0; box(w, LW, T, WALL, s * (x0 + w / 2), F + LW / 2, ID / 2 + T / 2, g); box(w, 0.14, T + 0.1, TIMBER, s * (x0 + w / 2), F + LW + 0.07, ID / 2 + T / 2, g); }
  // 木組み：壁の内側の下の横木と、柱（壁の面に接する）
  box(IW, 0.3, 0.08, TIMBER, 0, F + 0.15, -ID / 2 + 0.04, g);
  for (const s of [-1, 1]) {
    box(0.08, 0.3, ID, TIMBER, s * (IW / 2 - 0.04), F + 0.15, 0, g);
    for (const z of [-1.0, 2.6]) box(0.3, WH, 0.3, TIMBER, s * (IW / 2 - 0.15), F + WH / 2, z, g);
  }
  // 横の窓（壁の内側の面に。夜も明るい色）と、壁の明かり
  for (const s of [-1, 1]) for (const z of [0.8, 4.4]) {
    box(0.06, 1.3, 1.2, GLOW, s * (IW / 2 - 0.03), F + 2.6, z, g);
    box(0.1, 0.12, 1.44, TIMBER, s * (IW / 2 - 0.05), F + 3.31, z, g); box(0.1, 0.12, 1.44, TIMBER, s * (IW / 2 - 0.05), F + 1.89, z, g);
  }

  // ---------- 舞台（奥の壁から z1 まで。左右の壁にとどく） ----------
  const SH = 1.0, SD = 3.6, z0 = -ID / 2, z1 = z0 + SD;
  for (let i = 0; i < 16; i++) box(1, SH, SD, shade(PLANK, i % 2 ? 0.92 : 1.04), -IW / 2 + 0.5 + i, F + SH / 2, z0 + SD / 2, g);
  box(IW, 0.14, 0.06, shade(PLANK, 0.66), 0, F + SH - 0.07, z1 + 0.03, g); // 舞台のふち
  // 階段（まん中の前。下の段の上に次の段が載る）
  box(2.6, SH / 2, 1.0, 0x8c8478, 0, F + SH / 4, z1 + 0.5, g);
  box(2.6, SH / 2, 0.5, 0x9a9286, 0, F + SH * 3 / 4, z1 + 0.25, g);
  // 柱（舞台の床から梁の下まで。左右の壁に接する）・梁・看板
  const pz = z1 - 0.3, BH = 0.6, by = top - BH / 2;
  for (const s of [-1, 1]) box(0.5, top - BH - (F + SH), 0.5, TIMBER, s * (IW / 2 - 0.25), (F + SH + top - BH) / 2, pz, g);
  box(IW, BH, 0.5, TIMBER, 0, by, pz, g);
  { const wood = M(0x4a2f1a), sign = new THREE.Mesh(new THREE.BoxGeometry(4.6, 0.46, 0.06), [wood, wood, wood, wood, signMat('みんなの舞台'), wood]); sign.position.set(0, by, pz + 0.25 + 0.03); g.add(sign); }
  // 飾り幕（梁の下に接する）と金のふさ（飾り幕の下に接する）
  const VH = 0.8, vy = top - BH - VH / 2, vw = IW - 1.0;
  box(vw, VH, 0.14, RED, 0, vy, pz, g);
  for (let i = 0; i < 9; i++) box(0.14, 0.16, 0.14, GOLD, -vw / 2 + 0.6 + i * ((vw - 1.2) / 8), vy - VH / 2 - 0.08, pz, g);
  // 左右の赤い幕（柱の内側に接して、舞台の床から飾り幕の下まで）・ひだ・たばね
  const ch = (vy - VH / 2) - (F + SH), cw = 2.2;
  for (const s of [-1, 1]) {
    const cx = s * (IW / 2 - 0.5 - cw / 2);
    box(cw, ch, 0.14, RED, cx, F + SH + ch / 2, pz, g);
    for (let k = 0; k < 4; k++) box(0.06, ch, 0.16, RED_D, cx - cw / 2 + 0.35 + k * 0.5, F + SH + ch / 2, pz, g);
    box(0.18, 0.18, 0.2, GOLD, cx - s * 0.5, F + SH + 1.6, pz, g);
  }
  // うしろの幕（奥の壁に接する。ひだつき）
  const bh = top - BH - 0.2 - (F + SH);
  box(IW - 1.0, bh, 0.1, RED_D, 0, F + SH + bh / 2, z0 + 0.05, g);
  for (let k = 0; k < 14; k++) box(0.08, bh, 0.12, shade(RED_D, 0.8), -(IW - 1.0) / 2 + 0.5 + k * ((IW - 2.0) / 13), F + SH + bh / 2, z0 + 0.06, g);
  // 舞台の上：演台（まん中のうしろ）と、左右の花のはち
  box(1.1, 1.1, 0.7, 0x6b4628, 0, F + SH + 0.55, z0 + 1.6, g); box(1.3, 0.1, 0.9, 0x5a3a20, 0, F + SH + 1.15, z0 + 1.6, g);
  box(0.6, 0.06, 0.04, GOLD, 0, F + SH + 0.75, z0 + 1.6 + 0.37, g);
  for (const s of [-1, 1]) { const x = s * 4.6, z = z0 + 1.4; box(0.6, 0.6, 0.6, 0xb0663a, x, F + SH + 0.3, z, g); box(0.7, 0.6, 0.7, 0x4f9a48, x, F + SH + 0.9, z, g); box(0.24, 0.2, 0.24, 0xf0d040, x - 0.2, F + SH + 1.3, z + 0.1, g); box(0.24, 0.2, 0.24, 0xe86a8a, x + 0.18, F + SH + 1.3, z - 0.12, g); }
  // 足もとの明かり（舞台の前のふちの上）
  for (let i = 0; i < 9; i++) { const x = -6 + i * 1.5; if (Math.abs(x) < 1.4) continue; box(0.3, 0.16, 0.2, GLOW, x, F + SH + 0.08, z1 - 0.12, g); }

  // ---------- 客席（舞台を向くベンチ。4 列 × 左右 2 つ。まん中は通路） ----------
  box(2.0, 0.02, ID / 2 - (z1 + 1.0), 0xa83a3a, 0, F + 0.01, (z1 + 1.0 + ID / 2) / 2, g); // 通路の赤いじゅうたん（階段の前から入口まで）
  const L = 5.0, AISLE = 1.4;
  const bench = (cx, cz) => { // 座面は高さ 0.55。せもたれは +z 側（うしろ）
    for (const s of [-1, 0, 1]) box(0.24, 0.5, 0.44, 0x5e3d22, cx + s * (L / 2 - 0.3), F + 0.25, cz, g);
    box(L, 0.1, 0.6, 0x9b6b3d, cx, F + 0.55, cz, g);
    for (const s of [-1, 1]) box(0.14, 0.7, 0.12, 0x5e3d22, cx + s * (L / 2 - 0.3), F + 0.6 + 0.35, cz + 0.24, g);
    box(L, 0.3, 0.1, 0x8a5c34, cx, F + 0.6 + 0.55, cz + 0.35, g);
  };
  for (const z of [0.1, 1.7, 3.3, 4.9]) for (const s of [-1, 1]) bench(s * (AISLE + L / 2), z);
  return g;
}

// name：集会所の名前
export function openHallInside({ name = '集会所' } = {}) {
  const box0 = document.createElement('div');
  box0.className = 'vroom hutrooms hallroom'; box0.setAttribute('role', 'dialog'); box0.setAttribute('aria-modal', 'true'); box0.setAttribute('aria-label', name + 'の中');
  box0.innerHTML = `<div class="vr-top hr-top"><b>${esc(name)}の中</b><span>舞台と客席のベンチ</span>` +
    `<button type="button" class="close hr-close" aria-label="閉じる" title="閉じる">${icon('x', { size: 20 })}</button></div>` +
    '<div class="vr-view"></div>';
  document.body.append(box0); document.documentElement.classList.add('vroom-open');
  const view = box0.querySelector('.vr-view');

  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2)); renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.setClearColor(0x9fd4f0); view.prepend(renderer.domElement);
  const scene = new THREE.Scene();
  scene.add(new THREE.HemisphereLight(0xdff2ff, 0x5a7a3a, 1.3));
  const sun = new THREE.DirectionalLight(0xfff2da, 1.9); sun.position.set(-14, 30, 22); sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048); Object.assign(sun.shadow.camera, { left: -IW / 2 - 4, right: IW / 2 + 4, top: ID / 2 + 4, bottom: -ID / 2 - 4, near: 1, far: 90 }); sun.shadow.bias = -0.0006;
  scene.add(sun); scene.add(new THREE.AmbientLight(0xffe2b8, 0.45));
  for (const x of [-4, 4]) { const pl = new THREE.PointLight(0xffd8a0, 14, 12, 1.5); pl.position.set(x, F + 3.4, -ID / 2 + 2.6); scene.add(pl); } // 舞台を照らす明かり
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(200, 200), new THREE.MeshLambertMaterial({ color: 0x6db04c })); ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true; scene.add(ground);
  scene.add(buildHallInside());

  const cam = new THREE.PerspectiveCamera(38, 1, 0.5, 300);
  const orbit = new OrbitControls(cam, renderer.domElement);
  orbit.enablePan = false; orbit.enableDamping = true;
  orbit.minPolarAngle = 0.25; orbit.maxPolarAngle = 1.05; orbit.minAzimuthAngle = -0.7; orbit.maxAzimuthAngle = 0.7;
  orbit.target.set(0, 1.0, -0.6);
  const size = () => {
    const W = view.clientWidth || 300, H = view.clientHeight || 300;
    renderer.setSize(W, H); cam.aspect = W / H; cam.updateProjectionMatrix();
    const halfW = IW / 2 + 1.2, halfH = ID / 2 + 2.5; // 縦長の画面でもはばがまるごと入る距離
    const vf = THREE.MathUtils.degToRad(cam.fov) / 2, hf = Math.atan(Math.tan(vf) * cam.aspect);
    const dist = Math.max(halfW / Math.tan(hf), halfH / Math.tan(vf)) + 5;
    orbit.minDistance = Math.min(16, dist * 0.6); orbit.maxDistance = Math.max(50, dist * 1.3);
    cam.position.set(0, 0.62, 0.78).setLength(dist).add(orbit.target); // 上から 38° ぐらい（舞台の奥まで見えて、ベンチも見える）
    orbit.update();
  };
  const ro = new ResizeObserver(size); ro.observe(view); size();

  let raf = 0, open = true;
  const tick = () => { if (!open) return; orbit.update(); renderer.render(scene, cam); raf = requestAnimationFrame(tick); };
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
    window.__hallinside = { close, cam, orbit };
  });
}

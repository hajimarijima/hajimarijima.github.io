// 1 人で住む家の中（遊ぶの村・トップの家並みで家を押した時）。部屋は 1 つ。
//   部屋は村人ページの「家の中」と同じ js/decor3d.js の buildRoom（床・奥の壁・左の壁。手前と右の壁はなし）。
//   広さは家の外の大きさ（look の w・d）と同じ。置く物はその人の飾り（data/decor.json の in）か、まだなければベッドとチェスト（js/decor.js の starterRoom）。
//   住んでいる人は、扉の前（何も置けないマス）に立って部屋を見ている。
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { makeCharacter, animate, chibiOf } from './character.js';
import { esc, skinSrc, skinSlim } from './common.js';
import { icon } from './icons.js';
import { buildRoom } from './decor3d.js';
import { cleanLayout, starterRoom, inGrid } from './decor.js';
import { loadDecor } from './homedata.js';

// 家の中に置く物：その人が並べた物（なければベッドとチェスト）
//   extra：その人がまだ飾っていない時に、ベッドとチェストに足す家具（入らない物は置かない）。いまの村の家は足さない（ベッドとチェストだけ）
export function roomListOf(v, look, decorAll, extra = null) {
  const mine = v && decorAll ? decorAll[v.key] : null;
  const own = mine && mine.own ? mine.own : null;
  const list = mine && Array.isArray(mine.in) ? cleanLayout('in', mine.in.map((e) => e.slice(0, 4)), look, own) : null;
  if (list && list.length) return list;
  const base = v ? starterRoom(look, [v.key]).map((e) => e.slice(0, 4)) : [];
  return extra && extra.length ? cleanLayout('in', [...base, ...extra], look) : base;
}

export async function openHomeInside({ v, look, extra = null }) {
  const name = v ? `${v.display || v.name || '村人'}の${look.apt ? '部屋' : '家'}` : (look.apt ? '空き部屋' : '空き家'); // マンションは「〇〇の部屋」
  const decorAll = await loadDecor().catch(() => ({}));
  const list = roomListOf(v, look, decorAll, extra);
  const box = document.createElement('div');
  box.className = 'vroom homein'; box.setAttribute('role', 'dialog'); box.setAttribute('aria-modal', 'true'); box.setAttribute('aria-label', name + 'の中');
  box.innerHTML = `<div class="vr-top hr-top"><b>${esc(name)}の中</b><span>ドラッグで回して見られます</span>` +
    `<button type="button" class="close hr-close" aria-label="閉じる" title="閉じる">${icon('x', { size: 20 })}</button></div><div class="vr-view"></div>`;
  document.body.append(box); document.documentElement.classList.add('vroom-open');
  const view = box.querySelector('.vr-view');

  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2)); renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.setClearColor(0x2b2f3a); view.append(renderer.domElement);
  const scene = new THREE.Scene();
  scene.add(new THREE.HemisphereLight(0xfff6e8, 0x5a4a3a, 1.05));
  const w = look.w || 4, d = look.d || 3.4;
  const sun = new THREE.DirectionalLight(0xfff0d8, 1.5); sun.position.set(4, 8, 6); sun.castShadow = true;
  const sr = Math.max(w, d) / 2 + 1.5;
  sun.shadow.mapSize.set(2048, 2048); Object.assign(sun.shadow.camera, { left: -sr, right: sr, top: sr, bottom: -sr }); sun.shadow.bias = -0.0008;
  scene.add(sun);
  const room = new THREE.Group(); scene.add(room);
  buildRoom(room, look, list, 'vhome:' + (v ? v.key : ''));
  room.traverse((o) => { if (o.isMesh) { o.castShadow = !o.userData.noShadow; o.receiveShadow = true; } }); // 窓の外の空（ガラス）は影を落とさない
  // 住んでいる人：扉の前のマス（何も置けない所）に、扉（見ている人）の側を向いて立つ
  let ch = null;
  if (v) {
    const g = inGrid(look);
    ch = makeCharacter(skinSrc(v), { slim: skinSlim(v), chibi: chibiOf(v) });
    ch.traverse((o) => { if (o.isMesh) o.castShadow = true; });
    ch.position.set(0, 0, g.z0 + (g.rows - 1) * g.cell); ch.rotation.y = 0.35;
    scene.add(ch);
  }
  const cam = new THREE.PerspectiveCamera(38, 1, 0.1, 100);
  const orbit = new OrbitControls(cam, renderer.domElement);
  orbit.enablePan = false; orbit.enableDamping = true; orbit.minPolarAngle = 0.45; orbit.maxPolarAngle = 1.2; orbit.minAzimuthAngle = -0.15; orbit.maxAzimuthAngle = 1.25;
  // 部屋（家具・住む人も）の箱。はじめのカメラは、この箱の 8 すみが画面にちょうど入る近さにする（スマホのたて長でも幅いっぱいに大きく）
  const bb = new THREE.Box3().setFromObject(room); if (ch) bb.expandByObject(ch);
  const ctr = bb.getCenter(new THREE.Vector3()); orbit.target.copy(ctr);
  const corners = []; for (const x of [bb.min.x, bb.max.x]) for (const y of [bb.min.y, bb.max.y]) for (const z of [bb.min.z, bb.max.z]) corners.push(new THREE.Vector3(x, y, z));
  const fits = (dist, dir, mx, my) => { cam.position.copy(dir).multiplyScalar(dist).add(ctr); cam.lookAt(ctr); cam.updateMatrixWorld(); const v = new THREE.Vector3();
    return corners.every((c) => { v.copy(c).project(cam); return Math.abs(v.x) <= mx && Math.abs(v.y) <= my && v.z < 1; }); };
  const size = () => {
    const W = view.clientWidth || 300, H = view.clientHeight || 300;
    renderer.setSize(W, H); cam.aspect = W / H; cam.updateProjectionMatrix();
    // たて長の画面は、少し正面寄り・上からにして（横に広がりすぎない）、幅いっぱいに寄る
    const tall = cam.aspect < 0.9;
    const dir = (tall ? new THREE.Vector3(0, 1, 0.62) : new THREE.Vector3(w * 0.6, 3.4 + d * 0.3, d * 1.2 + 2.6)).normalize();
    let lo = 1, hi = 80; for (let i = 0; i < 30; i++) { const m = (lo + hi) / 2; if (fits(m, dir, tall ? 1.0 : 0.94, tall ? 0.95 : 0.9)) hi = m; else lo = m; }
    const dist = hi;
    orbit.minDistance = dist * 0.6; orbit.maxDistance = dist * 1.6;
    cam.position.copy(dir).multiplyScalar(dist).add(ctr); orbit.update();
  };
  const ro = new ResizeObserver(size); ro.observe(view); size();
  let open = true; const t0 = performance.now();
  renderer.setAnimationLoop(() => { if (!open) return; if (ch) animate(ch, 'idle', (performance.now() - t0) / 1000); orbit.update(); renderer.render(scene, cam); });
  return new Promise((resolve) => {
    const close = () => {
      open = false; renderer.setAnimationLoop(null); ro.disconnect(); orbit.dispose(); renderer.dispose();
      box.remove(); document.documentElement.classList.remove('vroom-open');
      document.removeEventListener('keydown', onKey); resolve();
    };
    const onKey = (e) => { if (e.key === 'Escape') close(); };
    document.addEventListener('keydown', onKey);
    box.querySelector('.hr-close').onclick = close;
    window.__homein = { close, cam, orbit, list };
  });
}

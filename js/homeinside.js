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

// 寝ている時（sleep）：ベッド（飾りの bed：長さは z、まくらは -z）に、あお向けで布団をかけて寝る。頭はまくらの上、体は布団の中（はみ出さない大きさ SLEEP_S）。
//   部屋は夜の明かり（暗め・机のランプの色）にして、頭の上に Z が 3 つ、ゆっくり上って消える
const SLEEP_S = 0.76; // 背 2 → 1.52（ベッドのまくらの板の内側から足の板の内側まで 1.6 に入る）
function laySleeper(room, ch) {
  let bed = null; room.traverse((o) => { if (!bed && o.userData && o.userData.decor === 'bed') bed = o; });
  if (!bed) return null;
  const g = new THREE.Group(); g.position.copy(bed.position); g.rotation.y = bed.rotation.y; room.add(g);
  // 体：足（もとの原点）を +z、頭を -z に。あお向け（顔は上）。頭のうしろがまくら（上の面 0.54）にのる
  ch.scale.setScalar(SLEEP_S); ch.rotation.set(-Math.PI / 2, 0, 0);
  const headBack = 4 * SLEEP_S / 16; // 頭の半分の厚み（8px の半分）
  const axisY = 0.545 + headBack;
  ch.position.set(0, axisY, 0.78); g.add(ch);
  const P = ch.userData.parts; P.rarm.rotation.set(0, 0, 0); P.larm.rotation.set(0, 0, 0); P.rleg.rotation.set(0, 0, 0); P.lleg.rotation.set(0, 0, 0); P.head.rotation.set(0, 0, 0);
  // 掛け布団：肩から足の板まで、体をすっぽりおおう（体の前の面より上・敷き布団の上の面から）。ふくらんだ形に見えるよう上の角を丸い棒で
  const top = axisY + 2.6 * SLEEP_S / 16 + 0.05, z0 = -0.36, z1 = 0.8, wid = 0.8;
  const quilt = new THREE.MeshLambertMaterial({ color: 0x3f78b8 }), edge = new THREE.MeshLambertMaterial({ color: 0x2d5a92 }), sheet = new THREE.MeshLambertMaterial({ color: 0xf2efe6 });
  const body = new THREE.Mesh(new THREE.BoxGeometry(wid, top - 0.43, z1 - z0), quilt); body.position.set(0, (top + 0.43) / 2, (z0 + z1) / 2); g.add(body);
  for (const s of [-1, 1]) { const r = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, z1 - z0, 10), quilt); r.rotation.x = Math.PI / 2; r.position.set(s * (wid / 2 - 0.02), top - 0.02, (z0 + z1) / 2); g.add(r); }
  const fold = new THREE.Mesh(new THREE.BoxGeometry(wid + 0.06, 0.06, 0.14), sheet); fold.position.set(0, top + 0.01, z0 + 0.06); g.add(fold); // 胸の所の白い折り返し
  for (const z of [0.12, 0.46]) { const st = new THREE.Mesh(new THREE.BoxGeometry(wid + 0.02, 0.02, 0.06), edge); st.position.set(0, top + 0.005, z); g.add(st); }
  g.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  // Zzz：頭の上（まくらの上）に
  const zs = [];
  for (let i = 0; i < 3; i++) {
    const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d');
    x.font = '900 52px "BIZ UDPGothic",sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.lineWidth = 8; x.strokeStyle = '#24315a'; x.strokeText('Z', 32, 34); x.fillStyle = '#f4f7ff'; x.fillText('Z', 32, 34);
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false }));
    g.add(sp); zs.push(sp);
  }
  const tick = (t) => { zs.forEach((sp, i) => { const k = ((t * 0.45 + i / 3) % 1); sp.position.set(0.15 + k * 0.35, top + 0.35 + k * 1.1, -0.62 - k * 0.1); sp.scale.setScalar(0.22 + k * 0.22); sp.material.opacity = k < 0.15 ? k / 0.15 : 1 - (k - 0.15) / 0.85; }); P.torso.scale.y = 1; ch.position.y = axisY + Math.sin(t * 1.6) * 0.006; }; // 寝息で少し上下
  return { tick, group: g };
}

export async function openHomeInside({ v, look, extra = null, sleep = false }) {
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
  // 夜に寝ている：ベッドで寝る・部屋は夜の明かり
  const zz = sleep && ch ? laySleeper(room, ch) : null;
  if (zz) {
    scene.children.forEach((o) => { if (o.isHemisphereLight) { o.intensity = 0.5; o.color.setHex(0x9aa8d8); } });
    sun.intensity = 0.35; sun.color.setHex(0x8fa0e0);
    const lamp = new THREE.PointLight(0xffc27a, 6, 7, 1.6); lamp.position.set(zz.group.position.x + 1.1, 1.6, zz.group.position.z - 0.4); scene.add(lamp);
    box.querySelector('.vr-top span').textContent = 'すやすや寝ています';
  }
  const cam = new THREE.PerspectiveCamera(38, 1, 0.1, 100);
  const orbit = new OrbitControls(cam, renderer.domElement);
  orbit.enablePan = false; orbit.enableDamping = true; orbit.minPolarAngle = 0.45; orbit.maxPolarAngle = 1.2; orbit.minAzimuthAngle = -0.15; orbit.maxAzimuthAngle = 1.25;
  // 部屋（家具・住む人も）の箱。はじめのカメラは、この箱の 8 すみが画面にちょうど入る近さにする（スマホのたて長でも幅いっぱいに大きく）
  const bb = new THREE.Box3().setFromObject(room); if (ch) bb.expandByObject(ch);
  if (zz) { bb.setFromObject(zz.group); bb.expandByVector(new THREE.Vector3(0.9, 0.3, 0.9)); bb.min.y = 0; } // 寝ている時は、ベッドのまわりに寄って寝顔が見えるように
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
  renderer.setAnimationLoop(() => { if (!open) return; const t = (performance.now() - t0) / 1000; if (zz) zz.tick(t); else if (ch) animate(ch, 'idle', t); orbit.update(); renderer.render(scene, cam); });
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

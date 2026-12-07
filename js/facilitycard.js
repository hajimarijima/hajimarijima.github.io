// 島の施設を押した時のカード（トップの島 js/town.js と、遊ぶの村 js/play/main.js から開く）。
//   名前・中の様子（3D。ドラッグで回して見る）・いる人（決まっていれば名前、いなければ「募集中」）・できること。
//   病院と薬局は中の部屋を組む（床・奥の壁・左の壁。手前と右はあけて中が見えるように。家の中 homeinside.js と同じ作り）。
//   競技場・動物園・野菜畑・直売所は外の施設なので、その建物の模型（島に置いてある物の写し）をそのまま回して見せる。
//   ゲームセンターはここでは開かない（押すとゲーセンの画面へ直接行く。ゲーセン担当の作業）。
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { icon } from './icons.js';

const PRICE = 3; // 薬の値段（js/play/sickness.js の SICK.MEDICINE_PRICE と同じ）
const nm = (s) => (s && typeof s === 'object' ? s.display || s.name || '' : String(s || ''));
const list = (x) => (Array.isArray(x) ? x : x ? [x] : []).map(nm).filter(Boolean);
// 「〇〇さん」か「〇〇さん ほか n 人」（1 行に収める）
const who = (arr) => (arr.length ? `${arr[0]}${arr.length > 1 ? ` ほか ${arr.length - 1} 人` : ''}` : '');

// 施設ごとの文（1 行ずつ）
export function facilityInfo(kind, config) {
  const cfg = config || {}, V = cfg.village || {}, sk = (V.sickness && V.sickness.staff) || {};
  const G = (cfg.farming && cfg.farming.garden) || {};
  const row = (role, arr) => [role, arr.length ? who(arr) : '募集中'];
  switch (kind) {
    case 'hospital': {
      const d = list(sk.director), docs = [...list(sk.doctors), ...list(sk.nurses)];
      return { name: '病院', staff: [row('院長', d), row('医師・看護師', docs)], can: ['かぜの村人を診てもらうと、すぐ治る', '先生がいない時は、待合で待てば治る'] };
    }
    case 'pharmacy': return { name: '薬局', staff: [row('薬剤師', list(sk.pharmacists))], can: [`かぜ薬を買える（${PRICE} コイン）`, '薬剤師がいない時は、自動の売り場'] };
    case 'stadium': return { name: '競技場', staff: [row('管理人', list(V.stadium && V.stadium.staff))], can: ['村人がサッカー・野球・テニスで遊ぶ', '試合のない人は観客席で応援する'] };
    case 'zoo': return { name: '動物園', staff: [row('飼育員', list(V.zoo && V.zoo.staff))], can: ['ゾウ・キリン・ペンギン・サルがいる', '囲いのまわりを歩いて見られる'] };
    case 'garden': return { name: G.name || '野菜畑', staff: [row(G.role || '畑の係', list(G.staff))], can: ['にんじん・かぶ・トマトなどを育てる', '水やりはだれでもできる'] };
    case 'stand': return { name: '直売所', staff: [row('店番', list(G.standStaff))], can: ['採れた野菜を島コインに替えられる', '店番がいない時は、自動で買い取り'] };
    default: return null;
  }
}

// ---------- 中の部屋（病院・薬局） ----------
const lam = (c) => new THREE.MeshLambertMaterial({ color: c });
// 下の面を y0 に置く箱（重ねる物は下の物の上の面の高さを y0 にするので、すき間もめり込みもない）
function B(g, w, h, d, c, x, y0, z) { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), typeof c === 'number' ? lam(c) : c); m.position.set(x, y0 + h / 2, z); m.castShadow = m.receiveShadow = true; g.add(m); return m; }
function label(text, w, h, bg, fg) { // 字の札（キャンバスの絵）
  const cv = document.createElement('canvas'); cv.width = 256; cv.height = Math.round(256 * h / w);
  const x = cv.getContext('2d'); x.fillStyle = bg; x.fillRect(0, 0, cv.width, cv.height); x.fillStyle = fg; x.font = `900 ${Math.round(cv.height * 0.62)}px "BIZ UDPGothic","Yu Gothic",sans-serif`; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(text, cv.width / 2, cv.height / 2 + 2);
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; return new THREE.MeshLambertMaterial({ map: t });
}
// 床（タイル）と奥・左の壁。部屋の床の上の面は y=0、壁の内側の面は z=-D/2・x=-W/2
function shell(g, W, D, H, floorA, floorB, wall, base) {
  const n = Math.round(W), m = Math.round(D), cw = W / n, cd = D / m;
  for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) B(g, cw, 0.12, cd, (i + j) % 2 ? floorA : floorB, -W / 2 + (i + 0.5) * cw, -0.12, -D / 2 + (j + 0.5) * cd);
  B(g, W + 0.2, H, 0.2, wall, 0.1 - 0.1, -0.12, -D / 2 - 0.1).position.x = -0.1; // 奥の壁（左の壁の厚みの分だけ左へ）
  B(g, 0.2, H, D, wall, -W / 2 - 0.1, -0.12, 0);
  B(g, W, 0.3, 0.04, base, 0, 0, -D / 2 + 0.02); B(g, 0.04, 0.3, D - 0.04, base, -W / 2 + 0.02, 0, 0.02); // 幅木
}
function plant(g, x, z) { B(g, 0.42, 0.4, 0.42, 0xb8643a, x, 0, z); B(g, 0.36, 0.04, 0.36, 0x5a3a22, x, 0.4, z); B(g, 0.5, 0.45, 0.5, 0x4f9a3e, x, 0.44, z); B(g, 0.34, 0.3, 0.34, 0x6cbf54, x, 0.89, z); }
function chair(g, x, z, rot, c) { const q = new THREE.Group(); q.position.set(x, 0, z); q.rotation.y = rot; g.add(q); for (const [a, b] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) B(q, 0.06, 0.42, 0.06, 0x555a60, a * 0.2, 0, b * 0.2); B(q, 0.5, 0.08, 0.5, c, 0, 0.42, 0); B(q, 0.5, 0.5, 0.06, c, 0, 0.5, -0.22); return q; }
function bench(g, x, z, len, c) { for (const a of [-1, 1]) B(g, 0.08, 0.4, 0.4, 0x555a60, x + a * (len / 2 - 0.15), 0, z); B(g, len, 0.08, 0.46, c, x, 0.4, z); B(g, len, 0.42, 0.06, c, x, 0.48, z - 0.2); }

function hospitalRoom(info) {
  const g = new THREE.Group(), W = 9, D = 6.4, H = 3.3, bz = -D / 2;
  shell(g, W, D, H, 0xd5e9e2, 0xc4ddd4, 0xf2f6f4, 0x8fb8aa);
  // 奥の壁の赤十字
  B(g, 1.1, 1.1, 0.05, 0xffffff, -0.6, 1.7, bz + 0.025); B(g, 0.8, 0.24, 0.03, 0xe03a3a, -0.6, 2.13, bz + 0.065); B(g, 0.24, 0.8, 0.03, 0xe03a3a, -0.6, 1.85, bz + 0.065);
  // ベッド 2 台（頭は奥の壁）とあいだのついたて
  for (const x of [1.5, 3.3]) {
    B(g, 1.12, 0.95, 0.08, 0xb9c6ce, x, 0, bz + 0.04); // 頭の板
    const z = bz + 0.08 + 1.05;
    for (const [a, b] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) B(g, 0.08, 0.32, 0.08, 0x9aa7b0, x + a * 0.5, 0, z + b * 0.97);
    B(g, 1.1, 0.12, 2.1, 0xb9c6ce, x, 0.32, z); B(g, 1.0, 0.16, 2.0, 0xffffff, x, 0.44, z);
    B(g, 0.66, 0.12, 0.34, 0xf4f8ff, x, 0.6, bz + 0.08 + 0.32); B(g, 1.02, 0.06, 1.15, 0x7fb3e6, x, 0.6, z + 0.38);
  }
  for (let k = 0; k < 3; k++) B(g, 0.06, 1.55, 0.58, 0xbfe0ee, 2.4, 0.06, bz + 0.5 + k * 0.6); B(g, 0.3, 0.06, 1.8, 0x9aa7b0, 2.4, 0, bz + 1.1); // ついたて（足の台つき）
  // 先生の机（奥の壁につける）・パソコン・いす
  const dz = bz + 0.4;
  for (const [a, b] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) B(g, 0.07, 0.72, 0.07, 0x8a6a48, -3.0 + a * 0.75, 0, dz + b * 0.33);
  B(g, 1.6, 0.06, 0.8, 0xc9a26b, -3.0, 0.72, dz); B(g, 0.1, 0.12, 0.1, 0x333333, -3.2, 0.78, dz - 0.15); B(g, 0.56, 0.36, 0.05, 0x2b2f3a, -3.2, 0.9, dz - 0.15);
  B(g, 0.5, 0.3, 0.02, 0x7fc4f0, -3.2, 0.93, dz - 0.115); B(g, 0.36, 0.03, 0.2, 0x444444, -2.6, 0.78, dz + 0.1);
  chair(g, -3.0, dz + 0.85, Math.PI, 0x5aa0d8);
  if (!info.staff[0][1] || info.staff[0][1] === '募集中') B(g, 0.5, 0.18, 0.04, label('募集中', 0.5, 0.18, '#fff3c4', '#b4561c'), -2.55, 0.78, dz - 0.05); // 机の上の札
  // 左の壁の薬だな（ガラスの戸）
  const cx = -W / 2 + 0.25;
  B(g, 0.5, 1.9, 1.4, 0xffffff, cx, 0, -1.2); for (let k = 0; k < 2; k++) B(g, 0.02, 0.8, 0.62, 0xa8d8ee, cx + 0.26, 0.95, -1.2 - 0.33 + k * 0.66);
  for (let k = 0; k < 4; k++) B(g, 0.14, 0.2, 0.14, [0xf06a6a, 0x6ac0f0, 0xf6d36a, 0x8ad87a][k], cx + 0.05, 1.9, -1.65 + k * 0.3); // たなの上のびん
  // 待合のベンチと植木
  bench(g, -2.4, 1.9, 2.0, 0x6cb4e4); plant(g, -4.05, 2.7); plant(g, 4.1, -2.85);
  return { g, W, D };
}

function pharmacyRoom(info) {
  const g = new THREE.Group(), W = 8, D = 6, H = 3.2, bz = -D / 2;
  shell(g, W, D, H, 0xd8b07a, 0xcaa06a, 0xfff6e8, 0x9a7a52);
  // 奥の壁のたな 3 つ（板と箱）
  const COL = [0xf06a6a, 0x6ac0f0, 0xf6d36a, 0x8ad87a, 0xb48ae6, 0xffa64d, 0xffffff];
  [-2.2, -0.4, 1.4].forEach((x, u) => {
    B(g, 1.7, 2.2, 0.06, 0xe8d6b8, x, 0, bz + 0.03); for (const a of [-1, 1]) B(g, 0.06, 2.2, 0.45, 0xc9a26b, x + a * 0.82, 0, bz + 0.06 + 0.225);
    for (let s = 0; s < 4; s++) {
      const y = 0.15 + s * 0.52; B(g, 1.58, 0.04, 0.45, 0xc9a26b, x, y, bz + 0.06 + 0.225);
      for (let k = 0; k < 5; k++) { const h = 0.22 + ((k + s + u) % 3) * 0.05; B(g, 0.22, h, 0.22, COL[(k * 3 + s * 2 + u) % COL.length], x - 0.6 + k * 0.3, y + 0.04, bz + 0.06 + 0.2); }
    }
  });
  // たなの上の札「くすり」と緑の十字
  B(g, 2.4, 0.5, 0.05, label('くすり', 2.4, 0.5, '#3a9a5a', '#ffffff'), -0.4, 2.45, bz + 0.025);
  B(g, 0.6, 0.6, 0.05, 0xffffff, 2.9, 1.9, bz + 0.025); B(g, 0.44, 0.14, 0.03, 0x3a9a5a, 2.9, 2.13, bz + 0.065); B(g, 0.14, 0.44, 0.03, 0x3a9a5a, 2.9, 1.98, bz + 0.065);
  // カウンターとレジ
  B(g, 3.6, 1.0, 0.7, 0xf2e2c4, -0.4, 0, -0.9); B(g, 3.7, 0.06, 0.78, 0xc9a26b, -0.4, 1.0, -0.9);
  B(g, 0.42, 0.24, 0.32, 0x4a4f58, 0.7, 1.06, -0.95); B(g, 0.3, 0.12, 0.04, 0x9fe0a8, 0.7, 1.3, -1.06);
  B(g, 0.5, 0.06, 0.36, 0xffffff, -1.2, 1.06, -0.9); // くすりのふくろ
  if (!info.staff[0][1] || info.staff[0][1] === '募集中') B(g, 0.6, 0.2, 0.04, label('募集中', 0.6, 0.2, '#fff3c4', '#b4561c'), -0.4, 1.06, -0.62);
  // 待合・植木・左の壁のポスター
  bench(g, -2.3, 1.7, 1.8, 0x7ac08a); plant(g, 3.55, -2.0); plant(g, -3.55, 2.55);
  B(g, 0.03, 0.45, 1.0, label('手洗い', 1.0, 0.45, '#e8f6ff', '#2f86c8'), -W / 2 + 0.015, 1.5, -0.6);
  return { g, W, D };
}

// ---------- 島の模型の写し（競技場・動物園・野菜畑・直売所） ----------
function centered(obj) {
  const holder = new THREE.Group(), c = obj.clone(true);
  c.traverse((o) => { if (o.isCSS2DObject || o.isLight) o.visible = false; if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  holder.add(c); holder.updateMatrixWorld(true);
  const b = new THREE.Box3().setFromObject(holder), ctr = b.getCenter(new THREE.Vector3());
  c.position.x -= ctr.x; c.position.z -= ctr.z; c.position.y -= b.min.y;
  const size = b.getSize(new THREE.Vector3());
  // 下に草の台（模型の下の面にぴったり）
  const base = new THREE.Mesh(new THREE.BoxGeometry(size.x * 1.08 + 1, 0.3, size.z * 1.08 + 1), lam(0x86c45a)); base.position.y = -0.15; base.receiveShadow = true; holder.add(base);
  return { g: holder, W: size.x, D: size.z, H: size.y };
}

// ---------- カード ----------
const CSS = `.fcard{position:fixed;inset:0;z-index:1000;display:flex;align-items:center;justify-content:center;background:rgba(24,18,10,.45)}
.fcard *{box-sizing:border-box}
.fc-box{width:min(460px,calc(100vw - 16px));max-height:calc(100dvh - 16px);display:flex;flex-direction:column;background:#fffaf0;border-radius:16px;overflow:hidden;box-shadow:0 8px 28px rgba(0,0,0,.35);font:700 14px/1.45 "BIZ UDPGothic","Yu Gothic",sans-serif;color:#3a2a1a}
.fc-top{display:flex;align-items:center;gap:8px;padding:6px 6px 6px 14px;white-space:nowrap}
.fc-top b{font:900 18px/1.2 "BIZ UDPGothic","Yu Gothic",sans-serif}.fc-top span{flex:1;min-width:0;overflow:hidden;font-size:12px;color:#8a7a66}
.fc-close{flex:none;width:40px;height:40px;border:0;border-radius:12px;background:#efe4d0;color:#5a4630;display:flex;align-items:center;justify-content:center;cursor:pointer}
.fc-view{position:relative;height:min(300px,40dvh);background:#2b2f3a;touch-action:none;cursor:grab}
.fc-rows{padding:8px 12px 12px;display:flex;flex-direction:column;gap:4px}
.fc-row{display:flex;align-items:center;gap:8px;white-space:nowrap;min-width:0}
.fc-row i{flex:none;font-style:normal;font-size:12px;padding:1px 8px;border-radius:9px;background:#efe4d0;color:#6a5236}
.fc-row i.can{background:#dcefd8;color:#3a7a3a}.fc-row em{font-style:normal;color:#b4561c}
@media (max-width:400px){.fc-box{font-size:13px}.fc-top b{font-size:17px}.fc-row{gap:6px}.fc-row i{font-size:11px;padding:1px 6px}}`;
function addCss() { if (document.getElementById('fc-css')) return; const s = document.createElement('style'); s.id = 'fc-css'; s.textContent = CSS; document.head.append(s); }

let openNow = null;
// kind：hospital / pharmacy / stadium / zoo / garden / stand。model：外の施設の模型（島に置いてある Object3D）
export function openFacility(kind, { config, model } = {}) {
  const info = facilityInfo(kind, config); if (!info) return null;
  if (openNow) openNow.close();
  addCss();
  const box = document.createElement('div'); box.className = 'fcard'; box.setAttribute('role', 'dialog'); box.setAttribute('aria-modal', 'true'); box.setAttribute('aria-label', info.name);
  const room = kind === 'hospital' || kind === 'pharmacy';
  box.innerHTML = `<div class="fc-box"><div class="fc-top"><b></b><span>${room ? 'ドラッグで中を見られます' : 'ドラッグで回して見られます'}</span><button type="button" class="fc-close" aria-label="閉じる" title="閉じる">${icon('x', { size: 20 })}</button></div><div class="fc-view"></div><div class="fc-rows"></div></div>`;
  box.querySelector('.fc-top b').textContent = info.name;
  const rows = box.querySelector('.fc-rows');
  const addRow = (tag, text, cls = '', hot = false) => { const r = document.createElement('div'); r.className = 'fc-row'; const i = document.createElement('i'); i.className = cls; i.textContent = tag; const s = document.createElement(hot ? 'em' : 'span'); s.textContent = text; r.append(i, s); rows.append(r); };
  for (const [role, v] of info.staff) addRow(role, v, '', v === '募集中');
  for (const c of info.can) addRow('できること', c, 'can');
  document.body.append(box);
  const view = box.querySelector('.fc-view');

  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2)); renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.setClearColor(room ? 0x2b2f3a : 0xa9d8f2); view.append(renderer.domElement);
  const scene = new THREE.Scene();
  const R = room ? (kind === 'hospital' ? hospitalRoom(info) : pharmacyRoom(info)) : model ? centered(model) : null;
  if (!R) { box.remove(); return null; }
  scene.add(R.g);
  scene.add(new THREE.HemisphereLight(0xfff6e8, 0x5a4a3a, 1.05));
  const span = Math.max(R.W, R.D), sun = new THREE.DirectionalLight(0xfff0d8, 1.5); sun.position.set(span * 0.5, span * 1.1 + 4, span * 0.8); sun.castShadow = true;
  const sr = span / 2 + 2; sun.shadow.mapSize.set(2048, 2048); Object.assign(sun.shadow.camera, { left: -sr, right: sr, top: sr, bottom: -sr, far: span * 4 + 20 }); sun.shadow.bias = -0.0008; sun.shadow.normalBias = 0.02; scene.add(sun);
  const cam = new THREE.PerspectiveCamera(38, 1, 0.1, span * 10 + 100);
  const orbit = new OrbitControls(cam, renderer.domElement);
  orbit.enablePan = false; orbit.enableDamping = true;
  if (room) { orbit.minPolarAngle = 0.5; orbit.maxPolarAngle = 1.2; orbit.minAzimuthAngle = -0.2; orbit.maxAzimuthAngle = 1.2; orbit.target.set(0, 0.9, 0); }
  else { orbit.minPolarAngle = 0.35; orbit.maxPolarAngle = 1.25; orbit.target.set(0, Math.min(R.H * 0.3, span * 0.12), 0); }
  const size = () => {
    const Wp = view.clientWidth || 300, Hp = view.clientHeight || 300;
    renderer.setSize(Wp, Hp); cam.aspect = Wp / Hp; cam.updateProjectionMatrix();
    const halfW = Math.hypot(R.W, R.D) / 2 + 0.4, halfH = (room ? Math.max(R.W, R.D) / 2 + 0.6 : Math.max(R.W, R.D) * 0.42 + 0.5), vf = THREE.MathUtils.degToRad(cam.fov) / 2, hf = Math.atan(Math.tan(vf) * cam.aspect);
    const dist = Math.max(halfH / Math.tan(vf), halfW / Math.tan(hf)) * (room ? 0.98 : 0.92);
    orbit.minDistance = dist * 0.5; orbit.maxDistance = dist * 1.6;
    const dir = room ? new THREE.Vector3(0.55, 0.62, 1) : new THREE.Vector3(0.6, 0.85, 1);
    cam.position.copy(dir.setLength(dist).add(orbit.target)); orbit.update();
  };
  const ro = new ResizeObserver(size); ro.observe(view); size();
  let open = true;
  renderer.setAnimationLoop(() => { if (!open) return; orbit.update(); renderer.render(scene, cam); });
  const close = () => {
    if (!open) return; open = false; renderer.setAnimationLoop(null); ro.disconnect(); orbit.dispose();
    if (room) R.g.traverse((o) => { if (o.isMesh) { o.geometry.dispose(); if (o.material.map) o.material.map.dispose(); o.material.dispose(); } });
    renderer.dispose(); box.remove(); document.removeEventListener('keydown', onKey); if (openNow && openNow.box === box) openNow = null;
  };
  const onKey = (e) => { if (e.key === 'Escape') close(); };
  document.addEventListener('keydown', onKey);
  box.querySelector('.fc-close').onclick = close;
  box.addEventListener('pointerdown', (e) => { if (e.target === box) close(); }); // カードの外を押すと閉じる
  openNow = { box, close, cam, orbit, kind };
  window.__facility = openNow; // 確かめ用
  return openNow;
}

// 押した所の施設（いちばん手前）。facs：[{ kind, box: Box3（世界の座標）, model }]
const _v = new THREE.Vector3();
export function facilityHit(ray, facs) {
  let best = null;
  for (const f of facs || []) { const p = ray.intersectBox(f.box, _v); if (!p) continue; const d = p.distanceTo(ray.origin); if (!best || d < best.d) best = { f, d }; }
  return best;
}
// 遊ぶの村・トップの家並み（buildVillage の戻り）の施設。ゲームセンターは入れない
export function villageFacilities(V) {
  const out = [], add = (kind, o) => { if (!o || !o.group) return; o.group.updateWorldMatrix(true, true); out.push({ kind, box: new THREE.Box3().setFromObject(o.group), model: o.group }); };
  add('hospital', V.hospital); add('stadium', V.stadium);
  if (V.extras) { add('pharmacy', V.extras.pharmacy); add('zoo', V.extras.zoo); }
  return out;
}

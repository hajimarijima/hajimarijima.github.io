// 島の施設を押した時のカード（トップの島 js/town.js と、遊ぶの村 js/play/main.js から開く）。
//   名前・中の様子（3D。ドラッグで回して見る）・いる人（決まっていれば名前、いなければ「募集中」）・できること。
//   病院と薬局は中の部屋を組む（facilityrooms.js。島の建物の外と同じ幅・奥行き・高さ。手前と右はあけて中が見える）。
//   病院は「外来（1 階）」「病棟（2〜5 階）」をカードの中のボタンで切り替える。
//   競技場・動物園・釣り場（js/fishspot.js）は外の施設なので、その建物の模型（島に置いてある物の写し）をそのまま回して見せる。
//   ゲームセンターはここでは開かない（押すとゲーセンの画面へ直接行く。ゲーセン担当の作業）。
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { icon } from './icons.js';
import { hospitalOutpatient, hospitalWard, pharmacyRoom } from './facilityrooms.js';

const PRICE = 3; // 薬の値段（js/play/sickness.js の SICK.MEDICINE_PRICE と同じ）
const nm = (s) => (s && typeof s === 'object' ? s.display || s.name || '' : String(s || ''));
const list = (x) => (Array.isArray(x) ? x : x ? [x] : []).map(nm).filter(Boolean);
// 「〇〇さん」か「〇〇さん ほか n 人」（1 行に収める）
const who = (arr) => (arr.length ? `${arr[0]}${arr.length > 1 ? ` ほか ${arr.length - 1} 人` : ''}` : '');

// 競技場の試合の結果（ためし・管理者だけ。js/stadiumtop.js）：端末の中（localStorage）に今日の分だけ残す。サーバーには書かない
const SR_KEY = 'stadium_results_v1';
const jstDay = () => new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10);
export function saveStadiumResult(r) {
  try {
    const d = jstDay(); let o = JSON.parse(localStorage.getItem(SR_KEY) || 'null');
    if (!o || o.date !== d || !Array.isArray(o.list)) o = { date: d, list: [] };
    o.list = o.list.filter((x) => x.start !== r.start).concat([{ start: r.start, hour: r.hour, sport: r.sport, text: r.text, mvp: r.mvp || '' }]).slice(-8);
    localStorage.setItem(SR_KEY, JSON.stringify(o));
  } catch (e) { /* 残せなくても試合はそのまま */ }
}
export function stadiumResults() {
  try { const o = JSON.parse(localStorage.getItem(SR_KEY) || 'null'); return o && o.date === jstDay() && Array.isArray(o.list) ? o.list.slice().sort((a, b) => b.start - a.start) : []; } catch (e) { return []; }
}
// 1 行に収める：はみ出す時は字を少しずつ小さく（10px まで）
function fitLine(el, min = 10) { let fs = parseFloat(getComputedStyle(el).fontSize) || 14; while (el.scrollWidth > el.clientWidth + 0.5 && fs > min) { fs -= 0.5; el.style.fontSize = fs + 'px'; } }

// 施設ごとの文（1 行ずつ）
export function facilityInfo(kind, config) {
  const cfg = config || {}, V = cfg.village || {}, sk = (V.sickness && V.sickness.staff) || {};
  const row = (role, arr) => [role, arr.length ? who(arr) : '募集中'];
  switch (kind) {
    case 'hospital': {
      const d = list(sk.director), docs = [...list(sk.doctors), ...list(sk.nurses)];
      return { name: '病院', staff: [row('院長', d), row('医師・看護師', docs)], can: ['かぜの村人を診てもらうと、すぐ治る', '先生がいない時は、待合で待てば治る'] };
    }
    case 'pharmacy': return { name: '薬局', staff: [row('薬剤師', list(sk.pharmacists))], can: [`かぜ薬を買える（${PRICE} コイン）`, '薬剤師がいない時は、自動の売り場'] };
    case 'stadium': return { name: '競技場', staff: [row('管理人', list(V.stadium && V.stadium.staff))], can: ['村人がサッカー・野球・テニスで遊ぶ', '試合のない人は観客席で応援する'] };
    case 'zoo': return { name: '動物園', staff: [row('飼育員', list(V.zoo && V.zoo.staff))], can: ['ゾウ・キリン・ペンギン・サルがいる', '囲いのまわりを歩いて見られる'] };
    case 'fishing': return { name: '釣り場', staff: [], can: ['釣りは「遊ぶ」の釣りタブでできる', '桟橋から海をながめられる'] };
    default: return null;
  }
}

// ---------- 中の部屋（病院の外来・病棟、薬局）は facilityrooms.js（島の建物の外と同じ大きさ） ----------
const lam = (c) => new THREE.MeshLambertMaterial({ color: c });

// ---------- 島の模型の写し（競技場・動物園・釣り場） ----------
function centered(obj) {
  const holder = new THREE.Group(), c = obj.clone(true);
  c.traverse((o) => { if (o.isCSS2DObject || o.isLight) o.visible = false; if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  holder.add(c); holder.updateMatrixWorld(true);
  const b = new THREE.Box3().setFromObject(holder), ctr = b.getCenter(new THREE.Vector3());
  c.position.x -= ctr.x; c.position.z -= ctr.z; c.position.y -= obj.userData.noBase ? 0 : b.min.y;
  const size = b.getSize(new THREE.Vector3());
  // 下に草の台（模型の下の面にぴったり）
  if (!obj.userData.noBase) { const base = new THREE.Mesh(new THREE.BoxGeometry(size.x * 1.08 + 1, 0.3, size.z * 1.08 + 1), lam(0x86c45a)); base.position.y = -0.15; base.receiveShadow = true; holder.add(base); }
  return { g: holder, W: size.x, D: size.z, H: size.y };
}

// ---------- カード ----------
const CSS = `.fcard{position:fixed;inset:0;z-index:1000;display:flex;align-items:center;justify-content:center;background:rgba(24,18,10,.45)}
.fcard *{box-sizing:border-box}
.fc-box{width:min(460px,calc(100vw - 16px));max-height:calc(100dvh - 16px);display:flex;flex-direction:column;background:#fffaf0;border-radius:16px;overflow:hidden;box-shadow:0 8px 28px rgba(0,0,0,.35);font:700 14px/1.45 "BIZ UDPGothic","Yu Gothic",sans-serif;color:#3a2a1a}
.fc-top{display:flex;align-items:center;gap:8px;padding:6px 6px 6px 14px;white-space:nowrap}
.fc-top b{font:900 18px/1.2 "BIZ UDPGothic","Yu Gothic",sans-serif}.fc-top span{flex:1;min-width:0;overflow:hidden;font-size:12px;color:#8a7a66}
.fc-close{flex:none;width:40px;height:40px;border:0;border-radius:12px;background:#efe4d0;color:#5a4630;display:flex;align-items:center;justify-content:center;cursor:pointer}
.fc-tabs{display:flex;gap:6px;padding:0 10px 8px}
.fc-tabs button{flex:1 1 0;min-width:0;height:36px;border:0;border-radius:10px;background:#efe4d0;color:#6a5236;font:800 14px/1 "BIZ UDPGothic","Yu Gothic",sans-serif;white-space:nowrap;cursor:pointer;box-shadow:inset 0 -3px 0 rgba(0,0,0,.12)}
.fc-tabs button[aria-pressed="true"]{background:#3a9a7a;color:#fff;box-shadow:inset 0 -3px 0 rgba(0,0,0,.22)}
.fc-view{position:relative;height:min(300px,40dvh);background:#2b2f3a;touch-action:none;cursor:grab}
.fc-rows{padding:8px 12px 12px;display:flex;flex-direction:column;gap:4px}
.fc-row{display:flex;align-items:center;gap:8px;white-space:nowrap;min-width:0}
.fc-row i{flex:none;font-style:normal;font-size:12px;padding:1px 8px;border-radius:9px;background:#efe4d0;color:#6a5236}
.fc-row i.can{background:#dcefd8;color:#3a7a3a}.fc-row i.game{background:#fde3c0;color:#a0561c}.fc-row em{font-style:normal;color:#b4561c}
@media (max-width:400px){.fc-box{font-size:13px}.fc-top b{font-size:17px}.fc-row{gap:6px}.fc-row i{font-size:11px;padding:1px 6px}}`;
// 部屋をしまう（形と字の札の絵。色だけの材料は facilityrooms.js で使い回すので残す）
function dispose(g) { g.traverse((o) => { if (o.isMesh) { o.geometry.dispose(); if (o.material.map) { o.material.map.dispose(); o.material.dispose(); } } }); }
function addCss() { if (document.getElementById('fc-css')) return; const s = document.createElement('style'); s.id = 'fc-css'; s.textContent = CSS; document.head.append(s); }

let openNow = null;
// kind：hospital / pharmacy / stadium / zoo / fishing。model：外の施設の模型（島に置いてある Object3D）
export function openFacility(kind, { config, model } = {}) {
  const info = facilityInfo(kind, config); if (!info) return null;
  if (openNow) openNow.close();
  addCss();
  const box = document.createElement('div'); box.className = 'fcard'; box.setAttribute('role', 'dialog'); box.setAttribute('aria-modal', 'true'); box.setAttribute('aria-label', info.name);
  const room = kind === 'hospital' || kind === 'pharmacy';
  const tabHtml = kind === 'hospital' ? '<div class="fc-tabs" role="group" aria-label="見る所"><button type="button" data-part="out" aria-pressed="true">外来（1 階）</button><button type="button" data-part="ward" aria-pressed="false">病棟（2〜5 階）</button></div>' : '';
  box.innerHTML = `<div class="fc-box"><div class="fc-top"><b></b><span>${room ? 'ドラッグで中を見られます' : 'ドラッグで回して見られます'}</span><button type="button" class="fc-close" aria-label="閉じる" title="閉じる">${icon('x', { size: 20 })}</button></div>${tabHtml}<div class="fc-view"></div><div class="fc-rows"></div></div>`;
  const tabs = box.querySelector('.fc-tabs');
  box.querySelector('.fc-top b').textContent = info.name;
  const rows = box.querySelector('.fc-rows');
  const addRow = (tag, text, cls = '', hot = false) => { const r = document.createElement('div'); r.className = 'fc-row'; const i = document.createElement('i'); i.className = cls; i.textContent = tag; const s = document.createElement(hot ? 'em' : 'span'); s.textContent = text; r.append(i, s); rows.append(r); };
  for (const [role, v] of info.staff) addRow(role, v, '', v === '募集中');
  // 競技場：今日の試合の結果（試合を見た端末だけ。新しい順に 4 つまで）
  const fitRows = [];
  if (kind === 'stadium') for (const r of stadiumResults().slice(0, 4)) {
    addRow('今日の試合', `${r.hour}時 ${String(r.text).replace('チームの勝ち', 'の勝ち').replace(/ - /g, '-')}${r.mvp && r.sport !== 'sprint' ? `・MVP ${r.mvp}` : ''}`, 'game');
    const s = rows.lastChild.lastChild; s.style.overflow = 'hidden'; s.style.minWidth = '0'; s.style.flex = '1'; fitRows.push(s);
  }
  for (const c of info.can) addRow('できること', c, 'can');
  document.body.append(box);
  for (const s of fitRows) fitLine(s);
  const view = box.querySelector('.fc-view');

  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2)); renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.setClearColor(room ? 0x2b2f3a : 0xa9d8f2); view.append(renderer.domElement);
  const scene = new THREE.Scene();
  scene.add(new THREE.HemisphereLight(0xfff8ee, 0x4a3e32, room ? 0.78 : 1.0));
  const sun = new THREE.DirectionalLight(0xfff0d8, room ? 1.9 : 1.5); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.02;
  scene.add(sun, sun.target);
  const cam = new THREE.PerspectiveCamera(38, 1, 0.1, 400);
  const orbit = new OrbitControls(cam, renderer.domElement);
  orbit.enablePan = false; orbit.enableDamping = true;
  let R = null, part = 'out';
  // 部屋（または模型）を組んで、明かりとカメラを大きさに合わせる
  const build = () => {
    if (R) { scene.remove(R.g); if (room) dispose(R.g); }
    if (room) {
      R = kind === 'pharmacy' ? pharmacyRoom() : part === 'ward' ? hospitalWard() : hospitalOutpatient();
      R.W = R.x1 - R.x0; R.D = R.z1 - R.z0; R.cx = (R.x0 + R.x1) / 2; R.cz = (R.z0 + R.z1) / 2;
    } else { R = model ? centered(model) : null; if (R) { R.cx = 0; R.cz = 0; } }
    if (!R) return false;
    scene.add(R.g);
    const span = Math.max(R.W, R.D), sr = span / 2 + 2;
    sun.position.set(R.cx + span * 0.35, span * 0.9 + 6, R.cz + span * 0.6); sun.target.position.set(R.cx, 0, R.cz);
    Object.assign(sun.shadow.camera, { left: -sr, right: sr, top: sr, bottom: -sr, near: 0.5, far: span * 3 + 30 }); sun.shadow.camera.updateProjectionMatrix();
    cam.far = span * 10 + 100;
    if (room) { orbit.minPolarAngle = 0.5; orbit.maxPolarAngle = 1.2; orbit.minAzimuthAngle = -0.2; orbit.maxAzimuthAngle = 1.2; orbit.target.set(R.cx, 1.0, R.cz); }
    else { orbit.minPolarAngle = 0.35; orbit.maxPolarAngle = 1.25; orbit.target.set(0, Math.min(R.H * 0.35, Math.max(span * 0.12, 1.0)), 0); }
    return true;
  };
  if (!build()) { renderer.dispose(); box.remove(); return null; }
  const size = () => {
    const Wp = view.clientWidth || 300, Hp = view.clientHeight || 300;
    renderer.setSize(Wp, Hp); cam.aspect = Wp / Hp; cam.updateProjectionMatrix();
    const vf = THREE.MathUtils.degToRad(cam.fov) / 2, hf = Math.atan(Math.tan(vf) * cam.aspect);
    let dist, dir;
    if (room) { // 斜め前から見た時の、床の 4 すみと壁の上が画面に入る距離
      dir = new THREE.Vector3(R.W > R.D * 1.6 ? 0.28 : 0.55, R.W > R.D * 1.6 ? 0.8 : 0.66, 1).normalize(); // 横に長い部屋（外来）は前寄りから
      const fwd = dir.clone().negate(), right = new THREE.Vector3().crossVectors(fwd, new THREE.Vector3(0, 1, 0)).normalize(), up = new THREE.Vector3().crossVectors(right, fwd);
      dist = 0;
      for (const x of [R.x0, R.x1]) for (const z of [R.z0, R.z1]) for (const y of [0, R.H]) {
        const p = new THREE.Vector3(x, y, z).sub(orbit.target), px = Math.abs(p.dot(right)), py = Math.abs(p.dot(up)), pz = p.dot(fwd);
        dist = Math.max(dist, px / Math.tan(hf) - pz, py / Math.tan(vf) - pz);
      }
      dist *= 1.02;
    } else {
      const halfW = Math.hypot(R.W, R.D) / 2 + 0.4, halfH = Math.max(Math.max(R.W, R.D) * 0.42 + 0.5, R.H * 0.9 + 0.6); // 小さくて背の高い物も上が切れない
      dist = Math.max(halfH / Math.tan(vf), halfW / Math.tan(hf)) * 0.92; dir = new THREE.Vector3(0.6, 0.85, 1);
    }
    orbit.minDistance = dist * 0.45; orbit.maxDistance = dist * 1.5;
    cam.position.copy(dir.setLength(dist).add(orbit.target)); orbit.update();
  };
  const ro = new ResizeObserver(size); ro.observe(view); size();
  // 病院：外来・病棟の切り替え
  if (tabs) tabs.querySelectorAll('button').forEach((b) => { b.onclick = () => { if (b.dataset.part === part) return; part = b.dataset.part; tabs.querySelectorAll('button').forEach((x) => x.setAttribute('aria-pressed', String(x === b))); build(); size(); }; });
  let open = true;
  renderer.setAnimationLoop(() => { if (!open) return; orbit.update(); renderer.render(scene, cam); });
  const close = () => {
    if (!open) return; open = false; renderer.setAnimationLoop(null); ro.disconnect(); orbit.dispose();
    if (room) dispose(R.g);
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
const _v = new THREE.Vector3(), _s = new THREE.Vector3();
export function facilityHit(ray, facs) {
  let best = null;
  const hits = [];
  for (const f of facs || []) { const p = ray.intersectBox(f.box, _v); if (p) hits.push({ f, d: p.distanceTo(ray.origin) }); }
  for (const h of hits) if (!best || h.d < best.d) best = h;
  // 大きな施設の箱と、その箱に重なる小さな施設の両方に当たっていれば、小さい方
  const vol = (b) => { const s = b.getSize(_s); return s.x * s.z; };
  if (best) for (const h of hits) if (h !== best && vol(h.f.box) * 4 < vol(best.f.box) && best.f.box.intersectsBox(h.f.box)) best = h;
  return best;
}
// 遊ぶの村・トップの家並み（buildVillage の戻り）の施設。ゲームセンターは入れない
export function villageFacilities(V) {
  const out = [], add = (kind, o) => { if (!o || !o.group) return; o.group.updateWorldMatrix(true, true); out.push({ kind, box: new THREE.Box3().setFromObject(o.group), model: o.group }); };
  add('hospital', V.hospital); add('stadium', V.stadium);
  if (V.extras) { add('pharmacy', V.extras.pharmacy); add('zoo', V.extras.zoo); }
  if (V.planetarium) { add('planetarium', V.planetarium); out[out.length - 1].open = V.planetarium.open; } // プラネタリウム：カードでなく、押すとすぐ中（js/planetarium.js）
  return out;
}

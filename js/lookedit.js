// 自分の村人のページ（me.html）の「見た目を変える」：肌・髪型・髪の色・目・まゆ・まつ毛・口・ほっぺ・ひげ・めがね・スキンの帽子。
// 選ぶたびに 3D の村人がその場で変わる（ドラッグで回す・正面／横／後ろのボタン・かんむりを重ねて見る）。
// 絵は js/skingen.js の makeSkin(シード, 体の種類, opt)。服・体の形・身長はそのまま（服は着せ替えで変える）。
// 保存は受け口の /me/settings に { look: opt }（tools/webhook/worker.mjs の cleanLook）。次の日の島で v.look.opt に入る（tools/oremode.js）
import * as THREE from 'three';
import { esc, lookDataUrl, loadImage } from './common.js';
import { makeCharacter, animate, setArmor, chibiOf } from './character.js';
import { LOOK_PARTS, cleanLookOpt } from './skingen.js';

const TAB = { sk: '肌', hs: '髪型', hc: '髪の色', es: '目の形', ec: '目の色', br: 'まゆ', la: 'まつ毛', mo: '口', ch: 'ほっぺ', fa: 'ひげ', gs: 'めがね', ht: '帽子' }; // めがねの色（gl）は「めがね」のタブの下に出す（タブの字が 1 行に入るように）
// 選ぶ物の見本の絵：顔だけ（髪型は頭まるごと）。どこを切り取るか
const FACE_ONLY = new Set(['es', 'ec', 'br', 'la', 'mo', 'ch', 'fa', 'gs']);

// 髪型の見本：3D の頭と肩を斜め前から撮った小さな絵（1 つの描き手を使い回す。同じ見た目は覚えておく）
export const HS_PX = 96, HS_W = 168; // 1 つの絵に 2 つ：左は斜め前、右は斜めうしろ（ポニー・おだんご・三つ編みのうしろも分かる）
let TR = null;
const shotCache = {};
export function headShot(S, chibi = false) {
  const key = S.url + (chibi ? ':c' : '');
  if (shotCache[key]) return shotCache[key];
  return (shotCache[key] = loadImage(S.url).then((img) => {
    if (!TR) {
      const r = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
      r.setPixelRatio(1); r.setSize(HS_PX, HS_PX);
      const s = new THREE.Scene();
      s.add(new THREE.HemisphereLight(0xffffff, 0x8a9a7a, 1.35));
      const d = new THREE.DirectionalLight(0xffffff, 1.5); d.position.set(-2, 4, 3); s.add(d);
      const c = new THREE.PerspectiveCamera(30, 1, 0.1, 20);
      TR = { r, s, c };
    }
    const ch = makeCharacter(S.url, { slim: S.slim, chibi });
    const tex = new THREE.CanvasTexture(img); // 読みこみ済みの絵をすぐ使う（TextureLoader を待たない）
    tex.magFilter = THREE.NearestFilter; tex.minFilter = THREE.NearestFilter; tex.generateMipmaps = false; tex.colorSpace = THREE.SRGBColorSpace;
    ch.traverse((m) => { if (m.isMesh && m.material && m.material.map) { m.material = m.material.clone(); m.material.map = tex; } });
    // 動かさない立ち姿のまま撮る（腕を振る癖の人でも頭の前に腕が来ない）
    TR.s.add(ch);
    const hy = chibi ? 1.25 : 1.52;
    TR.c.position.set(0, hy + 0.32, 2.5); TR.c.lookAt(0, hy - 0.02, 0);
    const out = document.createElement('canvas'); out.width = HS_W; out.height = HS_PX;
    const og = out.getContext('2d');
    for (const [i, yaw] of [[0, 0.62], [1, Math.PI - 0.7]]) {
      ch.rotation.y = yaw; ch.updateMatrixWorld(true);
      TR.r.render(TR.s, TR.c);
      og.drawImage(TR.r.domElement, i * (HS_W - HS_PX), 0);
    }
    TR.s.remove(ch);
    ch.traverse((m) => { if (m.isMesh) m.material.dispose(); }); tex.dispose();
    return out;
  }));
}

// el：入れる場所。v：自分の村人。opt0：今の見た目を変えた所。save(opt)：保存（失敗は throw）。戻り値の文がそのまま出る
export function renderLookEdit(el, v, { opt0 = null, save } = {}) {
  const base = v.look ? { body: v.look.body, seed: v.look.seed } : { body: v.skinBody || 'none', seed: v.skin || 0 };
  let opt = { ...(cleanLookOpt(opt0) || {}) }, saved = JSON.stringify(opt), tab = 'hs', wear = '';
  el.innerHTML = `<div class="lk-top"><div class="lk-view" id="lkview"></div>` +
    `<div class="lk-cam" role="group" aria-label="向き"><button type="button" class="lk-b" data-yaw="0">正面</button><button type="button" class="lk-b" data-yaw="1.5708">横</button><button type="button" class="lk-b" data-yaw="3.1416">後ろ</button><button type="button" class="lk-b lk-w" data-wear="crown">かんむり</button><button type="button" class="lk-b lk-w" data-wear="armor">よろい</button></div></div>` +
    `<div class="lk-side"><div class="lk-tabs" role="tablist">${LOOK_PARTS.filter((p) => TAB[p.k]).map((p) => `<button type="button" role="tab" class="lk-tab" data-k="${p.k}">${esc(TAB[p.k])}</button>`).join('')}</div>` +
    '<div class="lk-opts" id="lkopts"></div>' +
    '<div class="lk-save"><button type="button" class="btn sub" id="lkreset">もとに戻す</button><button type="button" class="savebtn" id="lksave">保存</button></div><p class="muted lk-msg" id="lkmsg" role="status"></p></div>';
  const opts = el.querySelector('#lkopts'), msg = el.querySelector('#lkmsg');
  const L = () => lookDataUrl({ ...base, opt });

  // ---------- 3D ----------
  const view = el.querySelector('#lkview');
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  view.append(renderer.domElement);
  const scene = new THREE.Scene();
  const cam = new THREE.PerspectiveCamera(28, 1, 0.1, 50);
  scene.add(new THREE.HemisphereLight(0xffffff, 0x8a9a7a, 1.3));
  const sun = new THREE.DirectionalLight(0xffffff, 1.6); sun.position.set(2, 4, 3); scene.add(sun);
  const back = new THREE.DirectionalLight(0xffffff, 0.5); back.position.set(-2, 2, -3); scene.add(back);
  const ground = new THREE.Mesh(new THREE.CylinderGeometry(0.8, 0.8, 0.1, 28), new THREE.MeshLambertMaterial({ color: 0x86b85a }));
  ground.position.y = -0.05; scene.add(ground);
  cam.position.set(0, 1.32, 5.2); cam.lookAt(0, 1.12, 0); // かんむりの先まで入る高さ
  let ch = null, yaw = 0, goal = null, drag = null;
  const build = () => {
    const S = L();
    if (ch) scene.remove(ch);
    ch = makeCharacter(S.url, { slim: S.slim, chibi: chibiOf(v) });
    setArmor(ch, wear === 'crown' ? { head: 'gold#f2c230', crown: 1 } : wear === 'armor' ? { body: 'iron#d8dce2', legs: 'iron#d8dce2', feet: 'iron#d8dce2' } : null);
    scene.add(ch);
  };
  view.addEventListener('pointerdown', (e) => { drag = e.clientX; goal = null; view.setPointerCapture(e.pointerId); });
  view.addEventListener('pointermove', (e) => { if (drag != null) { yaw += (e.clientX - drag) * 0.012; drag = e.clientX; } });
  view.addEventListener('pointerup', () => { drag = null; });
  const size = () => { const w = view.clientWidth, h = view.clientHeight; if (!w || !h) return; renderer.setSize(w, h); cam.aspect = w / h; cam.updateProjectionMatrix(); };
  addEventListener('resize', size); size();
  const clock = new THREE.Clock();
  renderer.setAnimationLoop(() => {
    const t = clock.getElapsedTime();
    if (goal != null) { let d = goal - yaw; d = Math.atan2(Math.sin(d), Math.cos(d)); yaw += d * 0.18; if (Math.abs(d) < 0.002) { yaw = goal; goal = null; } }
    if (ch) { ch.rotation.y = yaw; animate(ch, 'idle', t); }
    renderer.render(scene, cam);
  });
  for (const b of el.querySelectorAll('[data-yaw]')) b.onclick = () => { goal = +b.dataset.yaw; };
  for (const b of el.querySelectorAll('[data-wear]')) b.onclick = () => { wear = wear === b.dataset.wear ? '' : b.dataset.wear; showWear(); build(); };
  const showWear = () => { for (const b of el.querySelectorAll('[data-wear]')) b.classList.toggle('on', wear === b.dataset.wear); };

  // ---------- 選ぶ物 ----------
  const thumb = (cv, o, k) => {
    const S = lookDataUrl({ ...base, opt: o });
    if (k === 'hs') { headShot(S, chibiOf(v)).then((img) => { const g = cv.getContext('2d'); g.clearRect(0, 0, cv.width, cv.height); g.drawImage(img, 0, 0, cv.width, cv.height); }); return; } // 髪型は 3D の頭と肩を斜め前から（長さ・結び方が分かる）
    loadImage(S.url).then((img) => {
      const g = cv.getContext('2d'); g.imageSmoothingEnabled = false; g.clearRect(0, 0, cv.width, cv.height);
      if (FACE_ONLY.has(k)) { g.drawImage(img, 8, 10, 8, 6, 0, 0, cv.width, cv.height); g.drawImage(img, 40, 10, 8, 6, 0, 0, cv.width, cv.height); } // 目から口まで
      else { g.drawImage(img, 8, 8, 8, 8, 2, 2, cv.width - 4, cv.height - 4); g.drawImage(img, 40, 8, 8, 8, 0, 0, cv.width, cv.height); } // 頭（重ね層は少し大きく）
    });
  };
  const drawOpts = () => {
    for (const b of el.querySelectorAll('.lk-tab')) { const on = b.dataset.k === tab; b.classList.toggle('on', on); b.setAttribute('aria-selected', on); }
    const P = LOOK_PARTS.find((p) => p.k === tab), cur = L().cur || {};
    const items = P.items.filter((it) => !it.hide && !(P.k === 'ht' && !cur.hasHat && it.v === 'none'));
    opts.className = 'lk-opts' + (P.color ? ' lk-colors' : P.k === 'hs' ? ' lk-hair' : '');
    const btn = (Q, it) => {
      const on = cur[Q.k] === it.v;
      const pic = Q.color ? `<i class="lk-sw" style="background:${it.c}"></i>` : Q.k === 'hs' ? `<canvas class="lk-pic lk-head" width="${HS_W}" height="${HS_PX}"></canvas>` : `<canvas class="pixel lk-pic" width="${FACE_ONLY.has(Q.k) ? 32 : 36}" height="${FACE_ONLY.has(Q.k) ? 24 : 36}"></canvas>`;
      return `<button type="button" class="lk-o${on ? ' on' : ''}" data-k="${Q.k}" data-v="${esc(JSON.stringify(it.v))}" aria-pressed="${on}">${pic}<span>${esc(it.name)}</span></button>`;
    };
    const GL = LOOK_PARTS.find((p) => p.k === 'gl');
    opts.innerHTML = (P.k === 'ht' && !cur.hasHat ? '<p class="muted lk-note">この村人のスキンには帽子がありません</p>' : '') + items.map((it) => btn(P, it)).join('') +
      (P.k === 'gs' ? '<p class="muted lk-note">ふちの色</p>' + GL.items.filter((it) => !it.hide).map((it) => btn(GL, it)).join('') : ''); // めがねの形の下に色
    if (!P.color) for (const b of opts.querySelectorAll('.lk-o')) if (b.querySelector('canvas')) thumb(b.querySelector('canvas'), { ...opt, [P.k]: JSON.parse(b.dataset.v) }, P.k);
  };
  for (const b of el.querySelectorAll('.lk-tab')) b.onclick = () => { tab = b.dataset.k; drawOpts(); };
  opts.onclick = (e) => {
    const b = e.target.closest('.lk-o'); if (!b) return;
    const k = b.dataset.k || tab;
    opt = { ...opt, [k]: JSON.parse(b.dataset.v) };
    // めがね：形を選んだら「なし」の色（前の値 -1）を消す。色を選んだ時にめがねがなければ、ふつうの形でかける
    if (k === 'gs' && opt.gs !== 'none' && opt.gl === -1) delete opt.gl;
    if (k === 'gl' && (L().cur || {}).gs === 'none') opt.gs = 'std';
    msg.textContent = JSON.stringify(opt) === saved ? '' : 'まだ保存していません';
    build(); drawOpts();
  };
  el.querySelector('#lkreset').onclick = () => { opt = {}; msg.textContent = saved === '{}' ? '' : 'もとの見た目にしました（まだ保存していません）'; build(); drawOpts(); };
  el.querySelector('#lksave').onclick = async () => {
    const o = cleanLookOpt(opt) || {};
    msg.textContent = '保存しています…';
    try { msg.textContent = await save(o); saved = JSON.stringify(opt); } catch (err) { msg.textContent = '保存できませんでした：' + err.message; }
  };
  build(); drawOpts(); showWear();
  return { get opt() { return opt; }, setYaw(y) { yaw = y; goal = null; }, setWear(w) { wear = w; showWear(); build(); } };
}

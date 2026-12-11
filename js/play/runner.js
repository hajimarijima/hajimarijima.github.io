// 島ダッシュ（ゲーセン・テスト。12/11 本人）：3 本の道を、自分の村人（自分のスキンの 3D。js/character.js）が奥へ走る。
//   左右のスワイプ・ボタン・矢印キーで道を移り、岩・丸太・柵をよけて島コインを取る。ぶつかると速さが落ちる（止まらない。すぐもどる）。
//   30 秒の時間制（12/11 本人）。時計を取ると +2 秒。スコア＝走った m ＋ コイン × 10。終わったら結果とベスト（この端末）を出す。
//   距離はランキング（この端末）、取ったコインは島コインに（1 回・1 日の上限は js/workshop.js の coin.runner と dayMax。受け口へは終わりに 1 回だけ）。
//   酔わないように：道の点線はなし・床の模様はゆっくり流す（速さの感じは横の木・柵で出す）。画面はゆらさない。
//   村人はいつも進む向きを向く（奥へ走る時は背中がこちら。道を移る時は移る方へ少しだけ向く。横向き・後ろ向きでは走らない）。
//   世界の方が手前へ流れ、村人は z=0 にいる。物は地面に置く（すき間なし）。ぶつかった物は横へはじけて消える（村人にめり込まない）。
import * as THREE from 'three';
import { makeHero } from './hero.js';
import { animate } from '../character.js';
import { sfx, sfxUnlock, sfxPreload } from './arcsfx.js';
import { icon } from '../icons.js';

const LANE = 1.7, SPAWN_Z = -56, KILL_Z = 14, PASS_Z = 0.9, SIDE_SPAN = 66; // PASS_Z：道の物は村人の背中をこえたら消す（手前の操作ボタンの下へ流さない）
const SFX = ['arc-insert', 'arc-tick', 'arc-miss', 'arc-stop', 'arc-small'];

const M = {};
const mat = (c, o = {}) => (M[[c, o.r, o.f, o.e].join('_')] ||= new THREE.MeshStandardMaterial({ color: c, roughness: o.r ?? 0.8, flatShading: !!o.f, emissive: o.e ? c : 0x000000, emissiveIntensity: o.e || 0 }));
const shd = (m) => { m.castShadow = true; m.receiveShadow = true; return m; };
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
  scene.add(new THREE.HemisphereLight(0xffffff, 0x7a9a58, 1.35));
  const sun = new THREE.DirectionalLight(0xfff2dc, 2.3); sun.position.set(5, 11, 6); sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024); Object.assign(sun.shadow.camera, { left: -9, right: 9, top: 12, bottom: -12, near: 1, far: 40 }); sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.03;
  sun.target.position.set(0, 0, -6); scene.add(sun, sun.target);

  // ---------- 地面：まん中の 3 本の道（砂の道・道のさかいは白い小石）・両わきの草・木のふち ----------
  const W3 = LANE * 3 + 0.5;
  // 3 本の道：まん中の道は少し明るい砂、さかいは 2 本の白い石の線（道のさかい ±LANE/2 にちょうど引く）
  const pathTex = canvasTex(256, 128, (g, w, h) => {
    const ux = (x) => (0.5 + x / W3) * w;
    g.fillStyle = '#dcbc82'; g.fillRect(0, 0, w, h); g.fillStyle = '#ecd29e'; g.fillRect(ux(-LANE / 2), 0, ux(LANE / 2) - ux(-LANE / 2), h);
    blotch(g, w, h, 5, '160,120,60', 0.08); blotch(g, w, h, 4, '255,240,210', 0.1); // 12/11 本人「酔う」：点線・粒はやめ、ほぼ無地＋ゆるい色むら
  }, 1, 110 / 32);
  const path = new THREE.Mesh(new THREE.PlaneGeometry(W3, 110), new THREE.MeshStandardMaterial({ map: pathTex, roughness: 0.95 }));
  path.rotation.x = -Math.PI / 2; path.position.set(0, 0.002, -40); path.receiveShadow = true; scene.add(path);
  const grassTex = canvasTex(128, 128, (g, w, h) => { g.fillStyle = '#6cbf4a'; g.fillRect(0, 0, w, h); blotch(g, w, h, 5, '60,130,40', 0.12); blotch(g, w, h, 4, '150,220,110', 0.1); }, 4, 8);
  const grass = new THREE.Mesh(new THREE.PlaneGeometry(80, 110), new THREE.MeshStandardMaterial({ map: grassTex, roughness: 1 }));
  grass.rotation.x = -Math.PI / 2; grass.position.set(0, 0, -40); grass.receiveShadow = true; scene.add(grass);
  for (const s of [-1, 1]) { // 道のふちの丸太（道に沿って長い。地面の上に半分出す）
    const c = shd(new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.13, 110, 10), mat(0x9a6a3c)));
    c.rotation.x = Math.PI / 2; c.position.set(s * (W3 / 2 + 0.1), 0.06, -40); scene.add(c);
  }
  // 両わきの木・しげみ・花（流れて手前で消えたら奥へもどす）
  const LEAF = [mat(0x3f9a3a, { f: 1 }), mat(0x58b346, { f: 1 }), mat(0x2f7f34, { f: 1 })], TRUNK = mat(0x8a5a32, { r: 0.9 });
  const side = [];
  for (let i = 0; i < 26; i++) {
    const s = i % 2 ? 1 : -1, g = new THREE.Group(), kind = i % 5 === 0 ? 'bush' : i % 7 === 3 ? 'flower' : 'tree';
    if (kind === 'tree') {
      const h = 1.6 + Math.random() * 0.8; const tr = shd(new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.22, h, 8), TRUNK)); tr.position.y = h / 2; g.add(tr);
      for (const [x, y, z, r] of [[0, h + 0.5, 0, 0.95], [0.5, h + 0.15, 0.2, 0.62], [-0.45, h + 0.25, -0.15, 0.66], [0.05, h + 1.15, 0, 0.6]]) { const l = shd(new THREE.Mesh(new THREE.IcosahedronGeometry(r, 1), LEAF[(i + x * 10) & 1 ? 1 : 0])); l.position.set(x, y, z); g.add(l); }
    } else if (kind === 'bush') {
      for (const [x, z, r] of [[0, 0, 0.55], [0.45, 0.1, 0.4], [-0.4, -0.05, 0.42]]) { const l = shd(new THREE.Mesh(new THREE.IcosahedronGeometry(r, 1), LEAF[2])); l.position.set(x, r * 0.75, z); l.scale.y = 0.85; g.add(l); }
    } else {
      for (let k = 0; k < 5; k++) { const st = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.3, 4), LEAF[0]); const x = (k - 2) * 0.22, z = (k % 2) * 0.2; st.position.set(x, 0.15, z); g.add(st); const f = shd(new THREE.Mesh(new THREE.IcosahedronGeometry(0.09, 0), mat([0xff6f9a, 0xffd23a, 0xffffff][k % 3], { f: 1 }))); f.position.set(x, 0.33, z); g.add(f); }
    }
    g.position.set(s * (W3 / 2 + 1.6 + Math.random() * 6), 0, -i * (SIDE_SPAN / 26) + 6); g.rotation.y = Math.random() * 6.28; scene.add(g); side.push(g);
  }
  // 道の両わきの柵の杭（等間隔で流れて、速さの感じを出す。床の模様はゆっくり）
  const POST = mat(0xa86e38, { r: 0.8 }), postG = new THREE.BoxGeometry(0.14, 0.7, 0.14), capG = new THREE.ConeGeometry(0.1, 0.12, 4);
  for (let i = 0; i < 11; i++) for (const s of [-1, 1]) { // 間を広く（6 m おき）：細かく流れてチカチカしないように
    const g = new THREE.Group(), p = shd(new THREE.Mesh(postG, POST)); p.position.y = 0.35; g.add(p);
    const c = shd(new THREE.Mesh(capG, POST)); c.position.y = 0.76; c.rotation.y = Math.PI / 4; g.add(c);
    g.position.set(s * (W3 / 2 + 0.55), 0, -i * (SIDE_SPAN / 11) + 6); scene.add(g); side.push(g);
  }

  // ---------- 自分の村人 ----------
  const v = (typeof window !== 'undefined' && window.PLAY && window.PLAY.v) || { key: 'sample', skin: 7 };
  const hero = makeHero(v), ch = hero.ch; scene.add(ch); ch.position.set(0, 0, 0); ch.rotation.y = Math.PI;
  // 12/11 粗：スキンの上着の層（半とうめいの点がある）が透けて、胴と腕がにじんだ箱に見えた → 切り抜きだけにして不透明に（この画面の村人だけ）
  ch.traverse((o) => {
    if (!o.isMesh) return; o.castShadow = true;
    const fix = (m) => { if (!m || !m.transparent) return m; const c = m.clone(); c.transparent = false; c.opacity = 1; c.depthWrite = true; c.alphaTest = Math.max(0.5, m.alphaTest || 0); return c; };
    o.material = Array.isArray(o.material) ? o.material.map(fix) : fix(o.material);
  });

  // ---------- 障害物とコイン ----------
  const ROCK = mat(0x8f8b84, { f: 1, r: 0.95 }), ROCK2 = mat(0x76726c, { f: 1, r: 0.95 }), BARK = mat(0x8a5a32, { r: 0.9 }), RING = mat(0xe0b878, { r: 0.8 }), WOOD = mat(0xc8894a, { r: 0.75 }), WOOD2 = mat(0xa86e38, { r: 0.8 });
  const GOLD = new THREE.MeshStandardMaterial({ color: 0xf0b830, roughness: 0.35, metalness: 0.55 });
  const coinFace = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.4, metalness: 0.3, transparent: true, alphaTest: 0.5 });
  { const img = new Image(); img.onload = () => { const cv = document.createElement('canvas'); cv.width = cv.height = 64; const g = cv.getContext('2d'); g.imageSmoothingEnabled = false; g.drawImage(img, 0, 0, 64, 64); const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.magFilter = THREE.NearestFilter; coinFace.map = t; coinFace.needsUpdate = true; }; img.src = A.coinUrl; }
  const G = { rock: new THREE.IcosahedronGeometry(0.55, 1), log: new THREE.CylinderGeometry(0.32, 0.32, 1.45, 16), post: new THREE.BoxGeometry(0.15, 0.95, 0.15), rail: new THREE.BoxGeometry(1.5, 0.12, 0.09), coinRim: new THREE.CylinderGeometry(0.3, 0.3, 0.07, 24), coinFace: new THREE.CircleGeometry(0.27, 24) };
  function makeObs(kind) {
    const g = new THREE.Group();
    if (kind === 'rock') { // 大きな岩と小さな岩（どちらも下の面が地面）
      const a = shd(new THREE.Mesh(G.rock, ROCK)); a.scale.set(1.05, 0.78, 0.9); a.position.y = 0.55 * 0.78 * 0.92; a.rotation.y = Math.random() * 3; g.add(a);
      const b = shd(new THREE.Mesh(G.rock, ROCK2)); b.scale.set(0.38, 0.3, 0.36); b.position.set(0.3, 0.55 * 0.3 * 0.92, 0.42); g.add(b); // 小さい岩も自分の道の中
      return { g, kind, d: 1.0, w: 0.95 };
    }
    if (kind === 'log') { // 道をふさぐ丸太（横に寝かせる。切り口は明るい年輪の色）
      const l = shd(new THREE.Mesh(G.log, [BARK, RING, RING])); l.rotation.z = Math.PI / 2; l.position.y = 0.32; g.add(l);
      const st = shd(new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.08, 0.28, 8), BARK)); st.position.set(0.25, 0.62, 0); st.rotation.z = -0.4; g.add(st);
      return { g, kind, d: 0.66, w: 0.8 };
    }
    for (const s of [-1, 1]) { const p = shd(new THREE.Mesh(G.post, WOOD2)); p.position.set(s * 0.62, 0.475, 0); g.add(p); const cap = shd(new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.12, 4), WOOD2)); cap.position.set(s * 0.62, 1.01, 0); cap.rotation.y = Math.PI / 4; g.add(cap); }
    for (const y of [0.38, 0.74]) { const r = shd(new THREE.Mesh(G.rail, WOOD)); r.position.set(0, y, 0.0); g.add(r); }
    return { g, kind: 'fence', d: 0.3, w: 0.85 };
  }
  function makeCoin(big) {
    const g = new THREE.Group(), inner = new THREE.Group(); g.add(inner);
    const rim = shd(new THREE.Mesh(G.coinRim, GOLD)); rim.rotation.x = Math.PI / 2; inner.add(rim);
    for (const s of [1, -1]) { const f = new THREE.Mesh(G.coinFace, coinFace); f.position.z = s * 0.036; if (s < 0) f.rotation.y = Math.PI; inner.add(f); }
    const k = big ? 1.45 : 1; g.scale.setScalar(k); g.position.y = 0.72 * k + 0.05;
    return { g, inner, kind: 'coin', n: big ? 5 : 1, big };
  }
  // 時計（取ると +2 秒）：赤いふち・白い文字盤・針。コインと同じ高さで回る
  const CLK_RIM = mat(0xe8423a, { r: 0.5 }), CLK_FACE = mat(0xfffaf0, { r: 0.6 }), CLK_HAND = mat(0x333333, { r: 0.6 });
  const clkG = { rim: new THREE.CylinderGeometry(0.34, 0.34, 0.12, 24), face: new THREE.CircleGeometry(0.28, 24), hand: new THREE.BoxGeometry(0.04, 0.2, 0.02), bell: new THREE.SphereGeometry(0.1, 12, 8) };
  function makeClock() {
    const g = new THREE.Group(), inner = new THREE.Group(); g.add(inner);
    const rim = shd(new THREE.Mesh(clkG.rim, CLK_RIM)); rim.rotation.x = Math.PI / 2; inner.add(rim);
    for (const s of [1, -1]) {
      const f = new THREE.Mesh(clkG.face, CLK_FACE); f.position.z = s * 0.061; if (s < 0) f.rotation.y = Math.PI; inner.add(f);
      const h1 = new THREE.Mesh(clkG.hand, CLK_HAND); h1.position.set(0, 0.09, s * 0.072); inner.add(h1);
      const h2 = new THREE.Mesh(clkG.hand, CLK_HAND); h2.scale.y = 0.7; h2.rotation.z = -Math.PI / 2; h2.position.set(0.06, 0, s * 0.072); inner.add(h2);
    }
    for (const s of [-1, 1]) { const b = shd(new THREE.Mesh(clkG.bell, CLK_RIM)); b.position.set(s * 0.2, 0.3, 0); inner.add(b); }
    g.position.y = 0.82;
    return { g, inner, kind: 'clock', n: 2 };
  }
  const objs = [];
  const add = (o, lane, z) => { o.lane = lane; o.x = lane * LANE; o.z = z; o.g.position.x = o.x; o.g.position.z = z; scene.add(o.g); objs.push(o); return o; };
  const clearObjs = () => { for (const o of objs) scene.remove(o.g); objs.length = 0; };
  // 1 列：障害物は 1〜2 本の道（3 本ぜんぶはふさがない）。あいた道のどれかにコインの列
  function spawnRow(z) {
    const lanes = [-1, 0, 1].sort(() => Math.random() - 0.5), nObs = Math.random() < Math.min(0.75, 0.4 + S.sec / 60) ? 2 : 1; // 12/11 本人「もう少し難しく」：2 本ふさぐ列をふやす（あいた道はいつも 1 本以上）
    for (let i = 0; i < nObs; i++) add(makeObs(['rock', 'log', 'fence'][Math.floor(Math.random() * 3)]), lanes[i], z);
    const free = lanes.slice(nObs), ci = Math.floor(Math.random() * free.length), cl = free[ci];
    if (Math.random() < 0.85) { const n = 4 + Math.floor(Math.random() * 3); for (let k = 0; k < n; k++) add(makeCoin(k === n - 1 && Math.random() < 0.15), cl, z + 1.6 + k * 2.2); }
    if (free.length > 1 && Math.random() < 0.3) add(makeClock(), free[(ci + 1) % free.length], z + 3); // 時計はコインのない あいた道に
  }

  // ---------- 状態 ----------
  const TIME = 30, CLOCK_ADD = 2, COIN_PT = 10, BEST_KEY = 'arcade.runner.best';
  const S = { st: 'idle', dist: 0, sec: 0, left: TIME, coins: 0, clocks: 0, speed: 0, lane: 0, x: 0, vx: 0, yaw: Math.PI, nextRow: 0, hitT: -9, t: 0, res: null };
  const score = () => Math.floor(S.dist) + S.coins * COIN_PT;
  const bestGet = () => { try { const n = Number(localStorage.getItem(BEST_KEY)); return Number.isFinite(n) && n > 0 ? Math.floor(n) : 0; } catch (e) { return 0; } };
  // 速さ：時間がたつほど少しずつ上がる（30 秒で約 1.8 倍、時計でのびた分も上がり続けて 2 倍まで。12/11 本人「どんどん早く」）。
  //   いちばん速くても 1 秒 16 m（受け口の maxSpeed と同じ。島コインの決まりはそのまま）
  const BASE = 8, MULT_MAX = 2, mult = () => Math.min(MULT_MAX, 1 + (0.9 * S.sec) / TIME); // 30 秒で約 1.9 倍
  const target = () => BASE * mult();
  function reset() { clearObjs(); Object.assign(S, { dist: 0, sec: 0, left: TIME, coins: 0, clocks: 0, speed: 0, lane: 0, x: 0, vx: 0, yaw: Math.PI, hitT: -9 }); ch.position.x = 0; for (let z = -26; z > SPAWN_Z; z -= 17) spawnRow(z); S.nextRow = 17; }
  reset();
  // 結果の札（走り終わり）：上の札のすぐ下に出す（横向きでも画面に入る高さ）。次に遊ぶ・ほかへ移ると消える
  let resEl = null;
  const resHide = () => { if (resEl) { resEl.remove(); resEl = null; } };
  function resShow() {
    resHide(); const R = S.res, host = document.querySelector('#arcade .arc-view') || document.querySelector('.arc-view'); if (!R || !host) return;
    resEl = document.createElement('div'); resEl.className = 'rn-res';
    resEl.innerHTML = `<b class="t">けっか</b><b class="s">${R.score} 点</b><span>${R.dist} m・コイン ${R.coins} 枚・時計 ${R.clocks}</span>` +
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
    if (!A.spend()) { A.say('コインが足りません'); return; }
    resHide(); S.res = null; reset(); S.st = 'run'; S.speed = 6; sfxUnlock(); sfxPreload(SFX); sfx('arc-insert', { vol: 0.7 });
    A.say(HINT); setTimeout(() => { if (A.msgHas(HINT)) A.say(''); }, 2000); A.ctlUi();
  }
  async function end(show = true) {
    if (S.st !== 'run') return;
    S.st = 'idle'; S.speed = 0; A.ctlUi(); sfx('arc-stop', { vol: 0.8 });
    const run = { dist: Math.floor(S.dist), sec: Math.max(0.1, Math.round(S.sec * 10) / 10), coins: S.coins };
    A.rank('runner', run.dist);
    const sc = score(), best0 = bestGet(), newBest = sc > best0; if (newBest) try { localStorage.setItem(BEST_KEY, String(sc)); } catch (e) { /* 入らなくても遊べる */ }
    S.res = { score: sc, dist: run.dist, coins: run.coins, clocks: S.clocks, best: Math.max(sc, best0), newBest, got: null };
    A.say(''); if (show) resShow();
    try { const got = await A.payRun(run); if (S.res) { S.res.got = got; if (show && resEl) resShow(); } if (got > 0) sfx('arc-small', { vol: 0.6 }); }
    catch (e) { if (S.res) { S.res.got = 0; if (show && resEl) resShow(); } A.say(e.message || '島コインをもらえませんでした'); }
  }
  function move(d) {
    if (S.st !== 'run') return;
    const nl = Math.max(-1, Math.min(1, S.lane + d)); if (nl === S.lane) return; S.lane = nl;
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
      for (const g of side) { g.position.z += go; if (g.position.z > KILL_Z) g.position.z -= SIDE_SPAN; }
      S.nextRow -= go; if (S.nextRow <= 0) { spawnRow(SPAWN_Z); S.nextRow = 8 + S.speed * 0.5 + Math.random() * 3; } // 列の間：いちばん速くても 16 m（1 秒）あるので、2 本となりの道へも移れる // 速いほど列の間（m）を広く：よける時間が短くなりすぎないように
      // 道を移る：横へ寄せる速さはなめらかに。向きは進む向き（前へ S.speed・横へ vx）
      const want = S.lane * LANE, dx = want - S.x; S.vx = Math.sign(dx) * Math.min(Math.abs(dx) / dt, 8.5); S.x += S.vx * dt;
      S.yaw = Math.PI - Math.max(-0.22, Math.min(0.22, Math.atan2(S.vx, Math.max(4, S.speed)) * 0.5)); // 道を移る時も前を向いたまま、移る方へ少しだけ（横向きにしない）。脚と腕は走ったまま
    } else { S.vx = 0; S.yaw += (Math.PI - S.yaw) * Math.min(1, dt * 8); }
    ch.position.x = S.x; ch.rotation.y = S.yaw;
    // 走る形：歩く形を速く大きくして、少し前かがみ（ぶつかった直後はのけぞる）
    if (run) {
      animate(ch, 'walk', S.t * (0.9 + S.speed / 9));
      const P = ch.userData.parts, back = Math.max(0, 1 - (S.t - S.hitT) / 0.45);
      P.rleg.rotation.x *= 1.6; P.lleg.rotation.x *= 1.6; P.rarm.rotation.x = P.rarm.rotation.x * 1.7 - 0.2; P.larm.rotation.x = P.larm.rotation.x * 1.7 - 0.2;
      P.rarm.rotation.z = -0.2; P.larm.rotation.z = 0.2; // 12/11 粗：うしろから見ると腕が胴にかくれて振りが見えない → 少し外へ開いて振る（胴にめり込まない向き）
      P.body.rotation.x = 0.16 - back * 0.4; P.body.position.y += 0.03;
    } else animate(ch, 'idle', S.t);
    // 物を流す・当たり
    for (let i = objs.length - 1; i >= 0; i--) {
      const o = objs[i];
      if (o.flyT != null) { // はじかれた物：横へ飛んで小さくなって消える（村人から離れる向き）
        o.flyT += dt; o.g.position.x += o.vx * dt; o.g.position.y += o.vy * dt; o.vy -= 14 * dt; o.g.position.z += (run ? S.speed * dt : 0) - (S.speed + 3) * dt; o.g.rotation.z += o.spin * dt;
        o.g.scale.setScalar(Math.max(0.01, 1 - Math.max(0, o.flyT - 0.25) * 2.4)); if (o.flyT > 0.7) { scene.remove(o.g); objs.splice(i, 1); }
        continue;
      }
      if (run) { o.z += S.speed * dt; o.g.position.z = o.z; }
      if (o.kind === 'coin') { o.inner.rotation.y = S.t * 3 + o.z * 0.3; o.g.position.y = (0.72 + Math.sin(S.t * 4 + o.z) * 0.06) * (o.big ? 1.45 : 1) + 0.05; }
      if (o.kind === 'clock') { o.inner.rotation.y = Math.sin(S.t * 2 + o.z) * 0.6; o.g.position.y = 0.82 + Math.sin(S.t * 4 + o.z) * 0.06; }
      if (o.z > PASS_Z) { scene.remove(o.g); objs.splice(i, 1); continue; }
      const item = o.kind === 'coin' || o.kind === 'clock';
      if (!run || Math.abs(o.x - S.x) > (o.kind === 'coin' ? (o.big ? 1.3 : 1.05) : o.kind === 'clock' ? 1.1 : o.w)) continue; // コイン・時計は道を移る途中でも、体にかかる所なら取る（体を突きぬけない）
      if (item) {
        if (Math.abs(o.z) < 0.6) {
          if (o.kind === 'clock') { S.left += CLOCK_ADD; S.clocks++; sfx('arc-small', { vol: 0.5, rate: 1.2 }); A.pop(`+${CLOCK_ADD} 秒`, p.set(o.x, 1.9, 0), '#4ab0ff'); }
          else { S.coins += o.n; sfx('arc-tick', { vol: 0.5, rate: o.big ? 0.9 : 1.15 + Math.random() * 0.1 }); A.pop(`+${o.n}`, p.set(o.x, 1.9, 0), '#ffd23a'); }
          scene.remove(o.g); objs.splice(i, 1);
        }
      } else if (o.z + o.d / 2 > -0.28 && o.z - o.d / 2 < 0.28) { // 体の前の面にふれた所で当たり（中へは入れない。続けて当たった時は速さは落とさず、はじくだけ）
        if (S.t - S.hitT > 0.6) { S.hitT = S.t; S.speed = Math.max(3, S.speed * 0.4); sfx('arc-miss', { vol: 0.55 }); A.pop('ドン！', p.set(S.x, 2.3, 0), '#ff6a4a'); }
        o.flyT = 0; o.vx = (o.x === S.x ? (Math.random() < 0.5 ? -1 : 1) : Math.sign(o.x - S.x)) * 1.2; o.vy = 3.4; // 道の上で前へはねて小さくなる（道の外へ飛ばさない） o.spin = (Math.random() - 0.5) * 8;
        o.g.position.z = Math.min(o.g.position.z, -0.3 - o.d / 2);
      }
    }
  }
  // カメラ：村人のうしろ・少し上から奥を見る。3 本の道がたての画面でも入る遠さ
  // 12/11 本人「酔いそう」：高く・後ろ・遠めから、地平線を画面の上 1/3 にいつも固定（向きは毎回同じ・ゆらさない）。
  //   視野角はゲーセンのカメラの 36 度のまま（50 度より狭い）。村人は画面の下から 3 割ほどの所（操作ボタンにかからない）
  function view(cam, aspect) {
    const t = Math.tan(THREE.MathUtils.degToRad(cam.fov / 2)), D = Math.max(10, ((W3 + 1.2) / 2) / (t * aspect));
    // 地平線（霧で地面が消える所）が上から 1/3：まん中から 1/6 上。村人（胸）は縦の画面でまん中から 0.2 下、横の画面（下が切れやすい）は少し上（全画面の時は縦と同じ）
    const k = aspect > 1.2 && !isBig() ? -0.05 : 0.4; let pitch = Math.atan(t / 3), a = 0;
    for (let i = 0; i < 3; i++) { a = pitch + Math.atan(t * k); pitch = Math.atan(t / 3) + Math.atan((0.9 + D * Math.sin(a)) / 80); }
    a = pitch + Math.atan(t * k);
    cam.aspect = aspect; cam.position.set(0, 0.9 + D * Math.sin(a), D * Math.cos(a));
    cam.far = Math.max(cam.far, 95); cam.lookAt(0, cam.position.y - Math.tan(pitch) * 40, cam.position.z - 40); cam.updateProjectionMatrix();
  }
  return {
    scene, S, objs, ch, insert, end, move,
    view, update, tap: () => {}, busy: () => false, // 12/11 本人「おわるボタンはなくす」：走っている途中でもほかの遊び・タブへ移れる。移った時（leave・pauseEnd）にそこまでを記録する
    leave: () => { end(false); resHide(); bigOff(); }, pauseEnd: () => { end(false); resHide(); },
    swipe(dx, dy) { if (Math.abs(dx) > 24 && Math.abs(dx) > Math.abs(dy) * 1.2) { move(dx > 0 ? 1 : -1); if (A.msgHas(HINT)) A.say(''); } },
    ctl(el) {
      if (S.st === 'run') {
        if (TOUCH) { el.innerHTML = ''; return; } // 12/11 本人：スマホはスワイプだけ
        el.innerHTML = '<button type="button" class="pad rpad" data-d="-1" aria-label="左へ">◀</button><button type="button" class="pad rpad" data-d="1" aria-label="右へ">▶</button>';
        el.querySelectorAll('.pad').forEach((b) => b.addEventListener('pointerdown', (e) => { e.preventDefault(); move(Number(b.dataset.d)); b.classList.add('on'); setTimeout(() => b.classList.remove('on'), 120); }));
      } else { el.innerHTML = `<button type="button" class="big" data-a="ins"><img src="${A.coinUrl}" alt="">1 枚で遊ぶ</button>`; el.querySelector('.big').onclick = insert; }
    },
    key(e, down) {
      if (!down) return ['ArrowLeft', 'ArrowRight', 'a', 'd'].includes(e.key);
      if (e.key === 'ArrowLeft' || e.key === 'a') { move(-1); return true; }
      if (e.key === 'ArrowRight' || e.key === 'd') { move(1); return true; }
      if ((e.key === ' ' || e.key === 'Enter') && S.st === 'idle') { insert(); return true; }
      return false;
    },
    hud: () => (S.st === 'run' ? `<span>${Math.ceil(S.left)} 秒</span><span>${score()} 点</span><span>速さ ×${(Math.floor(mult() * 10) / 10).toFixed(1)}</span>` : bestGet() ? `<span>ベスト ${bestGet()} 点</span>` : ''),
    start: () => { bigMake(); A.say('30 秒 よけて走る・コインを取る'); },
  };
}

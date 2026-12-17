// メダル落とし（medal.html・ためし。管理者だけ）：押し出し台の 3D と物理と画面。決まり（財布・ボールの行き先）は js/medal/rules.js。
//   台：奥の壁 → 2 段目の押し台（前後に動く。上にメダルが乗る）→ 下の床 → 前のふち。
//   ・画面をタップした所（左右）の投入口からメダルが落ち、押し台の上に乗る。押し台が下がると奥の壁にこすられて前へ寄り、前のふちから床へ落ちる。
//   ・床のメダルは押し台の前の面に押されて前へ進み、前のふちのまん中（受け口）から落ちたら獲得。左右のすみの穴に落ちた分はなくなる。
//   ・押し台の前のまん中の光る口（チャッカー）を通って落ちるとボールが 1 つ出る（12/17 本人が見せてくれた動画の仕組み）。
//     ボールは左のリフト（台車）で 1 段目へ上がり、光る弓形のレールの手前で待つ。「発射」でレールぞいに転がり、奥の横一列のポケットに入る。
//     ほとんど OUT（その段の枚数で終わり）。金の UP が上がり下がりしながら場所を変え、下がって口が開いた時に発射すると UP に入りやすい。
//     UP に入るとリフトで上の段へ（見せ場）。上の段ほど OUT の枚数が多く、UP の口が開く時間が短い。いちばん上の UP が JP。
//   めり込み・突き抜けをしないように：ボールは台の上・ポケットの底・UP の底に乗る高さで走り、上がった UP の底はボールより上を通る（MEDAL.sweep で確かめる）。
//   メダルは同じ段どうしで重ならないように押し合う。
//   見た目は島の木と南の海の色。実在の機械の名前・絵柄は使わない。幾何学模様・魔法陣の演出は使わない（本人の決まり）。
import * as THREE from 'three';
import * as R from './rules.js';
import { sfx, sfxUnlock, sfxPreload, soundOn, setSound } from '../play/arcsfx.js';

// ---------- 大きさ（m のつもり） ----------
const MR = 0.05, MT = 0.012;          // メダルの半径・厚み
const FW = 0.6;                        // 場の左右の半分（壁の内側）
const PH = 0.09;                       // 押し台の上の高さ
const ZW = -0.62;                      // 奥の壁（押し台の上のメダルを止める）
const ZF = 0.6;                        // 床の前のふち
const WIN = 0.4;                       // 受け口（まん中）の左右の半分。外側はすみの穴
const CH = 0.06;                       // チャッカーの左右の半分
const PZ0 = -0.2, PAMP = 0.13, PPER = 3.4; // 押し台の前の面：まん中・振れ幅・1 往復の秒
const MAXM = 380;                      // 場に出すメダルの上限（超える分は直接持ちメダルへ）
const pusherZ = (t) => PZ0 + PAMP * Math.sin((t / PPER) * Math.PI * 2);
// ボールの段（12/17 本人が見せてくれた動画の仕組み）：光る弓形のレール・その奥に横一列のポケット・金の UP が上がり下がりして場所を変える
const BR = 0.04;                       // ボールの半径
const NS = R.STAGES.length;            // 段の数
const SY = (k) => PH + 0.62 + k * 0.28; // 段の台の上の高さ
const SC = (k) => -0.92 - k * 0.32;    // 段の奥行きのまん中（上の段ほど奥＝階段。上の段が下の段を隠さない）
const SZF = (k) => SC(k) + 0.14, SZB = (k) => SC(k) - 0.08; // 台の前のふち・ポケットの手前のふち
const CW = 0.1, CD = 0.1, CELLD = 0.04; // ポケットの幅・奥行き・深さ
const cellX = (i) => (i - (R.CELLS - 1) / 2) * CW;
const UPH = 0.13;                      // UP が上がる高さ（上がった UP の底は、台の上を転がるボールの上・しきりの上を通る）
const LX = -0.5, LR = 0.06, CAR = 0.03; // リフト：左右の位置・2 本のレールの間の半分・ボールのまん中から台車の輪までの下がり
const XL = -0.3;                       // ボールが発射を待つ所（左）
const railZ = (k, x) => SZF(k) + 0.02 + 0.05 * (1 - (x / 0.38) ** 2); // 光るレール（弓形）
const runZ = (k, x) => railZ(k, x) - 0.065; // レールぞいにボールが転がる所（レールに当たらない）
const LIFT_D = [0.9, 1.7, 1.7];        // リフトが 1 つ上の段へ上がる秒（下→1 段目・1→2・2→3）
const V_RUN = 0.5, DROP = 0.42;        // 転がる速さ（m/秒）・ポケットへ落ちる秒

const SAVE = 'medal.wallet', FIELD = 'medal.field';
const lsGet = (k) => { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } };
const lsSet = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* 残せなくても遊べる */ } };

// ---------- 絵（キャンバス） ----------
function canvasTex(w, h, draw) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}
// 木の板（明るい木・板の継ぎ目と木目）
function woodTex(base, dark, w = 512, h = 512, planks = 6, vertical = false) {
  return canvasTex(w, h, (g) => {
    g.fillStyle = base; g.fillRect(0, 0, w, h);
    const n = planks, s = (vertical ? w : h) / n;
    for (let i = 0; i < n; i++) {
      const sh = (i * 37) % 5 - 2; g.fillStyle = `rgba(${sh > 0 ? '255,255,255' : '0,0,0'},${Math.abs(sh) * 0.025})`;
      if (vertical) g.fillRect(i * s, 0, s, h); else g.fillRect(0, i * s, w, s);
      g.strokeStyle = dark; g.globalAlpha = 0.18; g.lineWidth = 1.2;
      for (let k = 0; k < 7; k++) { g.beginPath(); const o = (k + 0.5) * s / 7 + Math.sin(i * 3 + k) * 2; if (vertical) { g.moveTo(i * s + o, 0); g.bezierCurveTo(i * s + o + 4, h * 0.3, i * s + o - 4, h * 0.7, i * s + o, h); } else { g.moveTo(0, i * s + o); g.bezierCurveTo(w * 0.3, i * s + o + 4, w * 0.7, i * s + o - 4, w, i * s + o); } g.stroke(); }
      g.globalAlpha = 0.55; g.fillStyle = dark; if (vertical) g.fillRect(i * s, 0, 2, h); else g.fillRect(0, i * s, w, 2);
      g.globalAlpha = 1;
    }
  });
}
// メダルの面：金のふち・まん中にヤシの木の浮き彫り
function medalFaceTex() {
  return canvasTex(128, 128, (g) => {
    const gr = g.createRadialGradient(52, 48, 6, 64, 64, 64); gr.addColorStop(0, '#fff1a8'); gr.addColorStop(0.55, '#f2c440'); gr.addColorStop(1, '#b8861c');
    g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
    g.strokeStyle = '#a87414'; g.lineWidth = 7; g.beginPath(); g.arc(64, 64, 56, 0, 7); g.stroke();
    g.strokeStyle = '#fff4b8'; g.lineWidth = 2; g.beginPath(); g.arc(64, 64, 50, 0, 7); g.stroke();
    for (const [dx, dy, col] of [[1.5, 1.5, '#9c6a10'], [0, 0, '#ffe58a']]) {
      g.save(); g.translate(dx, dy); g.strokeStyle = col; g.lineWidth = 6; g.lineCap = 'round';
      g.beginPath(); g.moveTo(58, 98); g.quadraticCurveTo(70, 70, 64, 44); g.stroke();
      for (const a of [-2.6, -2.0, -1.2, -0.5, 0.2]) { g.beginPath(); g.moveTo(64, 44); g.quadraticCurveTo(64 + Math.cos(a) * 18, 44 + Math.sin(a) * 18 - 8, 64 + Math.cos(a) * 30, 44 + Math.sin(a) * 26 + 6); g.lineWidth = 5; g.stroke(); }
      g.restore();
    }
  });
}
// ビーチボール（黄・水色・オレンジ・白の 6 つの帯）
function ballTex() {
  return canvasTex(256, 128, (g, w, h) => {
    const C = ['#ffd23a', '#ffffff', '#2ab7c9', '#ffffff', '#ff7a2a', '#ffffff'];
    for (let i = 0; i < 6; i++) { g.fillStyle = C[i]; g.fillRect((i * w) / 6, 0, w / 6 + 1, h); }
    g.fillStyle = '#ffffff'; g.fillRect(0, 0, w, 10); g.fillRect(0, h - 10, w, 10);
  });
}
function rr(g, x, y, w, h, r) { g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); }

// ---------- 画面（DOM） ----------
const CSS = `
html,body{margin:0;height:100%;background:#1d2a33;overscroll-behavior:none}
.md-app{position:fixed;inset:0;display:flex;flex-direction:column;height:100dvh;font-family:system-ui,-apple-system,"Hiragino Sans","Yu Gothic UI",sans-serif;color:#3a2a18;-webkit-user-select:none;user-select:none}
.md-top,.md-bot{flex:none;display:flex;align-items:center;gap:8px;padding:0 10px;background:linear-gradient(#fff6e6,#ffe7c4);box-sizing:border-box;min-width:0}
.md-top{height:calc(52px + env(safe-area-inset-top));padding-top:env(safe-area-inset-top);border-bottom:2px solid #e8a04a}
.md-bot{height:calc(44px + env(safe-area-inset-bottom));padding-bottom:env(safe-area-inset-bottom);border-top:2px solid #e8a04a}
.md-back{flex:none;display:flex;align-items:center;gap:4px;height:36px;padding:0 12px 0 8px;border:2px solid #e3b077;border-radius:12px;background:#fff;color:#7a4a1e;font-weight:800;font-size:14px;text-decoration:none;white-space:nowrap;box-sizing:border-box}
.md-title{flex:1;min-width:0;font-size:min(17px,4.4vw);font-weight:900;white-space:nowrap;overflow:hidden;color:#c2560e}
.md-snd{flex:none;width:36px;height:36px;display:grid;place-items:center;border:2px solid #e3b077;border-radius:12px;background:#fff;color:#7a4a1e;padding:0;cursor:pointer;box-sizing:border-box}
.md-snd.off{color:#b9a58c}
.md-cnt{flex:none;display:flex;align-items:center;gap:5px;height:36px;padding:0 12px 0 6px;border-radius:18px;background:#3a2a18;color:#ffe27a;font-weight:900;font-size:min(17px,4.4vw);white-space:nowrap;font-variant-numeric:tabular-nums;box-sizing:border-box}
.md-cnt i{width:22px;height:22px;border-radius:50%;background:radial-gradient(circle at 38% 34%,#fff3a8,#f2c440 55%,#b8861c);box-shadow:inset 0 0 0 2px #a87414}
.md-cnt.pop{animation:mdpop .35s ease-out}
@keyframes mdpop{0%{transform:scale(1.18)}100%{transform:none}}
.md-stage{position:relative;flex:1;min-height:0;overflow:hidden;touch-action:none;cursor:pointer}
.md-stage canvas{display:block;width:100%;height:100%}
.md-fire{flex:none;height:34px;padding:0 20px;border:2px solid #b8540e;border-radius:17px;background:linear-gradient(#ffb04a,#f07a1a);color:#fff;font:900 16px system-ui,sans-serif;white-space:nowrap;letter-spacing:.1em;cursor:pointer;box-sizing:border-box;box-shadow:0 3px 0 #a8480c}
.md-fire:disabled{opacity:.42;cursor:default;box-shadow:none}
.md-fire.go{animation:mdgo .8s ease-in-out infinite alternate}
@keyframes mdgo{0%{transform:none}100%{transform:scale(1.07)}}
.md-msg{flex:1;text-align:center;min-width:0;font-weight:800;font-size:min(15px,3.8vw);white-space:nowrap;overflow:hidden;color:#5a3a1a}
.md-msg b{color:#c2560e}
.md-wait{position:fixed;inset:0;display:grid;place-items:center;background:#fff6e6;font:800 16px system-ui,sans-serif;color:#7a4a1e}
.md-wait div{display:flex;flex-direction:column;align-items:center;gap:14px;white-space:nowrap}
`;
const SPK = (on) => `<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M11 4.7a.7.7 0 0 0-1.2-.5L6.4 7.6A1.4 1.4 0 0 1 5.4 8H3a1 1 0 0 0-1 1v6a1 1 0 0 0 1 1h2.4a1.4 1.4 0 0 1 1 .4l3.4 3.4a.7.7 0 0 0 1.2-.5z"/>${on ? '<path d="M16 9a5 5 0 0 1 0 6"/><path d="M19.4 18.4a9 9 0 0 0 0-12.8"/>' : '<line x1="22" x2="16" y1="9" y2="15"/><line x1="16" x2="22" y1="9" y2="15"/>'}</svg>`;
const BACK = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m12 19-7-7 7-7"/><path d="M19 12H5"/></svg>';

export function showLocked(root) {
  const st = document.createElement('style'); st.textContent = CSS; document.head.append(st);
  root.innerHTML = `<div class="md-wait"><div><span>メダル落としは準備中です</span><a class="md-back" href="play.html">${BACK}<span>遊ぶへ</span></a></div></div>`;
}

export function openMedal(root, opts = {}) {
  const now = opts.now || (() => Date.now());
  const st = document.createElement('style'); st.textContent = CSS; document.head.append(st);
  root.innerHTML = `<div class="md-app">
  <div class="md-top"><a class="md-back" href="play.html">${BACK}<span>もどる</span></a><b class="md-title">メダル落とし</b><button type="button" class="md-snd" aria-label="音"></button><span class="md-cnt" aria-label="持っているメダル"><i></i><span>0</span></span></div>
  <div class="md-stage"></div>
  <div class="md-bot"><span class="md-msg" role="status" aria-live="polite"></span><button type="button" class="md-fire" disabled>発射</button></div></div>`;
  const $ = (s) => root.querySelector(s);
  const stageEl = $('.md-stage'), cntEl = $('.md-cnt'), cntN = $('.md-cnt span'), msgEl = $('.md-msg'), sndBtn = $('.md-snd'), fireBtn = $('.md-fire');
  const drawSnd = () => { const on = soundOn(); sndBtn.innerHTML = SPK(on); sndBtn.classList.toggle('off', !on); sndBtn.setAttribute('aria-label', on ? '音を消す' : '音を出す'); };
  sndBtn.onclick = () => { setSound(!soundOn()); drawSnd(); }; drawSnd();

  // ---------- 財布 ----------
  let W = R.wallet(lsGet(SAVE), now());
  const saveW = () => lsSet(SAVE, R.pack(W)); saveW();
  let shownN = -1;
  const drawCnt = () => { if (shownN === W.n) return; const up = W.n > shownN && shownN >= 0; shownN = W.n; cntN.textContent = String(W.n); if (up) { cntEl.classList.remove('pop'); void cntEl.offsetWidth; cntEl.classList.add('pop'); } };
  let msgT = 0;
  const DEF = 'タップした所からメダルを入れる';
  const say = (html, sec = 2.4) => { msgEl.innerHTML = html; msgT = sec; };
  msgEl.textContent = DEF;
  if (W.first) say(`はじめての <b>${R.MEDAL.start} 枚</b>で遊ぼう`, 4);
  else if (W.gift > 0) say(`きょうの補充 <b>+${W.gift} 枚</b>`, 4);

  // ---------- 3D ----------
  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance', preserveDrawingBuffer: !!opts.shot });
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2)); renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  stageEl.append(renderer.domElement);
  const scene = new THREE.Scene();
  // 背景：夕方の空と海（遠くに島）。台のまわりは木の床と左右のヤシ（PC の横長でも、まわりが島に見える）
  scene.background = canvasTex(512, 512, (g, w, h) => {
    const sky = g.createLinearGradient(0, 0, 0, h); sky.addColorStop(0, '#3a8fc0'); sky.addColorStop(0.55, '#8fd0e8'); sky.addColorStop(1, '#bfe6f2'); g.fillStyle = sky; g.fillRect(0, 0, w, h);
    g.fillStyle = 'rgba(255,255,255,.75)'; for (const [x, y, s] of [[90, 90, 1], [380, 60, 0.8], [260, 150, 0.6]]) { g.beginPath(); g.ellipse(x, y, 46 * s, 14 * s, 0, 0, 7); g.ellipse(x + 26 * s, y - 8 * s, 30 * s, 14 * s, 0, 0, 7); g.fill(); }
  });
  scene.fog = new THREE.Fog(0xbfe6f2, 6, 30); // 海の遠くは空のすその色にとける
  const camera = new THREE.PerspectiveCamera(40, 1, 0.05, 30);
  scene.add(new THREE.HemisphereLight(0xfff2dc, 0x3a2a20, 1.1));
  const sun = new THREE.DirectionalLight(0xffffff, 1.6); sun.position.set(0.8, 2.8, 1.6); sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024); Object.assign(sun.shadow.camera, { left: -1.3, right: 1.3, top: 1.6, bottom: -1.4, near: 0.5, far: 7 }); sun.shadow.bias = -0.0008; sun.shadow.normalBias = 0.01;
  scene.add(sun); { const pl = new THREE.PointLight(0xffb060, 0.8, 3, 1.5); pl.position.set(0, 0.9, 0.2); scene.add(pl); }

  const lamps = [];
  const std = (c, o = {}) => new THREE.MeshStandardMaterial({ color: c, roughness: o.r ?? 0.6, metalness: o.m ?? 0, emissive: o.e ? c : 0x000000, emissiveIntensity: o.e || 0, map: o.map || null, transparent: !!o.op, opacity: o.op ?? 1 });
  const box = (w, h, d, m, x, y, z, sh = true, parent = scene) => { const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); o.position.set(x, y, z); o.castShadow = sh; o.receiveShadow = true; parent.add(o); return o; };
  const lamp = (x, y, z, col, parent = scene) => { const l = new THREE.Mesh(new THREE.SphereGeometry(0.013, 10, 8), std(col, { e: 0.9 })); l.position.set(x, y, z); parent.add(l); lamps.push(l); return l; };
  const ORANGE = std(0xf08a24, { r: 0.45 }), ORANGE_D = std(0xc8601a, { r: 0.5 }), WOOD = std(0xb07a44, { r: 0.75, map: woodTex('#c08a52', '#6b4220', 256, 256, 4, true) });
  const GOLD = std(0xffc94a, { r: 0.3, m: 0.7 }), DARK = std(0x120c0a, { r: 1 }), TEAL = std(0x1fa3a8, { r: 0.35 });

  // まわりの木の床（台の足もと）と、左右のヤシの木
  { const t = woodTex('#a8784a', '#5a3a1a', 512, 512, 8); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(6, 6);
    t.repeat.set(3, 2.5);
    const fl = new THREE.Mesh(new THREE.BoxGeometry(6, 0.08, 5), std(0xffffff, { r: 0.85, map: t })); fl.position.set(0, -0.61, -0.6); fl.receiveShadow = true; scene.add(fl); // 台のまわりの桟橋
    const sea = new THREE.Mesh(new THREE.PlaneGeometry(80, 80), std(0x2aa6c0, { r: 0.3, m: 0.1 })); sea.rotation.x = -Math.PI / 2; sea.position.y = -0.8; scene.add(sea); } // まわりの海（遠くは霧で空の色にとける）
  const palmTree = (x, z, h, lean) => {
    const g = new THREE.Group(); g.position.set(x, -0.57, z); scene.add(g);
    const TR = std(0x8a5a2a, { r: 0.85 }); let px = 0, py = 0;
    for (let i = 0; i < 9; i++) { const s = new THREE.Mesh(new THREE.CylinderGeometry(0.05 - i * 0.003, 0.058 - i * 0.003, h / 9 + 0.01, 10), TR); const nx = lean * (i / 9) ** 2 * h * 0.35; s.position.set((px + nx) / 2, py + h / 18, 0); s.rotation.z = -Math.atan2(nx - px, h / 9); s.castShadow = true; g.add(s); px = nx; py += h / 9; }
    for (let i = 0; i < 7; i++) { const l = new THREE.Mesh(leafG, i % 2 ? LEAF : LEAF2); l.scale.setScalar(2.2); l.position.set(px, py, 0); l.rotation.set(0, (i / 7) * Math.PI * 2, -0.35 - (i % 3) * 0.12); l.castShadow = true; g.add(l); }
    for (let i = 0; i < 3; i++) { const c = new THREE.Mesh(new THREE.SphereGeometry(0.045, 12, 10), std(0x6b3d14, { r: 0.7 })); c.position.set(px + Math.cos(i * 2.1) * 0.05, py - 0.04, Math.sin(i * 2.1) * 0.05); g.add(c); }
  };
  // 床（明るい木の板）と、その下の筐体
  box(FW * 2, 0.04, ZF + 0.9, std(0xffffff, { r: 0.7, map: woodTex('#e8c48a', '#8a5a2a', 512, 512, 7) }), 0, -0.02, (ZF - 0.9) / 2, false);
  box(FW * 2 + 0.36, 0.5, 0.16, ORANGE, 0, -0.32, ZF + 0.16); // 前の筐体（受け口の前の板）
  box(FW * 2 + 0.36, 0.035, 0.18, WOOD, 0, -0.06, ZF + 0.17); // 前のふちの木の手すり
  // 受け口（まん中）とすみの穴：前のふちの下の暗い口
  box(WIN * 2, 0.4, 0.07, DARK, 0, -0.24, ZF + 0.04, false);
  for (const s of [-1, 1]) box(FW - WIN - 0.01, 0.4, 0.07, std(0x2a0c0c, { r: 1 }), s * (WIN + (FW - WIN) / 2 + 0.005), -0.24, ZF + 0.04, false);
  box(WIN * 2, 0.012, 0.012, GOLD, 0, -0.004, ZF + 0.006);
  for (const s of [-1, 1]) box(0.012, 0.03, 0.07, GOLD, s * WIN, -0.012, ZF + 0.04);
  // 左右の壁（オレンジの板＋木の手すり）と柱
  for (const s of [-1, 1]) {
    box(0.06, 0.26, ZF - ZW + 0.2, ORANGE, s * (FW + 0.03), 0.11, (ZF + ZW) / 2 - 0.02);
    box(0.09, 0.03, ZF - ZW + 0.24, WOOD, s * (FW + 0.03), 0.255, (ZF + ZW) / 2 - 0.02);
    box(0.14, 0.55, 0.14, ORANGE_D, s * (FW + 0.11), -0.32, ZF + 0.16);
    box(0.1, 0.62, 0.1, WOOD, s * (FW + 0.1), 0.25, ZW - 0.02); // 奥の柱
    for (let i = 0; i < 5; i++) lamp(s * (FW + 0.062), 0.18, ZF - 0.05 - i * 0.26, 0xfff0a0);
  }

  // 押し台：上は南の海の色、前の面はオレンジにランプ。まん中の前にチャッカー（光る口）
  const pusher = new THREE.Group(); scene.add(pusher);
  const PD = 1.0; // 押し台の奥行き（前の面から奥へ。奥の壁の下を通る）
  { const top = new THREE.Mesh(new THREE.BoxGeometry(FW * 2, PH, PD), [ORANGE, ORANGE, TEAL, ORANGE, ORANGE, ORANGE]); top.position.set(0, PH / 2, -PD / 2); top.castShadow = top.receiveShadow = true; pusher.add(top);
    box(FW * 2, 0.012, 0.012, GOLD, 0, PH - 0.002, -0.006, false, pusher);
    for (let i = -5; i <= 5; i++) if (i) lamp(i * 0.1, PH * 0.45, 0.004, i % 2 ? 0x7ae8ff : 0xfff0a0, pusher); }
  const chkMat = std(0xffb020, { e: 0.35, r: 0.4 });
  { const ck = new THREE.Mesh(new THREE.PlaneGeometry(CH * 2, 0.07), chkMat); ck.rotation.x = -Math.PI / 2; ck.position.set(0, PH + 0.0008, -0.04); pusher.add(ck);
    const win = new THREE.Mesh(new THREE.PlaneGeometry(CH * 2, PH * 0.7), chkMat); win.position.set(0, PH * 0.45, 0.0015); pusher.add(win);
    for (const s of [-1, 1]) box(0.008, 0.002, 0.07, GOLD, s * CH, PH + 0.001, -0.04, false, pusher); }

  // 奥の壁（木の板）と、壁の札（ボールの保留・入ったポケット）と、投入口
  box(FW * 2 + 0.02, 0.5, 0.05, std(0xffffff, { r: 0.7, map: woodTex('#d59a5a', '#7a4a1e', 512, 256, 8, true) }), 0, PH + 0.004 + 0.25, ZW - 0.025);
  box(FW * 2 + 0.1, 0.035, 0.09, WOOD, 0, PH + 0.52, ZW - 0.02);
  const brdC = document.createElement('canvas'); brdC.width = 640; brdC.height = 150;
  const brdTex = new THREE.CanvasTexture(brdC); brdTex.colorSpace = THREE.SRGBColorSpace;
  { const b = new THREE.Mesh(new THREE.PlaneGeometry(0.8, 0.1875), new THREE.MeshStandardMaterial({ map: brdTex, emissive: 0xffffff, emissiveMap: brdTex, emissiveIntensity: 0.35, roughness: 0.6 })); b.position.set(0, PH + 0.2, ZW + 0.0015); scene.add(b); }
  const chute = new THREE.Group(); scene.add(chute);
  { box(0.15, 0.09, 0.06, ORANGE, 0, 0, 0, true, chute); box(MR * 2 + 0.012, 0.012, 0.05, DARK, 0, -0.042, 0.012, false, chute); box(0.16, 0.012, 0.07, GOLD, 0, 0.05, 0, false, chute); }
  const CHUTE_Y = PH + 0.39, CHUTE_Z = ZW + 0.035;
  chute.position.set(0, CHUTE_Y, CHUTE_Z);

  // ---------- ボールの段（3 段・12/17 本人が見せてくれた動画の仕組み） ----------
  //   各段：木の台の前を光る弓形のレールが囲み、奥に横一列のポケット（OUT）。金の UP が 1 つ、上がったり下がったりしながら場所を変える。
  //   左のリフト（金のレール 2 本と台車）が、ボールを下から 1 段目へ、UP に入ったら上の段へ運ぶ。いちばん上の段の UP が JP。
  const tower = new THREE.Group(); scene.add(tower);
  const RAIL = std(0xe8eef2, { r: 0.25, m: 0.8 });
  const GLOW = std(0xffe9a0, { e: 0.9, r: 0.3 });
  const TOPW = std(0xffffff, { r: 0.7, map: woodTex('#e8c48a', '#8a5a2a', 256, 256, 5) });
  const PIT = std(0x2a1a10, { r: 0.95 });
  const BASE = PH + 0.017; // 段の台の下（押し台の奥の上をおおうふたの上）
  box(FW * 2 + 0.02, 0.01, 1.25, std(0x7a4a1e, { r: 0.9 }), 0, PH + 0.012, ZW - 0.05 - 0.625, false, tower); // 押し台の奥の上のふた（段の土台。動く押し台に当たらない）
  // 奥の壁の札：ポケットごとの OUT と、その段の名前・OUT の枚数
  const riserTex = (k) => canvasTex(640, 256, (g, w, h) => {
    const bg = g.createLinearGradient(0, 0, 0, h); bg.addColorStop(0, '#1b6f86'); bg.addColorStop(1, '#0d3f4f'); g.fillStyle = bg; g.fillRect(0, 0, w, h);
    g.fillStyle = 'rgba(0,0,0,.4)'; g.fillRect(0, h - 40, w, 40); // ポケットの奥（暗い）
    g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = '900 26px system-ui, sans-serif'; g.fillStyle = '#e9dcc4';
    for (let i = 0; i < R.CELLS; i++) g.fillText('OUT', (0.4 + cellX(i)) * 800, 196);
    g.font = '900 42px system-ui, sans-serif'; g.textAlign = 'left'; g.fillStyle = '#fff3d0'; g.fillText(R.STAGES[k].name, 26, 140); // 上の段の前のふちに隠れない高さ
    g.textAlign = 'right'; g.fillStyle = '#ffd23a'; g.fillText(`OUT ${R.STAGES[k].out}枚`, w - 26, 140);
  });
  // UP（金の受け）：底・左右の板・奥の札（UP／いちばん上は JP）。前は開いていてボールが入る
  const cupTex = (lab) => canvasTex(128, 180, (g, w, h) => {
    const gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, '#fff0a0'); gr.addColorStop(1, '#d99a1c'); g.fillStyle = gr; g.fillRect(0, 0, w, h);
    g.strokeStyle = '#9a6410'; g.lineWidth = 8; g.strokeRect(4, 4, w - 8, h - 8);
    g.font = '900 60px system-ui, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineWidth = 8; g.strokeStyle = '#fff8d8'; g.strokeText(lab, w / 2, 60); g.fillStyle = '#c2400e'; g.fillText(lab, w / 2, 60);
  });
  const cups = [], cupMats = [];
  for (let k = 0; k < NS; k++) {
    const Y = SY(k), zf = SZF(k), zb = SZB(k), g = new THREE.Group(); tower.add(g);
    const blk = (w, y0, y1, z0, z1, x, mats) => { const o = new THREE.Mesh(new THREE.BoxGeometry(w, y1 - y0, z1 - z0), mats); o.position.set(x, (y0 + y1) / 2, (z0 + z1) / 2); o.castShadow = o.receiveShadow = true; g.add(o); return o; };
    blk(0.8, BASE, Y, zb, zf, 0, [ORANGE, ORANGE, TOPW, ORANGE, ORANGE, ORANGE]); // 台（上は木。ボールが転がる）
    blk(0.8, Y - 0.03, Y, zf, zf + 0.09, 0, [ORANGE, ORANGE, TOPW, ORANGE, ORANGE_D, ORANGE]); // 前のふち（光るレールが乗る）
    blk(0.7, BASE, Y - CELLD, zb - CD, zb, 0, [ORANGE, ORANGE, PIT, ORANGE, ORANGE, ORANGE]); // ポケットの底
    for (const s of [-1, 1]) blk(0.05, BASE, Y, zb - CD, zb, s * 0.375, [ORANGE, ORANGE, TOPW, ORANGE, ORANGE, ORANGE]); // ポケットの列の左右のはし
    for (let i = 1; i < R.CELLS; i++) blk(0.006, Y - CELLD, Y + 0.01, zb - CD, zb, cellX(i) - CW / 2, GOLD); // しきり
    if (k === NS - 1) blk(0.84, BASE, Y + 0.3, zb - CD - 0.04, zb - CD, 0, ORANGE_D); // いちばん上の段の奥の板（上に JP の札）
    { const tx = riserTex(k), m = new THREE.Mesh(new THREE.PlaneGeometry(0.8, 0.32), new THREE.MeshStandardMaterial({ map: tx, emissive: 0xffffff, emissiveMap: tx, emissiveIntensity: 0.18, roughness: 0.6 })); m.position.set(0, Y - CELLD + 0.16, zb - CD + 0.0005); g.add(m); } // 奥の壁（上の段の台の前の面）の札
    blk(0.02, Y - 0.1, Y + 0.06, zb - CD, zf - 0.12, -0.41, WOOD); // 左の壁（前は、リフトの台車からボールが入る口）
    blk(0.02, Y - 0.1, Y + 0.06, zb - CD, zf + 0.09, 0.41, WOOD); // 右の壁
    { const pts = []; for (let i = 0; i <= 40; i++) { const x = -0.38 + (0.76 * i) / 40; pts.push(new THREE.Vector3(x, Y + 0.008, railZ(k, x))); } // 光る弓形のレール
      g.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 80, 0.008, 8, false), GLOW));
      for (const s of [-1, 1]) { const e = new THREE.Mesh(new THREE.SphereGeometry(0.012, 10, 8), GOLD); e.position.set(s * 0.38, Y + 0.008, railZ(k, s * 0.38)); g.add(e); }
      for (let i = 0; i < 8; i++) lamp(-0.35 + i * 0.1, Y - 0.015, zf + 0.091, i % 2 ? 0x7ae8ff : 0xfff0a0, g); }
    const cm = std(0xffc94a, { r: 0.3, m: 0.6, e: 0.15 }); cupMats.push(cm);
    const cup = new THREE.Group(); cup.position.set(0, Y - CELLD, zb - 0.05); g.add(cup); cups.push(cup);
    const part = (w, h, d, x, y, z, m) => { const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); o.position.set(x, y, z); o.castShadow = true; cup.add(o); };
    part(0.092, 0.004, 0.096, 0, 0.002, 0, cm); // 底（ボールは底の上・左右の板の内側 0.042 に収まる）
    for (const s of [-1, 1]) part(0.004, 0.055, 0.096, s * 0.044, 0.0275, 0, cm);
    const ut = cupTex(k === NS - 1 ? 'JP' : 'UP'), fm = new THREE.MeshStandardMaterial({ map: ut, emissive: 0xffffff, emissiveMap: ut, emissiveIntensity: 0.25, roughness: 0.4 });
    part(0.092, 0.13, 0.004, 0, 0.065, -0.046, [cm, cm, cm, cm, fm, cm]);
  }
  // リフト：B（押し台の奥・ボールが出る所）→ 1 段目 → 2 段目 → 3 段目。金のレール 2 本の上を台車（金の輪）が走る
  const LP = [new THREE.Vector3(LX, PH + 0.6, -0.73), ...R.STAGES.map((_, k) => new THREE.Vector3(LX, SY(k) + BR, runZ(k, XL)))];
  const ease = (u) => u * u * (3 - 2 * u);
  const carSeg = (u) => Math.max(0, Math.min(NS - 1, Math.floor(u)));
  const carPos = (u, out) => { const s = carSeg(u), f = Math.min(1, Math.max(0, u - s)); return out.lerpVectors(LP[s], LP[s + 1], ease(f)); };
  { const ext = LP[NS].clone().add(LP[NS].clone().sub(LP[NS - 1]).setLength(0.06)), path = [...LP, ext], Y1 = new THREE.Vector3(0, 1, 0);
    for (const s of [-1, 1]) {
      const at = (p) => new THREE.Vector3(p.x + s * LR, p.y - CAR, p.z);
      for (let i = 0; i + 1 < path.length; i++) { const a = at(path[i]), b = at(path[i + 1]), m = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, a.distanceTo(b), 8), GOLD); m.position.copy(a).add(b).multiplyScalar(0.5); m.quaternion.setFromUnitVectors(Y1, b.clone().sub(a).normalize()); m.castShadow = true; tower.add(m); }
      for (const p of path.slice(1, -1)) { const j = new THREE.Mesh(new THREE.SphereGeometry(0.0062, 8, 6), GOLD); j.position.copy(at(p)); tower.add(j); }
      for (const p of [path[0], ext]) { const top = p.y - CAR - 0.009, post = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, top - BASE, 8), RAIL); post.position.set(p.x + s * LR, (top + BASE) / 2, p.z); post.castShadow = true; tower.add(post); } // 支えの柱は両はしだけ（台車が通らない所）
    }
  }
  const car = new THREE.Group(); tower.add(car); const shoes = [];
  { const ring = new THREE.Mesh(new THREE.TorusGeometry(0.034, 0.005, 8, 24), GOLD); ring.rotation.x = Math.PI / 2; ring.castShadow = true; car.add(ring); // ボールが乗る輪（輪の管とボールの間は 0）
    for (const s of [-1, 1]) { const arm = new THREE.Mesh(new THREE.BoxGeometry(0.016, 0.005, 0.008), GOLD); arm.position.set(s * 0.045, 0, 0); car.add(arm); const sh = new THREE.Mesh(new THREE.BoxGeometry(0.016, 0.016, 0.03), ORANGE_D); sh.position.set(s * LR, 0, 0); car.add(sh); shoes.push(sh); } }
  // てっぺん：JP の札（たまった枚数）とヤシの葉。いちばん上の段の奥の板の上に乗る
  const jpC = document.createElement('canvas'); jpC.width = 512; jpC.height = 160;
  const jpTex = new THREE.CanvasTexture(jpC); jpTex.colorSpace = THREE.SRGBColorSpace;
  const JPY = SY(NS - 1) + 0.3 + 0.0875, JPZ = SZB(NS - 1) - CD - 0.02;
  { const s = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.175, 0.04), [ORANGE_D, ORANGE_D, ORANGE_D, ORANGE_D, new THREE.MeshStandardMaterial({ map: jpTex, emissive: 0xffffff, emissiveMap: jpTex, emissiveIntensity: 0.5, roughness: 0.5 }), ORANGE_D]); s.position.set(0, JPY, JPZ); s.castShadow = true; tower.add(s);
    for (let i = 0; i < 9; i++) lamp(-0.26 + i * 0.065, JPY - 0.1, JPZ + 0.025, i % 2 ? 0xff7a3a : 0xfff0a0, tower); }
  const leafG = (() => { const s = new THREE.Shape(); s.moveTo(0, 0); s.quadraticCurveTo(0.12, 0.07, 0.34, 0.0); s.quadraticCurveTo(0.14, -0.035, 0, 0); return new THREE.ExtrudeGeometry(s, { depth: 0.008, bevelEnabled: true, bevelSize: 0.004, bevelThickness: 0.003, bevelSegments: 1, curveSegments: 10 }); })();
  const LEAF = std(0x2fa84a, { r: 0.55 }), LEAF2 = std(0x248a3c, { r: 0.6 });
  for (const s of [-1, 1]) for (let i = 0; i < 4; i++) {
    const l = new THREE.Mesh(leafG, i % 2 ? LEAF : LEAF2); l.castShadow = true;
    l.position.set(s * 0.26, JPY + 0.03, JPZ - 0.03 + i * 0.02); l.rotation.set(0, s > 0 ? 0 : Math.PI, -0.15 - i * 0.12); tower.add(l); // 垂れすぎない（奥の板に当たらない）
  }
  palmTree(-1.45, -1.2, 1.9, -1); palmTree(1.55, -1.5, 2.15, 1); palmTree(-2.2, -2.3, 2.4, -0.8); palmTree(2.3, -0.3, 1.7, 0.9); // 外へかたむける（台・段の葉に当たらない）
  // ボール
  const ball = new THREE.Mesh(new THREE.SphereGeometry(BR, 24, 16), new THREE.MeshStandardMaterial({ map: ballTex(), roughness: 0.35 })); ball.castShadow = true; ball.visible = false; scene.add(ball);
  const ballLight = new THREE.PointLight(0xfff0c0, 0, 0.5, 1.5); scene.add(ballLight);

  // ---------- メダル ----------
  const mSide = new THREE.MeshStandardMaterial({ color: 0xd9a830, metalness: 0.75, roughness: 0.32 });
  const mFace = new THREE.MeshStandardMaterial({ map: medalFaceTex(), metalness: 0.55, roughness: 0.38, color: 0xffffff });
  const inst = new THREE.InstancedMesh(new THREE.CylinderGeometry(MR, MR, MT, 28), [mSide, mFace, mFace], MAXM + 40); inst.castShadow = true; inst.receiveShadow = true; inst.count = 0; scene.add(inst);
  const ms = []; // { x, y, z, lv: 'top'|'floor'|'air'|'out', vy, vz, win, rx, yaw, spin }
  const dum = new THREE.Object3D();
  function mk(x, y, z, lv) { return { x, y, z, lv, vy: 0, vz: 0, win: false, rx: 0, spin: 0, yaw: Math.random() * 6.28 }; }

  let T = 0, zP = pusherZ(0);
  function fieldInit() {
    const saved = lsGet(FIELD);
    if (Array.isArray(saved) && saved.length > 40 && saved.length <= MAXM) { for (const [lv, x, z] of saved) if ((lv === 0 || lv === 1) && Number.isFinite(x + z)) ms.push(mk(x, lv ? PH : 0, z, lv ? 'top' : 'floor')); }
    if (ms.length) return true;
    const dx = MR * 2.04, dz = MR * 1.78; // はじめ：床と押し台の上に詰めて並べる（ところどころすき間）
    for (let r = 0, z = ZF - MR - 0.03; z > PZ0 + PAMP + MR; z -= dz, r++) for (let x = -FW + MR + (r % 2 ? dx / 2 : 0); x <= FW - MR; x += dx) if (Math.random() < 0.86) ms.push(mk(x, 0, z, 'floor'));
    for (let r = 0, z = ZW + MR + 0.004; z < PZ0 - PAMP - MR * 0.6; z += dz, r++) for (let x = -FW + MR + (r % 2 ? dx / 2 : 0); x <= FW - MR; x += dx) if (Math.random() < 0.8) ms.push(mk(x, PH, z, 'top'));
    return false;
  }

  // ---------- メダルの物理 ----------
  const CELL = MR * 2, grid = new Map();
  const key = (ix, iz) => (ix + 64) * 512 + (iz + 256);
  const levelOf = (m) => (m.lv === 'top' ? 1 : m.lv === 'floor' ? 0 : -1);
  function rebuild() {
    grid.clear();
    for (let i = 0; i < ms.length; i++) { const m = ms[i], L = levelOf(m); if (L < 0) continue; const k = key(Math.floor(m.x / CELL), Math.floor(m.z / CELL)) * 2 + L; let a = grid.get(k); if (!a) grid.set(k, (a = [])); a.push(i); }
  }
  function constrain(m) {
    const lim = FW - MR; if (m.x < -lim) m.x = -lim; else if (m.x > lim) m.x = lim;
    if (m.lv === 'top') { if (m.z < ZW + MR) m.z = ZW + MR; } else if (m.lv === 'floor') { if (m.z < zP + MR) m.z = zP + MR; }
  }
  function separate() {
    const D = MR * 2, D2 = D * D;
    for (let i = 0; i < ms.length; i++) {
      const a = ms[i], L = levelOf(a); if (L < 0) continue;
      const cx = Math.floor(a.x / CELL), cz = Math.floor(a.z / CELL);
      for (let ix = cx - 1; ix <= cx + 1; ix++) for (let iz = cz - 1; iz <= cz + 1; iz++) {
        const arr = grid.get(key(ix, iz) * 2 + L); if (!arr) continue;
        for (const j of arr) {
          if (j <= i) continue; const b = ms[j]; if (levelOf(b) !== L) continue;
          let dx = b.x - a.x, dz = b.z - a.z; const d2 = dx * dx + dz * dz; if (d2 >= D2) continue;
          let d = Math.sqrt(d2); if (d < 1e-6) { dx = Math.random() - 0.5; dz = 0.01; d = Math.hypot(dx, dz); }
          const p = (D - d) / 2 / d; a.x -= dx * p; a.z -= dz * p; b.x += dx * p; b.z += dz * p;
        }
      }
    }
    for (const m of ms) constrain(m);
  }
  // 着く所のすき間：同じ段のメダルとのいちばん深い重なり
  function depthAt(x, z, L, self) {
    let w = 0; const cx = Math.floor(x / CELL), cz = Math.floor(z / CELL);
    for (let ix = cx - 1; ix <= cx + 1; ix++) for (let iz = cz - 1; iz <= cz + 1; iz++) { const arr = grid.get(key(ix, iz) * 2 + L); if (arr) for (const j of arr) { const o = ms[j]; if (!o || o === self || levelOf(o) !== L) continue; w = Math.max(w, MR * 2 - Math.hypot(o.x - x, o.z - z)); } }
    return w;
  }
  // 着いたメダルを、重なりの少ない所へ置く。入れたメダルは近くで探す（ねらった所から遠くしない）。当たりで降ったメダルは段の中のどこか。見つからなければ false
  function land(m) {
    const L = levelOf(m), lim = FW - MR;
    const z0 = L ? ZW + MR : zP + MR, z1 = L ? zP - MR * 0.3 : ZF - MR;
    if (depthAt(m.x, m.z, L, m) < MR * 0.3) return true;
    for (let k = 0; k < 14; k++) {
      const x = m.sh ? (Math.random() * 2 - 1) * lim : Math.max(-lim, Math.min(lim, m.x + (Math.random() * 2 - 1) * 0.12));
      const z = m.sh ? z0 + Math.random() * Math.max(0, z1 - z0) : Math.max(z0, Math.min(z1, m.z + Math.random() * 0.1));
      if (depthAt(x, z, L, m) < MR * 0.3) { m.x = x; m.z = z; return true; }
    }
    return !m.sh; // 自分で入れたメダルは、その場に置いて押し合いでよける
  }
  let got = 0, ballQ = 0, chkGlow = 0, quiet = false;
  function step(dt) {
    const z0 = zP; T += dt; zP = pusherZ(T); const dz = zP - z0;
    for (let i = ms.length - 1; i >= 0; i--) {
      const m = ms[i];
      if (m.lv === 'top') m.z += dz; // 押し台に乗って動く
      else if (m.lv === 'floor') { if (m.y > 0) { m.vy -= 9.8 * dt; m.y = Math.max(0, m.y + m.vy * dt); if (m.y === 0) { m.vy = 0; m.rx = 0; } } }
      else if (m.lv === 'air') {
        m.vy -= 9.8 * dt; m.y += m.vy * dt; m.yaw += m.spin * dt;
        if (m.y <= PH + 0.002) {
          if (m.z < zP - MR * 0.2) { m.lv = 'top'; m.y = PH; } else { m.lv = 'floor'; if (m.z < zP + MR) m.z = zP + MR; } m.spin = 0;
          if (!land(m)) { ms.splice(i, 1); if (!quiet) got++; } // 降ってきたメダルが入るすき間がない（場がいっぱい）：重ねずに、そのまま受け皿へ
        }
      } else if (m.lv === 'out') { // 前のふちから落ちる（受け口・すみの穴の暗い中へ）
        m.vy -= 9.8 * dt; m.y += m.vy * dt; m.z += m.vz * dt; m.rx = Math.min(1.4, m.rx + dt * 6);
        if (m.y < -0.36) { ms.splice(i, 1); if (m.win && !quiet) got++; }
      }
    }
    for (let k = 0; k < 8; k++) { rebuild(); separate(); }
    for (const m of ms) {
      if (m.lv === 'top' && m.z > zP + MR * 0.05) { // 押し台の前から床へ落ちる（落ちる先の床のメダルは押し合いでよける）
        m.lv = 'floor'; m.vy = 0; m.rx = 0.5; if (m.z < zP + MR) m.z = zP + MR;
        if (Math.abs(m.x) < CH && !quiet) { chkGlow = 1; if (ballQ < R.HOLD_MAX + (B ? 0 : 1)) ballQ++; brdDirty = true; sfx('arc-chucker', { vol: 0.6 }); }
      } else if (m.lv === 'floor' && m.z > ZF) { m.lv = 'out'; m.vy = 0; m.vz = 0.25; m.win = Math.abs(m.x) < WIN - MR * 0.3; }
    }
  }

  // ---------- 入れる ----------
  let aimX = 0, holding = false, holdT = 0, cool = 0, saveDirty = false;
  function insert() {
    const w = R.insert(W); if (!w) { say(`メダル切れ。あした <b>${R.MEDAL.daily} 枚</b>まで補充`, 3); return false; }
    if (ms.length >= MAXM) { say('場がいっぱい。少し待ってね', 1.5); return false; }
    W = w; saveDirty = true; jpDirty = true; sfxUnlock(); sfx('arc-insert', { vol: 0.55, rate: 0.95 + Math.random() * 0.1 });
    const m = mk(aimX, CHUTE_Y - 0.06, CHUTE_Z + MR * 0.6 + 0.012, 'air'); m.vy = -0.4; ms.push(m);
    return true;
  }
  const ray = new THREE.Raycaster(), plane = new THREE.Plane(new THREE.Vector3(0, 0, 1), -CHUTE_Z), hit = new THREE.Vector3(), ndc = new THREE.Vector2();
  function aimAt(e) {
    const r = renderer.domElement.getBoundingClientRect(); ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(ndc, camera); if (ray.ray.intersectPlane(plane, hit)) aimX = Math.max(-FW + MR + 0.004, Math.min(FW - MR - 0.004, hit.x));
  }
  const SFX = ['arc-insert', 'arc-payout', 'arc-chucker', 'arc-tick', 'arc-reach', 'arc-miss', 'arc-small', 'arc-shower', 'arc-jackpot', 'arc-spin', 'arc-stop', 'arc-jp-hit'];
  stageEl.addEventListener('pointerdown', (e) => { sfxPreload(SFX); aimAt(e); holding = true; holdT = 0; if (cool <= 0) { insert(); cool = 0.22; } try { stageEl.setPointerCapture(e.pointerId); } catch (er) { /* なくてもよい */ } });
  stageEl.addEventListener('pointermove', (e) => { if (holding || e.pointerType === 'mouse') aimAt(e); });
  const up = () => { holding = false; }; stageEl.addEventListener('pointerup', up); stageEl.addEventListener('pointercancel', up);

  // ---------- ボール（いちばんの見せ場） ----------
  //   pop：リフトの下に出る → lift：台車で段へ上がる → enter：台車から台へはねて入る → wait：「発射」を待つ
  //   → run：光るレールぞいに転がる → drop：ポケットへ落ちる → cup（UP に入った）→ sink → hop：台車に乗る → lift（上の段へ）…
  //                                                   → out（OUT に入った：その段の枚数で終わり）
  let B = null, shower = 0, showerT = 0, jpFlash = 0, brdDirty = true, jpDirty = true, lastRes = null, forceSeq = null;
  const stT = R.STAGES.map((_, k) => k * 0.7), frozen = R.STAGES.map(() => false); // 段ごとの UP の時計（ボールが UP に入っている間は止める）
  let carU = 0, carGoal = 0; // 台車の場所（0＝下・k+1＝k 段目）
  const prev = new THREE.Vector3(), axis = new THREE.Vector3(), mv = new THREE.Vector3(), bp = ball.position;
  function startBall() {
    ballQ--; brdDirty = true;
    B = { k: 0, ph: 'pop', t: 0 }; ball.visible = true; ball.scale.setScalar(0.001); carPos(0, bp); prev.copy(bp);
    sfx('arc-spin', { vol: 0.45 }); say('<b>ボール！</b> 1段目へ', 2.2);
  }
  // レールぞいの道：待つ所 → レールぞいに右へ → ポケットの前へ
  function pathFor(k, cell) {
    const cx = cellX(cell), xT = Math.min(0.34, Math.max(-0.2, cx) + 0.04 + Math.random() * 0.12), pts = [];
    for (let i = 0; i <= 16; i++) { const x = XL + ((xT - XL) * i) / 16; pts.push(new THREE.Vector3(x, SY(k) + BR, runZ(k, x))); }
    const a = pts[pts.length - 1], b = new THREE.Vector3(cx, SY(k) + BR, SZB(k) + 0.035); // ポケットの手前で止まる（ななめに動く間はしきりの上に出ない）
    for (let i = 1; i <= 8; i++) pts.push(a.clone().lerp(b, i / 8));
    const len = [0]; for (let i = 1; i < pts.length; i++) len.push(len[i - 1] + pts[i].distanceTo(pts[i - 1]));
    return { pts, len, L: len[len.length - 1], cell };
  }
  function pathAt(P, s, out) { let i = 1; while (i < P.len.length - 1 && P.len[i] < s) i++; const f = (s - P.len[i - 1]) / Math.max(1e-6, P.len[i] - P.len[i - 1]); return out.lerpVectors(P.pts[i - 1], P.pts[i], Math.min(1, Math.max(0, f))); }
  // 発射：押した時の UP の口で UP に入るかが決まる（rules.js の shot）。入るなら、着く時に口が開いている所・時へ。入らないなら UP の通らない OUT へ
  function plan(k, up) {
    const t0 = stT[k];
    if (up) for (let d = 0.5; d < 8; d += 1 / 60) { const u = R.upAt(k, t0 + d); if (!u.open) continue; const p = pathFor(k, u.pos); if (d >= p.L / 0.8 && d <= p.L / 0.2) { B.path = p; B.D = d; return; } }
    const order = [...Array(R.CELLS).keys()].sort(() => Math.random() - 0.5); let best = null, bestM = -1;
    for (const c of order) {
      const p = pathFor(k, c), d = p.L / V_RUN; let m = 9;
      for (let tt = d - 0.15; tt < d + DROP + 1.4; tt += 1 / 30) { const u = R.upAt(k, t0 + tt); if (u.lift < 0.99) m = Math.min(m, Math.abs(u.pos - c)); } // 下がっている／上がり下がりの途中の UP がいる所はさける
      if (m >= 0.95) { B.path = p; B.D = d; return; }
      if (m > bestM) { bestM = m; best = { p, d }; }
    }
    B.path = best.p; B.D = best.d; B.up = false;
  }
  function fire() {
    if (!B || B.ph !== 'wait') return false;
    const k = B.k, u = R.upAt(k, stT[k]);
    B.up = forceSeq && forceSeq.length ? !!forceSeq.shift() : R.shot(u.open); B.open = u.open;
    plan(k, B.up); B.ph = 'run'; B.t = 0; drawFire(); say('<b>発射！</b>', 1.4);
    sfxUnlock(); sfx('arc-tick', { vol: 0.55 });
    return true;
  }
  function arrive() {
    const k = B.k; brdDirty = true; B.t = 0;
    if (B.up) {
      B.ph = 'cup';
      if (k === NS - 1) { const n = R.payJP(W.jp); lastRes = 'JP'; W = { ...W, jp: R.MEDAL.jpBase }; jpFlash = 4; jpDirty = true; shower += n; saveDirty = true; sfx('arc-jp-hit', { vol: 0.8 }); sfx('arc-jackpot', { vol: 0.7 }); say(`<b>JP！ ${n} 枚</b>が降ってくる`, 4); }
      else { lastRes = 'UP'; sfx('arc-reach', { vol: 0.7 }); say(`<b>UP！</b> ${R.STAGES[k + 1].name}へ`, 2.6); }
    } else {
      const n = R.payOut(k); B.ph = 'out'; lastRes = `OUT ${n}`; shower += n; saveDirty = true;
      sfx(n >= 30 ? 'arc-shower' : 'arc-small', { vol: 0.6 }); say(`OUT… <b>${n} 枚</b>`, 2.4);
    }
  }
  function endBall() { ball.visible = false; ball.scale.setScalar(1); B = null; carGoal = 0; drawFire(); }
  // ボールと段の時計と台車を dt 秒すすめる（撮影の早送りでも同じ物を使う）
  function ballTick(dt) {
    for (let k = 0; k < NS; k++) if (!frozen[k]) stT[k] += dt;
    if (carU !== carGoal) { const upw = carGoal > carU; carU = upw ? Math.min(carGoal, carU + dt / LIFT_D[carSeg(carU)]) : Math.max(carGoal, carU - dt * 2.5); }
    car.position.copy(carPos(carU, mv)).y -= CAR;
    { const s = carSeg(carU), d = mv.subVectors(LP[s + 1], LP[s]); for (const sh of shoes) sh.rotation.x = Math.atan2(d.y, -d.z); } // 台車の足はレールの坂にそろえる
    if (!B) return;
    B.t += dt; const p = bp, k = B.k;
    if (B.ph === 'pop') { carPos(carU, p); ball.scale.setScalar(Math.max(0.001, Math.min(1, B.t / 0.3))); if (B.t >= 0.35) { B.ph = 'lift'; B.t = 0; carGoal = k + 1; } }
    else if (B.ph === 'lift') { carPos(carU, p); if (Math.floor(B.t * 4) !== Math.floor((B.t - dt) * 4)) sfx('arc-tick', { vol: 0.22, rate: 0.8 + carU * 0.15 }); if (carU >= carGoal) { B.ph = 'enter'; B.t = 0; } }
    else if (B.ph === 'enter') { const u = Math.min(1, B.t / 0.55); p.set(LX + (XL - LX) * u, SY(k) + BR + 0.08 * Math.sin(Math.PI * u), runZ(k, XL)); if (u >= 1) { B.ph = 'wait'; B.t = 0; sfx('arc-stop', { vol: 0.4 }); drawFire(); say('UP が下がった時に<b>発射</b>', 30); } }
    else if (B.ph === 'wait') { p.set(XL, SY(k) + BR, runZ(k, XL)); if (B.t > 20) fire(); } // 20 秒押さなければ自動で発射
    else if (B.ph === 'run') { const u = Math.min(1, B.t / B.D); pathAt(B.path, B.path.L * u, p); if (Math.floor(B.t * 5) !== Math.floor((B.t - dt) * 5)) sfx('arc-tick', { vol: 0.18, rate: 1.3 }); if (u >= 1) { B.ph = 'drop'; B.t = 0; if (B.up) frozen[k] = true; } }
    else if (B.ph === 'drop') { // 台のふちから先へ出てから、まっすぐ下へ（ふちの角に当たらない）
      const u = Math.min(1, B.t / DROP), a = Math.min(1, u / 0.45), b = Math.max(0, (u - 0.45) / 0.55), y0 = SY(k) + BR, y1 = SY(k) - CELLD + (B.up ? 0.004 : 0) + BR;
      p.set(cellX(B.path.cell), y0 - (y0 - y1) * b * b, SZB(k) + 0.035 - 0.085 * a); // ポケットのまん中をまっすぐ奥へ
      if (u >= 1) { sfx('arc-stop', { vol: 0.5 }); arrive(); }
    } else if (B.ph === 'cup') { if (B.t > (k === NS - 1 ? 1.6 : 0.8)) { B.ph = 'sink'; B.t = 0; } }
    else if (B.ph === 'sink') { ball.scale.setScalar(Math.max(0.001, 1 - B.t / 0.3)); if (B.t >= 0.3) { frozen[k] = false; if (k === NS - 1) { endBall(); return; } B.ph = 'hop'; B.t = 0; carPos(carU, p); prev.copy(p); } }
    else if (B.ph === 'hop') { carPos(carU, p); ball.scale.setScalar(Math.max(0.001, Math.min(1, B.t / 0.3))); if (B.t >= 0.35) { B.k = k + 1; B.ph = 'lift'; B.t = 0; carGoal = B.k + 1; sfx('arc-spin', { vol: 0.5 }); } }
    else if (B.ph === 'out') { const s = Math.max(0, (B.t - 0.9) / 0.35); ball.scale.setScalar(Math.max(0.001, 1 - s)); if (s >= 1) { endBall(); return; } }
    // 転がり：動いた向きと直角の軸で回す
    mv.subVectors(p, prev); const d = Math.hypot(mv.x, mv.z);
    if (d > 1e-5 && d < 0.1) { axis.set(mv.z, 0, -mv.x).normalize(); ball.rotateOnWorldAxis(axis, d / BR); }
    prev.copy(p);
  }
  // UP の見た目：段の時計の様子（rules.js の upAt）。口が開いている間は明るく
  function drawUps() {
    for (let k = 0; k < NS; k++) {
      const u = R.upAt(k, stT[k]), c = cups[k];
      c.position.x = cellX(u.pos); c.position.y = SY(k) - CELLD + UPH * u.lift;
      cupMats[k].emissiveIntensity = B && B.k === k && (B.ph === 'cup') ? (Math.sin(T * 20) > 0 ? 1.2 : 0.3) : u.open ? 0.55 : 0.12;
    }
  }
  function drawBoard() {
    const g = brdC.getContext('2d'), w = brdC.width, h = brdC.height;
    const bg = g.createLinearGradient(0, 0, 0, h); bg.addColorStop(0, '#2f8fb0'); bg.addColorStop(1, '#13586f'); g.fillStyle = bg; rr(g, 0, 0, w, h, 26); g.fill();
    g.lineWidth = 8; g.strokeStyle = '#7a4a1e'; rr(g, 4, 4, w - 8, h - 8, 22); g.stroke();
    g.font = '900 40px system-ui, sans-serif'; g.textBaseline = 'middle'; g.textAlign = 'left'; g.fillStyle = '#fff8e0'; g.fillText('ボール', 34, h / 2);
    for (let i = 0; i < R.HOLD_MAX; i++) { const x = 200 + i * 62; g.beginPath(); g.arc(x, h / 2, 22, 0, 7); g.fillStyle = i < ballQ ? '#ffd23a' : 'rgba(255,255,255,.22)'; g.fill(); g.lineWidth = 4; g.strokeStyle = 'rgba(0,0,0,.3)'; g.stroke(); }
    if (lastRes) { g.textAlign = 'right'; g.fillStyle = lastRes === 'JP' ? '#ff7a4a' : lastRes === 'UP' ? '#ffd23a' : '#e9dcc4'; g.fillText(lastRes, w - 34, h / 2); }
    brdTex.needsUpdate = true;
  }
  function drawJP() {
    const g = jpC.getContext('2d'), w = jpC.width, h = jpC.height, fl = jpFlash > 0 && Math.sin(jpFlash * 18) > 0;
    g.clearRect(0, 0, w, h);
    const gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, fl ? '#fff3a0' : '#ffcf5a'); gr.addColorStop(1, fl ? '#ffb020' : '#e86a12'); g.fillStyle = gr; rr(g, 6, 6, w - 12, h - 12, 40); g.fill();
    g.lineWidth = 10; g.strokeStyle = '#7a3a0e'; rr(g, 6, 6, w - 12, h - 12, 40); g.stroke();
    g.font = '900 96px system-ui, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineWidth = 14; g.strokeStyle = '#7a2a08';
    const t = `JP ${Math.floor(W.jp)}`; g.strokeText(t, w / 2, h / 2 + 6); g.fillStyle = '#fff8d0'; g.fillText(t, w / 2, h / 2 + 6);
    jpTex.needsUpdate = true;
  }
  const drawFire = () => { const on = !!(B && B.ph === 'wait'); fireBtn.disabled = !on; fireBtn.classList.toggle('go', on); };
  fireBtn.addEventListener('click', () => { if (fire()) sfxPreload(SFX); });
  addEventListener('keydown', (e) => { if ((e.key === ' ' || e.key === 'Enter') && B && B.ph === 'wait') { e.preventDefault(); fire(); } });
  drawFire();

  // ---------- カメラ（画面の形に合わせて台と段が収まるように。ボールの間はボールのいる段へ寄る） ----------
  const KEYPTS = [[-FW - 0.06, -0.06, ZF + 0.24], [FW + 0.06, -0.06, ZF + 0.24], [-FW - 0.06, 0.05, ZW], [FW + 0.06, 0.05, ZW], [-0.34, JPY + 0.1, JPZ], [0.34, JPY + 0.1, JPZ], [0, -0.3, ZF + 0.24], [LX - 0.07, SY(0), SZF(0)]].map((p) => new THREE.Vector3(...p));
  const STG = R.STAGES.map((_, k) => ({ p: new THREE.Vector3(), q: new THREE.Quaternion(), pts: [[LX - 0.07, SY(k) - 0.05, SZF(k) + 0.1], [0.44, SY(k) - 0.05, SZF(k) + 0.1], [LX - 0.07, SY(k) + 0.26, SZB(k) - CD], [0.44, SY(k) + 0.26, SZB(k) - CD]].map((a) => new THREE.Vector3(...a)) }));
  function fit() {
    const w = stageEl.clientWidth || 1, h = stageEl.clientHeight || 1, asp = w / h; renderer.setSize(w, h, false); camera.aspect = asp;
    const el = asp < 0.8 ? 0.9 : asp < 1.3 ? 0.72 : 0.55; // 縦長ほど上から見下ろす
    camera.fov = asp < 0.8 ? 44 : 36;
    const dir = new THREE.Vector3(0, Math.sin(el), Math.cos(el));
    const place = (tgt, D) => { camera.position.copy(tgt).addScaledVector(dir, D); camera.lookAt(tgt); camera.updateProjectionMatrix(); camera.updateMatrixWorld(); };
    const ext = (pts) => { let x0 = 9, x1 = -9, y0 = 9, y1 = -9; for (const p of pts) { const q = p.clone().project(camera); x0 = Math.min(x0, q.x); x1 = Math.max(x1, q.x); y0 = Math.min(y0, q.y); y1 = Math.max(y1, q.y); } return { x0, x1, y0, y1 }; };
    const fitTo = (tgt, pts, mw, mh) => {
      let lo = 0.3, hi = 9;
      for (let k = 0; k < 26; k++) { const D = (lo + hi) / 2; place(tgt, D); const e = ext(pts); if (e.x1 - e.x0 < mw && e.y1 - e.y0 < mh) hi = D; else lo = D; }
      place(tgt, hi);
      const e = ext(pts), vh = 2 * hi * Math.tan((camera.fov * Math.PI) / 360); // 上下・左右のまん中にそろえる（カメラを横・縦にずらす）
      const upv = new THREE.Vector3(0, 1, 0).applyQuaternion(camera.quaternion), rt = new THREE.Vector3(1, 0, 0).applyQuaternion(camera.quaternion);
      camera.position.addScaledVector(upv, ((e.y0 + e.y1) / 2) * vh / 2).addScaledVector(rt, ((e.x0 + e.x1) / 2) * vh * asp / 2); camera.updateMatrixWorld();
    };
    for (const S of STG) { const c = new THREE.Vector3(); for (const p of S.pts) c.addScaledVector(p, 1 / S.pts.length); fitTo(c, S.pts, 1.6, 1.3); S.p.copy(camera.position); S.q.copy(camera.quaternion); }
    fitTo(new THREE.Vector3(0, 0.45, -0.25), KEYPTS, 1.92, 1.9);
    CAM.p0.copy(camera.position); CAM.q0.copy(camera.quaternion);
    if (CAM.f > 0) applyCam();
  }
  const CAM = { p0: new THREE.Vector3(), q0: new THREE.Quaternion(), p1: new THREE.Vector3(), q1: new THREE.Quaternion(), f: 0, k: 0 };
  function applyCam() {
    const a = Math.max(0, Math.min(NS - 1, Math.floor(CAM.k))), b = Math.min(NS - 1, a + 1), fr = Math.min(1, Math.max(0, CAM.k - a));
    CAM.p1.lerpVectors(STG[a].p, STG[b].p, fr); CAM.q1.slerpQuaternions(STG[a].q, STG[b].q, fr);
    const k = CAM.f * CAM.f * (3 - 2 * CAM.f); camera.position.lerpVectors(CAM.p0, CAM.p1, k); camera.quaternion.slerpQuaternions(CAM.q0, CAM.q1, k); camera.updateMatrixWorld();
  }
  new ResizeObserver(fit).observe(stageEl); fit();

  // ---------- 回す ----------
  if (!fieldInit()) { quiet = true; for (let i = 0; i < Math.round(PPER * 60); i++) step(1 / 60); quiet = false; } // はじめは 1 往復ならす（ただで取れないように）
  let saveT = 0, last = performance.now(), acc = 0, paused = false, payT = 0, fT = 0, gotShow = 0, gotT = 0;
  function frame(tm) {
    const dt = Math.min(0.1, Math.max(0, (tm - last) / 1000)); last = tm;
    if (paused) return;
    acc += dt; while (acc >= 1 / 60) { step(1 / 60); acc -= 1 / 60; }
    cool -= dt; if (holding) { holdT += dt; if (cool <= 0 && holdT > 0.3) { if (!insert()) holding = false; cool = 0.24; } } // 押しっぱなし：続けて入れる
    if (got) { W = R.gain(W, got); gotShow += got; gotT = 1.2; saveDirty = true; if (T - payT > 0.07) { payT = T; sfx('arc-payout', { vol: 0.45, rate: 0.92 + Math.random() * 0.16 }); } got = 0; }
    if (gotT > 0) { gotT -= dt; if (gotT <= 0 && gotShow) { if (msgT <= 0) say(`<b>+${gotShow} 枚</b>`, 1.6); gotShow = 0; } }
    if (!B && ballQ > 0 && carU === 0) startBall();
    ballTick(dt); drawUps();
    // ボールの間はカメラがボールのいる段へ寄り（リフトで上がる間は台車について上へ）、ボールの明かりが段を照らす
    const fGoal = B && !(B.ph === 'out' && B.t > 0.8) && !(B.k === NS - 1 && (B.ph === 'sink' || (B.ph === 'cup' && B.t > 1))) ? 1 : 0;
    const kGoal = B ? (B.ph === 'lift' ? Math.max(0, carU - 1) : B.k) : CAM.k;
    const kOld = CAM.k; CAM.k = B && B.ph === 'lift' ? kGoal : CAM.k + (kGoal - CAM.k) * Math.min(1, dt * 4);
    if (CAM.f !== fGoal || CAM.k !== kOld) { CAM.f = fGoal > CAM.f ? Math.min(1, CAM.f + dt / 0.9) : fGoal < CAM.f ? Math.max(0, CAM.f - dt / 0.9) : CAM.f; applyCam(); }
    ballLight.intensity = B && ball.visible ? 0.9 : 0; if (B) ballLight.position.copy(ball.position).y += 0.05;
    if (shower > 0) { showerT -= dt; while (shower > 0 && showerT <= 0) { if (ms.length < MAXM) { const m = mk((Math.random() * 2 - 1) * (FW - MR - 0.02), 0.85 + Math.random() * 0.25, -0.53 + Math.random() * (ZF - 0.15 + 0.53), 'air'); m.vy = -0.2; m.spin = (Math.random() - 0.5) * 8; m.sh = true; ms.push(m); } else got++; shower--; showerT += jpFlash > 0 ? 0.03 : 0.06; } }
    if (jpFlash > 0) { jpFlash -= dt; jpDirty = true; }
    if (msgT > 0) { msgT -= dt; if (msgT <= 0) msgEl.textContent = DEF; }
    if (brdDirty) { drawBoard(); brdDirty = false; }
    if (jpDirty) { drawJP(); jpDirty = false; }
    const fast = jpFlash > 0 || shower > 0 || (B && B.ph === 'cup');
    for (let i = 0; i < lamps.length; i++) lamps[i].material.emissiveIntensity = 0.35 + 0.65 * (Math.sin(T * (fast ? 16 : 3) + i * 0.9) > 0 ? 1 : 0.2);
    chkGlow = Math.max(0, chkGlow - dt * 1.8); chkMat.emissiveIntensity = 0.35 + chkGlow * 1.4;
    pusher.position.z = zP; chute.position.x += (aimX - chute.position.x) * Math.min(1, dt * 18);
    let n = 0;
    for (const m of ms) {
      dum.position.set(m.x, m.y + MT / 2, m.z);
      if (m.lv === 'air') dum.rotation.set(m.yaw * 0.3, m.yaw, m.yaw * 0.2); else dum.rotation.set(m.rx, m.yaw, 0);
      dum.updateMatrix(); inst.setMatrixAt(n++, dum.matrix); if (n >= MAXM + 40) break;
    }
    inst.count = n; inst.instanceMatrix.needsUpdate = true;
    drawCnt();
    saveT += dt; if (saveDirty && saveT > 0.8) { saveT = 0; saveDirty = false; saveW(); }
    if ((fT += dt) > 5) { fT = 0; lsSet(FIELD, ms.filter((m) => m.lv === 'top' || m.lv === 'floor').map((m) => [m.lv === 'top' ? 1 : 0, Math.round(m.x * 1000) / 1000, Math.round(m.z * 1000) / 1000])); }
    renderer.render(scene, camera);
  }
  renderer.setAnimationLoop(frame);
  const pause = (p) => { paused = p; if (!p) last = performance.now(); };
  document.addEventListener('visibilitychange', () => { pause(document.hidden); if (document.hidden) saveW(); });
  addEventListener('pagehide', () => saveW());
  drawCnt();
  // 同じ段のメダルの重なり（めり込み）：中心の距離が直径の 92% より近い組の数
  function overlaps() { let c = 0; const ok = (m) => (m.lv === 'top' || (m.lv === 'floor' && m.y < 0.001)); for (let i = 0; i < ms.length; i++) for (let j = i + 1; j < ms.length; j++) { const a = ms[i], b = ms[j]; if (!ok(a) || !ok(b) || a.lv !== b.lv) continue; if (Math.hypot(a.x - b.x, a.z - b.z) < MR * 2 * 0.92) c++; } return c; }
  // 確かめ用（撮影・テスト）
  // ボールのめり込み：今のボールと段・リフトの物（三角形）との、いちばん深い重なり（m。0 以下ならめり込みなし）
  const tri = new THREE.Triangle(), cp = new THREE.Vector3(), va = new THREE.Vector3(), vb = new THREE.Vector3(), vc = new THREE.Vector3();
  function ballHits() {
    if (!B || !ball.visible || ball.scale.x < 0.99) return { depth: -1, who: '' };
    tower.updateMatrixWorld(true); const c = ball.position; let worst = -1, who = '';
    tower.traverse((o) => {
      if (!o.isMesh) return; const g = o.geometry, pos = g.attributes.position, idx = g.index;
      if (!g.boundingSphere) g.computeBoundingSphere(); const bs = g.boundingSphere.clone().applyMatrix4(o.matrixWorld); if (bs.distanceToPoint(c) > BR) return;
      const n = idx ? idx.count : pos.count;
      for (let i = 0; i < n; i += 3) {
        va.fromBufferAttribute(pos, idx ? idx.getX(i) : i).applyMatrix4(o.matrixWorld); vb.fromBufferAttribute(pos, idx ? idx.getX(i + 1) : i + 1).applyMatrix4(o.matrixWorld); vc.fromBufferAttribute(pos, idx ? idx.getX(i + 2) : i + 2).applyMatrix4(o.matrixWorld);
        tri.set(va, vb, vc); tri.closestPointToPoint(c, cp); const dep = BR - cp.distanceTo(c);
        if (dep > worst) { worst = dep; who = `${g.type}(${bs.center.x.toFixed(2)},${bs.center.y.toFixed(2)},${bs.center.z.toFixed(2)})`; }
      }
    });
    return { depth: worst, who };
  }
  // 1 つのボールを最後まで早送りして、いちばん深いめり込みを返す（seq：段ごとに UP に入るか）
  function sweep(seq) {
    if (B) return null;
    for (let i = 0; i < 2000 && carU !== 0; i++) ballTick(1 / 60);
    ballQ++; forceSeq = [...seq]; startBall();
    let worst = -1, who = '', n = 0;
    for (let i = 0; i < 20000 && B; i++) { if (B.ph === 'wait' && B.t > 0.3 + Math.random()) fire(); const ph = B.ph; ballTick(1 / 60); drawUps(); const h = ballHits(); if (h.depth > worst) { worst = h.depth; who = `${h.who}@${ph}`; } n++; }
    for (let i = 0; i < 2000 && carU !== 0; i++) ballTick(1 / 60); // 台車を下へもどしておく
    return { worst, who, n };
  }
  const api = {
    get wallet() { return W; }, get ball() { return B && { ph: B.ph, t: B.t, k: B.k, up: B.up, cell: B.path && B.path.cell, pos: ball.position.toArray() }; }, ms, step, insert, overlaps, fire,
    get car() { return carU; }, up: (k) => R.upAt(k, stT[k]),
    aim: (x) => { aimX = x; }, setJP: (n) => { W = { ...W, jp: n }; jpDirty = true; },
    ball2: (seq) => { ballQ++; brdDirty = true; forceSeq = seq ? [...seq] : null; }, // ボールを出す。seq：段ごとに UP に入るか（true/false）
    // 早送り：ボールが ph になるまで（さらに t 秒）。wait では止まる（発射は fire）
    seek: (ph, t = 0) => { for (let i = 0; i < 6000 && B && B.ph !== ph; i++) { if (B.ph === 'wait') break; ballTick(1 / 60); } for (let i = 0; i < t * 60 && B; i++) ballTick(1 / 60); drawUps(); if (B) { CAM.f = 1; CAM.k = B.ph === 'lift' ? Math.max(0, carU - 1) : B.k; applyCam(); } },
    // 段 k の UP の口が開いた所まで時計をすすめる（撮影用）
    openUp: (k) => { for (let i = 0; i < 600 && !R.upAt(k, stT[k]).open; i++) stT[k] += 1 / 60; drawUps(); },
    // ボールと関わる物どうしの近さ（めり込みの確かめ）。ボールのまん中と UP の板・台・しきりの間がボールの半径より近いと数える
    ballHits, sweep,
    pause,
  };
  window.MEDAL = api;
  return api;
}

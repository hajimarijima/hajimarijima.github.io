// メダル落とし（medal.html・ためし。管理者だけ）：押し出し台の 3D と物理と画面。決まり（財布・ボールの行き先）は js/medal/rules.js。
//   台：奥の壁 → 2 段目の押し台（前後に動く。上にメダルが乗る）→ 下の床 → 前のふち。
//   ・画面をタップした所（左右）の投入口からメダルが落ち、押し台の上に乗る。押し台が下がると奥の壁にこすられて前へ寄り、前のふちから床へ落ちる。
//   ・床のメダルは押し台の前の面に押されて前へ進み、前のふちのまん中（受け口）から落ちたら獲得。左右のすみの穴に落ちた分はなくなる。
//   ・押し台の前のまん中の光る口（チャッカー）を通って落ちるとボールが 1 つ出る（12/17 本人「ボールですよ、上に上がっていく」）。
//     ボールは塔の左のガラスの管を上がり（リフト）、橋を渡って、塔のまわりのらせんのレールを 2 周転がって下り、下の回る盤に落ちる。
//     盤のふちを回ってから、ポケットに入る。入ったポケットで当たり（4・10・30・JP）。JP はたまった枚数が上から降る。
//   めり込み・突き抜けをしないように：ボールはレール 2 本の上に乗る高さ（BH）で走り、管・柱・ポケットのふち（外向きに口が開いた輪）とは決まった道で離れている。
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
// ボールの塔
const TZ = ZW - 0.36;                  // 塔（柱）の奥行きの位置
const DY = PH + 0.6;                   // 回る盤の上の面の高さ
const BR = 0.04;                       // ボールの半径
const RS = 0.2, RG = 0.032, RR = 0.007; // らせん：ボールの通る半径・レール 2 本の左右のずれ・レールの太さ
const BH = 0.036;                      // レールの高さからボールのまん中までの高さ（√((BR+RR)²−RG²)＝0.0344 より上。坂でもめり込まない）
const PKR = 0.045;                     // ポケットの輪の半径
const TURNS = 2, Y_TOP = PH + 1.3, Y_BOT = DY + 0.15; // らせんの巻き数・上と下のレールの高さ
const LX = -0.38, LZ = TZ + RS;        // リフト（ガラスの管）の位置。橋は x=LX → 0 を z=LZ で渡り、らせんの前（θ=90°）につながる
const YL0 = PH + 0.5;                  // リフトの下（ボールが出る所）
const RIM = 0.265, PK = 0.185;         // 盤のふちを回る半径・ポケットのまん中の半径
const helix = (s) => { const th = Math.PI / 2 - s * TURNS * Math.PI * 2; return { th, x: RS * Math.cos(th), z: TZ + RS * Math.sin(th), y: Y_TOP - s * (Y_TOP - Y_BOT) }; };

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
.md-bot{height:calc(44px + env(safe-area-inset-bottom));padding-bottom:env(safe-area-inset-bottom);border-top:2px solid #e8a04a;justify-content:center}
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
.md-msg{min-width:0;font-weight:800;font-size:min(15px,3.8vw);white-space:nowrap;overflow:hidden;color:#5a3a1a}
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
  <div class="md-bot"><span class="md-msg" role="status" aria-live="polite"></span></div></div>`;
  const $ = (s) => root.querySelector(s);
  const stageEl = $('.md-stage'), cntEl = $('.md-cnt'), cntN = $('.md-cnt span'), msgEl = $('.md-msg'), sndBtn = $('.md-snd');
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

  // ---------- ボールの塔 ----------
  //   まん中の木の柱・まわりのらせんのレール（2 本）・左のガラスの管（リフト）と橋・下の回る盤（ポケット 8 つ）・てっぺんの JP の札とヤシの葉
  const tower = new THREE.Group(); scene.add(tower);
  const RAIL = std(0xe8eef2, { r: 0.25, m: 0.8 });
  { const ped = new THREE.Mesh(new THREE.CylinderGeometry(0.31, 0.34, DY - 0.021 - (PH + 0.3), 40), ORANGE); ped.position.set(0, (DY - 0.021 + PH + 0.3) / 2, TZ); ped.castShadow = ped.receiveShadow = true; tower.add(ped);
    const pil = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.045, PH + 1.5 - DY, 16), WOOD); pil.position.set(0, (PH + 1.5 + DY) / 2, TZ); pil.castShadow = true; tower.add(pil); }
  // らせんのレール：ボールの道（helix）から左右に RG ずらした 2 本
  const railCurve = (off) => { const pts = []; for (let i = 0; i <= 160; i++) { const s = i / 160, h = helix(s); pts.push(new THREE.Vector3((RS + off) * Math.cos(h.th), h.y, TZ + (RS + off) * Math.sin(h.th))); } return new THREE.CatmullRomCurve3(pts); };
  for (const off of [-RG, RG]) { const m = new THREE.Mesh(new THREE.TubeGeometry(railCurve(off), 320, RR, 8, false), RAIL); m.castShadow = true; tower.add(m); }
  // 支えの柱（らせんの外の 4 本。ボールの通る所から 0.03 以上はなす）と、柱からレールへの短い腕
  for (const a of [Math.PI / 4, (3 * Math.PI) / 4, (5 * Math.PI) / 4, (7 * Math.PI) / 4]) {
    const ys = []; for (let k = 0; k < 3; k++) { const s = ((((Math.PI / 2 - a) % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI) + 2 * Math.PI * k) / (TURNS * 2 * Math.PI); if (s >= 0 && s <= 1) ys.push(helix(s).y); }
    if (!ys.length) continue;
    const y0 = Math.min(...ys) - 0.02, y1 = Math.max(...ys) + 0.006, PR = 0.265;
    const p = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, y1 - y0, 8), RAIL); p.position.set(PR * Math.cos(a), (y0 + y1) / 2, TZ + PR * Math.sin(a)); tower.add(p);
    for (const y of ys) { const arm = new THREE.Mesh(new THREE.BoxGeometry(PR - RS - RG, 0.006, 0.006), RAIL); arm.position.set(((PR + RS + RG) / 2) * Math.cos(a), y, TZ + ((PR + RS + RG) / 2) * Math.sin(a)); arm.rotation.y = -a; tower.add(arm); }
  }
  // 橋：リフトの上から、らせんの始まり（前）まで。レールはリフトの管の真上から少しはなして始める（上がるボールが当たらない）
  for (const s of [-1, 1]) { const len = -LX - 0.035; const m = new THREE.Mesh(new THREE.CylinderGeometry(RR, RR, len, 8), RAIL); m.rotation.z = Math.PI / 2; m.position.set(LX + 0.035 + len / 2, Y_TOP, LZ + s * RG); tower.add(m); }
  // リフト：ガラスの管（中をボールが上がる）と下の台、上の金の輪
  const tubeTop = Y_TOP + BH - BR - 0.014, tubeBot = YL0 - BR - 0.01;
  { const g = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.052, tubeTop - tubeBot, 24, 1, true), new THREE.MeshStandardMaterial({ color: 0xcff4ff, transparent: true, opacity: 0.28, roughness: 0.1, metalness: 0.1, side: THREE.DoubleSide, depthWrite: false })); g.position.set(LX, (tubeTop + tubeBot) / 2, LZ); tower.add(g);
    for (const y of [tubeTop, tubeBot + 0.02, (tubeTop + tubeBot) / 2]) { const r = new THREE.Mesh(new THREE.TorusGeometry(0.054, 0.005, 8, 24), GOLD); r.rotation.x = Math.PI / 2; r.position.set(LX, y, LZ); tower.add(r); }
    box(0.12, tubeBot - (PH + 0.3), 0.12, ORANGE_D, LX, (tubeBot + PH + 0.3) / 2, LZ, true, tower);
    box(0.14, 0.012, 0.14, GOLD, LX, tubeBot, LZ, false, tower); }
  // 回る盤：上の面にポケットの色（8 つ）、ふちの輪、ポケットのふち（外向きに口の開いた輪。ボールは口から入る）
  const disc = new THREE.Group(); disc.position.set(0, DY, TZ); tower.add(disc);
  const PCOL = { jp: '#ff4a2a', s30: '#ffb020', s10: '#2ab7c9', s4: '#3cc46a', miss: '#e9dcc4' };
  const discTex = canvasTex(512, 512, (g, w) => {
    const c = w / 2; g.fillStyle = '#fff3dc'; g.beginPath(); g.arc(c, c, c, 0, 7); g.fill();
    const n = R.POCKETS.length;
    for (let i = 0; i < n; i++) { // 円の中の扇（キャンバスの角度＝盤の角度。CircleGeometry の uv と合わせる）
      const a0 = ((i - 0.5) / n) * Math.PI * 2, a1 = ((i + 0.5) / n) * Math.PI * 2;
      g.fillStyle = PCOL[R.POCKETS[i]]; g.beginPath(); g.moveTo(c, c); g.arc(c, c, c * 0.93, -a1, -a0); g.closePath(); g.fill();
      g.strokeStyle = '#fff8e8'; g.lineWidth = 6; g.stroke();
      const a = (i / n) * Math.PI * 2, tx = c + Math.cos(a) * c * 0.84, ty = c - Math.sin(a) * c * 0.84; // 字はポケットの外側（ポケットの輪に隠れない）
      g.save(); g.translate(tx, ty); g.rotate(-a - Math.PI / 2); // 字の上はまん中向き（手前に来た時に読める） g.fillStyle = R.POCKETS[i] === 'miss' ? '#8a6a4a' : '#fff'; g.font = `900 ${R.POCKETS[i] === 'miss' ? 26 : 40}px system-ui, sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.lineWidth = 6; g.strokeStyle = 'rgba(0,0,0,.25)'; const t = R.POCKET_NAME[R.POCKETS[i]]; if (R.POCKETS[i] !== 'miss') g.strokeText(t, 0, 0); g.fillText(t, 0, 0); g.restore();
      g.fillStyle = 'rgba(40,20,10,.75)'; g.beginPath(); g.arc(c + Math.cos(a) * c * (PK / 0.31), c - Math.sin(a) * c * (PK / 0.31), c * (0.036 / 0.31), 0, 7); g.fill(); // ポケットの穴
    }
    g.fillStyle = '#c08a52'; g.beginPath(); g.arc(c, c, c * 0.17, 0, 7); g.fill();
  });
  { const top = new THREE.Mesh(new THREE.CircleGeometry(0.31, 64), new THREE.MeshStandardMaterial({ map: discTex, roughness: 0.45 })); top.rotation.x = -Math.PI / 2; top.receiveShadow = true; disc.add(top);
    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.305, 0.008, 8, 64), GOLD); rim.rotation.x = Math.PI / 2; rim.position.y = 0.012; disc.add(rim);
    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.31, 0.31, 0.02, 64, 1, true), ORANGE_D); body.position.y = -0.0102; body.castShadow = true; disc.add(body); } // 盤の厚み（下の台との間を見せない）
  const pkRing = [];
  for (let i = 0; i < R.POCKETS.length; i++) {
    const a = (i / R.POCKETS.length) * Math.PI * 2, gap = (130 * Math.PI) / 180;
    const g = new THREE.Group(); g.position.set(PK * Math.cos(a), 0.006, -PK * Math.sin(a)); g.rotation.y = gap / 2 - (-a); disc.add(g); // 盤の上の角度 a（テクスチャと同じ向き：z は −sin）。口は外向き
    const m = new THREE.Mesh(new THREE.TorusGeometry(PKR, 0.006, 8, 24, Math.PI * 2 - gap), std(0xffe27a, { m: 0.6, r: 0.3, e: 0.05 })); m.rotation.x = -Math.PI / 2; g.add(m); pkRing.push(m);
  }
  // てっぺん：JP の札（たまった枚数）とヤシの葉
  const jpC = document.createElement('canvas'); jpC.width = 512; jpC.height = 160;
  const jpTex = new THREE.CanvasTexture(jpC); jpTex.colorSpace = THREE.SRGBColorSpace;
  const JPY = PH + 1.56;
  { const s = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.175, 0.06), [ORANGE_D, ORANGE_D, ORANGE_D, ORANGE_D, new THREE.MeshStandardMaterial({ map: jpTex, emissive: 0xffffff, emissiveMap: jpTex, emissiveIntensity: 0.5, roughness: 0.5 }), ORANGE_D]); s.position.set(0, JPY, TZ); s.castShadow = true; tower.add(s);
    for (let i = 0; i < 9; i++) lamp(-0.26 + i * 0.065, JPY - 0.1, TZ + 0.035, i % 2 ? 0xff7a3a : 0xfff0a0, tower); }
  const leafG = (() => { const s = new THREE.Shape(); s.moveTo(0, 0); s.quadraticCurveTo(0.12, 0.07, 0.34, 0.0); s.quadraticCurveTo(0.14, -0.035, 0, 0); return new THREE.ExtrudeGeometry(s, { depth: 0.008, bevelEnabled: true, bevelSize: 0.004, bevelThickness: 0.003, bevelSegments: 1, curveSegments: 10 }); })();
  const LEAF = std(0x2fa84a, { r: 0.55 }), LEAF2 = std(0x248a3c, { r: 0.6 });
  for (const s of [-1, 1]) for (let i = 0; i < 4; i++) {
    const l = new THREE.Mesh(leafG, i % 2 ? LEAF : LEAF2); l.castShadow = true;
    l.position.set(s * 0.26, JPY + 0.03, TZ - 0.04 + i * 0.022); l.rotation.set(0, s > 0 ? 0 : Math.PI, -0.2 - i * 0.26); tower.add(l);
  }
  palmTree(-1.45, -1.2, 1.9, -1); palmTree(1.55, -1.5, 2.15, 1); palmTree(-2.2, -2.3, 2.4, -0.8); palmTree(2.3, -0.3, 1.7, 0.9); // 外へかたむける（台・塔の葉に当たらない）
  // ボール
  const ball =new THREE.Mesh(new THREE.SphereGeometry(BR, 24, 16), new THREE.MeshStandardMaterial({ map: ballTex(), roughness: 0.35 })); ball.castShadow = true; ball.visible = false; scene.add(ball);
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
  //   lift：管の中を上がる → bridge：橋を渡る → spiral：らせんを 2 周転がる → fall：盤のふちへ落ちる → rim：ふちを回る → in：ポケットへ → sit：入った（当たり）
  let B = null, discA = 0, shower = 0, showerT = 0, jpFlash = 0, brdDirty = true, jpDirty = true, lastRes = null;
  const DISC_W = 0.7; // 盤の回る速さ（rad/秒）
  const prev = new THREE.Vector3(), axis = new THREE.Vector3(), mv = new THREE.Vector3();
  function startBall() {
    ballQ--; brdDirty = true; const res = R.draw();
    B = { res, ph: 'lift', t: 0 }; ball.visible = true; ball.scale.setScalar(1); ball.position.set(LX, YL0, LZ); prev.copy(ball.position);
    sfx('arc-spin', { vol: 0.45 }); if (msgT <= 0.5) say('<b>ボール！</b> 塔をのぼっていく', 2.2);
  }
  const wrap = (a) => ((a % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
  function ballTick(dt) {
    if (!B) return;
    B.t += dt; const p = ball.position;
    if (B.ph === 'lift') { const D = 1.7, u = Math.min(1, B.t / D); p.set(LX, YL0 + (Y_TOP + BH - YL0) * (u * u * (3 - 2 * u)), LZ); ball.rotation.y += dt * 6; if (u >= 1) { B.ph = 'bridge'; B.t = 0; sfx('arc-tick', { vol: 0.4 }); } }
    else if (B.ph === 'bridge') { const D = 0.9, u = Math.min(1, B.t / D); p.set(LX + (0 - LX) * u, Y_TOP + BH, LZ); if (u >= 1) { B.ph = 'spiral'; B.t = 0; } }
    else if (B.ph === 'spiral') { const D = 4.2, u = Math.min(1, B.t / D), s = u * (0.55 + 0.45 * u) / 1; const h = helix(Math.min(1, s)); p.set(h.x, h.y + BH, h.z); if (Math.floor(B.t * 3) !== Math.floor((B.t - dt) * 3)) sfx('arc-tick', { vol: 0.25, rate: 1.2 }); if (u >= 1) { B.ph = 'fall'; B.t = 0; B.th = h.th; } }
    else if (B.ph === 'fall') {
      const D = 0.38, u = Math.min(1, B.t / D), r = RS + (RIM - RS) * Math.sqrt(u), th = B.th - 0.35 * u, y0 = Y_BOT + BH, y1 = DY + BR;
      p.set(r * Math.cos(th), y0 - (y0 - y1) * u * u, TZ + r * Math.sin(th));
      if (u >= 1) { // 盤に着いた：盤の上の角度（盤といっしょに回る座標）で、ふちを回ってから決まったポケットへ
        sfx('arc-stop', { vol: 0.5 }); B.ph = 'rim'; B.t = 0;
        const phi0 = wrap(th - discA), tgt = wrap(-(B.res.pocket / R.POCKETS.length) * Math.PI * 2); // ポケット i は盤の上で (cos a, −sin a)＝角度 −a
        B.phi0 = phi0; B.dphi = -(wrap(phi0 - tgt) + Math.PI * 4); // 盤と反対へ 2 周と少し
      }
    } else if (B.ph === 'rim') {
      const D = 3.0, u = Math.min(1, B.t / D), phi = B.phi0 + B.dphi * (1 - Math.pow(1 - u, 3)), th = discA + phi;
      p.set(RIM * Math.cos(th), DY + BR, TZ + RIM * Math.sin(th)); B.phi = phi;
      if (u >= 1) { B.ph = 'in'; B.t = 0; }
    } else if (B.ph === 'in') {
      const D = 0.45, u = Math.min(1, B.t / D), r = RIM + (PK - RIM) * (u * u * (3 - 2 * u)), th = discA + B.phi;
      p.set(r * Math.cos(th), DY + BR, TZ + r * Math.sin(th));
      if (u >= 1) { B.ph = 'sit'; B.t = 0; payBall(); }
    } else if (B.ph === 'sit') {
      const th = discA + B.phi; p.set(PK * Math.cos(th), DY + BR, TZ + PK * Math.sin(th));
      const k = Math.max(0, (B.t - 1.4) / 0.35); ball.scale.setScalar(Math.max(0.001, 1 - k)); // ポケットの中へ吸いこまれる
      if (k >= 1) { ball.visible = false; for (const m of pkRing) m.material.emissiveIntensity = 0.05; B = null; return; }
      pkRing[B.res.pocket].material.emissiveIntensity = Math.sin(B.t * 20) > 0 ? 1.2 : 0.3;
    }
    // 転がり：動いた向きと直角の軸で回す
    mv.subVectors(p, prev); const d = Math.hypot(mv.x, mv.z);
    if (d > 1e-5) { axis.set(mv.z, 0, -mv.x).normalize(); ball.rotateOnWorldAxis(axis, d / BR); }
    prev.copy(p);
  }
  function payBall() {
    const { win } = B.res, n = R.payOf(win, W.jp); lastRes = win; brdDirty = true;
    if (win === 'jp') { W = { ...W, jp: R.MEDAL.jpBase }; jpFlash = 4; jpDirty = true; sfx('arc-jp-hit', { vol: 0.8 }); sfx('arc-jackpot', { vol: 0.7 }); say(`<b>JP！ ${n} 枚</b>が降ってくる！`, 4); }
    else if (n > 0) { sfx(n >= 30 ? 'arc-shower' : 'arc-small', { vol: 0.7 }); say(`ボールが「${R.POCKET_NAME[win]}」に！ <b>${n} 枚</b>`, 3); }
    else { sfx('arc-miss', { vol: 0.5 }); say('ボールは「はずれ」', 2); }
    shower += n; saveDirty = true;
  }
  function drawBoard() {
    const g = brdC.getContext('2d'), w = brdC.width, h = brdC.height;
    const bg = g.createLinearGradient(0, 0, 0, h); bg.addColorStop(0, '#2f8fb0'); bg.addColorStop(1, '#13586f'); g.fillStyle = bg; rr(g, 0, 0, w, h, 26); g.fill();
    g.lineWidth = 8; g.strokeStyle = '#7a4a1e'; rr(g, 4, 4, w - 8, h - 8, 22); g.stroke();
    g.font = '900 40px system-ui, sans-serif'; g.textBaseline = 'middle'; g.textAlign = 'left'; g.fillStyle = '#fff8e0'; g.fillText('ボール', 34, h / 2);
    for (let i = 0; i < R.HOLD_MAX; i++) { const x = 200 + i * 62; g.beginPath(); g.arc(x, h / 2, 22, 0, 7); g.fillStyle = i < ballQ ? '#ffd23a' : 'rgba(255,255,255,.22)'; g.fill(); g.lineWidth = 4; g.strokeStyle = 'rgba(0,0,0,.3)'; g.stroke(); }
    if (lastRes) { g.textAlign = 'right'; g.fillStyle = PCOL[lastRes]; g.fillText(R.POCKET_NAME[lastRes], w - 34, h / 2); }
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

  // ---------- カメラ（画面の形に合わせて台と塔が収まるように） ----------
  const KEYPTS = [[-FW - 0.06, -0.06, ZF + 0.24], [FW + 0.06, -0.06, ZF + 0.24], [-FW - 0.06, 0.05, ZW], [FW + 0.06, 0.05, ZW], [-0.34, JPY + 0.1, TZ], [0.34, JPY + 0.1, TZ], [0, -0.3, ZF + 0.24], [LX - 0.07, tubeBot, LZ]].map((p) => new THREE.Vector3(...p));
  function fit() {
    const w = stageEl.clientWidth || 1, h = stageEl.clientHeight || 1, asp = w / h; renderer.setSize(w, h, false); camera.aspect = asp;
    const el = asp < 0.8 ? 0.9 : asp < 1.3 ? 0.72 : 0.55; // 縦長ほど上から見下ろす
    camera.fov = asp < 0.8 ? 44 : 36;
    const tgt = new THREE.Vector3(0, 0.45, -0.25), dir = new THREE.Vector3(0, Math.sin(el), Math.cos(el));
    const place = (D) => { camera.position.copy(tgt).addScaledVector(dir, D); camera.lookAt(tgt); camera.updateProjectionMatrix(); camera.updateMatrixWorld(); };
    const ext = () => { let x0 = 9, x1 = -9, y0 = 9, y1 = -9; for (const p of KEYPTS) { const q = p.clone().project(camera); x0 = Math.min(x0, q.x); x1 = Math.max(x1, q.x); y0 = Math.min(y0, q.y); y1 = Math.max(y1, q.y); } return { x0, x1, y0, y1 }; };
    let lo = 0.6, hi = 9;
    for (let k = 0; k < 26; k++) { const D = (lo + hi) / 2; place(D); const e = ext(); if (e.x1 - e.x0 < 1.92 && e.y1 - e.y0 < 1.9) hi = D; else lo = D; }
    place(hi);
    // 上下・左右のまん中にそろえる（カメラを横・縦にずらす）
    const e = ext(), vh = 2 * hi * Math.tan((camera.fov * Math.PI) / 360);
    const upv = new THREE.Vector3(0, 1, 0).applyQuaternion(camera.quaternion), rt = new THREE.Vector3(1, 0, 0).applyQuaternion(camera.quaternion);
    camera.position.addScaledVector(upv, ((e.y0 + e.y1) / 2) * vh / 2).addScaledVector(rt, ((e.x0 + e.x1) / 2) * vh * asp / 2); camera.updateMatrixWorld();
    // ボールが走る間に寄る先（塔の 4 割ほど近く・塔のまん中を見る）
    CAM.p0.copy(camera.position); CAM.q0.copy(camera.quaternion);
    const F = new THREE.Vector3(0, (DY + Y_TOP) / 2, TZ + 0.12);
    CAM.p1.copy(camera.position).lerp(F, asp < 0.8 ? 0.3 : 0.36); const c2 = camera.clone(); c2.position.copy(CAM.p1); c2.lookAt(F); CAM.q1.copy(c2.quaternion);
    if (CAM.f > 0) applyCam();
  }
  const CAM = { p0: new THREE.Vector3(), q0: new THREE.Quaternion(), p1: new THREE.Vector3(), q1: new THREE.Quaternion(), f: 0 };
  function applyCam() { const k = CAM.f * CAM.f * (3 - 2 * CAM.f); camera.position.lerpVectors(CAM.p0, CAM.p1, k); camera.quaternion.slerpQuaternions(CAM.q0, CAM.q1, k); camera.updateMatrixWorld(); }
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
    discA += DISC_W * dt; disc.rotation.y = -discA;
    if (!B && ballQ > 0) startBall();
    ballTick(dt);
    // ボールの間はカメラが塔へ寄り、ボールの明かりがレールを照らす（入って 1.2 秒でもどる）
    const fGoal = B && !(B.ph === 'sit' && B.t > 1.2) ? 1 : 0;
    if (CAM.f !== fGoal) { CAM.f = fGoal > CAM.f ? Math.min(1, CAM.f + dt / 0.9) : Math.max(0, CAM.f - dt / 0.9); applyCam(); }
    ballLight.intensity = B ? 0.9 : 0; if (B) ballLight.position.copy(ball.position).y += 0.05;
    if (shower > 0) { showerT -= dt; while (shower > 0 && showerT <= 0) { if (ms.length < MAXM) { const m = mk((Math.random() * 2 - 1) * (FW - MR - 0.02), 0.85 + Math.random() * 0.25, -0.53 + Math.random() * (ZF - 0.15 + 0.53), 'air'); m.vy = -0.2; m.spin = (Math.random() - 0.5) * 8; m.sh = true; ms.push(m); } else got++; shower--; showerT += jpFlash > 0 ? 0.03 : 0.06; } }
    if (jpFlash > 0) { jpFlash -= dt; jpDirty = true; }
    if (msgT > 0) { msgT -= dt; if (msgT <= 0) msgEl.textContent = DEF; }
    if (brdDirty) { drawBoard(); brdDirty = false; }
    if (jpDirty) { drawJP(); jpDirty = false; }
    const fast = jpFlash > 0 || shower > 0 || (B && B.ph === 'sit' && B.res.win !== 'miss');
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
  const api = {
    get wallet() { return W; }, get ball() { return B && { ph: B.ph, t: B.t, pos: ball.position.toArray(), win: B.res.win }; }, ms, step, insert, overlaps,
    aim: (x) => { aimX = x; }, setJP: (n) => { W = { ...W, jp: n }; jpDirty = true; },
    ball2: (win) => { const idx = R.POCKETS.indexOf(win); ballQ++; brdDirty = true; const s0 = startBall; startBall = () => { s0(); B.res = { win, pocket: idx }; startBall = s0; }; }, // 決まったポケットへボールを出す
    seek: (ph, t) => { if (B) { while (B && B.ph !== ph) ballTick(1 / 60); if (B) for (let i = 0; i < t * 60; i++) ballTick(1 / 60); } },
    pause,
  };
  window.MEDAL = api;
  return api;
}

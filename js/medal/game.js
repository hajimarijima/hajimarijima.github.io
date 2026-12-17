// メダルの塔（medal.html・ためし。管理者だけ）：塔と 4 段の回る輪の 3D と、手元のボタン。決まり（財布・割合・倍率）は js/medal/rules.js。
//   12/17 本人が見せてくれた動画の機械の仕組み（押し出しの台はない）：
//   ・手元で BET を決めて「ボール発射」。ボールは 1 段目の手前の光る弓形のといを左右に転がり、勢いが落ちた所で目の前を通るポケットに入る。
//   ・輪はずっと回る。1 段目は OUT と、向かい合わせの UP が 2 つ。UP の門（金の柱 2 本と UP の札）は上がったり下がったりする。
//   ・UP に入ると、ボールは塔の中（金の柱 3 本のかご）を上がり、次の段のといに出る。カメラもその段へ寄る。
//   ・2 段目（赤いすけた輪）：×1・×2・×?・UP。3 段目（青）：×3・×6・×?・HOLD・UP。最上段（透明なドームの中の赤い皿）：×6・×12・×15・JP。
//   めり込み・突き抜けをしないように：輪の上の物（しきり・札・門）は、上を通るといの床・腕より低い。ボールは床・とい・ポケットに乗る高さで走る。
//   MEDAL.sweep で、ボールの通る道ぜんぶのめり込みを毎コマ計れる。
//   見た目は島の木と南国とオレンジの色。実在の機械の名前・ロゴ・炎や雷や岩の絵は使わない。幾何学模様・魔法陣の演出は使わない（本人の決まり）。
import * as THREE from 'three';
import * as R from './rules.js';
import { sfx, sfxUnlock, sfxPreload, soundOn, setSound } from '../play/arcsfx.js';

// ---------- 大きさ（m のつもり） ----------
const BR = 0.04;                 // ボールの半径
const NS = R.STAGES.length;      // 段の数（4）
// 段ごと：輪の外の半径・内の半径・上の面の高さ
const ST = [{ R: 0.62, r: 0.26, Y: 0 }, { R: 0.48, r: 0.2, Y: 0.42 }, { R: 0.36, r: 0.15, Y: 0.82 }, { R: 0.24, r: 0.085, Y: 1.2 }];
const RT = (k) => ST[k].R + 0.06; // といのまん中の半径（輪の外）
const ROLL_UP = 0.06;            // といの床の上の高さ（輪の上の面から）。ボールのまん中は ROLL_UP + BR
const DIV_H = 0.045;             // ポケットの箱の横のかべの高さ（入ってくるボールの下 0.06 より低い）
const HOOD_H = 0.06;             // ポケットの箱の奥の屋根の高さ
const SIGN_H = 0.05;             // 屋根の上に立つ札の高さ
const HD = (k) => Math.min(0.1, ST[k].R - ST[k].r - 2 * 0.04 - 0.04); // 奥の屋根の深さ
const RS = (k) => Math.max((ST[k].R + ST[k].r) / 2, ST[k].r + HD(k) + 0.04 + 0.012); // ポケットに入ったボールのまん中の半径
const LIP_H = 0.02;              // 輪の外のふちの高さ
const CAGE = 0.06, ROD = 0.004;  // 塔の中のかご（金の柱 3 本）の半径・柱の太さ
const A = 0.75;                  // といの弓の半分の角度（前＝90° から左右へ）
const FRONT = Math.PI / 2;       // 前（カメラの方・+z）の角度
const THC = FRONT + A + 0.12;    // 2 段目からの、ボールの出口の箱の前（といの左のはし）
const GATE_UP = 0.16;            // UP の門が上がる高さ（上がった札の下は、通るボールの上より上）
const ease = (u) => u * u * (3 - 2 * u);
const posAt = (r, th, y, out) => out.set(r * Math.cos(th), y, r * Math.sin(th)); // 角度 th（x＝cos・z＝sin）の所

const SAVE = 'medal.wallet';
const lsGet = (k) => { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } };
const lsSet = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* 残せなくても遊べる */ } };

// ---------- 絵（キャンバス） ----------
function canvasTex(w, h, draw) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}
function woodTex(base, dark, w = 512, h = 512, planks = 6) {
  return canvasTex(w, h, (g) => {
    g.fillStyle = base; g.fillRect(0, 0, w, h);
    const s = h / planks;
    for (let i = 0; i < planks; i++) {
      const sh = (i * 37) % 5 - 2; g.fillStyle = `rgba(${sh > 0 ? '255,255,255' : '0,0,0'},${Math.abs(sh) * 0.025})`; g.fillRect(0, i * s, w, s);
      g.strokeStyle = dark; g.globalAlpha = 0.18; g.lineWidth = 1.2;
      for (let k = 0; k < 7; k++) { g.beginPath(); const o = (k + 0.5) * s / 7 + Math.sin(i * 3 + k) * 2; g.moveTo(0, i * s + o); g.bezierCurveTo(w * 0.3, i * s + o + 4, w * 0.7, i * s + o - 4, w, i * s + o); g.stroke(); }
      g.globalAlpha = 0.55; g.fillStyle = dark; g.fillRect(0, i * s, w, 2); g.globalAlpha = 1;
    }
  });
}
function ballTex() {
  return canvasTex(256, 128, (g, w, h) => {
    const C = ['#ffd23a', '#ffffff', '#2ab7c9', '#ffffff', '#ff7a2a', '#ffffff'];
    for (let i = 0; i < 6; i++) { g.fillStyle = C[i]; g.fillRect((i * w) / 6, 0, w / 6 + 1, h); }
    g.fillStyle = '#ffffff'; g.fillRect(0, 0, w, 10); g.fillRect(0, h - 10, w, 10);
  });
}
function rr(g, x, y, w, h, r) { g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); }
// ポケットの色と字の色
const PC = { out: ['#e9dcc4', '#7a5a3a'], out2: ['#bfe3d6', '#2a6a5a'], up: ['#ffcf3a', '#c2400e'], x1: ['#ffffff', '#7a4a1e'], x2: ['#ffe6b0', '#9a4a0e'], x3: ['#ffd890', '#9a4a0e'], x6: ['#ffb868', '#8a2a08'], x12: ['#ff9058', '#ffffff'], x15: ['#ff6a4a', '#ffffff'], xq: ['#b8f0ff', '#1a5a8a'], hold: ['#c8f5b0', '#2a6a1a'], jp: ['#e8302a', '#fff3a0'] };

// ---------- 画面（DOM） ----------
const CSS = `
html,body{margin:0;height:100%;background:#1d2a33;overscroll-behavior:none}
.md-app{position:fixed;inset:0;display:flex;flex-direction:column;height:100dvh;font-family:system-ui,-apple-system,"Hiragino Sans","Yu Gothic UI",sans-serif;color:#3a2a18;-webkit-user-select:none;user-select:none}
.md-top,.md-bot{flex:none;display:flex;align-items:center;gap:8px;padding:0 10px;background:linear-gradient(#fff6e6,#ffe7c4);box-sizing:border-box;min-width:0}
.md-top{height:calc(52px + env(safe-area-inset-top));padding-top:env(safe-area-inset-top);border-bottom:2px solid #e8a04a}
.md-bot{height:calc(96px + env(safe-area-inset-bottom));padding-bottom:env(safe-area-inset-bottom);border-top:2px solid #e8a04a;gap:10px}
.md-back{flex:none;display:flex;align-items:center;gap:4px;height:36px;padding:0 12px 0 8px;border:2px solid #e3b077;border-radius:12px;background:#fff;color:#7a4a1e;font-weight:800;font-size:14px;text-decoration:none;white-space:nowrap;box-sizing:border-box}
.md-title{flex:1;min-width:0;font-size:min(17px,4.4vw);font-weight:900;white-space:nowrap;overflow:hidden;color:#c2560e}
.md-snd{flex:none;width:36px;height:36px;display:grid;place-items:center;border:2px solid #e3b077;border-radius:12px;background:#fff;color:#7a4a1e;padding:0;cursor:pointer;box-sizing:border-box}
.md-snd.off{color:#b9a58c}
.md-cnt{flex:none;display:flex;align-items:center;gap:5px;height:36px;padding:0 12px 0 6px;border-radius:18px;background:#3a2a18;color:#ffe27a;font-weight:900;font-size:min(17px,4.4vw);white-space:nowrap;font-variant-numeric:tabular-nums;box-sizing:border-box}
.md-cnt i{width:22px;height:22px;border-radius:50%;background:radial-gradient(circle at 38% 34%,#fff3a8,#f2c440 55%,#b8861c);box-shadow:inset 0 0 0 2px #a87414}
.md-cnt.pop{animation:mdpop .35s ease-out}
@keyframes mdpop{0%{transform:scale(1.18)}100%{transform:none}}
.md-stage{position:relative;flex:1;min-height:0;overflow:hidden;touch-action:none}
.md-stage canvas{display:block;width:100%;height:100%}
.md-say{position:absolute;left:50%;top:10px;transform:translateX(-50%);max-width:calc(100% - 20px);box-sizing:border-box;padding:6px 16px;border-radius:18px;background:rgba(58,42,24,.82);color:#fff6e0;font-weight:900;font-size:min(16px,4.2vw);white-space:nowrap;overflow:hidden;pointer-events:none}
.md-say b{color:#ffd23a}
.md-say.big{background:rgba(194,64,14,.9);font-size:min(20px,5.2vw)}
.md-pan{flex:1;min-width:0;display:flex;flex-direction:column;gap:8px}
.md-row{display:flex;align-items:center;gap:6px;white-space:nowrap;min-width:0}
.md-lab{flex:none;font-weight:900;font-size:13px;color:#7a4a1e;width:34px}
.md-arw{flex:none;width:36px;height:34px;border:2px solid #e3b077;border-radius:10px;background:#fff;color:#c2560e;font:900 14px system-ui,sans-serif;padding:0;cursor:pointer;box-sizing:border-box}
.md-arw:disabled{opacity:.4;cursor:default}
.md-bet{flex:none;min-width:44px;height:34px;display:grid;place-items:center;border-radius:10px;background:#3a2a18;color:#ffe27a;font-weight:900;font-size:17px;font-variant-numeric:tabular-nums;box-sizing:border-box}
.md-unit{flex:none;font-weight:800;font-size:13px;color:#7a4a1e}
.md-get{flex:none;min-width:70px;height:28px;padding:0 10px;display:flex;align-items:center;border-radius:10px;background:#fff;border:2px solid #f0c890;color:#c2400e;font-weight:900;font-size:15px;font-variant-numeric:tabular-nums;box-sizing:border-box}
.md-fire{flex:none;width:80px;height:80px;border-radius:50%;border:3px solid #b8540e;background:radial-gradient(circle at 40% 34%,#fff3a0,#ffc838 45%,#f08a1a);color:#7a2a08;font:900 14px system-ui,sans-serif;white-space:nowrap;padding:0;cursor:pointer;box-sizing:border-box;box-shadow:0 4px 0 #a8480c}
.md-fire:disabled{filter:grayscale(.7);opacity:.55;cursor:default;box-shadow:none}
.md-fire.go{animation:mdgo .9s ease-in-out infinite alternate}
@keyframes mdgo{0%{transform:none}100%{transform:scale(1.06)}}
.md-wait{position:fixed;inset:0;display:grid;place-items:center;background:#fff6e6;font:800 16px system-ui,sans-serif;color:#7a4a1e}
.md-wait div{display:flex;flex-direction:column;align-items:center;gap:14px;white-space:nowrap}
`;
const SPK = (on) => `<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M11 4.7a.7.7 0 0 0-1.2-.5L6.4 7.6A1.4 1.4 0 0 1 5.4 8H3a1 1 0 0 0-1 1v6a1 1 0 0 0 1 1h2.4a1.4 1.4 0 0 1 1 .4l3.4 3.4a.7.7 0 0 0 1.2-.5z"/>${on ? '<path d="M16 9a5 5 0 0 1 0 6"/><path d="M19.4 18.4a9 9 0 0 0 0-12.8"/>' : '<line x1="22" x2="16" y1="9" y2="15"/><line x1="16" x2="22" y1="9" y2="15"/>'}</svg>`;
const BACK = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m12 19-7-7 7-7"/><path d="M19 12H5"/></svg>';

export function showLocked(root) {
  const st = document.createElement('style'); st.textContent = CSS; document.head.append(st);
  root.innerHTML = `<div class="md-wait"><div><span>メダルの塔は準備中です</span><a class="md-back" href="play.html">${BACK}<span>遊ぶへ</span></a></div></div>`;
}

export function openMedal(root, opts = {}) {
  const now = opts.now || (() => Date.now());
  const st = document.createElement('style'); st.textContent = CSS; document.head.append(st);
  root.innerHTML = `<div class="md-app">
  <div class="md-top"><a class="md-back" href="play.html">${BACK}<span>もどる</span></a><b class="md-title">メダルの塔</b><button type="button" class="md-snd" aria-label="音"></button><span class="md-cnt" aria-label="持っているメダル"><i></i><span>0</span></span></div>
  <div class="md-stage"><div class="md-say" role="status" aria-live="polite"></div></div>
  <div class="md-bot"><div class="md-pan">
    <div class="md-row"><span class="md-lab">BET</span><button type="button" class="md-arw" data-d="-1" aria-label="BET を下げる">▼</button><span class="md-bet">1</span><button type="button" class="md-arw" data-d="1" aria-label="BET を上げる">▲</button><span class="md-unit">枚</span></div>
    <div class="md-row"><span class="md-lab">獲得</span><span class="md-get">0 枚</span></div>
  </div><button type="button" class="md-fire">ボール発射</button></div></div>`;
  const $ = (s) => root.querySelector(s);
  const stageEl = $('.md-stage'), cntEl = $('.md-cnt'), cntN = $('.md-cnt span'), sayEl = $('.md-say'), sndBtn = $('.md-snd'), fireBtn = $('.md-fire'), betEl = $('.md-bet'), getEl = $('.md-get');
  const arws = [...root.querySelectorAll('.md-arw')];
  const drawSnd = () => { const on = soundOn(); sndBtn.innerHTML = SPK(on); sndBtn.classList.toggle('off', !on); sndBtn.setAttribute('aria-label', on ? '音を消す' : '音を出す'); };
  sndBtn.onclick = () => { setSound(!soundOn()); drawSnd(); }; drawSnd();

  // ---------- 財布 ----------
  let W = R.wallet(lsGet(SAVE), now());
  const saveW = () => lsSet(SAVE, R.pack(W)); saveW();
  let shownN = -1;
  const drawCnt = () => { if (shownN === W.n) return; const up = W.n > shownN && shownN >= 0; shownN = W.n; cntN.textContent = String(W.n); if (up) { cntEl.classList.remove('pop'); void cntEl.offsetWidth; cntEl.classList.add('pop'); } };
  let sayT = 0;
  const DEF = () => (W.n < R.BET_MIN ? `メダル切れ。あした <b>${R.MEDAL.daily} 枚</b>まで補充` : 'BET を決めて<b>ボール発射</b>');
  const say = (html, sec = 2.4, big = false) => { sayEl.innerHTML = html; sayEl.classList.toggle('big', big); sayT = sec; };
  say(W.first ? `はじめての <b>${R.MEDAL.start} 枚</b>で遊ぼう` : W.gift > 0 ? `きょうの補充 <b>+${W.gift} 枚</b>` : DEF(), W.first || W.gift > 0 ? 4 : 0.01);

  // ---------- 3D ----------
  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance', preserveDrawingBuffer: !!opts.shot });
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2)); renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  stageEl.prepend(renderer.domElement);
  const scene = new THREE.Scene();
  scene.background = canvasTex(512, 512, (g, w, h) => {
    const sky = g.createLinearGradient(0, 0, 0, h); sky.addColorStop(0, '#3a8fc0'); sky.addColorStop(0.55, '#8fd0e8'); sky.addColorStop(1, '#bfe6f2'); g.fillStyle = sky; g.fillRect(0, 0, w, h);
    g.fillStyle = 'rgba(255,255,255,.75)'; for (const [x, y, s] of [[90, 90, 1], [380, 60, 0.8], [260, 150, 0.6]]) { g.beginPath(); g.ellipse(x, y, 46 * s, 14 * s, 0, 0, 7); g.ellipse(x + 26 * s, y - 8 * s, 30 * s, 14 * s, 0, 0, 7); g.fill(); }
  });
  scene.fog = new THREE.Fog(0xbfe6f2, 7, 32);
  const camera = new THREE.PerspectiveCamera(40, 1, 0.05, 40);
  scene.add(new THREE.HemisphereLight(0xfff2dc, 0x3a2a20, 1.15));
  const sun = new THREE.DirectionalLight(0xffffff, 1.5); sun.position.set(1.2, 3.2, 2.2); sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024); Object.assign(sun.shadow.camera, { left: -1.4, right: 1.4, top: 2.2, bottom: -1.2, near: 0.5, far: 8 }); sun.shadow.bias = -0.0008; sun.shadow.normalBias = 0.01;
  scene.add(sun);

  const lamps = [];
  const std = (c, o = {}) => new THREE.MeshStandardMaterial({ color: c, roughness: o.r ?? 0.6, metalness: o.m ?? 0, emissive: o.e ? (o.ec ?? c) : 0x000000, emissiveIntensity: o.e || 0, map: o.map || null, transparent: !!o.op, opacity: o.op ?? 1, side: o.side ?? THREE.FrontSide, depthWrite: o.op ? false : true });
  const mesh = (geo, mat, parent, sh = true) => { const o = new THREE.Mesh(geo, mat); o.castShadow = sh; o.receiveShadow = true; parent.add(o); return o; };
  const box = (w, h, d, m, x, y, z, parent, sh = true) => { const o = mesh(new THREE.BoxGeometry(w, h, d), m, parent, sh); o.position.set(x, y, z); return o; };
  const lamp = (p, col, parent) => { const l = new THREE.Mesh(new THREE.SphereGeometry(0.012, 10, 8), std(col, { e: 0.9 })); l.position.copy(p); parent.add(l); lamps.push(l); return l; };
  const ORANGE = std(0xf08a24, { r: 0.45 }), ORANGE_D = std(0xc8601a, { r: 0.5 });
  const GOLD = std(0xffc94a, { r: 0.3, m: 0.7 });

  // まわり：木の桟橋・海・ヤシ
  { const t = woodTex('#a8784a', '#5a3a1a', 512, 512, 8); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(3, 2.5);
    const fl = new THREE.Mesh(new THREE.BoxGeometry(6, 0.08, 5), std(0xffffff, { r: 0.85, map: t })); fl.position.set(0, -0.59, 0); fl.receiveShadow = true; scene.add(fl);
    const sea = new THREE.Mesh(new THREE.PlaneGeometry(80, 80), std(0x2aa6c0, { r: 0.3, m: 0.1 })); sea.rotation.x = -Math.PI / 2; sea.position.y = -0.8; scene.add(sea); }
  const leafG = (() => { const s = new THREE.Shape(); s.moveTo(0, 0); s.quadraticCurveTo(0.12, 0.07, 0.34, 0.0); s.quadraticCurveTo(0.14, -0.035, 0, 0); return new THREE.ExtrudeGeometry(s, { depth: 0.008, bevelEnabled: true, bevelSize: 0.004, bevelThickness: 0.003, bevelSegments: 1, curveSegments: 10 }); })();
  const LEAF = std(0x2fa84a, { r: 0.55 }), LEAF2 = std(0x248a3c, { r: 0.6 });
  const palmTree = (x, z, h, lean) => {
    const g = new THREE.Group(); g.position.set(x, -0.55, z); scene.add(g);
    const TR = std(0x8a5a2a, { r: 0.85 }); let px = 0, py = 0;
    for (let i = 0; i < 9; i++) { const s = new THREE.Mesh(new THREE.CylinderGeometry(0.05 - i * 0.003, 0.058 - i * 0.003, h / 9 + 0.01, 10), TR); const nx = lean * (i / 9) ** 2 * h * 0.35; s.position.set((px + nx) / 2, py + h / 18, 0); s.rotation.z = -Math.atan2(nx - px, h / 9); s.castShadow = true; g.add(s); px = nx; py += h / 9; }
    for (let i = 0; i < 7; i++) { const l = new THREE.Mesh(leafG, i % 2 ? LEAF : LEAF2); l.scale.setScalar(2.2); l.position.set(px, py, 0); l.rotation.set(0, (i / 7) * Math.PI * 2, -0.35 - (i % 3) * 0.12); l.castShadow = true; g.add(l); }
  };
  palmTree(-1.5, -0.9, 2.1, -1); palmTree(1.6, -1.2, 2.4, 1); palmTree(-2.3, -2.2, 2.6, -0.8); palmTree(2.4, 0.1, 1.9, 0.9);

  // ---------- 塔 ----------
  const machine = new THREE.Group(); scene.add(machine);
  // 1 段目の下の台（オレンジの太い柱）
  { const TOPR = ST[0].R + 0.06 + 0.07; // 1 段目のといの外まで
    const p = mesh(new THREE.CylinderGeometry(TOPR, TOPR + 0.05, 0.44, 64), ORANGE, machine); p.position.y = -0.05 - 0.22; // 台の上の面は -0.05（1 段目の土台の下にくっつく）
    const pl = mesh(new THREE.CylinderGeometry(TOPR + 0.09, TOPR + 0.11, 0.06, 64), ORANGE_D, machine); pl.position.y = -0.55 + 0.03; // 床の上の幅の広い足もと
    for (const y of [-0.09, -0.46]) { const band = mesh(new THREE.TorusGeometry(TOPR + (y < -0.3 ? 0.045 : 0.006), 0.014, 8, 96), GOLD, machine); band.rotation.x = Math.PI / 2; band.position.y = y; } }
  // 塔の中のかご：金の柱 3 本（坂の出口 THC の左右 60° を空ける）
  const CAGE_Y0 = -0.06, CAGE_Y1 = ST[NS - 1].Y + 0.24;
  for (let j = 0; j < 3; j++) { const a = THC + Math.PI / 3 + (j * 2 * Math.PI) / 3, c = mesh(new THREE.CylinderGeometry(ROD, ROD, CAGE_Y1 - CAGE_Y0, 8), GOLD, machine); c.position.set(CAGE * Math.cos(a), (CAGE_Y0 + CAGE_Y1) / 2, CAGE * Math.sin(a)); }
  // 段ごとの物
  const rings = [], gates = [], signTex = {};
  const sign = (code) => signTex[code] || (signTex[code] = canvasTex(128, 96, (g, w, h) => {
    const [bg, fg] = PC[code]; g.fillStyle = bg; rr(g, 3, 3, w - 6, h - 6, 14); g.fill(); g.lineWidth = 6; g.strokeStyle = 'rgba(90,50,20,.55)'; rr(g, 3, 3, w - 6, h - 6, 14); g.stroke();
    const t = R.LABEL[code]; g.font = `900 ${t.length > 3 ? 34 : t.length > 2 ? 44 : 54}px system-ui, sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = fg; g.fillText(t, w / 2, h / 2 + 3);
    if (code === 'out2') { g.fillStyle = 'rgba(42,106,90,.45)'; g.beginPath(); g.arc(w - 20, 20, 8, 0, 7); g.fill(); } // 2 つ目の絵柄（すみに丸）
  }));
  const STYLE = [
    { rim: 0xffc94a, floor: 1, skirt: GOLD, rail: 0xfff0a0 },
    { rim: 0xff4a4a, floor: 0.82, skirt: std(0xff3a3a, { r: 0.3, op: 0.55 }), rail: 0xff9a8a },
    { rim: 0x3a8cff, floor: 1, skirt: std(0x2a6ad0, { r: 0.4 }), rail: 0x9ad0ff },
    { rim: 0xff4a3a, floor: 1, skirt: std(0xc8281a, { r: 0.4 }), rail: 0xffe0a0 },
  ];
  const WALL = [std(0xd99a2a, { r: 0.4, m: 0.3 }), std(0xd8443a, { r: 0.4 }), std(0x3a78d0, { r: 0.4 }), std(0xd8443a, { r: 0.4 })], ROOF = [std(0xffd25a, { r: 0.35, m: 0.4 }), std(0xff7a6a, { r: 0.4 }), std(0x7ab0ff, { r: 0.4 }), std(0xffb04a, { r: 0.4 })];
  const annulus = (r0, r1, h) => { const s = new THREE.Shape(); s.absarc(0, 0, r1, 0, Math.PI * 2, false); const hole = new THREE.Path(); hole.absarc(0, 0, r0, 0, Math.PI * 2, true); s.holes.push(hole); const g = new THREE.ExtrudeGeometry(s, { depth: h, bevelEnabled: false, curveSegments: 64 }); g.rotateX(Math.PI / 2); return g; }; // 上の面が y=0・下へ h
  for (let k = 0; k < NS; k++) {
    const { R: RR, r, Y } = ST[k], P = R.STAGES[k].pockets, N = P.length, S = STYLE[k];
    // 動かない土台（輪の下。かごの外から外の半径まで）
    { const b = mesh(annulus(CAGE + ROD + 0.003, Math.max(k === NS - 1 ? 0.45 : 0, RT(k) + 0.07), 0.03), k === 0 ? ORANGE_D : ORANGE, machine); b.position.y = Y - 0.02; } // 最上段はドームが乗る広さ
    // 回る輪
    const ring = new THREE.Group(); ring.position.y = Y; machine.add(ring); rings.push(ring);
    const tex = canvasTex(1024, 1024, (g, w) => {
      const c = w / 2;
      for (let i = 0; i < N; i++) { const a0 = ((i - 0.5) / N) * Math.PI * 2, a1 = ((i + 0.5) / N) * Math.PI * 2; g.fillStyle = PC[P[i]][0]; g.beginPath(); g.moveTo(c, c); g.arc(c, c, c, a0, a1); g.closePath(); g.fill(); g.strokeStyle = 'rgba(90,50,20,.35)'; g.lineWidth = 6; g.stroke(); }
      if (0) for (let i = 0; i < N; i++) { const a = (i / N) * Math.PI * 2, rr2 = c * (0.5 + 0.5 * (r / RR)) * 0.98; g.save(); g.translate(c + Math.cos(a) * rr2, c + Math.sin(a) * rr2); g.rotate(a - Math.PI / 2); g.font = `900 ${Math.round(c * 0.11)}px system-ui, sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = PC[P[i]][1]; g.globalAlpha = 0.75; g.fillText(R.LABEL[P[i]], 0, 0); g.restore(); }
    });
    { const f = mesh(new THREE.RingGeometry(r, RR, 96, 1), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.5, transparent: S.floor < 1, opacity: S.floor, side: THREE.DoubleSide }), ring, false); f.rotation.x = -Math.PI / 2; f.receiveShadow = true;
      const sk = mesh(new THREE.CylinderGeometry(RR, RR, 0.02, 96, 1, true), S.skirt, ring); sk.position.y = -0.01; // 輪の厚み
      const lip = mesh(new THREE.TorusGeometry(RR - 0.004, 0.008, 8, 96), std(S.rim, { r: 0.3, m: 0.5 }), ring); lip.rotation.x = Math.PI / 2; lip.position.y = LIP_H - 0.008; // 外のふち（上のはし LIP_H）
      const iw = mesh(new THREE.CylinderGeometry(r, r, HOOD_H + 0.02, 64, 1, true), S.skirt, ring); iw.position.y = (HOOD_H - 0.02) / 2; } // 内のかべ（箱の奥）
    for (let i = 0; i < N; i++) {
      const a = ((i + 0.5) / N) * Math.PI * 2, d = mesh(new THREE.BoxGeometry(RR - r - 0.016, DIV_H, 0.008), WALL[k], ring); d.position.set(((RR - 0.014 + r) / 2) * Math.cos(a), DIV_H / 2, ((RR - 0.014 + r) / 2) * Math.sin(a)); d.rotation.y = -a; // 箱の横のかべ（輪のふちの内側まで）
      const th = (i / N) * Math.PI * 2, hd = HD(k), rh = r + hd / 2, hw = 2 * (r + hd) * Math.sin(Math.PI / N) - 0.01;
      const hood = mesh(new THREE.BoxGeometry(hd, HOOD_H, 2 * r * Math.sin(Math.PI / N) + (hw - 2 * r * Math.sin(Math.PI / N)) / 2), [WALL[k], WALL[k], ROOF[k], WALL[k], WALL[k], WALL[k]], ring); hood.position.set(rh * Math.cos(th), HOOD_H / 2, rh * Math.sin(th)); hood.rotation.y = -th; // 箱の奥の屋根
      const sw = hw - 0.004, sg = mesh(new THREE.BoxGeometry(sw, SIGN_H, 0.008), [ORANGE_D, ORANGE_D, ORANGE_D, ORANGE_D, new THREE.MeshStandardMaterial({ map: sign(P[i]), roughness: 0.5, emissive: 0xffffff, emissiveMap: sign(P[i]), emissiveIntensity: 0.15 }), ORANGE_D], ring);
      sg.position.set((r + hd - 0.006) * Math.cos(th), HOOD_H + SIGN_H / 2, (r + hd - 0.006) * Math.sin(th)); sg.rotation.y = Math.PI / 2 - th; // 屋根の上に立つ札（外向き）
      if (k === 0 && P[i] === 'up') { // UP の門：金の柱 2 本と UP の札（上がったり下がったりする）
        const gt = new THREE.Group(); ring.add(gt); const half = Math.PI / N - 0.035, rg = RR - 0.035;
        const posts = [-1, 1].map((s) => { const p = mesh(new THREE.BoxGeometry(0.012, 1, 0.012), GOLD, gt); p.position.set(rg * Math.cos(th + s * half), 0, rg * Math.sin(th + s * half)); return p; });
        const pl = mesh(new THREE.PlaneGeometry(2 * rg * Math.sin(half) - 0.006, 0.045), new THREE.MeshStandardMaterial({ map: sign('up'), emissive: 0xffd040, emissiveMap: sign('up'), emissiveIntensity: 0.4, roughness: 0.4, side: THREE.DoubleSide }), gt, false);
        pl.position.set(rg * Math.cos(th) * Math.cos(half), 0, rg * Math.sin(th) * Math.cos(half)); pl.rotation.y = Math.PI / 2 - th;
        gates.push({ posts, pl });
      }
    }
    // とい：輪の外の弓形の床と、光る外のレール
    const Rt = RT(k), face = THC + (0.04 + 0.01) / Rt, th0 = FRONT - A - 0.12, th1 = k ? face + 0.08 / Rt : FRONT + A + 0.12;
    { const f = mesh(new THREE.RingGeometry(Rt - 0.05, Rt + 0.05, 48, 1, -th1, th1 - th0), std(0xfff3dc, { r: 0.5, side: THREE.DoubleSide }), machine); f.rotation.x = -Math.PI / 2; f.position.y = Y + ROLL_UP;
      const sk = mesh(new THREE.CylinderGeometry(Rt + 0.05, Rt + 0.05, 0.008, 48, 1, true, Math.PI / 2 - th1, th1 - th0), std(S.rim, { r: 0.4, side: THREE.DoubleSide }), machine); sk.position.y = Y + ROLL_UP - 0.004; // 床の外のへり
      const pts = []; for (let i = 0; i <= 48; i++) { const t = th0 + ((th1 - th0) * i) / 48; pts.push(posAt(Rt + 0.055, t, Y + ROLL_UP + 0.02, new THREE.Vector3())); }
      mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 96, 0.008, 8, false), std(S.rail, { e: 0.9, r: 0.3 }), machine, false);
      for (let i = 0; i < 9; i++) lamp(posAt(Rt + 0.062, FRONT - A + (2 * A * i) / 8, Y + ROLL_UP - 0.006, new THREE.Vector3()), i % 2 ? 0x7ae8ff : 0xfff0a0, machine);
      for (const t of [th0 + 0.05, FRONT - A / 2, FRONT, FRONT + A / 2, th1 - 0.05]) { const p = mesh(new THREE.CylinderGeometry(0.014, 0.018, ROLL_UP + 0.016, 10), GOLD, machine); posAt(Rt + 0.025, t, Y - 0.02 + (ROLL_UP + 0.016) / 2, p.position); } // といの支え（土台の上に立つ短い柱）
      if (k) { // ボールの出口の箱（塔の中を上がったボールが、ここの穴から出てくる）
        const g = new THREE.Group(); g.position.y = Y + ROLL_UP; g.rotation.y = -(face + 0.04 / Rt); machine.add(g);
        const bx = mesh(new THREE.BoxGeometry(0.13, 0.12, 0.08), [ORANGE, ORANGE, GOLD, ORANGE, ORANGE, ORANGE], g); bx.position.set(Rt, 0.06, 0);
        const cap = mesh(new THREE.BoxGeometry(0.15, 0.016, 0.1), GOLD, g); cap.position.set(Rt, 0.128, 0);
        const hole = new THREE.Mesh(new THREE.CircleGeometry(0.046, 24), new THREE.MeshBasicMaterial({ color: 0x2a160a })); hole.position.set(Rt, 0.048, -0.0405); hole.rotation.y = Math.PI; g.add(hole);
        const rim = mesh(new THREE.TorusGeometry(0.048, 0.005, 8, 24), GOLD, g, false); rim.position.set(Rt, 0.048, -0.041);
      }
    }
  }
  // 最上段：透明なドームと、てっぺんの JP の札
  const Y3 = ST[NS - 1].Y;
  { const d = new THREE.Mesh(new THREE.SphereGeometry(0.43, 48, 20, 0, Math.PI * 2, 0, Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0xd8f6ff, transparent: true, opacity: 0.16, roughness: 0.05, metalness: 0.2, side: THREE.DoubleSide, depthWrite: false })); d.position.y = Y3 - 0.03; machine.add(d);
    const ring = mesh(new THREE.TorusGeometry(0.43, 0.012, 8, 64), GOLD, machine); ring.rotation.x = Math.PI / 2; ring.position.y = Y3 - 0.03;
    const fin = mesh(new THREE.CylinderGeometry(0.012, 0.018, 0.06, 10), GOLD, machine); fin.position.y = Y3 - 0.03 + 0.43 + 0.02; }
  const jpC = document.createElement('canvas'); jpC.width = 512; jpC.height = 160;
  const jpTex = new THREE.CanvasTexture(jpC); jpTex.colorSpace = THREE.SRGBColorSpace;
  const JPY = Y3 - 0.03 + 0.43 + 0.05 + 0.0875 - 0.003; // 札の下はドームの上の金具に乗る
  { const s = mesh(new THREE.BoxGeometry(0.56, 0.175, 0.04), [ORANGE_D, ORANGE_D, ORANGE_D, ORANGE_D, new THREE.MeshStandardMaterial({ map: jpTex, emissive: 0xffffff, emissiveMap: jpTex, emissiveIntensity: 0.5, roughness: 0.5 }), ORANGE_D], machine); s.position.set(0, JPY, 0);
    for (let i = 0; i < 9; i++) lamp(new THREE.Vector3(-0.26 + i * 0.065, JPY - 0.1, 0.022), i % 2 ? 0xff7a3a : 0xfff0a0, machine);
    for (const sd of [-1, 1]) for (let i = 0; i < 4; i++) { const l = mesh(leafG, i % 2 ? LEAF : LEAF2, machine); l.position.set(sd * 0.26, JPY + 0.03, -0.015 + i * 0.01); l.rotation.set(0, sd > 0 ? 0 : Math.PI, -0.15 - i * 0.12); } }
  // ボール
  const ball = new THREE.Mesh(new THREE.SphereGeometry(BR, 24, 16), new THREE.MeshStandardMaterial({ map: ballTex(), roughness: 0.35 })); ball.castShadow = true; ball.visible = false; scene.add(ball);
  const ballLight = new THREE.PointLight(0xfff0c0, 0, 0.6, 1.5); scene.add(ballLight);

  // ---------- 動き ----------
  let T = 0; // 時計（輪の回り・門）
  const spinOf = (k) => (2 * Math.PI) / R.STAGES[k].spin;
  const pocketTh = (k, i, t) => (i / R.STAGES[k].pockets.length) * Math.PI * 2 - spinOf(k) * t; // ポケット i の今の角度
  const wrapPi = (a) => { a = (a + Math.PI) % (2 * Math.PI); if (a < 0) a += 2 * Math.PI; return a - Math.PI; };
  function drawMachine() {
    for (let k = 0; k < NS; k++) rings[k].rotation.y = spinOf(k) * T;
    const g = R.gateAt(T);
    for (const gt of gates) { const top = 0.05 + GATE_UP * g.lift; for (const p of gt.posts) { p.scale.y = top; p.position.y = top / 2; } gt.pl.position.y = top - 0.0225; gt.pl.material.emissiveIntensity = g.open ? 0.9 : 0.2; }
  }

  // ---------- ボール ----------
  //   roll：といを左右に転がる → drop：目の前のポケットへ → sit：入った（輪といっしょに回る）
  //   → up：沈んで（sink）塔の中を上がり（rise）、箱の穴から（pass）次の段の roll へ / hold：同じ段で rise から / 倍率・JP：払って終わり / OUT：終わり
  let B = null, forceSeq = null, lastGet = 0;
  const prev = new THREE.Vector3(), axis = new THREE.Vector3(), mv = new THREE.Vector3(), bp = ball.position;
  // 転がる：始め th0 → 終わり thf（D 秒）。左右に行ったり来たりして、だんだん小さくなる
  const lo = FRONT - A + 0.03, hi = (k) => (k ? THC : FRONT + A - 0.03);
  const rollTh = (k, u) => { const v = B.thf + (B.th0 - B.thf) * (1 - u) ** 2 * Math.cos(3 * Math.PI * u); return Math.min(hi(k), Math.max(lo, v)); };
  // 入るポケットと時間を決める：結果 code のポケットが、転がり終わった時に前（FRONT−0.05〜+0.3）を通るように
  // 1 段目の UP に入る時、門の札がボールの通る高さ（0.06〜0.14）にかからない（下がりきり か 上がりきり）
  function gateClear(k, code, t0) {
    if (k || code !== 'up') return true;
    for (let t = t0; t < t0 + 0.4; t += 0.02) { const l = R.gateAt(t).lift; if (l > 0.06 && l < 0.86) return false; }
    return true;
  }
  function planRoll(k, code) {
    const P = R.STAGES[k].pockets, idx = P.map((c, i) => (c === code ? i : -1)).filter((i) => i >= 0), D0 = 2.2 + Math.random() * 0.8;
    for (let D = D0; D < D0 + R.STAGES[k].spin + 1; D += 1 / 60) {
      for (const i of idx) { const d = wrapPi(pocketTh(k, i, T + D) - FRONT); if (d > -0.05 && d < 0.3 && gateClear(k, code, T + D)) { B.D = D; B.cell = i; B.thf = FRONT + d; return; } }
    }
    B.D = D0; B.cell = idx[0]; B.thf = FRONT + wrapPi(pocketTh(k, idx[0], T + D0) - FRONT); // 前を通らない時（ない）
  }
  function startRoll(k, th0) {
    const code = forceSeq && forceSeq.length && k ? forceSeq.shift() : k ? R.draw(k) : B.up ? 'up' : (Math.random() < 0.5 ? 'out' : 'out2');
    B.k = k; B.code = code; B.ph = 'roll'; B.t = 0; B.th0 = th0; planRoll(k, code);
  }
  function fire() {
    if (B || W.n < W.bet) return false;
    const w = R.bet(W); if (!w) return false;
    W = w; saveDirty = true; sfxUnlock(); sfxPreload(SFX); sfx('arc-insert', { vol: 0.6 });
    const g = R.gateAt(T); B = { k: 0, open: g.open, bet: W.bet };
    B.up = forceSeq && forceSeq.length ? forceSeq.shift() === 'up' : R.shot(g.open);
    ball.visible = true; ball.scale.setScalar(1); startRoll(0, lo); posAt(RT(0), lo, ST[0].Y + ROLL_UP + BR, bp); prev.copy(bp);
    lastGet = 0; drawUI(); say(g.open ? '<b>門が下がった！</b> ころころ…' : 'ころころ…', 2);
    return true;
  }
  function land() { // ポケットに入った時
    const k = B.k, c = B.code; B.ph = 'sit'; B.t = 0; sfx('arc-stop', { vol: 0.5 });
    if (c === 'up') { sfx('arc-reach', { vol: 0.7 }); say(`<b>${R.STAGES[k + 1].name}突入!!</b>`, 2.6, true); }
    else if (c === 'hold') { sfx('arc-reach', { vol: 0.6 }); say('<b>HOLD!!</b> もう 1 回', 2.2, true); }
    else if (c === 'out' || c === 'out2') { sfx('arc-miss', { vol: 0.5 }); say(`OUT… <b>${B.bet} 枚</b>はなくなった`, 2.6); }
    else {
      const q = c === 'xq' ? R.drawQ() : 1, n = R.pay(c, B.bet, q); B.win = n; lastGet = n; W = R.gain(W, n); saveDirty = true;
      if (c === 'jp') { sfx('arc-jp-hit', { vol: 0.8 }); sfx('arc-jackpot', { vol: 0.7 }); say(`<b>JP!! ${n} 枚 GET</b>`, 4.5, true); jpFlash = 4; }
      else { sfx(n >= B.bet * 6 ? 'arc-shower' : 'arc-small', { vol: 0.7 }); say(`${c === 'xq' ? `×? は <b>×${q}</b>！ ` : ''}<b>${n} 枚 GET</b>`, 3.2, n >= B.bet * 6); }
      drawUI();
    }
  }
  function endBall() { ball.visible = false; ball.scale.setScalar(1); B = null; drawUI(); }
  let jpFlash = 0;
  function ballTick(dt) {
    if (!B) return;
    B.t += dt; const p = bp, k = B.k, s = ST[k];
    if (B.ph === 'roll') {
      const u = Math.min(1, B.t / B.D); posAt(RT(k), rollTh(k, u), s.Y + ROLL_UP + BR, p);
      if (Math.floor(B.t * 4) !== Math.floor((B.t - dt) * 4)) sfx('arc-tick', { vol: 0.16, rate: 1.1 + k * 0.1 });
      if (u >= 1) { B.ph = 'drop'; B.t = 0; }
    } else if (B.ph === 'drop') { // ふちを越えるまでは といの高さ、越えたらポケットの底へ
      const u = Math.min(1, B.t / 0.5), th = pocketTh(k, B.cell, T), rm = RS(k), rad = RT(k) + (rm - RT(k)) * ease(Math.min(1, u / 0.7)), e0 = s.R - 0.01;
      const inside = Math.min(1, Math.max(0, (e0 - rad) / (e0 - rm)));
      posAt(rad, th, s.Y + BR + ROLL_UP * (1 - inside * inside), p); // 輪のふちを越えたら、箱の床へ下りる
      if (u >= 1) land();
    } else if (B.ph === 'sit') {
      posAt(RS(k), pocketTh(k, B.cell, T), s.Y + BR, p);
      const c = B.code, wait = c === 'up' || c === 'hold' ? 0.45 : 0.9;
      if (B.t > wait) { if (c === 'up' || c === 'hold') { B.ph = 'sink'; B.t = 0; } else { const sc = Math.max(0, 1 - (B.t - wait) / 0.35); ball.scale.setScalar(Math.max(0.001, sc)); if (sc <= 0) { endBall(); return; } } }
    } else if (B.ph === 'sink') { // ポケットの穴へ沈む → 塔の中に出る
      posAt(RS(k), pocketTh(k, B.cell, T), s.Y + BR, p); ball.scale.setScalar(Math.max(0.001, 1 - B.t / 0.3));
      if (B.t >= 0.3) { B.ph = 'rise'; B.t = 0; B.k2 = B.code === 'up' ? k + 1 : k; p.set(0, s.Y + BR, 0); prev.copy(p); sfx('arc-spin', { vol: 0.5 }); }
    } else if (B.ph === 'rise') { // かごの中を上がる（見せ場）
      const y0 = s.Y + BR, y1 = ST[B.k2].Y + ROLL_UP + BR, D = B.k2 === k ? 0.6 : 1.5, u = Math.min(1, B.t / D);
      ball.scale.setScalar(Math.min(1, 0.001 + B.t / 0.2)); p.set(0, y0 + (y1 - y0) * ease(u), 0); ball.rotation.y += dt * 8;
      if (u >= 1) { B.k = B.k2; B.ph = 'pass'; B.t = 0; }
    } else if (B.ph === 'pass') { // 塔の中で小さくなって、といの左のはしの箱の穴から出てくる
      if (B.t < 0.15) { ball.scale.setScalar(Math.max(0.001, 1 - B.t / 0.15)); }
      else { posAt(RT(k), THC, s.Y + ROLL_UP + BR, p); if (B.t - dt < 0.15) prev.copy(p); ball.scale.setScalar(Math.max(0.001, Math.min(1, (B.t - 0.15) / 0.25))); }
      if (B.t >= 0.4) { ball.scale.setScalar(1); startRoll(k, THC); sfx('arc-tick', { vol: 0.4 }); }
    }
    mv.subVectors(p, prev); const d = Math.hypot(mv.x, mv.z);
    if (d > 1e-5 && d < 0.2) { axis.set(mv.z, 0, -mv.x).normalize(); ball.rotateOnWorldAxis(axis, d / BR); }
    prev.copy(p);
  }

  // ---------- 手元のボタン ----------
  let saveDirty = false;
  const drawUI = () => {
    const busy = !!B; betEl.textContent = String(W.bet);
    arws[0].disabled = busy || W.bet <= R.BET_MIN; arws[1].disabled = busy || W.bet >= Math.min(R.BET_MAX, Math.max(R.BET_MIN, W.n));
    fireBtn.disabled = busy || W.n < W.bet; fireBtn.classList.toggle('go', !fireBtn.disabled);
    getEl.textContent = `${lastGet} 枚`; jpDirty = true;
  };
  for (const b of arws) b.onclick = () => { if (B) return; W = R.setBet(W, W.bet + +b.dataset.d); saveDirty = true; sfx('arc-tick', { vol: 0.4 }); drawUI(); };
  fireBtn.onclick = () => fire();
  addEventListener('keydown', (e) => { if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); fire(); } });
  const SFX = ['arc-insert', 'arc-payout', 'arc-tick', 'arc-reach', 'arc-miss', 'arc-small', 'arc-shower', 'arc-jackpot', 'arc-spin', 'arc-stop', 'arc-jp-hit'];
  stageEl.addEventListener('pointerdown', () => { sfxUnlock(); sfxPreload(SFX); });
  let jpDirty = true;
  function drawJP() {
    const g = jpC.getContext('2d'), w = jpC.width, h = jpC.height, fl = jpFlash > 0 && Math.sin(jpFlash * 18) > 0;
    g.clearRect(0, 0, w, h);
    const gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, fl ? '#fff3a0' : '#ffcf5a'); gr.addColorStop(1, fl ? '#ffb020' : '#e86a12'); g.fillStyle = gr; rr(g, 6, 6, w - 12, h - 12, 40); g.fill();
    g.lineWidth = 10; g.strokeStyle = '#7a3a0e'; rr(g, 6, 6, w - 12, h - 12, 40); g.stroke();
    g.font = '900 92px system-ui, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineWidth = 14; g.strokeStyle = '#7a2a08';
    const t = `JP ${R.MULT.jp * (B ? B.bet : W.bet)}`; g.strokeText(t, w / 2, h / 2 + 6); g.fillStyle = '#fff8d0'; g.fillText(t, w / 2, h / 2 + 6);
    jpTex.needsUpdate = true;
  }

  // ---------- カメラ（全体と、ボールのいる段へ寄る形） ----------
  const CAMS = { all: { p: new THREE.Vector3(), q: new THREE.Quaternion() }, st: ST.map(() => ({ p: new THREE.Vector3(), q: new THREE.Quaternion() })) };
  function fit() {
    const w = stageEl.clientWidth || 1, h = stageEl.clientHeight || 1, asp = w / h; renderer.setSize(w, h, false); camera.aspect = asp;
    camera.fov = asp < 0.8 ? 46 : 38;
    const place = (tgt, dir, D) => { camera.position.copy(tgt).addScaledVector(dir, D); camera.lookAt(tgt); camera.updateProjectionMatrix(); camera.updateMatrixWorld(); };
    const ext = (pts) => { let x0 = 9, x1 = -9, y0 = 9, y1 = -9; for (const p of pts) { const q = p.clone().project(camera); x0 = Math.min(x0, q.x); x1 = Math.max(x1, q.x); y0 = Math.min(y0, q.y); y1 = Math.max(y1, q.y); } return { x0, x1, y0, y1 }; };
    const fitTo = (tgt, el, pts, mw, mh, out, dy = 0) => { // dy：上の知らせの帯の分だけ絵を下げる（画面の高さの割合×2）
      const dir = new THREE.Vector3(0, Math.sin(el), Math.cos(el)); let lo2 = 0.3, hi2 = 12;
      for (let i = 0; i < 28; i++) { const D = (lo2 + hi2) / 2; place(tgt, dir, D); const e = ext(pts); if (e.x1 - e.x0 < mw && e.y1 - e.y0 < mh) hi2 = D; else lo2 = D; }
      place(tgt, dir, hi2); const e = ext(pts), vh = 2 * hi2 * Math.tan((camera.fov * Math.PI) / 360);
      const upv = new THREE.Vector3(0, 1, 0).applyQuaternion(camera.quaternion), rt = new THREE.Vector3(1, 0, 0).applyQuaternion(camera.quaternion);
      camera.position.addScaledVector(upv, ((e.y0 + e.y1) / 2 + dy) * vh / 2).addScaledVector(rt, ((e.x0 + e.x1) / 2) * vh * asp / 2); camera.updateMatrixWorld();
      out.p.copy(camera.position); out.q.copy(camera.quaternion);
    };
    const V = (x, y, z) => new THREE.Vector3(x, y, z), R0 = RT(0) + 0.08;
    // 全体：1 段目の前から JP の札まで（上から 4 段とも見える）
    fitTo(V(0, 0.6, 0), 0.22, [V(-R0, -0.1, 0), V(R0, -0.1, 0), V(0, -0.1, R0), V(0, -0.55, R0), V(-0.3, JPY + 0.1, 0), V(0.3, JPY + 0.1, 0)], 1.84, 1.68, CAMS.all, 0.1);
    // 段ごと：その段の輪とといが大きく見えて、上の JP の札も入る
    for (let k = 0; k < NS; k++) { const s = ST[k], Rk = RT(k) + 0.08; fitTo(V(0, s.Y + 0.05, 0), 0.3, [V(-Rk, s.Y - 0.03, 0), V(Rk, s.Y - 0.03, 0), V(0, s.Y - 0.03, Rk), V(0, s.Y + 0.25, -s.R), V(-0.3, JPY + 0.1, 0), V(0.3, JPY + 0.1, 0)], 1.8, 1.7, CAMS.st[k]); }
    applyCam();
  }
  const CAM = { f: 0, k: 0 }, cp1 = new THREE.Vector3(), cq1 = new THREE.Quaternion();
  function applyCam() {
    const a = Math.max(0, Math.min(NS - 1, Math.floor(CAM.k))), b = Math.min(NS - 1, a + 1), fr = Math.min(1, Math.max(0, CAM.k - a));
    cp1.lerpVectors(CAMS.st[a].p, CAMS.st[b].p, fr); cq1.slerpQuaternions(CAMS.st[a].q, CAMS.st[b].q, fr);
    const e = ease(CAM.f); camera.position.lerpVectors(CAMS.all.p, cp1, e); camera.quaternion.slerpQuaternions(CAMS.all.q, cq1, e); camera.updateMatrixWorld();
  }
  new ResizeObserver(fit).observe(stageEl); fit();

  // ---------- 回す ----------
  let saveT = 0, last = performance.now(), paused = false;
  function camTick(dt) {
    const fGoal = B && !(B.ph === 'sit' && B.t > 1.2 && B.code !== 'up' && B.code !== 'hold') ? 1 : 0;
    const kGoal = !B ? CAM.k : B.ph === 'rise' ? k01(B) : B.k;
    CAM.f = fGoal > CAM.f ? Math.min(1, CAM.f + dt / 0.8) : Math.max(fGoal, CAM.f - dt / 0.8);
    CAM.k = B && B.ph === 'rise' ? kGoal : CAM.k + (kGoal - CAM.k) * Math.min(1, dt * 3);
    applyCam();
  }
  const k01 = (b) => { const y0 = ST[b.k].Y, y1 = ST[b.k2].Y; return b.k2 === b.k ? b.k : b.k + Math.min(1, Math.max(0, (bp.y - y0) / (y1 - y0))); }; // 上がる間はボールの高さについていく
  function frame(tm) {
    const dt = Math.min(0.1, Math.max(0, (tm - last) / 1000)); last = tm;
    if (paused) return;
    T += dt; drawMachine(); ballTick(dt); camTick(dt);
    ballLight.intensity = B && ball.visible ? 0.9 : 0; if (B) ballLight.position.copy(bp).y += 0.06;
    if (jpFlash > 0) { jpFlash -= dt; jpDirty = true; }
    if (sayT > 0) { sayT -= dt; if (sayT <= 0) { sayEl.innerHTML = B ? (B.k ? `${R.STAGES[B.k].name}` : 'ころころ…') : DEF(); sayEl.classList.remove('big'); } }
    if (jpDirty) { drawJP(); jpDirty = false; }
    const fast = jpFlash > 0 || (B && B.ph === 'sit' && B.code !== 'out' && B.code !== 'out2');
    for (let i = 0; i < lamps.length; i++) lamps[i].material.emissiveIntensity = 0.35 + 0.65 * (Math.sin(T * (fast ? 16 : 3) + i * 0.9) > 0 ? 1 : 0.2);
    drawCnt();
    saveT += dt; if (saveDirty && saveT > 0.6) { saveT = 0; saveDirty = false; saveW(); }
    renderer.render(scene, camera);
  }
  drawUI(); drawCnt(); drawMachine();
  renderer.setAnimationLoop(frame);
  const pause = (p) => { paused = p; if (!p) last = performance.now(); };
  document.addEventListener('visibilitychange', () => { pause(document.hidden); if (document.hidden) saveW(); });
  addEventListener('pagehide', () => saveW());

  // ---------- 確かめ用（撮影・テスト） ----------
  const tri = new THREE.Triangle(), cpt = new THREE.Vector3(), va = new THREE.Vector3(), vb = new THREE.Vector3(), vc = new THREE.Vector3();
  // 今のボールと塔の物（三角形）との、いちばん深い重なり（m。0 以下ならめり込みなし）
  function ballHits() {
    if (!B || !ball.visible || ball.scale.x < 0.99) return { depth: -1, who: '' };
    machine.updateMatrixWorld(true); const c = bp; let worst = -1, who = '';
    machine.traverse((o) => {
      if (!o.isMesh) return; const g = o.geometry, pos = g.attributes.position, idx = g.index;
      if (!g.boundingSphere) g.computeBoundingSphere(); const bs = g.boundingSphere.clone().applyMatrix4(o.matrixWorld); if (bs.distanceToPoint(c) > BR) return;
      const n = idx ? idx.count : pos.count;
      for (let i = 0; i < n; i += 3) {
        va.fromBufferAttribute(pos, idx ? idx.getX(i) : i).applyMatrix4(o.matrixWorld); vb.fromBufferAttribute(pos, idx ? idx.getX(i + 1) : i + 1).applyMatrix4(o.matrixWorld); vc.fromBufferAttribute(pos, idx ? idx.getX(i + 2) : i + 2).applyMatrix4(o.matrixWorld);
        tri.set(va, vb, vc); tri.closestPointToPoint(c, cpt); const dep = BR - cpt.distanceTo(c);
        if (dep > worst) { worst = dep; who = `${g.type}(${bs.center.x.toFixed(2)},${bs.center.y.toFixed(2)},${bs.center.z.toFixed(2)})`; }
      }
    });
    return { depth: worst, who };
  }
  // 1 つのボールを最後まで早送りして、いちばん深いめり込みを返す（seq：段ごとの入る所。例 ['up','up','up','jp']）
  function sweep(seq) {
    if (B) return null; const n0 = W.n; W = { ...W, n: Math.max(W.n, W.bet) }; forceSeq = [...seq]; fire();
    let worst = -1, who = '', n = 0;
    for (let i = 0; i < 30000 && B; i++) { const ph = B.ph; T += 1 / 60; drawMachine(); ballTick(1 / 60); const h = ballHits(); if (h.depth > worst) { worst = h.depth; who = `${h.who}@${ph}`; } n++; }
    W = { ...W, n: n0 }; drawUI();
    return { worst, who, n };
  }
  const api = {
    get wallet() { return W; }, get ball() { return B && { ph: B.ph, t: B.t, k: B.k, code: B.code, cell: B.cell, pos: bp.toArray() }; },
    get gate() { return R.gateAt(T); }, fire, ballHits, sweep, pause,
    setBet: (b) => { W = R.setBet(W, b); drawUI(); }, setN: (n) => { W = { ...W, n }; drawUI(); },
    force: (seq) => { forceSeq = seq ? [...seq] : null; },
    // 早送り：ボールが ph になるまで（さらに t 秒）。門が下がるまで：openGate()
    seek: (ph, t = 0) => { for (let i = 0; i < 20000 && B && B.ph !== ph; i++) { T += 1 / 60; drawMachine(); ballTick(1 / 60); } for (let i = 0; i < t * 60 && B; i++) { T += 1 / 60; drawMachine(); ballTick(1 / 60); } CAM.f = B ? 1 : 0; CAM.k = B ? (B.ph === 'rise' ? k01(B) : B.k) : 0; applyCam(); },
    openGate: () => { for (let i = 0; i < 600 && !R.gateAt(T).open; i++) T += 1 / 60; T += 0.2; drawMachine(); },
  };
  window.MEDAL = api;
  return api;
}

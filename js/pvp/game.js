// 対戦（pvp.html・ためし。管理者だけ）の画面：あいてをえらぶ → リアルタイムの 3D 乱闘（足場の上で 1 対 1）→ 勝ち負け。
//   決まりは js/pvp/rules.js（1/60 秒ずつ step）。入力を作る所は js/pvp/opponent.js（自分＝キーボードかスマホのスティックとボタン、相手＝NPC）。
//   人どうしにする時は、相手の入力（makeOpponent が返す read・dispose）を通信のものに替えるだけ。
//   見た目：自分のキャラ（スキン・装備・王冠）と村人。歩く時は進む向きを向く。止まっている時は相手を向く（少しカメラ側へ）。
//   足場には上からだけ乗る・横と下からは入れない（rules.js）ので、めり込まない。技の飾りは光の粒と線だけ（魔法陣・幾何学模様は使わない）。
//   カメラはふたりを両方入れて、なめらかに追う（ゆらさない）。
import * as THREE from 'three';
import * as R from './rules.js';
import { npcInput, keyInput, padInput, mixInput, KEYS } from './opponent.js';
import { makeCharacter, setArmor, animate } from '../character.js';
import { dress, holdPose, GEAR } from '../dungeon/gear.js';
import { spriteOf } from '../dungeon/sprites.js';
import { sfx, unlockSfx } from '../dungeon/sfx.js';
import { LIC } from '../dungeon/lic.js';
import { JOB } from '../jobs/data.js';

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const svg = (n, s = 20, c = 'currentColor') => { const I = LIC[n]; return I ? `<svg viewBox="0 0 24 24" width="${s}" height="${s}" fill="none" stroke="${c}" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${I.d}</svg>` : ''; };
const BACK = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m12 19-7-7 7-7"/><path d="M19 12H5"/></svg>';
const V3 = THREE.Vector3;
// スマホの丸ボタン（k・絵・字）。並びは CSS（.pv-b[data-k]）で扇の形に置く
const PADB = [['guard', 'shield', 'ガード'], ['skill', 'zap', 'スキル'], ['jump', 'arrow-big-up', 'ジャンプ'], ['strong', 'swords', '強'], ['atk', 'sword', '弱']];
const LOCK_KEY = 'town.pvp.lock'; // いつも相手を見る（入・切）

function addStyle() {
  if (document.getElementById('pv-css')) return;
  const st = document.createElement('style'); st.id = 'pv-css';
  st.textContent = `
html,body{margin:0;height:100%;background:#150f20;color:#f6efff;font-family:system-ui,-apple-system,"Hiragino Sans","Yu Gothic UI",sans-serif}
body{overflow:hidden;-webkit-user-select:none;user-select:none;touch-action:none}
.pv-app{box-sizing:border-box;height:100dvh;display:flex;flex-direction:column;max-width:1280px;margin:0 auto;padding:max(6px,env(safe-area-inset-top)) 8px max(8px,env(safe-area-inset-bottom))}
.pv-app *{box-sizing:border-box}
.pv-bt{position:relative}
.pv-top{flex:none;display:flex;align-items:center;gap:8px;height:42px}
.pv-back{flex:none;display:inline-flex;align-items:center;gap:4px;height:36px;padding:0 12px;border-radius:12px;border:2px solid #4a3a66;background:#241a36;color:#e6dcff;font-weight:800;font-size:14px;line-height:1;font-family:inherit;text-decoration:none;white-space:nowrap;cursor:pointer}
.pv-top h1{margin:0;font-size:20px;font-weight:900;white-space:nowrap;letter-spacing:.04em;text-shadow:0 2px 0 #000}
.pv-tag{flex:none;padding:3px 8px;border-radius:999px;background:#3a2a10;color:#ffd27a;font-size:11px;font-weight:900;white-space:nowrap}
.pv-sp{flex:1}
.pv-clock{flex:none;min-width:64px;padding:5px 10px;border-radius:12px;background:#2a2040;border:2px solid #4a3a66;font-size:18px;font-weight:900;line-height:1;text-align:center;white-space:nowrap;font-variant-numeric:tabular-nums}
.pv-lock{flex:none;display:flex;align-items:center;gap:6px;height:34px;padding:0 10px;border-radius:12px;background:#2a2040;border:2px solid #4a3a66;color:#a89cc0;font:inherit;font-size:13px;font-weight:900;white-space:nowrap;cursor:pointer}
.pv-lock i{width:10px;height:10px;border-radius:50%;background:#5a4a76}
.pv-lock.on{color:#fff4c0;border-color:#ffd84a;background:#4a3a20;box-shadow:0 0 12px rgba(255,216,74,.55)}
.pv-lock.on i{background:#ffd84a;box-shadow:0 0 8px #ffd84a}
.pv-clock.low{color:#ff9a8a;border-color:#a04a4a}
.pv-body{flex:1;min-height:0;overflow:auto;display:flex;flex-direction:column;gap:10px;padding:6px 0}
.pv-me{display:flex;align-items:center;gap:12px;padding:10px 12px;border-radius:16px;background:linear-gradient(160deg,#2e2246,#1e1630);border:2px solid #5a4680;box-shadow:inset 0 2px 0 #ffffff14,0 3px 0 #0a0612}
.pv-me img{flex:none;width:72px;height:84px;object-fit:contain;filter:drop-shadow(0 3px 2px #0008)}
.pv-mx{min-width:0;display:flex;flex-direction:column;gap:3px}
.pv-mx b{font-size:18px;white-space:nowrap}
.pv-mx small{font-size:13px;color:#cbbfe8;white-space:nowrap;font-weight:700}
.pv-h{margin:4px 2px 0;font-size:15px;font-weight:900;color:#ffd27a;white-space:nowrap}
.pv-npcs{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px}
.pv-npc{position:relative;display:flex;flex-direction:column;align-items:center;gap:2px;padding:8px 6px 10px;border-radius:16px;border:2px solid #4a3a66;background:linear-gradient(170deg,#2a2040,#1a1428);color:inherit;font:inherit;cursor:pointer;box-shadow:0 3px 0 #0a0612}
.pv-npc.on{border-color:#ffc84a;background:linear-gradient(170deg,#4a3618,#2a1e12);box-shadow:0 0 0 2px #ffc84a55,0 3px 0 #0a0612}
.pv-npc img{width:64px;height:74px;object-fit:contain;filter:drop-shadow(0 3px 2px #0008)}
.pv-npc b{font-size:13px;white-space:nowrap;max-width:100%;overflow:hidden;text-overflow:ellipsis}
.pv-npc small{font-size:12px;color:#cbbfe8;white-space:nowrap;font-weight:700}
.pv-rk{display:inline-flex;gap:1px;align-items:center;font-size:12px;font-weight:900;white-space:nowrap}
.pv-rk.r1{color:#8fe0a0}.pv-rk.r2{color:#ffd27a}.pv-rk.r3{color:#ff8a7a}
.pv-rules{margin:0;padding:8px 10px;border-radius:14px;background:#1c1529;border:1px solid #3a2e52;display:flex;flex-direction:column;gap:4px}
.pv-rules p{margin:0;display:flex;align-items:center;gap:6px;font-size:13px;font-weight:700;color:#e2d8f6;white-space:nowrap;overflow:hidden}
.pv-rules p b{flex:none;width:4.6em;color:#fff}
.pv-foot{flex:none;padding-top:6px}
.pv-go{display:flex;align-items:center;justify-content:center;gap:8px;width:100%;height:58px;border:0;border-radius:16px;background:linear-gradient(180deg,#ffb84a,#f08a24);color:#3a1c00;font-weight:900;font-size:20px;line-height:1;font-family:inherit;white-space:nowrap;cursor:pointer;box-shadow:inset 0 2px 0 #fff6,0 4px 0 #9a4a10}
.pv-go:active{transform:translateY(2px);box-shadow:inset 0 2px 0 #fff6,0 2px 0 #9a4a10}
/* 戦い */
.pv-stage{position:relative;flex:1;min-height:0;border-radius:16px;overflow:hidden;background:#8fc0e8;border:2px solid #2e2442}
.pv-stage canvas{position:absolute;inset:0;width:100%;height:100%;display:block}
.pv-hud{position:absolute;left:8px;right:8px;top:8px;z-index:2;display:flex;justify-content:space-between;gap:8px;pointer-events:none}
.pv-card{min-width:0;max-width:48%;display:flex;flex-direction:column;gap:1px;padding:5px 10px 6px;border-radius:14px;background:#140e20d8;border:2px solid #5a4680}
.pv-card.b{align-items:flex-end;text-align:right;border-color:#a05050}
.pv-card.a{border-color:#4a7ad0}
.pv-cn{margin:0;display:flex;align-items:baseline;gap:6px;min-width:0;max-width:100%;white-space:nowrap}
.pv-card.b .pv-cn{flex-direction:row-reverse}
.pv-cn b{font-size:13px;overflow:hidden;text-overflow:ellipsis;min-width:0}
.pv-cn span{flex:none;font-size:11px;color:#cbbfe8;font-weight:800}
.pv-cp{margin:0;display:flex;align-items:center;gap:8px;white-space:nowrap}
.pv-card.b .pv-cp{flex-direction:row-reverse}
.pv-pct{font-size:28px;font-weight:900;line-height:1;font-variant-numeric:tabular-nums;text-shadow:0 2px 0 #000}
.pv-pct small{font-size:16px;margin-left:1px}
.pv-st{display:flex;gap:2px;color:#ff7a8a}
.pv-st i{display:block;width:14px;height:14px;opacity:.25}.pv-st i.on{opacity:1}
.pv-big{position:absolute;left:50%;top:42%;z-index:3;transform:translate(-50%,-50%);pointer-events:none;white-space:nowrap;font-size:44px;font-weight:900;color:#fff;text-shadow:0 3px 0 #000,0 0 14px #000;animation:pvbig 1.1s ease-out forwards}
.pv-big.ko{color:#ffd84a}
@keyframes pvbig{0%{opacity:0;scale:1.8}15%{opacity:1;scale:1}75%{opacity:1}100%{opacity:0;scale:1.05}}
.pv-keys{flex:none;margin:6px 0 0;height:30px;display:flex;align-items:center;justify-content:center;gap:14px;font-size:13px;font-weight:800;color:#e2d8f6;white-space:nowrap;overflow:hidden}
.pv-keys span{display:inline-flex;align-items:center;gap:5px;white-space:nowrap}
.pv-keys kbd{display:inline-block;min-width:22px;padding:3px 6px;border-radius:6px;background:#2a2040;border:1px solid #5a4680;border-bottom-width:3px;font:inherit;font-size:12px;color:#fff;text-align:center}
/* スマホの操作：舞台の上に重ねる。左下＝指を置いた所に出るスティック・右下＝丸いボタンを扇の形に */
.pv-pad{position:absolute;inset:0;z-index:3;pointer-events:none}
.pv-stick{position:absolute;left:0;bottom:0;width:calc(100% - 238px);min-width:110px;height:48%;pointer-events:auto;touch-action:none}
.pv-base{position:absolute;left:18px;bottom:22px;width:108px;height:108px;border-radius:50%;background:radial-gradient(circle,#ffffff14 0 55%,#ffffff26 56% 100%);border:2px solid #ffffff40;box-shadow:0 0 0 1px #0004;transition:opacity .2s;opacity:.75;pointer-events:none}
.pv-stick.on .pv-base{opacity:1;transition:none}
.pv-knob{position:absolute;left:50%;top:50%;width:48px;height:48px;transform:translate(-50%,-50%);border-radius:50%;background:radial-gradient(circle at 40% 35%,#ffffffd0,#c8c0e0a8 60%,#8a80a8a0);border:2px solid #ffffffb0;box-shadow:0 3px 8px #0006;pointer-events:none}
.pv-btns{position:absolute;right:max(8px,env(safe-area-inset-right));bottom:10px;width:236px;height:208px;pointer-events:none}
.pv-b{position:absolute;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:1px;padding:0;width:60px;height:60px;border-radius:50%;border:2px solid #ffffff55;background:radial-gradient(circle at 50% 35%,#3a3050d8,#140e20d0);color:#fff;font-family:inherit;font-weight:900;font-size:11px;line-height:1;white-space:nowrap;touch-action:none;pointer-events:auto;box-shadow:0 3px 8px #0007;transition:transform .06s}
.pv-b svg{flex:none}
.pv-b.on{transform:scale(.92);background:radial-gradient(circle at 50% 35%,#6a5a96e8,#2a2040e0);border-color:#fff;box-shadow:0 0 14px #ffe8a0,0 1px 3px #0007}
.pv-b[data-k="atk"]{right:12px;bottom:12px;width:82px;height:82px;font-size:13px;border-color:#ffb08a99}
.pv-b[data-k="strong"]{right:104px;bottom:6px;border-color:#ff8a9a99}
.pv-b[data-k="skill"]{right:98px;bottom:84px;border-color:#ffd84a99}
.pv-b[data-k="jump"]{right:16px;bottom:104px;border-color:#8ae0a899}
.pv-b[data-k="guard"]{right:170px;bottom:148px;width:52px;height:52px;border-color:#8ac0ff99}
.pv-b[data-k="skill"]::after{content:"";position:absolute;inset:0;border-radius:50%;background:conic-gradient(#ffd84a calc(var(--cd,0) * 360deg),#0000 0);-webkit-mask:radial-gradient(circle closest-side,#0000 calc(100% - 5px),#000 calc(100% - 4px));mask:radial-gradient(circle closest-side,#0000 calc(100% - 5px),#000 calc(100% - 4px));opacity:0;pointer-events:none}
.pv-b[data-k="skill"].cd::after{opacity:1}
.pv-b[data-k="skill"].cd{color:#ffffff90}
.pv-res{position:fixed;inset:0;z-index:5;display:grid;place-items:center;background:#0a0612b0;animation:pvfade .35s ease-out}
@keyframes pvfade{from{opacity:0}to{opacity:1}}
.pv-rbox{width:min(92%,420px);padding:18px 16px 16px;border-radius:20px;background:linear-gradient(170deg,#2e2246,#1a1428);border:3px solid #5a4680;text-align:center;box-shadow:0 6px 0 #0a0612}
.pv-rt{margin:0;font-size:44px;font-weight:900;white-space:nowrap;text-shadow:0 3px 0 #000;animation:pvwin .6s cubic-bezier(.2,1.6,.4,1)}
.pv-rt.win{color:#ffd84a}.pv-rt.lose{color:#9ab0d0}.pv-rt.draw{color:#e6dcff}
@keyframes pvwin{from{transform:scale(.4);opacity:0}to{transform:none;opacity:1}}
.pv-rs{margin:6px 0 14px;font-size:14px;font-weight:800;color:#e2d8f6;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.pv-rbtn{display:grid;grid-template-columns:1fr 1fr;gap:8px}
.pv-rbtn button{height:52px;border:0;border-radius:14px;font-weight:900;font-size:16px;line-height:1;font-family:inherit;white-space:nowrap;cursor:pointer}
.pv-rbtn .again{background:linear-gradient(180deg,#ffb84a,#f08a24);color:#3a1c00;box-shadow:0 4px 0 #9a4a10}
.pv-rbtn .sel{background:#3a2e52;color:#f6efff;box-shadow:0 4px 0 #120c1c}
.pv-soon{margin:40px 12px;text-align:center;font-size:16px;font-weight:800;white-space:nowrap}
.pv-soon a{color:#ffd27a}
@media (max-height:720px) and (max-width:759px){.pv-body{gap:5px;padding:4px 0}.pv-h{margin:0 2px}.pv-me{padding:4px 10px}.pv-me img{width:42px;height:48px}.pv-npc{padding:5px 6px 6px;gap:0}.pv-npc img{width:40px;height:44px}.pv-rules{padding:6px 10px;gap:2px}} /* 小さいスマホ：えらぶ画面を 1 画面に入れる */
@media (min-width:760px){.pv-npcs{grid-template-columns:repeat(4,minmax(0,1fr))}.pv-body{justify-content:center;gap:14px}.pv-npc img{width:96px;height:112px}.pv-me img{width:96px;height:112px}.pv-npc{padding:12px 8px 14px}.pv-card{padding:6px 14px 8px}.pv-cn b{font-size:15px}.pv-pct{font-size:34px}}
@media (max-width:420px){.pv-npc img{width:76px;height:88px}.pv-me img{width:84px;height:98px}.pv-rules p{font-size:12px}}
`;
  document.head.append(st);
}

export function showLocked(root) {
  addStyle();
  root.innerHTML = '<p class="pv-soon">対戦は準備中です <a href="play.html">遊ぶへ</a></p>';
}

const rankHtml = (r) => `<span class="pv-rk r${r}">${'★'.repeat(r)}${'☆'.repeat(3 - r)} ${R.RANK[r]}</span>`;
const touchy = () => (window.matchMedia && matchMedia('(pointer:coarse)').matches) || innerWidth < 760;
const clock = (s) => { const t = Math.max(0, Math.ceil(s)); return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`; };
const HEART = '<svg viewBox="0 0 24 24" width="14" height="14" fill="currentColor" aria-hidden="true"><path d="M12 21s-7.5-4.6-9.6-9.3C.9 8.3 3 4.5 6.7 4.5c2.1 0 3.5 1.2 4.3 2.4h2c.8-1.2 2.2-2.4 4.3-2.4 3.7 0 5.8 3.8 4.3 7.2C19.5 16.4 12 21 12 21z"/></svg>';

// ---------- 3D：空と浮かぶ島の足場 ----------
function pixTex(w, h, draw) { const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d'); draw(g, w, h); const t = new THREE.CanvasTexture(c); t.magFilter = THREE.NearestFilter; t.minFilter = THREE.NearestFilter; t.colorSpace = THREE.SRGBColorSpace; return t; }
function noise(g, w, h, cols, seed = 1) { let s = seed; const r = () => ((s = (s * 16807) % 2147483647) / 2147483647); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { g.fillStyle = cols[Math.floor(r() * cols.length)]; g.fillRect(x, y, 1, 1); } }
function buildWorld(scene) {
  const sky = document.createElement('canvas'); sky.width = 2; sky.height = 256; const sg = sky.getContext('2d');
  const gr = sg.createLinearGradient(0, 0, 0, 256); gr.addColorStop(0, '#5a8ad8'); gr.addColorStop(0.55, '#9cc8f0'); gr.addColorStop(1, '#f6d8b8'); sg.fillStyle = gr; sg.fillRect(0, 0, 2, 256);
  const st = new THREE.CanvasTexture(sky); st.colorSpace = THREE.SRGBColorSpace; scene.background = st;
  scene.add(new THREE.HemisphereLight(0xeaf4ff, 0x6a5a48, 1.6));
  const sun = new THREE.DirectionalLight(0xfff2dc, 1.6); sun.position.set(6, 14, 10); scene.add(sun);
  const grassT = pixTex(16, 16, (g, w, h) => noise(g, w, h, ['#5cb84a', '#4ea83e', '#68c454', '#58b046'], 3));
  const sideT = pixTex(16, 16, (g, w, h) => { noise(g, w, h, ['#8a6242', '#7a563a', '#94704c', '#6e4c32'], 5); g.fillStyle = '#5cb84a'; g.fillRect(0, 0, w, 3); g.fillStyle = '#4ea83e'; for (let x = 0; x < w; x += 2) g.fillRect(x, 3, 1, 1 + (x % 3)); });
  const stoneT = pixTex(16, 16, (g, w, h) => { noise(g, w, h, ['#9a9a94', '#8a8a84', '#a8a8a0', '#7e7e78'], 7); g.fillStyle = '#6e6e68'; for (let y = 0; y < h; y += 8) g.fillRect(0, y, w, 1); });
  const woodT = pixTex(16, 4, (g, w, h) => { noise(g, w, h, ['#b88a52', '#a87a44', '#c4965e'], 11); g.fillStyle = '#7a5430'; g.fillRect(0, h - 1, w, 1); });
  const planks = []; // 上の板（キャラの手前に来たら すける）
  const rep = (t, a, b) => { const c = t.clone(); c.wrapS = c.wrapT = THREE.RepeatWrapping; c.repeat.set(a, b); c.needsUpdate = true; return c; };
  const lam = (t) => new THREE.MeshLambertMaterial({ map: t });
  // 足場は rules.js の SURF と同じ形・同じ場所（見た目と当たりがずれない）
  for (const sf of R.SURF) {
    const W = sf.x1 - sf.x0, D = sf.z1 - sf.z0, H = sf.y1 - sf.y0;
    let mats;
    if (sf.id === 'island') { const sx = lam(rep(sideT, W, 1)), sz = lam(rep(sideT, D, 1)); mats = [sz, sz, lam(rep(grassT, W, D)), sx, sx, sx]; }
    else if (sf.id === 'step') { const sx = lam(rep(stoneT, W, 1)), sz = lam(rep(stoneT, D, 1)); mats = [sz, sz, lam(rep(grassT, W, D)), sx, sx, sx]; }
    else { const w = lam(rep(woodT, W, 1)); mats = [w, w, lam(rep(woodT, W, D * 2)), w, w, w]; for (const x of new Set(mats)) x.transparent = true; }
    const b = new THREE.Mesh(new THREE.BoxGeometry(W, H, D), mats); b.position.set((sf.x0 + sf.x1) / 2, (sf.y0 + sf.y1) / 2, (sf.z0 + sf.z1) / 2); scene.add(b);
    if (!sf.solid) planks.push(b);
  }
  // 島の下の岩（だんだん細く）・島のふちの草むらと木（足場の外なので当たりはない）
  const m = R.SURF[0], W = m.x1 - m.x0, D = m.z1 - m.z0, rm = lam(pixTex(16, 16, (g, w, h) => noise(g, w, h, ['#7a6a5a', '#6a5a4c', '#857464', '#5e5044'], 9)));
  [[0.86, 1.4, 0.88, 0], [0.62, 1.3, 0.7, 0.4], [0.36, 1.2, 0.5, -0.6], [0.14, 1.1, 0.3, 0.3]].reduce((y, [w, h, d, x]) => { const r = new THREE.Mesh(new THREE.BoxGeometry(W * w, h, D * d), rm); r.position.set(x, y - h / 2, 0); scene.add(r); return y - h; }, m.y0);
  // 遠くの雲と島（ゆっくり流れる）
  const far = new THREE.Group(); scene.add(far);
  // 雲：白い箱を 3〜4 個重ねたもこもこ（遠くの空に）
  const cm = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.92 }), cs = new THREE.MeshBasicMaterial({ color: 0xe4ecf8, transparent: true, opacity: 0.92 });
  for (let i = 0; i < 9; i++) {
    const c = new THREE.Group(), s = 1 + (i % 3) * 0.35;
    [[0, 0, 4, 1.2], [-1.4, 0.6, 2.2, 1.4], [0.9, 0.8, 2.4, 1.6], [2.2, 0.2, 1.8, 1]].forEach(([x, y, w, h], k) => { const b = new THREE.Mesh(new THREE.BoxGeometry(w * s, h * s, 1.6 * s), k ? cm : cs); b.position.set(x * s, y * s, 0); c.add(b); });
    c.position.set(-44 + i * 11 + (i % 2) * 3, 4 + ((i * 5) % 9), -30 - (i % 3) * 5); far.add(c);
  }
  const im = new THREE.MeshLambertMaterial({ color: 0x6a9a7a });
  for (const [x, y, s] of [[-24, -3, 3], [22, 1, 2.2], [8, -7, 1.6]]) { const g = new THREE.Mesh(new THREE.BoxGeometry(s * 2.2, s * 0.6, s * 1.6), im); g.position.set(x, y, -36); far.add(g); const b = new THREE.Mesh(new THREE.BoxGeometry(s, s * 0.9, s * 0.9), new THREE.MeshLambertMaterial({ color: 0x7a6a5a })); b.position.set(x, y - s * 0.7, -36); far.add(b); }
  return { far, planks };
}

// キャラ（自分の見た目・装備・王冠をそのまま）
function buildFighter(scene, look) {
  const obj = makeCharacter(`skins/skin_${String(look.skin).padStart(3, '0')}.png`);
  obj.userData.oneHand = true; obj.userData.balance = 'down';
  if (look.gear) dress(obj, look.gear);
  const P = obj.userData.parts;
  if (look.armor && Object.keys(look.armor).length) setArmor(obj, { ...((GEAR[look.gear] || {}).armor || {}), ...look.armor });
  if (look.tint) for (const t of [P.tool, P.bow]) if (t) t.traverse((o) => { if (o.isMesh && o.material && o.material.color) { const c = o.material.color, l = c.r * 0.3 + c.g * 0.55 + c.b * 0.15; if (l > 0.35) { o.material = o.material.clone(); o.material.color.set(look.tint).multiplyScalar(0.6 + l * 0.5); } } });
  const lean = new THREE.Group(); lean.add(obj);
  const root = new THREE.Group(); root.add(lean); scene.add(root);
  root.scale.setScalar(R.BODY.h / 2); // 村人は 2 の高さ → 体の当たりの背に合わせる
  const mats = []; obj.traverse((o) => { if (!o.isMesh) return; o.material = Array.isArray(o.material) ? o.material.map((x) => x.clone()) : o.material.clone(); for (const x of [].concat(o.material)) mats.push(x); });
  const sh = new THREE.Mesh(new THREE.CircleGeometry(0.5, 20), new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.3, depthWrite: false }));
  sh.rotation.x = -Math.PI / 2; scene.add(sh);
  const bub = new THREE.Mesh(new THREE.SphereGeometry(1, 20, 14), new THREE.MeshBasicMaterial({ color: 0x8fd0ff, transparent: true, opacity: 0.28, depthWrite: false }));
  bub.visible = false; scene.add(bub);
  return { obj, P, lean, root, mats, sh, bub, yaw: 0, op: 1, seed: Math.random() * 10 };
}

// 1 コマの形（rules の状態 → 体の動き）
function poseFighter(V, f, t, dt, foe) {
  const { obj, P, lean, root } = V;
  root.visible = !(f.dead > 0);
  V.sh.visible = root.visible;
  if (!root.visible) { V.bub.visible = false; return; }
  const spin = f.st === 'tumble' && !f.ground && Math.hypot(foe.x - f.x, foe.y - f.y, foe.z - f.z) > 1.8; // 大きく飛ばされている間だけ、体のまん中を軸にうしろへ回る（相手から離れてから）
  root.position.set(f.x, f.y + (spin ? 0.9 : 0), f.z);
  // 向き：rules の yaw（走る＝進む方向・止まる／技＝相手の方）へなめらかに
  let d = f.yaw - V.yaw; d = Math.atan2(Math.sin(d), Math.cos(d)); V.yaw += d * Math.min(1, dt * 16); root.rotation.y = V.yaw;
  lean.rotation.set(spin ? -(V.spin = (V.spin || 0) + dt * 10) : (V.spin = 0), 0, 0); lean.position.set(0, spin ? -1 : 0, 0);
  obj.userData.block = 0;
  const mv = f.mv && R.MOVES[f.mv];
  if (f.st === 'run') { animate(obj, 'walk', t * 1.8); holdPose(obj, 'walk'); }
  else if (f.st === 'crouch' || f.st === 'broken') { animate(obj, 'gather', t); if (f.st === 'broken') P.head.rotation.z = Math.sin(t * 9) * 0.3; }
  else if (f.st === 'guard') {
    animate(obj, 'idle', t); obj.userData.block = 1;
    if (!P.shield) { P.rarm.rotation.set(-1.5, 0, 0.55); P.larm.rotation.set(-1.5, 0, -0.55); if (P.tool) P.tool.rotation.x = Math.PI; }
  } else if (f.st === 'dodge') { animate(obj, 'gather', t); }
  else if (f.st === 'atk' && mv) {
    const p = f.t < mv.t0 ? 0.5 * (f.t / mv.t0) : f.t < mv.t1 ? 0.5 + 0.25 * ((f.t - mv.t0) / Math.max(0.01, mv.t1 - mv.t0)) : 0.75 + 0.25 * Math.min(1, (f.t - mv.t1) / Math.max(0.01, mv.t2 - mv.t1));
    if (mv.proj) { animate(obj, 'idle', t); holdPose(obj, 'aim', Math.min(1, f.t / mv.t0)); if (P.larm && f.job !== 'bow') P.larm.rotation.set(-1.2 * Math.min(1, f.t / mv.t0), 0, -0.2); }
    else if (f.mv === 'us' || f.mv === 'uair' || f.mv === 'rise') { animate(obj, 'idle', t); const k = Math.sin(Math.min(1, p) * Math.PI); P.rarm.rotation.set(-0.6 - 2.5 * k, 0, 0.1); if (P.tool) P.tool.rotation.x = Math.PI / 2 + 1.2 * k; if (f.mv === 'rise') lean.rotation.y = p * Math.PI * 2; }
    else if (f.mv === 'ds' || f.mv === 'dair') { animate(obj, f.mv === 'ds' ? 'gather' : 'idle', t); const k = Math.sin(Math.min(1, p) * Math.PI); P.rarm.rotation.set(-0.4 - 1.2 * k, 0, 0.2); if (P.tool) P.tool.rotation.x = Math.PI / 2 + 0.9 * k; if (f.mv === 'dair') { P.rleg.rotation.x = 0.5; P.lleg.rotation.x = 0.5; } }
    else if (f.mv === 'sk_knight') { animate(obj, 'walk', t * 2); obj.userData.block = 1; }
    else { animate(obj, 'strike', t, Math.min(0.999, p)); if (f.mv === 'jab' || f.mv === 'jab3') lean.position.z = 0; }
    if (!f.ground && f.mv !== 'rise') { P.rleg.rotation.x = -0.7; P.lleg.rotation.x = 0.3; }
  } else if (f.st === 'hit' || f.st === 'tumble') {
    // 打たれた：両腕を横へひらいて頭をうしろへ。武器は腕にそって下向き（剣を上へ立てない：細い刃が線に見えるため）
    animate(obj, 'idle', t); P.rarm.rotation.set(-0.5, 0, 0.9); P.larm.rotation.set(-0.5, 0, -0.9); P.head.rotation.x = -0.3;
    if (P.tool) P.tool.rotation.x = Math.PI / 2 + 0.6;
    if (!spin) lean.rotation.x = -0.28; // のけぞる（うしろへ）
  } else if (!f.ground) {
    animate(obj, 'idle', t); holdPose(obj, 'idle');
    const up = f.vy > 0; P.rleg.rotation.x = up ? -0.9 : -0.35; P.lleg.rotation.x = up ? 0.35 : 0.15; P.larm.rotation.x = up ? -0.9 : -0.4; if (!P.tool) P.rarm.rotation.x = up ? -0.9 : -0.4;
  } else { animate(obj, 'idle', t); holdPose(obj, 'idle'); }
  // 見えにくさ：よけている間・出てきた直後は半分すける
  const op = f.st === 'dodge' ? 0.45 : f.inv > 0 ? (Math.sin(t * 30) > 0 ? 0.55 : 1) : 1;
  if (op !== V.op) { V.op = op; for (const m of V.mats) { m.transparent = op < 1; m.opacity = op; } }
  // 盾の泡（ガード）
  V.bub.visible = f.st === 'guard';
  if (V.bub.visible) { const s = 0.55 + 0.55 * (f.shield / R.SHIELD.max); V.bub.scale.setScalar(s); V.bub.position.set(f.x, f.y + 0.95, f.z); }
  // かげ：真下の足場に
  const g = R.groundUnder(f.x, f.z, f.y + 0.01);
  V.sh.visible = !!g; if (g) { const k = Math.max(0.3, 1 - (f.y - g.y1) / 6); V.sh.position.set(f.x, g.y1 + 0.02, f.z); V.sh.scale.setScalar(k); V.sh.material.opacity = 0.3 * k; }
}

// 光の粒（当たった・場外・回復）。四角い粒が飛び散って消える
function makeFx(scene) {
  const list = [];
  const geo = new THREE.BoxGeometry(1, 1, 1);
  const burst = (x, y, z, n, color, sp = 6, size = 0.16, life = 0.35, up = 0) => {
    for (let i = 0; i < n; i++) {
      const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
      const a = Math.random() * Math.PI * 2, b = (Math.random() - 0.5) * Math.PI, v = sp * (0.4 + Math.random() * 0.8);
      m.position.set(x, y, z); m.scale.setScalar(size * (0.6 + Math.random() * 0.8)); scene.add(m);
      list.push({ m, vx: Math.cos(a) * Math.cos(b) * v, vy: Math.sin(b) * v + up, vz: Math.sin(a) * Math.cos(b) * v, life, t: 0 });
    }
  };
  const streak = (x, y, z, color) => { // 場外の光の線（島のまん中から、飛んでいった所へ）
    const to = new V3(x, y, z), from = new V3(0, 1, 0), dir = to.clone().sub(from).normalize();
    const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
    m.scale.set(9, 0.32, 0.32); m.quaternion.setFromUnitVectors(new V3(1, 0, 0), dir); m.position.copy(to).addScaledVector(dir, -4.5); scene.add(m);
    list.push({ m, vx: 0, vy: 0, vz: 0, life: 0.9, t: 0, grow: true });
  };
  const tick = (dt) => {
    for (let i = list.length - 1; i >= 0; i--) {
      const p = list[i]; p.t += dt; const k = p.t / p.life;
      if (k >= 1) { scene.remove(p.m); p.m.material.dispose(); list.splice(i, 1); continue; }
      p.m.position.x += p.vx * dt; p.m.position.y += p.vy * dt; p.m.position.z += p.vz * dt; p.vy -= 9 * dt * (p.grow ? 0 : 1);
      p.m.material.opacity = 1 - k; if (p.grow) { const w = 0.32 * (1 - k) + 0.05; p.m.scale.y = w; p.m.scale.z = w; } else p.m.rotation.z += dt * 6;
    }
  };
  return { burst, streak, tick };
}
// 飛び道具の見た目（矢・火の玉・呪いの玉）
function projMesh(kind) {
  const g = new THREE.Group();
  if (kind === 'arrow') {
    const wood = new THREE.MeshLambertMaterial({ color: 0x9a7040 }), tip = new THREE.MeshLambertMaterial({ color: 0xd8dce0 }), fl = new THREE.MeshLambertMaterial({ color: 0xf4f0e8 });
    const s = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.06, 0.06), wood); g.add(s);
    const h = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.12, 0.12), tip); h.position.x = 0.5; g.add(h);
    const f = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.16, 0.03), fl); f.position.x = -0.42; g.add(f);
  } else {
    const c = kind === 'fire' ? [0xff8a2a, 0xffd04a] : [0x9a4ad8, 0xe0a0ff];
    for (let i = 0; i < 6; i++) { const m = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial({ color: c[i % 2], transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false })); m.scale.setScalar(0.22 + (i % 3) * 0.08); m.position.set((Math.random() - 0.5) * 0.3, (Math.random() - 0.5) * 0.3, 0); g.add(m); }
  }
  return g;
}

// me：{ name, job, lv, kit, look }（js/pvp/app.js が島の持ち物から作る）。opts.makeOpponent：相手の入力を作る所（今は NPC）
export function openPvp(root, { me, makeOpponent = (npc) => npcInput(npc.rank, npc.id + ':' + Date.now()) } = {}) {
  addStyle(); unlockSfx();
  const qs = new URLSearchParams(location.search);
  let pick = Math.max(0, Math.min(R.NPCS.length - 1, +(qs.get('npc') || 1) | 0));
  const mine = () => R.makeFighter({ side: 'a', name: me.name, job: me.job, lv: me.lv, kit: me.kit, look: me.look });
  let game = null;
  const api = window.PVP = { me, R, S: null, screen: 'select', force: null }; // 確かめ用（force に入力を入れると自分の入力の代わりになる）

  function stop() { if (game) { game.dispose(); game = null; } }
  function select() {
    stop(); api.screen = 'select';
    const f = mine(), sk = R.MOVES[R.skillOf(f.job)].name;
    root.innerHTML = `<section class="pv-app pv-sel">
      <header class="pv-top"><a class="pv-back" href="play.html">${BACK}<span>遊ぶへ</span></a><h1>対戦</h1><span class="pv-tag">管理者だけ</span><span class="pv-sp"></span></header>
      <div class="pv-body">
        <div class="pv-me"><img id="pvme" alt=""><div class="pv-mx"><b>${esc(f.name)}</b><small>${JOB[f.job].name} Lv${f.lv}・スキル ${esc(sk)}</small><small>技の強さ ${Math.round(f.pow * 100)}・重さ ${Math.round(f.weight * 100)}・速さ ${Math.round(f.spdMul * 100)}</small></div></div>
        <p class="pv-h">あいてをえらぶ</p>
        <div class="pv-npcs">${R.NPCS.map((n, i) => { const o = R.npcFighter(n, f.lv); return `<button type="button" class="pv-npc${i === pick ? ' on' : ''}" data-i="${i}"><img data-n="${i}" alt=""><b>${esc(n.name)}</b>${rankHtml(n.rank)}<small>${JOB[n.job].name} Lv${o.lv}</small></button>`; }).join('')}</div>
        <div class="pv-rules">
          <p>${svg('heart', 16, '#ff7a8a')}<b>ストック 3</b>時間 3 分・場外に出たら 1 つへる</p>
          <p>${svg('swords', 16, '#ffb070')}<b>% がたまる</b>たまるほど遠くへ飛ぶ</p>
          <p>${svg('zap', 16, '#ffd84a')}<b>操作</b>${touchy() ? '左のスティックで動く・右のボタンで技' : 'W A S D 移動・スペース ジャンプ・J K L 技'}</p>
        </div>
      </div>
      <div class="pv-foot"><button type="button" class="pv-go" id="pvgo">${svg('swords', 24)}<span>たたかう</span></button></div>
    </section>`;
    spriteOf(f.look, 'right').then((u) => { const im = root.querySelector('#pvme'); if (im) im.src = u; }).catch(() => {});
    R.NPCS.forEach((n, i) => spriteOf({ kind: 'villager', skin: n.skin, gear: n.job }, 'left').then((u) => { const im = root.querySelector(`img[data-n="${i}"]`); if (im) im.src = u; }).catch(() => {}));
    root.querySelectorAll('.pv-npc').forEach((b) => b.addEventListener('click', () => { pick = +b.dataset.i; root.querySelectorAll('.pv-npc').forEach((x) => x.classList.toggle('on', x === b)); }));
    root.querySelector('#pvgo').addEventListener('click', () => battle());
  }

  function battle() {
    stop();
    const npc = R.NPCS[pick], a = mine(), b = R.npcFighter(npc, a.lv);
    const S = R.newMatch(a, b); api.S = S; api.screen = 'battle';
    const pad = touchy();
    const card = (s) => { const f = S[s]; return `<div class="pv-card ${s}"><p class="pv-cn"><b>${esc(f.name)}</b><span>${JOB[f.job].name}</span></p><p class="pv-cp"><span class="pv-pct" id="pvp${s}">0<small>%</small></span><span class="pv-st" id="pvs${s}">${Array.from({ length: R.STOCKS }, () => `<i class="on">${HEART}</i>`).join('')}</span></p></div>`; };
    root.innerHTML = `<section class="pv-app pv-bt">
      <header class="pv-top"><button type="button" class="pv-back" id="pvquit">${BACK}<span>やめる</span></button><h1>対戦</h1><span class="pv-sp"></span><button type="button" class="pv-lock" id="pvlock" aria-pressed="false"><i></i><span>相手を見る</span></button><span class="pv-clock" id="pvclock">${clock(S.time)}</span></header>
      <div class="pv-stage" id="pvst"><div class="pv-hud">${card('a')}${card('b')}</div>${pad ? `<div class="pv-pad"><div class="pv-stick" id="pvstick"><div class="pv-base" id="pvbase"><span class="pv-knob" id="pvknob"></span></div></div><div class="pv-btns">${PADB.map(([k, ic, t]) => `<button type="button" class="pv-b" data-k="${k}" aria-label="${t}">${svg(ic, k === 'atk' ? 30 : 22)}<span>${t}</span></button>`).join('')}</div></div>` : ''}</div>
      ${pad ? '' : `<p class="pv-keys">${KEYS.map(([k, n]) => `<span>${k.split(' ').map((x) => `<kbd>${x}</kbd>`).join('')}${n}</span>`).join('')}</p>`}
    </section>`;
    const host = root.querySelector('#pvst');
    // 入力：自分（キーボード＋スマホのボタン）・相手（NPC。人どうしの時はここが通信の入力になる）
    const keys = keyInput(window);
    const mineIn = pad ? mixInput(keys, padInput(root.querySelector('#pvstick'), root.querySelector('#pvknob'), [...root.querySelectorAll('.pv-b')], root.querySelector('#pvbase'))) : keys;
    const opp = makeOpponent(npc, a.lv);
    // いつも相手を見る（入・切）。Q かボタンで切り替え。選んだ状態は覚えておく
    let lockOn = localStorage.getItem(LOCK_KEY) === '1';
    const lockBtn = root.querySelector('#pvlock');
    const showLock = () => { lockBtn.classList.toggle('on', lockOn); lockBtn.setAttribute('aria-pressed', String(lockOn)); };
    const flipLock = () => { lockOn = !lockOn; try { localStorage.setItem(LOCK_KEY, lockOn ? '1' : '0'); } catch {} showLock(); sfx('tap', 0.4); };
    const qKey = (e) => { if (e.code === 'KeyQ' && !e.repeat) { e.preventDefault(); flipLock(); } };
    lockBtn.addEventListener('click', flipLock); window.addEventListener('keydown', qKey); showLock();
    api.flipLock = flipLock; api.lockOn = () => lockOn; api.cam = () => camAt;
    // 3D
    const ren = new THREE.WebGLRenderer({ antialias: true });
    ren.setPixelRatio(Math.min(2, devicePixelRatio || 1)); ren.outputColorSpace = THREE.SRGBColorSpace;
    host.prepend(ren.domElement);
    const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(30, 1, 0.5, 200);
    const world = buildWorld(scene), fx = makeFx(scene);
    const V = { a: buildFighter(scene, a.look), b: buildFighter(scene, b.look) };
    for (const s of ['a', 'b']) V[s].yaw = S[s].yaw;
    const projV = new Map();
    // カメラ：ふたりを両方収めて斜め上から。ふたりを結ぶ線が横に見える向きへ、ゆっくり回りこむ。寄る・引くもゆっくり。揺らさない
    const PITCH = 0.62, camAt = { x: 0, y: 1, z: 0, d: 20, yaw: 0, init: false };
    const fit = () => { const w = host.clientWidth, h = host.clientHeight; if (!w || !h) return; ren.setSize(w, h, false); cam.aspect = w / h; cam.updateProjectionMatrix(); };
    const ro = new ResizeObserver(fit); ro.observe(host); fit();
    const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
    const probe = new THREE.PerspectiveCamera(30, 1, 0.5, 200), tv = new V3();
    function camera(dt) {
      const live = ['a', 'b'].map((s) => S[s]).filter((f) => !(f.dead > 0)).map((f) => ({ x: Math.max(-14, Math.min(14, f.x)), y: Math.max(-4, Math.min(11, f.y)), z: Math.max(-11, Math.min(11, f.z)) }));
      const ps = live.length ? live : [{ x: 0, y: 0, z: 0 }];
      const cx = ps.reduce((a, p) => a + p.x, 0) / ps.length, cz = ps.reduce((a, p) => a + p.z, 0) / ps.length, cy = ps.reduce((a, p) => a + p.y, 0) / ps.length;
      let yaw = camAt.yaw;
      const me = S.a, foe = S.b;
      if (lockOn && !(me.dead > 0) && !(foe.dead > 0) && Math.hypot(foe.x - me.x, foe.z - me.z) > 0.8) {
        // ロック入：自分のななめうしろから相手の方を見る（相手がいつも画面の奥に入る）
        yaw = wrap(Math.atan2(me.x - foe.x, me.z - foe.z) + 0.45);
      } else if (ps.length === 2) {
        const dx = ps[1].x - ps[0].x, dz = ps[1].z - ps[0].z;
        if (Math.hypot(dx, dz) > 1.5) { // 線に直角な 2 つの向きのうち、今に近い方。正面（島の手前）から離れすぎない
          const p1 = Math.atan2(-dz, dx) , p2 = wrap(p1 + Math.PI), cand = Math.abs(wrap(p1 - camAt.yaw)) < Math.abs(wrap(p2 - camAt.yaw)) ? p1 : p2;
          yaw = Math.max(-1.0, Math.min(1.0, wrap(cand)));
        }
      }
      const lockCam = lockOn && ps.length === 2;
      const sep = ps.length === 2 ? Math.hypot(ps[1].x - ps[0].x, ps[1].z - ps[0].z, (ps[1].y - ps[0].y) * 1.4) : 0;
      const narrow = cam.aspect < 1, tan = Math.tan((cam.fov * Math.PI) / 360);
      const need = Math.max(narrow ? 3.2 : 4.6, sep / 2 + (narrow ? 1.8 : 2.6));
      let d = need / (tan * Math.min(1, cam.aspect)) * (lockCam ? 0.85 : 1); d = Math.max(12, Math.min(d, 48));
      // 先に、見る所（まん中）と向きをゆっくり動かす
      const k = camAt.init ? 1 - Math.exp(-dt * 4) : 1, ky = camAt.init ? 1 - Math.exp(-dt * 0.8) : 1, first = !camAt.init; camAt.init = true;
      camAt.x += (cx - camAt.x) * k; camAt.y += (cy + 0.9 - (pad ? 1.4 : 0) - camAt.y) * k; // スマホは操作の分だけ、キャラを少し上に映す camAt.z += (cz - camAt.z) * k;
      camAt.yaw = wrap(camAt.yaw + wrap(yaw - camAt.yaw) * ky);
      // 今のまん中・向きで、ふたりとも画面のふちから内側に入るまで引く（細い画面・ななめに並んだ時・走っている時も切れない）
      if (live.length) {
        probe.fov = cam.fov; probe.aspect = cam.aspect; probe.updateProjectionMatrix();
        for (let i = 0; i < 10 && d < 48; i++) {
          const hh = Math.cos(PITCH) * d;
          probe.position.set(camAt.x + Math.sin(camAt.yaw) * hh, camAt.y + Math.sin(PITCH) * d, camAt.z + Math.cos(camAt.yaw) * hh); probe.lookAt(camAt.x, camAt.y, camAt.z); probe.updateMatrixWorld();
          const out = live.some((p) => [0.2, 1.9].some((up) => { tv.set(p.x, p.y + up, p.z).project(probe); return Math.abs(tv.x) > 0.62 || tv.y > 0.6 || tv.y < (pad ? -0.3 : -0.8); })); // 体の幅と走る分の余白を見て 0.62
          if (!out) break; d = Math.min(48, d * 1.1);
        }
      }
      camAt.d += (d - camAt.d) * (first ? 1 : 1 - Math.exp(-dt * (d > camAt.d ? 5 : 1.5))); // 引く時は早め・寄る時はゆっくり
      const h = Math.cos(PITCH) * camAt.d;
      cam.position.set(camAt.x + Math.sin(camAt.yaw) * h, camAt.y + Math.sin(PITCH) * camAt.d, camAt.z + Math.cos(camAt.yaw) * h); cam.lookAt(camAt.x, camAt.y, camAt.z);
    }
    // 人の操作（画面の右・奥）→ 世界の向き（カメラの向きから）
    const toWorld = (inp) => { const r = { ...inp }, c = Math.cos(camAt.yaw), sn = Math.sin(camAt.yaw), mx = +inp.mx || 0, my = +inp.my || 0; r.mx = mx * c - my * sn; r.mz = -mx * sn - my * c; delete r.my; return r; };
    // 上の板がカメラとキャラのあいだに来たら、板をすけさせる（キャラが隠れない）
    const ray = new THREE.Raycaster();
    function seeThrough(dt) {
      for (const pl of world.planks) {
        let hide = false;
        for (const s of ['a', 'b']) { const f = S[s]; if (f.dead > 0) continue; tv.set(f.x, f.y + 1, f.z); const dist = tv.distanceTo(cam.position); ray.set(cam.position, tv.sub(cam.position).normalize()); ray.far = dist; if (ray.intersectObject(pl, false).length) hide = true; }
        const want = hide ? 0.35 : 1, ms = new Set(pl.material); for (const m of ms) { m.opacity += (want - m.opacity) * Math.min(1, dt * 8); m.depthWrite = m.opacity > 0.95; }
      }
    }
    const big = (text, cls = '') => { const el = document.createElement('div'); el.className = 'pv-big ' + cls; el.textContent = text; host.append(el); setTimeout(() => el.remove(), 1150); };
    const skB = root.querySelector('.pv-b[data-k="skill"]');
    const hud = () => {
      for (const s of ['a', 'b']) {
        const f = S[s], p = Math.floor(f.pct), el = root.querySelector('#pvp' + s);
        el.firstChild.nodeValue = String(p); el.style.color = p < 40 ? '#ffffff' : p < 80 ? '#ffe27a' : p < 120 ? '#ffaa5a' : '#ff6a5a';
        root.querySelectorAll(`#pvs${s} i`).forEach((x, i) => x.classList.toggle('on', i < f.stocks));
      }
      if (skB) { const f = S.a, full = (R.MOVES[R.skillOf(f.job)] || {}).cd || 1, k = Math.max(0, f.cd || 0) / full; skB.classList.toggle('cd', k > 0.01); skB.style.setProperty('--cd', (1 - k).toFixed(3)); } // スキルの残り時間（外の輪がたまる）
      const c = root.querySelector('#pvclock'); c.textContent = clock(S.time); c.classList.toggle('low', S.time <= 30);
    };
    function events() {
      for (const e of S.ev) {
        if (e.t === 'hit') { fx.burst(e.x, e.y, e.z, e.big ? 16 : 8, e.big ? 0xffe27a : 0xffffff, e.big ? 9 : 6, e.big ? 0.22 : 0.15); sfx(e.big ? 'crit' : 'hit', e.big ? 0.8 : 0.5); }
        else if (e.t === 'block') { fx.burst(e.x, e.y, e.z, 6, 0x8fd0ff, 4, 0.14); sfx('guard', 0.5); }
        else if (e.t === 'break') { big('ガードがこわれた！'); sfx('guard'); }
        else if (e.t === 'shoot') sfx(e.kind === 'arrow' ? 'bow' : e.kind === 'fire' ? 'fire' : 'cast', 0.6);
        else if (e.t === 'jump2') { const f = S[e.who]; fx.burst(f.x, f.y, f.z, 6, 0xffffff, 2.5, 0.14, 0.3); }
        else if (e.t === 'move' && e.mv === 'sk_cleric') { const f = S[e.who]; fx.burst(f.x, f.y + 1, f.z, 8, 0xa0ffb0, 2, 0.12, 0.6, 3); sfx('heal', 0.4); }
        else if (e.t === 'ko') { fx.streak(e.x, e.y, e.z, e.who === 'a' ? 0x8fc0ff : 0xffa08a); fx.burst(Math.max(-15, Math.min(15, e.x)), Math.max(-6, Math.min(12, e.y)), Math.max(-12, Math.min(12, e.z)), 22, 0xffe27a, 10, 0.25, 0.6); big('場外！', 'ko'); sfx('death', 0.8); }
        else if (e.t === 'end') finish();
      }
      S.ev.length = 0;
    }
    function projs() {
      const live = new Set();
      for (const p of S.proj) {
        live.add(p); let m = projV.get(p);
        if (!m) { m = projMesh(p.kind); scene.add(m); projV.set(p, m); }
        m.position.set(p.x, p.y, p.z); m.rotation.y = Math.atan2(-p.vz, p.vx); if (p.kind !== 'arrow') m.rotation.x += 0.3;
      }
      for (const [p, m] of projV) if (!live.has(p)) { scene.remove(m); projV.delete(p); fx.burst(p.x, p.y, p.z, 5, p.kind === 'fire' ? 0xffa040 : p.kind === 'hex' ? 0xc080ff : 0xffffff, 3, 0.12); }
    }
    let raf = 0, last = performance.now(), acc = 0, t = 0, done = false, started = false;
    const loop = (now) => {
      raf = requestAnimationFrame(loop);
      const dt = Math.min(0.1, (now - last) / 1000); last = now; acc += dt; t += dt;
      if (api.freeze) acc = 0; // 確かめ用：撮る間だけ止める
      while (acc >= R.DT) {
        acc -= R.DT;
        const ia = { ...toWorld(api.force || mineIn.read(S, 'a')), lock: lockOn }, ib = api.still ? {} : opp.read(S, 'b'); // force・still は確かめ用
        R.step(S, { a: ia, b: ib });
        if (!started && S.start <= 0) { started = true; big('はじめ！'); }
        events();
      }
      for (const s of ['a', 'b']) poseFighter(V[s], S[s], t, dt, S[s === 'a' ? 'b' : 'a']);
      projs(); fx.tick(dt); camera(dt); hud(); seeThrough(dt);
      world.far.position.x = Math.sin(t * 0.05) * 4;
      ren.render(scene, cam);
    };
    raf = requestAnimationFrame(loop);
    function finish() {
      if (done) return; done = true;
      setTimeout(() => {
        if (game !== G) return;
        const w = S.winner, win = w === 'a', draw = w === 'draw';
        api.screen = 'result';
        sfx(win ? 'win' : 'death', 0.8);
        const res = document.createElement('div'); res.className = 'pv-res';
        res.innerHTML = `<div class="pv-rbox"><p class="pv-rt ${draw ? 'draw' : win ? 'win' : 'lose'}">${draw ? '引き分け' : win ? '勝ち！' : '負け…'}</p><p class="pv-rs">${esc(S.b.name)}と ${clock(S.t)}・場外にした ${S.a.kos}・落ちた ${S.a.falls}</p><div class="pv-rbtn"><button type="button" class="again">もう一度</button><button type="button" class="sel">あいてをえらぶ</button></div></div>`;
        root.querySelector('.pv-bt').append(res); const pd = root.querySelector('.pv-pad'); if (pd) pd.remove(); // 結果の間は操作を消す（ボタンと重ねない）
        res.querySelector('.again').addEventListener('click', () => battle());
        res.querySelector('.sel').addEventListener('click', () => select());
      }, 1300);
    }
    root.querySelector('#pvquit').addEventListener('click', () => select());
    const G = {
      dispose() { cancelAnimationFrame(raf); window.removeEventListener('keydown', qKey); ro.disconnect(); mineIn.dispose(); opp.dispose(); scene.traverse((o) => { if (o.geometry) o.geometry.dispose(); }); ren.dispose(); },
    };
    game = G;
  }
  if (qs.get('go') === '1') battle(); else select();
}

// テキサスポーカー（poker.html・ためし。管理者だけ）の画面と流れ。
//   上：もどる・名前・音・自分のチップ。まん中：テーブル（js/poker/table3d.js）と、相手の村人の名前の札（名前・チップ・いまの行動）。
//   下：自分の 2 枚と役の名前・ポット、ボタン（フォールド・チェック/コール・ベット/レイズ。レイズは −・＋・ポット・全部 で額を決める）。
//   決まりは js/poker/rules.js、村人の打ち方は js/poker/ai.js。ディーラーも島の村人で、カードとチップを 1 つずつ動かして見せる。
//   チップは遊び用で、この端末（localStorage 'poker.chips'）だけ。なくなったら「チップを配り直す」で 1000 に。島コインは使わない。
import * as R from './rules.js';
import * as AI from './ai.js';
import * as CUP from './cup.js';
import { createTable, drawCardFace, SLOT_ANG, SLOT_ANG_P } from './table3d.js';
import { load } from '../common.js';
import { sfx, sfxUnlock, sfxPreload, soundOn, setSound } from '../play/arcsfx.js';

const START = 1000, SB = 5, BB = 10;
const CHIPS_KEY = 'poker.chips', OPP_KEY = 'poker.opp';
const lsGet = (k) => { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } };
const lsSet = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* 残せなくても遊べる */ } };
const fmt = (n) => Math.max(0, Math.floor(n)).toLocaleString('ja-JP');
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const CSS = `
html,body{margin:0;height:100%;background:#2a2320;overscroll-behavior:none}
.pk-app{position:fixed;inset:0;display:flex;flex-direction:column;height:100dvh;font-family:system-ui,-apple-system,"Hiragino Sans","Yu Gothic UI",sans-serif;color:#3a2a18;-webkit-user-select:none;user-select:none}
.pk-top,.pk-bot{flex:none;box-sizing:border-box;min-width:0;background:linear-gradient(#fff6e6,#ffe7c4)}
.pk-top{display:flex;align-items:center;gap:8px;padding:env(safe-area-inset-top) 10px 0;height:calc(52px + env(safe-area-inset-top));border-bottom:2px solid #c88a4a}
.pk-back{flex:none;display:flex;align-items:center;gap:4px;height:36px;padding:0 12px 0 8px;border:2px solid #e3b077;border-radius:12px;background:#fff;color:#7a4a1e;font-weight:800;font-size:14px;text-decoration:none;white-space:nowrap;box-sizing:border-box}
.pk-title{flex:1;min-width:0;font-size:min(17px,4.4vw);font-weight:900;white-space:nowrap;overflow:hidden;color:#1f6a40}
.pk-snd{flex:none;width:36px;height:36px;display:grid;place-items:center;border:2px solid #e3b077;border-radius:12px;background:#fff;color:#7a4a1e;padding:0;cursor:pointer;box-sizing:border-box}
.pk-snd.off{color:#b9a58c}
.pk-cnt{flex:none;display:flex;align-items:center;gap:6px;height:36px;padding:0 12px 0 6px;border-radius:18px;background:#1f3a2a;color:#ffe27a;font-weight:900;font-size:min(17px,4.4vw);white-space:nowrap;font-variant-numeric:tabular-nums;box-sizing:border-box}
.pk-cnt i{width:22px;height:22px;border-radius:50%;background:repeating-conic-gradient(#fff 0 14deg,#2a2a30 14deg 45deg);box-shadow:inset 0 0 0 5px #2a2a30}
.pk-stage{position:relative;flex:1;min-height:0;overflow:hidden;touch-action:none}
.pk-stage canvas{display:block}
.pk-labels{position:absolute;inset:0;pointer-events:none}
.pk-say{position:absolute;left:50%;top:8px;transform:translateX(-50%);max-width:calc(100% - 16px);box-sizing:border-box;padding:6px 16px;border-radius:18px;background:rgba(20,40,28,.86);color:#fff6e0;font-weight:900;font-size:min(16px,4.2vw);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;pointer-events:none;z-index:3}
.pk-say b{color:#ffd23a}
.pk-plate{position:absolute;left:0;top:0;display:flex;align-items:center;gap:5px;padding:4px 8px;border-radius:12px;background:rgba(255,250,238,.95);box-shadow:0 2px 0 rgba(0,0,0,.25);border:2px solid #d8b680;white-space:nowrap;box-sizing:border-box;will-change:transform}
.pk-plate .pt{display:flex;flex-direction:column;gap:1px;min-width:0}
.pk-plate .nm{font-weight:900;font-size:12px;color:#3a2a18;max-width:6.5em;overflow:hidden;text-overflow:ellipsis}
.pk-plate .ch{display:flex;align-items:center;gap:4px;font-weight:800;font-size:12px;color:#1f5a3a;font-variant-numeric:tabular-nums}
.pk-plate .st{padding:0 5px;border-radius:6px;background:#1f5a3a;color:#fff;font-size:11px;font-weight:900}
.pk-plate .st.fold{background:#9a8a74}.pk-plate .st.raise{background:#c2400e}.pk-plate .st.allin{background:#7a2ab0}.pk-plate .st.hand{background:#c8902a}
.pk-plate.turn{border-color:#ffb020;box-shadow:0 0 0 3px rgba(255,190,40,.55),0 2px 0 rgba(0,0,0,.25)}
.pk-plate.win{border-color:#e8a010;background:#fff3c0}
.pk-plate.gone{opacity:.55}
.pk-plate .mc{display:flex;gap:2px}
.pk-plate .mc canvas{width:22px;height:31px;border-radius:3px;box-shadow:0 1px 2px rgba(0,0,0,.3)}
.pk-bot{display:flex;flex-direction:column;gap:8px;padding:8px 10px calc(8px + env(safe-area-inset-bottom));border-top:2px solid #c88a4a}
.pk-r1,.pk-r2{display:flex;align-items:center;gap:8px;min-width:0;width:100%;max-width:820px;margin:0 auto}
.pk-r1{height:58px}
.pk-my{flex:none;display:flex;gap:4px}
.pk-my canvas{width:40px;height:56px;border-radius:5px;box-shadow:0 2px 4px rgba(0,0,0,.3);background:#2a6a5a}
.pk-info{flex:1;min-width:0;display:flex;flex-direction:column;gap:2px;white-space:nowrap;overflow:hidden}
.pk-info b{font-size:min(16px,4.2vw);font-weight:900;color:#1f5a3a;overflow:hidden;text-overflow:ellipsis}
.pk-info span{font-size:12px;font-weight:800;color:#8a6a4a;overflow:hidden;text-overflow:ellipsis}
.pk-pot{flex:none;display:flex;align-items:center;gap:6px;height:34px;padding:0 12px;border-radius:17px;background:#1f3a2a;color:#ffe27a;font-weight:900;font-size:15px;white-space:nowrap;font-variant-numeric:tabular-nums}
.pk-pot small{font-size:11px;color:#cfe8d8}
.pk-adj{flex:1;min-width:0;display:none;align-items:center;gap:4px;justify-content:flex-end}
.pk-bot.raising .pk-adj{display:flex}.pk-bot.raising .pk-info,.pk-bot.raising .pk-pot,.pk-bot.idle .pk-pot{display:none}
.pk-adj button{flex:none;height:36px;border:2px solid #e3b077;border-radius:10px;background:#fff;color:#7a4a1e;font:900 13px system-ui,sans-serif;padding:0 8px;cursor:pointer;white-space:nowrap;box-sizing:border-box}
.pk-adj .pm{width:34px;padding:0;font-size:18px}
.pk-amt{flex:none;min-width:66px;height:36px;display:grid;place-items:center;border-radius:10px;background:#1f3a2a;color:#ffe27a;font-weight:900;font-size:16px;font-variant-numeric:tabular-nums;box-sizing:border-box;padding:0 6px}
.pk-seg{display:flex;gap:6px}
.pk-seg button{height:36px;min-width:58px;border:2px solid #e3b077;border-radius:10px;background:#fff;color:#7a4a1e;font:900 14px system-ui,sans-serif;cursor:pointer;white-space:nowrap}
.pk-seg button.on{background:#1f5a3a;border-color:#1f5a3a;color:#fff}
.pk-r2{height:50px}
.pk-r2 button{flex:1;min-width:0;height:50px;border-radius:14px;border:3px solid #b8540e;background:#fff;color:#7a2a08;font:900 min(15px,3.7vw) system-ui,sans-serif;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;cursor:pointer;box-sizing:border-box;padding:0 4px;box-shadow:0 3px 0 #a8480c}
.pk-r2 button.go{background:radial-gradient(circle at 40% 30%,#fff3a0,#ffc838 50%,#f08a1a);border-color:#b8540e}
.pk-r2 button.green{flex:1.35;background:linear-gradient(#3aa86a,#1f7a4a);border-color:#155a36;color:#fff;box-shadow:0 3px 0 #0f4a2a}
.pk-r2 button.allin{flex:1.15;margin-left:8px;background:linear-gradient(#9a4ad8,#6a1ea8);border-color:#4a0e80;color:#fff;box-shadow:0 3px 0 #3a0a66}
.pk-r2 button.cupb{background:linear-gradient(#2a6a9a,#1a4a7a);border-color:#0f3a60;color:#fff;box-shadow:0 3px 0 #0a2a48}
.pk-hud{flex:none;display:flex;flex-wrap:wrap;justify-content:center;align-items:center;gap:3px 14px;padding:4px 8px;background:#1f3a2a;color:#eaf6ee;font-weight:800;font-size:min(13px,3.4vw);line-height:20px;white-space:nowrap;font-variant-numeric:tabular-nums;border-bottom:2px solid #0f2a1a}
.pk-hud .g{display:flex;gap:10px;align-items:center;min-width:0}
.pk-hud .lv{padding:0 7px;border-radius:8px;background:#ffd23a;color:#3a2a08;font-weight:900}
.pk-hud b{color:#ffe27a}
.pk-hud .nx{color:#bfe0cc}
.pk-hud:not(.cup) .lf,.pk-hud:not(.cup) .nx,.pk-hud:not(.cup) .lv{display:none}
@media (max-width:700px){.pk-hud.cup .g{flex-basis:100%;justify-content:center}}
.pk-ov{position:absolute;inset:0;z-index:5;display:flex;align-items:center;justify-content:center;padding:10px;box-sizing:border-box;background:rgba(20,32,24,.55)}
.pk-card{width:min(560px,100%);max-height:100%;overflow:auto;box-sizing:border-box;padding:12px 14px;border-radius:16px;background:#fff8ea;border:3px solid #c88a4a;display:flex;flex-direction:column;gap:7px}
.pk-card h2{margin:0;font-size:18px;font-weight:900;color:#1f6a40;white-space:nowrap;text-align:center}
.pk-card h3{margin:2px 0 0;font-size:13px;font-weight:900;color:#8a5a2a;white-space:nowrap}
.pk-kv{display:flex;justify-content:space-between;gap:8px;font-weight:800;font-size:14px;white-space:nowrap}
.pk-kv b{color:#1f5a3a;font-variant-numeric:tabular-nums}
.pk-grid{display:grid;grid-template-columns:repeat(3,1fr);gap:4px}
.pk-grid span{display:flex;justify-content:space-between;gap:6px;padding:3px 8px;border-radius:8px;background:#fff;border:1px solid #e3c89a;font-weight:800;font-size:13px;white-space:nowrap;font-variant-numeric:tabular-nums}
.pk-grid span i{font-style:normal;color:#8a6a4a}
.pk-grid span.me{background:#ffe9a8;border-color:#e8a010}
@media (min-width:700px){.pk-grid.bl{grid-template-columns:repeat(4,1fr)}}
.pk-note{font-size:12px;color:#8a6a4a;font-weight:700;white-space:nowrap;overflow:hidden;text-align:center}
.pk-big{text-align:center;font-size:40px;line-height:46px;font-weight:900;color:#c2400e;white-space:nowrap}
.pk-coin{width:16px;height:16px;image-rendering:pixelated;vertical-align:-3px;margin-right:3px}
.pk-r2 .pk-coin{width:18px;height:18px;vertical-align:-4px;margin:0 2px 0 4px}
.pk-big small{font-size:16px;color:#8a6a4a;margin-left:6px}
.pk-r2 button:disabled{filter:grayscale(.8);opacity:.5;cursor:default;box-shadow:none}
.pk-wait{position:fixed;inset:0;display:grid;place-items:center;background:#fff6e6;font:800 16px system-ui,sans-serif;color:#7a4a1e}
.pk-wait div{display:flex;flex-direction:column;align-items:center;gap:14px;white-space:nowrap}
@media (max-width:380px){.pk-my canvas{width:36px;height:50px}.pk-adj button{padding:0 6px}.pk-amt{min-width:58px}}
`;
const SPK = (on) => `<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M11 4.7a.7.7 0 0 0-1.2-.5L6.4 7.6A1.4 1.4 0 0 1 5.4 8H3a1 1 0 0 0-1 1v6a1 1 0 0 0 1 1h2.4a1.4 1.4 0 0 1 1 .4l3.4 3.4a.7.7 0 0 0 1.2-.5z"/>${on ? '<path d="M16 9a5 5 0 0 1 0 6"/><path d="M19.4 18.4a9 9 0 0 0 0-12.8"/>' : '<line x1="22" x2="16" y1="9" y2="15"/><line x1="16" x2="22" y1="9" y2="15"/>'}</svg>`;
const COIN = '<img class="pk-coin" src="icons/coin.svg" alt="島コイン">'; // 島コインはガチャのドット絵（12/19 本人：島コインの絵はどの画面でもそろえる）
const BACK = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m12 19-7-7 7-7"/><path d="M19 12H5"/></svg>';
const SFX = { deal: ['arc-tick', 0.45], flip: ['arc-piko', 0.3], chip: ['arc-insert', 0.4], win: ['arc-payout', 0.5], check: ['arc-tick', 0.6], big: ['arc-jackpot', 0.5], lose: ['arc-miss', 0.45], turn: ['arc-small', 0.4] };

export function showLocked(root) {
  const st = document.createElement('style'); st.textContent = CSS; document.head.append(st);
  root.innerHTML = `<div class="pk-wait"><div><span>ポーカーは準備中です</span><a class="pk-back" href="play.html">${BACK}<span>遊ぶへ</span></a></div></div>`;
}

// 小さなカードの絵（DOM）。c が null なら裏
function cardCanvas(c, w = 80, h = 112) {
  const cv = document.createElement('canvas'); cv.width = w; cv.height = h; const g = cv.getContext('2d');
  if (c == null) { g.fillStyle = '#fffdf6'; g.fillRect(0, 0, w, h); g.fillStyle = '#1f7a7a'; g.fillRect(4, 4, w - 8, h - 8); g.fillStyle = '#ffd96a'; g.beginPath(); g.arc(w / 2, h / 2, w * 0.18, 0, 7); g.fill(); }
  else drawCardFace(g, w, h, c);
  return cv;
}

// 乱数（?shot の時は決まった順）
const seeded = (s) => () => { s = (s * 16807) % 2147483647; return s / 2147483647; };

export async function openPoker(root, opts = {}) {
  const st = document.createElement('style'); st.textContent = CSS; document.head.append(st);
  const shot = opts.shot || '';
  const rng = shot ? seeded(4242) : Math.random;
  const backend = opts.backend || (opts.local ? localBackend(shot) : null); // 大会の受け口（手元は見本）
  root.innerHTML = `<div class="pk-app">
  <div class="pk-top"><a class="pk-back" href="play.html">${BACK}<span>もどる</span></a><b class="pk-title">テキサスポーカー</b><button type="button" class="pk-snd" aria-label="音"></button><span class="pk-cnt" aria-label="自分のチップ"><i></i><span>0</span></span></div>
  <div class="pk-hud"><div class="g g1"><span class="lv"></span><span class="bl"></span><span class="nx"></span></div><div class="g g2"><span class="hn"></span><span class="lf"></span><span class="bb"></span></div></div>
  <div class="pk-stage"><div class="pk-labels"></div><div class="pk-say" role="status" aria-live="polite"></div></div>
  <div class="pk-bot">
    <div class="pk-r1"><div class="pk-my"></div><div class="pk-info"><b></b><span></span></div><span class="pk-pot"><small>ポット</small><span>0</span></span>
      <div class="pk-adj"><button type="button" class="pm" data-adj="-1" aria-label="少なく">−</button><span class="pk-amt">0</span><button type="button" class="pm" data-adj="1" aria-label="多く">＋</button><button type="button" data-adj="half">半分</button><button type="button" data-adj="pot">ポット</button></div></div>
    <div class="pk-r2"></div>
  </div></div>`;
  const $ = (s) => root.querySelector(s);
  let infoB = $('.pk-info b'), infoS = $('.pk-info span');
  const stage = $('.pk-stage'), labels = $('.pk-labels'), sayEl = $('.pk-say'), bot = $('.pk-bot'), r2 = $('.pk-r2'), myEl = $('.pk-my'), potEl = $('.pk-pot span'), amtEl = $('.pk-amt'), cntEl = $('.pk-cnt span'), sndBtn = $('.pk-snd');
  const say = (h) => { sayEl.innerHTML = h; };
  const paintSnd = () => { sndBtn.innerHTML = SPK(soundOn()); sndBtn.classList.toggle('off', !soundOn()); };
  paintSnd(); sndBtn.onclick = () => { setSound(!soundOn()); paintSnd(); };
  const play = (k) => { const s = SFX[k]; if (s) sfx(s[0], { vol: s[1], rate: 0.94 + Math.random() * 0.12 }); };
  sfxPreload([...new Set(Object.values(SFX).map((s) => s[0]))]);

  const meta = []; // 席ごと：{ plate（名前の札）, w, h }
  let disp = []; // 席ごとの見せている数（動きに合わせて減る・増える）
  const S = createTable(stage, { sfx: play, shot: !!shot, onFrame: () => placeLabels() });

  // ---------- 村人（相手とディーラー） ----------
  let pool = [];
  try { const vs = await load('villagers'); pool = (Array.isArray(vs) ? vs : []).filter((v) => v && v.key && (v.skin != null || v.look) && !(opts.me && v.key === opts.me.key)); } catch (e) { pool = []; }
  if (pool.length < 7) for (let k = pool.length; k < 7; k++) pool.push({ key: 'npc' + k, name: ['ミナ', 'ソラ', 'ハル', 'リク', 'ユイ', 'カイ', 'ナギ'][k], skin: k }); // 村人の一覧が読めない時の見本
  const used = new Set();
  const pick = () => { const free = pool.filter((v) => !used.has(v.key)); const v = free[Math.floor(rng() * free.length)] || pool[0]; used.add(v.key); return v; };
  // 名札：本当に参加している人（human）だけ本人の名前（12/19 本人「参加してるなら」）。NPC は作った短い名前にして、見た目を借りた村人の名前とは組み合わせない
  const nameOf = (v) => String((v && (v.display || v.name)) || '村人');
  const NPC_NAMES = ['ミナ', 'ソラ', 'ハル', 'リク', 'ユイ', 'カイ', 'ナギ', 'ルカ', 'モモ', 'タク', 'サキ', 'レン', 'ヒナ', 'コウ', 'アオ', 'メイ'];
  const npcName = () => { const inUse = new Set(T ? T.seats.map((p) => p.name) : []); const free = NPC_NAMES.filter((n) => !inUse.has(n) && !usedNames.has(n)); const n = free[Math.floor(rng() * free.length)] || 'むらびと'; usedNames.add(n); return n; };
  const usedNames = new Set();
  const seatName = (p) => (p.human ? nameOf(p.v) : p.name); // あとで人どうしの対戦にした時は human: true の席だけ本人の名前
  const dealerV = pick();
  S.setDealer(dealerV);

  // ---------- テーブル ----------
  let nOpp = [3, 4, 5].includes(lsGet(OPP_KEY)) ? lsGet(OPP_KEY) : 4;
  let myChips = Number.isInteger(lsGet(CHIPS_KEY)) && lsGet(CHIPS_KEY) > 0 ? lsGet(CHIPS_KEY) : START;
  let T = null, styleK = Math.floor(rng() * 5);
  const npc = (ch = START) => { const v = pick(); return { id: v.key, v, name: npcName(), human: false, chips: ch, npc: true, style: AI.styleFor(styleK++) }; };
  // 大会（12/19）：mode が 'cup' の間は、みんな同じチップから・ブラインドは時間で上がる・チップがなくなった NPC は入れかえない
  let mode = 'play', cup = null, handNo = 0, before = [];
  function buildTable(chips0) {
    for (const m of meta) if (m.plate) m.plate.remove();
    meta.length = 0; used.clear(); used.add(dealerV.key); usedNames.clear();
    const seats = [{ id: 'me', name: 'あなた', chips: chips0 || myChips, npc: false }];
    for (let k = 0; k < nOpp; k++) seats.push(npc(chips0 || START));
    T = R.newTable({ seats, sb: SB, bb: BB, rng });
    handNo = 0;
    T.button = Math.floor(rng() * seats.length) - 1;
    seatView();
  }
  function seatView() {
    const ang = S.portrait ? SLOT_ANG_P : SLOT_ANG; // 縦長の画面は、自分がだ円の右のはし（0 度）・ディーラーが左のはし（180 度）
    S.setSeats(T.seats.map((p, i) => ({ me: i === 0, v: p.v, th: i === 0 ? (S.portrait ? 0 : 90) : ang[nOpp][i - 1] })));
    for (const m of meta) if (m.plate) m.plate.remove();
    meta.length = 0;
    T.seats.forEach((p, i) => {
      const m = { plate: null, w: 0, h: 0 };
      if (i > 0) { m.plate = document.createElement('div'); m.plate.className = 'pk-plate'; labels.append(m.plate); }
      meta.push(m);
      S.setStack(i, p.chips);
    });
    disp = T.seats.map((p) => ({ chips: p.chips, bet: 0, st: '', stc: '', cards: null }));
    for (let i = 1; i < T.seats.length; i++) paintPlate(i);
    paintMe();
  }
  function paintPlate(i) {
    const m = meta[i], d = disp[i], p = T.seats[i]; if (!m || !m.plate) return;
    const right = d.cards ? `<span class="mc"></span>` : '';
    m.plate.innerHTML = `<span class="pt"><span class="nm">${esc(seatName(p))}</span><span class="ch">${d.st ? `<span class="st ${d.stc}">${esc(d.st)}</span>` : `${fmt(d.chips)}`}</span></span>${right}`;
    if (d.cards) { const mc = m.plate.querySelector('.mc'); for (const c of d.cards) mc.append(cardCanvas(c, 44, 62)); }
    m.w = m.plate.offsetWidth; m.h = m.plate.offsetHeight;
  }
  const setSt = (i, st, stc = '') => { disp[i].st = st; disp[i].stc = stc; if (i > 0) paintPlate(i); };
  function paintMe() {
    cntEl.textContent = fmt(disp[0] ? disp[0].chips : myChips);
    let pot = 0; for (const d of disp) pot += d.bet; potEl.textContent = fmt(potShown + pot);
    paintHud();
  }
  // 上の帯（12/19 本人「ブラインドとかの時間とか今何歩とか」）：ブラインド・何ハンド目・自分のチップが何 BB か。大会は 段（Lv）・次のブラインドまでの時間・残りの人数と今の順位も
  const hud = root.querySelector('.pk-hud'), H$ = (c) => hud.querySelector('.' + c);
  function paintHud() {
    if (!T) return;
    hud.classList.toggle('cup', mode === 'cup');
    let sb = T.sb, bb = T.bb;
    if (mode === 'cup' && cup) {
      const ms = Date.now() - cup.t0, lv = CUP.levelAt(cup.C, ms), nx = CUP.nextIn(cup.C, ms);
      ({ sb, bb } = CUP.blindsAt(cup.C, ms));
      H$('lv').textContent = `Lv ${lv + 1}`;
      H$('nx').innerHTML = nx < 0 ? '最後の段' : `次 ${fmt(cup.C.blinds[lv + 1][0])}/${fmt(cup.C.blinds[lv + 1][1])} まで <b>${CUP.fmtClock(nx)}</b>`;
      const alive = T.seats.map((p, i) => i).filter((i) => !cup.rank.has(i)), mine = before[0] || 0;
      H$('lf').innerHTML = cup.rank.has(0) ? `${cup.rank.get(0)} 位で終わり` : `残り <b>${alive.length}</b>/${T.seats.length} 人・いま <b>${1 + alive.filter((i) => i > 0 && (before[i] || 0) > mine).length}</b> 位`;
    }
    H$('bl').innerHTML = `ブラインド <b>${fmt(sb)}/${fmt(bb)}</b>`;
    H$('hn').innerHTML = `<b>${handNo}</b> ハンド目`;
    const c = disp[0] ? disp[0].chips : T.seats[0].chips, n = c / bb;
    H$('bb').innerHTML = `あなた <b>${n >= 10 || n === Math.floor(n) ? fmt(n) : n.toFixed(1)}</b> BB`;
  }
  const hudTimer = setInterval(() => { if (mode === 'cup') paintHud(); }, 500);
  addEventListener('pagehide', () => clearInterval(hudTimer));
  let potShown = 0;

  // 名前の札：頭の上。重なる時は押し合ってずらす（画面の外に出さない・上の一言にかけない）
  function placeLabels() {
    if (!meta.length) return;
    const W = stage.clientWidth, H = stage.clientHeight, top = sayEl.offsetTop + sayEl.offsetHeight + 4;
    const box = [];
    for (let i = 1; i < meta.length; i++) {
      const m = meta[i]; if (!m.plate) continue;
      const p = S.toScreen(S.spot(i, 'head')); p.y -= 6;
      box.push({ m, x: p.x - m.w / 2, y: p.y - m.h, w: m.w, h: m.h });
    }
    for (let it = 0; it < 24; it++) {
      for (let a = 0; a < box.length; a++) for (let b = a + 1; b < box.length; b++) {
        const A = box[a], B = box[b], ox = Math.min(A.x + A.w, B.x + B.w) - Math.max(A.x, B.x), oy = Math.min(A.y + A.h, B.y + B.h) - Math.max(A.y, B.y);
        if (ox > -4 && oy > -4) { if (ox < oy) { const s = (ox + 4) / 2 * (A.x < B.x ? -1 : 1); A.x += s; B.x -= s; } else { const s = (oy + 4) / 2 * (A.y < B.y ? -1 : 1); A.y += s; B.y -= s; } }
      }
      for (const B of box) { B.x = Math.max(4, Math.min(W - B.w - 4, B.x)); B.y = Math.max(top, Math.min(H - B.h - 4, B.y)); }
    }
    for (const B of box) B.m.plate.style.transform = `translate(${B.x.toFixed(1)}px,${B.y.toFixed(1)}px)`;
  }

  // ---------- 自分のカード・役 ----------
  function paintMyCards() {
    myEl.replaceChildren();
    const h = T && T.seats[0].hole || [];
    const got = (disp[0] && disp[0].got) || 0;
    for (let k = 0; k < 2; k++) { const has = k < got && h[k] != null; const cv = cardCanvas(has ? h[k] : null); cv.style.opacity = !has ? '.35' : disp[0].folded ? '.4' : '1'; myEl.append(cv); } // 配られる前は うすい裏
  }
  function myHandText() {
    const p = T.seats[0], board = shownBoard;
    if (!disp[0] || !disp[0].mine || p.hole.length < 2) return '';
    if (board.length >= 3) return R.bestHand([...p.hole, ...board]).name;
    return R.rankOf(p.hole[0]) === R.rankOf(p.hole[1]) ? 'ワンペア' : 'ハイカード';
  }
  let shownBoard = [];
  function paintInfo(sub) { infoB.textContent = disp[0] && disp[0].folded ? 'フォールド' : myHandText() || ' '; infoS.textContent = sub || (disp[0] && disp[0].bet ? `賭けた ${fmt(disp[0].bet)}` : ' '); }

  // ---------- 出来事を順に動きにする ----------
  let evI = 0;
  const STN = { flop: 'フロップ', turn: 'ターン', river: 'リバー' };
  async function playEvent(e) {
    const nm = (i) => (i === 0 ? 'あなた' : seatName(T.seats[i]));
    if (e.t === 'button') { await S.moveButton(e.i); return; }
    if (e.t === 'blind') {
      const d = disp[e.i]; d.chips -= e.amt; d.bet += e.amt;
      setSt(e.i, (e.kind === 'sb' ? 'SB ' : 'BB ') + e.amt);
      await S.bet(e.i, e.amt, d.bet, d.chips); paintMe(); if (e.i === 0) paintInfo();
      return;
    }
    if (e.t === 'deal') {
      await S.dealTo(e.i, e.r, e.card, e.i === 0);
      if (e.i === 0) { disp[0].got = e.r + 1; disp[0].mine = e.r === 1; paintMyCards(); paintInfo(); } // 手もとの絵も、着いた枚数だけ
      return;
    }
    if (e.t === 'act') {
      const d = disp[e.i];
      if (e.a === 'fold') { setSt(e.i, 'フォールド', 'fold'); S.mood(e.i, 'fold'); say(`${esc(nm(e.i))}：フォールド`); if (e.i === 0) { d.folded = true; paintMyCards(); paintInfo(); } await S.muck(e.i); return; }
      if (e.a === 'check') { setSt(e.i, 'チェック'); say(`${esc(nm(e.i))}：チェック`); play('check'); await S.wait(0.35); return; }
      const add = e.a === 'call' ? e.amt : e.to - d.bet;
      d.chips -= add; d.bet += add;
      const txt = e.allin ? 'オールイン' : e.a === 'call' ? 'コール' : e.a === 'bet' ? 'ベット ' + fmt(e.to) : 'レイズ ' + fmt(e.to);
      setSt(e.i, txt, e.allin ? 'allin' : e.a === 'call' ? '' : 'raise');
      say(`${esc(nm(e.i))}：<b>${esc(txt)}</b>`);
      await S.bet(e.i, add, d.bet, d.chips); paintMe(); if (e.i === 0) paintInfo();
      return;
    }
    if (e.t === 'collect') {
      let add = 0; for (const d of disp) { add += d.bet; d.bet = 0; }
      if (!add && !potShown) return;
      potShown += add;
      await S.collect(potShown);
      for (let i = 0; i < disp.length; i++) if (disp[i].st && disp[i].stc !== 'fold' && disp[i].stc !== 'allin') setSt(i, '');
      paintMe(); paintInfo();
      return;
    }
    if (e.t === 'board') {
      say(`<b>${STN[e.street]}</b>`);
      await S.burn();
      const ms = []; for (const [k, c] of e.cards.entries()) ms.push(await S.boardCard(shownBoard.length + k, c));
      await S.flipBoard(ms);
      shownBoard = shownBoard.concat(e.cards); paintInfo();
      return;
    }
    if (e.t === 'show') {
      say('<b>ショーダウン</b>');
      for (const i of e.seats) {
        if (i === 0) continue;
        await S.showHole(i);
        disp[i].cards = T.seats[i].hole.slice(); setSt(i, T.seats[i].hand.name, 'hand');
      }
      paintInfo();
      await S.wait(0.5);
      return;
    }
    if (e.t === 'win') {
      // ポットを順に（サイドポットも）勝った人へ
      let left = potShown;
      const N = T.seats.length;
      for (const pot of e.pots) {
        const n = pot.winners.length, share = Math.floor(pot.amount / n); let rest = pot.amount - share * n;
        const amts = new Map(pot.winners.map((w) => [w, share]));
        for (let s = 1; rest > 0 && s <= N; s++) { const j = (T.button + s) % N; if (amts.has(j)) { amts.set(j, amts.get(j) + 1); rest--; } }
        for (const [w, a] of amts) {
          left -= a; disp[w].chips += a;
          if (w > 0) { meta[w].plate.classList.add('win'); S.mood(w, 'win'); }
          await S.award(w, a, Math.max(0, left), disp[w].chips);
          paintMe();
        }
      }
      potShown = 0; paintMe();
      const ws = e.winners, me = ws.includes(0);
      const hand = e.byFold ? '' : (T.seats[ws[0]].hand ? `（${T.seats[ws[0]].hand.name}）` : '');
      const got = e.won[0] - T.seats[0].total;
      if (me && ws.length === 1) { say(`<b>あなたの勝ち！</b>${esc(hand)} ＋${fmt(e.won[0])}`); play(got >= BB * 20 ? 'big' : 'win'); }
      else if (me) say(`<b>引き分け</b>${esc(hand)} ＋${fmt(e.won[0])}`);
      else { say(`${esc(ws.map((w) => seatName(T.seats[w])).join('・'))}の勝ち${esc(hand)}`); if (!disp[0].folded) play('lose'); }
      for (let i = 0; i < disp.length; i++) disp[i].chips = T.seats[i].chips; // 念のため本当の数にそろえる
      paintMe();
    }
  }

  // ---------- 流れ ----------
  let raising = false, raiseTo = 0;
  async function step() {
    while (evI < T.events.length) await playEvent(T.events[evI++]);
    if (T.street === 'done') { endHand(); return; }
    const i = T.toAct;
    for (let k = 1; k < meta.length; k++) if (meta[k].plate) meta[k].plate.classList.toggle('turn', k === i);
    if (i === 0) { yourTurn(); return; }
    setSt(i, '考え中…'); S.mood(i, 'think');
    const think = (0.6 + rng() * 0.9) * (shot ? 0.5 : 1);
    await S.wait(think);
    let a = AI.decide(T, rng);
    if ((shot === 'show' || shot === 'cup') && a.type !== 'check' && a.type !== 'call') a = R.legalActions(T).canCheck ? { type: 'check' } : { type: 'call' }; // 撮影：みんな最後まで残す（チェックとコールだけ）
    S.mood(i, 'idle'); setSt(i, '');
    R.act(T, a);
    step();
  }
  // 自分の番：フォールド・チェック（コール）・レイズ・オールイン をいつも出す（12/19 本人「レイズとかオールインとかのボタン欲しい」）。
  //   オールインは右はしに少し離した紫のボタン。押すと「全部賭ける」の確かめを 1 回はさむ（まちがえて押しても止められる）
  function yourTurn() {
    const L = R.legalActions(T), me = T.seats[0];
    say('<b>あなたの番です</b>'); play('turn');
    raising = false; bot.classList.remove('raising');
    const callTxt = L.canCheck ? 'チェック' : 'コール ' + fmt(L.toCall);
    r2.innerHTML = `<button type="button" data-a="fold">フォールド</button><button type="button" class="green" data-a="${L.canCheck ? 'check' : 'call'}">${callTxt}</button><button type="button" class="go" data-a="raise"${L.canRaise ? '' : ' disabled'}>${L.isBet ? 'ベット' : 'レイズ'}</button><button type="button" class="allin" data-a="allin"${me.chips > 0 ? '' : ' disabled'}>オールイン</button>`;
  }
  function paintRaise() {
    const L = R.legalActions(T);
    amtEl.textContent = fmt(raiseTo);
    const lab = raiseTo >= L.maxTo ? 'オールイン' : `${fmt(raiseTo)} ${L.isBet ? 'ベット' : 'にレイズ'}`;
    r2.innerHTML = `<button type="button" data-a="cancel">やめる</button><button type="button" class="${raiseTo >= L.maxTo ? 'allin' : 'go'}" data-a="raiseGo">${lab}</button>`;
  }
  function doAct(a) {
    for (const b of r2.querySelectorAll('button')) b.disabled = true;
    raising = false; bot.classList.remove('raising');
    R.act(T, a); step();
  }
  r2.addEventListener('click', (ev) => {
    const b = ev.target.closest('button'); if (!b || b.disabled) return;
    sfxUnlock();
    const a = b.dataset.a;
    if (a === 'start' || a === 'next') { startHand(); return; }
    if (a === 'refill') { T.seats[0].chips = START; T.seats[0].out = false; myChips = START; lsSet(CHIPS_KEY, START); disp[0].chips = START; S.setStack(0, START); paintMe(); startHand(); return; }
    if (a === 'fold' || a === 'check' || a === 'call') { doAct({ type: a }); return; }
    if (a === 'raise') { const L = R.legalActions(T); raiseTo = L.minTo; raising = true; bot.classList.add('raising'); paintRaise(); return; }
    if (a === 'allin') { r2.innerHTML = `<button type="button" data-a="cancel">やめる</button><button type="button" class="allin" data-a="allinGo">${fmt(T.seats[0].chips)} 全部賭ける</button>`; say('<b>オールイン</b>でいいですか？'); return; }
    if (a === 'allinGo') { doAct({ type: 'allin' }); return; }
    if (a === 'cancel') { yourTurn(); return; }
    if (a === 'raiseGo') { const L = R.legalActions(T); doAct(raiseTo >= L.maxTo ? { type: 'allin' } : { type: 'raise', to: raiseTo }); return; }
    if (a === 'lobby') { showLobby(); return; }
    if (a === 'join') { joinCup(b); return; }
    if (a === 'home') { leaveCup(); return; }
  });
  $('.pk-adj').addEventListener('click', (ev) => {
    const b = ev.target.closest('button'); if (!b || !raising) return;
    const L = R.legalActions(T), k = b.dataset.adj, pot = R.potTotal(T) + L.need;
    if (k === '1') raiseTo += T.bb; else if (k === '-1') raiseTo -= T.bb;
    else if (k === 'half') raiseTo = T.curBet + Math.floor(pot / 2); // ポットの半分だけ上げる
    else if (k === 'pot') raiseTo = T.curBet + pot; // ポットと同じだけ上げる
    raiseTo = Math.max(L.minTo, Math.min(L.maxTo, raiseTo));
    paintRaise();
  });
  // 相手の人数（始める前だけ）
  const cupOk = !!backend;
  function idleView(msg) {
    started = false; closeOv();
    bot.classList.remove('raising'); bot.classList.add('idle');
    myEl.replaceChildren();
    $('.pk-info').innerHTML = `<b>相手の人数</b><span></span>`;
    potEl.textContent = '0';
    const seg = document.createElement('div'); seg.className = 'pk-seg';
    seg.innerHTML = [3, 4, 5].map((n) => `<button type="button" data-n="${n}" class="${n === nOpp ? 'on' : ''}">${n} 人</button>`).join('');
    $('.pk-info span').replaceWith(seg);
    seg.onclick = (ev) => { const b = ev.target.closest('[data-n]'); if (!b || +b.dataset.n === nOpp) return; nOpp = +b.dataset.n; lsSet(OPP_KEY, nOpp); for (const x of seg.children) x.classList.toggle('on', +x.dataset.n === nOpp); S.clearHand(); buildTable(); };
    r2.innerHTML = `<button type="button" class="go" data-a="start">はじめる</button>${cupOk ? '<button type="button" class="cupb" data-a="lobby">大会</button>' : ''}`;
    say(msg || `ブラインド ${SB}/${BB}・チップ ${fmt(START)} から`);
    paintHud();
  }
  function restoreInfo() { $('.pk-info').innerHTML = '<b></b><span></span>'; infoB = $('.pk-info b'); infoS = $('.pk-info span'); }
  let started = false;
  function startHand() {
    if (!started) { started = true; restoreInfo(); bot.classList.remove('idle'); }
    // 前のゲームで チップがなくなった村人は席を立ち、別の村人が座る（大会では入れかえない）
    let changed = false;
    if (mode === 'play') for (let i = 1; i < T.seats.length; i++) if (T.seats[i].chips <= 0) { used.delete(T.seats[i].id); usedNames.delete(T.seats[i].name); const n = npc(); Object.assign(T.seats[i], { id: n.id, v: n.v, name: n.name, human: false, chips: START, style: n.style, out: false }); changed = true; }
    if (mode === 'cup') { const b = CUP.blindsAt(cup.C, Date.now() - cup.t0); T.sb = b.sb; T.bb = b.bb; } else { T.sb = SB; T.bb = BB; } // 大会のブラインドは、始めてからの時間で
    S.clearHand();
    if (changed) seatView();
    for (let i = 0; i < meta.length; i++) if (meta[i].plate) meta[i].plate.classList.remove('win', 'turn');
    for (let i = 0; i < T.seats.length; i++) { S.mood(i, 'idle'); disp[i] = { chips: T.seats[i].chips, bet: 0, st: '', stc: '', cards: null }; if (i > 0) { paintPlate(i); if (mode === 'cup' && cup.rank.has(i)) { setSt(i, `${cup.rank.get(i)} 位`, 'fold'); meta[i].plate.classList.add('gone'); } } S.setStack(i, T.seats[i].chips); }
    shownBoard = []; potShown = 0; evI = 0;
    before = T.seats.map((p) => p.chips);
    if (!R.startHand(T)) { idleView('相手がいません'); return; }
    handNo++;
    r2.innerHTML = `<button type="button" disabled>フォールド</button><button type="button" class="green" disabled>チェック</button><button type="button" class="go" disabled>レイズ</button><button type="button" class="allin" disabled>オールイン</button>`;
    paintMyCards(); paintInfo(); paintMe(); say('ディーラーがカードを配ります');
    step();
  }
  function endHand() {
    for (let k = 1; k < meta.length; k++) if (meta[k].plate) meta[k].plate.classList.remove('turn');
    if (mode === 'cup') { cupAfterHand(); window.__pk.done++; return; }
    myChips = T.seats[0].chips; lsSet(CHIPS_KEY, myChips > 0 ? myChips : START);
    for (let i = 1; i < T.seats.length; i++) if (T.seats[i].chips <= 0) { setSt(i, '席を立つ', 'fold'); meta[i].plate.classList.add('gone'); }
    if (myChips <= 0) { r2.innerHTML = `<button type="button" class="go" data-a="refill">チップを配り直す（${fmt(START)}）</button>`; paintInfo('チップがなくなりました'); }
    else { r2.innerHTML = `<button type="button" class="go" data-a="next">次のゲーム</button>`; paintInfo(); }
    window.__pk.done++;
  }

  // ---------- 大会（12/19 本人「大会していいよ」。まず管理者だけ） ----------
  //   参加料と順位の島コインは受け口（/play/coin { t: 'pkcup' }）が決める。画面は順位を知らせるだけ（受け口は、たった時間でありえる順位までしか認めない）
  let coinNow = opts.cup && Number.isFinite(opts.cup.coin) ? opts.cup.coin : opts.backend ? null : 1000, rulesNow = opts.cup ? CUP.cupCfg(opts.cup) : CUP.cupCfg({}), leftNow = opts.cup && Number.isInteger(opts.cup.left) ? opts.cup.left : rulesNow.perDay;
  let ov = null;
  function closeOv() { if (ov) { ov.remove(); ov = null; } }
  function openOv(html) { closeOv(); ov = document.createElement('div'); ov.className = 'pk-ov'; ov.innerHTML = `<div class="pk-card">${html}</div>`; stage.append(ov); return ov; }
  function showLobby(err) {
    const C = rulesNow;
    started = false; bot.classList.add('idle');
    myEl.replaceChildren(); $('.pk-info').innerHTML = `<b>ポーカー大会</b><span>参加料 ${COIN}${fmt(C.fee)}</span>`;
    const pay = C.solo.slice(0, C.npc + 1).map((p, k) => `<span><i>${k + 1} 位</i><b>${COIN}${fmt(CUP.soloPay(C, k + 1))}</b></span>`).join('');
    const bl = C.blinds.map((b, k) => `<span><i>${k + 1}</i>${fmt(b[0])}/${fmt(b[1])}</span>`).join('');
    openOv(`<h2>ポーカー大会</h2>
      <div class="pk-kv"><span>参加料</span><b>${COIN}${fmt(C.fee)}</b></div>
      <div class="pk-kv"><span>持っている島コイン</span><b>${coinNow == null ? '—' : COIN + fmt(coinNow)}</b></div>
      <div class="pk-kv"><span>チップ（みんな同じ）</span><b>${fmt(C.startChips)}</b></div>
      <div class="pk-kv"><span>きょう参加できる回数</span><b>あと ${leftNow} 回</b></div>
      <h3>順位でもらえる島コイン</h3><div class="pk-grid">${pay}</div>
      <h3>ブラインド（${Math.round(C.levelSec / 60)} 分ごとに上がる）</h3><div class="pk-grid bl">${bl}</div>
      <div class="pk-note">${err ? esc(err) : `相手は NPC ${C.npc} 人（NPC は島コインを受け取りません）`}</div>`);
    r2.innerHTML = `<button type="button" data-a="home">もどる</button><button type="button" class="cupb" data-a="join"${leftNow > 0 ? '' : ' disabled'}>参加する${COIN}${fmt(C.fee)}</button>`;
    say('<b>ポーカー大会</b>');
  }
  async function joinCup(btn) {
    btn.disabled = true;
    let r = null;
    try { r = await backend({ t: 'pkcup', act: 'join' }); } catch (e) { showLobby(/足りない/.test(String(e && e.message)) ? '島コインが足りません' : /limit/.test(String(e && e.message)) ? 'きょうはもう参加できません' : '参加できませんでした'); return; }
    if (!r || !r.pkcup || !r.pkcup.cur) { showLobby('参加できませんでした'); return; }
    if (Number.isFinite(r.coin)) coinNow = r.coin;
    rulesNow = CUP.cupCfg(r.pkcup); leftNow = r.pkcup.left;
    const c = r.pkcup.cur;
    cup = { C: rulesNow, id: c.id, t0: Date.now() - Math.max(0, c.now - c.at), N: c.N, rank: new Map(), done: false };
    mode = 'cup'; closeOv();
    nOpp = Math.max(3, Math.min(5, c.N - 1));
    S.clearHand(); buildTable(rulesNow.startChips);
    startHand();
    say(r.pkcup.again ? '<b>大会のつづき</b>' : '<b>大会スタート！</b>');
  }
  function cupAfterHand() {
    const busted = [];
    T.seats.forEach((p, i) => { if (p.chips <= 0 && !cup.rank.has(i)) busted.push({ i, before: before[i] }); });
    const alive = T.seats.filter((p) => p.chips > 0).length;
    CUP.bustOrder(busted).forEach((b, k) => cup.rank.set(b.i, alive + busted.length - k));
    for (const b of busted) if (b.i > 0) { setSt(b.i, `${cup.rank.get(b.i)} 位`, 'fold'); meta[b.i].plate.classList.add('gone'); }
    before = T.seats.map((p) => p.chips);
    paintHud();
    if (cup.rank.has(0)) { finishCup(); return; }
    if (alive <= 1) { cup.rank.set(0, 1); finishCup(); return; }
    r2.innerHTML = `<button type="button" class="go" data-a="next">次のゲーム</button>`; paintInfo();
  }
  // 自分が抜けた後の NPC どうしは、すばやく最後まで打って順位を決める（見せない）
  async function simRest() {
    const idx = T.seats.map((p, i) => i).filter((i) => !cup.rank.has(i));
    if (idx.length === 1) { cup.rank.set(idx[0], 1); return; }
    const U = R.newTable({ seats: idx.map((i) => ({ id: T.seats[i].id, chips: T.seats[i].chips, npc: true, style: T.seats[i].style })), sb: T.sb, bb: T.bb, rng });
    U.button = 0; let t = Date.now() - cup.t0;
    for (let h = 0; h < 400; h++) {
      if (U.seats.filter((p) => p.chips > 0).length < 2) break;
      ({ sb: U.sb, bb: U.bb } = CUP.blindsAt(cup.C, t));
      const bef = U.seats.map((p) => p.chips);
      if (!R.startHand(U)) break;
      for (let g = 0; U.street !== 'done' && g < 300; g++) R.act(U, AI.decide(U, rng, { iters: 16 }));
      t += 30e3;
      const bust = []; U.seats.forEach((p, k) => { if (p.chips <= 0 && !cup.rank.has(idx[k])) bust.push({ i: idx[k], before: bef[k] }); });
      const al = U.seats.filter((p) => p.chips > 0).length;
      CUP.bustOrder(bust).forEach((x, k) => cup.rank.set(x.i, al + bust.length - k));
      if (h % 6 === 5) await new Promise((r) => setTimeout(r, 0));
    }
    const taken = new Set(cup.rank.values()), free = []; for (let r = 1; r <= T.seats.length; r++) if (!taken.has(r)) free.push(r); // 残った人は、空いている順位を上から
    U.seats.map((p, k) => ({ i: idx[k], c: p.chips })).filter((x) => !cup.rank.has(x.i)).sort((a, b) => b.c - a.c).forEach((x, k) => cup.rank.set(x.i, free[k]));
  }
  async function finishCup() {
    if (cup.done) return; cup.done = true;
    const asked = cup.rank.get(0);
    r2.innerHTML = `<button type="button" disabled>集計中…</button>`; say(`<b>${asked} 位</b>で終わりました`);
    if (asked > 1) await simRest();
    let r = null;
    try { r = await backend({ t: 'pkcup', act: 'end', id: cup.id, rank: asked }); } catch (e) { r = null; }
    const last = r && r.pkcup && r.pkcup.last;
    if (r && Number.isFinite(r.coin)) coinNow = r.coin;
    if (r && r.pkcup && Number.isInteger(r.pkcup.left)) leftNow = r.pkcup.left;
    const rank = last ? last.rank : asked, got = last ? last.got : 0;
    const rows = T.seats.map((p, i) => ({ i, r: i === 0 ? rank : cup.rank.get(i) || T.seats.length })).sort((a, b) => a.r - b.r || a.i - b.i)
      .map((x) => `<span class="${x.i === 0 ? 'me' : ''}"><i>${x.r} 位</i>${esc(x.i === 0 ? 'あなた' : seatName(T.seats[x.i]))}</span>`).join('');
    openOv(`<h2>大会の結果</h2>
      <div class="pk-big">${rank} 位<small>/ ${T.seats.length} 人</small></div>
      <div class="pk-kv"><span>もらった島コイン</span><b>${last ? COIN + '+' + fmt(got) : '—'}</b></div>
      <div class="pk-kv"><span>持っている島コイン</span><b>${coinNow == null ? '—' : COIN + fmt(coinNow)}</b></div>
      <div class="pk-kv"><span>遊んだハンド</span><b>${handNo}</b></div>
      <h3>順位</h3><div class="pk-grid">${rows}</div>
      <div class="pk-note">${last ? (last.rank !== asked ? '順位は受け口が確かめた所までです' : 'NPC は島コインを受け取りません') : '島コインの集計ができませんでした'}</div>`);
    r2.innerHTML = `<button type="button" data-a="home">もどる</button><button type="button" class="cupb" data-a="lobby">もう一度</button>`;
    play(rank === 1 ? 'big' : got > 0 ? 'win' : 'lose');
  }
  function leaveCup() {
    closeOv();
    if (mode === 'cup') { mode = 'play'; cup = null; nOpp = [3, 4, 5].includes(lsGet(OPP_KEY)) ? lsGet(OPP_KEY) : 4; S.clearHand(); buildTable(); }
    idleView();
  }

  buildTable();
  idleView();
  window.__pk = { get T() { return T; }, done: 0, S, start: () => startHand(), get mode() { return mode; }, get cup() { return cup; }, quit: () => { if (mode === 'cup' && !cup.done) { cup.rank.set(0, T.seats.filter((p, i) => !cup.rank.has(i)).length); finishCup(); } } };
  if (shot === 'cup') showLobby();
}

// 手元の確かめ（localhost）の見本の受け口：島コイン 1000 から。数の決め方は受け口と同じ（js/poker/cup.js）
function localBackend(shot) {
  const C = CUP.cupCfg({}); let coin = 1000, cur = null, n = 0;
  const rules = () => ({ fee: C.fee, startChips: C.startChips, levelSec: C.levelSec, npc: C.npc, blinds: C.blinds, split: C.split, solo: C.solo, perDay: C.perDay, left: C.perDay - n });
  return async (b) => {
    if (b.act === 'join') {
      if (cur) return { coin, pkcup: { ...rules(), cur: { ...cur, now: Date.now() }, again: 1 } };
      if (n >= C.perDay) throw new Error('limit'); if (coin < C.fee) throw new Error('島コインが足りない');
      coin -= C.fee; n++; cur = { id: 'local' + n, at: Date.now(), N: C.npc + 1 };
      return { coin, pkcup: { ...rules(), cur: { ...cur, now: Date.now() }, paid: C.fee } };
    }
    if (b.act === 'end') {
      if (!cur || b.id !== cur.id) throw new Error('bad id');
      const rank = shot ? b.rank : CUP.plausibleRank(C, b.rank, cur.N, Date.now() - cur.at), got = CUP.soloPay(C, rank);
      coin += got; const last = { id: cur.id, rank, asked: b.rank, got, N: cur.N }; cur = null;
      return { coin, pkcup: { ...rules(), last } };
    }
    return { coin, pkcup: { ready: 1, ...rules(), cur: null } };
  };
}

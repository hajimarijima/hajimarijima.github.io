// 島スロット「ヤシの実セブン」（slot.html・ためし・管理者だけ）の画面。決まりは js/slot/rules.js、当たりとメダルは受け口（{ t: 'slot' }）。
//   12/19 本人「スロット作って欲しい。普通の配列をドットにして作って！」：ふつうの日本式の 3 リール（横 3 本・縦 3 こま）。
//   図柄（赤7・青7・BAR・ベル・スイカ・チェリー・リプレイ・ブドウ）は 16×16 のドット絵（下の PIX）。実在の台の名前・キャラ・見た目・配列はまねしない。
//   遊び方：BET（1〜3 枚）→ レバー → 3 つのストップボタン。押した所から少しすべって、受け口が決めた当たりに合う所で止まる。
//   音は 12/19 本人がくれた素材（js/medal/snd.js）：レバー A・回転 B01/B02 のループ・ストップ C・小役 B05/B06・リプレイ F01・ボーナスの告知 B → 1.5 秒後に F05・ボーナス中 F02/F04
import * as R from './rules.js';
import { sfx, sfxUnlock, sfxPreload, soundOn, setSound } from '../play/arcsfx.js';
import { snd, sndUnlock, loopLevels, loopStop, cutIn, sndOut } from '../medal/snd.js';
import { createBgm } from './bgm.js';
import { brushWord, brushPreload, brushBack, BRUSH_CSS } from './brush.js';
import { makeAuto, AUTO_BTN, AUTO_CSS } from './auto.js';

// ---------- ドット絵（16×16。. は透明） ----------
const PAL = { k: '#24140c', r: '#e8302a', R: '#9a1010', w: '#ffffff', y: '#ffd23a', s: '#e8a018', S: '#9a5a08', l: '#fffbe0', b: '#2a6ae8', B: '#143c9a', g: '#3ab040', G: '#17702a', p: '#8a3ac8', P: '#4a1a80', m: '#d8a0ff', c: '#3ad0f0', C: '#1a7ab0', o: '#ff9a3a' };
const SEVEN = (a, b) => [
  '................',
  '.kkkkkkkkkkkkkk.',
  `.kww${a}${a}${a}${a}${a}${a}${a}${a}${a}${a}k.`,
  `.k${a}${a}${a}${a}${a}${a}${a}${a}${a}${a}${a}${b}k.`,
  `.kkkkkkkkk${a}${a}${b}k..`,
  `........k${a}${a}${b}k...`,
  `.......k${a}w${b}k....`,
  `......k${a}${a}${b}k.....`,
  `......k${a}${a}${b}k.....`,
  `.....k${a}w${b}k......`,
  `.....k${a}${a}${b}k......`,
  `....k${a}${a}${b}k.......`,
  `....k${a}${a}${b}k.......`,
  `....k${a}${a}${b}k.......`,
  '....kkkkk.......',
  '................'];
const BAR_L = { B: ['www.', 'w..w', 'www.', 'w..w', 'www.'], A: ['.ww.', 'w..w', 'wwww', 'w..w', 'w..w'], R: ['www.', 'w..w', 'www.', 'w.w.', 'w..w'] };
const BAR = ['................', '................', '................', 'kkkkkkkkkkkkkkkk', 'kyyyyyyyyyyyyyyk', 'kkkkkkkkkkkkkkkk',
  ...[0, 1, 2, 3, 4].map((i) => ('k' + BAR_L.B[i] + 'k' + BAR_L.A[i] + 'k' + BAR_L.R[i] + 'k').replace(/\./g, 'k')),
  'kkkkkkkkkkkkkkkk', 'kyyyyyyyyyyyyyyk', 'kkkkkkkkkkkkkkkk', '................', '................'];
const BELL = ['................', '.......kk.......', '......kyyk......', '.....kyyysk.....', '....kylyyysk....', '....kylyyysk....', '...kylyyyyssk...', '...kyyyyyyssk...', '...kyyyyyyssk...', '..kyyyyyyyyssk..', '.kyyyyyyyyyyssk.', '.kkkkkkkkkkkkkk.', '......kSSk......', '.......kk.......', '................', '................'];
const SUIKA = ['................', '................', '................', 'kkkkkkkkkkkkkkkk', 'krrrrrrrrrrrrrrk', 'krrkrrrrkrrrrkrk', 'kwrrrrkrrrrkrrwk', '.kwrrrrrrrrrrwk.', '.kgwrrrkrrrrwgk.', '..kgwwrrrrwwgk..', '..kGggwwwwggGk..', '...kGGggggGGk...', '....kkGGGGkk....', '......kkkk......', '................', '................'];
const CHERRY = ['..........kk....', '.........kGgk...', '........kGggk...', '.......kkGgk....', '......kG.kk.....', '.....kG..kG.....', '....kG....kG....', '...kG......kG...', '..kkkk...kkkk...', '.krlrrk.krlrrk..', '.kllrrk.kllrrk..', '.krrrRk.krrrRk..', '.krrRRk.krrRRk..', '..kRRk...kRRk...', '...kk.....kk....', '................'];
// リプレイ・ブドウは形を計算で（まわりに黒いふち）
function outline(rows) {
  const g = rows.map((r) => r.split('')), H = g.length, W = g[0].length, o = g.map((r) => r.slice());
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (g[y][x] === '.' && [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => { const c = g[y + dy] && g[y + dy][x + dx]; return c && c !== '.' && c !== 'k'; })) o[y][x] = 'k';
  return o.map((r) => r.join(''));
}
const REPLAY = outline(Array.from({ length: 16 }, (_, y) => Array.from({ length: 16 }, (_, x) => {
  const dx = x - 7.5, dy = y - 7.5, d = Math.hypot(dx, dy), a = Math.atan2(dy, dx) * 180 / Math.PI;
  if (x >= 10 && x <= 13 && y >= 2 && y <= 5 && x - 10 <= 5 - y + 1) return 'w'; // 矢じり
  if (d >= 3.6 && d <= 6.3 && !(a > -75 && a < -25)) return d < 4.6 ? 'C' : d > 5.6 ? 'C' : 'c';
  return '.';
}).join('')));
const GRAPE = outline(Array.from({ length: 16 }, (_, y) => Array.from({ length: 16 }, (_, x) => {
  if ((x === 8 && (y === 1 || y === 2)) || (y === 1 && x >= 9 && x <= 11) || (y === 2 && x >= 10 && x <= 12)) return x === 8 ? 'G' : 'g';
  for (const [cx, cy] of [[4.5, 5.5], [8, 5.5], [11.5, 5.5], [6.2, 9], [9.8, 9], [8, 12.5]]) { const dx = x + 0.5 - cx, dy = y + 0.5 - cy; if (dx * dx + dy * dy <= 3.3) return dx + dy < -1.2 ? 'm' : dx + dy > 1.1 ? 'P' : 'p'; }
  return '.';
}).join('')));
const PIX = { r7: SEVEN('r', 'R'), b7: SEVEN('b', 'B'), bar: BAR, bel: BELL, sui: SUIKA, che: CHERRY, rpl: REPLAY, bud: GRAPE };
const SPR = {}; // 16×16 の canvas
function sprite(k) {
  if (SPR[k]) return SPR[k];
  const c = document.createElement('canvas'); c.width = c.height = 16; const g = c.getContext('2d');
  PIX[k].forEach((row, y) => [...row].forEach((ch, x) => { if (ch !== '.') { g.fillStyle = PAL[ch]; g.fillRect(x, y, 1, 1); } }));
  return (SPR[k] = c);
}
const sprURL = (k, n = 4) => { const c = document.createElement('canvas'); c.width = c.height = 16 * n; const g = c.getContext('2d'); g.imageSmoothingEnabled = false; g.drawImage(sprite(k), 0, 0, 16 * n, 16 * n); return c.toDataURL(); };

const COIN_URI = "data:image/svg+xml,%3Csvg%20xmlns%3D'http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg'%20viewBox%3D'0%200%2016%2016'%20shape-rendering%3D'crispEdges'%3E%3Crect%20x%3D'5'%20y%3D'0'%20width%3D'6'%20height%3D'16'%20fill%3D'%23a86a10'%2F%3E%3Crect%20x%3D'0'%20y%3D'5'%20width%3D'16'%20height%3D'6'%20fill%3D'%23a86a10'%2F%3E%3Crect%20x%3D'2'%20y%3D'2'%20width%3D'12'%20height%3D'12'%20fill%3D'%23a86a10'%2F%3E%3Crect%20x%3D'1'%20y%3D'3'%20width%3D'14'%20height%3D'10'%20fill%3D'%23a86a10'%2F%3E%3Crect%20x%3D'3'%20y%3D'1'%20width%3D'10'%20height%3D'14'%20fill%3D'%23a86a10'%2F%3E%3Crect%20x%3D'5'%20y%3D'1'%20width%3D'6'%20height%3D'14'%20fill%3D'%23f0b830'%2F%3E%3Crect%20x%3D'1'%20y%3D'5'%20width%3D'14'%20height%3D'6'%20fill%3D'%23f0b830'%2F%3E%3Crect%20x%3D'3'%20y%3D'2'%20width%3D'10'%20height%3D'12'%20fill%3D'%23f0b830'%2F%3E%3Crect%20x%3D'2'%20y%3D'3'%20width%3D'12'%20height%3D'10'%20fill%3D'%23f0b830'%2F%3E%3Crect%20x%3D'4'%20y%3D'3'%20width%3D'8'%20height%3D'10'%20fill%3D'%23ffd860'%2F%3E%3Crect%20x%3D'3'%20y%3D'4'%20width%3D'10'%20height%3D'8'%20fill%3D'%23ffd860'%2F%3E%3Crect%20x%3D'4'%20y%3D'2'%20width%3D'3'%20height%3D'1'%20fill%3D'%23fff2b8'%2F%3E%3Crect%20x%3D'2'%20y%3D'4'%20width%3D'1'%20height%3D'3'%20fill%3D'%23fff2b8'%2F%3E%3Crect%20x%3D'8'%20y%3D'7'%20width%3D'1'%20height%3D'4'%20fill%3D'%23b07818'%2F%3E%3Crect%20x%3D'5'%20y%3D'11'%20width%3D'6'%20height%3D'1'%20fill%3D'%23b07818'%2F%3E%3Crect%20x%3D'6'%20y%3D'5'%20width%3D'2'%20height%3D'1'%20fill%3D'%23b07818'%2F%3E%3Crect%20x%3D'5'%20y%3D'6'%20width%3D'2'%20height%3D'1'%20fill%3D'%23b07818'%2F%3E%3Crect%20x%3D'9'%20y%3D'5'%20width%3D'2'%20height%3D'1'%20fill%3D'%23b07818'%2F%3E%3Crect%20x%3D'10'%20y%3D'6'%20width%3D'1'%20height%3D'1'%20fill%3D'%23b07818'%2F%3E%3Crect%20x%3D'8'%20y%3D'6'%20width%3D'1'%20height%3D'1'%20fill%3D'%23b07818'%2F%3E%3C%2Fsvg%3E"; // 島コイン（ガチャのドット絵。js/play/coinpanel.js の MS_COIN_SVG と同じ）
const IC_COIN = `<img class="dc" src="${COIN_URI}" alt="">`;
const SPK = (on) => `<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M11 4.7a.7.7 0 0 0-1.2-.5L6.4 7.6A1.4 1.4 0 0 1 5.4 8H3a1 1 0 0 0-1 1v6a1 1 0 0 0 1 1h2.4a1.4 1.4 0 0 1 1 .4l3.4 3.4a.7.7 0 0 0 1.2-.5z"/>${on ? '<path d="M16 9a5 5 0 0 1 0 6"/><path d="M19.4 18.4a9 9 0 0 0 0-12.8"/>' : '<line x1="22" x2="16" y1="9" y2="15"/><line x1="16" x2="22" y1="9" y2="15"/>'}</svg>`;
const BACK = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m12 19-7-7 7-7"/><path d="M19 12H5"/></svg>';

const CSS = `
html,body{margin:0;height:100%;background:#0e1a24;overscroll-behavior:none}
.sl-app{position:fixed;inset:0;display:flex;flex-direction:column;height:100dvh;font-family:system-ui,-apple-system,"Hiragino Sans","Yu Gothic UI",sans-serif;color:#3a2a18;-webkit-user-select:none;user-select:none;background:radial-gradient(120% 80% at 50% 0%,#1e4a5a,#0e1a24 70%)}
.sl-top{flex:none;display:flex;align-items:center;gap:8px;height:calc(52px + env(safe-area-inset-top));padding:env(safe-area-inset-top) 10px 0;background:linear-gradient(#fff6e6,#ffe7c4);border-bottom:2px solid #e8a04a;box-sizing:border-box}
.sl-back{flex:none;display:flex;align-items:center;gap:4px;height:36px;padding:0 12px 0 8px;border:2px solid #e3b077;border-radius:12px;background:#fff;color:#7a4a1e;font-weight:800;font-size:14px;text-decoration:none;white-space:nowrap;box-sizing:border-box}
.sl-title{flex:1;min-width:0;font-size:min(17px,4.4vw);font-weight:900;white-space:nowrap;overflow:hidden;color:#c2560e}
.sl-snd{flex:none;width:36px;height:36px;display:grid;place-items:center;border:2px solid #e3b077;border-radius:12px;background:#fff;color:#7a4a1e;padding:0;cursor:pointer;box-sizing:border-box}
.sl-snd.off{color:#b9a58c}
.sl-wal{flex:none;display:flex;flex-direction:column;align-items:flex-end;gap:2px}
.sl-cnt{display:flex;align-items:center;gap:5px;height:30px;padding:0 12px 0 6px;border-radius:18px;background:#3a2a18;color:#ffe27a;font-weight:900;font-size:min(17px,4.4vw);white-space:nowrap;font-variant-numeric:tabular-nums;box-sizing:border-box}
.sl-cnt i{width:22px;height:22px;border-radius:50%;background:radial-gradient(circle at 38% 34%,#ffffff,#d8dde4 50%,#8a94a0);box-shadow:inset 0 0 0 2px #6a7480,inset 0 0 0 5px #c4ccd6}
.sl-ic{display:flex;align-items:center;gap:3px;font-weight:800;font-size:11px;line-height:13px;color:#7a4a1e;white-space:nowrap;font-variant-numeric:tabular-nums}
img.dc{image-rendering:pixelated}.sl-ic img.dc{width:13px;height:13px}
.sl-body{flex:1;min-height:0;display:flex;justify-content:center;align-items:stretch;gap:16px;padding:8px 8px calc(8px + env(safe-area-inset-bottom));box-sizing:border-box}
/* 台：つやのある濃い青緑の箱に金のふち */
.sl-cab{position:relative;flex:1;min-width:0;max-width:500px;display:flex;flex-direction:column;gap:6px;padding:8px;border-radius:22px;box-sizing:border-box;
  background:linear-gradient(160deg,#2a7a8a,#123a4a 45%,#0a2430) padding-box,linear-gradient(#fff2b0,#d8a028 35%,#8a5a08 70%,#f0c860) border-box;border:4px solid transparent;
  box-shadow:0 10px 30px rgba(0,0,0,.55),inset 0 2px 0 rgba(255,255,255,.25)}
.sl-head{flex:none;position:relative;display:flex;flex-direction:column;align-items:center;gap:4px;padding:6px 8px 8px;border-radius:14px;overflow:hidden;
  background:linear-gradient(#ff9a3a,#e8501c 55%,#8a1a2a);box-shadow:inset 0 0 0 2px rgba(255,230,160,.6),inset 0 -10px 18px rgba(60,0,40,.45)}
.sl-lamps{display:flex;justify-content:center;gap:clamp(4px,1.6vw,9px)}
.sl-lamps i{width:clamp(9px,2.6vw,13px);height:clamp(9px,2.6vw,13px);border-radius:50%;background:radial-gradient(circle at 40% 35%,#fff,#ffd23a 45%,#a86a10);box-shadow:0 0 6px rgba(255,210,60,.7);animation:slLamp 1.2s steps(1) infinite}
.sl-lamps i:nth-child(odd){animation-delay:.6s;background:radial-gradient(circle at 40% 35%,#fff,#7ae8ff 45%,#1a7ab0);box-shadow:0 0 6px rgba(120,230,255,.7)}
@keyframes slLamp{0%{opacity:1}50%{opacity:.35}}
.sl-name{display:flex;align-items:center;gap:8px;white-space:nowrap}
.sl-name b{font:900 min(26px,6.6vw)/1.05 system-ui,sans-serif;letter-spacing:.04em;color:#fff6c0;-webkit-text-stroke:1px #6a1a04;text-shadow:0 3px 0 #6a1a04,0 0 12px rgba(255,220,120,.85)}
.sl-name img{width:min(34px,8.6vw);height:min(34px,8.6vw);image-rendering:pixelated;filter:drop-shadow(0 2px 0 rgba(60,0,0,.6))}
.sl-coco{position:absolute;right:8px;top:50%;width:min(34px,8.6vw);height:min(34px,8.6vw);margin-top:-6px;border-radius:50%;background:radial-gradient(circle at 40% 35%,#8a6a4a,#4a2a14 60%,#2a1408);box-shadow:inset 0 0 0 2px #2a1408;transition:background .2s,box-shadow .2s}
.sl-coco.on{background:radial-gradient(circle at 40% 35%,#ffffff,#ffe060 35%,#ff7a1a 70%,#c2280e);box-shadow:0 0 18px 8px rgba(255,200,60,.95),inset 0 0 0 2px #fff6c0;animation:slCoco .18s steps(1) infinite}
@keyframes slCoco{50%{filter:brightness(1.4)}}
.sl-info{flex:none;display:flex;align-items:center;gap:6px;height:32px;padding:0 8px;border-radius:10px;background:#081218;box-shadow:inset 0 2px 6px rgba(0,0,0,.8);color:#ffe27a;font-weight:900;font-size:13px;white-space:nowrap;overflow:hidden}
.sl-bl{display:flex;gap:3px}.sl-bl i{display:grid;place-items:center;width:20px;height:20px;border-radius:5px;background:#2a2014;color:#7a6a4a;font:900 12px/1 system-ui;font-style:normal}
.sl-bl i.on{background:radial-gradient(circle at 45% 35%,#fff6c0,#ffb020 60%,#c26a0a);color:#5a2a04;box-shadow:0 0 8px rgba(255,180,40,.9)}
.sl-mode{flex:1;min-width:0;text-align:center;overflow:hidden;color:#7ae8ff;letter-spacing:.04em}
.sl-mode.bonus{color:#ff7ad8;text-shadow:0 0 8px rgba(255,120,220,.9)}
.sl-pay{flex:none;display:flex;align-items:center;gap:4px;color:#c8b890;font-size:12px}
.sl-pay b{min-width:34px;padding:1px 6px;border-radius:6px;background:#1a0e04;color:#ff4a2a;font:900 18px/1.1 ui-monospace,Consolas,monospace;text-align:right;text-shadow:0 0 6px rgba(255,80,40,.8)}
/* リールの窓 */
.sl-win{position:relative;flex:1;min-height:150px;display:flex;align-items:stretch;gap:4px;padding:6px;border-radius:14px;
  background:linear-gradient(#6a4a1a,#2a1a08) padding-box,linear-gradient(#fff2b0,#d8a028 45%,#8a5a08) border-box;border:3px solid transparent;box-shadow:inset 0 0 12px rgba(0,0,0,.8)}
.sl-lnum{flex:none;width:16px;display:flex;flex-direction:column;justify-content:space-around;align-items:center;font:900 11px/1 system-ui;color:#5a4a2a}
.sl-lnum i{font-style:normal;display:grid;place-items:center;width:15px;height:15px;border-radius:50%;background:#2a1a08}
.sl-lnum i.on{background:#ffd23a;color:#5a2a04;box-shadow:0 0 6px rgba(255,210,60,.9)}
.sl-reels{position:relative;flex:1;min-width:0}
.sl-reels canvas{position:absolute;inset:0;width:100%;height:100%;border-radius:8px}
.sl-cab.bonus .sl-win{animation:slRain 1.6s linear infinite}
@keyframes slRain{0%{box-shadow:inset 0 0 12px rgba(0,0,0,.8),0 0 18px 4px #ff4ad8}33%{box-shadow:inset 0 0 12px rgba(0,0,0,.8),0 0 18px 4px #4ad8ff}66%{box-shadow:inset 0 0 12px rgba(0,0,0,.8),0 0 18px 4px #ffe04a}100%{box-shadow:inset 0 0 12px rgba(0,0,0,.8),0 0 18px 4px #ff4ad8}}
.sl-cab.bonus .sl-head{animation:slHead .5s steps(1) infinite}
@keyframes slHead{50%{filter:brightness(1.25) saturate(1.2)}}
.sl-cab.flash::after{content:"";position:absolute;inset:-4px;border-radius:22px;pointer-events:none;animation:slFlash .12s steps(1) 10}
@keyframes slFlash{50%{background:rgba(255,255,255,.55)}}
/* 手元：BET・レバー・ストップ */
.sl-deck{flex:none;display:flex;flex-direction:column;gap:8px;padding:8px;border-radius:14px;background:linear-gradient(#1a4a5a,#0a2430);box-shadow:inset 0 2px 0 rgba(255,255,255,.15),inset 0 -6px 12px rgba(0,0,0,.4)}
.sl-row{display:flex;align-items:center;gap:8px;min-width:0}
.sl-btn{position:relative;overflow:hidden;flex:none;height:48px;padding:0 12px;border:3px solid transparent;border-radius:14px;font:900 16px system-ui,sans-serif;white-space:nowrap;cursor:pointer;-webkit-tap-highlight-color:transparent;touch-action:manipulation;transition:transform .08s,box-shadow .08s,filter .12s;box-sizing:border-box}
.sl-btn::before{content:"";position:absolute;left:6%;right:6%;top:3px;height:42%;border-radius:10px 10px 40% 40%/10px 10px 14px 14px;background:linear-gradient(rgba(255,255,255,.7),rgba(255,255,255,.06));pointer-events:none}
.sl-btn:active:not(:disabled){transform:translateY(4px);filter:brightness(1.18)}
.sl-btn:disabled{filter:saturate(.25) brightness(.9);opacity:.6;transform:translateY(3px);box-shadow:0 2px 0 rgba(0,0,0,.4)!important}
.sl-bet{color:#fff;text-shadow:0 2px 0 #6a0a06;background:radial-gradient(120% 80% at 50% 18%,#ff8a6a,#e8301c 48%,#a8140e 100%) padding-box,linear-gradient(#fff2b0,#e8b030 40%,#a06a10 75%,#ffe48a) border-box;box-shadow:0 5px 0 #5a1206,0 8px 10px rgba(0,0,0,.35)}
.sl-max{flex:1;min-width:0}
.sl-help{width:48px;padding:0;color:#5a2a04;font-size:22px;background:linear-gradient(#fff8d0,#ffd84a 42%,#f0a818 70%,#ffc838) padding-box,linear-gradient(#8a5206,#d89a20 50%,#6a3a02) border-box;box-shadow:0 5px 0 #7a4404,0 8px 12px rgba(0,0,0,.35)}
.sl-slot{flex:none;width:44px;height:30px;border-radius:8px;background:linear-gradient(#d8dde4,#8a94a0);box-shadow:inset 0 0 0 2px #5a6470;position:relative}
.sl-slot::after{content:"";position:absolute;left:8px;right:8px;top:12px;height:6px;border-radius:3px;background:#1a1a20;box-shadow:inset 0 2px 2px #000}
.sl-slot .md{position:absolute;left:12px;top:-14px;width:20px;height:20px;border-radius:50%;background:radial-gradient(circle at 38% 34%,#fff,#d8dde4 50%,#8a94a0);box-shadow:inset 0 0 0 2px #6a7480;opacity:0}
.sl-slot .md.in{animation:slIn .3s ease-in forwards}
@keyframes slIn{0%{opacity:1;transform:translateY(-10px)}80%{opacity:1;transform:translateY(12px) scaleY(.4)}100%{opacity:0;transform:translateY(14px) scaleY(.2)}}
.sl-ctl{display:flex;align-items:center;gap:10px}
/* 払い出し口と、メダルを買う */
.sl-tray{flex:none;display:flex;align-items:center;gap:8px;height:56px}
.sl-mouth{flex:none;width:78px;height:44px;border-radius:10px 10px 22px 22px;background:linear-gradient(#e8ecf0,#8a94a0);box-shadow:inset 0 0 0 2px #4a5460;position:relative;overflow:hidden}
.sl-mouth::before{content:"";position:absolute;left:10px;right:10px;top:8px;height:14px;border-radius:7px;background:#14100c;box-shadow:inset 0 3px 4px #000}
.sl-mouth i{position:absolute;bottom:4px;width:14px;height:6px;border-radius:50%;background:radial-gradient(circle at 40% 30%,#fff,#c4ccd6 50%,#6a7480);opacity:0}
.sl-mouth.pay i{animation:slDrop .35s ease-in infinite}
@keyframes slDrop{0%{opacity:1;transform:translateY(-22px)}100%{opacity:1;transform:translateY(0)}}
.sl-buy{flex:1;min-width:0;height:52px;display:flex;align-items:center;justify-content:center;gap:5px;padding:0 6px;border:3px solid transparent;border-radius:16px;color:#5a2a04;font:900 min(18px,4.6vw) system-ui,sans-serif;white-space:nowrap;overflow:hidden;cursor:pointer;text-shadow:0 1px 0 rgba(255,255,255,.75);position:relative;
  background:linear-gradient(#fff8d0,#ffd84a 42%,#f0a818 70%,#ffc838) padding-box,linear-gradient(#8a5206,#d89a20 50%,#6a3a02) border-box;box-shadow:0 5px 0 #7a4404,0 8px 12px rgba(0,0,0,.35);-webkit-tap-highlight-color:transparent;touch-action:manipulation;transition:transform .08s,filter .12s}
.sl-buy::before{content:"";position:absolute;left:6%;right:6%;top:3px;height:42%;border-radius:10px 10px 40% 40%/10px 10px 14px 14px;background:linear-gradient(rgba(255,255,255,.75),rgba(255,255,255,.08));pointer-events:none}
.sl-buy img.dc{flex:none;width:22px;height:22px}
.sl-buy:active:not(:disabled){transform:translateY(4px)}
.sl-buy:disabled{filter:saturate(.25) brightness(.92);opacity:.6}
.sl-buy.go{animation:slBuy 1s ease-in-out infinite alternate}
@keyframes slBuy{100%{box-shadow:0 5px 0 #7a4404,0 0 22px 4px rgba(255,214,60,.95)}}
.sl-say{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;padding:0 10px;border-radius:14px;background:linear-gradient(#3a1a0a,#1a0a04);color:#fff6e0;font-weight:900;font-size:min(17px,4.4vw);white-space:nowrap;overflow:hidden;pointer-events:none;opacity:0;transition:opacity .2s;z-index:3;box-shadow:inset 0 0 0 2px rgba(255,230,160,.6)}
.sl-say.on{opacity:1}.sl-say b{color:#ffd23a}.sl-say.big{background:linear-gradient(#e8308a,#8a0a4a);font-size:min(21px,5.4vw)}.sl-say.big b{color:#fff6a0;text-shadow:0 2px 0 #5a0430}
/* 払い出し表（PC は台の横、スマホは ？ で開く） */
.sl-tbl{flex:none;width:270px;align-self:center;display:none;flex-direction:column;gap:6px;padding:12px;border-radius:16px;background:#fff6e6;border:3px solid #e8a04a;box-sizing:border-box}
.sl-tbl h2{margin:0;font-size:16px;color:#c2560e;white-space:nowrap}
.sl-tr{display:flex;align-items:center;gap:6px;font-weight:900;font-size:14px;white-space:nowrap}
.sl-tr img{width:24px;height:24px;image-rendering:pixelated}.sl-tr span{flex:1}.sl-tr b{color:#c2400e}
.sl-tbl small{font-size:12px;font-weight:700;color:#7a4a1e;line-height:1.5;white-space:nowrap}
@media (min-width:900px){.sl-tbl{display:flex}.sl-help{display:none}}
.sl-pop{position:fixed;inset:0;display:none;place-items:center;background:rgba(0,0,0,.6);z-index:9}
.sl-pop.on{display:grid}.sl-pop .sl-tbl{display:flex;width:min(320px,calc(100% - 24px))}
.sl-pop button{margin-top:4px;height:44px;border:2px solid #e3b077;border-radius:12px;background:#fff;color:#7a4a1e;font:900 15px system-ui;cursor:pointer}
.sl-wait{position:fixed;inset:0;display:grid;place-items:center;background:#fff6e6;font:800 16px system-ui,sans-serif;color:#7a4a1e}
.sl-wait div{display:flex;flex-direction:column;align-items:center;gap:14px;white-space:nowrap}
/* 12/19 本人「レバーやボタンを綺麗に」「縦長すぎる」：台は本物の台に近い形のまま、画面のまん中に置く */
.sl-col{flex:0 1 500px;min-width:0;height:100%;display:flex;flex-direction:column;justify-content:center;gap:8px}
.sl-cab{flex:0 1 auto;min-height:0;width:100%;max-width:none}
.sl-win{flex:0 1 auto;aspect-ratio:6/5;min-height:140px}
.sl-topper,.sl-under{display:none}
/* 背の高いスマホ・タブレット：上にランプの看板、下に払い出しと残り */
@media (max-width:899px) and (min-height:760px){.sl-topper,.sl-under{display:flex}}
.sl-topper{flex:none;position:relative;height:54px;margin:0 22px -4px;align-items:center;justify-content:center;border-radius:40px 40px 8px 8px;overflow:hidden;
  background:linear-gradient(#ff9a3a,#e8501c 60%,#9a1a2a) padding-box,linear-gradient(#fff2b0,#d8a028 40%,#8a5a08 75%,#f0c860) border-box;border:3px solid transparent;box-shadow:0 6px 14px rgba(0,0,0,.45),inset 0 3px 0 rgba(255,255,255,.35)}
.sl-topper b{position:relative;font:900 min(20px,5.2vw) system-ui,sans-serif;color:#fff8d0;white-space:nowrap;letter-spacing:.06em;text-shadow:0 2px 0 #7a1a04,1px 0 0 #7a1a04,-1px 0 0 #7a1a04,0 -1px 0 #7a1a04,0 0 12px rgba(255,230,140,.9)}
.sl-topper .ch{position:absolute;inset:4px 10px auto;display:flex;justify-content:space-between}
.sl-topper .ch i,.sl-topper .cb i{width:8px;height:8px;border-radius:50%;background:radial-gradient(circle at 40% 35%,#fff,#ffd23a 50%,#a86a10);box-shadow:0 0 6px rgba(255,210,60,.9);animation:slChase 1.4s linear infinite}
.sl-topper .cb{position:absolute;inset:auto 10px 4px;display:flex;justify-content:space-between}
.sl-topper i:nth-child(1){animation-delay:0.000s}.sl-topper i:nth-child(2){animation-delay:-0.117s}.sl-topper i:nth-child(3){animation-delay:-0.234s}.sl-topper i:nth-child(4){animation-delay:-0.351s}.sl-topper i:nth-child(5){animation-delay:-0.468s}.sl-topper i:nth-child(6){animation-delay:-0.585s}.sl-topper i:nth-child(7){animation-delay:-0.702s}.sl-topper i:nth-child(8){animation-delay:-0.819s}.sl-topper i:nth-child(9){animation-delay:-0.936s}.sl-topper i:nth-child(10){animation-delay:-1.053s}.sl-topper i:nth-child(11){animation-delay:-1.170s}.sl-topper i:nth-child(12){animation-delay:-1.287s}
@keyframes slChase{0%,60%{opacity:.3}70%{opacity:1;transform:scale(1.25)}100%{opacity:.3}}
.sl-under{flex:none;flex-direction:column;gap:6px;padding:8px 10px;border-radius:14px;background:linear-gradient(#123a4a,#0a2430) padding-box,linear-gradient(#d8a028,#8a5a08) border-box;border:2px solid transparent;box-shadow:0 6px 14px rgba(0,0,0,.4)}
.sl-ug{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:4px 6px}
.sl-ug span{display:flex;align-items:center;gap:4px;min-width:0;color:#ffe27a;font:900 12px/1 system-ui,sans-serif;white-space:nowrap;overflow:hidden}
.sl-ug img{flex:none;width:20px;height:20px;image-rendering:pixelated}
.sl-uf{display:flex;justify-content:space-between;gap:8px;color:#c8e8f0;font:800 12px/1 system-ui,sans-serif;white-space:nowrap}
.sl-uf b{color:#fff}
/* BET・？：塔と同じ、金のふちにツヤと厚み。押すと沈んで光る */
.sl-bet{box-shadow:0 5px 0 #5a1206,0 8px 10px rgba(0,0,0,.35),inset 0 -4px 6px rgba(90,0,0,.45)}
.sl-bet:active:not(:disabled){box-shadow:0 1px 0 #5a1206,0 0 18px rgba(255,120,60,.9),inset 0 -2px 4px rgba(90,0,0,.45)}
.sl-help{box-shadow:0 5px 0 #7a4404,0 8px 12px rgba(0,0,0,.35),inset 0 -4px 6px rgba(160,80,0,.35)}
.sl-help:active{transform:translateY(4px);box-shadow:0 1px 0 #7a4404,0 0 18px rgba(255,210,60,.95)}
.sl-slot{background:linear-gradient(#ffffff,#c4ccd6 40%,#7a8490 75%,#d8dde4);box-shadow:inset 0 0 0 2px #4a5460,0 3px 0 #2a3038;transition:box-shadow .2s}
.sl-slot.ok{box-shadow:inset 0 0 0 2px #4a5460,0 3px 0 #2a3038,0 0 12px 2px rgba(120,255,120,.75)}
/* レバー：ねじ止めした金属の台、金属の軸、ツヤのある赤い玉。引くと下がって、はね返って戻る */
.sl-lever{position:relative;flex:none;width:70px;height:96px;border:none;padding:0;background:none;cursor:pointer;-webkit-tap-highlight-color:transparent;touch-action:manipulation}
.sl-lever .plate{position:absolute;left:4px;right:4px;bottom:2px;height:26px;border-radius:50%/60%;background:linear-gradient(#ffffff,#c4ccd6 35%,#7a8490 70%,#3a4450);box-shadow:0 4px 0 #1a2028,0 6px 10px rgba(0,0,0,.5),inset 0 2px 1px rgba(255,255,255,.9)}
.sl-lever .plate i{position:absolute;top:9px;width:7px;height:7px;border-radius:50%;background:radial-gradient(circle at 35% 35%,#fff,#8a94a0 60%,#3a4450);box-shadow:inset 0 0 0 1px #3a4450}
.sl-lever .plate i:first-child{left:7px}.sl-lever .plate i:last-child{right:7px}
.sl-lever .gro{position:absolute;left:50%;bottom:12px;width:16px;height:9px;margin-left:-8px;border-radius:50%;background:radial-gradient(#000,#1a1a20 60%,#4a5460);box-shadow:inset 0 2px 3px #000}
.sl-lever .arm{position:absolute;left:50%;bottom:16px;width:0;height:76px}
.sl-lever .rod{position:absolute;left:-4px;bottom:0;width:8px;height:52px;border-radius:4px 4px 2px 2px;transform-origin:50% 100%;background:linear-gradient(90deg,#3a4450,#c4ccd6 30%,#ffffff 45%,#9aa4ae 65%,#3a4450);box-shadow:0 0 0 1px rgba(0,0,0,.25)}
.sl-lever .knob{position:absolute;left:-20px;top:0;width:40px;height:40px;border-radius:50%;
  background:radial-gradient(circle at 36% 28%,#ffffff 0,#ffe0d8 6%,rgba(255,120,90,0) 22%),radial-gradient(circle at 50% 50%,#ff5a3a 0,#e0200e 45%,#9a0c06 75%,#4a0402 100%);
  box-shadow:0 5px 8px rgba(0,0,0,.55),inset 0 -6px 10px rgba(60,0,0,.6),inset 0 4px 8px rgba(255,200,180,.35)}
.sl-lever .knob::after{content:"";position:absolute;left:8px;right:8px;bottom:4px;height:8px;border-radius:50%;background:radial-gradient(rgba(255,150,120,.55),rgba(255,150,120,0))}
.sl-lever.go .knob{animation:slKnobGo 1s ease-in-out infinite alternate}
@keyframes slKnobGo{100%{box-shadow:0 5px 8px rgba(0,0,0,.55),0 0 18px 6px rgba(255,90,40,.75),inset 0 -6px 10px rgba(60,0,0,.6),inset 0 4px 8px rgba(255,200,180,.35)}}
.sl-lever.pull .rod{animation:slRod .55s cubic-bezier(.3,.7,.4,1)}
.sl-lever.pull .knob{animation:slKnob .55s cubic-bezier(.3,.7,.4,1)}
@keyframes slRod{0%{transform:none}28%,45%{transform:scaleY(.38)}75%{transform:scaleY(1.06)}100%{transform:none}}
@keyframes slKnob{0%{transform:none}28%,45%{transform:translateY(34px) scale(1.06);filter:brightness(1.2)}75%{transform:translateY(-3px)}100%{transform:none}}
.sl-lever:disabled{cursor:default}.sl-lever:disabled .knob{filter:saturate(.75) brightness(.88)}
/* ストップ：金属のふちにガラスの丸い押しボタン。回っている間は緑に光る。押すと沈む */
.sl-stops{flex:1;min-width:0;display:grid;grid-template-columns:repeat(3,1fr);gap:8px}
.sl-stop{position:relative;height:66px;border:4px solid transparent;border-radius:18px;padding:0;cursor:pointer;overflow:hidden;-webkit-tap-highlight-color:transparent;touch-action:manipulation;
  background:radial-gradient(90% 80% at 50% 35%,#2a2620,#0e0c08) padding-box,linear-gradient(#ffffff,#c4ccd6 25%,#6a7480 55%,#d8dde4 80%,#4a5460) border-box;
  box-shadow:0 5px 0 #14181c,0 8px 10px rgba(0,0,0,.45),inset 0 3px 6px rgba(0,0,0,.7);transition:transform .08s,box-shadow .08s}
.sl-stop i{position:absolute;left:50%;top:50%;width:min(46px,70%);aspect-ratio:1;transform:translate(-50%,-50%);border-radius:50%;
  background:radial-gradient(circle at 50% 60%,#4a2420,#1e0c0a 70%,#0a0404);box-shadow:inset 0 -3px 6px rgba(0,0,0,.8),0 0 0 3px #2a2620,0 0 0 4px #5a6470;transition:transform .08s}
.sl-stop i::after{content:"";position:absolute;left:20%;right:20%;top:9%;height:34%;border-radius:50%;background:linear-gradient(rgba(255,255,255,.55),rgba(255,255,255,0))}
.sl-stop.on i{background:radial-gradient(circle at 50% 60%,#d8ffd0,#6aff5a 35%,#1aa01a 72%,#0a5a0a);box-shadow:inset 0 -3px 6px rgba(0,60,0,.6),0 0 0 3px #2a2620,0 0 0 4px #5a6470,0 0 16px 5px rgba(120,255,100,.8)}
.sl-cab.bonus .sl-stop.on i{background:radial-gradient(circle at 50% 60%,#ffe0f4,#ff7ad0 35%,#c21a8a 72%,#5a0a40);box-shadow:inset 0 -3px 6px rgba(60,0,30,.6),0 0 0 3px #2a2620,0 0 0 4px #5a6470,0 0 16px 5px rgba(255,120,220,.85)}
.sl-stop.on:active{transform:translateY(4px);box-shadow:0 1px 0 #14181c,0 0 14px rgba(120,255,100,.7),inset 0 3px 6px rgba(0,0,0,.7)}
.sl-stop.on:active i{transform:translate(-50%,-50%) scale(.94);filter:brightness(1.3)}
@media (max-height:700px){.sl-deck{padding:6px;gap:6px}.sl-btn{height:44px}.sl-stop{height:58px}.sl-lever{height:84px}.sl-lever .arm{height:66px}.sl-lever .rod{height:42px}.sl-tray{height:50px}.sl-buy{height:46px}.sl-head{padding:4px 8px 6px}}
/* 横向きのスマホ：リールを左、ボタンを右に */
@media (max-height:520px) and (orientation:landscape){
  .sl-col{flex:0 1 860px}.sl-tbl{display:none!important}.sl-help{display:block}
  .sl-cab{display:grid;grid-template-columns:minmax(0,1fr) minmax(250px,40%);grid-template-rows:auto auto minmax(0,1fr) auto;grid-template-areas:"head deck" "info deck" "win deck" "win tray";gap:6px 10px;height:100%}
  .sl-head{grid-area:head;padding:2px 8px 4px}.sl-lamps{display:none}.sl-info{grid-area:info}.sl-win{grid-area:win;aspect-ratio:auto;min-height:0}.sl-deck{grid-area:deck;align-self:center}.sl-tray{grid-area:tray}
  .sl-name b{font-size:20px}.sl-name img{width:26px;height:26px}.sl-coco{width:24px;height:24px;margin-top:-12px}}
/* 12/19 本人「スロットの上の動画的な演出」：リールの上の液晶。絵は Codex で作った島の浜（images/slot/）、動きは CSS。場面は受け口の当たりに合わせて変える */
.sl-topper{display:none!important}
@media (max-width:899px) and (min-height:760px){.sl-under{display:none}}
@media (max-width:899px) and (min-height:880px){.sl-under{display:flex}}
@media (min-width:900px){.sl-col{flex-basis:600px}.sl-cab .sl-lcd{flex-shrink:1;min-height:96px}}
@media (max-height:860px){.sl-lamps{display:none}.sl-head{padding:4px 8px 6px}.sl-coco{margin-top:0;transform:translateY(-50%);width:min(28px,7vw);height:min(28px,7vw)}}
.sl-lcd{position:relative;flex:0 2 auto;aspect-ratio:16/5;min-height:58px;border-radius:12px;overflow:hidden;border:3px solid transparent;isolation:isolate;
  background:#04080c padding-box,linear-gradient(#f4f6f8,#8a94a0 40%,#3a4450 70%,#d8dde4) border-box;box-shadow:0 3px 8px rgba(0,0,0,.55),inset 0 0 0 2px #000}
.sl-lcd::after{content:"";position:absolute;inset:0;z-index:5;pointer-events:none;border-radius:9px;background:linear-gradient(115deg,rgba(255,255,255,.22) 0,rgba(255,255,255,.06) 28%,transparent 29%),linear-gradient(transparent 50%,rgba(0,0,0,.06) 50%) 0 0/100% 3px}
.sl-lcd .sc{position:absolute;inset:0;opacity:0;transition:opacity .45s;background-color:#0a1620;background-repeat:no-repeat;background-size:135% auto;background-position:0% 46%}
.sl-lcd .sc.on{opacity:1}
.sl-lcd .day{animation:slPan 30s ease-in-out infinite alternate}
.sl-lcd .fest{animation:slPan 36s ease-in-out infinite alternate}
@keyframes slPan{0%{background-position:0% 46%}100%{background-position:100% 46%}}
/* チャンス：雲が走って、ときどき稲光 */
.sl-lcd .chance{animation:slPan 9s ease-in-out infinite alternate}
.sl-lcd .chance::before{content:"";position:absolute;inset:-10% 0 40%;background:radial-gradient(40% 60% at 20% 50%,rgba(30,24,50,.75),transparent 70%),radial-gradient(35% 55% at 70% 40%,rgba(20,16,40,.7),transparent 70%),radial-gradient(30% 50% at 120% 60%,rgba(30,24,50,.7),transparent 70%);background-size:60% 100%;animation:slCloud 2.4s linear infinite}
@keyframes slCloud{0%{background-position:0 0}100%{background-position:-120% 0}}
.sl-lcd .chance::after{content:"";position:absolute;inset:0;background:#fff;opacity:0;animation:slBolt 2.8s infinite}
@keyframes slBolt{0%,62%,70%,74%,100%{opacity:0}64%{opacity:.75}72%{opacity:.45}}
/* 熱い：夕焼けにゆっくり寄って、金の光がはしる。画面が少しゆれる */
.sl-lcd .hot{background-size:cover;background-position:50% 30%;animation:slZoom 2.2s ease-in-out infinite alternate}
@keyframes slZoom{0%{transform:scale(1)}100%{transform:scale(1.14)}}
.sl-lcd .hot::after{content:"";position:absolute;inset:0;background:linear-gradient(100deg,transparent 35%,rgba(255,230,140,.55) 48%,rgba(255,255,255,.8) 50%,rgba(255,230,140,.55) 52%,transparent 65%);background-size:300% 100%;animation:slShine 1.3s linear infinite}
@keyframes slShine{0%{background-position:120% 0}100%{background-position:-20% 0}}
.sl-lcd[data-k=hot]{animation:slShake .16s steps(2) infinite}
@keyframes slShake{50%{transform:translate(1px,-1px)}}
/* ボーナス：白く光って、花火と金の粒。文字は画面の字で */
.sl-lcd .win{background-size:cover;background-position:50% 22%;animation:slZoom 3s ease-out infinite alternate}
.sl-lcd .win::before{content:"";position:absolute;inset:0;background-image:radial-gradient(2px 2px at 10% 20%,#fff6a0,transparent),radial-gradient(3px 3px at 30% 70%,#ffd23a,transparent),radial-gradient(2px 2px at 55% 30%,#fff,transparent),radial-gradient(3px 3px at 75% 60%,#ffe27a,transparent),radial-gradient(2px 2px at 90% 25%,#fff6a0,transparent);background-size:100% 60%;animation:slGlit 1.2s linear infinite}
@keyframes slGlit{0%{background-position:0 -60%}100%{background-position:0 160%}}
.sl-lcd .win::after{content:"";position:absolute;inset:0;background:#fff;animation:slFlash1 .9s ease-out both}
@keyframes slFlash1{0%{opacity:1}100%{opacity:0}}
.sl-bn{position:absolute;inset:0;z-index:4;display:none;align-items:center;justify-content:center;white-space:nowrap;font:900 min(34px,8.4vw) system-ui,sans-serif;letter-spacing:.04em;font-style:italic;
  color:#fff8c0;-webkit-text-stroke:1.5px #7a2a04;text-shadow:0 3px 0 #7a2a04,0 0 14px rgba(255,200,60,.95),0 0 30px rgba(255,120,40,.8)}
.sl-lcd[data-s=win] .sl-bn{display:flex;animation:slBn .6s cubic-bezier(.2,1.6,.4,1) both}
@keyframes slBn{0%{transform:scale(2.4);opacity:0}100%{transform:none;opacity:1}}
/* お祭りの夜：ちょうちんがゆらめく */
.sl-lcd .fest::after{content:"";position:absolute;inset:0;background:radial-gradient(60% 80% at 50% 70%,rgba(255,170,60,.28),transparent 70%);animation:slFlick 1.6s ease-in-out infinite alternate}
@keyframes slFlick{0%{opacity:.5}40%{opacity:1}60%{opacity:.7}100%{opacity:1}}
@media (max-height:520px) and (orientation:landscape){
  .sl-cab{grid-template-rows:auto auto minmax(0,1fr) auto;grid-template-areas:"head deck" "lcd deck" "win deck" "win tray"}
  .sl-lcd{grid-area:lcd;aspect-ratio:auto;height:104px;min-height:0}.sl-deck{align-self:start}}
/* 12/19 本人「1番上の帯のデザインがダサい」：画面の見出しは台と同じ濃い青に金の縁。台のいちばん上は電球の並ぶ電光看板 */
.sl-top{background:linear-gradient(#1e4656,#0c2230);border-bottom:2px solid #d8a028;box-shadow:0 1px 0 #6a4206,0 4px 10px rgba(0,0,0,.5)}
.sl-back,.sl-snd{position:relative;overflow:hidden;border:2px solid transparent;color:#fff3c8;text-shadow:0 1px 0 rgba(0,0,0,.6);
  background:linear-gradient(#2e6a7c,#123a4a 60%,#0c2a38) padding-box,linear-gradient(#fff2b0,#d8a028 40%,#8a5a08 75%,#f0c860) border-box;box-shadow:0 3px 0 #061820,0 4px 8px rgba(0,0,0,.45)}
.sl-back::before,.sl-snd::before{content:"";position:absolute;left:8%;right:8%;top:2px;height:42%;border-radius:9px 9px 40% 40%/9px 9px 10px 10px;background:linear-gradient(rgba(255,255,255,.38),rgba(255,255,255,.04));pointer-events:none}
.sl-back:active,.sl-snd:active{transform:translateY(2px);box-shadow:0 1px 0 #061820}
.sl-snd.off{color:#7a9aa4}
.sl-title{font-size:min(19px,4.8vw);letter-spacing:.06em;color:#ffe27a;text-shadow:0 2px 0 #6a3a04,1px 0 0 #6a3a04,-1px 0 0 #6a3a04,0 -1px 0 #6a3a04,0 0 10px rgba(255,196,60,.55)}
.sl-cnt{border:2px solid transparent;background:linear-gradient(#06121a,#0c2230) padding-box,linear-gradient(#fff2b0,#d8a028 45%,#8a5a08) border-box;box-shadow:inset 0 2px 4px rgba(0,0,0,.7),0 2px 4px rgba(0,0,0,.4);text-shadow:0 0 6px rgba(255,214,80,.6)}
.sl-ic{color:#ffe9b0}
.sl-head{padding:12px 40px 12px;border:3px solid transparent;
  background:radial-gradient(90% 120% at 50% 50%,#16203a,#070a14 75%) padding-box,linear-gradient(#f4f6f8,#9aa4b0 35%,#3a4450 65%,#e4e8ee) border-box;
  box-shadow:0 3px 8px rgba(0,0,0,.5),inset 0 0 0 2px #000,inset 0 0 14px rgba(0,0,0,.9)}
.sl-lamps{display:none!important}
.sl-bulb{position:absolute;left:10px;right:10px;display:flex;justify-content:space-between;pointer-events:none;z-index:4}
.sl-bulb.t{top:3px}.sl-bulb.b{bottom:3px}
.sl-bulb i{width:6px;height:6px;border-radius:50%;background:#5a4a2a;box-shadow:inset 0 0 0 1px rgba(0,0,0,.5);animation:slBulb 1.6s linear infinite}
@keyframes slBulb{0%,30%{background:radial-gradient(circle at 40% 35%,#fff,#ffd23a 55%,#c27a0a);box-shadow:0 0 6px 1px rgba(255,210,60,.95)}31%,100%{background:#5a4a2a;box-shadow:inset 0 0 0 1px rgba(0,0,0,.5)}}
${Array.from({ length: 18 }, (_, i) => `.sl-bulb.t i:nth-child(${i + 1}){animation-delay:${(-i * 0.089).toFixed(3)}s}.sl-bulb.b i:nth-child(${i + 1}){animation-delay:${(-(17 - i) * 0.089).toFixed(3)}s}`).join('')}
.sl-cab.bonus .sl-bulb i{animation-duration:.6s}
.sl-name b{color:#ffe9a8;-webkit-text-stroke:0;text-shadow:0 0 2px #fff6d0,0 0 8px rgba(255,170,40,.95),0 0 18px rgba(255,110,20,.65),0 2px 0 #6a2a04}
.sl-coco{right:12px}
.sl-say{inset:10px 10px;border-radius:6px;background:#080c18;box-shadow:none;color:#bfe6ff;text-shadow:0 0 8px rgba(120,200,255,.7)}
.sl-say b{color:#e8f6ff}
.sl-say.win{color:#ffe27a;text-shadow:0 0 6px rgba(255,200,60,.9),0 0 16px rgba(255,140,20,.6)}
.sl-say.win b{color:#fff2b0}
.sl-say.big,.sl-say.bonus{background:#080c18;font-size:min(21px,5.4vw)}
.sl-say.bonus b,.sl-say.bonus{color:transparent;background-image:linear-gradient(90deg,#ff5a8a,#ffb03a,#fff05a,#5aff8a,#5ad8ff,#b07aff,#ff5a8a);background-size:200% 100%;-webkit-background-clip:text;background-clip:text;text-shadow:none;filter:drop-shadow(0 0 6px rgba(255,255,255,.45));animation:slRb 1.2s linear infinite}
.sl-say.bonus{background-color:transparent}
.sl-say.bonus::before{content:"";position:absolute;inset:0;z-index:-1;border-radius:6px;background:#080c18}
@keyframes slRb{100%{background-position:-200% 0}}
@media (max-height:860px){.sl-head{padding:10px 36px}}
@media (max-height:520px) and (orientation:landscape){.sl-head{padding:8px 34px}}
/* 12/19 本人「もっと増やして演出」：前ぶれの種類・段（STEP）・熱さの色（青→緑→赤→金→虹）・村人のカットイン・プレミア */
.sl-lcd .ch2{animation:slPan 8s ease-in-out infinite alternate}
.sl-lcd .ch2::after{content:"";position:absolute;inset:0;background:radial-gradient(70% 90% at 50% 50%,transparent 55%,rgba(0,10,30,.55));animation:slFlick 1.2s ease-in-out infinite alternate}
.sl-lcd .pre{background-size:cover;background-position:50% 22%;animation:slZoom 2.6s ease-in-out infinite alternate}
.sl-lcd .pre::before{content:"";position:absolute;inset:0;background:linear-gradient(100deg,transparent 44%,rgba(255,255,255,.7) 50%,transparent 56%) 0 0/250% 100% no-repeat;animation:slShine 1.4s linear infinite}
.sl-lcd .pre::after{content:"";position:absolute;inset:0;background:#fff;animation:slFlash1 1.1s ease-out both}
.sl-lcd{--hc:transparent}
.sl-lcd[data-h="0"]{--hc:#3ab4ff}.sl-lcd[data-h="1"]{--hc:#3aff8a}.sl-lcd[data-h="2"]{--hc:#ff3a3a}.sl-lcd[data-h="3"]{--hc:#ffd23a}
.sl-lcd[data-h]::before{content:"";position:absolute;inset:0;z-index:6;pointer-events:none;border-radius:9px;box-shadow:inset 0 0 0 3px var(--hc),inset 0 0 16px 2px var(--hc);animation:slHc .5s ease-in-out infinite alternate}
.sl-lcd[data-h="4"]::before{box-shadow:0 0 14px 2px rgba(255,120,220,.6);border:4px solid;border-image:linear-gradient(90deg,#ff5a8a,#ffb03a,#fff05a,#5aff8a,#5ad8ff,#b07aff,#ff5a8a) 1;border-radius:0;animation:slHue 1s linear infinite}
@keyframes slHue{100%{filter:hue-rotate(360deg)}}
@keyframes slHc{0%{opacity:.55}100%{opacity:1}}
.sl-step{position:absolute;left:8px;top:7px;z-index:7;display:none;gap:4px}
.sl-lcd[data-st] .sl-step{display:flex}
.sl-step i{width:clamp(14px,3.6vw,20px);height:6px;border-radius:3px;background:rgba(0,0,0,.55);box-shadow:inset 0 0 0 1px rgba(255,255,255,.35)}
.sl-step i.on{background:var(--hc);box-shadow:0 0 6px var(--hc),inset 0 0 0 1px rgba(255,255,255,.7)}
.sl-lcd[data-h="4"] .sl-step i.on{background:linear-gradient(90deg,#ff5a8a,#fff05a,#5ad8ff)}
.sl-cap{position:absolute;left:50%;bottom:6px;z-index:7;transform:translateX(-50%);display:none;padding:1px 12px;border-radius:999px;background:rgba(4,8,16,.72);white-space:nowrap;font:900 min(16px,4.2vw)/1.35 system-ui,sans-serif;letter-spacing:.04em;color:#fff;text-shadow:0 0 6px var(--hc),0 0 12px var(--hc);box-shadow:0 0 0 2px var(--hc)}
.sl-lcd[data-h] .sl-cap:not(:empty){display:block;animation:slCap .35s cubic-bezier(.2,1.6,.4,1) both}
.sl-lcd[data-h="4"] .sl-cap{color:#fff;box-shadow:0 0 0 2px #fff,0 0 10px 2px #ff5ad8;text-shadow:0 0 6px #ff5ad8,0 0 12px #5ad8ff;animation:slCap .35s cubic-bezier(.2,1.6,.4,1) both,slHue 1s linear infinite}
@keyframes slCap{0%{transform:translateX(-50%) scale(1.8);opacity:0}100%{transform:translateX(-50%);opacity:1}}
.sl-cut{position:absolute;left:0;top:0;bottom:0;z-index:8;display:none;align-items:center;gap:6px;padding:0 12px 0 6px;max-width:92%;
  background:linear-gradient(90deg,rgba(4,8,16,.92) 60%,transparent);pointer-events:none}
.sl-cut img{height:86%;aspect-ratio:1;border-radius:10px;image-rendering:auto;box-shadow:0 0 0 3px #fff,0 0 0 5px var(--hc),0 0 14px var(--hc)}
.sl-cut b{white-space:nowrap;font:900 min(20px,5.2vw)/1 system-ui,sans-serif;color:#fff;-webkit-text-stroke:1px #000;text-shadow:0 2px 0 #000,0 0 10px var(--hc)}
.sl-lcd.cut .sl-cut{display:flex;animation:slCut 1.5s cubic-bezier(.2,1.2,.4,1) both}
@keyframes slCut{0%{transform:translateX(-105%)}14%{transform:translateX(0)}86%{transform:translateX(0);opacity:1}100%{transform:translateX(-30%);opacity:0}}
.sl-lcd.cut .sl-cap{display:none!important}
/* 12/19 本人「文字は上下左右とも真ん中・背景の帯はダサい・パチンコの立体の文字」「演出は画面全部使ってよい」「1・2・3 と払い出しは液晶の中に・液晶を縦に大きく」 */
.sl-lcd{aspect-ratio:16/7;min-height:84px}
@media (min-width:900px){.sl-cab .sl-lcd{min-height:130px}}
.sl-lcd .sl-info{position:absolute;left:0;right:0;bottom:0;z-index:7;height:26px;gap:6px;padding:0 6px;border-radius:0;background:linear-gradient(rgba(0,0,0,0),rgba(0,0,0,.78) 55%);box-shadow:none;font-size:12px}
.sl-lcd .sl-bl{gap:4px;align-items:center}
.sl-lcd .sl-bl i{width:17px;height:17px;font-size:11px;background:rgba(40,46,56,.9);color:#c8d2de;box-shadow:inset 0 0 0 1px rgba(200,215,235,.45)}
.sl-lcd .sl-bl i.on{background:radial-gradient(circle at 45% 35%,#fff2b0,#d89418 70%);color:#4a2404;box-shadow:inset 0 0 0 1px #ffe27a}
.sl-lcd .sl-bl i.sel{width:21px;height:21px;font-size:14px;background:radial-gradient(circle at 45% 35%,#fff,#ffe24a 45%,#ff8a0a);color:#3a1402;box-shadow:0 0 0 2px #fff,0 0 10px 3px #ffd23a,0 0 18px #ff9a1a;animation:slSel 1s ease-in-out infinite alternate}
@keyframes slSel{to{box-shadow:0 0 0 2px #fff,0 0 14px 5px #ffe24a,0 0 26px #ffb020}}
.sl-lcd .sl-mode{font-size:12px;text-shadow:0 1px 2px #000}
.sl-lcd .sl-pay{font-size:10px;color:#e8dcc0;text-shadow:0 1px 2px #000}
.sl-lcd .sl-pay b{min-width:30px;font-size:16px;padding:0 5px;background:rgba(20,6,2,.9)}
.sl-cap{left:0;right:0;top:14px;bottom:26px;transform:none;padding:0;border-radius:0;background:none!important;box-shadow:none!important;text-shadow:none;align-items:center;justify-content:center;animation:none!important;filter:none!important}
.sl-lcd[data-h] .sl-cap:not(:empty){display:flex}
.sl-cut{display:none!important}
.sl-bn{bottom:26px;color:inherit;-webkit-text-stroke:0;text-shadow:none;font-style:normal;animation:none}
.sl-lcd[data-s=win] .sl-bn{animation:none}
/* 立体の字：外から 黒 → 濃い色 → 白 の縁、斜め下に厚み、金属のグラデーション、光がはしる。色は熱さ（data-h）で */
[data-h="0"]{--m1:#e8f8ff;--m2:#4ab8ff;--m3:#0a4ac8;--m4:#6ad0ff;--dk:#06245e;--gl:#3ab4ff}
[data-h="1"]{--m1:#eaffe8;--m2:#4ae87a;--m3:#068a2e;--m4:#7aff9a;--dk:#04381a;--gl:#3aff8a}
[data-h="2"]{--m1:#fff0d8;--m2:#ff6a3a;--m3:#c80a06;--m4:#ff7a4a;--dk:#4a0202;--gl:#ff3a3a}
[data-h="3"]{--m1:#fffbe0;--m2:#ffd23a;--m3:#b86a04;--m4:#ffe070;--dk:#4a2a02;--gl:#ffd23a}
[data-h="4"]{--m1:#ffffff;--m2:#ffe680;--m3:#d88a08;--m4:#fff2a8;--dk:#2a0a4a;--gl:#ff7ad8}
.t3{--ts:30px;position:relative;display:inline-block;isolation:isolate;white-space:nowrap;font:italic 900 var(--ts)/1.15 system-ui,"Hiragino Sans","Yu Gothic UI",sans-serif;letter-spacing:.02em;transform:skewX(-6deg);animation:slT3 .75s cubic-bezier(.2,1,.4,1) both}
.t3::before,.t3::after{content:attr(data-t);position:absolute;left:0;top:0;font:inherit;letter-spacing:inherit;white-space:nowrap}
.t3::before{z-index:-2;color:#000;-webkit-text-stroke:calc(var(--ts) * .3) #000;text-shadow:.02em .02em 0 #000,.04em .04em 0 #000,.06em .06em 0 #000,.08em .08em 0 #000,.1em .1em 0 #000,.12em .12em 0 #000,0 0 .7em var(--gl,#fff)}
.t3::after{z-index:-1;color:var(--dk,#333);-webkit-text-stroke:calc(var(--ts) * .19) var(--dk,#333);text-shadow:.02em .02em 0 var(--dk,#333),.04em .04em 0 var(--dk,#333),.06em .06em 0 var(--dk,#333),.08em .08em 0 var(--dk,#333)}
.t3 s{position:absolute;left:0;top:0;z-index:0;text-decoration:none;color:#fff;-webkit-text-stroke:calc(var(--ts) * .09) #fff;white-space:nowrap}
.t3 i{position:relative;z-index:1;display:inline-block;font-style:inherit;color:transparent;-webkit-text-stroke:0;background:linear-gradient(180deg,var(--m1,#fff) 0 18%,var(--m2,#ccc) 40%,var(--m3,#888) 58%,var(--m3,#888) 70%,var(--m4,#ccc) 100%);-webkit-background-clip:text;background-clip:text}
[data-h="4"] .t3 i{background-image:linear-gradient(180deg,#fff27a 0 18%,#ff9a3a 40%,#ff3ac8 64%,#7a5aff 100%)}
[data-h="4"] .t3{animation:slT3 .75s cubic-bezier(.2,1,.4,1) both,slHue 1.2s linear .75s infinite}
@keyframes slT3{0%{transform:skewX(-6deg) scale(3.2);opacity:0}32%{transform:skewX(-6deg) scale(.9);opacity:1}48%{transform:skewX(-6deg) scale(1.08)}60%{transform:skewX(-6deg) translateX(-5px)}68%{transform:skewX(-6deg) translateX(5px)}76%{transform:skewX(-6deg) translateX(-3px)}84%{transform:skewX(-6deg) translateX(2px)}100%{transform:skewX(-6deg)}}
@keyframes slT3Sh{0%{background-position:160% 0,0 0}100%{background-position:-60% 0,0 0}}
.sl-lcd .t3{--ts:min(30px,7.4vw)}
.sl-bn .t3{--ts:min(38px,8.8vw)}
/* 画面全体の演出：台の上にかぶせる層。押す所はそのまま押せる（層は指を通す） */
.sl-fx{position:absolute;inset:0;z-index:60;display:none;flex-direction:column;align-items:center;justify-content:center;gap:14px;overflow:hidden;pointer-events:none}
.sl-fx.on{display:flex;animation:slFx var(--fd,1.5s) ease both}
@keyframes slFx{0%{opacity:0}7%{opacity:1}82%{opacity:1}100%{opacity:0}}
.sl-fx .bg{position:absolute;inset:0;z-index:-2;background:#04080c 50% 35%/cover no-repeat;animation:slFxZ var(--fd,1.5s) ease-out both}
.sl-fx .bg::after{content:"";position:absolute;inset:0;background:radial-gradient(75% 60% at 50% 50%,transparent 35%,rgba(0,0,0,.6)),radial-gradient(100% 100% at 50% 50%,transparent 55%,var(--gl,#000) 140%)}
@keyframes slFxZ{0%{transform:scale(1.35)}100%{transform:scale(1.04)}}
.sl-fx .fl{position:absolute;inset:0;z-index:-1;background:#fff;animation:slFlash1 .55s ease-out both}
.sl-fx .face{display:none;width:min(34vw,190px);aspect-ratio:1;border-radius:20px;box-shadow:0 0 0 4px #fff,0 0 0 8px var(--gl,#fff),0 0 34px var(--gl,#fff);animation:slFace .6s cubic-bezier(.2,1.5,.4,1) both}
.sl-fx.face-on .face{display:block}
@keyframes slFace{0%{transform:translateX(-120vw) rotate(-12deg)}100%{transform:none}}
.sl-fx .tx{position:relative;display:flex;justify-content:center;max-width:96%;overflow:hidden;padding:.3em .4em}
.sl-fx .tx::after{content:"";position:absolute;top:0;bottom:0;left:-40%;width:22%;transform:skewX(-20deg);background:linear-gradient(90deg,transparent,rgba(255,255,255,.85),transparent);mix-blend-mode:overlay;animation:slTxSh .7s .55s ease-in-out both;pointer-events:none}
@keyframes slTxSh{0%{left:-40%}100%{left:130%}}
.sl-fx .t3{--ts:min(80px,11vw)}
.sl-app.shk .sl-body{animation:slShake .1s steps(2) 8}
/* 12/19 本人「背景隠れないように…半透明」：絵は半分すける・光は screen で足す・白い光は一瞬 */
.sl-fx .bg{opacity:.42}
.sl-fx .bg::after{background:radial-gradient(70% 55% at 50% 50%,transparent 40%,rgba(0,0,0,.35))}
.sl-fx::before{content:"";position:absolute;inset:0;z-index:-1;background:radial-gradient(55% 32% at 50% 50%,var(--gl,#fff),transparent 72%),linear-gradient(transparent 0 30%,rgba(255,255,255,.12) 50%,transparent 70%);mix-blend-mode:screen;opacity:.6;pointer-events:none}
.sl-fx .fl{opacity:0;mix-blend-mode:screen;animation:slFl2 .28s ease-out both}
@keyframes slFl2{0%{opacity:.55}100%{opacity:0}}
.sl-fx .face{opacity:.95}
/* パチンコ風の字：極太・斜め・メッキ・何重の縁・外の光・1 文字ずつ叩きつける */
.sl-fx .w{position:relative;display:inline-flex;align-items:center;transform:skewX(-10deg) rotate(-4deg)}
.sl-fx .w .t3{transform:none;animation:slSlam .38s cubic-bezier(.2,1.4,.4,1) calc(var(--i) * .08s) both;filter:drop-shadow(0 0 .18em var(--gl,#fff)) drop-shadow(0 0 .45em var(--gl,#fff))}
@keyframes slSlam{0%{transform:scale(2.8) translateY(-.4em);opacity:0}45%{transform:scale(.88);opacity:1}70%{transform:scale(1.07)}100%{transform:scale(1)}}
.sl-fx .t3 s{-webkit-text-stroke:calc(var(--ts) * .13) #fff}
.sl-fx .t3::after{-webkit-text-stroke:calc(var(--ts) * .24) var(--dk,#333)}
.sl-fx .t3::before{-webkit-text-stroke:calc(var(--ts) * .36) #000}
.sl-fx .t3 i{-webkit-text-stroke:calc(var(--ts) * .035) var(--m3,#888)}
.sl-fx[data-h="2"] .t3 i,.sl-fx[data-h="3"] .t3 i{background-image:linear-gradient(180deg,#fff 0 14%,#fff27a 26%,#ffb020 42%,#e0200a 60%,#8a0a04 74%,#ff9a2a 100%);-webkit-text-stroke-color:#b01206}
.sl-fx[data-h="2"],.sl-fx[data-h="3"]{--dk:#3a0400;--gl:#ff7a1a}
/* 字のまわりの炎のゆらぎと火花 */
.sl-fx .w::before{content:"";position:absolute;left:-6%;right:-6%;top:-28%;bottom:-24%;z-index:-1;border-radius:50%;background:radial-gradient(50% 60% at 50% 60%,var(--gl,#fff),transparent 70%);filter:blur(10px);opacity:.55;mix-blend-mode:screen;animation:slAura .18s ease-in-out infinite alternate}
.sl-fx[data-h="2"] .w::before,.sl-fx[data-h="3"] .w::before{background:radial-gradient(40% 70% at 30% 70%,#ffcf3a,transparent 70%),radial-gradient(40% 80% at 70% 65%,#ff4a0a,transparent 70%),radial-gradient(60% 50% at 50% 80%,#ff8a1a,transparent 75%);opacity:.75}
@keyframes slAura{0%{transform:scaleY(.94) translateY(2%)}100%{transform:scaleY(1.06) translateY(-3%)}}
.sl-fx .sp{position:absolute;left:50%;top:50%;width:6px;height:6px;margin:-3px;border-radius:50%;background:#fff;box-shadow:0 0 6px 2px var(--gl,#fff);opacity:0;animation:slSp .7s ease-out calc(.25s + var(--d)) both;pointer-events:none}
@keyframes slSp{0%{opacity:1;transform:translate(0,0) scale(1)}100%{opacity:0;transform:translate(var(--x),var(--y)) scale(.3)}}
/* 4 文字を左上から右下へ「タン・タン・タン・タン」 */
.sl-fx .st{--ts:min(21vw,110px);position:relative;width:calc(var(--ts) * 3.9);height:calc(var(--ts) * 3.05);max-width:96vw}
.sl-fx .st .t3{position:absolute;left:calc(var(--i) * var(--ts) * .93);top:calc(var(--i) * var(--ts) * .62);transform:skewX(-8deg);animation:slTan .3s cubic-bezier(.2,1.5,.4,1) calc(var(--i) * .24s) both;filter:drop-shadow(0 0 .15em var(--gl,#fff)) drop-shadow(0 0 .4em var(--gl,#fff))}
@keyframes slTan{0%{transform:skewX(-8deg) scale(3);opacity:0}55%{transform:skewX(-8deg) scale(.9);opacity:1}100%{transform:skewX(-8deg) scale(1)}}
.sl-fx .st.end .t3{animation:slTan .3s cubic-bezier(.2,1.5,.4,1) calc(var(--i) * .24s) both,slGlow .5s ease-out both}
@keyframes slGlow{0%{filter:brightness(2.4) drop-shadow(0 0 .4em #fff) drop-shadow(0 0 .9em var(--gl,#fff))}100%{filter:drop-shadow(0 0 .15em var(--gl,#fff)) drop-shadow(0 0 .4em var(--gl,#fff))}}
.sl-fx[data-h="4"] .st .t3{animation:slTan .3s cubic-bezier(.2,1.5,.4,1) calc(var(--i) * .24s) both,slHue 1.2s linear 1s infinite}
.sl-app.tap .sl-body{animation:slShake .06s steps(2) 3}
.sl-fx .tx{overflow:visible}.sl-fx .tx::after{display:none}
.sl-fx .st .t3{--ts:inherit}
/* 12/19 本人「文字の背景が文字に重なって読めない」：字はいちばん前。炎・火花・光は字の後ろ。字の真後ろにうすい暗いにじみ */
.sl-fx .tx{z-index:5;isolation:isolate}
.sl-fx .tx::before{content:"";position:absolute;left:-6%;right:-6%;top:-10%;bottom:-10%;z-index:-3;border-radius:50%;background:radial-gradient(closest-side,rgba(0,0,0,.66),rgba(0,0,0,.42) 62%,transparent);filter:blur(8px);pointer-events:none}
.sl-fx .w::before{z-index:-2;opacity:.4}
.sl-fx[data-h="2"] .w::before,.sl-fx[data-h="3"] .w::before{opacity:.45}
.sl-fx .sp{z-index:-1}
.sl-fx .w .t3,.sl-fx .st .t3{filter:drop-shadow(0 .04em .05em #000) drop-shadow(0 0 .12em rgba(0,0,0,.8)) drop-shadow(0 0 .32em var(--gl,#fff))}
.sl-fx .t3::before{-webkit-text-stroke-width:calc(var(--ts) * .4)}
.sl-fx .t3 s{-webkit-text-stroke-width:calc(var(--ts) * .14)}
.sl-fx .st.end .t3,.sl-fx[data-h] .st.end .t3{animation:slTan .3s cubic-bezier(.2,1.5,.4,1) calc(var(--i) * .24s) both,slGlow2 .5s ease-out both}
@keyframes slGlow2{0%{filter:brightness(1.8) drop-shadow(0 0 .12em #000) drop-shadow(0 0 .5em #fff)}100%{filter:drop-shadow(0 .04em .05em #000) drop-shadow(0 0 .12em rgba(0,0,0,.8)) drop-shadow(0 0 .32em var(--gl,#fff))}}
.sl-fx[data-h="4"] .st .t3,.sl-fx[data-h="4"] .w .t3{animation-name:slTan;animation-iteration-count:1}
/* 4 文字の突入（12/19 本人「左上・右上・左下・右下とダンダンダンダン。真ん中を奥に、左右を手前に、ちょっと斜め」）：2×2 の田の字。左の列は右へ、右の列は左へ向けて外側を手前に */
.sl-app .sl-fx .st.q4{--ts:min(29vw,150px);width:calc(var(--ts) * 2.35);height:calc(var(--ts) * 2.45);max-width:96vw;perspective:calc(var(--ts) * 5);transform-style:preserve-3d}
.sl-app .sl-fx .st.q4 .t3{position:absolute;left:var(--x);top:var(--y);transform:var(--tf);transform-origin:50% 50%;animation:slQ4 .3s cubic-bezier(.2,1.5,.4,1) calc(var(--i) * .24s) both}
.sl-app .sl-fx .st.q4 .t3:nth-child(1){--x:0px;--y:0px;--tf:rotateY(26deg) rotateZ(-6deg)}
.sl-app .sl-fx .st.q4 .t3:nth-child(2){--x:calc(var(--ts) * 1.2);--y:calc(var(--ts) * .04);--tf:rotateY(-26deg) rotateZ(6deg)}
.sl-app .sl-fx .st.q4 .t3:nth-child(3){--x:calc(var(--ts) * .04);--y:calc(var(--ts) * 1.22);--tf:rotateY(26deg) rotateZ(-6deg)}
.sl-app .sl-fx .st.q4 .t3:nth-child(4){--x:calc(var(--ts) * 1.22);--y:calc(var(--ts) * 1.26);--tf:rotateY(-26deg) rotateZ(6deg)}
@keyframes slQ4{0%{transform:var(--tf) translateZ(calc(var(--ts) * 2)) scale(1.6);opacity:0}55%{transform:var(--tf) scale(.9);opacity:1}100%{transform:var(--tf) scale(1)}}
.sl-app .sl-fx .st.q4.end .t3,.sl-app .sl-fx[data-h] .st.q4.end .t3{animation:slQ4 .3s cubic-bezier(.2,1.5,.4,1) calc(var(--i) * .24s) both,slGlow2 .5s ease-out both}
.sl-app .sl-fx[data-h="4"] .st.q4 .t3{animation:slQ4 .3s cubic-bezier(.2,1.5,.4,1) calc(var(--i) * .24s) both,slHue 1.2s linear 1s infinite}
/* ストップ（12/19 本人「ボタンの周りの枠はいらない。ボタンだけ」）：四角い台座をなくし、丸いボタンだけ */
.sl-app .sl-stop{border:none;border-radius:50%;background:none;box-shadow:none;overflow:visible}
.sl-app .sl-stop i{width:min(58px,92%,100%);max-height:100%;width:auto;height:min(58px,100%);aspect-ratio:1}
.sl-app .sl-stop.on:active{box-shadow:none}
.sl-fx[data-h="4"] .w .t3{animation:slSlam .38s cubic-bezier(.2,1.4,.4,1) calc(var(--i) * .08s) both}
.sl-fx[data-h="4"] .t3 i{animation:slHue 1.2s linear 1s infinite}
.sl-cap{isolation:isolate}
.sl-cap::before{content:"";position:absolute;left:8%;right:8%;top:8%;bottom:8%;z-index:-1;border-radius:50%;background:radial-gradient(closest-side,rgba(0,0,0,.6),rgba(0,0,0,.3) 65%,transparent);filter:blur(6px)}
.sl-lcd .t3,.sl-bn .t3{filter:drop-shadow(0 0 .1em rgba(0,0,0,.85))}
/* 確変（島ラッシュ）の間：台の枠と液晶が赤と金に光る・残りの回数は液晶の下 */
.sl-cab.rush{box-shadow:0 0 0 3px #ffd23a,0 0 0 6px #c80a06,0 0 26px 6px rgba(255,80,20,.75);animation:slRush 1.1s ease-in-out infinite alternate}
@keyframes slRush{to{box-shadow:0 0 0 3px #fff27a,0 0 0 6px #ff3a1a,0 0 40px 12px rgba(255,170,40,.85)}}
.sl-cab.rush .sl-lcd{box-shadow:0 0 0 3px #ffd23a,0 0 0 5px #a80a04,0 0 16px 4px rgba(255,90,20,.8)}
.sl-cab.rush .sl-lcd::after{content:"";position:absolute;inset:0;z-index:6;pointer-events:none;background:linear-gradient(180deg,rgba(255,60,20,.22),transparent 40%,transparent 70%,rgba(255,180,40,.25))}
.sl-cab.rush .sl-bulb i{animation-duration:.45s}
.sl-mode.rush{color:#ffe24a;text-shadow:0 0 6px #ff3a0a,0 1px 2px #000;font-weight:900}
`;

// 液晶の場面の一覧：名前 → 動きの種類（day・chance・ch2・hot・pre・win・fest）。day 以外の絵は、使う時に読みこむ
const LCD_KIND = { day: 'day', win: 'win' };
for (const n of R.LCD_SC.chance) LCD_KIND[n] = n === 'chance' ? 'chance' : 'ch2';
for (const n of R.LCD_SC.hot) LCD_KIND[n] = 'hot';
for (const n of R.LCD_SC.premium) LCD_KIND[n] = 'pre';
for (const n of [...R.LCD_SC.big, ...R.LCD_SC.reg]) LCD_KIND[n] = 'fest';
const LCD_HTML = Object.entries(LCD_KIND).map(([n, k]) => n === 'day' ? '<i class="sc day on" data-n="day" style="background-image:url(images/slot/day.webp)"></i>' : `<i class="sc ${k}" data-n="${n}" data-src="images/slot/${n}.webp"></i>`).join('');
const LCD_FACE = (i) => `images/slot/face${i + 1}.webp`;
const t3 = (t) => `<b class="t3" data-t="${t}"><s>${t}</s><i>${t}</i></b>`; // 立体の字（字は手元の決まった言葉だけ）

export function showLocked(root) {
  const st = document.createElement('style'); st.textContent = CSS + BRUSH_CSS + AUTO_CSS; setTimeout(() => brushPreload(['大当確定', '島祭突入', '入江突入', '激熱確定', '確変突入']), 1200); document.head.append(st);
  root.innerHTML = `<div class="sl-wait"><div><span>スロットは準備中です</span><a class="sl-back" href="play?tab=arcade">${BACK}<span>遊ぶへ</span></a></div></div>`;
}

const PAYROWS = (pay, games) => [['r7', 'r7', 'r7', `${pay.big} 枚＋ボーナス ${games.big} 回`, 'BIG'], ['b7', 'b7', 'b7', `${pay.big} 枚＋ボーナス ${games.big} 回`, 'BIG'], ['bar', 'bar', 'bar', `${pay.reg} 枚＋ボーナス ${games.reg} 回`, 'REG'],
  ['sui', 'sui', 'sui', `${pay.sui} 枚`], ['bel', 'bel', 'bel', `${pay.bel} 枚`], ['bud', 'bud', 'bud', `${pay.bud} 枚`], ['che', null, null, `${pay.che} 枚`], ['rpl', 'rpl', 'rpl', 'もう 1 回ただ']];

export function openSlot(root, opts = {}) {
  const st = document.createElement('style'); st.textContent = CSS + BRUSH_CSS + AUTO_CSS; setTimeout(() => brushPreload(['大当確定', '島祭突入', '入江突入', '激熱確定', '確変突入']), 1200); document.head.append(st);
  const live = typeof opts.backend === 'function', info = opts.info || {};
  const S = R.slotCfg({ pay: info.pay, games: info.games, rush: { games: info.rushG } }), BUY = { coin: 100, medal: 10, ...(info.buy || {}) };
  const tbl = () => `<h2>払い出し（1 枚あたり）</h2>${PAYROWS(S.pay, S.games).map(([a, b, c, t]) => `<div class="sl-tr">${[a, b, c].map((k) => (k ? `<img src="${sprURL(k, 2)}" alt="${R.NAME[k]}">` : '<img alt="" style="visibility:hidden">')).join('')}<span>${a === 'che' ? '左だけ' : ''}</span><b>${t}</b></div>`).join('')}<small>払い出し＝表の数 × かけた枚数</small><small>1 枚＝中段・2 枚＝横 3 本・3 枚＝斜めも</small>`;
  root.innerHTML = `<div class="sl-app">
  <div class="sl-fx" aria-hidden="true"><i class="bg"></i><i class="fl"></i><img class="face" alt=""><span class="tx"></span></div><div class="sl-top"><a class="sl-back" href="play?tab=arcade">${BACK}<span>もどる</span></a><b class="sl-title">島スロット</b><button type="button" class="sl-snd" aria-label="音"></button><button type="button" class="sl-snd sl-help" aria-label="払い出しの表">？</button><div class="sl-wal"><span class="sl-cnt" aria-label="持っているメダル"><i></i><span>0</span></span><span class="sl-ic" aria-label="持っている島コイン">${IC_COIN}島コイン <span>0</span></span></div></div>
  <div class="sl-body"><div class="sl-col"><div class="sl-topper" aria-hidden="true"><span class="ch">${'<i></i>'.repeat(12)}</span><b>7 をそろえて BIG!</b><span class="cb">${'<i></i>'.repeat(12)}</span></div><div class="sl-cab">
    <div class="sl-head"><div class="sl-lamps">${'<i></i>'.repeat(11)}</div><span class="sl-bulb t" aria-hidden="true">${'<i></i>'.repeat(18)}</span><span class="sl-bulb b" aria-hidden="true">${'<i></i>'.repeat(18)}</span><div class="sl-name"><img src="${sprURL('r7', 3)}" alt=""><b>ヤシの実セブン</b><img src="${sprURL('b7', 3)}" alt=""></div><span class="sl-coco" aria-hidden="true"></span><div class="sl-say" role="status" aria-live="polite"></div></div>
    <div class="sl-lcd" data-s="day" data-k="day" aria-hidden="true">${LCD_HTML}<span class="sl-step"><i></i><i></i><i></i><i></i></span><b class="sl-cap"></b><span class="sl-cut"><img alt=""><b></b></span><b class="sl-bn"></b><div class="sl-info"><span class="sl-bl"><i>1</i><i>2</i><i>3</i></span><span class="sl-mode"></span><span class="sl-pay">払い出し<b>0</b></span></div></div>
    <div class="sl-win"><div class="sl-lnum"><i data-l="1">2</i><i data-l="0">1</i><i data-l="2">3</i></div><div class="sl-reels"><canvas></canvas></div><div class="sl-lnum"><i data-l="3">4</i><i data-l="-1" style="visibility:hidden"></i><i data-l="4">5</i></div></div>
    <div class="sl-deck">
      <div class="sl-row"><button type="button" class="sl-btn sl-bet sl-1">1 BET</button><span class="sl-slot" aria-hidden="true"><i class="md"></i></span><button type="button" class="sl-btn sl-bet sl-max">MAX BET</button>${AUTO_BTN}</div>
      <div class="sl-ctl"><button type="button" class="sl-lever" aria-label="レバー"><span class="plate"><i></i><i></i></span><span class="gro"></span><span class="arm"><span class="rod"></span><span class="knob"></span></span></button><div class="sl-stops">${[0, 1, 2].map((i) => `<button type="button" class="sl-stop" data-r="${i}" aria-label="ストップ ${i + 1}"><i></i></button>`).join('')}</div></div>
    </div>
    <div class="sl-tray"><span class="sl-mouth" aria-hidden="true"><i style="left:22px"></i><i style="left:40px;animation-delay:.12s"></i><i style="left:31px;animation-delay:.22s"></i></span><button type="button" class="sl-buy">${IC_COIN}<span>島コイン${BUY.coin}でメダル${BUY.medal}</span></button></div>
  </div><div class="sl-under"><div class="sl-ug">${[['r7', S.pay.big + '＋BIG'], ['bar', S.pay.reg + '＋REG'], ['sui', S.pay.sui + ' 枚'], ['bel', S.pay.bel + ' 枚'], ['bud', S.pay.bud + ' 枚'], ['che', S.pay.che + ' 枚'], ['rpl', 'ただ 1 回'], ['b7', S.pay.big + '＋BIG']].map(([k, t]) => `<span><img src="${sprURL(k, 2)}" alt="${R.NAME[k]}">${t}</span>`).join('')}</div><div class="sl-uf"><span>メダル <b class="sl-un">0</b> 枚</span><span>きょう残り <b class="sl-ul">0</b> 回</span></div></div></div><aside class="sl-tbl">${tbl()}</aside></div>
  <div class="sl-pop"><div class="sl-tbl">${tbl()}<button type="button">とじる</button></div></div></div>`;
  const $ = (s) => root.querySelector(s), $$ = (s) => [...root.querySelectorAll(s)];
  const cab = $('.sl-cab'), cv = $('.sl-reels canvas'), g = cv.getContext('2d'), cntN = $('.sl-cnt span'), icN = $('.sl-ic span'), sayEl = $('.sl-say'), modeEl = $('.sl-mode'), payEl = $('.sl-pay b'), coco = $('.sl-coco');
  const lever = $('.sl-lever'), stops = $$('.sl-stop'), bet1 = $('.sl-1'), betMax = $('.sl-max'), buyBtn = $('.sl-buy'), sndBtn = $('.sl-snd'), pop = $('.sl-pop'), mouth = $('.sl-mouth'), blI = $$('.sl-bl i'), lnI = $$('.sl-lnum i');
  const drawSnd = () => { const on = soundOn(); sndBtn.innerHTML = SPK(on); sndBtn.classList.toggle('off', !on); };
  sndBtn.onclick = () => { setSound(!soundOn()); drawSnd(); if (!soundOn()) loopStop(); bgmSync(); }; drawSnd();
  // BGM（js/slot/bgm.js）：ふだん・確変とボーナス中・継続バトルで変える。音のオン・オフに従う。効果音より小さめ
  let bgm = null, battleOn = false;
  const bgmSync = () => {
    if (!soundOn()) { if (bgm) bgm.stop(); return; }
    const o = sndOut(); if (!o) return;
    if (!bgm) { bgm = createBgm(o.ctx, o.master); bgm.setVolume(0.45); }
    bgm.play(battleOn ? 'battle' : st0.bg > 0 || st0.ru > 0 ? 'rush' : 'normal');
  };
  $('.sl-help').onclick = () => pop.classList.add('on'); pop.querySelector('button').onclick = () => pop.classList.remove('on'); pop.onclick = (e) => { if (e.target === pop) pop.classList.remove('on'); };

  // ---------- 持ち物と状態 ----------
  let W = { n: live ? Math.max(0, Math.floor(Number(info.medals) || 0)) : 100, c: live ? Math.max(0, Math.floor(Number(opts.coin) || 0)) : 10000 };
  let st0 = { bg: info.bg || 0, bk: info.bk || '', rp: info.rp || 0, ru: info.ru || 0 }, demoKr = 0, forceKr = null, left = Number.isFinite(info.left) ? info.left : S.perDay;
  let bet = 0, lastBet = 3, phase = 'idle', res = null, pending = false, buying = false, forceFlag = null, lastPay = 0;
  // リール：x＝中段の帯の番号（小数。へっていく＝絵は下へ流れる）
  const RL = [0, 1, 2].map((i) => ({ x: [3, 9, 14][i], v: 0, spin: false, tgt: null, stop: null, bounce: 0 }));
  const SPEED = 22; // こま/秒
  // 液晶の場面（day・chance・hot・win・fest）。day 以外の絵は、はじめて BET した時に読みこむ
  let lcdS = 'day', lcdLoaded = false, lcdTm = 0, bonusSc = '', plan = null, planI = -1, planTm = 0;
  const lcdEl = $('.sl-lcd');
  const lcdBase = () => (st0.bg > 0 ? (bonusSc || (bonusSc = R.lcdBonusScene(st0.bk, Math.random))) : 'day');
  const scEl = (k) => lcdEl.querySelector(`.sc[data-n="${k}"]`);
  const lcdWarm = (k) => { const e = scEl(k); if (e && e.dataset.src && !e.style.backgroundImage) e.style.backgroundImage = `url(${e.dataset.src})`; }; // 使う時に読みこむ（ブラウザがキャッシュする）
  const setLcd = (k) => { if (!scEl(k)) k = 'day'; lcdWarm(k); lcdS = k; lcdEl.dataset.s = k; lcdEl.dataset.k = LCD_KIND[k] || ''; for (const e of lcdEl.querySelectorAll('.sc')) e.classList.toggle('on', e.dataset.n === k); };
  const lcdLoad = () => { if (lcdLoaded) return; lcdLoaded = true; for (let i = 0; i < R.LCD_FACES; i++) new Image().src = LCD_FACE(i); }; // 村人の顔は小さいので先に
  // 段・熱さの色・ひとこと・カットイン（h＝0 青〜4 虹、st＝今の段、n＝段の数）
  const lcdHud = (h, st, n, cap, cut) => {
    if (h == null) { delete lcdEl.dataset.h; delete lcdEl.dataset.st; lcdEl.classList.remove('cut'); $('.sl-cap').innerHTML = ''; return; }
    lcdEl.dataset.h = String(h); lcdEl.dataset.st = String(st);
    lcdEl.querySelectorAll('.sl-step i').forEach((e, i) => { e.style.display = i < Math.max(n, st) ? '' : 'none'; e.classList.toggle('on', i < st); });
    $('.sl-cap').innerHTML = cap ? t3(cap) : '';
    if (false) { lcdEl.querySelector('.sl-cut img').src = LCD_FACE(cut); lcdEl.querySelector('.sl-cut b').textContent = cap || 'くるか!?'; lcdEl.classList.remove('cut'); void lcdEl.offsetWidth; lcdEl.classList.add('cut'); setTimeout(() => lcdEl.classList.remove('cut'), 1500); }
  };
  const STEP_CAP = ['', 'チャンス!', 'まだまだ!', 'さらに!'];
  // 画面全体の演出（sc＝絵、h＝熱さの色、tx＝立体の字、face＝村人の顔 -1 はなし、sec＝長さ）
  const fxEl = root.querySelector('.sl-fx'); let fxTm = 0;
  let stairEnd = 0;
  const fx = (sc, h, tx, face = -1, sec = 1.5, stair = false, force = false) => {
    if (!stair && !force && Date.now() < stairEnd) return; // 階段の字・バトルを出している間は、ほかの演出でかぶせない
    if (stair || force) stairEnd = Math.max(stairEnd, Date.now() + sec * 1000);
    const e = sc.startsWith('images/') ? null : scEl(sc), src = sc.startsWith('images/') ? sc : e && (e.dataset.src || 'images/slot/day.webp');
    fxEl.classList.remove('on', 'face-on'); void fxEl.offsetWidth;
    fxEl.dataset.h = String(h); fxEl.style.setProperty('--fd', sec + 's');
    fxEl.querySelector('.bg').style.backgroundImage = src ? `url(${src})` : '';
    if (face >= 0) { fxEl.querySelector('.face').src = LCD_FACE(face); fxEl.classList.add('face-on'); }
    const cs = [...(tx || '')], txEl = fxEl.querySelector('.tx'), ts = 'min(104px,' + Math.min(17, 80 / Math.max(4, cs.length)).toFixed(1) + 'vw)'; // 字の数で大きさを決めて、はみ出さない
    const sp = (n) => Array.from({ length: n }, (_, i) => { const a = i / n * 6.283, r = 70 + (i % 3) * 30; return `<i class="sp" style="--x:${Math.round(Math.cos(a) * r * 1.6)}px;--y:${Math.round(Math.sin(a) * r)}px;--d:${(i % 4) * 0.05}s"></i>`; }).join(''); // 火花
    for (const x of fxEl.querySelectorAll('.bq-ray,.bq-sp')) x.remove();
    const bw = stair ? brushWord(tx) : null; // 毛筆の字（赤い面・金のふち・厚み）。絵がまだなら立体の字
    if (stair && bw) { txEl.innerHTML = `<span class="st q4 bq">${bw.map((u, i) => `<b class="t3" style="--i:${i}"><img src="${u}" alt="${cs[i]}"></b>`).join('')}</span>`; txEl.insertAdjacentHTML('beforebegin', brushBack()); }
    else if (stair) txEl.innerHTML = `<span class="st q4">${cs.map((c, i) => t3(c).replace('class="t3"', `class="t3" style="--i:${i}"`)).join('')}</span>`;
    else txEl.innerHTML = tx ? `<span class="w">${cs.map((c, i) => t3(c).replace('class="t3"', `class="t3" style="--i:${i};--ts:${ts}"`)).join('')}${sp(14)}</span>` : '';
    fxEl.classList.add('on'); const app = root.querySelector('.sl-app'); if (app && h >= 2) { app.classList.remove('shk'); void app.offsetWidth; app.classList.add('shk'); }
    clearTimeout(fxTm); fxTm = setTimeout(() => { fxEl.classList.remove('on', 'face-on'); if (app) app.classList.remove('shk'); }, sec * 1000 + 50);
    for (const t of stTm) clearTimeout(t); stTm = [];
    if (stair && app) { // 1 文字ごとに「タン」：音と小さな揺れ。最後に全体が光る
      app.classList.remove('shk');
      cs.forEach((_, i) => stTm.push(setTimeout(() => { snd('C_Shutter_Bass', { vol: 0.7, rate: 1 + i * 0.06 }); app.classList.remove('tap'); void app.offsetWidth; app.classList.add('tap'); }, i * 240 + 90)));
      stTm.push(setTimeout(() => { fxEl.querySelector('.st')?.classList.add('end'); snd('F01_LockOn', { vol: 0.5 }); }, cs.length * 240 + 120));
    }
  };
  let stTm = [];
  const stair = (word, h, sc) => fx(sc, h, word, -1, 2.8, true); // 4 文字の階段（大当確定・島祭突入・入江突入・激熱確定・確変突入）
  // 継続バトル（12/19 本人「パチンコとかにあるミニゲーム的な映像…継続みたいな感じで」）：BIG が終わった時、確変に入るか（受け口が決めた win）を約 7 秒の対決で見せる。
  //   すもう（カメ）・ヤシの実の投げ合い・カヌー競争のどれか。勝ちのうち 3 割は、いったん負けに見せてからの逆転
  const BATTLES = ['sumo', 'nut', 'boat'], BT_CAP = { sumo: 'すもう対決!', nut: 'ヤシの実合戦!', boat: 'カヌー競争!' };
  let btTm = [];
  const battle = (win, kind) => {
    for (const t of btTm) clearTimeout(t); btTm = []; battleOn = true; bgmSync();
    const k = kind || BATTLES[Math.floor(Math.random() * BATTLES.length)], img = (p) => `images/slot/bt_${p}_${k}.webp`, rev = win && Math.random() < 0.3;
    for (const p of ['v', 'w', 'l']) { const im = new Image(); im.src = img(p); } // 先に読みこむ
    const at = (ms, f) => btTm.push(setTimeout(f, ms));
    at(0, () => { fx(img('v'), 2, BT_CAP[k], -1, 3.6, false, true); snd('F02_Rush', { vol: 0.6 }); });
    at(2300, () => { fxEl.querySelector('.tx').innerHTML = `<span class="w">${[...'どっちだ…!?'].map((c, i) => t3(c).replace('class="t3"', `class="t3" style="--i:${i};--ts:min(80px,11vw)"`)).join('')}</span>`; fxEl.dataset.h = '3'; snd('F03_Overheat', { vol: 0.5 }); });
    if (rev) { at(3700, () => { fx(img('l'), 0, 'あぁ…', -1, 1.3, false, true); snd('B_PowerDown_Bass', { vol: 0.5 }); }); at(5000, () => { fx(img('w'), 4, '逆転!!', -1, 1.2, false, true); snd('F01_LockOn', { vol: 0.7 }); }); }
    const t2 = rev ? 6200 : 3700;
    at(t2 + 3200, () => { battleOn = false; bgmSync(); });
    if (win) at(t2, () => { stair('継続!!', 4, img('w')); snd('F05_Jackpot', { vol: 0.6, at: 1.1 }); at(3000, () => { stair('確変突入', 3, 'h_volcano'); say('<b>島ラッシュ突入!</b> ' + (st0.ru || S.rush.games) + ' 回', 3, 'bonus'); }); });
    else at(t2, () => { fx(img('l'), 0, '終了…', -1, 3, false, true); snd('B_PowerDown_Bass', { vol: 0.6 }); say('ざんねん… また BIG をねらおう', 3); });
  };
  function planStep() { // 次の段へ（レバーのあと・リールを止めるたび・少し時間がたつたび）
    if (!plan || phase !== 'spin' || planI >= plan.steps - 1) return;
    planI++; const p = plan.seq[planI], last = planI === plan.steps - 1;
    setLcd(p.sc); lcdHud(p.h, planI + 1, plan.steps, last ? plan.line : STEP_CAP[Math.min(planI, 3)] || plan.line, last ? plan.cut : -1);
    snd(p.h >= 4 ? 'F04_Rainbow' : p.h === 3 ? 'F02_Rush' : p.h === 2 ? 'F03_Overheat' : 'B05_Pin', { vol: 0.6, rate: p.h < 2 ? 1 + planI * 0.08 : 1 });
    if (last && plan.cut >= 0) setTimeout(() => snd('F01_LockOn', { vol: 0.5 }), 120);
    if (last && plan.pre) stair('激熱確定', 3, p.sc); // プレミアは 4 文字の階段
    else if (p.h >= 2 || (last && plan.cut >= 0)) fx(p.sc, p.h, last ? plan.line : STEP_CAP[Math.min(planI, 3)] || plan.line, last ? plan.cut : -1, last ? 1.6 : 1.2); // 熱い・カットイン・プレミアは画面いっぱい
    clearTimeout(planTm); if (!last) planTm = setTimeout(planStep, 900);
  }
  let sayT = 0; const say = (h, sec = 2.4, big = false) => { sayEl.innerHTML = h; sayEl.classList.add('on'); sayEl.classList.toggle('win', big === true); sayEl.classList.toggle('bonus', big === 'bonus'); sayT = sec; };

  // ---------- 描く ----------
  let cw = 0, chh = 0, dpr = 1, winLines = [], winT = 0;
  function fit() { const r = cv.getBoundingClientRect(); dpr = Math.min(2, devicePixelRatio || 1); cw = Math.max(1, Math.round(r.width * dpr)); chh = Math.max(1, Math.round(r.height * dpr)); cv.width = cw; cv.height = chh; }
  new ResizeObserver(fit).observe(cv); fit();
  function draw() {
    g.imageSmoothingEnabled = false;
    const gap = Math.round(4 * dpr), rw = (cw - gap * 2) / 3, ch = chh / 3;
    g.fillStyle = '#140c04'; g.fillRect(0, 0, cw, chh);
    for (let r = 0; r < 3; r++) {
      const x0 = Math.round(r * (rw + gap)), L = RL[r];
      // 帯の地（クリーム色）と、筒らしく上下を暗く
      const bg = g.createLinearGradient(0, 0, 0, chh); bg.addColorStop(0, '#b8a88a'); bg.addColorStop(0.18, '#fff8e8'); bg.addColorStop(0.5, '#fffdf4'); bg.addColorStop(0.82, '#fff8e8'); bg.addColorStop(1, '#b8a88a');
      g.fillStyle = bg; g.fillRect(x0, 0, Math.round(rw), chh);
      const base = Math.floor(L.x), fr = L.x - base, sz = Math.max(16, Math.floor(Math.min(rw * 0.78, ch * 0.84) / 16) * 16 || Math.min(rw * 0.78, ch * 0.84));
      for (let j = -2; j <= 2; j++) {
        const idx = base + j, y = (j - fr + 1) * ch + (L.bounce ? Math.sin(L.bounce * Math.PI) * ch * 0.06 : 0), k = R.STRIPS[r][((idx % R.N) + R.N) % R.N];
        if (y < -ch || y > chh) continue;
        const cx = x0 + rw / 2, cy = y + ch / 2;
        if (L.spin && L.v > 8) { g.globalAlpha = 0.35; g.drawImage(sprite(k), cx - sz / 2, cy - sz / 2 - ch * 0.12, sz, sz); g.globalAlpha = 0.75; } // はやい時は少しぶれる
        g.drawImage(sprite(k), Math.round(cx - sz / 2), Math.round(cy - sz / 2), sz, sz); g.globalAlpha = 1;
      }
      const sh = g.createLinearGradient(0, 0, 0, chh); sh.addColorStop(0, 'rgba(0,0,0,.55)'); sh.addColorStop(0.16, 'rgba(0,0,0,0)'); sh.addColorStop(0.84, 'rgba(0,0,0,0)'); sh.addColorStop(1, 'rgba(0,0,0,.55)');
      g.fillStyle = sh; g.fillRect(x0, 0, Math.round(rw), chh);
      g.fillStyle = 'rgba(255,255,255,.18)'; g.fillRect(x0 + rw * 0.08, 0, rw * 0.06, chh); // 筒のつや
    }
    // かけたラインのしるし（細い線）と、そろったライン（光る太い線）
    const lineY = (row) => (row + 0.5) * ch, lineX = (r) => r * (rw + gap) + rw / 2;
    const nL = bet ? R.linesFor(bet) : 0;
    for (let l = 0; l < nL; l++) { const L = R.LINES[l]; g.strokeStyle = 'rgba(232,48,42,.35)'; g.lineWidth = 2 * dpr; g.beginPath(); g.moveTo(0, lineY(L[0])); for (let r = 0; r < 3; r++) g.lineTo(lineX(r), lineY(L[r])); g.lineTo(cw, lineY(L[2])); g.stroke(); }
    if (winLines.length) for (const l of winLines) {
      const L = R.LINES[l], k = 0.55 + 0.45 * Math.abs(Math.sin(winT * 6)); g.lineCap = 'round';
      for (const [w2, col] of [[16, `rgba(255,200,40,${0.5 * k})`], [6, `rgba(255,246,160,${k})`]]) { g.strokeStyle = col; g.lineWidth = w2 * dpr; g.beginPath(); g.moveTo(lineX(0) - rw * 0.45, lineY(L[0])); for (let r = 0; r < 3; r++) g.lineTo(lineX(r), lineY(L[r])); g.lineTo(lineX(2) + rw * 0.45, lineY(L[2])); g.stroke(); }
    }
  }

  // ---------- 表示 ----------
  let shownN = -1;
  const drawUI = () => { bgmSync(); // 確変・ボーナスに入ったら BGM も変える
    cntN.textContent = String(Math.max(0, W.n - (phase === 'idle' && !pending && !(st0.rp > 0) ? bet : 0))); icN.textContent = String(W.c); shownN = W.n;
    const idle = phase === 'idle' && !pending, free = st0.rp > 0;
    bet1.disabled = !idle || free || bet >= 3 || W.n < bet + 1; betMax.disabled = !idle || free || bet >= 3 || W.n < 1;
    lever.disabled = !(idle && (free || bet > 0 || W.n >= 1)); // BET していない時は、前と同じ枚数（足りなければある分）を入れて回す
    lever.classList.toggle('go', !lever.disabled);
    stops.forEach((b, i) => b.classList.toggle('on', phase === 'spin' && !!res && RL[i].stop == null && RL[i].tgt == null));
    buyBtn.disabled = !idle || buying || W.c < BUY.coin; buyBtn.classList.toggle('go', !buyBtn.disabled && W.n < 1 && !free);
    const b = free ? st0.rp : bet; blI.forEach((e, i) => { e.classList.toggle('on', i < b); e.classList.toggle('sel', i === b - 1); /* 選んでいる数は sel でいちばん明るく */ }); lnI.forEach((e) => { const l = +e.dataset.l; e.classList.toggle('on', l >= 0 && l < (b ? R.linesFor(b) : 0)); });
    modeEl.classList.toggle('bonus', st0.bg > 0); cab.classList.toggle('bonus', st0.bg > 0); const rush = st0.ru > 0 && !(st0.bg > 0); cab.classList.toggle('rush', rush); modeEl.classList.toggle('rush', rush);
    modeEl.textContent = st0.bg > 0 ? `${st0.bk === 'big' ? 'BIG' : 'REG'} ボーナス 残り ${st0.bg} 回` : rush ? `島ラッシュ 残り ${st0.ru} 回` : free ? 'REPLAY（ただで回せる）' : phase === 'idle' ? (bet ? 'レバーを引いてね' : 'BET してね') : '';
    payEl.textContent = String(lastPay);
    $('.sl-un').textContent = cntN.textContent; $('.sl-ul').textContent = String(Math.max(0, left));
    $('.sl-slot').classList.toggle('ok', !bet1.disabled || !betMax.disabled);
  };
  // ---------- BET ----------
  function addBet(n) {
    if (phase !== 'idle' || pending || st0.rp > 0) return;
    const nb = Math.min(3, bet + n, W.n); if (nb <= bet) { if (W.n < 1) say('メダルが<b>足りません</b>（下で買えます）', 2.6); return; }
    sndUnlock(); sfxUnlock(); sfxPreload(['arc-insert', 'arc-payout', 'arc-tick']); lcdLoad();
    for (let i = bet; i < nb; i++) setTimeout(() => { sfx('arc-insert', { vol: 0.5, rate: 1 + i * 0.06 }); const m = $('.sl-slot .md'); m.classList.remove('in'); void m.offsetWidth; m.classList.add('in'); }, (i - bet) * 110);
    bet = nb; drawUI();
  }
  bet1.onclick = () => addBet(1); betMax.onclick = () => addBet(3);

  // ---------- レバー ----------
  function demoSpin(b) { // 見本（手元だけ）：受け口と同じ spin を手元で
    const r = R.spin(S, { ...st0, kr: demoKr }, b, Math.random); if (forceFlag) { r.flag = forceFlag; r.sub = forceFlag === 'big' ? 'r' : ''; r.win = (S.pay[forceFlag] || 0) * r.bet; if (forceFlag === 'big' || forceFlag === 'reg') { r.st.bg = S.games[forceFlag]; r.st.bk = forceFlag; } r.st.rp = forceFlag === 'rpl' ? r.bet : 0; if (forceFlag === 'big') r.st.kr = forceKr == null ? (Math.random() < 0.5 ? 1 : 0) : forceKr; if (forceFlag === 'big' || forceFlag === 'reg') r.st.ru = 0; forceFlag = null; }
    demoKr = r.st.kr; // 確変を引いたかは手元の見本でも画面に出さない（受け口は返さない）
    return { coin: W.c, slot: { medals: W.n - r.cost + r.win, flag: r.flag, sub: r.sub, bet: r.bet, free: r.free, win: r.win, bg: r.st.bg, bk: r.st.bk, rp: r.st.rp, ru: r.st.ru, bt: r.bt, left: left - 1 } };
  }
  let spinT = 0;
  function pull() {
    if (lever.disabled) return false;
    sndUnlock(); sfxUnlock();
    if (!(st0.rp > 0) && !bet) addBet(Math.min(lastBet, W.n));
    if (!(st0.rp > 0) && !bet) return false;
    if (!(st0.rp > 0)) lastBet = bet;
    const free = st0.rp > 0, b = free ? st0.rp : bet;
    lever.classList.remove('pull'); void lever.offsetWidth; lever.classList.add('pull'); setTimeout(() => lever.classList.remove('pull'), 600); snd('A_Air_Bass');
    phase = 'spin'; res = null; winLines = []; lastPay = 0; spinT = 0; coco.classList.remove('on');
    for (const L of RL) { L.spin = true; L.tgt = null; L.stop = null; L.v = 0; L.bounce = 0; }
    pending = true; drawUI();
    const got = (j) => {
      const s = j.slot; pending = false; res = { flag: s.flag, sub: s.sub || '', bet: s.bet, win: s.win, medals: s.medals, bg: s.bg, bk: s.bk, rp: s.rp, ru: s.ru || 0, bt: s.bt || '' };
      if (Number.isFinite(j.coin)) W.c = j.coin; if (Number.isFinite(s.left)) left = s.left;
      W.n = Math.max(0, s.medals - s.win); // かけた分を引いた所（払い出しは止まってから見せる）
      if ((s.flag === 'big' || s.flag === 'reg') && Math.random() < 0.5) { lamp(); stair('大当確定', 4, 'p_gold'); } // レバーで告知した時は「大当確定」
      if (!(st0.bg > 0)) { plan = R.lcdPlan(s.flag, Math.random); planI = -1; if (plan) { for (const x of plan.seq) lcdWarm(x.sc); clearTimeout(lcdTm); lcdTm = setTimeout(planStep, 350); } } // 液晶の前ぶれ（受け口の当たりから。はずれの熱い演出はごくたまに） // ボーナスの告知：レバーの時か、3 つ目を止めた時
      drawUI();
    };
    if (!live) { got(demoSpin(b)); return true; }
    opts.backend({ t: 'slot', bet: b }).then((j) => { if (j && j.slot && j.slot.flag) got(j); else throw new Error('bad'); })
      .catch((e) => { pending = false; phase = 'stopping'; for (const L of RL) { L.tgt = Math.floor(L.x); } res = { flag: 'none', bet: b, win: 0, err: true };
        if (e && e.body && e.body.slot && Number.isFinite(e.body.slot.medals)) W.n = e.body.slot.medals; auto.err(e);
        say(e && e.code === 'limit' ? 'きょうの回数はおしまい' : e && e.code === 'fast' ? '少し待ってね' : e && /メダルが足りない/.test(String(e.code)) ? 'メダルが<b>足りません</b>' : 'うまく回せませんでした', 3); drawUI(); });
    return true;
  }
  lever.onclick = () => pull();
  // オート（12/19 本人「島スロットと秘境ハンター両方ともに、オート機能」）：止める条件は js/slot/auto.js
  const auto = makeAuto({ btn: $('.sl-auto'), say, drawUI: () => drawUI(), pull, press,
    state: () => ({ medals: W.n, bet: bet || lastBet, left, spin: phase === 'spin' && !!res && !res.err, stopped: RL.filter((L) => L.stop != null || L.tgt != null).length, next: RL.findIndex((L) => L.stop == null && L.tgt == null), free: st0.rp > 0, counts: true, ready: phase === 'idle' && !pending && !buying && Date.now() > stairEnd }) });
  let lampOn = false;
  function lamp() { if (lampOn) return; lampOn = true; coco.classList.add('on'); cutIn(); cab.classList.add('flash'); setTimeout(() => cab.classList.remove('flash'), 1300); } // 告知：B → 1.5 秒後に F05（Guide のとおり）

  // ---------- ストップ ----------
  function press(r) {
    const L = RL[r]; if (phase !== 'spin' || !res || L.tgt != null || L.stop != null || spinT < 0.45) return false;
    const fixed = RL.map((x) => x.stop), p0 = Math.floor(L.x);
    const c = R.stopAt(r, p0, fixed, res.bet, res.flag, res.sub), d = ((p0 - c) % R.N + R.N) % R.N;
    L.stop = c; L.tgt = p0 - d; stops[r].classList.remove('on');
    return true;
  }
  stops.forEach((b, i) => { b.onpointerdown = (e) => { e.preventDefault(); press(i); }; b.onclick = () => press(i); });
  addEventListener('keydown', (e) => {
    if (e.repeat) return; const k = e.key.toLowerCase();
    if (k === ' ' || k === 'enter' || k === 'arrowdown') { e.preventDefault(); if (phase === 'idle') pull(); }
    else if (k === 'z' || k === '1') press(0); else if (k === 'x' || k === '2') press(1); else if (k === 'c' || k === '3') press(2);
    else if (k === 'b') addBet(3);
  });

  function landed(r) {
    snd('C_Shutter_Bass', { vol: 0.8, rate: 1 + r * 0.04 });
    if (plan && RL.some((L) => L.spin)) { clearTimeout(planTm); planTm = setTimeout(planStep, 120); } // 止めるたびに段が上がる
    if (RL.every((L) => L.stop != null && !L.spin)) finish();
  }
  function finish() {
    const stopsNow = RL.map((L) => L.stop), w = R.judge(stopsNow, res.bet);
    if (!res.err && !R.fits(stopsNow, res.bet, res.flag, res.sub)) console.error('slot: 見た目と当たりがずれた', res, stopsNow);
    winLines = w.map((x) => x.line); winT = 0; phase = 'idle'; loopStop(); clearTimeout(lcdTm); clearTimeout(planTm); const hadPlan = !!plan; plan = null;
    const before = st0.bg;
    if (!res.err) { st0 = { bg: res.bg, bk: res.bk, rp: res.rp, ru: res.ru || 0 }; W.n = res.medals; }
    const f = res.flag;
    if (f === 'big' || f === 'reg') {
      bonusSc = R.lcdBonusScene(f, Math.random); lcdWarm(bonusSc); lcdHud(4, 0, 0, ''); delete lcdEl.dataset.st; setLcd('win'); $('.sl-bn').innerHTML = t3(f === 'big' ? 'BIG BONUS!!' : 'REG BONUS!'); stair(f === 'big' ? '島祭突入' : '入江突入', 4, 'win'); lcdTm = setTimeout(() => { lcdHud(null); setLcd(lcdBase()); }, 3800);
      if (!lampOn) lamp();
      say(`<b>${f === 'big' ? 'BIG' : 'REG'} BONUS!! ${res.win} 枚ゲット!</b>`, 4, 'bonus'); snd('F04_Rainbow', { at: 3.2 }); payAnim(res.win);
    } else if (f === 'rpl') { snd('F01_LockOn'); say('<b>リプレイ!</b> 次の 1 回はただ', 2.4); }
    else if (res.win > 0) { snd(f === 'sui' || f === 'bel' ? 'B06_Drop' : 'B05_Pin'); setTimeout(() => sfx('arc-small', { vol: 0.6 }), 120); say(`<b>${R.NAME[f]}! ${res.win} 枚ゲット!</b>`, 2.6, res.win >= 20); payAnim(res.win); }
    if (before > 0 && st0.bg === 0 && !res.bt) setTimeout(() => say('<b>ボーナス終わり!</b>', 2.6), 900);
    if (res.bt === 'win' || res.bt === 'lose') { say('<b>BIG 終わり!</b> 継続バトル!', 2.6); battle(res.bt === 'win'); } // 確変に入るかは受け口が BIG の時に決めた結果
    else if (res.bt === 'out') setTimeout(() => { fx('day', 0, '終了…', -1, 2.4, false, true); say('島ラッシュ おしまい', 2.6); }, 500);
    if (st0.bg === 0) bonusSc = '';
    if (!(f === 'big' || f === 'reg') && (lcdS !== lcdBase() || hadPlan)) lcdTm = setTimeout(() => { if (phase === 'idle') { lcdHud(null); setLcd(lcdBase()); } }, 900);
    if (st0.bg > 0 && f !== 'big' && f !== 'reg') snd(res.win > 0 ? 'F04_Rainbow' : 'F02_Rush', { vol: 0.5 }); // ボーナス中の演出
    lampOn = false; if (!(f === 'big' || f === 'reg')) coco.classList.remove('on'); else setTimeout(() => coco.classList.remove('on'), 4000);
    bet = 0;
    drawUI();
  }
  function payAnim(n) {
    lastPay = 0; mouth.classList.add('pay'); let i = 0;
    const tm = setInterval(() => { i = Math.min(n, i + Math.max(1, Math.ceil(n / 24))); lastPay = i; payEl.textContent = String(i); sfx('arc-payout', { vol: 0.3, rate: 1 + (i % 5) * 0.03 }); if (i >= n) { clearInterval(tm); setTimeout(() => mouth.classList.remove('pay'), 400); } }, 70);
  }

  // ---------- 回す ----------
  let last = performance.now();
  function frame(tm) {
    const dt = Math.min(0.05, Math.max(0, (tm - last) / 1000)); last = tm;
    tick(dt); requestAnimationFrame(frame);
  }
  function tick(dt) { // 1 コマ分すすめる（画面が裏で止まっている時の確かめ用 seek からも呼ぶ）
    if (phase === 'spin' || phase === 'stopping') spinT += dt;
    auto.tick(dt);
    let moving = 0;
    for (let r = 0; r < 3; r++) {
      const L = RL[r];
      if (L.spin) {
        L.v = Math.min(SPEED, L.v + dt * SPEED * 4); moving++;
        const nx = L.x - L.v * dt;
        if (L.tgt != null && nx <= L.tgt) { L.x = L.tgt; L.spin = false; L.v = 0; L.bounce = 1; landed(r); }
        else L.x = nx;
        if (L.x < -1e6) L.x += R.N * 1e5;
      } else if (L.bounce > 0) L.bounce = Math.max(0, L.bounce - dt * 6);
    }
    if (phase === 'stopping' && res && res.err && RL.every((L) => !L.spin)) { phase = 'idle'; res = null; drawUI(); }
    const sp = moving ? RL.reduce((a, L) => a + (L.spin ? L.v : 0), 0) / SPEED / 3 : 0; // 回っている音：まわるリールの数で B02（はやい）と B01
    loopLevels(moving ? (st0.bg > 0 ? { B02_Fast_Loop: 0.6 + 0.4 * sp } : st0.ru > 0 ? { B02_Fast_Loop: 0.5 + 0.4 * sp, B03_Rim_Loop: 0.6 } : { B01_Slow_Loop: 0.35 + 0.5 * sp, B02_Fast_Loop: 0.25 * sp }) : {});
    if (winLines.length) winT += dt;
    if (sayT > 0) { sayT -= dt; if (sayT <= 0) sayEl.classList.remove('on'); }
    if (shownN !== W.n) drawUI();
    draw();
  }
  drawUI(); requestAnimationFrame(frame);
  say(live ? '<b>メダル</b>で遊ぶよ' : '見本（手元だけ）', 2.6);
  document.addEventListener('visibilitychange', () => { if (document.hidden) loopStop(); });
  cv.addEventListener('pointerdown', () => { sndUnlock(); sfxUnlock(); });

  // ---------- メダルを買う（塔と同じ） ----------
  buyBtn.onclick = () => {
    if (buyBtn.disabled) return; sndUnlock(); sfxUnlock();
    const ok = (n, c) => { W.n = n; W.c = c; sfx('arc-insert', { vol: 0.6 }); say(`<b>メダル ${BUY.medal} 枚</b>を買った`, 2.4, true); drawUI(); };
    if (!live) { ok(W.n + BUY.medal, W.c - BUY.coin); return; }
    buying = true; drawUI();
    opts.backend({ t: 'slot', act: 'buy', n: 1 }).then((j) => { buying = false; if (!j || !j.slot || !Number.isFinite(j.slot.medals)) throw new Error('bad'); ok(j.slot.medals, Math.max(0, Math.floor(Number(j.coin) || 0))); })
      .catch((e) => { buying = false; say(e && /足りない/.test(String(e.code)) ? '島コインが<b>足りません</b>' : 'うまく買えませんでした', 3); drawUI(); });
  };

  // ---------- 確かめ用（撮影・テスト） ----------
  window.SLOT = {
    get state() { return { phase, bet, W: { ...W }, st: { ...st0 }, res, stops: RL.map((L) => L.stop), lines: winLines.slice() }; },
    force: (f) => { forceFlag = f; }, lcd: (k, h, st, n, cap, cut) => { lcdLoad(); setLcd(k); lcdHud(h, st, n, cap, cut); }, fx: (sc, h, tx, face, sec) => fx(sc, h, tx, face, sec), stair: (w, h, sc) => stair(w, h, sc), battle: (win, k) => battle(win, k), rush: (n) => { st0.ru = n; drawUI(); }, forceKr: (v) => { forceKr = v; }, bet: (n) => addBet(n), pull, press, setN: (n) => { if (!live) { W.n = n; drawUI(); } },
    seek: (sec) => { for (let i = 0; i < sec * 60; i++) tick(1 / 60); },
  };
}

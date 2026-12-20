// 島スロット 2 台目「秘境ハンター」（仮の名前。slot2.html・ためし・管理者だけ）の画面。決まりは js/slot2/rules.js、当たり・戦い・素材は受け口（{ t: 'slot2' }）。
//   12/19 本人「モンスターと戦ったり、装備が手に入ったり」「歩く村人は自分の村人に」：液晶は島のダンジョンの立体（js/slot2/lcd3d.js）。
//   遊び方：BET（1〜3 枚）→ レバー → 3 つのストップ。ふだん → 狩りのチャンス（BAR）→ 狩りラッシュ（1 体ずつ戦う。倒すと続く）。
//   チャンス・ラッシュの間はメダルを使わない。そろった役の分だけダメージ（赤7 は会心）。はずれは相手の攻撃、薬草は回避。
//   演出は 1 台目（js/slot/game.js）をまねる：立体のパチンコ風の字・画面いっぱいの半透明の演出・4 文字の突入・熱さの色・カットイン・本人の音素材。
//   よその機種・ゲームの名前・キャラ・見た目はまねしない（島オリジナル）。
import * as R from './rules.js';
import { brushWord, brushPreload, brushBack, BRUSH_CSS } from '../slot/brush.js';
import { makeAuto, AUTO_BTN, AUTO_CSS } from '../slot/auto.js';
import { ENEMIES } from '../dungeon/rules.js';
import { sfx, sfxUnlock, sfxPreload, soundOn, setSound } from '../play/arcsfx.js';
import { snd, sndUnlock, loopLevels, loopStop, cutIn } from '../medal/snd.js';
import { hsfx, huntUnlock } from './huntsnd.js'; // 戦いの音（Codex で作った音。js/slot2/huntsnd.js）

// ---------- ドット絵（16×16。. は透明）。光は左上から：上と左のふちは明るく、下と右のふちは暗く、つやの点を入れる ----------
const PAL = { k: '#24140c', r: '#e8302a', R: '#9a1010', w: '#ffffff', y: '#ffd23a', b: '#2a6ae8', B: '#143c9a',
  i: '#fff6dc', I: '#e8d4a0', J: '#a8844e', c: '#5ad8e8', C: '#1a86b0', D: '#0c4a6a', p: '#a85ae8', m: '#e4b0ff', P: '#5a1e9a', s: '#8a8a96', S: '#4a4a56', T: '#c4c4cc',
  g: '#4ac04a', G: '#1e7a2a', h: '#a8f07a', o: '#e8a010', O: '#8a5204', n: '#6a3a1a', N: '#3a1e0a',
  1: '#ff5a5a', 2: '#ffa83a', 3: '#ffe84a', 4: '#5ae86a', 5: '#5ab8ff', 6: '#b07aff' };
const SEVEN = (a, b) => ['................', '.kkkkkkkkkkkkkk.', `.kww${a.repeat(10)}k.`, `.k${a.repeat(11)}${b}k.`, `.kkkkkkkkk${a}${a}${b}k..`, `........k${a}${a}${b}k...`, `.......k${a}w${b}k....`, `......k${a}${a}${b}k.....`, `......k${a}${a}${b}k.....`, `.....k${a}w${b}k......`, `.....k${a}${a}${b}k......`, `....k${a}${a}${b}k.......`, `....k${a}${a}${b}k.......`, `....k${a}${a}${b}k.......`, '....kkkkk.......', '................'];
const BAR_L = { B: ['www.', 'w..w', 'www.', 'w..w', 'www.'], A: ['.ww.', 'w..w', 'wwww', 'w..w', 'w..w'], R: ['www.', 'w..w', 'www.', 'w.w.', 'w..w'] };
const BAR = ['................', '................', '................', 'kkkkkkkkkkkkkkkk', 'kyyyyyyyyyyyyyyk', 'kkkkkkkkkkkkkkkk', ...[0, 1, 2, 3, 4].map((i) => ('k' + BAR_L.B[i] + 'k' + BAR_L.A[i] + 'k' + BAR_L.R[i] + 'k').replace(/\./g, 'k')), 'kkkkkkkkkkkkkkkk', 'kyyyyyyyyyyyyyyk', 'kkkkkkkkkkkkkkkk', '................', '................'];
// 形（in(x, y) が中）から、ふちの明暗と黒い縁を付けて作る
function bevel(inside, [lt, md, dk], spec = null) {
  const g = Array.from({ length: 16 }, (_, y) => Array.from({ length: 16 }, (_, x) => (inside(x + 0.5, y + 0.5) ? 1 : 0)));
  const at = (x, y) => (y >= 0 && y < 16 && x >= 0 && x < 16 ? g[y][x] : 0);
  return g.map((row, y) => row.map((v, x) => {
    if (!v) return [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => at(x + dx, y + dy)) ? 'k' : '.';
    if (spec && spec(x + 0.5, y + 0.5)) return 'w';
    const up = !at(x, y - 1) || !at(x - 1, y), dn = !at(x, y + 1) || !at(x + 1, y), dn2 = !at(x, y + 2) || !at(x + 2, y);
    return up && !dn ? lt : dn ? dk : dn2 ? md : md;
  }).join(''));
}
// 牙：根元が太く、先へ細くなって反った白い牙（象牙色）
const FANG = bevel((x, y) => { if (y < 1.5 || y > 14.8) return false; const t = (y - 1.5) / 13.3, cx = 5.2 + 5.4 * t * t, w = 3.6 * (1 - t) + 0.5; return Math.abs(x - cx) <= w; }, ['i', 'I', 'J'], (x, y) => y > 3 && y < 7 && Math.abs(x - (4.4 + 5.4 * ((y - 1.5) / 13.3) ** 2)) < 0.6);
// 骨：ななめの骨。両はしに 2 つずつのこぶ
const BONE = bevel((x, y) => { const u = (x - 8) * 0.7071 + (y - 8) * 0.7071, v = -(x - 8) * 0.7071 + (y - 8) * 0.7071; if (Math.abs(u) < 5 && Math.abs(v) < 1.4) return true; for (const su of [-5.4, 5.4]) for (const sv of [-1.4, 1.4]) if ((u - su) ** 2 + (v - sv) ** 2 < 3.1) return true; return false; }, ['w', 'T', 's'], null);
// ウロコ：先のとがった青いウロコ。まん中にすじ
const SCALE = bevel((x, y) => { const dx = Math.abs(x - 8); if (y < 2 || y > 14.5) return false; if (y < 8) return dx <= 6.2 * Math.sqrt(Math.max(0, (y - 2) / 6)); return dx <= 6.2 * (1 - (y - 8) / 6.6); }, ['c', 'C', 'D'], (x, y) => x > 4.5 && x < 6 && y > 5 && y < 9);
// 鉱石：灰色の岩から紫の結晶が 3 本
const ORE0 = bevel((x, y) => { const rock = y > 11 && y < 15 && Math.abs(x - 8) < 6.5 - (y - 11) * 0.3; const c1 = Math.abs(x - 8) < 2 - Math.max(0, (4 - y)) * 0.6 && y > 1.5 && y < 13; const c2 = Math.abs(x - 4.2 + (12 - y) * 0.18) < 1.6 && y > 5 && y < 13; const c3 = Math.abs(x - 11.8 - (12 - y) * 0.18) < 1.6 && y > 6 && y < 13; return rock || c1 || c2 || c3; }, ['m', 'p', 'P'], (x, y) => x > 6.6 && x < 7.6 && y > 4 && y < 8);
const ORE = ORE0.map((r, y) => (y >= 12 ? r.replace(/[mpP]/g, (c) => ({ m: 'T', p: 's', P: 'S' })[c]) : r));
// 薬草：みどりの葉が 3 枚（リプレイ）
const HERB = bevel((x, y) => { const leaf = (cx, cy, a, l, w) => { const dx = x - cx, dy = y - cy, u = dx * Math.cos(a) + dy * Math.sin(a), v = -dx * Math.sin(a) + dy * Math.cos(a); return u > 0 && u < l && Math.abs(v) < w * Math.sin((u / l) * Math.PI); }; return leaf(8, 14, -Math.PI / 2, 11.5, 3) || leaf(8, 13, -Math.PI * 0.85, 7.5, 2.6) || leaf(8, 13, -Math.PI * 0.15, 7.5, 2.6) || (Math.abs(x - 8) < 0.6 && y > 11 && y < 15.5); }, ['h', 'g', 'G'], null);
// 虹：明暗はそのままに、行ごとに色を変える（明るい所は上の色、暗い所は下の色）
const rainbow = (rows) => rows.map((r, y) => r.replace(/[^.kw]/g, (ch) => String(1 + Math.min(5, Math.floor(y / 2.7) + (ch === ch.toUpperCase() ? 1 : 0)))));
// 金のツノ：牙と同じ形を金色に。にじの結晶：鉱石の結晶だけを虹色に
const HORN = FANG.map((r) => r.replace(/[iIJ]/g, (c) => ({ i: 'y', I: 'o', J: 'O' })[c]));
const GEM = rainbow(bevel((x, y) => { const c1 = Math.abs(x - 8) < 2.6 - Math.max(0, (4 - y)) * 0.7 && y > 1.5 && y < 14.5; const c2 = Math.abs(x - 4 + (13 - y) * 0.2) < 1.9 && y > 5 && y < 14.5; const c3 = Math.abs(x - 12 - (13 - y) * 0.2) < 1.9 && y > 6 && y < 14.5; return c1 || c2 || c3; }, ['m', 'p', 'P'], (x, y) => x > 6.4 && x < 7.6 && y > 4 && y < 8));
// 星のかけら（二周目から）：5 つの角の星。左上が明るく、右下が暗い金。まん中につや
const STAR_P = Array.from({ length: 10 }, (_, i) => { const a = -Math.PI / 2 + i * Math.PI / 5, r = i % 2 ? 3.3 : 7.4; return [8 + r * Math.cos(a), 8.8 + r * Math.sin(a)]; });
const inPoly = (P, x, y) => { let o = false; for (let i = 0, j = P.length - 1; i < P.length; j = i++) { const [xi, yi] = P[i], [xj, yj] = P[j]; if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) o = !o; } return o; };
const STAR = bevel((x, y) => inPoly(STAR_P, x, y), ['i', 'y', 'o'], (x, y) => x > 6 && x < 7.4 && y > 6 && y < 8.4);
// 装備の絵（編ごとの色）：剣・よろい・お守り。真章（星）は夜空の青に金のつや
const GEAR_PAL = [['w', 'T', 's'], ['c', 'C', 'D'], ['m', 'p', 'P'], ['y', 'o', 'O'], ['m', 'p', 'P'], ['5', 'b', 'B']];
const GEAR_SHAPE = {
  w: (x, y) => { const u = (x + y) / 2, v = (x - y) / 2; return (u > 1.6 && u < 11.2 && Math.abs(v) < 1.3) || (Math.abs(u - 11.6) < 0.9 && Math.abs(v) < 3.6) || (u >= 12.4 && u < 14.8 && Math.abs(v) < 0.8); },
  a: (x, y) => { if (y < 2 || y > 14.5) return false; const dx = Math.abs(x - 8); if (y < 5) return dx > 2.2 && dx < 6.8; return dx < 6.2 - Math.max(0, y - 11) * 0.8; },
  c: (x, y) => ((x - 8) ** 2 + (y - 9.5) ** 2 < 23) || (Math.abs(x - 8) < 0.8 && y > 1.5 && y < 5) || ((x - 8) ** 2 + (y - 3) ** 2 < 4 && (x - 8) ** 2 + (y - 3) ** 2 > 1.2),
};
const gearPix = (k, s) => { const rows = bevel(GEAR_SHAPE[k], GEAR_PAL[s], k === 'w' ? (x, y) => Math.abs((x - y) / 2) < 0.4 && (x + y) / 2 > 3 && (x + y) / 2 < 9 : k === 'c' ? (x, y) => (x - 6.6) ** 2 + (y - 8) ** 2 < 1.4 : (x, y) => x > 4 && x < 5.2 && y > 6 && y < 10); return k === 'w' ? rows.map((r, y) => r.replace(/./g, (ch, x) => ((x + y) / 2 >= 12.4 && ch !== '.' && ch !== 'k' ? 'n' : ch))) : rows; };
const PIX = { r7: SEVEN('r', 'R'), b7: SEVEN('b', 'B'), bar: BAR, kiba: FANG, uro: SCALE, hone: BONE, kou: ORE, yaku: HERB, kin: HORN, niji: GEM, hosi: STAR };
for (const k of ['w', 'a', 'c']) for (let s = 0; s < 6; s++) PIX[`g_${k}${s}`] = s === 4 ? rainbow(gearPix(k, s)) : s === 5 ? gearPix(k, s).map((r) => r.replace(/w/g, 'y')) : gearPix(k, s);
const SPR = {};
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
const t3 = (t) => `<b class="t3" data-t="${t}"><s>${t}</s><i>${t}</i></b>`; // 立体の字（字は手元の決まった言葉だけ）

const CSS = `
html,body{margin:0;height:100%;background:#0e0b16;overscroll-behavior:none}
.sl-app{position:fixed;inset:0;display:flex;flex-direction:column;height:100dvh;font-family:system-ui,-apple-system,"Hiragino Sans","Yu Gothic UI",sans-serif;color:#3a2a18;-webkit-user-select:none;user-select:none;background:radial-gradient(120% 80% at 50% 0%,#3a2a52,#0e0b16 70%)}
.sl-top{flex:none;display:flex;align-items:center;gap:8px;height:calc(52px + env(safe-area-inset-top));padding:env(safe-area-inset-top) 10px 0;box-sizing:border-box;background:linear-gradient(#3a2e52,#1a1428);border-bottom:2px solid #d8a028;box-shadow:0 1px 0 #6a4206,0 4px 10px rgba(0,0,0,.5)}
.sl-back,.sl-snd,.sl-mat{position:relative;overflow:hidden;flex:none;display:flex;align-items:center;gap:4px;height:36px;padding:0 12px 0 8px;border:2px solid transparent;border-radius:12px;color:#fff3c8;font-weight:800;font-size:14px;text-decoration:none;white-space:nowrap;box-sizing:border-box;cursor:pointer;text-shadow:0 1px 0 rgba(0,0,0,.6);
  background:linear-gradient(#5a4a7c,#2e2448 60%,#1e1832) padding-box,linear-gradient(#fff2b0,#d8a028 40%,#8a5a08 75%,#f0c860) border-box;box-shadow:0 3px 0 #0c0818,0 4px 8px rgba(0,0,0,.45)}
.sl-back::before,.sl-snd::before,.sl-mat::before{content:"";position:absolute;left:8%;right:8%;top:2px;height:42%;border-radius:9px 9px 40% 40%/9px 9px 10px 10px;background:linear-gradient(rgba(255,255,255,.34),rgba(255,255,255,.04));pointer-events:none}
.sl-back:active,.sl-snd:active,.sl-mat:active{transform:translateY(2px);box-shadow:0 1px 0 #0c0818}
.sl-snd{width:36px;padding:0;justify-content:center}.sl-snd.off{color:#8a7aa4}
.sl-title{flex:1;min-width:0;font-size:min(19px,4.8vw);font-weight:900;letter-spacing:.06em;white-space:nowrap;overflow:hidden;color:#ffe27a;text-shadow:0 2px 0 #6a3a04,1px 0 0 #6a3a04,-1px 0 0 #6a3a04,0 -1px 0 #6a3a04,0 0 10px rgba(255,196,60,.55)}
.sl-wal{flex:none;display:flex;flex-direction:column;align-items:flex-end;gap:2px}
.sl-cnt{display:flex;align-items:center;gap:5px;height:28px;padding:0 12px 0 6px;border-radius:18px;border:2px solid transparent;background:linear-gradient(#0c0818,#1e1832) padding-box,linear-gradient(#fff2b0,#d8a028 45%,#8a5a08) border-box;color:#ffe27a;font-weight:900;font-size:min(17px,4.4vw);white-space:nowrap;font-variant-numeric:tabular-nums;box-sizing:border-box;text-shadow:0 0 6px rgba(255,214,80,.6)}
.sl-cnt i{width:20px;height:20px;border-radius:50%;background:radial-gradient(circle at 38% 34%,#ffffff,#d8dde4 50%,#8a94a0);box-shadow:inset 0 0 0 2px #6a7480,inset 0 0 0 5px #c4ccd6}
.sl-ic{display:flex;align-items:center;gap:3px;font-weight:800;font-size:11px;line-height:13px;color:#ffe9b0;white-space:nowrap;font-variant-numeric:tabular-nums}
img.dc{image-rendering:pixelated}.sl-ic img.dc{width:13px;height:13px}
.sl-body{flex:1;min-height:0;display:flex;justify-content:center;align-items:stretch;gap:16px;padding:8px 8px calc(8px + env(safe-area-inset-bottom));box-sizing:border-box}
.sl-col{flex:0 1 500px;min-width:0;height:100%;display:flex;flex-direction:column}
/* 台：石の洞窟のような濃い紫の箱に金のふち */
.sl-cab{position:relative;flex:1;min-height:0;display:flex;flex-direction:column;gap:6px;padding:8px;border-radius:22px;box-sizing:border-box;
  background:linear-gradient(160deg,#5a4a7a,#2a2042 45%,#160f26) padding-box,linear-gradient(#fff2b0,#d8a028 35%,#8a5a08 70%,#f0c860) border-box;border:4px solid transparent;box-shadow:0 10px 30px rgba(0,0,0,.55),inset 0 2px 0 rgba(255,255,255,.25)}
.sl-head{flex:none;position:relative;display:flex;align-items:center;justify-content:center;height:40px;border-radius:14px;overflow:hidden;border:3px solid transparent;box-sizing:border-box;
  background:radial-gradient(90% 120% at 50% 50%,#2a1a3a,#0a0612 75%) padding-box,linear-gradient(#f4f6f8,#9aa4b0 35%,#3a4450 65%,#e4e8ee) border-box;box-shadow:0 3px 8px rgba(0,0,0,.5),inset 0 0 14px rgba(0,0,0,.9)}
.sl-name{display:flex;align-items:center;gap:8px;white-space:nowrap}
.sl-name b{font:900 min(23px,6vw)/1 system-ui,sans-serif;letter-spacing:.08em;color:#ffe9a8;text-shadow:0 0 2px #fff6d0,0 0 8px rgba(255,170,40,.95),0 0 18px rgba(255,110,20,.65),0 2px 0 #6a2a04}
.sl-name img{width:min(26px,7vw);height:min(26px,7vw);image-rendering:pixelated;filter:drop-shadow(0 2px 0 rgba(0,0,0,.6))}
.sl-bulb{position:absolute;left:10px;right:10px;display:flex;justify-content:space-between;pointer-events:none}
.sl-bulb.t{top:2px}.sl-bulb.b{bottom:2px}
.sl-bulb i{width:5px;height:5px;border-radius:50%;background:#5a4a2a;animation:slBulb 1.6s linear infinite}
@keyframes slBulb{0%,30%{background:radial-gradient(circle at 40% 35%,#fff,#ffd23a 55%,#c27a0a);box-shadow:0 0 6px 1px rgba(255,210,60,.95)}31%,100%{background:#5a4a2a;box-shadow:none}}
${Array.from({ length: 18 }, (_, i) => `.sl-bulb.t i:nth-child(${i + 1}){animation-delay:${(-i * 0.089).toFixed(3)}s}.sl-bulb.b i:nth-child(${i + 1}){animation-delay:${(-(17 - i) * 0.089).toFixed(3)}s}`).join('')}
.sl-cab.hunt .sl-bulb i{animation-duration:.6s}
.sl-say{position:absolute;inset:4px 8px;display:flex;align-items:center;justify-content:center;border-radius:6px;background:#0a0612;color:#bfe6ff;font-weight:900;font-size:min(16px,4.2vw);white-space:nowrap;overflow:hidden;pointer-events:none;opacity:0;transition:opacity .2s;text-shadow:0 0 8px rgba(120,200,255,.7)}
.sl-say.on{opacity:1}.sl-say b{color:#e8f6ff}
.sl-say.win{color:#ffe27a;text-shadow:0 0 6px rgba(255,200,60,.9),0 0 16px rgba(255,140,20,.6)}.sl-say.win b{color:#fff2b0}
/* 液晶（ダンジョンの立体） */
.sl-lcd{position:relative;flex:1.15 1 0;min-height:118px;border-radius:12px;overflow:hidden;border:3px solid transparent;isolation:isolate;
  background:#04080c padding-box,linear-gradient(#f4f6f8,#8a94a0 40%,#3a4450 70%,#d8dde4) border-box;box-shadow:0 3px 8px rgba(0,0,0,.55),inset 0 0 0 2px #000}
.sl-lcd .h2-cv{position:absolute;inset:0;width:100%;height:100%;display:block}
.sl-lcd::after{content:"";position:absolute;inset:0;z-index:5;pointer-events:none;border-radius:9px;background:linear-gradient(115deg,rgba(255,255,255,.16) 0,rgba(255,255,255,.04) 28%,transparent 29%)}
.sl-lcd{--hc:transparent}
.sl-lcd[data-h="0"]{--hc:#3ab4ff}.sl-lcd[data-h="1"]{--hc:#3aff8a}.sl-lcd[data-h="2"]{--hc:#ff3a3a}.sl-lcd[data-h="3"]{--hc:#ffd23a}.sl-lcd[data-h="4"]{--hc:#ff7ad8}
.sl-lcd[data-h]::before{content:"";position:absolute;inset:0;z-index:6;pointer-events:none;border-radius:9px;box-shadow:inset 0 0 0 3px var(--hc),inset 0 0 18px 3px var(--hc);animation:slHc .5s ease-in-out infinite alternate}
.sl-lcd[data-h="4"]::before{animation:slHc .5s ease-in-out infinite alternate,slHue 1s linear infinite}
@keyframes slHue{100%{filter:hue-rotate(360deg)}}
@keyframes slHc{0%{opacity:.55}100%{opacity:1}}
.sl-cap{position:absolute;left:0;right:0;top:20px;bottom:28px;z-index:7;display:none;align-items:center;justify-content:center;pointer-events:none}
.sl-lcd[data-h] .sl-cap:not(:empty){display:flex}
/* 液晶の上の札：モード・相手の名前と HP・村人の耐える数 */
.h2-mode{position:absolute;left:6px;top:6px;z-index:7;display:none;align-items:center;gap:4px;height:20px;padding:0 8px;border-radius:999px;background:rgba(6,4,12,.78);box-shadow:0 0 0 1px rgba(255,214,90,.7);color:#ffe27a;font:900 11px/1 system-ui;white-space:nowrap}
.h2-mode.on{display:flex}.h2-mode.r{color:#fff;background:linear-gradient(90deg,#c21a4a,#7a0a3a);box-shadow:0 0 0 1px #ffd0e0,0 0 10px #ff4a8a;animation:slHc .6s ease-in-out infinite alternate}
.h2-foe{position:absolute;right:6px;top:6px;z-index:7;display:none;flex-direction:column;align-items:flex-end;gap:3px;width:min(46%,190px)}
.h2-foe.on{display:flex}
.h2-foe b{max-width:100%;padding:1px 8px;border-radius:6px;background:rgba(6,4,12,.78);color:#fff;font:900 12px/1.4 system-ui;white-space:nowrap;overflow:hidden;text-overflow:clip}
.h2-foe b em{font-style:normal;margin-right:4px;padding:0 4px;border-radius:4px;font-size:10px;color:#2a1402;background:#ffd23a}
.h2-foe b em.t0{background:#9ad8ff}.h2-foe b em.t1{background:#ffb04a}.h2-foe b em.t2{background:#ff5a8a;color:#fff}
.h2-foe b em.lp{background:linear-gradient(#fff6c0,#ffd23a 45%,#c27a0a);color:#4a0a2a;box-shadow:0 0 6px rgba(255,210,60,.9)}
/* 何周目か（二周目から。看板の右はし）。看板の字と重ならない小さな札 */
.h2-lap{position:absolute;right:10px;top:50%;display:none;align-items:center;height:20px;margin-top:-10px;padding:0 8px;border-radius:999px;font:900 12px/1 system-ui;white-space:nowrap;color:#4a0a2a;background:linear-gradient(#fff6c0,#ffd23a 45%,#e88a0a);box-shadow:0 0 0 1px #6a2a04,0 0 10px rgba(255,190,60,.85);pointer-events:none}
.h2-lap.on{display:flex}
.h2-hp{width:100%;height:9px;border-radius:5px;background:rgba(6,4,12,.85);box-shadow:inset 0 0 0 1px rgba(255,255,255,.35);overflow:hidden}
.h2-hp i{display:block;height:100%;width:100%;background:linear-gradient(#ff9a7a,#e8301c 55%,#9a0a06);transition:width .35s}
.h2-life{position:absolute;left:6px;top:30px;z-index:7;display:none;gap:3px}
.h2-life.on{display:flex}
.h2-life i{width:14px;height:13px;background:linear-gradient(#ff7a8a,#d8182a);clip-path:path('M7 13 L1 6.5 A3.2 3.2 0 0 1 7 2.8 A3.2 3.2 0 0 1 13 6.5 Z');filter:drop-shadow(0 1px 0 #000)}
.h2-life i.off{background:#3a3048}
.h2-pop{position:absolute;z-index:8;transform:translate(-50%,-50%);font:italic 900 min(26px,6.6vw)/1 system-ui;color:#fff;white-space:nowrap;pointer-events:none;-webkit-text-stroke:1px #000;text-shadow:0 2px 0 #000,0 0 10px #fff;animation:h2Pop 1.1s ease-out both}
.h2-pop.crit{color:#ffe27a;font-size:min(32px,8vw);text-shadow:0 2px 0 #6a2a04,0 0 14px #ffb020}
.h2-pop.ouch{color:#ff7a6a;text-shadow:0 2px 0 #4a0202,0 0 10px #ff3a2a}
.h2-pop.dodge{color:#9affc0;font-size:min(18px,4.6vw)}
.h2-pop.warn{color:#ff4a3a;font-size:min(30px,7.6vw);-webkit-text-stroke:2px #3a0000;text-shadow:0 2px 0 #000,0 0 12px #ff2a1a;animation:h2Warn .55s ease-out both} /* 相手の攻撃の合図（ためる前に出る） */
@keyframes h2Warn{0%{transform:translate(-50%,-20%) scale(2.4);opacity:0}25%{transform:translate(-50%,-50%) scale(.9);opacity:1}40%{transform:translate(-50%,-50%) scale(1.1)}80%{opacity:1}100%{transform:translate(-50%,-70%);opacity:0}}
/* ダメージの数字は跳ねる（大きく出て → 縮んで → 弾んで上がる） */
@keyframes h2Pop{0%{transform:translate(-50%,-30%) scale(2.2);opacity:0}10%{transform:translate(-50%,-50%) scale(.85);opacity:1}18%{transform:translate(-50%,-85%) scale(1.12)}28%{transform:translate(-50%,-50%) scale(1)}36%{transform:translate(-50%,-64%)}44%{transform:translate(-50%,-50%)}78%{opacity:1}100%{transform:translate(-50%,-115%);opacity:0}}
.h2-pop.big{font-size:min(40px,10vw);-webkit-text-stroke:1.5px #3a1402}
/* 液晶の下の帯：BET の数・モード・払い出し（1 台目と同じ形） */
.sl-info{position:absolute;left:0;right:0;bottom:0;z-index:7;display:flex;align-items:center;gap:6px;height:26px;padding:0 6px;background:linear-gradient(rgba(0,0,0,0),rgba(0,0,0,.8) 55%);color:#ffe27a;font-weight:900;font-size:12px;white-space:nowrap;overflow:hidden}
.sl-bl{display:flex;gap:4px;align-items:center}
.sl-bl i{display:grid;place-items:center;width:17px;height:17px;border-radius:5px;font:900 11px/1 system-ui;font-style:normal;background:rgba(40,46,56,.9);color:#c8d2de;box-shadow:inset 0 0 0 1px rgba(200,215,235,.45)}
.sl-bl i.on{background:radial-gradient(circle at 45% 35%,#fff2b0,#d89418 70%);color:#4a2404;box-shadow:inset 0 0 0 1px #ffe27a}
.sl-bl i.sel{width:21px;height:21px;font-size:14px;background:radial-gradient(circle at 45% 35%,#fff,#ffe24a 45%,#ff8a0a);color:#3a1402;box-shadow:0 0 0 2px #fff,0 0 10px 3px #ffd23a,0 0 18px #ff9a1a;animation:slSel 1s ease-in-out infinite alternate}
@keyframes slSel{to{box-shadow:0 0 0 2px #fff,0 0 14px 5px #ffe24a,0 0 26px #ffb020}}
.sl-mode{flex:1;min-width:0;text-align:center;overflow:hidden;color:#bfe6ff;letter-spacing:.04em;text-shadow:0 1px 2px #000}
.sl-mode.hunt{color:#ff9ad8;text-shadow:0 0 8px rgba(255,120,220,.9)}
.sl-pay{flex:none;display:flex;align-items:center;gap:4px;color:#e8dcc0;font-size:10px;text-shadow:0 1px 2px #000}
.sl-pay b{min-width:30px;padding:0 5px;border-radius:6px;background:rgba(20,6,2,.9);color:#ff4a2a;font:900 16px/1.1 ui-monospace,Consolas,monospace;text-align:right;text-shadow:0 0 6px rgba(255,80,40,.8)}
/* リールの窓 */
.sl-win{position:relative;flex:1 1 0;min-height:120px;display:flex;align-items:stretch;gap:4px;padding:6px;border-radius:14px;
  background:linear-gradient(#5a3a6a,#1e1028) padding-box,linear-gradient(#fff2b0,#d8a028 45%,#8a5a08) border-box;border:3px solid transparent;box-shadow:inset 0 0 12px rgba(0,0,0,.8)}
.sl-lnum{flex:none;width:16px;display:flex;flex-direction:column;justify-content:space-around;align-items:center;font:900 11px/1 system-ui;color:#5a4a2a}
.sl-lnum i{font-style:normal;display:grid;place-items:center;width:15px;height:15px;border-radius:50%;background:#1e1028;color:#6a5a7a}
.sl-lnum i.on{background:#ffd23a;color:#5a2a04;box-shadow:0 0 6px rgba(255,210,60,.9)}
.sl-reels{position:relative;flex:1;min-width:0}
.sl-reels canvas{position:absolute;inset:0;width:100%;height:100%;border-radius:8px}
.sl-cab.hunt .sl-win{animation:slRain 1.6s linear infinite}
@keyframes slRain{0%{box-shadow:inset 0 0 12px rgba(0,0,0,.8),0 0 18px 4px #ff4ad8}33%{box-shadow:inset 0 0 12px rgba(0,0,0,.8),0 0 18px 4px #ff7a2a}66%{box-shadow:inset 0 0 12px rgba(0,0,0,.8),0 0 18px 4px #ffe04a}100%{box-shadow:inset 0 0 12px rgba(0,0,0,.8),0 0 18px 4px #ff4ad8}}
.sl-cab.flash::after{content:"";position:absolute;inset:-4px;border-radius:22px;pointer-events:none;animation:slFlash .12s steps(1) 10}
@keyframes slFlash{50%{background:rgba(255,255,255,.55)}}
/* 手元：BET・レバー・ストップ（1 台目と同じ質感） */
.sl-deck{flex:none;display:flex;flex-direction:column;gap:8px;padding:8px;border-radius:14px;background:linear-gradient(#3a2e52,#160f26);box-shadow:inset 0 2px 0 rgba(255,255,255,.15),inset 0 -6px 12px rgba(0,0,0,.4)}
.sl-row{display:flex;align-items:center;gap:8px;min-width:0}
.sl-btn{position:relative;overflow:hidden;flex:none;height:46px;padding:0 12px;border:3px solid transparent;border-radius:14px;font:900 16px system-ui,sans-serif;white-space:nowrap;cursor:pointer;-webkit-tap-highlight-color:transparent;touch-action:manipulation;transition:transform .08s,box-shadow .08s,filter .12s;box-sizing:border-box}
.sl-btn::before{content:"";position:absolute;left:6%;right:6%;top:3px;height:42%;border-radius:10px 10px 40% 40%/10px 10px 14px 14px;background:linear-gradient(rgba(255,255,255,.7),rgba(255,255,255,.06));pointer-events:none}
.sl-btn:active:not(:disabled){transform:translateY(4px);filter:brightness(1.18)}
.sl-btn:disabled{filter:saturate(.25) brightness(.9);opacity:.6;transform:translateY(3px)}
.sl-bet{color:#fff;text-shadow:0 2px 0 #6a0a06;background:radial-gradient(120% 80% at 50% 18%,#ff8a6a,#e8301c 48%,#a8140e 100%) padding-box,linear-gradient(#fff2b0,#e8b030 40%,#a06a10 75%,#ffe48a) border-box;box-shadow:0 5px 0 #5a1206,0 8px 10px rgba(0,0,0,.35),inset 0 -4px 6px rgba(90,0,0,.45)}
.sl-max{flex:1;min-width:0}
.sl-help{width:46px;padding:0;color:#5a2a04;font-size:22px;background:linear-gradient(#fff8d0,#ffd84a 42%,#f0a818 70%,#ffc838) padding-box,linear-gradient(#8a5206,#d89a20 50%,#6a3a02) border-box;box-shadow:0 5px 0 #7a4404,0 8px 12px rgba(0,0,0,.35),inset 0 -4px 6px rgba(160,80,0,.35)}
.sl-slot{flex:none;width:44px;height:30px;border-radius:8px;position:relative;background:linear-gradient(#ffffff,#c4ccd6 40%,#7a8490 75%,#d8dde4);box-shadow:inset 0 0 0 2px #4a5460,0 3px 0 #2a3038}
.sl-slot::after{content:"";position:absolute;left:8px;right:8px;top:12px;height:6px;border-radius:3px;background:#1a1a20;box-shadow:inset 0 2px 2px #000}
.sl-slot.ok{box-shadow:inset 0 0 0 2px #4a5460,0 3px 0 #2a3038,0 0 12px 2px rgba(120,255,120,.75)}
.sl-slot .md{position:absolute;left:12px;top:-14px;width:20px;height:20px;border-radius:50%;background:radial-gradient(circle at 38% 34%,#fff,#d8dde4 50%,#8a94a0);box-shadow:inset 0 0 0 2px #6a7480;opacity:0}
.sl-slot .md.in{animation:slIn .3s ease-in forwards}
@keyframes slIn{0%{opacity:1;transform:translateY(-10px)}80%{opacity:1;transform:translateY(12px) scaleY(.4)}100%{opacity:0;transform:translateY(14px) scaleY(.2)}}
.sl-ctl{display:flex;align-items:center;gap:10px}
.sl-lever{position:relative;flex:none;width:66px;height:90px;border:none;padding:0;background:none;cursor:pointer;-webkit-tap-highlight-color:transparent;touch-action:manipulation}
.sl-lever .plate{position:absolute;left:4px;right:4px;bottom:2px;height:24px;border-radius:50%/60%;background:linear-gradient(#ffffff,#c4ccd6 35%,#7a8490 70%,#3a4450);box-shadow:0 4px 0 #1a2028,0 6px 10px rgba(0,0,0,.5),inset 0 2px 1px rgba(255,255,255,.9)}
.sl-lever .gro{position:absolute;left:50%;bottom:11px;width:16px;height:9px;margin-left:-8px;border-radius:50%;background:radial-gradient(#000,#1a1a20 60%,#4a5460)}
.sl-lever .arm{position:absolute;left:50%;bottom:15px;width:0;height:70px}
.sl-lever .rod{position:absolute;left:-4px;bottom:0;width:8px;height:48px;border-radius:4px 4px 2px 2px;transform-origin:50% 100%;background:linear-gradient(90deg,#3a4450,#c4ccd6 30%,#ffffff 45%,#9aa4ae 65%,#3a4450)}
.sl-lever .knob{position:absolute;left:-19px;top:0;width:38px;height:38px;border-radius:50%;background:radial-gradient(circle at 36% 28%,#ffffff 0,#ffe0d8 6%,rgba(255,120,90,0) 22%),radial-gradient(circle at 50% 50%,#ff5a3a 0,#e0200e 45%,#9a0c06 75%,#4a0402 100%);box-shadow:0 5px 8px rgba(0,0,0,.55),inset 0 -6px 10px rgba(60,0,0,.6),inset 0 4px 8px rgba(255,200,180,.35)}
.sl-lever.go .knob{animation:slKnobGo 1s ease-in-out infinite alternate}
@keyframes slKnobGo{100%{box-shadow:0 5px 8px rgba(0,0,0,.55),0 0 18px 6px rgba(255,90,40,.75),inset 0 -6px 10px rgba(60,0,0,.6)}}
.sl-lever.pull .rod{animation:slRod .55s cubic-bezier(.3,.7,.4,1)}.sl-lever.pull .knob{animation:slKnob .55s cubic-bezier(.3,.7,.4,1)}
@keyframes slRod{0%{transform:none}28%,45%{transform:scaleY(.38)}75%{transform:scaleY(1.06)}100%{transform:none}}
@keyframes slKnob{0%{transform:none}28%,45%{transform:translateY(32px) scale(1.06);filter:brightness(1.2)}75%{transform:translateY(-3px)}100%{transform:none}}
.sl-lever:disabled{cursor:default}.sl-lever:disabled .knob{filter:saturate(.75) brightness(.88)}
.sl-stops{flex:1;min-width:0;display:grid;grid-template-columns:repeat(3,1fr);gap:8px}
.sl-stop{position:relative;height:62px;border:4px solid transparent;border-radius:18px;padding:0;cursor:pointer;overflow:hidden;-webkit-tap-highlight-color:transparent;touch-action:manipulation;
  background:radial-gradient(90% 80% at 50% 35%,#2a2620,#0e0c08) padding-box,linear-gradient(#ffffff,#c4ccd6 25%,#6a7480 55%,#d8dde4 80%,#4a5460) border-box;box-shadow:0 5px 0 #14181c,0 8px 10px rgba(0,0,0,.45),inset 0 3px 6px rgba(0,0,0,.7);transition:transform .08s,box-shadow .08s}
.sl-stop i{position:absolute;left:50%;top:50%;width:min(44px,70%);aspect-ratio:1;transform:translate(-50%,-50%);border-radius:50%;background:radial-gradient(circle at 50% 60%,#4a2420,#1e0c0a 70%,#0a0404);box-shadow:inset 0 -3px 6px rgba(0,0,0,.8),0 0 0 3px #2a2620,0 0 0 4px #5a6470}
.sl-stop i::after{content:"";position:absolute;left:20%;right:20%;top:9%;height:34%;border-radius:50%;background:linear-gradient(rgba(255,255,255,.55),rgba(255,255,255,0))}
.sl-stop.on i{background:radial-gradient(circle at 50% 60%,#d8ffd0,#6aff5a 35%,#1aa01a 72%,#0a5a0a);box-shadow:inset 0 -3px 6px rgba(0,60,0,.6),0 0 0 3px #2a2620,0 0 0 4px #5a6470,0 0 16px 5px rgba(120,255,100,.8)}
.sl-cab.hunt .sl-stop.on i{background:radial-gradient(circle at 50% 60%,#ffe0f4,#ff7ad0 35%,#c21a8a 72%,#5a0a40);box-shadow:inset 0 -3px 6px rgba(60,0,30,.6),0 0 0 3px #2a2620,0 0 0 4px #5a6470,0 0 16px 5px rgba(255,120,220,.85)}
.sl-stop.on:active{transform:translateY(4px)}
/* 払い出し口・メダルを買う・素材（交換所） */
.sl-tray{flex:none;display:flex;align-items:center;gap:8px;height:50px}
.sl-mouth{flex:none;width:58px;height:40px;border-radius:10px 10px 20px 20px;background:linear-gradient(#e8ecf0,#8a94a0);box-shadow:inset 0 0 0 2px #4a5460;position:relative;overflow:hidden}
.sl-mouth::before{content:"";position:absolute;left:8px;right:8px;top:7px;height:12px;border-radius:7px;background:#14100c;box-shadow:inset 0 3px 4px #000}
.sl-mouth i{position:absolute;bottom:4px;width:13px;height:6px;border-radius:50%;background:radial-gradient(circle at 40% 30%,#fff,#c4ccd6 50%,#6a7480);opacity:0}
.sl-mouth.pay i{animation:slDrop .35s ease-in infinite}
@keyframes slDrop{0%{opacity:1;transform:translateY(-22px)}100%{opacity:1;transform:translateY(0)}}
.sl-buy{flex:1;min-width:0;height:48px;display:flex;align-items:center;justify-content:center;gap:4px;padding:0 6px;border:3px solid transparent;border-radius:16px;color:#5a2a04;font:900 min(16px,4.1vw) system-ui,sans-serif;white-space:nowrap;overflow:hidden;cursor:pointer;text-shadow:0 1px 0 rgba(255,255,255,.75);position:relative;
  background:linear-gradient(#fff8d0,#ffd84a 42%,#f0a818 70%,#ffc838) padding-box,linear-gradient(#8a5206,#d89a20 50%,#6a3a02) border-box;box-shadow:0 5px 0 #7a4404,0 8px 12px rgba(0,0,0,.35);-webkit-tap-highlight-color:transparent;touch-action:manipulation}
.sl-buy::before{content:"";position:absolute;left:6%;right:6%;top:3px;height:42%;border-radius:10px 10px 40% 40%/10px 10px 14px 14px;background:linear-gradient(rgba(255,255,255,.75),rgba(255,255,255,.08));pointer-events:none}
.sl-buy img.dc{flex:none;width:20px;height:20px}
.sl-buy:active:not(:disabled){transform:translateY(4px)}.sl-buy:disabled{filter:saturate(.25) brightness(.92);opacity:.6}
.sl-buy.go{animation:slBuy 1s ease-in-out infinite alternate}@keyframes slBuy{100%{box-shadow:0 5px 0 #7a4404,0 0 22px 4px rgba(255,214,60,.95)}}
.sl-mat{height:48px;padding:0 8px;border-radius:16px;gap:3px;font-size:13px;font-variant-numeric:tabular-nums}
.sl-mat img{width:20px;height:20px;image-rendering:pixelated;filter:drop-shadow(0 1px 0 #000)}
.sl-mat.new{animation:slBuy 1s ease-in-out 3 alternate}
@media (max-width:420px){.sl-mat .lb{display:none}.sl-title{visibility:hidden}} /* 上の帯の名前は、せまいと字が欠けるので出さない（名前は台の看板に大きく出ている） */ /* せまいスマホ：素材が 2 つ並ぶと「100 でメダル 10」が欠けるので、剣の絵だけにする */
/* 表・図鑑・交換所（PC は台の横、スマホは開く） */
.sl-pop{position:fixed;inset:0;display:none;place-items:center;background:rgba(0,0,0,.62);z-index:70}
.sl-pop.on{display:grid}
.sl-box{display:flex;flex-direction:column;gap:8px;width:min(380px,calc(100% - 20px));max-height:calc(100dvh - 40px);padding:12px;border-radius:16px;background:#fff6e6;border:3px solid #e8a04a;box-sizing:border-box}
.sl-tabs{flex:none;display:grid;grid-template-columns:repeat(3,1fr);gap:6px}
.sl-tabs button{height:40px;border:2px solid #e3b077;border-radius:12px;background:#fff;color:#7a4a1e;font:900 15px system-ui;white-space:nowrap;cursor:pointer}
.sl-tabs button.on{background:linear-gradient(#ffd84a,#f0a818);border-color:#a06a10;color:#4a2404}
.sl-pg{flex:1;min-height:0;overflow:auto;display:flex;flex-direction:column;gap:6px}
.sl-tr{display:flex;align-items:center;gap:6px;font-weight:900;font-size:14px;white-space:nowrap}
.sl-tr img{width:24px;height:24px;image-rendering:pixelated}.sl-tr span{flex:1;min-width:0;overflow:hidden}.sl-tr b{color:#c2400e}
.sl-box small{font-size:12px;font-weight:700;color:#7a4a1e;line-height:1.5;white-space:nowrap}
.sl-have{display:flex;justify-content:space-around;padding:6px;border-radius:12px;background:#3a2e52;color:#ffe27a;font:900 14px system-ui;white-space:nowrap}
.sl-have span{display:flex;align-items:center;gap:4px}.sl-have img{width:22px;height:22px;image-rendering:pixelated}
/* 装備（この台の中だけ）：編の帯・素材・3 つの装備・次の編へ */
.g2-head{display:flex;align-items:center;gap:8px;padding:6px 10px;border-radius:12px;background:linear-gradient(90deg,#3a2e52,#5a3a7a);color:#fff;white-space:nowrap;overflow:hidden}
.g2-head b{font:900 16px/1.2 system-ui;color:#ffe27a;text-shadow:0 1px 0 #000}
.g2-head span{font:800 12px/1.2 system-ui;color:#e8dcff}
.g2-head em{margin-left:auto;font:900 11px/1 system-ui;font-style:normal;padding:3px 8px;border-radius:999px;background:rgba(255,255,255,.16);color:#fff}
.sl-have span.dim{opacity:.4}
.g2-row{display:flex;align-items:center;gap:8px;padding:6px 8px;border-radius:12px;background:#fff;border:2px solid #ecd9a6}
.g2-row>img{flex:none;width:40px;height:40px;image-rendering:pixelated;border-radius:10px;background:radial-gradient(circle at 50% 40%,#5a4a7a,#1e1832);filter:drop-shadow(0 2px 0 rgba(0,0,0,.25))}
.g2-row>img.no{filter:grayscale(1) brightness(.6);opacity:.55}
.g2-row>span{flex:1;min-width:0;display:flex;flex-direction:column;gap:2px}
.g2-row>span>b{font-size:14px;color:#3a2a18;white-space:nowrap;overflow:hidden}
.g2-row>span>b small{margin-left:4px;font-size:12px;color:#c2400e}
.g2-row>span>i{display:flex;align-items:center;gap:6px;font-style:normal;font-size:12px;font-weight:800;color:#7a4a1e;white-space:nowrap;overflow:hidden}
.g2-row>span>i img{width:16px;height:16px;image-rendering:pixelated}
.g2-row>span>i u{text-decoration:none;color:#2a7a3a}
.g2-row button,.g2-next button{flex:none;height:38px;min-width:64px;padding:0 10px;border:2px solid #a06a10;border-radius:10px;background:linear-gradient(#ffd84a,#f0a818);color:#4a2404;font:900 14px system-ui;white-space:nowrap;cursor:pointer}
.g2-row button:disabled,.g2-next button:disabled{background:#e8e0d0;border-color:#c8b8a0;color:#9a8a74}
.g2-lv{display:flex;gap:3px}.g2-lv i{width:12px;height:6px;border-radius:2px;background:#e0d4bc}.g2-lv i.on{background:linear-gradient(#ffe27a,#e8a010)}
.g2-next{display:flex;align-items:center;gap:8px;padding:8px;border-radius:12px;background:#3a2e52;color:#ffe9b0;font:800 13px system-ui;white-space:nowrap}
.g2-next span{flex:1;min-width:0;overflow:hidden}
.g2-next button.go{animation:slBuy 1s ease-in-out infinite alternate}
.sl-zk{display:grid;grid-template-columns:repeat(3,1fr);gap:6px}
.sl-zk div{display:flex;flex-direction:column;align-items:center;gap:2px;padding:4px;border-radius:10px;background:#2a2042;color:#fff;min-width:0}
.sl-zk div img{width:100%;aspect-ratio:192/224;object-fit:contain}
.sl-zk div b{font-size:11px;white-space:nowrap;overflow:hidden;max-width:100%}
.sl-zk div small{color:#ffe27a;font-size:10px}
.sl-zk div.no img{filter:brightness(0) opacity(.55)}.sl-zk div.no b{color:#8a7aa4}
.sl-ti{display:flex;flex-wrap:wrap;gap:6px}
.sl-ti span{padding:3px 10px;border-radius:999px;background:linear-gradient(#ffe27a,#d89418);color:#4a2404;font:900 13px system-ui;white-space:nowrap}
.sl-ti span.no{background:#e8e0d0;color:#9a8a74}
.sl-pop .sl-close{flex:none;height:42px;border:2px solid #e3b077;border-radius:12px;background:#fff;color:#7a4a1e;font:900 15px system-ui;cursor:pointer}
.sl-side{flex:none;width:300px;align-self:center;display:none}
.sl-side .sl-box{width:100%;max-height:calc(100dvh - 90px)}
@media (min-width:900px){.sl-side{display:flex}.sl-help{display:none}.sl-col{flex-basis:520px}}
.sl-wait{position:fixed;inset:0;display:grid;place-items:center;background:#fff6e6;font:800 16px system-ui,sans-serif;color:#7a4a1e}
.sl-wait div{display:flex;flex-direction:column;align-items:center;gap:14px;white-space:nowrap}
@media (max-height:700px){.sl-deck{padding:6px;gap:6px}.sl-btn{height:42px}.sl-stop{height:54px}.sl-lever{height:80px}.sl-lever .arm{height:60px}.sl-lever .rod{height:38px}.sl-tray{height:46px}.sl-buy,.sl-mat{height:44px}.sl-head{height:34px}.sl-cab{gap:5px;padding:6px}.sl-lcd{min-height:108px}.sl-win{min-height:118px}}
@media (max-height:520px) and (orientation:landscape){
  .sl-col{flex:0 1 860px}.sl-side{display:none!important}.sl-help{display:block}
  .sl-cab{display:grid;grid-template-columns:minmax(0,1fr) minmax(250px,40%);grid-template-rows:auto minmax(0,1fr) minmax(0,1fr) auto;grid-template-areas:"head deck" "lcd deck" "win deck" "win tray";gap:6px 10px}
  .sl-head{grid-area:head;height:30px}.sl-lcd{grid-area:lcd;min-height:0}.sl-win{grid-area:win;min-height:0}.sl-deck{grid-area:deck;align-self:center}.sl-tray{grid-area:tray}}
/* 画面いっぱいの演出（半透明・台が隠れすぎない）。パチンコ風の字・4 文字を左上から右下へ（1 台目と同じ作り） */
[data-h="0"]{--m1:#e8f8ff;--m2:#4ab8ff;--m3:#0a4ac8;--m4:#6ad0ff;--dk:#06245e;--gl:#3ab4ff}
[data-h="1"]{--m1:#eaffe8;--m2:#4ae87a;--m3:#068a2e;--m4:#7aff9a;--dk:#04381a;--gl:#3aff8a}
[data-h="2"]{--m1:#fff0d8;--m2:#ff6a3a;--m3:#c80a06;--m4:#ff7a4a;--dk:#4a0202;--gl:#ff3a3a}
[data-h="3"]{--m1:#fffbe0;--m2:#ffd23a;--m3:#b86a04;--m4:#ffe070;--dk:#4a2a02;--gl:#ffd23a}
[data-h="4"]{--m1:#ffffff;--m2:#ffe680;--m3:#d88a08;--m4:#fff2a8;--dk:#2a0a4a;--gl:#ff7ad8}
.t3{--ts:30px;position:relative;display:inline-block;isolation:isolate;white-space:nowrap;font:italic 900 var(--ts)/1.15 system-ui,"Hiragino Sans","Yu Gothic UI",sans-serif;letter-spacing:.02em;transform:skewX(-6deg);animation:slT3 .75s cubic-bezier(.2,1,.4,1) both}
.t3::before,.t3::after{content:attr(data-t);position:absolute;left:0;top:0;font:inherit;letter-spacing:inherit;white-space:nowrap}
.t3::before{z-index:-2;color:#000;-webkit-text-stroke:calc(var(--ts) * .3) #000;text-shadow:.02em .02em 0 #000,.04em .04em 0 #000,.06em .06em 0 #000,.08em .08em 0 #000,.1em .1em 0 #000,0 0 .7em var(--gl,#fff)}
.t3::after{z-index:-1;color:var(--dk,#333);-webkit-text-stroke:calc(var(--ts) * .19) var(--dk,#333);text-shadow:.02em .02em 0 var(--dk,#333),.04em .04em 0 var(--dk,#333),.06em .06em 0 var(--dk,#333)}
.t3 s{position:absolute;left:0;top:0;z-index:0;text-decoration:none;color:#fff;-webkit-text-stroke:calc(var(--ts) * .09) #fff;white-space:nowrap}
.t3 i{position:relative;z-index:1;display:inline-block;font-style:inherit;color:transparent;background:linear-gradient(180deg,var(--m1,#fff) 0 18%,var(--m2,#ccc) 40%,var(--m3,#888) 58%,var(--m3,#888) 70%,var(--m4,#ccc) 100%);-webkit-background-clip:text;background-clip:text}
[data-h="4"] .t3 i{background-image:linear-gradient(180deg,#fff27a 0 18%,#ff9a3a 40%,#ff3ac8 64%,#7a5aff 100%)}
@keyframes slT3{0%{transform:skewX(-6deg) scale(3.2);opacity:0}32%{transform:skewX(-6deg) scale(.9);opacity:1}48%{transform:skewX(-6deg) scale(1.08)}60%{transform:skewX(-6deg) translateX(-5px)}68%{transform:skewX(-6deg) translateX(5px)}100%{transform:skewX(-6deg)}}
.sl-lcd .t3{--ts:min(28px,7vw)}
.sl-fx{position:absolute;inset:0;z-index:60;display:none;flex-direction:column;align-items:center;justify-content:center;gap:14px;overflow:hidden;pointer-events:none}
.sl-fx.on{display:flex;animation:slFx var(--fd,1.5s) ease both}
@keyframes slFx{0%{opacity:0}7%{opacity:1}82%{opacity:1}100%{opacity:0}}
.sl-fx .bg{position:absolute;inset:0;z-index:-2;opacity:.4;background:#04080c 50% 50%/cover no-repeat;image-rendering:pixelated;animation:slFxZ var(--fd,1.5s) ease-out both}
@keyframes slFxZ{0%{transform:scale(1.35)}100%{transform:scale(1.04)}}
.sl-fx::before{content:"";position:absolute;inset:0;z-index:-1;background:radial-gradient(70% 45% at 50% 50%,rgba(0,0,0,.7),rgba(0,0,0,.35) 85%)} /* 12/20 本人「背景がぼやけて文字が読めない」：文字のうしろは白く光らせず暗くする */
.sl-fx .fl{position:absolute;inset:0;z-index:-1;background:#fff;mix-blend-mode:screen;animation:slFl2 .28s ease-out both}
@keyframes slFl2{0%{opacity:.55}100%{opacity:0}}
.sl-fx .face{display:none;width:min(34vw,180px);aspect-ratio:1;border-radius:20px;background:#1a1428;box-shadow:0 0 0 4px #fff,0 0 0 8px var(--gl,#fff),0 0 34px var(--gl,#fff);animation:slFace .6s cubic-bezier(.2,1.5,.4,1) both}
.sl-fx.face-on .face{display:block}
@keyframes slFace{0%{transform:translateX(-120vw) rotate(-12deg)}100%{transform:none}}
.sl-fx .tx{position:relative;display:flex;justify-content:center;max-width:96%;padding:.3em .4em}
.sl-fx .w{position:relative;display:inline-flex;align-items:center;transform:skewX(-10deg) rotate(-4deg)}
.sl-fx .w .t3{transform:none;animation:slSlam .38s cubic-bezier(.2,1.4,.4,1) calc(var(--i) * .08s) both;filter:drop-shadow(0 .05em 0 #000) drop-shadow(0 0 .14em var(--gl,#fff))}
@keyframes slSlam{0%{transform:scale(2.8) translateY(-.4em);opacity:0}45%{transform:scale(.88);opacity:1}70%{transform:scale(1.07)}100%{transform:scale(1)}}
.sl-fx .t3 s{-webkit-text-stroke:calc(var(--ts) * .13) #fff}.sl-fx .t3::after{-webkit-text-stroke:calc(var(--ts) * .24) var(--dk,#333)}.sl-fx .t3::before{-webkit-text-stroke:calc(var(--ts) * .36) #000}
.sl-fx[data-h="2"] .t3 i,.sl-fx[data-h="3"] .t3 i{background-image:linear-gradient(180deg,#fff 0 14%,#fff27a 26%,#ffb020 42%,#e0200a 60%,#8a0a04 74%,#ff9a2a 100%)}
.sl-fx[data-h="2"],.sl-fx[data-h="3"]{--dk:#3a0400;--gl:#ff7a1a}
.sl-fx .w::before{content:"";position:absolute;left:-6%;right:-6%;top:-28%;bottom:-24%;z-index:-1;border-radius:50%;background:radial-gradient(50% 60% at 50% 60%,var(--gl,#fff),transparent 70%);filter:blur(10px);opacity:.22;mix-blend-mode:screen;animation:slAura .18s ease-in-out infinite alternate}
@keyframes slAura{0%{transform:scaleY(.94) translateY(2%)}100%{transform:scaleY(1.06) translateY(-3%)}}
.sl-fx .sp{position:absolute;left:50%;top:50%;width:6px;height:6px;margin:-3px;border-radius:50%;background:#fff;box-shadow:0 0 6px 2px var(--gl,#fff);opacity:0;animation:slSp .7s ease-out calc(.25s + var(--d)) both}
@keyframes slSp{0%{opacity:1;transform:translate(0,0) scale(1)}100%{opacity:0;transform:translate(var(--x),var(--y)) scale(.3)}}
.sl-fx .st{--ts:min(21vw,110px);position:relative;width:calc(var(--ts) * 3.9);height:calc(var(--ts) * 3.05);max-width:96vw}
.sl-fx .st .t3{--ts:inherit;position:absolute;left:calc(var(--i) * var(--ts) * .93);top:calc(var(--i) * var(--ts) * .62);transform:skewX(-8deg);animation:slTan .3s cubic-bezier(.2,1.5,.4,1) calc(var(--i) * .24s) both;filter:drop-shadow(0 .05em 0 #000) drop-shadow(0 0 .12em var(--gl,#fff))}
@keyframes slTan{0%{transform:skewX(-8deg) scale(3);opacity:0}55%{transform:skewX(-8deg) scale(.9);opacity:1}100%{transform:skewX(-8deg) scale(1)}}
.sl-fx .st.end .t3{animation:slTan .3s cubic-bezier(.2,1.5,.4,1) calc(var(--i) * .24s) both,slGlow .5s ease-out both}
@keyframes slGlow{0%{filter:brightness(1.6) drop-shadow(0 .05em 0 #000) drop-shadow(0 0 .3em #fff)}100%{filter:drop-shadow(0 .05em 0 #000) drop-shadow(0 0 .12em var(--gl,#fff))}}
.sl-fx[data-h="4"] .t3{animation:slTan .3s cubic-bezier(.2,1.5,.4,1) calc(var(--i) * .24s) both,slHue 1.2s linear 1s infinite}
/* 4 文字の突入（12/19 本人「左上・右上・左下・右下とダンダンダンダン。真ん中を奥に、左右を手前に、ちょっと斜め」）：2×2 の田の字。左の列は右へ、右の列は左へ向けて外側を手前に */
.sl-app .sl-fx .st.q4{--ts:min(29vw,150px);width:calc(var(--ts) * 2.35);height:calc(var(--ts) * 2.45);max-width:96vw;perspective:calc(var(--ts) * 5);transform-style:preserve-3d}
.sl-app .sl-fx .st.q4 .t3{position:absolute;left:var(--x);top:var(--y);transform:var(--tf);transform-origin:50% 50%;animation:slQ4 .3s cubic-bezier(.2,1.5,.4,1) calc(var(--i) * .24s) both}
.sl-app .sl-fx .st.q4 .t3:nth-child(1){--x:0px;--y:0px;--tf:rotateY(26deg) rotateZ(-6deg)}
.sl-app .sl-fx .st.q4 .t3:nth-child(2){--x:calc(var(--ts) * 1.2);--y:calc(var(--ts) * .04);--tf:rotateY(-26deg) rotateZ(6deg)}
.sl-app .sl-fx .st.q4 .t3:nth-child(3){--x:calc(var(--ts) * .04);--y:calc(var(--ts) * 1.22);--tf:rotateY(26deg) rotateZ(-6deg)}
.sl-app .sl-fx .st.q4 .t3:nth-child(4){--x:calc(var(--ts) * 1.22);--y:calc(var(--ts) * 1.26);--tf:rotateY(-26deg) rotateZ(6deg)}
@keyframes slQ4{0%{transform:var(--tf) translateZ(calc(var(--ts) * 2)) scale(1.6);opacity:0}55%{transform:var(--tf) scale(.9);opacity:1}100%{transform:var(--tf) scale(1)}}
.sl-app .sl-fx .st.q4.end .t3,.sl-app .sl-fx[data-h] .st.q4.end .t3{animation:slQ4 .3s cubic-bezier(.2,1.5,.4,1) calc(var(--i) * .24s) both,slGlow .5s ease-out both}
.sl-app .sl-fx[data-h="4"] .st.q4 .t3{animation:slQ4 .3s cubic-bezier(.2,1.5,.4,1) calc(var(--i) * .24s) both,slHue 1.2s linear 1s infinite}
/* ストップ（12/19 本人「ボタンの周りの枠はいらない。ボタンだけ」）：四角い台座をなくし、丸いボタンだけ */
.sl-app .sl-stop{border:none;border-radius:50%;background:none;box-shadow:none;overflow:visible}
.sl-app .sl-stop i{width:min(58px,92%,100%);max-height:100%;width:auto;height:min(58px,100%);aspect-ratio:1}
.sl-app .sl-stop.on:active{box-shadow:none}
.sl-fx .drop{display:flex;align-items:center;gap:10px;padding:8px 18px;border-radius:16px;background:rgba(10,6,18,.82);box-shadow:0 0 0 2px #ffd23a,0 0 18px #ffb020;color:#fff;font:900 min(22px,5.6vw)/1 system-ui;white-space:nowrap;animation:slSlam .4s cubic-bezier(.2,1.4,.4,1) .9s both}
.sl-fx .drop img{width:min(40px,10vw);height:min(40px,10vw);image-rendering:pixelated}
.sl-fx .drop b{color:#ffe27a}
/* 場面の切りかえ（12/19 本人「背景とか場面が変わる時はカットイン」・12/20「背景が急に変わる時がある。しっかりシーン切りかえ」）：液晶の中だけ。
   斬る（両すみから黒が閉じる → 斬撃の光 → 割れて開く）・黒い帯（液晶より広い帯が横切る）。どちらも 0.8 秒で、まん中の 0.16 秒は液晶をすき間なく隠す。その間に場面をかえる */
.h2-wipe{position:absolute;inset:0;z-index:21;pointer-events:none;display:none;overflow:hidden;border-radius:9px}
.h2-wipe.on{display:block}
.h2-wipe i{position:absolute;inset:0;background:#05030a}
.h2-wipe.slash i:nth-child(1){inset:-2px;clip-path:polygon(0 0,100% 0,0 100%);animation:h2SlA .8s cubic-bezier(.5,0,.3,1) both}
.h2-wipe.slash i:nth-child(2){inset:-2px;clip-path:polygon(100% -1%,101% 100%,-1% 101%);animation:h2SlB .8s cubic-bezier(.5,0,.3,1) both}
.h2-wipe.slash b{position:absolute;left:-10%;top:50%;width:120%;height:6px;margin-top:-3px;background:linear-gradient(90deg,transparent,#fff,#ffe27a,#fff,transparent);transform:rotate(-34deg);box-shadow:0 0 14px 4px rgba(255,240,180,.85);animation:h2SlL .8s ease-out both}
@keyframes h2SlA{0%{transform:translate(-101%,-101%)}35%,55%{transform:none}100%{transform:translate(-101%,-101%)}}
@keyframes h2SlB{0%{transform:translate(101%,101%)}35%,55%{transform:none}100%{transform:translate(101%,101%)}}
@keyframes h2SlL{0%,32%{opacity:0;transform:rotate(-34deg) scaleX(0)}42%{opacity:1;transform:rotate(-34deg) scaleX(1)}56%{opacity:0;transform:rotate(-34deg) scaleX(1)}100%{opacity:0}}
.h2-wipe.door i:nth-child(1){right:50%;background:linear-gradient(90deg,#1a1228,#3a2e52 85%,#d8a028 86%,#8a5a08);animation:h2DoorL .8s cubic-bezier(.5,0,.3,1) both}
.h2-wipe.door i:nth-child(2){left:50%;background:linear-gradient(270deg,#1a1228,#3a2e52 85%,#d8a028 86%,#8a5a08);animation:h2DoorR .8s cubic-bezier(.5,0,.3,1) both}
@keyframes h2DoorL{0%{transform:translateX(-100%)}35%,55%{transform:none}100%{transform:translateX(-100%)}}
@keyframes h2DoorR{0%{transform:translateX(100%)}35%,55%{transform:none}100%{transform:translateX(100%)}}
.h2-wipe.band i:nth-child(1){left:-60%;right:-60%;background:linear-gradient(100deg,transparent 0 4%,#05030a 16% 84%,transparent 96%);animation:h2Band .8s cubic-bezier(.45,0,.55,1) both}
.h2-wipe.band i:nth-child(2){display:none}
@keyframes h2Band{0%{transform:translateX(-100%)}40%,60%{transform:none}100%{transform:translateX(100%)}}
/* ボスのとどめの黒い帯（液晶の上下。js/slot2/lcd3d.js が開け閉めする） */
.h2-bar{position:absolute;left:0;right:0;height:12%;z-index:6;background:#000;transform:scaleY(0);pointer-events:none}
.h2-bar.t{top:0;transform-origin:50% 0}.h2-bar.b{bottom:0;transform-origin:50% 100%}
/* 連撃（12/20 本人「もっと演出」）：続けて当てた数。にじませない（ぼかしの影なし・黒いふち） */
.h2-cmb{position:absolute;left:6px;top:50px;z-index:7;display:none;align-items:baseline;gap:2px;font:italic 900 13px/1 system-ui;color:#fff;white-space:nowrap;pointer-events:none;-webkit-text-stroke:3px #000;paint-order:stroke fill;text-shadow:0 2px 0 #000}
.h2-cmb.on{display:flex}
.h2-cmb i{font-style:inherit;font-size:var(--cs,22px)}
.h2-cmb.c3{color:#ffe27a}.h2-cmb.c5{color:#ff9ad8}
.h2-cmb.pop{animation:h2Cmb .32s cubic-bezier(.2,1.6,.4,1)}
@keyframes h2Cmb{0%{transform:scale(1.9)}100%{transform:none}}
.sl-cab.cmb .sl-lcd{animation:h2CmbG .35s ease-out}
@keyframes h2CmbG{0%{box-shadow:0 0 0 3px #ffe27a,0 0 22px 6px rgba(255,200,60,.9)}100%{box-shadow:0 3px 8px rgba(0,0,0,.55),inset 0 0 0 2px #000}}
/* 飛ぶ素材・メダル（倒した相手から、右下の素材と上のメダルへ） */
.h2-fly{position:fixed;left:0;top:0;z-index:66;width:30px;height:30px;margin:-15px 0 0 -15px;pointer-events:none;image-rendering:pixelated;filter:drop-shadow(0 2px 0 rgba(0,0,0,.6))}
i.h2-fly{width:18px;height:18px;margin:-9px 0 0 -9px;border-radius:50%;background:radial-gradient(circle at 38% 34%,#fff,#d8dde4 50%,#8a94a0);box-shadow:inset 0 0 0 2px #6a7480}
.got{animation:h2Got .22s ease-out}
@keyframes h2Got{40%{transform:scale(1.18)}}
/* 扉（12/19 本人「扉をもっと扉っぽく。扉は上の映像のとこだけで大丈夫」）：液晶の中だけで閉じる・開く。
   厚い板 2 枚（木目・板の継ぎ目）・鉄の帯と鋲・輪の取っ手・合わさる所の影。閉まると揺れてほこり → 真ん中から光が漏れて開く。編で色と材質を少し変える */
.h2-door{position:absolute;inset:0;z-index:20;display:none;overflow:hidden;pointer-events:none;--w1:#7a4a22;--w2:#5e3618;--w3:#341a08;--bd:#3e424c;--bd2:#aab2be;--lt:#ffe9a8}
.h2-door[data-s="1"]{--w1:#c49a62;--w2:#a47a44;--w3:#6a4a22;--bd:#5a4024;--bd2:#f0d08a}
.h2-door[data-s="2"]{--w1:#4a3a3a;--w2:#2e2222;--w3:#160c0c;--bd:#6a1a0a;--bd2:#ff9a4a;--lt:#ffb070}
.h2-door[data-s="3"]{--w1:#4a3a6a;--w2:#30244a;--w3:#160c2a;--bd:#5a3a7a;--bd2:#dcb8ff;--lt:#e8c8ff}
.h2-door[data-s="4"]{--w1:#ece6d4;--w2:#cfc6aa;--w3:#8a8064;--bd:#b8902e;--bd2:#fff2b0;--lt:#ffffff}
.h2-door[data-s="5"]{--w1:#2a3466;--w2:#1c2450;--w3:#0c1030;--bd:#b8902e;--bd2:#fff2b0;--lt:#fff6c0}
.h2-door.on{display:block;animation:h2DSh .3s linear .45s}
.h2-door i{position:absolute;top:0;bottom:0;width:50.5%;box-sizing:border-box;
  background:radial-gradient(circle,var(--bd2) 0 2px,rgba(0,0,0,.6) 2.6px 3.2px,transparent 3.6px) 6px 21%/18px 8px repeat-x,radial-gradient(circle,var(--bd2) 0 2px,rgba(0,0,0,.6) 2.6px 3.2px,transparent 3.6px) 6px 79%/18px 8px repeat-x,
    linear-gradient(transparent 0 15%,var(--bd2) 15% 16%,var(--bd) 16% 26%,rgba(0,0,0,.55) 26% 27.5%,transparent 27.5% 72.5%,var(--bd2) 72.5% 73.5%,var(--bd) 73.5% 83.5%,rgba(0,0,0,.55) 83.5% 85%,transparent 85%),
    repeating-linear-gradient(90deg,transparent 0 calc(25% - 2px),rgba(0,0,0,.55) calc(25% - 2px) 25%),
    repeating-linear-gradient(90deg,var(--w1) 0 5px,var(--w2) 5px 6px,var(--w1) 6px 13px,var(--w3) 13px 14px,var(--w1) 14px 19px),var(--w1);
  animation:h2DcL .45s cubic-bezier(.6,0,.9,.5) both,h2DoL .55s cubic-bezier(.5,0,.3,1) 1.1s forwards}
.h2-door i::before{content:"";position:absolute;inset:0;background:repeating-linear-gradient(0deg,rgba(255,255,255,.05) 0 2px,transparent 2px 6px),linear-gradient(rgba(255,255,255,.1),transparent 40%,rgba(0,0,0,.35))}
.h2-door .l{left:0;box-shadow:inset -10px 0 10px -4px rgba(0,0,0,.75),inset 3px 0 0 rgba(0,0,0,.4)}
.h2-door .r{right:0;box-shadow:inset 10px 0 10px -4px rgba(0,0,0,.75),inset -3px 0 0 rgba(0,0,0,.4);animation-name:h2DcR,h2DoR}
.h2-door u{position:absolute;top:50%;width:16px;height:16px;margin-top:-8px;border:3px solid var(--bd2);border-radius:50%;box-shadow:0 2px 0 rgba(0,0,0,.6),inset 0 1px 1px rgba(0,0,0,.5)}
.h2-door u::before{content:"";position:absolute;left:50%;top:-9px;width:10px;height:10px;margin-left:-5px;border-radius:3px;background:var(--bd);box-shadow:inset 0 0 0 2px var(--bd2)}
.h2-door .l u{right:12px}.h2-door .r u{left:12px}
.h2-door b{position:absolute;left:50%;top:0;bottom:0;width:8px;margin-left:-4px;background:linear-gradient(90deg,transparent,var(--lt),#fff,var(--lt),transparent);box-shadow:0 0 18px 8px var(--lt);opacity:0;animation:h2DLt .5s ease-out .75s both}
.h2-door s{position:absolute;bottom:-6px;width:40%;height:34%;border-radius:50%;background:radial-gradient(closest-side,rgba(210,190,160,.85),rgba(160,140,120,.45) 55%,transparent);opacity:0;animation:h2DDust .8s ease-out .45s both}
.h2-door s:nth-of-type(1){left:6%;--dx:-26%}.h2-door s:nth-of-type(2){left:30%;--dx:0%;height:24%}.h2-door s:nth-of-type(3){right:6%;--dx:26%}
@keyframes h2DcL{0%{transform:translateX(-101%)}86%{transform:translateX(0)}93%{transform:translateX(-1.8%)}100%{transform:translateX(0)}}
@keyframes h2DcR{0%{transform:translateX(101%)}86%{transform:translateX(0)}93%{transform:translateX(1.8%)}100%{transform:translateX(0)}}
@keyframes h2DoL{0%{transform:translateX(0)}100%{transform:translateX(-101%)}}
@keyframes h2DoR{0%{transform:translateX(0)}100%{transform:translateX(101%)}}
@keyframes h2DSh{0%,100%{transform:none}20%{transform:translate(2px,-2px)}40%{transform:translate(-2px,1px)}60%{transform:translate(1px,2px)}80%{transform:translate(-1px,-1px)}}
@keyframes h2DLt{0%{opacity:0;transform:scaleX(.2)}55%{opacity:1;transform:scaleX(1)}75%{opacity:1}100%{opacity:0;transform:scaleX(3)}}
@keyframes h2DDust{0%{opacity:0;transform:translate(0,30%) scale(.4)}25%{opacity:1}100%{opacity:0;transform:translate(var(--dx),-25%) scale(1.5)}}
/* 編のカットイン（12/19 本人「各編用のカットイン」）：編の景色・強敵の顔・立体の字 */
.h2-ch{position:absolute;inset:0;z-index:61;display:none;flex-direction:column;align-items:center;justify-content:center;gap:6px;overflow:hidden;pointer-events:none}
.h2-ch.on{display:flex;animation:slFx 2.8s ease both}
.h2-ch .bg{position:absolute;inset:0;z-index:-2;background:#05030a 50% 50%/cover no-repeat;image-rendering:pixelated;opacity:.82;animation:slFxZ 2.8s ease-out both}
.h2-ch::before{content:"";position:absolute;inset:0;z-index:-1;background:linear-gradient(transparent 30%,rgba(5,3,10,.75) 75%)}
.h2-ch .face{width:min(62vw,300px);aspect-ratio:192/224;object-fit:contain;image-rendering:pixelated;filter:drop-shadow(0 0 18px var(--gl,#fff)) drop-shadow(0 6px 0 rgba(0,0,0,.5));animation:h2Face .7s cubic-bezier(.2,1.4,.4,1) .15s both}
@keyframes h2Face{0%{transform:translateY(40px) scale(1.5);opacity:0}100%{transform:none;opacity:1}}
.h2-ch .c1{--ts:min(7vw,34px);animation-delay:.5s}
.h2-ch .c2{--ts:min(13vw,62px);animation-delay:.75s}
.sl-app.shk .sl-body{animation:slShake .1s steps(2) 8}.sl-app.tap .sl-body{animation:slShake .06s steps(2) 3}
@keyframes slShake{50%{transform:translate(2px,-2px)}}
`;

export function showLocked(root) {
  const st = document.createElement('style'); st.textContent = CSS + BRUSH_CSS + AUTO_CSS; setTimeout(() => brushPreload(['狩猟開始', '討伐成功', '連続狩猟', '強敵乱入']), 1200); document.head.append(st);
  root.innerHTML = `<div class="sl-wait"><div><span>秘境ハンターは準備中です</span><a class="sl-back" href="play?tab=arcade">${BACK}<span>遊ぶへ</span></a></div></div>`;
}

const ENE = (k) => ENEMIES[k] || { name: k, look: { kind: 'mob', mob: 'zombie' } };
const PAYROWS = (S) => [['r7', `${S.pay.big} 枚＋狩りラッシュ`], ['b7', `${S.pay.pre} 枚＋強敵ラッシュ`], ['bar', '狩りのチャンス'], ['kou', `${S.pay.kou} 枚`], ['uro', `${S.pay.uro} 枚`], ['kiba', `${S.pay.kiba} 枚`], ['hone', `${S.pay.hone} 枚`], ['yaku', 'もう 1 回ただ']];

export function openSlot2(root, opts = {}) {
  const st = document.createElement('style'); st.textContent = CSS + BRUSH_CSS + AUTO_CSS; setTimeout(() => brushPreload(['狩猟開始', '討伐成功', '連続狩猟', '強敵乱入']), 1200); document.head.append(st);
  const live = typeof opts.backend === 'function', info = opts.info || {};
  const S = R.slot2Cfg(info.cfg || {}), BUY = { coin: 100, medal: 10, ...(info.buy || {}) };
  const matImg = (k) => `<img src="${sprURL(k, 2)}" alt="${R.MAT_NAME[k]}">`;
  const tblHtml = () => `${PAYROWS(S).map(([k, t]) => `<div class="sl-tr">${[k, k, k].map((x) => `<img src="${sprURL(x, 2)}" alt="${R.NAME[x]}">`).join('')}<span></span><b>${t}</b></div>`).join('')}
    <small>払い出し＝表の数 × かけた枚数</small><small>狩りの間はメダルを使わない（回すのはただ）</small><small>そろった役でダメージ：骨 ${S.dmg.hone}・牙 ${S.dmg.kiba}・ウロコ ${S.dmg.uro}・鉱石 ${S.dmg.kou}</small><small>ラッシュの赤7 は会心 ${S.dmg.big}・薬草は回避</small><small>はずれは相手の攻撃。耐えられないと終わり</small><small>強い相手ほど続きやすく、ごほうびも大きい</small>`;
  root.innerHTML = `<div class="sl-app">
  <div class="sl-fx" aria-hidden="true"><i class="bg"></i><i class="fl"></i><img class="face" alt=""><span class="tx"></span></div>
  <div class="h2-ch" aria-hidden="true"><i class="bg"></i><img class="face" alt=""><span class="cw1"></span><span class="cw2"></span></div>
  <div class="sl-top"><a class="sl-back" href="play?tab=arcade">${BACK}<span>もどる</span></a><b class="sl-title">秘境ハンター</b><button type="button" class="sl-snd" aria-label="音"></button><button type="button" class="sl-snd sl-help" aria-label="払い出しの表・図鑑・装備">？</button><div class="sl-wal"><span class="sl-cnt" aria-label="持っているメダル"><i></i><span>0</span></span><span class="sl-ic" aria-label="持っている島コイン">${IC_COIN}島コイン <span>0</span></span></div></div>
  <div class="sl-body"><div class="sl-col"><div class="sl-cab">
    <div class="sl-head"><span class="sl-bulb t" aria-hidden="true">${'<i></i>'.repeat(18)}</span><span class="sl-bulb b" aria-hidden="true">${'<i></i>'.repeat(18)}</span><div class="sl-name"><b>秘境ハンター</b></div><span class="h2-lap"></span><div class="sl-say" role="status" aria-live="polite"></div></div>
    <div class="sl-lcd" aria-hidden="true"><span class="h2-mode"></span><span class="h2-life"></span><div class="h2-foe"><b></b><span class="h2-hp"><i></i></span></div><b class="sl-cap"></b><div class="sl-info"><span class="sl-bl"><i>1</i><i>2</i><i>3</i></span><span class="sl-mode"></span><span class="sl-pay">払い出し<b>0</b></span></div></div>
    <div class="sl-win"><div class="sl-lnum"><i data-l="1">2</i><i data-l="0">1</i><i data-l="2">3</i></div><div class="sl-reels"><canvas></canvas></div><div class="sl-lnum"><i data-l="3">4</i><i data-l="-1" style="visibility:hidden"></i><i data-l="4">5</i></div></div>
    <div class="sl-deck">
      <div class="sl-row"><button type="button" class="sl-btn sl-bet sl-1">1 BET</button><span class="sl-slot" aria-hidden="true"><i class="md"></i></span><button type="button" class="sl-btn sl-bet sl-max">MAX BET</button>${AUTO_BTN}</div>
      <div class="sl-ctl"><button type="button" class="sl-lever" aria-label="レバー"><span class="plate"></span><span class="gro"></span><span class="arm"><span class="rod"></span><span class="knob"></span></span></button><div class="sl-stops">${[0, 1, 2].map((i) => `<button type="button" class="sl-stop" data-r="${i}" aria-label="ストップ ${i + 1}"><i></i></button>`).join('')}</div></div>
    </div>
    <div class="sl-tray"><span class="sl-mouth" aria-hidden="true"><i style="left:14px"></i><i style="left:30px;animation-delay:.12s"></i><i style="left:22px;animation-delay:.22s"></i></span><button type="button" class="sl-buy">${IC_COIN}<span>${BUY.coin} でメダル ${BUY.medal}</span></button><button type="button" class="sl-mat" aria-label="素材と装備"></button></div>
  </div></div><aside class="sl-side"></aside></div>
  <div class="sl-pop"></div></div>`;
  const $ = (s) => root.querySelector(s), $$ = (s) => [...root.querySelectorAll(s)];
  const app = $('.sl-app'), cab = $('.sl-cab'), cv = $('.sl-reels canvas'), g = cv.getContext('2d'), cntN = $('.sl-cnt span'), icN = $('.sl-ic span'), sayEl = $('.sl-say'), modeEl = $('.sl-mode'), payEl = $('.sl-pay b');
  const lever = $('.sl-lever'), stops = $$('.sl-stop'), bet1 = $('.sl-1'), betMax = $('.sl-max'), buyBtn = $('.sl-buy'), sndBtn = $('.sl-snd'), pop = $('.sl-pop'), mouth = $('.sl-mouth'), blI = $$('.sl-bl i'), lnI = $$('.sl-lnum i'), matBtn = $('.sl-mat');
  $('.sl-lcd').insertAdjacentHTML('beforeend', '<div class="h2-door" aria-hidden="true"><i class="l"><u></u></i><i class="r"><u></u></i><b></b><s></s><s></s><s></s></div><div class="h2-wipe" aria-hidden="true"><i></i><i></i><b></b></div><b class="h2-cmb" aria-hidden="true"><i></i>連撃</b>');
  const lcdEl = $('.sl-lcd'), hMode = $('.h2-mode'), hLife = $('.h2-life'), hFoe = $('.h2-foe'), lapEl = $('.h2-lap');
  const drawSnd = () => { const on = soundOn(); sndBtn.innerHTML = SPK(on); sndBtn.classList.toggle('off', !on); };
  sndBtn.onclick = () => { setSound(!soundOn()); drawSnd(); if (!soundOn()) loopStop(); }; drawSnd();

  // ---------- 持ち物と状態 ----------
  let W = { n: live ? Math.max(0, Math.floor(Number(info.medals) || 0)) : 100, c: live ? Math.max(0, Math.floor(Number(opts.coin) || 0)) : 10000 };
  const obj = (x) => (x && typeof x === 'object' && !Array.isArray(x) ? x : {});
  let st0 = { ...R.ST0, ...obj(info.st) }, mat = { ...obj(info.mat) }, zk = { ...obj(info.zk) }, ti = Array.isArray(info.ti) ? info.ti.slice() : [];
  let gear = R.normGear(info.gear); const fxG = () => R.gearFx(gear); // 装備（この台の中だけ）
  // 二周目（12/20 本人「二周目を作って」）：まず管理者（W.me.staff）だけ。手元の見本でも見られる。lp＝今の周（0＝一周目）・lz＝その周の図鑑
  const staff = !live || !!opts.staff;
  let lp = staff ? R.normLap(info.lp) : 0, lz = { ...obj(info.lz) };
  const SL = () => R.lapCfg(S, lp); // 見本で回す時の数（二周目は相手が強い）
  const nm = (k) => (lp > 0 ? '真・' : '') + ENE(k).name; // 二周目の相手は名前に「真」
  const tierNow = () => (st0.md === 'c' ? 0 : st0.t >= 0 ? st0.t : R.tierOf(st0.mon)); // 数を決める段（見た目は編で変わる）
  const dmgShow = (d) => Math.round(d * (10 + 5 * fxG().tw)); // ダメージの数字（装備が強いほど大きく見せる）
  let left = Number.isFinite(info.left) ? info.left : S.perDay;
  let bet = 0, lastBet = 3, phase = 'idle', res = null, pending = false, buying = false, busy = false, forceFlag = null, lastPay = 0;
  const hunting = () => st0.md === 'c' || st0.md === 'r';
  const RL = [0, 1, 2].map((i) => ({ x: [3, 9, 14][i], v: 0, spin: false, tgt: null, stop: null, bounce: 0 }));
  const SPEED = 22;
  let sayT = 0; const say = (h, sec = 2.4, big = false) => { sayEl.innerHTML = h; sayEl.classList.add('on'); sayEl.classList.toggle('win', !!big); sayT = sec; };

  // ---------- 液晶（立体） ----------
  let stage = null, face = '';
  const stageP = import('./lcd3d.js').then((m) => { stage = m.createHuntStage(lcdEl, { skin: opts.skin || 'skins/skin_012.png', slim: !!opts.slim, chibi: !!opts.chibi }); stage.setStage(gear.s); stage.setLap(lp); if (hunting() && st0.mon) stage.appear(st0.mon, ENE(st0.mon).look, R.tierOf(st0.mon), 'drop'); setTimeout(() => { try { face = stage.portrait(); } catch (e) { /* 顔はなくてもよい */ } }, 1500); return stage; }).catch((e) => { console.error('slot2: 液晶', e); return null; });
  const lcdHud = () => {
    const h = hunting();
    hMode.classList.toggle('on', h); hMode.classList.toggle('r', st0.md === 'r');
    hMode.textContent = st0.md === 'c' ? `狩りのチャンス 残り ${st0.g} 回` : st0.md === 'r' ? `狩りラッシュ ${st0.k + 1} 体目` : '';
    hLife.classList.toggle('on', st0.md === 'r'); hLife.innerHTML = st0.md === 'r' ? Array.from({ length: st0.ml }, (_, i) => `<i class="${i < st0.lf ? '' : 'off'}"></i>`).join('') : '';
    hFoe.classList.toggle('on', h && !!st0.mon);
    if (h && st0.mon) { const t = tierNow(); hFoe.querySelector('b').innerHTML = `${lp > 0 ? '<em class="lp">真</em>' : ''}<em class="t${t}">${R.TIER_NAME[t]}</em>${ENE(st0.mon).name}`; hFoe.querySelector('.h2-hp i').style.width = Math.max(0, st0.hp / Math.max(1, st0.mh) * 100) + '%'; }
  };
  const heat = (h, cap) => { if (h == null) { delete lcdEl.dataset.h; $('.sl-cap').innerHTML = ''; return; } lcdEl.dataset.h = String(h); $('.sl-cap').innerHTML = cap ? t3(cap) : ''; };

  // ---------- 画面いっぱいの演出（1 台目と同じ作り：半透明・パチンコ風の字・4 文字の階段） ----------
  const fxEl = $('.sl-fx'); let fxTm = 0, stairEnd = 0, stTm = [];
  const caveBg = import('../dungeon/cavebg.js').then((m) => m.caveScene(200, 180, 'cave-wide', { torch: false })).catch(() => '');
  const artP = {}; // モンスターの絵（冒険のカードと同じ作り：js/dungeon/sprites.js）
  const monArt = (k) => (artP[k] = artP[k] || import('../dungeon/sprites.js').then((m) => m.spriteOf(ENE(k).look, 'left')).catch(() => ''));
  async function fx(h, tx, { sec = 1.5, stair = false, faceOn = false, extra = '' } = {}) {
    if (!stair && Date.now() < stairEnd) return;
    if (stair) stairEnd = Date.now() + sec * 1000;
    fxEl.classList.remove('on', 'face-on'); void fxEl.offsetWidth;
    fxEl.dataset.h = String(h); fxEl.style.setProperty('--fd', sec + 's');
    const bg = await caveBg; fxEl.querySelector('.bg').style.backgroundImage = bg ? `url(${bg})` : '';
    if (faceOn && face) { fxEl.querySelector('.face').src = face; fxEl.classList.add('face-on'); }
    const cs = [...(tx || '')], txEl = fxEl.querySelector('.tx'), ts = 'min(100px,' + Math.min(17, 80 / Math.max(4, cs.length)).toFixed(1) + 'vw)';
    const sp = (n) => Array.from({ length: n }, (_, i) => { const a = i / n * 6.283, r = 70 + (i % 3) * 30; return `<i class="sp" style="--x:${Math.round(Math.cos(a) * r * 1.6)}px;--y:${Math.round(Math.sin(a) * r)}px;--d:${(i % 4) * 0.05}s"></i>`; }).join('');
    for (const x of fxEl.querySelectorAll('.bq-ray,.bq-sp')) x.remove();
    const bw = stair ? brushWord(tx) : null; // 毛筆の字（赤い面・金のふち・厚み）。絵がまだなら立体の字
    if (stair && bw) { txEl.innerHTML = `<span class="st q4 bq">${bw.map((u, i) => `<b class="t3" style="--i:${i}"><img src="${u}" alt="${cs[i]}"></b>`).join('')}</span>`; txEl.insertAdjacentHTML('beforebegin', brushBack()); }
    else if (stair) txEl.innerHTML = `<span class="st q4">${cs.map((c, i) => t3(c).replace('class="t3"', `class="t3" style="--i:${i}"`)).join('')}</span>`;
    else txEl.innerHTML = tx ? `<span class="w">${cs.map((c, i) => t3(c).replace('class="t3"', `class="t3" style="--i:${i};--ts:${ts}"`)).join('')}${sp(14)}</span>` : '';
    for (const e of fxEl.querySelectorAll('.drop')) e.remove();
    if (extra) fxEl.insertAdjacentHTML('beforeend', extra);
    fxEl.classList.add('on'); if (h >= 2) { app.classList.remove('shk'); void app.offsetWidth; app.classList.add('shk'); }
    clearTimeout(fxTm); fxTm = setTimeout(() => { fxEl.classList.remove('on', 'face-on'); app.classList.remove('shk'); }, sec * 1000 + 50);
    for (const t of stTm) clearTimeout(t); stTm = [];
    if (stair) { // 1 文字ごとに「タン」：音と小さな揺れ。最後に全体が光る
      app.classList.remove('shk');
      cs.forEach((_, i) => stTm.push(setTimeout(() => { snd('C_Shutter_Bass', { vol: 0.7, rate: 1 + i * 0.06 }); app.classList.remove('tap'); void app.offsetWidth; app.classList.add('tap'); }, i * 240 + 90)));
      stTm.push(setTimeout(() => { fxEl.querySelector('.st')?.classList.add('end'); snd('F01_LockOn', { vol: 0.5 }); }, cs.length * 240 + 120));
    }
  }
  const stair = (word, h, extra = '') => fx(h, word, { sec: 2.8, stair: true, extra });
  // 場面の切りかえ（12/19 本人「場面が変わる時はカットイン」）：slash（斬って割れる）・door（扉が閉じて開く）・band（黒い帯がはしる）。0.7〜0.8 秒
  const wipeEl = $('.h2-wipe'); let wipeTm = 0;
  const doorEl = $('.h2-door'); let doorTm = 0;
  function wipe(kind = 'band') {
    if (kind === 'door') { // 液晶の中だけ：重く閉まる（ドン・揺れ・ほこり）→ 光が漏れて開く。1.65 秒
      doorEl.dataset.s = String(gear.s); doorEl.classList.remove('on'); void doorEl.offsetWidth; doorEl.classList.add('on');
      snd('A_Air_Bass', { vol: 0.35, rate: 0.6 }); snd('C_Shutter_Bass', { vol: 0.95, rate: 0.6, at: 0.42 }); hsfx('h2_hit', { vol: 0.6, rate: 0.55, at: 0.43 }); snd('A_Air_Bass', { vol: 0.4, rate: 0.75, at: 1.1 });
      clearTimeout(doorTm); doorTm = setTimeout(() => doorEl.classList.remove('on'), 1700);
      return sleep(600); // 閉じた所で、次の場面にかえる
    }
    wipeEl.className = 'h2-wipe'; void wipeEl.offsetWidth; wipeEl.className = 'h2-wipe on ' + kind;
    if (kind === 'slash') hsfx('h2_slash', { vol: 0.9, at: 0.28 }); else snd('A_Air_Bass', { vol: 0.7 });
    clearTimeout(wipeTm); wipeTm = setTimeout(() => { wipeEl.className = 'h2-wipe'; }, 850);
    return sleep(kind === 'slash' ? 360 : 400); // 液晶がすき間なく隠れている間（slash 0.28〜0.44 秒・band 0.32〜0.48 秒）に、次の場面にかえる
  }
  // 編のカットイン（12/19 本人「各編用のカットイン」）：次の編へ進んだ時と、その編で初めてラッシュに入った時
  const chEl = $('.h2-ch'), chSeen = new Set(); let chTm = 0;
  const CH_FILTER = ['none', 'sepia(.85) saturate(1.8) hue-rotate(-12deg) brightness(1.1)', 'sepia(.7) saturate(3.2) hue-rotate(-28deg) brightness(1.05)', 'hue-rotate(70deg) saturate(1.6)', 'hue-rotate(170deg) saturate(1.4) brightness(1.35)'];
  CH_FILTER.push('hue-rotate(205deg) saturate(1.3) brightness(.75)'); // 真章 星の頂編（二周目から）：夜空の色
  const CH_GLOW = ['#9ad8ff', '#ffd27a', '#ff6a3a', '#c07aff', '#ffffff', '#fff27a'];
  async function chapter(s) {
    chSeen.add(s);
    const bg = await caveBg, k = R.STAGE_FACE[s];
    chEl.querySelector('.bg').style.cssText = `background-image:${bg ? `url(${bg})` : 'none'};filter:${CH_FILTER[s]}`;
    chEl.style.setProperty('--gl', CH_GLOW[s]); chEl.dataset.h = String(s >= 4 ? 4 : 3);
    const im = chEl.querySelector('.face'); im.removeAttribute('src'); im.style.visibility = 'hidden'; im.style.filter = lp > 0 ? `${LAP_FILTER(lp)} drop-shadow(0 0 18px ${CH_GLOW[s]}) drop-shadow(0 6px 0 rgba(0,0,0,.5))` : '';
    monArt(k).then((u) => { if (u) { im.src = u; im.style.visibility = ''; } });
    chEl.querySelector('.cw1').innerHTML = t3(R.CHAPTER[s]).replace('class="t3"', 'class="t3 c1"');
    chEl.querySelector('.cw2').innerHTML = t3(R.STAGE_NAME[s]).replace('class="t3"', 'class="t3 c2"');
    chEl.classList.remove('on'); void chEl.offsetWidth; chEl.classList.add('on');
    snd('F01_LockOn', { vol: 0.6 }); hsfx('h2_boss', { vol: 0.75, at: 0.2 }); snd('F04_Rainbow', { vol: 0.5, at: 0.8 });
    clearTimeout(chTm); chTm = setTimeout(() => chEl.classList.remove('on'), 2850);
    await sleep(2700);
  }
  // 周のカットイン（二周目から）：色違いの強敵（天翼の守護者）・「秘境ハンター」「二周目」。景色も周の色に
  const LAP_FILTER = (n) => `hue-rotate(${R.LAP_HUE(n)}deg) saturate(1.3)`;
  async function lapIn(n) {
    const bg = await caveBg, k = 'r_angel';
    chEl.querySelector('.bg').style.cssText = `background-image:${bg ? `url(${bg})` : 'none'};filter:${LAP_FILTER(n)} brightness(.7)`;
    chEl.style.setProperty('--gl', '#ffd23a'); chEl.dataset.h = '4';
    const im = chEl.querySelector('.face'); im.removeAttribute('src'); im.style.visibility = 'hidden'; im.style.filter = `${LAP_FILTER(n)} drop-shadow(0 0 18px #ffd23a) drop-shadow(0 6px 0 rgba(0,0,0,.5))`;
    monArt(k).then((u) => { if (u) { im.src = u; im.style.visibility = ''; } });
    chEl.querySelector('.cw1').innerHTML = t3('秘境ハンター').replace('class="t3"', 'class="t3 c1"');
    chEl.querySelector('.cw2').innerHTML = t3(R.LAP_NAME[n]).replace('class="t3"', 'class="t3 c2"');
    chEl.classList.remove('on'); void chEl.offsetWidth; chEl.classList.add('on');
    snd('F01_LockOn', { vol: 0.6 }); hsfx('h2_boss', { vol: 0.85, at: 0.2 }); snd('F04_Rainbow', { vol: 0.6, at: 0.8 });
    clearTimeout(chTm); chTm = setTimeout(() => chEl.classList.remove('on'), 2850);
    await sleep(2700);
  }
  const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));
  // 飛ぶ素材・メダル（12/20 本人「もっと演出」）：倒した相手の所から、受け取る所（右下の素材・上のメダル）へ弧をえがいて飛ぶ。着いたら受け取る所が弾む
  function fly(from, toEl, n, { img = '', delay = 0, step = 70 } = {}) {
    if (!from || !toEl || !(n > 0) || !toEl.getClientRects().length) return;
    const r = toEl.getBoundingClientRect(), tx = r.left + r.width / 2, ty = r.top + r.height / 2;
    for (let i = 0; i < n; i++) {
      const e = document.createElement(img ? 'img' : 'i'); e.className = 'h2-fly'; if (img) { e.src = img; e.alt = ''; }
      const sx = from.x + (Math.random() - 0.5) * 40, sy = from.y + (Math.random() - 0.5) * 30, mx = (sx + tx) / 2 + (Math.random() - 0.5) * 60, my = Math.min(sy, ty) - 60 - Math.random() * 40;
      e.style.transform = `translate(${sx}px,${sy}px) scale(0)`; app.append(e);
      const a = e.animate([{ transform: `translate(${sx}px,${sy}px) scale(0)` }, { transform: `translate(${sx}px,${sy - 18}px) scale(1.3)`, offset: 0.18 }, { transform: `translate(${mx}px,${my}px) scale(1.1)`, offset: 0.55 }, { transform: `translate(${tx}px,${ty}px) scale(.7)` }], { duration: 720, delay: delay + i * step, easing: 'ease-in', fill: 'both' });
      a.onfinish = () => { e.remove(); toEl.classList.remove('got'); void toEl.offsetWidth; toEl.classList.add('got'); sfx(img ? 'arc-small' : 'arc-insert', { vol: 0.25, rate: 1.2 + (i % 4) * 0.05 }); };
    }
  }
  const medalFly = (from, win, delay = 0) => fly(from, $('.sl-cnt'), Math.min(12, Math.ceil(win / 4)), { delay, step: 55 });
  // 連撃：続けてダメージを入れた数（はずれ・ガードされた・逃げられた・負けで 0 に）。2 からは液晶の左上、3 で金、5 で桃色になって大きく
  let combo = 0; const cmbEl = $('.h2-cmb');
  function setCombo(n) {
    combo = n; const on = n >= 2 && hunting();
    cmbEl.classList.toggle('on', on); if (!on) return;
    cmbEl.querySelector('i').textContent = String(n); cmbEl.style.setProperty('--cs', Math.min(30, 18 + n * 2) + 'px');
    cmbEl.classList.toggle('c3', n >= 3); cmbEl.classList.toggle('c5', n >= 5);
    cmbEl.classList.remove('pop'); void cmbEl.offsetWidth; cmbEl.classList.add('pop');
    if (n >= 3) { cab.classList.remove('cmb'); void cab.offsetWidth; cab.classList.add('cmb'); snd('B05_Pin', { vol: 0.45, rate: Math.min(1.8, 1 + n * 0.07) }); }
  }

  // ---------- リールを描く（1 台目と同じ） ----------
  let cw = 0, chh = 0, dpr = 1, winLines = [], winT = 0;
  function fit() { const r = cv.getBoundingClientRect(); dpr = Math.min(2, devicePixelRatio || 1); cw = Math.max(1, Math.round(r.width * dpr)); chh = Math.max(1, Math.round(r.height * dpr)); cv.width = cw; cv.height = chh; }
  new ResizeObserver(fit).observe(cv); fit();
  function draw() {
    g.imageSmoothingEnabled = false;
    const gap = Math.round(4 * dpr), rw = (cw - gap * 2) / 3, ch = chh / 3;
    g.fillStyle = '#140c04'; g.fillRect(0, 0, cw, chh);
    for (let r = 0; r < 3; r++) {
      const x0 = Math.round(r * (rw + gap)), L = RL[r];
      const bg = g.createLinearGradient(0, 0, 0, chh); bg.addColorStop(0, '#b0a898'); bg.addColorStop(0.18, '#fbf6ec'); bg.addColorStop(0.5, '#fffdf6'); bg.addColorStop(0.82, '#fbf6ec'); bg.addColorStop(1, '#b0a898');
      g.fillStyle = bg; g.fillRect(x0, 0, Math.round(rw), chh);
      const base = Math.floor(L.x), fr = L.x - base, sz = Math.max(16, Math.floor(Math.min(rw * 0.78, ch * 0.84) / 16) * 16 || Math.min(rw * 0.78, ch * 0.84));
      for (let j = -2; j <= 2; j++) {
        const idx = base + j, y = (j - fr + 1) * ch + (L.bounce ? Math.sin(L.bounce * Math.PI * 2) * L.bounce * ch * 0.1 : 0), k = R.STRIPS[r][((idx % R.N) + R.N) % R.N];
        if (y < -ch || y > chh) continue;
        const cx = x0 + rw / 2, cy = y + ch / 2;
        if (L.spin && L.v > 8) { g.globalAlpha = 0.35; g.drawImage(sprite(k), cx - sz / 2, cy - sz / 2 - ch * 0.12, sz, sz); g.globalAlpha = 0.75; }
        g.drawImage(sprite(k), Math.round(cx - sz / 2), Math.round(cy - sz / 2), sz, sz); g.globalAlpha = 1;
      }
      const sh = g.createLinearGradient(0, 0, 0, chh); sh.addColorStop(0, 'rgba(0,0,0,.55)'); sh.addColorStop(0.16, 'rgba(0,0,0,0)'); sh.addColorStop(0.84, 'rgba(0,0,0,0)'); sh.addColorStop(1, 'rgba(0,0,0,.55)');
      g.fillStyle = sh; g.fillRect(x0, 0, Math.round(rw), chh);
      g.fillStyle = 'rgba(255,255,255,.18)'; g.fillRect(x0 + rw * 0.08, 0, rw * 0.06, chh);
    }
    const lineY = (row) => (row + 0.5) * ch, lineX = (r) => r * (rw + gap) + rw / 2, b = curBet();
    for (let l = 0; l < (b ? R.linesFor(b) : 0); l++) { const L = R.LINES[l]; g.strokeStyle = 'rgba(232,48,42,.35)'; g.lineWidth = 2 * dpr; g.beginPath(); g.moveTo(0, lineY(L[0])); for (let r = 0; r < 3; r++) g.lineTo(lineX(r), lineY(L[r])); g.lineTo(cw, lineY(L[2])); g.stroke(); }
    for (const l of winLines) {
      const L = R.LINES[l], k = 0.55 + 0.45 * Math.abs(Math.sin(winT * 6)); g.lineCap = 'round';
      for (const [w2, col] of [[16, `rgba(255,200,40,${0.5 * k})`], [6, `rgba(255,246,160,${k})`]]) { g.strokeStyle = col; g.lineWidth = w2 * dpr; g.beginPath(); g.moveTo(lineX(0) - rw * 0.45, lineY(L[0])); for (let r = 0; r < 3; r++) g.lineTo(lineX(r), lineY(L[r])); g.lineTo(lineX(2) + rw * 0.45, lineY(L[2])); g.stroke(); }
      // そろった図柄が光って弾む（12/21 本人「エフェクトとアニメーションがまだまだ」）：後ろに金の光、図柄は少し大きく
      const sz = Math.max(16, Math.floor(Math.min(rw * 0.78, ch * 0.84) / 16) * 16), pz = 1 + 0.1 * Math.max(0, Math.sin(winT * 6));
      for (let r = 0; r < 3; r++) {
        if (RL[r].stop == null) continue; const cx = lineX(r), cy = lineY(L[r]), gr = g.createRadialGradient(cx, cy, 0, cx, cy, ch * 0.62);
        gr.addColorStop(0, `rgba(255,236,140,${0.55 * k})`); gr.addColorStop(1, 'rgba(255,200,40,0)'); g.globalCompositeOperation = 'lighter'; g.fillStyle = gr; g.fillRect(cx - ch * 0.62, cy - ch * 0.62, ch * 1.24, ch * 1.24); g.globalCompositeOperation = 'source-over';
        g.drawImage(sprite(R.symAt(r, RL[r].stop, L[r])), Math.round(cx - sz * pz / 2), Math.round(cy - sz * pz / 2), Math.round(sz * pz), Math.round(sz * pz));
      }
    }
  }
  const curBet = () => (hunting() ? st0.b || 1 : st0.rp > 0 ? st0.rp : bet);

  // ---------- 表示 ----------
  let shownN = -1;
  const drawUI = () => {
    const h = hunting(), free = h || st0.rp > 0, idle = phase === 'idle' && !pending && !busy;
    cntN.textContent = String(Math.max(0, W.n - (phase === 'idle' && !pending && !free ? bet : 0))); icN.textContent = String(W.c); shownN = W.n;
    bet1.disabled = !idle || free || bet >= 3 || W.n < bet + 1; betMax.disabled = !idle || free || bet >= 3 || W.n < 1;
    lever.disabled = !(idle && (free || bet > 0 || W.n >= 1)); lever.classList.toggle('go', !lever.disabled);
    stops.forEach((b, i) => b.classList.toggle('on', phase === 'spin' && !!res && RL[i].stop == null && RL[i].tgt == null));
    buyBtn.disabled = !idle || buying || W.c < BUY.coin; buyBtn.classList.toggle('go', !buyBtn.disabled && W.n < 1 && !free);
    const b = curBet(); blI.forEach((e, i) => { e.classList.toggle('on', i < b); e.classList.toggle('sel', i === b - 1); }); lnI.forEach((e) => { const l = +e.dataset.l; e.classList.toggle('on', l >= 0 && l < (b ? R.linesFor(b) : 0)); });
    cab.classList.toggle('hunt', h); modeEl.classList.toggle('hunt', h);
    modeEl.textContent = st0.md === 'c' ? 'チャンス中：メダルはいらない' : st0.md === 'r' ? `ラッシュ中：倒した数 ${st0.k}` : st0.rp > 0 ? '薬草：ただで回せる' : phase === 'idle' ? (bet ? 'レバーを引いてね' : 'BET してね') : '';
    payEl.textContent = String(lastPay);
    $('.sl-slot').classList.toggle('ok', !bet1.disabled || !betMax.disabled);
    lapEl.classList.toggle('on', lp > 0); lapEl.textContent = lp > 0 ? R.LAP_NAME[lp] : '';
    const mk = [...new Set([...Object.keys(R.gearCost(gear.s, -1)), ...Object.keys(R.gearCost(gear.s, R.GEAR_MAX - 1))])], mh = `<img src="${sprURL('g_w' + gear.s, 2)}" alt=""><span class="lb">装備</span>${mk.map((k) => `${matImg(k)}<span>${mat[k] || 0}</span>`).join('')}`;
    if (matBtn.dataset.h !== mh) { matBtn.innerHTML = mh; matBtn.dataset.h = mh; } // 右下：装備と、今の編で使う素材の数
    lcdHud();
  };
  function addBet(n) {
    if (phase !== 'idle' || pending || busy || st0.rp > 0 || hunting()) return;
    const nb = Math.min(3, bet + n, W.n); if (nb <= bet) { if (W.n < 1) say('メダルが<b>足りません</b>（下で買えます）', 2.6); return; }
    sndUnlock(); sfxUnlock(); huntUnlock(); sfxPreload(['arc-insert', 'arc-payout', 'arc-small']);
    for (let i = bet; i < nb; i++) setTimeout(() => { sfx('arc-insert', { vol: 0.5, rate: 1 + i * 0.06 }); const m = $('.sl-slot .md'); m.classList.remove('in'); void m.offsetWidth; m.classList.add('in'); }, (i - bet) * 110);
    bet = nb; drawUI();
  }
  bet1.onclick = () => addBet(1); betMax.onclick = () => addBet(3);

  // ---------- レバー ----------
  let demoSt = st0;
  function demoSpin(b) { // 見本（手元だけ）：受け口と同じ spin を手元で。force で当たりを決められる（撮影）
    let rnd = Math.random;
    if (forceFlag) { const f = forceFlag; forceFlag = null; const tab = st0.md === 'n' ? R.gearP(SL(), fxG()) : st0.md === 'c' ? S.pc : S.pr, keys = st0.md === 'n' ? R.FLAGS_N : R.FLAGS_R; let a = 0; for (const k of keys) { if (k === f) break; a += tab[k] || 0; } const u0 = f === 'none' ? 0.9999 : (a + 0.5) / 65536; let first = true; rnd = () => { if (first) { first = false; return u0; } return Math.random(); }; }
    const r = R.spin(SL(), demoSt, b, rnd, fxG()); demoSt = r.st;
    const zk2 = r.ev.kill ? { ...zk, [r.ev.kill]: (zk[r.ev.kill] || 0) + 1 } : zk, lz2 = r.ev.kill && lp > 0 ? { ...lz, [r.ev.kill]: (lz[r.ev.kill] || 0) + 1 } : lz, ti2 = ti.slice();
    if (r.ev.kill && !ti2.includes(R.ZUKAN_TITLE) && R.lapDone(0, zk2)) { ti2.push(R.ZUKAN_TITLE); r.ev.zukan = 1; } // 受け口と同じ：図鑑の称号・二周目の図鑑
    if (r.ev.kill && lp > 0 && !R.lapDone(lp, zk, lz) && R.lapDone(lp, zk2, lz2)) { r.ev.lapz = lp; if (!ti2.includes(R.LAP_TITLE)) { ti2.push(R.LAP_TITLE); r.ev.lapti = 1; } }
    return { coin: W.c, slot2: { medals: W.n - r.cost + r.win, flag: r.flag, bet: r.bet, free: r.free, win: r.win, ev: r.ev, st: r.st, left: left - (st0.md === 'n' ? 1 : 0), mat: addMat(mat, r.ev.drop), zk: zk2, lz: lz2, ti: ti2 } };
  }
  const addMat = (m, d) => { const o = { ...m }; for (const [k, n] of Object.entries(d || {})) o[k] = (o[k] || 0) + n; return o; };
  let spinT = 0, plan = null, planI = -1, planTm = 0;
  function pull() {
    if (lever.disabled) return false;
    sndUnlock(); sfxUnlock(); huntUnlock();
    const h = hunting();
    if (!h && !(st0.rp > 0) && !bet) addBet(Math.min(lastBet, W.n));
    if (!h && !(st0.rp > 0) && !bet) return false;
    if (!h && !(st0.rp > 0)) lastBet = bet;
    const b = h ? st0.b : st0.rp > 0 ? st0.rp : bet;
    lever.classList.remove('pull'); void lever.offsetWidth; lever.classList.add('pull'); setTimeout(() => lever.classList.remove('pull'), 600); snd('A_Air_Bass');
    setTimeout(() => { app.classList.remove('tap'); void app.offsetWidth; app.classList.add('tap'); snd('C_Shutter_Bass', { vol: 0.35, rate: 0.7 }); }, 160); // レバーが底に当たる手ごたえ（小さな揺れとコトン）
    phase = 'spin'; res = null; winLines = []; lastPay = 0; spinT = 0;
    for (const L of RL) { L.spin = true; L.tgt = null; L.stop = null; L.v = 0; L.bounce = 0; }
    pending = true; drawUI();
    const got = (j) => {
      const s = j.slot2; pending = false; res = { flag: s.flag, bet: s.bet, win: s.win, medals: s.medals, ev: s.ev || {}, st: s.st, mat: s.mat, zk: s.zk, lz: s.lz, ti: s.ti, was: st0.md };
      if (Number.isFinite(j.coin)) W.c = j.coin; if (Number.isFinite(s.left)) left = s.left;
      W.n = Math.max(0, s.medals - s.win);
      if (st0.md === 'n') { // ふだん：前ぶれ（奥に影）。チャンス・直撃はたいてい出る
        plan = R.prePlan(s.flag, Math.random); planI = -1;
        if (plan && stage) { const mon = s.st && s.st.mon ? s.st.mon : R.MON_KEYS[Math.floor(Math.random() * 4)], t = s.flag === 'pre' ? 2 : s.st && s.st.md === 'r' ? R.tierOf(mon) : 0; if (plan.shadow) stage.shadow(mon, ENE(mon).look, t, plan.heat); clearTimeout(planTm); planTm = setTimeout(planStep, 350); }
        if ((s.flag === 'big' || s.flag === 'pre') && Math.random() < 0.4) { cab.classList.add('flash'); setTimeout(() => cab.classList.remove('flash'), 1300); if (s.flag === 'pre') { loopStop(); hsfx('h2_boss', { vol: 0.9 }); } else cutIn(); } // レバーで告知（強敵乱入はボスの音。ボスは低い「ボー」を鳴らさない）
      } else if (stage) { stage.walking(false); } // 狩りの間：構えて待つ
      drawUI();
    };
    if (!live) { got(demoSpin(b)); return true; }
    opts.backend({ t: 'slot2', bet: b }).then((j) => { if (j && j.slot2 && j.slot2.flag) got(j); else throw new Error('bad'); })
      .catch((e) => { pending = false; phase = 'stopping'; for (const L of RL) L.tgt = Math.floor(L.x); res = { flag: 'none', bet: b, win: 0, err: true, ev: {} };
        if (e && e.body && e.body.slot2 && Number.isFinite(e.body.slot2.medals)) W.n = e.body.slot2.medals; auto.err(e);
        say(e && e.code === 'limit' ? 'きょうの回数はおしまい' : e && e.code === 'fast' ? '少し待ってね' : e && /メダルが足りない/.test(String(e.code)) ? 'メダルが<b>足りません</b>' : 'うまく回せませんでした', 3); drawUI(); });
    return true;
  }
  lever.onclick = () => pull();
  // オート（12/19 本人「島スロットと秘境ハンター両方ともに、オート機能」）：止める条件は js/slot/auto.js
  const auto = makeAuto({ btn: $('.sl-auto'), say, drawUI: () => drawUI(), pull, press,
    state: () => ({ medals: W.n, bet: bet || lastBet, left, spin: phase === 'spin' && !!res && !res.err, stopped: RL.filter((L) => L.stop != null || L.tgt != null).length, next: RL.findIndex((L) => L.stop == null && L.tgt == null), free: st0.rp > 0, hunt: hunting(), counts: !hunting(), ready: phase === 'idle' && !pending && !busy && !buying && !forging && Date.now() > stairEnd && !chEl.classList.contains('on') }) });
  function planStep() { // 前ぶれの段（レバーのあと・止めるたび）
    if (!plan || phase !== 'spin' || planI >= plan.steps - 1) return;
    planI++; const last = planI === plan.steps - 1, h = Math.max(0, plan.heat - (plan.steps - 1 - planI));
    heat(h, last ? R.HEAT_LINE[plan.heat] : ['', 'けはい…', 'まだいる!', 'くるぞ!'][Math.min(3, planI)] || R.HEAT_LINE[h]);
    snd(h >= 4 ? 'F04_Rainbow' : h === 3 ? 'F02_Rush' : h === 2 ? 'F03_Overheat' : 'B05_Pin', { vol: 0.6, rate: h < 2 ? 1 + planI * 0.08 : 1 });
    if (last && h >= 2) fx(h, R.HEAT_LINE[plan.heat], { sec: 1.5, faceOn: h >= 3 });
    clearTimeout(planTm); if (!last) planTm = setTimeout(planStep, 900);
  }

  // ---------- ストップ ----------
  function press(r) {
    const L = RL[r]; if (phase !== 'spin' || !res || L.tgt != null || L.stop != null || spinT < 0.45) return false;
    const fixed = RL.map((x) => x.stop), p0 = Math.floor(L.x);
    const c = R.stopAt(r, p0, fixed, res.bet, res.flag), d = ((p0 - c) % R.N + R.N) % R.N;
    L.stop = c; L.tgt = p0 - d; stops[r].classList.remove('on');
    return true;
  }
  stops.forEach((b, i) => { b.onpointerdown = (e) => { e.preventDefault(); press(i); }; b.onclick = () => press(i); });
  addEventListener('keydown', (e) => {
    if (e.repeat || pop.classList.contains('on')) return; const k = e.key.toLowerCase();
    if (k === ' ' || k === 'enter' || k === 'arrowdown') { e.preventDefault(); if (phase === 'idle') pull(); }
    else if (k === 'z' || k === '1') press(0); else if (k === 'x' || k === '2') press(1); else if (k === 'c' || k === '3') press(2);
    else if (k === 'b') addBet(3);
  });
  function landed(r) {
    snd('C_Shutter_Bass', { vol: 0.8, rate: 1 + r * 0.04 });
    if (plan && RL.some((L) => L.spin)) { clearTimeout(planTm); planTm = setTimeout(planStep, 120); }
    if (RL.every((L) => L.stop != null && !L.spin)) finish();
  }
  function payAnim(n) {
    if (!(n > 0)) return; lastPay = 0; mouth.classList.add('pay'); let i = 0;
    const tm = setInterval(() => { i = Math.min(n, i + Math.max(1, Math.ceil(n / 24))); lastPay = i; payEl.textContent = String(i); sfx('arc-payout', { vol: 0.3, rate: 1 + (i % 5) * 0.03 }); if (i >= n) { clearInterval(tm); setTimeout(() => mouth.classList.remove('pay'), 400); } }, 70);
  }
  // 3 つ止まった：当たりを見せて、狩りの戦いを動かす
  async function finish() {
    const stopsNow = RL.map((L) => L.stop);
    if (!res.err && !R.fits(stopsNow, res.bet, res.flag)) console.error('slot2: 見た目と当たりがずれた', res, stopsNow);
    winLines = R.judge(stopsNow, res.bet).map((x) => x.line); winT = 0; phase = 'idle'; loopStop(); clearTimeout(planTm);
    if (res.err) { drawUI(); return; }
    const r = res, f = r.flag, ev = r.ev, was = r.was, prev = st0;
    busy = true; plan = null; drawUI();
    W.n = r.medals; const gotMat = () => { mat = r.mat || addMat(mat, ev.drop); zk = r.zk || zk; if (lp > 0 && r.lz) lz = r.lz; ti = r.ti || ti; }; // 素材は倒してから増やす
    const sg = stage || (await stageP);
    try {
      if (was === 'n') {
        heat(null);
        if (f === 'rpl') { snd('F01_LockOn'); say('<b>薬草!</b> 次の 1 回はただ', 2.2); }
        else if (r.win > 0 && !ev.start) { snd(f === 'kou' || f === 'uro' ? 'B06_Drop' : 'B05_Pin'); setTimeout(() => sfx('arc-small', { vol: 0.6 }), 120); say(`<b>${R.NAME[R.SYM_OF[f]]}! ${r.win} 枚ゲット!</b>`, 2.4, r.win >= 20); payAnim(r.win); }
        if (ev.start) {
          const mon = r.st.mon, t = r.st.md === 'c' ? 0 : R.tierOf(mon);
          cab.classList.add('flash'); setTimeout(() => cab.classList.remove('flash'), 1300); if (t >= 2 || f === 'pre') { loopStop(); hsfx('h2_boss', { vol: 0.9 }); } else cutIn(); // ボスは低い「ボー」（Pushun の B）を鳴らさない
          if (f === 'pre') { stair('強敵乱入', 4); snd('F04_Rainbow', { at: 1.4 }); }
          else if (f === 'big') { stair('連続狩猟', 3); snd('F02_Rush', { at: 1.4 }); }
          else { stair('狩猟開始', 2); snd('F03_Overheat', { at: 1.4 }); }
          payAnim(r.win); if (r.win > 0) { const lr = lcdEl.getBoundingClientRect(); medalFly({ x: lr.left + lr.width / 2, y: lr.top + lr.height / 2 }, r.win, 300); }
          setCombo(0);
          if (sg) { sg.clearShadow(); await sleep(2600); await wipe(r.st.md === 'r' ? 'slash' : 'band'); if (r.st.md === 'r' && !chSeen.has(gear.s)) await chapter(gear.s); st0 = r.st; drawUI(); if (t >= 2) hsfx('h2_boss', { vol: 0.8, at: 0.2 }); else hsfx('h2_roar', { vol: 0.7, at: 0.3, rate: [1.15, 1][t] }); await sg.appear(mon, ENE(mon).look, t, f === 'pre' ? 'drop' : t ? 'drop' : 'walk'); }
          say(`<b>${nm(mon)}</b> があらわれた!`, 2.6, true);
        } else if (sg) { sg.clearShadow(); }
      } else {
        // 狩りの 1 回：攻撃 → ダメージ・被弾・回避・とどめ・逃げられた・負け
        const mon = prev.mon, crit = f === 'big';
        const mid = { ...prev, hp: Math.max(0, prev.hp - (ev.dmg || 0)), lf: ev.atk ? prev.lf - 1 : prev.lf, g: was === 'c' ? prev.g - 1 : prev.g };
        if (ev.kill) {
          snd('F02_Rush', { vol: 0.5 }); hsfx('h2_slash'); hsfx('h2_finish', { at: 0.3 });
          const p0 = sg && sg.monScreen(); // 素材とメダルが飛び出す所
          if (sg) await sg.attack(dmgShow(ev.dmg), { kill: true, crit, extra: !!ev.extra, s: gear.s });
          setCombo(combo + 1);
          st0 = { ...mid }; gotMat(); drawUI();
          const m = Object.keys(ev.drop || {})[0], n = m ? ev.drop[m] : 0;
          stair('討伐成功', crit ? 4 : 3, m ? `<div class="drop"><img src="${sprURL(m, 3)}" alt="">${R.MAT_NAME[m]}<b>×${n}</b></div>` : '');
          snd('F04_Rainbow', { at: 1.2 }); hsfx('h2_win', { vol: 0.7, at: 0.2 }); if (m) hsfx('h2_drop', { at: 1.0 }); payAnim(r.win); matBtn.classList.remove('new'); void matBtn.offsetWidth; matBtn.classList.add('new');
          if (r.win > 0) medalFly(p0, r.win, 400); if (m) fly(p0, matBtn, n, { img: sprURL(m, 2), delay: 1300, step: 160 });
          say(`<b>${nm(mon)}を倒した! ${r.win} 枚</b>`, 3, true);
          await sleep(2600);
          if (ev.zukan) { await fx(4, '図鑑完成', { sec: 2.2, faceOn: true }); say(`称号<b>「${R.TITLES[R.ZUKAN_TITLE]}」</b>をもらった!`, 3, true); await sleep(2200); if (staff && lp === 0) { say('図鑑から<b>二周目</b>へ進める!', 3, true); await sleep(1600); } }
          if (ev.lapz) { await fx(4, '図鑑完成', { sec: 2.2, faceOn: true }); say(ev.lapti ? `称号<b>「${R.TITLES[R.LAP_TITLE]}」</b>をもらった!` : `<b>${R.LAP_NAME[lp]}</b>の図鑑がそろった!`, 3, true); await sleep(2200); }
          if (ev.start === 'r') { stair('連続狩猟', 3); await sleep(1600); }
          if (ev.next) await wipe('band'); // 次の相手へ：黒い帯で場面をかえる
          st0 = r.st; drawUI();
          if (ev.next) { if (R.tierOf(ev.next) >= 2) hsfx('h2_boss', { vol: 0.9 }); else hsfx('h2_roar', { vol: 0.7, rate: [1.15, 1][R.tierOf(ev.next)] }); } if (sg && ev.next) await sg.appear(ev.next, ENE(ev.next).look, R.tierOf(ev.next), 'drop');
          if (ev.next) say(`つぎは <b>${nm(ev.next)}</b>!`, 2.4, R.tierOf(ev.next) >= 2);
          if (ev.next && R.tierOf(ev.next) >= 2) fx(4, '強敵出現', { sec: 1.6 });
        } else {
          if (ev.dmg > 0) { snd(crit ? 'F02_Rush' : 'B05_Pin', { vol: 0.4 }); hsfx('h2_slash'); hsfx('h2_hit', { at: 0.28, vol: crit ? 1 : 0.8 }); const p0 = sg && sg.monScreen(); if (sg) await sg.attack(dmgShow(ev.dmg), { crit, extra: !!ev.extra, s: gear.s }); setCombo(combo + 1); if (r.win > 0) { payAnim(r.win); medalFly(p0, r.win); } }
          else if (f === 'rpl' && was === 'r') { if (sg) await sg.dodge(); }
          else if (sg && was === 'c') { await sg.attack(0); } // チャンスで空ぶり（かわされた）
          if (!(ev.dmg > 0) && f !== 'rpl') setCombo(0); // はずれ・空ぶり・ガードされた：連撃はとぎれる
          if (ev.atk) { hsfx('h2_hurt'); if (sg) await sg.hurt(1); }
          else if (ev.block) { hsfx('h2_hit', { vol: 0.5, rate: 1.5 }); if (sg) await sg.guard(); } // 防具でガード（耐える数はへらない）
          st0 = { ...mid }; drawUI();
          if (ev.esc) { if (sg) await sg.escape(); fx(0, '逃げられた', { sec: 1.4 }); say('にげられた… また次の狩りで', 2.6); await sleep(1300); await wipe('band'); }
          else if (ev.lose) { if (sg) await sg.lose(); fx(1, '狩り終了', { sec: 1.8 }); say(`狩り終了：<b>${prev.k} 体</b>倒した`, 3, true); await sleep(1700); await wipe('door'); }
          st0 = r.st;
        }
      }
    } catch (e) { console.error('slot2: 戦い', e); }
    st0 = r.st; demoSt = st0; gotMat();
    if (!hunting()) setCombo(0);
    if (!hunting() && sg) { sg.reset(); }
    busy = false; bet = 0; drawUI(); refreshPop();
  }

  // ---------- 回す ----------
  let last = performance.now();
  function frame(tm) {
    const dt = Math.min(0.05, Math.max(0, (tm - last) / 1000)); last = tm;
    tick(dt); requestAnimationFrame(frame);
  }
  function tick(dt) {
    if (phase === 'spin' || phase === 'stopping') spinT += dt;
    auto.tick(dt);
    let moving = 0;
    for (let r = 0; r < 3; r++) {
      const L = RL[r];
      if (L.spin) { L.v = Math.min(SPEED, L.v + dt * SPEED * 4); moving++; const nx = L.x - L.v * dt; if (L.tgt != null && nx <= L.tgt) { L.x = L.tgt; L.spin = false; L.v = 0; L.bounce = 1; landed(r); } else L.x = nx; if (L.x < -1e6) L.x += R.N * 1e5; }
      else if (L.bounce > 0) L.bounce = Math.max(0, L.bounce - dt * 4);
    }
    if (phase === 'stopping' && res && res.err && RL.every((L) => !L.spin)) { phase = 'idle'; res = null; drawUI(); }
    const sp = moving ? RL.reduce((a, L) => a + (L.spin ? L.v : 0), 0) / SPEED / 3 : 0;
    loopLevels(moving ? (hunting() ? { B02_Fast_Loop: 0.6 + 0.4 * sp } : { B01_Slow_Loop: 0.35 + 0.5 * sp, B02_Fast_Loop: 0.25 * sp }) : {});
    if (winLines.length) winT += dt;
    if (sayT > 0) { sayT -= dt; if (sayT <= 0) sayEl.classList.remove('on'); }
    if (shownN !== W.n) drawUI();
    draw();
  }
  drawUI(); requestAnimationFrame(frame);
  say(live ? (hunting() ? '<b>狩りのつづき</b>から' : '<b>メダル</b>で狩りに出よう') : '見本（手元だけ）', 2.6);
  document.addEventListener('visibilitychange', () => { if (document.hidden) loopStop(); });

  // ---------- メダルを買う（塔と同じ） ----------
  buyBtn.onclick = () => {
    if (buyBtn.disabled) return; sndUnlock(); sfxUnlock(); huntUnlock();
    const ok = (n, c) => { W.n = n; W.c = c; sfx('arc-insert', { vol: 0.6 }); say(`<b>メダル ${BUY.medal} 枚</b>を買った`, 2.4, true); drawUI(); };
    if (!live) { ok(W.n + BUY.medal, W.c - BUY.coin); return; }
    buying = true; drawUI();
    opts.backend({ t: 'slot2', act: 'buy', n: 1 }).then((j) => { buying = false; if (!j || !j.slot2 || !Number.isFinite(j.slot2.medals)) throw new Error('bad'); ok(j.slot2.medals, Math.max(0, Math.floor(Number(j.coin) || 0))); })
      .catch((e) => { buying = false; say(e && /足りない/.test(String(e.code)) ? '島コインが<b>足りません</b>' : 'うまく買えませんでした', 3); drawUI(); });
  };

  // ---------- 表・図鑑・装備（12/19 本人「着せ替えはやめて、秘境ハンターの中で使える装備に。どんどん強化して、作り終えたら次の段階へ」）----------
  let tab = 'pay', forging = false;
  const mons = {}; // 図鑑の絵（ダンジョンのカードと同じ作り：js/dungeon/sprites.js）
  const monImg = (k) => mons[k] || '';
  async function loadMons() { for (const [k] of R.MON) if (!mons[k]) { mons[k] = await monArt(k); if (mons[k]) refreshPop(); } }
  const haveHtml = () => `<div class="sl-have">${R.MAT.slice(0, lp > 0 || mat.hosi > 0 ? 6 : 5).map((k, i) => `<span class="${i > gear.s + 1 && !(mat[k] > 0) ? 'dim' : ''}">${matImg(k)}${mat[k] || 0}</span>`).join('')}</div>`;
  const pct = (x) => Math.round(x * 100);
  const gearHtml = () => {
    const E = R.gearFx(gear), s = gear.s, lock = hunting() || busy || forging;
    const eff = { w: `追撃 ${pct(E.cw)}%`, a: `ガード ${pct(E.ba)}%`, c: `素材 2 つ ${pct(E.dp)}%` };
    const nx = (k) => { const g2 = { ...gear, [k]: Math.min(R.GEAR_MAX, gear[k] + 1) }, E2 = R.gearFx(g2); return gear[k] >= R.GEAR_MAX ? '' : `<u>→ ${k === 'w' ? pct(E2.cw) : k === 'a' ? pct(E2.ba) : pct(E2.dp)}%</u>`; };
    const rows = R.GEAR_SLOTS.map((k) => {
      const lv = gear[k], cost = R.gearCost(s, lv), ok = !!cost && R.canPay(mat, cost) && !lock;
      const lvBar = `<span class="g2-lv">${[0, 1, 2, 3].map((i) => `<i class="${lv >= i ? 'on' : ''}"></i>`).join('')}</span>`;
      return `<div class="g2-row"><img class="${lv < 0 ? 'no' : ''}" src="${sprURL(`g_${k}${s}`, 3)}" alt=""><span><b>${R.GEAR_NAME[s][k]}<small>${lv < 0 ? 'まだない' : '+' + lv}</small></b><i>${lvBar}${eff[k]}${nx(k)}</i><i>${cost ? Object.entries(cost).map(([m, n]) => `${matImg(m)}×${n}`).join(' ') : '最大まで強化した'}</i></span><button type="button" data-g="${k}"${ok ? '' : ' disabled'}>${!cost ? '最大' : lv < 0 ? '作る' : '強化'}</button></div>`;
    }).join('');
    const can = R.canNext(gear, lp), done = R.GEAR_SLOTS.filter((k) => gear[k] >= R.GEAR_MAX).length;
    const next = s >= R.STAGE_TOP ? '<div class="g2-next"><span>真章まで来た！ 装備は最強</span></div>'
      : s >= R.STAGE_MAX && !(lp > 0) ? `<div class="g2-next"><span>最終章まで来た！ ${staff ? '二周目で真章へ' : '装備は最強'}</span></div>`
      : `<div class="g2-next"><span>3 つとも +3 で${R.CHAPTER[s + 1]}へ（${done}/3）</span><button type="button" data-next="1" class="${can && !lock ? 'go' : ''}"${can && !lock ? '' : ' disabled'}>次の編へ</button></div>`;
    return `<div class="g2-head"><b>${R.CHAPTER[s]} ${R.STAGE_NAME[s]}</b><span>${R.MAT_COLOR[s]}の素材で作る</span></div>${haveHtml()}${rows}${next}<small>${lock && hunting() ? '狩りの間は作れません（終わってから）' : '装備はこの台の中だけ。強いほどラッシュが続きやすい'}</small>`;
  };
  const pageHtml = (t) => {
    if (t === 'pay') return tblHtml();
    if (t === 'zk') { // 二周目からは、その周で倒した数（lz）で数える。名前は「真」つき
      const z = lp > 0 ? lz : zk, n = R.MON_KEYS.filter((k) => z[k] > 0).length;
      const head = lp > 0 ? `<div class="g2-head"><b>${R.LAP_NAME[lp]}の図鑑</b><span>相手が強い・星のかけらが落ちる</span></div><small>${R.LAP_NAME[lp]}で倒したモンスター ${n} / ${R.MON.length}</small>` : `<small>倒したモンスター ${n} / ${R.MON.length}（全部で称号「${R.TITLES[R.ZUKAN_TITLE]}」）</small>`;
      const lapRow = !staff ? '' : R.canLap(lp, zk, lz) ? `<div class="g2-next"><span>図鑑がそろった！ 次は${R.LAP_NAME[lp + 1]}</span><button type="button" data-lap="1"${hunting() || busy || forging ? ' disabled' : ' class="go"'}>${R.LAP_NAME[lp + 1]}へ</button></div>`
        : lp < R.LAP_MAX ? `<div class="g2-next"><span>図鑑がそろうと${R.LAP_NAME[lp + 1]}へ（${n}/${R.MON.length}）</span></div>` : '';
      const tis = Object.entries(R.TITLES).filter(([id]) => id !== R.LAP_TITLE || lp > 0 || ti.includes(id)); // 二周目の称号は二周目の人だけに出す
      return `${head}<div class="sl-zk">${R.MON.map(([k]) => `<div class="${z[k] > 0 ? '' : 'no'}">${monImg(k) ? `<img src="${monImg(k)}" alt=""${lp > 0 ? ` style="filter:${LAP_FILTER(lp)}"` : ''}>` : '<img alt="" style="visibility:hidden">'}<b>${z[k] > 0 ? nm(k) : '？？？'}</b><small>${z[k] || 0} 体</small></div>`).join('')}</div>${lapRow}<small>称号</small><div class="sl-ti">${tis.map(([id, tn]) => `<span class="${ti.includes(id) ? '' : 'no'}">${tn}</span>`).join('')}</div>`;
    }
    return gearHtml();
  };
  const boxHtml = (inPop) => `<div class="sl-box"><div class="sl-tabs" role="tablist">${[['pay', '払い出し'], ['zk', '図鑑'], ['ex', '装備']].map(([k, n]) => `<button type="button" data-t="${k}" class="${tab === k ? 'on' : ''}">${n}</button>`).join('')}</div><div class="sl-pg">${pageHtml(tab)}</div>${inPop ? '<button type="button" class="sl-close">とじる</button>' : ''}</div>`;
  const side = $('.sl-side');
  function refreshPop() { if (pop.classList.contains('on')) pop.innerHTML = boxHtml(true); if (getComputedStyle(side).display !== 'none') side.innerHTML = boxHtml(false); }
  const openPop = (t) => { tab = t; pop.classList.add('on'); refreshPop(); loadMons(); };
  $('.sl-help').onclick = () => openPop('pay'); matBtn.onclick = () => openPop('ex');
  const onBox = (e) => {
    const tb = e.target.closest('[data-t]'); if (tb) { tab = tb.dataset.t; refreshPop(); if (tab === 'zk') loadMons(); return; }
    if (e.target.closest('.sl-close') || e.target === pop) { pop.classList.remove('on'); return; }
    const gb = e.target.closest('[data-g]'); if (gb && !gb.disabled) forge('forge', gb.dataset.g);
    const nb = e.target.closest('[data-next]'); if (nb && !nb.disabled) forge('next');
    const lb = e.target.closest('[data-lap]'); if (lb && !lb.disabled) goLap();
  };
  pop.onclick = onBox; side.onclick = onBox;
  new ResizeObserver(() => refreshPop()).observe(document.body);
  // 作る・強化する・次の編へ（決めるのは受け口。見本は手元で同じ決まり）
  function forge(act, k) {
    if (forging || hunting() || busy) return;
    sndUnlock(); sfxUnlock(); huntUnlock();
    const s0 = gear.s, was = k ? gear[k] : 0;
    const done = (s) => {
      forging = false; if (s.gear) gear = R.normGear(s.gear); if (s.mat) mat = { ...s.mat };
      if (act === 'next') { pop.classList.remove('on'); refreshPop(); drawUI(); (async () => { await wipe('door'); if (stage) stage.setStage(gear.s); await chapter(gear.s); say(`<b>${R.CHAPTER[gear.s]} ${R.STAGE_NAME[gear.s]}</b>へ!`, 3, true); })(); return; }
      hsfx('h2_trade'); hsfx('h2_finish', { vol: 0.5, at: 0.15 }); say(`<b>${R.GEAR_NAME[s0][k]}</b> ${was < 0 ? 'ができた!' : `を +${gear[k]} に強化!`}`, 2.6, true);
      if (stage && k === 'w') stage.setStage(gear.s);
      drawUI(); refreshPop();
    };
    if (!live) { // 見本：受け口と同じ決まり
      if (act === 'next') { if (!R.canNext(gear, lp)) return; done({ gear: { s: gear.s + 1, w: -1, a: -1, c: -1 } }); return; }
      const cost = R.gearCost(gear.s, gear[k]); if (!cost || !R.canPay(mat, cost)) return;
      const m2 = { ...mat }; for (const [m, n] of Object.entries(cost)) m2[m] -= n; done({ gear: { ...gear, [k]: gear[k] + 1 }, mat: m2 }); return;
    }
    forging = true; refreshPop();
    opts.backend(act === 'next' ? { t: 'slot2', act: 'next' } : { t: 'slot2', act: 'forge', slot: k }).then((j) => { if (!j || !j.slot2) throw new Error('bad'); done(j.slot2); })
      .catch((e) => { forging = false; say(e && /足りない/.test(String(e.code)) ? '素材が<b>足りません</b>' : e && /途中/.test(String(e.code)) ? '狩りが終わってから' : 'うまくできませんでした', 3); refreshPop(); });
  }
  // 二周目へ（管理者だけ。決めるのは受け口）：扉で場面をかえ → 周のカットイン。装備・メダル・素材はそのまま
  function goLap() {
    if (forging || hunting() || busy || !staff || !R.canLap(lp, zk, lz)) return;
    sndUnlock(); sfxUnlock(); huntUnlock();
    const done = (s) => {
      forging = false; lp = R.normLap(s.lp); lz = { ...obj(s.lz) }; chSeen.clear(); pop.classList.remove('on'); busy = true; refreshPop(); drawUI();
      (async () => { await wipe('door'); if (stage) { stage.setLap(lp); stage.reset(); } drawUI(); await lapIn(lp); say(`<b>${R.LAP_NAME[lp]}</b>：相手が強くなった!`, 3, true); busy = false; drawUI(); refreshPop(); })();
    };
    if (!live) { done({ lp: lp + 1, lz: {} }); return; }
    forging = true; refreshPop();
    opts.backend({ t: 'slot2', act: 'lap' }).then((j) => { if (!j || !j.slot2 || !Number.isFinite(j.slot2.lp)) throw new Error('bad'); done(j.slot2); })
      .catch((e) => { forging = false; say(e && /途中/.test(String(e.code)) ? '狩りが終わってから' : 'うまくできませんでした', 3); refreshPop(); });
  }
  refreshPop();

  // ---------- 確かめ用（撮影・テスト） ----------
  window.SLOT2 = {
    get state() { return { phase, bet, busy, W: { ...W }, st: { ...st0 }, res, stops: RL.map((L) => L.stop), lines: winLines.slice(), mat: { ...mat }, zk: { ...zk }, ti: ti.slice(), gear: { ...gear } }; },
    force: (f) => { forceFlag = f; }, bet: (n) => addBet(n), pull, press, fx: (h, tx, o) => fx(h, tx, o), stair: (w, h) => stair(w, h),
    setN: (n) => { if (!live) { W.n = n; drawUI(); } }, setMat: (m) => { if (!live) { mat = { ...m }; drawUI(); refreshPop(); } }, setZk: (z) => { if (!live) { zk = { ...z }; refreshPop(); } },
    open: (t) => openPop(t), stage: () => stageP, chapter: (s) => chapter(s), wipe: (k) => wipe(k),
    setGear: (g2) => { if (!live) { gear = R.normGear(g2); if (stage) stage.setStage(gear.s); drawUI(); refreshPop(); } },
    setLap: (n, z2) => { if (!live) { lp = R.normLap(n); lz = { ...obj(z2) }; if (stage) stage.setLap(lp); drawUI(); refreshPop(); } }, goLap: () => goLap(), lapIn: (n) => lapIn(n),
    get lap() { return { lp, lz: { ...lz } }; },
    step: (sec) => { for (let i = 0; i < Math.round(sec * 60); i++) tick(1 / 60); if (stage) stage.seek(sec); }, // 画面が裏で止まっている時の確かめ用
  };
}
// 4桁くじ（kuji.html・ためし）の画面。決まりは js/kuji/rules.js、当せん番号・当たり・島コインは受け口（/play/coin { t: 'kuji' }）が決める。
//   上：くじ売り場の絵（images/kuji/booth.webp）の黒い板に、当せん番号の 4 つの回る数字と、つぎの抽せんまでの時間
//   下：自分のくじ（5 枚まで）→ 番号をえらぶ 4 つの輪 → 買う。抽せんのあとは「結果を見る」で 1 けたずつ止まる
//   文字は 1 行・スマホは高さいっぱい・島コインの絵は icons/coin.svg（ガチャのドット絵と同じ）
import * as R from './rules.js';
import { sfx, sfxUnlock, sfxPreload, soundOn, setSound } from '../play/arcsfx.js';
import { coinBurst } from '../play/coinfx.js';

const COIN = 'icons/coin.svg';
const SEEN = 'kuji.seen2'; // この端末で結果を見た、いちばん新しい抽せんの日（見本で見た分は残さない：本番の日に数字が回らなくなるため）

// ---------- 数字（6×8 のドット。明るいふち・下の影で立体に） ----------
const FONT = [
  '.####. ##..## ##..## ##..## ##..## ##..## ##..## .####.',
  '..##.. .###.. ####.. ..##.. ..##.. ..##.. ..##.. ######',
  '.####. ##..## ....## ...##. ..##.. .##... ##.... ######',
  '.####. ##..## ....## ..###. ....## ....## ##..## .####.',
  '...##. ..###. .####. ##.##. ##.##. ###### ...##. ...##.',
  '###### ##.... ##.... #####. ....## ....## ##..## .####.',
  '..###. .##... ##.... #####. ##..## ##..## ##..## .####.',
  '###### ##..## ....## ...##. ..##.. ..##.. ..##.. ..##..',
  '.####. ##..## ##..## .####. ##..## ##..## ##..## .####.',
  '.####. ##..## ##..## ##..## .##### ....## ...##. .###..'].map((r) => r.replace(/ /g, ''));
const DIG = new Map();
function digit(ch, tone = 'red') {
  const key = ch + tone; if (DIG.has(key)) return DIG.get(key);
  const [c, hi, sh] = { red: ['#c8261c', '#f0604a', '#7a0f0a'], ink: ['#5a3a1e', '#8a6038', '#2e1a0a'], gold: ['#f2b21e', '#ffe680', '#9a5c08'], off: ['#cdbda0', '#e2d6bf', '#b3a283'] }[tone], g = FONT[+ch];
  let s = '';
  for (let y = 0; y < 8; y++) for (let x = 0; x < 6; x++) if (g && g[y * 6 + x] === '#') s += `<rect x="${x + 1}" y="${y + 1}" width="1.02" height="1.02" fill="${y && g[(y - 1) * 6 + x] === '#' ? c : hi}"/>`;
  let d = ''; for (let y = 0; y < 8; y++) for (let x = 0; x < 6; x++) if (g && g[y * 6 + x] === '#') d += `<rect x="${x + 1}" y="${y + 1.45}" width="1.02" height="1.02" fill="${sh}"/>`;
  const u = 'data:image/svg+xml,' + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0.4 0.4 7.2 9.4" shape-rendering="crispEdges">${d}${s}</svg>`);
  DIG.set(key, u); return u;
}
const img = (ch, tone, cls = '') => `<img class="kj-d ${cls}" src="${digit(ch, tone)}" alt="${ch}" draggable="false">`;
const coin = '<img class="dc" src="' + COIN + '" alt="島コイン">';
const num = (n) => Number(n || 0).toLocaleString('en-US');
const S1 = (p, w = 2.4) => `<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${p}</svg>`;
const BACK = S1('<path d="m12 19-7-7 7-7"/><path d="M19 12H5"/>'), UP = S1('<path d="m6 15 6-6 6 6"/>', 3.4), DOWN = S1('<path d="m6 9 6 6 6-6"/>', 3.4);
const DICE = S1('<rect x="3" y="3" width="18" height="18" rx="4"/><path d="M8 8h.01M16 8h.01M12 12h.01M8 16h.01M16 16h.01"/>', 2.6), CLOSE = S1('<path d="M18 6 6 18M6 6l12 12"/>', 3);
const SPK = (on) => S1(`<path d="M11 4.7a.7.7 0 0 0-1.2-.5L6.4 7.6A1.4 1.4 0 0 1 5.4 8H3a1 1 0 0 0-1 1v6a1 1 0 0 0 1 1h2.4a1.4 1.4 0 0 1 1 .4l3.4 3.4a.7.7 0 0 0 1.2-.5z"/>${on ? '<path d="M16 9a5 5 0 0 1 0 6"/><path d="M19.4 5.6a9 9 0 0 1 0 12.8"/>' : '<path d="m22 9-6 6M16 9l6 6"/>'}`);

const CSS = `
html,body{margin:0;height:100%;overscroll-behavior:none;background:#2a1a4a}
.kj{--gold:#e0a21c;position:fixed;inset:0;height:100dvh;display:flex;flex-direction:column;overflow:hidden;color:#3a2413;font-family:system-ui,-apple-system,"Hiragino Sans","Yu Gothic UI",sans-serif;-webkit-user-select:none;user-select:none;background:linear-gradient(#241a52,#5a2f86 45%,#c0607e 80%,#f0a566)}
.kj *{box-sizing:border-box}
:where(.kj) button{font:inherit;color:inherit;cursor:pointer;-webkit-tap-highlight-color:transparent;touch-action:manipulation}
.kj img{pointer-events:none}
.kj button:focus,.kj .v:focus{outline:none}.kj button:focus-visible,.kj .v:focus-visible{outline:3px solid #ffd662;outline-offset:1px}
.kj-top{flex:none;display:flex;align-items:center;gap:8px;height:calc(52px + env(safe-area-inset-top));padding:env(safe-area-inset-top) 10px 0;background:linear-gradient(#fff6e6,#ffe7c4);border-bottom:2px solid #e8a04a;z-index:3}
.kj-back,.kj-snd{flex:none;display:flex;align-items:center;justify-content:center;gap:4px;height:36px;border:2px solid #e3b077;border-radius:12px;background:#fff;color:#7a4a1e;font-weight:800;font-size:14px;text-decoration:none;white-space:nowrap}
.kj-back{padding:0 12px 0 8px}.kj-snd{width:38px;padding:0}.kj-snd.off{color:#b9a58c}
.kj-title{flex:1;min-width:0;font-size:min(18px,4.8vw);font-weight:900;white-space:nowrap;color:#c2360e}
.kj-coin{flex:none;display:flex;align-items:center;gap:6px;height:36px;padding:0 12px 0 8px;border-radius:18px;background:#3a2413;color:#ffe27a;font-weight:900;font-size:min(17px,4.5vw);font-variant-numeric:tabular-nums;white-space:nowrap}
img.dc{image-rendering:pixelated;width:22px;height:22px;flex:none}
.kj-body{flex:1;min-height:0;display:flex;flex-direction:column;align-items:center}
/* 売り場：絵の黒い板の上に数字をのせる（絵は 941×972。板の内がわは x 17.8〜82.4%・y 50.8〜95.2%） */
.kj-booth{position:relative;flex:1 1 0;min-height:0;width:100%;overflow:hidden}
.kj-pic{position:absolute;left:50%;bottom:0;width:var(--bw,100%);aspect-ratio:941/972;transform:translateX(-50%);background:url(images/kuji/booth.webp) center/100% 100% no-repeat}
.kj-board{position:absolute;left:17.8%;right:17.6%;top:50.8%;bottom:4.9%;display:flex;flex-direction:column;align-items:center;justify-content:space-evenly;color:#ffe9b8;container-type:size}
.kj-bh{display:flex;align-items:center;gap:6px;font-weight:900;font-size:7.6cqw;line-height:1.1;white-space:nowrap;text-shadow:0 2px 0 #1a0b04}
.kj-bh b{color:#ffd23a}
.kj-drums{display:flex;gap:2.6cqw}
.kj-drum{position:relative;width:20cqw;height:calc(20cqw*1.24);border-radius:2.6cqw;overflow:hidden;background:#fdf3dc;box-shadow:0 0 0 1cqw #b9790f,0 0 0 1.7cqw #ffd662,0 1.6cqw 0 1.6cqw #5a2f06}
.kj-drum::after{content:"";position:absolute;inset:0;background:linear-gradient(rgba(60,26,6,.6),rgba(60,26,6,0) 20%,rgba(255,255,255,.12) 40%,rgba(255,255,255,0) 54%,rgba(60,26,6,0) 80%,rgba(60,26,6,.5))}
.kj-strip{position:absolute;left:0;right:0;top:0;will-change:transform}
.kj-strip>span{display:grid;place-items:center;width:100%;height:calc(20cqw*1.24)}
.kj-strip .kj-d{width:62%}
.kj-drum.q .kj-strip{visibility:hidden}
.kj-drum.q::before{content:"？";position:absolute;inset:0;display:grid;place-items:center;font-weight:900;font-size:14cqw;color:#b08a56}
.kj-drum.hit{animation:kjHit .5s ease-out}
@keyframes kjHit{0%{transform:scale(1)}35%{transform:scale(1.13)}100%{transform:scale(1)}}
.kj-cd{display:flex;align-items:baseline;justify-content:center;gap:.5em;font-weight:800;font-size:6.6cqw;line-height:1.1;white-space:nowrap;text-shadow:0 2px 0 #1a0b04}
.kj-cd b{font-size:1.28em;color:#fff;font-variant-numeric:tabular-nums;letter-spacing:.02em}
/* カウンター */
.kj-desk{position:relative;flex:none;width:100%;min-height:calc(366px + env(safe-area-inset-bottom));display:flex;flex-direction:column;gap:9px;padding:20px max(12px,calc(50% - 330px)) calc(12px + env(safe-area-inset-bottom));background:url(images/kuji/wood.webp) center/100% 100%}
.kj-desk::before{content:"";position:absolute;left:0;right:0;top:-8px;height:20px;background:url(images/kuji/plank.webp) center/100% 100%;box-shadow:0 4px 6px rgba(40,14,2,.45);border-radius:3px}
.kj-lab{display:flex;align-items:center;justify-content:space-between;gap:8px;color:#fff1d2;font-weight:900;font-size:14px;line-height:20px;white-space:nowrap;text-shadow:0 1px 0 #3a1604}
.kj-lab span{color:#ffd662}
.kj-tix{display:grid;grid-template-columns:repeat(5,1fr);gap:6px}
/* くじ券：紙・切り取りのぎざぎざ */
.kj-t{position:relative;height:54px;min-width:0;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:2px;border-radius:4px;background:linear-gradient(#fffaf0,#f6e6c4);box-shadow:0 3px 0 #b88a52,0 5px 8px rgba(40,14,2,.35);
  -webkit-mask:radial-gradient(circle 3.2px at 0 50%,#0000 97%,#000) 0 0/100% 9px;mask:radial-gradient(circle 3.2px at 0 50%,#0000 97%,#000) 0 0/100% 9px}
.kj-t::before{content:"";position:absolute;left:9px;right:4px;top:3px;height:9px;border-radius:2px;background:repeating-linear-gradient(90deg,#d8402c 0 6px,#fff3df 6px 12px)}
.kj-t .n{display:flex;gap:1px;margin:9px 0 0 5px}.kj-t .kj-d{width:clamp(10px,2.95vw,14px)}
.kj-t small{margin-left:5px;font-size:10px;line-height:11px;font-weight:800;color:#9a7a4e;white-space:nowrap}
.kj-t.none{background:rgba(40,14,2,.28);box-shadow:inset 0 0 0 2px rgba(255,226,170,.28);-webkit-mask:none;mask:none;border-radius:8px;color:rgba(255,236,200,.6);font-weight:900;font-size:13px}
.kj-t.none::before{display:none}
.kj-t.new{animation:kjPrint .55s cubic-bezier(.2,.9,.3,1.2) both}
@keyframes kjPrint{0%{transform:translateY(-46px) rotate(-5deg);opacity:0}60%{opacity:1}100%{transform:none}}
.kj-t.win{background:linear-gradient(#fff6c8,#ffd95a);box-shadow:0 3px 0 #b87a10,0 0 14px rgba(255,214,90,.9)}
.kj-t.lose{filter:saturate(.45) brightness(.86)}
.kj-t.win small{color:#a04a00;font-size:11px}
.kj-t.chk{animation:kjHit .35s ease-out}
/* 番号をえらぶ輪 */
.kj-pick{display:grid;grid-template-columns:repeat(4,1fr) minmax(78px,1.35fr);gap:7px;padding:9px;border-radius:14px;background:#fff4dc;box-shadow:inset 0 0 0 2px #e6bf82,0 3px 0 #7a4218}
.kj-w{display:grid;grid-template-rows:30px 1fr 30px;gap:0;min-width:0;border-radius:11px;overflow:hidden;background:#fff;box-shadow:inset 0 0 0 2px #d8ae72;touch-action:none}
.kj-w button{border:0;background:linear-gradient(#ffd98e,#f4b85a);color:#7a3c08;display:grid;place-items:center;padding:0}
.kj-w button:active{background:#e89a34}
.kj-w .v{display:grid;place-items:center;height:56px;background:linear-gradient(#eadabb,#fffdf6 30%,#fffdf6 70%,#e6d3ae);cursor:ns-resize;outline-offset:-3px}
.kj-w .v .kj-d{width:29px}
.kj-omk{border:0;border-radius:11px;background:linear-gradient(#5ec0d8,#2a8fb4);color:#fff;font-weight:900;font-size:14px;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:5px;box-shadow:0 4px 0 #17607e;white-space:nowrap;padding:0;margin-bottom:4px}
.kj-omk svg{width:32px;height:32px}
.kj-omk:active,.kj-buy:active:not(:disabled),.kj-go:active{transform:translateY(3px);box-shadow:none}
.kj-row{display:grid;grid-template-columns:1.22fr 1fr;gap:9px}
.kj-buy{border:0;border-radius:13px;height:50px;padding:0 5px;display:flex;align-items:center;justify-content:center;gap:6px;font-weight:900;font-size:min(16px,3.75vw);color:#fff;background:linear-gradient(#f2683c,#d0331c);box-shadow:0 4px 0 #861a0a;white-space:nowrap}
.kj-buy.b2{background:linear-gradient(#f5b52e,#dd8a10);box-shadow:0 4px 0 #935404}
.kj-buy .p{display:flex;align-items:center;gap:3px;padding:3px 7px 3px 5px;border-radius:10px;background:rgba(50,14,0,.34);color:#ffeaa0;font-variant-numeric:tabular-nums}
.kj-buy .p img.dc{width:17px;height:17px}
.kj-buy:disabled{filter:grayscale(.75) brightness(.93);opacity:.72;cursor:default}
.kj-links{display:grid;grid-template-columns:1fr 1fr;gap:9px}
.kj-ln{height:40px;border:2px solid #ffdf9e;border-radius:12px;background:rgba(48,18,4,.42);color:#ffe9b8;font-weight:800;font-size:14px;white-space:nowrap}
.kj-ln:active{background:rgba(48,18,4,.7)}
.kj-go{width:100%;height:58px;border:0;border-radius:15px;font-weight:900;font-size:min(20px,5.2vw);color:#fff;background:linear-gradient(#f2683c,#d0331c);box-shadow:0 5px 0 #861a0a;white-space:nowrap;display:flex;align-items:center;justify-content:center;gap:8px}
.kj-go.gold{background:linear-gradient(#ffcf4a,#e6980f);box-shadow:0 5px 0 #935404;color:#4a2200}
.kj-done{flex:1;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:4px;padding:16px 10px;border-radius:14px;background:#fff4dc;box-shadow:inset 0 0 0 2px #e6bf82,0 3px 0 #7a4218;text-align:center;white-space:nowrap}
.kj-done b{font-size:min(20px,5.2vw);font-weight:900;color:#c2360e}.kj-done span{font-size:min(15px,3.9vw);font-weight:700;color:#7a5a36}
.kj-done b .dc{width:26px;height:26px;vertical-align:-5px;margin-right:4px}
.kj-msg{position:fixed;left:50%;top:calc(64px + env(safe-area-inset-top));transform:translateX(-50%);z-index:8;padding:9px 18px;border-radius:14px;background:#3a2413;color:#fff1d2;font-weight:800;font-size:14px;white-space:nowrap;box-shadow:0 6px 18px rgba(0,0,0,.4)}
/* 当たりの板 */
.kj-win{position:fixed;inset:0;z-index:6;display:grid;place-items:center;background:rgba(24,8,40,.66);animation:kjFade .25s}
@keyframes kjFade{from{opacity:0}}
.kj-wc{width:min(340px,88vw);display:flex;flex-direction:column;align-items:center;gap:12px;padding:26px 20px 20px;border-radius:22px;background:linear-gradient(#fffaf0,#ffe9b4);box-shadow:0 0 0 5px #b9790f,0 0 0 9px #ffd662,0 14px 40px rgba(0,0,0,.55);animation:kjPop .5s cubic-bezier(.2,1.3,.4,1) both}
@keyframes kjPop{from{transform:scale(.6);opacity:0}}
.kj-wc h2{margin:0;font-size:32px;line-height:1.1;font-weight:900;color:#d0331c;white-space:nowrap;text-shadow:0 2px 0 #ffe7a6}
.kj-wc .n{display:flex;gap:6px}.kj-wc .n .kj-d{width:42px}
.kj-wc .w{display:flex;align-items:center;gap:8px;font-size:34px;line-height:1;font-weight:900;color:#7a3c08;font-variant-numeric:tabular-nums}
.kj-wc .w img.dc{width:36px;height:36px}
.kj-wc p{margin:0;font-weight:800;font-size:14px;color:#8a5a22;white-space:nowrap}
/* 賞金・これまでの番号 */
.kj-sheet{position:fixed;inset:0;z-index:7;display:flex;align-items:flex-end;justify-content:center;background:rgba(24,8,40,.6);animation:kjFade .2s}
.kj-sc{width:100%;max-width:560px;max-height:88dvh;overflow:auto;padding:16px 14px calc(18px + env(safe-area-inset-bottom));border-radius:20px 20px 0 0;background:#fff8ea;box-shadow:0 -4px 0 #e0a21c}
.kj-sh{display:flex;align-items:center;justify-content:space-between;margin:0 0 10px;font-size:19px;font-weight:900;color:#c2360e;white-space:nowrap}
.kj-x{width:40px;height:40px;border:0;border-radius:12px;background:#f0dcb6;color:#7a4a1e;display:grid;place-items:center;padding:0}
.kj-pr{display:grid;grid-template-columns:38px auto 1fr auto;align-items:center;gap:10px;padding:10px;border-radius:12px;background:#fff;box-shadow:inset 0 0 0 2px #f0dcb6;margin-bottom:8px;white-space:nowrap}
.kj-pr>b{font-size:18px;color:#c2360e}.kj-pr .n{display:flex;gap:2px}.kj-pr .kj-d{width:15px}
.kj-pr .c{font-size:min(13px,3.35vw);font-weight:700;color:#7a5a36}.kj-pr .m{display:flex;align-items:center;gap:4px;font-size:17px;font-weight:900;font-variant-numeric:tabular-nums}
.kj-pr .m .dc{width:18px;height:18px}
.kj-ex{display:flex;align-items:center;gap:8px;margin:0 0 10px;font-weight:800;font-size:14px;color:#7a5a36;white-space:nowrap}.kj-ex .n{display:flex;gap:2px}.kj-ex .kj-d{width:17px}
.kj-ru{margin:2px 0 0;padding:0;list-style:none;font-size:min(13px,3.4vw);font-weight:700;color:#7a5a36;line-height:1.75;white-space:nowrap}
.kj-hr{display:grid;grid-template-columns:48px auto 1fr auto;align-items:center;gap:10px;min-height:52px;padding:7px 10px;border-radius:12px;background:#fff;box-shadow:inset 0 0 0 2px #f0dcb6;margin-bottom:7px;white-space:nowrap}
.kj-hr>b{font-size:15px;color:#7a5a36}.kj-hr .n{display:flex;gap:3px}.kj-hr .n .kj-d{width:18px}
.kj-hr .w{font-size:14px;line-height:1.5;font-weight:800;color:#8a6a42;text-align:right}
.kj-hr .me{min-width:58px;text-align:center;padding:5px 6px;border-radius:9px;background:#efe2c8;color:#8a6a42;font-weight:900;font-size:12px}.kj-hr .me.on{background:#ffd95a;color:#7a3000}
.kj-hr.hd{min-height:0;padding:0 10px;background:none;box-shadow:none;margin-bottom:5px}.kj-hr.hd>*{font-size:12px!important;font-weight:800;color:#a08055!important}.kj-hr.hd .me{background:none;padding:0 6px}
.kj-wait{position:fixed;inset:0;display:grid;place-items:center;font-weight:800;color:#fff1d2}.kj-wait>div{display:flex;flex-direction:column;align-items:center;gap:14px;white-space:nowrap}
.kj-dev{position:fixed;left:6px;top:calc(58px + env(safe-area-inset-top));z-index:5;height:26px;padding:0 8px;border:0;border-radius:8px;background:rgba(0,0,0,.5);color:#fff;font-size:11px}
@media (max-width:350px){.kj-pr{grid-template-columns:30px auto 1fr auto;gap:6px;padding:10px 8px}.kj-pr>b{font-size:16px}.kj-pr .kj-d{width:12px}.kj-pr .c{font-size:10.5px}.kj-pr .m{font-size:15px;gap:3px}.kj-pr .m .dc{width:15px;height:15px}.kj-hr{grid-template-columns:42px auto 1fr auto;gap:7px}.kj-hr .n .kj-d{width:16px}.kj-hr .me{min-width:50px}.kj-buy{gap:4px;padding:0 3px}.kj-buy .p{padding:2px 5px 2px 3px;gap:2px}.kj-buy .p img.dc{width:14px;height:14px}}
@media (max-height:720px){.kj-desk{min-height:calc(316px + env(safe-area-inset-bottom));gap:7px;padding-top:17px;padding-bottom:calc(9px + env(safe-area-inset-bottom))}.kj-t{height:48px}.kj-w{grid-template-rows:27px 1fr 27px}.kj-w .v{height:46px}.kj-w .v .kj-d{width:24px}.kj-buy{height:44px}.kj-ln{height:36px}.kj-pick{padding:7px}}
/* 縦のタブレット：文字とボタンを大きく */
@media (min-width:640px) and (max-aspect-ratio:11/10){.kj-desk{zoom:1.32;padding-left:max(14px,calc(50% - 290px));padding-right:max(14px,calc(50% - 290px))}.kj-sc{zoom:1.28}.kj-wc{zoom:1.35}.kj-top{zoom:1.18}}
/* 横長（パソコン・タブレット）：左に売り場、右にカウンター */
@media (min-width:640px) and (min-aspect-ratio:11/10){
  .kj-body{flex-direction:row;align-items:stretch}
  .kj-booth{flex:1.35 1 0;height:100%}
  .kj-desk{flex:1 1 0;max-width:640px;min-width:330px;min-height:0;justify-content:center;gap:16px;padding:20px 28px}
  .kj-desk::before{left:-8px;right:auto;top:0;bottom:0;width:18px;height:auto;background:linear-gradient(90deg,#5a2a10,#b8622c 40%,#7a3a16)}
  .kj-t{height:84px}.kj-t .kj-d{width:clamp(14px,1.45vw,22px)}.kj-t small{font-size:13px;line-height:15px}.kj-t.win small{font-size:14px}.kj-t::before{height:12px}
  .kj-lab{font-size:17px;line-height:24px}
  .kj-pick{padding:14px;gap:12px}.kj-w{grid-template-rows:40px 1fr 40px}.kj-w .v{height:92px}.kj-w .v .kj-d{width:46px}.kj-omk{font-size:17px}.kj-omk svg{width:44px;height:44px}
  .kj-buy{height:62px;font-size:18px}.kj-buy .p img.dc{width:21px;height:21px}.kj-ln{height:48px;font-size:16px}.kj-go{height:72px;font-size:24px}
  .kj-done{flex:none;padding:34px 10px}.kj-done b{font-size:24px}.kj-done span{font-size:17px}
  .kj-sheet{align-items:center}.kj-sc{border-radius:20px;box-shadow:0 0 0 4px #e0a21c;padding:20px}
}
@media (min-width:640px) and (min-aspect-ratio:11/10) and (max-height:640px){.kj-desk{gap:9px;padding:12px 24px;min-height:0}.kj-t{height:60px}.kj-w{grid-template-rows:32px 1fr 32px}.kj-w .v{height:62px}.kj-w .v .kj-d{width:32px}.kj-buy{height:50px}.kj-ln{height:40px}}
@media (min-width:640px) and (min-aspect-ratio:11/10) and (max-height:480px){.kj-desk{gap:6px;padding:8px 14px 8px 22px}.kj-lab{font-size:13px;line-height:17px}.kj-t{height:44px}.kj-t .kj-d{width:11px}.kj-t small{font-size:9px;line-height:10px}.kj-t::before{height:7px}.kj-pick{padding:6px}.kj-w{grid-template-rows:27px 1fr 27px}.kj-w .v{height:40px}.kj-w .v .kj-d{width:21px}.kj-omk{font-size:13px}.kj-omk svg{width:26px;height:26px}.kj-buy{height:40px;font-size:13px}.kj-ln{height:32px;font-size:13px}.kj-go{height:44px;font-size:16px}.kj-done{padding:10px}.kj-done b{font-size:17px}.kj-done span{font-size:13px}}
@media (prefers-reduced-motion:reduce){.kj *{animation-duration:.01s!important}}
`;

const addCss = () => { if (!document.getElementById('kj-css')) { const st = document.createElement('style'); st.id = 'kj-css'; st.textContent = CSS; document.head.append(st); } };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

export function showLocked(root) {
  addCss();
  root.innerHTML = `<div class="kj"><div class="kj-wait"><div><span>4桁くじは準備中です</span><a class="kj-back" href="play">${BACK}<span>遊ぶへ</span></a></div></div></div>`;
}

export function openKuji(root, { call, first, dev = null, sample = false, memo = false }) {
  addCss();
  let seen = ''; if (!memo) try { seen = localStorage.getItem(SEEN) || ''; } catch (e) { /* なくてもよい */ }
  const seenDay = () => seen, setSeen = (d) => { seen = d; if (!memo) try { localStorage.setItem(SEEN, d); } catch (e) { /* なくてもよい */ } };
  let S = first, pick = R.randNum().split(''), busy = false, mode = 'buy', fresh = [], skew = S.kuji.now - Date.now(), tick = 0, shown = '';
  const K = () => S.kuji, now = () => Date.now() + skew, once = () => !!K().to; // once：終わりの日があるくじ（元日の 1 回だけ）
  root.innerHTML = `<div class="kj"><header class="kj-top"><a class="kj-back" href="play" aria-label="遊ぶにもどる">${BACK}<span>遊ぶ</span></a><h1 class="kj-title" style="margin:0">4桁くじ${sample ? '（見本）' : ''}</h1><button type="button" class="kj-snd" aria-label="音"></button><span class="kj-coin">${coin}<b></b></span></header>
<main class="kj-body"><section class="kj-booth"><div class="kj-pic"><div class="kj-board"><div class="kj-bh"></div><div class="kj-drums">${'<div class="kj-drum"><div class="kj-strip"></div></div>'.repeat(4)}</div><div class="kj-cd"></div></div></div></section><section class="kj-desk"></section></main></div>`;
  const $ = (q) => root.querySelector(q), desk = $('.kj-desk'), drums = [...root.querySelectorAll('.kj-drum')], coinEl = $('.kj-coin');
  const say = (t) => { const o = $('.kj-msg'); if (o) o.remove(); const m = document.createElement('div'); m.className = 'kj-msg'; m.setAttribute('role', 'status'); m.textContent = t; $('.kj').append(m); setTimeout(() => m.remove(), 2600); };
  const snd = $('.kj-snd'), sndDraw = () => { snd.innerHTML = SPK(soundOn()); snd.classList.toggle('off', !soundOn()); }; sndDraw();
  snd.onclick = () => { setSound(!soundOn()); sndDraw(); };
  root.addEventListener('pointerdown', () => { sfxUnlock(); sfxPreload(['arc-tick', 'arc-stop', 'arc-insert', 'arc-reach', 'arc-jackpot', 'arc-small', 'arc-payout', 'arc-miss', 'arc-spin']); }, { once: true });
  // 絵の幅：スマホは横いっぱい。高さが足りない時は板が見えるように下にそろえる。横長の画面は、欄をうめる大きさ
  const fit = () => { const b = $('.kj-booth'), w = b.clientWidth, h = b.clientHeight, wide = w > 480; const A = 941 / 972, cover = h * A, bw = wide ? Math.max(w, cover) : Math.max(cover, w * 1.04, Math.min(w * 1.22, h / 0.66 * A)); $('.kj-pic').style.setProperty('--bw', Math.ceil(bw) + 'px'); };
  addEventListener('resize', fit);

  // ---------- 板 ----------
  const strip = (i, chs) => { drums[i].querySelector('.kj-strip').innerHTML = chs.map((c) => `<span>${img(c, 'red')}</span>`).join(''); drums[i].querySelector('.kj-strip').style.transform = ''; };
  const setDrums = (n) => drums.forEach((d, i) => { d.classList.toggle('q', !n); if (n) strip(i, [n[i]]); });
  function head() {
    const h = K().hist[0], bh = $('.kj-bh');
    if (mode === 'ready' || mode === 'spin') bh.innerHTML = `<b>${R.md((h || {}).d)}</b> の抽せん`;
    else if (h) bh.innerHTML = `<b>${R.md(h.d)}</b> の当せん番号`;
    else bh.innerHTML = K().next ? `<b>${R.md(K().next.d)}</b> ${once() ? 'の抽せん' : 'はじめての抽せん'}` : '4桁くじ';
  }
  function clock() {
    if (!K().next) { if (shown !== 'end') { $('.kj-cd').textContent = 'くじは終わりました'; shown = 'end'; } return; }
    const ms = K().next.at - now(), gap = R.dayGap(R.kujiLast(now(), 0), K().next.d); // 今日の日付から何日あとか
    const t = gap > 1 ? `${R.md(K().next.d)} ${K().hour}:00 まで<b>あと${gap}日</b>` : `${gap < 1 ? 'きょう' : 'あした'} ${K().hour}:00 まで<b>${R.left(ms)}</b>`;
    if (t !== shown) { $('.kj-cd').innerHTML = t; shown = t; }
    if (ms <= 0 && !busy && mode !== 'spin') refresh(true);
  }
  const coinDraw = () => { coinEl.querySelector('b').textContent = num(S.coin); };

  // ---------- カウンター ----------
  const ticket = (n, sub, cls = '', tones = null) => `<div class="kj-t ${cls}"><div class="n">${[...n].map((c, i) => img(c, tones ? (tones[i] ? 'red' : 'off') : 'ink')).join('')}</div>${sub ? `<small>${sub}</small>` : ''}</div>`;
  const unread = () => { const h = K().hist[0]; return h && h.d > seenDay() && K().mine.some((m) => m.d === h.d) ? h.d : null; };
  const unpaid = () => K().mine.find((m) => m.sum > 0 && !m.g && m.d <= seenDay()) || null;
  const links = '<div class="kj-links"><button type="button" class="kj-ln" data-a="prize">賞金</button><button type="button" class="kj-ln" data-a="hist">' + (S.kuji.to ? 'みんなの結果' : 'これまでの番号') + '</button></div>';
  const tix = (T) => { let h = ''; for (let i = 0; i < K().max; i++) h += T[i] ? ticket(T[i], '', fresh.includes(T[i]) ? 'new' : '') : '<div class="kj-t none">―</div>'; return `<div class="kj-tix">${h}</div>`; };

  function draw() {
    const T = K().next ? K().next.mine : [], room = K().max - T.length, price = K().price;
    coinDraw(); head();
    if (mode === 'ready') { // 結果をまだ見ていない
      const m = K().mine.find((x) => x.d === K().hist[0].d);
      setDrums('');
      desk.innerHTML = `<div class="kj-lab"><b>${R.md(m.d)} のくじ</b><span>${m.t.length}口</span></div><div class="kj-tix">${m.t.map((n) => ticket(n)).join('')}${'<div class="kj-t none">―</div>'.repeat(Math.max(0, K().max - m.t.length))}</div><div class="kj-done"><b>抽せんが終わりました</b><span>1けたずつ、番号を開けます</span></div><button type="button" class="kj-go" data-a="open">結果を見る</button>${links}`;
      return;
    }
    if (mode === 'spin') return;
    const h = K().hist[0]; setDrums(h ? h.n : '');
    const up = unpaid();
    if (!K().next) { ended(h, up); return; }
    desk.innerHTML = `<div class="kj-lab"><b>${R.md(K().next.d)} のくじ</b><span>${T.length} / ${K().max}口</span></div>${tix(T)}`
      + (up ? `<button type="button" class="kj-go gold" data-a="get" data-d="${up.d}">${coin}<span>${R.md(up.d)} の当たり ${num(up.sum)} を受け取る</span></button>` : '')
      + (room > 0 ? `<div class="kj-pick">${[0, 1, 2, 3].map((i) => `<div class="kj-w" data-i="${i}"><button type="button" data-s="1" aria-label="${i + 1}けた目を 1 つ上げる">${UP}</button><div class="v" role="spinbutton" tabindex="0" aria-label="${i + 1}けた目" aria-valuemin="0" aria-valuemax="9" aria-valuenow="${pick[i]}">${img(pick[i], 'red')}</div><button type="button" data-s="-1" aria-label="${i + 1}けた目を 1 つ下げる">${DOWN}</button></div>`).join('')}<button type="button" class="kj-omk" data-a="rnd">${DICE}<span>おまかせ</span></button></div>
<div class="kj-row"><button type="button" class="kj-buy" data-a="buy"><span>この番号で買う</span><span class="p">${coin}${price}</span></button><button type="button" class="kj-buy b2" data-a="all"><span>おまかせ${room}口</span><span class="p">${coin}${price * room}</span></button></div>`
        : `<div class="kj-done"><b>${K().max}口そろいました</b><span>抽せんは ${R.md(K().next.d)} の ${K().hour}:00です</span></div>`) + links;
    fresh = []; able();
  }
  // くじが全部終わったあと：自分の券と結果・受け取りだけ（もう買えない）
  function ended(h, up) {
    const m = h && K().mine.find((x) => x.d === h.d), T = m ? m.t : [], w = h ? h.w.reduce((a, b) => a + b, 0) : 0;
    desk.innerHTML = `<div class="kj-lab"><b>${R.md((h || {}).d)} のくじ</b><span>${T.length}口</span></div><div class="kj-tix">${T.map((n, i) => ticket(n, m.rk[i] ? `${m.rk[i]}等` : 'はずれ', m.rk[i] ? 'win' : 'lose', R.hits(h.n, n))).join('')}${'<div class="kj-t none">―</div>'.repeat(Math.max(0, K().max - T.length))}</div>`
      + `<div class="kj-done"><b>${!m ? '買った券はありません' : m.sum ? `${coin}${num(m.sum)} 当たり！` : 'はずれでした'}</b><span>${m && m.sum && m.g ? '受け取りました' : `みんなの当たりは ${num(w)}口です`}</span></div>`
      + (up ? `<button type="button" class="kj-go gold" data-a="get" data-d="${up.d}">受け取る</button>` : '') + links;
  }
  function able() {
    const b = desk.querySelector('[data-a=buy]'), a = desk.querySelector('[data-a=all]'); if (!b) return;
    const T = K().next.mine, room = K().max - T.length, dup = T.includes(pick.join(''));
    b.disabled = busy || dup || S.coin < K().price; b.firstElementChild.textContent = dup ? 'もう買った番号' : S.coin < K().price ? 'コインが足りない' : 'この番号で買う'; b.lastElementChild.hidden = dup || S.coin < K().price; b.lastElementChild.style.display = b.lastElementChild.hidden ? 'none' : '';
    a.disabled = busy || S.coin < K().price * room;
  }
  function setPick(i, v) {
    pick[i] = String((v + 10) % 10); const e = desk.querySelector(`.kj-w[data-i="${i}"] .v`); if (!e) return;
    e.innerHTML = img(pick[i], 'red'); e.setAttribute('aria-valuenow', pick[i]); able();
  }
  desk.addEventListener('click', (e) => {
    const s = e.target.closest('[data-s]'), a = e.target.closest('[data-a]');
    if (s) { const i = +s.parentElement.dataset.i; setPick(i, +pick[i] + +s.dataset.s); sfx('arc-tick', { vol: 0.6 }); return; }
    if (!a || a.disabled) return;
    const k = a.dataset.a;
    if (k === 'rnd') { roll(); return; }
    if (k === 'buy') buy([pick.join('')]);
    if (k === 'all') buy(R.pickNums(K().max - K().next.mine.length, K().next.mine));
    if (k === 'open') reveal();
    if (k === 'get') claim(a.dataset.d);
    if (k === 'prize') prize();
    if (k === 'hist') history();
  });
  desk.addEventListener('keydown', (e) => { const w = e.target.closest('.kj-w'); if (!w) return; const i = +w.dataset.i; if (e.key === 'ArrowUp') setPick(i, +pick[i] + 1); else if (e.key === 'ArrowDown') setPick(i, +pick[i] - 1); else if (/^[0-9]$/.test(e.key)) { setPick(i, +e.key); const n = desk.querySelector(`.kj-w[data-i="${i + 1}"] .v`); if (n) n.focus(); } else return; e.preventDefault(); });
  // 数字を上下になぞって変える
  let drag = null;
  desk.addEventListener('pointerdown', (e) => { const v = e.target.closest('.v'); if (!v) return; drag = { i: +v.parentElement.dataset.i, y: e.clientY }; try { v.setPointerCapture(e.pointerId); } catch (x) { /* なくてもよい */ } });
  desk.addEventListener('pointermove', (e) => { if (!drag) return; const k = Math.trunc((drag.y - e.clientY) / 22); if (k) { setPick(drag.i, +pick[drag.i] + Math.sign(k)); drag.y -= Math.sign(k) * 22; sfx('arc-tick', { vol: 0.5 }); } });
  for (const t of ['pointerup', 'pointercancel']) desk.addEventListener(t, () => { drag = null; });
  async function roll() { // おまかせ：4 つの輪がころころ変わって決まる
    if (busy) return; busy = true; able(); const n = R.pickNums(1, K().next.mine)[0] || R.randNum();
    for (let k = 0; k < 9; k++) { for (let i = 0; i < 4; i++) if (k < 5 + i) setPick(i, k === 4 + i ? +n[i] : Math.floor(Math.random() * 10)); sfx('arc-tick', { vol: 0.35, rate: 1 + k * 0.03 }); await wait(55); }
    busy = false; able();
  }

  // ---------- 受け口 ----------
  const errText = (e) => { const m = String((e && e.message) || e); return /足りない/.test(m) ? '島コインが足りません' : /終わりました/.test(m) ? 'くじは終わりました' : /limit/.test(m) ? `${once() ? '1人' : '1回'} ${K().max}口までです` : /もう買って/.test(m) ? 'その番号はもう買ってあります' : /時間をすぎ/.test(m) ? '抽せんの時間をすぎました' : 'うまくいきませんでした。もう一度'; };
  async function send(body) { const r = await call(body); if (!r || !r.kuji) throw new Error('bad'); S = r; skew = r.kuji.now - Date.now(); return r.kuji; }
  async function buy(nums) {
    if (busy || !nums.length) return; busy = true; able();
    try { await send({ t: 'kuji', act: 'buy', d: K().next.d, nums }); fresh = nums; sfx('arc-insert'); setTimeout(() => sfx('arc-stop', { vol: 0.7 }), 260); if (nums.length === 1) pick = (R.pickNums(1, K().next.mine)[0] || '0000').split(''); }
    catch (e) { say(errText(e)); if (/時間をすぎ|終わりました/.test(String(e.message))) { busy = false; return refresh(true); } }
    busy = false; draw();
  }
  async function claim(d, card) {
    if (busy) return; busy = true;
    try {
      const was = S.coin, k = await send({ t: 'kuji', act: 'get', d }), got = k.got || 0; if (card) card.remove();
      if (got) { sfx('arc-payout'); coinBurst(coinEl, Math.min(60, got), COIN); const t0 = performance.now(), to = S.coin; coinEl.querySelector('b').textContent = num(was); const st = (t) => { const p = Math.min(1, Math.max(0, (t - t0 - 900) / 900)); coinEl.querySelector('b').textContent = num(Math.round(was + (to - was) * p)); if (p < 1) requestAnimationFrame(st); }; busy = false; draw(); coinEl.querySelector('b').textContent = num(was); requestAnimationFrame(st); return; }
    } catch (e) { say(errText(e)); }
    busy = false; draw();
  }
  async function refresh(due) { // 時間になった・画面にもどった
    if (busy || mode === 'spin') return; busy = true;
    try { await send({ t: 'kuji', act: 'hi' }); } catch (e) { if (due) skew -= 5000; /* 5 秒あとでもう一度 */ }
    busy = false; enter();
  }
  function enter() { mode = unread() ? 'ready' : 'buy'; if (mode === 'buy' && K().hist[0] && K().hist[0].d > seenDay()) setSeen(K().hist[0].d); draw(); }

  // ---------- 抽せんの結果：1 けたずつ止まる → くじ券を 1 枚ずつ照らし合わせる ----------
  async function reveal() {
    if (busy) return; busy = true; mode = 'spin'; head();
    const h = K().hist[0], m = K().mine.find((x) => x.d === h.d), go = desk.querySelector('[data-a=open]'); if (go) { go.disabled = true; go.style.visibility = 'hidden'; }
    const done = desk.querySelector('.kj-done'); if (done) done.innerHTML = '<b>まわっています…</b><span>左から順に止まります</span>';
    const H = drums[0].getBoundingClientRect().height, turn = [22, 34, 47, 66], ms = [1500, 2400, 3400, 5200];
    let lastTick = 0;
    sfx('arc-spin', { vol: 0.8 });
    await Promise.all(drums.map((d, i) => new Promise((ok) => {
      d.classList.remove('q'); const L = Array.from({ length: turn[i] }, () => String(Math.floor(Math.random() * 10))); L[0] = h.n[i]; // いちばん上＝止まる数字（上から下へ流れる）
      strip(i, L); const s = d.querySelector('.kj-strip'), len = (L.length - 1) * H, t0 = performance.now(); let was = -1;
      const f = (t) => {
        const p = Math.min(1, (t - t0) / ms[i]), q = 1 - (1 - p) ** (i === 3 ? 3.2 : 2.4), y = -len * (1 - q);
        s.style.transform = `translateY(${y.toFixed(2)}px)`;
        const c = Math.floor(-y / H); if (c !== was && t - lastTick > 42) { was = c; lastTick = t; sfx('arc-tick', { vol: 0.28, rate: 0.9 + i * 0.05 }); }
        if (p < 1) requestAnimationFrame(f); else { strip(i, [h.n[i]]); d.classList.add('hit'); setTimeout(() => d.classList.remove('hit'), 600); sfx(i === 2 ? 'arc-reach' : 'arc-stop'); ok(); }
      };
      requestAnimationFrame(f);
    })));
    await wait(450);
    const cards = [...desk.querySelectorAll('.kj-t:not(.none)')];
    if (done) done.innerHTML = '<b>くじ券とくらべます</b><span>合っている数字が赤く光ります</span>';
    for (let i = 0; i < m.t.length; i++) {
      const rk = m.rk[i], el = document.createElement('div'); el.innerHTML = ticket(m.t[i], rk ? `${rk}等` : 'はずれ', `chk ${rk ? 'win' : 'lose'}`, R.hits(h.n, m.t[i])); cards[i].replaceWith(el.firstChild);
      sfx(rk ? 'arc-small' : 'arc-tick', { vol: rk ? 1 : 0.5 }); await wait(rk ? 620 : 330);
    }
    await wait(350); setSeen(h.d); busy = false;
    if (m.sum > 0) { winCard(m, h); mode = 'buy'; }
    else {
      sfx('arc-miss', { vol: 0.6 });
      if (done) done.innerHTML = '<b>ざんねん、はずれ</b><span>' + (K().next ? 'つぎの番号はどうする？' : 'くじはこれで終わりです') + '</span>';
      if (go) { go.disabled = false; go.style.visibility = ''; go.textContent = K().next ? 'つぎのくじへ' : 'とじる'; go.dataset.a = ''; go.onclick = () => { mode = 'buy'; draw(); }; }
      mode = 'after';
    }
  }
  function winCard(m, h) {
    const best = Math.min(...m.rk.filter(Boolean)), n = m.t[m.rk.indexOf(best)], cnt = m.rk.filter(Boolean).length;
    sfx(best <= 2 ? 'arc-jackpot' : 'arc-jp-hit');
    const w = document.createElement('div'); w.className = 'kj-win'; w.setAttribute('role', 'dialog'); w.setAttribute('aria-label', `${best}等の当たり`);
    w.innerHTML = `<div class="kj-wc"><h2>${best}等 大当たり！</h2><div class="n">${[...n].map((c, i) => img(c, R.hits(h.n, n)[i] ? 'red' : 'off')).join('')}</div><div class="w">${coin}<span>${num(m.sum)}</span></div><p>${cnt > 1 ? `${cnt}口ぶんの合計です` : R.RANKS[best - 1][1]}</p><button type="button" class="kj-go gold">受け取る</button></div>`;
    if (best >= 3) w.querySelector('h2').textContent = `${best}等 当たり！`;
    w.querySelector('button').onclick = () => claim(m.d, w);
    $('.kj').append(w); w.querySelector('button').focus({ preventScroll: true });
    coinBurst(w.querySelector('.w img'), best <= 2 ? 60 : 24, COIN);
  }

  // ---------- 賞金・これまでの番号 ----------
  function sheet(title, html) {
    const o = $('.kj-sheet'); if (o) o.remove();
    const w = document.createElement('div'); w.className = 'kj-sheet'; w.innerHTML = `<div class="kj-sc" role="dialog" aria-label="${title}"><h2 class="kj-sh"><span>${title}</span><button type="button" class="kj-x" aria-label="とじる">${CLOSE}</button></h2>${html}</div>`;
    w.onclick = (e) => { if (e.target === w || e.target.closest('.kj-x')) w.remove(); }; $('.kj').append(w); w.querySelector('.kj-x').focus({ preventScroll: true });
  }
  function prize() {
    const win = '1234', ex = ['1234', '7234', '2143', '5634'], p = K().pay;
    sheet('賞金', `<div class="kj-ex"><span>当せん番号が</span><span class="n">${[...win].map((c) => img(c, 'red')).join('')}</span><span>の時</span></div>`
      + ex.map((n, i) => `<div class="kj-pr"><b>${R.RANKS[i][0]}</b><span class="n">${[...n].map((c, j) => img(c, R.hits(win, n)[j] ? 'red' : 'off')).join('')}</span><span class="c">${R.RANKS[i][1]}</span><span class="m">${coin}${num(p[i])}</span></div>`).join('')
      + `<ul class="kj-ru"><li>・抽せんは${once() ? ` ${R.md(K().to)} の ${K().hour}:00 に 1回だけ` : `${K().hist.length ? '' : ` ${R.md(K().next.d)} から`}毎日 ${K().hour}:00`}。番号はみんな同じ</li><li>・1口 ${K().price}コイン、${once() ? '1人' : '1回'} ${K().max}口まで</li><li>・1口でもらえるのは、いちばん上の賞だけ</li><li>・もらえるのは島コインだけ</li></ul>`);
  }
  function history() {
    const M = new Map(K().mine.map((m) => [m.d, m]));
    const row = (h) => { const m = M.get(h.d), hid = h.d > seenDay(), b = m ? Math.min(9, ...m.rk.filter(Boolean)) : 9; return `<div class="kj-hr"><b>${R.md(h.d)}</b><span class="n">${hid ? '<span>まだ見ていない</span>' : [...h.n].map((c) => img(c, 'red')).join('')}</span><span class="w">${h.w.some(Boolean) ? num(h.w.reduce((a, b) => a + b, 0)) + '口' : 'なし'}</span><span class="me ${m && b < 9 && !hid ? 'on' : ''}">${!m ? '―' : hid ? '？' : b < 9 ? `${b}等` : 'はずれ'}</span></div>`; };
    sheet(once() ? 'みんなの結果' : 'これまでの番号', K().hist.length ? '<div class="kj-hr hd"><b>日</b><span class="n">当せん番号</span><span class="w">みんなの当たり</span><span class="me">自分</span></div>' + K().hist.map(row).join('') : `<p class="kj-ru">${once() && K().next ? `発表は ${R.md(K().next.d)} の ${K().hour}:00 です` : 'まだ抽せんがありません'}</p>`);
  }

  if (dev) { const b = document.createElement('button'); b.type = 'button'; b.className = 'kj-dev'; b.textContent = '見本：抽せんの時間へ'; b.onclick = () => { if (busy || mode === 'spin') return; if (!K().next) { location.reload(); return; } const r = dev.skip(); S = r; skew = r.kuji.now - Date.now(); const w = $('.kj-win'); if (w) w.remove(); enter(); if (!K().next) b.textContent = '見本：はじめから'; }; $('.kj').append(b); }
  document.addEventListener('visibilitychange', () => { if (!document.hidden && now() - K().now > 60e3) refresh(false); });
  addEventListener('keydown', (e) => { if (e.key === 'Escape') { const s = $('.kj-sheet'); if (s) s.remove(); } });
  enter(); fit(); clock(); tick = setInterval(clock, 250);
  return { state: () => S, reveal, enter, set: (r) => { S = r; skew = r.kuji.now - Date.now(); enter(); }, stop: () => clearInterval(tick) };
}

// メダルの塔（medal.html・ためし。管理者だけ）：塔と 4 段の回る輪の 3D と、手元のボタン。決まり（財布・倍率）は js/medal/rules.js、形と物理は js/medal/physics.js。
//   12/17 本人が見せてくれた動画の機械の仕組み（押し出しの台はない）：
//   ・手元で BET を決めて「ボール発射」。ボールは 1 段目の右の箱から打ち出され、手前の光る弓形のといを左右に転がり、
//     勢いが落ちると内へ転がって、前の窓から目の前を通るポケットに落ちる。止まったポケットが結果（決めた道は走らない。物理で動く）。
//   ・輪はずっと回る。1 段目は OUT と、向かい合わせの UP が 2 つ。UP の口の外のふちから、門の板が上がったり下がったりする。
//   ・UP に入ると、ボールは塔の中（金の柱 3 本のかご）を上がり、次の段の左の箱の穴から出て、また転がる。カメラもその段へ寄る。
//   ・2 段目（赤いすけた輪）：×1・×2・×?・UP。3 段目（青）：×3・×6・×?・HOLD・UP。最上段（透明なドームの中の赤い皿）：×6・×12・×15・JP。
//   ・段ごとに外を透明なガラスが囲む（前は低く、うしろは高い。ボールとポケットがかくれない）。ガラスにも当たる。
//   絵の形は physics.js の当たりの形と同じ数から作る（見た目と結果がずれない）。MEDAL.sweep で、ボールと絵の三角形のめり込みを毎コマ計れる。
//   見た目は島の木と南国とオレンジの色。実在の機械の名前・ロゴ・炎や雷や岩の絵は使わない。幾何学模様・魔法陣の演出は使わない（本人の決まり）。
import * as THREE from 'three';
import * as R from './rules.js';
import * as P from './physics.js';
import { sfx, sfxUnlock, sfxPreload, soundOn, setSound } from '../play/arcsfx.js';

// ---------- 大きさ（m のつもり。physics.js と同じ） ----------
const { BR, NS, ST, RT, TW, ROLL_UP, HOOD_H, SIGN_H, LIP_H, LIP_R, CAGE, ROD, FRONT, INNER_H, GLASS_R, BOX, CAP_T, RAIL_R, RAIL_OFF, RAIL_UP, ILIP_R, ILIP_UP } = P;
const ease = (u) => u * u * (3 - 2 * u);
const posAt = (r, th, y, out) => out.set(r * Math.cos(th), y, r * Math.sin(th)); // 角度 th（x＝cos・z＝sin）の所

const BET_KEY = 'medal.bet'; // 端末に覚えるのは BET の数だけ（島コインの数は受け口だけが数える）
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

// 段ごとの色（12/19 本人：各段をもっと分かりやすく）。段の土台と、右上の段の札（いまの段が光る）を同じ色にする
const STAGE_HEX = [0xf08a24, 0xe0403a, 0x2f74d8, 0xd9a010];
const STAGE_CSS = STAGE_HEX.map((c) => '#' + c.toString(16).padStart(6, '0'));
// JP ルーレットの目の色（倍率が大きいほど赤く）
const JPR_COL = { 30: ['#fff3d0', '#7a4a1e'], 40: ['#ffe08a', '#7a4a1e'], 50: ['#ffc83a', '#7a2a08'], 60: ['#ff9a3a', '#ffffff'], 80: ['#ff6a2a', '#ffffff'], 100: ['#e8302a', '#fff3a0'], 120: ['#b0102a', '#ffe060'] };

// ---------- 画面（DOM） ----------
const CSS = `
html,body{margin:0;height:100%;background:#1d2a33;overscroll-behavior:none}
.md-app{position:fixed;inset:0;display:flex;flex-direction:column;height:100dvh;font-family:system-ui,-apple-system,"Hiragino Sans","Yu Gothic UI",sans-serif;color:#3a2a18;-webkit-user-select:none;user-select:none}
.md-top,.md-bot{flex:none;display:flex;align-items:center;gap:8px;padding:0 10px;background:linear-gradient(#fff6e6,#ffe7c4);box-sizing:border-box;min-width:0}
.md-top{height:calc(52px + env(safe-area-inset-top));padding-top:env(safe-area-inset-top);border-bottom:2px solid #e8a04a}
.md-bot{height:calc(136px + env(safe-area-inset-bottom));padding-bottom:env(safe-area-inset-bottom);border-top:2px solid #e8a04a;gap:10px}
.md-back{flex:none;display:flex;align-items:center;gap:4px;height:36px;padding:0 12px 0 8px;border:2px solid #e3b077;border-radius:12px;background:#fff;color:#7a4a1e;font-weight:800;font-size:14px;text-decoration:none;white-space:nowrap;box-sizing:border-box}
.md-title{flex:1;min-width:0;font-size:min(17px,4.4vw);font-weight:900;white-space:nowrap;overflow:hidden;color:#c2560e}
.md-snd{flex:none;width:36px;height:36px;display:grid;place-items:center;border:2px solid #e3b077;border-radius:12px;background:#fff;color:#7a4a1e;padding:0;cursor:pointer;box-sizing:border-box}
.md-snd.off{color:#b9a58c}
.md-cnt{flex:none;display:flex;align-items:center;gap:5px;height:36px;padding:0 12px 0 6px;border-radius:18px;background:#3a2a18;color:#ffe27a;font-weight:900;font-size:min(17px,4.4vw);white-space:nowrap;font-variant-numeric:tabular-nums;box-sizing:border-box}
.md-cnt i{width:22px;height:22px;border-radius:50%;background:radial-gradient(circle at 38% 34%,#fff3a8,#f2c440 55%,#b8861c);box-shadow:inset 0 0 0 2px #a87414}
.md-wal{flex:none;display:flex;flex-direction:column;align-items:flex-end;gap:2px}
.md-wal .md-cnt{height:30px}
.md-cnt i.md{background:radial-gradient(circle at 38% 34%,#ffffff,#d8dde4 50%,#8a94a0);box-shadow:inset 0 0 0 2px #6a7480,inset 0 0 0 5px #c4ccd6}
.md-ic{display:flex;align-items:center;gap:3px;font-weight:800;font-size:11px;line-height:13px;color:#7a4a1e;white-space:nowrap;font-variant-numeric:tabular-nums}
.md-ic img.dc{width:13px;height:13px;image-rendering:pixelated;filter:drop-shadow(0 1px 1px rgba(0,0,0,.25))}
img.dc{image-rendering:pixelated}
.md-buy{flex:1;min-width:0;height:56px;padding:0 10px;border:2px solid #b8540e;border-radius:14px;background:linear-gradient(#fff3a0,#ffc838);color:#7a2a08;font:900 15px system-ui,sans-serif;white-space:nowrap;overflow:hidden;cursor:pointer;box-sizing:border-box;touch-action:manipulation}
.md-buy:disabled{filter:grayscale(.7);opacity:.5;cursor:default}
.md-buy.go{animation:mdgo .7s ease-in-out infinite alternate}
.md-buy .l{display:none}
@media (min-width:600px){.md-buy .s{display:none}.md-buy .l{display:inline}}
.md-gbtn{position:absolute;right:8px;bottom:8px;height:56px;padding:0 16px;border:3px solid #7a2aa8;border-radius:16px;background:linear-gradient(#f4d8ff,#c88af0);color:#4a1270;font:900 16px system-ui,sans-serif;white-space:nowrap;cursor:pointer;box-shadow:0 4px 0 #5a1a88;touch-action:manipulation}
.md-gbtn:disabled{filter:grayscale(.7);opacity:.55;cursor:default;box-shadow:none}
.md-gp{position:absolute;inset:0;display:none;place-items:center;background:rgba(30,20,10,.55)}
.md-gp.on{display:grid}
.md-gp-in{width:min(340px,calc(100% - 20px));box-sizing:border-box;display:flex;flex-direction:column;align-items:stretch;gap:10px;padding:14px;border-radius:20px;background:#fff6e6;border:3px solid #e8a04a;box-shadow:0 10px 30px rgba(0,0,0,.4)}
.md-gp-t{text-align:center;font-weight:900;font-size:18px;color:#7a2aa8;white-space:nowrap}
.md-gp-m{text-align:center;font-weight:800;font-size:13px;color:#7a4a1e;white-space:nowrap;overflow:hidden}
.md-gp-row{display:flex;gap:8px}
.md-gp-row button{flex:1;min-width:0;height:56px;padding:0 6px;border:2px solid #7a2aa8;border-radius:14px;background:linear-gradient(#f4d8ff,#c88af0);color:#4a1270;font:900 14px system-ui,sans-serif;white-space:nowrap;overflow:hidden;cursor:pointer;touch-action:manipulation}
.md-gp-row button:disabled{filter:grayscale(.7);opacity:.5;cursor:default}
.md-gp-x{height:48px;border:2px solid #e3b077;border-radius:14px;background:#fff;color:#7a4a1e;font:900 15px system-ui,sans-serif;cursor:pointer}
.md-gp-got{display:none;flex-direction:column;align-items:center;gap:4px;padding:10px;border-radius:16px;background:#fff;border:3px solid #ccc}
.md-gp-got.on{display:flex;animation:mdgot .5s cubic-bezier(.3,1.6,.5,1) both}
.md-gp-got img{width:96px;height:96px;object-fit:contain;image-rendering:pixelated}
.md-gp-got b{font-size:16px;white-space:nowrap}
.md-gp-got small{font-weight:800;font-size:12px;color:#7a4a1e;white-space:nowrap}
.md-gp-got .rk{font-weight:900;font-size:13px;padding:1px 10px;border-radius:9px;color:#fff;background:#8a8a8a;white-space:nowrap}
.md-gp-got.r-R{border-color:#3a8ae8}.md-gp-got.r-R .rk{background:#3a8ae8}
.md-gp-got.r-SR{border-color:#a040e0;box-shadow:0 0 18px rgba(160,64,224,.6)}.md-gp-got.r-SR .rk{background:#a040e0}
.md-gp-got.r-SSR{border-color:#e8b020;box-shadow:0 0 26px rgba(255,200,40,.9)}.md-gp-got.r-SSR .rk{background:#e8a010}
@keyframes mdgot{0%{transform:scale(.4);opacity:0}100%{transform:none;opacity:1}}
.md-cnt.pop{animation:mdpop .35s ease-out}
@keyframes mdpop{0%{transform:scale(1.18)}100%{transform:none}}
.md-stage{position:relative;flex:1;min-height:0;overflow:hidden;touch-action:none}
.md-stage canvas{display:block;width:100%;height:100%}
.md-say{position:absolute;left:50%;top:10px;transform:translateX(-50%);max-width:calc(100% - 20px);box-sizing:border-box;padding:6px 16px;border-radius:18px;background:rgba(58,42,24,.82);color:#fff6e0;font-weight:900;font-size:min(16px,4.2vw);white-space:nowrap;overflow:hidden;pointer-events:none}
.md-say b{color:#ffd23a}
.md-say.big{background:rgba(194,64,14,.9);font-size:min(20px,5.2vw)}
.md-pan{flex:1;min-width:0;max-width:440px;display:flex;flex-direction:column;gap:8px}
.md-row{display:flex;align-items:center;gap:6px;white-space:nowrap;min-width:0}
.md-lab{flex:none;font-weight:900;font-size:13px;color:#7a4a1e;width:34px}
.md-arw{flex:none;width:52px;height:56px;border:2px solid #e3b077;border-radius:14px;background:#fff;color:#c2560e;font:900 20px system-ui,sans-serif;padding:0;cursor:pointer;box-sizing:border-box;touch-action:manipulation}
.md-arw:disabled{opacity:.4;cursor:default}
.md-bet{flex:none;min-width:56px;height:56px;display:grid;place-items:center;border-radius:14px;background:#3a2a18;color:#ffe27a;font-weight:900;font-size:24px;font-variant-numeric:tabular-nums;box-sizing:border-box}
.md-unit{flex:none;font-weight:800;font-size:14px;color:#7a4a1e}
.md-gw{position:absolute;left:8px;bottom:8px;display:flex;align-items:center;gap:6px;padding:4px 6px 4px 10px;border-radius:14px;background:rgba(255,246,230,.92);border:2px solid #f0c890;font-weight:900;font-size:13px;color:#7a4a1e;white-space:nowrap;pointer-events:none}
.md-get{flex:none;min-width:56px;height:26px;padding:0 8px;display:flex;align-items:center;border-radius:10px;background:#fff;color:#c2400e;font-weight:900;font-size:16px;font-variant-numeric:tabular-nums;box-sizing:border-box}
.md-fire{flex:none;margin-left:auto;width:120px;height:120px;border-radius:50%;border:4px solid #b8540e;background:radial-gradient(circle at 40% 34%,#fff3a0,#ffc838 45%,#f08a1a);color:#7a2a08;font:900 19px system-ui,sans-serif;white-space:nowrap;padding:0;cursor:pointer;box-sizing:border-box;box-shadow:0 5px 0 #a8480c;touch-action:manipulation}
.md-fire:disabled{filter:grayscale(.7);opacity:.55;cursor:default;box-shadow:none}
.md-fire.go{animation:mdgo .9s ease-in-out infinite alternate}
@keyframes mdgo{0%{transform:none}100%{transform:scale(1.06)}}
.md-slot{position:absolute;left:50%;top:54%;transform:translate(-50%,-50%) scale(.6);opacity:0;pointer-events:none;transition:opacity .2s,transform .25s cubic-bezier(.3,1.6,.5,1)}
.md-slot.on{opacity:1;transform:translate(-50%,-50%) scale(1)}
.md-slot-in{display:flex;flex-direction:column;align-items:center;gap:6px;padding:10px 14px 14px;border-radius:22px;border:4px solid #ffd23a;background:linear-gradient(#ff9a3a,#d8501a);box-shadow:0 0 0 3px #8a3a0e,0 8px 24px rgba(0,0,0,.35)}
.md-slot-t{font-weight:900;font-size:17px;color:#fff6d0;white-space:nowrap;letter-spacing:.06em;text-shadow:0 2px 0 #8a3a0e}
.md-reel{position:relative;width:176px;height:112px;overflow:hidden;border-radius:14px;background:linear-gradient(#fff,#fff3d6 50%,#fff);box-shadow:inset 0 0 0 3px #8a3a0e,inset 0 10px 14px rgba(120,60,10,.35),inset 0 -10px 14px rgba(120,60,10,.35)}
.md-reel b{position:absolute;left:0;right:0;top:50%;height:76px;margin-top:-38px;display:grid;place-items:center;font:900 60px/1 system-ui,sans-serif;color:#c2400e;white-space:nowrap;font-variant-numeric:tabular-nums;-webkit-text-stroke:2px #7a2a08}
.md-reel::after{content:"";position:absolute;left:6px;right:6px;top:50%;height:80px;margin-top:-40px;border-top:3px solid rgba(194,64,14,.55);border-bottom:3px solid rgba(194,64,14,.55);pointer-events:none}
.md-slot.hit .md-slot-in{animation:mdhit .5s ease-in-out infinite alternate}
.md-slot.hit .md-reel b.c{animation:mdnum .45s cubic-bezier(.3,1.8,.5,1) both;color:#ff2a10}
.md-slot.big .md-reel{background:linear-gradient(#fff8c0,#ffe060 50%,#fff8c0)}
@keyframes mdhit{0%{box-shadow:0 0 0 3px #8a3a0e,0 0 12px 4px rgba(255,220,80,.6)}100%{box-shadow:0 0 0 3px #8a3a0e,0 0 34px 14px rgba(255,230,120,.95)}}
@keyframes mdnum{0%{transform:scale(1)}50%{transform:scale(1.35)}100%{transform:scale(1.15)}}
.md-wait{position:fixed;inset:0;display:grid;place-items:center;background:#fff6e6;font:800 16px system-ui,sans-serif;color:#7a4a1e}
.md-wait div{display:flex;flex-direction:column;align-items:center;gap:14px;white-space:nowrap}

/* ---- 12/19 本人「ボタンのデザインダサすぎる！」：金・真ちゅう・赤のつやのある質感（金の縁・上のツヤ・下の厚み・押すと沈んで光る） ---- */
.md-arw,.md-buy,.md-gbtn,.md-gp-row button,.md-gp-x{position:relative;overflow:hidden;border:3px solid transparent;transition:transform .08s,box-shadow .08s,filter .12s;-webkit-tap-highlight-color:transparent}
.md-arw::before,.md-buy::before,.md-gbtn::before,.md-gp-row button::before,.md-gp-x::before{content:"";position:absolute;left:6%;right:6%;top:3px;height:42%;border-radius:10px 10px 40% 40%/10px 10px 14px 14px;background:linear-gradient(rgba(255,255,255,.75),rgba(255,255,255,.08));pointer-events:none}
.md-arw:active:not(:disabled),.md-buy:active:not(:disabled),.md-gbtn:active:not(:disabled),.md-gp-row button:active:not(:disabled),.md-gp-x:active{transform:translateY(4px);filter:brightness(1.18) saturate(1.1)}
.md-arw:disabled,.md-buy:disabled,.md-gbtn:disabled,.md-gp-row button:disabled{filter:saturate(.25) brightness(.92);opacity:.6;transform:translateY(3px);box-shadow:0 2px 0 rgba(90,50,10,.5)!important;animation:none}
/* 赤い漆の ▼▲ */
.md-arw{width:54px;height:56px;border-radius:16px;color:#fff;font:900 22px system-ui,sans-serif;text-shadow:0 2px 0 #6a0a06,0 0 6px rgba(255,200,160,.6);
  background:radial-gradient(120% 80% at 50% 18%,#ff8a6a,#e8301c 48%,#a8140e 100%) padding-box,linear-gradient(#fff2b0,#e8b030 40%,#a06a10 75%,#ffe48a) border-box;
  box-shadow:0 5px 0 #5a1206,0 8px 10px rgba(60,20,0,.35),inset 0 -4px 6px rgba(90,0,0,.45)}
.md-arw:active:not(:disabled){box-shadow:0 1px 0 #5a1206,0 0 16px rgba(255,120,60,.85),inset 0 -2px 4px rgba(90,0,0,.45)}
/* BET の数：真ちゅうの枠の黒い窓に、光る数字 */
.md-bet{min-width:60px;height:56px;border-radius:14px;border:3px solid transparent;color:#ffe46a;font-size:26px;text-shadow:0 0 8px rgba(255,200,40,.9),0 0 2px #fff6c0;
  background:radial-gradient(90% 70% at 50% 30%,#4a3218,#1a0e04 80%) padding-box,linear-gradient(#fff2b0,#d8a028 45%,#8a5a08 80%,#f0c860) border-box;
  box-shadow:inset 0 3px 8px rgba(0,0,0,.7),0 3px 0 #6a4206}
/* 金のボタン（メダルを買う・とじる） */
.md-buy,.md-gp-x{border-radius:16px;color:#5a2a04;font-weight:900;text-shadow:0 1px 0 rgba(255,255,255,.75);
  background:linear-gradient(#fff8d0,#ffd84a 42%,#f0a818 70%,#ffc838) padding-box,linear-gradient(#8a5206,#d89a20 50%,#6a3a02) border-box;
  box-shadow:0 5px 0 #7a4404,0 8px 12px rgba(80,40,0,.35),inset 0 -4px 6px rgba(160,80,0,.35)}
.md-buy{display:flex;align-items:center;justify-content:center;gap:6px;font-size:15px}
.md-buy svg,.md-buy img.dc{flex:none;width:22px;height:22px;filter:drop-shadow(0 1px 0 rgba(90,40,0,.5))}
.md-buy:active:not(:disabled),.md-gp-x:active{box-shadow:0 1px 0 #7a4404,0 0 18px rgba(255,210,60,.95),inset 0 -2px 4px rgba(160,80,0,.35)}
.md-buy.go{animation:mdglowG 1s ease-in-out infinite alternate}
@keyframes mdglowG{0%{box-shadow:0 5px 0 #7a4404,0 8px 12px rgba(80,40,0,.35),inset 0 -4px 6px rgba(160,80,0,.35)}100%{box-shadow:0 5px 0 #7a4404,0 0 22px 4px rgba(255,214,60,.95),inset 0 -4px 6px rgba(160,80,0,.35)}}
/* ボール発射：真ちゅうの台座に乗った、赤く光る大きな丸い押しボタン */
.md-fire{position:relative;width:122px;height:122px;border:none;border-radius:50%;color:#fff;font:900 19px system-ui,sans-serif;letter-spacing:.02em;text-shadow:0 2px 0 #6a0604,0 0 10px rgba(255,220,180,.8);
  background:radial-gradient(circle at 50% 50%,transparent 49px,#7a4a08 50px,#ffe68a 53px,#d89a20 56px,#8a5206 59px,#5a3002 61px),radial-gradient(circle at 42% 30%,#ffd0c0 0,#ff5a3a 22%,#e0200e 52%,#9a0c06 78%,#5a0402 100%);
  box-shadow:0 6px 0 #4a2802,0 10px 16px rgba(60,20,0,.45),inset 0 -8px 14px rgba(60,0,0,.55),inset 0 6px 10px rgba(255,210,190,.35);transition:transform .08s,box-shadow .1s,filter .12s;-webkit-tap-highlight-color:transparent}
.md-fire::before{content:"";position:absolute;left:24%;right:24%;top:13%;height:26%;border-radius:50%;background:linear-gradient(rgba(255,255,255,.85),rgba(255,255,255,0));pointer-events:none}
.md-fire:active:not(:disabled){transform:translateY(5px) scale(.98);box-shadow:0 1px 0 #4a2802,0 0 26px 6px rgba(255,90,40,.9),inset 0 -5px 10px rgba(60,0,0,.55);filter:brightness(1.15)}
.md-fire:disabled{filter:saturate(.2) brightness(.95);opacity:.62;box-shadow:0 2px 0 #4a2802,inset 0 -6px 12px rgba(0,0,0,.35)}
.md-fire.go{animation:mdglowR 1.1s ease-in-out infinite alternate}
@keyframes mdglowR{0%{box-shadow:0 6px 0 #4a2802,0 10px 16px rgba(60,20,0,.45),inset 0 -8px 14px rgba(60,0,0,.55),inset 0 6px 10px rgba(255,210,190,.35)}100%{box-shadow:0 6px 0 #4a2802,0 0 26px 8px rgba(255,90,40,.75),inset 0 -8px 14px rgba(60,0,0,.55),inset 0 6px 10px rgba(255,210,190,.35)}}
/* メダルでガチャ：カプセルの絵の付いた、赤と金のボタン。引ける時はときどきキラッ */
.md-gbtn{position:absolute;display:flex;align-items:center;gap:8px;height:58px;padding:0 16px 0 10px;border-radius:18px;color:#fff;font:900 16px system-ui,sans-serif;text-shadow:0 2px 0 #5a0a04,0 0 8px rgba(255,200,160,.6);
  background:radial-gradient(120% 90% at 30% 15%,#ff8a5a,#e0281a 45%,#8a0c08 100%) padding-box,linear-gradient(#fff4b8,#f0b830 40%,#9a6208 75%,#ffe07a) border-box;
  box-shadow:0 5px 0 #4a0a04,0 9px 14px rgba(40,10,0,.45),inset 0 -4px 8px rgba(80,0,0,.5)}
.md-gbtn svg{flex:none;width:36px;height:36px;filter:drop-shadow(0 2px 1px rgba(60,0,0,.6))}
.md-gbtn::after{content:"";position:absolute;top:-20%;bottom:-20%;width:34%;left:-50%;transform:skewX(-22deg);background:linear-gradient(90deg,transparent,rgba(255,255,255,.85),transparent);pointer-events:none;animation:mdshine 3.2s ease-in-out infinite}
.md-gbtn:disabled::after{display:none}
@media (max-width:384px){.md-row{gap:4px}.md-lab{width:30px}.md-arw{width:48px}.md-bet{min-width:54px}}
@keyframes mdshine{0%,68%{left:-50%}86%,100%{left:130%}}
.md-gbtn:active:not(:disabled){box-shadow:0 1px 0 #4a0a04,0 0 20px 4px rgba(255,110,60,.9),inset 0 -2px 4px rgba(80,0,0,.5)}
/* ガチャの窓：金の縁の特別な箱 */
.md-gp{background:radial-gradient(circle at 50% 45%,rgba(60,30,0,.45),rgba(20,10,0,.78))}
.md-gp-in{position:relative;border:5px solid transparent;border-radius:24px;padding:12px 14px 14px;
  background:linear-gradient(#fffaf0,#fff0d4 60%,#ffe4b8) padding-box,linear-gradient(135deg,#fff4b8,#d89a20 25%,#fff0a0 50%,#b07810 75%,#ffe48a) border-box;
  box-shadow:0 0 0 2px #6a3a02,0 14px 34px rgba(0,0,0,.55),inset 0 0 0 2px rgba(216,154,32,.45)}
.md-gp-t{margin:-12px -14px 0;padding:8px 0 9px;border-radius:18px 18px 10px 10px;color:#fff3b0;font-size:19px;letter-spacing:.06em;text-shadow:0 2px 0 #5a0a04,0 0 8px rgba(255,200,80,.8);
  background:linear-gradient(#ff6a4a,#d0201a 55%,#8a0c08);box-shadow:inset 0 -3px 0 rgba(255,200,80,.6),inset 0 2px 0 rgba(255,255,255,.35)}
.md-gp-in{isolation:isolate}
.md-gp-t,.md-gp-m,.md-gp-row,.md-gp-x,.md-gp-got{z-index:1}
.md-gp-t,.md-gp-m,.md-gp-row{position:relative}
.md-gp-cap{z-index:0}
.md-gp-m{font-size:14px;color:#6a3a08}
.md-gp-m b{color:#c2400e}
.md-gp-row{gap:10px}
.md-gp-row button{display:flex;align-items:center;justify-content:center;gap:5px;height:60px;padding:0 6px;border-radius:16px;color:#fff;font:900 14px system-ui,sans-serif;text-shadow:0 2px 0 #5a0a04;
  background:radial-gradient(120% 90% at 30% 15%,#ff8a5a,#e0281a 45%,#8a0c08 100%) padding-box,linear-gradient(#fff4b8,#f0b830 40%,#9a6208 75%,#ffe07a) border-box;
  box-shadow:0 5px 0 #4a0a04,0 8px 12px rgba(40,10,0,.35),inset 0 -4px 8px rgba(80,0,0,.5)}
.md-gp-row button svg{flex:none;width:24px;height:24px;filter:drop-shadow(0 1px 1px rgba(60,0,0,.6))}
.md-gp-row button em{display:flex;align-items:center;gap:2px;font-style:normal;padding:1px 6px 1px 2px;border-radius:10px;background:rgba(40,8,0,.45);box-shadow:inset 0 1px 2px rgba(0,0,0,.4);color:#ffe46a}
.md-gp-row button em svg{width:16px;height:16px}
.md-gp-row button:active:not(:disabled){box-shadow:0 1px 0 #4a0a04,0 0 18px 4px rgba(255,110,60,.85),inset 0 -2px 4px rgba(80,0,0,.5)}
.md-gp-x{height:48px;font-size:15px}
/* 結果の札：段の色が光る縁 */
.md-gp-got{position:relative;border:4px solid #b8b8b8;border-radius:18px;background:radial-gradient(circle at 50% 40%,#ffffff,#fff6e6 70%);overflow:hidden;box-shadow:0 0 12px rgba(160,160,160,.6)}
.md-gp-got>*{position:relative}
.md-gp-got img{width:100px;height:100px;filter:drop-shadow(0 4px 4px rgba(0,0,0,.25))}
.md-gp-got .rk{box-shadow:0 2px 0 rgba(0,0,0,.25)}
.md-gp-got.r-R{border-color:#3a8ae8;box-shadow:0 0 16px 2px rgba(58,138,232,.7);animation:mdpulse 1.4s ease-in-out infinite alternate;--gl:rgba(58,138,232,.8)}
.md-gp-got.r-SR{border-color:#b050f0;box-shadow:0 0 22px 4px rgba(176,80,240,.8);animation:mdpulse 1.1s ease-in-out infinite alternate;--gl:rgba(176,80,240,.95)}
.md-gp-got.r-SSR{border-color:#ffc820;box-shadow:0 0 30px 8px rgba(255,200,40,.95);animation:mdpulse .9s ease-in-out infinite alternate;--gl:rgba(255,210,60,1)}
.md-gp-got.r-SSR .rk{background:linear-gradient(#ffe070,#e89a10);color:#5a2a00}
@keyframes mdpulse{0%{box-shadow:0 0 10px 1px var(--gl,#aaa)}100%{box-shadow:0 0 30px 8px var(--gl,#aaa)}}
.md-gp-got.on.r-SR::before,.md-gp-got.on.r-SSR::before{content:"";position:absolute;left:50%;top:44%;width:340px;height:340px;margin:-170px 0 0 -170px;background:repeating-conic-gradient(from 0deg,var(--gl) 0 7deg,transparent 7deg 22deg);opacity:.32;border-radius:50%;animation:mdspin 6s linear infinite;pointer-events:none}
@keyframes mdspin{to{transform:rotate(360deg)}}
/* カプセルが揺れて開く（1〜2 秒。押すと飛ばせる） */
.md-gp-cap{display:none;position:relative;height:170px;align-items:center;justify-content:center;cursor:pointer}
.md-gp-cap.on{display:flex}
.md-gp-cap .ray{position:absolute;left:50%;top:50%;width:300px;height:300px;margin:-150px 0 0 -150px;border-radius:50%;opacity:0;background:radial-gradient(circle,rgba(255,250,210,1) 0,rgba(255,230,120,.85) 18%,rgba(255,200,60,0) 60%),repeating-conic-gradient(from 0deg,rgba(255,230,140,.9) 0 6deg,transparent 6deg 20deg);transform:scale(.3)}
.md-gp-cap.open .ray{animation:mdburst .55s ease-out forwards}
.md-gp-cap.open.hi .ray{animation:mdburst .7s ease-out forwards,mdspin 3s linear infinite;filter:brightness(1.25) saturate(1.3)}
@keyframes mdburst{0%{opacity:0;transform:scale(.3)}40%{opacity:1}100%{opacity:.85;transform:scale(1.15)}}
.md-gp-cap .cap{position:relative;width:96px;height:132px}
.md-gp-cap.shake .cap{animation:mdshake .18s ease-in-out infinite alternate}
@keyframes mdshake{0%{transform:rotate(-12deg) translateY(0)}100%{transform:rotate(12deg) translateY(-3px)}}
.md-gp-cap .cap i{position:absolute;left:0;width:96px;height:66px;transition:transform .45s cubic-bezier(.3,1.4,.5,1),opacity .45s}
.md-gp-cap .cap .t{top:0;border-radius:48px 48px 6px 6px;background:radial-gradient(60% 70% at 35% 30%,rgba(255,240,250,.95),rgba(255,140,200,.88) 45%,rgba(200,40,130,.92));box-shadow:inset 0 -2px 0 rgba(90,10,60,.55),0 0 0 2px #7a1450}
.md-gp-cap .cap .t::before{content:"★";position:absolute;left:0;right:0;top:16px;text-align:center;font:900 28px/1 system-ui,sans-serif;color:#fff6c0;text-shadow:0 0 8px rgba(255,240,160,.95)}
.md-gp-cap .cap .t::after{content:"";position:absolute;left:16px;top:12px;width:12px;height:34px;border-radius:50%;background:rgba(255,255,255,.7);transform:rotate(18deg)}
.md-gp-cap .cap .b{bottom:0;border-radius:6px 6px 48px 48px;background:radial-gradient(70% 80% at 40% 20%,#fff6c0,#ffd23a 40%,#d08a10 80%,#8a5206);box-shadow:inset 0 2px 0 rgba(255,255,255,.6),0 0 0 2px #6a3a02}
.md-gp-cap.open .cap .t{transform:translate(-22px,-52px) rotate(-34deg);opacity:0}
.md-gp-cap.open .cap .b{transform:translate(20px,40px) rotate(24deg);opacity:0}
`;
const IC_CAP = '<svg viewBox="0 0 36 36" aria-hidden="true"><g transform="rotate(-20 18 18)"><path d="M9 18v-6a9 9 0 0 1 18 0v6z" fill="#ff8ac8" stroke="#5a1004" stroke-width="2"/><path d="M9 18v6a9 9 0 0 0 18 0v-6z" fill="#ffd23a" stroke="#5a1004" stroke-width="2"/><path d="M18 7.5l1.3 2.7 3 .4-2.2 2 .6 3-2.7-1.5-2.7 1.5.6-3-2.2-2 3-.4z" fill="#fff6c0"/><ellipse cx="12.6" cy="11" rx="1.6" ry="3" fill="#fff" opacity=".8"/><path d="M11.5 22.5a7 7 0 0 0 4 4" stroke="#fff6c0" stroke-width="1.6" fill="none" stroke-linecap="round"/></g><path d="M31 5l.8 1.8 1.8.8-1.8.8-.8 1.8-.8-1.8-1.8-.8 1.8-.8z" fill="#fff3a0"/></svg>';
const IC_SHIRT = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 3 3 6l2 5 2-1v11h10V10l2 1 2-5-5-3c-.6 1.6-2 2.6-4 2.6S8.6 4.6 8 3z" fill="#fff6e0" stroke="#5a1004" stroke-width="1.6" stroke-linejoin="round"/><path d="M9.2 13h5.6" stroke="#ffb02a" stroke-width="2" stroke-linecap="round"/></svg>';
const IC_SOFA = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 11V8a3 3 0 0 1 3-3h8a3 3 0 0 1 3 3v3" fill="#ffd0a0" stroke="#5a1004" stroke-width="1.6"/><path d="M3 11a2 2 0 0 1 4 0v2h10v-2a2 2 0 0 1 4 0v6H3z" fill="#fff6e0" stroke="#5a1004" stroke-width="1.6" stroke-linejoin="round"/><path d="M5 17v2M19 17v2" stroke="#5a1004" stroke-width="1.8" stroke-linecap="round"/></svg>';
const IC_MEDAL = '<svg viewBox="0 0 20 20" aria-hidden="true"><circle cx="10" cy="10" r="8.6" fill="#c8d0da" stroke="#5a6470" stroke-width="1.4"/><circle cx="10" cy="10" r="5.6" fill="#eef2f6" stroke="#8a94a0" stroke-width="1.2"/><ellipse cx="7.6" cy="6.6" rx="2.4" ry="1.3" fill="#fff" opacity=".85"/></svg>';
const COIN_URI = "data:image/svg+xml,%3Csvg%20xmlns%3D'http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg'%20viewBox%3D'0%200%2016%2016'%20shape-rendering%3D'crispEdges'%3E%3Crect%20x%3D'5'%20y%3D'0'%20width%3D'6'%20height%3D'16'%20fill%3D'%23a86a10'%2F%3E%3Crect%20x%3D'0'%20y%3D'5'%20width%3D'16'%20height%3D'6'%20fill%3D'%23a86a10'%2F%3E%3Crect%20x%3D'2'%20y%3D'2'%20width%3D'12'%20height%3D'12'%20fill%3D'%23a86a10'%2F%3E%3Crect%20x%3D'1'%20y%3D'3'%20width%3D'14'%20height%3D'10'%20fill%3D'%23a86a10'%2F%3E%3Crect%20x%3D'3'%20y%3D'1'%20width%3D'10'%20height%3D'14'%20fill%3D'%23a86a10'%2F%3E%3Crect%20x%3D'5'%20y%3D'1'%20width%3D'6'%20height%3D'14'%20fill%3D'%23f0b830'%2F%3E%3Crect%20x%3D'1'%20y%3D'5'%20width%3D'14'%20height%3D'6'%20fill%3D'%23f0b830'%2F%3E%3Crect%20x%3D'3'%20y%3D'2'%20width%3D'10'%20height%3D'12'%20fill%3D'%23f0b830'%2F%3E%3Crect%20x%3D'2'%20y%3D'3'%20width%3D'12'%20height%3D'10'%20fill%3D'%23f0b830'%2F%3E%3Crect%20x%3D'4'%20y%3D'3'%20width%3D'8'%20height%3D'10'%20fill%3D'%23ffd860'%2F%3E%3Crect%20x%3D'3'%20y%3D'4'%20width%3D'10'%20height%3D'8'%20fill%3D'%23ffd860'%2F%3E%3Crect%20x%3D'4'%20y%3D'2'%20width%3D'3'%20height%3D'1'%20fill%3D'%23fff2b8'%2F%3E%3Crect%20x%3D'2'%20y%3D'4'%20width%3D'1'%20height%3D'3'%20fill%3D'%23fff2b8'%2F%3E%3Crect%20x%3D'8'%20y%3D'7'%20width%3D'1'%20height%3D'4'%20fill%3D'%23b07818'%2F%3E%3Crect%20x%3D'5'%20y%3D'11'%20width%3D'6'%20height%3D'1'%20fill%3D'%23b07818'%2F%3E%3Crect%20x%3D'6'%20y%3D'5'%20width%3D'2'%20height%3D'1'%20fill%3D'%23b07818'%2F%3E%3Crect%20x%3D'5'%20y%3D'6'%20width%3D'2'%20height%3D'1'%20fill%3D'%23b07818'%2F%3E%3Crect%20x%3D'9'%20y%3D'5'%20width%3D'2'%20height%3D'1'%20fill%3D'%23b07818'%2F%3E%3Crect%20x%3D'10'%20y%3D'6'%20width%3D'1'%20height%3D'1'%20fill%3D'%23b07818'%2F%3E%3Crect%20x%3D'8'%20y%3D'6'%20width%3D'1'%20height%3D'1'%20fill%3D'%23b07818'%2F%3E%3C%2Fsvg%3E"; // 島コインの絵はガチャのドット絵（js/play/coinpanel.js の MS_COIN_SVG と同じ。12/19 本人「統一して」）
const IC_COIN = `<img class="dc" src="${COIN_URI}" alt="">`;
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
  <div class="md-top"><a class="md-back" href="play.html">${BACK}<span>もどる</span></a><b class="md-title">メダルの塔</b><button type="button" class="md-snd" aria-label="音"></button><div class="md-wal"><span class="md-cnt" aria-label="持っているメダル"><i class="md"></i><span>0</span></span><span class="md-ic" aria-label="持っている島コイン">${IC_COIN}島コイン <span>0</span></span></div></div>
  <div class="md-stage"><div class="md-say" role="status" aria-live="polite"></div><div class="md-slot" aria-hidden="true"><div class="md-slot-in"><span class="md-slot-t">×? 抽選</span><div class="md-reel"><b></b><b class="c"></b><b></b></div></div></div><div class="md-gw"><span>獲得</span><span class="md-get">0 枚</span></div><button type="button" class="md-gbtn">${IC_CAP}<span>メダルでガチャ</span></button><div class="md-gp"><div class="md-gp-in"><b class="md-gp-t">メダルでガチャ</b><div class="md-gp-cap" aria-hidden="true"><div class="ray"></div><div class="cap"><i class="t"></i><i class="b"></i></div></div><div class="md-gp-got"></div><div class="md-gp-m"></div><div class="md-gp-row"><button type="button" data-k="look"></button><button type="button" data-k="room"></button></div><button type="button" class="md-gp-x">とじる</button></div></div></div>
  <div class="md-bot"><div class="md-pan">
    <div class="md-row"><span class="md-lab">BET</span><button type="button" class="md-arw" data-d="-1" aria-label="BET を下げる">▼</button><span class="md-bet">1</span><button type="button" class="md-arw" data-d="1" aria-label="BET を上げる">▲</button><span class="md-unit">枚</span></div>
    <div class="md-row"><button type="button" class="md-buy">${IC_COIN}<span class="s">島コイン100でメダル10</span><span class="l">メダルを買う（島コイン 100 でメダル 10 枚）</span></button></div>
  </div><button type="button" class="md-fire">ボール発射</button></div></div>`;
  const $ = (s) => root.querySelector(s);
  const stageEl = $('.md-stage'), cntEl = $('.md-cnt'), cntN = $('.md-cnt span'), sayEl = $('.md-say'), sndBtn = $('.md-snd'), fireBtn = $('.md-fire'), betEl = $('.md-bet'), getEl = $('.md-get'), buyBtn = $('.md-buy'), icN = $('.md-ic span');
  const arws = [...root.querySelectorAll('.md-arw')];
  const drawSnd = () => { const on = soundOn(); sndBtn.innerHTML = SPK(on); sndBtn.classList.toggle('off', !on); sndBtn.setAttribute('aria-label', on ? '音を消す' : '音を出す'); };
  sndBtn.onclick = () => { setSound(!soundOn()); drawSnd(); }; drawSnd();

  // ---------- メダル（12/19 本人「島コイン100でメダル10」） ----------
  //   島コイン 100 枚でメダル 10 枚を買い（{ act: 'buy' }）、メダルで遊ぶ。W.n はメダル、W.c は島コイン。メダルを島コインには戻さない
  //   賭けるのも、もらうのも島コイン。数えるのも 1 球の結果を決めるのも受け口（opts.backend ＝ /play/coin { t: 'mtower', bet }）。
  //   画面は返ってきた結果（path・q・win）どおりにボールを導いて見せるだけ。opts.backend がない時（手元の確かめ）は見本：島コイン 10000 枚・結果は rules で引く
  const live = typeof opts.backend === 'function';
  const betMax = Math.min(R.BET_MAX, (opts.info && opts.info.betMax) || R.BET_MAX);
  const BUY = { coin: 100, medal: 10, ...((opts.info && opts.info.buy) || {}) };
  let W = { n: live ? Math.max(0, Math.floor(Number(opts.info && opts.info.medals) || 0)) : 100, c: live ? Math.max(0, Math.floor(Number(opts.coin) || 0)) : 10000, bet: Math.min(betMax, Math.max(R.BET_MIN, Math.floor(Number(lsGet(BET_KEY)) || 1))) };
  let pending = false, coinAfter = null;
  const saveW = () => lsSet(BET_KEY, W.bet);
  let shownN = -1;
  const drawCnt = () => { icN.textContent = String(W.c); if (shownN === W.n) return; const up = W.n > shownN && shownN >= 0; shownN = W.n; cntN.textContent = String(W.n); if (up) { cntEl.classList.remove('pop'); void cntEl.offsetWidth; cntEl.classList.add('pop'); } };
  let sayT = 0, lastDef = '';
  const DEF = () => (W.n < W.bet ? (W.c >= BUY.coin ? 'メダルが<b>足りません</b>（下で買えます）' : 'メダルも島コインも<b>足りません</b>') : 'BET を決めて<b>ボール発射</b>');
  const say = (html, sec = 2.4, big = false) => { sayEl.innerHTML = html; sayEl.classList.toggle('big', big); sayT = sec; };
  say(live ? '<b>メダル</b>で遊ぶよ' : '見本（手元だけ）', 3);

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
  // 凹凸の絵（バンプ）：縦のみぞ・木目
  const grooveTex = canvasTex(256, 64, (g, w, h) => { g.fillStyle = '#808080'; g.fillRect(0, 0, w, h); for (let i = 0; i < 16; i++) { const x = (i + 0.5) * (w / 16); const gr = g.createLinearGradient(x - 6, 0, x + 6, 0); gr.addColorStop(0, '#808080'); gr.addColorStop(0.5, '#202020'); gr.addColorStop(1, '#808080'); g.fillStyle = gr; g.fillRect(x - 6, 0, 12, h); } });
  grooveTex.wrapS = grooveTex.wrapT = THREE.RepeatWrapping; grooveTex.colorSpace = THREE.NoColorSpace;
  const grainTex = woodTex('#9a9a9a', '#303030', 256, 256, 5); grainTex.wrapS = grainTex.wrapT = THREE.RepeatWrapping; grainTex.colorSpace = THREE.NoColorSpace;
  const ORANGE_R = std(0xf08a24, { r: 0.5 }); ORANGE_R.bumpMap = grooveTex; ORANGE_R.bumpScale = 2.2; grooveTex.repeat.set(4, 1);
  const WOOD = std(0xb07a46, { r: 0.75 }); WOOD.bumpMap = grainTex; WOOD.bumpScale = 1.6; WOOD.map = woodTex('#b07a46', '#5a3a1a', 256, 256, 5); WOOD.color.set(0xffffff);
  const DARK = new THREE.MeshBasicMaterial({ color: 0x2a160a });
  const bolt = (x, y, z, parent, s = 0.006) => { const b = new THREE.Mesh(BOLT_G, GOLD); b.scale.setScalar(s / 0.006); b.position.set(x, y, z); parent.add(b); return b; };
  const BOLT_G = new THREE.SphereGeometry(0.006, 8, 6, 0, Math.PI * 2, 0, Math.PI / 2);
  // 角度にそって形（断面）を回した帯。断面の点 [r, 上下, 高さの基準の半径]。高さは yf(基準の半径, 角度)＋上下
  const bandGeo = (pts, th0, th1, n, yf, loop = false) => {
    const m = pts.length, pos = [], uv = [], idx = [];
    for (let i = 0; i <= n; i++) { const th = th0 + ((th1 - th0) * i) / n, c = Math.cos(th), s = Math.sin(th);
      for (let j = 0; j < m; j++) { const [r, dy, r0] = pts[j]; pos.push(r * c, yf(r0 ?? r, th) + dy, r * s); uv.push(i / n, j / Math.max(1, m - 1)); } }
    const M = loop ? m : m - 1;
    for (let i = 0; i < n; i++) for (let j = 0; j < M; j++) { const j2 = (j + 1) % m, a = i * m + j, b = (i + 1) * m + j, c2 = (i + 1) * m + j2, d = i * m + j2; idx.push(a, b, d, b, c2, d); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals(); return g;
  };
  const circ = (rc, yc, rad, r0, n = 10) => Array.from({ length: n }, (_, j) => { const a = (j / n) * Math.PI * 2; return [rc + rad * Math.cos(a), yc + rad * Math.sin(a), r0]; });
  const obbMesh = (o, mat, parent, y0 = 0, sh = true) => { const m = mesh(new THREE.BoxGeometry(2 * o.hu, 2 * o.hy, 2 * o.ht), mat, parent, sh); m.position.set(o.cx, y0 + o.cy, o.cz); m.rotation.y = -Math.atan2(o.uz, o.ux); return m; };
  const tor = (rad, tube, y, mat, parent, seg = 128) => { const t = mesh(new THREE.TorusGeometry(rad, tube, 8, seg), mat, parent); t.rotation.x = Math.PI / 2; t.position.y = y; return t; };

  // 1 段目の下の台：段のある足もと・縦のみぞの太い胴・金の帯とびょう・上のふち
  const TOPR = GLASS_R(0) + 0.03;
  { const y0 = -0.55;
    mesh(new THREE.CylinderGeometry(TOPR + 0.14, TOPR + 0.16, 0.04, 72), ORANGE_D, machine).position.y = y0 + 0.02; // 足もと（いちばん下の段）
    mesh(new THREE.CylinderGeometry(TOPR + 0.09, TOPR + 0.11, 0.035, 72), WOOD, machine).position.y = y0 + 0.04 + 0.0175; // 2 段目（木）
    mesh(new THREE.CylinderGeometry(TOPR + 0.05, TOPR + 0.07, 0.03, 72), ORANGE_D, machine).position.y = y0 + 0.075 + 0.015; // 3 段目
    const hB = -0.05 - (y0 + 0.105); const body = mesh(new THREE.CylinderGeometry(TOPR, TOPR + 0.03, hB, 72), ORANGE_R, machine); body.position.y = y0 + 0.105 + hB / 2; // 胴（縦のみぞ）
    for (let i = 0; i < 16; i++) { const a = (i / 16) * Math.PI * 2 + 0.1, rib = mesh(new THREE.BoxGeometry(0.022, hB - 0.1, 0.03), ORANGE_D, machine); rib.position.set((TOPR + 0.02) * Math.cos(a), y0 + 0.105 + hB / 2, (TOPR + 0.02) * Math.sin(a)); rib.rotation.y = -a; } // 縦の柱（出っぱり）
    for (const [y, rr2] of [[-0.1, TOPR + 0.034], [y0 + 0.15, TOPR + 0.04]]) { tor(rr2, 0.014, y, GOLD, machine, 96); for (let i = 0; i < 24; i++) { const a = (i / 24) * Math.PI * 2; const b2 = bolt((rr2 + 0.012) * Math.cos(a), y, (rr2 + 0.012) * Math.sin(a), machine); b2.rotation.z = -Math.PI / 2; b2.rotation.y = -a; } } // 金の帯とびょう
    tor(TOPR + 0.012, 0.018, -0.062, ORANGE_D, machine, 96); } // 上のふち（丸いへり）
  // 塔の中のかご：金の柱 3 本（右の打ち出しと左の出口をよける）。段ごとに金の輪（えり）
  const CAGE_Y0 = -0.06, CAGE_Y1 = ST[NS - 1].Y + 0.24, thExit = P.trough(1).thS;
  const rodA = [0, 1, 2].map((j) => thExit + Math.PI / 3 + (j * 2 * Math.PI) / 3);
  for (const a of rodA) { const c = mesh(new THREE.CylinderGeometry(ROD, ROD, CAGE_Y1 - CAGE_Y0, 8), GOLD, machine); c.position.set(CAGE * Math.cos(a), (CAGE_Y0 + CAGE_Y1) / 2, CAGE * Math.sin(a));
    for (let k = 0; k < NS; k++) { const cl = mesh(new THREE.CylinderGeometry(ROD + 0.004, ROD + 0.004, 0.02, 10), GOLD, machine); cl.position.set(CAGE * Math.cos(a), ST[k].Y - 0.06, CAGE * Math.sin(a)); } }
  // 段ごとの物
  const rings = [], gates = [], signTex = {}, signMats = [], bands = [];
  // 字のふち：字が明るい色なら濃い茶、暗い色なら白（スマホでも読めるように太い縁取り）
  const edgeOf = (fg) => { const v = parseInt(fg.slice(1), 16), l = (0.3 * (v >> 16) + 0.59 * ((v >> 8) & 255) + 0.11 * (v & 255)) / 255; return l > 0.6 ? '#5a2208' : '#ffffff'; };
  const label = (g, t, x, y, px, fg, maxW) => { // 縁取りつきの太い字（1 行。はみ出す時は字を小さく）
    g.font = `900 ${px}px system-ui, sans-serif`; const tw = g.measureText(t).width; if (maxW && tw > maxW) { px *= maxW / tw; g.font = `900 ${px}px system-ui, sans-serif`; }
    g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round'; g.lineWidth = px * 0.24; g.strokeStyle = edgeOf(fg); g.strokeText(t, x, y); g.fillStyle = fg; g.fillText(t, x, y);
  };
  const sign = (code) => signTex[code] || (signTex[code] = canvasTex(256, 128, (g, w, h) => {
    const [bg, fg] = PC[code]; g.fillStyle = bg; rr(g, 4, 4, w - 8, h - 8, 22); g.fill(); g.lineWidth = 8; g.strokeStyle = 'rgba(90,50,20,.6)'; rr(g, 4, 4, w - 8, h - 8, 22); g.stroke();
    label(g, R.LABEL[code], w / 2, h / 2 + 4, 96, fg, w - 30);
    if (code === 'out2') { g.fillStyle = 'rgba(42,106,90,.45)'; g.beginPath(); g.arc(w - 24, 24, 9, 0, 7); g.fill(); } // 2 つ目の絵柄（すみに丸）
  }));
  const STYLE = [
    { rim: 0xffc94a, floor: 1, skirt: GOLD, rail: 0xfff0a0 },
    { rim: 0xff4a4a, floor: 0.82, skirt: std(0xff3a3a, { r: 0.3, op: 0.55 }), rail: 0xff9a8a },
    { rim: 0x3a8cff, floor: 1, skirt: std(0x2a6ad0, { r: 0.4 }), rail: 0x9ad0ff },
    { rim: 0xff4a3a, floor: 1, skirt: std(0xc8281a, { r: 0.4 }), rail: 0xffe0a0 },
  ];
  const WALL = [std(0xd99a2a, { r: 0.4, m: 0.3 }), std(0xd8443a, { r: 0.4 }), std(0x3a78d0, { r: 0.4 }), std(0xd8443a, { r: 0.4 })];
  const ROOF = [0xffd25a, 0xff7a6a, 0x7ab0ff, 0xffb04a].map((c) => { const m = std(c, { r: 0.4, m: 0.2 }); m.bumpMap = grooveTex; m.bumpScale = 1.2; return m; });
  const annulus = (r0, r1, h, bev) => { const s = new THREE.Shape(); s.absarc(0, 0, r1, 0, Math.PI * 2, false); const hole = new THREE.Path(); hole.absarc(0, 0, r0, 0, Math.PI * 2, true); s.holes.push(hole); const g = new THREE.ExtrudeGeometry(s, { depth: h, bevelEnabled: !!bev, bevelThickness: bev || 0, bevelSize: bev || 0, bevelSegments: 2, curveSegments: 96 }); g.rotateX(Math.PI / 2); return g; }; // 上の面が y=0・下へ h（面取りはその外）
  const GLASS = new THREE.MeshStandardMaterial({ map: canvasTex(512, 64, (g, w, h) => { // うすい青と、映りこみの白い帯
    g.fillStyle = 'rgba(210,240,255,0.05)'; g.fillRect(0, 0, w, h); // 中が見えるように、うすく（映りこみの帯も細く・弱く）
    for (const [x, ww, a] of [[60, 18, 0.16], [96, 6, 0.12], [300, 26, 0.1], [350, 8, 0.14], [450, 12, 0.1]]) { const gr = g.createLinearGradient(x - ww, 0, x + ww, 0); gr.addColorStop(0, 'rgba(255,255,255,0)'); gr.addColorStop(0.5, `rgba(255,255,255,${a})`); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(x - ww, 0, ww * 2, h); }
    const top = g.createLinearGradient(0, 0, 0, h); top.addColorStop(0, 'rgba(255,255,255,.18)'); top.addColorStop(0.2, 'rgba(255,255,255,0)'); g.fillStyle = top; g.fillRect(0, 0, w, h); }),
    transparent: true, roughness: 0.05, metalness: 0.3, side: THREE.DoubleSide, depthWrite: false });
  for (let k = 0; k < NS; k++) {
    const { R: RR, r, Y } = ST[k], L = P.layout(k), Pk = L.P, N = L.N, S = STYLE[k], RB = P.ringBoxes(k);
    // 動かない土台（輪の下。かごの外からガラスの外まで）。面取り・外の金の輪・びょう
    const BO = k < NS - 1 ? GLASS_R(k) + 0.02 : 0.45; // 最上段はドームが乗る広さ
    { const b = mesh(annulus(CAGE + ROD + 0.012, BO - 0.006, 0.018, 0.006), std(STAGE_HEX[k], { r: 0.45 }), machine); b.position.y = Y - 0.02 - 0.006; // 土台は段ごとの色（段の境目が分かるように）
      tor(BO + 0.002, 0.009, Y - 0.038, GOLD, machine, 128);
      for (let i = 0; i < 20; i++) { const a = ((i + 0.5) / 20) * Math.PI * 2; bolt((BO - 0.008) * Math.cos(a), Y - 0.02, (BO - 0.008) * Math.sin(a), machine, 0.005); }
      { // 土台の下の帯（段の色）と、段の名前の字はなし（12/19 本人）。1 段目は下の台の胴の上の方に巻く（縦の柱の外）
        const BH = 0.05, bR = k ? BO : TOPR + 0.06, bY = k ? Y - 0.044 : -0.066, bt = canvasTex(2048, 96, (g, w, h) => { g.fillStyle = STAGE_CSS[k]; g.fillRect(0, 0, w, h); g.fillStyle = 'rgba(255,255,255,.35)'; g.fillRect(0, 0, w, 6); g.fillStyle = 'rgba(0,0,0,.25)'; g.fillRect(0, h - 6, w, 6); });
        const band = mesh(new THREE.CylinderGeometry(bR, bR, BH, 128, 1, true), new THREE.MeshStandardMaterial({ map: bt, roughness: 0.5, emissive: 0xffffff, emissiveMap: bt, emissiveIntensity: 0.25 }), machine, false);
        bands[k] = band; band.material.transparent = true;
        band.position.y = bY - BH / 2; band.rotation.y = -Math.PI / 6; // 6 つのうち 1 つを正面（+z）に。帯の u=0 は +z、字のまん中は u=1/12
        tor(bR + 0.002, 0.006, bY - BH, GOLD, machine, 128); if (!k) tor(bR + 0.002, 0.006, bY, GOLD, machine, 128); } }
    // 外のガラス（前は低く、うしろは高い）と、金のわく
    if (k < NS - 1) {
      const G = GLASS_R(k), y0 = Y - 0.02, top = (rr0, th) => Y + P.glassTop(th);
      const pos = [], uv = [], idx = [], n = 160;
      for (let i = 0; i <= n; i++) { const th = (i / n) * Math.PI * 2, c = Math.cos(th), s2 = Math.sin(th); pos.push(G * c, y0, G * s2, G * c, top(0, th), G * s2); uv.push(i / n * 3, 0, i / n * 3, 1); }
      for (let i = 0; i < n; i++) { const a = i * 2; idx.push(a, a + 2, a + 1, a + 2, a + 3, a + 1); }
      const gg = new THREE.BufferGeometry(); gg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); gg.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); gg.setIndex(idx); gg.computeVertexNormals();
      GLASS.map.wrapS = THREE.RepeatWrapping; const glass = new THREE.Mesh(gg, GLASS); glass.renderOrder = 2; glass.userData.glass = true; machine.add(glass);
      mesh(bandGeo(circ(G, 0.004, 0.006, G, 8), 0, Math.PI * 2, 160, top, true), GOLD, machine, false).userData.frame = true; // 上のわく
      tor(G + 0.004, 0.009, y0 + 0.008, GOLD, machine, 160); // 下のわく
      for (const d of [-0.9, -0.3, 0.3, 0.9]) { const th = FRONT + Math.PI + d, hh = top(0, th) - y0, m = mesh(new THREE.CylinderGeometry(0.006, 0.006, hh, 8), GOLD, machine); posAt(G + 0.007, th, y0 + hh / 2, m.position); } // うしろの金の柱
    }
    // 回る輪
    const ring = new THREE.Group(); ring.position.y = Y; machine.add(ring); rings.push(ring);
    const tex = canvasTex(1024, 1024, (g, w) => {
      const c = w / 2;
      for (let i = 0; i < N; i++) { g.fillStyle = PC[Pk[i]][0]; g.beginPath(); g.moveTo(c, c); g.arc(c, c, c, L.b[i], L.b[i + 1]); g.closePath(); g.fill(); g.strokeStyle = 'rgba(90,50,20,.35)'; g.lineWidth = 6; g.stroke(); }
      g.globalAlpha = 0.18; g.strokeStyle = '#5a3a1a'; g.lineWidth = 3; for (const f of [0.62, 0.8, 0.94]) { g.beginPath(); g.arc(c, c, c * f, 0, 7); g.stroke(); } g.globalAlpha = 1; // 床のみぞ
      // 床に大きな字（屋根の前から外のふちまでの、ボールが止まる所。前に来た時に正面から読める向き）
      const px1 = c / RR, r0 = r + P.HD(k), rl = (r0 + RR - 0.02) / 2, depth = RR - 0.02 - r0;
      for (let i = 0; i < N; i++) { const th = L.c[i], arc = (L.b[i + 1] - L.b[i]) * rl;
        g.save(); g.translate(c + rl * px1 * Math.cos(th), c + rl * px1 * Math.sin(th)); g.rotate(th - Math.PI / 2);
        label(g, R.LABEL[Pk[i]], 0, 0, Math.min(depth * 0.62, 0.16) * px1, PC[Pk[i]][1], arc * 0.82 * px1); g.restore(); }
    });
    { const fm = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.5, transparent: S.floor < 1, opacity: S.floor, side: THREE.DoubleSide, bumpMap: grainTex, bumpScale: 0.6 });
      const f = mesh(new THREE.RingGeometry(r, RR, 192, 1), fm, ring, false); f.rotation.x = -Math.PI / 2; f.receiveShadow = true;
      const sk = mesh(new THREE.CylinderGeometry(RR, RR, 0.02, 192, 1, true), S.skirt, ring); sk.position.y = -0.01; // 輪の厚み
      tor(RR - 0.002, 0.005, -0.02, std(S.rim, { r: 0.3, m: 0.5 }), ring, 192); // 下のへり（玉ぶち）
      // 外のふち（金の管）。1 段目は門の所が切れている
      const LIPM = std(S.rim, { r: 0.3, m: 0.5 }), gs = RB.gate.map((g) => [g.c - g.gh, g.c + g.gh]).sort((a, b) => a[0] - b[0]);
      const arcs = gs.length ? gs.map((g, i) => [g[1], (gs[(i + 1) % gs.length][0] + (i + 1 === gs.length ? Math.PI * 2 : 0))]) : [[0, Math.PI * 2]];
      for (const [a0, a1] of arcs) { const t = mesh(new THREE.TorusGeometry(RR - 0.004, LIP_R, 10, Math.ceil(((a1 - a0) / (Math.PI * 2)) * 240), a1 - a0), LIPM, ring); t.rotation.set(Math.PI / 2, 0, a0); t.position.y = LIP_H - LIP_R; }
      const iw = mesh(new THREE.CylinderGeometry(r, r, INNER_H, 96, 1, true), S.skirt, ring); iw.position.y = INNER_H / 2; // 内のかべ（箱の奥）
      tor(r - 0.002, 0.006, INNER_H, std(S.rim, { r: 0.3, m: 0.5 }), ring, 96); } // 内のかべの上のへり
    for (let i = 0; i < N; i++) {
      obbMesh(RB.div[i], WALL[k], ring); // 箱の横のかべ（輪のふちの内側まで）
      { const e = RB.divTop[i], cy = mesh(new THREE.CylinderGeometry(e.rad, e.rad, e.r1 - e.r0, 10), WALL[k], ring); cy.rotation.set(0, -Math.atan2(e.uz, e.ux), Math.PI / 2); cy.position.set(e.ux * (e.r0 + e.r1) / 2, e.y, e.uz * (e.r0 + e.r1) / 2); } // かべの上のはし（丸い棒。当たりの形と同じ）
      obbMesh(RB.hood[i], [WALL[k], WALL[k], ROOF[k], WALL[k], WALL[k], WALL[k]], ring); // 箱の奥の屋根
      const so = RB.sign[i], sm = new THREE.MeshStandardMaterial({ map: sign(Pk[i]), roughness: 0.5, emissive: 0xffffff, emissiveMap: sign(Pk[i]), emissiveIntensity: 0.15 });
      (signMats[k] || (signMats[k] = []))[i] = sm;
      obbMesh(so, [sm, ORANGE_D, ORANGE_D, ORANGE_D, ORANGE_D, ORANGE_D], ring); // 屋根の上に立つ札（外向き）
      // 札の金のわく（札の箱からはみ出さない）
      const a = Math.atan2(so.uz, so.ux), fr = new THREE.Group(); fr.position.set(so.cx, so.cy, so.cz); fr.rotation.y = -a; ring.add(fr);
      for (const [hh, ww, y2, z2] of [[0.007, 2 * so.ht, so.hy - 0.0035, 0], [0.007, 2 * so.ht, -so.hy + 0.0035, 0], [2 * so.hy, 0.007, 0, so.ht - 0.0035], [2 * so.hy, 0.007, 0, -so.ht + 0.0035]]) { const b2 = mesh(new THREE.BoxGeometry(2 * so.hu + 0.0004, hh, ww), GOLD, fr, false); b2.position.set(0, y2, z2); } // わくは札の箱の中（当たりの形と同じ）
    }
    for (const g of RB.gate) { // UP の門：外のふちの切れ目から上がったり下がったりする板（短い箱をならべる）
      const gt = new THREE.Group(); ring.add(gt);
      const pm = new THREE.MeshStandardMaterial({ color: 0xffd23a, roughness: 0.35, metalness: 0.4, emissive: 0xffa020, emissiveIntensity: 0.3 });
      for (const o of P.gateBoxes(g, 0)) obbMesh(o, pm, gt);
      gates.push({ gt, pm, base: P.gateTop(0) });
    }
    // とい（回らない）：弓形の谷の床（物理と同じ式の曲面）・外の光るレール・内のふち・打ち出し／出口の箱・せき
    const tr = P.trough(k), Rt = tr.Rt, rin = Rt - TW, rout = Rt + TW, hf = (rr0, th) => tr.h(rr0, th), n = 120;
    { const FL = std(0xfff3dc, { r: 0.5, side: THREE.DoubleSide }); FL.bumpMap = grainTex; FL.bumpScale = 0.8;
      mesh(bandGeo([[rin, 0], [rout, 0]], tr.th0, tr.th1, n, hf), FL, machine); // 床の上の面
      const SKM = std(S.rim, { r: 0.4, side: THREE.DoubleSide });
      mesh(bandGeo([[rout, 0, rout], [rout, -0.024, rout]], tr.th0, tr.th1, n, hf), SKM, machine); // 外のへり
      mesh(bandGeo([[rin, 0, rin], [rin, -0.024, rin]], tr.th0, tr.th1, n, hf), SKM, machine); // 内のへり
      mesh(bandGeo([[rin, -0.024, rin], [rin + 0.012, -0.034, rin], [rout - 0.012, -0.034, rout], [rout, -0.024, rout]], tr.th0, tr.th1, n, hf), ORANGE_D, machine); // 下（面取り）
      mesh(bandGeo(circ(Rt + RAIL_OFF, RAIL_UP, RAIL_R, rout, 12), tr.th0, tr.th1, n, hf, true), std(S.rail, { e: 0.9, r: 0.3 }), machine, false); // 外の光るレール
      const IL = std(S.rim, { r: 0.3, m: 0.5 });
      for (const [a0, a1] of [[tr.th0, FRONT - tr.win], [FRONT + tr.win, tr.th1]]) mesh(bandGeo(circ(rin + 0.004, ILIP_UP, ILIP_R, rin, 10), a0, a1, 40, hf, true), IL, machine); // 内のふち（前の窓の外）
      for (const a of [FRONT - tr.win, FRONT + tr.win]) { const e = mesh(new THREE.SphereGeometry(ILIP_R, 10, 8), IL, machine); posAt(rin + 0.004, a, hf(rin, a) + ILIP_UP, e.position); } // 内のふちのはし
      for (let i = 0; i < 11; i++) { const a = FRONT - P.A + (2 * P.A * i) / 10; lamp(posAt(rout + 0.009, a, hf(rout, a) - 0.012, new THREE.Vector3()), i % 2 ? 0x7ae8ff : 0xfff0a0, machine); }
      for (const a of [tr.th0 + 0.1, FRONT - P.A / 2, FRONT, FRONT + P.A / 2, tr.th1 - 0.1]) { const y1 = hf(Rt, a) - 0.034, y0 = Y - 0.02, p = mesh(new THREE.CylinderGeometry(0.013, 0.017, y1 - y0, 10), GOLD, machine); posAt(Rt, a, (y0 + y1) / 2, p.position); } // といの支え（土台の上に立つ短い柱）
      const [bx, cp] = P.troughBoxes(k);
      const bm = obbMesh(bx, [ORANGE, ORANGE, GOLD, ORANGE, ORANGE, ORANGE], machine, Y); // 打ち出し（1 段目）・出口（2 段目より上）の箱
      const lid = obbMesh({ ...bx, cy: bx.cy + bx.hy + 0.006, hy: 0.006, hu: bx.hu + 0.008, ht: bx.ht + 0.008 }, GOLD, machine, Y); void lid; void bm;
      const ba = Math.atan2(bx.uz, bx.ux), hy0 = hf(Rt, tr.thS) + BR - Y - bx.cy, side = tr.dir; // 穴：ボールの出る側の面
      const hg = new THREE.Group(); hg.position.set(bx.cx, Y + bx.cy, bx.cz); hg.rotation.y = -ba; machine.add(hg);
      const hole = new THREE.Mesh(new THREE.CircleGeometry(BR + 0.006, 24), DARK); hole.position.set(0, hy0, side * (bx.ht + 0.0002)); if (side < 0) hole.rotation.y = Math.PI; hg.add(hole);
      const hr = mesh(new THREE.RingGeometry(BR + 0.006, BR + 0.014, 32), GOLD, hg, false); hr.position.set(0, hy0, side * (bx.ht + 0.0003)); if (side < 0) hr.rotation.y = Math.PI; // 穴の金のふち（箱の面にはりつく）
      obbMesh(cp, [GOLD, GOLD, ORANGE_D, GOLD, GOLD, GOLD], machine, Y); // はしのせき
    }
  }
  // 最上段：透明なドームと、てっぺんの JP の札
  const Y3 = ST[NS - 1].Y;
  { const d = new THREE.Mesh(new THREE.SphereGeometry(P.DOME_R, 64, 24, 0, Math.PI * 2, 0, Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0xd8f6ff, transparent: true, opacity: 0.1, roughness: 0.05, metalness: 0.2, side: THREE.DoubleSide, depthWrite: false })); d.position.y = Y3 + P.DOME_Y; d.userData.glass = true; machine.add(d);
    tor(0.43, 0.012, Y3 - 0.03, GOLD, machine, 96);
    for (let i = 0; i < 4; i++) { const a = (i / 4) * Math.PI * 2 + Math.PI / 4, arc = mesh(new THREE.TorusGeometry(0.43, 0.004, 6, 48, Math.PI / 2), GOLD, machine, false); arc.position.y = Y3 - 0.03; arc.rotation.set(0, -a, 0); } // ドームの金の骨
    const fin = mesh(new THREE.CylinderGeometry(0.012, 0.018, 0.06, 10), GOLD, machine); fin.position.y = Y3 - 0.03 + 0.43 + 0.02; }
  // JP ルーレット（12/19 本人：いちばん上の段の、その上の空いた所に。「6 面の暗いのが回る。正面からじゃなくて」）。
  //   暗い色の 6 面の筒（六角の柱）が、たての軸で横に回る。面ごとに JP の倍率（R.JPR）。前の金の矢印 2 つ（上と下）の間に来た面が当たり。
  //   最上段に上がった時に回り、だんだん遅くなって、受け口が決めた目（jr）の面が前に来て止まる。止まった目がその回の JP の倍率
  const RD = 0.2, HD = 0.15, NJ = R.JPR.length, SEG = (Math.PI * 2) / NJ, AP = RD * Math.cos(Math.PI / NJ); // 角までの半径・高さ・面の数・面のまん中までの距離
  const FIN_TOP = Y3 - 0.03 + 0.43 + 0.05; // ドームの上の金具の上のはし
  const DY = FIN_TOP + 0.06 + HD / 2;       // 筒のまん中の高さ
  const RW = RD + 0.02;                     // 横の広さ（カメラに入れる）
  const RTOP = DY + HD / 2 + 0.1;        // 上の矢印の上のはし（カメラに入れる）
  const wheel = new THREE.Group(); wheel.position.set(0, DY, 0); machine.add(wheel); // 回る筒（rotation.y）
  const DRUM = std(0x161a2a, { r: 0.25, m: 0.4 });
  { const body = mesh(new THREE.CylinderGeometry(RD, RD, HD, NJ, 1), DRUM, wheel); body.rotation.y = Math.PI / NJ; // 面のまん中が角度 i×SEG に来る向き
    for (const sy of [-1, 1]) { const cap = mesh(new THREE.CylinderGeometry(RD + 0.004, RD + 0.004, 0.012, NJ, 1), GOLD, wheel); cap.rotation.y = Math.PI / NJ; cap.position.y = sy * (HD / 2 + 0.006); } // 上下の金のふち
    const fin = mesh(new THREE.ConeGeometry(0.03, 0.05, NJ), GOLD, wheel); fin.position.y = HD / 2 + 0.012 + 0.025; } // てっぺんの金のかざり
  const panelMats = R.JPR.map((v, i) => {
    const [bg, fg] = JPR_COL[v] || ['#ffffff', '#7a4a1e'];
    const t = canvasTex(512, 384, (g, w, h) => {
      const gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, '#2a3048'); gr.addColorStop(0.5, '#12152a'); gr.addColorStop(1, '#2a3048'); g.fillStyle = gr; g.fillRect(0, 0, w, h); // 暗い面
      g.lineWidth = 14; g.strokeStyle = bg; rr(g, 16, 16, w - 32, h - 32, 26); g.stroke(); // 目の色のふち
      label(g, `×${v}`, w / 2, h / 2 + 8, 190, v >= 100 ? '#ffe060' : '#ffffff', w - 70);
    });
    const m = new THREE.MeshStandardMaterial({ map: t, roughness: 0.4, emissive: 0xffffff, emissiveMap: t, emissiveIntensity: 0.35 });
    const p = mesh(new THREE.PlaneGeometry(RD * 0.9, HD * 0.86), m, wheel, false), a = i * SEG; // 面 i：角度 a（x＝sin・z＝cos）。rotation.y＝−i×SEG で前（+z）に来る
    p.position.set((AP + 0.0015) * Math.sin(a), 0, (AP + 0.0015) * Math.cos(a)); p.rotation.y = a;
    return m;
  });
  { const base = mesh(new THREE.CylinderGeometry(RD + 0.02, RD + 0.03, 0.02, 48), GOLD, machine); base.position.y = DY - HD / 2 - 0.012 - 0.008 - 0.01; // 回らない台（筒との間は 1cm あける）
    const post = mesh(new THREE.CylinderGeometry(0.02, 0.024, base.position.y - 0.01 - FIN_TOP, 12), GOLD, machine); post.position.y = (base.position.y - 0.01 + FIN_TOP) / 2; } // 台をささえる柱
  for (let i = 0; i < 16; i++) { const a = (i / 16) * Math.PI * 2; lamp(new THREE.Vector3((RD + 0.024) * Math.sin(a), DY - HD / 2 - 0.022, (RD + 0.024) * Math.cos(a)), i % 2 ? 0xff7a3a : 0xfff0a0, machine); } // 台のまわりの電球
  { const tri = (dn) => { const s = new THREE.Shape(); s.moveTo(0, 0); s.lineTo(-0.03, dn * 0.05); s.lineTo(0.03, dn * 0.05); s.closePath(); return new THREE.ExtrudeGeometry(s, { depth: 0.01, bevelEnabled: true, bevelThickness: 0.002, bevelSize: 0.002, bevelSegments: 1 }); };
    const RED = std(0xe8302a, { r: 0.35, e: 0.3 });
    const AY = DY + HD / 2 + 0.078; // 上の金の腕の高さ（てっぺんのかざりより上）
    const up = mesh(tri(1), RED, machine); up.position.set(0, AY - 0.008 - 0.052, RD + 0.025); // 前の矢印（下向き。腕からつり下げる。回らない。筒の角より前）
    const arm = mesh(new THREE.CylinderGeometry(0.008, 0.008, 2 * RD + 0.07, 10), GOLD, machine); arm.rotation.x = Math.PI / 2; arm.position.set(0, AY, 0.005); // 上の腕（前からうしろへ）
    const bpY = DY - HD / 2 - 0.02, pole = mesh(new THREE.CylinderGeometry(0.01, 0.01, AY - bpY, 10), GOLD, machine); pole.position.set(0, (AY + bpY) / 2, -RD - 0.03); } // うしろの柱（台から腕まで）
  for (const sd of [-1, 1]) for (let i = 0; i < 4; i++) { const l = mesh(leafG, i % 2 ? LEAF : LEAF2, machine); l.position.set(sd * (RD + 0.04), DY - HD / 2 - 0.03, -0.06 + i * 0.01); l.rotation.set(0, sd > 0 ? 0 : Math.PI, -0.25 - i * 0.14); } // 下の左右のヤシの葉
  wheel.rotation.y = -R.JPR.indexOf(R.MULT.jp) * SEG; // はじめは ×60 の面を前に
  // ボール
  const ball = new THREE.Mesh(new THREE.SphereGeometry(BR, 24, 16), (() => { const bt = ballTex(); return new THREE.MeshStandardMaterial({ map: bt, roughness: 0.3, emissive: 0xffffff, emissiveMap: bt, emissiveIntensity: 0.35 }); })()); ball.castShadow = true; ball.visible = false; scene.add(ball);
  const ballLight = new THREE.PointLight(0xfff0c0, 0, 0.8, 1.5); scene.add(ballLight);
  const stLight = new THREE.PointLight(0xfff6e8, 0, 2.4, 1.2); scene.add(stLight); // いまの段を前から照らす明かり
  // 目で追いやすく：ボールのまわりの光（大きさは変えない。当たりの形と同じ）・通った跡の光の粒・ポケットに入った瞬間の光の輪と光の柱
  const glowTex = canvasTex(128, 128, (g, w) => { const gr = g.createRadialGradient(w / 2, w / 2, 0, w / 2, w / 2, w / 2); gr.addColorStop(0, 'rgba(255,255,240,1)'); gr.addColorStop(0.3, 'rgba(255,236,150,.75)'); gr.addColorStop(0.6, 'rgba(255,190,80,.25)'); gr.addColorStop(1, 'rgba(255,160,40,0)'); g.fillStyle = gr; g.fillRect(0, 0, w, w); });
  const ringTex = canvasTex(128, 128, (g, w) => { const gr = g.createRadialGradient(w / 2, w / 2, w * 0.3, w / 2, w / 2, w / 2); gr.addColorStop(0, 'rgba(255,255,255,0)'); gr.addColorStop(0.55, 'rgba(255,255,255,1)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(0, 0, w, w); });
  const beamTex = canvasTex(32, 128, (g, w, h) => { const gx = g.createLinearGradient(0, 0, w, 0); gx.addColorStop(0, 'rgba(255,255,255,0)'); gx.addColorStop(0.5, 'rgba(255,255,255,1)'); gx.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gx; g.fillRect(0, 0, w, h); g.globalCompositeOperation = 'destination-in'; const gy = g.createLinearGradient(0, 0, 0, h); gy.addColorStop(0, 'rgba(0,0,0,0)'); gy.addColorStop(1, 'rgba(0,0,0,1)'); g.fillStyle = gy; g.fillRect(0, 0, w, h); });
  const addSprite = (map, col, op) => { const s = new THREE.Sprite(new THREE.SpriteMaterial({ map, color: col, transparent: true, opacity: op, blending: THREE.AdditiveBlending, depthWrite: false })); s.visible = false; scene.add(s); return s; };
  const halo = addSprite(glowTex, 0xffe6a0, 0.9); halo.scale.setScalar(BR * 4.2);
  const TRAIL = 12, trail = Array.from({ length: TRAIL }, (_, i) => { const s = addSprite(glowTex, 0xffc860, 0.55 * (1 - i / TRAIL)); s.scale.setScalar(BR * 2.6 * (1 - (0.6 * i) / TRAIL)); return s; });
  const hist = []; // ボールの通った所（新しい順）
  const burst = addSprite(ringTex, 0xffffff, 1), beam = addSprite(beamTex, 0xffffff, 0.8);
  const FX = { t: -1, col: new THREE.Color(), big: false };
  const fxCol = (c) => (c === 'out' || c === 'out2' ? 0x9ad0ff : c === 'jp' ? 0xff5030 : c === 'up' || c === 'hold' ? 0xffd23a : 0xff9a3a);
  function fxStart(c) { FX.t = 0; FX.big = !(c === 'out' || c === 'out2'); FX.col.setHex(fxCol(c)); burst.material.color.copy(FX.col); beam.material.color.copy(FX.col); }
  function fxTick(dt) {
    const show = !!B && ball.visible && ball.scale.x > 0.5;
    halo.visible = show; if (show) { halo.position.copy(bp); halo.material.opacity = 0.75 + 0.2 * Math.sin(T * 12); }
    const moving = B && (B.ph === 'roll' || B.ph === 'rise'); if (moving) { hist.unshift(bp.clone()); if (hist.length > TRAIL * 2) hist.length = TRAIL * 2; } else hist.length = 0;
    for (let i = 0; i < TRAIL; i++) { const p = hist[(i + 1) * 2 - 1]; trail[i].visible = !!p && moving; if (p) trail[i].position.copy(p); }
    if (FX.t >= 0 && B && B.ph === 'sit') {
      FX.t += dt; const u = Math.min(1, FX.t / 0.7);
      burst.visible = u < 1; burst.position.copy(bp); burst.scale.setScalar(BR * (2 + 9 * ease(u)) * (FX.big ? 1 : 0.7)); burst.material.opacity = (1 - u) * (FX.big ? 1 : 0.6);
      beam.visible = FX.big; const bh = 0.32; beam.position.set(bp.x, bp.y + bh / 2 - BR, bp.z); beam.scale.set(BR * 3.2, bh, 1); beam.material.opacity = 0.55 + 0.3 * Math.sin(FX.t * 14);
      const sm = signMats[B.k] && signMats[B.k][B.cell]; if (sm) sm.emissiveIntensity = Math.sin(FX.t * 16) > 0 ? 0.9 : 0.35;
    } else { burst.visible = beam.visible = false; if (FX.t >= 0) { FX.t = -1; for (const a of signMats) for (const m of a) m.emissiveIntensity = 0.15; } }
  }

  // ---------- 動き ----------
  let T = 0; // 時計（輪の回り・門）。物理の 1 こま（P.H 秒）ずつ進める
  function drawMachine() {
    for (let k = 0; k < NS; k++) rings[k].rotation.y = P.ringAngle(k, T);
    const g = R.gateAt(T);
    for (const gt of gates) { gt.gt.position.y = P.gateTop(g.lift) - gt.base; gt.pm.emissiveIntensity = g.open ? 0.5 : 0.15; gt.pm.color.setHex(g.open ? 0xffd23a : 0xff6a3a); }
  }

  // ---------- ボール ----------
  //   ready：箱の穴から出てくる → roll：物理（といを転がって、ポケットに落ちて止まる）→ sit：止まったポケットが結果（輪といっしょに回る）
  //   → up：沈んで（sink）塔の中を上がり（rise）、次の段の箱の穴から（pass）出て、また ready / hold：同じ段で / 倍率・JP：払って終わり / OUT：終わり
  let B = null, forceSeq = null, forceJr = null, lastGet = 0;
  const bp = ball.position, wAxis = new THREE.Vector3();
  // 打つ強さを決める：受け口が決めた結果（forceSeq の先頭）になる強さを、同じ物理を先に計算して選ぶ（ボールはふつうの物理で転がる。途中で動かさない）
  //   その時の輪の向き・門で届かない時は null（箱の前で少し待って、次のこまでまた探す）
  function pickSpeed(k) {
    const want = forceSeq && forceSeq.length ? forceSeq[0] : null;
    if (!want) return P.launchSpeed(k, Math.random());
    for (let i = 0; i < 10; i++) { const u = Math.random(), r = P.simulate(k, T, P.launchSpeed(k, u)); if (r.code === want || (want === 'out' && r.code === 'out2')) { forceSeq.shift(); return P.launchSpeed(k, u); } }
    return null;
  }
  function ready(k) { // 箱の穴の前に出てくる（大きくなる）
    const tr = P.trough(k); B.k = k; B.ph = 'ready'; B.t = 0; B.s = null;
    bp.fromArray(P.startPos(k)); ball.scale.setScalar(0.001); void tr;
  }
  function launch() { const sp = pickSpeed(B.k); if (sp === null) return; B.ph = 'roll'; B.t = 0; B.lt = T; B.sp = sp; B.s = P.makeBall(B.k, T, sp); ball.scale.setScalar(1); sfx('arc-tick', { vol: 0.4 }); }
  // 発射：受け口が島コインから BET を引いて結果を返す → その結果どおりに打つ
  const errText = (e) => (e && e.code === 'limit' ? 'きょうの回数はおしまい' : e && e.code === 'fast' ? '少し待ってから発射してね' : e && /メダルが足りない/.test(String(e.code)) ? 'メダルが<b>足りません</b>' : e && /足りない/.test(String(e.code)) ? '島コインが<b>足りません</b>' : e && e.code === 'forbidden' ? 'メダルの塔は準備中です' : 'うまく発射できませんでした');
  function start(bet, j) {
    const m = j.mtower; pending = false; coinAfter = Math.max(0, Math.floor(Number(m.medals) || 0)); if (Number.isFinite(j.coin)) W = { ...W, c: j.coin }; // coinAfter：払い戻しを足した後のメダル
    W = { ...W, n: Math.max(0, coinAfter - m.win) }; forceSeq = [...m.path];
    sfx('arc-insert', { vol: 0.6 });
    B = { k: 0, bet, win: m.win, q: m.q, path: m.path, jr: Number.isInteger(m.jr) && m.jr >= 0 && m.jr < R.JPR.length ? m.jr : R.JPR.indexOf(R.MULT.jp) }; ball.visible = true; ready(0); // jr がない（古い受け口）時は ×60 の目
    lastGet = 0; drawUI(); say('ころころ…', 2);
  }
  function demoBall(bet) { // 見本（手元だけ）：rules で引く。確かめ用に force した時はその並び
    const seq = forceSeq && forceSeq.length ? [...forceSeq] : null;
    const r = seq ? { path: seq, q: seq[seq.length - 1] === 'xq' ? R.drawQ() : 0, jr: seq.filter((c) => c === 'up').length >= NS - 1 ? (Number.isInteger(forceJr) ? forceJr : Math.floor(Math.random() * R.JPR.length)) : -1 } : R.drawBall();
    const last = r.path[r.path.length - 1], mult = last === 'xq' ? r.q : last === 'jp' ? R.JPR[r.jr] : R.MULT[last] || 0;
    return { coin: W.c, mtower: { medals: W.n - bet + bet * mult, path: r.path, q: r.q, jr: r.jr, mult, win: bet * mult } };
  }
  function fire() {
    if (B || pending || W.n < W.bet) return false;
    sfxUnlock(); sfxPreload(SFX);
    const bet = W.bet;
    if (!live) { start(bet, demoBall(bet)); return true; }
    pending = true; drawUI(); say('…', 9);
    opts.backend({ t: 'mtower', bet }).then((j) => { if (j && j.mtower && Array.isArray(j.mtower.path)) start(bet, j); else throw new Error('bad'); })
      .catch((e) => { pending = false; if (e && e.body && e.body.mtower && Number.isFinite(e.body.mtower.medals)) W = { ...W, n: e.body.mtower.medals }; say(errText(e), 3); drawUI(); });
    return true;
  }
  function land() { // ポケットに止まった時
    const k = B.k, c = P.layout(k).P[B.s.cell]; B.code = c; B.cell = B.s.cell; B.ph = 'sit'; B.t = 0; sfx('arc-stop', { vol: 0.5 }); fxStart(c);
    if (c === 'up') { sfx('arc-reach', { vol: 0.7 }); say('<b>UP!!</b>', 2.6, true); }
    else if (c === 'hold') { sfx('arc-reach', { vol: 0.6 }); say('<b>HOLD!!</b> もう 1 回', 2.2, true); }
    else if (c === 'out' || c === 'out2') { sfx('arc-miss', { vol: 0.5 }); say(`OUT… <b>${B.bet} 枚</b>はなくなった`, 2.6); }
    else if (c === 'xq') { slotStart(B.q); sfx('arc-reach', { vol: 0.6 }); say('<b>×?</b> 抽選中…', 9, true); } // 倍率は受け口が決めた数（B.q）。スロットはその数で止まる
    else if (c === 'jp') rlStart(B.jr); // JP に入ってから、ルーレットを回して止める（12/19 本人）。止まったら払う
    else payOut(c, 1);
    if (c === 'out' || c === 'out2') { if (coinAfter != null) W = { ...W, n: coinAfter }; drawUI(); }
  }
  function payOut(c, q) {
    const n = B.win || 0; lastGet = n; if (coinAfter != null) W = { ...W, n: coinAfter }; // 払うのは受け口（もう足してある）。ここは数を見せるだけ
    if (c === 'jp') { sfx('arc-jp-hit', { vol: 0.8 }); sfx('arc-jackpot', { vol: 0.7 }); say(`<b>JP!! ${n} 枚ゲット!</b>`, 4.5, true); jpFlash = 4; }
    else { sfx(n >= B.bet * 6 ? 'arc-shower' : 'arc-small', { vol: 0.7 }); say(`<b>${n} 枚ゲット!</b>`, 3.2, n >= B.bet * 6); }
    drawUI();
  }
  // ×? のスロット：画面のまん中で ×1〜×10 がたてに回り、だんだん遅くなって q で止まる → 大きく光る → 払う
  const slotEl = $('.md-slot'), slotB = [...slotEl.querySelectorAll('.md-reel b')], CELL = 76, SPIN = 2.8;
  const SL = { on: false, t: 0, q: 1, total: 0, last: -1, done: false };
  function slotStart(q) { Object.assign(SL, { on: true, t: 0, q, total: 3 * R.XQ_MAX + (q - 1), last: -1, done: false }); slotEl.classList.remove('hit', 'big'); slotEl.classList.add('on'); slotDraw(0); }
  function slotDraw(pos) {
    const i0 = Math.floor(pos), fr = pos - i0;
    slotB.forEach((b, j) => { const v = (((i0 + j - 1) % R.XQ_MAX) + R.XQ_MAX) % R.XQ_MAX + 1; b.textContent = `×${v}`; b.style.transform = SL.done && j === 1 ? '' : `translateY(${((j - 1) - fr) * CELL}px)`; b.style.visibility = SL.done && j !== 1 ? 'hidden' : ''; });
    // 回る向き：数字は上から下へ流れる（下の数字が次）
  }
  function slotTick(dt) {
    if (!SL.on) return;
    SL.t += dt;
    if (!SL.done) {
      const u = Math.min(1, SL.t / SPIN), pos = SL.total * (1 - (1 - u) ** 3); slotDraw(pos);
      const i = Math.floor(pos + 0.5); if (i !== SL.last) { SL.last = i; if (u < 1) sfx('arc-tick', { vol: 0.3, rate: 0.9 + 0.6 * (1 - u) }); }
      if (u >= 1) { SL.done = true; SL.t = 0; slotDraw(SL.total); slotEl.classList.add('hit'); slotEl.classList.toggle('big', SL.q >= 6); sfx('arc-stop', { vol: 0.7 }); if (B && B.code === 'xq') payOut('xq', SL.q); }
    } else if (SL.t > 1.6) { SL.on = false; slotEl.classList.remove('on'); }
  }
  // JP ルーレット：ボールが JP に入ったら、はやく回り始め、だんだん遅くなって、受け口が決めた目（jr）が上の矢印に来て止まる → 光る → 払う
  const RL = { on: false, t: 0, from: 0, D: 0, dur: 4.2, jr: 1, last: 0, done: false, flash: 0 };
  function rlStart(jr) {
    const from = wheel.rotation.y, tgt = -jr * SEG, d = (((from - tgt) % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI);
    Object.assign(RL, { on: true, t: 0, from, D: 4 * 2 * Math.PI + d, jr, last: Math.round(from / SEG), done: false, flash: 0 });
    sfx('arc-spin', { vol: 0.6 }); say('<b>JP ルーレット!!</b>', 9, true);
  }
  function rlTick(dt) {
    if (RL.flash > 0) { RL.flash = Math.max(0, RL.flash - dt); panelMats[RL.jr].emissiveIntensity = RL.flash > 0 && Math.sin(RL.flash * 18) > 0 ? 1.1 : 0.35; } // 止まった面を光らせる
    if (!RL.on) { if (RL.flash <= 0 && !(B && B.code === 'jp')) wheel.rotation.y -= dt * 0.35; return; } // JP に入るまでは、ゆっくり回るだけ
    RL.t += dt; const u = Math.min(1, RL.t / RL.dur);
    wheel.rotation.y = RL.from - RL.D * (1 - (1 - u) ** 3);
    const i = Math.round(wheel.rotation.y / SEG); if (i !== RL.last) { RL.last = i; if (u < 1) sfx('arc-tick', { vol: 0.35, rate: 0.85 + 0.7 * (1 - u) }); }
    if (u >= 1) {
      RL.on = false; RL.done = true; RL.flash = 1.6; wheel.rotation.y = -RL.jr * SEG;
      const v = R.JPR[RL.jr]; sfx('arc-stop', { vol: 0.7 }); if (v >= 100) sfx('arc-reach', { vol: 0.7 });
      if (B && B.code === 'jp') payOut('jp', v);
    }
  }
  function endBall() { ball.visible = false; ball.scale.setScalar(1); B = null; drawUI(); }
  let jpFlash = 0;
  // 物理の 1 こま（T はもう進めてある）
  function physStep() {
    if (!B || !B.s || !(B.ph === 'roll' || B.ph === 'sit' || B.ph === 'sink')) return;
    const s = B.s; P.stepBall(s, T);
    const wl = Math.hypot(s.wx, s.wy, s.wz); if (wl > 1e-6) { wAxis.set(s.wx / wl, s.wy / wl, s.wz / wl); ball.rotateOnWorldAxis(wAxis, wl * P.H); }
    bp.set(s.x, s.y, s.z);
    if (B.ph === 'roll') { if (Math.floor(s.t * 4) !== Math.floor((s.t - P.H) * 4) && s.zone === 'roll') sfx('arc-tick', { vol: 0.16, rate: 1.1 + B.k * 0.1 }); if (s.cell >= 0) land(); }
  }
  // 物理ではない所（出てくる・沈む・上がる）。dt 秒
  function ballTick(dt) {
    slotTick(dt); rlTick(dt);
    if (!B) return;
    B.t += dt; const p = bp, k = B.k, s = ST[k];
    if (B.ph === 'sit' && B.code === 'xq' && !(SL.done && SL.t > 0.9)) B.t = Math.min(B.t, 0.5); // スロットが止まって光るまで待つ
    if (B.ph === 'sit' && B.code === 'jp' && !(RL.done && RL.flash < 0.4)) B.t = Math.min(B.t, 0.5); // JP：ルーレットが止まって光るまで待つ
    if (B.ph === 'ready') { ball.scale.setScalar(Math.max(0.001, Math.min(1, B.t / 0.25))); if (B.t >= 0.3) launch(); }
    else if (B.ph === 'sit') {
      const c = B.code, wait = c === 'up' || c === 'hold' ? 0.8 : 0.9; // 入った所を光の輪と柱で見せる間
      if (B.t > wait) { if (c === 'up' || c === 'hold') { B.ph = 'sink'; B.t = 0; } else { const sc = Math.max(0, 1 - (B.t - wait) / 0.35); ball.scale.setScalar(Math.max(0.001, sc)); if (sc <= 0) { endBall(); return; } } }
    } else if (B.ph === 'sink') { // ポケットの穴へ沈む → 塔の中に出る
      ball.scale.setScalar(Math.max(0.001, 1 - B.t / 0.3));
      if (B.t >= 0.3) { B.ph = 'rise'; B.t = 0; B.s = null; B.k2 = B.code === 'up' ? k + 1 : k; p.set(0, s.Y + BR, 0); sfx('arc-spin', { vol: 0.5 }); }
    } else if (B.ph === 'rise') { // かごの中を上がる（見せ場）
      const y0 = s.Y + BR, y1 = ST[B.k2].Y + ROLL_UP + BR, D = B.k2 === k ? 0.6 : 1.5, u = Math.min(1, B.t / D);
      ball.scale.setScalar(Math.min(1, 0.001 + B.t / 0.2)); p.set(0, y0 + (y1 - y0) * ease(u), 0); ball.rotation.y += dt * 8;
      if (u >= 1) { B.k = B.k2; B.ph = 'pass'; B.t = 0; }
    } else if (B.ph === 'pass') { // 塔の中で小さくなって、次の段の箱の穴から出てくる
      ball.scale.setScalar(Math.max(0.001, 1 - B.t / 0.15));
      if (B.t >= 0.15) ready(B.k);
    }
  }

  // ---------- 手元のボタン ----------
  let saveDirty = false;
  const drawUI = () => {
    const busy = !!B || pending; betEl.textContent = String(W.bet);
    arws[0].disabled = busy || W.bet <= R.BET_MIN; arws[1].disabled = busy || W.bet >= Math.min(betMax, Math.max(R.BET_MIN, W.n));
    fireBtn.disabled = busy || W.n < W.bet; fireBtn.classList.toggle('go', !fireBtn.disabled);
    getEl.textContent = `${lastGet} 枚`;
    buyBtn.disabled = busy || buying || W.c < BUY.coin; gbtn.disabled = busy; buyBtn.classList.toggle('go', !buyBtn.disabled && W.n < W.bet); drawCnt();
  };
  // メダルを買う：島コイン BUY.coin 枚 → メダル BUY.medal 枚（受け口が数える。見本は手元で数える）
  let buying = false;
  function buy() {
    if (B || pending || buying || W.c < BUY.coin) return false;
    sfxUnlock();
    const got = (n, c) => { W = { ...W, n, c }; sfx('arc-insert', { vol: 0.6 }); say(`<b>メダル ${BUY.medal} 枚</b>を買った`, 2.4, true); drawUI(); };
    if (!live) { got(W.n + BUY.medal, W.c - BUY.coin); return true; }
    buying = true; drawUI();
    opts.backend({ t: 'mtower', act: 'buy', n: 1 }).then((j) => { buying = false; if (!j || !j.mtower || !Number.isFinite(j.mtower.medals)) throw new Error('bad'); got(j.mtower.medals, Math.max(0, Math.floor(Number(j.coin) || 0))); })
      .catch((e) => { buying = false; say(e && /足りない/.test(String(e.code)) ? '島コインが<b>足りません</b>' : 'うまく買えませんでした', 3); drawUI(); });
    return true;
  }
  buyBtn.onclick = () => buy();
  // メダルでガチャ（12/19 本人）：引く・段と品を決める・持ち物に入れるのは受け口（{ t: 'mtower', act: 'gacha', kind }）。見本は手元で引く
  const GPR = { look: 30, room: 30, dupBack: 2, ...((opts.info && opts.info.gacha) || {}) }, RANKN = { N: 'コモン', R: 'レア', SR: 'エピック', SSR: 'レジェンド' };
  const gbtn = $('.md-gbtn'), gp = $('.md-gp'), gpGot = $('.md-gp-got'), gpM = $('.md-gp-m'), gpB = [...root.querySelectorAll('.md-gp-row button')];
  let gBusy = false;
  const gDraw = (msg) => { for (const b of gpB) { b.innerHTML = `${b.dataset.k === 'room' ? IC_SOFA : IC_SHIRT}<span>${b.dataset.k === 'room' ? 'インテリア' : '着せ替え'}</span><em>${IC_MEDAL}${GPR[b.dataset.k]}</em>`; b.disabled = gBusy || W.n < GPR[b.dataset.k]; } if (msg != null) gpM.innerHTML = msg; };
  const gShow = (g) => { const src = 'img/gacha/' + String(g.id).replace(':', '_') + '.png'; gpGot.className = 'md-gp-got'; void gpGot.offsetWidth; gpGot.className = `md-gp-got on r-${g.rank}`; gpGot.innerHTML = `<span class="rk">${RANKN[g.rank] || g.rank}</span><img src="${src}" alt=""><b>${g.name}</b><small>${g.dup ? `持っている・メダル ${g.back} 枚もどった` : g.kind === 'room' ? 'お部屋に置ける' : 'NEW'}</small>`; sfx(g.rank === 'SSR' ? 'arc-jackpot' : g.rank === 'SR' ? 'arc-reach' : 'arc-stop', { vol: 0.7 }); };
  const furnGive = (id) => { try { const k = 'town.roomOwn2', fid = String(id).replace(/^F:/, ''), o = JSON.parse(localStorage.getItem(k) || 'null') || {}; o[fid] = (o[fid] || 0) + 1; localStorage.setItem(k, JSON.stringify(o)); } catch (e) { /* 本当の持ち物は受け口 */ } };
  const capEl = $('.md-gp-cap'); let capSkip = null;
  const capWait = (ms) => new Promise((ok) => { const t = setTimeout(() => { capSkip = null; ok(); }, ms); capSkip = () => { clearTimeout(t); capSkip = null; ok(); }; });
  capEl.onclick = () => { if (capSkip) capSkip(); };
  function capStart() { gpGot.className = 'md-gp-got'; capEl.className = 'md-gp-cap on shake'; }
  async function capOpen(g) { // 揺れ（少なくとも 0.7 秒）→ 開いて光る（0.6 秒）。レア以上は光を強く
    await capWait(700); const hi = g.rank !== 'N';
    capEl.className = `md-gp-cap on open${hi ? ' hi' : ''}`; sfx(hi ? 'arc-reach' : 'arc-insert', { vol: 0.6 });
    await capWait(hi ? 750 : 550); capEl.className = 'md-gp-cap';
  }
  async function gacha(kind) {
    if (gBusy || B || pending || W.n < GPR[kind]) return false;
    sfxUnlock(); gBusy = true; gDraw('カプセルが…'); sfx('arc-spin', { vol: 0.6 }); capStart();
    try {
      let g;
      if (live) { const j = await opts.backend({ t: 'mtower', act: 'gacha', kind }); if (!j || !j.mtower || !j.mtower.got) throw new Error('bad'); g = j.mtower.got; W = { ...W, n: j.mtower.medals, c: Number.isFinite(j.coin) ? j.coin : W.c }; }
      else { const cat = await fetch('data/gacha.json').then((r) => r.json()), rw = kind === 'room' ? { N: 66, R: 28, SR: 5, SSR: 1 } : { N: 70, R: 25, SR: 4.2, SSR: 0.8 }; let r = Math.random() * 100, rk = 'N'; for (const k in rw) { r -= rw[k]; if (r < 0) { rk = k; break; } } const l = cat[kind].filter((x) => x[2] === rk), x = (l.length ? l : cat[kind])[Math.floor(Math.random() * (l.length || cat[kind].length))]; g = { kind, id: x[0], name: x[1], rank: x[2], dup: false, back: 0 }; W = { ...W, n: W.n - GPR[kind] }; }
      if (g.kind === 'room' && !g.dup) furnGive(g.id);
      await capOpen(g); gBusy = false; gShow(g); gDraw(`<b>${RANKN[g.rank] || g.rank}</b> が出た!`);
    } catch (e) { capEl.className = 'md-gp-cap'; gBusy = false; gDraw(e && /足りない/.test(String(e.code)) ? 'メダルが足りません' : 'うまく引けませんでした'); }
    drawUI(); return true;
  }
  gbtn.onclick = () => { if (B || pending) return; gpGot.className = 'md-gp-got'; capEl.className = 'md-gp-cap on'; gp.classList.add('on'); gDraw(`メダル ${W.n} 枚・1 回 ${GPR.look} 枚`); };
  $('.md-gp-x').onclick = () => gp.classList.remove('on');
  for (const b of gpB) b.onclick = () => gacha(b.dataset.k);
  const setBet = (b) => { W = { ...W, bet: Math.min(betMax, Math.max(R.BET_MIN, Math.min(Math.floor(b) || 1, Math.max(R.BET_MIN, W.n)))) }; saveDirty = true; };
  for (const b of arws) b.onclick = () => { if (B || pending) return; setBet(W.bet + +b.dataset.d); sfx('arc-tick', { vol: 0.4 }); drawUI(); };
  fireBtn.onclick = () => fire();
  addEventListener('keydown', (e) => { if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); fire(); } });
  const SFX = ['arc-insert', 'arc-payout', 'arc-tick', 'arc-reach', 'arc-miss', 'arc-small', 'arc-shower', 'arc-jackpot', 'arc-spin', 'arc-stop', 'arc-jp-hit'];
  stageEl.addEventListener('pointerdown', () => { sfxUnlock(); sfxPreload(SFX); });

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
      if (dy === 'low') dy = Math.max(0, (0.8 - (e.y1 - e.y0) / 2) * 0.95); // 下のはしにその段の帯（段の名前）が切れずに入る // 縦長の画面：寄せた段を下の方に置き、上に次の段が見えるように
      const upv = new THREE.Vector3(0, 1, 0).applyQuaternion(camera.quaternion), rt = new THREE.Vector3(1, 0, 0).applyQuaternion(camera.quaternion);
      camera.position.addScaledVector(upv, ((e.y0 + e.y1) / 2 + dy) * vh / 2).addScaledVector(rt, ((e.x0 + e.x1) / 2) * vh * asp / 2); camera.updateMatrixWorld();
      out.p.copy(camera.position); out.q.copy(camera.quaternion);
    };
    const V = (x, y, z) => new THREE.Vector3(x, y, z), R0 = GLASS_R(0) + 0.03;
    // 全体：1 段目の前から JP の札まで（上から 4 段とも見える）。下の台は上の方だけ（塔を大きく）
    fitTo(V(0, 0.7, 0), 0.08, [V(-R0, -0.1, 0), V(R0, -0.1, 0), V(0, -0.1, R0), V(0, -0.3, R0), V(-0.3, RTOP + 0.02, 0), V(0.3, RTOP + 0.02, 0)], 1.84, 1.68, CAMS.all, 0.1);
    // 段ごと：その段に寄る。少し上から見下ろして、手前のといとポケットの床の字が大きく見えるように（JP の札は入れない）
    //   横は、といの左右のはし（ボールが転がる所）まで。縦長のスマホでも段が画面の横いっぱいになる
    //   カメラはボールを追わない（12/18 本人：酔う）。段ごとに固定の位置で、その段のといの左右のはしまで入る
    for (let k = 0; k < NS; k++) { const s = ST[k], Rt = RT(k), Rg = k < NS - 1 ? GLASS_R(k) : Rt + 0.06, Rx = Rt * Math.sin(P.END) + 0.07, Zx = Rt * Math.cos(P.END);
      // 横長（PC）は、その段の下の帯（段の名前）まで入れて段をまん中に。最上段は上の JP ルーレットも入れる（12/19）
      const tall = asp < 0.8, pts = [V(-Rx, s.Y + ROLL_UP, Zx), V(Rx, s.Y + ROLL_UP, Zx), k === NS - 1 && !tall ? V(0, s.Y + ROLL_UP - 0.04, Rt + TW + 0.02) : k ? V(0, s.Y - 0.1, Rg + 0.02) : V(0, -0.12, TOPR + 0.06), V(0, s.Y + HOOD_H + SIGN_H + 0.02, -s.r - 0.06)];
      if (k === NS - 1) pts.push(V(-RW - 0.05, RTOP, 0), V(RW + 0.05, RTOP, 0));
      fitTo(V(0, s.Y, 0), 0.32, pts, 1.9, tall ? 1.75 : 1.8, CAMS.st[k], tall ? 'low' : 0); } // 横長：段を少し下へ。下のはしにその段の帯（段の名前）。上の段の帯は寄ると消す
    applyCam();
  }
  const CAM = { f: 0, k: 0, from: 0, to: 0, t: 1 }, cp1 = new THREE.Vector3(), cq1 = new THREE.Quaternion();
  function applyCam() {
    const a = Math.max(0, Math.min(NS - 1, Math.floor(CAM.k))), b = Math.min(NS - 1, a + 1), fr = Math.min(1, Math.max(0, CAM.k - a));
    cp1.lerpVectors(CAMS.st[a].p, CAMS.st[b].p, fr); cq1.slerpQuaternions(CAMS.st[a].q, CAMS.st[b].q, fr);
    const e = ease(CAM.f); camera.position.lerpVectors(CAMS.all.p, cp1, e); camera.quaternion.slerpQuaternions(CAMS.all.q, cq1, e); camera.updateMatrixWorld();
  }
  new ResizeObserver(fit).observe(stageEl); fit();

  // ---------- 回す ----------
  let saveT = 0, last = performance.now(), paused = false, acc = 0;
  // dt 秒進める：物理は P.H 秒ずつ（輪・門の時計 T もいっしょに。先に計算した時と同じ動きになる）
  function advance(dt) {
    acc += dt; let n = 0;
    while (acc >= P.H - 1e-9 && n < 60) { acc -= P.H; T += P.H; physStep(); n++; }
    if (n >= 60) acc = 0;
    drawMachine(); ballTick(dt);
  }
  const perf = { n: 0, js: 0, gl: 0 };
  let intro = 1.8;
  function camTick(dt) {
    // はじめに塔の全体を少し見せてから、ボールのいる段（打つ前は 1 段目）へ寄る。上の段へ上がったらカメラもなめらかに上がる
    intro = Math.max(0, intro - dt);
    const fGoal = intro > 0 && !B ? 0 : 1;
    // 移るのは段が変わる時だけ（UP で上の段へ・終わって 1 段目へ）。ゆっくりめに、なめらかに動き出して止まる
    const kGoal = !B ? 0 : B.ph === 'rise' ? B.k2 : B.k;
    if (kGoal !== CAM.to) { CAM.from = CAM.k; CAM.to = kGoal; CAM.t = 0; }
    CAM.f = fGoal > CAM.f ? Math.min(1, CAM.f + dt / 0.8) : Math.max(fGoal, CAM.f - dt / 0.8);
    if (CAM.t < 1) { CAM.t = Math.min(1, CAM.t + dt / (1.4 + 0.4 * Math.abs(CAM.to - CAM.from))); CAM.k = CAM.from + (CAM.to - CAM.from) * ease(CAM.t); }
    applyCam();
  }
  function frame(tm) {
    const dt = Math.min(0.1, Math.max(0, (tm - last) / 1000)); last = tm;
    if (paused) return;
    const t0 = performance.now(); advance(dt); camTick(dt); fxTick(dt);
    ballLight.intensity = B && ball.visible ? 1.4 : 0; if (B) ballLight.position.copy(bp).y += 0.06;
    if (jpFlash > 0) jpFlash -= dt;
    if (sayT <= 0 && !B) { const d = DEF(); if (d !== lastDef) { lastDef = d; sayEl.innerHTML = d; sayEl.classList.remove('big'); } } else lastDef = ''; // 待っている間の案内（メダルが足りない時は買う案内）
    if (sayT > 0) { sayT -= dt; if (sayT <= 0) { sayEl.innerHTML = B ? 'ころころ…' : DEF(); sayEl.classList.remove('big'); } }
    const fast = jpFlash > 0 || RL.on || RL.flash > 0 || (B && B.ph === 'sit' && B.code !== 'out' && B.code !== 'out2');
    // いまの段：右上の札を光らせ、その段を前から明るく照らす（段が変わる時だけ、カメラといっしょに移る）
    // 段の名前の帯：寄っている時は、いまの段とその下だけ見せる（上の段の帯が大きく入って、どの段か分かりにくくならないように）
    for (let k = 0; k < NS; k++) { const op = 1 - ease(CAM.f) * Math.min(1, Math.max(0, k - CAM.k)); bands[k].material.opacity = op; bands[k].visible = op > 0.01; }
    { const a = Math.max(0, Math.min(NS - 1, Math.floor(CAM.k))), b2 = Math.min(NS - 1, a + 1), fr = CAM.k - a, y = ST[a].Y + (ST[b2].Y - ST[a].Y) * fr, rt = RT(a) + (RT(b2) - RT(a)) * fr;
      stLight.position.set(0, y + 0.4, rt + 0.55); stLight.intensity = 1.3 * ease(CAM.f); }
    for (let i = 0; i < lamps.length; i++) lamps[i].material.emissiveIntensity = 0.35 + 0.65 * (Math.sin(T * (fast ? 16 : 3) + i * 0.9) > 0 ? 1 : 0.2);
    drawCnt();
    saveT += dt; if (saveDirty && saveT > 0.6) { saveT = 0; saveDirty = false; saveW(); }
    const t1 = performance.now(); renderer.render(scene, camera); const t2 = performance.now();
    perf.n++; perf.js += t1 - t0; perf.gl += t2 - t1;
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
    if (B || live) return null; const n0 = W.n; W = { ...W, n: Math.max(W.n, W.bet) }; forceSeq = [...seq]; fire();
    let worst = -1, who = '', n = 0;
    for (let i = 0; i < 30000 && B; i++) { const ph = B.ph; advance(1 / 60); const h = ballHits(); if (h.depth > worst) { worst = h.depth; who = `${h.who}@${ph}`; } n++; }
    W = { ...W, n: n0 }; drawUI();
    return { worst, who, n };
  }
  const api = {
    get wallet() { return W; }, get ball() { return B && { ph: B.ph, t: B.t, k: B.k, code: B.code, cell: B.cell, pos: bp.toArray(), zone: B.s && B.s.zone, lt: B.lt, sp: B.sp }; },
    // 1 こまにかかった時間（ms の平均。js：物理と動き、gl：描く命令）。reset で 0 から
    perf: (reset) => { const o = { frames: perf.n, js: perf.js / Math.max(1, perf.n), gl: perf.gl / Math.max(1, perf.n) }; if (reset) { perf.n = 0; perf.js = 0; perf.gl = 0; } return o; },
    get gate() { return R.gateAt(T); }, fire, buy, gacha, openGacha: () => gbtn.onclick(), ballHits, sweep, pause,
    setBet: (b) => { setBet(b); drawUI(); }, setN: (n) => { if (!live) { W = { ...W, n }; drawUI(); } },
    force: (seq, jr = null) => { forceSeq = seq ? [...seq] : null; forceJr = jr; },
    get roulette() { return { on: RL.on, done: RL.done, jr: RL.jr, rot: wheel.rotation.y, front: ((Math.round(-wheel.rotation.y / SEG) % NJ) + NJ) % NJ }; },
    // 早送り：ボールが ph になるまで（さらに t 秒）。門が下がるまで：openGate()
    seek: (ph, t = 0) => { for (let i = 0; i < 20000 && B && B.ph !== ph; i++) advance(1 / 60); for (let i = 0; i < t * 60 && B; i++) advance(1 / 60); intro = 0; CAM.f = 1; CAM.k = CAM.from = CAM.to = B ? (B.ph === 'rise' ? B.k2 : B.k) : 0; CAM.t = 1; applyCam(); },
    openGate: () => { for (let i = 0; i < 2000 && !R.gateAt(T).open; i++) advance(1 / 60); advance(0.2); },
    shutGate: () => { for (let i = 0; i < 2000 && R.gateAt(T).lift < 0.99; i++) advance(1 / 60); },
  };
  window.MEDAL = api;
  return api;
}

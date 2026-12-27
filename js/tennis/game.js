// テニス（テスト）：3D のコート・村人・球の見た目・操作・音・得点板。試合の進みは match.js、きまりと球の動きは rules.js。
//   記録は localStorage だけ（受け口・KV・D1 には書かない。島コインなどの報酬もない）。
//   相手は今はコンピューター（makeNpc）。オンラインにする時は opponent をネットの相手（WebRTC の入力）に差しかえる。
import * as THREE from 'three';
import { makeCharacter, animate, setAccent, chibiOf } from '../character.js';
import { skinSrc, skinSlim, skinUrl, faceCanvas } from '../common.js';
import { COURT, SWING, SKILLS, SKILL_KEYS, LEVELS, LEVEL_KEYS, TIMING_WORD, GRADE, SHOTS, sideSign, netHeightAt, trajectory, pointText, isDeuceCourt } from './rules.js';
import { makeMatch, makeNpc, interceptFor, facingYaw } from './match.js';
import { sfx, clap, unlock, soundOn, setSound } from './sfx.js';
import { makeRecorder, replayState, saveReplay, listReplays, loadReplay, packReplay, unpackReplay, RP_HZ, RP_KEEP } from './replay.js';
import { makeLink, localPost, normCode, okCode, CODE_LEN, peerSync, makeVis, connectRtc, lagParam, PEER_LOST_MS, MATCH_MS, matchMs, timeLeader } from './net.js';

const FONT = '"BIZ UDPGothic", "Yu Gothic", "Meiryo", system-ui, sans-serif';
const lsGet = (k, d) => { try { const s = localStorage.getItem(k); return s == null ? d : JSON.parse(s); } catch (e) { return d; } };
const lsSet = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* 入らなくても遊べる */ } };
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const NPC_SKIN = 41;
const tnAutoLocal = () => { try { return /^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname) && new URLSearchParams(location.search).get('tnauto') === '1'; } catch (e) { return false; } };
const NO_SKILL = false; // スキルはひっさつスマッシュだけ（打ち返すたびにたまる。満タンでボタンが光る）。ロブ・スピンはスワイプの打ち方

const CSS = `
.tn{position:relative;width:100%;height:100%;min-height:360px;overflow:hidden;background:#9fd3f2;border-radius:var(--radius,16px);touch-action:none;user-select:none;-webkit-user-select:none;font-family:${FONT};color:#1d2433;-webkit-tap-highlight-color:transparent}
.tn canvas{display:block;width:100%;height:100%}
.tn [hidden]{display:none!important}
.tn *{box-sizing:border-box}
.tn-sb{position:absolute;left:8px;top:8px;display:grid;grid-template-columns:auto auto auto;gap:0;background:rgba(18,28,48,.82);color:#fff;border-radius:10px;overflow:hidden;font-weight:800;font-size:14px;line-height:1;box-shadow:0 2px 6px rgba(0,0,0,.25);pointer-events:none}
.tn-sb>span{padding:6px 8px;white-space:nowrap;display:flex;align-items:center;gap:5px}
.tn-sb .nm{max-width:min(9.5em,var(--nmw,9.5em));overflow:hidden;text-overflow:ellipsis;display:block;padding-top:7px}
.tn-sb .g{background:rgba(255,255,255,.12);min-width:26px;justify-content:center}
.tn-sb .p{background:#f6c445;color:#1d2433;min-width:34px;justify-content:center}
.tn-sb .sv{display:inline-block;width:7px;height:7px;border-radius:50%;background:#d7f03a;box-shadow:0 0 0 2px rgba(215,240,58,.3);visibility:hidden;flex:none}
.tn-sb .sv.on{visibility:visible}
.tn-sb .row2{border-top:1px solid rgba(255,255,255,.15)}
.tn-top{position:absolute;right:8px;top:8px;display:flex;gap:6px}
.tn.narrow .tn-quit{position:absolute;right:0;top:42px}
.tn-dbg{position:absolute;right:8px;top:var(--dbgTop,52px);font-size:11px;line-height:14px;padding:1px 6px;border-radius:6px;background:rgba(18,28,48,.6);color:#fff;white-space:nowrap;pointer-events:none;font-weight:700}
.tn-clk{position:absolute;left:8px;top:var(--clkTop,60px);font-size:12px;line-height:16px;padding:1px 7px;border-radius:6px;background:rgba(18,28,48,.72);color:#fff;white-space:nowrap;pointer-events:none;font-weight:800}
.tn-clk.hot{background:#d8452e;color:#fff}
.tn-rp{position:absolute;left:8px;right:8px;bottom:10px;padding:8px;border-radius:12px;background:rgba(18,28,48,.84);color:#fff;font-weight:800;font-size:13px;box-shadow:0 4px 12px rgba(0,0,0,.25)}
.tn-rp input{display:block;width:100%;margin:0 0 6px;accent-color:#f6c445}
.tn-rp .row{display:flex;gap:6px;align-items:center;white-space:nowrap}
.tn-rp button{flex:none;height:36px;padding:0 10px;border:0;border-radius:9px;background:#f6c445;color:#1d2433;font:800 14px ${FONT};white-space:nowrap;cursor:pointer}
.tn-rp button.bk{background:#fff}
.tn-rp .t{flex:1;min-width:0;text-align:center;white-space:nowrap;overflow:hidden}
.tn.tn-replay .tn-stick,.tn.tn-replay .tn-btns,.tn.tn-replay .tn-keys,.tn.tn-replay .tn-pad,.tn.tn-replay .tn-rpad{display:none!important}
.tn-rpl .tn-go{height:40px;margin-top:6px;font-size:14px}
.tn-rpi{display:flex;align-items:center;gap:8px;padding:0 10px;text-align:left}
.tn-rpi .tn-face{width:24px;height:24px;background:#24508a}
.tn-rpi .tn-face canvas{width:24px;height:24px}
.tn-rpi .nm{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis}
.tn-rpi small{flex:none;font-size:12px;font-weight:700;opacity:.9}
.tn-two{display:flex;gap:8px}
.tn-two .tn-go{flex:1;min-width:0}
.tn-rkl{max-height:min(44vh,370px);overflow:auto;margin-top:6px}
.tn-rkr{display:flex;align-items:center;gap:8px;height:34px;padding:0 8px;border-radius:9px;background:#f4ecdc;margin-top:5px;font-size:14px;white-space:nowrap}
.tn-rkr.top{background:#ffe9a8}
.tn-rkr b{flex:none;width:24px;text-align:center}
.tn-rkr span{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;text-align:left}
.tn-rkr i{flex:none;font-style:normal;font-weight:800}
.tn-rkv{flex:none;height:26px;padding:0 10px;border:0;border-radius:7px;background:#3a72b8;color:#fff;font:800 12px ${FONT};white-space:nowrap;cursor:pointer}
.tn-rec.tn-rkme{font-weight:700;color:#2f4a37}
.tn-ic svg{width:20px;height:20px}
.tn.tn-max{position:fixed!important;inset:0;width:100vw!important;height:100vh!important;height:100dvh!important;z-index:9999;border-radius:0!important}
.tn:fullscreen{width:100vw!important;height:100vh!important;border-radius:0!important}
.tn .tn-note{margin:3px 0 0;font-size:11.5px;line-height:1.4;color:#7a6a55;white-space:nowrap;overflow:hidden}
.tn .tn-note-big{all:unset;cursor:pointer;color:#2f6fb3;text-decoration:underline}
.tn-ic{height:36px;min-width:36px;padding:0 10px;border:0;border-radius:10px;background:rgba(18,28,48,.72);color:#fff;font:800 13px ${FONT};white-space:nowrap;cursor:pointer;display:flex;align-items:center;justify-content:center;gap:4px}
.tn-hint{position:absolute;left:50%;transform:translateX(-50%);top:max(84px,var(--hintTop,0px));max-width:calc(100% - 16px);padding:5px 12px;border-radius:999px;background:rgba(255,255,255,.88);font-weight:800;font-size:13px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;pointer-events:none;transition:opacity .25s}
.tn-call{position:absolute;left:8px;right:8px;top:36%;text-align:center;pointer-events:none;opacity:0}
.tn-call b{display:inline-block;font-size:clamp(30px,8vmin,56px);font-weight:900;color:#fff;-webkit-text-stroke:2px #1d2433;paint-order:stroke fill;text-shadow:0 4px 0 rgba(0,0,0,.25);white-space:nowrap;letter-spacing:.04em}
.tn-call small{display:block;margin-top:2px;font-size:clamp(16px,4.4vmin,24px);font-weight:900;color:#fff;-webkit-text-stroke:1.5px #1d2433;paint-order:stroke fill;white-space:nowrap}
.tn-call.show{animation:tnCall 1.5s ease-out forwards}
@keyframes tnCall{0%{opacity:0}12%{opacity:1}80%{opacity:1}100%{opacity:0;transform:translateY(-14px)}}
.tn-call.show b,.tn-call.show small{animation:tnCallPop .33s ease-out} /* 大きくなるのは文字だけ（箱は画面の内に収める） */
@keyframes tnCallPop{0%{transform:scale(.6)}55%{transform:scale(1.08)}100%{transform:scale(1)}}
.tn-pop{position:absolute;left:0;top:0;font-weight:900;font-size:18px;white-space:nowrap;pointer-events:none;color:#fff;-webkit-text-stroke:4px #141a28;paint-order:stroke fill;text-shadow:0 3px 0 rgba(0,0,0,.45);opacity:0}
.tn-pop.just{color:#ffd23f;font-size:21px}
.tn-pop.perfect{color:#ffd23f;font-size:24px;letter-spacing:.04em}
.tn-pop.good{color:#8ff07a;font-size:21px}
.tn-pop.ok{color:#fff;font-size:18px}
.tn-pop.miss{color:#b9c6dc;font-size:17px}
.tn-pop.show{animation:tnPop .6s ease-out forwards}
.tn-pop small{margin-left:6px;font-size:.72em;color:#fff;-webkit-text-stroke:3px #141a28}
.tn-swipe,.tn-swhint{position:absolute;right:calc(var(--hb,92px) / 2);transform:translateX(50%);bottom:calc(var(--hb,92px) + 10px);white-space:nowrap;pointer-events:none;font-weight:900;color:#fff;background:rgba(18,28,48,.82);border-radius:999px}
.tn-swipe{padding:6px 14px 6px 10px;font-size:17px;display:flex;align-items:center;gap:6px;box-shadow:0 3px 0 rgba(0,0,0,.25)}
.tn-swipe i{font-style:normal;display:inline-flex;align-items:center;justify-content:center;width:28px;height:28px;border-radius:50%;background:#3fae55;font-size:19px}
.tn-swhint{padding:4px 10px;font-size:11px;opacity:.9;right:2px;transform:none;bottom:calc(var(--bh,150px) + 8px)}
@keyframes tnPop{0%{opacity:0;margin-top:6px}15%{opacity:1;margin-top:0}75%{opacity:1}100%{opacity:0;margin-top:-18px}}
.tn-ctl{position:absolute;left:0;right:0;bottom:0;height:0;pointer-events:none}
.tn-stick{position:absolute;left:14px;bottom:14px;width:var(--sk,132px);height:var(--sk,132px);border-radius:50%;background:rgba(255,255,255,.22);border:2px solid rgba(255,255,255,.55);pointer-events:none}
.tn-stick i{position:absolute;left:50%;top:50%;width:46%;height:46%;margin:-23% 0 0 -23%;border-radius:50%;background:rgba(255,255,255,.85);box-shadow:0 2px 6px rgba(0,0,0,.25)}
.tn-pad,.tn-rpad{position:absolute;top:var(--padTop,64px);bottom:0;width:50%;pointer-events:auto;touch-action:none}
.tn-pad{left:0}
.tn-rpad{right:0}
.tn-btns.idle{opacity:.55}
.tn-btns.moved{right:auto;bottom:auto}
.tn-btns{position:absolute;right:12px;bottom:14px;width:var(--bw,190px);height:var(--bh,150px);pointer-events:none}
.tn-hit,.tn-skill{position:absolute;border:0;padding:0;border-radius:50%;font:900 17px ${FONT};white-space:nowrap;pointer-events:auto;cursor:pointer;display:flex;align-items:center;justify-content:center;flex-direction:column;line-height:1;touch-action:none;-webkit-tap-highlight-color:transparent}
.tn-hit{right:0;bottom:0;width:var(--hb,92px);height:var(--hb,92px);background:radial-gradient(circle at 36% 28%,#8fe08a,#3fae55 52%,#24803c);color:#fff;border:4px solid #fff7e0;box-shadow:0 5px 0 #1d6a31,0 8px 14px rgba(0,0,0,.28);text-shadow:0 2px 0 rgba(0,0,0,.28)}
.tn-hit svg{width:52%;height:52%;margin-bottom:1px;filter:drop-shadow(0 2px 0 rgba(0,0,0,.25))}
.tn-hit b{font-size:calc(var(--hb,92px) * .17)}
.tn-hit:active,.tn-hit.dn{transform:translateY(4px);box-shadow:0 1px 0 #1d6a31,0 3px 6px rgba(0,0,0,.25)}
.tn-skill{right:calc(var(--hb,92px) + 10px);bottom:calc(var(--hb,92px) * .5);width:var(--sb,70px);height:var(--sb,70px);background:conic-gradient(var(--sc,#b06cf5) calc(var(--k,0) * 1turn),rgba(255,247,224,.5) 0);padding:5px;box-shadow:0 4px 0 rgba(0,0,0,.25),0 6px 12px rgba(0,0,0,.22);overflow:visible}
.tn-skill span{display:flex;align-items:center;justify-content:center;width:100%;height:100%;border-radius:50%;background:radial-gradient(circle at 36% 28%,#3b4a6b,#1c2740);color:var(--sc,#b06cf5);transition:background .2s}
.tn-skill span svg{width:62%;height:62%}
.tn-skill em{position:absolute;right:-2px;top:calc(100% + 6px);font-style:normal;font-size:11px;font-weight:900;color:#fff;background:rgba(18,28,48,.82);border-radius:999px;padding:3px 9px;white-space:nowrap}
.tn-skill em i{font-style:normal;color:var(--sc,#b06cf5);margin-left:4px}
.tn-skill.full span{background:radial-gradient(circle at 36% 28%,#fff,var(--sc,#b06cf5) 70%);color:#fff;box-shadow:0 0 16px var(--sc,#b06cf5)}
.tn-skill.full em i,.tn-skill.armed em i{color:#ffe14a}
.tn-skill.full{animation:tnFull .7s ease-in-out infinite alternate}
@keyframes tnFull{from{box-shadow:0 4px 0 rgba(0,0,0,.25),0 0 0 0 rgba(255,180,70,0)}to{box-shadow:0 4px 0 rgba(0,0,0,.25),0 0 22px 6px rgba(255,180,70,.95)}}
.tn-skill.armed{animation:tnArm .5s ease-in-out infinite alternate}
.tn-skill.armed span{background:var(--sc,#b06cf5);color:#fff}
@keyframes tnArm{from{transform:scale(1)}to{transform:scale(1.1)}}
.tn-keys{position:absolute;left:10px;bottom:10px;padding:6px 10px;border-radius:10px;background:rgba(18,28,48,.7);color:#fff;font-size:12px;font-weight:700;white-space:nowrap;pointer-events:none}
.tn-keys b{display:inline-block;min-width:18px;padding:1px 5px;margin:0 2px;border-radius:5px;background:rgba(255,255,255,.2);text-align:center}
.tn-ov{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;background:rgba(14,22,40,.42);padding:10px;overflow:auto}
.tn-card{background:#fffaf0;border-radius:18px;padding:16px 16px 14px;width:min(420px,100%);box-shadow:0 10px 30px rgba(0,0,0,.3);text-align:center}
.tn-card h2{margin:0 0 4px;font-size:24px;font-weight:900;white-space:nowrap}
.tn-card .sub{margin:0 0 10px;font-size:13px;color:#5a6070;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.tn-row{margin:8px 0}
.tn-row>p{margin:0 0 5px;font-size:12px;font-weight:800;color:#6a6f7c;text-align:left;white-space:nowrap}
.tn-seg{display:grid;grid-auto-flow:column;grid-auto-columns:1fr;gap:5px}
.tn-seg button{height:40px;border:2px solid #e3d7c0;border-radius:12px;background:#fff;font:800 15px ${FONT};color:#1d2433;white-space:nowrap;cursor:pointer;padding:0 4px}
.tn-seg button.on{border-color:#f08a24;background:#fff1df}
.tn-seg button i{display:inline-block;width:9px;height:9px;border-radius:50%;margin-right:5px;vertical-align:1px}
.tn-desc{margin:5px 0 0;font-size:12px;color:#5a6070;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;text-align:left}
.tn-chk{display:flex;align-items:center;gap:8px;justify-content:flex-start;font-size:14px;font-weight:800;white-space:nowrap;cursor:pointer}
.tn-chk input{width:20px;height:20px;accent-color:#f08a24}
.tn-go{margin-top:12px;width:100%;height:48px;border:0;border-radius:14px;background:#f08a24;color:#fff;font:900 18px ${FONT};white-space:nowrap;cursor:pointer;box-shadow:0 3px 0 #b8620c}
.tn-go.sub{background:#fff;color:#1d2433;border:2px solid #e3d7c0;box-shadow:none;margin-top:8px;height:42px;font-size:15px}
.tn-go.alt{background:#3a72b8;box-shadow:0 3px 0 #24508a}
.tn-go.cup{background:#d23c3c;box-shadow:0 3px 0 #8e2020}
.tn-go:disabled{opacity:.6;cursor:default}
.tn-cup-n{margin:10px 0 0;font-weight:900;font-size:15px}
.tn-cup .tn-rkl{max-height:min(30vh,260px)}
.tn-lg .tn-rkl{max-height:min(30vh,260px)}
.tn-lg-when{margin:0;font-weight:800;font-size:14px;color:#1d2433;white-space:nowrap}
.tn-lg-st{margin:2px 0 0;font-weight:900;font-size:15px;color:#5a6070;white-space:nowrap}
.tn-lg-st.on{color:#d23c3c}
.tn-medal{flex:none;width:26px;height:26px;image-rendering:pixelated}
.tn.short .tn-lg .tn-rkl{max-height:min(24vh,200px)}
.tn-face{flex:none;width:26px;height:26px;border-radius:5px;overflow:hidden;background:#e3d7c0}
.tn-face canvas{display:block;width:26px;height:26px;image-rendering:pixelated}
.tn-code{margin:4px 0 8px;line-height:1.1;font:900 46px ${FONT};letter-spacing:.2em;padding-left:.2em;white-space:nowrap;color:#1d2433}
.tn-wait{margin:10px 0 0;font-size:14px;font-weight:800;color:#3a72b8;white-space:nowrap}
.tn-wait i{display:inline-block;width:8px;height:8px;border-radius:50%;background:#3a72b8;margin-right:6px;vertical-align:1px;animation:tnBlink 1s ease-in-out infinite alternate}
@keyframes tnBlink{from{opacity:.25}to{opacity:1}}
.tn-or{margin:14px 0 6px;font-size:12px;font-weight:800;color:#6a6f7c;white-space:nowrap;text-align:left}
.tn-cin{display:flex;gap:6px}
.tn *{-webkit-user-select:none;user-select:none;-webkit-touch-callout:none;-webkit-tap-highlight-color:transparent}
.tn button{touch-action:manipulation}
.tn canvas{touch-action:none}
html.tn-lock,html.tn-lock body{-webkit-user-select:none;user-select:none;-webkit-touch-callout:none;-webkit-tap-highlight-color:transparent;touch-action:manipulation;-webkit-text-size-adjust:100%;text-size-adjust:100%}
.tn .tn-cin input{-webkit-user-select:text;user-select:text;-webkit-touch-callout:default;touch-action:manipulation}
.tn-cin input{flex:1;min-width:0;height:48px;border:2px solid #e3d7c0;border-radius:14px;font:900 24px ${FONT};letter-spacing:.22em;text-align:center;text-transform:uppercase;color:#1d2433;background:#fff;padding:0 4px}
.tn-cin input:focus{outline:none;border-color:#f08a24}
.tn-cin .tn-go{width:92px;margin:0;flex:none}
.tn-err{min-height:1.3em;margin:6px 0 0;font-size:12px;font-weight:800;color:#d04a2a;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.tn-card h2.sm{font-size:20px}
.tn-rec{margin:8px 0 0;font-size:12px;color:#6a6f7c;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.tn-rec.tn-st{font-weight:700;color:#2f4a37}
.tn-rec.tn-st.none{color:#c0392b}
.tn-res{font-size:40px;font-weight:900;margin:2px 0 0;white-space:nowrap}
.tn-res.win{color:#e0582a}.tn-res.lose{color:#4f6aa8}
.tn-games{font-size:30px;font-weight:900;margin:2px 0 8px;white-space:nowrap}
.tn-stats{display:grid;grid-template-columns:repeat(3,1fr);gap:6px;margin:6px 0 4px}
.tn-stats div{background:#fff;border:2px solid #efe4cf;border-radius:12px;padding:6px 2px}
.tn-stats b{display:block;font-size:20px;font-weight:900}
.tn-stats small{font-size:11px;color:#6a6f7c;white-space:nowrap}
.tn.short .tn-card{padding:10px 14px 10px}
.tn.short .tn-card h2{font-size:20px}
.tn.short .tn-row{margin:5px 0}
.tn.short .tn-go{height:42px;margin-top:8px}
.tn.short .tn-res{font-size:30px}.tn.short .tn-games{font-size:24px;margin-bottom:4px}
.tn.short .tn-hint{top:8px}
.tn.short .tn-card .sub{display:none}
.tn.wide2 .tn-card{width:min(720px,100%)}
.tn.wide2 .tn-cols{display:grid;grid-template-columns:1fr 1fr;gap:12px;text-align:left}
`;

// ---------- 3D の部品 ----------
const MATS = {};
const lam = (c, o = {}) => (MATS[c + JSON.stringify(o)] ||= new THREE.MeshLambertMaterial({ color: c, ...o }));
function boxm(par, w, h, d, x, y, z, m, cast = true) { const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); o.position.set(x, y, z); o.castShadow = cast; o.receiveShadow = true; par.add(o); return o; }
function canvasTex(w, h, draw, rep) { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; if (rep) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(...rep); } t.anisotropy = 4; return t; }

function buildCourt(scene) {
  const g = new THREE.Group(); scene.add(g);
  // 芝（少しまだらに）
  const grass = canvasTex(128, 128, (x, w, h) => { x.fillStyle = '#79c25e'; x.fillRect(0, 0, w, h); for (let i = 0; i < 380; i++) { x.fillStyle = Math.random() < 0.5 ? '#6db354' : '#86cc69'; x.fillRect(Math.random() * w | 0, Math.random() * h | 0, 4, 4); } }, [30, 30]);
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(120, 120), new THREE.MeshLambertMaterial({ map: grass })); ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true; g.add(ground);
  // 外まわり（緑のハードコート）と、コート（青）
  const flat = (w, d, c, y, x = 0, z = 0) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d), lam(c)); m.rotation.x = -Math.PI / 2; m.position.set(x, y, z); m.receiveShadow = true; g.add(m); return m; };
  flat(19, 34, 0x3f8f72, 0.004);
  flat(10, 20, 0x3a72b8, 0.008);
  // ライン（少し浮かせた白い板）
  const W = 0.08, ly = 0.012, lm = lam(0xffffff);
  const line = (x0, z0, x1, z1) => { const w = Math.abs(x1 - x0) || W, d = Math.abs(z1 - z0) || W; const m = new THREE.Mesh(new THREE.PlaneGeometry(w + (x1 !== x0 ? W : 0), d + (z1 !== z0 ? W : 0)), lm); m.rotation.x = -Math.PI / 2; m.position.set((x0 + x1) / 2, ly, (z0 + z1) / 2); m.receiveShadow = true; g.add(m); };
  const L = COURT.halfL, S = COURT.halfW, D = 5, V = COURT.svc;
  for (const s of [1, -1]) { line(-D, s * L, D, s * L); line(s * D, -L, s * D, L); line(s * S, -L, s * S, L); line(-S, s * V, S, s * V); line(0, s * L, 0, s * (L - 0.3)); }
  line(0, -V, 0, V);
  // ネット：ポスト・網（まん中が少し下がる）・上の白いテープ・まん中のベルト
  const net = new THREE.Group(); g.add(net);
  for (const s of [1, -1]) { const p = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.07, COURT.postH + 0.04, 12), lam(0x24493a)); p.position.set(s * (COURT.postX + 0.05), (COURT.postH + 0.04) / 2, 0); p.castShadow = true; net.add(p); const cap = new THREE.Mesh(new THREE.SphereGeometry(0.075, 10, 8), lam(0x24493a)); cap.position.set(s * (COURT.postX + 0.05), COURT.postH + 0.05, 0); net.add(cap); }
  const meshTex = canvasTex(64, 64, (x, w, h) => { x.clearRect(0, 0, w, h); x.strokeStyle = 'rgba(25,30,30,0.85)'; x.lineWidth = 3; for (let i = 0; i <= w; i += 16) { x.beginPath(); x.moveTo(i, 0); x.lineTo(i, h); x.stroke(); x.beginPath(); x.moveTo(0, i); x.lineTo(w, i); x.stroke(); } }, [60, 6]);
  const NX = 40, ng = new THREE.PlaneGeometry(COURT.postX * 2, 1, NX, 1), pos = ng.attributes.position;
  for (let i = 0; i < pos.count; i++) { const x = pos.getX(i), top = pos.getY(i) > 0; pos.setY(i, top ? netHeightAt(x) - 0.04 : 0.06); }
  ng.computeVertexNormals();
  const netMesh = new THREE.Mesh(ng, new THREE.MeshLambertMaterial({ map: meshTex, transparent: true, alphaTest: 0.35, side: THREE.DoubleSide }));
  netMesh.castShadow = true; net.add(netMesh);
  const tapePts = []; for (let i = 0; i <= NX; i++) { const x = -COURT.postX + (i / NX) * COURT.postX * 2; tapePts.push(new THREE.Vector3(x, netHeightAt(x) - 0.02, 0)); }
  const tape = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(tapePts), 40, 0.035, 6), lam(0xffffff)); tape.castShadow = true; net.add(tape);
  boxm(net, 0.06, COURT.netH - 0.06, 0.03, 0, (COURT.netH - 0.06) / 2 + 0.02, 0, lam(0xffffff));
  // 金網（うしろと横）
  const fenceTex = canvasTex(64, 64, (x, w, h) => { x.clearRect(0, 0, w, h); x.strokeStyle = 'rgba(40,80,60,0.9)'; x.lineWidth = 3; x.beginPath(); x.moveTo(0, 0); x.lineTo(w, h); x.moveTo(w, 0); x.lineTo(0, h); x.stroke(); }, [1, 1]);
  const fence = (len, h, x, z, ry) => { const t = fenceTex.clone(); t.needsUpdate = true; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(len / 0.5, h / 0.5); const m = new THREE.Mesh(new THREE.PlaneGeometry(len, h), new THREE.MeshLambertMaterial({ map: t, transparent: true, alphaTest: 0.3, side: THREE.DoubleSide })); m.position.set(x, h / 2, z); m.rotation.y = ry; g.add(m); boxm(g, ry ? 0.08 : len, 0.08, ry ? len : 0.08, x, h, z, lam(0x2c5a44), false); for (let i = 0; i <= Math.round(len / 3); i++) { const u = -len / 2 + (i / Math.round(len / 3)) * len; boxm(g, 0.1, h, 0.1, ry ? x : x + u, h / 2, ry ? z + u : z, lam(0x2c5a44)); } };
  fence(19, 2.6, 0, -17, 0); fence(19, 2.6, 0, 17, 0); fence(34, 1.1, -9.5, 0, Math.PI / 2); fence(34, 1.1, 9.5, 0, Math.PI / 2);
  // 審判の高いいす・ベンチ
  const chair = new THREE.Group(); chair.position.set(-6.4, 0, 0); g.add(chair);
  const wd = lam(0xb98552), wdd = lam(0x8a5d33);
  for (const [x, z] of [[-0.35, -0.35], [0.35, -0.35], [-0.35, 0.35], [0.35, 0.35]]) boxm(chair, 0.1, 1.8, 0.1, x, 0.9, z, wdd);
  boxm(chair, 0.9, 0.1, 0.9, 0, 1.8, 0, wd); boxm(chair, 0.1, 0.7, 0.9, -0.42, 2.2, 0, wd); for (let i = 0; i < 4; i++) boxm(chair, 0.6, 0.06, 0.08, 0.15, 0.3 + i * 0.4, 0.4, wdd);
  for (const z of [-2.2, 2.2]) { const b = new THREE.Group(); b.position.set(-7.4, 0, z); g.add(b); boxm(b, 0.6, 0.08, 1.8, 0, 0.5, 0, wd); boxm(b, 0.08, 0.5, 1.8, -0.28, 0.8, 0, wd); for (const zz of [-0.75, 0.75]) boxm(b, 0.5, 0.5, 0.08, 0, 0.25, zz, wdd); }
  // まわりの木（幹と、段になった葉。外から見える所だけ）
  const leaf = [lam(0x4f9a3c), lam(0x5fae46), lam(0x438a33)], trunk = lam(0x7a5230);
  const trees = [[-12, -8], [-13, 3], [-12.5, 12], [12, -10], [13, 0], [12.5, 9], [-6, -21], [4, -22], [10, -20], [-9, 21], [6, 22]];
  trees.forEach(([x, z], i) => { const t = new THREE.Group(); t.position.set(x, 0, z); g.add(t); const s = 0.9 + (i % 3) * 0.15; boxm(t, 0.5 * s, 2.2 * s, 0.5 * s, 0, 1.1 * s, 0, trunk); boxm(t, 2.6 * s, 1.3 * s, 2.6 * s, 0, 2.7 * s, 0, leaf[i % 3]); boxm(t, 1.8 * s, 1.0 * s, 1.8 * s, 0, 3.75 * s, 0, leaf[(i + 1) % 3]); boxm(t, 0.9 * s, 0.6 * s, 0.9 * s, 0, 4.5 * s, 0, leaf[(i + 2) % 3]); });
  return { netMesh, net };
}

// ボタンの絵（ラケット・特技 4 種）
const SV = (b) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">${b}</svg>`;
const ICON = {
  racket: SV('<ellipse cx="13.5" cy="8.5" rx="6" ry="6.6" transform="rotate(35 13.5 8.5)"/><path d="M10.6 5.2l6 6.6M9.6 8.6l4.3 4.6M13.2 3.6l4.6 5" stroke-width="1.2"/><path d="M9.6 13.4L4 20.5" stroke-width="3.4"/><circle cx="20.3" cy="18.6" r="2.2" fill="#e8f86a" stroke="#e8f86a"/>'),
  // スマッシュ：ラケットの上に稲妻（白い縁・影で浮かせる）
  smash: SV('<g opacity=".55" stroke-width="1.8"><ellipse cx="9" cy="14.5" rx="4.6" ry="5.2" transform="rotate(35 9 14.5)"/><path d="M6.3 18.6L2.6 22.3" stroke-width="2.8"/></g><path d="M16 1.6L9.6 11h4.6l-1.4 7.4L20.6 8h-4.8z" fill="#000" opacity=".3" stroke="none" transform="translate(.8 1.2)"/><path d="M16 1.6L9.6 11h4.6l-1.4 7.4L20.6 8h-4.8z" fill="currentColor" stroke="#fff" stroke-width="1.1"/><path d="M15.2 3.6l-3.4 5.2" stroke="#fff" stroke-width="1" opacity=".8"/>'),
  big: SV('<path d="M8 3H5a2 2 0 0 0-2 2v3"/><path d="M21 8V5a2 2 0 0 0-2-2h-3"/><path d="M3 16v3a2 2 0 0 0 2 2h3"/><path d="M16 21h3a2 2 0 0 0 2-2v-3"/>'),
  small: SV('<path d="M8 3v3a2 2 0 0 1-2 2H3"/><path d="M21 8h-3a2 2 0 0 1-2-2V3"/><path d="M3 16h3a2 2 0 0 1 2 2v3"/><path d="M16 21v-3a2 2 0 0 1 2-2h3"/>'),
  lob: SV('<path d="M3 20C6 4 18 4 21 20" stroke-dasharray="2.6 2.6"/><circle cx="12" cy="6.2" r="2.6" fill="currentColor"/>'),
  drop: SV('<path d="M3 5c8 0 12 4 13 13" stroke-dasharray="2.6 2.6"/><circle cx="16.4" cy="18.6" r="2.6" fill="currentColor"/><path d="M8 21h13" stroke-width="1.6"/>'),
  spin: SV('<path d="M19.5 12a7.5 7.5 0 1 1-2.2-5.3"/><path d="M19.8 3.5v4.2h-4.2"/><circle cx="12" cy="12" r="2.6" fill="currentColor"/>'),
};

// ラケット：ドットの楕円フレーム＋網目のガット＋グリップテープ。持つ所（原点）は握りの中ほど。
// 柄は手首で少し前へ起こす（tilt）。面の向き（打つ向き）は +x（tilt は面の中で回すので向きは変わらない）
// 立体感：面ごとに明るさを変える（上・光の側は明るく、下・内側は暗く）。枠は表裏に一段のふち・外側に溝・内側は暗い。ガットは枠より奥で網目に影
function makeRacket(color) {
  const r = new THREE.Group();
  const C0 = new THREE.Color(color), W = new THREE.Color(0xffffff);
  const px = (w, h, draw) => { const t = canvasTex(w, h, draw); t.magFilter = THREE.NearestFilter; t.minFilter = THREE.NearestFilter; t.generateMipmaps = false; return t; };
  const mat = (c, k, map) => new THREE.MeshLambertMaterial({ color: (k >= 1 ? c.clone().lerp(W, k - 1) : c.clone().multiplyScalar(k)), map: map || null });
  // 箱の 6 面（+x, -x, +y, -y, +z, -z）の明るさ
  const shade = (c, k, map) => k.map((v, i) => mat(c, v, map && map[i]));
  // 枠の外側の面：まん中に溝（暗い線）、上下のふちは明るい
  const groove = px(4, 8, (x, w, h) => { x.fillStyle = '#fff'; x.fillRect(0, 0, w, h); x.fillStyle = '#d8d8d8'; x.fillRect(0, 1, w, 2); x.fillRect(0, 5, w, 2); x.fillStyle = '#5a5a5a'; x.fillRect(0, 3, w, 2); x.fillStyle = '#ffffff'; x.fillRect(0, 0, w, 1); x.fillStyle = '#9a9a9a'; x.fillRect(0, 7, w, 1); });
  // 枠の表・裏：外のふちが明るく、内へ向かって暗く
  const faceT = px(4, 8, (x, w, h) => { const c = ['#ffffff', '#f0f0f0', '#e2e2e2', '#d4d4d4', '#c8c8c8', '#bcbcbc', '#a8a8a8', '#8c8c8c']; c.forEach((v, j) => { x.fillStyle = v; x.fillRect(0, h - 1 - j, w, 1); }); });
  const fOuter = shade(C0, [0.9, 0.9, 0.55, 1.12, 1, 0.8], [null, null, null, groove, faceT, faceT]);
  const fRim = shade(C0, [1.15, 1.15, 0.9, 1.25, 1.22, 1.05]);
  const fRimL = shade(C0, [1.45, 1.45, 1.2, 1.5, 1.5, 1.3]);
  const fIn = shade(C0, [0.5, 0.5, 0.42, 0.5, 0.55, 0.48]);
  const fShaft = shade(C0, [1.2, 0.62, 1.3, 0.5, 1.02, 0.78]);
  const fBevel = shade(C0, [1.45, 1.1, 1.5, 0.9, 1.4, 1.2]);
  const tapeTex = px(8, 8, (x, w, h) => { x.fillStyle = '#ffffff'; x.fillRect(0, 0, w, h); x.fillStyle = '#e6e2d6'; x.fillRect(0, 4, w, 3); x.fillStyle = '#a49c88'; x.fillRect(0, 7, w, 1); x.fillStyle = '#fffdf6'; x.fillRect(0, 0, w, 1); x.fillStyle = '#c9c1ac'; x.fillRect(1, 2, 2, 1); x.fillRect(5, 5, 2, 1); });
  const TP = new THREE.Color(0xf4efe2), fTape = shade(TP, [1, 0.8, 1.05, 0.55, 0.95, 0.72], Array(6).fill(tapeTex)), fCore = shade(new THREE.Color(0x8a8270), [1, 0.8, 1, 0.6, 1, 0.8]);
  const CAP = new THREE.Color(0x353a44), fCap = shade(CAP, [1.3, 0.75, 1.6, 0.6, 1.2, 0.8]), fCapL = shade(CAP, [1.7, 1.1, 1.9, 0.9, 1.6, 1.2]);
  const gut = new THREE.MeshLambertMaterial({ map: px(48, 60, (x, w, h) => {
    x.clearRect(0, 0, w, h);
    for (let i = 2; i < w; i += 4) { x.fillStyle = '#6c6a60'; x.fillRect(i + 1, 0, 1, h); }
    for (let j = 2; j < h; j += 4) { x.fillStyle = '#6c6a60'; x.fillRect(0, j + 1, w, 1); }
    for (let i = 2; i < w; i += 4) { x.fillStyle = '#fbfaf0'; x.fillRect(i, 0, 1, h); }
    for (let j = 2; j < h; j += 4) { x.fillStyle = '#e9e6d6'; x.fillRect(0, j, w, 1); for (let i = 2; i < w; i += 8) { x.fillStyle = '#fffff8'; x.fillRect(i + ((j / 4) % 2 ? 4 : 0), j, 1, 1); } }
    x.fillStyle = '#d8402e'; x.fillRect(w / 2 - 8, h / 2 - 2, 16, 1);
    x.globalCompositeOperation = 'destination-in'; x.fillStyle = '#000'; x.beginPath(); x.ellipse(w / 2, h / 2, w / 2, h / 2, 0, 0, Math.PI * 2); x.fill();
    x.globalCompositeOperation = 'source-atop'; x.strokeStyle = 'rgba(40,36,30,0.85)'; x.lineWidth = 5; x.beginPath(); x.ellipse(w / 2, h / 2 + 1, w / 2, h / 2, 0, 0, Math.PI * 2); x.stroke();
  }), transparent: true, alphaTest: 0.5, side: THREE.DoubleSide });
  const tilt = new THREE.Group(); tilt.rotation.x = -0.95; r.add(tilt);
  const inner = new THREE.Group(); inner.rotation.y = Math.PI / 2; tilt.add(inner); // 面は inner の xy（法線 inner z ＝ r の x）
  const B = (w, h, d, x, y, z, m, rz = 0) => { const o = boxm(inner, w, h, d, x, y, z, m); o.rotation.z = rz; return o; };
  // 握り：芯の上にテープを少しずつ傾けて重ね巻き（段々）
  B(0.054, 0.3, 0.054, 0, -0.02, 0, fCore);
  for (let i = 0; i < 7; i++) B(0.066, 0.046, 0.066, 0, 0.11 - i * 0.04, 0, fTape, (i % 2 ? 1 : -1) * 0.07);
  // おしりのキャップ（2 段で出っぱる）
  B(0.084, 0.03, 0.084, 0, 0.145, 0, fCap); B(0.064, 0.022, 0.064, 0, 0.17, 0, fCapL);
  // えり（2 段）
  B(0.074, 0.03, 0.074, 0, -0.18, 0, fCap); B(0.064, 0.03, 0.064, 0, -0.205, 0, fShaft);
  // のど（Y）：芯＋光の当たる面取り（細い明るい角）
  // シャフト（中心線 x=0）→ 二股に分かれて枠の下の左右へ。先は枠の管の中まで入れて、すき間を作らない。間は三角の「のどの穴」
  const HC = -0.695, AX = 0.2, AY = 0.255, FY = -0.265, JX = 0.133, JY = HC + AY * Math.sqrt(1 - (JX / AX) ** 2);
  B(0.052, 0.08, 0.046, 0, -0.235, 0, fShaft);
  for (const zz of [1, -1]) B(0.012, 0.075, 0.012, 0, -0.235, zz * 0.022, fBevel);
  for (const sd of [1, -1]) {
    const x0 = sd * 0.012, y0 = FY, x1 = sd * JX, y1 = JY, L = Math.hypot(x1 - x0, y1 - y0), rz = Math.atan2(y1 - y0, x1 - x0) - Math.PI / 2;
    const ux = (x1 - x0) / L, uy = (y1 - y0) / L, ext = 0.018; // 根元はシャフトの中から、先は枠の管の中まで
    const cx = (x0 + x1) / 2 + ux * ext / 2 - ux * 0.01, cy = (y0 + y1) / 2 + uy * ext / 2 - uy * 0.01, LL = L + ext + 0.02;
    B(0.036, LL, 0.044, cx, cy, 0, fShaft, rz);
    for (const zz of [1, -1]) B(0.012, LL - 0.03, 0.012, cx, cy, zz * 0.022, fBevel, rz);
  }
  // 楕円の枠：外の本体（溝つき）＋表裏のふち（一段出す）＋内側の暗い縁
  const hc = HC, ax = AX, ay = AY, N = 40;
  const P = (t, k = 1) => [Math.sin(t) * ax * k, hc - Math.cos(t) * ay * k];
  for (let i = 0; i < N; i++) {
    const t0 = (i / N) * Math.PI * 2, t1 = ((i + 1) / N) * Math.PI * 2, tm = (t0 + t1) / 2;
    const seg = (k, h, d, z, m) => { const [x0, y0] = P(t0, k), [x1, y1] = P(t1, k), [xm, ym] = P(tm, k); const L = Math.hypot(x1 - x0, y1 - y0) + 0.012; return B(L, h, d, xm, ym, z, m, Math.atan2(y1 - y0, x1 - x0)); };
    seg(1, 0.04, 0.05, 0, fOuter);
    const rim = i % 8 === 0 ? fRimL : fRim;
    for (const zz of [1, -1]) seg(1.03, 0.022, 0.012, zz * 0.029, rim);
    seg(0.9, 0.018, 0.034, 0, fIn);
  }
  // ガット：枠より一段奥（表裏 2 枚を少しずらして網目に厚み）
  for (const zz of [0.004, -0.004]) { const face = new THREE.Mesh(new THREE.PlaneGeometry(ax * 2 * 0.86, ay * 2 * 0.88), gut); face.position.set(0, hc, zz); inner.add(face); }
  const head = new THREE.Object3D(); head.position.y = hc; inner.add(head); r.userData.head = head;
  r.traverse((o) => { if (o.isMesh) o.castShadow = true; });
  return r;
}

// 球（黄緑に白い曲線）
function makeBall() {
  const tex = canvasTex(128, 64, (x, w, h) => { x.fillStyle = '#d4ee3a'; x.fillRect(0, 0, w, h); for (let i = 0; i < 200; i++) { x.fillStyle = 'rgba(255,255,200,0.25)'; x.fillRect(Math.random() * w, Math.random() * h, 2, 2); } x.strokeStyle = '#ffffff'; x.lineWidth = 4; x.beginPath(); for (let i = 0; i <= w; i++) { const y = h / 2 + Math.sin(i / w * Math.PI * 4) * h * 0.28; i ? x.lineTo(i, y) : x.moveTo(i, y); } x.stroke(); });
  const m = new THREE.Mesh(new THREE.SphereGeometry(COURT.ballR, 20, 14), new THREE.MeshLambertMaterial({ map: tex, emissive: 0x2a3300 }));
  m.castShadow = false; return m;
}

// ---------- 村人の動き（走る・構える・振る） ----------
const SHOULDER_Y = 1.5;
function poseFor(V, p, M, t, dt, phAt = null) {
  const ch = V.ch, P = ch.userData.parts, R = V.racket;
  const sw = p.swing;
  ch.position.set(p.x, 0, p.z); ch.rotation.y = p.yaw;
  P.rarm.rotation.order = 'YXZ'; P.larm.rotation.order = 'YXZ';
  R.rotation.set(0, 0, 0);
  if (sw) {
    animate(ch, 'idle', t);
    const ph = phAt != null ? phAt : (M.t - sw.t0) / SWING.dur;
    const pc = sw.hit ? sw.contact : 0.5, s = ph - pc;
    // 当たる時に球がある所（当たる前は道すじの予想・当たったら本当の所）。村人から見た向き・高さ
    const tgt = V.contact || V.aimPt;
    let A = sw.hand === 'back' ? 0.95 : -1.2, by = 1.1;
    if (tgt) { const dx = tgt.x - p.x, dz = tgt.z - p.z, c = Math.cos(-p.yaw), sn = Math.sin(-p.yaw); const lx = dx * c + dz * sn, lz = -dx * sn + dz * c; A = Math.atan2(lx, lz); by = tgt.y; if (sw.hand === 'fore') A = clamp(A, -2.2, 0.3); else if (sw.hand === 'back') A = clamp(A, -0.2, 2.2); }
    const crouch = clamp((1.0 - by) * 0.28, 0, 0.14);
    if (sw.hand === 'over') {
      const rx = -2.75 + s * 4.4; // 頭のうしろ → 上 → 前下
      P.rarm.rotation.set(clamp(rx, -3.75, -0.7), -0.18, 0);
      R.rotation.y = Math.PI / 2;
      R.rotation.x = s < 0 ? clamp(-s * 3.2, 0, 1.25) : 0; // 振りかぶる時はラケットを背中側へたおす（ひじを曲げた形）
      P.larm.rotation.set(s < -0.05 ? -2.6 : clamp(-2.6 + (s + 0.05) * 6, -2.6, -0.3), 0, 0.15);
      P.body.rotation.x = clamp(s * 0.7, -0.25, 0.35);
      P.body.rotation.y = clamp(-0.5 + s * 2.2, -0.6, 0.6);
    } else {
      const fore = sw.hand !== 'back', K = 5.6;
      const Aw = fore ? A + s * K : A - s * K;
      const pref = fore ? -0.95 : 0.3;
      const th = clamp(Aw - pref, fore ? -1.1 : -0.5, fore ? 1.25 : 1.9);
      const phi = clamp(Aw - th, -2.3, 0.45);
      const e = Math.asin(clamp((SHOULDER_Y - crouch - by) / 1.25, -0.5, 0.92));
      P.body.rotation.y = th;
      P.rarm.rotation.set(-(Math.PI / 2 - e), phi, 0);
      if (fore) P.larm.rotation.set(-0.9, 0, 0.45);
      else P.larm.rotation.set(-(Math.PI / 2 - e) + 0.15, phi - 0.55, 0);
      P.body.rotation.x = 0.1;
    }
    legs(P, crouch, 0.25);
    if (sw.jump) { const j = Math.sin(clamp((ph + 0.1) / 1.05, 0, 1) * Math.PI); ch.position.y = j * 0.55; P.rleg.rotation.x = -0.35 * j; P.lleg.rotation.x = 0.55 * j; P.body.position.y = 0; } // 跳んで打つ（ひざを曲げる）
    // 当たる所へ少し踏みこむ（ラケットの面が球に届くように。当たる前後だけ）
    const w = Math.max(0, 1 - Math.abs(s) / 0.32);
    if (V.lean && w > 0) { ch.position.x += V.lean.x * w; ch.position.z += V.lean.z * w; }
  } else if (M.phase === 'serve' && M.toss && p.side === M.score.server) {
    animate(ch, 'idle', t);
    const k = clamp((M.ball.p.y - 1.35) / 1.4, 0, 1);
    P.larm.rotation.set(-1.2 - 1.6 * k, -0.45 * (1 - k), 0.1);
    P.rarm.rotation.set(-1.5 - 1.8 * k, -0.25, 0); R.rotation.y = Math.PI / 2;
    P.body.rotation.x = -0.12 * k; P.body.rotation.y = -0.45 * k;
    legs(P, 0.06 * k, 0.2);
  } else if (M.phase === 'serve' && M.held && p.side === M.score.server) {
    animate(ch, 'idle', t);
    P.larm.rotation.set(-1.0, -0.45, 0); // 球を体の前（ラケット側）に持つ
    P.rarm.rotation.set(-0.7, 0.25, 0);
    legs(P, 0.02, 0.15);
  } else if (p.run > 0.04) {
    V.runT += dt * (1.2 + p.run * 1.6);
    animate(ch, 'walk', V.runT);
    P.rleg.rotation.x *= 1.25; P.lleg.rotation.x *= 1.25;
    P.body.rotation.x = 0.12 * p.run;
    P.rarm.rotation.set(-0.75 + P.lleg.rotation.x * 0.3, 0.15, 0);
    P.larm.rotation.x *= 1.1;
    // 走る時は少し上下に（足が地面にめりこまない）
    P.body.position.y = Math.abs(Math.sin(V.runT * 6.2)) * 0.05;
  } else {
    animate(ch, 'idle', t);
    // 構え：ひざを少し曲げて、ラケットを体の前に。相手が打った時は小さく跳ぶ（スプリットステップ）
    const hop = V.hopAt != null ? Math.max(0, Math.sin(clamp((t - V.hopAt) / 0.28, 0, 1) * Math.PI)) * 0.12 : 0;
    P.rarm.rotation.set(-0.95, 0.42, 0); R.rotation.x = -0.25;
    P.larm.rotation.set(-0.85, -0.42, 0);
    P.body.rotation.x = 0.12;
    legs(P, 0.07, 0.2);
    P.body.position.y += hop;
  }
}
// 体を下げた分だけ脚を前後に開く（足が地面に入らない）
function legs(P, crouch, spread) {
  const LL = 0.75, a = Math.max(Math.acos(clamp(1 - crouch / LL, -1, 1)), spread * 0.5);
  P.rleg.rotation.x = a; P.lleg.rotation.x = -a;
  P.body.position.y = -(LL - LL * Math.cos(a)) + 0.0;
}

// ---------- 開く ----------
// staff：管理者だけの物（右上のつなぎ方の 1 行）を出すか。net：友だちとの対戦。受け口へ送る関数 (path, body) → Promise<json>、手元の確かめは 'local'。null ならコンピューターとだけ
// cup：テニス大会の申し込みを出すか（12/13 は管理者だけでテスト。config の tnCup.on でみんなに）
// lg：テニス大会（土日のポイント制）をみんなに出すか（config の tnLeague.on。false の間は管理者だけ）
// start：'lg' なら、はじめから「テニス大会」の画面（ホームの入口 play?tab=tennis&tn=lg。12/19）
export function openTennis({ host, me = null, standalone = false, net = null, staff = false, cup = false, lg = false, lgHide = false, start = '' } = {}) { // lgHide（12/27 本人「一旦なくして」）：大会のボタンを管理者にも出さない
  const post = net === 'local' ? localPost() : typeof net === 'function' ? net : null;
  if (!document.getElementById('tn-css')) { const st = document.createElement('style'); st.id = 'tn-css'; st.textContent = CSS; document.head.append(st); }
  const root = document.createElement('div'); root.className = 'tn'; host.innerHTML = ''; host.append(root);
  // ズームさせない：viewport を拡大なしに（閉じたら元へ）。iOS Safari は viewport を見ないので、2 本指・ジェスチャー・すばやい 2 回目のタップも止める（入力欄だけは文字を打てるまま）
  const vpMeta = document.querySelector('meta[name="viewport"]'), vpOld = vpMeta ? vpMeta.getAttribute('content') : null;
  if (vpMeta && !/user-scalable=no/.test(vpOld || '')) vpMeta.setAttribute('content', (vpOld ? vpOld + ', ' : '') + 'maximum-scale=1, user-scalable=no');
  document.documentElement.classList.add('tn-lock');
  const isField = (el) => !!(el && el.closest && el.closest('input, textarea, [contenteditable="true"]'));
  let lastTouchEnd = 0;
  const noZoom = {
    gesture: (e) => e.preventDefault(),
    touchend: (e) => { const now = Date.now(); if (now - lastTouchEnd < 300 && !isField(e.target)) e.preventDefault(); lastTouchEnd = now; },
    touchmove: (e) => { if (e.touches && e.touches.length > 1) e.preventDefault(); },
    dblclick: (e) => { if (!isField(e.target)) e.preventDefault(); },
    selectstart: (e) => { if (!isField(e.target) && root.contains(e.target)) e.preventDefault(); },
  };
  for (const g of ['gesturestart', 'gesturechange', 'gestureend']) document.addEventListener(g, noZoom.gesture, { passive: false });
  document.addEventListener('touchend', noZoom.touchend, { passive: false });
  document.addEventListener('touchmove', noZoom.touchmove, { passive: false });
  document.addEventListener('dblclick', noZoom.dblclick, { passive: false });
  document.addEventListener('selectstart', noZoom.selectstart);
  const unZoomLock = () => {
    for (const g of ['gesturestart', 'gesturechange', 'gestureend']) document.removeEventListener(g, noZoom.gesture);
    document.removeEventListener('touchend', noZoom.touchend); document.removeEventListener('touchmove', noZoom.touchmove);
    document.removeEventListener('dblclick', noZoom.dblclick); document.removeEventListener('selectstart', noZoom.selectstart);
    document.documentElement.classList.remove('tn-lock'); if (vpMeta && vpOld != null) vpMeta.setAttribute('content', vpOld);
  };
  const touch = matchMedia('(pointer: coarse)').matches || 'ontouchstart' in window;
  const meV = me || { display: 'あなた', skin: 7 };
  const myName = String(meV.display || 'あなた').slice(0, 10);
  const pref = lsGet('tennis.pref', { level: 'normal', skill: 'spin', assist: true });

  // 3D
  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 1.75));
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  root.append(renderer.domElement);
  const scene = new THREE.Scene(); scene.background = new THREE.Color(0x9fd3f2); scene.fog = new THREE.Fog(0x9fd3f2, 45, 90);
  scene.add(new THREE.HemisphereLight(0xffffff, 0x7fa060, 0.95));
  const sun = new THREE.DirectionalLight(0xfff4e0, 1.55); sun.position.set(7, 16, 9); sun.castShadow = true;
  Object.assign(sun.shadow.camera, { left: -13, right: 13, top: 18, bottom: -18, near: 1, far: 50 }); sun.shadow.mapSize.set(1024, 1024); sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.02;
  scene.add(sun);
  const camera = new THREE.PerspectiveCamera(45, 1, 0.1, 160);
  const court = buildCourt(scene);

  // 村人（自分と相手）
  const mkV = (v, color) => {
    const ch = makeCharacter(skinSrc(v), { scale: 1, slim: skinSlim(v), chibi: chibiOf(v), oneHand: true });
    if (v && v.profile && v.profile.color) setAccent(ch, v.profile.color);
    ch.traverse((o) => { if (o.isMesh) o.castShadow = true; });
    const racket = makeRacket(color); ch.userData.parts.hand.add(racket);
    scene.add(ch);
    return { ch, racket, runT: 0, hopAt: null, contact: null, aimPt: null, lean: null };
  };
  const npcV = { display: 'コーチ', skin: NPC_SKIN };
  const VS = [mkV(meV, 0xe0402a), mkV(npcV, 0x2a62d8)];

  // 球・影・落ちる所の印・軌跡
  const ball = makeBall(); scene.add(ball);
  const shadow = new THREE.Mesh(new THREE.CircleGeometry(COURT.ballR * 1.3, 18), new THREE.MeshBasicMaterial({ color: 0x0b1a10, transparent: true, opacity: 0.4, depthWrite: false }));
  shadow.rotation.x = -Math.PI / 2; shadow.position.y = 0.016; scene.add(shadow);
  const mark = new THREE.Group(); scene.add(mark);
  const markRing = new THREE.Mesh(new THREE.RingGeometry(0.24, 0.32, 32), new THREE.MeshBasicMaterial({ color: 0xffe14a, transparent: true, opacity: 0.9, depthWrite: false }));
  const markDot = new THREE.Mesh(new THREE.CircleGeometry(0.09, 16), new THREE.MeshBasicMaterial({ color: 0xffe14a, transparent: true, opacity: 0.9, depthWrite: false }));
  const markX = new THREE.Group(); for (const r of [Math.PI / 4, -Math.PI / 4]) { const b = new THREE.Mesh(new THREE.PlaneGeometry(0.5, 0.08), new THREE.MeshBasicMaterial({ color: 0xff4a3a, transparent: true, opacity: 0.95, depthWrite: false })); b.rotation.z = r; markX.add(b); }
  for (const o of [markRing, markDot, markX]) { o.rotation.x = -Math.PI / 2; o.position.y = 0.02; o.renderOrder = 3; mark.add(o); }
  markX.rotation.set(-Math.PI / 2, 0, 0);
  mark.visible = false;
  // 軌跡（カメラに向けた帯。古い所ほど細く・うすく）
  const TN = 28, trailPts = [], tGeo = new THREE.BufferGeometry();
  tGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(TN * 2 * 3), 3));
  tGeo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(TN * 2 * 3), 3));
  { const idx = []; for (let i = 0; i < TN - 1; i++) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); } tGeo.setIndex(idx); }
  const trail = new THREE.Mesh(tGeo, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
  trail.frustumCulled = false; trail.renderOrder = 4; scene.add(trail);
  let trailCol = new THREE.Color(0xffffff), trailW = 1, trailK = 0.35;
  // 衝撃の輪（打った所・はねた所）
  const rings = [];
  let curT = 0; // 今のコマの時刻（輪・粒の始まり）
  const ringGeo = new THREE.RingGeometry(0.82, 1, 48);
  function burst(pos, { color = 0xffffff, size = 1.2, life = 0.35, flat = false, op = 0.9 } = {}) {
    const m = new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({ color, transparent: true, opacity: op, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }));
    m.position.copy(pos); if (flat) { m.rotation.x = -Math.PI / 2; m.position.y = 0.03; }
    m.renderOrder = 5; scene.add(m); rings.push({ m, t0: curT, life, size, flat, op });
  }
  // 光の粒（強い球・ジャスト）
  const sparkGeo = new THREE.BoxGeometry(0.06, 0.06, 0.06), sparks = [];
  function spark(pos, color, n = 10, sp = 3) { for (let i = 0; i < n; i++) { const m = new THREE.Mesh(sparkGeo, new THREE.MeshBasicMaterial({ color, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false })); m.position.copy(pos); const a = Math.random() * Math.PI * 2, u = Math.random() * 2 - 1; const v = new THREE.Vector3(Math.cos(a) * Math.sqrt(1 - u * u), Math.abs(u) * 0.8 + 0.3, Math.sin(a) * Math.sqrt(1 - u * u)).multiplyScalar(sp * (0.5 + Math.random() * 0.6)); scene.add(m); sparks.push({ m, v, t0: curT }); } }

  // ひっさつスマッシュの魔法陣（足もとに広がって回る・打った所にも小さく）。二重の輪・ルーン文字の帯・六芒星・小さな円
  const mcTex = canvasTex(256, 256, (g, w) => {
    const c = w / 2; g.strokeStyle = '#fff'; g.fillStyle = '#fff'; g.lineCap = 'round';
    const ring = (r, lw) => { g.lineWidth = lw; g.beginPath(); g.arc(c, c, r, 0, Math.PI * 2); g.stroke(); };
    ring(122, 5); ring(110, 2); ring(78, 3); ring(70, 1.5);
    for (let i = 0; i < 24; i++) { // ルーンの帯（手書き風の短い線）
      const a = (i / 24) * Math.PI * 2, x = c + Math.cos(a) * 94, y = c + Math.sin(a) * 94;
      g.save(); g.translate(x, y); g.rotate(a + Math.PI / 2); g.lineWidth = 2.4; g.beginPath();
      const k = i % 4; if (k === 0) { g.moveTo(-5, 7); g.lineTo(0, -7); g.lineTo(5, 7); g.moveTo(-3, 1); g.lineTo(3, 1); } else if (k === 1) { g.moveTo(-4, -7); g.lineTo(-4, 7); g.moveTo(-4, -2); g.quadraticCurveTo(6, -6, -4, 2); } else if (k === 2) { g.moveTo(0, -7); g.lineTo(0, 7); g.moveTo(-5, -3); g.lineTo(5, 3); } else { g.arc(0, 0, 5, 0.3, Math.PI * 1.7); g.moveTo(0, -7); g.lineTo(0, 7); }
      g.stroke(); g.restore();
    }
    g.lineWidth = 3; for (const off of [0, Math.PI]) { g.beginPath(); for (let i = 0; i <= 3; i++) { const a = off - Math.PI / 2 + (i / 3) * Math.PI * 2, x = c + Math.cos(a) * 70, y = c + Math.sin(a) * 70; i ? g.lineTo(x, y) : g.moveTo(x, y); } g.stroke(); }
    for (let i = 0; i < 6; i++) { const a = -Math.PI / 2 + (i / 6) * Math.PI * 2; g.lineWidth = 2; g.beginPath(); g.arc(c + Math.cos(a) * 116, c + Math.sin(a) * 116, 7, 0, Math.PI * 2); g.fillStyle = 'rgba(255,255,255,.35)'; g.fill(); g.stroke(); }
    ring(18, 2.5); g.beginPath(); g.arc(c, c, 6, 0, Math.PI * 2); g.fillStyle = '#fff'; g.fill();
  });
  const mcGeo = new THREE.PlaneGeometry(1, 1), circles = [];
  function magicCircle(pos, color, { size = 3, life = 1.1, flat = true } = {}) {
    const m = new THREE.Mesh(mcGeo, new THREE.MeshBasicMaterial({ map: mcTex, color, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }));
    m.position.copy(pos); if (flat) { m.rotation.x = -Math.PI / 2; m.position.y = 0.04; }
    m.renderOrder = 5; scene.add(m); circles.push({ m, t0: curT, life, size, flat });
  }

  // ---------- 画面の部品 ----------
  root.insertAdjacentHTML('beforeend', `
    <div class="tn-sb" aria-live="polite"><span class="r1"><i class="sv"></i><b class="nm"></b></span><span class="g r1"></span><span class="p r1"></span><span class="row2"><i class="sv"></i><b class="nm"></b></span><span class="g row2"></span><span class="p row2"></span></div>
    <div class="tn-dbg" hidden></div>
    <div class="tn-clk" hidden></div>
    <div class="tn-top"><button type="button" class="tn-ic tn-quit" hidden>抜ける</button><button type="button" class="tn-ic tn-snd"></button><button type="button" class="tn-ic tn-big" aria-label="画面いっぱい"></button></div>
    <div class="tn-hint" hidden></div>
    <div class="tn-call"><b></b><small></small></div>
    <div class="tn-pop"></div>
    <div class="tn-pad"></div>
    <div class="tn-rpad"></div>
    <div class="tn-stick" hidden><i></i></div>
    <div class="tn-btns"><button type="button" class="tn-skill" aria-label="特技"><span></span><em><b></b><i></i></em></button><button type="button" class="tn-hit">${ICON.racket}<b>打つ</b></button><div class="tn-swhint" hidden>スワイプでロブ・スピン</div><div class="tn-swipe" hidden><i></i><b></b></div></div>
    <div class="tn-keys" hidden><b>←↑↓→</b>走る <b>Z</b>打つ <b>C</b>ロブ <b>V</b>スライス <b>B</b>スピン</div>
    <div class="tn-rp" hidden><input type="range" min="0" max="1000" value="0" aria-label="リプレイの場所"><div class="row"><button type="button" class="pl">一時停止</button><button type="button" class="sp">速さ ×1</button><span class="t">0:00 / 0:00</span><button type="button" class="bk">もどる</button></div></div>
    <div class="tn-ov" hidden></div>`);
  const $ = (s) => root.querySelector(s);
  const sb = $('.tn-sb'), sndBtn = $('.tn-snd'), hintEl = $('.tn-hint'), callEl = $('.tn-call'), popEl = $('.tn-pop'), pad = $('.tn-pad'), stickEl = $('.tn-stick'), knob = stickEl.firstElementChild;
  const swipeEl = $('.tn-swipe'), swHint = $('.tn-swhint');
  const hitBtn = $('.tn-hit'), btnsEl = $('.tn-btns'), rpad = $('.tn-rpad'), skillBtn = $('.tn-skill'), keysEl = $('.tn-keys'), ov = $('.tn-ov');
  const sbNm = sb.querySelectorAll('.nm'), sbG = sb.querySelectorAll('.g'), sbP = sb.querySelectorAll('.p'), sbSv = sb.querySelectorAll('.sv');
  sbNm[0].textContent = myName; sbNm[1].textContent = 'コーチ';
  for (let i = 0; i < 2; i++) { sbG[i].textContent = '0'; sbP[i].textContent = '0'; }
  stickEl.hidden = !touch; pad.hidden = !touch; rpad.hidden = !touch; keysEl.hidden = touch;
  if (touch) { hitBtn.style.pointerEvents = 'none'; btnsEl.classList.add('idle'); } // タッチ：右半分のどこを押しても、指の所に「打つ」が出る（右下のボタンは薄い目印）
  if (NO_SKILL) skillBtn.hidden = true;
  const quitBtn = $('.tn-quit'), dbgEl = $('.tn-dbg'), clkEl = $('.tn-clk'), rpEl = $('.tn-rp'), rpRange = rpEl.querySelector('input');
  let swipedN = +(lsGet('tennis.swiped') || 0); swHint.hidden = !touch || swipedN >= 3; // 初めての人向け（3 回スワイプで打ったら消す）
  function sndUi() { sndBtn.textContent = soundOn() ? '音 ON' : '音 OFF'; sndBtn.setAttribute('aria-pressed', soundOn() ? 'true' : 'false'); }
  sndBtn.addEventListener('click', () => { setSound(!soundOn()); sndUi(); });
  sndUi();
  // 画面いっぱい：使える端末は本当の全画面、iPhone などは画面いっぱいの表示に切りかえ
  const bigBtn = $('.tn-big'), D = document;
  const canReal = !!(root.requestFullscreen || root.webkitRequestFullscreen) && (D.fullscreenEnabled || D.webkitFullscreenEnabled);
  const isBig = () => !!(D.fullscreenElement || D.webkitFullscreenElement) || root.classList.contains('tn-max');
  const bigUi = () => { const on = isBig(); bigBtn.innerHTML = on ? ICON.small : ICON.big; bigBtn.setAttribute('aria-pressed', on ? 'true' : 'false'); bigBtn.title = on ? 'もとの大きさ' : '画面いっぱい'; };
  bigBtn.addEventListener('click', () => {
    if (canReal) {
      if (D.fullscreenElement || D.webkitFullscreenElement) (D.exitFullscreen || D.webkitExitFullscreen).call(D);
      else { const p = (root.requestFullscreen || root.webkitRequestFullscreen).call(root); if (p && p.catch) p.catch(() => { root.classList.toggle('tn-max'); bigUi(); resize(); }); }
    } else { root.classList.toggle('tn-max'); D.body.style.overflow = root.classList.contains('tn-max') ? 'hidden' : ''; bigUi(); resize(); }
  });
  D.addEventListener('fullscreenchange', () => { bigUi(); resize(); }); D.addEventListener('webkitfullscreenchange', () => { bigUi(); resize(); });
  bigUi();

  // ---------- 入力 ----------
  const input = { mx: 0, mz: 0, swing: false, skill: false, shot: 'normal', keys: new Set(), stick: null, sw: null };
  const firstGesture = () => { unlock(); };
  root.addEventListener('pointerdown', firstGesture, { passive: true });
  // 「打つ」：押した時に振り始める（タイミングはそのまま）。当たるまでにスワイプした向きで打ち方が変わる
  const SWIPE = { lob: ['↑', 'ロブ'], slice: ['↓', 'スライス'], topL: ['←', 'スピン'], topR: ['→', 'スピン'] };
  const press = (e) => {
    e.preventDefault(); input.swing = true; input.shot = 'normal'; hitBtn.classList.add('dn'); setTimeout(() => hitBtn.classList.remove('dn'), 120);
    try { hitBtn.setPointerCapture(e.pointerId); } catch (er) { /* 取れなくても打てる */ }
    input.sw = { id: e.pointerId, x: e.clientX, y: e.clientY };
  };
  hitBtn.addEventListener('pointerdown', press);
  // 右半分：押した所に「打つ」を出して振る。指を動かすとスワイプ（ロブ・スピン）。はなすと右下へもどる
  rpad.addEventListener('pointerdown', (e) => {
    const r = root.getBoundingClientRect(), hb = hitBtn.offsetWidth || 92, bw = btnsEl.offsetWidth, bh = btnsEl.offsetHeight;
    const x = clamp(e.clientX - r.left, hb / 2 + 4, r.width - hb / 2 - 4), y = clamp(e.clientY - r.top, hb / 2 + 4, r.height - hb / 2 - 4);
    btnsEl.classList.add('moved'); btnsEl.classList.remove('idle'); btnsEl.style.left = (x - bw + hb / 2) + 'px'; btnsEl.style.top = (y - bh + hb / 2) + 'px';
    press(e); try { hitBtn.releasePointerCapture(e.pointerId); } catch (er) { /* なし */ }
    try { rpad.setPointerCapture(e.pointerId); } catch (er) { /* 取れなくても打てる */ } // 指が右半分の外へ出ても、はなすまでスワイプを読む
  });
  rpad.addEventListener('pointermove', (e) => onSwipeMove(e));
  const rpadEnd = (e) => { const s = input.sw; if (!s || s.id !== e.pointerId) return; endSwipe(e); btnsEl.classList.remove('moved'); btnsEl.classList.add('idle'); btnsEl.style.left = ''; btnsEl.style.top = ''; };
  rpad.addEventListener('pointerup', rpadEnd); rpad.addEventListener('pointercancel', rpadEnd);
  const onSwipeMove = (e) => {
    const s = input.sw; if (!s || s.id !== e.pointerId) return;
    const dx = e.clientX - s.x, dy = e.clientY - s.y; if (Math.hypot(dx, dy) < 18) return;
    const k = Math.abs(dy) > Math.abs(dx) ? (dy < 0 ? 'lob' : 'slice') : (dx < 0 ? 'topL' : 'topR');
    if (input.shot !== k) { input.shot = k; swipeEl.firstElementChild.textContent = SWIPE[k][0]; swipeEl.lastElementChild.textContent = SWIPE[k][1]; }
    swipeEl.hidden = false; swHint.hidden = true;
  };
  hitBtn.addEventListener('pointermove', (e) => onSwipeMove(e));
  const endSwipe = (e) => {
    const s = input.sw; if (!s || s.id !== e.pointerId) return; input.sw = null;
    if (input.shot !== 'normal') { swipedN++; lsSet('tennis.swiped', swipedN); }
    setTimeout(() => { if (!input.sw) swipeEl.hidden = true; }, 380);
  };
  hitBtn.addEventListener('pointerup', endSwipe); hitBtn.addEventListener('pointercancel', endSwipe);
  skillBtn.addEventListener('pointerdown', (e) => { e.preventDefault(); input.skill = true; });
  // バーチャルスティック：左の広い所のどこを押しても、そこが真ん中になる
  const SK = () => stickEl.offsetWidth || 132;
  let stickHome = null;
  pad.addEventListener('pointerdown', (e) => {
    e.preventDefault(); pad.setPointerCapture(e.pointerId);
    const r = root.getBoundingClientRect();
    input.stick = { id: e.pointerId, cx: e.clientX - r.left, cy: e.clientY - r.top, x: 0, y: 0 };
    stickEl.style.left = (input.stick.cx - SK() / 2) + 'px'; stickEl.style.top = (input.stick.cy - SK() / 2) + 'px'; stickEl.style.bottom = 'auto';
  });
  pad.addEventListener('pointermove', (e) => {
    const s = input.stick; if (!s || s.id !== e.pointerId) return;
    const r = root.getBoundingClientRect(), R = SK() * 0.42;
    let dx = e.clientX - r.left - s.cx, dy = e.clientY - r.top - s.cy; const d = Math.hypot(dx, dy);
    if (d > R) { dx *= R / d; dy *= R / d; }
    s.x = dx / R; s.y = dy / R; knob.style.transform = `translate(${dx}px,${dy}px)`;
  });
  const endStick = (e) => { const s = input.stick; if (!s || s.id !== e.pointerId) return; input.stick = null; knob.style.transform = ''; stickEl.style.left = ''; stickEl.style.top = ''; stickEl.style.bottom = ''; };
  pad.addEventListener('pointerup', endStick); pad.addEventListener('pointercancel', endStick);
  const KEYMAP = { ArrowLeft: 'l', ArrowRight: 'r', ArrowUp: 'u', ArrowDown: 'd', a: 'l', d: 'r', w: 'u', s: 'd', A: 'l', D: 'r', W: 'u', S: 'd' };
  const onKey = (e) => {
    if (!running || ov.hidden === false) return;
    const k = KEYMAP[e.key];
    if (e.type === 'keydown') {
      if (k) { input.keys.add(k); e.preventDefault(); }
      if (!e.repeat && (e.key === 'z' || e.key === 'Z' || e.key === ' ' || e.key === 'j' || e.key === 'J' || e.key === 'Enter')) { input.swing = true; input.shot = 'normal'; e.preventDefault(); unlock(); }
      const KS = { c: 'lob', C: 'lob', v: 'slice', V: 'slice', b: 'top', B: 'top' }[e.key];
      if (!e.repeat && KS) { input.swing = true; input.shot = KS; e.preventDefault(); unlock(); }
      if (!NO_SKILL && !e.repeat && (e.key === 'x' || e.key === 'X' || e.key === 'k' || e.key === 'K')) { input.skill = true; e.preventDefault(); }
    } else if (k) input.keys.delete(k);
  };
  addEventListener('keydown', onKey); addEventListener('keyup', onKey);
  function readMe(M) {
    if (G.autoMe) { const a = G.autoMe.read(M, 0); if (NO_SKILL) a.skill = false; input.swing = false; input.skill = false; return a; } // 確かめ用：自分もコンピューターに
    let mx = 0, mz = 0;
    if (input.stick) { mx = input.stick.x; mz = input.stick.y; }
    else { if (input.keys.has('l')) mx -= 1; if (input.keys.has('r')) mx += 1; if (input.keys.has('u')) mz -= 1; if (input.keys.has('d')) mz += 1; const m = Math.hypot(mx, mz); if (m > 1) { mx /= m; mz /= m; } }
    // 打つ向き：打つ瞬間に倒している向き（左右＝左・右へ、前＝深く、後ろ＝浅く）。倒していなければおまかせ
    const aim = Math.abs(mx) > 0.3 ? clamp(mx, -1, 1) : null, depth = Math.abs(mz) > 0.3 ? clamp(-mz, -1, 1) : null;
    // おまかせ移動：スティックをさわっていない時、来る球の所へ走る（打つのは自分）
    const p = M.players[0];
    // オンライン対戦では自動で走らない（本人の操作だけで動く）。コンピューター戦だけ「球の所へ自動で走る」が効く
    if (G.assist && !G.online && Math.hypot(mx, mz) < 0.1 && M.phase === 'rally' && M.live && M.judging) {
      if (M.lastHitter === 1) {
        if (!G.plan || M.t - G.planAt > 0.25) { G.plan = interceptFor(M, 0); G.planAt = M.t; }
        if (G.plan) { const dx = G.plan.stand.x - p.x, dz = G.plan.stand.z - p.z, d = Math.hypot(dx, dz); if (d > 0.15) { const k = Math.min(1, d / 0.7); mx = dx / d * k; mz = dz / d * k; } } // アウトかどうかは、はねるまで分からない（先に止まって、ばらさない）
      } else { G.plan = null; const dx = 0 - p.x * 0.6 - p.x * 0.4, dz = COURT.halfL - 0.2 - p.z; const d = Math.hypot(dx, dz); if (d > 0.5 && M.t - M.lastHitT > 0.35) { const k = Math.min(0.8, d / 1.5); mx = dx / d * k; mz = dz / d * k; } }
    }
    // B（スピン）は走っている向き、なければ相手のいない方へ
    let shot = input.shot;
    if (shot === 'top') shot = mx < -0.3 ? 'topL' : mx > 0.3 ? 'topR' : (M.players[1].x > 0 ? 'topL' : 'topR');
    const out = { mx, mz, swing: input.swing, skill: !NO_SKILL && input.skill, aim, depth, shot };
    input.swing = false; input.skill = false;
    return out;
  }

  // ---------- 試合 ----------
  const G = { M: null, npc: null, level: pref.level, skill: 'smash', assist: pref.assist !== false, plan: null, planAt: 0, acc: 0, started: false };
  let running = false, paused = false;
  const clock = new THREE.Clock();
  function startMatch() {
    if (G.oppOnline) { setOpp(npcV, 0x2a62d8); G.oppOnline = false; }
    G.online = null; oppName = 'コーチ'; quitBtn.hidden = true;
    lsSet('tennis.pref', { level: G.level, skill: G.skill, assist: G.assist });
    const seed = (Date.now() & 0xffff) + 1;
    const npcSkill = 'smash'; // 特技はひっさつスマッシュだけ
    G.M = makeMatch({ seed, firstServer: 0, skills: [G.skill, npcSkill], speedMul: [1, LEVELS[G.level].speed], easy: [true, false] }); // 人だけゆるく
    G.npc = makeNpc(G.level, seed * 7 + 3); // ← オンラインの時はここをネットの相手に差しかえる
    G.autoMe = tnAutoLocal() ? makeNpc('hard', seed * 5 + 1) : null; // 手元（localhost）の確かめだけ：?tnauto=1 で自分もコンピューターに
    sbNm[1].textContent = `${oppName}（${LEVELS[G.level].name}）`;
    G.plan = null; G.acc = 0; G.started = true; trailPts.length = 0; G.hits = 0;
    ov.hidden = true; running = true; showHint(touch ? '右半分を押してトス → もう一度で打つ' : 'Z でトス → もう一度 Z で打つ', 4);
    VS.forEach((V) => { V.contact = null; V.aimPt = null; V.lean = null; });
    setSkillUi(); scoreUi();
  }

  // ---------- 表示 ----------
  let hintTimer = 0;
  function showHint(t, sec = 3) { hintEl.textContent = t; hintEl.hidden = !t; hintEl.style.opacity = '1'; clearTimeout(hintTimer); if (t && sec) hintTimer = setTimeout(() => { hintEl.style.opacity = '0'; }, sec * 1000); }
  function call(big, small = '') { callEl.querySelector('b').textContent = big; callEl.querySelector('small').textContent = small; callEl.classList.remove('show'); void callEl.offsetWidth; callEl.classList.add('show'); }
  function scoreUi() {
    const M = G.M; if (!M) return;
    const pt = pointText(M.score);
    for (let i = 0; i < 2; i++) { sbG[i].textContent = M.score.games[i]; sbP[i].textContent = pt.each[i]; sbSv[i].classList.toggle('on', M.score.server === i && !M.score.done); }
  }
  function setSkillUi() {
    const M = G.M, p = M ? M.players[0] : { charge: 0, armed: false, skill: G.skill };
    const S = SKILLS[p.skill];
    skillBtn.style.setProperty('--sc', S.css); skillBtn.style.setProperty('--k', p.charge.toFixed(3));
    skillBtn.classList.toggle('full', p.charge >= 1 && !p.armed); skillBtn.classList.toggle('armed', p.armed);
    const sp = skillBtn.querySelector('span'); if (sp.dataset.k !== p.skill) { sp.innerHTML = ICON[p.skill] || ''; sp.dataset.k = p.skill; }
    skillBtn.querySelector('b').textContent = S.name;
    skillBtn.querySelector('em i').textContent = p.armed ? '次の球' : p.charge >= 1 ? 'OK！' : Math.floor(p.charge * 100) + '%';
  }
  function hitLabel() {
    const M = G.M; if (!M) return;
    const t = M.phase === 'serve' && M.score.server === 0 ? (M.held ? 'サーブ' : '打つ') : '打つ';
    const hb = hitBtn.querySelector('b'); if (hb.textContent !== t) hb.textContent = t;
  }
  const _pv = new THREE.Vector3();
  function pop(text, cls, worldPos) {
    _pv.copy(worldPos).project(camera);
    const r = renderer.domElement; let x = (_pv.x * 0.5 + 0.5) * r.clientWidth, y = (-_pv.y * 0.5 + 0.5) * r.clientHeight;
    // ボタンの上の札（約 38px）からさらに 24px 以上上へ。画面の端からはみ出さない
    const rr = root.getBoundingClientRect(), hb = hitBtn.getBoundingClientRect();
    if (hb.height) y = Math.min(y, hb.top - rr.top - 10 - 38 - 24);
    y = Math.max(y, 120);
    const [t1, t2] = String(text).split('|'); popEl.textContent = t1; if (t2) { const s = document.createElement('small'); s.textContent = t2; popEl.appendChild(s); } popEl.className = 'tn-pop ' + cls;
    const hw = Math.min(r.clientWidth / 2 - 6, popEl.offsetWidth / 2 + 8); x = clamp(x, hw, r.clientWidth - hw); // 文字の幅に合わせて画面の内へ
    popEl.style.transform = `translate(${x}px,${y}px) translate(-50%,-100%)`;
    void popEl.offsetWidth; popEl.classList.add('show');
  }

  function handle(e) {
    const M = G.M;
    if (e.type === 'hit') {
      if (hintEl.textContent.includes('トス')) { clearTimeout(hintTimer); hintEl.hidden = true; }
      const sk = e.skill ? SKILLS[e.kind] : null;
      const pos = new THREE.Vector3(e.x, e.y, e.z), pw = Math.min(1.3, e.power || 1);
      const strong = e.kind === 'smash' || pw > 1.05;
      if (e.kind === 'smash' && !sk) { burst(pos, { color: 0xff6a3d, size: 1.5, life: 0.4 }); spark(pos, 0xffb040, 12, 3.6); if (e.side === 0) shake = 0.14; } // スマッシュ（高い球を上から）
      const SND = { lob: { v: 0.8, r: 0.84 }, slice: { v: 0.7, r: 1.2 }, top: { v: 1, r: 1.06 } }[e.kind] || { v: 1, r: 1 };
      sfx(strong ? 'tn-smash' : 'tn-hit', { vol: (0.55 + 0.4 * Math.min(1, pw)) * SND.v, rate: (0.92 + pw * 0.12 + Math.random() * 0.05) * SND.r, pan: e.x / 9 });
      if (e.kind === 'slice') sfx('tn-whoosh', { vol: 0.35, rate: 1.5, pan: e.x / 9 }); else if (e.kind === 'top') sfx('tn-whoosh', { vol: 0.3, rate: 1.25, pan: e.x / 9 }); else if (e.kind === 'lob') sfx('tn-whoosh', { vol: 0.25, rate: 0.8, pan: e.x / 9 });
      trailPts.length = 0;
      if (sk) {
        trailCol = new THREE.Color(sk.color); trailW = 1.25; trailK = 0.95;
        burst(pos, { color: sk.color, size: 1.25, life: 0.42 }); burst(pos, { color: 0xffffff, size: 0.7, life: 0.28 });
        burst(new THREE.Vector3(e.x, 0, e.z), { color: sk.color, size: 2.2, life: 0.55, flat: true, op: 0.7 });
        spark(pos, sk.color, 16, 4.2); sfx('tn-whoosh', { vol: 0.8, rate: 1.15 });
        const hp = M.players[e.side]; magicCircle(new THREE.Vector3(hp.x, 0, hp.z), 0xffb347, { size: 3.4, life: 1.2 }); magicCircle(pos, 0xffd27a, { size: 1.7, life: 0.8, flat: false }); // 魔法陣（両方の画面で同じ）
        if (e.side === 0) shake = 0.18;
      } else {
        trailCol = new THREE.Color(e.kind === 'smash' ? 0xffb070 : e.timing === 'just' ? 0xfff0a0 : 0xffffff); trailW = strong ? 1.5 : 1; trailK = e.kind === 'smash' ? 0.8 : e.timing === 'just' ? 0.6 : 0.38;
        burst(pos, { color: e.timing === 'just' ? 0xffe36a : 0xffffff, size: e.timing === 'just' ? 1.4 : 0.9, life: 0.3, op: 0.8 });
        if (e.timing === 'just') spark(pos, 0xffe36a, 8, 2.6);
      }
      if (e.side === 0) {
        const gr = e.grade || (e.timing === 'just' ? 'good' : 'ok'), sn = SHOTS[e.kind] && e.kind !== 'normal' && !e.skill ? ' ' + SHOTS[e.kind] : '';
        pop(e.skill ? SKILLS[e.kind].name + '！' : (GRADE[gr] || TIMING_WORD[e.timing]) + (sn ? '|' + sn.trim() : ''), e.skill ? 'perfect' : gr, new THREE.Vector3(M.players[0].x, Math.max(e.y + 0.6, 3.0), M.players[0].z)); // 選手の頭より上
        if (e.timing === 'just') sfx('tn-just', { vol: 0.35 });
        G.hits++;
      }
      // 打った人の踏みこみ（当たった所の球へラケットの面を合わせる）
      const V = VS[e.side]; V.contact = { x: e.x, y: e.y, z: e.z };
      VS[1 - e.side].hopAt = curT; // 相手は小さく跳んで構える
      if (e.serve) hintEl.style.opacity = '0';
    } else if (e.type === 'swing') {
      const V = VS[e.side]; V.contact = null; V.lean = null;
      // 当たりそうな時の球の所（道すじの予想）
      const tr = M.live ? trajectory(M.ball, 0.5, 1 / 60) : { pts: [] };
      const p = M.players[e.side]; let best = null, bd = Infinity;
      const tc = SWING.dur * 0.5;
      for (const q of tr.pts) { const d = Math.abs(q.t - tc) + Math.hypot(q.x - p.x, q.z - p.z) * 0.15; if (d < bd) { bd = d; best = q; } }
      V.aimPt = best ? { x: best.x, y: best.y, z: best.z } : e.hand === 'over' ? { x: M.ball.p.x, y: M.ball.p.y + 0.3, z: M.ball.p.z } : null;
      V.leanFor = V.aimPt;
    } else if (e.type === 'bounce') {
      const k = clamp((e.speed || 6) / 14, 0.15, 1);
      sfx('tn-bounce', { vol: 0.25 + 0.6 * k, rate: 0.95 + Math.random() * 0.1, pan: e.x / 9 });
      if (k > 0.25) burst(new THREE.Vector3(e.x, 0, e.z), { color: 0xffffff, size: 0.55, life: 0.35, flat: true, op: 0.55 });
    } else if (e.type === 'net') {
      sfx('tn-net', { vol: 0.9 }); netWob = 1;
    } else if (e.type === 'full') {
      if (e.side === 0) { setSkillUi(); sfx('tn-just', { vol: 0.4, rate: 0.8 }); showHint('スマッシュ OK！光るボタンで次の 1 球', 2.2); }
    } else if (e.type === 'arm') {
      if (e.side === 0) { sfx('tn-whoosh', { vol: 0.5, rate: 0.85 }); setSkillUi(); showHint(`${SKILLS[M.players[0].skill].name}：次に打つ球が強くなる`, 2); }
    } else if (e.type === 'fault') {
      call(e.reason === 'ネット' ? 'ネット' : 'フォルト', 'セカンドサーブ'); sfx('tn-net', { vol: 0.3, rate: 1.3 });
    } else if (e.type === 'point') {
      const won = e.winner === 0, pt = pointText(M.score);
      const sub = e.game != null ? (e.match != null ? '' : `ゲーム ${e.game === 0 ? myName : oppName}　${M.score.games[0]}-${M.score.games[1]}`) : pt.call || `${pt.each[0]}-${pt.each[1]}`;
      call(e.reason, sub);
      sfx('tn-point', { vol: won ? 0.6 : 0.35, rate: won ? 1 : 0.78 });
      if (won || e.rally >= 4) setTimeout(() => clap(clamp(0.25 + e.rally * 0.06 + (e.game != null ? 0.3 : 0), 0.2, 0.9)), 160);
      scoreUi();
      if (e.match == null) setTimeout(() => { if (G.M === M && M.phase !== 'over') { scoreUi(); } }, 900);
    } else if (e.type === 'serveReady') {
      scoreUi(); VS.forEach((V) => { V.contact = null; V.aimPt = null; V.lean = null; }); trailPts.length = 0;
      if (e.server === 0 && G.hits < 2) showHint(touch ? '右半分でトス → 球が止まる頃にもう一度' : 'Z でトス → 球が上で止まる頃にもう一度 Z', 3.5);
      else if (e.server === 1 && G.hits < 3) showHint(touch ? '左半分で走って、右半分で打つ' : '矢印で走って、球が来たら Z', 3);
    } else if (e.type === 'toss') {
      sfx('tn-whoosh', { vol: 0.15, rate: 1.6 });
    } else if (e.type === 'over') {
      endScreen(e.winner);
    }
  }

  // ---------- 始め・終わりの画面 ----------
  const rec = () => lsGet('tennis.rec', {});
  function recLine() { const r = rec(); return LEVEL_KEYS.map((k) => `${LEVELS[k].name} ${(r[k] && r[k].w) || 0}勝`).join('・') + ((r.rally || 0) ? `・最長ラリー ${r.rally}` : ''); }
  function cpuScreen() {
    running = false; ov.hidden = false;
    ov.innerHTML = `<div class="tn-card"><h2>テニス</h2><p class="sub">コーチと 1 セット（${3} ゲーム先取）</p>
      <div class="tn-cols"><div><div class="tn-row"><p>相手の強さ</p><div class="tn-seg tn-lv">${LEVEL_KEYS.map((k) => `<button type="button" data-k="${k}" class="${k === G.level ? 'on' : ''}">${LEVELS[k].name}</button>`).join('')}</div></div>
      <div class="tn-row"><label class="tn-chk"><input type="checkbox" class="tn-as" ${G.assist ? 'checked' : ''}>球の所へ自動で走る</label></div></div>
      <div><div class="tn-row"><p>打ち方</p><p class="tn-desc">「打つ」で返す・高い球はスマッシュ</p></div>
      <div class="tn-row"><p class="tn-desc">ロブ・スピンは「打つ」のスワイプで</p></div></div></div>
      <button type="button" class="tn-go">はじめる</button>${post ? '<button type="button" class="tn-go sub tn-back">もどる</button>' : ''}<p class="tn-rec">${esc(recLine())}</p></div>`;
    if (post) ov.querySelector('.tn-back').addEventListener('click', () => startScreen());
    ov.querySelectorAll('.tn-lv button').forEach((b) => b.addEventListener('click', () => { G.level = b.dataset.k; ov.querySelectorAll('.tn-lv button').forEach((x) => x.classList.toggle('on', x === b)); }));
    ov.querySelector('.tn-as').addEventListener('change', (e) => { G.assist = e.target.checked; });
    ov.querySelector('.tn-go').addEventListener('click', () => { unlock(); startMatch(); });
    setSkillUi();
  }
  function endScreen(winner) {
    const M = G.M, win = winner === 0;
    const L = G.online;
    if (!L) { const r = rec(); const lv = r[G.level] || { w: 0, l: 0 }; if (win) lv.w++; else lv.l++; r[G.level] = lv; r.rally = Math.max(r.rally || 0, M.stats.rallyMax); lsSet('tennis.rec', r); } // 友だちとの対戦は記録しない
    else setTimeout(() => { if (G.online === L) { G.online = null; G.sync = null; L.close(); } }, 8000); // 終わったら少しして切る（最後の点と、ランキングの印のやりとりのあと）
    if (L) { clkEl.hidden = true; dbgEl.hidden = true; rankAfter(G.lastL, L, win, saveRec(win ? 'かち' : 'まけ')); }
    if (win) setTimeout(() => clap(0.9), 100);
    running = false;
    setTimeout(() => {
      ov.hidden = false;
      ov.innerHTML = `<div class="tn-card"><p class="tn-res ${win ? 'win' : 'lose'}">${win ? 'かち！' : 'まけ…'}</p><p class="tn-games">${M.score.games[0]} - ${M.score.games[1]}</p>${L ? `<p class="tn-rec tn-rkd">${esc(G.rkText || '')}</p>` : ''}${L && G.endNote ? `<p class="tn-rec">${esc(G.endNote)}・ポイント ${pointText(M.score).each.join('-')}</p>` : ''}
        <div class="tn-stats"><div><b>${M.stats.rallyMax}</b><small>最長ラリー</small></div><div><b>${M.stats.just[0]}</b><small>ジャスト</small></div><div><b>${M.stats.smash[0]}</b><small>スマッシュ</small></div></div>
        ${L ? '<button type="button" class="tn-go">メニューへ</button>' : `<button type="button" class="tn-go">もう一度</button><button type="button" class="tn-go sub">強さを変える</button><p class="tn-rec">${esc(recLine())}</p>`}</div>`;
      if (L) { quitBtn.hidden = true; ov.querySelector('.tn-go').addEventListener('click', () => { if (G.online === L) { G.online = null; G.sync = null; L.close(); } startScreen(); }); return; }
      ov.querySelector('.tn-go').addEventListener('click', () => startMatch());
      ov.querySelector('.tn-go.sub').addEventListener('click', () => cpuScreen());
    }, 900);
  }

  // ---------- 友だちと対戦（通信は net.js） ----------
  let oppName = 'コーチ';
  const myLook = { skin: meV.skin, look: meV.look || undefined, skinBody: meV.skinBody || undefined, body: meV.body || undefined, color: (meV.profile && meV.profile.color) || undefined };
  function setOpp(v, color) { scene.remove(VS[1].ch); VS[1] = mkV(v, color); }
  function startScreen(err = '') {
    if (!post) return cpuScreen();
    G.online = null; running = false; ov.hidden = false; quitBtn.hidden = true;
    ov.innerHTML = `<div class="tn-card"><h2>テニス</h2>${err ? `<p class="tn-err" style="margin:0 0 8px">${esc(err)}</p>` : '<p class="sub">だれと打ち合う？</p>'}
      <button type="button" class="tn-go tn-m-cpu">コンピューターと</button>
      <button type="button" class="tn-go alt tn-m-fr">友だちと（フレンドコード）</button>
      <button type="button" class="tn-go alt tn-m-rd">だれかと（ランダム）</button>
      ${(staff || lg) && !lgHide ? '<button type="button" class="tn-go cup tn-m-lg">テニス大会（土日）</button>' : cup && !lgHide ? '<button type="button" class="tn-go cup tn-m-cup">テニス大会に申し込む</button>' : ''}
      <div class="tn-two"><button type="button" class="tn-go sub tn-m-rk">ランキング</button><button type="button" class="tn-go sub tn-m-rp">リプレイ</button></div>
      <p class="tn-rec tn-rkme tn-myrec">自分の記録 …</p>
      ${noteHtml()}<p class="tn-rec tn-st"></p><p class="tn-rec tn-lobby">いま待っている部屋 …</p></div>`;
    wireNote(); lobbyCount(); myRecLine();
    const cupB = ov.querySelector('.tn-m-cup'); if (cupB) cupB.addEventListener('click', () => cupScreen());
    const lgB = ov.querySelector('.tn-m-lg'); if (lgB) lgB.addEventListener('click', () => leagueScreen());
    ov.querySelector('.tn-m-cpu').addEventListener('click', () => cpuScreen());
    ov.querySelector('.tn-m-fr').addEventListener('click', () => friendScreen());
    ov.querySelector('.tn-m-rd').addEventListener('click', () => { unlock(); netGo('random'); });
    ov.querySelector('.tn-m-rp').addEventListener('click', () => replayScreen());
    ov.querySelector('.tn-m-rk').addEventListener('click', () => rankScreen());
  }
  // ---------- テニス大会の申し込み（受け口の /tennis/cup。D1 の tncup 1 行） ----------
  let cupVs = null;
  const cupVillagers = async () => cupVs || (cupVs = await fetch('data/villagers.json').then((r) => r.json()).catch(() => null)) || [];
  async function cupScreen(act = '') {
    running = false; ov.hidden = false; quitBtn.hidden = true;
    ov.innerHTML = `<div class="tn-card tn-cup"><h2>テニス大会</h2><p class="sub">参加する人 募集中！</p>
      <p class="tn-rec">日にち・ルールは、決まったらお知らせします</p>
      <button type="button" class="tn-go cup tn-cup-go" disabled>読みこみ中…</button>
      <p class="tn-rec tn-cup-me"></p><p class="tn-cup-n"></p><div class="tn-rkl tn-cupl"></div>
      <button type="button" class="tn-go sub tn-back">もどる</button></div>`;
    ov.querySelector('.tn-back').addEventListener('click', () => startScreen());
    const j = await post('/tennis/cup', act ? { act } : {}).catch(() => null), go = ov.querySelector('.tn-cup-go'); if (!go || !go.isConnected) return;
    if (!j || !j.ok) { go.textContent = j && j.error === 'full' ? 'いっぱいになりました' : '読めませんでした'; return; }
    go.disabled = false; go.textContent = j.in ? '参加をやめる' : '参加する'; go.classList.toggle('sub', !!j.in); go.classList.toggle('cup', !j.in);
    ov.querySelector('.tn-cup-me').textContent = j.in ? '申し込みました！ 当日をお楽しみに' : '';
    ov.querySelector('.tn-cup-n').textContent = `参加する人 ${j.n} 人`;
    const box = ov.querySelector('.tn-cupl');
    box.innerHTML = j.list.length ? j.list.map((x, i) => `<div class="tn-rkr"><b>${i + 1}</b><i class="tn-face"></i><span>${esc(x.nm)}</span></div>`).join('') : '<p class="tn-rec">まだだれもいません</p>';
    // 顔（スキン）：受け口の k を島の村人（data/villagers.json の key か name）と合わせる。見つからない人は 0 番の顔
    const vs = await cupVillagers(), faces = box.querySelectorAll('.tn-face');
    j.list.forEach((x, i) => { const v = vs.find((y) => y.key === x.k || y.name === x.k); faceCanvas(v || (x.skin != null ? x.skin : 0), 26).then((c) => { if (faces[i] && faces[i].isConnected) faces[i].appendChild(c); }); });
    go.addEventListener('click', () => { if (!j.in || confirm('テニス大会の参加をやめますか？')) cupScreen(j.in ? 'leave' : 'join'); });
  }
  // ---------- テニス大会（土日のポイント制。受け口の /tennis/lg・D1 の tn_lg）：プレイヤーどうしの「だれかと（ランダム）」だけ。コンピューター戦はここから選べない ----------
  const WD = ['日', '月', '火', '水', '木', '金', '土'];
  const lgDay = (s) => { const d = new Date(s + 'T00:00:00+09:00'); return isNaN(d) ? '' : `${Number(s.slice(5, 7))}/${Number(s.slice(8, 10))}(${WD[new Date(d.getTime() + 9 * 3600e3).getUTCDay()]})`; };
  async function leagueScreen() {
    running = false; ov.hidden = false; quitBtn.hidden = true;
    ov.innerHTML = `<div class="tn-card tn-lg"><h2>テニス大会</h2><p class="tn-lg-when">読みこみ中…</p>
      <p class="tn-lg-st"></p><p class="tn-rec tn-lg-pt"></p>
      <p class="tn-rec tn-lg-how">押すと 相手が自動で決まって 試合スタート！</p>
      <button type="button" class="tn-go cup tn-lg-go" disabled>大会の試合をする</button>
      <p class="tn-rec tn-rkme tn-lg-me"></p><div class="tn-rkl tn-lgl"></div>
      <div class="tn-two"><button type="button" class="tn-go sub tn-lg-cup">申し込み一覧</button><button type="button" class="tn-go sub tn-back">もどる</button></div></div>`;
    ov.querySelector('.tn-back').addEventListener('click', () => startScreen());
    ov.querySelector('.tn-lg-cup').addEventListener('click', () => cupScreen());
    const j = await post('/tennis/lg', {}).catch(() => null), go = ov.querySelector('.tn-lg-go'); if (!go || !go.isConnected) return;
    const when = ov.querySelector('.tn-lg-when'), st = ov.querySelector('.tn-lg-st');
    if (!j || !Array.isArray(j.top)) { when.textContent = 'じゅんび中です（少しあとで）'; go.hidden = true; return; } // 受け口がまだ古い（404）・管理者でない時も、ここで止まる
    ov.querySelector('h2').textContent = `第${j.no}回 テニス大会`;
    when.textContent = `${(j.days || []).map(lgDay).join('・')} ${j.from}〜${j.to}`;
    const P = j.pt || {};
    ov.querySelector('.tn-lg-pt').textContent = `勝ち ${P.win}・負け ${P.lose}・格上に勝つと +${P.upset}`;
    const msg = j.open ? (j.on ? '開催中！ 何回でも対戦できます' : '管理者のためし（みんなには出ていない）') : j.phase === 'end' ? '終わりました！ 結果発表' : j.phase === 'between' ? '日曜の朝に再開します' : 'まだ始まっていません';
    st.textContent = msg; st.className = 'tn-lg-st' + (j.open ? ' on' : '');
    go.hidden = j.phase === 'end'; go.disabled = !j.open;
    if (j.open) go.addEventListener('click', () => { unlock(); netGo('random'); });
    ov.querySelector('.tn-lg-me').textContent = j.me ? `あなた ${j.me.rk} 位・${j.me.p} ポイント（${j.me.n} 試合 ${j.me.w} 勝）` : 'あなたは まだ 0 ポイント';
    const box = ov.querySelector('.tn-lgl');
    box.innerHTML = j.top.length ? j.top.map((x) => `<div class="tn-rkr${x.rk <= 3 ? ' top' : ''}">${x.rk <= 3 ? `<img class="tn-medal" src="icons/title_tn_cup_${x.rk}.png" alt="${x.rk}位">` : `<b>${x.rk}</b>`}<i class="tn-face"></i><span>${esc(x.nm)}</span><i>${x.p}pt</i></div>`).join('') : '<p class="tn-rec">まだだれもいません</p>';
    box.querySelectorAll('.tn-rkr span').forEach((s) => { for (let f = 14; s.scrollWidth > s.clientWidth + 0.5 && f > 9; f -= 0.5) s.style.fontSize = f - 0.5 + 'px'; }); // 長い名前は字を小さくして 1 行に入れる（「…」で落とさない）
    const vs = await cupVillagers(), faces = box.querySelectorAll('.tn-face');
    j.top.forEach((x, i) => { const v = vs.find((y) => y.key === x.k || y.name === x.k); faceCanvas(v || 0, 26).then((c) => { if (faces[i] && faces[i].isConnected) faces[i].appendChild(c); }); });
  }
  // ---------- 見返す（リプレイ）：この端末の IndexedDB だけ（受け口・D1 には送らない）。直近 RP_KEEP 試合 ----------
  function saveRec(res) {
    const R = G.rec; G.rec = null;
    if (!R || R.frames() < RP_HZ * 5) return null; // 5 秒より短いのは残さない
    const last = R.sc[R.sc.length - 1], r = R.finish({ at: Date.now(), res, g: last ? last.g : [0, 0], look: G.recLook || null });
    saveReplay(r).catch(() => {});
    return r;
  }
  // ---------- ランキング：ホストは結果を送って「受け取りの印」をもらい、試合の線でゲストへ。ゲストは自分の見た結果＋印を送る（2 人の結果が合えば受け口が点を書く） ----------
  function hostView(win) { const S = G.M.score, host = G.isHost; return { w: host ? (win ? 0 : 1) : (win ? 1 : 0), g: host ? [...S.games] : [S.games[1], S.games[0]], p: host ? [...S.pts] : [S.pts[1], S.pts[0]] }; }
  function rkShow(t) { G.rkText = t; const el = ov.querySelector('.tn-rkd'); if (el) el.textContent = t; }
  const rkLine = (j, mine) => { const b = G.rkWin && Number(j && j.b) > 0 ? Number(j.b) : 0, t = mine + b; return !j || !j.ok ? '' : !j.rated ? (j.why === 'self' ? '' : '同じ相手は 1 日 3 試合まで点が動きます') : `ランキングの点 ${t >= 0 ? '+' : ''}${t}${b ? `（早勝ち +${b}）` : ''}`; }; // 早勝ちボーナスは勝った人だけ（合計にふくめて出す）
  const lgJoin = (t, n) => (n > 0 ? (t ? t + '・' : '') + `大会 +${n}` : t); // テニス大会のポイント（受け口が数えた時だけ）
  async function rkUp(L, r) { const z = r && (await packReplay(r).catch(() => null)); if (z) await L.rpup(z, null); }
  async function rankAfter(L, T, win, r) {
    G.rkText = ''; G.rkRec = r; G.rkWin = win; myRk = null; // メニューの「自分の記録」は読み直す
    if (L && L.side === 1 && G.rkPend) { const m = G.rkPend; G.rkPend = null; onRank(L, T, m); } // 印が先に届いていた
    if (!L || !T || !L.result || L.side !== 0) return; // ゲストは印を待つ
    const v = hostView(win), j = await L.result(v);
    if (j && j.rc) T.send({ k: 'rc', rc: j.rc }, true);
  }
  async function onRank(L, T, m) {
    if (m.k === 'rc' && L.side === 1 && typeof m.rc === 'string' && G.rkWin == null) { G.rkPend = m; return; } // まだ自分の画面で試合が終わっていない
    if (m.k === 'rc' && L.side === 1 && typeof m.rc === 'string') {
      const j = await L.result({ ...hostView(G.rkWin), rc: m.rc });
      rkShow(lgJoin(rkLine(j, j && typeof j.d === 'number' ? -j.d : 0), j && Array.isArray(j.lg) ? j.lg[1] : 0));
      try { T.send({ k: 'rk', j: j && j.ok ? { ok: 1, rated: j.rated, why: j.why, d: j.d, b: j.b, up: !!(j.up && j.up[0]), lg: Array.isArray(j.lg) ? Number(j.lg[0]) || 0 : 0 } : null }, true); } catch (e) { /* もう閉じた */ }
      if (j && j.up && j.up[1]) rkUp(L, G.rkRec);
    } else if (m.k === 'rk' && L.side === 0 && m.j) {
      rkShow(lgJoin(rkLine(m.j, Number(m.j.d) || 0), Number(m.j.lg) || 0));
      if (m.j.up) rkUp(L, G.rkRec);
    }
  }
  // 自分の記録（オンライン対戦の試合・勝ち・レート）：受け口の tnrank（D1 の 1 行。u[村人] = [レート, 試合, 勝ち]）を /tennis/rank の me で読むだけ。1 分は手元で覚える（試合のあとは読み直す）
  let myRk = null;
  async function myRecLine() {
    const el = ov.querySelector('.tn-myrec'); if (!el) return;
    const show = (m) => { if (el.isConnected) el.textContent = m ? `自分の記録：${m.g || 0}試合 ${m.w || 0}勝 ${(m.g || 0) - (m.w || 0)}敗・レート ${m.r}` : ''; };
    if (myRk && performance.now() - myRk.at < 60e3) return show(myRk.me);
    const j = await post('/tennis/rank', {}).catch(() => null);
    if (j && j.me) myRk = { at: performance.now(), me: j.me };
    show(j && j.me);
  }
  async function rankScreen() {
    running = false; ov.hidden = false; quitBtn.hidden = true;
    ov.innerHTML = `<div class="tn-card"><h2>ランキング</h2><p class="sub">オンライン対戦の点（強い相手に勝つほど上がる）</p><div class="tn-rkl"><p class="tn-rec">読みこみ中…</p></div><p class="tn-rec tn-rkme"></p><button type="button" class="tn-go sub tn-back">もどる</button></div>`;
    ov.querySelector('.tn-back').addEventListener('click', () => startScreen());
    const j = await post('/tennis/rank', {}).catch(() => null), box = ov.querySelector('.tn-rkl'), me = ov.querySelector('.tn-rkme'); if (!box) return;
    if (!j || !Array.isArray(j.top)) { box.innerHTML = '<p class="tn-rec">読めませんでした</p>'; return; }
    box.innerHTML = j.top.length ? j.top.map((x) => `<div class="tn-rkr${x.rk <= 3 ? ' top' : ''}"><b>${x.rk}</b><span>${esc(x.nm)}</span><i>${x.r}</i>${x.rp ? `<button type="button" class="tn-rkv" data-v="${esc(x.rp)}" data-nm="${esc(x.nm)}">見る</button>` : ''}</div>`).join('') : '<p class="tn-rec">まだだれもいません</p>';
    me.textContent = j.me && j.me.rk ? `あなた ${j.me.rk} 位・${j.me.r} 点（${j.me.w} 勝 ${j.me.g - j.me.w} 敗）` : 'あなたは まだ対戦していません';
    box.querySelectorAll('.tn-rkv').forEach((b) => b.addEventListener('click', async () => { // 上位 3 人の見返し（管理者だけ。受け口も管理者の印でしか返さない）
      b.disabled = true; b.textContent = '…';
      const q = await post('/tennis/rp', { v: b.dataset.v }).catch(() => null), r = q && q.z ? await unpackReplay(q.z).catch(() => null) : null;
      if (!r) { b.disabled = false; b.textContent = '見る'; return; }
      playReplay(null, r, q.nm || b.dataset.nm, 'rank');
    }));
  }
  const mmss = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
  const rpLabel = (m) => { const d = new Date(m.at); return `${d.getMonth() + 1}/${d.getDate()} ${d.getHours()}:${String(d.getMinutes()).padStart(2, '0')}　${m.res || '途中まで'} ${(m.g || [0, 0]).join('-')}`; };
  // 相手の名前：受け口が付けた島の名前（look.nm）。前の記録や見本は「あいて」
  const oppNm = (pl) => (pl && typeof pl.nm === 'string' && pl.nm ? pl.nm.slice(0, 12) : 'あいて');
  const lookV = (pl) => ({ skin: pl && Number.isInteger(pl.skin) ? pl.skin : NPC_SKIN, look: pl && pl.look, skinBody: pl && pl.skinBody, body: pl && pl.body });
  async function replayScreen() {
    running = false; ov.hidden = false; quitBtn.hidden = true;
    ov.innerHTML = `<div class="tn-card"><h2>リプレイ</h2><p class="sub">この端末に残した、さいきんの ${RP_KEEP} 試合</p><div class="tn-rpl"><p class="tn-rec">読みこみ中…</p></div><button type="button" class="tn-go sub tn-back">もどる</button></div>`;
    ov.querySelector('.tn-back').addEventListener('click', () => startScreen());
    const list = await listReplays(), box = ov.querySelector('.tn-rpl'); if (!box) return;
    if (!list.length) { box.innerHTML = '<p class="tn-rec">まだありません（オンライン対戦のあとに残ります）</p>'; return; }
    box.innerHTML = list.map((m) => `<button type="button" class="tn-go alt tn-rpi" data-id="${esc(m.id)}"><i class="tn-face"></i><span class="nm">vs ${esc(oppNm(m.look))}</span><small>${esc(rpLabel(m))}</small></button>`).join('');
    const faces = box.querySelectorAll('.tn-face'); // 相手の顔（スキン）
    list.forEach((m, i) => faceCanvas(lookV(m.look), 24).then((c) => { if (faces[i] && faces[i].isConnected) faces[i].appendChild(c); }));
    box.querySelectorAll('.tn-rpi').forEach((b) => b.addEventListener('click', () => playReplay(b.dataset.id)));
  }
  async function playReplay(id, rObj = null, who = '', back = 'list') {
    const r = rObj || (await loadReplay(id)); if (!r || !r.d || !r.d.length) return back === 'rank' ? rankScreen() : replayScreen();
    sbNm[0].textContent = who || myName;
    const pl = r.look || {};
    setOpp({ display: 'あいて', skin: Number.isInteger(pl.skin) ? pl.skin : NPC_SKIN, look: pl.look, skinBody: pl.skinBody, body: pl.body, profile: pl.color ? { color: pl.color } : undefined }, 0x2a62d8); G.oppOnline = true;
    oppName = oppNm(pl); sbNm[1].textContent = oppName;
    running = false; ov.hidden = true; quitBtn.hidden = true; dbgEl.hidden = true; clkEl.hidden = true; trailPts.length = 0;
    VS.forEach((V) => { V.contact = null; V.aimPt = null; V.lean = null; });
    G.replay = { r, t: 0, speed: 1, paused: false, sc: -1, shown: -1, drag: false, back };
    root.classList.add('tn-replay'); rpEl.hidden = false; rpUi(); rpTick(0); resize();
  }
  function rpUi() { const P = G.replay; if (!P) return; rpEl.querySelector('.pl').textContent = P.paused ? (P.t >= P.r.dur ? 'もう一度' : '再生') : '一時停止'; rpEl.querySelector('.sp').textContent = `速さ ×${P.speed}`; rpEl.querySelector('.t').textContent = `${mmss(P.t)} / ${mmss(P.r.dur)}`; }
  function rpTick(dt) {
    const P = G.replay; if (!P) return;
    if (!P.paused && !P.drag) P.t = Math.min(P.r.dur, P.t + dt * P.speed);
    const M = replayState(P.r, P.t); if (!M) return;
    G.M = M;
    if (M.scIdx !== P.sc) { P.sc = M.scIdx; scoreUi(); }
    if (P.t >= P.r.dur && !P.paused) { P.paused = true; rpUi(); }
    const s = Math.floor(P.t); if (s !== P.shown) { P.shown = s; rpUi(); }
    if (!P.drag) rpRange.value = String(Math.round((P.t / Math.max(0.001, P.r.dur)) * 1000));
  }
  rpEl.querySelector('.pl').addEventListener('click', () => { const P = G.replay; if (!P) return; if (P.paused && P.t >= P.r.dur) { P.t = 0; trailPts.length = 0; } P.paused = !P.paused; rpUi(); });
  rpEl.querySelector('.sp').addEventListener('click', () => { const P = G.replay; if (!P) return; P.speed = P.speed === 1 ? 2 : P.speed === 2 ? 4 : 1; rpUi(); });
  rpEl.querySelector('.bk').addEventListener('click', () => { const bk = G.replay && G.replay.back; G.replay = null; G.M = null; sbNm[0].textContent = myName; root.classList.remove('tn-replay'); rpEl.hidden = true; trailPts.length = 0; resize(); if (bk === 'rank') rankScreen(); else replayScreen(); });
  rpRange.addEventListener('input', () => { const P = G.replay; if (!P) return; P.drag = true; P.t = (Number(rpRange.value) / 1000) * P.r.dur; trailPts.length = 0; rpUi(); });
  rpRange.addEventListener('change', () => { const P = G.replay; if (P) P.drag = false; });
  const NET_ERR = { daily: 'スタミナ切れ（6 時間で 1 回復）', many: '部屋を作りすぎました（1 時間あけてね）', nocode: 'そのコードの部屋はありません', 'bad code': 'そのコードの部屋はありません', full: 'その部屋はもう 2 人です', limit: 'きょうの部屋はここまでです', forbidden: '受け口の更新まち（少しあとで）', busy: 'こみあっています。少しあとで', expired: 'ログインし直してください', self: '自分の部屋には入れません', old: '受け口の更新まち（少しあとで）', 404: '受け口の更新まち（少しあとで）', 405: '受け口の更新まち（少しあとで）', 503: '受け口の更新まち（少しあとで）', 'not found': '受け口の更新まち（少しあとで）' };
  // 対戦を始める前の 2 行：ほかのタブ・アプリに移ると切れる／全画面がおすすめ（押すと全画面。右上のボタンと同じ）
  function noteHtml() { return '<p class="tn-note">ほかのタブやアプリに移ると通信が切れます</p>' + (isBig() ? '' : '<p class="tn-note"><button type="button" class="tn-note-big">全画面がおすすめです（ここか右上のボタン）</button></p>'); }
  function wireNote() { const b = ov.querySelector('.tn-note-big'); if (b) b.addEventListener('click', () => { bigBtn.click(); b.parentNode.remove(); }); }
  // いま相手を待っている部屋の数と自分のスタミナ（受け口で数える・計算する。読むだけ。メニューを開いた時と 1 分ごと。回復までの時計は 1 秒ごとに手元で進める）
  let lobbyT = 0, stT = 0;
  const hms = (ms) => { const s = Math.max(0, Math.ceil(ms / 1000)), h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60; return h ? `${h}:${String(m).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}` : `${m}:${String(s % 60).padStart(2, '0')}`; };
  function lobbyCount() {
    clearInterval(lobbyT); clearInterval(stT);
    let st = null;
    const show = () => {
      const se = ov.querySelector('.tn-st'); if (!se || ov.hidden) { clearInterval(stT); return; }
      if (!st) { se.textContent = ''; return; }
      const left = st.next ? st.next - (performance.now() - st.at) : 0;
      if (st.next && left <= 0) { st = null; upd(); return; } // 回復した：受け口の計算で読み直す
      if (st.free) { se.textContent = '大会中：何回でも対戦できます'; se.classList.remove('none'); return; }
      se.textContent = st.s >= st.max ? `対戦 のこり ${st.s}/${st.max}（満タン）` : `対戦 のこり ${st.s}/${st.max}・次の回復まで ${hms(left)}`;
      se.classList.toggle('none', st.s < 1);
    };
    const upd = async () => {
      const el = ov.querySelector('.tn-lobby'); if (!el || ov.hidden) { clearInterval(lobbyT); clearInterval(stT); return; }
      if (paused || document.hidden) return; // 見ていない間は聞かない（受け口の呼び出しは 1 日 10 万回まで）
      try {
        const j = await post('/tennis/lobby', {});
        el.textContent = j && Number.isInteger(j.waiting) ? `いま待っている部屋 ${j.waiting}` : '';
        st = j && Number.isInteger(j.st) ? { s: j.st, max: j.max || 5, next: Number(j.next) || 0, at: performance.now(), free: !!j.free } : null;
      } catch (e) { el.textContent = ''; st = null; }
      show();
    };
    upd(); lobbyT = setInterval(upd, 60000); stT = setInterval(show, 1000);
  }
  function friendScreen(err = '', code = '') {
    running = false; ov.hidden = false;
    ov.innerHTML = `<div class="tn-card"><h2>友だちと対戦</h2><p class="sub">フレンドコードで 2 人をつなぐ</p>
      <button type="button" class="tn-go tn-mk">部屋を作る</button>
      <p class="tn-or">コードを入れて入る</p>
      <div class="tn-cin"><input class="tn-code-in" maxlength="${CODE_LEN}" autocomplete="off" autocapitalize="characters" spellcheck="false" placeholder="${'・'.repeat(CODE_LEN)}" aria-label="フレンドコード" value="${esc(code)}"><button type="button" class="tn-go tn-jn">入る</button></div>
      <p class="tn-err">${esc(err)}</p>
      ${noteHtml()}<p class="tn-rec tn-st"></p><p class="tn-rec tn-lobby">いま待っている部屋 …</p>
      <button type="button" class="tn-go sub tn-back">もどる</button></div>`;
    wireNote(); lobbyCount();
    const inp = ov.querySelector('.tn-code-in'), jn = ov.querySelector('.tn-jn');
    // 大文字にする・使えない字を落とす。日本語キーボードの変換中（composition）に value を書きかえると、iPhone/iPad で字が 2 回入るので、変換が終わってから直す。カーソルの位置は保つ
    let composing = false;
    const fix = () => {
      if (!composing) {
        const v = inp.value, c = normCode(v);
        if (v !== c) { const pos = normCode(v.slice(0, inp.selectionStart == null ? v.length : inp.selectionStart)).length; inp.value = c; try { inp.setSelectionRange(pos, pos); } catch (e) { /* 取れなくてもよい */ } }
      }
      const c = normCode(inp.value); jn.disabled = !okCode(c); jn.style.opacity = jn.disabled ? '.5' : '1';
    };
    inp.addEventListener('compositionstart', () => { composing = true; });
    inp.addEventListener('compositionend', () => { composing = false; fix(); });
    inp.addEventListener('input', (e) => { if (e.isComposing) composing = true; fix(); }); fix();
    inp.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Enter' && !e.isComposing && okCode(inp.value)) { unlock(); netGo('join', normCode(inp.value)); } });
    inp.addEventListener('keyup', (e) => e.stopPropagation()); inp.addEventListener('keypress', (e) => e.stopPropagation());
    jn.addEventListener('click', () => { const c = normCode(inp.value); if (okCode(c)) { unlock(); netGo('join', c); } });
    ov.querySelector('.tn-mk').addEventListener('click', () => { unlock(); netGo('make'); });
    ov.querySelector('.tn-back').addEventListener('click', () => startScreen());
  }
  // つなぐ途中の画面には、どれにも「キャンセル」（ホスト・ゲストとも。部屋を待つ間・つなぐ間・コードで入る途中）。押すと受け口の leave で相手にも伝わる
  const CANCEL = '<button type="button" class="tn-go sub tn-cancel" style="white-space:nowrap">キャンセル</button>';
  function lobbyCard(L, kind, html) {
    ov.hidden = false; ov.innerHTML = `<div class="tn-card">${html}${CANCEL}</div>`;
    ov.querySelector('.tn-cancel').addEventListener('click', () => { if (G.lobby !== L) return; G.lobby = null; try { if (L.pc) L.pc.close(); } catch (e) { /* もう閉じた */ } L.leave(); kind === 'random' ? startScreen() : friendScreen('', kind === 'join' ? L.joinCode : ''); });
  }
  function waitScreen(L, kind) {
    lobbyCard(L, kind, kind === 'random'
      ? `<h2>だれかと対戦</h2><p class="tn-wait"><i></i>相手をさがしています…</p><p class="tn-rec">3 分まで待ちます。このまま開いておいてね</p>`
      : `<h2 class="sm">フレンドコード</h2><p class="tn-code">${esc(L.code)}</p><p class="sub">相手にこのコードを入れてもらってね</p><p class="tn-wait"><i></i>相手を待っています…</p>`);
  }
  const RTC_ERR = { ice: 'つながりません。Wi-Fi か回線をかえてみてね', noanswer: '相手から返事がありません', nobody: '今は相手がいません。コンピューターとどうぞ', reload: '画面が古いので読み込み直してね', old: '画面か受け口が古いので読み込み直してね', bye: '相手がやめました', big: '合図が大きすぎました（ネットの数が多い）', gone: '部屋が消えました（10 分）', long: '部屋が消えました（10 分）' };
  function lobbyErr(kind, code, msg) { return kind === 'random' ? startScreen(msg) : friendScreen(msg, kind === 'join' ? code : ''); }
  async function netGo(kind, code) {
    if (G.lobby) return;
    const L = makeLink(post); G.lobby = L; L.joinCode = kind === 'join' ? code : '';
    lobbyCard(L, kind, `<h2 class="sm">つないでいます…</h2>`);
    try { if (kind === 'join') await L.join(code, myLook); else await L.make(kind === 'random' ? 'random' : 'friend', myLook); } catch (e) {
      G.lobby = null; return lobbyErr(kind, code, NET_ERR[e && e.code] || ('つながりませんでした' + (e && e.code ? `（${String(e.code).slice(0, 12)}）` : '')));
    }
    if (G.lobby !== L) { L.leave(); return; } // 待つ間に「やめる」
    if (L.side === 0) waitScreen(L, kind); else lobbyCard(L, kind, `<h2 class="sm">相手とつないでいます…</h2>`);
    L.onPeer = (p) => { if (G.lobby === L && p && !p.bye) { const w = ov.querySelector('.tn-wait'); if (w && !w.dataset.in) { w.dataset.in = '1'; w.innerHTML = '<i></i>相手が来ました。つないでいます…'; } } };
    // 管理者だけ：右上に合図の段階と ICE の状態。みんな：つなぐのが 20 秒を超えたら、理由を 1 行で出す
    const stT = setInterval(() => {
      if (G.lobby !== L) { clearInterval(stT); if (!G.online) { dbgEl.hidden = true; resize(); } return; }
      if (staff && dbgEl.hidden) { dbgEl.hidden = false; resize(); }
      dbgEl.textContent = `合図 ${L.stage || '-'}・ICE ${L.pc ? L.pc.iceConnectionState : '-'}`;
      if (L.t1 && Date.now() - L.t1 > 20000) {
        const card = ov.querySelector('.tn-card'); let why = ov.querySelector('.tn-why');
        if (card && !why) { why = document.createElement('p'); why.className = 'sub tn-why'; why.style.cssText = 'white-space:nowrap;font-size:12px'; card.insertBefore(why, card.querySelector('.tn-cancel')); }
        if (why) why.textContent = !staff ? 'つながりにくいようです。もう少し待ってね' : L.gotSig ? (L.turn ? '合図は届いたが中継でもつながらない' : L.turnMsg || '合図は届いたが直接つながらない（中継なし）') : '合図が届かない（相手の画面が古い・通信）';
      }
    }, 500);
    let T;
    try { T = await connectRtc(L, { lag: lagParam() }); } catch (e) {
      if (G.lobby !== L) return;
      G.lobby = null; L.leave();
      const c = e && e.code, msg = c === 'ice' && !L.turn ? (L.turnMsg || RTC_ERR.ice) : RTC_ERR[c] || NET_ERR[c] || ('つながりませんでした' + (c ? `（${String(c).slice(0, 12)}）` : ''));
      return lobbyErr(kind === 'join' ? 'join' : kind, code, msg);
    }
    if (G.lobby !== L) { T.close(); return; }
    G.lobby = null; startOnline(L, T);
  }
  // 部屋を作った人（ホスト）が試合を回す。入った人（ゲスト）は入力を送り、ホストの snapshot・出来事で見せる（net.js）
  function startOnline(L, T) {
    const pl = L.peerLook || {};
    setOpp({ display: 'あいて', skin: Number.isInteger(pl.skin) ? pl.skin : NPC_SKIN, look: pl.look, skinBody: pl.skinBody, body: pl.body, profile: pl.color ? { color: pl.color } : undefined }, 0x2a62d8); G.oppOnline = true;
    oppName = oppNm(pl); sbNm[1].textContent = oppName;
    const host = L.side === 0;
    G.online = T; G.isHost = host; G.inbox = [];
    G.M = makeMatch({ seed: (Date.now() & 0xffff) + 1, firstServer: host ? 0 : 1, skills: ['smash', 'smash'], easy: [true, true], online: true }); // 部屋を作った人からサーブ
    G.sync = peerSync(G.M, T.send); // 打つ側が決める（自分の操作は自分の画面ですぐ）
    G.npc = { read: () => ({}) };
    G.rec = makeRecorder(); G.recLook = pl;
    G.tEnd = performance.now() + matchMs(); G.tSd = false; G.tOver = false; G.tClk = 0; G.endNote = ''; clkEl.textContent = ''; clkEl.classList.remove('hot'); clkEl.hidden = false; // 8 分の時計（ホストが正。ゲストはホストの残りに合わせる）
    if (host) T.send({ k: 'clk', l: Math.round(G.tEnd - performance.now()) }, true);
    G.lg = null; // 大会の試合（受け口の /tennis/start が lg を返した時だけ。古い受け口では今までどおり）
    if (host) L.started().then((j) => { if (j && j.error === 'daily' && G.online === T) netEnd('スタミナが足りません（6 時間で 1 回復）'); else if (j && j.lg && G.online === T) { G.lg = lgPt(j.lg); if (G.lg) T.send({ k: 'lg', lg: G.lg }, true); } }); // 1 日 5 試合は、つながって試合が始まった時に数える（ホストから 1 回。つながらなかった試みは数えない）
    clearInterval(G.iceT); G.iceT = L.turn && L.refreshMs ? setInterval(() => { if (G.online === T) L.refreshIce(T.pc); }, L.refreshMs) : 0; // 中継の資格（10 分）を 8 分ごとに出し直す
    dbgEl.hidden = !staff; dbgEl.textContent = 'つなぎ方 ' + (T.kind || '?'); resize(); // 右上の 1 行の分、押す所を下げる
    G.lastL = L; G.rkWin = null; G.rkPend = null; G.rkText = '';
    T.onMsg = (m) => { if (m && (m.k === 'rc' || m.k === 'rk')) { onRank(L, T, m); return; } if (m && m.k === 'lg') { if (!host) G.lg = lgPt(m.lg); return; } G.inbox.push(m); }; // ランキングの印は、試合が終わったあとにも届く
    T.onClose = (why) => { if (G.online === T && !(G.M && G.M.phase === 'over')) netEnd(why === 'bye' ? 'あいてが抜けました' : 'つながりが切れました'); };
    G.plan = null; G.acc = 0; G.started = true; trailPts.length = 0; G.hits = 0;
    ov.hidden = true; running = true; quitBtn.hidden = false; resize();
    showHint(host ? (touch ? '右半分を押してトス → もう一度で打つ' : 'Z でトス → もう一度 Z で打つ') : 'あいてのサーブから。右半分で打つ', 4);
    VS.forEach((V) => { V.contact = null; V.aimPt = null; V.lean = null; });
    setSkillUi(); scoreUi();
  }
  // 大会の試合を途中で抜けた時（12/19）：抜けた人 −2・残った人 不戦勝 +2（点は受け口が決める。config の tnLeague.byeWin・byeLose）
  const lgPt = (x) => (x && Number.isFinite(Number(x.win)) && Number.isFinite(Number(x.lose)) ? { win: Number(x.win), lose: Number(x.lose) } : null);
  const sgn = (n) => (n < 0 ? '−' + -n : '+' + n);
  const lgLive = () => !!(G.online && G.lg && G.lastL && !(G.M && G.M.phase === 'over'));
  quitBtn.addEventListener('click', () => {
    if (!G.online) return;
    if (lgLive()) {
      if (!confirm(`大会の試合を抜けると ${sgn(G.lg.lose)} 点になります。抜けますか？`)) return;
      const L = G.lastL; netEnd('対戦を抜けました', 'quit');
      L.quit().then((j) => { const el = ov.querySelector('.tn-ffn'); if (el && j && j.ff) el.textContent = `大会 ${sgn(Number(j.ff.p) || 0)}`; });
      return;
    }
    netEnd('対戦を抜けました', 'quit');
  });
  addEventListener('pagehide', () => { if (lgLive()) G.lastL.bye(); if (G.online) G.online.close(); if (G.lobby) G.lobby.leave(); }); // 大会の試合中に閉じた：抜けた（sendBeacon）
  // 相手と切れた・相手が抜けた（大会の試合）：受け口に伝えて、結果（不戦勝・記録しない）を出す。相手から 60 秒何も来なければ相手の負け
  async function lostFlow(L) {
    const ff = () => ov.querySelector('.tn-ff'), note = () => ov.querySelector('.tn-ffn');
    let wait = 1500;
    for (let i = 0; i < 8; i++) {
      await new Promise((r) => setTimeout(r, wait));
      const j = await L.lost();
      const a = ff(), b = note();
      if (!j || !j.ok) { if (b) b.textContent = ''; return; }
      if (j.ff) {
        const p = Number(j.ff.p) || 0;
        if (j.ff.win && a) { a.hidden = false; a.textContent = `不戦勝 ${sgn(p)}`; if (b) b.textContent = ''; clap(0.9); } else if (b) b.textContent = `大会 ${sgn(p)}`;
        return;
      }
      if (j.end) { if (b) b.textContent = j.both ? 'つながりが切れたので、記録しません' : ''; return; }
      if (b) b.textContent = '相手がもどるか待っています…';
      wait = i === 0 ? 4000 : Math.max(500, Number(j.wait) || 0) + 500; // 相手の「抜ける」が少しおくれて届く時のため、1 回目のあとは早めにもう一度
    }
  }
  function netEnd(text, how = '') {
    const T = G.online; if (!T) return;
    const lost = how !== 'quit' && lgLive();
    clearInterval(G.iceT); G.iceT = 0; saveRec('');
    G.online = null; G.sync = null; T.close(); running = false; quitBtn.hidden = true; dbgEl.hidden = true; clkEl.hidden = true; resize();
    ov.hidden = false;
    ov.innerHTML = `<div class="tn-card"><h2 class="sm">${esc(text)}</h2><p class="tn-res win tn-ff" hidden></p><p class="tn-rec tn-ffn" style="white-space:nowrap">${lost ? '結果を確かめています…' : ''}</p><button type="button" class="tn-go">メニューへ</button></div>`;
    ov.querySelector('.tn-go').addEventListener('click', () => startScreen());
    if (lost) lostFlow(G.lastL);
  }
  // 届いた物を入れる（ゲストは届いた出来事で音・点数を出す）・入力と snapshot を送る
  function netStep(dt) {
    const T = G.online, M = G.M, S = G.sync; if (!T || !M || !S) return;
    for (const m of G.inbox.splice(0)) {
      if (!m || typeof m !== 'object') continue;
      if (G.tOver && m.k !== 'pi' && m.k !== 'po') continue; // 時間切れのあとに届いた点は入れない（両方ホストの点数で終わる）
      if (m.k === 'clk') { if (!G.isHost && typeof m.l === 'number' && Number.isFinite(m.l)) { G.tEnd = performance.now() + clamp(m.l, 0, MATCH_MS) - S.rtt * 500; if (m.sd) G.tSd = true; } continue; }
      if (m.k === 'tend') { if (!G.isHost && (m.w === 0 || m.w === 1)) timeOver(m.w === 0 ? 1 : 0, m); if (G.online !== T || G.tOver) return; continue; }
      M.events = [];
      const r = S.recv(m);
      for (const e of M.events) handle(e);
      M.events = [];
      if (r === 'score') scoreUi();
      if (G.online !== T) return;
    }
    S.tick(dt);
    if (!G.tOver && M.phase !== 'over') {
      const left = G.tEnd - performance.now();
      if (G.isHost) {
        G.tClk += dt;
        if (G.tClk >= 5 && left > 0) { G.tClk = 0; T.send({ k: 'clk', l: Math.round(left) }, true); } // 5 秒ごとに残りを送る（ずれ・いじり対策：終わりはホストだけが決める）
        if (left <= 0 && !M.score.done && M.phase !== 'rally') { // ラリー中の球はその点まで
          const w = timeLeader(M.score);
          if (w >= 0) { T.send({ k: 'tend', w, g: [...M.score.games], p: [...M.score.pts] }, true); timeOver(w); return; }
          if (!G.tSd) { G.tSd = true; T.send({ k: 'clk', l: 0, sd: 1 }, true); } // 同点：次の 1 点で決める
        }
      }
      const s = Math.max(0, Math.ceil(left / 1000));
      const txt = G.tSd ? '同点・次の 1 点で決まる' : `のこり ${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
      if (clkEl.textContent !== txt) { clkEl.textContent = txt; clkEl.classList.toggle('hot', G.tSd || s <= 60); }
    }
    G.dbgT = (G.dbgT || 0) + dt;
    if (G.dbgT > 0.5) { G.dbgT = 0; dbgEl.textContent = `往復 ${Math.round(S.rtt * 1000)}ms・${T.kind || '?'}・届く ${Math.round(S.gap() * 1000)}ms`; } // 出すのは管理者だけ（dbgEl.hidden）
    if (M.phase !== 'over' && Date.now() - T.heard > PEER_LOST_MS) netEnd(T.recvN || !staff ? 'あいての通信がとぎれました' : `つながったが相手から届かない（${T.kind || '?'}）`); // つながった直後から 1 通も来ない時は、そう 1 行で
  }

  // 8 分で時間切れ：ホストが決めた勝ちと点数で、両方同じ結果画面
  function timeOver(w, m) {
    const M = G.M; if (!M || G.tOver) return;
    if (m && Array.isArray(m.g) && Array.isArray(m.p)) { M.score.games = [m.g[1] | 0, m.g[0] | 0]; M.score.pts = [m.p[1] | 0, m.p[0] | 0]; } // ゲストはホストの点数に合わせる
    G.tOver = true; G.endNote = '時間切れ（8 分）'; clkEl.hidden = true; scoreUi();
    M.events = []; M.remoteOver(w); for (const e of M.events) handle(e); M.events = [];
  }
  // ---------- 大きさ・カメラ ----------
  let W = 0, H = 0, portrait = false;
  function resize() {
    if (!standalone && !isBig()) root.style.height = Math.max(360, Math.min(900, innerHeight - 76)) + 'px'; // 遊ぶのページ：画面の高さいっぱい（上の見出しの分だけ引く）
    W = root.clientWidth; H = root.clientHeight; portrait = H > W * 1.05;
    { const rr = root.getBoundingClientRect(); let b = 0; root.classList.toggle('narrow', W < 560); /* せまい画面：「抜ける」は 2 段目（得点板の長い名前に重ならない） */ const tt = root.querySelector('.tn-top').getBoundingClientRect(), qq = quitBtn.getBoundingClientRect(), tq = { left: tt.left, bottom: Math.max(tt.bottom, qq.height ? qq.bottom : 0) }; { const nc = sb.firstElementChild.getBoundingClientRect().width, sr = sb.getBoundingClientRect(); if (nc) root.style.setProperty('--nmw', Math.max(48, Math.floor(tq.left - 8 - sr.left - (sr.width - nc) - 28)) + 'px'); } root.style.setProperty('--dbgTop', Math.round(tq.bottom - rr.top + 4) + 'px'); const ct = Math.round(sb.getBoundingClientRect().bottom - rr.top + 4); root.style.setProperty('--clkTop', ct + 'px'); root.style.setProperty('--hintTop', (clkEl.hidden ? 0 : ct + 24) + 'px'); /* 案内は「のこり」の時計の下 */ for (const el of [sb, quitBtn, root.querySelector('.tn-top'), root.querySelector('.tn-dbg'), clkEl]) if (el && !el.hidden) { const q = el.getBoundingClientRect(); if (q.height) b = Math.max(b, q.bottom - rr.top); } root.style.setProperty('--padTop', Math.round(b + 6) + 'px'); } // 左右の押す所は、上の点数・ボタンの下から
    renderer.setSize(W, H, false); camera.aspect = W / H; camera.fov = portrait ? 58 : H < 450 ? 40 : 44; camera.updateProjectionMatrix();
    root.classList.toggle('short', H < 470); root.classList.toggle('wide2', W >= 640 && H < 470);
    // ボタンの大きさ（たて・よこ・PC）
    const m = Math.min(W, H);
    const hb = clamp(m * 0.24, 70, 104), sbz = clamp(hb * 0.76, 56, 80), sk = clamp(m * 0.34, 104, 150);
    root.style.setProperty('--hb', hb + 'px'); root.style.setProperty('--sb', sbz + 'px'); root.style.setProperty('--sk', sk + 'px');
    root.style.setProperty('--bw', (hb + sbz + 14) + 'px'); root.style.setProperty('--bh', (hb * 0.45 + sbz + 4) + 'px');
  }
  const camPos = new THREE.Vector3(), camTgt = new THREE.Vector3();
  let shake = 0, netWob = 0;
  function placeCamera(dt, first) {
    const M = G.M, px = M ? M.players[0].x : 0, pz = M ? M.players[0].z : COURT.halfL;
    const back = Math.max(0, pz - COURT.halfL) * 0.6;
    let pos, tgt;
    if (portrait) { pos = new THREE.Vector3(px * 0.25, 14.5, COURT.halfL + 10.5 + back); tgt = new THREE.Vector3(px * 0.18, 0, 1.2 + back * 0.5); }
    else if (H < 470) { pos = new THREE.Vector3(px * 0.4, 17, COURT.halfL + 10.5 + back); tgt = new THREE.Vector3(px * 0.3, 0, 1.4 + back); }
    else { pos = new THREE.Vector3(px * 0.4, 9.6, COURT.halfL + 10.2 + back); tgt = new THREE.Vector3(px * 0.3, 0, 0.8 + back * 0.5); }
    if (first) { camPos.copy(pos); camTgt.copy(tgt); } else { const k = Math.min(1, dt * 4); camPos.lerp(pos, k); camTgt.lerp(tgt, k); }
    camera.position.copy(camPos);
    if (shake > 0) { camera.position.x += (Math.random() - 0.5) * shake; camera.position.y += (Math.random() - 0.5) * shake; shake = Math.max(0, shake - dt * 0.8); }
    camera.lookAt(camTgt);
  }

  // ---------- オンラインの球の見え方（ゲストの画面だけ。net.js の makeVis） ----------
  const vis = makeVis();

  // ---------- 毎コマ ----------
  const STEP = 1 / 60, _cam = new THREE.Vector3(), _a = new THREE.Vector3(), _b = new THREE.Vector3(), _n = new THREE.Vector3(), _hw = new THREE.Vector3();
  let last = 0;
  let simT = 0;
  function frame() {
    // 確かめ用：api.manualDt を入れると、時計ではなく決まった間で進む（撮影用）
    let t, dt;
    if (api.manualDt) { simT += api.manualDt; t = simT; dt = api.manualDt; } else { t = clock.getElapsedTime(); dt = Math.min(0.05, t - last); last = t; }
    curT = t;
    if (G.replay) rpTick(dt);
    const M = G.M;
    if (M && running) {
      const S = G.online ? G.sync : null;
      G.acc += dt;
      while (G.acc >= STEP) {
        G.acc -= STEP;
        const inMe = readMe(M), inNpc = G.npc.read(M, 1);
        if (NO_SKILL) inNpc.skill = false;
        M.step(STEP, [inMe, inNpc]);
        if (S) S.after(M.events);
        for (const e of M.events) handle(e);
      }
      if (G.online) netStep(dt);
      if (G.rec && G.online) G.rec.sample(M); // 見返し用に端末へ記録（20 回／秒）
      setSkillUi(); hitLabel();
    } else if (M && M.phase === 'over') {
      // 終わったあとも、村人は少し動く（止まった画面にしない）
      M.step(STEP, [{}, {}]);
    }
    // 村人
    if (M) for (let i = 0; i < 2; i++) {
      const p = M.players[i], V = VS[i];
      // 踏みこみ：ラケットの面の真ん中を、当たる球の所へ（届かない分だけ。0.45 まで）
      if (p.swing && (V.contact || V.aimPt)) {
        if (!V.lean || V.leanFrom !== (V.contact || V.aimPt)) {
          const tgt = V.contact || V.aimPt; V.lean = null; poseFor(V, p, M, t, 0, p.swing.hit ? p.swing.contact : 0.5);
          V.ch.updateMatrixWorld(true); V.racket.userData.head.getWorldPosition(_hw);
          const dx = tgt.x - _hw.x, dz = tgt.z - _hw.z, d = Math.hypot(dx, dz), k = d > 0.45 ? 0.45 / d : 1;
          // 当たる時の振りの角度で測る（今の角度ではなく）
          V.lean = { x: dx * k * 0.85, z: dz * k * 0.85 }; V.leanFrom = tgt;
        }
      } else if (!p.swing) { V.lean = null; V.leanFrom = null; }
      poseFor(V, p, M, t, dt);
      // 自分の人は、名前が分かるよう少しだけ上に印（ない）。体の向きは match.js（進む向き）
    } else for (let i = 0; i < 2; i++) { const V = VS[i]; V.ch.position.set(i ? 1.2 : -1.2, 0, i ? -COURT.halfL - 0.4 : COURT.halfL + 0.4); V.ch.rotation.y = facingYaw(i); animate(V.ch, 'idle', t); }
    // 球と影
    const bp = M ? M.ball.p : { x: -1.2 + 0.4, y: 1, z: COURT.halfL };
    const showBall = !!M && !(M.phase === 'over');
    ball.visible = showBall; shadow.visible = showBall;
    if (M && M.held) { // 手に持っている時は、左手の先に
      const sv = VS[M.score.server], lh = sv.ch.userData.parts.larm; sv.ch.updateMatrixWorld(true); _a.set(0, -0.72, 0.06); lh.localToWorld(_a); ball.position.copy(_a);
    } else { const vp = vis(M, bp, t, !!G.online); ball.position.set(vp.x, vp.y, vp.z); }
    if (M) { const v = M.ball.v, sp = Math.hypot(v.x, v.z); ball.rotation.x -= (v.z / COURT.ballR) * dt * 0.25; ball.rotation.z += (v.x / COURT.ballR) * dt * 0.25; void sp; }
    shadow.position.set(ball.position.x, 0.016, ball.position.z);
    { const h = Math.max(0, ball.position.y - COURT.ballR); shadow.material.opacity = clamp(0.45 - h * 0.08, 0.12, 0.45); shadow.scale.setScalar(1 + h * 0.18); }
    // 落ちる所の印（打った球が最初にはねる所。入らない予想は赤い×）
    if (M && M.pred && M.live && M.judging && M.bounces === 0) {
      mark.visible = true; mark.position.set(M.pred.x, 0, M.pred.z);
      const col = 0xffe14a; // イン／アウトは、はねた時に（落ちる前の印では分からない）
      markRing.material.color.setHex(col); markDot.material.color.setHex(col); markDot.visible = true; markX.visible = false;
      const left = Math.max(0, M.pred.t - M.t), s = 1 + Math.min(1.2, left * 0.9) + Math.sin(t * 12) * 0.04;
      markRing.scale.setScalar(s); markRing.material.opacity = 0.55 + 0.4 * (1 - Math.min(1, left));
    } else mark.visible = false;
    // 軌跡
    if (M && M.live && !M.held) { trailPts.unshift(ball.position.clone()); if (trailPts.length > TN) trailPts.length = TN; } else if (trailPts.length) trailPts.pop();
    { const P = tGeo.attributes.position.array, C = tGeo.attributes.color.array; camera.getWorldPosition(_cam);
      for (let i = 0; i < TN; i++) {
        const q = trailPts[Math.min(i, trailPts.length - 1)] || ball.position, q2 = trailPts[Math.min(i + 1, trailPts.length - 1)] || q;
        _a.subVectors(q, q2); if (_a.lengthSq() < 1e-8) _a.set(0, 0, 1); _b.subVectors(_cam, q); _n.crossVectors(_a, _b).normalize();
        const u = i / (TN - 1), w = COURT.ballR * 0.9 * trailW * (1 - u), f = trailPts.length > 1 ? trailK * Math.pow(1 - u, 1.4) : 0;
        P.set([q.x + _n.x * w, q.y + _n.y * w, q.z + _n.z * w, q.x - _n.x * w, q.y - _n.y * w, q.z - _n.z * w], i * 6);
        C.set([trailCol.r * f, trailCol.g * f, trailCol.b * f, trailCol.r * f, trailCol.g * f, trailCol.b * f], i * 6);
      }
      tGeo.attributes.position.needsUpdate = true; tGeo.attributes.color.needsUpdate = true; }
    // 輪と粒
    for (let i = rings.length - 1; i >= 0; i--) { const r = rings[i], k = (t - r.t0) / r.life; if (k >= 1) { scene.remove(r.m); r.m.material.dispose(); rings.splice(i, 1); continue; } const s = 0.15 + r.size * (1 - Math.pow(1 - k, 2.2)); r.m.scale.setScalar(s); r.m.material.opacity = r.op * (1 - k); if (!r.flat) r.m.quaternion.copy(camera.quaternion); }
    for (let i = circles.length - 1; i >= 0; i--) { const r = circles[i], k = (t - r.t0) / r.life; if (k >= 1) { scene.remove(r.m); r.m.material.dispose(); circles.splice(i, 1); continue; } r.m.scale.setScalar(r.size * (0.35 + 0.65 * (1 - Math.pow(1 - Math.min(1, k * 2.5), 3)))); r.m.material.opacity = Math.min(1, k * 6) * (1 - Math.max(0, (k - 0.55) / 0.45)); if (r.flat) r.m.rotation.z = k * 2.2; else { r.m.quaternion.copy(camera.quaternion); r.m.rotateZ(-k * 2.6); } }
    for (let i = sparks.length - 1; i >= 0; i--) { const s = sparks[i], k = (t - s.t0) / 0.6; if (k >= 1) { scene.remove(s.m); s.m.material.dispose(); sparks.splice(i, 1); continue; } s.v.y -= 9 * dt; s.m.position.addScaledVector(s.v, dt); s.m.material.opacity = 1 - k; }
    // ネットのゆれ
    if (netWob > 0) { court.netMesh.position.z = Math.sin(t * 45) * 0.06 * netWob; netWob = Math.max(0, netWob - dt * 2.2); } else court.netMesh.position.z = 0;
    placeCamera(dt, false);
    if (!api.noRender) renderer.render(scene, camera);
  }

  // ---------- 出す・止める ----------
  const ro = typeof ResizeObserver === 'function' ? new ResizeObserver(() => resize()) : null;
  if (ro) ro.observe(root); addEventListener('resize', resize);
  resize(); placeCamera(0, true);
  renderer.setAnimationLoop(frame);
  if (start === 'lg' && post && (staff || lg) && !lgHide) leagueScreen(); else startScreen();
  const api = {
    get M() { return G.M; }, G, get VS() { return VS; }, ball, startOnline, netGo, friendScreen, waitScreen, makeRacket, camera, renderer, scene, startMatch, startScreen, leagueScreen, handle, frame, input, makeNpc, manualDt: 0, clockNow: () => clock.getElapsedTime(),
    pause(on) { paused = !!on; renderer.setAnimationLoop(on ? null : frame); if (!on) { clock.getDelta(); last = clock.getElapsedTime(); resize(); } },
    destroy() { unZoomLock(); if (G.online) G.online.close(); if (G.lobby) G.lobby.leave(); renderer.setAnimationLoop(null); removeEventListener('keydown', onKey); removeEventListener('keyup', onKey); removeEventListener('resize', resize); if (ro) ro.disconnect(); renderer.dispose(); host.innerHTML = ''; },
  };
  window.TENNIS = api; // 確かめ用
  return api;
}

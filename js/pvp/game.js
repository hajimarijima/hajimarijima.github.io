// 対戦（pvp.html・ためし。管理者だけ）の画面：あいてをえらぶ → リアルタイムの 3D 乱闘（足場の上で 1 対 1）→ 勝ち負け。
//   決まりは js/pvp/rules.js（1/60 秒ずつ step）。入力を作る所は js/pvp/opponent.js（自分＝キーボードかスマホのスティックとボタン、相手＝NPC）。
//   人どうしにする時は、相手の入力（makeOpponent が返す read・dispose）を通信のものに替えるだけ。
//   見た目：自分のキャラ（スキン・装備・王冠）と村人。歩く時は進む向きを向く。止まっている時は相手を向く（少しカメラ側へ）。
//   足場には上からだけ乗る・横と下からは入れない（rules.js）ので、めり込まない。
//   技：ため→振り→残心の体の動き（js/pvp/pose.js）・武器の軌跡・当たった火花・ヒットストップ・ダメージの数字。スキルは足元の魔法陣から出す（js/pvp/fx.js）。
//   カメラは自分のキャラの少し後ろ・上から（向きは回さない・同じ距離・位置だけ付いていく）。舞台は stage.js の「戦場」。強い技が当たった時だけ、ほんの一瞬（0.2 秒）小さくはねる。
//   相手が画面の外にいる時は、画面のふちに相手のいる向きの矢印を出す。場外はない（ふちに柵・岩の壁。体力 0 でダウン）。
import * as THREE from 'three';
import * as R from './rules.js';
import { npcInput, keyInput, padInput, mixInput, KEYS } from './opponent.js';
import { makeCharacter, setArmor, animate } from '../character.js';
import { dress, holdPose, GEAR } from '../dungeon/gear.js';
import { spriteOf } from '../dungeon/sprites.js';
import { sfx, unlockSfx } from '../dungeon/sfx.js';
import { LIC } from '../dungeon/lic.js';
import { JOB, JOB_KEYS } from '../jobs/data.js';
import { makeFx, makeTrail, makeGuardLight, jobFx } from './fx.js';
import { styleOf, attackKey, applyKey, clearKey } from './pose.js';
import { buildWorld } from './stage.js';
import { padLayout } from './padlayout.js';

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const svg = (n, s = 20, c = 'currentColor') => { const I = LIC[n]; return I ? `<svg viewBox="0 0 24 24" width="${s}" height="${s}" fill="none" stroke="${c}" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${I.d}</svg>` : ''; };
const BACK = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m12 19-7-7 7-7"/><path d="M19 12H5"/></svg>';
const V3 = THREE.Vector3;
// スマホの丸ボタン（k・絵・字）。並びは CSS（.pv-b[data-k]）で扇の形に置く
// スマホのボタンの絵（太く塗った絵。白＝面、.ac＝ボタンの色の差し色）。スキルは職業ごと
const SWORD = '<path d="M20 1.4 22.6 4 12 14.6 8.8 15.2 9.4 12Z"/><path d="M5.2 11.4 7.4 9.2 14.8 16.6 12.6 18.8Z"/><path d="M7.6 15 9 16.4 5.4 20 4 18.6Z"/><path d="M3.4 18.2a2 2 0 1 1 0 4a2 2 0 1 1 0-4Z"/>';
const SHIELD = '<path d="M12 2 20.5 5.2V11c0 5.4-3.6 9.3-8.5 11-4.9-1.7-8.5-5.6-8.5-11V5.2Z"/>';
const ICON = {
  atk: SWORD,
  strong: '<path d="M17.4 1.2 22.8 6.6 12.6 16.8 7.2 11.4Z"/><path d="M4 10.6 6.2 8.4 15.6 17.8 13.4 20Z"/><path d="M7.4 15 9 16.6 5.2 20.4 3.6 18.8Z"/><path d="M2.8 18.8a2 2 0 1 1 0 4a2 2 0 1 1 0-4Z"/><path class="ac" d="M4.6.6 5.8 3.4 8.6 2.6 6.8 4.8 8.8 7 6 6.4 5 9.2 4.4 6.2 1.4 6.4 3.8 4.6 2 2.2 4.8 3.2Z"/>',
  jump: '<path d="M12 2.2 20.8 11.4H15.6V18H8.4V11.4H3.2Z"/><path d="M7.6 19.6H16.4V22.2H7.6Z"/>',
  guard: SHIELD + '<path class="ac" d="M12 6 16.6 7.8V11.2c0 3.1-1.9 5.6-4.6 6.8Z"/>',
  sk_sword: '<path d="M17 5.2 18.8 7 10 15.8 8.2 16.2 8.6 14.4Z"/><path d="M5 12.6 6.4 11.2 12.8 17.6 11.4 19Z"/><path d="M7.2 16 8 16.8 4.8 20 4 19.2Z"/><path class="ac" d="M19.6.6l1 2.5 2.5 1-2.5 1-1 2.5-1-2.5-2.5-1 2.5-1Z"/>',
  sk_knight: SHIELD + '<path class="ac" d="M13.4 5.4 8.2 12.6h3.4L10.4 18.6l5.6-7.8h-3.4Z"/>',
  sk_bow: '<path d="M5.6 2.2C14 4.8 17.8 12.2 14.6 22l-1.9-.6C15.6 12.8 12.6 6.8 5 4.1Z"/><path d="M5 3.4 6.1 3 14.2 21.4 13.1 21.8Z"/><path d="M2.4 12.3H17.6V13.9H2.4Z"/><path class="ac" d="M17 10.2 22 13.1 17 16Z"/><path d="M1.4 10.4 4.6 12.3H1.4Z"/><path d="M1.4 15.8 4.6 13.9H1.4Z"/>',
  sk_mage: '<path d="M3.6 20.8 5.2 22.4 14.8 12.8 13.2 11.2Z"/><path class="ac" d="M17.4 1.6c.4 2.4 3.6 3.3 3.6 6.5a3.8 3.8 0 0 1-7.6 0c0-1.7.9-2.5 1.7-3.4.2 1.2.8 1.7 1.5 1.8-.3-1.8.1-3.6.8-4.9Z"/>',
  sk_hex: '<path d="M12 3a7.6 7.6 0 1 1 0 15.2a7.6 7.6 0 1 1 0-15.2Z"/><path class="ac" d="M14.6 6.4a5 5 0 1 0 0 8.4a4.2 4.2 0 1 1 0-8.4Z"/><path d="M7.4 19.6H16.6L17.6 22.4H6.4Z"/>',
  sk_cleric: '<path d="M10.9 9.4H13.1V22.4H10.9Z"/><path class="ac" d="M12 .8 13.4 4.4 17 5.8 13.4 7.2 12 10.8 10.6 7.2 7 5.8 10.6 4.4Z"/>',
};
const icon = (k, s) => `<svg viewBox="0 0 24 24" width="${s}" height="${s}" aria-hidden="true" fill="#fff" stroke="#1a0c06" stroke-width="1.9" stroke-linejoin="round" paint-order="stroke">${ICON[k] || ''}</svg>`;
const PADB = [['guard', 'ガード'], ['skill', 'スキル'], ['jump', 'ジャンプ'], ['strong', '強'], ['atk', '弱']];
const LOCK_KEY = 'town.pvp.lock'; // いつも相手を見る（入・切）
const JOB_KEY = 'town.pvp.job', NJOB_KEY = 'town.pvp.npcjob'; // えらんだ職業（自分・相手）
const slotOf = (k) => (k || '').replace(/^[bmhkc]_/, ''); // 職業ごとの技 → もとの技（b_fs → fs）
const HEAVY = new Set(['fs', 'us', 'ds', 'dair', 'jab3']);
const GATHER = { sword: 'spark', knight: 'spark', bow: 'spark', mage: 'orb', hex: 'swirl', cleric: 'orb' }; // ための粒の形（職業ごと）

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
/* えらぶ画面：じぶん／あいて の切り替え・職業・技の一覧 */
.pv-tabs{flex:none;display:grid;grid-template-columns:1fr 1fr;gap:6px;margin-top:4px}
.pv-tab{height:36px;border-radius:12px;border:2px solid #4a3a66;background:#241a36;color:#cbbfe8;font:inherit;font-size:15px;font-weight:900;white-space:nowrap;cursor:pointer;box-shadow:0 3px 0 #0a0612}
.pv-tab.on{border-color:#ffc84a;color:#fff4c0;background:linear-gradient(170deg,#4a3618,#2a1e12)}
.pv-pane{display:flex;flex-direction:column;gap:8px}
.pv-pane[hidden]{display:none}
.pv-jobs{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:6px}
.pv-job{display:flex;flex-direction:column;align-items:center;gap:0;padding:4px 4px 6px;border-radius:14px;border:2px solid #4a3a66;background:linear-gradient(170deg,#2a2040,#1a1428);color:inherit;font:inherit;cursor:pointer;box-shadow:0 3px 0 #0a0612}
.pv-job.on{border-color:var(--jc);background:linear-gradient(170deg,#3e2e58,#1e1630);box-shadow:0 0 0 2px var(--jc),0 3px 0 #0a0612}
.pv-job img{width:46px;height:52px;object-fit:contain;filter:drop-shadow(0 3px 2px #0008)}
.pv-job b{font-size:13px;white-space:nowrap}
.pv-info{display:flex;flex-direction:column;gap:6px;padding:8px 10px;border-radius:16px;background:linear-gradient(160deg,#2e2246,#1e1630);border:2px solid #5a4680;box-shadow:inset 0 2px 0 #ffffff14,0 3px 0 #0a0612}
.pv-ih{display:flex;align-items:center;gap:10px;min-width:0}
.pv-ih img{flex:none;width:54px;height:62px;object-fit:contain;filter:drop-shadow(0 3px 2px #0008)}
.pv-ih div{min-width:0;display:flex;flex-direction:column;gap:2px}
.pv-ih b{font-size:16px;white-space:nowrap}
.pv-ih small{font-size:12px;color:#cbbfe8;font-weight:700;white-space:nowrap}
.pv-desc{margin:0;font-size:12px;color:#fff2c8;font-weight:800;white-space:nowrap}
.pv-mt{width:100%;border-collapse:separate;border-spacing:3px;table-layout:fixed}
.pv-mt th{font-size:11px;color:#cbbfe8;font-weight:900;white-space:nowrap;padding:0}
.pv-mt th:first-child{width:40px;text-align:left}
.pv-mt td{padding:4px 1px;border-radius:8px;background:#140e20;font-size:11px;font-weight:800;text-align:center;white-space:nowrap;letter-spacing:-.02em}
.pv-mt td.sk{background:#2a1c44;color:#fff0c0;box-shadow:inset 0 0 0 1px var(--jc)}
.pv-mt td.dim{color:#7e70a0}
.pv-njobs{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:6px}
.pv-nj{height:34px;padding:0 2px;border-radius:12px;border:2px solid #4a3a66;background:#241a36;color:#e6dcff;font:inherit;font-size:13px;font-weight:900;white-space:nowrap;cursor:pointer;box-shadow:0 2px 0 #0a0612}
.pv-nj.on{border-color:#ffc84a;color:#fff4c0;background:#4a3618}
.pv-chg{position:absolute;inset:-8px;border-radius:50%;pointer-events:none;opacity:0;background:conic-gradient(var(--c1) calc(var(--chg,0)*360deg),transparent 0);-webkit-mask:radial-gradient(circle,transparent 58%,#000 59%);mask:radial-gradient(circle,transparent 58%,#000 59%);filter:drop-shadow(0 0 4px var(--glow));transition:opacity .1s}
.pv-b.chg .pv-chg{opacity:1}
.pv-b.full .pv-chg{background:conic-gradient(#fff 360deg,transparent 0);box-shadow:0 0 14px #fff,0 0 22px var(--glow)}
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
.pv-card{min-width:0;max-width:48%;width:200px;display:flex;flex-direction:column;gap:1px;padding:5px 10px 6px;border-radius:14px;background:#140e20d8;border:2px solid #5a4680}
.pv-card.b{align-items:flex-end;text-align:right;border-color:#a05050}
.pv-card.a{border-color:#4a7ad0}
.pv-cn{margin:0;display:flex;align-items:baseline;gap:6px;min-width:0;max-width:100%;white-space:nowrap}
.pv-card.b .pv-cn{flex-direction:row-reverse}
.pv-cn b{font-size:13px;overflow:hidden;text-overflow:ellipsis;min-width:0}
.pv-cn span{flex:none;font-size:11px;color:#cbbfe8;font-weight:800}
.pv-cp{margin:3px 0 1px;display:flex;align-items:center;gap:6px;width:100%;white-space:nowrap}
.pv-card.b .pv-cp{flex-direction:row-reverse}
.pv-hp{position:relative;flex:1;min-width:70px;width:130px;height:14px;border-radius:8px;background:#0a0612;border:2px solid #f2e2a8c0;box-shadow:inset 0 2px 3px #000a;overflow:hidden}
.pv-hp i{position:absolute;left:0;top:0;bottom:0;width:100%;border-radius:6px;background:linear-gradient(180deg,#b8ffa8,#3ac85a 55%,#1a8a3a);transition:width .15s}
.pv-hp i.mid{background:linear-gradient(180deg,#fff0a0,#f0c030 55%,#b08010)}
.pv-hp i.low{background:linear-gradient(180deg,#ffb0a0,#f04a3a 55%,#a01a10)}
.pv-hp b{position:absolute;left:0;top:0;bottom:0;background:#ffffffb0;transition:width .6s ease-in .25s;border-radius:6px}
.pv-card.b .pv-hp i,.pv-card.b .pv-hp b{left:auto;right:0}
.pv-arw{position:absolute;z-index:2;width:34px;height:34px;margin:-17px 0 0 -17px;pointer-events:none;display:none;filter:drop-shadow(0 2px 2px #000a)}
.pv-arw.on{display:block}
.pv-st{display:flex;gap:2px;color:#ff7a8a}
.pv-st i{display:block;width:14px;height:14px;opacity:.25}.pv-st i.on{opacity:1}
.pv-big{position:absolute;left:50%;top:42%;z-index:3;transform:translate(-50%,-50%);pointer-events:none;white-space:nowrap;font-size:44px;font-weight:900;color:#fff;text-shadow:0 3px 0 #000,0 0 14px #000;animation:pvbig 1.1s ease-out forwards}
.pv-big.ko{color:#ffd84a}
@keyframes pvbig{0%{opacity:0;scale:1.8}15%{opacity:1;scale:1}75%{opacity:1}100%{opacity:0;scale:1.05}}
.pv-keys{flex:none;margin:6px 0 0;height:30px;display:flex;align-items:center;justify-content:center;gap:14px;font-size:13px;font-weight:800;color:#e2d8f6;white-space:nowrap;overflow:hidden}
.pv-keys span{display:inline-flex;align-items:center;gap:5px;white-space:nowrap}
.pv-keys kbd{display:inline-block;min-width:22px;padding:3px 6px;border-radius:6px;background:#2a2040;border:1px solid #5a4680;border-bottom-width:3px;font:inherit;font-size:12px;color:#fff;text-align:center}
/* スマホの操作：舞台の上に重ねる。左下＝指を置いた所に出るスティック・右下＝丸いボタンを扇の形に。
   ボタンは金・銀の縁（上が明るい金属）＋色の面（上が明るい）＋上半分のツヤ＋下の厚み。押すと沈んで光り、光の輪が広がる */
.pv-pad{position:absolute;inset:0;z-index:3;pointer-events:none}
.pv-stick{position:absolute;left:0;bottom:0;width:calc(100% - 238px);min-width:110px;height:48%;pointer-events:auto;touch-action:none}
.pv-base{position:absolute;left:18px;bottom:22px;width:108px;height:108px;border-radius:50%;background:radial-gradient(circle,#0c081838 0 50%,#0c08187a 51% 100%);box-shadow:0 0 0 3px #f2e2a8d0,0 0 0 5px #8a6a26c0,inset 0 0 0 2px #ffffff40,inset 0 8px 16px #0008,0 6px 12px #0007;transition:opacity .2s;opacity:.85;pointer-events:none}
.pv-base::before{content:"";position:absolute;inset:14px;border-radius:50%;border:2px dashed #ffffff30}
.pv-stick.on .pv-base{opacity:1;transition:none}
.pv-knob{position:absolute;left:50%;top:50%;width:52px;height:52px;transform:translate(-50%,-50%);border-radius:50%;background:radial-gradient(circle at 36% 28%,#ffffff 0,#fff3c8 14%,#e4b44a 48%,#8a5a16 88%,#5a3a0a 100%);box-shadow:0 0 0 2px #fff2b8,0 0 0 3.5px #6a4410,inset 0 -5px 8px #0005,0 5px 10px #000a;pointer-events:none}
.pv-btns{position:absolute;right:max(8px,env(safe-area-inset-right));bottom:10px;width:236px;height:208px;pointer-events:none}
.pv-b{--c1:#ffb070;--c2:#f0602a;--c3:#7a1a08;--r1:#fff4c4;--r2:#e2b04a;--r3:#7a5214;--glow:#ffc080;position:absolute;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:0;padding:0;width:60px;height:60px;border:0;border-radius:50%;background:linear-gradient(160deg,var(--r1) 0%,var(--r2) 32%,var(--r3) 62%,var(--r2) 88%,var(--r1) 100%);color:#fff;font-family:inherit;font-weight:900;font-size:10px;line-height:1;white-space:nowrap;touch-action:none;pointer-events:auto;box-shadow:0 4px 0 #1a0c06c0,0 7px 12px #0009;transition:transform .07s,box-shadow .07s,filter .07s;-webkit-tap-highlight-color:transparent}
.pv-b::before{content:"";position:absolute;inset:4px;border-radius:50%;background:radial-gradient(circle at 50% 30%,var(--c1) 0%,var(--c2) 52%,var(--c3) 100%);box-shadow:inset 0 -7px 10px #0007,inset 0 2px 2px #ffffff80;transition:filter .07s}
.pv-b::after{content:"";position:absolute;left:16%;right:16%;top:7%;height:40%;border-radius:50% 50% 46% 46%/62% 62% 38% 38%;background:linear-gradient(180deg,#ffffffb8,#ffffff14);pointer-events:none}
.pv-b svg{position:relative;z-index:1;flex:none;filter:drop-shadow(0 2px 0 #0007)}
.pv-b span{position:relative;z-index:1;margin-top:1px;color:#fff;text-shadow:1px 0 0 #1a0c06,-1px 0 0 #1a0c06,0 1px 0 #1a0c06,0 -1px 0 #1a0c06,1px 1px 0 #1a0c06,-1px 1px 0 #1a0c06,0 2px 2px #000a;letter-spacing:.02em}
.pv-b .ac{fill:var(--c2)}
.pv-b.on{transform:translateY(3px) scale(.95);box-shadow:0 1px 0 #1a0c06c0,0 0 16px var(--glow),0 0 4px #fff}
.pv-b.on::before{filter:brightness(1.3) saturate(1.15)}
.pv-rip{position:absolute;inset:-3px;border-radius:50%;border:3px solid var(--glow);box-shadow:0 0 10px var(--glow);pointer-events:none;z-index:3;animation:pvrip .42s ease-out forwards}
@keyframes pvrip{from{transform:scale(.92);opacity:1}to{transform:scale(1.6);opacity:0}}
.pv-b[data-k="atk"]{right:12px;bottom:12px;width:82px;height:82px;font-size:12px}
.pv-b[data-k="strong"]{--c1:#ff8a9a;--c2:#c8183c;--c3:#460414;--glow:#ff6a8a;right:104px;bottom:6px}
.pv-b[data-k="skill"]{right:98px;bottom:84px}
.pv-b[data-k="jump"]{--c1:#a8f4b0;--c2:#2aa84a;--c3:#0a4418;--r1:#ffffff;--r2:#c8d0e0;--r3:#5a6478;--glow:#a8f4b0;right:16px;bottom:104px}
.pv-b[data-k="guard"]{--c1:#eaf6ff;--c2:#6a92c4;--c3:#1a3052;--r1:#ffffff;--r2:#c8d0e0;--r3:#5a6478;--glow:#cfe8ff;right:170px;bottom:148px;width:54px;height:54px}
/* ボタンの設定（js/pvp/padlayout.js）：動かした後は舞台の左上からの場所で置く。編集中は幕と上の帯（1 行ずつ） */
.pv-pad.cus .pv-btns{inset:0;width:auto;height:auto}
.pv-pad.cus .pv-stick{right:auto;bottom:auto;min-width:0}
.pv-pad.cus .pv-b{right:auto;bottom:auto}
.pv-pad.edit .pv-base{opacity:1}
.pv-sel{outline:3px dashed #ffd84a;outline-offset:4px}
.pv-set{flex:none;display:grid;place-items:center;width:38px;height:34px;padding:0;border-radius:12px;background:#2a2040;border:2px solid #4a3a66;color:#e6dcff;cursor:pointer}
.pv-ed{position:absolute;inset:0;z-index:4;touch-action:none;background:#0a061230}
.pv-edbar{position:absolute;left:8px;right:8px;top:8px;display:flex;flex-direction:column;gap:6px;padding:8px;border-radius:14px;background:#140e20ee;border:2px solid #5a4680;box-shadow:0 3px 0 #0a0612}
.pv-edr{display:flex;align-items:center;gap:6px;min-width:0;white-space:nowrap}
.pv-edr b{font-size:15px;font-weight:900;white-space:nowrap}
.pv-edb{flex:none;height:34px;padding:0 12px;border-radius:10px;border:2px solid #4a3a66;background:#241a36;color:#e6dcff;font:inherit;font-size:14px;font-weight:900;white-space:nowrap;cursor:pointer}
.pv-edb.ok{border:0;padding:0 18px;background:linear-gradient(180deg,#ffb84a,#f08a24);color:#3a1c00;box-shadow:inset 0 2px 0 #fff6,0 3px 0 #9a4a10}
.pv-edn{flex:none;min-width:5.2em;font-size:14px;font-weight:900;color:#ffd27a;white-space:nowrap}
.pv-eds{flex:none;width:34px;height:34px;padding:0;border-radius:50%;border:2px solid #5a4680;background:#2a2040;color:#fff;font:inherit;font-size:18px;font-weight:900;line-height:1;cursor:pointer}
.pv-edrg{flex:1;min-width:60px;accent-color:#ffc84a}
.pv-edv{flex:none;width:3.2em;text-align:right;font-size:13px;font-weight:800;white-space:nowrap;font-variant-numeric:tabular-nums}
@media (orientation:landscape){.pv-edbar{flex-direction:row;align-items:center;gap:14px}.pv-edr{flex:1}}
@media (max-width:440px){.pv-bt .pv-top h1{display:none}}
/* スキルの待ち時間：暗い幕が時計回りに晴れていく。使えるようになったらキラッと光る */
.pv-cdm{position:absolute;inset:4px;z-index:2;border-radius:50%;background:conic-gradient(#0000 calc(var(--cd,1) * 1turn),#08041ac8 0);opacity:0;pointer-events:none}
.pv-b.cd .pv-cdm{opacity:1}
.pv-b.cd{filter:saturate(.55)}
.pv-b.ready{animation:pvready .55s ease-out}
.pv-b.ready::after{animation:pvsheen .55s ease-out}
@keyframes pvready{0%{box-shadow:0 4px 0 #1a0c06c0,0 0 0 0 #fff,0 0 26px #fff}60%{box-shadow:0 4px 0 #1a0c06c0,0 0 0 8px #fff0,0 0 18px var(--glow)}100%{box-shadow:0 4px 0 #1a0c06c0,0 7px 12px #0009}}
@keyframes pvsheen{0%{background:linear-gradient(180deg,#fff,#fff8)}100%{background:linear-gradient(180deg,#ffffffb8,#ffffff14)}}
/* ダメージの数字：当たった所に少し跳ねて出る */
.pv-dmg{position:absolute;z-index:2;pointer-events:none;white-space:nowrap;font-weight:900;font-size:22px;line-height:1;color:#fff;text-shadow:2px 0 0 #2a0a00,-2px 0 0 #2a0a00,0 2px 0 #2a0a00,0 -2px 0 #2a0a00,2px 2px 0 #2a0a00,-2px 2px 0 #2a0a00,0 4px 4px #000a;animation:pvdmg .75s ease-out forwards}
.pv-dmg.big{font-size:30px;color:#ffd84a}
.pv-dmg.sk{color:#bfe6ff}
@keyframes pvdmg{0%{transform:translate(-50%,-50%) scale(.4);opacity:0}18%{transform:translate(-50%,calc(-50% - 22px)) scale(1.3);opacity:1}34%{transform:translate(-50%,calc(-50% - 14px)) scale(1)}80%{opacity:1}100%{transform:translate(-50%,calc(-50% - 34px)) scale(.95);opacity:0}}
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
@media (min-height:780px) and (max-width:759px){.pv-job{padding:6px 4px 8px}.pv-job img{width:58px;height:66px}.pv-ih img{width:64px;height:74px}.pv-mt td{padding:7px 1px;font-size:12px}.pv-mt th{font-size:12px}.pv-info{gap:8px;padding:10px 10px}.pv-desc{font-size:13px}.pv-nj{height:40px}} /* 縦に長いスマホ：大きく見せて下をあまらせない */
@media (max-height:720px) and (max-width:759px){.pv-job img{width:36px;height:40px}.pv-ih img{width:44px;height:50px}.pv-mt td{padding:3px 1px}.pv-info{padding:6px 8px;gap:4px}.pv-body{gap:5px;padding:4px 0}.pv-h{margin:0 2px}.pv-me{padding:4px 10px}.pv-me img{width:42px;height:48px}.pv-npc{padding:5px 6px 6px;gap:0}.pv-npc img{width:40px;height:44px}.pv-rules{padding:6px 10px;gap:2px}} /* 小さいスマホ：えらぶ画面を 1 画面に入れる */
@media (min-width:760px){.pv-npcs{grid-template-columns:repeat(4,minmax(0,1fr))}.pv-jobs{grid-template-columns:repeat(6,minmax(0,1fr))}.pv-job img{width:64px;height:72px}.pv-mt td,.pv-mt th{font-size:14px}.pv-mt td{padding:8px 2px}.pv-job img{width:80px;height:92px}.pv-job b{font-size:15px}.pv-ih img{width:72px;height:84px}.pv-ih b{font-size:18px}.pv-desc{font-size:14px}.pv-nj{height:42px;font-size:14px}.pv-tab{height:42px;font-size:16px}.pv-njobs{grid-template-columns:repeat(7,minmax(0,1fr))}.pv-body{max-width:760px;width:100%;margin:0 auto}.pv-body{justify-content:center;gap:14px}.pv-npc img{width:96px;height:112px}.pv-me img{width:96px;height:112px}.pv-npc{padding:12px 8px 14px}.pv-card{padding:6px 14px 8px}.pv-cn b{font-size:15px}.pv-card{width:260px}.pv-hp{height:16px}}
@media (max-width:420px){.pv-npc img{width:76px;height:88px}.pv-me img{width:84px;height:98px}.pv-rules p{font-size:12px}}
`;
  document.head.append(st);
}

export function showLocked(root) {
  addStyle();
  root.innerHTML = '<p class="pv-soon">対戦は準備中です <a href="play">遊ぶへ</a></p>';
}

const rankHtml = (r) => `<span class="pv-rk r${r}">${'★'.repeat(r)}${'☆'.repeat(3 - r)} ${R.RANK[r]}</span>`;
const touchy = () => (window.matchMedia && matchMedia('(pointer:coarse)').matches) || innerWidth < 760;
const clock = (s) => { const t = Math.max(0, Math.ceil(s)); return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`; };
const HEART = '<svg viewBox="0 0 24 24" width="14" height="14" fill="currentColor" aria-hidden="true"><path d="M12 21s-7.5-4.6-9.6-9.3C.9 8.3 3 4.5 6.7 4.5c2.1 0 3.5 1.2 4.3 2.4h2c.8-1.2 2.2-2.4 4.3-2.4 3.7 0 5.8 3.8 4.3 7.2C19.5 16.4 12 21 12 21z"/></svg>';

// ---------- 3D：舞台は stage.js ----------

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
  const sh = new THREE.Mesh(new THREE.CircleGeometry(0.55, 20), new THREE.MeshBasicMaterial({ color: 0x1a1820, transparent: true, opacity: 0.45, depthWrite: false })); // 白い床でもはっきり見える影
  sh.rotation.x = -Math.PI / 2; scene.add(sh);
  const bub = makeGuardLight(scene), trail = makeTrail(scene);
  return { obj, P, lean, root, mats, sh, bub, trail, yaw: 0, op: 1, flash: 0, gflash: 0, windT: 0, seed: Math.random() * 10 };
}
// 武器の手元と刃先（武器の形からいちばん遠い点を刃先にする）。武器がない時は null
const WT = new V3(), WH = new V3();
function weaponPts(V) {
  const T = V.P.tool; if (!T) return null;
  if (!V.tipL) {
    T.updateMatrixWorld(true); const inv = T.matrixWorld.clone().invert(), v = new V3(); let far = null, fd = 0;
    T.traverse((o) => { if (!o.isMesh || !o.geometry.attributes.position) return; const pa = o.geometry.attributes.position; for (let i = 0; i < pa.count; i++) { v.fromBufferAttribute(pa, i).applyMatrix4(o.matrixWorld).applyMatrix4(inv); const d = v.length(); if (d > fd) { fd = d; far = v.clone(); } } });
    if (!far) return null; V.tipL = far; V.hiltL = far.clone().multiplyScalar(0.28);
  }
  return { h: WH.copy(V.hiltL).applyMatrix4(T.matrixWorld), t: WT.copy(V.tipL).applyMatrix4(T.matrixWorld) };
}

// 1 コマの形（rules の状態 → 体の動き）
function poseFighter(V, f, t, dt, foe) {
  const { obj, P, lean, root } = V;
  root.visible = !(f.dead > 0);
  V.sh.visible = root.visible;
  if (!root.visible) { V.bub.visible = false; return; }
  const lying = f.down > 0 && f.ground; // ダウン：あおむけに倒れている（頭は相手と反対のうしろへ。相手の体と重ならない）
  root.position.set(f.x, f.y, f.z);
  // 向き：rules の yaw（走る＝進む方向・止まる／技＝相手の方）へなめらかに
  let d = f.yaw - V.yaw; d = Math.atan2(Math.sin(d), Math.cos(d)); V.yaw += d * Math.min(1, dt * 16); root.rotation.y = V.yaw;
  // うしろへの倒れ（V.rx）：ダウン＝飛びながら少しずつあおむけ → 床で小さくはねる → 最後になめらかに起き上がる（ぱっと立たない）。
  //   大きく飛ばされた（ダウンでない）時だけ、相手から離れてから うしろへちょうど 1 回転して足から降りる（途中で止めない）。
  //   回しても いちばん低い所（頭・かかと）が足もとより下へ行かないよう持ち上げる（床にめり込まない・突き抜けない）
  const TAU = Math.PI * 2, HALF = Math.PI / 2;
  if (V.rx === undefined) V.rx = 0;
  const away = Math.hypot(foe.x - f.x, foe.y - f.y, foe.z - f.z) > 1.8, rot0 = V.rx < -Math.PI ? -TAU : 0;
  let tgt = rot0, lin = 0, rate = 14;
  if (f.down > 0) { const rising = f.ground && f.down < 0.32; tgt = rising ? rot0 : rot0 - HALF; rate = rising ? 10 : 6; }
  else if (f.st === 'tumble' && !f.ground && V.flip !== 2 && (V.flip === 1 || away)) { V.flip = 1; tgt = -TAU; lin = 9; }
  else if (f.st === 'hit' || f.st === 'tumble') tgt = rot0 - 0.28; // のけぞる（うしろへ）
  if (f.st !== 'tumble' || f.ground) V.flip = 0;
  const dr = tgt - V.rx;
  V.rx += lin ? Math.sign(dr) * Math.min(Math.abs(dr), lin * dt) : dr * Math.min(1, dt * rate);
  if (Math.abs(V.rx - tgt) < 1e-3) { V.rx = tgt; if (tgt <= -TAU + 1e-6) { V.rx += TAU; if (V.flip === 1) V.flip = 2; } } // 1 回転したら、降りるまでもう回らない
  if (f.down > 0 && f.ground && V.air) V.hop = 0; // 倒れて床に着いた：小さくはねる
  V.air = !f.ground;
  let hop = 0; if (V.hop !== undefined && V.hop < 0.28) { V.hop += dt; hop = 0.16 * Math.sin(Math.PI * Math.min(1, V.hop / 0.28)); }
  const rc = Math.cos(V.rx), rs = Math.abs(Math.sin(V.rx)), lift = Math.max(0.13 * rs, 0.34 * rs - 2 * rc, 0); // 足（奥行き 0.13）と頭（0.34）の角が床より下へ出ない高さ
  lean.rotation.set(V.rx, 0, 0); lean.position.set(0, lift + hop / root.scale.y, 0);
  obj.userData.block = 0;
  const mv = f.mv && R.MOVES[f.mv];
  clearKey(V); V.phase = null;
  if (f.st === 'run') { animate(obj, 'walk', t * 1.8); holdPose(obj, 'walk'); }
  else if (f.st === 'crouch' || f.st === 'broken') { animate(obj, 'gather', t); if (f.st === 'broken') P.head.rotation.z = Math.sin(t * 9) * 0.3; }
  else if (f.st === 'guard') {
    animate(obj, 'idle', t); obj.userData.block = 1;
    if (!P.shield) { P.rarm.rotation.set(-1.5, 0, 0.55); P.larm.rotation.set(-1.5, 0, -0.55); if (P.tool) P.tool.rotation.x = Math.PI; }
  } else if (f.st === 'dodge') { animate(obj, 'gather', t); }
  else if (f.st === 'atk' && mv) {
    const p = f.t < mv.t0 ? 0.5 * (f.t / mv.t0) : f.t < mv.t1 ? 0.5 + 0.25 * ((f.t - mv.t0) / Math.max(0.01, mv.t1 - mv.t0)) : 0.75 + 0.25 * Math.min(1, (f.t - mv.t1) / Math.max(0.01, mv.t2 - mv.t1));
    const sty = styleOf(f, mv);
    if (sty) { animate(obj, 'idle', t); const a = attackKey(f, mv, sty); applyKey(V, a.k, f.ground); V.phase = a.phase; if (foe && !(foe.dead > 0) && Math.hypot(foe.x - f.x, foe.z - f.z) < R.GAP + 0.35) lean.position.z = 0; /* 相手が近い時は踏み込みの見た目も出さない（体が重ならない） */ if (mv.rise && sty === 'up') lean.rotation.y = Math.min(1, p) * Math.PI * 2; }
    else if (mv.proj) { animate(obj, 'idle', t); holdPose(obj, 'aim', Math.min(1, f.t / mv.t0)); if (P.larm && f.job !== 'bow') P.larm.rotation.set(-1.2 * Math.min(1, f.t / mv.t0), 0, -0.2); }
    else { animate(obj, 'strike', t, Math.min(0.999, p)); }
    if (!f.ground && !mv.rise && sty !== 'kick') { P.rleg.rotation.x = -0.7; P.lleg.rotation.x = 0.3; }
  } else if (lying) { // 倒れている：腕は横へ・足はのばす
    animate(obj, 'idle', t); P.rarm.rotation.set(-0.2, 0, 1.1); P.larm.rotation.set(-0.2, 0, -1.1); P.rleg.rotation.x = 0.05; P.lleg.rotation.x = -0.05; P.head.rotation.set(0, 0, 0); // 頭も動かさない（床にめり込まない）
    if (P.tool) P.tool.rotation.x = Math.PI / 2;
  } else if (f.st === 'hit' || f.st === 'tumble' || f.down > 0) {
    // 打たれた：両腕を横へひらいて頭をうしろへ。武器は腕にそって下向き（剣を上へ立てない：細い刃が線に見えるため）
    animate(obj, 'idle', t); P.rarm.rotation.set(-0.5, 0, 0.9); P.larm.rotation.set(-0.5, 0, -0.9); P.head.rotation.x = -0.3;
    if (P.tool) P.tool.rotation.x = Math.PI / 2 + 0.6;
  } else if (!f.ground) {
    animate(obj, 'idle', t); holdPose(obj, 'idle');
    const up = f.vy > 0; P.rleg.rotation.x = up ? -0.9 : -0.35; P.lleg.rotation.x = up ? 0.35 : 0.15; P.larm.rotation.x = up ? -0.9 : -0.4; if (!P.tool) P.rarm.rotation.x = up ? -0.9 : -0.4;
  } else { animate(obj, 'idle', t); holdPose(obj, 'idle'); }
  // 見えにくさ：よけている間・出てきた直後は半分すける
  const op = f.st === 'dodge' ? 0.45 : f.inv > 0 ? (Math.sin(t * 30) > 0 ? 0.55 : 1) : 1;
  if (op !== V.op) { V.op = op; for (const m of V.mats) { m.transparent = op < 1; m.opacity = op; } }
  // 盾の泡（ガード）
  V.bub.visible = f.st === 'guard' || V.gflash > 0;
  if (V.bub.visible) { const s = 0.75 + 0.45 * (f.shield / R.SHIELD.max); V.bub.scale.set(s, s * 1.1, s); V.bub.position.set(f.x, f.y + 0.95, f.z); V.bub.rotation.y = V.yaw + Math.PI / 2; V.bub.material.opacity = Math.min(1, 0.55 + V.gflash * 4); V.gflash = Math.max(0, V.gflash - dt); }
  // 打たれた瞬間は体が白く光る
  if (V.flash > 0 || V.lit) { V.flash = Math.max(0, V.flash - dt); const k = V.flash > 0 ? 0.6 : 0; for (const m of V.mats) if (m.emissive) m.emissive.setRGB(k, k, k); V.lit = k > 0; }
  // ため：体が職業の色で光る（ためるほど強く・脈打つ）。満タンは白く光る。少しふるえる
  if (f.charging && f.st === 'atk') {
    const c = jobFx(f.job).main, full = f.chg >= 1, k = full ? 0.07 + 0.04 * Math.sin(t * 30) : 0.05 * f.chg; // 立体感が消えないよう うっすら
    const r = ((c >> 16) & 255) / 255, g = ((c >> 8) & 255) / 255, b = (c & 255) / 255;
    for (const m of V.mats) if (m.emissive) m.emissive.setRGB(r * k, g * k, b * k); V.lit = true;
    root.position.x += Math.sin(t * 70) * 0.012 * f.chg;
  }
  // 武器の軌跡：振っている間だけ、手元と刃先を足していく（速い所は間を埋める）
  const swinging = f.st === 'atk' && mv && V.phase && (V.phase === 'swing' || (V.phase === 'hold' && f.t < mv.t1 + 0.05)) && f.t >= mv.t0 - 0.02;
  const fxc = mv && mv.skill ? jobFx(f.job).main : HEAVY.has(slotOf(f.mv)) ? 0xffd870 : 0xd8ecff;
  if (swinging && !V.hold) {
    root.updateMatrixWorld(true); const w = weaponPts(V);
    if (w) {
      const big = fxc !== 0xd8ecff, tip = w.t.clone().sub(w.h).multiplyScalar(big ? 1.3 : 1.08).add(w.h);
      if (V.lastW) for (const k of [0.33, 0.66]) V.trail.push(V.lastW.h.clone().lerp(w.h, k), V.lastW.t.clone().lerp(tip, k));
      V.trail.push(w.h, tip); V.lastW = { h: w.h.clone(), t: tip.clone() };
    }
  } else if (!swinging) V.lastW = null;
  V.trail.update(V.hold ? 0 : dt, fxc, fxc === 0xd8ecff ? 0.14 : 0.22);
  // かげ：真下の足場に
  const g = R.groundUnder(f.x, f.z, f.y + 0.01);
  V.sh.visible = !!g; if (g) { const k = Math.max(0.3, 1 - (f.y - g.y1) / 6); V.sh.position.set(f.x, g.y1 + 0.02, f.z); V.sh.scale.setScalar(k); V.sh.material.opacity = 0.45 * k; }
}

// 飛び道具の見た目（矢・わな・火の玉・呪いの玉・魔法の玉・剣気・光の玉）
const PCOL = { fire: [0xff8a2a, 0xffd04a], hex: [0x9a4ad8, 0xe0a0ff], bolt: [0x5aa8ff, 0xd8f0ff], slash: [0x8ad0ff, 0xffffff], holy: [0xfff0a0, 0xffffff] };
function projMesh(kind, big) {
  const g = new THREE.Group();
  if (kind === 'arrow') {
    const wood = new THREE.MeshLambertMaterial({ color: 0x9a7040 }), tip = new THREE.MeshLambertMaterial({ color: 0xd8dce0 }), fl = new THREE.MeshLambertMaterial({ color: 0xf4f0e8 });
    const s = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.06, 0.06), wood); g.add(s);
    const h = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.12, 0.12), tip); h.position.x = 0.5; g.add(h);
    const f = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.16, 0.03), fl); f.position.x = -0.42; g.add(f);
    if (big) { const gl = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.16, 0.16), new THREE.MeshBasicMaterial({ color: 0x8af0b8, transparent: true, opacity: 0.45, blending: THREE.AdditiveBlending, depthWrite: false })); g.add(gl); }
  } else if (kind === 'trap') { // わな：木の台にとがった鉄のとげ（地面に置く）
    const base = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.08, 0.8), new THREE.MeshLambertMaterial({ color: 0x6a4a2a })); base.position.y = -0.11; g.add(base);
    const iron = new THREE.MeshLambertMaterial({ color: 0x8a9096 });
    for (let i = 0; i < 5; i++) { const c = new THREE.Mesh(new THREE.ConeGeometry(0.07, 0.24, 4), iron); const a = (i / 5) * Math.PI * 2; c.position.set(i ? Math.cos(a) * 0.24 : 0, 0.02, i ? Math.sin(a) * 0.24 : 0); g.add(c); }
  } else {
    const c = PCOL[kind] || PCOL.hex, n = kind === 'slash' ? 5 : 6;
    for (let i = 0; i < n; i++) { const m = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial({ color: c[i % 2], transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false })); m.scale.setScalar(0.22 + (i % 3) * 0.08); m.position.set((Math.random() - 0.5) * 0.3, kind === 'slash' ? (i - 2) * 0.16 : (Math.random() - 0.5) * 0.3, 0); g.add(m); }
  }
  if (big && kind !== 'arrow') g.scale.setScalar(1.3);
  return g;
}

// me：{ name, job, lv, kit, look }（js/pvp/app.js が島の持ち物から作る）。opts.makeOpponent：相手の入力を作る所（今は NPC）
export function openPvp(root, { me, makeOpponent = (npc) => npcInput(npc.rank, npc.id + ':' + Date.now()) } = {}) {
  addStyle(); unlockSfx();
  const qs = new URLSearchParams(location.search);
  let pick = Math.max(0, Math.min(R.NPCS.length - 1, +(qs.get('npc') || 1) | 0));
  const lsGet = (k) => { try { return localStorage.getItem(k); } catch { return null; } }, lsSet = (k, v) => { try { localStorage.setItem(k, v); } catch {} };
  // 職業をえらぶ（12/19 本人「キャラクターとかもちゃんと選択できるようにして」）。見た目の服と武器も職業に合わせる。紋章はその職業のものだけ効く
  let myJob = JOB_KEYS.includes(qs.get('job')) ? qs.get('job') : JOB_KEYS.includes(lsGet(JOB_KEY)) ? lsGet(JOB_KEY) : me.job;
  let npcJob = JOB_KEYS.includes(qs.get('njob')) ? qs.get('njob') : JOB_KEYS.includes(lsGet(NJOB_KEY)) ? lsGet(NJOB_KEY) : 'auto';
  let tab = qs.get('tab') === 'npc' ? 'npc' : 'me';
  const mine = () => R.makeFighter({ side: 'a', name: me.name, job: myJob, lv: me.lv, kit: myJob === me.job ? me.kit : { ...(me.kit || {}), emb: null, embStar: 0 }, look: { ...me.look, gear: myJob } });
  const DIRS = [['side', '→ 横'], ['up', '↑ 上'], ['down', '↓ 下'], ['n', '・そのまま']];
  // 技の一覧（弱・強・スキル・空中 × 横・上・下・そのまま）。そのままの時：弱＝横と同じ・強と空中＝自動
  const moveTable = (job) => {
    const L = R.moveList(job), row = (lab, o, kind) => `<tr><th>${lab}</th>${DIRS.map(([d]) => { if (d === 'n' && kind !== 'skill') return `<td class="dim">${kind === 'atk' ? '＝横' : '自動'}</td>`; return `<td${kind === 'skill' ? ' class="sk"' : ''}>${esc(o[d])}</td>`; }).join('')}</tr>`;
    return `<table class="pv-mt" style="--jc:${JOB[job].col}"><tr><th></th>${DIRS.map(([, t]) => `<th>${t}</th>`).join('')}</tr>${row('弱', L.atk, 'atk')}${row('強', L.strong, 'strong')}${row('スキル', L.skill, 'skill')}${row('空中', L.air, 'air')}</table>`;
  };
  let game = null;
  const api = window.PVP = { me, R, S: null, screen: 'select', force: null }; // 確かめ用（force に入力を入れると自分の入力の代わりになる）

  function stop() { if (game) { game.dispose(); game = null; } }
  function select() {
    stop(); api.screen = 'select';
    const f = mine(), npc = R.NPCS[pick];
    root.innerHTML = `<section class="pv-app pv-sel">
      <header class="pv-top"><a class="pv-back" href="play">${BACK}<span>遊ぶへ</span></a><h1>対戦</h1><span class="pv-tag">管理者だけ</span><span class="pv-sp"></span></header>
      <div class="pv-tabs"><button type="button" class="pv-tab${tab === 'me' ? ' on' : ''}" data-t="me">じぶん・${JOB[myJob].name}</button><button type="button" class="pv-tab${tab === 'npc' ? ' on' : ''}" data-t="npc">あいて・${npcJob === 'auto' ? 'おまかせ' : JOB[npcJob].name}</button></div>
      <div class="pv-body">
        <section class="pv-pane" data-p="me"${tab === 'me' ? '' : ' hidden'}>
          <div class="pv-jobs">${JOB_KEYS.map((j) => `<button type="button" class="pv-job${j === myJob ? ' on' : ''}" data-j="${j}" style="--jc:${JOB[j].col}"><img data-jm="${j}" alt=""><b>${JOB[j].name}</b></button>`).join('')}</div>
          <div class="pv-info"><div class="pv-ih"><img id="pvme" alt=""><div><b>${esc(f.name)}・${JOB[myJob].name}</b><small>Lv${f.lv}・技の強さ ${Math.round(f.pow * 100)}・重さ ${Math.round(f.weight * 100)}・速さ ${Math.round(f.spdMul * 100)}</small><p class="pv-desc">${R.DESC[myJob]}</p></div></div>${moveTable(myJob)}</div>
        </section>
        <section class="pv-pane" data-p="npc"${tab === 'npc' ? '' : ' hidden'}>
          <div class="pv-npcs">${R.NPCS.map((n, i) => { const o = R.npcFighter(n, f.lv, npcJob); return `<button type="button" class="pv-npc${i === pick ? ' on' : ''}" data-i="${i}"><img data-n="${i}" alt=""><b>${esc(n.name)}</b>${rankHtml(n.rank)}<small>${JOB[o.job].name} Lv${o.lv}</small></button>`; }).join('')}</div>
          <p class="pv-h">あいての職業</p>
          <div class="pv-njobs"><button type="button" class="pv-nj${npcJob === 'auto' ? ' on' : ''}" data-nj="auto">おまかせ</button>${JOB_KEYS.map((j) => `<button type="button" class="pv-nj${j === npcJob ? ' on' : ''}" data-nj="${j}">${JOB[j].name}</button>`).join('')}</div>
          <div class="pv-rules">
            <p>${svg('heart', 16, '#ff7a8a')}<b>ハート 3</b>時間 3 分・体力 0 で 1 つへる</p>
            <p>${svg('swords', 16, '#ffb070')}<b>体力</b>へるほど遠くへ飛ぶ・場外はない</p>
            <p>${svg('zap', 16, '#ffd84a')}<b>ため</b>強を長押し（最大 1 秒）で強く遠くへ</p>
            <p>${svg('zap', 16, '#ffd84a')}<b>操作</b>${touchy() ? '左のスティックの向き＋ボタンで技が変わる' : 'W A S D の向き＋J K L で技が変わる'}</p>
          </div>
        </section>
      </div>
      <div class="pv-foot"><button type="button" class="pv-go" id="pvgo">${svg('swords', 24)}<span>たたかう</span></button></div>
    </section>`;
    spriteOf(f.look, 'right').then((u) => { const im = root.querySelector('#pvme'); if (im) im.src = u; }).catch(() => {});
    for (const j of JOB_KEYS) spriteOf({ ...me.look, gear: j }, 'right').then((u) => { const im = root.querySelector(`img[data-jm="${j}"]`); if (im) im.src = u; }).catch(() => {});
    R.NPCS.forEach((n, i) => { const o = R.npcFighter(n, f.lv, npcJob); spriteOf(o.look, 'left').then((u) => { const im = root.querySelector(`img[data-n="${i}"]`); if (im) im.src = u; }).catch(() => {}); });
    root.querySelectorAll('.pv-tab').forEach((b) => b.addEventListener('click', () => { tab = b.dataset.t; select(); }));
    root.querySelectorAll('.pv-job').forEach((b) => b.addEventListener('click', () => { myJob = b.dataset.j; lsSet(JOB_KEY, myJob); sfx('tap', 0.4); select(); }));
    root.querySelectorAll('.pv-nj').forEach((b) => b.addEventListener('click', () => { npcJob = b.dataset.nj; lsSet(NJOB_KEY, npcJob); sfx('tap', 0.4); select(); }));
    root.querySelectorAll('.pv-npc').forEach((b) => b.addEventListener('click', () => { pick = +b.dataset.i; root.querySelectorAll('.pv-npc').forEach((x) => x.classList.toggle('on', x === b)); }));
    root.querySelector('#pvgo').addEventListener('click', () => battle());
    void npc;
  }

  function battle() {
    stop();
    const npc = R.NPCS[pick], a = mine(), b = R.npcFighter(npc, a.lv, npcJob);
    const S = R.newMatch(a, b); api.S = S; api.screen = 'battle';
    const pad = touchy();
    const card = (s) => { const f = S[s]; return `<div class="pv-card ${s}"><p class="pv-cn"><b>${esc(f.name)}</b><span>${JOB[f.job].name}</span></p><p class="pv-cp"><span class="pv-hp"><b id="pvl${s}"></b><i id="pvp${s}"></i></span><span class="pv-st" id="pvs${s}">${Array.from({ length: R.STOCKS }, () => `<i class="on">${HEART}</i>`).join('')}</span></p></div>`; };
    root.innerHTML = `<section class="pv-app pv-bt">
      <header class="pv-top"><button type="button" class="pv-back" id="pvquit">${BACK}<span>やめる</span></button><h1>対戦</h1><span class="pv-sp"></span><button type="button" class="pv-lock" id="pvlock" aria-pressed="false"><i></i><span>相手を見る</span></button>${pad ? `<button type="button" class="pv-set" id="pvset" aria-label="ボタンの設定" title="ボタンの設定"><svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M3 6h18M3 12h18M3 18h18"/><circle cx="9" cy="6" r="2.6" fill="#2a2040"/><circle cx="16" cy="12" r="2.6" fill="#2a2040"/><circle cx="7" cy="18" r="2.6" fill="#2a2040"/></svg></button>` : ''}<span class="pv-clock" id="pvclock">${clock(S.time)}</span></header>
      <div class="pv-stage" id="pvst"><div class="pv-hud">${card('a')}${card('b')}</div><svg class="pv-arw" id="pvarw" viewBox="0 0 34 34" aria-hidden="true"><path d="M31 17 8 4.5 12.5 17 8 29.5Z" fill="#ff6a5a" stroke="#2a0806" stroke-width="2.4" stroke-linejoin="round"/></svg>${pad ? `<div class="pv-pad"><div class="pv-stick" id="pvstick"><div class="pv-base" id="pvbase"><span class="pv-knob" id="pvknob"></span></div></div><div class="pv-btns">${PADB.map(([k, t]) => `<button type="button" class="pv-b" data-k="${k}" aria-label="${t}"${k === 'skill' ? ` style="--c1:${jobFx(a.job).css[0]};--c2:${jobFx(a.job).css[1]};--c3:${jobFx(a.job).css[2]};--glow:${jobFx(a.job).css[0]}"` : ''}>${icon(k === 'skill' ? R.skillOf(a.job) : k, k === 'atk' ? 40 : k === 'guard' ? 25 : 30)}<span>${t}</span>${k === 'skill' ? '<i class="pv-cdm"></i>' : k === 'strong' ? '<i class="pv-chg"></i>' : ''}</button>`).join('')}</div></div>` : ''}</div>
      ${pad ? '' : `<p class="pv-keys">${KEYS.map(([k, n]) => `<span>${k.split(' ').map((x) => `<kbd>${x}</kbd>`).join('')}${n}</span>`).join('')}</p>`}
    </section>`;
    const host = root.querySelector('#pvst');
    // 入力：自分（キーボード＋スマホのボタン）・相手（NPC。人どうしの時はここが通信の入力になる）
    const keys = keyInput(window);
    const mineIn = pad ? mixInput(keys, padInput(root.querySelector('#pvstick'), root.querySelector('#pvknob'), [...root.querySelectorAll('.pv-b')], root.querySelector('#pvbase'))) : keys;
    // ボタンを押した時：光の輪が広がる・軽く震える
    root.querySelectorAll('.pv-b').forEach((b) => b.addEventListener('pointerdown', () => { const r = document.createElement('i'); r.className = 'pv-rip'; b.append(r); r.addEventListener('animationend', () => r.remove()); try { navigator.vibrate && navigator.vibrate(b.dataset.k === 'strong' || b.dataset.k === 'skill' ? 18 : 10); } catch {} }));
    const opp = makeOpponent(npc, a.lv);
    // いつも相手を見る（入・切）。最初は入（12/19 本人「デフォルトで敵を追う」）。Q かボタンで切り替え。切にしたらそれを覚えておく
    let lockOn = lsGet(LOCK_KEY) !== '0';
    const lockBtn = root.querySelector('#pvlock');
    const showLock = () => { lockBtn.classList.toggle('on', lockOn); lockBtn.setAttribute('aria-pressed', String(lockOn)); };
    const flipLock = () => { lockOn = !lockOn; try { localStorage.setItem(LOCK_KEY, lockOn ? '1' : '0'); } catch {} showLock(); sfx('tap', 0.4); };
    const qKey = (e) => { if (e.code === 'KeyQ' && !e.repeat) { e.preventDefault(); flipLock(); } };
    lockBtn.addEventListener('click', flipLock); window.addEventListener('keydown', qKey); showLock();
    api.flipLock = flipLock; api.lockOn = () => lockOn; api.cam = () => camAt;
    // ボタンの大きさ・置き場所（スマホ）。設定を開いている間は戦いを止める
    let paused = false;
    const lay = pad ? padLayout(host, root.querySelector('.pv-pad'), { onOpen: () => { paused = true; }, onClose: () => { paused = false; } }) : null;
    if (lay) root.querySelector('#pvset').addEventListener('click', () => lay.toggle());
    api.lay = lay;
    // 3D
    const ren = new THREE.WebGLRenderer({ antialias: true });
    ren.setPixelRatio(Math.min(2, devicePixelRatio || 1)); ren.outputColorSpace = THREE.SRGBColorSpace;
    host.prepend(ren.domElement);
    const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(30, 1, 0.5, 200);
    const world = buildWorld(scene), fx = makeFx(scene, cam);
    const V = { a: buildFighter(scene, a.look), b: buildFighter(scene, b.look) };
    for (const s of ['a', 'b']) V[s].yaw = S[s].yaw;
    api.V = V; api.toScreen = (x, y, z) => { const v = new V3(x, y, z).project(cam), r = host.getBoundingClientRect(); return { x: r.left + (v.x + 1) / 2 * r.width, y: r.top + (1 - v.y) / 2 * r.height }; }; // 確かめ用
    const projV = new Map();
    // カメラ：自分のキャラの少し後ろ・少し上から（12/19 本人「後ろから見た感じにしとってほしくて」）。向きはいつも同じ（舞台の奥の方を向く。回さない）。
    //   位置だけ自分に付いていく（寄り引きしない）。上＝奥（前）・右＝右。前へ進むと背中が見える
    const PITCH = 0.36, AHEAD = 2.2, camAt = { x: 0, y: 1, z: 0, d: 20, yaw: 0, init: false };
    const fit = () => { const w = host.clientWidth, h = host.clientHeight; if (!w || !h) return; ren.setSize(w, h, false); cam.aspect = w / h; cam.updateProjectionMatrix(); };
    const ro = new ResizeObserver(fit); ro.observe(host); fit();
    const tv = new V3();
    function camera(dt) {
      const me = S.a, yaw = 0, tan = Math.tan((cam.fov * Math.PI) / 360);
      // 距離は画面の形だけで決まる（寄り引きしない）。スマホ＝体の高さが画面の 1/6 くらい。PC＝まわりが横に広く見える
      const d = cam.aspect < 1 ? (R.BODY.h * 6) / (2 * tan) : Math.max(14, Math.min(60, 8.5 / (tan * cam.aspect)));
      const lift = 0.12 * d * tan; // 見る所を自分より上に＝自分は少し下に映る（スマホは操作ボタンの上）
      const k = camAt.init ? 1 - Math.exp(-dt * 12) : 1; camAt.init = true;
      camAt.x += (me.x - camAt.x) * k; camAt.y += (me.y + lift - camAt.y) * k; camAt.z += (me.z - AHEAD - camAt.z) * k; camAt.d = d; camAt.yaw = yaw; // 見る所は自分の少し前（奥）
      const h = Math.cos(PITCH) * d;
      cam.position.set(camAt.x + Math.sin(yaw) * h, camAt.y + Math.sin(PITCH) * d, camAt.z + Math.cos(yaw) * h); cam.lookAt(camAt.x, camAt.y, camAt.z);
    }
    // 相手が画面の外：画面のふちに、相手のいる向きの矢印（相手の名札の色）
    const arw = root.querySelector('#pvarw'), hudEl = root.querySelector('.pv-hud');
    function arrow() {
      const o = S.b; cam.updateMatrixWorld(); tv.set(o.x, o.y + 0.9, o.z).project(cam);
      const inside = tv.z < 1 && Math.abs(tv.x) < 1.06 && Math.abs(tv.y) < 1.06; // 体が少しでも見えている間は出さない
      arw.classList.toggle('on', !inside); if (inside) return;
      const w = host.clientWidth, h = host.clientHeight; let vx = tv.x, vy = -tv.y; if (tv.z > 1) { vx = -vx; vy = -vy; }
      const top = hudEl.offsetHeight + 34, bot = h - (pad ? 236 : 26), cx = w / 2, cy = (top + bot) / 2, ang = Math.atan2(vy, vx);
      const sx = Math.abs(vx) > 1e-6 ? (w / 2 - 24) / Math.abs(vx * w / 2) : 1e9, sy = Math.abs(vy) > 1e-6 ? ((bot - top) / 2) / Math.abs(vy * h / 2) : 1e9, sc = Math.min(sx, sy);
      arw.style.left = `${cx + vx * (w / 2) * sc}px`; arw.style.top = `${cy + vy * (h / 2) * sc}px`; arw.style.transform = `rotate(${ang}rad)`;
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
    const skB = root.querySelector('.pv-b[data-k="skill"]'), stB = root.querySelector('.pv-b[data-k="strong"]');
    const hud = () => {
      for (const s of ['a', 'b']) {
        const f = S[s], k = Math.max(0, f.hp) / R.HP, el = root.querySelector('#pvp' + s); // 体力のゲージ（へった分は白く残ってから縮む）
        el.style.width = `${(k * 100).toFixed(1)}%`; el.className = k > 0.5 ? '' : k > 0.25 ? 'mid' : 'low'; root.querySelector('#pvl' + s).style.width = `${(k * 100).toFixed(1)}%`;
        root.querySelectorAll(`#pvs${s} i`).forEach((x, i) => x.classList.toggle('on', i < f.stocks));
      }
      if (skB) { // スキルの待ち時間：暗い幕が時計回りに晴れる。使えるようになった瞬間にキラッ
        const f = S.a, full = f.cdMax || 1, k = Math.max(0, f.cd || 0) / full, wait = k > 0.01;
        if (skB.classList.contains('cd') && !wait) { skB.classList.remove('ready'); void skB.offsetWidth; skB.classList.add('ready'); }
        skB.classList.toggle('cd', wait); skB.style.setProperty('--cd', (1 - k).toFixed(3));
      }
      if (stB) { const f = S.a, on = !!(f.charging && f.st === 'atk'); stB.classList.toggle('chg', on); stB.classList.toggle('full', on && f.chg >= 1); stB.style.setProperty('--chg', on ? f.chg.toFixed(3) : '0'); } // 強のボタン：ためた分だけ輪がのびる・満タンで白く光る
      const c = root.querySelector('#pvclock'); c.textContent = clock(S.time); c.classList.toggle('low', S.time <= 30);
    };
    const groundY = (f) => { const g = R.groundUnder(f.x, f.z, f.y + 0.01); return g ? g.y1 : f.y; };
    let hitStop = 0, kick = { a: 0, t: 9 }; // ヒットストップ（両者が一瞬止まる）・強い時のカメラの小さなはね
    const pv = new V3();
    function dmgNum(e, cls) { // ダメージの数字（当たった所の画面の位置に）
      pv.set(e.x, e.y + 0.6, e.z).project(cam); if (pv.z > 1) return;
      const el = document.createElement('div'); el.className = 'pv-dmg ' + cls; el.textContent = String(Math.max(1, Math.round(e.dmg)));
      el.style.left = `${Math.max(24, Math.min(host.clientWidth - 24, (pv.x + 1) / 2 * host.clientWidth))}px`; el.style.top = `${Math.max(90, Math.min(host.clientHeight - 30, (1 - pv.y) / 2 * host.clientHeight))}px`;
      host.append(el); el.addEventListener('animationend', () => el.remove());
    }
    function hitFx(e) {
      const v = S[e.who], u = S[e.by], skill = !!(u && e.sk), strong = !!(e.big || e.dmg >= 9);
      const p = Math.min(1, v.pct / 110) * 0.7 + (strong ? 0.3 : 0); // 体力がへるほど大きく
      if (e.armor) { fx.spark(e.x, e.y, e.z, 0xffe0a0, 0.2); sfx('clang', 0.5); return; }
      fx.spark(e.x, e.y, e.z, skill ? jobFx(u.job).main : strong ? 0xffc04a : 0xfff2c8, p, e.dx !== undefined ? { x: e.dx, z: e.dz } : null);
      V[e.who].flash = strong ? 0.12 : 0.08;
      dmgNum(e, strong ? 'big' : skill ? 'sk' : '');
      if (strong) {
        fx.stars(e.x, e.y, e.z, 4 + Math.round(p * 5)); hitStop = Math.max(hitStop, 0.06 + 0.06 * p); kick = { a: 0.1 + 0.12 * p, t: 0 };
        sfx('crit', 0.8); sfx('boom', 0.35 + 0.3 * p);
      } else { hitStop = Math.max(hitStop, 0.03); sfx('hit', 0.55); }
      if (skill && u.job === 'cleric') fx.pillar(e.x, groundY(v), e.z, jobFx('cleric').main);
    }
    // 振り始め（ため → 振り）の合図：振る音と、スキルの技の光
    function cues() {
      for (const s of ['a', 'b']) {
        const f = S[s], mv = f.st === 'atk' && f.mv && R.MOVES[f.mv];
        if (!mv || !(f.t >= mv.t0 && f.t - R.DT < mv.t0)) continue;
        const c = jobFx(f.job).main, fw = R.fwd(f.yaw), gy = groundY(f);
        if (mv.proj) { if (mv.proj.big || mv.skill) { fx.flash(f.x + fw.x * 0.8, f.y + 1.15, f.z + fw.z * 0.8, c, 1.8, 0.22); fx.burst(f.x + fw.x * 0.8, f.y + 1.15, f.z + fw.z * 0.8, 5, c, 3, 0.1, 0.25); } continue; }
        const heavy = HEAVY.has(slotOf(f.mv));
        sfx('swish', mv.skill ? 1 : heavy ? 0.95 : 0.45); if (heavy) sfx('wind', 0.3);
        const [h] = R.hitSpheres(f, mv), hx = mv.spin ? f.x : h.x, hz = mv.spin ? f.z : h.z, hg = R.groundUnder(hx, hz, f.y + 0.6), hy = hg ? hg.y1 : gy;
        // 技ごとの光（雷・岩・氷・沼・黒い柱・呪いの輪・地割れ・光）
        if (mv.fx === 'bolt') { fx.bolt(hx, hy, hz); sfx('boom', 0.55); }
        else if (mv.fx === 'rock') { fx.spikes(hx, hy, hz, 0x8a7a68, 7, 1.0, 1.4); sfx('boom', 0.4); }
        else if (mv.fx === 'ice') { fx.spikes(hx, hy, hz, 0xa8e0ff, mv.spin ? 10 : 5, mv.spin ? 1.5 : 0.8, mv.spin ? 1.5 : 0.7); fx.ringFx(hx, hy, hz, 0x9ad8ff, mv.spin ? 3.4 : 1.8); sfx('cast', 0.45); }
        else if (mv.fx === 'swamp') { fx.ringFx(hx, hy, hz, 0x7a3ab8, 1.8); fx.burst(hx, hy + 0.2, hz, 6, 0x8a4ad0, 2.5, 0.14, 0.4, 1.5); sfx('dark', 0.35); }
        else if (mv.fx === 'dark') { fx.pillar(hx, hy, hz, 0x8a3ad8); sfx('dark', 0.45); }
        else if (mv.fx === 'darkring') { fx.ringFx(f.x, gy, f.z, 0xa04aff, mv.box.r * 2.3); fx.burst(f.x, gy + 0.3, f.z, 10, 0xb86aff, 5, 0.14, 0.4, 1); sfx('dark', 0.45); }
        else if (mv.fx === 'quake') { fx.ringFx(f.x, gy, f.z, 0xffd890, mv.box.r * 2.3); fx.spikes(f.x, gy, f.z, 0x8a7a68, 8, mv.box.r, 0.6); sfx('boom', 0.5); }
        else if (mv.fx === 'holy') { fx.flash(hx, f.y + 1.2, hz, 0xfff0a0, 2.6, 0.3); fx.ringFx(hx, hy, hz, 0xfff0a0, mv.spin ? mv.box.r * 2.3 : 2); sfx('holy', 0.5); }
        else if (mv.fx === 'pillar') { fx.pillar(hx, hy, hz, 0xfff0a0); sfx('holy', 0.5); }
        else if (mv.fx === 'nova') { fx.ringFx(f.x, gy, f.z, 0xff9a4a, mv.box.r * 2.4); fx.blast(f.x, f.y + 1, f.z, 0xff7a2a, 3.4); sfx('boom', 0.7); }
        if (f.mv === 'sk_sword') fx.wave(f.x + fw.x * 0.8, f.y + 1.05, f.z + fw.z * 0.8, f.yaw, c, { size: 3, speed: 14, life: 0.38 });
        else if (f.mv === 'sk_knight') { fx.wave(f.x + fw.x * 0.9, f.y + 1, f.z + fw.z * 0.9, f.yaw, c, { size: 2.4, speed: 9, life: 0.3, tilt: Math.PI / 2 }); fx.burst(f.x + fw.x, f.y + 1, f.z + fw.z, 8, c, 5, 0.14, 0.3); sfx('clang', 0.4); }
        else if (f.mv === 'sk_cleric') { fx.flash(f.x + fw.x, f.y + 1.6, f.z + fw.z, c, 2.4, 0.25); sfx('holy', 0.5); }
        else if (mv.spin && mv.skill && !mv.fx) fx.wave(f.x, f.y + 1, f.z, f.yaw, c, { size: mv.box.r * 1.6, speed: 0, life: 0.32 });
      }
    }
    function events() {
      for (const e of S.ev) {
        if (e.t === 'hit') hitFx(e);
        else if (e.t === 'block') { fx.spark(e.x, e.y, e.z, 0x9fd8ff, 0.25, null); fx.burst(e.x, e.y, e.z, 5, 0xcfeaff, 5, 0.1, 0.25); V[e.who].gflash = 0.18; sfx('clang', 0.55); sfx('guard', 0.35); }
        else if (e.t === 'move' && e.mv.startsWith('sk_')) { const f = S[e.who]; fx.sigil(f.x, groundY(f), f.z, f.job, e.mv === 'sk_cleric' ? 3.6 : 3.0, R.MOVES[e.mv].t2 + 0.35, () => (f.dead > 0 ? null : { x: f.x, y: groundY(f), z: f.z })); sfx('chime', 0.35); if (e.mv === 'sk_cleric') { fx.burst(f.x, f.y + 1, f.z, 8, 0xa0ffb0, 2, 0.12, 0.6, 3); sfx('heal', 0.4); } }
        else if (e.t === 'break') { big('ガードがこわれた！'); sfx('guard'); }
        else if (e.t === 'shoot') sfx(e.kind === 'arrow' || e.kind === 'trap' ? 'bow' : e.kind === 'fire' ? 'fire' : e.kind === 'slash' ? 'swish' : 'cast', 0.6);
        else if (e.t === 'heal') { const f = S[e.who]; fx.burst(f.x, f.y + 1, f.z, 10, 0xa0ffb0, 2, 0.12, 0.6, 3); sfx('heal', 0.45); }
        else if (e.t === 'charge') { const f = S[e.who]; sfx('wind', 0.3); V[e.who].chgT = 0; fx.flash(f.x, f.y + 1, f.z, jobFx(f.job).main, 1.2, 0.2); }
        else if (e.t === 'full') { const f = S[e.who], c = jobFx(f.job).main; fx.flash(f.x, f.y + 1.1, f.z, 0xffffff, 3, 0.22); fx.flash(f.x, f.y + 1.1, f.z, c, 3.6, 0.35); fx.stars(f.x, f.y + 1.4, f.z, 6, 0xfff2a0); sfx('chime', 0.8); }
        else if (e.t === 'release') { const f = S[e.who]; if (e.chg > 0.3) { const c = jobFx(f.job).main, fw = R.fwd(f.yaw); fx.flash(f.x + fw.x * 0.6, f.y + 1.1, f.z + fw.z * 0.6, c, 1.6 + 2 * e.chg, 0.25); fx.burst(f.x, f.y + 1, f.z, Math.round(4 + 8 * e.chg), c, 5, 0.14, 0.3); sfx('wind', 0.35 + 0.4 * e.chg); } if (e.chg >= 1) sfx('crit', 0.5); }
        else if (e.t === 'jump2') { const f = S[e.who]; fx.burst(f.x, f.y, f.z, 6, 0xffffff, 2.5, 0.14, 0.3); }
        else if (e.t === 'move' && e.mv === 'sk_cleric') { const f = S[e.who]; fx.burst(f.x, f.y + 1, f.z, 8, 0xa0ffb0, 2, 0.12, 0.6, 3); sfx('heal', 0.4); }
        else if (e.t === 'down') { const f = S[e.who]; fx.burst(f.x, f.y + 1, f.z, 20, 0xffe27a, 8, 0.22, 0.55); fx.stars(f.x, f.y + 1.2, f.z, 8); big('ダウン！', 'ko'); sfx('death', 0.7); }
        else if (e.t === 'wall') { fx.spark(e.x, e.y, e.z, 0xfff2c8, Math.min(0.5, e.sp / 40), { x: e.ax === 'x' ? -e.s : 0, z: e.ax === 'z' ? -e.s : 0 }); fx.burst(e.x, e.y, e.z, 6, 0xd8c8a0, 3, 0.1, 0.3); sfx('clang', 0.3); } // 囲いに当たった：小さな火花と音
        else if (e.t === 'end') finish();
      }
      S.ev.length = 0;
    }
    function projs() {
      const live = new Set();
      for (const p of S.proj) {
        live.add(p); let m = projV.get(p);
        if (!m) { m = projMesh(p.kind, p.big); m.rotation.order = 'YZX'; scene.add(m); projV.set(p, m); }
        m.position.set(p.x, p.y, p.z);
        if (p.kind === 'arrow') m.rotation.set(0, Math.atan2(-p.vz, p.vx), Math.atan2(p.vy, Math.hypot(p.vx, p.vz))); // 矢は飛ぶ向きへ（降る矢は下を向く）
        else if (p.kind !== 'trap') { m.rotation.y = Math.atan2(-p.vz, p.vx); m.rotation.x += 0.3; }
      }
      for (const [p, m] of projV) if (!live.has(p)) { scene.remove(m); projV.delete(p); if (p.kind === 'arrow') fx.spark(p.x, p.y, p.z, jobFx('bow').main, 0.15); else if (p.kind === 'trap') fx.burst(p.x, p.y + 0.1, p.z, 6, 0xb0b6bc, 3, 0.1, 0.3); else { const c = (PCOL[p.kind] || PCOL.hex)[0]; fx.blast(p.x, p.y, p.z, c, p.kind === 'fire' ? 2.6 : p.big ? 2.4 : 1.6); sfx(p.kind === 'fire' ? 'boom' : p.kind === 'hex' ? 'dark' : 'cast', 0.35); } }
    }
    let raf = 0, last = performance.now(), acc = 0, t = 0, done = false, started = false;
    const loop = (now) => {
      raf = requestAnimationFrame(loop);
      const dt = Math.min(0.1, (now - last) / 1000) * (api.slow || 1); last = now; acc += dt; t += dt; // slow は確かめ用（ゆっくり再生）
      if (api.freeze || paused) acc = 0; // 確かめ用：撮る間だけ止める・ボタンの設定の間も止める
      if (hitStop > 0) { hitStop -= dt; acc = 0; } // ヒットストップ：両者が一瞬止まる
      V.a.hold = V.b.hold = hitStop > 0 || !!api.freeze;
      while (acc >= R.DT) {
        acc -= R.DT;
        const ia = { ...toWorld(api.force || mineIn.read(S, 'a')), lock: lockOn }, ib = api.forceB || (api.still ? {} : opp.read(S, 'b')); // force・forceB・still は確かめ用
        R.step(S, { a: ia, b: ib });
        if (!started && S.start <= 0) { started = true; big('はじめ！'); }
        cues(); events();
        if (hitStop > 0) { acc = 0; break; } // 当たった瞬間は止める
      }
      const fdt = api.freeze || paused ? 0 : dt;
      for (const s of ['a', 'b']) {
        const f = S[s]; poseFighter(V[s], f, t, fdt, S[s === 'a' ? 'b' : 'a']);
        if (hitStop > 0 && V[s].flash > 0) V[s].root.position.x += Math.sin(t * 95) * 0.06; // 止まっている間、打たれた方が小さくふるえる
        const sp = Math.hypot(f.vx, f.vy, f.vz); // 吹っ飛ぶ体の後ろに風の線
        const o = S[s === 'a' ? 'b' : 'a'];
        if (f.st === 'tumble' && !(f.dead > 0) && sp > 9 && hitStop <= 0 && Math.hypot(f.x - o.x, f.z - o.z) > 2) { V[s].windT -= fdt; if (V[s].windT <= 0) { V[s].windT = 0.035; fx.wind(f.x, f.y, f.z, f.vx, f.vy, f.vz); } }
      }
      for (const s of ['a', 'b']) { const f = S[s], v = V[s]; if (!(f.charging && f.st === 'atk') || fdt <= 0) continue; v.chgT = (v.chgT || 0) - fdt; if (v.chgT <= 0) { v.chgT = f.chg >= 1 ? 0.05 : 0.07; fx.gather(f.x, f.y + 1.05, f.z, jobFx(f.job).main, GATHER[f.job] || 'orb', 1.3 + 0.4 * (1 - f.chg)); if (f.chg >= 1 && Math.random() < 0.35) fx.flash(f.x + (Math.random() - 0.5) * 0.8, f.y + 0.6 + Math.random() * 1.2, f.z + (Math.random() - 0.5) * 0.8, 0xffffff, 0.8, 0.12); } } // ため：光の粒が集まる。満タンはキラキラ
      projs(); fx.tick(hitStop > 0 ? 0 : fdt); camera(dt); hud(); seeThrough(dt);
      if (kick.t < 0.2) { kick.t += dt; const k = kick.a * Math.exp(-kick.t * 20) * Math.sin(kick.t * 75); cam.position.y += k; cam.position.x += k * 0.4; } // 強く当たった時だけ、ほんの一瞬はねる
      world.tick(t, fdt);
      arrow(); ren.render(scene, cam);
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
        res.innerHTML = `<div class="pv-rbox"><p class="pv-rt ${draw ? 'draw' : win ? 'win' : 'lose'}">${draw ? '引き分け' : win ? '勝ち！' : '負け…'}</p><p class="pv-rs">${esc(S.b.name)}と ${clock(S.t)}・ダウンさせた ${S.a.kos}・ダウン ${S.a.falls}</p><div class="pv-rbtn"><button type="button" class="again">もう一度</button><button type="button" class="sel">あいてをえらぶ</button></div></div>`;
        if (lay) { lay.close(false); lay.dispose(); root.querySelector('#pvset').disabled = true; }
        root.querySelector('.pv-bt').append(res); const pd = root.querySelector('.pv-pad'); if (pd) pd.remove(); // 結果の間は操作を消す（ボタンと重ねない）
        res.querySelector('.again').addEventListener('click', () => battle());
        res.querySelector('.sel').addEventListener('click', () => select());
      }, 1300);
    }
    root.querySelector('#pvquit').addEventListener('click', () => select());
    const G = {
      dispose() { cancelAnimationFrame(raf); window.removeEventListener('keydown', qKey); if (lay) lay.dispose(); ro.disconnect(); mineIn.dispose(); opp.dispose(); scene.traverse((o) => { if (o.geometry) o.geometry.dispose(); }); ren.dispose(); },
    };
    game = G;
  }
  if (qs.get('go') === '1') battle(); else select();
}

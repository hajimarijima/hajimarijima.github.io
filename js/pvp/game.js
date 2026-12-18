// 対戦（pvp.html・ためし。管理者だけ）の画面：あいてをえらぶ → 1 対 1 の戦い（冒険と同じ 3D の舞台 js/dungeon/stage3d.js）→ 勝ち負け。
//   決まりは js/pvp/rules.js、相手を動かす所は js/pvp/opponent.js（今は NPC。人どうしにする時はそこを替える）。
//   操作は下の 3 つのボタン（攻撃・ガード・スキル）だけ。ふたりが同時にえらんで、いっしょに出す。
//   舞台は 1 対 1（duel）・魔法陣なし（plain）。歩く時は進む向きを向き、相手の体の手前で止まる（舞台の laneStop）。
import * as THREE from 'three';
import * as R from './rules.js';
import { npcOpponent } from './opponent.js';
import { createStage } from '../dungeon/stage3d.js';
import { spriteOf } from '../dungeon/sprites.js';
import { sfx, unlockSfx } from '../dungeon/sfx.js';
import { LIC } from '../dungeon/lic.js';
import { JOB } from '../jobs/data.js';

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const svg = (n, s = 20, c = 'currentColor') => { const I = LIC[n]; return I ? `<svg viewBox="0 0 24 24" width="${s}" height="${s}" fill="none" stroke="${c}" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${I.d}</svg>` : ''; };
const ACT_IC = { atk: ['sword', '#ffb070'], guard: ['shield', '#8fc8ff'], skill: ['zap', '#ffd84a'] };
const BACK = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m12 19-7-7 7-7"/><path d="M19 12H5"/></svg>';

function addStyle() {
  if (document.getElementById('pv-css')) return;
  const st = document.createElement('style'); st.id = 'pv-css';
  st.textContent = `
html,body{margin:0;height:100%;background:#150f20;color:#f6efff;font-family:system-ui,-apple-system,"Hiragino Sans","Yu Gothic UI",sans-serif}
body{overflow:hidden;-webkit-user-select:none;user-select:none}
.pv-app{box-sizing:border-box;height:100dvh;display:flex;flex-direction:column;max-width:1100px;margin:0 auto;padding:max(6px,env(safe-area-inset-top)) 8px max(8px,env(safe-area-inset-bottom))}
.pv-app *{box-sizing:border-box}
.pv-bt{position:relative}
.pv-top{flex:none;display:flex;align-items:center;gap:8px;height:42px}
.pv-back{flex:none;display:inline-flex;align-items:center;gap:4px;height:36px;padding:0 12px;border-radius:12px;border:2px solid #4a3a66;background:#241a36;color:#e6dcff;font-weight:800;font-size:14px;line-height:1;font-family:inherit;text-decoration:none;white-space:nowrap;cursor:pointer}
.pv-top h1{margin:0;font-size:20px;font-weight:900;white-space:nowrap;letter-spacing:.04em;text-shadow:0 2px 0 #000}
.pv-tag{flex:none;padding:3px 8px;border-radius:999px;background:#3a2a10;color:#ffd27a;font-size:11px;font-weight:900;white-space:nowrap}
.pv-sp{flex:1}
.pv-body{flex:1;min-height:0;overflow:auto;display:flex;flex-direction:column;gap:10px;padding:6px 0}
.pv-me{display:flex;align-items:center;gap:12px;padding:10px 12px;border-radius:16px;background:linear-gradient(160deg,#2e2246,#1e1630);border:2px solid #5a4680;box-shadow:inset 0 2px 0 #ffffff14,0 3px 0 #0a0612}
.pv-me img{flex:none;width:72px;height:84px;object-fit:contain;image-rendering:auto;filter:drop-shadow(0 3px 2px #0008)}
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
.pv-rules p{margin:0;display:flex;align-items:center;gap:6px;font-size:13px;font-weight:700;color:#e2d8f6;white-space:nowrap}
.pv-rules p b{flex:none;width:4.2em;color:#fff}
.pv-foot{flex:none;padding-top:6px}
.pv-go{display:flex;align-items:center;justify-content:center;gap:8px;width:100%;height:58px;border:0;border-radius:16px;background:linear-gradient(180deg,#ffb84a,#f08a24);color:#3a1c00;font-weight:900;font-size:20px;line-height:1;font-family:inherit;white-space:nowrap;cursor:pointer;box-shadow:inset 0 2px 0 #fff6,0 4px 0 #9a4a10}
.pv-go:active{transform:translateY(2px);box-shadow:inset 0 2px 0 #fff6,0 2px 0 #9a4a10}
/* 戦い */
.pv-hud{flex:none;display:grid;grid-template-columns:minmax(0,1fr) auto minmax(0,1fr);align-items:center;gap:8px;padding:4px 0 6px}
.pv-side{min-width:0;display:flex;flex-direction:column;gap:3px}
.pv-side.b{align-items:flex-end;text-align:right}
.pv-nm{margin:0;display:flex;align-items:baseline;gap:6px;min-width:0;max-width:100%;white-space:nowrap}
.pv-side.b .pv-nm{flex-direction:row-reverse}
.pv-nm b{font-size:15px;overflow:hidden;text-overflow:ellipsis;min-width:0}
.pv-nm span{flex:none;font-size:12px;color:#cbbfe8;font-weight:800}
.pv-hp{position:relative;width:100%;height:14px;border-radius:7px;border:2px solid #0c0812;background:#3a1420;overflow:hidden;box-shadow:inset 0 2px 0 #0006}
.pv-hp i{position:absolute;top:0;bottom:0;left:0;border-radius:4px;transition:width .35s ease-out}
.pv-hp .lag{background:#fff;opacity:.7;transition:width .8s .25s ease-out}
.pv-hp .fill{background:linear-gradient(180deg,#8ff09a,#3cbc52)}
.pv-hp.mid .fill{background:linear-gradient(180deg,#ffe27a,#e8b020)}
.pv-hp.low .fill{background:linear-gradient(180deg,#ff8a7a,#e0403a)}
.pv-side.b .pv-hp i{left:auto;right:0}
.pv-hpn{margin:0;font-size:13px;font-weight:900;white-space:nowrap;color:#f6efff}
.pv-hpn em{font-style:normal;margin-left:6px;color:#8fc8ff}
.pv-turn{display:flex;flex-direction:column;align-items:center;min-width:46px;padding:4px 6px;border-radius:12px;background:#2a2040;border:2px solid #4a3a66;font-size:18px;font-weight:900;line-height:1}
.pv-turn small{font-size:10px;color:#cbbfe8;margin-top:2px;white-space:nowrap}
.pv-stage{position:relative;flex:1;min-height:0;border-radius:16px;overflow:hidden;background:#0e0b16;border:2px solid #2e2442}
.pv-stage canvas{position:absolute;inset:0;width:100%;height:100%;display:block}
.pv-pop{position:absolute;left:0;top:0;z-index:3;pointer-events:none;white-space:nowrap;font-weight:900;font-size:24px;color:#fff;text-shadow:0 2px 0 #000,0 0 6px #000;transform:translate(-50%,-50%);animation:pvpop 1.1s ease-out forwards}
.pv-pop.crit{font-size:32px;color:#ffe27a}
.pv-pop.heal{color:#8ff09a;font-size:20px}
.pv-pop.word{font-size:20px;color:#8fd8ff}
.pv-pop.word.brk{color:#ffb070}
.pv-pop.sh{font-size:16px;color:#8fc8ff}
@keyframes pvpop{0%{opacity:0;margin-top:10px;scale:1.5}15%{opacity:1;margin-top:0;scale:1}70%{opacity:1}100%{opacity:0;margin-top:-34px}}
.pv-msg{flex:none;margin:6px 0 0;height:26px;display:flex;align-items:center;justify-content:center;gap:6px;font-size:15px;font-weight:900;white-space:nowrap;overflow:hidden;color:#f6efff}
.pv-msg .ma{color:#ffd27a}.pv-msg .mb{color:#ff9a8a}
.pv-acts{flex:none;display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px;padding-top:6px}
.pv-act{position:relative;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:2px;height:64px;border:0;border-radius:16px;color:#fff;font-weight:900;font-size:17px;line-height:1;font-family:inherit;white-space:nowrap;cursor:pointer;box-shadow:inset 0 2px 0 #fff4,0 4px 0 var(--sd)}
.pv-act span{display:flex;align-items:center;gap:6px}
.pv-act small{font-size:11px;font-weight:800;opacity:.92;white-space:nowrap}
.pv-act[data-a="atk"]{background:linear-gradient(180deg,#ff8a5a,#d8502a);--sd:#7a2410}
.pv-act[data-a="guard"]{background:linear-gradient(180deg,#5aa8ff,#2a6ad8);--sd:#10306a}
.pv-act[data-a="skill"]{background:linear-gradient(180deg,#ffd04a,#e09a10);--sd:#7a4a00;color:#3a2000}
.pv-act:active{transform:translateY(2px)}
.pv-act:disabled{filter:grayscale(.85) brightness(.6);cursor:default;transform:none}
.pv-act.pick{filter:none;outline:3px solid #fff;outline-offset:-3px}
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
@media (min-width:760px){.pv-npcs{grid-template-columns:repeat(4,minmax(0,1fr))}.pv-body{justify-content:center;gap:14px}.pv-npc img{width:96px;height:112px}.pv-me img{width:96px;height:112px}.pv-npc{padding:12px 8px 14px}}
@media (max-width:420px){.pv-act{font-size:16px;height:60px}.pv-npc img{width:76px;height:88px}.pv-me img{width:84px;height:98px}}
`;
  document.head.append(st);
}

export function showLocked(root) {
  addStyle();
  root.innerHTML = '<p class="pv-soon">対戦は準備中です <a href="play.html">遊ぶへ</a></p>';
}

const rankHtml = (r) => `<span class="pv-rk r${r}">${'★'.repeat(r)}${'☆'.repeat(3 - r)} ${R.RANK[r]}</span>`;
const hpCls = (p) => (p <= 25 ? ' low' : p <= 50 ? ' mid' : '');

// me：{ name, job, lv, kit, look }（js/pvp/app.js が島の持ち物から作る）。opts.makeOpponent：相手を作る所（今は NPC）
export function openPvp(root, { me, makeOpponent = (npc, lv) => npcOpponent(npc, lv) } = {}) {
  addStyle(); unlockSfx();
  const qs = new URLSearchParams(location.search), fast = qs.get('fast') === '1';
  let pick = Math.max(0, Math.min(R.NPCS.length - 1, +(qs.get('npc') || 1) | 0));
  const mine = () => R.makeFighter({ side: 'a', name: me.name, job: me.job, lv: me.lv, kit: me.kit, look: me.look });
  let stage = null;
  const api = window.PVP = { me, R, state: null, screen: 'select' }; // 確かめ用

  function select() {
    if (stage) { stage.dispose(); stage = null; }
    api.screen = 'select';
    const f = mine();
    root.innerHTML = `<section class="pv-app pv-sel">
      <header class="pv-top"><a class="pv-back" href="play.html">${BACK}<span>遊ぶへ</span></a><h1>対戦</h1><span class="pv-tag">管理者だけ</span><span class="pv-sp"></span></header>
      <div class="pv-body">
        <div class="pv-me"><img id="pvme" alt=""><div class="pv-mx"><b>${esc(f.name)}</b><small>${JOB[f.job].name} Lv${f.lv}</small><small>HP ${f.maxHp}・攻撃 ${Math.round(f.atk)}・速さ ${Math.round(f.spd)}</small></div></div>
        <p class="pv-h">あいてをえらぶ</p>
        <div class="pv-npcs">${R.NPCS.map((n, i) => { const o = R.npcFighter(n, f.lv); return `<button type="button" class="pv-npc${i === pick ? ' on' : ''}" data-i="${i}"><img data-n="${i}" alt=""><b>${esc(n.name)}</b>${rankHtml(n.rank)}<small>${JOB[n.job].name} Lv${o.lv}</small></button>`; }).join('')}</div>
        <div class="pv-rules">
          <p>${svg('sword', 16, ACT_IC.atk[1])}<b>攻撃</b>ガードされると はね返される</p>
          <p>${svg('shield', 16, ACT_IC.guard[1])}<b>ガード</b>スキルにはくずされる・続けて使えない</p>
          <p>${svg('zap', 16, ACT_IC.skill[1])}<b>スキル</b>攻撃より強い・使うと 3 ターン待つ</p>
        </div>
      </div>
      <div class="pv-foot"><button type="button" class="pv-go" id="pvgo">${svg('swords', 24)}<span>たたかう</span></button></div>
    </section>`;
    spriteOf(f.look, 'right').then((u) => { const im = root.querySelector('#pvme'); if (im) im.src = u; }).catch(() => {});
    R.NPCS.forEach((n, i) => spriteOf({ kind: 'villager', skin: n.skin, gear: n.job }, 'left').then((u) => { const im = root.querySelector(`img[data-n="${i}"]`); if (im) im.src = u; }).catch(() => {}));
    root.querySelectorAll('.pv-npc').forEach((b) => b.addEventListener('click', () => { pick = +b.dataset.i; root.querySelectorAll('.pv-npc').forEach((x) => x.classList.toggle('on', x === b)); }));
    root.querySelector('#pvgo').addEventListener('click', () => battle());
  }

  async function battle() {
    if (stage) { stage.dispose(); stage = null; }
    const npc = R.NPCS[pick], a = mine(), opp = makeOpponent(npc, a.lv);
    const seed = Date.now() + ':' + npc.id, rng = R.makeRng('pvp:' + seed);
    const S = R.newBattle(a, opp.fighter, seed); api.state = S; api.screen = 'battle';
    const side = (s) => { const f = S[s]; return `<div class="pv-side ${s}"><p class="pv-nm"><b>${esc(f.name)}</b><span>${JOB[f.job].name} Lv${f.lv}</span></p><div class="pv-hp"><i class="lag" style="width:100%"></i><i class="fill" style="width:100%"></i></div><p class="pv-hpn"></p></div>`; };
    root.innerHTML = `<section class="pv-app pv-bt">
      <header class="pv-top"><button type="button" class="pv-back" id="pvquit">${BACK}<span>やめる</span></button><h1>対戦</h1><span class="pv-sp"></span></header>
      <div class="pv-hud">${side('a')}<div class="pv-turn"><span id="pvtn">1</span><small>ターン</small></div>${side('b')}</div>
      <div class="pv-stage" id="pvst"></div>
      <p class="pv-msg" id="pvmsg"></p>
      <div class="pv-acts">${R.ACTS.map((k) => `<button type="button" class="pv-act" data-a="${k}"><span>${svg(ACT_IC[k][0], 22, k === 'skill' ? '#3a2000' : '#fff')}${R.ACT[k].name}</span><small></small></button>`).join('')}</div>
    </section>`;
    const host = root.querySelector('#pvst'), msg = root.querySelector('#pvmsg');
    stage = createStage(host, [{ id: 'a', side: 'a', look: a.look }, { id: 'b', side: 'e', look: opp.fighter.look }], { speed: fast ? 3 : 1, duel: true, plain: true });
    const st3 = stage;
    const say = (h) => { msg.innerHTML = h; };
    const shown = { a: S.a.hp, b: S.b.hp }; // 見せている HP（決まりは先にターンの終わりまで進むので、当たった時に 1 つずつ合わせる）
    const drawHp = (s) => {
      const f = S[s], el = root.querySelector(`.pv-side.${s}`), hp = shown[s], p = Math.max(0, Math.round((hp / f.maxHp) * 100));
      el.querySelector('.pv-hp').className = 'pv-hp' + hpCls(p);
      el.querySelector('.fill').style.width = p + '%'; el.querySelector('.lag').style.width = p + '%';
      el.querySelector('.pv-hpn').innerHTML = `HP ${Math.ceil(hp)} / ${f.maxHp}${f.sh > 0 ? `<em>盾 ${f.sh}</em>` : ''}`;
    };
    drawHp('a'); drawHp('b');
    // 数字・言葉を体の上に出す（舞台のカメラで頭の上の点を画面へ）
    const pop = (id, text, cls = '') => {
      const u = st3.S.units[id]; if (!u || !host.clientWidth) return;
      const v = new THREE.Vector3(u.pos.x, (u.bodyH || u.h || 2) * u.sc + 0.3, u.pos.z).project(st3.cam);
      const el = document.createElement('div'); el.className = 'pv-pop ' + cls; el.textContent = text;
      const x = Math.max(40, Math.min(host.clientWidth - 40, (v.x + 1) / 2 * host.clientWidth)), y = Math.max(24, (1 - v.y) / 2 * host.clientHeight);
      el.style.left = x + 'px'; el.style.top = y + 'px'; host.append(el); setTimeout(() => el.remove(), 1200);
    };
    const btns = [...root.querySelectorAll('.pv-act')];
    let choose = null;
    const ready = () => {
      const L = R.legal(S.a);
      for (const b of btns) {
        const k = b.dataset.a, ok = L.includes(k); b.disabled = !ok; b.classList.remove('pick');
        b.querySelector('small').textContent = k === 'skill' ? (ok ? R.MOVES[S.a.job].sname : `あと ${S.a.cd} ターン`) : k === 'guard' ? (ok ? 'パリィをねらう' : '続けて使えない') : 'ふつうの一撃';
      }
      root.querySelector('#pvtn').textContent = S.turn + 1;
      say('どうする？');
      return new Promise((ok) => { choose = ok; });
    };
    btns.forEach((b) => b.addEventListener('click', () => { if (!choose || b.disabled) return; const c = choose; choose = null; btns.forEach((x) => { x.disabled = true; x.classList.toggle('pick', x === b); }); c(b.dataset.a); }));
    api.press = (k) => { const b = btns.find((x) => x.dataset.a === k); if (b) b.click(); };
    let quit = false;
    root.querySelector('#pvquit').addEventListener('click', () => { quit = true; if (choose) { choose = null; } opp.dispose(); select(); });
    const unit = (s) => st3.S.units[s];
    const anim = (s, act, to, onHit) => st3.perform(s, act === 'skill' ? R.MOVES[S[s].job].skill : R.MOVES[S[s].job].atk, [to], (i) => { if (i === undefined || i === 0) onHit(); }, 1);
    // ふたりの手を見せる → 出来事を順に動かす
    async function play(ev) {
      for (let i = 0; i < ev.length && !quit; i++) {
        const e = ev[i];
        if (e.t === 'pick') {
          say(`<span class="ma">${esc(S.a.name)}：${R.ACT[e.a].name}</span><span>／</span><span class="mb">あいて：${R.ACT[e.b].name}</span>`);
          for (const s of ['a', 'b']) if (e[s] === 'guard') { unit(s).mode = 'guard'; pop(s, 'ガード', 'word'); sfx('clang', 0.4); }
          await st3.wait(0.55);
        } else if (e.t === 'parry') {
          await anim(e.from, 'atk', e.by, () => { st3.hurt(e.by, false, true); pop(e.by, 'パリィ！', 'word'); sfx('clang'); });
        } else if (e.t === 'hit') {
          await anim(e.from, e.act, e.to, () => {
            st3.hurt(e.to, e.crit);
            if (e.brk) { unit(e.to).mode = 'idle'; pop(e.to, 'ガードくずし！', 'word brk'); }
            if (e.sh) pop(e.to, `盾 -${e.sh}`, 'sh');
            setTimeout(() => pop(e.to, String(e.dmg), e.crit ? 'crit' : ''), e.brk || e.sh ? 220 : 0);
            shown[e.to] = e.hp; drawHp(e.to);
          });
        } else if (e.t === 'heal') { shown[e.who] = e.hp; pop(e.who, '+' + e.amt, 'heal'); drawHp(e.who); await st3.wait(0.2); }
        else if (e.t === 'endure') pop(e.who, 'ふんばった！', 'word');
        else if (e.t === 'down') { await st3.die(e.who); }
      }
      for (const s of ['a', 'b']) { const u = unit(s); if (u && u.mode === 'guard') u.mode = 'idle'; shown[s] = S[s].hp; drawHp(s); }
    }
    await st3.wait(0.6);
    while (!S.over && !quit) {
      const [ma, mb] = await Promise.all([ready(), opp.choose({ me: { ...S.b }, foe: { ...S.a }, turn: S.turn + 1, fast })]);
      if (quit) return;
      const ev = R.resolveTurn(S, { a: ma, b: mb }, rng);
      api.last = ev;
      await play(ev);
      if (quit) return;
      await st3.wait(0.25);
    }
    if (quit) return;
    // 勝ち負け
    await st3.wait(0.5);
    const w = S.winner, win = w === 'a', draw = w === 'draw';
    api.screen = 'result';
    sfx(win ? 'chime' : 'boom', 0.8);
    const res = document.createElement('div'); res.className = 'pv-res';
    res.innerHTML = `<div class="pv-rbox"><p class="pv-rt ${draw ? 'draw' : win ? 'win' : 'lose'}">${draw ? '引き分け' : win ? '勝ち！' : '負け…'}</p><p class="pv-rs">${esc(S.b.name)}と ${S.turn} ターン</p><div class="pv-rbtn"><button type="button" class="again">もう一度</button><button type="button" class="sel">あいてをえらぶ</button></div></div>`;
    root.querySelector('.pv-bt').append(res);
    btns.forEach((b) => { b.disabled = true; b.classList.remove('pick'); });
    say(draw ? '時間切れ' : win ? '勝ちました！' : '負けました');
    res.querySelector('.again').addEventListener('click', () => battle());
    res.querySelector('.sel').addEventListener('click', () => select());
  }
  if (qs.get('go') === '1') battle(); else select();
}

// ダンジョンの入口の画面（モードえらび・役職・技）と、「通常」（1→100 階）・「ボス」の画面。決まりは js/dungeon/floors.js。
//   戦いの画面は js/dungeon/app.js の battle() をそのまま使う（app.js が init で部品を渡す）。
//   モード：通常（1 階から 100 階まで。自分＋ほかのプレイヤー 3 人）・ボス（たどり着いた大ボス）・強化（今までの 10 マスの冒険）
//   役職と技の設定はここ（job_test.html から移した）：役職＝town.myjob、役職 Lv＝town.jobtest の JL、技の枠 2 つ＝town.dg.eq
import * as G from './rules.js';
import * as F from './floors.js';
import { JOB, JOB_KEYS } from '../jobs/data.js';

const BEST = 'town.dg.best', EQK = 'town.dg.eq', BAG = 'town.dg.bag', MATES = 'town.dg.mates';
let C = null; // app.js からの部品 { root, ic, icon, spr, hydrate, sheet, roleBadge, ls, getRun, setRun, save, render, battle, startStrong, esc }
export function init(ctx) { C = ctx; addStyle(); }
const $ = (s) => C.root.querySelector(s);
const ls = () => C.ls;
// 画面の高さいっぱい：見出しの帯の下から画面の下まで。中の一覧だけが動く（下に余白を作らない）
function fit() { const s = C.root.querySelector('.dgc'); if (!s) return; s.style.height = Math.max(360, Math.floor(innerHeight - (s.getBoundingClientRect().top + scrollY) - 10)) + 'px'; }
function done() { C.hydrate(); fit(); }
addEventListener('resize', () => fit());

// ---------- 自分の役職・Lv・技 ----------
const myJob = () => { try { const k = localStorage.getItem('town.myjob'); return JOB_KEYS.includes(k) ? k : 'sword'; } catch (e) { return 'sword'; } };
const setMyJob = (k) => { try { localStorage.setItem('town.myjob', k); } catch (e) { /* 残せなくても遊べる */ } };
const myLv = (k) => { try { return Math.max(1, Math.min(F.LV_MAX, (JSON.parse(localStorage.getItem('town.jobtest') || '{}').JL || {})[k] || 10)); } catch (e) { return 10; } };
const myEq = (k) => { const o = ls().get(EQK, {}) || {}, sk = G.ALLIES[k].skills, eq = (o[k] || []).filter((x) => sk.includes(x)); return eq.length ? eq.slice(0, G.SLOTS) : sk.slice(0, G.SLOTS); };
const setEq = (k, eq) => { const o = ls().get(EQK, {}) || {}; o[k] = eq; ls().set(EQK, o); };
const best = () => ls().get(BEST, { top: 0, clears: 0 });
const qs = new URLSearchParams(location.search);

// ---------- 入口：タブ（役職・技）とモード 3 つ ----------
let tab = 'job';
export function viewModes() {
  const k = myJob(), J = JOB[k], b = best();
  C.root.innerHTML = `<section class="dg-panel dgc">
    <div class="dgc-top"><b>${C.ic('cx:lantern', 22)}<span>ダンジョン</span></b><small>最高 ${b.top || 0}階・踏破 ${b.clears}回</small></div>
    <div class="dgc-tabs" role="tablist"><button type="button" data-t="job" class="${tab === 'job' ? 'on' : ''}">役職</button><button type="button" data-t="sk" class="${tab === 'sk' ? 'on' : ''}">技</button></div>
    <div class="dgc-body" id="dgcbody"></div>
    <div class="dgc-me"><span class="dgc-art">${C.spr('a', k, 'dgc-spr')}</span><div><p class="dgc-l1">${C.roleBadge(k, 14)}<b>${J.name}</b><span>Lv${myLv(k)}</span></p><p class="dgc-l2">${myEq(k).map((s) => `<span>${C.ic(G.SKILLS[s].icon, 14)}${G.SKILLS[s].name}</span>`).join('')}</p></div></div>
    <div class="dgc-modes">
      <button type="button" class="dg-btn dgc-m" data-m="climb">${C.icon('flag', { size: 18 })}<span>通常</span></button>
      <button type="button" class="dg-btn dgc-m sub2" data-m="boss">${C.icon('crown', { size: 18 })}<span>ボス</span></button>
      <button type="button" class="dg-btn dgc-m sub2" data-m="strong">${C.icon('hammer', { size: 18 })}<span>強化</span></button>
    </div>
  </section>`;
  const body = $('#dgcbody');
  if (tab === 'job') {
    body.innerHTML = `<div class="dg-cards6 dgc-jobs">${JOB_KEYS.map((x) => `<button type="button" class="dg-card${x === k ? ' on' : ''}" data-k="${x}" style="--jc:${JOB[x].col}"><span class="dg-art">${C.spr('a', x)}</span><b>${JOB[x].name}</b><small>Lv${myLv(x)}</small></button>`).join('')}</div>
      <p class="dgc-pas">${C.ic(G.ALLIES[k].pasIcon, 16)}<b>${J.pas[0]}</b><span>${J.pas[1]}</span></p>`;
    body.querySelectorAll('.dg-card').forEach((c) => c.addEventListener('click', () => { setMyJob(c.dataset.k); viewModes(); }));
  } else {
    const eq = myEq(k);
    body.innerHTML = `<p class="dgc-hint">戦いに持っていく技を ${G.SLOTS} つ</p><ul class="dgc-sk">${G.ALLIES[k].skills.map((s) => { const S = G.SKILLS[s], n = eq.indexOf(s); return `<li><button type="button" class="${n >= 0 ? 'on' : ''}" data-s="${s}">${n >= 0 ? `<i class="dgc-no">${n + 1}</i>` : '<i class="dgc-no off"></i>'}${C.ic(S.icon, 20)}<b>${S.name}</b><small>待ち ${S.cd}</small></button></li>`; }).join('')}</ul>`;
    body.querySelectorAll('[data-s]').forEach((b) => b.addEventListener('click', () => {
      let e = myEq(k).slice(); const s = b.dataset.s;
      if (e.includes(s)) { if (e.length > 1) e = e.filter((x) => x !== s); } else { e.push(s); if (e.length > G.SLOTS) e.shift(); }
      setEq(k, e); viewModes();
    }));
  }
  C.root.querySelectorAll('.dgc-tabs button').forEach((b) => b.addEventListener('click', () => { tab = b.dataset.t; viewModes(); }));
  C.root.querySelectorAll('.dgc-m').forEach((b) => b.addEventListener('click', () => {
    const m = b.dataset.m;
    if (m === 'strong') return C.startStrong();
    if (m === 'boss') return viewBossPick();
    viewParty('climb', 1);
  }));
  done();
}

// ---------- ボス：たどり着いた大ボスをえらぶ ----------
function viewBossPick() {
  const top = best().top || 0, all = qs.has('dgall');
  C.root.innerHTML = `<section class="dg-panel dgc">
    <div class="dgc-top"><button type="button" class="dgc-back" id="dgcback">${C.icon('arrow-left', { size: 18 })}<span>もどる</span></button><small>たどり着いた大ボス</small></div>
    <div class="dgc-bosses">${F.bossFloors().map((fl) => { const ok = all || top >= fl; return `<button type="button" class="dg-card dgc-boss" data-f="${fl}"${ok ? '' : ' disabled'}><span class="dg-art e">${C.spr('e', 'boss')}</span><b>${fl}階の大ボス</b><small>${ok ? `Lv${F.foeLv(fl)}` : `${fl}階でひらく`}</small></button>`; }).join('')}</div>
  </section>`;
  $('#dgcback').addEventListener('click', viewModes);
  C.root.querySelectorAll('.dgc-boss:not([disabled])').forEach((b) => b.addEventListener('click', () => viewParty('boss', +b.dataset.f)));
  done();
}

// ---------- 仲間えらび：自分＋ほかのプレイヤー 3 人 ----------
let CAND = null;
async function candidates() {
  if (CAND) return CAND;
  let all = [], life = {}, meKey = null;
  try { const { load } = await import('../common.js'); all = await load('villagers').catch(() => []); life = await load('life').catch(() => ({})); } catch (e) { /* 読めなくても見本で遊べる */ }
  try { const { whoami } = await import('../mine.js'); const W = await whoami(); meKey = W && W.villager && W.villager.key; } catch (e) { /* 見本 */ }
  CAND = F.mateCandidates(all, life, meKey, 12);
  if (CAND.length < 3) CAND = CAND.concat(['あおい', 'そら', 'はる', 'みなと'].map((n, i) => ({ id: '_s' + i, who: n, key: JOB_KEYS[(i * 2 + 1) % 6], il: 1 }))).slice(0, 12);
  return CAND;
}
async function viewParty(mode, floor) {
  C.root.innerHTML = '<section class="dg-panel dgc"><p class="dgc-hint">仲間をさがしています…</p></section>';
  const list = await candidates();
  let pick = (ls().get(MATES, []) || []).filter((id) => list.some((v) => v.id === id)).slice(0, 3);
  for (const v of list) { if (pick.length >= 3) break; if (!pick.includes(v.id)) pick.push(v.id); }
  const k = myJob(), lv = myLv(k);
  const draw = () => {
    const sel = pick.map((id) => list.find((v) => v.id === id));
    C.root.innerHTML = `<section class="dg-panel dgc">
      <div class="dgc-top"><button type="button" class="dgc-back" id="dgcback">${C.icon('arrow-left', { size: 18 })}<span>もどる</span></button><small>${mode === 'boss' ? floor + '階の大ボス' : '1階から'}・仲間 ${pick.length}/3</small></div>
      <div class="dgc-party">
        <div class="dgc-pm me"><span class="dgc-art">${C.spr('a', k, 'dgc-spr')}</span><b>自分</b><small>${JOB[k].name}</small></div>
        ${[0, 1, 2].map((i) => { const v = sel[i]; return v ? `<button type="button" class="dgc-pm" data-x="${v.id}"><span class="dgc-art">${C.spr('a', v.key, 'dgc-spr')}</span><b>${JOB[v.key].name}</b><small>Lv${lv}</small></button>` : '<div class="dgc-pm empty"><b>＋</b></div>'; }).join('')}
      </div>
      <p class="dgc-hint">押して入れる・外す（仲間も Lv${lv}）</p>
      <ul class="dgc-cand">${list.map((v) => `<li><button type="button" class="${pick.includes(v.id) ? 'on' : ''}" data-v="${v.id}">${C.roleBadge(v.key, 14)}<b>${C.esc(v.who)}</b><span>${JOB[v.key].name}</span><i>${pick.includes(v.id) ? '入っている' : '入れる'}</i></button></li>`).join('')}</ul>
      <button type="button" class="dg-btn" id="dgcgo"${pick.length === 3 ? '' : ' disabled'}>${C.icon('swords', { size: 18 })}<span>この 4 人で出発</span></button>
    </section>`;
    $('#dgcback').addEventListener('click', mode === 'boss' ? viewBossPick : viewModes);
    const flip = (id) => { if (pick.includes(id)) pick = pick.filter((x) => x !== id); else if (pick.length < 3) pick.push(id); draw(); };
    C.root.querySelectorAll('[data-v],[data-x]').forEach((b) => b.addEventListener('click', () => flip(b.dataset.v || b.dataset.x)));
    $('#dgcgo').addEventListener('click', () => {
      ls().set(MATES, pick);
      const me = { key: k, lv, eq: myEq(k), who: '自分' };
      const mates = pick.map((id) => { const v = list.find((x) => x.id === id); return { id: v.id, who: v.who, key: v.key, lv }; });
      const run = F.newClimb(Date.now().toString(36), me, mates, { mode, floor });
      C.setRun(run); C.save(); C.battle();
    });
    done();
  };
  draw();
}

const dropIc = (k) => (k === 'shard' ? C.ic('lc:sparkles#9a4ee0', 16) : C.icon(F.DROP[k].icon, { size: 16 }));
// ---------- 通常・ボスの挑戦の中 ----------
// 上の帯：今の階・恵みの数・次の大ボス
export function topBar(run) {
  const nb = Math.min(F.FLOOR_MAX, Math.ceil(run.floor / F.BOSS_EVERY) * F.BOSS_EVERY);
  return `<div class="dgc-top"><b>${C.icon('flag', { size: 18 })}<span>${run.floor}階</span></b><small>${run.mode === 'boss' ? '大ボス' : `恵み ${run.bless.length}・大ボス ${nb}階`}</small></div>`;
}
export function view(run) {
  if (run.phase === 'next') return viewFloor(run, true);
  if (run.phase === 'bless') return viewBless(run);
  if (run.phase === 'over' || run.phase === 'clear') return viewEnd(run);
  viewReady(run);
}
// 読みなおした時など：今の階から再開（自動では始めない）
function viewReady(run) {
  C.root.innerHTML = `<section class="dg-panel dgc">${topBar(run)}
    <p class="dgc-big">${F.floorType(run.floor) === 'boss' ? '大ボスの階' : run.floor + '階へ'}</p>
    ${teamList(run)}
    <button type="button" class="dg-btn" id="dgcgo">${C.icon('swords', { size: 18 })}<span>たたかう</span></button>
    <p class="dg-quit"><button type="button" class="dg-link" id="dgcquit">この挑戦をやめる</button></p>
  </section>`;
  $('#dgcgo').addEventListener('click', () => C.battle());
  $('#dgcquit').addEventListener('click', () => { if (confirm('この挑戦をやめますか？（次は 1 階から）')) { run.phase = 'over'; record(run); C.save(); C.render(); } });
  done();
}
function teamList(run) {
  return `<ul class="dgc-team">${run.team.map((m) => { const mx = G.maxHpOf(m); return `<li class="${m.hp <= 0 ? 'down' : ''}">${C.roleBadge(m.key, 14)}<b>${C.esc(m.who)}</b>${C.hpBar(Math.max(0, m.hp), mx, true)}</li>`; }).join('')}</ul>`;
}
// 1 階ごとの表：だれが何ダメージ・ドロップ。1.5 秒で次の階へ（「止める」で止まる）
let autoT = null;
function viewFloor(run, auto) {
  const L = run.last || { floor: run.floor, dealt: {}, drop: {} };
  const rows = run.team.map((m) => ({ m, n: L.dealt[m.uid] || 0 })).sort((a, b) => b.n - a.n);
  const mx = Math.max(1, ...rows.map((r) => r.n));
  const drops = Object.entries(L.drop || {});
  C.root.innerHTML = `<section class="dg-panel dgc dgc-res">
    <div class="dgc-top"><b>${C.icon('check', { size: 18 })}<span>${L.floor}階 クリア</span></b><small id="dgccount">${auto ? '次へ 1.5秒' : ''}</small></div>
    <h3 class="dgc-h">与えたダメージ</h3>
    <ul class="dgc-dmg">${rows.map((r) => `<li>${C.roleBadge(r.m.key, 14)}<b>${C.esc(r.m.who)}</b><span class="dgc-bar"><i style="width:${(r.n / mx) * 100}%"></i></span><em>${r.n.toLocaleString()}</em></li>`).join('')}</ul>
    <h3 class="dgc-h">ドロップ</h3>
    <p class="dgc-drops">${drops.length ? drops.map(([k, n]) => `<span>${dropIc(k)}${F.DROP[k].name}${n > 1 ? ' ×' + n : ''}</span>`).join('') : '<span class="none">なし</span>'}</p>
    <div class="dgc-2b"><button type="button" class="dg-btn sub" id="dgcstop">止める</button><button type="button" class="dg-btn" id="dgcnext">すぐ次へ</button></div>
  </section>`;
  const go = () => { clearTimeout(autoT); autoT = null; F.nextFloor(run); C.save(); C.battle(); };
  $('#dgcnext').addEventListener('click', go);
  $('#dgcstop').addEventListener('click', () => { clearTimeout(autoT); autoT = null; const c = $('#dgccount'); if (c) c.textContent = '止めている'; $('#dgcstop').disabled = true; $('#dgcnext').textContent = 'つづける'; });
  clearTimeout(autoT);
  if (auto && !qs.has('dgstop')) autoT = setTimeout(() => { if (run === C.getRun() && run.phase === 'next') go(); }, 1500);
  done();
}
// 10 階ごとの恵み
function viewBless(run) {
  if (!run.offer) { run.offer = F.rollBless(run); C.save(); }
  let sel = -1;
  C.root.innerHTML = `<section class="dg-panel dgc">
    <div class="dgc-top"><b>${C.ic('lc:sparkles#e0a020', 18)}<span>${run.floor}階 恵みを 1 つ</span></b><small>ずっと効く</small></div>
    <ul class="dgc-bless">${run.offer.map((k, i) => { const B = F.BLESS[k], n = F.blessCount(run, k); return `<li><button type="button" data-i="${i}">${C.ic('lc:' + B.icon + '#e0a020', 22)}<b>${B.name}${B.max > 1 ? `<small>${n}/${B.max}</small>` : ''}</b><span>${B.d}</span></button></li>`; }).join('')}</ul>
    ${floorMini(run)}
    <button type="button" class="dg-btn" id="dgctake" disabled>えらぶ</button>
  </section>`;
  C.root.querySelectorAll('.dgc-bless button').forEach((b) => b.addEventListener('click', () => { sel = +b.dataset.i; C.root.querySelectorAll('.dgc-bless button').forEach((x) => x.classList.toggle('on', x === b)); $('#dgctake').disabled = false; }));
  $('#dgctake').addEventListener('click', () => { if (sel < 0) return; F.nextFloor(run, run.offer[sel]); C.save(); C.battle(); });
  done();
}
// 恵みの画面の下：この階のダメージ（短く）
function floorMini(run) {
  const L = run.last; if (!L) return '';
  const tot = Object.values(L.dealt).reduce((a, b) => a + b, 0);
  return `<p class="dgc-hint">${L.floor}階 クリア・みんなで ${tot.toLocaleString()} ダメージ</p>`;
}
// 終わり：踏破・力つきた（次は 1 階から）・ボスをたおした
function viewEnd(run) {
  record(run);
  const clear = run.phase === 'clear', boss = run.mode === 'boss';
  const rows = run.team.map((m) => ({ m, n: run.dmg[m.uid] || 0 })).sort((a, b) => b.n - a.n), mx = Math.max(1, ...rows.map((r) => r.n));
  const drops = Object.entries(run.drops || {});
  C.root.innerHTML = `<section class="dg-panel dgc dgc-res ${clear ? 'win' : 'lose'}">
    <div class="dgc-top"><b>${C.icon(clear ? 'crown' : 'flag', { size: 18 })}<span>${clear ? (boss ? '大ボスをたおした' : '100階 踏破！') : `${run.floor}階で力つきた`}</span></b><small>${boss || clear ? '' : '次は 1 階から'}</small></div>
    <h3 class="dgc-h">この挑戦の与えたダメージ</h3>
    <ul class="dgc-dmg">${rows.map((r) => `<li>${C.roleBadge(r.m.key, 14)}<b>${C.esc(r.m.who)}</b><span class="dgc-bar"><i style="width:${(r.n / mx) * 100}%"></i></span><em>${r.n.toLocaleString()}</em></li>`).join('')}</ul>
    <h3 class="dgc-h">手に入れた物</h3>
    <p class="dgc-drops">${drops.length ? drops.map(([k, n]) => `<span>${dropIc(k)}${F.DROP[k].name} ×${n}</span>`).join('') : '<span class="none">なし</span>'}</p>
    <button type="button" class="dg-btn" id="dgcagain">入口へ</button>
  </section>`;
  $('#dgcagain').addEventListener('click', () => { C.setRun(null); C.save(); C.render(); });
  done();
}
// 記録：いちばん上の階・踏破の回数・手に入れた物（端末の中）。1 回の挑戦で 1 回だけ
export function record(run) {
  if (!run || run.counted) return;
  run.counted = true;
  const b = best(), top = run.phase === 'clear' ? run.floor : run.floor - 1;
  if (run.mode !== 'boss') { b.top = Math.max(b.top || 0, top); if (run.phase === 'clear') b.clears = (b.clears || 0) + 1; }
  ls().set(BEST, b);
  const bag = ls().get(BAG, {}) || {}; for (const [k, n] of Object.entries(run.drops || {})) bag[k] = (bag[k] || 0) + n; ls().set(BAG, bag);
}
// 戦いのあと（app.js の battle() から）
export function after(res) {
  const run = C.getRun();
  F.applyClimb(run, res);
  C.save();
  C.render();
}

// ---------- 見た目（この画面だけ。スマホたてで 1 行・重ならない） ----------
function addStyle() {
  if (document.getElementById('dgc-css')) return;
  const s = document.createElement('style'); s.id = 'dgc-css';
  s.textContent = `
.dgc{display:flex;flex-direction:column;gap:10px;overflow:hidden;box-sizing:border-box;margin-bottom:0!important}
:has(>.dgc){padding-bottom:0!important}
.dgc>*{flex:none}.dgc>.dgc-body,.dgc>.dgc-cand,.dgc>.dgc-dmg{flex:1 1 auto;min-height:0;overflow:auto}
.dgc *{box-sizing:border-box}
.dgc-top{display:flex;align-items:center;justify-content:space-between;gap:8px;min-height:36px}
.dgc-top b{display:flex;align-items:center;gap:6px;font-size:18px;white-space:nowrap}
.dgc-top small{font-size:13px;opacity:.75;white-space:nowrap;overflow:hidden;text-overflow:clip}
.dgc-back{display:flex;align-items:center;gap:4px;background:none;border:0;font:inherit;font-weight:700;color:inherit;padding:6px 0;white-space:nowrap}
.dgc-tabs{display:grid;grid-template-columns:1fr 1fr;gap:6px}
.dgc-tabs button{font:inherit;font-weight:700;padding:9px 0;border-radius:10px;border:2px solid rgba(0,0,0,.15);background:rgba(255,255,255,.6);white-space:nowrap}
.dgc-tabs button.on{background:#2b2238;color:#fff;border-color:#2b2238}
.dgc-body{flex:1 1 auto;min-height:0}
.dgc-jobs .dg-card small{display:block;font-size:12px;opacity:.7;white-space:nowrap}
.dgc-pas{display:flex;align-items:center;gap:6px;font-size:13px;margin:8px 0 0;white-space:nowrap;overflow:hidden}
.dgc-pas span{opacity:.8;overflow:hidden;text-overflow:ellipsis}
.dgc-hint{font-size:13px;opacity:.8;margin:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.dgc-sk{list-style:none;margin:6px 0 0;padding:0;display:grid;gap:6px}
.dgc-sk button{width:100%;display:flex;align-items:center;gap:8px;font:inherit;padding:10px;border-radius:10px;border:2px solid rgba(0,0,0,.12);background:rgba(255,255,255,.7);text-align:left;white-space:nowrap}
.dgc-sk button.on{border-color:#e0a020;background:#fff6dc}
.dgc-sk b{flex:1;overflow:hidden;text-overflow:ellipsis}.dgc-sk small{opacity:.7}
.dgc-no{display:inline-grid;place-items:center;width:22px;height:22px;border-radius:50%;background:#e0a020;color:#fff;font-style:normal;font-weight:800;font-size:13px;flex:none}
.dgc-no.off{background:rgba(0,0,0,.12)}
.dgc-me{display:flex;align-items:center;gap:10px;padding:8px;border-radius:12px;background:rgba(255,255,255,.65)}
.dgc-art{width:44px;height:44px;flex:none;display:grid;place-items:center}.dgc-spr{width:44px;height:44px;image-rendering:pixelated;object-fit:contain}
.dgc-me>div{min-width:0;flex:1}
.dgc-l1,.dgc-l2{display:flex;align-items:center;gap:6px;margin:0;white-space:nowrap;overflow:hidden}
.dgc-l2{font-size:12px;gap:8px;margin-top:2px}.dgc-l2 span{display:flex;align-items:center;gap:3px}
.dgc-modes{display:grid;grid-template-columns:repeat(3,1fr);gap:6px;margin-top:auto}
.dgc-m{display:flex;align-items:center;justify-content:center;gap:4px;padding-left:4px!important;padding-right:4px!important;white-space:nowrap;margin:0!important;width:100%}
.dgc-bosses{display:grid;grid-template-columns:1fr 1fr;gap:8px}
.dgc-boss[disabled]{opacity:.45}
.dgc-party{display:grid;grid-template-columns:repeat(4,1fr);gap:6px}
.dgc-pm{display:flex;flex-direction:column;align-items:center;gap:2px;padding:6px 2px;border-radius:10px;border:2px solid rgba(0,0,0,.12);background:rgba(255,255,255,.7);font:inherit;min-width:0}
.dgc-pm.me{border-color:#e0a020}.dgc-pm.empty{justify-content:center;opacity:.5}
.dgc-pm b,.dgc-pm small{max-width:100%;white-space:nowrap;overflow:hidden;text-overflow:clip;font-size:12px}
.dgc-cand{list-style:none;margin:0;padding:0;display:grid;gap:5px;overflow:auto;flex:1 1 auto;min-height:0}
.dgc-cand button{width:100%;display:flex;align-items:center;gap:8px;font:inherit;padding:8px 10px;border-radius:10px;border:2px solid rgba(0,0,0,.1);background:rgba(255,255,255,.7);white-space:nowrap}
.dgc-cand b{flex:1;text-align:left;overflow:hidden;text-overflow:ellipsis}.dgc-cand span{font-size:12px;opacity:.75}
.dgc-cand i{font-style:normal;font-size:12px;font-weight:700;padding:3px 8px;border-radius:8px;background:#2b2238;color:#fff}
.dgc-cand button.on{border-color:#e0a020}.dgc-cand button.on i{background:#e0a020}
.dgc-big{font-size:24px;font-weight:800;text-align:center;margin:6px 0;white-space:nowrap}
.dgc-team{list-style:none;margin:0;padding:0;display:grid;gap:6px}
.dgc-team li{display:flex;align-items:center;gap:8px;white-space:nowrap}.dgc-team li b{width:7em;overflow:hidden;text-overflow:ellipsis}.dgc-team .dg-hpb{flex:1}
.dgc-team li.down{opacity:.45}
.dgc-h{font-size:14px;margin:4px 0 0;white-space:nowrap}
.dgc-dmg{list-style:none;margin:0;padding:0;display:grid;grid-template-columns:auto minmax(0,max-content) minmax(48px,1fr) auto;gap:8px 6px;align-content:start;align-items:center}
.dgc-dmg li{display:contents;align-items:center;gap:6px;white-space:nowrap}
.dgc-dmg b{overflow:hidden;text-overflow:ellipsis;font-size:14px}.dgc-dmg em{font-style:normal;font-weight:800;text-align:right;font-variant-numeric:tabular-nums}
.dgc-bar{height:12px;border-radius:6px;background:rgba(0,0,0,.1);overflow:hidden}.dgc-bar i{display:block;height:100%;background:linear-gradient(90deg,#ff8a5a,#e0402a)}
.dgc-drops{display:flex;flex-wrap:wrap;gap:6px;margin:0}
.dgc-drops>span{display:flex;align-items:center;gap:4px;padding:4px 8px;border-radius:8px;background:rgba(255,255,255,.75);font-size:13px;white-space:nowrap}
.dgc-drops .none{opacity:.6}
.dgc-2b{display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-top:auto}.dgc-2b .dg-btn{margin:0!important;width:100%}
.dgc-bless{list-style:none;margin:0;padding:0;display:grid;gap:8px}
.dgc-bless button{width:100%;display:grid;grid-template-columns:auto 1fr;grid-template-rows:auto auto;column-gap:10px;align-items:center;text-align:left;font:inherit;padding:10px 12px;border-radius:12px;border:2px solid rgba(0,0,0,.12);background:rgba(255,255,255,.75)}
.dgc-bless button>svg,.dgc-bless button>span:first-child{grid-row:1/3}
.dgc-bless b{white-space:nowrap}.dgc-bless b small{margin-left:6px;opacity:.6}
.dgc-bless span{font-size:13px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.dgc-bless button.on{border-color:#e0a020;background:#fff6dc}
.dgc>.dg-btn:last-child,.dgc>.dg-quit:last-child{margin-top:auto}
`;
  document.head.append(s);
}

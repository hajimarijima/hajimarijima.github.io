// ダンジョンのはじめの画面（つづきから・はじめる・モード 3 つ）と「じゅんび」（役職・技・紋章・装備）、「通常」（1→100 階）・「ボス」の画面。
//   決まりは js/dungeon/floors.js（階・敵・ドロップ）・skills20.js（技 20）・kit.js（紋章・レイドの装備・役職 Lv）。
//   戦いの画面は js/dungeon/app.js の battle() をそのまま使う（app.js が init で部品を渡す）。
//   モード：通常（1 階から 100 階まで。自分＋ほかのプレイヤー 3 人）・ボス（大ボスとレイドのボス）・修行（今までの 10 マスの冒険）
//   残す所：役職＝town.myjob・役職 Lv＝town.jobtest の JL（経験は town.dg.xp）・技の枠＝town.dg.eq・紋章＝town.dg.emb
//          レイドの装備と鍵＝town.jt.eye・town.jt.angel・town.jt.wear（job_test.html と同じ）
//   受け口（POST /play/dungeon）へは 10 階ごとと終わった時だけ送る（管理者だけ。tools/webhook/worker.mjs の dungeonRec）
import * as G from './rules.js';
import * as F from './floors.js';
import * as K from './kit.js';
import { TREE, lvReq, learned, recSkills } from './skills20.js';
import { JOB, JOB_KEYS } from '../jobs/data.js';

const BEST = 'town.dg.best', EQK = 'town.dg.eq', BAG = 'town.dg.bag', MATES = 'town.dg.mates', EMB = 'town.dg.emb', XP = 'town.dg.xp';
let C = null; // app.js からの部品 { root, ic, icon, spr, hydrate, sheet, roleBadge, ls, getRun, setRun, save, render, battle, startStrong, esc }
export function init(ctx) { C = ctx; addStyle(); }
const $ = (s) => C.root.querySelector(s);
const ls = () => C.ls;
// 画面の高さいっぱい：見出しの帯の下から画面の下まで。中の一覧だけが動く（下に余白を作らない）
function fit() { const s = C.root.querySelector('.dgc'); if (!s) return; s.style.height = Math.max(360, Math.floor(innerHeight - (s.getBoundingClientRect().top + scrollY) - 10)) + 'px'; }
function done() { C.hydrate(); fit(); fitNames(); }
addEventListener('resize', () => fit());
const qs = new URLSearchParams(location.search);
const lic = (n, col, size = 18) => C.ic('lc:' + n + (col ? '#' + col : ''), size);

// ---------- はじめの画面を出しているか（読みこんだ時は、続きがあっても はじめの画面から） ----------
let home = true;
export const atHome = () => home;
const leaveHome = () => { home = false; };
export function goHome() { home = true; C.render(); }

// ---------- 自分の役職・Lv・技・紋章・装備 ----------
const myJob = () => { try { const k = localStorage.getItem('town.myjob'); return JOB_KEYS.includes(k) ? k : 'sword'; } catch (e) { return 'sword'; } };
const setMyJob = (k) => { try { localStorage.setItem('town.myjob', k); } catch (e) { /* 残せなくても遊べる */ } };
const jt = () => { try { return JSON.parse(localStorage.getItem('town.jobtest') || '{}') || {}; } catch (e) { return {}; } };
const myLv = (k) => Math.max(1, Math.min(F.LV_MAX, (jt().JL || {})[k] || 10));
const myXp = (k) => (ls().get(XP, {}) || {})[k] || 0;
function gainXp(k, n) { // 役職の経験（ダンジョンで上がる。Lv は job_test.html と同じ所に書く）
  const o = jt(), JL = o.JL || {}, r = K.addXp(myLv(k), myXp(k), n);
  JL[k] = r.lv; o.JL = JL; try { localStorage.setItem('town.jobtest', JSON.stringify(o)); } catch (e) { /* 残せなくても遊べる */ }
  const x = ls().get(XP, {}) || {}; x[k] = r.xp; ls().set(XP, x);
  return r;
}
const myEq = (k) => { const o = ls().get(EQK, {}) || {}, sk = learned(k, myLv(k)), eq = (o[k] || []).filter((x) => sk.includes(x)); return eq.length ? eq.slice(0, G.SLOTS) : recSkills(k, myLv(k)); };
const setEq = (k, eq) => { const o = ls().get(EQK, {}) || {}; o[k] = eq; ls().set(EQK, o); };
const best = () => ls().get(BEST, { top: 0, clears: 0 });
const ROLE = { sword: 'dps', knight: 'tank', mage: 'dps', bow: 'dps', cleric: 'heal', hex: 'debuff' };
// 紋章：{ cur: 0〜2, sets: [{ b, s:[] } ×3] }。手に入れていない物は外して読む
function embAll() {
  const o = ls().get(EMB, null) || {}, top = best().top || 0, sets = [0, 1, 2].map((i) => K.cleanSet((o.sets || [])[i], top));
  if (!sets[0].b && !(o.sets || [])[0]) sets[0] = K.recEmb(ROLE[myJob()], top);
  return { cur: Math.max(0, Math.min(K.SETS - 1, o.cur | 0)), sets };
}
const embSave = (E) => ls().set(EMB, E);
const myEmb = () => { const E = embAll(); return E.sets[E.cur]; };
// レイドの装備（job_test.html と同じ所）
const rsGet = (k) => { const R = K.RAIDSET[k]; let o = null; try { o = JSON.parse(localStorage.getItem(R.key)); } catch (e) { /* なし */ } o = o || {}; return { keys: o.keys == null ? 1 : o.keys, m: { ...Object.fromEntries(Object.keys(R.mats).map((x) => [x, 0])), ...(o.m || {}) }, arm: Array.isArray(o.arm) ? o.arm : [], ...Object.fromEntries(Object.entries(o).filter(([x]) => !['keys', 'm', 'arm'].includes(x))) }; };
const rsSet = (k, o) => { try { localStorage.setItem(K.RAIDSET[k].key, JSON.stringify(o)); } catch (e) { /* 残せなくても遊べる */ } };
const wearGet = () => { try { return localStorage.getItem('town.jt.wear') || 'eye'; } catch (e) { return 'eye'; } };
const wearSet = (k) => { try { localStorage.setItem('town.jt.wear', k); } catch (e) { /* なし */ } };
const myKit = () => { const w = wearGet(); return { emb: myEmb(), wear: K.RAIDSET[w] ? w : null, arm: K.RAIDSET[w] ? rsGet(w).arm.slice() : [] }; };

// ---------- はじめの画面 ----------
const MODES = [
  { m: 'climb', ic: ['arrow-big-up', 'e0a020'], name: '通常', d: '1→100階を仲間と上る' },
  { m: 'boss', ic: ['skull', 'e05a48'], name: 'ボス', d: '大ボス・レイドと戦う' },
  { m: 'strong', ic: ['hammer', '3a7ad8'], name: '修行', d: '10マスで技をきたえる' },
];
function runLabel(run) {
  if (!run) return '';
  if (run.mode === 'boss') return 'ボス・' + (run.raid ? G.ENEMIES[run.raid].name : run.floor + '階の大ボス');
  if (run.mode) return '通常・' + run.floor + '階';
  return '修行のつづき';
}
let prepOnce = !!qs.get('prep'); // ?prep=job：はじめに じゅんび（役職えらびの知らせから）
export function viewModes() {
  home = true;
  if (prepOnce) { prepOnce = false; return viewPrep(['job', 'sk', 'emb', 'gear'].includes(qs.get('prep')) ? qs.get('prep') : 'job'); }
  const k = myJob(), J = JOB[k], b = best(), run = C.getRun(), lv = myLv(k), e = myEmb(), B = K.EMB_BIG[e.b];
  const xp = myXp(k), need = K.needXp(lv);
  C.root.innerHTML = `<section class="dg-panel dgc dgc-home">
    <div class="dgc-top"><b>${C.ic('cx:lantern', 22)}<span>ダンジョン</span></b><small>最高 ${b.top || 0}階・踏破 ${b.clears || 0}回</small></div>
    ${qs.get('from') === 'job' ? `<p class="dgc-note">${lic('swords', 'e0a020', 16)}<span>役職はダンジョンにまとまりました</span></p>` : ''}
    <button type="button" class="dgc-me" id="dgcme">
      <span class="dgc-art">${C.spr('a', k, 'dgc-spr')}</span>
      <span class="dgc-mid"><span class="dgc-l1">${C.roleBadge(k, 14)}<b>${J.name}</b><em>Lv${lv}</em><span class="dgc-xp"><i style="width:${lv >= K.LV_MAX ? 100 : Math.round((xp / need) * 100)}%"></i></span></span>
      <span class="dgc-l2">${myEq(k).map((s) => `<span>${C.ic(G.SKILLS[s].icon, 14)}${G.SKILLS[s].name}</span>`).join('')}${B ? `<span>${lic(B.icon.split('#')[0], B.icon.split('#')[1], 14)}</span>` : ''}</span></span>
      <span class="dgc-go">じゅんび${C.icon('chevron-right', { size: 16 })}</span>
    </button>
    <div class="dgc-main">
      <button type="button" class="dg-btn dgc-play" id="dgcplay">${C.icon(run ? 'rotate-cw' : 'swords', { size: 22 })}<span><b>${run ? 'つづきから' : 'はじめる'}</b><small>${run ? runLabel(run) : '通常・1階から'}</small></span></button>
      ${run ? '<button type="button" class="dg-link dgc-quit" id="dgcquit">今の挑戦をやめる</button>' : ''}
    </div>
    <h3 class="dgc-h">モードをえらぶ</h3>
    <ul class="dgc-modes">${MODES.map((M) => `<li><button type="button" class="dgc-mode" data-m="${M.m}"><i class="dgc-mi" style="--mc:#${M.ic[1]}">${lic(M.ic[0], M.ic[1], 26)}</i><span class="dgc-mt"><b>${M.name}</b><small>${M.d}</small></span>${C.icon('chevron-right', { size: 18 })}</button></li>`).join('')}</ul>
  </section>`;
  $('#dgcme').addEventListener('click', () => viewPrep());
  $('#dgcplay').addEventListener('click', () => { if (run) { leaveHome(); C.render(); } else startMode('climb'); });
  const q = $('#dgcquit'); if (q) q.addEventListener('click', () => { if (confirm('今の挑戦をやめますか？')) quitRun(); });
  C.root.querySelectorAll('.dgc-mode').forEach((x) => x.addEventListener('click', () => startMode(x.dataset.m)));
  done();
}
function quitRun() {
  const run = C.getRun();
  if (run && run.mode && !run.counted) { if (run.phase !== 'clear') run.phase = 'over'; record(run); }
  C.setRun(null); C.save(); viewModes();
}
// モードをえらぶ：続きがある時は「やめて別のモード」をたしかめてから
function startMode(m) {
  const run = C.getRun();
  const go = () => { if (m === 'strong') { leaveHome(); return C.startStrong(); } if (m === 'boss') return viewBossPick(); viewParty('climb', 1); };
  if (run) { if (!confirm(`今の挑戦（${runLabel(run)}）をやめて、${MODES.find((x) => x.m === m).name}をはじめますか？`)) return; quitRun(); }
  go();
}

// ---------- じゅんび（役職・技・紋章・装備） ----------
let tab = 'job';
export function viewPrep(t) {
  if (t) tab = t;
  const k = myJob();
  C.root.innerHTML = `<section class="dg-panel dgc">
    <div class="dgc-top"><button type="button" class="dgc-back" id="dgcback">${C.icon('arrow-left', { size: 18 })}<span>もどる</span></button><small>じゅんび・${JOB[k].name} Lv${myLv(k)}</small></div>
    <div class="dgc-tabs" role="tablist">${[['job', '役職'], ['sk', '技'], ['emb', '紋章'], ['gear', '装備']].map(([x, n]) => `<button type="button" data-t="${x}" class="${tab === x ? 'on' : ''}">${n}</button>`).join('')}</div>
    <div class="dgc-body" id="dgcbody"></div>
  </section>`;
  $('#dgcback').addEventListener('click', viewModes);
  C.root.querySelectorAll('.dgc-tabs button').forEach((b) => b.addEventListener('click', () => viewPrep(b.dataset.t)));
  ({ job: tabJob, sk: tabSkill, emb: tabEmb, gear: tabGear })[tab]($('#dgcbody'), k);
  done();
}
function tabJob(body, k) {
  const J = JOB[k], lv = myLv(k), need = K.needXp(lv);
  body.innerHTML = `<div class="dg-cards6 dgc-jobs">${JOB_KEYS.map((x) => `<button type="button" class="dg-card${x === k ? ' on' : ''}" data-k="${x}" style="--jc:${JOB[x].col}"><span class="dg-art">${C.spr('a', x)}</span><b>${JOB[x].name}</b><small>Lv${myLv(x)}</small></button>`).join('')}</div>
    <p class="dgc-pas">${C.ic(G.ALLIES[k].pasIcon, 16)}<b>${J.pas[0]}</b><span>${J.pas[1]}</span></p>
    <p class="dgc-hint">${lv >= K.LV_MAX ? 'Lv は いちばん上' : `次の Lv まで あと ${need - myXp(k)} 階`}・技 ${learned(k, lv).length}/20</p>`;
  body.querySelectorAll('.dg-card').forEach((c) => c.addEventListener('click', () => { setMyJob(c.dataset.k); viewPrep('job'); }));
}
// 1 行の行：絵・名前・説明・右の字（覚えていない物は暗く）
const row = (attr, icn, name, d, right, cls = '') => `<li><button type="button" class="dgc-row ${cls}" ${attr}>${icn}<span class="dgc-tx"><b>${name}</b><small>${d}</small></span><em>${right}</em></button></li>`;
function tabSkill(body, k) {
  const lv = myLv(k), eq = myEq(k), tree = TREE[k], have = learned(k, lv);
  const locked = tree.filter((s) => !have.includes(s)), show = locked.slice(0, 2), hide = locked.length - show.length;
  body.innerHTML = `<div class="dgc-bar1"><span>持っていく技 <b>${eq.length}/${G.SLOTS}</b></span><button type="button" class="dg-btn sub dgc-rec" id="dgcrec">${lic('star', 'e0a020', 16)}おすすめ</button></div>
    <ul class="dgc-list">${have.map((s) => { const S = G.SKILLS[s], n = eq.indexOf(s); return row(`data-s="${s}"`, `${n >= 0 ? `<i class="dgc-no">${n + 1}</i>` : '<i class="dgc-no off"></i>'}${C.ic(S.icon, 22)}`, S.name, S.d, `待ち${S.cd}`, n >= 0 ? 'on' : ''); }).join('')}
    ${show.map((s) => { const S = G.SKILLS[s]; return row('disabled', `<i class="dgc-no off"></i>${lic('lock', '888', 20)}`, S.name, S.d, `Lv${lvReq(k, s)}で`, 'lock'); }).join('')}</ul>
    ${hide > 0 ? `<p class="dgc-hint">ほかに ${hide} こ（Lv を上げると出る）</p>` : ''}`;
  body.querySelectorAll('[data-s]').forEach((b) => b.addEventListener('click', () => {
    let e = myEq(k).slice(); const s = b.dataset.s;
    if (e.includes(s)) { if (e.length > 1) e = e.filter((x) => x !== s); } else { e.push(s); if (e.length > G.SLOTS) e.shift(); }
    setEq(k, e); viewPrep('sk');
  }));
  $('#dgcrec').addEventListener('click', () => { setEq(k, recSkills(k, lv)); viewPrep('sk'); });
}
function tabEmb(body, k) {
  const E = embAll(), cur = E.sets[E.cur], top = best().top || 0;
  const list = (T, big) => {
    const keys = Object.keys(T), have = keys.filter((x) => K.embOpen(T[x], top)), locked = keys.filter((x) => !have.includes(x));
    const on = (x) => (big ? cur.b === x : cur.s.includes(x));
    return `<ul class="dgc-list">${have.map((x) => { const M = T[x], [n, c] = M.icon.split('#'); return row(`data-${big ? 'b' : 'e'}="${x}"`, `<i class="dgc-no${on(x) ? '' : ' off'}">${on(x) ? '✓' : ''}</i>${lic(n, c, 22)}`, M.name, M.d, '', on(x) ? 'on' : ''); }).join('')}
      ${locked.slice(0, 1).map((x) => row('disabled', `<i class="dgc-no off"></i>${lic('lock', '888', 20)}`, T[x].name, T[x].d, `${T[x].at}階で`, 'lock')).join('')}</ul>${locked.length > 1 ? `<p class="dgc-hint">ほかに ${locked.length - 1} こ（上の階で出る）</p>` : ''}`;
  };
  body.innerHTML = `<div class="dgc-bar1"><span class="dgc-sets">${[0, 1, 2].map((i) => `<button type="button" data-set="${i}" class="${E.cur === i ? 'on' : ''}">セット${i + 1}</button>`).join('')}</span><button type="button" class="dg-btn sub dgc-rec" id="dgcrec">${lic('star', 'e0a020', 16)}おすすめ</button></div>
    <h3 class="dgc-h">大きい紋章（1 つ）</h3>${list(K.EMB_BIG, true)}
    <h3 class="dgc-h">小さい紋章（2 つ）</h3>${list(K.EMB_SMALL, false)}`;
  const put = () => { embSave(E); viewPrep('emb'); };
  body.querySelectorAll('[data-set]').forEach((b) => b.addEventListener('click', () => { E.cur = +b.dataset.set; put(); }));
  body.querySelectorAll('[data-b]').forEach((b) => b.addEventListener('click', () => { cur.b = cur.b === b.dataset.b ? null : b.dataset.b; put(); }));
  body.querySelectorAll('[data-e]').forEach((b) => b.addEventListener('click', () => { const x = b.dataset.e; if (cur.s.includes(x)) cur.s = cur.s.filter((y) => y !== x); else { cur.s.push(x); if (cur.s.length > 2) cur.s.shift(); } put(); }));
  $('#dgcrec').addEventListener('click', () => { E.sets[E.cur] = K.recEmb(ROLE[k], top); put(); });
}
function tabGear(body) {
  const w = wearGet();
  const card = (key) => {
    const R = K.RAIDSET[key], o = rsGet(key), n = o.arm.length, on = w === key;
    const canMake = (cost) => Object.entries(cost).every(([m, c]) => (o.m[m] || 0) >= c);
    return `<div class="dgc-set${on ? ' on' : ''}" style="--sc:${R.col}">
      <p class="dgc-sh"><b>${R.name}</b><small>${n}/4</small><button type="button" class="dgc-wear${on ? ' on' : ''}" data-wear="${key}">${on ? '着ている' : '着る'}</button></p>
      <p class="dgc-mats"><span>${lic('key', 'd8a000', 14)}鍵 ${o.keys}</span>${Object.entries(R.mats).map(([m, M]) => `<span>${lic(M.ic, M.c.slice(1), 14)}${o.m[m] || 0}</span>`).join('')}</p>
      <ul class="dgc-parts">${R.parts.map((P) => { const has = o.arm.includes(P.part); return `<li><b>${P.n}</b><small>${Object.entries(P.cost).map(([m, c]) => R.mats[m].n.slice(0, 2) + c).join('・')}</small><button type="button" data-mk="${key}:${P.part}"${has || !canMake(P.cost) ? ' disabled' : ''}>${has ? 'できた' : '作る'}</button></li>`; }).join('')}</ul>
      ${R.bonus.map(([c, t]) => `<p class="dgc-bonus${on && n >= c ? ' on' : ''}"><i>${c}部位</i>${t}</p>`).join('')}
    </div>`;
  };
  body.innerHTML = `${card('eye')}${card('angel')}
    <h3 class="dgc-h">島の装備・ストーン</h3>
    <div class="dgc-links">${[['gear', 'shield', '装備'], ['exch', 'arrow-left-right', '交換所'], ['skill', 'award', '熟練度']].map(([t, ic, n]) => `<a class="dg-btn sub" href="play.html?tab=${t}">${C.icon(ic, { size: 16 })}<span>${n}</span></a>`).join('')}</div>`;
  body.querySelectorAll('[data-wear]').forEach((b) => b.addEventListener('click', () => { wearSet(b.dataset.wear); viewPrep('gear'); }));
  body.querySelectorAll('[data-mk]').forEach((b) => b.addEventListener('click', () => {
    const [key, part] = b.dataset.mk.split(':'), R = K.RAIDSET[key], o = rsGet(key), P = R.parts.find((x) => x.part === part);
    if (!P || o.arm.includes(part) || !Object.entries(P.cost).every(([m, c]) => (o.m[m] || 0) >= c)) return;
    for (const [m, c] of Object.entries(P.cost)) o.m[m] -= c;
    o.arm.push(part); rsSet(key, o); viewPrep('gear');
  }));
}

// ---------- ボス：大ボス（25・50・75・100 階）とレイドのボス ----------
function viewBossPick() {
  const top = best().top || 0, all = qs.has('dgall');
  const rows = [
    ...F.bossFloors().map((fl) => { const key = F.bossOf(fl), ok = all || top >= fl; return { key, fl, ok, sub: ok ? `${fl}階・Lv${F.foeLv(fl)}` : `${fl}階まで行くと出る` }; }),
    ...Object.entries(F.RAIDS).map(([key, R]) => {
      if (R.key) { const n = rsGet(R.key).keys; return { key, raid: true, ok: all || n > 0, sub: `${K.RAIDSET[R.key].keyName} ×${n}`, keyOf: R.key }; }
      return { key, raid: true, ok: all || top >= R.top, sub: top >= R.top || all ? `レイド・Lv${R.lv}` : `${R.top}階の大ボスのあと` };
    }),
  ];
  C.root.innerHTML = `<section class="dg-panel dgc">
    <div class="dgc-top"><button type="button" class="dgc-back" id="dgcback">${C.icon('arrow-left', { size: 18 })}<span>もどる</span></button><small>ボスをえらぶ</small></div>
    <ul class="dgc-list dgc-body">${rows.map((r) => row(`data-k="${r.key}"${r.ok ? '' : ' disabled'}`, `<span class="dgc-art">${C.spr('e', r.key, 'dgc-spr')}</span>`, G.ENEMIES[r.key].name, r.sub, r.ok ? C.icon('chevron-right', { size: 18 }) : lic('lock', '888', 16), (r.ok ? '' : 'lock ') + (r.raid ? 'raid' : ''))).join('')}</ul>
  </section>`;
  $('#dgcback').addEventListener('click', viewModes);
  C.root.querySelectorAll('[data-k]:not([disabled])').forEach((b) => b.addEventListener('click', () => {
    const r = rows.find((x) => x.key === b.dataset.k);
    viewParty('boss', r.fl || 25, r.raid ? r.key : null);
  }));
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
async function viewParty(mode, floor, raid = null) {
  C.root.innerHTML = '<section class="dg-panel dgc"><p class="dgc-hint">仲間をさがしています…</p></section>';
  const list = await candidates();
  let pick = (ls().get(MATES, []) || []).filter((id) => list.some((v) => v.id === id)).slice(0, 3);
  for (const v of list) { if (pick.length >= 3) break; if (!pick.includes(v.id)) pick.push(v.id); }
  const k = myJob(), lv = myLv(k);
  const title = mode === 'boss' ? (raid ? G.ENEMIES[raid].name : floor + '階の大ボス') : '1階から';
  const draw = () => {
    const sel = pick.map((id) => list.find((v) => v.id === id));
    C.root.innerHTML = `<section class="dg-panel dgc">
      <div class="dgc-top"><button type="button" class="dgc-back" id="dgcback">${C.icon('arrow-left', { size: 18 })}<span>もどる</span></button><small>${title}・仲間 ${pick.length}/3</small></div>
      <div class="dgc-party">
        <div class="dgc-pm me"><span class="dgc-art">${C.spr('a', k, 'dgc-spr')}</span><b>自分</b><small>${JOB[k].name}</small></div>
        ${[0, 1, 2].map((i) => { const v = sel[i]; return v ? `<button type="button" class="dgc-pm" data-x="${v.id}"><span class="dgc-art">${C.spr('a', v.key, 'dgc-spr')}</span><b>${JOB[v.key].name}</b><small>Lv${lv}</small></button>` : '<div class="dgc-pm empty"><b>＋</b></div>'; }).join('')}
      </div>
      <p class="dgc-hint">押して入れる・外す（仲間も Lv${lv}）</p>
      <ul class="dgc-cand">${list.map((v) => `<li><button type="button" class="${pick.includes(v.id) ? 'on' : ''}" data-v="${v.id}">${C.roleBadge(v.key, 14)}<b>${C.esc(v.who)}</b><span>${JOB[v.key].name}</span><i>${pick.includes(v.id) ? '入っている' : '入れる'}</i></button></li>`).join('')}</ul>
      <button type="button" class="dg-btn" id="dgcgo"${pick.length === 3 ? '' : ' disabled'}>${C.icon('swords', { size: 18 })}<span>${raid && F.RAIDS[raid].key ? '鍵を使って出発' : 'この 4 人で出発'}</span></button>
    </section>`;
    $('#dgcback').addEventListener('click', mode === 'boss' ? viewBossPick : viewModes);
    const flip = (id) => { if (pick.includes(id)) pick = pick.filter((x) => x !== id); else if (pick.length < 3) pick.push(id); draw(); };
    C.root.querySelectorAll('[data-v],[data-x]').forEach((b) => b.addEventListener('click', () => flip(b.dataset.v || b.dataset.x)));
    $('#dgcgo').addEventListener('click', () => {
      const kk = raid && F.RAIDS[raid].key;
      if (kk && !qs.has('dgall')) { const o = rsGet(kk); if (o.keys < 1) return viewBossPick(); o.keys--; rsSet(kk, o); } // 鍵は入る時に 1 つ使う
      ls().set(MATES, pick);
      const me = { key: k, lv, eq: myEq(k), who: '自分' };
      const mates = pick.map((id) => { const v = list.find((x) => x.id === id); return { id: v.id, who: v.who, key: v.key, lv }; });
      const run = F.newClimb(Date.now().toString(36), me, mates, { mode, floor, raid, kit: myKit() });
      leaveHome(); C.setRun(run); C.save(); C.battle();
    });
    done();
  };
  draw();
}

const dropIc = (k) => { const [n, c] = F.DROP[k].icon.split('#'); return lic(n, c, 16); };
// ---------- 通常・ボスの挑戦の中 ----------
// 上の帯：今の階・恵みの数・次の大ボス
export function topBar(run) {
  const nb = Math.min(F.FLOOR_MAX, Math.ceil(run.floor / F.BOSS_EVERY) * F.BOSS_EVERY);
  return `<div class="dgc-top"><b>${C.icon('flag', { size: 18 })}<span>${run.floor}階</span></b><small>${run.mode === 'boss' ? (run.raid ? 'レイドのボス' : '大ボス') : `恵み ${run.bless.length}・大ボス ${nb}階`}</small></div>`;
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
    <p class="dgc-big">${run.raid ? G.ENEMIES[run.raid].name : F.floorType(run.floor) === 'boss' ? '大ボスの階' : run.floor + '階へ'}</p>
    <div class="dg-foes dgc-foes">${F.encounter(run.floor, run.seed, run.raid).filter((e) => !e.reserve).map((e) => `<button type="button" class="dg-foe" data-k="${e.key}" data-lv="${e.lv}"><span class="dg-art e">${C.spr('e', e.key)}</span><b>${G.ENEMIES[e.key].name}</b><small>Lv${e.lv}</small></button>`).join('')}</div>
    ${teamList(run)}
    <button type="button" class="dg-btn" id="dgcgo">${C.icon('swords', { size: 18 })}<span>たたかう</span></button>
    <div class="dgc-2b"><button type="button" class="dg-btn sub" id="dgchome">はじめの画面</button><button type="button" class="dg-btn sub" id="dgcquit">やめる</button></div>
  </section>`;
  // 敵・仲間を押すと中身（能力と技）が出る（前の戦いの画面と同じ）
  C.root.querySelectorAll('.dgc-foes .dg-foe').forEach((b) => b.addEventListener('click', () => { const k = b.dataset.k; C.hydrate(C.sheet(`<div class="dg-shead">${C.spr('e', k, 'dg-sspr')}<div><h2>${G.ENEMIES[k].name}</h2><p>Lv${b.dataset.lv}</p></div></div>${C.unitHtml({ key: k, lv: +b.dataset.lv }, 'e')}`)); }));
  C.root.querySelectorAll('.dgc-team li[data-uid]').forEach((b) => b.addEventListener('click', () => { const m = run.team.find((x) => x.uid === b.dataset.uid); if (m) C.hydrate(C.sheet(`<div class="dg-shead">${C.spr('a', m.key, 'dg-sspr')}<div><h2>${C.esc(m.who)}</h2><p>${G.ALLIES[m.key].name} Lv${m.lv}</p></div></div>${C.unitHtml(m, 'a')}`)); }));
  $('#dgcgo').addEventListener('click', () => C.battle());
  $('#dgchome').addEventListener('click', goHome);
  $('#dgcquit').addEventListener('click', () => { if (confirm('この挑戦をやめますか？（次は 1 階から）')) { run.phase = 'over'; record(run); C.save(); C.render(); } });
  done();
}
function teamList(run) {
  return `<ul class="dgc-team">${run.team.map((m) => { const mx = G.maxHpOf(m); return `<li class="${m.hp <= 0 ? 'down' : ''}" data-uid="${m.uid}">${C.roleBadge(m.key, 14)}<b>${C.esc(m.who)}</b>${C.hpBar(Math.max(0, m.hp), mx, true)}</li>`; }).join('')}</ul>`;
}
// 1 人ずつの表：前の戦いの表（app.js の viewResult）と同じ形。1 人 1 行に 与ダメ・防御・回復・受けた の 4 つの数字とバーを横に並べる。いちばん活やくした人に MVP
const mvpScore = (s) => (s.d || 0) + (s.b || 0) + (s.h || 0) * 1.2;
function statHtml(run, src) {
  const all = run.team.map((m) => ({ m, s: src[m.uid] || {} })), top = all.slice().sort((a, b) => mvpScore(b.s) - mvpScore(a.s))[0];
  const mvp = top && mvpScore(top.s) > 0 ? top.m.uid : null;
  const mx = (k) => Math.max(1, ...all.map((r) => r.s[k] || 0));
  const cell = (r, k, c) => `<td><span class="dg-val">${r.s[k] || 0}</span><span class="dg-bar ${c}"><i style="width:${((r.s[k] || 0) / mx(k)) * 100}%"></i></span></td>`;
  return `<table class="dg-tbl dgc-tbl"><thead><tr><th></th><th>${C.icon('swords', { size: 18 })}<small>与ダメ</small></th><th>${C.ic('cx:shield', 18)}<small>防御</small></th><th>${C.icon('heart', { size: 18 })}<small>回復</small></th><th>${C.icon('skull', { size: 18 })}<small>受けた</small></th></tr></thead>
    <tbody>${all.map((r) => `<tr><th><div class="dgc-th">${C.roleBadge(r.m.key, 16)}<span class="dgc-tn">${r.m.uid === mvp ? '<i class="dgc-mvp">MVP</i>' : ''}<span>${C.esc(r.m.who)}</span></span></div></th>${cell(r, 'd', 'r')}${cell(r, 'b', 'b')}${cell(r, 'h', 'g')}${cell(r, 't', 'p')}</tr>`).join('')}</tbody></table>`;
}
// 長い名前は字を小さくして 1 行に全部入れる（切らない）
function fitNames() { for (const s of document.querySelectorAll('.dgc-tn>span, .dgc-team li>b')) { let f = parseFloat(getComputedStyle(s).fontSize) || 12; while (s.scrollWidth > s.clientWidth + 1 && f > 8) s.style.fontSize = --f + 'px'; } }
const statOf = (L) => L.stat || Object.fromEntries(Object.entries(L.dealt || {}).map(([k, n]) => [k, { d: n }])); // 前の版の記録は攻撃だけ
// 1 階ごとの表：1 人ずつの活やく・ドロップ。1.5 秒で次の階へ（「止める」で止まる）
let autoT = null;
function viewFloor(run, auto) {
  const L = run.last || { floor: run.floor, dealt: {}, drop: {} };
  const src = statOf(L);
  const drops = Object.entries(L.drop || {});
  C.root.innerHTML = `<section class="dg-panel dgc dgc-res">
    <div class="dgc-top"><b>${C.icon('check', { size: 18 })}<span>${L.floor}階 クリア</span></b><small id="dgccount">${auto ? '次へ 1.5秒' : ''}</small></div>
    <div class="dgc-statw" id="dgcstat">${statHtml(run, src)}</div>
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
  const src = run.tot || Object.fromEntries(Object.entries(run.dmg || {}).map(([k, n]) => [k, { d: n }]));
  const drops = Object.entries(run.drops || {});
  C.root.innerHTML = `<section class="dg-panel dgc dgc-res ${clear ? 'win' : 'lose'}">
    <div class="dgc-top"><b>${C.icon(clear ? 'crown' : 'flag', { size: 18 })}<span>${clear ? (boss ? '大ボスをたおした' : '100階 踏破！') : `${run.floor}階で力つきた`}</span></b><small>${boss || clear ? '' : '次は 1 階から'}</small></div>
    <div class="dgc-statw" id="dgcstat">${statHtml(run, src)}</div>
    <h3 class="dgc-h">手に入れた物</h3>
    <p class="dgc-drops">${drops.length ? drops.map(([k, n]) => `<span>${dropIc(k)}${F.DROP[k].name} ×${n}</span>`).join('') : '<span class="none">なし</span>'}</p>
    <button type="button" class="dg-btn" id="dgcagain">はじめの画面へ</button>
  </section>`;
  $('#dgcagain').addEventListener('click', () => { C.setRun(null); C.save(); viewModes(); });
  done();
}
// 記録：いちばん上の階・踏破の回数・手に入れた物（端末の中）。1 回の挑戦で 1 回だけ
export function record(run) {
  if (!run || run.counted) return;
  run.counted = true;
  const b = best(), top = run.phase === 'clear' ? run.floor : run.floor - 1;
  if (run.mode !== 'boss') { b.top = Math.max(b.top || 0, top); if (run.phase === 'clear') b.clears = (b.clears || 0) + 1; }
  ls().set(BEST, b);
  const bag = ls().get(BAG, {}) || {};
  for (const [k, n] of Object.entries(run.drops || {})) {
    const D = F.DROP[k];
    if (D && D.set) { const o = rsGet(D.set); if (D.keyOf) o.keys += n; else o.m[D.mat] = (o.m[D.mat] || 0) + n; rsSet(D.set, o); continue; } // 鍵・レイドの素材は job_test.html と同じ所へ
    bag[k] = (bag[k] || 0) + n;
  }
  ls().set(BAG, bag);
  report(run, true);
}
// 受け口へ送る（管理者だけ）：10 階ごとと、挑戦が終わった時だけ。送るのは前に送ってから増えたドロップ
let REC = null;
async function recApi() {
  if (REC !== null) return REC;
  try { const { whoami, api } = await import('../mine.js'); const W = await whoami(); REC = W && W.me && W.me.staff && W.mode !== 'demo' ? { api, config: W.config || (await (await import('../common.js')).load('config')) } : false; } catch (e) { REC = false; }
  return REC;
}
async function report(run, end) {
  const A = await recApi(); if (!A) return;
  const sent = run.sent || {}, drops = {};
  for (const [k, n] of Object.entries(run.drops || {})) { const d = n - (sent[k] || 0); if (d > 0) drops[k] = d; }
  run.sent = { ...(run.drops || {}) }; C.save();
  const body = { run: run.seed.replace(/[^a-z0-9]/g, '').slice(0, 24).padEnd(4, '0'), mode: run.mode === 'boss' ? 'boss' : 'climb', floor: run.floor, end: !!end, won: run.phase === 'clear', drops };
  try { await A.api(A.config, '/play/dungeon', body); } catch (e) { console.warn('ダンジョンの記録', e && (e.code || e.message)); }
}
// 戦いのあと（app.js の battle() から）
export function after(res) {
  const run = C.getRun();
  const out = F.applyClimb(run, res);
  if (out.win) { const r = gainXp(myJob(), run.raid || F.floorType(out.floor) === 'boss' ? 6 : 1); if (r.lv > (run.lvShown || 0)) run.lvShown = r.lv; } // 役職の経験：1 階で 1・大ボスで 6
  if (out.win && run.phase !== 'clear' && run.mode !== 'boss' && out.floor % F.BLESS_EVERY === 0) report(run, false); // 10 階ごとのまとめ送り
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
.dgc-home .dgc-modes{flex:1 1 auto;min-height:0;overflow:auto;grid-auto-rows:minmax(0,150px);align-content:stretch}.dgc-home .dgc-modes li{display:flex}.dgc-home .dgc-mode{flex:1}
.dgc *{box-sizing:border-box}
.dgc-top{display:flex;align-items:center;justify-content:space-between;gap:8px;min-height:36px}
.dgc-top b{display:flex;align-items:center;gap:6px;font-size:18px;white-space:nowrap}
.dgc-top small{font-size:13px;opacity:.75;white-space:nowrap;overflow:hidden;text-overflow:clip}
.dgc-back{display:flex;align-items:center;gap:4px;background:none;border:0;font:inherit;font-weight:700;color:inherit;padding:6px 0;white-space:nowrap}
.dgc-tabs{display:grid;grid-template-columns:repeat(4,1fr);gap:6px}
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
.dgc-me{display:flex;align-items:center;gap:10px;padding:8px 10px;border-radius:14px;background:rgba(255,255,255,.75);border:2px solid rgba(0,0,0,.1);font:inherit;color:inherit;text-align:left;width:100%}
.dgc-mid{display:flex;flex-direction:column;gap:3px;min-width:0;flex:1}
.dgc-l1 em{font-style:normal;font-weight:800;font-size:13px}
.dgc-xp{flex:1;min-width:24px;height:6px;border-radius:3px;background:rgba(0,0,0,.12);overflow:hidden}.dgc-xp i{display:block;height:100%;background:#4cb85c}
.dgc-go{display:flex;align-items:center;font-size:12px;font-weight:700;white-space:nowrap;opacity:.8;flex:none}
.dgc-note{display:flex;align-items:center;gap:6px;margin:0;padding:6px 10px;border-radius:10px;background:#fff6dc;font-size:13px;white-space:nowrap;overflow:hidden}
.dgc-main{display:flex;flex-direction:column;align-items:stretch;gap:4px}
.dgc-play{display:flex!important;align-items:center;justify-content:center;gap:10px;margin:0!important;width:100%;padding-top:14px!important;padding-bottom:14px!important}
.dgc-play>span{display:flex;flex-direction:column;align-items:flex-start;line-height:1.2}.dgc-play b{font-size:22px;white-space:nowrap}.dgc-play small{font-size:12px;opacity:.85;white-space:nowrap}
.dgc-quit{align-self:center;font-size:13px;padding:4px 8px}
.dgc-modes{list-style:none;margin:0;padding:0;display:grid;gap:8px}
.dgc-mode{width:100%;display:flex;align-items:center;gap:12px;padding:16px 12px;border-radius:14px;border:2px solid rgba(0,0,0,.12);background:rgba(255,255,255,.8);font:inherit;color:inherit;text-align:left}
.dgc-mi{flex:none;width:46px;height:46px;border-radius:12px;display:grid;place-items:center;background:color-mix(in srgb,var(--mc) 16%,#fff)}
.dgc-mt{flex:1;min-width:0;display:flex;flex-direction:column}.dgc-mode b{font-size:18px;white-space:nowrap}.dgc-mode small{font-size:12px;opacity:.75;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.dgc-bar1{display:flex;align-items:center;justify-content:space-between;gap:8px;white-space:nowrap}
.dgc-rec{display:flex!important;align-items:center;gap:4px;margin:0!important;flex:none;width:auto!important;min-height:0!important;height:auto!important;line-height:1.2!important;padding:6px 12px!important;font-size:14px!important;white-space:nowrap}
.dgc-list{list-style:none;margin:6px 0 0;padding:0;display:grid;gap:6px}
.dgc-row{width:100%;display:flex;align-items:center;gap:8px;font:inherit;color:inherit;padding:8px 10px;border-radius:10px;border:2px solid rgba(0,0,0,.12);background:rgba(255,255,255,.75);text-align:left}
.dgc-row.on{border-color:#e0a020;background:#fff6dc}.dgc-row.lock{opacity:.5}
.dgc-row.raid{border-color:rgba(154,78,224,.35)}
.dgc-tx{flex:1;min-width:0;display:flex;flex-direction:column;line-height:1.25}.dgc-tx b{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.dgc-tx small{font-size:12px;opacity:.75;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.dgc-row em{font-style:normal;font-size:12px;opacity:.75;white-space:nowrap;flex:none;display:flex;align-items:center}
.dgc-sets{display:flex;gap:4px}.dgc-sets button{font:inherit;font-size:13px;font-weight:700;padding:6px 9px;border-radius:9px;border:2px solid rgba(0,0,0,.15);background:rgba(255,255,255,.6);white-space:nowrap}
.dgc-sets button.on{background:#2b2238;color:#fff;border-color:#2b2238}
.dgc-set{border:2px solid var(--sc);border-radius:12px;padding:8px 10px;background:rgba(255,255,255,.75);margin-bottom:8px}
.dgc-sh{display:flex;align-items:center;gap:8px;margin:0;white-space:nowrap}.dgc-sh b{flex:1}.dgc-sh small{opacity:.7}
.dgc-wear{font:inherit;font-size:12px;font-weight:700;padding:4px 10px;border-radius:8px;border:2px solid var(--sc);background:#fff;white-space:nowrap}.dgc-wear.on{background:var(--sc);color:#fff}
.dgc-mats{display:flex;gap:10px;margin:6px 0;font-size:13px;white-space:nowrap}.dgc-mats span{display:flex;align-items:center;gap:3px}
.dgc-parts{list-style:none;margin:0;padding:0;display:grid;grid-template-columns:1fr;gap:4px}
.dgc-parts li{display:flex;align-items:center;gap:4px;font-size:12px;white-space:nowrap;min-width:0}.dgc-parts b{overflow:hidden;text-overflow:ellipsis}.dgc-parts small{opacity:.6;flex:1;overflow:hidden;text-overflow:clip}
.dgc-parts button{font:inherit;font-size:12px;padding:2px 8px;border-radius:7px;border:1px solid rgba(0,0,0,.2);background:#fff;flex:none}
.dgc-bonus{margin:4px 0 0;font-size:12px;opacity:.55;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.dgc-bonus.on{opacity:1;font-weight:700}.dgc-bonus i{font-style:normal;margin-right:6px}
.dgc-links{display:grid;grid-template-columns:repeat(3,1fr);gap:6px;margin-top:6px}.dgc-links .dg-btn{display:flex!important;align-items:center;justify-content:center;gap:4px;margin:0!important;white-space:nowrap;text-decoration:none;padding-left:4px!important;padding-right:4px!important}
.dgc-art{width:44px;height:44px;flex:none;display:grid;place-items:center}.dgc-spr{width:44px;height:44px;image-rendering:pixelated;object-fit:contain}
.dgc-me>div{min-width:0;flex:1}
.dgc-l1,.dgc-l2{display:flex;align-items:center;gap:6px;margin:0;white-space:nowrap;overflow:hidden}
.dgc-l2{font-size:12px;gap:8px;margin-top:2px}.dgc-l2 span{display:flex;align-items:center;gap:3px}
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
.dgc-team li{display:flex;align-items:center;gap:8px;white-space:nowrap}.dgc-team li b{width:112px;flex:none;overflow:hidden;text-overflow:ellipsis}.dgc-team .dg-hpb{flex:1}
.dgc-team li.down{opacity:.45}
.dgc-h{font-size:14px;margin:4px 0 0;white-space:nowrap}
.dgc-dmg{list-style:none;margin:0;padding:0;display:grid;grid-template-columns:auto minmax(0,max-content) minmax(48px,1fr) auto;gap:8px 6px;align-content:start;align-items:center}
.dgc-dmg li{display:contents;align-items:center;gap:6px;white-space:nowrap}
.dgc-dmg b{overflow:hidden;text-overflow:ellipsis;font-size:14px}.dgc-dmg em{font-style:normal;font-weight:800;text-align:right;font-variant-numeric:tabular-nums}
.dgc-bar{height:12px;border-radius:6px;background:rgba(0,0,0,.1);overflow:hidden}.dgc-bar i{display:block;height:100%;background:linear-gradient(90deg,#ff8a5a,#e0402a)}
.dgc-bar.b i{background:linear-gradient(90deg,#7cb8ff,#3a7ad8)}.dgc-bar.h i{background:linear-gradient(90deg,#8ae89a,#3aa84c)}.dgc-bar.t i{background:linear-gradient(90deg,#b8a8c8,#7a6a8a)}
.dgc>.dgc-statw{flex:1 1 auto;min-height:0;overflow:auto}
.dgc-tbl th:first-child{width:36%}.dgc-tbl td{padding:0 3px}
.dgc-tbl tbody th{display:table-cell;overflow:hidden}.dgc-th{display:flex;align-items:center;gap:4px;min-width:0;overflow:hidden}
.dgc-tn{flex:1 1 0;display:flex;flex-direction:column;align-items:flex-start;min-width:0;font-size:12px}.dgc-tn>span{display:block;max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.dg-bar.p i{background:#b49ad8}
.dgc-mvp{font-style:normal;font-size:10px;font-weight:800;line-height:1.3;color:#fff;background:#e0a020;border-radius:5px;padding:0 4px}
.dgc-foes{flex:none}.dgc-team li[data-uid]{cursor:pointer}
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

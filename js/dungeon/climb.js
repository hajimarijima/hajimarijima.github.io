// ダンジョンのはじめの画面（つづきから・はじめる・モード 4 つ）と「じゅんび」（役職・技・紋章・装備）、通常・百階の塔・ボス・レイド（）の画面。
//   決まりは js/dungeon/floors.js（階・敵・ドロップ）・skills20.js（技 24）・kit.js（紋章・レイドの装備・役職 Lv）。
//   戦いの画面は js/dungeon/app.js の battle() をそのまま使う（app.js が init で部品を渡す）。
//   モード：通常（終わりなく続く。自分＋ほかのプレイヤー 3 人）・百階の塔（1 人から。tower.js）・ボス（25 階ごとの大ボス）・レイド（業火・雪鬼・大蛇・魔眼・天使）・修行（道場のかかしで技をみがく）
//   モードは別々に進む：今のモードの途中は town.dg.slots に置いておき、もどるとそこから（やめるか聞かない）。受け口には書かない
//   残す所：役職＝town.myjob・役職 Lv＝town.jobtest の JL（経験は town.dg.xp）・技の枠＝town.dg.eq・紋章＝town.dg.emb1（役職ごとに 1 つ）
//          百階の塔＝tower.js（その回だけの仲間・技・パッシブ）
//          レイドの装備と鍵＝town.jt.eye・town.jt.angel・town.jt.wear（job_test.html と同じ）
//   じゅんび＝装備（着ている・作る・交換。防具の穴を押してストーンをはめる）／技／紋章／ストーン（持っている石・効果・振り直し）／道具（道具と熟練度）／素材。役職は最初に選んだら変えない（上の自分のカードに出すだけ）（持っている数の一覧。持ち物を並べる画面は作らない）。島の物は遊ぶ（play.html）と同じ部品（js/play/bag.js）をここで開く
//   レイドのモード＝ボスをえらぶ／鍵／ごほうび
//   受け口（POST /play/dungeon）へは 10 階ごとと終わった時だけ送る（管理者だけ。tools/webhook/worker.mjs の dungeonRec）
import * as G from './rules.js';
import * as F from './floors.js';
import * as K from './kit.js';
import { TREE, lvReq, learned, recSkills } from './skills20.js';
import * as T from './tower.js';
import { JOB, JOB_KEYS } from '../jobs/data.js';
import { fillPix } from './pixic.js';
import { raidWin, raidTime } from '../raidwin.js';

const BEST = 'town.dg.best', EQK = 'town.dg.eq', BAG = 'town.dg.bag', MATES = 'town.dg.mates', EMB = 'town.dg.emb1', XP = 'town.dg.xp', SLOTS = 'town.dg.slots';
let C = null; // app.js からの部品 { root, ic, icon, spr, hydrate, sheet, unitHtml, roleBadge, ls, getRun, setRun, save, render, battle, esc }
export function init(ctx) { C = ctx; addStyle(); { const b = C.ls.get(BAG, {}) || {}; if (F.moveOldShard(b)) C.ls.set(BAG, b); const fg = C.ls.get('town.dg.forge', {}) || {}; if (K.migrateForge(fg)) C.ls.set('town.dg.forge', fg); } } // 前の 紋章のかけら は ストーンのかけら へ
const $ = (s) => C.root.querySelector(s);
const ls = () => C.ls;
// 画面の高さいっぱい：見出しの帯の下から画面の下まで。中の一覧だけが動く（下に余白を作らない）
function fit() { const s = C.root.querySelector('.dgc'); if (!s) return; s.style.height = Math.max(360, Math.floor(innerHeight - (s.getBoundingClientRect().top + scrollY) - 10 - (document.body.classList.contains('bsv-on') ? 72 : 0))) + 'px'; } // 未保存の帯（持ち物）が出ている時は、その分あける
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
// 読みこみの時に 1 回：村人の Lv（config.adventure.classLv からクラスをえらべる。?lv=5 でためせる）・レイドを出すか・受け口の控え（この端末が空の時だけ読む）
const A0 = { lv: 1, need: 5, raid: true, like: 0, staff: false, xpRest: null, xpPct: 0 };
// いいね応援（インスタのいいねで、味方みんなの攻撃が上がる。js/dungeon/floors.js の likePct）：じゅんびと戦いに 1 行で出す
export const likeNow = () => A0.like;
export const likeLine = () => `<p class="dgc-like">${lic('heart', 'e0506a', 15)}<span>いいね応援</span><b>+${A0.like}%</b></p>`;
const hasJob = () => { try { return JOB_KEYS.includes(localStorage.getItem('town.myjob')); } catch (e) { return true; } };
const LOCAL = /^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname);
export async function boot() {
  try {
    const [{ whoami }, { load }] = await Promise.all([import('../mine.js'), import('../common.js')]), W = await whoami(), CF = W.config || (await load('config')), cf = CF.adventure || {};
    A0.need = cf.classLv || 5; A0.raid = LOCAL || !!(W.me && W.me.staff) || !!cf.raid; A0.raidCfg = cf.raidCfg; { const er = cf.emblemRandom || {}; A0.embRand = !!(er.all || (er.staff && (LOCAL || (W.me && W.me.staff)))); }
    const life = W.villager ? await load('life').catch(() => ({})) : {}, LF = (W.villager && life[W.villager.key]) || {}; A0.lv = LF.level || 1;
    const qlv = LOCAL && /^\d+$/.test(qs.get('lv') || ''); if (qlv) A0.lv = +qs.get('lv');
    A0.staff = !!(W.me && W.me.staff) || (LOCAL && !qlv); // 管理者は Lv に関係なく入れる（手元は ?lv=3 で鍵の画面をためせる）
    { const IC = CF.inventory || {}, goal = IC.xpBase && IC.xpExp ? Math.round(IC.xpBase * Math.pow(A0.need - 1, IC.xpExp)) : 0; if (goal && typeof LF.xp === 'number' && !qlv) { A0.xpRest = Math.max(0, goal - LF.xp); A0.xpPct = Math.max(0, Math.min(100, Math.round((LF.xp / goal) * 100))); } }
    const tl = LOCAL && /^\d+$/.test(qs.get('like') || '') ? +qs.get('like') : null; // ?like=730（手元だけ）でためせる
    A0.like = F.likePct(tl != null ? { post: tl, latest: tl, sum10: tl } : W.me && W.me.likes, cf.like);
    const empty = [BEST, BAG, 'town.dg.forge'].every((k) => ls().get(k, null) == null);
    if (!hasJob() || empty) { const A = await recApi(); if (A) { const j = await A.api(A.config, '/play/dungeon', { do: 'get' }); if (empty && j.save) loadSave(j.save); if (JOB_KEYS.includes(j.job) && !hasJob()) setMyJob(j.job); } }
  } catch (e) { console.warn('冒険の控え', e && (e.code || e.message)); }
}
// 冒険は村人の Lv（config.adventure.classLv）から（12/13 本人。みんなに効く。管理者は Lv に関係なく入れる）。入ったら クラス → はじめの紋章 の順にえらぶ
const advLocked = () => !A0.staff && A0.lv < A0.need;
const needClass = () => !hasJob() && !advLocked();
// 控え：冒険の持ち物・記録（この端末の town.dg.* と鍵のボスのセット・クラスの Lv）。まとめ送りの時にいっしょに預ける（書き込みは増えない）。端末を変えた時・消えた時にここから戻す
const SAVE_KEYS = () => [BEST, BAG, EQK, EMB, EMBGOT, BKILLS, XP, EMBSTAR, BOSSDAY, FORGE_K, 'town.dg.forgewear', 'town.jt.eye', 'town.jt.angel', 'town.jt.wear'];
function makeSave() { const o = {}; for (const k of SAVE_KEYS()) { try { const v = localStorage.getItem(k); if (v != null) o[k] = v; } catch (e) { /* なし */ } } o.JL = jt().JL || {}; const s = JSON.stringify(o); return s.length <= 12000 ? s : null; }
function loadSave(s) {
  let o = null; try { o = JSON.parse(s); } catch (e) { return; } if (!o || typeof o !== 'object') return;
  for (const k of SAVE_KEYS()) if (typeof o[k] === 'string') { try { localStorage.setItem(k, o[k]); } catch (e) { return; } }
  if (o.JL && typeof o.JL === 'object') { const j = jt(); j.JL = { ...o.JL, ...(j.JL || {}) }; try { localStorage.setItem('town.jobtest', JSON.stringify(j)); } catch (e) { /* なし */ } }
}
const ROLE = { sword: 'dps', knight: 'tank', mage: 'dps', bow: 'dps', cleric: 'heal', hex: 'debuff' };
// 紋章：役職ごとに 1 つ（手に入れていない物は おすすめ にもどす）
const EMBGOT = 'town.dg.embgot', BKILLS = 'town.dg.bkills';
let islandRec = null; // 島の記録（魚の数など）。持ち物の画面を開いた時か、紋章のタブで 1 度だけ読む
const embCtx = (k = myJob()) => { const b = best(); if (A0.embRand) embMigrate(); let rl = 0; try { rl = Math.max(0, (JSON.parse(localStorage.getItem('town.raid')) || {}).kills | 0); } catch (e) { rl = 0; } return { top: b.top || 0, job: k, lv: myLv(k), got: ls().get(EMBGOT, []) || [], rand: A0.embRand, rec: { clears: b.clears || 0, bkills: ls().get(BKILLS, 0) | 0, raid: rl, ...(islandRec || {}) } }; };
const embOwn = (x, k = myJob()) => K.embHave(x, embCtx(k));
const myEmb = (k = myJob()) => { const o = ls().get(EMB, {}) || {}, top = best().top || 0, x = o[k]; return K.EMB[x] && (!K.EMB[x].job || K.EMB[x].job === k) && embOwn(x, k) ? x : ((r) => (embOwn(r, k) ? r : K.randEmbKeys.find((y) => embOwn(y, k)) || r))(K.recEmb(ROLE[k], top, (y) => embOwn(y, k))); };
// ランダムの形に変わった時に 1 回だけ：前の形（たどり着いた階）でもう持っていた紋章は、そのまま持っている物（town.dg.embgot）に入れる
//   まだ冒険に出ていない人（最高 0 階）は入れない（はじめの 3 つから 1 つ選ぶ＝viewEmbPick）
function embMigrate() { if (ls().get('town.dg.embmig', 0)) return; const top = best().top || 0, got = ls().get(EMBGOT, []) || []; if (top > 0) for (const k of K.randEmbKeys) if (top >= K.EMB[k].at && !got.includes(k)) got.push(k); ls().set(EMBGOT, got); ls().set('town.dg.embmig', 1); }
// この挑戦で出るかもしれない紋章（まだ持っていない物）。ランダムの形の人だけ
const embPool = () => (A0.embRand ? K.randEmbKeys.filter((k) => !embOwn(k)) : null);
const setEmb = (k, x) => { const o = ls().get(EMB, {}) || {}; o[k] = x; ls().set(EMB, o); };
// 技の★はなくした（どの技も★なしの強さ。前に上がっていた★も戦いには入れない）
// レイドの装備（job_test.html と同じ所）
const rsGet = (k) => { const R = K.RAIDSET[k]; let o = null; try { o = JSON.parse(localStorage.getItem(R.key)); } catch (e) { /* なし */ } o = o || {}; return { keys: o.keys == null ? 1 : o.keys, m: { ...Object.fromEntries(Object.keys(R.mats).map((x) => [x, 0])), ...(o.m || {}) }, arm: Array.isArray(o.arm) ? o.arm : [], ...Object.fromEntries(Object.entries(o).filter(([x]) => !['keys', 'm', 'arm'].includes(x))) }; };
const rsSet = (k, o) => { try { localStorage.setItem(K.RAIDSET[k].key, JSON.stringify(o)); } catch (e) { /* 残せなくても遊べる */ } };
const owned = (k) => !!K.RAIDSET[k] && rsGet(k).arm.length > 0; // 1 部位でも作っていれば「持っている」
const wearGet = () => { let w = null; try { w = localStorage.getItem('town.jt.wear'); } catch (e) { /* なし */ } return owned(w) ? w : null; }; // 持っていない装備は着られない
const wearSet = (k) => { try { if (k) localStorage.setItem('town.jt.wear', k); else localStorage.removeItem('town.jt.wear'); } catch (e) { /* なし */ } };
const myKit = () => { const w = wearGet(), e = myEmb(); return { emb: e, embStar: embStar(e), forge: K.wornForge(forgeGet(), ls().get('town.dg.forgewear', {}) || {}), wear: w, arm: w ? rsGet(w).arm.slice() : [], play: ls().get('town.dg.playgear', null) }; }; // play：ホームの防具にはめたストーン（戦いのモッド）

// 大ボスは 1 日 2 体まで（日本時間 0:00 で戻る）。倒した時に数える（端末の中。本番は受け口でも数える）
const BOSSDAY = 'town.dg.bossday', BOSS_PER_DAY = 2;
const jstDay = () => new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10);
const bossLeft = () => { const o = ls().get(BOSSDAY, {}) || {}; return Math.max(0, BOSS_PER_DAY - (o.d === jstDay() ? o.n || 0 : 0)); };
const bossCount = () => { const d = jstDay(), o = ls().get(BOSSDAY, {}) || {}; ls().set(BOSSDAY, { d, n: (o.d === d ? o.n || 0 : 0) + 1 }); };

// ---------- モード（4 つ。別々に進む） ----------
const MODES = [
  { m: 'climb', ic: ['arrow-big-down', '2f6fd0'], art: 'b75', name: '通常', d: '終わりなく深くもぐる' },
  { m: 'tower', ic: ['arrow-big-up', 'd99a16'], art: 'b100', name: '百階の塔', d: '1 人から仲間と力を集める' },
  { m: 'boss', ic: ['skull', 'd8483a'], art: 'boss', name: 'ボス', d: '大ボス・鍵のボス' },
  { m: 'raid', ic: ['swords', '8a44d8'], art: null, name: 'レイド', d: 'みんなで 1 体をけずる' },
];
const modeOf = (run) => (!run ? null : run.mode || null);
const slotsGet = () => ls().get(SLOTS, {}) || {};
const slotsSet = (o) => ls().set(SLOTS, o);
const ok = (r) => !!(r && r.mode && r.mode !== 'dojo' && r.v === 1 && r.team && ((r.phase !== 'over' && r.phase !== 'clear') || r.chest === 1)); // 開けていない大ボスの宝箱も「つづき」
function progressOf(m) { if (m === 'raid') return null; const cur = C.getRun(); if (modeOf(cur) === m && ok(cur)) return cur; const r = slotsGet()[m]; return ok(r) ? r : null; }
function runLabel(run) {
  if (!run) return '';
  const m = modeOf(run);
  if (m === 'boss') return run.chest === 1 ? 'ボス・宝箱を開ける' : run.raid ? 'ボス・' + G.ENEMIES[run.raid].name : 'ボス・' + run.floor + '階の大ボス';
  if (m === 'tower') return '百階の塔・' + run.floor + '階';
  return '通常・' + run.floor + '階';
}
// 今の挑戦を置いておく（モードを変える時）。前の版の挑戦（mode なし）は残さない
function stash() {
  const cur = C.getRun(); if (!cur) return;
  const m = modeOf(cur);
  if (m && ok(cur)) { const o = slotsGet(); o[m] = cur; slotsSet(o); }
  C.setRun(null); C.save();
}
// モードをえらぶ：そのモードの途中があれば続きから（ほかのモードの途中は置いたまま）。なければ始める画面
function startMode(m) {
  const cur = C.getRun();
  if (m === 'raid') return A0.raid ? viewRaid() : viewModes();
  if (m === 'climb') { const r = progressOf('climb'); if (r) return viewParty('climb', r.phase === 'next' ? r.floor + 1 : r.floor, null, r); } // 通常の続き：入るたびに仲間を選び直す（前の仲間を選んだ形で。12/13 本人）
  if (modeOf(cur) === m && ok(cur)) { leaveHome(); return C.render(); }
  stash();
  const o = slotsGet(), r = o[m];
  if (ok(r)) { delete o[m]; slotsSet(o); C.setRun(r); C.save(); leaveHome(); return C.render(); }
  if (m === 'boss') return viewBossPick();
  if (m === 'tower') return viewTowerStart();
  viewParty('climb', 1);
}
let prepOnce = !!qs.get('prep'); // ?prep=job：はじめに じゅんび（役職えらびの知らせから）
// ---------- はじめの紋章：3 枚のカードから 1 つ（ランダムの形の人だけ。選ばなかった 2 つは宝箱から出る） ----------
const needEmb = () => A0.embRand && !K.randEmbKeys.some((k) => embOwn(k));
function viewEmbPick(sel = null) {
  const card = (k) => { const E = K.EMB[k], [n, c] = E.icon.split('#'); return `<li><button type="button" class="dgc-ep${sel === k ? ' on' : ''}" data-k="${k}" style="--ec:#${c}">${CIRCLE}<span class="dgc-epi">${lic(n, c, 42)}</span><b>${E.name}</b><small>${E.when}</small>${E.d.split('・').map((x) => `<em>${x}</em>`).join('')}</button></li>`; };
  C.root.innerHTML = `<section class="dg-panel dgc dgc-epick">
    <div class="dgc-top"><b>${lic('sparkles', 'e0a020', 18)}<span>はじめの紋章</span></b><small>1 つえらぶ</small></div>
    <p class="dgc-eph">のこりの紋章は、強い敵と大ボスの宝箱から出る</p>
    <ul class="dgc-eps">${K.STARTER.map(card).join('')}</ul>
    <button type="button" class="dg-btn dgc-epgo" id="dgcepgo"${sel ? '' : ' disabled'}>${sel ? `${K.EMB[sel].name}にする` : 'カードを押してえらぶ'}</button>
  </section>`;
  C.root.querySelectorAll('.dgc-ep').forEach((b) => b.addEventListener('click', () => viewEmbPick(b.dataset.k)));
  $('#dgcepgo').addEventListener('click', () => { if (!sel) return; const got = ls().get(EMBGOT, []) || []; if (!got.includes(sel)) got.push(sel); ls().set(EMBGOT, got); for (const j of JOB_KEYS) setEmb(j, sel); viewModes(); });
  fitNames(); done();
}
function viewLocked() {
  C.root.innerHTML = `<section class="dg-panel dgc dgc-lock">
    <div class="dgc-top"><b>${C.ic('cx:lantern', 22)}<span>冒険</span></b><small>村人 Lv${A0.need} から</small></div>
    <div class="dgc-lkv">${CIRCLE}<span class="dgc-lkico">${lic('lock', 'c8902a', 40)}</span><b>冒険は村人 Lv${A0.need} から遊べます</b><p>いまは Lv${A0.lv}${A0.xpRest != null ? `・あと ${A0.xpRest} 経験値` : ''}</p>${A0.xpRest != null ? `<span class="dgc-lkbar"><i style="width:${A0.xpPct}%"></i></span>` : ''}<small>Lv${A0.need} になったら、クラスと紋章をえらべる</small></div>
    <a class="dg-btn dgc-lkback" href="play.html">遊ぶにもどる</a>
  </section>`;
  done();
}
export function viewModes() {
  home = true;
  if (advLocked()) return viewLocked(); // 村人の Lv が足りない：鍵の画面だけ（もどるだけ）
  if (needClass()) { prepOnce = false; return viewClass(); } // クラスをまだ決めていない（1 回だけ。決めたら二度と出ない）
  if (needEmb()) return viewEmbPick(); // ランダムの形で、だれでも使える紋章を 1 つも持っていない：はじめの 3 つから 1 つ選ぶ
  if (prepOnce) { prepOnce = false; return viewPrep(['sk', 'emb', 'gear', 'tool', 'stone', 'mat'].includes(qs.get('prep')) ? qs.get('prep') : 'gear'); }
  const k = myJob(), J = JOB[k], b = best(), lv = myLv(k), B = K.EMB[myEmb(k)];
  const xp = myXp(k), need = K.needXp(lv);
  const cur = ok(C.getRun()) ? C.getRun() : null, last = cur || MODES.map((M) => progressOf(M.m)).find(Boolean) || null;
  C.root.innerHTML = `<section class="dg-panel dgc dgc-home">
    <div class="dgc-top"><b>${C.ic('cx:lantern', 22)}<span>冒険</span></b><small>最高 ${b.top || 0}階・踏破 ${b.clears || 0}回</small></div>
    ${qs.get('from') === 'job' ? `<p class="dgc-note">${lic('swords', 'e0a020', 16)}<span>クラスは冒険にまとまりました</span></p>` : ''}
    <button type="button" class="dgc-me" id="dgcme">
      <span class="dgc-art">${C.spr('a', k, 'dgc-spr')}</span>
      <span class="dgc-mid"><span class="dgc-l1">${C.roleBadge(k, 14)}<b>${J.name}</b><em>Lv${lv}</em><span class="dgc-xp"><i style="width:${lv >= K.LV_MAX ? 100 : Math.round((xp / need) * 100)}%"></i></span></span>
      <span class="dgc-l2">${myEq(k).map((s) => `<span>${C.ic(G.SKILLS[s].icon, 14)}${G.SKILLS[s].name}</span>`).join('')}${B ? `<span>${lic(B.icon.split('#')[0], B.icon.split('#')[1], 14)}${B.name.replace('の紋章', '')}</span>` : ''}</span></span>
      <span class="dgc-go">じゅんび${C.icon('chevron-right', { size: 16 })}</span>
    </button>
    <div class="dgc-main">
      <button type="button" class="dg-btn dgc-play" id="dgcplay">${C.icon(last ? 'rotate-cw' : 'swords', { size: 22 })}<span><b>${last ? 'つづきから' : 'はじめる'}</b><small>${last ? runLabel(last) : '通常・1階から'}</small></span></button>
    </div>
    <h3 class="dgc-h">モードをえらぶ</h3>
    <ul class="dgc-modes">${MODES.map((M) => modeCard(M, b)).join('')}</ul>
  </section>`;
  $('#dgcme').addEventListener('click', () => viewPrep());
  $('#dgcplay').addEventListener('click', () => startMode(last ? modeOf(last) : 'climb'));
  C.root.querySelectorAll('.dgc-mode').forEach((x) => x.addEventListener('click', () => startMode(x.dataset.m)));
  done();
}
// モードのカード：大きな絵（左上）・名前・1 行の説明・進み具合。後ろにモードの色と魔法陣
const CIRCLE = '<svg class="dgc-mc" viewBox="-50 -50 100 100" aria-hidden="true"><g fill="none" stroke="currentColor"><circle r="47" stroke-width="1.2"/><circle r="41.5" stroke-width="5" stroke-dasharray="1 2.2 3 1.4 .6 2.6" opacity=".75"/><circle r="36" stroke-width=".8"/><path d="M0-36L31.2 18H-31.2Z M0 36L-31.2-18H31.2Z" stroke-width=".9"/><circle r="18" stroke-width="1"/><circle r="11" stroke-width="3" stroke-dasharray=".8 1.6"/></g></svg>';
function modeCard(M, b) {
  const p = progressOf(M.m), R = M.m === 'raid' ? raidState() : null;
  const art = C.spr(M.m === 'tower' && !p ? 'a' : 'e', M.m === 'raid' ? R.key : M.m === 'tower' && !p ? myJob() : M.art, 'dgc-mspr');
  const off = M.m === 'raid' && !A0.raid;
  const prog = off ? '準備中' : M.m === 'raid' ? (!R.open ? R.when : R.left > 0 ? `<i class="dgc-live"></i>開催中・あと ${R.left} 回` : 'きょうはおしまい')
    : M.m === 'climb' ? (p ? `つづき・${p.floor}階` : `最高 ${b.top || 0}階`)
    : M.m === 'tower' ? (p ? `つづき・${p.floor}階・${p.team.length}人` : `最高 ${b.ttop || 0}階・踏破 ${b.clears || 0}回`)
    : p ? 'つづき・' + (p.chest === 1 ? '宝箱' : G.ENEMIES[p.raid || F.bossOf(p.floor)].name) : `きょう あと ${bossLeft()} 体`;
  return `<li><button type="button" class="dgc-mode m-${M.m}"${off ? ' disabled' : ''} data-m="${M.m}" style="--mc:#${M.ic[1]}">${CIRCLE}<span class="dgc-mi">${art}</span><span class="dgc-mt"><b>${M.name}</b><small>${M.d}</small><em class="dgc-prog${p || (R && !off && R.open && R.left > 0) ? ' on' : ''}">${prog}</em></span></button></li>`;
}
function quitRun() {
  const run = C.getRun();
  if (run && run.mode && !run.counted) { if (run.phase !== 'clear') run.phase = 'over'; record(run); }
  C.setRun(null); C.save(); viewModes();
}

// ---------- じゅんび（役職・技・紋章・装備） ----------
let tab = 'sk', synced = false;
export function viewPrep(t) {
  if (t) tab = t;
  if (!['sk', 'emb'].includes(tab)) tab = 'sk'; // 冒険の準備は 技・紋章 だけ。装備・ストーンはホームの「装備」、作るのはホームの「クラフト」
  const k = myJob();
  C.root.innerHTML = `<section class="dg-panel dgc">
    <div class="dgc-top"><button type="button" class="dgc-back" id="dgcback">${C.icon('arrow-left', { size: 18 })}<span>もどる</span></button><small>じゅんび・${JOB[k].name} Lv${myLv(k)}</small></div>
    ${heroHtml(k)}
    ${likeLine()}
    <p class="dgc-gohome"><small>ホームで</small><a href="play.html?tab=gear">${lic('shield', 'c8a040', 16)}<span>装備・ストーン</span></a><a href="play.html?tab=craft">${lic('hammer', 'c87a3a', 16)}<span>クラフト</span></a></p>
    <div class="dgc-tabs dgc-tabs2e" role="tablist">${[['sk', '技'], ['emb', '紋章']].map(([x, n]) => `<button type="button" data-t="${x}" class="${tab === x ? 'on' : ''}">${n}</button>`).join('')}</div>
    <div class="dgc-body" id="dgcbody"></div>
  </section>`;
  $('#dgcback').addEventListener('click', viewModes);
  C.root.querySelectorAll('.dgc-tabs button').forEach((b) => b.addEventListener('click', () => viewPrep(b.dataset.t)));
  ({ sk: tabSkill, emb: tabEmb })[tab]($('#dgcbody'), k);
  if (!synced) { synced = true; syncPlayLook(k); }
  heroDraw(k);
  done();
}
// 自分の模型：島の村人の 3D の模型を、今の装備（遊ぶで着た防具＋冒険の装備＋役職の武器）で正面から 1 枚の絵にする（js/dungeon/sprites.js・同じ見た目は作り直さない）
const FORGE_K = 'town.dg.forge', forgeGet = () => ls().get(FORGE_K, {}) || {};
const wNoun = (k) => (['mage', 'hex', 'cleric'].includes(k) ? '杖' : k === 'bow' ? '弓' : '剣');
const forgeName = (fk, l, k) => K.FORGE[fk].name(wNoun(k))[Math.max(0, l - 1)];
let mySkin = null, playLook = {};
function heroHtml(k) {
  const worn = Object.keys(K.wornForge(forgeGet(), ls().get('town.dg.forgewear', {}) || {})), e = myEmb(), s = embStar(e);
  return `<div class="dgc-hero"><span class="dgc-h3d"><img id="dgch3d" alt=""></span><div class="dgc-hx"><b>${JOB[k].name} Lv${myLv(k)}</b>
    <small>${lic(K.EMB[e].icon.split('#')[0], K.EMB[e].icon.split('#')[1], 14)}${K.EMB[e].name}<span class="dgc-star">${'★'.repeat(s)}</span></small>
    <small class="dgc-hfg">${worn.length ? worn.map((x) => lic(K.FORGE[x].icon[0], K.FORGE[x].icon[1], 14)).join('') + `<span>冒険の装備 ${worn.length}/4</span>` : '<span>冒険の装備はホームのクラフトで</span>'}</small></div></div>`;
}
async function heroDraw(k) {
  const img = $('#dgch3d'); if (!img) return;
  try {
    if (mySkin == null) { mySkin = G.ALLIES[k] ? G.ALLIES[k].look.skin : 12; try { const W = await (await import('../mine.js')).whoami(); const v = W && W.villager; if (v && Number.isFinite(+v.skin)) mySkin = +v.skin; } catch (e) { /* 見本 */ } }
    const fg = K.wornForge(forgeGet(), ls().get('town.dg.forgewear', {}) || {}), wk = Object.keys(fg).find((x) => K.FORGE[x].p === 'w'), w = wk ? K.FORGE[wk].col(fg[wk]) : null;
    const look = { kind: 'villager', skin: mySkin, gear: k, armor: { ...playLook, ...K.forgeLook(fg) }, ...(w ? { tint: w } : {}) };
    const u = await (await import('./sprites.js')).spriteOf(look, 'right'); const i2 = $('#dgch3d'); if (i2) i2.src = u;
  } catch (e) { console.warn('模型', e); }
}
// ホームで着た防具を模型へ・はめたストーンを冒険で効かせる分（town.dg.playgear）を写す・冒険で出たかけらを ストーンのかけら へ入れる（本番だけ。1 ページ 1 回）
async function syncPlayLook(k) {
  try {
    const [{ whoami }, { load }, { makeStore }, ws, GH] = await Promise.all([import('../mine.js'), import('../common.js'), import('../play/store.js'), import('../workshop.js'), import('../play/gearhub.js')]);
    const W = await whoami(); if (!W.villager) return;
    const config = W.config || (await load('config')), store = makeStore(W, {});
    if (W.mode === 'live') await GH.flushDgShards(store);
    const v = await store.shop(); if (!v) return;
    const sum = ws.gearStats(config, v.kit || null).sum || {}; if (W.mode === 'live') ls().set('town.dg.playgear', Object.fromEntries(K.PLAY_MODS.filter((x) => sum[x]).map((x) => [x, sum[x]])));
    const nl = ws.kitLook({ kit: v.kit }); if (JSON.stringify(nl) !== JSON.stringify(playLook)) { playLook = nl; heroDraw(k); }
  } catch (e) { /* なし */ }
}
// クラスをえらぶ（はじめの 1 回だけ。決めたら変えられない。受け口にも 1 回だけ書く）
let clsSel = null;
function viewClass() {
  const k = clsSel, J = k && JOB[k];
  C.root.innerHTML = `<section class="dg-panel dgc dgc-cls">
    <div class="dgc-top"><b>${C.ic('cx:lantern', 22)}<span>クラスをえらぶ</span></b><small>あとから変えられない</small></div>
    <div class="dgc-body"><div class="dg-cards6 dgc-jobs">${JOB_KEYS.map((x) => `<button type="button" class="dg-card${x === k ? ' on' : ''}" data-k="${x}" style="--jc:${JOB[x].col}"><span class="dg-art">${C.spr('a', x)}</span><b>${JOB[x].name}</b><small>${G.ROLES[G.ALLIES[x].role].name}</small></button>`).join('')}</div>
    ${J ? `<p class="dgc-pas">${C.ic(G.ALLIES[k].pasIcon, 16)}<b>${J.pas[0]}</b><span>${J.pas[1]}</span></p><ul class="dgc-clsk">${recSkills(k, myLv(k)).map((s) => `<li>${C.ic(G.SKILLS[s].icon, 22)}<b>${G.SKILLS[s].name}</b></li>`).join('')}</ul>` : '<p class="dgc-hint">押すと、とくいな技が見られる</p>'}</div>
    <button type="button" class="dg-btn" id="dgcgo"${k ? '' : ' disabled'}>${k ? `<span>${J.name}に決める</span>` : '<span>クラスを 1 つえらぼう</span>'}</button>
  </section>`;
  C.root.querySelectorAll('.dg-card').forEach((x) => x.addEventListener('click', () => { clsSel = x.dataset.k; sfxSoft(); viewClass(); }));
  $('#dgcgo').addEventListener('click', async () => {
    const b = $('#dgcgo'); if (!clsSel || b.disabled) return; b.disabled = true;
    let k2 = clsSel; const A = await recApi();
    if (A) { try { const j = await A.api(A.config, '/play/dungeon', { do: 'job', job: k2 }); if (JOB_KEYS.includes(j.job)) k2 = j.job; } catch (e) { b.disabled = false; b.textContent = 'つながらない。もう一度押す'; return; } } // 前に決めた人は、その時のクラス
    setMyJob(k2); viewModes();
  });
  done();
}
function tabJob(body, k) {
  const J = JOB[k], lv = myLv(k), need = K.needXp(lv);
  body.innerHTML = `<div class="dg-cards6 dgc-jobs">${JOB_KEYS.map((x) => `<button type="button" class="dg-card${x === k ? ' on' : ''}" data-k="${x}" style="--jc:${JOB[x].col}"><span class="dg-art">${C.spr('a', x)}</span><b>${JOB[x].name}</b><small>Lv${myLv(x)}</small></button>`).join('')}</div>
    <p class="dgc-pas">${C.ic(G.ALLIES[k].pasIcon, 16)}<b>${J.pas[0]}</b><span>${J.pas[1]}</span></p>
    <p class="dgc-hint">${lv >= K.LV_MAX ? 'Lv は いちばん上' : `次の Lv まで あと ${need - myXp(k)} 階`}・技 ${learned(k, lv).length}/${TREE[k].length}</p>`;
  body.querySelectorAll('.dg-card').forEach((c) => c.addEventListener('click', () => { setMyJob(c.dataset.k); viewPrep('job'); }));
}
// 1 行の行：絵・名前・説明・右の字（覚えていない物は暗く）
const row = (attr, icn, name, d, right, cls = '') => `<li><button type="button" class="dgc-row ${cls}" ${attr}>${icn}<span class="dgc-tx"><b>${name}</b><small>${d}</small></span><em>${right}</em></button></li>`;
// 技の数字（★と Lv を入れた今の強さ）：威力・回復・盾・呼び出し。どれも無い技は効く状態の名前
const TGT = { one: '敵1体', weak: '弱った敵', strong: '強い敵', all: '敵全体', self: '自分', ally: '仲間1人', other: '仲間1人', allies: '味方全員', dead: '倒れた仲間' };
function skillNums(k, s) {
  const S = G.SKILLS[s], lv = G.skillLv({ up: {} }, s), f = G.makeFighter({ key: k, lv: myLv(k), eq: [] }, 'a', 0);
  const n = G.skillNum(s, lv, f), out = [];
  if (S.heal) out.push(['heart', '4cb85c', '回復' + n]);
  else if (S.pow) out.push(['swords', 'e05a48', '威力' + n + (S.hits ? '×' + S.hits : '')]);
  if (S.shield) out.push(['shield', '3a7ad8', '盾' + Math.round(S.shield * 100) + '%']);
  if (S.pet) out.push(['sparkles', 'e0a020', '呼' + Math.round(f.atk * S.pet * G.skillMul(lv))]);
  if (S.revive) out.push(['heart', '4cb85c', '起こす' + Math.round(S.revive * 100) + '%']);
  const st = (S.st || S.selfst || [])[0];
  if (!out.length) out.push(['sparkles', '9a4ee0', st ? G.STATUS[st[0]].name : S.gaugeAll ? '番が早く' : S.cleanse ? '治す' : '効果']);
  return { out, lv, cd: S.cd };
}
let skSel = null;
function tabSkill(body, k) {
  const lv = myLv(k), eq = myEq(k), tree = TREE[k], have = learned(k, lv);
  const locked = tree.filter((s) => !have.includes(s)), show = locked.slice(0, 3);
  if (!skSel || !tree.includes(skSel)) skSel = eq[0];
  const card = (s, lock) => {
    const S = G.SKILLS[s], n = eq.indexOf(s), N = skillNums(k, s);
    return `<li><button type="button" class="dgc-skc${n >= 0 ? ' on' : ''}${lock ? ' lock' : ''}${skSel === s ? ' sel' : ''}" data-s="${s}">
      <span class="dgc-sk1">${n >= 0 ? `<i class="dgc-no">${n + 1}</i>` : ''}${lock ? lic('lock', '888', 14) : C.ic(S.icon, 16)}<b>${S.name}</b></span>
      <span class="dgc-sk2">${lock ? `<span>Lv${lvReq(k, s)}で</span>` : N.out.slice(0, 1).map(([ic, c, t]) => `<span>${lic(ic, c, 12)}${t}</span>`).join('')}</span>
      <span class="dgc-sk3">${lock ? '' : `<span>${S.cd ? '待ち' + S.cd : 'いつでも'}</span>`}</span>
    </button></li>`;
  };
  const S0 = G.SKILLS[skSel], N0 = skillNums(k, skSel), have0 = have.includes(skSel);
  body.innerHTML = `<div class="dgc-bar1"><span>持っていく技 <b>${eq.length}/${G.SLOTS}</b></span><button type="button" class="dg-btn sub dgc-rec" id="dgcrec">${lic('star', 'e0a020', 16)}おすすめ</button></div>
    <div class="dgc-skd"><p class="dgc-skd1">${C.ic(S0.icon, 18)}<b>${S0.name}</b><small>${TGT[S0.target] || ''}・${S0.cd ? '待ち' + S0.cd : 'いつでも'}</small></p>
      <p class="dgc-skd2">${N0.out.map(([ic, c, t]) => `<span>${lic(ic, c, 13)}${t}</span>`).join('')}<span class="dgc-skdd">${S0.d}</span></p>
      ${have0 ? '' : `<p class="dgc-skd3"><span>Lv${lvReq(k, skSel)}で覚える</span></p>`}</div>
    <ul class="dgc-skg">${have.map((s) => card(s, false)).join('')}${show.map((s) => card(s, true)).join('')}</ul>
    ${locked.length > show.length ? `<p class="dgc-hint">ほかに ${locked.length - show.length} こ（Lv を上げると出る）</p>` : ''}`;
  body.querySelectorAll('[data-s]').forEach((b) => b.addEventListener('click', () => {
    const s = b.dataset.s, was = skSel === s; skSel = s;
    if (have.includes(s) && (was || !myEq(k).includes(s))) { let e = myEq(k).slice(); if (e.includes(s)) { if (e.length > 1) e = e.filter((x) => x !== s); } else { e.push(s); if (e.length > G.SLOTS) e.shift(); } setEq(k, e); }
    viewPrep('sk');
  }));
  $('#dgcrec').addEventListener('click', () => { setEq(k, recSkills(k, lv)); viewPrep('sk'); });
}
// 紋章：1 人 1 つ。録画のパッシブと同じ形（名前・いつ・何が起きる）のカード。手に入れていない物は暗く
function tabEmb(body, k) {
  const top = best().top || 0, cur = myEmb(k), keys = K.embKeysFor(k), have = keys.filter((x) => embOwn(x, k)), locked = keys.filter((x) => !have.includes(x));
  if (!islandRec) loadIslandRec().then((r) => { if (r && $('#dgcbody') && tab === 'emb') viewPrep('emb'); });
  const E = K.EMB[cur], [n0, c0] = E.icon.split('#');
  body.innerHTML = `<div class="dgc-bar1"><span>${JOB[k].name}の紋章（1 つ）</span><button type="button" class="dg-btn sub dgc-rec" id="dgcrec">${lic('star', 'e0a020', 16)}おすすめ</button></div>
    <div class="dgc-embc" style="--ec:#${c0}"><span class="dgc-embi">${lic(n0, c0, 34)}</span><span class="dgc-embt"><b>${E.name}</b><span><i>いつ</i>${E.when}</span><span><i>効果</i>${E.d}</span></span></div>
    ${embUpHtml(cur)}
    <ul class="dgc-list">${have.map((x) => { const M = K.EMB[x], [n, c] = M.icon.split('#'); return row(`data-e="${x}"`, `<i class="dgc-no${x === cur ? '' : ' off'}">${x === cur ? '✓' : ''}</i>${lic(n, c, 22)}`, M.name, `<i class="dgc-when">${M.when}</i>${M.d}`, '', x === cur ? 'on' : ''); }).join('')}
    </ul>
    <h3 class="dgc-h">${lic('lock', '888', 16)}<span>まだ持っていない紋章 ${locked.length}</span></h3>
    <ul class="dgc-list dgc-lockl">${locked.map((x) => { const M = K.EMB[x], [n, c] = M.icon.split('#'); return `<li class="dgc-lk"><span class="dgc-lki">${lic(n, c, 20)}</span><span class="dgc-lkt"><b>${M.name}</b><small><i class="dgc-when">${M.when}</i>${M.d}</small><small class="dgc-how">${lic('key', 'c8a040', 12)}${embHow(x)}</small></span></li>`; }).join('')}</ul>`;
  body.querySelectorAll('[data-e]').forEach((b) => b.addEventListener('click', () => { setEmb(k, b.dataset.e); viewPrep('emb'); }));
  $('#dgcrec').addEventListener('click', () => { setEmb(k, K.recEmb(ROLE[k], top)); viewPrep('emb'); });
  $('#dgcembup')?.addEventListener('click', () => { const s = embStar(cur), c = EMB_COST[s]; if (!c) return; const bag = ls().get(BAG, {}) || {}; if (!Object.entries(c).every(([m, x]) => (bag[m] || 0) >= x)) return; for (const [m, x] of Object.entries(c)) bag[m] -= x; ls().set(BAG, bag); const o = ls().get(EMBSTAR, {}) || {}; o[cur] = s + 1; ls().set(EMBSTAR, o); sfxSoft(); viewPrep('emb'); });
}
// 手に入れ方（1 行）
function embHow(x) {
  const E = K.EMB[x];
  if (E.job) return `${JOB[E.job].name} Lv${E.lv} で手に入る`;
  if (E.boss) return `${(G.ENEMIES[E.boss] || {}).name || '大ボス'}の宝箱からまれに`;
  if (E.rec) { const v = embCtx().rec[E.rec.k] || 0; return `${E.rec.t}（今 ${Math.min(v, E.rec.n)}/${E.rec.n}）`; }
  if (A0.embRand) return '強い敵・大ボスの宝箱から出る';
  return `${E.at} 階に着くと手に入る`;
}
// 島の記録（村人の暮らし）を 1 度だけ読む。書き込みはしない
async function loadIslandRec() {
  try {
    const [{ whoami }, { load }] = await Promise.all([import('../mine.js'), import('../common.js')]);
    const W = await whoami(), v = W.villager || { key: 'sample' }, life = await load('life').catch(() => ({})), L = (life && life[v.key]) || (W.me && W.me.life) || {};
    const f = L.fished; islandRec = { fished: Array.isArray(f) ? f.length : f && typeof f === 'object' ? f.total | 0 : f | 0 };
  } catch (e) { islandRec = { fished: 0 }; }
  return islandRec;
}
// 大ボスの素材の使い道：紋章の★（★2・★3。★ごとに 攻撃・回復 +5%）と装備作りの 2 つだけ
const BOSS_MATS = ['b_fang', 'b_wing', 'b_slime', 'b_sand'], EMBSTAR = 'town.dg.embstar';
const EMB_COST = { 1: { b_fang: 3, b_wing: 2 }, 2: { b_slime: 3, b_sand: 2 } }; // 今の★ → 次へ上げる材料
const embStar = (x) => Math.max(1, Math.min(3, ((ls().get(EMBSTAR, {}) || {})[x]) | 0));
const bossMatTop = () => { const bag = ls().get(BAG, {}) || {}; return BOSS_MATS.filter((m) => (bag[m] || 0) > 0).sort((a, b) => bag[b] - bag[a])[0] || null; };
let sfxM = null; const sfxSoft = () => { (sfxM ||= import('../play/arcsfx.js').catch(() => null)).then((m) => { try { m && m.sfx('chest-sparkle', { vol: 0.3 }); } catch (e) { /* 音なし */ } }); };
// 材料：素材のアイコン（枠の真ん中）× 持っている数 / いる数。足りない物は赤
const matNeed = (c, bag) => `<span class="dgc-need">${Object.entries(c).map(([m, n]) => `<span class="dgc-nd${(bag[m] || 0) >= n ? '' : ' no'}" title="${F.DROP[m].name}"><i>${dIc(m, 16)}</i><b>${bag[m] || 0}/${n}</b></span>`).join('')}</span>`;
function embUpHtml(x) {
  const s = embStar(x), c = EMB_COST[s], bag = ls().get(BAG, {}) || {}, ok = c && Object.entries(c).every(([m, n]) => (bag[m] || 0) >= n);
  return `<h3 class="dgc-h dgc-embuph">${lic('arrow-big-up', 'e0a020', 16)}<span>付けている紋章の★を上げる</span></h3><div class="dgc-embup"><p><span class="dgc-star">${'★'.repeat(s)}${'☆'.repeat(3 - s)}</span><span>${s > 1 ? `攻撃・回復 +${(s - 1) * 5}%` : '★ごとに 攻撃・回復 +5%'}</span></p>`
    + (c ? `<p class="dgc-embc2">${matNeed(c, bag)}<button type="button" class="dg-btn" id="dgcembup"${ok ? '' : ' disabled'}>★を上げる</button></p>` : '<p class="dgc-hint">★はいちばん上</p>') + '</div>';
}
// 素材：ダンジョンで手に入れた物の数の一覧（並べかえる持ち物の画面は作らない。手に入れた時に使う場所へ自動で入っている）
function tabMat(body) {
  const bag = ls().get(BAG, {}) || {}, eye = rsGet('eye'), ang = rsGet('angel');
  const chests = [C.getRun(), ...Object.values(slotsGet())].filter((r) => r && r.chest === 1).length;
  const line = (ic, name, n, where) => `<li class="${n ? '' : 'zero'}">${ic}<span>${name}</span><b>${n}</b><small>${where}</small></li>`;
  const mats = (k, o) => Object.entries(K.RAIDSET[k].mats).map(([m, M]) => line(lic(M.ic, M.c.slice(1), 18), M.n, o.m[m] || 0, 'セット')).join('');
  body.innerHTML = `<h3 class="dgc-h">${lic('gem', '5ab0ff', 16)}<span>冒険の素材</span></h3>
    <ul class="dgc-mat">${['stone', 'hiden'].map((k) => line(dIc(k, 18), F.DROP[k].name, bag[k] || 0, '作る')).join('')}</ul>
    <h3 class="dgc-h">${lic('skull', 'e05a48', 16)}<span>大ボスの素材</span></h3>
    <ul class="dgc-mat">${['b_fang', 'b_wing', 'b_slime', 'b_sand'].flatMap((k) => [k, k + '_r', k + '_s']).map((k) => line(dIc(k, 18), F.DROP[k].name, bag[k] || 0, ['ノーマル', 'レア', '激レア'][F.DROP[k].tier - 1])).join('')}</ul>
    <h3 class="dgc-h">${lic('key', 'd8a000', 16)}<span>鍵・宝箱</span></h3>
    <ul class="dgc-mat">${line(lic('key', 'd8a000', 18), '魔眼の鍵', eye.keys, 'ボス')}${line(lic('key', '4aa0e0', 18), '天翼の鍵', ang.keys, 'ボス')}${line(lic('gem', 'e0a020', 18), '大ボスの宝箱', chests, '開ける')}</ul>
    <h3 class="dgc-h">${lic('sparkles', '9a4ee0', 16)}<span>レイドの素材</span></h3>
    <ul class="dgc-mat">${mats('eye', eye)}${mats('angel', ang)}</ul>`;
}
// 道具：ピッケル・斧などの持っている道具（のこり）と、良い道具を作れるようになる熟練度。武器（剣）は「装備」に出す
// レイドのセットを着る：1 部位でも作っていれば着られる。持っていない物は暗く「持っていません」
function raidWear() {
  const w = wearGet();
  return Object.keys(K.RAIDSET).map((key) => {
    const R = K.RAIDSET[key], o = rsGet(key), n = o.arm.length, on = w === key, has = n > 0;
    return `<div class="dgc-set${on ? ' on' : ''}${has ? '' : ' none'}" style="--sc:${R.col}">
      <p class="dgc-sh"><b>${R.name}</b><small>${n}/4 部位</small><button type="button" class="dgc-wear${on ? ' on' : ''}" data-wear="${key}"${has ? '' : ' disabled'}>${!has ? '持っていません' : on ? '着ている' : '着る'}</button></p>
    </div>`;
  }).join('');
}
// このボスのセット（レイドのモードのごほうびの所）：素材の数・部位（作る）・セット効果
function setHtml(key) {
  const R = K.RAIDSET[key], o = rsGet(key);
  const canMake = (cost) => Object.entries(cost).every(([m, c]) => (o.m[m] || 0) >= c);
  return `<div class="dgc-bset" style="--sc:${R.col}"><p class="dgc-sth"><span>このボスのセット</span><b>${R.name}</b><small>${o.arm.length}/4 部位</small></p>
    <p class="dgc-mats">${Object.entries(R.mats).map(([m, M]) => `<span>${lic(M.ic, M.c.slice(1), 14)}${M.n.slice(0, 4)} ${o.m[m] || 0}</span>`).join('')}</p>
    <ul class="dgc-parts">${R.parts.map((P) => { const hp = o.arm.includes(P.part); return `<li><b>${P.n}</b><small>${Object.entries(P.cost).map(([m, c]) => R.mats[m].n.slice(0, 2) + c).join('・')}</small><button type="button" data-mk="${key}:${P.part}"${hp || !canMake(P.cost) ? ' disabled' : ''}>${hp ? 'できた' : '作る'}</button></li>`; }).join('')}</ul>
    ${R.bonus.map(([c, tx]) => `<p class="dgc-bonus${o.arm.length >= c ? ' on' : ''}"><i>${c}部位</i>${tx}</p>`).join('')}</div>`;
}
function bindMake(box, again) {
  box.querySelectorAll('[data-mk]').forEach((b) => b.addEventListener('click', () => {
    const [key, part] = b.dataset.mk.split(':'), R = K.RAIDSET[key], o = rsGet(key), P = R.parts.find((x) => x.part === part);
    if (!P || o.arm.includes(part) || !Object.entries(P.cost).every(([m, c]) => (o.m[m] || 0) >= c)) return;
    for (const [m, c] of Object.entries(P.cost)) o.m[m] -= c;
    o.arm.push(part); rsSet(key, o); again();
  }));
}

// ---------- ボス（大ボスだけ）とレイド（ボスをえらぶ・鍵・ごほうび）は別のモード ----------
let bossTab = 'pick';
function viewBossPick(t) {
  if (t === 'pick' || t === 'gift') bossTab = t;
  const top = best().top || 0, all = qs.has('dgall');
  const left = bossLeft();
  const rows = F.bossFloors().map((fl) => { const key = F.bossOf(fl), ok2 = (all || top >= fl) && left > 0; return { key, fl, raid: null, ok: ok2, sub: !(all || top >= fl) ? `${fl}階まで行くと出る` : left > 0 ? `${fl}階・強さはみんなの Lv に合わせる` : 'きょうはおしまい' }; });
  const keyRows = KEY_BOSS.map((key) => { const s = F.RAIDS[key].key, n = rsGet(s).keys; return { key, fl: 25, raid: key, ok: all || n > 0, n, sub: `${K.RAIDSET[s].keyName}を 1 つ使う` }; });
  const inner = bossTab === 'pick'
    ? `<p class="dgc-left${left ? '' : ' none'}">${lic('skull', 'e05a48', 16)}<span>きょう倒せる大ボス あと <b>${left}</b> 体（0:00 で戻る）</span></p>
    <h3 class="dgc-h">${lic('skull', 'e05a48', 16)}<span>大ボス</span></h3>
    <ul class="dgc-list">${rows.map((r) => row(`data-k="${r.key}"${r.ok ? '' : ' disabled'}`, `<span class="dgc-art">${C.spr('e', r.key, 'dgc-spr')}</span>`, G.ENEMIES[r.key].name, r.sub, r.ok ? C.icon('chevron-right', { size: 18 }) : lic('lock', '888', 16), r.ok ? '' : 'lock')).join('')}</ul>
    <h3 class="dgc-h">${lic('key', 'd8a000', 16)}<span>鍵のボス（鍵は大ボスの宝箱から まれに）</span></h3>
    <ul class="dgc-list">${keyRows.map((r) => row(`data-k="${r.key}"${r.ok ? '' : ' disabled'}`, `<span class="dgc-art">${C.spr('e', r.key, 'dgc-spr')}</span>`, G.ENEMIES[r.key].name, r.sub, `<span class="dgc-keyn">${lic('key', r.key === 'r_eye' ? 'd8a000' : '4aa0e0', 14)}×${r.n}</span>`, (r.ok ? '' : 'lock ') + 'raid')).join('')}</ul>`
    : `<ul class="dgc-gift">${rows.map((r) => `<li><p class="dgc-gh"><span class="dgc-art">${C.spr('e', r.key, 'dgc-spr')}</span><b>${G.ENEMIES[r.key].name}</b></p><p class="dgc-gl">${[[F.BOSS_MAT[r.key], '多い'], ['stone', '多い'], ['shard', '多い'], ['hiden', '1〜2']].map(([d, n]) => `<span>${dIc(d)}${F.DROP[d].name}<em>${n}</em></span>`).join('')}</p></li>`).join('')}
      ${KEY_BOSS.map((k) => `<li><p class="dgc-gh"><span class="dgc-art">${C.spr('e', k, 'dgc-spr')}</span><b>${G.ENEMIES[k].name}</b></p><p class="dgc-gl">${RAID_GIFT[k].map(([d, n]) => `<span>${dIc(d)}${F.DROP[d].name}<em>${n}</em></span>`).join('')}</p>${setHtml(F.RAIDS[k].key)}</li>`).join('')}</ul>
      <p class="dgc-hint">大ボスの宝箱は深い階ほど多い</p>`;
  C.root.innerHTML = `<section class="dg-panel dgc">
    <div class="dgc-top"><button type="button" class="dgc-back" id="dgcback">${C.icon('arrow-left', { size: 18 })}<span>もどる</span></button><small>ボス</small></div>
    <div class="dgc-tabs dgc-tabs2" role="tablist">${[['pick', 'ボスをえらぶ'], ['gift', 'ごほうび・セット']].map(([x, n]) => `<button type="button" data-bt="${x}" class="${bossTab === x ? 'on' : ''}">${n}</button>`).join('')}</div>
    <div class="dgc-body">${inner}</div>
  </section>`;
  $('#dgcback').addEventListener('click', viewModes);
  C.root.querySelectorAll('[data-bt]').forEach((b) => b.addEventListener('click', () => viewBossPick(b.dataset.bt)));
  C.root.querySelectorAll('[data-k]:not([disabled])').forEach((b) => b.addEventListener('click', () => { const r = [...rows, ...keyRows].find((x) => x.key === b.dataset.k); viewParty('boss', r.fl, r.raid); }));
  if (bossTab === 'gift') bindMake(C.root, () => { const sc = $('.dgc-body').scrollTop; viewBossPick('gift'); $('.dgc-body').scrollTop = sc; });
  done();
}
const KEY_BOSS = ['r_eye', 'r_angel']; // 鍵で入るボス（ボスのモード）。業火・雪鬼・大蛇・魔眼は時間制のレイド（raid_test.html）
// レイドのごほうび（floors.js の rollDrop と同じ）
const RAID_GIFT = {
  r_eye: [['e_shard', '4〜6'], ['e_tear', '60%'], ['e_core', '15%'], ['stone', '3']],
  r_angel: [['a_feather', '4〜6'], ['a_ring', '60%'], ['a_core', '15%'], ['stone', '3']],
};
const dIc = (k, s = 14) => { const [n, c] = F.DROP[k].icon.split('#'); return lic(n, c, s); };
// ---------- レイド：時間制（遊ぶの「レイド」＝raid_test.html をそのまま使う）。みんなで 1 体の大きなボスをけずる ----------
//   1 回 30 秒・1 日 3 回（日本時間 0:00 で戻る）・1 週間（月曜 0:00 まで）。倒すと次のボス（業火 → 魔眼 → 雪鬼 → 大蛇 → …）
//   ボスの体力・回数は受け口の /play/raid（D1）。ここは読むだけ：レイドの画面を開いた時に 1 回。カードは前に見た様子（town.raid）と時計だけで出す
const RT = { KEY: 'town.raid', TRIES: 3, BOSS: [['r_fiend', '業火の巨人'], ['r_eye', '七色の魔眼'], ['r_yeti', '氷獄の雪鬼'], ['r_snake', '毒沼の大蛇']] };
let raidSV = null; // さいごに受け口から届いた様子
function raidState() {
  const S = ls().get(RT.KEY, null), lvl = Math.max(1, (S && S.lvl) | 0), [key, name] = RT.BOSS[(lvl - 1) % RT.BOSS.length], T = raidTime(A0), w = raidWin(T);
  const left = raidSV ? raidSV.me.left : S && S.day === jstDay() ? Math.max(0, S.left | 0) : RT.TRIES;
  return { key, name: lvl <= RT.BOSS.length ? name : `${name} Lv.${lvl}`, p: S && S.max > 0 ? Math.max(0, Math.min(1, S.hp / S.max)) : 1, left, open: raidSV ? raidSV.open : w.open, T, when: w.open ? `${T.to} まで` : `つぎは ${T.from} から` };
}
async function raidLoad() {
  const A = await recApi(); if (!A) return;
  try { const j = await A.api(A.config, '/play/raid'); raidSV = j; ls().set(RT.KEY, { lvl: j.boss.lvl, max: j.boss.max, hp: j.boss.hp, left: j.me.left, day: jstDay(), kills: j.kills || 0 }); if (document.getElementById('dgcraid')) viewRaid(true); } catch (e) { console.warn('レイド', e && (e.code || e.message)); }
}
function viewRaid(seen) {
  if (seen !== true) raidLoad();
  const R = raidState(), pct = R.p <= 0 ? '0' : R.p >= 0.01 ? (R.p * 100).toFixed(1) : '0.01未満';
  C.root.innerHTML = `<section class="dg-panel dgc">
    <div class="dgc-top"><button type="button" class="dgc-back" id="dgcback">${C.icon('arrow-left', { size: 18 })}<span>もどる</span></button><small>レイド</small></div>
    <div class="dgc-body">
      <div class="dgc-raid">
        <p class="dgc-rk">${lic('swords', '9a4ee0', 16)}<span>いまのボス</span><small>${R.when}</small></p>
        <p class="dgc-rb"><span class="dgc-art">${C.spr('e', R.key, 'dgc-spr')}</span><b>${R.name}</b></p>
        <p class="dgc-rhp"><i style="width:${(R.p * 100).toFixed(2)}%"></i><b>のこり ${pct}%</b></p>
        <button type="button" class="dg-btn dgc-play" id="dgcraid"${!R.open || !R.left ? ' disabled' : ''}>${C.icon('swords', { size: 22 })}<span><b>${!R.open ? `${R.T.from} から` : R.left ? '戦いに行く' : 'また あした'}</b><small>きょう あと ${R.left} 回（0:00 で戻る）</small></span></button>
      </div>
      <ul class="dgc-rules">
        <li>${lic('heart', 'e05a48', 16)}<span>島のみんなで 1 体の大きなボスをけずる</span></li>
        <li>${lic('zap', 'e0a020', 16)}<span>1 回 30 秒・1 日 3 回まで</span></li>
        <li>${lic('star', '9a4ee0', 16)}<span>倒すと次のボス（業火→魔眼→雪鬼→大蛇）</span></li>
      </ul>
    </div>
  </section>`;
  $('#dgcback').addEventListener('click', viewModes);
  const go = $('#dgcraid'); if (go && !go.disabled) go.addEventListener('click', () => location.assign('raid_test.html?from=dungeon'));
  done();
}

// ---------- 百階の塔：役職を 1 人えらんで 1 階から。のぼりながら 3 択で仲間・技・パッシブ・Lv を足す（その回だけ） ----------
let twSel = null;
function viewTowerStart() {
  twSel = twSel || myJob();
  const b = best();
  C.root.innerHTML = `<section class="dg-panel dgc dgc-tws">
    <div class="dgc-top"><button type="button" class="dgc-back" id="dgcback">${C.icon('arrow-left', { size: 18 })}<span>もどる</span></button><small>百階の塔・最高 ${b.ttop || 0}階</small></div>
    <p class="dgc-big">はじめの 1 人をえらぶ</p>
    <ul class="dgc-jobs">${T.TW_JOBS.map((k) => `<li><button type="button" class="${k === twSel ? 'on' : ''}" data-k="${k}"><span class="dgc-art">${C.spr('a', k, 'dgc-spr')}</span><b>${JOB[k].name}</b></button></li>`).join('')}</ul>
    <ul class="dgc-twrule"><li>${lic('swords', '3a7ad8', 16)}<span>のぼりながら仲間が増える（4 人まで）</span></li><li>${lic('sparkles', 'e0a020', 16)}<span>毎階 3 つから 1 つ：技・パッシブ・Lv</span></li><li>${lic('skull', 'e05a48', 16)}<span>25 階ごとに大ボス・負けたら 1 階から</span></li></ul>
    <button type="button" class="dg-btn" id="dgcgo">${C.icon('swords', { size: 18 })}<span>${JOB[twSel].name}で塔へ</span></button>
  </section>`;
  $('#dgcback').addEventListener('click', viewModes);
  C.root.querySelectorAll('.dgc-jobs [data-k]').forEach((x) => x.addEventListener('click', () => { twSel = x.dataset.k; sfxSoft(); viewTowerStart(); }));
  $('#dgcgo').addEventListener('click', () => { const run = F.newClimb(Date.now().toString(36), { key: twSel, who: '自分' }, [], { mode: 'tower' }); leaveHome(); C.setRun(run); C.save(); C.battle(); });
  done();
}
// 3 択：1 枚 1 行（アイコン・名前・短い効果・だれの強化か）
const SKIND = (S) => (S.heal ? '回復' : S.pet ? '呼び出し' : S.shield ? '盾' : S.pow ? '攻撃' : '補助');
function twCard(run, o) {
  const m = o.uid && run.team.find((x) => x.uid === o.uid);
  const who = m && run.team.length > 1 ? `<i class="dgc-who" title="${C.esc(m.who)}">${C.roleBadge(m.key, 14)}</i>` : '';
  if (o.type === 'ally') return { ic: C.spr('a', o.key, 'dgc-tspr'), name: JOB[o.key].name, d: `仲間になる・Lv${o.lv}`, who: '' };
  if (o.type === 'ps') { const P = T.PASSIVE[o.p], [n, c] = P.icon.split('#'); return { ic: lic(n, c, 22), name: P.name, d: P.d, who }; }
  if (o.type === 'learn') { const S = G.SKILLS[o.sk]; return { ic: C.ic(S.icon, 22), name: S.name, d: `${SKIND(S)}・${TGT[S.target] || ''}`, who }; }
  return { ic: lic('star', 'e0a020', 22), name: `Lv +${o.n}`, d: 'HP・攻撃・速さ', who };
}
function viewTowerPick(run) {
  if (!run.offer) { run.offer = T.rollPick(run); C.save(); }
  let sel = -1;
  const ally = run.offer[0] && run.offer[0].type === 'ally';
  C.root.innerHTML = `<section class="dg-panel dgc dgc-twp">
    ${backTop(`${run.floor}階 クリア・${ally ? '仲間を 1 人' : '3 つから 1 つ'}`)}
    ${floorStat(run)}
    <ul class="dgc-tw">${run.offer.map((o, i) => { const c = twCard(run, o); return `<li><button type="button" data-i="${i}"><span class="dgc-tic">${c.ic}</span><b>${c.name}</b><span class="dgc-t3">${c.d}</span>${c.who}</button></li>`; }).join('')}</ul>
    <button type="button" class="dg-btn" id="dgctake" disabled>えらんで ${run.floor + 1}階へ</button>
  </section>`;
  $('#dgcback').addEventListener('click', goHome);
  C.root.querySelectorAll('.dgc-tw button').forEach((b) => b.addEventListener('click', () => { sel = +b.dataset.i; C.root.querySelectorAll('.dgc-tw button').forEach((x) => x.classList.toggle('on', x === b)); $('#dgctake').disabled = false; sfxSoft(); }));
  $('#dgctake').addEventListener('click', () => { if (sel < 0) return; T.takePick(run, run.offer[sel]); F.nextFloor(run); C.save(); C.battle(); });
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
// cont：通常の続き（その挑戦の仲間を最初から選んだ形にして、選び直して続ける）
async function viewParty(mode, floor, raid = null, cont = null) {
  C.root.innerHTML = '<section class="dg-panel dgc"><p class="dgc-hint">仲間をさがしています…</p></section>';
  const list = await candidates();
  const had = cont ? cont.team.filter((m) => !m.me && m.vid).map((m) => m.vid) : (ls().get(MATES, []) || []);
  let pick = had.filter((id) => list.some((v) => v.id === id)).slice(0, 3);
  for (const v of list) { if (pick.length >= 3) break; if (!pick.includes(v.id)) pick.push(v.id); }
  const k = myJob(), lv = myLv(k);
  const title = mode === 'boss' ? (raid ? G.ENEMIES[raid].name : floor + '階の大ボス') : cont ? floor + '階から' : '1階から';
  const draw = () => {
    const sel = pick.map((id) => list.find((v) => v.id === id));
    C.root.innerHTML = `<section class="dg-panel dgc">
      <div class="dgc-top"><button type="button" class="dgc-back" id="dgcback">${C.icon('arrow-left', { size: 18 })}<span>もどる</span></button><small>${title}・仲間 ${pick.length}/3</small></div>
      <div class="dgc-party">
        <div class="dgc-pm me"><span class="dgc-art">${C.spr('a', k, 'dgc-spr')}</span><b>自分</b><small>${JOB[k].name}</small></div>
        ${[0, 1, 2].map((i) => { const v = sel[i]; return v ? `<button type="button" class="dgc-pm" data-x="${v.id}"><span class="dgc-art">${C.spr('a', v.key, 'dgc-spr')}</span><b>${JOB[v.key].name}</b><small>Lv${F.mateLv(v)}</small></button>` : '<div class="dgc-pm empty"><b>＋</b></div>'; }).join('')}
      </div>
      <p class="dgc-hint">押して入れる・外す（仲間はその人の Lv）</p>
      <ul class="dgc-cand">${list.map((v) => `<li><button type="button" class="${pick.includes(v.id) ? 'on' : ''}" data-v="${v.id}">${C.roleBadge(v.key, 14)}<b>${C.esc(v.who)}</b><span>${JOB[v.key].name}</span><i>${pick.includes(v.id) ? '入っている' : '入れる'}</i></button></li>`).join('')}</ul>
      <button type="button" class="dg-btn" id="dgcgo"${pick.length === 3 ? '' : ' disabled'}>${C.icon('swords', { size: 18 })}<span>${raid && F.RAIDS[raid].key ? '鍵を使って出発' : cont ? 'この 4 人でつづける' : 'この 4 人で出発'}</span></button>
    </section>`;
    $('#dgcback').addEventListener('click', () => (mode === 'boss' ? viewBossPick(raid ? 'raid' : 'boss') : viewModes()));
    const flip = (id) => { if (pick.includes(id)) pick = pick.filter((x) => x !== id); else if (pick.length < 3) pick.push(id); draw(); };
    C.root.querySelectorAll('[data-v],[data-x]').forEach((b) => b.addEventListener('click', () => flip(b.dataset.v || b.dataset.x)));
    $('#dgcgo').addEventListener('click', () => {
      const kk = raid && F.RAIDS[raid].key;
      if (kk && !qs.has('dgall')) { const o = rsGet(kk); if (o.keys < 1) return viewBossPick('raid'); o.keys--; rsSet(kk, o); } // 鍵は入る時に 1 つ使う
      ls().set(MATES, pick);
      const me = { key: k, lv, eq: myEq(k), who: '自分' };
      const mates = pick.map((id) => { const v = list.find((x) => x.id === id); return { id: v.id, who: v.who, key: v.key, lv: F.mateLv(v) }; }); // 仲間の Lv はその村人本人の Lv（12/13 本人）
      if (cont) { if (C.getRun() !== cont) { stash(); const o = slotsGet(); delete o.climb; slotsSet(o); } F.swapMates(cont, mates); leaveHome(); C.setRun(cont); C.save(); return C.render(); }
      const run = F.newClimb(Date.now().toString(36), me, mates, { mode, floor, raid, kit: myKit() }); const ep = embPool(); if (ep) run.embR = ep;
      leaveHome(); C.setRun(run); C.save(); C.battle();
    });
    done();
  };
  draw();
}

const dropIc = (k) => { const [n, c] = F.DROP[k].icon.split('#'); return lic(n, c, 16); };
// ---------- 通常・ボスの挑戦の中 ----------
// 上の帯：今の階・モード・次の大ボス
// 左上の「もどる」の帯（挑戦は残る。はじめの画面の「つづきから」で同じ所から）
const backTop = (label) => `<div class="dgc-top"><button type="button" class="dgc-back" id="dgcback">${C.icon('arrow-left', { size: 18 })}<span>もどる</span></button><small>${label}</small></div>`;
const modeName = (run) => (run.mode === 'tower' ? '百階の塔' : run.mode === 'boss' ? (run.raid ? 'レイド' : 'ボス') : '通常');
// 1 戦ごとの表（1 人 1 行：与ダメ・防御・回復・受けた）と、その階のドロップ
const floorStat = (run) => { const L = run.last || { dealt: {}, drop: {} }, d = Object.entries(L.drop || {}); return `<div class="dgc-statw" id="dgcstat">${statHtml(run, statOf(L))}</div>${d.length ? `<p class="dgc-drops">${d.map(([k, n]) => `<span>${dropIc(k)}${F.DROP[k].name}${n > 1 ? ' ×' + n : ''}</span>`).join('')}</p>` : ''}`; };
export function topBar(run) {
  const nb = Math.ceil(run.floor / F.BOSS_EVERY) * F.BOSS_EVERY;
  return `<div class="dgc-top"><b>${C.icon('flag', { size: 18 })}<span>${run.floor}階</span></b><small>${run.mode === 'tower' ? `百階の塔・${run.team.length}人・大ボス ${nb}階` : run.mode === 'boss' ? (run.raid ? 'レイド' : 'ボス') : `通常・大ボス ${nb}階`}</small></div>`;
}
export function view(run) {
  if (run.phase === 'bless' && run.mode !== 'tower') { run.phase = 'next'; run.offer = null; C.save(); } // 前の版の通常の挑戦：恵みの画面は出さずに次の階へ
  if (run.phase === 'next') return viewFloor(run, true);
  if (run.phase === 'bless') return viewBless(run);
  if (run.phase === 'over' || run.phase === 'clear') return viewEnd(run);
  if (run.phase === 'tpick') return viewTowerPick(run);
  viewReady(run);
}
// 読みなおした時など：今の階から再開（自動では始めない）
function viewReady(run) {
  C.root.innerHTML = `<section class="dg-panel dgc">${backTop(`${run.floor}階・${modeName(run)}`)}
    <p class="dgc-big">${run.raid ? G.ENEMIES[run.raid].name : F.floorType(run.floor) === 'boss' ? '大ボスの階' : run.floor + '階へ'}</p>
    <div class="dg-foes dgc-foes">${F.foesOf(run).filter((e) => !e.reserve).map((e) => `<button type="button" class="dg-foe" data-k="${e.key}" data-lv="${e.lv}"><span class="dg-art e">${C.spr('e', e.key)}</span><b>${G.ENEMIES[e.key].name}</b><small>Lv${e.lv}</small></button>`).join('')}</div>
    ${teamList(run)}
    <button type="button" class="dg-btn" id="dgcgo">${C.icon('swords', { size: 18 })}<span>たたかう</span></button>
    <div class="dgc-2b"><button type="button" class="dg-btn sub" id="dgchome">はじめの画面</button><button type="button" class="dg-btn sub" id="dgcquit">やめる</button></div>
  </section>`;
  // 敵・仲間を押すと中身（能力と技）が出る（前の戦いの画面と同じ）
  C.root.querySelectorAll('.dgc-foes .dg-foe').forEach((b) => b.addEventListener('click', () => { const k = b.dataset.k; C.hydrate(C.sheet(`<div class="dg-shead">${C.spr('e', k, 'dg-sspr')}<div><h2>${G.ENEMIES[k].name}</h2><p>Lv${b.dataset.lv}</p></div></div>${C.unitHtml({ key: k, lv: +b.dataset.lv }, 'e')}`)); }));
  C.root.querySelectorAll('.dgc-team li[data-uid]').forEach((b) => b.addEventListener('click', () => { const m = run.team.find((x) => x.uid === b.dataset.uid); if (m) C.hydrate(C.sheet(`<div class="dg-shead">${C.spr('a', m.key, 'dg-sspr')}<div><h2>${C.esc(m.who)}</h2><p>${G.ALLIES[m.key].name} Lv${m.lv}</p></div></div>${C.unitHtml(m, 'a')}`)); }));
  $('#dgcgo').addEventListener('click', () => C.battle());
  $('#dgchome').addEventListener('click', goHome);
  $('#dgcback').addEventListener('click', goHome);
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
function fitNames() { for (const s of document.querySelectorAll('.dgc-tn>span, .dgc-team li>b, .dgc-sk1 b, .dgc-bag div>small, .dgc-gl span, .dgc-pts span, .dgc-tw .dgc-t3, .dgc-tw li>button>b, .dgc-cand b')) { let f = parseFloat(getComputedStyle(s).fontSize) || 12; while (s.scrollWidth > s.clientWidth + 1 && f > 8) s.style.fontSize = --f + 'px'; } }
const statOf = (L) => L.stat || Object.fromEntries(Object.entries(L.dealt || {}).map(([k, n]) => [k, { d: n }])); // 前の版の記録は攻撃だけ
// 1 階ごとの表：1 人ずつの活やく・ドロップ。5 秒で次の階へ（横のバーが減っていく）（「止める」で止まる）
let autoT = null;
function viewFloor(run, auto) {
  const L = run.last || { floor: run.floor, dealt: {}, drop: {} };
  const src = statOf(L);
  const drops = Object.entries(L.drop || {});
  C.root.innerHTML = `<section class="dg-panel dgc dgc-res">
    <div class="dgc-top"><b>${C.icon('check', { size: 18 })}<span>${L.floor}階 クリア</span></b><small id="dgccount">${auto ? '次の階まで 5 秒' : ''}</small></div>${auto ? '<div class="dgc-nextbar" id="dgcnb"><i></i></div>' : ''}
    <div class="dgc-statw" id="dgcstat">${statHtml(run, src)}</div>
    <h3 class="dgc-h">ドロップ</h3>
    <p class="dgc-drops">${drops.length ? drops.map(([k, n]) => `<span>${dropIc(k)}${F.DROP[k].name}${n > 1 ? ' ×' + n : ''}</span>`).join('') : '<span class="none">なし</span>'}</p>
    <div class="dgc-2b"><button type="button" class="dg-btn sub" id="dgcstop">止める</button><button type="button" class="dg-btn" id="dgcnext">すぐ次へ</button></div>
  </section>`;
  let tick = null, sec = 5;
  const go = () => { clearTimeout(autoT); autoT = null; clearInterval(tick); F.nextFloor(run); C.save(); C.battle(); };
  $('#dgcnext').addEventListener('click', go);
  $('#dgcstop').addEventListener('click', () => { clearTimeout(autoT); autoT = null; clearInterval(tick); const nb = $('#dgcnb'); if (nb) nb.classList.add('stop'); const c = $('#dgccount'); if (c) c.textContent = '止めている'; $('#dgcstop').disabled = true; $('#dgcnext').textContent = 'つづける'; });
  clearTimeout(autoT);
  if (auto && !qs.has('dgstop')) autoT = setTimeout(() => { if (run === C.getRun() && run.phase === 'next') go(); }, 5000); // 次の階へは 5 秒待ってから（12/13 本人）
  if (autoT) tick = setInterval(() => { sec--; const c = $('#dgccount'); if (!c || sec <= 0) { clearInterval(tick); return; } c.textContent = `次の階まで ${sec} 秒`; }, 1000);
  done();
}
// 10 階ごとの恵み（百階の塔だけ）
function viewBless(run) {
  if (!run.offer) { run.offer = F.rollBless(run); C.save(); }
  let sel = -1;
  C.root.innerHTML = `<section class="dg-panel dgc dgc-blp">
    ${backTop(`${run.floor}階 クリア・恵みを 1 つ（ずっと効く）`)}
    ${floorStat(run)}
    <ul class="dgc-bless">${run.offer.map((k, i) => { const B = F.BLESS[k], n = F.blessCount(run, k); return `<li><button type="button" data-i="${i}">${C.ic('lc:' + B.icon + '#e0a020', 22)}<b>${B.name}${B.max > 1 ? `<small>${n}/${B.max}</small>` : ''}</b><span>${B.d}</span></button></li>`; }).join('')}</ul>
    <button type="button" class="dg-btn" id="dgctake" disabled>えらぶ</button>
  </section>`;
  $('#dgcback').addEventListener('click', goHome);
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
  if (run.chest === 1) return viewChest(run); // 大ボスの宝箱（開けるまで中身は見せない）
  const src = run.tot || Object.fromEntries(Object.entries(run.dmg || {}).map(([k, n]) => [k, { d: n }]));
  const drops = Object.entries(run.drops || {});
  C.root.innerHTML = `<section class="dg-panel dgc dgc-res ${clear ? 'win' : 'lose'}">
    ${backTop(modeName(run) + 'の結果')}
    <div class="dgc-top"><b>${C.icon(clear ? 'crown' : 'flag', { size: 18 })}<span>${clear ? (boss ? (run.raid ? 'レイドに勝った' : '大ボスをたおした') : '百階の塔 踏破！') : boss ? '負けてしまった' : `${run.floor}階で力つきた`}</span></b><small>${boss || clear ? '' : run.mode === 'tower' ? '次は 1 階から' : `最高 ${best().top || 0}階`}</small></div>
    <div class="dgc-statw" id="dgcstat">${statHtml(run, src)}</div>
    <h3 class="dgc-h">手に入れた物</h3>
    ${drops.length ? `<ul class="dgt-grid dgt-res${drops.length >= 3 ? ' c3' : ''}">${drops.sort(dSort).map(([k, n]) => dTile(k, n)).join('')}</ul>` : `<p class="dgc-drops"><span class="none">${run.capped ? 'きょうの大ボスの宝箱はおしまい' : 'なし'}</span></p>`}
    ${drops.length ? `<p class="dgc-hint">${whereTo(drops)}</p>` : ''}
    <button type="button" class="dg-btn" id="dgcagain">はじめの画面へ</button>
  </section>`;
  fillPix(C.root);
  $('#dgcagain').addEventListener('click', () => { C.setRun(null); C.save(); viewModes(); });
  $('#dgcback').addEventListener('click', () => { C.setRun(null); C.save(); viewModes(); });
  done();
}
// 手に入れた物がどこに入ったか（1 行）：素材＝装備の「作る」・鍵＝レイドの「鍵」・レイドの素材＝レイドの「ごほうび・セット」
function whereTo(drops) {
  const k = drops.map(([x]) => x), D = (x) => F.DROP[x] || {}, out = [];
  if (k.some((x) => !D(x).set)) out.push('素材は「クラフト」');
  if (k.some((x) => D(x).keyOf)) out.push('鍵は「ボス」');
  if (k.some((x) => D(x).set && !D(x).keyOf)) out.push('セットの素材は「ボス」');
  return out.join('・') + 'で使う';
}
// 出た物のタイル：大きめのドット絵（pixic.js）＋名前 1 行＋右上に数の札。紋章はふちが光る
const dTile = (k, n) => { const D = F.DROP[k], rare = !!(D.emb || D.keyOf || D.tier === 3); return `<li class="dgt${rare ? ' rare' : D.tier === 2 ? ' t2' : ''}"><img class="dgt-i" data-pix="${D.icon}" alt="" width="44" height="44"><b>${D.name}</b><em>${D.emb ? '紋章' : D.keyOf ? '鍵' : '×' + n}</em></li>`; };
const dRank = (k) => { const D = F.DROP[k]; return D.emb || D.keyOf ? 4 : D.tier || 0; }, dSort = (a, b) => dRank(a[0]) - dRank(b[0]); // 珍しい物ほど後に出る
// 宝箱が開いたあと、出た物を 1 枚ずつタイルで出す（ポン・ポン・ポン。2〜3 列の格子）。宝箱の中から浮かぶ絵は出さない（BLANK）
const BLANK = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=';
function popItems(drops, sfx) {
  const panel = [...document.querySelectorAll('.cfx-panel')].pop(); if (!panel) return;
  const box = document.createElement('ul'); box.className = 'dgc-pop dgt-grid' + (drops.length >= 5 || drops.length === 3 ? ' c3' : '');
  box.innerHTML = drops.sort(dSort).map(([k, n]) => dTile(k, n)).join('');
  panel.appendChild(box); fillPix(box);
  const li = [...box.children], t0 = 3900; // 光がはじけたあと（chestfx の TB＝2.75 秒 ＋ 名前が出るまで）
  setTimeout(() => box.classList.add('on'), t0 - 200);
  li.forEach((x, i) => setTimeout(() => { x.classList.add('on'); try { sfx('chest-sparkle', { vol: 0.7, rate: 1 + i * 0.08 }); } catch (e) { /* 音なし */ } }, t0 + i * 380));
}
// 大ボスの宝箱：3D の宝箱が開く演出（js/play/chestfx.js）。中身は倒した時にもう決まっていて、記録（record）でそれぞれの場所に入っている
function viewChest(run) {
  const drops = Object.entries(run.drops || {}), fl = run.floor;
  C.root.innerHTML = `<section class="dg-panel dgc dgc-res win">
    <div class="dgc-top"><b>${C.icon('crown', { size: 18 })}<span>大ボスをたおした</span></b><small>${G.ENEMIES[run.raid || F.bossOf(fl)].name}</small></div>
    <div class="dgc-chest"><span>${lic('gem', 'e0a020', 40)}</span><b>大ボスの宝箱</b><small>きょう あと ${bossLeft()} 体</small></div>
    <button type="button" class="dg-btn" id="dgcopen">${lic('sparkles', 'ffffff', 18)}<span>宝箱を開ける</span></button>
  </section>`;
  const open = () => { run.chest = 2; C.save(); viewEnd(run); };
  $('#dgcopen').addEventListener('click', async () => {
    try {
      const [{ chestReveal }, { sfx }] = await Promise.all([import('../play/chestfx.js'), import('../play/arcsfx.js')]);
      chestReveal({ rarity: drops.some(([k]) => F.DROP[k].keyOf || F.DROP[k].emb || F.DROP[k].tier === 3) || run.raid || fl >= 100 ? 'legend' : fl >= 50 ? 'rare' : 'common', icon: BLANK, name: '大ボスの宝箱', again: false, takeLabel: '受け取る', onClose: open });
      popItems(drops, sfx);
    } catch (e) { open(); }
  });
  done();
}
// 記録：いちばん上の階・踏破の回数・手に入れた物（端末の中）。1 回の挑戦で 1 回だけ
export function record(run) {
  if (!run || run.counted) return;
  run.counted = true;
  const b = best(), top = run.phase === 'clear' ? run.floor : run.floor - 1;
  if (run.mode === 'climb') b.top = Math.max(b.top || 0, top); // 通常：終わりなく。最高の階を残す
  if (run.mode === 'tower') { b.ttop = Math.max(b.ttop || 0, top); if (run.phase === 'clear') b.clears = (b.clears || 0) + 1; } // 百階の塔：踏破の回数
  ls().set(BEST, b);
  const bag = ls().get(BAG, {}) || {};
  for (const [k, n] of Object.entries(run.drops || {})) {
    const D = F.DROP[k];
    if (D && D.set) { const o = rsGet(D.set); if (D.keyOf) o.keys += n; else o.m[D.mat] = (o.m[D.mat] || 0) + n; rsSet(D.set, o); continue; } // 鍵・レイドの素材は job_test.html と同じ所へ
    if (D && D.emb) { const got = ls().get(EMBGOT, []) || []; if (!got.includes(D.emb)) { got.push(D.emb); ls().set(EMBGOT, got); } else if (K.EMB[D.emb].boss) { const m = BOSS_MATS[(Object.keys(K.BOSS_EMB).indexOf(K.EMB[D.emb].boss)) % 4]; bag[m] = (bag[m] || 0) + 3; } else bag.stone = (bag.stone || 0) + 3; continue; } // もう持っている紋章：大ボスの紋章は大ボスの素材 3 つ・だれでも使える紋章はストーンのかけら 3 つ // もう持っている紋章は大ボスの素材 3 つに
    bag[k] = (bag[k] || 0) + n;
  }
  ls().set(BAG, bag);
  if (!run.capped) report(run, true); // 1 回の挑戦（大ボスは 1 体）で 1 回だけ書く
}
// 受け口へ送る（管理者と、config.adventure.on の時の村人）：10 階ごとと、挑戦が終わった時だけ。送るのは前に送ってから増えたドロップ
let REC = null;
async function recApi() {
  if (REC !== null) return REC;
  try { const { whoami, api } = await import('../mine.js'); const W = await whoami(); REC = W && W.me && W.mode !== 'demo' && (W.me.staff || (W.villager && W.config && W.config.adventure && W.config.adventure.on)) ? { api, config: W.config || (await (await import('../common.js')).load('config')) } : false; } catch (e) { REC = false; }
  return REC;
}
async function report(run, end) {
  const A = await recApi(); if (!A) return;
  if (run.mode === 'tower' || run.floor > F.FLOOR_MAX) { if (end) { const save = makeSave(); if (save) A.api(A.config, '/play/dungeon', { do: 'save', save }).catch(() => {}); } return; } // 階の記録は通常の 100 階まで・ボスだけ（塔はその回だけ）。控えは終わりに預ける
  const sent = run.sent || {}, drops = {};
  for (const [k, n] of Object.entries(run.drops || {})) { const d = n - (sent[k] || 0); if (d > 0 && !k.startsWith('emb_')) drops[k] = d; }
  run.sent = { ...(run.drops || {}) }; C.save();
  const back = () => { run.sent = sent; if (C.getRun() === run) C.save(); }, save = end ? makeSave() : null; // 送れなかった分は次のまとめに入れる
  const body = { run: run.seed.replace(/[^a-z0-9]/g, '').slice(0, 24).padEnd(4, '0'), mode: run.mode === 'boss' ? 'boss' : 'climb', floor: run.floor, end: !!end, won: run.phase === 'clear', drops, ...(run.raid ? { key: run.raid } : {}), ...(save ? { save } : {}) };
  try { await A.api(A.config, '/play/dungeon', body); } catch (e) { back(); console.warn('ダンジョンの記録', e && (e.code || e.message)); }
}
// 戦いのあと（app.js の battle() から）
export function after(res) {
  const run = C.getRun();
  const out = F.applyClimb(run, res);
  if (out.win && run.mode === 'boss' && !run.raid) { // 大ボス：1 日 2 体まで宝箱。こえた分は何も出ない
    if (bossLeft() > 0) { bossCount(); run.chest = 1; } else { run.drops = {}; run.capped = 1; }
    ls().set(BKILLS, (ls().get(BKILLS, 0) | 0) + 1); // 記録：倒した大ボスの数（この端末）
  }
  if (out.win) { const r = gainXp(run.mode === 'tower' ? run.team[0].key : myJob(), run.raid || F.floorType(out.floor) === 'boss' ? 6 : 1); if (r.lv > (run.lvShown || 0)) run.lvShown = r.lv; } // 役職の経験：1 階で 1・大ボスで 6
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
.dgc-home .dgc-modes{flex:1 1 auto;min-height:0;overflow:auto;grid-template-columns:1fr 1fr;grid-auto-rows:minmax(0,170px);align-content:stretch}.dgc-home .dgc-modes li{display:flex;min-width:0}.dgc-home .dgc-mode{flex:1}
.dgc *{box-sizing:border-box}
.dgc-top{display:flex;align-items:center;justify-content:space-between;gap:8px;min-height:36px}
.dgc-top b{display:flex;align-items:center;gap:6px;font-size:18px;white-space:nowrap}
.dgc-top small{font-size:13px;opacity:.75;white-space:nowrap;overflow:hidden;text-overflow:clip}
.dgc-back{display:flex;align-items:center;gap:4px;background:none;border:0;font:inherit;font-weight:700;color:inherit;padding:6px 0;white-space:nowrap}
.dgc-tabs{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:6px}.dgc-tabs.dgc-tabs2e{grid-template-columns:repeat(2,minmax(0,1fr))}
.dgc-like{display:flex;align-items:center;justify-content:center;gap:5px;margin:0 0 6px;font-size:13px;font-weight:700;line-height:1.3;white-space:nowrap}.dgc-like b{color:#d8483a;font-size:15px}
.dgc-gohome{display:flex;align-items:center;gap:6px;margin:0 0 6px;white-space:nowrap}.dgc-gohome small{flex:none;font-size:12px;font-weight:700;opacity:.7}.dgc-gohome a{flex:1 1 0;min-width:0;display:flex;align-items:center;justify-content:center;gap:4px;padding:6px 4px;border-radius:10px;border:2px solid #ecd29a;background:#fffaf0;color:inherit;text-decoration:none;font-weight:800;font-size:13px}
.dgc-tabs.dgc-tabs7{display:flex;gap:4px;overflow-x:auto;scrollbar-width:none;font-size:14px}.dgc-tabs7::-webkit-scrollbar{display:none}.dgc-tabs7 button{flex:1 0 auto;padding-left:11px!important;padding-right:11px!important}
.dgc-tabs button{font:inherit;font-weight:700;padding:9px 0;border-radius:10px;border:2px solid rgba(0,0,0,.15);background:rgba(255,255,255,.6);white-space:nowrap}
.dgc-tabs button.on{background:#2b2238;color:#fff;border-color:#2b2238}
.dgc-body{flex:1 1 auto;min-height:0}
.dgc-mode:disabled{filter:grayscale(.8);opacity:.6}
.dgc-cls .dgc-body{display:flex;flex-direction:column}.dgc-cls .dg-cards6{flex:1 1 auto;min-height:0;padding:4px;grid-auto-rows:minmax(130px,1fr)}.dgc-cls .dg-art{flex:1 1 0;min-height:0;width:100%;height:auto;aspect-ratio:auto}.dgc-cls .dg-art img{width:100%;height:100%;object-fit:contain}.dgc-me .dgc-l2{flex-wrap:wrap;height:20px;overflow:hidden}.dgc-home .dgc-play small{margin-top:3px}.dgc-clsk{list-style:none;margin:8px 0 0;padding:0;display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:6px}.dgc-clsk li{display:flex;align-items:center;gap:6px;min-width:0;padding:8px;border-radius:10px;background:rgba(255,255,255,.75);white-space:nowrap}.dgc-clsk b{font-size:13px}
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
.dgc-mode{width:100%;min-width:0;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:4px;padding:10px 6px;border-radius:14px;border:2px solid color-mix(in srgb,var(--mc) 35%,transparent);background:rgba(255,255,255,.85);font:inherit;color:inherit;text-align:center}
.dgc-mi{flex:none;width:46px;height:46px;border-radius:12px;display:grid;place-items:center;background:color-mix(in srgb,var(--mc) 16%,#fff)}
.dgc-mode b{font-size:18px;white-space:nowrap}.dgc-mode small{font-size:12px;opacity:.75;white-space:nowrap;max-width:100%;overflow:hidden}
.dgc-prog{font-style:normal;font-size:11px;font-weight:700;padding:2px 8px;border-radius:8px;background:rgba(0,0,0,.06);white-space:nowrap;max-width:100%;overflow:hidden}.dgc-prog.on{background:var(--mc);color:#fff}
.dgc-skd{border:2px solid #e0a020;border-radius:12px;padding:6px 10px;background:#fffaf0;margin-top:6px}.dgc-skd p{display:flex;align-items:center;gap:6px;margin:0;white-space:nowrap;overflow:hidden}
.dgc-skd1 b{font-size:15px}.dgc-skd1 small{font-size:12px;opacity:.7}.dgc-skd2{font-size:13px;margin-top:2px!important}.dgc-skd2 span{display:flex;align-items:center;gap:2px;font-weight:700}.dgc-skd2 .dgc-skdd{font-weight:400;opacity:.8;overflow:hidden;min-width:0}
.dgc-skd3{font-size:12px;margin-top:2px!important}.dgc-star{color:#e0a020;letter-spacing:-1px;font-size:12px}
.dgc-skg{list-style:none;margin:8px 0 0;padding:0;display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:5px}
.dgc-skc{width:100%;min-width:0;display:flex;flex-direction:column;align-items:stretch;gap:1px;padding:5px 5px 4px;border-radius:10px;border:2px solid rgba(0,0,0,.12);background:rgba(255,255,255,.8);font:inherit;color:inherit;text-align:left}
.dgc-skc.on{border-color:#e0a020;background:#fff6dc}.dgc-skc.sel{box-shadow:0 0 0 2px #2b2238 inset}.dgc-skc.lock{opacity:.45}
.dgc-skc span{display:flex;align-items:center;gap:3px;white-space:nowrap;overflow:hidden;min-width:0}.dgc-sk1 b{font-size:12px;overflow:hidden}.dgc-sk1 .dgc-no{width:16px;height:16px;font-size:10px}
.dgc-sk2{font-size:11px;font-weight:700}.dgc-sk2 span{gap:1px}.dgc-sk3{font-size:10px;opacity:.75;justify-content:space-between}
.dgc-embc{display:flex;align-items:center;gap:10px;margin-top:6px;padding:8px 10px;border-radius:12px;border:2px solid var(--ec);background:color-mix(in srgb,var(--ec) 10%,#fff)}
.dgc-embi{flex:none;width:48px;height:48px;border-radius:12px;display:grid;place-items:center;background:#fff;box-shadow:0 2px 0 rgba(0,0,0,.12)}
.dgc-embt{display:flex;flex-direction:column;min-width:0}.dgc-embt b{font-size:15px;white-space:nowrap}.dgc-embt span{font-size:13px;white-space:nowrap;overflow:hidden}.dgc-embt i,.dgc-when{font-style:normal;font-size:11px;font-weight:700;margin-right:5px;padding:0 5px;border-radius:6px;background:rgba(0,0,0,.08)}
.dgc-sub{display:grid;grid-template-columns:repeat(3,1fr);gap:4px;margin-bottom:6px}.dgc-sub button{font:inherit;font-size:13px;font-weight:700;padding:6px 0;border-radius:9px;border:2px solid rgba(0,0,0,.15);background:rgba(255,255,255,.6);white-space:nowrap}.dgc-sub button.on{background:#e0a020;color:#fff;border-color:#e0a020}
.dgc-list.dgc-body{align-content:start;grid-auto-rows:max-content}
.dgc-raid .dgc-play span{gap:5px}.dgc-raid .dgc-play span b{line-height:1.4}.dgc-raid .dgc-play span small{line-height:1.4}.dgc-raid .dgc-play:disabled{opacity:1;background:#5d566e;box-shadow:0 4px 0 #3b3549;color:#fff}.dgc-raid .dgc-play:disabled *{color:#fff;opacity:1}
.dgc-epick{gap:12px!important}.dgc-eph{margin:0;font-size:min(13px,3.4vw);font-weight:700;color:#7a6a58;white-space:nowrap;text-align:center}
.dgc-eps{list-style:none;margin:0;padding:0;display:grid;grid-template-columns:1fr;grid-auto-rows:minmax(0,1fr);gap:12px;flex:1 1 auto;min-height:0;align-content:stretch}.dgc-eps>li{display:flex;min-height:0}
.dgc-ep{position:relative;overflow:hidden;width:100%;display:grid;grid-template-columns:auto minmax(0,1fr);grid-auto-rows:auto;align-content:center;justify-items:start;column-gap:18px;row-gap:4px;padding:12px 18px;text-align:left;border:2px solid color-mix(in srgb,var(--ec) 55%,#e6d8c0);border-radius:16px;background:linear-gradient(170deg,#2a2140,#171126 70%);color:#fff;font:inherit;cursor:pointer;box-shadow:0 4px 0 #0c0816,0 0 0 0 var(--ec);transition:transform .15s,box-shadow .15s}
.dgc-ep .dgc-mc{position:absolute;left:58px;right:auto;top:50%;width:200px;height:auto;margin:0;z-index:0;transform:translate(-50%,-50%);color:var(--ec);opacity:.28;animation:dgcepspin 18s linear infinite;pointer-events:none}
.dgc-ep.on{transform:translateY(-4px);border-color:var(--ec);box-shadow:0 6px 0 #0c0816,0 0 18px var(--ec)}.dgc-ep.on .dgc-mc{opacity:.6}
.dgc-epi{position:relative;grid-column:1;grid-row:1/span 6;align-self:center;display:grid;place-items:center;width:80px;height:80px;border-radius:50%;background:radial-gradient(circle,color-mix(in srgb,var(--ec) 45%,#2a2140),#1a1428 70%);box-shadow:0 0 0 2px var(--ec),0 0 14px color-mix(in srgb,var(--ec) 60%,transparent)}
.dgc-ep b{position:relative;grid-column:2;font-size:min(20px,5.2vw);white-space:nowrap;color:color-mix(in srgb,var(--ec) 45%,#fff)}.dgc-ep small{position:relative;grid-column:2;font-size:min(13px,3.4vw);font-weight:700;color:rgba(255,255,255,.6);white-space:nowrap}.dgc-ep em{position:relative;grid-column:2;font-style:normal;font-size:min(16px,4.2vw);font-weight:800;white-space:nowrap}
.dgc-nextbar{height:10px;margin:-2px 0 4px;border-radius:5px;background:#eadfcb;overflow:hidden;flex:none}.dgc-nextbar i{display:block;height:100%;width:100%;border-radius:5px;background:linear-gradient(90deg,#f5b041,#e07a1f);animation:dgcnb 5s linear forwards}.dgc-nextbar.stop i{animation-play-state:paused;background:#c9bba3}@keyframes dgcnb{from{width:100%}to{width:0}}
.dgc-epgo{flex:none}.dgc-epgo:disabled{opacity:.55}
@keyframes dgcepspin{to{transform:translate(-50%,-50%) rotate(360deg)}}@media (prefers-reduced-motion:reduce){.dgc-ep .dgc-mc{animation:none}}
.dgc-lock{gap:12px!important}.dgc-lkv{position:relative;overflow:hidden;flex:1 1 auto;min-height:0;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:10px;text-align:center;border-radius:16px;background:linear-gradient(170deg,#2a2140,#171126 70%);color:#fff;padding:20px 10px}
.dgc-lkv .dgc-mc{position:absolute;left:50%;right:auto;top:38%;width:min(300px,80%);height:auto;margin:0;z-index:0;transform:translate(-50%,-50%);color:#e0a020;opacity:.22;animation:dgcepspin 24s linear infinite;pointer-events:none}
.dgc-lkico{position:relative;display:grid;place-items:center;width:76px;height:76px;border-radius:50%;background:radial-gradient(circle,#5a4520,#1a1428 70%);box-shadow:0 0 0 2px #e0a020,0 0 18px rgba(224,160,32,.5)}
.dgc-lkv b{position:relative;font-size:min(18px,4.6vw);white-space:nowrap;color:#ffe9a8}.dgc-lkv p{position:relative;margin:0;font-size:min(14px,3.6vw);font-weight:800;white-space:nowrap}.dgc-lkv small{position:relative;font-size:min(12px,3.1vw);font-weight:700;color:rgba(255,255,255,.62);white-space:nowrap}
.dgc-lkbar{position:relative;display:block;width:min(240px,70%);height:10px;border-radius:6px;background:rgba(255,255,255,.14);overflow:hidden}.dgc-lkbar i{display:block;height:100%;border-radius:6px;background:linear-gradient(90deg,#e0a020,#ffd56a)}
.dgc-lkback{flex:none;text-align:center;text-decoration:none}
.dgc-bag{margin:0!important;padding:8px!important;box-shadow:none!important}.dgc-bag>h2{justify-content:flex-end;margin:0 0 4px;font-size:13px}.dgc-bag>h2>:not(.bg-left){display:none}
.dgc-bag.wear .gr-hole:not(.full){outline:2px dashed #3a7ad8;outline-offset:1px}
.dgc-guide{display:flex;align-items:center;gap:6px;margin:0 0 4px;font-size:13px;white-space:nowrap}.dgc-guide b{font-size:15px}
.dgc-pickb{position:fixed;inset:0;z-index:50;background:rgba(0,0,0,.4);display:flex;align-items:flex-end;justify-content:center}.dgc-pick{width:min(480px,100%);max-height:70vh;overflow:auto;background:#fffaf0;border-radius:18px 18px 0 0;padding:12px}
.dgc-pickh{display:flex;align-items:center;justify-content:space-between;margin:0 0 8px;white-space:nowrap}.dgc-pickh b{font-size:17px}.dgc-pickh button{font:inherit;padding:4px 12px;border-radius:10px;border:2px solid rgba(0,0,0,.15);background:#fff}
.dgc-pick ul{list-style:none;margin:0;padding:0;display:grid;gap:6px}.dgc-pick li button{width:100%;display:flex;align-items:center;gap:8px;padding:8px 10px;border-radius:12px;border:2px solid var(--sc);background:#fff;font:inherit;white-space:nowrap}.dgc-pick li small{margin-left:auto;opacity:.7}
.dgc-bag.wear [data-sec=stone],.dgc-bag.wear [data-sec=tool].dgc-nw,.dgc-bag.wear [data-sec=tool] li:not([data-w]),.dgc-bag.tool [data-w],.dgc-bag.stone [data-sec=wear],.dgc-bag.stone [data-sec=tool],.dgc-bag.tool [data-sec]:not([data-sec=tool]){display:none}
.dgc-worn{list-style:none;margin:0 0 6px;padding:0;display:grid;gap:4px}.dgc-worn li{display:flex;align-items:center;gap:8px;padding:6px 10px;border-radius:10px;background:rgba(255,255,255,.85);white-space:nowrap;overflow:hidden}.dgc-worn i{font-style:normal;font-size:11px;font-weight:700;padding:1px 6px;border-radius:6px;background:rgba(0,0,0,.08)}.dgc-worn small{margin-left:auto;opacity:.7}
.dgc-mat{list-style:none;margin:0;padding:0;display:grid;gap:4px}.dgc-mat li{display:flex;align-items:center;gap:6px;padding:6px 10px;border-radius:10px;background:rgba(255,255,255,.85);white-space:nowrap;overflow:hidden;font-size:14px}.dgc-mat b{margin-left:auto;font-size:16px}.dgc-mat small{font-size:11px;opacity:.65;min-width:4.6em;text-align:right}.dgc-mat li.zero{opacity:.5}.dgc-bag .bg-slots{display:none}.dgc-bag .bg-body>h3{display:flex;width:100%} /* 持ち物を並べる枠はダンジョンでは出さない */
.dgc-own{display:grid;grid-template-columns:auto repeat(3,minmax(0,1fr));align-items:center;gap:4px;margin:0 0 6px}.dgc-own em{font-style:normal;font-weight:800;font-size:12px;white-space:nowrap}.dgc-own span{display:flex;align-items:center;gap:3px;font-size:12px;padding:4px 6px;border-radius:8px;background:rgba(255,255,255,.8);white-space:nowrap;overflow:hidden}.dgc-own b{margin-left:auto}
.dgc-bset{margin-top:6px;padding-top:6px;border-top:2px dashed color-mix(in srgb,var(--sc) 40%,transparent)}.dgc-sth{display:flex;align-items:center;gap:6px;margin:0;white-space:nowrap}.dgc-sth span{font-size:11px;font-weight:700;padding:1px 6px;border-radius:6px;background:var(--sc);color:#fff}.dgc-sth small{margin-left:auto;opacity:.7}
.dgc-left{display:flex;align-items:center;gap:6px;margin:0;font-size:14px;white-space:nowrap}.dgc-left b{color:#e0a020;font-size:17px}.dgc-left.none b{color:#999}
.dgc-pop{position:absolute;left:50%;top:50%;transform:translate(-50%,-46%);z-index:3;list-style:none;margin:0;padding:10px;width:min(320px,92%);box-sizing:border-box;border-radius:18px;background:rgba(18,28,58,.72);opacity:0;transition:opacity .25s}.dgc-pop.on{opacity:1}
.dgt-grid{list-style:none;display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px}.dgt-grid.c3{grid-template-columns:repeat(3,minmax(0,1fr))}
.dgt{position:relative;display:flex;flex-direction:column;align-items:center;gap:4px;padding:10px 4px 7px;border-radius:12px;background:linear-gradient(#fffdf6,#efe6d2);box-shadow:inset 0 -3px 0 rgba(0,0,0,.12),0 2px 0 rgba(0,0,0,.25);min-width:0}
.dgt-i{width:44px;height:44px;image-rendering:pixelated}.dgt b{display:block;max-width:100%;font-size:12px;line-height:16px;color:#3a2a14;white-space:nowrap;letter-spacing:-.02em}
.dgt em{position:absolute;top:-6px;right:-4px;font-style:normal;font-weight:900;font-size:12px;line-height:18px;padding:0 6px;border-radius:9px;background:#e8a020;color:#fff;box-shadow:0 1px 0 rgba(0,0,0,.3)}
.dgt.t2{background:linear-gradient(#f4f9ff,#d8e8ff);box-shadow:0 0 0 2px #4a8ae8,inset 0 -3px 0 rgba(0,0,0,.12),0 2px 0 rgba(0,0,0,.25)}.dgt.t2 em{background:#3a7ad8}
.dgt.rare{background:radial-gradient(circle at 50% 35%,#fff8d8,#ffe7a0 70%,#f3c860);box-shadow:0 0 0 2px #f0c050,0 0 16px 3px rgba(255,214,90,.85)}.dgt.rare em{background:#b04a0a}
.dgc-pop .dgt{transform:scale(0);opacity:0}.dgc-pop .dgt.on{animation:dgcpop .42s cubic-bezier(.3,1.6,.5,1) forwards}.dgc-pop .dgt.rare.on{animation:dgcpop .42s cubic-bezier(.3,1.6,.5,1) forwards,dgcEmbGlow 1.4s ease-in-out .42s infinite}
.dgt-res{margin:0;padding:6px 4px 2px}.dgc-pop.c3 .dgt b,.dgt-res.c3 .dgt b{font-size:11px;letter-spacing:-.05em}
@keyframes dgcpop{0%{transform:scale(0);opacity:0}100%{transform:scale(1);opacity:1}}
.dgc-tabs2{display:grid;grid-template-columns:1fr 1fr;gap:6px}.dgc-keyn{display:inline-flex;align-items:center;gap:2px;font-weight:900;white-space:nowrap}
.dgc-raid{display:grid;gap:8px;padding:12px;border-radius:16px;background:linear-gradient(#3a2450,#22163a);color:#fff;box-shadow:0 4px 0 rgba(0,0,0,.25)}
.dgc-rk{display:flex;align-items:center;gap:6px;margin:0;white-space:nowrap;font-weight:900}.dgc-rk small{margin-left:auto;font-weight:700;opacity:.8}
.dgc-rb{display:flex;align-items:center;gap:10px;margin:0;white-space:nowrap;font-size:20px}.dgc-rb .dgc-art{width:64px;height:64px}
.dgc-rhp{position:relative;height:20px;margin:0;border-radius:10px;background:rgba(0,0,0,.45);border:2px solid rgba(255,255,255,.8);overflow:hidden}.dgc-rhp i{position:absolute;left:0;top:0;bottom:0;background:linear-gradient(90deg,#ff5a2a,#ffb03a)}.dgc-rhp b{position:absolute;inset:0;text-align:center;font-size:12px;line-height:16px;white-space:nowrap;text-shadow:0 1px 2px #000}
.dgc-rules{list-style:none;margin:10px 0 0;padding:0;display:grid;gap:4px}.dgc-rules li{display:flex;align-items:center;gap:6px;white-space:nowrap;font-size:13px}
.dgc-hero{display:flex;align-items:center;gap:10px;margin:0 0 6px;padding:4px 10px;border-radius:14px;background:radial-gradient(circle at 22% 60%,#fff 0,#fff3d8 45%,#f6e2b8 100%);border:2px solid #ecd29a;flex:none}
.dgc-h3d{width:72px;height:84px;flex:none;display:grid;place-items:center;background:radial-gradient(ellipse at 50% 92%,rgba(90,60,20,.28) 0,rgba(90,60,20,0) 55%)}.dgc-h3d img{width:72px;height:84px;object-fit:contain}
.dgc-hx{display:grid;gap:2px;min-width:0}.dgc-hx b{font-size:15px;white-space:nowrap}.dgc-hx small{display:flex;align-items:center;gap:3px;font-size:12px;white-space:nowrap;overflow:hidden}.dgc-hfg span{margin-left:2px;opacity:.8}
.dgc-fg{list-style:none;margin:0 0 8px;padding:0;display:grid;gap:6px}.dgc-fg li{display:flex;align-items:center;gap:8px;padding:6px 8px;border-radius:12px;background:#fff;border:2px solid #ecdcc0}.dgc-fg li.have{border-color:#e0b860;background:#fffaf0}
.dgc-fgi{width:36px;height:36px;flex:none;display:grid;place-items:center;border-radius:10px;background:#f6efe2}.dgc-fgt{display:grid;gap:1px;min-width:0;flex:1 1 auto}.dgc-fgt b{font-size:14px;white-space:nowrap}.dgc-fgt small{font-size:11px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.dgc-fgc{display:flex;gap:6px}.dgc-fgc span{display:inline-flex;align-items:center;gap:2px}.dgc-fgc span.no{color:#c04030}.dgc-fg .dg-btn{flex:none;width:auto!important;min-height:0!important;height:auto!important;padding:6px 10px!important;font-size:13px;white-space:nowrap}.dgc-fgok{flex:none;font-style:normal}
.dgc-mimg{width:46px;height:46px;display:grid;place-items:center;overflow:hidden;align-self:flex-start;order:-1;margin:-2px 0 0 -2px}.dgc-mspr{width:46px;height:46px;object-fit:contain}
.dgc-need{display:grid;grid-template-columns:repeat(3,max-content);gap:3px 6px;min-width:0}.dgc-nd{display:inline-flex;align-items:center;gap:3px;white-space:nowrap}
.dgc-nd i{width:22px;height:22px;display:grid;place-items:center;border-radius:7px;background:#fff;box-shadow:inset 0 0 0 1px #e6d8bc;font-style:normal}.dgc-nd b{font-size:13px}.dgc-nd.no b{color:#c8402c}
.dgc-embuph{margin-top:12px!important}
@keyframes dgcEmbGlow{50%{box-shadow:0 0 0 2px #f0c050,0 0 26px 7px rgba(255,214,90,1)}}
.dgc-lockl{opacity:.92}.dgc-lk{display:flex;align-items:center;gap:8px;padding:6px 8px;border-radius:12px;background:#f6f2ea;border:2px dashed #d8ccb4}
.dgc-lki{width:32px;height:32px;flex:none;display:grid;place-items:center;filter:grayscale(.6);opacity:.8}.dgc-lkt{display:grid;gap:1px;min-width:0}.dgc-lkt b{font-size:14px;white-space:nowrap}
.dgc-lkt small{display:flex;align-items:center;gap:3px;font-size:11px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.dgc-how{color:#8a6a20}




.dgc-matup{margin:6px 0 0}.dgc-matup .dg-btn{display:flex;align-items:center;gap:4px;width:100%;justify-content:center;white-space:nowrap;font-size:13px;padding:6px 8px!important;min-height:0!important;height:auto!important}
.dgc-embup{display:grid;gap:4px;margin-top:6px;padding:8px 10px;border-radius:12px;background:#fff8e6;border:2px solid #f0d28a}.dgc-embup p{display:flex;align-items:center;gap:6px;margin:0;white-space:nowrap;font-size:13px}
.dgc-embc2 span{display:inline-flex;align-items:center;gap:2px;font-size:12px}.dgc-embc2 b{margin-left:2px}.dgc-embc2 .dg-btn{margin-left:auto;flex:0 0 auto;width:auto!important;min-width:0;min-height:0!important;height:auto!important;padding:5px 12px!important;font-size:13px;white-space:nowrap}
.dgc-chest{flex:1 1 auto;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:6px}.dgc-chest b{font-size:20px}.dgc-chest small{opacity:.7}
.dgc-seg{display:grid;grid-template-columns:1fr 1fr;gap:4px;margin-bottom:6px}.dgc-seg button{font:inherit;font-size:13px;font-weight:700;padding:5px 0;border-radius:20px;border:2px solid rgba(0,0,0,.15);background:#fff;white-space:nowrap}.dgc-seg button.on{background:#2b2238;color:#fff;border-color:#2b2238}
.dgc-tabs3{grid-template-columns:repeat(3,1fr)!important}
.dgc-pts{display:flex;gap:4px;margin:4px 0 0;white-space:nowrap}.dgc-pts span{flex:1;text-align:center;font-size:11px;padding:2px 0;border-radius:6px;background:rgba(0,0,0,.06);opacity:.6;overflow:hidden}.dgc-pts span.on{background:var(--sc);color:#fff;opacity:1}
.dgc-gift{list-style:none;margin:0;padding:0;display:grid;gap:6px}.dgc-gift li{padding:6px 8px;border-radius:12px;background:rgba(255,255,255,.8);border:2px solid rgba(154,78,224,.35)}
.dgc-gh{display:flex;align-items:center;gap:8px;margin:0;white-space:nowrap;min-height:40px}.dgc-gh .dgc-art{width:40px;height:40px;overflow:hidden}.dgc-gh .dgc-spr{width:40px;height:40px}.dgc-gl{display:grid;grid-template-columns:1fr 1fr;gap:3px 8px;margin:4px 0 0}.dgc-gl span{display:flex;align-items:center;gap:3px;font-size:12px;white-space:nowrap;overflow:hidden}.dgc-gl em{font-style:normal;font-weight:700;margin-left:auto}
.dgc-bag .bg-note,.dgc-bag .bg-body p.muted{display:none}.dgc-bag div>small{display:block;white-space:nowrap;overflow:hidden} /* 遊ぶの長い説明はダンジョンでは出さない（1 行に収める） */
.dgc-set.none{opacity:.6}.dgc-wear:disabled{opacity:.7;border-color:rgba(0,0,0,.2)}
.dgc-rank{display:flex;justify-content:space-between;gap:8px;margin:0;font-size:14px;white-space:nowrap}.dgc-rank b{font-size:17px;color:#3a7ad8}
.dgc-mbar{display:block;height:6px;border-radius:3px;background:rgba(0,0,0,.1);overflow:hidden;margin-top:3px}.dgc-mbar i{display:block;height:100%;background:#e0a020}
.dgc-score{display:flex;align-items:baseline;justify-content:center;gap:6px;margin:0;white-space:nowrap}.dgc-score b{font-size:34px;color:#3a7ad8}.dgc-score small{font-size:12px;opacity:.7}
.dgc-gain{list-style:none;margin:0;padding:0;display:grid;gap:4px}.dgc-gain li{display:flex;align-items:center;gap:6px;font-size:13px;white-space:nowrap}.dgc-gain b{flex:1;overflow:hidden}.dgc-gain small{opacity:.7}
.dgc-bar1{display:flex;align-items:center;justify-content:space-between;gap:8px;white-space:nowrap}
.dgc-rec{display:flex!important;align-items:center;gap:4px;margin:0!important;flex:none;width:auto!important;min-height:0!important;height:auto!important;line-height:1.2!important;padding:6px 12px!important;font-size:14px!important;white-space:nowrap}
.dgc-list{list-style:none;margin:6px 0 0;padding:0;display:grid;gap:6px}
.dgc-row{width:100%;display:flex;align-items:center;gap:8px;font:inherit;color:inherit;padding:8px 10px;border-radius:10px;border:2px solid rgba(0,0,0,.12);background:rgba(255,255,255,.75);text-align:left}
.dgc-row.on{border-color:#e0a020;background:#fff6dc}.dgc-row.lock{opacity:.5}
.dgc-row.raid{border-color:rgba(154,78,224,.35)}
.dgc-tx{flex:1;min-width:0;display:flex;flex-direction:column;line-height:1.25}.dgc-tx b{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.dgc-tx small{font-size:12px;opacity:.75;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.dgc-row em{font-style:normal;font-size:12px;opacity:.75;white-space:nowrap;flex:none;display:flex;align-items:center}
.dgc-sets{display:grid;grid-auto-flow:column;grid-auto-columns:minmax(0,1fr);gap:4px}.dgc-sets button{font:inherit;font-size:13px;font-weight:700;padding:6px 9px;border-radius:9px;border:2px solid rgba(0,0,0,.15);background:rgba(255,255,255,.6);white-space:nowrap}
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
.dgc-cand{list-style:none;margin:0;padding:0;display:grid;grid-template-columns:minmax(0,1fr);gap:5px;overflow:auto;flex:1 1 auto;min-height:0}
.dgc-cand li{min-width:0}.dgc-cand button{width:100%;min-width:0;display:flex;align-items:center;gap:8px;font:inherit;padding:8px 10px;border-radius:10px;border:2px solid rgba(0,0,0,.1);background:rgba(255,255,255,.7);white-space:nowrap}
.dgc-cand b{flex:1;min-width:0;text-align:left;overflow:hidden}.dgc-cand span{flex:none;font-size:12px;opacity:.75}
.dgc-cand i{flex:none;font-style:normal;font-size:12px;font-weight:700;padding:3px 8px;border-radius:8px;background:#2b2238;color:#fff}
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
.dgc-home .dgc-modes{flex:1 1 auto;min-height:0;overflow:hidden;grid-template-columns:1fr;grid-auto-rows:minmax(0,1fr);gap:8px;align-content:stretch}
.dgc-home .dgc-mode{position:relative;overflow:hidden;isolation:isolate;flex-direction:row;align-items:flex-start;justify-content:flex-start;gap:12px;padding:10px 14px;text-align:left;border:0;border-radius:16px;color:#fff;background:radial-gradient(90% 130% at 92% 50%,color-mix(in srgb,var(--mc) 35%,#fff) 0%,transparent 60%),linear-gradient(135deg,color-mix(in srgb,var(--mc) 50%,#0e1220) 0%,var(--mc) 100%);box-shadow:0 4px 0 color-mix(in srgb,var(--mc) 45%,#000),inset 0 0 0 2px rgba(255,255,255,.22);transition:transform .12s,box-shadow .12s,filter .12s;-webkit-tap-highlight-color:transparent}
.dgc-home .dgc-mode:active{transform:translateY(3px) scale(.985);box-shadow:0 1px 0 color-mix(in srgb,var(--mc) 45%,#000),0 0 22px color-mix(in srgb,var(--mc) 70%,#fff),inset 0 0 0 2px rgba(255,255,255,.55);filter:brightness(1.15)}
.dgc-mc{position:absolute;right:-24px;top:50%;width:160px;height:160px;margin-top:-80px;color:#fff;opacity:.26;z-index:-1;pointer-events:none;animation:dgcspin 48s linear infinite}
@keyframes dgcspin{to{transform:rotate(360deg)}}
@media (prefers-reduced-motion:reduce){.dgc-mc,.dgc-live{animation:none}}
.dgc-home .dgc-mode .dgc-mi{flex:none;order:0;align-self:flex-start;width:clamp(56px,14vh,96px);height:clamp(56px,14vh,96px);max-height:calc(100% - 0px);border-radius:14px;display:grid;place-items:center;overflow:hidden;background:radial-gradient(circle at 50% 62%,rgba(255,255,255,.5),rgba(255,255,255,.08) 72%);box-shadow:inset 0 0 0 1px rgba(255,255,255,.4)}
.dgc-home .dgc-mode .dgc-mi>*{width:100%!important;height:100%!important;object-fit:contain}
.dgc-mt{flex:1;min-width:0;align-self:center;display:flex;flex-direction:column;align-items:flex-start;gap:3px}
.dgc-home .dgc-mode b{font-size:22px;line-height:1.15;white-space:nowrap;text-shadow:0 2px 0 rgba(0,0,0,.25)}
.dgc-home .dgc-mode small{font-size:12px;opacity:.95;white-space:nowrap;max-width:100%;overflow:hidden}
.dgc-home .dgc-prog,.dgc-home .dgc-prog.on{display:inline-flex;align-items:center;gap:4px;background:rgba(0,0,0,.3);color:#fff}
.dgc-home .dgc-prog.on{background:rgba(255,255,255,.92);color:color-mix(in srgb,var(--mc) 70%,#000)}
.dgc-live{display:inline-block;width:7px;height:7px;border-radius:50%;background:#2fd25a;box-shadow:0 0 6px #2fd25a;animation:dgclive 1.2s ease-in-out infinite}
@keyframes dgclive{50%{opacity:.3}}
.dgc-tw{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:8px}
.dgc-tw button{width:100%;display:flex;align-items:center;gap:10px;padding:10px 12px;border-radius:14px;border:2px solid rgba(0,0,0,.1);background:rgba(255,255,255,.9);font:inherit;color:inherit;text-align:left;transition:transform .1s}
.dgc-tw button:active{transform:scale(.98)}
.dgc-tw li>button{min-height:58px;padding:8px 12px;gap:10px}.dgc-tw .dgc-tic{width:42px;height:42px}.dgc-tw li>button>b{flex:none;font-size:16px;white-space:nowrap}.dgc-tw .dgc-t3{flex:1;min-width:0;font-size:13px;white-space:nowrap;overflow:hidden;text-align:right;opacity:.85}.dgc-tw .dgc-who{margin-left:0;flex:none}
.dgc-tw button.on{border-color:#e0a020;box-shadow:0 0 0 3px rgba(224,160,32,.3);background:#fff8e6}
.dgc-tic{flex:none;width:46px;height:46px;display:grid;place-items:center;border-radius:12px;background:rgba(0,0,0,.05);overflow:hidden}
.dgc-tic .dgc-tspr{width:44px!important;height:44px!important;object-fit:contain}
.dgc-ttx{flex:1;min-width:0;display:flex;flex-direction:column;gap:2px}
.dgc-t1{display:flex;align-items:center;gap:6px;min-width:0}.dgc-t1 b{font-size:16px;white-space:nowrap;overflow:hidden}
.dgc-tg{font-style:normal;flex:none;font-size:10px;font-weight:700;padding:1px 5px;border-radius:6px;background:#2a3350;color:#fff}
.dgc-who{font-style:normal;font-size:11px;display:inline-flex;align-items:center;gap:3px;opacity:.75;white-space:nowrap;margin-left:auto}
.dgc-t2 em{font-style:normal;font-size:11px;font-weight:700;padding:1px 6px;border-radius:6px;background:rgba(0,0,0,.07);white-space:nowrap}
.dgc-t3{font-size:13px;white-space:nowrap;overflow:hidden}
.dgc-jobs{list-style:none;margin:0;padding:0;display:grid;grid-template-columns:repeat(3,1fr);gap:8px}
.dgc-jobs button{width:100%;display:flex;flex-direction:column;align-items:center;gap:2px;padding:6px 4px;border-radius:12px;border:2px solid rgba(0,0,0,.1);background:rgba(255,255,255,.85);font:inherit;color:inherit}
.dgc-jobs button.on{border-color:#e0a020;background:#fff8e6;box-shadow:0 0 0 3px rgba(224,160,32,.3)}
.dgc-jobs b{white-space:nowrap;font-size:14px}
.dgc-tws .dgc-jobs{flex:1 1 auto;min-height:0;grid-auto-rows:minmax(0,1fr)}.dgc-tws .dgc-jobs li{display:flex;min-height:0}.dgc-tws .dgc-jobs button{height:100%;justify-content:center;padding:8px 4px}.dgc-tws .dgc-jobs .dgc-art{flex:1 1 auto;min-height:0;width:100%;display:flex;align-items:center;justify-content:center;overflow:hidden}.dgc-tws .dgc-jobs .dgc-art>*{height:100%!important;max-height:170px;width:auto!important;max-width:100%;object-fit:contain}.dgc-tws .dgc-jobs b{font-size:16px}
.dgc-twrule{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:4px}.dgc-twrule li{display:flex;align-items:center;gap:6px;font-size:13px;white-space:nowrap}
.dgc-shd{position:relative;overflow:hidden;isolation:isolate;display:grid;gap:8px;margin:0 0 8px;padding:12px;border-radius:16px;color:#fff;background:radial-gradient(80% 120% at 90% 30%,rgba(140,200,255,.55),transparent 60%),linear-gradient(135deg,#1d3a78,#3a7ad8);box-shadow:0 4px 0 #17306a,inset 0 0 0 2px rgba(255,255,255,.2)}
.dgc-shmc{position:absolute;right:-30px;top:-30px;width:140px;height:140px;color:#fff;opacity:.18;z-index:-1;pointer-events:none;animation:dgcspin 60s linear infinite}
.dgc-shd1{display:flex;align-items:center;gap:10px;margin:0;min-width:0}
.dgc-shi{flex:none;width:46px;height:46px;border-radius:12px;display:grid;place-items:center;background:radial-gradient(circle,rgba(255,255,255,.55),rgba(255,255,255,.1) 70%);box-shadow:0 0 14px rgba(120,190,255,.7)}
.dgc-shn{flex:1;min-width:0;display:flex;flex-direction:column}.dgc-shn b{font-size:16px;white-space:nowrap}.dgc-shn small{font-size:11px;opacity:.9;white-space:nowrap;overflow:hidden}
.dgc-shd1 em{font-style:normal;font-size:28px;font-weight:900;text-shadow:0 2px 0 rgba(0,0,0,.25)}
.dgc-shd2{display:grid;grid-template-columns:1fr 1fr;gap:8px}
.dgc-shb{display:flex;flex-direction:column;align-items:center;gap:3px;min-width:0;padding:8px 4px;border-radius:12px;border:0;font:inherit;font-weight:800;font-size:13px;white-space:nowrap;color:#1d3a78;background:#fff;box-shadow:0 3px 0 #b8cbe8;transition:transform .1s}
.dgc-shb.main{color:#fff;background:linear-gradient(#ffae3a,#f08a1c);box-shadow:0 3px 0 #b86010}
.dgc-shb:active:not(:disabled){transform:translateY(2px);box-shadow:0 1px 0 #b8cbe8}
.dgc-shb:disabled{opacity:.55}
.dgc-shb>span{display:flex;align-items:center}
.dgc-shb .dgc-nd{font-style:normal;display:inline-flex;align-items:center;gap:3px;font-size:11px;padding:1px 6px;border-radius:8px;background:rgba(0,0,0,.08)}.dgc-shb.main .dgc-nd{background:rgba(255,255,255,.25)}.dgc-shb .dgc-nd.short{color:#d8483a;background:#fff0ee}
.dgc-shd3{margin:0;font-size:11px;opacity:.9;white-space:nowrap;text-align:center}
.dgc-bag.stone .gr-top>span:not(.gr-sh){display:none}
.dgc-bag.stone .gr-top{display:flex;justify-content:flex-end}
.dgc-bag.stone .gr-parts{display:grid!important;grid-template-columns:repeat(4,minmax(0,1fr));gap:6px}
.dgc-bag.stone .gr-part{min-width:0;padding:6px 2px;border-radius:12px;background:linear-gradient(#fff,#f4f0e8);box-shadow:inset 0 0 0 1px rgba(0,0,0,.08)}
.dgc-bag.stone .gr-part .gr-an{display:none}
.dgc-bag .gr-hole.full{box-shadow:0 0 0 2px var(--sc),0 0 10px color-mix(in srgb,var(--sc) 70%,transparent)!important;background:radial-gradient(circle,color-mix(in srgb,var(--sc) 35%,#fff),#fff 75%)!important}
.dgc-bag.stone .gr-hole.can{outline:2px dashed #3a7ad8;outline-offset:1px;animation:dgclive 1.2s ease-in-out infinite}
.dgc-bag .gr-stones{display:grid;grid-template-columns:repeat(auto-fill,minmax(52px,1fr));gap:8px}
.dgc-bag .gr-st{width:auto!important;height:auto!important;aspect-ratio:1;border-radius:14px!important;border:0!important;background:radial-gradient(circle at 50% 55%,color-mix(in srgb,var(--sc) 45%,#fff),#fff 72%)!important;box-shadow:0 0 0 2px color-mix(in srgb,var(--sc) 70%,#fff),0 3px 0 color-mix(in srgb,var(--sc) 50%,#888)!important;display:grid;place-items:center;transition:transform .1s}
.dgc-bag .gr-st img{width:34px;height:34px}
.dgc-bag .gr-st.on{transform:translateY(-2px);box-shadow:0 0 0 3px var(--sc),0 0 16px var(--sc),0 4px 0 color-mix(in srgb,var(--sc) 50%,#888)!important}
.dgc-bag .gr-st:active{transform:translateY(2px)}
.dgc-bag .gr-sd{border:2px solid var(--sc)!important;box-shadow:0 0 14px color-mix(in srgb,var(--sc) 45%,transparent)!important;background:linear-gradient(color-mix(in srgb,var(--sc) 10%,#fff),#fff)!important}
.dgc-bag .gr-btns{display:flex!important;flex-wrap:wrap;gap:6px}.dgc-bag .gr-btns .bg-go{flex:1 1 0}
.dgc-bag .gr-btns .bg-go{white-space:nowrap;min-width:0}
.dgc-bag .gr-btns .bg-go:not(:disabled){box-shadow:0 3px 0 rgba(0,0,0,.18)}
.dgc-bag .gr-hint{flex:1 1 100%;white-space:nowrap;font-size:12px}
.dgc-bag .gr-sets{display:flex;flex-wrap:nowrap;gap:6px}.dgc-bag .gr-set{flex:1;min-width:0;justify-content:center;white-space:nowrap}
.dg-battle{position:relative}
.dgc-twp>.dgc-statw,.dgc-blp>.dgc-statw{flex:none!important}.dgc-twp>.dgc-tw{flex:1 1 auto;min-height:0}.dgc-twp .dgc-tw li{flex:1 1 0;display:flex;min-height:0;max-height:130px}.dgc-twp .dgc-tw li>button{height:100%}
.dg-battle.hasback .dg-u.boss .dg-bname,.dg-battle.hasback .dg-u.boss .dg-uline{margin-left:var(--bbk,0px)}
.dg-bback{position:absolute;top:8px;left:8px;z-index:30;display:inline-flex;align-items:center;gap:4px;padding:6px 12px;border:0;border-radius:12px;background:rgba(255,255,255,.92);font:inherit;font-weight:800;color:#222;box-shadow:0 2px 0 rgba(0,0,0,.2)}
`;
  document.head.append(s);
}

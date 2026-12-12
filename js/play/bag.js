// 遊ぶ（play.html）の「持ち物」：自分の持ち物・島のチェストへ送る・作る・交換所・宝箱（帯が流れて止まる演出）・熟練度（バッジ）。
// 決まりは js/workshop.js。できるかどうかの表示は画面でも出すが、本当に確かめて積むのは受け口（store.shopDo・openBox）。
// 宝箱の中身・帯の並び・止まる所は受け口が先に決めて返す。画面はそれに合わせて止めるだけ。
import { esc } from '../common.js';
import { icon } from '../icons.js';
import { wsCfg, wsTool, wsName, isLegend, invCounts, craftUse, recipeLock, badgeNext, applyOp, boxTiers, groupCount, groupItems, groupAuto, WS_GROUPS, WS_TIER_ORDER, TIER_LOOK, pct,
  gearCfg, gearOf, gearStats, armorName, armorIcon, armorCost, armorDef, stoneIcon, modText, modRange, GEAR_PARTS, GEAR_MATS, GEAR_FAM, GEAR_MODS, GEAR_LIVE } from '../workshop.js';

// ためて 1 回で保存できる変更（結果が決まっている物だけ。穴の数・モッドが受け口で決まる「防具を作る」「振り直す」はその場で、ためた分と一緒に送る）
const QK = ['wear', 'socket', 'unsocket', 'scrap', 'crush', 'craft'];
const PEND = { q: [], save: null }; // 未保存の変更（ページに 1 つ。冒険のタブを変えて持ち物を作り直しても残る）
if (typeof window !== 'undefined') window.addEventListener('beforeunload', (e) => { if (PEND.q.length) { e.preventDefault(); e.returnValue = '保存していない変更があります'; } });
let sfxP = null; const soft = (n, v = 0.35) => { (sfxP ||= import('./arcsfx.js').catch(() => null)).then((m) => { try { m && m.sfx(n, { vol: v }); } catch (e) { /* 音なし */ } }); };
const KIND_ORDER = ['fishing_rod', 'axe', 'pickaxe', 'shovel', 'hoe', 'sword'];
const KIND_NAME = { fishing_rod: '釣りざお', axe: '斧', pickaxe: 'つるはし', shovel: 'シャベル', hoe: 'くわ', sword: '剣' };

// 管理者だけ（ためし）：持ち物は枠ではなく、種類ごとの一覧（名前・アイコン・数。0 個は出さない）。熟練度は「記録」の中へ
export const INV_MAX = 999; // 1 種類に持てる数（一覧の「いっぱい」）
export function makeBag({ root, store, config, L, guest, mode, onChange, viewOnly = false, staff = false, gearNew = false }) { // gearNew：ホームの装備・クラフトの作り直し（管理者だけ。材料は「持っている/いる」・ストーンのかけら）
  const W = wsCfg(config), BG = config.badges || {}, TN = BG.tierNames || ['銅', '銀', '金', 'ダイヤ'];
  const nm = (k) => (WS_GROUPS[k] || wsName(config, k));
  const img = (k, s = 32) => `<img class="pixel" src="icons/${esc(k)}.png" alt="" width="${s}" height="${s}" loading="lazy" onerror="this.style.visibility='hidden'">`;
  const rcls = (k) => (isLegend(config, k) ? ' r-legend' : k === 'treasure_box' ? ' r-rare' : ''); // 激レアは黄色く光らせる（村人カードの★と同じ rarity: legend）
  // 12/7 本人の希望：持ち物の中のボタン列をやめ、遊ぶのタイルに分ける。sub が 'inv' の時は持ち物の一覧だけ、ほかはその画面だけ（チェストへ送るは外した）
  const PAGE = { inv: ['backpack', '持ち物'], craft: ['hammer', 'クラフト'], gear: ['shield', '装備'], trade: ['arrow-left-right', '交換所'], box: ['gift', '宝箱'], skill: ['award', staff ? '記録' : '熟練度'] };
  let DG = null; // 冒険の素材の名前とアイコン（js/dungeon/floors.js・lic.js。管理者だけ読む）
  if (staff && typeof window !== 'undefined') Promise.all([import('../dungeon/floors.js'), import('../dungeon/lic.js')]).then(([f, l]) => { DG = { DROP: f.DROP, lic: l.lic }; if (S) render(); }).catch(() => {});
  const lsJ = (k, d) => { try { const v = JSON.parse(localStorage.getItem(k)); return v == null ? d : v; } catch (e) { return d; } };
  // 持ち物の一覧（種類ごと）
  function invListHtml() {
    const row = (ic, name, n, unit = '個') => `<li class="bg-row iv-row"><span class="bg-ic">${ic}</span><span class="bg-nm">${esc(name)}</span><b class="iv-n${n >= INV_MAX ? ' full' : ''}">${n >= INV_MAX ? 'いっぱい' : `${n} ${unit}`}</b></li>`;
    const sec = (ic, title, rows) => (rows.length ? `<h3 class="gr-h iv-h">${icon(ic, { size: 16 })}<span>${title}</span><small>${rows.length} 種類</small></h3><ul class="bg-list iv-list">${rows.join('')}</ul>` : '');
    const c = counts(), items = Object.entries(c).filter(([k, n]) => n > 0 && !wsTool(k)).sort((a, b) => (a[0] < b[0] ? -1 : 1)).map(([k, n]) => row(img(k, 28), nm(k), Math.min(n, INV_MAX)));
    const tl = {}; for (const s of S.inv || []) if (s && wsTool(s.item)) tl[s.item] = (tl[s.item] || 0) + 1;
    const tools = Object.entries(tl).map(([k, n]) => row(img(k, 28), nm(k), n, '本'));
    const K = S.kit || { armor: [], stones: [], shards: 0 }, am = {}; for (const a of K.armor || []) if (a) { const x = a.mat + '|' + a.part; am[x] = (am[x] || 0) + 1; }
    const armor = Object.entries(am).map(([x, n]) => { const [mat, part] = x.split('|'); return row(img(armorIcon(part, mat), 28), armorName(config, part, mat), n); });
    const st = {}; for (const s of K.stones || []) if (s) { const x = stoneIcon(s) + '|' + stName(s); st[x] = (st[x] || 0) + 1; }
    const stones = Object.entries(st).map(([x, n]) => { const [ic, name] = x.split('|'); return row(img(ic, 28), name, n); }).concat(K.shards > 0 ? [row(img('stone_shard', 28), 'かけら', Math.min(K.shards, INV_MAX))] : []);
    let dg = [];
    if (DG) {
      const bag = lsJ('town.dg.bag', {}) || {}, have = (k, D) => (D.keyOf ? (lsJ('town.jt.' + D.set, {}) || {}).keys : D.set ? ((lsJ('town.jt.' + D.set, {}) || {}).m || {})[D.mat] : bag[k]) | 0;
      dg = Object.entries(DG.DROP).map(([k, D]) => [k, D, have(k, D)]).filter(([, , n]) => n > 0).map(([k, D, n]) => { const [i, col] = D.icon.split('#'); return row(DG.lic(i, 28, '', '#' + col), D.name, Math.min(n, INV_MAX)); });
    }
    const all = items.length + tools.length + armor.length + stones.length + dg.length;
    return all ? sec('package', '島の物', items) + sec('pickaxe', '道具', tools) + sec('shield', '防具', armor) + sec('gem', 'ストーン・かけら', stones) + sec('swords', '冒険の素材', dg) + `<p class="muted iv-max">1 種類 ${INV_MAX} 個まで持てます</p>` : '<p class="muted">まだ何も持っていません。</p>';
  }
  // 記録：今ある数（村人の暮らし L と、この端末の冒険・レイド）。書き込みは増やさない
  function recordsHtml() {
    const n = (st) => badgeNext(config, L).length >= 0 ? (function () { let v = L || {}; for (const p of st.split('.')) v = v == null ? undefined : v[p]; if (Array.isArray(v)) return v.length; if (v && typeof v === 'object') v = v.total; return Math.floor(Number(v) || 0); })() : 0;
    const best = lsJ('town.dg.best', {}) || {}, raid = lsJ('town.raidTest', {}) || {};
    const R = [['fish', '釣った魚', n('fished'), '匹'], ['trees', '集めた木', n('gathered.wood'), '個'], ['pickaxe', '掘った石', n('gathered.stone'), '個'], ['sprout', '集めた食べもの', n('gathered.food'), '個'], ['hammer', '建てた建物', n('built'), '軒'], ['landmark', '博物館に寄贈', n('donated'), '点'], ['shield', '見張りで倒した', n('kills.total'), '体'],
      ['door-open', '冒険の最高の階', best.top | 0, '階'], ['crown', '冒険で 100 階まで', best.clears | 0, '回'], ['swords', 'レイドで倒したボス', Math.max(0, (raid.lvl | 0) - 1), '体']];
    return `<h3 class="gr-h iv-h">${icon('award', { size: 16 })}<span>これまでの記録</span></h3><ul class="bg-list iv-list">${R.map(([ic, name, v, u]) => `<li class="bg-row iv-row"><span class="bg-ic">${icon(ic, { size: 20 })}</span><span class="bg-nm">${name}</span><b class="iv-n">${v} ${u}</b></li>`).join('')}</ul><h3 class="gr-h iv-h">${icon('award', { size: 16 })}<span>熟練度（バッジ）</span></h3>`;
  }
  let S = null, sub = 'inv', pick = {}, sel = null, busy = false, msg = '';
  let gsel = null, glock = null, gflash = null; // 防具タブ：選んだ石・固定するモッド・振り直した石（光らせる）
  const GC = gearCfg(config), gear = () => gearOf(S || {});
  const FAM_IC = { atk: 'swords', def: 'heart', life: 'sprout' };

  let base = null; // 受け口から来た形（S は、そこへ未保存の変更を当てた形）
  async function refresh() {
    try { base = await store.shop(); S = withQ(); } catch (e) { S = null; msg = e.message; }
    render(); bar();
  }
  function withQ() {
    if (!base || !PEND.q.length) return base;
    const T = { ...L, inv: base.inv.map((s) => (s ? { ...s } : null)), slots: base.slots, kit: base.kit ? JSON.parse(JSON.stringify(base.kit)) : null, tools: base.tools || {} };
    PEND.q = PEND.q.filter((q) => applyOp(config, T, q.op, null).ok); // 当てられなくなった変更は捨てる
    return { ...base, inv: T.inv, kit: T.kit };
  }
  // 変更の 1 行：前 → 後 のアイコンと、何をするか
  function qLine(kind, op) {
    const G = gear(), A = (id) => G.armor.find((x) => x.id === id), aImg = (a) => img(armorIcon(a.part, a.mat), 30), aNm = (a) => armorName(config, a.part, a.mat), none = `<i class="bsv-none">${icon('circle-minus', { size: 18 })}</i>`;
    if (kind === 'wear') { const a = A(op.armor), cur = A(G.on[a.part]); return cur && cur.id === a.id ? [aImg(a), none, `${aNm(a)}を外す`] : [cur ? aImg(cur) : none, aImg(a), `${aNm(a)}を着る`]; }
    if (kind === 'socket') { const a = A(op.armor), s = G.stones.find((x) => x.id === op.stone); return [stImg(s, 30), aImg(a), `${aNm(a)}の穴 ${op.hole + 1} に${stName(s)}`]; }
    if (kind === 'unsocket') { const a = A(op.armor), s = a.st[op.hole]; return [aImg(a), stImg(s, 30), `${aNm(a)}から${stName(s)}を外す`]; }
    if (kind === 'scrap') { const a = A(op.armor); return [aImg(a), `<i class="bsv-none">${icon('trash-2', { size: 18 })}</i>`, `${aNm(a)}を手放す`]; }
    if (kind === 'crush') { const s = G.stones.find((x) => x.id === op.stone); return [stImg(s, 30), img('stone_shard', 30), `${stName(s)}を砕く（かけら ${crushGot(s)}）`]; }
    return [`<i class="bsv-none">${icon('hammer', { size: 18 })}</i>`, img(op.recipe, 30), `${nm(op.recipe)}を作る`];
  }
  // 画面の下の帯「未保存の変更 N 件・保存する」
  function bar() {
    let el = document.querySelector('.bsv-bar');
    const was = document.body.classList.contains('bsv-on');
    if (!PEND.q.length || guest || viewOnly) { if (el) el.remove(); document.body.classList.remove('bsv-on'); if (was) dispatchEvent(new Event('resize')); return; }
    if (!el) { el = document.createElement('div'); el.className = 'bsv-bar'; document.body.append(el); }
    el.innerHTML = `<span>${icon('pencil', { size: 16 })}<b>未保存の変更 ${PEND.q.length} 件</b></span><button type="button">${icon('save', { size: 16 })}保存する</button>`;
    el.querySelector('button').onclick = () => PEND.save && PEND.save();
    document.body.classList.add('bsv-on'); if (!was) dispatchEvent(new Event('resize')); // 画面の高さを合わせ直す（冒険のパネルなど）
  }
  // 確かめのポップアップ：きょうの残り・ためた変更・「ほかも変える」／「これで保存」
  function savePop() {
    document.querySelector('.bsv-back')?.remove();
    const left = S ? (S.left ?? 0) : 0, m = document.createElement('div');
    m.className = 'bsv-back'; m.setAttribute('role', 'dialog'); m.setAttribute('aria-modal', 'true');
    m.innerHTML = `<div class="bsv-card"><p class="bsv-head"><span class="bsv-hic">${icon(left ? 'save' : 'moon', { size: 20 })}</span><b>${left ? `きょう あと ${left} 回 変えられます` : 'きょうはここまで（0:00 で戻ります）'}</b></p>`
      + `<ul class="bsv-list">${PEND.q.map((q) => `<li><span class="bsv-ic">${q.line[0]}</span><i class="bsv-ar">${icon('arrow-right', { size: 16 })}</i><span class="bsv-ic">${q.line[1]}</span><b>${esc(q.line[2])}</b></li>`).join('')}</ul>`
      + `<p class="bsv-ask">ほかに変えるものはありませんか？</p><p class="bsv-ask2">まとめて 1 回で保存できます</p>`
      + `<div class="bsv-btns"><button type="button" class="bsv-more">${icon('plus', { size: 16 })}ほかも変える</button><button type="button" class="bsv-save"${left ? '' : ' disabled'}>${icon('check', { size: 16 })}これで保存</button></div></div>`;
    const close = () => { m.classList.add('out'); setTimeout(() => m.remove(), 180); };
    m.querySelector('.bsv-more').onclick = close;
    m.addEventListener('click', (e) => { if (e.target === m) close(); });
    m.querySelector('.bsv-save').onclick = () => { if (!left) return; close(); save([]); };
    document.body.append(m); soft('arc-piko', 0.25);
    m.querySelectorAll('.bsv-list b').forEach((e) => { const w = e.clientWidth; if (w && e.scrollWidth > w) e.style.fontSize = Math.max(10, (parseFloat(getComputedStyle(e).fontSize) * w) / e.scrollWidth).toFixed(1) + 'px'; }); // 長い名前は 1 行のまま小さく
  }
  // ためた変更（と、いま押した 1 つ）をまとめて 1 回で送る
  async function save(more, kind = null) {
    const ops = [...PEND.q.map((q) => q.op), ...more];
    if (!ops.length) return;
    busy = true; msg = '保存しています…'; render();
    try {
      const j = await store.shopDo(ops.length === 1 ? ops[0] : { t: 'batch', ops });
      PEND.q = []; base = j; S = j; pick = {};
      const T = { send: `${j.text}をチェストへ送りました。`, craft: `${j.text}を作りました！`, trade: `${j.text}と交換しました。`, armor: `${j.text}を作りました！ 穴は ${j.op && j.op.holes} 個。「防具」でストーンをはめられます。`, scrap: `${j.text}を手放しました。`, crush: `ストーンを砕いて、${j.text}になりました。`, reroll: 'モッドを振り直しました！', rerollLock: 'モッドを振り直しました！' };
      msg = (kind && T[kind]) || `${ops.length} 件の変更を保存しました。`;
      if (kind === 'reroll' || kind === 'rerollLock') { gflash = gsel; glock = null; }
      if (!S.demo) msg += '（島に入るのは次の毎日の更新）';
      soft('chest-sparkle', 0.3);
    } catch (e) { msg = e.message; }
    busy = false; render(); bar(); if (onChange) onChange();
    if (gflash) spinMods();
  }
  PEND.save = () => savePop();
  const counts = () => invCounts(S ? S.inv : []);
  const tryOp = (op) => { if (!S) return { ok: false, why: '読みこみ中' }; const T = { ...L, inv: S.inv.map((s) => (s ? { ...s } : null)), slots: S.slots, kit: S.kit || null }; return applyOp(config, T, op, null); };

  function render() {
    const [pic, ptl] = PAGE[sub] || PAGE.inv;
    if (!S) { root.innerHTML = `<h2>${icon(pic, { size: 20 })}<span>${ptl}</span></h2><p class="muted">${esc(msg || '読みこんでいます…')}</p>`; return; }
    const slots = Array.from({ length: S.slots }, (_, i) => S.inv[i] || null);
    const pend = (S.ops || []).filter((o) => o.ok);
    if (viewOnly) { root.innerHTML = viewHtml(slots, pend); return; }
    if (staff && sub === 'inv') { // 管理者だけ：枠の画面のかわりに種類ごとの一覧
      root.innerHTML = `<h2>${icon(pic, { size: 20 })}<span>${ptl}</span><small class="bg-left">${S.demo ? '<span class="demo">見本（保存しません）</span>' : ''}</small></h2>` + (msg ? `<p class="bg-msg" role="status">${esc(msg)}</p>` : '') + invListHtml();
      return;
    }
    const showSlots = sub === 'inv' || sub === 'craft' || (sub === 'trade' && !EXNEW); // 材料を見ながら作る・交換する画面だけ、持ち物の枠も出す
    root.innerHTML = `<h2>${icon(pic, { size: 20 })}<span>${ptl}</span><small class="bg-left">${S.demo ? '<span class="demo">見本（保存しません）</span>' : S.left <= 0 ? 'きょうはここまで（0:00 で戻ります）' : S.left <= 5 ? `きょう あと ${S.left} 回 変えられます` : ''}</small></h2>` +
      (showSlots ? `<div class="bg-slots">${slots.map((s) => s ? `<span class="bg-slot${rcls(s.item)}" title="${esc(nm(s.item))}">${img(s.item)}${wsTool(s.item) ? (s.max ? `<i class="bg-dur" style="width:${Math.round((s.dur / s.max) * 100)}%"></i>` : '') : `<b>${s.n}</b>`}</span>` : '<span class="bg-slot empty"></span>').join('')}</div>` : '') +
      ((S.gains && S.gains.length) || pend.length ? `<p class="muted bg-note">${icon('clock', { size: 14 })}<span>${gearNew ? 'まだ届いていない分も入っています' : 'まだ島に届いていない分も入れて見せています（次の毎日の更新・夜 0 時に本当に動きます）。'}</span></p>` : '') +
      (msg ? `<p class="bg-msg" role="status">${esc(msg)}</p>` : '') +
      (sub === 'inv' ? (guest ? '<p class="muted">つながると、自分の持ち物で遊べます（DM で届いた ID でログインしてね）。</p>' : '') : `<div class="bg-body">${body()}</div>`);
    wire();
    root.querySelectorAll('[data-excat]').forEach((b) => b.addEventListener('click', () => { exCat = b.dataset.excat; render(); }));
    root.querySelectorAll('.ex-fit').forEach((e) => { const w = e.clientWidth; if (w && e.scrollWidth > w) e.style.fontSize = Math.max(9, (parseFloat(getComputedStyle(e).fontSize) * w) / e.scrollWidth).toFixed(1) + 'px'; }); // 長い名前は 1 行のまま小さく
  }
  // 見るだけ（遊ぶが開く前の「持ち物だけ」。js/play/invonly.js）：枠と、持っている物の名前・数の一覧。送る・作るなどのボタンは出さない
  function viewHtml(slots, pend) {
    const have = slots.filter(Boolean);
    const sub = (s) => (wsTool(s.item) ? (s.max ? `のこり ${Math.max(0, Math.round((s.dur / s.max) * 100))}%` : '道具') : `${s.n} 個`);
    return `<h2>${icon('backpack', { size: 20 })}<span>持ち物</span><small class="bg-left">${S.demo ? '<span class="demo">見本</span>' : `${have.length} / ${S.slots} 枠`}</small></h2>` +
      `<div class="bg-slots">${slots.map((s) => s ? `<span class="bg-slot${rcls(s.item)}" title="${esc(nm(s.item))}">${img(s.item)}${wsTool(s.item) ? (s.max ? `<i class="bg-dur" style="width:${Math.round((s.dur / s.max) * 100)}%"></i>` : '') : `<b>${s.n}</b>`}</span>` : '<span class="bg-slot empty"></span>').join('')}</div>` +
      ((S.gains && S.gains.length) || pend.length ? `<p class="muted bg-note">${icon('clock', { size: 14 })}<span>まだ島に届いていない分も入れて見せています。</span></p>` : '') +
      (have.length ? `<ul class="bg-list bg-view">${have.map((s) => `<li class="bg-row${rcls(s.item)}"><span class="bg-ic">${img(s.item, 28)}</span><span class="bg-nm">${esc(nm(s.item))}<small>${sub(s)}</small></span></li>`).join('')}</ul>` : '<p class="muted">まだ何も持っていません。</p>');
  }

  // ---------- チェストへ送る ----------
  function sendBody() {
    const c = counts(), list = Object.entries(c).filter(([k, n]) => n > 0).sort((a, b) => (isLegend(config, a[0]) - isLegend(config, b[0])) || (a[0] < b[0] ? -1 : 1));
    if (!list.length) return '<p class="muted">送れる物がありません（道具は送れません）。</p>';
    const total = Object.values(pick).reduce((a, b) => a + b, 0);
    return `<p class="muted">いらない物を選んで、島のチェストへ送れます。送った物は島のみんなの材料になります（もどせません）。</p>` +
      `<ul class="bg-list">${list.map(([k, n]) => { const p = Math.min(pick[k] || 0, n); return `<li class="bg-row${rcls(k)}"><span class="bg-ic">${img(k, 28)}</span><span class="bg-nm">${esc(nm(k))}<small>${n} 個</small></span><span class="bg-step"><button type="button" data-k="${esc(k)}" data-d="-1" aria-label="へらす"${p <= 0 ? ' disabled' : ''}>−</button><b>${p}</b><button type="button" data-k="${esc(k)}" data-d="1" aria-label="ふやす"${p >= n ? ' disabled' : ''}>＋</button><button type="button" class="bg-all" data-k="${esc(k)}" data-d="all">ぜんぶ</button></span></li>`; }).join('')}</ul>` +
      `<button type="button" class="btn bg-go" data-act="send"${total ? '' : ' disabled'}>${icon('package', { size: 18 })}<span>${total ? `${total} 個をチェストへ送る…` : '送る物を選んでね'}</span></button>`;
  }
  // ---------- 作る ----------
  function craftBody() {
    const CC = config.crafting || {}, R = CC.recipes || {}, c = counts();
    const keys = Object.keys(R).filter((k) => wsTool(k));
    if (!sel || (!R[sel] && !armorOf(sel))) sel = keys.find((k) => !recipeLock(config, k, L)) || keys[0];
    const cell = (k) => { const lock = recipeLock(config, k, L), ok = !lock && tryOp({ t: 'craft', recipe: k }).ok; return `<button type="button" class="bg-rc${sel === k ? ' on' : ''}${lock ? ' lock' : ok ? ' can' : ''}" data-rc="${esc(k)}" title="${esc(nm(k))}">${img(k, 28)}${lock ? '<i class="bg-lk"></i>' : ''}</button>`; };
    const rows = KIND_ORDER.map((kind) => { const ks = keys.filter((k) => R[k].tool === kind).sort((a, b) => WS_TIER_ORDER.indexOf(R[a].tier) - WS_TIER_ORDER.indexOf(R[b].tier)); return ks.length ? `<div class="bg-rk"><span>${KIND_NAME[kind] || kind}</span><div>${ks.map(cell).join('')}</div></div>` : ''; }).join('');
    // 防具（いつでも作れる。穴の数は作った時に決まる）
    const acell = (part, mat) => { const k = `armor:${part}:${mat}`, ok = tryOp({ t: 'armor', part, mat, holes: 0, aid: 'tryxx' }).ok; return `<button type="button" class="bg-rc${sel === k ? ' on' : ''}${ok ? ' can' : ''}" data-rc="${esc(k)}" title="${esc(armorName(config, part, mat))}">${img(armorIcon(part, mat), 28)}</button>`; };
    const arows = `<div class="bg-rk bg-rk-ar"><span>防具</span><small>穴の数は作った時に決まる</small></div>` + GEAR_PARTS.map((part) => `<div class="bg-rk"><span>${esc(GC.parts[part].name)}</span><div>${GEAR_MATS.map((m) => acell(part, m)).join('')}</div></div>`).join('');
    const A = armorOf(sel);
    if (A) {
      const cost = armorCost(config, A.part, A.mat), t = tryOp({ t: 'armor', part: A.part, mat: A.mat, holes: 0, aid: 'tryxx' });
      const mats = Object.entries(cost).map(([k, n]) => matHtml(k, n, c)).join('');
      return craftHead() + `<div class="bg-rgrid">${rows}${arows}</div>` +
        `<div class="bg-rd"><span class="bg-ic big">${img(armorIcon(A.part, A.mat), 40)}</span><div><b>${esc(armorName(config, A.part, A.mat))}<small class="gr-def">守り +${armorDef(config, A.part, A.mat)}</small></b><div class="bg-mats">${mats}</div>` +
        `<p class="gr-holesp">穴の数 ${GC.holes.map((p, i) => `<span>${holeDots(i)}${pct(p)}</span>`).join('')}</p>` +
        (!t.ok ? `<p class="bg-why">${esc(t.why)}</p>` : '') +
        `<button type="button" class="btn bg-go" data-act="armor"${t.ok ? '' : ' disabled'}>${icon('hammer', { size: 18 })}<span>作る…</span></button></div></div>`;
    }
    const r = R[sel], lock = recipeLock(config, sel, L), p = craftUse(c, r, CC), t = tryOp({ t: 'craft', recipe: sel });
    const mats = Object.entries(r.from).map(([k, n]) => matHtml(k, n, c)).join('');
    return craftHead() +
      `<div class="bg-rgrid">${rows}${arows}</div>` +
      `<div class="bg-rd${isLegend(config, sel) ? ' r-legend' : ''}"><span class="bg-ic big">${img(sel, 40)}</span><div><b>${esc(nm(sel))}</b><div class="bg-mats">${mats}</div>` +
      (lock ? `<p class="bg-why">${esc(lock.text)}</p>` : !p.ok ? `<p class="bg-why">材料が足りない：${esc(Object.entries(p.missing).map(([k, n]) => `${nm(k)} あと ${n}`).join('・'))}</p>` : !t.ok ? `<p class="bg-why">${esc(t.why)}</p>` : '') +
      `<button type="button" class="btn bg-go" data-act="craft"${lock || !t.ok ? ' disabled' : ''}>${icon('hammer', { size: 18 })}<span>作る…</span></button></div></div>`;
  }
  // 材料 1 つ：前の形は「名前 いる数（持っている数）」。gearNew は「アイコン 持っている/いる」（足りない時は赤）
  const matHtml = (k, n, c) => (gearNew ? `<span class="bg-mat bg-gn${(c[k] || 0) >= n ? ' ok' : ' no'}" title="${esc(nm(k))}">${img(k, 20)}<b>${c[k] || 0}/${n}</b></span>` : `<span class="bg-mat${(c[k] || 0) >= n ? ' ok' : ''}">${img(k, 20)}${esc(nm(k))} ${n}<small>（${c[k] || 0}）</small></span>`);
  function armorOf(k) { const m = /^armor:(head|chest|legs|feet):(\w+)$/.exec(k || ''); return m && GC.mats[m[2]] ? { part: m[1], mat: m[2] } : null; }
  const craftHead = () => (gearNew ? '<p class="muted bg-one">材料で道具と防具を作ります</p>' : '<p class="muted">持ち物の材料で道具や防具を作ります。板・棒が足りない時は原木から作ります（原木 1 → 板 4・板 2 → 棒 4）。良い道具は、熟練度（バッジ）が上がると作れるようになります。防具は材料があればいつでも作れます。</p>');
  const holeDots = (n) => `<i class="gr-hd">${Array.from({ length: 3 }, (_, i) => `<i class="${i < n ? 'on' : ''}"></i>`).join('')}</i>`;
  // ---------- 防具とストーン ----------
  const stLook = (s) => (s.u ? { name: 'ユニーク', color: '#ff7a3d' } : TIER_LOOK[s.c] || TIER_LOOK.common);
  const stName = (s) => `${GEAR_FAM[s.f]}の石`;
  const stImg = (s, n = 28) => img(stoneIcon(s), n);
  const crushGot = (s) => (GC.shards[s.c] || 1) + (s.u ? GC.shards.unique : 0);
  const modLi = (k, v, opt = {}) => `<li class="gr-mod${k.startsWith('u_') ? ' u' : ''}${opt.lock ? ' lk' : ''}">${opt.pick ? `<label><input type="radio" name="grlock" value="${esc(k)}"${glock === k ? ' checked' : ''}>` : '<span>'}<b>${esc(modText(k, v))}</b>${GEAR_MODS[k][5] ? `<small>${esc(GEAR_MODS[k][5])}</small>` : ''}${opt.pick ? '</label>' : '</span>'}${opt.range ? `<small class="gr-rg">${esc(opt.range)}</small>` : ''}</li>`;
  function gearBody() {
    const G = gear(), st = gearStats(config, G), on = G.on;
    const all = [...G.stones.map((s) => ({ s })), ...G.armor.flatMap((a) => a.st.map((s, j) => (s ? { s, a, j } : null)).filter(Boolean))];
    const pick = gsel ? all.find((x) => x.s.id === gsel) : null; if (!pick) gsel = null;
    const loose = pick && !pick.a;
    const part = (p) => {
      const a = G.armor.find((x) => x.id === on[p]);
      if (!a) return `<div class="gr-part none"><span class="gr-pn">${esc(GC.parts[p].name)}</span><span class="gr-pi off">${img(armorIcon(p, 'leather'), 40)}</span><small>まだない</small></div>`;
      const holes = a.st.map((s, j) => `<button type="button" class="gr-hole${s ? ' full' : ''}${s && s.id === gsel ? ' on' : ''}${loose ? ' can' : ''}" data-armor="${esc(a.id)}" data-hole="${j}" aria-label="穴 ${j + 1}${s ? '（' + esc(stName(s)) + '）' : '（空き）'}"${s ? ` style="--sc:${stLook(s).color}"` : ''}>${s ? stImg(s, 24) : ''}</button>`).join('');
      return `<div class="gr-part"><span class="gr-pn">${esc(GC.parts[p].name)}</span><span class="gr-pi">${img(armorIcon(a.part, a.mat), 40)}</span><small class="gr-an">${esc(armorName(config, a.part, a.mat))}</small><div class="gr-holes">${holes || '<small class="muted">穴なし</small>'}</div></div>`;
    };
    const fx = Object.entries(st.sum).sort((a, b) => Object.keys(GEAR_MODS).indexOf(a[0]) - Object.keys(GEAR_MODS).indexOf(b[0])).map(([k, v]) => `<li class="${GEAR_LIVE.includes(k) ? 'live' : ''}"><span>${esc(modText(k, v))}</span><small>${GEAR_LIVE.includes(k) ? '効いている' : GEAR_MODS[k] && GEAR_MODS[k][0] === 'life' ? 'これから効く' : '戦いができたら'}</small></li>`).join('');
    const sets = Object.entries(GEAR_FAM).map(([f, n]) => { const c = st.fams[f] || 0, k = st.sets[f] || 0; return `<span class="gr-set${k ? ' on' : ''}">${icon(FAM_IC[f], { size: 14 })}${esc(n)} ${c}/3${k ? `<b>セット${k > 1 ? ' ×' + k : ''}</b>` : ''}</span>`; }).join('');
    const stones = G.stones.map((s) => `<button type="button" class="gr-st${s.id === gsel ? ' on' : ''}${s.u ? ' u' : ''}" data-st="${esc(s.id)}" style="--sc:${stLook(s).color}" title="${esc(stLook(s).name)}・${esc(stName(s))}">${stImg(s, 28)}<i class="gr-fi">${icon(FAM_IC[s.f], { size: 11 })}</i></button>`).join('');
    let det = '';
    if (pick) {
      const s = pick.s, lk = stLook(s), cost1 = GC.reroll, cost2 = GC.rerollLock;
      det = `<div class="gr-sd${gflash === s.id ? ' flash' : ''}" style="--sc:${lk.color}"><span class="bg-ic big gr-sdi">${stImg(s, 40)}</span><div><b><span class="gr-tag">${esc(lk.name)}</span>${esc(stName(s))}</b>` +
        `<ul class="gr-mods">${s.u ? modLi(s.u[0], s.u[1]) : ''}${s.m.map(([k, v]) => modLi(k, v, { pick: s.m.length > 1, range: (modRange(config, k, s.c) || []).join('〜') })).join('')}</ul>` +
        (s.m.length > 1 ? '<small class="muted gr-lkn">◯ を選ぶと、そのモッドを残して振り直せます</small>' : '') +
        `<div class="gr-btns">` +
        (loose ? `<span class="gr-hint">${icon('pointer', { size: 14 })}上の防具の穴をタップしてはめる</span>` : `<button type="button" class="btn sub bg-go" data-act="unsocket">外す</button>`) +
        `<button type="button" class="btn sub bg-go" data-act="reroll"${G.shards >= cost1 ? '' : ' disabled'}>振り直す<small>かけら ${cost1}</small></button>` +
        (s.m.length > 1 ? `<button type="button" class="btn sub bg-go" data-act="rerollLock"${G.shards >= cost2 && glock ? '' : ' disabled'}>固定して振り直す<small>かけら ${cost2}</small></button>` : '') +
        (loose ? `<button type="button" class="btn sub bg-go gr-crush" data-act="crush">砕く<small>かけら +${crushGot(s)}</small></button>` : '') +
        '</div></div></div>';
    }
    const spare = G.armor.filter((a) => on[a.part] !== a.id);
    const spareHtml = spare.length ? `<h3 class="gr-h">${icon('package', { size: 16 })}<span>しまってある防具</span></h3><ul class="bg-list">${spare.map((a) => `<li class="bg-row gr-spare"><span class="bg-ic">${img(armorIcon(a.part, a.mat), 28)}</span><span class="bg-nm">${esc(armorName(config, a.part, a.mat))}<small>穴 ${a.holes}${a.st.some(Boolean) ? `・石 ${a.st.filter(Boolean).length}` : ''}</small></span><span class="gr-sb"><button type="button" class="btn sub bg-go" data-act="wear" data-id="${esc(a.id)}">つける</button><button type="button" class="btn sub bg-go" data-act="scrap" data-id="${esc(a.id)}">手放す</button></span></li>`).join('')}</ul>` : '';
    const odds = GC.colors.map(([c, p]) => `<span><i class="bg-dot" style="background:${(TIER_LOOK[c] || {}).color}"></i>${esc((TIER_LOOK[c] || {}).name || c)} ${pct(p)}</span>`).join('') + `<span><i class="bg-dot" style="background:#ff7a3d"></i>ユニーク ${pct(GC.uniqueP)}</span>`;
    return `<p class="muted">防具の穴にストーンをはめると、モッドの力がつきます。同じ系統の石を 3 つはめるとセット効果。${gearNew || (config.adventure && config.adventure.on) ? '攻め・守りは冒険の戦いで、くらしは島の遊びで効きます。' : '戦いはまだないので、攻め・守りは数だけ持っておけます（くらしの一部は今も効きます）。'}</p>` +
      `<div class="gr-top"><span>${icon('heart', { size: 16 })}守り <b>${st.def}</b></span><span>${icon('gem', { size: 16 })}はめた石 <b>${st.n}</b></span><span class="gr-sh">${img('stone_shard', 20)}${gearNew ? 'ストーンのかけら' : 'かけら'} <b>${G.shards}</b></span></div>` +
      `<div class="gr-parts">${GEAR_PARTS.map(part).join('')}</div>` +
      `<div class="gr-sets">${sets}</div>` +
      (fx ? `<ul class="gr-fx">${fx}</ul>` : '') +
      `<h3 class="gr-h">${icon('gem', { size: 16 })}<span>ストーン</span><small>${G.stones.length} / ${GC.maxStones}</small></h3>` +
      (stones ? `<div class="gr-stones">${stones}</div>` : '<p class="muted">まだありません。宝箱・宝探し・釣りで、ときどき見つかります。</p>') + det + spareHtml +
      `<details class="bg-odds"><summary>ストーンの出かたを見る</summary><p class="gr-odds">${odds}</p><p class="muted">宝箱を開けた時 ${pct(GC.drop.box)}・宝探し ${pct(GC.drop.treasure)}・釣り ${pct(GC.drop.fish)} の見こみで見つかります。モッドは 1〜4 個（${GC.modCount.map((p, i) => `${i + 1} 個 ${pct(p)}`).join('・')}）。色が上がるほど、数の上限が上がります。いらない石を砕くとかけらになり、かけら ${GC.reroll} 個でモッドをぜんぶ振り直し、${GC.rerollLock} 個で 1 つ残して振り直せます。</p></details>`;
  }
  // ---------- 交換所（新しい見た目）：お店の屋根・種類のしきり・もらえる物を大きく見せるカード ----------
  const EXNEW = true; // 12/7 本人「交換所めちゃいい」：いつも新しい見た目（前の一覧の作りは tradeBody の下に残してある）
  let exCat = 'all';
  const EX_CSS = `.ex-shop{margin:4px 0 0}
.ex-roof{height:22px;border-radius:12px 12px 0 0;background:repeating-linear-gradient(90deg,#e8604c 0 26px,#fff4e0 26px 52px);box-shadow:inset 0 -5px 0 rgba(0,0,0,.12)}
.ex-sign{display:flex;align-items:center;gap:8px;padding:10px 14px;background:#7a4a24;color:#ffe9b8;font-weight:800;white-space:nowrap;border-radius:0 0 12px 12px;box-shadow:inset 0 2px 0 rgba(255,255,255,.15),inset 0 -3px 0 rgba(0,0,0,.25)}
.ex-sign small{margin-left:auto;font-weight:700;font-size:12px;color:#f3d39a}
.ex-cats{display:flex;gap:6px;margin:12px 0 10px;overflow-x:auto}
.ex-cat{flex:none;border:2px solid var(--line);background:#fff;border-radius:999px;padding:5px 14px;font:inherit;font-size:13px;font-weight:800;white-space:nowrap;color:var(--ink)}
.ex-cat.on{background:#7a4a24;border-color:#7a4a24;color:#fff}
.ex-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px}
@media (min-width:700px){.ex-grid{grid-template-columns:repeat(4,minmax(0,1fr))}}
.ex-card{position:relative;display:grid;gap:6px;padding:10px;border-radius:14px;background:linear-gradient(#fffdf6,#fff6e2);border:2px solid #ead9b8;box-shadow:0 3px 0 #e2cfa6}
.ex-card.lock{filter:grayscale(.5);opacity:.7}
.ex-get{position:relative;justify-self:center;width:68px;height:68px;border-radius:16px;display:grid;place-items:center;background:radial-gradient(circle at 40% 35%,#fff 0,#f6e7c4 70%);box-shadow:inset 0 -4px 0 rgba(120,80,20,.15),0 2px 0 rgba(120,80,20,.12)}
.ex-get img{width:48px;height:48px;image-rendering:pixelated;filter:drop-shadow(0 3px 2px rgba(60,40,10,.35))}
.ex-get b{position:absolute;right:-6px;bottom:-6px;min-width:26px;padding:1px 6px;border-radius:999px;background:#2f6fa8;color:#fff;font-size:12px;text-align:center;box-shadow:0 2px 0 rgba(0,0,0,.2)}
.ex-card.r-legend .ex-get{background:radial-gradient(circle at 40% 35%,#fffbe0 0,#ffd75a 75%)}
.ex-nm{text-align:center;font-weight:800;font-size:14px;white-space:nowrap;overflow:hidden}
.ex-give{display:flex;flex-wrap:nowrap;justify-content:center;gap:6px;white-space:nowrap}
.ex-gv{display:inline-flex;align-items:center;gap:2px;padding:2px 7px 2px 3px;border-radius:999px;background:#fff;border:1px solid var(--line);font-size:12px;font-weight:700}
.ex-gv img{width:20px;height:20px;image-rendering:pixelated}
.ex-gv small{color:var(--sub);font-weight:600}
.ex-gv.lack{border-color:#e8a090;color:#b8410f}
.ex-go{display:block;text-align:center;width:100%;margin:0;border:0;border-radius:10px;padding:7px 0;font:inherit;font-weight:800;font-size:14px;background:#f08a24;color:#fff;box-shadow:0 3px 0 #b8600e;white-space:nowrap}
.ex-go:disabled{background:#d8ccb4;box-shadow:0 3px 0 #b8aa90}
.ex-need{text-align:center;font-size:11px;color:#b8410f;white-space:nowrap;overflow:hidden}`;
  function tradeBodyNew() {
    if (typeof document !== 'undefined' && !document.getElementById('ex-css')) { const s = document.createElement('style'); s.id = 'ex-css'; s.textContent = EX_CSS; document.head.append(s); }
    const inv = S.inv, T = W.trades || [];
    const catOf = (x) => { const ks = Object.keys(x.give); return ks.includes('@legend') ? 'legend' : ks.some((k) => k === '@fish' || /^fish_/.test(k) || k === 'pearl') ? 'fish' : 'mat'; };
    const CATS = [['all', 'ぜんぶ'], ['fish', '魚'], ['mat', '材料'], ['legend', '激レア']];
    const icn = (k) => (k === '@fish' ? img('fish_aji', 20) : k === '@legend' ? img('star_shard', 20) : img(k, 20));
    const cards = T.filter((x) => exCat === 'all' || catOf(x) === exCat).map((x) => {
      const need = x.need ? ((L.badges && L.badges[x.need.badge]) ?? -1) < x.need.tier : false, t = tryOp({ t: 'trade', trade: x.id });
      const [gk, gn] = Object.entries(x.get)[0], more = Object.keys(x.get).length - 1;
      const give = Object.entries(x.give).map(([k, n]) => { const have = k.startsWith('@') ? groupCount(config, inv, k) : counts()[k] || 0; return `<span class="ex-gv${have < n ? ' lack' : ''}" title="${esc(nm(k))}">${icn(k)}×${n}<small>（${have}）</small></span>`; }).join('');
      const B = x.need && BG.list && BG.list[x.need.badge];
      return `<div class="ex-card${rcls(gk)}${need ? ' lock' : ''}"><span class="ex-get">${img(gk, 48)}${more ? '' : `<b>×${gn}</b>`}</span><span class="ex-nm ex-fit">${more ? Object.entries(x.get).map(([k, n]) => `${esc(nm(k))} ×${n}`).join('・') : esc(nm(gk))}</span>` +
        `<span class="ex-give">${give}</span>` + (need && B ? `<span class="ex-need ex-fit">${esc(B.name)}の${TN[x.need.tier]}から</span>` : '') +
        `<button type="button" class="ex-go bg-go" data-act="trade" data-id="${esc(x.id)}"${t.ok ? '' : ' disabled'}>交換する</button></div>`;
    }).join('');
    return `<div class="ex-shop"><div class="ex-roof"></div><div class="ex-sign">${icon('arrow-left-right', { size: 18 })}<span>島の交換所</span><small>お金は使いません</small></div>` +
      `<div class="ex-cats">${CATS.map(([k, t]) => `<button type="button" class="ex-cat${exCat === k ? ' on' : ''}" data-excat="${k}">${t}</button>`).join('')}</div>` +
      `<div class="ex-grid">${cards || '<p class="muted">この種類の交換はありません。</p>'}</div></div>`;
  }
  function tradeBody() {
    if (EXNEW) return tradeBodyNew();
    const inv = S.inv, T = W.trades || [];
    return `<p class="muted">集めた物を、別の物と交換できます（お金は使いません）。「どれでも」は、交換する時にわたす物をえらべます。</p><ul class="bg-list">` + T.map((x) => {
      const need = x.need ? ((L.badges && L.badges[x.need.badge]) ?? -1) < x.need.tier : false, t = tryOp({ t: 'trade', trade: x.id });
      const side = (o, give) => Object.entries(o).map(([k, n]) => { const have = give ? (k.startsWith('@') ? groupCount(config, inv, k) : counts()[k] || 0) : null; return `<span class="bg-tr${give && have < n ? ' lack' : ''}${rcls(k)}">${k === '@fish' ? img('fish_aji', 24) : k === '@legend' ? img('star_shard', 24) : img(k, 24)}<span>${esc(nm(k))} ×${n}${give ? `<small>（${have}）</small>` : ''}</span></span>`; }).join('');
      const B = x.need && BG.list && BG.list[x.need.badge];
      // 1 行：出す物 → もらう物 → 交換するボタン（バッジが要る時の一言は下の行）
      return `<li class="bg-trade"><div class="bg-trs">${side(x.give, true)}<span class="bg-arrow">→</span>${side(x.get, false)}</div>` +
        `<button type="button" class="btn sub bg-go" data-act="trade" data-id="${esc(x.id)}"${t.ok ? '' : ' disabled'}>交換<span class="bg-dots">…</span></button>` +
        (need && B ? `<small class="bg-why bg-trn">「${esc(B.name)}」の${TN[x.need.tier]}バッジから</small>` : '') + '</li>';
    }).join('') + '</ul>';
  }
  // ---------- 宝箱 ----------
  function boxBody() {
    const n = counts().treasure_box || 0;
    const odds = boxTiers(config).map((t) => { const L2 = TIER_LOOK[t.id] || { name: t.id, color: '#999' }, sum = t.items.reduce((a, x) => a + (x[2] ?? 1), 0); return `<tr><th><i class="bg-dot" style="background:${L2.color}"></i>${esc(L2.name)}</th><td class="bg-pct">${pct(t.p)}</td><td><div class="bg-oi">${t.items.map(([k, m, w]) => `<span title="${esc(nm(k))}${m > 1 ? ' ×' + m : ''}・この段の中で ${pct((w ?? 1) / sum)}">${img(k, 20)}${m > 1 ? `<small>×${m}</small>` : ''}</span>`).join('')}</div></td></tr>`; }).join('');
    return `<div class="bg-box"><span class="bg-ic big r-rare">${img('treasure_box', 48)}</span><div><b>宝箱 × ${n}</b><p class="muted">おてつだいを 1 日ぜんぶすると 1 つ・交換所（魚 8 匹）でももらえます。開けると、何かが 1 つ出てきます。</p>` +
      `<button type="button" class="btn bg-go" data-act="open"${n > 0 && !busy ? '' : ' disabled'}>${icon('gift', { size: 18 })}<span>${n > 0 ? '宝箱を開ける' : '宝箱がありません'}</span></button></div></div>` +
      `<details class="bg-odds"><summary>出る物と確率を見る</summary><table>${odds}</table><p class="muted">中身は、開けた時に受け口（サーバー）が決めます。宝箱や鍵をお金で買うことはできません。</p></details>`;
  }
  // ---------- 熟練度（バッジ） ----------
  function skillBody() {
    const U = W.unlock || {}, kinds = U.kinds || {}, tiers = U.tiers || {};
    const list = badgeNext(config, L).filter((b) => Object.values(kinds).includes(b.id) || b.id === 'builder');
    return (staff ? recordsHtml() : '') + `<p class="muted">熟練度は村人のバッジ（${TN.join('・')}）です。段が上がると、良い道具が作れるようになります。</p><ul class="bg-list">` + list.map((b) => {
      const opens = Object.entries(kinds).filter(([, id]) => id === b.id).map(([k]) => KIND_NAME[k]).join('・');
      const nextOpen = b.nextTier == null ? '' : Object.entries(tiers).filter(([, t]) => t === b.nextTier).map(([t]) => (config.crafting.tiers[t] || {}).name).join('・');
      const ic = b.tier >= 0 ? `<img class="pixel" src="icons/badge_${esc(b.id)}_${b.tier}.png" alt="" width="40" height="40">` : `<img class="pixel bg-off" src="icons/badge_${esc(b.id)}_0.png" alt="" width="40" height="40">`;
      const w = b.next ? Math.min(100, Math.round((b.count / b.next) * 100)) : 100;
      return `<li class="bg-skill">${ic}<div><b>${esc(b.name)}${b.tier >= 0 ? `<small>${TN[b.tier]}</small>` : ''}</b><small>${esc(b.note)} ${b.count}${esc(b.unit)}</small>` +
        `<span class="bg-bar"><i style="width:${w}%"></i></span>` +
        `<small class="bg-nx">${b.next == null ? 'いちばん上の段です' : `次の${TN[b.nextTier]}まで あと <b>${b.left}</b>${esc(b.unit.trim() || '回')}`}${opens && nextOpen ? `（${esc(nextOpen)}の${esc(opens)}が作れる）` : ''}</small></div></li>`;
    }).join('') + '</ul>';
  }
  const body = () => (guest ? '<p class="muted">つながると、自分の持ち物で遊べます（DM で届いた ID でログインしてね）。</p>' : '') +
    (sub === 'craft' ? craftBody() : sub === 'gear' ? toolsHtml() + gearBody() : sub === 'trade' ? tradeBody() : sub === 'box' ? boxBody() : skillBody());
  // 装備：持っている道具（釣りざお・斧・つるはし・シャベル・くわ・剣）ののこりも、防具・ストーンと同じ画面に
  function toolsHtml() {
    const tools = (S.inv || []).filter((s) => s && wsTool(s.item));
    return `<h3 class="gr-h">${icon('pickaxe', { size: 16 })}<span>道具・武器</span></h3>` + (tools.length ? `<ul class="bg-list">${tools.map((s) => `<li class="bg-row${rcls(s.item)}"><span class="bg-ic">${img(s.item, 28)}</span><span class="bg-nm">${esc(nm(s.item))}<small>${s.max ? `のこり ${Math.max(0, Math.round((s.dur / s.max) * 100))}%` : '道具'}</small></span></li>`).join('')}</ul>` : '<p class="muted">まだ道具を持っていません。クラフトで作れます。</p>') +
      `<h3 class="gr-h">${icon('shield', { size: 16 })}<span>防具</span></h3>`;
  }

  function wire() {
    root.querySelectorAll('.bg-step button').forEach((b) => b.addEventListener('click', () => {
      const k = b.dataset.k, n = counts()[k] || 0;
      pick[k] = b.dataset.d === 'all' ? n : Math.max(0, Math.min(n, (pick[k] || 0) + Number(b.dataset.d)));
      render();
    }));
    root.querySelectorAll('.bg-rc').forEach((b) => b.addEventListener('click', () => { sel = b.dataset.rc; render(); }));
    root.querySelectorAll('.bg-go').forEach((b) => b.addEventListener('click', () => act(b.dataset.act, b.dataset.id)));
    root.querySelectorAll('.gr-st').forEach((b) => b.addEventListener('click', () => { gsel = gsel === b.dataset.st ? null : b.dataset.st; glock = null; gflash = null; render(); }));
    root.querySelectorAll('.gr-hole').forEach((b) => b.addEventListener('click', () => {
      const G = gear(), a = G.armor.find((x) => x.id === b.dataset.armor), j = Number(b.dataset.hole), s = a && a.st[j];
      if (gsel && G.stones.some((x) => x.id === gsel)) return act('socket', { armor: a.id, hole: j, stone: gsel });
      gsel = s ? (gsel === s.id ? null : s.id) : null; glock = null; gflash = null; render();
    }));
    root.querySelectorAll('input[name="grlock"]').forEach((r) => r.addEventListener('change', () => { glock = r.value; render(); }));
  }

  // ---------- 確かめる画面 ----------
  function confirmBox(title, html, okText, onOpen = null) {
    return new Promise((done) => {
      const m = document.createElement('div'); m.className = 'bmodal'; m.setAttribute('role', 'dialog'); m.setAttribute('aria-modal', 'true');
      m.innerHTML = `<div class="bm-box card"><h3>${esc(title)}</h3>${html}<div class="bm-btns"><button type="button" class="btn sub bm-no">やめる</button><button type="button" class="btn bm-ok">${esc(okText)}</button></div></div>`;
      const end = (v) => { m.remove(); done(v); };
      m.querySelector('.bm-no').onclick = () => end(false); m.querySelector('.bm-ok').onclick = () => end(true);
      m.addEventListener('click', (e) => { if (e.target === m) end(false); });
      document.body.append(m); m.querySelector('.bm-ok').focus();
      if (onOpen) onOpen(m);
    });
  }
  // 交換の「どれでも」：わたす物をえらぶ欄。tp（{ 物: 数 }）を書きかえる。合計がちょうどの時だけ「交換する」を押せる
  const pickHtml = (g, n) => `<div class="bm-pick" data-g="${esc(g)}" data-n="${n}"><p class="bm-ph">${esc(WS_GROUPS[g] || g)}から ${n} 個えらぶ<b class="bm-sum"></b></p><ul class="bm-items">` +
    groupItems(config, S.inv, g).map(([k, have]) => `<li class="${rcls(k).trim()}">${img(k, 28)}<span>${esc(nm(k))}<small>（${have}）</small></span><span class="bm-ctl"><button type="button" data-k="${esc(k)}" data-d="-1" aria-label="へらす">−</button><b data-v="${esc(k)}"></b><button type="button" data-k="${esc(k)}" data-d="1" data-max="${have}" aria-label="ふやす">＋</button></span></li>`).join('') + '</ul></div>';
  function wirePick(m, tp) {
    const draw = () => {
      let good = true;
      m.querySelectorAll('.bm-pick').forEach((box) => {
        const n = +box.dataset.n, ks = [...box.querySelectorAll('[data-v]')].map((b) => b.dataset.v), sum = ks.reduce((a, k) => a + (tp[k] || 0), 0);
        ks.forEach((k) => { box.querySelector(`[data-v="${CSS.escape(k)}"]`).textContent = tp[k] || 0; });
        box.querySelectorAll('[data-d="1"]').forEach((b) => { b.disabled = sum >= n || (tp[b.dataset.k] || 0) >= +b.dataset.max; });
        box.querySelectorAll('[data-d="-1"]').forEach((b) => { b.disabled = !(tp[b.dataset.k] > 0); });
        const s = box.querySelector('.bm-sum'); s.textContent = `（${sum} / ${n}）`; s.classList.toggle('ng', sum !== n);
        if (sum !== n) good = false;
      });
      m.querySelector('.bm-ok').disabled = !good;
    };
    m.addEventListener('click', (e) => { const b = e.target.closest('[data-d]'); if (!b || b.disabled) return; const k = b.dataset.k; tp[k] = Math.max(0, (tp[k] || 0) + +b.dataset.d); if (!tp[k]) delete tp[k]; draw(); });
    draw();
  }
  const itemsHtml = (list) => `<ul class="bm-items">${list.map(([k, n]) => `<li class="${rcls(k).trim()}">${img(k, 28)}<span>${esc(nm(k))}</span><b>×${n}</b></li>`).join('')}</ul>`;
  async function act(kind, id) {
    if (busy || guest || viewOnly) return;
    if (QK.includes(kind)) {
      let op = null;
      if (kind === 'wear' || kind === 'scrap') op = { t: kind, armor: id };
      else if (kind === 'socket') op = { t: 'socket', ...id };
      else if (kind === 'unsocket') { const a = gear().armor.find((x) => x.st.some((s) => s && s.id === gsel)); if (a) op = { t: 'unsocket', armor: a.id, hole: a.st.findIndex((s) => s && s.id === gsel) }; }
      else if (kind === 'crush') { if (gear().stones.some((x) => x.id === gsel)) op = { t: 'crush', stone: gsel }; }
      else if (kind === 'craft' && sel) op = { t: 'craft', recipe: sel };
      if (!op) return;
      const r = tryOp(op); if (!r.ok) { msg = r.why; render(); return; }
      PEND.q.push({ op, kind, line: qLine(kind, op) }); S = withQ();
      if (kind === 'socket' || kind === 'crush' || kind === 'scrap' || kind === 'unsocket') gsel = null;
      msg = ''; render(); bar(); savePop(); return;
    }
    let op, ok;
    if (kind === 'send') {
      const items = Object.entries(pick).filter(([, n]) => n > 0).map(([k, n]) => [k, n]);
      if (!items.length) return;
      ok = await confirmBox('島のチェストへ送る', itemsHtml(items) + '<p class="muted">送った物は島のみんなの材料になり、もどせません。年表に「チェストに入れた」とのります。</p>', '送る');
      op = { t: 'send', items };
    } else if (kind === 'craft') {
      const r = config.crafting.recipes[sel];
      ok = await confirmBox(`${nm(sel)}を作る`, `<div class="bm-make">${img(sel, 40)}<span>使う材料</span></div>` + itemsHtml(Object.entries(r.from)) + '<p class="muted">同じ種類の古い道具は、島のチェストに入れます。</p>', '作る');
      op = { t: 'craft', recipe: sel };
    } else if (kind === 'trade') {
      const T = (W.trades || []).find((x) => x.id === id);
      // 「どれでも」は、はじめは多い物から入れておき、＋−で入れかえられる
      const groups = Object.entries(T.give).filter(([g]) => g.startsWith('@')), plain = Object.entries(T.give).filter(([g]) => !g.startsWith('@'));
      const tp = {}; for (const [g, n] of groups) Object.assign(tp, groupAuto(config, S.inv, g, n));
      ok = await confirmBox('交換する', '<p>わたす物</p>' + (plain.length ? itemsHtml(plain) : '') + groups.map(([g, n]) => pickHtml(g, n)).join('') + '<p>もらう物</p>' + itemsHtml(Object.entries(T.get)), '交換する', groups.length ? (m) => wirePick(m, tp) : null);
      op = { t: 'trade', trade: id };
      if (groups.length) op.pick = { ...tp };
    } else if (kind === 'open') return openBox();
    else if (kind === 'armor') {
      const A = armorOf(sel); if (!A) return;
      ok = await confirmBox(`${armorName(config, A.part, A.mat)}を作る`, `<div class="bm-make">${img(armorIcon(A.part, A.mat), 40)}<span>使う材料</span></div>` + itemsHtml(Object.entries(armorCost(config, A.part, A.mat))) + `<p class="muted">穴の数（0〜3 個）は、作った時に決まります。</p>`, '作る');
      op = { t: 'armor', part: A.part, mat: A.mat };
    } else if (kind === 'wear') { ok = true; op = { t: 'wear', armor: id }; }
    else if (kind === 'scrap') {
      const a = gear().armor.find((x) => x.id === id); if (!a) return;
      ok = await confirmBox(`${armorName(config, a.part, a.mat)}を手放す`, `<div class="bm-make">${img(armorIcon(a.part, a.mat), 40)}</div><p class="muted">手放した防具はもどりません。はめていた石は持ち物にもどります。</p>`, '手放す');
      op = { t: 'scrap', armor: id };
    } else if (kind === 'socket') { ok = true; op = { t: 'socket', ...id }; }
    else if (kind === 'unsocket') {
      const G = gear(), a = G.armor.find((x) => x.st.some((s) => s && s.id === gsel)); if (!a) return;
      ok = true; op = { t: 'unsocket', armor: a.id, hole: a.st.findIndex((s) => s && s.id === gsel) };
    } else if (kind === 'crush') {
      const s = gear().stones.find((x) => x.id === gsel); if (!s) return;
      ok = await confirmBox('ストーンを砕く', `<div class="bm-make">${stImg(s, 40)}<span>${esc(stLook(s).name)}・${esc(stName(s))}</span></div><ul class="gr-mods">${s.m.map(([k, v]) => modLi(k, v)).join('')}</ul><p class="muted">砕くと、かけら ${crushGot(s)} 個${gearStats(config, gear()).sum.shard ? '（くらしの「かけら」でもう少し）' : ''}になります。石はもどりません。</p>`, '砕く');
      op = { t: 'crush', stone: gsel };
    } else if (kind === 'reroll' || kind === 'rerollLock') {
      const L2 = kind === 'rerollLock' ? glock : null, cost = L2 ? GC.rerollLock : GC.reroll;
      ok = await confirmBox(L2 ? '1 つ残して振り直す' : 'モッドを振り直す', `<p>かけら ${cost} 個を使います（いま ${gear().shards} 個）。</p><p class="muted">${L2 ? `「${esc(GEAR_MODS[L2][1])}」はそのまま、ほかのモッドが新しくなります。` : 'モッドがぜんぶ新しくなります（数はそのまま）。'}</p>`, '振り直す');
      op = { t: 'reroll', stone: gsel }; if (L2) op.lock = L2;
    }
    if (!ok) return;
    if (PEND.q.length) return save([op], kind); // ためた変更があれば一緒に 1 回で
    busy = true; msg = '送っています…'; render();
    try {
      const j = await store.shopDo(op);
      S = j; base = j; pick = {};
      const T = { send: `${j.text}をチェストへ送りました。`, craft: `${j.text}を作りました！`, trade: `${j.text}と交換しました。`, armor: `${j.text}を作りました！ 穴は ${j.op && j.op.holes} 個。「防具」でストーンをはめられます。`, wear: `${j.text}をつけました。`, scrap: `${j.text}を手放しました。`, socket: 'ストーンをはめました。', unsocket: 'ストーンを外しました。', crush: `ストーンを砕いて、${j.text}になりました。`, reroll: 'モッドを振り直しました！', rerollLock: 'モッドを振り直しました！' };
      msg = T[kind] || j.text;
      if (kind === 'socket' || kind === 'crush' || kind === 'scrap') gsel = null;
      if (kind === 'reroll' || kind === 'rerollLock') { gflash = gsel; glock = null; }
      if (!S.demo) msg += '（島に入るのは次の毎日の更新）';
    } catch (e) { msg = e.message; }
    busy = false; render(); if (onChange) onChange();
    if (gflash) spinMods();
  }
  // 振り直した時：モッドの行がくるくる入れかわってから止まる（並びは決まった順。中身は受け口の答え）
  function spinMods() {
    const ul = root.querySelector('.gr-sd.flash .gr-mods'); if (!ul) return;
    const lis = [...ul.querySelectorAll('.gr-mod:not(.u) b')], fin = lis.map((b) => b.textContent), keys = Object.keys(GEAR_MODS).filter((k) => !k.startsWith('u_'));
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    let n = 0; const t0 = performance.now();
    const step = (now) => {
      const u = (now - t0) / 900;
      lis.forEach((b, i) => { if (u < 0.45 + i * 0.18) { const k = keys[(n * 7 + i * 5) % keys.length]; b.textContent = modText(k, GEAR_MODS[k][3]); b.parentElement.parentElement.classList.add('spin'); } else { b.textContent = fin[i]; b.parentElement.parentElement.classList.remove('spin'); } });
      n++;
      if (u < 0.45 + lis.length * 0.18) requestAnimationFrame(step); else { lis.forEach((b, i) => { b.textContent = fin[i]; }); }
    };
    requestAnimationFrame(step);
  }

  // ---------- 宝箱を開ける：画面の下に宝箱が出てきて、ゆれて開き、そこから帯が流れ出す。だんだん遅くなり、真ん中の線で止まる ----------
  //   動きはぜんぶ performance.now と requestAnimationFrame で進める（止まる所は受け口の答え：j.stop・j.offset）
  let audio = null;
  const ac = () => { try { audio = audio || new (window.AudioContext || window.webkitAudioContext)(); if (audio.state === 'suspended') audio.resume(); } catch (e) { audio = null; } return audio; };
  function tone(f, ms, vol = 0.05, type = 'square', at = 0) { const a = audio; if (!a) return; const o = a.createOscillator(), g = a.createGain(), t0 = a.currentTime + at; o.type = type; o.frequency.value = f; g.gain.setValueAtTime(vol, t0); g.gain.exponentialRampToValueAtTime(0.0001, t0 + ms / 1000); o.connect(g).connect(a.destination); o.start(t0); o.stop(t0 + ms / 1000 + 0.02); }
  const clamp01 = (x) => Math.max(0, Math.min(1, x));
  const easeOut = (u) => 1 - Math.pow(1 - u, 3), easeBack = (u) => { const c = 1.6; return 1 + (c + 1) * Math.pow(u - 1, 3) + c * Math.pow(u - 1, 2); };
  async function openBox() {
    if (busy || guest || viewOnly) return;
    busy = true; ac(); render();
    let j;
    try { j = await store.openBox(); } catch (e) { busy = false; msg = e.message; render(); return; }
    S = { ...S, ...j };
    const strip = j.strip, stop = j.stop, got = j.op.got, tier = j.op.tier, look = TIER_LOOK[tier] || TIER_LOOK.common;
    const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const ov = document.createElement('div'); ov.className = 'roul'; ov.setAttribute('role', 'dialog'); ov.setAttribute('aria-modal', 'true'); ov.setAttribute('aria-label', '宝箱を開ける');
    ov.innerHTML = `<div class="rl-res" aria-live="polite"></div>` +
      `<div class="rl-win"><div class="rl-strip">${strip.map(([k, n, t]) => `<span class="rl-cell t-${esc(t)}">${img(k, 40)}${n > 1 ? `<b>×${n}</b>` : ''}</span>`).join('')}</div><i class="rl-line"></i></div>` +
      `<div class="rl-chest"><i class="rl-burst"></i><i class="rl-beam"></i><img class="pixel rl-base" src="icons/chest_base.png" alt="" width="128" height="128"><img class="pixel rl-lid" src="icons/chest_lid.png" alt="" width="128" height="128"></div>` +
      `<button type="button" class="btn rl-ok" hidden>受け取る</button>`;
    document.body.append(ov);
    const win = ov.querySelector('.rl-win'), el = ov.querySelector('.rl-strip'), cells = el.children, chest = ov.querySelector('.rl-chest'), lid = chest.querySelector('.rl-lid'), beam = chest.querySelector('.rl-beam'), burst = chest.querySelector('.rl-burst');
    new Image().src = 'icons/chest_lid_open.png'; // 開いたふたを先に読んでおく（入れかえた時にちらつかない）
    const pitch = cells[1].offsetLeft - cells[0].offsetLeft, cw = cells[0].offsetWidth, ww = win.clientWidth;
    const target = stop * pitch + j.offset * cw - ww / 2;
    // 時間割（ms）：宝箱が上がる → ゆれる → ふたがパカッと開く → 中から光 → 帯が宝箱から出る → 流れる（だんだん遅く）
    const T = reduce ? { up: 0, shake: 0, open: 200, out: 250, spin: 1200 } : { up: 500, shake: 700, open: 420, out: 450, spin: 5600 };
    const tOpen = T.up + T.shake, tOut = tOpen + T.open, tSpin = tOut + T.out, tEnd = tSpin + T.spin;
    window.PLAY_ROUL = { target, pitch, cw, ww, stop, got, tier, tEnd }; // 確かめ用
    let lastCell = -1, popped = false;
    const t0 = performance.now();
    win.style.opacity = '0';
    await new Promise((done) => {
      const step = (now) => {
        const t = now - t0;
        // 宝箱：下から上がる → ゆれる（ふたがカタカタ浮く）→ ふたがパカッと開く → 中から光
        const up = T.up ? clamp01(t / T.up) : 1, sh = clamp01((t - T.up) / Math.max(1, T.shake));
        const rot = t < tOpen && t > T.up ? Math.sin(t / 30) * 6 * sh : 0;
        const pop = t >= tOpen ? Math.max(0, 1 - (t - tOpen) / 380) : 0;
        chest.style.transform = `translate3d(0,${(1 - easeBack(up)) * 160}%,0) rotate(${rot}deg) scale(${1 + pop * 0.08})`;
        const lo = clamp01((t - tOpen) / Math.max(1, T.open)); // ふたが開く進み
        if (t < tOpen) {
          // ゆれる間：ふたが少しだけ浮いてはもどる（4px＝1 ドットずつ）
          const rattle = t > T.up && Math.sin(t / 45) > 0.55 ? -4 * Math.ceil(sh * 1.5) : 0;
          lid.style.transform = `translate3d(0,${rattle}px,0)`;
        } else if (lo < 0.3) {
          lid.style.transform = `translate3d(0,${-Math.round(lo / 0.3 * 3) * 4}px,0)`; // 閉じたまま持ち上がる
        } else {
          if (!popped) { popped = true; lid.src = 'icons/chest_lid_open.png'; tone(520, 70, 0.05, 'square'); tone(880, 120, 0.05, 'triangle', 0.05); tone(1320, 160, 0.04, 'triangle', 0.12); }
          const b = (lo - 0.3) / 0.7, k = 1 + Math.sin(Math.min(1, b) * Math.PI) * 0.18 * (1 - b); // 開いた勢いで少しのびて、もどる
          lid.style.transform = `scale(1,${k.toFixed(3)})`;
        }
        // 中からの光：ふたが開いた時に立ち上がり、帯が出たあとは少し落ち着く
        const li = popped ? clamp01((t - tOpen - T.open * 0.3) / 260) : 0;
        beam.style.opacity = String(li * (t > tSpin ? Math.max(0.45, 1 - (t - tSpin) / 1500) : 1));
        beam.style.transform = `scale(${(0.5 + 0.5 * easeOut(li)).toFixed(3)},${easeOut(li).toFixed(3)})`;
        burst.style.opacity = String(t < tOpen ? sh * 0.35 : Math.max(0.35, popped ? Math.max(pop, li * 0.9) : 0.35));
        burst.style.transform = `scale(${t < tOpen ? 0.6 + sh * 0.25 : 0.9 + li * 0.35})`;
        // 帯：宝箱の口から上へのびて出てくる
        const o = clamp01((t - tOut) / Math.max(1, T.out)), oe = easeOut(o);
        win.style.opacity = String(o > 0 ? Math.min(1, o * 2) : 0);
        win.style.transform = `translate3d(0,${(1 - oe) * 70}px,0) scale(${0.12 + 0.88 * oe},${0.3 + 0.7 * oe})`;
        // 流れる：はじめ速く、だんだん遅く（4 乗のゆるめ）
        const u = clamp01((t - tSpin) / T.spin), x = target * (1 - Math.pow(1 - u, 4)) - (o < 1 ? (1 - oe) * 40 : 0);
        el.style.transform = `translate3d(${-x}px,0,0)`;
        const c = Math.floor((x + ww / 2) / pitch);
        if (t >= tSpin && c !== lastCell) { lastCell = c; tone(1650 + (c % 2) * 120, 18, 0.03); }
        if (t < tEnd) requestAnimationFrame(step); else done();
      };
      requestAnimationFrame(step);
    });
    const winCell = cells[stop]; winCell.classList.add('win');
    ov.style.setProperty('--tc', look.color); ov.classList.add('done', 't-' + tier);
    if (tier === 'legend') { ov.classList.add('legend'); [1047, 1319, 1568, 2093].forEach((f, i) => tone(f, 280, 0.06, 'triangle', i * 0.11)); tone(2637, 500, 0.04, 'sine', 0.5); }
    else tone(tier === 'epic' ? 1480 : tier === 'rare' ? 1320 : 990, 160, 0.05, 'triangle');
    ov.querySelector('.rl-res').innerHTML = `<span class="rl-tag">${esc(look.name)}</span><b>${esc(nm(got[0]))}${got[1] > 1 ? ` ×${got[1]}` : ''}</b><small>${S.demo ? '見本なので保存しません。' : '持ち物に入ります（島に届くのは次の毎日の更新）。'}</small>`;
    const ok = ov.querySelector('.rl-ok'); ok.hidden = false; ok.focus();
    ok.onclick = () => { ov.remove(); busy = false; msg = `宝箱から${nm(got[0])}${got[1] > 1 ? ` ×${got[1]}` : ''}が出てきた！`; render(); if (onChange) onChange(); };
  }

  return { refresh, render, get state() { return S; }, openBox, act, setSub(k) { sub = k; render(); } };
}

// 町のチェストの画面（町の画面で「町のチェスト」の札・チェストを押した時）。
//   スマホは全画面、PC は真ん中の大きめのパネル。見出し・閉じる・中身（木材・石・食べ物、今つくっている物、材料など）。
//   「自分の物を入れる」：遊ぶページの「持ち物 → チェストへ」と同じ仕組み（js/play/store.js の shop・shopDo）。
//   住人としてつながっている時（'live'）は受け口の /shop/state・/shop/do（{ t: 'send', items }）に送る。島に入るのは次の毎日の更新。
//   見本（?demo-me=1）はその場だけ（store.js の見本の持ち物。どこにも送らない）。つながっていない人には「入れる」を出さず、遊ぶページへの案内だけ。
import { esc, RES, RES_COLOR } from './common.js';
import { icon } from './icons.js';
import { goalHtml, chestHtml } from './chestview.js';
import { wsName, wsTool, wsItem, invCounts } from './workshop.js';
import { whoami, atName } from './mine.js';

const CSS = `
html.cpanel-open, html.cpanel-open body { overflow: hidden; }
.cpanel { position: fixed; inset: 0; z-index: 1200; display: flex; align-items: center; justify-content: center; background: rgba(20,24,36,.55); }
.cpanel[hidden] { display: none; }
.cpanel .cpn { position: relative; display: flex; flex-direction: column; width: min(780px, 92vw); height: min(760px, 88vh); background: #fffdf6; color: #2a2a2a; border-radius: 18px; box-shadow: 0 12px 40px rgba(0,0,0,.35); overflow: hidden; }
.cpanel .cpn-h { flex: none; display: flex; align-items: center; gap: 12px; padding: 14px 16px 12px 18px; background: #7a4e22; color: #fff6dc; }
.cpanel .cpn-h img { width: 40px; height: 40px; image-rendering: pixelated; flex: none; }
.cpanel .cpn-t { display: flex; flex-direction: column; min-width: 0; }
.cpanel .cpn-t b { font-size: 19px; white-space: nowrap; }
.cpanel .cpn-t small { font-size: 12px; opacity: .85; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.cpanel .cpn-x { margin-left: auto; flex: none; width: 44px; height: 44px; display: grid; place-items: center; border: 0; border-radius: 50%; background: rgba(255,255,255,.16); color: #fff; cursor: pointer; }
.cpanel .cpn-x:focus:not(:focus-visible) { outline: none; }
.cpanel .cpn-b { flex: 1 1 auto; min-height: 0; overflow: auto; padding: 14px 18px 18px; -webkit-overflow-scrolling: touch; }
.cpanel .cpn-b .restot { margin-bottom: 4px; }
.cpanel .cpn-b .chg { font-size: 15px; margin: 16px 0 8px; }
.cpanel .cpn-b .mcslots { grid-template-columns: repeat(auto-fill, minmax(84px, 1fr)); gap: 8px; }
.cpanel .cpn-b .mcslot img { width: 40px; height: 40px; }
.cpanel .cpn-b .mcslot span { font-size: 12px; }
.cpanel .mcslot.got { background: #fff1c8; border-color: #e0a830; box-shadow: 0 0 0 2px #f6c84a; }
.cpanel .cpn-f { flex: none; display: flex; align-items: center; gap: 10px; padding: 12px 18px calc(12px + env(safe-area-inset-bottom, 0px)); border-top: 1px solid #ece4d2; background: #fff; }
.cpanel .cpn-f .btn { min-height: 46px; padding: 0 18px; white-space: nowrap; display: inline-flex; align-items: center; justify-content: center; gap: 8px; font-size: 15px; }
.cpanel .cpn-f .go { margin-left: auto; }
.cpanel .cpn-f .sub { background: #fff; color: #2a2a2a; border: 1px solid #d8d2c6; }
.cpanel .cpn-msg { position: sticky; top: -14px; z-index: 1; box-shadow: 0 2px 6px rgba(0,0,0,.08); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; margin: 0 0 10px; padding: 8px 12px; border-radius: 10px; background: #e2f4e8; color: #2f7a48; font-size: 14px; font-weight: 700; }
.cpanel .cpn-note { margin: 0 0 10px; font-size: 12px; color: #6a6a6a; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.cpanel .cpn-who { display: flex; align-items: center; gap: 8px; margin: 0 0 4px; font-size: 14px; white-space: nowrap; }
.cpanel .pl { list-style: none; margin: 0; padding: 0; display: grid; grid-template-columns: repeat(auto-fill, minmax(320px, 1fr)); gap: 8px; }
.cpanel .pl li { display: flex; align-items: center; gap: 10px; padding: 8px 10px; border: 1px solid #ece4d2; border-radius: 12px; background: #fff; min-width: 0; }
.cpanel .pl li.on { border-color: #f08a24; background: #fff6ec; }
.cpanel .pl img { width: 36px; height: 36px; image-rendering: pixelated; flex: none; }
.cpanel .pl .nm { display: flex; flex-direction: column; min-width: 0; flex: 1 1 auto; }
.cpanel .pl .nm b { font-size: 14px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.cpanel .pl .nm small { font-size: 12px; color: #6a6a6a; white-space: nowrap; }
.cpanel .pl .st { display: flex; align-items: center; gap: 4px; flex: none; }
.cpanel .pl .st button { width: 36px; height: 36px; border-radius: 50%; border: 1px solid #d8d2c6; background: #fff; font: inherit; font-size: 18px; line-height: 1; cursor: pointer; color: #2a2a2a; }
.cpanel .pl .st button:disabled { opacity: .3; cursor: default; }
.cpanel .pl .st output { min-width: 34px; text-align: center; font-weight: 700; font-size: 15px; }
.cpanel .pl .all { width: auto !important; padding: 0 10px; border-radius: 99px !important; font-size: 12px !important; }
@media (max-width: 700px) {
  .cpanel { align-items: stretch; }
  .cpanel .cpn { width: 100%; height: 100%; border-radius: 0; }
  .cpanel .cpn-h { padding-top: calc(12px + env(safe-area-inset-top, 0px)); }
  .cpanel .cpn-b { padding: 12px 14px 16px; }
  .cpanel .cpn-b .mcslots { grid-template-columns: repeat(4, 1fr); }
  .cpanel .pl { grid-template-columns: 1fr; }
  .cpanel .cpn-f { padding-left: 14px; padding-right: 14px; }
  .cpanel .cpn-f .go { flex: 1 1 auto; }
}`;

export function makeChestPanel({ state, config, life = {}, hour = () => 12 }) {
  if (!document.getElementById('cpanel-css')) { const st = document.createElement('style'); st.id = 'cpanel-css'; st.textContent = CSS; document.head.append(st); }
  const el = document.createElement('div'); el.className = 'cpanel'; el.hidden = true;
  el.setAttribute('role', 'dialog'); el.setAttribute('aria-modal', 'true'); el.setAttribute('aria-label', '町のチェスト');
  document.body.append(el);
  const nm = (k) => wsName(config, k);
  const img = (k) => `<img class="pixel" src="icons/${esc(k)}.png" alt="" onerror="this.style.visibility='hidden'">`;

  // だれの持ち物か（遊ぶページと同じ whoami と store）。{ name, store, demo } か、つながっていない時は { none: true }
  let who = null, whoP = null;
  function loadWho() {
    if (!whoP) whoP = (async () => {
      let W = null; try { W = await whoami(); } catch (e) { W = null; }
      const v = W && W.villager;
      if (v && (W.mode === 'live' || W.mode === 'demo')) {
        const { makeStore } = await import('./play/store.js');
        who = { name: atName(v), store: makeStore(W, life[v.key] || {}), demo: W.mode !== 'live' };
      } else who = { none: true };
      return who;
    })();
    return whoP;
  }
  // 見本で入れた分（その場だけ。本番はチェストに入るのが次の毎日の更新なので足さない）
  const demoIn = {};
  function chestStore() {
    const st = { ...(state.store || {}) };
    for (const [it, n] of Object.entries(demoIn)) st[it] = (st[it] || 0) + n;
    return st;
  }
  const totals = () => '<p class="restot">' + ['wood', 'stone', 'food'].map((r) => `<span class="chip"><i class="dot" style="background:${RES_COLOR[r]}"></i>${RES[r]} <b>${state.resources[r]}</b></span>`).join('') + '</p>';
  const chestBody = () => totals() + '<h3 class="chg">今つくっている物</h3>' + goalHtml(state, config, hour()) + chestHtml(chestStore(), config);

  let view = 'chest', pick = {}, msg = '', got = [], S = null, busy = false, sure = false;
  function head(t, sub) {
    return `<div class="cpn-h"><img class="pixel" src="icons/chest_base.png" alt=""><div class="cpn-t"><b>${esc(t)}</b><small>${esc(sub)}</small></div>` +
      `<button type="button" class="cpn-x" data-act="close" aria-label="閉じる" title="閉じる">${icon('x', { size: 22 })}</button></div>`;
  }
  function render() {
    const msgP = msg ? `<p class="cpn-msg" role="status">${esc(msg)}</p>` : '';
    if (view === 'chest') {
      // 入れるボタン：つながっている人（と見本）だけ。つながっていない人には遊ぶページへの案内
      const foot = !who ? '' : who.none
        ? `<a class="btn go" href="play.html">${icon('gamepad-2', { size: 18 })}<span>遊ぶページへ</span></a>`
        : `<button type="button" class="btn go" data-act="put">${icon('package', { size: 18 })}<span>自分の物を入れる</span></button>`;
      el.innerHTML = `<div class="cpn">${head('町のチェスト', '島のみんなで集めた材料')}<div class="cpn-b">${msgP}` +
        (who && who.none ? '<p class="cpn-note">物を入れるのは、遊ぶページで住人としてつないでから</p>' : '') + `${chestBody()}</div>` +
        `<div class="cpn-f"><button type="button" class="btn sub" data-act="close">閉じる</button>${foot}</div></div>`;
      // 入れたばかりの物を光らせる（見本だけ）
      for (const k of got) { const s = el.querySelector(`.mcslot img[src="icons/${k}.png"]`); if (s) s.parentElement.classList.add('got'); }
    } else {
      const counts = invCounts(S ? S.inv : []);
      const list = Object.entries(counts).filter(([k, n]) => n > 0 && wsItem(config, k) && !wsTool(k));
      const total = Object.values(pick).reduce((a, b) => a + b, 0), kinds = Object.values(pick).filter((n) => n > 0).length;
      const left = S && !S.demo ? S.left : null, out = left === 0;
      const label = busy ? '送っています…' : out ? 'きょうの回数はおしまい' : !total ? '入れる物を選んでね' : sure ? '本当に入れる（もどせません）' : `${kinds} 種類 ${total} 個を入れる`;
      el.innerHTML = `<div class="cpn">${head('チェストに入れる', who.name + ' の持ち物')}<div class="cpn-b">${msgP}` +
        `<p class="cpn-note">${who.demo ? '見本です（保存しません）' : `きょう あと ${left ?? 0} 回たのめる`}・入れた物はもどせません</p>` +
        (list.length ? `<ul class="pl">${list.map(([k, n]) => { const p = pick[k] || 0; return `<li class="${p ? 'on' : ''}">${img(k)}<span class="nm"><b>${esc(nm(k))}</b><small>持っている ${n} 個</small></span>` +
          `<span class="st"><button type="button" data-act="minus" data-k="${esc(k)}" aria-label="${esc(nm(k))}を 1 個へらす"${p ? '' : ' disabled'}>−</button><output>${p}</output><button type="button" data-act="plus" data-k="${esc(k)}" aria-label="${esc(nm(k))}を 1 個ふやす"${p < n ? '' : ' disabled'}>＋</button><button type="button" class="all" data-act="all" data-k="${esc(k)}"${p < n ? '' : ' disabled'}>全部</button></span></li>`; }).join('')}</ul>`
          : `<p class="muted">${S ? '入れられる物を持っていません（道具は入れられません）。' : '読みこんでいます…'}</p>`) +
        `</div><div class="cpn-f"><button type="button" class="btn sub" data-act="back">もどる</button><button type="button" class="btn go" data-act="send"${total && !busy && !out ? '' : ' disabled'}>${icon('package', { size: 18 })}<span>${label}</span></button></div></div>`;
    }
  }
  el.addEventListener('click', async (e) => {
    if (e.target === el && !matchMedia('(max-width: 700px)').matches) return close(); // まわりの暗い所
    const b = e.target.closest('[data-act]'); if (!b) return;
    const act = b.dataset.act, k = b.dataset.k;
    if (act === 'close') return close();
    if (busy) return;
    if (act === 'put') {
      await loadWho(); if (!who || who.none) return;
      view = 'put'; pick = {}; msg = ''; got = []; sure = false; S = null; render();
      try { S = await who.store.shop(); } catch (err) { msg = err.message || '持ち物を読みこめませんでした'; view = 'chest'; }
      if (!el.hidden) { render(); el.querySelector('.cpn-b').scrollTop = 0; }
      return;
    }
    if (act === 'back') { view = 'chest'; msg = ''; render(); return; }
    const have = invCounts(S ? S.inv : [])[k] || 0;
    if (act === 'plus') { pick[k] = Math.min(have, (pick[k] || 0) + 1); sure = false; }
    else if (act === 'minus') { pick[k] = Math.max(0, (pick[k] || 0) - 1); sure = false; }
    else if (act === 'all') { pick[k] = have; sure = false; }
    else if (act === 'send') {
      const items = Object.entries(pick).filter(([, n]) => n > 0).slice(0, 12);
      if (!items.length) return;
      if (!sure) { sure = true; msg = ''; render(); return; } // 1 回目は確かめ（もどせないので）
      busy = true; msg = ''; render();
      const total = items.reduce((a, [, n]) => a + n, 0);
      try {
        // 遊ぶページと同じ：本当に入れられるかは受け口（見本は store.js）が工房の決まりで確かめて積む
        S = await who.store.shopDo({ t: 'send', items });
        if (who.demo) { for (const [it, n] of items) demoIn[it] = (demoIn[it] || 0) + n; got = items.map(([it]) => it); }
        msg = who.demo ? `${total} 個を入れました（見本）` : `${total} 個を送りました。次の更新で島へ`; // 1 行に入る長さ
        pick = {}; view = 'chest';
      } catch (err) { msg = err.message || '入れられませんでした'; }
      busy = false; sure = false; render();
      const g0 = el.querySelector('.mcslot.got'); if (g0) g0.scrollIntoView({ block: 'center' }); // 入れた物が見える所まで
      return;
    }
    const sc = el.querySelector('.cpn-b').scrollTop; render(); el.querySelector('.cpn-b').scrollTop = sc;
  });
  const onKey = (e) => { if (e.key === 'Escape' && !el.hidden) close(); };
  addEventListener('keydown', onKey);
  for (const t of ['pointerdown', 'wheel', 'touchstart']) el.addEventListener(t, (e) => e.stopPropagation(), { passive: true });
  function open() { view = 'chest'; msg = ''; got = []; el.hidden = false; document.documentElement.classList.add('cpanel-open'); loadWho().then(() => { if (!el.hidden && view === 'chest') render(); }); render(); el.querySelector('.cpn-x').focus({ preventScroll: true }); }
  function close() { el.hidden = true; document.documentElement.classList.remove('cpanel-open'); }
  return { open, close, get on() { return !el.hidden; } };
}

// ---------- 小屋の画面（小屋の札・小屋の模型を押した時）。チェストの画面と同じ形（スマホは全画面、PC は真ん中の大きめのパネル） ----------
//   data/ にある物だけ：小屋の番号・できた日・建てた人の数・部屋・住んでいる人（顔・名前・Lv・仕事）・中の飾り（data/decor.json。なければ「まだない」）
const HUT_CSS = `
.cpanel .hp-row { display: flex; justify-content: space-between; gap: 10px; padding: 7px 0; border-bottom: 1px solid #f0ece4; font-size: 14px; white-space: nowrap; }
.cpanel .hp-row span { color: #6a6a6a; } .cpanel .hp-row b { overflow: hidden; text-overflow: ellipsis; min-width: 0; }
.cpanel .hp-ppl { list-style: none; margin: 0; padding: 0; display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px; }
.cpanel .hp-ppl li { display: flex; align-items: center; gap: 10px; padding: 8px 10px; border: 1px solid #ece4d2; border-radius: 12px; background: #fff; min-width: 0; }
.cpanel .hp-ppl li.empty { background: #f6f3ec; color: #8a8478; border-style: dashed; }
.cpanel .hp-ppl button { all: unset; display: flex; align-items: center; gap: 10px; min-width: 0; flex: 1 1 auto; cursor: pointer; }
.cpanel .hp-face { width: 44px; height: 44px; flex: none; border-radius: 8px; background: #efe7d6; overflow: hidden; display: grid; place-items: center; }
.cpanel .hp-face canvas { width: 44px; height: 44px; image-rendering: pixelated; }
.cpanel .hp-nm { display: flex; flex-direction: column; min-width: 0; }
.cpanel .hp-nm b { font-size: 14px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.cpanel .hp-nm small { font-size: 12px; color: #6a6a6a; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.cpanel .hp-room { flex: none; font-size: 11px; color: #8a6a3a; background: #fbf1dc; border-radius: 99px; padding: 1px 8px; white-space: nowrap; }
.cpanel .cpn-h .hp-ic { width: 40px; height: 40px; flex: none; display: grid; place-items: center; border-radius: 10px; background: rgba(255,255,255,.16); }
@media (max-width: 700px) { .cpanel .hp-ppl { grid-template-columns: 1fr; } }`;

export function openHutPanel({ label, b, residents = [], life = {}, jobs = {}, faceCanvas, decor = null, rooms = 4, onPerson, onInside }) {
  if (!document.getElementById('cpanel-css')) { const st = document.createElement('style'); st.id = 'cpanel-css'; st.textContent = CSS; document.head.append(st); }
  if (!document.getElementById('hpanel-css')) { const st = document.createElement('style'); st.id = 'hpanel-css'; st.textContent = HUT_CSS; document.head.append(st); }
  document.querySelector('.cpanel.hpanel')?.remove();
  const el = document.createElement('div'); el.className = 'cpanel hpanel';
  el.setAttribute('role', 'dialog'); el.setAttribute('aria-modal', 'true'); el.setAttribute('aria-label', label);
  const people = residents.slice(0, rooms);
  const decoN = (v) => { const d = decor && !Array.isArray(decor) ? decor[v.key] : null; return Array.isArray(d) ? d.length : d && typeof d === 'object' ? Object.keys(d.items || d).length : 0; };
  const deco = people.map((v) => [v, decoN(v)]).filter(([, n]) => n > 0);
  const nB = (b.builders || []).length;
  el.innerHTML = `<div class="cpn"><div class="cpn-h"><span class="hp-ic">${icon('house', { size: 24 })}</span><div class="cpn-t"><b>${esc(label)}</b><small>${b.day ? `${b.day} 日目にできた・` : ''}${rooms} 部屋（1 人 1 部屋）</small></div>` +
    `<button type="button" class="cpn-x" data-act="close" aria-label="閉じる" title="閉じる">${icon('x', { size: 22 })}</button></div>` +
    `<div class="cpn-b"><h3 class="chg">住んでいる人（${people.length} / ${rooms} 人）</h3><ul class="hp-ppl">` +
    Array.from({ length: rooms }, (_, i) => {
      const v = people[i];
      if (!v) return `<li class="empty"><span class="hp-face">${icon('door-open', { size: 20 })}</span><span class="hp-nm"><b>あき部屋</b><small>まだだれも住んでいない</small></span><span class="hp-room">${i + 1} 号室</span></li>`;
      const L = life[v.key] || {};
      return `<li><button type="button" data-act="person" data-i="${i}" aria-label="${esc(v.display || '村人')}のカードを開く"><span class="hp-face" data-face="${i}"></span><span class="hp-nm"><b>${esc(v.display || v.name || '村人')}</b><small>Lv${L.level || 1}${L.job && jobs[L.job] ? '・' + esc(jobs[L.job].replace(/（.*）/, '')) : ''}</small></span></button><span class="hp-room">${i + 1} 号室</span></li>`;
    }).join('') + '</ul>' +
    `<h3 class="chg">小屋のこと</h3>` +
    `<div class="hp-row"><span>小屋の番号</span><b>${esc(label)}</b></div>` +
    (b.day ? `<div class="hp-row"><span>できた日</span><b>${b.day} 日目</b></div>` : '') +
    (nB ? `<div class="hp-row"><span>建てた人</span><b>${nB} 人</b></div>` : '') +
    `<div class="hp-row"><span>部屋</span><b>${rooms} 部屋・あき ${Math.max(0, rooms - people.length)}</b></div>` +
    `<h3 class="chg">中の飾り</h3>` + (deco.length ? deco.map(([v, n]) => `<div class="hp-row"><span>${esc(v.display || '村人')}</span><b>${n} 個</b></div>`).join('') : '<p class="muted" style="margin:0">飾りはまだありません。</p>') +
    `</div><div class="cpn-f"><button type="button" class="btn sub" data-act="close">閉じる</button><button type="button" class="btn go" data-act="inside">${icon('door-open', { size: 18 })}<span>小屋の中を見る</span></button></div></div>`;
  document.body.append(el); document.documentElement.classList.add('cpanel-open');
  // 顔（スキンの顔）
  if (faceCanvas) people.forEach((v, i) => { faceCanvas(v, 44).then((c) => { const s = el.querySelector(`[data-face="${i}"]`); if (s && c) s.append(c); }).catch(() => {}); });
  const close = () => { el.remove(); document.documentElement.classList.remove('cpanel-open'); removeEventListener('keydown', onKey); };
  const onKey = (e) => { if (e.key === 'Escape') close(); };
  addEventListener('keydown', onKey);
  for (const t of ['pointerdown', 'wheel', 'touchstart']) el.addEventListener(t, (e) => e.stopPropagation(), { passive: true });
  el.addEventListener('click', (e) => {
    if (e.target === el && !matchMedia('(max-width: 700px)').matches) return close();
    const a = e.target.closest('[data-act]'); if (!a) return;
    if (a.dataset.act === 'close') close();
    else if (a.dataset.act === 'person') { const v = people[+a.dataset.i]; close(); if (onPerson) onPerson(v); }
    else if (a.dataset.act === 'inside') { close(); if (onInside) onInside(); }
  });
  el.querySelector('.cpn-x').focus({ preventScroll: true });
  return { close };
}

// 小屋の画面と同じ形のパネル（見出し・中身・下のボタン）。集会所・博物館で使う。
//   body：中身の HTML、foot：下の右のボタンの HTML（data-act を付けると acts[act] を呼ぶ）
function openPanel({ label, sub = '', ic = 'house', body = '', foot = '', acts = {} }) {
  if (!document.getElementById('cpanel-css')) { const st = document.createElement('style'); st.id = 'cpanel-css'; st.textContent = CSS; document.head.append(st); }
  if (!document.getElementById('hpanel-css')) { const st = document.createElement('style'); st.id = 'hpanel-css'; st.textContent = HUT_CSS; document.head.append(st); }
  document.querySelector('.cpanel.hpanel')?.remove();
  const el = document.createElement('div'); el.className = 'cpanel hpanel';
  el.setAttribute('role', 'dialog'); el.setAttribute('aria-modal', 'true'); el.setAttribute('aria-label', label);
  el.innerHTML = `<div class="cpn"><div class="cpn-h"><span class="hp-ic">${icon(ic, { size: 24 })}</span><div class="cpn-t"><b>${esc(label)}</b><small>${esc(sub)}</small></div>` +
    `<button type="button" class="cpn-x" data-act="close" aria-label="閉じる" title="閉じる">${icon('x', { size: 22 })}</button></div>` +
    `<div class="cpn-b">${body}</div><div class="cpn-f"><button type="button" class="btn sub" data-act="close">閉じる</button>${foot}</div></div>`;
  document.body.append(el); document.documentElement.classList.add('cpanel-open');
  const close = () => { el.remove(); document.documentElement.classList.remove('cpanel-open'); removeEventListener('keydown', onKey); };
  const onKey = (e) => { if (e.key === 'Escape') close(); };
  addEventListener('keydown', onKey);
  for (const t of ['pointerdown', 'wheel', 'touchstart']) el.addEventListener(t, (e) => e.stopPropagation(), { passive: true });
  el.addEventListener('click', (e) => {
    if (e.target === el && !matchMedia('(max-width: 700px)').matches) return close();
    const a = e.target.closest('[data-act]'); if (!a) return;
    if (a.dataset.act === 'close') close();
    else if (acts[a.dataset.act]) acts[a.dataset.act]({ close, el });
  });
  el.querySelector('.cpn-x').focus({ preventScroll: true });
  return { close, el, body: el.querySelector('.cpn-b') };
}

// 博物館の画面（町の画面で博物館の建物を押した時）：展示の数と、持ち物からそのまま寄贈（js/play/donate.js と同じ。送り先は受け口の /play/donate）。
//   住人としてつながっている人（と見本 ?demo-me=1）だけ寄贈できる。つながっていない人は「寄贈する」を押すと、その場でつなぎ方を出す
export function openMuseumPanel({ label, b, config, museum, life = {} }) {
  const p = openPanel({ label, sub: (b.day ? `${b.day} 日目にできた・` : '') + '持ち物から寄贈できる', ic: 'landmark', body: '<p class="muted">読みこんでいます…</p>' });
  (async () => {
    let W = null; try { W = await whoami(); } catch (e) { W = null; }
    const v = W && W.villager, on = v && (W.mode === 'live' || W.mode === 'demo');
    const [{ makeDonate }, store] = await Promise.all([import('./play/donate.js'), on ? import('./play/store.js').then(({ makeStore }) => makeStore(W, life[v.key] || {})) : null]);
    if (!p.el.isConnected) return;
    makeDonate({ root: p.body, store, config, museum, guest: !on, mode: W && W.mode }).render(); // つながっていない人は、寄贈するを押すとその場でつなぎ方（別のページへは飛ばさない）
  })();
  return p;
}

// 集会所の画面（町の画面で集会所＝舞台の建物・東屋を押した時）：何の建物か・できた日・できること、「舞台の中を見る」
export function openHallPanel({ label, b, desc = [], onInside }) {
  const nB = (b.builders || []).length;
  const body = `<h3 class="chg">集会所のこと</h3>` +
    `<div class="hp-row"><span>形</span><b>舞台＋東屋（投票で A）</b></div>` +
    `<div class="hp-row"><span>左の建物</span><b>みんなの舞台</b></div>` +
    `<div class="hp-row"><span>右の建物</span><b>みんなの広場（たき火）</b></div>` +
    (b.day ? `<div class="hp-row"><span>できた日</span><b>${b.day} 日目</b></div>` : '') +
    (nB ? `<div class="hp-row"><span>建てた人</span><b>${nB} 人</b></div>` : '') +
    (desc.length ? `<h3 class="chg">できること</h3><ul class="bdesc">${desc.map((l) => `<li>${esc(l)}</li>`).join('')}</ul>` : '');
  return openPanel({ label, sub: (b.day ? `${b.day} 日目にできた・` : '') + '舞台＋東屋', ic: 'users', body,
    foot: `<button type="button" class="btn go" data-act="inside">${icon('door-open', { size: 18 })}<span>舞台の中を見る</span></button>`,
    acts: { inside: ({ close }) => { close(); if (onInside) onInside(); } } });
}

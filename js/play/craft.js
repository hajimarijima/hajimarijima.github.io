// 町の作業台（テスト中）：道具（釣りざお・斧・つるはし・シャベル・くわ・剣）を作る・ランクを上げる。作業台＝道具、鍛冶場＝装備（鍛冶場はまだない）。
//   決まりは js/workshop.js と config.crafting（レシピ・ランクごとの とれる数 drop・たたく回数 hits・長もち durability）。
//   ランクは 木 → 石 → 鉄 → ダイヤ（金は「早いがすぐこわれる」わき道なので、上げる先には出さない。金を持っている人は次がダイヤ）。
//   1 つ選んで「作る」/「ランクを上げる」（btn：画面の下の行のボタン）を押すと、遊ぶページの「作る」と同じ頼み（store.shopDo の craft）を受け口に積む。
//   本当に持ち物が動くのは毎日の更新（tools/workshop.js）。前の道具は島のチェストへ。良い道具ほど、村人の仕事でとれる数が少し増える（tools/sim.js の drop）。
//   つながっていない人（guest）：ボタンを押すと、その場でつなぎ方（博物館の寄贈と同じ）。
import { esc } from '../common.js';
import { icon } from '../icons.js';
import { wsTool, wsName, invCounts, craftUse, recipeLock, applyOp, wsCfg } from '../workshop.js';
import { whoami } from '../mine.js';

export const WB_KINDS = ['fishing_rod', 'axe', 'pickaxe', 'shovel', 'hoe', 'sword'];
export const WB_KIND_NAME = { fishing_rod: '釣りざお', axe: '斧', pickaxe: 'つるはし', shovel: 'シャベル', hoe: 'くわ', sword: '剣' };
export const WB_KIND_FX = { fishing_rod: '釣り', axe: '木こり', pickaxe: '石・鉱石ほり', shovel: '土ほり', hoe: '畑', sword: '見まわり' };
export const WB_RANK = ['hand', 'wood', 'stone', 'iron', 'diamond'];
const rankOf = (tier) => (tier === 'gold' ? WB_RANK.indexOf('iron') : WB_RANK.indexOf(tier));

// 道具ごとの行：今持っている道具（なければ素手）と、次のランクのレシピ。[{ kind, cur, tier, next, from, fx, nfx }]
export function workbenchRows(config, inv) {
  const C = (config && config.crafting) || {}, R = C.recipes || {}, T = C.tiers || {};
  return WB_KINDS.map((kind) => {
    const cur = (inv || []).find((s) => s && wsTool(s.item) && wsTool(s.item).kind === kind) || null;
    const tier = cur ? wsTool(cur.item).tier : 'hand';
    const ks = Object.keys(R).filter((k) => R[k].tool === kind && WB_RANK.includes(R[k].tier)).sort((a, b) => rankOf(R[a].tier) - rankOf(R[b].tier));
    const next = ks.find((k) => rankOf(R[k].tier) > rankOf(tier)) || null;
    return { kind, cur, tier, next, from: next ? R[next].from : null, fx: T[tier] || null, nfx: next ? T[R[next].tier] || null : null };
  }).filter((r) => r.cur || r.next);
}
// ランクの効きめ（とれる数・たたく回数・長もち）を短く
//   （スマホ幅で 1 行に入るように、長もちの回数は出さない）
export const fxText = (t) => (t ? `とれる数 ×${t.drop}・${t.hits} 回でとれる` : '');

const CSS = `
.wb-list { list-style: none; margin: 6px 0; padding: 0; display: grid; gap: 8px; }
.wb-row { display: grid; grid-template-columns: auto 1fr auto; gap: 10px; align-items: center; padding: 8px 10px; border: 2px solid #eadfca; border-radius: 14px; background: #fffaf0; cursor: pointer; }
.wb-row.on { border-color: #f08a24; background: #fff3e2; box-shadow: 0 0 0 2px #f6b25a inset; }
.wb-row.max { cursor: default; opacity: .75; }
.wb-ic { display: inline-flex; align-items: center; gap: 2px; white-space: nowrap; }
.wb-ic .wb-ar { color: #b09a74; }
.wb-ic .wb-none { width: 28px; height: 28px; border-radius: 8px; background: #efe6d4; display: inline-grid; place-items: center; color: #a8977a; font-size: 11px; }
.wb-nm { min-width: 0; display: grid; gap: 2px; }
.wb-nm b, .wb-nm small, .wb-mats { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.wb-nm small { font-size: 12px; color: #8a7a62; }
.wb-mats { display: flex; gap: 6px; font-size: 12px; }
.wb-mat { display: inline-flex; align-items: center; gap: 2px; color: #b4532a; }
.wb-mat.ok { color: #3f7a3a; }
.wb-row .wb-ck { width: 26px; height: 26px; border-radius: 50%; border: 2px solid #d8d2c6; background: #fff; display: grid; place-items: center; color: #fff; }
.wb-row.on .wb-ck { border-color: #f08a24; background: #f08a24; }
p.wb-left { font-size: 14px; white-space: nowrap; margin: 2px 0 6px; }
.wb-why { font-size: 13px; color: #b4532a; margin: 4px 0; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.wb-msg { font-size: 14px; color: #3f7a3a; margin: 4px 0; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.wb-join { margin: 8px 0; padding: 8px 12px; border-radius: 12px; background: #eaf6ec; }
.wb-join p { margin: 2px 0; white-space: nowrap; }
.wb-join .wb-jmsg { font-size: 13px; color: #2f6a2c; font-weight: 700; }
.wb-join .wb-jnote { font-size: 12px; }
.btn.wb-btn:disabled { opacity: .45; }
.btn.wb-btn { white-space: nowrap; display: inline-flex; align-items: center; justify-content: center; gap: 6px; }`;

// L：自分の村人の記録（熟練度のバッジ・Lv。レシピが開いているか recipeLock で見る）
export function makeWorkbench({ root, store, config, guest, mode, btn = null, L = {} }) {
  if (!document.getElementById('wb-css')) { const st = document.createElement('style'); st.id = 'wb-css'; st.textContent = CSS; document.head.append(st); }
  const CC = config.crafting || {}, T = CC.tiers || {};
  const nm = (k) => wsName(config, k);
  const img = (k, s = 28) => `<img class="pixel" src="icons/${esc(k)}.png" alt="" width="${s}" height="${s}" onerror="this.style.visibility='hidden'">`;
  const S = { busy: '', err: '', msg: '', sel: '', guestAsk: false, shop: null, left: 0 };
  const tryOp = (op) => { if (!S.shop) return { ok: false, why: '読みこみ中' }; const X = { ...L, inv: (S.shop.inv || []).map((s) => (s ? { ...s } : null)), slots: S.shop.slots, kit: S.shop.kit || null }; return applyOp(config, X, op, null); };
  const rows = () => workbenchRows(config, (S.shop && S.shop.inv) || []);
  const selRow = () => rows().find((r) => r.next && r.next === S.sel) || null;
  const setBtn = () => {
    if (!btn) return;
    const r = selRow(), up = !!(r && r.cur);
    btn.disabled = !guest && (!r || !!S.busy || !S.left || !tryOp({ t: 'craft', recipe: r.next }).ok);
    btn.innerHTML = `${icon('hammer', { size: 18 })}<span>${S.busy ? '送っています' : up ? 'ランクを上げる' : '作る'}</span>`;
  };
  if (btn) { btn.classList.add('wb-btn'); btn.addEventListener('click', () => { if (guest) { S.guestAsk = true; render(); } else if (selRow()) go(S.sel); }); }

  function rowHtml(r) {
    const tn = (t) => (T[t] || {}).name || t;
    if (!r.next) {
      return `<li class="wb-row max" aria-disabled="true"><span class="wb-ic">${img(r.cur.item)}</span><span class="wb-nm"><b>${esc(WB_KIND_NAME[r.kind])}・${esc(tn(r.tier))}（いちばん上）</b><small>${esc(fxText(r.fx))}</small></span><span></span></li>`;
    }
    const c = invCounts((S.shop && S.shop.inv) || []), lock = recipeLock(config, r.next, L), p = craftUse(c, { from: r.from }, CC);
    const mats = Object.entries(r.from).map(([k, n]) => { const ok = (k === 'planks' || k === 'stick') ? p.ok || !(p.missing || {}).log : (c[k] || 0) >= n; return `<span class="wb-mat${ok ? ' ok' : ''}">${img(k, 16)}${esc(nm(k))} ${n}</span>`; }).join('');
    const on = S.sel === r.next;
    return `<li class="wb-row${on ? ' on' : ''}" role="option" aria-selected="${on}" tabindex="0" data-rc="${esc(r.next)}">` +
      `<span class="wb-ic">${r.cur ? img(r.cur.item) : '<i class="wb-none">素手</i>'}<i class="wb-ar">${icon('chevron-right', { size: 14 })}</i>${img(r.next)}</span>` +
      `<span class="wb-nm"><b>${esc(WB_KIND_NAME[r.kind])}・${esc(tn(r.tier))} → ${esc(tn(wsTool(r.next).tier))}</b><small>${esc(fxText(r.nfx))}</small><span class="wb-mats">${lock ? `<span class="wb-mat">${esc(lock.text)}</span>` : mats}</span></span>` +
      `<span class="wb-ck">${on ? icon('check', { size: 16 }) : ''}</span></li>`;
  }

  async function render() {
    if (guest) {
      const jw = esc(config.joinWord || '住みたい');
      root.innerHTML = `<p class="wb-left">道具のランクを上げると、とれる数が増える</p>` +
        `<ul class="wb-list">${WB_KINDS.map((k) => `<li class="wb-row max"><span class="wb-ic">${img('wood_' + k)}</span><span class="wb-nm"><b>${esc(WB_KIND_NAME[k])}</b><small>${esc(WB_KIND_FX[k])}</small></span><span></span></li>`).join('')}</ul>` +
        (S.guestAsk ? `<div class="wb-join" role="status"><p class="wb-jmsg">DM で「${jw}」と送ると専用リンクが届きます</p><p class="wb-jnote muted">リンクを開くと、ここで道具を作れます</p></div>` : '');
      setBtn(); return;
    }
    try { S.shop = await store.shop(); } catch (e) { root.innerHTML = `<p class="err">${esc(e.message || '読みこめませんでした')}</p>`; S.shop = null; S.left = 0; setBtn(); return; }
    S.left = S.shop.left ?? wsCfg(config).perDay;
    const list = rows();
    if (S.sel && !list.some((r) => r.next === S.sel)) S.sel = '';
    let h = `<p class="wb-left">きょうあと <b>${S.left}</b> 回・1 つ選んで押す</p>`;
    h += `<ul class="wb-list" role="listbox" aria-label="作る道具">${list.map(rowHtml).join('')}</ul>`;
    const r = selRow();
    if (r && !S.busy) { const t = tryOp({ t: 'craft', recipe: r.next }); if (!t.ok) h += `<p class="wb-why">${esc(t.why)}</p>`; }
    if (S.err) h += `<p class="wb-why">${esc(S.err)}</p>`;
    if (S.msg) h += `<p class="wb-msg" role="status">${esc(S.msg)}</p>`;
    h += `<p class="muted wb-note" style="font-size:12px;white-space:nowrap">前の道具は島のチェストへ・夜 0 時の更新で届く${mode === 'demo' ? '（見本）' : ''}</p>`;
    root.innerHTML = h;
    root.querySelectorAll('.wb-row[data-rc]').forEach((li) => {
      const pick = () => { if (S.busy) return; S.sel = S.sel === li.dataset.rc ? '' : li.dataset.rc; S.msg = ''; S.err = ''; render(); };
      li.addEventListener('click', pick); li.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pick(); } });
    });
    setBtn();
  }
  async function go(recipe) {
    if (S.busy) return;
    const up = !!(selRow() || {}).cur;
    S.busy = recipe; S.err = ''; S.msg = ''; setBtn();
    try { await store.shopDo({ t: 'craft', recipe }); S.msg = `${nm(recipe)}を${up ? 'ランクアップ' : '作りました'}`.replace('ランクアップ', 'ランクアップしました'); S.sel = ''; }
    catch (e) { S.err = e.message || 'うまく送れませんでした'; }
    S.busy = ''; render();
  }
  return { render, state: S, go };
}

// だれの持ち物で作るか（遊ぶページと同じ whoami と store）を決めて、root に作業台の欄を出す。btn：「作る」のボタン
export async function mountWorkbench({ root, config, life = {}, btn }) {
  let W = null; try { W = await whoami(); } catch (e) { W = null; }
  const v = W && W.villager, on = !!(v && (W.mode === 'live' || W.mode === 'demo'));
  const L = (on && life[v.key]) || {};
  const store = on ? (await import('./store.js')).makeStore(W, L) : null;
  const ui = makeWorkbench({ root, store, config, guest: !on, mode: W && W.mode, btn, L });
  await ui.render();
  return ui;
}

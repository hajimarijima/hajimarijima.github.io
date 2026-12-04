// 遊ぶ（play.html）の「畑」（テスト。config.farming.garden.on の時だけタブを出す）：島の野菜畑の 6 つの区画と、博物館の横の直売所。
//   区画の段階（種・芽・育つ・実った）は、まいた日から何日たったか（js/workshop.js の vegStage）。画面は計算して見せるだけ。
//   水やりはだれでも（1 日 1 回・区画ごと）。耕す・種をまく・収穫は「畑の係」が自分の区画だけ。
//   押した操作は下の「やること」にためて、「まとめて送る」で 1 回だけ受け口へ送る（KV の書き込みは 1 回。js/play/store.js の farmDo）。
//   直売所：持ち物の野菜を島コインにかえる（工房の 'sell'。毎日の更新で本当の持ち物から引く）。
import { esc } from '../common.js';
import { icon } from '../icons.js';
import { gardenCfg, gardenRun, vegStage, sellPrice, countOf, VEG_STAGE_NAME, GARDEN_OP_NAME, SEASON_NAME, seasonOf, vegDays } from '../workshop.js';

export function makeFarm({ root, store, config, meKey, guest, mode, villagers = [] }) {
  const GC = gardenCfg(config), items = config.items || {};
  const nm = (it) => (items[it] || {}).name || it;
  const who = (k) => { const v = villagers.find((x) => x.key === k); return v ? v.display || k : k; };
  const S = { view: null, queue: [], err: '', msg: '', busy: false, inv: null, sell: {}, pick: {} };
  const crops = Object.keys(GC.crops || {});

  async function load() {
    try { S.view = await store.farm(); } catch (e) { S.err = e.message || '読めませんでした'; }
    if (!guest) { try { const s = await store.shop(); S.inv = s.inv || []; } catch (e) { S.inv = null; } }
  }
  // ためた操作を当てたあとの区画（送る前の見え方）
  function preview() {
    const V = S.view; if (!V) return { ok: false, plots: [] };
    if (!S.queue.length) return { ok: true, plots: V.plots };
    return gardenRun(config, V.plots, V.today, S.queue, meKey, { done: V.done.length });
  }
  function canDo(plot, today, st) {
    const out = [], mine = V0().staff && (!plot.owner || plot.owner === meKey);
    if (['seed', 'sprout', 'grow'].includes(st.st) && !(plot.wet || []).includes(today)) out.push('water');
    if (mine && st.st === 'grass') out.push('till');
    if (mine && st.st === 'tilled') out.push('sow');
    if (mine && st.st === 'ripe') out.push('harvest');
    return out;
  }
  const V0 = () => S.view || {};
  const stageBar = (st) => { if (!['seed', 'sprout', 'grow'].includes(st.st)) return ''; const k = Math.min(1, st.age / Math.max(1, st.need)); return `<span class="fm-bar" title="実るまで"><i style="width:${Math.round(k * 100)}%"></i></span><span class="fm-days">あと ${Math.max(1, st.need - st.age)} 日</span>`; };

  async function render() {
    if (!S.view && !S.err) await load();
    const V = S.view;
    let h = `<h2>${icon('sprout', { size: 20 })}<span>${esc(GC.name || '野菜畑')}</span></h2>`;
    if (!V) { root.innerHTML = h + `<p class="err">${esc(S.err || '読めませんでした')}</p>`; return; }
    const season = seasonOf(V.date);
    h += `<p class="muted fm-lead">${esc(SEASON_NAME[season])}の畑。水やりはだれでも 1 日 1 回、耕す・種まき・収穫は${esc(GC.role || '畑の係')}の人</p>`;
    const pv = preview(), plots = pv.ok ? pv.plots : V.plots;
    h += '<div class="fm-grid">' + plots.map((p, i) => {
      const st = vegStage(config, p, V.today), crop = p.crop, acts = guest ? [] : canDo(p, V.today, st);
      const pick = S.pick[i] || crops[0];
      const img = crop ? `<img class="pixel" src="icons/${esc(crop)}.png" alt="" width="28" height="28">` : `<span class="fm-soil" aria-hidden="true"></span>`;
      const wet = (p.wet || []).includes(V.today);
      return `<div class="fm-plot st-${st.st}${wet ? ' wet' : ''}"><div class="fm-top">${img}<div class="fm-t"><b>${crop ? esc(nm(crop)) : '空き'}</b><span>${esc(VEG_STAGE_NAME[st.st] || st.st)}${wet ? '・水やり済み' : ''}</span></div></div>` +
        `<div class="fm-prog">${stageBar(st)}</div>` +
        (p.owner ? `<p class="fm-own">${esc(who(p.owner))}の区画</p>` : '') +
        (acts.length ? `<div class="fm-acts">` + acts.map((a) => a === 'sow'
          ? `<span class="fm-sow"><select class="fm-crop" data-i="${i}" aria-label="まく野菜">${crops.map((c) => `<option value="${esc(c)}"${c === pick ? ' selected' : ''}>${esc(nm(c))}（${vegDays(config, c, season)}日）</option>`).join('')}</select><button type="button" class="btn sub fm-a" data-i="${i}" data-id="${esc(p.id)}" data-t="sow">まく</button></span>`
          : `<button type="button" class="btn sub fm-a" data-i="${i}" data-id="${esc(p.id)}" data-t="${a}">${esc(GARDEN_OP_NAME[a])}</button>`).join('') + '</div>' : '') + '</div>';
    }).join('') + '</div>';
    // やること（まとめて送る）
    if (!guest) {
      const left = V.left - S.queue.length;
      h += `<div class="fm-queue"><p class="fm-qh"><b>やること</b><span class="muted">きょうあと ${Math.max(0, left)} 回</span></p>` +
        (S.queue.length ? `<div class="fm-qlist">${S.queue.map((o, n) => { const pi = V.plots.findIndex((q) => q.id === o.plot), cr = o.crop || (V.plots[pi] || {}).crop; return `<span class="tag">${esc(GARDEN_OP_NAME[o.t])}・${cr ? esc(nm(cr)) : `区画 ${pi + 1}`}<button type="button" class="fm-x" data-n="${n}" aria-label="とりけす">×</button></span>`; }).join('')}</div>` : '<p class="muted">区画のボタンを押すと、ここにたまります</p>') +
        (!pv.ok && S.queue.length ? `<p class="err">${esc(pv.why || 'できない操作があります')}</p>` : '') +
        `<button type="button" class="btn fm-send"${!S.queue.length || !pv.ok || S.busy ? ' disabled' : ''}>${icon('send', { size: 18 })}<span>まとめて送る</span></button></div>`;
    } else h += '<p class="muted">つながると、水やりや直売所ができます</p>';
    if (S.msg) h += `<p class="fm-msg">${esc(S.msg)}</p>`;
    if (S.err && V) h += `<p class="err">${esc(S.err)}</p>`;
    // 直売所
    h += `<div class="fm-stand"><h3>直売所<span class="muted">博物館の横</span></h3>`;
    const sellable = (S.inv ? crops.filter((c) => countOf(S.inv, c) > 0 && sellPrice(config, c) > 0) : []);
    h += sellable.length ? sellable.map((c) => {
      const have = countOf(S.inv, c), n = Math.min(have, S.sell[c] || 1);
      return `<div class="fm-srow"><img class="pixel" src="icons/${esc(c)}.png" alt="" width="24" height="24"><span class="fm-sn">${esc(nm(c))}<small>×${have}</small></span><span class="fm-sp">1 つ ${sellPrice(config, c)} 枚</span>` +
        `<span class="fm-step"><button type="button" class="fm-m" data-c="${esc(c)}" data-d="-1" aria-label="へらす">−</button><b>${n}</b><button type="button" class="fm-m" data-c="${esc(c)}" data-d="1" aria-label="ふやす">＋</button></span>` +
        `<button type="button" class="btn sub fm-sell" data-c="${esc(c)}"${S.busy ? ' disabled' : ''}>売る</button></div>`;
    }).join('') : `<p class="muted">${guest ? '' : '売れる野菜はまだ持っていません。'}収穫した野菜を島コインにかえられます</p>`;
    h += '</div>';
    root.innerHTML = h;
    bind();
  }
  function bind() {
    root.querySelectorAll('.fm-crop').forEach((s) => s.addEventListener('change', () => { S.pick[+s.dataset.i] = s.value; }));
    root.querySelectorAll('.fm-a').forEach((b) => b.addEventListener('click', () => {
      const i = +b.dataset.i, t = b.dataset.t, op = { t, plot: b.dataset.id };
      if (t === 'sow') op.crop = S.pick[i] || crops[0];
      if (S.queue.some((o) => o.plot === op.plot && o.t === t)) return;
      S.queue.push(op); S.msg = ''; S.err = '';
      if (!preview().ok) { S.err = preview().why || 'できません'; S.queue.pop(); }
      render();
    }));
    root.querySelectorAll('.fm-x').forEach((b) => b.addEventListener('click', () => { S.queue.splice(+b.dataset.n, 1); S.err = ''; render(); }));
    root.querySelector('.fm-send')?.addEventListener('click', send);
    root.querySelectorAll('.fm-m').forEach((b) => b.addEventListener('click', () => { const c = b.dataset.c, have = countOf(S.inv || [], c); S.sell[c] = Math.max(1, Math.min(have, (S.sell[c] || 1) + +b.dataset.d)); render(); }));
    root.querySelectorAll('.fm-sell').forEach((b) => b.addEventListener('click', () => sell(b.dataset.c)));
  }
  async function send() {
    if (S.busy || !S.queue.length) return;
    S.busy = true; S.err = ''; S.msg = ''; render();
    try {
      const r = await store.farmDo(S.queue.slice());
      S.view = r; S.queue = [];
      const g = (r.gains || []).map(([it, n]) => `${nm(it)} ${n}`).join('・');
      S.msg = g ? `収穫した${g}を持ち物に入れました（毎日の更新で入ります）` : '送りました';
      if (g && !guest) { try { const s = await store.shop(); S.inv = s.inv || S.inv; } catch (e) { /* なくてもよい */ } }
    } catch (e) { S.err = e.message || 'うまく送れませんでした'; }
    S.busy = false; render();
  }
  async function sell(c) {
    if (S.busy) return;
    const n = Math.min(countOf(S.inv || [], c), S.sell[c] || 1);
    S.busy = true; S.err = ''; S.msg = ''; render();
    try { const r = await store.shopDo({ t: 'sell', items: [[c, n]] }); S.inv = r.inv || S.inv; S.msg = `${nm(c)} ${n} つを売りました（島コイン ${sellPrice(config, c) * n} 枚）`; S.sell[c] = 1; }
    catch (e) { S.err = e.message || '売れませんでした'; }
    S.busy = false; render();
  }
  return { render, state: S, refresh: async () => { S.view = null; await render(); } };
}

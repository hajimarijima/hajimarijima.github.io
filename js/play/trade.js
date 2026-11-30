// 遊ぶ（play.html）の「トレード」：掲示板に「出す物 → ほしい物」を出す・受ける・取り下げる。相手を指名することもできる。
//   出した物（受ける人はほしい物）は、押した時から島があずかる（持ち物から減って見える。二重に使えない）。
//   本当に入れかわるのは次の夜 0 時の更新（tools/market.js）。同じ募集に 2 人来たら、押した時刻が早い人。
//   決まりは js/workshop.js の「トレード」（受け口の /play/trade と同じ）。掲示板は data/market.json（毎朝の更新が書く）。
//   島コイン（coin）は、品と数の作りでは物と同じに扱える。今はだれも持っていないので、えらぶ欄には出さない。
import { esc } from '../common.js';
import { icon } from '../icons.js';
import { mkCfg, mkItemOk, mkName, invCounts, wsTool, MK_COIN } from '../workshop.js';

export function makeTrade({ root, store, config, market, villagers, me, day, guest, mode }) {
  const K = mkCfg(config), items = config.items || {};
  const names = new Map((villagers || []).map((v) => [v.key, v.display]));
  const nameOf = (k) => names.get(k) || '村人';
  // 見本（?demo-me=1）で掲示板が空の時は、見本の募集を並べる（この端末の中だけ）
  if (mode === 'demo' && !(market && market.posts && market.posts.length)) {
    const o = (villagers || []).filter((x) => !me || x.key !== me.key).slice(0, 3).map((x) => x.key);
    if (o.length >= 2) market = { posts: [
      { id: 'demoA1', by: o[0], to: me ? me.key : null, give: [['iron', 4]], want: [['fish_aji', 3]], day, until: day + 2 },
      { id: 'demoA2', by: o[1], to: null, give: [['diamond', 1]], want: [['gold', 3], ['log', 10]], day, until: day + 3 },
      { id: 'demoA3', by: o[o.length - 1], to: o[0], give: [['berry', 9]], want: [['cobble', 12]], day, until: day + 1 },
    ] };
  }
  const board = () => (market && Array.isArray(market.posts) ? market.posts : []);
  const S = { shop: null, give: [['', 1]], want: [['', 1]], pick: false, to: null, q: '', msg: '', err: '', busy: false };
  const img = (it) => (it === MK_COIN ? icon('gem', { size: 18 }) : `<img class="pixel" src="icons/${esc(it)}.png" alt="" width="18" height="18">`);
  const tag = ([it, n]) => `<span class="tag tr-tag" title="${esc(mkName(config, it))}">${img(it)}<span class="tr-tn">${esc(mkName(config, it))}</span>${n > 1 ? `<b>×${n}</b>` : ''}</span>`;
  const tags = (l) => `<span class="tr-items">${(l || []).map(tag).join('')}</span>`;
  const tradeables = Object.keys(items).filter((it) => mkItemOk(config, it)).sort((a, b) => (items[a].name || a).localeCompare(items[b].name || b, 'ja'));
  const pend = () => ((S.shop && S.shop.ops) || []).filter((o) => o && ['mpost', 'mtake', 'mcancel'].includes(o.t) && o.ok !== false);
  const lead = (p) => Math.max(0, (p.until || 0) - (day || 0));
  const canUse = !guest && me && ((me.joinedDay || 0) + K.fromDay - 1 <= (day || 0) || mode === 'demo');

  async function refresh() {
    if (!guest) { try { S.shop = await store.shop(); } catch (e) { S.err = e.message || '読みこめませんでした'; } }
    render();
  }

  function postCard(p) {
    const P = pend(), mine = !guest && me && p.by === me.key;
    const took = P.some((o) => o.t === 'mtake' && o.pid === p.id), cancel = P.some((o) => o.t === 'mcancel' && o.pid === p.id);
    const forMe = !guest && me && p.to === me.key;
    let act = '';
    if (mine) act = cancel ? '<span class="tr-st">取り下げ中（朝に返る）</span>' : `<button type="button" class="btn sub tr-cancel" data-pid="${esc(p.id)}">取り下げ</button>`;
    else if (took) act = '<span class="tr-st">交換を押した（夜 0 時に決まる）</span>';
    else if (p.to && !forMe) act = '<span class="tr-st">指名つき</span>';
    else if (!guest && canUse) act = `<button type="button" class="btn tr-take" data-pid="${esc(p.id)}">${icon('rotate-cw', { size: 16 })}<span>交換する</span></button>`;
    return `<div class="tr-post${forMe ? ' tr-forme' : ''}">` +
      `<div class="tr-who"><b>${esc(nameOf(p.by))}</b>${p.to ? `<span class="tr-to">→ ${forMe ? 'あなたへ' : esc(nameOf(p.to)) + 'さんへ'}</span>` : ''}<small>あと ${lead(p)} 日</small></div>` +
      `<div class="tr-row"><span class="tr-k">出す</span>${tags(p.give)}</div>` +
      `<div class="tr-row"><span class="tr-k">ほしい</span>${tags(p.want)}</div>` +
      (act ? `<div class="tr-act">${act}</div>` : '') + '</div>';
  }

  function lineRow(kind, i, [it, n], opts) {
    return `<div class="tr-line"><select class="tr-it" data-k="${kind}" data-i="${i}" aria-label="品"><option value="">えらぶ</option>${opts.map(([k, have]) => `<option value="${esc(k)}"${k === it ? ' selected' : ''}>${esc(mkName(config, k))}${have != null ? `（${have}）` : ''}</option>`).join('')}</select>` +
      `<input class="tr-n" type="number" inputmode="numeric" min="1" max="${K.maxN}" value="${n}" data-k="${kind}" data-i="${i}" aria-label="数">` +
      `<button type="button" class="tr-x" data-k="${kind}" data-i="${i}" aria-label="消す"${S[kind].length < 2 ? ' disabled' : ''}>${icon('x', { size: 16 })}</button></div>`;
  }

  function formView() {
    const cnt = invCounts((S.shop && S.shop.inv) || []);
    const haveOpts = Object.entries(cnt).filter(([k, n]) => n > 0 && !wsTool(k) && mkItemOk(config, k)).sort((a, b) => b[1] - a[1]);
    const wantOpts = tradeables.map((k) => [k, null]);
    const hits = S.q ? (villagers || []).filter((v) => v.key !== me.key && v.joinedDay <= day && String(v.display || '').toLowerCase().includes(S.q.toLowerCase())).slice(0, 6) : [];
    return `<div class="tr-form"><h3>掲示板に出す</h3>` +
      `<p class="tr-lab">出す物（島があずかる）</p>${S.give.map((x, i) => lineRow('give', i, x, haveOpts)).join('')}` +
      (S.give.length < K.kinds ? '<button type="button" class="tr-add" data-k="give">＋ 品を足す</button>' : '') +
      `<p class="tr-lab">ほしい物</p>${S.want.map((x, i) => lineRow('want', i, x, wantOpts)).join('')}` +
      (S.want.length < K.kinds ? '<button type="button" class="tr-add" data-k="want">＋ 品を足す</button>' : '') +
      `<label class="tr-pick"><input type="checkbox" class="tr-pk"${S.pick ? ' checked' : ''}><span>相手を指名する</span></label>` +
      (S.pick ? (S.to ? `<p class="tr-chosen"><span class="tag">${esc(nameOf(S.to))}さん</span><button type="button" class="tr-unpick">えらびなおす</button></p>`
        : `<input class="tr-q" type="search" placeholder="村人の名前でさがす" value="${esc(S.q)}" aria-label="村人をさがす">` +
          `<div class="tr-hits">${hits.map((v) => `<button type="button" class="tr-hit" data-k="${esc(v.key)}">${esc(v.display)}</button>`).join('') || (S.q ? '<span class="muted">見つかりません</span>' : '')}</div>`) : '') +
      `<button type="button" class="btn tr-post-go"${S.busy ? ' disabled' : ''}>${icon('send', { size: 18 })}<span>掲示板に出す</span></button></div>`;
  }

  function render() {
    const P = pend(), all = board();
    const mineOpen = me ? all.filter((p) => p.by === me.key).length + P.filter((o) => o.t === 'mpost').length : 0;
    let h = `<h2>${icon('rotate-cw', { size: 20 })}<span>トレード</span>${guest ? '' : `<small class="tr-left">あと ${Math.max(0, K.open - mineOpen)} 件出せる</small>`}</h2>`;
    h += `<p class="muted tr-lead">交換は次の夜 0 時。早く押した人が先</p>`;
    if (S.msg) h += `<p class="bg-msg" role="status">${esc(S.msg)}</p>`;
    if (S.err) h += `<p class="err">${esc(S.err)}</p>`;
    const toMe = me ? all.filter((p) => p.to === me.key) : [];
    if (toMe.length) h += `<div class="tr-sec"><h3>${icon('mail', { size: 16 })}<span>申し込み</span></h3>${toMe.map((p) => `<p class="tr-ask"><b>${esc(nameOf(p.by))}</b><span>さんからトレードの申し込み</span></p>` + postCard(p)).join('')}</div>`;
    const mineP = P.filter((o) => o.t === 'mpost');
    if (mineP.length) h += `<div class="tr-sec"><h3>朝に並ぶ募集</h3>${mineP.map((o) => `<div class="tr-post tr-wait"><div class="tr-who"><b>自分</b>${o.to ? `<span class="tr-to">→ ${esc(nameOf(o.to))}さんへ</span>` : ''}<small>あずけ中</small></div><div class="tr-row"><span class="tr-k">出す</span>${tags(o.give)}</div><div class="tr-row"><span class="tr-k">ほしい</span>${tags(o.want)}</div></div>`).join('')}</div>`;
    const rest = all.filter((p) => !(me && p.to === me.key));
    h += `<div class="tr-sec"><h3>${icon('scroll-text', { size: 16 })}<span>掲示板</span><small>${all.length} 件</small></h3>${rest.length ? rest.map(postCard).join('') : '<p class="muted">まだ募集はありません。</p>'}</div>`;
    if (guest) h += '<p class="muted">つながると、自分の村人でトレードできます。</p>';
    else if (!canUse) h += `<p class="muted">トレードは島に来て ${K.fromDay} 日目からできます。</p>`;
    else h += formView();
    h += `<p class="muted tr-note">同時に ${K.open} 件・1 日 ${K.postPerDay} 件まで。${K.days} 日で自動で返る</p><p class="muted tr-note">道具は出せない${mode === 'demo' ? '（見本は保存しません）' : ''}</p>`;
    root.innerHTML = h;
    wire();
  }

  function readForm() {
    root.querySelectorAll('.tr-it').forEach((el) => { S[el.dataset.k][+el.dataset.i][0] = el.value; });
    root.querySelectorAll('.tr-n').forEach((el) => { S[el.dataset.k][+el.dataset.i][1] = Math.max(1, Math.min(K.maxN, Math.floor(+el.value) || 1)); });
  }
  async function send(b, ok) {
    if (S.busy) return;
    S.busy = true; S.err = ''; S.msg = '';
    try { await store.trade(b, board()); S.msg = ok; return true; } catch (e) { S.err = e.message || 'うまく送れませんでした'; return false; } finally { S.busy = false; await refresh(); }
  }
  function wire() {
    root.querySelectorAll('.tr-take').forEach((b) => b.addEventListener('click', () => send({ do: 'take', pid: b.dataset.pid }, '交換を押しました（夜 0 時に決まる）')));
    root.querySelectorAll('.tr-cancel').forEach((b) => b.addEventListener('click', () => send({ do: 'cancel', pid: b.dataset.pid }, '取り下げました（朝に返る）')));
    root.querySelectorAll('.tr-it, .tr-n').forEach((el) => el.addEventListener('change', readForm));
    root.querySelectorAll('.tr-add').forEach((b) => b.addEventListener('click', () => { readForm(); S[b.dataset.k].push(['', 1]); render(); }));
    root.querySelectorAll('.tr-x').forEach((b) => b.addEventListener('click', () => { readForm(); S[b.dataset.k].splice(+b.dataset.i, 1); render(); }));
    root.querySelector('.tr-pk')?.addEventListener('change', (e) => { readForm(); S.pick = e.target.checked; if (!S.pick) { S.to = null; S.q = ''; } render(); });
    const q = root.querySelector('.tr-q');
    if (q) q.addEventListener('input', () => { readForm(); S.q = q.value; const pos = q.selectionStart; render(); const q2 = root.querySelector('.tr-q'); if (q2) { q2.focus(); try { q2.setSelectionRange(pos, pos); } catch (e) { /* なくてもよい */ } } });
    root.querySelectorAll('.tr-hit').forEach((b) => b.addEventListener('click', () => { readForm(); S.to = b.dataset.k; S.q = ''; render(); }));
    root.querySelector('.tr-unpick')?.addEventListener('click', () => { readForm(); S.to = null; render(); });
    root.querySelector('.tr-post-go')?.addEventListener('click', async () => {
      readForm();
      const give = S.give.filter(([it]) => it), want = S.want.filter(([it]) => it);
      if (!give.length || !want.length) { S.err = '出す物とほしい物をえらんでください'; render(); return; }
      if (S.pick && !S.to) { S.err = '指名する相手をえらんでください'; render(); return; }
      const done = await send({ do: 'post', give, want, ...(S.pick && S.to ? { to: S.to } : {}) }, '出しました（朝に掲示板に並ぶ）');
      if (done) { S.give = [['', 1]]; S.want = [['', 1]]; S.pick = false; S.to = null; render(); }
    });
  }
  return { render, refresh, state: S };
}

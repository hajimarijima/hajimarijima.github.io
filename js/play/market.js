// 遊ぶ（play.html）の「トレード」の中の「マーケット」（取引所。管理者だけのためし。config.market.ex）
//   品物ごとに、島コインで「出品（品 → コイン）」と「買い注文（コイン → 品）」を並べる（Steam・Path of Exile のマーケットの形）。値段は出す人が決める。
//   中身は掲示板の募集（js/workshop.js の「マーケット」）：ex: 1 の募集。出した物・コインは押した時から島があずかる（持ち物・財布から減って見える）。
//   決まるのは夜 0 時の毎日の更新（tools/market.js）：値段の合う出品と買い注文は自動で決まる。「買う」「売る」は 1 件まるごと（早く押した人）。
//   受け取るコインから手数料。注文（出す・買う／売る・取り下げ）は 1 日 ex.perDay 回まで。
//   画面は掲示板のトレード（js/play/trade.js）と同じ見た目（だいだいの見出し・流れの段・「もらう ⇄ わたす」の大きなタイル・− ＋）。
//   品物の一覧（アイコン・名前・安い出品・高い買い注文・平均・取引数）→ 押すと品物のページ（値動きの折れ線・出品と買い注文の板・出品する／買い注文を出す）
import { esc } from '../common.js';
import { icon } from '../icons.js';
import { mkCfg, mkItemOk, mkName, invCounts, wsTool, MK_COIN, exCfg, exOrder, exNet } from '../workshop.js';

const COIN_URL = 'icons/coin.svg';
const CSS = `
.mx-modes{display:grid;grid-template-columns:1fr 1fr;gap:6px;margin:0 0 10px}
.mx-mode{height:46px;border:2px solid #eadcc6;border-radius:14px;background:#fff;color:#7a5a3a;font:inherit;font-size:15px;font-weight:900;display:flex;align-items:center;justify-content:center;gap:6px;white-space:nowrap;cursor:pointer;box-shadow:0 3px 0 #efe3cf}
.mx-mode.on{background:#7a4a24;border-color:#7a4a24;color:#fff;box-shadow:0 3px 0 #4f2e14}
.mx-coin{width:18px;height:18px;image-rendering:pixelated;flex:none}
.mx-bal{display:inline-flex;align-items:center;gap:4px;white-space:nowrap}
.tx-hero h2 .mx-bal{margin-left:auto;font-size:13px;font-weight:900;background:rgba(255,255,255,.22);padding:3px 10px 3px 6px;border-radius:999px;position:relative;z-index:1}
.mx-row{display:flex;align-items:center;gap:8px;width:100%;min-height:62px;margin:0 0 8px;padding:7px 8px;border:2px solid #eadcc6;border-radius:14px;background:#fff;font:inherit;text-align:left;cursor:pointer;box-shadow:0 3px 0 #efe3cf;color:inherit}
.mx-row .tx-ic{flex:none}
.mx-rn{flex:1;min-width:0;display:flex;flex-direction:column;gap:3px}
.mx-rn b{font-size:15px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.mx-rn small{font-size:11.5px;color:#8a7a66;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.mx-rp{flex:none;width:92px;display:flex;flex-direction:column;gap:3px;align-items:stretch}
.mx-p{display:flex;align-items:center;gap:3px;height:22px;padding:0 7px 0 5px;border-radius:8px;font-size:13px;font-weight:900;white-space:nowrap}
.mx-p i{font-style:normal;font-size:10.5px;font-weight:800;margin-right:auto;padding-right:4px}
.mx-p.sell{background:#eef6e6;color:#3f6a2a}.mx-p.buy{background:#fff1e2;color:#b5591a}.mx-p.none{color:#b0a490}
.mx-p .mx-coin{width:14px;height:14px}
.mx-row>svg{flex:none;color:#c9b08a}
.mx-mine{font-style:normal;font-size:10px;font-weight:900;color:#fff;background:#e2772e;border-radius:6px;padding:1px 5px;margin-left:4px;vertical-align:1px}
.mx-ihead{display:flex;align-items:center;gap:10px;margin-top:10px;position:relative;z-index:1}
.mx-ihead .tx-ic{width:52px;height:52px}.mx-ihead .tx-ic img{width:36px;height:36px}
.mx-ihead div{min-width:0;display:flex;flex-direction:column;gap:2px}
.mx-ihead b{font-size:19px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.mx-ihead small{font-size:12px;font-weight:800;opacity:.92;white-space:nowrap}
.mx-back{display:inline-flex;align-items:center;gap:4px;height:32px;padding:0 12px 0 8px;border:0;border-radius:999px;background:rgba(255,255,255,.95);color:#8a4a1c;font:inherit;font-size:13px;font-weight:900;white-space:nowrap;cursor:pointer;position:relative;z-index:1}
.mx-top{display:flex;align-items:center;gap:8px}
.mx-top .mx-bal{margin-left:auto;font-size:13px;font-weight:900;background:rgba(255,255,255,.22);padding:3px 10px 3px 6px;border-radius:999px;position:relative;z-index:1}
.mx-stats{display:grid;grid-template-columns:repeat(3,1fr);gap:6px;margin:0 0 10px}
.mx-st{min-width:0;border-radius:12px;padding:6px 4px;text-align:center;border:2px solid #eadcc6;background:#fff}
.mx-st span{display:block;font-size:11px;font-weight:800;color:#8a7a66;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.mx-st b{display:flex;align-items:center;justify-content:center;gap:3px;font-size:17px;white-space:nowrap;margin-top:2px}
.mx-st.sell{background:#eef6e6;border-color:#d4e8c2}.mx-st.sell b{color:#3f6a2a}
.mx-st.buy{background:#fff1e2;border-color:#f3d2ad}.mx-st.buy b{color:#b5591a}
.mx-chart{padding:8px 10px 6px}
.mx-ch{display:flex;align-items:center;gap:6px;font-size:13px;font-weight:900;color:#7a5a3a;white-space:nowrap;margin-bottom:2px}
.mx-ch small{font-size:11.5px;color:#8a7a66;font-weight:700}
.mx-chg{margin-left:auto;padding:2px 8px;border-radius:999px;font-size:12px;font-weight:900}
.mx-chg.up{background:#eef6e6;color:#3f6a2a}.mx-chg.dn{background:#fdeceb;color:#b8452a}.mx-chg.eq{background:#f2ece2;color:#8a7a66}
.mx-chart>svg{display:block;width:100%;height:auto}
.mx-ch svg{flex:none}
.mx-row .tx-ic{background:#f6ecdc}
.tx-ic img.mx-cimg{width:28px;height:28px}
.mx-nochart{height:96px;display:grid;place-items:center;font-size:13px;color:#9a8a76;white-space:nowrap}
.mx-book{list-style:none;margin:0;padding:0}
.mx-book li{display:grid;grid-template-columns:minmax(0,1.1fr) minmax(0,.7fr) minmax(0,1fr) auto;align-items:center;gap:6px;min-height:48px;padding:0 2px;border-top:1px solid #f1e7d8;white-space:nowrap;font-size:14px}
.mx-book li:first-child{border-top:0}
.mx-book li.mine{background:#fffaf2}
.mx-book .u{display:flex;align-items:center;gap:3px;font-weight:900;font-size:16px}
.mx-book .n{color:#5a4632;font-weight:800}
.mx-book .t{color:#8a7a66;font-size:12px;overflow:hidden;text-overflow:ellipsis}
.mx-book .tx-btn{height:36px;padding:0 12px;font-size:13.5px;border-radius:10px}
.mx-book .st{font-size:11.5px;color:#8a7a66}
.mx-book .none{display:flex;justify-content:center;color:#9a8a76;font-size:13px}
.mx-num{display:grid;grid-template-columns:auto 1fr;align-items:center;gap:8px;margin-top:10px}
.mx-num>span{font-size:13px;font-weight:900;color:#7a5a3a;white-space:nowrap;min-width:52px}
.mx-stp{display:grid;grid-template-columns:44px minmax(0,1fr) 44px;gap:6px}
.mx-stp button{height:44px;border:0;border-radius:12px;background:#efe3cf;color:#7a5a3a;font:inherit;font-size:20px;font-weight:900;cursor:pointer;padding:0;box-shadow:inset 0 -3px 0 rgba(0,0,0,.08)}
.mx-stp button:disabled{opacity:.45;cursor:default}
.mx-stp label{display:flex;align-items:center;justify-content:center;gap:4px;height:44px;border:2px solid #eadcc6;border-radius:12px;background:#fff;min-width:0}
.mx-stp input{width:100%;min-width:0;border:0;outline:0;background:transparent;font:inherit;font-size:18px;font-weight:900;text-align:center;color:#3b2a1a;-moz-appearance:textfield}
.mx-stp input::-webkit-inner-spin-button,.mx-stp input::-webkit-outer-spin-button{-webkit-appearance:none;margin:0}
.mx-stp label small{flex:none;font-size:12px;color:#8a7a66;font-weight:800;padding-right:8px}
.mx-stp label .mx-coin{margin-left:8px}
.mx-sum{display:flex;align-items:center;gap:6px;margin-top:10px;font-size:12px;color:#8a7a66;white-space:nowrap;overflow:hidden}
.mx-sum span{overflow:hidden;text-overflow:ellipsis;min-width:0}
.mx-sum b{color:#3b2a1a}
.mx-order{display:flex;align-items:center;gap:10px}
.mx-order .tx-ic{flex:none}
.mx-order div{flex:1;min-width:0;display:flex;flex-direction:column;gap:3px}
.mx-order b{font-size:14px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.mx-order small{font-size:12px;color:#8a7a66;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;display:flex;align-items:center;gap:3px}
.mx-order .mx-k{flex:none;align-self:flex-start;font-style:normal;font-size:11px;font-weight:900;padding:2px 7px;border-radius:7px;background:#eef6e6;color:#3f6a2a}
.mx-order .mx-k.buy{background:#fff1e2;color:#b5591a}
.mx-order .tx-btn{height:38px;padding:0 12px;font-size:13.5px}
@media (max-width:370px){.mx-rn b{font-size:14px}.mx-p{font-size:12px}.mx-st b{font-size:15px}.mx-book li{font-size:13px}.mx-book .u{font-size:15px}.mx-book .tx-btn{padding:0 10px}.mx-mode{font-size:14px}}
`;
function addCss() { if (document.getElementById('mx-css')) return; const s = document.createElement('style'); s.id = 'mx-css'; s.textContent = CSS; document.head.append(s); }

const jstDate = (ms = Date.now()) => new Date(ms + 9 * 3600e3).toISOString().slice(0, 10);
const fmt1 = (v) => (Number.isInteger(v) ? String(v) : (Math.round(v * 10) / 10).toFixed(1));
const coin = (s = 18) => `<img class="mx-coin" src="${COIN_URL}" alt="" width="${s}" height="${s}" style="width:${s}px;height:${s}px">`;

// 見本（?demo-me=1）でマーケットが空の時は、見本の注文と 14 日分の値動きを並べる（この端末の中だけ）
function demoSeed(market, villagers, me, day) {
  const o = (villagers || []).filter((x) => !me || x.key !== me.key).slice(0, 4).map((x) => x.key);
  if (o.length < 2 || (market.posts || []).some((p) => p.ex)) return;
  let s = 7; const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  const P = (id, by, side, it, n, u, d = 0) => ({ id, ex: 1, by, to: null, give: side === 'sell' ? [[it, n]] : [[MK_COIN, u * n]], want: side === 'sell' ? [[MK_COIN, u * n]] : [[it, n]], day: day - d, until: day - d + 7 });
  market.posts = [...(market.posts || []),
    P('demoX1', o[0], 'sell', 'diamond', 2, 120), P('demoX2', o[1], 'sell', 'diamond', 1, 135, 1), P('demoX3', o[0], 'buy', 'diamond', 1, 98), P('demoX4', o[1], 'buy', 'diamond', 3, 90, 2),
    P('demoX5', o[1], 'sell', 'iron', 10, 9), P('demoX6', o[0], 'buy', 'iron', 20, 7), P('demoX7', o[0], 'sell', 'fish_tai', 3, 26),
    P('demoX8', o[1], 'buy', 'log', 64, 2), P('demoX9', o[0], 'sell', 'gold', 5, 30), P('demoXa', o[1], 'buy', 'gold', 2, 24)];
  const H = {}, base = { diamond: 110, iron: 8, fish_tai: 24, log: 2, gold: 27, cobble: 1 };
  for (const [it, b] of Object.entries(base)) {
    let v = b; H[it] = [];
    for (let i = 13; i >= 0; i--) { v = Math.max(1, v * (0.9 + rnd() * 0.22)); const a = Math.round(v * 10) / 10; H[it].push([jstDate(Date.now() - i * 86400e3), a, 1 + Math.floor(rnd() * 9), Math.max(1, Math.floor(a * 0.9)), Math.ceil(a * 1.1)]); }
  }
  market.exHist = H;
  market.exDone = Object.entries(H).flatMap(([it, rows]) => rows.slice(-3).map((r) => ({ it, n: r[2], u: Math.round(r[1]), day, date: r[0] })));
}

export function makeMarket({ config, market, villagers, me, day, guest, mode, canUse, getShop, send, rerender }) {
  const K = mkCfg(config), X = exCfg(config), items = config.items || {};
  if (mode === 'demo') demoSeed(market, villagers, me, day);
  const S = { view: 'list', sub: 'items', it: null, q: '', cat: 'all', side: 'sell', book: 'sell', n: 1, u: null };
  const img = (it, s = 32) => `<img class="pixel" src="icons/${esc(it)}.png" alt="" width="${s}" height="${s}">`;
  const catOf = (k) => (/^fish_/.test(k) ? 'fish' : /^care_/.test(k) || (items[k] && items[k].value) ? 'food' : 'mat');
  const CATS = [['all', 'ぜんぶ'], ['fish', '魚'], ['food', '食べ物'], ['mat', '材料']];
  const shop = () => getShop() || {};
  const bal = () => Math.max(0, Math.floor(Number(shop().coin) || 0));
  const have = () => invCounts(shop().inv || []);
  const orders = () => ((market && market.posts) || []).filter((p) => p && p.ex).map((p) => ({ p, o: exOrder(p) })).filter((x) => x.o);
  const pend = () => (shop().ops || []).filter((o) => o && o.ex && o.ok !== false);
  const left = () => Math.max(0, X.perDay - pend().filter((o) => jstDate(Date.parse(o.at || '') || Date.now()) === jstDate()).length);
  const histOf = (it) => ((market && market.exHist) || {})[it] || [];
  const doneOf = (it) => ((market && market.exDone) || []).filter((t) => t.it === it);
  const fee = Math.round(X.fee * 100);
  const isMine = (p) => !guest && me && p.by === me.key;

  function summary(it) {
    const os = orders().filter((x) => x.o.item === it), H = histOf(it);
    const sells = os.filter((x) => x.o.side === 'sell').sort((a, b) => a.o.unit - b.o.unit), buys = os.filter((x) => x.o.side === 'buy').sort((a, b) => b.o.unit - a.o.unit);
    const vol = H.reduce((a, r) => a + r[2], 0), avg = vol ? H.reduce((a, r) => a + r[1] * r[2], 0) / vol : null;
    return { sells, buys, low: sells.length ? sells[0].o.unit : null, high: buys.length ? buys[0].o.unit : null, vol, avg, H };
  }

  // ---- 見出し（だいだい）----
  const flow = () => `<div class="tx-flow"><span class="tx-step">${icon('tag', { size: 14 })}<span>値段を決める</span></span><span class="tx-ar">${icon('chevron-right', { size: 16 })}</span>` +
    `<span class="tx-step">${icon('package', { size: 14 })}<span>島があずかる</span></span><span class="tx-ar">${icon('chevron-right', { size: 16 })}</span>` +
    `<span class="tx-step">${icon('moon', { size: 14 })}<span>夜0時に成立</span></span></div>`;
  const balPill = () => (guest ? '' : `<span class="mx-bal">${coin(18)}<b>${bal()}</b></span>`);

  // ---- 品物の一覧 ----
  function listItems() {
    const H = have(), ids = new Set([...orders().map((x) => x.o.item), ...Object.keys((market && market.exHist) || {}), ...Object.keys(H).filter((k) => H[k] > 0 && !wsTool(k) && mkItemOk(config, k) && k !== MK_COIN)]);
    if (S.q) for (const k of Object.keys(items)) if (mkItemOk(config, k) && k !== MK_COIN && mkName(config, k).includes(S.q)) ids.add(k);
    let list = [...ids].filter((k) => items[k] && (S.cat === 'all' || catOf(k) === S.cat) && (!S.q || mkName(config, k).includes(S.q))).map((it) => ({ it, ...summary(it), mine: H[it] || 0 }));
    list.sort((a, b) => ((b.sells.length + b.buys.length) > 0) - ((a.sells.length + a.buys.length) > 0) || b.vol - a.vol || mkName(config, a.it).localeCompare(mkName(config, b.it), 'ja'));
    return list;
  }
  const priceChip = (kind, v) => `<span class="mx-p ${v == null ? 'none' : kind}"><i>${kind === 'sell' ? '出品' : '買い'}</i>${v == null ? '—' : `${coin(14)}${v}`}</span>`;
  function listView() {
    const list = listItems(), mineN = orders().filter((x) => isMine(x.p)).length + pend().filter((o) => o.t === 'mpost').length;
    let h = `<div class="tx-hero"><h2>${icon('trending-up', { size: 22 })}<span>マーケット</span>${balPill()}</h2>${flow()}</div>`;
    h += `<div class="tx-segs" style="grid-template-columns:repeat(2,1fr)"><button type="button" class="tx-seg${S.sub === 'items' ? ' on' : ''}" data-mx-sub="items">品物</button><button type="button" class="tx-seg${S.sub === 'mine' ? ' on' : ''}" data-mx-sub="mine">自分の注文${mineN ? `<i>${mineN}</i>` : ''}</button></div>`;
    if (S.sub === 'mine') return h + mineView();
    h += `<label class="tx-q" style="margin:0 0 8px">${icon('search', { size: 16 })}<input type="search" class="mx-q" placeholder="品物の名前でさがす" value="${esc(S.q)}" aria-label="品物をさがす"></label>`;
    h += `<div class="tx-cats" style="padding:0 0 10px">${CATS.map(([k, t]) => `<button type="button" class="tx-cat${S.cat === k ? ' on' : ''}" data-mx-cat="${k}">${t}</button>`).join('')}</div>`;
    h += list.length ? list.map((x) => `<button type="button" class="mx-row" data-mx-it="${esc(x.it)}"><span class="tx-ic">${img(x.it)}${x.mine ? `<b>×${x.mine}</b>` : ''}</span>` +
      `<span class="mx-rn"><b>${esc(mkName(config, x.it))}</b><small>${x.vol ? `取引 ${x.vol} 個・平均 ${fmt1(x.avg)}` : 'まだ取引なし'}</small></span>` +
      `<span class="mx-rp">${priceChip('sell', x.low)}${priceChip('buy', x.high)}</span>${icon('chevron-right', { size: 18 })}</button>`).join('')
      : `<div class="tx-empty"><span class="big">${icon('search', { size: 30 })}</span><b>見つかりません</b><p>ほかの名前でさがしてみよう</p></div>`;
    return h;
  }

  // ---- 自分の注文 ----
  function mineView() {
    const P = pend(), cancel = new Set(P.filter((o) => o.t === 'mcancel').map((o) => o.pid));
    const card = (o, st, btn) => `<div class="tx-card${st ? ' wait' : ''}"><div class="mx-order"><span class="tx-ic">${img(o.item)}<b>×${o.n}</b></span><div><b>${esc(mkName(config, o.item))}</b><small>1 個 ${coin(14)}${o.unit}・合計 ${o.coin}</small></div><i class="mx-k ${o.side}">${o.side === 'sell' ? '出品' : '買い注文'}</i></div>` +
      `<div class="tx-act"><span class="tx-st">${st}</span>${btn}</div></div>`;
    let h = P.filter((o) => o.t === 'mpost').map((op) => { const o = exOrder(op); return o ? card(o, `${icon('clock', { size: 14 })}<span>夜0時に並ぶ</span>`, '') : ''; }).join('');
    h += orders().filter((x) => isMine(x.p)).map((x) => cancel.has(x.p.id) ? card(x.o, `${icon('clock', { size: 14 })}<span>取り下げ中（夜0時に戻る）</span>`, '')
      : card(x.o, `<span>あと ${Math.max(0, (x.p.until || 0) - (day || 0))} 日で返る</span>`, `<button type="button" class="tx-btn sub mx-cancel" data-pid="${esc(x.p.id)}"${left() > 0 ? '' : ' disabled'}>${icon('x', { size: 16 })}<span>取り下げ</span></button>`)).join('');
    h += P.filter((o) => o.t === 'mtake').map((op) => { const x = orders().find((y) => y.p.id === op.pid); return x ? card({ ...x.o, side: x.o.side === 'sell' ? 'buy' : 'sell' }, `${icon('check', { size: 14 })}<span>${x.o.side === 'sell' ? '買う' : '売る'}を押した（夜0時に決まる）</span>`, '') : ''; }).join('');
    return h || `<div class="tx-empty"><span class="big">${icon('tag', { size: 30 })}</span><b>注文はまだありません</b><p>品物をえらんで、出品か買い注文を出そう</p></div>`;
  }

  // ---- 値動きの折れ線（1 日ごとの平均。2 日分ないときは取引ごと）----
  function chart(it) {
    const H = histOf(it);
    let pts = H.map((r) => ({ v: r[1], t: r[0].slice(5).replace('-', '/') }));
    if (pts.length < 2) pts = doneOf(it).slice(-14).map((t) => ({ v: t.u, t: String(t.date || '').slice(5).replace('-', '/') }));
    if (pts.length < 2) return `<div class="tx-card mx-chart"><div class="mx-ch">${icon('trending-up', { size: 16 })}<span>値動き</span></div><div class="mx-nochart">まだ取引がありません</div></div>`;
    const W = 320, Ht = 118, L = 34, R = 12, T = 14, B = 22, vs = pts.map((p) => p.v);
    let lo = Math.min(...vs), hi = Math.max(...vs); if (hi === lo) { hi += 1; lo = Math.max(0, lo - 1); }
    const x = (i) => L + (i / (pts.length - 1)) * (W - L - R), y = (v) => T + (1 - (v - lo) / (hi - lo)) * (Ht - T - B);
    const line = pts.map((p, i) => `${x(i).toFixed(1)},${y(p.v).toFixed(1)}`).join(' ');
    const area = `M${x(0).toFixed(1)},${(Ht - B).toFixed(1)} L${line.replace(/ /g, ' L')} L${x(pts.length - 1).toFixed(1)},${(Ht - B).toFixed(1)} Z`;
    const last = pts[pts.length - 1].v, prev = pts[pts.length - 2].v, ch = prev ? Math.round(((last - prev) / prev) * 100) : 0;
    const chg = `<span class="mx-chg ${ch > 0 ? 'up' : ch < 0 ? 'dn' : 'eq'}">${ch > 0 ? '▲ +' : ch < 0 ? '▼ ' : '± '}${ch}%</span>`;
    const grid = [hi, (hi + lo) / 2, lo].map((v) => `<line x1="${L}" y1="${y(v).toFixed(1)}" x2="${W - R}" y2="${y(v).toFixed(1)}" stroke="#f1e7d8" stroke-width="1"/><text x="${L - 5}" y="${(y(v) + 4).toFixed(1)}" text-anchor="end" font-size="10.5" font-weight="700" fill="#9a8a76">${fmt1(Math.round(v * 10) / 10)}</text>`).join('');
    const lx = x(pts.length - 1), ly = y(last);
    return `<div class="tx-card mx-chart"><div class="mx-ch">${icon('trending-up', { size: 16 })}<span>値動き</span><small>${H.length >= 2 ? `${pts.length} 日の平均` : `さいきん ${pts.length} 回`}</small>${chg}</div>` +
      `<svg viewBox="0 0 ${W} ${Ht}" role="img" aria-label="値動きの折れ線"><defs><linearGradient id="mxg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#f08a2a" stop-opacity=".32"/><stop offset="1" stop-color="#f08a2a" stop-opacity="0"/></linearGradient></defs>${grid}` +
      `<path d="${area}" fill="url(#mxg)"/><polyline fill="none" stroke="#e2772e" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round" points="${line}"/>` +
      `<circle cx="${lx.toFixed(1)}" cy="${ly.toFixed(1)}" r="5" fill="#fff" stroke="#e2772e" stroke-width="3"/>` +
      `<text x="${L}" y="${Ht - 5}" font-size="10.5" fill="#9a8a76">${esc(pts[0].t)}</text><text x="${W - R}" y="${Ht - 5}" text-anchor="end" font-size="10.5" fill="#9a8a76">${esc(pts[pts.length - 1].t)}</text></svg></div>`;
  }

  // ---- 品物のページ ----
  function itemView() {
    const it = S.it, m = summary(it), H = have(), mineN = H[it] || 0, P = pend(), c = bal(), L = left();
    const took = (id) => P.some((o) => o.t === 'mtake' && o.pid === id), cancel = (id) => P.some((o) => o.t === 'mcancel' && o.pid === id);
    if (S.u == null) S.u = Math.max(1, S.side === 'sell' ? (m.low ?? Math.round(m.avg || 10)) : (m.high ?? Math.max(1, Math.round((m.avg || 10) * 0.9))));
    let h = `<div class="tx-hero"><div class="mx-top"><button type="button" class="mx-back">${icon('arrow-left', { size: 16 })}<span>もどる</span></button>${balPill()}</div>` +
      `<div class="mx-ihead"><span class="tx-ic">${img(it, 36)}</span><div><b>${esc(mkName(config, it))}</b><small>持っている ${mineN} 個</small></div></div></div>`;
    h += `<div class="mx-stats"><div class="mx-st sell"><span>安い出品</span><b>${m.low != null ? coin(16) + m.low : '—'}</b></div><div class="mx-st buy"><span>高い買い注文</span><b>${m.high != null ? coin(16) + m.high : '—'}</b></div><div class="mx-st"><span>平均</span><b>${m.avg != null ? coin(16) + fmt1(m.avg) : '—'}</b></div></div>`;
    h += chart(it);
    // 板：出品（安い順）・買い注文（高い順）
    const list = S.book === 'sell' ? m.sells : m.buys;
    h += `<div class="tx-segs" style="grid-template-columns:repeat(2,1fr)"><button type="button" class="tx-seg${S.book === 'sell' ? ' on' : ''}" data-mx-book="sell">出品${m.sells.length ? `<i>${m.sells.length}</i>` : ''}</button><button type="button" class="tx-seg${S.book === 'buy' ? ' on' : ''}" data-mx-book="buy">買い注文${m.buys.length ? `<i>${m.buys.length}</i>` : ''}</button></div>`;
    const row = (x) => {
      let act;
      if (isMine(x.p)) act = cancel(x.p.id) ? '<span class="st">取り下げ中</span>' : '<span class="st">自分の注文</span>';
      else if (took(x.p.id)) act = '<span class="st">夜0時に決まる</span>';
      else if (guest || !canUse) act = '';
      else if (x.o.side === 'sell') act = `<button type="button" class="tx-btn mx-take" data-pid="${esc(x.p.id)}"${L > 0 && c >= x.o.coin ? '' : ' disabled'}>買う</button>`;
      else act = `<button type="button" class="tx-btn mx-take" data-pid="${esc(x.p.id)}"${L > 0 && mineN >= x.o.n ? '' : ' disabled'}>売る</button>`;
      return `<li class="${isMine(x.p) ? 'mine' : ''}"><span class="u">${coin(16)}${x.o.unit}</span><span class="n">×${x.o.n}</span><span class="t">合計 ${x.o.coin}</span>${act}</li>`;
    };
    h += `<div class="tx-card" style="padding:4px 10px"><ul class="mx-book">${list.slice(0, 8).map(row).join('') || `<li><span class="none" style="grid-column:1/-1">${S.book === 'sell' ? '出品はまだありません' : '買い注文はまだありません'}</span></li>`}</ul></div>`;
    // 注文を出す
    if (guest) return h + '<p class="tx-foot">つながると、自分の村人で売り買いできます。</p>';
    if (!canUse) return h + `<p class="tx-foot">マーケットは島に来て ${K.fromDay} 日目から使えます。</p>`;
    const sell = S.side === 'sell', maxN = Math.max(1, sell ? Math.min(K.maxN, mineN) : Math.min(K.maxN, Math.floor(c / Math.max(1, S.u)) || 1));
    S.n = Math.max(1, Math.min(S.n, maxN));
    const total = S.u * S.n, get = sell ? [[MK_COIN, exNet(config, total)]] : [[it, S.n]], give = sell ? [[it, S.n]] : [[MK_COIN, total]];
    const tile = ([k, n]) => `<div class="tx-tile"><span class="tx-ic">${k === MK_COIN ? `<img class="mx-cimg" src="${COIN_URL}" alt="" width="28" height="28" style="image-rendering:pixelated">` : img(k)}<b>×${n}</b></span><span class="tx-tn">${esc(mkName(config, k))}</span></div>`;
    const ok = L > 0 && total <= K.coinMax && (sell ? mineN >= S.n && mineN > 0 : c >= total);
    const why = L <= 0 ? 'きょうの注文はおしまい' : sell && mineN < 1 ? '持っていない' : !sell && c < total ? `島コインが あと ${total - c} 枚` : total > K.coinMax ? '合計が多すぎる' : '';
    h += `<div class="tx-card"><div class="tx-segs" style="grid-template-columns:repeat(2,1fr);margin-bottom:10px"><button type="button" class="tx-seg${sell ? ' on' : ''}" data-mx-side="sell">出品する</button><button type="button" class="tx-seg${sell ? '' : ' on'}" data-mx-side="buy">買い注文を出す</button></div>` +
      `<div class="tx-deal"><div class="tx-side get"><h4>${sell ? '売れたらもらう' : '買えたらもらう'}</h4><div class="tx-tiles">${get.map(tile).join('')}</div></div><div class="tx-mid"><span>${icon('arrow-left-right', { size: 18 })}</span></div><div class="tx-side give"><h4>わたす</h4><div class="tx-tiles">${give.map(tile).join('')}</div></div></div>` +
      `<div class="mx-num"><span>数</span><div class="mx-stp"><button type="button" class="mx-dn" data-k="n" aria-label="へらす"${S.n <= 1 ? ' disabled' : ''}>−</button><label><input class="mx-in" data-k="n" type="number" inputmode="numeric" min="1" max="${maxN}" value="${S.n}" aria-label="数"><small>個</small></label><button type="button" class="mx-up" data-k="n" aria-label="ふやす"${S.n >= maxN ? ' disabled' : ''}>＋</button></div></div>` +
      `<div class="mx-num"><span>1 個</span><div class="mx-stp"><button type="button" class="mx-dn" data-k="u" aria-label="下げる"${S.u <= 1 ? ' disabled' : ''}>−</button><label>${coin(18)}<input class="mx-in" data-k="u" type="number" inputmode="numeric" min="1" max="${X.maxUnit}" value="${S.u}" aria-label="1 個の値段"><small>枚</small></label><button type="button" class="mx-up" data-k="u" aria-label="上げる"${S.u >= X.maxUnit ? ' disabled' : ''}>＋</button></div></div>` +
      `<p class="mx-sum"><span>${sell ? `合計 <b>${total}</b>・手数料 ${fee}%（−${total - exNet(config, total)}）` : `あずける <b>${total}</b> 枚・高すぎた分は戻る`}</span></p>` +
      `<button type="button" class="tx-btn wide tx-go mx-go"${ok ? '' : ' disabled'}>${icon(sell ? 'tag' : 'coins', { size: 18 })}<span>${why || (sell ? `出品する（あと ${L} 回）` : `買い注文を出す（あと ${L} 回）`)}</span></button></div>`;
    return h;
  }

  function html() {
    addCss();
    let h = S.view === 'item' && S.it ? itemView() : listView();
    h += `<p class="tx-foot">注文は 1 日 ${X.perDay} 回・同時に ${X.open} 件・${X.days} 日で返る</p><p class="tx-foot" style="margin-top:2px">値段の合う注文は夜0時に自動で成立</p>`;
    return h;
  }
  const clampN = (k, v) => Math.max(1, Math.min(k === 'u' ? X.maxUnit : K.maxN, Math.floor(+v) || 1));
  function wire(root) {
    const on = (sel, ev, fn) => root.querySelectorAll(sel).forEach((el) => el.addEventListener(ev, (e) => fn(el, e)));
    on('[data-mx-sub]', 'click', (b) => { S.sub = b.dataset.mxSub; rerender(); });
    on('[data-mx-cat]', 'click', (b) => { S.cat = b.dataset.mxCat; rerender(); });
    on('[data-mx-it]', 'click', (b) => { S.it = b.dataset.mxIt; S.view = 'item'; S.book = 'sell'; S.side = (have()[S.it] || 0) > 0 ? 'sell' : 'buy'; S.u = null; S.n = 1; rerender(); scrollTo(0, 0); });
    on('.mx-back', 'click', () => { S.view = 'list'; rerender(); });
    on('[data-mx-book]', 'click', (b) => { S.book = b.dataset.mxBook; rerender(); });
    on('[data-mx-side]', 'click', (b) => { S.side = b.dataset.mxSide; S.u = null; S.n = 1; rerender(); });
    on('.mx-dn', 'click', (b) => { S[b.dataset.k] = clampN(b.dataset.k, S[b.dataset.k] - 1); rerender(); });
    on('.mx-up', 'click', (b) => { S[b.dataset.k] = clampN(b.dataset.k, S[b.dataset.k] + 1); rerender(); });
    on('.mx-in', 'change', (el) => { S[el.dataset.k] = clampN(el.dataset.k, el.value); rerender(); });
    const q = root.querySelector('.mx-q');
    if (q) q.addEventListener('input', () => { S.q = q.value.trim(); const pos = q.selectionStart; rerender(); const q2 = root.querySelector('.mx-q'); if (q2) { q2.focus(); try { q2.setSelectionRange(pos, pos); } catch (e) { /* なくてもよい */ } } });
    on('.mx-take', 'click', (b) => send({ do: 'take', pid: b.dataset.pid }, '押しました（夜0時に決まる）'));
    on('.mx-cancel', 'click', (b) => send({ do: 'cancel', pid: b.dataset.pid }, '取り下げました（夜0時に戻る）'));
    root.querySelector('.mx-go')?.addEventListener('click', async () => {
      const it = S.it, total = S.u * S.n;
      const b = S.side === 'sell' ? { do: 'post', ex: 1, give: [[it, S.n]], want: [[MK_COIN, total]] } : { do: 'post', ex: 1, give: [[MK_COIN, total]], want: [[it, S.n]] };
      if (await send(b, S.side === 'sell' ? '出品しました（夜0時にマーケットに並ぶ）' : '買い注文を出しました（夜0時に並ぶ）')) { S.n = 1; }
    });
  }
  return { html, wire, state: S, inItem: () => S.view === 'item' && !!S.it };
}

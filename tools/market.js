'use strict';
// トレード（掲示板。島があずかる）の毎日の更新。tools/sim.js が工房（tools/workshop.js）のすぐあとに呼ぶ。決まりは js/workshop.js の「トレード」。
//   受け口（/play/trade）が工房と同じ列（wk:）に積んだ頼みを、時刻の順に見る。持ち物からあずけるのは工房（applyOp）がもうした：
//   ・mpost（出す）：工房で give をあずけられた物だけ、掲示板に並べる（決まりに合わなければ返す）
//   ・mtake（受ける）：工房で pay（ほしい物）をあずけられた物だけ。募集がまだあれば、押した時刻が早い 1 人と入れかえる。間に合わなかった人には pay を返す
//   ・mcancel（取り下げ）：まだ掲示板にあれば give を返す
//   ・期限（market.days 日）が来た募集は、自動で取り下げて返す
//   返す・届く物が持ち物に入りきらない時は「受け取り箱」（box）にためて、次の朝から入れる（消えない）
//   マーケット（取引所。posts の ex: 1）：出品・買い注文・買う／売る・取り下げ。値段の合う注文はここで自動で決める（js/workshop.js の「マーケット」）
//   data/market.json（公開）：{ day, date, at, posts: [{ id, ex?, by, to, give, want, at, day, until }], exDone: [{ it, n, u, day, date }], exHist: { 品: [[日付, 平均, 数, 安い, 高い]] }, done: [{ id, by, with, give, want, day, date }], box: { 村人: [[物, 数]] }, seen: { 頼みの id: 日 }, cnt: { 日付: { 村人: [出した数, 受けた数] } } }
const WS = require('../js/workshop.js');

const jstDate = (iso) => { const t = Date.parse(iso || ''); return Number.isFinite(t) ? new Date(t + 9 * 3600e3).toISOString().slice(0, 10) : ''; };

function stepMarket(S, { day, date, play = null, hist = () => {}, now = Date.now() }) {
  const config = S.config, K = WS.mkCfg(config), X = WS.exCfg(config);
  const shop = (play && play.shop) || {}, list = [];
  for (const d of Object.keys(shop).sort()) for (const [k, ops] of Object.entries(shop[d] || {})) for (const op of ops || []) if (op && op.id && WS.MK_OPS.includes(op.t)) list.push({ k, op });
  if (!S.market && !list.length) return null;
  const M = S.market && typeof S.market === 'object' ? S.market : {};
  M.posts = Array.isArray(M.posts) ? M.posts : []; M.done = Array.isArray(M.done) ? M.done : [];
  M.box = M.box && typeof M.box === 'object' ? M.box : {}; M.seen = M.seen && typeof M.seen === 'object' ? M.seen : {}; M.cnt = M.cnt && typeof M.cnt === 'object' ? M.cnt : {};
  const results = (S.workshop && S.workshop.results) || {};
  const active = new Map(S.villagers.filter((v) => v.joinedDay <= day && !v.gone && !v.staff).map((v) => [v.key, v]));
  const nameOf = (k) => (active.get(k) || { display: k }).display;
  const nm = (l) => WS.mkText(config, l);
  const diary = (k, text) => { const L = S.life[k], d = L && L.diary && L.diary[L.diary.length - 1]; if (d && d.day === day) d.text += text; };
  const stats = { posted: 0, traded: 0, returned: 0, expired: 0, exTraded: 0 };
  // 渡す（入らない分は受け取り箱へ）
  const give = (k, items) => {
    const L = S.life[k];
    const over = L ? WS.mkGive(config, L, items) : items.map((x) => x.slice());
    if (over.length) { const b = M.box[k] || (M.box[k] = []); for (const [it, n] of over) { const e = b.find((x) => x[0] === it); if (e) e[1] += n; else b.push([it, n]); } }
    return over;
  };
  const back = (k, items, why) => { const over = give(k, items); stats.returned++; diary(k, `${why}、あずけていた${nm(items)}が返ってきた。${over.length ? '持ち物がいっぱいなので受け取り箱に入れた。' : ''}`); };
  // 受け取り箱から、入る分だけ持ち物へ
  for (const [k, items] of Object.entries(M.box)) {
    const L = S.life[k];
    if (!L || !active.has(k)) continue;
    const over = WS.mkGive(config, L, items);
    if (over.length) M.box[k] = over; else delete M.box[k];
  }
  const cnt = (d, k) => { const m = M.cnt[d] || (M.cnt[d] = {}); const c = m[k] || (m[k] = [0, 0, 0]); if (c.length < 3) c.push(0); return c; }; // [掲示板に出した数, 受けた数, マーケットの注文の数]
  // マーケット（取引所）：決まった取引（値段の動きのもと）。exDone は品・数・1 個の値段だけ（だれかは書かない）
  M.exDone = Array.isArray(M.exDone) ? M.exDone : []; M.exHist = M.exHist && typeof M.exHist === 'object' ? M.exHist : {};
  const exToday = [];
  const exDeal = (it, n, u) => { const t = { it, n, u, day, date: date || null }; M.exDone.push(t); exToday.push(t); stats.exTraded++; };
  const net = (c) => WS.exNet(config, c);
  list.sort((a, b) => String(a.op.at || '').localeCompare(String(b.op.at || '')));
  for (const { k, op } of list) {
    if (M.seen[op.id] != null) continue;
    const r = results[op.id];
    if (!r) continue; // 工房がまだ見ていない（次の朝に）
    M.seen[op.id] = day;
    if (!r.ok) continue; // あずけられなかった（足りない等）。何も動いていない
    const me = active.get(k), d = jstDate(op.at) || date, c = cnt(d, k), joined = me && me.joinedDay + K.fromDay - 1 <= day;
    if (op.t === 'mpost' && op.ex) { // マーケットの注文（品 ⇄ コイン）
      const ok = X.on && joined && !WS.exBad(config, op) && M.posts.filter((p) => p.by === k && p.ex).length < X.open && c[2] < X.perDay && !M.posts.some((p) => p.id === op.pid);
      if (!ok) { back(k, op.give, 'マーケットの決まりに合わなかったので'); continue; }
      c[2]++; stats.posted++;
      M.posts.push({ id: op.pid, ex: 1, by: k, to: null, give: op.give, want: op.want, at: op.at || null, day, until: day + X.days });
      const o = WS.exOrder(op);
      diary(k, `マーケットに${nm([[o.item, o.n]])}の${o.side === 'sell' ? '出品' : '買い注文'}を出した（1 個 ${o.unit} コイン）。`);
    } else if (op.t === 'mpost') {
      const ok = joined && M.posts.filter((p) => p.by === k && !p.ex).length < K.open && c[0] < K.postPerDay &&
        (op.to == null || (op.to !== k && active.has(op.to))) && !M.posts.some((p) => p.id === op.pid);
      if (!ok) { back(k, op.give, 'トレードの決まりに合わなかったので'); continue; }
      c[0]++; stats.posted++;
      M.posts.push({ id: op.pid, by: k, to: op.to || null, give: op.give, want: op.want, at: op.at || null, day, until: day + K.days });
      diary(k, `掲示板に「${nm(op.give)} → ${nm(op.want)}」のトレードを出した${op.to ? `（${nameOf(op.to)}さんへ）` : ''}。`);
    } else if (op.t === 'mcancel') {
      const i = M.posts.findIndex((p) => p.id === op.pid && p.by === k);
      if (i < 0) continue; // もう成立した・期限で返った
      const [p] = M.posts.splice(i, 1);
      if (p.ex) c[2]++;
      back(k, p.give, p.ex ? 'マーケットの注文を取り下げたので' : 'トレードを取り下げたので');
    } else { // mtake
      const i = M.posts.findIndex((p) => p.id === op.pid);
      const p = i >= 0 ? M.posts[i] : null;
      const ok = p && me && p.by !== k && (!p.to || p.to === k) && active.has(p.by) && joined && (p.ex ? X.on && c[2] < X.perDay : c[1] < K.takePerDay) && JSON.stringify(op.pay) === JSON.stringify(p.want);
      if (!ok) { back(k, op.pay, p ? (p.ex ? 'マーケットの取引が成立しなかったので' : 'トレードが成立しなかったので') : (op.ex ? 'マーケットの注文はほかの人と先に決まっていたので' : 'トレードはほかの人と先に決まっていたので')); continue; }
      if (p.ex) c[2]++; else c[1]++;
      stats.traded++;
      M.posts.splice(i, 1);
      if (p.ex) { // 1 件まるごと。コインを受け取る側から手数料を引く
        const o = WS.exOrder(p), feeL = (l) => l.map(([it, n]) => [it, it === WS.MK_COIN ? net(n) : n]);
        const o1 = give(k, feeL(p.give)), o2 = give(p.by, feeL(p.want));
        exDeal(o.item, o.n, o.unit);
        diary(k, `マーケットで${nm([[o.item, o.n]])}を${o.side === 'sell' ? '買った' : '売った'}（1 個 ${o.unit} コイン）。${o1.length ? '入りきらない分は受け取り箱に入れた。' : ''}`);
        diary(p.by, `マーケットの${o.side === 'sell' ? '出品' : '買い注文'}が決まった（${nm([[o.item, o.n]])}・1 個 ${o.unit} コイン）。${o2.length ? '入りきらない分は受け取り箱に入れた。' : ''}`);
        continue;
      }
      const o1 = give(k, p.give), o2 = give(p.by, p.want);
      const A = nameOf(p.by), B = nameOf(k);
      hist('trade', `${A}さんと${B}さんがトレードした（${nm(p.give)} と ${nm(p.want)}）。`, { who: [p.by, k], give: p.give, want: p.want });
      diary(p.by, `${B}さんとトレードして、${nm(p.want)}をもらった。${o2.length ? '入りきらない分は受け取り箱に入れた。' : ''}`);
      diary(k, `${A}さんとトレードして、${nm(p.give)}をもらった。${o1.length ? '入りきらない分は受け取り箱に入れた。' : ''}`);
      M.done.push({ id: p.id, by: p.by, with: k, to: p.to || null, give: p.give, want: p.want, day, date: date || null });
    }
  }
  // マーケット：値段の合う出品（安い順）と買い注文（高い順）を決める。値段は先に出ていた方。数が合わない時は残りが並んだまま
  if (X.on) {
    const live = (p) => p.ex && active.has(p.by);
    const items = [...new Set(M.posts.filter(live).map((p) => (WS.exOrder(p) || {}).item).filter(Boolean))].sort();
    const older = (a, b) => (a.day - b.day) || String(a.at || '').localeCompare(String(b.at || ''));
    for (const it of items) {
      for (let guard = 0; guard < 500; guard++) {
        const os = M.posts.filter(live).map((p) => ({ p, o: WS.exOrder(p) })).filter((x) => x.o && x.o.item === it);
        const s = os.filter((x) => x.o.side === 'sell').sort((a, b) => a.o.unit - b.o.unit || older(a.p, b.p))[0];
        const b = os.filter((x) => x.o.side === 'buy' && (!s || x.p.by !== s.p.by)).sort((a, b2) => b2.o.unit - a.o.unit || older(a.p, b2.p))[0];
        if (!s || !b || s.o.unit > b.o.unit) break;
        const q = Math.min(s.o.n, b.o.n), u = older(s.p, b.p) <= 0 ? s.o.unit : b.o.unit;
        const o1 = give(s.p.by, [[WS.MK_COIN, net(u * q)]]);
        const o2 = give(b.p.by, [[it, q], ...((b.o.unit - u) * q > 0 ? [[WS.MK_COIN, (b.o.unit - u) * q]] : [])]); // 高く出していた分は返す
        const cut = (x, left) => { if (left <= 0) { M.posts.splice(M.posts.indexOf(x.p), 1); return; } x.p.give = x.o.side === 'sell' ? [[it, left]] : [[WS.MK_COIN, x.o.unit * left]]; x.p.want = x.o.side === 'sell' ? [[WS.MK_COIN, x.o.unit * left]] : [[it, left]]; };
        cut(s, s.o.n - q); cut(b, b.o.n - q);
        exDeal(it, q, u);
        diary(s.p.by, `マーケットで${nm([[it, q]])}が売れた（1 個 ${u} コイン）。${o1.length ? '入りきらない分は受け取り箱に入れた。' : ''}`);
        diary(b.p.by, `マーケットで${nm([[it, q]])}を買えた（1 個 ${u} コイン）。${o2.length ? '入りきらない分は受け取り箱に入れた。' : ''}`);
      }
    }
  }
  // 期限・いなくなった人の募集は返す
  M.posts = M.posts.filter((p) => {
    if (p.until > day && active.has(p.by) && (!p.to || active.has(p.to)) && (!p.ex || X.on)) return true;
    stats.expired++; back(p.by, p.give, p.ex ? `マーケットの注文の期限（${X.days} 日）が来たので` : p.until <= day ? `トレードの期限（${K.days} 日）が来たので` : 'トレードの相手が島にいないので');
    return false;
  });
  // マーケットの値動き：品ごとに 1 日 1 行 [日付, 平均, 数, 安い, 高い]（keepDays 日分）
  const byIt = {};
  for (const t of exToday) (byIt[t.it] || (byIt[t.it] = [])).push(t);
  for (const [it, ts] of Object.entries(byIt)) {
    const H = M.exHist[it] || (M.exHist[it] = []), dk = date || String(day);
    let row = H.find((r) => r[0] === dk);
    const prevN = row ? row[2] : 0, prevSum = row ? row[1] * row[2] : 0;
    const n = ts.reduce((a, t) => a + t.n, 0), sum = ts.reduce((a, t) => a + t.u * t.n, 0);
    if (!row) { row = [dk, 0, 0, Infinity, 0]; H.push(row); }
    row[2] = prevN + n; row[1] = Math.round(((prevSum + sum) / row[2]) * 10) / 10;
    row[3] = Math.min(row[3], ...ts.map((t) => t.u)); row[4] = Math.max(row[4], ...ts.map((t) => t.u));
    M.exHist[it] = H.slice(-X.keepDays);
  }
  M.exDone = M.exDone.slice(-X.keepDone);
  M.done = M.done.slice(-K.keepDone);
  for (const [id, d] of Object.entries(M.seen)) if (!(d >= day - 10)) delete M.seen[id];
  for (const d of Object.keys(M.cnt).sort().slice(0, -4)) delete M.cnt[d];
  M.day = day; M.date = date || null; M.at = new Date(+now).toISOString();
  S.market = M;
  return stats;
}

module.exports = { stepMarket };

'use strict';
// トレード（掲示板。島があずかる）の毎日の更新。tools/sim.js が工房（tools/workshop.js）のすぐあとに呼ぶ。決まりは js/workshop.js の「トレード」。
//   受け口（/play/trade）が工房と同じ列（wk:）に積んだ頼みを、時刻の順に見る。持ち物からあずけるのは工房（applyOp）がもうした：
//   ・mpost（出す）：工房で give をあずけられた物だけ、掲示板に並べる（決まりに合わなければ返す）
//   ・mtake（受ける）：工房で pay（ほしい物）をあずけられた物だけ。募集がまだあれば、押した時刻が早い 1 人と入れかえる。間に合わなかった人には pay を返す
//   ・mcancel（取り下げ）：まだ掲示板にあれば give を返す
//   ・期限（market.days 日）が来た募集は、自動で取り下げて返す
//   返す・届く物が持ち物に入りきらない時は「受け取り箱」（box）にためて、次の朝から入れる（消えない）
//   data/market.json（公開）：{ day, date, at, posts: [{ id, by, to, give, want, at, day, until }], done: [{ id, by, with, give, want, day, date }], box: { 村人: [[物, 数]] }, seen: { 頼みの id: 日 }, cnt: { 日付: { 村人: [出した数, 受けた数] } } }
const WS = require('../js/workshop.js');

const jstDate = (iso) => { const t = Date.parse(iso || ''); return Number.isFinite(t) ? new Date(t + 9 * 3600e3).toISOString().slice(0, 10) : ''; };

function stepMarket(S, { day, date, play = null, hist = () => {}, now = Date.now() }) {
  const config = S.config, K = WS.mkCfg(config);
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
  const stats = { posted: 0, traded: 0, returned: 0, expired: 0 };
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
  const cnt = (d, k) => { const m = M.cnt[d] || (M.cnt[d] = {}); return m[k] || (m[k] = [0, 0]); };
  list.sort((a, b) => String(a.op.at || '').localeCompare(String(b.op.at || '')));
  for (const { k, op } of list) {
    if (M.seen[op.id] != null) continue;
    const r = results[op.id];
    if (!r) continue; // 工房がまだ見ていない（次の朝に）
    M.seen[op.id] = day;
    if (!r.ok) continue; // あずけられなかった（足りない等）。何も動いていない
    const me = active.get(k), d = jstDate(op.at) || date, c = cnt(d, k);
    if (op.t === 'mpost') {
      const ok = me && me.joinedDay + K.fromDay - 1 <= day && M.posts.filter((p) => p.by === k).length < K.open && c[0] < K.postPerDay &&
        (op.to == null || (op.to !== k && active.has(op.to))) && !M.posts.some((p) => p.id === op.pid);
      if (!ok) { back(k, op.give, 'トレードの決まりに合わなかったので'); continue; }
      c[0]++; stats.posted++;
      M.posts.push({ id: op.pid, by: k, to: op.to || null, give: op.give, want: op.want, at: op.at || null, day, until: day + K.days });
      diary(k, `掲示板に「${nm(op.give)} → ${nm(op.want)}」のトレードを出した${op.to ? `（${nameOf(op.to)}さんへ）` : ''}。`);
    } else if (op.t === 'mcancel') {
      const i = M.posts.findIndex((p) => p.id === op.pid && p.by === k);
      if (i < 0) continue; // もう成立した・期限で返った
      const [p] = M.posts.splice(i, 1);
      back(k, p.give, 'トレードを取り下げたので');
    } else { // mtake
      const i = M.posts.findIndex((p) => p.id === op.pid);
      const p = i >= 0 ? M.posts[i] : null;
      const ok = p && me && p.by !== k && (!p.to || p.to === k) && active.has(p.by) && me.joinedDay + K.fromDay - 1 <= day && c[1] < K.takePerDay && JSON.stringify(op.pay) === JSON.stringify(p.want);
      if (!ok) { back(k, op.pay, p ? 'トレードが成立しなかったので' : 'トレードはほかの人と先に決まっていたので'); continue; }
      c[1]++; stats.traded++;
      M.posts.splice(i, 1);
      const o1 = give(k, p.give), o2 = give(p.by, p.want);
      const A = nameOf(p.by), B = nameOf(k);
      hist('trade', `${A}さんと${B}さんがトレードした（${nm(p.give)} と ${nm(p.want)}）。`, { who: [p.by, k], give: p.give, want: p.want });
      diary(p.by, `${B}さんとトレードして、${nm(p.want)}をもらった。${o2.length ? '入りきらない分は受け取り箱に入れた。' : ''}`);
      diary(k, `${A}さんとトレードして、${nm(p.give)}をもらった。${o1.length ? '入りきらない分は受け取り箱に入れた。' : ''}`);
      M.done.push({ id: p.id, by: p.by, with: k, to: p.to || null, give: p.give, want: p.want, day, date: date || null });
    }
  }
  // 期限・いなくなった人の募集は返す
  M.posts = M.posts.filter((p) => {
    if (p.until > day && active.has(p.by) && (!p.to || active.has(p.to))) return true;
    stats.expired++; back(p.by, p.give, p.until <= day ? `トレードの期限（${K.days} 日）が来たので` : 'トレードの相手が島にいないので');
    return false;
  });
  M.done = M.done.slice(-K.keepDone);
  for (const [id, d] of Object.entries(M.seen)) if (!(d >= day - 10)) delete M.seen[id];
  for (const d of Object.keys(M.cnt).sort().slice(0, -4)) delete M.cnt[d];
  M.day = day; M.date = date || null; M.at = new Date(+now).toISOString();
  S.market = M;
  return stats;
}

module.exports = { stepMarket };

// 4桁くじ（kuji.html・ためし）の決まり。受け口（tools/webhook/worker.mjs の「4桁くじ」）と同じ数・同じ計算（tests/kuji_tests.js で同じか確かめる）
//   0000〜9999 から番号をえらんで 1 口 price 枚。1 回の抽せんに max 口まで。hour 時（日本時間）に 1 日 1 回、みんな同じ番号。
//   config.kuji の from が最初・to が最後の抽せんの日。from と to が同じなら 1 回きり（元日だけ）。to のあとは買えない（next が null）
//   当せん番号・当たり・島コインは受け口が決める。画面は出すだけ
export const KUJI_DEF = { price: 10, max: 5, hour: 21, keep: 30, pay: [10000, 1000, 500, 200] };
export function kujiCfg(c) {
  const o = c && typeof c === 'object' ? c : {}, int = (x, a, b, d) => (Number.isInteger(x) && x >= a && x <= b ? x : d);
  return { on: !!o.on, from: /^\d{4}-\d{2}-\d{2}$/.test(o.from || '') ? o.from : '', to: /^\d{4}-\d{2}-\d{2}$/.test(o.to || '') ? o.to : '', price: int(o.price, 1, 1000, KUJI_DEF.price), max: int(o.max, 1, 20, KUJI_DEF.max), hour: int(o.hour, 0, 23, KUJI_DEF.hour), keep: int(o.keep, 3, 60, KUJI_DEF.keep),
    pay: Array.isArray(o.pay) && o.pay.length === 4 && o.pay.every((x) => Number.isInteger(x) && x >= 0 && x <= 100000) ? [...o.pay] : [...KUJI_DEF.pay] };
}
export const kujiOk = (s) => typeof s === 'string' && /^[0-9]{4}$/.test(s);
export function kujiRank(win, n) { // 0 はずれ・1〜4 等（1 口に 1 つだけ。上の賞）
  if (!kujiOk(win) || !kujiOk(n)) return 0;
  if (n === win) return 1;
  if (n.slice(1) === win.slice(1)) return 2;
  if ([...n].sort().join('') === [...win].sort().join('')) return 3;
  return n.slice(2) === win.slice(2) ? 4 : 0;
}
export const kujiAdd = (d, k) => new Date(Date.parse(d + 'T00:00:00Z') + k * 86400e3).toISOString().slice(0, 10);
export const kujiLast = (nowMs, hour) => new Date(nowMs + (9 - hour) * 3600e3).toISOString().slice(0, 10); // いちばん新しい、抽せんが終わった日
export const kujiAt = (d, hour) => Date.parse(d + 'T00:00:00Z') + (hour - 9) * 3600e3; // その日の抽せんの時刻
export const kujiNext = (last, from, to = '') => { const n = kujiAdd(last, 1), d = from && from > n ? from : n; return to && d > to ? '' : d; }; // つぎの抽せんの日（from より前は from の日。それまでに買った分は全部その日に入る。to より後は '' ＝ もう終わり）

// ---------- ここから下は画面だけ ----------
export const RANKS = [['1等', '4桁ぴったり'], ['2等', '下3桁が同じ'], ['3等', '数字は同じで順番ちがい'], ['4等', '下2桁が同じ']];
// 見せてよい人：管理者（staff）・手元の確かめ（localhost）・config.kuji.on の時のログインした村人
export const canPlay = ({ local, staff, villager, cfgOn }) => !!(local || staff || (villager && cfgOn));
export const randNum = (rnd = Math.random) => String(Math.floor(rnd() * 10000)).padStart(4, '0');
// おまかせ：もう持っている番号とは別の番号を k 個
export function pickNums(k, have = [], rnd = Math.random) {
  const out = [];
  for (let i = 0; i < 2000 && out.length < k; i++) { const n = randNum(rnd); if (!have.includes(n) && !out.includes(n)) out.push(n); }
  return out;
}
export const left = (ms) => { const s = Math.max(0, Math.ceil(ms / 1000)), p = (x) => String(x).padStart(2, '0'); return `${p(Math.floor(s / 3600))}:${p(Math.floor(s / 60) % 60)}:${p(s % 60)}`; };
export const dayGap = (a, b) => Math.round((Date.parse(b + 'T00:00:00Z') - Date.parse(a + 'T00:00:00Z')) / 86400e3); // a から b まで何日
export const md = (d) => { const m = /^\d{4}-(\d{2})-(\d{2})$/.exec(d || ''); return m ? `${+m[1]}/${+m[2]}` : ''; };
// どの数字が合っているか（結果の画面で光らせる）。3等は 4 つとも
export function hits(win, n) {
  const r = kujiRank(win, n);
  return r === 1 || r === 3 ? [1, 1, 1, 1] : r === 2 ? [0, 1, 1, 1] : r === 4 ? [0, 0, 1, 1] : [0, 0, 0, 0];
}

// 見本の受け口（localhost）：同じ決まりで、この画面の中だけで動く（保存しない・どこにも送らない）
//   見本の時計は進められる（skip）。当せん番号は見本だけ乱数
export function demoBackend(cfg, { nowFn = Date.now, rnd = Math.random, coin = 500, seed = true, win = null } = {}) {
  const K = kujiCfg(cfg), nums = new Map(), u = {}; let off = 0, have = coin;
  const now = () => nowFn() + off;
  const numOf = (d) => { if (!nums.has(d)) nums.set(d, randNum(rnd)); return nums.get(d); };
  const hist = [];
  const draw = () => {
    const last0 = kujiLast(now(), K.hour), last = K.to && K.to < last0 ? K.to : last0;
    if (K.from && last < K.from) return; // はじめての抽せんの前：番号はまだ 1 つもない
    if (!hist.length && seed && !K.from) for (let i = 6; i >= 1; i--) { const d = kujiAdd(last, -i), sold = 60 + Math.floor(rnd() * 120); hist.unshift({ d, n: numOf(d), w: [0, rnd() < 0.15 ? 1 : 0, rnd() < 0.2 ? 1 : 0, Math.floor(rnd() * 3)], sold, ppl: Math.ceil(sold / 3.4) }); }
    if (hist.length && hist[0].d >= last) return;
    for (let d = hist.length ? kujiAdd(hist[0].d, 1) : K.from || last; d <= last; d = kujiAdd(d, 1)) {
      const w = [0, 0, 0, 0], t = (u[d] || {}).t || [], sold = 80 + Math.floor(rnd() * 90) + t.length;
      for (const n of t) { const r = kujiRank(numOf(d), n); if (r) w[r - 1]++; }
      w[3] += Math.floor(rnd() * 3); hist.unshift({ d, n: numOf(d), w, sold, ppl: Math.ceil(sold / 3.4) });
    }
  };
  const view = (extra = {}) => {
    draw();
    const last = kujiLast(now(), K.hour), next = kujiNext(last, K.from, K.to);
    const mine = Object.keys(u).filter((d) => d <= last).sort().reverse().map((d) => { const n = numOf(d), rk = u[d].t.map((x) => kujiRank(n, x)); return { d, n, t: [...u[d].t], rk, sum: rk.reduce((a, r) => a + (r ? K.pay[r - 1] : 0), 0), g: u[d].g ? 1 : 0 }; });
    return { coin: have, kuji: { ready: 1, price: K.price, max: K.max, hour: K.hour, pay: K.pay, now: now(), to: K.to, next: next ? { d: next, at: kujiAt(next, K.hour), mine: [...((u[next] || {}).t || [])] } : null, hist: hist.slice(0, 10).map((x) => ({ ...x, w: [...x.w] })), mine, ...extra } };
  };
  const api = async (body) => {
    if (!body || body.act === 'hi') return view();
    const last = kujiLast(now(), K.hour), next = kujiNext(last, K.from, K.to);
    if (body.act === 'buy') {
      if (!next) throw new Error('くじは終わりました');
      const e = (u[next] = u[next] || { t: [] }), L = body.nums || [];
      if (body.d !== next) throw new Error('抽せんの時間をすぎました');
      if (!L.length || !L.every(kujiOk) || new Set(L).size !== L.length) throw new Error('bad op');
      if (L.some((n) => e.t.includes(n))) throw new Error('その番号はもう買ってあります');
      if (e.t.length + L.length > K.max) throw new Error('limit');
      if (have < K.price * L.length) throw new Error('島コインが足りない');
      have -= K.price * L.length; e.t.push(...L);
      return view({ bought: L });
    }
    if (body.act === 'get') { const x = view().kuji.mine.find((m) => m.d === body.d); if (!x) throw new Error('bad op'); if (x.g || !x.sum) return view({ got: 0 }); u[body.d].g = 1; have += x.sum; return view({ got: x.sum }); }
    return view();
  };
  // 見本だけ：つぎの抽せんまで時計を進める（win をきめておける）
  api.skip = (n) => { const next = kujiNext(kujiLast(now(), K.hour), K.from, K.to); if (!next) return view(); if (n || win) nums.set(next, n || win); off += kujiAt(next, K.hour) - now() + 1000; return view(); };
  api.next = () => kujiNext(kujiLast(now(), K.hour), K.from, K.to);
  return api;
}

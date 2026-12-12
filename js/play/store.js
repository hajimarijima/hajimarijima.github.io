// 遊びの記録（1 日の回数・釣った物・おてつだいのみんなの合計・宝箱をいちばんに見つけた人）と、工房（持ち物・チェストへ送る・作る・交換・宝箱）。
// 本番（自分の村人とつながった 'live'）は受け口（Worker・tools/webhook/worker.mjs の 5)・8)）に印を付けて送り、Worker が数えて KV に記録する。
//   激レア・宝箱の中身の抽選も Worker。持ち物を本当に動かすのは毎日の更新（tools/workshop.js）。画面は Worker の答えを見せるだけ。
// 見本（?demo-me=1）と、つながっていない時は、その場だけ（何も保存しない・どこにも送らない）。
import { playCfg, jstDate, emptyDay, demoChoreTotal } from './rules.js';
import { api } from '../mine.js';
import { simulate, applyOp, rollBox, boxStrip, rollLegend, wsCfg, boxTiers, rollStone, rollHoles, rerollMods, gearOf, gearStats, gearBoost, gearCfg, caveRun, caveCfg, gardenCfg, gardenRun, dayNo, mkHave, MK_COIN, toolLv, toolFx, rarePick, TOOL_CHORE } from '../workshop.js';

export function makeStore(W, L = {}) {
  const config = (W && W.config) || {};
  const P = playCfg(config);
  if (W && W.mode === 'live') return liveStore(config, P, W.me || {});
  return memStore(config, P, W && W.mode === 'demo' ? 'demo' : 'guest', L);
}

// 見本の持ち物（その場だけ。遊ぶと少しずつ増える）
const DEMO_GAINS = [['fish_aji', 5], ['fish_saba', 4], ['log', 6], ['cobble', 10], ['berry', 9], ['old_coin', 2], ['treasure_box', 2], ['leather', 8], ['iron', 6], ['gold', 3], ['diamond', 2]];
function memStore(config, P, mode, L) {
  const date = jstDate();
  const day = emptyDay(), fish = [];
  let mine = 0;
  const L0 = { ...L, inv: (L.inv || []).map((s) => (s ? { ...s } : null)), slots: Math.max(L.slots || 3, 16) }; // 見本は枠を多めに（見本の持ち物 11 種のあとでも、作業台で道具を作れるように）
  const gains = DEMO_GAINS.map((g) => g.slice()), ops = [], donated = [], farm = { plots: [], done: [], who: null };
  let n = 0, sid = 0;
  const nid = () => 'dm' + Date.now().toString(36).slice(-5) + ++sid;
  // 見本の防具とストーン：石を 3 つとかけら 30 個から（その場だけ）
  //   見本は色ちがい（緑・青・紫）のくらしの石にして、セット効果まで見られるようにする（本番の出かたは受け口の抽選）
  const fixed = (...v) => { let i = 0; return () => (i < v.length ? v[i++] : Math.random()); };
  if (mode === 'demo' && !L0.kit) L0.kit = { armor: [], on: {}, stones: [[0.7, 0.9, 0.5, 0.85], [0.9, 0.9, 0.5, 0.6], [0.97, 0.9, 0.5, 0.3]].map((v) => rollStone(config, fixed(...v), nid())), shards: 30, sf: 0 };
  if (mode === 'demo' && L0.coin == null) L0.coin = 1500; // 見本：道具のレベル上げを試せる島コイン（その場だけ）
  const cur = () => simulate(config, L0, gains, ops).L;
  let rareNow = null; // レア狙い：今の回の魚（受け口と同じく、何度見ても同じ）
  const view = () => { const s = simulate(config, L0, gains, ops); return { inv: s.L.inv, slots: s.L.slots, kit: s.L.kit || null, tools: s.L.tools || {}, coin: mkHave(s.L, null, MK_COIN), ops: ops.map((o, i) => ({ ...o, ok: s.results[i].ok, why: s.results[i].why || null })), gains, left: Math.max(0, wsCfg(config).perDay - ((seen) => ops.filter((o) => !['gain', 'wear', 'socket', 'unsocket', 'mpost', 'mtake', 'mcancel'].includes(o.t) && (!o.b || (!seen.has(o.b) && seen.add(o.b)))).length)(new Set())), perDay: wsCfg(config).perDay, demo: true }; };
  const force = (k) => (typeof window !== 'undefined' ? window[k] : undefined);
  const stoneDrop = (src) => { const f = force('__stoneForce'); const st = gearStats(config, cur().kit); return f || Math.random() < gearCfg(config).drop[src] * gearBoost(st, 'u_find') ? rollStone(config, Math.random, nid()) : null; };
  // 受け口と同じく、穴の数・新しいモッドはここで決める（見本だけ window.__holesForce で穴の数を決められる）
  const prep = (op) => {
    if (op.t === 'armor') { const f = force('__holesForce'); op = { t: 'armor', part: op.part, mat: op.mat, holes: Number.isInteger(f) ? f : rollHoles(config, Math.random), aid: nid() }; }
    if (op.t === 'reroll') { const F = gearOf(cur()), s = [...F.stones, ...F.armor.flatMap((a) => a.st.filter(Boolean))].find((x) => x.id === op.stone), lock = op.lock || null; if (s) { op = { t: 'reroll', stone: s.id, mods: rerollMods(config, s, lock, Math.random) }; if (lock) op.lock = lock; } }
    return op;
  };
  const push = (op0) => {
    const op = prep(op0);
    const s = simulate(config, L0, gains, ops), r = applyOp(config, s.L, op, null);
    if (!r.ok) throw Object.assign(new Error(r.why), { code: 'cannot' });
    op.id = 'demo' + ++n; op.at = new Date().toISOString(); ops.push(op);
    return { op, text: r.text, ...view() };
  };
  const st = {
    mode, date, P, last: {},
    async today() { return { ...day }; },
    async useFish(res) {
      if (day.fish >= P.fishPerDay) throw new Error('きょうの回数はおしまいです');
      day.fish++; st.last = {};
      if (res) { fish.push([res.item, res.cm ?? 0]); gains.push([res.item, 1]); const lg = rollLegend(config, 'fish', Math.random, gearBoost(gearStats(config, cur().kit), 'fish')); if (lg) { gains.push([lg, 1]); st.last.legend = lg; } const sn = stoneDrop('fish'); if (sn) { ops.push({ id: 'demo' + ++n, t: 'gain', items: [], stones: [sn], src: 'fish', at: new Date().toISOString() }); st.last.stone = sn; } }
      return { ...day };
    },
    // レア狙いの釣り（テスト）：今の回の魚を見る → 釣れた・逃げた
    async rarePeek() { if (day.fish >= P.fishPerDay) throw new Error('きょうの回数はおしまいです'); if (!rareNow) rareNow = rarePick(config, Math.random, toolLv(cur(), 'rod')); return { rare: rareNow, rod: toolLv(cur(), 'rod') }; },
    async useRare(ok) { if (day.fish >= P.fishPerDay) throw new Error('きょうの回数はおしまいです'); const pk = rareNow || (await st.rarePeek()).rare; rareNow = null; day.fish++; st.last = {}; if (ok) { fish.push([pk.item, pk.cm]); gains.push([pk.item, 1]); } return { ...day }; },
    async useChore(kind) { if (day.chores >= P.chorePerDay) throw new Error('きょうの回数はおしまいです'); day.chores++; mine++; st.last = {}; const TC = TOOL_CHORE[kind], ex = TC ? toolFx(config, TC[0], toolLv(cur(), TC[0])).extra : 0; if (ex > 0) { gains.push([TC[1], ex]); st.last.bonus = [TC[1], ex]; } if (day.chores === P.chorePerDay) { gains.push(['treasure_box', 1]); st.last.box = 1; } return { ...day }; },
    async choreTotal() { return demoChoreTotal(date, P.choreGoal) + mine; },
    async claimTreasure(key) { // 掘った場で宝箱を開ける：中身（宝箱の段の抽選）を持ち物へ。見本だけ window.__boxForce で段を決められる
      st.last = {};
      if (!day.treasure) {
        const lg = rollLegend(config, 'treasure', Math.random); if (lg) st.last.legend = lg;
        const f = typeof window !== 'undefined' && window.__boxForce, ft = f && boxTiers(config).find((x) => x.id === f);
        const g = ft ? { tier: ft.id, item: ft.items[0][0], n: ft.items[0][1] } : rollBox(config, Math.random);
        gains.push([g.item, g.n]); if (lg) gains.push([lg, 1]); st.last.got = [g.item, g.n]; st.last.tier = g.tier;
        const sn = stoneDrop('treasure'); if (sn) { ops.push({ id: 'demo' + ++n, t: 'gain', items: [], stones: [sn], src: 'treasure', at: new Date().toISOString() }); st.last.stone = sn; }
      }
      day.treasure = true; return { first: true, finder: key };
    },
    async catches() { return fish.slice(); },
    // 洞窟の探索（見本はこの端末の中だけで決める。本番は受け口の /play/explore が決める）
    async explore(floor, path) {
      if (day.explore && day.explore.n >= caveCfg(config).perDay) throw new Error('きょうの探索はおしまいです');
      const run = caveRun(config, floor, path, Math.random);
      day.explore = { n: ((day.explore && day.explore.n) || 0) + 1, f: floor, lost: run.lost, items: run.items };
      for (const g of run.items) gains.push(g.slice());
      return run;
    },
    // 博物館の寄贈（見本はこの端末の中だけ。本番は受け口の /play/donate）
    async donations() { const per = (config.museum && config.museum.perDay) || 3; return { donate: { items: donated.slice() }, left: Math.max(0, per - donated.length), perDay: per }; },
    async donate(item) {
      const per = (config.museum && config.museum.perDay) || 3;
      if (donated.length >= per) throw new Error('きょうの寄贈はおしまいです');
      if (donated.some((x) => x.item === item)) throw new Error('きょうはもう寄贈しました');
      donated.push({ id: 'demo' + ++n, item, at: new Date().toISOString() });
      return st.donations();
    },
    // 工房（見本はこの端末の中だけで決める。本番は受け口が決める）
    // 野菜畑（見本はこの端末の中だけ。本番は受け口の /play/farm に、ためた操作をまとめて 1 回で送る）
    farmInit(G, who) { farm.plots = (G && G.plots) || []; farm.who = who; },
    async farm() { const per = gardenCfg(config).perDay; return { plots: farm.plots, today: dayNo(date), date, done: farm.done.slice(), left: Math.max(0, per - farm.done.length), perDay: per, staff: gardenCfg(config).staff.some((s) => s && s.key === farm.who) }; },
    async farmDo(list) {
      const r = gardenRun(config, farm.plots, dayNo(date), list, farm.who, { done: farm.done.length });
      if (!r.ok) throw Object.assign(new Error(r.why), { code: 'cannot' });
      farm.plots = r.plots; farm.done.push(...list.map((o) => ({ id: nid(), ...o, at: new Date().toISOString() })));
      for (const g of r.gains) gains.push(g.slice());
      return { ...(await st.farm()), acts: r.acts, gains: r.gains };
    },
    async shop() { return view(); },
    async dgForge() { return null; }, // 見本：強くする結果は画面で決める（gearhub.js）
    async dgShard(b) { return push(b.do === 'stone' ? { t: 'gain', items: [], stones: [rollStone(config, Math.random, nid())], spend: 10, src: 'dg' } : { t: 'gain', items: [], shards: b.n, src: 'dg' }); }, // 見本はその場だけ
    async shopDo(op) { // { t: 'batch', ops } はぜんぶできる時だけ積む（回数は 1 回分）
      if (op && op.t === 'batch') { const keep = ops.length, bid = 'b' + ++n; try { let j; for (const o of op.ops) { j = push(o); ops[ops.length - 1].b = bid; } return { ...j, ...view() }; } catch (e) { ops.length = keep; throw e; } }
      return push(op);
    },
    // トレード（見本は、この端末の中だけ。本番は受け口の /play/trade）
    async trade(b, board = []) {
      const op = b.do === 'post' ? { t: 'mpost', pid: nid(), give: b.give, want: b.want, ...(b.ex ? { ex: 1 } : b.to ? { to: b.to } : {}) } : { t: b.do === 'take' ? 'mtake' : 'mcancel', pid: b.pid };
      if (op.t !== 'mpost' && board.some((x) => x.id === b.pid && x.ex)) op.ex = 1; // マーケットの注文（受け口と同じ）
      if (op.t === 'mtake') { const p = board.find((x) => x.id === b.pid); if (!p) throw Object.assign(new Error('もうない募集'), { code: 'cannot' }); op.pay = p.want; }
      return push(op);
    },
    async openBox() {
      // 見本だけ：確かめ用に段を決められる（window.__boxForce = 'legend' など。本番は受け口が決めるので効かない）
      const f = typeof window !== 'undefined' && window.__boxForce, ft = f && boxTiers(config).find((x) => x.id === f);
      const g = ft ? { tier: ft.id, item: ft.items[0][0], n: ft.items[0][1] } : rollBox(config, Math.random), sn = stoneDrop('box'), op = { t: 'open', got: [g.item, g.n], tier: g.tier };
      if (sn) op.stone = sn;
      const out = push(op);
      return { ...out, stop: 37, strip: boxStrip(config, Math.random, g, 44, 37), offset: 0.18 + Math.random() * 0.64 };
    },
    async saveSettings() { return null; }, // 見本・つながっていない時は保存しない（その場だけ）
  };
  return st;
}

function liveStore(config, P0, me) {
  let day = { ...emptyDay(), ...(me.day || {}) }, catches = me.catches || [], total = me.choreTotal || 0;
  const P = { ...P0, ...(me.limits || {}) };
  const shopCall = async (path, body) => {
    try { return await api(config, path, body); } catch (e) { if (e.body && e.body.why) throw Object.assign(new Error(e.body.why), { code: 'cannot' }); throw e; }
  };
  const st = {
    mode: 'live', date: me.date || jstDate(), P, last: {},
    async today() { return { ...day }; },
    async useFish(res) {
      const j = await api(config, '/play/fish', res ? { item: res.item, cm: res.cm ?? 0 } : { miss: true });
      day = { ...day, ...j.day }; catches = j.catches || catches; st.last = { legend: j.legend || null, stone: j.stone || null }; return { ...day };
    },
    async useChore(kind) { const j = await api(config, '/play/chore', { kind }); day = { ...day, ...j.day }; total = j.choreTotal ?? total; st.last = { box: j.box || 0, bonus: j.bonus || null }; return { ...day }; },
    async rarePeek() { return api(config, '/play/fish', { rare: 'peek' }); },
    async useRare(ok) { const j = await api(config, '/play/fish', { rare: true, ok: !!ok }); day = { ...day, ...j.day }; catches = j.catches || catches; st.last = {}; return { ...day }; },
    async choreTotal() { return total; },
    async claimTreasure() { const j = await api(config, '/play/treasure', {}); day = { ...day, ...j.day }; st.last = { got: j.got || null, tier: j.tier || null, legend: j.legend || null, stone: j.stone || null }; return { first: !!j.first, finder: j.treasure && j.treasure.villager }; },
    async catches() { return catches.slice(); },
    async explore(floor, path) { const j = await api(config, '/play/explore', { floor, path }); day = { ...day, explore: j.explore }; return j.run; },
    async donations() { return api(config, '/play/donate'); },
    async donate(item) { try { return await api(config, '/play/donate', { item }); } catch (e) { const w = { closed: '博物館はまだ建っていません', 'bad item': '博物館に並べない物です', taken: 'もうほかの人が寄贈しました', again: 'きょうはもう寄贈しました', limit: 'きょうの寄贈はおしまいです', 'no item': '持っていません' }[e.body && e.body.error]; throw w ? new Error(w) : e; } },
    async farm() { return api(config, '/play/farm'); },
    async farmDo(list) { try { return await api(config, '/play/farm', { ops: list }); } catch (e) { const b = e.body || {}; if (b.why) throw Object.assign(new Error(b.why), { code: 'cannot' }); if (b.error === 'closed') throw new Error('野菜畑はまだ準備中です'); throw e; } },
    async shop() { return api(config, '/shop/state'); },
    async shopDo(op) { return shopCall('/shop/do', op); },
    async dgShard(b) { return shopCall('/shop/dgshard', b); },
    async dgForge(b) { return shopCall('/shop/dgshard', b); }, // 冒険の装備を強くする：成功か失敗かは受け口が決める（管理者だけ） // ストーンのかけら：冒険の分を入れる／10 個でストーン（管理者だけ）
    async openBox() { return shopCall('/box/open', {}); },
    async trade(b) { return shopCall('/play/trade', b); },
    // 自分の村人の設定（性別 gender・MBTI mbti など。変えた項目だけ送る）。Worker の /me/settings が KV に 1 回だけ書き、毎日の更新が村人に入れる
    async saveSettings(body) { const j = await api(config, '/me/settings', body); return (j && j.settings) || null; },
  };
  return st;
}

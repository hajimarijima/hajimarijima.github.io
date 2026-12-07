'use strict';
// 野菜畑（テスト）：js/workshop.js の「野菜畑」（決まり）・受け口の /play/farm・tools/garden.js（毎日の更新）・tools/play.js・直売所（工房の sell）・町の 3D と遊ぶの「畑」。tests/run_tests.js から読む
const fs = require('fs');
const path = require('path');
const assert = require('assert');

module.exports = function gardenTests({ t, at, ROOT }) {
  const imp = (f) => import(require('url').pathToFileURL(path.join(ROOT, f)).href);
  const C0 = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'config.json'), 'utf8'));
  const WS = require(path.join(ROOT, 'js', 'workshop.js'));
  const GDN = require(path.join(ROOT, 'tools', 'garden.js'));
  const withStaff = (keys) => { const C = JSON.parse(JSON.stringify(C0)); C.farming.garden.staff = keys.map((key) => ({ key, name: key })); C.farming.garden.on = true; return C; };
  const D = (s) => WS.dayNo(s);

  t('野菜畑：決まり（5 つの野菜・値段・係 2 人・季節で育つ日数・段階は日数で決まる）', () => {
    const G = WS.gardenCfg(C0);
    assert.strictEqual(G.on, true);
    assert.deepStrictEqual(Object.keys(G.crops).sort(), ['carrot', 'potato', 'pumpkin', 'tomato', 'turnip']);
    assert.deepStrictEqual(G.staff.map((s) => s.name), ['yuto_0104_saiko', 'otter.4957139']);
    for (const c of Object.keys(G.crops)) { assert.ok(C0.items[c] && C0.items[c].price > 0, '値段：' + c); assert.ok(fs.existsSync(path.join(ROOT, 'icons', c + '.png')), '絵：' + c); assert.ok(WS.sellPrice(C0, c) > 0); }
    assert.strictEqual(WS.sellPrice(C0, 'log'), 0, '野菜でない物は直売所で売れない');
    assert.strictEqual(WS.sellPrice(C0, 'toString'), 0);
    // 冬はにんじん 6 日（5 × 1.2）、夏のかぶは 5 日
    assert.strictEqual(WS.vegDays(C0, 'carrot', 'winter'), 6); assert.strictEqual(WS.vegDays(C0, 'turnip', 'summer'), 5); assert.strictEqual(WS.vegDays(C0, 'potato', 'winter'), 6);
    const sown = D('2026-12-04'), p = { id: 'g0', crop: 'carrot', sown, tilled: sown, wet: [] };
    const st = (d) => WS.vegStage(C0, p, sown + d).st;
    assert.deepStrictEqual([0, 1, 2, 3, 5, 6, 9].map(st), ['seed', 'sprout', 'sprout', 'grow', 'grow', 'ripe', 'ripe']);
    // 水を 2 日やると 1 日早く実る（きょうの水はあしたから）
    const w = { ...p, wet: [sown, sown + 1] };
    assert.strictEqual(WS.vegStage(C0, w, sown + 5).st, 'ripe'); assert.strictEqual(WS.vegStage(C0, { ...p, wet: [sown + 4] }, sown + 4).need, 6);
    assert.strictEqual(WS.vegStage(C0, { id: 'g1', tilled: null, crop: null }, sown).st, 'grass');
    assert.strictEqual(WS.vegStage(C0, { id: 'g1', tilled: sown, crop: null }, sown).st, 'tilled');
    // 収穫の数は同じ区画・同じ日なら同じ（範囲の中）。よく水をやると 1 つ多い
    const n1 = WS.vegYield(C0, p, sown + 6), n2 = WS.vegYield(C0, p, sown + 7);
    assert.strictEqual(n1, n2); assert.ok(n1 >= 3 && n1 <= 5);
    assert.strictEqual(WS.vegYield(C0, { ...p, wet: [sown, sown + 1, sown + 2, sown + 3] }, sown + 6), n1 + 1);
  });

  t('野菜畑：頼みの形と当て方（水やりはだれでも・耕す/まく/収穫は係の自分の区画・1 日の回数）', () => {
    const C = withStaff(['yuto', 'otter']), today = D('2026-12-04');
    assert.strictEqual(WS.gardenShapeBad(C, []), 'bad op');
    assert.strictEqual(WS.gardenShapeBad(C, [{ t: 'sow', plot: 'g0', crop: 'toString' }]), 'bad op', 'Object の名前は野菜でない');
    assert.strictEqual(WS.gardenShapeBad(C, [{ t: 'water', plot: 0 }]), 'bad op');
    assert.strictEqual(WS.gardenShapeBad(C, [{ t: 'water', plot: 'g0', crop: 'carrot' }]), 'bad op');
    assert.strictEqual(WS.gardenShapeBad(C, [{ t: 'dig', plot: 'g0' }]), 'bad op');
    assert.strictEqual(WS.gardenShapeBad(C, Array.from({ length: 13 }, () => ({ t: 'water', plot: 'g0' }))), 'bad op');
    assert.strictEqual(WS.gardenShapeBad(C, [{ t: 'sow', plot: 'g3', crop: 'tomato' }, { t: 'water', plot: 'g0' }]), null);
    const plots = [
      { id: 'g0', owner: 'yuto', crop: 'carrot', sown: today - 2, tilled: today - 2, wet: [] },
      { id: 'g1', owner: 'otter', crop: null, sown: null, tilled: null, wet: [] },
      { id: 'g2', owner: 'yuto', crop: 'turnip', sown: today - 9, tilled: today - 9, wet: [] },
      { id: 'g3', owner: 'yuto', crop: null, sown: null, tilled: null, wet: [] },
    ];
    let r = WS.gardenRun(C, plots, today, [{ t: 'water', plot: 'g0' }], 'amy');
    assert.ok(r.ok, 'だれでも水やり'); assert.deepStrictEqual(r.plots[0].wet, [today]); assert.deepStrictEqual(plots[0].wet, [], 'もとの区画は書きかえない');
    assert.strictEqual(WS.gardenRun(C, r.plots, today, [{ t: 'water', plot: 'g0' }], 'bob').why, 'きょうはもう水をやった');
    assert.match(WS.gardenRun(C, plots, today, [{ t: 'till', plot: 'g3' }], 'amy').why, /畑の係だけ/);
    assert.strictEqual(WS.gardenRun(C, plots, today, [{ t: 'till', plot: 'g1' }], 'yuto').why, 'ほかの係の区画');
    assert.strictEqual(WS.gardenRun(C, plots, today, [{ t: 'sow', plot: 'g3', crop: 'carrot' }], 'yuto').why, '耕してから種をまく');
    assert.strictEqual(WS.gardenRun(C, plots, today, [{ t: 'harvest', plot: 'g0' }], 'yuto').why, 'まだ実っていない');
    // 耕す → まく → 収穫（1 回でまとめて）。できない頼みが 1 つでもあれば何も当てない
    r = WS.gardenRun(C, plots, today, [{ t: 'till', plot: 'g3' }, { t: 'sow', plot: 'g3', crop: 'potato' }, { t: 'harvest', plot: 'g2' }], 'yuto');
    assert.ok(r.ok, r.why);
    assert.deepStrictEqual([r.plots[3].crop, r.plots[3].sown, r.plots[3].tilled], ['potato', today, today]);
    assert.strictEqual(r.gains.length, 1); assert.strictEqual(r.gains[0][0], 'turnip'); assert.ok(r.gains[0][1] >= 3);
    assert.deepStrictEqual([r.plots[2].crop, r.plots[2].tilled], [null, today], '収穫したら耕した土にもどる');
    assert.strictEqual(WS.gardenRun(C, plots, today, [{ t: 'till', plot: 'g3' }, { t: 'harvest', plot: 'g0' }], 'yuto').ok, false);
    assert.match(WS.gardenRun(C, plots, today, [{ t: 'water', plot: 'g0' }], 'amy', { done: 12 }).why, /あと 0 回/);
    const off = JSON.parse(JSON.stringify(C)); off.farming.garden.on = false;
    assert.strictEqual(WS.gardenRun(off, plots, today, [{ t: 'water', plot: 'g0' }], 'amy').why, '野菜畑はまだ準備中');
  });

  t('野菜畑：直売所（工房の sell。持っている野菜だけ・島コインが増える）', () => {
    const L = { inv: [{ item: 'carrot', n: 5 }, { item: 'pumpkin', n: 1 }, { item: 'log', n: 3 }], slots: 6, coin: 10 };
    let r = WS.applyOp(C0, L, { t: 'sell', items: [['carrot', 3], ['pumpkin', 1]] }, null);
    assert.ok(r.ok, r.why);
    assert.strictEqual(L.coin, 10 + 3 * C0.items.carrot.price + C0.items.pumpkin.price);
    assert.strictEqual(WS.countOf(L.inv, 'carrot'), 2); assert.strictEqual(WS.countOf(L.inv, 'pumpkin'), 0);
    assert.match(r.text, /（島コイン \d+）$/);
    assert.strictEqual(WS.applyOp(C0, L, { t: 'sell', items: [['carrot', 3]] }, null).ok, false, '足りない');
    assert.strictEqual(WS.applyOp(C0, L, { t: 'sell', items: [['log', 1]] }, null).why, '売れない物');
    assert.strictEqual(WS.applyOp(C0, L, { t: 'sell', items: [] }, null).ok, false);
    const off = JSON.parse(JSON.stringify(C0)); off.farming.garden.on = false;
    assert.strictEqual(WS.applyOp(off, { inv: [{ item: 'carrot', n: 1 }], slots: 3 }, { t: 'sell', items: [['carrot', 1]] }, null).ok, false);
  });

  at('野菜畑：受け口の /play/farm（まとめて送って書き込み 1 回・だめな時は書かない・pull で取り込める）', async () => {
    const W = await imp('tools/webhook/worker.mjs');
    W._resetSiteConfig(); W._resetSiteFiles();
    const store = new Map(); let puts = 0;
    const kv = { get: async (k) => (store.has(k) ? store.get(k) : null), put: async (k, v) => { if (!/^(sus|wc):/.test(String(k))) puts++; /* wc: は受け口全体の書き込み数（ときどきまとめて書く） */ store.set(k, v); }, delete: async (k) => { store.delete(k); }, list: async ({ prefix }) => ({ keys: [...store.keys()].filter((k) => k.startsWith(prefix)).map((name) => ({ name })), list_complete: true }) };
    const C = withStaff(['bob']), today = D('2026-12-04');
    const worldJ = { garden: { x: -41, z: -9, rot: 2.273, seen: [], plots: [
      { id: 'g0', owner: 'bob', crop: 'carrot', sown: today - 8, tilled: today - 8, wet: [] },
      { id: 'g1', owner: 'bob', crop: null, sown: null, tilled: null, wet: [] },
      { id: 'g2', owner: 'bob', crop: 'tomato', sown: today - 1, tilled: today - 1, wet: [] },
    ] } };
    const realFetch = globalThis.fetch;
    globalThis.fetch = async (url) => {
      const u = String(url);
      if (u.endsWith('/data/config.json')) return new Response(JSON.stringify(C), { status: 200 });
      if (u.endsWith('/data/world.json')) return new Response(JSON.stringify(worldJ), { status: 200 });
      if (u.endsWith('/data/state.json')) return new Response(JSON.stringify({ day: 9 }), { status: 200 });
      if (u.endsWith('/data/life.json')) return new Response(JSON.stringify({ bob: { inv: [], slots: 6 }, amy: { inv: [], slots: 6 } }), { status: 200 });
      if (u.endsWith('/data/workshop.json')) return new Response('{}', { status: 200 });
      return new Response('{}', { status: 404 });
    };
    try {
      const env = { TOWN_KV: kv, DM_QUEUE_TOKEN: 'q'.repeat(24), SITE_ORIGIN: 'https://isle.example' };
      const now = Date.parse('2026-12-04T03:00:00Z');
      const tokB = await W.issueMe(env, 'bob', now - 3600e3), tokA = await W.issueMe(env, 'amy', now - 3600e3);
      const call = (tok, body) => W.playApi(new Request('https://w.example/play/farm', { method: body ? 'POST' : 'GET', headers: { Authorization: 'Bearer ' + tok, 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined }), env, now);
      puts = 0;
      let r = await call(tokB);
      assert.strictEqual(r.status, 200);
      let j = await r.json();
      assert.strictEqual(j.today, today); assert.strictEqual(j.left, 12); assert.strictEqual(j.staff, true); assert.strictEqual(j.plots.length, 3);
      assert.strictEqual(puts, 0, '見るだけでは書かない');
      r = await call(tokA, { ops: [{ t: 'till', plot: 'g1' }] }); assert.strictEqual(r.status, 409, '係でない人は耕せない'); assert.match((await r.json()).why, /畑の係だけ/);
      r = await call(tokA, { ops: [{ t: 'sow', plot: 'g1', crop: '__proto__' }] }); assert.strictEqual(r.status, 400);
      assert.strictEqual(puts, 0, 'だめな時は書かない（チート疑いの記録は数えない）');
      // 係：耕す・まく・収穫・水やりを 1 回で（書き込み 1 回）
      r = await call(tokB, { ops: [{ t: 'harvest', plot: 'g0' }, { t: 'till', plot: 'g1' }, { t: 'sow', plot: 'g1', crop: 'turnip' }, { t: 'water', plot: 'g2' }] });
      j = await r.json();
      assert.strictEqual(r.status, 200, JSON.stringify(j));
      assert.strictEqual(puts, 1, 'KV の書き込みは 1 回');
      assert.strictEqual(j.left, 8); assert.strictEqual(j.gains[0][0], 'carrot');
      assert.deepStrictEqual(j.plots.map((p) => p.crop), [null, 'turnip', 'tomato']);
      // ほかの人の水やり：きょうもう水をやった区画は 409
      puts = 0;
      r = await call(tokA, { ops: [{ t: 'water', plot: 'g1' }] }); assert.strictEqual(r.status, 200, 'まいたばかりの区画に水');
      assert.strictEqual(puts, 1);
      r = await call(tokA, { ops: [{ t: 'water', plot: 'g1' }] }); assert.strictEqual(r.status, 409);
      // 1 日の回数
      r = await call(tokA, { ops: Array.from({ length: 12 }, () => ({ t: 'water', plot: 'g2' })) }); assert.strictEqual(r.status, 429);
      // 取りこみ：その日の操作（farm）と、持ち物の gain（src: farm）
      const PL = require(path.join(ROOT, 'tools', 'play.js'));
      const pull = await (await W.playApi(new Request('https://w.example/play/pull?days=1', { headers: { Authorization: 'Bearer ' + env.DM_QUEUE_TOKEN } }), env, now)).json();
      const cl = PL.clean(pull);
      assert.deepStrictEqual(cl.days['2026-12-04'].bob.farm.map((o) => o.t), ['harvest', 'till', 'sow', 'water']);
      assert.strictEqual(cl.days['2026-12-04'].bob.farm[2].crop, 'turnip');
      const gains = Object.values(cl.shop['2026-12-04'].bob).filter((o) => o.t === 'gain');
      assert.ok(gains.some((o) => o.src === 'farm' && o.items[0][0] === 'carrot'), '収穫は持ち物へ（毎日の更新の工房で当てる）');
      // 毎日の更新：取りこんだ操作を区画に当てる（同じ id は二度当てない）
      const S = { config: C, world: JSON.parse(JSON.stringify(worldJ)), state: {}, life: { bob: {}, amy: {} }, villagers: [{ key: 'bob', display: 'ボブ' }, { key: 'amy', display: 'エイミー' }] };
      const diary = [];
      const res = GDN.stepGarden(S, { day: 10, date: '2026-12-05', play: cl, diary: (k, s) => diary.push([k, s]) });
      assert.strictEqual(res.applied, 5);
      assert.deepStrictEqual(S.world.garden.plots.slice(1).map((p) => p.crop), ['turnip', 'tomato']);
      assert.ok(S.world.garden.plots[0].sown === today + 1 || S.world.garden.plots[0].crop === null, '収穫した区画は空く（その日の係の仕事で、また種をまくことはある）');
      assert.ok(S.world.garden.plots[1].wet.includes(today), 'ほかの人（amy）の水やりも当たる');
      assert.ok(diary.some(([k, s]) => k === 'bob' && /にんじんを\d+個収穫した/.test(s)));
      assert.strictEqual(GDN.stepGarden(S, { day: 11, date: '2026-12-05', play: cl }).applied, 0, '二度当てない');
    } finally { globalThis.fetch = realFetch; }
  });

  at('野菜畑：同じころに 2 人が送っても取りこぼさない（村人ごとのキー・書き込みは 1 回の送信で 1 回のまま）', async () => {
    const W = await imp('tools/webhook/worker.mjs');
    W._resetSiteConfig(); W._resetSiteFiles();
    const store = new Map(); let puts = 0;
    const tick = () => new Promise((r) => setTimeout(r, 0)); // 読む・書くの間にほかの頼みが割りこめるようにする
    const kv = { get: async (k) => { await tick(); return store.has(k) ? store.get(k) : null; }, put: async (k, v) => { await tick(); if (!/^(sus|wc):/.test(String(k))) puts++; store.set(k, v); }, delete: async (k) => { store.delete(k); }, list: async ({ prefix }) => ({ keys: [...store.keys()].filter((k) => k.startsWith(prefix)).map((name) => ({ name })), list_complete: true }) };
    const C = withStaff(['bob', 'cat']), today = D('2026-12-04');
    const worldJ = { garden: { x: -41, z: -9, rot: 2.273, seen: [], plots: [
      { id: 'g0', owner: 'bob', crop: 'carrot', sown: today - 1, tilled: today - 1, wet: [] },
      { id: 'g1', owner: 'cat', crop: 'turnip', sown: today - 1, tilled: today - 1, wet: [] },
      { id: 'g2', owner: 'bob', crop: null, sown: null, tilled: null, wet: [] },
    ] } };
    const realFetch = globalThis.fetch;
    globalThis.fetch = async (url) => {
      const u = String(url);
      if (u.endsWith('/data/config.json')) return new Response(JSON.stringify(C), { status: 200 });
      if (u.endsWith('/data/world.json')) return new Response(JSON.stringify(worldJ), { status: 200 });
      if (u.endsWith('/data/state.json')) return new Response(JSON.stringify({ day: 9 }), { status: 200 });
      if (u.endsWith('/data/life.json')) return new Response(JSON.stringify({ bob: { inv: [], slots: 6 }, cat: { inv: [], slots: 6 }, amy: { inv: [], slots: 6 } }), { status: 200 });
      if (u.endsWith('/data/workshop.json')) return new Response('{}', { status: 200 });
      return new Response('{}', { status: 404 });
    };
    try {
      const env = { TOWN_KV: kv, DM_QUEUE_TOKEN: 'q'.repeat(24), SITE_ORIGIN: 'https://isle.example' };
      const now = Date.parse('2026-12-04T03:00:00Z');
      const tok = {}; for (const k of ['bob', 'cat', 'amy']) tok[k] = await W.issueMe(env, k, now - 3600e3);
      const call = (who, body) => W.playApi(new Request('https://w.example/play/farm', { method: body ? 'POST' : 'GET', headers: { Authorization: 'Bearer ' + tok[who], 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined }), env, now);
      puts = 0;
      // 3 人が同時に送る（前の作りでは、みんなで 1 つのキー gd:<日付> を読んで足して書くので、あとに書いた人が前の人の分を消していた）
      const rs = await Promise.all([call('bob', { ops: [{ t: 'till', plot: 'g2' }, { t: 'water', plot: 'g0' }] }), call('cat', { ops: [{ t: 'water', plot: 'g1' }] }), call('amy', { ops: [{ t: 'water', plot: 'g0' }] })]);
      for (const r of rs) assert.strictEqual(r.status, 200);
      assert.strictEqual(puts, 3, 'KV の書き込みは 1 回の送信で 1 回');
      assert.ok(!store.has('gd:2026-12-04'), 'みんなで 1 つのキーには書かない');
      assert.deepStrictEqual([...store.keys()].filter((k) => k.startsWith('gd:')).sort(), ['gd:2026-12-04:amy', 'gd:2026-12-04:bob', 'gd:2026-12-04:cat']);
      // 係の分はほかの人の画面にも見える（bob が耕した g2）
      const jv = await (await call('amy')).json();
      assert.strictEqual(jv.plots.find((p) => p.id === 'g2').tilled, today);
      // 取りこみ：3 人の分がぜんぶある
      const PL = require(path.join(ROOT, 'tools', 'play.js'));
      const cl = PL.clean(await (await W.playApi(new Request('https://w.example/play/pull?days=1', { headers: { Authorization: 'Bearer ' + env.DM_QUEUE_TOKEN } }), env, now)).json());
      const day = cl.days['2026-12-04'];
      assert.deepStrictEqual(day.bob.farm.map((o) => o.t), ['till', 'water']);
      assert.deepStrictEqual(day.cat.farm.map((o) => o.t), ['water']);
      assert.deepStrictEqual(day.amy.farm.map((o) => o.t), ['water']);
      // 同じ人が続けて送っても前の分は残る（読み直して足す）
      await call('cat', { ops: [{ t: 'harvest', plot: 'g1' }] }).then(async (r) => assert.strictEqual(r.status, 409, (await r.json()).why));
      const r2 = await call('bob', { ops: [{ t: 'sow', plot: 'g2', crop: 'carrot' }] }); assert.strictEqual(r2.status, 200);
      const bobKey = JSON.parse(store.get('gd:2026-12-04:bob'));
      assert.deepStrictEqual(bobKey.ops.map((o) => o.t), ['till', 'water', 'sow']);
    } finally { globalThis.fetch = realFetch; }
  });

  t('野菜畑：毎日の更新（係が実った区画を収穫してチェストへ・草を耕す・耕した土にまく・水やり・雨・仕事の時刻・木を生やさない）', () => {
    const C = withStaff(['yuto', 'otter']), date = '2026-12-04', today = D(date);
    const S = { config: C, world: { trees: [{ id: 't1', x: -41, z: -9 }, { id: 't2', x: 0, z: 0 }] }, state: {}, life: { yuto: {}, otter: {} }, villagers: [{ key: 'yuto', display: 'ゆうと' }, { key: 'otter', display: 'おったー' }] };
    const hs = [];
    let r = GDN.stepGarden(S, { day: 1, date, hist: (type, text) => hs.push({ type, text }) });
    const G = S.world.garden;
    assert.ok(G && G.plots.length === 6, 'はじめて置く畑');
    assert.deepStrictEqual(G.plots.map((p) => p.owner), ['yuto', 'otter', 'yuto', 'otter', 'yuto', 'otter']);
    assert.deepStrictEqual(S.world.trees.map((x) => x.id), ['t2'], '畑の上の木は抜く');
    assert.ok(GDN.inGarden(G, -41, -9) && !GDN.inGarden(G, 0, 0));
    // にんじん（7 日前）はまだ実ってすぐ（ripeKeep 2 日待つ）ので取らない。耕した空きの区画にはまく
    assert.ok(r.auto.some((a) => a.t === 'sow' && a.plot === 'g3') === false, '耕したきょうはまかない（あしたから）');
    // 3 日進める
    for (let d = 1; d <= 3; d++) r = GDN.stepGarden(S, { day: 1 + d, date: WS.dateOfNo(today + d), hist: (type, text) => hs.push({ type, text }) });
    const all = [];
    for (let d = 4; d <= 12; d++) { r = GDN.stepGarden(S, { day: 1 + d, date: WS.dateOfNo(today + d), rain: d === 6, hist: (type, text) => hs.push({ type, text }) }); all.push(...r.auto); }
    assert.ok(all.some((a) => a.t === 'harvest'), '実ったら収穫');
    assert.ok(all.some((a) => a.t === 'sow'), '収穫のあとにまく');
    assert.ok(all.some((a) => a.t === 'water'), '水やり');
    assert.ok(Object.keys(S.state.store || {}).some((k) => WS.gardenCfg(C).crops[k]), '係の収穫は島のチェストへ');
    assert.ok(hs.some((h) => h.type === 'garden' && /野菜畑で/.test(h.text)));
    for (const a of G.log.acts) assert.ok({ water: [8, 9], till: [10, 11], sow: [11, 12], harvest: [15, 16] }[a.t].includes(a.h), '仕事の時刻：' + a.t);
    // 係がいない時は何もしない（区画はそのまま）
    const off = JSON.parse(JSON.stringify(C)); off.farming.garden.on = false;
    assert.strictEqual(GDN.stepGarden({ ...S, config: off }, { day: 30, date: '2026-12-30' }), null);
  });

  t('野菜畑：町と遊ぶの画面（3D の畑・直売所・係の札・見本・畑のタブ・教会は黒い影に白い？）', () => {
    const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
    assert.match(read('index.html'), /<script type="module" src="js\/garden_town\.js"><\/script>/);
    const town = read('js/town.js');
    assert.match(town, /window\.TOWN\.gardenStep\(p, dt, time\)/, '係の動きは町の本体より先');
    assert.match(town, /gardenTop\(world, config\) \? \[\{ x: world\.garden\.x, z: world\.garden\.z, r: 8 \}\]/, '地形の木・岩を畑に生やさない（畑を出す時だけ）');
    // トップの島の野菜畑と直売所は本番には出さない（本人の希望 12/7）：config.farming.garden.top か ?test=1・?farm=demo の時だけ。town.js と garden_town.js は同じ決まり
    assert.match(town, /const gardenTop = \(world, config\) => [^\n]*garden\.top === true[^\n]*QS\.get\('test'\) === '1'/);
    assert.match(read('js/garden_town.js'), /!GC\.on \|\| !gardenOnTop\(config\)\) return;/);
    assert.match(read('js/garden_town.js'), /garden\.top === true\) \|\| DEMO \|\|/);
    // 教会（これから建てる予定の建物）：光で色が変わらない黒・白い？
    assert.match(town, /black = new THREE\.MeshBasicMaterial\(\{ color: 0x000000 \}\)/);
    assert.match(town, /x\.fillStyle = '#ffffff'; x\.fillText\('？'/);
    const g3 = read('js/garden3d.js'), gt = read('js/garden_town.js');
    for (const k of ['makePlant', 'makeGarden', 'makeStand', 'makeGardenWork', 'innerRoute', 'standAt', 'makeBasket']) assert.match(g3, new RegExp('export (const|function) ' + k + '\\b'));
    for (const w of ['poseTill', 'poseSow', 'harvestCell', 'holdCan', 'seedBag', 'basketStep']) assert.ok(g3.includes(w), w);
    assert.match(gt, /roletag/); assert.match(gt, /'直売所'/); assert.match(gt, /farm=demo/);
    const css = read('css/style.css');
    assert.match(css, /\.nametag \.roletag \{[^}]*white-space: nowrap/);
    assert.match(css, /\.fm-acts \.btn \{[^}]*white-space: nowrap/);
    const play = read('play.html');
    assert.match(play, /data-tab="farm" data-icon="sprout" hidden>畑<\/button>/);
    assert.match(play, /<section class="card pfarm" id="farm" hidden><\/section>/);
    const main = read('js/play/main.js'), store = read('js/play/store.js');
    assert.match(main, /import \{ makeFarm \} from '\.\/farm\.js'/);
    assert.match(store, /async farmDo\(list\) \{ try \{ return await api\(config, '\/play\/farm', \{ ops: list \}\)/, '本番はまとめて 1 回で送る');
    for (const f of ['js/garden3d.js', 'js/garden_town.js', 'js/play/farm.js']) assert.ok(!/マイクラ|マインクラフト/.test(read(f)), f);
  });

  at('野菜畑：見本の遊ぶ（係として耕す→まく→水やり→収穫で持ち物に入る・直売所で売る）', async () => {
    const S = await imp('js/play/store.js');
    const C = withStaff(['yuto']);
    const st = S.makeStore({ config: C, mode: 'demo' }, { inv: [], slots: 6 });
    const today = WS.dayNo(new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10));
    st.farmInit({ plots: [{ id: 'g0', owner: 'yuto', crop: 'carrot', sown: today - 9, tilled: today - 9, wet: [] }, { id: 'g1', owner: 'yuto', crop: null, sown: null, tilled: null, wet: [] }] }, 'yuto');
    let v = await st.farm();
    assert.strictEqual(v.staff, true); assert.strictEqual(v.left, 12);
    const r = await st.farmDo([{ t: 'harvest', plot: 'g0' }, { t: 'till', plot: 'g1' }, { t: 'sow', plot: 'g1', crop: 'tomato' }, { t: 'water', plot: 'g1' }]);
    assert.strictEqual(r.left, 8); assert.strictEqual(r.gains[0][0], 'carrot');
    const n = r.gains[0][1];
    let shop = await st.shop();
    assert.strictEqual(WS.countOf(shop.inv, 'carrot'), n, '収穫した野菜が持ち物に');
    await assert.rejects(st.farmDo([{ t: 'water', plot: 'g1' }]), /きょうはもう水をやった/);
    const s = await st.shopDo({ t: 'sell', items: [['carrot', 2]] });
    assert.strictEqual(WS.countOf(s.inv, 'carrot'), n - 2);
    assert.match(s.text, /島コイン/);
  });
};

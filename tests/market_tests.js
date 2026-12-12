'use strict';
// トレード（掲示板。島があずかる・指名）：js/workshop.js の「トレード」・tools/market.js・worker.mjs の 8.5)・tools/play.js。tests/run_tests.js から読む
const fs = require('fs');
const path = require('path');
const assert = require('assert');

module.exports = function marketTests({ at, t, ROOT, TOWN_DIR = require('path').join(ROOT, 'data') }) {
  // 育った町（村人・建物がある島）は TOWN_DIR から読む（始め直した直後は data_archive の前の町。run_tests.js）
  const imp = (f) => import(require('url').pathToFileURL(path.join(ROOT, f)).href);
  const cfg = () => JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'config.json'), 'utf8'));
  const cnt = (L, it) => (L.inv || []).reduce((a, s) => a + (s && s.item === it ? s.n : 0), 0);

  at('トレード：出せる物（道具は出せない・coin は出せる）・あずかると持ち物が減る・二重に使えない・coin の計算', async () => {
    const WS = await imp('js/workshop.js'), C = cfg();
    assert.strictEqual(WS.mkListBad(C, [['fish_aji', 3]]), null);
    assert.match(WS.mkListBad(C, [['wood_axe', 1]]), /出せない/, '道具は出せない');
    assert.match(WS.mkListBad(C, [['nanika', 1]]), /出せない/, 'ない物');
    assert.strictEqual(WS.mkListBad(C, [['coin', 500]]), null, 'coin も品の 1 つ');
    assert.match(WS.mkListBad(C, [['fish_aji', 0]]), /数/);
    assert.match(WS.mkListBad(C, [['fish_aji', 1], ['fish_aji', 2]]), /2 回/);
    assert.match(WS.mkListBad(C, [['log', 1], ['cobble', 1], ['coal', 1], ['iron', 1]]), /品の数/, '4 種類は多い');
    const L = { slots: 4, inv: [{ item: 'fish_aji', n: 5 }, null, null, null], coin: 40 };
    const s = WS.simulate(C, L, [], [
      { id: 'o1', t: 'mpost', pid: 'p0001', give: [['fish_aji', 3]], want: [['log', 2]] },
      { id: 'o2', t: 'mpost', pid: 'p0002', give: [['fish_aji', 3]], want: [['log', 2]] },
      { id: 'o3', t: 'send', items: [['fish_aji', 3]] },
      { id: 'o4', t: 'mpost', pid: 'p0003', give: [['coin', 30]], want: [['log', 1]] },
      { id: 'o5', t: 'mtake', pid: 'p0004', pay: [['coin', 20]] },
      { id: 'o6', t: 'mpost', pid: 'p0005', give: [['wood_axe', 1]], want: [['log', 1]] },
      { id: 'o7', t: 'mpost', pid: 'p0006', give: [['log', 1]], want: [['log', 1]] },
    ]);
    assert.deepStrictEqual(s.results.map((r) => r.ok), [true, false, false, true, false, false, false]);
    assert.strictEqual(cnt(s.L, 'fish_aji'), 2, 'あずけた 3 は持ち物から減る');
    assert.match(s.results[1].why, /足りない/, '同じ物は二重に出せない'); assert.match(s.results[2].why, /足りない/, 'チェストにも送れない');
    assert.strictEqual(s.L.coin, 10, 'コインもあずかる'); assert.match(s.results[4].why, /島コインが足りない/);
    assert.strictEqual(L.coin, 40, '元の持ち物は変えない');
    const G = { slots: 1, inv: [{ item: 'log', n: 60 }], coin: 0 };
    assert.deepStrictEqual(WS.mkGive(C, G, [['log', 10], ['coin', 7]]), [['log', 6]], '入らない分を返す'); assert.strictEqual(G.coin, 7);
  });

  at('トレード：頼んでよいか（島に来て 3 日目から・同時に 3 件・1 日 5 件・指名は本人だけ・自分の募集は受けない）', async () => {
    const WS = await imp('js/workshop.js'), C = cfg();
    const vs = new Set(['amy', 'bob', 'cat']), isVillager = (k) => vs.has(k);
    const base = { v: 'bob', me: { key: 'bob', joinedDay: 1 }, day: 3, board: [], pend: [], todayOps: [], isVillager };
    assert.strictEqual(WS.mkAskBad(C, { t: 'mpost' }, base), null);
    assert.match(WS.mkAskBad(C, { t: 'mpost' }, { ...base, me: { joinedDay: 2 } }), /3 日目から/);
    assert.match(WS.mkAskBad(C, { t: 'mpost' }, { ...base, me: null }), /村人だけ/);
    assert.match(WS.mkAskBad(C, { t: 'mpost', to: 'bob' }, base), /自分は指名/);
    assert.match(WS.mkAskBad(C, { t: 'mpost', to: 'zed' }, base), /いない村人/);
    const mine = [{ id: 'p1', by: 'bob' }, { id: 'p2', by: 'bob' }];
    assert.match(WS.mkAskBad(C, { t: 'mpost' }, { ...base, board: mine, pend: [{ t: 'mpost' }] }), /同時に 3 件/);
    assert.strictEqual(WS.mkAskBad(C, { t: 'mpost' }, { ...base, board: mine, pend: [{ t: 'mpost' }, { t: 'mcancel', pid: 'p1' }] }), null, '取り下げ中は数えない');
    assert.match(WS.mkAskBad(C, { t: 'mpost' }, { ...base, todayOps: Array(5).fill({ t: 'mpost' }) }), /1 日 5 件/);
    const board = [{ id: 'p9', by: 'amy', to: 'cat', want: [['log', 1]] }, { id: 'p8', by: 'amy', to: null }, { id: 'p7', by: 'bob' }];
    assert.match(WS.mkAskBad(C, { t: 'mtake', pid: 'p9' }, { ...base, board }), /ほかの人/, '指名は本人だけ');
    assert.strictEqual(WS.mkAskBad(C, { t: 'mtake', pid: 'p9' }, { ...base, v: 'cat', me: { joinedDay: 1 }, board }), null);
    assert.strictEqual(WS.mkAskBad(C, { t: 'mtake', pid: 'p8' }, { ...base, board }), null, '指名なしはだれでも');
    assert.match(WS.mkAskBad(C, { t: 'mtake', pid: 'p7' }, { ...base, board }), /自分の募集/);
    assert.match(WS.mkAskBad(C, { t: 'mtake', pid: 'p8' }, { ...base, board, pend: [{ t: 'mtake', pid: 'p8' }] }), /もう交換/);
    assert.match(WS.mkAskBad(C, { t: 'mtake', pid: 'p8' }, { ...base, board, todayOps: Array(5).fill({ t: 'mtake' }) }), /1 日 5 件/);
    assert.match(WS.mkAskBad(C, { t: 'mcancel', pid: 'p8' }, { ...base, board }), /自分の募集ではない/);
    assert.strictEqual(WS.mkAskBad(C, { t: 'mcancel', pid: 'p7' }, { ...base, board }), null);
    assert.match(WS.mkAskBad(C, { t: 'mtake', pid: 'nope' }, { ...base, board }), /もうない/);
  });

  at('トレード：毎日の更新（tools/market.js）早い者勝ち・指名・取り下げと期限で返る・受け取り箱・coin・日記と年表', async () => {
    const WSK = require(path.join(ROOT, 'tools', 'workshop.js')), MK = require(path.join(ROOT, 'tools', 'market.js'));
    const C = cfg();
    const inv = (...a) => { const x = a.map(([item, n]) => ({ item, n })); while (x.length < 4) x.push(null); return x; };
    const dia = (day) => [{ day, text: '' }];
    const S = {
      config: C, state: { store: {} }, market: { posts: [], done: [], box: {}, seen: {} },
      villagers: ['amy', 'bob', 'cat', 'dan'].map((key, i) => ({ key, display: key.toUpperCase(), joinedDay: i === 3 ? 4 : 1 })),
      life: { amy: { slots: 4, inv: inv(['fish_aji', 10]), coin: 50, diary: dia(5) }, bob: { slots: 4, inv: inv(['log', 10]), diary: dia(5) }, cat: { slots: 4, inv: inv(['log', 10]), coin: 5, diary: dia(5) }, dan: { slots: 4, inv: inv(['log', 10]), diary: dia(5) } },
    };
    const H = [], hist = (type, text, x) => H.push({ type, text, ...x });
    const run = (day, d, ops) => {
      for (const k in S.life) S.life[k].diary.push({ day, text: '' });
      const play = { shop: { [d]: ops } }, now = Date.parse(d + 'T21:00:00Z');
      WSK.stepWorkshop(S, { day, date: d, play, hist, now });
      return MK.stepMarket(S, { day, date: d, play, hist, now });
    };
    const total = (it) => Object.values(S.life).reduce((a, L) => a + (it === 'coin' ? L.coin || 0 : cnt(L, it)), 0) + S.market.posts.reduce((a, p) => a + p.give.filter((g) => g[0] === it).reduce((b, g) => b + g[1], 0), 0);
    const T0 = { fish: total('fish_aji'), log: total('log'), coin: total('coin') };
    // 5 日目：amy が 3 件出す（1 件は bob を指名・1 件は coin）。dan は来て 2 日目なので出せない（返る）。4 件目は同時 3 件をこえる
    let d = '2026-11-25';
    run(5, d, {
      amy: [
        { id: 'a1', t: 'mpost', pid: 'xpa1', give: [['fish_aji', 3]], want: [['log', 2]], at: d + 'T01:00:00Z' },
        { id: 'a2', t: 'mpost', pid: 'xpa2', give: [['fish_aji', 2]], want: [['log', 1]], to: 'bob', at: d + 'T01:01:00Z' },
        { id: 'a3', t: 'mpost', pid: 'xpa3', give: [['coin', 20]], want: [['log', 4]], at: d + 'T01:02:00Z' },
        { id: 'a4', t: 'mpost', pid: 'xpa4', give: [['fish_aji', 1]], want: [['log', 1]], at: d + 'T01:03:00Z' },
      ],
      dan: [{ id: 'd1', t: 'mpost', pid: 'xpd1', give: [['log', 1]], want: [['fish_aji', 1]], at: d + 'T01:00:00Z' }],
    });
    assert.deepStrictEqual(S.market.posts.map((p) => p.id), ['xpa1', 'xpa2', 'xpa3'], '同時に 3 件まで');
    assert.strictEqual(cnt(S.life.amy, 'fish_aji'), 5, '出した 5 はあずかり（4 件目は返った）'); assert.strictEqual(S.life.amy.coin, 30);
    assert.strictEqual(cnt(S.life.dan, 'log'), 10, '来て 3 日目より前は返る');
    assert.strictEqual(S.market.posts[1].to, 'bob'); assert.strictEqual(S.market.posts[0].until, 8, '3 日で期限');
    assert.deepStrictEqual({ fish: total('fish_aji'), log: total('log'), coin: total('coin') }, T0, '数は消えも増えもしない');
    // 6 日目：pa1 に bob（遅い）と cat（早い）。pa2（bob 指名）に cat は受けられない・bob は受けられる。pa3（coin）は amy が取り下げてから cat が押した
    d = '2026-11-26';
    const st = run(6, d, {
      bob: [{ id: 'b1', t: 'mtake', pid: 'xpa1', pay: [['log', 2]], at: d + 'T05:00:00Z' }, { id: 'b2', t: 'mtake', pid: 'xpa2', pay: [['log', 1]], at: d + 'T05:01:00Z' }],
      cat: [{ id: 'c1', t: 'mtake', pid: 'xpa1', pay: [['log', 2]], at: d + 'T04:00:00Z' }, { id: 'c2', t: 'mtake', pid: 'xpa2', pay: [['log', 1]], at: d + 'T03:00:00Z' }, { id: 'c3', t: 'mtake', pid: 'xpa3', pay: [['log', 4]], at: d + 'T06:00:00Z' }],
      amy: [{ id: 'a5', t: 'mcancel', pid: 'xpa3', at: d + 'T05:30:00Z' }],
    });
    assert.strictEqual(st.traded, 2);
    assert.strictEqual(cnt(S.life.cat, 'fish_aji'), 3, '早く押した cat が pa1 を受けた'); assert.strictEqual(cnt(S.life.cat, 'log'), 8);
    assert.strictEqual(cnt(S.life.bob, 'fish_aji'), 2, '指名の pa2 は bob が受けた'); assert.strictEqual(cnt(S.life.bob, 'log'), 9, 'pa1 の分は返った');
    assert.strictEqual(cnt(S.life.amy, 'log'), 3); assert.strictEqual(S.life.amy.coin, 50, '取り下げた coin は返る');
    assert.strictEqual(S.market.posts.length, 0);
    assert.ok(H.some((h) => h.type === 'trade' && /AMYさんとCATさんがトレードした/.test(h.text)), '年表に出る');
    assert.ok(H.some((h) => h.type === 'trade' && /AMYさんとBOBさんがトレードした/.test(h.text)));
    assert.match(S.life.cat.diary.at(-1).text, /AMYさんとトレードして/); assert.match(S.life.bob.diary.at(-1).text, /先に決まっていた/);
    assert.deepStrictEqual({ fish: total('fish_aji'), log: total('log'), coin: total('coin') }, T0, '入れかえても数は合う');
    // 同じ記録をもう一度読んでも二重にしない
    const snap = JSON.stringify(S.life);
    MK.stepMarket(S, { day: 6, date: d, play: { shop: { [d]: {} } }, hist, now: Date.parse(d + 'T22:00:00Z') });
    assert.strictEqual(JSON.stringify(S.life), snap);
    // 7 日目：coin どうしのトレード（amy の coin 25 → cat の log 1）。bob は 1 つ出して、期限で返る。持ち物がいっぱいなら受け取り箱
    d = '2026-11-27';
    run(7, d, {
      amy: [{ id: 'a6', t: 'mpost', pid: 'xpa6', give: [['coin', 25]], want: [['log', 1]], at: d + 'T01:00:00Z' }],
      bob: [{ id: 'b3', t: 'mpost', pid: 'xpb3', give: [['log', 9]], want: [['fish_aji', 1]], at: d + 'T01:00:00Z' }],
    });
    d = '2026-11-28';
    run(8, d, { cat: [{ id: 'c4', t: 'mtake', pid: 'xpa6', pay: [['log', 1]], at: d + 'T01:00:00Z' }] });
    assert.strictEqual(S.life.amy.coin, 25); assert.strictEqual(S.life.cat.coin, 30, 'coin でも計算が合う');
    assert.deepStrictEqual({ fish: total('fish_aji'), log: total('log'), coin: total('coin') }, T0);
    S.life.bob.inv = [{ item: 'fish_aji', n: 2 }, { item: 'cobble', n: 64 }, { item: 'coal', n: 16 }, { item: 'iron', n: 16 }]; // いっぱい
    const e = run(10, '2026-11-30', {});
    assert.strictEqual(e.expired, 1, '3 日で期限');
    assert.deepStrictEqual(S.market.box.bob, [['log', 9]], '入らない分は受け取り箱（消えない）'); assert.match(S.life.bob.diary.at(-1).text, /期限/);
    S.life.bob.inv[1] = null;
    run(11, '2026-12-01', {});
    assert.strictEqual(cnt(S.life.bob, 'log'), 9, '次の朝に受け取り箱から入る'); assert.ok(!S.market.box.bob);
    assert.ok(S.market.done.length === 3 && S.market.done[0].with === 'cat');
  });

  at('トレード：受け口の /play/trade（出す・受ける・取り下げ）・KV の書き込みは 1 回ずつ・pull と play.js', async () => {
    const W = await imp('tools/webhook/worker.mjs');
    W._resetSiteConfig(); W._resetSiteFiles();
    const store = new Map(); let puts = 0;
    const kv = { get: async (k) => (store.has(k) ? store.get(k) : null), put: async (k, v) => { puts++; store.set(k, v); }, delete: async (k) => { store.delete(k); }, list: async ({ prefix }) => ({ keys: [...store.keys()].filter((k) => k.startsWith(prefix)).map((name) => ({ name })), list_complete: true }) };
    const life = { amy: { slots: 4, inv: [{ item: 'fish_aji', n: 5 }, null, null, null] }, bob: { slots: 4, inv: [{ item: 'log', n: 6 }, null, null, null] }, cat: { slots: 4, inv: [{ item: 'log', n: 6 }, null, null, null] }, dan: { slots: 4, inv: [{ item: 'log', n: 6 }, null, null, null] } };
    const villagers = [{ key: 'amy', display: 'あみ', joinedDay: 1 }, { key: 'bob', display: 'ぼぶ', joinedDay: 1 }, { key: 'cat', display: 'きゃっと', joinedDay: 1 }, { key: 'dan', display: 'だん', joinedDay: 5 }];
    let market = { posts: [] };
    const realFetch = globalThis.fetch;
    globalThis.fetch = async (url) => {
      const u = String(url), J = (o) => new Response(JSON.stringify(o), { status: 200 });
      if (u.endsWith('/data/config.json')) { const c = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'config.json'), 'utf8')); c.market = { ...(c.market || {}), on: true }; return new Response(JSON.stringify(c), { status: 200 }); } // 本番は config.market.on が false（テスト中）。ここでは入れて試す
      if (u.endsWith('/data/life.json')) return J(life);
      if (u.endsWith('/data/workshop.json')) return J({ seen: [] });
      if (u.endsWith('/data/villagers.json')) return J(villagers);
      if (u.endsWith('/data/state.json')) return J({ day: 5 });
      if (u.endsWith('/data/market.json')) return J(market);
      return new Response('{}', { status: 404 });
    };
    const env = { TOWN_KV: kv, DM_QUEUE_TOKEN: 'q'.repeat(24), SITE_ORIGIN: 'https://isle.example' };
    const call = async (tok, body) => { const res = await W.default.fetch(new Request('https://w.example/play/trade', { method: 'POST', headers: { Authorization: 'Bearer ' + tok }, body: JSON.stringify(body) }), env, { waitUntil: () => {} }); return { status: res.status, j: await res.json().catch(() => null) }; };
    try {
      const A = await W.issueMe(env, 'amy'), B = await W.issueMe(env, 'bob'), Cc = await W.issueMe(env, 'cat'), D = await W.issueMe(env, 'dan');
      W._resetWriteCount(); puts = 0; // 書いた回数の控え（20 回ごとに 1 回書く）に、前のテストの分が混ざらないように
      let r = await call(A, { do: 'post', give: [['fish_aji', 3]], want: [['log', 2]], to: 'bob' });
      assert.strictEqual(r.status, 200, r.j && r.j.why); assert.strictEqual(puts, 1, '出すのは書き込み 1 回');
      assert.strictEqual(r.j.inv.find((s) => s && s.item === 'fish_aji').n, 2, 'あずけた分は持ち物から減って見える');
      r = await call(A, { do: 'post', give: [['fish_aji', 3]], want: [['log', 2]] });
      assert.strictEqual(r.status, 400); assert.match(r.j.why, /足りない/, '二重に出せない');
      assert.strictEqual((await W.default.fetch(new Request('https://w.example/shop/do', { method: 'POST', headers: { Authorization: 'Bearer ' + A }, body: JSON.stringify({ t: 'send', items: [['fish_aji', 3]] }) }), env, {})).status, 400, 'チェストにも送れない');
      r = await call(A, { do: 'post', give: [['wood_axe', 1]], want: [['log', 2]] }); assert.match(r.j.why, /出せない/);
      r = await call(D, { do: 'post', give: [['log', 1]], want: [['fish_aji', 1]] }); assert.match(r.j.why, /3 日目から/);
      r = await call(A, { do: 'post', give: [['fish_aji', 1]], want: [['log', 1]], to: 'zzz' }); assert.match(r.j.why, /いない村人/);
      // 朝の更新が掲示板に並べた（market.json）とする
      const op = JSON.parse(store.get([...store.keys()].find((k) => k.startsWith('wk:') && k.endsWith(':amy')))).ops[0];
      market = { posts: [{ id: op.pid, by: 'amy', to: 'bob', give: op.give, want: op.want, day: 5, until: 8 }, { id: 'open1', by: 'amy', to: null, give: [['fish_aji', 1]], want: [['log', 1]], day: 5, until: 8 }] };
      W._resetSiteFiles();
      r = await call(Cc, { do: 'take', pid: op.pid }); assert.strictEqual(r.status, 400); assert.match(r.j.why, /ほかの人/, '指名は本人だけ');
      puts = 0;
      r = await call(B, { do: 'take', pid: op.pid }); assert.strictEqual(r.status, 200, r.j && r.j.why); assert.strictEqual(puts, 1, '受けるのも 1 回');
      assert.strictEqual(r.j.inv.find((s) => s && s.item === 'log').n, 4, 'ほしい物をあずかる'); assert.deepStrictEqual(r.j.op.pay, [['log', 2]], '払う物は受け口が掲示板から決める');
      r = await call(B, { do: 'take', pid: op.pid }); assert.match(r.j.why, /もう交換/);
      r = await call(Cc, { do: 'take', pid: 'open1' }); assert.strictEqual(r.status, 200, '指名なしはだれでも');
      r = await call(A, { do: 'take', pid: 'open1' }); assert.match(r.j.why, /自分の募集/);
      r = await call(B, { do: 'cancel', pid: 'open1' }); assert.match(r.j.why, /自分の募集ではない/);
      puts = 0;
      r = await call(A, { do: 'cancel', pid: 'open1' }); assert.strictEqual(r.status, 200); assert.strictEqual(puts, 1, '取り下げも 1 回');
      assert.strictEqual((await call(A, { do: 'cancel', pid: 'open1' })).j.why, 'もう取り下げた');
      assert.strictEqual((await call(A, { do: 'hack' })).status, 400);
      // 工房の 1 日の回数には数えない
      const sres = await W.default.fetch(new Request('https://w.example/shop/state', { headers: { Authorization: 'Bearer ' + A } }), env, {});
      assert.strictEqual((await sres.json()).left, 20);
      // pull → play.js の clean でも形が残る
      const res = await W.default.fetch(new Request('https://w.example/play/pull?days=1', { headers: { Authorization: 'Bearer ' + 'q'.repeat(24) } }), env, {});
      const pj = await res.json(), d = Object.keys(pj.shop)[0];
      const c = require(path.join(ROOT, 'tools', 'play.js')).clean(pj);
      assert.deepStrictEqual(c.shop[d].amy.map((o) => o.t), ['mpost', 'mcancel']);
      assert.strictEqual(c.shop[d].amy[0].to, 'bob'); assert.deepStrictEqual(c.shop[d].amy[0].give, [['fish_aji', 3]]);
      assert.deepStrictEqual(c.shop[d].bob[0].pay, [['log', 2]]);
    } finally { globalThis.fetch = realFetch; W._resetSiteFiles(); W._resetSiteConfig(); }
  });

  at('マーケット：注文の形・頼んでよいか（準備中・1 日 3 回・同時 5 件・掲示板と別に数える）', async () => {
    const WS = await imp('js/workshop.js'), C = cfg();
    assert.deepStrictEqual(WS.exOrder({ give: [['log', 4]], want: [['coin', 20]] }), { side: 'sell', item: 'log', n: 4, coin: 20, unit: 5 });
    assert.strictEqual(WS.exOrder({ give: [['coin', 21]], want: [['log', 4]] }), null, '1 個の値段は整数');
    assert.strictEqual(WS.exOrder({ give: [['log', 1], ['cobble', 1]], want: [['coin', 2]] }), null, '品は 1 種類');
    assert.match(WS.exBad(C, { give: [['log', 1]], want: [['coin', 5]], to: 'amy' }), /指名/);
    assert.strictEqual(WS.exNet(C, 100), 95, '手数料 5%'); assert.strictEqual(WS.exNet(C, 19), 19);
    const base = { v: 'bob', me: { key: 'bob', joinedDay: 1 }, day: 3, board: [], pend: [], todayOps: [], exOk: true };
    const sell = { t: 'mpost', ex: 1, give: [['log', 2]], want: [['coin', 10]] };
    assert.strictEqual(WS.mkAskBad(C, sell, base), null);
    assert.match(WS.mkAskBad(C, sell, { ...base, exOk: false }), /準備中/);
    assert.match(WS.mkAskBad(C, sell, { ...base, todayOps: [{ ex: 1 }, { ex: 1 }, { ex: 1 }] }), /1 日 3 回/);
    assert.strictEqual(WS.mkAskBad(C, sell, { ...base, todayOps: Array(5).fill({ t: 'mpost' }) }), null, '掲示板の数とは別');
    assert.strictEqual(WS.mkAskBad(C, { t: 'mpost' }, { ...base, todayOps: [{ t: 'mpost', ex: 1 }, { t: 'mpost', ex: 1 }] }), null);
    const mine = Array.from({ length: 5 }, (_, i) => ({ id: 'e' + i, by: 'bob', ex: 1 }));
    assert.match(WS.mkAskBad(C, sell, { ...base, board: mine }), /同時に 5 件/);
    assert.strictEqual(WS.mkAskBad(C, { t: 'mpost' }, { ...base, board: mine }), null, '掲示板は別に 3 件');
    const board = [{ id: 'x1', by: 'amy', ex: 1, give: [['log', 1]], want: [['coin', 5]] }];
    assert.match(WS.mkAskBad(C, { t: 'mtake', pid: 'x1' }, { ...base, board, exOk: false }), /準備中/);
    assert.match(WS.mkAskBad(C, { t: 'mtake', pid: 'x1' }, { ...base, board, todayOps: [{ ex: 1 }, { ex: 1 }, { ex: 1 }] }), /1 日 3 回/);
    const L = { slots: 4, inv: [{ item: 'log', n: 5 }, null, null, null], coin: 30 };
    const s = WS.simulate(C, L, [], [
      { id: 'o1', t: 'mpost', ex: 1, pid: 'q0001', give: [['log', 2]], want: [['coin', 7]] },
      { id: 'o2', t: 'mpost', ex: 1, pid: 'q0002', give: [['coin', 20]], want: [['cobble', 4]] },
      { id: 'o3', t: 'mpost', ex: 1, pid: 'q0003', give: [['coin', 20]], want: [['cobble', 4]] },
    ]);
    assert.deepStrictEqual(s.results.map((r) => r.ok), [false, true, false], '値段が割り切れない・コインが足りない');
    assert.strictEqual(s.L.coin, 10);
  });

  at('マーケット：毎日の更新（値段の合う注文を自動で決める・先に出ていた方の値段・残りは並ぶ・手数料・返金・値動き）', async () => {
    const WSK = require(path.join(ROOT, 'tools', 'workshop.js')), MK = require(path.join(ROOT, 'tools', 'market.js'));
    const C = cfg(); C.market = { ...C.market, ex: { ...(C.market.ex || {}), on: true } };
    const inv = (...a) => { const x = a.map(([item, n]) => ({ item, n })); while (x.length < 4) x.push(null); return x; };
    const S = {
      config: C, state: { store: {} }, market: { posts: [], done: [], box: {}, seen: {} },
      villagers: ['amy', 'bob', 'cat'].map((key) => ({ key, display: key.toUpperCase(), joinedDay: 1 })),
      life: { amy: { slots: 4, inv: inv(['log', 20]), coin: 0, diary: [] }, bob: { slots: 4, inv: inv(), coin: 200, diary: [] }, cat: { slots: 4, inv: inv(), coin: 200, diary: [] } },
    };
    const run = (day, d, ops) => {
      for (const k in S.life) S.life[k].diary.push({ day, text: '' });
      const play = { shop: { [d]: ops } }, now = Date.parse(d + 'T21:00:00Z');
      WSK.stepWorkshop(S, { day, date: d, play, hist: () => {}, now });
      return MK.stepMarket(S, { day, date: d, play, hist: () => {}, now });
    };
    let d = '2026-12-01';
    // amy：丸太 10 を 1 個 10 で出品（早い）。bob：丸太 4 を 1 個 12 で買い注文（遅い）→ 10 で 4 個決まり、bob に 2×4 を返す。cat：1 個 8 の買い注文は合わない
    run(5, d, {
      amy: [{ id: 'a1', t: 'mpost', ex: 1, pid: 'ex0a1', give: [['log', 10]], want: [['coin', 100]], at: d + 'T01:00:00Z' }],
      bob: [{ id: 'b1', t: 'mpost', ex: 1, pid: 'ex0b1', give: [['coin', 48]], want: [['log', 4]], at: d + 'T02:00:00Z' }],
      cat: [{ id: 'c1', t: 'mpost', ex: 1, pid: 'ex0c1', give: [['coin', 24]], want: [['log', 3]], at: d + 'T03:00:00Z' }],
    });
    assert.strictEqual(cnt(S.life.bob, 'log'), 4); assert.strictEqual(S.life.bob.coin, 200 - 40, '高く出した分は返る');
    assert.strictEqual(S.life.amy.coin, 38, '40 から手数料 5%');
    const pa = S.market.posts.find((p) => p.id === 'ex0a1');
    assert.deepStrictEqual([pa.give, pa.want], [[['log', 6]], [['coin', 60]]], '残りは並んだまま');
    assert.ok(S.market.posts.some((p) => p.id === 'ex0c1'), '値段が合わない買い注文は残る');
    assert.deepStrictEqual(S.market.exHist.log, [[d, 10, 4, 10, 10]]);
    // 次の日：cat が amy の出品を「買う」（1 件まるごと 60）
    d = '2026-12-02';
    run(6, d, { cat: [{ id: 'c2', t: 'mtake', ex: 1, pid: 'ex0a1', pay: [['coin', 60]], at: d + 'T01:00:00Z' }] });
    assert.strictEqual(cnt(S.life.cat, 'log'), 6); assert.strictEqual(S.life.cat.coin, 200 - 24 - 60); assert.strictEqual(S.life.amy.coin, 38 + 57);
    assert.strictEqual(S.market.exDone.length, 2); assert.deepStrictEqual(S.market.exHist.log.at(-1), [d, 10, 6, 10, 10]);
    // 1 日 3 回をこえた注文は返る・取り下げは戻る
    d = '2026-12-03';
    run(7, d, { amy: [1, 2, 3, 4].map((i) => ({ id: 'a' + (i + 1), t: 'mpost', ex: 1, pid: 'ex0p' + i, give: [['log', 1]], want: [['coin', 50]], at: d + `T0${i}:00:00Z` })) });
    assert.strictEqual(S.market.posts.filter((p) => p.by === 'amy').length, 3, '4 回目は返る'); assert.strictEqual(cnt(S.life.amy, 'log'), 7);
    d = '2026-12-04';
    run(8, d, { cat: [{ id: 'c3', t: 'mcancel', pid: 'ex0c1', at: d + 'T01:00:00Z' }] });
    assert.strictEqual(S.life.cat.coin, 200 - 60, 'あずけたコインが戻る');
    // 準備中（ex.on が false）なら、並んでいる注文も返す
    S.config = cfg(); S.config.market = { ...S.config.market, ex: { ...(S.config.market.ex || {}), on: false } };
    run(9, '2026-12-05', {});
    assert.strictEqual(S.market.posts.filter((p) => p.ex).length, 0); assert.strictEqual(cnt(S.life.amy, 'log'), 10);
  });

  t('トレード：画面（play.html のタブ・js/play/trade.js）・data/market.json・毎日の更新でつなぐ', () => {
    const html = fs.readFileSync(path.join(ROOT, 'play.html'), 'utf8');
    assert.ok(/trade: \['rotate-cw', 'トレード'\]/.test(fs.readFileSync(path.join(ROOT, 'js', 'play', 'main.js'), 'utf8')) && /id="trade"/.test(html));
    const js = fs.readFileSync(path.join(ROOT, 'js', 'play', 'trade.js'), 'utf8');
    for (const w of ['交換する', '取り下げ', '相手を指名する', 'さんからトレードの申し込み', '掲示板に出す']) assert.ok(js.includes(w), w);
    // マーケット（管理者だけ）：トレードの中の 2 つのタブ・品物の一覧と品物のページ
    const mx = fs.readFileSync(path.join(ROOT, 'js', 'play', 'market.js'), 'utf8');
    for (const w of ['値動き', '安い出品', '高い買い注文', '出品する', '買い注文を出す', '自分の注文', 'もどる']) assert.ok(mx.includes(w), w);
    assert.ok(js.includes("data-mode=\"board\"") && js.includes('!p.ex'), 'マーケットの注文は掲示板に出さない');
    assert.ok(/exC\.staff !== false && \(!!\(W\.me && W\.me\.staff\)/.test(fs.readFileSync(path.join(ROOT, 'js', 'play', 'main.js'), 'utf8')), 'マーケットは管理者だけ');
    assert.strictEqual(cfg().market.ex.on, false, 'みんなにはまだ出さない');
    const M = JSON.parse(fs.readFileSync(path.join(TOWN_DIR, 'market.json'), 'utf8'));
    assert.ok(Array.isArray(M.posts) && Array.isArray(M.done));
    const sim = fs.readFileSync(path.join(ROOT, 'tools', 'sim.js'), 'utf8');
    assert.ok(sim.includes("require('./market').stepMarket") && sim.includes("write('market.json'"));
    assert.ok(fs.readFileSync(path.join(ROOT, '.github', 'workflows', 'daily.yml'), 'utf8').includes('data/market.json'));
    assert.ok(/\.ptrade\[hidden\]/.test(fs.readFileSync(path.join(ROOT, 'css', 'style.css'), 'utf8')));
  });
};

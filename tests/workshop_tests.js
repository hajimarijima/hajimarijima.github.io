'use strict';
// 工房（持ち物をチェストへ送る・作る・交換所・宝箱・熟練度・激レア・1 枠の上限）：js/workshop.js・tools/workshop.js・worker.mjs の 8)・tools/play.js。tests/run_tests.js から読む
const fs = require('fs');
const path = require('path');
const assert = require('assert');

module.exports = function workshopTests({ at, t, ROOT }) {
  const imp = (f) => import(require('url').pathToFileURL(path.join(ROOT, f)).href);
  const cfg = () => JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'config.json'), 'utf8'));
  const seq = (list) => { let i = 0; return () => list[i++ % list.length]; };

  at('工房：持ち物に枠はない・同じ物は 1 つにまとまる・1 種類 999 まで（毎日の更新と同じ）', async () => {
    const WS = await imp('js/workshop.js'), C = cfg(), I = require(path.join(ROOT, 'tools', 'inventory.js'));
    assert.strictEqual(WS.WS_MAX, 999); assert.strictEqual(I.KIND_MAX, WS.WS_MAX);
    for (const [k, v] of Object.entries(C.items)) assert.ok(!('stack' in v), '枠の数は残っていない：' + k);
    const inv = [];
    assert.strictEqual(WS.addTo(inv, 'fish_aji', 40), 0); WS.addTo(inv, 'fish_aji', 60);
    assert.deepStrictEqual(inv, [{ item: 'fish_aji', n: 100 }]);
    assert.strictEqual(WS.addTo(inv, 'fish_aji', 1000), 101, '999 をこえた分だけ返す');
    const L = { slots: 1, inv: [{ item: 'log', n: 64 }] }; // 前の形（枠 1 つでいっぱい）でも、ほかの物が入る
    assert.deepStrictEqual(WS.applyGains(C, L, [['fish_aji', 3], ['treasure_box', 1]]), {});
    assert.strictEqual(WS.countOf(L.inv, 'fish_aji'), 3);
  });

  at('工房：レシピは熟練度（バッジ）で開く・持ち物の材料で作る（原木から板・棒）・前の道具はチェストへ', async () => {
    const WS = await imp('js/workshop.js'), C = cfg();
    const L1 = { level: 1, badges: {}, slots: 4, inv: [{ item: 'log', n: 3 }, null, null, null] };
    assert.strictEqual(WS.recipeLock(C, 'wood_fishing_rod', L1), null, '釣りざおは最初から');
    assert.ok(WS.recipeLock(C, 'wood_axe', L1), '斧はまだ');
    assert.strictEqual(WS.recipeLock(C, 'wood_axe', { ...L1, level: 2 }), null, 'Lv2 で木の斧');
    assert.match(WS.recipeLock(C, 'stone_fishing_rod', L1).text, /釣り人.*銅/);
    assert.strictEqual(WS.recipeLock(C, 'iron_fishing_rod', { badges: { fisher: 1 } }), null, '釣り人の銀で鉄の釣りざお');
    assert.ok(WS.recipeLock(C, 'diamond_pickaxe', { badges: { miner: 1 } }) && !WS.recipeLock(C, 'diamond_pickaxe', { badges: { miner: 2 } }), '石掘りの金でダイヤ');
    const store = {};
    const L = JSON.parse(JSON.stringify(L1));
    const r = WS.applyOp(C, L, { t: 'craft', recipe: 'wood_fishing_rod' }, store);
    assert.ok(r.ok, r.why);
    assert.ok(L.inv.some((s) => s && s.item === 'wood_fishing_rod' && s.dur === C.crafting.tiers.wood.durability));
    assert.strictEqual(WS.countOf(L.inv, 'log'), 2, '原木 1 → 板 4（板 1 と棒 3 に使い、余りは持ち物に）');
    assert.ok(!WS.applyOp(C, L, { t: 'craft', recipe: 'wood_fishing_rod' }, store).ok, '同じ物はもう作らない');
    const L2 = { badges: { fisher: 0 }, slots: 4, inv: [{ item: 'wood_fishing_rod', dur: 4, max: 30 }, { item: 'cobble', n: 2 }, { item: 'stick', n: 3 }, null] };
    assert.ok(WS.applyOp(C, L2, { t: 'craft', recipe: 'stone_fishing_rod' }, store).ok);
    assert.ok(!store.wood_fishing_rod && !L2.inv.some((s) => s && s.item === 'wood_fishing_rod'), '前の釣りざおはなくなる（ロスト。チェストには入れない）');
    const L3 = { level: 1, badges: {}, slots: 3, inv: [null, null, null] };
    const f = WS.applyOp(C, L3, { t: 'craft', recipe: 'wood_fishing_rod' }, null);
    assert.ok(!f.ok && /材料/.test(f.why), '材料がなければ作れない');
  });

  at('工房：チェストへ送る・交換所（@fish・@legend・バッジの段）', async () => {
    const WS = await imp('js/workshop.js'), C = cfg();
    const L = { slots: 5, badges: {}, inv: [{ item: 'fish_aji', n: 5 }, { item: 'fish_saba', n: 4 }, { item: 'golden_fish', n: 1 }, { item: 'pearl', n: 2 }, null] };
    const store = { log: 1 };
    assert.ok(WS.applyOp(C, L, { t: 'send', items: [['fish_saba', 2]] }, store).ok);
    assert.strictEqual(store.fish_saba, 2); assert.strictEqual(WS.countOf(L.inv, 'fish_saba'), 2);
    assert.ok(!WS.applyOp(C, L, { t: 'send', items: [['fish_saba', 9]] }, store).ok, '持っているより多くは送れない');
    assert.ok(!WS.applyOp(C, L, { t: 'send', items: [['wood_axe', 1]] }, store).ok, '道具は送れない');
    assert.ok(!WS.applyOp(C, L, { t: 'send', items: [['fish_aji', 0]] }, store).ok && !WS.applyOp(C, L, { t: 'send', items: [['nope', 1]] }, store).ok);
    assert.ok(WS.applyOp(C, L, { t: 'trade', trade: 'fish_iron' }, null).ok, '魚どれでも 6 → 鉄');
    assert.strictEqual(WS.countOf(L.inv, 'iron'), 1); assert.strictEqual(WS.groupCount(C, L.inv, '@fish'), 1);
    assert.ok(!WS.applyOp(C, L, { t: 'trade', trade: 'pearl_diamond' }, null).ok, '真珠 → ダイヤは釣り人の銀から');
    assert.ok(WS.applyOp(C, { ...L, badges: { fisher: 1 } }, { t: 'trade', trade: 'pearl_diamond' }, null).ok);
    const r = WS.applyOp(C, L, { t: 'trade', trade: 'legend_diamond' }, null);
    assert.ok(r.ok && WS.countOf(L.inv, 'diamond') === 3 && WS.countOf(L.inv, 'golden_fish') === 0, '激レア 1 → ダイヤ 3');
    assert.ok(!WS.applyOp(C, L, { t: 'trade', trade: 'nope' }, null).ok && !WS.applyOp(C, L, { t: 'trade', trade: 'fish_coal', times: 99 }, null).ok);
    for (const T of C.workshop.trades) for (const k of [...Object.keys(T.give), ...Object.keys(T.get)]) assert.ok(k.startsWith('@') || C.items[k], '交換の表の物がある：' + k);
  });

  at('工房：宝箱の確率（段の合計 1・激レアは 1〜3%）・帯の止まる所が当たり・激レアの印と絵', async () => {
    const WS = await imp('js/workshop.js'), C = cfg();
    const T = WS.boxTiers(C);
    assert.deepStrictEqual(T.map((x) => x.id), ['common', 'uncommon', 'rare', 'epic', 'legend'], '段は 5 つ（白・緑・青・紫・黄）');
    assert.ok(Math.abs(T.reduce((a, x) => a + x.p, 0) - 1) < 1e-9, '段の見こみの合計は 1');
    const lp = T.find((x) => x.id === 'legend').p, G = C.workshop.legend;
    for (const p of [lp, G.fishP]) assert.ok(p >= 0.01 && p <= 0.03, '激レアは 1〜3%');
    assert.ok(G.treasureP >= G.fishP && G.treasureP <= 0.06, '宝探しは少し高い');
    const legends = Object.entries(C.items).filter(([, v]) => v.rarity === 'legend').map(([k]) => k);
    assert.ok(legends.length >= 9 && legends.length <= 13, '激レアは 8〜12 種＋特別な物');
    for (const k of [...legends, 'treasure_box', ...G.fish.map((x) => x[0]), ...G.treasure.map((x) => x[0])]) { assert.ok(fs.existsSync(path.join(ROOT, 'icons', k + '.png')), '絵がある：' + k); assert.ok(C.items[k], 'items にある：' + k); }
    for (const x of T.find((y) => y.id === 'legend').items) assert.strictEqual(C.items[x[0]].rarity, 'legend', '激レアの段は rarity: legend だけ');
    const R = (await imp('js/play/rules.js')).makeRng(7), cnt = {};
    for (let i = 0; i < 20000; i++) { const g = WS.rollBox(C, R.next); cnt[g.tier] = (cnt[g.tier] || 0) + 1; assert.ok(WS.boxOk(C, [g.item, g.n])); }
    for (const x of T) assert.ok(Math.abs(cnt[x.id] / 20000 - x.p) < 0.012, '本当の確率どおり：' + x.id);
    const got = { item: 'golden_fish', n: 1, tier: 'legend' }, strip = WS.boxStrip(C, R.next, got, 44, 37);
    assert.strictEqual(strip.length, 44); assert.deepStrictEqual(strip[37], ['golden_fish', 1, 'legend'], '止まる所が当たり');
    assert.ok(strip.filter((x) => x[2] === 'legend').length <= 6, '激レアはまれに混ざるだけ');
    assert.ok(!WS.boxOk(C, ['diamond', 99]) && !WS.boxOk(C, null));
    assert.strictEqual(WS.rollLegend(C, 'fish', () => 0.99), null);
    assert.ok(G.fish.some(([k]) => k === WS.rollLegend(C, 'fish', seq([0.001, 0.5]))));
    // 熟練度：次の段まで
    const nb = WS.badgeNext(C, { fished: 12, gathered: { wood: 0 } }), fi = nb.find((b) => b.id === 'fisher');
    assert.deepStrictEqual([fi.tier, fi.next, fi.left], [0, 50, 38]);
    assert.ok(C.badges.list.fisher && fs.existsSync(path.join(ROOT, 'icons', 'badge_fisher_3.png')), '釣り人のバッジ');
  });

  t('工房：受け口（worker.mjs）の決まりは js/workshop.js と同じ文字', () => {
    const SW = require(path.join(ROOT, 'tools', 'sync_workshop.js'));
    const a = SW.block(fs.readFileSync(path.join(ROOT, 'js', 'workshop.js'), 'utf8')), b = SW.block(fs.readFileSync(path.join(ROOT, 'tools', 'webhook', 'worker.mjs'), 'utf8'));
    assert.ok(a && a.length > 2000);
    assert.strictEqual(b, a, 'node tools/sync_workshop.js で写す');
  });

  at('工房：受け口の /shop/state・/shop/do・/box/open（抽選と止まる所は受け口）・釣りの激レア・宝を掘ると宝箱・pull', async () => {
    const W = await imp('tools/webhook/worker.mjs');
    W._resetSiteConfig(); W._resetSiteFiles();
    const store = new Map();
    const kv = { get: async (k) => (store.has(k) ? store.get(k) : null), put: async (k, v) => { store.set(k, v); }, delete: async (k) => { store.delete(k); }, list: async ({ prefix }) => ({ keys: [...store.keys()].filter((k) => k.startsWith(prefix)).map((name) => ({ name })), list_complete: true }) };
    const life = { bob: { level: 1, badges: {}, slots: 9, inv: [{ item: 'log', n: 2 }, { item: 'fish_aji', n: 6 }, { item: 'treasure_box', n: 1 }, null, null, null, null, null, null] } };
    let wsJson = { applied: {}, seen: [] }, advOnT = false, lkPost = 'ABCde1';
    const realFetch = globalThis.fetch;
    globalThis.fetch = async (url) => {
      const u = String(url);
      if (u.endsWith('/data/config.json')) { const C = cfg(); C.adventure = { ...C.adventure, on: advOnT, like: { src: 'post', post: lkPost } }; return new Response(JSON.stringify(C), { status: 200 }); }
      if (u.endsWith('/data/life.json')) return new Response(JSON.stringify(life), { status: 200 });
      if (u.endsWith('/data/workshop.json')) return new Response(JSON.stringify(wsJson), { status: 200 });
      return new Response('{}', { status: 404 });
    };
    let rv = [0.5];
    const env = { TOWN_KV: kv, DM_QUEUE_TOKEN: 'q'.repeat(24), SITE_ORIGIN: 'https://isle.example', _rnd: () => rv.shift() ?? 0.5 };
    const call = async (p, tok, body) => { const res = await W.default.fetch(new Request('https://w.example' + p, { method: body === undefined ? 'GET' : 'POST', headers: tok ? { Authorization: 'Bearer ' + tok } : {}, body: body === undefined ? undefined : JSON.stringify(body) }), env, { waitUntil: () => {} }); return { status: res.status, j: await res.json().catch(() => null) }; };
    try {
      const tk = await W.issueMe(env, 'bob');
      let r = await call('/shop/state', tk);
      assert.strictEqual(r.status, 200); assert.strictEqual(r.j.slots, 9); assert.strictEqual(r.j.left, 20);
      assert.strictEqual((await call('/shop/state')).status, 401, '印なしは 401');
      // チェストへ送る：持っている分だけ
      r = await call('/shop/do', tk, { t: 'send', items: [['fish_aji', 9]] }); assert.strictEqual(r.status, 400); assert.match(r.j.why, /足りない/);
      r = await call('/shop/do', tk, { t: 'send', items: [['fish_aji', 2]] }); assert.strictEqual(r.status, 200);
      assert.strictEqual(r.j.inv.find((s) => s && s.item === 'fish_aji').n, 4, 'まだ届いていない頼みも引いて見せる');
      r = await call('/shop/do', tk, { t: 'send', items: [['fish_aji', 5]] }); assert.strictEqual(r.status, 400, '前の頼みの分も数える');
      r = await call('/shop/do', tk, { t: 'craft', recipe: 'wood_fishing_rod' }); assert.strictEqual(r.status, 200, r.j && r.j.why);
      assert.strictEqual((await call('/shop/do', tk, { t: 'craft', recipe: 'stone_axe' })).status, 400, 'バッジがないと石の斧は作れない');
      assert.strictEqual((await call('/shop/do', tk, { t: 'hack' })).status, 400);
      // 釣り：激レアは受け口が決める（_rnd が 0 なら当たり）
      const fk = cfg().fishing.seaFish[0][0], sz = cfg().fishing.sizes[fk];
      rv = [0, 0];
      r = await call('/play/fish', tk, { item: fk, cm: sz.min, legend: 'old_crown' });
      assert.ok(cfg().workshop.legend.fish.some(([k]) => k === r.j.legend), '画面が送った物ではなく、受け口が決めた物');
      // 宝を掘ると、その場で宝箱が開いて中身が入る（宝箱のままでは入れない。2 回目はなし）
      rv = [0.99, 0.9, 0.1];
      r = await call('/play/treasure', tk, {}); assert.strictEqual(r.j.box, 0); assert.strictEqual(r.j.legend, null);
      assert.strictEqual(r.j.tier, 'rare'); assert.ok(W.boxOk(cfg(), r.j.got), '中身は宝箱の段から');
      r = await call('/play/treasure', tk, {}); assert.strictEqual(r.j.got, null);
      // 宝箱を開ける：帯の stop が中身と同じ
      rv = [0.9, 0.1];
      r = await call('/box/open', tk, {});
      assert.strictEqual(r.status, 200, r.j && r.j.why);
      assert.strictEqual(r.j.op.tier, 'rare'); assert.deepStrictEqual(r.j.strip[r.j.stop].slice(0, 2), r.j.op.got);
      assert.ok(r.j.offset > 0.1 && r.j.offset < 0.9);
      assert.strictEqual((await call('/box/open', tk, {})).status, 400, '宝箱はもうない');
      // pull に頼みと宝箱・激レアが入る
      const pl = await call('/play/pull?days=1', null);
      assert.strictEqual(pl.status, 403);
      const res = await W.default.fetch(new Request('https://w.example/play/pull?days=1', { headers: { Authorization: 'Bearer ' + 'q'.repeat(24) } }), env, {});
      const pj = await res.json(), d = Object.keys(pj.shop)[0];
      assert.deepStrictEqual(pj.shop[d].bob.map((o) => o.t).filter((t) => t !== 'coin'), ['send', 'craft', 'gain', 'gain', 'open'], 'もらった物も同じ列に時刻の順で（島コインが on の時は、ミッションの島コイン coin も間に入る）');
      assert.strictEqual(pj.shop[d].bob[3].src, 'treasure'); assert.ok(!pj.shop[d].bob[3].items.some(([k]) => k === 'treasure_box'), '宝探しは中身だけ');
      assert.strictEqual(pj.shop[d].bob[2].src, 'fish'); assert.strictEqual(pj.shop[d].bob[2].items.length, 2, '魚と激レア');
      assert.strictEqual(pj.days[d].bob.box || 0, 0,'宝探しは宝箱を数えない（その場で開ける）'); assert.strictEqual(pj.days[d].bob.legend.length, 1);
      const PL = require(path.join(ROOT, 'tools', 'play.js'));
      const c = PL.clean(pj);
      assert.deepStrictEqual(c.shop[d].bob.map((o) => o.t), ['send', 'craft', 'gain', 'gain', 'open']);
      assert.strictEqual((await call('/shop/state', tk)).j.left, 17, 'もらった物は 1 日の回数に数えない'); assert.strictEqual(c.days[d].bob.box, 0);
      // 毎日の更新が入れたら（workshop.json の seen・applied）、受け口は二重に数えない
      wsJson = { seen: pj.shop[d].bob.map((o) => o.id) };
      W._resetSiteFiles();
      r = await call('/shop/state', tk);
      assert.strictEqual(r.j.ops.length, 0);
      { r = await call('/shop/state', tk); const before = r.j.left, aji = (r.j.inv.find((s) => s && s.item === 'fish_aji') || { n: 0 }).n; assert.ok(aji >= 2);
        r = await call('/shop/do', tk, { t: 'batch', ops: [{ t: 'send', items: [['fish_aji', 1]] }, { t: 'send', items: [['fish_aji', 1]] }] }); assert.strictEqual(r.status, 200, r.j && r.j.why);
        assert.strictEqual(r.j.left, before - 1, 'まとめて保存は 1 回と数える'); assert.strictEqual(r.j.ops.filter((o) => o.b).length, 2, 'まとめた 2 つは同じ印');
        r = await call('/shop/do', tk, { t: 'batch', ops: [{ t: 'send', items: [['fish_aji', 1]] }, { t: 'send', items: [['fish_aji', 99]] }] }); assert.strictEqual(r.status, 400, '1 つでもだめなら何も積まない');
        r = await call('/shop/state', tk); assert.strictEqual(r.j.left, before - 1); assert.strictEqual(r.j.inv.find((s) => s && s.item === 'fish_aji').n, aji - 2);
        assert.strictEqual((await call('/shop/do', tk, { t: 'batch', ops: [{ t: 'batch', ops: [] }] })).status, 400);
        assert.strictEqual((await call('/shop/dgshard', tk, { do: 'give', n: 5 })).status, 403, '冒険のかけらは管理者だけ'); assert.strictEqual((await call('/shop/dgshard', tk, { do: 'forge', id: 'boss_w', lv: 1 })).status, 403, '強くするのも管理者だけ');
        assert.strictEqual((await call('/play/dungeon', tk, { do: 'job', job: 'bow' })).status, 403, '冒険を出す前は記録も管理者だけ');
        // 冒険をみんなに出した時（config.adventure.on）：かけらを入れる・クラス・記録だけ開く。1 日 60 個まで。ストーン作りと強化は管理者だけのまま
        const LK = (h) => JSON.stringify({ followers: 1, at: 'x', likes: { latest: 730, sum10: 2100, at: new Date(Date.now() - h * 3600e3).toISOString(), code: 'ABCde1', postId: '5', post: 410, postAt: new Date(Date.now() - h * 3600e3).toISOString() } });
        store.set('stats', LK(1)); assert.ok(!('likes' in (await call('/me', tk)).j), '冒険を出す前は、いいねの数を返さない');
        advOnT = true; W._resetSiteConfig();
        assert.deepStrictEqual((await call('/me', tk)).j.likes, { latest: 730, sum10: 2100, post: 410 }); lkPost = ''; W._resetSiteConfig(); assert.ok(!('post' in (await call('/me', tk)).j.likes), '投稿を決めていない間は返さない'); lkPost = 'ABCde1'; W._resetSiteConfig(); store.set('stats', LK(30)); assert.ok(!('likes' in (await call('/me', tk)).j), '1 日より古い数は使わない');
        store.delete('stats'); r = await call('/me', tk); assert.strictEqual(r.status, 200, '数がなくても /me は動く'); assert.ok(!('likes' in r.j));
        r = await call('/shop/dgshard', tk, { do: 'give', n: 50 }); assert.strictEqual(r.status, 200, r.j && r.j.why); assert.strictEqual(r.j.op.shards, 50);
        r = await call('/shop/dgshard', tk, { do: 'give', n: 50 }); assert.strictEqual(r.status, 200); assert.strictEqual(r.j.op.shards, 10, '1 日 60 個まで');
        assert.strictEqual((await call('/shop/dgshard', tk, { do: 'give', n: 1 })).status, 429);
        assert.strictEqual((await call('/shop/dgshard', tk, { do: 'stone' })).status, 403); assert.strictEqual((await call('/shop/dgshard', tk, { do: 'forge', id: 'boss_w', lv: 1 })).status, 403);
        r = await call('/play/dungeon', tk, { do: 'job', job: 'bow' }); assert.ok(r.status === 403 && r.j.error === 'lv', '村人 Lv5 より下は冒険の記録・クラスを受け付けない'); assert.strictEqual((await call('/play/dungeon', tk, { do: 'get' })).status, 200, '控えを読むのはよい');
        life.bob.level = 5; W._resetSiteFiles();
        assert.strictEqual((await call('/play/dungeon', tk, { do: 'job', job: 'king' })).status, 400);
        assert.strictEqual((await call('/play/dungeon', tk, { do: 'job', job: 'bow' })).j.job, 'bow'); assert.strictEqual((await call('/play/dungeon', tk, { do: 'job', job: 'mage' })).j.job, 'bow', 'クラスは 1 回だけ');
        assert.strictEqual((await call('/play/dungeon', tk, { do: 'save', save: '{"bag":{}}' })).status, 200); r = await call('/play/dungeon', tk, { do: 'get' }); assert.strictEqual(r.j.save, '{"bag":{}}'); assert.strictEqual(r.j.job, 'bow', '控えを預けてもクラスは消えない');
        advOnT = false; W._resetSiteConfig();
        assert.ok(/sf\.results[^\n]*seen\.add\(id\)/.test(fs.readFileSync(path.join(ROOT, 'tools/webhook/worker.mjs'), 'utf8')), '管理者用の村人の当てた分は二重に足さない'); }
    } finally { globalThis.fetch = realFetch; W._resetSiteFiles(); W._resetSiteConfig(); }
  });

  at('工房：毎日の更新（tools/workshop.js）が手に入れた物と頼みを当てる・二重に当てない・年表に出す', async () => {
    const WSK = require(path.join(ROOT, 'tools', 'workshop.js'));
    const C = cfg();
    const S = {
      config: C, villagers: [{ key: 'bob', display: 'ボブ', joinedDay: 1 }],
      state: { store: {} }, life: { bob: { level: 1, badges: {}, slots: 6, inv: [{ item: 'fish_aji', n: 30 }, null, null, null, null, null], diary: [{ day: 5, text: '' }] } },
    };
    const d = '2026-11-27';
    const play = {
      shop: { [d]: { bob: [
        { id: 'gggg1', t: 'gain', src: 'fish', items: [['fish_saba', 1], ['golden_fish', 1]], at: d + 'T00:10:00Z' },
        { id: 'gggg2', t: 'gain', src: 'fish', items: [['old_boot', 1]], at: d + 'T00:20:00Z' },
        { id: 'gggg3', t: 'gain', src: 'treasure', items: [['treasure_box', 1]], at: d + 'T00:30:00Z' },
        { id: 'aaaa1', t: 'send', items: [['fish_aji', 3]], at: d + 'T01:00:00Z' },
        { id: 'aaaa2', t: 'open', got: ['diamond', 1], tier: 'rare', at: d + 'T02:00:00Z' },
        { id: 'aaaa3', t: 'send', items: [['fish_aji', 999]], at: d + 'T03:00:00Z' },
      ] } },
    };
    const H = [], hist = (type, text, x) => H.push({ type, text, ...x });
    const now = Date.parse(d + 'T03:00:00Z');
    const st = WSK.stepWorkshop(S, { day: 5, date: d, play, hist, now });
    const L = S.life.bob;
    assert.strictEqual(L.fished, 1, '釣った魚は釣り人のバッジに数える');
    assert.strictEqual(S.state.store.fish_aji, 3, 'チェストに入った');
    assert.ok(S.workshop.results.aaaa1.ok && S.workshop.results.aaaa2.ok && !S.workshop.results.aaaa3.ok, 'できない頼みは当てない');
    assert.strictEqual(L.inv.filter((s) => s && s.item === 'fish_aji').reduce((a, s) => a + s.n, 0) + (S.state.store.fish_aji || 0), 30, '魚の数は変わらない');
    assert.strictEqual(L.inv.filter((s) => s && s.item === 'fish_aji').length, 1, '同じ物は 1 つにまとまる');
    assert.ok(H.some((h) => /ボブさんが激レアの黄金の魚を見つけた！/.test(h.text)), '激レアは年表に');
    assert.ok(H.some((h) => h.type === 'chest' && /ボブさんがアジ 3 個を島のチェストに入れた/.test(h.text)), 'チェストに入れたのも年表に');
    assert.ok(st.legend >= 1);
    const before = JSON.stringify([L.inv, S.state.store]);
    WSK.stepWorkshop(S, { day: 6, date: '2026-11-28', play, hist, now });
    assert.strictEqual(JSON.stringify([L.inv, S.state.store]), before, '同じ記録をもう一度読んでも二重に当てない');
    assert.ok(S.workshop.seen.includes('gggg1') && S.workshop.results.gggg3.ok);
    assert.ok(!L.inv.some((s) => s && s.item === 'treasure_box'), '宝箱は開けた分だけ減る');
  });

  at('防具とストーン：穴の数・石の色・モッドの数と幅・ユニーク・同じモッドは付かない', async () => {
    const WS = await imp('js/workshop.js'), C = cfg(), G = WS.gearCfg(C);
    const R = (await imp('js/play/rules.js')).makeRng(11);
    assert.deepStrictEqual(G.holes, [0.35, 0.35, 0.22, 0.08]); assert.ok(Math.abs(G.holes.reduce((a, b) => a + b, 0) - 1) < 1e-9);
    assert.deepStrictEqual(G.colors.map((x) => [x[0], x[1]]), [['common', 0.62], ['uncommon', 0.22], ['rare', 0.1], ['epic', 0.04], ['legend', 0.02]], '色は宝箱と同じ 5 段・同じ確率');
    assert.deepStrictEqual(G.modCount, [0.5, 0.3, 0.15, 0.05]);
    assert.ok(G.uniqueP > 0 && G.uniqueP <= 0.005, 'ユニークは超低確率');
    const mods = Object.keys(WS.GEAR_MODS).filter((k) => !k.startsWith('u_'));
    assert.strictEqual(mods.length, 20, 'モッドは 20 種');
    assert.deepStrictEqual(['atk', 'def', 'life'].map((f) => mods.filter((k) => WS.GEAR_MODS[k][0] === f).length), [7, 6, 7], '攻め 7・守り 6・くらし 7');
    const hc = [0, 0, 0, 0], cc = {}, nc = [0, 0, 0, 0, 0]; let uq = 0;
    for (let i = 0; i < 20000; i++) {
      hc[WS.rollHoles(C, R.next)]++;
      const s = WS.rollStone(C, R.next, 'st' + String(i).padStart(5, '0'));
      assert.ok(WS.stoneOk(C, s), JSON.stringify(s));
      assert.strictEqual(new Set(s.m.map((x) => x[0])).size, s.m.length, '同じ石に同じモッドは付かない');
      cc[s.c] = (cc[s.c] || 0) + 1; nc[s.m.length]++; if (s.u) uq++;
    }
    G.holes.forEach((p, i) => assert.ok(Math.abs(hc[i] / 20000 - p) < 0.015, '穴 ' + i));
    G.colors.forEach(([c, p]) => assert.ok(Math.abs(cc[c] / 20000 - p) < 0.012, '色 ' + c));
    G.modCount.forEach((p, i) => assert.ok(Math.abs(nc[i + 1] / 20000 - p) < 0.015, 'モッド ' + (i + 1) + ' 個'));
    assert.ok(uq < 120, 'ユニークはまれ');
    const u = WS.rollStone(C, seq([0.1, 0.1, 0.0001, 0.6, 0.5, 0.3, 0.2]), 'uniq1');
    assert.ok(u.u && u.u[0].startsWith('u_') && WS.GEAR_MODS[u.u[0]][0] === u.f, 'ユニークは系統に合った特別なモッド');
    assert.ok(WS.modRange(C, 'atk', 'legend')[1] > WS.modRange(C, 'atk', 'rare')[1] && WS.modRange(C, 'atk', 'rare')[1] > WS.modRange(C, 'atk', 'common')[1], '色が上がるほど上限が上がる');
    assert.strictEqual(WS.modRange(C, 'atk', 'legend')[0], WS.modRange(C, 'atk', 'common')[0], '下限は同じ');
    assert.ok(!WS.stoneOk(C, { id: 'bad01', c: 'common', f: 'atk', m: [['atk', 3], ['atk', 4]] }), '同じモッド 2 つはだめ');
    assert.ok(!WS.stoneOk(C, { id: 'bad02', c: 'common', f: 'atk', m: [['atk', 99]] }), '幅の外はだめ');
    assert.ok(!WS.stoneOk(C, { id: 'bad03', c: 'common', f: 'atk', m: [['walk', 3]] }), '系統がちがうモッドはだめ');
    assert.ok(!WS.stoneOk(C, { id: 'bad04', c: 'common', f: 'life', m: [['u_gold', 3]] }), 'ユニークのモッドはふつうの所に付かない');
    for (const p of WS.GEAR_PARTS) for (const m of WS.GEAR_MATS) assert.ok(fs.existsSync(path.join(ROOT, 'icons', WS.armorIcon(p, m) + '.png')), '絵：' + p + m);
    for (const k of ['stone_common', 'stone_uncommon', 'stone_rare', 'stone_epic', 'stone_legend', 'stone_unique', 'stone_shard']) assert.ok(fs.existsSync(path.join(ROOT, 'icons', k + '.png')), '絵：' + k);
    assert.strictEqual(WS.armorName(C, 'head', 'gold'), '金のかんむり', '頭はかんむり');
  });

  at('防具とストーン：作る・つける・はめる・外す・砕く（かけら）・振り直す（10／15）・セット効果・見つけた石', async () => {
    const WS = await imp('js/workshop.js'), C = cfg(), G = WS.gearCfg(C);
    const L = { slots: 6, inv: [{ item: 'iron', n: 12 }, { item: 'leather', n: 3 }, null, null, null, null] };
    let r = WS.applyOp(C, L, { t: 'armor', part: 'chest', mat: 'iron', holes: 3, aid: 'arm01' });
    assert.ok(r.ok, r.why); assert.strictEqual(WS.countOf(L.inv, 'iron'), 12 - G.parts.chest.n, '鉄を使う');
    assert.strictEqual(L.kit.on.chest, 'arm01', '空いていればすぐつける'); assert.strictEqual(L.kit.armor[0].st.length, 3);
    assert.ok(!WS.applyOp(C, L, { t: 'armor', part: 'head', mat: 'leather', holes: 4, aid: 'arm02' }).ok, '穴は 0〜3');
    assert.match(WS.applyOp(C, L, { t: 'armor', part: 'chest', mat: 'leather', holes: 0, aid: 'arm03' }).why, /材料が足りない/);
    assert.ok(WS.applyOp(C, L, { t: 'armor', part: 'chest', mat: 'iron', holes: 1, aid: 'arm04' }).ok);
    assert.strictEqual(L.kit.on.chest, 'arm01', 'もうつけていれば、つけかえない');
    assert.ok(WS.applyOp(C, L, { t: 'wear', armor: 'arm04' }).ok && L.kit.on.chest === 'arm04');
    assert.ok(WS.applyOp(C, L, { t: 'wear', armor: 'arm01' }).ok);
    // 見つけた石（宝箱・宝探し・釣り）
    const st = (id, f, m, c = 'common') => ({ id, c, f, m });
    r = WS.applyOp(C, L, { t: 'gain', items: [], src: 'fish', stones: [st('s0001', 'life', [['walk', 3], ['shard', 10]]), st('s0002', 'life', [['walk', 2]]), st('s0003', 'life', [['fish', 4]])] });
    assert.ok(r.ok, r.why); assert.strictEqual(L.kit.stones.length, 3);
    assert.ok(!WS.applyOp(C, L, { t: 'gain', items: [], stones: [st('s0009', 'atk', [['atk', 99]])] }).ok, '変な石は入れない');
    for (const [i, id] of ['s0001', 's0002', 's0003'].entries()) assert.ok(WS.applyOp(C, L, { t: 'socket', armor: 'arm01', hole: i, stone: id }).ok);
    assert.ok(!WS.applyOp(C, L, { t: 'socket', armor: 'arm01', hole: 3, stone: 's0001' }).ok, 'ない穴');
    let S = WS.gearStats(C, L.kit);
    assert.strictEqual(S.sets.life, 1, 'くらしの石 3 つでセット効果');
    assert.strictEqual(S.sum.walk, 3 + 2 + G.sets.life.find((x) => x[0] === 'walk')[1]);
    assert.strictEqual(S.def, WS.armorDef(C, 'chest', 'iron'));
    assert.ok(WS.gearBoost(S, 'walk') > 1 && WS.gearBoost({ sum: { walk: 999 } }, 'walk') <= 1.3, '歩く速さは上限つき');
    // 外す → 砕く（かけら。くらしの「かけら」で少し増える）
    assert.ok(WS.applyOp(C, L, { t: 'unsocket', armor: 'arm01', hole: 2 }).ok); assert.strictEqual(L.kit.stones.length, 1);
    assert.ok(!WS.applyOp(C, L, { t: 'crush', stone: 's0001' }).ok, 'はめている石は砕けない');
    r = WS.applyOp(C, L, { t: 'crush', stone: 's0003' }); assert.ok(r.ok);
    assert.strictEqual(L.kit.shards + L.kit.sf, 1 * (1 + 10 / 100), 'かけらの端数も持っておく');
    // 振り直し：10 個でぜんぶ・15 個で 1 つ残す
    assert.match(WS.applyOp(C, L, { t: 'reroll', stone: 's0001', mods: [['xp', 5], ['dig', 3]] }).why, /かけらが足りない/);
    L.kit.shards = 30;
    assert.ok(!WS.applyOp(C, L, { t: 'reroll', stone: 's0001', mods: [['xp', 5]] }).ok, '数はそのまま');
    assert.ok(WS.applyOp(C, L, { t: 'reroll', stone: 's0001', mods: [['xp', 5], ['dig', 3]] }).ok); assert.strictEqual(L.kit.shards, 20);
    assert.ok(!WS.applyOp(C, L, { t: 'reroll', stone: 's0001', lock: 'xp', mods: [['xp', 6], ['fish', 3]] }).ok, '固定したモッドは値もそのまま');
    assert.ok(WS.applyOp(C, L, { t: 'reroll', stone: 's0001', lock: 'xp', mods: [['xp', 5], ['fish', 3]] }).ok); assert.strictEqual(L.kit.shards, 5);
    const s1 = { id: 'zz001', c: 'rare', f: 'atk', m: [['atk', 3], ['crit', 2], ['boss', 4]] };
    for (let i = 0; i < 200; i++) { const m = WS.rerollMods(C, s1, 'crit', Math.random); assert.strictEqual(m.length, 3); assert.ok(m.some((x) => x[0] === 'crit' && x[1] === 2)); assert.strictEqual(new Set(m.map((x) => x[0])).size, 3); }
    // 手放す：石は持ち物へもどる
    assert.ok(WS.applyOp(C, L, { t: 'scrap', armor: 'arm01' }).ok); assert.ok(!L.kit.on.chest && L.kit.stones.length === 2);
    // 宝箱から石。石がいっぱいならかけらに（なくさない）
    const L2 = { slots: 3, inv: [{ item: 'treasure_box', n: 1 }, null, null], kit: { stones: Array.from({ length: G.maxStones }, (_, i) => st('f' + String(i).padStart(4, '0'), 'def', [['hp', 2]])), shards: 0 } };
    assert.ok(WS.applyOp(C, L2, { t: 'open', got: ['log', 6], tier: 'common', stone: st('new01', 'atk', [['atk', 2]], 'epic') }).ok);
    assert.strictEqual(L2.kit.stones.length, G.maxStones); assert.strictEqual(L2.kit.shards, G.shards.epic);
    // 見本の確かめ：simulate は元の gear を変えない
    const L3 = { slots: 3, inv: [{ item: 'leather', n: 9 }, null, null], kit: { stones: [], shards: 0 } };
    WS.simulate(C, L3, [], [{ t: 'armor', part: 'head', mat: 'leather', holes: 2, aid: 'arm09' }]);
    assert.strictEqual(L3.kit.armor, undefined);
  });

  at('防具とストーン：受け口が穴の数・新しいモッド・見つける石を決める・はめるのは 1 日の回数に数えない・pull と毎日の更新', async () => {
    const W = await imp('tools/webhook/worker.mjs');
    W._resetSiteConfig(); W._resetSiteFiles();
    const store = new Map();
    const kv = { get: async (k) => (store.has(k) ? store.get(k) : null), put: async (k, v) => { store.set(k, v); }, delete: async (k) => { store.delete(k); }, list: async ({ prefix }) => ({ keys: [...store.keys()].filter((k) => k.startsWith(prefix)).map((name) => ({ name })), list_complete: true }) };
    const life = { amy: { level: 1, badges: {}, slots: 6, inv: [{ item: 'gold', n: 9 }, { item: 'treasure_box', n: 2 }, null, null, null, null], kit: { stones: [{ id: 'aa001', c: 'rare', f: 'life', m: [['walk', 4], ['dig', 3]] }], shards: 25 } } };
    const realFetch = globalThis.fetch;
    globalThis.fetch = async (url) => {
      const u = String(url);
      if (u.endsWith('/data/config.json')) return new Response(fs.readFileSync(path.join(ROOT, 'data', 'config.json'), 'utf8'), { status: 200 });
      if (u.endsWith('/data/life.json')) return new Response(JSON.stringify(life), { status: 200 });
      if (u.endsWith('/data/workshop.json')) return new Response(JSON.stringify({ seen: [] }), { status: 200 });
      return new Response('{}', { status: 404 });
    };
    let rv = [];
    const env = { TOWN_KV: kv, DM_QUEUE_TOKEN: 'q'.repeat(24), SITE_ORIGIN: 'https://isle.example', _rnd: () => rv.shift() ?? 0.5 };
    const call = async (p, tok, body) => { const res = await W.default.fetch(new Request('https://w.example' + p, { method: body === undefined ? 'GET' : 'POST', headers: tok ? { Authorization: 'Bearer ' + tok } : {}, body: body === undefined ? undefined : JSON.stringify(body) }), env, { waitUntil: () => {} }); return { status: res.status, j: await res.json().catch(() => null) }; };
    try {
      const tk = await W.issueMe(env, 'amy');
      rv = [0.99];
      let r = await call('/shop/do', tk, { t: 'armor', part: 'head', mat: 'gold', holes: 0 });
      assert.strictEqual(r.status, 200, r.j && r.j.why);
      assert.strictEqual(r.j.op.holes, 3, '穴の数は受け口が決める（画面の holes は使わない）');
      const aid = r.j.op.aid; assert.ok(r.j.kit.on.head === aid && r.j.kit.armor[0].st.length === 3);
      r = await call('/shop/do', tk, { t: 'socket', armor: aid, hole: 1, stone: 'aa001' }); assert.strictEqual(r.status, 200, r.j && r.j.why);
      assert.strictEqual(r.j.left, 19, 'はめるのは回数に数えない');
      r = await call('/shop/do', tk, { t: 'reroll', stone: 'aa001', lock: 'walk', mods: [['walk', 99], ['dig', 99]] }); assert.strictEqual(r.status, 200, r.j && r.j.why);
      const ns = r.j.kit.armor[0].st[1]; assert.ok(ns.m.some((x) => x[0] === 'walk' && x[1] === 4), '固定したモッドは残る'); assert.ok(ns.m.every((x) => x[1] < 99), '新しいモッドは受け口が決める');
      assert.strictEqual(r.j.kit.shards, 10);
      // 宝箱から石（_rnd：段・中身・石の見こみ・石の中身）
      rv = [0.1, 0.1, 0.01, 0.1, 0.5, 0.1, 0.4, 0.4];
      r = await call('/box/open', tk, {}); assert.strictEqual(r.status, 200, r.j && r.j.why);
      assert.ok(r.j.op.stone && W.stoneOk(cfg(), r.j.op.stone), '宝箱からストーン'); assert.strictEqual(r.j.kit.stones.length, 1);
      // 釣りで石
      const fk = cfg().fishing.seaFish[0][0];
      rv = [0.99, 0.001, 0.2, 0.2, 0.9, 0.3];
      r = await call('/play/fish', tk, { item: fk, cm: cfg().fishing.sizes[fk].min }); assert.strictEqual(r.status, 200); assert.strictEqual(r.j.stone, null, '釣りではストーンは出ない');
      const res = await W.default.fetch(new Request('https://w.example/play/pull?days=1', { headers: { Authorization: 'Bearer ' + 'q'.repeat(24) } }), env, {});
      const pj = await res.json(), d = Object.keys(pj.shop)[0], ops = pj.shop[d].amy;
      assert.deepStrictEqual(ops.map((o) => o.t), ['armor', 'socket', 'reroll', 'open', 'gain']);
      const PL = require(path.join(ROOT, 'tools', 'play.js')), c = PL.clean(pj);
      assert.deepStrictEqual(c.shop[d].amy, JSON.parse(JSON.stringify(ops)), 'pull を通しても形がそのまま');
      // 毎日の更新で本当の持ち物に入る
      const WSK = require(path.join(ROOT, 'tools', 'workshop.js'));
      const Sx = { config: cfg(), villagers: [{ key: 'amy', display: 'エイミー', joinedDay: 1 }], state: { store: {} }, life: { amy: { ...JSON.parse(JSON.stringify(life.amy)), diary: [{ day: 3, text: '' }] } } };
      WSK.stepWorkshop(Sx, { day: 3, date: d, play: c, hist: () => {}, now: Date.now() });
      const g = Sx.life.amy.kit;
      assert.ok(Object.values(Sx.workshop.results).every((x) => x.ok), JSON.stringify(Sx.workshop.results));
      assert.strictEqual(g.armor.length, 1); assert.strictEqual(g.stones.length, 1); assert.strictEqual(g.shards, 10);
      assert.match(Sx.life.amy.diary[0].text, /金のかんむりを作った（穴 3 個）/);
    } finally { globalThis.fetch = realFetch; W._resetSiteFiles(); W._resetSiteConfig(); }
  });

  at('戦いの石（/shop/battle）：管理者だけ・石は受け口が決める・結果の照合・1 日の上限・戦いのユニークは宝箱には出ない', async () => {
    const W = await imp('tools/webhook/worker.mjs');
    W._resetSiteConfig(); W._resetSiteFiles();
    const store = new Map();
    const kv = { get: async (k) => (store.has(k) ? store.get(k) : null), put: async (k, v) => { store.set(k, v); }, delete: async (k) => { store.delete(k); }, list: async ({ prefix }) => ({ keys: [...store.keys()].filter((k) => k.startsWith(prefix)).map((name) => ({ name })), list_complete: true }) };
    const life = { amy: { level: 1, badges: {}, slots: 6, inv: [{ item: 'gold', n: 9 }, { item: 'treasure_box', n: 2 }, null, null, null, null], kit: { stones: [{ id: 'aa001', c: 'rare', f: 'life', m: [['walk', 4], ['dig', 3]] }], shards: 25 } } };
    const realFetch = globalThis.fetch;
    globalThis.fetch = async (url) => {
      const u = String(url);
      if (u.endsWith('/data/config.json')) return new Response(fs.readFileSync(path.join(ROOT, 'data', 'config.json'), 'utf8'), { status: 200 });
      if (u.endsWith('/data/life.json')) return new Response(JSON.stringify(life), { status: 200 });
      if (u.endsWith('/data/workshop.json')) return new Response(JSON.stringify({ seen: [] }), { status: 200 });
      return new Response('{}', { status: 404 });
    };
    let rv = [];
    const env = { TOWN_KV: kv, DM_QUEUE_TOKEN: 'q'.repeat(24), SITE_ORIGIN: 'https://isle.example', _rnd: () => rv.shift() ?? 0.5 };
    const call = async (p, tok, body) => { const res = await W.default.fetch(new Request('https://w.example' + p, { method: body === undefined ? 'GET' : 'POST', headers: tok ? { Authorization: 'Bearer ' + tok } : {}, body: body === undefined ? undefined : JSON.stringify(body) }), env, { waitUntil: () => {} }); return { status: res.status, j: await res.json().catch(() => null) }; };
    try {
      const tk = await W.issueMe(env, 'amy'), C = cfg();
      const ok = { src: 'boss', won: true, ms: 60000, hp: 5000, dealt: 5600 };
      let r = await call('/shop/battle', tk, ok); assert.strictEqual(r.status, 403, '管理者でない人は入れない');
      await kv.put('staff:amy', JSON.stringify({ villager: { key: 'amy' } }));
      rv = [0.1, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5];
      r = await call('/shop/battle', tk, { ...ok, stones: [{ id: 'cheat1', c: 'legend', f: 'atk', m: [['atk', 99]] }] }); assert.strictEqual(r.status, 200, r.j && r.j.why);
      assert.strictEqual(r.j.op.stones.length, 1); const S = r.j.op.stones[0];
      assert.ok(W.stoneOk(C, S) && S.id !== 'cheat1', '石は受け口が決める（送った石は使わない）'); assert.notStrictEqual(S.c, 'common', 'ボスは緑から');
      assert.strictEqual(r.j.kit.stones.length, 2, '持ち物の装備（ストーン）に入る'); assert.strictEqual(r.j.left, 20, '工房の 1 日の回数には数えない');
      r = await call('/shop/battle', tk, ok); assert.strictEqual(r.status, 429, 'すぐ続けては頼めない');
      for (const bad of [{ ...ok, won: false }, { ...ok, ms: 3000 }, { ...ok, dealt: 100 }, { ...ok, dealt: 999999 }, { ...ok, hp: 10 }, { ...ok, src: 'cheat' }, { ...ok, ms: 15000, hp: 2000000, dealt: 2000000 }]) {
        r = await call('/shop/battle', tk, bad); assert.strictEqual(r.status, 400, JSON.stringify(bad));
      }
      const key = [...store.keys()].find((k) => k.startsWith('wk:')), day = JSON.parse(store.get(key));
      day.ops = Array.from({ length: 12 }, (_, i) => ({ t: 'gain', items: [], stones: [], src: 'battle', at: new Date(Date.now() - 3600e3).toISOString(), id: 'x' + i })); store.set(key, JSON.stringify(day));
      r = await call('/shop/battle', tk, ok); assert.strictEqual(r.status, 429, '1 日の上限');
      // 戦いのユニーク：戦いの石だけに出る（宝箱・宝探しの石には出ない）
      const seq = (xs) => () => (xs.length ? xs.shift() : 0.5);
      const U = W.rollBattleStone(C, seq([0.1, 0.0]), 'bt001', 0, 1);
      assert.ok(W.GEAR_BATTLE_UQ.includes(U.u[0]) && W.stoneOk(C, U), '戦いのユニーク');
      const R = W.rollStone(C, seq([0.1, 0.1, 0.0001, 0.999]), 'rs001');
      assert.ok(R.u && !W.GEAR_BATTLE_UQ.includes(R.u[0]), 'ふつうの石に戦いのユニークは出ない');
    } finally { globalThis.fetch = realFetch; W._resetSiteFiles(); W._resetSiteConfig(); }
  });

  t('工房：画面（play.html・js/play/bag.js）', () => {
    const html = fs.readFileSync(path.join(ROOT, 'play.html'), 'utf8'), bag = fs.readFileSync(path.join(ROOT, 'js', 'play', 'bag.js'), 'utf8'), main = fs.readFileSync(path.join(ROOT, 'js', 'play', 'main.js'), 'utf8');
    assert.ok(/bag: \['backpack', '持ち物'\]/.test(main) && /id="bag"/.test(html), '持ち物のタイル');
    assert.ok(/confirmBox\('島のチェストへ送る'/.test(bag), '送る前に確かめる画面');
    assert.ok(/store\.openBox\(\)/.test(bag) && /j\.stop/.test(bag) && /j\.offset/.test(bag), '止まる所は受け口の答え');
    assert.ok(!/rollBox|Math\.random/.test(bag) && !/rollBox|rollLegend/.test(main), '画面で中身を決めない');
    assert.ok(/store\.last\.got/.test(main) && /chestUiTick/.test(main) && /タップで開ける/.test(main) && !/「宝箱」で開けられます/.test(main), '宝探しは掘った場で開けて中身を見せる（帯は回さない）');
    assert.ok(/出る物と確率を見る/.test(bag) && /あと <b>/.test(bag), '確率と、次の段まであと何回');
    assert.ok(!/(課金|購入|円で|￥|\$\d+円|ドルで)/.test(bag + main), '本物のお金で買う仕組みはない');
    assert.ok(!/いちばん乗り|いちばんに|最初に見つけ/.test(main), '宝探しは競争の言い方をしない');
    assert.ok(!/マイクラ|マインクラフト|CS:?GO|カウンターストライク/i.test(bag + main + fs.readFileSync(path.join(ROOT, 'js', 'workshop.js'), 'utf8')), '作品の名前を入れない');
  });

  at('島コイン：受け口だけが数える（ミッション・お仕事・1 日の上限・ルーレット・メダル・お薬・ガチャ）・足りない時は出せない・毎日の更新で L.coin に入る', async () => {
    const W = await imp('tools/webhook/worker.mjs'), WS = await imp('js/workshop.js');
    W._resetSiteConfig(); W._resetSiteFiles();
    const store = new Map();
    const kv = { get: async (k) => (store.has(k) ? store.get(k) : null), put: async (k, v) => { store.set(k, v); }, delete: async (k) => { store.delete(k); }, list: async ({ prefix }) => ({ keys: [...store.keys()].filter((k) => k.startsWith(prefix)).map((name) => ({ name })), list_complete: true }) };
    const C = { ...cfg(), coin: { on: true, dayMax: 60 } };
    const life = { bob: { level: 1, badges: {}, slots: 9, coin: 30, inv: [null, null, null] } };
    const realFetch = globalThis.fetch, realRnd = Math.random; Math.random = () => 0; // ミッションの次の枠はいつも一覧の先頭（たまたま別のミッションが同時にとどいて数が変わらないように）
    globalThis.fetch = async (url) => {
      const u = String(url);
      if (u.endsWith('/data/config.json')) return new Response(JSON.stringify(C), { status: 200 }); if (u.endsWith('/data/gacha.json')) return new Response(fs.readFileSync(path.join(ROOT, 'data', 'gacha.json'), 'utf8'), { status: 200 });
      if (u.endsWith('/data/life.json')) return new Response(JSON.stringify(life), { status: 200 });
      if (u.endsWith('/data/workshop.json')) return new Response(JSON.stringify({ seen: [] }), { status: 200 });
      return new Response('{}', { status: 404 });
    };
    let rv = [];
    const env = { TOWN_KV: kv, DM_QUEUE_TOKEN: 'q'.repeat(24), SITE_ORIGIN: 'https://isle.example', _rnd: () => rv.shift() ?? 0.5 };
    const call = async (p, tok, body) => { const res = await W.default.fetch(new Request('https://w.example' + p, { method: body === undefined ? 'GET' : 'POST', headers: tok ? { Authorization: 'Bearer ' + tok } : {}, body: body === undefined ? undefined : JSON.stringify(body) }), env, { waitUntil: () => {} }); return { status: res.status, j: await res.json().catch(() => null) }; };
    try {
      const tk = await W.issueMe(env, 'bob');
      let r = await call('/play/coin', tk);
      assert.strictEqual(r.status, 200); assert.strictEqual(r.j.coin, 30, '公開の life.json の L.coin');
      assert.strictEqual((await call('/play/coin')).status, 401);
      // 足りない物は出せない（メダル 100 枚 → 10 枚）
      r = await call('/play/coin', tk, { t: 'medal' }); assert.strictEqual(r.status, 400); assert.match(r.j.error, /足りない/);
      // ミッション：釣り 3 回で 1 回だけ。ゲーセンは 1 日 1 回だけ書く
      const fk = C.fishing.seaFish[0][0], cm = C.fishing.sizes[fk].min;
      for (let i = 0; i < 2; i++) { r = await call('/play/fish', tk, { item: fk, cm }); assert.ok(!r.j.missionsGot); }
      r = await call('/play/fish', tk, { item: fk, cm }); assert.deepStrictEqual(r.j.missionsGot.map((m) => [m.id, m.coin]), [['fish3', 20]]);
      r = await call('/play/fish', tk, { item: fk, cm }); assert.ok(!r.j.missionsGot, '同じミッションは 1 日 1 回');
      r = await call('/play/coin', tk, { t: 'arcade' }); assert.deepStrictEqual(r.j.missionsGot.map((m) => m.coin), [10]); assert.strictEqual(r.j.coin, 60);
      const puts = store.size; r = await call('/play/coin', tk, { t: 'arcade' }); assert.strictEqual(r.j.coin, 60); assert.strictEqual(store.size, puts);
      // お仕事：時給 × 時間 ＋ 売れた数 × sale。上限（dayMax 60 のうち、もう 30 もらった）で切る
      assert.strictEqual((await call('/play/coin', tk, { t: 'work', job: 'bakery', act: 'in' })).status, 403, 'お仕事はまだ管理者だけ');
      store.set('staff:bob', '{}'); // ここからは管理者用の村人として
      assert.strictEqual((await call('/play/coin', tk, { t: 'work', job: 'nope', act: 'in' })).status, 400);
      r = await call('/play/coin', tk, { t: 'work', job: 'bakery', act: 'in' }); assert.strictEqual(r.j.day.work.job, 'bakery');
      const dk = [...store.keys()].find((k) => k.startsWith('pd:'));
      const d0 = JSON.parse(store.get(dk)); d0.work.at -= 120 * 60e3; store.set(dk, JSON.stringify(d0)); // 2 時間前に入った
      rv = [0, 0];
      r = await call('/play/coin', tk, { t: 'work', job: 'bakery', act: 'out' });
      assert.deepStrictEqual([r.j.work.min, r.j.work.wage, r.j.work.sold, r.j.work.bonus], [120, 40, 4, 12]);
      assert.strictEqual(r.j.work.got, 30, '1 日の上限まで'); assert.strictEqual(r.j.coin, 90); assert.strictEqual(r.j.day.room, 0);
      // ルーレット：かけた分を出して、当たれば倍（払い戻しは上限に数えない）。外れはそのまま
      rv = [1 / 37]; r = await call('/play/coin', tk, { t: 'roulette', bets: [{ type: 'red', amt: 20 }] }); assert.strictEqual(r.j.spin.n, 1); assert.strictEqual(r.j.spin.back, 40); assert.strictEqual(r.j.coin, 110);
      rv = [2 / 37]; r = await call('/play/coin', tk, { t: 'roulette', bets: [{ type: 'red', amt: 20 }] }); assert.strictEqual(r.j.spin.back, 0); assert.strictEqual(r.j.coin, 90);
      assert.strictEqual((await call('/play/coin', tk, { t: 'roulette', bets: [] })).status, 400, '賭けがない');
      assert.strictEqual((await call('/play/coin', tk, { t: 'roulette', bets: [{ type: 'num', n: 7, amt: 101 }] })).status, 400, 'かける数の上限');
      assert.strictEqual((await call('/play/coin', tk, { t: 'roulette', bets: [{ type: 'num', n: 40, amt: 1 }] })).status, 400, 'ない数字');
      assert.deepStrictEqual([WS.rlWins({ type: 'num', n: 0, amt: 2 }, 0), WS.rlWins({ type: 'red', amt: 2 }, 0), WS.rlWins({ type: 'high', amt: 3 }, 19), WS.rlWins({ type: 'even', amt: 3 }, 7)], [72, 0, 6, 0], '台と同じ払い戻し');
      // お薬・ガチャ（段は受け口が引く）・メダル
      r = await call('/play/coin', tk, { t: 'medicine' }); assert.strictEqual(r.j.coin, 80);
      // 遊園地の入園（管理者だけ）：50 枚でその日の入園券。同じ日は 2 回払わない（書かない）
      assert.strictEqual(W.PARK_PRICE, 50); assert.strictEqual(r.j.day.park, 0);
      r = await call('/play/coin', tk, { t: 'park' }); assert.strictEqual(r.status, 200, JSON.stringify(r.j)); assert.deepStrictEqual([r.j.park, r.j.paid, r.j.coin, r.j.day.park], [1, 50, 30, 1]);
      { const n0 = store.get(dk); r = await call('/play/coin', tk, { t: 'park' }); assert.deepStrictEqual([r.j.park, r.j.paid, r.j.coin], [1, undefined, 30], '2 回目は払わない'); assert.strictEqual(store.get(dk), n0, '2 回目は書かない'); }
      { const d1 = JSON.parse(store.get(dk)); d1.park = 0; store.set(dk, JSON.stringify(d1)); } // 入園券を消して、足りない時
      r = await call('/play/coin', tk, { t: 'park' }); assert.strictEqual(r.status, 400, '30 枚では入れない'); assert.match(r.j.error, /足りない/);
      { const d2 = JSON.parse(store.get(dk)); d2.gains = d2.gains.filter((g) => g.src !== 'park'); store.set(dk, JSON.stringify(d2)); } // 下のガチャ・毎日の更新の数は入園の前（80 枚）にもどす
      store.delete('staff:bob'); assert.strictEqual((await call('/play/coin', tk, { t: 'park' })).status, 403, '入園はまだ管理者だけ'); store.set('staff:bob', '{}');
      // 毎日のログインボーナス（管理者だけ）：その日 1 回 50 枚（1 日の上限 dayMax には数えない）。2 回目は足さない・書かない。ログインしていない人は 401
      assert.strictEqual(W.LOGIN_BONUS, 50);
      assert.strictEqual((await call('/play/coin', undefined, { t: 'daily' })).status, 401, 'ログインしていない人はもらえない');
      store.delete('staff:bob'); assert.strictEqual((await call('/play/coin', tk, { t: 'daily' })).status, 403, 'ログインボーナスはまだ管理者だけ'); store.set('staff:bob', '{}');
      r = await call('/play/coin', tk, { t: 'daily' }); assert.strictEqual(r.status, 200, JSON.stringify(r.j)); assert.deepStrictEqual([r.j.daily.got, r.j.coin, r.j.day.login, r.j.day.room], [50, 130, 1, 0], '50 枚・上限を使い切っていてももらえる');
      { const n0 = store.get(dk); r = await call('/play/coin', tk, { t: 'daily' }); assert.deepStrictEqual([r.j.daily.got, r.j.coin], [0, 130], '同じ日は 2 回もらえない'); assert.strictEqual(store.get(dk), n0, '2 回目は書かない'); }
      assert.ok(JSON.parse(store.get(dk)).gains.some((g) => g.t === 'coin' && g.src === 'login' && g.n === 50), 'その日の記録（pd:日付:人）に残る');
      assert.strictEqual(WS.applyOp(C, { coin: 0, inv: [] }, { t: 'coin', n: 50, src: 'login' }).ok, true, '毎日の更新で L.coin に入る');
      { const d3 = JSON.parse(store.get(dk)); d3.gains = d3.gains.filter((g) => g.src !== 'login'); store.set(dk, JSON.stringify(d3)); } // 下の数はボーナスの前（80 枚）にもどす
      assert.strictEqual((await call('/play/coin', tk, { t: 'gacha', kind: 'look' })).status, 400, '300 枚ないとガチャは引けない（1 回 300）');
      // 毎日の更新：pd の gains の coin を L.coin に当てる（simulate と同じ答え）
      const P = JSON.parse(store.get(dk)).gains;
      const sim = WS.simulate(C, life.bob, [], P);
      assert.strictEqual(sim.L.coin, 80); assert.ok(sim.results.every((x) => x.ok));
      assert.strictEqual(WS.applyOp(C, { coin: 5, inv: [] }, { t: 'coin', n: -10, src: 'gacha' }).ok, false, '足りない時は減らない');
      assert.strictEqual(WS.applyOp(C, { coin: 5, inv: [] }, { t: 'coin', n: 10, src: 'hack' }).ok, false, '知らない src は通さない');
      // ガチャ：品も受け口が data/gacha.json から選ぶ。出た物は own として積み、毎日の更新で L.looks / L.furn（家具はそのまま個数で）に入る。持っている着せ替えはコインを少しもどす
      C.coin.price = { gachaLook: 30, gachaRoom: 5 }; W._resetSiteConfig();
      const GC = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'gacha.json'), 'utf8')), firstN = GC.look.find((x) => x[2] === 'N' && x[3] !== 'skin');
      rv = [0, 0, 0]; r = await call('/play/coin', tk, { t: 'gacha', kind: 'look' }); assert.strictEqual(r.status, 200, JSON.stringify(r.j));
      assert.deepStrictEqual([r.j.gacha.id, r.j.gacha.rank, r.j.gacha.dup, r.j.coin], [firstN[0], 'N', false, 50]);
      rv = [0, 0, 0]; r = await call('/play/coin', tk, { t: 'gacha', kind: 'look' }); assert.deepStrictEqual([r.j.gacha.dup, r.j.gacha.back, r.j.coin], [true, 20, 40], '持っている物は 20 枚もどる');
      rv = [0.999, 0, 0]; r = await call('/play/coin', tk, { t: 'gacha', kind: 'room' }); assert.ok(r.j.gacha.id.startsWith('F:') && r.j.gacha.rank === 'SSR', 'インテリアは家具');
      const fid = r.j.gacha.id; rv = [0.999, 0, 0]; r = await call('/play/coin', tk, { t: 'gacha', kind: 'room' }); assert.deepStrictEqual([r.j.gacha.id, r.j.gacha.dup, r.j.gacha.back], [fid, false, 0], '同じ家具でももどさず、そのまま渡す');
      const sim2 = WS.simulate(C, life.bob, [], JSON.parse(store.get(dk)).gains);
      assert.ok(sim2.results.every((x) => x.ok)); assert.deepStrictEqual([sim2.L.looks, sim2.L.furn, sim2.L.coin], [[firstN[0]], { [fid]: 2 }, 30]);
      { // 冒険の装備を作る・強化する：島コインを払う（素材は端末の中）。同じ日に同じ段は 2 回引かない・足りない時と変な形ははねる
        const keep = store.get(dk); assert.deepStrictEqual(WS.COIN_DEF.price.forge, [100, 200, 400]);
        C.coin.price = { forge: [10, 20, 40] }; W._resetSiteConfig();
        r = await call('/play/coin', tk, { t: 'forge', k: 'b50_w', lv: 0 }); assert.deepStrictEqual([r.status, r.j.paid, r.j.coin], [200, 10, 20], JSON.stringify(r.j));
        r = await call('/play/coin', tk, { t: 'forge', k: 'b50_w', lv: 0 }); assert.deepStrictEqual([r.j.paid, r.j.coin], [undefined, 20]);
        assert.match((await call('/play/coin', tk, { t: 'forge', k: 'b50_w', lv: 2 })).j.error, /足りない/);
        for (const bad of [{ k: '../x', lv: 0 }, { k: 'b50_w', lv: 3 }, { k: 'b50_w', lv: '0' }]) assert.strictEqual((await call('/play/coin', tk, { t: 'forge', ...bad })).status, 400);
        store.set(dk, keep);
      }
      assert.strictEqual(WS.applyOp(C, { inv: [] }, { t: 'own', kind: 'room', item: 'L001' }).ok, false, 'インテリアは家具だけ');
      assert.strictEqual(WS.applyOp(C, { inv: [] }, { t: 'own', kind: 'look', item: '../x' }).ok, false, '知らない形は通さない');
      assert.ok(GC.look.length > 100 && GC.room.length > 50 && GC.look.every((x) => /^(L\d{3}|S\d{1,3})$/.test(x[0])) && GC.room.every((x) => /^F:[a-z0-9_]{1,40}$/.test(x[0])), '一覧の id');
      // ガチャの段の確率（合計 100）
      const R = WS.coinCfg(C).gacha.rate; assert.strictEqual(Object.values(R).reduce((a, b) => a + b, 0), 100);
      assert.strictEqual(WS.coinGachaRank(C, () => 0.999), 'SSR'); assert.strictEqual(WS.coinGachaRank(C, () => 0), 'N');
      // 島コインが off の間は受け口も閉じる
      C.coin.on = false; W._resetSiteConfig();
      assert.strictEqual((await call('/play/coin', tk)).status, 403);
    } finally { globalThis.fetch = realFetch; Math.random = realRnd; W._resetSiteConfig(); W._resetSiteFiles(); }
  });
};

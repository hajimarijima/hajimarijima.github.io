'use strict';
// 道具のレベル・レア狙いの釣り・島ダッシュ（テスト。12/11）：js/workshop.js の TOOL_DEF・toolCost・toolFx・applyOp の tlv・rarePick・coinRunnerCheck と、
// 受け口（worker.mjs）の /shop/do の tlv・/play/fish の rare・/play/chore のおまけ・/play/coin の runner。tests/run_tests.js から読む
const fs = require('fs');
const path = require('path');
const assert = require('assert');

module.exports = function toolsTests({ at, ROOT }) {
  const imp = (f) => import(require('url').pathToFileURL(path.join(ROOT, f)).href);
  const config = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'config.json'), 'utf8'));
  const seq = (seed) => { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };

  at('道具：島コインと素材でレベルを上げる（足りない・二重押し・いちばん上はできない）', async () => {
    const WS = await imp('js/workshop.js');
    const L = { slots: 6, coin: 900, inv: [{ item: 'log', n: 80 }, { item: 'iron', n: 8 }] };
    assert.deepStrictEqual(WS.toolCost(config, 'rod', 1), { coin: 250, items: [['log', 25]] });
    let r = WS.applyOp(config, L, { t: 'tlv', tool: 'rod', lv: 2 });
    assert.ok(r.ok, r.why); assert.strictEqual(L.tools.rod, 2); assert.strictEqual(L.coin, 650); assert.strictEqual(WS.countOf(L.inv, 'log'), 55);
    assert.strictEqual(WS.applyOp(config, L, { t: 'tlv', tool: 'rod', lv: 2 }).ok, false, '二重押し');
    r = WS.applyOp(config, L, { t: 'tlv', tool: 'rod', lv: 3 });
    assert.ok(r.ok, r.why); assert.strictEqual(L.tools.rod, 3); assert.strictEqual(L.coin, 50); assert.strictEqual(WS.countOf(L.inv, 'iron'), 0);
    r = WS.applyOp(config, L, { t: 'tlv', tool: 'axe' });
    assert.ok(!r.ok && /島コイン/.test(r.why), 'コインが足りない：' + r.why);
    assert.strictEqual(WS.applyOp(config, { coin: 9999, inv: [] }, { t: 'tlv', tool: 'axe' }).ok, false, '素材が足りない');
    assert.strictEqual(WS.applyOp(config, { coin: 9999, inv: [] }, { t: 'tlv', tool: 'sword' }).ok, false, 'ない道具');
    assert.strictEqual(WS.toolCost(config, 'rod', 5), null, 'Lv5 がいちばん上');
    assert.strictEqual(WS.toolLv({}, 'rod'), 1);
    assert.deepStrictEqual(WS.toolFx(config, 'axe', 3), { extra: 2 });
    assert.ok(WS.toolFx(config, 'rod', 5).rare > WS.toolFx(config, 'rod', 1).rare && WS.toolFx(config, 'shovel', 2).dig > 1);
  });

  at('レア狙いの釣り：魚は表の中だけ（ストーンは出ない）・大きさは決まりの中・釣りざおのレベルでレアが少し出やすい', async () => {
    const WS = await imp('js/workshop.js');
    const cnt = (lv) => { const rnd = seq(7); let hi = 0; for (let i = 0; i < 4000; i++) { const p = WS.rarePick(config, rnd, lv); const sz = config.fishing.sizes[p.item]; assert.ok(WS.RARE_FISH.some(([k]) => k === p.item) && /^fish_/.test(p.item)); assert.ok(p.cm >= sz.min && p.cm <= Math.max(sz.max, sz.bigMax || 0), p.item + ' ' + p.cm); if (p.star >= 2) hi++; } return hi; };
    const a = cnt(1), b = cnt(5);
    assert.ok(b > a * 1.08, `Lv5 の方がレアが多い：${a} → ${b}`);
  });

  at('島ダッシュ：ありえない記録ははねる・1 回の上限', async () => {
    const WS = await imp('js/workshop.js');
    assert.deepStrictEqual(WS.coinRunnerCheck(config, { dist: 400, sec: 50, coins: 60 }), { ok: true, want: 30 });
    assert.strictEqual(WS.coinRunnerCheck(config, { dist: 400, sec: 50, coins: 9 }).want, 9);
    assert.strictEqual(WS.coinRunnerCheck(config, { dist: 4000, sec: 20, coins: 5 }).ok, false, '速すぎる');
    assert.strictEqual(WS.coinRunnerCheck(config, { dist: 40, sec: 20, coins: 50 }).ok, false, 'コインが多すぎる');
    assert.strictEqual(WS.coinRunnerCheck(config, { dist: 40, sec: 20, coins: 1.5 }).ok, false);
    assert.strictEqual(WS.coinRunnerRoom(config, { runCoin: 90 }), 10);
  });

  at('道具・レア釣り・島ダッシュ：受け口（/shop/do の tlv・/play/fish の rare・/play/chore のおまけ・/play/coin の runner）', async () => {
    const W = await imp('tools/webhook/worker.mjs');
    W._resetSiteConfig(); W._resetSiteFiles();
    const store = new Map(); let puts = 0;
    const kv = { get: async (k) => (store.has(k) ? store.get(k) : null), put: async (k, v) => { puts++; store.set(k, v); }, delete: async (k) => { store.delete(k); }, list: async ({ prefix }) => ({ keys: [...store.keys()].filter((k) => k.startsWith(prefix)).map((name) => ({ name })), list_complete: true }) };
    const cfg = { ...config, coin: { ...(config.coin || {}), on: true } };
    const life = { bob: { level: 3, slots: 8, coin: 600, inv: [{ item: 'cobble', n: 30 }, { item: 'log', n: 5 }] } };
    const realFetch = globalThis.fetch;
    globalThis.fetch = async (url) => {
      const u = String(url);
      if (u.endsWith('/data/config.json')) return new Response(JSON.stringify(cfg), { status: 200 });
      if (u.endsWith('/data/life.json')) return new Response(JSON.stringify(life), { status: 200 });
      return new Response('{}', { status: 404 });
    };
    try {
      const env = { TOWN_KV: kv, DM_QUEUE_TOKEN: 'q'.repeat(24), SITE_ORIGIN: 'https://isle.example', META_APP_SECRET: 's'.repeat(16) };
      const tok = await W.issueMe(env, 'bob', Date.parse('2026-12-01T03:00:00Z'));
      const now = Date.parse('2026-12-01T04:00:00Z');
      const call = (p, body) => W.playApi(new Request('https://w.example' + p, { method: body ? 'POST' : 'GET', headers: { Authorization: 'Bearer ' + tok, 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined }), env, now);
      // 道具：つるはしを Lv2 に（島コイン 250・石 25）
      let r = await call('/shop/do', { t: 'tlv', tool: 'pick', lv: 2 });
      let j = await r.json();
      assert.strictEqual(r.status, 200, JSON.stringify(j)); assert.strictEqual(j.tools.pick, 2); assert.strictEqual(j.coin, 350);
      r = await call('/shop/do', { t: 'tlv', tool: 'axe', lv: 2 }); assert.strictEqual(r.status, 400, '木材が足りない');
      // おてつだい：石を掘ると、つるはし Lv2 で石のおまけ 1
      r = await call('/play/chore', { kind: 'rock' }); j = await r.json();
      assert.deepStrictEqual(j.bonus, ['cobble', 1]);
      r = await call('/play/chore', { kind: 'bush' }); j = await r.json(); assert.ok(!j.bonus, '木の実は道具なし');
      // レア狙い：のぞいても書かない・何度見ても同じ魚 → 釣れたらその魚が入る
      puts = 0;
      const a = await (await call('/play/fish', { rare: 'peek' })).json(), b = await (await call('/play/fish', { rare: 'peek' })).json();
      assert.strictEqual(puts, 0, 'のぞくだけなら書かない'); assert.deepStrictEqual(a.rare, b.rare);
      j = await (await call('/play/fish', { rare: true, ok: true, item: 'fish_same', cm: 300 })).json();
      assert.strictEqual(j.day.fish, 1); assert.deepStrictEqual(j.catches[0], [a.rare.item, a.rare.cm], '画面が送った魚は使わない'); assert.strictEqual(j.stone, null);
      const c = await (await call('/play/fish', { rare: 'peek' })).json();
      assert.ok(c.rare && c.rare.item, '次の回の魚');
      j = await (await call('/play/fish', { rare: true, ok: false })).json(); assert.strictEqual(j.day.fish, 2); assert.strictEqual(j.catches.length, 1, '逃げた');
      // 島ダッシュ：1 回 30 枚まで・ありえない記録は 400
      r = await call('/play/coin', { t: 'runner', dist: 400, sec: 50, coins: 60 }); j = await r.json();
      assert.strictEqual(r.status, 200, JSON.stringify(j)); assert.strictEqual(j.runner.got, 30);
      r = await call('/play/coin', { t: 'runner', dist: 5000, sec: 10, coins: 3 }); assert.strictEqual(r.status, 400);
      for (let i = 0; i < 4; i++) j = await (await call('/play/coin', { t: 'runner', dist: 400, sec: 50, coins: 40 })).json();
      assert.strictEqual(j.runner.room, 0, '1 日 100 枚まで');
      assert.ok(j.day.coinIn <= 300);
      puts = 0; j = await (await call('/play/coin', { t: 'runner', dist: 400, sec: 50, coins: 40 })).json();
      assert.strictEqual(puts, 0, '上限のあとの島ダッシュは書かない'); assert.strictEqual(j.runner.got, 0);
      // お仕事・お薬（まだ本番に出さない）：管理者用の村人だけ
      for (const op of [{ t: 'work', job: 'cafe', act: 'in' }, { t: 'medicine' }]) assert.strictEqual((await call('/play/coin', op)).status, 403, op.t);
    } finally { globalThis.fetch = realFetch; W._resetSiteConfig(); W._resetSiteFiles(); }
  });
};

'use strict';
// ゲーセンのみんなのランキング（js/play/arcade.js の「ランキング」→「みんな」・worker.mjs の /play/arcade/score・/play/arcade/top）。tests/run_tests.js から読む
const fs = require('fs');
const path = require('path');
const assert = require('assert');

module.exports = function arcrankTests({ at, ROOT }) {
  const imp = (f) => import(require('url').pathToFileURL(path.join(ROOT, f)).href);
  const cfg = () => JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'config.json'), 'utf8'));

  at('ゲーセンのランキング：受け口（最高記録だけ書く・上位の表は 1 キー・1 日の上限・ありえない記録・admin・だれでも読める）', async () => {
    const W = await imp('tools/webhook/worker.mjs');
    W._resetSiteConfig();
    const store = new Map(); let puts = 0;
    const kv = { get: async (k) => (store.has(k) ? store.get(k) : null), put: async (k, v) => { puts++; store.set(k, v); }, delete: async (k) => { store.delete(k); }, list: async ({ prefix }) => ({ keys: [...store.keys()].filter((k) => k.startsWith(prefix)).map((name) => ({ name })), list_complete: true }) };
    const env = { TOWN_KV: kv, DM_QUEUE_TOKEN: 'q'.repeat(24), SITE_ORIGIN: 'https://isle.example' };
    const realFetch = globalThis.fetch;
    globalThis.fetch = async (u) => (String(u).endsWith('/data/config.json') ? new Response(JSON.stringify(cfg()), { status: 200 }) : new Response('{}', { status: 404 }));
    const call = async (p, tok, body) => { const r = await W.default.fetch(new Request('https://w.example' + p, { method: body === undefined ? 'GET' : 'POST', headers: tok ? { Authorization: 'Bearer ' + tok } : {}, body: body === undefined ? undefined : JSON.stringify(body) }), env, { waitUntil() {} }); return { status: r.status, j: await r.json().catch(() => null), h: r.headers }; };
    try {
      const ta = await W.issueMe(env, 'alice'), tb = await W.issueMe(env, 'bob'), ts = await W.issueMe(env, 'boss');
      store.set('staff:boss', JSON.stringify({ villager: { key: 'boss' } }));
      // だれでも読める（まだだれもいない）。ない台は 400
      let r = await call('/play/arcade/top?game=mole');
      assert.strictEqual(r.status, 200); assert.deepStrictEqual(r.j.top, []); assert.strictEqual(r.h.get('Access-Control-Allow-Origin'), 'https://isle.example');
      assert.ok(/max-age=60/.test(r.h.get('Cache-Control')), '60 秒キャッシュ');
      assert.strictEqual((await call('/play/arcade/top?game=pinball')).status, 400);
      // 送るのはログインした人だけ
      assert.strictEqual((await call('/play/arcade/score', null, { game: 'mole', score: 10 })).status, 401);
      // ありえない記録ははねる（台ごとの上限・整数だけ・0 より上）。書かない
      puts = 0;
      for (const s of [W.ARCADE_GAMES.mole.max + 1, 0, -3, 1.5, '20']) assert.strictEqual((await call('/play/arcade/score', ta, { game: 'mole', score: s })).j.error, 'bad score', String(s));
      assert.strictEqual((await call('/play/arcade/score', ta, { game: 'nope', score: 3 })).j.error, 'bad game');
      assert.ok(!store.has('arb:alice') && !store.has('art:mole'), 'はねた記録は書かない');
      // 最高記録を上げた時だけ書く（自分のキー 1 回＋上位の表 1 回）
      puts = 0;
      r = await call('/play/arcade/score', ta, { game: 'mole', score: 40 });
      assert.strictEqual(r.status, 200); assert.strictEqual(r.j.saved, true); assert.strictEqual(r.j.rank, 1);
      const p1 = puts;
      puts = 0;
      for (const s of [40, 12]) { r = await call('/play/arcade/score', ta, { game: 'mole', score: s }); assert.strictEqual(r.j.saved, false); assert.strictEqual(r.j.best, 40); }
      assert.strictEqual(puts, 0, '同じか低い記録は書かない');
      assert.ok(p1 >= 2 && p1 <= 3, '上げた時は自分のキーと上位の表（＋数える分）：' + p1);
      r = await call('/play/arcade/score', tb, { game: 'mole', score: 55 }); assert.strictEqual(r.j.rank, 1);
      r = await call('/play/arcade/score', ts, { game: 'mole', score: 30 }); assert.strictEqual(r.j.rank, 3);
      r = await call('/play/arcade/score', ta, { game: 'mole', score: 60 }); assert.strictEqual(r.j.rank, 1, '自分を上げると 1 行のまま上がる');
      r = await call('/play/arcade/top?game=mole');
      assert.deepStrictEqual(r.j.top.map((x) => [x.v, x.s, !!x.st]), [['alice', 60, false], ['bob', 55, false], [null, 30, true]], 'admin の行は v を出さず st だけ');
      const art = JSON.parse(store.get('art:mole'));
      assert.strictEqual(art.rows.length, 3, '上位の表は 1 キー・1 人 1 行');
      // 台ごとに別の表
      r = await call('/play/arcade/score', tb, { game: 'crane', score: 3 }); assert.strictEqual(r.j.rank, 1);
      assert.strictEqual((await call('/play/arcade/top?game=crane')).j.top.length, 1);
      // 1 人 1 日の上限（上げた回数）。上限の後は 429 limit で書かない
      const bob = JSON.parse(store.get('arb:bob'));
      store.set('arb:bob', JSON.stringify({ ...bob, n: W.ARCADE_PER_DAY }));
      puts = 0;
      r = await call('/play/arcade/score', tb, { game: 'mole', score: 99 });
      assert.strictEqual(r.status, 429); assert.strictEqual(r.j.error, 'limit'); assert.strictEqual(puts, 0);
      // 上位の表の入れ方（同じ記録は先の人が上・あふれたら入らない）
      const rows = [{ v: 'a', s: 5, at: '1' }, { v: 'b', s: 3, at: '2' }];
      assert.deepStrictEqual(W.arcadeRank(rows, { v: 'c', s: 3, at: '3' }, 3).map((x) => x.v), ['a', 'b', 'c']);
      assert.strictEqual(W.arcadeRank(rows, { v: 'c', s: 3, at: '3' }, 2), null, 'あふれたら書かない');
      assert.strictEqual(W.arcadeRank(rows, { v: 'a', s: 4, at: '3' }), null, '自分の前の記録より低い時は書かない');
    } finally { globalThis.fetch = realFetch; }
  });

  at('島コインのランキング：受け口（/play/coin で今の枚数を当てる・並びが変わる時だけすぐ書く・admin・/play/arcade/top?game=coin）', async () => {
    const W = await imp('tools/webhook/worker.mjs');
    W._resetSiteConfig(); W._resetSiteFiles();
    const store = new Map(); let puts = 0;
    const kv = { get: async (k) => (store.has(k) ? store.get(k) : null), put: async (k, v) => { puts++; store.set(k, v); }, delete: async (k) => { store.delete(k); }, list: async ({ prefix }) => ({ keys: [...store.keys()].filter((k) => k.startsWith(prefix)).map((name) => ({ name })), list_complete: true }) };
    const env = { TOWN_KV: kv, DM_QUEUE_TOKEN: 'q'.repeat(24), SITE_ORIGIN: 'https://isle.example' };
    const C = cfg(); C.coin = { ...(C.coin || {}), on: true };
    const realFetch = globalThis.fetch;
    globalThis.fetch = async (u) => (String(u).endsWith('/data/config.json') ? new Response(JSON.stringify(C), { status: 200 }) : new Response('{}', { status: 404 }));
    const call = async (p, tok) => { const r = await W.default.fetch(new Request('https://w.example' + p, { headers: tok ? { Authorization: 'Bearer ' + tok } : {} }), env, { waitUntil() {} }); return { status: r.status, j: await r.json().catch(() => null) }; };
    const date = W.jstDate();
    const give = (v, n) => { const k = `pd:${date}:${v}`, d = store.has(k) ? JSON.parse(store.get(k)) : {}; (d.gains = d.gains || []).push({ id: 'g' + Math.random(), t: 'coin', n, src: 'mission', at: new Date().toISOString() }); store.set(k, JSON.stringify(d)); };
    try {
      const ta = await W.issueMe(env, 'alice'), tb = await W.issueMe(env, 'bob'), ts = await W.issueMe(env, 'boss');
      store.set('staff:boss', JSON.stringify({ villager: { key: 'boss' } }));
      // だれもいない：空の表（game=coin は読める。ほかのない台は 400 のまま）
      let r = await call('/play/arcade/top?game=coin');
      assert.strictEqual(r.status, 200); assert.deepStrictEqual(r.j.top, []); assert.strictEqual(r.j.keep, W.COIN_TOP_KEEP);
      // 0 枚の人は書かない
      puts = 0; r = await call('/play/coin', ta); assert.strictEqual(r.status, 200); assert.strictEqual(r.j.coin, 0); assert.strictEqual(puts, 0, '0 枚は書かない');
      give('alice', 30); give('bob', 50); give('boss', 40);
      for (const t of [ta, tb, ts]) await call('/play/coin', t);
      let art = JSON.parse(store.get('art:coin'));
      assert.deepStrictEqual(art.rows.map((x) => [x.v, x.s, !!x.st]), [['bob', 50, false], ['boss', 40, true], ['alice', 30, false]]);
      // 同じ枚数でもう一度見ても書かない
      puts = 0; await call('/play/coin', tb); assert.strictEqual(puts, 0, '同じ枚数は書かない');
      // 並びが変わらない増え方は、少し待つ（書かない）
      give('bob', 5); puts = 0; await call('/play/coin', tb); assert.strictEqual(puts, 0, '並びが同じで枚数だけ：すぐは書かない');
      // 並びが変わる時はすぐ書く
      give('alice', 40); puts = 0; await call('/play/coin', ta); assert.strictEqual(puts, 1, '抜いたらすぐ書く');
      r = await call('/play/arcade/top?game=coin');
      assert.deepStrictEqual(r.j.top.map((x) => [x.v, x.s, !!x.st]), [['alice', 70, false], ['bob', 50, false], [null, 40, true]], 'admin の行は v を出さず st だけ（bob の 55 枚はまだ書いていない）');
      // 表の入れ方（上位に入らない・0 枚で外れる・時間がたてば枚数だけでも書く）
      const rows = [{ v: 'a', s: 5, at: '1' }, { v: 'b', s: 3, at: '2' }];
      assert.strictEqual(W.coinTopRank(rows, { v: 'c', s: 2, at: '3' }, 2), null, '上位に入らない');
      assert.deepStrictEqual(W.coinTopRank(rows, { v: 'b', s: 0, at: '3' }).rows.map((x) => x.v), ['a'], '0 枚は外れる');
      assert.strictEqual(W.coinTopRank(rows, { v: 'b', s: 4, at: '3' }).must, false, '並びは同じ');
      assert.strictEqual(W.coinTopRank(rows, { v: 'b', s: 6, at: '3' }).must, true, '抜いた');
      art = JSON.parse(store.get('art:coin')); art.at = new Date(Date.now() - W.COIN_TOP_STALE_MS - 1000).toISOString(); store.set('art:coin', JSON.stringify(art));
      give('bob', 1); puts = 0; await call('/play/coin', tb); assert.strictEqual(puts, 1, '時間がたてば枚数だけでも書く');
      assert.strictEqual(JSON.parse(store.get('art:coin')).rows[1].s, 56);
    } finally { globalThis.fetch = realFetch; }
  });

  at('島コインのランキング：全員分から作り直す（life.json ＋ まだ入っていない分・管理者は st・表がない時は読む時に 1 回・同じなら書かない）', async () => {
    const W = await imp('tools/webhook/worker.mjs');
    W._resetSiteConfig(); W._resetSiteFiles();
    const store = new Map(); let puts = 0;
    const kv = { get: async (k) => (store.has(k) ? store.get(k) : null), put: async (k, v) => { puts++; store.set(k, v); }, delete: async (k) => { store.delete(k); }, list: async ({ prefix }) => ({ keys: [...store.keys()].filter((k) => k.startsWith(prefix)).map((name) => ({ name })), list_complete: true }) };
    const env = { TOWN_KV: kv, DM_QUEUE_TOKEN: 'q'.repeat(24), SITE_ORIGIN: 'https://isle.example' };
    const C = cfg(); C.coin = { ...(C.coin || {}), on: true };
    const LIFE = { carol: { coin: 90, inv: [], slots: 3 }, dave: { coin: 0, inv: [], slots: 3 }, erin: { coin: 20, inv: [], slots: 3 } };
    const realFetch = globalThis.fetch;
    globalThis.fetch = async (u) => (String(u).endsWith('/data/config.json') ? new Response(JSON.stringify(C), { status: 200 }) : String(u).endsWith('/data/life.json') ? new Response(JSON.stringify(LIFE), { status: 200 }) : new Response('{}', { status: 404 }));
    const date = W.jstDate();
    try {
      store.set('staff:boss', JSON.stringify({ villager: { key: 'boss' }, life: { coin: 50, inv: [], slots: 3 } }));
      store.set(`pd:${date}:erin`, JSON.stringify({ gains: [{ id: 'e1', t: 'coin', n: 100, src: 'mission', at: new Date().toISOString() }] }));
      const r = await W.default.fetch(new Request('https://w.example/play/arcade/top?game=coin'), env, { waitUntil() {} });
      const j = await r.json();
      assert.deepStrictEqual(j.top.map((x) => [x.v, x.s, !!x.st]), [['erin', 120, false], ['carol', 90, false], [null, 50, true]], '全員分がすぐ並ぶ（まだ入っていない分も足す・0 枚は出さない・admin は v を出さない）');
      assert.ok(JSON.parse(store.get('art:coin')).full, '作り直した印');
      puts = 0; await W.coinTopRebuild(env, kv, Date.now()); assert.strictEqual(puts, 0, '同じなら書かない');
      LIFE.dave.coin = 300; W._resetSiteFiles();
      await W.coinTopRebuild(env, kv, Date.now()); assert.strictEqual(puts, 1);
      assert.strictEqual(JSON.parse(store.get('art:coin')).rows[0].v, 'dave');
      const src = fs.readFileSync(path.join(ROOT, 'tools', 'webhook', 'worker.mjs'), 'utf8');
      assert.ok(/min % 15 === 0[^\n]*coinTopRebuild/.test(src), '15 分ごとの cron で作り直す');
      for (const f of ['rank.html', 'tools/webhook/worker.mjs']) assert.ok(!/シマコイン|しまコイン/.test(fs.readFileSync(path.join(ROOT, f), 'utf8')), f + '：島コインは漢字');
    } finally { globalThis.fetch = realFetch; }
  });

  at('ゲーセンのランキング：画面（みんなタブ・台は受け口と同じ・準備中・admin・自分の行・文字は 1 行）', async () => {
    const W = await imp('tools/webhook/worker.mjs');
    const src = fs.readFileSync(path.join(ROOT, 'js', 'play', 'arcade.js'), 'utf8');
    const m = /export const ARC_RANK = (\{[^\n]*\});/.exec(src);
    assert.ok(m, 'arcade.js に ARC_RANK');
    const ids = [...m[1].matchAll(/(\w+): \{ name/g)].map((x) => x[1]);
    assert.deepStrictEqual(ids.sort(), Object.keys(W.ARCADE_GAMES).sort(), '台は受け口と同じ');
    for (const [k, g] of Object.entries(W.ARCADE_GAMES)) assert.ok(new RegExp(`${k}: \\{ name: '[^']+',( short: '[^']+',)? unit: '[^']+', max: ${g.max} \\}`).test(m[1]), k + '：上限は受け口と同じ');
    for (const s of ['/play/arcade/score', '/play/arcade/top', 'みんな', 'この端末', '準備中', "'admin'", 'arc-rk-me', 'white-space:nowrap']) assert.ok(src.includes(s), 'arcade.js：' + s);
  });
};

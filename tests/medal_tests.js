'use strict';
// メダルの塔（medal.html・ためし・管理者だけ）：財布と BET・4 段の割合と払い戻し・入口（管理者だけ）・寸法（めり込まない）
const fs = require('fs');
const path = require('path');
const assert = require('assert');

module.exports = function medalTests({ t, at, ROOT }) {
  const imp = (f) => import(require('url').pathToFileURL(path.join(ROOT, f)).href);
  const J = (s) => Date.parse(s + '+09:00'); // 日本時間
  const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');

  at('メダルの塔：島コイン 100 でメダル 10 を買い、メダルで遊ぶ（受け口が BET を引いて結果を引き、払い戻しをメダルに足す・足りない時・日をまたいでも残る・staff 以外は断る・連打）', async () => {
    const W = await imp('tools/webhook/worker.mjs'), R = await imp('js/medal/rules.js');
    W._resetSiteConfig(); W._resetSiteFiles();
    const config = JSON.parse(read('data/config.json'));
    const store = new Map(); let puts = [];
    const kv = { get: async (k) => (store.has(k) ? store.get(k) : null), put: async (k, v) => { puts.push(k); store.set(k, v); }, delete: async (k) => { store.delete(k); }, list: async ({ prefix }) => ({ keys: [...store.keys()].filter((k) => k.startsWith(prefix)).map((name) => ({ name })), list_complete: true }) };
    const cfg = { ...config, coin: { ...(config.coin || {}), on: true }, medalPusher: { on: false } };
    const life = { bob: { level: 3, slots: 8, coin: 1000, inv: [] }, amy: { level: 3, slots: 8, coin: 500, inv: [] }, cat: { level: 3, slots: 8, coin: 50, inv: [] } };
    const gcat = { look: ['N', 'R', 'SR', 'SSR'].map((k) => ['L001', '麦わら帽子', k, 'hat']), room: ['N', 'R', 'SR', 'SSR'].map((k) => ['F:bed', 'ベッド', k, 'back']) }; // 着せ替えは 1 つだけ（2 回目は持っている物）
    const realFetch = globalThis.fetch;
    globalThis.fetch = async (url) => { const u = String(url); if (u.endsWith('/data/config.json')) return new Response(JSON.stringify(cfg), { status: 200 }); if (u.endsWith('/data/life.json')) return new Response(JSON.stringify(life), { status: 200 }); if (u.endsWith('/data/gacha.json')) return new Response(JSON.stringify(gcat), { status: 200 }); return new Response('{}', { status: 404 }); };
    try {
      let seed = 7; const env = { TOWN_KV: kv, DM_QUEUE_TOKEN: 'q'.repeat(24), SITE_ORIGIN: 'https://isle.example', META_APP_SECRET: 's'.repeat(16), _rnd: () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; } };
      store.set('staff:bob', JSON.stringify({ v: 'bob' }));
      const tb = await W.issueMe(env, 'bob', Date.parse('2026-12-18T03:00:00Z')), ta = await W.issueMe(env, 'amy', Date.parse('2026-12-18T03:00:00Z'));
      let now = Date.parse('2026-12-18T04:00:00Z');
      const call = (tok, body) => W.playApi(new Request('https://w.example/play/coin', { method: 'POST', headers: { Authorization: 'Bearer ' + tok, 'Content-Type': 'application/json' }, body: JSON.stringify(body) }), env, now).then(async (r) => ({ status: r.status, j: await r.json() }));
      // staff 以外は断る（config.medalPusher.on が false の間）
      assert.strictEqual((await call(ta, { t: 'mtower', act: 'hi' })).status, 403, 'staff でない人は断る');
      assert.strictEqual((await call(ta, { t: 'mtower', bet: 1 })).status, 403);
      // 開いた時：メダルと島コインの数を返すだけで書かない
      puts = []; let r = await call(tb, { t: 'mtower', act: 'hi' });
      assert.strictEqual(r.status, 200); assert.strictEqual(r.j.coin, 1000); assert.strictEqual(r.j.mtower.ready, 1); assert.strictEqual(r.j.mtower.betMax, 10); assert.strictEqual(r.j.mtower.medals, 0);
      assert.deepStrictEqual(puts.filter((k) => k.startsWith('pd:') || k.startsWith('mt:')), [], '開くだけなら書かない ' + puts.join(','));
      // メダルがない時は打てない（島コインからは引かない）
      r = await call(tb, { t: 'mtower', bet: 5 }); assert.strictEqual(r.status, 400); assert.ok(/メダルが足りない/.test(r.j.error)); assert.strictEqual((await call(tb, { t: 'mtower', act: 'hi' })).j.coin, 1000);
      // 買う（12/19 本人「島コイン100でメダル10」）：島コイン 100 → メダル 10。何口か（1〜10）
      r = await call(tb, { t: 'mtower', act: 'buy', n: 1 }); assert.strictEqual(r.status, 200, JSON.stringify(r.j)); assert.strictEqual(r.j.coin, 900); assert.strictEqual(r.j.mtower.medals, 10); assert.strictEqual(r.j.mtower.bought, 10);
      r = await call(tb, { t: 'mtower', act: 'buy', n: 2 }); assert.strictEqual(r.j.coin, 700); assert.strictEqual(r.j.mtower.medals, 30);
      for (const n of [0, 11, 1.5, '2']) assert.strictEqual((await call(tb, { t: 'mtower', act: 'buy', n })).status, 400, '口数は 1〜10 ' + n);
      assert.strictEqual(W.MT_BUY.coin, 100); assert.strictEqual(W.MT_BUY.medal, 10);
      // 打つ：BET はメダルから引き、払い戻しもメダルに足す（島コインは変わらない）。書くのは mt: を 1 回だけ
      puts = []; r = await call(tb, { t: 'mtower', bet: 5 }); assert.strictEqual(r.status, 200, JSON.stringify(r.j));
      const m = r.j.mtower; assert.ok(Array.isArray(m.path) && m.path.length >= 1); assert.strictEqual(m.win, 5 * m.mult); assert.strictEqual(m.medals, 30 - 5 + m.win, 'メダル = 前 − BET ＋ 払い戻し'); assert.strictEqual(r.j.coin, 700, '島コインは変わらない');
      assert.deepStrictEqual(puts.filter((k) => k.startsWith('pd:') || k.startsWith('mt:')), ['mt:bob'], '1 球の書き込みは mt: を 1 回だけ ' + puts.join(','));
      const last = m.path[m.path.length - 1]; assert.strictEqual(m.mult, (last === 'xq' ? m.q : last === 'jp' ? R.JPR[m.jr] : R.MULT[last] || 0) * m.bz[m.path.filter((c) => c === 'up').length], '倍率アップこみ'); if (last === 'xq') assert.ok(m.q >= 1 && m.q <= 10);
      assert.ok(Number.isInteger(m.jr) && (m.path.filter((c) => c === 'up').length >= 3 ? m.jr >= 0 && m.jr < R.JPR.length : m.jr === -1), 'JP ルーレットの目は最上段まで上がった時だけ ' + JSON.stringify(m));
      // 連打は断る・BET の上限・形
      assert.strictEqual((await call(tb, { t: 'mtower', bet: 1 })).status, 429, '続けて打つのは間をあける');
      now += 2000; assert.strictEqual((await call(tb, { t: 'mtower', bet: 11 })).status, 400, 'BET は 10 まで'); assert.strictEqual((await call(tb, { t: 'mtower', bet: 1.5 })).status, 400);
      // 島コインが足りない時は買えない（数は変わらない）
      store.set('staff:cat', JSON.stringify({ v: 'cat' })); const tc = await W.issueMe(env, 'cat', Date.parse('2026-12-18T03:00:00Z'));
      r = await call(tc, { t: 'mtower', act: 'buy', n: 1 }); assert.strictEqual(r.status, 400, '足りない'); assert.ok(/島コインが足りない/.test(r.j.error));
      r = await call(tc, { t: 'mtower', act: 'hi' }); assert.strictEqual(r.j.coin, 50, '足りない時は数が変わらない'); assert.strictEqual(r.j.mtower.medals, 0);
      // 画面の報告は使わない：結果や払い戻しを送っても無視
      now += 2000; const before = (await call(tb, { t: 'mtower', act: 'hi' })).j.mtower.medals;
      r = await call(tb, { t: 'mtower', bet: 1, win: 999, path: ['jp'], medals: 9999 }); assert.strictEqual(r.j.mtower.medals, before - 1 + r.j.mtower.win); assert.ok(r.j.mtower.win <= Math.max(...R.JPR) * 3);
      const kept = r.j.mtower.medals;
      // 日をまたいでもメダルは残る（その日の回数だけ 0 から）
      now += 86400e3; W._resetSiteFiles(); r = await call(tb, { t: 'mtower', act: 'hi' });
      assert.strictEqual(r.j.mtower.medals, kept, '次の日もメダルは同じ'); assert.strictEqual(r.j.mtower.left, W.NO_LIMIT_LEFT, '管理者（bob は staff）は上限なし'); assert.strictEqual(r.j.mtower.nolim, 1);
      // メダルでガチャ（12/19 本人）：値段は島コインの ÷ 10（config.medalPusher.gacha で変えられる）。引く・段と品・持ち物はここで決める
      assert.deepStrictEqual(W.mtGachaPrice({}), { look: 30, room: 30, dupBack: 2 }, '島コイン 300 枚 → メダル 30 枚・もどすのは 20 → 2');
      assert.deepStrictEqual(W.mtGachaPrice({ medalPusher: { gacha: { look: 5, room: 7, dupBack: 0 } } }), { look: 5, room: 7, dupBack: 0 });
      assert.deepStrictEqual(W.mtGachaPrice(JSON.parse(read('data/config.json'))), { look: 30, room: 30, dupBack: 2 }, 'config の値段');
      const mset = (m) => { const o = JSON.parse(store.get('mt:bob')); o.m = m; store.set('mt:bob', JSON.stringify(o)); };
      mset(25); r = await call(tb, { t: 'mtower', act: 'gacha', kind: 'look' }); assert.strictEqual(r.status, 400); assert.ok(/メダルが足りない/.test(r.j.error)); assert.strictEqual(JSON.parse(store.get('mt:bob')).m, 25, '足りない時は減らない');
      assert.strictEqual((await call(tb, { t: 'mtower', act: 'gacha', kind: 'hat' })).status, 400);
      mset(100); const c0 = (await call(tb, { t: 'mtower', act: 'hi' })).j.coin;
      puts = []; r = await call(tb, { t: 'mtower', act: 'gacha', kind: 'look', rank: 'SSR', id: 'X9', dup: true }); assert.strictEqual(r.status, 200, JSON.stringify(r.j));
      let gg = r.j.mtower.got; assert.strictEqual(gg.id, 'L001', '品は受け口が決める（送った物は使わない）'); assert.ok(['N', 'R', 'SR', 'SSR'].includes(gg.rank)); assert.strictEqual(gg.dup, false); assert.strictEqual(gg.paid, 30);
      assert.strictEqual(r.j.mtower.medals, 70, 'メダル 30 枚を引く'); assert.strictEqual(r.j.coin, c0, '島コインは変わらない');
      assert.deepStrictEqual(puts.filter((k) => k.startsWith('pd:') || k.startsWith('mt:')).sort(), ['mt:bob', puts.find((k) => k.startsWith('pd:'))].sort(), '書くのは mt: と、持ち物を入れるその日の記録だけ ' + puts.join(','));
      assert.ok(r.j.own.looks.includes('L001') || JSON.parse(store.get(puts.find((k) => k.startsWith('pd:')))).gains.some((g) => g.t === 'own' && g.item === 'L001'), '持ち物に入る（島コインのガチャと同じ入れ方）');
      puts = []; r = await call(tb, { t: 'mtower', act: 'gacha', kind: 'look' }); gg = r.j.mtower.got;
      assert.strictEqual(gg.dup, true, '持っている着せ替え'); assert.strictEqual(gg.back, 2); assert.strictEqual(r.j.mtower.medals, 70 - 30 + 2, '持っている時はメダルを少しもどす');
      assert.deepStrictEqual(puts.filter((k) => k.startsWith('pd:') || k.startsWith('mt:')), ['mt:bob'], '持っている時はメダルだけ書く');
      r = await call(tb, { t: 'mtower', act: 'gacha', kind: 'room' }); assert.strictEqual(r.j.mtower.got.id, 'F:bed'); assert.strictEqual(r.j.mtower.got.dup, false, '家具は何個でも'); assert.strictEqual(r.j.mtower.medals, 42 - 30);
      assert.strictEqual((await call(ta, { t: 'mtower', act: 'gacha', kind: 'look' })).status, 403, '管理者だけ');
      // config.medalPusher.on ならみんな
      cfg.medalPusher.on = true; W._resetSiteConfig(); W._resetSiteFiles(); now += 2000;
      assert.strictEqual((await call(ta, { t: 'mtower', act: 'hi' })).status, 200);
    } finally { globalThis.fetch = realFetch; W._resetSiteConfig(); W._resetSiteFiles(); }
  });

  at('メダルの塔：受け口の抽選は rules と同じ表・たくさん回すと払い戻しは約 90%', async () => {
    const W = await imp('tools/webhook/worker.mjs'), R = await imp('js/medal/rules.js');
    assert.deepStrictEqual(W.MT_POCKETS, R.STAGES.map((S) => S.pockets), 'ポケットの並びが同じ');
    assert.deepStrictEqual(W.MT_DRAW, R.DRAW, '割合が同じ'); assert.deepStrictEqual(W.MT_MULT, R.MULT); assert.strictEqual(W.MT_XQ, R.XQ_MAX); assert.strictEqual(W.MT_UP0, R.UP0);
    assert.strictEqual(W.MT.betMax, R.BET_MAX); assert.strictEqual(W.MT.perDay, R.BET_LIMIT.perDay); assert.strictEqual(W.MT.gapMs, R.BET_LIMIT.gapMs);
    for (const D of R.DRAW) assert.ok(Math.abs(Object.values(D).reduce((a, b) => a + b, 0) - 1) < 1e-9);
    // 倍率アップ（12/19 本人「各段で全てが倍率高くなる・1段目から関係なく」）：受け口と rules で同じ数・同じ表。config の数
    const cfgB = JSON.parse(read('data/config.json')).medalPusher.boost;
    assert.deepStrictEqual(W.MT_BOOST, R.BOOST); assert.deepStrictEqual(cfgB, R.BOOST, 'config の倍率アップの数'); assert.deepStrictEqual(W.mtDrawTab(cfgB), R.drawTab(cfgB));
    assert.deepStrictEqual(R.boostCfg({ p: 2, x3: -1 }), R.BOOST, 'おかしな数は使わない');
    for (const D of R.drawTab(cfgB)) assert.ok(Math.abs(Object.values(D).reduce((a, b) => a + b, 0) - 1) < 1e-9);
    const rtp = R.drawRtp(cfgB); assert.ok(rtp > 0.88 && rtp < 0.92, '見込み（倍率アップこみ）は約 90% ' + rtp.toFixed(3)); assert.ok(Math.abs(rtp - R.drawRtp({ p: 0 })) < 1e-9, '倍率アップを足しても払い戻しは同じ');
    assert.ok(R.labelOf('x2', 2) === '×4' && R.labelOf('x15', 3) === '×45' && R.labelOf('xq', 2) === '×?' && R.labelOf('jp', 2) === 'JP' && R.labelOf('out', 3) === 'OUT', '札の字');
    let seed = 99; const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
    // JP ルーレット（12/19）：受け口と rules で同じ目・目の平均は JP の倍率（60）と同じ（払い戻しは変わらない）
    assert.deepStrictEqual(W.MT_JPR, R.JPR, 'JP ルーレットの目が同じ');
    assert.strictEqual(R.JPR.reduce((a, b) => a + b, 0) / R.JPR.length, R.MULT.jp, '目の平均は MULT.jp');
    let bet = 0, back = 0, top = 0; const N = 400000, jrN = new Array(R.JPR.length).fill(0), bzN = [0, 0, 0, 0], vis = [0, 0, 0, 0], x3N = [0];
    let s2 = 99; const rnd2 = () => { s2 = (s2 * 16807) % 2147483647; return s2 / 2147483647; };
    for (let i = 0; i < N; i++) {
      const b = W.mtDrawBall(rnd, cfgB); bet += 1; back += b.mult; assert.ok(b.path.length >= 1);
      if (i < 20000) assert.deepStrictEqual(R.drawBall(rnd2, cfgB), b, '画面の見本も同じ引き方');
      const kEnd = b.path.filter((c) => c === 'up').length; for (let k = 0; k <= kEnd; k++) { vis[k]++; if (b.bz[k] > 1) bzN[k]++; if (b.bz[k] === 3) x3N[0]++; } for (let k = kEnd + 1; k < 4; k++) assert.strictEqual(b.bz[k], 1, '行かない段は 1');
      const reach = b.path.filter((c) => c === 'up').length >= 3;
      assert.ok(reach ? b.jr >= 0 && b.jr < R.JPR.length : b.jr === -1, '最上段まで上がった時だけ目を引く');
      if (reach) { top++; jrN[b.jr]++; }
      if (b.path[b.path.length - 1] === 'jp') assert.strictEqual(b.mult, R.JPR[b.jr] * b.bz[3], 'JP は止まった目の倍率（倍率アップこみ）');
    }
    for (let k = 0; k < 3; k++) assert.ok(Math.abs(bzN[k] / vis[k] - cfgB.p) < 0.02, `${k + 1} 段目でも倍率アップが起きる ${(bzN[k] / vis[k]).toFixed(3)}`);
    assert.ok(bzN[3] > 0, '最上段でも起きる'); assert.ok(Math.abs(x3N[0] / bzN.reduce((a, b) => a + b, 0) - cfgB.x3) < 0.03, '×3 の割合');
    assert.ok(top > 500, '最上段まで上がる球がある ' + top);
    for (const n of jrN) assert.ok(Math.abs(n / top - 1 / R.JPR.length) < 0.03, 'どの目も同じ割合 ' + jrN.join(','));
    assert.ok(Math.abs(back / bet - rtp) < 0.03 && back / bet > 0.86 && back / bet < 0.94, `たくさん回した払い戻し ${(back / bet).toFixed(3)}（見込み ${rtp.toFixed(3)}）`);
    // rules の drawBall も同じ形（画面の見本）
    const d = R.drawBall(rnd); assert.ok('jr' in d && Number.isInteger(d.jr));
  });

  t('メダルの塔：オート（メダルがある分くり返す・OUT でも続ける・止まる条件）', async () => {
    const R = await imp('js/medal/rules.js'), g = read('js/medal/game.js');
    assert.deepStrictEqual(R.autoNext({ on: true, medals: 10, bet: 5, left: 3 }), { go: true, why: '' }, 'メダルがあれば次も打つ');
    assert.deepStrictEqual(R.autoNext({ on: true, medals: 4, bet: 5, left: 3 }), { go: false, why: 'medal' }, 'BET に足りなければ止まる');
    assert.deepStrictEqual(R.autoNext({ on: true, medals: 50, bet: 5, left: 0 }), { go: false, why: 'limit' }, 'きょうの回数が終われば止まる');
    assert.deepStrictEqual(R.autoNext({ on: false, medals: 50, bet: 5, left: 9 }), { go: false, why: 'off' }, '止めるボタン');
    assert.ok(/function endBall\(\) \{[^\n]*autoAfter\(\)/.test(g), '1 球が終わるたび（OUT も）に次を見る');
    assert.ok(/R\.BET_LIMIT\.gapMs \+ 100 - \(performance\.now\(\) - lastFire\)/.test(g), '続けて打つ間をあける');
    assert.ok(/visibilitychange[^\n]*autoOff\('away'\)/.test(g) && /pagehide[^\n]*autoOff\('away'\)/.test(g), '画面を離れたら止まる');
    assert.ok(!/autoAfter[\s\S]{0,400}buy\(/.test(g.slice(g.indexOf('function autoAfter'), g.indexOf('function autoAfter') + 500)), '島コインでメダルは買わない');
    assert.ok(/class="md-auto"/.test(g) && /\.md-auto\.on\{/.test(g), 'オートのボタン・オート中は光る');
  });

  at('メダルの塔：動画の仕組み（4 段の回る輪・1 段目は OUT・×1・×2 と UP 2 つ・倍率）と、ポケットの幅は全部同じ', async () => {
    const R = await imp('js/medal/rules.js');
    assert.strictEqual(R.STAGES.length, 4, '4 段');
    const p0 = R.STAGES[0].pockets; assert.strictEqual(p0.filter((c) => c === 'up').length, 2); assert.ok(p0.every((c) => ['up', 'out', 'out2', 'x1', 'x2'].includes(c))); assert.ok(p0.includes('x1') && p0.includes('x2'), '1 段目に等倍と ×2（12/18）');
    assert.strictEqual(p0.indexOf('up', 1) - p0.indexOf('up'), p0.length / 2, 'UP は向かい合わせ');
    const kinds = (k) => [...new Set(R.STAGES[k].pockets)].sort().join(',');
    assert.strictEqual(kinds(1), 'up,x1,x2,xq'); assert.strictEqual(kinds(2), 'hold,up,x3,x6,xq'); assert.strictEqual(kinds(3), 'jp,x12,x15,x6');
    for (let k = 0; k < 4; k++) assert.ok(Math.abs(R.STAGES[k].w.reduce((a, b) => a + b, 0) - 1) < 1e-9, '幅の合計は 1 周');
    for (let k = 0; k < 4; k++) assert.ok(R.STAGES[k].w.every((w) => Math.abs(w - R.STAGES[k].w[0]) < 1e-12), `${k + 1} 段目：ポケットの幅は全部同じ（12/18）`);
    for (let k = 0; k < 4; k++) { assert.ok(Math.abs(Object.values(R.ODDS[k]).reduce((a, b) => a + b, 0) - 1) < 1e-9); for (const c of Object.keys(R.ODDS[k])) assert.ok(R.STAGES[k].pockets.includes(c), c + ' のポケットがある'); }
    assert.ok(!('shot' in R) && !('P_UP_OPEN' in R) && !('wallet' in R), '端末の財布はない（島コインは受け口）');
    assert.strictEqual(R.pay('x6', 4), 24); assert.strictEqual(R.pay('xq', 4, 7), 28); assert.strictEqual(R.pay('jp', 2), 120); assert.strictEqual(R.pay('out', 9), 0);
    const g = R.gateAt(0.1); assert.ok(g.open && g.lift === 0, '門は下がった所から');
  });

  at('メダルの塔：物理で多く打つと、入る割合はほぼポケットの幅・払い戻しは賭けた分の 85〜95%・めり込み 0.5mm 未満・すり抜けて落ちない', async () => {
    const R = await imp('js/medal/rules.js'), P = await imp('js/medal/physics.js');
    let seed = 2026; const rnd = () => { seed = (seed + 0x6d2b79f5) | 0; let x = Math.imul(seed ^ (seed >>> 15), 1 | seed); x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x; return ((x ^ (x >>> 14)) >>> 0) / 4294967296; }; // mulberry32
    const N = [3000, 2500, 2500, 2500], f = [];
    let deep = 0, who = '';
    for (let k = 0; k < 4; k++) {
      const c = {};
      for (let i = 0; i < N[k]; i++) {
        const r = P.simulate(k, rnd() * 1000, P.launchSpeed(k, rnd()), 40, i % 10 === 0);
        if (r.deep > deep) { deep = r.deep; who = `${k}段目 ${r.who}`; }
        assert.ok(r.cell >= 0, `${k + 1} 段目：止まらない・落ちた（${i} 回目）`);
        c[r.code] = (c[r.code] || 0) + 1 / N[k];
      }
      f[k] = c;
      if (k) { const want = {}; R.STAGES[k].pockets.forEach((q, i) => (want[q] = (want[q] || 0) + R.STAGES[k].w[i])); for (const q in want) assert.ok(Math.abs((c[q] || 0) - want[q]) < 0.06, `${k + 1} 段目 ${q}：${(c[q] || 0).toFixed(3)} / 幅 ${want[q].toFixed(3)}`); }
    }
    assert.ok(deep < 0.0005, 'めり込み ' + (deep * 1000).toFixed(2) + 'mm ' + who);
    const g = (o, q) => o[q] || 0;
    const ev3 = 6 * g(f[3], 'x6') + 12 * g(f[3], 'x12') + 15 * g(f[3], 'x15') + R.MULT.jp * g(f[3], 'jp');
    const ev2 = (3 * g(f[2], 'x3') + 6 * g(f[2], 'x6') + ((R.XQ_MAX + 1) / 2) * g(f[2], 'xq') + g(f[2], 'up') * ev3) / (1 - g(f[2], 'hold'));
    const ev1 = g(f[1], 'x1') + 2 * g(f[1], 'x2') + ((R.XQ_MAX + 1) / 2) * g(f[1], 'xq') + g(f[1], 'up') * ev2;
    const pUp = g(f[0], 'up'), rtp = pUp * ev1 + g(f[0], 'x1') + 2 * g(f[0], 'x2');
    assert.ok(pUp < R.ODDS[0].up, '門が上がると UP に入れない時がある ' + pUp);
    assert.ok(rtp >= 0.85 && rtp <= 0.95, `払い戻し ${rtp.toFixed(3)}（UP ${pUp.toFixed(3)}・×1 ${g(f[0], 'x1').toFixed(3)}・×2 ${g(f[0], 'x2').toFixed(3)}・2 段目から先の見込み ${ev1.toFixed(2)}）`);
    assert.ok(Math.abs(R.rtp(f[0]) - rtp) < 0.05, 'rules の見込みと物理の測りがほぼ同じ');
    { const gB = R.boostGain(JSON.parse(read('data/config.json')).medalPusher.boost), rB = gB * ((pUp / gB) * ev1 + g(f[0], 'x1') / gB + (2 * g(f[0], 'x2')) / gB); // 倍率アップこみ：1 段目の当たりを 1/gB にして、どの段も平均 gB 倍
      assert.ok(rB >= 0.85 && rB <= 0.95, '物理の測りで、倍率アップこみの払い戻し ' + rB.toFixed(3)); }
    // すり抜け：いちばん速く打っても、どの段も止まる（1 こまで動くのは、ボールの半径とうすい板の半分より小さい）
    assert.ok(P.VMAX * P.H < P.BR - P.DIV_T / 2);
    for (let k = 0; k < 4; k++) for (let i = 0; i < 6; i++) { const r = P.simulate(k, 7 + i * 1.3, P.VMAX, 60, true); assert.ok(r.cell >= 0 && r.deep < 0.0005, `${k + 1} 段目を速く打つ ${JSON.stringify(r)}`); }
  });

  t('メダル落とし：管理者だけ（config.medalPusher.on は false）・遊ぶのタイルから medal.html・ページもログインの関所と staff の判定', () => {
    const cfgTxt = read('data/config.json'), cfg = JSON.parse(cfgTxt);
    assert.strictEqual(cfg.medalPusher.on, true, 'みんなに公開（12/20 ゲーセンの中）');
    assert.ok(/"medalPusher": \{ "on": true, "note": "/.test(cfgTxt), 'config は "key": "value" の形');
    const m = read('js/play/main.js');
    assert.ok(/const medalOn = !guest && \(bagStaff \|\| !!\(config\.medalPusher && config\.medalPusher\.on\)\)/.test(m), 'タイルは管理者（bagStaff）か config.medalPusher.on');
    assert.ok(/\[\['medal', 'landmark', 'コロコロタワー'\]\]/.test(m) && /medal: \['coins', 'コロコロタワー'\]/.test(m) && /if \(k === 'medal'\) \{ location\.assign\('medal'\); return; \}/.test(m));
    const h = read('medal.html');
    assert.ok(/<script src="js\/loginwall\.js"><\/script>/.test(h) && /js\/medal\/app\.js/.test(h) && /viewport-fit=cover/.test(h));
    const a = read('js/medal/app.js');
    assert.ok(/W\.me\.staff/.test(a) && /medalPusher/.test(a) && /showLocked/.test(a), 'ほかの人は「準備中」');
    for (const f of ['medal.html', 'js/medal/app.js', 'js/medal/game.js', 'js/medal/rules.js']) {
      const s = read(f); assert.ok(!/マイクラ|マインクラフト/.test(s), f + '：使わない言葉');
    }
    for (const f of fs.readdirSync(path.join(ROOT, 'js', 'medal'))) assert.ok(!/fullscreen|ads|banner|popup|track/i.test(f), 'ファイル名');
    assert.ok(/height:100dvh/.test(read('js/medal/game.js')), 'スマホは高さいっぱい');
  });

  at('メダルの塔：寸法（ポケットは手前が開いた箱で札は屋根の上・かべは輪のふちの内側・ガラスの前は低い・絵は当たりの形と同じ数から・結果は物理）', async () => {
    const P = await imp('js/medal/physics.js'), g = read('js/medal/game.js');
    assert.ok(P.LIP_H < P.ROLL_UP - 0.008, '輪のふちは、といの床より低い');
    assert.ok(P.DIV_H > 2 * P.BR, '12/19：仕切りのかべはボールの直径より高い（入ったボールがとなりへ越えない）');
    assert.ok(P.HOOD_H > P.DIV_H, '奥の屋根はかべより高い（箱に見える）');
    for (let k = 0; k < 4; k++) { const RB = P.ringBoxes(k), st = P.ST[k]; for (const o of RB.div) { const r = Math.hypot(o.cx, o.cz); assert.ok(r + o.hu < st.R - 0.012 && r - o.hu > st.r, 'かべは輪の内');
      assert.ok(r + o.hu + P.BR <= P.RT(k) - P.TW, '高いかべも、といの上のボールには当たらない'); } }
    for (let k = 0; k < 4; k++) { const tr = P.trough(k), w = 2 * tr.win * (tr.Rt - P.TW); assert.ok(w < 0.2 && w > 2 * P.BR + 2 * P.ILIP_R + 0.02, `12/19：入り口（前の窓）はせまい ${w.toFixed(3)}m`); }
    assert.ok(P.CAGE - P.ROD > P.BR, 'かごの中をボールが上がる');
    assert.ok(P.gateTop(0) === P.LIP_H && P.gateTop(1) - P.GATE_PL > 0 && P.gateTop(1) - P.GATE_PL < 2 * P.BR, '門：下がるとふちと同じ高さ・上がると板の下をボールが通れない');
    assert.ok(P.glassTop(P.FRONT) <= 0.1 && P.glassTop(P.FRONT + Math.PI) >= 0.18, 'ガラスは前が低く、うしろが高い');
    for (let k = 0; k < 3; k++) assert.ok(P.GLASS_R(k) > P.RT(k) + P.RAIL_OFF + P.RAIL_R + 0.01, 'ガラスはレールの外');
    assert.ok(/P\.ringBoxes\(k\)/.test(g) && /P\.troughBoxes\(k\)/.test(g) && /P\.gateBoxes\(g, 0\)/.test(g) && /tr\.h\(/.test(g), '絵は当たりの形（physics.js）と同じ数から作る');
    assert.ok(/P\.stepBall\(s, T\)/.test(g) && /P\.makeBall\(/.test(g) && !/R\.draw\(|R\.shot\(/.test(g), 'ボールは物理で動く（受け口の結果になる強さで打つ）');
    assert.ok(/t: 'mtower', bet/.test(g) && !/localStorage\.setItem\([^)]*coin/i.test(g) && !/medal\.wallet/.test(g), '島コインは受け口が数える（端末の財布はない）');
    { const gc = read('gacha_coin.html'), cp = read('js/play/coinpanel.js'), dot = cp.match(/const MS_COIN_SVG = "([^"]+)"/)[1];
      assert.ok(/t: 'mtower', act: 'gacha', kind: GK/.test(gc) && /id="paysel" hidden/.test(gc) && /t: 'mtower', act: 'hi'/.test(gc), '12/19：ガチャ画面でもメダルで引ける（管理者だけ。受け口が通った時だけ出す）');
      assert.ok(g.includes(encodeURIComponent(dot)) && !/md-ic i\{/.test(g), '12/19：塔の島コインの絵はガチャのドット絵と同じ'); }
    assert.ok(!/md-gbtn|md-gp|act: 'gacha'/.test(g), '12/19：塔にガチャは置かない（メダルで引くのはガチャ画面から）'); assert.ok(/act: 'buy'/.test(g) && /md-buy/.test(g) && /medals/.test(read('js/medal/app.js')), '12/19：メダルを買うボタンと、メダルの数'); assert.ok(/t: 'mtower', act: 'hi'/.test(read('js/medal/app.js')) && /showLocked/.test(read('js/medal/app.js')), '受け口が古い時は「準備中」');
    assert.ok(!/CHUTE_TOP|ARM_Y|THR\b/.test(g), 'といの外へ出る坂・腕はない（出口は箱の穴）');
    assert.ok(!/pusher|PPER|medalFaceTex/.test(g), '押し出しの台はない');
    assert.ok(/sweep/.test(g) && /ballHits/.test(g), 'ボールと絵のめり込みを早送りで確かめる仕組み');
    assert.ok(/R\.JPR/.test(g) && /function rlStart\(jr\)/.test(g) && /rlStart\(B\.jr\)/.test(g) && /m\.jr/.test(g), '12/19：最上段の上の JP ルーレットは、受け口が決めた目（jr）で止まる');
    assert.ok(/'arc-spin'/.test(g) && /'arc-stop'/.test(g), 'ルーレットの音');
    assert.ok(!/md-lv/.test(g) && !/STAGES\[k\]\.name/.test(g) && /STAGE_HEX\[k\]/.test(g), '12/19：段ごとの色は残し、段の名前の字（帯・札）はなし');
    assert.ok(!/枚 GET/.test(g) && !/に決定/.test(g) && /c === 'jp'\) rlStart\(B\.jr\)/.test(g), '12/19：JP に入ってから抽選。知らせは枚数だけ');
    for (const f of ['js/medal/physics.js']) assert.ok(!/マイクラ|マインクラフト/.test(read(f)), f + '：使わない言葉');
  });

};

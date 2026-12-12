'use strict';
// 村人のお世話（js/workshop.js の CARE_DEF・受け口の /play/care・画面 js/care.js）。tests/run_tests.js から読む
const fs = require('fs');
const path = require('path');
const assert = require('assert');

module.exports = function careTests({ at, ROOT }) {
  const imp = (f) => import(require('url').pathToFileURL(path.join(ROOT, f)).href);
  const cfg = () => JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'config.json'), 'utf8'));
  const J = (s) => Date.parse(s + '+09:00'); // 日本時間

  at('お世話のようす：時間で減る分は読む時に計算（書かない）・夜に寝かせないと眠気が早く減る・汚れ／空腹が続くと風邪・薬・温泉・睡眠で治る', async () => {
    const WS = await imp('js/workshop.js'), C = cfg(), K = WS.careCfg(C);
    assert.strictEqual(C.care.on, false, '皆にはまだ出さない');
    const s0 = WS.careNow(C, null, J('2026-12-12T12:00:00'));
    assert.deepStrictEqual([s0.h, s0.r, s0.c, s0.hp, s0.cold], [K.start.h, K.start.r, K.start.c, K.start.hp, 0]);
    // 昼の 4 時間：おなか -20・すいみん -16・せいけつ -12
    const s1 = WS.careNow(C, WS.careOut(s0), J('2026-12-12T16:00:00'));
    assert.ok(Math.abs(s1.h - 60) < 0.01 && Math.abs(s1.r - 64) < 0.01 && Math.abs(s1.c - 68) < 0.01, JSON.stringify(s1));
    // 夜（21 時〜）は寝かせないと早く眠くなる
    const night = WS.careNow(C, { ...WS.careOut(s0), at: J('2026-12-12T21:00:00') }, J('2026-12-12T23:00:00'));
    assert.ok(night.r < K.start.r - 2 * K.tired - 1, '夜は眠気が早い');
    // 寝かせる：朝 7 時まで寝て、起きる時刻が来たら自動で起きる（書かない）
    let r = WS.careDo(C, WS.careNow(C, null, J('2026-12-12T22:00:00')), { t: 'sleep' }, J('2026-12-12T22:00:00'));
    assert.ok(r.ok); assert.strictEqual(r.s.sw, J('2026-12-13T07:00:00'));
    const morning = WS.careNow(C, WS.careOut(r.s), J('2026-12-13T08:00:00'));
    assert.ok(!morning.sl && morning.r > 90, '朝には起きて、すいみんが戻る');
    assert.ok(!WS.careDo(C, WS.careNow(C, null, J('2026-12-12T13:00:00')), { t: 'sleep' }, J('2026-12-12T13:00:00')).ok, '昼で眠くない時は寝ない');
    // ほったらかし 2 日：風邪をひく。言うこと（自分の画面だけ）に出る
    const sick = WS.careNow(C, WS.careOut(s0), J('2026-12-14T12:00:00'));
    assert.strictEqual(sick.cold, 1);
    const wants = WS.careWants(C, sick, J('2026-12-14T12:00:00')).map((w) => w.k);
    for (const k of ['cold', 'eat', 'sleep', 'bath']) assert.ok(wants.includes(k), k);
    for (const w of WS.careWants(C, sick, J('2026-12-14T12:00:00'))) assert.ok(w.text.length <= 10 && !/\n/.test(w.text), '吹き出しは 1 行');
    // 治る：薬・温泉・6 時間以上寝る
    assert.strictEqual(WS.careDo(C, sick, { t: 'medicine' }, J('2026-12-14T12:00:00')).s.cold, 0);
    const on = WS.careDo(C, sick, { t: 'onsen' }, J('2026-12-14T12:00:00')).s; assert.strictEqual(on.cold, 0); assert.strictEqual(on.c, 100);
    const zz = WS.careDo(C, { ...sick, r: 20, h: 90, c: 90 }, { t: 'sleep' }, J('2026-12-14T21:30:00')).s; // 食べてきれいにしてから寝る
    assert.strictEqual(WS.careNow(C, WS.careOut(zz), J('2026-12-15T07:30:00')).cold, 0, '朝まで寝ると治る');
    // 食べる：おなか、いっぱいの時は食べない
    assert.ok(WS.careDo(C, { ...s0, h: 50 }, { t: 'eat', item: 'care_onigiri' }, J('2026-12-12T12:00:00')).s.h === 50 + K.foods.care_onigiri.full);
    assert.ok(!WS.careDo(C, { ...s0, h: 99 }, { t: 'eat', item: 'care_onigiri' }, J('2026-12-12T12:00:00')).ok);
    // 持ち物から 1 つ使う op（毎日の更新でも同じ）
    const L = { slots: 3, inv: [{ item: 'care_onigiri', n: 2 }, null, null] };
    assert.ok(WS.applyOp(C, L, { t: 'eat', item: 'care_onigiri' }).ok); assert.strictEqual(L.inv[0].n, 1);
    assert.ok(!WS.applyOp(C, { slots: 3, inv: [] }, { t: 'eat', item: 'care_onigiri' }).ok, 'ない物は食べられない');
    assert.ok(!WS.applyOp(C, { slots: 3, inv: [{ item: 'log', n: 1 }] }, { t: 'eat', item: 'log' }).ok, '食べ物でない物は使えない');
    for (const it of [...Object.keys(K.foods), K.medicine.item]) { assert.ok(C.items[it], it); assert.ok(fs.existsSync(path.join(ROOT, 'icons', it + '.png')), it + ' の絵'); assert.ok(WS.mkItemOk(C, it), it + ' はトレードに出せる'); }
  });

  at('お世話の受け口（/play/care）：管理者だけ・ログインが要る・スーパーは受け口で残高を見てから引く・世話 1 回で書くのは 1 回・ミッションは受け取る時だけ', async () => {
    const W = await imp('tools/webhook/worker.mjs');
    W._resetSiteConfig(); W._resetSiteFiles(); W._resetWriteCount(); // 書いた回数の数え（wc:）は前のテストの分がたまると、ここで書き出してしまう
    const store = new Map(); let puts = 0, putKeys = [];
    const kv = { get: async (k) => (store.has(k) ? store.get(k) : null), put: async (k, v) => { puts++; putKeys.push(k.split(':')[0]); store.set(k, v); }, delete: async (k) => { store.delete(k); }, list: async ({ prefix }) => ({ keys: [...store.keys()].filter((k) => k.startsWith(prefix)).map((name) => ({ name })), list_complete: true }) };
    const C = { ...cfg(), coin: { on: true, dayMax: 300 } };
    const life = { bob: { level: 1, badges: {}, slots: 4, coin: 100, inv: [null, null, null, null] } };
    const realFetch = globalThis.fetch;
    globalThis.fetch = async (url) => {
      const u = String(url);
      if (u.endsWith('/data/config.json')) return new Response(JSON.stringify(C), { status: 200 });
      if (u.endsWith('/data/life.json')) return new Response(JSON.stringify(life), { status: 200 });
      if (u.endsWith('/data/workshop.json')) return new Response(JSON.stringify({ seen: [] }), { status: 200 });
      return new Response('{}', { status: 404 });
    };
    const env = { TOWN_KV: kv, DM_QUEUE_TOKEN: 'q'.repeat(24), SITE_ORIGIN: 'https://isle.example' };
    let now = J('2026-12-12T19:00:00');
    const call = async (tok, body) => { const r = await W.playApi(new Request('https://w.example/play/care', { method: body ? 'POST' : 'GET', headers: tok ? { Authorization: 'Bearer ' + tok } : {}, ...(body ? { body: JSON.stringify(body) } : {}) }), env, now); return { status: r.status, j: await r.json() }; };
    try {
      const tk = await W.issueMe(env, 'bob', now);
      assert.strictEqual((await call(null)).status, 401, 'ログインしていない人は断る');
      assert.strictEqual((await call(tk)).status, 403, '管理者でない人は断る（config.care.on が false の間）');
      store.set('staff:bob', '{}');
      let r = await call(tk); assert.strictEqual(r.status, 200); assert.strictEqual(r.j.coin, 100);
      assert.ok(r.j.shop.some((x) => x.item === 'care_onigiri' && x.name === 'おにぎり'));
      // 値段は受け口の表（区切りごとに 1 回だけ作る）。基準の ±30% の中
      const oni = r.j.shop.find((x) => x.item === 'care_onigiri'), pO = oni.price, pB = r.j.onsen.price;
      assert.ok(pO >= Math.round(15 * 0.7) && pO <= Math.round(15 * 1.3) && Array.isArray(oni.hist) && [1, 0, -1].includes(oni.dir), JSON.stringify(oni));
      puts = 0; await call(tk); assert.strictEqual(puts, 0, '同じ区切りの 2 回目は値段の表を書かない');
      assert.strictEqual((await call(tk, { t: 'buy', item: 'care_onigiri', n: 1, price: pO + 1 })).status, 409, '画面の値段と違う時は買わない');
      // 買う：島コインを引いて持ち物へ。書くのはその日の記録 1 回＋売れた数 1 回
      puts = 0; putKeys = []; r = await call(tk, { t: 'buy', item: 'care_onigiri', n: 2, price: pO });
      assert.strictEqual(r.status, 200, JSON.stringify(r.j)); assert.deepStrictEqual(putKeys.sort(), ['csold', 'pd'], '買う 1 回で書くのは記録と売れた数');
      assert.strictEqual(r.j.coin, 100 - 2 * pO); assert.strictEqual(r.j.have.care_onigiri, 2);
      assert.strictEqual((await call(tk, { t: 'buy', item: 'care_bento', n: 5 })).status, 400, '足りない時は買えない');
      assert.strictEqual((await call(tk, { t: 'buy', item: 'log', n: 1 })).status, 400, 'お店に無い物');
      assert.strictEqual((await call(tk, { t: 'buy', item: 'care_onigiri', n: 99 })).status, 400, '数がおかしい');
      // 食べさせる：持ち物から 1 つ・おなかが増える・1 回で書くのは 1 回
      const h0 = r.j.care.h; puts = 0;
      r = await call(tk, { t: 'eat', item: 'care_onigiri' }); assert.strictEqual(r.status, 200, JSON.stringify(r.j)); assert.strictEqual(puts, 1);
      assert.strictEqual(r.j.have.care_onigiri, 1); assert.ok(r.j.care.h > h0);
      assert.strictEqual((await call(tk, { t: 'eat', item: 'care_bread' })).status, 400, '持っていない物');
      // 温泉：その時の値段・せいけつ 100
      const cB = r.j.coin; r = await call(tk, { t: 'onsen' }); assert.strictEqual(r.j.care.c, 100); assert.strictEqual(r.j.coin, cB - pB);
      // 読むだけでは書かない
      puts = 0; now += 3 * 3600e3; r = await call(tk); assert.strictEqual(puts, 0, '時間がたっても読むだけなら書かない（同じ区切り）');
      // 次の区切り：値段の表を 1 回だけ作る。前に売れた数が入り、動きが続く
      const save = now; now = J('2026-12-13T00:30:00'); puts = 0; putKeys = []; const rn = await call(tk);
      assert.deepStrictEqual(putKeys, ['cpx'], '新しい区切りで書くのは値段の表 1 回'); assert.strictEqual(rn.j.shop.find((x) => x.item === 'care_onigiri').hist.length, 2, '値段の動きが続く');
      store.delete('cpx:' + (await imp('js/workshop.js')).carePxBlock(C, now)); now = save; assert.ok(r.j.care.h < 100);
      // 早寝（22 時）→ ミッションが届く → 受け取りは受け口で確かめて 1 回
      r = await call(tk, { t: 'sleep' }); assert.strictEqual(r.status, 200, JSON.stringify(r.j)); assert.ok(r.j.care.sl);
      const m = r.j.missions.daily.find((x) => x.id === 'd_early'); assert.ok(m && m.have === 1 && !m.done);
      assert.strictEqual((await call(tk, { t: 'eat', item: 'care_onigiri' })).status, 400, '寝ている間は食べない');
      const c0 = r.j.coin; r = await call(tk, { t: 'claim', id: 'd_early' }); assert.strictEqual(r.j.claimed.coin, 10); assert.strictEqual(r.j.coin, c0 + 10);
      puts = 0; r = await call(tk, { t: 'claim', id: 'd_early' }); assert.strictEqual(puts, 0, '2 回目は書かない'); assert.strictEqual(r.j.coin, c0 + 10);
      assert.strictEqual((await call(tk, { t: 'claim', id: 'd_eat2' })).status, 400, 'まだ届いていない');
      assert.ok(r.j.missions.weekly.some((x) => x.id === 'w_early' && x.have === 1), '週のミッションも数える');
      // 次の日：前の日の記録（pd）から続きのようすを読む
      now = J('2026-12-13T09:00:00'); r = await call(tk); assert.ok(!r.j.care.sl && r.j.care.r > 80, '朝に起きている');
      // 毎日の更新でも同じ答え（op はみんな通る）
      const WS = await imp('js/workshop.js'), P = JSON.parse(store.get('pd:2026-12-12:bob')).gains;
      const sim = WS.simulate(C, life.bob, [], P); assert.ok(sim.results.every((x) => x.ok), JSON.stringify(sim.results)); assert.strictEqual(sim.L.coin, c0 + 10);
    } finally { globalThis.fetch = realFetch; }
  });

  at('スーパーの値段の動き：売れると上がり・売れないと下がる・基準の ±30% まで・同じ区切りは同じ値段・きのうとくらべる', async () => {
    const WS = await imp('js/workshop.js'), C = cfg(), B = WS.careBases(C);
    assert.strictEqual(B.care_onigiri, 15); assert.strictEqual(B.care_bento, 40); assert.strictEqual(B.care_medicine, 30); assert.strictEqual(B.onsen, 20);
    let hi = null, lo = null;
    for (let n = 1000; n < 1040; n++) { hi = WS.carePriceNext(C, n, { care_bento: 50 }, hi); lo = WS.carePriceNext(C, n, {}, lo); }
    for (const [k, b] of Object.entries(B)) for (const t of [hi, lo]) assert.ok(t.p[k] >= Math.round(b * 0.7) - 0 && t.p[k] <= Math.round(b * 1.3), k + ' ' + t.p[k]);
    assert.ok(hi.p.care_bento > B.care_bento && lo.p.care_bento < B.care_bento, '売れると上がる・売れないと下がる ' + hi.p.care_bento + ' ' + lo.p.care_bento);
    assert.deepStrictEqual(WS.carePriceNext(C, 77, { apple: 3 }, null), WS.carePriceNext(C, 77, { apple: 3 }, null), '同じ区切りは同じ答え');
    assert.strictEqual(hi.h.care_bento.length, 8, '動きは 8 区切り（2 日）分');
    const q = WS.carePriceOf(C, hi, 'care_bento'); assert.strictEqual(q.y, hi.h.care_bento[3]); assert.strictEqual(q.dir, Math.sign(q.price - q.y));
    assert.ok(WS.carePriceOf(C, null, 'onsen').price === 20, '表が無い時は基準');
    assert.strictEqual(WS.carePxBlock(C, J('2026-12-12T05:59:00')) + 1, WS.carePxBlock(C, J('2026-12-12T06:00:00')), '6 時間ごとの区切り（日本時間）');
  });
};

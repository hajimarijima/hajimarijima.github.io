'use strict';
// 島スロット 2 台目「秘境ハンター」（slot2.html・ためし・管理者だけ）：払い戻し 95〜98%・当たりと戦いは受け口が決める・当たりの時だけそろって見える・
//   チャンス／ラッシュはただ・強い相手ほど続きやすい・素材と交換所・図鑑の称号・管理者だけ・ダンジョンのモンスターを使う
const fs = require('fs');
const path = require('path');
const assert = require('assert');

module.exports = function slot2Tests({ t, at, ROOT }) {
  const imp = (f) => import(require('url').pathToFileURL(path.join(ROOT, f)).href);
  const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
  const lcg = (s) => () => { s = (s * 16807) % 2147483647; return s / 2147483647; };

  at('秘境ハンター：受け口と画面の決まりは同じ数・同じ引き方、払い戻しは 95〜98%（式とたくさん回した数）・強い相手ほど続きやすい', async () => {
    const W = await imp('tools/webhook/worker.mjs'), R = await imp('js/slot2/rules.js');
    assert.deepStrictEqual(W.SLOT2_DEF, R.DEF, '受け口の SLOT2_DEF と rules の DEF は同じ');
    assert.deepStrictEqual(W.SLOT2_MON, R.MON, 'モンスターと段も同じ');
    assert.deepStrictEqual(W.SLOT2_MAT, R.MAT, '素材（白・青・紫・金・虹）も同じ');
    const cfg = JSON.parse(read('data/config.json'));
    assert.strictEqual(cfg.slot2.on, true, 'みんなに公開（12/20 ゲーセンの中）');
    const S = R.slot2Cfg(cfg.slot2), SW = W.slot2Cfg(cfg.slot2);
    assert.deepStrictEqual(SW, S, 'config の読み方も同じ');
    const r0 = R.rtp(S); assert.ok(r0.rtp >= 0.95 && r0.rtp <= 0.98, '式の払い戻し ' + r0.rtp);
    assert.ok(r0.win[0] < r0.win[1] && r0.win[1] < r0.win[2], '強い相手ほど続きやすい ' + r0.win);
    assert.ok(S.rw.t[0] < S.rw.t[1] && S.rw.t[1] < S.rw.t[2], '強い相手ほどごほうびが大きい');
    { const a = lcg(5), b = lcg(5), gr = lcg(9); let sa = {}, sb = {}, E = R.gearFx(R.GEAR0); for (let i = 0; i < 40000; i++) { if (i % 2000 === 0) { const s = Math.floor(gr() * 5), lv = () => Math.floor(gr() * 5) - 1; const g2 = { s, w: lv(), a: lv(), c: lv() }; E = R.gearFx(g2); assert.deepStrictEqual(W.slot2GearFx(W.slot2NormGear(g2)), E, '装備の効き目も同じ'); } const x = R.spin(S, sa, 1 + (i % 3), a, E), y = W.slot2Spin(SW, sb, 1 + (i % 3), b, E); assert.deepStrictEqual(y, x, '同じ乱数・同じ装備なら同じ結果'); sa = x.st; sb = y.st; } }
    // 装備：どの編・どの強さでも払い戻しは 95〜98%（強いほどラッシュは来にくいが長く続く。ずっと得はしない）
    let lastRush = 0;
    for (let s = 0; s <= 4; s++) for (let lv = -1; lv <= 3; lv++) {
      const E = R.gearFx({ s, w: lv, a: lv, c: lv }), x = R.rtpGear(S, E), y = W.slot2RtpGear(SW, E);
      assert.ok(x.rtp >= 0.95 && x.rtp <= 0.98, `編 ${s} +${lv}：式の払い戻し ${x.rtp}`); assert.ok(Math.abs(y.rtp - x.rtp) < 1e-9, '受け口の式も同じ');
      if (s === 4 && lv === 3) assert.ok(x.cont > lastRush, '強いほどラッシュが続きやすい ' + x.cont); if (s === 0 && lv === -1) lastRush = x.cont;
    }
    { const E = R.gearFx({ s: 4, w: 3, a: 3, c: 3 }), rnd = lcg(31); let st = {}, inn = 0, out = 0, ex = 0, bl = 0;
      for (let i = 0; i < 1000000; i++) { const was = st.md || 'n', x = R.spin(S, st, 3, rnd, E); if (was === 'n') { inn += x.bet; out += x.win + (x.free ? x.bet : 0); } else out += x.win; if (x.ev.extra) ex++; if (x.ev.block) bl++; if (x.ev.kill) assert.ok(R.MAT.includes(Object.keys(x.ev.drop)[0]), '素材は 5 つのどれか'); st = x.st; }
      const v = out / inn; assert.ok(v >= 0.94 && v <= 0.99, `最強装備で 100 万回：払い戻し ${v.toFixed(4)}`); assert.ok(ex > 0 && bl > 0, '追撃とガードが起こる'); }
    // 作る・強化の数と、次の編へ
    assert.deepStrictEqual(R.gearCost(0, -1), { kiba: 2 }); assert.deepStrictEqual(R.gearCost(0, 2), { kiba: 5, uro: 1 }); assert.strictEqual(R.gearCost(0, 3), null);
    for (let s = 0; s <= 4; s++) for (let lv = -1; lv <= 3; lv++) assert.deepStrictEqual(W.slot2GearCost(s, lv), R.gearCost(s, lv), '強化の数も同じ');
    assert.ok(R.canNext({ s: 0, w: 3, a: 3, c: 3 }) && !R.canNext({ s: 0, w: 3, a: 2, c: 3 }) && !R.canNext({ s: 4, w: 3, a: 3, c: 3 }), '3 つとも +3 で次の編（最終章で終わり）');
    // たくさん回す（リプレイは「かけた分が返る」と数える）。チャンス・ラッシュはただ
    const rnd = lcg(77); let st = {}, inn = 0, out = 0, rush = 0, kills = 0, pre = 0, hunt = 0;
    for (let i = 0; i < 1500000; i++) {
      const was = st.md || 'n', x = R.spin(S, st, 3, rnd);
      if (was === 'n') { inn += x.bet; out += x.win + (x.free ? x.bet : 0); } else { assert.strictEqual(x.cost, 0, '狩りの間はただ'); out += x.win; hunt++; }
      if (x.ev.start === 'r') rush++; if (x.ev.kill) kills++; if (was === 'n' && x.flag === 'pre') { pre++; assert.strictEqual(R.tierOf(x.st.mon), 2, 'プレミアは強いモンスター'); }
      if (x.ev.kill) assert.ok(x.ev.drop && Object.values(x.ev.drop)[0] >= 1, '倒すと素材が落ちる');
      st = x.st;
    }
    const v = out / inn; assert.ok(v >= 0.94 && v <= 0.99, `150 万回：払い戻し ${v.toFixed(4)}`);
    assert.ok(rush > 0 && kills > rush && pre > 0 && hunt > 0, 'ラッシュ・連続・プレミアが起こる');
  });

  at('秘境ハンター：止まった見た目は受け口の当たりだけ（はずれはどのラインもそろわない）', async () => {
    const R = await imp('js/slot2/rules.js'), rnd = lcg(3);
    for (const flag of ['none', 'rpl', 'hone', 'kiba', 'uro', 'kou', 'chn', 'big', 'pre']) for (const bet of [1, 2, 3]) for (let n = 0; n < 24; n++) {
      const order = [[0, 1, 2], [2, 1, 0], [1, 0, 2]][n % 3], fixed = [null, null, null];
      for (const r of order) fixed[r] = R.stopAt(r, Math.floor(rnd() * R.N), fixed, bet, flag);
      assert.ok(R.fits(fixed, bet, flag), `${flag} BET${bet} ${fixed}`);
    }
    for (const s of R.STRIPS) { assert.strictEqual(s.length, R.N); for (const k of R.SYM) assert.ok(s.includes(k), k + ' はどのリールにもある'); }
  });

  at('秘境ハンター：受け口（メダル・チャンスとラッシュはただ・ダメージと素材と図鑑・交換所・連打・1 日の数・staff 以外は断る・書くのは 1 回）', async () => {
    const W = await imp('tools/webhook/worker.mjs');
    W._resetSiteConfig(); W._resetSiteFiles();
    const config = JSON.parse(read('data/config.json'));
    const store = new Map(); let puts = [];
    const kv = { get: async (k) => (store.has(k) ? store.get(k) : null), put: async (k, v) => { puts.push(k); store.set(k, v); }, delete: async (k) => { store.delete(k); }, list: async ({ prefix }) => ({ keys: [...store.keys()].filter((k) => k.startsWith(prefix)).map((name) => ({ name })), list_complete: true }) };
    const cfg = { ...config, coin: { ...(config.coin || {}), on: true }, slot2: { on: false, perDay: 4 } };
    const life = { bob: { level: 3, slots: 8, coin: 1000, inv: [] }, amy: { level: 3, slots: 8, coin: 500, inv: [] } };
    const realFetch = globalThis.fetch;
    globalThis.fetch = async (url) => { const u = String(url); if (u.endsWith('/data/config.json')) return new Response(JSON.stringify(cfg), { status: 200 }); if (u.endsWith('/data/life.json')) return new Response(JSON.stringify(life), { status: 200 }); return new Response('{}', { status: 404 }); };
    try {
      let seq = []; const env = { TOWN_KV: kv, DM_QUEUE_TOKEN: 'q'.repeat(24), SITE_ORIGIN: 'https://isle.example', META_APP_SECRET: 's'.repeat(16), _rnd: () => (seq.length ? seq.shift() : 0.99) };
      store.set('staff:bob', JSON.stringify({ v: 'bob' }));
      const tb = await W.issueMe(env, 'bob', Date.parse('2026-12-19T03:00:00Z')), ta = await W.issueMe(env, 'amy', Date.parse('2026-12-19T03:00:00Z'));
      let now = Date.parse('2026-12-19T04:00:00Z');
      const call = (tok, body) => W.playApi(new Request('https://w.example/play/coin', { method: 'POST', headers: { Authorization: 'Bearer ' + tok, 'Content-Type': 'application/json' }, body: JSON.stringify(body) }), env, now).then(async (r) => ({ status: r.status, j: await r.json() }));
      const P = W.SLOT2_DEF.p, at0 = (k) => { let a = 0; for (const x of ['rpl', 'hone', 'kiba', 'uro', 'kou', 'chn', 'big', 'pre']) { if (x === k) return (a + 1) / 65536; a += P[x]; } };
      const R0 = W.SLOT2_DEF.pr, ar = (k) => { let a = 0; for (const x of ['rpl', 'hone', 'kiba', 'uro', 'kou', 'big']) { if (x === k) return (a + 1) / 65536; a += R0[x]; } };
      assert.strictEqual((await call(ta, { t: 'slot2', act: 'hi' })).status, 403, 'staff でない人は断る');
      assert.strictEqual((await call(ta, { t: 'slot2', bet: 1 })).status, 403);
      const hi = await call(tb, { t: 'slot2', act: 'hi' }); assert.strictEqual(hi.status, 200); assert.strictEqual(hi.j.slot2.medals, 0); assert.strictEqual(hi.j.slot2.st.md, 'n');
      assert.ok(!puts.some((k) => k.startsWith('mt:')), 'hi は書かない');
      assert.strictEqual((await call(tb, { t: 'slot2', bet: 1 })).status, 400, 'メダルが足りない');
      assert.strictEqual((await call(tb, { t: 'slot2', bet: 4 })).status, 400, 'BET は 1〜3');
      const buy = await call(tb, { t: 'slot2', act: 'buy', n: 2 }); assert.strictEqual(buy.j.slot2.medals, 20, '島コイン 100 でメダル 10（塔と同じ）');
      // はずれ：3 枚へる。書くのは mt: を 1 回
      now += 2000; puts = []; seq = [0.99];
      const a = await call(tb, { t: 'slot2', bet: 3 }); assert.strictEqual(a.j.slot2.flag, 'none'); assert.strictEqual(a.j.slot2.medals, 17);
      assert.deepStrictEqual(puts.filter((k) => k.startsWith('mt:')), ['mt:bob'], '1 回に書くのは 1 回');
      assert.strictEqual((await call(tb, { t: 'slot2', bet: 1 })).status, 429, '連打は断る');
      // 狩りのチャンス（画面の言うことは使わない）：モンスターは弱い相手
      now += 2000; seq = [at0('chn'), 0]; const c = await call(tb, { t: 'slot2', bet: 2, flag: 'big', win: 999 });
      assert.strictEqual(c.j.slot2.flag, 'chn'); assert.strictEqual(c.j.slot2.st.md, 'c'); assert.strictEqual(c.j.slot2.st.mon, 'zombie'); assert.strictEqual(c.j.slot2.medals, 15); assert.strictEqual(c.j.slot2.ev.start, 'c');
      // チャンス中はただ（メダルがへらない・bet は見ない）：鉱石 4・鉱石 4 で HP 6 を削って討伐 → ラッシュへ
      now += 2000; seq = [ar('kou')]; const c1 = await call(tb, { t: 'slot2', bet: 3 }); assert.strictEqual(c1.j.slot2.st.hp, 2); assert.strictEqual(c1.j.slot2.win, 20, '鉱石 10 × 入った時の 2 枚'); assert.strictEqual(c1.j.slot2.medals, 35); assert.strictEqual(c1.j.slot2.free, true);
      now += 2000; seq = [ar('kou'), 0.1, 0.99, 0.5]; const c2 = await call(tb, { t: 'slot2', bet: 3 });
      assert.strictEqual(c2.j.slot2.ev.kill, 'zombie'); assert.deepStrictEqual(c2.j.slot2.ev.drop, { kiba: 2 }); assert.strictEqual(c2.j.slot2.ev.start, 'r'); assert.strictEqual(c2.j.slot2.st.md, 'r');
      assert.strictEqual(R0 && W.SLOT2_MON.find((m) => m[0] === c2.j.slot2.st.mon)[1], 2, '段は乱数どおり（0.99 → 強）');
      assert.strictEqual(c2.j.slot2.win, 20 + 10 * 2, '鉱石の払い出し＋チャンスの討伐ごほうび');
      assert.deepStrictEqual(c2.j.slot2.mat, { kiba: 2 }); assert.strictEqual(c2.j.slot2.zk.zombie, 1);
      // ラッシュ：はずれは相手の攻撃（耐える数がへる）。1 日の数には数えない
      now += 2000; seq = [0.99]; const r1 = await call(tb, { t: 'slot2', bet: 1 }); assert.strictEqual(r1.j.slot2.ev.atk, 1); assert.strictEqual(r1.j.slot2.st.lf, W.SLOT2_DEF.life[2] - 1);
      // 装備：狩りの途中は作れない。素材で作る・強化。3 つとも +3 で次の編へ。書くのは 1 回
      assert.strictEqual((await call(tb, { t: 'slot2', act: 'forge', slot: 'w' })).status, 400, '狩りの途中は作れない');
      { const w = JSON.parse(store.get('mt:bob')); w.s2.st = { md: 'n' }; store.set('mt:bob', JSON.stringify(w)); }
      puts = []; const fw = await call(tb, { t: 'slot2', act: 'forge', slot: 'w' }); assert.strictEqual(fw.status, 200); assert.deepStrictEqual(puts.filter((k) => k.startsWith('mt:')), ['mt:bob'], '作るのも書くのは 1 回');
      assert.deepStrictEqual(fw.j.slot2.gear, { s: 0, w: 0, a: -1, c: -1 }); assert.deepStrictEqual(fw.j.slot2.mat, { kiba: 0 }); assert.ok(fw.j.slot2.fx.cw > 0, '武器で追撃が付く');
      assert.strictEqual((await call(tb, { t: 'slot2', act: 'forge', slot: 'a' })).status, 400, '素材が足りない');
      assert.strictEqual((await call(tb, { t: 'slot2', act: 'forge', slot: 'x' })).status, 400);
      assert.strictEqual((await call(tb, { t: 'slot2', act: 'next' })).status, 400, 'まだ次の編へは行けない');
      { const w = JSON.parse(store.get('mt:bob')); w.s2.gear = { s: 0, w: 3, a: 3, c: 3 }; store.set('mt:bob', JSON.stringify(w)); }
      const nx = await call(tb, { t: 'slot2', act: 'next' }); assert.strictEqual(nx.status, 200); assert.deepStrictEqual(nx.j.slot2.gear, { s: 1, w: -1, a: -1, c: -1 });
      { const w = JSON.parse(store.get('mt:bob')); w.s2.gear = { s: 0, w: -1, a: -1, c: -1 }; w.s2.st = { md: 'r', b: 1, rp: 0, mon: 'zombie', t: 0, hp: 9, mh: 9, lf: W.SLOT2_DEF.life[2] - 1, ml: W.SLOT2_DEF.life[2], g: 0, k: 0 }; store.set('mt:bob', JSON.stringify(w)); }
      // 図鑑が全部そろったら称号（受け口で入れる）
      const w = JSON.parse(store.get('mt:bob')); w.s2.zk = Object.fromEntries(W.SLOT2_MON.map(([k]) => [k, 1])); delete w.s2.zk.r_angel; w.s2.st = { md: 'r', b: 1, rp: 0, mon: 'r_angel', hp: 1, mh: 14, lf: 3, ml: 7, g: 0, k: 3 }; store.set('mt:bob', JSON.stringify(w));
      now += 2000; seq = [ar('hone'), 0.9, 0.1, 0.1]; const z = await call(tb, { t: 'slot2', bet: 1 }); assert.strictEqual(z.j.slot2.ev.kill, 'r_angel'); assert.strictEqual(z.j.slot2.ev.zukan, 1); assert.ok(z.j.slot2.ti.includes('t_zukan'));
      // 1 日の数（perDay 4）：ふだんの回だけ数える
      const w2 = JSON.parse(store.get('mt:bob')); w2.s2.st = { md: 'n' }; store.set('mt:bob', JSON.stringify(w2));
      now += 2000; seq = [0.99]; assert.strictEqual((await call(tb, { t: 'slot2', bet: 1 })).status, 200);
      now += 2000; seq = [0.99]; assert.strictEqual((await call(tb, { t: 'slot2', bet: 1 })).status, 200);
      now += 2000; seq = [0.99]; { const nl = await call(tb, { t: 'slot2', bet: 1 }); assert.strictEqual(nl.status, 200, '管理者（staff）は 1 日の上限なし'); assert.strictEqual(nl.j.slot2.nolim, 1); }
      store.delete('staff:bob'); cfg.slot2.on = true; W._resetSiteFiles(); W._resetSiteConfig(); // ふだんの人は今までどおり perDay で止まる
      now += 2000; const lim = await call(tb, { t: 'slot2', bet: 1 }); assert.strictEqual(lim.status, 429); assert.strictEqual(lim.j.error, 'limit');
      store.set('staff:bob', JSON.stringify({ v: 'bob' })); cfg.slot2.on = false; W._resetSiteFiles(); W._resetSiteConfig();
      const mt = await call(tb, { t: 'mtower', act: 'hi' }); assert.strictEqual(mt.j.mtower.medals, JSON.parse(store.get('mt:bob')).m, 'メダルは塔と同じ所');
    } finally { globalThis.fetch = realFetch; }
  });

  at('秘境ハンター 二周目：相手が強い・星のかけら・真章の装備・払い戻しは一周目とそろう・受け口と同じ', async () => {
    const W = await imp('tools/webhook/worker.mjs'), R = await imp('js/slot2/rules.js');
    const cfg = JSON.parse(read('data/config.json')), S = R.slot2Cfg(cfg.slot2), SW = W.slot2Cfg(cfg.slot2);
    assert.strictEqual(R.lapCfg(S, 0), S, '一周目は今のまま'); assert.strictEqual(W.slot2LapCfg(SW, 0), SW);
    for (let lp = 0; lp <= 10; lp++) assert.deepStrictEqual(W.slot2LapCfg(SW, lp), R.lapCfg(S, lp), '周の数も同じ ' + lp);
    const L1 = R.lapCfg(S, 1); assert.ok(L1.hp.every((h, i) => h > S.hp[i]) && L1.chp > S.chp && L1.rw.t.every((x, i) => x > S.rw.t[i]), '二周目は HP とごほうびが増える');
    for (let lp = 0; lp <= R.LAP_MAX; lp++) for (let s = 0; s <= R.STAGE_TOP; s++) for (const lv of [-1, 1, 3]) {
      const E = R.gearFx({ s, w: lv, a: lv, c: lv }), x = R.rtpGear(R.lapCfg(S, lp), E), y = W.slot2RtpGear(W.slot2LapCfg(SW, lp), E);
      assert.ok(x.rtp >= 0.95 && x.rtp <= 0.98, `${lp} 周 編 ${s} +${lv}：払い戻し ${x.rtp}`); assert.ok(Math.abs(y.rtp - x.rtp) < 1e-9, '受け口の式も同じ');
    }
    assert.ok(R.rtpGear(L1, R.gearFx(R.GEAR0)).win[0] < R.rtp(S).win[0], '二周目は倒しにくい');
    { const a = lcg(8), b = lcg(8), gr = lcg(4); let sa = {}, sb = {}, lp = 1, E = R.gearFx(R.GEAR0);
      for (let i = 0; i < 30000; i++) { if (i % 1500 === 0) { lp = Math.floor(gr() * 6); const lv = () => Math.floor(gr() * 5) - 1; E = R.gearFx({ s: Math.floor(gr() * 6), w: lv(), a: lv(), c: lv() }); } const x = R.spin(R.lapCfg(S, lp), sa, 1 + (i % 3), a, E), y = W.slot2Spin(W.slot2LapCfg(SW, lp), sb, 1 + (i % 3), b, E); assert.deepStrictEqual(y, x, '同じ乱数・同じ周なら同じ結果'); sa = x.st; sb = y.st; } }
    { const E = R.gearFx({ s: 5, w: 3, a: 3, c: 3 }), L = R.lapCfg(S, 2), rnd = lcg(55); let st = {}, inn = 0, out = 0, hosi = 0;
      for (let i = 0; i < 600000; i++) { const was = st.md || 'n', x = R.spin(L, st, 3, rnd, E); if (was === 'n') { inn += x.bet; out += x.win + (x.free ? x.bet : 0); } else out += x.win; if (x.ev.drop && x.ev.drop.hosi) hosi++; st = x.st; }
      const v = out / inn; assert.ok(v >= 0.91 && v <= 1.02, `二周目・真章の装備で 60 万回：払い戻し ${v.toFixed(4)}（ラッシュが長くぶれが大きいので幅は広め。ぴったりの数は上の式で確かめる）`); assert.ok(hosi > 0, '星のかけらが落ちる'); }
    { const rnd = lcg(9); let st = {}; for (let i = 0; i < 200000; i++) { const x = R.spin(S, st, 3, rnd, R.gearFx({ s: 4, w: 3, a: 3, c: 3 })); assert.ok(!(x.ev.drop && x.ev.drop.hosi), '一周目は星のかけらが落ちない'); st = x.st; } }
    assert.deepStrictEqual(R.gearCost(5, -1), { hosi: 2, niji: 2 }); assert.deepStrictEqual(R.gearCost(5, 2), { hosi: 5, niji: 5 }); assert.strictEqual(R.gearCost(5, 3), null);
    for (let s = 0; s <= 5; s++) for (let lv = -1; lv <= 3; lv++) assert.deepStrictEqual(W.slot2GearCost(s, lv), R.gearCost(s, lv));
    const top = { s: 4, w: 3, a: 3, c: 3 }; assert.ok(!R.canNext(top) && !R.canNext(top, 0) && R.canNext(top, 1) && !R.canNext({ s: 5, w: 3, a: 3, c: 3 }, 1), '真章は二周目から・その先はない');
    assert.deepStrictEqual(R.normGear({ s: 5, w: 1, a: 1, c: 1 }), W.slot2NormGear({ s: 5, w: 1, a: 1, c: 1 })); assert.strictEqual(R.normGear({ s: 6 }).s, 0);
    const all = Object.fromEntries(R.MON_KEYS.map((k) => [k, 1])); assert.ok(R.canLap(0, all, {}) && !R.canLap(1, all, {}) && R.canLap(1, {}, all) && !R.canLap(R.LAP_MAX, {}, all), '図鑑がそろったら次の周');
    assert.strictEqual(R.normLap(undefined), 0, '古いセーブは一周目'); assert.strictEqual(R.LAP_HUE(0), 0); assert.ok(R.LAP_HUE(1) > 0, '二周目は色違い');
  });

  at('秘境ハンター 二周目：受け口（管理者だけ・図鑑がそろってから・装備とメダルはそのまま・その周の図鑑・称号・古いセーブ）', async () => {
    const W = await imp('tools/webhook/worker.mjs');
    W._resetSiteConfig(); W._resetSiteFiles();
    const config = JSON.parse(read('data/config.json'));
    const store = new Map();
    const kv = { get: async (k) => (store.has(k) ? store.get(k) : null), put: async (k, v) => { store.set(k, v); }, delete: async (k) => { store.delete(k); }, list: async ({ prefix }) => ({ keys: [...store.keys()].filter((k) => k.startsWith(prefix)).map((name) => ({ name })), list_complete: true }) };
    const cfg = { ...config, coin: { ...(config.coin || {}), on: true }, slot2: { on: true } };
    const life = { bob: { level: 3, slots: 8, coin: 1000, inv: [] }, amy: { level: 3, slots: 8, coin: 500, inv: [] } };
    const realFetch = globalThis.fetch;
    globalThis.fetch = async (url) => { const u = String(url); if (u.endsWith('/data/config.json')) return new Response(JSON.stringify(cfg), { status: 200 }); if (u.endsWith('/data/life.json')) return new Response(JSON.stringify(life), { status: 200 }); return new Response('{}', { status: 404 }); };
    try {
      let seq = []; const env = { TOWN_KV: kv, DM_QUEUE_TOKEN: 'q'.repeat(24), SITE_ORIGIN: 'https://isle.example', META_APP_SECRET: 's'.repeat(16), _rnd: () => (seq.length ? seq.shift() : 0.99) };
      store.set('staff:bob', JSON.stringify({ v: 'bob' }));
      const tb = await W.issueMe(env, 'bob', Date.parse('2026-12-20T03:00:00Z')), ta = await W.issueMe(env, 'amy', Date.parse('2026-12-20T03:00:00Z'));
      let now = Date.parse('2026-12-20T04:00:00Z');
      const call = (tok, body) => W.playApi(new Request('https://w.example/play/coin', { method: 'POST', headers: { Authorization: 'Bearer ' + tok, 'Content-Type': 'application/json' }, body: JSON.stringify(body) }), env, now).then(async (r) => ({ status: r.status, j: await r.json() }));
      const R0 = W.SLOT2_DEF.pr, ar = (k) => { let a = 0; for (const x of ['rpl', 'hone', 'kiba', 'uro', 'kou', 'big']) { if (x === k) return (a + 1) / 65536; a += R0[x]; } };
      const all = Object.fromEntries(W.SLOT2_MON.map(([k]) => [k, 1])), save = (v, s2) => store.set('mt:' + v, JSON.stringify({ m: 50, s2 }));
      // 古いセーブ（lp がない）＝一周目。図鑑がそろう前は進めない
      save('bob', { st: { md: 'n' }, mat: { niji: 9 }, zk: { zombie: 1 }, ti: [], gear: { s: 4, w: 3, a: 3, c: 3 } });
      { const h = await call(tb, { t: 'slot2', act: 'hi' }); assert.strictEqual(h.status, 200); assert.strictEqual(h.j.slot2.lp, undefined, '一周目は lp を出さない'); }
      assert.strictEqual((await call(tb, { t: 'slot2', act: 'lap' })).status, 400, '図鑑がそろう前は進めない');
      assert.strictEqual((await call(tb, { t: 'slot2', act: 'next' })).status, 400, '一周目は最終章で終わり');
      // 図鑑がそろった：二周目へ。装備・メダル・素材・図鑑はそのまま
      save('bob', { st: { md: 'n' }, mat: { niji: 9 }, zk: all, ti: ['t_zukan'], gear: { s: 4, w: 3, a: 3, c: 3 } });
      const l = await call(tb, { t: 'slot2', act: 'lap' }); assert.strictEqual(l.status, 200); assert.strictEqual(l.j.slot2.lp, 1); assert.deepStrictEqual(l.j.slot2.lz, {});
      assert.strictEqual(l.j.slot2.medals, 50); assert.deepStrictEqual(l.j.slot2.gear, { s: 4, w: 3, a: 3, c: 3 }); assert.deepStrictEqual(l.j.slot2.mat, { niji: 9 }); assert.deepStrictEqual(l.j.slot2.zk, all);
      assert.strictEqual(JSON.parse(store.get('mt:bob')).s2.lp, 1);
      assert.strictEqual((await call(tb, { t: 'slot2', act: 'lap' })).status, 400, '二周目の図鑑がそろうまで次へ進めない');
      // 真章（星）へ進める
      const nx = await call(tb, { t: 'slot2', act: 'next' }); assert.strictEqual(nx.status, 200); assert.deepStrictEqual(nx.j.slot2.gear, { s: 5, w: -1, a: -1, c: -1 });
      assert.strictEqual((await call(tb, { t: 'slot2', act: 'forge', slot: 'w' })).status, 400, '星のかけらが足りない');
      // 二周目の図鑑：最後の 1 体を倒すとそろう（称号）。星のかけらが落ちる
      { const w = JSON.parse(store.get('mt:bob')); w.s2.gear = { s: 4, w: -1, a: -1, c: -1 }; w.s2.lz = { ...all }; delete w.s2.lz.r_angel; w.s2.st = { md: 'r', b: 1, rp: 0, mon: 'r_angel', t: 2, hp: 1, mh: 18, lf: 3, ml: 7, g: 0, k: 3 }; store.set('mt:bob', JSON.stringify(w)); }
      now += 2000; seq = [ar('hone'), 0.99, 0.9, 0.1, 0.1]; const z = await call(tb, { t: 'slot2', bet: 1 });
      assert.strictEqual(z.j.slot2.ev.kill, 'r_angel'); assert.deepStrictEqual(z.j.slot2.ev.drop, { hosi: 1 }, '二周目は星のかけら'); assert.strictEqual(z.j.slot2.ev.lapz, 1); assert.ok(z.j.slot2.ti.includes('t_lap'));
      assert.strictEqual(z.j.slot2.lz.r_angel, 1); assert.strictEqual(z.j.slot2.st.mh, W.slot2LapCfg(W.slot2Cfg(cfg.slot2), 1).hp[z.j.slot2.st.t], '次の相手は二周目の HP');
      assert.ok(z.j.slot2.st.mh > W.SLOT2_DEF.hp[z.j.slot2.st.t], '相手が強い');
      // 管理者でない人：二周目へ進めない。周があっても一周目のまま。一周目のセーブには lp を書かない
      assert.strictEqual((await call(ta, { t: 'slot2', act: 'lap' })).status, 403, '管理者だけ');
      save('amy', { st: { md: 'n' }, mat: {}, zk: all, ti: [], gear: { s: 4, w: 3, a: 3, c: 3 }, lp: 1 });
      { const h = await call(ta, { t: 'slot2', act: 'hi' }); assert.strictEqual(h.j.slot2.lp, undefined, 'ほかの人は一周目のまま'); }
      assert.strictEqual((await call(ta, { t: 'slot2', act: 'next' })).status, 400, 'ほかの人は真章へ進めない');
      save('amy', { st: { md: 'n' }, mat: {}, zk: {}, ti: [], gear: {} });
      now += 2000; seq = [0.99]; assert.strictEqual((await call(ta, { t: 'slot2', bet: 1 })).status, 200);
      { const s2 = JSON.parse(store.get('mt:amy')).s2; assert.ok(!('lp' in s2) && !('lz' in s2), '一周目の人のセーブの形は今までと同じ'); }
    } finally { globalThis.fetch = realFetch; }
  });

  t('秘境ハンター 二周目の画面：管理者だけ・何周目か・色違いと「真」・切りかえとカットイン', () => {
    const g = read('js/slot2/game.js'), a = read('js/slot2/app.js'), l = read('js/slot2/lcd3d.js');
    assert.ok(/staff: !!\(who\.me && who\.me\.staff\)/.test(a) && /const staff = !live \|\| !!opts\.staff/.test(g) && /let lp = staff \?/.test(g), '二周目は管理者（W.me.staff）だけ。ほかの人は一周目');
    assert.ok(/t: 'slot2', act: 'lap'/.test(g) && /data-lap/.test(g) && /R\.canLap\(lp, zk, lz\)/.test(g), '図鑑から次の周へ');
    assert.ok(/<span class="h2-lap"><\/span>/.test(g) && /\.h2-lap\{[^}]*white-space:nowrap/.test(g) && /R\.LAP_NAME\[lp\]/.test(g), '何周目かを看板に出す（1 行）');
    assert.ok(/em class="lp">真</.test(g) && /'真・'/.test(g), '名前に「真」');
    assert.ok(/function lapTint\(/.test(l) && /setLap:/.test(l) && /LAP_HUE/.test(l) && /lapTint\(u\)/.test(l), '液晶の相手は色違い');
    assert.ok(/async function lapIn\(/.test(g) && /await wipe\('door'\); if \(stage\) \{ stage\.setLap\(lp\)/.test(g), '扉で液晶を隠してから周をかえる');
    assert.ok(!/torch: true|magic|魔法陣/.test(g + l), '松明・魔法陣はなし');
  });

  t('秘境ハンター：演出（12/21「エフェクトとアニメーションがまだまだ」）：待機の呼吸・攻撃の合図とため・崩れ落ちと光の粒・溜めの粒・一瞬の光は強さで段階・リールの弾みと光る図柄・レバーの手ごたえ', () => {
    const g = read('js/slot2/game.js'), l = read('js/slot2/lcd3d.js');
    assert.ok(/u\.sc0 = model\.scale\.clone\(\)/.test(l) && /M\.mode === 'idle'/.test(l) && /const hb = H\.mode === 'idle'/.test(l), '相手と村人は待機で呼吸する（止まった絵にしない）');
    assert.ok(/pop\('!'/.test(l) && /\.h2-pop\.warn\{[^}]*\}/.test(g) && /u\.sq = 0\.14/.test(l), '相手の攻撃は合図 → ため → 突進');
    assert.ok(/function motes\(/.test(l) && /u\.sq = ease\(k\)/.test(l) && !/u\.y = -0\.[1-9]/.test(l), '倒れる時は崩れ落ちて光の粒が昇る（床の下へ沈めない）');
    assert.ok(/function gather\(/.test(l) && /impact\(huge \? 3 : kill \? 2 : crit \? 1 : 0\)/.test(l), '会心・とどめの溜めと、一瞬の光の段階');
    assert.ok(/Math\.sin\(L\.bounce \* Math\.PI \* 2\) \* L\.bounce/.test(g) && /R\.symAt\(r, RL\[r\]\.stop, L\[r\]\)/.test(g) && /レバーが底に当たる手ごたえ/.test(g), 'リールの弾み・そろった図柄の光・レバー');
    assert.ok(!/秘境ハンター[^']*'[^']*島ハンター/.test(g) && !/島ハンター/.test(g + l + read('js/play/main.js') + read('slot2.html')), '名前は秘境ハンター（12/21）');
  });

  t('秘境ハンター：管理者だけ（config.slot2.on は false）・遊ぶのタイルから slot2.html・村人は本人・モンスターはダンジョンの物・絵はドット・まねしない', async () => {
    const cfgTxt = read('data/config.json');
    assert.ok(/"slot2": \{ "on": true, "note": "/.test(cfgTxt), 'みんなに公開');
    const m = read('js/play/main.js');
    assert.ok(/const slot2On = !guest && \(bagStaff \|\| !!\(config\.slot2 && config\.slot2\.on\)\)/.test(m) && /\['slot2', 'swords', '秘境ハンター'\]/.test(m) && !/\.\.\.\(slot2On \? \['slot2'\]/.test(m) && /if \(k === 'slot2'\) \{ location\.assign\('slot2'\); return; \}/.test(m), '遊ぶの一覧ではなくゲーセンの台の一覧に出す（12/20）');
    const h = read('slot2.html'); assert.ok(/<script src="js\/loginwall\.js"><\/script>/.test(h) && /js\/slot2\/app\.js/.test(h) && /viewport-fit=cover/.test(h) && /importmap/.test(h));
    const a = read('js/slot2/app.js'); assert.ok(/W\.me\.staff/.test(a) && /config\.slot2/.test(a) && /showLocked/.test(a) && /t: 'slot2', act: 'hi'/.test(a) && /skinSrc\(v\)/.test(a), '本人の村人の見た目');
    const g = read('js/slot2/game.js'), l = read('js/slot2/lcd3d.js');
    assert.ok(/t: 'slot2', bet: b/.test(g) && /act: 'buy'/.test(g) && /act: 'forge'/.test(g) && /act: 'next'/.test(g) && /R\.stopAt\(/.test(g) && !/localStorage/.test(g), '当たり・戦い・素材は受け口');
    assert.ok(/imageSmoothingEnabled = false/.test(g) && /image-rendering:pixelated/.test(g) && /function bevel/.test(g), '図柄は立体感のあるドット絵');
    assert.ok(/height:100dvh/.test(g) && /white-space:nowrap/.test(g), 'スマホは高さいっぱい・文字は 1 行');
    for (const w of ['狩猟開始', '討伐成功', '連続狩猟', '強敵乱入']) assert.ok(g.includes(`'${w}'`), '4 文字の突入：' + w);
    assert.ok(/class="st q4"/.test(g) && /rotateY/.test(g) && /perspective/.test(g), '4 文字は左上・右上・左下・右下の順、奥行きあり');
    { const B = await imp('js/slot/brush.js'), g1 = read('js/slot/game.js'); for (const [w, id] of Object.entries(B.BRUSH_WORDS)) { assert.strictEqual([...w].length, 4); for (let i = 0; i < 4; i++) { const f = path.join(ROOT, 'images/slot/brush', `${id}_${i}.webp`); assert.ok(fs.existsSync(f) && fs.statSync(f).size < 20000, '毛筆の字の絵：' + w); } assert.ok(g.includes(`'${w}'`) || g1.includes(`'${w}'`), '使う言葉：' + w); }
      for (const s of [g, g1]) assert.ok(/brushWord\(tx\)/.test(s) && /brushBack\(\)/.test(s) && /BRUSH_CSS/.test(s), '両方の台で毛筆の字・集中線・火の粉'); assert.ok(!read('sw.js').includes('images/slot/brush'), '最初の読み込みに入れない'); }
    assert.ok(/<div class="sl-name"><b>秘境ハンター<\/b><\/div>/.test(g), '看板の左右の飾りはなし');
    { // オート（両方の台）：止まる条件・ボタン・受け口のエラー・装備は押さない
      const A = await imp('js/slot/auto.js'), g1 = read('js/slot/game.js'), as = read('js/slot/auto.js');
      assert.deepStrictEqual(A.autoNext({ on: true, medals: 3, bet: 3, left: 5 }), { go: true, why: '' });
      assert.strictEqual(A.autoNext({ on: true, medals: 2, bet: 3, left: 5 }).why, 'medal', 'メダルが BET に足りない');
      assert.strictEqual(A.autoNext({ on: true, medals: 0, bet: 3, left: 5, free: true }).go, true, 'リプレイはただ');
      assert.strictEqual(A.autoNext({ on: true, medals: 9, bet: 3, left: 0 }).why, 'limit', 'その日の回数の上限');
      assert.strictEqual(A.autoNext({ on: true, medals: 0, bet: 3, left: 0, hunt: true, counts: false }).go, true, '狩りの間はただ・日の数に数えない');
      assert.strictEqual(A.autoNext({ on: false, medals: 9, bet: 1, left: 9 }).why, 'off');
      assert.ok(/visibilitychange/.test(as) && /pagehide/.test(as) && /code === 'fast'/.test(as) && !/forge|'next'|act:/.test(as), '画面を離れたら止める・早すぎたら待つ・装備は押さない');
      for (const s of [g, g1]) assert.ok(/\$\{AUTO_BTN\}/.test(s) && /auto\.tick\(dt\)/.test(s) && /auto\.err\(e\)/.test(s) && /AUTO_CSS/.test(s) && /class="sl-snd sl-help"/.test(s), '両方の台にオート（？は上の帯へ）');
      assert.ok(/Date\.now\(\) > stairEnd/.test(g) && /!busy/.test(g) && /!chEl\.classList\.contains\('on'\)/.test(g) && /Date\.now\(\) > stairEnd/.test(g1), '演出・戦い・カットインの途中は待つ');
    }
    assert.ok(/function wipe\(/.test(g) && /async function chapter\(/.test(g) && /'slash'/.test(g) && /'door'/.test(g), '場面の切りかえと編のカットイン');
    assert.ok(/function hit\(/.test(l) && /function arc\(/.test(l) && /function sparks\(/.test(l) && /function flashAt\(/.test(l) && /stop = kill/.test(l) && /H\.tilt/.test(l) && /'追撃 '/.test(l), '攻撃は構え→踏みこみ→振り抜き→当たる（ヒットストップ・閃光・火花・破片・のけぞり）・追撃は 2 太刀め');
    assert.ok(/<div class="h2-door"/.test(g) && /\$\('\.sl-lcd'\)\.insertAdjacentHTML/.test(g) && /\.h2-door u\{/.test(g) && /h2DDust/.test(g) && /h2DLt/.test(g), '扉は液晶の中だけ・取っ手・ほこり・光が漏れて開く');
    assert.ok(/\.sl-fx \.w::before\{[^}]*filter:none/.test(read('js/slot/brush.js')), '演出の字の後ろはぼかさず、暗い帯で読ませる');
    assert.ok(!/torchL|TORCH|flames|sticks/.test(l) && /caveScene\([^)]*\{ torch: false \}\)/.test(l) && /caveScene\([^)]*\{ torch: false \}\)/.test(g) && /function setStage/.test(l) && /async function guard/.test(l), '松明はなし（12/20）・編の色・ガード');
    assert.ok(/TUN_SPAN/.test(l) && !/% 14\)/.test(l), 'トンネルは画面の外で次の周へ回る（見える所で飛ばない）');
    { // 場面の切りかえは液晶の中・まん中で液晶をすき間なく隠す（12/20「背景が急に変わる」）
      assert.ok(/<div class="h2-wipe"[^']*'\);/.test(g.split("$('.sl-lcd').insertAdjacentHTML")[1] || '') && !/<div class="sl-app">[\s\S]{0,400}h2-wipe/.test(g), '切りかえは液晶の中');
      assert.ok(/@keyframes h2Band\{0%\{transform:translateX\(-100%\)\}40%,60%\{transform:none\}/.test(g) && /@keyframes h2SlA\{0%\{[^}]*\}35%,55%\{transform:none\}/.test(g) && /sleep\(kind === 'slash' \? 360 : 400\)/.test(g), '隠れている間に場面をかえる');
    }
    { // モンスターは冒険と同じ大きさ（12/20「敵のサイズ、ちゃんとそのサイズに」）：ボスは 2 倍、枠に合わせて縮めない
      assert.ok(!/TIER_H/.test(l) && /monHeight\(look\)/.test(l) && /VIEW\.d/.test(l), '縮めない・大きい相手はカメラを引く');
      const st = read('js/dungeon/stage3d.js'), hs = /const HEIGHT = (\{[^}]*\})/.exec(st)[1], hl = /const HEIGHT = (\{[^}]*\})/.exec(l)[1];
      assert.strictEqual(hl, hs, '背の高さの表は冒険の舞台と同じ');
      assert.ok(/look\.big \? 2 : 1/.test(l) && /u\.sc = look\.big \? 2 : 1/.test(st), 'ボスは 2 倍（冒険と同じ）');
    }
    assert.ok(/function fly\(/.test(g) && /function setCombo\(/.test(g) && /class="h2-cmb"/.test(g) && /h2-bar/.test(l) && /floorRing/.test(l), '演出：素材・メダルが飛ぶ・連撃・ボスのとどめの黒い帯と衝撃');
    const hs = read('js/slot2/huntsnd.js');
    assert.ok(!/h2_roar[^;]*0\.(8|9)\d*\]?\s*\}/.test(g) && /t >= 2 \|\| f === 'pre'\) \{ loopStop\(\); hsfx\('h2_boss'/.test(g), 'ボスが出る時は低い「ボー」（遅い雄たけび・Pushun の B）を鳴らさない');
    for (const n of ['h2_slash', 'h2_hit', 'h2_hurt', 'h2_roar', 'h2_finish', 'h2_win', 'h2_drop', 'h2_trade', 'h2_boss']) { assert.ok(hs.includes(`'${n}'`) && g.includes(`hsfx('${n}'`), '戦いの音：' + n); const st = fs.statSync(path.join(ROOT, 'sounds', 'hunt', n + '.ogg')); assert.ok(st.size > 2000 && st.size < 40000, n + '.ogg は小さい ogg'); }
    assert.ok(/soundOn\(\)/.test(hs) && /huntUnlock\(\)/.test(g), '音を切っている時は鳴らさない・最初のタップで読む');
    assert.ok(/cutIn\(\)/.test(g) && /A_Air_Bass/.test(g) && /C_Shutter_Bass/.test(g) && /F01_LockOn/.test(g), '音は本人の素材');
    assert.ok(/from '\.\.\/mobs\.js'/.test(l) && /from '\.\.\/nightfoes\.js'/.test(l) && /from '\.\.\/dungeon\/bossmodels\.js'/.test(l) && /from '\.\.\/dungeon\/cavebg\.js'/.test(l), 'モンスターと洞窟は冒険と同じ模型');
    assert.ok(/async function attack/.test(l) && /async function hurt/.test(l) && /async function die/.test(l) && /async function escape/.test(l), '攻撃・被弾・とどめ・逃げる');
    const R = await imp('js/slot2/rules.js'), D = await imp('js/dungeon/rules.js');
    const want = { 0: ['ゾンビ', 'スケルトン', 'クモ', 'かげオオカミ'], 1: ['洞窟のぬし', '大王スライム', '毒沼の大蛇', '深淵のファラオ'], 2: ['業火の巨人', '氷獄の雪鬼', '七色の魔眼', '天翼の守護者'] };
    for (const [tier, names] of Object.entries(want)) assert.deepStrictEqual(R.MON.filter((x) => x[1] === +tier).map(([k]) => D.ENEMIES[k].name), names, '段ごとのモンスター');
    const gacha = JSON.parse(read('data/gacha.json'));
    assert.ok(!R.EXCH && !/F:|L:|kind: 'look'|kind: 'room'/.test(read('js/slot2/rules.js')), '着せ替え・インテリアとの交換はなし（装備はこの台の中だけ）'); void gacha;
    for (let s = 0; s <= 4; s++) { assert.ok(R.CHAPTER[s] && R.STAGE_NAME[s] && R.GEAR_NAME[s].w); assert.ok(D.ENEMIES[R.STAGE_FACE[s]], '編の強敵はダンジョンの物'); }
    for (const f of ['slot2.html', 'js/slot2/app.js', 'js/slot2/game.js', 'js/slot2/rules.js', 'js/slot2/lcd3d.js']) assert.ok(!/モンハン|モンスターハンター|マイクラ|マインクラフト|ジャグラー|北斗|ドラクエ|ポケモン/.test(read(f)), f + '：よその名前は使わない');
    for (const f of fs.readdirSync(path.join(ROOT, 'js', 'slot2'))) assert.ok(!/fullscreen|ads|banner|popup|track/i.test(f), 'ファイル名');
  });
};

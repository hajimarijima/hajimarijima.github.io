'use strict';
// テニス大会（土日のポイント制・/tennis/result と /tennis/lg）：本物の受け口と、メモリの中の D1（sqlite）で確かめる。
//   プレイヤーどうしのランダムだけ・2 人の結果が合った時だけ・同じ 2 人は 1 日 3 試合まで・時間外・短い試合・始まっていない試合・on でない間は管理者だけ・開催中はスタミナなし
const path = require('path');
const assert = require('assert');

module.exports = function tnLeagueTests({ at, ROOT }) {
  const imp = (f) => import(require('url').pathToFileURL(path.join(ROOT, f)).href);
  const J = (s) => Date.parse(s + '+09:00'); // 日本時間
  async function world(lg) {
    const { DatabaseSync } = require('node:sqlite'), W = await imp('tools/webhook/worker.mjs'), sq = new DatabaseSync(':memory:');
    W._resetPlayTable(); W._resetSiteConfig(); W._resetWriteCount(); W._resetTennisMem(); W._resetTnLeague();
    const st = (q, a = []) => ({ bind: (...x) => st(q, x), run: async () => ({ success: true, meta: { changes: Number(sq.prepare(q).run(...a).changes) } }), first: async () => sq.prepare(q).get(...a) || null, all: async () => ({ results: sq.prepare(q).all(...a) }) });
    const batch = async (L) => { sq.exec('BEGIN'); try { const o = []; for (const x of L) o.push(await x.run()); sq.exec('COMMIT'); return o; } catch (e) { sq.exec('ROLLBACK'); throw e; } };
    let q = Promise.resolve();
    const env = { PLAY_DB: { prepare: (s) => st(s), batch: (L) => (q = q.then(() => batch(L))) }, STORE_MODE: 'd1', SITE_ORIGIN: 'http://x.test' };
    const cfg = { tnLeague: { on: true, no: 1, days: ['2026-12-19', '2026-12-20'], from: '10:00', to: '22:00', test: { always: false }, ...lg } };
    const toks = {}, f0 = globalThis.fetch;
    const call = async (p, v, b, now) => {
      const t = v ? await (toks[v] = toks[v] || W.issueMe(env, v, now)) : null;
      globalThis.fetch = async (u) => { if (String(u).includes('config.json')) return new Response(JSON.stringify(cfg)); throw new Error('no net'); };
      try { const r = await W.tennisApi(new Request('http://x.test' + p, { method: 'POST', headers: { ...(t ? { Authorization: 'Bearer ' + t } : {}), 'Content-Type': 'application/json' }, body: JSON.stringify(b) }), env, now); return { s: r.status, j: await r.json() }; } finally { globalThis.fetch = f0; }
    };
    const kv = await W.kvOf(env, J('2026-12-19T00:00:00'));
    // 1 試合（a がホスト）。win：ホストから見た勝ち 0/1。kind：random/friend。dur：始まってから結果まで
    let n = 0;
    const match = async (a, b, t, { kind = 'random', win = 0, dur = 120e3, start = true, guest = true, res = true } = {}) => {
      n++; W._resetTennisMem(); // 待っている部屋の覚えを消す（前の試合の部屋に入らない）
      const mk = await call('/tennis/make', a, { mode: kind, seat: a + n }, t); assert.strictEqual(mk.s, 200, JSON.stringify(mk));
      const jn = kind === 'random' ? await call('/tennis/make', b, { mode: 'random', seat: b + n }, t + 10) : await call('/tennis/join', b, { code: mk.j.code, seat: b + n }, t + 10);
      assert.ok(jn.s === 200 && jn.j.side === 1 && jn.j.code === mk.j.code, 'ランダムで 2 人がつながる ' + JSON.stringify(jn));
      const c = mk.j.code, hb = { proto: 2, code: c, side: 0, tok: mk.j.tok }, gb = { proto: 2, code: c, side: 1, gv: jn.j.gv, tok: jn.j.tok };
      await call('/tennis/sync', null, { ...gb, seat: b + n, sdp: 'v=0o' }, t + 20);
      await call('/tennis/sync', null, { ...hb, seat: a + n, sdp: 'v=0a' }, t + 30);
      const s0 = start ? await call('/tennis/start', null, hb, t + 40) : null;
      if (!res) return { s0, code: c, hb, gb };
      const sc = win === 0 ? { w: 0, g: [3, 1], p: [0, 0] } : { w: 1, g: [1, 3], p: [0, 0] };
      const h = await call('/tennis/result', null, { ...hb, ...sc }, t + 40 + dur);
      const g = guest ? await call('/tennis/result', null, { ...gb, ...sc, rc: h.j.rc }, t + 41 + dur) : null;
      return { s0, h, g, code: c };
    };
    const pts = (s = 'main') => { try { return pts0(s); } catch (e) { if (/no such table/.test(e.message)) return {}; throw e; } }; // 1 試合も数えていない時は表がまだない
    const pts0 = (s) => Object.fromEntries(sq.prepare('SELECT v, p, n, w FROM tn_lg WHERE s = ? AND no = 1').all(s).map((x) => [x.v, [x.p, x.n, x.w]]));
    return { W, sq, env, cfg, call, kv, match, pts, staff: (v) => kv.put('staff:' + v, JSON.stringify({ villager: { key: v } })) };
  }
  const SAT = J('2026-12-19T12:00:00');

  at('テニス大会：時間の計算（土日の 10:00〜22:00・始まる前・土曜の夜・終わった後）', async () => {
    const W = await imp('tools/webhook/worker.mjs'), C = W.tnLgCfg({ tnLeague: { days: ['2026-12-20', '2026-12-19'] } });
    const ph = (s) => W.tnLgWin(C, J(s)).phase;
    assert.deepStrictEqual([ph('2026-12-18T23:00:00'), ph('2026-12-19T09:59:00'), ph('2026-12-19T10:00:00'), ph('2026-12-19T21:59:00'), ph('2026-12-19T22:00:00'), ph('2026-12-20T09:00:00'), ph('2026-12-20T15:00:00'), ph('2026-12-20T22:00:00'), ph('2026-12-21T01:00:00')],
      ['before', 'before', 'open', 'open', 'between', 'between', 'open', 'end', 'end']);
    assert.strictEqual(W.tnLgWin(W.tnLgCfg({}), SAT).phase, 'none', '日にちがなければ開かない');
    const D = W.tnLgCfg({ tnLeague: {} });
    assert.ok(D.on === false && D.from === '10:00' && D.to === '22:00' && D.win === 5 && D.lose === 2 && D.pairPerDay === 3, '書かなければ on は false・10:00〜22:00');
    assert.ok(W.tnLgPts(D, true, 1000, 1000) === 5 && W.tnLgPts(D, true, 1000, 1100) === 7 && W.tnLgPts(D, false, 1100, 1000) === 2, '勝ち 5・格上に勝つと +2・負け 2');
  });

  at('テニス大会：ホーム・遊ぶの入口の 1 行は開催中だけ（受け口の時間と同じ）・押すと大会の画面へ', async () => {
    const N = await imp('js/tnlgnote.js'), W = await imp('tools/webhook/worker.mjs');
    const lg = { on: true, days: ['2026-12-19', '2026-12-20'], from: '10:00', to: '22:00' }, C = W.tnLgCfg({ tnLeague: lg });
    for (const s of ['2026-12-18T23:00:00', '2026-12-19T09:59:00', '2026-12-19T10:00:00', '2026-12-19T21:59:00', '2026-12-19T22:00:00', '2026-12-20T15:00:00', '2026-12-20T22:00:00', '2026-12-21T12:00:00'])
      assert.strictEqual(N.tnLgOpen(lg, J(s)), W.tnLgWin(C, J(s)).phase === 'open', s);
    assert.strictEqual(N.tnLgOpen({ ...lg, on: false }, SAT), false, 'on でない間は出さない（管理者を表に出さない）');
    assert.strictEqual(N.TN_LG_URL, 'play?tab=tennis&tn=lg');
    const fs = require('fs'), main = fs.readFileSync(path.join(ROOT, 'js/play/main.js'), 'utf8'), game = fs.readFileSync(path.join(ROOT, 'js/tennis/game.js'), 'utf8'), idx = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
    assert.ok(/get\('tn'\) === 'lg'/.test(main) && /start === 'lg' && post && \(staff \|\| lg\) && !lgHide\) leagueScreen\(\)/.test(game) && /homeTnNote\(\)/.test(idx), 'ホームに 1 行・?tn=lg で大会の画面');
  });

  at('テニス大会：ランダムの試合だけ・2 人の結果が合った時だけ数える・順位表', async () => {
    const w = await world({});
    const m = await w.match('aaa', 'bbb', SAT);
    assert.ok(m.g.s === 200 && JSON.stringify(m.g.j.lg) === '[5,2]', '勝った人 5・負けた人 2 ' + JSON.stringify(m.g.j));
    assert.deepStrictEqual(w.pts(), { aaa: [5, 1, 1], bbb: [2, 1, 0] });
    assert.ok(!('lg' in m.h.j), 'ホストの送信（片方だけ）では数えない');
    const one = await w.match('ccc', 'ddd', SAT + 600e3, { guest: false });
    assert.ok(one.h.s === 200 && !w.pts().ccc, '片方だけの報告は数えない');
    const fr = await w.match('aaa', 'ccc', SAT + 1200e3, { kind: 'friend' });
    assert.ok(fr.g.s === 200 && !fr.g.j.lg && !w.pts().ccc, 'フレンドコードの試合は数えない');
    const ns = await w.match('ccc', 'ddd', SAT + 1800e3, { start: false });
    assert.ok(!ns.g.j.lg && !w.pts().ccc, '受け口が「始まった」を見ていない試合は数えない');
    const sh = await w.match('ccc', 'ddd', SAT + 2400e3, { dur: 30e3 });
    assert.ok(sh.h.j.error === 'short' && !w.pts().ccc, '1 分たたない試合は数えない');
    const lb = await w.call('/tennis/lg', 'ccc', {}, SAT + 3000e3);
    assert.ok(lb.s === 200 && lb.j.on && lb.j.open && lb.j.top.length === 2 && lb.j.top[0].k === 'aaa' && lb.j.top[0].p === 5 && lb.j.top[0].rk === 1 && lb.j.me === null, '順位表：上から・自分がいなければ me は null');
    w.W._resetTnLeague(); const la = await w.call('/tennis/lg', 'bbb', {}, SAT + 3001e3);
    assert.ok(la.j.me && la.j.me.rk === 2 && la.j.me.p === 2 && la.j.pt.win === 5, '自分の順位とポイント');
  });

  at('テニス大会：同じ 2 人は 1 日 3 試合まで・次の日はまた数える・格上に勝つと +2', async () => {
    const w = await world({});
    for (let i = 0; i < 4; i++) await w.match(i % 2 ? 'bbb' : 'aaa', i % 2 ? 'aaa' : 'bbb', SAT + i * 600e3);
    const p = w.pts(); assert.ok(p.aaa[1] === 3 && p.bbb[1] === 3, '4 試合目は数えない（ホストを入れかえても同じ 2 人）' + JSON.stringify(p));
    await w.match('aaa', 'bbb', J('2026-12-20T11:00:00'));
    assert.strictEqual(w.pts().aaa[1], 4, '次の日はまた数える');
    await w.kv.put('tnrank', JSON.stringify({ u: { ccc: [1000, 1, 0], ddd: [1200, 9, 9] }, pd: {}, done: [] }));
    const u = await w.match('ccc', 'ddd', J('2026-12-20T12:00:00'));
    assert.deepStrictEqual(u.g.j.lg, [7, 2], 'レートが 100 以上高い相手に勝つと 7');
  });

  at('テニス大会：時間外は数えない・開催中はスタミナを使わない', async () => {
    const w = await world({});
    await w.match('aaa', 'bbb', J('2026-12-19T22:00:00'));
    await w.match('aaa', 'bbb', J('2026-12-19T09:50:00'));
    assert.deepStrictEqual(w.pts(), {}, '22:00 から・10:00 まえは数えない');
    await w.kv.put('tnst', JSON.stringify({ d: '2026-12-19', n: 0, u: { aaa: [0, SAT], bbb: [0, SAT] }, r: {} }));
    const lo = await w.call('/tennis/lobby', 'aaa', {}, SAT + 1000);
    assert.ok(lo.j.free === true && lo.j.st === 0, '開催中はスタミナ 0 でも対戦できる印');
    const m = await w.match('aaa', 'bbb', SAT + 2000);
    assert.ok(m.s0.s === 200 && JSON.stringify(m.g.j.lg) === '[5,2]', 'スタミナ 0 でも開催中は始められる');
    const stt = JSON.parse(w.sq.prepare("SELECT v FROM play WHERE k = 'tnst'").get().v);
    assert.ok(stt.u.aaa[0] === 0 && stt.u.bbb[0] === 0, '開催中はスタミナを減らさない');
    await w.kv.put('tnst', JSON.stringify({ d: '2026-12-19', n: 0, u: { aaa: [0, J('2026-12-19T21:00:00')] }, r: {} }));
    const out = await w.call('/tennis/make', 'aaa', { mode: 'friend', seat: 'zz' }, J('2026-12-19T22:30:00'));
    assert.strictEqual(out.j.error, 'daily', '時間外はいつものスタミナ');
  });

  at('テニス大会：on が false の間は管理者だけ（別の記録）・みんなの順位表は見られない', async () => {
    const w = await world({ on: false, test: { always: true } });
    await w.staff('adm');
    const x = await w.call('/tennis/lg', 'aaa', {}, SAT);
    assert.strictEqual(x.s, 403, '管理者でない人は見られない');
    await w.match('aaa', 'bbb', SAT);
    assert.deepStrictEqual(w.pts('test'), {}, '管理者のいない試合は数えない');
    const m = await w.match('adm', 'bbb', J('2026-12-17T15:00:00'));
    assert.ok(JSON.stringify(m.g.j.lg) === '[5,2]' && w.pts('test').adm && !Object.keys(w.pts('main')).length, '管理者は時間外でも試せる・記録は test');
    const a = await w.call('/tennis/lg', 'adm', {}, J('2026-12-17T15:01:00'));
    assert.ok(a.s === 200 && a.j.on === false && a.j.open && a.j.top[0].k === 'adm', '管理者は順位表を見られる');
  });

  at('テニス大会：途中で抜けた人 −2（0 より下にしない）・残った人 不戦勝 +2・2 回目は数えない・あとの結果も数えない', async () => {
    const w = await world({}), ffOf = (c) => w.sq.prepare('SELECT ff FROM tn_lg_m WHERE code = ?').get(c);
    const D = w.W.tnLgCfg({ tnLeague: {} }); assert.ok(D.byeWin === 2 && D.byeLose === -2, '書かなければ 2 と −2');
    await w.match('aaa', 'bbb', SAT); // aaa 5・bbb 2
    const m = await w.match('aaa', 'bbb', SAT + 600e3, { res: false });
    assert.ok(m.s0.j.ok && m.s0.j.lg && m.s0.j.lg.win === 2 && m.s0.j.lg.lose === -2, '大会の試合は start が lg を返す ' + JSON.stringify(m.s0.j));
    const l = await w.call('/tennis/leave', null, m.hb, SAT + 610e3);
    assert.ok(l.j.ok && l.j.ff && l.j.ff.lose && l.j.ff.p === -2, '抜けた人に −2 ' + JSON.stringify(l.j));
    assert.deepStrictEqual(w.pts(), { aaa: [3, 2, 1], bbb: [4, 2, 1] }, '抜けた aaa は 5−2・残った bbb は 2+2（番狂わせなし）');
    assert.strictEqual(ffOf(m.code).ff, 0, '記録に抜けた側');
    const lo = await w.call('/tennis/lost', null, m.gb, SAT + 611e3);
    assert.ok(lo.j.ff && lo.j.ff.win === true && lo.j.ff.p === 2, '残った人は不戦勝 +2 を受け取る ' + JSON.stringify(lo.j));
    const again = await w.call('/tennis/leave', null, m.hb, SAT + 612e3), other = await w.call('/tennis/leave', null, m.gb, SAT + 613e3);
    assert.ok(!again.j.ff && !other.j.ff, '同じ人の 2 回目・相手があとから抜けても数えない');
    const sc = { w: 1, g: [1, 3], p: [0, 0] }, h = await w.call('/tennis/result', null, { ...m.hb, ...sc }, SAT + 700e3);
    assert.ok(h.j.why === 'ff' && !h.j.rc, 'あとから送った結果は数えない');
    assert.deepStrictEqual(w.pts(), { aaa: [3, 2, 1], bbb: [4, 2, 1] }, '点は 1 回だけ');
    const z = await w.match('ccc', 'ddd', SAT + 1200e3, { res: false });
    await w.call('/tennis/leave', null, z.gb, SAT + 1205e3);
    assert.deepStrictEqual([w.pts().ccc, w.pts().ddd], [[2, 1, 1], [0, 1, 0]], '0 点の人が抜けても 0（ゲストが抜けた・始まってすぐでも数える）');
  });

  at('テニス大会：ページを閉じた（sendBeacon の text/plain）も抜けた・始まる前・フレンド戦は数えない', async () => {
    const w = await world({});
    const m = await w.match('aaa', 'bbb', SAT, { res: false });
    const r = await w.W.tennisApi(new Request('http://x.test/tennis/leave', { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=UTF-8' }, body: JSON.stringify({ code: m.code, side: 1, tok: m.gb.tok, gv: m.gb.gv }) }), w.env, SAT + 30e3);
    assert.strictEqual(r.status, 200);
    assert.deepStrictEqual(w.pts(), { aaa: [2, 1, 1], bbb: [0, 1, 0] }, '閉じたゲストの負け');
    const ns = await w.match('ccc', 'ddd', SAT + 600e3, { res: false, start: false });
    const l0 = await w.call('/tennis/leave', null, ns.hb, SAT + 610e3);
    assert.ok(l0.j.ok && !l0.j.ff && !w.pts().ccc, '始まる前（start なし）のキャンセルは負けにしない');
    const mk = await w.call('/tennis/make', 'eee', { mode: 'random', seat: 'e1' }, SAT + 700e3);
    const l1 = await w.call('/tennis/leave', null, { code: mk.j.code, side: 0, tok: mk.j.tok }, SAT + 701e3);
    assert.ok(l1.j.ok && !l1.j.ff && !w.pts().eee, '相手を待っている間のキャンセルも負けにしない');
    const fr = await w.match('ccc', 'ddd', SAT + 1200e3, { res: false, kind: 'friend' });
    assert.ok(fr.s0.j.ok && !fr.s0.j.lg, 'フレンド戦は大会の試合ではない');
    const l2 = await w.call('/tennis/leave', null, fr.hb, SAT + 1210e3);
    assert.ok(!l2.j.ff && !w.pts().ccc, 'フレンド戦は今のまま');
  });

  at('テニス大会：切れたまま 60 秒もどらない人の負け・両方が切れたら数えない・切れたと言った人が閉じても負けにしない', async () => {
    const w = await world({});
    const m = await w.match('aaa', 'bbb', SAT, { res: false });
    const a = await w.call('/tennis/lost', null, m.hb, SAT + 30e3);
    assert.ok(a.j.ok && a.j.wait === 60e3, '1 回目は待つ ' + JSON.stringify(a.j));
    const b = await w.call('/tennis/lost', null, m.hb, SAT + 60e3);
    assert.ok(b.j.wait > 0 && !b.j.ff && !Object.keys(w.pts()).length, '60 秒たつまでは決めない');
    const bye = await w.call('/tennis/leave', null, m.hb, SAT + 61e3);
    assert.ok(!bye.j.ff, '切れたと言った人が閉じても負けにしない');
    const c = await w.call('/tennis/lost', null, m.hb, SAT + 91e3);
    assert.ok(c.j.end && !c.j.ff, '自分が閉じた後は決めない');
    const m2 = await w.match('aaa', 'bbb', SAT + 600e3, { res: false });
    await w.call('/tennis/lost', null, m2.gb, SAT + 630e3);
    const d = await w.call('/tennis/lost', null, m2.gb, SAT + 691e3);
    assert.ok(d.j.ff && d.j.ff.win && d.j.ff.p === 2, '相手から 60 秒何も来ない：残った人の不戦勝 ' + JSON.stringify(d.j));
    assert.deepStrictEqual(w.pts(), { aaa: [0, 1, 0], bbb: [2, 1, 1] }, '切れたホストの負け');
    const e = await w.call('/tennis/lost', null, m2.hb, SAT + 700e3);
    assert.ok(e.j.ff && e.j.ff.win === false && e.j.ff.p === -2, 'あとから戻った人には負けを返す（書かない）');
    const m3 = await w.match('ccc', 'ddd', SAT + 1200e3, { res: false });
    await w.call('/tennis/lost', null, m3.hb, SAT + 1230e3);
    const f = await w.call('/tennis/lost', null, m3.gb, SAT + 1231e3);
    assert.ok(f.j.end && f.j.both, '両方が切れたと言った');
    const g = await w.call('/tennis/lost', null, m3.hb, SAT + 1300e3);
    assert.ok(!g.j.ff && !w.pts().ccc && !w.pts().ddd, '両方が切れた（回線の問題）は記録しない');
    const no = await w.call('/tennis/lost', null, { ...m3.hb, tok: 'x'.repeat(32) }, SAT + 1301e3);
    assert.strictEqual(no.s, 410, '部屋の印（tok）が合わなければ断る');
  });

  at('テニス大会：画面は大会の試合だけ確かめる（−2・不戦勝 +2）・閉じた時は sendBeacon', async () => {
    const fs = require('fs'), game = fs.readFileSync(path.join(ROOT, 'js/tennis/game.js'), 'utf8'), net = fs.readFileSync(path.join(ROOT, 'js/tennis/net.js'), 'utf8'), main = fs.readFileSync(path.join(ROOT, 'js/play/main.js'), 'utf8');
    assert.ok(/大会の試合を抜けると \$\{sgn\(G\.lg\.lose\)\} 点になります。抜けますか？/.test(game) && /不戦勝 \$\{sgn\(p\)\}/.test(game), '確かめの 1 行・不戦勝の表示');
    assert.ok(/j\.lg && G\.online === T/.test(game) && /pagehide', \(\) => \{ if \(lgLive\(\)\) G\.lastL\.bye\(\)/.test(game), '受け口が lg を返した時だけ（古い受け口では今までどおり）');
    assert.ok(/post\.beacon\('\/tennis\/leave'/.test(net) && /sendBeacon\(base \+ p/.test(main), 'sendBeacon で /tennis/leave');
  });

  at('テニス大会：1〜3 位の称号（config の winners）・バッジの絵', async () => {
    const fs = require('fs'), TT = require(path.join(ROOT, 'tools/titles')), cfg = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/config.json'), 'utf8'));
    assert.ok(cfg.tnLeague && typeof cfg.tnLeague.on === 'boolean' && cfg.tnLeague.from === '10:00' && cfg.tnLeague.to === '22:00', '本番の config の on は true/false・10:00〜22:00');
    const L = cfg.titles.list.filter((t) => t.auto === 'tnLeague');
    assert.deepStrictEqual(L.map((t) => [t.id, t.name, t.rank]), [['tn_cup1_1', '第1回 テニス大会 1位', 1], ['tn_cup1_2', '第1回 テニス大会 2位', 2], ['tn_cup1_3', '第1回 テニス大会 3位', 3]]);
    for (const t of L) assert.ok(fs.existsSync(path.join(ROOT, t.img)), 'バッジの絵 ' + t.img);
    const vs = ['k1', 'k2', 'k3', 'k4'].map((key) => ({ key, display: key, joinedDay: 0 })), life = Object.fromEntries(vs.map((v) => [v.key, { diary: [] }]));
    const S = { config: { titles: { list: L }, tnLeague: { winners: {} } }, villagers: vs, life, history: [] };
    assert.strictEqual(TT.awardTitles(S, { day: 30, date: 'x' }).length, 0, '結果を書くまではおくらない');
    S.config.tnLeague.winners = { 1: ['k2', 'k1', 'k4'] };
    const got = TT.awardTitles(S, { day: 31, date: 'x' }).map((o) => [o.v.key, o.title.id]);
    assert.deepStrictEqual(got, [['k2', 'tn_cup1_1'], ['k1', 'tn_cup1_2'], ['k4', 'tn_cup1_3']]);
    assert.strictEqual(TT.awardTitles(S, { day: 32, date: 'x' }).length, 0, '1 回だけ');
  });

  at('村長の投票・テニス大会の入口を一旦なくす（12/27 本人）：hide の間は管理者にも出さない。村長の名前の印と大会の称号は残る', async () => {
    const read = (f) => require('fs').readFileSync(require('path').join(ROOT, f), 'utf8'), N = await imp('js/tnlgnote.js'), cfg = JSON.parse(read('data/config.json')), sat = Date.parse('2026-12-19T12:00:00+09:00'), lg = { on: true, days: ['2026-12-19'], from: '10:00', to: '22:00' };
    assert.ok(N.tnLgOpen(lg, sat) && !N.tnLgOpen({ ...lg, hide: true }, sat), '入口の 1 行');
    const m = read('js/play/main.js'), g = read('js/tennis/game.js');
    assert.ok(/\(!!mayorV\.on \|\| bagStaff\) && !mayorV\.hide/.test(m) && /lgHide: !!\(W\.config && W\.config\.tnLeague && W\.config\.tnLeague\.hide\)/.test(m) && /\(staff \|\| lg\) && !lgHide \? '/.test(g) && /\(staff \|\| lg\) && !lgHide\) leagueScreen/.test(g));
    assert.ok(cfg.mayorVote.winner && cfg.tnLeague.winners['1'].length === 3, '村長・1〜3 位は残す');
  });
};

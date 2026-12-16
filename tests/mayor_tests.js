'use strict';
// 村長の投票（/play/mayor）：本物の受け口と、メモリの中の D1（sqlite）で確かめる。1 人 1 票・入れ直し・期間外・候補にない人・管理者だけ・票数を返さない
const fs = require('fs');
const path = require('path');
const assert = require('assert');

module.exports = function mayorTests({ t, at, ROOT }) {
  const imp = (f) => import(require('url').pathToFileURL(path.join(ROOT, f)).href);
  const J = (s) => Date.parse(s + '+09:00'); // 日本時間
  const CANDS = ['cand1', 'cand2', 'cand3'];
  async function world(on, extra = {}) {
    const { DatabaseSync } = require('node:sqlite'), W = await imp('tools/webhook/worker.mjs'), sq = new DatabaseSync(':memory:');
    W._resetPlayTable(); W._resetMayorTable(); W._resetSiteConfig(); W._resetWriteCount();
    const st = (q, a = []) => ({ bind: (...x) => st(q, x), run: async () => ({ success: true, meta: { changes: Number(sq.prepare(q).run(...a).changes) } }), first: async () => sq.prepare(q).get(...a) || null, all: async () => ({ results: sq.prepare(q).all(...a) }) });
    const env = { PLAY_DB: { prepare: (s) => st(s), batch: async (L) => { const o = []; for (const x of L) o.push(await x.run()); return o; } }, DM_QUEUE_TOKEN: 'q'.repeat(24), SITE_ORIGIN: 'http://x.test' };
    const cfg = { play: {}, mayorVote: { on, from: '2026-12-16', to: '2026-12-22', cands: CANDS, winner: '', ...extra } };
    const tok = {}, f0 = globalThis.fetch; let deep = 0;
    const call = async (v, now, body, method) => {
      const tk = await (tok[v] = tok[v] || W.issueMe(env, v)); deep++;
      globalThis.fetch = async (u) => { if (String(u).includes('config.json')) return new Response(JSON.stringify(cfg)); throw new Error('no net'); };
      try { const r = await W.playApi(new Request('http://x.test/play/mayor', { method: method || (body ? 'POST' : 'GET'), headers: { Authorization: 'Bearer ' + tk }, body: body ? JSON.stringify(body) : undefined }), env, now); return { s: r.status, ...(await r.json()) }; } finally { if (!--deep) globalThis.fetch = f0; }
    };
    const pub = async (now) => { // ログインしていない人の GET /play/mayor/pledges
      globalThis.fetch = async (u) => { if (String(u).includes('config.json')) return new Response(JSON.stringify(cfg)); throw new Error('no net'); };
      try { const r = await W.playApi(new Request('http://x.test/play/mayor/pledges'), env, now); return { s: r.status, cc: r.headers.get('Cache-Control'), ...(await r.json()) }; } finally { globalThis.fetch = f0; }
    };
    return { W, sq, env, cfg, call, pub, staff: (v) => sq.prepare('INSERT OR REPLACE INTO play (k, v, at) VALUES (?, ?, 0)').run('staff:' + v, '{"villager":{}}') };
  }
  const IN = J('2026-12-18T12:00:00');

  at('村長の投票：1 人 1 票（同時に何回送っても 1 行）・期間中は入れ直せる・票数も、だれがだれに入れたかも返さない', async () => {
    const w = await world(true);
    const L = await Promise.all([0, 1, 2, 3].map(() => w.call('aaa', IN, { c: 'cand1' })));
    assert.ok(L.every((r) => r.s === 200 && r.mine === 'cand1' && r.open), JSON.stringify(L[0]));
    await w.call('bbb', IN, { c: 'cand1' });
    assert.strictEqual(w.sq.prepare('SELECT COUNT(*) AS n FROM mayor_vote').get().n, 2, '村人 1 人につき 1 行');
    const r = await w.call('aaa', IN + 3600e3, { c: 'cand2' }); assert.strictEqual(r.mine, 'cand2', '入れ直し');
    assert.deepStrictEqual(w.sq.prepare("SELECT v, c FROM mayor_vote WHERE s = 'main:2026-12-16' ORDER BY v").all().map((x) => [x.v, x.c]), [['aaa', 'cand2'], ['bbb', 'cand1']]);
    const g = await w.call('ccc', IN);
    assert.strictEqual(g.mine, null);
    assert.deepStrictEqual(Object.keys(g).filter((k) => k !== 's').sort(), ['cands', 'from', 'mine', 'open', 'pledges', 'test', 'to', 'winner'], '票数・順位・ほかの人の票は返さない');
    assert.ok(!/aaa|bbb|"n"|count|votes/.test(JSON.stringify(g)), 'ほかの人のことは出ない');
  });

  at('村長の投票：期間（日本時間の from 0:00〜to 23:59）の外・候補にない人・変な値は断る', async () => {
    const w = await world(true);
    const a = await w.call('aaa', J('2026-12-15T23:59:59'), { c: 'cand1' }); assert.ok(a.s === 409 && a.error === 'closed' && a.soon && !a.open);
    assert.strictEqual((await w.call('aaa', J('2026-12-16T00:00:00'), { c: 'cand1' })).s, 200, '始まりの 0 時から');
    assert.strictEqual((await w.call('aaa', J('2026-12-22T23:59:59'), { c: 'cand3' })).s, 200, '終わりの日の 23:59 まで');
    const z = await w.call('aaa', J('2026-12-23T00:00:00'), { c: 'cand1' }); assert.ok(z.s === 409 && !z.soon && z.mine === 'cand3', '終わったあとは入れ直せない');
    for (const c of ['nobody', '', null, 5, ['cand1'], { c: 'cand1' }]) assert.strictEqual((await w.call('bbb', IN, { c })).s, 400, '候補にない：' + JSON.stringify(c));
    assert.strictEqual(w.sq.prepare("SELECT COUNT(*) AS n FROM mayor_vote WHERE v = 'bbb'").get().n, 0);
    assert.strictEqual((await w.call('bbb', IN, null, 'PUT')).s, 405);
  });

  at('村長の投票：みんなに出す前は管理者だけ（ためしの記録は本番と別・期間に関係なく試せる）・ログインしていない人は 401・当選者を返す', async () => {
    const w = await world(false); await w.call('aaa', IN); w.staff('adm');
    assert.strictEqual((await w.call('aaa', IN)).s, 403); assert.strictEqual((await w.call('aaa', IN, { c: 'cand1' })).s, 403);
    const r = await w.call('adm', J('2026-12-15T10:00:00'), { c: 'cand2' }); assert.ok(r.s === 200 && r.test && r.open && r.mine === 'cand2', JSON.stringify(r));
    w.cfg.mayorVote.on = true; w.W._resetSiteConfig();
    const m = await w.call('adm', IN); assert.ok(!m.test && m.mine === null, '本番はためしの票を数えない');
    const W = w.W, no = await W.playApi(new Request('http://x.test/play/mayor', { method: 'POST', body: '{"c":"cand1"}' }), w.env, IN); assert.strictEqual(no.status, 401);
    w.cfg.mayorVote.winner = 'cand3'; w.W._resetSiteConfig(); assert.strictEqual((await w.call('aaa', IN)).winner, 'cand3');
    assert.deepStrictEqual(W.mayorCfg({ mayorVote: { cands: ['a', 'a', 'b c', 7], from: 'x', winner: '' } }), { on: false, from: '', to: '', cands: ['a'], winner: null });
  });

  at('村長の意気込み：立候補者本人だけ・期間中だけ・1 行 40 字まで・空で消す・票とは別', async () => {
    const w = await world(true);
    const a = await w.call('cand1', IN, { pledge: '  島をもっと楽しく！  ' });
    assert.ok(a.s === 200 && a.self === 'cand1' && a.pledges.cand1 === '島をもっと楽しく！' && a.mine === null, JSON.stringify(a));
    assert.strictEqual(w.sq.prepare('SELECT COUNT(*) AS n FROM mayor_vote').get().n, 0, '意気込みは票にならない');
    const g = await w.call('aaa', IN); assert.deepStrictEqual(g.pledges, { cand1: '島をもっと楽しく！' }, 'みんなが読める'); assert.ok(!g.self && !g.staff);
    assert.strictEqual((await w.call('aaa', IN, { pledge: 'x' })).s, 400, '候補でない人は書けない');
    assert.strictEqual((await w.call('aaa', IN, { pledge: 'x', c: 'cand1' })).s, 403, 'ほかの人の分は書けない');
    assert.strictEqual((await w.call('cand2', IN, { pledge: 'x', c: 'cand1' })).s, 403, '候補どうしでも書けない');
    assert.strictEqual((await w.call('cand1', IN, { pledge: 'あ'.repeat(41) })).error, 'too long');
    assert.strictEqual((await w.call('cand1', IN, { pledge: '😀'.repeat(40) })).s, 200, '40 字（絵文字も 1 字）まで');
    for (const p of ['一行目\n二行目', 'a\rb', 'tab\tx', 5, null, ['x']]) assert.strictEqual((await w.call('cand1', IN, { pledge: p })).s, 400, '変な値：' + JSON.stringify(p));
    assert.strictEqual(w.sq.prepare("SELECT t FROM mayor_pledge WHERE c = 'cand1'").get().t, '😀'.repeat(40));
    const z = await w.call('cand1', J('2026-12-23T00:00:00'), { pledge: '終わったあと' }); assert.ok(z.s === 409 && z.error === 'closed', '期間の外は書けない');
    const d = await w.call('cand1', IN, { pledge: '   ' }); assert.ok(d.s === 200 && !('cand1' in d.pledges), '空で消す');
    assert.strictEqual(w.sq.prepare('SELECT COUNT(*) AS n FROM mayor_pledge').get().n, 0);
    const v = await w.call('cand1', IN, { c: 'cand2' }); assert.ok(v.s === 200 && v.mine === 'cand2', '候補も今までどおり投票できる');
  });

  at('村長の意気込み：管理者はどの候補のも書きかえ・消せる（期間外も）・config の pledges を優先・ログインしていない人も読める（票は出さない）', async () => {
    const w = await world(true); await w.call('aaa', IN); w.staff('adm');
    await w.call('cand1', IN, { pledge: 'よくない言葉' }); await w.call('cand2', IN, { pledge: 'がんばります' }); await w.call('aaa', IN, { c: 'cand2' });
    const s = await w.call('adm', J('2026-12-24T10:00:00'), { pledge: '', c: 'cand1' }); assert.ok(s.s === 200 && s.staff && !('cand1' in s.pledges), '管理者が消す');
    const s2 = await w.call('adm', IN, { pledge: '書きかえました', c: 'cand2' }); assert.strictEqual(s2.pledges.cand2, '書きかえました');
    assert.strictEqual(w.sq.prepare("SELECT by FROM mayor_pledge WHERE c = 'cand2'").get().by, 'adm', 'だれが書いたか残す');
    assert.strictEqual((await w.call('adm', IN, { pledge: 'x', c: 'nobody' })).s, 400);
    w.cfg.mayorVote.pledges = { cand2: '', cand3: ' 設定の意気込み ', nobody: 'x' }; w.W._resetSiteConfig();
    const g = await w.call('aaa', IN); assert.deepStrictEqual(g.pledges, { cand3: '設定の意気込み' }, 'config が優先（空なら出さない・候補でない人は出さない）');
    const p = await w.pub(IN);
    assert.ok(p.s === 200 && /max-age=60/.test(p.cc) && p.open && p.from === '2026-12-16', JSON.stringify(p));
    assert.deepStrictEqual(Object.keys(p).filter((k) => !['s', 'cc'].includes(k)).sort(), ['cands', 'from', 'open', 'pledges', 'to', 'winner'], '票・自分のことは返さない');
    assert.deepStrictEqual(p.pledges, { cand3: '設定の意気込み' });
    w.cfg.mayorVote.on = false; w.W._resetSiteConfig(); assert.strictEqual((await w.pub(IN)).s, 404, 'みんなに出す前は読めない');
  });

  t('村長の投票：config の立候補者はみんな村人・遊ぶのタイルは管理者かみんなに出した時だけ・名前の横に「村長」・票を公開のファイルに書かない', () => {
    const cfg = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'config.json'), 'utf8')).mayorVote, vs = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'villagers.json'), 'utf8'));
    assert.ok(cfg && Array.isArray(cfg.cands) && cfg.cands.length === 9 && /^\d{4}-\d{2}-\d{2}$/.test(cfg.from) && /^\d{4}-\d{2}-\d{2}$/.test(cfg.to), 'config.mayorVote');
    assert.strictEqual((Date.parse(cfg.to) - Date.parse(cfg.from)) / 86400e3, 6, '期間は 1 週間（from〜to の 7 日）');
    const keys = new Set((Array.isArray(vs) ? vs : vs.villagers || []).map((v) => v.key)); for (const k of cfg.cands) assert.ok(keys.has(k), '村人でない：' + k);
    const m = fs.readFileSync(path.join(ROOT, 'js', 'play', 'main.js'), 'utf8'), y = fs.readFileSync(path.join(ROOT, 'js', 'play', 'mayor.js'), 'utf8');
    assert.ok(/mayorOn = !guest && Array\.isArray\(mayorV\.cands\) && mayorV\.cands\.length > 0 && \(!!mayorV\.on \|\| bagStaff\)/.test(m) && /mayor: \['vote', '村長の投票'\]/.test(m) && /config\.mayorVote\.winner === v\.key/.test(m), 'タイル・村長の印');
    assert.ok(y.includes("'/play/mayor'") && !/localStorage/.test(y), '受け口だけで数える（端末に票を残さない）');
    assert.ok(/PLEDGE_MAX = 40/.test(y) && /MAYOR_PLEDGE_MAX = 40/.test(fs.readFileSync(path.join(ROOT, 'tools', 'webhook', 'worker.mjs'), 'utf8')) && y.includes("'/play/mayor/pledges'") && !y.includes('あなたの意気込み'), '意気込み：40 字・ログインしていない人も読む・候補本人が書く欄は出さない（インスタのコメントの引用だけ）');
    assert.ok(!cfg.pledges || Object.keys(cfg.pledges).every((k) => cfg.cands.includes(k)), 'config の pledges は候補だけ');
    const wk = fs.readFileSync(path.join(ROOT, 'tools', 'webhook', 'worker.mjs'), 'utf8'), body = wk.slice(wk.indexOf('async function mayorApi'), wk.indexOf('// ---------- レイド'));
    assert.ok(!/kv\.put|TOWN_KV|github|ghPut/i.test(body), 'KV・公開のファイルに書かない');
  });
};

'use strict';
// 4桁くじ（kuji.html・ためし）：受け口と画面の決まりは同じ・払い戻しは約半分・番号はみんな同じで抽せんの前は出さない・買う・受け取る・ごまかしを断る・管理者だけ
const fs = require('fs');
const path = require('path');
const assert = require('assert');

module.exports = function kujiTests({ t, at, ROOT }) {
  const imp = (f) => import(require('url').pathToFileURL(path.join(ROOT, f)).href);
  const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
  const J = (s) => Date.parse(s + '+09:00'); // 日本時間

  at('4桁くじ：受け口と画面の決まりは同じ・賞の決め方・返ってくる島コインは平均で約半分', async () => {
    const W = await imp('tools/webhook/worker.mjs'), R = await imp('js/kuji/rules.js');
    assert.deepStrictEqual(W.KUJI_DEF, R.KUJI_DEF);
    for (const c of [undefined, {}, { on: true, price: 0, max: 3, hour: 25, pay: [1, 2, 3] }, { from: '2026-12-30', keep: 7, pay: [1, 2, 3, 4] }, { from: '2027-01-01', to: '2027-01-01' }, { to: 'x' }, JSON.parse(read('data/config.json')).kuji]) assert.deepStrictEqual(W.kujiCfg(c), R.kujiCfg(c));
    const all = Array.from({ length: 10000 }, (_, i) => String(i).padStart(4, '0'));
    for (const [n, k] of [['1234', 1], ['7234', 2], ['2143', 3], ['2134', 3], ['5634', 4], ['1235', 0], ['1233', 0], ['4444', 0]]) { assert.strictEqual(R.kujiRank('1234', n), k, n); assert.strictEqual(W.kujiRank('1234', n), k, n); }
    for (const x of ['123', 1234, null, '12a4', '１２３４']) assert.strictEqual(R.kujiRank('1234', x), 0);
    const P = R.KUJI_DEF.pay;
    let lo = 9, hi = 0, sum = 0; const wins = ['0000', '1123', '1212', '1234', '9876', '5550', '0909', '4071'];
    for (const w of wins) { let s = 0; for (const n of all) { const a = R.kujiRank(w, n); assert.strictEqual(W.kujiRank(w, n), a); if (a) s += P[a - 1]; const h = R.hits(w, n).join(''); assert.strictEqual(h === '0000', !a); } const r = s / 10000 / R.KUJI_DEF.price; lo = Math.min(lo, r); hi = Math.max(hi, r); sum += r; }
    assert.ok(lo > 0.3 && hi < 0.6, `返ってくる割合 ${lo.toFixed(3)}〜${hi.toFixed(3)}`);
    for (const h of [0, 9, 21]) for (const s of ['2026-12-28T00:00:00', '2026-12-28T08:59:59', '2026-12-28T20:59:59', '2026-12-28T21:00:00', '2026-12-31T23:59:59']) { const now = J(s), l = R.kujiLast(now, h); assert.strictEqual(W.kujiLast(now, h), l); assert.ok(R.kujiAt(l, h) <= now && R.kujiAt(R.kujiAdd(l, 1), h) > now, s + ' ' + h); assert.strictEqual(W.kujiAt(l, h), R.kujiAt(l, h)); }
    const p = R.pickNums(5, ['0000']); assert.ok(p.length === 5 && new Set(p).size === 5 && p.every(R.kujiOk) && !p.includes('0000'));
    assert.strictEqual(R.left(3 * 3600e3 + 61e3), '03:01:01'); assert.strictEqual(R.left(-5), '00:00:00');
  });

  async function world(kuji, extra = {}) {
    const { DatabaseSync } = require('node:sqlite'), W = await imp('tools/webhook/worker.mjs'), sq = new DatabaseSync(':memory:');
    W._resetPlayTable(); W._resetSiteConfig(); W._resetSiteFiles(); W._resetWriteCount();
    let writes = [];
    const st = (q, a = []) => ({ bind: (...x) => st(q, x), run: async () => { if (/INSERT INTO play/.test(q)) writes.push(a[0]); return { success: true, meta: { changes: Number(sq.prepare(q).run(...a).changes) } }; }, first: async () => sq.prepare(q).get(...a) || null, all: async () => ({ results: sq.prepare(q).all(...a) }) });
    const env = { PLAY_DB: { prepare: (s) => st(s), batch: async (L) => { const o = []; for (const x of L) o.push(await x.run()); return o; } }, STORE_MODE: 'd1', DM_QUEUE_TOKEN: 'q'.repeat(24), SITE_ORIGIN: 'http://x.test', META_APP_SECRET: 'himitsu-himitsu', ...extra };
    const base = JSON.parse(read('data/config.json')), cfg = { ...base, coin: { ...base.coin, on: true }, kuji };
    const life = {}; for (const v of ['aaa', 'bbb', 'ccc', 'poor']) life[v] = { level: 3, slots: 8, coin: v === 'poor' ? 25 : 1000, inv: [] };
    const tok = {}, f0 = globalThis.fetch; let deep = 0;
    const call = async (v, now, body) => {
      const tk = await (tok[v] = tok[v] || W.issueMe(env, v, J('2026-12-27T00:00:00'))); deep++;
      globalThis.fetch = async (u) => { const s = String(u); if (s.includes('config.json')) return new Response(JSON.stringify(cfg)); if (s.includes('life.json')) return new Response(JSON.stringify(life)); return new Response('{}', { status: 404 }); };
      try { const r = await W.playApi(new Request('http://x.test/play/coin', { method: 'POST', headers: { Authorization: 'Bearer ' + tk, 'Content-Type': 'application/json' }, body: JSON.stringify({ t: 'kuji', ...body }) }), env, now); return { s: r.status, ...(await r.json()) }; } finally { if (!--deep) globalThis.fetch = f0; }
    };
    return { W, sq, env, cfg, call, writes: () => { const w = writes; writes = []; return w.filter((k) => /^(kj|pd)/.test(k)); }, staff: (v) => sq.prepare('INSERT OR REPLACE INTO play (k, v, at) VALUES (?, ?, 0)').run('staff:' + v, '{"villager":{}}'), row: (k) => { const r = sq.prepare('SELECT v FROM play WHERE k = ?').get(k); return r ? JSON.parse(r.v) : null; } };
  }

  at('4桁くじ：受け口（買う・同じ番号は 1 口・5 口まで・島コイン不足・変な番号・終わった回の分・管理者だけ）', async () => {
    const NOON = J('2026-12-28T12:00:00');
    const w = await world({ on: false });
    await w.call('aaa', NOON, { act: 'hi' }).then((r) => assert.strictEqual(r.s, 403, '管理者だけの間は断る'));
    assert.strictEqual((await w.call('aaa', NOON, { act: 'buy', d: '2026-12-28', nums: ['1234'] })).s, 403);
    w.staff('aaa'); assert.strictEqual((await w.call('aaa', NOON, { act: 'hi' })).s, 200, '管理者は見られる');
    const v = await world({ on: true });
    const hi = await v.call('aaa', NOON, { act: 'hi' });
    assert.strictEqual(hi.s, 200); assert.strictEqual(hi.coin, 1000); assert.strictEqual(hi.kuji.next.d, '2026-12-28'); assert.strictEqual(hi.kuji.next.at, J('2026-12-28T21:00:00')); assert.deepStrictEqual(hi.kuji.next.mine, []);
    v.writes();
    await v.call('aaa', NOON, { act: 'hi' }); assert.deepStrictEqual(v.writes(), [], '見るだけは書かない');
    const b = await v.call('aaa', NOON, { act: 'buy', d: '2026-12-28', nums: ['1234', '0007'] });
    assert.strictEqual(b.s, 200); assert.strictEqual(b.coin, 980); assert.deepStrictEqual(b.kuji.next.mine, ['1234', '0007']); assert.deepStrictEqual(v.writes(), ['pd:2026-12-28:aaa', 'kj:aaa'], '書くのは 2 回だけ');
    const bad = async (body, s, why) => { const r = await v.call('aaa', NOON, { act: 'buy', d: '2026-12-28', ...body }); assert.strictEqual(r.s, s, why + ' ' + JSON.stringify(r).slice(0, 90)); };
    await bad({ nums: ['1234'] }, 400, 'もう買った番号'); await bad({ nums: ['5555', '5555'] }, 400, '同じ番号を 2 つ'); await bad({ nums: ['12345'] }, 400, '5 桁'); await bad({ nums: [1234] }, 400, '数'); await bad({ nums: [] }, 400, 'なし'); await bad({}, 400, 'nums なし');
    await bad({ nums: ['1111', '2222', '3333', '4444'] }, 429, '6 口め'); await bad({ d: '2026-12-29', nums: ['1111'] }, 409, 'ちがう回'); await bad({ d: '2026-12-27', nums: ['1111'] }, 409, '終わった回');
    assert.strictEqual((await v.call('aaa', NOON, { act: 'hi' })).coin, 980, '断った時は減らない');
    const p = await v.call('poor', NOON, { act: 'buy', d: '2026-12-28', nums: ['1111', '2222', '3333'] }); assert.strictEqual(p.s, 400); assert.ok(/足りない/.test(p.error)); assert.ok(!v.row('kj:poor'));
    assert.strictEqual((await v.call('aaa', NOON, { act: 'zzz' })).s, 400);
    const full = await v.call('aaa', NOON, { act: 'buy', d: '2026-12-28', nums: ['1111', '2222', '3333'] }); assert.strictEqual(full.s, 200); assert.strictEqual(full.kuji.next.mine.length, 5); await bad({ nums: ['4444'] }, 429, '5 口まで');
    // 21:00 をすぎると、つぎの日の分になる
    const n = await v.call('aaa', J('2026-12-28T21:00:00'), { act: 'hi' }); assert.strictEqual(n.kuji.next.d, '2026-12-29'); assert.deepStrictEqual(n.kuji.next.mine, []);
  });

  at('4桁くじ：当せん番号は、みんな同じ・何度見ても同じ・抽せんの前には返さない・秘密の文字がないと開けない', async () => {
    const w = await world({ on: true, from: '2026-12-28' }), B = J('2026-12-28T20:59:59'), A = J('2026-12-28T21:00:01');
    const b = await w.call('aaa', B, { act: 'hi' }); assert.deepStrictEqual(b.kuji.hist, [], 'まだ 1 回も抽せんしていない');
    await w.call('aaa', B, { act: 'buy', d: '2026-12-28', nums: ['0001'] });
    const b2 = await w.call('aaa', B, { act: 'hi' }); assert.deepStrictEqual(b2.kuji.mine, [], '抽せんの前は結果を返さない');
    w.writes();
    const L = await Promise.all(['aaa', 'bbb', 'ccc'].map((v) => w.call(v, A, { act: 'hi' })));
    const n = L[0].kuji.hist[0].n; assert.ok(/^\d{4}$/.test(n)); for (const r of L) { assert.strictEqual(r.kuji.hist[0].n, n); assert.strictEqual(r.kuji.hist[0].d, '2026-12-28'); assert.strictEqual(r.kuji.hist[0].sold, 1); assert.strictEqual(r.kuji.hist.length, 1); }
    assert.strictEqual(L[0].kuji.mine[0].n, n); w.writes();
    assert.strictEqual((await w.call('bbb', A + 60e3, { act: 'hi' })).kuji.hist[0].n, n); assert.deepStrictEqual(w.writes(), [], '数えたあとは書かない');
    const other = await world({ on: true, from: '2026-12-28' }, { META_APP_SECRET: 'betsu-no-himitsu' }), L2 = [];
    for (let i = 0; i < 6; i++) L2.push((await other.call('aaa', A + i * 86400e3, { act: 'hi' })).kuji.hist[0].n);
    assert.ok(new Set(L2).size >= 5, '日ごとに変わる ' + L2);
    const no = await world({ on: true }, { META_APP_SECRET: '', IG_APP_SECRET: '' }); assert.strictEqual((await no.call('aaa', A, { act: 'hi' })).s, 503, '秘密の文字がない');
    const src = read('tools/webhook/worker.mjs'); assert.ok(!/console\.log\([^\n]*kuji/i.test(src), '番号を記録に出さない');
  });

  at('4桁くじ：受け取りは 1 回だけ（同時に押しても）・1 日の上限に入れない・はずれは 0・みんなの当たりの数・30 日で消える', async () => {
    const w = await world({ on: true, from: '2026-12-28' }), B = J('2026-12-28T12:00:00'), A = J('2026-12-28T21:05:00');
    // 当せん番号を先に知る（同じ秘密の文字の別の世界で、抽せんのあとを見る）
    await w.call('ccc', B, { act: 'hi' }); // 表を作ってから、別の世界へ
    const x = await world({ on: true, from: '2026-12-28' }), n = (await x.call('aaa', A, { act: 'hi' })).kuji.hist[0].n;
    const two = ((+n[0] + 1) % 10) + n.slice(1), four = ((+n[0] + 3) % 10) + '' + ((+n[1] + 4) % 10) + n.slice(2), none = [...n].map((c) => (+c + 5) % 10).join('');
    const rk = [n, two, four, none].map((k) => w.W.kujiRank(n, k)); assert.deepStrictEqual(rk.filter((k, i) => i !== 2), [1, 2, 0]);
    await w.call('aaa', B, { act: 'buy', d: '2026-12-28', nums: [n, two] }); await w.call('bbb', B, { act: 'buy', d: '2026-12-28', nums: [none] });
    const r = await w.call('aaa', A, { act: 'hi' }); assert.deepStrictEqual(r.kuji.mine[0].rk, [1, 2]); assert.strictEqual(r.kuji.mine[0].sum, 11000); assert.deepStrictEqual(r.kuji.hist[0], { d: '2026-12-28', n, w: [1, 1, 0, 0], sold: 3, ppl: 2 }); assert.strictEqual(r.coin, 980);
    assert.ok(!JSON.stringify(r.kuji).includes('bbb') && !JSON.stringify(r.kuji.hist).includes('aaa'), 'だれが買ったかは返さない');
    const G = await Promise.all([0, 1, 2, 3].map(() => w.call('aaa', A, { act: 'get', d: '2026-12-28' }))); assert.ok(G.every((g) => g.s === 200));
    const c1 = (await w.call('aaa', A, { act: 'hi' })); assert.strictEqual(c1.coin, 980 + 11000, '同時に 4 回押しても 1 回分'); assert.strictEqual(c1.kuji.mine[0].g, 1); assert.strictEqual(c1.day.room, w.W.coinRoom(w.cfg, {}), 'ミッションでもらえる分は減らない');
    const g2 = await w.call('aaa', A + 3600e3, { act: 'get', d: '2026-12-28' }); assert.strictEqual(g2.kuji.got, 0); assert.strictEqual(g2.coin, 11980);
    const lose = await w.call('bbb', A, { act: 'get', d: '2026-12-28' }); assert.strictEqual(lose.kuji.got, 0); assert.strictEqual(lose.coin, 990);
    for (const d of ['2026-12-29', '2026-12-27', null, 'x']) assert.strictEqual((await w.call('aaa', A, { act: 'get', d })).s, 400, 'その日のくじがない ' + d);
    assert.strictEqual((await w.call('ccc', A, { act: 'get', d: '2026-12-28' })).s, 400, '人の当たりは受け取れない');
    // だれも来ない日があっても、あとで来た時にまとめて数える
    await w.call('bbb', A, { act: 'buy', d: '2026-12-29', nums: ['0123'] });
    const l3 = await w.call('ccc', J('2026-12-31T22:00:00'), { act: 'hi' }); assert.deepStrictEqual(l3.kuji.hist.map((h) => [h.d, h.sold]), [['2026-12-31', 0], ['2026-12-30', 0], ['2026-12-29', 1], ['2026-12-28', 3]]);
    // 30 日をすぎた分は出さない
    const late = await w.call('aaa', J('2027-01-28T22:00:00'), { act: 'hi' }); assert.deepStrictEqual(late.kuji.mine, []);
  });

  t('4桁くじ：みんなに公開（config.kuji.on は true）・遊ぶのタイル・ログインの関所・島コインの名前・1 行・高さいっぱい', () => {
    const cfg = JSON.parse(read('data/config.json')); assert.ok(cfg.kuji.on === true && cfg.kuji.from === '2027-01-01' && cfg.kuji.to === '2027-01-01', '12/28 19時から みんなに公開（本人の OK）。抽せんは元日の 1 回だけ');
    const m = read('js/play/main.js'); assert.ok(/const kujiOn = !guest && \(bagStaff \|\| !!\(config\.kuji && config\.kuji\.on\)\)/.test(m) && /\.\.\.\(kujiOn \? \['kuji'\] : \[\]\)/.test(m) && /if \(k === 'kuji'\) \{ location\.assign\('kuji'\); return; \}/.test(m) && /kuji: \['ticket', '4桁くじ'\]/.test(m));
    assert.ok(/ {2}ticket: '/.test(read('js/icons.js')));
    const h = read('kuji.html'); assert.ok(h.indexOf('<script src="js/loginwall.js"></script>') === h.indexOf('<script') && /viewport-fit=cover/.test(h) && /js\/kuji\/app\.js/.test(h) && /noindex/.test(h));
    const a = read('js/kuji/app.js'); assert.ok(/W\.me\.staff/.test(a) && /config\.kuji/.test(a) && /showLocked/.test(a) && /t: 'kuji', act: 'hi'/.test(a));
    const g = read('js/kuji/game.js'); assert.ok(/height:100dvh/.test(g) && /white-space:nowrap/.test(g) && /icons\/coin\.svg/.test(g) && /image-rendering:pixelated/.test(g));
    assert.ok(/t: 'kuji', act: 'buy'/.test(g) && /t: 'kuji', act: 'get'/.test(g), '買う・受け取るは受け口');
    const dot = read('js/play/coinpanel.js').match(/const MS_COIN_SVG = "([^"]+)"/)[1]; assert.strictEqual(read('icons/coin.svg').trim(), dot, '島コインの絵はガチャのドット絵');
    for (const f of ['js/workshop.js', 'tools/webhook/worker.mjs']) assert.ok(/COIN_SRC = \{ kuji: '4桁くじ'/.test(read(f)), f);
    for (const f of ['kuji.html', 'js/kuji/app.js', 'js/kuji/game.js', 'js/kuji/rules.js']) assert.ok(!/マイクラ|マインクラフト|宝くじ|ナンバーズ|NUMBERS/.test(read(f).replace(/\/\/.*$/gm, '')), f);
    for (const f of ['booth', 'plank', 'wood']) assert.ok(fs.statSync(path.join(ROOT, 'images/kuji', f + '.webp')).size < 120000, f);
    assert.ok(!fs.existsSync(path.join(ROOT, 'images/kuji/booth_src.png')), '元の大きい絵は入れない');
  });

  at('4桁くじ：最初の抽せんは from の日（それまでに買った分は全部その日・番号はその前に 1 つも出ない・そのあとは毎日）', async () => {
    const W = await imp('tools/webhook/worker.mjs'), R = await imp('js/kuji/rules.js'), F = '2027-01-01';
    for (const l of ['2026-12-27', '2026-12-30', '2026-12-31', '2027-01-01', '2027-01-05']) for (const f of ['', F]) assert.strictEqual(W.kujiNext(l, f), R.kujiNext(l, f));
    assert.deepStrictEqual(['2026-12-27', '2026-12-31', '2027-01-01'].map((l) => R.kujiNext(l, F)), [F, F, '2027-01-02']); assert.strictEqual(R.dayGap('2026-12-28', F), 4);
    const w = await world({ on: true, from: F });
    const a = await w.call('aaa', J('2026-12-28T12:00:00'), { act: 'hi' }); assert.strictEqual(a.kuji.next.d, F); assert.strictEqual(a.kuji.next.at, J('2027-01-01T21:00:00')); assert.deepStrictEqual(a.kuji.hist, []);
    assert.strictEqual((await w.call('aaa', J('2026-12-28T12:00:00'), { act: 'buy', d: F, nums: ['1234', '0007'] })).s, 200);
    assert.strictEqual((await w.call('aaa', J('2026-12-28T12:00:00'), { act: 'buy', d: '2026-12-28', nums: ['1111'] })).s, 409);
    const b = await w.call('aaa', J('2026-12-30T22:00:00'), { act: 'buy', d: F, nums: ['1111', '2222', '3333'] }); assert.strictEqual(b.s, 200); assert.deepStrictEqual(b.kuji.next.mine, ['1234', '0007', '1111', '2222', '3333']); assert.deepStrictEqual(b.kuji.hist, []); assert.deepStrictEqual(b.kuji.mine, []);
    assert.strictEqual((await w.call('aaa', J('2026-12-31T12:00:00'), { act: 'buy', d: F, nums: ['4444'] })).s, 429, '元日までで 5 口');
    assert.deepStrictEqual((await w.call('aaa', J('2027-01-01T20:59:59'), { act: 'hi' })).kuji.hist, [], '21 時の前には出さない');
    const c = await w.call('aaa', J('2027-01-01T21:00:01'), { act: 'hi' }); assert.deepStrictEqual(c.kuji.hist.map((h) => [h.d, h.sold]), [[F, 5]]); assert.strictEqual(c.kuji.mine[0].t.length, 5); assert.strictEqual(c.kuji.next.d, '2027-01-02');
    // 見本も同じ
    const d = R.demoBackend({ from: F }, { nowFn: () => J('2026-12-28T12:00:00') }), e = await d(); assert.deepStrictEqual(e.kuji.hist, []); assert.strictEqual(e.kuji.next.d, F); const s = d.skip('5234'); assert.deepStrictEqual(s.kuji.hist.map((h) => [h.d, h.n]), [[F, '5234']]); assert.strictEqual(s.kuji.next.d, '2027-01-02');
  });

  at('4桁くじ：元日の 1 回だけ（to）。終わったあとは買えない・番号は 1 つだけ・受け取りはできる・30 日で消える', async () => {
    const W = await imp('tools/webhook/worker.mjs'), R = await imp('js/kuji/rules.js'), F = '2027-01-01', cfg = JSON.parse(read('data/config.json')).kuji;
    assert.ok(cfg.from === F && cfg.to === F, '本番の設定は元日の 1 回だけ');
    for (const l of ['2026-12-27', '2026-12-31', '2027-01-01', '2027-01-05']) assert.strictEqual(W.kujiNext(l, F, F), R.kujiNext(l, F, F));
    assert.deepStrictEqual(['2026-12-27', '2026-12-31', '2027-01-01', '2027-02-01'].map((l) => R.kujiNext(l, F, F)), [F, F, '', '']);
    const x = await world({ on: true, from: F, to: F }), n = (await x.call('ccc', J('2027-01-09T12:00:00'), { act: 'hi' })).kuji.hist.map((h) => h.n); assert.strictEqual(n.length, 1, '8 日あとに初めて開いても、元日の 1 回だけ');
    const w = await world({ on: true, from: F, to: F }), B = J('2027-01-01T20:59:00'), A = J('2027-01-01T21:00:01');
    const b = await w.call('aaa', B, { act: 'buy', d: F, nums: [n[0]] }); assert.strictEqual(b.s, 200); assert.strictEqual(b.kuji.to, F); assert.strictEqual(b.kuji.next.d, F);
    const a = await w.call('aaa', A, { act: 'hi' }); assert.strictEqual(a.kuji.next, null); assert.deepStrictEqual(a.kuji.hist.map((h) => [h.d, h.n, h.sold]), [[F, n[0], 1]]); assert.strictEqual(a.kuji.mine[0].sum, 10000);
    for (const d of [F, '2027-01-02', '', undefined]) { const r = await w.call('bbb', A, { act: 'buy', d, nums: ['1111'] }); assert.strictEqual(r.s, 409, '終わったあとは買えない ' + d); assert.ok(/終わりました/.test(r.error)); }
    assert.ok(!w.row('kj:bbb')); assert.strictEqual((await w.call('bbb', A, { act: 'hi' })).coin, 1000, '断った時は減らない');
    w.writes(); const l = await w.call('bbb', J('2027-01-20T12:00:00'), { act: 'hi' }); assert.deepStrictEqual(l.kuji.hist.map((h) => h.d), [F]); assert.deepStrictEqual(w.writes(), [], '次の日からは番号を足さない');
    const g1 = (await w.call('aaa', J('2027-01-20T12:00:00'), { act: 'hi' })).coin, g = await w.call('aaa', J('2027-01-20T12:00:00'), { act: 'get', d: F }); assert.strictEqual(g.kuji.got, 10000); assert.strictEqual(g.coin - g1, 10000); assert.strictEqual(g.kuji.next, null);
    assert.deepStrictEqual((await w.call('aaa', J('2027-02-02T12:00:00'), { act: 'hi' })).kuji.mine, [], '30 日で消える');
    const d = R.demoBackend(cfg, { nowFn: () => J('2026-12-28T12:00:00') }); await d({ act: 'buy', d: F, nums: ['5234'] }); const s = d.skip('5234'); assert.strictEqual(s.kuji.next, null); assert.strictEqual(s.kuji.mine[0].sum, 10000); assert.deepStrictEqual(d.skip().kuji.hist.map((h) => h.d), [F]); await assert.rejects(d({ act: 'buy', d: F, nums: ['1111'] }), /終わりました/);
    const g0 = read('js/kuji/game.js'), a0 = read('js/kuji/app.js'); assert.ok(/kuji\.seen2/.test(g0) && (a0.match(/memo: true/g) || []).length === 2, '見本で見た結果は端末に残さない');
  });

  at('4桁くじ：見本（手元の確かめ）は受け口と同じ形・同じ計算', async () => {
    const R = await imp('js/kuji/rules.js'); let now = J('2026-12-28T12:00:00'), seed = 5; const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
    const d = R.demoBackend(null, { nowFn: () => now, rnd, coin: 60 }), a = await d(); assert.strictEqual(a.kuji.next.d, '2026-12-28'); assert.ok(a.kuji.hist.length >= 6);
    const b = await d({ t: 'kuji', act: 'buy', d: '2026-12-28', nums: ['1234', '9999'] }); assert.strictEqual(b.coin, 40); await assert.rejects(d({ t: 'kuji', act: 'buy', d: '2026-12-28', nums: ['1234'] })); await assert.rejects(d({ t: 'kuji', act: 'buy', d: '2026-12-29', nums: ['1111'] }));
    const s = d.skip('5234'); assert.strictEqual(s.kuji.hist[0].n, '5234'); assert.deepStrictEqual(s.kuji.mine[0].rk, [2, 0]); assert.strictEqual(s.kuji.mine[0].sum, 1000);
    const g = await d({ t: 'kuji', act: 'get', d: '2026-12-28' }); assert.strictEqual(g.coin, 1040); assert.strictEqual((await d({ t: 'kuji', act: 'get', d: '2026-12-28' })).coin, 1040);
  });
};

'use strict';
// 掲示板（js/board.js・js/boardfeed.js（町の左下のチャット欄）・worker.mjs の 6.5)）。tests/run_tests.js から読む
const fs = require('fs');
const path = require('path');
const assert = require('assert');

module.exports = function boardTests({ at, ROOT }) {
  const imp = (f) => import(require('url').pathToFileURL(path.join(ROOT, f)).href);
  const cfg = () => JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'config.json'), 'utf8'));

  at('掲示板：決まり（長さ・禁止語・URL）がサイトと受け口で同じ・ページの形', async () => {
    const BD = await imp('js/board.js'), W = await imp('tools/webhook/worker.mjs');
    assert.deepStrictEqual(W.BOARD_DEF, BD.BOARD_DEFAULTS, '数はサイトと受け口で同じ');
    assert.ok(BD.checkPost('おはよう', {}).ok, '一覧の言葉は送れる');
    for (const s of ['あ'.repeat(BD.BOARD_DEFAULTS.maxLen + 1), 'ばか', 'https://x.jp みて', 'LINE交換しよ']) assert.strictEqual(BD.checkPost(s, {}).error, 'choice', '自由に書いた文は送れない：' + s);
    assert.strictEqual(BD.boardCfg({ board: { perDay: 5 } }).perDay, 5);
    assert.strictEqual(BD.postTime('2026-12-02T05:05:00Z'), '12/2 14:05', '日本時間');
    const mp = fs.readFileSync(path.join(ROOT, 'js', 'boardfeed.js'), 'utf8');
    for (const s of ['/board/state', '/board/list', '/board/post', '/board/remove', '/board/report', '/mail/agree', 'tos.html']) assert.ok(mp.includes(s), 'boardfeed.js：' + s);
    // 掲示板のページはなくした（mail.html は町へ送るだけ・どこからもリンクしない）
    assert.ok(!fs.existsSync(path.join(ROOT, 'js', 'mailpage.js')));
    const h = fs.readFileSync(path.join(ROOT, 'mail.html'), 'utf8');
    assert.ok(/location\.replace\('index\.html'/.test(h) && /noindex/.test(h) && !/mailpage/.test(h));
    for (const f of ['js/mepost.js', 'js/homepage.js', 'terms.html', 'tos.html', 'js/boardfeed.js']) assert.ok(!/mail\.html/.test(fs.readFileSync(path.join(ROOT, f), 'utf8')), f + '：掲示板のページへのリンクはない');
    // 利用規約のページ（サービスの内容・禁止すること・書きこみの扱い・停止・免責・問い合わせ）。個人の名前やメールは書かない
    const tos = fs.readFileSync(path.join(ROOT, 'tos.html'), 'utf8');
    for (const s of ['<title>利用規約', 'サービスの内容', '禁止事項', '卑猥な内容', '投稿の取り扱い', '14 日', 'アカウントの停止', '免責', 'Instagram の DM']) assert.ok(tos.includes(s), 'tos.html：' + s);
    assert.ok(!/@[A-Za-z0-9._-]+\.[a-z]{2,}|mailto:/.test(tos), 'メールは書かない');
    assert.strictEqual(BD.BOARD_DEFAULTS.perDay, 20, '1 日 20 件'); assert.strictEqual(BD.BOARD_DEFAULTS.gap, 30, '30 秒あける'); assert.ok(mp.includes('秒'));
    assert.ok(/'\/board\/'/.test(fs.readFileSync(path.join(ROOT, 'tools', 'webhook', 'worker.mjs'), 'utf8')));
  });

  at('掲示板：町の地図の左下のチャット欄（吹き出し 5 件・1 行の入力・送る前に同意・村人でない人は DM の案内）', async () => {
    const bf = fs.readFileSync(path.join(ROOT, 'js', 'boardfeed.js'), 'utf8'), idx = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
    assert.ok(!/ドラッグで回す・つまんで寄る/.test(idx), '地図の左下の案内はなくした（チャット欄を置く）');
    assert.ok(idx.includes('js/boardfeed.js'));
    for (const s of ['/board/list', '/board/state', '/board/post', '/board/report', '/board/remove', '/mail/agree', 'checkPost(', 'tos.html', '利用規約', '同意して送る', 'やめる', 'DM で', "'pointerdown'", "'touchstart'", "'keydown'", 'html.fs-on .bfeed', 'bf-pick', 'boardWords()', 'boardOk', 'bfp-hist', 'town.chatHidden', '隠す', 'チャットを出す'])
      assert.ok(bf.includes(s), 'boardfeed.js：' + s);
    assert.ok(!bf.includes('body.notags .bfeed'), '町の文字を隠すボタンでチャット欄は隠れない（スマホで覚えていて出なくなっていた）');
    assert.ok(/const N = 5\b/.test(bf), '吹き出しは 5 件');
    assert.ok(!/<textarea/.test(bf) && !/<input/.test(bf), '自由に書く欄はない（一覧から選ぶ）');
    assert.ok(/B\.show \|\| 100/.test(bf), '吹き出しを押すと過去 100 件までの一覧');
    assert.ok(/white-space: nowrap/.test(bf.slice(bf.indexOf('.bfp-words button'))), '選ぶボタンの文字は 1 行');
    const C = JSON.parse(fs.readFileSync(path.join(ROOT, 'js', 'choices.json'), 'utf8'));
    assert.ok(C.board.length >= 20 && C.board.length <= 30, 'チャットの言葉は 20〜30 個');
    for (const k of ['food', 'hobby', 'message']) assert.ok(C[k].length >= 20, k + ' は十分な数');
    for (const f of C.food) assert.ok(/^[\p{L}ー・々]{1,10}$/u.test(f), '食べ物は前の受け口の決まり（文字だけ 10 字）でも通る：' + f);
    const BD = await imp('js/board.js');
    for (const w of C.board) assert.ok(BD.checkPost(w, cfg()).ok, 'チャットの言葉は手紙の決まり（禁止語・URL・長さ）でも通る：' + w);
    assert.ok(!BD.checkPost('市長になりたい', cfg()).ok, '一覧にない文は送れない');
    assert.ok(BD.boardOk({ text: 'おはよう' }) && !BD.boardOk({ text: '前に自由に書いた文' }), '一覧にない書きこみは出さない');
  });

  at('掲示板：受け口（同意・1 日の数・禁止語・読むのはだれでも・通報で隠す・本人と admin が消す・止める）', async () => {
    const W = await imp('tools/webhook/worker.mjs');
    W._resetSiteConfig();
    const store = new Map(); let puts = 0, gap = 0;
    const kv = { get: async (k) => (store.has(k) ? store.get(k) : null), put: async (k, v) => { puts++; store.set(k, v); }, delete: async (k) => { store.delete(k); }, list: async ({ prefix }) => ({ keys: [...store.keys()].filter((k) => k.startsWith(prefix)).map((name) => ({ name })), list_complete: true }) };
    const QT = 'q'.repeat(24), env = { TOWN_KV: kv, DM_QUEUE_TOKEN: QT, SITE_ORIGIN: 'https://isle.example' };
    const realFetch = globalThis.fetch;
    W._resetSiteChoices();
    const CH = fs.readFileSync(path.join(ROOT, 'js', 'choices.json'), 'utf8');
    globalThis.fetch = async (u) => (String(u).endsWith('/data/config.json') ? new Response(JSON.stringify({ ...cfg(), board: { perDay: 2, reportHide: 2, gap } }), { status: 200 }) : String(u).endsWith('/js/choices.json') ? new Response(CH, { status: 200 }) : new Response('{}', { status: 404 }));
    const call = async (p, tok, body) => { const r = await W.default.fetch(new Request('https://w.example' + p, { method: body === undefined ? 'GET' : 'POST', headers: tok ? { Authorization: 'Bearer ' + tok } : {}, body: body === undefined ? undefined : JSON.stringify(body) }), env, { waitUntil() {} }); return { status: r.status, j: await r.json().catch(() => null), h: r.headers }; };
    try {
      const ta = await W.issueMe(env, 'alice'), tb = await W.issueMe(env, 'bob'), tc = await W.issueMe(env, 'carol'), ts = await W.issueMe(env, 'boss');
      store.set('staff:boss', JSON.stringify({ villager: { key: 'boss' } }));
      assert.strictEqual((await call('/board/post', null, { text: 'やあ' })).status, 401, 'つながっていない人は書けない');
      let r = await call('/board/post', ta, { text: 'やあ' }); assert.strictEqual(r.status, 403); assert.strictEqual(r.j.error, 'terms', 'きまりに同意するまで書けない');
      for (const t of [ta, tb, tc, ts]) await call('/mail/agree', t, { version: W.TERMS_VER });
      for (const bad of ['ばか', 'www.example.com', 'あ'.repeat(101), '市長になりたい']) { const rb = await call('/board/post', ta, { text: bad }); assert.strictEqual(rb.status, 400); assert.strictEqual(rb.j.error, 'choice', '一覧にない文は受け付けない：' + bad); }
      const p0 = puts;
      r = await call('/board/post', ta, { text: ' こんにちは ' }); assert.strictEqual(r.status, 200); assert.strictEqual(r.j.post.text, 'こんにちは'); assert.strictEqual(r.j.left, 1);
      assert.strictEqual(puts - p0, 1, '1 件の書きこみは 1 回の書き込み');
      assert.strictEqual(r.h.get('Access-Control-Allow-Origin'), 'https://isle.example');
      const a1 = r.j.post;
      r = await call('/board/post', ta, { text: 'おはよう' }); assert.strictEqual(r.j.left, 0);
      r = await call('/board/post', ta, { text: 'ありがとう' }); assert.strictEqual(r.status, 429); assert.strictEqual(r.j.error, 'limit', '1 日 perDay 件まで');
      // だれでも読める（印なし）
      r = await call('/board/list');
      assert.strictEqual(r.status, 200); assert.deepStrictEqual(r.j.posts.map((p) => p.text), ['おはよう', 'こんにちは'], '新しい順');
      assert.ok(/max-age=30/.test(r.h.get('Cache-Control')));
      r = await call('/board/state', tb); assert.strictEqual(r.j.me.left, 2); assert.strictEqual(r.j.me.agreed, true); assert.strictEqual(r.j.me.staff, false);
      // 通報：自分のはできない・同じ人は 1 回・reportHide 件で隠す（admin には見える）
      assert.strictEqual((await call('/board/report', ta, { id: a1.id, d: a1.d })).j.error, 'self');
      assert.strictEqual((await call('/board/report', tb, { id: '../x', d: a1.d })).status, 400);
      assert.strictEqual((await call('/board/report', tb, { id: a1.id, d: a1.d })).j.n, 1);
      assert.strictEqual((await call('/board/report', tb, { id: a1.id, d: a1.d })).j.again, true);
      r = await call('/board/report', tc, { id: a1.id, d: a1.d }); assert.strictEqual(r.j.hid, true);
      assert.ok(!(await call('/board/list')).j.posts.some((p) => p.id === a1.id), '隠れた書きこみはみんなには出ない');
      r = await call('/board/state', ts); const hp = r.j.posts.find((p) => p.id === a1.id); assert.ok(hp && hp.hid && hp.rp === 2 && r.j.me.staff, 'admin には隠れた物も見える');
      // 消す：ほかの人はだめ・本人はよい・admin はよい
      r = await call('/board/post', tb, { text: 'やほ〜' }); const b1 = r.j.post;
      assert.strictEqual((await call('/board/remove', tc, { id: b1.id, d: b1.d })).status, 403);
      assert.strictEqual((await call('/board/remove', tb, { id: b1.id, d: b1.d })).j.removed, b1.id);
      assert.strictEqual((await call('/board/remove', ts, { id: a1.id, d: a1.d })).j.removed, a1.id);
      assert.strictEqual((await call('/board/remove', ts, { id: a1.id, d: a1.d })).status, 404, 'もう消えた');
      assert.deepStrictEqual((await call('/board/list')).j.posts.map((p) => p.text), ['おはよう']);
      // 止める：admin だけ
      assert.strictEqual((await call('/board/ban', tb, { v: 'carol' })).status, 403);
      assert.strictEqual((await call('/board/ban', ts, { v: 'carol' })).j.banned, true);
      r = await call('/board/post', tc, { text: 'ただいま' }); assert.strictEqual(r.status, 403); assert.strictEqual(r.j.error, 'banned');
      assert.strictEqual((await call('/board/state', tc)).j.me.banned, true);
      await call('/board/ban', ts, { v: 'carol', on: false });
      assert.strictEqual((await call('/board/post', tc, { text: 'おかえり' })).status, 200);
      // admin の書きこみには印（名前を admin と出す）
      r = await call('/board/post', ts, { text: 'おつかれさま' }); assert.strictEqual(r.j.post.st, 1);
      assert.strictEqual((await call('/board/list')).j.posts[0].st, 1);
      // 続けて書くのは gap 秒あけてから（429 wait）。/board/state に残りの秒
      W._resetSiteConfig(); gap = 30;
      const td = await W.issueMe(env, 'dave'); await call('/mail/agree', td, { version: W.TERMS_VER });
      assert.strictEqual((await call('/board/post', td, { text: 'わーい' })).status, 200);
      r = await call('/board/post', td, { text: 'なるほど' }); assert.strictEqual(r.status, 429); assert.strictEqual(r.j.error, 'wait'); assert.ok(r.j.wait > 0 && r.j.wait <= 30);
      r = await call('/board/state', td); assert.ok(r.j.me.wait > 0 && r.j.me.gap === 30 && r.j.me.left === 1);
    } finally { globalThis.fetch = realFetch; W._resetSiteConfig(); W._resetSiteChoices(); }
  });
};

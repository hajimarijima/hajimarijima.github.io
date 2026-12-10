'use strict';
// 手紙と家の飾り（js/letters.js・js/decor.js・tools/mail.js・tools/decor.js・worker.mjs の 6)・tools/play.js）。tests/run_tests.js から読む
const fs = require('fs');
const path = require('path');
const assert = require('assert');

module.exports = function homeTests({ t, at, ROOT }) {
  const imp = (f) => import(require('url').pathToFileURL(path.join(ROOT, f)).href);
  const cfg = () => JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'config.json'), 'utf8'));

  at('家を飾る：マス・置けない所・重なり・持っている数・壁の絵・回した大きさ・住む人の順', async () => {
    const DC = await imp('js/decor.js');
    const look = { w: 4, d: 3.4 };
    const og = DC.outGrid(look), ig = DC.inGrid(look);
    assert.deepStrictEqual([og.cols, og.rows], [7, 3]);
    assert.deepStrictEqual([ig.cols, ig.rows], [3, 3]);
    assert.ok(og.z0 - DC.CELL / 2 >= look.d / 2, '庭のマスは家の壁の外');
    assert.ok(Math.abs(ig.x0) + DC.CELL / 2 <= look.w / 2 && Math.abs(ig.z0) + DC.CELL / 2 <= look.d / 2, '中のマスは壁の内側');
    for (let j = 0; j < 3; j++) assert.strictEqual(DC.blockedCell('out', look, DC.PATH_COL, j), 'path', '小道は置けない');
    assert.strictEqual(DC.blockedCell('out', look, ...DC.MAILBOX_CELL), 'mailbox');
    assert.strictEqual(DC.blockedCell('in', look, 1, ig.rows - 1), 'door', '扉の前は置けない');
    const own = { flowerbed: 2, bench: 1, rug: 1, bed: 1, picture: 1, chair: 1 };
    // 重なり・持っている数・はみ出し・小道
    const out = DC.cleanLayout('out', [['flowerbed', 0, 0, 0], ['flowerbed', 0, 0, 0], ['flowerbed', 1, 0, 0], ['flowerbed', 2, 0, 0], ['bench', 2, 1, 0], ['bench', 5, 1, 0], ['bed', 0, 1, 0], ['nope', 0, 2, 0]], look, own);
    assert.deepStrictEqual(out, [['flowerbed', 0, 0, 0], ['flowerbed', 1, 0, 0], ['bench', 5, 1, 0]], '重なり・3 つ目・小道にかかるベンチ・中の物・知らない物は捨てる');
    assert.deepStrictEqual(DC.cleanLayout('out', [['bench', 6, 0, 0]], look, own), [], 'はみ出す');
    assert.deepStrictEqual(DC.cleanLayout('out', [['bench', 6, 0, 1]], look, own), [['bench', 6, 0, 1]], '回すと縦に入る');
    // 家の中：じゅうたんの上に家具、絵は奥の壁だけ
    const inn = DC.cleanLayout('in', [['rug', 0, 0, 0], ['bed', 0, 0, 0], ['chair', 1, 0, 0], ['picture', 2, 1, 0], ['picture', 2, 0, 0]], look, own);
    assert.deepStrictEqual(inn, [['rug', 0, 0, 0], ['bed', 0, 0, 0], ['chair', 1, 0, 0], ['picture', 2, 0, 0]]);
    // 位置：2 マスの物は 2 マスのまん中。家の向きで回す（beds.js と同じ）
    const p = DC.localPos('out', look, 'bench', 5, 1, 0);
    assert.ok(Math.abs(p.x - (og.x0 + 5.5 * DC.CELL)) < 1e-9 && Math.abs(p.z - (og.z0 + DC.CELL)) < 1e-9);
    const w = DC.toWorldPos({ x: 10, z: 5, rot: Math.PI / 2 }, { x: 0, z: 2, yaw: 0 });
    assert.ok(Math.abs(w.x - 12) < 1e-9 && Math.abs(w.z - 5) < 1e-9, '扉が +x を向く家の前は +x');
    // 同じ家の人：先に来た人のマスは後の人は使えない
    const vs = [{ key: 'b', joinedDay: 3 }, { key: 'a', joinedDay: 1 }], life = { a: { home: 'h1' }, b: { home: 'h1' } };
    const res = DC.residentsOf({ id: 'h1' }, vs, life);
    assert.deepStrictEqual(res.map((x) => x.key), ['a', 'b']);
    // 家の外は区画：2 人なら 1 番目が左（A・C）、2 番目が右（B・D）。ほかの人の区画には置けない
    const hl = DC.houseLayout({ id: 'h1' }, look, res, { a: { own: { flowerbed: 1 }, out: [['flowerbed', 0, 0, 0]], in: [] }, b: { own: { flowerbed: 2 }, out: [['flowerbed', 1, 0, 0], ['flowerbed', 5, 0, 0]], in: [] } });
    assert.deepStrictEqual(hl.out, [['flowerbed', 0, 0, 0, 'a'], ['flowerbed', 5, 0, 0, 'b']]);
    assert.ok(DC.canPlace('out', [], look, own, 'flowerbed', 0, 0) && !DC.canPlace('out', [], look, own, 'flowerbed', DC.PATH_COL, 0));
    assert.strictEqual(DC.leftOf(own, out, [], 'flowerbed'), 0);
    for (const id of DC.DECOR_IDS) assert.ok(DC.EARN[DC.DECOR[id].from] || DC.DECOR[id].from === 'home', '手に入れ方がある（その人のチェストは家ができた時だけ）：' + id);
  });

  at('家の外の区画：1 軒に 4 人で分ける（重ならない・庭をぜんぶ使う・どこもベンチが入る・人数で分け方が変わる・毎日の更新も区画の外を外す）', async () => {
    const DC = await imp('js/decor.js');
    const look = { w: 4, d: 3.4 }, g = DC.outGrid(look);
    const free = []; for (let j = 0; j < g.rows; j++) for (let i = 0; i < g.cols; i++) if (!DC.blockedCell('out', look, i, j)) free.push(i + ',' + j);
    const seen = new Set();
    for (const [k, P] of DC.OUT_PLOTS.entries()) {
      for (const [i, j] of P.cells) { const c = i + ',' + j; assert.ok(free.includes(c), '置けるマスだけ：' + P.id + c); assert.ok(!seen.has(c), '区画は重ならない：' + c); seen.add(c); assert.strictEqual(DC.plotAt(i, j), k); }
      assert.ok(P.cells.length >= 4, '1 区画 4 マス以上：' + P.id);
      const allow = new Set(P.cells.map(([i, j]) => i + ',' + j));
      const fitsBench = P.cells.some(([i, j]) => [0, 1].some((r) => DC.canPlace('out', [], look, { bench: 1 }, 'bench', i, j, r, null, allow)));
      assert.ok(fitsBench, 'ベンチが入る：' + P.id);
    }
    assert.strictEqual(seen.size, free.length, '4 つの区画で庭のマスをぜんぶ使う');
    // 人数で分け方が変わる
    assert.deepStrictEqual(DC.plotsOf(0, 1), [0, 1, 2, 3], '1 人なら庭ぜんぶ');
    assert.deepStrictEqual([DC.plotsOf(0, 2), DC.plotsOf(1, 2)], [[0, 2], [1, 3]], '2 人なら左と右');
    assert.deepStrictEqual([0, 1, 2, 3].map((i) => DC.plotsOf(i, 4)), [[0], [1], [2], [3]], '4 人なら 1 人 1 区画');
    assert.deepStrictEqual(DC.plotsOf(4, 5), [], '5 人目は区画なし');
    // 4 人の家：ほかの人の区画には置けない。それぞれ自分の区画には置ける
    const vs = ['a', 'b', 'c', 'd'].map((key, n) => ({ key, joinedDay: n })), life = Object.fromEntries(vs.map((v) => [v.key, { home: 'h1' }]));
    const res = DC.residentsOf({ id: 'h1' }, vs, life);
    const decor = Object.fromEntries(vs.map((v) => [v.key, { own: { flowerbed: 2 }, out: [['flowerbed', 0, 0, 0], ['flowerbed', ...DC.OUT_PLOTS[res.indexOf(v)].cells[1], 0]], in: [] }]));
    const hl = DC.houseLayout({ id: 'h1' }, look, res, decor);
    assert.deepStrictEqual(hl.out.map((e) => e[4] + ':' + e[1] + ',' + e[2]), ['a:0,0', 'a:1,0', 'b:6,0', 'c:2,1', 'd:4,1'], '左・家側の (0,0) は a だけ');
    // 毎日の更新（tools/decor.js）：区画の外に置いてあった物は外す
    const DEC = require(path.join(ROOT, 'tools', 'decor.js'));
    const c = cfg(); c.decor = { ...c.decor, enabled: true };
    const S = { config: c, villagers: vs, life, world: { buildings: [{ id: 'h1', type: 'house' }] }, history: [], state: { day: 9 }, decor: JSON.parse(JSON.stringify(decor)) };
    DEC.stepDecor(S, { day: 9, play: null });
    assert.deepStrictEqual(S.decor.b.out, [['flowerbed', 6, 0, 0]], 'b の (0,0) は外れる');
    assert.deepStrictEqual(S.decor.a.out, [['flowerbed', 0, 0, 0], ['flowerbed', 1, 0, 0]], 'a はそのまま');
  });

  at('手紙：本文の決まり（長さ・禁止語・URL）・コメントの読み取り・村人どうしの文の型', async () => {
    const LT = await imp('js/letters.js');
    const c = cfg();
    assert.ok(LT.checkLetter('こんにちは！また釣りに行こうね', c).ok);
    assert.strictEqual(LT.checkLetter('  ', c).error, 'empty');
    assert.strictEqual(LT.checkLetter('あ'.repeat(LT.mailCfg(c).maxLen + 1), c).error, 'long');
    assert.ok(LT.checkLetter('あ'.repeat(LT.mailCfg(c).maxLen), c).ok);
    for (const s of ['しね', 'シネ', 'ｼﾈ', 'し ね', 'バカ', 'ﾊﾞｶじゃないの', 'きもい！', 'ウザい', 'FUCK']) assert.strictEqual(LT.checkLetter(s, c).error, 'ng', s);
    for (const s of ['ばかりしてる', 'くずもちおいしい', 'かすてら食べた', '生かす', 'いちねんたった', 'ばかでかい魚']) assert.ok(LT.checkLetter(s, c).ok, s);
    for (const s of ['https://x.example', 'www.example.com を見て', '@someone に会った', '090-1234-5678']) assert.strictEqual(LT.checkLetter(s, c).error, 'url', s);
    assert.strictEqual(LT.checkLetter('a\nb\nc\nd\ne\nf', c).error, 'lines');
    assert.strictEqual(LT.checkLetter('a\n\n\n\nb', c).text, 'a\n\nb', '改行は 2 つまでにそろえる');
    assert.ok(LT.hasNg('りんご', ['りんご']), 'config.mail.ngWords も見る');
    assert.deepStrictEqual(LT.parseLetterComment('手紙 @hanako_01 こんにちは！'), { to: 'hanako_01', body: 'こんにちは！' });
    assert.deepStrictEqual(LT.parseLetterComment('てがみ　はなこ　また遊ぼう'), { to: 'はなこ', body: 'また遊ぼう' });
    assert.strictEqual(LT.parseLetterComment('手紙'), null);
    assert.strictEqual(LT.parseLetterComment('住みたい'), null);
    assert.ok(LT.giftOk('apple') && LT.giftOk('fish_aji') && !LT.giftOk('wood_pickaxe') && !LT.giftOk('iron_mail'));
    // 型の組み合わせ：どれも禁止語がなく、名前が入る
    const R = (await imp('js/play/rules.js')).makeRng(7);
    for (const kind of ['family', 'best', 'friend', 'crush', 'rival', 'known', 'x']) for (let i = 0; i < 30; i++) {
      const s = LT.villagerLetter(kind, { from: 'たろう', to: 'はなこ', job: ['wood', 'stone', 'food', 'smith', null][i % 5], weather: ['晴れ', '雨', 'くもり'][i % 3], built: i % 4 ? '' : '井戸' }, () => R.next());
      assert.ok(s.length > 8 && !/\{\w+\}/.test(s) && !LT.hasNg(s), s);
    }
    const th = LT.thanksLetter({ gift: 'りんご', decor: 'ベンチ' }, () => 0.1);
    assert.ok(/りんご/.test(th) && /ベンチ/.test(th));
  });

  t('手紙と家の飾り：毎日の更新（web・コメント・お礼・村人どうし・持ち物を添える・飾りを手に入れる・並べ方）', () => {
    const MAIL = require(path.join(ROOT, 'tools', 'mail.js'));
    const DEC = require(path.join(ROOT, 'tools', 'decor.js'));
    const P = require(path.join(ROOT, 'tools', 'people.js'));
    const c = cfg(); c.decor = { ...c.decor, enabled: true }; // 家を飾るが開いている時の形（今の config は「近日公開」）
    const mk = (key, name, joinedDay = 0) => ({ key, name, display: name, joinedDay, igId: P.igHash('id-' + key), userHash: P.userHash(name) });
    const villagers = [mk('a', 'alice'), mk('b', 'bob'), mk('c', 'carol'), mk('z', 'zed', 99)];
    const life = {};
    for (const v of villagers) life[v.key] = { inv: [{ item: 'apple', n: 2 }, null, null], slots: 3, diary: [{ day: 5, text: '' }], home: null };
    const S = { config: c, villagers, life, state: { day: 5, date: '2026-12-01', weather: '晴れ' }, history: [{ day: 5, kind: 'festival', event: 'winter', text: '島の行事', who: ['b'] }, { day: 5, kind: 'event', text: 'チェストを置いた' }], world: { buildings: [] }, social: { pairs: { 'a|b': { s: 60, w: 0, family: 0 }, 'b|c': { s: 25, w: 0, family: 0 } } }, mail: null, decor: null };
    const now = Date.parse('2026-12-01T05:00:00+09:00');
    S.inbox = { joinComments: [
      { id: '1', text: '手紙 @bob こんにちは', timestamp: new Date(now - 3600e3).toISOString(), from: { id: 'id-a', username: 'alice' } },
      { id: '2', text: '手紙 @bob ばか', timestamp: new Date(now - 3500e3).toISOString(), from: { id: 'id-a', username: 'alice' } },
      { id: '3', text: '手紙 @carol また', timestamp: new Date(now - 3400e3).toISOString(), from: { id: 'id-a', username: 'alice' } },
      { id: '4', text: '手紙 @carol 3通目', timestamp: new Date(now - 3300e3).toISOString(), from: { id: 'id-a', username: 'alice' } },
      { id: '5', text: '手紙 @zed まだ来ていない人', timestamp: new Date(now - 3200e3).toISOString(), from: { id: 'id-b', username: 'bob' } },
      { id: '6', text: '手紙 @carol 古いコメント', timestamp: new Date(now - 3 * 86400e3).toISOString(), from: { id: 'id-b', username: 'bob' } },
    ] };
    const play = {
      days: { '2026-11-30': { a: { fish: 2, chores: 0, treasure: true, catches: [['fish_aji', 20]] } } },
      mail: { '2026-11-30': { a: [{ id: 'W1', to: 'c', text: 'りんごをどうぞ', gift: 'apple' }, { id: 'W2', to: 'a', text: '自分あて', gift: null }] } },
      decor: { a: { out: [['lantern', 0, 0, 0], ['lantern', 1, 0, 0], ['bench', 2, 1, 0]], in: [], at: '2026-11-30T10:00:00Z' } },
      terms: { a: { version: 99, at: '2026-11-30T09:00:00Z' } }, // 手紙のきまりに同意した人（コメントの手紙は同意した人だけ）
    };
    S.inbox.joinComments.push({ id: '7', text: '手紙 @alice 同意していない人', timestamp: new Date(now - 3100e3).toISOString(), from: { id: 'id-c', username: 'carol' } });
    let n = 0; const R = () => ((n = (n * 9301 + 49297) % 233280) / 233280);
    S.decor = { a: { own: { lantern: 1 }, out: [], in: [], got: [], earned: [] } };
    const TP = ['lantern', 'shelf', 'lamp'], nT = () => TP.reduce((x, id) => x + (S.decor.a.own[id] || 0), 0);
    DEC.stepDecor(S, { day: 5, play });
    assert.strictEqual(nT(), 2, '宝探しで宝の飾りを 1 つ');
    assert.deepStrictEqual(S.decor.a.out, S.decor.a.own.lantern >= 2 ? [['lantern', 0, 0, 0], ['lantern', 1, 0, 0]] : [['lantern', 0, 0, 0]], '持っている数だけ・小道にかかる物は置かない');
    assert.ok(Object.values(S.decor.b.own).reduce((x, y) => x + y, 0) >= 1, '行事に出た人は飾りをもらう');
    assert.ok(!S.decor.c, 'ただの出来事（kind event）では飾りはもらえない');
    DEC.stepDecor(S, { day: 5, play });
    assert.strictEqual(nT(), 2, '同じ日・同じわけでは 1 回だけ');
    MAIL.stepMail(S, { day: 5, play, since: now - 86400e3, R });
    const L = S.mail.letters;
    const web = L.find((x) => x.id === 'wW1');
    assert.ok(web && web.to === 'c' && web.gift === 'apple' && web.kind === 'web');
    assert.strictEqual(life.a.inv[0].n, 1, '添えたりんごは送った人から減る'); assert.ok(life.c.inv.some((s) => s && s.item === 'apple' && s.n === 3), '相手に入る');
    assert.ok(!L.some((x) => x.id === 'wW2'), '自分あては届けない');
    const cm = L.filter((x) => x.kind === 'comment');
    assert.deepStrictEqual(cm.map((x) => [x.from, x.to, x.text]), [['a', 'b', 'こんにちは'], ['a', 'c', 'また']], '禁止語ははじく・web と合わせて 1 日 3 通まで・まだいない人・古いコメントは読まない');
    assert.ok(L.some((x) => x.kind === 'thanks' && x.from === 'c' && x.to === 'a' && x.decor), '添え物をもらった人は飾りを添えてお礼');
    assert.ok(!L.some((x) => x.kind === 'comment' && x.from === 'c') && S.mail.needTerms.c === 5, 'きまりに同意していない人のコメントは届けず、案内する');
    assert.ok(life.b.diary[0].text.includes('aliceから手紙が届いた'));
    const before = L.length;
    MAIL.stepMail(S, { day: 5, play, since: now - 86400e3, R });
    assert.ok(!S.mail.letters.slice(before).some((x) => x.kind === 'web' || x.kind === 'comment'), '同じ手紙は 2 回届けない');
    // 村人どうし：仲のいい 2 人の間だけ。型の文
    const S2 = { ...S, inbox: null, mail: null };
    for (let d = 6; d < 60; d++) MAIL.stepMail(S2, { day: d, R });
    const vl = S2.mail.letters.filter((x) => x.kind === 'villager');
    assert.ok(vl.length > 0, '村人どうしも書く');
    assert.ok(vl.every((x) => ['a', 'b', 'c'].includes(x.from) && ['a', 'b', 'c'].includes(x.to) && x.from !== x.to));
    const per = {}; for (const x of S2.mail.letters) per[x.to] = (per[x.to] || 0) + 1;
    assert.ok(Object.values(per).every((k) => k <= 15), '受け取った人ごとに keep 通まで');
    // 飾りを手紙に添える：置いていない物だけ
    S.decor.a.own.flowerbed = 1; S.decor.a.out.push(['flowerbed', 1, 0, 0]);
    assert.ok(!DEC.give(S, 'a', 'b', 'flowerbed', 5), '置いている物はあげられない');
    S.decor.a.own.flowerbed = 2;
    assert.ok(DEC.give(S, 'a', 'b', 'flowerbed', 5) && S.decor.b.own.flowerbed >= 1);
    assert.strictEqual(MAIL.findTo(villagers, '@ALICE').key, 'a');
  });

  at('手紙と家の飾り：受け口（/mail/send の数・禁止語・/mail/state・/me/decor・pull）と play.js', async () => {
    const W = await imp('tools/webhook/worker.mjs');
    const LT = await imp('js/letters.js');
    assert.deepStrictEqual(W.NG_WORDS, LT.NG_WORDS, '禁止語は js/letters.js と同じ');
    assert.deepStrictEqual(W.NG_OK, LT.NG_OK);
    assert.deepStrictEqual(W.MAIL_DEF, { perDay: LT.MAIL_DEFAULTS.perDay, maxLen: LT.MAIL_DEFAULTS.maxLen });
    for (const s of ['やあ', 'シネ', 'ばかりだね', 'https://a.b', 'あ'.repeat(81), '', 'a\n\n\n\nb', 'ﾊﾞｶ']) assert.deepStrictEqual(W.checkLetter(s, {}), LT.checkLetter(s, {}), '同じ決まり：' + s);
    W._resetSiteConfig();
    const store = new Map();
    const kv = { get: async (k) => (store.has(k) ? store.get(k) : null), put: async (k, v) => { store.set(k, v); }, delete: async (k) => { store.delete(k); }, list: async ({ prefix }) => ({ keys: [...store.keys()].filter((k) => k.startsWith(prefix)).map((name) => ({ name })), list_complete: true }) };
    const QT = 'q'.repeat(24), env = { TOWN_KV: kv, DM_QUEUE_TOKEN: QT, SITE_ORIGIN: 'https://isle.example' };
    const realFetch = globalThis.fetch;
    if (W._resetSiteChoices) W._resetSiteChoices();
    const CH = require('fs').readFileSync(require('path').join(ROOT, 'js', 'choices.json'), 'utf8');
    globalThis.fetch = async (u) => (String(u).endsWith('/data/config.json') ? new Response(JSON.stringify({ ...cfg(), mail: { perDay: 2 } }), { status: 200 }) : String(u).endsWith('/js/choices.json') ? new Response(CH, { status: 200 }) : new Response('{}', { status: 404 }));
    const call = async (p, tok, body) => { const r = await W.default.fetch(new Request('https://w.example' + p, { method: body === undefined ? 'GET' : 'POST', headers: tok ? { Authorization: 'Bearer ' + tok } : {}, body: body === undefined ? undefined : JSON.stringify(body) }), env, { waitUntil() {} }); return { status: r.status, j: await r.json().catch(() => null), h: r.headers }; };
    try {
      const ta = await W.issueMe(env, 'alice');
      assert.strictEqual((await call('/mail/send', null, { to: 'bob', text: 'hi' })).status, 401);
      let r0 = await call('/mail/send', ta, { to: 'bob', text: 'hi' }); assert.strictEqual(r0.status, 403); assert.strictEqual(r0.j.error, 'terms', 'きまりに同意するまで送れない');
      assert.strictEqual((await call('/mail/state', ta)).j.terms.agreed, false);
      assert.strictEqual((await call('/mail/agree', ta, { version: 0 })).status, 400, '古い版には同意できない');
      r0 = await call('/mail/agree', ta, { version: W.TERMS_VER }); assert.strictEqual(r0.status, 200); assert.ok(r0.j.terms.at);
      assert.strictEqual(JSON.parse(store.get('tm:alice')).version, W.TERMS_VER, '同意と日時と版を村人ごとに残す');
      assert.strictEqual((await call('/mail/send', ta, { to: 'alice', text: 'hi' })).j.error, 'to', '自分あてはだめ');
      for (const bad of ['ばか', 'あ'.repeat(81), 'やあ']) assert.strictEqual((await call('/mail/send', ta, { to: 'bob', text: bad })).j.error, 'choice', '自由記入は送れない（チャットと同じ一覧の言葉だけ）：' + bad);
      assert.strictEqual((await call('/mail/send', ta, { to: 'bob', text: 'やあ', gift: 'iron_sword' })).j.error, 'gift');
      let r = await call('/mail/send', ta, { to: 'bob', text: ' おはよう ', gift: 'apple' });
      assert.strictEqual(r.status, 200); assert.strictEqual(r.j.letter.text, 'おはよう'); assert.strictEqual(r.j.left, 1);
      assert.strictEqual(r.h.get('Access-Control-Allow-Origin'), 'https://isle.example');
      assert.strictEqual((await call('/mail/send', ta, { to: 'carol', text: 'また明日', gift: 'bench' })).j.left, 0);
      r = await call('/mail/send', ta, { to: 'carol', text: 'ばいばい' }); assert.strictEqual(r.status, 429); assert.strictEqual(r.j.error, 'limit');
      r = await call('/mail/state', ta); assert.strictEqual(r.j.mail.sent.length, 2); assert.strictEqual(r.j.mail.left, 0); assert.strictEqual(r.j.decor, null);
      assert.strictEqual((await call('/me/decor', ta, { out: [['rocket', 0, 0, 0]], in: [] })).status, 400, '知らない飾り');
      assert.strictEqual((await call('/me/decor', ta, { out: [['bench', 0, 0, 9]], in: [] })).status, 400, '向きは 0〜3');
      r = await call('/me/decor', ta, { out: [['bench', 0, 0, 1]], in: [['rug', 0, 0, 0]] }); assert.strictEqual(r.status, 200);
      const op = await W.default.fetch(new Request('https://w.example/mail/send', { method: 'OPTIONS' }), env, {}); assert.strictEqual(op.status, 204);
      // 通報：同じ人は 1 回。ほかの人の分は足す
      const tb = await W.issueMe(env, 'bob');
      assert.strictEqual((await call('/mail/report', ta, { id: '../x' })).status, 400);
      assert.strictEqual((await call('/mail/report', ta, { id: 'v5-1' })).j.n, 1);
      assert.strictEqual((await call('/mail/report', ta, { id: 'v5-1' })).j.n, 1, '同じ人は 1 回');
      assert.strictEqual((await call('/mail/report', tb, { id: 'v5-1' })).j.n, 2);
      r = await call('/play/pull?days=1', QT);
      const d = W.jstDate();
      assert.strictEqual(r.j.reports['v5-1'], 2); assert.strictEqual(r.j.terms.alice.version, W.TERMS_VER);
      const PL0 = require(path.join(ROOT, 'tools', 'play.js')).clean(r.j);
      assert.strictEqual(PL0.reports['v5-1'], 2); assert.strictEqual(PL0.terms.alice.version, W.TERMS_VER);
      assert.strictEqual(r.j.mail[d].alice.length, 2); assert.deepStrictEqual(r.j.decor.alice.out, [['bench', 0, 0, 1]]);
      const PL = require(path.join(ROOT, 'tools', 'play.js'));
      const cl = PL.clean({ ...r.j, mail: { ...r.j.mail, bad: {} }, decor: { ...r.j.decor, '../x': { out: [] } } });
      assert.deepStrictEqual(Object.keys(cl.mail), [d]); assert.deepStrictEqual(Object.keys(cl.decor), ['alice']);
      assert.strictEqual(cl.mail[d].alice[0].gift, 'apple');
      assert.ok(!('mail' in PL.clean({ days: {} })), '手紙がない時は前と同じ形');
    } finally { globalThis.fetch = realFetch; W._resetSiteConfig(); }
  });

  at('手紙のきまり（同意書）と通報：版がそろう・terms.html の中身・通報で隠す・運営が消す・止める', async () => {
    const TM = await imp('js/terms.js'), W = await imp('tools/webhook/worker.mjs');
    assert.strictEqual(W.TERMS_VER, TM.TERMS_VERSION, '版は js/terms.js と Worker で同じ');
    assert.ok(TM.agreedOk({ version: TM.TERMS_VERSION }) && !TM.agreedOk({ version: TM.TERMS_VERSION - 1 }) && !TM.agreedOk(null), '版が上がったら同意し直す');
    const h = fs.readFileSync(path.join(ROOT, 'terms.html'), 'utf8');
    for (const w of ['公開', '悪口', '住所', '電話', '学校', 'SNS', '会う約束', '宣伝', '消したり', '送れないように', '13 歳', 'おうちの人', 'Instagram の DM', '出会うための場所ではありません', '連絡先', 'いやがらせ', 'えっちな話', 'なりすます', 'お金のやりとり', '第 2 版']) assert.ok(h.includes(w), 'terms.html：' + w);
    assert.ok(TM.TERMS_VERSION >= 2 && TM.TERMS_POINTS.some((s) => /出会うための場所ではありません/.test(s) && /連絡先/.test(s)) && TM.TERMS_POINTS.some((s) => /なりすまし/.test(s) && /お金/.test(s)), '短いきまりにも出会い・不適切なことの禁止');
    // 出会い・連絡先の交換につながる言葉ははじく（ふつうの言葉は通す）。Worker も同じ
    const LT2 = await imp('js/letters.js');
    for (const s of ['LINE交換しよ', 'ライン教えて', 'カカオやってる？', '今度会おうよ', 'どこで会える？', '裏垢あるよ', 'オフ会しない？', 'ディスコードで話そ', 'パパ活', '連絡先おしえて']) { assert.strictEqual(LT2.checkLetter(s, {}).error, 'ng', s); assert.strictEqual(W.checkLetter(s, {}).error, 'ng', 'worker：' + s); }
    for (const s of ['オンラインで遊んだ', 'スタートラインに立った', 'カカオ豆のチョコ', 'また島で遊ぼうね', 'あえていうなら']) { assert.ok(LT2.checkLetter(s, {}).ok, s); assert.ok(W.checkLetter(s, {}).ok, 'worker：' + s); }
    assert.ok(!/マイクラ|マインクラフト/.test(h));
    // 通報で隠す・運営の道具
    const MAIL = require(path.join(ROOT, 'tools', 'mail.js'));
    const S = { config: { mail: { reportHide: 2 } }, mail: { letters: [{ id: 'a1', from: 'x', to: 'y', text: 'ok' }, { id: 'a2', from: 'x', to: 'y', text: 'いや' }], reports: { a1: 1, a2: 2 } } };
    MAIL.applyReports(S);
    assert.ok(!S.mail.letters[0].hidden && S.mail.letters[1].hidden, '通報が reportHide 件で隠す');
    const dir = fs.mkdtempSync(path.join(require('os').tmpdir(), 'town-mail-'));
    fs.writeFileSync(path.join(dir, 'mail.json'), JSON.stringify(S.mail));
    assert.ok(/a2/.test(MAIL.admin(['reported'], dir)));
    assert.ok(/消しました/.test(MAIL.admin(['remove', 'a2'], dir)));
    MAIL.admin(['ban', 'x'], dir);
    const M = JSON.parse(fs.readFileSync(path.join(dir, 'mail.json'), 'utf8'));
    assert.deepStrictEqual(M.letters.map((L) => L.id), ['a1']); assert.deepStrictEqual(M.banned, ['x']);
    assert.ok(/つかい方/.test(MAIL.admin(['remove', '../x'], dir)));
    fs.rmSync(dir, { recursive: true, force: true });
    // ページ：同意するまで書く所を出さない・通報ボタン
    const mp = fs.readFileSync(path.join(ROOT, 'js', 'boardfeed.js'), 'utf8');
    assert.ok(/\/mail\/agree/.test(mp) && /tos\.html/.test(mp) && /\/board\/report/.test(mp)); // 掲示板は町の左下のチャット欄（同意は /mail/agree・通報は /board/report）
    assert.ok(/class="lrep"/.test(fs.readFileSync(path.join(ROOT, 'js', 'letterview.js'), 'utf8')));
  });

  at('家を飾る「近日公開」（config.decor.enabled false）：飾りは手に入らず、家の中はもとからある家具・手紙はそのまま', async () => {
    const DC = await imp('js/decor.js');
    const DEC = require(path.join(ROOT, 'tools', 'decor.js'));
    const MAIL = require(path.join(ROOT, 'tools', 'mail.js'));
    const c = cfg();
    assert.strictEqual(c.decor.enabled, false, '今は近日公開'); assert.ok(/島がもっと大きく/.test(c.decor.openNote));
    assert.ok(!DC.decorOn(c) && DC.decorOn({ ...c, decor: { ...c.decor, enabled: true } }) && DC.decorOn({}), 'enabled を書かなければ開いている');
    assert.ok(DC.soonBadge(c).includes('近日') && DC.soonBadge({}) === '');
    // 家の飾り：閉じている間は、持っている飾りでなく、もとからある家具（外は何もなし）
    const look = c.buildings.house.look, b = { id: 'h1', x: 0, z: 0, rot: 0 };
    const res = [{ key: 'a' }], decor = { a: { own: { lantern: 1, plant: 1 }, out: [['lantern', 0, 0, 0]], in: [['plant', 0, 0, 0]] } };
    const off = DC.homeLayoutFor(b, look, res, decor, c), on = DC.homeLayoutFor(b, look, res, decor, { ...c, decor: { enabled: true } });
    assert.deepStrictEqual(off.out, []); assert.deepStrictEqual(off.in.map((e) => e[0]).sort(), ['bed', 'chest'], 'ベッドとその人のチェストだけ'); assert.ok(off.in.every((e) => e[4] === 'a'));
    assert.strictEqual(off.in.length, DC.cleanLayout('in', DC.BASIC_ROOM, look).length, '入る物はみな置ける');
    assert.deepStrictEqual(on, DC.houseLayout(b, look, res, decor), 'true にすれば今の形');
    // 毎日の更新：釣り・宝探し・行事でも飾りは増えず、web で置いた並べ方も入れない。お礼の手紙に飾りは添えない
    const P = require(path.join(ROOT, 'tools', 'people.js'));
    const mk = (key, name) => ({ key, name, display: name, joinedDay: 0, igId: P.igHash('id-' + key), userHash: P.userHash(name) });
    const villagers = [mk('a', 'alice'), mk('c', 'carol')], life = {};
    for (const v of villagers) life[v.key] = { inv: [{ item: 'apple', n: 2 }, null, null], slots: 3, diary: [{ day: 5, text: '' }], home: null };
    const S = { config: c, villagers, life, state: { day: 5, date: '2026-12-01' }, history: [{ day: 5, kind: 'festival', event: 'winter', text: '島の行事', who: ['a', 'c'] }], world: { buildings: [] }, social: { pairs: {} }, mail: null, decor: { a: { own: { lantern: 1 }, out: [], in: [], got: [], earned: [] } }, inbox: { joinComments: [] } };
    const play = { days: { '2026-11-30': { a: { catches: [['fish_aji', 20]], chores: 9, treasure: true } } }, mail: { '2026-11-30': { a: [{ id: 'W1', to: 'c', text: 'りんごをどうぞ', gift: 'apple' }, { id: 'W2', to: 'c', text: 'ランタンをどうぞ', gift: 'lantern' }] } }, decor: { a: { out: [['lantern', 0, 0, 0]], in: [], at: '2026-11-30T10:00:00Z' } }, terms: { a: { version: 99, at: '2026-11-30T09:00:00Z' } } };
    const before = JSON.stringify(S.decor);
    DEC.stepDecor(S, { day: 5, play });
    let n = 0; const R = () => ((n = (n * 9301 + 49297) % 233280) / 233280);
    MAIL.stepMail(S, { day: 5, play, since: Date.parse('2026-11-30T00:00:00Z'), R });
    assert.strictEqual(JSON.stringify(S.decor), before, '飾りは増えも減りもしない（データはそのまま残る）');
    const L = S.mail.letters;
    assert.ok(L.some((x) => x.id === 'wW1' && x.gift === 'apple'), '手紙と持ち物の添え物はそのまま');
    assert.ok(!L.some((x) => x.id === 'wW2' && x.gift), '飾りは添えられない');
    assert.ok(L.some((x) => x.kind === 'thanks') && !L.some((x) => x.decor) && !L.some((x) => /飾り/.test(x.text)), 'お礼の手紙に飾りは添えない');
    // ページ：閉じている間は案内カード（置き場・持ち物・保存は出さない）。「近日」の印
    const hp = fs.readFileSync(path.join(ROOT, 'js', 'homepage.js'), 'utf8');
    assert.ok(/if \(!decorOn\(config\)\) \{ soonPage/.test(hp) && /soon-card/.test(hp) && /decorSoonText/.test(hp) && /visitcards/.test(hp));
    for (const f of ['js/mepost.js']) assert.ok(/soonBadge\(/.test(fs.readFileSync(path.join(ROOT, f), 'utf8')), f);
    for (const f of ['js/decor3d.js', 'js/visit3d.js']) assert.ok(/homeLayoutFor\(/.test(fs.readFileSync(path.join(ROOT, f), 'utf8')), f);
  });

  at('家ができた時の家具：住む人 1 人ごとにベッド 1 つとその人のチェスト 1 つだけ（家・小屋・宿、4 人まで。重ならない・扉の前はあける・飾りを開いても同じ）', async () => {
    const DC = await imp('js/decor.js');
    const DEC = require(path.join(ROOT, 'tools', 'decor.js'));
    const c = cfg();
    assert.ok(DC.isDecor('chest') && DC.DECOR.chest.place === 'in' && !Object.keys(DC.EARN).some((w) => DC.poolOf(w).includes('chest')), 'チェストは家の中の物で、活動では手に入らない');
    const four = ['a', 'b', 'c', 'd'].map((key, i) => ({ key, joinedDay: i }));
    for (const type of ['house', 'hut', 'inn']) {
      const look = c.buildings[type].look, cap = c.buildings[type].cap, g = DC.inGrid(look), b = { id: 'h-' + type, x: 0, z: 0, rot: 0 };
      for (let n = 1; n <= Math.min(4, cap); n++) {
        const res = four.slice(0, n);
        for (const conf of [c, { ...c, decor: { enabled: true } }]) {
          const lay = DC.homeLayoutFor(b, look, res, {}, conf);
          assert.deepStrictEqual(lay.out, [], type + '：庭には何も置かない');
          for (const v of res) assert.deepStrictEqual(lay.in.filter((e) => e[4] === v.key).map((e) => e[0]).sort(), ['bed', 'chest'], `${type} ${n} 人：${v.key} はベッドとチェストだけ`);
          assert.strictEqual(lay.in.length, n * 2, type + '：ほかの家具はない');
          assert.strictEqual(DC.cleanLayout('in', lay.in, look).length, lay.in.length, type + '：重ならない・はみ出さない・扉の前に置かない');
          for (const [id, i, j, r] of lay.in) for (const [a, k] of DC.cellsOf(id, i, j, r)) assert.ok(!(k >= g.rows - 2 && Math.abs(g.x0 + a * g.cell) < 0.6), type + '：扉の前の通り道はあける');
          // チェストはその人のベッドの頭の横
          for (const v of res) { const bd = lay.in.find((e) => e[4] === v.key && e[0] === 'bed'), ch = lay.in.find((e) => e[4] === v.key && e[0] === 'chest'); assert.ok(ch[1] === bd[1] + 1 && ch[2] === bd[2], type + '：チェストはベッドの頭の横'); }
        }
      }
    }
    // 飾りを開いた時：まだ並べていない人（データなし・in が null）はベッドとチェスト、並べた人はその並べ方
    const look = c.buildings.house.look, b = { id: 'h1', x: 0, z: 0, rot: 0 }, on = { ...c, decor: { enabled: true } };
    const hl = DC.homeLayoutFor(b, look, four.slice(0, 2), { a: { own: { plant: 1 }, out: [], in: [['plant', 0, 0, 0]] }, b: { own: { ...DC.STARTER_OWN }, out: [], in: null } }, on);
    assert.deepStrictEqual(hl.in.filter((e) => e[4] === 'a').map((e) => e[0]), ['plant']);
    assert.deepStrictEqual(hl.in.filter((e) => e[4] === 'b').map((e) => e[0]).sort(), ['bed', 'chest']);
    assert.ok(!hl.in.some((e, k) => hl.in.some((f, m) => m !== k && DC.DECOR[e[0]].layer === DC.DECOR[f[0]].layer && DC.cellsOf(e[0], e[1], e[2], e[3]).some(([x, y]) => DC.cellsOf(f[0], f[1], f[2], f[3]).some(([p, q]) => p === x && q === y)))), '先の人の物と重ならない');
    // 毎日の更新：はじめての人の飾りのデータは、ベッドとチェストを持っていて in は null のまま（並べていない）。チェストは人にあげられない
    const P = require(path.join(ROOT, 'tools', 'people.js'));
    const mk = (key, name) => ({ key, name, display: name, joinedDay: 0, igId: P.igHash('id-' + key), userHash: P.userHash(name) });
    const villagers = [mk('a', 'alice'), mk('c', 'carol')], life = {};
    for (const v of villagers) life[v.key] = { inv: [], slots: 3, diary: [{ day: 5, text: '' }], home: null };
    const S = { config: on, villagers, life, state: { day: 5, date: '2026-12-01' }, history: [], world: { buildings: [] }, decor: {} };
    DEC.stepDecor(S, { day: 5, play: { days: { '2026-11-30': { a: { treasure: true } } } } });
    assert.deepStrictEqual(S.decor.a.own.bed >= 1 && S.decor.a.own.chest, 1, 'ベッドとチェストを持っている');
    assert.strictEqual(S.decor.a.in, null, 'まだ並べていない');
    assert.strictEqual(DEC.give(S, 'a', 'c', 'chest', 5), false, 'その人のチェストはあげられない');
    // 小屋（js/hutrooms.js）：住む人の部屋にだけチェスト。ほかの家具（机・いす・棚）は作らない
    const hr = fs.readFileSync(path.join(ROOT, 'js', 'hutrooms.js'), 'utf8');
    assert.ok(/chest\(scene, r\.chest\.x, r\.chest\.z\)/.test(hr) && /if \(!v\) return;\s*\n\s*chest\(/.test(hr), '住む人の部屋にチェスト');
    assert.ok(!/function (desk|chair|shelf)\(/.test(hr), 'ほかの家具はない');
  });

  t('手紙と家の飾り：ページ・3D のファイル・言葉の決まり', () => {
    const files = ['mail.html', 'home.html', 'js/letters.js', 'js/decor.js', 'js/decor3d.js', 'js/mailbox3d.js', 'js/homepage.js', 'js/homedata.js', 'js/letterview.js', 'js/mepost.js', 'js/villagerhome.js', 'tools/mail.js', 'tools/decor.js', 'css/home.css'];
    const all = files.map((f) => fs.readFileSync(path.join(ROOT, f), 'utf8')).join('\n');
    assert.ok(!/マイクラ|マインクラフト/.test(all), '作品の名前を入れない');
    { const h = fs.readFileSync(path.join(ROOT, 'home.html'), 'utf8'); assert.ok(/noindex/.test(h) && /css\/home\.css/.test(h)); }
    { const h = fs.readFileSync(path.join(ROOT, 'mail.html'), 'utf8'); assert.ok(/noindex/.test(h) && /location\.replace\('index\.html'/.test(h) && !/mailpage\.js/.test(h), '手紙のページは町の画面へ送るだけ'); }
    const town = fs.readFileSync(path.join(ROOT, 'js', 'town.js'), 'utf8');
    assert.ok(/loadHomeDecor\(D\)/.test(town) && /homeDecorSolids\(HD\)/.test(town) && /addHomeDecor\(scene, HD/.test(town), '町の画面は 3 つ呼ぶだけ');
    assert.ok(/decorOn\(D\.config\) \? await loadHomeDecor\(D\) : \{ homes: \[\] \}/.test(town), '家の飾りが休みの間は、町に郵便受けも飾りも出さない');
    const sim = fs.readFileSync(path.join(ROOT, 'tools', 'sim.js'), 'utf8');
    assert.ok(/require\('\.\/decor'\)\.stepDecor/.test(sim) && /require\('\.\/mail'\)\.stepMail/.test(sim) && /write\('mail\.json'/.test(sim));
    const yml = fs.readFileSync(path.join(ROOT, '.github', 'workflows', 'daily.yml'), 'utf8');
    assert.ok(/tools\/play\.js pull/.test(yml) && /data\/mail\.json/.test(yml));
    const vh = fs.readFileSync(path.join(ROOT, 'villager.html'), 'utf8');
    assert.ok(!/id="mailsec"/.test(vh) && !/id="homesec"/.test(vh), '村人のページに手紙と家（飾り）の欄はない');
  });

  t('村人のページ：消した項目・「…」で開く（仲のよい人 3 人・日記 2 日〔開いて 3 日〕・熟練度 1 行）・手紙の入口をなくす', () => {
    const vh = fs.readFileSync(path.join(ROOT, 'villager.html'), 'utf8'), vj = fs.readFileSync(path.join(ROOT, 'js', 'villager.js'), 'utf8');
    for (const s of ['最近の立ち話', 'id="talks"', '建てるのに関わった建物', 'id="built"', '手紙']) assert.ok(!vh.includes(s), 'villager.html に ' + s + ' がない');
    for (const s of ["['今日の気分'", "['最初の道具'", "['今日のごはん'", "getElementById('talks')", "getElementById('built')", 'villagerhome.js']) assert.ok(!vj.includes(s), 'villager.js に ' + s + ' がない');
    assert.ok(/export const moreHtml = /.test(vj) && /<summary aria-label="\$\{label\}を見る">…<\/summary>/.test(vj), '「…」を押すと開く');
    assert.ok(/fr\.slice\(0, 3\)/.test(vj) && /moreHtml\(fr\.slice\(3\)/.test(vj), '仲のよい人は 3 人。残りは「…」');
    assert.ok(/if \(i < 3\) \{ ul\.append\(li\); return; \}/.test(vj), '関係も 3 人。残りは「…」');
    assert.ok(/reverse\(\)\.slice\(0, 3\)/.test(vj) && /dl\.slice\(0, 2\)/.test(vj) && /dl\.slice\(2\)/.test(vj), '日記は 2 日、開いて 3 日まで');
    assert.ok(/ord\.slice\(0, 1\)/.test(vj) && /moreHtml\(`<ul class="sk-list">\$\{ord\.slice\(1\)/.test(vj), '熟練度は 1 行。残りは「…」');
    // 「…」のボタンは 1 行（折り返さない）
    const css = fs.readFileSync(path.join(ROOT, 'css', 'style.css'), 'utf8');
    assert.ok(/\.vmore > details > summary \{[^}]*white-space: nowrap/.test(css));
    // 手紙の入口：自分の村人の郵便受け・家を飾るページのボタン・手紙のページ
    const me = fs.readFileSync(path.join(ROOT, 'js', 'me.js'), 'utf8'), hp = fs.readFileSync(path.join(ROOT, 'js', 'homepage.js'), 'utf8');
    assert.ok(!/import\('\.\/mepost\.js'\)/.test(me) && !/id="mepost"/.test(me), '自分の村人に郵便受けを出さない');
    assert.ok(!/mail\.html/.test(hp), '家を飾るページから手紙へのボタンはない');
    for (const f of fs.readdirSync(ROOT).filter((f) => f.endsWith('.html') && f !== 'mail.html' && f !== 'terms.html')) assert.ok(!/href="mail\.html/.test(fs.readFileSync(path.join(ROOT, f), 'utf8')), f + ' に手紙へのリンクがない');
    const cfg = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'config.json'), 'utf8'));
    assert.ok(cfg.decor && cfg.decor.enabled === false, '家の飾りは休み（1 軒 4〜8 人になったため）');
  });

  t('小屋の自動追加：はじまり島がうまったら、橋のかかった島の区画へ（先に開いた島から・橋のたもとに近い順・開いていない島には建てない）', () => {
    const IL = require(path.join(ROOT, 'tools', 'island_layout.js'));
    const world = {
      islands: [{ id: 'main', x: 0, z: 0, r: 55 }, { id: 'north', x: 0, z: -100, r: 32, open: 4 }, { id: 'iwa', x: 100, z: 0, r: 30, open: 8 }, { id: 'kame', x: -100, z: 0, r: 30, open: 0 }],
      bridges: [{ id: 'north', to: 'north', a: { x: 0, z: -55 }, b: { x: 0, z: -72 }, built: 3 }, { id: 'iwa', to: 'iwa', a: { x: 55, z: 0 }, b: { x: 72, z: 0 }, built: 8 }],
      plots: [{ x: 10, z: 10 }, { x: -12, z: -110, island: 'north' }, { x: 12, z: -90, island: 'north' }, { x: 85, z: 10, island: 'iwa' }, { x: -80, z: 0, island: 'kame' }, { x: 0, z: -86, island: 'north' }],
      buildings: [],
    };
    const p1 = IL.islandHutPlot(world, new Set());
    assert.strictEqual(p1.plot, 2, '北の島の、橋のたもとに近い区画から');
    world.buildings.push({ x: p1.x, z: p1.z, plot: 2 });
    assert.strictEqual(IL.islandHutPlot(world, new Set([2])).plot, 1);
    world.buildings.push({ x: -12, z: -110, plot: 1 }); // (0, -86) は橋から島のまん中への道の上なので空けたまま
    assert.strictEqual(IL.islandHutPlot(world, new Set([1, 2])).plot, 3, '北の島がうまったら次に開いた島');
    assert.strictEqual(IL.islandHutPlot(world, new Set([1, 2, 3])), null, '開いていない島には建てない');
    const sim = fs.readFileSync(path.join(ROOT, 'tools', 'sim.js'), 'utf8');
    assert.ok(/islandHutPlot\(world, used/.test(sim), 'sim の autoHut が使う');
  });

  t('橋の向こうの島の通りの町：大通りと横の道・家は道の両側に交互・道を向く・重ならない・前の輪の区画から直す', () => {
    const IL = require(path.join(ROOT, 'tools', 'island_layout.js'));
    const isl = { id: 'north', x: 0, z: -104, r: 32, open: 4 };
    const world = { islands: [{ id: 'main', x: 0, z: 0, r: 55 }, isl], bridges: [{ id: 'north', to: 'north', a: { x: 0, z: -55 }, b: { x: 0, z: -73 }, w: 3.4, built: 3 }], plots: [{ x: 1, z: 1 }, { x: 5, z: -100, island: 'north' }], buildings: [], trees: [{ x: 0, z: -95 }, { x: 20, z: -80 }], rocks: [] };
    IL.relayoutIslands(world);
    assert.ok(isl.street && isl.street.lines.length === 2, '大通りと横の道');
    const ps = world.plots.filter((p) => p.island === 'north');
    assert.ok(ps.length >= 8, '区画 ' + ps.length);
    assert.strictEqual(world.plots[1].island, 'north', '前の区画の番号を使い回す');
    const sd = (a, b, p) => { const vx = b.x - a.x, vz = b.z - a.z, u = Math.max(0, Math.min(1, ((p.x - a.x) * vx + (p.z - a.z) * vz) / (vx * vx + vz * vz))); return Math.hypot(a.x + vx * u - p.x, a.z + vz * u - p.z); };
    for (const p of ps) {
      assert.ok(isl.street.lines.every(([a, b]) => sd(a, b, p) >= 6.2), '道にかからない');
      assert.ok(ps.every((q) => q === p || Math.hypot(q.x - p.x, q.z - p.z) >= 9.5), '家どうし重ならない');
      const f = { x: p.x + Math.sin(p.rot) * 6.3, z: p.z + Math.cos(p.rot) * 6.3 };
      assert.ok(isl.street.lines.some(([a, b]) => sd(a, b, f) < 0.6), '扉は道を向く');
    }
    assert.ok(!world.trees.some((t) => t.z === -95), '大通りの上の木はどける');
    world.buildings.push({ x: ps[0].x, z: ps[0].z, plot: 1 });
    const before = JSON.stringify(world.plots);
    delete isl.street; IL.relayoutIslands(world);
    assert.strictEqual(JSON.stringify(world.plots), before, '家が建った島は直さない');
  });
};

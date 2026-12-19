'use strict';
// 島スロット「ヤシの実セブン」（slot.html・ためし・管理者だけ）：払い戻し 95〜98%・当たりは受け口が決める・当たりの時だけそろって見える・メダル不足・管理者だけ
const fs = require('fs');
const path = require('path');
const assert = require('assert');

module.exports = function slotTests({ t, at, ROOT }) {
  const imp = (f) => import(require('url').pathToFileURL(path.join(ROOT, f)).href);
  const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');

  at('島スロット：受け口と画面の決まりは同じ数・同じ引き方、払い戻しは 95〜98%（式とたくさん回した数）', async () => {
    const W = await imp('tools/webhook/worker.mjs'), R = await imp('js/slot/rules.js');
    assert.deepStrictEqual(W.SLOT_DEF, R.DEF, '受け口の SLOT_DEF と rules の DEF は同じ');
    const cfg = JSON.parse(read('data/config.json'));
    assert.strictEqual(cfg.slot.on, false, 'みんなにはまだ出さない');
    const S = R.slotCfg(cfg.slot), SW = W.slotCfg(cfg.slot);
    assert.deepStrictEqual(SW, S, 'config の読み方も同じ');
    const r0 = R.rtp(S); assert.ok(r0 >= 0.95 && r0 <= 0.98, '式の払い戻し ' + r0);
    for (const bet of [1, 3]) {
      let seed = 11 + bet; const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
      let s2 = 99 + bet; const rnd2 = () => { s2 = (s2 * 16807) % 2147483647; return s2 / 2147483647; };
      let st = {}, stW = {}, inn = 0, out = 0;
      for (let i = 0; i < 400000; i++) {
        const a = R.spin(S, st, bet, rnd);
        if (i < 20000) { const b = W.slotSpin(SW, stW, bet, rnd2); stW = b.st; }
        st = a.st; inn += a.cost; out += a.win;
      }
      const v = out / inn; assert.ok(v >= 0.95 && v <= 0.98, `BET ${bet} を 40 万回：払い戻し ${v.toFixed(4)}`);
    }
    { let a = 5, b = 5; const ra = () => { a = (a * 16807) % 2147483647; return a / 2147483647; }, rb = () => { b = (b * 16807) % 2147483647; return b / 2147483647; };
      let sa = {}, sb = {}; for (let i = 0; i < 20000; i++) { const x = R.spin(S, sa, 3, ra), y = W.slotSpin(SW, sb, 3, rb); assert.deepStrictEqual(y, x, '同じ乱数なら同じ結果'); sa = x.st; sb = y.st; } }
  });

  at('島スロット：止まった見た目は受け口の当たりだけ（はずれはどのラインもそろわない・BIG は色も合う）', async () => {
    const R = await imp('js/slot/rules.js');
    let seed = 3; const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
    for (const flag of ['none', 'rpl', 'bud', 'che', 'bel', 'sui', 'big', 'reg']) for (const bet of [1, 2, 3]) for (let n = 0; n < 30; n++) {
      const sub = flag === 'big' ? (n % 2 ? 'r' : 'b') : '', order = [[0, 1, 2], [2, 1, 0], [1, 0, 2]][n % 3], fixed = [null, null, null];
      for (const r of order) fixed[r] = R.stopAt(r, Math.floor(rnd() * R.N), fixed, bet, flag, sub);
      assert.ok(R.fits(fixed, bet, flag, sub), `${flag} BET${bet} ${fixed}`);
      const w = R.judge(fixed, bet);
      if (flag === 'none') assert.strictEqual(w.length, 0, 'はずれはそろわない');
      else assert.ok(w.length && w.every((x) => x.flag === flag), 'そろうのは当たりの物だけ');
    }
  });

  at('島スロット：受け口（メダルを引いて払い出しを足す・メダル不足・リプレイはただ・連打・1 日の数・staff 以外は断る・書くのは 1 回）', async () => {
    const W = await imp('tools/webhook/worker.mjs');
    W._resetSiteConfig(); W._resetSiteFiles();
    const config = JSON.parse(read('data/config.json'));
    const store = new Map(); let puts = [];
    const kv = { get: async (k) => (store.has(k) ? store.get(k) : null), put: async (k, v) => { puts.push(k); store.set(k, v); }, delete: async (k) => { store.delete(k); }, list: async ({ prefix }) => ({ keys: [...store.keys()].filter((k) => k.startsWith(prefix)).map((name) => ({ name })), list_complete: true }) };
    const cfg = { ...config, coin: { ...(config.coin || {}), on: true }, slot: { on: false, perDay: 5 } };
    const life = { bob: { level: 3, slots: 8, coin: 1000, inv: [] }, amy: { level: 3, slots: 8, coin: 500, inv: [] } };
    const realFetch = globalThis.fetch;
    globalThis.fetch = async (url) => { const u = String(url); if (u.endsWith('/data/config.json')) return new Response(JSON.stringify(cfg), { status: 200 }); if (u.endsWith('/data/life.json')) return new Response(JSON.stringify(life), { status: 200 }); return new Response('{}', { status: 404 }); };
    try {
      let seq = []; const env = { TOWN_KV: kv, DM_QUEUE_TOKEN: 'q'.repeat(24), SITE_ORIGIN: 'https://isle.example', META_APP_SECRET: 's'.repeat(16), _rnd: () => (seq.length ? seq.shift() : 0.99) };
      store.set('staff:bob', JSON.stringify({ v: 'bob' }));
      const tb = await W.issueMe(env, 'bob', Date.parse('2026-12-19T03:00:00Z')), ta = await W.issueMe(env, 'amy', Date.parse('2026-12-19T03:00:00Z'));
      let now = Date.parse('2026-12-19T04:00:00Z');
      const call = (tok, body) => W.playApi(new Request('https://w.example/play/coin', { method: 'POST', headers: { Authorization: 'Bearer ' + tok, 'Content-Type': 'application/json' }, body: JSON.stringify(body) }), env, now).then(async (r) => ({ status: r.status, j: await r.json() }));
      assert.strictEqual((await call(ta, { t: 'slot', act: 'hi' })).status, 403, 'staff でない人は断る');
      assert.strictEqual((await call(ta, { t: 'slot', bet: 1 })).status, 403);
      const hi = await call(tb, { t: 'slot', act: 'hi' }); assert.strictEqual(hi.status, 200); assert.strictEqual(hi.j.slot.medals, 0);
      assert.ok(!puts.some((k) => k.startsWith('mt:')), 'hi は書かない');
      const no = await call(tb, { t: 'slot', bet: 1 }); assert.strictEqual(no.status, 400, 'メダルが足りない'); assert.ok(/メダルが足りない/.test(no.j.error));
      assert.strictEqual((await call(tb, { t: 'slot', bet: 4 })).status, 400, 'BET は 1〜3');
      const buy = await call(tb, { t: 'slot', act: 'buy', n: 1 }); assert.strictEqual(buy.status, 200); assert.strictEqual(buy.j.slot.medals, 10, '島コイン 100 でメダル 10（塔と同じ）');
      // はずれ：3 枚へる。書くのは mt: を 1 回
      now += 2000; puts = []; seq = [0.99];
      const a = await call(tb, { t: 'slot', bet: 3 }); assert.strictEqual(a.status, 200); assert.strictEqual(a.j.slot.flag, 'none'); assert.strictEqual(a.j.slot.medals, 7);
      assert.deepStrictEqual(puts.filter((k) => k.startsWith('mt:')), ['mt:bob'], '1 回に書くのは 1 回');
      // 連打は断る
      assert.strictEqual((await call(tb, { t: 'slot', bet: 1 })).status, 429);
      // リプレイ（受け口が引く。画面の言うことは使わない）→ 次はただ
      now += 2000; seq = [0]; const rp = await call(tb, { t: 'slot', bet: 2, flag: 'big', win: 999 }); assert.strictEqual(rp.j.slot.flag, 'rpl'); assert.strictEqual(rp.j.slot.medals, 5); assert.strictEqual(rp.j.slot.rp, 2);
      now += 2000; seq = [0.99]; const fr = await call(tb, { t: 'slot', bet: 3 }); assert.strictEqual(fr.j.slot.free, true); assert.strictEqual(fr.j.slot.bet, 2); assert.strictEqual(fr.j.slot.medals, 5, 'リプレイの次はメダルがへらない');
      // BIG：15 × 枚数を足してボーナス 20 回
      now += 2000; seq = [(8978 + 4588 + 1966 + 1311 + 524 + 1) / 65536, 0.1]; const bg = await call(tb, { t: 'slot', bet: 3 });
      assert.strictEqual(bg.j.slot.flag, 'big'); assert.strictEqual(bg.j.slot.sub, 'r'); assert.strictEqual(bg.j.slot.win, 45); assert.strictEqual(bg.j.slot.medals, 5 - 3 + 45); assert.strictEqual(bg.j.slot.bg, 20);
      // 1 日の数（perDay 5）
      now += 2000; seq = [0.99]; await call(tb, { t: 'slot', bet: 1 });
      now += 2000; const lim = await call(tb, { t: 'slot', bet: 1 }); assert.strictEqual(lim.status, 429); assert.strictEqual(lim.j.error, 'limit');
      // 塔と同じメダル
      const mt = await call(tb, { t: 'mtower', act: 'hi' }); assert.strictEqual(mt.j.mtower.medals, JSON.parse(store.get('mt:bob')).m, 'メダルは塔と同じ所');
    } finally { globalThis.fetch = realFetch; }
  });

  t('島スロット：管理者だけ（config.slot.on は false）・遊ぶのタイルから slot.html・ページはログインの関所・絵はドット・まねしない', () => {
    const cfgTxt = read('data/config.json');
    assert.ok(/"slot": \{ "on": false, "note": "/.test(cfgTxt), 'みんなにはまだ出さない');
    const m = read('js/play/main.js');
    assert.ok(/const slotOn = !guest && \(bagStaff \|\| !!\(config\.slot && config\.slot\.on\)\)/.test(m) && /\.\.\.\(slotOn \? \['slot'\] : \[\]\)/.test(m) && /if \(k === 'slot'\) \{ location\.assign\('slot'\); return; \}/.test(m), 'タイルは管理者だけ');
    const h = read('slot.html'); assert.ok(/<script src="js\/loginwall\.js"><\/script>/.test(h) && /js\/slot\/app\.js/.test(h) && /viewport-fit=cover/.test(h) && /history\.replaceState/.test(h));
    const a = read('js/slot/app.js'); assert.ok(/W\.me\.staff/.test(a) && /config\.slot/.test(a) && /showLocked/.test(a) && /t: 'slot', act: 'hi'/.test(a));
    const g = read('js/slot/game.js');
    assert.ok(/t: 'slot', bet: b/.test(g) && /act: 'buy'/.test(g) && /R\.stopAt\(/.test(g) && !/localStorage/.test(g), '当たりとメダルは受け口');
    assert.ok(/imageSmoothingEnabled = false/.test(g) && /image-rendering:pixelated/.test(g), '図柄はドット絵');
    assert.ok(/height:100dvh/.test(g) && /white-space:nowrap/.test(g), 'スマホは高さいっぱい・文字は 1 行');
    const dot = read('js/play/coinpanel.js').match(/const MS_COIN_SVG = "([^"]+)"/)[1]; assert.ok(g.includes(encodeURIComponent(dot)), '島コインの絵はガチャのドット絵');
    assert.ok(/cutIn\(\)/.test(g) && /A_Air_Bass/.test(g) && /C_Shutter_Bass/.test(g) && /F01_LockOn/.test(g), '音は本人の素材');
    for (const f of ['slot.html', 'js/slot/app.js', 'js/slot/game.js', 'js/slot/rules.js']) assert.ok(!/マイクラ|マインクラフト|ジャグラー|北斗|アイムジャグラー/.test(read(f)), f + '：実在の台の名前は使わない');
    for (const f of fs.readdirSync(path.join(ROOT, 'js', 'slot'))) assert.ok(!/fullscreen|ads|banner|popup|track/i.test(f), 'ファイル名');
  });
  at('島スロット：液晶の演出（熱い演出はボーナスの時に多く、はずれではごくたまに・絵は images/slot の小さい webp・最初の読み込みに入れない）', async () => {
    const R = await imp('js/slot/rules.js');
    let seed = 9; const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
    const freq = (flag) => { const c = { hot: 0, chance: 0, '': 0 }; for (let i = 0; i < 100000; i++) c[R.lcdPick(flag, rnd)]++; return c; };
    const n = freq('none'), b = freq('big'); assert.ok(n.hot / 1e5 <= 0.01, 'はずれの熱い演出は 1% 以下 ' + n.hot); assert.ok(b.hot / 1e5 >= 0.5, 'ボーナスの時は半分以上が熱い演出');
    const pB = (R.DEF.p.big + R.DEF.p.reg) / 65536, pN = 1 - Object.values(R.DEF.p).reduce((a, x) => a + x, 0) / 65536;
    assert.ok(pB * 0.55 / (pB * 0.55 + pN * R.LCD_P.none.hot) > 0.35, '熱い演出が出たらボーナスのことが多い');
    const g = read('js/slot/game.js'), sw = read('sw.js');
    for (const k of ['day', 'chance', 'hot', 'win', 'fest']) { const p = path.join(ROOT, 'images', 'slot', k + '.webp'); assert.ok(fs.statSync(p).size <= 150 * 1024, k + ' は 150KB 以下'); assert.ok(!sw.includes('images/slot/' + k), 'sw.js の最初の読み込みに入れない'); }
    assert.ok(/R\.lcdPick\(s\.flag/.test(g) && /sl-lcd/.test(g) && !/video\//.test(g), '場面は受け口の当たりから選ぶ・video/ は使わない');
  });
};

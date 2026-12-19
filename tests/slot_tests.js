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

  at('島スロット：確変（島ラッシュ）は BIG の時に引き、BIG が終わった回に継続バトルの結果（win・lose）を返す・引いたか（kr）は画面に返さない', async () => {
    const W = await imp('tools/webhook/worker.mjs'), R = await imp('js/slot/rules.js'), S = R.slotCfg({});
    let seed = 7; const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
    let st = {}, nB = 0, nW = 0, nL = 0, inRush = 0, rushBonus = 0, normal = 0, normalBonus = 0;
    for (let i = 0; i < 600000; i++) {
      const a = R.spin(S, st, 3, rnd), was = st;
      if (a.flag === 'big') { nB++; assert.ok(a.st.kr === 0 || a.st.kr === 1); }
      if (a.bt === 'win') { nW++; assert.strictEqual(was.kr, 1); assert.strictEqual(a.st.ru, S.rush.games, '勝ちは確変の回数'); assert.strictEqual(was.bk, 'big'); }
      if (a.bt === 'lose') { nL++; assert.strictEqual(was.kr, 0); assert.strictEqual(a.st.ru, 0); }
      if (a.bt === 'out') assert.ok(a.rush && a.st.ru === 0 && was.ru === 1, '回数を使い切った');
      if (a.rush) { inRush++; if (a.flag === 'big' || a.flag === 'reg') { rushBonus++; assert.strictEqual(a.st.ru, 0, 'ボーナスで確変はいったん終わる'); } }
      else if (!(was.bg > 0)) { normal++; if (a.flag === 'big' || a.flag === 'reg') normalBonus++; }
      st = a.st;
    }
    const q = nW / (nW + nL); assert.ok(q > 0.45 && q < 0.55, '継続はだいたい半分 ' + q);
    assert.ok(rushBonus / inRush > 4 * (normalBonus / normal), '確変中はボーナスが当たりやすい');
    const src = read('tools/webhook/worker.mjs'), i0 = src.indexOf("if (t === 'slot')"), blk = src.slice(i0, src.indexOf('\n  }\n', i0));
    assert.ok(/bt: r\.bt/.test(blk) && /ru: s\.ru/.test(blk), '受け口は bt と確変の残り ru を返す');
    assert.ok(!/kr: s\.kr|\.\.\.s[,}]|s\.kr/.test(blk.replace(/kr: 0/g, '')), '確変を引いたか（kr）は返さない');
    const g = read('js/slot/game.js');
    assert.ok(/bt_\$\{p\}_\$\{k\}\.webp/.test(g) && /確変突入/.test(g) && /継続!!/.test(g) && /終了…/.test(g), '継続バトルの絵と字');
    for (const k of ['sumo', 'nut', 'boat']) for (const p of ['v', 'w', 'l']) { const f = path.join(ROOT, 'images/slot', `bt_${p}_${k}.webp`); assert.ok(fs.existsSync(f) && fs.statSync(f).size < 200000, f); }
  });

  t('島スロット：BGM（Codex の譜面・js/slot/bgm.js）はふだん・確変とボーナス・継続バトルの 3 つ、20〜40 秒のループ、音のオン・オフに従う', () => {
    const b = read('js/slot/bgm.js'), g = read('js/slot/game.js');
    assert.ok(/export const TRACKS = \['normal', 'rush', 'battle'\]/.test(b) && /export function createBgm/.test(b) && /export function renderTrack/.test(b));
    assert.ok(!/fetch\(|new Audio\(|Math\.random/.test(b), '音のファイル・乱数を使わない');
    assert.ok(b.length < 30000, '小さい');
    assert.ok(/if \(!soundOn\(\)\) \{ if \(bgm\) bgm\.stop\(\); return; \}/.test(g) && /bgm\.setVolume\(0\.45\)/.test(g), '音のオフで止める・小さめ');
    assert.ok(/battleOn \? 'battle' : st0\.bg > 0 \|\| st0\.ru > 0 \? 'rush' : 'normal'/.test(g));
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
  t('島スロット Codex 版（slot_cx.html・見比べ用）：管理者だけのタイル・サーバーは今の台と同じ t:slot・受け口は変えない・まねしない', () => {
    const m = read('js/play/main.js');
    assert.ok(/const slotCxOn = !guest && bagStaff;/.test(m) && /\.\.\.\(slotCxOn \? \['slotcx'\] : \[\]\)/.test(m) && /if \(k === 'slotcx'\) \{ location\.assign\('slot_cx'\); return; \}/.test(m) && /slotcx: \['dices', 'Codex版'\]/.test(m), 'タイルは管理者だけ');
    const h = read('slot_cx.html'); assert.ok(/<script src="js\/loginwall\.js"><\/script>/.test(h) && /js\/slot_cx\/app\.js/.test(h) && /viewport-fit=cover/.test(h) && /history\.replaceState/.test(h) && /noindex/.test(h));
    const a = read('js/slot_cx/app.js'), g = read('js/slot_cx/game.js');
    assert.ok(/me\?\.staff/.test(a) && /config\?\.slot\?\.on/.test(a) && /t: 'slot', act: 'hi'/.test(a), '入れるのは管理者（config.slot.on まで）');
    assert.ok(/t:'slot',bet:/.test(g) && /t:'slot',act:'buy'/.test(g) && !/localStorage/.test(g) && !/t:'slot_cx'|t: 'slot_cx'/.test(g + a), '当たりとメダルは今の台と同じ受け口');
    assert.ok(!/slot_cx|slotcx/.test(read('tools/webhook/worker.mjs')), '受け口（worker）は変えない');
    assert.ok(/image-rendering:pixelated/.test(g) && /100dvh/.test(g + h) && /white-space:nowrap/.test(g), 'ドット絵・高さいっぱい・文字は 1 行');
    for (const f of ['slot_cx.html', 'js/slot_cx/app.js', 'js/slot_cx/game.js']) assert.ok(!/マイクラ|マインクラフト|ジャグラー|北斗|アイムジャグラー/.test(read(f)), f + '：実在の台の名前は使わない');
  });
  at('島スロット：液晶の演出（熱い演出はボーナスの時に多く、はずれではごくたまに・絵は images/slot の小さい webp・最初の読み込みに入れない）', async () => {
    const R = await imp('js/slot/rules.js');
    let seed = 9; const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
    // 当たり・はずれごとの出やすさ（表：R.LCD_T）を、10 万回まわして確かめる
    const stat = (flag) => { const c = { on: 0, h: [0, 0, 0, 0, 0], s4: 0, pre: 0, cut: 0 }; for (let i = 0; i < 100000; i++) { const p = R.lcdPlan(flag, rnd); if (!p) continue; c.on++; c.h[p.heat]++; if (p.steps === 4) c.s4++; if (p.pre) c.pre++; if (p.cut >= 0) c.cut++;
      assert.ok(p.steps >= 1 && p.steps <= 4 && p.seq.length === p.steps, '段は 1〜4'); for (let k = 1; k < p.seq.length; k++) { assert.ok(p.seq[k].h >= p.seq[k - 1].h, '色は段ごとに上がる'); assert.notStrictEqual(p.seq[k].sc, p.seq[k - 1].sc, '続けて同じ絵にしない'); }
      assert.strictEqual(p.seq[p.seq.length - 1].h, p.heat); if (p.pre) assert.ok(R.LCD_SC.premium.includes(p.seq[p.seq.length - 1].sc)); } return c; };
    for (const fl of ['none', 'bud', 'rpl', 'che', 'bel', 'sui']) { const c = stat(fl); assert.strictEqual(c.h[3] + c.h[4], 0, fl + '：はずれ・小役で金と虹は出ない'); assert.strictEqual(c.pre, 0, fl + '：プレミアは出ない'); }
    const n = stat('none'), b = stat('big'), g2 = stat('reg');
    assert.ok(n.on / 1e5 <= 0.05, 'はずれの演出は 5% 以下 ' + n.on); assert.ok(n.h[2] / 1e5 <= 0.004, 'はずれの熱い（赤）は 0.4% 以下 ' + n.h[2]); assert.ok(n.s4 / 1e5 <= 0.0005, 'はずれで 4 段目はほぼ出ない');
    assert.ok(b.on / 1e5 >= 0.85 && g2.on / 1e5 >= 0.85, 'ボーナスの時はほぼ演出が出る'); assert.ok((b.h[2] + b.h[3] + b.h[4]) / b.on >= 0.75, 'ボーナスの時は赤から上が多い'); assert.ok(b.h[4] > 0 && b.pre > 0, '虹・プレミアはボーナスの時に出る');
    const pB = (R.DEF.p.big + R.DEF.p.reg) / 65536, pN = 1 - Object.values(R.DEF.p).reduce((a, x) => a + x, 0) / 65536;
    assert.ok(pB * (b.h[2] / 1e5) / (pB * (b.h[2] / 1e5) + pN * (n.h[2] / 1e5)) > 0.35, '赤が出たらボーナスのことが多い');
    assert.ok(pB * (b.s4 / 1e5) / (pB * (b.s4 / 1e5) + pN * (n.s4 / 1e5)) > 0.8, '4 段目まで行ったらほぼボーナス');
    const g = read('js/slot/game.js'), sw = read('sw.js');
    const imgs = ['day', 'win', ...R.LCD_SC.chance, ...R.LCD_SC.hot, ...R.LCD_SC.premium, ...R.LCD_SC.big, ...R.LCD_SC.reg, ...Array.from({ length: R.LCD_FACES }, (_, i) => 'face' + (i + 1))];
    for (const k of imgs) { const p = path.join(ROOT, 'images', 'slot', k + '.webp'); assert.ok(fs.existsSync(p), k + '.webp がある'); assert.ok(fs.statSync(p).size <= 150 * 1024, k + ' は 150KB 以下'); assert.ok(!sw.includes('images/slot/' + k), 'sw.js の最初の読み込みに入れない'); }
    assert.ok(/R\.lcdPlan\(s\.flag/.test(g) && /sl-lcd/.test(g) && !/video\//.test(g), '場面は受け口の当たりから選ぶ・video/ は使わない');
  });
};

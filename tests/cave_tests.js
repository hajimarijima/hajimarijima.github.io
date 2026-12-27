'use strict';
// 洞窟と探索：js/workshop.js の「洞窟と探索」・tools/cave.js（毎日の更新）・受け口の /play/explore・遊ぶの画面・js/worldgen.js の鉱石。tests/run_tests.js から読む
const fs = require('fs');
const os = require('os');
const path = require('path');
const assert = require('assert');
const { execFileSync } = require('child_process');

module.exports = function caveTests({ t, at, ROOT, TOWN_DIR = require('path').join(ROOT, 'data') }) {
  // 育った町（村人・建物がある島）は TOWN_DIR から読む（始め直した直後は data_archive の前の町。run_tests.js）
  const imp = (f) => import(require('url').pathToFileURL(path.join(ROOT, f)).href);
  const C = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'config.json'), 'utf8'));
  const WS = require(path.join(ROOT, 'js', 'workshop.js'));
  const seq = (a) => { let i = 0; return () => (i < a.length ? a[i++] : 0.5); };

  t('洞窟：決まり（3 つ目の島 far・200 人で開く・階・道ごとの出来事）', () => {
    const CV = WS.caveCfg(C);
    assert.strictEqual(CV.unlockVillagers, 200);
    assert.strictEqual(CV.isle, 'far');
    assert.strictEqual(CV.steps, 3);
    assert.ok(CV.perDay >= 1);
    assert.deepStrictEqual(CV.floors.map((f) => f.name), ['広間', '地底湖', '鉱脈', '溶岩だまり', '奥の宝の部屋']);
    assert.ok(CV.floors.slice(0, -1).every((f) => f.need > 0), '最後の階のほかは次へ進む数がある');
    assert.ok(CV.floors.filter((f) => f.fish).length === 1 && CV.floors[1].fish, '魚は地底湖だけ');
    // 金とダイヤはまれ（どの階でも鉄より出にくい）
    for (const f of CV.floors) { const w = Object.fromEntries(f.ores); assert.ok((w.gold || 0) < w.iron / 4 && (w.diamond || 0) <= (w.gold || 0), f.name); }
    assert.ok(!CV.floors[0].ores.some(([k]) => k === 'diamond'), '広間にダイヤはない');
    // 出てくる物は items と絵がある
    const got = new Set(['treasure_map', ...CV.explore.fish.map((x) => x[0]), ...CV.explore.chest.map((x) => x[0]), ...Object.values(CV.explore.drops).flat().map((x) => x[0]), ...CV.floors.flatMap((f) => f.ores.map((x) => x[0]))]);
    for (const k of got) { assert.ok(C.items[k], 'items にある：' + k); assert.ok(fs.existsSync(path.join(ROOT, 'icons', k + '.png')), '絵がある：' + k); }
    for (const k of CV.explore.fish.map((x) => x[0])) assert.ok(C.fishing.sizes[k], '大きさの決まり：' + k);
    // 3 つ目の島＝ world.json の far（夜の魔物の島と同じ）
    const world = JSON.parse(fs.readFileSync(path.join(TOWN_DIR, 'world.json'), 'utf8'));
    assert.ok(world.islands.some((i) => i.id === 'far'));
    assert.strictEqual(C.nightFoes.island, CV.isle);
  });

  t('洞窟：鉱石はかたまりで出ない（鉄 1〜2・金とダイヤは 1）', () => {
    for (let i = 0; i < 400; i++) {
      const R = WS.caveRng('m' + i);
      for (let f = 1; f <= 5; f++) {
        const [it, n] = WS.caveMine(C, f, R, i % 2);
        const [a, b] = WS.CAVE_ORE_N[it];
        assert.ok(n >= a && n <= b, it + ' ' + n);
        if (it === 'gold' || it === 'diamond') assert.strictEqual(n, 1);
        if (it === 'iron') assert.ok(n <= 2);
      }
    }
  });

  t('洞窟：探索の出来事（魚は地底湖だけ・負けたら半分・同じ種なら同じ結果・形の確かめ）', () => {
    // 地底湖でない階では魚が出ない
    for (let i = 0; i < 300; i++) { const s = WS.caveStep(C, 1, WS.CAVE_PATHS[i % 3], WS.caveRng('s' + i)); assert.notStrictEqual(s.kind, 'fish'); }
    let fish = 0;
    for (let i = 0; i < 300; i++) { const s = WS.caveStep(C, 2, 'left', WS.caveRng('f' + i)); if (s.kind === 'fish') { fish++; const sz = C.fishing.sizes[s.items[0][0]]; assert.ok(s.cm >= sz.min && s.cm <= sz.max); } }
    assert.ok(fish > 30, '地底湖では魚が釣れる');
    // 同じ種・同じ道なら同じ結果
    const a = WS.caveRun(C, 2, ['left', 'down', 'straight'], WS.caveRng('x')), b = WS.caveRun(C, 2, ['left', 'down', 'straight'], WS.caveRng('x'));
    assert.deepStrictEqual(a, b);
    // 魔物に負けるとそこで帰る・持ち物は半分（切り捨て）
    let lost = 0;
    for (let i = 0; i < 400; i++) {
      const r = WS.caveRun(C, 5, ['down', 'down', 'down'], WS.caveRng('l' + i));
      assert.ok(r.steps.length >= 1 && r.steps.length <= 3);
      if (r.lost) {
        lost++;
        const last = r.steps[r.steps.length - 1];
        assert.ok(last.kind === 'foe' && !last.win);
        const sum = {}; for (const s of r.steps) for (const [it, n] of s.items) sum[it] = (sum[it] || 0) + n;
        assert.deepStrictEqual(r.items, Object.entries(sum).map(([it, n]) => [it, Math.floor(n / 2)]).filter(([, n]) => n > 0));
      } else assert.strictEqual(r.steps.length, 3);
    }
    assert.ok(lost > 10, '深い階の下への道は負けることがある');
    // 宝の地図はまれ（宝箱から）
    const s = WS.caveStep(C, 1, 'straight', seq([0.45, 0.0, 0.0]));
    assert.strictEqual(s.kind, 'chest');
    assert.ok(s.items.some(([k]) => k === 'treasure_map'));
    // 形の確かめ
    const open = { open: 3, floor: 2 };
    assert.strictEqual(WS.caveAskOk(C, null, 1, ['left', 'left', 'left']), 'closed');
    assert.strictEqual(WS.caveAskOk(C, { open: 0 }, 1, ['left', 'left', 'left']), 'closed');
    assert.strictEqual(WS.caveAskOk(C, open, 3, ['left', 'left', 'left']), 'bad floor', '開いていない階');
    assert.strictEqual(WS.caveAskOk(C, open, 1, ['left', 'left']), 'bad path');
    assert.strictEqual(WS.caveAskOk(C, open, 1, ['left', 'up', 'left']), 'bad path');
    assert.strictEqual(WS.caveAskOk(C, open, 2, ['left', 'down', 'straight']), null);
    assert.strictEqual(WS.caveDeepest(C, { open: 1, floor: 9 }), 5);
  });

  t('洞窟：毎日の更新（200 人で開く・掘る人・探索した人の数で次の階）', () => {
    const CAVE = require(path.join(ROOT, 'tools', 'cave.js'));
    const hashStr = (s) => { let h = 2166136261 >>> 0; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; };
    const mk = (n) => Array.from({ length: n }, (_, i) => ({ key: 'v' + i, display: 'V' + i }));
    const S = { config: C, state: { seed: 's' }, world: { islands: [{ id: 'main' }, { id: 'far', open: 0 }] } };
    const hs = [], firsts = [];
    const hist = (type, text, ex) => hs.push({ type, text, ...(ex || {}) }), first = (k) => firsts.push(k);
    // 199 人：開かない
    let r = CAVE.stepCave(S, { day: 10, date: '2026-12-10', active: mk(199), hist, first, hashStr });
    assert.deepStrictEqual(r, { open: 0, need: 200, have: 199 });
    assert.strictEqual(hs.length, 0);
    // 200 人：その日の朝に開く（できごとと「はじめて」）。開いた日は掘らない
    const play = { days: { '2026-12-10': { v1: { explore: { f: 1 } } } } };
    r = CAVE.stepCave(S, { day: 11, date: '2026-12-11', active: mk(200), hist, first, hashStr, play });
    assert.strictEqual(r.open, 11); assert.strictEqual(r.floor, 1);
    assert.ok(hs.some((h) => h.type === 'event' && h.cave === 'open' && /洞窟の入口/.test(h.text)));
    assert.deepStrictEqual(firsts, ['cave_open']);
    assert.deepStrictEqual(r.counted, ['2026-12-10'], '開く前の探索は数えない');
    // 次の日：石掘りの人の一部が掘る（鉱石の持ち方は give に任せる）。探索した人も数える
    const ctxs = mk(40).map((v, i) => ({ v, L: { xp: 0 }, job: i < 20 ? 'stone' : 'wood', off: i === 0 }));
    const given = {};
    const give = (c, items) => { for (const [it, n] of items) given[it] = (given[it] || 0) + n; };
    const diaries = {};
    const diary = (k, txt) => { diaries[k] = (diaries[k] || '') + txt; };
    const play2 = { days: { '2026-12-11': { a: { explore: { f: 1 } }, b: { explore: { f: 1 } }, c: { fish: 1 } }, '2026-12-12': { d: { explore: { f: 1 } } } } };
    r = CAVE.stepCave(S, { day: 12, date: '2026-12-12', active: mk(200), ctxs, give, hist, first, hashStr, play: play2, diary });
    const CV = WS.caveCfg(C);
    const nMin = Math.min(CV.mine.max, Math.max(1, Math.round(19 * CV.mine.workShare)));
    assert.strictEqual(r.today.miners, nMin, '休みの人はのぞいた石掘りの workShare');
    assert.strictEqual(r.today.explorers, 2, 'きのうまでに探索した人だけ（今日の分は明日）');
    assert.strictEqual(r.prog, nMin * CV.progress.perMiner + 2 * CV.progress.perExplorer);
    assert.ok(Object.keys(given).length && Object.keys(given).every((k) => ['coal', 'iron', 'gold', 'diamond'].includes(k)));
    assert.ok(Object.values(diaries).some((d) => /洞窟にもぐって、鉱石を掘った/.test(d)));
    // 同じ日はもう一度数えない
    const before = r.prog;
    r = CAVE.stepCave(S, { day: 13, date: '2026-12-13', active: mk(200), ctxs: [], give, hist, first, hashStr, play: play2, diary });
    assert.strictEqual(r.prog, before + 1 * CV.progress.perExplorer, '12 日の 1 人だけ足す');
    // 探索度が need に届くと次の階（できごと）
    S.state.cave.prog = CV.floors[0].need - 1;
    const play3 = { days: { '2026-12-13': { a: { explore: { f: 1 } } } } };
    r = CAVE.stepCave(S, { day: 14, date: '2026-12-14', active: mk(200), ctxs: [], give, hist, first, hashStr, play: play3, diary });
    assert.strictEqual(r.floor, 2);
    assert.strictEqual(r.need, CV.floors[1].need);
    assert.ok(hs.some((h) => h.cave === 'floor' && h.floor === 2 && /地底湖/.test(h.text)));
    // 島がない町・config に cave がない時は何もしない
    assert.strictEqual(CAVE.stepCave({ ...S, world: { islands: [{ id: 'main' }] }, state: {} }, { day: 1, date: '2026-12-01', active: mk(300), hist, first, hashStr }), null);
  });

  t('洞窟：遊ぶの記録の取り込み（explore と src: cave を残す）', () => {
    const PL = require(path.join(ROOT, 'tools', 'play.js'));
    const c = PL.clean({ days: { '2026-12-01': { bob: { fish: 1, explore: { n: 1, f: 2, items: [['iron', 1]] } }, amy: { explore: { f: 'x' } } } }, shop: { '2026-12-01': { bob: [{ id: 'abcd1234', t: 'gain', items: [['iron', 1]], src: 'cave', at: '2026-12-01T01:00:00Z' }] } } });
    assert.deepStrictEqual(c.days['2026-12-01'].bob.explore, { f: 2 });
    assert.ok(!('explore' in c.days['2026-12-01'].amy));
    assert.strictEqual(c.shop['2026-12-01'].bob[0].src, 'cave');
  });

  at('洞窟：js/worldgen.js の鉱石はかたまりにならない', async () => {
    const G = await imp('js/worldgen.js');
    const gen = G.createWorldGen('19');
    let iron = 0, big = 0;
    for (const [cx, cz] of [[0, 0], [1, 0], [0, 1], [-1, -1], [2, 3]]) {
      const b = gen.blocksOf(gen.generate(cx, cz));
      const n = { [G.B.GOLD]: 0, [G.B.DIAMOND]: 0, [G.B.IRON]: 0 };
      for (const v of b) if (n[v] !== undefined) n[v]++;
      assert.ok(n[G.B.GOLD] <= 2 && n[G.B.DIAMOND] <= 2, `金 ${n[G.B.GOLD]}・ダイヤ ${n[G.B.DIAMOND]}`);
      iron += n[G.B.IRON];
      // 鉄のつながり（となりの 6 マス）は細い鉱脈ぐらいまで（かたまりにしない）
      const seen = new Uint8Array(b.length), at3 = (x, y, z) => (y * 16 + z) * 16 + x;
      for (let i = 0; i < b.length; i++) {
        if (b[i] !== G.B.IRON || seen[i]) continue;
        let size = 0; const st = [i]; seen[i] = 1;
        while (st.length) { const j = st.pop(); size++; const x = j % 16, z = ((j / 16) | 0) % 16, y = (j / 256) | 0;
          for (const [dx, dy, dz] of [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]]) { const X = x + dx, Y = y + dy, Z = z + dz; if (X < 0 || Z < 0 || X > 15 || Z > 15 || Y < 0 || Y > 127) continue; const k = at3(X, Y, Z); if (!seen[k] && b[k] === G.B.IRON) { seen[k] = 1; st.push(k); } } }
        if (size > 6) big++;
      }
    }
    assert.ok(iron > 0, '鉄はある');
    assert.ok(big <= 1, '6 マスより大きい鉄のかたまりはほぼない：' + big);
  });

  at('洞窟：3D の入口（山の斜面のふもとから 3 マスで 1 段ずつ下るトンネル・掘った跡はとなりのチャンクにも渡す）', async () => {
    const CS = await imp('js/cavesite.js');
    const C3 = CS.buildCaveSite();
    assert.ok(C3.SITE, '場所が見つかる：' + C3.SEED);
    const S3 = C3.SITE, [mx, my, mz] = S3.mouth.p;
    assert.ok(S3.mouth.h - my >= 6, '山の急な斜面のふもと（上に 6 マス以上の山）');
    // 入口の前は外（空が見える）・口の中は 3 マスの高さの空気（壁に穴があるだけではない）
    assert.ok(C3.GEN.heightAt(mx + S3.mouth.d[0] * 8, mz + S3.mouth.d[1] * 8) <= my + 4, '入口の前は開けている');
    let open = 0; for (let k = 1; k <= 6; k++) if (C3.air(mx - S3.mouth.d[0] * k, my + 1, mz - S3.mouth.d[1] * k)) open++;
    assert.ok(open >= 5, '口から中へトンネルが続く：' + open);
    // ゆるい下り坂：最初の区間は 3 マスで 1 段ぐらい（2.5〜4.5 マスで 1 段）
    const g = S3.tun.slice(0, S3.gentle), a = g[0], b = g[g.length - 1];
    const run = Math.hypot(b[0] - a[0], b[2] - a[2]), drop = a[1] - b[1];
    assert.ok(drop > 0 && run / drop >= 2.5 && run / drop <= 4.5, `坂：${run.toFixed(1)} マスで ${drop.toFixed(1)} 段`);
    // 奥の深い空洞へつながる（トンネルの終わりが空洞）
    const end = S3.tun[S3.tun.length - 1];
    assert.ok(Math.hypot(end[0] - S3.cavern[0] - 0.5, end[2] - S3.cavern[2] - 0.5) < 2 && end[1] < my - 20, '深い空洞までつながる');
    // 掘った跡は何チャンクにもまたがる → メッシュはとなりのチャンクの分も渡す
    assert.ok(C3.EDITS.size >= 2, 'トンネルはチャンクの境目をこえる');
    const src = fs.readFileSync(path.join(ROOT, 'js', 'cave3d.js'), 'utf8');
    assert.ok(/for \(let nz = -1; nz <= 1; nz\+\+\) for \(let nx = -1; nx <= 1; nx\+\+\)/.test(src) && src.includes('meshChunk(g, lod, ed)'), 'となりのチャンクの掘った跡も meshChunk に渡す');
    // 掘る所：鉄は細い鉱脈（5 個）・金は 1 個・ダイヤは置かない
    let iron = 0, gold = 0, dia = 0;
    for (const m of C3.EDITS.values()) for (const v of m.values()) { if (v === 9) iron++; if (v === 10) gold++; if (v === 11) dia++; }
    assert.ok(iron <= 10 && gold <= 2 && dia === 0, `鉄 ${iron}・金 ${gold}・ダイヤ ${dia}`);
    const html = fs.readFileSync(path.join(ROOT, 'cave.html'), 'utf8');
    assert.ok(html.includes('caveIsOpen(cave)') && html.includes("import('./js/cave3d.js')"), '開くまで 3D を作らない');
  });

  at('洞窟：受け口の /play/explore（閉じている間は 403・1 日 1 回・書き込み 2 回・持ち物へ src: cave）', async () => {
    const W = await imp('tools/webhook/worker.mjs');
    W._resetSiteConfig(); W._resetSiteFiles();
    const store = new Map(); let puts = 0;
    const kv = { get: async (k) => (store.has(k) ? store.get(k) : null), put: async (k, v) => { puts++; store.set(k, v); }, delete: async (k) => { store.delete(k); }, list: async ({ prefix }) => ({ keys: [...store.keys()].filter((k) => k.startsWith(prefix)).map((name) => ({ name })), list_complete: true }) };
    let stateJ = { day: 5, cave: { open: 0, need: 200, have: 120 } };
    const realFetch = globalThis.fetch;
    globalThis.fetch = async (url) => {
      const u = String(url);
      if (u.endsWith('/data/config.json')) return new Response(fs.readFileSync(path.join(ROOT, 'data', 'config.json'), 'utf8'), { status: 200 });
      if (u.endsWith('/data/state.json')) return new Response(JSON.stringify(stateJ), { status: 200 });
      return new Response('{}', { status: 404 });
    };
    try {
      const env = { TOWN_KV: kv, DM_QUEUE_TOKEN: 'q'.repeat(24), SITE_ORIGIN: 'https://isle.example' };
      const tok = await W.issueMe(env, 'bob', Date.parse('2026-12-01T03:00:00Z'));
      const now = Date.parse('2026-12-01T04:00:00Z');
      const call = (p, body) => W.playApi(new Request('https://w.example' + p, { method: body ? 'POST' : 'GET', headers: { Authorization: 'Bearer ' + tok, 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined }), env, now);
      let r = await call('/play/explore', { floor: 1, path: ['left', 'straight', 'down'] });
      assert.strictEqual(r.status, 403, '200 人になるまで閉じている');
      // 開いた（毎日の更新が state.cave に書いた）
      stateJ = { day: 6, cave: { open: 6, floor: 2, prog: 0, need: 160 } };
      W._resetSiteFiles();
      r = await call('/play/explore', { floor: 3, path: ['left', 'straight', 'down'] });
      assert.strictEqual(r.status, 400, '開いていない階');
      r = await call('/play/explore', { floor: 2, path: ['left', 'up'] });
      assert.strictEqual(r.status, 400, '道の形がちがう');
      puts = 0;
      r = await call('/play/explore', { floor: 2, path: ['left', 'straight', 'down'] });
      assert.strictEqual(r.status, 200);
      const j = await r.json();
      assert.ok(puts <= 1, 'KV の書き込みは 1 回（持ち物もその日の記録に入れる）：' + puts);
      assert.ok(j.run && j.run.steps.length >= 1 && j.run.floor === 2);
      assert.strictEqual(j.explore.n, 1); assert.strictEqual(j.left, 0);
      const pd = JSON.parse(store.get('pd:2026-12-01:bob'));
      assert.strictEqual(pd.explore.f, 2);
      const wk = { ops: pd.gains || [] }; // もらった物は pd の gains（前は wk:）
      if (j.run.items.length) { assert.strictEqual(wk.ops[0].src, 'cave'); assert.deepStrictEqual(wk.ops[0].items, j.run.items); } else assert.strictEqual(wk.ops.length, 0);
      // 2 回目はできない（書き込みもしない）
      puts = 0;
      r = await call('/play/explore', { floor: 1, path: ['down', 'down', 'down'] });
      assert.strictEqual(r.status, 429); assert.strictEqual(puts, 0);
      // /me にきょうの探索が出る
      const me = await (await call('/me')).json();
      assert.strictEqual(me.day.explore.n, 1);
      // pull で取り込める形（tools/play.js）
      const PL = require(path.join(ROOT, 'tools', 'play.js'));
      const pull = await (await W.playApi(new Request('https://w.example/play/pull?days=1', { headers: { Authorization: 'Bearer ' + env.DM_QUEUE_TOKEN } }), env, now)).json();
      assert.deepStrictEqual(PL.clean(pull).days['2026-12-01'].bob.explore, { f: 2 });
    } finally { globalThis.fetch = realFetch; }
  });

  t('洞窟：遊ぶの画面（探索のタブは洞窟が開くまで出さない）', () => {
    const html = fs.readFileSync(path.join(ROOT, 'play.html'), 'utf8');
    assert.ok(html.includes('id="cave"'));
    const main = fs.readFileSync(path.join(ROOT, 'js', 'play', 'main.js'), 'utf8');
    assert.ok(main.includes('caveIsOpen(cave)') && main.includes("...(caveOn ? ['cave'] : [])") && main.includes("cave: ['pickaxe', '探索']"), '開いた時だけ探索のタイルを出す');
    const cv = fs.readFileSync(path.join(ROOT, 'js', 'play', 'cave.js'), 'utf8');
    assert.ok(cv.includes('魚影') && cv.includes('store.explore('));
    assert.ok(!/マイクラ|マインクラフト/.test(cv + main + html));
    const store = fs.readFileSync(path.join(ROOT, 'js', 'play', 'store.js'), 'utf8');
    assert.ok(store.includes("'/play/explore'"));
  });

  t('洞窟：sim.js を写しのデータで流す（人数が届いた日に開き、次の日に掘る）', () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'cave-')), real0 = fs.readFileSync(path.join(TOWN_DIR, 'state.json'), 'utf8');
    try {
      fs.cpSync(TOWN_DIR, tmp, { recursive: true }); fs.copyFileSync(path.join(ROOT, 'data', 'config.json'), path.join(tmp, 'config.json')); // 設定は今の config.json
      const cfg = JSON.parse(fs.readFileSync(path.join(tmp, 'config.json'), 'utf8'));
      cfg.cave.unlockVillagers = 1; // 写しだけ：すぐ開く
      fs.writeFileSync(path.join(tmp, 'config.json'), JSON.stringify(cfg));
      { // 本番の町は洞窟がもう開いている（17 日目）：写しだけ、開く前にもどしてから試す
        const sp = path.join(tmp, 'state.json'), hp = path.join(tmp, 'history.json'), s0 = JSON.parse(fs.readFileSync(sp, 'utf8')); delete s0.cave; fs.writeFileSync(sp, JSON.stringify(s0));
        fs.writeFileSync(hp, JSON.stringify(JSON.parse(fs.readFileSync(hp, 'utf8')).filter((h) => !h.cave)));
      }
      const run = () => execFileSync(process.execPath, [path.join(ROOT, 'tools', 'sim.js')], { cwd: ROOT, env: { ...process.env, TOWN_DATA: tmp, GITHUB_ACTIONS: '' }, stdio: 'pipe' });
      run();
      let st = JSON.parse(fs.readFileSync(path.join(tmp, 'state.json'), 'utf8'));
      assert.ok(st.cave && st.cave.open === st.day && st.cave.floor === 1, '開いた：' + JSON.stringify(st.cave));
      const hs = JSON.parse(fs.readFileSync(path.join(tmp, 'history.json'), 'utf8'));
      assert.ok(hs.some((h) => h.cave === 'open'));
      run();
      st = JSON.parse(fs.readFileSync(path.join(tmp, 'state.json'), 'utf8'));
      assert.ok(st.cave.open < st.day && st.cave.today && st.cave.today.miners >= 1, '次の日は掘る：' + JSON.stringify(st.cave.today));
      assert.ok(st.today.cave && st.today.cave.floor === 1);
    } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
    // 本物の data/ には書いていない（洞窟はもう開いているので、閉じたままかではなく、流す前と同じかを見る）
    assert.strictEqual(fs.readFileSync(path.join(TOWN_DIR, 'state.json'), 'utf8'), real0);
  });
};

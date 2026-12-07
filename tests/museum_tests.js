'use strict';
// 博物館：js/museum.js（決まり）・tools/museum.js（毎日の更新）・受け口の /play/donate・tools/play.js・遊ぶの「寄贈」・museum.html・町の 3D。tests/run_tests.js から読む
const fs = require('fs');
const os = require('os');
const path = require('path');
const assert = require('assert');
const { execFileSync } = require('child_process');

module.exports = function museumTests({ t, at, ROOT, TOWN_DIR = require('path').join(ROOT, 'data') }) {
  // 育った町（村人・建物がある島）は TOWN_DIR から読む（始め直した直後は data_archive の前の町。run_tests.js）
  const imp = (f) => import(require('url').pathToFileURL(path.join(ROOT, f)).href);
  const C = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'config.json'), 'utf8'));
  const MU = require(path.join(ROOT, 'js', 'museum.js'));
  const MS = require(path.join(ROOT, 'tools', 'museum.js'));
  const mk = (n) => Array.from({ length: n }, (_, i) => ({ key: 'v' + i, display: 'V' + i }));

  t('博物館：決まり（150 人・木材 60・石 40・1 日 3 点・部屋・バッジと称号）', () => {
    const MC = MU.museumCfg(C);
    assert.strictEqual(MC.unlockVillagers, 150);
    assert.deepStrictEqual(MC.cost, { wood: 60, stone: 40 });
    assert.strictEqual(MC.perDay, 3);
    assert.strictEqual(MC.center, 'fish_same');
    const B = C.buildings[MC.build];
    assert.ok(B && B.name === '博物館' && B.unique && B.cost.wood === 60 && B.cost.stone === 40);
    assert.ok(![...C.firstChoices, ...C.choicePool].includes(MC.build), '投票の候補には入れない（150 人で自動）');
    assert.strictEqual(C.townPlan.buildings[MC.build], 'common', '町割りの「みんなの区」');
    assert.strictEqual(C.townPlan.districts.common.around, 'hall', '集会所の近く');
    const rooms = MU.museumRooms(C);
    assert.deepStrictEqual(rooms.map((r) => r.id), ['fish', 'ore', 'treasure']);
    // 魚の部屋は全種（config の fish_*）・鉱石は丸石・鉄・金・ダイヤ
    const fishAll = Object.keys(C.items).filter((k) => k.startsWith('fish_')).sort();
    assert.deepStrictEqual(rooms[0].items.slice().sort(), fishAll);
    assert.deepStrictEqual(rooms[1].items, ['cobble', 'iron', 'gold', 'diamond']);
    assert.ok(rooms[2].items.length >= 5);
    for (const it of MU.museumItems(C)) { assert.ok(C.items[it], 'items にある：' + it); assert.ok(fs.existsSync(path.join(ROOT, 'icons', it + '.png')), '絵がある：' + it); }
    assert.deepStrictEqual(C.badges.list.donor.tiers, [5, 10, 25]);
    assert.strictEqual(C.badges.list.donor.stat, 'donated');
    for (const n of [5, 10, 25]) { const T = C.titles.list.find((x) => x.id === 'donor_' + n); assert.ok(T && T.auto === 'count' && T.stat === 'donated' && T.n === n, '称号 donor_' + n); }
    // 寄贈できるか
    const open = { open: 3 };
    assert.strictEqual(MU.donateAsk(C, { open: 0 }, {}, [], 'fish_aji', 1), 'closed');
    assert.strictEqual(MU.donateAsk(C, open, {}, [], 'log', 1), 'bad item');
    assert.strictEqual(MU.donateAsk(C, open, { items: { fish_aji: { by: 'x' } } }, [], 'fish_aji', 1), 'taken');
    assert.strictEqual(MU.donateAsk(C, open, {}, [{ item: 'fish_aji' }], 'fish_aji', 1), 'again');
    assert.strictEqual(MU.donateAsk(C, open, {}, [{ item: 'a' }, { item: 'b' }, { item: 'c' }], 'fish_aji', 1), 'limit');
    assert.strictEqual(MU.donateAsk(C, open, {}, [], 'fish_aji', 0), 'no item');
    assert.strictEqual(MU.donateAsk(C, open, {}, [], 'fish_aji', 2), null);
    // 寄贈タブに出す物：持ち物の中で、まだ博物館にない物だけ
    assert.deepStrictEqual(MU.donatable(C, { items: { fish_aji: {} } }, { fish_aji: 3, fish_saba: 1, log: 9, iron: 2 }, ['iron']), [['fish_saba', 1]]);
  });

  t('博物館：毎日の更新（150 人で建つ・材料が減る・足りない時は足りた朝・建つまで場所を取っておく）', () => {
    const res = { wood: 100, stone: 30 }, spent = [];
    const spend = (r, n) => { res[r] -= n; spent.push([r, n]); return true; };
    const blds = [];
    const S = { config: C, state: {}, life: {}, villagers: mk(200), world: { buildings: blds }, museum: { items: {} } };
    const hs = [], firsts = [];
    const hist = (type, text, ex) => hs.push({ type, text, ...(ex || {}) }), first = (k) => firsts.push(k);
    const site = { x: 30, z: -20, rot: 0.5, plot: 'common:0:1', label: 'みんなの区' };
    const common = { hist, first, res, spend, pickSite: () => site, addBuilding: (b) => blds.push(b), crew: () => ['v1', 'v2'] };
    // 149 人：建たない（場所だけ取っておく）
    let r = MS.stepMuseum(S, { day: 10, active: mk(149), ...common });
    assert.strictEqual(r.open, 0); assert.strictEqual(r.need, 150); assert.strictEqual(r.have, 149);
    assert.deepStrictEqual(S.state.museum.site, site, '建設中の場所を取っておく');
    assert.strictEqual(blds.length, 0); assert.strictEqual(spent.length, 0);
    // 150 人でも石が足りない：建たない（1 回だけ歴史に書く）
    r = MS.stepMuseum(S, { day: 11, active: mk(150), ...common });
    assert.strictEqual(r.open, 0); assert.ok(r.wait);
    assert.strictEqual(blds.length, 0); assert.strictEqual(spent.length, 0);
    MS.stepMuseum(S, { day: 12, active: mk(150), ...common });
    assert.strictEqual(hs.filter((h) => h.museum === 'wait').length, 1);
    // 石がそろった朝に建つ：木材 60・石 40 が減る
    res.stone = 45;
    r = MS.stepMuseum(S, { day: 13, active: mk(151), ...common });
    assert.strictEqual(r.open, 13);
    assert.deepStrictEqual(spent, [['wood', 60], ['stone', 40]]);
    assert.strictEqual(res.wood, 40); assert.strictEqual(res.stone, 5);
    assert.strictEqual(blds.length, 1);
    assert.strictEqual(blds[0].type, MU.museumCfg(C).build); assert.strictEqual(blds[0].x, 30); assert.strictEqual(blds[0].plot, 'common:0:1');
    assert.ok(hs.some((h) => h.type === 'build' && h.museum === 'open' && /博物館が建った/.test(h.text)));
    assert.deepStrictEqual(firsts, ['museum_open']);
    // 次の日：もう建てない（島に 1 つ）
    MS.stepMuseum(S, { day: 14, active: mk(151), ...common });
    assert.strictEqual(blds.length, 1); assert.strictEqual(spent.length, 2);
    // config に museum がない時は何もしない
    assert.strictEqual(MS.stepMuseum({ ...S, config: { ...C, museum: undefined } }, { day: 1, active: mk(300), ...common }), null);
  });

  t('博物館：寄贈（早い者勝ち・持ち物が 1 つ減る・同じ物は 2 回入れない・1 日 3 点・名前が出る・コンプリート）', () => {
    const life = {
      amy: { inv: [{ item: 'fish_same', n: 1 }, { item: 'fish_aji', n: 2 }, { item: 'iron', n: 1 }, { item: 'gold', n: 1 }, { item: 'pearl', n: 1 }], diary: [{ day: 20, text: '' }] },
      bob: { inv: [{ item: 'fish_same', n: 2 }, { item: 'cobble', n: 1 }], diary: [{ day: 20, text: '' }] },
      cat: { inv: [{ item: 'log', n: 3 }], diary: [{ day: 20, text: '' }] },
    };
    const villagers = [{ key: 'amy', display: 'あみ' }, { key: 'bob', display: 'ぼぶ' }, { key: 'cat', display: 'きゃっと' }];
    const S = { config: C, state: { museum: { open: 5, site: { x: 0, z: 0 } } }, life, villagers, world: { buildings: [] }, museum: { items: {} } };
    const hs = [], diaries = {};
    const diary = (k, txt) => { diaries[k] = (diaries[k] || '') + txt; };
    const D0 = '2026-12-19';
    const play = { donate: { [D0]: {
      bob: [{ id: 'b1', item: 'fish_same', at: '2026-12-19T03:00:00.000Z' }, { id: 'b2', item: 'cobble', at: '2026-12-19T03:01:00.000Z' }],
      amy: [{ id: 'a1', item: 'fish_same', at: '2026-12-19T05:00:00.000Z' }, { id: 'a2', item: 'fish_aji', at: '2026-12-19T05:01:00.000Z' }, { id: 'a3', item: 'iron', at: '2026-12-19T05:02:00.000Z' }, { id: 'a4', item: 'gold', at: '2026-12-19T05:03:00.000Z' }, { id: 'a5', item: 'pearl', at: '2026-12-19T05:04:00.000Z' }],
      cat: [{ id: 'c1', item: 'fish_tai', at: '2026-12-19T01:00:00.000Z' }],
    } } };
    const r = MS.stepMuseum(S, { day: 20, active: villagers, play, hist: (type, text, ex) => hs.push({ type, text, ...(ex || {}) }), diary });
    const M = S.museum;
    // 早い者勝ち：同じ朝の 2 人なら押した時刻が早い bob
    assert.strictEqual(M.items.fish_same.by, 'bob'); assert.strictEqual(M.items.fish_same.name, 'ぼぶ'); assert.strictEqual(M.items.fish_same.day, 20);
    // 持ち物が 1 つ減る（寄贈できなかった amy のサメは減らない）
    assert.strictEqual(life.bob.inv.find((s) => s && s.item === 'fish_same').n, 1);
    assert.ok(!life.bob.inv.some((s) => s && s.item === 'cobble'), '1 つしかない丸石は枠ごとなくなる');
    assert.strictEqual(life.amy.inv.find((s) => s && s.item === 'fish_same').n, 1, 'おそかった人の物は減らない');
    // 1 日 3 点：amy は fish_same（もうある）をのぞいて アジ・鉄・金 の 3 点まで。真珠は 4 点目で入らない
    assert.deepStrictEqual(['fish_aji', 'iron', 'gold'].map((it) => M.items[it] && M.items[it].by), ['amy', 'amy', 'amy']);
    assert.ok(!M.items.pearl, '4 点目は入らない');
    assert.ok(life.amy.inv.some((s) => s && s.item === 'pearl'), '入らなかった物は持ち物に残る');
    // 持っていない物は入らない
    assert.ok(!M.items.fish_tai);
    assert.strictEqual(life.bob.donated, 2); assert.strictEqual(life.amy.donated, 3); assert.ok(!life.cat.donated);
    const why = Object.fromEntries(M.log.map((e) => [e.id, e.ok ? 'ok' : e.why]));
    assert.deepStrictEqual(why, { c1: 'no item', b1: 'ok', b2: 'ok', a1: 'taken', a2: 'ok', a3: 'ok', a4: 'ok', a5: 'limit' });
    // 名前：町の歴史・日記
    assert.ok(hs.some((h) => h.type === 'museum' && h.text.startsWith('ぼぶさんがサメを博物館に寄贈した') && h.item === 'fish_same' && h.who[0] === 'bob'), '「〇〇さんがサメを寄贈した」');
    assert.ok(/博物館にサメを寄贈した/.test(diaries.bob));
    assert.strictEqual(r.today.ok, 5);
    // 同じ寄贈はもう一度当てない（次の朝も pull に 3 日分入っている）・同じ物を 2 回入れない
    life.cat.inv.push({ item: 'fish_aji', n: 1 });
    const play2 = { donate: { ...play.donate, '2026-12-20': { cat: [{ id: 'c2', item: 'fish_aji', at: '2026-12-20T01:00:00.000Z' }], amy: [{ id: 'a6', item: 'pearl', at: '2026-12-20T02:00:00.000Z' }] } } };
    MS.stepMuseum(S, { day: 21, active: villagers, play: play2, hist: (type, text, ex) => hs.push({ type, text, ...(ex || {}) }), diary });
    assert.strictEqual(M.items.fish_aji.by, 'amy', '同じ物は最初の 1 人のまま');
    assert.ok(life.cat.inv.some((s) => s && s.item === 'fish_aji'), 'もうある物は持ち物から減らない');
    assert.strictEqual(M.items.pearl.by, 'amy', '次の日はまた 3 点まで');
    assert.strictEqual(life.bob.inv.find((s) => s && s.item === 'fish_same').n, 1, '前の日の寄贈は二度当てない');
    assert.strictEqual(hs.filter((h) => h.type === 'museum').length, 6);
    // 全部うまるとコンプリート（1 回だけ）
    for (const it of MU.museumItems(C)) if (!M.items[it]) M.items[it] = { by: 'amy', name: 'あみ', day: 21 };
    MS.stepMuseum(S, { day: 22, active: villagers, play: null, hist: (type, text, ex) => hs.push({ type, text, ...(ex || {}) }), diary, first: () => {} });
    MS.stepMuseum(S, { day: 23, active: villagers, play: null, hist: (type, text, ex) => hs.push({ type, text, ...(ex || {}) }), diary, first: () => {} });
    assert.strictEqual(M.complete, 22);
    assert.strictEqual(hs.filter((h) => h.museum === 'complete').length, 1);
    assert.ok(hs.some((h) => /博物館コンプリート/.test(h.text)));
  });

  at('博物館：受け口の /play/donate（閉じている間は 403・持っている物だけ・1 寄贈で書き込み 1 回・1 日 3 点・同じ物は 409）', async () => {
    const W = await imp('tools/webhook/worker.mjs');
    W._resetSiteConfig(); W._resetSiteFiles();
    const store = new Map(); let puts = 0;
    const kv = { get: async (k) => (store.has(k) ? store.get(k) : null), put: async (k, v) => { if (!String(k).startsWith('sus:')) puts++; store.set(k, v); } /* sus:（チート疑いの記録。寄贈できない物を送った時）は寄贈の書き込みに数えない */, delete: async (k) => { store.delete(k); }, list: async ({ prefix }) => ({ keys: [...store.keys()].filter((k) => k.startsWith(prefix)).map((name) => ({ name })), list_complete: true }) };
    let stateJ = { day: 5, museum: { open: 0, need: 150, have: 114 } }, museumJ = { items: {} };
    const lifeJ = { bob: { inv: [{ item: 'fish_aji', n: 2 }, { item: 'fish_same', n: 1 }, { item: 'iron', n: 1 }, { item: 'gold', n: 1 }, { item: 'pearl', n: 1 }, { item: 'log', n: 5 }], slots: 9 } };
    const realFetch = globalThis.fetch;
    globalThis.fetch = async (url) => {
      const u = String(url);
      if (u.endsWith('/data/config.json')) return new Response(fs.readFileSync(path.join(ROOT, 'data', 'config.json'), 'utf8'), { status: 200 });
      if (u.endsWith('/data/state.json')) return new Response(JSON.stringify(stateJ), { status: 200 });
      if (u.endsWith('/data/museum.json')) return new Response(JSON.stringify(museumJ), { status: 200 });
      if (u.endsWith('/data/life.json')) return new Response(JSON.stringify(lifeJ), { status: 200 });
      if (u.endsWith('/data/workshop.json')) return new Response('{}', { status: 200 });
      return new Response('{}', { status: 404 });
    };
    try {
      const env = { TOWN_KV: kv, DM_QUEUE_TOKEN: 'q'.repeat(24), SITE_ORIGIN: 'https://isle.example' };
      const tok = await W.issueMe(env, 'bob', Date.parse('2026-12-01T03:00:00Z'));
      const now = Date.parse('2026-12-01T04:00:00Z');
      const call = (p, body) => W.playApi(new Request('https://w.example' + p, { method: body ? 'POST' : 'GET', headers: { Authorization: 'Bearer ' + tok, 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined }), env, now);
      puts = 0;
      let r = await call('/play/donate', { item: 'fish_aji' });
      assert.strictEqual(r.status, 403, '博物館が建つまで閉じている'); assert.strictEqual(puts, 0);
      stateJ = { day: 6, museum: { open: 6 } }; museumJ = { items: { fish_same: { by: 'amy', name: 'あみ', day: 6 } } };
      W._resetSiteFiles();
      r = await call('/play/donate', { item: 'log' }); assert.strictEqual(r.status, 400, '博物館に並べない物');
      r = await call('/play/donate', { item: 'fish_tai' }); assert.strictEqual(r.status, 400, '持っていない物'); assert.strictEqual((await r.json()).error, 'no item');
      r = await call('/play/donate', { item: 'fish_same' }); assert.strictEqual(r.status, 409, 'もうある物');
      assert.strictEqual(puts, 0, 'だめな時は書かない');
      for (const [i, it] of ['fish_aji', 'iron', 'gold'].entries()) {
        puts = 0;
        r = await call('/play/donate', { item: it });
        assert.strictEqual(r.status, 200, it);
        assert.strictEqual(puts, 1, 'KV の書き込みは 1 寄贈 1 回');
        assert.strictEqual((await r.json()).left, 2 - i);
      }
      puts = 0;
      r = await call('/play/donate', { item: 'pearl' }); assert.strictEqual(r.status, 429, '1 日 3 点まで'); assert.strictEqual(puts, 0);
      r = await call('/play/donate', { item: 'fish_aji' }); assert.strictEqual(r.status, 409, 'きょう押した物はもう押せない');
      const rec = JSON.parse(store.get('dn:2026-12-01:bob'));
      assert.deepStrictEqual(rec.items.map((x) => x.item), ['fish_aji', 'iron', 'gold']);
      assert.ok(rec.items.every((x) => /^[A-Za-z0-9]{4,24}$/.test(x.id) && Date.parse(x.at) === now));
      const g = await (await call('/play/donate')).json();
      assert.strictEqual(g.left, 0); assert.strictEqual(g.donate.items.length, 3);
      // pull で取り込める形（tools/play.js）→ tools/museum.js が読む形
      const PL = require(path.join(ROOT, 'tools', 'play.js'));
      const pull = await (await W.playApi(new Request('https://w.example/play/pull?days=1', { headers: { Authorization: 'Bearer ' + env.DM_QUEUE_TOKEN } }), env, now)).json();
      const cl = PL.clean(pull);
      assert.deepStrictEqual(cl.donate['2026-12-01'].bob.map((x) => x.item), ['fish_aji', 'iron', 'gold']);
      assert.deepStrictEqual(MS.donationsOf(cl).map((d) => [d.v, d.item, d.date]), [['bob', 'fish_aji', '2026-12-01'], ['bob', 'iron', '2026-12-01'], ['bob', 'gold', '2026-12-01']]);
      assert.deepStrictEqual(PL.clean({ donate: { '2026-12-01': { 'bad key!': [{ id: 'abcd1234', item: 'iron', at: '2026-12-01T00:00:00Z' }], ok: [{ id: 'x', item: 'iron', at: 'no' }] } } }).donate, { '2026-12-01': {} }, '変な形は捨てる');
    } finally { globalThis.fetch = realFetch; }
  });

  t('博物館：画面（寄贈は町の画面の博物館の画面から・遊ぶページには出さない・名前を出す・？のシルエット・建設中の姿）', () => {
    const html = fs.readFileSync(path.join(ROOT, 'play.html'), 'utf8');
    assert.ok(!html.includes('data-tab="donate"') && !html.includes('id="donate"'), '遊ぶページに寄贈のタブはない');
    const main = fs.readFileSync(path.join(ROOT, 'js', 'play', 'main.js'), 'utf8');
    assert.ok(!main.includes('makeDonate'), '遊ぶページでは寄贈しない');
    const cp = fs.readFileSync(path.join(ROOT, 'js', 'chestpanel.js'), 'utf8');
    const dj = fs.readFileSync(path.join(ROOT, 'js', 'play', 'donate.js'), 'utf8');
    assert.ok(/export function openMuseumPanel/.test(cp) && cp.includes('mountDonate(') && dj.includes('makeStore(W'), '博物館の画面で、遊ぶページと同じ仕組みで寄贈');
    assert.ok(/data-act="donate"/.test(cp) && cp.includes("btn: p.el.querySelector('[data-act=\"donate\"]')"), '寄贈するのボタンは下の行（閉じるの横）');
    assert.ok(dj.includes('S.sel') && dj.includes('role="option"'), '一覧で 1 つ選んでから寄贈する');
    const mhtml = fs.readFileSync(path.join(ROOT, 'museum.html'), 'utf8');
    assert.ok(mhtml.includes('mountDonate(') && mhtml.includes('id="dnbtn"') && !mhtml.includes('町の博物館から寄贈'), '展示のページでもそのまま寄贈');
    assert.ok(!/openMuseumPanel[\s\S]*href="play\.html"/.test(cp), '博物館の画面から遊ぶページへは飛ばさない');
    assert.ok(fs.readFileSync(path.join(ROOT, 'js', 'play', 'donate.js'), 'utf8').includes('dn-guest'), 'つながっていない人は、寄贈するを押すとその場でつなぎ方');
    const tw = fs.readFileSync(path.join(ROOT, 'js', 'town.js'), 'utf8');
    assert.ok(tw.includes('openMuseum(b)') && /b\.type === MUC\.build\)(?: \|\| b\.type === 'workbench'\))? \{ \/\/ 博物館(?:・作業台)?：建物の大きさ/.test(tw), '博物館の当たり箱・押すと博物館の画面');
    const dn = fs.readFileSync(path.join(ROOT, 'js', 'play', 'donate.js'), 'utf8');
    assert.ok(dn.includes('donatable(') && dn.includes('store.donate('), '持ち物の中で、まだない物だけ');
    const store = fs.readFileSync(path.join(ROOT, 'js', 'play', 'store.js'), 'utf8');
    assert.ok(store.includes("'/play/donate'"));
    const mh = fs.readFileSync(path.join(ROOT, 'museum.html'), 'utf8');
    assert.ok(mh.includes('？') && mh.includes('who(e)') && mh.includes('建設中'), '名前・？のシルエット・建設中');
    assert.ok(mh.includes("get('demo') === '1'") && mh.includes('demoMuseum'), '見本は本番のデータを使わない');
    const town = fs.readFileSync(path.join(ROOT, 'js', 'town.js'), 'utf8');
    assert.ok(town.includes('muSt && muSt.open') && town.includes('makeBuildSite('), '建つまでは建設中の姿・建ったら展示を読む');
    assert.ok(/plan\.started \? new THREE\.Group\(\) : makeBuildSite\(/.test(town), '材料を集めている建物（state.plan）も建設中の姿');
    const m3 = fs.readFileSync(path.join(ROOT, 'js', 'museum3d.js'), 'utf8');
    assert.ok(/export function makeBuildSite/.test(m3) && /export function makeMuseum/.test(m3));
    const wd = fs.readFileSync(path.join(ROOT, '.github', 'workflows', 'daily.yml'), 'utf8');
    assert.ok(wd.includes('data/museum.json'), '毎日の更新で museum.json もコミットする');
    const j = JSON.parse(fs.readFileSync(path.join(TOWN_DIR, 'museum.json'), 'utf8'));
    assert.ok(j.items && typeof j.items === 'object' && !Array.isArray(j.items), '展示は { 品: {by,...} } の形（本番では寄贈が入るので空とは限らない）');
  });

  t('博物館：sim.js を写しのデータで流す（人数が届いた朝に建ち、次の朝に寄贈が並ぶ）', () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'museum-'));
    try {
      fs.cpSync(TOWN_DIR, tmp, { recursive: true }); fs.copyFileSync(path.join(ROOT, 'data', 'config.json'), path.join(tmp, 'config.json')); // 設定は今の config.json
      const cfg = JSON.parse(fs.readFileSync(path.join(tmp, 'config.json'), 'utf8'));
      cfg.museum.unlockVillagers = 1; cfg.museum.cost = { wood: 0, stone: 0 }; // 写しだけ：すぐ建つ
      fs.writeFileSync(path.join(tmp, 'config.json'), JSON.stringify(cfg));
      { // 写しだけ：本番はもう建っているので、建つ前にもどしてから流す
        const ST0 = require(path.join(ROOT, 'tools', 'store.js'));
        const s0 = JSON.parse(fs.readFileSync(path.join(tmp, 'state.json'), 'utf8')); s0.museum = { open: 0, site: s0.museum.site }; if (s0.firsts) delete s0.firsts.museum_open;
        fs.writeFileSync(path.join(tmp, 'state.json'), JSON.stringify(s0));
        const w0 = ST0.readWorld(tmp); w0.buildings = w0.buildings.filter((b) => b.type !== cfg.museum.build); ST0.writeWorld(tmp, w0);
      }
      const run = () => execFileSync(process.execPath, [path.join(ROOT, 'tools', 'sim.js')], { cwd: ROOT, env: { ...process.env, TOWN_DATA: tmp, GITHUB_ACTIONS: '' }, stdio: 'pipe' });
      run();
      let st = JSON.parse(fs.readFileSync(path.join(tmp, 'state.json'), 'utf8'));
      assert.ok(st.museum && st.museum.open === st.day, '建った：' + JSON.stringify(st.museum));
      const world = JSON.parse(fs.readFileSync(path.join(tmp, 'world.json'), 'utf8'));
      const b = world.buildings.find((x) => x.type === cfg.museum.build);
      assert.ok(b, 'world.json に博物館');
      assert.strictEqual(world.buildings.filter((x) => x.type === cfg.museum.build).length, 1);
      // 寄贈：1 人の持ち物の空いた枠に真珠を 1 つ入れて（写しだけ。食べたり運んだりしない物）、受け口の形で積む
      const ST = require(path.join(ROOT, 'tools', 'store.js'));
      const life = ST.readLife(tmp);
      const vs = JSON.parse(fs.readFileSync(path.join(tmp, 'villagers.json'), 'utf8')).filter((v) => v.joinedDay <= st.day && !v.gone);
      const who = vs.find((v) => life[v.key] && (life[v.key].inv || []).some((s) => !s)), item = 'pearl';
      const inv = life[who.key].inv, i0 = inv.findIndex((s) => !s);
      inv[i0] = { item, n: 1 }; ST.writeLife(tmp, life);
      const before = (ST.readLife(tmp)[who.key].inv || []).filter((s) => s && s.item === item).reduce((a, s) => a + s.n, 0);
      fs.mkdirSync(path.join(tmp, 'inbox'), { recursive: true });
      fs.writeFileSync(path.join(tmp, 'inbox', 'play.json'), JSON.stringify({ donate: { [st.date]: { [who.key]: [{ id: 'test0001', item, at: new Date().toISOString() }] } } }));
      run();
      st = JSON.parse(fs.readFileSync(path.join(tmp, 'state.json'), 'utf8'));
      const M = JSON.parse(fs.readFileSync(path.join(tmp, 'museum.json'), 'utf8'));
      assert.ok(M.items[item] && M.items[item].by === who.key && M.items[item].name, "名前つきで並ぶ：" + JSON.stringify([item, who.key, M.log, before, (ST.readLife(tmp)[who.key] || {}).inv]));
      const after = (ST.readLife(tmp)[who.key].inv || []).filter((s) => s && s.item === item).reduce((a, s) => a + s.n, 0);
      assert.strictEqual(after, before - 1, '持ち物から 1 つ減る');
      const hs = JSON.parse(fs.readFileSync(path.join(tmp, 'history.json'), 'utf8'));
      assert.ok(hs.some((h) => h.type === 'museum' && h.item === item && h.text.includes('さんが')));
    } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
    // 本物の data/：村人が 150 人をこえた 5 日目に建った（島に 1 つ・町割りの道や広場・集会所にかからない）
    const real = JSON.parse(fs.readFileSync(path.join(TOWN_DIR, 'state.json'), 'utf8'));
    if (real.museum && real.museum.open > 0) { // 始め直した島（150 人より前）では建っていない
    const rw = require(path.join(ROOT, 'tools', 'store.js')).readWorld(TOWN_DIR);
    const rb = rw.buildings.filter((b) => b.type === 'hakubutsukan');
    assert.strictEqual(rb.length, 1, '博物館は島に 1 つ');
    assert.strictEqual(rb[0].id, real.museum.building);
    for (const b of rw.buildings) if (b !== rb[0]) assert.ok(Math.hypot(b.x - rb[0].x, b.z - rb[0].z) > 11, 'ほかの建物とはなれている：' + b.id);
    const hs = JSON.parse(fs.readFileSync(path.join(TOWN_DIR, 'history.json'), 'utf8'));
    assert.ok(hs.some((h) => h.type === 'build' && h.museum === 'open' && /博物館が建った/.test(h.text)), '年表に「博物館が建った」');
    } else assert.ok(!real.museum || real.museum.have < real.museum.need, '150 人より前なので、まだ建っていない');
  });
};

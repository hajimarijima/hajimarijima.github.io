'use strict';
// レイド（/play/raid）：本物の受け口と、メモリの中の D1（sqlite）で確かめる。同時に送る・2 重に送る・上限・早すぎ・4 回目・時間外・日付またぎ・宝箱は 1 人 1 回・管理者だけ
const fs = require('fs');
const path = require('path');
const assert = require('assert');

module.exports = function raidTests({ at, ROOT }) {
  const imp = (f) => import(require('url').pathToFileURL(path.join(ROOT, f)).href);
  const HOUR = 3600e3, J = (s) => Date.parse(s + '+09:00'); // 日本時間
  async function world(raid, extra = {}) {
    const { DatabaseSync } = require('node:sqlite'), W = await imp('tools/webhook/worker.mjs'), sq = new DatabaseSync(':memory:');
    W._resetPlayTable(); W._resetRaidTable(); W._resetSiteConfig(); W._resetWriteCount();
    const st = (q, a = []) => ({ bind: (...x) => st(q, x), run: async () => ({ success: true, meta: { changes: Number(sq.prepare(q).run(...a).changes) } }), first: async () => sq.prepare(q).get(...a) || null, all: async () => ({ results: sq.prepare(q).all(...a) }) });
    const batch = async (L) => { sq.exec('BEGIN'); try { const o = []; for (const x of L) o.push(await x.run()); sq.exec('COMMIT'); return o; } catch (e) { sq.exec('ROLLBACK'); throw e; } };
    let q = Promise.resolve(); // batch は 1 つずつ（本物の D1 と同じく、途中にほかの書き込みは入らない）
    const env = { PLAY_DB: { prepare: (s) => st(s), batch: (L) => (q = q.then(() => batch(L))) }, DM_QUEUE_TOKEN: 'q'.repeat(24), SITE_ORIGIN: 'http://x.test' };
    const cfg = { play: {}, adventure: { on: true, raid, classLv: 5, like: { src: 'post', post: 'ABCDEFGHIJK' }, raidCfg: { from: '20:00', to: '22:00', tries: 3, hp: 1000000, hpUp: 1.1, test: { always: false, tries: 3, hp: 500000 }, ...extra } } };
    const tok = {}, f0 = globalThis.fetch; let deep = 0;
    const call = async (v, now, body) => {
      const t = await (tok[v] = tok[v] || W.issueMe(env, v)); deep++;
      globalThis.fetch = async (u) => { if (String(u).includes('config.json')) return new Response(JSON.stringify(cfg)); throw new Error('no net'); };
      try { const r = await W.playApi(new Request('http://x.test/play/raid', { method: body ? 'POST' : 'GET', headers: { Authorization: 'Bearer ' + t }, body: body ? JSON.stringify(body) : undefined }), env, now); return { s: r.status, ...(await r.json()) }; } finally { if (!--deep) globalThis.fetch = f0; }
    };
    return { W, sq, env, cfg, call, staff: (v) => sq.prepare('INSERT OR REPLACE INTO play (k, v, at) VALUES (?, ?, 0)').run('staff:' + v, '{"villager":{}}') };
  }
  const T0 = J('2026-12-13T20:10:00');
  const fight = async (w, v, now, dmg, sec = 31) => { const a = await w.call(v, now, { do: 'start', job: 'sword' }); assert.strictEqual(a.s, 200, JSON.stringify(a)); return w.call(v, now + sec * 1000, { do: 'end', run: a.run, dmg }); };

  at('レイド：同時に送っても体力は正しくへる・同じ印を 2 回送っても 1 回だけ・順位は本当に戦った人だけ', async () => {
    const w = await world(true), V = ['aaa', 'bbb', 'ccc', 'ddd'], runs = [];
    for (const v of V) runs.push(await w.call(v, T0, { do: 'start', job: 'sword' }));
    const ends = await Promise.all(V.flatMap((v, i) => [0, 1].map(() => w.call(v, T0 + 31e3, { do: 'end', run: runs[i].run, dmg: 100000 + i }))));
    assert.ok(ends.every((r) => r.s === 200), JSON.stringify(ends[0]));
    const g = await w.call('aaa', T0 + 40e3);
    assert.strictEqual(g.boss.hp, 1000000 - 400006, '4 人 × 2 重でも 4 回分だけ'); assert.strictEqual(g.n, 4);
    assert.deepStrictEqual(g.rank.map((r) => r.v), ['ddd', 'ccc', 'bbb', 'aaa']); assert.strictEqual(g.me.rank, 4);
    const again = await w.call('aaa', T0 + 50e3, { do: 'end', run: runs[0].run, dmg: 300000 });
    assert.ok(again.again && again.dmg === 100000 && again.boss.hp === 1000000 - 400006, '送り直しは前の結果だけ');
    assert.strictEqual((await w.call('bbb', T0 + 50e3, { do: 'end', run: runs[0].run, dmg: 5 })).s, 404, '人の印は使えない');
  });

  at('レイド：上限をこえる・早すぎるダメージははじいて チート疑い に残す・体力は減らない', async () => {
    const w = await world(true);
    assert.strictEqual((await fight(w, 'aaa', T0, 5000000)).error, 'bad damage');
    assert.strictEqual((await fight(w, 'aaa', T0 + 60e3, 1000, 1)).error, 'bad time');
    const a = await w.call('aaa', T0 + 120e3, { do: 'start' });
    assert.strictEqual((await w.call('aaa', T0 + 125e3, { do: 'end', run: a.run, dmg: 700000 })).error, 'bad damage', '5 秒では出せない数');
    assert.strictEqual((await w.call('aaa', T0 + 155e3, { do: 'end', run: a.run, dmg: 1000 })).s, 409, 'はじいた印はもう使えない');
    const g = await w.call('bbb', T0 + 200e3); assert.ok(g.boss.hp === 1000000 && g.n === 0);
    const s = JSON.parse(w.sq.prepare("SELECT v FROM play WHERE k = 'sus:aaa'").get().v); assert.strictEqual(s.n, 3); assert.ok(s.last.every((x) => x.path === '/play/raid'));
  });

  at('レイド：1 日 3 回（同時に 5 回おしても 3 回）・時間外は始められない・日をまたぐと戻る・始めた戦いは閉まったあとも届く', async () => {
    const w = await world(true);
    const L = await Promise.all([0, 1, 2, 3, 4].map(() => w.call('aaa', T0, { do: 'start' }))); assert.deepStrictEqual(L.map((r) => r.s).sort(), [200, 200, 200, 429, 429]);
    assert.strictEqual((await w.call('aaa', T0 + HOUR)).me.left, 0);
    const c = await w.call('bbb', J('2026-12-13T19:59:59'), { do: 'start' }); assert.ok(c.s === 409 && c.error === 'closed' && c.next === J('2026-12-13T20:00:00'));
    assert.strictEqual((await w.call('bbb', J('2026-12-13T22:00:00'), { do: 'start' })).next, J('2026-12-14T20:00:00'));
    assert.strictEqual((await fight(w, 'bbb', J('2026-12-13T21:59:50'), 1000)).s, 200, '時間内に始めた戦い');
    assert.strictEqual((await w.call('aaa', J('2026-12-14T20:00:00'))).me.left, 3, '次の日');
    const n = await world(true, { from: '23:00', to: '01:00' }); // 日付をまたぐ時間
    const r = await fight(n, 'aaa', J('2026-12-13T23:59:50'), 1000); assert.ok(r.s === 200 && r.me.left === 3 && r.open, '0 時をまたいでも届く・回数は戻っている');
    assert.strictEqual((await n.call('aaa', J('2026-12-14T01:00:00'))).open, false);
  });

  at('レイド：倒すと次のボス・宝箱は戦った人に 1 回だけ・倒した後に届いた分もその人のごほうびになる', async () => {
    const w = await world(true), b2 = await w.call('bbb', T0, { do: 'start' });
    for (let i = 0; i < 3; i++) await fight(w, 'aaa', T0 + i * 60e3, 200000);
    const k = await fight(w, 'ccc', T0 + 200e3, 400000);
    { const q = await world(true); await q.call('aaa', T0); q.sq.exec('UPDATE raid_boss SET hp = 20000'); assert.ok((await fight(q, 'aaa', T0, 20000, 1)).down, 'のこり少しなら、すぐ倒しても通る'); }
    assert.ok(k.down && k.boss.lvl === 2 && k.boss.hp === k.boss.max && k.boss.max === w.W.raidHp(1000000, 1.1, 2) && k.n === 0, '次のボスへ');
    assert.deepStrictEqual(k.chests, [1]);
    const late = await w.call('bbb', T0 + 260e3, { do: 'end', run: b2.run, dmg: 5000 }); assert.ok(late.down && late.boss.hp === late.boss.max && late.chests.length === 1);
    const C = await Promise.all([0, 1].map(() => w.call('aaa', T0 + 300e3, { do: 'claim' }))); assert.deepStrictEqual(C.map((r) => r.opened.length).sort(), [0, 1], '同時に開けても 1 回'); assert.deepStrictEqual(C.find((r) => r.opened.length).gift, { stone: 8, hiden: 1 });
    assert.deepStrictEqual((await w.call('ddd', T0 + 300e3, { do: 'claim' })).opened, [], '戦っていない人には出ない');
    const g = await w.call('aaa', T0 + 310e3); assert.ok(g.kills === 1 && !g.chests.length);
    assert.ok(!JSON.stringify([w.W.raidGift(1e6), w.W.raidChest(1), w.W.raidChest(2)]).includes('coin'), '島コインは入れない');
  });

  at('レイド：みんなに出す前は管理者だけ・ためしの記録は本番と別・強さはクラスの Lv と装備といいね応援', async () => {
    const w = await world(false); await w.call('aaa', T0); w.staff('adm');
    assert.strictEqual((await w.call('aaa', T0)).s, 403); assert.strictEqual((await w.call('aaa', T0, { do: 'start' })).s, 403);
    const r = await fight(w, 'adm', T0, 100000); assert.ok(r.s === 200 && r.test && r.boss.hp === 400000 && r.rank[0].st === 1);
    w.cfg.adventure.raid = true; w.W._resetSiteConfig(); const m = await w.call('aaa', T0 + 60e3); assert.ok(m.boss.hp === 1000000 && m.n === 0 && !m.test, '本番は新しいボスから');
    const P = w.W.raidPow, sv = (lv, forge) => JSON.stringify({ JL: { sword: lv }, 'town.dg.forge': JSON.stringify(forge) });
    assert.strictEqual(P({}, 'sword', 0).pow, 1.1); assert.strictEqual(P({}, 'sword', 50).pow, 1.65); assert.strictEqual(P({ save: sv(999, {}) }, 'sword').lv, 50, 'Lv は 50 まで');
    assert.ok(P({ top: 25, save: sv(10, { boss_w: 2 }) }, 'sword').gear === 12 && P({ top: 10, save: sv(10, { boss_w: 2, b100_w: 3 }) }, 'sword').gear === 0, '装備はその大ボスの階まで行った人だけ');
    const F = await imp('js/dungeon/floors.js'); for (const [l, c] of [[{ post: 730 }, {}], [{ post: 99999 }, {}], [null, {}], [{ latest: 250 }, { src: 'latest' }]]) assert.strictEqual(w.W.likePctOf(l, c), F.likePct(l, c));
  });

  at('レイド：受け口の技の表は raid_jobs.js と同じ・時計は画面と同じ・画面は受け口の数だけを使う', async () => {
    const W = await imp('tools/webhook/worker.mjs'), M = await imp('raid_jobs.js'), R = await imp('js/raidwin.js'), rt = fs.readFileSync(path.join(ROOT, 'raid_test.html'), 'utf8');
    const sup = (s) => ['回復', '守り', '強化'].includes(s.t) || !!(s.fx && s.fx.shape === 'support');
    for (const j of M.JOBS) {
      const N = j.sk.filter((s) => typeof s.lv === 'number'), lo = (f) => Math.min(99, ...N.filter(f).map((s) => s.lv));
      assert.deepStrictEqual(W.RAID_JOB[j.key], [M.cdOf(j.atk), N.filter((s) => !sup(s)).map((s) => [M.cdOf(s), Math.round(((s.fx || {}).base || 30 + s.c * 2.5) * Math.max(1, (s.fx || {}).hits || 1) * 120 * (s.t === '必殺' ? 1.5 : 1)), s.lv]), lo((s) => sup(s) && !['回復', '守り'].includes(s.t)), lo((s) => s.t === '弱体')], j.key + '：技を変えたら worker.mjs の RAID_JOB も直す');
    }
    for (const C of [{ from: '20:00', to: '22:00' }, { from: '23:30', to: '01:00' }]) for (let i = 0; i < 48; i++) assert.deepStrictEqual(R.raidWin(C, T0 + i * HOUR / 2), W.raidWin(C, T0 + i * HOUR / 2));
    assert.ok(!rt.includes('島コイン') && !rt.includes('town.raidTest') && !/hit\(n, (a|v)\./.test(rt), 'うその島コイン・作り物のダメージはない');
    assert.ok(rt.includes("NET({ do: 'start'") && rt.includes("NET({ do: 'end'") && rt.includes('30e3'), '始まり・終わり・30 秒おき');
  });
};

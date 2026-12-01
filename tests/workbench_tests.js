'use strict';
// 作業台（テスト中）：js/play/craft.js（道具を作る・ランクを上げる）・js/chestpanel.js の openWorkbenchPanel・町の画面で作業台を押すと開く
const fs = require('fs');
const path = require('path');
const assert = require('assert');

module.exports = function workbenchTests({ t, at, ROOT }) {
  const imp = (f) => import(require('url').pathToFileURL(path.join(ROOT, f)).href);
  const C = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'config.json'), 'utf8'));
  const rd = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');

  at('作業台：道具ごとに次のランク（木 → 石 → 鉄 → ダイヤ。金のわき道はダイヤへ）と、ランクが上がるほどとれる数が増える', async () => {
    const M = await imp('js/play/craft.js');
    assert.deepStrictEqual(M.WB_KINDS, ['fishing_rod', 'axe', 'pickaxe', 'shovel', 'hoe', 'sword']);
    const none = M.workbenchRows(C, []);
    assert.deepStrictEqual(none.map((r) => r.next), M.WB_KINDS.map((k) => 'wood_' + k), '持っていなければ木の道具から');
    assert.ok(none.every((r) => r.tier === 'hand' && r.from && Object.keys(r.from).length), '素手から・材料つき');
    const rows = M.workbenchRows(C, [{ item: 'wood_axe', dur: 30, max: 30 }, { item: 'stone_pickaxe', dur: 60, max: 60 }, { item: 'iron_hoe' }, { item: 'gold_shovel' }, { item: 'diamond_sword' }]);
    const by = Object.fromEntries(rows.map((r) => [r.kind, r]));
    assert.strictEqual(by.axe.next, 'stone_axe');
    assert.strictEqual(by.pickaxe.next, 'iron_pickaxe');
    assert.strictEqual(by.hoe.next, 'diamond_hoe', '鉄の次はダイヤ（金はとれる数が下がるので出さない）');
    assert.strictEqual(by.shovel.next, 'diamond_shovel', '金を持っていれば次はダイヤ');
    assert.strictEqual(by.sword.next, null, 'ダイヤはいちばん上');
    const T = C.crafting.tiers;
    for (let i = 2; i < M.WB_RANK.length; i++) assert.ok(T[M.WB_RANK[i]].drop > T[M.WB_RANK[i - 1]].drop || (M.WB_RANK[i - 1] === 'wood' && T.stone.drop > T.wood.drop), 'ランクが上がるととれる数が増える ' + M.WB_RANK[i]);
    for (const r of none) assert.ok(C.crafting.recipes[r.next], 'config のレシピ ' + r.next);
    assert.ok(/とれる数 ×1\.5/.test(M.fxText(T.iron)));
  });

  at('作業台：見本の持ち物で、石の斧へランクを上げると前の斧はチェストへ・材料が減る（遊ぶの「作る」と同じ craft の頼み）', async () => {
    const { makeStore } = await imp('js/play/store.js');
    const L = { inv: [{ item: 'wood_axe', dur: 30, max: 30 }, { item: 'cobble', n: 5 }, { item: 'log', n: 2 }], slots: 6, level: 3, badges: { lumber: 0 } };
    const st = makeStore({ config: C, mode: 'demo' }, L);
    const before = await st.shop();
    const r = await st.shopDo({ t: 'craft', recipe: 'stone_axe' });
    const inv = r.inv.filter(Boolean);
    assert.ok(inv.some((s) => s.item === 'stone_axe'), '石の斧ができる');
    assert.ok(!inv.some((s) => s.item === 'wood_axe'), '木の斧は持ち物から出る（島のチェストへ）');
    const cob = (x) => x.filter(Boolean).filter((s) => s.item === 'cobble').reduce((a, s) => a + s.n, 0);
    assert.strictEqual(cob(before.inv) - cob(r.inv), 3, '丸石 3 つ使う');
    await assert.rejects(() => st.shopDo({ t: 'craft', recipe: 'stone_axe' }), /同じか、もっと良い物/, '同じランクはもう作れない');
    await assert.rejects(() => st.shopDo({ t: 'craft', recipe: 'iron_axe' }), /バッジ|足りない/, '鉄は熟練度か材料が要る');
  });

  t('作業台：町の作業台を押すと作業台の画面（博物館と同じ作り・「作る」は閉じるの横）。つながっていない人はその場でつなぎ方。折り返さない', () => {
    const cp = rd('js/chestpanel.js'), town = rd('js/town.js'), cr = rd('js/play/craft.js');
    assert.ok(/export function openWorkbenchPanel[\s\S]*?foot: '<button type="button" class="btn go" data-act="craft" disabled>作る<\/button>'/.test(cp), '下の行に「作る」');
    assert.ok(cp.includes("import('./play/craft.js')") && cp.includes('mountWorkbench('), '作業台の欄は js/play/craft.js');
    assert.ok(/b\.type === 'workbench'\) \{ \/\/ 博物館・作業台/.test(town) && town.includes("if (b.type === 'workbench') { openWorkbench(b); return; }"), '見えない当たり箱と、押すと作業台の画面');
    assert.ok(cr.includes('ランクを上げる') && cr.includes("'作る'") && cr.includes("store.shopDo({ t: 'craft', recipe })"), 'ボタンは「作る」/「ランクを上げる」・頼みは craft');
    assert.ok(cr.includes('DM で「${jw}」と送ると専用リンクが届きます') && cr.includes('S.guestAsk = true'), 'つながっていない人は押すとつなぎ方');
    assert.ok(/\.btn\.wb-btn \{ white-space: nowrap/.test(cr) && /p\.wb-left \{[^}]*white-space: nowrap/.test(cr) && /\.wb-join p \{[^}]*white-space: nowrap/.test(cr), 'ボタン・案内は折り返さない');
    assert.ok(cr.includes('role="option"') && cr.includes('S.sel'), '1 つ選んでから押す');
  });
};

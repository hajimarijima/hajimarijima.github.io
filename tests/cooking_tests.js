'use strict';
// 料理（tools/cooking.js・config.cooking）：材料が減る・料理名が日記と島の出来事に出る・材料がない時は今までどおり・好物の一言・食べ物の消費のつり合い。tests/run_tests.js から読む
const fs = require('fs');
const os = require('os');
const path = require('path');
const assert = require('assert');
const { execFileSync } = require('child_process');

module.exports = function cookingTests({ t, ROOT }) {
  const COOK = require(path.join(ROOT, 'tools', 'cooking'));
  const STORE = require(path.join(ROOT, 'tools', 'store'));
  const cfg = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'config.json'), 'utf8'));
  const CK = cfg.cooking;
  const VAL = (it) => (cfg.items[it] && cfg.items[it].value) || {};
  const R = (id) => CK.recipes.find((r) => r.id === id);

  t('料理：config の料理は材料が品物にあり、ふくれる量が材料の値とつり合う', () => {
    assert.ok(CK && CK.enabled && CK.recipes.length >= 8);
    for (const r of CK.recipes) {
      for (const it of Object.keys(r.from)) assert.ok(it === 'fish' || cfg.items[it], `${r.name} の材料 ${it} が品物にある`);
      if (r.full == null) continue;
      const v = Object.entries(r.from).reduce((s, [it, n]) => s + (VAL(it).food || 0) * n, 0);
      assert.ok(Math.abs(r.full - v * (CK.bonus ?? 1)) <= 0.12, `${r.name}：ふくれる量 ${r.full} と材料の値 ${v} がつり合う`);
    }
    for (const id of ['grilled_fish', 'bread', 'baked_apple', 'grilled_meat', 'fish_set', 'shark_steak']) assert.ok(R(id), id);
    assert.ok(R('shark_steak').rare, 'サメのステーキはごちそう');
  });

  t('料理：焼き魚は値の小さいふつうの魚から使い、サメ・マグロは焼き魚にしない。パンは小麦 2', () => {
    const p = COOK.planDish(R('grilled_fish'), { fish_tai: 3, fish_funa: 2, fish_same: 1 }, CK, VAL);
    assert.deepStrictEqual(p.use, { fish_funa: 1 });
    assert.strictEqual(COOK.planDish(R('grilled_fish'), { fish_same: 1, fish_maguro: 1 }, CK, VAL), null, 'ごちそうの魚だけなら焼き魚はできない');
    assert.strictEqual(COOK.planDish(R('bread'), { wheat: 1 }, CK, VAL), null);
    assert.deepStrictEqual(COOK.planDish(R('bread'), { wheat: 5 }, CK, VAL).use, { wheat: 2 });
    assert.ok(Math.abs(COOK.fullOf(R('grilled_fish'), { value: 0.6 }, CK) - 0.6 * (CK.bonus ?? 1)) < 1e-9, '値で変わる料理は 材料の値 × bonus');
  });

  t('料理：材料がない時は作らない（今までどおり生で食べる）・材料が減る', () => {
    const opt = { CK, VAL, food: '', seed: 'x' };
    assert.strictEqual(COOK.planMeal({ seeds: 30, log: 9, cobble: 4 }, opt), null);
    assert.strictEqual(COOK.planMeal({}, opt), null);
    const inv = [{ item: 'axe', dur: 10 }, { item: 'wheat', n: 3 }, { item: 'log', n: 5 }];
    const m = COOK.planMeal(COOK.invBag(inv), opt);
    assert.ok(m && m.dishes[0].r.id === 'bread', '持ち物の小麦でパン');
    COOK.takeFromInv(inv, m.dishes[0].p.use);
    assert.strictEqual(inv[1].n, 1, '小麦が 2 へった');
    assert.strictEqual(inv[0].dur, 10, '道具はさわらない');
  });

  t('料理：好物（プロフィールの food）の料理を先に作り、日記にうれしい一言', () => {
    assert.ok(COOK.isFavorite(R('hot_milk'), 'ミルク'));
    assert.ok(COOK.isFavorite(R('grilled_fish'), '魚'));
    assert.ok(COOK.isFavorite(R('baked_apple'), 'りんご'));
    assert.ok(!COOK.isFavorite(R('bread'), 'ミルク'));
    assert.ok(!COOK.isFavorite(R('bread'), ''));
    const bag = { wheat: 4, apple: 2, berry: 6, milk: 1, fish_funa: 3 };
    for (let i = 0; i < 6; i++) {
      const m = COOK.planMeal(bag, { CK, VAL, food: 'ミルク', seed: 'fav' + i });
      assert.strictEqual(m.dishes[0].r.id, 'hot_milk', '好物があれば先に作る');
    }
    const m = COOK.planMeal(bag, { CK, VAL, food: 'ミルク', seed: 'fav' });
    const fav = m.dishes.find((d) => COOK.isFavorite(d.r, 'ミルク'));
    const txt = COOK.mealText(m, { at: 12, fav, favWord: CK.favWord, tm: (h) => h + '時', place: CK.place });
    assert.ok(/^12時、たき火でホットミルク/.test(txt) && txt.includes('を作って食べた。') && txt.includes('大好きなホットミルクが食べられて、うれしい！'), txt);
    const shark = COOK.planMeal({ fish_same: 1 }, { CK, VAL, food: '', seed: 's' });
    assert.ok(COOK.mealText(shark, { at: 19, tm: (h) => h + '時' }).includes('ごちそう'));
  });

  // demo を料理あり・なしで回して、日記・村人ページ・島の出来事と、食べ物の消費をくらべる
  const runDemo = (on, days) => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'town-cook-'));
    const c = JSON.parse(JSON.stringify(cfg)); c.cooking.enabled = on;
    fs.writeFileSync(path.join(dir, 'config.json'), JSON.stringify(c));
    const env = { ...process.env, TOWN_DATA: dir };
    execFileSync(process.execPath, [path.join(ROOT, 'tools/init.js'), '--demo'], { env });
    let eaten = 0, meals = 0;
    for (let d = 0; d < days; d++) { // 1 日ずつ回して、その日に食べた量（state.today.eaten）を足す
      execFileSync(process.execPath, [path.join(ROOT, 'tools/sim.js'), '--demo', '--days', '1'], { env });
      const td = JSON.parse(fs.readFileSync(path.join(dir, 'state.json'), 'utf8')).today || {};
      eaten += td.eaten || 0; meals += td.meals || 0;
    }
    const st = JSON.parse(fs.readFileSync(path.join(dir, 'state.json'), 'utf8'));
    const life = STORE.readLife(dir);
    const hist = JSON.parse(fs.readFileSync(path.join(dir, 'history.json'), 'utf8'));
    fs.rmSync(dir, { recursive: true, force: true });
    return { st, life, hist, eaten, meals };
  };
  t('料理：sim.js で料理名が日記・村人ページ・島の出来事に出て、1 日の食べ物の消費は大きく変わらない', () => {
    const D = 14;
    const off = runDemo(false, D), on = runDemo(true, D);
    const Ls = Object.values(on.life);
    const diary = Ls.flatMap((L) => L.diary || []).map((d) => d.text);
    assert.ok(diary.some((x) => /たき火で[^。]*(焼き魚|パン|焼きりんご|木の実の串焼き|木の実のパイ|魚と麦の定食)[^。]*を作って食べた。/.test(x)), '日記に料理名');
    assert.ok(Ls.some((L) => L.dishes && Object.keys(L.dishes).length), '村人ごとに食べた料理を数える');
    assert.ok(Ls.some((L) => L.today && (L.today.meals || []).length), '村人ページの「今日のごはん」');
    assert.ok(Ls.some((L) => L.today && Array.isArray(L.today.eatAt) && L.today.eatAt.length && L.today.eatAt.every((e) => typeof e[0] === 'string' && e[1] >= 0 && e[1] < 24)), '食べた時刻（料理の一時的な効果）');
    const ev = JSON.stringify(on.hist);
    assert.ok(/島ではじめての(焼き魚|焼きりんご|木の実の串焼き)/.test(ev) || ev.includes('はじめてパンが焼けた'), '島の出来事に「はじめての料理」');
    const offDiary = Object.values(off.life).flatMap((L) => L.diary || []).map((d) => d.text);
    assert.ok(!offDiary.some((x) => x.includes('を作って食べた')), '料理なしなら今までどおり');
    const a = off.eaten / D, b = on.eaten / D;
    console.log(`    食べた量（1 日・${Object.keys(on.life).length} 人）：料理なし ${a.toFixed(2)}（${off.meals} 食）→ 料理あり ${b.toFixed(2)}（${on.meals} 食）（${((b / a - 1) * 100).toFixed(1)}%）`);
    assert.ok(a > 0 && Math.abs(b / a - 1) <= 0.1, `1 日に食べる量の差が 1 割以内（${a.toFixed(2)} → ${b.toFixed(2)}）`);
    assert.ok(Math.abs(on.eaten / on.meals - off.eaten / off.meals) <= 0.15, `1 食の量もほぼ同じ（${(off.eaten / off.meals).toFixed(2)} → ${(on.eaten / on.meals).toFixed(2)}）`);
    const hungry = (r) => Object.values(r.life).flatMap((L) => L.diary || []).filter((d) => /食べる物がなかった/.test(d.text)).length;
    assert.ok(hungry(on) <= hungry(off), 'おなかをすかせる日がふえない');
  });
};

'use strict';
// 料理（config.cooking）：おなかがすいた村人は、拠点のたき火で、チェスト（なければ自分の持ち物）の材料から料理を作って食べる。
// 材料の書き方：{ "fish": 1 } は「魚ならどれでも 1 ぴき」（食べ物の値の小さい魚から。ごちそうの魚 = rareFish は使わない）。
// それ以外は品物の名前（{ "wheat": 2 }）。full は、おなかがふくれる量（1 = 今までの 1 食ぶん = hours.mealFood）。
// 食べ物の数（state.res.food）とのつり合い：料理に使った材料の値と、ふくれる量がほぼ同じになるように full を決めてある。
// 1 品で足りない時（full が minFull より少ない）は、もう 1 品作る。それでも足りない分は、今までどおり生の食べ物で食べる。
const { hashStr } = require('./rand');

const isFish = (it) => /^fish_/.test(it);

// bag（{ 品物: 数 }）から、この料理の材料を取れるか。取れるなら { use: { 品物: 数 }, value }
function planDish(recipe, bag, CK, VAL) {
  const left = { ...bag };
  const use = {};
  let value = 0;
  const take = (it, n) => { left[it] -= n; if (left[it] <= 0) delete left[it]; use[it] = (use[it] || 0) + n; value += (VAL(it).food || 0) * n; };
  for (const [want, n0] of Object.entries(recipe.from || {})) {
    let n = n0;
    if (want === 'fish') {
      const rare = new Set(CK.rareFish || []);
      const fish = Object.keys(left).filter((it) => isFish(it) && !rare.has(it) && left[it] > 0 && (VAL(it).food || 0) > 0)
        .sort((a, b) => (VAL(a).food || 0) - (VAL(b).food || 0) || (a < b ? -1 : 1));
      for (const it of fish) { if (n <= 0) break; const k = Math.min(n, left[it]); take(it, k); n -= k; }
      if (n > 0) return null;
    } else {
      if ((left[want] || 0) < n) return null;
      take(want, n);
    }
  }
  return { use, value };
}

// 好きな食べ物（プロフィールの food）とこの料理が同じか。料理の名前・likes（「魚」「パン」など）のどれかと合えば好物
function isFavorite(recipe, food) {
  const f = String(food || '').replace(/\s/g, '');
  if (!f) return false;
  const words = [recipe.name, ...(recipe.likes || [])];
  return words.some((w) => w && (f === w || (w.length >= 2 && f.includes(w)) || (f.length >= 2 && w.includes(f))));
}

// 作れる料理から 1 つえらぶ：好物 → ごちそう（rare。ときどき）→ ふつうの料理（名前と日と何食目かで決まる）
// ふくれる量：config の full。ない時は、使った材料の値 × bonus（1 食 = mealFood）
const fullOf = (r, p, CK, mealFood = 1) => (r.full != null ? r.full : Math.round((p.value / mealFood) * (CK.bonus ?? 1) * 100) / 100);

function pickDish(bag, { CK, VAL, food, seed, exclude, mealFood, fit }) {
  const ok = [];
  for (const r of CK.recipes || []) {
    if (exclude && exclude.has(r.id)) continue;
    if (r.favOnly && !isFavorite(r, food)) continue; // 好物の人だけが作る料理
    const p = planDish(r, bag, CK, VAL);
    if (p) ok.push({ r, p });
  }
  if (!ok.length) return null;
  for (const x of ok) x.full = fullOf(x.r, x.p, CK, mealFood);
  const h = hashStr(seed);
  if (fit != null) { // 2 品目：足りない分（fit）にいちばん近い料理（多すぎると、おなかに入りきらずにむだになる）
    const list = ok.filter((x) => !x.r.rare && x.full <= fit + (CK.fitOver ?? 0.15)).map((x, i) => ({ x, d: Math.abs(x.full - fit), k: hashStr(seed + ':' + x.r.id) }));
    list.sort((a, b) => a.d - b.d || a.k - b.k);
    return list.length ? list[0].x : null;
  }
  const fav = ok.filter((x) => isFavorite(x.r, food));
  if (fav.length) { const fs = fav.filter((x) => x.full <= (CK.mealMax ?? 1.1)); const fl = fs.length ? fs : fav; return fl[h % fl.length]; }
  const rare = ok.filter((x) => x.r.rare);
  if (rare.length && h % 100 < (CK.rareP ?? 40)) return rare[h % rare.length];
  // ふつうの日は 1 食ぶん（mealMax）までの料理（大きな魚の定食などは、おなかに入りきらずにむだになるので、ほかにある時は作らない）
  const normal = ok.filter((x) => !x.r.rare);
  const small = normal.filter((x) => x.full <= (CK.mealMax ?? 1.1));
  const list = small.length ? small : normal.length ? normal : rare;
  return list[h % list.length];
}

// 1 食ぶんの料理を決める（bag は減らさない）。返す値：{ dishes: [{ r, p }], full }。何も作れなければ null
function planMeal(bag, opt) {
  const CK = opt.CK;
  const first = pickDish(bag, opt);
  if (!first) return null;
  const dishes = [first];
  let full = first.full;
  if (full < (CK.minFull ?? 0.85)) {
    const left = { ...bag };
    for (const [it, n] of Object.entries(first.p.use)) { left[it] -= n; if (left[it] <= 0) delete left[it]; }
    const second = pickDish(left, { ...opt, seed: opt.seed + ':2', fit: 1 - full, exclude: new Set([first.r.id]) });
    if (second) { dishes.push(second); full += second.full; }
  }
  return { dishes, full: Math.round(full * 100) / 100 };
}

// 持ち物（枠の配列）を { 品物: 数 } にする（道具はのぞく）
function invBag(inv) {
  const bag = {};
  for (const s of inv || []) if (s && s.item && s.n > 0 && !s.dur) bag[s.item] = (bag[s.item] || 0) + s.n;
  return bag;
}
// 持ち物から { 品物: 数 } を取りのぞく
function takeFromInv(inv, use) {
  const need = { ...use };
  for (let i = 0; i < inv.length; i++) {
    const s = inv[i];
    if (!s || !need[s.item]) continue;
    const k = Math.min(s.n, need[s.item]);
    s.n -= k; need[s.item] -= k;
    if (!need[s.item]) delete need[s.item];
    if (s.n <= 0) inv[i] = null;
  }
}

// 日記の 1 文（「12時、たき火で焼き魚を作って食べた。」・好物の日は、うれしい一言を足す）
function mealText(meal, { at, fav, favWord, tm, place }) {
  const names = meal.dishes.map((d) => d.r.name);
  const what = names.length > 1 ? names.slice(0, -1).join('と') + 'と' + names[names.length - 1] : names[0];
  const rare = meal.dishes.find((d) => d.r.rare);
  let t = `${tm(at)}、${place || 'たき火'}で${what}を作って食べた。`;
  if (rare) t += `${rare.r.name}なんて、めったに食べられないごちそうだ。`;
  if (fav) t += favWord.replace('{dish}', fav.r.name);
  return t;
}

module.exports = { planDish, pickDish, fullOf, planMeal, isFavorite, invBag, takeFromInv, mealText, isFish };

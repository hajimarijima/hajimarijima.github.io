'use strict';
// 遊んだ分の村人の経験値（12/13 本人「遊んでもレベルが上がる」）。毎日の更新（tools/sim.js）で、遊びの記録（data/inbox/play.json の days）から足す。
//   数えるもの：釣った回数・おてつだい・宝探し・宝箱・探索・畑の作業。1 日 dayMax まで（config.inventory.playXp）。
//   遊びの記録は 3 日分届くので、足した日付を L.playXpDays に残して 2 回足さない（新しい 7 日分だけ残す）。
const DEF = { fish: 1, chore: 2, treasure: 5, box: 2, explore: 3, farm: 1, dayMax: 30 };
const DATE = /^\d{4}-\d{2}-\d{2}$/;

// 1 人 1 日の記録 r から経験値
function playXpOf(r, cfg = DEF) {
  const c = { ...DEF, ...(cfg || {}) };
  if (!r) return 0;
  const n = (x) => Math.max(0, Math.min(50, Number(x) || 0));
  const raw = n(r.fish) * c.fish + n(r.chores) * c.chore + (r.treasure ? c.treasure : 0) + n(r.box) * c.box + (r.explore ? c.explore : 0) + n((r.farm || []).length) * c.farm;
  return Math.max(0, Math.min(c.dayMax, Math.floor(raw)));
}

// play：S.play。life：村人ごとの L。date：今回の更新の日（この日とそれより後は、まだ途中なので次の回に）。返す：{ 村人: 足した数 }
function stepPlayXp({ play, life, active, date, cfg }) {
  const got = {}, keys = new Set((active || []).map((v) => v.key));
  for (const [d, m] of Object.entries((play && play.days) || {}).sort(([a], [b]) => a.localeCompare(b))) {
    if (!DATE.test(d) || (date && d >= date)) continue; // 終わった日だけ（更新は夜中に動くので、date の日はまだ途中）
    for (const [k, r] of Object.entries(m || {})) {
      const L = life[k];
      if (!L || !keys.has(k)) continue;
      const done = Array.isArray(L.playXpDays) ? L.playXpDays : [];
      if (done.includes(d)) continue;
      const x = playXpOf(r, cfg);
      if (!x) continue;
      L.xp = (L.xp || 0) + x;
      L.playXpDays = [...done, d].sort().slice(-7);
      got[k] = (got[k] || 0) + x;
    }
  }
  return got;
}

module.exports = { playXpOf, stepPlayXp, DEF };

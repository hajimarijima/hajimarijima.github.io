'use strict';
// 洞窟（3 つ目の島＝海の向こうの大きな島の、山の斜面に自然にできた洞窟）。毎日の更新（tools/sim.js）から呼ぶ。
//   決まり（階・鉱石の出方・探索）は js/workshop.js の「洞窟と探索」（受け口・遊ぶの画面と共通）。数は data/config.json の cave。
//   ・村人が unlockVillagers 人になった日の朝に開く（state.cave.open に日を書く。それまでは state.cave = { open: 0, need, have }）
//   ・開いた次の日から、石掘りの何人か（mine.workShare・max 人まで）が洞窟で鉱石を掘る（鉱石の持ち方の設定どおり）
//   ・みんなの探索度（prog）：洞窟で掘った人 × perMiner ＋ 遊ぶで探索した人 × perExplorer。need に届くと次の階が開く
//     遊ぶの探索の数は data/inbox/play.json（受け口の「その日の記録」pd に explore がある人）から数える。受け口では足さない（KV の書き込み 0 回）
//   state.cave（公開。受け口も /play/explore で読む）：{ open, floor, prog, need, counted: [数えた日], today: { miners, explorers, got } }
const WS = require('../js/workshop.js');

const DATE = /^\d{4}-\d{2}-\d{2}$/;
// その日の探索した人の数（日付ごと。まだ数えていない日で、今日より前の日だけ）
function explorersOf(play, counted, date) {
  const out = {};
  for (const [d, m] of Object.entries((play && play.days) || {})) {
    if (!DATE.test(d) || d >= date || counted.includes(d)) continue;
    out[d] = Object.values(m || {}).filter((r) => r && r.explore).length;
  }
  return out;
}

// ctxs：sim の 1 日の村人ごとの文脈（{ v, L, job, off }）。give(c, items)：鉱石の持ち方どおりに入れる（自分の鉱石袋かチェスト）
function stepCave(S, { day, date, active, ctxs = [], give, hist = () => {}, first = () => {}, play = null, hashStr, diary = () => {}, xp = 0 }) {
  const config = S.config, CV = WS.caveCfg(config), state = S.state;
  if (!config.cave || CV.enabled === false) return null;
  const isl = ((S.world && S.world.islands) || []).find((i) => i.id === CV.isle);
  if (!isl) return null;
  const islName = isl.name || '海の向こうの大きな島';
  let cave = state.cave;
  if (!WS.caveIsOpen(cave)) {
    if (active.length < CV.unlockVillagers) { state.cave = { open: 0, need: CV.unlockVillagers, have: active.length }; return state.cave; }
    cave = state.cave = { open: day, floor: 1, prog: 0, need: WS.caveFloorDef(config, 1).need || 0, counted: Object.keys((play && play.days) || {}).filter((d) => DATE.test(d) && d < date), today: { miners: 0, explorers: 0, got: {} } };
    hist('event', `村人が${CV.unlockVillagers}人になった。${islName}の山の斜面に、自然にできた洞窟の入口が見つかった。中はゆるい下り坂で、奥には大きな空洞が広がっている。明日から石掘りの何人かが洞窟で鉱石を掘る。遊ぶの「探索」でも中へ入れる（1 日 ${CV.perDay} 回）。`, { cave: 'open', floor: 1 });
    first('cave_open', `${day}日目、${islName}の山に洞窟の入口が見つかった。`, { cave: 'open' });
    for (const v of active) diary(v.key, `${islName}の山で洞窟が見つかったらしい。中には何があるんだろう。`);
    return cave;
  }
  const F = CV.floors.length;
  cave.floor = WS.caveDeepest(config, cave);
  cave.counted = Array.isArray(cave.counted) ? cave.counted : [];
  const today = { miners: 0, explorers: 0, got: {} };
  // 洞窟で掘る人：その日石掘りをする人から、人ごと・日ごとに決まる順で workShare（max 人まで）。開いた日は掘らない
  if (cave.open < day) {
    const stone = ctxs.filter((c) => c && !c.off && c.job === 'stone' && c.v).sort((a, b) => hashStr('cave:' + a.v.key + ':' + day) - hashStr('cave:' + b.v.key + ':' + day));
    const n = Math.min(CV.mine.max, stone.length ? Math.max(1, Math.round(stone.length * CV.mine.workShare)) : 0);
    for (const c of stone.slice(0, n)) {
      const R = WS.caveRng('cave-mine:' + state.seed + ':' + day + ':' + c.v.key), got = {};
      for (let k = 0; k < CV.mine.perMiner; k++) { const f = 1 + Math.floor(R() * cave.floor), [it, m] = WS.caveMine(config, f, R); got[it] = (got[it] || 0) + m; }
      give(c, Object.entries(got));
      for (const [it, m] of Object.entries(got)) today.got[it] = (today.got[it] || 0) + m;
      const txt = Object.entries(got).map(([it, m]) => `${WS.wsName(config, it)} ${m}`).join('・');
      diary(c.v.key, `${islName}の洞窟にもぐって、鉱石を掘った（${txt}）。`);
      if (c.L) c.L.xp = (c.L.xp || 0) + xp;
      today.miners++;
    }
  }
  // 遊ぶで探索した人（その日の記録の数。受け口の書き込みは増やさない）
  const ex = explorersOf(play, cave.counted, date);
  for (const [d, m] of Object.entries(ex)) { today.explorers += m; cave.counted.push(d); }
  cave.counted = cave.counted.sort().slice(-12);
  cave.prog = (cave.prog || 0) + today.miners * CV.progress.perMiner + today.explorers * CV.progress.perExplorer;
  // 次の階（1 日に 1 階まで）
  if (cave.floor < F) {
    const need = WS.caveFloorDef(config, cave.floor).need || 0;
    if (need > 0 && cave.prog >= need) {
      cave.prog -= need; cave.floor++;
      const nm = WS.caveFloorName(config, cave.floor);
      hist('event', `みんなで洞窟を探索して、${nm}への道が見つかった。${WS.caveFloorDef(config, cave.floor).fish ? '奥には地底湖があり、水面を魚影が泳いでいる。' : ''}`, { cave: 'floor', floor: cave.floor });
      for (const v of active) diary(v.key, `洞窟の${nm}が開いたらしい。`);
    }
  }
  cave.need = cave.floor < F ? WS.caveFloorDef(config, cave.floor).need || 0 : 0;
  if (cave.floor >= F) cave.prog = Math.min(cave.prog, 0) || 0;
  cave.today = today;
  return cave;
}

module.exports = { stepCave, explorersOf };

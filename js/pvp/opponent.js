// 対戦の「相手を動かす所」。game.js は相手を次の形だけで使う（NPC でも人でも同じ形）：
//   { kind, fighter（js/pvp/rules.js の makeFighter の形）, choose(view) → Promise<'atk'|'guard'|'skill'>, dispose() }
//   view：{ me（相手から見た自分＝相手の形）, foe（相手から見た敵＝プレイヤーの形）, turn }
// 今は NPC だけ（npcOpponent）。人どうしの PVP にする時は、同じ形の netOpponent を作り（受け口へ自分の手を送り、相手の手を待つ）、
//   game.js の startBattle に渡す相手をそれに替える。ターンの結果（rules.resolveTurn）も受け口で出すようにすれば、ずるができない。
import * as R from './rules.js';

export function npcOpponent(npc, myLv, seed = Date.now()) {
  const fighter = R.npcFighter(npc, myLv), rng = R.makeRng('npc:' + npc.id + ':' + seed);
  return {
    kind: 'npc', npc, fighter,
    // 少し考えるふり（すぐ出すと読まれている感じがするので）。手は rules.npcPick（読みの強さは npc.smart）
    choose: (view) => new Promise((ok) => setTimeout(() => ok(R.npcPick(view.me, view.foe, npc.smart, rng)), view.fast ? 0 : 250)),
    dispose() {},
  };
}

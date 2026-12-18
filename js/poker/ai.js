// テキサスポーカーの NPC（村人）の打ち方。役の強さ（勝てる見こみ）・ポットの大きさ・その人のくせ・ランダムで決める。
//   勝てる見こみ（equity）は、見えていないカードをランダムに何回も配って数える（モンテカルロ）。
//   くせ（style）：loose（ゆるく参加する）・aggr（強気に上げる）・bluff（はったり）。どれも 0〜1。
import { bestHand, legalActions, potTotal, rankOf, suitOf } from './rules.js';

// 勝てる見こみ（0〜1）。opp：相手の人数。iters：試す回数
export function equity(hole, board, opp, rng = Math.random, iters = 260) {
  const known = new Set([...hole, ...board]);
  const rest = []; for (let c = 0; c < 52; c++) if (!known.has(c)) rest.push(c);
  const needB = 5 - board.length, need = needB + opp * 2;
  let win = 0;
  const d = rest.slice();
  for (let it = 0; it < iters; it++) {
    for (let k = 0; k < need; k++) { const j = k + Math.floor(rng() * (d.length - k)); const t = d[k]; d[k] = d[j]; d[j] = t; } // 前の need 枚だけまぜる
    const bd = board.concat(d.slice(0, needB));
    const me = bestHand(hole.concat(bd)).score;
    let best = 0, tie = 1, lose = false;
    for (let o = 0; o < opp; o++) {
      const s = bestHand([d[needB + o * 2], d[needB + o * 2 + 1], ...bd]).score;
      if (s > me) { lose = true; break; }
      if (s === me) tie++;
      best = Math.max(best, s);
    }
    if (!lose) win += 1 / tie;
  }
  return win / iters;
}

// 配られた 2 枚だけの強さのめやす（0〜1）。考える前の手早い判断と、テストに使う
export function preflopScore(hole) {
  const [a, b] = hole.map(rankOf).sort((x, y) => y - x), suited = suitOf(hole[0]) === suitOf(hole[1]);
  let s = (a + b) / 28; // 2-3 で 0.18、A-K で 0.96
  if (a === b) s = 0.55 + (a / 14) * 0.45; // ペア
  if (suited) s += 0.05;
  if (a - b === 1) s += 0.03;
  return Math.min(1, s);
}

const STYLES = [
  { loose: 0.35, aggr: 0.3, bluff: 0.1 }, // かたい
  { loose: 0.6, aggr: 0.65, bluff: 0.3 }, // 強気
  { loose: 0.75, aggr: 0.35, bluff: 0.15 }, // よく参加する
  { loose: 0.45, aggr: 0.5, bluff: 0.2 }, // ふつう
  { loose: 0.3, aggr: 0.75, bluff: 0.35 }, // ねらって上げる
];
export const styleFor = (k) => STYLES[((k % STYLES.length) + STYLES.length) % STYLES.length];

// その人の次の行動を決める（T.toAct の人）。返すのは act にそのまま渡せる物
export function decide(T, rng = Math.random, opts = {}) {
  const L = legalActions(T); if (!L) return null;
  const p = T.seats[L.i], st = p.style || styleFor(L.i);
  const opp = T.seats.filter((q, j) => j !== L.i && !q.out && !q.folded).length;
  const iters = opts.iters || (T.board.length ? 220 : 160);
  let eq = equity(p.hole, T.board, Math.max(1, opp), rng, iters);
  eq += (st.loose - 0.5) * 0.06; // ゆるい人は少し強く見つもる
  const pot = potTotal(T), bb = T.bb;
  const potOdds = L.toCall > 0 ? L.toCall / (pot + L.toCall) : 0;
  const fair = 1 / (opp + 1); // 人数で割った「ふつう」の見こみ
  const r = rng();
  const sizeTo = (frac) => { const want = T.curBet + Math.max(T.minRaise, Math.round((pot * frac) / bb) * bb); return Math.max(L.minTo, Math.min(L.maxTo, want)); };
  const raise = (frac) => { const to = sizeTo(frac); return to >= L.maxTo ? { type: 'allin' } : { type: 'raise', to }; };
  const strong = eq > fair * 1.9 || eq > 0.72, good = eq > fair * 1.35, ok = eq > fair * 0.95;

  if (L.canCheck) {
    if (L.canRaise && strong && r < 0.55 + st.aggr * 0.4) return raise(0.5 + rng() * 0.5);
    if (L.canRaise && good && r < 0.25 + st.aggr * 0.35) return raise(0.4 + rng() * 0.3);
    if (L.canRaise && r < st.bluff * 0.22 && T.board.length) return raise(0.45); // はったり
    return { type: 'check' };
  }
  // 賭けられている
  const big = L.toCall >= p.chips * 0.45; // 手持ちの半分近く
  if (L.canRaise && strong && r < 0.55 + st.aggr * 0.4) return raise(0.6 + rng() * 0.6);
  if (big && !(eq > Math.max(0.5, potOdds + 0.12))) return r < st.bluff * 0.05 ? { type: 'call' } : { type: 'fold' };
  if (eq >= potOdds + 0.04 - st.loose * 0.05 && (ok || eq > potOdds + 0.1)) return { type: 'call' };
  if (L.toCall <= bb && eq > 0.22 + (1 - st.loose) * 0.1) return { type: 'call' }; // 安いので見る
  if (L.canRaise && r < st.bluff * 0.08 && L.toCall <= bb * 3) return raise(0.7); // まれにはったりで上げ返す
  return { type: 'fold' };
}

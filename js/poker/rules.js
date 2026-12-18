// テキサスポーカー（poker.html・ためし。管理者だけ）の決まり：カード・役の判定と強さ・ブラインド・賭けの順番・サイドポット・配当。
//   画面（DOM・3D）にはさわらない。テスト（tests/poker_tests.js）と NPC の考え（js/poker/ai.js）からも使う。
//   カードは 0〜51 の数。ランク＝c % 13 + 2（2〜14。14 が A）、マーク＝Math.floor(c / 13)（0 ♠・1 ♥・2 ♦・3 ♣）。
//   1 回のゲームの流れ：startHand（ボタンを動かす→ブラインド→2 枚ずつ配る）→ act をくり返す（チェック・コール・レイズ・フォールド・オールイン）
//   → 賭けがそろうとフロップ（3 枚）・ターン・リバー → ショーダウン（役を比べ、ポットとサイドポットを分ける）。
//   画面に見せる順番は T.events（ブラインド・配る・行動・集める・場のカード・見せる・勝ち）。画面はこれを 1 つずつ動きにする。

export const RANKS = '23456789TJQKA', SUITS = 'shdc';
export const SUIT_MARK = ['♠', '♥', '♦', '♣'];
export const rankOf = (c) => (c % 13) + 2;
export const suitOf = (c) => Math.floor(c / 13);
// 'As'・'Td'・'2c' → 数（テスト用）。'10h' も受ける
export function card(s) {
  const m = /^(10|[2-9TJQKA])([shdc])$/i.exec(String(s).trim()); if (!m) throw new Error('カードの字がちがう：' + s);
  const r = m[1] === '10' ? 8 : RANKS.indexOf(m[1].toUpperCase()); return SUITS.indexOf(m[2].toLowerCase()) * 13 + r;
}
export const cards = (s) => String(s).trim().split(/\s+/).filter(Boolean).map(card);
export const cardName = (c) => RANKS[c % 13] + SUITS[suitOf(c)];
export const rankLabel = (c) => { const r = rankOf(c); return r === 14 ? 'A' : r === 13 ? 'K' : r === 12 ? 'Q' : r === 11 ? 'J' : String(r); };

// ---------- 役 ----------
export const CAT = { HIGH: 0, PAIR: 1, TWO: 2, TRIPS: 3, STRAIGHT: 4, FLUSH: 5, FULL: 6, QUADS: 7, SF: 8 };
export const CAT_NAME = ['ハイカード', 'ワンペア', 'ツーペア', 'スリーカード', 'ストレート', 'フラッシュ', 'フルハウス', 'フォーカード', 'ストレートフラッシュ'];
export const ROYAL_NAME = 'ロイヤルフラッシュ';
// 5 枚の強さ（数が大きいほど強い）。役の種類 × 15^5 ＋ 比べる順のランク（キッカーまで）
export function eval5(cs) {
  const rs = cs.map(rankOf).sort((a, b) => b - a);
  const flush = cs.every((c) => suitOf(c) === suitOf(cs[0]));
  const cnt = new Map(); for (const r of rs) cnt.set(r, (cnt.get(r) || 0) + 1);
  const groups = [...cnt.entries()].sort((a, b) => b[1] - a[1] || b[0] - a[0]); // 枚数の多い順、同じならランクの高い順
  let straightHi = 0;
  if (cnt.size === 5) {
    if (rs[0] - rs[4] === 4) straightHi = rs[0];
    else if (rs[0] === 14 && rs[1] === 5) straightHi = 5; // A-2-3-4-5（A は 1 として数える。いちばん弱いストレート）
  }
  let cat, tie;
  if (straightHi && flush) { cat = CAT.SF; tie = [straightHi]; }
  else if (groups[0][1] === 4) { cat = CAT.QUADS; tie = [groups[0][0], groups[1][0]]; }
  else if (groups[0][1] === 3 && groups[1][1] === 2) { cat = CAT.FULL; tie = [groups[0][0], groups[1][0]]; }
  else if (flush) { cat = CAT.FLUSH; tie = rs; }
  else if (straightHi) { cat = CAT.STRAIGHT; tie = [straightHi]; }
  else if (groups[0][1] === 3) { cat = CAT.TRIPS; tie = groups.map((g) => g[0]); }
  else if (groups[0][1] === 2 && groups[1][1] === 2) { cat = CAT.TWO; tie = groups.map((g) => g[0]); }
  else if (groups[0][1] === 2) { cat = CAT.PAIR; tie = groups.map((g) => g[0]); }
  else { cat = CAT.HIGH; tie = rs; }
  let score = cat;
  for (let k = 0; k < 5; k++) score = score * 15 + (tie[k] || 0);
  return { score, cat, hi: tie[0] };
}
// 5〜7 枚から、いちばん強い 5 枚を選ぶ
export function bestHand(cs) {
  if (cs.length < 5) throw new Error('5 枚より少ない');
  let best = null;
  const n = cs.length, pick = [0, 1, 2, 3, 4];
  const run = () => { const five = pick.map((i) => cs[i]); const e = eval5(five); if (!best || e.score > best.score) best = { ...e, cards: five }; };
  // n 枚から 5 枚の組み合わせを全部
  const rec = (start, depth, cur) => {
    if (depth === 5) { for (let k = 0; k < 5; k++) pick[k] = cur[k]; run(); return; }
    for (let i = start; i <= n - (5 - depth); i++) { cur[depth] = i; rec(i + 1, depth + 1, cur); }
  };
  rec(0, 0, []);
  best.name = handName(best);
  return best;
}
export const handName = (e) => (e.cat === CAT.SF && e.hi === 14 ? ROYAL_NAME : CAT_NAME[e.cat]);
// 2 つの手を比べる：a が強ければ正、b が強ければ負、引き分けは 0
export const compareHands = (a, b) => bestHand(a).score - bestHand(b).score;

// ---------- 山札 ----------
export function shuffled(rng = Math.random) {
  const d = Array.from({ length: 52 }, (_, i) => i);
  for (let i = d.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [d[i], d[j]] = [d[j], d[i]]; }
  return d;
}

// ---------- テーブル ----------
// seats：[{ id, name, chips, npc, ... }]（席の順＝時計回り）。sb・bb：ブラインド
export function newTable({ seats, sb = 5, bb = 10, rng = Math.random, button = -1 }) {
  return {
    seats: seats.map((s) => ({ ...s, hole: [], bet: 0, total: 0, folded: true, allin: false, acted: false, locked: false, out: !(s.chips > 0) })),
    button, sb, bb, rng, street: 'idle', board: [], deck: [], toAct: -1, curBet: 0, minRaise: bb, events: [], hand: 0, result: null, sbI: -1, bbI: -1,
  };
}
const N = (T) => T.seats.length;
const inHand = (p) => !p.out && !p.folded;
const canAct = (p) => inHand(p) && !p.allin;
export const potTotal = (T) => T.seats.reduce((s, p) => s + p.total, 0);
// i の次（時計回り）の、条件に合う席
function nextIdx(T, i, ok) { for (let k = 1; k <= N(T); k++) { const j = (i + k + N(T)) % N(T); if (ok(T.seats[j], j)) return j; } return -1; }
const nextLive = (T, i) => nextIdx(T, i, (p) => !p.out);
function pay(T, i, amt) {
  const p = T.seats[i], a = Math.max(0, Math.min(amt, p.chips));
  p.chips -= a; p.bet += a; p.total += a; if (p.chips === 0) p.allin = true;
  return a;
}
const draw = (T) => T.deck.shift();

// 新しいゲーム。opts.deck で山札の順を決められる（テスト）。人が 2 人そろわない時は false
export function startHand(T, opts = {}) {
  for (const p of T.seats) {
    if (p.chips <= 0) p.out = true;
    Object.assign(p, { hole: [], bet: 0, total: 0, folded: p.out, allin: false, acted: false, locked: false, shown: false, hand: null });
  }
  const live = T.seats.map((p, i) => (!p.out ? i : -1)).filter((i) => i >= 0);
  if (live.length < 2) { T.street = 'idle'; return false; }
  T.hand++; T.events = []; T.board = []; T.result = null;
  T.deck = opts.deck ? [...opts.deck] : shuffled(T.rng);
  if (opts.deck) { const used = new Set(T.deck); for (const c of shuffled(T.rng)) if (!used.has(c)) T.deck.push(c); } // 足りない分は残りから
  T.button = opts.button != null ? opts.button : nextLive(T, T.button < 0 ? -1 : T.button);
  const heads = live.length === 2;
  T.sbI = heads ? T.button : nextLive(T, T.button);
  T.bbI = nextLive(T, T.sbI);
  T.curBet = T.bb; T.minRaise = T.bb; T.street = 'pre';
  T.events.push({ t: 'button', i: T.button });
  const s1 = pay(T, T.sbI, T.sb); T.events.push({ t: 'blind', i: T.sbI, amt: s1, kind: 'sb' });
  const b1 = pay(T, T.bbI, T.bb); T.events.push({ t: 'blind', i: T.bbI, amt: b1, kind: 'bb' });
  // 配る：ボタンの左（SB）から 1 枚ずつ 2 周
  for (let r = 0; r < 2; r++) { let i = T.sbI; for (let k = 0; k < live.length; k++) { const c = draw(T); T.seats[i].hole.push(c); T.events.push({ t: 'deal', i, card: c, r }); i = nextLive(T, i); } }
  // 最初に話す人：BB の左（2 人の時はボタン＝SB）
  T.toAct = -1;
  const first = heads ? T.sbI : nextIdx(T, T.bbI, (p) => !p.out);
  afterAction(T, first, true);
  return true;
}

// 今の人ができること
export function legalActions(T) {
  const i = T.toAct; if (i < 0 || T.street === 'done' || T.street === 'idle') return null;
  const p = T.seats[i], need = T.curBet - p.bet, toCall = Math.min(need, p.chips);
  const others = T.seats.some((q, j) => j !== i && canAct(q)); // ほかに賭けを受けられる人がいる時だけレイズできる
  const maxTo = p.bet + p.chips;
  const canRaise = !p.locked && others && p.chips > need;
  return { i, toCall, need, canCheck: need <= 0, canCall: need > 0, canRaise, minTo: Math.min(T.curBet + T.minRaise, maxTo), maxTo, curBet: T.curBet, isBet: T.curBet === 0 };
}

// 行動：{ type: 'fold'|'check'|'call'|'raise'|'allin', to }（raise の to は「この回で合計いくらまで賭けるか」）
export function act(T, a) {
  const L = legalActions(T); if (!L) throw new Error('今は行動できない');
  const i = T.toAct, p = T.seats[i];
  let type = a.type;
  if (type === 'check' && !L.canCheck) throw new Error('チェックできない');
  if (type === 'allin') {
    const to = L.maxTo;
    type = to > T.curBet && L.canRaise ? 'raise' : 'call';
    a = { type, to };
  }
  if (type === 'fold') { p.folded = true; T.events.push({ t: 'act', i, a: 'fold' }); }
  else if (type === 'check') { T.events.push({ t: 'act', i, a: 'check' }); }
  else if (type === 'call') { const amt = pay(T, i, L.need); T.events.push({ t: 'act', i, a: amt ? 'call' : 'check', amt, allin: p.allin }); }
  else if (type === 'raise') {
    if (!L.canRaise) throw new Error('レイズできない');
    let to = Math.floor(Number(a.to)); if (!(to > 0)) throw new Error('額がない');
    to = Math.min(to, L.maxTo);
    if (to < L.minTo) throw new Error('レイズが小さい');
    const inc = to - T.curBet, full = inc >= T.minRaise;
    pay(T, i, to - p.bet);
    for (const [j, q] of T.seats.entries()) {
      if (j === i || !canAct(q)) continue;
      if (full) { q.acted = false; q.locked = false; } else if (q.acted) { q.acted = false; q.locked = true; } // 足りないオールインは、もう話した人にレイズの権利をもどさない
    }
    if (full) T.minRaise = inc;
    T.curBet = to;
    T.events.push({ t: 'act', i, a: L.isBet ? 'bet' : 'raise', to, amt: to, allin: p.allin });
  } else throw new Error('知らない行動：' + type);
  p.acted = true;
  afterAction(T, i, false);
}

function roundDone(T) {
  const E = T.seats.filter(canAct);
  if (E.length === 0) return true;
  if (E.length === 1) return E[0].bet >= T.curBet || (E[0].acted && E[0].bet >= T.curBet);
  return E.every((p) => p.acted && p.bet === T.curBet);
}
function afterAction(T, from, starting) {
  if (T.seats.filter(inHand).length === 1) { finishFold(T); return; }
  if (roundDone(T)) { endStreet(T); return; }
  const need = (p) => canAct(p) && (!p.acted || p.bet < T.curBet);
  T.toAct = starting && need(T.seats[from]) ? from : nextIdx(T, from, need);
}
function endStreet(T) {
  T.events.push({ t: 'collect', pot: potTotal(T) });
  for (const p of T.seats) { p.bet = 0; p.acted = false; p.locked = false; }
  T.curBet = 0; T.minRaise = T.bb;
  if (T.street === 'river') { showdown(T); return; }
  draw(T); // 1 枚すてる（バーン）
  const k = T.street === 'pre' ? 3 : 1, add = [];
  for (let n = 0; n < k; n++) add.push(draw(T));
  T.board.push(...add);
  T.street = T.street === 'pre' ? 'flop' : T.street === 'flop' ? 'turn' : 'river';
  T.events.push({ t: 'board', cards: add, street: T.street });
  if (T.seats.filter(canAct).length <= 1) { endStreet(T); return; } // もう賭けられない（オールイン）：残りを開けていく
  T.toAct = nextIdx(T, T.button, canAct);
}

// ポットとサイドポット：払った額の段ごとに分け、その段まで払っていて降りていない人だけがもらえる
export function buildPots(seats) {
  const levels = [...new Set(seats.filter((p) => p.total > 0).map((p) => p.total))].sort((a, b) => a - b);
  const pots = []; let prev = 0;
  for (const L of levels) {
    let amt = 0; for (const p of seats) amt += Math.max(0, Math.min(p.total, L) - Math.min(p.total, prev));
    const elig = seats.map((p, i) => (inHand(p) && p.total >= L ? i : -1)).filter((i) => i >= 0);
    prev = L;
    if (!amt) continue;
    const last = pots[pots.length - 1];
    if (!elig.length) { if (last) last.amount += amt; continue; } // 降りた人だけの段（ふつうは起きない）は前のポットへ
    if (last && last.eligible.join() === elig.join()) last.amount += amt; else pots.push({ amount: amt, eligible: elig });
  }
  return pots;
}

function payout(T, pots, scoreOf) {
  const won = T.seats.map(() => 0), out = [];
  for (const [k, pot] of pots.entries()) {
    let best = -1, winners = [];
    for (const i of pot.eligible) { const s = scoreOf(i); if (s > best) { best = s; winners = [i]; } else if (s === best) winners.push(i); }
    const share = Math.floor(pot.amount / winners.length); let rest = pot.amount - share * winners.length;
    for (const i of winners) won[i] += share;
    // 割り切れない 1 枚は、ボタンの左から近い勝った人へ
    for (let s = 1; rest > 0 && s <= N(T); s++) { const j = (T.button + s) % N(T); if (winners.includes(j)) { won[j]++; rest--; } }
    out.push({ amount: pot.amount, eligible: pot.eligible, winners, side: k > 0 });
  }
  for (const [i, w] of won.entries()) T.seats[i].chips += w;
  return { won, pots: out };
}
function finishFold(T) {
  const w = T.seats.findIndex(inHand);
  const pots = buildPots(T.seats);
  const r = payout(T, pots, (i) => (i === w ? 1 : 0));
  T.street = 'done'; T.toAct = -1;
  T.result = { byFold: true, winners: [w], ...r };
  T.events.push({ t: 'collect', pot: potTotal(T) });
  T.events.push({ t: 'win', ...T.result });
}
function showdown(T) {
  const scores = {};
  for (const [i, p] of T.seats.entries()) if (inHand(p)) { p.hand = bestHand([...p.hole, ...T.board]); p.shown = true; scores[i] = p.hand.score; }
  T.events.push({ t: 'show', seats: Object.keys(scores).map(Number) });
  const pots = buildPots(T.seats);
  const r = payout(T, pots, (i) => scores[i]);
  T.street = 'done'; T.toAct = -1;
  T.result = { byFold: false, winners: [...new Set(r.pots.flatMap((p) => p.winners))], ...r };
  T.events.push({ t: 'win', ...T.result });
}

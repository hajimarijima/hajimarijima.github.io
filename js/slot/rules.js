// 島スロット「ヤシの実セブン」（slot.html・ためし・管理者だけ）の決まり。12/19 本人「スロット作って欲しい。普通の配列をドットにして作って！」
//   ふつうの日本式の 3 リール（横 3 本・縦 3 こま）。図柄は定番（赤7・青7・BAR・ベル・スイカ・チェリー・リプレイ・ブドウ）をドット絵に（絵は js/slot/game.js）。
//   リールの並び（STRIPS）は島オリジナル（実在の台の配列はまねしない）。
//   当たり（小役・ボーナス）の抽選とメダルの増減は受け口（tools/webhook/worker.mjs の SLOT。{ t: 'slot' }）が決める。ここの DEF・spin は受け口と同じ数・同じ引き方（テストで確かめる）。
//   画面は受け取った当たり（flag）に合わせて、押した所から少しすべって止める（stopAt）。当たっていない時は、どのラインにもそろって見えない。
//   かけた枚数でラインが増える（1 枚＝中段、2 枚＝上・中・下段、3 枚＝斜めも）。払い出しは「表の数 × かけた枚数」なので、払い戻しの割合はかけ方で変わらない。

export const SYM = ['r7', 'b7', 'bar', 'bel', 'sui', 'che', 'rpl', 'bud'];
export const NAME = { r7: '赤7', b7: '青7', bar: 'BAR', bel: 'ベル', sui: 'スイカ', che: 'チェリー', rpl: 'リプレイ', bud: 'ブドウ' };
// リールの帯（21 こま。上から順。画面では下へ流れる）。島オリジナルの並び
export const STRIPS = [
  ['r7', 'rpl', 'bud', 'che', 'bel', 'rpl', 'bud', 'bar', 'sui', 'rpl', 'bud', 'bel', 'rpl', 'bud', 'b7', 'rpl', 'bud', 'che', 'bel', 'rpl', 'bud'],
  ['r7', 'bud', 'rpl', 'bel', 'bud', 'sui', 'rpl', 'bud', 'bar', 'rpl', 'bud', 'bel', 'rpl', 'b7', 'bud', 'rpl', 'che', 'bud', 'bel', 'rpl', 'sui'],
  ['r7', 'rpl', 'bel', 'bud', 'rpl', 'sui', 'bud', 'bar', 'rpl', 'bel', 'bud', 'b7', 'rpl', 'bud', 'che', 'bel', 'rpl', 'bud', 'bar', 'rpl', 'bud'],
];
export const N = 21;
export const SLIP = 4; // 押した所から最大 4 こますべる（ふつうのスロットと同じ）
// ライン（各リールの段。0＝上・1＝中・2＝下）。かけた枚数で前から 1・3・5 本
export const LINES = [[1, 1, 1], [0, 0, 0], [2, 2, 2], [0, 1, 2], [2, 1, 0]];
export const linesFor = (bet) => (bet >= 3 ? 5 : bet === 2 ? 3 : 1);
export const BET_MAX = 3;

// 抽選の数（65536 分の いくつ）。p＝ふだん、pb＝ボーナス中（当たりやすい）。pay＝表の数（× かけた枚数）。games＝ボーナスの回数
//   払い戻しの割合（rtp）は平均 96.4%（12/19 本人の頼み 95〜98%）。config.slot で上書きできる（slotCfg）
export const DEF = {
  on: false, perDay: 1000, gapMs: 1500,
  p: { rpl: 8978, bud: 4588, che: 1966, bel: 1311, sui: 524, big: 218, reg: 164 },
  pb: { rpl: 10486, bud: 22938, bel: 1966 },
  pay: { bud: 5, che: 2, bel: 8, sui: 10, big: 15, reg: 10 },
  games: { big: 20, reg: 8 },
};
const FLAGS = ['rpl', 'bud', 'che', 'bel', 'sui', 'big', 'reg'];
const okInt = (x, lo, hi) => Number.isInteger(x) && x >= lo && x <= hi;
export function slotCfg(c) {
  const o = c && typeof c === 'object' ? c : {}, tab = (src, def, keys) => {
    const r = {}; let sum = 0;
    for (const k of keys) { const x = src && src[k]; r[k] = okInt(x, 0, 65536) ? x : def[k] || 0; sum += r[k]; }
    return sum <= 65536 ? r : { ...def };
  };
  const pay = {}; for (const k of Object.keys(DEF.pay)) pay[k] = o.pay && okInt(o.pay[k], 0, 100) ? o.pay[k] : DEF.pay[k];
  return {
    on: !!o.on, perDay: okInt(o.perDay, 1, 100000) ? o.perDay : DEF.perDay, gapMs: okInt(o.gapMs, 0, 60000) ? o.gapMs : DEF.gapMs,
    p: tab(o.p, DEF.p, FLAGS), pb: tab(o.pb, DEF.pb, FLAGS), pay,
    games: { big: o.games && okInt(o.games.big, 0, 200) ? o.games.big : DEF.games.big, reg: o.games && okInt(o.games.reg, 0, 200) ? o.games.reg : DEF.games.reg },
  };
}
// 1 回の抽選（rnd を 1 回使う）
export function draw(tab, rnd) {
  let r = Math.floor(rnd() * 65536);
  for (const k of FLAGS) { const n = tab[k] || 0; if (r < n) return k; r -= n; }
  return 'none';
}
// 1 回まわす：st＝{ bg: ボーナスの残り回数, bk: 'big'|'reg'|'', rp: リプレイでただになる枚数 }。受け口の slotSpin と同じ
export function spin(S, st, bet, rnd) {
  const s = { bg: 0, bk: '', rp: 0, ...(st || {}) }, free = s.rp > 0, b = free ? s.rp : bet, inB = s.bg > 0;
  const flag = draw(inB ? S.pb : S.p, rnd), sub = flag === 'big' ? (rnd() < 0.5 ? 'r' : 'b') : '';
  const win = (S.pay[flag] || 0) * b;
  let bg = inB ? s.bg - 1 : 0, bk = bg > 0 ? s.bk : '';
  if (flag === 'big' || flag === 'reg') { bg = S.games[flag]; bk = flag; }
  return { flag, sub, bet: b, free, cost: free ? 0 : b, win, st: { bg, bk, rp: flag === 'rpl' ? b : 0 } };
}
// 払い戻しの割合（式で。リプレイは「かけた分が返る」と数える）
export function rtp(S) {
  const p = (t, k) => (t[k] || 0) / 65536, small = (t) => p(t, 'rpl') + ['bud', 'che', 'bel', 'sui', 'big', 'reg'].reduce((a, k) => a + p(t, k) * (S.pay[k] || 0), 0);
  const rn = small(S.p), rb = small(S.pb), g = p(S.p, 'big') * S.games.big + p(S.p, 'reg') * S.games.reg;
  return (rn + g * rb) / (1 + g);
}

// ---------- 見え方（画面と同じ判定） ----------
const md = (i) => ((i % N) + N) % N;
// stops[r]＝そのリールの中段の帯の番号。段 row（0〜2）の図柄
export const symAt = (r, stop, row) => STRIPS[r][md(stop + row - 1)];
// そろって見える物：[{ line, flag }]（チェリーは左のリールだけで当たり）
export function judge(stops, bet) {
  const out = [];
  for (let l = 0; l < linesFor(bet); l++) {
    const L = LINES[l], a = symAt(0, stops[0], L[0]), b = symAt(1, stops[1], L[1]), c = symAt(2, stops[2], L[2]);
    if (a === b && b === c && a !== 'che') out.push({ line: l, flag: a === 'r7' || a === 'b7' ? 'big' : a === 'bar' ? 'reg' : a });
    else if (a === 'che') out.push({ line: l, flag: 'che' });
  }
  return out;
}
// そろって見える物が flag だけか（none は何もそろわない）。big は sub の色（r＝赤7・b＝青7）でそろえる
export function fits(stops, bet, flag, sub) {
  const w = judge(stops, bet);
  if (flag === 'none') return w.length === 0;
  if (!w.length || !w.every((x) => x.flag === flag)) return false;
  if (flag === 'big' && sub) { const L = LINES[w[0].line]; return symAt(0, stops[0], L[0]) === (sub === 'b' ? 'b7' : 'r7'); }
  return true;
}
// 止める所：押した時に次に中段へ来るこま p0 から、SLIP こま以内で flag に合う所（ほかのリールの止め方が残っている所）。
//   どうしても無い時だけ、もっとすべらせる（払い出しと見た目がずれないように）
export function stopAt(r, p0, fixed, bet, flag, sub) {
  for (let d = 0; d < N; d++) {
    const c = md(p0 - d), f = fixed.slice(); f[r] = c;
    if (feasible(f, bet, flag, sub)) return c;
  }
  return md(p0);
}
function feasible(f, bet, flag, sub) {
  const free = [0, 1, 2].filter((i) => f[i] == null);
  if (!free.length) return fits(f, bet, flag, sub);
  const g = f.slice(), rec = (k) => { if (k === free.length) return fits(g, bet, flag, sub); for (let s = 0; s < N; s++) { g[free[k]] = s; if (rec(k + 1)) return true; } return false; };
  return rec(0);
}

// ---------- 液晶の演出（12/19 本人「スロットの上の動画的な演出」「もっと増やして演出」） ----------
//   受け口が決めた当たり（flag）から、回している間の演出の筋書き（lcdPlan）を決める。null はふだんのまま。
//   熱さの色 HEAT は 0 青 → 1 緑 → 2 赤 → 3 金 → 4 虹。金と虹はボーナスの時だけ（虹はボーナス確定）。
//   段（step）は 1〜4：レバーで 1 段目、リールを止めるたびに 1 段ずつ上がる。4 段目まで行くのはほぼボーナス。
//   はずれの時は、赤（熱い場面）が出すぎないようにする。プレミア（金のカメ・虹の島）はボーナスの時だけ、ごくまれ。
export const HEAT = ['blue', 'green', 'red', 'gold', 'rainbow'];
export const LCD_SC = {
  chance: ['chance', 'c_gull', 'c_wind', 'c_run', 'c_wave'], // 前ぶれ（青・緑）
  hot: ['hot', 'h_meteor', 'h_volcano', 'h_whale'], // 熱い（赤から上）
  premium: ['p_gold', 'p_rainbow'], // プレミア（ボーナス確定）
  big: ['fest', 'b_party'], reg: ['b_lagoon'], // ボーナス中
};
export const LCD_FACES = 4;
//   on＝演出が出る割合、heat＝出た時の色の割合、step＝出た時の段の割合、cut＝村人のカットイン、pre＝プレミア
export const LCD_T = {
  bonus: { on: 0.92, heat: [0.04, 0.12, 0.34, 0.34, 0.16], step: [0.08, 0.2, 0.32, 0.4], cut: 0.6, pre: 0.03 },
  small: { on: 0.3, heat: [0.55, 0.35, 0.1, 0, 0], step: [0.55, 0.35, 0.1, 0], cut: 0.2, pre: 0 },
  none: { on: 0.035, heat: [0.62, 0.32, 0.06, 0, 0], step: [0.62, 0.3, 0.075, 0.005], cut: 0.12, pre: 0 },
};
export const LCD_LINE = ['なにか来る…?', 'くるか!?', 'あつい!!', 'まちがいない!!', 'おめでとう!!'];
export const lcdKind = (flag) => (flag === 'big' || flag === 'reg' ? 'bonus' : flag === 'rpl' || flag === 'bel' || flag === 'sui' || flag === 'che' ? 'small' : 'none');
const pickW = (w, u) => { let a = 0; for (let i = 0; i < w.length; i++) { a += w[i]; if (u < a) return i; } return w.length - 1; };
const pickA = (arr, u) => arr[Math.min(arr.length - 1, Math.floor(u * arr.length))];
export function lcdPlan(flag, rnd) {
  const t = LCD_T[lcdKind(flag)];
  if (rnd() >= t.on) return null;
  const pre = rnd() < t.pre;
  const heat = pre ? 4 : pickW(t.heat, rnd()), steps = 1 + pickW(t.step, rnd());
  // 段ごとの色（だんだん上がって、最後が heat）と場面（青・緑は前ぶれ、赤から上は熱い場面。プレミアは最後だけ）
  const seq = []; let prev = '';
  for (let i = 0; i < steps; i++) {
    const h = Math.max(0, heat - (steps - 1 - i)), last = i === steps - 1, list = h >= 2 ? LCD_SC.hot : LCD_SC.chance;
    let sc = last && pre ? pickA(LCD_SC.premium, rnd()) : pickA(list, rnd());
    if (sc === prev) sc = list.find((x) => x !== prev) || sc; // 続けて同じ絵にしない（連続演出）
    seq.push({ sc, h }); prev = sc;
  }
  const cut = rnd() < t.cut ? Math.floor(rnd() * LCD_FACES) : -1;
  return { heat, steps, seq, cut, pre, line: LCD_LINE[heat] };
}
export const lcdBonusScene = (bk, rnd) => (bk === 'reg' ? pickA(LCD_SC.reg, rnd()) : pickA(LCD_SC.big, rnd()));

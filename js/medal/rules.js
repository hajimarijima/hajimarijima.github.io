// メダルの塔（medal.html・ためし。管理者だけ）の決まり。画面と動きは js/medal/game.js。
//   12/17 本人が見せてくれた動画の機械の仕組み（押し出しの台はない。メダルを賭けてボールを打つ）：
//   ・手元で BET（1〜10 枚）を決めて「ボール発射」。賭けるのは島コイン（12/18 本人：メダルを島コインに）。受け口が打った時に引く。
//   ・塔のまわりに 4 段の回る輪。どの段も、ボールは手前の弓形のといを左右に転がり、勢いが落ちた所で目の前を通るポケットに入る。
//   ・1 段目：OUT と ×1・×2（12/18 本人：OUT ばかりで遅い）。向かい合わせに UP が 2 つ。UP の門は上がったり下がったりする。門が下がっている時に打つと UP に入りやすい。
//     OUT なら賭けたメダルはなくなって終わり。×1・×2 は払って終わり。UP なら塔の中を上がって 2 段目へ。
//   ・2 段目：×1・×2・×?（1〜10 倍）・UP。3 段目：×3・×6・×?・HOLD（もう 1 回）・UP。最上段（ドームの中の皿）：×6・×12・×15・JP。
//   ・倍率は賭けた枚数にかける。ボールは物理で転がり、止まったポケットが結果。払い戻しは賭けた分の 85〜95%（物理で多く打ってテストで確かめる）。
//   島コインの数・1 球の結果・払い戻しは受け口（tools/webhook/worker.mjs の /play/coin { t: 'mtower' }）だけが決める。端末には BET の数だけ覚える。
export const BET_MIN = 1, BET_MAX = 10;

// 段ごとのポケットの並び（輪の上の順）・幅（1 周を 1 として）と、輪が 1 周する秒。
//   ボールは物理で転がって、止まったポケットが結果（js/medal/physics.js）。入る割合はほぼ幅の割合（テストで多く打って確かめる）
//   ポケットの幅は、どの段も全部同じ（12/18 本人：幅の広いポケットは作らない）。入りやすさはポケットの数で決める
export const STAGES = [
  { name: '1段目', spin: 10, pockets: ['up', 'out', 'x1', 'out2', 'x2', 'out', 'x1', 'up', 'out2', 'x1', 'out', 'x2', 'out2', 'out'] },
  { name: '2段目', spin: 8, pockets: ['x1', 'x2', 'xq', 'x1', 'x2', 'up', 'x1', 'x2', 'xq', 'x1', 'x2', 'up'] },
  { name: '3段目', spin: 7, pockets: ['x3', 'x6', 'hold', 'xq', 'up', 'x3', 'x6', 'xq', 'up'] },
  { name: '最上段', spin: 6, pockets: ['x6', 'x12', 'x6', 'x15', 'x6', 'x12', 'x15', 'jp'] },
];
// どこに入るかの割合（幅が同じなので、ポケットの数の割合）。1 段目の UP は門が上がっていると入れないので、物理で測る
export const ODDS = [];
for (const [k, S] of STAGES.entries()) {
  const N = S.pockets.length, o = {};
  S.w = S.pockets.map(() => 1 / N);
  for (const c of S.pockets) { const q = c === 'out2' ? 'out' : c; o[q] = (o[q] || 0) + 1 / N; }
  ODDS[k] = o;
}
export const LABEL = { out: 'OUT', out2: 'OUT', up: 'UP', x1: '×1', x2: '×2', x3: '×3', x6: '×6', x12: '×12', x15: '×15', xq: '×?', hold: 'HOLD', jp: 'JP' };
export const MULT = { x1: 1, x2: 2, x3: 3, x6: 6, x12: 12, x15: 15, jp: 60 };
export const XQ_MAX = 10; // ×? は 1〜10 倍のどれか（同じ割合）
// JP ルーレット（12/19 本人：いちばん上の段に上がったら、その上の空いた所にルーレットを付けて回す。6 面の暗い筒が横に回る）。
//   最上段に上がった時に回り、止まった目がその回の JP の倍率になる（最上段で JP のポケットに入ったら BET×その倍率）。
//   目は同じ割合で、平均は MULT.jp（60）と同じ。なので払い戻しの割合は前と変わらない（約 90%）。目を引くのも受け口（MT_JPR）
export const JPR = [30, 60, 40, 120, 50, 60]; // 6 面（12/19 本人：6 面の暗いのが回る）。平均 60

// 1 段目の UP の門：下がっている → 上がる → 上がっている → 下がる（秒）。lift 1 で上がって UP の口をふさぐ。lift が 0.5 より下なら「下がっている」
//   下がっている長さは毎回ちがう（決まった 16 回の並びをくり返す）。打つ時に門を見て合わせても、着く時の門は読めない（ねらい打ちで払い戻しが上がらない）
export const GATE = { low: 3.8, move: 0.25, high: 0.5 };
export const GATE_LOWS = Array.from({ length: 16 }, (_, i) => 2.4 + 2.8 * (((i * 7 + 3) * 37) % 16) / 15);
const cyc = (lo) => lo + GATE.high + GATE.move * 2;
export const gatePeriod = GATE_LOWS.reduce((a, lo) => a + cyc(lo), 0); // 16 回でひとまわり
const ease = (u) => u * u * (3 - 2 * u);
export function gateAt(t) {
  let ph = ((t % gatePeriod) + gatePeriod) % gatePeriod, lo = GATE_LOWS[0];
  for (const l of GATE_LOWS) { lo = l; if (ph < cyc(l)) break; ph -= cyc(l); }
  let lift;
  if (ph < lo) lift = 0;
  else if (ph < lo + GATE.move) lift = ease((ph - lo) / GATE.move);
  else if (ph < lo + GATE.move + GATE.high) lift = 1;
  else lift = Math.max(0, 1 - ease((ph - lo - GATE.move - GATE.high) / GATE.move));
  return { lift, open: lift < 0.5 };
}
export const openShare = GATE_LOWS.reduce((a, lo) => a + lo + GATE.move, 0) / gatePeriod; // 門が下がっている時間の割合

export function draw(k, rng = Math.random) {
  let r = rng(), last = null;
  for (const [c, p] of Object.entries(ODDS[k])) { last = c; if (r < p) return c; r -= p; }
  return last;
}
export const drawQ = (rng = Math.random) => 1 + Math.floor(rng() * XQ_MAX);
// ---------- 島コインで遊ぶ（12/18 本人：メダルを島コインに。結果はサーバーが決める） ----------
// 1 球の結果は受け口（tools/webhook/worker.mjs の /play/coin { t: 'mtower', bet }）が引く。画面は返ってきた結果どおりにボールを導くだけ。
//   受け口にも同じ表（MT_DRAW・mtDrawBall）がある（テストで同じか確かめる）。1 段目の UP は門の分だけ少ない（物理で多く打って測った割合 UP0）。のこりは OUT
export const UP0 = 0.125;
export const DRAW = ODDS.map((o, k) => (k ? { ...o } : { ...o, up: UP0, out: o.out + (o.up - UP0) }));
// 1 球：{ path：段ごとに入ったポケット（例 ['up','hold','x6']）, q：×? の倍率（×? でなければ 0）,
//         jr：JP ルーレットの止まる目（JPR の番号。最上段まで上がらなければ -1）, mult：BET にかける倍率 }
export function drawBall(rnd = Math.random) {
  const path = []; let k = 0, jr = -1;
  for (let i = 0; i < 40; i++) {
    let r = rnd(), c = null;
    for (const [q, p] of Object.entries(DRAW[k])) { c = q; if (r < p) break; r -= p; }
    path.push(c);
    if (c === 'up' && k < DRAW.length - 1) { k++; if (k === DRAW.length - 1) jr = Math.floor(rnd() * JPR.length); continue; }
    if (c === 'hold') continue;
    break;
  }
  const last = path[path.length - 1], q = last === 'xq' ? 1 + Math.floor(rnd() * XQ_MAX) : 0;
  return { path, q, jr, mult: last === 'xq' ? q : last === 'jp' ? JPR[jr] : MULT[last] || 0 };
}
// 払い戻しの見込み（DRAW から。賭けた 1 枚あたり）
export const drawRtp = () => (DRAW[0].up || 0) * stageEV(1) + (DRAW[0].x1 || 0) * MULT.x1 + (DRAW[0].x2 || 0) * MULT.x2;
export const BET_LIMIT = { perDay: 500, gapMs: 1200 }; // 1 日に打てる回数・続けて打てる間（受け口の MT と同じ）

// 入ったポケットで払う枚数（×? は q 倍）
export const pay = (code, bet, q = 1) => (code === 'xq' ? bet * q : (MULT[code] || 0) * bet);

// 段 k（2 段目より上）から先で、賭けた 1 枚あたりに返ってくる枚数の見込み
export function stageEV(k) {
  if (k >= STAGES.length) return 0;
  const o = ODDS[k]; let ev = 0, hold = 0;
  for (const [c, p] of Object.entries(o)) {
    if (c === 'out') continue;
    if (c === 'up') ev += p * stageEV(k + 1);
    else if (c === 'hold') hold += p;
    else if (c === 'xq') ev += p * (XQ_MAX + 1) / 2;
    else ev += p * MULT[c];
  }
  return ev / (1 - hold); // HOLD はもう 1 回
}
// 払い戻しの割合（賭けた分に対して）。f0：1 段目で入った割合 { up, x1, x2 }（物理で多く打って測る。tests/medal_tests.js）
export const rtp = (f0) => (f0.up || 0) * stageEV(1) + (f0.x1 || 0) * MULT.x1 + (f0.x2 || 0) * MULT.x2;

// 見せてよい人：管理者（staff）・手元の確かめ（localhost）・config.medalPusher.on の時のログインした村人
export function canPlay({ local, staff, villager, cfgOn }) { return !!(local || staff || (villager && cfgOn)); }

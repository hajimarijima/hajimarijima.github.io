// メダルの塔（medal.html・ためし。管理者だけ）の決まり。画面と動きは js/medal/game.js。
//   12/17 本人が見せてくれた動画の機械の仕組み（押し出しの台はない。メダルを賭けてボールを打つ）：
//   ・手元で BET（1〜10 枚）を決めて「ボール発射」。賭けたメダルは打った時に減る。
//   ・塔のまわりに 4 段の回る輪。どの段も、ボールは手前の弓形のといを左右に転がり、勢いが落ちた所で目の前を通るポケットに入る。
//   ・1 段目：ほとんど OUT。向かい合わせに UP が 2 つ。UP の門は上がったり下がったりする。門が下がっている時に打つと UP に入りやすい。
//     OUT なら賭けたメダルはなくなって終わり。UP なら塔の中を上がって 2 段目へ。
//   ・2 段目：×1・×2・×?（1〜10 倍）・UP。3 段目：×3・×6・×?・HOLD（もう 1 回）・UP。最上段（ドームの中の皿）：×6・×12・×15・JP。
//   ・倍率は賭けた枚数にかける。払い戻しは、適当に打つと賭けた分の約 85%、門が下がった時に打つと約 93%（rtp で計算・テストで確かめる）。
//   島コインとはつながない（12/17 本人：まだ決めていない）。この遊び専用の「メダル」を端末（localStorage）に持つ。
//   ・はじめて遊ぶ時に START 枚。毎日 0 時（日本時間）に DAILY 枚より少なければ DAILY 枚まで足す。0 枚ならその日はおしまい。MAX 枚まで。
export const MEDAL = { start: 50, daily: 50, max: 99999 };
export const BET_MIN = 1, BET_MAX = 10;

// 段ごとのポケットの並び（輪の上の順。i 番目は角度 i×360°/n）と、輪が 1 周する秒
export const STAGES = [
  { name: '1段目', spin: 10, pockets: ['up', 'out', 'out2', 'out', 'out2', 'out', 'out2', 'out', 'up', 'out2', 'out', 'out2', 'out', 'out2', 'out', 'out2'] },
  { name: '2段目', spin: 8, pockets: ['x1', 'x2', 'xq', 'x1', 'x2', 'up', 'x1', 'x2', 'xq', 'x1', 'x2', 'up'] },
  { name: '3段目', spin: 7, pockets: ['x3', 'x6', 'hold', 'xq', 'up', 'x3', 'x6', 'hold', 'xq', 'up'] },
  { name: '最上段', spin: 6, pockets: ['x6', 'x12', 'x6', 'x15', 'x6', 'x12', 'x15', 'jp'] },
];
export const LABEL = { out: 'OUT', out2: 'OUT', up: 'UP', x1: '×1', x2: '×2', x3: '×3', x6: '×6', x12: '×12', x15: '×15', xq: '×?', hold: 'HOLD', jp: 'JP' };
export const MULT = { x1: 1, x2: 2, x3: 3, x6: 6, x12: 12, x15: 15, jp: 60 };
export const XQ_MAX = 10; // ×? は 1〜10 倍のどれか（同じ割合）

// 1 段目の UP の門：下がっている → 上がる → 上がっている → 下がる（秒）。lift が 0.5 より下なら「下がっている」
export const GATE = { low: 1.0, move: 0.4, high: 1.8 };
export const gatePeriod = GATE.low + GATE.high + GATE.move * 2;
const ease = (u) => u * u * (3 - 2 * u);
export function gateAt(t) {
  const P = gatePeriod, ph = ((t % P) + P) % P;
  let lift;
  if (ph < GATE.low) lift = 0;
  else if (ph < GATE.low + GATE.move) lift = ease((ph - GATE.low) / GATE.move);
  else if (ph < GATE.low + GATE.move + GATE.high) lift = 1;
  else lift = 1 - ease((ph - GATE.low - GATE.move - GATE.high) / GATE.move);
  return { lift, open: lift < 0.5 };
}
export const openShare = (GATE.low + GATE.move) / gatePeriod; // 門が下がっている時間の割合
// 1 段目で UP に入る割合：門が下がっている時に打つ／上がっている時に打つ（動画の検証：下がった瞬間 14/36・上がった瞬間 5/18 ほど）
export const P_UP_OPEN = 0.29, P_UP_SHUT = 0.25;
export const randomRate = openShare * P_UP_OPEN + (1 - openShare) * P_UP_SHUT;
export const shot = (open, rng = Math.random) => rng() < (open ? P_UP_OPEN : P_UP_SHUT);

// 2 段目より上：どこに入るかの割合
export const ODDS = [
  null,
  { x1: 0.33, x2: 0.3, xq: 0.17, up: 0.2 },
  { x3: 0.35, x6: 0.2, xq: 0.15, hold: 0.1, up: 0.2 },
  { x6: 0.4, x12: 0.3, x15: 0.2, jp: 0.1 },
];
export function draw(k, rng = Math.random) {
  let r = rng(), last = null;
  for (const [c, p] of Object.entries(ODDS[k])) { last = c; if (r < p) return c; r -= p; }
  return last;
}
export const drawQ = (rng = Math.random) => 1 + Math.floor(rng() * XQ_MAX);
// 入ったポケットで払う枚数（×? は q 倍）
export const pay = (code, bet, q = 1) => (code === 'xq' ? bet * q : (MULT[code] || 0) * bet);

// 段 k（2 段目より上）から先で、賭けた 1 枚あたりに返ってくる枚数の見込み
export function stageEV(k) {
  if (k >= STAGES.length) return 0;
  const o = ODDS[k]; let ev = 0, hold = 0;
  for (const [c, p] of Object.entries(o)) {
    if (c === 'up') ev += p * stageEV(k + 1);
    else if (c === 'hold') hold += p;
    else if (c === 'xq') ev += p * (XQ_MAX + 1) / 2;
    else ev += p * MULT[c];
  }
  return ev / (1 - hold); // HOLD はもう 1 回
}
// 払い戻しの割合（賭けた分に対して）。pUp：1 段目で UP に入る割合
export const rtp = (pUp) => pUp * stageEV(1);
export const rtpRandom = rtp(randomRate), rtpTimed = rtp(P_UP_OPEN);

const DAY = 86400000;
export const dayJst = (now) => new Date(now + 9 * 3600000).toISOString().slice(0, 10);
const int = (n, d) => (Number.isFinite(n) ? Math.floor(n) : d);
// 保存してある財布を読み、その日の補充をした財布を返す。gift はこの読みこみで足した枚数（画面の知らせ用）
export function wallet(raw, now) {
  const d = dayJst(now);
  const ok = raw && typeof raw === 'object' && Number.isFinite(raw.n) && raw.n >= 0;
  if (!ok) return { n: MEDAL.start, day: d, best: MEDAL.start, bet: 1, gift: MEDAL.start, first: true };
  let n = Math.min(MEDAL.max, int(raw.n, 0)), gift = 0;
  if (raw.day !== d) { gift = Math.max(0, MEDAL.daily - n); n += gift; }
  const bet = Math.min(BET_MAX, Math.max(BET_MIN, int(raw.bet, 1)));
  return { n, day: d, best: Math.max(n, int(raw.best, 0)), bet, gift, first: false };
}
export const pack = (w) => ({ n: w.n, day: w.day, best: w.best, bet: w.bet });
// BET を決める（持っている枚数より多くはできない。0 枚なら 1 のまま）
export const setBet = (w, b) => ({ ...w, bet: Math.min(BET_MAX, Math.max(BET_MIN, Math.min(int(b, 1), Math.max(BET_MIN, w.n)))) });
// 打つ：BET 枚へる。足りなければ null
export function bet(w) { if (!w || w.n < w.bet || w.bet < BET_MIN) return null; return { ...w, n: w.n - w.bet }; }
export function gain(w, k) { const n = Math.min(MEDAL.max, w.n + Math.max(0, k | 0)); return { ...w, n, best: Math.max(w.best || 0, n) }; }
export const untilRefill = (now) => DAY - ((now + 9 * 3600000) % DAY);

// 見せてよい人：管理者（staff）・手元の確かめ（localhost）・config.medalPusher.on の時のログインした村人
export function canPlay({ local, staff, villager, cfgOn }) { return !!(local || staff || (villager && cfgOn)); }

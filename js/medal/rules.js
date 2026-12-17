// メダル落とし（medal.html・ためし。管理者だけ）の決まり。画面と物理は js/medal/game.js。
//   島コインとはつながない（12/17 本人：まだ決めていない）。この遊び専用の「メダル」を端末（localStorage）に持つ。
//   ・はじめて遊ぶ時に START 枚。
//   ・毎日 0 時（日本時間）に、DAILY 枚より少なければ DAILY 枚まで足す（多く持っている人には足さない＝ためこんでも増えない）。
//   ・0 枚になったら、その日はおしまい（次の 0 時に DAILY 枚まで足される）。
//   ・持てるのは MAX 枚まで。
//   ボールの抽選（12/17 本人「ボールですよ、上に上がっていく」・見せてくれた動画の仕組み）：
//   ・押し台のまん中の光る口（チャッカー）をメダルが通るとボールが 1 つ出て、塔の横のリフトで 1 段目へ上がる。
//   ・各段：光る弓形のレールの奥に、ポケットが横一列（CELLS）。ほとんど OUT。金の UP が 1 つ、上がったり下がったりしながら場所を変える。
//   ・ボールはレールの手前で待つ。「発射」でレールを転がってポケットに入る。UP が下がって口が開いている時に押すと UP に入りやすい（P_OPEN）。
//     口が閉じている時に押すと、ほとんど入らない（P_SHUT）。適当に押すと 1/8 前後、うまく押すと 1/3 前後。
//   ・UP に入ると、ボールはリフトで上の段へ。上の段ほど UP の口が開いている時間が短く、動きが速い。OUT なら、その段の枚数で終わり。
//   ・いちばん上の段の UP（JP）に入ると JP。JP は入れたメダル 1 枚ごとに JP_ADD ずつ育つ（JP_BASE にもどる）。
export const MEDAL = { start: 50, daily: 50, max: 99999, jpBase: 100, jpAdd: 0.5, jpMax: 500 };
export const CELLS = 7; // 1 段のポケットの数
// 段ごと：open＝UP が下がっている（口が開いている）秒、out＝OUT に入った時に降る枚数
export const STAGES = [
  { name: '1段目', open: 0.6, out: 2 },
  { name: '2段目', open: 0.45, out: 10 },
  { name: '3段目', open: 0.32, out: 30 },
];
export const UP_RISE = 0.25, UP_MOVE = 0.45; // 上がる・横へ動く・下がるの秒（上がる＝下がる）
export const P_OPEN = 1 / 3, P_SHUT = 1 / 60; // 発射した時に口が開いていた／閉じていた時の UP に入る割合
export const HOLD_MAX = 4; // ボールが出ている間に通った分は 4 つまで取っておく（保留）

const DAY = 86400000;
// 日本時間の日付（'2026-12-17'）
export const dayJst = (now) => new Date(now + 9 * 3600000).toISOString().slice(0, 10);

const int = (n, d) => (Number.isFinite(n) ? Math.floor(n) : d);
// 保存してある財布を読み、その日の補充をした財布を返す。gift はこの読みこみで足した枚数（画面の知らせ用）
export function wallet(raw, now) {
  const d = dayJst(now);
  const ok = raw && typeof raw === 'object' && Number.isFinite(raw.n) && raw.n >= 0;
  if (!ok) return { n: MEDAL.start, day: d, jp: MEDAL.jpBase, best: MEDAL.start, gift: MEDAL.start, first: true };
  let n = Math.min(MEDAL.max, int(raw.n, 0)), gift = 0;
  const jp = Math.min(MEDAL.jpMax, Math.max(MEDAL.jpBase, Number.isFinite(raw.jp) ? raw.jp : MEDAL.jpBase));
  if (raw.day !== d) { gift = Math.max(0, MEDAL.daily - n); n += gift; }
  return { n, day: d, jp, best: Math.max(n, int(raw.best, 0)), gift, first: false };
}
// 保存する形（gift・first は残さない）
export const pack = (w) => ({ n: w.n, day: w.day, jp: Math.round(w.jp * 10) / 10, best: w.best });
// メダルを 1 枚入れる。足りなければ null
export function insert(w) {
  if (!w || w.n < 1) return null;
  return { ...w, n: w.n - 1, jp: Math.min(MEDAL.jpMax, w.jp + MEDAL.jpAdd) };
}
// 落ちて取ったメダルを足す
export function gain(w, k) { const n = Math.min(MEDAL.max, w.n + Math.max(0, k | 0)); return { ...w, n, best: Math.max(w.best || 0, n) }; }
// 次の補充までのミリ秒（日本時間の 0 時）
export const untilRefill = (now) => DAY - ((now + 9 * 3600000) % DAY);

// ---------- UP の動き（段 s・その段の時計 t 秒の時の様子。画面と抽選で同じ物を使う） ----------
export const upPeriod = (s) => STAGES[s].open + UP_RISE * 2 + UP_MOVE;
const raw = (s, n) => (Math.imul((n + 1) ^ 0x5bd1e995, 2654435761) ^ Math.imul(s + 7, 40503)) >>> 0;
// n 回目に下がるポケット。偶数回目は偶数の番号・奇数回目は奇数の番号から選ぶ（前と同じ所は続かない）
export function upCell(s, n) { const m = ((n % 2) + 2) % 2, k = Math.floor((CELLS - m + 1) / 2); return m + 2 * ((raw(s, n) >>> 9) % k); }
const ease = (u) => u * u * (3 - 2 * u);
// { pos：ポケットの番号（動いている間は小数）, lift：0＝下がっている〜1＝上がっている, open：口が開いている, n }
export function upAt(s, t) {
  const P = upPeriod(s), o = STAGES[s].open, n = Math.floor(t / P), ph = t - n * P, c0 = upCell(s, n), c1 = upCell(s, n + 1);
  if (ph < o) return { pos: c0, lift: 0, open: true, n };
  if (ph < o + UP_RISE) return { pos: c0, lift: ease((ph - o) / UP_RISE), open: false, n };
  if (ph < o + UP_RISE + UP_MOVE) return { pos: c0 + (c1 - c0) * ease((ph - o - UP_RISE) / UP_MOVE), lift: 1, open: false, n };
  return { pos: c1, lift: 1 - ease((ph - o - UP_RISE - UP_MOVE) / UP_RISE), open: false, n };
}
// 口が開いている時間の割合
export const openShare = (s) => STAGES[s].open / upPeriod(s);
// 発射した時の口の様子で、UP に入るかを決める
export const shot = (open, rng = Math.random) => rng() < (open ? P_OPEN : P_SHUT);
// 適当に押した時の UP の割合（時間でならした値）
export const randomRate = (s) => openShare(s) * P_OPEN + (1 - openShare(s)) * P_SHUT;

// 段 s で終わった時に降る枚数（いちばん上の UP は JP）
export const payOut = (s) => STAGES[s].out;
export const payJP = (jp) => Math.floor(jp);

// 見せてよい人：管理者（staff）・手元の確かめ（localhost）・config.medalPusher.on の時のログインした村人
export function canPlay({ local, staff, villager, cfgOn }) { return !!(local || staff || (villager && cfgOn)); }

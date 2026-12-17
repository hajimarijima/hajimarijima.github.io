// メダル落とし（medal.html・ためし。管理者だけ）の決まり。画面と物理は js/medal/game.js。
//   島コインとはつながない（12/17 本人：まだ決めていない）。この遊び専用の「メダル」を端末（localStorage）に持つ。
//   ・はじめて遊ぶ時に START 枚。
//   ・毎日 0 時（日本時間）に、DAILY 枚より少なければ DAILY 枚まで足す（多く持っている人には足さない＝ためこんでも増えない）。
//   ・0 枚になったら、その日はおしまい（次の 0 時に DAILY 枚まで足される）。
//   ・持てるのは MAX 枚まで。
//   抽選（12/17 本人「ボールですよ、上に上がっていく」）：押し台のまん中の光る口（チャッカー）をメダルが通るとボールが 1 つ出る。
//   ボールは塔の横の管を上がり、らせんのレールを転がって下り、下の回る盤のポケットに入る。入ったポケットで当たりが決まる。
//   JP（ジャックポット）は、入れたメダル 1 枚ごとに JP_ADD ずつ育つ。JP のポケットに入ると、その枚数が上から降る（JP_BASE にもどる）。
export const MEDAL = { start: 50, daily: 50, max: 99999, jpBase: 100, jpAdd: 0.5, jpMax: 500 };
// 盤のポケット（回る盤の上に、この順でぐるりと並ぶ）
export const POCKETS = ['jp', 's4', 's10', 'miss', 's30', 's4', 's10', 'miss'];
export const POCKET_NAME = { jp: 'JP', s4: '4', s10: '10', s30: '30', miss: 'はずれ' };
export const PAY = { s4: 4, s10: 10, s30: 30, miss: 0 }; // 入った時に降る枚数（jp は JP の枚数）
export const ODDS = [['jp', 1 / 100], ['s30', 1 / 20], ['s10', 1 / 8], ['s4', 1 / 4]]; // 1 つのボールが入る割合（残りははずれ）
export const HOLD_MAX = 4; // ボールが走っている間に通った分は 4 つまで取っておく（保留）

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

// ボール 1 つの行き先を先に決める。rng は 0〜1 の乱数を返す関数。{ win: 'jp'|'s30'|'s10'|'s4'|'miss', pocket: POCKETS の番号 }
export function draw(rng = Math.random) {
  let r = rng(), win = 'miss';
  for (const [k, p] of ODDS) { if (r < p) { win = k; break; } r -= p; }
  const idx = POCKETS.map((k, i) => (k === win ? i : -1)).filter((i) => i >= 0);
  return { win, pocket: idx[Math.floor(rng() * idx.length) % idx.length] };
}
// 当たりで降る枚数
export const payOf = (win, jp) => (win === 'jp' ? Math.floor(jp) : PAY[win] || 0);

// 見せてよい人：管理者（staff）・手元の確かめ（localhost）・config.medalPusher.on の時のログインした村人
export function canPlay({ local, staff, villager, cfgOn }) { return !!(local || staff || (villager && cfgOn)); }

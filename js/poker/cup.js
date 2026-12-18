// ポーカーの大会（12/19 本人「大会では参加島コインがあって、後で順位で配布がいいかな。時間ごとにチップ要求増えるように」）の決まり（画面と受け口で同じ数）。
//   参加料（島コイン fee）を払い、みんな同じチップ（startChips）から。ブラインドは levelSec 秒ごとに blinds の次の段へ上がる。
//   先にチップがなくなった人から下の順位。最後に残った人が 1 位。島コインを受け取るのは人だけ（NPC は受け取らない）。
//   人が 2 人以上：集まった参加料（fee × 人数）を、人の中の順位で split（％）に分ける（端数は 1 位）。
//   人が 1 人（いまの NPC 相手）：solo（参加料の ％）。1 位でも少し増えるだけ・平均すると参加料より少ない（もうけ放題にしない）。
//   受け口（tools/webhook/worker.mjs の PKC）にも同じ数がある。tests/poker_tests.js で 2 つが同じかを確かめる。
export const CUP_DEF = {
  on: false, fee: 100, startChips: 1500, levelSec: 300, npc: 5, perDay: 5, minBustSec: 40, maxMin: 180,
  blinds: [[10, 20], [15, 30], [25, 50], [50, 100], [75, 150], [100, 200], [150, 300], [200, 400], [300, 600], [500, 1000], [700, 1400], [1000, 2000]],
  split: [50, 30, 20], solo: [120, 100, 70, 40, 20, 0],
};
const posInt = (v, d, lo, hi) => (Number.isInteger(v) && v >= lo && v <= hi ? v : d);
// config.pokerCup（あれば）を CUP_DEF に重ねる。変な値は CUP_DEF のまま
export function cupCfg(c) {
  const o = c && typeof c === 'object' ? c : {}, D = CUP_DEF;
  const bl = Array.isArray(o.blinds) && o.blinds.length && o.blinds.every((b) => Array.isArray(b) && Number.isInteger(b[0]) && Number.isInteger(b[1]) && b[0] > 0 && b[1] >= b[0]) ? o.blinds.map((b) => [b[0], b[1]]) : D.blinds.map((b) => b.slice());
  const pc = (a, d) => (Array.isArray(a) && a.length && a.every((x) => Number.isInteger(x) && x >= 0 && x <= 200) ? a.slice() : d.slice());
  let split = pc(o.split, D.split); if (split.reduce((s, x) => s + x, 0) > 100) split = D.split.slice(); // 集まった分より多くは配らない
  let solo = pc(o.solo, D.solo); if (Math.max(...solo) > 150) solo = D.solo.slice();
  return {
    on: o.on === true, fee: posInt(o.fee, D.fee, 1, 10000), startChips: posInt(o.startChips, D.startChips, 100, 100000), levelSec: posInt(o.levelSec, D.levelSec, 30, 3600),
    npc: posInt(o.npc, D.npc, 3, 5), perDay: posInt(o.perDay, D.perDay, 1, 50), minBustSec: posInt(o.minBustSec, D.minBustSec, 0, 600), maxMin: posInt(o.maxMin, D.maxMin, 10, 1440),
    blinds: bl, split, solo,
  };
}
// 始まってから ms たった時の段（0 から。最後の段で止まる）
export const levelAt = (C, ms) => Math.min(C.blinds.length - 1, Math.max(0, Math.floor(ms / 1000 / C.levelSec)));
export const blindsAt = (C, ms) => { const b = C.blinds[levelAt(C, ms)]; return { sb: b[0], bb: b[1] }; };
// 次の段までの残り（ミリ秒）。最後の段なら -1
export const nextIn = (C, ms) => (levelAt(C, ms) >= C.blinds.length - 1 ? -1 : (levelAt(C, ms) + 1) * C.levelSec * 1000 - Math.max(0, ms));
// 人が 1 人の時に受け取る島コイン（順位 rank は 1 から）
export const soloPay = (C, rank) => Math.floor((C.fee * (C.solo[rank - 1] || 0)) / 100);
// 人が 2 人以上：place（人の中の順位。1 から）ごとの島コイン
export function poolPay(C, humans) {
  const pool = C.fee * humans, out = [];
  for (let k = 0; k < humans; k++) out.push(Math.floor((pool * (C.split[k] || 0)) / 100));
  const paid = out.reduce((s, x) => s + x, 0), want = Math.floor((pool * C.split.slice(0, humans).reduce((s, x) => s + x, 0)) / 100);
  if (humans > 0) out[0] += Math.max(0, want - paid); // 端数は 1 位
  return out;
}
// 受け口が使う：言ってきた順位が、たった時間でありえるか。N 人のうち rank 位なら、その前に N − rank 人が抜けている（1 人に minBustSec 秒はかかる）。
//   ありえない時は、その時間で届く順位までにする。maxMin 分を過ぎた大会は最下位
export function plausibleRank(C, rank, N, elapsedMs) {
  if (!Number.isInteger(rank) || rank < 1 || rank > N) return N;
  if (elapsedMs > C.maxMin * 60e3) return N;
  const outMax = C.minBustSec > 0 ? Math.floor(elapsedMs / 1000 / C.minBustSec) : N;
  return Math.max(rank, N - outMax, 1);
}
// 同じゲームで何人もチップがなくなった時の順位：ゲームの前のチップが多かった人が上
export function bustOrder(busted) { return busted.slice().sort((a, b) => a.before - b.before || a.i - b.i); }
export const fmtClock = (ms) => { const s = Math.max(0, Math.ceil(ms / 1000)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };

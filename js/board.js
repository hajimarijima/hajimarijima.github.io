// 掲示板の決まり（mail.html・テストで共通。three.js も DOM も使わない）。手紙の代わりに、島のみんなが読める書きこみ。
//   ・書けるのは自分の村人とつながっている人だけ。手紙のきまり（js/terms.js）に同意してから
//   ・1 日 board.perDay 件まで。前の書きこみから board.gap 秒は書けない（受け口の Worker が数える）。本文は board.maxLen 字まで。禁止語・URL・電話番号は手紙と同じ checkLetter ではじく
//   ・通報が board.reportHide 件たまると隠す。admin（staff）は消せる・書けなくできる。書いた本人も消せる
//   ・書きこみは board.days 日で消える
// 受け口（tools/webhook/worker.mjs の 6.5)）は 1 つのファイルで置けるように同じ数を持っている（テストで同じか確かめる）
import { checkLetter, LETTER_ERR } from './letters.js';
import { listOf, inChoices } from './choices.js';
// 書けるのは決まったあいさつ・ひとことだけ（js/choices.json の board。自由記入はしない）。一覧にない書きこみ（前に自由に書かれた物）は出さない
export const boardWords = () => listOf('board');
export const boardOk = (p) => !!(p && inChoices('board', p.text));

export const BOARD_DEFAULTS = { perDay: 20, maxLen: 100, days: 14, show: 100, dayMax: 600, reportHide: 3, gap: 30 }; // gap：続けて書く時にあける秒
export const boardCfg = (config) => ({ ...BOARD_DEFAULTS, ...((config && config.mail && config.mail.reportHide) ? { reportHide: config.mail.reportHide } : {}), ...((config && config.board) || {}) });
// 本文を確かめる（手紙と同じ決まり。長さだけ掲示板の数）。{ ok, text, error }
export function checkPost(raw, config) {
  const B = boardCfg(config);
  if (raw && !inChoices('board', raw)) return { ok: false, error: 'choice', text: String(raw) };
  return checkLetter(raw, { ...(config || {}), mail: { ...((config && config.mail) || {}), maxLen: B.maxLen } });
}
export const BOARD_ERR = { ...LETTER_ERR, choice: '一覧から選んでね', limit: 'きょう書ける数はおしまいです', terms: 'きまりに同意してから書けます', banned: '今は書きこめません（運営に止められています）', full: 'きょうの掲示板はいっぱいです', wait: '続けて書くのは 30 秒あけてね', self: '自分の書きこみは通報できません', gone: 'もう消えた書きこみです', forbidden: 'できません' };
// 書いた時刻（日本時間の「12/2 14:05」）
export function postTime(iso) {
  const t = Date.parse(iso);
  if (!Number.isFinite(t)) return '';
  const d = new Date(t + 9 * 3600e3);
  return `${d.getUTCMonth() + 1}/${d.getUTCDate()} ${String(d.getUTCHours()).padStart(2, '0')}:${String(d.getUTCMinutes()).padStart(2, '0')}`;
}
// 見本の書きこみ（?demo-me=1。何も送らない）
export function demoPosts(active, nowMs = Date.now()) {
  const say = ['おはよう', 'いい天気だね', '釣れた！', 'すごい！', 'ありがとう', 'やほ〜', 'おなかすいた', 'がんばろう！', 'また明日', 'おやすみ'].filter((w) => inChoices('board', w));
  return active.slice(0, say.length).map((v, i) => ({ id: 'demo' + i, d: '', v: v.key, text: say[i], at: new Date(nowMs - (i * 97 + 5) * 60e3).toISOString() }));
}

// キャラクターを作る（chara.html）の決まり。DOM も three.js も使わない（テスト・受け口と同じ決まりを読む）
//   ID で初めてログインした後に 1 回だけ出す。作り終えた人（受け口の set:<村人> の chara.at がある人）には出さない。
//   今は管理者（staff）だけ。みんなに出すのは config.charaMake.on（false のまま）。受け口 tools/webhook/worker.mjs の cleanChara も同じ決まり。
export const MBTI16 = ['INTJ', 'INTP', 'ENTJ', 'ENTP', 'INFJ', 'INFP', 'ENFJ', 'ENFP', 'ISTJ', 'ISFJ', 'ESTJ', 'ESFJ', 'ISTP', 'ISFP', 'ESTP', 'ESFP'];
export const MBTI_UNKNOWN = '?'; // 「わからない」
// 4 つの軸を 2 択の質問で決める（左を選ぶと前の字、右を選ぶと後の字）
export const MBTI_Q = [
  { ax: ['E', 'I'], q: 'つかれた時は？', a: ['人と話して元気になる', 'ひとりでゆっくり休む'] },
  { ax: ['S', 'N'], q: '話を聞く時は？', a: ['いまあることが気になる', 'この先のことを考える'] },
  { ax: ['T', 'F'], q: '何かを決める時は？', a: ['すじが通っているか', 'みんなの気持ち'] },
  { ax: ['J', 'P'], q: 'お出かけの前は？', a: ['予定をしっかり決める', 'その場で決めたい'] },
];
// MBTI のなまえ（画面の下に小さく出す）
export const MBTI_NAME = {
  INTJ: '建築家', INTP: '論理学者', ENTJ: '指揮官', ENTP: '討論者', INFJ: '提唱者', INFP: '仲介者', ENFJ: '主人公', ENFP: '広報運動家',
  ISTJ: '管理者', ISFJ: '擁護者', ESTJ: '幹部', ESFJ: '領事', ISTP: '巨匠', ISFP: '冒険家', ESTP: '起業家', ESFP: 'エンターテイナー',
};
export const mbtiFromAnswers = (ans) => (Array.isArray(ans) && ans.length === 4 && ans.every((x) => x === 0 || x === 1) ? MBTI_Q.map((q, i) => q.ax[ans[i]]).join('') : '');
export const HOBBY_MAX = 3; // 好きなこと：いくつまで選べるか
export const MSG_MAX = 20; // ひとこと：何字まで
export const STEPS = [['look', '見た目'], ['wear', '服'], ['mbti', 'MBTI'], ['like', '好み']];
// なりたい職業（島の職業）。config.profileFields の wantJob と同じ一覧
export const JOBS_DEF = ['伐採', '採掘', '農業', '漁業', '牧場', '建築', '商い'];
export function jobList(config) {
  const f = ((config && config.profileFields) || []).find((x) => x && x.id === 'wantJob');
  return f && Array.isArray(f.options) && f.options.length ? f.options.slice() : JOBS_DEF.slice();
}

// みんなに出しているか（config.charaMake.on）。管理者はいつも使える
export const charaOpen = (config) => !!(config && config.charaMake && config.charaMake.on);
export const charaAllowed = (W, config) => !!(W && W.mode === 'live' && W.me && (W.me.staff || charaOpen(config)));
// 作り終えたか（受け口の設定 settings.chara.at）
export const charaDone = (W) => !!(W && W.me && W.me.settings && W.me.settings.chara && W.me.settings.chara.at);
// ログインの後に「キャラクターを作る」へ行くか：使える人で、まだ作っていない人だけ
export const charaNeeded = (W, config) => charaAllowed(W, config) && !charaDone(W);

// 送る前に形を整える（受け口でも同じ決まりで確かめる）。choices：js/choices.json の中身。変な値は null
export function cleanChara(o, choices, config) {
  if (!o || typeof o !== 'object' || Array.isArray(o)) return null;
  const C = choices || {}, out = {};
  const mb = o.mbti;
  if (mb !== MBTI_UNKNOWN && !MBTI16.includes(mb)) return null;
  out.mbti = mb;
  const hb = Array.isArray(o.hobbies) ? o.hobbies : [];
  if (hb.length > HOBBY_MAX || new Set(hb).size !== hb.length || !hb.every((h) => typeof h === 'string' && (C.hobby || []).includes(h))) return null;
  out.hobbies = hb.slice();
  if (o.job !== '' && !jobList(config).includes(o.job)) return null;
  out.job = o.job;
  if (o.msg !== '' && !(typeof o.msg === 'string' && [...o.msg].length <= MSG_MAX && (C.message || []).includes(o.msg))) return null;
  out.msg = o.msg;
  if (o.bd !== '' && !validMd(o.bd)) return null;
  out.bd = o.bd;
  if (typeof o.bdPub !== 'boolean') return null;
  out.bdPub = o.bdPub;
  return out;
}
const BD_DAYS = [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
export const validMd = (s) => { const m = typeof s === 'string' && /^(\d{2})-(\d{2})$/.exec(s); return !!m && +m[1] >= 1 && +m[1] <= 12 && +m[2] >= 1 && +m[2] <= BD_DAYS[+m[1] - 1]; };
// 受け口の /me/settings に送る形：見た目（look）・キャラ（chara）。誕生日を公開する時だけ birthday も（島の誕生日パーティ）。MBTI が 16 タイプなら mbti も（村人カード）
//   好きな食べ物（food）は選んだ時だけ（一覧 js/choices.json の food の中の物。受け口でも一覧で確かめる）
export function settingsBody(look, chara, food) {
  const b = { look: look || {}, chara };
  if (chara.bdPub && chara.bd) b.birthday = chara.bd;
  if (MBTI16.includes(chara.mbti)) b.mbti = chara.mbti;
  if (typeof food === 'string' && food) b.food = food;
  return b;
}

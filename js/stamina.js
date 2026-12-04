// 村人のスタミナ（毎日の自動の暮らし。tools/sim.js・町の画面・村人のページ・テストで共通。three.js も DOM も使わない）。
//   数の決まりは data/config.json の "stamina"（なければ STAMINA_DEFAULTS）。
//   ・cost：仕事の種類（js/hours.js の行動の名前）→ 1 時間に減る量。畑・洞窟の採掘など新しい仕事は、ここ（か config）に名前を足すだけでよい。
//           表にない仕事は size（大・中・小）を見て、なければ「中」として数える。
//   ・gain：1 時間に戻る量（ご飯・寝る・休む・家でくつろぐ・散歩など）。教会のお祈り（pray）は、教会ができたら sim で使う。
//   ・tiredBelow より少ないと「疲れ」：その日は軽い仕事（小）を選び、仕事を早めに切り上げて家でくつろぐ。町の画面では少しゆっくり歩き、頭の上に汗が出る。
//   計算は毎日の更新（sim）でまとめてする。1 日のスタミナは L.stH（24 時間ぶんを 1 文字ずつ）に入れ、画面はそれを読むだけ（サーバーへの書き込みは増えない）。
export const STAMINA_DEFAULTS = {
  max: 100,
  tiredBelow: 40,   // これより少ないと疲れ（軽い仕事・早く帰る・ゆっくり歩く・汗）
  restBelow: 12,    // これ以下は仕事をせず休む
  tiredDayBelow: 55, // 朝（その日はじめて起きた時）にこれより少ないと、その日は 1 日「疲れた日」
  shortHours: 2,    // 疲れた日は、仕事の時間をこれだけ短くして早く帰る
  walkSlow: 0.72,   // 疲れた村人の歩く速さ（ふつうの何倍か）
  size: { big: 12, mid: 7, small: 3 }, // 大・中・小の 1 時間に減る量（表にない仕事はこの大きさで数える）
  cost: {
    // 大：採掘・耕す・整地
    dig: 12, mine: 12, till: 12, level: 12,
    // 中：鍛冶・建築・木を切る・収穫・動物を追う・運ぶ
    smith: 7, build: 7, chop: 8, stump: 8, harvest: 6, hunt: 8, carry: 5, craft: 4,
    // 小：釣り・水やり・畑の世話・実を集める・動物の世話・見張り・歩く
    fish: 3, water: 3, tend: 3, berry: 3, apple: 3, forage: 3, ranch: 3, guard: 3, walkout: 3, walkhome: 3, help: 3,
  },
  // 仕事の大きさを名前で決める時（例 { "plow": "big" }）。cost に数がない仕事は、この大きさの数で減る
  jobSize: {},
  gain: {
    sleep: { bed: 14, tree: 9, ground: 9 }, // 1 時間寝ると（ベッドはよく戻る）
    eat: 8,    // ご飯 1 回
    rest: 10,  // 休む（家の前で）
    home: 9,   // 家でくつろぐ（疲れて早く帰った時）
    walk: 2, chat: 3, view: 3, pet: 3, // 仕事のあとの軽いこと
    pray: 12,  // 教会のお祈り（教会ができたら使う）
  },
};

// config → 決まり（config.stamina を上から重ねる）
export function staminaCfg(config) {
  const c = (config && config.stamina) || {};
  const D = STAMINA_DEFAULTS;
  return {
    ...D, ...c,
    size: { ...D.size, ...(c.size || {}) },
    cost: { ...D.cost, ...(c.cost || {}) },
    jobSize: { ...D.jobSize, ...(c.jobSize || {}) },
    gain: { ...D.gain, ...(c.gain || {}), sleep: { ...D.gain.sleep, ...((c.gain && c.gain.sleep) || {}) } },
  };
}

// 仕事 1 時間に減る量（表にない仕事は jobSize → なければ「中」）
export function costOf(action, SC) {
  if (!action) return 0;
  if (SC.cost[action] != null) return SC.cost[action];
  return SC.size[SC.jobSize[action] || 'mid'];
}
// 仕事の大きさ：'big' | 'mid' | 'small'
export function sizeOf(action, SC) {
  if (SC.jobSize[action]) return SC.jobSize[action];
  const c = costOf(action, SC);
  return c >= SC.size.big ? 'big' : c > SC.size.small ? 'mid' : 'small';
}
export const isLight = (action, SC) => sizeOf(action, SC) === 'small';
// 1 時間に戻る量（寝るは場所ごと）。戻らない行動は 0
export function gainOf(action, SC, place) {
  if (action === 'sleep') return SC.gain.sleep[place] ?? SC.gain.sleep.ground;
  const g = SC.gain[action];
  return typeof g === 'number' ? g : 0;
}
// 1 時間たったあとのスタミナ（行動の名前から。戻る行動は足し、仕事は引く。0〜max）
export function stepStamina(st, action, SC, place) {
  const g = gainOf(action, SC, place);
  const v = g > 0 ? st + g : st - costOf(action, SC);
  return Math.max(0, Math.min(SC.max, v));
}
export const isTired = (st, SC) => st != null && st < SC.tiredBelow;

// 古いデータ（最大 20 の行動力）を、最大 max の形へ（L.stH のない人だけ）
export function migrate(L, SC, oldMax = 20) {
  if (L.stamina == null) { L.stamina = SC.max; return; }
  if (L.stH == null && L.stamina <= oldMax) L.stamina = Math.round((L.stamina * SC.max) / oldMax * 10) / 10;
}

// ---------- 24 時間ぶんのスタミナを 1 文字ずつ（0〜max を 36 段：0-9a-z） ----------
const STEPS = 35;
export function encodeDay(arr, SC) {
  return arr.map((v) => Math.max(0, Math.min(STEPS, Math.round(((v ?? SC.max) / SC.max) * STEPS))).toString(36)).join('');
}
export function decodeAt(s, h, SC) {
  if (!s || typeof s !== 'string') return null;
  const ch = s[((Math.floor(h) % 24) + 24) % 24];
  if (!ch) return null;
  return Math.round((parseInt(ch, 36) / STEPS) * SC.max);
}
// 村人 L の、その時刻のスタミナ（L.stH がなければ 1 日の終わりの値）
export function staminaAt(L, h, SC) {
  const v = decodeAt(L && L.stH, h, SC);
  if (v != null) return v;
  return L && L.stamina != null ? Math.round(L.stamina) : null;
}
export const tiredAt = (L, h, SC) => isTired(staminaAt(L, h, SC), SC);
// 画面の言葉
export function staminaWord(v, SC) {
  if (v == null) return '';
  if (v <= SC.restBelow) return 'へとへと';
  if (v < SC.tiredBelow) return '疲れぎみ';
  if (v >= SC.max * 0.8) return '元気いっぱい';
  return 'ふつう';
}

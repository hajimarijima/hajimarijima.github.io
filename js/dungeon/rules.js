// ダンジョン（テスト中・?test=1 の時だけ）：遊びの決まり。DOM を使わない（tests/dungeon_tests.js からも読む）。
//   1 回の挑戦：一本道を 9 マス進んで、最後にボス。マスの種類は決まった番（STEPS）：戦闘・宝箱・休憩・強敵。
//   仲間は はじまり島の役職（job_test.html の JOBS と同じ名前・色・スキン・能力・特性・技）。敵は洞窟のモンスター。
//   戦闘はオートバトル：速い順に動き、技の枠（2 つ）に入れた技を待ち時間ごとに使う。ほかは通常攻撃。会心は大きなダメージ。
//   勝つと 3 択の報酬：新しい仲間を選ぶ（4 体まで）か、仲間 1 体を強化する（Lv・技の★・新しい技）。戦闘に出るのは 3 体。
//   遊びは端末の中だけ（js/dungeon/app.js が localStorage に残す）。受け口・data/ は使わない。
// アイコンの名前：js/icons.js にある名前はそのまま（Lucide）、'cx:' は assets/dungeon/*.png（線の絵）、'px:' は js/dungeon/pix.js（ドット絵）。

import { JOB } from '../jobs/data.js';
import { NEW_SKILLS, FOE_SKILLS, TREE } from './skills20.js'; // 役職ごとの技 20 種類・大ボスとレイドのボスの技

export const TEAM_MAX = 4;   // 仲間の枠
export const FIELD_MAX = 4;  // 1 回の戦闘に出る数（4 対 4）
export const SLOTS = 2;      // 技の枠（通常攻撃のほかに戦闘で使う技）
export const FLOORS = 9;     // ボスの前のマスの数
export const DOJO_ACTS = 24; // 修行（道場）：仲間が合わせてこの回数動いたら稽古おわり
export const MAX_ROUNDS = 40; // 1 人あたり動ける回数の上限（ゲージ式なので、みんなの数 × これで打ち切る）
export const GAUGE = 100; // ゲージのいっぱい
// 一本道のマス（0〜8）とボス（9）。5 戦目のあとに休憩、8 マス目は強敵、ボスの前に宝箱
export const STEPS = ['battle', 'battle', 'battle', 'battle', 'battle', 'rest', 'battle', 'elite', 'treasure', 'boss'];

// ---------- 乱数（種から毎回同じ結果） ----------
function hashSeed(x) { const s = String(x); let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return h >>> 0; }
export function makeRng(seed) {
  let s = hashSeed(seed);
  const r = () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  r.int = (n) => Math.floor(r() * n);
  r.pick = (a) => a[Math.floor(r() * a.length)];
  return r;
}

// ---------- 役わり（カードの色の札） ----------
export const ROLES = {
  tank: { name: '盾', color: '#4f8fe0' },
  dps: { name: '火力', color: '#e0563a' },
  heal: { name: '回復', color: '#46b86a' },
  debuff: { name: '弱体', color: '#9a5ad8' },
};

// ---------- 状態（バッジ） ----------
export const STATUS = {
  guard: { name: '守り', icon: 'lc:shield', desc: '受けるダメージが 40% へる', good: true },
  power: { name: '攻撃アップ', icon: 'lc:sword', desc: '攻撃が 1.3 倍', good: true },
  haste: { name: '速さアップ', icon: 'lc:wind', desc: '速さが 1.4 倍', good: true },
  taunt: { name: '挑発', icon: 'lc:megaphone', desc: '敵の攻撃を引きつける', good: true },
  cover: { name: 'かばう', icon: 'lc:shield-plus', desc: '受ける攻撃を騎士が代わりに受ける', good: true },
  poison: { name: '毒', icon: 'lc:droplet', desc: '自分の番のはじめにダメージ', good: false },
  atkdown: { name: '攻撃ダウン', icon: 'lc:trending-down', desc: '攻撃が 0.7 倍', good: false },
  defdown: { name: '防御ダウン', icon: 'lc:shield-off', desc: '受けるダメージが 1.35 倍', good: false },
  slow: { name: '鈍足', icon: 'lc:snail', desc: '速さが 0.6 倍', good: false },
  stun: { name: '気絶', icon: 'lc:star', desc: '次の番は動けない', good: false },
  pet: { name: '呼び出し', icon: 'lc:sparkles', desc: '自分の番に、呼んだ仲間も攻撃する', good: true },
};

// ---------- 技 ----------
// 仲間の技の名前と説明（d）は job_test.html のまま。icon は 'lc:形#色'（js/dungeon/lic.js の線の絵に色をつける。火＝橙赤・雷＝黄・氷＝水色・回復＝緑・光＝金・呪い＝紫・物理＝役職の色）。k：'物'（物攻で打つ・物防で受ける）か '魔'（魔攻・魔防）
// target：one（敵 1 体）・weak（いちばん弱った敵）・strong（いちばん HP の多い敵＝ボス）・all（敵ぜんぶ）・self・ally（いちばん弱った仲間）・other（自分の外でいちばん弱った仲間）・allies（仲間ぜんぶ）
// pow：攻撃の何倍のダメージ（回復は heal）。hits：何回当てるか。crit：会心の出やすさを足す。cd：使ったあと何ターン待つか（0 は通常攻撃）
// st：[状態, ターン, 確率]。★3 から状態のターンが 1 のびる
export const SKILLS = {
  // 剣士
  atk_sword: { name: '斬りつけ', icon: 'lc:sword#ff8a73', d: '通常攻撃', k: '物', target: 'one', pow: 1.0, cd: 0 },
  spin: { name: '回転斬り', icon: 'lc:rotate-cw#ff8a73', d: 'まわりを全部斬る', k: '物', target: 'all', pow: 0.7, cd: 3 },
  guard: { name: '鉄壁のかまえ', icon: 'lc:shield#ff8a73', d: '仲間のダメージ減', target: 'allies', cd: 4, st: [['guard', 2]] },
  dash: { name: '突進斬り', icon: 'lc:chevrons-right#ff8a73', d: '走って斬り上げ', k: '物', target: 'one', pow: 1.6, cd: 2 },
  quake: { name: '大地割り', icon: 'lc:hammer#ff8a73', d: '跳んで地面を割る', k: '物', target: 'all', pow: 1.0, cd: 4 },
  // 騎士
  atk_knight: { name: '剣でつく', icon: 'lc:sword#7cb8ff', d: '通常攻撃', k: '物', target: 'one', pow: 0.9, cd: 0 },
  cover: { name: 'かばう', icon: 'lc:shield-plus#7cb8ff', d: '仲間の攻撃を受ける', target: 'other', cd: 3, st: [['cover', 2]] },
  taunt: { name: '挑発', icon: 'lc:megaphone#7cb8ff', d: 'ボスの攻撃を集める', target: 'self', cd: 3, st: [['taunt', 2], ['guard', 2]] },
  bash: { name: '盾打ち', icon: 'lc:shield#7cb8ff', d: '殴って気絶させる', k: '物', target: 'one', pow: 0.9, cd: 3, st: [['stun', 1, 0.5]] },
  holyblade: { name: '聖剣', icon: 'lc:sword#ffcf5a', d: '光の剣で斬る', k: '魔', target: 'strong', pow: 1.7, cd: 4 },
  // 魔法使い
  atk_mage: { name: '魔法の矢', icon: 'lc:wand#b49cff', d: '通常攻撃', k: '魔', target: 'one', pow: 1.0, cd: 0 },
  fire: { name: 'ファイアボール', icon: 'lc:flame#ff7040', d: '当たると大爆発', k: '魔', target: 'one', pow: 1.6, cd: 2 },
  thunder: { name: 'いかずち', icon: 'lc:zap#ffd84a', d: '雷が3回落ちる', k: '魔', target: 'strong', pow: 0.65, hits: 3, cd: 3 },
  ice: { name: '氷の槍', icon: 'lc:snowflake#8fd8ff', d: '凍らせて足止め', k: '魔', target: 'all', pow: 0.6, cd: 3, st: [['slow', 2]] },
  meteor: { name: 'メテオ', icon: 'lc:meteor#ff7040', d: '隕石を落とす', k: '魔', target: 'all', pow: 1.3, cd: 5 },
  // 弓使い
  atk_bow: { name: '矢を撃つ', icon: 'lc:arrow-up-right#8be08f', d: '通常攻撃', k: '物', target: 'one', pow: 0.85, cd: 0 },
  triple: { name: '三連射', icon: 'lc:triple#8be08f', d: '3本つづけて撃つ', k: '物', target: 'one', pow: 0.5, hits: 3, cd: 2 },
  rain: { name: '矢の雨', icon: 'lc:cloud-rain#8be08f', d: '空から矢がふる', k: '物', target: 'all', pow: 0.6, cd: 3 },
  pierce: { name: '貫く矢', icon: 'lc:crosshair#8be08f', d: 'ためて強い一撃', k: '物', target: 'weak', pow: 1.8, crit: 0.25, cd: 3 },
  leap: { name: '跳び撃ち', icon: 'lc:arrow-big-up#8be08f', d: '宙返りして撃つ', k: '物', target: 'one', pow: 1.3, crit: 0.15, cd: 2 },
  // 僧侶
  atk_cleric: { name: '光の粒', icon: 'lc:sun#ffcf5a', d: '通常攻撃', k: '魔', target: 'one', pow: 0.8, cd: 0 },
  heal: { name: 'ヒール', icon: 'lc:heart#7be08a', d: '弱った仲間を回復', k: '魔', target: 'ally', heal: 2.4, cd: 2 },
  bless: { name: '祝福', icon: 'lc:sparkles#ffcf5a', d: 'みんなの攻撃↑', target: 'allies', cd: 4, st: [['power', 2]] },
  allheal: { name: '癒しの雨', icon: 'lc:cloud-rain#7be08a', d: 'みんなを回復', k: '魔', target: 'allies', heal: 1.0, cd: 4 },
  holy: { name: '聖なる十字', icon: 'lc:cross#ffcf5a', d: '光の十字で攻撃', k: '魔', target: 'strong', pow: 1.5, cd: 3 },
  // 呪術師
  atk_hex: { name: '呪いの粒', icon: 'lc:skull#c08aff', d: '通常攻撃', k: '魔', target: 'one', pow: 0.9, cd: 0 },
  cslow: { name: '鈍足の呪い', icon: 'lc:snail#c08aff', d: '敵の攻撃を遅く', k: '魔', target: 'strong', pow: 0.3, cd: 2, st: [['slow', 2]] },
  cweak: { name: '弱化の呪い', icon: 'lc:trending-down#c08aff', d: '敵の攻撃力↓', k: '魔', target: 'strong', pow: 0.3, cd: 3, st: [['atkdown', 2]] },
  cbreak: { name: '鎧くだき', icon: 'lc:shield-off#c08aff', d: '敵の防御↓', k: '魔', target: 'strong', pow: 0.5, cd: 3, st: [['defdown', 3]] },
  bind: { name: '金縛り', icon: 'lc:lock#c08aff', d: '敵を止める', k: '魔', target: 'strong', pow: 0.2, cd: 4, st: [['stun', 1]] },
  // 敵の技
  kamitsuki: { name: 'かみつき', icon: 'lc:claw#d4d8e4', d: '敵 1 体にかみつく', target: 'one', pow: 1.0, cd: 0 },
  tsukami: { name: 'つかみかかり', icon: 'lc:claw#d4d8e4', d: '強くつかみかかる', target: 'one', pow: 1.5, cd: 3 },
  hone: { name: '骨の矢', icon: 'lc:arrow-up-right#d4d8e4', d: '敵 1 体を射る', target: 'one', pow: 1.0, cd: 0 },
  nerai: { name: 'ねらい撃ち', icon: 'lc:crosshair#d4d8e4', d: '弱った敵を強く射る', target: 'weak', pow: 1.7, cd: 3 },
  dokuga: { name: '毒のきば', icon: 'lc:droplet#86e85a', d: 'かみついて毒にする', target: 'one', pow: 0.7, cd: 0, st: [['poison', 3]] },
  ito: { name: 'クモの糸', icon: 'lc:web#d4d8e4', d: '糸でしばって気絶させる', target: 'one', pow: 0.3, cd: 3, st: [['stun', 1]] },
  doro: { name: 'どろ投げ', icon: 'lc:droplet#d0a070', d: 'どろのかたまりを投げる', target: 'one', pow: 1.0, cd: 0 },
  jinari: { name: '地ならし', icon: 'lc:hammer#d0a070', d: '敵ぜんぶに地ならし', target: 'all', pow: 0.8, cd: 3 },
  taiho: { name: 'どろ大砲', icon: 'lc:meteor#d0a070', d: 'どろの玉を打ちこむ', target: 'one', pow: 1.9, cd: 4 },
  hikkaki: { name: 'ひっかき', icon: 'lc:claw#d4d8e4', d: '敵 1 体をひっかく', target: 'one', pow: 1.0, cd: 0 },
  tooboe: { name: '遠ぼえ', icon: 'lc:moon#c8b0ff', d: '力と速さが上がる', target: 'self', cd: 3, st: [['power', 2], ['haste', 2]] },
  hoshi: { name: 'ほうし', icon: 'lc:sparkles#c08aff', d: '敵ぜんぶを毒にする', target: 'all', pow: 0.35, cd: 2, st: [['poison', 2]] },
  summon: { name: '手下よび', icon: 'lc:skull#c8b0ff', d: '魔法陣から手下を呼ぶ（同時に 2 体まで）', target: 'self', cd: 0 },
  donguri: { name: 'ずつき', icon: 'lc:chevrons-right#d4d8e4', d: '頭からぶつかる', target: 'one', pow: 0.9, cd: 0 },
};
Object.assign(SKILLS, NEW_SKILLS, FOE_SKILLS);

// ---------- 仲間（はじまり島の役職）と敵（洞窟のモンスター） ----------
// name・col・skin・job（役わりの言葉）・st（能力）・pas（特性）は job_test.html の JOBS と同じ。
// role：ROLES のキー（カードの札）。pasIcon：特性の色つきアイコン（js/dungeon/lic.js）。icon：役職の小さなアイコン（js/dungeon/pix.js）。atk：通常攻撃。skills：4 つの技（はじめに覚えているのは最初の 2 つ）
// look：見た目（js/dungeon/gear.js が raid_gear.js と同じ鎧・武器・盾を着せる）
// name・col・job（役わりの言葉）・st（能力。MP はない）・pas（特性）は js/jobs/data.js（job_test.html・raid_jobs.js と同じ元）
const J = (k) => ({ name: JOB[k].name, col: JOB[k].col, job: JOB[k].role, st: { ...JOB[k].st }, pas: JOB[k].pas.slice() });
export const ALLIES = {
  sword: { ...J('sword'), role: 'dps', icon: 'px:sword',
    pasIcon: 'lc:flame', atk: 'atk_sword', skills: ['dash', 'spin', 'guard', 'quake'], look: { kind: 'villager', skin: 12, gear: 'sword' } },
  knight: { ...J('knight'), role: 'tank', icon: 'px:shield',
    pasIcon: 'lc:shield', atk: 'atk_knight', skills: ['bash', 'taunt', 'cover', 'holyblade'], look: { kind: 'villager', skin: 21, gear: 'knight' } },
  mage: { ...J('mage'), role: 'dps', icon: 'px:staff',
    pasIcon: 'lc:sparkles', atk: 'atk_mage', skills: ['fire', 'ice', 'thunder', 'meteor'], look: { kind: 'villager', skin: 33, gear: 'mage' } },
  bow: { ...J('bow'), role: 'dps', icon: 'px:bow',
    pasIcon: 'lc:eye', atk: 'atk_bow', skills: ['triple', 'pierce', 'rain', 'leap'], look: { kind: 'villager', skin: 57, gear: 'bow' } },
  cleric: { ...J('cleric'), role: 'heal', icon: 'px:holy',
    pasIcon: 'lc:sun', atk: 'atk_cleric', skills: ['heal', 'holy', 'bless', 'allheal'], look: { kind: 'villager', skin: 88, gear: 'cleric' } },
  hex: { ...J('hex'), role: 'debuff', icon: 'px:skull',
    pasIcon: 'lc:skull', atk: 'atk_hex', skills: ['cweak', 'cbreak', 'cslow', 'bind'], look: { kind: 'villager', skin: 45, gear: 'hex' } },
};
for (const k of Object.keys(ALLIES)) ALLIES[k].tree = TREE[k]; // 20 の技（はじめの 4 つは skills と同じ。覚える Lv は skills20.js の LV_REQ）
export const STARTERS = ['sword', 'knight', 'mage', 'bow', 'cleric', 'hex'];
// 能力（job_test の数字）を戦闘の大きさへ：HP・物攻・魔攻・速さ。物防・魔防は受けるダメージを減らす（100 で 25%）
// スピード（ゲージのたまる速さ）：いちばん遅い 55 といちばん速い 100 で、同じ戦いの行動回数がおよそ 1：1.8 になる
export const SPEED = { knight: 50, cleric: 60, sword: 70, mage: 65, hex: 80, bow: 100 };
// 1 回の当たり・回復・毒の強さ（ゲージ式で行動の回数が分かれるよう、1 戦を少し長めにする）
export const PACE = { v: 0.65 };
export const baseOf = (key) => { const s = ALLIES[key].st; return { hp: Math.round(30 + s.HP * 0.5), patk: s.物攻 / 6, matk: s.魔攻 / 6, pdef: s.物防, mdef: s.魔防, spd: SPEED[key] }; };
export const CRIT0 = 0.08, CRIT_HAWK = 0.2, CRIT_MUL = 1.8; // 会心：ふだん 8%、弓使い（鷹の目）は +20%、ダメージ 1.8 倍

export const ENEMIES = {
  zombie: { name: 'ゾンビ', hp: 64, atk: 10, spd: 50, skills: ['kamitsuki', 'tsukami'], look: { kind: 'mob', mob: 'zombie' } },
  skeleton: { name: 'スケルトン', hp: 46, atk: 11, spd: 75, skills: ['hone', 'nerai'], look: { kind: 'mob', mob: 'skeleton' } },
  spider: { name: 'クモ', hp: 42, atk: 8, spd: 90, skills: ['dokuga', 'ito'], look: { kind: 'mob', mob: 'spider' } },
  shroom: { name: 'おばけキノコ', hp: 70, atk: 9, spd: 60, skills: ['donguri', 'hoshi'], look: { kind: 'foe', foe: 'shroom' } },
  wolf: { name: 'かげオオカミ', hp: 120, atk: 14, spd: 95, skills: ['hikkaki', 'tooboe'], look: { kind: 'foe', foe: 'wolf' }, elite: true },
  mud: { name: 'どろんこ', hp: 170, atk: 14, spd: 50, skills: ['doro', 'jinari'], look: { kind: 'foe', foe: 'mud' }, elite: true },
  boss: { name: '洞窟のぬし', hp: 340, atk: 60, spd: 80, skills: ['doro', 'taiho', 'jinari', 'tooboe'], look: { kind: 'foe', foe: 'mud', big: true }, boss: true },
  // 大ボス（50・75・100 階）とレイドのボス。見た目は js/dungeon/bossmodels.js（look.kind 'boss3'）。どれも手下を呼ぶ（boss）
  b50: { name: '闇の大コウモリ', hp: 300, atk: 58, spd: 95, skills: ['hikkaki', 'kyuuketsu', 'chouonpa', 'kamitsuki'], look: { kind: 'boss3', boss: 'bigbat', big: true }, boss: true },
  b75: { name: '大王スライム', hp: 420, atk: 56, spd: 60, skills: ['sl_spit', 'noshikakari', 'nenneki', 'jinari'], look: { kind: 'boss3', boss: 'kingslime', big: true }, boss: true },
  b100: { name: '深淵のファラオ', hp: 380, atk: 64, spd: 80, skills: ['tsue', 'ph_ray', 'noroi_o', 'sunaarashi'], look: { kind: 'boss3', boss: 'pharaoh', big: true }, boss: true },
  r_fiend: { name: '業火の巨人', hp: 400, atk: 62, spd: 70, skills: ['kobushi', 'kaen', 'jinari', 'ot_roar'], look: { kind: 'boss3', boss: 'fiend', big: true }, boss: true, raid: true },
  r_yeti: { name: '氷獄の雪鬼', hp: 420, atk: 60, spd: 65, skills: ['kobushi', 'hyouga', 'tsukami', 'jinari'], look: { kind: 'boss3', boss: 'yeti', big: true }, boss: true, raid: true },
  r_snake: { name: '毒沼の大蛇', hp: 380, atk: 58, spd: 85, skills: ['kamitsuki', 'dokuga2', 'dokumist', 'shime'], look: { kind: 'boss3', boss: 'snake', big: true }, boss: true, raid: true },
  r_eye: { name: '七色の魔眼', hp: 360, atk: 66, spd: 90, skills: ['ey_glare', 'ey_blink', 'ey_stop', 'ey_prism'], look: { kind: 'boss3', boss: 'eye', big: true }, boss: true, raid: true },
  eyelet: { name: '目玉の分身', hp: 50, atk: 11, spd: 85, skills: ['ey_glare'], look: { kind: 'boss3', boss: 'eyelet' } }, // 魔眼が呼ぶ手下
  r_angel: { name: '天翼の守護者', hp: 360, atk: 62, spd: 85, skills: ['an_lance', 'an_wind', 'an_judge', 'an_shield'], look: { kind: 'boss3', boss: 'angel', big: true }, boss: true, raid: true },
  lightling: { name: '光の使い', hp: 60, atk: 10, spd: 70, skills: ['an_lance'], look: { kind: 'boss3', boss: 'angelet' } }, // 天使が呼ぶ手下
  kakashi: { name: '稽古のかかし', hp: 2400, atk: 8, spd: 40, skills: ['kk_hit'], look: { kind: 'boss3', boss: 'kakashi' }, dojo: true }, // 修行（道場）の的。倒しきれない固さで、少しだけはね返す
};

// ---------- マスの種類 ----------
export const NODE = {
  battle: { name: '戦闘', icon: 'swords' },
  elite: { name: '強敵', icon: 'cx:skull' },
  treasure: { name: '宝箱', icon: 'gift' },
  rest: { name: '休憩', icon: 'tent' },
  boss: { name: 'ボス', icon: 'crown' },
};
// 今いるマス（{ row, type }）。row は 0〜8、ボスは 9
export function stepOf(run) { const row = Math.max(0, Math.min(FLOORS, run.step | 0)); return { row, type: STEPS[row] }; }

// ---------- 強さ ----------
export const lvMul = (lv) => 1 + 0.12 * (Math.max(1, lv) - 1);
export function maxHpOf(m) { return Math.round(baseOf(m.key).hp * lvMul(m.lv)); }
export const SKILL_MAX = 4; // 技の★
export const skillLv = (m, sk) => 1 + ((m.up && m.up[sk]) || 0);
export const skillMul = (lv) => 1 + 0.25 * (lv - 1);
export const stTurns = (turns, lv) => turns + (lv >= 3 ? 1 : 0);
// 技の説明の数字（強化で上がる）。f は makeFighter の形（物攻・魔攻を技に合わせて使う）か数字。何回も当てる技は 1 回分
export function skillNum(sk, lv, f) {
  const S = SKILLS[sk], a = typeof f === 'number' ? f : S.k === '魔' ? f.matk : f.patk;
  if (S.heal) return Math.round(a * S.heal * skillMul(lv));
  if (S.pow) return Math.round(a * S.pow * skillMul(lv));
  return 0;
}
// 戦闘で使う技：通常攻撃＋枠の技（覚えた順に枠へ）
export const eqOf = (m) => (m.eq || []).filter((k) => (ALLIES[m.key].tree || ALLIES[m.key].skills).includes(k)).slice(0, SLOTS);

// 敵の組み合わせ：row（0〜9）と種類から
export function encounter(row, type, seed) {
  const R = makeRng('enc:' + seed + ':' + row);
  const lv = 1 + row;
  const weak = row < 3 ? ['zombie', 'skeleton', 'spider'] : ['zombie', 'skeleton', 'spider', 'shroom'];
  if (type === 'boss') return [{ key: 'boss', lv }, { key: R.pick(weak), lv: lv - 3, reserve: true }, { key: R.pick(weak), lv: lv - 3, reserve: true }]; // ボス戦はぬし 1 体から。手下 2 体は控え（ぬしが呼ぶと出てくる。同時に 2 体まで。少し弱い）
  if (type === 'elite') return [{ key: R.pick(weak), lv }, { key: R.pick(['wolf', 'mud']), lv }, { key: R.pick(weak), lv }, { key: R.pick(weak), lv }];
  const n = row < 2 ? 1 : row < 3 ? 2 : row < 4 ? 3 : 4; // 最初は 1 体（仲間も 1 体から）。5 マス目から 4 体（4 対 4）
  return Array.from({ length: n }, () => ({ key: R.pick(weak), lv }));
}

// 戦闘に出る形にする（side：'a' 仲間・'e' 敵）
export function makeFighter(src, side, i) {
  if (side === 'a') {
    const D = ALLIES[src.key], B = baseOf(src.key), mul = lvMul(src.lv), maxHp = maxHpOf(src);
    const list = [D.atk, ...eqOf(src)];
    return {
      id: side + i, side, key: src.key, uid: src.uid || null, name: D.name, lv: src.lv,
      maxHp, hp: Math.max(0, Math.min(maxHp, src.hp == null ? maxHp : src.hp)),
      patk: B.patk * mul, matk: B.matk * mul, atk: Math.max(B.patk, B.matk) * mul, pdef: B.pdef, mdef: B.mdef, spd: B.spd,
      skills: list.map((k) => ({ k, lv: skillLv(src, k), cd: SKILLS[k].cd, left: Math.ceil(SKILLS[k].cd / 2) })),
      st: {}, mana: 0, stats: { dealt: 0, blocked: 0, healed: 0, taken: 0 },
    };
  }
  const D = ENEMIES[src.key], mul = 1 + 0.08 * (src.lv - 1), atk = D.atk * mul;
  return {
    id: side + i, side, key: src.key, uid: null, name: D.name, lv: src.lv, reserve: !!src.reserve, off: !!src.reserve, // off：まだ呼ばれていない控え（いない人と同じ）
    maxHp: Math.round(D.hp * mul), hp: Math.round(D.hp * mul), patk: atk, matk: atk, atk, pdef: 0, mdef: 0, spd: D.spd,
    skills: D.skills.map((k) => ({ k, lv: 1, cd: SKILLS[k].cd, left: Math.ceil(SKILLS[k].cd / 2) })),
    st: {}, mana: 0, stats: { dealt: 0, blocked: 0, healed: 0, taken: 0 },
  };
}

// ---------- オートバトル ----------
// allies・enemies：makeFighter の形。返す：{ win, events, fighters }。events は画面で順に見せる
//   hit：{ u, v, dmg, k（'物'・'魔'）, crit, blocked, hp, n }。会心は CRIT_MUL 倍
// 属性（5 つ）：火→風→水→火 の順に強い・光と闇はおたがいに強い。有利 ×1.3・不利 ×0.8。
//   プレイヤーは着ている武器で決まる（kit.js FBOSS の el）・敵は戦いごとにランダム（floors.js fighters）。無い時は ×1
export const ELEM = { fire: { n: '火', c: '#f0602a' }, water: { n: '水', c: '#2f86e8' }, wind: { n: '風', c: '#2fb86a' }, light: { n: '光', c: '#e8b820' }, dark: { n: '闇', c: '#8a4ae0' } };
export const ELEM_KEYS = Object.keys(ELEM);
const ELEM_BEAT = { fire: 'wind', wind: 'water', water: 'fire', light: 'dark', dark: 'light' };
export const ELEM_UP = 1.3, ELEM_DN = 0.8;
export function elemMul(a, d) { if (!a || !d || !ELEM[a] || !ELEM[d]) return 1; if (ELEM_BEAT[a] === d) return ELEM_UP; if (ELEM_BEAT[d] === a) return ELEM_DN; return 1; }
// 属性の小さな印（字 1 つ・上が明るく下が暗い立体の角丸）。名前の横・装備の画面で使う
export function elemIcon(k, s = 14) {
  const E = ELEM[k]; if (!E) return '';
  return `<i class="dg-el" title="${E.n}" style="display:inline-grid;place-items:center;flex:none;width:${s}px;height:${s}px;margin:0 2px;border-radius:4px;border:1px solid #1a1020;background:linear-gradient(160deg,#fff8 0,${E.c} 45%,${E.c} 70%,#0006 140%);box-shadow:inset 1px 1px 0 #fff8,0 1px 0 #1a1020;color:#fff;font:900 ${Math.max(8, s - 4)}px/1 sans-serif;font-style:normal;text-shadow:0 1px 0 #0009;vertical-align:-2px">${E.n}</i>`;
}
export function simulate(allies, enemies, { seed = 1 } = {}) {
  const g = fight(allies, enemies, { seed });
  let r = g.next();
  while (!r.done) r = g.next(null); // オート：どの番も自分で選ばない
  return r.value;
}
// 1 番ずつ進む戦闘（手動の時に使う）。仲間の番の前に { need: 'pick', u, skills, events } を返して止まる。
//   next(null) ならオートと同じ選び方（乱数の使い方も同じなので、オートの記録は simulate と同じ）。
//   next({ k, v }) なら技 k を使う（v は狙う相手の id。選べない技・相手の時はオートの選び方にもどす）
export const pickTargets = (S) => (S.target === 'ally' || S.target === 'other' ? 'mate' : S.target === 'self' || S.target === 'allies' || S.target === 'all' || S.target === 'dead' ? null : 'foe');
export function* fight(allies, enemies, { seed = 1 } = {}) {
  const R = makeRng('battle:' + seed);
  const F = [...allies, ...enemies];
  const ev = [];
  const alive = (side) => F.filter((f) => f.side === side && f.hp > 0 && !f.off);
  const foes = (f) => alive(f.side === 'a' ? 'e' : 'a');
  // 階の恵み（js/dungeon/floors.js が戦いの前に付ける。無ければ何もしない）：spdMul・atkMul（倍）・stack（自分の番ごとに攻撃・防御 +1%、30 まで）・stk（たまった数）
  //   sh（シールド：HP の前に減る）・buffHeal（よい状態を受けるたびに HP の割合を回復）・critAdd・critMul・poisonMul・endure（1 回だけ HP 1 で耐える）
  const effSpd = (f) => f.spd * (f.st.haste ? 1.4 : 1) * (f.st.slow ? 0.6 : 1) * (f.spdMul || 1);
  // 攻撃の強さ：物攻か魔攻・攻撃アップ・攻撃ダウン・特性（剣士の不屈・魔法使いの魔力の泉）
  const effAtk = (f, S) => {
    let a = S.k === '魔' ? f.matk : f.patk;
    a *= (f.st.power ? 1.3 : 1) * (f.st.atkdown ? 0.7 : 1) * (f.atkMul || 1) * (1 + 0.01 * (f.stk || 0));
    if (f.lowAtk && f.hp < f.maxHp * 0.5) a *= 1 + f.lowAtk; // 背水の紋章：HP が半分より下
    if (f.side === 'a' && f.key === 'sword') a *= 1 + 0.5 * (1 - f.hp / f.maxHp);
    if (f.side === 'a' && f.key === 'mage' && S.k === '魔') a *= 1 + 0.06 * f.mana;
    return a;
  };
  const bad = (v) => Object.keys(v.st).some((k) => STATUS[k] && !STATUS[k].good);
  const give = (who, v, k, turns, by) => {
    if (v.hp <= 0) return;
    const old = v.st[k];
    if (k === 'poison') { const per = Math.max(2, Math.round(by.patk * 0.35 * PACE.v * (by.poisonMul || 1))); v.st[k] = { t: Math.max(turns, old ? old.t : 0), v: Math.max(per, old ? old.v : 0) }; }
    else if (k === 'cover') v.st[k] = { t: turns, by: by.id };
    else v.st[k] = { t: Math.max(turns, old && k !== 'stun' ? old.t : 0) };
    ev.push({ t: 'status', u: who.id, v: v.id, k, turns: v.st[k].t });
    if (v.buffHeal && STATUS[k] && STATUS[k].good) healTo(who, v, Math.max(1, Math.round(v.maxHp * v.buffHeal))); // 恵みの雨
  };
  const hurt = (v, dmg) => {
    if (v.endure && dmg >= v.hp && v.hp > 1) { v.endure = false; dmg = v.hp - 1; ev.push({ t: 'endure', v: v.id }); } // 不屈の心：1 回だけ HP 1 で耐える
    v.hp -= dmg;
    if (v.hp <= 0) {
      v.hp = 0; v.st = {}; ev.push({ t: 'down', v: v.id });
      for (const m of F) if (m.side === v.side && m.hp > 0 && m.mourn && !m.mourned) { m.mourned = true; m.atkMul = (m.atkMul || 1) * (1 + m.mourn); m.spdMul = (m.spdMul || 1) * (1 + m.mourn); } // 弔いの紋章：仲間が倒れたら 1 回だけ
    }
  };
  const healTo = (f, v, h) => { h = Math.min(v.maxHp - v.hp, h); if (h <= 0) return; v.hp += h; f.stats.healed += h; ev.push({ t: 'heal', u: f.id, v: v.id, amt: h, hp: v.hp }); };
  // ゲージ（ATB）：みんなのゲージが 0 から GAUGE へ、スピードに比例してたまる。いっぱいになった人から動く（動いたら 0 へ）
  //   同時なら、ゲージの多い順・スピードの速い順・仲間が先・id の順。'turn' には、その時のみんなのゲージ（g）をのせる（画面のバー用）
  for (const f of F) f.gauge = Math.max(0, Math.min(GAUGE - 1, f.g0 || 0)); // 先手の紋章：はじめのゲージ
  let acts = 0, allyActs = 0;
  const ACT_MAX = MAX_ROUNDS * F.length;
  const dojoLim = enemies.some((e) => ENEMIES[e.key] && ENEMIES[e.key].dojo) ? DOJO_ACTS : 0; // 道場のかかしは倒しきれない。決まった回数で稽古おわり
  while (alive('a').length && alive('e').length && acts < ACT_MAX && !(dojoLim && allyActs >= dojoLim)) {
    const live = F.filter((x) => x.hp > 0 && !x.off);
    const dt = Math.min(...live.map((x) => (GAUGE - x.gauge) / effSpd(x)));
    for (const x of live) x.gauge = Math.min(GAUGE, x.gauge + effSpd(x) * dt);
    const f = live.filter((x) => x.gauge >= GAUGE - 1e-6).sort((x, y) => effSpd(y) - effSpd(x) || (x.side === y.side ? 0 : x.side === 'a' ? -1 : 1) || x.id.localeCompare(y.id))[0];
    f.gauge = GAUGE; acts++; if (f.side === 'a') allyActs++;
    {
      const g = {}; for (const x of live) g[x.id] = Math.round(x.gauge);
      f.gauge = 0;
      ev.push({ t: 'turn', u: f.id, g });
      // 僧侶の特性（やすらぎ）：となりの仲間が少し回復
      if (f.side === 'a' && f.key === 'cleric') for (const m of alive('a')) if (Math.abs(+m.id.slice(1) - +f.id.slice(1)) === 1 && m.hp < m.maxHp) healTo(f, m, Math.max(1, Math.round(m.maxHp * 0.04)));
      if (f.hp > 0 && f.st.poison) { const d = Math.min(f.hp, f.st.poison.v); ev.push({ t: 'tick', v: f.id, k: 'poison', dmg: d, hp: f.hp - d }); hurt(f, d); }
      if (f.hp <= 0) continue;
      if (f.regen && f.hp < f.maxHp) healTo(f, f, Math.max(1, Math.round(f.maxHp * f.regen))); // 紋章・装備：番ごとに少し回復
      if (f.stack) f.stk = Math.min(30, (f.stk || 0) + 1); // 積み上げ：自分の番ごとに攻撃・防御 +1%（その戦いだけ）
      if (f.st.pet && f.petPow) { // 呼び出し：呼んだ仲間（使い魔）が先に 1 回攻撃
        const ts = foes(f); if (ts.length) { const v = ts[Math.floor(R() * ts.length)], d = Math.max(1, Math.round(f.atk * f.petPow * PACE.v * (0.9 + R() * 0.2) * (v.st.defdown ? 1.35 : 1))), hd = Math.min(v.hp, d); f.stats.dealt += hd; v.stats.taken = (v.stats.taken || 0) + hd; ev.push({ t: 'hit', u: f.id, v: v.id, dmg: d, k: '物', crit: false, blocked: 0, hp: Math.max(0, v.hp - d), n: 0, pet: true }); hurt(v, d); }
        if (!alive('e').length || !alive('a').length) break;
      }
      for (const s of f.skills) if (s.left > 0) s.left--;
      if (f.st.stun) { delete f.st.stun; ev.push({ t: 'stunned', u: f.id }); tickSt(f); continue; }
      // ぬしの手下よび：最初の番に 1 体、HP が 70%・40% を切った時に 1 体ずつ（あいている所に）。同時に 2 体まで（倒された所にまた呼ぶ）
      //   前の「最初から手下 2 体」と同じくらいの手ごたえ（同じ仲間で勝つ割合をくらべて決めた）
      if (f.side === 'e' && ENEMIES[f.key] && ENEMIES[f.key].boss) {
        f.bossTurns = (f.bossTurns || 0) + 1;
        const slots = F.filter((x) => x.side === 'e' && x.reserve && (x.off || x.hp <= 0)), p = f.hp / f.maxHp;
        let n = 0;
        if (f.bossTurns === 1) n = 1; else if (!f.sum70 && p < 0.7) { f.sum70 = true; n = 1; } else if (!f.sum40 && p < 0.4) { f.sum40 = true; n = 1; }
        n = Math.min(n, slots.length);
        if (n > 0) {
          ev.push({ t: 'skill', u: f.id, k: 'summon' });
          for (const s of slots.slice(0, n)) { s.off = false; s.hp = s.maxHp; s.st = {}; s.gauge = 0; for (const sk of s.skills) sk.left = Math.ceil(sk.cd / 2); ev.push({ t: 'summon', u: f.id, v: s.id, hp: s.hp }); }
          tickSt(f); continue;
        }
      }
      // 技を選ぶ：待ち時間が終わった枠の技（回復は弱った仲間がいる時だけ・かばうは仲間がいる時だけ）→ なければ通常攻撃
      const mates = alive(f.side), others = mates.filter((m) => m !== f);
      const hurtMate = mates.some((m) => m.hp < m.maxHp * 0.7);
      const downMate = F.some((x) => x.side === f.side && x.hp <= 0 && !x.off);
      const can = (s) => { const S = SKILLS[s.k]; return (!S.heal || hurtMate) && (S.target !== 'other' || others.length > 0) && (S.target !== 'dead' || downMate); };
      const ready = (s) => (s.cd === 0 || s.left === 0) && can(s);
      let pick = null;
      if (f.side === 'a') pick = yield { need: 'pick', u: f.id, skills: f.skills.map((s) => ({ k: s.k, ready: ready(s), left: s.left })), events: ev };
      const chosen = pick && f.skills.find((s) => s.k === pick.k && ready(s));
      const sp = f.skills.filter((s) => s.cd > 0 && s.left === 0 && can(s))[0];
      const use = chosen || sp || f.skills.find((s) => s.cd === 0) || f.skills[0];
      const S = SKILLS[use.k];
      if (use.cd > 0) use.left = use.cd + 1;
      ev.push({ t: 'skill', u: f.id, k: use.k });
      const opp = foes(f);
      // 手動で狙った相手（挑発している敵がいる時は、その敵だけ選べる）
      const tn0 = opp.filter((o) => o.st.taunt);
      const want = chosen && pick.v != null ? F.find((x) => x.id === pick.v && x.hp > 0) : null;
      const okFoe = want && want.side !== f.side && (!tn0.length || tn0.includes(want));
      const okMate = want && want.side === f.side && (S.target === 'ally' || (S.target === 'other' && want !== f));
      let targets = [];
      if (okFoe && pickTargets(S) === 'foe') targets = [want];
      else if (okMate && pickTargets(S) === 'mate') targets = [want];
      else if (S.target === 'self') targets = [f];
      else if (S.target === 'allies') targets = mates;
      else if (S.target === 'dead') targets = F.filter((x) => x.side === f.side && x.hp <= 0 && !x.off).slice(0, 1);
      else if (S.target === 'ally') targets = [mates.slice().sort((x, y) => x.hp / x.maxHp - y.hp / y.maxHp)[0]];
      else if (S.target === 'other') targets = others.length ? [others.slice().sort((x, y) => x.hp / x.maxHp - y.hp / y.maxHp)[0]] : [];
      else if (S.target === 'all') targets = opp;
      else if (S.target === 'weak') targets = [opp.slice().sort((x, y) => x.hp - y.hp)[0]];
      else if (S.target === 'strong') targets = [opp.slice().sort((x, y) => y.hp - x.hp)[0]];
      else { const tn = opp.filter((o) => o.st.taunt); targets = [tn.length ? tn[0] : R.pick(opp)]; }
      const mul = skillMul(use.lv), atk = effAtk(f, S), k = S.k || '物';
      const crit = CRIT0 + (f.side === 'a' && f.key === 'bow' ? CRIT_HAWK : 0) + (S.crit || 0) + (f.critAdd || 0);
      let dealt = 0;
      for (let v of targets) {
        if (S.revive) { if (v.hp <= 0) { v.hp = Math.max(1, Math.round(v.maxHp * S.revive)); v.st = {}; v.gauge = 0; ev.push({ t: 'summon', u: f.id, v: v.id, hp: v.hp, revive: true }); } continue; } // 倒れた仲間を起こす（画面は「呼ぶ」と同じく魔法陣から）
        if (S.heal) healTo(f, v, Math.round(atk * S.heal * mul * PACE.v * (f.healMul || 1) * (0.9 + R() * 0.2)));
        else if (S.pow) {
          // かばう：ねらわれた仲間の代わりに騎士が受ける
          let cov = false;
          if (v.st.cover) { const c = F.find((x) => x.id === v.st.cover.by); if (c && c.hp > 0 && c !== v) { ev.push({ t: 'cover', u: c.id, v: v.id }); v = c; cov = true; } }
          for (let h = 0; h < (S.hits || 1) && v.hp > 0; h++) {
            const c = R() < crit;
            const hexed = f.side === 'a' && f.key === 'hex' && bad(v) ? 1.2 : 1; // 呪術師の特性（呪いの心得）
            const isBoss = v.side === 'e' && ENEMIES[v.key] && ENEMIES[v.key].boss, fromBoss = f.side === 'e' && ENEMIES[f.key] && ENEMIES[f.key].boss;
            const extra = (S.exec && v.hp < v.maxHp * 0.35 ? 1 + S.exec : 1) * (isBoss ? 1 + (S.bossx || 0) + (f.bossx || 0) : 1); // とどめ・大ボスへ
            const em = elemMul(f.el, v.el); // 属性の相性
            const raw = Math.max(1, Math.round(atk * S.pow * mul * PACE.v * (0.9 + R() * 0.2) * (c ? CRIT_MUL * (f.critMul || 1) : 1) * (v.st.defdown ? 1.35 : 1) * hexed * extra * em));
            const def = S.pierce ? 0 : (k === '魔' ? v.mdef : v.pdef) / 400; // 鎧通し：防御を無視
            const dmg = Math.max(1, Math.round(raw * (1 - def) * (v.st.guard && !S.pierce ? 0.6 : 1) * (1 - 0.01 * (v.stk || 0)) * (v.defMul || 1) * (fromBoss ? v.bossDef || 1 : 1)));
            // シールド：HP の前に減る（減った分は数字に出す。HP は残りだけ減る）
            const abs = Math.min(v.sh || 0, dmg); if (abs) v.sh -= abs;
            let hd = dmg - abs;
            if (v.endure && hd >= v.hp && v.hp > 1) { v.endure = false; hd = v.hp - 1; ev.push({ t: 'endure', v: v.id }); }
            const real = Math.min(v.hp, hd) + abs;
            f.stats.dealt += real; dealt += real;
            if (dmg < raw) v.stats.blocked += raw - dmg;
            v.stats.blocked += abs;
            v.stats.taken = (v.stats.taken || 0) + Math.max(0, real - abs); if (cov) v.stats.blocked += Math.max(0, real - abs); // 受けたダメージ・かばった分は守りにも
            ev.push({ t: 'hit', u: f.id, v: v.id, dmg, k, crit: c, blocked: raw - dmg, hp: Math.max(0, v.hp - hd), n: h, ...(abs || v.sh ? { sh: Math.round(v.sh || 0), abs } : {}), ...(em !== 1 ? { el: em > 1 ? 1 : -1 } : {}) });
            hurt(v, hd);
            if (v.hitStack && v.hp > 0 && (v.hs = (v.hs || 0) + 1) >= 3) { v.hs = 0; v.sh = Math.min(v.maxHp, (v.sh || 0) + Math.round(v.maxHp * v.hitStack)); ev.push({ t: 'shield', u: v.id, v: v.id, sh: v.sh }); } // 不動の紋章：3 回受けるとシールド
          }
        }
        if (S.shield && v.hp > 0) { v.sh = Math.min(v.maxHp, (v.sh || 0) + Math.round(v.maxHp * S.shield * (1 + 0.15 * (use.lv - 1)))); ev.push({ t: 'shield', u: f.id, v: v.id, sh: v.sh }); }
        if (S.cleanse && v.hp > 0) { let n = 0; for (const s of Object.keys(v.st)) if (STATUS[s] && !STATUS[s].good) { delete v.st[s]; n++; } if (n) ev.push({ t: 'st', u: v.id, st: JSON.parse(JSON.stringify(v.st)) }); }
        if (S.dispel && v.hp > 0) { let n = 0; for (const s of Object.keys(v.st)) if (STATUS[s] && STATUS[s].good) { delete v.st[s]; n++; } if (n) ev.push({ t: 'st', u: v.id, st: JSON.parse(JSON.stringify(v.st)) }); }
        for (const [key, turns, p] of S.st || []) if (v.hp > 0 && (p == null || R() < p)) give(f, v, key, stTurns(turns, use.lv) + (STATUS[key] && !STATUS[key].good ? f.stPlus || 0 : 0), f);
      }
      const suck = (S.drain || 0) + (S.pow ? f.drainAll || 0 : 0); // 吸血：与えたダメージの割合だけ回復
      if (suck && dealt > 0 && f.hp > 0) healTo(f, f, Math.max(1, Math.round(dealt * suck)));
      if (S.pet) f.petPow = S.pet * skillMul(use.lv); // 呼び出し：強さは技の★で上がる
      for (const [key, turns] of S.selfst || []) give(f, f, key, turns, f);
      if (S.gaugeAll) for (const m of alive(f.side)) if (m !== f) m.gauge = Math.min(GAUGE - 1, m.gauge + GAUGE * S.gaugeAll);
      if (f.side === 'a' && f.key === 'mage' && S.k === '魔' && use.cd > 0) f.mana = Math.min(5, f.mana + 1);
      if (S.quick) f.gauge = GAUGE * S.quick; // 早撃ち：すぐ次の番
      tickSt(f);
    }
  }
  // 番の終わり：自分の状態のターンをへらす（画面へは残りを送る）
  function tickSt(f) {
    const had = Object.keys(f.st).length;
    for (const k of Object.keys(f.st)) if (k !== 'stun' && --f.st[k].t <= 0) delete f.st[k];
    if (had) ev.push({ t: 'st', u: f.id, st: JSON.parse(JSON.stringify(f.st)) });
  }
  const win = alive('e').length === 0 && alive('a').length > 0;
  ev.push({ t: 'end', win });
  return { win, events: ev, fighters: F };
}

// ---------- 挑戦（ラン） ----------
export function newRun(seed, starter) {
  const run = { v: 3, seed: String(seed), step: 0, offer: null, phase: 'prebattle', team: [], pick: [], nextUid: 1, wins: 0, done: [] };
  addAlly(run, starter, 1);
  return run;
}
// 仲間を加える：はじめは技を 2 つ覚えて、2 つとも枠に入っている
export function addAlly(run, key, lv) {
  if (run.team.length >= TEAM_MAX || !ALLIES[key]) return null;
  const sk = ALLIES[key].skills;
  const m = { uid: 'u' + run.nextUid++, key, lv, up: {}, known: sk.slice(0, 2), eq: sk.slice(0, 2), hp: null };
  m.hp = maxHpOf(m);
  run.team.push(m);
  if (run.pick.length < FIELD_MAX) run.pick.push(m.uid);
  return m;
}
// 技を枠に入れる（slot：0 か 1）。覚えていない技は入れられない。ほかの枠にある時は入れかえる
export function equip(run, uid, sk, slot) {
  const m = run.team.find((x) => x.uid === uid); if (!m || !m.known.includes(sk) || slot < 0 || slot >= SLOTS) return false;
  const eq = eqOf(m).slice(); const was = eq.indexOf(sk);
  if (was >= 0) eq[was] = eq[slot];
  eq[slot] = sk;
  m.eq = eq.filter(Boolean); return true;
}
export const fieldTeam = (run) => run.pick.map((u) => run.team.find((m) => m.uid === u)).filter(Boolean);
// 出る仲間を入れかえる（3 体まで・倒れている仲間は出せない）
export function togglePick(run, uid) {
  const m = run.team.find((x) => x.uid === uid); if (!m) return false;
  if (run.pick.includes(uid)) { if (run.pick.length > 1) run.pick = run.pick.filter((u) => u !== uid); return true; }
  if (m.hp <= 0 || run.pick.length >= FIELD_MAX) return false;
  run.pick.push(uid); return true;
}
export const avgLv = (run) => Math.max(1, Math.round(run.team.reduce((s, m) => s + m.lv, 0) / Math.max(1, run.team.length)));

// 次のマスへ進む（一本道）。マスの種類で画面が決まる
export function advance(run) {
  if (run.step >= FLOORS) return run;
  run.done = (run.done || []).concat(run.step);
  run.step++; run.offer = null;
  const t = STEPS[run.step];
  run.phase = t === 'rest' ? 'rest' : t === 'treasure' ? 'reward' : 'prebattle';
  return run;
}

// 戦闘の結果を挑戦にもどす：HP を残す・出た仲間は Lv +1・倒れた仲間は 20% で起きる・勝ったら一息
export function applyBattle(run, result) {
  const node = stepOf(run);
  for (const f of result.fighters.filter((x) => x.side === 'a')) {
    const m = run.team.find((x) => x.uid === f.uid); if (!m) continue;
    m.hp = f.hp;
  }
  if (!result.win) { run.phase = 'over'; return run; }
  run.wins++;
  for (const m of run.team) {
    const was = maxHpOf(m);
    if (run.pick.includes(m.uid)) m.lv++;
    const mx = maxHpOf(m);
    if (m.hp <= 0) m.hp = Math.round(mx * 0.2);
    else m.hp = Math.min(mx, m.hp + (mx - was));
    m.hp = Math.min(mx, m.hp + Math.round(mx * 0.2));
  }
  run.phase = node.type === 'boss' ? 'clear' : 'reward';
  return run;
}

// 強化の候補：Lv を上げる（能力が上がる）・技の★を上げる・新しい技を覚える。n：上がる量（強敵・宝箱は 2）
function upsOf(run, n = 1) {
  const c = [];
  for (const m of run.team) {
    c.push({ type: 'lv', uid: m.uid, n: 2 * n });
    for (const k of m.known) if (skillLv(m, k) < SKILL_MAX) c.push({ type: 'up', uid: m.uid, sk: k, n });
    for (const k of ALLIES[m.key].skills) if (!m.known.includes(k)) c.push({ type: 'learn', uid: m.uid, sk: k, n: n - 1 });
  }
  return c;
}
// 報酬の 3 択は 1 種類だけ：「仲間えらび」（新しい仲間 3 体から 1 体）か「強化えらび」（強化 3 つから 1 つ）を、そのたびにくじで決める。
//   まぜない。4 体そろったらいつも強化。強敵と宝箱も強化だけで、上がる量が 2。新しい技はよく出る
export function rewardKind(run, seed) {
  const node = stepOf(run);
  if (node.type === 'elite' || node.type === 'treasure' || run.team.length >= TEAM_MAX) return 'up';
  const R = makeRng('kind:' + seed), p = run.team.length <= 1 ? 0.7 : 0.5; // 1 体だけの間は仲間えらびが少し多め
  return R() < p ? 'ally' : 'up';
}
export function rollReward(run, seed) {
  const R = makeRng('rew:' + seed);
  const node = stepOf(run), big = node.type === 'elite' || node.type === 'treasure';
  const out = [];
  if (rewardKind(run, seed) === 'ally') {
    const pool = Object.keys(ALLIES).filter((k) => !run.team.some((m) => m.key === k));
    while (out.length < 3 && pool.length) out.push({ type: 'ally', key: pool.splice(R.int(pool.length), 1)[0], lv: avgLv(run) });
    return out;
  }
  const u = upsOf(run, big ? 2 : 1);
  const learn = u.filter((o) => o.type === 'learn');
  if (learn.length && out.length < 3) { const c = learn[R.int(learn.length)]; out.push(c); u.splice(u.indexOf(c), 1); }
  // 同じ仲間ばかりにならないように、まだ出ていない仲間の候補を先に
  while (out.length < 3 && u.length) {
    const fresh = u.filter((o) => !out.some((x) => x.uid === o.uid));
    const from = fresh.length ? fresh : u;
    const c = from[R.int(from.length)]; out.push(c); u.splice(u.indexOf(c), 1);
  }
  return out;
}
// 報酬を受けとる。新しい技（learn）は、枠が空いていれば入れる。slot（0・1）を渡すとその枠の技と入れかえる（-1 は控えに置く）
export function takeReward(run, opt, slot) {
  if (!opt) return run;
  const m = opt.uid && run.team.find((x) => x.uid === opt.uid);
  if (opt.type === 'ally') addAlly(run, opt.key, opt.lv || avgLv(run));
  else if (opt.type === 'lv' && m) { const was = maxHpOf(m); m.lv += opt.n || 2; if (m.hp > 0) m.hp += maxHpOf(m) - was; }
  else if (opt.type === 'up' && m) m.up[opt.sk] = Math.min(SKILL_MAX - 1, (m.up[opt.sk] || 0) + (opt.n || 1));
  else if (opt.type === 'learn' && m && !m.known.includes(opt.sk)) {
    m.known.push(opt.sk);
    if (opt.n) m.up[opt.sk] = Math.min(SKILL_MAX - 1, opt.n);
    const eq = eqOf(m);
    if (eq.length < SLOTS) m.eq = eq.concat(opt.sk);
    else if (slot != null && slot >= 0) equip(run, m.uid, opt.sk, slot);
  }
  return run;
}
// 新しい技で、枠がいっぱいの時は入れる枠を選ぶ
export const needSlot = (run, opt) => { if (!opt || opt.type !== 'learn') return false; const m = run.team.find((x) => x.uid === opt.uid); return !!m && eqOf(m).length >= SLOTS; };
// 休憩の「鍛える」：強化だけの 3 択
export function rollUps(run, seed, n = 3) {
  const R = makeRng('ups:' + seed);
  const c = upsOf(run);
  const out = [];
  while (out.length < n && c.length) out.push(c.splice(R.int(c.length), 1)[0]);
  return out;
}
// 休憩：休む（HP 40% 回復・倒れた仲間も起きる）
export function rest(run) {
  for (const m of run.team) { const mx = maxHpOf(m); m.hp = Math.min(mx, Math.max(0, m.hp) + Math.round(mx * 0.4)); }
  return run;
}
// 出る仲間に倒れた仲間がいたら外して、元気な仲間で埋める
export function fixPick(run) {
  run.pick = run.pick.filter((u) => { const m = run.team.find((x) => x.uid === u); return m && m.hp > 0; });
  for (const m of run.team) if (run.pick.length < FIELD_MAX && m.hp > 0 && !run.pick.includes(m.uid)) run.pick.push(m.uid);
  return run.pick.length > 0;
}

// 自分のじゅんび：紋章（1 人 1 つ）と、レイドの装備（魔眼・天翼）。DOM を使わない（tests からも読む）。
//   紋章は「たどり着いた階」（best.top）で手に入る。効果は戦いの前に自分（と仲間）の形に付ける（applyKit）。
//   付ける力（rules.js の fight() が使う）：atkMul・spdMul（倍）・critAdd・critMul・sh（シールド）・endure・stack・poisonMul
//     drainAll（与えたダメージの割合を回復）・healMul（回復の倍）・bossx（大ボスへ＋割合）・defMul（受けるダメージの倍）
//     bossDef（大ボスから受けるダメージの倍）・regen（自分の番ごとに最大 HP の割合を回復）・g0（はじめのゲージ 0〜100）・stPlus（弱体を何ターン長く）
// 紋章は 1 人 1 つだけ（12/12。録画のキャラのパッシブと同じ形：名前・「いつ」・「何が起きる」）。役職ごとに 1 つ付ける
//   when：いつ（短く）・d：何が起きる（1 行）。at：その階までたどり着くと手に入る
export const EMB = {
  blaze: { name: '烈火の紋章', icon: 'flame#ff6a5a', when: 'いつも', d: '攻撃 +12%', at: 0, on: (f) => { f.atkMul = (f.atkMul || 1) * 1.12; } },
  aegis: { name: '守護の紋章', icon: 'shield#7cb8ff', when: '戦いの始め', d: 'HP 30% のシールド', at: 0, on: (f) => { f.sh = (f.sh || 0) + Math.round(f.maxHp * 0.3); } },
  mender: { name: '癒し手の紋章', icon: 'heart#7be08a', when: '回復する時', d: '回復の量 +30%', at: 0, on: (f) => { f.healMul = (f.healMul || 1) * 1.3; } },
  first: { name: '先手の紋章', icon: 'chevrons-right#8fd8ff', when: '戦いの始め', d: 'ゲージ +50 で先に動く', at: 5, on: (f) => { f.g0 = Math.min(90, (f.g0 || 0) + 50); } },
  gale: { name: '疾風の紋章', icon: 'wind#8fd8ff', when: 'いつも', d: '速さ +20%', at: 10, on: (f) => { f.spdMul = (f.spdMul || 1) * 1.2; } },
  venom: { name: '毒牙の紋章', icon: 'droplet#86e85a', when: '毒にした時', d: '毒のダメージ +50%', at: 10, on: (f) => { f.poisonMul = (f.poisonMul || 1) * 1.5; } },
  backwater: { name: '背水の紋章', icon: 'flame#ffb040', when: 'HP が半分より下', d: '攻撃 +35%', at: 15, on: (f) => { f.lowAtk = (f.lowAtk || 0) + 0.35; } },
  vamp: { name: '吸命の紋章', icon: 'heart#ff8aa8', when: '攻撃した時', d: '与えたダメージの 8% 回復', at: 20, on: (f) => { f.drainAll = (f.drainAll || 0) + 0.08; } },
  bulwark: { name: '不動の紋章', icon: 'shield-plus#b49cff', when: '3回受けた時', d: '最大 HP 30% のシールド', at: 20, on: (f) => { f.hitStack = 0.3; } },
  slayer: { name: '王殺しの紋章', icon: 'crosshair#ffcf5a', when: '大ボスに', d: '与えるダメージ +25%', at: 25, on: (f) => { f.bossx = (f.bossx || 0) + 0.25; } },
  stack: { name: '積み上げの紋章', icon: 'arrow-big-up#ffb040', when: '自分の番ごと', d: '攻撃・守り +1%（30 まで）', at: 30, on: (f) => { f.stack = true; } },
  mourn: { name: '弔いの紋章', icon: 'moon#c08aff', when: '仲間が倒れた時', d: '攻撃と速さ +25%', at: 35, on: (f) => { f.mourn = 0.25; } },
  phoenix: { name: '不死の紋章', icon: 'sun#ffb040', when: '倒れそうな時', d: '1 回だけ HP 1 で耐える', at: 40, on: (f) => { f.endure = true; f.regen = (f.regen || 0) + 0.01; } },
  banner: { name: '軍旗の紋章', icon: 'megaphone#ffcf5a', when: '戦いの始め', d: '仲間みんなの攻撃 +8%', at: 50, team: true, on: (f) => { f.atkMul = (f.atkMul || 1) * 1.08; } },
  star: { name: '星詠みの紋章', icon: 'star#ffd84a', when: 'いつも', d: '会心率 +15%・会心 +20%', at: 75, on: (f) => { f.critAdd = (f.critAdd || 0) + 0.15; f.critMul = (f.critMul || 1) * 1.2; } },
  // ---- 大ボスの宝箱からまれに出る（boss：その敵のキー） ----
  e_nushi: { name: '洞窟の主の紋章', icon: 'claw#c87a3a', when: '大ボスに', d: '受けるダメージ -15%', boss: 'boss', on: (f) => { f.bossDef = (f.bossDef || 1) * 0.85; } },
  e_bat: { name: '闇翼の紋章', icon: 'feather#6a4ab0', when: 'いつも', d: '速さ +10%・会心率 +5%', boss: 'b50', on: (f) => { f.spdMul = (f.spdMul || 1) * 1.1; f.critAdd = (f.critAdd || 0) + 0.05; } },
  e_slime: { name: '大王の紋章', icon: 'droplet#4cb85c', when: '戦いの始め', d: 'HP 15% のシールド', boss: 'b75', on: (f) => { f.sh = (f.sh || 0) + Math.round(f.maxHp * 0.15); } },
  e_pharaoh: { name: '黄金の紋章', icon: 'sparkles#e0a020', when: 'いつも', d: '攻撃 +10%・会心 +10%', boss: 'b100', on: (f) => { f.atkMul = (f.atkMul || 1) * 1.1; f.critMul = (f.critMul || 1) * 1.1; } },
  e_eye: { name: '魔眼の紋章', icon: 'eye#9a4ee0', when: '弱体した時', d: '弱体が 1 ターン長い', boss: 'r_eye', on: (f) => { f.stPlus = 1; } },
  e_angel: { name: '天翼の紋章', icon: 'sun#c8a040', when: '自分の番ごと', d: 'HP 2% 回復', boss: 'r_angel', on: (f) => { f.regen = (f.regen || 0) + 0.02; } },
  // ---- 記録の達成（rec：k の数が n 以上。島の記録と、この端末の冒険の記録） ----
  r_fish: { name: '釣り人の紋章', icon: 'heart#3aa0e0', when: '回復する時', d: '回復の量 +12%', rec: { k: 'fished', n: 100, t: '魚を 100 匹釣る' }, on: (f) => { f.healMul = (f.healMul || 1) * 1.12; } },
  r_clear: { name: '踏破の紋章', icon: 'sword#e0a020', when: 'いつも', d: '攻撃 +10%', rec: { k: 'clears', n: 1, t: '100 階まで上りきる' }, on: (f) => { f.atkMul = (f.atkMul || 1) * 1.1; } },
  r_kill: { name: '討伐の紋章', icon: 'skull#e05a48', when: '大ボスに', d: '与えるダメージ +15%', rec: { k: 'bkills', n: 10, t: '大ボスを 10 体倒す' }, on: (f) => { f.bossx = (f.bossx || 0) + 0.15; } },
  r_raid: { name: '連帯の紋章', icon: 'swords#9a4ee0', when: '戦いの始め', d: '仲間みんなの速さ +5%', team: true, rec: { k: 'raid', n: 3, t: 'レイドで 3 体倒す' }, on: (f) => { f.spdMul = (f.spdMul || 1) * 1.05; } },
  // ---- 役職の専用（job の役職だけ・役職 Lv で手に入る） ----
  j_sw1: { name: '剣気の紋章', icon: 'sword#ff6a5a', when: 'いつも', d: '攻撃 +12%', job: 'sword', lv: 10, on: (f) => { f.atkMul = (f.atkMul || 1) * 1.12; } },
  j_sw2: { name: '連撃の紋章', icon: 'zap#ffb040', when: 'いつも', d: '会心率 +10%', job: 'sword', lv: 20, on: (f) => { f.critAdd = (f.critAdd || 0) + 0.1; } },
  j_sw3: { name: '剣聖の紋章', icon: 'flame#ff4030', when: 'HP が半分より下', d: '攻撃 +45%', job: 'sword', lv: 30, on: (f) => { f.lowAtk = (f.lowAtk || 0) + 0.45; } },
  j_kn1: { name: '鉄壁の紋章', icon: 'shield#7cb8ff', when: '戦いの始め', d: 'HP 20% のシールド', job: 'knight', lv: 10, on: (f) => { f.sh = (f.sh || 0) + Math.round(f.maxHp * 0.2); } },
  j_kn2: { name: '守護騎士の紋章', icon: 'shield#4a7ad8', when: '3回受けた時', d: '最大 HP 35% のシールド', job: 'knight', lv: 20, on: (f) => { f.hitStack = 0.35; } },
  j_kn3: { name: '不屈の紋章', icon: 'sun#ffcf5a', when: '倒れそうな時', d: '1 回だけ HP 1 で耐える', job: 'knight', lv: 30, on: (f) => { f.endure = true; } },
  j_mg1: { name: '魔力の紋章', icon: 'wand#b070ff', when: 'いつも', d: '攻撃 +12%', job: 'mage', lv: 10, on: (f) => { f.atkMul = (f.atkMul || 1) * 1.12; } },
  j_mg2: { name: '詠唱の紋章', icon: 'zap#8fd8ff', when: '戦いの始め', d: 'ゲージ +40 で先に動く', job: 'mage', lv: 20, on: (f) => { f.g0 = Math.min(90, (f.g0 || 0) + 40); } },
  j_mg3: { name: '大魔導の紋章', icon: 'meteor#ff8a40', when: 'いつも', d: '会心率 +8%・会心 +25%', job: 'mage', lv: 30, on: (f) => { f.critAdd = (f.critAdd || 0) + 0.08; f.critMul = (f.critMul || 1) * 1.25; } },
  j_bw1: { name: '鷹の目の紋章', icon: 'crosshair#8fd8ff', when: 'いつも', d: '会心率 +12%', job: 'bow', lv: 10, on: (f) => { f.critAdd = (f.critAdd || 0) + 0.12; } },
  j_bw2: { name: '早撃ちの紋章', icon: 'wind#86e8a0', when: 'いつも', d: '速さ +15%', job: 'bow', lv: 20, on: (f) => { f.spdMul = (f.spdMul || 1) * 1.15; } },
  j_bw3: { name: '狩人の紋章', icon: 'triple#ffcf5a', when: '大ボスに', d: '与えるダメージ +20%', job: 'bow', lv: 30, on: (f) => { f.bossx = (f.bossx || 0) + 0.2; } },
  j_cl1: { name: '祈りの紋章', icon: 'cross#e0b840', when: '回復する時', d: '回復の量 +20%', job: 'cleric', lv: 10, on: (f) => { f.healMul = (f.healMul || 1) * 1.2; } },
  j_cl2: { name: '慈愛の紋章', icon: 'heart#ff8aa8', when: '戦いの始め', d: '仲間みんなの回復 +10%', job: 'cleric', lv: 20, team: true, on: (f) => { f.healMul = (f.healMul || 1) * 1.1; } },
  j_cl3: { name: '聖域の紋章', icon: 'sun#f0d060', when: '自分の番ごと', d: 'HP 2% 回復', job: 'cleric', lv: 30, on: (f) => { f.regen = (f.regen || 0) + 0.02; } },
  j_hx1: { name: '呪詛の紋章', icon: 'droplet#86e85a', when: '毒にした時', d: '毒のダメージ +60%', job: 'hex', lv: 10, on: (f) => { f.poisonMul = (f.poisonMul || 1) * 1.6; } },
  j_hx2: { name: '衰弱の紋章', icon: 'web#a080ff', when: '弱体した時', d: '弱体が 1 ターン長い', job: 'hex', lv: 20, on: (f) => { f.stPlus = 1; } },
  j_hx3: { name: '怨念の紋章', icon: 'moon#c08aff', when: '仲間が倒れた時', d: '攻撃と速さ +20%', job: 'hex', lv: 30, on: (f) => { f.mourn = 0.2; } },
};
// 持っているか：at（その階に着いた）・boss（宝箱から出た＝got）・rec（記録の数）・job（その役職の Lv）
//   rand：紋章をランダムで手に入れる形（config.adventure.emblemRandom）。だれでも使える 15 個は、はじめに 3 つ（at が 0）から選んだ 1 つと、宝箱から出た物（got）だけ
export function embHave(k, { top = 0, job = null, lv = 0, got = [], rec = {}, rand = false } = {}) {
  const E = EMB[k]; if (!E) return false;
  if (rand && !E.job && !E.boss && !E.rec) return got.includes(k);
  if (E.job) return E.job === job && lv >= E.lv;
  if (E.boss) return got.includes(k);
  if (E.rec) return (rec[E.rec.k] || 0) >= E.rec.n;
  return (top || 0) >= (E.at || 0);
}
// 使える紋章のキー（役職の専用はその役職だけ）
export const embKeysFor = (job) => Object.keys(EMB).filter((k) => !EMB[k].job || EMB[k].job === job);
// 大ボスの宝箱から出る紋章（敵のキー → 紋章のキー）と出る割合
export const BOSS_EMB = Object.fromEntries(Object.entries(EMB).filter(([, E]) => E.boss).map(([k, E]) => [E.boss, k]));
export const BOSS_EMB_P = 0.12;

export const embOpen = (E, top) => (top || 0) >= E.at;
// ---- ランダムの形（12/13 本人「紋章の手に入れ方もうちょっとランダムに」）：だれでも使える紋章 15 個は、はじめに 3 つ（STARTER）から 1 つ選び、のこり（選ばなかった 2 つも）は強い敵（5 の倍数の階）と大ボスの宝箱から出る ----
//   出る割合：強い敵 elite＋深さ 1 階ごとに eliteUp（eliteMax まで）・大ボスの宝箱 boss（どの階も同じ）
//   出る物：まだ持っていない物から。at が「今の階＋ahead」より深い物は出ない（深い階ほど良い物が出る）。今の階より浅い物は deep 倍出やすい
//   もう持っている物は出ない（全部持っていたら出ない）。同じ挑戦で同じ物は 1 回だけ
export const EMB_RAND = { elite: 0.04, eliteUp: 0.0006, eliteMax: 0.1, boss: 0.3, ahead: 20, deep: 2 };
export const randEmbKeys = Object.keys(EMB).filter((k) => !EMB[k].job && !EMB[k].boss && !EMB[k].rec);
export const STARTER = randEmbKeys.filter((k) => EMB[k].at === 0); // 烈火・守護・癒し手
export function rollRandEmb(R, floor, kind, pool) {
  const C = EMB_RAND, p = kind === 'boss' ? C.boss : Math.min(C.eliteMax, C.elite + C.eliteUp * floor);
  const L = (pool || []).filter((k) => randEmbKeys.includes(k) && EMB[k].at <= floor + C.ahead);
  if (!L.length || R() >= p) return null;
  const w = L.map((k) => (EMB[k].at <= floor ? C.deep : 1)), sum = w.reduce((a, b) => a + b, 0);
  let x = R() * sum; for (let i = 0; i < L.length; i++) { x -= w[i]; if (x < 0) return L[i]; }
  return L[L.length - 1];
}
// 冒険の装備：大ボスの素材の名前と見た目をそのまま生かす（作ると自動で身につく・段は 2 つ）。look は模型に着せる色
// 冒険の装備：大ボスごとに 全部位（武器・頭・胸・足）。素材は大ボスごとに ノーマル・レア・激レア の 3 種類
//   ★1＝ノーマル 3 / ★2＝ノーマル 6・レア 2・秘伝 1 / ★3＝ノーマル 4・レア 3・激レア 1（1 段上の強さ・金の光る枠）
//   深い大ボスほど強い（sc）。同じ部位は 1 つだけ着る（town.dg.forgewear）
export const FBOSS = {
  boss: { pre: 'ぬしの', wpre: 'ぬしの牙', col: ['#c87a3a', '#a85a22', '#ffb050'], mats: ['b_fang', 'b_fang_r', 'b_fang_s'], sc: 1, el: 'fire' },
  b50: { pre: '闇羽の', wpre: '闇羽の', col: ['#6a58b0', '#4a3890', '#b890ff'], mats: ['b_wing', 'b_wing_r', 'b_wing_s'], sc: 1.25, el: 'dark' },
  b75: { pre: 'ねばりの', wpre: 'ねばりの', col: ['#4cb85c', '#2f9a48', '#7af0a0'], mats: ['b_slime', 'b_slime_r', 'b_slime_s'], sc: 1.5, el: 'water' },
  b100: { pre: '金砂の', wpre: '金砂の', col: ['#e0a020', '#c88a10', '#ffe060'], mats: ['b_sand', 'b_sand_r', 'b_sand_s'], sc: 1.75, el: 'light' },
};
export const FPART = { // 部位：名前・印・効く物（1 段の強さ。深さ sc と段 1〜3 をかける）
  w: { part: '武器', noun: '', ic: 'sword', v: 6, d: (x) => `攻撃 +${x}%`, on: (f, x) => { f.atkMul = (f.atkMul || 1) * (1 + x / 100); } },
  h: { part: '頭', noun: 'かんむり', ic: 'sun', v: 4, d: (x) => `会心率 +${x}%`, on: (f, x) => { f.critAdd = (f.critAdd || 0) + x / 100; } },
  c: { part: '胸', noun: 'よろい', ic: 'shield', v: 6, d: (x) => `シールド ${x}%`, on: (f, x) => { f.sh = (f.sh || 0) + Math.round((f.maxHp || 0) * x / 100); } },
  l: { part: '足', noun: 'すねあて', ic: 'chevrons-right', v: 5, d: (x) => `速さ +${x}%`, on: (f, x) => { f.spdMul = (f.spdMul || 1) * (1 + x / 100); } },
};
// 装備の段（1〜3）の呼び名。段を字で見せる所はぜんぶここを通す（★のまま／クラス／+1 などに変える時はここだけ直す）
export const forgeRank = (l) => '★'.repeat(Math.max(1, Math.min(3, l | 0)));
const pv = (P, B, l) => Math.round(P.v * B.sc * l * 10) / 10;
export const FORGE = {};
for (const [bk, B] of Object.entries(FBOSS)) for (const [pk, P] of Object.entries(FPART)) {
  const [n, r, s] = B.mats;
  FORGE[bk + '_' + pk] = {
    boss: bk, p: pk, part: P.part, mat: n, icon: [P.ic, B.col[0].slice(1)], el: pk === 'w' ? B.el : null, // 武器だけ属性（着ると攻撃がその属性に）
    name: (w) => Array(3).fill(pk === 'w' ? B.wpre + w : B.pre + P.noun), // 名前に段の字は足さない（枠の色 銅・銀・金 と forgeRank で見せる）
    d: [1, 2, 3].map((l) => P.d(pv(P, B, l))),
    cost: [{ [n]: 3 }, { [n]: 6, [r]: 2, hiden: 1 }, { [n]: 4, [r]: 3, [s]: 1 }],
    col: (l) => B.col[l >= 3 ? 2 : l >= 2 ? 1 : 0],
    on: (f, l) => P.on(f, pv(P, B, l)),
    look: (l) => { const k = B.col[l >= 3 ? 2 : l >= 2 ? 1 : 0]; return pk === 'h' ? { head: 'gold' + k, crown: 1 } : pk === 'c' ? { body: 'chain' + k } : pk === 'l' ? { legs: 'leather' + k, feet: 'leather' + k } : {}; },
  };
}
// 前の形（fang・wing・slime・sand＝1 部位ずつ）から今の形へ
const OLDF = { fang: 'boss_w', wing: 'b50_c', slime: 'b75_l', sand: 'b100_h' };
export function migrateForge(fg) { let ch = false; for (const [o, n] of Object.entries(OLDF)) if (fg && fg[o] != null) { if ((fg[o] | 0) > (fg[n] | 0)) fg[n] = fg[o] | 0; delete fg[o]; ch = true; } return ch; }
// 着ている分だけ { id: 段 }。部位の指定がない時はその部位でいちばん強い物
export function wornForge(fg, fw) {
  const out = {};
  for (const pk of Object.keys(FPART)) {
    let id = fw && fw[pk]; if (!(id && FORGE[id] && (fg[id] | 0) > 0)) id = Object.keys(FORGE).filter((k) => FORGE[k].p === pk && (fg[k] | 0) > 0).sort((a, b) => FBOSS[FORGE[b].boss].sc * fg[b] - FBOSS[FORGE[a].boss].sc * fg[a])[0];
    if (id) out[id] = Math.min(3, fg[id] | 0);
  }
  return out;
}
// 強化（1→2・2→3）は材料（FORGE の cost）がそろえば必ずできる
export const forgeLook = (fg) => Object.entries(fg || {}).reduce((o, [k, l]) => (FORGE[k] && l > 0 ? Object.assign(o, FORGE[k].look(l)) : o), {});
// おすすめ（役わりごと）：手に入れた中から上の物
const REC_EMB = { dps: ['star', 'slayer', 'backwater', 'blaze'], tank: ['phoenix', 'bulwark', 'aegis'], heal: ['banner', 'mender'], debuff: ['venom', 'gale', 'first'] };
export function recEmb(role, top, has = null) { return (REC_EMB[role] || REC_EMB.dps).find((k) => (has ? has(k) : embOpen(EMB[k], top))) || 'blaze'; }
// 前の形（{ b, s }・セット）からも 1 つを取り出す
export const embKey = (e) => (typeof e === 'string' ? e : e && e.b) || null;

// ---------- レイドの装備（job_test.html の 魔眼セット・天翼の聖装 をそのまま。持ち物は同じ localStorage） ----------
//   town.jt.eye：{ keys, m: { shard, tear, core }, arm: [部位] }・town.jt.angel：{ keys, m: { feather, ring, core }, arm }・town.jt.wear：着ているセット
export const RAIDSET = {
  eye: {
    name: '魔眼セット', key: 'town.jt.eye', keyName: '魔眼の鍵', col: '#9a4ee0',
    mats: { shard: { n: '魔眼のかけら', ic: 'gem', c: '#9a4ee0' }, tear: { n: '七色の涙', ic: 'droplet', c: '#3a8aff' }, core: { n: '魔眼の核', ic: 'eye', c: '#e05a48' } },
    parts: [{ part: 'head', n: 'かんむり', cost: { shard: 6, tear: 1 } }, { part: 'chest', n: 'よろい', cost: { shard: 10, tear: 2, core: 1 } }, { part: 'legs', n: 'すねあて', cost: { shard: 8, tear: 1 } }, { part: 'feet', n: 'くつ', cost: { shard: 5, tear: 1 } }],
    bonus: [[2, '大ボスへのダメージ +10%'], [4, '弱体が 1 ターン長く効く']],
    on: (f, n) => { if (n >= 2) f.bossx = (f.bossx || 0) + 0.1; if (n >= 4) f.stPlus = 1; },
  },
  angel: {
    name: '天翼の聖装', key: 'town.jt.angel', keyName: '天翼の鍵', col: '#c8a040',
    mats: { feather: { n: '天使の羽根', ic: 'feather', c: '#c8a040' }, ring: { n: '光輪のかけら', ic: 'sun', c: '#e0a020' }, core: { n: '天の心核', ic: 'heart', c: '#3aa0e0' } },
    parts: [{ part: 'head', n: '光輪のかんむり', cost: { feather: 6, ring: 1 } }, { part: 'chest', n: '聖衣', cost: { feather: 10, ring: 2, core: 1 } }, { part: 'legs', n: '聖なるすねあて', cost: { feather: 8, ring: 1 } }, { part: 'feet', n: '聖なるくつ', cost: { feather: 5, ring: 1 } }],
    bonus: [[2, '大ボスから受けるダメージ -10%'], [4, '番ごとに HP 3% 回復']],
    on: (f, n) => { if (n >= 2) f.bossDef = (f.bossDef || 1) * 0.9; if (n >= 4) f.regen = (f.regen || 0) + 0.03; },
  },
};
export const KEYP = 0.1; // 大ボスの宝箱から鍵が出る割合（job_test.html と同じ）

// 戦いの前に付ける：me（自分の形）・allies（仲間の形ぜんぶ）・kit（{ emb: 紋章の名前, wear, arm }）
export function applyKit(me, allies, kit) {
  if (!me || !kit) return;
  const B = EMB[embKey(kit.emb)];
  if (B) { if (B.team) for (const f of allies) B.on(f); else B.on(me); }
  const st = Math.max(1, Math.min(3, (kit.embStar | 0) || 1)); // 紋章の★（大ボスの素材で上げる）：★ごとに 攻撃・回復 +5%
  if (B && st > 1) for (const f of B.team ? allies : [me]) { f.atkMul = (f.atkMul || 1) * (1 + 0.05 * (st - 1)); f.healMul = (f.healMul || 1) * (1 + 0.05 * (st - 1)); }
  for (const [fk, l] of Object.entries(kit.forge || {})) if (FORGE[fk] && l > 0) { FORGE[fk].on(me, Math.min(3, l | 0)); if (FORGE[fk].el) me.el = FORGE[fk].el; } // 冒険の装備（着ている分だけ。myKit で wornForge）・武器の属性
  const R = RAIDSET[kit.wear]; if (R && (kit.arm || []).length) R.on(me, kit.arm.length); // 持っていない装備は効かない
  applyPlayGear(me, kit.play);
}

// ホームの装備（防具の穴にはめたストーン）を冒険でも効かせる：kit.play＝js/workshop.js の gearStats の sum（戦いのモッドだけ）
export const PLAY_MODS = ['atk', 'aspd', 'crit', 'critd', 'boss', 'hp', 'armor', 'bosshp', 'regen', 'leech'];
export function applyPlayGear(f, s) {
  if (!f || !s) return;
  const v = (k) => Math.max(0, Math.min(200, +s[k] || 0)) / 100;
  if (v('atk')) f.atkMul = (f.atkMul || 1) * (1 + v('atk'));
  if (v('aspd')) f.spdMul = (f.spdMul || 1) * (1 + v('aspd'));
  if (v('crit')) f.critAdd = (f.critAdd || 0) + v('crit');
  if (v('critd')) f.critMul = (f.critMul || 1) * (1 + v('critd'));
  if (v('boss')) f.bossx = (f.bossx || 0) + v('boss');
  if (v('hp')) { const m = 1 + v('hp'), full = f.hp >= f.maxHp; f.maxHp = Math.round(f.maxHp * m); f.hp = full ? f.maxHp : Math.round(f.hp * m); }
  if (v('armor')) f.defMul = (f.defMul || 1) * Math.max(0.5, 1 - v('armor'));
  if (v('bosshp')) f.bossDef = (f.bossDef || 1) * Math.max(0.5, 1 - v('bosshp'));
  if (v('regen')) f.regen = (f.regen || 0) + v('regen');
  if (v('leech')) f.drainAll = (f.drainAll || 0) + v('leech');
}

// ---------- 役職 Lv（ダンジョンで上がる。town.jobtest の JL と同じ所） ----------
//   1 階クリアで 1、大ボスで 6 の経験。Lv が上がるのに いる数 = 2 + floor(Lv / 6)
export const LV_MAX = 50;
export const needXp = (lv) => 2 + Math.floor(lv / 6);
export function addXp(lv, xp, gain) {
  xp += gain;
  while (lv < LV_MAX && xp >= needXp(lv)) { xp -= needXp(lv); lv++; }
  if (lv >= LV_MAX) xp = 0;
  return { lv, xp };
}

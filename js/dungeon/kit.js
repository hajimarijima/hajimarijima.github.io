// 自分のじゅんび：紋章（1 人 1 つ）と、レイドの装備（魔眼・天翼）。DOM を使わない（tests からも読む）。
//   紋章は「たどり着いた階」（best.top）で手に入る。効果は戦いの前に自分（と仲間）の形に付ける（applyKit）。
//   付ける力（rules.js の fight() が使う）：atkMul・spdMul（倍）・critAdd・critMul・sh（シールド）・endure・stack・poisonMul
//     drainAll（与えたダメージの割合を回復）・healMul（回復の倍）・bossx（大ボスへ＋割合）・defMul（受けるダメージの倍）
//     bossDef（大ボスから受けるダメージの倍）・regen（自分の番ごとに最大 HP の割合を回復）・g0（はじめのゲージ 0〜100）・stPlus（弱体を何ターン長く）
// 紋章は 1 人 1 つだけ（12/12。録画のキャラのパッシブと同じ形：名前・「いつ」・「何が起きる」）。役職ごとに 1 つ付ける
//   when：いつ（短く）・d：何が起きる（1 行）。at：その階までたどり着くと手に入る
export const EMB = {
  blaze: { name: '烈火の紋章', icon: 'flame#ff6a5a', when: 'いつも', d: '攻撃 +20%', at: 0, on: (f) => { f.atkMul = (f.atkMul || 1) * 1.2; } },
  aegis: { name: '守護の紋章', icon: 'shield#7cb8ff', when: '戦いの始め', d: 'HP 25% のシールド', at: 0, on: (f) => { f.sh = (f.sh || 0) + Math.round(f.maxHp * 0.25); } },
  mender: { name: '癒し手の紋章', icon: 'heart#7be08a', when: '回復する時', d: '回復の量 +25%', at: 0, on: (f) => { f.healMul = (f.healMul || 1) * 1.25; } },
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
export function embHave(k, { top = 0, job = null, lv = 0, got = [], rec = {} } = {}) {
  const E = EMB[k]; if (!E) return false;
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
// 冒険の装備：大ボスの素材の名前と見た目をそのまま生かす（作ると自動で身につく・段は 2 つ）。look は模型に着せる色
export const FORGE = {
  fang: { part: '武器', mat: 'b_fang', icon: ['claw', 'c87a3a'], name: (w) => ['ぬしの牙' + w, 'ぬしの大牙' + w], d: ['攻撃 +8%', '攻撃 +16%'], cost: [{ b_fang: 2, shard: 10 }, { b_fang: 6, hiden: 1 }],
    on: (f, l) => { f.atkMul = (f.atkMul || 1) * (1 + 0.08 * l); }, look: () => ({}), tint: ['#efe2c4', '#f6d88a'] },
  wing: { part: 'よろい', mat: 'b_wing', icon: ['feather', '6a4ab0'], name: () => ['闇羽のよろい', '夜王のよろい'], d: ['速さ +6%', '速さ +12%'], cost: [{ b_wing: 2, shard: 10 }, { b_wing: 6, hiden: 1 }],
    on: (f, l) => { f.spdMul = (f.spdMul || 1) * (1 + 0.06 * l); }, look: (l) => ({ body: l > 1 ? 'chain#3a2a68' : 'chain#5a4a90' }) },
  slime: { part: 'すねあて', mat: 'b_slime', icon: ['droplet', '4cb85c'], name: () => ['ねばりのすねあて', '大王のすねあて'], d: ['HP 8% のシールド', 'HP 16% のシールド'], cost: [{ b_slime: 2, shard: 10 }, { b_slime: 6, hiden: 1 }],
    on: (f, l) => { f.sh = (f.sh || 0) + Math.round((f.maxHp || 0) * 0.08 * l); }, look: (l) => ({ legs: l > 1 ? 'leather#2f9a48' : 'leather#4cb85c', feet: l > 1 ? 'leather#247a38' : 'leather#3a9a4a' }) },
  sand: { part: 'かんむり', mat: 'b_sand', icon: ['sparkles', 'e0a020'], name: () => ['金砂のかんむり', '黄金のかんむり'], d: ['会心率 +5%', '会心率 +10%'], cost: [{ b_sand: 2, shard: 10 }, { b_sand: 6, hiden: 2 }],
    on: (f, l) => { f.critAdd = (f.critAdd || 0) + 0.05 * l; }, look: () => ({ head: 'gold#f2c230', crown: 1 }) },
};
export const forgeLook = (fg) => Object.entries(fg || {}).reduce((o, [k, l]) => (FORGE[k] && l > 0 ? Object.assign(o, FORGE[k].look(l)) : o), {});
// おすすめ（役わりごと）：手に入れた中から上の物
const REC_EMB = { dps: ['star', 'slayer', 'backwater', 'blaze'], tank: ['phoenix', 'bulwark', 'aegis'], heal: ['banner', 'mender'], debuff: ['venom', 'gale', 'first'] };
export function recEmb(role, top) { return (REC_EMB[role] || REC_EMB.dps).find((k) => embOpen(EMB[k], top)) || 'blaze'; }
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
  for (const [fk, l] of Object.entries(kit.forge || {})) if (FORGE[fk] && l > 0) FORGE[fk].on(me, Math.min(2, l | 0)); // 冒険の装備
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

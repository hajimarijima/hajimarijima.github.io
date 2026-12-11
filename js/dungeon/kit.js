// 自分のじゅんび：紋章（大 1＋小 2、セット 1〜3）と、レイドの装備（魔眼・天翼）。DOM を使わない（tests からも読む）。
//   紋章は「たどり着いた階」（best.top）で手に入る。効果は戦いの前に自分（と仲間）の形に付ける（applyKit）。
//   付ける力（rules.js の fight() が使う）：atkMul・spdMul（倍）・critAdd・critMul・sh（シールド）・endure・stack・poisonMul
//     drainAll（与えたダメージの割合を回復）・healMul（回復の倍）・bossx（大ボスへ＋割合）・defMul（受けるダメージの倍）
//     bossDef（大ボスから受けるダメージの倍）・regen（自分の番ごとに最大 HP の割合を回復）・g0（はじめのゲージ 0〜100）・stPlus（弱体を何ターン長く）
export const EMB_BIG = {
  blaze: { name: '烈火の紋章', icon: 'flame#ff6a5a', d: '攻撃 +20%', at: 0, on: (f) => { f.atkMul = (f.atkMul || 1) * 1.2; } },
  aegis: { name: '守護の紋章', icon: 'shield#7cb8ff', d: 'HP 25% のシールドで始まる', at: 0, on: (f) => { f.sh = (f.sh || 0) + Math.round(f.maxHp * 0.25); } },
  gale: { name: '疾風の紋章', icon: 'wind#8fd8ff', d: '速さ +20%', at: 10, on: (f) => { f.spdMul = (f.spdMul || 1) * 1.2; } },
  vamp: { name: '吸命の紋章', icon: 'heart#ff8aa8', d: '与えたダメージの 8% 回復', at: 20, on: (f) => { f.drainAll = (f.drainAll || 0) + 0.08; } },
  slayer: { name: '王殺しの紋章', icon: 'crosshair#ffcf5a', d: '大ボスへのダメージ +25%', at: 25, on: (f) => { f.bossx = (f.bossx || 0) + 0.25; } },
  phoenix: { name: '不死の紋章', icon: 'sun#ffb040', d: '1回耐える・番ごとに2%回復', at: 40, on: (f) => { f.endure = true; f.regen = (f.regen || 0) + 0.02; } },
  banner: { name: '軍旗の紋章', icon: 'megaphone#ffcf5a', d: '仲間みんなの攻撃 +8%', at: 50, team: true, on: (f) => { f.atkMul = (f.atkMul || 1) * 1.08; } },
  star: { name: '星詠みの紋章', icon: 'star#ffd84a', d: '会心率 +15%・会心 +20%', at: 75, on: (f) => { f.critAdd = (f.critAdd || 0) + 0.15; f.critMul = (f.critMul || 1) * 1.2; } },
};
export const EMB_SMALL = {
  pow: { name: '力の紋章', icon: 'sword#ff8a73', d: '攻撃 +6%', at: 0, on: (f) => { f.atkMul = (f.atkMul || 1) * 1.06; } },
  spd: { name: '速さの紋章', icon: 'wind#8be08f', d: '速さ +6%', at: 0, on: (f) => { f.spdMul = (f.spdMul || 1) * 1.06; } },
  def: { name: '堅さの紋章', icon: 'shield#7cb8ff', d: '受けるダメージ -6%', at: 0, on: (f) => { f.defMul = (f.defMul || 1) * 0.94; } },
  heal: { name: '癒しの紋章', icon: 'heart#7be08a', d: '回復 +12%', at: 5, on: (f) => { f.healMul = (f.healMul || 1) * 1.12; } },
  crit: { name: '鋭さの紋章', icon: 'crosshair#ffd84a', d: '会心率 +5%', at: 5, on: (f) => { f.critAdd = (f.critAdd || 0) + 0.05; } },
  venom: { name: '毒の紋章', icon: 'droplet#86e85a', d: '毒のダメージ +25%', at: 15, on: (f) => { f.poisonMul = (f.poisonMul || 1) * 1.25; } },
  first: { name: '先手の紋章', icon: 'chevrons-right#8fd8ff', d: 'はじめのゲージ +30', at: 15, on: (f) => { f.g0 = Math.min(90, (f.g0 || 0) + 30); } },
  ward: { name: '盾の紋章', icon: 'shield-plus#b49cff', d: 'はじめに HP 8% のシールド', at: 30, on: (f) => { f.sh = (f.sh || 0) + Math.round(f.maxHp * 0.08); } },
  stack: { name: '積み上げの紋章', icon: 'arrow-big-up#ffb040', d: '番ごとに攻撃・防御 +1%', at: 35, on: (f) => { f.stack = true; } },
  life: { name: '命の紋章', icon: 'sparkles#7be08a', d: '番ごとに HP 1% 回復', at: 60, on: (f) => { f.regen = (f.regen || 0) + 0.01; } },
};
export const SETS = 3; // 紋章のセットの数（1〜3 を切りかえる）
export const embOpen = (E, top) => (top || 0) >= E.at;
// おすすめ（役わりごと）：手に入れた中から上の物を入れる
const REC_EMB = {
  dps: { b: ['star', 'slayer', 'blaze', 'vamp', 'gale'], s: ['crit', 'pow', 'stack', 'first', 'spd'] },
  tank: { b: ['phoenix', 'aegis', 'banner', 'vamp'], s: ['def', 'ward', 'life', 'pow'] },
  heal: { b: ['banner', 'gale', 'aegis', 'phoenix'], s: ['heal', 'spd', 'first', 'def'] },
  debuff: { b: ['gale', 'banner', 'blaze', 'slayer'], s: ['venom', 'spd', 'first', 'crit'] },
};
export function recEmb(role, top) {
  const R = REC_EMB[role] || REC_EMB.dps;
  const b = R.b.find((k) => embOpen(EMB_BIG[k], top)) || 'blaze';
  const s = R.s.filter((k) => embOpen(EMB_SMALL[k], top)).slice(0, 2);
  for (const k of Object.keys(EMB_SMALL)) if (s.length < 2 && !s.includes(k) && embOpen(EMB_SMALL[k], top)) s.push(k);
  return { b, s };
}
// 1 つのセット（{ b, s:[2] }）を、手に入れていない物を外した形にする
export function cleanSet(set, top) {
  const b = set && EMB_BIG[set.b] && embOpen(EMB_BIG[set.b], top) ? set.b : null;
  const s = ((set && set.s) || []).filter((k, i, a) => EMB_SMALL[k] && embOpen(EMB_SMALL[k], top) && a.indexOf(k) === i).slice(0, 2);
  return { b, s };
}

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

// 戦いの前に付ける：me（自分の形）・allies（仲間の形ぜんぶ）・kit（{ emb: { b, s }, wear, arm }）
export function applyKit(me, allies, kit) {
  if (!me || !kit) return;
  const e = kit.emb || {};
  const B = EMB_BIG[e.b];
  if (B) { if (B.team) for (const f of allies) B.on(f); else B.on(me); }
  for (const k of e.s || []) if (EMB_SMALL[k]) EMB_SMALL[k].on(me);
  const R = RAIDSET[kit.wear]; if (R) R.on(me, (kit.arm || []).length);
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

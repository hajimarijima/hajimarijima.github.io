// ダンジョンの「通常」（1 階から 100 階まで上がる）と「ボス」のモードの決まり。DOM を使わない（tests/dungeon_tests.js・受け口からも読む）。
//   ・4 人組：自分＋ほかのプレイヤー 3 人（その人の役職。写しが無い人は名前から仮に決める）。戦いは js/dungeon/rules.js の fight() をそのまま使う
//   ・1 階ごとにオートで戦う → だれが何ダメージ・ドロップ → 次の階へ。HP は階をまたいで残る。10 階ごとに 30% 回復
//   ・5 の倍数は強い敵。10 階ごとに「階の恵み」を 3 つから 1 つ（百階の塔だけ。その挑戦のあいだ ずっと）。25 階ごとに大ボス（最初はボス 1 体だけ）
//   ・100 階で踏破（そこで終わり）。負けたら、次は 1 階から（役職 Lv・技は持ちこむ。恵みと HP はその挑戦だけ）
//   ・ボスのモード：たどり着いた大ボス（25・50・75・100 階）に 1 回ずつ挑む
//   遊びは端末の中だけ（localStorage）。受け口へは送らない（段階 3 で 10 階ごとのまとめ送りにする）
import * as G from './rules.js';
import { JOB_KEYS, jobOfName } from '../jobs/data.js';
import { learned, recSkills } from './skills20.js';
import { applyKit, KEYP, EMB, BOSS_EMB, BOSS_EMB_P, rollRandEmb } from './kit.js';
import { applyPassives, towerMember, TW_LV0 } from './tower.js';

export const FLOOR_MAX = 100;   // 百階の塔は 100 階で踏破（通常は終わりなく続く）
export const BOSS_EVERY = 25;   // 大ボスの階
export const BLESS_EVERY = 10;  // 階の恵みをえらぶ間かく
export const ELITE_EVERY = 5;   // 強い敵の階
export const PARTY = 4;         // 自分＋3 人
export const LV_MAX = 50;       // 役職 Lv の上限（job_test.html の LVMAX と同じ）

export const floorType = (fl) => (fl % BOSS_EVERY === 0 ? 'boss' : fl % ELITE_EVERY === 0 ? 'elite' : 'battle');
export const bossFloors = () => Array.from({ length: FLOOR_MAX / BOSS_EVERY }, (_, i) => (i + 1) * BOSS_EVERY);
// 大ボス：階ごとに別のボス（見た目も別）
export const BOSS_AT = { 25: 'boss', 50: 'b50', 75: 'b75', 100: 'b100' };
export const bossOf = (fl) => BOSS_AT[((fl - 1) % FLOOR_MAX) + 1] || 'boss'; // 通常は 100 階のあともくり返す
// レイドのボス（ボスのモードで戦える）。key：入る時に鍵を 1 つ使う（job_test.html と同じ 魔眼の鍵・天翼の鍵）。top：その階の大ボスをたおすと出る
//   lv：前の決まった Lv（使わない時の予備）。k：自分たち 4 人の Lv から敵の Lv を出す [かける数, 足す数]（ボスのモードの強さは bossLv）
//   k は Lv10・30・50 のためしで、レイドは勝ちが半分くらい・大ボスは 4 回に 3 回くらいになるように合わせた（数字はボスごとの強さのちがいを打ち消す）
export const RAIDS = {
  r_fiend: { lv: 32, top: 25, k: [1.03, -5] },
  r_yeti: { lv: 42, top: 50, k: [1.15, -5] },
  r_snake: { lv: 50, top: 75, k: [1.22, -5] },
  r_eye: { lv: 52, key: 'eye', k: [1.17, -4] },
  r_angel: { lv: 48, key: 'angel', k: [1.15, -6.5] },
};
// ボスのモードの強さ：自分たち 4 人の Lv（平均。いちばん高い人から 5 より下にはしない）から決める。倒すたびに強くはならない
export const BOSS_K = { 25: [1.4, -4.2], 50: [1.03, -5], 75: [1.28, -4], 100: [1.13, -4] };
export const teamLv = (run) => { const L = run.team.map((m) => m.lv), avg = L.reduce((a, b) => a + b, 0) / L.length; return Math.round(Math.max(avg, Math.max(...L) - 5)); };
export const bossLv = (run) => { const [k, b] = (run.raid ? (RAIDS[run.raid] || {}).k : BOSS_K[run.floor]) || [1, 0]; return Math.max(1, Math.round(teamLv(run) * k + b)); };

// ---------- 階の恵み（10 階ごとに 3 つから 1 つ） ----------
//   max：同じ物を何回まで重ねられるか。on(f, n)：戦いの前に、仲間 f に n 回分を付ける（rules.js の fight() が読む欄）
export const BLESS = {
  armor: { name: '鎧ゆるめ', d: '最初に敵の防御 30% ダウン', icon: 'shield-off', max: 1, foe: true },
  wind: { name: '追い風', d: '仲間みんな 速さ +30%', icon: 'wind', max: 2, on: (f, n) => { f.spdMul = (f.spdMul || 1) * (1 + 0.3 * n); } },
  fight: { name: '闘志', d: '仲間みんな 攻撃 +30%', icon: 'swords', max: 2, on: (f, n) => { f.atkMul = (f.atkMul || 1) * (1 + 0.3 * n); } },
  stack: { name: '積み上げ', d: '自分の番ごとに攻撃・防御 +1%', icon: 'sword', max: 1, on: (f) => { f.stack = true; } },
  rain: { name: '恵みの雨', d: 'バフを受けると HP 3% 回復', icon: 'cloud-rain', max: 1, on: (f) => { f.buffHeal = 0.03; } },
  aegis: { name: '盾の加護', d: 'はじめに HP 15% のシールド', icon: 'shield', max: 2, on: (f, n) => { f.sh = (f.sh || 0) + Math.round(f.maxHp * 0.15 * n); } },
  star: { name: '会心の星', d: '会心率 +10%・会心 +20%', icon: 'star', max: 2, on: (f, n) => { f.critAdd = (f.critAdd || 0) + 0.1 * n; f.critMul = (f.critMul || 1) * (1 + 0.2 * n); } },
  venom: { name: '毒の名人', d: '毒のダメージ +40%', icon: 'droplet', max: 1, on: (f) => { f.poisonMul = 1.4; } },
  quick: { name: 'すばやい手', d: '技の待ちが 1 短い', icon: 'zap', max: 1, on: (f) => { for (const s of f.skills) if (s.cd > 1) { s.cd--; s.left = Math.min(s.left, Math.ceil(s.cd / 2)); } } },
  endure: { name: '不屈の心', d: '1 戦に 1 回 HP 1 で耐える', icon: 'heart', max: 1, on: (f) => { f.endure = true; } },
};
export const blessCount = (run, k) => (run.bless || []).filter((x) => x === k).length;
// 恵みの 3 択（種で決まる。重ねきった物は出さない）
export function rollBless(run) {
  const R = G.makeRng('bless:' + run.seed + ':' + run.floor);
  const pool = Object.keys(BLESS).filter((k) => blessCount(run, k) < BLESS[k].max);
  const out = [];
  while (out.length < 3 && pool.length) out.push(pool.splice(R.int(pool.length), 1)[0]);
  return out;
}
// 戦いの前に、恵みを仲間（a）と敵（e）に付ける
export function applyBless(run, a, e) {
  const cnt = {}; for (const k of run.bless || []) cnt[k] = (cnt[k] || 0) + 1;
  for (const [k, n] of Object.entries(cnt)) {
    const B = BLESS[k]; if (!B) continue;
    if (B.foe) { for (const f of e) f.st.defdown = { t: 2 }; continue; }
    for (const f of a) B.on(f, n);
  }
}

// ---------- 敵 ----------
// fl：階（1〜100）。敵の Lv＝階。ふつうの階は 2〜4 体、5 の倍数は強い敵、25 の倍数は大ボス 1 体だけ（手下は戦いの中でボスが呼ぶ）
export function encounter(fl, seed, raid, lvSet) {
  const R = G.makeRng('fl:' + seed + ':' + fl);
  const lv = lvSet || (raid && RAIDS[raid] ? RAIDS[raid].lv : foeLv(fl)); // lvSet：ボスのモード（4 人の Lv に合わせる）
  const weak = fl < 4 ? ['zombie', 'skeleton', 'spider'] : ['zombie', 'skeleton', 'spider', 'shroom'];
  const t = floorType(fl);
  const mk = raid === 'r_eye' ? 'eyelet' : raid === 'r_angel' ? 'lightling' : null; // 魔眼は目玉の分身・天使は光の使いを呼ぶ
  if (raid && RAIDS[raid]) return [{ key: raid, lv }, { key: mk || R.pick(weak), lv: lv - 3, reserve: true }, { key: mk || R.pick(weak), lv: lv - 3, reserve: true }]; // レイドのボス 1 体から（手下は呼ぶ）
  if (t === 'boss') return [{ key: bossOf(fl), lv }, { key: R.pick(weak), lv: lv - 3, reserve: true }, { key: R.pick(weak), lv: lv - 3, reserve: true }]; // ぬし 1 体から。手下 2 体は控え（ぬしが呼ぶと出る・rules.js と同じ形）
  if (t === 'elite') return [{ key: R.pick(['wolf', 'mud']), lv }, { key: R.pick(weak), lv }, { key: R.pick(weak), lv }];
  const n = fl < 3 ? 2 : fl < 6 ? 3 : 4;
  return Array.from({ length: n }, () => ({ key: R.pick(weak), lv }));
}

// ---------- 仲間（自分＋3 人） ----------
// me：{ key（役職）, lv, eq（技の枠 2 つ）, who（名前） }。mates：[{ id（村人の key）, who, key（役職）, lv }]
//   仲間は全部の技を覚えている（通常モードは育てるモードではない）。技の枠は自分だけ自分で決める
//   技は役職 Lv で覚えた物（skills20.js）。自分は自分で決めた枠、ほかの人はおすすめの 2 つ
export function member(src, uid) {
  const lv = Math.max(1, Math.min(LV_MAX, src.lv | 0 || 1)), sk = learned(src.key, lv);
  const eq = (src.eq || []).filter((k) => sk.includes(k)).slice(0, G.SLOTS);
  const m = { uid, key: src.key, lv, up: { ...(src.up || {}) }, known: sk.slice(), eq: eq.length ? eq : recSkills(src.key, lv), hp: null, who: src.who || G.ALLIES[src.key].name, vid: src.id || null, me: !!src.me };
  m.hp = G.maxHpOf(m);
  return m;
}
// 強さの数字（ためしで直す所）：敵の Lv は階 × FOE_K。仲間は、その挑戦の中だけ GROW 階ごとに Lv +1（負けたら元にもどる）
export const TUNE = { FOE_K: 1.3, GROW: 4 };
export const foeLv = (fl) => Math.max(1, Math.round(fl * TUNE.FOE_K));
export const runLv = (m, fl) => m.lv + Math.floor((fl - 1) / TUNE.GROW);

// 新しい挑戦。mode：'climb'（1 階から）・'boss'（floor の大ボス 1 戦）
//   kit：自分の紋章と装備（{ emb: { b, s }, wear, arm }。始めた時の形を写して持つ）。raid：ボスのモードのレイドのボス
export function newClimb(seed, me, mates, { mode = 'climb', floor = 1, raid = null, kit = null } = {}) {
  if (mode === 'tower') return { v: 1, mode, seed: String(seed), floor: 1, raid: null, kit: null, phase: 'prebattle', team: [towerMember(me.key, me.lv || TW_LV0, 'u1', me.who || '自分', true)], pick: ['u1'], bless: [], offer: null, wins: 0, dmg: {}, drops: {}, last: null }; // 百階の塔：1 人から
  const team = [member({ ...me, me: true }, 'u1'), ...mates.slice(0, PARTY - 1).map((v, i) => member(v, 'u' + (i + 2)))];
  return { v: 1, mode, seed: String(seed), floor: mode === 'boss' ? floor : 1, raid: mode === 'boss' && RAIDS[raid] ? raid : null, kit: kit || null, phase: 'prebattle', team, pick: team.map((m) => m.uid), bless: [], offer: null, wins: 0, dmg: {}, drops: {}, last: null };
}
// いいね応援：インスタのいいね per ごとに、味方みんなの攻撃 +add%（max まで）。likes＝受け口の /me の { post, latest, sum10 }（C.src で 1 つ選ぶ。post＝決めた投稿 1 件。読めない時は無い → 0）・C＝config.adventure.like
export function likePct(likes, C) {
  const c = { src: 'post', per: 100, add: 5, max: 50, ...(C || {}) }, n = Number(likes && likes[['latest', 'sum10'].includes(c.src) ? c.src : 'post']);
  return Number.isFinite(n) && n > 0 && c.per > 0 ? Math.max(0, Math.min(c.max, Math.floor(n / c.per) * c.add)) : 0;
}
// rules.js の形（app.js の戦いの画面がそのまま使える）：今の階を { row, type }
export const nodeOf = (run) => ({ row: run.floor - 1, type: run.raid ? 'boss' : floorType(run.floor) });
export const foesOf = (run) => { const e = encounter(run.floor, run.seed, run.raid, run.mode === 'boss' ? bossLv(run) : 0); if (run.mode !== 'tower') return e; let n = 0; return e.filter((x) => x.reserve || n++ < Math.max(1, run.team.length)); }; // 塔：敵の数は仲間の数まで
// 戦いに出る形。Lv は挑戦の中の伸びを足し、名前はプレイヤーの名前にする
export function fighters(run) {
  let me = null;
  const a = run.team.filter((m) => m.hp > 0).map((m, i) => {
    const lv = run.mode === 'boss' ? m.lv : runLv(m, run.floor);
    const f = G.makeFighter({ ...m, up: {}, lv, hp: m.hp == null ? null : Math.round(m.hp * G.maxHpOf({ ...m, lv }) / G.maxHpOf(m)) }, 'a', i);
    f.name = m.who; if (m.me) me = f; return f;
  });
  const e = foesOf(run).map((x, i) => G.makeFighter(x, 'e', i));
  { const r = G.makeRng('el:' + run.seed + ':' + run.floor + ':' + (run.wins | 0)); for (const f of e) f.el = G.ELEM_KEYS[Math.floor(r() * G.ELEM_KEYS.length)]; } // 敵の属性：戦いごとにランダム（ボスも）
  applyBless(run, a, e);
  if (run.mode === 'tower') applyPassives(run, a); // 百階の塔：その回だけのパッシブ
  else applyKit(me, a, run.kit); // 自分の紋章と装備
  if (run.like > 0) for (const f of a) f.atkMul = (f.atkMul || 1) * (1 + Math.min(50, run.like) / 100); // いいね応援（どのモードも・味方みんな）
  return { a, e };
}
// 戦いの種（同じ挑戦・同じ階なら同じ戦い）
export const seedOf = (run) => run.seed + ':fl' + run.floor + ':' + run.wins;

// ---------- ドロップ（いまは端末の中だけ。数字は受け口に移す時もこの表） ----------
export const DROP = {
  // icon：js/dungeon/lic.js の名前＋色
  stone: { name: 'ストーンのかけら', icon: 'gem#5ab0ff' }, // 遊ぶの「かけら」（ストーンを砕くと出る・振り直しに使う）と同じ物にする予定。いまは端末の中だけ
  // 大ボスの素材（その大ボスの宝箱からだけ）。tier：1＝ノーマル 2＝レア 3＝激レア（なかなか出ない）
  b_fang: { name: 'ぬしの牙', icon: 'claw#c87a3a', tier: 1 },
  b_fang_r: { name: 'ぬしの骨', icon: 'skull#e8dcc0', tier: 2 },
  b_fang_s: { name: 'ぬしの心臓', icon: 'heart#ff5a48', tier: 3 },
  b_wing: { name: '闇の羽', icon: 'feather#6a4ab0', tier: 1 },
  b_wing_r: { name: 'コウモリの牙', icon: 'claw#b0a0e0', tier: 2 },
  b_wing_s: { name: '闇夜の月', icon: 'moon#c08aff', tier: 3 },
  b_slime: { name: 'ねばり玉', icon: 'droplet#4cb85c', tier: 1 },
  b_slime_r: { name: 'スライムの核', icon: 'heart#3ad070', tier: 2 },
  b_slime_s: { name: '大王の宝玉', icon: 'gem#2fe0a0', tier: 3 },
  b_sand: { name: '金の砂', icon: 'sparkles#e0a020', tier: 1 },
  b_sand_r: { name: 'ファラオの包帯', icon: 'web#e8dcc0', tier: 2 },
  b_sand_s: { name: 'ファラオの黄金の目', icon: 'eye#ffcf3a', tier: 3 },
  shard: { name: 'ストーンのかけら', icon: 'gem#5ab0ff', old: 'stone' }, // 前の「紋章のかけら」。もう出ない。持っていた分は ストーンのかけら へ（moveOldShard）
  hiden: { name: '秘伝のかけら', icon: 'star#e0a020' },
  ekey: { name: '魔眼の鍵', icon: 'key#d8a000', set: 'eye', keyOf: true },
  akey: { name: '天翼の鍵', icon: 'key#4aa0e0', set: 'angel', keyOf: true },
  e_shard: { name: '魔眼のかけら', icon: 'gem#9a4ee0', set: 'eye', mat: 'shard' },
  e_tear: { name: '七色の涙', icon: 'droplet#3a8aff', set: 'eye', mat: 'tear' },
  e_core: { name: '魔眼の核', icon: 'eye#e05a48', set: 'eye', mat: 'core' },
  a_feather: { name: '天使の羽根', icon: 'feather#c8a040', set: 'angel', mat: 'feather' },
  a_ring: { name: '光輪のかけら', icon: 'sun#e0a020', set: 'angel', mat: 'ring' },
  a_core: { name: '天の心核', icon: 'heart#3aa0e0', set: 'angel', mat: 'core' },
};
for (const [k, E] of Object.entries(EMB)) if (E.boss || (!E.job && !E.rec)) DROP['emb_' + k] = { name: E.name, icon: E.icon, emb: k }; // 宝箱から出る紋章
// 前の 紋章のかけら（shard）を ストーンのかけら（stone）へ置きかえる（端末の town.dg.bag）
export function moveOldShard(bag) { if (bag && bag.shard > 0) { bag.stone = (bag.stone || 0) + bag.shard; delete bag.shard; return true; } return false; }
export const BOSS_MAT = { boss: 'b_fang', b50: 'b_wing', b75: 'b_slime', b100: 'b_sand' }; // 大ボス → その大ボスの素材（ノーマル。レアは _r・激レアは _s）
export const RARE_P = [0.18, 0.025]; // 大ボスの宝箱で レア・激レア が出る割合（深い階ほど少し上がる）
export function rollDrop(run) {
  const R = G.makeRng('drop:' + run.seed + ':' + run.floor + ':' + run.wins), t = floorType(run.floor), out = {};
  const add = (k, n) => { if (n > 0) out[k] = (out[k] || 0) + n; };
  { const bk = run.raid || (t === 'boss' ? bossOf(run.floor) : null), ek = bk && BOSS_EMB[bk]; if (ek && R() < BOSS_EMB_P) add('emb_' + ek, 1); } // そのボスの紋章（まれに・宝箱で光る）
  if (run.raid === 'r_eye') { add('e_shard', 4 + R.int(3)); if (R() < 0.6) add('e_tear', 1); if (R() < 0.15) add('e_core', 1); add('stone', 3); } // 魔眼の素材（job_test.html と同じ割合）
  else if (run.raid === 'r_angel') { add('a_feather', 4 + R.int(3)); if (R() < 0.6) add('a_ring', 1); if (R() < 0.15) add('a_core', 1); add('stone', 3); }
  else if (run.raid) { add('stone', 8); add('hiden', 1); }
  else if (t === 'boss') { // 大ボスの宝箱：深い階ほど多い（25 階＝1 … 100 階＝4）。その大ボスの素材・かけら・まれに鍵（レイドの素材は入れない）
    const d = Math.max(1, Math.round(run.floor / 25));
    const bm = BOSS_MAT[bossOf(run.floor)] || 'b_fang';
    add(bm, 1 + d + R.int(2)); add('stone', 2 + 2 * d);
    if (R() < RARE_P[0] * (1 + 0.1 * (d - 1))) add(bm + '_r', 1); // レア
    if (R() < RARE_P[1] * (1 + 0.1 * (d - 1))) add(bm + '_s', 1); // 激レア（なかなか出ない）
    if (d >= 2 || R() < 0.5) add('hiden', d >= 4 ? 2 : 1);
    const kp = KEYP * (1 + 0.5 * (d - 1)); if (R() < kp) add('ekey', 1); if (R() < kp) add('akey', 1);
  }
  else if (t === 'elite') { add('stone', 2); }
  else { if (R() < 0.5) add('stone', 1); } // 紋章のかけらはなくした（新しい素材を足さない。12/12）
  if (run.embR && !run.raid && (t === 'boss' || t === 'elite')) { const pool = run.embR.filter((k) => !out['emb_' + k] && !(run.drops || {})['emb_' + k]), k = rollRandEmb(R, run.floor, t, pool); if (k) add('emb_' + k, 1); } // ランダムの形の紋章（run.embR＝この挑戦を始めた時にまだ持っていない物。kit.js の rollRandEmb）
  return out;
}

// 戦いの結果を挑戦にもどす。res：fight() の結果。返す：{ win, dealt:{uid:n}, drop }
export function applyClimb(run, res) {
  const dealt = {}, stat = {};
  run.tot = run.tot || {};
  for (const f of res.fighters.filter((x) => x.side === 'a')) {
    const m = run.team.find((x) => x.uid === f.uid); if (!m) continue;
    const lv = run.mode === 'boss' ? m.lv : runLv(m, run.floor), mx = G.maxHpOf({ ...m, lv });
    m.hp = Math.round(f.hp * G.maxHpOf(m) / mx); // 伸びる前の HP の大きさにもどして残す
    dealt[m.uid] = f.stats.dealt; run.dmg[m.uid] = (run.dmg[m.uid] || 0) + f.stats.dealt;
    const s = { d: f.stats.dealt, b: f.stats.blocked, h: f.stats.healed, t: f.stats.taken || 0 }; stat[m.uid] = s; // 攻撃・守り（シールド・かばう・防御）・回復・受けた
    const T = run.tot[m.uid] || (run.tot[m.uid] = { d: 0, b: 0, h: 0, t: 0 }); for (const k of Object.keys(s)) T[k] += s[k];
  }
  const out = { floor: run.floor, win: res.win, dealt, stat, drop: {} };
  if (!res.win) { run.phase = 'over'; run.last = out; return out; }
  run.wins++;
  out.drop = rollDrop(run);
  for (const [k, n] of Object.entries(out.drop)) run.drops[k] = (run.drops[k] || 0) + n;
  // 倒れた仲間は 20% で起きる。10 階ごとに 30% 回復
  for (const m of run.team) { const mx = G.maxHpOf(m); if (m.hp <= 0) m.hp = Math.round(mx * 0.2); if (run.floor % BLESS_EVERY === 0) m.hp = Math.min(mx, m.hp + Math.round(mx * 0.3)); }
  if (run.mode === 'boss' || (run.mode === 'tower' && run.floor >= FLOOR_MAX)) { run.phase = 'clear'; run.last = out; return out; }
  run.phase = run.mode !== 'tower' ? 'next' : run.floor % BLESS_EVERY === 0 ? 'bless' : 'tpick'; // 塔は毎階 3 択・10 階ごとに恵み。通常（エンドレス）に恵みは出さない（12/13 本人）
  run.last = out;
  return out;
}
// 次の階へ（恵みをえらんだ後も）
export function nextFloor(run, bless) {
  if (bless && BLESS[bless] && blessCount(run, bless) < BLESS[bless].max) run.bless.push(bless);
  run.floor = run.mode === 'tower' ? Math.min(FLOOR_MAX, run.floor + 1) : run.floor + 1; run.offer = null; run.phase = 'prebattle';
  return run;
}

// 仲間の Lv：その村人本人の島の Lv（mateCandidates の il＝life.json の level）。自分のクラスの Lv ではない（12/13 本人）
export const mateLv = (v) => Math.max(1, Math.min(LV_MAX, Math.round(Number(v && v.il) || 1)));
// 通常（エンドレス）の続きに入る時：仲間を選び直す。同じ人は同じ番号のまま入れ直す（Lv はその人の今の Lv）。
//   入るたびに自分も仲間も HP 満タンで始める（前の HP は引き継がない。12/13 本人）。mates：[{ id, who, key, lv }]
export function swapMates(run, mates) {
  const me = run.team.find((m) => m.me) || run.team[0];
  let n = Math.max(1, ...run.team.map((m) => +String(m.uid).slice(1) || 0));
  const rest = mates.slice(0, PARTY - 1).map((v) => { const old = run.team.find((m) => m !== me && m.vid === v.id); return member(v, old ? old.uid : 'u' + ++n); });
  run.team = [me, ...rest]; run.pick = run.team.map((m) => m.uid);
  for (const m of run.team) m.hp = G.maxHpOf(m);
  return run;
}

// ---------- ほかのプレイヤー（村人）から仲間の候補 ----------
// all：村人の一覧（data の villagers）。life：島の Lv。meKey：自分。返す：Lv の高い順のおすすめ（役職ごとにいちばん上の人を先に）
export function mateCandidates(all, life, meKey, n = 12) {
  const lvOf = (v) => (life && life[v.key] && life[v.key].level) || 1;
  const pool = (Array.isArray(all) ? all : []).filter((v) => v && v.key && v.key !== meKey && !String(v.key).startsWith('_') && !v.gone && !v.hidden)
    .map((v) => ({ id: v.key, who: v.display || v.name || v.key, key: v.job && JOB_KEYS.includes(v.job) ? v.job : jobOfName(v.key), il: lvOf(v), skin: v.skin }));
  pool.sort((a, b) => b.il - a.il || String(a.id).localeCompare(String(b.id)));
  const out = []; for (const k of JOB_KEYS) { const v = pool.find((x) => x.key === k); if (v) out.push(v); }
  for (const v of pool) { if (out.length >= n) break; if (!out.includes(v)) out.push(v); }
  return out.slice(0, n);
}

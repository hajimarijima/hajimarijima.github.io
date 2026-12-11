// ダンジョンの「通常」（1 階から 100 階まで上がる）と「ボス」のモードの決まり。DOM を使わない（tests/dungeon_tests.js・受け口からも読む）。
//   ・4 人組：自分＋ほかのプレイヤー 3 人（その人の役職。写しが無い人は名前から仮に決める）。戦いは js/dungeon/rules.js の fight() をそのまま使う
//   ・1 階ごとにオートで戦う → だれが何ダメージ・ドロップ → 次の階へ。HP は階をまたいで残る。10 階ごとに 30% 回復
//   ・5 の倍数は強い敵。10 階ごとに「階の恵み」を 3 つから 1 つ（その挑戦のあいだ ずっと）。25 階ごとに大ボス（最初はボス 1 体だけ）
//   ・100 階で踏破（そこで終わり）。負けたら、次は 1 階から（役職 Lv・技は持ちこむ。恵みと HP はその挑戦だけ）
//   ・ボスのモード：たどり着いた大ボス（25・50・75・100 階）に 1 回ずつ挑む
//   遊びは端末の中だけ（localStorage）。受け口へは送らない（段階 3 で 10 階ごとのまとめ送りにする）
import * as G from './rules.js';
import { JOB_KEYS, jobOfName } from '../jobs/data.js';

export const FLOOR_MAX = 100;   // 100 階で踏破
export const BOSS_EVERY = 25;   // 大ボスの階
export const BLESS_EVERY = 10;  // 階の恵みをえらぶ間かく
export const ELITE_EVERY = 5;   // 強い敵の階
export const PARTY = 4;         // 自分＋3 人
export const LV_MAX = 50;       // 役職 Lv の上限（job_test.html の LVMAX と同じ）

export const floorType = (fl) => (fl % BOSS_EVERY === 0 ? 'boss' : fl % ELITE_EVERY === 0 ? 'elite' : 'battle');
export const bossFloors = () => Array.from({ length: FLOOR_MAX / BOSS_EVERY }, (_, i) => (i + 1) * BOSS_EVERY);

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
export function encounter(fl, seed) {
  const R = G.makeRng('fl:' + seed + ':' + fl);
  const lv = foeLv(fl);
  const weak = fl < 4 ? ['zombie', 'skeleton', 'spider'] : ['zombie', 'skeleton', 'spider', 'shroom'];
  const t = floorType(fl);
  if (t === 'boss') return [{ key: 'boss', lv }, { key: R.pick(weak), lv: lv - 3, reserve: true }, { key: R.pick(weak), lv: lv - 3, reserve: true }]; // ぬし 1 体から。手下 2 体は控え（ぬしが呼ぶと出る・rules.js と同じ形）
  if (t === 'elite') return [{ key: R.pick(['wolf', 'mud']), lv }, { key: R.pick(weak), lv }, { key: R.pick(weak), lv }];
  const n = fl < 3 ? 2 : fl < 6 ? 3 : 4;
  return Array.from({ length: n }, () => ({ key: R.pick(weak), lv }));
}

// ---------- 仲間（自分＋3 人） ----------
// me：{ key（役職）, lv, eq（技の枠 2 つ）, who（名前） }。mates：[{ id（村人の key）, who, key（役職）, lv }]
//   仲間は全部の技を覚えている（通常モードは育てるモードではない）。技の枠は自分だけ自分で決める
export function member(src, uid) {
  const sk = G.ALLIES[src.key].skills;
  const eq = (src.eq || []).filter((k) => sk.includes(k)).slice(0, G.SLOTS);
  const m = { uid, key: src.key, lv: Math.max(1, Math.min(LV_MAX, src.lv | 0 || 1)), up: {}, known: sk.slice(), eq: eq.length ? eq : sk.slice(0, G.SLOTS), hp: null, who: src.who || G.ALLIES[src.key].name, vid: src.id || null, me: !!src.me };
  m.hp = G.maxHpOf(m);
  return m;
}
// 強さの数字（ためしで直す所）：敵の Lv は階 × FOE_K。仲間は、その挑戦の中だけ GROW 階ごとに Lv +1（負けたら元にもどる）
export const TUNE = { FOE_K: 1.3, GROW: 4 };
export const foeLv = (fl) => Math.max(1, Math.round(fl * TUNE.FOE_K));
export const runLv = (m, fl) => m.lv + Math.floor((fl - 1) / TUNE.GROW);

// 新しい挑戦。mode：'climb'（1 階から）・'boss'（floor の大ボス 1 戦）
export function newClimb(seed, me, mates, { mode = 'climb', floor = 1 } = {}) {
  const team = [member({ ...me, me: true }, 'u1'), ...mates.slice(0, PARTY - 1).map((v, i) => member(v, 'u' + (i + 2)))];
  return { v: 1, mode, seed: String(seed), floor: mode === 'boss' ? floor : 1, phase: 'prebattle', team, pick: team.map((m) => m.uid), bless: [], offer: null, wins: 0, dmg: {}, drops: {}, last: null };
}
// rules.js の形（app.js の戦いの画面がそのまま使える）：今の階を { row, type }
export const nodeOf = (run) => ({ row: run.floor - 1, type: floorType(run.floor) });
// 戦いに出る形。Lv は挑戦の中の伸びを足し、名前はプレイヤーの名前にする
export function fighters(run) {
  const a = run.team.filter((m) => m.hp > 0).map((m, i) => {
    const lv = run.mode === 'boss' ? m.lv : runLv(m, run.floor);
    const f = G.makeFighter({ ...m, lv, hp: m.hp == null ? null : Math.round(m.hp * G.maxHpOf({ ...m, lv }) / G.maxHpOf(m)) }, 'a', i);
    f.name = m.who; return f;
  });
  const e = encounter(run.floor, run.seed).map((x, i) => G.makeFighter(x, 'e', i));
  applyBless(run, a, e);
  return { a, e };
}
// 戦いの種（同じ挑戦・同じ階なら同じ戦い）
export const seedOf = (run) => run.seed + ':fl' + run.floor + ':' + run.wins;

// ---------- ドロップ（いまは端末の中だけ。数字は受け口に移す時もこの表） ----------
export const DROP = {
  stone: { name: 'ストーン', icon: 'gem' },
  shard: { name: '紋章のかけら', icon: 'sparkles' },
  hiden: { name: '秘伝のかけら', icon: 'book-open' },
};
export function rollDrop(run) {
  const R = G.makeRng('drop:' + run.seed + ':' + run.floor + ':' + run.wins), t = floorType(run.floor), out = {};
  const add = (k, n) => { if (n > 0) out[k] = (out[k] || 0) + n; };
  if (t === 'boss') { add('stone', 3); add('shard', 5); add('hiden', 1); }
  else if (t === 'elite') { add('stone', 1); add('shard', 2); }
  else { if (R() < 0.35) add('stone', 1); if (R() < 0.5) add('shard', 1); }
  return out;
}

// 戦いの結果を挑戦にもどす。res：fight() の結果。返す：{ win, dealt:{uid:n}, drop }
export function applyClimb(run, res) {
  const dealt = {};
  for (const f of res.fighters.filter((x) => x.side === 'a')) {
    const m = run.team.find((x) => x.uid === f.uid); if (!m) continue;
    const lv = run.mode === 'boss' ? m.lv : runLv(m, run.floor), mx = G.maxHpOf({ ...m, lv });
    m.hp = Math.round(f.hp * G.maxHpOf(m) / mx); // 伸びる前の HP の大きさにもどして残す
    dealt[m.uid] = f.stats.dealt; run.dmg[m.uid] = (run.dmg[m.uid] || 0) + f.stats.dealt;
  }
  const out = { floor: run.floor, win: res.win, dealt, drop: {} };
  if (!res.win) { run.phase = 'over'; run.last = out; return out; }
  run.wins++;
  out.drop = rollDrop(run);
  for (const [k, n] of Object.entries(out.drop)) run.drops[k] = (run.drops[k] || 0) + n;
  // 倒れた仲間は 20% で起きる。10 階ごとに 30% 回復
  for (const m of run.team) { const mx = G.maxHpOf(m); if (m.hp <= 0) m.hp = Math.round(mx * 0.2); if (run.floor % BLESS_EVERY === 0) m.hp = Math.min(mx, m.hp + Math.round(mx * 0.3)); }
  if (run.mode === 'boss' || run.floor >= FLOOR_MAX) { run.phase = 'clear'; run.last = out; return out; }
  run.phase = run.floor % BLESS_EVERY === 0 ? 'bless' : 'next';
  run.last = out;
  return out;
}
// 次の階へ（恵みをえらんだ後も）
export function nextFloor(run, bless) {
  if (bless && BLESS[bless] && blessCount(run, bless) < BLESS[bless].max) run.bless.push(bless);
  run.floor = Math.min(FLOOR_MAX, run.floor + 1); run.offer = null; run.phase = 'prebattle';
  return run;
}

// ---------- ほかのプレイヤー（村人）から仲間の候補 ----------
// all：村人の一覧（data の villagers）。life：島の Lv。meKey：自分。返す：Lv の高い順のおすすめ（役職ごとにいちばん上の人を先に）
export function mateCandidates(all, life, meKey, n = 12) {
  const lvOf = (v) => (life && life[v.key] && life[v.key].level) || 1;
  const pool = (Array.isArray(all) ? all : []).filter((v) => v && v.key && v.key !== meKey && !String(v.key).startsWith('_') && !v.gone)
    .map((v) => ({ id: v.key, who: v.display || v.name || v.key, key: v.job && JOB_KEYS.includes(v.job) ? v.job : jobOfName(v.key), il: lvOf(v), skin: v.skin }));
  pool.sort((a, b) => b.il - a.il || String(a.id).localeCompare(String(b.id)));
  const out = []; for (const k of JOB_KEYS) { const v = pool.find((x) => x.key === k); if (v) out.push(v); }
  for (const v of pool) { if (out.length >= n) break; if (!out.includes(v)) out.push(v); }
  return out.slice(0, n);
}

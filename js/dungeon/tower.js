// 百階の塔：役職を 1 人えらんで 1 階から。のぼりながら仲間・技・パッシブ・Lv を 3 択で足していく（その回だけの強化）
//   25 階ごとの大ボス・100 階で踏破・負けたら 1 階から（floors.js の applyClimb）。
//   相性（コンボ）：パッシブの型（tag）と、持っている技の型が合うと、そのパッシブが 1.5 倍に効く。画面には出さない（自分で見つける）
import * as G from './rules.js';
import { TREE, recSkills } from './skills20.js';

export const TW_LV0 = 8;            // はじめの Lv
export const TW_LVUP = 2;           // 「Lv アップ」で上がる量
export const TW_ALLY_AT = [2, 5, 9]; // この階のあとは仲間えらび（4 人まで）
export const TW_JOBS = ['sword', 'knight', 'mage', 'bow', 'cleric', 'hex'];
export const COMBO = 1.5;

// 技の型（相性のもと）
export function skillTags(s) {
  const S = G.SKILLS[s]; if (!S) return [];
  const t = new Set();
  for (const [k] of S.st || []) { if (k === 'poison') t.add('poison'); const X = G.STATUS[k]; if (X && !X.good) t.add('debuff'); if (X && X.good) t.add('buff'); }
  for (const [k] of S.selfst || []) { if (k === 'guard' || k === 'taunt') t.add('guard'); else if (G.STATUS[k] && G.STATUS[k].good) t.add('buff'); }
  if (S.heal || S.revive) t.add('heal');
  if (S.shield) t.add('guard');
  if ((S.hits || 1) > 1 || S.target === 'all') t.add('multi');
  return [...t];
}

// パッシブ：name・いつ・何が起きる（1 行ずつ）。on(f, k)：k は相性の倍（1 か COMBO）
export const PASSIVE = {
  p_edge: { name: '鋭い刃', icon: 'sword#e05a48', when: 'いつも', d: '攻撃 +15%', on: (f, k) => { f.atkMul = (f.atkMul || 1) * (1 + 0.15 * k); } },
  p_crit: { name: '急所ねらい', icon: 'crosshair#e0a020', when: 'いつも', d: '会心率 +12%', tag: 'multi', on: (f, k) => { f.critAdd = (f.critAdd || 0) + 0.12 * k; } },
  p_critd: { name: '会心の一撃', icon: 'star#e0a020', when: '会心の時', d: '会心のダメージ +35%', tag: 'multi', on: (f, k) => { f.critMul = (f.critMul || 1) * (1 + 0.35 * k); } },
  p_back: { name: '背水', icon: 'flame#e05a48', when: 'HP が半分より下', d: '攻撃 +35%', on: (f, k) => { f.lowAtk = (f.lowAtk || 0) + 0.35 * k; } },
  p_last: { name: '不屈', icon: 'heart#e05a48', when: '倒れそうな時', d: '1 回だけ HP 1 で耐える', on: (f) => { f.endure = true; } },
  p_vamp: { name: '吸血', icon: 'droplet#c03050', when: '攻撃した時', d: '与えたダメージの 8% 回復', tag: 'multi', on: (f, k) => { f.drainAll = (f.drainAll || 0) + 0.08 * k; } },
  p_boss: { name: '大物狩り', icon: 'skull#9a4ee0', when: '大ボスに', d: 'ダメージ +25%', on: (f, k) => { f.bossx = (f.bossx || 0) + 0.25 * k; } },
  p_first: { name: '先手', icon: 'zap#e0a020', when: '戦いの始め', d: '番が早く来る', on: (f) => { f.g0 = Math.min(90, (f.g0 || 0) + 40); } },
  p_wind: { name: '疾風', icon: 'wind#4cb8a0', when: 'いつも', d: '速さ +15%', on: (f, k) => { f.spdMul = (f.spdMul || 1) * (1 + 0.15 * k); } },
  p_stack: { name: '積み上げ', icon: 'triple#3a7ad8', when: '自分の番ごと', d: '攻撃・防御 +1%', on: (f) => { f.stack = true; } },
  p_wall: { name: '鉄壁', icon: 'shield#3a7ad8', when: '戦いの始め', d: 'HP 20% のシールド', tag: 'guard', on: (f, k) => { f.sh = (f.sh || 0) + Math.round(f.maxHp * 0.2 * k); } },
  p_stone: { name: '不動', icon: 'lock#3a7ad8', when: '3 回攻撃を受けた時', d: 'HP 6% のシールド', tag: 'guard', on: (f, k) => { f.hitStack = (f.hitStack || 0) + 0.06 * k; } },
  p_regen: { name: '再生', icon: 'heart#4cb85c', when: '自分の番ごと', d: 'HP 4% 回復', tag: 'guard', on: (f, k) => { f.regen = (f.regen || 0) + 0.04 * k; } },
  p_thick: { name: '頑丈', icon: 'shield#888888', when: 'いつも', d: '受けるダメージ -10%', tag: 'guard', on: (f, k) => { f.defMul = (f.defMul || 1) * (1 - 0.1 * k); } },
  p_bossdef: { name: '大物受け', icon: 'moon#3a7ad8', when: '大ボスから', d: '受けるダメージ -15%', tag: 'guard', on: (f, k) => { f.bossDef = (f.bossDef || 1) * (1 - 0.15 * k); } },
  p_venom: { name: '毒の名人', icon: 'droplet#86e85a', when: '毒を与えた時', d: '毒のダメージ +60%', tag: 'poison', on: (f, k) => { f.poisonMul = (f.poisonMul || 1) * (1 + 0.6 * k); } },
  p_long: { name: '長い呪い', icon: 'web#9a4ee0', when: '弱らせた時', d: '弱い状態が 1 番長く続く', tag: 'debuff', on: (f, k) => { f.stPlus = (f.stPlus || 0) + (k > 1 ? 2 : 1); } },
  p_heal: { name: '癒しの手', icon: 'cross#4cb85c', when: '回復した時', d: '回復量 +25%', tag: 'heal', on: (f, k) => { f.healMul = (f.healMul || 1) * (1 + 0.25 * k); } },
  p_rain: { name: '恵みの雨', icon: 'sparkles#4cb85c', when: 'よい状態を受けた時', d: 'HP 3% 回復', tag: 'buff', on: (f, k) => { f.buffHeal = (f.buffHeal || 0) + 0.03 * k; } },
  p_mourn: { name: '弔い', icon: 'moon#888888', when: '仲間が倒れた時', d: '攻撃と速さ +25%', on: (f, k) => { f.mourn = (f.mourn || 0) + 0.25 * k; } },
};

// 相性：パッシブの型が、その人の持っている技のどれかの型と合う
export const comboOf = (m, p) => { const P = PASSIVE[p]; return P && P.tag && (m.eq || []).some((s) => skillTags(s).includes(P.tag)) ? COMBO : 1; };
// 戦いの前に、塔の仲間のパッシブを付ける
export function applyPassives(run, a) {
  for (const f of a) { const m = run.team.find((x) => x.uid === f.uid); if (!m) continue; for (const p of m.ps || []) if (PASSIVE[p]) PASSIVE[p].on(f, comboOf(m, p)); }
}

// 塔の仲間を作る
export function towerMember(key, lv, uid, who, me = false) {
  const m = { uid, key, lv, up: {}, known: [], eq: recSkills(key, Math.min(50, lv)).slice(0, G.SLOTS), ps: [], hp: null, who: who || G.ALLIES[key].name, vid: null, me };
  m.hp = G.maxHpOf(m);
  return m;
}
export const avgLv = (run) => Math.max(1, Math.round(run.team.reduce((s, m) => s + m.lv, 0) / Math.max(1, run.team.length)));

// 3 択（種で決まる）
export function rollPick(run) {
  const R = G.makeRng('tw:' + run.seed + ':' + run.floor + ':' + run.wins);
  const take = (arr) => arr.splice(R.int(arr.length), 1)[0];
  if (run.team.length < 4 && TW_ALLY_AT.includes(run.floor)) {
    const pool = TW_JOBS.filter((k) => !run.team.some((m) => m.key === k)), out = [];
    while (out.length < 3 && pool.length) out.push({ type: 'ally', key: take(pool), lv: avgLv(run) });
    return out;
  }
  const ps = [], ls = [], lv = [];
  for (const m of run.team) {
    for (const p of Object.keys(PASSIVE)) if (!(m.ps || []).includes(p)) ps.push({ type: 'ps', uid: m.uid, p });
    for (const s of TREE[m.key] || []) if (!m.eq.includes(s) && G.SKILLS[s]) ls.push({ type: 'learn', uid: m.uid, sk: s, out: m.eq.length >= G.SLOTS ? m.eq[R.int(m.eq.length)] : null });
    lv.push({ type: 'lv', uid: m.uid, n: TW_LVUP });
  }
  const out = [];
  if (ps.length) out.push(take(ps));
  if (ls.length) out.push(take(ls));
  const rest = R() < 0.5 && ps.length ? ps : lv.length ? lv : ps;
  if (rest.length) out.push(take(rest));
  return out;
}
// 受けとる
export function takePick(run, o) {
  if (!o) return run;
  const m = o.uid && run.team.find((x) => x.uid === o.uid);
  if (o.type === 'ally' && run.team.length < 4) { const n = Math.max(...run.team.map((x) => +String(x.uid).slice(1) || 0)) + 1; run.team.push(towerMember(o.key, o.lv, 'u' + n)); }
  else if (o.type === 'ps' && m && !(m.ps || []).includes(o.p)) m.ps = (m.ps || []).concat(o.p);
  else if (o.type === 'learn' && m && !m.eq.includes(o.sk)) { const i = o.out ? m.eq.indexOf(o.out) : -1; if (i >= 0) m.eq[i] = o.sk; else if (m.eq.length < G.SLOTS) m.eq.push(o.sk); else m.eq[m.eq.length - 1] = o.sk; }
  else if (o.type === 'lv' && m) { const was = G.maxHpOf(m); m.lv += o.n || TW_LVUP; if (m.hp > 0) m.hp += G.maxHpOf(m) - was; }
  run.offer = null;
  return run;
}

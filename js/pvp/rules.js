// 対戦（pvp.html・ためし。管理者だけ）の決まり。DOM を使わない（tests/pvp_tests.js からも読む。あとで受け口に移す時もこのまま使える）。
//   1 対 1。毎ターン、ふたりが同時に「攻撃・ガード・スキル」から 1 つえらび、いっしょに出す（読み合い）。
//     攻撃：ガードされるとパリィ（ダメージ 0。ガードした方が はね返す）。
//     ガード：攻撃をパリィする。スキルにはくずされる（そのまま当たる）。2 ターン続けては使えない。
//     スキル：攻撃の CD_POW 倍。使うと SKILL_CD ターン待つ。はじめは SKILL_CD0 ターン待つ。
//   ふたりとも当てる時は、速い方から（同じ速さは乱数）。先に倒れたら、倒れた方は動けない。TURN_MAX ターンで決まらない時は残り HP の割合。
//   強さは冒険と同じ数（js/dungeon/rules.js の makeFighter＝役職・役職 Lv）＋紋章・冒険の装備・ストーン（js/dungeon/kit.js の applyKit）。
import * as G from '../dungeon/rules.js';
import * as K from '../dungeon/kit.js';
import { JOB, JOB_KEYS } from '../jobs/data.js';

export const ACTS = ['atk', 'guard', 'skill'];
export const ACT = {
  atk: { name: '攻撃', icon: 'sword' },
  guard: { name: 'ガード', icon: 'shield' },
  skill: { name: 'スキル', icon: 'zap' },
};
export const POW = 1.2;        // 1 回の攻撃の強さ（攻撃力 × これ）
export const SKILL_POW = 2.2;  // スキルは攻撃の何倍
export const PARRY_POW = 0.6;  // パリィのはね返し（ガードした方の攻撃 × これ）
export const SKILL_CD = 3;     // スキルを使ったあと待つターン
export const SKILL_CD0 = 2;    // はじめに待つターン
export const TURN_MAX = 30;
export const defCut = (def) => Math.max(0, def) / (Math.max(0, def) + 300); // 冒険と同じ：防御 100 で 25% へる

// 役職ごとの技の名前と、舞台（js/dungeon/stage3d.js の perform）で使う動き。魔法陣の出る動きは舞台の plain で消す
export const MOVES = {
  sword: { atk: 'atk_sword', skill: 'dash', sname: '突進斬り' },
  knight: { atk: 'atk_knight', skill: 'bash', sname: '盾うち' },
  mage: { atk: 'atk_mage', skill: 'fire', sname: '火の玉' },
  bow: { atk: 'atk_bow', skill: 'pierce', sname: '貫く矢' },
  cleric: { atk: 'atk_cleric', skill: 'holyblade', sname: '光の一撃' }, // 十字の形は使わない（光の柱と大振り）
  hex: { atk: 'atk_hex', skill: 'cbreak', sname: '鎧くだき' },
};

export const makeRng = G.makeRng;

// 戦う形。kit：{ emb, embStar, forge, wear, arm, play }（冒険の myKit と同じ形。無くてもよい）
export function makeFighter({ side = 'a', name = '', job = 'sword', lv = 10, kit = null, look = null } = {}) {
  const key = JOB_KEYS.includes(job) ? job : 'sword', L = Math.max(1, Math.min(K.LV_MAX, lv | 0 || 1));
  const f = G.makeFighter({ key, lv: L, eq: [] }, 'a', 0);
  if (kit) K.applyKit(f, [f], kit);
  const phys = f.patk >= f.matk;
  return {
    side, name: String(name || JOB[key].name), job: key, lv: L, look: look || { kind: 'villager', skin: JOB[key].skin, gear: key },
    maxHp: f.maxHp, hp: f.maxHp, atk: Math.max(f.patk, f.matk) * (f.atkMul || 1), phys, pdef: f.pdef, mdef: f.mdef,
    spd: f.spd * (f.spdMul || 1), crit: G.CRIT0 + (key === 'bow' ? G.CRIT_HAWK : 0) + (f.critAdd || 0), critMul: G.CRIT_MUL * (f.critMul || 1),
    defMul: f.defMul || 1, sh: Math.max(0, Math.round(f.sh || 0)), regen: f.regen || 0, lowAtk: f.lowAtk || 0, endure: !!f.endure, drain: f.drainAll || 0,
    cd: SKILL_CD0, guarded: false,
  };
}
export const power = (f) => Math.round(f.maxHp + f.atk * 6 + (f.pdef + f.mdef) / 2); // 強さのめやす（えらぶ画面の数）

export function newBattle(a, b, seed = 1) { return { a: { ...a, side: 'a' }, b: { ...b, side: 'b' }, turn: 0, over: false, winner: null, seed: String(seed) }; }
export const other = (s) => (s === 'a' ? 'b' : 'a');
// 今えらべる行動
export function legal(f) { return ACTS.filter((k) => (k === 'guard' ? !f.guarded : k === 'skill' ? f.cd <= 0 : true)); }
export const fix = (f, act) => (legal(f).includes(act) ? act : 'atk'); // えらべない行動は攻撃にする（通信のずれ・ずるの時も）

// ダメージ：攻撃力 × 強さ × ゆらぎ × 会心 × （1 − 守り）× 受ける倍。最低 1
export function damage(u, v, pow, rng) {
  let a = u.atk * pow * POW;
  if (u.lowAtk && u.hp < u.maxHp * 0.5) a *= 1 + u.lowAtk;
  const crit = rng() < Math.min(0.9, u.crit);
  a *= 0.9 + rng() * 0.2;
  if (crit) a *= u.critMul;
  a *= (1 - defCut(u.phys ? v.pdef : v.mdef)) * v.defMul;
  return { dmg: Math.max(1, Math.round(a)), crit };
}
function hurt(v, dmg, ev) {
  let sh = 0;
  if (v.sh > 0) { sh = Math.min(v.sh, dmg); v.sh -= sh; dmg -= sh; }
  if (v.endure && dmg >= v.hp && v.hp > 1) { v.endure = false; dmg = v.hp - 1; ev.push({ t: 'endure', who: v.side }); }
  v.hp = Math.max(0, v.hp - dmg);
  return { taken: dmg, sh };
}

// 1 ターン：S（newBattle）・acts（{ a, b }）・rng。S を進めて、画面で順に見せる出来事を返す
//   { t: 'pick', a, b }（ふたりの行動）・{ t: 'hit', from, to, act（atk・skill・counter）, dmg, crit, brk（ガードをくずした）, sh, hp }
//   { t: 'parry', by, from }・{ t: 'heal', who, amt, hp }・{ t: 'endure', who }・{ t: 'down', who }・{ t: 'end', winner（a・b・draw） }
export function resolveTurn(S, acts, rng) {
  const ev = []; if (S.over) return ev;
  S.turn++;
  const act = { a: fix(S.a, acts && acts.a), b: fix(S.b, acts && acts.b) };
  ev.push({ t: 'pick', a: act.a, b: act.b, turn: S.turn });
  // 速い方から（同じなら乱数）。ガードは構えるだけなので動きの順に入らない
  const tie = rng() < 0.5;
  const order = ['a', 'b'].filter((s) => act[s] !== 'guard').sort((x, y) => S[y].spd - S[x].spd || (tie ? (x === 'a' ? -1 : 1) : (x === 'a' ? 1 : -1)));
  for (const s of order) {
    const u = S[s], v = S[other(s)];
    if (u.hp <= 0 || v.hp <= 0) break;
    if (act[s] === 'atk' && act[v.side] === 'guard') {
      ev.push({ t: 'parry', by: v.side, from: s });
      const r = damage(v, u, PARRY_POW, rng), h = hurt(u, r.dmg, ev);
      ev.push({ t: 'hit', from: v.side, to: s, act: 'counter', dmg: h.taken, sh: h.sh, crit: r.crit, brk: false, hp: u.hp });
      if (u.hp <= 0) ev.push({ t: 'down', who: s });
      continue;
    }
    const r = damage(u, v, act[s] === 'skill' ? SKILL_POW : 1, rng), h = hurt(v, r.dmg, ev);
    ev.push({ t: 'hit', from: s, to: v.side, act: act[s], dmg: h.taken, sh: h.sh, crit: r.crit, brk: act[s] === 'skill' && act[v.side] === 'guard', hp: v.hp });
    if (u.drain && h.taken > 0 && u.hp > 0) { const amt = Math.min(u.maxHp - u.hp, Math.max(1, Math.round(h.taken * u.drain))); if (amt > 0) { u.hp += amt; ev.push({ t: 'heal', who: s, amt, hp: u.hp }); } }
    if (v.hp <= 0) ev.push({ t: 'down', who: v.side });
  }
  // ターンの終わり：スキルの待ち・続けてガードの印・少しずつ回復
  for (const s of ['a', 'b']) {
    const f = S[s];
    f.cd = act[s] === 'skill' ? SKILL_CD : Math.max(0, f.cd - 1);
    f.guarded = act[s] === 'guard';
    if (f.hp > 0 && f.regen && f.hp < f.maxHp) { const amt = Math.min(f.maxHp - f.hp, Math.max(1, Math.round(f.maxHp * f.regen))); f.hp += amt; ev.push({ t: 'heal', who: s, amt, hp: f.hp }); }
  }
  const w = winnerOf(S);
  if (w) { S.over = true; S.winner = w; ev.push({ t: 'end', winner: w }); }
  return ev;
}
export function winnerOf(S) {
  const da = S.a.hp <= 0, db = S.b.hp <= 0;
  if (da && db) return 'draw';
  if (da) return 'b';
  if (db) return 'a';
  if (S.turn >= TURN_MAX) { const ra = S.a.hp / S.a.maxHp, rb = S.b.hp / S.b.maxHp; return Math.abs(ra - rb) < 1e-9 ? 'draw' : ra > rb ? 'a' : 'b'; }
  return null;
}

// 相手の村人（NPC）。見た目は島の村人のスキン（作った呼び名。実在の人の名前は使わない）
//   lvAdd：自分の Lv からの差・mul：数の倍（装備のかわり）・smart：読み（0＝気まぐれ〜1＝よく読む）
export const NPCS = [
  { id: 'momo', name: 'けいこ相手のモモ', job: 'cleric', skin: 88, rank: 1, lvAdd: -4, mul: 0.85, smart: 0.15 },
  { id: 'sora', name: '浜の剣士ソラ', job: 'sword', skin: 12, rank: 2, lvAdd: 0, mul: 1, smart: 0.5 },
  { id: 'rin', name: '森の弓使いリン', job: 'bow', skin: 57, rank: 2, lvAdd: 1, mul: 1, smart: 0.55 },
  { id: 'gai', name: '港の騎士ガイ', job: 'knight', skin: 21, rank: 3, lvAdd: 5, mul: 1.15, smart: 0.85 },
];
export const RANK = { 1: 'よわい', 2: 'ふつう', 3: 'つよい' };
export function npcFighter(n, myLv) {
  const f = makeFighter({ side: 'b', name: n.name, job: n.job, lv: Math.max(1, (myLv | 0) + n.lvAdd), look: { kind: 'villager', skin: n.skin, gear: n.job } });
  f.maxHp = f.hp = Math.round(f.maxHp * n.mul); f.atk *= n.mul;
  return f;
}
// NPC の読み：相手（自分の敵）がスキルを使えるならガードしない・相手がさっきガードしたなら今は攻撃が通る、など。
//   smart の割合で読み、残りは気まぐれ。返すのは 'atk'・'guard'・'skill'
export function npcPick(me, foe, smart, rng) {
  const L = legal(me);
  if (rng() >= smart) return L[Math.floor(rng() * L.length)];
  if (L.includes('skill') && (foe.guarded || rng() < 0.7)) return 'skill'; // 相手はガードできない・スキルは強い
  if (foe.cd <= 0 && L.includes('guard') === false) return 'atk';
  if (foe.cd <= 0) return rng() < 0.75 ? 'atk' : 'guard'; // 相手のスキルにガードはくずされる
  if (foe.guarded) return 'atk'; // 相手はガードを続けられない
  return L.includes('guard') && rng() < 0.55 ? 'guard' : 'atk'; // 相手は攻撃しか強い手がない：パリィをねらう
}
export const canPlay = ({ local, staff }) => !!(local || staff); // 管理者（staff）と手元の確かめだけ

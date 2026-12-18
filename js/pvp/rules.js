// 対戦（pvp.html・ためし。管理者だけ）の決まり：リアルタイムの 3D 乱闘アクション。DOM を使わない（tests/pvp_tests.js からも読む）。
//   横から見た足場の上で 1 対 1。動く・2 段ジャンプ・しゃがむ・よける・弱い攻撃（連打）・強い攻撃（方向で変わる）・空中の攻撃・職業のスキル・ガード。
//   当たるとダメージの % がたまり、たまるほど遠くへ飛ぶ。場外（ふっとびライン）に出たらストック −1。ストック 3・時間 3 分。
//   1 コマは 1/60 秒（step）。入力は { mx, my, jump, atk, strong, skill, guard }（押している間 true。押した瞬間は前のコマとの差で見る）。
//   入力を作る所（人の操作・NPC・あとで通信）は js/pvp/opponent.js。決まりは どちらの入力でも同じに動く。
//   強さは冒険と同じ数（js/dungeon/rules.js の makeFighter＝役職・役職 Lv）＋紋章・冒険の装備・ストーン（js/dungeon/kit.js の applyKit）から、
//   技の強さ（pow）・重さ（weight）・走る速さ（spdMul）に直す（差は小さめ。腕前で勝てるように）。
import * as G from '../dungeon/rules.js';
import * as K from '../dungeon/kit.js';
import { JOB, JOB_KEYS } from '../jobs/data.js';

export const DT = 1 / 60;
export const STOCKS = 3;
export const TIME = 180; // 秒
// 足場：まん中の大きな足場（下と横からは入れない）と、上の 2 つのうすい足場（下から通りぬけ・↓で下りる）
export const STAGE = {
  main: { x0: -7, x1: 7, y: 0, bottom: -2.2 },
  plats: [{ x0: -5.2, x1: -2.2, y: 3.1 }, { x0: 2.2, x1: 5.2, y: 3.1 }],
  blast: { x: 16, top: 13, bottom: -8 }, // ここより外は場外
  spawn: { a: -3.5, b: 3.5, y: 0 },
};
export const BODY = { w: 0.42, h: 1.8, crouch: 1.05 }; // 体の当たり（半分の幅・背の高さ・しゃがんだ高さ）
export const PHYS = { grav: 40, fall: 16, ffall: 23, run: 7, air: 6, jump: 14, jump2: 12.5, accel: 60, airAccel: 32, fric: 38, drag: 2.4 };
export const SHIELD = { max: 50, regen: 9, drain: 14, stun: 1.8 };

// 技：t0 出始め・t1 当たりの終わり・t2 動ける・dmg ダメージ %・base/grow 吹っ飛び（基本・% でふえる分）・ang 飛ぶ角度（前が 0°・上が 90°）
//   box：当たりの丸（x 前へ・y 上へ・r 半径）。both：前とうしろの両方。lunge：前へ出る速さ。vy：上へ出る速さ。proj：飛び道具。armor：出始めはひるまない
const M = (o) => ({ t0: 0.05, t1: 0.1, t2: 0.25, dmg: 3, base: 2, grow: 0.03, ang: 45, box: { x: 0.8, y: 1.1, r: 0.55 }, ...o });
export const MOVES = {
  jab: M({ name: '弱', dmg: 3, base: 1.6, grow: 0.015, ang: 70, t0: 0.04, t1: 0.09, t2: 0.2, box: { x: 0.8, y: 1.2, r: 0.55 } }),
  jab3: M({ name: '弱（しめ）', dmg: 5, base: 4.2, grow: 0.07, ang: 40, t0: 0.07, t1: 0.13, t2: 0.36, box: { x: 0.9, y: 1.15, r: 0.62 } }),
  fs: M({ name: '横の強', dmg: 13, base: 5.5, grow: 0.19, ang: 38, t0: 0.22, t1: 0.3, t2: 0.62, lunge: 3, box: { x: 1.1, y: 1.1, r: 0.72 } }),
  us: M({ name: '上の強', dmg: 12, base: 6, grow: 0.17, ang: 86, t0: 0.16, t1: 0.28, t2: 0.56, box: { x: 0.25, y: 2.15, r: 0.8 } }),
  ds: M({ name: '下の強', dmg: 10, base: 5, grow: 0.15, ang: 20, t0: 0.14, t1: 0.22, t2: 0.5, both: true, box: { x: 0.95, y: 0.35, r: 0.6 } }),
  fair: M({ name: '空中', dmg: 8, base: 3.5, grow: 0.11, ang: 40, t0: 0.08, t1: 0.2, t2: 0.38, air: true, box: { x: 0.9, y: 1.0, r: 0.68 } }),
  uair: M({ name: '空中の上', dmg: 7, base: 3.5, grow: 0.1, ang: 84, t0: 0.07, t1: 0.18, t2: 0.34, air: true, box: { x: 0.15, y: 2.05, r: 0.72 } }),
  dair: M({ name: '空中の下', dmg: 10, base: 3, grow: 0.12, ang: -75, t0: 0.12, t1: 0.22, t2: 0.45, air: true, box: { x: 0.1, y: -0.05, r: 0.62 } }),
  rise: M({ name: '上昇', dmg: 5, base: 4, grow: 0.05, ang: 80, t0: 0.06, t1: 0.3, t2: 0.5, vy: 17, rise: true, box: { x: 0.3, y: 1.6, r: 0.72 } }),
  // 職業のスキル（冒険の職業に合わせる）
  sk_sword: M({ name: '突進斬り', dmg: 9, base: 4.5, grow: 0.14, ang: 35, t0: 0.1, t1: 0.32, t2: 0.55, lunge: 13, box: { x: 0.95, y: 1.1, r: 0.66 }, cd: 0.9 }),
  sk_knight: M({ name: '盾うち', dmg: 11, base: 6.2, grow: 0.15, ang: 30, t0: 0.16, t1: 0.3, t2: 0.62, lunge: 8, armor: true, box: { x: 0.85, y: 1.1, r: 0.7 }, cd: 1.1 }),
  sk_bow: M({ name: '矢', dmg: 5, base: 2.6, grow: 0.06, ang: 22, t0: 0.12, t1: 0.13, t2: 0.36, proj: { v: 19, r: 0.3, life: 0.8, kind: 'arrow' }, cd: 0.45 }),
  sk_mage: M({ name: '火の玉', dmg: 9, base: 4, grow: 0.12, ang: 40, t0: 0.18, t1: 0.19, t2: 0.5, proj: { v: 10, r: 0.45, life: 1.4, kind: 'fire' }, cd: 1.0 }),
  sk_hex: M({ name: '呪いの玉', dmg: 7, base: 3, grow: 0.1, ang: 30, t0: 0.16, t1: 0.17, t2: 0.46, proj: { v: 7.5, r: 0.5, life: 1.8, kind: 'hex' }, cd: 1.0 }),
  sk_cleric: M({ name: '光の一撃', dmg: 12, base: 5, grow: 0.17, ang: 45, t0: 0.26, t1: 0.36, t2: 0.66, heal: 4, box: { x: 1.0, y: 1.3, r: 0.95 }, cd: 1.0 }),
};
export const SKILL_OF = { sword: 'sk_sword', knight: 'sk_knight', bow: 'sk_bow', mage: 'sk_mage', hex: 'sk_hex', cleric: 'sk_cleric' };
export const skillOf = (job) => SKILL_OF[job] || 'sk_sword';

export const makeRng = G.makeRng;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

// 戦う形。kit：{ emb, embStar, forge, wear, arm, play }（冒険の myKit と同じ形。無くてもよい）
export function makeFighter({ side = 'a', name = '', job = 'sword', lv = 10, kit = null, look = null } = {}) {
  const key = JOB_KEYS.includes(job) ? job : 'sword', L = Math.max(1, Math.min(K.LV_MAX, lv | 0 || 1));
  const f = G.makeFighter({ key, lv: L, eq: [] }, 'a', 0);
  if (kit) K.applyKit(f, [f], kit);
  const atk = Math.max(f.patk, f.matk) * (f.atkMul || 1), def = (f.pdef + f.mdef) / 2, spd = f.spd * (f.spdMul || 1);
  const b = G.makeFighter({ key, lv: L, eq: [] }, 'a', 0), atk0 = Math.max(b.patk, b.matk), spd0 = b.spd; // 装備なしと比べる（Lv では変えない：同じ Lv どうしで腕前の勝負）
  return {
    side, name: String(name || JOB[key].name), job: key, lv: L, look: look || { kind: 'villager', skin: JOB[key].skin, gear: key },
    maxHp: f.maxHp, atk, def, spd, sh: Math.max(0, Math.round(f.sh || 0)),
    pow: clamp(1 + (atk / Math.max(1, atk0) - 1) * 0.5, 0.85, 1.3),                                  // 技の強さ（装備で上がる）
    weight: clamp(1 + (key === 'knight' ? 0.12 : key === 'bow' || key === 'mage' ? -0.05 : 0) + (f.maxHp / Math.max(1, b.maxHp) - 1) * 0.3 + (f.sh ? 0.04 : 0), 0.85, 1.3), // 重いほど飛びにくい
    spdMul: clamp(1 + (spd / Math.max(1, spd0) - 1) * 0.5, 0.9, 1.2),
  };
}
export const power = (f) => Math.round(100 * f.pow * f.weight * f.spdMul);

// 吹っ飛びの速さ：基本 ＋ たまった % × ふえ方 ÷ 重さ。たまるほど遠くへ
export const knockback = (mv, pct, weight = 1) => (mv.base * 1.2 + pct * mv.grow * 0.9) / Math.max(0.5, weight);
export const hitstun = (kb) => Math.min(1.4, kb * 0.034);

// 試合を作る
export function newMatch(a, b, { stocks = STOCKS, time = TIME } = {}) {
  const mk = (f, side) => ({
    ...f, side, x: STAGE.spawn[side], y: STAGE.spawn.y, vx: 0, vy: 0, face: side === 'a' ? 1 : -1, ground: true, plat: -1,
    jumps: 1, pct: 0, stocks, kos: 0, falls: 0, st: 'idle', t: 0, mv: null, hitDone: false, jabN: 0, jabT: 0, stun: 0, lag: 0,
    shield: SHIELD.max, inv: 0, dead: 0, helpless: false, drop: 0, cd: 0, prev: {}, crouch: false, spark: 0,
  });
  return { a: mk(a, 'a'), b: mk(b, 'b'), time, t: 0, over: false, winner: null, proj: [], ev: [], frame: 0, start: 1.2 };
}
export const other = (s) => (s === 'a' ? 'b' : 'a');

// 体の当たり（四角）
export function hurtBox(f) { const h = f.crouch ? BODY.crouch : BODY.h; return { x0: f.x - BODY.w, x1: f.x + BODY.w, y0: f.y, y1: f.y + h }; }
// 技の当たり（丸）。both は うしろにも
export function hitCircles(f, mv) {
  const out = [{ x: f.x + mv.box.x * f.face, y: f.y + mv.box.y, r: mv.box.r }];
  if (mv.both) out.push({ x: f.x - mv.box.x * f.face, y: f.y + mv.box.y, r: mv.box.r });
  return out;
}
export function circleHitsBox(c, b) { const nx = clamp(c.x, b.x0, b.x1), ny = clamp(c.y, b.y0, b.y1); return (c.x - nx) ** 2 + (c.y - ny) ** 2 <= c.r * c.r; }

const pressed = (f, inp, k) => !!inp[k] && !f.prev[k];
const onMainX = (x) => x >= STAGE.main.x0 && x <= STAGE.main.x1;
export const offStage = (f) => f.y < STAGE.main.y - 0.4 || f.x < STAGE.main.x0 - 0.2 || f.x > STAGE.main.x1 + 0.2;
export const isOut = (f) => f.x < -STAGE.blast.x || f.x > STAGE.blast.x || f.y < STAGE.blast.bottom || f.y > STAGE.blast.top;

function startMove(S, f, key) {
  const mv = MOVES[key];
  f.st = 'atk'; f.mv = key; f.t = 0; f.hitDone = false;
  if (mv.rise) { f.vy = mv.vy; f.ground = false; f.helpless = true; f.vx = f.face * 2; }
  if (mv.cd) f.cd = mv.cd;
  S.ev.push({ t: 'move', who: f.side, mv: key });
}
function land(f) { f.ground = true; f.jumps = 1; f.helpless = false; f.vy = 0; if (f.st === 'tumble' || f.st === 'hit') { f.st = 'idle'; f.stun = 0; } if (f.st === 'atk' && MOVES[f.mv].air) { f.st = 'idle'; f.mv = null; f.lag = 0.08; } }

// 1 人ぶんの入力を動きにする
function control(S, f, inp, foe) {
  const mx = clamp(+inp.mx || 0, -1, 1), my = clamp(+inp.my || 0, -1, 1);
  f.crouch = false;
  if (f.lag > 0) { f.lag -= DT; return; }
  if (f.st === 'hit' || f.st === 'tumble') { f.stun -= DT; if (f.stun <= 0) { f.st = f.ground ? 'idle' : 'fall'; } else return; }
  if (f.st === 'broken') { f.stun -= DT; if (f.stun <= 0) { f.st = 'idle'; f.shield = SHIELD.max * 0.4; } return; }
  if (f.st === 'dodge') { f.t += DT; if (f.t >= 0.36) { f.st = f.ground ? 'idle' : 'fall'; f.vx = 0; } return; }
  if (f.st === 'atk') {
    const mv = MOVES[f.mv]; f.t += DT;
    if (mv.lunge && f.t >= mv.t0 * 0.6 && f.t <= mv.t1) f.vx = f.face * mv.lunge * (f.ground || mv.air ? 1 : 0.7);
    if (mv.proj && !f.hitDone && f.t >= mv.t0) { f.hitDone = true; S.proj.push({ from: f.side, mv: f.mv, x: f.x + f.face * 0.7, y: f.y + 1.15, vx: f.face * mv.proj.v, r: mv.proj.r, life: mv.proj.life, kind: mv.proj.kind, pow: f.pow }); S.ev.push({ t: 'shoot', who: f.side, kind: mv.proj.kind }); }
    if (!f.ground && !mv.rise) f.vx += mx * PHYS.airAccel * 0.5 * DT; // 空中の技の間も少しだけ動かせる
    if (f.t >= mv.t2) { f.st = f.ground ? 'idle' : 'fall'; f.mv = null; }
    return;
  }
  // ガード（地上）・よける
  if (inp.guard && f.ground) {
    if (Math.abs(mx) > 0.5 && (pressed(f, inp, 'guard') || Math.sign(mx) !== Math.sign(f.prev.mx || 0) && Math.abs(f.prev.mx || 0) < 0.5)) { f.st = 'dodge'; f.t = 0; f.inv = 0.3; f.vx = Math.sign(mx) * 7.5; S.ev.push({ t: 'dodge', who: f.side }); return; }
    if (f.shield > 0) { f.st = 'guard'; f.vx = Math.sign(f.vx) * Math.max(0, Math.abs(f.vx) - PHYS.fric * DT); f.shield = Math.max(0, f.shield - SHIELD.drain * DT); return; }
  }
  if (inp.guard && !f.ground && pressed(f, inp, 'guard') && !f.helpless) { f.st = 'dodge'; f.t = 0; f.inv = 0.3; f.vx = mx * 4; f.vy = Math.max(f.vy, 0) + my * 3; S.ev.push({ t: 'dodge', who: f.side }); return; }
  if (f.st === 'guard') f.st = 'idle';
  // 技
  const dir = my > 0.5 ? 'up' : my < -0.5 ? 'down' : Math.abs(mx) > 0.4 ? 'side' : 'n';
  if (pressed(f, inp, 'skill') && !f.helpless) {
    if (dir === 'up') { if (Math.abs(mx) > 0.1) f.face = Math.sign(mx); return startMove(S, f, 'rise'); } // 上＋スキル：上へ飛び上がる（ふちへ戻る）。使ったら着地まで技とジャンプは使えない
    if (f.cd <= 0) { if (Math.abs(mx) > 0.4) f.face = Math.sign(mx); return startMove(S, f, skillOf(f.job)); }
  }
  if ((pressed(f, inp, 'strong') || pressed(f, inp, 'atk')) && !f.helpless) {
    const strong = pressed(f, inp, 'strong');
    if (!f.ground) return startMove(S, f, dir === 'up' ? 'uair' : dir === 'down' ? 'dair' : 'fair');
    if (strong) { if (dir === 'side') f.face = Math.sign(mx); return startMove(S, f, dir === 'up' ? 'us' : dir === 'down' ? 'ds' : 'fs'); }
    f.jabN = f.jabT > 0 ? f.jabN + 1 : 1; f.jabT = 0.45;
    return startMove(S, f, f.jabN >= 3 ? 'jab3' : 'jab');
  }
  // ジャンプ（2 段まで）
  if (pressed(f, inp, 'jump') && !f.helpless) {
    if (f.ground) { f.vy = PHYS.jump; f.ground = false; f.st = 'jump'; S.ev.push({ t: 'jump', who: f.side }); return; }
    if (f.jumps > 0) { f.jumps--; f.vy = PHYS.jump2; f.vx = mx * PHYS.air * f.spdMul; f.st = 'jump'; S.ev.push({ t: 'jump2', who: f.side }); return; }
  }
  // 動く・しゃがむ・下りる
  if (f.ground) {
    if (my < -0.5 && Math.abs(mx) < 0.5) {
      if (f.plat >= 0 && !((f.prev.my || 0) < -0.5)) { f.drop = 0.25; f.ground = false; f.plat = -1; f.y -= 0.05; f.st = 'fall'; return; }
      f.crouch = true; f.st = 'crouch';
      f.vx = Math.sign(f.vx) * Math.max(0, Math.abs(f.vx) - PHYS.fric * DT);
      return;
    }
    const want = mx * PHYS.run * f.spdMul;
    if (Math.abs(mx) > 0.2) { f.face = Math.sign(mx); f.vx += clamp(want - f.vx, -PHYS.accel * DT, PHYS.accel * DT); f.st = 'run'; }
    else { f.vx = Math.sign(f.vx) * Math.max(0, Math.abs(f.vx) - PHYS.fric * DT); f.st = 'idle'; if (foe && !foe.dead) f.face = foe.x >= f.x ? 1 : -1; } // 止まっている時は相手を向く
  } else {
    const want = mx * PHYS.air * f.spdMul;
    if (Math.abs(mx) > 0.2) f.vx += clamp(want - f.vx, -PHYS.airAccel * DT, PHYS.airAccel * DT);
    if (f.st !== 'jump' || f.vy < 0) f.st = 'fall';
    f.ffall = my < -0.5 && f.vy < 2;
  }
}

// 動かす（重さ・足場・押し合い）
function physics(f) {
  const tumbling = f.st === 'hit' || f.st === 'tumble';
  if (!f.ground) {
    f.vy -= PHYS.grav * DT * (tumbling ? 0.8 : 1);
    const cap = tumbling ? 30 : f.ffall ? PHYS.ffall : PHYS.fall;
    if (f.vy < -cap) f.vy = -cap;
  }
  if (tumbling) f.vx *= Math.exp(-PHYS.drag * DT);
  else if (!f.ground && Math.abs(f.vx) > PHYS.air * 1.6 && !(f.st === 'atk' && MOVES[f.mv] && MOVES[f.mv].lunge)) f.vx *= Math.exp(-4 * DT);
  const px = f.x, py = f.y;
  f.x += f.vx * DT; f.y += f.vy * DT;
  if (f.drop > 0) f.drop -= DT;
  const m = STAGE.main;
  if (f.ground) {
    // 足場の上を歩く。ふちから出たら落ちる（自分で落ちるのも場外）
    const p = f.plat >= 0 ? STAGE.plats[f.plat] : m;
    if (f.x < p.x0 || f.x > p.x1) { f.ground = false; f.plat = -1; if (f.st === 'run' || f.st === 'idle') f.st = 'fall'; }
    else f.y = p.y;
  } else {
    // まん中の足場：上から着地・横と下からは入れない（めり込まない）
    if (f.vy <= 0 && py >= m.y - 1e-6 && f.y < m.y && onMainX(f.x)) { f.y = m.y; f.plat = -1; land(f); }
    else if (f.y < m.y && f.y + BODY.h > m.bottom && f.x + BODY.w > m.x0 && f.x - BODY.w < m.x1) {
      if (py + BODY.h <= m.bottom + 1e-6 && f.vy > 0) { f.y = m.bottom - BODY.h; f.vy = 0; }
      else if (px <= m.x0 - BODY.w + 1e-6 || f.x < 0) { f.x = m.x0 - BODY.w; if (f.vx > 0) f.vx = 0; }
      else { f.x = m.x1 + BODY.w; if (f.vx < 0) f.vx = 0; }
    }
    // うすい足場：落ちてくる時だけ乗る（↓で下りた直後は通る）
    if (!f.ground && f.vy <= 0 && f.drop <= 0) STAGE.plats.forEach((p, i) => { if (!f.ground && py >= p.y - 1e-6 && f.y < p.y && f.x >= p.x0 && f.x <= p.x1) { f.y = p.y; f.plat = i; land(f); } });
  }
}

// 当てる
function strike(S, u, v, mv, dirX, pos) {
  if (v.inv > 0 || v.dead) return false;
  const pow = u.pow || 1, dmg = Math.round(mv.dmg * pow * 10) / 10;
  if (v.st === 'guard') { // ガード中はどちらから来ても受ける（盾が減る・少し押される）
    v.shield -= dmg * 1.3; v.vx = dirX * Math.min(6, 2 + dmg * 0.3); u.lag = Math.max(u.lag, 0.05);
    S.ev.push({ t: 'block', who: v.side, by: u.side, x: pos.x, y: pos.y });
    if (v.shield <= 0) { v.shield = 0; v.st = 'broken'; v.stun = SHIELD.stun; v.vy = 9; v.ground = false; S.ev.push({ t: 'break', who: v.side }); }
    return true;
  }
  v.pct = Math.min(999, v.pct + dmg);
  if (mv.heal && u.pct > 0) u.pct = Math.max(0, u.pct - mv.heal);
  const armored = v.st === 'atk' && MOVES[v.mv] && MOVES[v.mv].armor && v.t < MOVES[v.mv].t1 && mv.dmg < 10;
  if (armored) { S.ev.push({ t: 'hit', who: v.side, by: u.side, dmg, kb: 0, x: pos.x, y: pos.y, armor: true, mv: mv.name }); return true; }
  const kb = knockback(mv, v.pct, v.weight), a = (mv.ang * Math.PI) / 180;
  v.vx = Math.cos(a) * kb * Math.sign(dirX || 1); v.vy = Math.sin(a) * kb;
  if (v.ground && v.vy < 0) v.vy = -v.vy * 0.6; // 地上で下へ打たれたら少しはねる
  if (v.vy > 0.5) { v.ground = false; v.plat = -1; }
  v.st = kb > 9 ? 'tumble' : 'hit'; v.stun = hitstun(kb); v.mv = null; v.crouch = false; v.helpless = false;
  v.face = -Math.sign(dirX || 1); // 打たれた方を向く
  const stop = Math.min(0.14, 0.04 + dmg * 0.006); u.lag = Math.max(u.lag, stop * 0.6); v.lag = Math.max(v.lag, stop);
  v.lastHit = S.t;
  S.ev.push({ t: 'hit', who: v.side, by: u.side, dmg, kb, x: pos.x, y: pos.y, mv: mv.name, big: kb > 14 });
  return true;
}

function hits(S) {
  for (const s of ['a', 'b']) {
    const u = S[s], v = S[other(s)];
    if (u.st !== 'atk' || u.hitDone || u.dead) continue;
    const mv = MOVES[u.mv];
    if (mv.proj || u.t < mv.t0 || u.t > mv.t1) continue;
    const hb = hurtBox(v);
    for (const c of hitCircles(u, mv)) if (circleHitsBox(c, hb)) { if (strike(S, u, v, mv, c.x >= u.x ? 1 : -1, c)) { u.hitDone = true; break; } }
  }
  // 飛び道具
  for (const p of S.proj) {
    p.x += p.vx * DT; p.life -= DT;
    const v = S[other(p.from)], u = S[p.from];
    if (p.life > 0 && !v.dead && circleHitsBox(p, hurtBox(v))) { strike(S, u, v, MOVES[p.mv], Math.sign(p.vx), p); p.life = 0; }
    if (p.x < -STAGE.blast.x || p.x > STAGE.blast.x) p.life = 0;
  }
  S.proj = S.proj.filter((p) => p.life > 0);
}

// 1 コマ進める。inputs：{ a, b }（それぞれ入力）。出来事は S.ev にたまる（画面が読んで消す）
export function step(S, inputs = {}) {
  if (S.over) return S;
  S.frame++;
  if (S.start > 0) { S.start -= DT; for (const s of ['a', 'b']) S[s].prev = { ...(inputs[s] || {}) }; return S; }
  S.t += DT; S.time = Math.max(0, S.time - DT);
  for (const s of ['a', 'b']) {
    const f = S[s], inp = inputs[s] || {};
    if (f.inv > 0) f.inv -= DT; if (f.cd > 0) f.cd -= DT; if (f.jabT > 0) f.jabT -= DT;
    if (f.st !== 'guard' && f.st !== 'broken') f.shield = Math.min(SHIELD.max, f.shield + SHIELD.regen * DT);
    if (f.dead > 0) { f.dead -= DT; if (f.dead <= 0) respawn(f); f.prev = { ...inp }; continue; }
    control(S, f, inp, S[other(s)]);
    f.prev = { ...inp };
  }
  for (const s of ['a', 'b']) { const f = S[s]; if (!f.dead && !(f.lag > 0)) physics(f); } // 当たった瞬間は少し止まる（ヒットストップ）
  push(S.a, S.b);
  hits(S);
  for (const s of ['a', 'b']) {
    const f = S[s];
    if (!f.dead && isOut(f)) {
      f.stocks--; f.falls++; S[other(s)].kos++; f.dead = f.stocks > 0 ? 1.3 : 99; f.pct = 0; f.vx = f.vy = 0; f.st = 'out'; f.mv = null;
      S.ev.push({ t: 'ko', who: s, self: !(f.lastHit >= 0 && S.t - f.lastHit < 3), x: clamp(f.x, -STAGE.blast.x, STAGE.blast.x), y: clamp(f.y, STAGE.blast.bottom, STAGE.blast.top), left: f.stocks });
    }
  }
  const w = winnerOf(S);
  if (w) { S.over = true; S.winner = w; S.ev.push({ t: 'end', winner: w }); }
  return S;
}
function respawn(f) {
  f.dead = 0; f.x = 0; f.y = 6; f.vx = 0; f.vy = 0; f.ground = false; f.plat = -1; f.st = 'fall'; f.inv = 2; f.jumps = 1; f.helpless = false; f.pct = 0; f.shield = SHIELD.max; f.mv = null; f.lag = 0;
}
// ふたりが重ならないよう、横に押し合う（すり抜けない）
function push(a, b) {
  if (a.dead || b.dead) return;
  const dx = b.x - a.x, need = BODY.w * 2 * 1.2; // 体の幅＋腕の分（見た目でも重ならない）
  if (Math.abs(dx) < need && a.y < b.y + BODY.h * 0.8 && b.y < a.y + BODY.h * 0.8) {
    const s = dx === 0 ? (a.side === 'a' ? 1 : -1) : Math.sign(dx), o = (need - Math.abs(dx)) / 2;
    const fixX = (f, d) => { const nx = f.x + d; if (f.ground && f.plat < 0 && !onMainX(nx)) return; f.x = nx; };
    fixX(a, -s * o); fixX(b, s * o);
  }
}
export function winnerOf(S) {
  const da = S.a.stocks <= 0, db = S.b.stocks <= 0;
  if (da && db) return 'draw';
  if (da) return 'b';
  if (db) return 'a';
  if (S.time <= 0) {
    if (S.a.stocks !== S.b.stocks) return S.a.stocks > S.b.stocks ? 'a' : 'b';
    if (Math.abs(S.a.pct - S.b.pct) < 0.05) return 'draw';
    return S.a.pct < S.b.pct ? 'a' : 'b';
  }
  return null;
}

// 相手の村人（NPC）。見た目は島の村人のスキン（作った呼び名。実在の人の名前は使わない）
//   rank：強さ 3 段階（よみの速さ・ガード・ふちから戻る・決め技のねらい）。lvAdd：自分の Lv からの差
export const NPCS = [
  { id: 'momo', name: 'けいこ相手のモモ', job: 'cleric', skin: 88, rank: 1, lvAdd: -4 },
  { id: 'sora', name: '浜の剣士ソラ', job: 'sword', skin: 12, rank: 2, lvAdd: 0 },
  { id: 'rin', name: '森の弓使いリン', job: 'bow', skin: 57, rank: 2, lvAdd: 1 },
  { id: 'gai', name: '港の騎士ガイ', job: 'knight', skin: 21, rank: 3, lvAdd: 5 },
];
export const RANK = { 1: 'よわい', 2: 'ふつう', 3: 'つよい' };
export function npcFighter(n, myLv) {
  return makeFighter({ side: 'b', name: n.name, job: n.job, lv: Math.max(1, (myLv | 0) + n.lvAdd), look: { kind: 'villager', skin: n.skin, gear: n.job } });
}
export const canPlay = ({ local, staff }) => !!(local || staff); // 管理者（staff）と手元の確かめだけ

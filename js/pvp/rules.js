// 対戦（pvp.html・ためし。管理者だけ）の決まり：リアルタイムの 3D 乱闘アクション。DOM を使わない（tests/pvp_tests.js からも読む）。
//   立体の島の上で 1 対 1。360 度どの方向へも走る・2 段ジャンプ・よける・弱い攻撃（連打）・強い攻撃・空中の技・職業のスキル・上昇・ガード。
//   技はいつも相手の方へ出す。当たり判定は 3D（技の玉と体の円柱）。吹っ飛びも 3D（相手から見た向き＋上への角度）。
//   場外はない（12/19 本人）：舞台のふちに囲い（柵・岩の壁）があり、飛ばされても囲いに当たって跳ね返る。
//   当たると体力（HP）がへる。へった分が多いほど遠くへ飛ぶ。体力 0＝ダウン（ハート −1・倒れて起き上がると満タン）。ハート 3・時間 3 分。
//   舞台は「広い主舞台＋下からすり抜けて乗れる浮いた足場 3 枚（左右に低く 2 枚・まん中の高い所に 1 枚）」（12/19 本人「戦場ぽい感じ」）。
//   1 コマは 1/60 秒（step）。入力は { mx, mz, jump, atk, strong, skill, guard, lock }（mx・mz は世界の向きの -1〜1。押している間 true。押した瞬間は前のコマとの差）。
//   lock（いつも相手を見る）：入＝走る時も相手を向いたまま横・うしろへ動く。切＝進む向きを向いて走り、技は近くの相手へ少し向き直ってから出す。
//   入力を作る所（人の操作・NPC・あとで通信）は js/pvp/opponent.js。決まりは どの入力でも同じに動く。
//   強さは冒険と同じ数（js/dungeon/rules.js の makeFighter＝役職・役職 Lv）＋紋章・冒険の装備・ストーン（js/dungeon/kit.js の applyKit）から、
//   技の強さ（pow）・重さ（weight）・走る速さ（spdMul）に直す（差は小さめ。腕前で勝てるように）。
import * as G from '../dungeon/rules.js';
import * as K from '../dungeon/kit.js';
import { JOB, JOB_KEYS } from '../jobs/data.js';

export const DT = 1 / 60;
export const STOCKS = 3; // ハートの数
export const HP = 70;     // 体力（ハート 1 つぶん）
export const TIME = 180; // 秒
// 足場（x 横・z 奥行き・y 高さ）。solid は上から乗れて、横と下からは入れない。うすい板（solid でない）は下から通りぬけて上に乗れる
export const SURF = [
  { id: 'field', x0: -7, x1: 7, z0: -7, z1: 7, y0: -2, y1: 0, solid: true },                // 戦いの場：上から見て正方形の荒れた土（12/19 本人「ザ戦場って感じ」）
  { id: 'rampart', x0: -6.7, x1: -3.4, z0: -6.7, z1: -4.8, y0: 0, y1: 1.3, solid: true },    // 崩れた城壁の段（左奥。ジャンプで上がる）
  { id: 'rampart2', x0: -6.7, x1: -5.1, z0: -4.8, z1: -3.5, y0: 0, y1: 0.65, solid: true },  // その下の低い段
  { id: 'cart', x0: 3.4, x1: 5.8, z0: -1.5, z1: 0.6, y0: 0, y1: 1.1, solid: true },          // 荷車（右）
  { id: 'tower', x0: -1.5, x1: 1.5, z0: -4.6, z1: -1.8, y0: 2.8, y1: 3.05, solid: false },   // 木のやぐらの床（下からすり抜けて乗れる板。2 段ジャンプで上がる）
  { id: 'post1', x0: -1.5, x1: -1.22, z0: -4.6, z1: -4.32, y0: 0, y1: 2.8, solid: true },    // やぐらの柱（体は通りぬけない）
  { id: 'post2', x0: 1.22, x1: 1.5, z0: -4.6, z1: -4.32, y0: 0, y1: 2.8, solid: true },
  { id: 'post3', x0: -1.5, x1: -1.22, z0: -2.08, z1: -1.8, y0: 0, y1: 2.8, solid: true },
  { id: 'post4', x0: 1.22, x1: 1.5, z0: -2.08, z1: -1.8, y0: 0, y1: 2.8, solid: true },
  { id: 'sandbag', x0: 2.4, x1: 5.4, z0: 4.4, z1: 5.2, y0: 0, y1: 0.75, solid: true },       // 土のう（右手前。低い）
];
// 囲い：主舞台のふちの柵・岩の壁（内側の面）。体はこの内側から出ない（どの高さでも）。上は天井 CEIL で止まる
export const WALL = { x: 6.7, z: 6.7, h: 1.1, ceil: 9 }; // 正方形の戦いの場いっぱいに動ける。囲いは石垣・杭のバリケード・壊れた柵
export const STAGE = { main: SURF[0], spawn: { a: [-3, 3], b: [2.5, 2] } };
export const BODY = { w: 0.42, h: 1.8 }; // 体の円柱（半径・背の高さ）
export const PHYS = { grav: 40, fall: 16, ffall: 23, run: 7, air: 6, jump: 14, jump2: 12.5, accel: 60, airAccel: 32, fric: 38, drag: 2.4 };
export const SHIELD = { max: 50, regen: 9, drain: 14, stun: 1.8 };

// 技：t0 出始め・t1 当たりの終わり・t2 動ける・dmg ダメージ %・base/grow 吹っ飛び（基本・% でふえる分）・ang 飛ぶ角度（水平が 0°・上が 90°）
//   box：当たりの玉（f 前へ・y 上へ・r 半径）。lunge：前へ出る速さ。vy：上へ出る速さ。proj：飛び道具。armor：出始めはひるまない。spin：まわりぜんぶ
const M = (o) => ({ t0: 0.05, t1: 0.1, t2: 0.25, dmg: 3, base: 2, grow: 0.03, ang: 45, box: { f: 0.8, y: 1.1, r: 0.55 }, ...o });
export const MOVES = {
  jab: M({ name: '弱', dmg: 3, base: 1.6, grow: 0.015, ang: 60, t0: 0.04, t1: 0.09, t2: 0.2, box: { f: 0.8, y: 1.2, r: 0.55 } }),
  jab3: M({ name: '弱（しめ）', dmg: 5, base: 4.2, grow: 0.07, ang: 40, t0: 0.07, t1: 0.13, t2: 0.36, box: { f: 0.9, y: 1.15, r: 0.62 } }),
  fs: M({ name: '前の強', dmg: 13, base: 5.5, grow: 0.19, ang: 36, t0: 0.22, t1: 0.3, t2: 0.62, lunge: 3, box: { f: 1.1, y: 1.1, r: 0.72 } }),
  us: M({ name: '上の強', dmg: 12, base: 6, grow: 0.17, ang: 86, t0: 0.16, t1: 0.28, t2: 0.56, box: { f: 0.25, y: 2.15, r: 0.85 } }),
  ds: M({ name: 'まわし斬り', dmg: 10, base: 5, grow: 0.15, ang: 22, t0: 0.16, t1: 0.26, t2: 0.55, spin: true, box: { f: 0, y: 0.6, r: 1.45 } }),
  fair: M({ name: '空中', dmg: 8, base: 3.5, grow: 0.11, ang: 40, t0: 0.08, t1: 0.2, t2: 0.38, air: true, box: { f: 0.9, y: 1.0, r: 0.7 } }),
  uair: M({ name: '空中の上', dmg: 7, base: 3.5, grow: 0.1, ang: 84, t0: 0.07, t1: 0.18, t2: 0.34, air: true, box: { f: 0.15, y: 2.05, r: 0.75 } }),
  dair: M({ name: '空中の下', dmg: 10, base: 3, grow: 0.12, ang: -75, t0: 0.12, t1: 0.22, t2: 0.45, air: true, box: { f: 0.1, y: -0.05, r: 0.65 } }),
  jup: M({ name: '突き上げ', dmg: 4, base: 3.4, grow: 0.05, ang: 82, t0: 0.05, t1: 0.12, t2: 0.26, box: { f: 0.4, y: 1.95, r: 0.72 } }), // 弱＋上：速い対空
  jlow: M({ name: '足払い', dmg: 4, base: 4.4, grow: 0.05, ang: 48, t0: 0.06, t1: 0.12, t2: 0.28, low: true, box: { f: 0.85, y: 0.25, r: 0.58 } }), // 弱＋下：足もとを払って転ばせる
  rise: M({ name: '上昇', dmg: 5, base: 4, grow: 0.05, ang: 80, t0: 0.06, t1: 0.3, t2: 0.5, vy: 17, rise: true, box: { f: 0.3, y: 1.6, r: 0.75 } }),
  // 職業のスキル（冒険の職業に合わせる）
  sk_sword: M({ name: '突進斬り', dmg: 9, base: 4.5, grow: 0.14, ang: 35, t0: 0.1, t1: 0.32, t2: 0.55, lunge: 13, box: { f: 0.95, y: 1.1, r: 0.68 }, cd: 0.9 }),
  sk_knight: M({ name: '盾うち', dmg: 11, base: 6.2, grow: 0.15, ang: 30, t0: 0.16, t1: 0.3, t2: 0.62, lunge: 8, armor: true, box: { f: 0.85, y: 1.1, r: 0.72 }, cd: 1.1 }),
  sk_bow: M({ name: '矢', dmg: 5, base: 2.6, grow: 0.06, ang: 22, t0: 0.12, t1: 0.13, t2: 0.36, proj: { v: 19, r: 0.32, life: 0.8, kind: 'arrow' }, cd: 0.45 }),
  sk_mage: M({ name: '火の玉', dmg: 9, base: 4, grow: 0.12, ang: 40, t0: 0.18, t1: 0.19, t2: 0.5, proj: { v: 10, r: 0.48, life: 1.4, kind: 'fire' }, cd: 1.0 }),
  sk_hex: M({ name: '呪いの玉', dmg: 7, base: 3, grow: 0.1, ang: 30, t0: 0.16, t1: 0.17, t2: 0.46, proj: { v: 7.5, r: 0.52, life: 1.8, kind: 'hex' }, cd: 1.0 }),
  sk_cleric: M({ name: '光の一撃', dmg: 12, base: 5, grow: 0.17, ang: 45, t0: 0.26, t1: 0.36, t2: 0.66, heal: 4, box: { f: 1.0, y: 1.3, r: 0.95 }, cd: 1.0 }),
};
export const SKILL_OF = { sword: 'sk_sword', knight: 'sk_knight', bow: 'sk_bow', mage: 'sk_mage', hex: 'sk_hex', cleric: 'sk_cleric' };
export const skillOf = (job) => SKILL_OF[job] || 'sk_sword';

export const makeRng = G.makeRng;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export const yawTo = (f, g) => Math.atan2(g.x - f.x, g.z - f.z); // 前＝(sin yaw, cos yaw)
export const fwd = (yaw) => ({ x: Math.sin(yaw), z: Math.cos(yaw) });

// 戦う形。kit：{ emb, embStar, forge, wear, arm, play }（冒険の myKit と同じ形。無くてもよい）
export function makeFighter({ side = 'a', name = '', job = 'sword', lv = 10, kit = null, look = null } = {}) {
  const key = JOB_KEYS.includes(job) ? job : 'sword', L = Math.max(1, Math.min(K.LV_MAX, lv | 0 || 1));
  const f = G.makeFighter({ key, lv: L, eq: [] }, 'a', 0);
  if (kit) K.applyKit(f, [f], kit);
  const atk = Math.max(f.patk, f.matk) * (f.atkMul || 1), spd = f.spd * (f.spdMul || 1);
  const b = G.makeFighter({ key, lv: L, eq: [] }, 'a', 0), atk0 = Math.max(b.patk, b.matk), spd0 = b.spd; // 装備なしと比べる（Lv では変えない：同じ Lv どうしで腕前の勝負）
  return {
    side, name: String(name || JOB[key].name), job: key, lv: L, look: look || { kind: 'villager', skin: JOB[key].skin, gear: key },
    maxHp: f.maxHp, atk, spd, sh: Math.max(0, Math.round(f.sh || 0)),
    pow: clamp(1 + (atk / Math.max(1, atk0) - 1) * 0.5, 0.85, 1.3),                                  // 技の強さ（装備で上がる）
    weight: clamp(1 + (key === 'knight' ? 0.12 : key === 'bow' || key === 'mage' ? -0.05 : 0) + (f.maxHp / Math.max(1, b.maxHp) - 1) * 0.3 + (f.sh ? 0.04 : 0), 0.85, 1.3), // 重いほど飛びにくい
    spdMul: clamp(1 + (spd / Math.max(1, spd0) - 1) * 0.5, 0.9, 1.2),
  };
}
export const power = (f) => Math.round(100 * f.pow * f.weight * f.spdMul);

// 吹っ飛びの速さ：基本 ＋ へった体力（pct＝このハートで受けたダメージ×1.6）× ふえ方 ÷ 重さ。へるほど遠くへ
export const knockback = (mv, pct, weight = 1) => (mv.base * 1.2 + pct * mv.grow * 0.9) / Math.max(0.5, weight);
export const hitstun = (kb) => Math.min(1.4, kb * 0.034);

// 試合を作る
export function newMatch(a, b, { stocks = STOCKS, time = TIME } = {}) {
  const mk = (f, side) => {
    const [x, z] = STAGE.spawn[side];
    return {
      ...f, side, x, y: 0, z, vx: 0, vy: 0, vz: 0, yaw: side === 'a' ? Math.PI / 2 : -Math.PI / 2, ground: true, on: 0,
      jumps: 1, pct: 0, hp: HP, down: 0, stocks, kos: 0, falls: 0, st: 'idle', t: 0, mv: null, hitDone: false, jabN: 0, jabT: 0, stun: 0, lag: 0,
      shield: SHIELD.max, inv: 0, dead: 0, helpless: false, cd: 0, prev: {}, lastHit: -9,
    };
  };
  return { a: mk(a, 'a'), b: mk(b, 'b'), time, t: 0, over: false, winner: null, proj: [], ev: [], frame: 0, start: 1.2 };
}
export const other = (s) => (s === 'a' ? 'b' : 'a');

const inXZ = (s, x, z, pad = 0) => x >= s.x0 - pad && x <= s.x1 + pad && z >= s.z0 - pad && z <= s.z1 + pad;
// 足の下にある足場（いちばん高い所）。無ければ null
export function groundUnder(x, z, y = 99) { let best = null; for (const s of SURF) if (inXZ(s, x, z) && s.y1 <= y + 1e-6 && (!best || s.y1 > best.y1)) best = s; return best; }
export const offStage = (f) => !groundUnder(f.x, f.z, f.y + 0.05) || f.y < -0.4;
export const LIM = { x: WALL.x - BODY.w, z: WALL.z - BODY.w }; // 体のまん中が動ける範囲

// 当たり：技の玉と体の円柱
export function hitSpheres(f, mv) { const d = fwd(f.yaw); return [{ x: f.x + d.x * mv.box.f, y: f.y + mv.box.y, z: f.z + d.z * mv.box.f, r: mv.box.r }]; }
export function sphereHitsBody(c, f) {
  const d = Math.hypot(c.x - f.x, c.z - f.z), hx = Math.max(0, d - BODY.w), hy = c.y - clamp(c.y, f.y, f.y + BODY.h);
  return hx * hx + hy * hy <= c.r * c.r;
}

const pressed = (f, inp, k) => !!inp[k] && !f.prev[k];
// スティックの向き（画面の向き。カメラは正面なので 上＝奥（-z）・下＝手前（+z）・横＝左右）。少しだけ倒した時は「倒していない」
export const DIR_DEAD = 0.5;
export function stickDir(mx, mz) { if (Math.hypot(mx || 0, mz || 0) < DIR_DEAD) return null; return Math.abs(mx) >= Math.abs(mz) ? 'side' : mz < 0 ? 'up' : 'down'; }
// 押したボタン・向き・空中かで技を決める。向きなし＝前と同じ自動（上の相手＝上・走りながら＝前・止まって＝まわし斬り）
export function pickMove(kind, dir, air, auto) {
  if (air) return dir === 'side' ? 'fair' : dir === 'up' ? 'uair' : dir === 'down' ? 'dair' : auto.air;
  if (kind === 'strong') return dir === 'side' ? 'fs' : dir === 'up' ? 'us' : dir === 'down' ? 'ds' : auto.strong;
  return dir === 'up' ? 'jup' : dir === 'down' ? 'jlow' : 'jab';
}

export const TURN = { near: 6, max: 1.2 }; // ロック切の時：この距離までの相手へ、この角度（ラジアン）まで向き直る
function startMove(S, f, key, foe, lock = true) {
  const mv = MOVES[key];
  if (foe && !foe.dead) { // 技は相手の方へ（ロック切の時は、近くの相手へ少しだけ向き直る）
    const want = yawTo(f, foe);
    if (lock) f.yaw = want;
    else if (Math.hypot(foe.x - f.x, foe.z - f.z) < TURN.near) { const d = Math.atan2(Math.sin(want - f.yaw), Math.cos(want - f.yaw)); f.yaw += Math.max(-TURN.max, Math.min(TURN.max, d)); }
  }
  f.st = 'atk'; f.mv = key; f.t = 0; f.hitDone = false;
  if (mv.rise) { f.vy = mv.vy; f.ground = false; f.on = -1; f.helpless = true; const d = fwd(f.yaw); f.vx = d.x * 2.5; f.vz = d.z * 2.5; }
  if (mv.cd) f.cd = mv.cd;
  S.ev.push({ t: 'move', who: f.side, mv: key });
}
function land(f, i) { f.ground = true; f.on = i; f.jumps = 1; f.helpless = false; f.vy = 0; if (f.down > 0) { f.st = 'down'; return; } if (f.st === 'tumble' || f.st === 'hit') { f.st = 'idle'; f.stun = 0; } if (f.st === 'atk' && MOVES[f.mv].air) { f.st = 'idle'; f.mv = null; f.lag = 0.08; } }
const toward = (f, vx, vz, want, rate) => { const dx = want.x - vx, dz = want.z - vz, d = Math.hypot(dx, dz), m = Math.min(d, rate); return d > 1e-9 ? [vx + (dx / d) * m, vz + (dz / d) * m] : [vx, vz]; };

// 1 人ぶんの入力を動きにする
function control(S, f, inp, foe) {
  let mx = clamp(+inp.mx || 0, -1, 1), mz = clamp(+inp.mz || 0, -1, 1);
  const ml = Math.hypot(mx, mz); if (ml > 1) { mx /= ml; mz /= ml; }
  const moving = ml > 0.2, lock = !!inp.lock && foe && !foe.dead;
  const faceMove = () => { f.yaw = lock ? yawTo(f, foe) : Math.atan2(mx, mz); }; // ロック入＝相手を向いたまま動く
  if (f.lag > 0) { f.lag -= DT; return; }
  if (f.down > 0) { // ダウン：倒れている（地面ではすべって止まる）。起き上がると体力が満タン・少しのあいだ無敵
    f.down -= DT; f.inv = Math.max(f.inv, 0.1);
    if (f.ground) { const sp = Math.hypot(f.vx, f.vz), n = Math.max(0, sp - PHYS.fric * 0.5 * DT); if (sp > 0) { f.vx *= n / sp; f.vz *= n / sp; } }
    if (f.down <= 0) { if (!f.ground) { f.down = DT; return; } f.down = 0; f.hp = HP; f.pct = 0; f.inv = 1.2; f.st = 'idle'; f.stun = 0; S.ev.push({ t: 'rise', who: f.side }); }
    return;
  }
  if (f.st === 'hit' || f.st === 'tumble') { f.stun -= DT; if (f.stun <= 0) { f.st = f.ground ? 'idle' : 'fall'; } else return; }
  if (f.st === 'broken') { f.stun -= DT; if (f.stun <= 0) { f.st = 'idle'; f.shield = SHIELD.max * 0.4; } return; }
  if (f.st === 'dodge') { f.t += DT; if (f.t >= 0.36) { f.st = f.ground ? 'idle' : 'fall'; f.vx = f.vz = 0; } return; }
  if (f.st === 'atk') {
    const mv = MOVES[f.mv]; f.t += DT;
    if (mv.lunge && f.t >= mv.t0 * 0.6 && f.t <= mv.t1) { const d = fwd(f.yaw), k = mv.lunge * (f.ground || mv.air ? 1 : 0.7); f.vx = d.x * k; f.vz = d.z * k; }
    else if (f.ground && !mv.lunge) { const sp = Math.hypot(f.vx, f.vz), n = Math.max(0, sp - PHYS.fric * DT); if (sp > 0) { f.vx *= n / sp; f.vz *= n / sp; } }
    if (mv.proj && !f.hitDone && f.t >= mv.t0) {
      f.hitDone = true; if (foe && !foe.dead) f.yaw = yawTo(f, foe);
      const d = fwd(f.yaw), aimY = foe && !foe.dead ? clamp((foe.y + 1.0 - (f.y + 1.15)) / Math.max(1, Math.hypot(foe.x - f.x, foe.z - f.z)), -0.5, 0.5) : 0;
      S.proj.push({ from: f.side, mv: f.mv, x: f.x + d.x * 0.7, y: f.y + 1.15, z: f.z + d.z * 0.7, vx: d.x * mv.proj.v, vy: aimY * mv.proj.v, vz: d.z * mv.proj.v, r: mv.proj.r, life: mv.proj.life, kind: mv.proj.kind });
      S.ev.push({ t: 'shoot', who: f.side, kind: mv.proj.kind });
    }
    if (!f.ground && !mv.rise && moving) { f.vx += mx * PHYS.airAccel * 0.5 * DT; f.vz += mz * PHYS.airAccel * 0.5 * DT; }
    if (f.t >= mv.t2) { f.st = f.ground ? 'idle' : 'fall'; f.mv = null; }
    return;
  }
  // ガード（地上）・よける（ガード＋方向）
  if (inp.guard && f.ground) {
    const was = Math.hypot(f.prev.mx || 0, f.prev.mz || 0) > 0.5;
    if (moving && ml > 0.5 && (pressed(f, inp, 'guard') || !was)) { f.st = 'dodge'; f.t = 0; f.inv = 0.3; f.vx = (mx / ml) * 7.5; f.vz = (mz / ml) * 7.5; S.ev.push({ t: 'dodge', who: f.side }); return; }
    if (f.shield > 0) { f.st = 'guard'; const sp = Math.hypot(f.vx, f.vz), n = Math.max(0, sp - PHYS.fric * DT); if (sp > 0) { f.vx *= n / sp; f.vz *= n / sp; } f.shield = Math.max(0, f.shield - SHIELD.drain * DT); if (foe && !foe.dead) f.yaw = yawTo(f, foe); return; }
  }
  if (inp.guard && !f.ground && pressed(f, inp, 'guard') && !f.helpless) { f.st = 'dodge'; f.t = 0; f.inv = 0.3; f.vx = mx * 4; f.vz = mz * 4; f.vy = Math.max(f.vy, 0); S.ev.push({ t: 'dodge', who: f.side }); return; }
  if (f.st === 'guard') f.st = 'idle';
  // 技（いつも相手の方へ）
  const dy = foe && !foe.dead ? foe.y - f.y : 0, near = foe && !foe.dead ? Math.hypot(foe.x - f.x, foe.z - f.z) : 99;
  if (pressed(f, inp, 'skill') && !f.helpless) {
    if (!f.ground && f.jumps <= 0) { if (moving) f.yaw = Math.atan2(mx, mz); f.st = 'atk'; f.mv = null; return startMove(S, f, 'rise', null); } // 空中で 2 段ジャンプのあと：上へ飛び上がる（ふちへ戻る）。着地まで 1 回
    if (f.cd <= 0) return startMove(S, f, skillOf(f.job), foe, lock);
  }
  if ((pressed(f, inp, 'strong') || pressed(f, inp, 'atk')) && !f.helpless) {
    const strong = pressed(f, inp, 'strong'), dir = stickDir(mx, mz);
    const auto = { air: dy > 1.2 && near < 2.5 ? 'uair' : dy < -1.2 && near < 2.5 ? 'dair' : 'fair', strong: dy > 1.2 && near < 2.5 ? 'us' : moving ? 'fs' : 'ds' };
    let key = pickMove(strong ? 'strong' : 'atk', dir, !f.ground, auto);
    if (key === 'jab') { f.jabN = f.jabT > 0 ? f.jabN + 1 : 1; f.jabT = 0.45; if (f.jabN >= 3) key = 'jab3'; } else if (f.ground) f.jabT = 0;
    if (!dir) return startMove(S, f, key, foe, lock);
    // 倒した向きへ出す。横はその横へ（ロック入＝相手の方・切＝近い相手へ少し向き直る）。上＝奥へ・下＝手前へ
    if (dir === 'side') { f.yaw = mx > 0 ? Math.PI / 2 : -Math.PI / 2; return startMove(S, f, key, foe, lock); }
    f.yaw = dir === 'up' ? Math.PI : 0; return startMove(S, f, key, null);
  }
  // ジャンプ（2 段まで）
  if (pressed(f, inp, 'jump') && !f.helpless) {
    if (f.ground) { f.vy = PHYS.jump; f.ground = false; f.on = -1; f.st = 'jump'; S.ev.push({ t: 'jump', who: f.side }); return; }
    if (f.jumps > 0) { f.jumps--; f.vy = PHYS.jump2; f.vx = mx * PHYS.air * f.spdMul; f.vz = mz * PHYS.air * f.spdMul; if (moving) faceMove(); f.st = 'jump'; S.ev.push({ t: 'jump2', who: f.side }); return; }
  }
  // 動く：進む方向を向いて走る。止まると相手を向く
  if (f.ground) {
    const want = { x: mx * PHYS.run * f.spdMul, z: mz * PHYS.run * f.spdMul };
    if (moving) { [f.vx, f.vz] = toward(f, f.vx, f.vz, want, PHYS.accel * DT); faceMove(); f.st = 'run'; }
    else { const sp = Math.hypot(f.vx, f.vz), n = Math.max(0, sp - PHYS.fric * DT); if (sp > 0) { f.vx *= n / sp; f.vz *= n / sp; } f.st = 'idle'; if (foe && !foe.dead) f.yaw = yawTo(f, foe); }
  } else {
    if (moving) { [f.vx, f.vz] = toward(f, f.vx, f.vz, { x: mx * PHYS.air * f.spdMul, z: mz * PHYS.air * f.spdMul }, PHYS.airAccel * DT); faceMove(); }
    else [f.vx, f.vz] = toward(f, f.vx, f.vz, { x: 0, z: 0 }, PHYS.airAccel * 0.35 * DT); // はなすと空中でも少しずつ止まる
    if (f.st !== 'jump' || f.vy < 0) f.st = 'fall';
  }
}

// 動かす（重さ・足場・押し合い）。足場は上から乗る・横と下からは入れない（めり込まない）
function physics(f) {
  const tumbling = f.st === 'hit' || f.st === 'tumble' || f.down > 0;
  if (!f.ground) {
    f.vy -= PHYS.grav * DT * (tumbling ? 0.8 : 1);
    const cap = tumbling ? 30 : PHYS.fall;
    if (f.vy < -cap) f.vy = -cap;
  }
  const lunging = f.st === 'atk' && MOVES[f.mv] && MOVES[f.mv].lunge;
  if (tumbling) { const k = Math.exp(-PHYS.drag * DT); f.vx *= k; f.vz *= k; }
  else if (!f.ground && Math.hypot(f.vx, f.vz) > PHYS.air * 1.6 && !lunging) { const k = Math.exp(-4 * DT); f.vx *= k; f.vz *= k; }
  const px = f.x, py = f.y, pz = f.z;
  f.x += f.vx * DT; f.y += f.vy * DT; f.z += f.vz * DT;
  if (f.ground) {
    const s = SURF[f.on];
    if (!s || !inXZ(s, f.x, f.z)) { f.ground = false; f.on = -1; if (f.st === 'run' || f.st === 'idle') f.st = 'fall'; }
    else f.y = s.y1;
  }
  for (let i = 0; i < SURF.length; i++) {
    const s = SURF[i];
    if (!s.solid) continue;
    if (!(inXZ(s, f.x, f.z, BODY.w) && f.y < s.y1 - 1e-6 && f.y + BODY.h > s.y0)) continue;
    if (!f.ground && f.vy <= 0 && py >= s.y1 - 1e-6 && inXZ(s, f.x, f.z)) { f.y = s.y1; land(f, i); continue; }
    if (py + BODY.h <= s.y0 + 1e-6 && f.vy > 0) { f.y = s.y0 - BODY.h; f.vy = 0; continue; }
    // 横から：近い面の外へ押し出す（すり抜けない）
    const ox = Math.min(f.x - (s.x0 - BODY.w), (s.x1 + BODY.w) - f.x), oz = Math.min(f.z - (s.z0 - BODY.w), (s.z1 + BODY.w) - f.z);
    if (ox < oz) { f.x = f.x - (s.x0 - BODY.w) < (s.x1 + BODY.w) - f.x ? s.x0 - BODY.w : s.x1 + BODY.w; f.vx = 0; }
    else { f.z = f.z - (s.z0 - BODY.w) < (s.z1 + BODY.w) - f.z ? s.z0 - BODY.w : s.z1 + BODY.w; f.vz = 0; }
    if (f.ground && f.on !== i) { /* 横の壁に当たっただけ：立っている足場はそのまま */ }
  }
  // うすい板：落ちてくる時だけ乗る
  if (!f.ground && f.vy <= 0) for (let i = 0; i < SURF.length; i++) { const s = SURF[i]; if (!s.solid && !f.ground && py >= s.y1 - 1e-6 && f.y < s.y1 && inXZ(s, f.x, f.z)) { f.y = s.y1; land(f, i); } }
  void px; void pz;
  return walls(f);
}
// 囲い：内側から出ない。速く当たったら跳ね返る（その時は出来事を返す）。天井も同じ
function walls(f) {
  let hit = null;
  const bounce = (ax, lim) => { const v = ax === 'x' ? f.vx : f.vz, out = Math.sign(f[ax]); f[ax] = out * lim; const sp = Math.abs(v); if (v * out > 0) { const back = sp > 6 ? -v * 0.55 : 0; if (ax === 'x') f.vx = back; else f.vz = back; if (sp > 6) hit = { ax, s: out, sp }; } };
  if (Math.abs(f.x) > LIM.x) bounce('x', LIM.x);
  if (Math.abs(f.z) > LIM.z) bounce('z', LIM.z);
  if (f.y + BODY.h > WALL.ceil) { f.y = WALL.ceil - BODY.h; if (f.vy > 0) f.vy = -f.vy * 0.4; }
  return hit;
}

// 当てる
function strike(S, u, v, mv, dir, pos) {
  if (v.inv > 0 || v.dead || v.down > 0) return false;
  const dmg = Math.round(mv.dmg * (u.pow || 1) * 10) / 10;
  if (v.st === 'guard') { // ガード中はどちらから来ても受ける（盾が減る・少し押される）
    v.shield -= dmg * 1.3; const p = Math.min(6, 2 + dmg * 0.3); v.vx = dir.x * p; v.vz = dir.z * p; u.lag = Math.max(u.lag, 0.05);
    S.ev.push({ t: 'block', who: v.side, by: u.side, x: pos.x, y: pos.y, z: pos.z });
    if (v.shield <= 0) { v.shield = 0; v.st = 'broken'; v.stun = SHIELD.stun; v.vy = 9; v.ground = false; v.on = -1; S.ev.push({ t: 'break', who: v.side }); }
    return true;
  }
  v.hp = Math.max(0, v.hp - dmg); v.pct = (HP - v.hp) * 1.6; v.lastHit = S.t;
  if (mv.heal && u.hp < HP && !(u.down > 0)) { u.hp = Math.min(HP, u.hp + mv.heal); u.pct = (HP - u.hp) * 1.6; }
  const downed = v.hp <= 0; // 体力 0：ダウン（今の一撃では大きく飛ぶ）
  const armored = !downed && v.st === 'atk' && MOVES[v.mv] && MOVES[v.mv].armor && v.t < MOVES[v.mv].t1 && mv.dmg < 10;
  if (armored) { S.ev.push({ t: 'hit', who: v.side, by: u.side, dmg, kb: 0, x: pos.x, y: pos.y, z: pos.z, armor: true, mv: mv.name }); return true; }
  const kb = knockback(mv, v.pct, v.weight), a = (mv.ang * Math.PI) / 180;
  v.vx = Math.cos(a) * kb * dir.x; v.vz = Math.cos(a) * kb * dir.z; v.vy = Math.sin(a) * kb;
  if (v.ground && v.vy < 0) v.vy = -v.vy * 0.6; // 地上で下へ打たれたら少しはねる
  if (v.vy > 0.5) { v.ground = false; v.on = -1; }
  v.st = kb > 9 ? 'tumble' : 'hit'; v.stun = hitstun(kb); v.mv = null; v.helpless = false;
  if (downed) { v.stocks--; v.falls++; u.kos++; v.down = v.stocks > 0 ? 1.6 : 99; v.st = 'down'; v.stun = 0; S.ev.push({ t: 'down', who: v.side, left: v.stocks }); }
  v.yaw = Math.atan2(-dir.x, -dir.z); // 打たれた方を向く
  const stop = Math.min(0.14, 0.04 + dmg * 0.006); u.lag = Math.max(u.lag, stop * 0.6); v.lag = Math.max(v.lag, stop);
  S.ev.push({ t: 'hit', who: v.side, by: u.side, dmg, kb, x: pos.x, y: pos.y, z: pos.z, mv: mv.name, big: kb > 14, dx: dir.x, dz: dir.z });
  return true;
}
const dirFrom = (u, v) => { const dx = v.x - u.x, dz = v.z - u.z, d = Math.hypot(dx, dz); if (d < 0.05) return fwd(u.yaw); return { x: dx / d, z: dz / d }; };

function hits(S) {
  for (const s of ['a', 'b']) {
    const u = S[s], v = S[other(s)];
    if (u.st !== 'atk' || u.hitDone || u.dead) continue;
    const mv = MOVES[u.mv];
    if (mv.proj || u.t < mv.t0 || u.t > mv.t1) continue;
    for (const c of hitSpheres(u, mv)) if (sphereHitsBody(c, v)) { if (strike(S, u, v, mv, mv.spin ? dirFrom(u, v) : fwd(u.yaw), c)) { u.hitDone = true; break; } }
  }
  // 飛び道具
  for (const p of S.proj) {
    p.x += p.vx * DT; p.y += p.vy * DT; p.z += p.vz * DT; p.life -= DT;
    const v = S[other(p.from)], u = S[p.from], sp = Math.hypot(p.vx, p.vz) || 1;
    if (p.life > 0 && !v.dead && sphereHitsBody(p, v)) { strike(S, u, v, MOVES[p.mv], { x: p.vx / sp, z: p.vz / sp }, p); p.life = 0; }
    for (const s of SURF) if (s.solid && inXZ(s, p.x, p.z) && p.y < s.y1 && p.y > s.y0) p.life = 0; // 足場に当たったら消える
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
    control(S, f, inp, S[other(s)]);
    f.prev = { ...inp };
  }
  brake(S.a, S.b); brake(S.b, S.a); // 技で前へ出る時は相手の手前で止まる（体が重ならない）
  for (const s of ['a', 'b']) { const f = S[s]; if (!f.dead && !(f.lag > 0)) { const w = physics(f); if (w) S.ev.push({ t: 'wall', who: s, x: w.ax === 'x' ? w.s * WALL.x : f.x, y: f.y + 0.9, z: w.ax === 'z' ? w.s * WALL.z : f.z, ax: w.ax, s: w.s, sp: w.sp }); } } // 当たった瞬間は少し止まる（ヒットストップ）
  push(S.a, S.b);
  hits(S);
  const w = winnerOf(S);
  if (w) { S.over = true; S.winner = w; S.ev.push({ t: 'end', winner: w }); }
  return S;
}
// 技（突進・連続技）で前へ出る時、相手の手前 GAP で止まる。相手へ向かう分の速さだけ削る（横へはそのまま）
export const GAP = BODY.w * 2 * 1.55;
function brake(f, o) {
  if (f.st !== 'atk' || f.dead || o.dead) return;
  if (!(f.y < o.y + BODY.h * 0.8 && o.y < f.y + BODY.h * 0.8)) return;
  const dx = o.x - f.x, dz = o.z - f.z, d = Math.hypot(dx, dz); if (d < 1e-6) return;
  const nx = dx / d, nz = dz / d, vo = o.vx * nx + o.vz * nz; // 相手が離れていく速さも足してよい
  const vn = f.vx * nx + f.vz * nz, allow = Math.max(0, (d - GAP) / DT + Math.max(0, vo));
  if (vn > allow) { const cut = vn - allow; f.vx -= nx * cut; f.vz -= nz * cut; }
}
// ふたりが重ならないよう、まわりへ押し合う（すり抜けない）
// 倒れている体は、足から頭の方（うしろ）へ長い。体のまん中を少しうしろに見て押し合う
const mid = (f) => { if (!(f.down > 0 && f.ground)) return { x: f.x, z: f.z, r: 0 }; const d = fwd(f.yaw); return { x: f.x - d.x * 0.8, z: f.z - d.z * 0.8, r: 0.35 }; };
function push(a, b) {
  if (a.dead || b.dead) return;
  const ma = mid(a), mb = mid(b), dx = mb.x - ma.x, dz = mb.z - ma.z, d = Math.hypot(dx, dz), need = GAP + ma.r + mb.r; // 体の幅＋腕の分（見た目でも重ならない・技で前へ出た時と同じ間）
  if (d < need && a.y < b.y + BODY.h * 0.8 && b.y < a.y + BODY.h * 0.8) {
    const nx = d > 1e-6 ? dx / d : 1, nz = d > 1e-6 ? dz / d : 0, o = (need - d) / 2;
    const fix = (f, sx, sz) => { const x = f.x + sx * o, z = f.z + sz * o; if (f.ground && SURF[f.on] && !inXZ(SURF[f.on], x, z)) return; f.x = clamp(x, -LIM.x, LIM.x); f.z = clamp(z, -LIM.z, LIM.z); };
    fix(a, -nx, -nz); fix(b, nx, nz);
  }
}
export function winnerOf(S) {
  const da = S.a.stocks <= 0, db = S.b.stocks <= 0;
  if (da && db) return 'draw';
  if (da) return 'b';
  if (db) return 'a';
  if (S.time <= 0) { // 時間切れ：ハートが多い方・同じなら体力が多い方
    if (S.a.stocks !== S.b.stocks) return S.a.stocks > S.b.stocks ? 'a' : 'b';
    if (Math.abs(S.a.hp - S.b.hp) < 0.05) return 'draw';
    return S.a.hp > S.b.hp ? 'a' : 'b';
  }
  return null;
}

// 相手の村人（NPC）。見た目は島の村人のスキン（作った呼び名。実在の人の名前は使わない）
//   rank：強さ 3 段階（よみの速さ・ガード・壁ぎわの動き・決め技のねらい）。lvAdd：自分の Lv からの差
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

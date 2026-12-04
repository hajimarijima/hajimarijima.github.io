// 村人の表情と身ぶり（RPGCraft の VillagerEmotes・SeatActs・MerchantActs・StreetChatter を、島の 3D の村人（js/character.js）へ移した物）
//
// 使い方（毎コマ、animate() のあとに呼ぶ）：
//   applyAct(ch, 'eat_bowl', 秒, { partner, speak, mood, item, ... })  … 動き・手の物・粒・頭の上の印・顔を決める
//   clearAct(ch)                                                         … 動きをしない時（手の物・粒・印を隠す）
//   updateFace(ch, 秒, 顔?)                                              … まばたきと顔（applyAct が決めた顔か、渡した顔）
//   sitOn(ch, 座面の高さ)                                                 … 腰かける（脚を前へ。座面にめり込まない・すき間なし）
// 動きは ACTS の表（名前 → 中身）に 1 か所でまとめてある。畑・スタミナ（疲れた時）からも名前で呼べる。
//
// 数字は RPGCraft と同じ「tick」（1 秒 = 20）。腕・頭の角度は RPGCraft の模型の向き（x・y・z）で書き、three の向きへ直して入れる：
//   RPGCraft の模型は y が下・前が -z。three の村人は y が上・前が +z なので、x 軸まわりはそのまま、y・z 軸まわりは向きが逆。
//   回す順も RPGCraft と同じ（x → y → z）にする。
// めり込み：腕は頭・胴・脚・もう片方の腕に入っていたら外へ少しずつ開く。手の物は体に入っていたら外へ押し出す（触れたところで止まる＝すき間なし）。
import * as THREE from 'three';

const PX = 1 / 16;
const TPS = 20;
const V3 = THREE.Vector3;

// ---------------------------------------------------------------- 時間の道具（RPGCraft と同じ）
const clamp01 = (x) => Math.max(0, Math.min(1, x));
const sm = (t, a, b) => { const k = clamp01((t - a) / (b - a)); return k * k * (3 - 2 * k); };
const bump = (t, a, b, c, d) => sm(t, a, b) * (1 - sm(t, c, d));
const phase = (t, p) => t - p * Math.floor(t / p);
const lerp = (a, b, k) => a + (b - a) * k;
const hash = (a, b) => { let h = Math.imul((a | 0) ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul((b | 0) + 0x7f4a7c15, 0xc2b2ae35); h ^= h >>> 13; h = Math.imul(h, 0x27d4eb2f); return (h ^ (h >>> 15)) >>> 0; };

// ---------------------------------------------------------------- 腕と頭の向き
const _eu = new THREE.Euler(0, 0, 0, 'ZYX'), _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion();
// RPGCraft の角度 (x, y, z) へ k だけ寄せる
function mix(part, k, x, y, z) {
  if (k <= 0) return;
  _eu.set(x, -y, -z, 'ZYX'); _q.setFromEuler(_eu);
  if (k >= 1) part.quaternion.copy(_q); else part.quaternion.slerp(_q, k);
}
const set = (part, x, y, z) => mix(part, 1, x, y, z);
// 頭へ足す（RPGCraft の向きで）
function headAdd(P, x, y = 0, z = 0) { P.head.rotation.x += x; P.head.rotation.y -= y; P.head.rotation.z -= z; }
// 腕の先を target（体の中の座標）へ向ける。k で寄せる
const _d = new V3(), _down = new V3(0, -1, 0);
function aim(arm, target, k) {
  if (k <= 0) return;
  _d.copy(target).sub(arm.position).normalize();
  _q.setFromUnitVectors(_down, _d);
  if (k >= 1) arm.quaternion.copy(_q); else arm.quaternion.slerp(_q, k);
}
// 腰（脚の付け根）から上を前へ倒す（js/character.js の bendWaist と同じ。脚は立ったまま、すき間なし）
function bendWaist(P, th) {
  if (Math.abs(th) < 1e-4) return;
  const hip = P.rleg.position.y, bz = -2 * PX * P.torso.scale.z, c = Math.cos(th), s = Math.sin(th);
  for (const k of ['torso', 'head', 'rarm', 'larm']) {
    const o = P[k], dy = o.position.y - hip, dz = o.position.z - bz;
    o.position.y = hip + dy * c - dz * s; o.position.z = bz + dy * s + dz * c;
    _q.setFromAxisAngle(_X, th); o.quaternion.premultiply(_q);
  }
}
const _X = new V3(1, 0, 0), _Y = new V3(0, 1, 0), _Z = new V3(0, 0, 1);
// 腕を高く上げる時は、回す点（肩）を下げて、根元が胴の横につながって見えるようにする（character.js の手ふりと同じ）
function dropShoulder(P, arm, k) { arm.position.y -= 3 * PX * arm.scale.y * k; }

// 体の中の点：頭の前（口・あご・おでこ）。head の中の座標（px）から
const _hp = new V3();
function headPt(P, x, y, z) { P.head.updateMatrix(); return _hp.set(x * PX, y * PX, z * PX).applyMatrix4(P.head.matrix); }
// 手の先（腕の端の面のまん中）と、腕の向き（肩 → 手）
function handEnd(arm, out = new V3()) { arm.updateMatrix(); return out.set(0, -12 * PX, 0).applyMatrix4(arm.matrix); }
function armDir(arm, out = new V3()) { return out.set(0, -1, 0).applyQuaternion(arm.quaternion).normalize(); }

// ---------------------------------------------------------------- 箱どうしの重なり（向きのある箱。分離軸で調べる）
class OB { constructor() { this.c = new V3(); this.u = [new V3(), new V3(), new V3()]; this.e = [0, 0, 0]; } }
const _m4 = new THREE.Matrix4();
function setOB(ob, m, ctr, hx, hy, hz) {
  const el = m.elements, h = [hx, hy, hz];
  for (let i = 0; i < 3; i++) { const x = el[i * 4], y = el[i * 4 + 1], z = el[i * 4 + 2], L = Math.hypot(x, y, z) || 1; ob.u[i].set(x / L, y / L, z / L); ob.e[i] = h[i] * L; }
  ob.c.copy(ctr).applyMatrix4(m);
  return ob;
}
const _R = [[0, 0, 0], [0, 0, 0], [0, 0, 0]], _AR = [[0, 0, 0], [0, 0, 0], [0, 0, 0]], _t = new V3();
// eps：これより浅い重なり（触れているだけ）は重なりにしない
export function obHit(a, b, eps = 0.2 * PX) {
  const ae = [a.e[0] - eps / 2, a.e[1] - eps / 2, a.e[2] - eps / 2], be = [b.e[0] - eps / 2, b.e[1] - eps / 2, b.e[2] - eps / 2];
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) { _R[i][j] = a.u[i].dot(b.u[j]); _AR[i][j] = Math.abs(_R[i][j]) + 1e-6; }
  _t.copy(b.c).sub(a.c); const t = [_t.dot(a.u[0]), _t.dot(a.u[1]), _t.dot(a.u[2])];
  const R = _R, AR = _AR;
  for (let i = 0; i < 3; i++) if (Math.abs(t[i]) > ae[i] + be[0] * AR[i][0] + be[1] * AR[i][1] + be[2] * AR[i][2]) return false;
  for (let j = 0; j < 3; j++) if (Math.abs(t[0] * R[0][j] + t[1] * R[1][j] + t[2] * R[2][j]) > ae[0] * AR[0][j] + ae[1] * AR[1][j] + ae[2] * AR[2][j] + be[j]) return false;
  if (Math.abs(t[2] * R[1][0] - t[1] * R[2][0]) > ae[1] * AR[2][0] + ae[2] * AR[1][0] + be[1] * AR[0][2] + be[2] * AR[0][1]) return false;
  if (Math.abs(t[2] * R[1][1] - t[1] * R[2][1]) > ae[1] * AR[2][1] + ae[2] * AR[1][1] + be[0] * AR[0][2] + be[2] * AR[0][0]) return false;
  if (Math.abs(t[2] * R[1][2] - t[1] * R[2][2]) > ae[1] * AR[2][2] + ae[2] * AR[1][2] + be[0] * AR[0][1] + be[1] * AR[0][0]) return false;
  if (Math.abs(t[0] * R[2][0] - t[2] * R[0][0]) > ae[0] * AR[2][0] + ae[2] * AR[0][0] + be[1] * AR[1][2] + be[2] * AR[1][1]) return false;
  if (Math.abs(t[0] * R[2][1] - t[2] * R[0][1]) > ae[0] * AR[2][1] + ae[2] * AR[0][1] + be[0] * AR[1][2] + be[2] * AR[1][0]) return false;
  if (Math.abs(t[0] * R[2][2] - t[2] * R[0][2]) > ae[0] * AR[2][2] + ae[2] * AR[0][2] + be[0] * AR[1][1] + be[1] * AR[1][0]) return false;
  if (Math.abs(t[1] * R[0][0] - t[0] * R[1][0]) > ae[0] * AR[1][0] + ae[1] * AR[0][0] + be[1] * AR[2][2] + be[2] * AR[2][1]) return false;
  if (Math.abs(t[1] * R[0][1] - t[0] * R[1][1]) > ae[0] * AR[1][1] + ae[1] * AR[0][1] + be[0] * AR[2][2] + be[2] * AR[2][0]) return false;
  if (Math.abs(t[1] * R[0][2] - t[0] * R[1][2]) > ae[0] * AR[1][2] + ae[1] * AR[0][2] + be[0] * AR[2][1] + be[1] * AR[2][0]) return false;
  return true;
}
const ZERO = new V3();
// 体の部位の箱（体の中の座標）。腕・脚は肌の箱（4×12×4）、頭は 8×8×8、胴は 8×12×4
// 腕は肩の付け根の 2.5px を除く（付け根は肩の関節で、胴の角と少し重なってつながって見える所。島のほかの動きと同じ）
const ARM_TRIM = 2.5 * PX, _trim = new V3(0, -ARM_TRIM / 2, 0);
function partOB(P, key, ob = new OB()) {
  const g = P[key], m = g.userData.kneeOn ? g.userData.thigh : g.children[0]; // 腰かけてひざを曲げている時は、もも
  g.updateMatrix(); m.updateMatrix(); _m4.multiplyMatrices(g.matrix, m.matrix);
  const p = m.geometry.parameters;
  if (key === 'rarm' || key === 'larm') return setOB(ob, _m4, _trim, p.width / 2, p.height / 2 - ARM_TRIM / 2, p.depth / 2);
  return setOB(ob, _m4, ZERO, p.width / 2, p.height / 2, p.depth / 2);
}
function bodyOBs(P, keys = ['head', 'torso', 'rarm', 'larm', 'rleg', 'lleg']) {
  const o = P._obs || (P._obs = {});
  for (const k of keys) o[k] = partOB(P, k, o[k] || new OB());
  return o;
}
// 腕が頭・胴・脚・もう片方の腕に入っていたら、外へ少しずつ開く（いちばん少ない量で止める）
const _ad = new V3(), _out = new V3(), _ax = new V3();
function settleArms(P) {
  for (let it = 0; it < 64; it++) {
    const o = bodyOBs(P);
    let moved = false;
    for (const [k, side] of [['rarm', -1], ['larm', 1]]) {
      const a = o[k];
      const bad = obHit(a, o.head) || obHit(a, o.torso) || obHit(a, o.rleg) || obHit(a, o.lleg) || obHit(o.rarm, o.larm);
      if (!bad) continue;
      // 手の先が体のまん中から離れる向きへ回す（下ろした腕も上げた腕も、外へ開く）
      armDir(P[k], _ad);
      // 頭に入る時：上げた腕は外へ、前へ出した腕（口もとへ運ぶ腕）は下へ逃がす。胴・脚・腕どうしは外へ
      if (obHit(a, o.head) && _ad.y < 0.6) _out.set(0, -1, 0); else _out.set(side, 0, 0);
      _ax.crossVectors(_ad, _out);
      if (_ax.lengthSq() < 1e-6) _ax.set(0, 0, side); _q.setFromAxisAngle(_ax.normalize(), 0.05); P[k].quaternion.premultiply(_q); moved = true;
    }
    if (!moved) return it;
  }
  return 64;
}

// ---------------------------------------------------------------- 手に持つ物（箱を組んだ小さな模型。手の先に置き、体に入っていたら外へ押し出す）
const MAT = {};
const mat = (c, o = {}) => MAT[c + JSON.stringify(o)] || (MAT[c + JSON.stringify(o)] = new THREE.MeshLambertMaterial({ color: c, ...o }));
function bx(g, w, h, d, c, x, y, z) { const m = new THREE.Mesh(new THREE.BoxGeometry(w * PX, h * PX, d * PX), mat(c)); m.position.set(x * PX, y * PX, z * PX); m.castShadow = true; g.add(m); return m; }
// half：形の外側の半分（px）、ctr：外側のまん中（px）、grip：手が持つ所（px）。どれも物の中の座標
function done(g, half, ctr, grip) { g.userData.half = new V3(...half).multiplyScalar(PX); g.userData.ctr = new V3(...ctr).multiplyScalar(PX); g.userData.grip = new V3(...grip).multiplyScalar(PX); return g; }
const PROPS = {
  // 木のお椀にシチュー（にんじん・いも）。外 6×3×6
  bowl() {
    // 下ほど細い 3 段（丸く見えるように）：高台 2.4 → 胴 3.6 → ふち 5。中にシチュー
    const g = new THREE.Group(), W = 0x8a5a2e, WD = 0x6a4220, WL = 0xa8743e;
    bx(g, 2.4, 0.6, 2.4, WD, 0, -1.2, 0); // 高台
    bx(g, 3.8, 0.9, 3.8, W, 0, -0.45, 0); // 下の胴
    for (const s of [-1, 1]) { bx(g, 5, 1.3, 0.7, s > 0 ? WL : W, 0, 0.65, s * 2.15); bx(g, 0.7, 1.3, 3.6, s > 0 ? W : WD, s * 2.15, 0.65, 0); } // ふち
    bx(g, 3.6, 1.0, 3.6, W, 0, 0.3, 0); // 内の底
    bx(g, 3.6, 0.3, 3.6, 0xc8743a, 0, 0.95, 0); // シチュー
    bx(g, 0.8, 0.4, 0.8, 0xf0a040, -0.8, 1.15, 0.5); bx(g, 0.8, 0.4, 0.8, 0xf2e6c0, 0.8, 1.15, -0.7); bx(g, 0.6, 0.4, 0.6, 0x5aa040, 0.3, 1.15, 1.0);
    return done(g, [2.5, 1.4, 2.5], [0, -0.1, 0], [0, -1.5, 0]);
  },
  // さじ：柄は +z へ 5px、先に皿
  spoon() {
    const g = new THREE.Group(), C = 0xb9a27a;
    bx(g, 0.7, 0.6, 5, C, 0, 0, 2.5); bx(g, 1.8, 0.6, 2.2, 0xd4c094, 0, 0.1, 6.0); bx(g, 1.2, 0.3, 1.4, 0xc8743a, 0, 0.45, 6.0);
    return done(g, [0.9, 0.5, 3.55], [0, 0.1, 3.55], [0, 0, 0]);
  },
  // 木のジョッキ：胴 4×5×4、鉄の輪 2 本、取っ手は -x、上に泡
  mug() {
    const g = new THREE.Group(), W = 0x9a6634, WD = 0x704620, IR = 0x6c7078;
    bx(g, 3.4, 4.2, 3.4, W, 0, 0, 0); bx(g, 3.7, 0.5, 3.7, IR, 0, -1.35, 0); bx(g, 3.7, 0.5, 3.7, IR, 0, 1.15, 0);
    bx(g, 0.8, 2.6, 1.0, WD, -2.6, 0, 0); bx(g, 0.9, 0.7, 1.0, WD, -2.05, 1.0, 0); bx(g, 0.9, 0.7, 1.0, WD, -2.05, -1.0, 0); // 取っ手
    bx(g, 3.6, 0.9, 3.6, 0xfff6e0, 0, 2.5, 0); bx(g, 1.0, 0.7, 0.5, 0xfff6e0, 0.8, 1.9, 1.95); // 泡と、ふちから垂れる泡
    return done(g, [2.3, 2.6, 2.0], [-0.7, 0.35, 0.05], [-2.6, 0, 0]);
  },
  // 湯のみ（茶色の釉）とお茶
  cup() {
    const g = new THREE.Group();
    bx(g, 2.2, 0.5, 2.2, 0x7a4a2a, 0, -1.25, 0); bx(g, 3, 2.4, 3, 0x9a5a34, 0, 0.2, 0); bx(g, 3.1, 0.5, 3.1, 0xc08a5a, 0, 1.2, 0); bx(g, 2.3, 0.2, 2.3, 0x7a9a3a, 0, 1.38, 0);
    return done(g, [1.55, 1.5, 1.55], [0, -0.0, 0], [-1.5, 0, 0]);
  },
  saucer() {
    const g = new THREE.Group();
    bx(g, 5, 0.6, 5, 0xe8e2d4, 0, 0, 0); bx(g, 3, 0.3, 3, 0xd4ccb8, 0, -0.45, 0);
    return done(g, [2.5, 0.45, 2.5], [0, -0.15, 0], [0, -0.6, 0]);
  },
  bread() {
    const g = new THREE.Group();
    bx(g, 4.6, 2.2, 2.6, 0xc8863a, 0, 0, 0); bx(g, 4.0, 0.6, 2.0, 0xe0a85a, 0, 1.3, 0); bx(g, 0.5, 0.3, 1.8, 0xf0d8a0, -0.8, 1.65, 0); bx(g, 0.5, 0.3, 1.8, 0xf0d8a0, 0.8, 1.65, 0);
    return done(g, [2.3, 1.8, 1.3], [0, 0.5, 0], [-2.3, 0, 0]);
  },
  parcel() {
    const g = new THREE.Group();
    bx(g, 4, 3.4, 4, 0xe8d8b0, 0, 0, 0); bx(g, 4.2, 3.6, 0.8, 0xd04848, 0, 0, 0); bx(g, 0.8, 3.6, 4.2, 0xd04848, 0, 0, 0);
    bx(g, 1.4, 0.8, 0.8, 0xe86060, -0.8, 2.1, 0); bx(g, 1.4, 0.8, 0.8, 0xe86060, 0.8, 2.1, 0);
    return done(g, [2.1, 2.1, 2.1], [0, 0.4, 0], [0, -1.7, 0]);
  },
  apple() {
    const g = new THREE.Group();
    bx(g, 3, 2.8, 3, 0xc8302c, 0, 0, 0); bx(g, 2.2, 0.6, 2.2, 0xe04a40, 0, 1.6, 0); bx(g, 0.5, 1.2, 0.5, 0x5a3a1a, 0, 2.3, 0); bx(g, 1.2, 0.4, 0.7, 0x4aa040, 0.7, 2.5, 0);
    return done(g, [1.5, 1.85, 1.5], [0, 0.85, 0], [0, -1.4, 0]);
  },
  fish() {
    const g = new THREE.Group();
    bx(g, 6, 2.2, 1.4, 0x8ea0b8, 0, 0, 0); bx(g, 5, 0.8, 1.5, 0xe8eef4, 0, -0.8, 0); bx(g, 1.6, 2.6, 0.8, 0x6a7c94, -3.6, 0, 0); bx(g, 0.6, 0.6, 1.6, 0x202428, 2.2, 0.4, 0);
    return done(g, [4.4, 1.3, 0.8], [-0.6, 0, 0], [0, -1.1, 0]);
  },
  coin() {
    const g = new THREE.Group();
    bx(g, 2.6, 2.6, 0.6, 0xe8b830, 0, 0, 0); bx(g, 1.6, 1.6, 0.8, 0xffd860, 0, 0, 0);
    return done(g, [1.3, 1.3, 0.4], [0, 0, 0], [0, -1.3, 0]);
  },
  // 直す品：木のおけ（鉄の輪がゆるんだのを打ち直す）
  bucket() {
    const g = new THREE.Group();
    bx(g, 4, 4, 4, 0x9a6a3a, 0, 0, 0); bx(g, 4.3, 0.6, 4.3, 0x6c7078, 0, 1.0, 0); bx(g, 4.3, 0.6, 4.3, 0x6c7078, 0, -1.2, 0); bx(g, 3.2, 0.3, 3.2, 0x5a3a1a, 0, 1.9, 0);
    return done(g, [2.15, 2.0, 2.15], [0, 0, 0], [-2.0, 0, 0]);
  },
};
function propOf(P, slot, kind) {
  const S = P._props || (P._props = {});
  let p = S[slot];
  if (!p || p.userData.kind !== kind) {
    if (p) P.body.remove(p);
    p = PROPS[kind](); p.userData.kind = kind; P.body.add(p); S[slot] = p;
  }
  p.visible = true; p.userData.used = true;
  return p;
}
const _pob = new OB(), _gp = new V3(), _push = new V3(), _pc = new V3();
// 物を置く：手の先 at に grip が来るように。向きは quat。体の部位に入っていたら、入っている部位から離れる向きへ少しずつ押し出す
function place(P, p, at, quat, avoid) {
  p.quaternion.copy(quat);
  _gp.copy(p.userData.grip).applyQuaternion(quat);
  p.position.copy(at).sub(_gp);
  const o = bodyOBs(P);
  for (let it = 0; it < 30; it++) {
    p.updateMatrix(); setOB(_pob, p.matrix, p.userData.ctr, p.userData.half.x, p.userData.half.y, p.userData.half.z);
    let hitK = null;
    for (const k of avoid) if (obHit(_pob, o[k])) { hitK = k; break; }
    if (!hitK) { for (const q of P._placed || []) if (q !== p && q.visible && q.userData.used && obHit(_pob, q.userData.ob)) { hitK = q; break; } }
    if (!hitK) break;
    const c = typeof hitK === 'string' ? o[hitK].c : hitK.userData.ob.c;
    _push.copy(_pob.c).sub(c); if (_push.lengthSq() < 1e-8) _push.set(0, 1, 0);
    p.position.addScaledVector(_push.normalize(), 0.3 * PX);
  }
  p.updateMatrix();
  const ob = p.userData.ob || (p.userData.ob = new OB());
  setOB(ob, p.matrix, p.userData.ctr, p.userData.half.x, p.userData.half.y, p.userData.half.z);
  (P._placed || (P._placed = [])).includes(p) || P._placed.push(p);
}
const ALL = ['head', 'torso', 'rarm', 'larm', 'rleg', 'lleg'];
const _qa = new THREE.Quaternion(), _qb = new THREE.Quaternion(), _hv = new V3(), _hv2 = new V3(), _dir = new V3();
// 立てて持つ（x 軸まわりに tilt、y 軸まわりに yaw）
function uprightQ(tilt = 0, yaw = 0, roll = 0) { _eu.set(tilt, yaw, roll, 'YXZ'); return _qa.setFromEuler(_eu); }
function hold(P, slot, kind, arm, tilt = 0, yaw = 0, roll = 0) {
  const p = propOf(P, slot, kind);
  place(P, p, handEnd(P[arm], _hv), uprightQ(tilt, yaw, roll), ALL);
  return p;
}
// 両手の間に載せる（手のひらの間の少し上）
function holdBoth(P, slot, kind, spin = 0) {
  const p = propOf(P, slot, kind);
  handEnd(P.rarm, _hv); handEnd(P.larm, _hv2); _hv.add(_hv2).multiplyScalar(0.5);
  place(P, p, _hv, uprightQ(0, spin), ALL);
  return p;
}
// 柄の物（さじ）：+z を dir へ向ける
function holdPointing(P, slot, kind, arm, dir) {
  const p = propOf(P, slot, kind);
  _qb.setFromUnitVectors(_Z, _dir.copy(dir).normalize());
  place(P, p, handEnd(P[arm], _hv), _qb, ALL);
  return p;
}

// ---------------------------------------------------------------- 粒（湯気・泡・食べかす・汗・火花・きらきら）。時刻だけで決める（どの画面でも同じ）
const FX_N = 24;
function fxPool(ch) {
  let F = ch.userData.fx;
  if (!F) {
    F = ch.userData.fx = [];
    for (let i = 0; i < FX_N; i++) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshLambertMaterial({ color: 0xffffff, transparent: true, depthWrite: false }));
      m.visible = false; ch.add(m); F.push(m);
    }
  }
  return F;
}
// 体の中の点 → 村人の根の座標
const _rp = new V3();
function toRoot(P, v) { P.body.updateMatrix(); return _rp.copy(v).applyMatrix4(P.body.matrix); }
const FXC = { steam: [0xffffff, 0.55], foam: [0xfff4dc, 0.95], crumb: [0xc8904a, 1], sweat: [0x9fd8ff, 0.9], spark: [0xffd040, 1], twinkle: [0xfff0a0, 1], stew: [0xd07a40, 1] };
function fxDraw(ch, list) {
  const F = fxPool(ch); let n = 0;
  for (const f of list) {
    if (n >= FX_N) break;
    const m = F[n++], [c, a] = FXC[f.k] || [0xffffff, 1];
    m.visible = true; m.position.copy(f.p); m.scale.setScalar(f.s * PX);
    m.material.color.setHex(c); m.material.opacity = a * (f.a ?? 1);
    m.rotation.set(f.r || 0, (f.r || 0) * 1.3, 0);
  }
  for (; n < FX_N; n++) F[n].visible = false;
}
// 湯気：器の上から、ゆらゆら上がって消える
function steam(out, P, top, age, n = 4) {
  if (!top) return;
  for (let i = 0; i < n; i++) {
    const u = phase(age / 34 + i / n, 1);
    const p = toRoot(P, top).clone();
    p.x += Math.sin(age * 0.11 + i * 2.1) * 0.7 * PX * (0.4 + u); p.y += u * 5 * PX; p.z += Math.cos(age * 0.09 + i * 1.7) * 0.6 * PX * (0.4 + u);
    out.push({ k: 'steam', p, s: lerp(0.7, 1.3, u), a: Math.sin(u * Math.PI) * 0.7 });
  }
}
// はねる粒（泡・食べかす・汗・火花）：t0 から dur の間、放物線
function burst(out, P, from, age, t0, kind, n, sp = 1, dur = 14, seed = 1) {
  const e = age - t0; if (e < 0 || e > dur) return;
  const u = e / dur;
  for (let i = 0; i < n; i++) {
    const h = hash(seed * 31 + i, t0 | 0), ax = ((h & 255) / 255 - 0.5) * 2, az = (((h >> 8) & 255) / 255 - 0.5) * 2, up = 0.6 + ((h >> 16) & 255) / 255 * 0.6;
    const p = toRoot(P, from).clone();
    p.x += ax * 3 * PX * u * sp; p.z += az * 3 * PX * u * sp; p.y += (up * 6 * u - 9 * u * u) * PX * sp;
    out.push({ k: kind, p, s: kind === 'steam' ? 1.2 : 0.7, a: 1 - u * u, r: e * 0.3 + i });
  }
}

// ---------------------------------------------------------------- 頭の上の印（♪ ! ? … !! !? Zz）
const ICON_TEX = {};
function iconTex(s, color) {
  const key = s + color;
  if (ICON_TEX[key]) return ICON_TEX[key];
  const c = document.createElement('canvas'); c.width = 128; c.height = 128;
  const g = c.getContext('2d');
  g.font = '900 84px "BIZ UDPGothic","Yu Gothic","Meiryo",sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.lineJoin = 'round'; g.lineWidth = 16; g.strokeStyle = 'rgba(30,24,20,0.9)';
  g.strokeText(s, 66, 70); g.fillStyle = 'rgba(30,24,20,0.9)'; g.fillText(s, 66, 70); // 影（右下へずらして立体に見せる）
  g.strokeText(s, 62, 64); g.fillStyle = '#' + color.toString(16).padStart(6, '0'); g.fillText(s, 62, 64);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  return (ICON_TEX[key] = t);
}
function iconDraw(ch, ic) {
  let sp = ch.userData.icon;
  if (!ic || ic.a <= 0.02) { if (sp) sp.visible = false; return; }
  if (!sp) { sp = ch.userData.icon = new THREE.Sprite(new THREE.SpriteMaterial({ transparent: true, depthWrite: false })); ch.add(sp); }
  const tex = iconTex(ic.s, ic.c);
  if (sp.material.map !== tex) { sp.material.map = tex; sp.material.needsUpdate = true; }
  const P = ch.userData.parts, top = P.body.position.y + P.head.position.y + 8 * PX * P.head.scale.y;
  sp.visible = true; sp.material.opacity = ic.a;
  const pop = 0.85 + 0.15 * ic.a;
  sp.scale.setScalar(0.62 * pop); sp.position.set(0, top + 0.52 + (ic.bob || 0), 0);
}

// ---------------------------------------------------------------- 顔（スキンの顔の正面 8×8 を書きかえた絵に差しかえる）
// スキンの顔の正面は (8,8)〜(15,15)。島のスキン（js/skingen.js）は：まゆ 3 段目・目 4 段目（u 1,2 と 5,6）・口 6 段目（u 3,4）。
// 2 頭身（chibi）は目が 4・5 段目の 2 段（js/character.js の chibiTexture）。
const FACE_TEX = new Map();
const dist = (a, b) => Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) + Math.abs(a[2] - b[2]);
const tone = (c, f) => c.map((x) => Math.max(0, Math.min(255, Math.round(x * f))));
const mixc = (a, b, k) => a.map((x, i) => Math.round(x + (b[i] - x) * k));
function faceCanvas(src, chibi, name) {
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const g = c.getContext('2d', { willReadFrequently: true }); g.imageSmoothingEnabled = false; g.drawImage(src, 0, 0, 64, 64);
  const img = g.getImageData(8, 8, 8, 8), D = img.data;
  const get = (u, v) => { const i = (v * 8 + u) * 4; return [D[i], D[i + 1], D[i + 2]]; };
  const put = (u, v, col) => { if (u < 0 || u > 7 || v < 0 || v > 7) return; const i = (v * 8 + u) * 4; D[i] = col[0]; D[i + 1] = col[1]; D[i + 2] = col[2]; D[i + 3] = 255; };
  const B = 3, E = chibi ? [4, 5] : [4], M = 6, CH = chibi ? 6 : 5, EL = E[E.length - 1];
  // 肌：下の段でいちばん多い色
  const cnt = new Map(); let skin = get(1, 6), best = 0;
  for (let v = chibi ? 6 : 5; v <= 7; v++) for (let u = 0; u < 8; u++) { if (v === M && (u === 3 || u === 4)) continue; const p = get(u, v), k = p.join(','); const n = (cnt.get(k) || 0) + 1; cnt.set(k, n); if (n > best) { best = n; skin = p; } }
  const brow0 = get(1, B), brow = dist(brow0, skin) > 40 ? brow0 : tone(skin, 0.55);
  const eye = get(2, EL), lid = mixc(tone(brow, 0.8), skin, 0.15);
  const lip0 = get(3, M), lip = dist(lip0, skin) > 30 ? lip0 : mixc(tone(skin, 0.7), [170, 70, 70], 0.4);
  const dark = [92, 32, 38], tongue = [200, 86, 96], white = [246, 246, 248], pink = mixc(skin, [244, 112, 124], 0.5);
  const skinAt = (u, v) => { const p = get(u === 3 || u === 4 ? 1 : u, v); return dist(p, skin) < 60 ? p : skin; }; // 口のまわりを消す色（ひげの人はひげのまま）
  const isSkin = (u, v) => dist(get(u, v), skin) < 50;
  const ops = {
    eyesClosed() { for (const v of E) for (const u of [1, 2, 5, 6]) put(u, v, skin); for (const u of [1, 2, 5, 6]) put(u, EL, lid); },
    eyesHappy() { for (const v of E) for (const u of [1, 2, 5, 6]) put(u, v, skin); for (const u of [1, 2, 5, 6]) put(u, EL, lid); if (chibi) { put(1, 5, skin); put(6, 5, skin); put(1, 4, lid); put(6, 4, lid); put(2, 4, skin); put(5, 4, skin); } },
    eyesHalf() { if (chibi) { for (const u of [1, 2, 5, 6]) put(u, 4, lid); put(1, 5, skin); put(6, 5, skin); } else { put(1, 4, lid); put(6, 4, lid); put(2, 4, mixc(eye, lid, 0.45)); put(5, 4, mixc(eye, lid, 0.45)); } },
    eyesWide() {
      if (chibi) { put(2, 4, white); put(5, 4, white); put(1, 4, white); put(6, 4, white); put(1, 5, white); put(6, 5, white); put(2, 5, eye); put(5, 5, eye); }
      else { for (const u of [1, 2, 5, 6]) put(u, B, white); put(1, 4, white); put(6, 4, white); put(2, 4, eye); put(5, 4, eye); }
    },
    browsUp() { for (const u of [1, 2, 5, 6]) { if (dist(get(u, B), brow) < 30) put(u, B, skin); if (isSkin(u, B - 1)) put(u, B - 1, brow); } },
    browsAngry() { for (const u of [1, 6]) { if (dist(get(u, B), brow) < 30) put(u, B, skin); if (isSkin(u, B - 1)) put(u, B - 1, brow); } put(2, B, tone(brow, 0.85)); put(5, B, tone(brow, 0.85)); },
    browsWorry() { for (const u of [2, 5]) { if (dist(get(u, B), brow) < 30) put(u, B, skin); if (isSkin(u, B - 1)) put(u, B - 1, brow); } put(1, B, brow); put(6, B, brow); },
    clearMouth() { for (const u of [2, 3, 4, 5]) { put(u, M, skinAt(u, M)); if (!chibi && u >= 2 && u <= 5) put(u, 7, skinAt(u, 7)); } },
    smile() { ops.clearMouth(); put(2, M, lip); put(5, M, lip); put(3, 7, lip); put(4, 7, lip); },
    bigMouth() { ops.clearMouth(); for (const u of [2, 3, 4, 5]) put(u, M, dark); put(3, 7, tongue); put(4, 7, tongue); },
    talk() { ops.clearMouth(); put(3, M, dark); put(4, M, dark); put(3, 7, mixc(dark, tongue, 0.5)); put(4, 7, mixc(dark, tongue, 0.5)); },
    oMouth() { ops.clearMouth(); put(3, M, dark); put(4, M, dark); put(3, 7, dark); put(4, 7, dark); },
    frown() { ops.clearMouth(); put(3, M, lip); put(4, M, lip); put(2, 7, lip); put(5, 7, lip); },
    wavy() { ops.clearMouth(); put(2, 7, lip); put(3, M, lip); put(4, 7, lip); put(5, M, lip); },
    blush() { for (const u of [1, 6]) if (isSkin(u, CH)) put(u, CH, pink); if (!chibi) { if (isSkin(0, CH)) put(0, CH, mixc(skin, pink, 0.5)); if (isSkin(7, CH)) put(7, CH, mixc(skin, pink, 0.5)); } },
  };
  const FACES = {
    blink: ['eyesClosed'], smile: ['smile'], joy: ['eyesHappy', 'browsUp', 'bigMouth', 'blush'], talk: ['talk'],
    surprise: ['eyesWide', 'browsUp', 'oMouth'], anger: ['browsAngry', 'frown'], worry: ['browsWorry', 'wavy'],
    sleepy: ['eyesHalf'], yawn: ['eyesClosed', 'oMouth'], tired: ['eyesHalf', 'browsWorry', 'talk'], blush: ['blush'],
    chew: ['eyesClosed', 'talk'], sip: ['eyesClosed'],
  };
  for (const part of name.split('+')) for (const op of FACES[part] || []) ops[op]();
  g.putImageData(img, 8, 8);
  return c;
}
export const FACE_NAMES = ['blink', 'smile', 'joy', 'talk', 'surprise', 'anger', 'worry', 'sleepy', 'yawn', 'tired', 'blush', 'chew', 'sip'];
function faceTexture(base, chibi, name) {
  const key = base.uuid + '|' + name;
  if (FACE_TEX.has(key)) return FACE_TEX.get(key);
  const src = base.image;
  if (!src || (src.tagName === 'IMG' && !(src.complete && src.naturalWidth))) return null;
  if (src.tagName === 'CANVAS') { try { if (src.getContext('2d').getImageData(9, 12, 1, 1).data[3] === 0) return null; } catch (e) { return null; } } // 2 頭身の絵は、スキンを読みこんで描き終わってから
  const t = new THREE.CanvasTexture(faceCanvas(src, chibi, name));
  t.magFilter = THREE.NearestFilter; t.minFilter = THREE.NearestFilter; t.generateMipmaps = false; t.colorSpace = THREE.SRGBColorSpace;
  FACE_TEX.set(key, t);
  return t;
}
// まばたき：人ごとに 3.4〜5.4 秒に 1 回、0.14 秒
export function blinking(ch, sec) {
  const s = ch.userData.seed || 0, per = 3.4 + s * 2;
  return phase(sec + s * 7.3, per) < 0.14;
}
// 顔を決めて差しかえる。face を渡さなければ applyAct が決めた顔。顔が無い時はまばたきだけ
export function updateFace(ch, sec, face) {
  const P = ch.userData.parts, h = P && P.head.children[0];
  if (!h || typeof document === 'undefined') return;
  if (!h.userData.faceMat) { h.userData.baseMap = h.material.map; h.material = h.material.clone(); h.userData.faceMat = h.material; }
  let f = face !== undefined ? face : ch.userData.actFace || null;
  if (!f && blinking(ch, sec)) f = 'blink';
  if (f && f.startsWith('+')) f = blinking(ch, sec) ? 'blink' + f : f.slice(1);
  const base = h.userData.baseMap, map = f ? faceTexture(base, !!ch.userData.chibi, f) || base : base;
  if (h.material.map !== map) { h.material.map = map; h.material.needsUpdate = true; }
}

// ---------------------------------------------------------------- 腰かける
// 座面の高さ seatTop（村人の足もとから）に腰かける：ひざで曲げる。もも（脚の上 8px）は座面の上を前へ、すね（下 10px）は ひざから真下へ地面まで。
// 脚の箱は 1 本なので、腰かける間だけ「もも」と「すね」の 2 つの箱（同じスキンの場所）に差しかえる。2 頭身は脚が短いので前へまっすぐのまま
// 脚の付け根を胴の後ろの端まで下げて、ももの下の面＝座面（めり込みなし・すき間なし）。すねの下＝地面になるのは seatTop が 6px（0.375）の時
function legGeo(ox, oy, r0, r1, grow) {
  const w = 4, d = 4, h = r1 - r0, g = new THREE.BoxGeometry((w + grow) * PX, (h + grow) * PX, (d + grow) * PX);
  const y = oy + d + r0, rects = [[ox + d + w, y, d, h], [ox, y, d, h], [ox + d, oy, w, d], [ox + d + w, oy, w, d], [ox + d, y, w, h], [ox + 2 * d + w, y, w, h]];
  const uv = g.attributes.uv;
  rects.forEach(([x, yy, rw, rh], f) => {
    const u0 = x / 64, u1 = (x + rw) / 64, v0 = 1 - yy / 64, v1 = 1 - (yy + rh) / 64;
    if (f === 3) { uv.setXY(f * 4, u0, v1); uv.setXY(f * 4 + 1, u1, v1); uv.setXY(f * 4 + 2, u0, v0); uv.setXY(f * 4 + 3, u1, v0); }
    else { uv.setXY(f * 4, u0, v0); uv.setXY(f * 4 + 1, u1, v0); uv.setXY(f * 4 + 2, u0, v1); uv.setXY(f * 4 + 3, u1, v1); }
  });
  uv.needsUpdate = true; return g;
}
const KG = {};
const kneeGeo = (k, ...a) => KG[k] || (KG[k] = legGeo(...a));
const THIGH = 8, SHIN0 = 2; // もも：脚の上 0〜8px。すね：2〜12px（ひざの角でももと重なる）
function kneeOf(leg, left) {
  if (leg.userData.knee) return leg.userData.knee;
  const base = leg.children[0].material, over = leg.children[1].material, [bx, by, ox, oy] = left ? [16, 48, 0, 48] : [0, 16, 0, 32];
  const g = new THREE.Group(), mk = (geo, m, y) => { const x = new THREE.Mesh(geo, m); x.position.y = y; x.castShadow = true; x.receiveShadow = true; return x; };
  const thigh = mk(kneeGeo((left ? 'l' : 'r') + 't', bx, by, 0, THIGH, 0), base, -THIGH / 2 * PX);
  g.add(thigh, mk(kneeGeo((left ? 'l' : 'r') + 'tp', ox, oy, 0, THIGH, 0.5), over, -THIGH / 2 * PX));
  const shin = new THREE.Group(); shin.position.y = -(THIGH - 2) * PX; shin.rotation.x = Math.PI / 2; g.add(shin);
  const sh = (12 - SHIN0) / 2 - 2; // すねの箱の上の面を、ももの上の面にそろえる
  shin.add(mk(kneeGeo((left ? 'l' : 'r') + 's', bx, by, SHIN0, 12, 0), base, -sh * PX), mk(kneeGeo((left ? 'l' : 'r') + 'sp', ox, oy, SHIN0, 12, 0.5), over, -sh * PX));
  g.visible = false; leg.add(g); leg.userData.knee = g; leg.userData.thigh = thigh;
  return g;
}
function kneeOn(leg, left, on) {
  const k = on ? kneeOf(leg, left) : leg.userData.knee; if (!k || leg.userData.kneeOn === on) return;
  for (const c of leg.children) { if (c === k) continue; if (on) { c.userData.vis = c.visible; c.visible = false; } else c.visible = c.userData.vis ?? true; }
  k.visible = on; leg.userData.kneeOn = on;
}
export function sitOn(ch, seatTop) {
  const P = ch.userData.parts, hip = P.rleg.position.y, half = 2 * PX * P.rleg.scale.z, knee = !ch.userData.chibi;
  P.body.position.y = seatTop + half - hip;
  for (const [l, s] of [[P.rleg, -1], [P.lleg, 1]]) { l.rotation.set(-Math.PI / 2, 0, s * (knee ? 0.02 : 0.05)); l.position.z = -2 * PX * P.torso.scale.z; kneeOn(l, s > 0, knee); }
  ch.userData.seated = seatTop;
}
export function standUp(ch) { const P = ch.userData.parts; if (!P) return; P.rleg.position.z = 0; P.lleg.position.z = 0; kneeOn(P.rleg, false, false); kneeOn(P.lleg, true, false); ch.userData.seated = null; }

// ---------------------------------------------------------------- 動きの表
// どの動きも c = { ch, P, t（始めてからの tick）, age（村人ごとにずらした時刻の tick）, k（入りと出 0..1）, o（呼ぶ側の指定）, fx（粒の入れ物） }
// pose(c)：腕・頭・体。props(c)：手の物。face(c)：顔の名前。icon(c)：頭の上の印 { s, c, a }。
// len：長さ（tick。0 はくり返し）。seat：座ってする事（腰かけていなければ、ひざの代わりに立ったまま）
const P_EAT = 120, P_BOWL = 80, P_ALE = 160, P_TEA = 200, SEG = 70, P_SHOP = 160, P_CALL = 320, GIVE_HAND = 24, TAKE_HAND = 40;
const flap = (age) => (age | 0) % 6 < 3; // 口のぱくぱく
const mouthPt = (P, fwd = 0) => headPt(P, 0, 1.6, 4 + fwd);
// 腕を口もとへ：口の少し前（物の長さ ahead px）を目がけて、k だけ寄せる
//   手は口より down px 下・ahead px 前（腕が頭の下の角に入らない所）。持った物（さじ・ジョッキ・湯のみ・パン）が残りを口までつなぐ。肩も少し下げる
//   腕が頭に入る時は、手を 0.5px ずつ下・前へずらして、入らないいちばん高い所にする（頭の傾きは先に決めておく）
const _q0 = new THREE.Quaternion(), _hob = new OB(), _aob = new OB();
function toMouth(P, arm, k, ahead, down = 5, side = -1) {
  if (k <= 0) return;
  dropShoulder(P, arm, 0.8 * k);
  _q0.copy(arm.quaternion);
  partOB(P, 'head', _hob);
  for (let i = 0; i < 16; i++) {
    const m = mouthPt(P, ahead + i * 0.25).clone(); m.x += side * 1.2 * PX; m.y -= (down + i * 0.5) * PX;
    arm.quaternion.copy(_q0); aim(arm, m, k);
    if (!obHit(partOB(P, arm === P.rarm ? 'rarm' : 'larm', _aob), _hob)) return;
  }
}
// 隣の人（o.partner：{ x, z } 世界の位置）の方へ首を向ける
function lookAt(c, w) {
  const p = c.o.partner; if (!p || w <= 0) return;
  const ch = c.ch, ang = Math.atan2(p.x - ch.position.x, p.z - ch.position.z) - ch.rotation.y;
  let rel = Math.atan2(Math.sin(ang), Math.cos(ang)); rel = Math.max(-1.1, Math.min(1.1, rel));
  c.P.head.rotation.y = lerp(c.P.head.rotation.y, rel, w);
}
// 相手（o.partner）の位置を、この村人の向きの中の座標で（x＝村人の左、z＝前）
function partnerLocal(c) {
  const p = c.o.partner; if (!p) return null;
  const ch = c.ch, s = ch.scale.x || 1, dx = (p.x - ch.position.x) / s, dz = (p.z - ch.position.z) / s, a = -ch.rotation.y, ca = Math.cos(a), sa = Math.sin(a);
  return { x: dx * ca + dz * sa, z: -dx * sa + dz * ca };
}
// 座って話す・聞く（SeatActs の最後）：free は口へ運んでいない度合い
function seatTalk(c, free, leftFree) {
  const { P, age, o } = c; if (!o.partner) return;
  lookAt(c, 0.85 * free);
  if (o.speak) {
    if (leftFree) mix(P.larm, free, -1.0 + Math.sin(age * 0.28) * 0.2, 0.2 + Math.cos(age * 0.19) * 0.15, -0.05);
    headAdd(P, 0, 0, Math.sin(age * 0.13) * 0.05 * free);
  } else headAdd(P, Math.max(0, Math.sin(age * 0.35)) * 0.12 * free * (Math.sin(age * 0.05) > 0.3 ? 1 : 0));
}
const seatFace = (c, base) => { if (base) return base; if (c.o.partner && c.o.speak && (c.age | 0) % 40 < 30) return flap(c.age) ? 'talk' : 'smile'; return null; };
// 店の動きの入りと出
const env = (t, len) => sm(t, 0, 4) * (1 - sm(t, len - 7, len));
// 渡した後：0 手をふる・1 おじぎ・2 拍手・3 大喜び
const farewell = (o) => (o.big ? 3 : o.farewell ?? 1);
function giveBow(o, t) {
  let lean = t < GIVE_HAND ? lerp(0.2, 0.1, sm(t, 4, 9)) : 0.1 * (1 - sm(t, GIVE_HAND, GIVE_HAND + 4));
  const f = farewell(o);
  if (f === 1) lean += 0.5 * sm(t, GIVE_HAND, GIVE_HAND + 6) * (1 - sm(t, GIVE_HAND + 18, GIVE_HAND + 26));
  if (f === 2) lean += 0.32 * sm(t, GIVE_HAND + 14, GIVE_HAND + 19) * (1 - sm(t, GIVE_HAND + 24, GIVE_HAND + 30));
  return lean;
}
// 腕の角度を配列で組み立ててから入れる（MerchantActs と同じ書き方）
const A3 = (x, y, z) => [x, y, z];
const bl = (p, w, x, y, z) => { p[0] = lerp(p[0], x, w); p[1] = lerp(p[1], y, w); p[2] = lerp(p[2], z, w); };

export const ACTS = {
  // ======== 感情の身ぶり（VillagerEmotes / VillagerHumanModel.emotion） ========
  joy: { // 笑う：両手を上げて振る・上を向く・ぴょんぴょん
    pose(c) { const { P, age, k } = c, g = Math.sin(age * 0.7); dropShoulder(P, P.rarm, k); dropShoulder(P, P.larm, k);
      mix(P.rarm, k, -2.75 + g * 0.22, 0, 0.28 + g * 0.14); mix(P.larm, k, -2.75 - g * 0.22, 0, -0.28 + g * 0.14); headAdd(P, -0.2 * k);
      P.body.position.y += Math.abs(Math.sin(age * 0.42)) * 0.22 * k; },
    face: () => 'joy', icon: (c) => ({ s: '♪', c: 0x7cff8a, a: c.k, bob: Math.abs(Math.sin(c.age * 0.42)) * 0.1 }),
  },
  surprise: { // 驚く：飛び上がって、手が跳ね上がり、のけぞる
    pose(c) { const { P, t, age, k } = c, w = Math.sin(age * 2.4) * 0.025;
      mix(P.rarm, k, -1.9 + w, 0, 0.55); mix(P.larm, k, -1.9 - w, 0, -0.55); headAdd(P, -0.32 * k); P.body.rotation.x -= 0.1 * k;
      if (t < 8) P.body.position.y += Math.sin(t / 8 * Math.PI) * 0.32; },
    face: () => 'surprise', icon: (c) => ({ s: '!', c: 0xffe040, a: c.k, bob: c.t < 8 ? Math.sin(c.t / 8 * Math.PI) * 0.32 : 0 }),
  },
  panic: { // あわてる：両手を頭の上でばたばた、きょろきょろ、汗
    pose(c) { const { P, t, age, k } = c, g = Math.sin(age * 1.5); dropShoulder(P, P.rarm, k); dropShoulder(P, P.larm, k);
      mix(P.rarm, k, -2.75 + g * 0.45, -0.1, 0.35 + Math.sin(age * 1.1) * 0.2); mix(P.larm, k, -2.75 - g * 0.45, 0.1, -0.35 - Math.sin(age * 1.1) * 0.2);
      headAdd(P, -0.2 * k, Math.sin(age * 0.8) * 0.55 * k); P.body.rotation.x += 0.12 * k;
      if (t < 8) P.body.position.y += Math.sin(t / 8 * Math.PI) * 0.4;
      P.body.position.x += Math.sin(age * 2.3) * 0.022 * k; },
    fx(c, out) { for (let i = 0; i < 3; i++) burst(out, c.P, headPt(c.P, (i - 1) * 3.5, 7, 1).clone(), c.age, Math.floor((c.age + i * 4) / 12) * 12 - i * 4, 'sweat', 1, 0.8, 12, i + 3); },
    face: () => 'surprise', icon: (c) => ({ s: '!?', c: 0xffe040, a: c.k }),
  },
  anger: { // 怒る：腰に手、ときどき拳を振り上げる。うつむいて首を振る
    pose(c) { const { P, age, k } = c, beat = clamp01(Math.sin(age * 0.33) * 2 - 0.6);
      mix(P.rarm, k, lerp(-0.35, -2.3, beat), lerp(0.45, 0, beat), lerp(0.5, 0.1, beat)); mix(P.larm, k, -0.35, -0.45, -0.5);
      headAdd(P, 0.22 * k, Math.sin(age * 0.9) * 0.12 * k); P.body.rotation.x += 0.08 * k;
      P.body.position.x += Math.sin(age * 1.9) * 0.012 * k; P.body.position.y += Math.abs(Math.sin(age * 0.6)) * 0.05 * k; },
    face: () => 'anger', icon: (c) => ({ s: '!!', c: 0xff4a3a, a: c.k }),
  },
  worry: { // 困る：首を横に振って両手を広げ、最後は首をかしげる（MerchantActs の「足りない」）。汗
    len: 60,
    pose(c) { const { P, t, k } = c, shake = Math.sin(t * 0.85) * 0.5 * (1 - sm(t, 16, 24));
      mix(P.rarm, k, -0.6, 0.25, 0.55); mix(P.larm, k, -0.6, -0.25, -0.55); headAdd(P, 0.12 * k, shake * k, 0.16 * sm(t, 16, 24) * k); },
    fx(c, out) { burst(out, c.P, headPt(c.P, 3.6, 6, 2).clone(), c.t, 18, 'sweat', 1, 0.5, 20, 5); },
    face: () => 'worry', icon: (c) => ({ s: '…', c: 0xffffff, a: c.k * sm(c.t, 14, 20) }),
  },
  sleepy: { // 眠い：首がこくりと落ちてはっと上がる。ときどき手で口を押さえてあくび
    pose(c) { const { P, age, k } = c, p = phase(age, 120), nod = sm(p, 0, 50) * (1 - sm(p, 54, 58)), yawn = bump(p, 70, 80, 100, 110);
      headAdd(P, (0.42 * nod - 0.18 * yawn) * k, 0, 0.12 * nod * k); P.body.rotation.x += 0.06 * nod * k;
      mix(P.rarm, k * 0.9, -0.2, 0, 0.05); mix(P.larm, k * 0.9, -0.2, 0, -0.05);
      if (yawn > 0) { toMouth(P, P.rarm, yawn * k, 3.2, 1.2); } },
    face(c) { const p = phase(c.age, 120); return p > 74 && p < 104 ? 'yawn' : 'sleepy'; },
    icon: (c) => ({ s: 'Zz', c: 0xb8d8ff, a: c.k * (1 - bump(phase(c.age, 120), 50, 54, 70, 76)) * 0.95, bob: Math.sin(c.age * 0.12) * 0.05 }),
  },
  wave: { // 手を振る（店の人の見送り）。首を少しかしげる
    pose(c) { const { P, age, k } = c; dropShoulder(P, P.rarm, k);
      mix(P.rarm, k, -2.6, -0.15, 0.3 + Math.sin(age * 0.8) * 0.3); mix(P.larm, k, -0.15, 0.1, -0.1); headAdd(P, -0.05 * k, 0, 0.14 * k); },
    face: () => 'smile',
  },
  nod: { // うなずく：2 回ずつ（立ち話の聞き手と同じ間）
    pose(c) { const { P, age, k } = c, st = phase(age, SEG), nod = st > 18 && st < 34 ? Math.max(0, Math.sin((st - 18) * Math.PI / 8)) : st > 46 && st < 54 ? Math.max(0, Math.sin((st - 46) * Math.PI / 8)) : 0;
      headAdd(P, nod * 0.3 * k); mix(P.rarm, k * 0.8, -0.45, -0.5, 0); mix(P.larm, k * 0.8, -0.45, 0.5, 0); },
    face: () => '+smile',
  },
  tilt: { // 首をかしげる：あごに手を当てて考える
    pose(c) { const { P, age, k } = c, sway = Math.sin(age * 0.08) * 0.05;
      headAdd(P, 0.04 * k, 0.1 * k, (0.32 + sway) * k);
      aim(P.rarm, headPt(P, -1.0, -2.5, 6.5).clone(), k); mix(P.larm, k, -0.5, 0.55, 0); },
    face: () => '+worry', icon: (c) => ({ s: '?', c: 0x9ad4ff, a: c.k }),
  },
  bow: { // おじぎ：手をおなかの前で重ねて、腰から深く
    len: 50,
    pose(c) { const { P, t, k } = c, b = 0.5 * sm(t, 4, 12) * (1 - sm(t, 30, 42));
      mix(P.rarm, k, -0.4, -0.55, 0); mix(P.larm, k, -0.4, 0.55, 0); bendWaist(P, b * (c.ch.userData.chibi ? 0.6 : 1)); headAdd(P, 0.25 * b); },
    face: () => 'smile',
  },
  clap: { // 拍手：胸の前で手を打つ（続けて買った時の見送り）
    pose(c) { const { P, age, k } = c, clap = 0.3 + 0.35 * Math.abs(Math.sin(age * 0.9));
      mix(P.rarm, k, -1.25, -clap, 0); mix(P.larm, k, -1.25, clap, 0); headAdd(P, (-0.12 + Math.abs(Math.sin(age * 0.9)) * 0.08) * k); },
    face: () => 'joy', icon: (c) => ({ s: '♪', c: 0x7cff8a, a: c.k * 0.9 }),
  },
  tired: { // 疲れた（スタミナが切れた時）：前かがみで肩で息をする。ときどき額の汗をぬぐう
    pose(c) { const { P, age, k } = c, br = Math.abs(Math.sin(age * 0.32)), p = phase(age, 90), wipe = bump(p, 50, 58, 70, 78);
      bendWaist(P, (0.22 + br * 0.04) * k * (c.ch.userData.chibi ? 0.5 : 1)); headAdd(P, (0.2 - br * 0.08) * k);
      mix(P.rarm, k, -0.35, -0.1, -0.12); mix(P.larm, k, -0.35, 0.1, 0.12);
      P.body.position.y -= br * 0.02 * k;
      if (wipe > 0) aim(P.rarm, headPt(P, -2.5, 6.4, 7.5).clone(), wipe * k); },
    fx(c, out) { for (let i = 0; i < 2; i++) burst(out, c.P, headPt(c.P, i ? 3.6 : -3.6, 5.5, 2.5).clone(), c.age, Math.floor((c.age + i * 20) / 40) * 40 - i * 20, 'sweat', 1, 0.5, 18, 7 + i); },
    face(c) { return bump(phase(c.age, 90), 50, 58, 70, 78) > 0.5 ? 'sip+worry' : 'tired'; },
  },
  call: { // 呼び込み：手を上げて招く（「いらっしゃい！」）
    pose(c) { const { P, age, k } = c, p = phase(age, 48);
      mix(P.rarm, k, -2.2 + Math.sin(p * 0.9) * 0.35, -0.2, 0.3); mix(P.larm, k * 0.6, -0.35, 0.1, -0.1); headAdd(P, -0.08 * k); },
    face: (c) => (flap(c.age) ? 'talk' : 'smile'),
  },

  // ======== 座ってする事（SeatActs） ========
  eat_bowl: { // ご飯：左手に器、右手のさじで口へ。かむ。湯気
    seat: true,
    pose(c) { const { P, age, k } = c, p = phase(age, P_BOWL), r = bump(p, 0, 12, 20, 30) * k;
      set(P.larm, -1.15, 0.45, 0); mix(P.larm, 1 - k, 0, 0, 0);
      P.head.rotation.x = lerp(P.head.rotation.x, 0.18, r); if (p >= 30 && p <= 60) headAdd(P, Math.abs(Math.sin((p - 30) * 0.8)) * 0.07);
      // さじを持つ手は、ふだんはお椀の上（左手の先の少し上・内側）。かき混ぜるように小さく回る
      const dip = p > 60 ? Math.sin(p * 0.5) : 0, lh = handEnd(P.larm, new V3()); lh.x -= (3.2 - dip * 0.6) * PX; lh.y += 4.2 * PX; lh.z += (1.2 + Math.cos(p * 0.5) * 0.5 * (p > 60 ? 1 : 0)) * PX;
      mix(P.rarm, k, -1.05, -0.5, 0); aim(P.rarm, lh, k); toMouth(P, P.rarm, r, 4.5, 5.5);
      c.r = r; seatTalk(c, 1 - r, false); },
    props(c) { const { P } = c; const bowl = hold(P, 'l', 'bowl', 'larm');
      const top = new V3(0, 1.5 * PX, 0).applyMatrix4(bowl.matrix); c.bowlTop = top;
      const m = mouthPt(P, 0.2), dir = c.r > 0.02 ? new V3().copy(m).sub(handEnd(P.rarm, new V3())).lerp(new V3().copy(top).sub(handEnd(P.rarm, new V3())), 1 - c.r) : new V3().copy(top).sub(handEnd(P.rarm, new V3()));
      holdPointing(P, 'r', 'spoon', 'rarm', dir); },
    fx(c, out) { if (c.bowlTop && c.r < 0.3) steam(out, c.P, c.bowlTop, c.age, 2); },
    face(c) { const p = phase(c.age, P_BOWL); return seatFace(c, p >= 30 && p <= 60 ? (flap(c.age) ? 'chew' : 'blink') : p > 8 && p < 22 ? 'talk' : null); },
  },
  eat_bread: { // パン：右手で口へ運んでかじり、胸の前へ下ろしてかむ。食べかす
    seat: true,
    pose(c) { const { P, age, k } = c, p = phase(age, P_EAT), r = bump(p, 0, 10, 22, 32) * k, hold2 = bump(p, 22, 32, 66, 76) * k;
      P.head.rotation.x = lerp(P.head.rotation.x, 0.2, r); if (p >= 30 && p <= 66) headAdd(P, Math.abs(Math.sin((p - 30) * 0.8)) * 0.07);
      mix(P.rarm, k, -1.05, -0.35, 0); mix(P.rarm, hold2, -1.35, -0.45, 0); toMouth(P, P.rarm, r, 4.0, 2.6);
      mix(P.larm, k, -1.0, 0.12, -0.05);
      c.r = r; seatTalk(c, 1 - r, true); },
    props(c) { hold(c.P, 'r', 'bread', 'rarm', 0, -0.4 * c.r); },
    fx(c, out) { const p = phase(c.age, P_EAT), base = c.age - p, m = mouthPt(c.P, 1).clone(); burst(out, c.P, m, c.age, base + 14, 'crumb', 4, 0.7, 14, 1); burst(out, c.P, m, c.age, base + 40, 'crumb', 2, 0.5, 12, 2); burst(out, c.P, m, c.age, base + 55, 'crumb', 2, 0.5, 12, 3); },
    face(c) { const p = phase(c.age, P_EAT); return seatFace(c, p >= 30 && p <= 66 ? (flap(c.age) ? 'chew' : null) : p > 6 && p < 18 ? 'talk' : null); },
  },
  drink: { // ジョッキで飲む：口へ傾けて飲む（目を閉じる）。3 回に 1 回は掲げて乾杯（o.toast で毎回）。頬が赤い
    seat: true,
    pose(c) { const { P, k, o } = c, at = phase(c.ageA, P_ALE), r = bump(at, 18, 30, 55, 66) * k, tk = (o.toast || Math.floor(c.ageA / P_ALE) % 3 === 0) ? bump(at, 88, 98, 118, 128) * k : 0;
      const pl = partnerLocal(c), sd = pl && pl.x > 0 ? 1 : -1, A = sd > 0 ? P.larm : P.rarm, B = sd > 0 ? P.rarm : P.larm; // 相手のいる側の手でジョッキを持つ（掲げた腕が顔の前を横切らない）
      P.head.rotation.x = lerp(P.head.rotation.x, -0.35, r * sm(at, 28, 36));
      mix(A, k, -1.1, 0.2 * sd, 0); toMouth(P, A, r, 4.6, 3.6, sd);
      mix(B, k, -0.6, 0, 0); aim(B, new V3(Math.sign(B.position.x) * 3.4 * PX, P.rleg.position.y + 3.4 * PX, 4.0 * PX), k); // 持たない手は、ももの上に置く
      if (tk > 0) { // 掲げる：肩を下げ、手は肩から前へ 8px・相手の方へ（届く範囲で）、残りを上へ。腕の長さ 12px
        dropShoulder(P, A, tk);
        const S = A.position, u = pl ? new V3(pl.x, 0, pl.z).normalize() : new V3(sd, 0, 0.4).normalize();
        const want = pl ? Math.max(0, Math.min(9, (Math.hypot(pl.x, pl.z) / 2) / PX - 3.9 - Math.abs(S.x) / PX * Math.abs(u.x))) : 3;
        const h = new V3(u.x * want, 0, u.z * want + 8).multiplyScalar(PX); const hl = Math.min(h.length(), 11 * PX); h.setLength(hl);
        const v = Math.sqrt(Math.max(0, (12 * PX) ** 2 - hl * hl)), sh = Math.sin(c.age * 0.9) * 0.6 * PX;
        aim(A, new V3(S.x + h.x, S.y + v + sh, S.z + h.z), tk); P.head.rotation.x = lerp(P.head.rotation.x, -0.12, tk);
        c.toastU = u; }
      c.A = A; c.sd = sd; c.r = r; c.tk = tk; c.at = at; seatTalk(c, 1 - Math.max(r, tk), sd < 0); },
    props(c) { const { P } = c, mug = propOf(P, 'r', 'mug'), arm = c.A === P.larm ? 'larm' : 'rarm';
      // 取っ手を手の先（こぶしの中）へ。飲む時は口へ傾け、掲げる時はジョッキの胴を相手の方へ向ける
      const u = c.toastU, yawT = u ? Math.atan2(-u.z, u.x) : (c.sd > 0 ? Math.PI : 0), yaw = lerp(c.sd > 0 ? Math.PI : 0, yawT, c.tk);
      const tilt = -1.1 * c.r * (0.8 + 0.2 * sm(c.at, 30, 40)), q = uprightQ(tilt * (c.sd > 0 ? -1 : 1), yaw + c.r * 0.3 * -c.sd).clone();
      // 取っ手はこぶしの横にぴったり：手の先から、ジョッキの胴の向きへ 2.2px（腕の太さの半分＋取っ手）
      const at = handEnd(c.A, new V3()).addScaledVector(armDir(c.A, new V3()), 0.4 * PX).addScaledVector(new V3(1, 0, 0).applyQuaternion(q), 2.2 * PX);
      place(P, mug, at, q, ALL);
      c.mugTop = new V3(0, 2.8 * PX, 0).applyMatrix4(mug.matrix); },
    fx(c, out) { const base = c.ageA - c.at; if (c.tk > 0) burst(out, c.P, c.mugTop, c.ageA, base + 100, 'foam', 6, 1, 16, 4); },
    face(c) { if (c.tk > 0.3) return 'joy'; if (c.at >= 30 && c.at <= 56) return 'sip+blush'; return seatFace(c, null) ? seatFace(c, null) + '+blush' : '+blush'; },
    icon: (c) => (c.tk > 0.3 ? { s: '♪', c: 0x7cff8a, a: c.tk } : null),
  },
  toast: { seat: true, alias: 'drink', o: { toast: true } }, // 乾杯（毎回掲げる）
  tea: { // お茶：左手に受け皿、右手の湯のみを口へ運んですする。湯気
    seat: true,
    pose(c) { const { P, age, k } = c, p = phase(age, P_TEA), r = bump(p, 40, 54, 80, 94) * k;
      set(P.larm, -1.15, 0.45, 0); mix(P.larm, 1 - k, 0, 0, 0);
      P.head.rotation.x = lerp(P.head.rotation.x, 0.05, r);
      mix(P.rarm, k, -1.24, -0.45, 0); toMouth(P, P.rarm, r, 3.6, 2.8); c.r = r; c.p = p; seatTalk(c, 1 - r, false); },
    props(c) { const { P } = c; const sc = hold(P, 'l', 'saucer', 'larm'); c.saucerTop = new V3(0, 0.3 * PX, 0).applyMatrix4(sc.matrix);
      const cup = propOf(P, 'r', 'cup');
      if (c.r < 0.05) { // すすっていない間は、湯のみを受け皿の上へ置いて手を添える
        _qb.identity(); place(P, cup, c.saucerTop.clone().add(new V3(0, 1.5 * PX, 0)).add(cup.userData.grip.clone().multiplyScalar(1)), _qb, ['head', 'torso', 'larm', 'rleg', 'lleg']);
      } else place(P, cup, handEnd(P.rarm, new V3()), uprightQ(-0.65 * c.r), ALL);
      c.cupTop = new V3(0, 1.6 * PX, 0).applyMatrix4(cup.matrix); },
    fx(c, out) { if (c.p < 40 || c.p > 94) steam(out, c.P, c.cupTop, c.age, 4); },
    face(c) { return seatFace(c, c.p >= 54 && c.p <= 80 ? 'sip' : null); },
  },
  seat_talk: { // 座っておしゃべり（手はひざ。隣の方を向き、話す・うなずく）
    seat: true,
    pose(c) { const { P, k } = c; mix(P.rarm, k, -0.75, -0.12, 0.05); mix(P.larm, k, -0.75, 0.12, -0.05); seatTalk(c, k, true); },
    face: (c) => seatFace(c, null),
  },

  // ======== お店（MerchantActs） ========
  give: { // 渡す：かがんで品を取り、両手で差し出す。渡したら見送り（o.farewell 0 手をふる・1 おじぎ・2 拍手、o.big 大喜び）
    len: 54,
    pose(c) { const { P, t, k, o } = c, r = A3(-0.45, -0.25, 0), l = A3(-0.45, 0.25, 0), h = A3(0.55, 0, 0);
      const w = sm(t, 4, 9), bob = Math.sin(t * 0.35) * 0.05;
      bl(r, w, -1.15 + bob, -0.42, 0); bl(l, w, -1.15 + bob, 0.42, 0); bl(h, w, 0.08, 0, Math.sin(t * 0.2) * 0.06);
      const w2 = sm(t, GIVE_HAND, GIVE_HAND + 5), u = t - GIVE_HAND, f = farewell(o);
      if (w2 > 0) {
        if (f === 0) { bl(r, w2, -2.6, -0.15, 0.25 + Math.sin(u * 0.8) * 0.4); bl(l, w2, -0.15, 0.1, -0.1); bl(h, w2, -0.05, 0, 0.14); dropShoulder(P, P.rarm, w2 * k); }
        else if (f === 1) { bl(r, w2, -0.4, -0.55, 0); bl(l, w2, -0.4, 0.55, 0); bl(h, w2, 0.25, 0, 0); }
        else if (f === 2) { const cl = u < 14 ? 0.3 + 0.35 * Math.abs(Math.sin(u * 0.9)) : 0.55; bl(r, w2, -1.25, -cl, 0); bl(l, w2, -1.25, cl, 0); bl(h, w2, -0.12 + Math.abs(Math.sin(u * 0.9)) * 0.08, 0, 0); const w3 = sm(u, 14, 19); bl(r, w3, -0.4, -0.55, 0); bl(l, w3, -0.4, 0.55, 0); }
        else { const g = Math.sin(u * 0.7); bl(r, w2, -2.75 + g * 0.22, 0, 0.3 + g * 0.14); bl(l, w2, -2.75 - g * 0.22, 0, -0.3 + g * 0.14); bl(h, w2, -0.22, 0, 0); dropShoulder(P, P.rarm, w2 * k); dropShoulder(P, P.larm, w2 * k); P.body.position.y += Math.abs(Math.sin(u * 0.45)) * 0.24 * sm(t, GIVE_HAND, GIVE_HAND + 3) * k; }
      }
      mix(P.rarm, k, ...r); mix(P.larm, k, ...l); headAdd(P, h[0] * k, h[1] * k, h[2] * k);
      bendWaist(P, giveBow(o, t) * k * (c.ch.userData.chibi ? 0.6 : 1)); },
    props(c) { if (c.t >= 4 && c.t < GIVE_HAND) holdBoth(c.P, 'b', c.o.item || 'parcel'); },
    fx(c, out) { if (c.o.big) for (let i = 0; i < 6; i++) burst(out, c.P, headPt(c.P, (i - 2.5) * 3, 9, 0).clone(), c.t, GIVE_HAND + i * 2, 'twinkle', 1, 1.2, 16, 20 + i); },
    face(c) { return c.t >= GIVE_HAND && farewell(c.o) >= 2 ? 'joy' : 'smile'; },
    icon(c) { return c.t >= GIVE_HAND ? { s: '♪', c: 0x7cff8a, a: sm(c.t, GIVE_HAND, GIVE_HAND + 3) * (1 - sm(c.t, 46, 52)) } : null; },
  },
  take: { // 受け取る：両手で受け取り、顔の前で回して眺め（いい品なら目を丸く）、しまってうなずく。o.coin で金貨を片手で渡す
    len: 56,
    pose(c) { const { P, t, k, o } = c, r = A3(-1.1, -0.42, 0), l = A3(-1.1, 0.42, 0), h = A3(0.1, 0, 0);
      const w = sm(t, 5, 10); bl(r, w, -1.5, -0.5, 0); bl(l, w, -1.5, 0.5, 0); bl(h, w, -0.08, Math.sin(t * 0.2) * 0.1, Math.sin(t * 0.3) * 0.18);
      const w2 = sm(t, 19, 23); bl(r, w2, -0.25, 0, 0.05); bl(l, w2, -0.25, 0, -0.05);
      const nod = t >= 21 && t < 29 ? Math.max(0, Math.sin((t - 21) * Math.PI / 4)) * 0.4 : 0; bl(h, w2, 0.05 + nod, 0, 0);
      if (o.coin) { const w3 = sm(t, 28, 33) * (1 - sm(t, TAKE_HAND + 1, TAKE_HAND + 6)); bl(r, w3, -1.25, -0.3, 0); bl(l, w3, -0.2, 0, -0.05); bl(h, w3, 0.05, 0, 0); }
      else { const w3 = sm(t, 30, 36) * (1 - sm(t, 46, 52)); bl(r, w3, -0.4, -0.55, 0); bl(l, w3, -0.4, 0.55, 0); bendWaist(P, 0.3 * w3 * k * (c.ch.userData.chibi ? 0.6 : 1)); }
      mix(P.rarm, k, ...r); mix(P.larm, k, ...l); headAdd(P, h[0] * k, h[1] * k, h[2] * k);
      bendWaist(P, (0.08 * sm(t, 0, 4) * (1 - sm(t, 6, 10))) * k); },
    props(c) { const { t, o } = c; if (t >= 5 && t < 22) holdBoth(c.P, 'b', o.item || 'parcel', Math.max(0, t - 6) * 11 * Math.PI / 180); else if (o.coin && t >= 30 && t < TAKE_HAND) hold(c.P, 'r', 'coin', 'rarm'); },
    face(c) { const { t, o } = c; return t < 6 ? 'smile' : t < 20 ? (o.big && t >= 10 && t < 18 ? 'surprise' : null) : 'smile'; },
    icon(c) { return c.o.big ? { s: '!', c: 0xffe040, a: bump(c.t, 10, 13, 20, 24) } : { s: '♪', c: 0x7cff8a, a: bump(c.t, 21, 24, 40, 46) }; },
  },
  repair: { // 直す：左手に品（おけ）を持ち、右手の槌で 3 回打つ。終わったらにっこりうなずく。打つと火花
    len: 42,
    pose(c) { const { P, t, k } = c, strike = t < 22 ? Math.max(0, Math.sin(t * 0.6)) : 0;
      mix(P.rarm, k, lerp(-0.6, -2.3, strike), -0.25, 0.1); mix(P.larm, k, -1.0, 0.35, 0);
      const nod = t >= 24 && t < 32 ? Math.max(0, Math.sin((t - 24) * Math.PI / 4)) * 0.35 : 0; headAdd(P, (0.3 * (1 - sm(t, 20, 24)) + nod) * k);
      c.strike = strike; },
    props(c) { if (c.t < 30) { const b = hold(c.P, 'l', 'bucket', 'larm'); c.bucketTop = new V3(0, 2 * PX, 0).applyMatrix4(b.matrix); } },
    fx(c, out) { if (!c.bucketTop) return; for (const h of [5.2, 15.7]) burst(out, c.P, c.bucketTop, c.t, h, 'spark', 4, 0.8, 8, (h | 0)); },
    face(c) { return c.t < 22 ? null : 'smile'; },
    icon(c) { return { s: '♪', c: 0x7cff8a, a: bump(c.t, 26, 29, 38, 42) }; },
  },
  customer: { // 屋台の客：のぞき込む → 手に取る → 顔の前で眺める → 戻す → 店の人と話す（StreetChatter の客）
    pose(c) { const { P, age, k } = c, p = phase(age, P_SHOP);
      const look = bump(p, 0, 12, 92, 104); P.head.rotation.x = lerp(P.head.rotation.x, 0.5, look * k);
      const reach = bump(p, 14, 24, 32, 40) + bump(p, 84, 92, 98, 106); mix(P.rarm, reach * k, -0.95, -0.15, 0);
      const hold2 = bump(p, 32, 40, 80, 88); mix(P.rarm, hold2 * k, -1.45 + Math.sin(p * 0.2) * 0.05, -0.45, 0); mix(P.larm, hold2 * k * 0.7, -1.2, 0.4, 0);
      P.head.rotation.x = lerp(P.head.rotation.x, 0.22, hold2 * k); headAdd(P, 0, Math.sin(p * 0.15) * 0.12 * hold2 * k);
      const talk = bump(p, 108, 116, 150, 158); mix(P.rarm, talk * k, -0.7 + Math.sin(age * 0.3) * 0.25, -0.2, 0.1); c.p = p; },
    props(c) { if (c.p >= 30 && c.p <= 90) hold(c.P, 'r', c.o.item || 'apple', 'rarm', 0, Math.sin(c.p * 0.12) * 0.6); },
    face(c) { const p = c.p; if (p > 40 && p < 80) return 'smile'; return p > 110 && p < 150 && (c.age | 0) % 40 < 30 ? (flap(c.age) ? 'talk' : null) : null; },
    icon(c) { const h = hash(Math.floor(c.age / P_SHOP), 7) % 3; return { s: h === 0 ? '!' : h === 1 ? '♪' : '?', c: h === 0 ? 0xffe040 : h === 1 ? 0x7cff8a : 0x9ad4ff, a: bump(c.p, 46, 50, 70, 76) }; },
  },

  // ======== 道ばたの立ち話（StreetChatter） ========
  chat_speak: { // 話す：片手の身ぶり（手のひらを返しながら）。o.mood 2 は両手を広げて大げさに
    pose(c) { const { P, age, k, o } = c, st = phase(age, SEG), w = k * bump(st, 0, 6, SEG - 8, SEG);
      lookAt(c, 0.8 * k); P.head.rotation.x = lerp(P.head.rotation.x, 0.05, 0.6 * k);
      if (o.mood === 2) { const g = Math.abs(Math.sin(st * 0.18)); mix(P.rarm, w, -0.75 - g * 0.2, 0.3, 0.55 + g * 0.15); mix(P.larm, w, -0.75 - g * 0.2, -0.3, -0.55 - g * 0.15); headAdd(P, -0.08 * w); }
      else { mix(P.rarm, w, -0.8 + Math.sin(age * 0.27) * 0.3, -0.25 + Math.cos(age * 0.19) * 0.2, 0.1); mix(P.larm, w * 0.5, -0.3 + Math.sin(age * 0.15 + 1) * 0.15, 0.1, -0.08); }
      headAdd(P, 0, 0, Math.sin(age * 0.13) * 0.05 * w); P.body.rotation.y -= Math.sin(age * 0.1) * 0.04 * w; },
    face(c) { const st = phase(c.age, SEG); if (c.o.mood === 1 && st > 30) return 'joy'; return st > 4 && st < SEG - 10 && (c.age | 0) % 40 < 30 ? (flap(c.age) ? 'talk' : null) : null; },
    icon(c) { const st = phase(c.age, SEG), h = hash(Math.floor(c.age / SEG), c.o.seed || 1) % 6; const ic = ['…', '♪', '!', '?'], col = [0xffffff, 0x7cff8a, 0xffe040, 0x9ad4ff]; if (c.o.noIcon || h >= 4) return null; return { s: ic[h], c: col[h], a: bump(st, 4, 8, 34, 40) }; },
  },
  chat_listen: { // 聞く：2 回ずつうなずく。笑い話（o.mood 1）なら肩を揺らして笑う。手は後ろか前で組む
    pose(c) { const { P, age, k, o } = c, st = phase(age, SEG), w = k * bump(st, 0, 6, SEG - 8, SEG);
      lookAt(c, 0.8 * k); P.head.rotation.x = lerp(P.head.rotation.x, 0.05, 0.6 * k);
      const behind = (o.seed || 0) % 2 === 0;
      mix(P.rarm, k * 0.8, behind ? 0.35 : -0.45, behind ? 0.3 : -0.5, 0); mix(P.larm, k * 0.8, behind ? 0.35 : -0.45, behind ? -0.3 : 0.5, 0);
      if (o.mood === 1 && st > 30) { const laugh = Math.abs(Math.sin(age * 0.9)) * 0.08 * w; headAdd(P, -0.15 * w); _q.setFromAxisAngle(_Z, -laugh); P.rarm.quaternion.premultiply(_q); _q.setFromAxisAngle(_Z, laugh); P.larm.quaternion.premultiply(_q); P.body.position.y += laugh * 0.12; }
      else { const nod = st > 18 && st < 34 ? Math.max(0, Math.sin((st - 18) * Math.PI / 8)) : st > 46 && st < 54 ? Math.max(0, Math.sin((st - 46) * Math.PI / 8)) : 0; headAdd(P, nod * 0.22 * w); } },
    face(c) { const st = phase(c.age, SEG); return c.o.mood === 1 && st > 30 ? 'joy' : '+smile'; },
    icon(c) { return c.o.mood === 1 ? { s: '♪', c: 0x7cff8a, a: bump(phase(c.age, SEG), 32, 36, 58, 64) } : null; },
  },
};
// 動きの名前の一覧（畑・スタミナ・ほかの画面から呼ぶ時の目安）
export const ACT_NAMES = Object.keys(ACTS);
export const ACT_LABEL = { joy: '笑う', surprise: '驚く', panic: 'あわてる', anger: '怒る', worry: '困る', sleepy: '眠い', wave: '手をふる', nod: 'うなずく', tilt: '首をかしげる', bow: 'おじぎ', clap: '拍手', tired: '疲れた', call: '呼び込み',
  eat_bowl: 'ご飯', eat_bread: 'パン', drink: '飲む', toast: '乾杯', tea: 'お茶', seat_talk: '座って話す', give: '渡す', take: '受け取る', repair: '直す', customer: '品を見る', chat_speak: '話す', chat_listen: '聞く' };
export const SEAT_ACTS = ACT_NAMES.filter((n) => ACTS[n].seat);

// ---------------------------------------------------------------- 動かす
const _ctx = { ch: null, P: null, t: 0, age: 0, ageA: 0, k: 1, o: {} };
// ch：js/character.js の村人。name：ACTS の名前。sec：始めてからの秒（くり返しの動きは、ふだんの時刻でもよい）。
// o：{ partner: { x, z }（隣・相手の世界の位置）, speak（話す番か）, mood（0..2）, item（渡す・受け取る物）, farewell, big, coin, seed, start（くり返しの動きの入りの時刻・秒） }
export function applyAct(ch, name, sec, o = {}) {
  const P = ch.userData.parts; if (!P) return;
  let A = ACTS[name];
  if (!A) { clearAct(ch); return; }
  if (A.alias) { o = { ...A.o, ...o }; A = ACTS[A.alias]; }
  const seed = ch.userData.seed || 0, c = _ctx;
  c.ch = ch; c.P = P; c.o = o; c.r = 0; c.tk = 0; c.p = 0; c.bowlTop = c.mugTop = c.cupTop = c.saucerTop = c.bucketTop = null;
  c.t = sec * TPS;
  c.age = sec * TPS + seed * 997; // 村人ごとにずらす
  c.ageA = o.syncSec != null ? o.syncSec * TPS : c.age; // 乾杯は隣とそろえる（呼ぶ側が同じ時刻を渡す）
  c.k = A.len ? env(c.t, A.len) : (o.k ?? sm((o.start != null ? sec - o.start : 99) * TPS, 0, 8));
  // 動き（animate は体の左右の位置をもどさないので、ここでもどす。座らない動きは脚も立った形へ）
  P.body.position.x = 0;
  if (!A.seat) standUp(ch);
  // 2 頭身は肩の角が大きな頭のすぐ下にあるので、肩の軸を下げる（写真のポーズと同じ）
  if (ch.userData.chibi) { P.rarm.position.y -= 1.6 * PX; P.larm.position.y -= 1.6 * PX; }
  A.pose(c);
  settleArms(P);
  // 手の物
  if (P._props) for (const s in P._props) P._props[s].userData.used = false;
  if (A.props && c.k > 0.05) A.props(c);
  if (P._props) for (const s in P._props) if (!P._props[s].userData.used) P._props[s].visible = false;
  // 粒・印・顔
  const out = [];
  if (A.fx && (!A.props || c.k > 0.05)) A.fx(c, out); // 物を出す前（入りはじめ）は粒も出さない
  fxDraw(ch, out);
  iconDraw(ch, A.icon && !o.noIcon ? A.icon(c) : null);
  ch.userData.actFace = A.face ? A.face(c) : null;
  ch.userData.act = name; ch.userData.actMark = true; // このコマで動きを入れた印（town.js が重ねて消さないように）
}
export function clearAct(ch) {
  const P = ch.userData.parts; if (!P) return;
  if (P._props) for (const s in P._props) P._props[s].visible = false;
  if (ch.userData.fx) for (const m of ch.userData.fx) m.visible = false;
  if (ch.userData.icon) ch.userData.icon.visible = false;
  ch.userData.actFace = null; ch.userData.act = null;
  P.body.position.x = 0; standUp(ch);
}
export function actLen(name) { const A = ACTS[name]; return A ? (A.alias ? ACTS[A.alias].len : A.len) / TPS || 0 : 0; }

// ---------------------------------------------------------------- 確かめ（めり込み）
// その時の形で、腕と頭・胴・脚・もう片方の腕、手の物と体（自分の腕は除く）が重なっていないか。重なった組の名前を返す
export function overlapsOf(ch, extra = []) {
  const P = ch.userData.parts, o = bodyOBs(P), bad = [];
  const pairs = [['rarm', 'head'], ['larm', 'head'], ['rarm', 'torso'], ['larm', 'torso'], ['rarm', 'larm'], ['rarm', 'rleg'], ['larm', 'lleg'], ['rarm', 'lleg'], ['larm', 'rleg']];
  for (const [a, b] of pairs) if (obHit(o[a], o[b])) bad.push(a + '×' + b);
  const props = P._props ? Object.values(P._props).filter((p) => p.visible) : [];
  for (const p of props) {
    p.updateMatrix(); const ob = setOB(new OB(), p.matrix, p.userData.ctr, p.userData.half.x, p.userData.half.y, p.userData.half.z);
    for (const k of ALL) if (obHit(ob, o[k])) bad.push(p.userData.kind + '×' + k);
    for (const q of props) if (q !== p && obHit(ob, q.userData.ob || ob)) if (q.userData.ob) bad.push(p.userData.kind + '×' + q.userData.kind);
    for (const e of extra) { const eo = e(P); if (eo && obHit(ob, eo)) bad.push(p.userData.kind + '×席'); }
  }
  return bad;
}
export { OB, setOB, PX as ACT_PX };

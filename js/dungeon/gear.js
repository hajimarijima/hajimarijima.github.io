// ダンジョンの役職の見た目：はじまり島の役職（job_test.html の addHero・raid_gear.js の dressJob）と同じ鎧・武器・盾・弓を、島の村人の模型（js/character.js）に着せる。
//   剣士＝鉄の胴と足＋剣＋赤い盾、騎士＝青みの鉄の鎧＋剣＋金の十字の大盾、魔法使い・呪術師＝紫の玉の杖、僧侶＝白い杖（金の十字）、弓使い＝左手に弓。
//   形と色は raid_gear.js の箱をそのまま写す（直す時は job_test.html を正にして写し直す）。帽子はかぶらない（顔と髪を見せる）。
import * as THREE from 'three';
import { setArmor } from '../character.js';

const PX = 1 / 16;
const lam = (c, o = {}) => new THREE.MeshLambertMaterial({ color: c, ...o });
const basic = (c, o = {}) => new THREE.MeshBasicMaterial({ color: c, ...o });
function box(w, h, d, m, x = 0, y = 0, z = 0) { const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); b.position.set(x, y, z); b.castShadow = true; return b; }

// ---------- 武器（手に持つ所が原点、+y が先。raid_gear.js の weapon と同じ箱） ----------
function sword() {
  const g = new THREE.Group(), steel = lam(0xdde3ea), dark = lam(0x6a4a2a), gold = lam(0xf0bd28);
  g.add(box(0.05, 0.22, 0.05, dark, 0, -0.02, 0)); g.add(box(0.26, 0.05, 0.07, gold, 0, 0.11, 0));
  g.add(box(0.1, 0.8, 0.03, steel, 0, 0.53, 0)); g.add(box(0.06, 0.1, 0.03, steel, 0, 0.97, 0)); g.add(box(0.03, 0.72, 0.035, lam(0xb8c0ca), 0, 0.5, 0));
  return g;
}
// 杖（魔法使い・呪術師は紫の玉と金の爪、僧侶は白い杖に金の十字）。手の外側にまっすぐ立てる
function staff(kind) {
  const g = new THREE.Group(), m = new THREE.Group(); m.position.x = -0.15; g.add(m);
  const st = kind === 'staff', wood = lam(st ? 0x6a4424 : 0xf4ecd8), gold = lam(0xf0bd28);
  m.add(box(0.06, 1.5, 0.06, wood, 0, 0.3, 0)); m.add(box(0.08, 0.08, 0.08, gold, 0, -0.42, 0)); m.add(box(0.075, 0.1, 0.075, gold, 0, 0.05, 0));
  let orb, col;
  if (st) {
    col = 0xc8a0ff;
    for (const a of [0, Math.PI / 2]) { const c = new THREE.Group(); c.rotation.y = a; for (const s of [-1, 1]) { c.add(box(0.03, 0.22, 0.04, gold, s * 0.12, 1.12, 0)); c.add(box(0.06, 0.03, 0.04, gold, s * 0.09, 1.24, 0)); } m.add(c); }
    m.add(box(0.2, 0.05, 0.2, gold, 0, 1.0, 0));
    orb = box(0.16, 0.16, 0.16, basic(0xe4d0ff)); orb.position.y = 1.12;
  } else {
    col = 0xfff0a0;
    m.add(box(0.05, 0.36, 0.06, gold, 0, 1.16, 0)); m.add(box(0.26, 0.05, 0.06, gold, 0, 1.2, 0));
    for (const s of [-1, 1]) m.add(box(0.1, 0.04, 0.04, lam(0xffffff), s * 0.12, 1.02, 0));
    orb = box(0.09, 0.09, 0.09, basic(0xfff6b0)); orb.position.set(0, 1.2, 0.04);
  }
  m.add(orb);
  orb.add(new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.34, 0.34), new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.25, blending: THREE.AdditiveBlending, depthWrite: false })));
  g.userData.orbY = orb.position.y; g.userData.orbX = -0.15;
  return g;
}
// 弓：腕の中で z が上下・-y が前（腕を前へ上げると縦になる）。raid_gear.js の bow と同じ
export function makeBow() {
  const g = new THREE.Group(), w = lam(0x8a5a2a);
  for (let i = -5; i <= 5; i++) { const z = i * 0.09, y = -0.16 * (1 - (i / 5) ** 2) - 0.02; g.add(box(0.05, 0.05, 0.1, w, 0, y, z)); }
  g.add(box(0.012, 0.012, 0.92, basic(0xf4f4f4), 0, 0, 0));
  return g;
}
// 盾（左腕の外側）：剣士は赤い小さな盾、騎士は青い大盾に金の十字と銀のふち
function shield(P, big) {
  const sh = new THREE.Group();
  if (big) { sh.add(box(0.09, 0.78, 0.6, lam(0x2a5ab8))); sh.add(box(0.1, 0.62, 0.1, lam(0xf0d060), 0.01)); sh.add(box(0.1, 0.1, 0.42, lam(0xf0d060), 0.01, 0.1)); sh.add(box(0.07, 0.84, 0.66, lam(0xd8dde4), -0.015)); sh.position.set(0.17, -7 * PX, 0.06); }
  else { sh.add(box(0.08, 0.6, 0.5, lam(0xb8312f))); sh.add(box(0.1, 0.12, 0.12, lam(0xf0bd28), 0.02)); sh.position.set(0.16, -7 * PX, 0.06); }
  P.larm.add(sh); P.gshield = sh; // P.shield は character.js が動かすので別の名前
}
// 手に持たせる（島の setTool と同じく、手の中で +y を前へ倒す。P.tool にすると振りの動きがつく）
function hold(P, g, kind) {
  if (P.tool) P.hand.remove(P.tool);
  g.rotation.x = Math.PI / 2;
  P.hand.add(g); P.tool = g; P.toolKind = 'dg:' + kind;
}

// 役職の鎧（raid_gear.js の setArmor と同じ）
export const GEAR = {
  sword: { armor: { body: 'iron#c0c8d0', feet: 'iron#9aa2aa' } },
  knight: { armor: { body: 'iron#9ab0d0', legs: 'iron#8aa0c0', feet: 'iron#7a8aa0' } },
  mage: { armor: {} },
  hex: { armor: {} },
  cleric: { armor: {} },
  bow: { armor: {} },
};

// 着せる：ch は makeCharacter の模型。返す：持ち方の種類（stage3d.js・sprites.js の構えで使う）
export function dress(ch, gear) {
  const P = ch.userData.parts, D = GEAR[gear];
  if (!D || !P) return null;
  if (Object.keys(D.armor).length) setArmor(ch, D.armor);
  ch.userData.gear = gear;
  ch.userData.oneHand = true; ch.userData.balance = 'down';
  if (gear === 'sword') { hold(P, sword(), 'sword'); shield(P, false); }
  else if (gear === 'knight') { hold(P, sword(), 'sword'); shield(P, true); }
  else if (gear === 'mage' || gear === 'hex') hold(P, staff('staff'), 'staff');
  else if (gear === 'cleric') hold(P, staff('rod'), 'staff');
  else if (gear === 'bow') {
    if (P.tool) { P.hand.remove(P.tool); P.tool = null; }
    const lh = new THREE.Group(); lh.position.set(0, -11 * PX, 0.5 * PX); P.larm.add(lh); P.lhand = lh;
    const h = new THREE.Group(); h.add(makeBow()); lh.add(h); P.bow = h; P.toolKind = 'dg:bow';
  }
  return P.toolKind;
}

// 待つ・歩く時の構え（animate のあとに呼ぶ）。aim：弓を引く・杖をかざす量（0..1）
export function holdPose(ch, mode, aim = 0) {
  const P = ch.userData.parts, g = ch.userData.gear;
  if (!g) return;
  const walk = mode === 'walk';
  if (g === 'mage' || g === 'hex' || g === 'cleric') {
    // 杖はまっすぐ立てて持つ（かざす時は前へ）
    if (!walk) P.rarm.rotation.set(-0.3 - aim * 1.1, 0, -0.12 + aim * 0.2);
    P.hand.rotation.set(0, 0, 0); P.hand.position.x = 0;
    if (P.tool) P.tool.rotation.x = -P.rarm.rotation.x + aim * 0.6;
  } else if (g === 'bow' && P.bow) {
    // 弓は左手：ふだんは体の横に縦に下げる。引く時は左腕を前へ上げ、右腕で弦を引く
    if (!walk) P.larm.rotation.set(-0.2 - aim * 1.35, 0, 0.05 - aim * 0.12);
    P.bow.rotation.x = -Math.PI / 2 - P.larm.rotation.x;
    if (aim > 0) P.rarm.rotation.set(-1.45 * Math.min(1, aim * 1.2), 0, 0.55 * aim);
  }
}
// 島のクモ・ガイコツは細すぎるので、ダンジョンでは骨と脚を太くする（mobs.js は島と共有なので、ここで形だけ変える）
export function thicken(obj) {
  const M = obj.userData.mob; if (!M) return;
  const meshes = (g) => g.children.filter((c) => c.isMesh);
  const size = (m) => { m.geometry.computeBoundingBox(); const s = new THREE.Vector3(); m.geometry.boundingBox.getSize(s); return s; };
  if (M.type === 'spider') for (const L of M.parts.legs) for (const g of [L.up, L.low]) for (const m of meshes(g)) {
    const s = size(m), knee = s.x < 0.1; // ひざの玉は少しだけ、脚の棒は倍くらいに
    const f = knee ? 1.45 : g === L.up ? 2.1 : 2.2;
    m.scale.y *= f; m.scale.z *= f;
  }
  if (M.type === 'skeleton') {
    const P = M.parts;
    for (const g of [P.legL, P.legR, P.armL, P.armR]) for (const m of meshes(g)) { m.scale.x *= 1.5; m.scale.z *= 1.5; } // 手足は横と奥行きだけ（足の裏は地面のまま）
    for (const m of meshes(P.torso)) { // 胴の骨は細い 2 方向だけ太くする（長さはそのまま）
      const s = size(m), d = [['x', s.x], ['y', s.y], ['z', s.z]].sort((a, b) => a[1] - b[1]);
      for (const [ax] of d.slice(0, 2)) m.scale[ax] *= 1.45;
    }
  }
}

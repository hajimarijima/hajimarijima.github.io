// レイド用：job_test.html の武器・盾・弓の形と、職業ごとの見た目（job_test.html から切り出し。直す時は job_test.html を正にして写し直す）
import * as THREE from 'three';
import { setArmor } from './js/character.js';
const PX = 1 / 16;
const lam = (c, o = {}) => new THREE.MeshLambertMaterial({ color: c, ...o });
const basic = (c, o = {}) => new THREE.MeshBasicMaterial({ color: c, ...o });
const box = (w, h, d, m, x = 0, y = 0, z = 0) => { const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); b.position.set(x, y, z); b.castShadow = true; b.receiveShadow = true; return b; };
function weapon(kind) {
  const g = new THREE.Group();
  if (kind === 'sword') {
    const steel = lam(0xdde3ea), dark = lam(0x6a4a2a), gold = lam(0xf0bd28);
    g.add(box(0.05, 0.22, 0.05, dark, 0, -0.02, 0)); g.add(box(0.26, 0.05, 0.07, gold, 0, 0.11, 0));
    g.add(box(0.1, 0.8, 0.03, steel, 0, 0.53, 0)); g.add(box(0.06, 0.1, 0.03, steel, 0, 0.97, 0)); g.add(box(0.03, 0.72, 0.035, lam(0xb8c0ca), 0, 0.5, 0));
    g.rotation.x = Math.PI / 2;
  } else if (kind === 'staff' || kind === 'rod') {
    // 手の外側（キャラの右＝-x）に、いつもまっすぐ立てて持つ。回す時は持ち手を真ん中へずらして、腕・体に当たらない面で回す
    const sp = new THREE.Group(); sp.position.x = -0.17; g.add(sp);
    const m = new THREE.Group(); sp.add(m);
    const st = kind === 'staff';
    const wood = lam(st ? 0x6a4424 : 0xf4ecd8), gold = lam(0xf0bd28);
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
    orb.userData.orb = true; m.add(orb);
    const halo = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.34, 0.34), new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.25, blending: THREE.AdditiveBlending, depthWrite: false })); orb.add(halo);
    // レイドでは杖の明かり（PointLight）は付けない。仲間の職業で明かりの数が変わると、戦いの始まりに全部のシェーダーを作り直してカクつくため
    g.userData = { sp, m, orb, halo, light: null, col, glow: 0, mid: 0.3 };
  }
  return g;
}
function bow() {
  // 左手で前に構える弓。腕の中で z が上下、-y が前
  const g = new THREE.Group(), w = lam(0x8a5a2a);
  for (let i = -5; i <= 5; i++) { const z = i * 0.09, y = -0.16 * (1 - (i / 5) ** 2) - 0.02; g.add(box(0.05, 0.05, 0.1, w, 0, y, z)); }
  const str = box(0.012, 0.012, 0.92, basic(0xf4f4f4)); str.position.y = 0.0; g.add(str); g.userData.string = str;
  g.position.set(0, -11 * PX, 0); return g;
}
// 職業の見た目（job_test の addHero と同じ）：剣士は鉄の胴＋剣＋赤い盾、騎士は青い鎧＋剣＋大盾、魔法使い・呪術師は杖、僧侶は白い杖、弓使いは左手に弓
export function dressJob(ch, key) {
  const P = ch.userData.parts; if (!P) return;
  if (key === 'sword') { setArmor(ch, { body: 'iron#c0c8d0', feet: 'iron#9aa2aa' }); P.hand.add(weapon('sword')); const sh = new THREE.Group(); sh.add(box(0.08, 0.6, 0.5, lam(0xb8312f))); sh.add(box(0.1, 0.12, 0.12, lam(0xf0bd28), 0.02)); sh.position.set(0.16, -7 * PX, 0.06); P.larm.add(sh); P.shield = sh; }
  if (key === 'knight') {
    setArmor(ch, { body: 'iron#9ab0d0', legs: 'iron#8aa0c0', feet: 'iron#7a8aa0' }); P.hand.add(weapon('sword'));
    const sh = new THREE.Group(); sh.add(box(0.09, 0.78, 0.6, lam(0x2a5ab8))); sh.add(box(0.1, 0.62, 0.1, lam(0xf0d060), 0.01)); sh.add(box(0.1, 0.1, 0.42, lam(0xf0d060), 0.01, 0.1)); sh.add(box(0.07, 0.84, 0.66, lam(0xd8dde4), -0.015));
    sh.position.set(0.17, -7 * PX, 0.06); P.larm.add(sh); P.shield = sh;
  }
  if (key === 'mage' || key === 'hex') P.hand.add(weapon('staff'));
  if (key === 'cleric') P.hand.add(weapon('rod'));
  if (key === 'bow') { const b = bow(); P.larm.add(b); P.bow = b; }
}

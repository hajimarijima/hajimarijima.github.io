// ピコピコハンマー（模型）。占領戦（conquest.js）の makeHammer と同じ形を、ほかの遊びでも使えるように切り出したもの。
//   makeHammer(scale = 1) → THREE.Group
//   向き：持ち手のはし（柄じりの少し上）が原点。柄は +y へのび、頭は柄の先（y = HEAD_Y * scale）で z の向きに長い筒。
//   上から縦に振り下ろすには、柄を手前（+z）へ寝かせる：rotation.x = Math.PI / 2 で柄が +z、頭の筒は上下（打つ面が真下）。
//   HAMMER.headY：原点から頭のまん中まで。HAMMER.half：頭のまん中から打つ面まで。HAMMER.r：頭の半径（どれも scale = 1 の値）
import * as THREE from 'three';

export const HAMMER = { headY: 0.47, half: 0.21, r: 0.13 };

export function makeHammer(scale = 1) {
  const g = new THREE.Group();
  const lam = (c) => new THREE.MeshLambertMaterial({ color: c });
  const box = (w, h, d, c, x, y, z) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), lam(c)); m.position.set(x, y, z); m.castShadow = true; g.add(m); return m; };
  box(0.055, 0.46, 0.055, 0xf6d27a, 0, 0.17, 0);                     // 柄（黄色）
  box(0.075, 0.07, 0.075, 0xe0a640, 0, -0.07, 0);                     // 柄じり
  const cyl = (r, l, c, z) => { const geo = new THREE.CylinderGeometry(r, r, l, 18); geo.rotateX(Math.PI / 2); const m = new THREE.Mesh(geo, lam(c)); m.position.set(0, HAMMER.headY, z); m.castShadow = true; g.add(m); return m; };
  cyl(0.115, 0.3, 0xff8aa6, 0);                                        // 頭（じゃばら）
  for (const z of [-0.085, 0, 0.085]) cyl(0.13, 0.032, 0xe8638a, z);   // じゃばらの山（凹凸）
  for (const s of [-1, 1]) { cyl(0.122, 0.045, 0xffd75e, s * 0.17); cyl(0.07, 0.02, 0xfff3c4, s * 0.2); } // 打つ面（黄色のふた・白い芯）
  g.scale.setScalar(scale);
  return g;
}

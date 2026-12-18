// 技の体の動き：ため（体を引く）→ 振り（速く）→ 残心（振り切って少し止まる）→ もどす。
//   腕だけでなく、胴のひねり（body.y）・前かがみ（body.x）・踏み込み（step）・頭の向きも動かす。
//   キャラは +z を向いている。右腕は -x 側。腕は 'YXZ' の順で回す（x＝前へ上げる・y＝横へ振る）。
//   値：bY 胴のひねり（＋で左へ）・bX 前かがみ・ax 腕を上げる（−π/2 で前へ水平、−π で真上）・ay 腕を横へ（＋で体の前を左へ）・az 腕を外へ・
//       tx 武器の向き（π で腕の先へまっすぐ）・lx 左腕・st 踏み込み（前へ）・hx 頭（＋で下を見る）・legs 足の開き・ry 体ごと回る
const REST = { bY: 0, bX: 0, ax: -0.5, ay: 0, az: 0.1, tx: Math.PI / 2, lx: 0.1, st: 0, hx: 0.05, legs: 0, ry: 0, kk: 0 }; // kk：右足を前へけり上げる
const K = (o) => ({ ...REST, ...o });
const PI = Math.PI;
// 技の形：[ため, 当たる, 残心]
export const STYLE = {
  // 弱 1 段目：右から左へ横に払う
  h1: [K({ bY: -0.55, ax: -1.35, ay: -1.15, az: 0.15, tx: PI - 0.2, lx: -0.5, st: -0.04, legs: 0.2, hx: 0.1 }), K({ bY: 0.25, ax: -1.5, ay: 0.35, tx: PI - 0.1, lx: 0.2, st: 0.12, legs: 0.4 }), K({ bY: 0.5, ax: -1.45, ay: 0.95, tx: PI - 0.1, lx: 0.35, st: 0.14, legs: 0.45 })],
  // 弱 2 段目：左から右へ返す（逆手の払い）
  h2: [K({ bY: 0.55, ax: -1.55, ay: 0.95, az: 0.1, tx: PI - 0.15, lx: 0.4, st: 0.02, legs: 0.3 }), K({ bY: -0.2, ax: -1.5, ay: -0.35, tx: PI - 0.1, lx: -0.2, st: 0.14, legs: 0.45 }), K({ bY: -0.5, ax: -1.4, ay: -1.05, tx: PI - 0.15, lx: -0.4, st: 0.16, legs: 0.5 })],
  // 弱 3 段目（しめ）：引いてから、まっすぐ突く
  thrust: [K({ bY: -0.75, bX: -0.08, ax: -1.2, ay: -0.55, tx: PI - 0.35, lx: -0.9, st: -0.12, legs: 0.35, hx: 0.12 }), K({ bY: 0.4, bX: 0.28, ax: -1.6, ay: 0.12, tx: PI, lx: 0.5, st: 0.4, legs: 0.85 }), K({ bY: 0.42, bX: 0.3, ax: -1.62, ay: 0.1, tx: PI, lx: 0.55, st: 0.42, legs: 0.85 })],
  // 前の強：大きく振りかぶって、踏み込んで振り下ろす
  heavy: [K({ bY: -0.65, bX: -0.2, ax: -2.95, ay: -0.35, tx: PI / 2 + 0.55, lx: -1.1, st: -0.16, legs: 0.5, hx: -0.15 }), K({ bY: 0.35, bX: 0.3, ax: -1.05, ay: 0.25, tx: PI - 0.25, lx: 0.4, st: 0.5, legs: 1, hx: 0.12 }), K({ bY: 0.4, bX: 0.34, ax: -0.8, ay: 0.3, tx: PI - 0.4, lx: 0.45, st: 0.52, legs: 1, hx: 0.12 })],
  // 上の強：低くかまえて、下から真上へ
  up: [K({ bY: -0.35, bX: 0.32, ax: -0.25, ay: -0.5, tx: PI - 0.4, lx: 0.4, st: -0.04, legs: 0.5, hx: 0.2 }), K({ bY: 0.1, bX: -0.2, ax: -2.9, ay: 0.1, tx: PI, lx: -0.4, st: 0.05, legs: 0.3, hx: -0.45 }), K({ bY: 0.12, bX: -0.24, ax: -3.05, ay: 0.12, tx: PI, lx: -0.45, st: 0.05, legs: 0.3, hx: -0.5 })],
  // まわし斬り：腕を横へ出して、体ごと 1 回転
  spin: [K({ bY: -0.5, bX: 0.2, ax: -1.45, ay: -1.25, tx: PI - 0.1, lx: -0.6, legs: 0.6, ry: 0.3 }), K({ bY: 0.2, bX: 0.2, ax: -1.5, ay: -1.2, tx: PI - 0.1, lx: -0.6, legs: 0.6, ry: -PI * 2 + 0.6 }), K({ bY: 0.25, bX: 0.18, ax: -1.4, ay: -1.1, tx: PI - 0.2, lx: -0.5, legs: 0.6, ry: -PI * 2 })],
  // 突き上げ（弱＋上）：腰だめから、真上へ短く突く
  poke: [K({ bX: 0.25, ax: -0.7, ay: -0.2, tx: PI - 0.2, lx: 0.3, legs: 0.4, hx: 0.1 }), K({ bX: -0.15, ax: -2.85, ay: 0.05, tx: PI, lx: -0.3, legs: 0.35, hx: -0.4 }), K({ bX: -0.18, ax: -2.95, ay: 0.05, tx: PI, lx: -0.35, legs: 0.35, hx: -0.45 })],
  // 足払い（弱＋下）：深く前かがみになって、足もとを横に払う
  sweep: [K({ bY: -0.6, bX: 0.3, ax: -0.2, ay: -1.2, tx: PI - 0.15, lx: -0.4, legs: 1, hx: 0.4 }), K({ bY: 0.35, bX: 0.36, ax: -0.15, ay: 0.4, tx: PI - 0.05, lx: 0.3, legs: 1.1, hx: 0.45 }), K({ bY: 0.55, bX: 0.34, ax: -0.15, ay: 0.95, tx: PI - 0.1, lx: 0.4, legs: 1.1, hx: 0.45 })],
  // 空中の下：真下へ突き下ろす
  down: [K({ bX: -0.2, ax: -2.7, ay: 0.1, tx: PI / 2 + 0.4, lx: -1, hx: 0.3 }), K({ bX: 0.35, ax: -0.15, ay: 0.05, tx: PI, lx: 0.3, hx: 0.6 }), K({ bX: 0.35, ax: -0.1, tx: PI, lx: 0.3, hx: 0.6 })],
  // 突進斬り（剣士のスキル）：大きく右へ引き、走り抜けながら横一文字
  dash: [K({ bY: -0.85, bX: 0.18, ax: -1.4, ay: -1.35, tx: PI - 0.15, lx: -0.9, st: -0.1, legs: 0.8, hx: 0.1 }), K({ bY: 0.45, bX: 0.3, ax: -1.5, ay: 0.55, tx: PI - 0.05, lx: 0.6, st: 0.35, legs: 1 }), K({ bY: 0.65, bX: 0.28, ax: -1.45, ay: 1.15, tx: PI - 0.1, lx: 0.7, st: 0.35, legs: 1 })],
  // 盾うち（騎士のスキル）：盾を前に突き出してぶつかる
  bash: [K({ bY: 0.45, bX: -0.1, ax: -0.6, lx: -0.6, st: -0.1, legs: 0.5 }), K({ bY: -0.35, bX: 0.35, ax: -0.9, lx: -1.6, st: 0.45, legs: 1 }), K({ bY: -0.35, bX: 0.35, ax: -0.9, lx: -1.6, st: 0.45, legs: 1 })],
  // 光の一撃（僧侶のスキル）：杖を高くかかげて振り下ろす
  smite: [K({ bX: -0.3, ax: -3.05, ay: 0, tx: PI, lx: -2.6, st: -0.05, legs: 0.3, hx: -0.4 }), K({ bX: 0.4, ax: -1.2, ay: 0.1, tx: PI - 0.2, lx: -0.6, st: 0.35, legs: 0.9, hx: 0.3 }), K({ bX: 0.42, ax: -1.0, tx: PI - 0.3, lx: -0.5, st: 0.36, legs: 0.9, hx: 0.3 })],
  // けり（弓使いの弱＋下）：弓は下げたまま、右足を前へけり出す
  kick: [K({ bX: -0.12, bY: 0.2, kk: 0.5, lx: -0.3, st: -0.06, hx: 0.05 }), K({ bX: -0.28, bY: -0.1, kk: 1.55, lx: -0.6, st: 0.12, hx: 0.1 }), K({ bX: -0.26, bY: -0.12, kk: 1.45, lx: -0.6, st: 0.12, hx: 0.1 })],
  // 魔法（雷・黒い柱・大魔法）：つえを高くかかげてから、前へ向ける
  cast: [K({ bX: -0.18, ax: -2.95, ay: 0.05, tx: PI, lx: -2.5, hx: -0.35, legs: 0.3 }), K({ bX: 0.18, ax: -1.75, ay: 0.05, tx: PI - 0.1, lx: -1.45, st: 0.1, legs: 0.5 }), K({ bX: 0.2, ax: -1.65, ay: 0.05, tx: PI - 0.1, lx: -1.35, st: 0.1, legs: 0.5 })],
  // 地面の魔法（氷・岩・沼）：つえを振りかぶって、足もとの前の地面をつく
  castdown: [K({ bX: -0.2, ax: -2.8, tx: PI, lx: -2.2, hx: -0.2, legs: 0.3 }), K({ bX: 0.45, ax: -0.65, tx: PI - 0.2, lx: -0.45, st: 0.08, legs: 0.75, hx: 0.42 }), K({ bX: 0.46, ax: -0.55, tx: PI - 0.25, lx: -0.42, st: 0.08, legs: 0.75, hx: 0.42 })],
  // 盾かち上げ（騎士の上）：盾を低くかまえて、真上へ突き上げる
  shieldup: [K({ bX: 0.3, ax: -0.4, lx: -0.5, legs: 0.5, hx: 0.15 }), K({ bX: -0.2, ax: -0.9, lx: -2.95, legs: 0.3, hx: -0.4 }), K({ bX: -0.22, ax: -0.9, lx: -3.05, legs: 0.3, hx: -0.45 })],
  // 盾たたき・地割れ：両腕を上げて、地面へたたきつける
  slam: [K({ bX: -0.25, ax: -2.9, tx: PI, lx: -2.9, hx: -0.2, legs: 0.4 }), K({ bX: 0.5, ax: -0.85, tx: PI - 0.3, lx: -0.85, legs: 1, hx: 0.4 }), K({ bX: 0.5, ax: -0.8, tx: PI - 0.3, lx: -0.8, legs: 1, hx: 0.4 })],
  // 矢の雨：弓を空へ向けて射つ
  skyshot: [K({ bX: -0.15, ax: -2.2, lx: -2.4, hx: -0.5, legs: 0.3 }), K({ bX: -0.25, ax: -2.6, lx: -2.8, hx: -0.7, legs: 0.35 }), K({ bX: -0.25, ax: -2.6, lx: -2.8, hx: -0.7, legs: 0.35 })],
};
// 技 → 形。弱は押した段で変わる（1・2 段目は払う向きが逆、3 段目は突き）
const BASE = /^[bmhkc]_/; // 職業ごとの技（b_ 弓・m_ 魔法・h_ 呪術・k_ 騎士・c_ 僧侶）。形が決まっていない時は剣士の同じ技の形
export function styleOf(f, mv = null) {
  if (mv && mv.style) return mv.style;
  if (mv && mv.proj) return null; // 飛び道具は「ねらう」形（game.js）
  const m = f.mv && f.mv.replace(BASE, '');
  if (m === 'jab') return f.jabN % 2 === 0 ? 'h2' : 'h1';
  if (m === 'jab3') return 'thrust';
  if (m === 'jup') return 'poke';
  if (m === 'jlow') return 'sweep';
  if (m === 'fs' || m === 'fair') return m === 'fs' ? 'heavy' : 'h1';
  if (m === 'us' || m === 'uair' || m === 'rise') return 'up';
  if (m === 'ds') return 'spin';
  if (m === 'dair') return 'down';
  if (m === 'sk_sword') return 'dash';
  if (m === 'sk_knight') return 'bash';
  if (m === 'sk_cleric') return 'smite';
  return null;
}
const lerp = (a, b, k) => a + (b - a) * k;
const mix = (A, B, k) => { const o = {}; for (const n in REST) o[n] = lerp(A[n], B[n], k); return o; };
const outC = (k) => 1 - (1 - k) ** 3, inQ = (k) => k * k, sm = (k) => k * k * (3 - 2 * k);
// 今の形（f.t と技の時間 t0・t1・t2 から）。phase：'wind' | 'swing' | 'hold' | 'back'
export function attackKey(f, mv, name) {
  const [W, H, F] = STYLE[name], t = f.t;
  if (t < mv.t0) return { k: mix(REST, W, outC(t / mv.t0)), phase: 'wind' };
  const ts = mv.t0 + Math.min(0.05, (mv.t1 - mv.t0) * 0.5); // 当たる所まで一気に振る（当たり判定の出はじめに合わせる）
  if (t < ts) return { k: mix(W, H, inQ((t - mv.t0) / Math.max(0.01, ts - mv.t0))), phase: 'swing' };
  const r = (t - ts) / Math.max(0.01, mv.t2 - ts);
  if (r < 0.3) return { k: mix(H, F, outC(r / 0.3)), phase: 'swing' };
  if (r < 0.65) return { k: F, phase: 'hold' }; // 残心：振り切って止まる
  return { k: mix(F, { ...REST, ry: F.ry }, sm((r - 0.65) / 0.35) * 0.7), phase: 'back' };
}
// 形を体に当てる
export function applyKey(V, k, ground = true) {
  const { P, lean, obj } = V;
  P.body.rotation.set(k.bX, k.bY, 0);
  P.body.position.y = -Math.abs(k.bX) * 0.06;
  P.rarm.rotation.order = 'YXZ'; P.rarm.rotation.set(k.ax, k.ay, k.az);
  if (P.tool) P.tool.rotation.x = k.tx;
  P.larm.rotation.set(k.lx, 0, -0.15 - Math.max(0, -k.lx) * 0.1);
  P.head.rotation.set(k.hx, -k.bY * 0.6, 0); // 頭は相手の方に残す（胴と逆へ少し）
  if (ground) { P.rleg.rotation.x = -0.25 * k.legs; P.lleg.rotation.x = 0.4 * k.legs; }
  if (k.kk) P.rleg.rotation.x = -k.kk; // けり：右足を前へ
  lean.position.z = k.st * 0.5; // 踏み込み（小さく：相手の体に入らない）
  lean.rotation.y = k.ry;
  obj.position.y = -k.legs * 0.04; // 足を開いた分だけ腰を落とす
}
export function clearKey(V) { V.P.rarm.rotation.order = 'XYZ'; V.lean.position.z = 0; V.obj.position.y = 0; }

// 表情と動きの見本（emote.html）と確認動画（video/村人_表情と動き.js）で使う舞台：草地・丸太の腰かけ・小さな柵と花。
// 村人を並べて、動きの組（話す人と聞く人、渡す人と受け取る人、隣どうしで乾杯…）を同じ時刻で動かす。
import * as THREE from 'three';
import { makeCharacter, animate } from './character.js';
import { applyAct, clearAct, updateFace, sitOn, ACTS, actLen } from './villager_acts.js';

const PX = 1 / 16;
export const SEAT_TOP = 0.375; // 丸太の腰かけの座面の高さ（6px：ひざで曲げたすねが地面に届く）

function px(c) { return new THREE.MeshLambertMaterial({ color: c }); }
function box(w, h, d, c, x, y, z, g) { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), px(c)); m.position.set(x, y, z); m.castShadow = true; m.receiveShadow = true; g.add(m); return m; }
// 草の地面（ドットの濃淡）
function grassTex() {
  const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d');
  let s = 7; const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  for (let y = 0; y < 64; y += 4) for (let x = 0; x < 64; x += 4) { const k = rnd(); g.fillStyle = k < 0.3 ? '#6fae4a' : k < 0.75 ? '#7bbb52' : k < 0.92 ? '#88c75c' : '#5f9c40'; g.fillRect(x, y, 4, 4); }
  const t = new THREE.CanvasTexture(c); t.magFilter = THREE.NearestFilter; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(10, 10); t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
// 丸太の腰かけ：上の面が SEAT_TOP。年輪の面と樹皮（明暗をつけて立体に）。奥行き 0.42：おしりの下だけ（前に下ろしたすねに当たらない）
export const STOOL_BACK = -1.5 * PX; // 腰かけのまん中は、村人のまん中より 1.5px 後ろ
export function makeStool(top = SEAT_TOP, W = 0.8, D = 0.42) { // 横に長い丸太の腰かけ（幅 W・奥行き D）。前から見ても、すねの両横に見える
  const g = new THREE.Group(), hw = W / 2, hd = D / 2;
  box(W, top - 0.04, D, 0x7a5232, 0, (top - 0.04) / 2, 0, g);
  box(W + 0.04, 0.06, D + 0.04, 0x6a4628, 0, 0.03, 0, g); // 根もと
  box(W - 0.06, 0.04, D - 0.06, 0xd8b07a, 0, top - 0.02, 0, g); // 切り口
  box(W * 0.5, 0.012, D * 0.48, 0xc09060, 0, top + 0.001 - 0.006, 0, g);
  for (const [x, z, w, d] of [[hw + 0.001, 0.05, 0.01, 0.09], [-hw - 0.001, -0.06, 0.01, 0.12], [0.2, hd + 0.001, 0.16, 0.01], [-0.25, hd + 0.001, 0.1, 0.01], [-0.1, -hd - 0.001, 0.14, 0.01]]) box(w, top * 0.6, d, 0x5a3a20, x, top * 0.45, z, g); // 樹皮のすじ
  return g;
}
export function buildStage(scene) {
  scene.background = new THREE.Color(0xbfe3f5);
  scene.fog = new THREE.Fog(0xbfe3f5, 18, 42);
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(60, 60), new THREE.MeshLambertMaterial({ map: grassTex() }));
  ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true; scene.add(ground);
  scene.add(new THREE.HemisphereLight(0xe8f4ff, 0x6a8a4a, 1.05));
  const sun = new THREE.DirectionalLight(0xfff2dc, 1.7); sun.position.set(4, 9, 6); sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048); Object.assign(sun.shadow.camera, { left: -8, right: 8, top: 8, bottom: -8, near: 1, far: 30 }); sun.shadow.bias = -0.0006;
  scene.add(sun);
  // 奥の柵と花・低い木（舞台の飾り。村人から離して置く）
  const g = new THREE.Group(); scene.add(g);
  for (let i = -6; i <= 6; i++) { box(0.16, 0.9, 0.16, 0x8a5c34, i * 1.2, 0.45, -4.2, g); }
  for (const y of [0.35, 0.7]) box(14.6, 0.1, 0.08, 0xa0703e, 0, y, -4.2, g);
  const fl = [0xff8aa0, 0xffe070, 0xffffff, 0xb08aff];
  for (let i = 0; i < 26; i++) { const x = -7 + (i * 37 % 140) / 10, z = -3.6 + (i * 13 % 9) / 10; box(0.05, 0.22, 0.05, 0x3f8a32, x, 0.11, z, g); box(0.14, 0.1, 0.14, fl[i % 4], x, 0.25, z, g); }
  for (const [x, z, s] of [[-7, -12, 1.2], [6, -13, 1.4], [11, -9, 1]]) { box(0.4 * s, 1.6 * s, 0.4 * s, 0x6b4628, x, 0.8 * s, z, g); box(2.2 * s, 1.4 * s, 2.2 * s, 0x4f9a3a, x, 2.1 * s, z, g); box(1.6 * s, 0.8 * s, 1.6 * s, 0x62ad48, x, 3.0 * s, z, g); }
  return { sun, ground };
}
// 村人を 1 人（スキン番号・体型）
export function person(scene, i, opt = {}) {
  const ch = makeCharacter(`skins/skin_${String(i).padStart(3, '0')}.png`, { slim: !!opt.slim, chibi: !!opt.chibi });
  scene.add(ch); return ch;
}
// 組の動き：名前ごとに、相手の動き（同じ時刻で動かす）
export const PAIR = { chat_speak: 'chat_listen', give: 'take', toast: 'toast', drink: 'drink', eat_bowl: 'tea', eat_bread: 'eat_bowl', tea: 'seat_talk', seat_talk: 'seat_talk' };
// 1 コマぶん動かす：cast = [{ ch, act, o, seat }]。sec は始めてからの秒
export function step(cast, sec) {
  for (const c of cast) {
    const ch = c.ch, t = sec - (c.delay || 0);
    animate(ch, 'idle', Math.max(0, t) + (c.ph || 0));
    if (c.seat) sitOn(ch, c.seat);
    if (c.act && t >= 0) {
      const len = actLen(c.act);
      const tt = len ? Math.min(t, len - 0.02) : t;
      const o = { ...(c.o || {}) };
      if (c.partner) o.partner = c.partner.ch.position;
      if (o.sync) o.syncSec = t + 30; // 乾杯は隣とそろえる
      if (!len && o.start == null) o.start = -99; // くり返しの動きは、はじめから入った形
      applyAct(ch, c.act, len ? tt : tt + (c.ph || 0), o);
    } else clearAct(ch);
    if (c.stool) { c.stool.position.set(ch.position.x, 0, ch.position.z).add(new THREE.Vector3(0, 0, STOOL_BACK).applyAxisAngle(new THREE.Vector3(0, 1, 0), ch.rotation.y)); c.stool.rotation.y = ch.rotation.y; }
    updateFace(ch, sec + (c.ph || 0), c.face);
  }
}
export { ACTS };

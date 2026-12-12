// 大ボス・レイドのボスの見た目（箱を組んだ立体）。js/dungeon/stage3d.js（戦い）と sprites.js（カードの絵）が使う（look.kind 'boss3'）。
//   kingslime・bigbat・yeti・pharaoh・fiend・snake：js/battle_mobs.js（job_test.html・raid_test.html と同じ模型）
//   angel（天翼の守護者）：job_test.html の angelBoss() の写し。eye（七色の魔眼）：raid_test.html の makeEye() の写し（直す時は元を正にして写し直す）
//   makeBoss(kind) → 正面が +z（村人と同じ向き）の Group。userData.bossm.anim(t, atk)：t 秒・atk 攻撃の進み 0〜1（攻撃していない時は null）
import * as THREE from 'three';
import { makeMob, animMob } from '../battle_mobs.js';

const lam = (c, o = {}) => new THREE.MeshLambertMaterial({ color: c, ...o });
const basic = (c, o = {}) => new THREE.MeshBasicMaterial({ color: c, ...o });
const box = (w, h, d, m, x = 0, y = 0, z = 0) => { const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); b.position.set(x, y, z); b.castShadow = true; b.receiveShadow = true; return b; };
const FZ = { eye: 0x9ae8ff }; // 天使の目の光
const bossOf = (g, body, head, arms, eyes, h, extra = {}) => ({ g, body, head, arms, eyes, h, ...extra });
// 光の玉（raid_test.html と同じ。魔眼のオーブ）。DOM の無い所（tests）では作らない
const glowTex = typeof document === 'undefined' ? null : (() => { const cv = document.createElement('canvas'); cv.width = cv.height = 64; const g = cv.getContext('2d'), gr = g.createRadialGradient(32, 32, 0, 32, 32, 32); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.35, 'rgba(255,255,255,.55)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(0, 0, 64, 64); const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; return t; })();
const glowSprite = (col, s) => { const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: col, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false })); sp.scale.setScalar(s); return sp; };
const ELS = [{ c: 0xff3a2a }, { c: 0x3a8aff }, { c: 0xffd23a }, { c: 0x3ad85a }]; // 魔眼の 4 色（火・水・雷・風）

function angelBoss() {
  const g = new THREE.Group(); g.position.set(3.9, 0.25, -0.2); g.rotation.y = 0.7; g.scale.setScalar(0.78); // 少しカメラの方を向く（羽が横から見える）
  const body = new THREE.Group(); g.add(body);
  const wh = lam(0xf8f5ec), wh2 = lam(0xe4ddcc), wh3 = lam(0xd2c9b4), gd = lam(0xe8c050), gd2 = lam(0xb88a2a), sk = lam(0xf2d8c2), hair = lam(0xfff0c4), hair2 = lam(0xf0dca8), blu = basic(0x7ad8ff), bc = lam(0x4a78c8), bc2 = lam(0x3a5ea8), lite = basic(0xfff3b8), tipM = lam(0xcfe4ff);
  const nc = (m) => { m.castShadow = false; return m; };
  // 衣：すそ広がりの 4 段。前と横にひだ（濃いすじ）
  for (const [y, h, d, w] of [[0.75, 0.42, 0.95, 1.2], [1.16, 0.4, 0.85, 1.08], [1.55, 0.4, 0.76, 0.98], [1.9, 0.32, 0.7, 0.9]]) {
    body.add(box(d, h, w, y < 1 ? wh2 : wh, 0, y, 0));
    for (const z of [-0.3, 0.3]) body.add(box(0.04, h, 0.05, wh3, -d / 2 - 0.01, y, z * w));
    for (const sz of [-1, 1]) for (const x of [-0.22, 0.22]) body.add(box(0.05, h, 0.04, wh3, x * d, y, sz * (w / 2 + 0.01)));
  }
  body.add(box(0.99, 0.08, 1.24, gd, 0, 0.55, 0));
  // すそ：羽根の形のとがった先が輪に並ぶ（ゆれる）。先は金
  const hems = [];
  for (let i = 0; i < 14; i++) { const a = i / 14 * Math.PI * 2, x = Math.cos(a) * 0.5, z = Math.sin(a) * 0.6, hm = new THREE.Group(); hm.position.set(x, 0.52, z); hm.rotation.y = -a; body.add(hm);
    const L = i % 2 ? 0.26 : 0.36; hm.add(box(0.14, L, 0.1, i % 2 ? wh2 : wh, 0, -L / 2, 0)); hm.add(box(0.07, 0.08, 0.06, gd, 0, -L - 0.03, 0)); hems.push(hm); }
  // 腰：金の帯と青い宝石。前に青い前垂れ（金のふち・太陽の紋）。前垂れは横にだけゆれる（衣に入らない）
  body.add(box(0.74, 0.14, 0.94, gd, 0, 2.08, 0)); body.add(nc(box(0.05, 0.12, 0.12, blu, -0.39, 2.08, 0)));
  const tab = new THREE.Group(); tab.position.set(-0.53, 2.0, 0); body.add(tab);
  tab.add(box(0.03, 1.32, 0.34, bc, 0, -0.66, 0)); for (const z of [-0.18, 0.18]) tab.add(box(0.035, 1.32, 0.04, gd, 0, -0.66, z));
  const tsun = box(0.04, 0.16, 0.16, gd, -0.01, -0.36, 0); tsun.rotation.x = Math.PI / 4; tab.add(tsun); tab.add(box(0.035, 0.08, 0.08, lite, -0.02, -0.36, 0));
  const ttip = box(0.035, 0.18, 0.18, bc2, 0, -1.32, 0); ttip.rotation.x = Math.PI / 4; tab.add(ttip);
  // 胸：鎧（上の段・えり・胸の羽の飾り・まん中の宝石）
  body.add(box(0.66, 0.66, 0.9, wh, 0, 2.46, 0)); body.add(box(0.62, 0.22, 0.86, wh2, 0, 2.2, 0));
  body.add(box(0.05, 0.46, 0.5, gd, -0.35, 2.5, 0)); body.add(box(0.52, 0.12, 0.62, gd, 0, 2.82, 0));
  for (const sz of [-1, 1]) for (let k = 0; k < 3; k++) { const f = box(0.04, 0.06, 0.24 - k * 0.04, gd, -0.355, 2.66 - k * 0.09, sz * (0.2 + k * 0.03)); f.rotation.x = sz * (0.35 + k * 0.12); body.add(f); }
  const gem = box(0.06, 0.18, 0.18, blu, -0.39, 2.56, 0); gem.rotation.x = Math.PI / 4; body.add(nc(gem));
  // 肩当て：3 段（金・白・金）と、外へ上がる羽の飾り
  for (const sz of [-1, 1]) {
    body.add(box(0.56, 0.24, 0.46, gd, 0, 2.86, sz * 0.6)); body.add(box(0.46, 0.14, 0.38, wh, 0, 3.0, sz * 0.62)); body.add(box(0.34, 0.1, 0.28, gd, 0, 3.1, sz * 0.64)); body.add(box(0.48, 0.06, 0.48, gd2, 0, 2.72, sz * 0.6));
    body.add(nc(box(0.04, 0.06, 0.06, blu, -0.29, 2.88, sz * 0.6)));
    for (const [dx, l] of [[0.1, 0.42], [0, 0.5], [-0.1, 0.38]]) { const p = box(0.06, l, 0.1, wh, dx, 3.12 + l / 2 * 0.9, sz * (0.8 + l * 0.2)); p.rotation.x = -sz * 0.45; body.add(p); }
  }
  body.add(box(0.2, 0.14, 0.2, sk, 0, 2.86, 0));
  // 頭：金の兜、白い面、鼻すじ、光る目のすじ。上に光の冠（5 本）。うしろに長い髪（3 房、ゆれる）、横に小さな羽
  const head = new THREE.Group(); head.position.set(0, 3.16, 0); body.add(head);
  // 兜：角を落とした形（十字に重ねた箱で八角に）、上は一段ずつ小さく丸く。眉の張り出し・ほおあて・あごあて・てっぺんのすじで凹凸
  head.add(box(0.44, 0.48, 0.44, gd)); head.add(box(0.5, 0.4, 0.36, gd, 0, -0.02, 0)); head.add(box(0.36, 0.4, 0.5, gd, 0, -0.02, 0)); head.add(box(0.36, 0.08, 0.36, gd, 0, 0.27, 0)); head.add(box(0.26, 0.05, 0.26, gd2, 0, 0.32, 0));
  head.add(box(0.5, 0.06, 0.08, gd2, 0.02, 0.29, 0)); head.add(box(0.06, 0.06, 0.4, gd2, -0.27, 0.12, 0));
  for (const sz of [-1, 1]) { head.add(box(0.3, 0.3, 0.05, gd2, -0.05, -0.08, sz * 0.27)); head.add(box(0.12, 0.12, 0.04, gd, -0.1, -0.06, sz * 0.3)); }
  head.add(box(0.06, 0.1, 0.26, gd2, -0.26, -0.24, 0));
  // 顔：白い面に、くぼんだ目のまわり（濃い影）・まぶたの張り出し・切れ長の光る目・下へ高くなる鼻すじ・ほお骨・口・あご
  const fc = lam(0xfaf6ec), fc2 = lam(0xe6dece), dk = lam(0x4a3818);
  head.add(box(0.04, 0.26, 0.32, fc, -0.27, -0.06, 0));
  for (const sz of [-1, 1]) {
    head.add(box(0.02, 0.07, 0.12, dk, -0.295, 0.02, sz * 0.085)); // 目のくぼみ
    const lid = box(0.03, 0.022, 0.13, gd2, -0.302, 0.062, sz * 0.085); lid.rotation.x = sz * 0.22; head.add(lid); // まぶた（外が少し下がる）
    head.add(box(0.03, 0.03, 0.08, fc2, -0.297, -0.055, sz * 0.105)); // ほお骨
  }
  head.add(box(0.03, 0.05, 0.045, fc, -0.298, 0.0, 0)); head.add(box(0.04, 0.05, 0.05, fc, -0.304, -0.045, 0)); head.add(box(0.045, 0.03, 0.06, fc2, -0.31, -0.08, 0)); // 鼻：下ほど前へ
  head.add(box(0.02, 0.012, 0.09, gd2, -0.293, -0.13, 0)); head.add(box(0.025, 0.02, 0.05, fc2, -0.296, -0.15, 0)); // 口と下くちびる
  head.add(box(0.035, 0.04, 0.16, fc, -0.288, -0.175, 0));  // あご
  head.add(box(0.54, 0.06, 0.4, gd2, 0, 0.2, 0)); head.add(box(0.4, 0.06, 0.54, gd2, 0, 0.2, 0)); head.add(box(0.1, 0.2, 0.08, gd2, -0.22, 0.32, 0));
  for (const [z, h, r] of [[0, 0.26, 0], [-0.12, 0.2, 0.25], [0.12, 0.2, -0.25], [-0.21, 0.14, 0.45], [0.21, 0.14, -0.45]]) { const c = box(0.05, h, 0.05, gd, -0.1, 0.26 + h / 2, z); c.rotation.x = r; head.add(c); head.add(nc(box(0.035, 0.035, 0.035, lite, -0.1, 0.27 + h, z + Math.sin(r) * -h * 0.5))); }
  head.add(box(0.3, 0.5, 0.48, hair, 0.16, -0.24, 0));
  const hairG = new THREE.Group(); hairG.position.set(0.22, -0.2, 0); head.add(hairG);
  for (const [z, l] of [[-0.16, 0.95], [0, 1.1], [0.16, 0.95]]) { hairG.add(box(0.1, l, 0.14, z ? hair2 : hair, 0.04, -l / 2, z)); hairG.add(box(0.08, 0.1, 0.1, gd, 0.04, -l * 0.55, z)); }
  // 目：切れ長（まん中の帯＋外の端が少し上がる）、白い芯、外にうすい光
  const eyes = []; for (const sz of [-1, 1]) {
    const e = box(0.02, 0.03, 0.08, basic(FZ.eye), -0.307, 0.022, sz * 0.078); head.add(nc(e)); eyes.push(e);
    const et = box(0.02, 0.022, 0.035, basic(FZ.eye), -0.307, 0.034, sz * 0.128); et.rotation.x = -sz * 0.35; head.add(nc(et)); eyes.push(et);
    head.add(nc(box(0.021, 0.016, 0.022, basic(0xffffff), -0.309, 0.024, sz * 0.07)));
    const eg = new THREE.Mesh(new THREE.BoxGeometry(0.005, 0.08, 0.17), new THREE.MeshBasicMaterial({ color: 0x9af0ff, transparent: true, opacity: 0.28, blending: THREE.AdditiveBlending, depthWrite: false })); eg.position.set(-0.322, 0.025, sz * 0.09); head.add(nc(eg));
  }
  for (const sz of [-1, 1]) for (const [y, r, l] of [[0.08, 0.5, 0.3], [0.0, 0.8, 0.24], [-0.08, 1.05, 0.18]]) { const fw = box(0.05, l, 0.06, wh, 0.06, y + l / 2 * Math.cos(r), sz * (0.27 + l / 2 * Math.sin(r) * 0.4)); fw.rotation.set(-sz * 0.35, 0, -r); head.add(fw); }
  // 光の輪（2 重：内に光の箱、外に小さなとげ）
  const halo = new THREE.Group(); halo.position.set(0.05, 0.6, 0); halo.rotation.z = -0.22; head.add(halo);
  for (let i = 0; i < 16; i++) { const a = i / 16 * Math.PI * 2, m = box(0.12, 0.06, 0.09, lite, Math.cos(a) * 0.36, 0, Math.sin(a) * 0.36); m.rotation.y = -a; halo.add(nc(m)); }
  for (let i = 0; i < 8; i++) { const a = (i + 0.5) / 8 * Math.PI * 2, m = box(0.12, 0.04, 0.04, gd, Math.cos(a) * 0.48, 0, Math.sin(a) * 0.48); m.rotation.y = -a; halo.add(nc(m)); }
  // 光背：背中の大きな輪と、外へのびる光の筋
  const halo2 = new THREE.Group(); halo2.position.set(0.66, 2.75, 0); body.add(halo2);
  for (let i = 0; i < 24; i++) { const a = i / 24 * Math.PI * 2, m = box(0.05, 0.08, 0.2, i % 2 ? lite : gd, 0, Math.cos(a) * 1.25, Math.sin(a) * 1.25); m.rotation.x = -a; halo2.add(nc(m)); }
  for (let i = 0; i < 12; i++) { const a = i / 12 * Math.PI * 2, m = box(0.03, 0.04, i % 2 ? 0.3 : 0.5, lite, 0, Math.cos(a) * (1.5 + (i % 2 ? 0 : 0.1)), Math.sin(a) * (1.5 + (i % 2 ? 0 : 0.1))); m.rotation.x = -a + Math.PI / 2; halo2.add(nc(m)); }
  // 腕：右（手前）に羽の付いた光の槍と青いリボン、左に十字の盾
  const arms = []; let ribbon = null;
  for (const sz of [-1, 1]) { const a = new THREE.Group(); a.position.set(0, 2.76, sz * 0.7);
    a.add(box(0.24, 0.56, 0.24, wh, 0, -0.28, 0)); a.add(box(0.27, 0.08, 0.27, gd, 0, -0.5, 0)); a.add(box(0.28, 0.3, 0.28, gd, 0, -0.68, 0)); a.add(box(0.3, 0.06, 0.3, gd2, 0, -0.82, 0)); a.add(box(0.2, 0.16, 0.2, sk, 0, -0.92, 0));
    if (sz > 0) { const sp = new THREE.Group(); sp.position.set(-0.04, -0.92, 0.02); a.add(sp);
      sp.add(box(0.07, 3.0, 0.07, gd, 0, 0.35, 0)); for (const y of [-0.4, 0.6, 1.2]) sp.add(box(0.09, 0.06, 0.09, gd2, 0, y, 0));
      sp.add(box(0.1, 0.12, 0.12, gd2, 0, 1.78, 0)); sp.add(nc(box(0.11, 0.07, 0.07, blu, 0, 1.78, 0)));
      for (const k of [-1, 1]) { const wg = box(0.04, 0.08, 0.3, wh, 0, 1.9, k * 0.18); wg.rotation.x = k * 0.5; sp.add(wg); const wg2 = box(0.04, 0.06, 0.2, gd, 0, 1.84, k * 0.24); wg2.rotation.x = k * 0.8; sp.add(wg2); }
      const bl = box(0.05, 0.36, 0.36, lite, 0, 2.22, 0); bl.rotation.x = Math.PI / 4; sp.add(nc(bl)); sp.add(box(0.1, 0.12, 0.12, gd2, 0, -1.2, 0));
      ribbon = new THREE.Group(); ribbon.position.set(0, 1.7, 0); sp.add(ribbon); ribbon.add(box(0.02, 0.5, 0.08, bc, 0, -0.25, 0.06)); ribbon.add(box(0.02, 0.38, 0.08, bc2, 0, -0.2, -0.06)); }
    else { a.add(box(0.1, 0.76, 0.56, gd, -0.2, -0.82, -0.08)); a.add(box(0.11, 0.62, 0.44, wh, -0.21, -0.82, -0.08));
      a.add(box(0.12, 0.5, 0.08, gd, -0.22, -0.82, -0.08)); a.add(box(0.12, 0.08, 0.34, gd, -0.22, -0.76, -0.08));
      const sg = box(0.06, 0.12, 0.12, blu, -0.29, -0.76, -0.08); sg.rotation.x = Math.PI / 4; a.add(nc(sg)); a.add(box(0.12, 0.1, 0.1, gd2, -0.22, -1.24, -0.08)); }
    body.add(a); arms.push(a); }
  // 羽：骨（金・関節に青い宝石）から 3 段の羽根。いちばんうしろが長い風切り羽（先は青・金のふち）、前に中くらい、骨ぞいに短い羽（先が金）
  const wingsA = [];
  const wing = (y, sc, base, k) => { for (const sz of [-1, 1]) {
    const w = new THREE.Group(); w.position.set(0.36, y, sz * 0.24); w.rotation.y = sz * 0.3; w.scale.setScalar(sc); body.add(w);
    const wf = new THREE.Group(); w.add(wf); const N = 9, step = 0.235;
    wf.add(box(0.14, 0.14, step * N + 0.1, gd, 0, 0, sz * (step * N / 2))); wf.add(nc(box(0.16, 0.1, 0.1, blu, 0, 0, sz * step * 4.5)));
    const al = box(0.06, 0.3, 0.1, wh, -0.02, 0.12, sz * step * 4.6); al.rotation.x = -sz * 0.6; wf.add(al);
    for (let i = 0; i < N; i++) { const L = 0.6 + i * 0.17, fg = new THREE.Group(); fg.position.set(0.05 + (i % 2) * 0.03, -0.04, sz * (0.16 + i * step)); fg.rotation.x = -sz * i * 0.04; wf.add(fg);
      fg.add(box(0.07, L, 0.24, i % 2 ? wh2 : wh, 0, -L / 2, 0)); fg.add(box(0.075, 0.2, 0.22, tipM, 0, -L + 0.1, 0)); if (i > 4) fg.add(box(0.078, L * 0.7, 0.03, gd, 0, -L * 0.55, sz * 0.12));
      fg.add(box(0.06, L * 0.55, 0.22, i % 2 ? wh : wh2, -0.07, -L * 0.28, 0));
      fg.add(box(0.055, 0.22, 0.2, wh, -0.13, -0.13, 0)); fg.add(box(0.058, 0.05, 0.18, gd, -0.13, -0.24, 0)); }
    wingsA.push({ wf, s: sz, base, k }); } };
  wing(2.62, 1, 0.5, 0); wing(2.2, 0.62, -0.05, 1.2); // 大きい羽は V の字に上へ
  // まわりを回る光の結晶（4 つ）
  const crys = [0, 1, 2, 3].map(() => { const c = new THREE.Group(); const m = box(0.16, 0.32, 0.16, lite); m.rotation.y = Math.PI / 4; c.add(nc(m)); c.add(nc(box(0.08, 0.16, 0.08, blu))); body.add(c); return c; });
  const pl = new THREE.PointLight(0xfff0c0, 2.2, 7); pl.position.set(-1.2, 2.6, 0); body.add(pl);
  return bossOf(g, body, head, arms, eyes, 3.2, { ang: true, wingsA, halo, halo2, hems, tab, hairG, ribbon, crys, pray: 0 });
}

function makeEye() {
  const g = new THREE.Group(), body = new THREE.Group(); g.add(body);
  const wh = lam(0xf0ecf4), lid = lam(0x5a3a7a), lid2 = lam(0x46285e), vein = basic(0xd84a6a), tm = lam(0x6a4a8a), tm2 = lam(0x8a5aa8);
  const head = new THREE.Group(); head.position.y = 2.7; body.add(head);
  head.add(box(1.9, 1.9, 1.9, wh));
  for (const [x, y, w, r] of [[-0.6, 0.55, 0.5, 0.6], [0.6, -0.55, 0.45, -0.5], [0.62, 0.5, 0.35, -0.9], [-0.6, -0.6, 0.4, 0.8]]) { const v = box(w, 0.04, 0.02, vein, x, y, 0.96); v.rotation.z = r; v.castShadow = false; head.add(v); }
  const ringM = basic(0xb02a1a), irisM = basic(0xff3a2a);
  const nc = (m) => { m.castShadow = false; return m; };
  head.add(nc(box(1.16, 1.16, 0.04, ringM, 0, 0, 0.965)));
  const iris = nc(box(0.96, 0.96, 0.05, irisM, 0, 0, 0.975)); head.add(iris);
  const pupil = nc(box(0.36, 0.5, 0.06, basic(0x0a0a12), 0, 0, 0.99)); head.add(pupil);
  head.add(nc(box(0.16, 0.16, 0.03, basic(0xffffff), -0.24, 0.24, 1.01)));
  // まぶた：上下の厚い縁と、まばたきで下りてくる前のまぶた（scale.y 0→1 で閉じる）
  head.add(box(2.05, 0.3, 2.05, lid, 0, 1.0, 0)); head.add(box(2.05, 0.12, 0.08, lid2, 0, 0.84, 1.0)); head.add(box(2.05, 0.3, 2.05, lid, 0, -1.0, 0));
  const lt = new THREE.Group(); lt.position.set(0, 0.95, 1.02); head.add(lt); lt.add(box(1.94, 0.96, 0.06, lid, 0, -0.48, 0));
  const lb = new THREE.Group(); lb.position.set(0, -0.95, 1.02); head.add(lb); lb.add(box(1.94, 0.96, 0.06, lid, 0, 0.48, 0));
  for (const [x, z, h] of [[-0.5, -0.2, 0.6], [0.2, -0.4, 0.8], [0.55, 0.1, 0.5], [-0.1, 0.3, 0.55]]) { const sp = box(0.18, h, 0.18, lid2, x, 1.15 + h / 2, z); sp.rotation.x = -0.3; head.add(sp); }
  const arms = [], tents = [];
  for (const s of [-1, 1]) { const a = new THREE.Group(); a.position.set(s * 0.75, 1.7, 0.2); for (let i = 0; i < 4; i++) a.add(box(0.34 - i * 0.05, 0.42, 0.34 - i * 0.05, i % 2 ? tm2 : tm, 0, -0.2 - i * 0.38, i * 0.08)); a.add(box(0.2, 0.22, 0.2, lid2, 0, -1.7, 0.36)); body.add(a); arms.push(a); }
  for (const [x, z] of [[-0.4, -0.4], [0.35, -0.5], [0, -0.1], [-0.5, 0.1], [0.5, 0.1]]) { const t = new THREE.Group(); t.position.set(x, 1.65, z); for (let i = 0; i < 3; i++) t.add(box(0.2 - i * 0.04, 0.34, 0.2 - i * 0.04, i % 2 ? tm2 : tm, 0, -0.17 - i * 0.3, 0)); body.add(t); tents.push(t); }
  // まわりを回る 4 色の結晶（白い芯と丸い光）
  const orbs = ELS.map((q) => { const o = new THREE.Group(), rt = new THREE.Euler(0.6, 0, 0.78); const c = box(0.42, 0.42, 0.42, basic(q.c)); c.rotation.copy(rt); c.castShadow = false; o.add(c); const fr = box(0.22, 0.22, 0.22, basic(0xffffff)); fr.rotation.copy(rt); fr.castShadow = false; o.add(fr); o.add(glowSprite(q.c, 1.3)); body.add(o); return o; });
  const pl = new THREE.PointLight(0xff3a2a, 2.5, 8); pl.position.set(0, 2.7, 1.8); body.add(pl);
  lt.scale.y = lb.scale.y = 0.02; // ふだんは開いて目が見える（まばたきの時だけ閉じる）
  const E = { g, body, head, iris, pupil, irisM, ringM, lt, lb, arms, tents, orbs, pl, h: 3.8, col: 0, blink: 0 };
  E.setCol = (i) => { E.col = i; const c = ELS[i].c; irisM.color.setHex(c); ringM.color.setHex(new THREE.Color(c).multiplyScalar(0.62).getHex()); pl.color.setHex(c); };
  E.setCol(0);
  return E;
}

// 深淵のファラオ（100 階の大ボス・いちばん強い）：黄金の仮面と大きな頭巾（ネメス）・高い冠と太陽の輪・背中に浮かぶ金の輪と翼の飾り・光る目・
//   手に杖（先に呪いの玉）・もう片手に呪いの光・まわりを回る砂と呪いの粒。正面は +z。箱を重ねて段と縁で立体に（めり込まないよう前後をずらす）
function makePharaoh() {
  const g = new THREE.Group(), body = new THREE.Group(); g.add(body);
  const gd = lam(0xe8b830), gd2 = lam(0xb07e18), gd3 = lam(0xffd860), nv = lam(0x1c2a5a), nv2 = lam(0x2a3c78), bl = lam(0x2a6ad8), rd = lam(0xb02a2a), dk = lam(0x1a1208), sk = lam(0x6a4a2a), wrap = lam(0xd8ccae), wrap2 = lam(0xbcae8c);
  const curse = 0xc04aff, eyeM = basic(0xff3a6a), cM = basic(curse);
  const nc = (m) => { m.castShadow = false; return m; };
  // すそ：3 段に広がる濃い衣（金の縁）。前に金と青のすじの前垂れ（段ごとに前へ出す）
  for (const [y, h, w, d, m] of [[0.28, 0.56, 1.5, 1.14, nv], [0.82, 0.52, 1.3, 1.0, nv2], [1.3, 0.46, 1.12, 0.86, nv]]) {
    body.add(box(w, h, d, m, 0, y, 0)); body.add(box(w + 0.04, 0.07, d + 0.04, gd, 0, y - h / 2 + 0.04, 0));
    for (let i = -1; i <= 1; i++) body.add(box(0.12, h - 0.1, 0.03, i ? bl : gd, i * 0.13, y, d / 2 + 0.015));
  }
  body.add(box(1.16, 0.16, 0.9, gd, 0, 1.56, 0)); body.add(nc(box(0.16, 0.12, 0.04, rd, 0, 1.56, 0.46))); // 帯と赤い宝石
  // 胴：包帯の体（横の段）と、胸の大きな首飾り（金・青・赤の段が外へ広がる）
  body.add(box(0.86, 0.72, 0.58, wrap, 0, 1.98, 0)); for (const y of [1.76, 1.92, 2.08]) body.add(box(0.88, 0.04, 0.6, wrap2, 0, y, 0));
  for (const [y, w, d, m] of [[2.36, 1.24, 0.82, gd], [2.27, 1.16, 0.78, bl], [2.18, 1.06, 0.74, gd], [2.1, 0.96, 0.7, rd], [2.03, 0.88, 0.66, gd2]]) body.add(box(w, 0.08, d, m, 0, y, 0));
  body.add(nc(box(0.18, 0.18, 0.05, basic(0x4ad8ff), 0, 2.16, 0.36))); // 首飾りのまん中の宝石
  // 肩：金の大きな肩当て（2 段）
  for (const s of [-1, 1]) { body.add(box(0.46, 0.22, 0.62, gd, s * 0.66, 2.36, 0)); body.add(box(0.36, 0.1, 0.5, gd2, s * 0.68, 2.5, 0)); }
  // 頭：黄金の仮面（眉・鼻・光る目・黒い縁取り・あごの長いひげ）。頭巾は金と青のすじ、肩の前に垂れる。額にコブラ
  const head = new THREE.Group(); head.position.set(0, 2.84, 0.02); body.add(head);
  head.add(box(0.5, 0.56, 0.46, gd)); head.add(box(0.46, 0.06, 0.05, gd2, 0, 0.13, 0.24)); head.add(box(0.07, 0.15, 0.07, gd3, 0, -0.02, 0.255));
  head.add(box(0.15, 0.03, 0.03, dk, 0, -0.15, 0.24)); head.add(box(0.22, 0.05, 0.04, gd2, 0, -0.22, 0.235));
  const eyes = [];
  for (const s of [-1, 1]) {
    head.add(box(0.17, 0.07, 0.02, dk, s * 0.11, 0.045, 0.235)); head.add(box(0.06, 0.025, 0.02, dk, s * 0.2, 0.02, 0.235)); // 黒い縁取り（外へのびる）
    const e = nc(box(0.1, 0.04, 0.02, eyeM, s * 0.11, 0.045, 0.247)); head.add(e); eyes.push(e);
    head.add(nc(glowSprite(0xff3a6a, 0.32))); head.children[head.children.length - 1].position.set(s * 0.11, 0.045, 0.3);
  }
  const beard = new THREE.Group(); beard.position.set(0, -0.28, 0.3); beard.rotation.x = -0.45; head.add(beard); // あごから前へ少し出す（首飾りに入らない）
  for (let i = 0; i < 5; i++) beard.add(box(0.1 - i * 0.006, 0.07, 0.1, i % 2 ? bl : gd, 0, -0.04 - i * 0.07, 0));
  const stripe = (w, h, d, x, y, z, n, vert) => { for (let i = 0; i < n; i++) { const k = (i + 0.5) / n - 0.5; head.add(vert ? box(w / n, h, d, i % 2 ? bl : gd, x + k * w, y, z) : box(w, h / n, d, i % 2 ? bl : gd, x, y + k * h, z)); } };
  stripe(0.62, 0.22, 0.56, 0, 0.36, -0.02, 6, true); // 頭巾の上
  for (const s of [-1, 1]) { stripe(0.12, 0.62, 0.44, s * 0.33, -0.08, -0.04, 7, false); stripe(0.14, 0.6, 0.08, s * 0.36, -0.45, 0.44, 6, false); } // 横と、肩の前に垂れる所（首飾りより前・顔の外）
  head.add(box(0.56, 0.5, 0.22, gd2, 0, -0.18, -0.32)); // うしろの垂れ
  head.add(box(0.06, 0.16, 0.06, gd, 0, 0.42, 0.3)); head.add(box(0.12, 0.07, 0.08, gd, 0, 0.52, 0.31)); head.add(nc(box(0.03, 0.02, 0.02, basic(0xff3a3a), 0, 0.53, 0.355))); // コブラ
  // 高い冠（上ほど細い）と両わきの羽根、てっぺんの宝玉
  const crown = new THREE.Group(); crown.position.set(0, 0.48, -0.06); head.add(crown);
  for (const [y, w, m] of [[0.08, 0.38, gd], [0.28, 0.32, wrap], [0.46, 0.26, gd], [0.62, 0.2, wrap], [0.76, 0.14, gd]]) crown.add(box(w, 0.2, w, m, 0, y, 0));
  crown.add(nc(box(0.12, 0.12, 0.12, cM, 0, 0.92, 0))); crown.add(nc(glowSprite(curse, 0.7))); crown.children[crown.children.length - 1].position.set(0, 0.92, 0);
  for (const s of [-1, 1]) { const f = box(0.08, 0.8, 0.2, gd3, s * 0.27, 0.42, 0); f.rotation.z = -s * 0.12; crown.add(f); const f2 = box(0.085, 0.7, 0.06, bl, s * 0.27, 0.4, 0); f2.rotation.z = -s * 0.12; crown.add(f2); }
  // 腕：金の腕輪。右手（見て左）に長い杖、左手に呪いの光
  const arms = []; let orbHand = null, staffOrb = null;
  for (const s of [-1, 1]) {
    const a = new THREE.Group(); a.position.set(s * 0.68, 2.28, 0); body.add(a);
    a.add(box(0.24, 0.5, 0.24, wrap, 0, -0.27, 0)); a.add(box(0.29, 0.3, 0.29, gd, 0, -0.62, 0)); a.add(box(0.3, 0.05, 0.3, bl, 0, -0.62, 0)); a.add(box(0.2, 0.18, 0.2, sk, 0, -0.86, 0));
    if (s < 0) { // 杖：長い柄（金と青の帯）・曲がった頭・呪いの玉
      const st = new THREE.Group(); st.position.set(-0.14, -0.86, 0.16); a.add(st); // 衣のすそより外
      st.add(box(0.08, 3.1, 0.08, gd, 0, 0.35, 0)); for (const y of [-0.9, -0.3, 0.9, 1.5]) st.add(box(0.11, 0.06, 0.11, bl, 0, y, 0));
      const hd = box(0.1, 0.1, 0.36, gd, 0, 1.92, 0.1); hd.rotation.x = -0.5; st.add(hd); st.add(box(0.14, 0.14, 0.14, gd2, 0, 1.86, 0));
      staffOrb = new THREE.Group(); staffOrb.position.set(0, 2.2, 0.06); st.add(staffOrb); staffOrb.add(nc(box(0.16, 0.16, 0.16, cM))); staffOrb.add(nc(glowSprite(curse, 0.9)));
      st.add(box(0.14, 0.1, 0.14, gd2, 0, -1.2, 0));
    } else { a.rotation.x = -0.55; orbHand = new THREE.Group(); orbHand.position.set(0, -1.02, 0.08); a.add(orbHand); orbHand.add(nc(box(0.12, 0.12, 0.12, basic(0xffffff)))); orbHand.add(nc(glowSprite(curse, 0.8))); }
    arms.push(a);
  }
  // 背中：浮かぶ金の輪（外は金の粒、内は呪いの色）と、翼の形の飾り（金・青・赤の羽根が段に）
  const ring = new THREE.Group(); ring.position.set(0, 2.6, -0.78); body.add(ring);
  for (let i = 0; i < 28; i++) { const a = i / 28 * Math.PI * 2, m = box(0.28, 0.1, 0.08, i % 2 ? gd : gd3, Math.cos(a) * 1.35, Math.sin(a) * 1.35, 0); m.rotation.z = a + Math.PI / 2; ring.add(nc(m)); }
  const ring2 = new THREE.Group(); ring.add(ring2);
  for (let i = 0; i < 12; i++) { const a = i / 12 * Math.PI * 2, m = box(0.12, 0.12, 0.05, cM, Math.cos(a) * 1.1, Math.sin(a) * 1.1, 0.02); m.rotation.z = a; ring2.add(nc(m)); }
  const wings = [];
  for (const s of [-1, 1]) {
    const w = new THREE.Group(); w.position.set(s * 0.42, 2.34, -0.5); w.rotation.z = s * 0.28; body.add(w); wings.push(w);
    w.add(box(1.5, 0.14, 0.08, gd, s * 0.8, 0, 0));
    for (const [row, m, L0] of [[0, bl, 0.5], [1, rd, 0.38], [2, gd, 0.28]]) for (let i = 0; i < 7; i++) {
      const L = L0 + i * 0.09 + (2 - row) * 0.05; w.add(box(0.2, L, 0.05, i % 2 && row === 2 ? gd3 : m, s * (0.2 + i * 0.21), -0.07 - L / 2 - row * 0.02, -0.03 - row * 0.03));
    }
  }
  // まわり：砂の粒と呪いの光
  const sand = [], curses = [];
  for (let i = 0; i < 18; i++) { const m = box(0.07, 0.07, 0.07, i % 3 ? lam(0xe0c080) : lam(0xc8a060)); m.castShadow = false; body.add(m); sand.push({ m, r: 1.2 + (i % 4) * 0.22, y: 0.3 + (i % 6) * 0.35, sp: 0.6 + (i % 5) * 0.12, a0: i * 1.7 }); }
  for (let i = 0; i < 6; i++) { const s = glowSprite(curse, 0.45); body.add(s); curses.push({ m: s, a0: i / 6 * Math.PI * 2 }); }
  const pl = new THREE.PointLight(curse, 2.4, 7); pl.position.set(0, 2.8, 1.4); body.add(pl);
  return { g, body, head, arms, eyes, ring, ring2, wings, sand, curses, staffOrb, orbHand, crown, h: 4 };
}

// 正面を +z にそろえて包む（battle_mobs と天使は -x が正面）
// 修行のかかし：木の柱と横木・麻袋の頭（ぬい目の顔）・わら・胸の的
function makeKakashi() {
  const g = new THREE.Group(), body = new THREE.Group(); g.add(body);
  const wood = lam(0x8a5a32), wood2 = lam(0x6e4626), sack = lam(0xcaa874), sack2 = lam(0xb08e5c), straw = lam(0xe8c860), straw2 = lam(0xd0a840), ink = lam(0x3a2a1a), red = lam(0xd84a3a), white = lam(0xf4ecd8);
  body.add(box(0.16, 1.9, 0.16, wood, 0, 0.95, 0)); // 柱
  body.add(box(0.3, 0.08, 0.3, wood2, 0, 0.04, 0)); // 根元
  body.add(box(1.5, 0.13, 0.13, wood, 0, 1.38, 0)); // 横木（腕）
  for (const s of [-1, 1]) { // 腕の先のわら
    for (let i = 0; i < 4; i++) body.add(box(0.06, 0.26, 0.06, i % 2 ? straw : straw2, s * (0.76 + (i % 2) * 0.03), 1.24 - (i >> 1) * 0.04, -0.05 + i * 0.035));
  }
  const torso = new THREE.Group(); torso.position.y = 1.08; body.add(torso);
  torso.add(box(0.62, 0.72, 0.34, sack2, 0, 0, 0)); // 胴の麻袋
  torso.add(box(0.66, 0.08, 0.38, wood2, 0, -0.2, 0)); // 帯の縄
  // 胸の的（赤白の輪。少し前へ出して立体に）
  torso.add(box(0.42, 0.42, 0.04, white, 0, 0.08, 0.19)); torso.add(box(0.3, 0.3, 0.05, red, 0, 0.08, 0.2)); torso.add(box(0.18, 0.18, 0.06, white, 0, 0.08, 0.21)); torso.add(box(0.08, 0.08, 0.07, red, 0, 0.08, 0.22));
  for (let i = 0; i < 5; i++) torso.add(box(0.07, 0.24, 0.07, i % 2 ? straw : straw2, -0.24 + i * 0.12, -0.46, 0.02)); // すそのわら
  const head = new THREE.Group(); head.position.y = 1.72; body.add(head);
  head.add(box(0.46, 0.44, 0.42, sack, 0, 0, 0));
  head.add(box(0.5, 0.06, 0.46, sack2, 0, -0.2, 0)); // しばった口
  head.add(box(0.08, 0.08, 0.02, ink, -0.1, 0.06, 0.22)); head.add(box(0.08, 0.08, 0.02, ink, 0.1, 0.06, 0.22)); // 目（ぬい目）
  for (let i = 0; i < 4; i++) head.add(box(0.05, 0.03, 0.02, ink, -0.09 + i * 0.06, -0.08, 0.22)); // 口のぬい目
  for (let i = 0; i < 6; i++) head.add(box(0.06, 0.2, 0.06, i % 2 ? straw : straw2, -0.18 + i * 0.07, 0.3, -0.04 + (i % 3) * 0.05)); // 頭のわら
  g.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  return { g, body, head };
}
export function makeBoss(kind) {
  const outer = new THREE.Group(), inner = new THREE.Group(); outer.add(inner);
  let anim;
  if (kind === 'angel' || kind === 'angelet') {
    const m = angelBoss(); m.g.position.set(0, 0, 0); m.g.rotation.set(0, 0, 0); m.g.scale.setScalar(1); inner.add(m.g); inner.rotation.y = Math.PI / 2;
    anim = (t, atk) => {
      m.body.position.y = 0.15 + Math.sin(t * 1.6) * 0.08; // 少し浮いて上下する
      (m.crys || []).forEach((c, i) => { const a = t * 1.2 + (i / 4) * Math.PI * 2; c.position.set(Math.cos(a) * 1.3, 2.6 + Math.sin(t * 2 + i) * 0.15, Math.sin(a) * 1.3); c.rotation.y = t * 2; });
      (m.wingsA || []).forEach((w) => { w.wf.rotation.x = w.s * (Math.sin(t * 2 + w.k) * 0.12); });
      (m.hems || []).forEach((h, i) => { h.rotation.z = Math.sin(t * 2.4 + i) * 0.08; });
      inner.position.x = 0; inner.position.z = atk == null ? 0 : Math.sin(Math.min(1, atk) * Math.PI) * 0.5;
    };
  } else if (kind === 'kakashi') {
    const K = makeKakashi(); inner.add(K.g);
    anim = (t, atk) => { // 風で少しゆれる。はね返す時は前へしなる
      const a = atk == null ? 0 : Math.sin(Math.min(1, atk) * Math.PI);
      K.body.rotation.z = Math.sin(t * 1.7) * 0.04; K.body.rotation.x = a * 0.35; K.head.rotation.z = Math.sin(t * 2.3 + 1) * 0.06;
    };
  } else if (kind === 'pharaoh') {
    const P = makePharaoh(); inner.add(P.g);
    anim = (t, atk) => {
      const a = atk == null ? 0 : Math.sin(Math.min(1, atk) * Math.PI);
      P.body.position.y = 0.06 + Math.sin(t * 1.3) * 0.05; P.body.rotation.x = a * 0.12;
      P.ring.rotation.z = t * 0.35; P.ring2.rotation.z = -t * 0.9;
      P.wings.forEach((w, i) => { w.rotation.z = (i ? 1 : -1) * (0.28 + Math.sin(t * 1.6) * 0.05); });
      P.arms[0].rotation.x = -a * 0.9; P.arms[1].rotation.x = -0.55 - Math.sin(t * 2) * 0.05;
      const pu = 1 + Math.sin(t * 3) * 0.12; P.staffOrb.scale.setScalar(pu); P.orbHand.scale.setScalar(pu + a * 0.4);
      P.sand.forEach((s) => { const q = s.a0 + t * s.sp; s.m.position.set(Math.cos(q) * s.r, s.y + Math.sin(t * 1.5 + s.a0) * 0.12, Math.sin(q) * s.r); s.m.rotation.set(q, q * 1.3, 0); });
      P.curses.forEach((c, i) => { const q = c.a0 - t * 0.5; c.m.position.set(Math.cos(q) * 1.7, 1.2 + Math.sin(t * 1.1 + i) * 0.6, Math.sin(q) * 1.7); c.m.material.opacity = 0.55 + Math.sin(t * 2.5 + i) * 0.35; });
      P.eyes.forEach((e) => e.material.color.setHex(Math.sin(t * 4) > 0.6 ? 0xff7a9a : 0xff3a6a));
      inner.position.z = a * 0.45;
    };
  } else if (kind === 'eye' || kind === 'eyelet') {
    const E = makeEye(); inner.add(E.g);
    anim = (t, atk) => {
      E.body.position.y = Math.sin(t * 1.4) * 0.12;
      (E.orbs || []).forEach((o, i) => { const a = t * 0.9 + (i / 4) * Math.PI * 2; o.position.set(Math.cos(a) * 2.2, 4.25 + Math.sin(t * 1.7 + i) * 0.15, Math.sin(a) * 2.2); }); // 結晶は目より上を回る（ひとみを隠さない）
      const ci = Math.floor(t / 3) % 4; if (E.col !== ci) E.setCol(ci); // 目の色が 3 秒ごとに変わる
      { const p = t % 4.2, c = p < 0.16 ? Math.sin((p / 0.16) * Math.PI) : 0; E.lt.scale.y = E.lb.scale.y = 0.02 + 0.5 * c; } // 4 秒ごとに 1 回まばたき（上下のまぶたが半分ずつで閉じる）
      inner.position.z = atk == null ? 0 : Math.sin(Math.min(1, atk) * Math.PI) * 0.4;
    };
  } else {
    const m = makeMob(THREE, kind); inner.add(m.g); inner.rotation.y = Math.PI / 2;
    anim = (t, atk) => animMob(m, t, atk == null ? null : Math.max(0, Math.min(1, atk)));
  }
  outer.userData.bossm = { kind, anim };
  anim(0, null);
  return outer;
}
// 戦いの画面での背の高さ（ほかの敵とならぶ大きさ。ボスはこの 2 倍で出る）
export const BOSS_H = { kakashi: 1.9, eyelet: 1.1, angelet: 1.5, bigbat: 1.7, kingslime: 1.9, pharaoh: 3.0, fiend: 2.4, yeti: 2.3, snake: 1.6, eye: 2.4, angel: 2.5 };

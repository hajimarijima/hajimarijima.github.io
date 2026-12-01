// 集会所（11/30 の投票で A「舞台のある集会所＋たき火の東屋」に決まった形）の 3D。町の画面（js/world3d.js の makeSpecial 'hall'）で使う。
//   左：舞台のある集会所「みんなの舞台」（赤い屋根・鐘の塔・前に張り出した木の舞台・赤い幕）
//   右：たき火の東屋「みんなの広場」（石だたみの床・柱と梁・段々の屋根・まん中にたき火と鍋・丸太のベンチ）
//   2 つの間は旗の綱でつなぐ（1 つのまとまり）。どれもボクセル（箱）の作りで、箱どうしは面で接する。
//   向き：ローカルの +z が正面（広場の方）。大きさ：x -9.2〜8.6、z -4.9〜4.0（町割りの集会所の場所。前とうしろの横の道にかからない。大通りは 2 つの間のすき間に入る）
import * as THREE from 'three';

const mats = {};
let winMat = new THREE.MeshLambertMaterial({ color: 0xfff1b8 }); // 窓（町の画面では world3d.js の WINDOW_MAT。夜に光る）
const mat = (c) => mats[c] || (mats[c] = new THREE.MeshLambertMaterial({ color: c }));
const glowMat = (c) => mats['g' + c] || (mats['g' + c] = new THREE.MeshBasicMaterial({ color: c }));
function box(w, h, d, color, x, y, z, parent) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), typeof color === 'object' ? color : mat(color));
  m.position.set(x, y, z); m.castShadow = true; m.receiveShadow = true;
  parent.add(m);
  return m;
}
const shade = (hex, f) => { const c = new THREE.Color(hex); c.multiplyScalar(f); return c.getHex(); };

// 看板の字（1 行。はばに合わせて字を小さくし、折り返さない）
function signMat(text, { bg = '#4a2f1a', fg = '#fbe9c4', w = 768, h = 160 } = {}) {
  if (typeof document === 'undefined') return mat(0x4a2f1a);
  const cv = document.createElement('canvas'); cv.width = w; cv.height = h;
  const g = cv.getContext('2d');
  g.fillStyle = bg; g.fillRect(0, 0, w, h);
  g.strokeStyle = 'rgba(0,0,0,.35)'; g.lineWidth = 10; g.strokeRect(5, 5, w - 10, h - 10);
  g.fillStyle = fg; g.textAlign = 'center'; g.textBaseline = 'middle';
  let s = Math.round(h * 0.62);
  for (; s > 20; s -= 2) { g.font = `bold ${s}px "Hiragino Sans", "Noto Sans JP", "Yu Gothic", sans-serif`; if (g.measureText(text).width <= w * 0.86) break; }
  g.fillText(text, w / 2, h / 2 + 2);
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return new THREE.MeshLambertMaterial({ map: t });
}
// 看板の板：前の面だけ字（ほかの面は木の色）
function board(w, h, d, text, x, y, z, parent, opt) {
  const wood = mat(0x4a2f1a), face = signMat(text, opt);
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), [wood, wood, wood, wood, face, wood]);
  m.position.set(x, y, z); m.castShadow = true; parent.add(m);
  return m;
}

// ---------- 左：舞台のある集会所 ----------
function makeStageHall(g, X) {
  const W = 7, BD = 5, BZ = -2; // 本体のはば・奥行き・まん中（z -4.5〜0.5）
  const F = 0.3, WH = 3.7, top = F + WH; // 土台・壁の高さ（上は 4.0）
  const wall = 0xf1e6cc, timber = 0x6b4628, stone = 0x9a958c, red = 0xb8322c, redD = 0x8e2420, plank = 0xa8784a;
  box(W + 0.2, F, BD + 0.2, stone, X, F / 2, BZ, g); // 土台（石）
  box(W, WH, BD, wall, X, F + WH / 2, BZ, g); // 壁（しっくい）
  // 木組み：四すみの柱と、壁の下・上の横木（壁の面から少し出す）
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) box(0.32, WH, 0.32, timber, X + sx * (W / 2 - 0.12), F + WH / 2, BZ + sz * (BD / 2 - 0.12), g);
  for (const y of [F + 0.12, top - 0.14]) box(W + 0.04, 0.24, 0.08, timber, X, y, BZ + BD / 2 + 0.04, g);
  box(0.08, WH - 0.48, 0.08 + 0.001, timber, X - 1.25, F + WH / 2, BZ + BD / 2 + 0.04, g); box(0.08, WH - 0.48, 0.08 + 0.001, timber, X + 1.25, F + WH / 2, BZ + BD / 2 + 0.04, g);
  // 入口（両開きの戸）・「集会所」の札・窓と緑のよろい戸（正面の左右）
  const fz = BZ + BD / 2; // 正面の壁の面（0.5）
  box(1.9, 2.3, 0.08, 0x5b3a20, X, 0.6 + 1.15, fz + 0.04, g);
  box(0.06, 2.3, 0.1, 0x3e2714, X, 0.6 + 1.15, fz + 0.05, g); // 戸のまん中のすき（線）
  for (const sx of [-0.35, 0.35]) box(0.12, 0.12, 0.06, 0xd6a93a, X + sx, 1.75, fz + 0.11, g); // 取っ手
  board(1.6, 0.42, 0.08, '集会所', X, 3.2, fz + 0.04, g, { bg: '#8e2420', fg: '#fff3dc', w: 512, h: 136 });
  for (const sx of [-1, 1]) {
    const wx = X + sx * 2.35;
    box(0.9, 1.0, 0.06, winMat, wx, 2.1, fz + 0.03, g);
    box(1.06, 0.12, 0.1, timber, wx, 2.66, fz + 0.05, g); box(1.06, 0.12, 0.1, timber, wx, 1.54, fz + 0.05, g);
    for (const s2 of [-1, 1]) box(0.32, 1.0, 0.06, 0x3f7a4a, wx + s2 * 0.61, 2.1, fz + 0.03, g); // よろい戸（窓のわきに接する）
  }
  // 横の窓（左右の壁に 2 つずつ）
  for (const sx of [-1, 1]) for (const z of [BZ - 1.1, BZ + 1.1]) box(0.06, 1.0, 0.8, winMat, X + sx * (W / 2 + 0.03), 2.2, z, g);
  // 舞台（正面に張り出す木の床。z 0.5〜3.3、高さ 0.6。板は 1 枚ずつ色をかえて、すき間なく並べる）
  const SH = 0.6, sz0 = fz, sz1 = 3.3, sd = sz1 - sz0;
  for (let i = 0; i < 7; i++) box(1, SH, sd, shade(plank, i % 2 ? 0.92 : 1.04), X - W / 2 + 0.5 + i, SH / 2, sz0 + sd / 2, g);
  box(W + 0.02, 0.12, 0.06, shade(plank, 0.7), X, SH - 0.06, sz1 + 0.03, g); // 舞台のふち
  // 階段（まん中の前。下の段の上に次の段が載る）
  box(2.2, 0.3, 0.7, 0x8c8478, X, 0.15, sz1 + 0.35, g);
  box(2.2, 0.3, 0.35, 0x9a9286, X, 0.45, sz1 + 0.175, g);
  // 舞台の枠：前の 2 本の柱（舞台の上に立つ）・梁・赤い幕と上の飾り幕・「みんなの舞台」の看板
  const pz = sz1 - 0.2, ph = top - SH; // 柱は舞台の床から梁の上（4.0）まで
  for (const sx of [-1, 1]) box(0.3, ph, 0.3, timber, X + sx * (W / 2 - 0.15), SH + ph / 2, pz, g);
  box(W, 0.4, 0.3, timber, X, top - 0.2, pz, g); // 梁（柱の上の端にそろえる）
  board(3.6, 0.5, 0.06, 'みんなの舞台', X, top - 0.2, pz + 0.18, g, { w: 768, h: 108 });
  box(W - 0.6, 0.5, 0.1, red, X, top - 0.4 - 0.25, pz - 0.2, g); // 飾り幕（梁の下）
  for (let i = 0; i < 6; i++) box(0.1, 0.12, 0.1, 0xd6a93a, X - (W - 0.6) / 2 + 0.55 + i * ((W - 1.7) / 5), top - 0.4 - 0.5 - 0.06, pz - 0.2, g); // 金のふさ（幕の下に下がる）
  for (const sx of [-1, 1]) { // 左右の赤い幕（柱の内側に接して、床から飾り幕まで）
    const cw = 1.1, cx = X + sx * (W / 2 - 0.3 - cw / 2), ch = top - 0.4 - SH;
    box(cw, ch, 0.12, red, cx, SH + ch / 2, pz - 0.2, g);
    for (let k = 0; k < 3; k++) box(0.05, ch, 0.13, redD, cx - cw / 2 + 0.2 + k * 0.35, SH + ch / 2, pz - 0.2, g); // ひだ
    box(0.14, 0.14, 0.16, 0xd6a93a, cx - sx * 0.25, SH + 1.2, pz - 0.2, g); // 幕のたばね
  }
  // 足もとの明かり（舞台の前のふちの上）
  const lights = [];
  for (let i = 0; i < 5; i++) { const x = X - 2.6 + i * 1.3; if (Math.abs(x - X) < 1.2) continue; box(0.2, 0.16, 0.16, glowMat(0xffe7a0), x, SH + 0.08, sz1 - 0.12, g); }
  lights.push({ x: X, y: SH + 1.2, z: sz1 - 0.6 });
  // 屋根：赤い段々（棟は x の向き。正面へ張り出して舞台をおおう。下の段の上に次の段が載る）
  const RD = 8.4, RZ = -0.7, n = 6, rh = 0.3;
  for (let k = 0; k < n; k++) {
    const d = RD * (1 - k / (n + 0.6)), y = top + rh / 2 + k * rh;
    box(W + 0.6, rh, d, shade(red, k % 2 ? 0.9 : 1), X, y, RZ, g);
    box(W + 0.6 + 0.001, 0.06, 0.06, shade(redD, 0.9), X, y - rh / 2 + 0.03, RZ + d / 2 - 0.03, g); // のき先の影の線
  }
  // 屋根の横（三角）の面：しっくいの壁で段をふさぐ（壁の上から屋根の内側まで）
  for (let k = 0; k < n - 1; k++) { const d = RD * (1 - (k + 1) / (n + 0.6)) - 0.2; for (const sx of [-1, 1]) box(0.1, rh, d, shade(wall, 0.95), X + sx * (W / 2 + 0.25), top + rh * (k + 1) + rh / 2, RZ, g); }
  // 鐘の塔（棟の上）：台・4 本の柱・小さい屋根・金の鐘
  const ty = top + n * rh, tz = RZ;
  box(1.2, 0.7, 1.2, 0xf6f0e2, X, ty + 0.35, tz, g);
  for (const sx of [-1, 1]) for (const s2 of [-1, 1]) box(0.16, 0.9, 0.16, timber, X + sx * 0.5, ty + 0.7 + 0.45, tz + s2 * 0.5, g);
  box(1.5, 0.22, 1.5, red, X, ty + 1.6 + 0.11, tz, g); box(1.0, 0.22, 1.0, redD, X, ty + 1.82 + 0.11, tz, g); box(0.4, 0.22, 0.4, redD, X, ty + 2.04 + 0.11, tz, g);
  box(0.08, 0.2, 0.08, 0x3e2714, X, ty + 1.6 - 0.1, tz, g); // 鐘をつる棒（屋根の下に接する）
  box(0.42, 0.42, 0.42, 0xd6a93a, X, ty + 1.4 - 0.21, tz, g); box(0.52, 0.1, 0.52, 0xb8892a, X, ty + 1.4 - 0.42 - 0.05, tz, g); // 鐘
  return { lights, flagFrom: { x: X + W / 2 - 0.15, y: top - 0.4, z: pz } };
}

// ---------- 右：たき火の東屋 ----------
function makeGazebo(g, X) {
  const S = 6.2, Z = -0.4, FH = 0.4; // 床のはば（正方形）・まん中・床の高さ
  const post = 0x6b4628, beam = 0x5a3a20, roof = 0x2f5560, stoneA = 0x9c9488, stoneB = 0x8d867b, log = 0x8a5a33, logEnd = 0xc89b62;
  // 石だたみの床（6×6 枚。すき間なく並べる）
  const n = 6, t = S / n;
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) box(t, FH, t, (i + j) % 2 ? stoneA : stoneB, X - S / 2 + t / 2 + i * t, FH / 2, Z - S / 2 + t / 2 + j * t, g);
  box(2.4, 0.2, 0.5, 0x8c8478, X, 0.1, Z + S / 2 + 0.25, g); // 正面の段（床の前の面に接する）
  // 柱（四すみと、各辺のまん中。正面のまん中は入口なのでなし）・梁・段々の屋根
  const PH = 3.2, py = FH + PH / 2, e = S / 2 - 0.15;
  const posts = [[-e, -e], [e, -e], [-e, e], [e, e], [0, -e], [-e, 0], [e, 0]];
  for (const [px, pz] of posts) box(0.3, PH, 0.3, post, X + px, py, Z + pz, g);
  const by = FH + PH + 0.15;
  box(S, 0.3, 0.3, beam, X, by, Z - e, g); box(S, 0.3, 0.3, beam, X, by, Z + e, g);
  box(0.3, 0.3, S - 0.6, beam, X - e, by, Z, g); box(0.3, 0.3, S - 0.6, beam, X + e, by, Z, g);
  // 方づえ（柱と梁をつなぐ短い斜めの木。両はしが柱と梁にふれる）
  for (const [px, pz, rx, rz] of [[-e, e, 1, 0], [e, e, -1, 0]]) { const m = box(0.14, 0.9, 0.14, beam, X + px + rx * 0.32, by - 0.15 - 0.32, Z + pz + rz * 0.32, g); m.rotation.z = rx * Math.PI / 4; }
  const ry = by + 0.15, rh = 0.32;
  for (let k = 0; k < 5; k++) { const s = (S + 1.0) * (1 - k / 5.6); box(s, rh, s, shade(roof, 1 - k * 0.04), X, ry + rh / 2 + k * rh, Z, g); }
  // 屋根の上の小屋根（越屋根）：4 本の短い柱の上に小さな屋根
  const cy = ry + 5 * rh;
  for (const sx of [-1, 1]) for (const s2 of [-1, 1]) box(0.14, 0.5, 0.14, post, X + sx * 0.55, cy + 0.25, Z + s2 * 0.55, g);
  box(1.8, 0.24, 1.8, shade(roof, 1.1), X, cy + 0.5 + 0.12, Z, g); box(1.1, 0.24, 1.1, shade(roof, 0.9), X, cy + 0.74 + 0.12, Z, g);
  // 看板「みんなの広場」（正面の梁の下に接して下がる）
  board(3.0, 0.55, 0.08, 'みんなの広場', X, by - 0.15 - 0.275, Z + e + 0.12, g, { bg: '#2c3e46', fg: '#f3ead2', w: 768, h: 140 });
  // ランタン（正面の右の柱の近く、梁の下につるす）
  box(0.06, 0.25, 0.06, 0x2c2c2c, X + e - 0.6, by - 0.15 - 0.125, Z + e, g);
  box(0.3, 0.38, 0.3, glowMat(0xffe7a0), X + e - 0.6, by - 0.15 - 0.25 - 0.19, Z + e, g);
  box(0.36, 0.06, 0.36, 0x2c2c2c, X + e - 0.6, by - 0.15 - 0.25 - 0.03, Z + e, g);
  // たき火（石の輪・組んだ薪・炎）と、三本足でつるした鍋
  const fy = FH, R = 0.78;
  for (let i = 0; i < 10; i++) { const a = (i / 10) * Math.PI * 2; const m = box(0.36, 0.26, 0.36, shade(0x8a8378, 0.9 + (i % 3) * 0.06), X + Math.cos(a) * R, fy + 0.13, Z + Math.sin(a) * R, g); m.rotation.y = -a; }
  for (const a of [0.3, 1.9]) { const m = box(1.1, 0.16, 0.16, log, X, fy + 0.08, Z, g); m.rotation.y = a; }
  box(0.5, 0.28, 0.5, glowMat(0xff8a2a), X, fy + 0.16 + 0.14, Z, g);
  box(0.3, 0.3, 0.3, glowMat(0xffd25a), X, fy + 0.3 + 0.15, Z, g);
  box(0.14, 0.2, 0.14, glowMat(0xfff0b0), X, fy + 0.6 + 0.1, Z, g);
  const tp = { x: X, y: fy + 2.0, z: Z };
  for (let i = 0; i < 3; i++) { // 三本足（床から上で 1 点に集まる）
    const a = (i / 3) * Math.PI * 2 + 0.5, bx = X + Math.cos(a) * 1.1, bz = Z + Math.sin(a) * 1.1;
    const v = new THREE.Vector3(tp.x - bx, tp.y - fy, tp.z - bz), L = v.length();
    const m = box(0.09, L, 0.09, 0x4a3220, (bx + tp.x) / 2, (fy + tp.y) / 2, (bz + tp.z) / 2, g);
    m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), v.normalize());
  }
  box(0.04, 0.5, 0.04, 0x2c2c2c, X, tp.y - 0.25, Z, g); // くさり
  box(0.5, 0.36, 0.5, 0x2e2e30, X, tp.y - 0.5 - 0.18, Z, g); box(0.56, 0.06, 0.56, 0x3c3c40, X, tp.y - 0.5 - 0.03, Z, g); // 鍋（くさりの下）
  // 丸太のベンチ（うしろ・左・右。正面は入口側をあける）。2 つの台の上に丸太を載せる
  const bench = (cx, cz, along) => {
    const L = 2.0, lh = 0.34, sy = fy + 0.18;
    for (const s of [-0.65, 0.65]) box(0.3, 0.36, 0.3, shade(log, 0.85), cx + (along ? s : 0), fy + 0.18, cz + (along ? 0 : s), g);
    box(along ? L : lh, lh, along ? lh : L, log, cx, sy + 0.18 + lh / 2, cz, g);
    for (const s of [-1, 1]) box(along ? 0.02 : lh - 0.04, lh - 0.04, along ? lh - 0.04 : 0.02, logEnd, cx + (along ? s * (L / 2 + 0.01) : 0), sy + 0.18 + lh / 2, cz + (along ? 0 : s * (L / 2 + 0.01)), g); // 切り口
  };
  bench(X, Z - 1.9, true); bench(X - 1.9, Z, false); bench(X + 1.9, Z, false);
  // たる（うしろの 2 すみ）
  for (const sx of [-1, 1]) { const bx = X + sx * (e - 0.55), bz = Z - e + 0.55; box(0.6, 0.8, 0.6, 0x8a5a33, bx, fy + 0.4, bz, g); for (const y of [0.18, 0.62]) box(0.62, 0.08, 0.62, 0x3c3c40, bx, fy + y, bz, g); }
  return { lights: [{ x: X, y: fy + 1.0, z: Z }, { x: X + e - 0.6, y: by - 0.6, z: Z + e }], flagTo: { x: X - e, y: by - 0.15, z: Z + e } };
}

// 2 つの間の旗の綱（綱のはしは、舞台の柱と東屋の柱にふれる。旗は綱の下に下がる）
function flags(g, a, b) {
  const cols = [0xe0b030, 0x3a7fc0, 0xc8323c, 0x4a9a4a];
  const v = new THREE.Vector3(b.x - a.x, b.y - a.y, b.z - a.z), L = v.length();
  const cord = box(L, 0.04, 0.04, 0x3a2a1a, (a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2, g);
  cord.quaternion.setFromUnitVectors(new THREE.Vector3(1, 0, 0), v.clone().normalize());
  const n = Math.max(3, Math.floor(L / 0.55));
  for (let i = 1; i < n; i++) {
    const k = i / n, x = a.x + (b.x - a.x) * k, y = a.y + (b.y - a.y) * k - 0.02, z = a.z + (b.z - a.z) * k;
    const f = box(0.26, 0.26, 0.03, cols[i % cols.length], x, y - 0.19, z, g);
    f.rotation.y = -Math.atan2(b.z - a.z, b.x - a.x); f.rotateZ(Math.PI / 4);
  }
}

export const HALL_SIZE = { x0: -9.2, x1: 8.6, z0: -4.9, z1: 4.0 };
export function makeHall({ windowMat = null } = {}) {
  if (windowMat) winMat = windowMat;
  const g = new THREE.Group();
  const A = makeStageHall(g, -5.4), B = makeGazebo(g, 5.0);
  flags(g, A.flagFrom, B.flagTo);
  // 押せる当たり箱（見えない・影なし）：舞台の建物（屋根まで）と東屋（柱の間もふくむ）。町の画面で押すと集会所の画面
  const HIT = new THREE.MeshBasicMaterial({ visible: false }); // 町のチェストの当たり箱と同じ（描かないが、光線は当たる）
  for (const [w, h, d, x, z] of [[7.6, 6.2, 8.4, -5.4, -0.7], [7.2, 5.8, 7.2, 5.0, -0.4]]) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), HIT); m.position.set(x, h / 2, z); m.userData.hit = true; g.add(m);
  }
  g.userData.lights = [...A.lights, ...B.lights];
  return g;
}

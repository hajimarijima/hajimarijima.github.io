// 島の新しい建物（ためし・管理者だけ。js/townevents.js が置く）：警察署・映画館・犬ねこカフェ・八百屋・はにわの銅像。
//   bldg-models ブランチの js/bldg_new.js の写し（前の説明は下のまま）。
// 新しい建物の模型 6 つ（テスト用。まだ島・村には置かない）。見るだけのページは bldg_test.html。
//   警察署 makePolice・パン屋 makeBakery・八百屋 makeGreengrocer・犬猫カフェ makePetCafe・はにわの銅像 makeHaniwa・劇場（映画館）makeTheater
//   はにわの銅像の 5 案 makeHaniwaA〜E（HANIWA5）・新しい 5 案 makeHaniwaF〜J（HANIWA5B）・ボクセルの 5 体 makeHaniwaK〜O（HANIWA5C）
// 単位は動画の単位（村人の背 3.8）。js/play/village.js の店の模型・world3d.js の丸太小屋と同じ組み方：
//   石の土台・角の柱・上の梁・厚い屋根板 2 枚＋破風板＋棟木・出っぱった窓枠と窓台・立体の看板（字は 1 行、はみ出す時は小さく）。
// どの関数も THREE.Group を返す。原点は建物の真下の地面のまん中、正面は +z。
import * as THREE from 'three';

const FONT = '"BIZ UDPGothic", "Yu Gothic", "Meiryo", sans-serif';
const MC = {};
const M = (hex) => (MC[hex] ||= new THREE.MeshLambertMaterial({ color: hex }));
const GC = {};
const MG = (hex, k = 0.8) => (GC[hex + '|' + k] ||= new THREE.MeshLambertMaterial({ color: hex, emissive: hex, emissiveIntensity: k }));
const GLASS = new THREE.MeshLambertMaterial({ color: 0xa8d4e8, transparent: true, opacity: 0.28 });
const GLASS_C = 0x8fc4dc;
const sh = (hex, k) => new THREE.Color(hex).multiplyScalar(k).getHex();
const rng = (s) => { let a = 0; for (const c of String(s)) a = (Math.imul(a, 31) + c.charCodeAt(0)) | 0; return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };

// ---------- 小さな道具 ----------
function add(par, geo, m) { const o = new THREE.Mesh(geo, typeof m === 'number' ? M(m) : m); o.castShadow = o.receiveShadow = true; par.add(o); return o; }
function B(par, w, h, d, m, x, y, z, rx = 0, ry = 0, rz = 0) { const o = add(par, new THREE.BoxGeometry(w, h, d), m); o.position.set(x, y, z); o.rotation.set(rx, ry, rz); return o; }
function V(par, x0, x1, y0, y1, z0, z1, m) { return B(par, Math.abs(x1 - x0), Math.abs(y1 - y0), Math.abs(z1 - z0), m, (x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2); }
function C(par, r0, r1, h, m, x, y, z, seg = 16) { const o = add(par, new THREE.CylinderGeometry(r0, r1, h, seg), m); o.position.set(x, y, z); return o; } // y はまん中
function S(par, r, m, x, y, z, sx = 1, sy = 1, sz = 1, seg = 14) { const o = add(par, new THREE.SphereGeometry(r, seg, Math.max(6, Math.round(seg * 0.7))), m); o.position.set(x, y, z); o.scale.set(sx, sy, sz); return o; }
function grp(par, x = 0, y = 0, z = 0, ry = 0) { const g = new THREE.Group(); g.position.set(x, y, z); g.rotation.y = ry; par.add(g); return g; }
const UP = new THREE.Vector3(0, 1, 0);
function rod(par, a, b, r, m, seg = 8) { // a から b への丸い棒
  const A = new THREE.Vector3(...a), Bv = new THREE.Vector3(...b), L = A.distanceTo(Bv);
  const o = add(par, new THREE.CylinderGeometry(r, r, L, seg), m);
  o.position.copy(A).add(Bv).multiplyScalar(0.5); o.quaternion.setFromUnitVectors(UP, Bv.clone().sub(A).normalize()); return o;
}
// 正面（+z）を向いた円板。z0 から厚み t
function disc(par, r, t, m, x, y, z0, seg = 24) { const o = C(par, r, r, t, m, x, y, z0 + t / 2, seg); o.rotation.x = Math.PI / 2; return o; }

// ---------- 看板（厚い板＋出っぱった縁＋浮かせた字。字は 1 行：はみ出す時は字を小さくする） ----------
const texCache = {};
export const SIGNS = [];
function textTex(text, w, h, k = 0.8) {
  const key = text + '|' + (w / h).toFixed(2) + '|' + k;
  if (texCache[key]) return texCache[key];
  const cv = document.createElement('canvas'); cv.width = 1024; cv.height = Math.max(64, Math.round(1024 * h / w));
  const g = cv.getContext('2d'), cw = cv.width, ch = cv.height;
  let fs = Math.round(ch * k); g.font = `900 ${fs}px ${FONT}`;
  while (fs > 10 && g.measureText(text).width > cw * 0.9) { fs -= 2; g.font = `900 ${fs}px ${FONT}`; }
  g.fillStyle = '#fff'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(text, cw / 2, ch / 2 + fs * 0.05);
  const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8;
  return (texCache[key] = { tex, fs, ratio: fs / ch });
}
function sign(par, text, w, h, o, x, y, z, ry = 0) {
  const G = grp(par, x, y, z, ry);
  const D = o.depth ?? 0.24, FW = o.fw ?? 0.13;
  V(G, -w / 2, w / 2, -h / 2, h / 2, 0, D, o.bg);
  V(G, -w / 2 - 0.04, w / 2 + 0.04, h / 2 - FW, h / 2 + 0.04, D - 0.02, D + 0.1, o.frame); V(G, -w / 2 - 0.04, w / 2 + 0.04, -h / 2 - 0.04, -h / 2 + FW, D - 0.02, D + 0.1, o.frame);
  V(G, -w / 2 - 0.04, -w / 2 + FW, -h / 2 + FW, h / 2 - FW, D - 0.02, D + 0.1, o.frame); V(G, w / 2 - FW, w / 2 + 0.04, -h / 2 + FW, h / 2 - FW, D - 0.02, D + 0.1, o.frame);
  const iw = w - 2 * FW - 0.08, ih = h - 2 * FW - 0.04, { tex, ratio } = textTex(text, iw, ih, o.k);
  [[0.03, o.side ?? 0x222222, 0], [0.06, o.side ?? 0x222222, 0], [0.09, o.fg, o.glow ? 0.7 : 0]].forEach(([dz, col, ei], i) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(iw, ih), new THREE.MeshLambertMaterial({ map: tex, color: col, transparent: true, alphaTest: 0.45, emissive: ei ? col : 0x000000, emissiveMap: ei ? tex : null, emissiveIntensity: ei }));
    m.position.set(i < 2 ? 0.025 : 0, i < 2 ? -0.025 : 0, D + dz); G.add(m);
  });
  SIGNS.push({ text, charH: +(ratio * ih).toFixed(3) }); // 字の高さ（動画の単位）
  return G;
}

// ---------- 窓・扉・植木鉢・ひさし・土台・屋根 ----------
// 窓：ガラス（壁より少しへこむ）・出っぱった枠・十字の桟・厚い窓台・上の小さなひさし。壁の面（ローカル z=0）に置き、ry で外を向ける
function win(par, x, y, z, ry, w, h, o = {}) {
  const g = grp(par, x, y, z, ry);
  const FR = o.frame ?? 0xf4efe4, SILL = o.sill ?? sh(FR, 0.86);
  V(g, -w / 2, w / 2, -h / 2, h / 2, -0.06, 0.03, o.glass ?? GLASS_C);
  V(g, -w / 2 - 0.14, w / 2 + 0.14, h / 2, h / 2 + 0.14, 0, 0.18, FR);
  V(g, -w / 2 - 0.14, -w / 2, -h / 2, h / 2, 0, 0.18, FR); V(g, w / 2, w / 2 + 0.14, -h / 2, h / 2, 0, 0.18, FR);
  V(g, -0.04, 0.04, -h / 2, h / 2, 0, 0.1, FR); V(g, -w / 2, w / 2, (o.barY ?? 0.08) - 0.04, (o.barY ?? 0.08) + 0.04, 0, 0.1, FR);
  if (o.noSill) V(g, -w / 2 - 0.14, w / 2 + 0.14, -h / 2 - 0.14, -h / 2, 0, 0.18, FR);
  else V(g, -w / 2 - 0.26, w / 2 + 0.26, -h / 2 - 0.16, -h / 2, 0, 0.34, SILL);
  V(g, -w / 2 - 0.26, w / 2 + 0.26, h / 2 + 0.14, h / 2 + 0.26, 0, 0.36, SILL);
  if (o.shutter) for (const s of [-1, 1]) {
    const a = s * (w / 2 + 0.14), b = s * (w / 2 + 0.14 + w * 0.42);
    V(g, a, b, -h / 2, h / 2 + 0.1, 0, 0.1, o.shutter);
    for (let k = 0; k < 4; k++) { const yy = -h / 2 + 0.25 + k * (h - 0.4) / 3; V(g, a + s * 0.06, b - s * 0.06, yy - 0.03, yy + 0.03, 0.1, 0.14, sh(o.shutter, 0.75)); }
  }
  if (o.flowers && !o.noSill) { // 窓台の下に花の箱
    const y0 = -h / 2 - 0.62, y1 = -h / 2 - 0.16;
    V(g, -w / 2 - 0.1, w / 2 + 0.1, y0, y1, 0, 0.46, 0x7a4a2a);
    V(g, -w / 2 - 0.14, w / 2 + 0.14, y0 + 0.18, y0 + 0.24, 0.44, 0.5, 0x5e3a20);
    const cols = [0xe8504a, 0xf2c23a, 0xf7f2ea, 0xd070c0, 0xf08a3a];
    const n = Math.max(3, Math.round(w / 0.3));
    for (let i = 0; i < n; i++) { const xx = -w / 2 + (i + 0.5) * w / n; S(g, 0.12, i % 2 ? 0x4f9a3e : 0x5fae48, xx, y1 + 0.06, 0.3, 1, 0.8, 1, 8); S(g, 0.075, cols[i % cols.length], xx + 0.03, y1 + 0.17, 0.34, 1, 1, 1, 8); }
  }
  return g;
}
// 扉：枠の柱・上の横木・板の扉（ふくらんだ鏡板と取っ手）か、ガラスの両開き。壁の面 z に置く
function door(par, x, y0, z, DW, DH, o = {}) {
  const g = grp(par, x, y0, z);
  const CL = o.col ?? 0x6b4424, FR = o.frame ?? 0x4a301a;
  if (o.glass) {
    for (const s of [-1, 1]) {
      const a = s * 0.02, b = s * DW / 2;
      V(g, a, b, 0, DH, -0.04, 0.06, o.leaf ?? FR);
      V(g, a + s * 0.14, b - s * 0.14, 0.4, DH - 0.16, -0.04, 0.075, GLASS_C);
      V(g, s * 0.2, s * 0.28, DH * 0.38, DH * 0.62, 0.06, 0.16, 0xd4af37);
    }
  } else {
    V(g, -DW / 2, DW / 2, 0, DH, -0.04, 0.06, CL);
    for (const yy of [0.25, 0.55]) for (const s of [-1, 1]) V(g, s * 0.1, s * (DW / 2 - 0.14), DH * yy, DH * yy + DH * 0.33, 0.06, 0.1, sh(CL, 1.15));
    if (o.round) { disc(g, 0.32, 0.06, FR, 0, DH * 0.74, 0.06); disc(g, 0.24, 0.05, GLASS_C, 0, DH * 0.74, 0.1); }
    S(g, 0.08, 0xd4af37, DW / 2 - 0.24, DH * 0.48, 0.14, 1, 1, 1, 8);
  }
  V(g, -DW / 2 - 0.26, -DW / 2, 0, DH + 0.02, -0.04, 0.24, FR); V(g, DW / 2, DW / 2 + 0.26, 0, DH + 0.02, -0.04, 0.24, FR);
  V(g, -DW / 2 - 0.4, DW / 2 + 0.4, DH, DH + 0.3, -0.04, 0.3, FR);
  return g;
}
// 植木鉢（素焼きの鉢・ふち・土・こんもりした葉・花）。y は鉢の底
function pot(par, x, y, z, s = 1, bloom = 0xf06a7a) {
  const g = grp(par, x, y, z); g.scale.setScalar(s);
  C(g, 0.36, 0.28, 0.5, 0xb5623a, 0, 0.25, 0);
  C(g, 0.42, 0.42, 0.12, 0xa0532f, 0, 0.54, 0);
  C(g, 0.35, 0.35, 0.04, 0x4a3020, 0, 0.6, 0);
  S(g, 0.32, 0x4f9a3e, 0, 0.78, 0, 1, 0.8, 1); S(g, 0.22, 0x5fae48, 0.15, 0.93, 0.06); S(g, 0.2, 0x4a8f3a, -0.15, 0.9, -0.06);
  if (bloom) for (let i = 0; i < 5; i++) { const a = i * 1.26; S(g, 0.075, bloom, Math.cos(a) * 0.24, 0.98 + (i % 2) * 0.08, Math.sin(a) * 0.24, 1, 1, 1, 8); }
  return g;
}
// しま模様のひさし（布・前のひだ・壁の棒・下の腕金）。x,y,z は壁に付く所のまん中。ang だけ前へ下げる
function awning(par, x, y, z, w, d, ang, c1, c2 = 0xfaf4e6, n = 8, arms = true) {
  const a = grp(par, x, y, z); a.rotation.x = ang;
  for (let i = 0; i < n; i++) V(a, -w / 2 + i * w / n, -w / 2 + (i + 1) * w / n, -0.05, 0.05, 0, d, i % 2 ? c2 : c1);
  for (let i = 0; i < n * 2; i++) { const x0 = -w / 2 + i * w / n / 2; V(a, x0 + 0.02, x0 + w / n / 2 - 0.02, -0.3, -0.05, d - 0.06, d, Math.floor(i / 2) % 2 ? c2 : c1); }
  V(a, -w / 2 - 0.06, w / 2 + 0.06, -0.08, 0.08, 0, 0.14, 0x3a3a3e);
  const fz = z + d * Math.cos(ang), fy = y - d * Math.sin(ang);
  if (arms) for (const s of [-1, 1]) rod(par, [x + s * (w / 2 - 0.15), y - 0.9, z], [x + s * (w / 2 - 0.15), fy - 0.04, fz - 0.12], 0.035, 0x3a3a3e, 6);
  return { fz, fy };
}
// 石の土台（大きさのちがう石を 2 色で前・横・後ろに並べる）。外の面は ±w/2+0.2・±d/2+0.2
function base(g, w, d, FH, seed, col = 0x8d8b86) {
  const R = rng(seed);
  V(g, -w / 2 - 0.2, w / 2 + 0.2, 0, FH, -d / 2 - 0.2, d / 2 + 0.2, col);
  const run = (len, put) => { let p = -len / 2; while (p < len / 2 - 0.1) { const s = Math.min(0.55 + R() * 0.6, len / 2 - p); put(p, p + s, R() > 0.5 ? sh(col, 1.08) : sh(col, 0.86)); p += s; } };
  for (const sz of [-1, 1]) run(w + 0.4, (a, b, c) => V(g, a + 0.03, b - 0.03, 0.04, FH - 0.04, sz * (d / 2 + 0.2), sz * (d / 2 + 0.26), c));
  for (const sx of [-1, 1]) run(d + 0.4, (a, b, c) => V(g, sx * (w / 2 + 0.2), sx * (w / 2 + 0.26), 0.04, FH - 0.04, a + 0.03, b - 0.03, c));
}
// 壁のまわりの帯（腰壁・笠木など）。前は gaps（[x0, x1] の並び：扉の所）をあけて、扉の下に重ならないように
function band(g, w, d, y0, y1, out, col, gaps = []) {
  V(g, -w / 2 - out, w / 2 + out, y0, y1, -d / 2 - out, d / 2 - 0.02, col);
  let x = -w / 2 - out;
  for (const [a, b] of [...gaps].sort((p, q) => p[0] - q[0])) { if (a > x) V(g, x, a, y0, y1, d / 2 - 0.02, d / 2 + out, col); x = Math.max(x, b); }
  if (x < w / 2 + out) V(g, x, w / 2 + out, y0, y1, d / 2 - 0.02, d / 2 + out, col);
}
// 切妻屋根（棟は x 向き。妻壁の三角は x=±w/2）：三角の妻壁・厚い屋根板 2 枚（軒を出す）・屋根板の段・破風板・鼻隠し・棟木
function gableRoof(par, w, d, h, roofC, gableC, o = {}) {
  const F = d / 2, rh = o.rh ?? d * 0.5, OV = o.ov ?? 0.5, SX = o.sx ?? 0.5, TH = 0.32, WOOD = o.wood ?? 0x5e3d22;
  const tri = new THREE.Shape(); tri.moveTo(-F, 0); tri.lineTo(F, 0); tri.lineTo(0, rh); tri.closePath();
  const tg = new THREE.ExtrudeGeometry(tri, { depth: w, bevelEnabled: false }); tg.translate(0, 0, -w / 2); tg.rotateY(Math.PI / 2);
  add(par, tg, gableC).position.y = h;
  const a = Math.atan2(rh, F), ta = Math.tan(a), sl = (F + OV) / Math.cos(a);
  for (const s of [1, -1]) {
    const ez = s * (F + OV), ey = h - OV * ta, mz = ez / 2, my = (ey + h + rh) / 2, ny = Math.cos(a), nz = s * Math.sin(a);
    B(par, w + 2 * SX, TH, sl, roofC, 0, my + ny * TH / 2, mz + nz * TH / 2, s * a);
    const NR = o.rows ?? 5;
    const SH = o.kawara ? 0.14 : 0.08;
    for (let k = 1; k < NR; k++) { const f = k / NR - 0.5; B(par, w + 2 * SX, SH, o.kawara ? 0.22 : 0.16, sh(roofC, 0.8), 0, my + ny * (TH + SH / 2 - 0.01) - f * sl * Math.sin(s * a), mz + nz * (TH + SH / 2 - 0.01) + f * sl * Math.cos(s * a), s * a); }
    if (o.kawara) { // 丸瓦（斜面にそって並ぶ丸い筋）と、軒先の丸い先
      const tt = TH / Math.cos(a), ny2 = 0.03 * ny, nz2 = 0.03 * nz;
      for (let x = -w / 2 - SX + 0.22; x <= w / 2 + SX - 0.2; x += 0.42) {
        rod(par, [x, h + rh + tt + ny2, nz2], [x, ey + tt + ny2, ez + nz2], 0.085, sh(roofC, 0.92), 8);
        S(par, 0.1, sh(roofC, 0.85), x, ey + tt + ny2, ez + nz2, 1, 1, 1, 10);
      }
    }
    for (const sx of [-1, 1]) B(par, 0.22, o.kawara ? 0.6 : 0.48, sl + 0.12, WOOD, sx * (w / 2 + SX + 0.04), my + ny * 0.12, mz + nz * 0.12, s * a);
    B(par, w + 2 * SX + 0.2, o.kawara ? 0.45 : 0.28, 0.2, WOOD, 0, ey - (o.kawara ? 0.14 : 0.06), ez, 0);
  }
  const rt = h + rh + TH / Math.cos(a), half = o.kawara ? 0.36 : 0.26, RT = rt + (o.kawara ? 0.34 : 0.2);
  V(par, -w / 2 - SX - 0.15, w / 2 + SX + 0.15, rt - half * ta - 0.02, RT, -half, half, sh(roofC, 0.68));
  let ridgeTop = RT;
  if (o.kawara) { // 棟の上の丸い瓦と、両はしの鬼瓦
    const cr = C(par, 0.17, 0.17, w + 2 * SX + 0.3, sh(roofC, 0.6), 0, RT, 0, 14); cr.rotation.z = Math.PI / 2;
    for (const sx of [-1, 1]) { const ex = sx * (w / 2 + SX + 0.27); V(par, ex - 0.12, ex + 0.12, rt - 0.35, RT + 0.42, -0.34, 0.34, sh(roofC, 0.5)); V(par, ex - 0.14, ex + 0.14, RT + 0.3, RT + 0.42, -0.42, 0.42, sh(roofC, 0.5)); }
    ridgeTop = RT + 0.17;
  }
  if (o.boards) for (const sx of [-1, 1]) { // 妻壁に横の板を張る（上ほどせまく）
    for (let y = h + 0.05, i = 0; y < h + rh - 0.45; y += 0.4, i++) {
      const span = 2 * F * (1 - (y + 0.36 - h) / rh) - 0.2; if (span < 0.3) break;
      V(par, sx * (w / 2), sx * (w / 2 + 0.08), y, y + 0.36, -span / 2, span / 2, i % 2 ? o.boards : sh(o.boards, 0.92));
    }
  }
  return { rh, a, ey: h - OV * ta, F, OV, SX, ridgeTop };
}
// 棟が z 向きの切妻（正面に三角の妻壁が来る）
function gableRoofZ(par, w, d, h, roofC, gableC, o = {}) { const rg = grp(par, 0, 0, 0, Math.PI / 2); return gableRoof(rg, d, w, h, roofC, gableC, o); }
// 角の柱と、壁の上の梁
function frameWalls(g, w, d, FH, h, post, beam, pw = 0.4) {
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) V(g, sx * w / 2 - pw / 2, sx * w / 2 + pw / 2, FH, h, sz * d / 2 - pw / 2, sz * d / 2 + pw / 2, post);
  for (const sz of [-1, 1]) V(g, -w / 2 - 0.26, w / 2 + 0.26, h - 0.32, h, sz * (d / 2 - 0.12), sz * (d / 2 + 0.26), beam);
  for (const sx of [-1, 1]) V(g, sx * (w / 2 - 0.12), sx * (w / 2 + 0.26), h - 0.32, h, -d / 2 - 0.26, d / 2 + 0.26, beam);
}
function star(par, r, t, m, x, y, z0) {
  const s = new THREE.Shape();
  for (let i = 0; i < 10; i++) { const a = Math.PI / 2 + i * Math.PI / 5, rr = i % 2 ? r * 0.45 : r; i ? s.lineTo(Math.cos(a) * rr, Math.sin(a) * rr) : s.moveTo(Math.cos(a) * rr, Math.sin(a) * rr); }
  const o = add(par, new THREE.ExtrudeGeometry(s, { depth: t, bevelEnabled: false }), m); o.position.set(x, y, z0); return o;
}

// ---------- 動物（ボクセル。正面 +z。足のうらが y=0） ----------
function makeDog(col, belly, pose = 'sit', ear = null) {
  const g = new THREE.Group(), E = ear ?? sh(col, 0.75);
  if (pose === 'sit') {
    V(g, -0.33, 0.33, 0, 0.42, -0.42, 0.12, col);            // おしり
    V(g, -0.27, 0.27, 0.3, 1.02, -0.2, 0.26, col);           // 胸と背
    V(g, -0.18, 0.18, 0.45, 0.95, 0.26, 0.3, belly);         // 胸の白
    for (const s of [-1, 1]) { V(g, s * 0.08, s * 0.22, 0, 0.6, 0.16, 0.3, col); V(g, s * 0.07, s * 0.23, 0, 0.1, 0.3, 0.42, belly); } // 前足
    for (const s of [-1, 1]) { V(g, s * 0.33, s * 0.42, 0, 0.36, -0.36, 0.1, sh(col, 0.92)); V(g, s * 0.24, s * 0.42, 0, 0.1, 0.1, 0.3, belly); } // 後ろ足
    const tl = rod(g, [0, 0.3, -0.42], [0, 0.62, -0.62], 0.07, col, 6); tl.userData.tail = true;
    var hy = 1.0, hz = 0.0;
  } else { // ふせ
    V(g, -0.27, 0.27, 0, 0.46, -0.6, 0.45, col);
    V(g, -0.18, 0.18, 0.02, 0.2, 0.42, 0.47, belly);
    for (const s of [-1, 1]) V(g, s * 0.07, s * 0.21, 0, 0.13, 0.45, 0.9, col);
    for (const s of [-1, 1]) V(g, s * 0.27, s * 0.36, 0, 0.3, -0.55, -0.1, sh(col, 0.92));
    rod(g, [0, 0.2, -0.6], [0.25, 0.07, -1.0], 0.07, col, 6);
    var hy = 0.28, hz = 0.35;
  }
  // 頭・鼻先・鼻・目・耳・首輪
  V(g, -0.28, 0.28, hy, hy + 0.5, hz - 0.18, hz + 0.32, col);
  V(g, -0.16, 0.16, hy + 0.04, hy + 0.26, hz + 0.32, hz + 0.56, belly);
  V(g, -0.06, 0.06, hy + 0.18, hy + 0.28, hz + 0.56, hz + 0.6, 0x1e1a18);
  for (const s of [-1, 1]) { V(g, s * 0.1, s * 0.18, hy + 0.3, hy + 0.38, hz + 0.32, hz + 0.34, 0x1e1a18); V(g, s * 0.16, s * 0.27, hy + 0.5, hy + 0.66, hz - 0.08, hz + 0.08, E); }
  if (pose === 'sit') V(g, -0.29, 0.29, 0.94, 1.02, -0.21, 0.27, 0xd8342c);
  return g;
}
function makeCat(col, pose = 'sit', patch = null, patch2 = null) {
  const g = new THREE.Group(), P = patch ?? sh(col, 0.8);
  const ears = (y, z) => { for (const s of [-1, 1]) { const e = add(g, new THREE.ConeGeometry(0.08, 0.16, 4), col); e.position.set(s * 0.12, y + 0.07, z); e.rotation.y = Math.PI / 4; const e2 = add(g, new THREE.ConeGeometry(0.045, 0.09, 4), 0xf0a0a8); e2.position.set(s * 0.12, y + 0.05, z + 0.035); e2.rotation.y = Math.PI / 4; } };
  if (pose === 'sit') {
    V(g, -0.22, 0.22, 0, 0.3, -0.3, 0.06, col);
    V(g, -0.17, 0.17, 0.22, 0.68, -0.14, 0.16, col);
    V(g, -0.1, 0.1, 0.3, 0.6, 0.16, 0.19, 0xf6f0e6);
    for (const s of [-1, 1]) V(g, s * 0.04, s * 0.13, 0, 0.42, 0.06, 0.16, col);
    if (patch) { V(g, 0.05, 0.23, 0.12, 0.31, -0.24, -0.02, P); V(g, -0.18, -0.06, 0.4, 0.62, -0.15, 0.0, P); }
    rod(g, [0.15, 0.04, -0.28], [0.32, 0.04, 0.08], 0.045, col, 6); // しっぽは前に回す（地面に置く）
    var hy = 0.62, hz = 0.02;
  } else { // まるくなって寝る
    S(g, 0.4, col, 0, 0.21, 0, 1.15, 0.52, 0.95);
    if (patch) S(g, 0.22, P, 0.16, 0.3, -0.08, 1.1, 0.6, 1);
    const t = add(g, new THREE.TorusGeometry(0.4, 0.06, 6, 18, Math.PI * 1.1), col); t.rotation.x = Math.PI / 2; t.position.y = 0.06; t.rotation.z = 0.6;
    var hy = 0.08, hz = 0.24;
  }
  V(g, -0.18, 0.18, hy, hy + 0.3, hz - 0.12, hz + 0.18, col);
  V(g, -0.07, 0.07, hy + 0.04, hy + 0.13, hz + 0.18, hz + 0.24, 0xf6f0e6);
  V(g, -0.025, 0.025, hy + 0.12, hy + 0.15, hz + 0.2, hz + 0.25, 0xe07a88);
  if (pose === 'sit') for (const s of [-1, 1]) V(g, s * 0.06, s * 0.12, hy + 0.17, hy + 0.23, hz + 0.18, hz + 0.195, 0x2a8a3a);
  else for (const s of [-1, 1]) V(g, s * 0.05, s * 0.13, hy + 0.17, hy + 0.19, hz + 0.18, hz + 0.195, 0x2a2420); // ねむっている目
  if (patch && pose === 'sit') { // 三毛：頭と背中にぶち
    V(g, -0.185, -0.02, hy + 0.16, hy + 0.305, hz - 0.125, hz + 0.1, P);
    if (patch2) { V(g, 0.03, 0.185, hy + 0.2, hy + 0.305, hz - 0.125, hz + 0.02, patch2); V(g, 0.1, 0.175, 0.3, 0.55, -0.145, 0.06, patch2); V(g, -0.225, -0.08, 0.05, 0.25, -0.305, -0.1, patch2); }
  }
  ears(hy + 0.3, hz);
  return g;
}

// =====================================================================
// 1. 警察署（白い壁・青い腰壁と帯・紺の屋根・前にひさしと柱・赤いあかり・星の紋・「けいさつ」・白い自転車）
// =====================================================================
export function makePolice() {
  const g = new THREE.Group();
  const w = 8.4, d = 6.6, F = d / 2, FH = 0.5, h = 6.5;
  const WALL = 0xf3efe4, NAVY = 0x2c4a86, NAVY2 = 0x23396a, ROOF = 0x37548c, TRIM = 0xdcd6c8;
  base(g, w, d, FH, 'police');
  V(g, -w / 2, w / 2, FH, h, -F, F, WALL);
  band(g, w, d, FH, FH + 1.0, 0.07, 0x9aa3b2, [[-1.36, 1.36]]);
  band(g, w, d, FH + 1.0, FH + 1.12, 0.1, 0x7d8696, [[-1.36, 1.36]]);
  V(g, -w / 2 - 0.06, w / 2 + 0.06, h - 1.0, h - 0.7, -F - 0.06, F + 0.06, NAVY);
  frameWalls(g, w, d, FH, h, TRIM, NAVY2, 0.48);
  gableRoof(g, w, d, h, ROOF, WALL, { rh: 2.4, ov: 0.6, sx: 0.5, boards: 0xe8e2d4, wood: NAVY2 });
  // 前のひさし（厚い板・紺の鼻隠し・柱 2 本）と床・石段
  V(g, -2.4, 2.4, 0, FH, F + 0.2, F + 2.7, 0xa29f98);
  V(g, -1.5, 1.5, 0, 0.25, F + 2.7, F + 3.2, 0x9a978f);
  for (const sx of [-1, 1]) { V(g, sx * 2.05 - 0.16, sx * 2.05 + 0.16, FH, 4.1, F + 2.14, F + 2.46, NAVY); V(g, sx * 2.05 - 0.24, sx * 2.05 + 0.24, FH, FH + 0.2, F + 2.06, F + 2.54, 0x7d8696); }
  V(g, -2.4, 2.4, 4.1, 4.45, F, F + 2.6, WALL);
  V(g, -2.55, 2.55, 4.0, 4.53, F + 2.6, F + 2.75, NAVY);
  for (const sx of [-1, 1]) V(g, sx * 2.4, sx * 2.55, 4.0, 4.53, F, F + 2.6, NAVY);
  door(g, 0, FH, F, 2.2, 3.2, { glass: true, frame: NAVY2, leaf: 0xc8ccd2 });
  // 窓（前 2・横 2 ずつ・後ろ 1）
  for (const sx of [-1, 1]) win(g, sx * 2.95, 2.65, F, 0, 1.4, 1.7, { frame: 0xffffff, sill: 0xc8ccd2 });
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) win(g, sx * w / 2, 2.65, sz * 1.5, sx * Math.PI / 2, 1.4, 1.7, { frame: 0xffffff, sill: 0xc8ccd2 });
  win(g, 0, 2.65, -F, Math.PI, 1.4, 1.7, { frame: 0xffffff, sill: 0xc8ccd2 });
  // 看板「けいさつ」・星の紋・赤いあかり
  sign(g, 'けいさつ', 3.4, 0.72, { bg: NAVY, frame: 0xe8c040, fg: 0xffffff, side: 0x16264a }, 0, 4.95, F);
  disc(g, 0.46, 0.1, 0xe8c040, -2.95, 4.95, F); disc(g, 0.37, 0.06, NAVY, -2.95, 4.95, F + 0.1); star(g, 0.28, 0.1, 0xf2cf4a, -2.95, 4.95, F + 0.14);
  C(g, 0.2, 0.25, 0.2, 0x3a3a40, 1.9, 4.55, F + 2.2); S(g, 0.3, MG(0xe8322a, 0.75), 1.9, 4.9, F + 2.2); C(g, 0.12, 0.17, 0.1, 0x3a3a40, 1.9, 5.22, F + 2.2);
  // 植木鉢・白い自転車（荷台に白い箱）
  pot(g, -1.95, 0, F + 3.15, 0.9, 0xf2c23a); pot(g, 1.95, 0, F + 3.15, 0.9, 0xf2c23a); pot(g, 3.4, 0, F + 0.8, 1, 0xe8504a);
  const bk = grp(g, -3.55, 0, F + 1.25, 0.12);
  const R = 0.42, T = 0.05;
  for (const wx of [-0.62, 0.62]) { const t = add(bk, new THREE.TorusGeometry(R, T, 8, 28), 0x2a2a2e); t.position.set(wx, R + T, 0); disc(bk, 0.07, 0.14, 0xc8ccd2, wx, R + T, -0.07, 10); for (let k = 0; k < 4; k++) B(bk, 0.02, R * 2 - 0.04, 0.02, 0xc8ccd2, wx, R + T, 0, 0, 0, k * Math.PI / 4); }
  const P = { rh: [-0.62, 0.47, 0], fh: [0.62, 0.47, 0], cr: [0, 0.45, 0], st: [-0.2, 1.05, 0], hd: [0.45, 1.1, 0] };
  for (const [a, b] of [['rh', 'st'], ['rh', 'cr'], ['cr', 'st'], ['cr', 'hd'], ['st', 'hd'], ['hd', 'fh']]) rod(bk, P[a], P[b], 0.04, 0xffffff, 6);
  V(bk, -0.36, -0.06, 1.05, 1.15, -0.09, 0.09, 0x2a2a2e);
  rod(bk, [0.45, 1.1, 0], [0.42, 1.3, 0], 0.035, 0xc8ccd2, 6); rod(bk, [0.42, 1.3, -0.3], [0.42, 1.3, 0.3], 0.035, 0x2a2a2e, 6);
  rod(bk, [-0.62, 0.47, 0], [-0.62, 1.0, 0], 0.03, 0xc8ccd2, 6); V(bk, -0.9, -0.34, 1.0, 1.04, -0.14, 0.14, 0xc8ccd2); V(bk, -0.86, -0.38, 1.04, 1.4, -0.2, 0.2, 0xffffff);
  rod(bk, [0, 0.45, 0.06], [-0.12, 0, 0.24], 0.025, 0x2a2a2e, 6); // スタンド
  return g;
}

// =====================================================================
// 2. パン屋（クリームの壁と木の骨組み・煉瓦の腰壁・正面に三角の妻壁と「パン屋」・パンの並ぶ出窓・しま模様のひさし・吊り看板・石窯）
// =====================================================================
export function makeBakery() {
  const g = new THREE.Group();
  const w = 7.4, d = 6.4, F = d / 2, FH = 0.5, h = 4.6;
  const WALL = 0xf6e4c2, TIM = 0x7a4a2a, ROOF = 0xb5562f, BRICK = 0xb0603e, BREAD = 0xc27a34, BREAD2 = 0xd9a050;
  base(g, w, d, FH, 'bakery');
  V(g, -w / 2, w / 2, FH, h, -F, F, WALL);
  band(g, w, d, FH, FH + 0.8, 0.07, BRICK, [[-0.21, 2.21]]);
  for (const y of [FH + 0.26, FH + 0.53]) band(g, w, d, y, y + 0.04, 0.08, 0xd8c8b0, [[-0.21, 2.21]]);
  frameWalls(g, w, d, FH, h, TIM, TIM, 0.36);
  const RF = gableRoofZ(g, w, d, h, ROOF, WALL, { rh: 3.2, ov: 0.55, sx: 0.55, wood: TIM });
  // 木の骨組み（前の縦・横の柱とななめの筋かい）
  V(g, -0.56, -0.34, FH + 0.8, h - 0.32, F, F + 0.08, TIM); V(g, 2.36, 2.58, FH + 0.8, h - 0.32, F, F + 0.08, TIM);
  for (const sx of [-1, 1]) { V(g, sx * w / 2, sx * (w / 2 + 0.08), FH + 0.8, h - 0.32, -0.11, 0.11, TIM); rod(g, [sx * (w / 2 + 0.04), FH + 0.9, -F + 0.4], [sx * (w / 2 + 0.04), h - 0.4, -0.3], 0.07, TIM, 4); }
  // 妻壁の飾り：横の梁・丸窓
  V(g, -w / 2, w / 2, h, h + 0.18, F, F + 0.1, TIM);
  { const OY = h + 2.15; const t = add(g, new THREE.TorusGeometry(0.4, 0.09, 8, 24), TIM); t.position.set(0, OY, F + 0.06); disc(g, 0.38, 0.04, GLASS_C, 0, OY, F); V(g, -0.03, 0.03, OY - 0.38, OY + 0.38, F, F + 0.1, TIM); V(g, -0.38, 0.38, OY - 0.03, OY + 0.03, F, F + 0.1, TIM); }
  sign(g, 'パン屋', 3.4, 1.1, { bg: 0x7a4a2a, frame: 0xe8c07a, fg: 0xfff3d6, side: 0x3a2010, k: 0.86 }, 0, h + 0.82, F); // 遠くから読める大きさ
  // 出窓（台・持ち送り・ガラス 3 面・柱・上の小屋根）と中のパン
  const x0 = -3.1, x1 = -0.8, y0 = FH + 1.4, y1 = y0 + 1.7, bd = 0.8;
  V(g, x0 - 0.1, x1 + 0.1, y0 - 0.35, y0, F, F + bd + 0.1, TIM);
  for (const xx of [x0 + 0.2, x1 - 0.2]) V(g, xx - 0.12, xx + 0.12, FH + 0.8, y0 - 0.35, F, F + 0.5, sh(TIM, 0.85));
  V(g, x0 + 0.1, x1 - 0.1, y0, y1, F + bd - 0.05, F + bd - 0.01, GLASS);
  for (const xx of [x0, x1 - 0.04]) V(g, xx, xx + 0.04, y0, y1, F, F + bd - 0.1, GLASS);
  for (const xx of [x0, x1 - 0.12, (x0 + x1) / 2 - 0.05]) V(g, xx, xx + (xx === (x0 + x1) / 2 - 0.05 ? 0.1 : 0.12), y0, y1, F + bd - 0.12, F + bd, TIM);
  V(g, x0 - 0.15, x1 + 0.15, y1, y1 + 0.15, F, F + bd + 0.15, TIM);
  B(g, x1 - x0 + 0.4, 0.14, 1.05, ROOF, (x0 + x1) / 2, y1 + 0.32, F + 0.45, 0.35);
  V(g, x0 + 0.04, x1 - 0.04, y0, y0 + 0.05, F, F + bd - 0.12, 0xf4ead6); // 敷き布
  // パンは 1.3 倍の組に入れて大きく・明るい色に（遠目でパンと分かるように）。まん中の縦の桟の前には置かない
  V(g, x0 + 0.04, x1 - 0.04, y0 + 0.85, y0 + 0.9, F, F + bd - 0.12, TIM); // 棚板
  { const PB = 1.3, bg = grp(g, (x0 + x1) / 2, y0, F + 0.38); bg.scale.setScalar(PB);
    const CRUST = 0xd98a3a, LIGHT = 0xf2c070, CRUMB = 0xfbe8c0;
    // 下の段：食パン 1 本（角い身＋丸い山の皮）・メロンパン 2 つ
    V(bg, -0.62, -0.28, 0.04, 0.3, -0.2, 0.2, CRUMB); { const tp = C(bg, 0.17, 0.17, 0.4, CRUST, -0.45, 0.3, 0, 16); tp.rotation.x = Math.PI / 2; tp.scale.z = 0.7; }
    V(bg, -0.63, -0.61, 0.04, 0.3, -0.2, 0.2, CRUST); V(bg, -0.29, -0.27, 0.04, 0.3, -0.2, 0.2, CRUST);
    for (const mx of [0.27, 0.6]) { S(bg, 0.16, 0xf0c060, mx, 0.04, 0, 1, 0.85, 1, 14); for (const r of [-0.6, 0.6]) B(bg, 0.02, 0.02, 0.15, 0xc28a3a, mx, 0.165, 0, 0, r, 0); }
    // 上の段：クロワッサン 2 つ・バゲット 2 本
    const yU = 0.9 / PB;
    for (const cx of [-0.55, -0.24]) { const cr = add(bg, new THREE.TorusGeometry(0.12, 0.065, 8, 14, Math.PI * 1.3), LIGHT); cr.rotation.x = -Math.PI / 2; cr.rotation.z = Math.PI * 1.35; cr.position.set(cx, yU + 0.06, 0); }
    for (const bz of [-0.11, 0.11]) { const b = C(bg, 0.06, 0.052, 0.56, 0xe8a24e, 0.42, yU + 0.06, bz, 10); b.rotation.z = Math.PI / 2; for (const ox of [-0.16, 0, 0.16]) B(bg, 0.05, 0.02, 0.08, 0xfbe0a0, 0.42 + ox, yU + 0.115, bz, 0, 0.5, 0); } }
  // 扉・石段・ひさし
  door(g, 1.0, FH, F, 1.9, 3.0, { col: 0x8a5230, frame: TIM, round: true });
  V(g, 0.0, 2.0, 0, 0.25, F + 0.2, F + 0.7, 0x9a978f);
  awning(g, 1.0, 4.05, F, 2.6, 1.3, 0.42, 0xe0a030);
  // 横に張り出した吊り看板（板の両面にパン）
  V(g, 2.85, 3.05, 3.84, 3.98, F, F + 1.45, TIM); rod(g, [2.95, 3.0, F], [2.95, 3.84, F + 0.3], 0.05, TIM, 4);
  for (const zz of [F + 0.45, F + 1.2]) V(g, 2.93, 2.97, 3.6, 3.84, zz - 0.02, zz + 0.02, 0x3a3a3e);
  V(g, 2.9, 3.0, 2.55, 3.65, F + 0.28, F + 1.4, TIM); V(g, 2.85, 3.05, 2.62, 3.58, F + 0.34, F + 1.34, 0xfff4dc);
  for (const s of [-1, 1]) { S(g, 0.4, BREAD, 2.95 + s * 0.1, 3.1, F + 0.84, 0.32, 0.62, 1.15); for (const oz of [-0.2, 0, 0.2]) V(g, 2.95 + s * 0.2, 2.95 + s * 0.23, 3.24, 3.3, F + 0.84 + oz - 0.04, F + 0.84 + oz + 0.04, 0xf0cf8a); }
  // 店先：黒板の立て看板・樽と粉袋・植木鉢
  // 出窓の下のパンの台（外に出したかご 2 つ：丸パンの山・立てたバゲット）。遠目でもパン屋と分かるように
  { const TX0 = -2.95, TX1 = -1.05, TZ0 = F + 1.0, TZ1 = F + 1.62, TY = 0.8, TB = 0x9a6a3c;
    V(g, TX0, TX1, TY - 0.08, TY, TZ0, TZ1, TB); for (const lx of [TX0 + 0.08, TX1 - 0.08]) for (const lz of [TZ0 + 0.08, TZ1 - 0.08]) V(g, lx - 0.05, lx + 0.05, 0, TY - 0.08, lz - 0.05, lz + 0.05, sh(TB, 0.8));
    V(g, TX0 + 0.05, TX1 - 0.05, TY, TY + 0.01, TZ0 + 0.03, TZ1 - 0.03, 0xfaf2e2); V(g, TX0 + 0.05, TX1 - 0.05, TY - 0.3, TY + 0.01, TZ1 - 0.03, TZ1 - 0.01, 0xfaf2e2); // 布
    const BX = (TX0 + TX1) / 2, ZC = (TZ0 + TZ1) / 2, WK = 0xb88a4e;
    // 左のかご：丸パンの山
    C(g, 0.36, 0.3, 0.2, WK, BX - 0.45, TY + 0.11, ZC, 16); C(g, 0.37, 0.37, 0.04, sh(WK, 0.8), BX - 0.45, TY + 0.2, ZC, 16);
    for (const [dx, dz, dy] of [[-0.15, -0.1, 0], [0.15, -0.1, 0], [0, 0.14, 0], [0, 0, 0.14]]) { S(g, 0.17, 0xe0963e, BX - 0.45 + dx, TY + 0.25 + dy, ZC + dz, 1, 0.78, 1, 14); B(g, 0.2, 0.02, 0.04, 0xfbe0a0, BX - 0.45 + dx, TY + 0.38 + dy, ZC + dz, 0, 0.6, 0); }
    // 右のかご：立てたバゲット
    C(g, 0.26, 0.22, 0.4, WK, BX + 0.5, TY + 0.2, ZC, 16); C(g, 0.27, 0.27, 0.04, sh(WK, 0.8), BX + 0.5, TY + 0.4, ZC, 16);
    for (const [dx, dz, rz, rx] of [[-0.09, -0.06, 0.22, 0.1], [0.08, -0.07, -0.18, 0.12], [-0.06, 0.08, 0.12, -0.18], [0.09, 0.07, -0.1, -0.12]]) { const bg = grp(g, BX + 0.5 + dx, TY + 0.1, ZC + dz); bg.rotation.set(rx, 0, rz); const b = C(bg, 0.065, 0.06, 0.9, 0xe8a24e, 0, 0.45, 0, 10); for (const oy of [0.6, 0.75]) B(bg, 0.02, 0.08, 0.05, 0xfbe0a0, 0, oy, 0.065, 0.5, 0, 0); S(bg, 0.06, 0xe8a24e, 0, 0.9, 0, 1, 0.8, 1, 10); } }
  const ab = grp(g, -0.38, 0, F + 1.45, 0.25);
  for (const s of [-1, 1]) { const p = grp(ab, 0, 0, 0); p.rotation.x = -s * 0.2; V(p, -0.42, 0.42, 0.02, 1.12, s * 0.02, s * 0.08, 0x8a5a32); V(p, -0.34, 0.34, 0.12, 1.02, s * 0.08, s * 0.1, 0x2f4a3a); for (const yy of [0.75, 0.55, 0.35]) V(p, -0.24, 0.12 + yy * 0.1, yy, yy + 0.04, s * 0.1, s * 0.11, 0xf4f0e6); S(p, 0.1, BREAD2, 0.2, 0.8, s * 0.12, 1.3, 0.7, 0.4, 8); }
  C(g, 0.42, 0.42, 1.0, 0x8a5a33, 3.1, 0.5, F + 0.85, 14); for (const yy of [0.18, 0.82]) C(g, 0.44, 0.44, 0.08, 0x3a3a3e, 3.1, yy, F + 0.85, 14);
  S(g, 0.3, 0xefe6d2, 3.1, 1.22, F + 0.85, 1, 0.8, 0.9); C(g, 0.12, 0.16, 0.18, 0xd9c8a4, 3.1, 1.52, F + 0.85, 8);
  pot(g, -3.5, 0, F + 0.75, 0.85, 0xf2c23a);
  // 横の窓（よろい戸・花の箱）
  for (const sx of [-1, 1]) win(g, sx * w / 2, 2.6, 1.7, sx * Math.PI / 2, 1.2, 1.3, { frame: 0xf4ead6, shutter: 0x3f6e52, flowers: true });
  win(g, w / 2, 2.6, -1.7, Math.PI / 2, 1.2, 1.3, { frame: 0xf4ead6, shutter: 0x3f6e52, flowers: true });
  // 左横の石窯（煉瓦の台・丸い窯・焚き口・小さな煙突）と薪
  const ox = -w / 2 - 1.25, oz = -1.0;
  V(g, -w / 2 - 2.25, -w / 2 - 0.2, 0, 1.0, oz - 1.0, oz + 1.0, BRICK);
  for (const y of [0.33, 0.66]) V(g, -w / 2 - 2.27, -w / 2 - 0.2, y, y + 0.04, oz - 1.02, oz + 1.02, 0xd8c8b0);
  add(g, new THREE.SphereGeometry(0.9, 18, 10, 0, Math.PI * 2, 0, Math.PI / 2), 0xc0704a).position.set(ox, 1.0, oz);
  // 焚き口（台の前の面：暗い口・中の火・煉瓦のふち）
  V(g, ox - 0.3, ox + 0.3, 0.32, 0.82, oz + 0.97, oz + 1.01, 0x2a1a12); V(g, ox - 0.2, ox + 0.2, 0.34, 0.5, oz + 1.0, oz + 1.02, MG(0xf08a2a, 0.8));
  V(g, ox - 0.4, ox + 0.4, 0.82, 0.94, oz + 1.0, oz + 1.1, 0x8e4a30); for (const s of [-1, 1]) V(g, ox + s * 0.3, ox + s * 0.4, 0.24, 0.82, oz + 1.0, oz + 1.1, 0x8e4a30); V(g, ox - 0.4, ox + 0.4, 0.2, 0.3, oz + 1.0, oz + 1.14, 0x8e4a30);
  C(g, 0.16, 0.2, 0.7, 0x8a7d70, ox - 0.2, 1.95, oz - 0.2, 10); C(g, 0.24, 0.24, 0.1, 0x6f655b, ox - 0.2, 2.33, oz - 0.2, 10);
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3 - i; j++) { const lg = C(g, 0.17, 0.17, 0.9, j % 2 ? 0x8a5a33 : 0x7a4e2c, -w / 2 - 2.85 + (j - (2 - i) / 2) * 0.36, 0.17 + i * 0.3, oz, 10); lg.rotation.x = Math.PI / 2; }
  g.scale.setScalar(1.15); // ほかの店より一回り大きく
  return g;
}

// =====================================================================
// 3. 八百屋（前があいた店・緑の屋根・しま模様のひさし・「やおや」・ひな壇に木箱の野菜・はだか電球・奥の棚）
// =====================================================================
function crate(par, x, y, z, w, d, kind) {
  const WD = 0xb08a52;
  V(par, x - w / 2, x + w / 2, y, y + 0.34, z - d / 2, z + d / 2, WD);
  V(par, x - w / 2 - 0.01, x + w / 2 + 0.01, y + 0.12, y + 0.16, z - d / 2 - 0.01, z + d / 2 + 0.01, sh(WD, 0.78));
  V(par, x - w / 2 + 0.05, x + w / 2 - 0.05, y + 0.34, y + 0.35, z - d / 2 + 0.05, z + d / 2 - 0.05, 0x5a4026);
  V(par, x + w / 2 - 0.42, x + w / 2 - 0.08, y + 0.04, y + 0.26, z + d / 2, z + d / 2 + 0.03, 0xffffff); // 値札
  V(par, x + w / 2 - 0.38, x + w / 2 - 0.12, y + 0.17, y + 0.2, z + d / 2 + 0.03, z + d / 2 + 0.035, 0xd8342c);
  if (kind === 'none') return;
  // 野菜は 1.45 倍の小さな組に入れて大きく見せる（遠目で色が分かるように）。組の中では木箱の上のまん中が原点
  const K = 1.45, R = rng(kind + x), pg = grp(par, x, y + 0.34, z); pg.scale.setScalar(K);
  par = pg; w /= K; d /= K; x = 0; z = 0; const top = 0;
  const grid = (nx, nz, f) => { for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) f(-w / 2 + 0.06 + (i + 0.5) * (w - 0.12) / nx, nz === 1 ? 0 : (j - (nz - 1) / 2) * 0.17, i, j); };
  if (kind === 'tomato') { grid(3, 1, (px, pz) => { S(par, 0.13, 0xd8322a, px, top + 0.09, pz, 1, 0.9, 1, 10); V(par, px - 0.05, px + 0.05, top + 0.2, top + 0.22, pz - 0.05, pz + 0.05, 0x3f8a2c); }); for (const dx of [-0.13, 0.13]) S(par, 0.12, 0xe0402e, dx, top + 0.27, 0, 1, 0.9, 1, 10); }
  else if (kind === 'cabbage') grid(2, 1, (px, pz) => { S(par, 0.23, 0x9ccc6a, px, top + 0.14, pz, 1, 0.9, 1, 12); S(par, 0.25, 0x6aa84a, px, top + 0.1, pz, 1.02, 0.6, 0.72, 12); });
  else if (kind === 'carrot') grid(1, 2, (px, pz) => { for (const cx of [-0.2, 0.25]) { const c = C(par, 0.07, 0.015, 0.4, 0xf08a2a, cx, top + 0.07, pz, 8); c.rotation.z = Math.PI / 2; V(par, cx - 0.3, cx - 0.19, top + 0.04, top + 0.12, pz - 0.05, pz + 0.05, 0x4f9a3e); } });
  else if (kind === 'eggplant') grid(2, 1, (px, pz) => { S(par, 0.11, 0x5a2a6a, px + 0.02, top + 0.09, pz, 1.65, 0.85, 1, 10); V(par, px - 0.2, px - 0.13, top + 0.06, top + 0.15, pz - 0.05, pz + 0.05, 0x3f6a2c); });
  else if (kind === 'pumpkin') grid(2, 1, (px, pz) => { S(par, 0.22, 0xe0862a, px, top + 0.13, pz, 1, 0.68, 0.8, 12); for (let k = 0; k < 4; k++) B(par, 0.03, 0.27, 0.42, sh(0xe0862a, 0.8), px, top + 0.13, pz, 0, k * Math.PI / 4, 0); C(par, 0.03, 0.04, 0.1, 0x5a4026, px, top + 0.31, pz, 6); });
  else if (kind === 'apple') { grid(3, 1, (px, pz) => { S(par, 0.12, 0xd02a2a, px, top + 0.09, pz, 1, 0.95, 1, 10); C(par, 0.012, 0.012, 0.07, 0x4a3020, px, top + 0.22, pz, 4); }); S(par, 0.12, 0xe8c040, -0.13, top + 0.27, 0, 1, 0.95, 1, 10); S(par, 0.12, 0xd02a2a, 0.13, top + 0.27, 0, 1, 0.95, 1, 10); }
  else if (kind === 'potato') grid(4, 1, (px, pz) => S(par, 0.1, R() > 0.5 ? 0xb08a5a : 0x9c7a4c, px, top + 0.07, pz, 1.1, 0.75, 1.3, 8));
  else if (kind === 'corn') grid(1, 2, (px, pz) => { for (const cx of [-0.15, 0.27]) { const c = C(par, 0.075, 0.065, 0.36, 0xf2cc3a, cx, top + 0.08, pz, 10); c.rotation.z = Math.PI / 2; const hk = C(par, 0.08, 0.03, 0.16, 0x7ab84a, cx - 0.26, top + 0.08, pz, 8); hk.rotation.z = Math.PI / 2; } });
  else if (kind === 'daikon') grid(1, 2, (px, pz) => { const c = C(par, 0.075, 0.04, 0.56, 0xf4f2ea, 0.16, top + 0.08, pz, 10); c.rotation.z = Math.PI / 2; for (const dy of [-0.04, 0.04]) V(par, -0.42, -0.12, top + 0.06 + dy, top + 0.1 + dy, pz - 0.06, pz + 0.06, 0x4f9a3e); });
}
export function makeGreengrocer() {
  const g = new THREE.Group();
  const w = 7.6, d = 5.6, F = d / 2, FH = 0.3, h = 5.5, T = 0.3; // 看板がひさしと軒にかくれない高さ
  const WALL = 0xe2c9a0, WOOD = 0x6a4626, WOOD2 = 0x8a5e34, ROOF = 0x4f8a4a, GRN = 0x3f8a4a;
  // 土台（前は店先の床まで）
  V(g, -w / 2 - 0.2, w / 2 + 0.2, 0, FH, -F - 0.2, F, 0x8d8b86);
  V(g, -w / 2 + T, w / 2 - T, FH, FH + 0.02, -F + T, F, 0xa08a6a);
  // 後ろ・横の壁・正面の上の壁（看板の壁）
  V(g, -w / 2, w / 2, FH, h, -F, -F + T, WALL);
  for (const sx of [-1, 1]) V(g, sx * w / 2 - T / 2 - sx * T / 2, sx * w / 2 + T / 2 - sx * T / 2, FH, h, -F, F, WALL);
  V(g, -w / 2, w / 2, 3.45, h, F - T, F, WALL);
  V(g, -w / 2 + T, w / 2 - T, FH, 3.45, -F + T, -F + T + 0.02, sh(WALL, 0.82));
  frameWalls(g, w, d, 0, h, WOOD, WOOD, 0.42); // 前の柱は土台の外にかかるので地面から
  V(g, -w / 2, w / 2, 3.25, 3.45, F - 0.36, F + 0.14, WOOD);
  const YR = gableRoof(g, w, d, h, ROOF, WALL, { rh: 2.6, ov: 0.45, sx: 0.5, boards: 0xc9a878, wood: WOOD, kawara: true, rows: 6 });
  // 屋根の上の看板（棟に立てた柱 2 本と、厚い板）
  { const yb = YR.ridgeTop - 0.05; for (const sx of [-1, 1]) { V(g, sx * 1.3 - 0.08, sx * 1.3 + 0.08, yb, yb + 0.75, -0.08, 0.08, WOOD); rod(g, [sx * 1.3, yb + 0.1, -0.06], [sx * 1.3, yb + 0.55, -0.45], 0.04, WOOD, 4); }
    sign(g, 'やさい・くだもの', 3.8, 0.85, { bg: 0xfaf4e6, frame: GRN, fg: 0xd8342c, side: 0x5a1a10, k: 0.8 }, 0, yb + 1.15, 0.08); }
  sign(g, 'やおや', 3.6, 0.85, { bg: 0xfaf4e6, frame: GRN, fg: 0x2f6a3a, side: 0x1a3a20 }, 0, 4.3, F);
  // ひさし（緑と白）とそれを支える柱
  const AF = awning(g, 0, 3.22, F + 0.14, w - 0.2, 1.2, 0.3, GRN, 0xfaf4e6, 10, false); // 短めにして上の段の野菜を見せる
  for (const sx of [-1, 1]) { V(g, sx * (w / 2 - 0.22) - 0.12, sx * (w / 2 - 0.22) + 0.12, 0, AF.fy - 0.02, AF.fz - 0.3, AF.fz - 0.06, WOOD); V(g, sx * (w / 2 - 0.22) - 0.2, sx * (w / 2 - 0.22) + 0.2, 0, 0.14, AF.fz - 0.38, AF.fz + 0.02, 0x8d8b86); }
  // ひな壇（3 段）と木箱の野菜
  const X0 = -3.1, X1 = 1.3, CW = (X1 - X0) / 3;
  V(g, X0, X1, FH, 1.3, F - 0.65, F, WOOD2); V(g, X0, X1, 0, 0.95, F, F + 0.6, WOOD2); V(g, X0, X1, 0, 0.6, F + 0.6, F + 1.2, WOOD2);
  for (const [y0, y1, z] of [[0, 0.95, F + 0.6], [0, 0.6, F + 1.2]]) for (let k = 0; k < 4; k++) V(g, X0, X1, y0 + (y1 - y0) * (k + 0.5) / 4 - 0.02, y0 + (y1 - y0) * (k + 0.5) / 4 + 0.02, z, z + 0.02, sh(WOOD2, 0.78));
  const rows = [[1.3, F - 0.33, ['cabbage', 'daikon', 'corn']], [0.95, F + 0.3, ['tomato', 'eggplant', 'carrot']], [0.6, F + 0.9, ['apple', 'pumpkin', 'potato']]];
  for (const [y, z, kinds] of rows) kinds.forEach((kd, i) => crate(g, X0 + CW * (i + 0.5), y, z, CW - 0.1, 0.52, kd));
  // 右の木箱の山（入口の横）
  crate(g, 2.75, 0, F + 1.0, 1.2, 0.6, 'none'); // 下の箱は上の箱でふさがるので中身なし crate(g, 2.75, 0.34, F + 1.0, 1.2, 0.6, 'cabbage');
  crate(g, 2.75, FH, F - 0.45, 1.2, 0.6, 'apple');
  // はだか電球
  for (const x of [-2.2, -0.4, 1.4]) { rod(g, [x, 3.25, F - 0.1], [x, 2.75, F - 0.1], 0.015, 0x2a2a2e, 4); C(g, 0.05, 0.06, 0.08, 0x3a3a3e, x, 2.72, F - 0.1, 8); S(g, 0.1, MG(0xfff1b8, 0.9), x, 2.6, F - 0.1, 1, 1.15, 1, 10); }
  // 奥の棚（板 2 枚）とすいか・バナナ・かご
  for (const y of [1.6, 2.5]) V(g, -w / 2 + T, w / 2 - T, y, y + 0.1, -F + T, -F + T + 0.6, WOOD2);
  for (let i = 0; i < 6; i++) S(g, 0.26, 0x3f7a2c, -2.8 + i * 1.1, FH + 0.24, -F + T + 0.34, 1.15, 0.92, 1, 12);
  for (let i = 0; i < 5; i++) { const x = -2.8 + i * 1.4; for (let k = 0; k < 4; k++) { const b = C(g, 0.045, 0.045, 0.32, 0xf2d03a, x + k * 0.09, 1.745, -F + T + 0.3, 6); b.rotation.x = Math.PI / 2; b.rotation.z = 0.2; } C(g, 0.25, 0.2, 0.2, 0xb08a52, x + 0.62, 2.7, -F + T + 0.3, 10); for (let k = 0; k < 4; k++) S(g, 0.09, [0xf08a2a, 0xd02a2a, 0x8a3a8a, 0xe8c040][(i + k) % 4], x + 0.55 + (k % 2) * 0.14, 2.84, -F + T + 0.24 + Math.floor(k / 2) * 0.12, 1, 1, 1, 8); }
  // 横の窓
  for (const sx of [-1, 1]) win(g, sx * w / 2, 2.4, -0.6, sx * Math.PI / 2, 1.2, 1.2, { frame: 0xf4ead6, shutter: GRN });
  return g;
}

// =====================================================================
// 4. 犬・猫カフェ（桃色の壁・白い腰板・青緑の屋根・正面の妻壁に足あとの紋と「いぬねこカフェ」・木のテラス・パラソル・犬 2 匹と猫 2 匹）
// =====================================================================
export function makePetCafe() {
  const g = new THREE.Group();
  const w = 7.8, d = 6.2, F = d / 2, FH = 0.45, h = 4.6;
  const WALL = 0xf8dcc8, WHITE = 0xfaf6ee, ROOF = 0x5f9aa6, DECK = 0xb08458, DECK2 = 0x96704a, TEAL = 0x4f8a96;
  base(g, w, d, FH, 'cafe');
  V(g, -w / 2, w / 2, FH, h, -F, F, WALL);
  band(g, w, d, FH, FH + 1.0, 0.06, WHITE, [[0.39, 2.81]]);
  for (let x = -w / 2 + 0.2; x < w / 2; x += 0.36) if (x < 0.36 || x > 2.84) V(g, x - 0.02, x + 0.02, FH, FH + 1.0, F + 0.06, F + 0.08, 0xe6dfd2);
  frameWalls(g, w, d, FH, h, WHITE, WHITE, 0.36);
  gableRoofZ(g, w, d, h, ROOF, WALL, { rh: 3.0, ov: 0.55, sx: 0.55, wood: WHITE });
  V(g, -w / 2, w / 2, h, h + 0.16, F, F + 0.1, WHITE);
  sign(g, 'いぬねこカフェ', 3.9, 0.76, { bg: 0xffffff, frame: TEAL, fg: 0x8a4a2a, side: 0x4a2a14 }, 0, h + 0.6, F);
  // 足あとの紋（白い丸板の上に、肉球と指 4 つ）
  disc(g, 0.55, 0.1, WHITE, 0, h + 1.85, F); disc(g, 0.47, 0.04, 0xf2b8a8, 0, h + 1.85, F + 0.1);
  disc(g, 0.17, 0.08, 0x8a4a2a, 0, h + 1.74, F + 0.14, 16).scale.set(1.25, 1, 1);
  for (const [px, py] of [[-0.24, 1.94], [-0.09, 2.03], [0.09, 2.03], [0.24, 1.94]]) disc(g, 0.07, 0.08, 0x8a4a2a, px, h + py, F + 0.14, 12);
  // 大きな窓（窓台のかわりに深い板。猫が寝る）・扉
  win(g, -1.8, FH + 2.0, F, 0, 2.4, 1.4, { frame: WHITE, noSill: true });
  V(g, -3.25, -0.35, FH + 1.0, FH + 1.16, F, F + 1.0, DECK2);
  for (const xx of [-2.9, -0.7]) { V(g, xx - 0.08, xx + 0.08, FH + 0.62, FH + 1.0, F + 0.06, F + 0.55, DECK2); }
  door(g, 1.6, FH, F, 1.9, 3.0, { col: TEAL, frame: WHITE, round: true });
  awning(g, 1.6, 3.95, F, 2.4, 1.0, 0.4, 0xe8908a);
  // 横の窓
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) win(g, sx * w / 2, 2.55, sz * 1.5, sx * Math.PI / 2, 1.1, 1.2, { frame: WHITE, shutter: TEAL, flowers: true });
  // テラス（板張り・すそ板・手すり・石段）
  V(g, -w / 2 - 0.2, w / 2 + 0.2, 0, FH, F + 0.2, F + 3.0, DECK);
  for (let z = F + 0.45; z < F + 3.0; z += 0.4) V(g, -w / 2 - 0.2, w / 2 + 0.2, FH, FH + 0.012, z - 0.015, z + 0.015, DECK2);
  for (let x = -w / 2 - 0.1; x < w / 2 + 0.2; x += 0.4) V(g, x - 0.02, x + 0.02, 0.04, FH - 0.04, F + 3.0, F + 3.02, DECK2);
  V(g, 0.6, 2.6, 0, FH * 0.5, F + 3.0, F + 3.5, DECK2);
  const post = (x, z) => { V(g, x - 0.08, x + 0.08, FH, FH + 1.05, z - 0.08, z + 0.08, WHITE); V(g, x - 0.11, x + 0.11, FH + 1.05, FH + 1.12, z - 0.11, z + 0.11, WHITE); };
  const RX0 = -w / 2 - 0.1, RX1 = w / 2 + 0.1, RZ = F + 2.9;
  for (const [a, b] of [[RX0, 0.5], [2.7, RX1]]) { const n = Math.max(1, Math.round((b - a) / 1.2)); for (let i = 0; i <= n; i++) post(a + (b - a) * i / n, RZ); for (const y of [FH + 0.45, FH + 0.92]) V(g, a, b, y, y + 0.08, RZ - 0.04, RZ + 0.04, WHITE); }
  for (const x of [RX0, RX1]) { for (const z of [F + 0.35, F + 1.6]) post(x, z); for (const y of [FH + 0.45, FH + 0.92]) V(g, x - 0.04, x + 0.04, y, y + 0.08, F + 0.35, RZ, WHITE); }
  // テーブル・いす・パラソル・カップ
  const tx = -2.2, tz = F + 1.95, TY = FH;
  C(g, 0.3, 0.34, 0.06, 0x3a3a40, tx, TY + 0.03, tz); C(g, 0.06, 0.06, 1.0, 0x3a3a40, tx, TY + 0.56, tz, 8); C(g, 0.62, 0.62, 0.08, WHITE, tx, TY + 1.1, tz, 20);
  C(g, 0.035, 0.035, 2.3, 0xe8e2d4, tx, TY + 2.29, tz, 8);
  { const cn = add(g, new THREE.ConeGeometry(1.45, 0.6, 12, 1, true), new THREE.MeshLambertMaterial({ color: 0xfaf4e6, side: THREE.DoubleSide })); cn.position.set(tx, TY + 3.15, tz); cn.castShadow = true;
    for (let k = 0; k < 6; k++) { const p = add(g, new THREE.ConeGeometry(1.46, 0.6, 2, 1, true, k * Math.PI / 3, Math.PI / 6), new THREE.MeshLambertMaterial({ color: 0xe8908a, side: THREE.DoubleSide })); p.position.set(tx, TY + 3.155, tz); }
    S(g, 0.07, 0xe8e2d4, tx, TY + 3.47, tz, 1, 1, 1, 8); }
  C(g, 0.1, 0.08, 0.14, 0xffffff, tx + 0.2, TY + 1.21, tz + 0.1, 10); C(g, 0.16, 0.16, 0.02, 0xffffff, tx + 0.2, TY + 1.15, tz + 0.1, 12); C(g, 0.08, 0.08, 0.01, 0x6a3a1a, tx + 0.2, TY + 1.28, tz + 0.1, 10);
  const stool = (x, z) => { C(g, 0.06, 0.06, 0.6, 0x3a3a40, x, TY + 0.3, z, 8); C(g, 0.22, 0.26, 0.04, 0x3a3a40, x, TY + 0.02, z, 12); C(g, 0.3, 0.3, 0.08, TEAL, x, TY + 0.64, z, 16); return TY + 0.68; };
  stool(tx - 1.0, tz); const s2 = stool(tx + 1.0, tz + 0.1);
  // 犬と猫：柴犬はすわって前を見る・白い犬は敷物でふせ・三毛猫はいすの上・黒猫は窓の板でまるくなって寝る
  const dog1 = makeDog(0xd98a3a, 0xf4e6cc, 'sit'); dog1.position.set(-0.2, FH, F + 2.0); dog1.rotation.y = 0.35; g.add(dog1);
  V(g, 2.2, 3.8, FH, FH + 0.05, F + 0.5, F + 2.5, 0x5f9aa6); V(g, 2.3, 3.7, FH + 0.05, FH + 0.06, F + 0.6, F + 2.4, 0x8ac0c8);
  const dog2 = makeDog(0xf4f0e8, 0xffffff, 'down', 0xe8d8c0); dog2.position.set(3.0, FH + 0.06, F + 1.5); dog2.rotation.y = -0.35; g.add(dog2);
  const cat1 = makeCat(0xf6f0e6, 'sit', 0xe0903a, 0x3a3230); cat1.position.set(tx + 1.0, s2, tz + 0.05); cat1.rotation.y = 0.45; cat1.scale.setScalar(0.95); g.add(cat1);
  const cat2 = makeCat(0x2e2a2c, 'sleep'); cat2.position.set(-1.9, FH + 1.16, F + 0.6); cat2.rotation.y = 0.5; cat2.scale.setScalar(0.85); g.add(cat2);
  // 植木鉢・水の器
  pot(g, -3.45, FH, F + 0.6, 0.85, 0xf06a7a); pot(g, 0.0, FH, F + 0.65, 0.8, 0xf2c23a);
  C(g, 0.2, 0.16, 0.1, 0x5f9aa6, 0.55, FH + 0.05, F + 1.45, 14); C(g, 0.16, 0.16, 0.02, 0x8ad0e8, 0.55, FH + 0.1, F + 1.45, 14);
  return g;
}

// 素焼きの土：赤茶〜だいだいの色むら・黒っぽい粒と明るい粒（map）、細かい凹凸（bumpMap）
let CLAYM;
function clayMat() {
  if (CLAYM) return CLAYM;
  // 色：ほんのりの大きな色むら（ぼかした丸）＋ 1〜2 画素のこまかい粒。斑点に見えないよう、むらは薄く
  const n = 512, R = rng('clay');
  const cv = document.createElement('canvas'); cv.width = cv.height = n; const c = cv.getContext('2d');
  c.fillStyle = '#c87444'; c.fillRect(0, 0, n, n);
  for (let i = 0; i < 70; i++) { const x = R() * n, y = R() * n, r = 50 + R() * 120, gr = c.createRadialGradient(x, y, 0, x, y, r), col = R() < 0.5 ? '178,96,52' : '218,140,88';
    gr.addColorStop(0, `rgba(${col},0.22)`); gr.addColorStop(1, `rgba(${col},0)`); c.fillStyle = gr; for (const ox of [-n, 0, n]) for (const oy of [-n, 0, n]) { c.save(); c.translate(ox, oy); c.fillRect(x - r, y - r, 2 * r, 2 * r); c.restore(); } }
  const id = c.getImageData(0, 0, n, n), dd = id.data;
  for (let i = 0; i < dd.length; i += 4) { const k = (R() - 0.5) * 26 + (R() < 0.03 ? -30 : 0); dd[i] += k; dd[i + 1] += k * 0.8; dd[i + 2] += k * 0.6; }
  c.putImageData(id, 0, 0);
  // 凹凸：こまかいざらつき（画素ごとの乱数を少しぼかす）
  const bc = document.createElement('canvas'); bc.width = bc.height = n; const b = bc.getContext('2d');
  const bi = b.createImageData(n, n), bd = bi.data;
  for (let i = 0; i < bd.length; i += 4) { const v = 128 + (R() - 0.5) * 120; bd[i] = bd[i + 1] = bd[i + 2] = v; bd[i + 3] = 255; }
  b.putImageData(bi, 0, 0); b.globalAlpha = 0.5; b.filter = 'blur(0.8px)'; b.drawImage(bc, 0, 0); b.filter = 'none'; b.globalAlpha = 1;
  const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.wrapS = tex.wrapT = THREE.RepeatWrapping; tex.anisotropy = 8;
  const bt = new THREE.CanvasTexture(bc); bt.wrapS = bt.wrapT = THREE.RepeatWrapping;
  return (CLAYM = new THREE.MeshLambertMaterial({ map: tex, bumpMap: bt, bumpScale: 0.8 }));
}

// =====================================================================
// 5. はにわの銅像（花だんの中の 3 段の台座・銘板「はにわ」・素焼きの土色の大きなはにわ：くりぬいた顔の穴 3 つ・鼻・帽子とみずら・踊る腕・突帯）
// =====================================================================
export function makeHaniwa() {
  const g = new THREE.Group();
  const ST = 0xc9c3b5, ST2 = 0xb3ad9f, BR = 0xa8763c, BR2 = 0x8a5e2c, HOLE = 0x24160a, SOIL = 0x5a3e28;
  // 花だん：ふち石・土・花・まるい植えこみ
  for (const s of [-1, 1]) { V(g, -2.6, 2.6, 0, 0.35, s * 2.25, s * 2.6, ST2); V(g, s * 2.25, s * 2.6, 0, 0.35, -2.25, 2.25, ST2); }
  for (const s of [-1, 1]) { V(g, -2.25, 2.25, 0, 0.2, s * 1.55, s * 2.25, SOIL); V(g, s * 1.55, s * 2.25, 0, 0.2, -1.55, 1.55, SOIL); }
  const cols = [0xe8504a, 0xf2c23a, 0xf7f2ea, 0xd070c0, 0xf08a3a, 0x6a8ae0];
  let k = 0;
  for (let i = 0; i < 14; i++) for (const r of [1.75, 2.05]) for (let side = 0; side < 4; side++) {
    const t = -1.95 + i * 0.3; if (Math.abs(t) > 1.6) continue;
    const [px, pz] = [[t, r], [t, -r], [r, t], [-r, t]][side];
    C(g, 0.022, 0.022, 0.22, 0x3f7a2c, px, 0.31, pz, 4); S(g, 0.07, cols[(k++) % cols.length], px, 0.44, pz, 1, 0.8, 1, 8); S(g, 0.06, 0x4f9a3e, px + 0.05, 0.25, pz, 1.2, 0.6, 1, 6);
  }
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) S(g, 0.33, 0x4a8f3a, sx * 1.9, 0.48, sz * 1.9, 1, 0.95, 1, 12);
  // 台座（下の段・中の段・台・軒・青銅の板）
  V(g, -1.55, 1.55, 0, 0.5, -1.55, 1.55, ST2);
  V(g, -1.3, 1.3, 0.5, 0.85, -1.3, 1.3, ST);
  V(g, -1.1, 1.1, 0.85, 1.05, -1.1, 1.1, ST2);
  V(g, -0.95, 0.95, 1.05, 3.0, -0.95, 0.95, ST);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) V(g, sx * 0.95 - 0.08, sx * 0.95 + 0.08, 1.05, 3.0, sz * 0.95 - 0.08, sz * 0.95 + 0.08, ST2);
  V(g, -1.12, 1.12, 3.0, 3.18, -1.12, 1.12, ST2); V(g, -1.24, 1.24, 3.18, 3.34, -1.24, 1.24, ST);
  V(g, -1.02, 1.02, 3.34, 3.44, -1.02, 1.02, 0x8d8b86); // はにわを載せる石の板
  sign(g, 'はにわ', 1.5, 0.62, { bg: BR2, frame: 0xc89a50, fg: 0xf6dca0, side: 0x3a2410, k: 0.86, fw: 0.08 }, 0, 2.1, 0.95);
  // はにわ（古墳の人物埴輪・踊る埴輪）。素焼きの土（色むらと細かい凹凸）・ろくろ形の円筒の胴と突帯・
  //   くりぬいた穴の平たい顔・小さく出た鼻・帽子とみずら・細い棒を曲げた腕（片手を上・片手を下）。台座の上で大きめに（1.2 倍）
  const CLAY = clayMat();
  const y0 = 3.44, F = grp(g, 0, y0, 0); F.scale.setScalar(1.2);
  // 可愛い埴輪：大きめの丸い卵形の頭・ずんぐりした胴（ちびっこ寄り）。胴〜肩〜首〜頭を 1 つのろくろの形で（つなぎ目なし・板を重ねない）。
  //   裾に突帯 2 本・腰に 1 本。首は太く短く、肩へなめらかに広がる
  const RB = 0.62, band2 = (y) => [[RB, y], [RB + 0.045, y + 0.015], [RB + 0.045, y + 0.07], [RB, y + 0.085]];
  const HEAD = [[RB, 1.38], [0.6, 1.48], [0.555, 1.56], [0.49, 1.63], [0.45, 1.69], [0.44, 1.75], [0.455, 1.81], [0.51, 1.89], [0.565, 1.99], [0.6, 2.13], [0.612, 2.32]];
  for (let k = 1; k <= 26; k++) { const t = k / 26, y = 2.32 + 0.64 * Math.sin(t * Math.PI / 2); HEAD.push([Math.max(0.001, 0.612 * Math.cos(t * Math.PI / 2)), y]); } // 頭の上は丸い卵形（角ばらない）
  const prof = [[0.001, 0], [RB, 0], ...band2(0.12), ...band2(0.34), ...band2(0.98), ...HEAD];
  const rAt = (y) => { for (let i = 1; i < HEAD.length; i++) { const [r0, a] = HEAD[i - 1], [r1, b] = HEAD[i]; if (y <= b) return r0 + (r1 - r0) * (y - a) / (b - a); } return 0; };
  // 顔：頭の前を少しだけ平らにした卵形の面（上下へは頭の丸みにそって曲がる）
  const YC = 2.32, ZF = 0.5, zfAt = (y) => y < 1.85 ? 9 : ZF + 0.9 * (y - YC) ** 2, dzdy = (y) => 1.8 * (y - YC);
  const halfW = (y) => Math.sqrt(Math.max(0, rAt(y) ** 2 - zfAt(y) ** 2));
  const HOLES = [[-0.18, 2.4, 0.088, 0.088], [0.18, 2.4, 0.088, 0.088]]; // 丸い目（少し離す）
  const MY = 2.19; // にっこり形の口（三日月の穴）
  { // 頭の部分は点を細かく足す（平らにした面のふちがなめらかになるように）
    const pts = []; for (const p of prof) { if (p[1] > 1.8 && pts.length && pts[pts.length - 1][1] >= 1.8) { const [, ya] = pts[pts.length - 1]; for (let y = ya + 0.025; y < p[1] - 0.005; y += 0.025) pts.push([rAt(y), y]); } pts.push(p); }
    const lg = new THREE.LatheGeometry(pts.map(([r, y]) => new THREE.Vector2(r, y)), 112), uv = lg.attributes.uv, ps = lg.attributes.position;
    lg.rotateY(Math.PI); // ろくろのつなぎ目を後ろへ
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 4, ps.getY(i) * 1.2); // 土の絵を高さにそって均等に（縦すじにしない）
    // 前に出る所を顔の面に押しつけて平らにする。全部押しつけた三角は外して、そこに穴のあいた顔の壁をはめる
    const cut = []; for (let i = 0; i < ps.count; i++) { const zf = zfAt(ps.getY(i)); cut.push(ps.getZ(i) > zf + 0.003); if (ps.getZ(i) > zf) ps.setZ(i, zf); }
    const idx = lg.index.array, keep = []; for (let i = 0; i < idx.length; i += 3) if (!(cut[idx[i]] && cut[idx[i + 1]] && cut[idx[i + 2]])) keep.push(idx[i], idx[i + 1], idx[i + 2]);
    lg.setIndex(keep); lg.computeVertexNormals();
    add(F, lg, CLAY);
  }
  const bendTo = (geo, dz) => { const pa = geo.attributes.position; for (let i = 0; i < pa.count; i++) pa.setZ(i, pa.getZ(i) + zfAt(pa.getY(i)) + dz); };
  { // 顔の壁：平らにした面の形そのまま（少しだけ大きく）・目 2 つと口 1 つが壁を貫く。壁の厚み 0.09 が穴のふちに見える
    const ys = []; for (let y = 1.9; y <= 3.0; y += 0.008) if (halfW(y) > 0.002) ys.push(y);
    const sp = new THREE.Shape(); ys.forEach((y, i) => (i ? sp.lineTo(halfW(y) + 0.01, y) : sp.moveTo(halfW(y) + 0.01, y)));
    for (let i = ys.length - 1; i >= 0; i--) sp.lineTo(-halfW(ys[i]) - 0.01, ys[i]);
    const back = new THREE.Shape(sp.getPoints());
    for (const [x, y, rx, ry] of HOLES) { const p = new THREE.Path(); p.absellipse(x, y, rx, ry, 0, Math.PI * 2, true); sp.holes.push(p); }
    { const p = new THREE.Path(); p.moveTo(-0.085, MY + 0.02); p.quadraticCurveTo(0, MY - 0.1, 0.085, MY + 0.02); p.quadraticCurveTo(0, MY - 0.035, -0.085, MY + 0.02); sp.holes.push(p); }
    const T = 0.09, fg = new THREE.ExtrudeGeometry(sp, { depth: T, bevelEnabled: false, curveSegments: 40 });
    const uv = fg.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 1.6, uv.getY(i) * 1.6);
    fg.computeVertexNormals(); const nm = fg.attributes.normal, v = new THREE.Vector3();
    for (let i = 0; i < nm.count; i++) { const nz = nm.getZ(i); if (Math.abs(nz) > 0.9) { v.set(0, -dzdy(fg.attributes.position.getY(i)), 1).normalize(); if (nz < 0) v.negate(); nm.setXYZ(i, v.x, v.y, v.z); } }
    bendTo(fg, -T + 0.004); add(F, fg, CLAY);
    // 頭の中は暗い（穴からのぞくと奥が黒っぽい）
    const dg = new THREE.ShapeGeometry(back); bendTo(dg, -T - 0.05);
    F.add(new THREE.Mesh(dg, new THREE.MeshBasicMaterial({ color: 0x1e0f07 })));
    // 穴のまわりの土のふち（指でならしたような低いもり上がり）
    for (const [x, y, rx, ry] of HOLES) {
      const rs = new THREE.Shape(); rs.absellipse(0, 0, rx + 0.03, ry + 0.03, 0, Math.PI * 2, false);
      const hp = new THREE.Path(); hp.absellipse(0, 0, rx, ry, 0, Math.PI * 2, true); rs.holes.push(hp);
      const rg = new THREE.ExtrudeGeometry(rs, { depth: 0.012, bevelEnabled: true, bevelThickness: 0.012, bevelSize: 0.01, bevelSegments: 2, curveSegments: 32 });
      const m = add(F, rg, CLAY); m.position.set(x, y, zfAt(y) + 0.002); m.rotation.x = -Math.atan(dzdy(y));
    }
    // ほっぺ：素焼きの色の中にうっすら赤み
    for (const s of [-1, 1]) { const y = 2.25, ck = new THREE.Mesh(new THREE.CircleGeometry(0.075, 24), new THREE.MeshLambertMaterial({ color: 0xe86a5a, transparent: true, opacity: 0.5, depthWrite: false }));
      ck.position.set(s * 0.26, y, zfAt(y) + 0.006); ck.rotation.x = -Math.atan(dzdy(y)); ck.scale.set(1.05, 0.8, 1); F.add(ck); }
  }
  // 鼻（顔の面から小さく出る丸い出っぱり）
  S(F, 0.042, CLAY, 0, 2.29, zfAt(2.29) + 0.005, 0.85, 1.2, 0.7, 12);
  // みずら：頭の横から下へ垂れる 8 の字の髪の束（上の輪・下の輪・むすび目）。前から見て 8 の字
  for (const s of [-1, 1]) {
    const xa = s * 0.64;
    const t1 = add(F, new THREE.TorusGeometry(0.075, 0.04, 10, 22), CLAY); t1.position.set(xa, 2.4, 0.02); t1.scale.set(1, 1.15, 1);
    const t2 = add(F, new THREE.TorusGeometry(0.09, 0.044, 10, 22), CLAY); t2.position.set(xa + s * 0.01, 2.19, 0.02); t2.scale.set(1, 1.15, 1);
    C(F, 0.05, 0.05, 0.07, CLAY, xa + s * 0.004, 2.295, 0.02, 12); // むすび目
    S(F, 0.07, CLAY, s * 0.59, 2.52, 0.0, 1, 1.2, 0.9, 12); // 頭とつなぐ根もと
  }
  // 腕：短く丸い先。付け根は太く肩になじみ、先へ細くなる。右（見る人の右）は元気に手を振り、左はひじを曲げて下へ
  const arm = (pts) => {
    const cv = new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p))), TS = 32, RS = 12;
    const tg = new THREE.TubeGeometry(cv, TS, 0.095, RS), pa = tg.attributes.position, c = new THREE.Vector3(), v = new THREE.Vector3();
    for (let i = 0; i <= TS; i++) { const u = i / TS, f = 1 + 0.9 * Math.max(0, 1 - u / 0.35) ** 2; cv.getPointAt(u, c); for (let j = 0; j <= RS; j++) { const k = i * (RS + 1) + j; v.fromBufferAttribute(pa, k).sub(c).multiplyScalar(f).add(c); pa.setXYZ(k, v.x, v.y, v.z); } }
    tg.computeVertexNormals(); add(F, tg, CLAY); S(F, 0.115, CLAY, ...pts[pts.length - 1], 1, 1, 1, 14); // 丸い手
    S(F, 0.2, CLAY, pts[0][0] * 1.12, pts[0][1], pts[0][2], 0.7, 1, 0.9, 14); // 肩のふくらみ（胴になじむ）
  };
  arm([[0.5, 1.3, 0], [0.74, 1.38, 0.04], [0.88, 1.58, 0.08], [0.93, 1.82, 0.1], [0.98, 2.0, 0.1]]);
  arm([[-0.5, 1.26, 0], [-0.74, 1.18, 0.05], [-0.84, 1.0, 0.1], [-0.82, 0.84, 0.13]]);
  // 前の飛び石
  for (const [z, x] of [[3.0, 0.1], [3.75, -0.1], [4.5, 0.08]]) V(g, x - 0.45, x + 0.45, 0, 0.08, z - 0.3, z + 0.3, 0xb8b2a4);
  return g;
}

// =====================================================================
// 6. 劇場（映画館）：赤い館にクリーム色の正面（まん中が丸いアーチ）・フィルムのリール・「えいがかん」・電球のならぶ大ひさし「ただいま上映中」・
//    ガラスの入口「入口」・きっぷ売り場・売店・ポスター 2 枚・赤いじゅうたんと金のポール・丸い屋根
// =====================================================================
function posterTex(kind) {
  const cv = document.createElement('canvas'); cv.width = 256; cv.height = 384; const c = cv.getContext('2d');
  if (kind === 0) {
    const gr = c.createLinearGradient(0, 0, 0, 384); gr.addColorStop(0, '#1d2a5a'); gr.addColorStop(1, '#5a3a8a'); c.fillStyle = gr; c.fillRect(0, 0, 256, 384);
    c.fillStyle = '#fff6c0'; for (let i = 0; i < 30; i++) c.fillRect((i * 97) % 256, (i * 53) % 220, 3, 3);
    c.beginPath(); c.arc(180, 80, 34, 0, Math.PI * 2); c.fill(); c.fillStyle = '#1d2a5a'; c.beginPath(); c.arc(166, 70, 30, 0, Math.PI * 2); c.fill();
    c.fillStyle = '#2a1a3a'; c.beginPath(); c.moveTo(0, 300); c.quadraticCurveTo(80, 230, 160, 280); c.quadraticCurveTo(210, 250, 256, 270); c.lineTo(256, 384); c.lineTo(0, 384); c.fill();
    c.fillStyle = '#f2c23a'; c.fillRect(90, 250, 14, 30); c.beginPath(); c.arc(97, 244, 9, 0, Math.PI * 2); c.fill();
  } else {
    const gr = c.createLinearGradient(0, 0, 0, 384); gr.addColorStop(0, '#7fd0f0'); gr.addColorStop(1, '#2a7ab8'); c.fillStyle = gr; c.fillRect(0, 0, 256, 384);
    c.fillStyle = '#ffe680'; c.beginPath(); c.arc(60, 70, 30, 0, Math.PI * 2); c.fill();
    c.fillStyle = '#1f5f9a'; c.beginPath(); c.moveTo(0, 250); for (let x = 0; x <= 256; x += 32) c.quadraticCurveTo(x + 16, 230, x + 32, 250); c.lineTo(256, 384); c.lineTo(0, 384); c.fill();
    c.fillStyle = '#8a5a32'; c.beginPath(); c.moveTo(70, 230); c.lineTo(190, 230); c.lineTo(170, 260); c.lineTo(90, 260); c.fill();
    c.fillStyle = '#ffffff'; c.beginPath(); c.moveTo(130, 120); c.lineTo(130, 225); c.lineTo(80, 225); c.fill(); c.fillRect(128, 115, 4, 115);
  }
  const title = kind === 0 ? 'ほしのたび' : 'うみのぼうけん';
  c.fillStyle = 'rgba(0,0,0,0.45)'; c.fillRect(0, 316, 256, 52);
  let fs = 34; c.font = `900 ${fs}px ${FONT}`; while (c.measureText(title).width > 230) { fs -= 2; c.font = `900 ${fs}px ${FONT}`; }
  c.fillStyle = '#fff'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(title, 128, 343);
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; return t;
}
export function makeTheater() {
  const g = new THREE.Group();
  const w = 11, d = 9, F = d / 2, FH = 0.4, h = 6.2;
  const RED = 0xb8453f, RED2 = 0x8e2f2c, CREAM = 0xf3e6c8, CREAM2 = 0xe2d2ae, GOLD = 0xe2b64a, ROOF = 0x46707a, ST = 0x9a958c, BULB = MG(0xfff1b8, 0.95);
  base(g, w, d, FH, 'theater');
  V(g, -w / 2, w / 2, FH, h, -F, F, RED);
  for (const sx of [-1, 1]) for (const z of [-3.85, -0.5, 2.6]) { V(g, sx * w / 2 - sx * 0.01, sx * (w / 2 + 0.25), FH, h - 0.3, z - 0.25, z + 0.25, CREAM); V(g, sx * w / 2, sx * (w / 2 + 0.32), FH, FH + 0.3, z - 0.32, z + 0.32, CREAM2); }
  V(g, -w / 2 - 0.3, w / 2 + 0.3, h - 0.3, h, -F - 0.3, F, CREAM);
  { const R = w / 2 + 0.3, rg = new THREE.CylinderGeometry(R, R, d + 0.3, 32, 1, false, Math.PI / 2, Math.PI); rg.rotateX(Math.PI / 2); rg.scale(1, 0.22, 1); add(g, rg, ROOF).position.set(0, h, -0.15);
    for (const z of [-3.2, -0.8, 1.6]) V(g, -0.4, 0.4, h + 1.0, h + 1.65, z - 0.4, z + 0.4, 0x6a8a90), V(g, -0.5, 0.5, h + 1.65, h + 1.75, z - 0.5, z + 0.5, 0x3a5a60); }
  // 横の出口（右）
  { const sd = door(g, 0, FH, 0, 1.9, 3.0, { col: RED2, frame: CREAM2 }); sd.position.set(w / 2, FH, -2.2); sd.rotation.y = Math.PI / 2; }
  // 正面の壁（まん中が丸いアーチ）
  const W2 = w / 2 + 0.4, FT = 7.6, AR = 2.4;
  const s = new THREE.Shape(); s.moveTo(-W2, 0); s.lineTo(W2, 0); s.lineTo(W2, FT); s.lineTo(AR, FT); s.absarc(0, FT, AR, 0, Math.PI, false); s.lineTo(-W2, FT); s.closePath();
  add(g, new THREE.ExtrudeGeometry(s, { depth: 0.6, bevelEnabled: false, curveSegments: 24 }), CREAM).position.set(0, FH, F);
  { const t = add(g, new THREE.TorusGeometry(AR, 0.16, 8, 32, Math.PI), CREAM2); t.position.set(0, FH + FT, F + 0.6); }
  for (const sx of [-1, 1]) V(g, sx * AR, sx * (W2 + 0.1), FH + FT - 0.05, FH + FT + 0.2, F - 0.05, F + 0.75, CREAM2);
  for (const sx of [-1, 1]) { const x = sx * (W2 - 0.35); V(g, x - 0.3, x + 0.3, FH, FH + FT - 0.05, F + 0.6, F + 0.8, RED2); V(g, x - 0.38, x + 0.38, FH + FT - 0.45, FH + FT - 0.05, F + 0.6, F + 0.88, CREAM2); V(g, x - 0.38, x + 0.38, FH, FH + 0.35, F + 0.6, F + 0.88, CREAM2); }
  // フィルムのリール
  { const cy = FH + FT + 1.0; disc(g, 0.95, 0.14, 0x3a3a42, 0, cy, F + 0.6, 32); disc(g, 0.82, 0.04, 0x9aa0a8, 0, cy, F + 0.74, 32);
    for (let i = 0; i < 5; i++) { const a = i * Math.PI * 2 / 5 + Math.PI / 2; disc(g, 0.2, 0.03, 0x3a3a42, Math.cos(a) * 0.48, cy + Math.sin(a) * 0.48, F + 0.78, 16); }
    disc(g, 0.13, 0.08, GOLD, 0, cy, F + 0.78, 16);
    const film = new THREE.Shape(); film.moveTo(0.85, -0.5); film.quadraticCurveTo(1.6, -0.9, 1.55, -1.25); film.lineTo(1.35, -1.25); film.quadraticCurveTo(1.35, -0.95, 0.75, -0.66); film.closePath();
    add(g, new THREE.ExtrudeGeometry(film, { depth: 0.05, bevelEnabled: false }), 0x2a2a30).position.set(0, cy, F + 0.62); }
  sign(g, 'えいがかん', 6.0, 1.1, { bg: RED2, frame: GOLD, fg: 0xffe28a, side: 0x4a1a10, glow: true }, 0, 7.0, F + 0.6);
  // 大ひさし（クリーム・赤い縁・字・上に電球・下にあかり）と吊り棒
  // （奥行きは浅め：下のきっぷ売り場・売店の札とポスターがかくれないように）
  const MZ = F + 2.5;
  V(g, -3.6, 3.6, 4.3, 4.85, F + 0.6, MZ, CREAM);
  V(g, -3.7, 3.7, 4.25, 4.9, MZ, MZ + 0.15, RED2); for (const sx of [-1, 1]) V(g, sx * 3.6, sx * 3.7, 4.25, 4.9, F + 0.6, MZ, RED2);
  sign(g, 'ただいま上映中', 4.0, 0.5, { bg: 0x2a2a30, frame: GOLD, fg: 0xfff2b0, side: 0x553300, glow: true, fw: 0.08, depth: 0.12 }, 0, 4.575, MZ + 0.15);
  for (let x = -3.5; x <= 3.51; x += 0.35) S(g, 0.09, BULB, x, 4.97, MZ + 0.075, 1, 1, 1, 8);
  for (const sx of [-1, 1]) for (let z = F + 0.9; z < MZ; z += 0.35) S(g, 0.09, BULB, sx * 3.65, 4.97, z, 1, 1, 1, 8);
  for (const x of [-2.4, -0.8, 0.8, 2.4]) for (const z of [F + 1.3, F + 2.0]) S(g, 0.12, BULB, x, 4.3, z, 1, 0.5, 1, 10);
  for (const sx of [-1, 1]) { V(g, sx * 3.3 - 0.15, sx * 3.3 + 0.15, 6.05, 6.35, F + 0.6, F + 0.7, 0x3a3a40); rod(g, [sx * 3.3, 6.2, F + 0.65], [sx * 3.3, 4.85, MZ - 0.1], 0.05, 0x3a3a40, 6); }
  // 台（石段）と入口
  V(g, -W2, W2, 0, FH, F + 0.2, F + 3.4, ST);
  V(g, -3.0, 3.0, 0, FH / 2, F + 3.4, F + 3.9, sh(ST, 0.92));
  door(g, 0, FH, F + 0.6, 2.6, 3.0, { glass: true, frame: GOLD, leaf: RED2 });
  // 「入口」の札：大ひさしの下に吊るす（斜め上から見ても、ひさしの縁にかくれない高さ）
  for (const sx of [-1, 1]) rod(g, [sx * 0.5, 4.3, F + 2.35], [sx * 0.5, 3.65, F + 2.35], 0.02, 0x3a3a40, 4);
  sign(g, '入口', 1.3, 0.44, { bg: 0x2a2a30, frame: GOLD, fg: 0xffffff, side: 0x111111, fw: 0.07, depth: 0.1 }, 0, 3.45, F + 2.3);
  // きっぷ売り場（左）と売店（右）
  for (const sx of [-1, 1]) {
    const x0 = sx < 0 ? -3.65 : 2.15, x1 = x0 + 1.5, cx = (x0 + x1) / 2;
    const bp = grp(g, 0, 0, -0.25); // 前へ出すのは 0.75 だけ（ななめから見て、横のポスターをかくさない）
    V(bp, x0, x1, FH, FH + 3.2, F + 0.6, F + 1.6, RED);
    V(bp, x0 - 0.05, x1 + 0.05, FH, FH + 0.25, F + 0.6, F + 1.65, CREAM2);
    V(bp, x0 + 0.25, x1 - 0.25, FH + 1.25, FH + 2.2, F + 1.56, F + 1.62, GLASS_C);
    V(bp, x0 + 0.15, x1 - 0.15, FH + 2.2, FH + 2.3, F + 1.6, F + 1.72, GOLD); for (const xx of [x0 + 0.15, x1 - 0.25]) V(bp, xx, xx + 0.1, FH + 1.25, FH + 2.2, F + 1.6, F + 1.72, GOLD);
    V(bp, x0 + 0.1, x1 - 0.1, FH + 1.15, FH + 1.25, F + 1.6, F + 1.92, 0x6a4626);
    V(bp, x0 - 0.1, x1 + 0.1, FH + 3.2, FH + 3.4, F + 0.6, F + 1.72, CREAM);
    add(bp, new THREE.SphereGeometry(0.4, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2), GOLD).position.set(cx, FH + 3.4, F + 1.15);
    sign(bp, sx < 0 ? 'きっぷ' : 'ばいてん', 1.24, 0.46, { bg: CREAM, frame: GOLD, fg: RED2, side: 0x4a1a10, fw: 0.07, depth: 0.1 }, cx, FH + 2.6, F + 1.6);
    if (sx > 0) { V(bp, cx - 0.17, cx + 0.17, FH + 1.25, FH + 1.61, F + 1.62, F + 1.9, 0xffffff); for (const xx of [-0.1, 0.04]) V(bp, cx + xx, cx + xx + 0.06, FH + 1.25, FH + 1.61, F + 1.9, F + 1.91, 0xd8342c); for (let i = 0; i < 7; i++) S(bp, 0.07, 0xfff0b0, cx - 0.12 + (i % 4) * 0.08, FH + 1.65 + Math.floor(i / 4) * 0.06, F + 1.7 + (i % 3) * 0.06, 1, 1, 1, 6); }
    else { V(bp, cx - 0.2, cx + 0.2, FH + 1.25, FH + 1.27, F + 1.66, F + 1.88, 0xfaf4e6); }
  }
  // ポスター（枠・絵・上のあかり）
  for (const sx of [-1, 1]) {
    const x = sx * 4.6, y = 2.6, pw = 1.0, ph = 1.55;
    const fr = M(GOLD), pm = new THREE.MeshLambertMaterial({ map: posterTex(sx < 0 ? 0 : 1) });
    const p = new THREE.Mesh(new THREE.BoxGeometry(pw, ph, 0.08), [fr, fr, fr, fr, pm, fr]); p.position.set(x, y, F + 0.64); p.castShadow = true; g.add(p);
    V(g, x - pw / 2 - 0.12, x + pw / 2 + 0.12, y + ph / 2, y + ph / 2 + 0.12, F + 0.6, F + 0.78, GOLD); V(g, x - pw / 2 - 0.12, x + pw / 2 + 0.12, y - ph / 2 - 0.12, y - ph / 2, F + 0.6, F + 0.78, GOLD);
    V(g, x - pw / 2 - 0.12, x - pw / 2, y - ph / 2, y + ph / 2, F + 0.6, F + 0.78, GOLD); V(g, x + pw / 2, x + pw / 2 + 0.12, y - ph / 2, y + ph / 2, F + 0.6, F + 0.78, GOLD);
    rod(g, [x, 3.9, F + 0.6], [x, 3.9, F + 1.05], 0.035, 0x3a3a40, 6); const sd = add(g, new THREE.ConeGeometry(0.2, 0.2, 10, 1, true), new THREE.MeshLambertMaterial({ color: 0x3a3a40, side: THREE.DoubleSide })); sd.position.set(x, 3.85, F + 1.1); S(g, 0.08, BULB, x, 3.78, F + 1.1, 1, 1, 1, 8);
  }
  // 赤いじゅうたん・金のポールと赤いロープ
  V(g, -1.4, 1.4, FH, FH + 0.03, F + 0.6, F + 3.4, 0xc8282a); V(g, -1.4, 1.4, FH / 2, FH / 2 + 0.03, F + 3.4, F + 3.9, 0xc8282a);
  for (const sx of [-1, 1]) { const zs = [F + 1.95, F + 2.6, F + 3.25]; for (const z of zs) { C(g, 0.16, 0.18, 0.05, GOLD, sx * 1.7, FH + 0.025, z, 12); C(g, 0.04, 0.04, 0.9, GOLD, sx * 1.7, FH + 0.5, z, 8); S(g, 0.07, GOLD, sx * 1.7, FH + 0.98, z, 1, 1, 1, 8); }
    for (let i = 0; i < 2; i++) { const a = zs[i], b = zs[i + 1], m = (a + b) / 2; rod(g, [sx * 1.7, FH + 0.9, a], [sx * 1.7, FH + 0.78, m], 0.03, 0xc8282a, 6); rod(g, [sx * 1.7, FH + 0.78, m], [sx * 1.7, FH + 0.9, b], 0.03, 0xc8282a, 6); } }
  pot(g, -5.3, FH, F + 2.9, 0.85, 0xf06a7a); pot(g, 5.3, FH, F + 2.9, 0.85, 0xf06a7a);
  return g;
}

// =====================================================================
// 5'. はにわの銅像の 5 案（A 昔ながらの踊る埴輪・B ちびキャラ・C 親子と犬・D 丸い武人・E ゆるキャラ）。台座は共通。
//   どれも：素焼きの土色・胴〜首〜頭を 1 つのろくろ形（顔は頭と一体。板を貼らない・頭の前を平らに切らない）・
//   目と口は頭の壁を貫く穴（穴の内側の壁は奥へ暗く・ふちに土のもり上がり・奥はまっ暗）・円筒の胴と突帯・みずら
// =====================================================================
function haniwaPedestal(g) {
  const ST = 0xc9c3b5, ST2 = 0xb3ad9f, BR2 = 0x8a5e2c, SOIL = 0x5a3e28;
  for (const s of [-1, 1]) { V(g, -2.6, 2.6, 0, 0.35, s * 2.25, s * 2.6, ST2); V(g, s * 2.25, s * 2.6, 0, 0.35, -2.25, 2.25, ST2); }
  for (const s of [-1, 1]) { V(g, -2.25, 2.25, 0, 0.2, s * 1.55, s * 2.25, SOIL); V(g, s * 1.55, s * 2.25, 0, 0.2, -1.55, 1.55, SOIL); }
  const cols = [0xe8504a, 0xf2c23a, 0xf7f2ea, 0xd070c0, 0xf08a3a, 0x6a8ae0];
  let k = 0;
  for (let i = 0; i < 14; i++) for (const r of [1.75, 2.05]) for (let side = 0; side < 4; side++) {
    const t = -1.95 + i * 0.3; if (Math.abs(t) > 1.6) continue;
    const [px, pz] = [[t, r], [t, -r], [r, t], [-r, t]][side];
    C(g, 0.022, 0.022, 0.22, 0x3f7a2c, px, 0.31, pz, 4); S(g, 0.07, cols[(k++) % cols.length], px, 0.44, pz, 1, 0.8, 1, 8); S(g, 0.06, 0x4f9a3e, px + 0.05, 0.25, pz, 1.2, 0.6, 1, 6);
  }
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) S(g, 0.33, 0x4a8f3a, sx * 1.9, 0.48, sz * 1.9, 1, 0.95, 1, 12);
  V(g, -1.55, 1.55, 0, 0.5, -1.55, 1.55, ST2);
  V(g, -1.3, 1.3, 0.5, 0.85, -1.3, 1.3, ST);
  V(g, -1.1, 1.1, 0.85, 1.05, -1.1, 1.1, ST2);
  V(g, -0.95, 0.95, 1.05, 3.0, -0.95, 0.95, ST);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) V(g, sx * 0.95 - 0.08, sx * 0.95 + 0.08, 1.05, 3.0, sz * 0.95 - 0.08, sz * 0.95 + 0.08, ST2);
  V(g, -1.12, 1.12, 3.0, 3.18, -1.12, 1.12, ST2); V(g, -1.24, 1.24, 3.18, 3.34, -1.24, 1.24, ST);
  V(g, -1.02, 1.02, 3.34, 3.44, -1.02, 1.02, 0x8d8b86); // はにわを載せる石の板
  sign(g, 'はにわ', 1.5, 0.62, { bg: BR2, frame: 0xc89a50, fg: 0xf6dca0, side: 0x3a2410, k: 0.86, fw: 0.08 }, 0, 2.1, 0.95);
  for (const [z, x] of [[3.0, 0.1], [3.75, -0.1], [4.5, 0.08]]) V(g, x - 0.45, x + 0.45, 0, 0.08, z - 0.3, z + 0.3, 0xb8b2a4);
}
// 胴の形（裾〜肩〜首）：R=太さ・H=肩の始まり・bands=突帯の高さ・neckR/neckY=首・bulge=まん中のふくらみ
function hwBody(R, H, bands, neckR, neckY, bulge = 0) {
  const rb = (y) => R + bulge * Math.sin(Math.PI * Math.min(1, Math.max(0, y / H)));
  const pts = [[0.001, 0], [R, 0]]; let y = 0;
  for (const b of [...bands].sort((p, q) => p - q)) {
    for (let t = y + 0.08; t < b - 0.02; t += 0.08) pts.push([rb(t), t]);
    const r = rb(b); pts.push([r, b], [r + 0.045, b + 0.015], [r + 0.045, b + 0.07], [r, b + 0.085]); y = b + 0.085;
  }
  for (let t = y + 0.08; t < H; t += 0.08) pts.push([rb(t), t]);
  pts.push([rb(H), H]);
  for (let k = 1; k <= 16; k++) { const u = k / 16; pts.push([rb(H) - (rb(H) - neckR) * (1 - Math.cos(u * Math.PI)) / 2, H + (neckY - H) * u]); } // 肩はなめらかな S 字で首へ（折れ目なし）
  return pts;
}
// 頭の形：首（yb・rN）から丸くふくらみ（いちばん太い所 R は高さの k の所）、上は丸い卵形
function hwHead(yb, rN, R, H, k = 0.42) {
  const pts = [[rN, yb]], ym = yb + H * k, Hu = H - H * k;
  for (let i = 1; i <= 26; i++) { const t = i / 26; pts.push([rN + (R - rN) * (1 - Math.cos(t * Math.PI)) / 2, yb + (ym - yb) * t]); } // 首からなめらかにふくらむ（あごに折れ目なし）
  for (let i = 1; i <= 34; i++) { const u = i / 34; pts.push([Math.max(0.001, R * Math.cos(u * Math.PI / 2)), ym + Hu * Math.sin(u * Math.PI / 2)]); }
  return pts;
}
const ellPts = (x, y, rx, ry, n = 44) => Array.from({ length: n }, (_, i) => { const a = (i / n) * Math.PI * 2; return [x + rx * Math.cos(a), y + ry * Math.sin(a)]; });
// にっこり口（三日月）：下のふち（ふかさ d1）と上のふち（d2）
const smilePts = (x, y, w, d1, d2, n = 18) => {
  const q = (t, d) => [x - w * (1 - t) ** 2 + w * t * t, y * ((1 - t) ** 2 + t * t) + (y - d) * 2 * t * (1 - t)];
  const p = []; for (let i = 0; i <= n; i++) p.push(q(i / n, d1)); for (let i = n - 1; i >= 1; i--) p.push(q(i / n, d2)); return p;
};
const inPoly = (P, x, y) => { let c = false; for (let i = 0, j = P.length - 1; i < P.length; j = i++) { const [xi, yi] = P[i], [xj, yj] = P[j]; if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c; } return c; };
let HW_DARK, HW_WALL, HW_BLUSH;
// 1 体のはにわ。o: prof（[r,y] 裾から頭のてっぺんまで）・hy0（頭の始まり）・zs（頭の前後の厚みの割合）・
//   eyes [[x,y,rx,ry]]・mouth {kind:'smile',y,w,d1,d2} か {y,rx,ry}・nose [y,大きさ]・cheeks [y,x]・mizura {y1,y2,k}・arms [[点…]]・armR・tipR
function haniwaFigure(par, o) {
  const CLAY = clayMat(), F = grp(par, o.x || 0, o.y || 0, o.z || 0, o.ry || 0); F.scale.setScalar(o.s || 1);
  HW_DARK ||= new THREE.MeshBasicMaterial({ color: 0x160a04, side: THREE.DoubleSide });
  HW_WALL ||= new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
  HW_BLUSH ||= new THREE.MeshLambertMaterial({ color: 0xe8705e, transparent: true, opacity: 0.5, depthWrite: false });
  const P = o.prof, ZS = o.zs ?? 0.88, HY0 = o.hy0;
  const rAt = (y) => { if (y <= P[1][1]) return P[1][0]; for (let i = 2; i < P.length; i++) { const [r0, a] = P[i - 1], [r1, b] = P[i]; if (y <= b) return b - a < 1e-6 ? r1 : r0 + ((r1 - r0) * (y - a)) / (b - a); } return 0; };
  const zsAt = (y) => (y <= HY0 ? 1 : y >= HY0 + 0.2 ? ZS : 1 - ((1 - ZS) * (y - HY0)) / 0.2);
  const surfZ = (x, y) => Math.sqrt(Math.max(0, rAt(y) ** 2 - x * x)) * zsAt(y);
  const holes = (o.eyes || []).map(([x, y, rx, ry]) => ({ p: ellPts(x, y, rx, ry), lip: o.lip ?? 0.026 }));
  if (o.mouth) holes.push({ p: o.mouth.kind === 'smile' ? smilePts(o.mouth.x || 0, o.mouth.y, o.mouth.w, o.mouth.d1, o.mouth.d2) : ellPts(o.mouth.x || 0, o.mouth.y, o.mouth.rx, o.mouth.ry), lip: o.mouth.lip ?? 0.02 });
  // 胴〜首〜頭（つなぎ目は後ろへ）。穴の所の三角を外す
  const lg = new THREE.LatheGeometry(P.map(([r, y]) => new THREE.Vector2(r, y)), o.seg || 220); lg.rotateY(Math.PI);
  const ps = lg.attributes.position, uv = lg.attributes.uv;
  for (let i = 0; i < ps.count; i++) { uv.setXY(i, uv.getX(i) * 4, ps.getY(i) * 1.2); ps.setZ(i, ps.getZ(i) * zsAt(ps.getY(i))); }
  if (holes.length) {
    const idx = lg.index.array, keep = [];
    for (let i = 0; i < idx.length; i += 3) {
      let cx = 0, cy = 0, cz = 0; for (let k = 0; k < 3; k++) { cx += ps.getX(idx[i + k]); cy += ps.getY(idx[i + k]); cz += ps.getZ(idx[i + k]); }
      cx /= 3; cy /= 3; cz /= 3;
      if (cz > 0 && holes.some((h) => inPoly(h.p, cx, cy))) continue;
      keep.push(idx[i], idx[i + 1], idx[i + 2]);
    }
    lg.setIndex(keep);
  }
  lg.computeVertexNormals(); add(F, lg, CLAY);
  // 穴：内側の壁（ふちは土色→奥ほど暗い）・奥のまっ暗なふた・ふちの土のもり上がり
  const DEP = 0.1, cF = new THREE.Color(0xb0602f), cB = new THREE.Color(0x2a1408);
  for (const h of holes) {
    const n = h.p.length, pos = [], col = [], ind = [];
    for (const [x, y] of h.p) { const z = surfZ(x, y); pos.push(x, y, z + 0.004, x, y, z - DEP); col.push(cF.r, cF.g, cF.b, cB.r, cB.g, cB.b); }
    for (let i = 0; i < n; i++) { const a = 2 * i, b = 2 * ((i + 1) % n); ind.push(a, b, a + 1, b, b + 1, a + 1); }
    const wg = new THREE.BufferGeometry(); wg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); wg.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); wg.setIndex(ind); wg.computeVertexNormals();
    F.add(new THREE.Mesh(wg, HW_WALL));
    const sg = new THREE.ShapeGeometry(new THREE.Shape(h.p.map(([x, y]) => new THREE.Vector2(x, y)))), pa = sg.attributes.position;
    for (let i = 0; i < pa.count; i++) pa.setZ(i, surfZ(pa.getX(i), pa.getY(i)) - DEP + 0.002);
    F.add(new THREE.Mesh(sg, HW_DARK));
    const cv = new THREE.CatmullRomCurve3(h.p.map(([x, y]) => new THREE.Vector3(x, y, surfZ(x, y))), true);
    add(F, new THREE.TubeGeometry(cv, n * 3, h.lip, 8, true), CLAY);
  }
  if (o.nose) { const [ny, ns] = o.nose; S(F, ns, CLAY, 0, ny, surfZ(0, ny) + 0.004, 0.85, 1.15, 0.7, 12); }
  if (o.cheeks) { const [cy, cx] = o.cheeks; for (const s of [-1, 1]) { const x = s * cx, z = surfZ(x, cy), m = S(F, 0.075, HW_BLUSH, x, cy, z, 1.1, 0.75, 0.25, 18); m.rotation.y = Math.atan2(x, z / zsAt(cy) ** 2); m.castShadow = false; } }
  if (o.mizura) { // 頭の横から下へ垂れる 8 の字の髪の束
    const { y1, y2, k = 1 } = o.mizura;
    for (const s of [-1, 1]) {
      const x1 = s * (rAt(y1) + 0.02 * k), x2 = s * (rAt(y2) + 0.03 * k);
      const t1 = add(F, new THREE.TorusGeometry(0.075 * k, 0.04 * k, 10, 22), CLAY); t1.position.set(x1, y1, 0.02); t1.scale.set(1, 1.15, 1);
      const t2 = add(F, new THREE.TorusGeometry(0.09 * k, 0.044 * k, 10, 22), CLAY); t2.position.set(x2, y2, 0.02); t2.scale.set(1, 1.15, 1);
      const ya = y1 - 0.126 * k, yb = y2 + 0.148 * k, ym = (ya + yb) / 2; C(F, 0.05 * k, 0.05 * k, Math.max(0.05, ya - yb + 0.06), CLAY, (x1 + x2) / 2, ym, 0.02, 12); // むすび目
      S(F, 0.07 * k, CLAY, s * (rAt(y1 + 0.12 * k) - 0.02), y1 + 0.12 * k, 0, 1, 1.2, 0.9, 12); // 頭とつなぐ根もと
    }
  }
  for (const pts of o.arms || []) { // 腕：付け根は太く肩になじみ、先へ細く、先は丸い手
    const cv = new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p))), TS = 32, RS = 12;
    const tg = new THREE.TubeGeometry(cv, TS, o.armR || 0.09, RS), pa = tg.attributes.position, c = new THREE.Vector3(), v = new THREE.Vector3();
    for (let i = 0; i <= TS; i++) { const u = i / TS, f = 1 + 0.9 * Math.max(0, 1 - u / 0.35) ** 2; cv.getPointAt(u, c); for (let j = 0; j <= RS; j++) { const kk = i * (RS + 1) + j; v.fromBufferAttribute(pa, kk).sub(c).multiplyScalar(f).add(c); pa.setXYZ(kk, v.x, v.y, v.z); } }
    tg.computeVertexNormals(); add(F, tg, CLAY);
    S(F, o.tipR || 0.1, CLAY, ...pts[pts.length - 1], 1, 1, 1, 14);
    S(F, (o.armR || 0.09) * 2.1, CLAY, pts[0][0] * 1.1, pts[0][1], pts[0][2], 0.7, 1, 0.9, 14); // 肩のふくらみ
  }
  return { F, rAt, surfZ, CLAY };
}
// 埴輪の犬（円筒の脚 4 本・胴・首輪と鈴・穴の目の丸い頭・鼻づら・立ち耳・巻いたしっぽ）。+z を向く
function haniwaDog(par, x, z, s = 1) {
  const CLAY = clayMat(), D = grp(par, x, 0, z); D.scale.setScalar(s);
  for (const lx of [-0.11, 0.11]) for (const lz of [-0.3, 0.2]) { C(D, 0.07, 0.08, 0.44, CLAY, lx, 0.22, lz, 14); const t = add(D, new THREE.TorusGeometry(0.08, 0.018, 6, 18), CLAY); t.rotation.x = Math.PI / 2; t.position.set(lx, 0.05, lz); }
  const body = C(D, 0.18, 0.18, 0.62, CLAY, 0, 0.56, -0.05, 22); body.rotation.x = Math.PI / 2;
  S(D, 0.18, CLAY, 0, 0.56, -0.36, 1, 1, 0.8, 18); S(D, 0.18, CLAY, 0, 0.56, 0.26, 1, 1, 0.8, 18);
  // 頭（まるい玉。ろくろ形で、目は穴）
  const R = 0.2, CY = 0.8, prof = []; for (let i = 0; i <= 24; i++) { const a = (i / 24) * Math.PI; prof.push([Math.max(0.001, R * Math.sin(a)), CY - R * Math.cos(a)]); }
  haniwaFigure(D, { prof, hy0: 0, zs: 1, z: 0.3, eyes: [[-0.075, 0.86, 0.038, 0.034], [0.075, 0.86, 0.038, 0.034]], lip: 0.014, seg: 200 });
  const sn = C(D, 0.075, 0.095, 0.16, CLAY, 0, 0.75, 0.3 + 0.2, 14); sn.rotation.x = Math.PI / 2; S(D, 0.035, 0x3a2414, 0, 0.77, 0.3 + 0.28, 1, 0.8, 0.7, 10);
  for (const sx of [-1, 1]) { const e = C(D, 0.0, 0.065, 0.16, CLAY, sx * 0.11, 0.98, 0.28, 10); e.rotation.z = -sx * 0.35; }
  const nk = add(D, new THREE.TorusGeometry(0.15, 0.025, 8, 24), CLAY); nk.position.set(0, 0.66, 0.24); nk.rotation.x = Math.PI / 2 - 0.5; S(D, 0.04, CLAY, 0, 0.56, 0.36, 1, 1, 1, 10); // 首輪と鈴
  const tl = add(D, new THREE.TorusGeometry(0.07, 0.03, 8, 16, Math.PI * 1.5), CLAY); tl.position.set(0, 0.76, -0.44); tl.rotation.y = Math.PI / 2;
}
const HW_Y = 3.44;
// A 昔ながらの踊る埴輪：細長い顔・細い胴・片手を上・片手を下・切れ長の目
export function makeHaniwaA() {
  const g = new THREE.Group(); haniwaPedestal(g);
  haniwaFigure(g, { y: HW_Y, s: 1.15, hy0: 2.2, zs: 0.85,
    prof: [...hwBody(0.5, 1.75, [0.1, 0.3, 1.0], 0.32, 2.05), [0.32, 2.12], ...hwHead(2.2, 0.32, 0.42, 0.95, 0.5)],
    eyes: [[-0.15, 2.88, 0.1, 0.045], [0.15, 2.88, 0.1, 0.045]], mouth: { y: 2.55, rx: 0.085, ry: 0.05 }, nose: [2.72, 0.04], lip: 0.022,
    mizura: { y1: 2.7, y2: 2.46 }, armR: 0.07, tipR: 0.075,
    arms: [[[0.42, 1.55, 0], [0.68, 1.62, 0.03], [0.82, 1.85, 0.06], [0.86, 2.2, 0.08], [0.8, 2.5, 0.08]], [[-0.42, 1.5, 0], [-0.68, 1.42, 0.04], [-0.8, 1.2, 0.08], [-0.77, 0.95, 0.12], [-0.68, 0.8, 0.13]]] });
  return g;
}
// B ちびキャラ：大きな頭・2 頭身・まんまるの目・にっこり・ほっぺ・短い腕で手をふる
export function makeHaniwaB() {
  const g = new THREE.Group(); haniwaPedestal(g);
  haniwaFigure(g, { y: HW_Y, s: 1.3, hy0: 1.0, zs: 0.88,
    prof: [...hwBody(0.48, 0.75, [0.08, 0.26], 0.36, 0.95), ...hwHead(1.0, 0.36, 0.72, 1.35, 0.42)],
    eyes: [[-0.25, 1.65, 0.11, 0.12], [0.25, 1.65, 0.11, 0.12]], mouth: { kind: 'smile', y: 1.37, w: 0.12, d1: 0.12, d2: 0.045 }, nose: [1.5, 0.04], cheeks: [1.46, 0.43],
    mizura: { y1: 1.6, y2: 1.36 }, armR: 0.085, tipR: 0.11,
    arms: [[[0.4, 0.62, 0], [0.6, 0.7, 0.04], [0.72, 0.85, 0.08], [0.75, 0.98, 0.1]], [[-0.4, 0.6, 0], [-0.6, 0.56, 0.05], [-0.7, 0.42, 0.1]]] });
  return g;
}
// C 親子と犬：お母さんはにわ（手をふる）・子どものはにわ（両手を上げる）・埴輪の犬
export function makeHaniwaC() {
  const g = new THREE.Group(); haniwaPedestal(g);
  haniwaFigure(g, { y: HW_Y, x: -0.42, z: -0.25, s: 0.95, hy0: 1.55, zs: 0.88,
    prof: [...hwBody(0.5, 1.25, [0.1, 0.3, 0.85], 0.34, 1.48), ...hwHead(1.55, 0.34, 0.5, 1.05, 0.42)],
    eyes: [[-0.16, 2.07, 0.08, 0.08], [0.16, 2.07, 0.08, 0.08]], mouth: { kind: 'smile', y: 1.85, w: 0.085, d1: 0.09, d2: 0.035 }, nose: [1.97, 0.035], cheeks: [1.92, 0.3],
    mizura: { y1: 2.0, y2: 1.78 }, armR: 0.08, tipR: 0.095,
    arms: [[[0.42, 1.0, 0], [0.66, 1.06, 0.04], [0.8, 1.28, 0.08], [0.84, 1.55, 0.1]], [[-0.42, 0.98, 0], [-0.66, 0.92, 0.05], [-0.76, 0.72, 0.1], [-0.72, 0.55, 0.13]]] });
  haniwaFigure(g, { y: HW_Y, x: 0.18, z: 0.55, s: 0.62, hy0: 1.0, zs: 0.88,
    prof: [...hwBody(0.48, 0.75, [0.08, 0.26], 0.36, 0.95), ...hwHead(1.0, 0.36, 0.72, 1.35, 0.42)],
    eyes: [[-0.25, 1.65, 0.11, 0.12], [0.25, 1.65, 0.11, 0.12]], mouth: { y: 1.38, rx: 0.08, ry: 0.07 }, nose: [1.5, 0.04], cheeks: [1.46, 0.43], lip: 0.03,
    mizura: { y1: 1.6, y2: 1.36 }, armR: 0.085, tipR: 0.11,
    arms: [[[0.4, 0.62, 0], [0.6, 0.72, 0.04], [0.68, 0.9, 0.08], [0.68, 1.02, 0.1]], [[-0.4, 0.62, 0], [-0.6, 0.72, 0.04], [-0.68, 0.9, 0.08], [-0.68, 1.02, 0.1]]] });
  haniwaDog(g, 0.8, -0.3, 1.0); g.children[g.children.length - 1].position.y = HW_Y;
  return g;
}
// D 丸い武人：つばのある丸い帽子（かぶと）・玉の首かざりと勾玉・こぶしを上げて「えいえいおー」
export function makeHaniwaD() {
  const g = new THREE.Group(); haniwaPedestal(g);
  const H = haniwaFigure(g, { y: HW_Y, s: 1.15, hy0: 1.6, zs: 0.9,
    prof: [...hwBody(0.56, 1.3, [0.1, 0.32, 0.9], 0.38, 1.52), ...hwHead(1.6, 0.38, 0.58, 1.1, 0.45)],
    eyes: [[-0.17, 2.04, 0.075, 0.075], [0.17, 2.04, 0.075, 0.075]], mouth: { kind: 'smile', y: 1.83, w: 0.09, d1: 0.09, d2: 0.035 }, nose: [1.95, 0.038], cheeks: [1.9, 0.33],
    mizura: { y1: 1.98, y2: 1.77 }, armR: 0.085, tipR: 0.1,
    arms: [[[0.48, 1.05, 0], [0.75, 1.1, 0.04], [0.88, 1.32, 0.08], [0.9, 1.58, 0.1]], [[-0.48, 1.0, 0], [-0.72, 0.95, 0.05], [-0.82, 0.75, 0.1], [-0.78, 0.58, 0.13]]] });
  const { F, rAt, CLAY } = H, YC = 2.25, RC = 0.6;
  add(F, new THREE.SphereGeometry(RC, 40, 16, 0, Math.PI * 2, 0, Math.PI / 2), CLAY).position.set(0, YC, 0); // 帽子の丸い山
  C(F, 0.8, 0.82, 0.06, CLAY, 0, YC, 0, 48); // つば
  const rb = add(F, new THREE.TorusGeometry(Math.sqrt(RC * RC - 0.12 * 0.12), 0.028, 8, 48), CLAY); rb.rotation.x = Math.PI / 2; rb.position.y = YC + 0.12; // 帽子の帯
  S(F, 0.08, CLAY, 0, YC + RC + 0.02, 0, 1, 0.8, 1, 12); // てっぺんの玉
  const NY = 1.46, NR = rAt(NY); for (let i = 0; i < 24; i++) { const a = (i / 24) * Math.PI * 2; S(F, 0.045, 0xa85530, Math.sin(a) * (NR + 0.012), NY, Math.cos(a) * (NR + 0.012), 1, 1, 1, 10); } // 玉の首かざり
  const MY = 1.36; S(F, 0.065, 0x3f8a5a, 0.0, MY, rAt(MY) + 0.03, 1, 1.15, 0.6, 14); const mt = C(F, 0.035, 0.0, 0.1, 0x3f8a5a, 0.04, MY - 0.07, rAt(MY) + 0.03, 8); mt.rotation.z = 0.6; // 勾玉
  return g;
}
// E ゆるキャラ：ずんぐり丸い胴・丸い頭・大きなにっこり・ほっぺ・両手を広げて「わーい」
export function makeHaniwaE() {
  const g = new THREE.Group(); haniwaPedestal(g);
  haniwaFigure(g, { y: HW_Y, s: 1.15, hy0: 1.5, zs: 0.9,
    prof: [...hwBody(0.6, 1.25, [0.1, 0.3], 0.42, 1.45, 0.18), ...hwHead(1.5, 0.42, 0.6, 1.0, 0.45)],
    eyes: [[-0.2, 2.02, 0.09, 0.09], [0.2, 2.02, 0.09, 0.09]], mouth: { kind: 'smile', y: 1.79, w: 0.13, d1: 0.13, d2: 0.05 }, nose: [1.92, 0.035], cheeks: [1.86, 0.36],
    mizura: { y1: 1.96, y2: 1.73 }, armR: 0.09, tipR: 0.11,
    arms: [[[0.5, 1.0, 0], [0.8, 1.1, 0.03], [1.0, 1.3, 0.06], [1.08, 1.5, 0.08]], [[-0.5, 1.0, 0], [-0.8, 1.1, 0.03], [-1.0, 1.3, 0.06], [-1.08, 1.5, 0.08]]] });
  return g;
}
export const HANIWA5 = [
  { id: 'haniwaA', name: 'A 昔ながらの踊る埴輪', make: makeHaniwaA },
  { id: 'haniwaB', name: 'B ちびキャラ', make: makeHaniwaB },
  { id: 'haniwaC', name: 'C 親子と犬', make: makeHaniwaC },
  { id: 'haniwaD', name: 'D 丸い武人', make: makeHaniwaD },
  { id: 'haniwaE', name: 'E ゆるキャラ', make: makeHaniwaE },
];

// =====================================================================
// 5''. はにわの銅像の新しい 5 案（F 踊る人々・G 家形埴輪から顔を出す・H 馬に乗る・I 正座の巫女・J だるまの 3 兄弟）。台座は共通。
//   どれも可愛い寄り。顔は頭と一体（穴は頭の壁を貫く）・頭は丸く（とがらせない）・素焼きの土色
// =====================================================================
// F 踊る人々：有名な「踊る埴輪」を丸くデフォルメした 2 人。外の手を上げ、内の手を前へ。顔は穴だけのとぼけた表情
export function makeHaniwaF() {
  const g = new THREE.Group(); haniwaPedestal(g);
  const prof = [...hwBody(0.42, 1.5, [0.08, 0.26], 0.26, 1.75, 0.04), [0.26, 1.82], ...hwHead(1.85, 0.26, 0.4, 0.8, 0.5)];
  const face = { eyes: [[-0.14, 2.3, 0.085, 0.05], [0.14, 2.3, 0.085, 0.05]], mouth: { y: 2.07, rx: 0.075, ry: 0.065 }, lip: 0.022, hy0: 1.85, zs: 0.9, mizura: { y1: 2.2, y2: 1.98, k: 0.9 }, armR: 0.075, tipR: 0.085 };
  const up = (s) => [[s * 0.35, 1.25, 0], [s * 0.6, 1.35, 0.03], [s * 0.72, 1.65, 0.06], [s * 0.66, 2.0, 0.08]];
  const fwd = (s) => [[s * 0.35, 1.2, 0], [s * 0.48, 1.1, 0.12], [s * 0.46, 0.95, 0.28]];
  haniwaFigure(g, { ...face, prof, y: HW_Y, x: -0.5, z: -0.05, s: 0.95, ry: 0.12, arms: [up(-1), fwd(1)] });
  haniwaFigure(g, { ...face, prof, y: HW_Y, x: 0.55, z: 0.05, s: 0.85, ry: -0.12, mouth: { y: 2.07, rx: 0.06, ry: 0.075 }, arms: [up(1), fwd(-1)] });
  return g;
}
// G 家形埴輪から顔を出す：切妻の土の家（突帯・鰹木）の窓から、ちびはにわが顔を出して窓のふちに手をかける
export function makeHaniwaG() {
  const g = new THREE.Group(); haniwaPedestal(g);
  const CLAY = clayMat(), Hs = grp(g, 0, HW_Y, 0);
  const X = 0.95, Z0 = -0.85, Z1 = 0.45, T = 0.08, WH = 1.35, wx = 0.45, wy0 = 0.3, wy1 = 1.15;
  // 壁（正面は窓の穴を残して 4 枚）
  V(Hs, -X, -wx, 0, WH, Z1 - T, Z1, CLAY); V(Hs, wx, X, 0, WH, Z1 - T, Z1, CLAY); V(Hs, -wx, wx, 0, wy0, Z1 - T, Z1, CLAY); V(Hs, -wx, wx, wy1, WH, Z1 - T, Z1, CLAY);
  V(Hs, -X, X, 0, WH, Z0, Z0 + T, CLAY); for (const s of [-1, 1]) V(Hs, s * X - (s > 0 ? T : 0), s * X + (s < 0 ? T : 0), 0, WH, Z0, Z1, CLAY);
  V(Hs, -X + T, X - T, 0, 0.04, Z0 + T, Z1 - T, 0x4a2e1c); // 床（暗い）
  V(Hs, -wx - 0.04, wx + 0.04, wy0 - 0.05, wy0, Z1, Z1 + 0.1, CLAY); // 窓のふちの台
  // 裾と腰の突帯（壁のまわりに出っぱり）
  for (const y of [0.04, 0.62]) { V(Hs, -X - 0.04, X + 0.04, y, y + 0.06, Z0 - 0.04, Z0, CLAY); for (const s of [-1, 1]) V(Hs, s * X + (s > 0 ? 0 : -0.04), s * X + (s > 0 ? 0.04 : 0), y, y + 0.06, Z0 - 0.04, Z1 + 0.04, CLAY);
    for (const [a, b] of [[-X - 0.04, -wx], [wx, X + 0.04]]) V(Hs, a, b, y, y + 0.06, Z1, Z1 + 0.04, CLAY); }
  V(Hs, -wx, wx, 0.04, 0.1, Z1, Z1 + 0.04, CLAY);
  // 切妻の屋根（厚い土の板 2 枚・妻の三角・棟木と鰹木）
  const RH = 0.85, OV = 0.18, half = (Z1 - Z0) / 2 + OV, zc = (Z0 + Z1) / 2, a = Math.atan2(RH, (Z1 - Z0) / 2), L = Math.hypot(RH, (Z1 - Z0) / 2) + OV;
  for (const s of [-1, 1]) { const D = (Z1 - Z0) / 2; B(Hs, 2 * X + 0.36, 0.12, L, CLAY, 0, WH + RH / 2 - (OV / 2) * Math.sin(a) + 0.06 * Math.cos(a), zc + s * (D / 2 + (OV / 2) * Math.cos(a) + 0.06 * Math.sin(a)), s * a); }
  const tri = new THREE.Shape(); tri.moveTo(Z0 - zc, 0); tri.lineTo(Z1 - zc, 0); tri.lineTo(0, RH); tri.lineTo(Z0 - zc, 0);
  for (const s of [-1, 1]) { const tg = add(Hs, new THREE.ExtrudeGeometry(tri, { depth: T, bevelEnabled: false }), CLAY); tg.rotation.y = Math.PI / 2; tg.position.set(s > 0 ? X - T : -X, WH, zc); }
  const rb = C(Hs, 0.09, 0.09, 2 * X + 0.5, CLAY, 0, WH + RH + 0.08, zc, 14); rb.rotation.z = Math.PI / 2;
  for (const x of [-0.75, -0.25, 0.25, 0.75]) { const kg = C(Hs, 0.07, 0.07, 0.42, CLAY, x, WH + RH + 0.17, zc, 12); kg.rotation.x = Math.PI / 2; }
  // 中のちびはにわ（顔を窓から出し、両手を窓のふちにかける）
  haniwaFigure(Hs, { x: 0, y: 0.04, z: 0.06, s: 0.45, hy0: 1.0, zs: 0.88,
    prof: [...hwBody(0.48, 0.75, [0.08, 0.26], 0.36, 0.95), ...hwHead(1.0, 0.36, 0.72, 1.35, 0.42)],
    eyes: [[-0.25, 1.65, 0.11, 0.12], [0.25, 1.65, 0.11, 0.12]], mouth: { kind: 'smile', y: 1.37, w: 0.12, d1: 0.12, d2: 0.045 }, nose: [1.5, 0.04], cheeks: [1.46, 0.43], lip: 0.032,
    mizura: { y1: 1.62, y2: 1.38, k: 0.9 }, armR: 0.085, tipR: 0.11,
    arms: [[[0.4, 0.62, 0], [0.55, 0.7, 0.3], [0.5, 0.74, 0.75]], [[-0.4, 0.62, 0], [-0.55, 0.7, 0.3], [-0.5, 0.74, 0.75]]] });
  return g;
}
// 埴輪の馬（円筒の脚と突帯・胴・首・たてがみ・穴の目と鼻の穴・おもがい・鞍・鈴の帯・しっぽ）。+x を向く
function haniwaHorse(par, x, z, ry, s) {
  const CLAY = clayMat(), H = grp(par, x, HW_Y, z, ry); H.scale.setScalar(s);
  for (const lx of [-0.4, 0.4]) for (const lz of [-0.15, 0.15]) { C(H, 0.085, 0.1, 0.74, CLAY, lx, 0.37, lz, 14); const t = add(H, new THREE.TorusGeometry(0.1, 0.02, 6, 18), CLAY); t.rotation.x = Math.PI / 2; t.position.set(lx, 0.06, lz); }
  const bd = C(H, 0.28, 0.28, 0.86, CLAY, 0, 0.98, 0, 26); bd.rotation.z = Math.PI / 2;
  for (const sx of [-1, 1]) S(H, 0.28, CLAY, sx * 0.43, 0.98, 0, 0.55, 1, 1, 20);
  rod(H, [0.4, 1.05, 0], [0.72, 1.5, 0], 0.16, CLAY, 18); S(H, 0.16, CLAY, 0.72, 1.5, 0, 1, 1, 1, 16);
  rod(H, [0.72, 1.52, 0], [1.02, 1.36, 0], 0.13, CLAY, 16); S(H, 0.135, CLAY, 1.02, 1.36, 0, 1, 0.95, 0.95, 16);
  for (const sz of [-1, 1]) { const e = C(H, 0.0, 0.05, 0.13, CLAY, 0.68, 1.7, sz * 0.07, 8); e.rotation.x = sz * 0.3; }
  // 目と鼻の穴（ふちの輪と、奥の暗いまる）
  const DK = new THREE.MeshBasicMaterial({ color: 0x160a04 });
  for (const sz of [-1, 1]) { const zz = sz * 0.128; const r = add(H, new THREE.TorusGeometry(0.036, 0.013, 8, 18), CLAY); r.position.set(0.86, 1.48, zz); const d = new THREE.Mesh(new THREE.CircleGeometry(0.036, 18), DK); d.position.set(0.86, 1.48, zz - sz * 0.006); if (sz < 0) d.rotation.y = Math.PI; H.add(d); }
  for (const sz of [-1, 1]) { const r = add(H, new THREE.TorusGeometry(0.022, 0.01, 6, 14), CLAY); r.rotation.y = Math.PI / 2; r.position.set(1.15, 1.37, sz * 0.045); const d = new THREE.Mesh(new THREE.CircleGeometry(0.022, 14), DK); d.rotation.y = Math.PI / 2; d.position.set(1.145, 1.37, sz * 0.045); H.add(d); }
  const br = add(H, new THREE.TorusGeometry(0.135, 0.022, 8, 22), CLAY); br.rotation.y = Math.PI / 2; br.position.set(0.95, 1.4, 0); br.rotation.z = 0.5; // おもがい
  for (let i = 0; i < 6; i++) { const t = (i + 0.5) / 6, px = 0.42 + 0.3 * t, py = 1.08 + 0.45 * t; B(H, 0.12, 0.12, 0.05, CLAY, px - 0.1, py + 0.1, 0, 0, 0, 0.95); } // たてがみ
  // 鞍（前後に山のある台）と鈴の帯
  S(H, 0.33, CLAY, 0, 1.22, 0, 1, 0.25, 0.85, 20);
  for (const sx of [-1, 1]) S(H, 0.13, CLAY, sx * 0.31, 1.32, 0, 0.45, 1, 1.9, 14);
  const bt = add(H, new THREE.TorusGeometry(0.29, 0.025, 8, 28), CLAY); bt.rotation.y = Math.PI / 2; bt.position.x = 0.3;
  for (const a of [-1.0, 0, 1.0]) { const ang = Math.PI / 2 + a; S(H, 0.055, CLAY, 0.33, 0.98 - 0.3 * Math.sin(ang), 0.3 * Math.cos(ang) * -1, 1, 1, 1, 10); }
  rod(H, [-0.5, 1.05, 0], [-0.62, 0.62, 0], 0.05, CLAY, 10); S(H, 0.06, CLAY, -0.62, 0.62, 0, 1, 1, 1, 10);
  return H;
}
// H 馬に乗る：埴輪の馬に、ちびはにわが横向きに座ってこちらへ手をふる
export function makeHaniwaH() {
  const g = new THREE.Group(); haniwaPedestal(g);
  const RY = -0.45, H = haniwaHorse(g, -0.32, -0.08, RY, 1.12);
  haniwaFigure(H, { x: 0, y: 1.25, z: 0, ry: -RY, s: 0.5, hy0: 0.76, zs: 0.9,
    prof: [...hwBody(0.42, 0.55, [0.06, 0.2], 0.32, 0.72), ...hwHead(0.76, 0.32, 0.55, 1.0, 0.45)],
    eyes: [[-0.19, 1.27, 0.09, 0.095], [0.19, 1.27, 0.09, 0.095]], mouth: { kind: 'smile', y: 1.06, w: 0.1, d1: 0.1, d2: 0.04 }, nose: [1.17, 0.035], cheeks: [1.13, 0.33], lip: 0.028,
    mizura: { y1: 1.25, y2: 1.04 }, armR: 0.08, tipR: 0.1,
    arms: [[[0.36, 0.45, 0], [0.58, 0.55, 0.04], [0.68, 0.75, 0.08], [0.7, 0.95, 0.1]], [[-0.36, 0.42, 0], [-0.56, 0.36, 0.1], [-0.62, 0.22, 0.2]]] });
  return g;
}
// I 正座の巫女：結い上げた平たい髷・耳かざり・玉の首かざり・袖のある服と帯・ひざの上でそろえた手
export function makeHaniwaI() {
  const g = new THREE.Group(); haniwaPedestal(g);
  const prof = [[0.001, 0], [0.62, 0], [0.62, 0.05], [0.665, 0.065], [0.665, 0.12], [0.62, 0.135], [0.6, 0.2], [0.54, 0.3], [0.46, 0.42], [0.39, 0.54], [0.36, 0.64], [0.37, 0.76], [0.4, 0.9], [0.42, 1.0], [0.425, 1.08], [0.41, 1.15], [0.37, 1.21], [0.31, 1.27], [0.275, 1.33], [0.265, 1.39], ...hwHead(1.42, 0.265, 0.4, 0.78, 0.48)];
  const Hf = haniwaFigure(g, { y: HW_Y, s: 1.25, hy0: 1.42, zs: 0.9, prof,
    eyes: [[-0.13, 1.83, 0.068, 0.05], [0.13, 1.83, 0.068, 0.05]], mouth: { kind: 'smile', y: 1.64, w: 0.065, d1: 0.065, d2: 0.025, lip: 0.016 }, nose: [1.73, 0.03], cheeks: [1.7, 0.24], lip: 0.02,
    armR: 0.07, tipR: 0.08,
    arms: [[[0.38, 1.02, 0], [0.5, 0.75, 0.12], [0.22, 0.38, 0.42]], [[-0.38, 1.02, 0], [-0.5, 0.75, 0.12], [-0.22, 0.38, 0.42]]] });
  const { F, rAt, CLAY } = Hf;
  S(F, 0.4, CLAY, 0, 0.17, 0.3, 1.15, 0.42, 0.78, 20); // ひざ（正座のもも）
  const ob = add(F, new THREE.TorusGeometry(rAt(0.64) + 0.005, 0.035, 8, 40), CLAY); ob.rotation.x = Math.PI / 2; ob.position.y = 0.64; // 帯
  for (const s of [-1, 1]) { // 袖（肩からひじへ広がる）
    const A = new THREE.Vector3(s * 0.4, 1.0, 0), Bv = new THREE.Vector3(s * 0.5, 0.75, 0.12), sl = add(F, new THREE.CylinderGeometry(0.1, 0.19, A.distanceTo(Bv) + 0.04, 18), CLAY);
    sl.position.copy(A).add(Bv).multiplyScalar(0.5); sl.quaternion.setFromUnitVectors(UP, A.clone().sub(Bv).normalize());
  }
  const top = 1.42 + 0.78; // 結い上げた髷（平たい楕円の板と、頭にのるむすび目）
  S(F, 1, CLAY, 0, top - 0.01, -0.02, 0.24, 0.13, 0.36, 24); S(F, 1, CLAY, 0, top - 0.06, -0.02, 0.3, 0.1, 0.3, 24); // 髷：前後に長い平たい結い上げを頭にのせる（下の段は頭をつつむ）
  for (const s of [-1, 1]) { const e = add(F, new THREE.TorusGeometry(0.045, 0.016, 8, 16), CLAY); e.position.set(s * (rAt(1.55) + 0.01), 1.55, 0); e.rotation.y = Math.PI / 2; } // 耳かざり
  const NY = 1.22, NR = rAt(NY); for (let i = 0; i < 26; i++) { const a = (i / 26) * Math.PI * 2; S(F, 0.035, CLAY, Math.sin(a) * (NR + 0.01), NY - 0.03 * Math.cos(a) * 0, Math.cos(a) * (NR + 0.01), 1, 1, 1, 10); } // 玉の首かざり
  return g;
}
// J だるまの 3 兄弟：ころんと丸い胴と頭・小さな手・大中小で表情ちがい
export function makeHaniwaJ() {
  const g = new THREE.Group(); haniwaPedestal(g);
  const prof = [...hwBody(0.5, 0.6, [0.06, 0.2], 0.42, 0.75, 0.15), ...hwHead(0.78, 0.42, 0.52, 0.8, 0.4)];
  const base = { prof, y: HW_Y, hy0: 0.78, zs: 0.9, mizura: { y1: 1.15, y2: 0.95, k: 0.9 }, armR: 0.08, tipR: 0.1, lip: 0.03 };
  const nub = (s, up) => [[s * 0.45, 0.5, 0], [s * 0.62, up ? 0.62 : 0.5, 0.06], [s * 0.7, up ? 0.78 : 0.42, 0.1]];
  haniwaFigure(g, { ...base, x: 0, z: -0.4, s: 0.85, eyes: [[-0.17, 1.2, 0.08, 0.06], [0.17, 1.2, 0.08, 0.06]], mouth: { kind: 'smile', y: 1.0, w: 0.11, d1: 0.1, d2: 0.04 }, nose: [1.1, 0.035], arms: [nub(1, false), nub(-1, false)] });
  haniwaFigure(g, { ...base, x: -0.5, z: 0.45, s: 0.65, ry: 0.15, eyes: [[-0.18, 1.2, 0.09, 0.09], [0.18, 1.2, 0.09, 0.09]], mouth: { y: 1.0, rx: 0.07, ry: 0.07 }, cheeks: [1.07, 0.3], arms: [nub(1, true), nub(-1, true)] });
  haniwaFigure(g, { ...base, x: 0.55, z: 0.45, s: 0.5, ry: -0.15, eyes: [[-0.18, 1.2, 0.1, 0.1], [0.18, 1.2, 0.1, 0.1]], mouth: { kind: 'smile', y: 1.0, w: 0.12, d1: 0.12, d2: 0.045 }, cheeks: [1.07, 0.3], arms: [nub(1, true), nub(-1, false)] });
  return g;
}
export const HANIWA5B = [
  { id: 'haniwaF', name: 'F 踊る人々', make: makeHaniwaF },
  { id: 'haniwaG', name: 'G 家形埴輪から顔を出す', make: makeHaniwaG },
  { id: 'haniwaH', name: 'H 馬に乗る', make: makeHaniwaH },
  { id: 'haniwaI', name: 'I 正座の巫女', make: makeHaniwaI },
  { id: 'haniwaJ', name: 'J だるまの 3 兄弟', make: makeHaniwaJ },
];

// =====================================================================
// 5'''. ボクセル（四角いブロックを積む）のはにわ 5 体（K 踊る埴輪・L ちびはにわ・M 犬・N 馬・O 親子）。台座は共通。
//   島の村人（js/character.js：1 ブロック＝1/16、村人の背 3.8 なら 1 ブロック 0.119）と同じブロックの大きさ。
//   素焼きの土色をブロックごとに少しずつ変える・目と口は 2 ブロックのへこみで奥は暗い・胴は段々の八角形・突帯は 1 段出っぱり
// =====================================================================
const VX = 3.8 / 32; // 1 ブロック（村人のスキンの 1 画素と同じ大きさ）
const CLAYS = [0xc4703c, 0xc06b38, 0xc97644, 0xbd6936, 0xcc7b48, 0xc2733f, 0xc6743e, 0xbf6c3a]; // 色むらは控えめ（れんがに見えないように）
const vhash = (x, y, z) => { let h = (x * 73856093) ^ (y * 19349663) ^ (z * 83492791); h = Math.imul(h ^ (h >>> 13), 0x5bd1e995); return (h ^ (h >>> 15)) >>> 0; };
const clayAt = (x, y, z) => CLAYS[vhash(x, y, z) % CLAYS.length];
class VoxG {
  constructor() { this.m = new Map(); }
  key(x, y, z) { return x + ',' + y + ',' + z; }
  set(x, y, z, c) { this.m.set(this.key(x, y, z), { x, y, z, c: c ?? clayAt(x, y, z) }); }
  has(x, y, z) { return this.m.has(this.key(x, y, z)); }
  del(x, y, z) { this.m.delete(this.key(x, y, z)); }
  get(x, y, z) { return this.m.get(this.key(x, y, z)); }
  paint(x, y, z, c) { const v = this.get(x, y, z); if (v) v.c = c; }
  // 段々の八角形の輪切り（ブロックのまん中 i+0.5 で判定）
  disk(y, r, cx = 0, cz = 0, c) { const R = Math.ceil(r); for (let i = -R - 1; i <= R; i++) for (let k = -R - 1; k <= R; k++) { const x = i + 0.5, z = k + 0.5; if (Math.max(Math.abs(x), Math.abs(z)) <= r && Math.abs(x) + Math.abs(z) <= r * 1.42) this.set(i + cx, y, k + cz, c); } }
  // だ円の玉（中心はブロックの境目）
  ball(cx, cy, cz, a, b, c, col) { for (let i = Math.floor(-a) - 1; i <= Math.ceil(a); i++) for (let j = Math.floor(-b) - 1; j <= Math.ceil(b); j++) for (let k = Math.floor(-c) - 1; k <= Math.ceil(c); k++) { const x = i + 0.5, y = j + 0.5, z = k + 0.5; if (Math.abs(x / a) ** 2.4 + Math.abs(y / b) ** 2.4 + Math.abs(z / c) ** 2.4 <= 1) this.set(i + cx, j + cy, k + cz, col); } }
  box(x0, x1, y0, y1, z0, z1, c) { for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) for (let z = z0; z <= z1; z++) this.set(x, y, z, c); }
  // 顔の穴：正面（+z）の表面から depth ブロック掘って、いちばん奥を暗く
  dent(cells, depth = 2, dark = 0x24120a) { for (const [x, y] of cells) { let k = null; for (let z = 40; z > -40; z--) if (this.has(x, y, z)) { k = z; break; } if (k == null) continue; for (let d = 0; d < depth; d++) this.del(x, y, k - d); this.set(x, y, k - depth, dark); for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) for (let d = 0; d < depth; d++) { const n = this.get(x + dx, y + dy, k - d); if (n && !cells.some(([a, b]) => a === x + dx && b === y + dy)) n.c = d === 0 ? n.c : 0x7a3e1e; } } }
  // 正面の表面のブロックを前へ 1 つ足す（鼻など）
  bump(cells) { for (const [x, y] of cells) { for (let z = 40; z > -40; z--) if (this.has(x, y, z)) { this.set(x, y, z + 1); break; } } }
  // 正面の表面のブロックの色を変える（ほっぺなど）
  tint(cells, c) { for (const [x, y] of cells) { for (let z = 40; z > -40; z--) if (this.has(x, y, z)) { this.paint(x, y, z, c); break; } } }
  // 線にそってブロックを置く（腕など。太さ t×t）
  line(a, b, t = 2) { const d = [0, 1, 2].map((i) => b[i] - a[i]), n = Math.max(...d.map(Math.abs)), vert = Math.abs(d[1]) > Math.abs(d[0]);
    for (let s = 0; s <= n; s++) { const p = a.map((v, i) => Math.round(v + (d[i] * s) / Math.max(1, n))); for (let u = 0; u < t; u++) for (let w = 0; w < t; w++) vert ? this.set(p[0] + u, p[1], p[2] + w) : this.set(p[0], p[1] + u, p[2] + w); } }
  // 見える面のあるブロックだけを 1 つの InstancedMesh に
  build(par, x = 0, y = 0, z = 0, ry = 0) {
    const vis = [...this.m.values()].filter((v) => [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]].some(([a, b, c]) => !this.has(v.x + a, v.y + b, v.z + c)));
    const im = new THREE.InstancedMesh(new THREE.BoxGeometry(VX, VX, VX), new THREE.MeshLambertMaterial({ color: 0xffffff }), vis.length);
    const mt = new THREE.Matrix4(), col = new THREE.Color();
    vis.forEach((v, i) => { mt.makeTranslation((v.x + 0.5) * VX, (v.y + 0.5) * VX, (v.z + 0.5) * VX); im.setMatrixAt(i, mt); im.setColorAt(i, col.setHex(v.c)); });
    im.castShadow = true; // 村人と同じく影は落とすだけ（受けると面に影の三角が出る） im.computeBoundingBox?.(); im.computeBoundingSphere?.();
    const gq = grp(par, x, y, z, ry); gq.add(im); return gq;
  }
}
const PINK = 0xd9876c;
// 人のはにわ（ボクセル）。o: R=胴の太さ・BH=胴の高さ・bands=突帯の段・neck=[太さ,高さ]・head=[a,b,c]（横・縦・前後の半径）・
//   eyes/mouth/nose/cheeks=[[x,y]]（y は頭のまん中からの段）・mizura=[x 外へ, 上の段]・arms=[[[x,y,z]…]]
function voxHaniwa(G, o, ox = 0, oz = 0) {
  const { R, BH, bands = [], head: [a, b, c] } = o;
  for (let y = 0; y < BH; y++) G.disk(y, bands.includes(y) ? R + 1 : R, ox, oz);
  let y = BH;
  for (const r of o.shoulder || [R - 1, R - 2]) G.disk(y++, r, ox, oz);
  for (let i = 0; i < o.neck[1]; i++) G.disk(y++, o.neck[0], ox, oz);
  const cy = y + Math.round(b) - 1; G.ball(ox, cy, oz, a, b, c);
  const P = (l) => (l || []).map(([x, yy]) => [x + ox, cy + yy]);
  G.dent(P(o.eyes)); G.dent(P(o.mouth)); G.bump(P(o.nose)); G.tint(P(o.cheeks), PINK);
  if (o.mizura) for (const s of [-1, 1]) { // 8 の字のみずら：3×3 の輪を 2 つ縦に（頭の横に付ける）
    const [, top] = o.mizura;
    for (const yy of [cy + top, cy + top - 3]) { // 輪ごとに、そのまん中の段の頭（首）のはしに 1 列重ねて付ける
      let edge = 0; for (let x = 40; x > -40; x--) { const xx = ox + s * x; if (G.has(xx, yy - 1, oz)) { edge = x; break; } }
      for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) for (const dz of [0, -1]) { const xx = ox + s * (edge + i); G.set(xx, yy - j, oz + dz, i === 1 && j === 1 ? 0x8a4422 : undefined); }
    }
  }
  for (const arm of o.arms || []) for (let i = 1; i < arm.length; i++) G.line(arm[i - 1].map((v, k) => v + [ox, 0, oz][k]), arm[i].map((v, k) => v + [ox, 0, oz][k]), 2);
  if (o.bun) G.ball(ox, cy + Math.round(b) - 1, oz - 1, 3, 1.6, 2.6); // 結い上げた髪（母）
  return cy;
}
// K 定番の踊る埴輪：片手を上げて、もう片手は下へ
export function makeHaniwaK() {
  const g = new THREE.Group(); haniwaPedestal(g); const G = new VoxG();
  voxHaniwa(G, { R: 5, BH: 14, bands: [1, 6], shoulder: [4, 3], neck: [2.6, 2], head: [4.5, 5.3, 4.2],
    eyes: [[-3, 1], [-2, 1], [1, 1], [2, 1]], mouth: [[-1, -3], [0, -3], [-1, -4], [0, -4]], nose: [[-1, -1], [0, -1]],
    mizura: [5, -1], arms: [[[4, 11, -1], [9, 11, -1], [9, 19, -1]], [[-5, 11, -1], [-8, 11, -1], [-8, 6, -1]]] });
  G.build(g, 0, HW_Y, 0);
  return g;
}
// L ちびはにわ：大きな頭・まんまるの目・にっこり口・ほっぺ・短い腕で手をふる
export function makeHaniwaL() {
  const g = new THREE.Group(); haniwaPedestal(g); const G = new VoxG();
  voxHaniwa(G, { R: 5, BH: 8, bands: [1, 5], shoulder: [4], neck: [3.6, 1], head: [7, 6.6, 6],
    eyes: [[-4, 1], [-3, 1], [-4, 0], [-3, 0], [2, 1], [3, 1], [2, 0], [3, 0]], mouth: [[-2, -3], [-1, -4], [0, -4], [1, -3]], nose: [[-1, -2], [0, -2]], cheeks: [[-6, -2], [-5, -2], [4, -2], [5, -2]],
    mizura: [7, -1], arms: [[[4, 5, -1], [8, 5, -1], [8, 8, -1]], [[-5, 5, -1], [-7, 5, -1], [-7, 3, -1]]] });
  G.build(g, 0, HW_Y, 0);
  return g;
}
// M 埴輪の犬：円筒の脚と突帯・首輪と鈴・立ち耳・巻いたしっぽ・へこんだ目と鼻
export function makeHaniwaM() {
  const g = new THREE.Group(); haniwaPedestal(g); const G = new VoxG();
  for (const x of [-4, 2]) for (const z of [-6, 3]) { G.box(x, x + 1, 0, 6, z, z + 1); G.box(x - 1, x + 2, 0, 0, z - 1, z + 2); } // 脚と裾の突帯
  for (let z = -7; z <= 5; z++) for (let yy = 7; yy <= 12; yy++) for (let x = -4; x <= 3; x++) { if ((yy === 7 || yy === 12) && (x === -4 || x === 3)) continue; G.set(x, yy, z); } // 胴（角を落とす）
  G.box(-3, 2, 11, 16, 3, 8); G.box(-4, 3, 12, 16, 4, 8); G.box(-3, 2, 17, 17, 4, 7); // 頭
  G.box(-2, 1, 11, 13, 9, 10); // 鼻づら
  G.set(-1, 13, 11, 0x24120a); G.set(0, 13, 11, 0x24120a); // 鼻の先
  G.box(-4, -3, 17, 18, 5, 6); G.set(-4, 19, 5); G.box(2, 3, 17, 18, 5, 6); G.set(3, 19, 5); // 立ち耳（先は細く）
  G.box(-3, 2, 10, 10, 6, 8, 0x9a5228); G.set(-1, 9, 8, 0xd8a050); G.set(0, 9, 8, 0xd8a050); // 首輪と鈴（あごの下）
  G.dent([[-3, 15], [-2, 15], [1, 15], [2, 15]], 1); // 目
  G.box(-1, 0, 11, 13, -8, -8); G.box(-1, 0, 13, 15, -9, -9); G.box(-1, 0, 15, 16, -8, -8); // しっぽ（上へ巻く）
  G.build(g, 0, HW_Y, 0);
  return g;
}
// N 埴輪の馬：円筒の脚と突帯・たてがみ・鞍と鈴・手綱・へこんだ目と鼻の穴。斜めを向く
export function makeHaniwaN() {
  const g = new THREE.Group(); haniwaPedestal(g); const G = new VoxG();
  for (const x of [-6, 4]) for (const z of [-3, 1]) { G.box(x, x + 1, 0, 9, z, z + 1); G.box(x - 1, x + 2, 0, 0, z - 1, z + 2); }
  for (let x = -8; x <= 7; x++) for (let yy = 10; yy <= 16; yy++) for (let z = -3; z <= 2; z++) { if ((yy === 10 || yy === 16) && (z === -3 || z === 2)) continue; if ((x === -8 || x === 7) && (yy === 10 || yy === 16)) continue; G.set(x, yy, z); } // 胴
  for (let i = 0; i < 5; i++) G.box(7 + i, 10 + i, 14 + i, 18 + i, -2, 1); // 首（太く短い前上がりの段）
  G.box(11, 16, 19, 23, -2, 1); G.box(14, 17, 18, 21, -2, 1); // 頭と鼻づら
  G.box(11, 12, 24, 25, -2, -2); G.box(11, 12, 24, 25, 1, 1); // 耳
  for (let i = 0; i < 5; i++) G.box(8 + i, 8 + i, 19 + i, 19 + i, -1, 0, 0x8a4422); // たてがみ（濃い土色）
  G.del(13, 22, -2); G.del(13, 22, 1); G.paint(13, 22, -1, 0x24120a); G.paint(13, 22, 0, 0x24120a); // 目（横の面のへこみ・奥は暗い）
  G.paint(17, 19, -1, 0x24120a); G.paint(17, 19, 0, 0x24120a); // 鼻の穴
  for (let z = -3; z <= 2; z++) G.set(15, 17, z, 0x9a5228); for (let yy = 18; yy <= 21; yy++) { G.set(15, yy, -3, 0x9a5228); G.set(15, yy, 2, 0x9a5228); } // おもがい
  G.box(-3, 2, 17, 17, -3, 2, 0xa85a2c); G.box(-3, 2, 13, 16, -4, -4, 0xa85a2c); G.box(-3, 2, 13, 16, 3, 3, 0xa85a2c); // 鞍と、横へ垂れる鞍の布
  for (const x of [-6, -2, 2]) { G.set(x, 12, 3, 0xd8a050); G.set(x, 12, -4, 0xd8a050); } // 鈴
  G.box(-10, -9, 11, 15, -1, 0); G.box(-9, -9, 15, 16, -1, 0); // しっぽ
  G.build(g, -0.15, HW_Y, 0.1, -0.55);
  return g;
}
// O はにわ親子：お母さん（結い上げた髪）が、隣の子どもの頭をなでる
export function makeHaniwaO() {
  const g = new THREE.Group(); haniwaPedestal(g); const G = new VoxG();
  const OX = -5, CX = 5;
  voxHaniwa(G, { R: 4, BH: 12, bands: [1, 3], shoulder: [3], neck: [2.6, 2], head: [4.2, 4.8, 4],
    eyes: [[-2, 1], [-1, 1], [1, 1], [2, 1]].map(([x, y]) => [x - (x > 0 ? 1 : 0), y]), mouth: [[-1, -2], [0, -2]], nose: [[-1, 0], [0, 0]], cheeks: [[-4, -1], [3, -1]], bun: true,
    arms: [[[-4, 9, -1], [-6, 9, -1], [-6, 4, -1]], [[3, 10, 2], [5, 14, 2], [10, 14, 2]]] }, OX, -2);
  voxHaniwa(G, { R: 3, BH: 5, bands: [1], shoulder: [2.6], neck: [2.2, 1], head: [4.2, 4, 3.8],
    eyes: [[-2, 0], [-2, 1], [1, 0], [1, 1]], mouth: [[-1, -2], [0, -2]], cheeks: [[-3, -1], [2, -1]],
    mizura: [4, 0], arms: [[[2, 3, -1], [5, 3, -1], [5, 6, -1]], [[-3, 3, -1], [-4, 3, -1], [-4, 1, -1]]] }, CX, 2);
  G.build(g, 0, HW_Y, 0);
  return g;
}
export const HANIWA5C = [
  { id: 'haniwaK', name: 'K 踊る埴輪（ボクセル）', make: makeHaniwaK },
  { id: 'haniwaL', name: 'L ちびはにわ（ボクセル）', make: makeHaniwaL },
  { id: 'haniwaM', name: 'M 埴輪の犬（ボクセル）', make: makeHaniwaM },
  { id: 'haniwaN', name: 'N 埴輪の馬（ボクセル）', make: makeHaniwaN },
  { id: 'haniwaO', name: 'O はにわ親子（ボクセル）', make: makeHaniwaO },
];

export const BUILDINGS = [
  { id: 'police', name: '警察署', make: makePolice },
  { id: 'bakery', name: 'パン屋', make: makeBakery },
  { id: 'yaoya', name: '八百屋', make: makeGreengrocer },
  { id: 'petcafe', name: '犬・猫カフェ', make: makePetCafe },
  { id: 'haniwa', name: 'はにわの銅像', make: makeHaniwaL }, // 本命はブロックのちびはにわ（L）。前の案 makeHaniwa・A〜O は残す,
  { id: 'theater', name: '劇場（映画館）', make: makeTheater },
];

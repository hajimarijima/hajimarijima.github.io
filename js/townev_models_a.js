// 島の新しい建物（ためし・管理者だけ。js/townevents.js が置く）：はいしゃさん・スーパー・ゆうえんち・田んぼ。
//   動画（video/p21/x/bldg21.js）の模型の写し。単位は動画の単位（村人の背 3.8）＝島のトップと同じ。原点は真下の地面のまん中、正面は +z。
//   ゆうえんちは乗り物の場所を g.userData.rides に出す（建物のカードで「乗る」時のカメラ）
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


// =====================================================================
// minade5（12/11）：いいねが多かった案の建物 4 つ（動画だけ。島・村には置かない）
//   歯医者さん makeDentist・スーパー makeSuper（____ayu.s2zt さん ❤2）
//   遊園地 makePark・田んぼ makePaddy（kuu40932 さん ❤2）
// bldg_new.js と同じ組み方（石の土台・出っぱった枠・厚い屋根・立体の看板）。単位は動画の単位（村人の背 3.8）。原点は真下の地面のまん中、正面は +z。
// 動く物は g.userData.update(t) で動かす（観覧車・メリーゴーランド・コーヒーカップ）
// =====================================================================

// 平らな屋根（屋根板・軒の出・パラペット・笠木）
function flatRoof(g, w, d, h, wallC, capC, o = {}) {
  const PH = o.ph ?? 0.9, T = 0.32, OV = o.ov ?? 0.25;
  V(g, -w / 2 - OV, w / 2 + OV, h, h + 0.3, -d / 2 - OV, d / 2 + OV, o.slab ?? sh(wallC, 0.8));
  for (const sz of [-1, 1]) V(g, -w / 2 - OV, w / 2 + OV, h + 0.3, h + 0.3 + PH, sz * (d / 2 + OV) - (sz > 0 ? T : 0), sz * (d / 2 + OV) + (sz < 0 ? T : 0), wallC);
  for (const sx of [-1, 1]) V(g, sx * (w / 2 + OV) - (sx > 0 ? T : 0), sx * (w / 2 + OV) + (sx < 0 ? T : 0), h + 0.3, h + 0.3 + PH, -d / 2 - OV, d / 2 + OV, wallC);
  // 笠木（外へ少し出す）
  const y0 = h + 0.3 + PH, y1 = y0 + 0.16, E = 0.12;
  for (const sz of [-1, 1]) V(g, -w / 2 - OV - E, w / 2 + OV + E, y0, y1, sz * (d / 2 + OV) - (sz > 0 ? T + E : -E), sz * (d / 2 + OV) + (sz < 0 ? T + E : E), capC);
  for (const sx of [-1, 1]) V(g, sx * (w / 2 + OV) - (sx > 0 ? T + E : -E), sx * (w / 2 + OV) + (sx < 0 ? T + E : E), y0, y1, -d / 2 - OV, d / 2 + OV, capC);
  // 屋上の床（少し暗く）
  V(g, -w / 2 - OV + T, w / 2 + OV - T, h + 0.3, h + 0.36, -d / 2 - OV + T, d / 2 + OV - T, o.deck ?? 0x9a968c);
  return { top: y1, deck: h + 0.36 };
}
// 屋上の室外機（箱・前の丸いファン・格子）
function acUnit(par, x, y, z, ry = 0) {
  const g = grp(par, x, y, z, ry);
  V(g, -0.8, 0.8, 0, 1.0, -0.45, 0.45, 0xd8d8d2);
  V(g, -0.84, 0.84, 1.0, 1.08, -0.49, 0.49, 0xbdbdb6);
  disc(g, 0.36, 0.05, 0x55575c, -0.25, 0.5, 0.45); disc(g, 0.08, 0.06, 0xbdbdb6, -0.25, 0.5, 0.48);
  for (let k = 0; k < 4; k++) V(g, 0.3, 0.7, 0.2 + k * 0.18, 0.26 + k * 0.18, 0.45, 0.5, 0x9a9a94);
  return g;
}
// 歯の形（白い冠 3 つのふくらみ・2 本の根）。y は根の先。大きさ s
function tooth(par, x, y, z, s = 1) {
  const g = grp(par, x, y, z); g.scale.setScalar(s);
  const WH = MG(0xfbfbf6, 0.18), SHD = M(0xe6e2d6);
  for (const sx of [-1, 1]) { const r = add(g, new THREE.ConeGeometry(0.34, 1.2, 12), SHD); r.position.set(sx * 0.34, 0.6, 0); r.rotation.z = Math.PI + sx * 0.12; }
  C(g, 0.72, 0.62, 0.7, WH, 0, 1.45, 0, 20);
  S(g, 0.5, WH, -0.36, 1.95, 0.05, 1, 0.95, 0.95, 16); S(g, 0.5, WH, 0.36, 1.95, 0.05, 1, 0.95, 0.95, 16); S(g, 0.42, WH, 0, 1.98, -0.25, 1, 0.9, 1, 16);
  // ほほえみの顔（目と口）
  for (const sx of [-1, 1]) S(g, 0.08, 0x2a2a2e, sx * 0.26, 1.72, 0.66, 1, 1.3, 0.6, 8);
  const m = add(g, new THREE.TorusGeometry(0.16, 0.035, 6, 14, Math.PI), 0xd0485a); m.position.set(0, 1.5, 0.66); m.rotation.z = Math.PI;
  for (const sx of [-1, 1]) S(g, 0.09, 0xf4a0b0, sx * 0.44, 1.55, 0.6, 1, 0.7, 0.5, 8);
  return g;
}

// =====================================================================
// 歯医者さん（白い壁・ミントの帯と腰壁・平らな屋根とパラペット・屋上に大きな歯・ガラスの扉とひさし）
// =====================================================================
export function makeDentist() {
  const g = new THREE.Group();
  const w = 9.2, d = 7, F = d / 2, FH = 0.5, h = 5.8;
  const WALL = 0xf6f6f0, MINT = 0x78cdb9, MINT2 = 0x3f9f8c, TRIM = 0xe3e3da;
  base(g, w, d, FH, 'dentist', 0x9c9a94);
  V(g, -w / 2, w / 2, FH, h, -F, F, WALL);
  band(g, w, d, FH, FH + 1.1, 0.08, MINT, [[-1.35, 1.35]]);
  band(g, w, d, FH + 1.1, FH + 1.24, 0.12, MINT2, [[-1.35, 1.35]]);
  band(g, w, d, h - 0.7, h - 0.45, 0.08, MINT, []);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) V(g, sx * w / 2 - 0.22, sx * w / 2 + 0.22, FH, h, sz * F - 0.22, sz * F + 0.22, TRIM);
  const R = flatRoof(g, w, d, h, WALL, MINT2, { ph: 0.8 });
  // 入口：ガラスの両開き・ひさし（厚い板・ミントの鼻隠し・細い柱 2 本）・石段
  door(g, 0, FH, F, 2.2, 3.0, { glass: true, frame: MINT2, leaf: 0xe8f2ee });
  V(g, -2.0, 2.0, 3.9, 4.2, F, F + 2.0, WALL); V(g, -2.1, 2.1, 3.82, 4.3, F + 2.0, F + 2.14, MINT2);
  for (const sx of [-1, 1]) { V(g, sx * 2.1, sx * 2.1 + sx * 0.14 * -1, 3.82, 4.3, F, F + 2.0, MINT2); C(g, 0.1, 0.1, 3.9 - FH, TRIM, sx * 1.8, FH + (3.9 - FH) / 2, F + 1.8, 10); }
  V(g, -2.0, 2.0, 0, FH, F + 0.2, F + 2.2, 0xa7a49d); V(g, -1.5, 1.5, 0, 0.25, F + 2.2, F + 2.7, 0x9a978f);
  // 窓（前 2・横 2 ずつ・後ろ 2）。前の窓にミントのひさし
  for (const sx of [-1, 1]) { win(g, sx * 3.05, 2.85, F, 0, 1.7, 1.6, { frame: 0xffffff, sill: 0xd8e6e2, flowers: true }); awning(g, sx * 3.05, 4.05, F + 0.05, 2.1, 0.9, 0.55, MINT, 0xffffff, 6); }
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) win(g, sx * w / 2, 2.85, sz * 1.6, sx * Math.PI / 2, 1.5, 1.6, { frame: 0xffffff, sill: 0xd8e6e2 });
  for (const sx of [-1, 1]) win(g, sx * 2.2, 2.85, -F, Math.PI, 1.5, 1.6, { frame: 0xffffff, sill: 0xd8e6e2 });
  // 看板「はいしゃさん」（パラペットの前）
  sign(g, '歯医者さん', 5.2, 0.86, { bg: 0xffffff, frame: MINT2, fg: 0x2b7d6e, side: 0xa9ddd1 }, 0.6, h + 0.72, F + 0.3);
  // 屋上の大きな歯（台と支柱）とキラキラの星
  const tx = -3.0, tz = F - 1.2;
  V(g, tx - 0.8, tx + 0.8, R.deck, R.deck + 0.3, tz - 0.6, tz + 0.6, 0xb8b8b0);
  C(g, 0.12, 0.12, 1.0, 0x8a8a86, tx, R.deck + 0.8, tz, 8);
  tooth(g, tx, R.deck + 1.1, tz, 1.15);
  star(g, 0.36, 0.12, MG(0xf6d24a, 0.6), tx + 1.35, R.deck + 3.4, tz - 0.06);
  star(g, 0.22, 0.1, MG(0xf6d24a, 0.6), tx - 1.25, R.deck + 3.0, tz - 0.05);
  acUnit(g, 2.6, R.deck, -1.6); acUnit(g, 0.6, R.deck, -1.6);
  // 植木鉢・ベンチ（待つ人の）
  pot(g, -2.4, 0, F + 2.4, 0.85, 0x9fd8f0); pot(g, 2.4, 0, F + 2.4, 0.85, 0xf6a0c0);
  const bn = grp(g, 3.9, 0, F + 1.2);
  V(bn, -1.0, 1.0, 0.55, 0.68, -0.28, 0.28, 0xc89c64); V(bn, -1.0, 1.0, 0.75, 1.25, -0.34, -0.26, 0xc89c64);
  for (const sx of [-1, 1]) V(bn, sx * 0.85 - 0.06, sx * 0.85 + 0.06, 0, 0.55, -0.26, 0.26, 0x55575c);
  return g;
}

// =====================================================================
// スーパー（横長・平らな屋根・赤い帯と大きな看板・大きなガラスの店先と自動ドア・しまのひさし・屋上の室外機・柱の看板・カート置き場・店先の青果台）
// =====================================================================
function cart(par, x, z, ry = 0) {
  const g = grp(par, x, 0, z, ry), WI = 0xb8bcc4, RED = 0xd8342c;
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) { const wh = C(g, 0.1, 0.1, 0.08, 0x2a2a2e, sx * 0.32, 0.1, sz * 0.45, 10); wh.rotation.x = Math.PI / 2; wh.rotation.z = Math.PI / 2; }
  V(g, -0.38, 0.38, 0.2, 0.26, -0.55, 0.55, WI); // 下の枠
  // かご（底と 4 面のわく・縦の網）
  const y0 = 0.62, y1 = 1.1;
  V(g, -0.36, 0.36, y0, y0 + 0.04, -0.5, 0.5, WI);
  for (const sx of [-1, 1]) { V(g, sx * 0.36 - 0.02, sx * 0.36 + 0.02, y1 - 0.04, y1, -0.5, 0.55, WI); for (let k = 0; k < 6; k++) V(g, sx * 0.36 - 0.015, sx * 0.36 + 0.015, y0, y1, -0.45 + k * 0.19, -0.43 + k * 0.19, WI); }
  for (const sz of [-1, 1]) { V(g, -0.36, 0.36, y1 - 0.04, y1, sz * 0.52 - 0.02, sz * 0.52 + 0.02, WI); for (let k = 0; k < 4; k++) V(g, -0.3 + k * 0.2, -0.28 + k * 0.2, y0, y1, sz * 0.52 - 0.015, sz * 0.52 + 0.015, WI); }
  for (const sx of [-1, 1]) rod(g, [sx * 0.3, 0.24, -0.5], [sx * 0.3, y0, -0.5], 0.025, WI, 6);
  for (const sx of [-1, 1]) rod(g, [sx * 0.34, y1, 0.52], [sx * 0.34, 1.3, 0.75], 0.025, WI, 6);
  const hd = C(g, 0.05, 0.05, 0.74, RED, 0, 1.3, 0.75, 8); hd.rotation.z = Math.PI / 2;
  return g;
}
function fruitCrate(par, x, y, z, col, n = 6) {
  const g = grp(par, x, y, z);
  V(g, -0.5, 0.5, 0, 0.32, -0.36, 0.36, 0xb08350);
  V(g, -0.52, 0.52, 0.12, 0.18, -0.38, 0.38, 0x8a6236);
  for (let i = 0; i < n; i++) S(g, 0.13, col, -0.3 + (i % 3) * 0.3, 0.38 + Math.floor(i / 3) * 0.05, -0.12 + Math.floor(i / 3) * 0.24, 1, 1, 1, 10);
  return g;
}
export function makeSuper() {
  const g = new THREE.Group();
  const w = 15.5, d = 10, F = d / 2, FH = 0.35, h = 5.6;
  const WALL = 0xf3ead8, RED = 0xd8342c, RED2 = 0xa82420, STONE = 0x8f8b83, GL = 0x6f9db4;
  base(g, w, d, FH, 'super', STONE);
  V(g, -w / 2, w / 2, FH, h, -F, F, WALL);
  // 前の大きなガラス（少しへこませる）・縦のさん・横の欄間・映りこみの斜めの線
  const gx = 6.6, gy0 = FH + 0.45, gy1 = h - 1.75;
  V(g, -gx, gx, gy0, gy1, F - 0.02, F + 0.03, GL);
  for (let i = 0; i <= 10; i++) { const x = -gx + i * gx * 2 / 10; V(g, x - 0.09, x + 0.09, gy0, gy1, F, F + 0.18, 0xe8e8e4); }
  V(g, -gx - 0.1, gx + 0.1, gy1 - 0.08, gy1 + 0.1, F, F + 0.22, 0xe8e8e4); V(g, -gx - 0.1, gx + 0.1, gy0 - 0.12, gy0 + 0.04, F, F + 0.22, 0xe8e8e4);
  V(g, -gx, gx, gy1 - 0.95, gy1 - 0.85, F, F + 0.12, 0xe8e8e4);
  for (const x0 of [-5.6, -2.9, 3.4, 5.8]) { const s = B(g, 0.16, 1.8, 0.02, MG(0xd8eef6, 0.35), x0, (gy0 + gy1) / 2 - 0.3, F + 0.05); s.rotation.z = 0.6; }
  // 中の棚（ガラスごしに見える色の箱の列）
  for (const [x0, x1] of [[-6.2, -1.9], [1.9, 6.2]]) for (let r = 0; r < 3; r++) { const y = gy0 + 0.3 + r * 0.62; for (let x = x0; x < x1 - 0.2; x += 0.34) V(g, x, x + 0.26, y, y + 0.36, F - 0.06, F - 0.03, [0xf2b33d, 0xe8604a, 0x6cb2e0, 0x8cc65a, 0xf0e2b8][(Math.round(x * 3) + r * 2 + 10) % 5]); }
  // 自動ドア（まん中・ガラス 2 枚と上の箱）・入口のマット
  door(g, 0, FH, F + 0.08, 2.8, 2.9, { glass: true, frame: 0x9aa0a8, leaf: 0xdfe4e8 });
  V(g, -1.7, 1.7, FH + 2.95, FH + 3.35, F + 0.08, F + 0.4, 0x6a6e76);
  V(g, -1.6, 1.6, FH - 0.02, FH + 0.03, F + 0.3, F + 1.5, 0x3b5d8a);
  // 腰の石の帯（ガラスの下）
  band(g, w, d, FH, FH + 0.45, 0.06, sh(STONE, 1.12), [[-1.9, 1.9]]);
  // 赤い帯と大きな看板「スーパー」・小さな「やさい・おかし・おべんとう」
  V(g, -w / 2 - 0.1, w / 2 + 0.1, h - 1.6, h, F, F + 0.18, RED);
  V(g, -w / 2 - 0.1, w / 2 + 0.1, h - 1.7, h - 1.6, F, F + 0.26, RED2);
  sign(g, 'スーパー', 6.0, 1.3, { bg: 0xffffff, frame: RED2, fg: RED, side: 0xf2c0b8, k: 0.82 }, 0, h - 0.8, F + 0.18);
  sign(g, '野菜・お菓子', 3.4, 0.62, { bg: 0xfff4d8, frame: 0xc89c3c, fg: 0x7a4a1a, side: 0xd8c098 }, -5.4, h - 0.8, F + 0.18);
  sign(g, 'お弁当', 3.0, 0.62, { bg: 0xfff4d8, frame: 0xc89c3c, fg: 0x7a4a1a, side: 0xd8c098 }, 5.4, h - 0.8, F + 0.18);
  // しまのひさし（入口の左右）
  for (const sx of [-1, 1]) awning(g, sx * 4.35, gy1 + 0.02, F + 0.2, 4.4, 1.2, 0.5, 0xf08a24, 0xfffaf0, 10);
  // 平らな屋根・室外機・横と後ろの窓・裏口
  const R = flatRoof(g, w, d, h, WALL, RED2, { ph: 0.7 });
  acUnit(g, -4.5, R.deck, -2.4); acUnit(g, -2.4, R.deck, -2.4); acUnit(g, 4.6, R.deck, -2.2, Math.PI);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) win(g, sx * w / 2, 3.0, sz * 2.4, sx * Math.PI / 2, 1.5, 1.2, { frame: 0xffffff, sill: 0xd0cabc });
  door(g, 4.5, FH, -F, 1.4, 2.6, { col: 0x9aa0a8, frame: 0x6a6e76 }).rotation.y = Math.PI;
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) V(g, sx * w / 2 - 0.25, sx * w / 2 + 0.25, FH, h, sz * F - 0.25, sz * F + 0.25, sh(WALL, 0.9));
  // 柱の看板（左の角の前：太い柱・赤い箱・上に丸）
  const px = w / 2 + 1.6, pz = F + 1.6;
  V(g, px - 0.5, px + 0.5, 0, 0.3, pz - 0.5, pz + 0.5, STONE);
  C(g, 0.18, 0.18, 6.2, 0x8a8e96, px, 3.4, pz, 12);
  const pb = grp(g, px, 6.0, pz);
  V(pb, -1.2, 1.2, -0.9, 0.9, -0.3, 0.3, RED); V(pb, -1.28, 1.28, 0.86, 1.0, -0.36, 0.36, RED2); V(pb, -1.28, 1.28, -1.0, -0.86, -0.36, 0.36, RED2);
  sign(pb, 'スーパー', 2.1, 0.9, { bg: 0xffffff, frame: RED2, fg: RED, side: 0xf2c0b8, depth: 0.12, fw: 0.08 }, 0, 0, 0.3);
  sign(pb, 'スーパー', 2.1, 0.9, { bg: 0xffffff, frame: RED2, fg: RED, side: 0xf2c0b8, depth: 0.12, fw: 0.08 }, 0, 0, -0.3, Math.PI);
  // カート置き場（屋根つきの小屋根と 3 台のカート）
  const cx0 = -w / 2 - 0.6, cz0 = F + 2.6;
  for (const sx of [-1, 1]) C(g, 0.07, 0.07, 2.2, 0x8a8e96, cx0 + sx * 1.3, 1.1, cz0, 8);
  V(g, cx0 - 1.6, cx0 + 1.6, 2.2, 2.32, cz0 - 0.9, cz0 + 0.9, 0x7a8088); V(g, cx0 - 1.65, cx0 + 1.65, 2.32, 2.4, cz0 - 0.95, cz0 + 0.95, RED);
  for (let k = 0; k < 3; k++) cart(g, cx0 - 0.85 + k * 0.85, cz0, 0);
  // 店先の青果台（木の段と木箱）
  const fx0 = -4.3, fz0 = F + 1.35;
  V(g, fx0 - 1.5, fx0 + 1.5, 0, 0.55, fz0 - 0.45, fz0 + 0.45, 0x9a6a3a); V(g, fx0 - 1.5, fx0 + 1.5, 0.55, 0.95, fz0 - 0.45, fz0 - 0.05, 0x8a5c30);
  [[0xe8322a, -1.0, 0.55, 0.2], [0xf2a226, 0, 0.55, 0.2], [0x7cbf3a, 1.0, 0.55, 0.2], [0xf2d23a, -0.5, 0.95, -0.25], [0x9b4fb0, 0.5, 0.95, -0.25]].forEach(([c, x, y, z]) => fruitCrate(g, fx0 + x, y, fz0 + z, c));
  pot(g, 2.4, 0, F + 1.0, 0.8, 0xf2c23a); pot(g, -2.4, 0, F + 1.0, 0.8, 0xf2c23a);
  return g;
}

// =====================================================================
// 遊園地（門と柵・観覧車・メリーゴーランド・コーヒーカップ・きっぷ売り場・旗）。動く物は userData.update(t)
// =====================================================================
function makeHorse(col, mane) {
  const g = new THREE.Group();
  V(g, -0.18, 0.18, 0.55, 0.95, -0.55, 0.45, col);              // 胴
  V(g, -0.13, 0.13, 0.8, 1.35, 0.32, 0.6, col);                // 首
  V(g, -0.14, 0.14, 1.2, 1.46, 0.45, 0.95, col);               // 頭
  V(g, -0.1, 0.1, 1.22, 1.36, 0.92, 1.0, sh(col, 0.85));       // 鼻
  V(g, -0.04, 0.04, 0.85, 1.52, 0.26, 0.4, mane);               // たてがみ
  for (const sx of [-1, 1]) { V(g, sx * 0.06 - 0.03, sx * 0.06 + 0.03, 1.44, 1.6, 0.48, 0.56, col); S(g, 0.03, 0x222222, sx * 0.145, 1.36, 0.78, 1, 1, 1, 6); }
  for (const [x, z, a] of [[-0.11, 0.35, -0.5], [0.11, 0.35, -0.2], [-0.11, -0.42, 0.4], [0.11, -0.42, 0.15]]) { const l = V(g, -0.05, 0.05, -0.42, 0, -0.05, 0.05, col); l.position.set(x, 0.6, z); l.rotation.x = a; }
  V(g, -0.05, 0.05, 0.6, 0.92, -0.68, -0.55, mane);             // しっぽ
  V(g, -0.2, 0.2, 0.95, 1.0, -0.2, 0.15, 0xd84a3a);              // くら
  return g;
}
export function makePark() {
  const g = new THREE.Group();
  const UP = [];
  const W = 54, D = 44, X0 = -W / 2, X1 = W / 2, Z0 = -D / 2, Z1 = D / 2;
  // 床（明るい石の広場・ふちの石・芝の植え込み）
  V(g, X0, X1, 0, 0.12, Z0, Z1, 0xd9cdb4);
  for (let x = X0 + 2; x < X1 - 1; x += 4) for (let z = Z0 + 2; z < Z1 - 1; z += 4) V(g, x - 1.9, x + 1.9, 0.12, 0.15, z - 1.9, z + 1.9, (Math.round(x + z) / 4) % 2 ? 0xe2d7c0 : 0xd2c5aa);
  // 柵（白い柱と 2 本の横木。前は門の所をあける）
  const FENCE = 0xf6f2e6;
  const post = (x, z) => { V(g, x - 0.12, x + 0.12, 0.12, 1.35, z - 0.12, z + 0.12, FENCE); V(g, x - 0.16, x + 0.16, 1.35, 1.45, z - 0.16, z + 0.16, 0xd84a3a); };
  for (let x = X0; x <= X1 + 0.01; x += 2.25) { post(x, Z0); if (Math.abs(x) > 6.2) post(x, Z1); }
  for (let z = Z0; z <= Z1 + 0.01; z += 2.2) { post(X0, z); post(X1, z); }
  for (const y of [0.55, 1.05]) {
    V(g, X0, X1, y, y + 0.1, Z0 - 0.05, Z0 + 0.05, FENCE); V(g, X0 - 0.05, X0 + 0.05, y, y + 0.1, Z0, Z1, FENCE); V(g, X1 - 0.05, X1 + 0.05, y, y + 0.1, Z0, Z1, FENCE);
    V(g, X0, -6.2, y, y + 0.1, Z1 - 0.05, Z1 + 0.05, FENCE); V(g, 6.2, X1, y, y + 0.1, Z1 - 0.05, Z1 + 0.05, FENCE);
  }
  // 門（2 本の塔・しま屋根・旗・アーチの梁と看板「ゆうえんち」）
  for (const sx of [-1, 1]) {
    const tx = sx * 5.2, tz = Z1;
    V(g, tx - 1.1, tx + 1.1, 0.12, 0.5, tz - 1.1, tz + 1.1, 0xb8aa90);
    C(g, 0.85, 0.95, 6.6, 0xf4ead2, tx, 3.8, tz, 16);
    C(g, 1.05, 1.05, 0.3, 0xd84a3a, tx, 7.2, tz, 16);
    for (let k = 0; k < 8; k++) { const c = add(g, new THREE.ConeGeometry(1.25, 2.4, 16, 1, false, k * Math.PI / 4, Math.PI / 4), k % 2 ? 0xffffff : 0xd84a3a); c.position.set(tx, 8.55, tz); }
    C(g, 0.04, 0.04, 1.4, 0x6a6a6a, tx, 10.4, tz, 6);
    const fl = add(g, new THREE.BoxGeometry(0.9, 0.55, 0.04), sx > 0 ? 0x4aa0e0 : 0xf2c23a); fl.position.set(tx + 0.46, 10.75, tz);
    for (const yy of [2.0, 4.3]) { V(g, tx - 0.35, tx + 0.35, yy, yy + 0.9, tz + 0.82, tz + 0.95, 0x8fc4dc); V(g, tx - 0.42, tx + 0.42, yy - 0.08, yy, tz + 0.8, tz + 1.05, 0xd8c8a8); }
  }
  V(g, -4.3, 4.3, 6.1, 6.6, Z1 - 0.45, Z1 + 0.45, 0xd84a3a);
  V(g, -4.3, 4.3, 6.6, 6.75, Z1 - 0.55, Z1 + 0.55, 0xf2c23a);
  sign(g, '遊園地', 6.8, 1.25, { bg: 0xfff6dc, frame: 0xd84a3a, fg: 0xd8342c, side: 0xf0c890 }, 0, 7.55, Z1 + 0.25);
  // 旗の飾り（門から左右の柵へ）
  for (const sx of [-1, 1]) for (let k = 0; k < 9; k++) {
    const x = sx * (6.5 + k * 1.1), y = 5.5 - Math.sin((k + 0.5) / 9 * Math.PI) * 1.4 - k * 0.35;
    const f = add(g, new THREE.ConeGeometry(0.28, 0.6, 3), [0xd84a3a, 0xf2c23a, 0x4aa0e0, 0x7cc05a][k % 4]); f.position.set(x, y, Z1); f.rotation.x = Math.PI;
    if (k < 8) rod(g, [x, y + 0.3, Z1], [sx * (6.5 + (k + 1) * 1.1), 5.5 - Math.sin((k + 1.5) / 9 * Math.PI) * 1.4 - (k + 1) * 0.35 + 0.3, Z1], 0.02, 0x555555, 4);
  }
  for (const sx of [-1, 1]) rod(g, [sx * 5.2, 5.8, Z1], [sx * 6.5, 5.8, Z1], 0.02, 0x555555, 4);
  // きっぷ売り場（門の左の内側）
  { const b = grp(g, -10.5, 0.12, Z1 - 3.2);
    V(b, -1.6, 1.6, 0, 2.9, -1.2, 1.2, 0xf6e8c8); V(b, -1.7, 1.7, 0, 0.5, -1.3, 1.3, 0xd84a3a);
    V(b, -1.1, 1.1, 1.0, 2.2, 1.18, 1.26, 0x8fc4dc); V(b, -1.25, 1.25, 0.9, 1.0, 1.15, 1.6, 0xc89c64);
    for (let k = 0; k < 6; k++) { const c = add(b, new THREE.ConeGeometry(2.6, 1.6, 4, 1, false, Math.PI / 4 + k * 0, Math.PI * 2), k ? M(0xffffff) : M(0xd84a3a)); c.position.set(0, 3.7, 0); c.rotation.y = Math.PI / 4; c.scale.set(0.95, 1, 0.75); break; }
    sign(b, '切符', 1.9, 0.55, { bg: 0xffffff, frame: 0xd84a3a, fg: 0xd8342c, side: 0xf0c890, depth: 0.12, fw: 0.08 }, 0, 2.55, 1.2);
  }
  // ---------- 観覧車（奥の左）：A の字の足 4 本・軸・2 枚の輪・スポーク・明かり・ゴンドラ 12（いつも下向き） ----------
  // hub は「いちばん下のゴンドラの底（hub - R - 2.42）」が乗り場の段（0.75）より 0.6 上になる高さ（前は 12.4 で床に 0.27 めり込んでいた）
  const FW = { x: -10, z: -9, R: 9.5, hub: 15.4, half: 1.25 }; // 12/11：村人が中に座れる大きさのゴンドラ（下 4.48）にしたので、hub を上げて乗り場の段から 0.67 あける
  V(g, FW.x - 5.5, FW.x + 5.5, 0.12, 0.55, FW.z - 3.2, FW.z + 3.2, 0xb8aa90);    // 乗り場の台
  V(g, FW.x - 1.8, FW.x + 1.8, 0.55, 0.75, FW.z + 0.4 - 1.6, FW.z + 1.6, 0xc8b898);
  // 足 4 本：斜めの棒の切り口が台に沈まないよう、台の上に足の受け（鉄の板）を置いて、棒はその中から立ち上げる
  for (const sz of [-1, 1]) for (const sx of [-1, 1]) {
    const fx = FW.x + sx * 4.8, fz = FW.z + sz * 2.4;
    V(g, fx - 0.7, fx + 0.7, 0.55, 0.85, fz - 0.7, fz + 0.7, 0x8a8e96);
    rod(g, [fx, 0.7, fz], [FW.x, FW.hub, FW.z + sz * (FW.half + 0.3)], 0.32, 0xf4f4f4, 10);
  }
  for (const sz of [-1, 1]) rod(g, [FW.x - 2.4, 6.5, FW.z + sz * 1.9], [FW.x + 2.4, 6.5, FW.z + sz * 1.9], 0.16, 0xf4f4f4, 8);
  const ax = C(g, 0.42, 0.42, FW.half * 2 + 1.2, 0x7a7e86, FW.x, FW.hub, FW.z, 14); ax.rotation.x = Math.PI / 2;
  const wheel = grp(g, FW.x, FW.hub, FW.z);
  for (const sz of [-1, 1]) {
    const rim = add(wheel, new THREE.TorusGeometry(FW.R, 0.2, 8, 72), 0xe8484a); rim.position.z = sz * FW.half;
    const rim2 = add(wheel, new THREE.TorusGeometry(FW.R * 0.62, 0.12, 6, 56), 0xf4f4f4); rim2.position.z = sz * FW.half;
    for (let k = 0; k < 16; k++) { const a = k / 16 * Math.PI * 2; rod(wheel, [0, 0, sz * FW.half], [Math.cos(a) * FW.R, Math.sin(a) * FW.R, sz * FW.half], 0.07, 0xf4f4f4, 6); }
    disc(wheel, 1.1, 0.25, 0xf2c23a, 0, 0, sz * FW.half - 0.12, 20);
  }
  for (let k = 0; k < 24; k++) { const a = k / 24 * Math.PI * 2; S(wheel, 0.17, MG([0xfff0a0, 0xffb0c8, 0xa8e0ff][k % 3], 0.9), Math.cos(a) * (FW.R + 0.05), Math.sin(a) * (FW.R + 0.05), FW.half + 0.22, 1, 1, 1, 8); }
  const NG = 12, GC = [0xe8504a, 0xf2a226, 0xf2d23a, 0x7cc05a, 0x4aa0e0, 0x9b6fd0];
  const gon = [];
  for (let k = 0; k < NG; k++) {
    const a = k / NG * Math.PI * 2; rod(wheel, [Math.cos(a) * FW.R, Math.sin(a) * FW.R, -FW.half], [Math.cos(a) * FW.R, Math.sin(a) * FW.R, FW.half], 0.08, 0xd0d0d0, 6);
    const gp = grp(g, 0, 0, 0); const col = GC[k % GC.length];
    // ゴンドラ（中が空いた箱）：村人（背 3.8）が座れる大きさ。前後の壁は z ±0.97〜1.03（輪の内がわ 1.05 に当たらない）。腰の高さから上は窓（中の人が見える）
    rod(gp, [0, 0, 0], [0, -1.39, 0], 0.06, 0x7a7e86, 6);
    V(gp, -1.48, 1.48, -4.48, -4.22, -1.03, 1.03, sh(col, 0.7));            // 床
    for (const [y0, y1] of [[-4.22, -3.05], [-1.65, -1.45]]) {                // 腰の壁・上の帯
      for (const sz of [-1, 1]) V(gp, -1.39, 1.39, y0, y1, sz * 0.97, sz * 1.03, col);
      for (const sx of [-1, 1]) V(gp, sx * 1.33, sx * 1.39, y0, y1, -0.97, 0.97, col);
    }
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) V(gp, sx * 1.25, sx * 1.39, -3.05, -1.65, sz * 0.89, sz * 1.03, col); // すみの柱
    V(gp, -1.39, 1.39, -1.45, -1.39, -1.03, 1.03, 0xf6f2e6);                  // 天井
    const rf = add(gp, new THREE.ConeGeometry(1.94, 0.9, 4), sh(col, 0.75)); rf.position.y = -0.94; rf.rotation.y = Math.PI / 4; rf.scale.z = 0.727;
    gon.push({ gp, a });
  }
  UP.push((t) => {
    const r = t * 0.22; wheel.rotation.z = r;
    for (const q of gon) { const a = q.a + r; q.gp.position.set(FW.x + Math.cos(a) * FW.R, FW.hub + Math.sin(a) * FW.R, FW.z); q.gp.rotation.z = Math.sin(t * 1.3 + q.a * 3) * 0.04; }
  });
  // ---------- メリーゴーランド（奥の右）：段の台・まん中の柱・しまの円すい屋根・ふちのたれ幕と明かり・回る床と上下する馬 8 頭 ----------
  const MR = { x: 12, z: -7, r: 6.5 }; // 12/11：村人（背 3.8）がまたがれる馬（1.9 倍）にしたので、台を広げ（馬どうしが当たらない）、屋根を 1.0 上げた
  C(g, MR.r + 0.6, MR.r + 0.7, 0.4, 0xb8aa90, MR.x, 0.32, MR.z, 40);
  const mg = grp(g, MR.x, 0.52, MR.z);
  C(mg, MR.r, MR.r, 0.32, 0xf2e2b8, 0, 0.16, 0, 40); C(mg, MR.r + 0.06, MR.r + 0.06, 0.12, 0xd84a3a, 0, 0.3, 0, 40);
  C(mg, 0.9, 0.9, 6.2, 0xf6d8a0, 0, 3.4, 0, 16); C(mg, 1.0, 1.0, 0.3, 0xd4af37, 0, 0.5, 0, 16); C(mg, 1.0, 1.0, 0.3, 0xd4af37, 0, 6.3, 0, 16);
  for (let k = 0; k < 16; k++) { const c = add(mg, new THREE.ConeGeometry(MR.r + 0.5, 2.6, 32, 1, false, k * Math.PI / 8, Math.PI / 8), k % 2 ? 0xffffff : 0xd84a3a); c.position.y = 7.8; }
  C(mg, MR.r + 0.5, MR.r + 0.5, 0.7, 0xd84a3a, 0, 6.3, 0, 40, true);
  for (let k = 0; k < 20; k++) { const a = k / 20 * Math.PI * 2; S(mg, 0.13, MG(0xfff0a0, 0.9), Math.cos(a) * (MR.r + 0.56), 6.25, Math.sin(a) * (MR.r + 0.56), 1, 1, 1, 8); const sc = add(mg, new THREE.SphereGeometry(0.42, 10, 6, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), 0xf2c23a); sc.position.set(Math.cos(a + 0.157) * (MR.r + 0.5), 5.95, Math.sin(a + 0.157) * (MR.r + 0.5)); sc.rotation.y = -a; }
  S(mg, 0.4, 0xd4af37, 0, 9.2, 0, 1, 1, 1, 12); C(mg, 0.04, 0.04, 0.9, 0x6a6a6a, 0, 9.8, 0, 6);
  const horses = [];
  const HC = [[0xffffff, 0xf2c23a], [0x8a5a3a, 0x3a2a1a], [0xf4d8e8, 0xd84a8a], [0xd8e8f8, 0x4a7ad8]];
  for (let k = 0; k < 8; k++) {
    const a = k / 8 * Math.PI * 2, rr = MR.r - 1.3;
    const pole = C(mg, 0.07, 0.07, 5.7, 0xd4af37, Math.cos(a) * rr - Math.sin(a) * 1.0, 3.15, Math.sin(a) * rr + Math.cos(a) * 1.0, 8); // 柱は馬の首を通す（乗った人の顔・手より前）
    const hg = grp(mg, Math.cos(a) * rr, 0.3, Math.sin(a) * rr, -a); // 正面（+z）を回る向き（-a の接線）へ
    const hs = makeHorse(...HC[k % 4]); hs.scale.setScalar(1.9); hg.add(hs);
    horses.push({ hg, ph: k * 0.9, pole });
  }
  UP.push((t) => { mg.rotation.y = -t * 0.5; for (const h of horses) h.hg.position.y = 0.45 + (Math.sin(t * 2.2 + h.ph) * 0.5 + 0.5) * 0.5; });
  // ---------- コーヒーカップ（手前の右）：回る台と 4 つのカップ ----------
  const CU = { x: 13, z: 10, r: 4.6 };
  C(g, CU.r + 0.4, CU.r + 0.5, 0.3, 0xb8aa90, CU.x, 0.27, CU.z, 36);
  const cg = grp(g, CU.x, 0.42, CU.z);
  C(cg, CU.r, CU.r, 0.18, 0xb8e0f0, 0, 0.09, 0, 36);
  for (let k = 0; k < 8; k++) { const c = add(cg, new THREE.CylinderGeometry(CU.r - 0.05, CU.r - 0.05, 0.04, 36, 1, false, k * Math.PI / 4, Math.PI / 8), 0xffffff); c.position.y = 0.2; }
  C(cg, 0.7, 0.9, 1.6, 0xf2c23a, 0, 0.8, 0, 14); S(cg, 0.55, 0xd84a3a, 0, 1.75, 0, 1, 0.6, 1, 12);
  const cups = [];
  const CC = [0xf48ab0, 0x7cc05a, 0x4aa0e0, 0xf2a226];
  for (let k = 0; k < 4; k++) {
    const a = k / 4 * Math.PI * 2 + 0.4, rr = 2.7;
    const cp = grp(cg, Math.cos(a) * rr, 0.2, Math.sin(a) * rr); cp.scale.setScalar(1.5); // 村人が座れる大きさ（まん中のハンドルはなし：座った人の脚が当たる）
    C(cp, 0.35, 0.55, 0.25, 0xdcdcdc, 0, 0.12, 0, 14);
    const body = add(cp, new THREE.CylinderGeometry(1.05, 0.7, 1.0, 22, 1, true), new THREE.MeshLambertMaterial({ color: CC[k], side: THREE.DoubleSide })); body.position.y = 0.75;
    C(cp, 0.7, 0.7, 0.06, sh(CC[k], 0.7), 0, 0.28, 0, 22);
    const rimT = add(cp, new THREE.TorusGeometry(1.05, 0.08, 6, 26), 0xffffff); rimT.position.y = 1.25; rimT.rotation.x = Math.PI / 2;
    const hd = add(cp, new THREE.TorusGeometry(0.32, 0.09, 6, 14), CC[k]); hd.position.set(1.12, 0.78, 0);
    for (let j = 0; j < 6; j++) { const aa = j / 6 * Math.PI * 2; S(cp, 0.1, 0xffffff, Math.cos(aa) * 0.92, 0.85, Math.sin(aa) * 0.92, 1, 1, 0.4, 8).rotation.y = -aa; }
    cups.push({ cp, ph: k });
  }
  UP.push((t) => { cg.rotation.y = t * 0.35; for (const c of cups) c.cp.rotation.y = t * (1.1 + c.ph * 0.15) * (c.ph % 2 ? -1 : 1); });
  // ---------- 植え込み・ベンチ・街灯・ふうせん屋 ----------
  for (const [x, z] of [[-22, 14], [22, 16], [-22, -16], [3, -18], [24, -4], [-3, 6]]) {
    V(g, x - 1.4, x + 1.4, 0.12, 0.5, z - 1.4, z + 1.4, 0xb8aa90); V(g, x - 1.2, x + 1.2, 0.5, 0.56, z - 1.2, z + 1.2, 0x5e3d22);
    S(g, 1.05, 0x4f9a3e, x, 1.3, z, 1, 0.85, 1); S(g, 0.7, 0x5fae48, x + 0.4, 1.8, z + 0.3); for (let i = 0; i < 5; i++) S(g, 0.12, [0xf06a7a, 0xf2c23a, 0xffffff][i % 3], x + Math.cos(i * 1.3) * 0.9, 1.5 + (i % 2) * 0.3, z + Math.sin(i * 1.3) * 0.9, 1, 1, 1, 8);
  }
  for (const [x, z] of [[-6, 13], [6, 13], [-16, 4], [16, 2], [0, -2]]) {
    C(g, 0.1, 0.13, 3.6, 0x3a3a40, x, 1.9, z, 8); S(g, 0.36, MG(0xfff2c0, 0.8), x, 3.85, z, 1, 1, 1, 12); C(g, 0.42, 0.3, 0.14, 0x3a3a40, x, 4.2, z, 12);
  }
  for (const [x, z, r] of [[-3, 14, 0], [3, 14, Math.PI], [-18, 8, Math.PI / 2]]) { const bn = grp(g, x, 0.12, z, r); V(bn, -1.0, 1.0, 0.55, 0.68, -0.28, 0.28, 0xc89c64); V(bn, -1.0, 1.0, 0.75, 1.25, -0.34, -0.26, 0xc89c64); for (const sx of [-1, 1]) V(bn, sx * 0.85 - 0.06, sx * 0.85 + 0.06, 0, 0.55, -0.26, 0.26, 0x55575c); }
  { const b = grp(g, 18.5, 0.12, 17.5); V(b, -1.1, 1.1, 0, 1.1, -0.7, 0.7, 0xf2e2b8); V(b, -1.2, 1.2, 1.05, 1.2, -0.8, 0.8, 0xd84a3a);
    for (let k = 0; k < 7; k++) { const a = k * 0.9, x = Math.cos(a) * 0.55, z = Math.sin(a) * 0.35, y = 3.6 + (k % 3) * 0.45; rod(b, [0, 1.2, 0], [x, y - 0.45, z], 0.012, 0xeeeeee, 4); S(b, 0.42, [0xe8504a, 0xf2c23a, 0x4aa0e0, 0x7cc05a, 0xf48ab0][k % 5], x, y, z, 0.9, 1.1, 0.9, 12); } }
  g.userData.update = (t) => { for (const f of UP) f(t); };
  g.userData.update(0);
  g.userData.rides = { wheel: { gp: gon.map((q) => q.gp), FW }, merry: { hg: horses.map((h) => h.hg), pole: horses.map((h) => h.pole), MR }, cups: { cp: cups.map((c) => c.cp), CU } };
  return g;
}

// =====================================================================
// 田んぼ（あぜで区切った 4 枚・水を張った田と稲の株・用水路と水門・かかし・小さな納屋・立て札「たんぼ」）
// =====================================================================
export function makePaddy() {
  const g = new THREE.Group();
  const W = 34, D = 26, AW = 1.3, AH = 0.55, WY = 0.3;
  const MUD = 0x6a4f34, LEV = 0x8a6a42, GRASS = 0x6aa84a, WATER = new THREE.MeshLambertMaterial({ color: 0x6fa8b0, emissive: 0x1e3a40, emissiveIntensity: 0.25 });
  // 田の 4 枚（x を 2 つ・z を 2 つ）
  const xs = [[-W / 2 + AW, -AW / 2], [AW / 2, W / 2 - AW]], zs = [[-D / 2 + AW, -AW / 2], [AW / 2, D / 2 - AW]];
  // あぜ（外まわりと十字）。上は草、横は土
  const levee = (x0, x1, z0, z1) => { V(g, x0, x1, 0, AH, z0, z1, LEV); V(g, x0 + 0.04, x1 - 0.04, AH, AH + 0.08, z0 + 0.04, z1 - 0.04, GRASS); };
  levee(-W / 2, W / 2, -D / 2, -D / 2 + AW); levee(-W / 2, W / 2, D / 2 - AW, D / 2);
  levee(-W / 2, -W / 2 + AW, -D / 2 + AW, D / 2 - AW); levee(W / 2 - AW, W / 2, -D / 2 + AW, D / 2 - AW);
  levee(-AW / 2, AW / 2, -D / 2 + AW, D / 2 - AW); levee(-W / 2 + AW, -AW / 2, -AW / 2, AW / 2); levee(AW / 2, W / 2 - AW, -AW / 2, AW / 2);
  // 田（泥の底と水の面）と稲の株（InstancedMesh：1 株 4 本の葉）
  const blade = new THREE.BoxGeometry(0.09, 1, 0.05); blade.translate(0, 0.5, 0);
  const plots = [];
  for (const [x0, x1] of xs) for (const [z0, z1] of zs) plots.push({ x0, x1, z0, z1 });
  let n = 0; const pts = [];
  plots.forEach((p, pi) => {
    V(g, p.x0, p.x1, 0, 0.1, p.z0, p.z1, MUD);
    const wm = add(g, new THREE.BoxGeometry(p.x1 - p.x0, 0.04, p.z1 - p.z0), WATER); wm.position.set((p.x0 + p.x1) / 2, WY - 0.02, (p.z0 + p.z1) / 2); wm.castShadow = false;
    const ripe = pi === 1 || pi === 2; // 2 枚は実った金色、2 枚は青い稲
    for (let x = p.x0 + 0.6; x < p.x1 - 0.4; x += 0.85) for (let z = p.z0 + 0.6; z < p.z1 - 0.4; z += 0.75) { pts.push([x, z, ripe]); }
  });
  const IM = new THREE.InstancedMesh(blade, new THREE.MeshLambertMaterial({ color: 0xffffff }), pts.length * 4);
  IM.castShadow = true; IM.receiveShadow = true;
  const R = rng('paddy'), mtx = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), col = new THREE.Color();
  for (const [x, z, ripe] of pts) for (let k = 0; k < 4; k++) {
    const a = k / 4 * Math.PI * 2 + R() * 0.8, tilt = 0.18 + R() * 0.2, hgt = (ripe ? 1.05 : 0.85) + R() * 0.25;
    e.set(Math.sin(a) * tilt, R() * Math.PI, Math.cos(a) * tilt); q.setFromEuler(e);
    mtx.compose(new THREE.Vector3(x + (R() - 0.5) * 0.12, 0.08, z + (R() - 0.5) * 0.12), q, new THREE.Vector3(1, hgt, 1));
    IM.setMatrixAt(n, mtx);
    col.setHex(ripe ? (k % 2 ? 0xd8b448 : 0xc99e36) : (k % 2 ? 0x5fae48 : 0x4f9a3e)); IM.setColorAt(n, col); n++;
  }
  g.add(IM);
  // 実った稲の穂（たれた粒の房）
  const ear = new THREE.SphereGeometry(0.11, 6, 5); ear.scale(0.8, 1.6, 0.8);
  const ripePts = pts.filter((p) => p[2]);
  const EM = new THREE.InstancedMesh(ear, M(0xe2c25a), ripePts.length * 2); EM.castShadow = true;
  ripePts.forEach(([x, z], i) => { for (let k = 0; k < 2; k++) { const a = k * Math.PI + i; mtx.compose(new THREE.Vector3(x + Math.cos(a) * 0.22, 1.05, z + Math.sin(a) * 0.22), q.setFromEuler(e.set(Math.cos(a) * 0.6, 0, -Math.sin(a) * 0.6)), new THREE.Vector3(1, 1, 1)); EM.setMatrixAt(i * 2 + k, mtx); } });
  g.add(EM);
  // 用水路（奥の外。石のふち・水）と水門（木の板と柱）
  const cz = -D / 2 - 1.3;
  V(g, -W / 2, W / 2, 0, 0.5, cz - 1.0, cz - 0.7, 0x9a968c); V(g, -W / 2, W / 2, 0, 0.5, cz + 0.7, cz + 1.0, 0x9a968c); V(g, -W / 2, W / 2, 0, 0.08, cz - 0.7, cz + 0.7, 0x5a6a62);
  { const w2 = add(g, new THREE.BoxGeometry(W, 0.04, 1.4), WATER); w2.position.set(0, 0.34, cz); w2.castShadow = false; }
  for (const x of [-8.5, 8.5]) { V(g, x - 0.75, x - 0.55, 0, 1.6, cz + 0.6, cz + 1.4, 0x7a5a3a); V(g, x + 0.55, x + 0.75, 0, 1.6, cz + 0.6, cz + 1.4, 0x7a5a3a); V(g, x - 0.55, x + 0.55, 0.3, 1.0, cz + 0.85, cz + 1.0, 0x9a7448); V(g, x - 0.8, x + 0.8, 1.6, 1.78, cz + 0.55, cz + 1.45, 0x5e3d22); }
  // かかし（あぜの十字のまん中に立てる：柱・横木・服・顔・麦わら帽子）
  { const s = grp(g, 0, AH + 0.08, 0);
    C(s, 0.09, 0.09, 3.0, 0x7a5a3a, 0, 1.5, 0, 8); rod(s, [-1.3, 2.2, 0], [1.3, 2.2, 0], 0.07, 0x7a5a3a, 6);
    V(s, -0.55, 0.55, 1.3, 2.4, -0.3, 0.3, 0x3a6ab0); for (const sx of [-1, 1]) V(s, sx * 0.55, sx * 1.3, 2.05, 2.35, -0.22, 0.22, 0x3a6ab0);
    for (const sx of [-1, 1]) S(s, 0.16, 0xe8c87a, sx * 1.4, 2.2, 0, 1, 1, 1, 8);
    S(s, 0.42, 0xf4ead2, 0, 2.85, 0, 1, 1, 1, 14); for (const sx of [-1, 1]) S(s, 0.06, 0x222222, sx * 0.14, 2.9, 0.38, 1, 1, 0.5, 6);
    const m = add(s, new THREE.TorusGeometry(0.13, 0.03, 6, 12, Math.PI), 0x8a3a2a); m.position.set(0, 2.76, 0.39); m.rotation.z = Math.PI;
    C(s, 0.8, 0.8, 0.06, 0xe2c25a, 0, 3.12, 0, 20); C(s, 0.36, 0.42, 0.36, 0xe2c25a, 0, 3.32, 0, 16); C(s, 0.43, 0.43, 0.1, 0xc0392b, 0, 3.2, 0, 16);
  }
  // 小さな納屋（手前の右の外：板の壁・トタンの屋根・わらの束）
  { const b = grp(g, W / 2 + 4.0, 0, D / 2 - 3.0, -Math.PI / 2);
    base(b, 4.2, 3.6, 0.3, 'barn', 0x8d8b86);
    V(b, -2.1, 2.1, 0.3, 3.0, -1.8, 1.8, 0x9a6a3a);
    for (let x = -2.0; x < 2.05; x += 0.42) V(b, x, x + 0.06, 0.3, 3.0, 1.8, 1.86, 0x7a4f2a);
    gableRoof(b, 4.2, 3.6, 3.0, 0x8a9aa4, 0x9a6a3a, { rh: 1.4, ov: 0.45, sx: 0.35, wood: 0x5e3d22 });
    door(b, 0, 0.3, 1.86, 1.6, 2.2, { col: 0x7a4f2a, frame: 0x4a301a });
    for (let k = 0; k < 3; k++) { const st = C(b, 0.4, 0.45, 1.0, 0xe2c25a, -1.4 + k * 0.85 + (k === 2 ? 2.0 : 0), 0.5, 2.6, 12); st.rotation.z = 0; C(b, 0.42, 0.42, 0.08, 0xb08a3a, st.position.x, 0.62, 2.6, 12); }
  }
  // 立て札「たんぼ」（手前のあぜの前）
  { const s = grp(g, -W / 2 + 4, 0, D / 2 + 1.0);
    for (const sx of [-1, 1]) V(s, sx * 1.2 - 0.1, sx * 1.2 + 0.1, 0, 1.9, -0.1, 0.1, 0x7a5a3a);
    sign(s, '田んぼ', 2.8, 0.9, { bg: 0xf6ead0, frame: 0x7a5a3a, fg: 0x5a3a1a, side: 0xc8a878 }, 0, 1.5, 0.1);
  }
  return g;
}
export const NEW21 = { dentist: makeDentist, super: makeSuper, park: makePark, paddy: makePaddy };

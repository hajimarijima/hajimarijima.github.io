// 施設のカード（js/facilitycard.js）で見せる「中の部屋」。広さは島の建物の外（js/play/village.js の makeHospital・makePharmacy）と同じ数字で組む。
//   単位は village.js と同じ「動画の単位」（村人の背 3.8・病院の 1 階の高さ 4）。床の上の面が y=0。奥の壁と左の壁だけ立てて、手前と右はあけて中を見せる。
//   病院：外来＝本館の 1 階（26 × 12）、病棟＝西の病棟の棟の 2 階（12.5 × 22）。薬局：店の中（11.3 × 8.65・天井 4.8）。窓は外の窓と同じ所。
//   凹凸：床のタイルは目地（1 段低い）の上に並べる・壁は腰板と笠木と幅木・窓は枠が出て窓台が出る・家具は角を丸め、取っ手・枕・シーツのしわをつける。
//   置き方：下の物の上の面の高さを y0 にして積むので、すき間もめり込みもない。
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

const MC = new Map();
const M = (c, o) => { const k = c + (o ? JSON.stringify(o) : ''); let m = MC.get(k); if (!m) { m = new THREE.MeshLambertMaterial({ color: c, ...(o || {}) }); MC.set(k, m); } return m; };
const mesh = (g, geo, c, x, y, z) => { const m = new THREE.Mesh(geo, typeof c === 'number' ? M(c) : c); m.position.set(x, y, z); m.castShadow = m.receiveShadow = true; g.add(m); return m; };
// 箱（下の面が y0）と角を丸めた箱
export const B = (g, w, h, d, c, x, y0, z) => mesh(g, new THREE.BoxGeometry(w, h, d), c, x, y0 + h / 2, z);
const R = (g, w, h, d, r, c, x, y0, z) => mesh(g, new RoundedBoxGeometry(w, h, d, 3, Math.min(r, w / 2 - 0.001, h / 2 - 0.001, d / 2 - 0.001)), c, x, y0 + h / 2, z);
const CY = (g, rt, rb, h, c, x, y0, z, seg = 16) => mesh(g, new THREE.CylinderGeometry(rt, rb, h, seg), c, x, y0 + h / 2, z);
const at = (g, x, z, ry = 0) => { const q = new THREE.Group(); q.position.set(x, 0, z); q.rotation.y = ry; g.add(q); return q; };
export function label(text, w, h, bg, fg, frame) { // 字の札（キャンバス）。1 行
  const cv = document.createElement('canvas'); cv.width = 512; cv.height = Math.max(32, Math.round(512 * h / w));
  const x = cv.getContext('2d'); x.fillStyle = bg; x.fillRect(0, 0, cv.width, cv.height);
  if (frame) { x.strokeStyle = frame; x.lineWidth = cv.height * 0.08; x.strokeRect(0, 0, cv.width, cv.height); }
  let fs = Math.round(cv.height * 0.6); x.font = `900 ${fs}px "BIZ UDPGothic","Yu Gothic",sans-serif`;
  while (x.measureText(text).width > cv.width * 0.9 && fs > 8) { fs -= 2; x.font = `900 ${fs}px "BIZ UDPGothic","Yu Gothic",sans-serif`; }
  x.fillStyle = fg; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(text, cv.width / 2, cv.height / 2 + fs * 0.05);
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return new THREE.MeshLambertMaterial({ map: t });
}
// 壁にかける札（枠つき）。nz は壁の面の向き（奥の壁 = +z、左の壁 = +x）
function wallSign(g, text, w, h, bg, fg, x, y0, z, side = 'back') {
  const q = side === 'back' ? at(g, x, z) : at(g, x, z, Math.PI / 2);
  R(q, w + 0.16, h + 0.16, 0.08, 0.03, 0x8a6a48, 0, y0 - 0.08, 0.04);
  B(q, w, h, 0.02, label(text, w, h, bg, fg), 0, y0, 0.09);
  return q;
}

// ---------- 床・壁 ----------
// 床のタイル：目地の板（上の面 -0.05）の上に、目地の幅だけ小さいタイル（上の面 0）を並べる
function tiles(g, x0, x1, z0, z1, size, cA, cB, grout) {
  B(g, x1 - x0, 0.25, z1 - z0, grout, (x0 + x1) / 2, -0.3, (z0 + z1) / 2).castShadow = false;
  const nx = Math.max(1, Math.round((x1 - x0) / size)), nz = Math.max(1, Math.round((z1 - z0) / size)), cw = (x1 - x0) / nx, cd = (z1 - z0) / nz, gap = 0.07;
  const geo = new RoundedBoxGeometry(cw - gap, 0.08, cd - gap, 1, 0.02);
  const im = new THREE.InstancedMesh(geo, new THREE.MeshLambertMaterial(), nx * nz), o = new THREE.Object3D(), col = new THREE.Color();
  let k = 0;
  for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) {
    o.position.set(x0 + (i + 0.5) * cw, -0.04, z0 + (j + 0.5) * cd); o.updateMatrix(); im.setMatrixAt(k, o.matrix);
    col.setHex((i + j) % 2 ? cA : cB).multiplyScalar(0.96 + ((i * 7 + j * 13) % 5) * 0.015); im.setColorAt(k++, col);
  }
  im.receiveShadow = true; g.add(im);
}
// 奥の壁（z = z0 の面）と左の壁（x = x0 の面）。腰板・笠木・幅木つき。T は壁の厚さ
function walls(g, s) {
  const { x0, x1, z0, z1, H, wall, wain, cap, base } = s, T = 0.3, WH = s.wainH || 1.15;
  B(g, x1 - x0 + T, H + 0.3, T, wall, (x0 + x1) / 2 - T / 2, -0.3, z0 - T / 2);
  B(g, T, H + 0.3, z1 - z0, wall, x0 - T / 2, -0.3, (z0 + z1) / 2);
  // 腰板（縦の目地の板を並べる）・笠木（出っぱる）・幅木（もっと出っぱる）
  // 扉の所（gaps）は腰板・笠木・幅木をあける
  const G = s.gaps || {}, hit = (side, a, b) => (G[side] || []).some(([c, d]) => a < d && b > c);
  const segs = (side, a, b) => { let out = [[a, b]]; for (const [c, d] of G[side] || []) out = out.flatMap(([p, q]) => (c >= q || d <= p ? [[p, q]] : [[p, c], [d, q]].filter(([u, v]) => v - u > 0.05))); return out; };
  const pan = (len, put) => { const n = Math.max(1, Math.round(len / 0.9)), w = len / n; for (let i = 0; i < n; i++) put(i, w); };
  pan(x1 - x0, (i, w) => { const a = x0 + i * w; if (!hit('back', a, a + w)) R(g, w - 0.03, WH, 0.07, 0.015, wain, a + w / 2, 0, z0 + 0.035); });
  pan(z1 - z0, (i, w) => { const a = z0 + i * w; if (!hit('left', a, a + w)) R(g, 0.07, WH, w - 0.03, 0.015, wain, x0 + 0.035, 0, a + w / 2); });
  for (const [a, b] of segs('back', x0, x1)) { R(g, b - a, 0.09, 0.13, 0.02, cap, (a + b) / 2, WH, z0 + 0.065); R(g, b - a, 0.24, 0.12, 0.02, base, (a + b) / 2, 0, z0 + 0.06); }
  for (const [a, b] of segs('left', z0, z1)) { R(g, 0.13, 0.09, b - a, 0.02, cap, x0 + 0.065, WH, (a + b) / 2); R(g, 0.12, 0.24, b - a, 0.02, base, x0 + 0.06, 0, (a + b) / 2); }
  // 天井の見切り（壁の上のふち）
  R(g, x1 - x0, 0.16, 0.12, 0.02, cap, (x0 + x1) / 2, H - 0.16, z0 + 0.06); R(g, 0.12, 0.16, z1 - z0, 0.02, cap, x0 + 0.06, H - 0.16, (z0 + z1) / 2);
}
// 窓（壁の面に。枠が出て、ガラスは枠の奥、窓台が下に出る）。side：'back' | 'left'
function windowAt(g, x, z, yc, w, h, side) {
  const q = side === 'back' ? at(g, x, z) : at(g, x, z, Math.PI / 2), FR = 0xe8ecef, y0 = yc - h / 2;
  B(q, w, h, 0.02, M(0xa8d8f0, { emissive: 0x2a4a5a }), 0, y0, 0.01);
  B(q, w + 0.24, 0.12, 0.14, FR, 0, y0 + h, 0.07); B(q, w + 0.24, 0.12, 0.14, FR, 0, y0 - 0.12, 0.07);
  for (const s of [-1, 1]) B(q, 0.12, h, 0.14, FR, s * (w / 2 + 0.06), y0, 0.07);
  B(q, 0.06, h, 0.08, FR, 0, y0, 0.06); B(q, w, 0.05, 0.06, FR, 0, y0 + h * 0.62, 0.05);
  R(q, w + 0.44, 0.08, 0.3, 0.02, 0xd8dde1, 0, y0 - 0.2, 0.15); // 窓台
}
// 扉（壁の面に）：枠・へこんだ板 2 枚・取っ手
function doorAt(g, x, z, w, h, c, side, text) {
  const q = side === 'back' ? at(g, x, z) : at(g, x, z, Math.PI / 2);
  B(q, w + 0.3, 0.15, 0.16, 0xd8dde1, 0, h, 0.08); for (const s of [-1, 1]) B(q, 0.15, h, 0.16, 0xd8dde1, s * (w / 2 + 0.075), 0, 0.08);
  B(q, w, h, 0.05, c, 0, 0, 0.025);
  for (const y of [0.25, h * 0.52]) R(q, w - 0.4, h * 0.4, 0.04, 0.015, new THREE.Color(c).multiplyScalar(1.08).getHex(), 0, y, 0.07);
  R(q, 0.08, 0.5, 0.08, 0.03, 0x9aa3ab, w / 2 - 0.25, h * 0.42, 0.13); B(q, 0.06, 0.06, 0.06, 0x9aa3ab, w / 2 - 0.25, h * 0.47, 0.06);
  if (text) wallSign(q, text, 1.6, 0.42, '#ffffff', '#2f6f9f', 0, h + 0.3, 0); // 枠の上（h + 0.15）からはなして壁にかける
}

// ---------- 家具（どれも前が +z） ----------
function plant(g, x, z, s = 1) {
  const q = at(g, x, z); q.scale.setScalar(s);
  R(q, 0.8, 0.75, 0.8, 0.08, 0xc8723e, 0, 0, 0); R(q, 0.9, 0.1, 0.9, 0.04, 0xb0602f, 0, 0.75, 0); B(q, 0.72, 0.04, 0.72, 0x5a3a22, 0, 0.81, 0);
  for (const [px, py, pz, r, c] of [[0, 1.25, 0, 0.5, 0x4f9a3e], [-0.22, 1.05, 0.12, 0.34, 0x5fae45], [0.25, 1.1, -0.1, 0.36, 0x6cbf54], [0.05, 1.7, 0.02, 0.32, 0x5fae45]]) { const b = new THREE.Mesh(new THREE.IcosahedronGeometry(r, 1), M(c)); b.position.set(px, py, pz); b.castShadow = true; q.add(b); }
  return q;
}
function bench(g, x, z, ry, len, c) { // 待合のベンチ（背は -z）
  const q = at(g, x, z, ry);
  for (const s of [-1, 1]) for (const t of [-1, 1]) B(q, 0.1, 0.75, 0.1, 0x6a7178, s * (len / 2 - 0.25), 0, t * 0.32);
  R(q, len, 0.12, 0.9, 0.04, 0x8a9198, 0, 0.75, 0);
  const n = Math.max(1, Math.round(len / 1.1)), w = len / n;
  for (let i = 0; i < n; i++) { R(q, w - 0.06, 0.16, 0.84, 0.07, c, -len / 2 + (i + 0.5) * w, 0.87, 0.02); R(q, w - 0.06, 0.62, 0.14, 0.06, c, -len / 2 + (i + 0.5) * w, 1.03, -0.33); }
  for (const s of [-1, 1]) B(q, 0.08, 0.7, 0.08, 0x6a7178, s * (len / 2 - 0.25), 0.87, -0.44);
  return q;
}
function chair(g, x, z, ry, c) { // 事務のいす（キャスターの台・軸・座面・背）
  const q = at(g, x, z, ry);
  for (let k = 0; k < 5; k++) { const a = (k / 5) * Math.PI * 2, arm = B(q, 0.08, 0.06, 0.42, 0x3a3f46, Math.sin(a) * 0.2, 0.06, Math.cos(a) * 0.2); arm.rotation.y = a; CY(q, 0.05, 0.05, 0.06, 0x2a2e34, Math.sin(a) * 0.4, 0, Math.cos(a) * 0.4, 8); }
  CY(q, 0.06, 0.06, 0.73, 0x5a6068, 0, 0.12, 0, 10);
  R(q, 0.8, 0.16, 0.8, 0.07, c, 0, 0.85, 0); R(q, 0.76, 0.85, 0.14, 0.07, c, 0, 1.01, -0.35);
  return q;
}
function stool(g, x, z, c) { const q = at(g, x, z); CY(q, 0.28, 0.32, 0.06, 0x3a3f46, 0, 0, 0); CY(q, 0.05, 0.05, 0.6, 0x5a6068, 0, 0.06, 0, 8); CY(q, 0.34, 0.34, 0.16, c, 0, 0.66, 0, 20); return q; }
function desk(g, x, z, ry, w, d, top = 0xc9a26b, body = 0xe9e3d6) { // 机：天板・左の板・右の引き出し（取っ手）
  const q = at(g, x, z, ry), h = 1.25;
  R(q, w, 0.1, d, 0.03, top, 0, h - 0.1, 0);
  B(q, 0.1, h - 0.1, d - 0.12, body, -w / 2 + 0.11, 0, 0);
  R(q, 0.8, h - 0.1, d - 0.12, 0.03, body, w / 2 - 0.46, 0, 0);
  for (let k = 0; k < 3; k++) { const y = 0.08 + k * 0.36; R(q, 0.7, 0.3, 0.03, 0.01, 0xf4f0e6, w / 2 - 0.46, y, (d - 0.12) / 2 + 0.015); R(q, 0.26, 0.05, 0.05, 0.02, 0x8a9198, w / 2 - 0.46, y + 0.2, (d - 0.12) / 2 + 0.05); }
  B(q, w - 1.0, 0.6, 0.06, body, -0.4, 0.45, -(d - 0.12) / 2 + 0.03);
  return q;
}
function monitor(q, x, y0, z, ry = 0) { // 机の上の画面（台・首・画面・ガラス）
  const m = new THREE.Group(); m.position.set(x, y0, z); m.rotation.y = ry; q.add(m);
  R(m, 0.42, 0.04, 0.3, 0.015, 0x2a2e34, 0, 0, 0); B(m, 0.08, 0.42, 0.08, 0x2a2e34, 0, 0.04, -0.06);
  R(m, 1.0, 0.62, 0.08, 0.02, 0x2a2e34, 0, 0.46, -0.02); B(m, 0.9, 0.52, 0.02, M(0x7fc4f0, { emissive: 0x1a3a50 }), 0, 0.51, 0.025);
  R(m, 0.8, 0.03, 0.28, 0.01, 0x44484f, 0, 0, 0.35);
  return m;
}
function bed(g, x, z, ry, blanket = 0x7fb3e6) { // ベッド（頭は -z）：脚・台・頭と足の板・マットレス・掛け布団としわ・折り返し・枕
  const q = at(g, x, z, ry);
  for (const s of [-1, 1]) for (const t of [-1, 1]) { B(q, 0.12, 0.45, 0.12, 0x9aa7b0, s * 0.8, 0.1, t * 1.6); CY(q, 0.08, 0.08, 0.1, 0x2a2e34, s * 0.8, 0, t * 1.6, 10); }
  R(q, 1.9, 0.3, 3.6, 0.06, 0xb9c6ce, 0, 0.55, 0);
  R(q, 1.96, 1.55, 0.14, 0.06, 0xd4dde3, 0, 0.2, -1.87); R(q, 1.96, 1.15, 0.12, 0.05, 0xd4dde3, 0, 0.2, 1.86);
  R(q, 1.8, 0.32, 3.5, 0.1, 0xfafcff, 0, 0.85, 0);
  R(q, 1.86, 0.12, 2.25, 0.05, blanket, 0, 1.12, 0.6);
  for (const [zz, a] of [[0.0, 0.1], [0.55, -0.07], [1.15, 0.05]]) { const w = R(q, 1.6, 0.06, 0.1, 0.03, new THREE.Color(blanket).multiplyScalar(0.9).getHex(), 0, 1.2, zz + 0.3); w.rotation.y = a; } // しわ
  R(q, 1.88, 0.14, 0.32, 0.06, 0xffffff, 0, 1.13, -0.48); // 折り返したシーツ
  const p = R(q, 1.2, 0.28, 0.62, 0.13, 0xf4f8ff, 0, 1.15, -1.35); p.rotation.y = 0.04; // 枕
  return q;
}
function sideTable(g, x, z, ry) { // 床頭台（引き出しと戸・取っ手・水さし）
  const q = at(g, x, z, ry);
  R(q, 0.85, 1.05, 0.75, 0.04, 0xe9e3d6, 0, 0, 0);
  R(q, 0.72, 0.26, 0.03, 0.01, 0xf6f1e6, 0, 0.7, 0.39); R(q, 0.26, 0.05, 0.05, 0.02, 0x8a9198, 0, 0.8, 0.42);
  R(q, 0.72, 0.5, 0.03, 0.01, 0xf6f1e6, 0, 0.1, 0.39); R(q, 0.05, 0.22, 0.05, 0.02, 0x8a9198, 0.26, 0.3, 0.42);
  CY(q, 0.1, 0.12, 0.32, M(0xbfe6f5, { transparent: true, opacity: 0.8 }), -0.15, 1.05, 0, 12); CY(q, 0.07, 0.07, 0.16, 0xffffff, 0.18, 1.05, 0.05, 12);
  return q;
}
function curtain(g, x, z, ry, len, c, open = 0.5) { // カーテン（足つきの柱・横棒・輪・ひだ）
  const q = at(g, x, z, ry), H = 2.95;
  for (const s of [-1, 1]) { R(q, 0.5, 0.06, 0.5, 0.02, 0x9aa3ab, s * len / 2, 0, 0); B(q, 0.08, H, 0.08, 0xb9c1c8, s * len / 2, 0.06, 0); }
  B(q, len + 0.08, 0.06, 0.08, 0xb9c1c8, 0, H, 0);
  const n = Math.max(2, Math.round((len * open) / 0.3)), pw = 0.34;
  for (let i = 0; i < n; i++) {
    const px = -len / 2 + 0.2 + i * 0.28, p = B(q, pw, 2.5, 0.04, c, px, 0.36, 0); p.rotation.y = i % 2 ? 0.45 : -0.45;
    B(q, 0.04, 0.1, 0.04, 0x9aa3ab, px, 2.86, 0);
  }
  return q;
}
function examBed(g, x, z, ry) { // 診察台（脚・台・ビニールの台・枕・紙のロール）
  const q = at(g, x, z, ry);
  for (const s of [-1, 1]) R(q, 1.2, 0.9, 0.2, 0.04, 0xd4dde3, 0, 0, s * 1.4);
  B(q, 0.1, 0.5, 2.6, 0xb9c1c8, 0, 0.2, 0);
  R(q, 1.4, 0.24, 3.4, 0.1, 0x7ac0a8, 0, 0.9, 0);
  R(q, 1.0, 0.2, 0.55, 0.09, 0x6ab098, 0, 1.14, -1.3);
  R(q, 1.2, 0.02, 2.2, 0.01, 0xffffff, 0, 1.14, 0.45); CY(q, 0.12, 0.12, 1.25, 0xf6f6f2, 0, 0.5, 1.75, 12).rotation.z = Math.PI / 2;
  B(q, 0.06, 0.14, 0.2, 0xb9c1c8, -0.62, 0.38, 1.75); B(q, 0.06, 0.14, 0.2, 0xb9c1c8, 0.62, 0.38, 1.75);
  return q;
}
function cabinet(g, x, z, ry, w, h, d, glass = true) { // 戸だな（ガラスの戸・中の段とびん・取っ手）
  const q = at(g, x, z, ry);
  R(q, w, h, d, 0.04, 0xf4f4f0, 0, 0, 0);
  if (glass) {
    const n = 2, dw = (w - 0.2) / n;
    for (let i = 0; i < n; i++) { const cx = -w / 2 + 0.1 + (i + 0.5) * dw; B(q, dw - 0.06, h * 0.5, 0.03, M(0xbfe6f5, { transparent: true, opacity: 0.55 }), cx, h * 0.42, d / 2 + 0.015); R(q, 0.05, 0.3, 0.05, 0.02, 0x8a9198, cx + (i ? -1 : 1) * (dw / 2 - 0.12), h * 0.6, d / 2 + 0.05); }
    for (let k = 0; k < 5; k++) CY(q, 0.08, 0.08, 0.24, [0xf06a6a, 0x6ac0f0, 0xf6d36a, 0x8ad87a, 0xb48ae6][k], -w / 2 + 0.3 + k * (w - 0.6) / 4, h, 0, 10);
    for (let i = 0; i < 2; i++) { R(q, w / 2 - 0.16, h * 0.3, 0.03, 0.01, 0xfafaf6, -w / 4 + i * w / 2, 0.1, d / 2 + 0.015); R(q, 0.22, 0.05, 0.05, 0.02, 0x8a9198, -w / 4 + i * w / 2, h * 0.3, d / 2 + 0.05); }
  }
  return q;
}
function shelfUnit(g, x, z, ry, w, d, h, n, seed, cols) { // 薬のたな（側板・段・背板・箱）
  const q = at(g, x, z, ry);
  B(q, w, h, 0.06, 0xe8d6b8, 0, 0, -d / 2 + 0.03);
  for (const s of [-1, 1]) R(q, 0.08, h, d, 0.02, 0xc9a26b, s * (w / 2 - 0.04), 0, 0);
  for (let k = 0; k <= n; k++) {
    const y = k === 0 ? 0 : 0.12 + k * ((h - 0.2) / n) - 0.06;
    R(q, w - 0.16, k === 0 ? 0.14 : 0.06, d - 0.06, 0.015, 0xc9a26b, 0, y, 0.03);
    if (k === n) break;
    const top = y + (k === 0 ? 0.14 : 0.06), room = (h - 0.2) / n - 0.16, m = Math.max(2, Math.floor((w - 0.3) / 0.36));
    for (let i = 0; i < m; i++) { const hh = Math.min(room, 0.3 + ((i + k + seed) % 3) * 0.08), c = cols[(i * 3 + k * 2 + seed) % cols.length]; R(q, 0.3, hh, 0.32, 0.03, c, -w / 2 + 0.25 + i * ((w - 0.5) / (m - 1)), top, 0); }
  }
  return q;
}
function clock(g, x, y, z, side = 'back') { const q = side === 'back' ? at(g, x, z) : at(g, x, z, Math.PI / 2); const c = CY(q, 0.4, 0.4, 0.08, 0x3a434c, 0, y - 0.04, 0.04, 24); c.rotation.x = Math.PI / 2; c.position.set(0, y, 0.04); const f = CY(q, 0.34, 0.34, 0.02, 0xffffff, 0, 0, 0, 24); f.rotation.x = Math.PI / 2; f.position.set(0, y, 0.09); B(q, 0.04, 0.24, 0.02, 0x2a2e34, 0, y - 0.02, 0.105); B(q, 0.18, 0.035, 0.02, 0x2a2e34, 0.08, y, 0.105); }
function board(g, x, y0, z, w, h, side = 'back') { // 掲示板（枠・コルク・紙）
  const q = side === 'back' ? at(g, x, z) : at(g, x, z, Math.PI / 2);
  R(q, w + 0.14, h + 0.14, 0.08, 0.03, 0x8a6a48, 0, y0 - 0.07, 0.04); B(q, w, h, 0.02, 0xc89a62, 0, y0, 0.09);
  const P = [0xffffff, 0xfff3c4, 0xdcefd8, 0xe8f0ff];
  for (let i = 0; i < 5; i++) { const pw = 0.42 + (i % 2) * 0.12, ph = 0.55 - (i % 3) * 0.08, px = -w / 2 + 0.35 + i * (w - 0.7) / 4, py = y0 + 0.12 + ((i * 7) % 3) * 0.08; const p = B(q, pw, ph, 0.01, P[i % 4], px, py, 0.105); p.rotation.z = (i % 2 ? 1 : -1) * 0.05; B(q, 0.06, 0.06, 0.02, 0xe04a4a, px, py + ph - 0.08, 0.115); }
}

// ---------- 病院・外来（本館の 1 階） ----------
//   外：本館 x -13〜13・z -6〜6、1 階の高さ 4（床 0.5 から）。壁の内側は 0.3 内。うしろの窓は x = -11.5 + 2.3k（11 枚）・高さのまん中は床から 2.1
export function hospitalOutpatient() {
  const g = new THREE.Group(), x0 = -12.7, x1 = 12.7, z0 = -5.7, z1 = 5.7, H = 3.7;
  tiles(g, x0, x1, z0, z1, 1.0, 0xe4efe9, 0xd3e6dc, 0x9fb5aa);
  walls(g, { x0, x1, z0, z1, H, wall: 0xf4f6f2, wain: 0x9cc8b8, cap: 0x7fae9c, base: 0x5f8f7e, gaps: { left: [[2.45, 4.75]] } });
  for (let k = 0; k < 11; k++) windowAt(g, -11.5 + k * 2.3, z0, 2.1, 1.4, 1.7, 'back');
  doorAt(g, x0, 3.6, 2.0, 2.6, 0xd8e8f0, 'left', '病棟へ');                     // 西の病棟の棟へ
  // 診察室（西）：腰壁＋すりガラスの仕切り 2 面（入口あり）
  const px = -5.8, pz = 1.6; // 東の仕切りは窓（x -6.9・-4.6）のあいだ
  const part = (x, z, w, d) => { R(g, w, 1.0, d, 0.03, 0xe9eef0, x, 0, z); R(g, w + (d > w ? 0.06 : 0), 0.08, d + (w > d ? 0.06 : 0), 0.02, 0xc9d2d8, x, 1.0, z); B(g, w > d ? w : 0.04, 1.5, w > d ? 0.04 : d, M(0xdff1f8, { transparent: true, opacity: 0.35 }), x, 1.08, z); B(g, w > d ? w : 0.08, 0.08, w > d ? 0.08 : d, 0xc9d2d8, x, 2.58, z); };
  part(px, (z0 + 0.13 + pz) / 2, 0.12, pz - z0 - 0.13);                // 東の仕切り（奥の壁の笠木の前から）
  part((x0 + 0.13 + (px - 2.2)) / 2, pz, (px - 2.2) - x0 - 0.13, 0.12); // 南の仕切り（入口は東のはし 2.2）
  wallSign(g, '診察室', 1.8, 0.45, '#ffffff', '#2f6f9f', -9.6, 2.74, pz + 0.04); // 南の仕切りの上の桟に乗せる
  const dk = desk(g, -10.2, z0 + 0.87, 0, 2.6, 1.1); monitor(dk, -0.5, 1.25, -0.1); // 窓台（壁から 0.3 出る）より前
  chair(g, -10.0, z0 + 1.95, Math.PI + 0.3, 0x5aa0d8); stool(g, -8.6, z0 + 2.1, 0x5aa0d8);
  examBed(g, x0 + 0.85, -1.2, 0); curtain(g, x0 + 2.1, -1.2, Math.PI / 2, 3.6, 0xbfe0ee, 0.55);
  cabinet(g, px - 0.06 - 0.3, -2.6, -Math.PI / 2, 1.6, 2.0, 0.6); // 東の仕切りにつける
  board(g, x0, 1.55, -4.2, 1.2, 0.9, 'left'); // 左の壁の掲示板（窓のない壁）
  // 受付（まん中のうしろ）：カウンター（縦の溝の前板）・天板・画面・いす・うしろの書類のたな
  const cx = 1.0, cz = -3.2, cw = 6.0;
  R(g, cw, 1.45, 0.9, 0.05, 0xe9e3d6, cx, 0, cz);
  for (let i = 0; i < 12; i++) R(g, cw / 12 - 0.06, 1.25, 0.04, 0.015, 0xd8cdb8, cx - cw / 2 + (i + 0.5) * cw / 12, 0.1, cz + 0.47);
  R(g, cw + 0.2, 0.08, 1.1, 0.03, 0xc9a26b, cx, 1.45, cz + 0.05);
  monitor(g, cx - 1.4, 1.53, cz - 0.15, Math.PI); monitor(g, cx + 1.2, 1.53, cz - 0.15, Math.PI);
  chair(g, cx - 1.4, cz - 0.92, 0, 0xe8a0b4); chair(g, cx + 1.2, cz - 0.92, 0, 0xe8a0b4);
  { const q = at(g, cx, cz + 0.3); for (const s of [-1, 1]) B(q, 0.06, 0.6, 0.06, 0x8a6a48, s * 1.0, 1.53, 0); R(q, 2.36, 0.71, 0.08, 0.03, 0x8a6a48, 0, 2.13, 0); B(q, 2.2, 0.55, 0.02, label('受付', 2.2, 0.55, '#2f86c8', '#ffffff'), 0, 2.21, 0.05); } // カウンターに立てた札（うしろの壁は窓が並ぶ）
  { const q = at(g, cx, z0 + 0.13 + 0.3); R(q, 4.4, 1.0, 0.6, 0.03, 0xe9e3d6, 0, 0, 0); for (let i = 0; i < 4; i++) { R(q, 1.0, 0.8, 0.03, 0.01, 0xf4f0e6, -1.65 + i * 1.1, 0.1, 0.315); R(q, 0.3, 0.05, 0.05, 0.02, 0x8a9198, -1.65 + i * 1.1, 0.75, 0.34); } } // うしろの低い書類だな（窓台より低い）
  R(g, 0.5, 0.05, 0.36, 0.02, 0xffffff, cx + 2.2, 1.53, cz + 0.2); B(g, 0.2, 0.2, 0.2, 0x8ad87a, cx - 2.4, 1.53, cz + 0.2); // 書類・消毒
  // 待合のベンチ（受付を向く）
  for (const z of [0.4, 2.2, 4.0]) for (const x of [-1.2, 3.2]) bench(g, x, z, Math.PI, 3.3, 0x6cb4e4);
  // 東：子どもの角（マットとつみき）・水のサーバー・植木・掲示板・時計・テレビ
  R(g, 3.2, 0.08, 2.6, 0.03, 0xf6c66a, 10.4, 0, 3.4);
  for (const [bx, bz, c, h] of [[9.6, 3.0, 0xf06a6a, 0.4], [10.1, 3.3, 0x6ac0f0, 0.3], [9.8, 3.8, 0x8ad87a, 0.5], [10.9, 3.6, 0xb48ae6, 0.3]]) R(g, 0.4, h, 0.4, 0.04, c, bx, 0.08, bz);
  R(g, 0.6, 1.3, 0.6, 0.05, 0xf4f4f0, 12.0, 0, z0 + 0.72); CY(g, 0.24, 0.24, 0.55, M(0x9fd4ec, { transparent: true, opacity: 0.8 }), 12.0, 1.3, z0 + 0.72, 16); // 水のサーバー（窓台より前）
  plant(g, 6.6, z0 + 0.95); plant(g, 12.1, 0.2); plant(g, x0 + 0.6, 5.3, 0.8);
  clock(g, x0, 2.9, 5.25, 'left');
  return { g, x0, x1, z0, z1, H, floor: '1 階' };
}

// ---------- 病院・病棟（西の棟の 2 階） ----------
//   外：病棟の棟 x -25〜-12.5（幅 12.5）・z -6〜16（奥行き 22）。棟のまん中を 0 にした座標。壁の内側は 0.3 内。
//   左（西）の窓は棟の z -3.8 + 2.4k（8 枚）→ ここでは z = -8.8 + 2.4k。うしろ（北）の窓は x -23.2・-20.8・-18.4・-16.0 → ここでは +18.75
export function hospitalWard() {
  const g = new THREE.Group(), x0 = -5.95, x1 = 5.95, z0 = -10.7, z1 = 10.7, H = 3.7;
  tiles(g, x0, -1.6, z0, z1, 1.0, 0xf1e6d2, 0xe8dcc6, 0xb5a68c);       // 病室の床
  tiles(g, -1.6, x1, z0, z1, 1.0, 0xdfe7ee, 0xd2dce6, 0x9faab6);       // 廊下・ナースステーションの床
  walls(g, { x0, x1, z0, z1, H, wall: 0xf6f4ee, wain: 0xd9c4a0, cap: 0xb89a6c, base: 0x8a6a48 });
  for (let k = 0; k < 8; k++) windowAt(g, x0, -8.8 + k * 2.4, 2.1, 1.4, 1.7, 'left');
  for (const x of [-4.45, -2.05, 0.35, 2.75]) windowAt(g, x, z0, 2.1, 1.4, 1.7, 'back');
  // 病室 2 つ（西の壁に頭を向けたベッド 3 台ずつ）。あいだは腰壁の仕切り
  const BEDZ = [-9.0, -6.0, -3.0, 2.3, 5.3, 8.3], BX = x0 + 0.32 + 1.94; // 頭の板は窓台（壁から 0.3）より前
  BEDZ.forEach((z, i) => { bed(g, BX, z, Math.PI / 2, [0x7fb3e6, 0xf2a8b8, 0x9fd49a][i % 3]); });
  for (const z of [-7.5, -4.5, 3.8, 6.8]) sideTable(g, x0 + 0.52, z, Math.PI / 2);
  const zp = -0.4; { const pw = 4.1, pc = x0 + 0.13 + pw / 2; R(g, pw, 1.2, 0.14, 0.03, 0xe9e3d6, pc, 0, zp); R(g, pw + 0.06, 0.08, 0.2, 0.02, 0xb89a6c, pc, 1.2, zp); B(g, pw, 1.4, 0.04, M(0xdff1f8, { transparent: true, opacity: 0.35 }), pc, 1.28, zp); B(g, pw, 0.08, 0.08, 0xc9d2d8, pc, 2.68, zp); }
  curtain(g, BX + 2.15, -6.0, Math.PI / 2, 2.6, 0xf3d9a4, 0.6); curtain(g, BX + 2.15, 5.3, Math.PI / 2, 2.6, 0xf3d9a4, 0.6);
  wallSign(g, '202 号室', 1.7, 0.42, '#ffffff', '#8a5a2a', x0 + 2.2, 2.76, zp + 0.04); // 仕切りの上の桟に乗せる
  { const q = at(g, BX + 2.3, -3.0); CY(q, 0.3, 0.3, 0.05, 0x9aa3ab, 0, 0, 0); B(q, 0.06, 2.6, 0.06, 0xb9c1c8, 0, 0.05, 0); B(q, 0.5, 0.05, 0.05, 0xb9c1c8, 0, 2.6, 0); R(q, 0.22, 0.34, 0.1, 0.04, M(0xe8f6ff, { transparent: true, opacity: 0.85 }), 0.2, 2.26, 0); } // 点滴台
  // 北東：ベッド 2 台（頭は北の壁）
  for (const x of [1.5, 4.5]) bed(g, x, z0 + 0.32 + 1.94, 0, 0x9fd49a);
  sideTable(g, 3.0, z0 + 0.52, 0);
  // ナースステーション（南東）：L 字の高いカウンター・中の机・画面・いす・カルテのたな・薬の車
  const nx = 0.6, nz = 2.6;
  const za = nz - 0.4, zl = 7.8, xa = nx + 0.4, xl = x1 - xa; // L 字：西の辺（z za〜za+zl）と北の辺（x xa〜x1）
  R(g, 0.8, 1.5, zl, 0.05, 0xe9e3d6, nx, 0, za + zl / 2); R(g, xl, 1.5, 0.8, 0.05, 0xe9e3d6, xa + xl / 2, 0, nz);
  R(g, 1.0, 0.08, zl + 0.2, 0.03, 0xc9a26b, nx, 1.5, za + zl / 2); R(g, xl - 0.1, 0.08, 1.0, 0.03, 0xc9a26b, xa + 0.1 + (xl - 0.1) / 2, 1.5, nz);
  for (let i = 0; i < 7; i++) R(g, 0.04, 1.3, zl / 7 - 0.06, 0.015, 0xd8cdb8, nx - 0.42, 0.1, za + (i + 0.5) * zl / 7);
  for (let i = 0; i < 5; i++) R(g, xl / 5 - 0.06, 1.3, 0.04, 0.015, 0xd8cdb8, xa + (i + 0.5) * xl / 5, 0.1, nz - 0.42);
  const dn = desk(g, 3.8, 4.0, 0, 4.0, 1.0); monitor(dn, -1.0, 1.25, 0); monitor(dn, 0.9, 1.25, 0);
  const dw = desk(g, 2.0, 7.6, Math.PI / 2, 3.2, 1.0); monitor(dw, 0.3, 1.25, 0);
  chair(g, 3.0, 5.2, Math.PI + 0.2, 0x7ac0a8); chair(g, 4.7, 5.2, Math.PI - 0.2, 0x7ac0a8); chair(g, 3.1, 7.6, -Math.PI / 2, 0x7ac0a8);
  shelfUnit(g, x1 - 0.4, nz + 6.4, -Math.PI / 2, 2.6, 0.7, 2.4, 4, 2, [0xf06a6a, 0x6ac0f0, 0xf6d36a, 0x8ad87a, 0xffffff]);
  { const q = at(g, 4.0, 9.6); R(q, 1.1, 1.2, 0.7, 0.05, 0xe8f0f6, 0, 0.14, 0); for (let k = 0; k < 4; k++) { R(q, 0.96, 0.24, 0.03, 0.01, [0xf6d36a, 0x8ad87a, 0x6ac0f0, 0xf06a6a][k], 0, 0.2 + k * 0.28, 0.365); R(q, 0.3, 0.05, 0.05, 0.02, 0x8a9198, 0, 0.34 + k * 0.28, 0.4); } for (const s of [-1, 1]) for (const t of [-1, 1]) CY(q, 0.07, 0.07, 0.14, 0x2a2e34, s * 0.42, 0, t * 0.25, 10); } // 薬の車
  { const q = at(g, nx + 2.6, nz + 0.0); B(q, 0.06, 0.5, 0.06, 0x8a6a48, -1.1, 1.58, 0); B(q, 0.06, 0.5, 0.06, 0x8a6a48, 1.1, 1.58, 0); B(q, 2.6, 0.5, 0.06, label('ナースステーション', 2.6, 0.5, '#ffffff', '#3a7a6a', '#3a7a6a'), 0, 2.08, 0); } // カウンターの上の札
  plant(g, -1.0, z1 - 0.7, 0.9); clock(g, 4.6, 2.9, z0 + 0.02);
  return { g, x0, x1, z0, z1, H, floor: '2 階' };
}

// ---------- 薬局（店の中） ----------
//   外：makePharmacy の W2 6・D2 4.5・壁の厚さ 0.35・床 0.45〜天井 5.2。中は x -5.65〜5.65・z -4.15〜4.5（前はガラスの店先）。
//   うしろの壁ぞいのたな 4 つ（x = -4.05 + 2.7k）・まん中の低いたな 2 列（x -3.0・-0.2）・会計の台（x 2.6〜5.3・z 0.2〜1.3）は外から見える物と同じ所。横の窓は z -2.4・0.9
export function pharmacyRoom() {
  const g = new THREE.Group(), x0 = -5.65, x1 = 5.65, z0 = -4.15, z1 = 4.5, H = 4.75;
  tiles(g, x0, x1, z0, z1, 0.95, 0xece6da, 0xe0d8c8, 0xa89c88);
  walls(g, { x0, x1, z0, z1, H, wall: 0xf4f2ea, wain: 0x5fa883, cap: 0xdfe7e2, base: 0x3f7a5c, wainH: 0.95 });
  for (const z of [-2.4, 0.9]) windowAt(g, x0, z, 2.5, 1.6, 0.8, 'left');
  const COL = [0xf06a6a, 0x6ac0f0, 0xf6d36a, 0x8ad87a, 0xb48ae6, 0xffa64d, 0xffffff];
  for (let k = 0; k < 4; k++) shelfUnit(g, -4.05 + k * 2.7, z0 + 0.36 + 0.12, 0, 2.5, 0.7, 2.6, 4, k + 1, COL);
  for (const [x, sd] of [[-3.0, 5], [-0.2, 6]]) { // まん中の低いたな（背中合わせ）
    for (const ry of [Math.PI / 2, -Math.PI / 2]) shelfUnit(g, x + (ry > 0 ? 0.36 : -0.36), -0.9, ry, 3.2, 0.7, 1.6, 3, sd + (ry > 0 ? 0 : 3), COL);
    R(g, 1.5, 0.08, 3.3, 0.03, 0xc9a26b, x, 1.6, -0.9);
  }
  // 会計の台（緑の腰・天板・レジ・処方せんの札・くすりのふくろ）
  R(g, 2.7, 1.1, 1.1, 0.04, 0x5fa883, 3.95, 0, 0.75); for (let i = 0; i < 6; i++) R(g, 2.7 / 6 - 0.05, 0.9, 0.03, 0.01, 0x4f9873, 2.6 + (i + 0.5) * 2.7 / 6, 0.1, 1.31);
  R(g, 2.9, 0.12, 1.3, 0.03, 0xf4f2ea, 3.95, 1.1, 0.75);
  R(g, 0.7, 0.42, 0.5, 0.04, 0x3a434c, 4.6, 1.22, 0.55); B(g, 0.56, 0.18, 0.02, M(0x7fd0ff, { emissive: 0x1a3a50 }), 4.6, 1.42, 0.81);
  R(g, 0.5, 0.08, 0.34, 0.02, 0xffffff, 3.2, 1.22, 0.8); R(g, 0.36, 0.5, 0.2, 0.05, 0xffffff, 3.75, 1.22, 0.6);
  { const q = at(g, 3.2, 1.22); B(q, 0.04, 0.1, 0.3, 0x8a6a48, 0, 0, 0.42); B(q, 1.0, 0.3, 0.03, label('処方せん受付', 1.0, 0.3, '#ffffff', '#1a8a44', '#1a8a44'), 0, 0.1, 0.42); }
  wallSign(g, 'くすり', 2.6, 0.6, '#1f9e4f', '#ffffff', -0.4, 3.35, z0 + 0.02);
  { const q = at(g, 3.9, z0 + 0.02); R(q, 0.9, 0.9, 0.06, 0.03, 0xffffff, 0, 3.2, 0.03); B(q, 0.66, 0.2, 0.04, 0x1f9e4f, 0, 3.55, 0.08); B(q, 0.2, 0.66, 0.04, 0x1f9e4f, 0, 3.32, 0.08); }
  // 待合のいす・植木・体重計・ポスター
  bench(g, -4.3, 3.2, Math.PI / 2, 2.2, 0x7ac08a);
  plant(g, x0 + 0.55, -2.2, 0.8);
  board(g, x0 + 0.02, 1.4, 2.9, 1.2, 0.8, 'left');
  return { g, x0, x1, z0, z1, H, floor: '店の中' };
}

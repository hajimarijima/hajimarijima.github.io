// 遊ぶ（play.html）の「村」（テスト）：動画 video/p17/v/minade2.js の村の並び A（?lay=A・既定）を、自分の村人で歩き回れる島にした場面。
//   出すのは play.html?village=1 か config.village.on が true の時だけ（js/play/main.js がこのファイルを読みこむ。本番の見た目は変えない）。
//   まん中に石畳の広場、十字に 4 本の土の通り。村人 20 人（data/villagers.json）の家が通りに向かい合わせで並ぶ（南は左右 3 軒ずつ…）。
//   広場の北の 2 か所は「予定地」。東の通りにパン屋（裏に柵の麦畑）、西の通りにレモンティー屋（裏に柵のレモンの木）。北の端は草だけ。
// 形と寸法は minade2.js（動画の単位：村人の背 3.8）のまま組み、まとめて 1/1.9 に縮めて遊びの単位（村人の背 2）に合わせる。
// 床のちらつき：道の高さは種類ごとに段（家の前の小道 ＜ 土の通り ＜ 石畳）をつけ、道の板は polygonOffset で地面より手前に描く。
// 当たり：家・店・柵・予定地・街灯・花壇・木・岩・札は箱（真上から見た四角）。村人の体の半分（CLEAR）をあけて歩く。A* で道を探す。
import * as THREE from 'three';
import { shoreDist } from '../island.js';
import { makeBuilding } from '../world3d.js';
import { makeTree, setTreeState } from '../blocks.js';
import { makeField } from '../farm3d.js';
import { tagName } from '../search.js';
import { makeRng } from './rules.js';

export const VS = 1.9;           // 動画の村人の大きさ（背 3.8）
const K = 1 / VS;                // 動画の単位 → 遊びの単位
const CLEAR = 0.5;               // 村人の体の半分（腕の外まで）＋少し
const FONT = '"BIZ UDPGothic", "Yu Gothic", "Meiryo", sans-serif';
const lerp = (a, b, k) => a + (b - a) * k;
const hash = (a, b = 0) => { let h = Math.imul(a | 0, 374761393) + Math.imul(b | 0, 668265263); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
const rotOf = (fx, fz) => Math.atan2(fx, fz); // 正面の向き（ローカル +z）→ rot

// ---------- 箱・札（minade2.js の vbox・makeSign を写した） ----------
const matCache = {};
const mat = (hex) => (matCache[hex] ||= new THREE.MeshLambertMaterial({ color: hex }));
function vbox(parent, x0, x1, y0, y1, z0, z1, hex) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(x1 - x0, y1 - y0, z1 - z0), mat(hex));
  m.position.set((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2); m.castShadow = true; m.receiveShadow = true;
  parent.add(m); return m;
}
// 立て札（板の前の面に字。字は 1 行：はみ出す時は字を小さくする）
function makeSign(text, o, icon) {
  const G = new THREE.Group();
  const { w, h, postH } = o;
  vbox(G, -w / 2 + 0.25, -w / 2 + 0.55, 0, postH + h * 0.9, -0.15, 0.15, 0x6a4626);
  vbox(G, w / 2 - 0.55, w / 2 - 0.25, 0, postH + h * 0.9, -0.15, 0.15, 0x6a4626);
  const cv = document.createElement('canvas'); cv.width = 1024; cv.height = Math.round(1024 * h / w);
  const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8;
  const g = cv.getContext('2d'), cw = cv.width, chh = cv.height;
  g.fillStyle = o.bg || '#f6ead0'; g.fillRect(0, 0, cw, chh);
  g.strokeStyle = o.edge || '#7a5230'; g.lineWidth = chh * 0.09; g.strokeRect(chh * 0.045, chh * 0.045, cw - chh * 0.09, chh - chh * 0.09);
  let x0 = chh * 0.16;
  if (icon) { icon(g, chh * 0.68, chh / 2, chh * 0.34); x0 = chh * 1.12; }
  const x1 = cw - chh * 0.16; let fs = Math.round(chh * 0.6);
  g.font = `700 ${fs}px ${FONT}`; while (fs > 10 && g.measureText(text).width > x1 - x0) { fs -= 2; g.font = `700 ${fs}px ${FONT}`; }
  g.fillStyle = o.fg || '#3a2a1a'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(text, (x0 + x1) / 2, chh / 2 + fs * 0.04);
  tex.needsUpdate = true;
  const wood = mat(0x8a5a32), face = new THREE.MeshLambertMaterial({ map: tex });
  const board = new THREE.Mesh(new THREE.BoxGeometry(w, h, 0.2), [wood, wood, wood, wood, face, wood]);
  board.position.set(0, postH + h / 2, 0.25); board.castShadow = true; G.add(board);
  G.userData.text = text; G.userData.fontPx = fs;
  return G;
}
const iconBread = (g, cx, cy, r) => {
  g.save(); g.translate(cx, cy);
  g.fillStyle = '#b8742e'; g.beginPath(); g.ellipse(0, r * 0.12, r * 1.0, r * 0.62, 0, 0, Math.PI * 2); g.fill();
  g.fillStyle = '#d9974a'; g.beginPath(); g.ellipse(-r * 0.08, -r * 0.02, r * 0.86, r * 0.48, 0, 0, Math.PI * 2); g.fill();
  g.strokeStyle = '#f4d29a'; g.lineWidth = r * 0.12; g.lineCap = 'round';
  for (const dx of [-0.45, 0, 0.45]) { g.beginPath(); g.moveTo((dx - 0.14) * r, r * 0.2); g.lineTo((dx + 0.14) * r, -r * 0.26); g.stroke(); }
  g.restore();
};
const iconLemon = (g, cx, cy, r) => {
  g.save(); g.translate(cx, cy); g.rotate(-0.35);
  g.fillStyle = '#e8c21a'; g.beginPath(); g.ellipse(0, 0, r * 0.98, r * 0.66, 0, 0, Math.PI * 2); g.fill();
  g.beginPath(); g.moveTo(r * 0.85, -r * 0.2); g.lineTo(r * 1.18, 0); g.lineTo(r * 0.85, r * 0.2); g.fill();
  g.beginPath(); g.moveTo(-r * 0.85, -r * 0.2); g.lineTo(-r * 1.18, 0); g.lineTo(-r * 0.85, r * 0.2); g.fill();
  g.fillStyle = '#fff3a0'; g.beginPath(); g.ellipse(-r * 0.25, -r * 0.25, r * 0.36, r * 0.16, -0.2, 0, Math.PI * 2); g.fill();
  g.fillStyle = '#4f9a3a'; g.beginPath(); g.ellipse(-r * 0.7, -r * 0.62, r * 0.36, r * 0.16, -0.6, 0, Math.PI * 2); g.fill();
  g.restore();
};

// ---------- 自然な岩（minade2.js の makeNatRock）：正二十面体の頂点を出し入れした、角ばったごつごつの形 ----------
function makeNatRock(size, iron, seed) {
  let sd = seed >>> 0; const r = () => { sd = (Math.imul(sd, 1664525) + 1013904223) >>> 0; return sd / 4294967296; };
  let geo = new THREE.IcosahedronGeometry(1, 1); if (geo.index) geo = geo.toNonIndexed();
  const pos = geo.attributes.position, J = new Map();
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i), key = `${x.toFixed(3)},${y.toFixed(3)},${z.toFixed(3)}`;
    if (!J.has(key)) J.set(key, [0.74 + r() * 0.42, (r() - 0.5) * 0.12, (r() - 0.5) * 0.12]);
    const [f, ox, oz] = J.get(key);
    pos.setXYZ(i, x * f + ox, Math.max(y * f, -0.5), z * f + oz); // 下は平ら（地面に すわる）
  }
  geo.computeBoundingBox(); const bb = geo.boundingBox;
  const hx = size * (0.52 + r() * 0.2), hgt = size * (0.92 + r() * 0.26);
  const cx = (bb.max.x + bb.min.x) / 2;
  geo.translate(-cx, -bb.min.y, 0);
  geo.scale(hx / ((bb.max.x - bb.min.x) / 2), hgt / (bb.max.y - bb.min.y), (size / 2) / bb.max.z);
  geo.translate(0, -hgt * 0.08, 0);
  const col = new Float32Array(pos.count * 3), c = new THREE.Color(), base = new THREE.Color(0x8d9298), ore = new THREE.Color(0xc0784a);
  for (let f = 0; f < pos.count; f += 3) {
    const ny = (pos.getY(f) + pos.getY(f + 1) + pos.getY(f + 2)) / 3 / hgt;
    c.copy(iron && r() < 0.3 ? ore : base).multiplyScalar(0.78 + r() * 0.3 + ny * 0.12);
    for (let k = 0; k < 3; k++) c.toArray(col, (f + k) * 3);
  }
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3)); geo.computeVertexNormals();
  const m = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true }));
  m.castShadow = m.receiveShadow = true; return m;
}

// ---------- 店の建物（minade2.js の makeShopModel をそのまま）：石の土台・柱・窓枠・厚い屋根・しま模様の日よけ・吊り看板・樽・木箱 ----------
let SHOP_MAT;
function makeShopModel(type, look) {
  SHOP_MAT ||= {};
  const M = (hex) => (SHOP_MAT[hex] ||= new THREE.MeshLambertMaterial({ color: hex }));
  const g = new THREE.Group();
  const bx = (w, h, d, hex, x, y, z, rx = 0, ry = 0, rz = 0, par = g) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), M(hex)); m.position.set(x, y, z); m.rotation.set(rx, ry, rz); m.castShadow = m.receiveShadow = true; par.add(m); return m; };
  const cy = (r0, r1, h, hex, x, y, z, seg = 12, par = g) => { const m = new THREE.Mesh(new THREE.CylinderGeometry(r0, r1, h, seg), M(hex)); m.position.set(x, y, z); m.castShadow = m.receiveShadow = true; par.add(m); return m; };
  const sp = (r, hex, x, y, z, sx = 1, sy = 1, sz = 1, par = g) => { const m = new THREE.Mesh(new THREE.SphereGeometry(r, 10, 8), M(hex)); m.position.set(x, y, z); m.scale.set(sx, sy, sz); m.castShadow = m.receiveShadow = true; par.add(m); return m; };
  const bake = type === 'bakery';
  const { w, d, h } = look, F = d / 2;
  const wall = new THREE.Color(look.wall).getHex(), roofC = new THREE.Color(look.roof).getHex(), awnC = new THREE.Color(look.awning || '#e0a030').getHex();
  const sh = (hex, k) => new THREE.Color(hex).multiplyScalar(k).getHex();
  const WOOD = 0x6a4626, WOOD2 = 0x84592f, STONE = 0x9a948a, GLASS = 0x8fc4dc;
  // 土台・壁・腰板
  bx(w + 0.5, 0.5, d + 0.5, STONE, 0, 0.25, 0);
  for (let i = 0; i < 6; i++) { const x = -w / 2 + 0.6 + i * (w - 1.2) / 5; if (Math.abs(x) > 1.7) bx(0.9, 0.18, 0.06, sh(STONE, 0.82), x, 0.25, F + 0.27); }
  bx(w, h - 0.5, d, wall, 0, 0.5 + (h - 0.5) / 2, 0);
  bx(w + 0.14, 1.0, d + 0.14, bake ? 0xb0603e : 0xd9c27a, 0, 1.0, 0);
  for (let i = 0; i < 8; i++) { const x = -w / 2 + 0.45 + i * (w - 0.9) / 7; if (Math.abs(x) > 1.35) bx(0.06, 0.9, 0.04, bake ? 0x8e4a30 : 0xb89c58, x, 1.0, F + 0.09); }
  // 角の柱・上の梁
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) bx(0.42, h, 0.42, WOOD, sx * w / 2, h / 2, sz * F);
  bx(w + 0.36, 0.34, 0.3, WOOD, 0, h - 0.12, F + 0.06); bx(w + 0.36, 0.34, 0.3, WOOD, 0, h - 0.12, -F - 0.06);
  bx(0.3, 0.34, d + 0.36, WOOD, w / 2 + 0.06, h - 0.12, 0); bx(0.3, 0.34, d + 0.36, WOOD, -w / 2 - 0.06, h - 0.12, 0);
  // 屋根：三角の妻壁＋厚い屋根板 2 枚（軒を出す）・破風板・棟木・屋根板の段
  const rh = Math.min(w, d) * 0.58, OV = 0.45, SX = 0.55;
  const tri = new THREE.Shape(); tri.moveTo(-F, 0); tri.lineTo(F, 0); tri.lineTo(0, rh); tri.closePath();
  const tg = new THREE.ExtrudeGeometry(tri, { depth: w, bevelEnabled: false }); tg.translate(0, 0, -w / 2); tg.rotateY(Math.PI / 2);
  const tm = new THREE.Mesh(tg, M(sh(wall, 0.94))); tm.position.y = h; tm.castShadow = tm.receiveShadow = true; g.add(tm);
  for (const sx of [-1, 1]) { bx(0.12, rh * 0.7, 0.18, WOOD2, sx * (w / 2 + 0.02), h + rh * 0.35, 0); bx(0.12, 0.16, d * 0.7, WOOD2, sx * (w / 2 + 0.02), h + rh * 0.3, 0); }
  const a = Math.atan2(rh, F), sl = Math.hypot(F + OV, (F + OV) * Math.tan(a)), TH = 0.34;
  for (const s of [1, -1]) {
    const ez = s * (F + OV), ey = h - OV * Math.tan(a), mz = ez / 2, my = (ey + h + rh) / 2;
    const n = { y: Math.cos(a), z: s * Math.sin(a) };
    bx(w + 2 * SX, TH, sl, roofC, 0, my + n.y * TH / 2, mz + n.z * TH / 2, s * a);
    for (let k = 1; k < 5; k++) { const f = k / 5 - 0.5; bx(w + 2 * SX, 0.1, 0.16, sh(roofC, 0.78), 0, my + n.y * (TH + 0.04) - f * sl * Math.sin(s * a), mz + n.z * (TH + 0.04) + f * sl * Math.cos(s * a), s * a); }
    for (const sx of [-1, 1]) bx(0.24, 0.5, sl + 0.1, WOOD, sx * (w / 2 + SX + 0.06), my + n.y * 0.1, mz + n.z * 0.1, s * a);
    bx(w + 2 * SX + 0.2, 0.3, 0.22, WOOD, 0, ey - 0.05, ez, 0);
  }
  bx(w + 2 * SX + 0.3, 0.42, 0.5, sh(roofC, 0.7), 0, h + rh + 0.24, 0); // 棟木
  // 煙突（石・かさ）
  const chx = (bake ? 1 : -1) * w * 0.27, chz = -F * 0.42, chTop = h + rh + 1.5;
  bx(1.05, chTop - h, 1.05, 0x8a7d70, chx, (h + chTop) / 2, chz); bx(1.35, 0.3, 1.35, 0x6f655b, chx, chTop + 0.12, chz); bx(0.7, 0.06, 0.7, 0x2a2622, chx, chTop + 0.3, chz);
  for (let k = 0; k < 4; k++) bx(1.08, 0.08, 1.08, sh(0x8a7d70, 0.82), chx, h + rh * 0.5 + k * 0.7, chz);
  // 入口：奥まった扉・枠・石段 2 段・取っ手
  const DW = 1.9, DH = 2.7;
  bx(DW, DH, 0.08, 0x5a3a22, 0, 0.5 + DH / 2, F + 0.04);
  for (const yy of [1.4, 2.5]) bx(DW * 0.75, 0.7, 0.04, 0x6e4a2c, 0, 0.5 + yy, F + 0.1);
  bx(0.14, 0.14, 0.12, 0xd4af37, DW / 2 - 0.3, 0.5 + DH * 0.48, F + 0.16);
  for (const sx of [-1, 1]) bx(0.3, DH + 0.3, 0.3, WOOD, sx * (DW / 2 + 0.15), 0.5 + (DH + 0.3) / 2, F + 0.15);
  bx(DW + 0.9, 0.34, 0.36, WOOD, 0, 0.5 + DH + 0.3, F + 0.18);
  bx(2.8, 0.25, 0.8, sh(STONE, 1.05), 0, 0.125, F + 0.25 + 0.4); bx(2.4, 0.25, 0.4, sh(STONE, 0.95), 0, 0.375, F + 0.25 + 0.2);
  // 正面の窓（枠・十字の桟・出窓の台・台の上の品物）
  const WX = w / 2 - 1.35, WY = 2.35, WW = 1.5, WH = 1.5;
  for (const sx of [-1, 1]) {
    const x = sx * WX;
    bx(WW, WH, 0.06, GLASS, x, WY, F + 0.03);
    bx(WW + 0.36, 0.2, 0.24, WOOD, x, WY + WH / 2 + 0.1, F + 0.12); bx(0.2, WH + 0.2, 0.24, WOOD, x - WW / 2 - 0.08, WY, F + 0.12); bx(0.2, WH + 0.2, 0.24, WOOD, x + WW / 2 + 0.08, WY, F + 0.12);
    bx(0.1, WH, 0.1, WOOD, x, WY, F + 0.08); bx(WW, 0.1, 0.1, WOOD, x, WY + 0.15, F + 0.08);
    bx(WW + 0.4, 0.2, 0.62, WOOD2, x, WY - WH / 2 - 0.1, F + 0.3); bx(WW + 0.3, 0.3, 0.12, WOOD, x, WY - WH / 2 - 0.32, F + 0.52);
    for (let k = 0; k < 3; k++) { const gx = x - 0.55 + k * 0.55, gy = WY - WH / 2 + 0.12, gz = F + 0.32;
      if (bake) { sp(0.24, 0xc27a34, gx, gy + 0.08, gz, 1.3, 0.6, 0.8); bx(0.05, 0.03, 0.3, 0xe8c07a, gx - 0.06, gy + 0.2, gz); bx(0.05, 0.03, 0.3, 0xe8c07a, gx + 0.08, gy + 0.2, gz); }
      else { sp(0.17, 0xf2d21c, gx, gy + 0.12, gz, 1.15, 1, 1); bx(0.05, 0.08, 0.05, 0x5a8a2a, gx + 0.18, gy + 0.14, gz); }
    }
  }
  // 横と後ろの窓（枠と よろい戸）
  for (const sx of [-1, 1]) {
    const x = sx * (w / 2 + 0.03);
    bx(0.06, 1.2, 1.3, GLASS, x, 2.5, 0); bx(0.2, 0.16, 1.6, WOOD, x + sx * 0.08, 3.18, 0); bx(0.3, 0.16, 1.7, WOOD2, x + sx * 0.12, 1.82, 0);
    for (const s2 of [-1, 1]) { bx(0.1, 1.3, 0.62, bake ? 0x3f6e52 : 0x4f8f3a, x + sx * 0.08, 2.5, s2 * 1.0); for (let k = 0; k < 4; k++) bx(0.12, 0.05, 0.56, sh(bake ? 0x3f6e52 : 0x4f8f3a, 0.75), x + sx * 0.12, 2.0 + k * 0.32, s2 * 1.0); }
    bx(1.4, 1.2, 0.06, GLASS, sx * 1.6, 2.5, -F - 0.03); bx(1.7, 0.16, 0.2, WOOD, sx * 1.6, 3.18, -F - 0.08); bx(1.8, 0.16, 0.3, WOOD2, sx * 1.6, 1.82, -F - 0.12);
  }
  // ひさし（しま模様・前のふちのひだ）と、それを支える柱 2 本・腕木
  const AW = w + 0.3, AD = 1.7, AY = 3.85, AT = 0.36, nS = 8;
  const awn = new THREE.Group(); awn.position.set(0, AY, F); awn.rotation.x = AT; g.add(awn);
  for (let i = 0; i < nS; i++) bx(AW / nS, 0.1, AD, i % 2 ? 0xfaf4e6 : awnC, -AW / 2 + (i + 0.5) * AW / nS, 0, AD / 2, 0, 0, 0, awn);
  for (let i = 0; i < nS * 2; i++) bx(AW / nS / 2 - 0.04, 0.26, 0.06, (Math.floor(i / 2)) % 2 ? 0xfaf4e6 : awnC, -AW / 2 + (i + 0.5) * AW / nS / 2, -0.14, AD, 0, 0, 0, awn);
  bx(AW + 0.1, 0.14, 0.14, WOOD, 0, 0.06, 0.06, 0, 0, 0, awn);
  const fz = F + AD * Math.cos(AT), fy = AY - AD * Math.sin(AT);
  for (const sx of [-1, 1]) {
    const px = sx * (AW / 2 - 0.12);
    bx(0.26, fy, 0.26, WOOD, px, fy / 2, fz - 0.08); bx(0.4, 0.2, 0.4, STONE, px, 0.1, fz - 0.08);
    const arm = bx(0.14, 0.14, Math.hypot(fz - F, 0.8), WOOD2, px, fy + 0.0 - 0.45, (F + fz) / 2 - 0.05); arm.rotation.x = -Math.atan2(0.8, fz - F) * 0.9;
  }
  // 横に張り出した吊り看板（板の両面に絵）
  const SS = bake ? 1 : -1, sx0 = SS * (w / 2 + 0.2), sY = 3.55;
  bx(1.7, 0.14, 0.14, WOOD, sx0 + SS * 0.85, sY + 0.55, F - 0.55);
  const brc = bx(0.1, 1.0, 0.1, WOOD, sx0 + SS * 0.45, sY + 0.2, F - 0.55); brc.rotation.z = SS * 0.75;
  for (const ox of [0.55, 1.35]) bx(0.04, 0.3, 0.04, 0x3a3a3e, sx0 + SS * ox, sY + 0.35, F - 0.55);
  bx(1.25, 0.95, 0.12, 0xfff4dc, sx0 + SS * 0.95, sY - 0.25, F - 0.55); bx(1.4, 1.1, 0.08, WOOD, sx0 + SS * 0.95, sY - 0.25, F - 0.55);
  for (const s2 of [1, -1]) { const zz = F - 0.55 + s2 * 0.09, cx0 = sx0 + SS * 0.95;
    if (bake) { sp(0.3, 0xc27a34, cx0, sY - 0.25, zz, 1.35, 0.7, 0.35); for (const ox of [-0.15, 0, 0.15]) bx(0.05, 0.22, 0.05, 0xf0cf8a, cx0 + ox, sY - 0.15, zz + s2 * 0.08); }
    else { sp(0.28, 0xf2d21c, cx0, sY - 0.25, zz, 1.25, 1, 0.4); bx(0.1, 0.22, 0.06, 0x4f8f3a, cx0 + 0.18, sY + 0.02, zz); } }
  // 店先：品物の台（左）・樽と木箱（右）
  const tx = -(w / 2 - 1.35), tz = F + 1.05;
  bx(1.5, 0.12, 0.75, WOOD2, tx, 1.15, tz); for (const ax of [-0.65, 0.65]) for (const az of [-0.3, 0.3]) bx(0.12, 1.1, 0.12, WOOD, tx + ax, 0.55, tz + az);
  bx(1.5, 0.1, 0.1, WOOD, tx, 0.4, tz + 0.3);
  if (bake) { for (let k = 0; k < 3; k++) sp(0.22, k === 1 ? 0xd9a050 : 0xc27a34, tx - 0.45 + k * 0.45, 1.32, tz - 0.05, 1.4, 0.65, 0.85); cy(0.3, 0.24, 0.3, 0xb08a52, tx + 0.35, 1.36, tz + 0.2, 10); sp(0.13, 0xd9a050, tx + 0.35, 1.52, tz + 0.2); }
  else { bx(1.0, 0.3, 0.55, 0x9a6a3a, tx - 0.15, 1.36, tz); for (let k = 0; k < 6; k++) sp(0.14, 0xf2d21c, tx - 0.5 + (k % 3) * 0.33, 1.58, tz - 0.12 + Math.floor(k / 3) * 0.24, 1.15, 1, 1); const jug = cy(0.17, 0.2, 0.5, 0xfff3a0, tx + 0.5, 1.46, tz, 12); jug.material = new THREE.MeshLambertMaterial({ color: 0xffef9a, transparent: true, opacity: 0.85 }); }
  const barrel = (x, z) => { cy(0.42, 0.42, 1.05, 0x8a5a33, x, 0.525, z, 14); cy(0.37, 0.37, 1.07, 0x6e4626, x, 0.525, z, 14); for (const yy of [0.18, 0.87]) cy(0.44, 0.44, 0.09, 0x3a3a3e, x, yy, z, 14); };
  barrel(2.05, F + 1.05);
  bx(0.75, 0.7, 0.75, 0xa47a4a, 3.0, 0.35, F + 1.0); bx(0.79, 0.08, 0.79, 0x7a5230, 3.0, 0.5, F + 1.0);
  if (bake) { bx(0.55, 0.7, 0.42, 0xefe6d2, 3.0, 1.05, F + 1.0); bx(0.3, 0.1, 0.3, 0xc9b68e, 3.0, 1.45, F + 1.0); }
  else for (let k = 0; k < 4; k++) sp(0.15, 0xf2d21c, 2.85 + (k % 2) * 0.3, 0.84, F + 0.85 + Math.floor(k / 2) * 0.3);
  return g;
}

// ---------- 地面（遊びの島と同じドット絵のブロック） ----------
function canvasTex(draw, n = 16) {
  const c = document.createElement('canvas'); c.width = c.height = n;
  draw(c.getContext('2d'), n);
  const t = new THREE.CanvasTexture(c);
  t.magFilter = THREE.NearestFilter; t.minFilter = THREE.NearestFilter; t.generateMipmaps = false; t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
const speckle = (cols, seed, extra) => canvasTex((g, n) => { const r = makeRng(seed); for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { g.fillStyle = cols[Math.floor(r.next() * cols.length)]; g.fillRect(x, y, 1, 1); } if (extra) extra(g, n, r); });
const GREEN = ['#6fae45', '#7dbb4f', '#5f9c3a', '#86c457', '#6aa742'], DIRT = ['#8a5a35', '#7a4e2c', '#966541', '#6f4527'], SAND = ['#ead9a2', '#e0ce90', '#f2e4b2', '#d8c486'];

// ---------- 村の並び A（minade2.js の L の A をそのまま。広場のまん中が 0,0） ----------
function layoutA(HUT_FP, BAK_FP, LSH_FP) {
  const huts = [], plots = [], paths = [], deco = [];
  const road = (x0, x1, z0, z1, kind = 'dirt') => paths.push({ x0: Math.min(x0, x1), x1: Math.max(x0, x1), z0: Math.min(z0, z1), z1: Math.max(z0, z1), kind });
  const HUT_GAP = HUT_FP.hw, PITCH = 2 * HUT_FP.hw + HUT_GAP;
  const doorPath = (h, RW) => { const fx = Math.sin(h.rot), fz = Math.cos(h.rot); const fxw = h.x + fx * HUT_FP.hf, fzw = h.z + fz * HUT_FP.hf;
    if (Math.abs(fx) > 0.5) road(fxw, fxw + fx * (Math.abs(fxw - (h.rx ?? 0)) - RW), h.z - 0.9, h.z + 0.9, 'door'); else road(h.x - 0.9, h.x + 0.9, fzw, fzw + fz * (Math.abs(fzw - (h.rz ?? 0)) - RW), 'door'); };
  const CX = 0, CZ = 0, PH = 15, RW = 4, HS = 7, d0 = PH + 3 + HUT_FP.hw;
  // 広場の北の辺の 2 か所は「予定地」（浅い区画と札。何が建つかは書かない）
  const QW = 11, QD = 10, qx = RW + 1.5 + QW / 2, qz = CZ - PH - 1 - QD / 2;
  for (const s of [1, -1]) plots.push({ label: '予定地', x: CX + s * qx, z: qz, w: QW, d: QD, sx: CX + s * (RW + 1.5 + 2.4), sz: CZ - PH - 0.4, sw: 4.2 });
  const dN = PH + 1 + QD + 2 + HUT_FP.hw; // 北の通りは予定地のうしろから
  // パン屋は東の通り・レモンティー屋は西の通りの いちばん先の区画（北側）に、通りに向けて建てる。うしろに低い柵の敷地
  const dS = d0 + 2 * PITCH, sZ = CZ - (HS + BAK_FP.hf);
  const bak = { x: CX + dS, z: sZ, rot: rotOf(0, 1) }, lsh = { x: CX - dS, z: CZ - (HS + LSH_FP.hf), rot: rotOf(0, 1) };
  const backZ = sZ - Math.max(BAK_FP.hb, LSH_FP.hb);
  const fc = { x: bak.x + 4, z: backZ - 1.2 - 8.2 }, lc = { x: lsh.x - 4, z: backZ - 1.6 - 2.6 - 4.5 };
  const lotZ0 = Math.min(fc.z - 8.2 - 1.6, lc.z - 9.5 - 2.6), lotZ1 = CZ - HS - 0.4;
  const lots = [
    { x0: bak.x - BAK_FP.hw - 0.4, x1: fc.x + 9.05 + 1.6, z0: lotZ0, z1: lotZ1, open: [[bak.x - BAK_FP.hw - 0.4, bak.x + BAK_FP.hw + 0.6], [fc.x + 2, fc.x + 5.5]] },
    { x0: lc.x - 4.5 - 3.6 - 1.5, x1: lsh.x + LSH_FP.hw + 0.4, z0: lotZ0, z1: lotZ1, open: [[lsh.x - LSH_FP.hw - 0.6, lsh.x + LSH_FP.hw + 0.4], [lc.x - 5.5, lc.x - 2]] },
  ];
  for (const S of [bak, lsh]) road(S.x - 1.2, S.x + 1.2, CZ - HS, CZ - RW, 'door');
  // 通りごとの家：南は左右 3 軒ずつ、北は予定地のうしろに左右 2 軒ずつ、東西は通りの南 3 軒・北 2 軒＋店
  const ARMS = [[0, 1, d0, 3, 3], [1, 0, d0, 3, 2], [0, -1, dN, 2, 2], [-1, 0, d0, 2, 3]];
  let zN = 0;
  for (const [ax, az, start, nL, nR] of ARMS) {
    const px = -az, pz = ax;
    const nLots = Math.max(nL, nR);
    for (let k = 0; k < nLots; k++) for (const side of [1, -1]) {
      const d = start + k * PITCH, x = CX + ax * d + px * side * (HS + HUT_FP.hf), z = CZ + az * d + pz * side * (HS + HUT_FP.hf);
      if (k >= (side === 1 ? nL : nR)) continue; // 東西の通りの空いた区画は店
      huts.push({ x, z, rot: rotOf(-px * side, -pz * side), rx: ax === 0 ? CX : undefined, rz: az === 0 ? CZ : undefined });
    }
    // 店の側の いちばん先の街灯は、店の札の前に立たないよう、店の外側（通りの先の角）へ
    const shopSide = ax ? (nL < nLots ? 1 : nR < nLots ? -1 : 0) : 0;
    for (let k = 0; k + 1 < nLots; k++) for (const side of [1, -1]) { const d = shopSide && side === shopSide && k === nLots - 2 ? start + (nLots - 1) * PITCH + Math.max(BAK_FP.hw, LSH_FP.hw) + 1.2 : start + k * PITCH + PITCH / 2; deco.push({ t: 'lamp', x: CX + ax * d + px * side * (RW + 0.9), z: CZ + az * d + pz * side * (RW + 0.9) }); }
    const end = start + (nLots - 1) * PITCH + HUT_FP.hw + 3;
    const far = az < 0 ? end + 2.5 : end;
    if (az < 0) zN = CZ - far;
    if (ax) road(CX + ax * PH, CX + ax * far, CZ - RW, CZ + RW); else road(CX - RW, CX + RW, CZ + az * PH, CZ + az * far);
  }
  road(CX - PH, CX + PH, CZ - PH, CZ + PH, 'stone');
  for (const sx of [1, -1]) deco.push({ t: 'bed', x: CX + sx * (PH - 4), z: CZ + (PH - 2.2), rot: 0 });
  for (const [sx, sz] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) deco.push({ t: 'lamp', x: CX + sx * (PH - 0.8), z: CZ + sz * (PH - 0.8) });
  for (const h of huts) doorPath(h, RW);
  return { huts, plots, paths, deco, bak, lsh, lots, fc, lc, zN, PH, RW, HS, PITCH };
}

// 道の高さ（動画の単位）：地面 0 ＜ 家の前の小道 0.07 ＜ 土の通り 0.10 ＜ 石畳の目地 0.125 ＜ 石畳 0.16
const PATH_H = { door: 0.07, dirt: 0.10, stone: 0.16 }, STONE_BASE = 0.125;

export function buildVillage({ config, villagers }) {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0xa9d8f2);
  scene.fog = new THREE.Fog(0xa9d8f2, 70, 180);
  scene.add(new THREE.HemisphereLight(0xffffff, 0x7d8f6a, 1.15));
  const sun = new THREE.DirectionalLight(0xfff4e0, 1.9);
  sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -26, right: 26, top: 26, bottom: -26, near: 1, far: 120 });
  sun.shadow.bias = -0.0008; sun.shadow.normalBias = 0.03;
  scene.add(sun); scene.add(sun.target);
  const SUN_OFF = new THREE.Vector3(-28, 44, 24);

  // 動画の単位で組む物は root に入れる（1/1.9 に縮める）
  const root = new THREE.Group(); root.scale.setScalar(K); scene.add(root);
  const cfg = config || {};
  const B = cfg.buildings || {};
  const hutCfg = B.hut ? cfg : { ...cfg, buildings: { ...B, hut: { name: '小屋', look: { kind: 'house', w: 6.6, d: 5.6, h: 4.8, wall: '#9b6b3d', roof: '#5e4026', roofType: 'gable', log: true, style: 'cabin' } } } };
  const bakLook = (B.bakery && B.bakery.look) || { kind: 'house', w: 7.2, d: 6.5, h: 4.6, wall: '#f2d7a6', roof: '#a0522d', roofType: 'gable', chimney: true, awning: '#e0a030' };
  const lshLook = { kind: 'house', w: 7.2, d: 6.5, h: 4.6, wall: '#fff1a8', roof: '#5e9e48', roofType: 'gable', awning: '#f2c81e' };
  const fpOf = (g) => { g.updateMatrixWorld(true); const b = new THREE.Box3().setFromObject(g); return { hw: Math.max(-b.min.x, b.max.x), hb: -b.min.z, hf: b.max.z }; };
  const HUT_FP = fpOf(makeBuilding({ id: 'vprobe', type: 'hut', x: 0, z: 0, rot: 0, progress: 1, done: true }, hutCfg));
  const BAK_FP = fpOf(makeShopModel('bakery', bakLook)), LSH_FP = fpOf(makeShopModel('lemonshop', lshLook));
  const L = layoutA(HUT_FP, BAK_FP, LSH_FP);
  const onPath = (x, z) => L.paths.reduce((h, p) => (x >= p.x0 && x <= p.x1 && z >= p.z0 && z <= p.z1 ? Math.max(h, PATH_H[p.kind] ?? PATH_H.dirt) : h), 0);

  // 当たりの箱（遊びの単位。真上から見た四角）
  const solids = [];
  const solidOf = (obj, kind, pad = 0) => { obj.updateMatrixWorld(true); const b = new THREE.Box3().setFromObject(obj); const s = { x0: b.min.x - pad, x1: b.max.x + pad, z0: b.min.z - pad, z1: b.max.z + pad, top: b.max.y, kind }; solids.push(s); return s; };
  const solidRect = (x0, x1, z0, z1, kind) => { const s = { x0: Math.min(x0, x1) * K, x1: Math.max(x0, x1) * K, z0: Math.min(z0, z1) * K, z1: Math.max(z0, z1) * K, kind }; solids.push(s); return s; };

  // ---- 家（20 軒）と名札 ----
  const VILL = (villagers || []).filter((v) => v && (!v.hidden || v.display)).slice(0, 20);
  const houses = [];
  root.updateMatrixWorld(true);
  L.huts.forEach((h, i) => {
    const g = makeBuilding({ id: 'vhut' + i, type: 'hut', x: h.x, z: h.z, rot: h.rot, progress: 1, done: true }, hutCfg);
    g.traverse((m) => { if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; } });
    root.add(g); solidOf(g, 'hut');
    const v = VILL[i];
    let sign = null;
    if (v) {
      const name = tagName(v, { cfg }) || v.display || '';
      sign = makeSign(name, { w: 3.6, h: 0.95, postH: 1.15, bg: '#fff8e6' });
      const fx = Math.sin(h.rot), fz = Math.cos(h.rot), rx = Math.cos(h.rot), rz = -Math.sin(h.rot), lat = 2.95; // 家の正面の右（扉への小道 ±0.9 をよける）
      sign.position.set(h.x + fx * (HUT_FP.hf + 1.0) + rx * lat, 0, h.z + fz * (HUT_FP.hf + 1.0) + rz * lat); sign.rotation.y = h.rot;
      root.add(sign); solidOf(sign, 'sign');
    }
    houses.push({ g, x: h.x * K, z: h.z * K, rot: h.rot, v: v || null, sign });
  });

  // ---- 道（土・石畳）：InstancedMesh。床のちらつきは段と polygonOffset で防ぐ ----
  {
    const tiles = [];
    for (const p of L.paths) {
      const stone = p.kind === 'stone', st = stone ? 1.9 : 1.6, top = PATH_H[p.kind] ?? PATH_H.dirt;
      const nx = Math.max(1, Math.round((p.x1 - p.x0) / st)), nz = Math.max(1, Math.round((p.z1 - p.z0) / st));
      const dx = (p.x1 - p.x0) / nx, dz = (p.z1 - p.z0) / nz;
      if (stone) tiles.push({ x: (p.x0 + p.x1) / 2, z: (p.z0 + p.z1) / 2, w: p.x1 - p.x0, d: p.z1 - p.z0, y0: 0.01, y1: STONE_BASE, c: 0x6f6a62 });
      for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) {
        const hh = hash(Math.round(p.x0 * 7) + i * 31, Math.round(p.z0 * 7) + j * 17);
        const c = stone ? new THREE.Color(0xa9a59c).multiplyScalar(0.86 + hh * 0.22) : new THREE.Color(0xb58c58).multiplyScalar(0.9 + hh * 0.16);
        const g0 = stone ? 0.09 : 0.0;
        tiles.push({ x: p.x0 + (i + 0.5) * dx, z: p.z0 + (j + 0.5) * dz, w: dx - g0 * 2, d: dz - g0 * 2, y0: stone ? STONE_BASE : 0.01, y1: top, c: c.getHex() });
      }
    }
    const im = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshLambertMaterial({ polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 }), tiles.length);
    const o = new THREE.Object3D(), col = new THREE.Color();
    tiles.forEach((t, k) => { o.position.set(t.x, (t.y0 + t.y1) / 2, t.z); o.scale.set(t.w, t.y1 - t.y0, t.d); o.updateMatrix(); im.setMatrixAt(k, o.matrix); im.setColorAt(k, col.setHex(t.c)); });
    im.receiveShadow = true; root.add(im);
  }

  // ---- 飾り：街灯・花壇 ----
  for (const d of L.deco) {
    const G = new THREE.Group(); G.position.set(d.x, onPath(d.x, d.z), d.z); G.rotation.y = d.rot || 0; root.add(G);
    if (d.t === 'lamp') {
      vbox(G, -0.32, 0.32, 0, 0.3, -0.32, 0.32, 0x4a4a4e); vbox(G, -0.12, 0.12, 0.3, 3.7, -0.12, 0.12, 0x3a3a3e);
      vbox(G, -0.38, 0.38, 3.7, 3.8, -0.38, 0.38, 0x2e2e32);
      const lan = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.6, 0.56), new THREE.MeshLambertMaterial({ color: 0xffe6a0, emissive: 0xffc860, emissiveIntensity: 0.55 })); lan.position.y = 4.1; G.add(lan);
      vbox(G, -0.4, 0.4, 4.4, 4.52, -0.4, 0.4, 0x2e2e32);
      solidRect(d.x - 0.4, d.x + 0.4, d.z - 0.4, d.z + 0.4, 'lamp');
    } else if (d.t === 'bed') {
      const bw = 3.2, bd = 1.5, FL = [0xe8506a, 0xffd35a, 0xf5f2ea, 0xb78be0, 0xff8a3d];
      vbox(G, -bw / 2, bw / 2, 0, 0.38, -bd / 2, bd / 2, 0x7a5230); vbox(G, -bw / 2 + 0.14, bw / 2 - 0.14, 0.38, 0.42, -bd / 2 + 0.14, bd / 2 - 0.14, 0x4e3420);
      for (let i = 0; i < 6; i++) for (let j = 0; j < 2; j++) { const fx0 = -bw / 2 + 0.42 + i * (bw - 0.84) / 5, fz0 = -bd / 2 + 0.48 + j * (bd - 0.96), c = FL[(i + j * 2 + Math.round(d.x)) % FL.length];
        vbox(G, fx0 - 0.07, fx0 + 0.07, 0.42, 0.72, fz0 - 0.07, fz0 + 0.07, 0x4f8f3a); vbox(G, fx0 - 0.17, fx0 + 0.17, 0.72, 0.98, fz0 - 0.17, fz0 + 0.17, c); }
      solidOf(G, 'bed');
    }
  }

  // ---- 予定地（広場の北の 2 か所）：ならした土を木の柵で囲み、札は「予定地」だけ ----
  for (const { label, x, z, sx, sz, w, d, sw } of L.plots) {
    const G = new THREE.Group(); G.position.set(x, 0, z); root.add(G);
    const ground = new THREE.Mesh(new THREE.BoxGeometry(w, 0.05, d), new THREE.MeshLambertMaterial({ color: 0xc9ad7c, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 }));
    ground.position.y = 0.035; ground.receiveShadow = true; G.add(ground); // 地面（0）から少し浮かせる
    const WOOD = 0x8a5a32, RAIL = 0xa8743e;
    const edge = (ax, az, bx, bz) => { const len = Math.hypot(bx - ax, bz - az), n = Math.max(1, Math.round(len / 2.2)); for (let k = 0; k <= n; k++) { const px0 = lerp(ax, bx, k / n), pz0 = lerp(az, bz, k / n); vbox(G, px0 - 0.14, px0 + 0.14, 0, 1.35, pz0 - 0.14, pz0 + 0.14, WOOD); } for (const yy of [0.55, 1.05]) vbox(G, Math.min(ax, bx) - 0.05, Math.max(ax, bx) + 0.05, yy, yy + 0.14, Math.min(az, bz) - 0.05, Math.max(az, bz) + 0.05, RAIL); };
    edge(-w / 2, -d / 2, w / 2, -d / 2); edge(-w / 2, d / 2, w / 2, d / 2); edge(-w / 2, -d / 2, -w / 2, d / 2); edge(w / 2, -d / 2, w / 2, d / 2);
    solidRect(x - w / 2 - 0.15, x + w / 2 + 0.15, z - d / 2 - 0.15, z + d / 2 + 0.15, 'plot'); // 柵で囲った中には入らない
    const sign = makeSign(label, { w: sw, h: 1.6, postH: 1.4, bg: '#fff8e6' }); sign.position.set(sx, onPath(sx, sz), sz); root.add(sign); solidOf(sign, 'sign');
  }

  // ---- パン屋・レモンティー屋と、店の札 ----
  const shops = [];
  const placeShop = (type, look, spec, fp, label, icon, out, sgn) => {
    const g = makeShopModel(type, look); g.position.set(spec.x, 0, spec.z); g.rotation.y = spec.rot || 0; root.add(g);
    solidOf(g, 'shop');
    const s = makeSign(label, { w: sgn.w, h: 1.5, postH: 1.3, bg: sgn.bg, fg: sgn.fg, edge: sgn.edge }, icon);
    const fx = Math.sin(spec.rot), fz = Math.cos(spec.rot), rx = Math.cos(spec.rot), rz = -Math.sin(spec.rot), lat = -3.0 * out; // 通り（内）側の窓の前
    const px = spec.x + fx * (fp.hf + 1.5) + rx * lat, pz = spec.z + fz * (fp.hf + 1.5) + rz * lat;
    s.position.set(px, onPath(px, pz), pz); s.rotation.y = spec.rot; root.add(s); solidOf(s, 'sign');
    shops.push({ type, label, g, sign: s, x: spec.x * K, z: spec.z * K, rot: spec.rot });
  };
  placeShop('bakery', bakLook, L.bak, BAK_FP, 'パン屋', iconBread, 1, { w: 4.6, bg: '#fff4dc' });
  placeShop('lemonshop', lshLook, L.lsh, LSH_FP, 'レモンティー', iconLemon, -1, { w: 5.6, bg: '#fffbe0', fg: '#5a4a10', edge: '#c9a314' });

  // ---- 店の敷地：低い木の柵（通り側は店の前と畑・木への入口をあける） ----
  for (const q of L.lots) {
    const G = new THREE.Group(); root.add(G);
    const WOOD = 0x8a5a32, RAIL = 0xa8743e;
    const seg = (ax, az, bx, bz) => { const len = Math.hypot(bx - ax, bz - az); if (len < 0.5) return; const m = Math.max(1, Math.round(len / 2.0));
      for (let k = 0; k <= m; k++) { const px0 = lerp(ax, bx, k / m), pz0 = lerp(az, bz, k / m); vbox(G, px0 - 0.11, px0 + 0.11, 0, 0.95, pz0 - 0.11, pz0 + 0.11, WOOD); }
      vbox(G, Math.min(ax, bx) - 0.04, Math.max(ax, bx) + 0.04, 0.6, 0.72, Math.min(az, bz) - 0.04, Math.max(az, bz) + 0.04, RAIL);
      solidRect(Math.min(ax, bx) - 0.15, Math.max(ax, bx) + 0.15, Math.min(az, bz) - 0.15, Math.max(az, bz) + 0.15, 'fence'); };
    seg(q.x0, q.z0, q.x1, q.z0); seg(q.x0, q.z0, q.x0, q.z1); seg(q.x1, q.z0, q.x1, q.z1);
    const op = q.open.slice().sort((a, b) => a[0] - b[0]); let x = q.x0;
    for (const [a, b] of op) { if (a > x) seg(x, q.z1, Math.max(x, a), q.z1); x = Math.max(x, b); }
    if (x < q.x1) seg(x, q.z1, q.x1, q.z1);
  }
  // 麦畑（パン屋の敷地の中に 3 列×2 段。実った麦）
  for (let r = 0; r < 2; r++) for (let c = 0; c < 3; c++) {
    const g = makeField({ crop: 'wheat', stage: 3, max: 3, x: L.fc.x + (c - 1) * 6.1, z: L.fc.z + (r - 0.5) * 8.0 });
    g.scale.setScalar(VS); g.position.y = 0.01; g.traverse((m) => { if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; } }); root.add(g); solidOf(g, 'field');
  }
  // レモンの木（レモンティー屋の敷地の中に 4 本。実は黄色）
  const LEMON_COL = { 0xc8262e: 0xf0cf1c, 0xf2725e: 0xfff3a0, 0x8e1a20: 0xc9a314 };
  for (const [dx, dz] of [[-4.5, -4.5], [4.5, -4.5], [-4.5, 4.5], [4.5, 4.5]]) {
    const g = makeTree({ x: L.lc.x + dx, z: L.lc.z + dz, size: 1, kind: 0, state: 'tree', fruit: 'apple' }); setTreeState(g, 'tree');
    const T0 = g.userData.tree; if (T0.apples) { T0.apples.visible = true; T0.apples.traverse((m) => { if (m.isMesh) { const to = LEMON_COL[m.material.color.getHex()]; if (to != null) { m.material = m.material.clone(); m.material.color.setHex(to); } } }); }
    g.traverse((m) => { if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; } }); root.add(g);
    const cr = 2.4 * 2.6 / 2; solidRect(L.lc.x + dx - cr, L.lc.x + dx + cr, L.lc.z + dz - cr, L.lc.z + dz + cr, 'tree'); // 葉の下に頭が入らないよう、葉の広さで
  }

  // ---- 島（村のまわりの草地と浜） ----
  const vb = { x0: Infinity, x1: -Infinity, z0: Infinity, z1: -Infinity };
  for (const s of solids) { vb.x0 = Math.min(vb.x0, s.x0); vb.x1 = Math.max(vb.x1, s.x1); vb.z0 = Math.min(vb.z0, s.z0); vb.z1 = Math.max(vb.z1, s.z1); }
  for (const p of L.paths) { vb.x0 = Math.min(vb.x0, p.x0 * K); vb.x1 = Math.max(vb.x1, p.x1 * K); vb.z0 = Math.min(vb.z0, p.z0 * K); vb.z1 = Math.max(vb.z1, p.z1 * K); }
  const north = L.zN * K - 14; // 北の端（通りのつき当たりの先）は草だけ
  vb.z0 = Math.min(vb.z0, north);
  const RI = Math.ceil(Math.max(-vb.x0, vb.x1, -vb.z0, vb.z1) * 1.12 + 6);
  const ISLE = { id: 'village', x: 0, z: 0, r: RI, wob: [[0.035, 3, 0.4], [0.02, 5, 1.7], [0.012, 9, 0.3]] };
  const SANDW = 3.2;
  {
    const grassSide = speckle(DIRT, 11, (g, n, r) => { for (let x = 0; x < n; x++) { const h = 3 + (r.next() < 0.45 ? 1 : 0) + (r.next() < 0.2 ? 1 : 0); for (let y = 0; y < h; y++) { g.fillStyle = GREEN[Math.floor(r.next() * GREEN.length)]; g.fillRect(x, y, 1, 1); } } });
    const Lm = (map) => new THREE.MeshLambertMaterial({ map });
    const grassM = [Lm(grassSide), Lm(grassSide), Lm(speckle(GREEN, 12)), Lm(speckle(DIRT, 13)), Lm(grassSide), Lm(grassSide)];
    const dirtM = Lm(speckle(DIRT, 14)), sandM = Lm(speckle(SAND, 15)), wetM = Lm(speckle(['#c9b57c', '#bfab72', '#d2bf88'], 16));
    const cells = { grass: [], dirt: [], sand: [], wet: [] };
    const R = Math.ceil(RI * 1.2);
    for (let gx = -R; gx < R; gx++) for (let gz = -R; gz < R; gz++) {
      const x = gx + 0.5, z = gz + 0.5, d = shoreDist(ISLE, x, z);
      if (d > 0) { if (d >= SANDW) { cells.grass.push([x, -0.5, z]); cells.dirt.push([x, -1.5, z]); } else { cells.sand.push([x, -0.5, z]); cells.sand.push([x, -1.5, z]); } }
      else if (d > -3.5) cells.wet.push([x, d > -1.5 ? -1.5 : -2.5, z]);
    }
    const BOX = new THREE.BoxGeometry(1, 1, 1);
    const inst = (m, list) => { const im = new THREE.InstancedMesh(BOX, m, list.length); const o = new THREE.Object3D(); list.forEach(([x, y, z], i) => { o.position.set(x, y, z); o.updateMatrix(); im.setMatrixAt(i, o.matrix); }); im.receiveShadow = true; scene.add(im); };
    inst(grassM, cells.grass); inst(dirtM, cells.dirt); inst(sandM, cells.sand); inst(wetM, cells.wet);
    const deep = new THREE.Mesh(new THREE.CircleGeometry(RI * 4, 48), new THREE.MeshLambertMaterial({ color: 0x1f5d86 })); deep.rotation.x = -Math.PI / 2; deep.position.y = -3.2; scene.add(deep);
    const water = new THREE.Mesh(new THREE.CircleGeometry(RI * 4, 64), new THREE.MeshPhongMaterial({ color: 0x3f93c8, transparent: true, opacity: 0.74, shininess: 80, specular: 0x88aacc })); water.rotation.x = -Math.PI / 2; water.position.y = -0.25; water.receiveShadow = true; scene.add(water);
  }

  // ---- 岩（ごつごつの自然な岩）と木：村の外の草地に。北の端（通りの先）は草だけにする ----
  {
    const rng = makeRng('village-rocks');
    const freeAt = (x, z, r) => shoreDist(ISLE, x, z) > SANDW + r && !solids.some((s) => x > s.x0 - r - 1.2 && x < s.x1 + r + 1.2 && z > s.z0 - r - 1.2 && z < s.z1 + r + 1.2) && onPath(x / K, z / K) === 0 && !(z < L.zN * K + 4 && Math.abs(x) < 26);
    let nr = 0, nt = 0;
    for (let i = 0; i < 400 && (nr < 16 || nt < 22); i++) {
      const a = rng.next() * Math.PI * 2, rr = RI * (0.45 + rng.next() * 0.5), x = Math.cos(a) * rr, z = Math.sin(a) * rr;
      if (nr < 16 && i % 2 === 0) {
        const sz = 2.0 + rng.next() * 1.6, half = sz * 0.62 * K;
        if (!freeAt(x, z, half + 0.2)) continue;
        const m = makeNatRock(sz, false, 5000 + i); m.position.set(x / K, 0, z / K); m.rotation.y = rng.next() * 6.28; root.add(m); solidOf(m, 'rock'); nr++;
      } else if (nt < 22) {
        const s = 0.7 + rng.next() * 0.35, cr = 2.4 * 2.6 / 2 * s * K;
        if (!freeAt(x, z, cr + 0.2)) continue;
        const g = makeTree({ x: x / K, z: z / K, size: s, kind: 1, state: 'tree' }); g.traverse((m) => { if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; } }); root.add(g);
        solidRect(x / K - cr / K, x / K + cr / K, z / K - cr / K, z / K + cr / K, 'tree'); nt++;
      }
    }
  }

  // ---------- 歩ける所と道さがし（遊びの単位） ----------
  const blocked = (x, z, pad = CLEAR) => { for (const s of solids) if (x > s.x0 - pad && x < s.x1 + pad && z > s.z0 - pad && z < s.z1 + pad) return true; return false; };
  const walkable = (x, z) => shoreDist(ISLE, x, z) > 0.7 && !blocked(x, z);
  const lineOk = (a, b) => { const n = Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / 0.15); for (let i = 1; i <= n; i++) { const k = i / n; if (!walkable(a.x + (b.x - a.x) * k, a.z + (b.z - a.z) * k)) return false; } return true; };
  const S = 0.5, O = -RI - 2, N = Math.ceil((2 * RI + 4) / S) + 1;
  const grid = new Uint8Array(N * N);
  for (let i = 0; i < N; i++) for (let k = 0; k < N; k++) grid[i * N + k] = walkable(O + i * S, O + k * S) ? 1 : 0;
  const cellOf = (x, z) => [Math.max(0, Math.min(N - 1, Math.round((x - O) / S))), Math.max(0, Math.min(N - 1, Math.round((z - O) / S)))];
  const posOf = (i, k) => ({ x: O + i * S, z: O + k * S });
  function findPath(from, to) {
    if (lineOk(from, to)) return [to];
    const [si, sk] = cellOf(from.x, from.z), [ti, tk] = cellOf(to.x, to.z);
    const g = new Float32Array(N * N).fill(Infinity), came = new Int32Array(N * N).fill(-1), closed = new Uint8Array(N * N);
    const heap = []; // [f, idx]
    const push = (f, idx) => { heap.push([f, idx]); let i = heap.length - 1; while (i > 0) { const p = (i - 1) >> 1; if (heap[p][0] <= heap[i][0]) break; [heap[p], heap[i]] = [heap[i], heap[p]]; i = p; } };
    const pop = () => { const top = heap[0], last = heap.pop(); if (heap.length) { heap[0] = last; let i = 0; for (;;) { const l = 2 * i + 1, r = l + 1; let m = i; if (l < heap.length && heap[l][0] < heap[m][0]) m = l; if (r < heap.length && heap[r][0] < heap[m][0]) m = r; if (m === i) break; [heap[m], heap[i]] = [heap[i], heap[m]]; i = m; } } return top; };
    const hf = (i, k) => Math.hypot(i - ti, k - tk);
    const s0 = si * N + sk; g[s0] = 0; push(hf(si, sk), s0);
    let found = -1, guard = 0;
    while (heap.length && guard++ < 60000) {
      const [, cur] = pop(); if (closed[cur]) continue; closed[cur] = 1;
      const bi = Math.floor(cur / N), bk = cur % N;
      if (Math.abs(bi - ti) <= 1 && Math.abs(bk - tk) <= 1 && (cur === s0 || grid[cur])) { found = cur; break; }
      for (const [di, dk] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]]) {
        const ni = bi + di, nk = bk + dk; if (ni < 0 || nk < 0 || ni >= N || nk >= N) continue;
        const nidx = ni * N + nk; if (!grid[nidx] || closed[nidx]) continue;
        if (di && dk && (!grid[(bi + di) * N + bk] || !grid[bi * N + bk + dk])) continue;
        const g2 = g[cur] + Math.hypot(di, dk);
        if (g2 < g[nidx]) { g[nidx] = g2; came[nidx] = cur; push(g2 + hf(ni, nk), nidx); }
      }
    }
    if (found < 0) return null;
    const pts = [to]; let c = found;
    while (came[c] >= 0) { pts.unshift(posOf(Math.floor(c / N), c % N)); c = came[c]; }
    // 見通せる所はまっすぐつなぐ
    const out = []; let cur = from;
    for (let i = 0; i < pts.length; i++) { let j = pts.length - 1; while (j > i && !lineOk(cur, pts[j])) j--; out.push(pts[j]); cur = pts[j]; i = j; }
    return out;
  }
  // 足もとの高さ（道の上は道の高さ）
  const floorAt = (x, z) => onPath(x / K, z / K) * K;
  // 近くの歩ける所（タップした所が家や柵の上なら）
  function nearestWalkable(x, z) {
    if (walkable(x, z)) return { x, z };
    for (let r = 0.3; r <= 4; r += 0.3) for (let i = 0; i < 16; i++) { const a = (i / 16) * Math.PI * 2, px = x + Math.cos(a) * r, pz = z + Math.sin(a) * r; if (walkable(px, pz)) return { x: px, z: pz }; }
    return null;
  }
  const _t = new THREE.Vector3();
  // 影はカメラの見ている所のまわりだけ（広い村でも影がぼやけない）
  function follow(target) { _t.set(target.x, 0, target.z); sun.target.position.copy(_t); sun.position.copy(_t).add(SUN_OFF); }
  follow({ x: 0, z: 0 });
  const start = { x: 0, z: (L.PH - 4) * K, yaw: Math.PI }; // 広場の南のほう、北（予定地のほう）を向く
  const info = { huts: houses.length, solids: solids.length, R: RI, north: L.zN * K, layout: { bak: { x: L.bak.x * K, z: L.bak.z * K }, lsh: { x: L.lsh.x * K, z: L.lsh.z * K }, fc: { x: L.fc.x * K, z: L.fc.z * K }, lc: { x: L.lc.x * K, z: L.lc.z * K }, plots: L.plots.map((p) => ({ x: p.x * K, z: p.z * K })) } };
  return { scene, sun, root, houses, shops, solids, walkable, lineOk, findPath, floorAt, nearestWalkable, follow, start, info, K, isle: ISLE };
}

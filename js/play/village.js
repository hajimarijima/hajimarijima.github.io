// 遊ぶ（play.html）の「村」（テスト）：動画 video/p17/v/minade2.js の村の並び A（?lay=A・既定）を、自分の村人で歩き回れる島にした場面。
//   出すのは play.html?village=1 か config.village.on が true の時だけ（js/play/main.js がこのファイルを読みこむ。本番の見た目は変えない）。
//   まん中に石畳の広場、十字に 4 本の土の通り。村人 20 人（data/villagers.json）の家が通りに向かい合わせで並ぶ（南は左右 3 軒ずつ…）。
//   広場の北の 2 か所は「予定地」。東の通りにパン屋（裏に柵の麦畑）、西の通りにレモンティー屋（裏に柵のレモンの木）。北の端は草だけ。
//   南東に競技場（陸上トラック・芝のサッカー／ラグビー・四方の観客席・柱とアーチの外壁。テニスコート 2 面は外）、南西に病院（本館 6 階＋病棟の L 字・ヘリポート・救急入口・駐車場）。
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
  const m = new THREE.Mesh(new THREE.BoxGeometry(Math.abs(x1 - x0), Math.abs(y1 - y0), Math.abs(z1 - z0)), mat(hex)); // 端の順番は どちらでもよい
  m.position.set((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2); m.castShadow = true; m.receiveShadow = true;
  parent.add(m); return m;
}
// 立て札（板の前の面に字。字は 1 行：はみ出す時は字を小さくする）
function makeSign(text, o, icon) {
  const G = new THREE.Group();
  const { w, h, postH } = o;
  vbox(G, -w / 2 + 0.25, -w / 2 + 0.55, 0, postH + h * 0.9, -0.15, 0.15, 0x6a4626);
  vbox(G, w / 2 - 0.55, w / 2 - 0.25, 0, postH + h * 0.9, -0.15, 0.15, 0x6a4626);
  const { tex, draw } = signCanvas(w, h, o, icon);
  const wood = mat(0x8a5a32), face = new THREE.MeshLambertMaterial({ map: tex });
  const board = new THREE.Mesh(new THREE.BoxGeometry(w, h, 0.2), [wood, wood, wood, wood, face, wood]);
  board.position.set(0, postH + h / 2, 0.25); board.castShadow = true; G.add(board);
  G.userData.setText = (t) => { G.userData.text = t; G.userData.fontPx = draw(t); };
  G.userData.setText(text);
  return G;
}
// 札の字（1 行。はみ出す時は字を小さくする）。draw(text) で書き直せる
function signCanvas(w, h, o, icon) {
  const cv = document.createElement('canvas'); cv.width = 1024; cv.height = Math.round(1024 * h / w);
  const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8;
  const g = cv.getContext('2d'), cw = cv.width, chh = cv.height;
  const draw = (text) => {
    g.clearRect(0, 0, cw, chh);
    g.fillStyle = o.bg || '#f6ead0'; g.fillRect(0, 0, cw, chh);
    g.strokeStyle = o.edge || '#7a5230'; g.lineWidth = chh * 0.09; g.strokeRect(chh * 0.045, chh * 0.045, cw - chh * 0.09, chh - chh * 0.09);
    let x0 = chh * 0.16;
    if (icon) { icon(g, chh * 0.68, chh / 2, chh * 0.34); x0 = chh * 1.12; }
    const x1 = cw - chh * 0.16; let fs = Math.round(chh * 0.6);
    g.font = `700 ${fs}px ${FONT}`; while (fs > 10 && g.measureText(text).width > x1 - x0) { fs -= 2; g.font = `700 ${fs}px ${FONT}`; }
    g.fillStyle = o.fg || '#3a2a1a'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(text, (x0 + x1) / 2, chh / 2 + fs * 0.04);
    tex.needsUpdate = true;
    return fs;
  };
  return { tex, draw };
}
// 壁に付ける札（厚みのある板＋まわりの枠。字は前の面だけ）
function wallSign(par, text, w, h, o, x, y, z) {
  const { tex, draw } = signCanvas(w, h, o);
  draw(text);
  const side = mat(o.frame || 0xd8dade), face = new THREE.MeshLambertMaterial({ map: tex });
  const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, 0.22), [side, side, side, side, face, side]);
  b.position.set(x, y, z + 0.11); b.castShadow = true; b.receiveShadow = true; par.add(b);
  b.userData.text = text;
  return b;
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

// ---------- 競技場と病院で使う部品 ----------
// 陸上トラックの形（まっすぐ 2 本＋半円 2 つ）。中心 0,0・まっすぐの半分 Ls・半径 R
function ovalPath(Ls, R, hole) {
  const s = hole ? new THREE.Path() : new THREE.Shape();
  s.moveTo(-Ls, -R); s.lineTo(Ls, -R); s.absarc(Ls, 0, R, -Math.PI / 2, Math.PI / 2, false); s.lineTo(-Ls, R); s.absarc(-Ls, 0, R, Math.PI / 2, Math.PI * 1.5, false);
  return s;
}
// 平たい輪（外 rOut・内 rIn。rIn が 0 なら中まで）を y0 から厚さ th で
function flatOval(par, Ls, rOut, rIn, y0, th, hex, shadow = false) {
  const sh = ovalPath(Ls, rOut); if (rIn > 0) sh.holes.push(ovalPath(Ls, rIn, true));
  const geo = new THREE.ExtrudeGeometry(sh, { depth: th, bevelEnabled: false, curveSegments: 28 }); geo.rotateX(-Math.PI / 2);
  const m = new THREE.Mesh(geo, mat(hex)); m.position.y = y0; m.receiveShadow = true; m.castShadow = shadow; par.add(m); return m;
}
// 線（白い細い箱。影は落とさない）
function lineBox(par, x0, x1, z0, z1, y0, y1, hex = 0xffffff) { const m = vbox(par, x0, x1, y0, y1, z0, z1, hex); m.castShadow = false; return m; }
// 網（すき間の見える格子。cell ごとに線）
const NET_IMG = {};
function netMat(col, w, h, cell) {
  const img = (NET_IMG[col] ||= (() => { const c = document.createElement('canvas'); c.width = c.height = 32; const g = c.getContext('2d'); g.fillStyle = col; g.fillRect(0, 0, 32, 3); g.fillRect(0, 0, 3, 32); return c; })());
  const t = new THREE.CanvasTexture(img); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(w / cell, h / cell); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return new THREE.MeshLambertMaterial({ map: t, transparent: true, alphaTest: 0.35, side: THREE.DoubleSide });
}
function netPlane(par, w, h, cell, col, x, y, z, ry = 0, rx = 0) {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), netMat(col, w, h, cell)); m.position.set(x, y, z); m.rotation.set(rx, ry, 0, 'YXZ'); par.add(m); return m;
}
const cyl = (par, r, h, hex, x, y0, z, seg = 12) => { const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, h, seg), mat(hex)); m.position.set(x, y0 + h / 2, z); m.castShadow = m.receiveShadow = true; par.add(m); return m; };

// 楕円（トラックの形）のまわり：p は 0..1（半径 Rref の上で同じ長さずつ。0 は南のまっすぐの西の端）。返す：中心の x（cx）と外向き（nx, nz）。点は (cx + r·nx, r·nz)
function ovalAt(Ls, Rref, p) {
  const tot = 4 * Ls + 2 * Math.PI * Rref; let s = (((p % 1) + 1) % 1) * tot;
  if (s < 2 * Ls) return { cx: -Ls + s, nx: 0, nz: 1 };
  s -= 2 * Ls; if (s < Math.PI * Rref) { const a = s / Rref; return { cx: Ls, nx: Math.sin(a), nz: Math.cos(a) }; }
  s -= Math.PI * Rref; if (s < 2 * Ls) return { cx: Ls - s, nx: 0, nz: -1 };
  s -= 2 * Ls; const a = s / Rref; return { cx: -Ls, nx: -Math.sin(a), nz: -Math.cos(a) };
}
// 動かない箱たちを、色（材質）ごとに 1 つの形へまとめる（描く回数を減らす）。絵の付いた物・InstancedMesh・userData.keep の下は そのまま
function mergeStatic(group) {
  group.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(group.matrixWorld).invert(), by = new Map(), kill = [], m4 = new THREE.Matrix4();
  const kept = (o) => { for (let p = o; p && p !== group; p = p.parent) if (p.userData.keep) return true; return false; };
  group.traverse((o) => { if (!o.isMesh || o.isInstancedMesh || Array.isArray(o.material) || o.material.map || kept(o)) return; if (!by.has(o.material)) by.set(o.material, []); by.get(o.material).push(o); kill.push(o); });
  for (const [m, list] of by) {
    let n = 0;
    const gs = list.map((o) => { const g = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone(); g.applyMatrix4(m4.multiplyMatrices(inv, o.matrixWorld)); n += g.attributes.position.count; return g; });
    const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3); let k = 0;
    for (const g of gs) { pos.set(g.attributes.position.array, k * 3); nor.set(g.attributes.normal.array, k * 3); k += g.attributes.position.count; g.dispose(); }
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); geo.computeBoundingSphere();
    const mesh = new THREE.Mesh(geo, m); mesh.castShadow = mesh.receiveShadow = true; group.add(mesh);
  }
  for (const o of kill) o.parent.remove(o);
}

// ---------- 競技場（サッカー・ラグビー・テニス・陸上で使い回す） ----------
//   まん中に芝（サッカーとラグビーのラインは看板で切りかえ。ゴールもいっしょに替わる）、まわりに 4 レーンの陸上トラック（芝とトラックは前の 1.35 倍）。
//   四方をぐるりと 8 段の観客席が囲み、その外を柱とアーチの外壁（東西南北に入場ゲート・北の正面に外階段）、上に白い屋根・得点板・照明の塔。
//   テニスコート 2 面は外（北東）に出した。単位は動画の単位（root の中）。
//   C：{ root, x, z, solidRect, solidOf, addPad }。返す：{ group, board, setField, field, dims }
function makeStadium(C) {
  const GS = new THREE.Group(); GS.position.set(C.x, 0, C.z); C.root.add(GS);
  const SF = 1.35; // 芝・トラック・ゴールの大きさ（G の中は前の寸法のまま組んで、まとめて大きくする）
  const G = new THREE.Group(); G.scale.setScalar(SF); GS.add(G);
  const SR = (x0, x1, z0, z1, kind) => C.solidRect(C.x + x0 * SF, C.x + x1 * SF, C.z + z0 * SF, C.z + z1 * SF, kind);
  const Ls = 12, R0 = 9.5, LW = 1.5, R1 = R0 + 4 * LW, TOP = 0.1, LN = [TOP + 0.02, TOP + 0.04];
  const WHITE = 0xffffff, CONC = 0xc4c0b6, BLUE = 0x2a5cc8, STEEL = 0x8a9099;
  // 床：トラック（赤茶）・芝・内側のふち石・レーンの白線・ゴールの線
  flatOval(G, Ls, R1, R0, 0, TOP, 0xc4583c);
  flatOval(G, Ls, R0, 0, 0, TOP, 0x5fa646);
  flatOval(G, Ls, R0 + 0.06, R0 - 0.32, 0, 0.24, 0xe9e6de, true);
  for (let i = 1; i <= 4; i++) flatOval(G, Ls, R0 + i * LW + 0.07, R0 + i * LW - 0.07, TOP, 0.02, WHITE);
  lineBox(G, 5.8, 6.2, R0 + 0.06, R1 + 0.07, TOP, TOP + 0.025); // ゴールの線（南のまっすぐ）
  for (let i = 0; i < 4; i++) lineBox(G, -6.5, -6.2, R0 + i * LW + 0.25, R0 + (i + 1) * LW - 0.25, TOP, TOP + 0.025); // スタートの線
  // 芝のしま（濃い緑を 1 本おき）
  for (let k = 0; k < 8; k++) if (k % 2) { const m = vbox(G, -16 + k * 4, -12 + k * 4, TOP, TOP + 0.02, -8, 8, 0x55983e); m.castShadow = false; }
  // ライン：外わく・まん中の線はいつも。サッカー／ラグビーで替わる所は組ごとに
  const L = (par, x0, x1, z0, z1) => lineBox(par, x0, x1, z0, z1, LN[0], LN[1]);
  const W2 = 0.09;
  L(G, -16 - W2, 16 + W2, -8 - W2, -8 + W2); L(G, -16 - W2, 16 + W2, 8 - W2, 8 + W2);
  for (const s of [-1, 1]) L(G, s * 16 - W2, s * 16 + W2, -8, 8);
  L(G, -W2, W2, -8, 8);
  const soccer = new THREE.Group(), rugby = new THREE.Group(); G.add(soccer, rugby);
  { // サッカー：センターサークル・ペナルティエリア・ゴールエリア・ペナルティマーク
    const ring = new THREE.Shape(); ring.absarc(0, 0, 3 + W2, 0, Math.PI * 2, false); const hl = new THREE.Path(); hl.absarc(0, 0, 3 - W2, 0, Math.PI * 2, true); ring.holes.push(hl);
    const rg = new THREE.ExtrudeGeometry(ring, { depth: 0.02, bevelEnabled: false, curveSegments: 40 }); rg.rotateX(-Math.PI / 2);
    const rm = new THREE.Mesh(rg, mat(WHITE)); rm.position.y = LN[0]; rm.receiveShadow = true; soccer.add(rm);
    L(soccer, -0.2, 0.2, -0.2, 0.2);
    for (const s of [-1, 1]) {
      const a = s * 16, b = s * 11.5, c = s * 14.2;
      L(soccer, Math.min(a, b), Math.max(a, b), -5.5 - W2, -5.5 + W2); L(soccer, Math.min(a, b), Math.max(a, b), 5.5 - W2, 5.5 + W2); L(soccer, b - W2, b + W2, -5.5, 5.5);
      L(soccer, Math.min(a, c), Math.max(a, c), -2.8 - W2, -2.8 + W2); L(soccer, Math.min(a, c), Math.max(a, c), 2.8 - W2, 2.8 + W2); L(soccer, c - W2, c + W2, -2.8, 2.8);
      L(soccer, s * 13 - 0.18, s * 13 + 0.18, -0.18, 0.18);
    }
  }
  { // ラグビー：22 m の線・10 m の点線・5 m の点線・インゴール（ゴールラインのうしろ）
    const dash = (x0, x1, z0, z1) => { const along = x1 - x0 > z1 - z0, len = along ? x1 - x0 : z1 - z0, n = Math.floor(len / 1.6);
      for (let k = 0; k <= n; k++) { const p = (along ? x0 : z0) + k * 1.6; if (along) L(rugby, p, Math.min(p + 0.8, x1), z0, z1); else L(rugby, x0, x1, p, Math.min(p + 0.8, z1)); } };
    for (const s of [-1, 1]) {
      L(rugby, s * 8.5 - W2, s * 8.5 + W2, -8, 8);
      dash(s * 3.2 - W2, s * 3.2 + W2, -8, 8);
      const a = s * 16, d = s * 18.3;
      L(rugby, d - W2, d + W2, -5.5 - W2, 5.5 + W2); L(rugby, Math.min(a, d), Math.max(a, d), -5.5 - W2, -5.5 + W2); L(rugby, Math.min(a, d), Math.max(a, d), 5.5 - W2, 5.5 + W2);
      dash(-15.2, 15.2, s * 6.4 - W2, s * 6.4 + W2);
    }
  }
  // ゴール：サッカーは箱の形の網つき、ラグビーは H の柱（下にクッション）。どちらも端の線の上
  for (const s of [-1, 1]) {
    const gx = s * 16, GD = 1.8, GW = 3.2, GH = 3.0, P = 0.13, bx = s * (16 + GD);
    const sg = new THREE.Group(); soccer.add(sg);
    for (const z of [-GW, GW]) { vbox(sg, gx - P, gx + P, TOP, GH, z - P, z + P, WHITE); vbox(sg, bx - 0.07, bx + 0.07, TOP, GH - 0.1, z - 0.07, z + 0.07, 0xe4e4e4); vbox(sg, Math.min(gx, bx), Math.max(gx, bx), GH - 0.2, GH - 0.06, z - 0.06, z + 0.06, 0xe4e4e4); vbox(sg, Math.min(gx, bx), Math.max(gx, bx), TOP, TOP + 0.1, z - 0.06, z + 0.06, 0xe4e4e4); }
    vbox(sg, gx - P, gx + P, GH - 2 * P, GH, -GW - P, GW + P, WHITE);
    vbox(sg, bx - 0.07, bx + 0.07, GH - 0.2, GH - 0.06, -GW, GW, 0xe4e4e4); vbox(sg, bx - 0.07, bx + 0.07, TOP, TOP + 0.1, -GW, GW, 0xe4e4e4);
    const mx = (gx + bx) / 2, NC = '#f4f4f4';
    netPlane(sg, 2 * GW, GH - 0.2, 0.32, NC, bx, (TOP + GH - 0.15) / 2, 0, Math.PI / 2);
    for (const z of [-GW, GW]) netPlane(sg, GD, GH - 0.2, 0.32, NC, mx, (TOP + GH - 0.15) / 2, z);
    netPlane(sg, GD, 2 * GW, 0.32, NC, mx, GH - 0.13, 0, 0, -Math.PI / 2);
    const rp = new THREE.Group(); rugby.add(rp);
    for (const z of [-1.9, 1.9]) { vbox(rp, gx - 0.12, gx + 0.12, TOP, 9.2, z - 0.12, z + 0.12, WHITE); vbox(rp, gx - 0.45, gx + 0.45, TOP, 1.7, z - 0.45, z + 0.45, BLUE); vbox(rp, gx - 0.47, gx + 0.47, 1.45, 1.6, z - 0.47, z + 0.47, 0xf2c81e); }
    vbox(rp, gx - 0.12, gx + 0.12, 3.0, 3.24, -1.9, 1.9, WHITE);
    SR(s > 0 ? 15.75 : -17.95, s > 0 ? 17.95 : -15.75, -GW - 0.2, GW + 0.2, 'goal');
  }
  let field = 'soccer';
  const setField = (m) => { field = m === 'rugby' ? 'rugby' : 'soccer'; soccer.visible = field === 'soccer'; rugby.visible = field === 'rugby'; board.userData.setText(field === 'rugby' ? 'ライン：ラグビー' : 'ライン：サッカー'); return field; };
  C.addPad({ h: TOP * SF, x0: C.x - (Ls + R1) * SF, x1: C.x + (Ls + R1) * SF, z0: C.z - R1 * SF, z1: C.z + R1 * SF, in: (x, z) => Math.hypot(Math.max(0, Math.abs(x - C.x) - Ls * SF), z - C.z) <= R1 * SF + 0.08 });

  // ---- ここからは大きさそのまま（GS の中）：四方をぐるりと囲む観客席・外壁（柱とアーチ・入場ゲート・外階段）・屋根 ----
  const SRo = (x0, x1, z0, z1, kind) => C.solidRect(C.x + x0, C.x + x1, C.z + z0, C.z + z1, kind);
  const PI = Math.PI;
  const LS = Ls * SF, RT = R1 * SF;                                   // トラックの外のふち
  const RF0 = RT + 0.7, RF1 = RF0 + 0.35;                              // 観客席の前の壁
  const NR = 8, RD = 1.6, RH = 0.62, RS0 = RF1, RS1 = RS0 + NR * RD;   // ひな壇 8 段（前に立てる幅を残して、座席は段のうしろ寄り）
  const RW0 = RS1 + 0.25, RW1 = RW0 + 1.0, RWm = (RW0 + RW1) / 2, HW = 11; // 外壁
  const RREF = 28, totR = 4 * LS + 2 * PI * RREF;
  const GH = 2.4, GA = 0.105; // 入口の通り道：北・南はまっすぐの所で |x|<GH、東・西は半円の所で 角度 ±GA
  const gaps = [[LS - GH, LS + GH], [2 * LS + RREF * (PI / 2 - GA), 2 * LS + RREF * (PI / 2 + GA)], [3 * LS + PI * RREF - GH, 3 * LS + PI * RREF + GH], [4 * LS + PI * RREF + RREF * (PI / 2 - GA), 4 * LS + PI * RREF + RREF * (PI / 2 + GA)]];
  const spans = gaps.map((g, i) => [g[1], i < 3 ? gaps[i + 1][0] : gaps[0][0] + totR]);
  const ptAt = (s, r) => { const o = ovalAt(LS, RREF, s / totR); return [o.cx + r * o.nx, r * o.nz]; };
  // 楕円の帯の一部（s0..s1・半径 r0..r1）を y0 から高さ h で
  const sector = (par, s0, s1, r0, r1, y0, h, hex) => {
    const n = Math.max(2, Math.ceil((s1 - s0) / 1.1)), sh = new THREE.Shape();
    for (let i = 0; i <= n; i++) { const [x, z] = ptAt(s0 + (s1 - s0) * i / n, r1); if (i) sh.lineTo(x, -z); else sh.moveTo(x, -z); }
    for (let i = n; i >= 0; i--) { const [x, z] = ptAt(s0 + (s1 - s0) * i / n, r0); sh.lineTo(x, -z); }
    const geo = new THREE.ExtrudeGeometry(sh, { depth: h, bevelEnabled: false }); geo.rotateX(-PI / 2);
    const m = new THREE.Mesh(geo, mat(hex)); m.position.y = y0; m.castShadow = m.receiveShadow = true; par.add(m); return m;
  };
  const ST = new THREE.Group(); GS.add(ST);
  for (const [s0, s1] of spans) {
    sector(ST, s0, s1, RF0, RF1, 0, 1.25, BLUE);                         // 前の壁（青い板）
    sector(ST, s0, s1, RF0 - 0.05, RF1 + 0.05, 1.25, 0.12, 0xe2ded6);     // 前の壁のかさ
    for (let i = 0; i < NR; i++) {
      const r0 = RS0 + i * RD, top = RH * (i + 1);
      sector(ST, s0, s1, r0, r0 + RD, 0, top, CONC);
      sector(ST, s0, s1, r0, r0 + 0.14, top, 0.03, 0xe2ded6);           // 段の前のふち
    }
    // 当たり：観客席と外壁をまとめて（細かく切って、ゲートの通り道はあける）
    const n = Math.ceil((s1 - s0) / 2.4);
    for (let i = 0; i < n; i++) {
      const xs = [], zs = [];
      for (const s of [s0 + (s1 - s0) * i / n, s0 + (s1 - s0) * (i + 1) / n]) for (const r of [RF0, RW1 + 1.1]) { const [x, z] = ptAt(s, r); xs.push(x); zs.push(z); }
      SRo(Math.min(...xs), Math.max(...xs), Math.min(...zs), Math.max(...zs), 'stand');
    }
  }
  // 座席（段のうしろ寄り。前に人が立てる幅）・通路の中段。通路は まっすぐの所に 4 本・半円に 2 本ずつ
  const AISLE_X = [-LS, -8.1, 8.1, LS], AISLE_A = [0, PI / 2 - 0.8, PI / 2 + 0.8, PI];
  const ringEach = (r, step, fn) => {
    const n = Math.round(2 * LS / step);
    for (const sd of [1, -1]) for (let k = 0; k <= n; k++) { const x = -LS + 2 * LS * k / n; if (Math.abs(x) < GH + 0.5 || AISLE_X.some((a) => Math.abs(x - a) < 0.6)) continue; fn(x, sd * r, 0, sd); }
    const m = Math.round(PI * r / step);
    for (const sd of [1, -1]) for (let k = 0; k <= m; k++) { const a = PI * k / m; if (Math.abs(a - PI / 2) < GA + 0.5 / r || AISLE_A.some((b) => Math.abs(a - b) < 0.6 / r)) continue; const nx = Math.sin(a) * sd, nz = Math.cos(a) * sd; fn(sd * LS + r * nx, r * nz, nx, nz); }
  };
  const inst = [];
  for (let i = 0; i < NR; i++) {
    const r1 = RS0 + (i + 1) * RD, top = RH * (i + 1);
    ringEach(r1 - 0.5, 0.95, (x, z, nx, nz) => {
      const yaw = Math.atan2(-nx, -nz), col = nx === 0 && Math.abs(x) < 7.5 ? (nz > 0 ? 0xf2b632 : 0xe0483c) : i % 2 ? 0x4f93e0 : 0x2f6fd0;
      inst.push([x, top + 0.2, z, 0.66, 0.4, 0.5, yaw, col], [x + nx * 0.28, top + 0.6, z + nz * 0.28, 0.66, 0.62, 0.1, yaw, col]);
    });
  }
  const aisles = [];
  for (const sd of [1, -1]) { for (const x of AISLE_X) aisles.push([x, 0, sd]); for (const a of [PI / 2 - 0.8, PI / 2 + 0.8]) aisles.push([sd * LS, Math.sin(a) * sd, Math.cos(a) * sd]); }
  for (const [cx, nx, nz] of aisles) for (let i = 0; i < NR - 1; i++) {
    const r = RS0 + (i + 0.75) * RD, top = RH * (i + 1);
    inst.push([cx + r * nx, top + RH / 4, r * nz, 1.05, RH / 2, RD / 2, Math.atan2(nx, nz), 0xd6d2c8]);
  }
  {
    const im = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshLambertMaterial(), inst.length), o = new THREE.Object3D(), cc = new THREE.Color();
    inst.forEach(([x, y, z, w, h, d, ry, c], k) => { o.position.set(x, y, z); o.rotation.set(0, ry, 0); o.scale.set(w, h, d); o.updateMatrix(); im.setMatrixAt(k, o.matrix); im.setColorAt(k, cc.setHex(c)); });
    im.castShadow = im.receiveShadow = true; ST.add(im);
  }

  // 外壁：64 枚の壁（下と上にアーチ。アーチの奥は暗い）・継ぎ目の柱・帯・軒。東西南北の 4 枚は入場ゲート（通り抜けられる大きなアーチ）
  const W = new THREE.Group(); GS.add(W);
  const NP = 64, totW = 4 * LS + 2 * PI * RWm, dw = totW / NP;
  const wAt = (s) => { const o = ovalAt(LS, RWm, s / totW); return { x: o.cx + RWm * o.nx, z: RWm * o.nz, nx: o.nx, nz: o.nz, cx: o.cx }; };
  const WALL = 0xdcd3c1, WALL_L = 0xeae4d6, WALL_B = 0xbdb5a5, DARK = 0x3e434b, CONC2 = 0xcfc9bc;
  const archHole = (y0, w, h) => { const p = new THREE.Path(); p.moveTo(-w / 2, y0); p.lineTo(w / 2, y0); p.lineTo(w / 2, y0 + h - w / 2); p.absarc(0, y0 + h - w / 2, w / 2, 0, PI, false); p.lineTo(-w / 2, y0); return p; };
  const GATE_W = 3.3, GATE_H = 7.2;
  const skinCache = {};
  const skinGeo = (w, gate) => {
    const key = w.toFixed(2) + (gate ? 'g' : ''); if (skinCache[key]) return skinCache[key];
    const s = new THREE.Shape();
    if (gate) { const a = GATE_W / 2, yc = GATE_H - a; s.moveTo(-w / 2, 0); s.lineTo(-a, 0); s.lineTo(-a, yc); s.absarc(0, yc, a, PI, 0, true); s.lineTo(a, 0); s.lineTo(w / 2, 0); s.lineTo(w / 2, HW); s.lineTo(-w / 2, HW); s.closePath(); }
    else { s.moveTo(-w / 2, 0); s.lineTo(w / 2, 0); s.lineTo(w / 2, HW); s.lineTo(-w / 2, HW); s.closePath(); s.holes.push(archHole(0.7, 2.5, 3.8), archHole(6.0, 2.2, 3.4)); }
    const g = new THREE.ExtrudeGeometry(s, { depth: gate ? 1.0 : 0.35, bevelEnabled: false, curveSegments: 10 }); g.translate(0, 0, gate ? -0.5 : 0.15);
    return (skinCache[key] = g);
  };
  const ringArch = (() => { const s = new THREE.Shape(), a = GATE_W / 2, b = a + 0.4; s.moveTo(b, 0); s.absarc(0, 0, b, 0, PI, false); s.lineTo(-a, 0); s.absarc(0, 0, a, PI, 0, true); s.closePath(); return new THREE.ExtrudeGeometry(s, { depth: 0.25, bevelEnabled: false, curveSegments: 14 }); })();
  const gatePos = [];
  for (let k = 0; k < NP; k++) {
    const sc = LS + k * dw, A = wAt(sc - dw / 2), B = wAt(sc + dw / 2);
    const ux = B.x - A.x, uz = B.z - A.z, w = Math.hypot(ux, uz), nx = -uz / w, nz = ux / w;
    const P = new THREE.Group(); P.position.set((A.x + B.x) / 2, 0, (A.z + B.z) / 2); P.rotation.y = Math.atan2(nx, nz); W.add(P);
    const gate = k % 16 === 0;
    const sk = new THREE.Mesh(skinGeo(w + 0.02, gate), mat(WALL)); sk.castShadow = sk.receiveShadow = true; P.add(sk);
    vbox(P, -w / 2 - 0.16, w / 2 + 0.16, HW - 0.3, HW + 0.2, -0.5, 0.85, WALL_L); // 軒の帯
    if (gate) {
      gatePos.push({ x: P.position.x, z: P.position.z, nx, nz });
      const yc = GATE_H - GATE_W / 2;
      for (const s of [-1, 1]) vbox(P, s * GATE_W / 2, s * (GATE_W / 2 + 0.4), 0, yc, 0.5, 0.75, WALL_L); // ゲートの縁（柱）
      const ra = new THREE.Mesh(ringArch, mat(WALL_L)); ra.position.set(0, yc, 0.5); ra.castShadow = true; P.add(ra);
      vbox(P, -0.32, 0.32, yc + GATE_W / 2 - 0.1, yc + GATE_W / 2 + 0.55, 0.5, 0.85, WALL_B); // かなめ石
      const xs = [], zs = [];
      for (const [Q, d] of [[A, 1], [B, -1]]) for (const t of [0, 0.75]) for (const r of [-0.55, 1.1]) { xs.push(Q.x + d * t * ux / w + Q.nx * r); zs.push(Q.z + d * t * uz / w + Q.nz * r); }
      SRo(Math.min(...xs.slice(0, 4)), Math.max(...xs.slice(0, 4)), Math.min(...zs.slice(0, 4)), Math.max(...zs.slice(0, 4)), 'wall');
      SRo(Math.min(...xs.slice(4)), Math.max(...xs.slice(4)), Math.min(...zs.slice(4)), Math.max(...zs.slice(4)), 'wall');
    } else {
      vbox(P, -w / 2 - 0.01, w / 2 + 0.01, 0, HW, -0.5, 0.15, CONC2);        // 奥の壁
      vbox(P, -1.25, 1.25, 0.7, 4.5, 0.15, 0.17, DARK); vbox(P, -1.1, 1.1, 6.0, 9.4, 0.15, 0.17, DARK); // アーチの奥（暗い）
      vbox(P, -w / 2, w / 2, 0, 0.7, 0.4, 0.72, WALL_B);                      // 下の帯（土台）
      vbox(P, -w / 2, w / 2, 5.0, 5.5, 0.4, 0.78, WALL_L);                    // まん中の帯
      vbox(P, -1.35, 1.35, 5.82, 6.0, 0.4, 0.72, WALL_L);                     // 上のアーチの窓台
    }
    // 継ぎ目の柱（A の所）：土台・柱・柱頭
    const J = new THREE.Group(); J.position.set(A.x, 0, A.z); J.rotation.y = Math.atan2(A.nx, A.nz); W.add(J);
    vbox(J, -0.5, 0.5, 0.9, HW - 0.6, -0.2, 0.95, WALL_L); vbox(J, -0.62, 0.62, 0, 0.9, -0.2, 1.1, WALL_B); vbox(J, -0.64, 0.64, HW - 0.6, HW - 0.3, -0.2, 1.08, WALL_L);
    if (!gate) { const xs = [], zs = []; for (const Q of [A, B]) for (const r of [-0.55, 1.1]) { xs.push(Q.x + Q.nx * r); zs.push(Q.z + Q.nz * r); } SRo(Math.min(...xs), Math.max(...xs), Math.min(...zs), Math.max(...zs), 'wall'); }
  }
  // ゲートの通り道の床（トラックのふちから外まで）
  const FLOOR = 0xbdb7ab;
  for (const sz of [1, -1]) { vbox(GS, -GH, GH, 0, 0.06, sz > 0 ? RT - 0.1 : -(RW1 + 1.4), sz > 0 ? RW1 + 1.4 : -(RT - 0.1), FLOOR).castShadow = false; C.addPad({ h: 0.06, x0: C.x - GH, x1: C.x + GH, z0: C.z + (sz > 0 ? RT - 0.1 : -(RW1 + 1.4)), z1: C.z + (sz > 0 ? RW1 + 1.4 : -(RT - 0.1)) }); }
  for (const sx of [1, -1]) { const a = LS + RT - 0.1, b = LS + RW1 + 1.4; vbox(GS, sx * a, sx * b, 0, 0.06, -3.7, 3.7, FLOOR).castShadow = false; C.addPad({ h: 0.06, x0: C.x + Math.min(sx * a, sx * b), x1: C.x + Math.max(sx * a, sx * b), z0: C.z - 3.7, z1: C.z + 3.7 }); }

  // 屋根（外壁から内へ張り出す白い屋根・前のふちは青・下のはり）
  const RF = new THREE.Group(); GS.add(RF);
  const RIN = 29.0;
  flatOval(RF, LS, RW1 + 0.3, RIN, HW, 0.45, 0xeef0f2, true);
  flatOval(RF, LS, RIN + 0.25, RIN - 0.15, HW - 0.4, 1.0, BLUE, true);
  for (let k = 2; k < NP; k += 4) { const A = wAt(LS + k * dw), Bm = new THREE.Group(); Bm.position.set(A.x, 0, A.z); Bm.rotation.y = Math.atan2(A.nx, A.nz); RF.add(Bm); vbox(Bm, -0.18, 0.18, HW - 0.55, HW, -(RWm - RIN), -0.5, 0x9aa0a8); }
  // 得点板（北の屋根の上・南向き）
  for (const x of [-4, 4]) vbox(RF, x - 0.3, x + 0.3, HW + 0.45, HW + 2.2, -33.1, -32.5, 0x55595f);
  vbox(RF, -6.3, 6.3, HW + 2.0, HW + 5.6, -33.2, -32.5, 0x2a2d33);
  wallSign(RF, 'みんなの競技場', 11.8, 3.0, { bg: '#121418', fg: '#ffc83a', edge: '#3c4048', frame: 0x2a2d33 }, 0, HW + 3.8, -32.5);
  // 照明の塔（屋根の上の 4 すみ。芝のほうへ傾ける）
  const tower = (tx, y0, tz, H) => {
    const T = new THREE.Group(); T.position.set(tx, y0, tz); T.rotation.y = Math.atan2(-tx, -tz); GS.add(T);
    vbox(T, -0.9, 0.9, 0, 0.7, -0.9, 0.9, CONC);
    for (const [lx, lz] of [[-0.4, -0.4], [0.4, -0.4], [-0.4, 0.4], [0.4, 0.4]]) vbox(T, lx - 0.08, lx + 0.08, 0.7, H, lz - 0.08, lz + 0.08, STEEL);
    for (let y = 2; y < H - 0.4; y += 1.6) { vbox(T, -0.45, 0.45, y, y + 0.08, -0.44, -0.36, STEEL); vbox(T, -0.45, 0.45, y, y + 0.08, 0.36, 0.44, STEEL); vbox(T, -0.44, -0.36, y, y + 0.08, -0.45, 0.45, STEEL); vbox(T, 0.36, 0.44, y, y + 0.08, -0.45, 0.45, STEEL); }
    vbox(T, -2.3, 2.3, H - 0.3, H - 0.15, -0.5, 1.1, 0x6e747c);
    for (const x of [-2.3, 2.3]) vbox(T, x - 0.04, x + 0.04, H - 0.15, H + 0.5, 1.0, 1.08, STEEL);
    const head = new THREE.Group(); head.position.set(0, H + 1.3, 0.3); head.rotation.x = 0.36; T.add(head);
    vbox(head, -2.2, 2.2, -1.2, 1.2, -0.25, 0.15, 0x3a3f46);
    const lampM = new THREE.MeshLambertMaterial({ color: 0xfff6d8, emissive: 0xfff0b8, emissiveIntensity: 0.7 });
    for (let i = 0; i < 4; i++) for (let j = 0; j < 3; j++) { const m = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.55, 0.22), lampM); m.position.set(-1.6 + i * 1.07, -0.75 + j * 0.75, 0.24); head.add(m); vbox(head, -1.6 + i * 1.07 - 0.46, -1.6 + i * 1.07 + 0.46, -0.75 + j * 0.75 + 0.3, -0.75 + j * 0.75 + 0.38, 0.12, 0.5, 0x2a2e34); }
  };
  for (const k of [8, 24, 40, 56]) { const o = ovalAt(LS, RWm, (LS + k * dw) / totW), r = 33.2; tower(o.cx + r * o.nx, HW + 0.45, r * o.nz, 11); }

  // 外階段（北のゲートの両側。外壁にそって上の段のアーチの入口まで）
  const STR = new THREE.Group(); GS.add(STR);
  {
    const zW = -(RWm + 1.15), zO = zW - 2.2, NS = 20, X0 = 3.0, RUN = 0.45, RISE = 0.3, LAND = 3.0, TOPY = NS * RISE;
    for (const sd of [1, -1]) {
      for (let i = 0; i < NS; i++) { const xa = sd * (X0 + i * RUN), xb = sd * (X0 + (i + 1) * RUN); vbox(STR, Math.min(xa, xb), Math.max(xa, xb), 0, (i + 1) * RISE, zO, zW, i % 2 ? CONC : 0xd2cdc2); }
      const xl0 = sd * (X0 + NS * RUN), xl1 = sd * (X0 + NS * RUN + LAND);
      vbox(STR, Math.min(xl0, xl1), Math.max(xl0, xl1), 0, TOPY, zO, zW, CONC);
      vbox(STR, Math.min(xl0, xl1) - 0.05, Math.max(xl0, xl1) + 0.05, TOPY - 0.25, TOPY, zO - 0.08, zW, 0xe2ded6); // 踊り場のふち
      // 手すり（外側）：柱と斜めの棒、踊り場は横の棒
      const railY = (x) => 1.0 + RISE + (x - X0) * (RISE / RUN);
      for (const i of [0, 4, 8, 12, 16, 19]) { const x = X0 + i * RUN + RUN / 2; vbox(STR, sd * x - 0.05, sd * x + 0.05, (i + 1) * RISE, railY(x), zO + 0.06, zO + 0.16, STEEL); }
      const L0 = Math.hypot(NS * RUN, NS * RISE), rl = vbox(STR, -L0 / 2, L0 / 2, -0.05, 0.05, zO + 0.05, zO + 0.17, STEEL);
      rl.position.set(sd * (X0 + NS * RUN / 2), (railY(X0) + railY(X0 + NS * RUN)) / 2, zO + 0.11); rl.rotation.z = sd * Math.atan2(RISE, RUN);
      for (const x of [X0 + NS * RUN + 1.5, X0 + NS * RUN + LAND - 0.1]) vbox(STR, sd * x - 0.05, sd * x + 0.05, TOPY, TOPY + 1.0, zO + 0.06, zO + 0.16, STEEL);
      vbox(STR, Math.min(xl0, xl1), Math.max(xl0, xl1), TOPY + 0.95, TOPY + 1.05, zO + 0.05, zO + 0.17, STEEL);
      vbox(STR, sd * (X0 + NS * RUN + LAND) - 0.05, sd * (X0 + NS * RUN + LAND) + 0.05, TOPY, TOPY + 1.05, zO + 0.06, zW, STEEL);
      vbox(STR, sd * (X0 + NS * RUN + LAND) - 0.05, sd * (X0 + NS * RUN + LAND) + 0.05, TOPY + 0.95, TOPY + 1.05, zO + 0.06, zW, STEEL);
      SRo(Math.min(sd * X0, sd * (X0 + NS * RUN + LAND)), Math.max(sd * X0, sd * (X0 + NS * RUN + LAND)), zO - 0.1, zW, 'stairs');
    }
  }
  // 北のゲート（正面）の上の看板
  { const gs = new THREE.Group(); gs.position.set(0, 0, -(RWm + 0.97)); gs.rotation.y = PI; GS.add(gs); wallSign(gs, 'みんなの競技場', 8.6, 1.9, { bg: '#1d3f8a', fg: '#ffffff', edge: '#f2c81e', frame: 0x1d3f8a }, 0, 8.85, 0); }

  // テニスコート 2 面（競技場の外・北東。柵で囲う。南のまん中と西に入口）
  {
    const TX = 24, TZ = -49, T = new THREE.Group(); T.position.set(TX, 0, TZ); GS.add(T);
    const FX = 17, FZ = 5;
    vbox(T, -FX, FX, 0, TOP, -FZ, FZ, 0x4f8c5e).castShadow = false;
    C.addPad({ h: TOP, x0: C.x + TX - FX, x1: C.x + TX + FX, z0: C.z + TZ - FZ, z1: C.z + TZ + FZ });
    for (const cx of [-8.5, 8.5]) {
      vbox(T, cx - 6.9, cx + 6.9, TOP, TOP + 0.012, -3.4, 3.4, 0x3b6fb6).castShadow = false;
      const Y0 = TOP + 0.012, Y1 = Y0 + 0.016, w = 0.07, Lt = (x0, x1, z0, z1) => lineBox(T, x0, x1, z0, z1, Y0, Y1);
      for (const s of [-1, 1]) { Lt(cx + s * 6.5 - w, cx + s * 6.5 + w, -3 - w, 3 + w); Lt(cx - 6.5, cx + 6.5, s * 3 - w, s * 3 + w); Lt(cx - 6.5, cx + 6.5, s * 2.3 - w, s * 2.3 + w); Lt(cx + s * 3.6 - w, cx + s * 3.6 + w, -2.3, 2.3); Lt(cx + s * 6.5, cx + s * 6.2, -w, w); }
      Lt(cx - 3.6, cx + 3.6, -w, w);
      for (const z of [-3.5, 3.5]) { cyl(T, 0.1, 1.25, 0x2f5d3a, cx, TOP, z); cyl(T, 0.13, 0.06, 0x2f5d3a, cx, TOP + 1.25, z); }
      netPlane(T, 7.0, 0.85, 0.14, '#1d2226', cx, Y1 + 0.03 + 0.425, 0, Math.PI / 2);
      vbox(T, cx - 0.04, cx + 0.04, Y1 + 0.88, Y1 + 1.0, -3.45, 3.45, 0xffffff);
      vbox(T, cx - 0.03, cx + 0.03, Y1 + 0.03, Y1 + 0.9, -0.05, 0.05, 0xffffff);
      SRo(TX + cx - 0.18, TX + cx + 0.18, TZ - 3.65, TZ + 3.65, 'net');
      const U = new THREE.Group(); U.position.set(cx + 0.9, TOP, -4.25); T.add(U);
      for (const [lx, lz] of [[-0.32, -0.3], [0.32, -0.3], [-0.32, 0.3], [0.32, 0.3]]) vbox(U, lx - 0.05, lx + 0.05, 0, 1.9, lz - 0.05, lz + 0.05, 0xd9d9d4);
      for (const y of [0.5, 1.0, 1.5]) vbox(U, -0.36, 0.36, y, y + 0.06, -0.33, -0.27, 0xd9d9d4);
      vbox(U, -0.42, 0.42, 1.9, 2.0, -0.38, 0.38, 0x2f5d3a); vbox(U, -0.42, 0.42, 2.0, 2.7, -0.42, -0.34, 0x2f5d3a);
      for (const sx of [-1, 1]) vbox(U, sx * 0.38 - 0.04, sx * 0.38 + 0.04, 2.0, 2.35, -0.38, 0.3, 0xd9d9d4);
      vbox(U, -0.4, 0.4, 1.2, 1.26, 0.3, 0.55, 0xd9d9d4);
      C.solidOf(U, 'chair');
    }
    const FC = 0x2e4a36, FH = 3.0;
    const fence = (ax, az, bx, bz) => {
      const len = Math.hypot(bx - ax, bz - az), n = Math.max(1, Math.ceil(len / 2.5)), ry = Math.atan2(bz - az, bx - ax);
      for (let k = 0; k <= n; k++) { const px = lerp(ax, bx, k / n), pz = lerp(az, bz, k / n); vbox(T, px - 0.08, px + 0.08, TOP, FH, pz - 0.08, pz + 0.08, FC); }
      for (const y of [0.25, 1.1, FH - 0.08]) { const m = vbox(T, -len / 2, len / 2, y, y + 0.08, -0.035, 0.035, FC); m.position.x = (ax + bx) / 2; m.position.z = (az + bz) / 2; m.rotation.y = -ry; }
      netPlane(T, len, FH - 0.35, 0.3, '#2e5a3e', (ax + bx) / 2, (0.3 + FH) / 2, (az + bz) / 2, -ry);
      SRo(TX + Math.min(ax, bx) - 0.12, TX + Math.max(ax, bx) + 0.12, TZ + Math.min(az, bz) - 0.12, TZ + Math.max(az, bz) + 0.12, 'fence');
    };
    fence(-FX, FZ, -1.6, FZ); fence(1.6, FZ, FX, FZ); fence(-FX, -FZ, FX, -FZ); fence(FX, -FZ, FX, FZ);
    fence(-FX, -FZ, -FX, -1.5); fence(-FX, 1.5, -FX, FZ);
  }

  // ラインを切りかえる看板（北のゲートの外・西寄り。押すとサッカー ⇄ ラグビー）
  const board = makeSign('ライン：サッカー', { w: 6.4, h: 1.4, postH: 1.3, bg: '#ffffff', fg: '#1d4f9a', edge: '#2a5cc8' });
  board.position.set(-7.5, 0, -(RW1 + 5.6)); board.rotation.y = PI; GS.add(board); C.solidOf(board, 'sign'); board.userData.keep = true;
  soccer.userData.keep = rugby.userData.keep = true;
  setField('soccer');
  mergeStatic(GS);
  const dims = { SF, Ls, R0, R1, LW, TOP, LS, RT, RF0, RF1, RS0, RS1, RD, RH, NR, RW0, RW1, HW, GH, GA, AISLE_X, AISLE_A, gates: gatePos };
  return { group: GS, board, setField, get field() { return field; }, dims };
}

// ---------- 病院（白い 6 階建ての本館＋西の病棟 5 階で L 字。正面入口と救急入口を分ける。屋上にヘリポート・前に駐車場） ----------
//   正面は +z。本館の正面のまん中に塔（自動ドア・「病院」の札・ガラスの吹き抜け・赤十字）と車寄せ。病棟は前へ張り出し、その正面が救急入口（救急車）。
//   C：{ root, x, z, solidRect, solidOf, addPad }。床（アスファルト）は呼ぶ側で道として敷く
function makeHospital(C) {
  const G = new THREE.Group(); G.position.set(C.x, 0, C.z); C.root.add(G);
  const SR = (x0, x1, z0, z1, kind) => C.solidRect(C.x + x0, C.x + x1, C.z + z0, C.z + z1, kind);
  const PI = Math.PI;
  const body = new THREE.Group(); G.add(body);
  const FH = 4, NF = 6, NW = 5;
  const MX0 = -13, MX1 = 13, MZ0 = -6, MZ1 = 6, F = MZ1;      // 本館
  const WX0 = -25, WX1 = -12.5, WZ0 = -6, WZ1 = 16;           // 病棟（西。前へ張り出す）
  const H = 0.5 + FH * NF, HWg = 0.5 + FH * NW;
  const WHITE = 0xf4f3ee, BAND = 0xd9dbd8, TRIM = 0xbfc4c9, GLASS = 0x8fc4dc, FR = 0xcfd5da, RED = 0xd3262e, STONE = 0xa9a49a, RAIL = 0xdfe2e5;
  // 建物の箱：土台・壁・階の帯・上のふち・四すみの柱・屋上の低い壁。返す：屋上の高さ
  const block = (x0, x1, z0, z1, nf) => {
    const h = 0.5 + FH * nf;
    vbox(body, x0 - 0.3, x1 + 0.3, 0, 0.5, z0 - 0.3, z1 + 0.3, STONE);
    vbox(body, x0, x1, 0.5, h, z0, z1, WHITE);
    for (let f = 1; f < nf; f++) vbox(body, x0 - 0.15, x1 + 0.15, 0.5 + f * FH - 0.15, 0.5 + f * FH + 0.15, z0 - 0.15, z1 + 0.15, BAND);
    vbox(body, x0 - 0.3, x1 + 0.3, h, h + 0.45, z0 - 0.3, z1 + 0.3, BAND);
    for (const x of [x0, x1]) for (const z of [z0, z1]) vbox(body, x - 0.35, x + 0.35, 0.5, h, z - 0.35, z + 0.35, BAND);
    const ry = h + 0.45, a0 = x0 - 0.3, a1 = x1 + 0.3, b0 = z0 - 0.3, b1 = z1 + 0.3, PT = 0.3, PH = 0.7;
    vbox(body, a0, a1, ry, ry + PH, b1 - PT, b1, WHITE); vbox(body, a0, a1, ry, ry + PH, b0, b0 + PT, WHITE);
    vbox(body, a0, a0 + PT, ry, ry + PH, b0, b1, WHITE); vbox(body, a1 - PT, a1, ry, ry + PH, b0, b1, WHITE);
    return ry;
  };
  const RY = block(MX0, MX1, MZ0, MZ1, NF), RYw = block(WX0, WX1, WZ0, WZ1, NW);
  // 手すり（屋上の低い壁の上）
  const rail = (ry, ax, az, bx, bz) => { const len = Math.hypot(bx - ax, bz - az), n = Math.max(1, Math.round(len / 1.6)); for (let k = 0; k <= n; k++) { const px = lerp(ax, bx, k / n), pz = lerp(az, bz, k / n); vbox(body, px - 0.05, px + 0.05, ry + 0.7, ry + 1.55, pz - 0.05, pz + 0.05, RAIL); } vbox(body, Math.min(ax, bx) - 0.05, Math.max(ax, bx) + 0.05, ry + 1.5, ry + 1.6, Math.min(az, bz) - 0.05, Math.max(az, bz) + 0.05, RAIL); };
  // 窓（ガラス・枠・まん中の桟・窓台。ry で向き）
  const win = (x, y, z, ry, w, h, sill = true, louver = false) => {
    const g = new THREE.Group(); g.position.set(x, y, z); g.rotation.y = ry; body.add(g);
    vbox(g, -w / 2, w / 2, -h / 2, h / 2, 0, 0.05, GLASS);
    vbox(g, -w / 2 - 0.14, w / 2 + 0.14, h / 2, h / 2 + 0.15, 0, 0.2, FR);
    vbox(g, -w / 2 - 0.14, -w / 2, -h / 2, h / 2, 0, 0.2, FR); vbox(g, w / 2, w / 2 + 0.14, -h / 2, h / 2, 0, 0.2, FR);
    vbox(g, -0.04, 0.04, -h / 2, h / 2, 0, 0.12, FR);
    if (sill) vbox(g, -w / 2 - 0.25, w / 2 + 0.25, -h / 2 - 0.15, -h / 2, 0, 0.38, TRIM); else vbox(g, -w / 2 - 0.14, w / 2 + 0.14, -h / 2 - 0.15, -h / 2, 0, 0.2, FR);
    if (louver) vbox(g, -w / 2 - 0.3, w / 2 + 0.3, h / 2 + 0.15, h / 2 + 0.27, 0, 0.75, TRIM);
  };
  for (let f = 0; f < NF; f++) {
    const y = 0.5 + f * FH + 2.1;
    for (const x of [-11.5, -9.5, -7.5, -5.5, 5.5, 7.5, 9.5, 11.5]) win(x, y, MZ1, 0, 1.4, 1.7, true, f < NF - 1);
    for (let k = 0; k < 11; k++) win(-11.5 + k * 2.3, y, MZ0, PI, 1.4, 1.7, false);
    for (const z of [-3.6, -1.2, 1.2, 3.6]) win(MX1, y, z, PI / 2, 1.5, 1.7, true, false);
    if (f === NF - 1) for (const z of [-3.6, -1.2, 1.2, 3.6]) win(MX0, y, z, -PI / 2, 1.5, 1.7, true, false); // 病棟より上の階だけ
  }
  for (let f = 0; f < NW; f++) {
    const y = 0.5 + f * FH + 2.1;
    for (let k = 0; k < 8; k++) win(WX0, y, -3.8 + k * 2.4, -PI / 2, 1.4, 1.7, true, false);
    for (const z of [8.6, 11.0, 13.4]) win(WX1, y, z, PI / 2, 1.4, 1.7, true, f < NW - 1);
    for (const x of [-23.2, -20.8, -18.4, -16.0]) win(x, y, WZ0, PI, 1.4, 1.7, false);
    if (f > 0) for (const x of [-23.0, -14.5]) win(x, y, WZ1, 0, 1.4, 1.7, true, false);
  }
  // ベランダ（本館の正面・3 階と 5 階。床の板・柱・手すり）
  for (const f of [2, 4]) for (const sx of [-1, 1]) {
    const x0 = sx > 0 ? 4.6 : -12.3, x1 = sx > 0 ? 12.3 : -4.6, yb = 0.5 + f * FH - 0.12;
    vbox(body, x0, x1, yb, yb + 0.24, F + 0.15, F + 1.3, BAND);
    for (let x = x0 + 0.1; x <= x1 - 0.05; x += 0.42) vbox(body, x - 0.03, x + 0.03, yb + 0.24, yb + 1.15, F + 1.17, F + 1.23, RAIL);
    vbox(body, x0, x1, yb + 1.12, yb + 1.22, F + 1.12, F + 1.28, RAIL);
    for (const x of [x0, x1]) { vbox(body, x - 0.05, x + 0.05, yb + 0.24, yb + 1.15, F + 0.2, F + 1.25, RAIL); vbox(body, x - 0.05, x + 0.05, yb + 1.12, yb + 1.22, F + 0.15, F + 1.28, RAIL); }
  }
  // 自動ドア：くぼんだ入口（厚い枠）・ガラス 2 枚（まん中で分かれる）・センサー・上のひさし
  const autoDoor = (cx, zf) => {
    const DY0 = 0.25, DY1 = 3.4;
    vbox(body, cx - 1.95, cx + 1.95, DY0, DY1, zf, zf + 0.02, 0x3a434c);
    for (const s of [-1, 1]) { vbox(body, cx + Math.min(s * 0.03, s * 1.86), cx + Math.max(s * 0.03, s * 1.86), DY0 + 0.06, DY1 - 0.06, zf + 0.02, zf + 0.08, 0xa9d9ec); vbox(body, cx + Math.min(s * 0.03, s * 0.13), cx + Math.max(s * 0.03, s * 0.13), DY0, DY1, zf + 0.02, zf + 0.12, 0x9aa3ab); vbox(body, cx + Math.min(s * 1.86, s * 1.95), cx + Math.max(s * 1.86, s * 1.95), DY0, DY1, zf + 0.02, zf + 0.12, 0x9aa3ab); }
    vbox(body, cx - 1.95, cx + 1.95, DY1 - 0.12, DY1, zf + 0.02, zf + 0.12, 0x9aa3ab); vbox(body, cx - 1.95, cx + 1.95, DY0, DY0 + 0.1, zf + 0.02, zf + 0.12, 0x9aa3ab);
    for (const s of [-1, 1]) vbox(body, cx + Math.min(s * 1.95, s * 2.5), cx + Math.max(s * 1.95, s * 2.5), DY0, DY1 + 0.45, zf, zf + 0.55, TRIM);
    vbox(body, cx - 2.5, cx + 2.5, DY1, DY1 + 0.45, zf, zf + 0.55, TRIM);
    vbox(body, cx - 0.3, cx + 0.3, DY1 - 0.32, DY1 - 0.14, zf + 0.02, zf + 0.2, 0x40464e);
  };
  // 正面のまん中（出っぱった塔）：自動ドア・「病院」の札・ガラスの吹き抜け・赤十字
  const BX = 3.6, BF = F + 1.2, BH = H + 1.6;
  vbox(body, -BX, BX, 0, BH, F - 0.5, BF, 0xfafaf7);
  vbox(body, -BX - 0.3, BX + 0.3, BH, BH + 0.32, F - 0.8, BF + 0.3, BAND);
  for (const sx of [-1, 1]) vbox(body, sx * BX - 0.3, sx * BX + 0.3, 0, BH, BF - 0.5, BF + 0.15, BAND);
  autoDoor(0, BF);
  wallSign(body, '病院', 4.8, 1.45, { bg: '#ffffff', fg: '#c8202a', edge: '#c8202a', frame: TRIM }, 0, 5.75, BF);
  { // ガラスの吹き抜け（2〜4 階の高さ。枠と横の桟）
    const y0 = 7.4, y1 = 17.6, gx = 2.2;
    vbox(body, -gx, gx, y0, y1, BF, BF + 0.05, 0x9fcfe4);
    for (const x of [-gx - 0.08, 0, gx + 0.08]) vbox(body, x - 0.1, x + 0.1, y0 - 0.1, y1 + 0.1, BF, BF + 0.18, FR);
    for (const y of [y0 - 0.05, 8.5 + 0.1, 12.5 + 0.1, 16.5 + 0.1, y1 + 0.05]) vbox(body, -gx - 0.18, gx + 0.18, y - 0.1, y + 0.1, BF, BF + 0.18, FR);
  }
  const CY = H - 3.2;
  vbox(body, -1.75, 1.75, CY - 1.75, CY + 1.75, BF, BF + 0.2, 0xffffff);
  vbox(body, -0.45, 0.45, CY - 1.35, CY + 1.35, BF + 0.2, BF + 0.42, RED);
  vbox(body, -1.35, 1.35, CY - 0.45, CY + 0.45, BF + 0.2, BF + 0.42, RED);
  // 屋上の手すり（本館・病棟）
  { const ri = 0.15; rail(RY, MX0 - ri, MZ1 + ri, -BX - 0.4, MZ1 + ri); rail(RY, BX + 0.4, MZ1 + ri, MX1 + ri, MZ1 + ri); rail(RY, MX0 - ri, MZ0 - ri, MX1 + ri, MZ0 - ri); rail(RY, MX0 - ri, MZ0 - ri, MX0 - ri, MZ1 + ri); rail(RY, MX1 + ri, MZ0 - ri, MX1 + ri, MZ1 + ri);
    rail(RYw, WX0 - ri, WZ0 - ri, WX0 - ri, WZ1 + ri); rail(RYw, WX0 - ri, WZ1 + ri, WX1 + ri, WZ1 + ri); rail(RYw, WX0 - ri, WZ0 - ri, MX0 - 0.5, WZ0 - ri); rail(RYw, WX1 + ri, MZ1 + 0.6, WX1 + ri, WZ1 + ri); }
  // 本館の屋上（西）：室外機・階段の小屋・水のタンク
  for (let k = 0; k < 4; k++) { const x = -11.5 + k * 1.75, z = -3.4; vbox(body, x - 0.75, x + 0.75, RY, RY + 0.12, z - 0.55, z + 0.55, 0x9aa0a6); vbox(body, x - 0.7, x + 0.7, RY + 0.12, RY + 1.15, z - 0.45, z + 0.45, 0xe6e8ea);
    const fan = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.34, 0.08, 16), mat(0x5a6068)); fan.rotation.x = PI / 2; fan.position.set(x - 0.1, RY + 0.64, z + 0.48); fan.castShadow = true; body.add(fan);
    vbox(body, x - 0.42, x + 0.22, RY + 0.62, RY + 0.66, z + 0.5, z + 0.55, 0x3a3f46); }
  vbox(body, -4.4, -1.2, RY, RY + 2.9, -4.6, -1.4, 0xeceae4); vbox(body, -4.6, -1.0, RY + 2.9, RY + 3.15, -4.8, -1.2, BAND);
  vbox(body, -3.4, -2.2, RY, RY + 2.2, -1.4, -1.34, 0x7d8790); vbox(body, -3.5, -2.1, RY + 2.2, RY + 2.32, -1.4, -1.2, TRIM);
  for (const [lx, lz] of [[-0.7, -0.7], [0.7, -0.7], [-0.7, 0.7], [0.7, 0.7]]) vbox(body, -9.5 + lx - 0.08, -9.5 + lx + 0.08, RY, RY + 0.9, 2.6 + lz - 0.08, 2.6 + lz + 0.08, 0x8a9099);
  cyl(body, 1.0, 1.7, 0xdfe6ec, -9.5, RY + 0.9, 2.6, 18); cyl(body, 1.05, 0.1, 0xb9c2ca, -9.5, RY + 2.6, 2.6, 18);
  // ヘリポート（本館の屋上の東。脚の上の台・黄色の輪・白い H・ふちの灯り・吹き流し・上がる段）
  {
    const HX = 6.6, HR = 5.2, HY = RY + 1.0;
    for (let k = 0; k < 8; k++) { const a = (k + 0.5) * PI / 4, x = HX + Math.cos(a) * (HR - 0.9), z = Math.sin(a) * (HR - 0.9); vbox(body, x - 0.14, x + 0.14, RY, HY, z - 0.14, z + 0.14, 0x8a9099); }
    cyl(body, HR, 0.3, 0x5b6066, HX, HY, 0, 40);
    const annulus = (r0, r1, y, h, hex) => { const s = new THREE.Shape(); s.absarc(0, 0, r1, 0, PI * 2, false); const hl = new THREE.Path(); hl.absarc(0, 0, r0, 0, PI * 2, true); s.holes.push(hl);
      const g = new THREE.ExtrudeGeometry(s, { depth: h, bevelEnabled: false, curveSegments: 40 }); g.rotateX(-PI / 2); const m = new THREE.Mesh(g, mat(hex)); m.position.set(HX, y, 0); m.castShadow = m.receiveShadow = true; body.add(m); };
    annulus(HR - 0.12, HR + 0.1, HY + 0.22, 0.16, 0xd8dadc); // 台のふち（少し高い）
    annulus(3.55, 4.0, HY + 0.3, 0.03, 0xf2c81e);             // 黄色の輪
    for (const sx of [-1, 1]) vbox(body, HX + sx * 1.0 - 0.25, HX + sx * 1.0 + 0.25, HY + 0.32, HY + 0.35, -1.6, 1.6, 0xffffff);
    vbox(body, HX - 1.0, HX + 1.0, HY + 0.32, HY + 0.35, -0.22, 0.22, 0xffffff);
    const lampG = new THREE.MeshLambertMaterial({ color: 0x9cff9c, emissive: 0x3cd03c, emissiveIntensity: 0.6 });
    for (let k = 0; k < 12; k++) { const a = k * PI / 6, m = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.16, 0.22), lampG); m.position.set(HX + Math.cos(a) * (HR - 0.3), HY + 0.38, Math.sin(a) * (HR - 0.3)); body.add(m); }
    for (let k = 0; k < 3; k++) vbox(body, HX - HR - 1.05 + k * 0.35, HX - HR - 0.7 + k * 0.35, RY, RY + 0.33 * (k + 1), -0.7, 0.7, 0x8a9099); // 上がる段
    vbox(body, 12.2, 12.32, RY, RY + 3.4, 4.9, 5.02, 0x8a9099); // 吹き流しの柱
    const sock = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.12, 1.4, 12, 1, true), new THREE.MeshLambertMaterial({ color: 0xff7a2a, side: THREE.DoubleSide }));
    sock.rotation.z = PI / 2 - 0.25; sock.position.set(12.26 - 0.72, RY + 3.15, 4.96); sock.castShadow = true; body.add(sock);
  }
  // 病棟の屋上：室外機 3 つ
  for (let k = 0; k < 3; k++) { const x = -23 + k * 2.2, z = 9.5; vbox(body, x - 0.75, x + 0.75, RYw, RYw + 0.12, z - 0.55, z + 0.55, 0x9aa0a6); vbox(body, x - 0.7, x + 0.7, RYw + 0.12, RYw + 1.15, z - 0.45, z + 0.45, 0xe6e8ea); }
  // 当たり：本館・病棟・塔
  SR(MX0 - 0.35, MX1 + 0.35, MZ0 - 0.35, MZ1 + 0.35, 'hospital'); SR(WX0 - 0.35, WX1 + 0.35, WZ0 - 0.35, WZ1 + 0.35, 'hospital'); SR(-BX - 0.3, BX + 0.3, F, BF + 0.6, 'hospital');
  // 車寄せのひさし：建物から前へ張り出した屋根（赤い帯）と、前の丸い柱 2 本
  const canopy = (x0, x1, z0, z1, zb, y0, y1, posts) => {
    const can = new THREE.Group(); G.add(can);
    vbox(can, x0, x1, y0, y1, zb, z1, WHITE);
    vbox(can, x0 - 0.12, x1 + 0.12, y0 - 0.15, y1 + 0.12, z1 - 0.05, z1 + 0.18, BAND);
    for (const x of [x0, x1]) vbox(can, x - 0.06, x + 0.06, y0 - 0.15, y1 + 0.12, z0, z1 + 0.18, BAND);
    vbox(can, x0 - 0.13, x1 + 0.13, y0 + 0.05, y0 + 0.25, z1 + 0.18, z1 + 0.21, RED);
    for (const x of [x0 - 0.15, x1 + 0.12]) vbox(can, x, x + 0.03, y0 + 0.05, y0 + 0.25, z0 + 0.3, z1 + 0.21, RED);
    const lm = new THREE.MeshLambertMaterial({ color: 0xfffbe8, emissive: 0xfff2c0, emissiveIntensity: 0.6 });
    for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++) { const m = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.28, 0.06, 16), lm); m.position.set(lerp(x0, x1, 0.3 + i * 0.4), y0 - 0.03, lerp(zb, z1, 0.3 + j * 0.4)); can.add(m); }
    for (const px of posts) { const pz = z1 - 0.55; cyl(can, 0.3, y0 - 0.08, 0xeeeeea, px, 0.08, pz, 16); cyl(can, 0.42, 0.25, BAND, px, 0.08, pz, 16); SR(px - 0.45, px + 0.45, pz - 0.45, pz + 0.45, 'pillar'); }
    return can;
  };
  const CX = 5.2, CZ1 = F + 7.7;
  { const can = canopy(-CX, CX, F, CZ1, BF, 4.2, 4.6, [-CX + 0.55, CX - 0.55]); for (const sx of [-1, 1]) vbox(can, sx * CX, sx * BX, 4.2, 4.6, F, BF, WHITE); }
  // 救急入口（病棟の正面）：自動ドア・ひさし・「救急」の札・赤十字の板
  const EX = (WX0 + WX1) / 2, EZ1 = WZ1 + 7;
  autoDoor(EX, WZ1);
  canopy(EX - 4.3, EX + 4.3, WZ1, EZ1, WZ1, 4.0, 4.4, [EX - 3.75, EX + 3.75]);
  wallSign(G, '救急', 3.6, 1.0, { bg: '#c8202a', fg: '#ffffff', edge: '#ffffff', frame: RED }, EX, 5.0, EZ1 + 0.05);
  vbox(body, EX - 1.4, EX + 1.4, 10.6, 13.4, WZ1, WZ1 + 0.2, 0xffffff);
  vbox(body, EX - 0.36, EX + 0.36, 10.92, 13.08, WZ1 + 0.2, WZ1 + 0.4, RED); vbox(body, EX - 1.08, EX + 1.08, 11.64, 12.36, WZ1 + 0.2, WZ1 + 0.4, RED);
  // 入口前の歩道（一段高い）と、植えこみ 2 つ
  vbox(G, -7.6, 7.6, 0.08, 0.25, F + 0.3, F + 2.2, 0xd6d3cc);
  vbox(G, -7.6, 7.6, 0.08, 0.27, F + 2.05, F + 2.25, 0xb9b5ab);
  C.addPad({ h: 0.25, x0: C.x - 7.6, x1: C.x + 7.6, z0: C.z + F, z1: C.z + F + 2.25 });
  for (const sx of [-1, 1]) {
    const P = new THREE.Group(); P.position.set(sx * 5.9, 0.25, F + 1.35); G.add(P);
    vbox(P, -0.85, 0.85, 0, 0.75, -0.42, 0.42, 0xa0623c); vbox(P, -0.92, 0.92, 0.7, 0.82, -0.48, 0.48, 0x8a5232);
    for (let k = 0; k < 3; k++) { const b = new THREE.Mesh(new THREE.SphereGeometry(0.42, 10, 8), mat(k === 1 ? 0x4f9a3a : 0x5fae45)); b.position.set(-0.5 + k * 0.5, 1.02, 0); b.scale.set(1, 0.85, 0.9); b.castShadow = b.receiveShadow = true; P.add(b); }
    const fl = new THREE.Mesh(new THREE.SphereGeometry(0.12, 8, 6), mat(0xe8506a)); fl.position.set(0.25, 1.32, 0.18); P.add(fl);
    C.solidOf(P, 'planter');
  }
  // 白線：救急車の止めるわく・正面の横断歩道・駐車場のわく
  const Y0 = 0.08, Y1 = 0.095;
  lineBox(G, EX - 1.95, EX + 1.95, WZ1 + 0.3, WZ1 + 0.42, Y0, Y1); lineBox(G, EX - 1.95, EX + 1.95, WZ1 + 7.6, WZ1 + 7.72, Y0, Y1);
  for (const s of [-1, 1]) lineBox(G, EX + s * 1.95 - 0.06, EX + s * 1.95 + 0.06, WZ1 + 0.3, WZ1 + 7.72, Y0, Y1);
  for (let k = 0; k < 4; k++) lineBox(G, 4.6 + k * 0.62, 4.9 + k * 0.62, F + 2.4, F + 4.4, Y0, Y1);
  const PZ0 = 26.2, PZ1 = 32.0, PX0 = -9, PW = 2.75, NPK = 8;
  for (let k = 0; k <= NPK; k++) lineBox(G, PX0 + k * PW - 0.06, PX0 + k * PW + 0.06, PZ0, PZ1, Y0, Y1);
  lineBox(G, PX0 - 0.06, PX0 + NPK * PW + 0.06, PZ1 - 0.12, PZ1, Y0, Y1);
  // 救急車（救急入口の前に、うしろを扉に向けて止める・南向き）
  const amb = (x, z, yaw) => {
    const A = new THREE.Group(); A.position.set(x, 0.08, z); A.rotation.y = yaw; G.add(A);
    const AW = 1.35, RW2 = 0x2b2f35;
    for (const wx of [-2.1, 2.1]) for (const s of [-1, 1]) { const wh = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.55, 0.42, 16), mat(0x222428)); wh.rotation.x = PI / 2; wh.position.set(wx, 0.55, s * (AW - 0.16)); wh.castShadow = true; A.add(wh); const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.26, 0.44, 12), mat(0xc8ccd0)); hub.rotation.x = PI / 2; hub.position.copy(wh.position); A.add(hub); }
    vbox(A, -3.35, 3.35, 0.42, 0.78, -AW + 0.05, AW - 0.05, RW2);
    vbox(A, -3.3, 1.0, 0.75, 3.1, -AW - 0.05, AW + 0.05, 0xf8f8f6);
    vbox(A, 1.0, 3.3, 0.75, 1.75, -AW, AW, 0xf8f8f6);
    vbox(A, 1.0, 2.45, 1.75, 2.7, -AW, AW, 0xf8f8f6);
    vbox(A, 2.45, 2.52, 1.8, 2.6, -AW + 0.15, AW - 0.15, 0x2e4a60);
    for (const s of [-1, 1]) { vbox(A, 1.2, 2.3, 1.9, 2.55, s * (AW - 0.02), s * (AW + 0.03), 0x2e4a60); vbox(A, -2.0, -0.2, 2.25, 2.75, s * (AW + 0.05) - 0.02, s * (AW + 0.05) + 0.02, 0x6f8ea4); }
    for (const s of [-1, 1]) vbox(A, -3.33, 3.33, 1.35, 1.62, s * (AW + 0.07) - 0.03, s * (AW + 0.07) + 0.03, RED);
    vbox(A, 3.3, 3.36, 1.35, 1.62, -AW, AW, RED); vbox(A, -3.36, -3.3, 1.35, 1.62, -AW, AW, RED);
    for (const s of [-1, 1]) { const z = s * (AW + 0.1); vbox(A, -1.55, -0.85, 1.85, 2.15, z - 0.02, z + 0.02, RED); vbox(A, -1.35, -1.05, 1.65, 2.35, z - 0.02, z + 0.02, RED); }
    vbox(A, 1.15, 2.25, 2.7, 2.95, -0.85, 0.85, RED).material = new THREE.MeshLambertMaterial({ color: 0xe23a3a, emissive: 0xc01818, emissiveIntensity: 0.5 });
    for (const s of [-1, 1]) vbox(A, -3.2, -2.9, 3.1, 3.3, s * 0.95 - 0.15, s * 0.95 + 0.15, RED);
    for (const s of [-1, 1]) vbox(A, 3.3, 3.38, 1.05, 1.3, s * 0.95 - 0.22, s * 0.95 + 0.22, 0xfff3b0);
    vbox(A, 3.3, 3.37, 0.85, 1.0, -0.6, 0.6, 0x55595f);
    vbox(A, -3.34, -3.3, 0.85, 3.0, -0.03, 0.03, 0x9aa0a6); for (const s of [-1, 1]) vbox(A, -3.36, -3.3, 2.1, 2.7, s * 0.6 - 0.35, s * 0.6 + 0.35, 0x2e4a60);
    for (const s of [-1, 1]) vbox(A, 2.0, 2.3, 2.05, 2.25, s * (AW + 0.04), s * (AW + 0.2), 0x55595f);
    C.solidOf(A, 'car');
  };
  amb(EX, WZ1 + 0.45 + 3.4, -PI / 2);
  // 駐車場の車（前を建物に向けて止める）
  const car = (x, z, yaw, col) => {
    const K2 = new THREE.Group(); K2.position.set(x, 0.08, z); K2.rotation.y = yaw; K2.scale.setScalar(1.25); G.add(K2);
    for (const wx of [-1.35, 1.35]) for (const s of [-1, 1]) { const wh = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.3, 16), mat(0x222428)); wh.rotation.x = PI / 2; wh.position.set(wx, 0.42, s * 0.8); wh.castShadow = true; K2.add(wh); const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.2, 0.32, 10), mat(0xc8ccd0)); hub.rotation.x = PI / 2; hub.position.copy(wh.position); K2.add(hub); }
    vbox(K2, -2.1, 2.1, 0.36, 1.05, -0.9, 0.9, col);
    vbox(K2, -1.25, 0.85, 1.05, 1.72, -0.8, 0.8, col);
    vbox(K2, 0.85, 0.88, 1.12, 1.62, -0.7, 0.7, 0x2e4a60); vbox(K2, -1.28, -1.25, 1.12, 1.62, -0.7, 0.7, 0x2e4a60);
    for (const s of [-1, 1]) { vbox(K2, -1.1, 0.7, 1.12, 1.62, s * 0.8 - 0.015, s * 0.8 + 0.015, 0x2e4a60); vbox(K2, -0.28, -0.16, 1.1, 1.66, s * 0.8 - 0.03, s * 0.8 + 0.03, col); }
    for (const s of [-1, 1]) { vbox(K2, 2.1, 2.13, 0.72, 0.9, s * 0.62 - 0.17, s * 0.62 + 0.17, 0xfff3b0); vbox(K2, -2.13, -2.1, 0.72, 0.9, s * 0.62 - 0.17, s * 0.62 + 0.17, 0xd02a2a); }
    vbox(K2, 2.1, 2.22, 0.36, 0.55, -0.88, 0.88, 0x3a3e44); vbox(K2, -2.22, -2.1, 0.36, 0.55, -0.88, 0.88, 0x3a3e44);
    C.solidOf(K2, 'car');
  };
  const CARS = [0xd8dce0, 0x2f5fb0, 0xc8402e, 0x2a2d33, 0xe8e0c8];
  [0, 1, 3, 5, 6].forEach((k, i) => car(PX0 + (k + 0.5) * PW, (PZ0 + PZ1) / 2 + 0.15, PI / 2, CARS[i]));
  const ps = makeSign('駐車場', { w: 3.8, h: 1.1, postH: 1.2, bg: '#1d4f9a', fg: '#ffffff', edge: '#ffffff' });
  ps.position.set(13.2, 0.08, 23.6); ps.rotation.y = PI / 2; G.add(ps); C.solidOf(ps, 'sign');
  mergeStatic(G);
  return { group: G };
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
function layoutA(HUT_FP, BAK_FP, LSH_FP, want = 20) {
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
  // 住む人が 20 人より多い時は、南の通り（手前）と東の通り（右）を先へのばして家を足す。
  //   足す順：南の通りの両側 → 東の通りの南側 → 東の通りの北側（パン屋の敷地の柵より先だけ）を、広場に近い区画から
  const more = []; // [通りの番号, side, k]
  {
    const eastNorthOk = (k) => d0 + k * PITCH - HUT_FP.hw > lots[0].x1 + 1.5;
    let extra = Math.max(0, want - 20);
    for (let k = 3; extra > 0 && k < 60; k++) for (const [ai, side] of [[0, 1], [0, -1], [1, 1], [1, -1]]) {
      if (!extra) break;
      if (ai === 1 && side === -1 && !eastNorthOk(k)) continue;
      more.push([ai, side, k]); extra--;
    }
  }
  const extraHuts = [];
  let zN = 0;
  ARMS.forEach(([ax, az, start, nL, nR], ai) => {
    const px = -az, pz = ax;
    const nLots = Math.max(nL, nR);
    const hutAt = (k, side) => { const d = start + k * PITCH; return { x: CX + ax * d + px * side * (HS + HUT_FP.hf), z: CZ + az * d + pz * side * (HS + HUT_FP.hf), rot: rotOf(-px * side, -pz * side), rx: ax === 0 ? CX : undefined, rz: az === 0 ? CZ : undefined }; };
    for (let k = 0; k < nLots; k++) for (const side of [1, -1]) {
      if (k >= (side === 1 ? nL : nR)) continue; // 東西の通りの空いた区画は店
      huts.push(hutAt(k, side));
    }
    const mine = more.filter((m) => m[0] === ai);
    for (const [, side, k] of mine) extraHuts.push({ order: more.findIndex((m) => m[0] === ai && m[1] === side && m[2] === k), h: hutAt(k, side) });
    const lastK = Math.max(nLots - 1, ...mine.map((m) => m[2]));
    // 店の側の いちばん先の街灯は、店の札の前に立たないよう、店の外側（通りの先の角）へ
    const shopSide = ax ? (nL < nLots ? 1 : nR < nLots ? -1 : 0) : 0;
    for (let k = 0; k + 1 < nLots; k++) for (const side of [1, -1]) { const d = shopSide && side === shopSide && k === nLots - 2 ? start + (nLots - 1) * PITCH + Math.max(BAK_FP.hw, LSH_FP.hw) + 1.2 : start + k * PITCH + PITCH / 2; deco.push({ t: 'lamp', x: CX + ax * d + px * side * (RW + 0.9), z: CZ + az * d + pz * side * (RW + 0.9) }); }
    // のばした所の街灯（家と家のあいだ。店の側の店のすぐ先はさっきの街灯があるので置かない）
    for (let k = nLots - 1; k < lastK; k++) for (const side of [1, -1]) { if (shopSide && side === shopSide && k === nLots - 1) continue; const d = start + k * PITCH + PITCH / 2; deco.push({ t: 'lamp', x: CX + ax * d + px * side * (RW + 0.9), z: CZ + az * d + pz * side * (RW + 0.9) }); }
    const end = start + lastK * PITCH + HUT_FP.hw + 3;
    const far = az < 0 ? end + 2.5 : end;
    if (az < 0) zN = CZ - far;
    if (ax) road(CX + ax * PH, CX + ax * far, CZ - RW, CZ + RW); else road(CX - RW, CX + RW, CZ + az * PH, CZ + az * far);
  });
  // 足した家は元の 20 軒のあと（住む順に、広場に近い区画から）
  for (const e of extraHuts.sort((a, b) => a.order - b.order)) huts.push(e.h);
  road(CX - PH, CX + PH, CZ - PH, CZ + PH, 'stone');
  for (const sx of [1, -1]) deco.push({ t: 'bed', x: CX + sx * (PH - 4), z: CZ + (PH - 2.2), rot: 0 });
  for (const [sx, sz] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) deco.push({ t: 'lamp', x: CX + sx * (PH - 0.8), z: CZ + sz * (PH - 0.8) });
  for (const h of huts) doorPath(h, RW);
  return { huts, plots, paths, deco, bak, lsh, lots, fc, lc, zN, PH, RW, HS, PITCH };
}

// 道の高さ（動画の単位）：地面 0 ＜ 家の前の小道 0.07 ＜ 土の通り 0.10 ＜ 石畳の目地 0.125 ＜ 石畳 0.16
const PATH_H = { door: 0.07, dirt: 0.10, stone: 0.16, asphalt: 0.08 }, STONE_BASE = 0.125; // asphalt：病院の車寄せ

// 家を押した時：1 人で住む家の中（js/homeinside.js。部屋は 1 つで、広さは家の外と同じ）。v は住む人（いなければ空き家）
export const HUT_LOOK = { kind: 'house', w: 6.6, d: 5.6, h: 4.8, wall: '#9b6b3d', roof: '#5e4026', roofType: 'gable', log: true, style: 'cabin' };
export async function openVillageHouse(v, config) {
  const { openHomeInside } = await import('../homeinside.js');
  const B = (config && config.buildings) || {};
  return openHomeInside({ v, look: (B.hut && B.hut.look) || HUT_LOOK });
}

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
  const hutCfg = B.hut ? cfg : { ...cfg, buildings: { ...B, hut: { name: '小屋', look: HUT_LOOK } } };
  const bakLook = (B.bakery && B.bakery.look) || { kind: 'house', w: 7.2, d: 6.5, h: 4.6, wall: '#f2d7a6', roof: '#a0522d', roofType: 'gable', chimney: true, awning: '#e0a030' };
  const lshLook = { kind: 'house', w: 7.2, d: 6.5, h: 4.6, wall: '#fff1a8', roof: '#5e9e48', roofType: 'gable', awning: '#f2c81e' };
  const fpOf = (g) => { g.updateMatrixWorld(true); const b = new THREE.Box3().setFromObject(g); return { hw: Math.max(-b.min.x, b.max.x), hb: -b.min.z, hf: b.max.z }; };
  const HUT_FP = fpOf(makeBuilding({ id: 'vprobe', type: 'hut', x: 0, z: 0, rot: 0, progress: 1, done: true }, hutCfg));
  const BAK_FP = fpOf(makeShopModel('bakery', bakLook)), LSH_FP = fpOf(makeShopModel('lemonshop', lshLook));
  // 住む人（名札を出す人）。家は 20 軒より多ければ、人数分に足す（layoutA の more）
  const VILL = (villagers || []).filter((v) => v && (!v.hidden || v.display));
  const L = layoutA(HUT_FP, BAK_FP, LSH_FP, VILL.length);
  // 競技場（南東：南の通りの東の家と、東の通りの南の家の外側）と病院（南西：南の通りの西の家のうしろ・正面は南）。動画の単位
  const STAD = { x: 65, z: 60 }, HOS = { x: -29, z: 29 };
  // 競技場・病院・薬局などはまだテスト：config.village.extras か ?extras=1 の時だけ
  const EXTRAS = !!(cfg.village && cfg.village.extras) || (typeof location !== 'undefined' && /[?&]extras=1\b/.test(location.search || ''));
  if (EXTRAS) {
    L.paths.push({ x0: HOS.x - 26, x1: HOS.x + 14, z0: HOS.z + 6, z1: HOS.z + 34, kind: 'asphalt' }); // 病院の前の車寄せ・救急車の前・駐車場
    L.paths.push({ x0: HOS.x + 14, x1: -L.RW, z0: 40, z1: 42.5, kind: 'asphalt' });                  // 南の通りから車寄せへ（家と家のすき間）
    // 東の通りの先から、競技場の北のゲート（正面）へ土の道。37.4 は競技場の中心から外壁の外の床の先まで（makeStadium の RW1 + 1.4）
    const eastEnd = Math.max(...L.paths.filter((p) => p.kind === 'dirt' && p.z0 === -L.RW && p.x0 > 0).map((p) => p.x1));
    L.paths.push({ x0: eastEnd - 2, x1: STAD.x + 3, z0: -L.RW, z1: L.RW, kind: 'dirt' });
    L.paths.push({ x0: STAD.x - 3, x1: STAD.x + 3, z0: L.RW, z1: STAD.z - 37.4, kind: 'dirt' });
  }
  const pads = []; // 道のほかの床（トラック・テニスコート・歩道）：{ h, x0..z1, in? }
  const padH = (x, z) => pads.reduce((h, p) => (x >= p.x0 && x <= p.x1 && z >= p.z0 && z <= p.z1 && (!p.in || p.in(x, z)) ? Math.max(h, p.h) : h), 0);
  const onPath = (x, z) => Math.max(padH(x, z), L.paths.reduce((h, p) => (x >= p.x0 && x <= p.x1 && z >= p.z0 && z <= p.z1 ? Math.max(h, PATH_H[p.kind] ?? PATH_H.dirt) : h), 0));

  // 当たりの箱（遊びの単位。真上から見た四角）
  const solids = [];
  // 当たりの箱は親（競技場・病院のまとまり）の位置も入れて測る
  const solidOf = (obj, kind, pad = 0) => { obj.updateWorldMatrix(true, true); const b = new THREE.Box3().setFromObject(obj); const s = { x0: b.min.x - pad, x1: b.max.x + pad, z0: b.min.z - pad, z1: b.max.z + pad, top: b.max.y, kind }; solids.push(s); return s; };
  const solidRect = (x0, x1, z0, z1, kind) => { const s = { x0: Math.min(x0, x1) * K, x1: Math.max(x0, x1) * K, z0: Math.min(z0, z1) * K, z1: Math.max(z0, z1) * K, kind }; solids.push(s); return s; };

  // ---- 家（20 軒＋人数が多ければ南と東の通りの先に足した分）と名札 ----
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
      const stone = p.kind === 'stone', asph = p.kind === 'asphalt', st = stone ? 1.9 : asph ? 3.5 : 1.6, top = PATH_H[p.kind] ?? PATH_H.dirt;
      const nx = Math.max(1, Math.round((p.x1 - p.x0) / st)), nz = Math.max(1, Math.round((p.z1 - p.z0) / st));
      const dx = (p.x1 - p.x0) / nx, dz = (p.z1 - p.z0) / nz;
      if (stone) tiles.push({ x: (p.x0 + p.x1) / 2, z: (p.z0 + p.z1) / 2, w: p.x1 - p.x0, d: p.z1 - p.z0, y0: 0.01, y1: STONE_BASE, c: 0x6f6a62 });
      for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) {
        const hh = hash(Math.round(p.x0 * 7) + i * 31, Math.round(p.z0 * 7) + j * 17);
        const c = stone ? new THREE.Color(0xa9a59c).multiplyScalar(0.86 + hh * 0.22) : asph ? new THREE.Color(0x5c6066).multiplyScalar(0.97 + hh * 0.05) : new THREE.Color(0xb58c58).multiplyScalar(0.9 + hh * 0.16);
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

  // ---- 競技場（南東）と病院（南西） ----
  const ctx = (p) => ({ root, x: p.x, z: p.z, solidRect, solidOf, addPad: (q) => pads.push(q) });
  const stadium = EXTRAS ? makeStadium(ctx(STAD)) : null;
  const hospital = EXTRAS ? makeHospital(ctx(HOS)) : null;
  // 看板を押した時（押したら返事の文。押していなければ null）
  const _rc = new THREE.Raycaster();
  function tap(ray) {
    _rc.set(ray.origin, ray.direction);
    if (stadium && _rc.intersectObject(stadium.board, true).length) { const f = stadium.setField(stadium.field === 'soccer' ? 'rugby' : 'soccer'); return f === 'rugby' ? 'ラグビーのラインにしました' : 'サッカーのラインにしました'; }
    return null;
  }
  // 押した所の家（いちばん手前）。家の中を見る（openVillageHouse）に使う
  let houseBoxes = null;
  function houseAt(ray) {
    if (!houseBoxes) houseBoxes = houses.map((h) => { h.g.updateWorldMatrix(true, true); return new THREE.Box3().setFromObject(h.g); });
    let best = null, bd = Infinity; const p = new THREE.Vector3();
    houseBoxes.forEach((b, i) => { if (ray.intersectBox(b, p)) { const d = p.distanceTo(ray.origin); if (d < bd) { bd = d; best = houses[i]; } } });
    return best;
  }

  // ---- 島（村のまわりの草地と浜） ----
  const vb = { x0: Infinity, x1: -Infinity, z0: Infinity, z1: -Infinity };
  for (const s of solids) { vb.x0 = Math.min(vb.x0, s.x0); vb.x1 = Math.max(vb.x1, s.x1); vb.z0 = Math.min(vb.z0, s.z0); vb.z1 = Math.max(vb.z1, s.z1); }
  for (const p of L.paths) { vb.x0 = Math.min(vb.x0, p.x0 * K); vb.x1 = Math.max(vb.x1, p.x1 * K); vb.z0 = Math.min(vb.z0, p.z0 * K); vb.z1 = Math.max(vb.z1, p.z1 * K); }
  const north = L.zN * K - 14; // 北の端（通りのつき当たりの先）は草だけ
  vb.z0 = Math.min(vb.z0, north);
  for (const p of pads) { vb.x0 = Math.min(vb.x0, p.x0 * K); vb.x1 = Math.max(vb.x1, p.x1 * K); vb.z0 = Math.min(vb.z0, p.z0 * K); vb.z1 = Math.max(vb.z1, p.z1 * K); }
  let RI = Math.ceil(Math.max(-vb.x0, vb.x1, -vb.z0, vb.z1) * 1.12 + 6);
  const ISLE = { id: 'village', x: 0, z: 0, r: RI, wob: [[0.035, 3, 0.4], [0.02, 5, 1.7], [0.012, 9, 0.3]] };
  const SANDW = 3.2;
  // ななめの角（競技場など）も草の上に来るまで島を広げる
  {
    const corners = [];
    for (const s of solids) corners.push([s.x0, s.z0], [s.x1, s.z0], [s.x0, s.z1], [s.x1, s.z1]);
    for (const p of [...pads, ...L.paths]) corners.push([p.x0 * K, p.z0 * K], [p.x1 * K, p.z0 * K], [p.x0 * K, p.z1 * K], [p.x1 * K, p.z1 * K]);
    while (corners.some(([x, z]) => shoreDist(ISLE, x, z) < SANDW + 3)) { RI += 1; ISLE.r = RI; }
  }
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
    const freeAt = (x, z, r) => shoreDist(ISLE, x, z) > SANDW + r && !solids.some((s) => x > s.x0 - r - 1.2 && x < s.x1 + r + 1.2 && z > s.z0 - r - 1.2 && z < s.z1 + r + 1.2) && onPath(x / K, z / K) === 0 && !(z < L.zN * K + 4 && Math.abs(x) < 26)
      && !(EXTRAS && Math.abs(x - (HOS.x - 6) * K) < 16 && z > (HOS.z + 30) * K && z < (HOS.z + 48) * K); // 病院の駐車場の前は木を置かない（正面が見えるように）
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
  // 当たりの箱は 4 マスごとの升に分けておく（島が広く箱も多いので、全部を毎回は見ない。升は箱のまわり 1 マスまで）
  const BK = 4, buckets = new Map();
  for (const s of solids) for (let i = Math.floor((s.x0 - 1) / BK); i <= Math.floor((s.x1 + 1) / BK); i++) for (let k = Math.floor((s.z0 - 1) / BK); k <= Math.floor((s.z1 + 1) / BK); k++) { const key = i * 4096 + k; if (!buckets.has(key)) buckets.set(key, []); buckets.get(key).push(s); }
  const blocked = (x, z, pad = CLEAR) => { const list = buckets.get(Math.floor(x / BK) * 4096 + Math.floor(z / BK)); if (list) for (const s of list) if (x > s.x0 - pad && x < s.x1 + pad && z > s.z0 - pad && z < s.z1 + pad) return true; return false; };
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
  const info = { huts: houses.length, solids: solids.length, R: RI, north: L.zN * K, layout: { bak: { x: L.bak.x * K, z: L.bak.z * K }, lsh: { x: L.lsh.x * K, z: L.lsh.z * K }, fc: { x: L.fc.x * K, z: L.fc.z * K }, lc: { x: L.lc.x * K, z: L.lc.z * K }, plots: L.plots.map((p) => ({ x: p.x * K, z: p.z * K })), stadium: EXTRAS ? { x: STAD.x * K, z: STAD.z * K } : null, hospital: EXTRAS ? { x: HOS.x * K, z: HOS.z * K } : null } };
  return { scene, sun, root, houses, shops, solids, walkable, lineOk, findPath, floorAt, nearestWalkable, follow, start, info, K, isle: ISLE, stadium, hospital, tap, houseAt };
}

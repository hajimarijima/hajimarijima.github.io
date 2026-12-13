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
import { makeHero, tickHero, rodTip } from './hero.js';
import { setTool, animate } from '../character.js';
import { makeAptA, makeAptC } from '../apartment.js';
import { makePlanetarium, PLANET } from '../planetarium.js';

export const VS = 1.9;           // 動画の村人の大きさ（背 3.8）
const K = 1 / VS;                // 動画の単位 → 遊びの単位
const CLEAR = 0.5;               // 村人の体の半分（腕の外まで）＋少し
const FONT = '"BIZ UDPGothic", "Yu Gothic", "Meiryo", sans-serif';
// 札・看板の字の絵の横の画素数。ふつうは 1024。スマホの軽い設定（トップの島：js/village_top.js）では小さくする
//   （家の名札は 100 枚近くあり、1024 のままだと名札の絵だけで 100MB をこえて、iPhone のアプリの中のブラウザが落ちた）
let SIGN_PX = 1024;
export function setSignRes(px) { SIGN_PX = px || 1024; }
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
  const cv = document.createElement('canvas'); cv.width = SIGN_PX; cv.height = Math.round(SIGN_PX * h / w);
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
// 野球場：競技場の芝の西寄り（ホームは西の半円の近く・外野は東へ）。setField('baseball') の時だけ見せて、当たりも入れる。
//   寸法は世界の単位（中心からの差）で決めて、芝の組 G の中（×SF）に直して置く。
//   内野の土・内側の芝・マウンド・塁・ホームベース・ファウルライン・バッターボックス・バックネット・外野の柵（手前に土の帯）・ファウルポール・
//   1 塁がわ（青）と 3 塁がわ（赤）のダッグアウト（ベンチ 5 席）・外野のうしろの得点板（setScore で書きかえる）
function makeBallpark(G, SR, SF, TOP, LN) {
  const Wl = 1 / (SF * K), grp = new THREE.Group(); grp.visible = false; G.add(grp);
  // 野球の時はトラックも芝にするので、ホームを西のはしへ寄せ、外野の柵を観客席の前まで広げる（塁の間 7・センター 32・両翼 16）
  const HX = -15.5, H = 4.95, R = H + 2.0, R2 = H - 0.75, RHC = 2.2, RB = 2.2, BA0 = 125 * Math.PI / 180, RP = 16.0, RC = 32.0, WT = 1.3;
  const DT = 0.06, DTw = DT / Wl; // 土の厚み（G の中・世界）
  // ダッグアウト：中心 (cu, ±cv)、ベンチにそって ±HA・奥行き ±BD。前（グラウンドの側）を phi だけ内野（マウンド）の方へ向けて斜めに置く
  const DUG = { cu: 0.6, cv: 5.7, HA: 2.7, BD: 0.7, phi: 35 * Math.PI / 180, seatB: 0.335, seatY: 0.55, seatD: 0.43, seatGap: 1.06 }; // ベンチ：座面の高さ 0.55・奥行き 0.43（0.12〜0.55、うしろの壁まで）。人の間 1.06（腕まで幅 1.03）
  const BOARD = { x: HX + RC + 2.3, w: 9.0, h: 5.1, y0: 2.2 };
  const rF = (th) => RC - (RC - RP) * (th / (Math.PI / 4)) ** 2; // 外野の柵までの長さ（ホームから・角度 th）
  const lx = (u) => (HX + u) * Wl, lz = (v) => v * Wl, ly = (y) => y * Wl;
  const sp = (u, v) => [lx(u), -lz(v)]; // シェイプの点（rotateX で z = v になる）
  const solids = [];
  const srW = (u0, u1, v0, v1) => { const s = SR(lx(Math.min(u0, u1)), lx(Math.max(u0, u1)), lz(Math.min(v0, v1)), lz(Math.max(v0, v1)), 'ballpark'); s.off = true; solids.push(s); };
  const dirtMap = speckle(DIRT, 21); dirtMap.wrapS = dirtMap.wrapT = THREE.RepeatWrapping; dirtMap.repeat.set(0.5, 0.5);
  const dirtM = new THREE.MeshLambertMaterial({ map: dirtMap });
  const slab = (shape, y, depth, m) => { const geo = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: false, curveSegments: 28 }); geo.rotateX(-Math.PI / 2); const me = new THREE.Mesh(geo, m); me.position.y = y; me.receiveShadow = true; grp.add(me); return me; };
  // 内野の土（ホームがわは四角・外野がわは丸く）と ホームのまわりの土の円、外野の柵の手前の土の帯
  const inf = new THREE.Shape(); inf.moveTo(...sp(H - R, 0)); inf.lineTo(...sp(H, R)); inf.absarc(lx(H), 0, lz(R), -Math.PI / 2, Math.PI / 2, false); inf.lineTo(...sp(H - R, 0));
  slab(inf, TOP, DT, dirtM);
  const hc = new THREE.Shape(); hc.absarc(lx(0), 0, lz(RHC), 0, Math.PI * 2, false); slab(hc, TOP, DT, dirtM);
  const wt = new THREE.Shape(), N = 30;
  for (let i = 0; i <= N; i++) { const th = -Math.PI / 4 + (Math.PI / 2) * i / N, r = rF(th); const p = sp(r * Math.cos(th), r * Math.sin(th)); if (i) wt.lineTo(...p); else wt.moveTo(...p); }
  for (let i = N; i >= 0; i--) { const th = -Math.PI / 4 + (Math.PI / 2) * i / N, r = rF(th) - WT; wt.lineTo(...sp(r * Math.cos(th), r * Math.sin(th))); }
  slab(wt, TOP, DT, dirtM);
  // 内側の芝・マウンド・プレート
  const ig = new THREE.Shape(); ig.moveTo(...sp(H - R2, 0)); ig.lineTo(...sp(H, R2)); ig.lineTo(...sp(H + R2, 0)); ig.lineTo(...sp(H, -R2)); ig.lineTo(...sp(H - R2, 0));
  slab(ig, TOP + DT, 0.006, mat(0x63ab4a));
  const mound = new THREE.Mesh(new THREE.CylinderGeometry(lz(0.5), lz(0.95), ly(0.2), 28), dirtM); mound.position.set(lx(H), TOP + DT + 0.006 + ly(0.1), 0); mound.castShadow = mound.receiveShadow = true; grp.add(mound);
  vbox(grp, lx(H - 0.3), lx(H - 0.2), TOP + DT + 0.006 + ly(0.2), TOP + DT + 0.006 + ly(0.23), -lz(0.21), lz(0.21), 0xffffff);
  // 塁（白い袋。薄い）とホームベース
  for (const [u, v] of [[H, H], [2 * H, 0], [H, -H]]) { const b = new THREE.Mesh(new THREE.BoxGeometry(lz(0.38), ly(0.025), lz(0.38)), mat(0xf6f4ec)); b.position.set(lx(u), TOP + DT + ly(0.0125), lz(v)); b.rotation.y = Math.PI / 4; b.receiveShadow = true; grp.add(b); }
  const hp = new THREE.Shape(); hp.moveTo(...sp(-0.22, 0)); hp.lineTo(...sp(0, 0.22)); hp.lineTo(...sp(0.22, 0.22)); hp.lineTo(...sp(0.22, -0.22)); hp.lineTo(...sp(0, -0.22)); hp.lineTo(...sp(-0.22, 0));
  slab(hp, TOP + DT, ly(0.012), mat(0xf6f4ec));
  // ファウルライン（ホームからポールまで。芝の上でも土の上でも下から立てる）・バッターボックス
  const line = (u0, v0, u1, v1, w) => { const Lh = Math.hypot(u1 - u0, v1 - v0), m = new THREE.Mesh(new THREE.BoxGeometry(lz(w), DT + ly(0.008), lz(Lh)), mat(0xffffff)); m.position.set(lx((u0 + u1) / 2), TOP + (DT + ly(0.008)) / 2, lz((v0 + v1) / 2)); m.rotation.y = Math.atan2(lx(u1) - lx(u0), lz(v1) - lz(v0)); m.receiveShadow = true; grp.add(m); };
  for (const s of [1, -1]) line(0.3, s * 0.3, RP * Math.SQRT1_2, s * RP * Math.SQRT1_2, 0.08);
  for (const s of [1, -1]) { const v0 = s * 0.45, v1 = s * 1.15; line(-0.5, v0, 0.7, v0, 0.05); line(-0.5, v1, 0.7, v1, 0.05); line(-0.5, v0, -0.5, v1, 0.05); line(0.7, v0, 0.7, v1, 0.05); }
  // 弧の上に柵を立てる（下の板・網・上の手すり）
  const arcFence = (pts, wallH, netH, wallHex, capHex, net) => {
    for (let i = 0; i + 1 < pts.length; i++) {
      const [ua, va] = pts[i], [ub, vb] = pts[i + 1], L = Math.hypot(ub - ua, vb - va), ry = Math.atan2(lz(vb - va), lx(ub) - lx(ua));
      const P = new THREE.Group(); P.position.set(lx((ua + ub) / 2), TOP, lz((va + vb) / 2)); P.rotation.y = -ry; grp.add(P);
      vbox(P, -lz(L / 2) - 0.02, lz(L / 2) + 0.02, 0, ly(wallH), -lz(0.15), lz(0.15), wallHex);
      vbox(P, -lz(L / 2) - 0.03, lz(L / 2) + 0.03, ly(wallH), ly(wallH) + ly(0.08), -lz(0.17), lz(0.17), capHex);
      if (net) { netPlane(P, lz(L), ly(netH), 0.3, '#33383e', 0, ly(wallH + netH / 2), 0, 0); vbox(P, -lz(0.06), lz(0.06), 0, ly(wallH + netH), -lz(0.06), lz(0.06), 0x55595f); vbox(P, -lz(L / 2), lz(L / 2), ly(wallH + netH) - 0.04, ly(wallH + netH) + 0.04, -lz(0.05), lz(0.05), 0x55595f); }
      srW(Math.min(ua, ub) - 0.15, Math.max(ua, ub) + 0.15, Math.min(va, vb) - 0.15, Math.max(va, vb) + 0.15);
    }
  };
  { const pts = []; for (let i = 0; i <= 10; i++) { const a = BA0 + (2 * Math.PI - 2 * BA0) * i / 10; pts.push([RB * Math.cos(a), RB * Math.sin(a)]); } arcFence(pts, 0.9, 2.3, 0x2c5a3a, 0x2c5a3a, true); }
  { const pts = []; for (let i = 0; i <= 30; i++) { const th = -Math.PI / 4 + (Math.PI / 2) * i / 30, r = rF(th); pts.push([r * Math.cos(th), r * Math.sin(th)]); } arcFence(pts, 1.4, 0, 0x2c5a3a, 0xf2c81e, false); }
  // ファウルポール（黄色・フェアがわに網の旗）
  for (const s of [1, -1]) {
    const u = RP * Math.SQRT1_2, v = s * RP * Math.SQRT1_2;
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(lz(0.09), lz(0.11), ly(9.0), 10), mat(0xf2c81e)); pole.position.set(lx(u), TOP + ly(4.5), lz(v)); pole.castShadow = true; grp.add(pole);
    const fl = new THREE.Group(); fl.position.set(lx(u), TOP, lz(v)); fl.rotation.y = Math.atan2(lz(-s), lx(1) - lx(0)) + (s > 0 ? -Math.PI / 4 : Math.PI / 4); grp.add(fl);
    netPlane(fl, lz(0.55), ly(3.8), 0.25, '#f2c81e', lz(0.33), ly(6.4), 0, 0);
    srW(u - 0.2, u + 0.2, v - 0.2, v + 0.2);
  }
  // ダッグアウト（3 塁がわ＝赤・1 塁がわ＝青）：うしろと横の壁・屋根・ベンチ
  // 組 D の中：x＝ベンチにそって（a）、z＝奥（b。3 塁がわは z を裏返す）。D を回して前を内野へ向ける
  const dgUV = (sd, a, b) => { const c = Math.cos(DUG.phi), s = Math.sin(DUG.phi); return [DUG.cu + a * c - b * s, sd * (DUG.cv + a * s + b * c)]; };
  for (const sd of [-1, 1]) {
    const { HA, BD } = DUG, D = new THREE.Group(); D.position.set(lx(DUG.cu), 0, lz(sd * DUG.cv)); D.rotation.y = -sd * DUG.phi; grp.add(D);
    const X = (a) => a * Wl, zr = (a, b) => [Math.min(sd * a, sd * b) * Wl, Math.max(sd * a, sd * b) * Wl];
    const box = (a0, a1, b0, b1, y0, y1, hex) => { const [z0, z1] = zr(b0, b1); return vbox(D, X(a0), X(a1), y0, y1, z0, z1, hex); };
    box(-HA, HA, BD - 0.15, BD, TOP, TOP + ly(2.5), 0xd8d2c4);                                       // うしろの壁
    box(-HA - 0.15, -HA, -BD, BD, TOP, TOP + ly(2.5), 0xd8d2c4); box(HA, HA + 0.15, -BD, BD, TOP, TOP + ly(2.5), 0xd8d2c4); // 横の壁
    box(-HA - 0.25, HA + 0.25, -BD - 0.3, BD + 0.05, TOP + ly(2.45), TOP + ly(2.62), sd < 0 ? 0xd8383a : 0x2f6fd0); // 屋根
    box(-HA - 0.25, HA + 0.25, -BD - 0.3, -BD - 0.22, TOP + ly(2.2), TOP + ly(2.45), 0xf2f0ea);      // 屋根の前の帯
    box(-HA, HA, -BD, BD - 0.15, TOP, TOP + DT + 0.004, 0xb8b2a6);                                   // 床（コンクリート・土と同じ高さ）
    { const b0 = DUG.seatB - DUG.seatD / 2, b1 = BD - 0.15, sy = TOP + ly(DUG.seatY); // ベンチ：座面の板・脚・背もたれ（うしろの壁に付ける）
      box(-HA + 0.05, HA - 0.05, b0, b1, sy - ly(0.08), sy, 0x9b6b3d);
      for (const a of [-HA + 0.3, 0, HA - 0.3]) box(a - 0.06, a + 0.06, b0 + 0.06, b1 - 0.02, TOP + DT, sy - ly(0.08), 0x6b4a2b);
      box(-HA + 0.05, HA - 0.05, b1 - 0.07, b1, sy + ly(0.12), sy + ly(0.62), 0x9b6b3d); }
    // 当たり：斜めの壁を短く切って箱に（世界の向きの箱）
    const wallSeg = (a0, b0, a1, b1, th) => { const n = Math.max(1, Math.ceil(Math.hypot(a1 - a0, b1 - b0) / 0.25));
      for (let k = 0; k < n; k++) { const pa = dgUV(sd, a0 + (a1 - a0) * k / n, b0 + (b1 - b0) * k / n), pb = dgUV(sd, a0 + (a1 - a0) * (k + 1) / n, b0 + (b1 - b0) * (k + 1) / n);
        srW(Math.min(pa[0], pb[0]) - th, Math.max(pa[0], pb[0]) + th, Math.min(pa[1], pb[1]) - th, Math.max(pa[1], pb[1]) + th); } };
    wallSeg(-HA - 0.08, BD - 0.08, HA + 0.08, BD - 0.08, 0.08); wallSeg(-HA - 0.08, -BD, -HA - 0.08, BD, 0.08); wallSeg(HA + 0.08, -BD, HA + 0.08, BD, 0.08);
  }
  // 得点板（外野のうしろ・西＝ホームを向く）
  const cv = document.createElement('canvas'); cv.width = 512; cv.height = 288;
  const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace;
  const draw = (st) => {
    const g = cv.getContext('2d'); g.fillStyle = '#16301f'; g.fillRect(0, 0, 512, 288); g.strokeStyle = '#f2c81e'; g.lineWidth = 6; g.strokeRect(6, 6, 500, 276);
    g.fillStyle = '#ffc83a'; g.font = 'bold 34px sans-serif'; g.textAlign = 'center'; g.fillText('みんなの競技場', 256, 50);
    const sc = st && st.score || [0, 0];
    g.font = 'bold 44px sans-serif'; g.textAlign = 'left';
    g.fillStyle = '#ff6a5a'; g.fillText('赤', 60, 122); g.fillStyle = '#7fb0ff'; g.fillText('青', 60, 186);
    g.fillStyle = '#ffffff'; g.textAlign = 'right'; g.fillText(String(sc[0]), 300, 122); g.fillText(String(sc[1]), 300, 186);
    g.textAlign = 'center'; g.font = 'bold 30px sans-serif'; g.fillStyle = '#ffffff';
    g.fillText(st && st.inning ? st.inning : '', 410, 122);
    const outs = st ? st.outs || 0 : 0; g.fillText('アウト', 380, 186);
    for (let i = 0; i < 2; i++) { g.beginPath(); g.arc(440 + i * 34, 176, 12, 0, Math.PI * 2); g.fillStyle = i < outs ? '#ff4040' : '#3a4a40'; g.fill(); }
    g.font = 'bold 26px sans-serif'; g.fillStyle = '#d8e8d8'; g.fillText(st && st.msg ? st.msg : 'プレイボール', 256, 252);
    tex.needsUpdate = true;
  };
  draw(null);
  {
    const B = new THREE.Group(); B.position.set(BOARD.x * Wl, TOP, 0); B.rotation.y = -Math.PI / 2; grp.add(B); // 前（+z）が西を向く
    for (const s of [-1, 1]) vbox(B, lz(s * 2.6 - 0.25), lz(s * 2.6 + 0.25), 0, ly(BOARD.y0 + 0.2), -lz(0.25), lz(0.25), 0x55595f);
    vbox(B, -lz(BOARD.w / 2 + 0.2), lz(BOARD.w / 2 + 0.2), ly(BOARD.y0), ly(BOARD.y0 + BOARD.h + 0.2), -lz(0.35), lz(0.05), 0x2a2d33);
    const face = new THREE.Mesh(new THREE.PlaneGeometry(lz(BOARD.w), lz(BOARD.w * 288 / 512)), new THREE.MeshBasicMaterial({ map: tex })); face.position.set(0, ly(BOARD.y0 + 0.1) + lz(BOARD.w * 288 / 512) / 2, lz(0.06)); B.add(face);
    const xw = BOARD.x - HX; srW(xw - 0.4, xw + 0.4, -2.85, 2.85);
  }
  grp.traverse((o) => { if (o.isMesh) o.castShadow = true; });
  const dims = { hx: HX, h: H, R, R2, RHC, RB, BA0, RP, RC, WT, DT: DTw, moundH: 0.2, dug: DUG, board: BOARD };
  return { group: grp, solids, dims, setScore: draw };
}

// 競技場の大きさ（動画の単位）。外壁の外の床の先までの半径＝ STAD_GATE_R（村の道を北のゲートへつなぐのに使う）
const STAD_DIM = { Ls: 10, R0: 14, LW: 1.5, SF: 1.35 };
const STAD_GATE_R = (STAD_DIM.R0 + 4 * STAD_DIM.LW) * STAD_DIM.SF + 0.7 + 0.35 + 6 * 2.15 + 0.25 + 1.0 + 1.4;
function makeStadium(C) {
  const GS = new THREE.Group(); GS.position.set(C.x, 0, C.z); C.root.add(GS);
  const SF = 1.35; // 芝・トラック・ゴールの大きさ（G の中は前の寸法のまま組んで、まとめて大きくする）
  const G = new THREE.Group(); G.scale.setScalar(SF); GS.add(G);
  const SR = (x0, x1, z0, z1, kind) => C.solidRect(C.x + x0 * SF, C.x + x1 * SF, C.z + z0 * SF, C.z + z1 * SF, kind);
  // 野球もできるよう、芝の半円を大きく（まっすぐ 12→10・半径 9.5→14）。外の観客席・外壁は芝に合わせて広がる
  const Ls = STAD_DIM.Ls, R0 = STAD_DIM.R0, LW = STAD_DIM.LW, R1 = R0 + 4 * LW, TOP = 0.1, LN = [TOP + 0.02, TOP + 0.04];
  const WHITE = 0xffffff, CONC = 0xc4c0b6, BLUE = 0x2a5cc8, STEEL = 0x8a9099;
  // 床：トラック（赤茶）・芝・内側のふち石・レーンの白線・ゴールの線
  // トラックは組にまとめる（野球の時はかくして、そこまで芝にする）
  const track = new THREE.Group(); G.add(track);
  flatOval(track, Ls, R1, R0, 0, TOP, 0xc4583c);
  flatOval(G, Ls, R0, 0, 0, TOP, 0x5fa646);
  flatOval(track, Ls, R0 + 0.06, R0 - 0.32, 0, 0.24, 0xe9e6de, true);
  for (let i = 1; i <= 4; i++) flatOval(track, Ls, R0 + i * LW + 0.07, R0 + i * LW - 0.07, TOP, 0.02, WHITE);
  lineBox(track, 5.8, 6.2, R0 + 0.06, R1 + 0.07, TOP, TOP + 0.025); // ゴールの線（南のまっすぐ）
  for (let i = 0; i < 4; i++) lineBox(track, -6.5, -6.2, R0 + i * LW + 0.25, R0 + (i + 1) * LW - 0.25, TOP, TOP + 0.025); // スタートの線
  // 芝のしま（濃い緑を 1 本おき）
  for (let k = 0; k < 8; k++) if (k % 2) { const m = vbox(G, -16 + k * 4, -12 + k * 4, TOP, TOP + 0.02, -8, 8, 0x55983e); m.castShadow = false; }
  // ライン：外わく・まん中の線はいつも。サッカー／ラグビーで替わる所は組ごとに
  const L = (par, x0, x1, z0, z1) => lineBox(par, x0, x1, z0, z1, LN[0], LN[1]);
  const W2 = 0.09;
  const common = new THREE.Group(); G.add(common); // 外わく・まん中の線（サッカー・ラグビーで共通。野球の時はかくす）
  L(common, -16 - W2, 16 + W2, -8 - W2, -8 + W2); L(common, -16 - W2, 16 + W2, 8 - W2, 8 + W2);
  for (const s of [-1, 1]) L(common, s * 16 - W2, s * 16 + W2, -8, 8);
  L(common, -W2, W2, -8, 8);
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
  const goalSolids = [];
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
    goalSolids.push(SR(s > 0 ? 15.75 : -17.95, s > 0 ? 17.95 : -15.75, -GW - 0.2, GW + 0.2, 'goal'));
  }
  const bb = makeBallpark(G, SR, SF, TOP, LN);
  { const tg = flatOval(bb.group, Ls, R1, R0, 0, TOP, 0x5fa646); tg.castShadow = false; } // 野球の時：トラックのところも芝。外野を観客席の前まで広げる
  let field = 'soccer';
  const FIELD_NAME = { soccer: 'サッカー', rugby: 'ラグビー', baseball: '野球', track: 'トラック' }; // track：リレー・かけっこ・テニスの時（トラックと芝だけ）
  // 床が替わる組：トップ（js/village_top.js の mergeStatic）で、ほかの箱といっしょにまとめない（組ごとにまとめて、出し入れできるようにする）
  for (const o of [track, common, soccer, rugby, bb.group]) o.userData.mergeOwn = true;
  const setField = (m, label) => {
    field = FIELD_NAME[m] ? m : 'soccer';
    soccer.visible = field === 'soccer'; rugby.visible = field === 'rugby'; bb.group.visible = field === 'baseball'; track.visible = field !== 'baseball'; common.visible = field === 'soccer' || field === 'rugby';
    // ゴールの当たりはサッカー・ラグビーの時だけ。野球の時は野球の柵・ダッグアウトの当たりを入れる
    for (const s of goalSolids) s.off = field !== 'soccer' && field !== 'rugby';
    for (const s of bb.solids) s.off = field !== 'baseball';
    board.userData.setText(label || 'ライン：' + FIELD_NAME[field]); return field;
  };
  C.addPad({ h: TOP * SF, x0: C.x - (Ls + R1) * SF, x1: C.x + (Ls + R1) * SF, z0: C.z - R1 * SF, z1: C.z + R1 * SF, in: (x, z) => Math.hypot(Math.max(0, Math.abs(x - C.x) - Ls * SF), z - C.z) <= R1 * SF + 0.08 });

  // ---- ここからは大きさそのまま（GS の中）：四方をぐるりと囲む観客席・外壁（柱とアーチ・入場ゲート・外階段）・屋根 ----
  const SRo = (x0, x1, z0, z1, kind) => C.solidRect(C.x + x0, C.x + x1, C.z + z0, C.z + z1, kind);
  const PI = Math.PI;
  const LS = Ls * SF, RT = R1 * SF;                                   // トラックの外のふち
  const RF0 = RT + 0.7, RF1 = RF0 + 0.35;                              // 観客席の前の壁
  // ひな壇 6 段。人（脚 0.78・腕まで幅 1.03、世界の単位）に合う席：座面の高さ 0.5・奥行き 0.4・背もたれは座面の上 0.55。
  // 段の奥行きは「足の先（前のふちから 0.3）〜腰〜座面〜背もたれ」が入る 2.15（座った人の足が前の段にかからない）
  const NR = 6, RD = 2.15, RH = 0.83, RS0 = RF1, RS1 = RS0 + NR * RD;
  const SEAT = { h: 0.95, d: 0.76, w: 1.43, back: 1.05, bt: 0.15, pitch: 1.6, c: 0.53 }; // 座席（映像の単位）。c：段のうしろのふちから座面のまん中まで
  const RW0 = RS1 + 0.25, RW1 = RW0 + 1.0, RWm = (RW0 + RW1) / 2, HW = 11; // 外壁
  const RREF = RT + 7.1, totR = 4 * LS + 2 * PI * RREF;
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
  const AISLE_X = [-LS, -LS / 2, LS / 2, LS], AISLE_A = [0, PI / 2 - 0.8, PI / 2 + 0.8, PI];
  const ringEach = (r, step, fn) => {
    const n = Math.round(2 * LS / step);
    for (const sd of [1, -1]) for (let k = 0; k <= n; k++) { const x = -LS + 2 * LS * k / n; if (Math.abs(x) < GH + 0.8 || AISLE_X.some((a) => Math.abs(x - a) < 1.3)) continue; fn(x, sd * r, 0, sd); }
    const m = Math.round(PI * r / step);
    for (const sd of [1, -1]) for (let k = 0; k <= m; k++) { const a = PI * k / m; if (Math.abs(a - PI / 2) < GA + 0.8 / r || AISLE_A.some((b) => Math.abs(a - b) < 1.3 / r)) continue; const nx = Math.sin(a) * sd, nz = Math.cos(a) * sd; fn(sd * LS + r * nx, r * nz, nx, nz); }
  };
  const inst = [];
  for (let i = 0; i < NR; i++) {
    const r1 = RS0 + (i + 1) * RD, top = RH * (i + 1);
    ringEach(r1 - SEAT.c, SEAT.pitch, (x, z, nx, nz) => {
      const yaw = Math.atan2(-nx, -nz), col = nx === 0 && Math.abs(x) < 7.5 ? (nz > 0 ? 0xf2b632 : 0xe0483c) : i % 2 ? 0x4f93e0 : 0x2f6fd0;
      const { h, d, w, back, bt } = SEAT, ob = d / 2 + bt / 2; // ob：座面のまん中から背もたれのまん中まで
      inst.push([x, top + h - 0.08, z, w, 0.16, d, yaw, col], // 座面の板
        [x + nx * 0.1, top + (h - 0.16) / 2, z + nz * 0.1, w * 0.3, h - 0.16, d * 0.5, yaw, 0x8a8f96], // 脚（台）
        [x + nx * ob, top + (h + back) / 2, z + nz * ob, w, h + back, bt, yaw, col]); // 背もたれ（床から座面の上 back まで）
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
  const RIN = RW1 - 7.0;
  flatOval(RF, LS, RW1 + 0.3, RIN, HW, 0.45, 0xeef0f2, true);
  flatOval(RF, LS, RIN + 0.25, RIN - 0.15, HW - 0.4, 1.0, BLUE, true);
  for (let k = 2; k < NP; k += 4) { const A = wAt(LS + k * dw), Bm = new THREE.Group(); Bm.position.set(A.x, 0, A.z); Bm.rotation.y = Math.atan2(A.nx, A.nz); RF.add(Bm); vbox(Bm, -0.18, 0.18, HW - 0.55, HW, -(RWm - RIN), -0.5, 0x9aa0a8); }
  // 得点板（北の屋根の上・南向き）
  for (const x of [-4, 4]) vbox(RF, x - 0.3, x + 0.3, HW + 0.45, HW + 2.2, -(RW1 - 2.9), -(RW1 - 3.5), 0x55595f);
  vbox(RF, -6.3, 6.3, HW + 2.0, HW + 5.6, -(RW1 - 2.8), -(RW1 - 3.5), 0x2a2d33);
  wallSign(RF, 'みんなの競技場', 11.8, 3.0, { bg: '#121418', fg: '#ffc83a', edge: '#3c4048', frame: 0x2a2d33 }, 0, HW + 3.8, -(RW1 - 3.5));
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
  for (const k of [8, 24, 40, 56]) { const o = ovalAt(LS, RWm, (LS + k * dw) / totW), r = RW1 - 2.8; tower(o.cx + r * o.nx, HW + 0.45, r * o.nz, 11); }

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

  // テニスコート 2 面（競技場の外・北東。柵で囲う。南のまん中と西に入口）。村の中での場所は前のまま（競技場の中心が東南へずれた分を戻す）
  const TX = 96.5 - C.x, TZ = 11 - C.z; // 12/12：北のゲートの道（競技場のまん中から ±3）にコートの西の端がかぶっていたので、東へ 7.5 ずらした
  {
    const T =new THREE.Group(); T.position.set(TX, 0, TZ); GS.add(T);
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
  soccer.userData.keep = rugby.userData.keep = common.userData.keep = track.userData.keep = bb.group.userData.keep = true;
  setField('soccer');
  mergeStatic(GS);
  const dims = { SF, Ls, R0, R1, LW, TOP, LS, RT, RF0, RF1, RS0, RS1, RD, RH, NR, SEAT, RW0, RW1, HW, GH, GA, AISLE_X, AISLE_A, gates: gatePos, TX, TZ, bb: bb.dims };
  return { group: GS, board, setField, setScore: bb.setScore, bbSolids: bb.solids, get field() { return field; }, dims };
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
  // 白線：正面の横断歩道（車はまだ島に無いので、救急車・駐車場の車・駐車わく・駐車場の札は出さない）
  const Y0 = 0.08, Y1 = 0.095;
  for (let k = 0; k < 4; k++) lineBox(G, 4.6 + k * 0.62, 4.9 + k * 0.62, F + 2.4, F + 4.4, Y0, Y1);
  mergeStatic(G);
  return { group: G };
}

// ---------- 薬局・ゲームセンター・動物園・釣り場の共通の部品（EXTRAS の時だけ出す。動画の単位） ----------
//   C：{ root, x, z, rot, solidRect, solidOf, addPad, anims }。rot は正面（ローカル +z）の向き。当たりの箱は回した四すみから取る
const glowCache = {};
const glow = (hex, ei = 0.7) => (glowCache[hex + '_' + ei] ||= new THREE.MeshLambertMaterial({ color: hex, emissive: hex, emissiveIntensity: ei }));
const gbox = (par, x0, x1, y0, y1, z0, z1, hex, ei) => { const m = vbox(par, x0, x1, y0, y1, z0, z1, hex); m.material = glow(hex, ei); m.castShadow = false; return m; };
let GLASS_M;
const glassMat = () => (GLASS_M ||= new THREE.MeshLambertMaterial({ color: 0xcfeaf4, transparent: true, opacity: 0.3, depthWrite: false }));
const gpane = (par, x0, x1, y0, y1, z0, z1) => { const m = vbox(par, x0, x1, y0, y1, z0, z1, 0xffffff); m.material = glassMat(); m.castShadow = false; return m; };
const toW = (C, x, z) => { const r = C.rot || 0, c = Math.cos(r), s = Math.sin(r); return { x: C.x + x * c + z * s, z: C.z - x * s + z * c }; };
function rectW(C, x0, x1, z0, z1) {
  let a0 = Infinity, a1 = -Infinity, b0 = Infinity, b1 = -Infinity;
  for (const [x, z] of [[x0, z0], [x1, z0], [x0, z1], [x1, z1]]) { const p = toW(C, x, z); a0 = Math.min(a0, p.x); a1 = Math.max(a1, p.x); b0 = Math.min(b0, p.z); b1 = Math.max(b1, p.z); }
  return { x0: a0, x1: a1, z0: b0, z1: b1 };
}
const solidW = (C, x0, x1, z0, z1, kind) => { const r = rectW(C, x0, x1, z0, z1); return C.solidRect(r.x0, r.x1, r.z0, r.z1, kind); };
const groupAt = (C) => { const G = new THREE.Group(); G.position.set(C.x, 0, C.z); G.rotation.y = C.rot || 0; C.root.add(G); return G; };
// 窓：ガラス（壁より少しへこむ）・出っぱった枠・まん中の桟・厚い窓台・上の小さな庇。壁の面（ローカル z=0）に置き、ry で外を向ける
function framedWin(par, x, y, z, ry, w, h, o = {}) {
  const g = new THREE.Group(); g.position.set(x, y, z); g.rotation.y = ry; par.add(g);
  const FR = o.frame ?? 0xd8dade, SILL = o.sill ?? 0xbfc4c9;
  vbox(g, -w / 2, w / 2, -h / 2, h / 2, -0.06, 0.02, o.glass ?? 0x7fb3cc);
  vbox(g, -w / 2 - 0.14, w / 2 + 0.14, h / 2, h / 2 + 0.14, 0, 0.18, FR); vbox(g, -w / 2 - 0.14, -w / 2, -h / 2, h / 2, 0, 0.18, FR); vbox(g, w / 2, w / 2 + 0.14, -h / 2, h / 2, 0, 0.18, FR);
  vbox(g, -0.04, 0.04, -h / 2, h / 2, 0, 0.1, FR);
  vbox(g, -w / 2 - 0.26, w / 2 + 0.26, -h / 2 - 0.16, -h / 2, 0, 0.34, SILL);
  vbox(g, -w / 2 - 0.26, w / 2 + 0.26, h / 2 + 0.14, h / 2 + 0.24, 0, 0.36, SILL);
  return g;
}
// 字を板から浮かせた看板：厚い板＋出っぱった縁（4 本）＋字（字だけの絵を 3 枚、少しずつ前へ。奥の 2 枚は濃い色で字の厚みに見せる）。字は 1 行（はみ出す時は小さく）
const signTexCache = {};
function textTex(text, w, h, k = 0.84) {
  const key = text + '|' + (w / h).toFixed(2) + '|' + k + '|' + SIGN_PX;
  if (signTexCache[key]) return signTexCache[key];
  const TX = Math.max(512, SIGN_PX); // 浮かせた看板（店の名前など。数は少なく大きい）は 512 より小さくしない
  const cv = document.createElement('canvas'); cv.width = TX; cv.height = Math.max(TX / 16, Math.round(TX * h / w));
  const g = cv.getContext('2d'), cw = cv.width, chh = cv.height;
  let fs = Math.round(chh * k); g.font = `900 ${fs}px ${FONT}`;
  while (fs > 10 && g.measureText(text).width > cw * 0.9) { fs -= 2; g.font = `900 ${fs}px ${FONT}`; }
  g.fillStyle = '#ffffff'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(text, cw / 2, chh / 2 + fs * 0.05);
  const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8;
  return (signTexCache[key] = { tex, fs });
}
function raisedSign(par, text, w, h, o, x, y, z, ry = 0) {
  const G = new THREE.Group(); G.position.set(x, y, z); G.rotation.y = ry; par.add(G);
  const D = o.depth ?? 0.24, FW = o.fw ?? 0.16;
  vbox(G, -w / 2, w / 2, -h / 2, h / 2, 0, D, o.bg);
  const fr = (x0, x1, y0, y1) => (o.frameGlow ? gbox(G, x0, x1, y0, y1, D - 0.02, D + 0.12, o.frame, 0.9) : vbox(G, x0, x1, y0, y1, D - 0.02, D + 0.12, o.frame));
  fr(-w / 2 - 0.04, w / 2 + 0.04, h / 2 - FW, h / 2 + 0.04); fr(-w / 2 - 0.04, w / 2 + 0.04, -h / 2 - 0.04, -h / 2 + FW);
  fr(-w / 2 - 0.04, -w / 2 + FW, -h / 2, h / 2); fr(w / 2 - FW, w / 2 + 0.04, -h / 2, h / 2);
  const iw = w - 2 * FW - 0.1, ih = h - 2 * FW - 0.06, { tex, fs } = textTex(text, iw, ih, o.fs);
  [[0.05, o.side ?? 0x222222, 0], [0.09, o.side ?? 0x222222, 0], [0.13, o.fg, o.glow ? 0.85 : 0]].forEach(([dz, col, ei], i) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(iw, ih), new THREE.MeshLambertMaterial({ map: tex, color: col, transparent: true, alphaTest: 0.45, emissive: ei ? col : 0x000000, emissiveMap: ei ? tex : null, emissiveIntensity: ei }));
    m.position.set(i < 2 ? 0.03 : 0, i < 2 ? -0.03 : 0, D + dz); G.add(m);
  });
  G.userData.text = text; G.userData.fontPx = fs;
  return G;
}
// 立体の十字（白い縁の大きい十字の前に、色の十字を重ね、まん中に明るい筋）。正面は +z、cx・cy がまん中
function cross3d(par, cx, cy, z0, S, hex, back = 0xffffff) {
  const t = S * 0.17, b = S / 2, e = 0.16;
  vbox(par, cx - t - e, cx + t + e, cy - b - e, cy + b + e, z0, z0 + 0.3, back); vbox(par, cx - b - e, cx + b + e, cy - t - e, cy + t + e, z0, z0 + 0.3, back);
  gbox(par, cx - t, cx + t, cy - b, cy + b, z0 + 0.3, z0 + 0.5, hex, 0.55); gbox(par, cx - b, cx + b, cy - t, cy + t, z0 + 0.3, z0 + 0.5, hex, 0.55);
  gbox(par, cx - t * 0.4, cx + t * 0.4, cy - b + 0.18, cy + b - 0.18, z0 + 0.5, z0 + 0.56, 0x7dffa8, 0.6); gbox(par, cx - b + 0.18, cx + b - 0.18, cy - t * 0.4, cy + t * 0.4, z0 + 0.5, z0 + 0.56, 0x7dffa8, 0.6);
}
// 屋上の低い壁（パラペット）と笠木：x0..x1・z0..z1 の外まわり、y から高さ ph
function parapet(par, x0, x1, z0, z1, y, ph, wall, cap) {
  const T = 0.3;
  vbox(par, x0, x1, y, y + ph, z0, z0 + T, wall); vbox(par, x0, x1, y, y + ph, z1 - T, z1, wall);
  vbox(par, x0, x0 + T, y, y + ph, z0, z1, wall); vbox(par, x1 - T, x1, y, y + ph, z0, z1, wall);
  vbox(par, x0 - 0.08, x1 + 0.08, y + ph, y + ph + 0.14, z0 - 0.08, z0 + T + 0.08, cap); vbox(par, x0 - 0.08, x1 + 0.08, y + ph, y + ph + 0.14, z1 - T - 0.08, z1 + 0.08, cap);
  vbox(par, x0 - 0.08, x0 + T + 0.08, y + ph, y + ph + 0.14, z0, z1, cap); vbox(par, x1 - T - 0.08, x1 + 0.08, y + ph, y + ph + 0.14, z0, z1, cap);
}
// 棚（わく・板・品物）。正面は +z。w 幅・d 奥行き・n 段
function shelfUnit(par, x, y, z, ry, w, d, h, n, seed, wood = 0xe9e4d8) {
  const g = new THREE.Group(); g.position.set(x, y, z); g.rotation.y = ry; par.add(g);
  const PR = [0xd84a4a, 0x3a7bd5, 0xf2c81e, 0x4fae6a, 0xffffff, 0xf08ab0, 0x8a6ad0];
  for (const s of [-1, 1]) vbox(g, s * w / 2 - 0.06, s * w / 2 + 0.06, 0, h, -d / 2, d / 2, wood);
  vbox(g, -w / 2, w / 2, 0, h, -d / 2, -d / 2 + 0.06, 0xd8d2c4);
  for (let k = 0; k <= n; k++) {
    const yy = 0.12 + k * (h - 0.2) / n; vbox(g, -w / 2, w / 2, yy - 0.05, yy + 0.03, -d / 2, d / 2 + 0.04, wood);
    if (k === n) break;
    let xx = -w / 2 + 0.12, i = 0;
    while (xx < w / 2 - 0.3) { const hh = hash(seed * 13 + k, i); const bw = 0.18 + hh * 0.16, bh = 0.22 + hash(i, seed + k) * 0.24; if (xx + bw > w / 2 - 0.1) break; vbox(g, xx, xx + bw, yy + 0.03, yy + 0.03 + bh, -d / 2 + 0.1, d / 2 - 0.08, PR[(i + k + seed) % PR.length]); xx += bw + 0.05; i++; }
  }
  return g;
}

// ---------- 薬局（病院の近く。白い壁・緑のタイルの腰壁・ガラスの店先と自動ドア・緑のひさし・屋上と角に立体の緑の十字・店内の棚） ----------
function makePharmacy(C) {
  const G = groupAt(C);
  const W2 = 6, D2 = 4.5, B = 0.4, HW = 5.2, T = 0.35;
  const WALL = 0xf4f2ea, TILE = 0x5fa883, TRIM = 0xdfe7e2, STONE = 0xa9a49a, GREEN = 0x1f9e4f, DARK = 0x3a434c, FR = 0xaeb8be;
  vbox(G, -W2 - 0.35, W2 + 0.35, 0, B, -D2 - 0.35, D2 + 0.35, STONE);                       // 土台
  vbox(G, -W2 - 0.45, W2 + 0.45, 0, 0.12, -D2 - 0.45, D2 + 0.45, 0x8f8a80);                  // 土台の下の段
  vbox(G, -W2 + T, W2 - T, B, B + 0.05, -D2 + T, D2 - 0.2, 0xe8e4da);                        // 床
  vbox(G, -W2, W2, B, HW, -D2, -D2 + T, WALL);                                                // うしろの壁
  for (const s of [-1, 1]) vbox(G, s * W2, s * (W2 - T), B, HW, -D2, D2, WALL);              // 左右の壁
  vbox(G, -W2, W2, 3.7, HW, D2 - T, D2, WALL);                                                // 店先の上の壁
  // 腰壁（タイル・外へ出っぱる）と、その上の見切り
  vbox(G, -W2 - 0.12, W2 + 0.12, B, 1.4, -D2 - 0.12, -D2, TILE); vbox(G, -W2 - 0.18, W2 + 0.18, 1.4, 1.52, -D2 - 0.18, -D2, TRIM);
  for (const s of [-1, 1]) { vbox(G, s * W2, s * (W2 + 0.12), B, 1.4, -D2 - 0.12, D2, TILE); vbox(G, s * W2, s * (W2 + 0.18), 1.4, 1.52, -D2 - 0.18, D2, TRIM); }
  // 帯（ひさしの下）・四すみの柱・屋根のふち（軒の出）・屋上の低い壁と笠木
  vbox(G, -W2 - 0.16, W2 + 0.16, 3.5, 3.7, -D2 - 0.16, D2 + 0.16, TRIM);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) vbox(G, sx * W2 - 0.32, sx * W2 + 0.32, B, HW, sz * D2 - 0.32, sz * D2 + 0.32, TRIM);
  vbox(G, -W2 - 0.45, W2 + 0.45, HW, HW + 0.32, -D2 - 0.45, D2 + 0.45, TRIM);
  vbox(G, -W2 - 0.5, W2 + 0.5, HW + 0.32, HW + 0.4, -D2 - 0.5, D2 + 0.5, 0xc9d2cc);
  parapet(G, -W2 - 0.2, W2 + 0.2, -D2 - 0.2, D2 + 0.2, HW + 0.4, 0.6, WALL, TRIM);
  for (let k = 0; k < 4; k++) gbox(G, -4.5 + k * 3, -3.3 + k * 3, HW - 0.06, HW, -2.5, 1.5, 0xfffbe8, 0.5); // 天井の灯り
  // 店先：けこみ板・ガラス・桟・自動ドア
  const MUL = [-W2 + 0.32, -3.7, 3.7, W2 - 0.32];
  for (const s of [-1, 1]) {
    vbox(G, s * 1.95, s * (W2 - 0.3), B, B + 0.5, D2 - 0.24, D2 - 0.04, DARK);
    gpane(G, s * 1.95, s * (W2 - 0.3), B + 0.5, 3.5, D2 - 0.16, D2 - 0.1);
    vbox(G, s * 1.95, s * (W2 - 0.3), 2.55, 2.68, D2 - 0.2, D2 + 0.06, FR);                  // 横の桟
  }
  for (const x of MUL) vbox(G, x - 0.09, x + 0.09, B, 3.5, D2 - 0.22, D2 + 0.08, FR);
  { // 自動ドア：厚い枠・ガラス 2 枚（縦のふち・取っ手）・上のセンサー
    for (const s of [-1, 1]) { vbox(G, s * 1.85, s * 2.05, B, 3.5, D2 - 0.3, D2 + 0.12, FR); gpane(G, s * 0.03, s * 1.8, B + 0.04, 3.1, D2 - 0.2, D2 - 0.14); vbox(G, s * 0.03, s * 0.12, B + 0.04, 3.1, D2 - 0.22, D2 - 0.1, 0x9aa3ab); vbox(G, s * 1.72, s * 1.82, B + 0.04, 3.1, D2 - 0.22, D2 - 0.1, 0x9aa3ab); vbox(G, s * 0.25, s * 0.32, 1.3, 2.3, D2 - 0.1, D2 - 0.02, 0xd0d4d8); }
    vbox(G, -2.05, 2.05, 3.1, 3.5, D2 - 0.3, D2 + 0.12, FR); vbox(G, -0.32, 0.32, 3.18, 3.36, D2 + 0.12, D2 + 0.26, 0x40464e);
  }
  // ひさし（緑の板・前の垂れ・白い筋・下の腕木）
  vbox(G, -W2 - 0.2, W2 + 0.2, 3.72, 3.92, D2, D2 + 1.8, GREEN);
  vbox(G, -W2 - 0.25, W2 + 0.25, 3.42, 3.98, D2 + 1.8, D2 + 1.96, 0x17803f);
  vbox(G, -W2 - 0.26, W2 + 0.26, 3.6, 3.7, D2 + 1.96, D2 + 1.99, 0xffffff);
  for (const x of [-(W2 - 0.6), 0, W2 - 0.6]) vbox(G, x - 0.06, x + 0.06, 3.55, 3.72, D2, D2 + 1.7, 0x6a737a); // ひさしの腕木
  for (const x of [-4, 0, 4]) gbox(G, x - 0.45, x + 0.45, 3.68, 3.72, D2 + 0.6, D2 + 1.2, 0xfffbe8, 0.5);
  // 札「薬局」（字を浮かせる）と、屋上の大きな十字・角の袖看板の十字
  const sg = raisedSign(G, '薬局', 4.6, 1.0, { bg: 0xffffff, frame: GREEN, fg: 0x1a8a44, side: 0x0f5a2c }, 0, 4.6, D2);
  { const cz = D2 - 1.4, cy = HW + 0.4 + 0.75 + 1.45;
    for (const s of [-1, 1]) vbox(G, s * 0.9 - 0.12, s * 0.9 + 0.12, HW + 0.4, cy - 0.6, cz - 0.4, cz - 0.16, 0x7d868e);
    vbox(G, -1.5, 1.5, cy - 0.78, cy - 0.6, cz - 0.44, cz - 0.12, 0x7d868e);
    vbox(G, -0.18, 0.18, cy - 0.6, cy + 1.3, cz - 0.36, cz - 0.12, 0x7d868e);
    cross3d(G, 0, cy, cz - 0.12, 2.9, GREEN); }
  { const bx = W2 + 0.32, by = 3.0, bz = D2 + 0.05; // 角の柱から横へ出した袖看板（両面）
    vbox(G, bx, bx + 0.6, by + 1.0, by + 1.12, bz - 0.06, bz + 0.06, 0x7d868e); vbox(G, bx, bx + 0.6, by - 1.0, by - 0.88, bz - 0.06, bz + 0.06, 0x7d868e);
    const bl = new THREE.Group(); bl.position.set(bx + 1.6, by, bz); G.add(bl);
    vbox(bl, -1.0, 1.0, -1.15, 1.15, -0.16, 0.16, 0xffffff);
    for (const ry of [0, Math.PI]) { const f = new THREE.Group(); f.rotation.y = ry; bl.add(f); cross3d(f, 0, 0, 0.16, 1.6, GREEN, 0xe8f4ec); } }
  // 横の窓（高い所）・うしろの扉と室外機
  for (const s of [-1, 1]) for (const z of [-2.4, 0.9]) framedWin(G, s * W2, 2.95, z, s * Math.PI / 2, 1.6, 0.8, { frame: TRIM });
  { vbox(G, 2.6, 4.2, B, 3.0, -D2 - 0.06, -D2 - 0.02, 0x7a8288); vbox(G, 2.45, 4.35, 3.0, 3.18, -D2 - 0.25, -D2, TRIM); for (const x of [2.45, 4.2]) vbox(G, x, x + 0.15, B, 3.0, -D2 - 0.16, -D2, TRIM);
    vbox(G, -3.8, -2.2, 0, 1.1, -D2 - 1.05, -D2 - 0.4, 0xe6e8ea); const fan = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.38, 0.08, 16), mat(0x5a6068)); fan.rotation.x = Math.PI / 2; fan.position.set(-3.0, 0.55, -D2 - 1.07); G.add(fan); }
  // 店内：うしろの壁ぞいの棚 4 つ・まん中の背の低い棚 2 列・会計の台
  for (let k = 0; k < 4; k++) shelfUnit(G, -4.05 + k * 2.7, B + 0.05, -D2 + T + 0.36, 0, 2.5, 0.7, 2.6, 4, k + 1);
  for (const [x, sd] of [[-3.0, 5], [-0.2, 6]]) for (const ry of [Math.PI / 2, -Math.PI / 2]) shelfUnit(G, x + (ry > 0 ? 0.36 : -0.36), B + 0.05, -0.9, ry, 3.2, 0.7, 1.6, 3, sd + (ry > 0 ? 0 : 3));
  vbox(G, 2.6, 5.3, B + 0.05, B + 1.15, 0.2, 1.3, 0x5fa883); vbox(G, 2.5, 5.4, B + 1.15, B + 1.27, 0.1, 1.4, 0xf4f2ea);
  vbox(G, 3.5, 4.2, B + 1.27, B + 1.75, 0.45, 0.95, 0x3a434c); vbox(G, 3.55, 4.15, B + 1.5, B + 1.7, 0.95, 0.98, 0x7fd0ff);
  // 入口の段と植えこみ 2 つ
  vbox(G, -2.3, 2.3, 0, 0.2, D2 + 0.35, D2 + 1.0, STONE);
  for (const s of [-1, 1]) {
    const P = new THREE.Group(); P.position.set(s * 4.3, 0, D2 + 1.25); G.add(P);
    vbox(P, -0.9, 0.9, 0, 0.7, -0.4, 0.4, 0xb9b3a6); vbox(P, -0.98, 0.98, 0.7, 0.82, -0.48, 0.48, 0x9d978a);
    for (let k = 0; k < 3; k++) { const b = new THREE.Mesh(new THREE.SphereGeometry(0.42, 10, 8), mat(k === 1 ? 0x4f9a3a : 0x5fae45)); b.position.set(-0.5 + k * 0.5, 1.0, 0); b.scale.set(1, 0.8, 0.85); b.castShadow = b.receiveShadow = true; P.add(b); }
  }
  solidW(C, -W2 - 0.5, W2 + 0.5, -D2 - 1.1, D2 + 1.0, 'shop'); solidW(C, -5.3, 5.3, D2 + 0.8, D2 + 1.75, 'planter');
  solidW(C, W2 + 0.3, W2 + 2.7, D2 - 0.2, D2 + 0.3, 'sign');
  mergeStatic(G);
  return { group: G, sign: sg };
}

// ---------- ゲームセンター（紺の壁にネオンの縁・張り出した柱・入口のひさしと電球・屋上の大きな看板・中にクレーンゲームと筐体） ----------
function makeArcade(C) {
  const G = groupAt(C);
  const W2 = 8, D2 = 5.5, B = 0.35, HW = 6.2, T = 0.4;
  const WALL = 0x2b2550, RIB = 0x40367a, BAND = 0x51459a, TRIM = 0x6f60c0, PINK = 0xff3fae, CYAN = 0x36e2ff, YEL = 0xffd23a, STEEL = 0x7d868e;
  vbox(G, -W2 - 0.3, W2 + 0.3, 0, B, -D2 - 0.3, D2 + 0.3, 0x5a5766);
  vbox(G, -W2 + T, W2 - T, B, B + 0.04, -D2 + T, D2 - 0.2, 0x2e2a44);
  for (let i = 0; i < 7; i++) for (let j = 0; j < 5; j++) if ((i + j) % 2) vbox(G, -W2 + T + i * 2.17, -W2 + T + (i + 1) * 2.17, B + 0.04, B + 0.05, -D2 + T + j * 2.0, -D2 + T + (j + 1) * 2.0, 0x463f6a);
  vbox(G, -W2, W2, B, HW, -D2, -D2 + T, WALL);
  for (const s of [-1, 1]) vbox(G, s * W2, s * (W2 - T), B, HW, -D2, D2, WALL);
  for (const s of [-1, 1]) vbox(G, s * W2, s * 5.6, B, HW, D2 - T, D2, WALL);     // 店先の左右の壁
  vbox(G, -5.6, 5.6, 3.9, HW, D2 - T, D2, WALL);                                    // 店先の上の壁
  // 壁の縦の柱（出っぱり）・帯・屋根のふち・低い壁と笠木
  for (const s of [-1, 1]) for (let k = 0; k < 4; k++) { const z = -D2 + 1.0 + k * 3.0; vbox(G, s * W2, s * (W2 + 0.24), B, HW, z - 0.28, z + 0.28, RIB); }
  for (let k = 0; k < 5; k++) { const x = -6 + k * 3; vbox(G, x - 0.28, x + 0.28, B, HW, -D2 - 0.24, -D2, RIB); }
  vbox(G, -W2 - 0.3, W2 + 0.3, 3.9, 4.15, -D2 - 0.3, D2 - 0.3, BAND);
  for (const s of [-1, 1]) { vbox(G, s * (W2 + 0.05) - 0.4, s * (W2 + 0.05) + 0.4, B, HW, D2 - 0.4, D2 + 0.3, RIB); vbox(G, s * 5.6 - 0.3, s * 5.6 + 0.3, B, HW, D2 - 0.4, D2 + 0.25, RIB); }
  vbox(G, -W2 - 0.45, W2 + 0.45, HW, HW + 0.36, -D2 - 0.45, D2 + 0.45, TRIM);
  parapet(G, -W2 - 0.2, W2 + 0.2, -D2 - 0.2, D2 + 0.2, HW + 0.36, 0.55, WALL, TRIM);
  // ネオン：屋根のふちの前と横（ピンク）・店先の柱（水色）・帯の前（水色）
  gbox(G, -W2 - 0.46, W2 + 0.46, HW + 0.12, HW + 0.24, D2 + 0.45, D2 + 0.53, PINK, 1.0);
  for (const s of [-1, 1]) { gbox(G, s * (W2 + 0.45), s * (W2 + 0.53), HW + 0.12, HW + 0.24, -D2 - 0.45, D2 + 0.45, PINK, 1.0);
    for (const x of [s * 5.6, s * (W2 + 0.05)]) gbox(G, x - 0.06, x + 0.06, B + 0.3, HW - 0.2, D2 + 0.25, D2 + 0.33, CYAN, 1.0); }
  gbox(G, -5.3, 5.3, 3.8, 3.88, D2 + 0.24, D2 + 0.3, CYAN, 1.0);
  vbox(G, -5.3, 5.3, 3.7, 3.9, D2 - 0.4, D2 + 0.24, BAND);
  for (let k = 0; k < 6; k++) gbox(G, -6 + k * 2.4, -5 + k * 2.4, HW - 0.05, HW, -3.5, 3.5, 0xeef4ff, 0.45);
  // 店先：けこみ・ガラス（左右）・桟。入口（まん中）は開いた引き戸
  for (const s of [-1, 1]) {
    vbox(G, s * 2.0, s * 5.3, B, B + 0.45, D2 - 0.25, D2 - 0.05, 0x1d1a30);
    gpane(G, s * 2.0, s * 5.3, B + 0.45, 3.7, D2 - 0.16, D2 - 0.1);
    for (const x of [s * 2.0, s * 3.65, s * 5.3]) vbox(G, x - 0.08, x + 0.08, B, 3.7, D2 - 0.22, D2 + 0.06, 0xb9c0c8);
    gpane(G, s * 2.0, s * 3.75, B + 0.03, 3.4, D2 - 0.42, D2 - 0.36); vbox(G, s * 2.0, s * 2.1, B + 0.03, 3.4, D2 - 0.44, D2 - 0.34, 0xb9c0c8); // 開けた戸（ガラスのうしろへ寄せた）
  }
  vbox(G, -2.1, 2.1, 3.4, 3.7, D2 - 0.4, D2 + 0.1, 0xb9c0c8);
  // 入口のひさし：板・前の垂れ（ピンク）・電球の列・2 本の細い柱
  vbox(G, -3.4, 3.4, 3.45, 3.7, D2, D2 + 2.0, 0x3a2f6e);
  vbox(G, -3.5, 3.5, 3.2, 3.78, D2 + 2.0, D2 + 2.18, 0xe23d8a);
  for (const s of [-1, 1]) vbox(G, s * 3.4, s * 3.58, 3.2, 3.78, D2, D2 + 2.18, 0xe23d8a);
  for (let k = 0; k <= 16; k++) gbox(G, -3.3 + k * 0.4125 - 0.07, -3.3 + k * 0.4125 + 0.07, 3.38, 3.52, D2 + 2.18, D2 + 2.3, YEL, 1.0);
  for (const s of [-1, 1]) for (let k = 0; k <= 4; k++) gbox(G, s * 3.58, s * 3.7, 3.38, 3.52, D2 + 0.2 + k * 0.45 - 0.07, D2 + 0.2 + k * 0.45 + 0.07, YEL, 1.0);
  for (const s of [-1, 1]) { cyl(G, 0.09, 3.45, 0xd8dce2, s * 3.1, 0, D2 + 1.8, 10); cyl(G, 0.18, 0.12, 0x9aa0a6, s * 3.1, 0, D2 + 1.8, 12); }
  // 店先の上の壁：くぼんだ枠の板・ネオンの縁・星の灯り（字は無し。看板は屋上だけ）
  vbox(G, -4.4, 4.4, 4.3, 5.8, D2, D2 + 0.14, 0x3d3470); vbox(G, -4.1, 4.1, 4.55, 5.55, D2 + 0.14, D2 + 0.18, 0x17132e);
  for (const [x0, x1, y0, y1] of [[-4.4, 4.4, 5.8, 5.9], [-4.4, 4.4, 4.2, 4.3], [-4.5, -4.4, 4.2, 5.9], [4.4, 4.5, 4.2, 5.9]]) gbox(G, x0, x1, y0, y1, D2, D2 + 0.24, CYAN, 1.0);
  for (let k = 0; k < 7; k++) { const x = -3.3 + k * 1.1, y = 5.05 + (k % 2 ? 0.2 : -0.2); gbox(G, x - 0.22, x + 0.22, y - 0.07, y + 0.07, D2 + 0.18, D2 + 0.3, [PINK, YEL, CYAN][k % 3], 1.0); gbox(G, x - 0.07, x + 0.07, y - 0.22, y + 0.22, D2 + 0.18, D2 + 0.3, [PINK, YEL, CYAN][k % 3], 1.0); }
  // 屋上の大きな看板：脚 3 本・ななめの支え・うしろの横の骨・電球・光る字
  const RY = HW + 0.36, SY = RY + 0.55 + 0.14 + 1.7, SW = 13.2, SH = 2.8, SZ = 1.6;
  for (const x of [-5, 0, 5]) {
    vbox(G, x - 0.15, x + 0.15, RY, SY - SH / 2 + 0.2, SZ - 0.55, SZ - 0.25, STEEL);
    const br = new THREE.Mesh(new THREE.BoxGeometry(0.14, 2.6, 0.14), mat(STEEL)); br.position.set(x, RY + 1.0, SZ - 1.3); br.rotation.x = 0.62; br.castShadow = true; G.add(br);
    vbox(G, x - 0.22, x + 0.22, RY, RY + 0.12, SZ - 2.45, SZ - 0.2, 0x5d646b);
  }
  for (const y of [SY - SH / 2 + 0.3, SY, SY + SH / 2 - 0.3]) vbox(G, -SW / 2 + 0.3, SW / 2 - 0.3, y - 0.08, y + 0.08, SZ - 0.45, SZ - 0.25, STEEL);
  const rs = raisedSign(G, 'ゲームセンター', SW, SH, { bg: 0x1b1638, frame: PINK, frameGlow: true, fg: 0xff7ad0, side: 0x7a1050, glow: true, depth: 0.35, fw: 0.2 }, 0, SY, SZ - 0.25);
  for (let k = 0; k <= 24; k++) gbox(G, -SW / 2 + 0.3 + k * (SW - 0.6) / 24 - 0.08, -SW / 2 + 0.3 + k * (SW - 0.6) / 24 + 0.08, SY - SH / 2 - 0.28, SY - SH / 2 - 0.12, SZ + 0.1, SZ + 0.26, YEL, 1.0);
  vbox(G, -SW / 2 - 0.1, SW / 2 + 0.1, SY - SH / 2 - 0.12, SY - SH / 2, SZ - 0.3, SZ + 0.3, STEEL);
  // 中：クレーンゲーム 4 台（店先から見える所）
  const crane = (x, z, col) => {
    const g = new THREE.Group(); g.position.set(x, B + 0.04, z); G.add(g);
    vbox(g, -0.7, 0.7, 0, 1.1, -0.7, 0.7, col); vbox(g, -0.76, 0.76, 1.08, 1.2, -0.76, 0.76, 0xe8e8f0);
    vbox(g, -0.3, 0.3, 0.3, 0.8, 0.7, 0.74, 0x1a1a22); vbox(g, -0.36, 0.36, 0.8, 0.86, 0.7, 0.8, 0xe8e8f0);
    vbox(g, 0.2, 0.55, 0.95, 1.05, 0.7, 0.92, 0x30303a); const btn = gbox(g, 0.3, 0.45, 1.05, 1.1, 0.75, 0.86, 0xff4040, 0.8);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) vbox(g, sx * 0.7 - 0.05, sx * 0.7 + 0.05, 1.2, 2.85, sz * 0.7 - 0.05, sz * 0.7 + 0.05, 0xd8d8e0);
    gpane(g, -0.66, 0.66, 1.2, 2.85, -0.66, 0.66);
    const PZ = [0xff8ab0, 0xffd35a, 0x8ad0ff, 0xb08aff, 0xffffff, 0x9ae08a];
    for (let k = 0; k < 7; k++) { const b = new THREE.Mesh(new THREE.SphereGeometry(0.17, 10, 8), mat(PZ[(((k + Math.round(x)) % PZ.length) + PZ.length) % PZ.length])); b.position.set(-0.4 + (k % 4) * 0.27, 1.36 + (k > 3 ? 0.18 : 0), -0.3 + (k % 3) * 0.28); b.castShadow = true; g.add(b); }
    vbox(g, -0.6, 0.6, 2.7, 2.78, -0.04, 0.04, 0xb0b0b8); vbox(g, -0.02, 0.02, 2.2, 2.7, -0.02, 0.02, 0x9a9aa4);
    vbox(g, -0.14, 0.14, 2.1, 2.22, -0.14, 0.14, 0xc8c8d0); for (const a of [0, 2.09, 4.19]) vbox(g, Math.cos(a) * 0.14 - 0.03, Math.cos(a) * 0.14 + 0.03, 1.85, 2.1, Math.sin(a) * 0.14 - 0.03, Math.sin(a) * 0.14 + 0.03, 0xc8c8d0);
    gbox(g, -0.76, 0.76, 2.85, 3.3, -0.76, 0.76, col, 0.55); vbox(g, -0.8, 0.8, 3.3, 3.38, -0.8, 0.8, 0xe8e8f0);
    return btn;
  };
  [[-4.6, 0xff5fa0], [-2.95, 0x36c0ff], [2.95, 0xffb030], [4.6, 0x7ad04a]].forEach(([x, c]) => crane(x, D2 - 1.75, c));
  // 中：うしろの壁ぞいの筐体 5 台（光る画面・枠・操作台・上の看板）
  const SCR = [0x40c0ff, 0xff5a8a, 0x7aff7a, 0xffd040, 0xb080ff];
  for (let k = 0; k < 5; k++) {
    const g = new THREE.Group(); g.position.set(-5.2 + k * 2.6, B + 0.04, -D2 + T + 0.75); G.add(g);
    const col = [0x2a2a3a, 0x3a1f4a, 0x1f2f4a][k % 3];
    vbox(g, -0.65, 0.65, 0, 2.45, -0.7, 0.45, col);
    vbox(g, -0.65, 0.65, 0.9, 1.15, 0.45, 0.95, col); vbox(g, -0.6, 0.6, 1.15, 1.2, 0.45, 0.9, 0x111118);
    cyl(g, 0.04, 0.22, 0x222, -0.25, 1.2, 0.68, 8); const ball = new THREE.Mesh(new THREE.SphereGeometry(0.08, 8, 6), mat(0xd02a2a)); ball.position.set(-0.25, 1.46, 0.68); g.add(ball);
    for (let b = 0; b < 3; b++) gbox(g, 0.05 + b * 0.18, 0.15 + b * 0.18, 1.2, 1.25, 0.62, 0.74, [0xff4040, 0x40a0ff, 0xffd040][b], 0.8);
    vbox(g, -0.65, 0.65, 1.2, 1.36, 0.3, 0.45, col); vbox(g, -0.65, 0.65, 2.1, 2.45, 0.3, 0.6, col);
    vbox(g, -0.65, -0.5, 1.36, 2.1, 0.3, 0.48, 0x15151c); vbox(g, 0.5, 0.65, 1.36, 2.1, 0.3, 0.48, 0x15151c);
    gbox(g, -0.5, 0.5, 1.4, 2.06, 0.3, 0.36, SCR[k], 0.85);
    gbox(g, -0.6, 0.6, 2.18, 2.4, 0.6, 0.64, SCR[(k + 2) % 5], 0.9);
  }
  // 横の非常口（出っぱった枠と庇）
  { vbox(G, W2, W2 + 0.06, B, 2.9, -2.6, -1.2, 0x5a6068); vbox(G, W2, W2 + 0.2, 2.9, 3.05, -2.75, -1.05, TRIM); for (const z of [-2.75, -1.2]) vbox(G, W2, W2 + 0.2, B, 2.9, z, z + 0.15, TRIM);
    vbox(G, W2, W2 + 0.9, 3.15, 3.3, -2.9, -0.9, BAND); gbox(G, W2 + 0.06, W2 + 0.1, 3.4, 3.7, -2.2, -1.6, 0x3aff7a, 0.8); }
  solidW(C, -W2 - 0.5, W2 + 1.0, -D2 - 0.5, D2 + 0.4, 'shop');
  for (const s of [-1, 1]) solidW(C, s * 3.1 - 0.25, s * 3.1 + 0.25, D2 + 1.55, D2 + 2.05, 'pillar');
  mergeStatic(G);
  return { group: G, roofSign: rs };
}

// ---------- 動物（動物園。簡単な立体。正面は +z・足もとが 0） ----------
function makeGiraffe(sc) {
  const g = new THREE.Group(), Y = 0xe8b04a, S = 0x8a4a1c, L = 0xf3e3b8, HOOF = 0x3a2a1c;
  const R = new THREE.Group(); R.scale.setScalar(sc); g.add(R);
  const legs = [];
  for (const [lx, lz] of [[-0.42, 1.0], [0.42, 1.0], [-0.42, -1.0], [0.42, -1.0]]) {
    const p = new THREE.Group(); p.position.set(lx, 3.0, lz); R.add(p);
    vbox(p, -0.16, 0.16, -2.75, 0, -0.16, 0.16, Y); vbox(p, -0.2, 0.2, -3.0, -2.75, -0.2, 0.2, HOOF); vbox(p, -0.2, 0.2, -1.7, -1.42, -0.2, 0.2, 0xd9a03e);
    legs.push(p);
  }
  vbox(R, -0.62, 0.62, 2.85, 4.25, -1.35, 1.35, Y); vbox(R, -0.55, 0.55, 4.25, 4.45, -0.6, 1.3, Y);
  for (let i = 0; i < 10; i++) { const s = i % 2 ? 1 : -1, z = -1.05 + (i >> 1) * 0.5, y = 3.2 + ((i * 7) % 3) * 0.32; vbox(R, s * 0.62, s * 0.69, y, y + 0.3, z, z + 0.32, S); }
  for (let i = 0; i < 4; i++) vbox(R, -0.3 + (i % 2) * 0.3, -0.05 + (i % 2) * 0.3, 4.25, 4.3, -1.1 + i * 0.6, -0.8 + i * 0.6, S);
  vbox(R, -0.06, 0.06, 2.7, 4.1, -1.42, -1.35, Y); vbox(R, -0.11, 0.11, 2.45, 2.75, -1.45, -1.33, HOOF);
  const neck = new THREE.Group(); neck.position.set(0, 4.0, 1.05); neck.rotation.x = 0.42; R.add(neck);
  vbox(neck, -0.3, 0.3, 0, 3.4, -0.32, 0.32, Y); vbox(neck, -0.08, 0.08, 0.2, 3.3, -0.44, -0.32, S);
  for (let i = 0; i < 5; i++) { const s = i % 2 ? 1 : -1; vbox(neck, s * 0.3, s * 0.36, 0.5 + i * 0.55, 0.8 + i * 0.55, -0.15, 0.15, S); }
  const head = new THREE.Group(); head.position.set(0, 3.35, 0); head.rotation.x = -0.42; neck.add(head);
  vbox(head, -0.3, 0.3, -0.2, 0.36, -0.3, 0.9, Y); vbox(head, -0.25, 0.25, -0.26, 0.2, 0.9, 1.25, L);
  for (const s of [-1, 1]) { vbox(head, s * 0.12 - 0.06, s * 0.12 + 0.06, 0.36, 0.72, -0.15, -0.03, Y); vbox(head, s * 0.12 - 0.09, s * 0.12 + 0.09, 0.72, 0.84, -0.18, 0.0, HOOF);
    vbox(head, s * 0.3, s * 0.52, 0.18, 0.3, -0.25, -0.1, Y); vbox(head, s * 0.3, s * 0.33, 0.05, 0.17, 0.3, 0.45, 0x1a1a1a); }
  g.userData = { legs, neck, head, kind: 'giraffe' };
  return g;
}
function makeElephant(sc) {
  const g = new THREE.Group(), GR = 0x8f9499, DK = 0x767b80, IV = 0xf2ede0;
  const R = new THREE.Group(); R.scale.setScalar(sc); g.add(R);
  const legs = [];
  for (const [lx, lz] of [[-0.72, 1.0], [0.72, 1.0], [-0.72, -1.15], [0.72, -1.15]]) {
    const p = new THREE.Group(); p.position.set(lx, 1.7, lz); R.add(p);
    const m = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.46, 1.7, 12), mat(GR)); m.position.y = -0.85; m.castShadow = true; p.add(m);
    for (const a of [-0.5, 0, 0.5]) vbox(p, Math.sin(a) * 0.42 - 0.08, Math.sin(a) * 0.42 + 0.08, -1.7, -1.55, Math.cos(a) * 0.4 - 0.04, Math.cos(a) * 0.4 + 0.06, IV);
    legs.push(p);
  }
  vbox(R, -1.15, 1.15, 1.35, 3.5, -1.85, 1.55, GR); vbox(R, -1.0, 1.0, 3.5, 3.8, -1.45, 1.2, GR); vbox(R, -1.2, 1.2, 1.6, 3.2, -1.9, -1.6, DK);
  vbox(R, -0.05, 0.05, 1.9, 3.1, -1.95, -1.88, DK); vbox(R, -0.1, 0.1, 1.75, 1.95, -1.98, -1.86, 0x3a3a3a);
  const head = new THREE.Group(); head.position.set(0, 3.0, 1.55); R.add(head);
  vbox(head, -0.85, 0.85, -0.7, 0.85, 0, 1.15, GR); vbox(head, -0.7, 0.7, 0.85, 1.05, 0.1, 0.95, GR);
  for (const s of [-1, 1]) { vbox(head, s * 0.5 - 0.08, s * 0.5 + 0.08, 0.15, 0.3, 1.15, 1.2, 0x1a1a1a); vbox(head, s * 0.42 - 0.08, s * 0.42 + 0.08, -0.65, -0.5, 1.0, 1.6, IV); }
  const ears = [];
  for (const s of [-1, 1]) { const e = new THREE.Group(); e.position.set(s * 0.85, 0.2, 0.35); head.add(e); vbox(e, 0, s * 0.14, -0.95, 0.75, -1.25, 0.05, DK); vbox(e, 0, s * 0.18, -0.75, 0.55, -1.05, -0.15, 0xb88a8a); ears.push(e); }
  const trunk = []; let par = head, y0 = -0.55, z0 = 0.85;
  for (let k = 0; k < 4; k++) { const t = new THREE.Group(); t.position.set(0, y0, z0); par.add(t); const w = 0.32 - k * 0.05; vbox(t, -w, w, -0.62, 0.05, -w, w, GR); trunk.push(t); par = t; y0 = -0.6; z0 = 0; }
  g.userData = { legs, head, ears, trunk, kind: 'elephant' };
  return g;
}
function makePenguin(sc) {
  const g = new THREE.Group(), BK = 0x22252c, WH = 0xf6f4ee, OR = 0xf29a24;
  const R = new THREE.Group(); R.scale.setScalar(sc); g.add(R);
  vbox(R, -0.3, 0.3, 0.12, 1.05, -0.26, 0.26, BK); vbox(R, -0.22, 0.22, 0.18, 0.92, 0.26, 0.32, WH);
  const head = new THREE.Group(); head.position.set(0, 1.05, 0); R.add(head);
  vbox(head, -0.24, 0.24, 0, 0.42, -0.22, 0.22, BK); vbox(head, -0.16, 0.16, 0.06, 0.3, 0.22, 0.26, WH);
  vbox(head, -0.06, 0.06, 0.12, 0.22, 0.26, 0.45, OR);
  for (const s of [-1, 1]) vbox(head, s * 0.24, s * 0.27, 0.22, 0.3, 0.05, 0.13, 0x111111);
  const fl = [];
  for (const s of [-1, 1]) { const f = new THREE.Group(); f.position.set(s * 0.3, 0.92, 0); R.add(f); vbox(f, 0, s * 0.07, -0.6, 0, -0.14, 0.14, BK); fl.push(f); }
  for (const s of [-1, 1]) vbox(R, s * 0.13 - 0.09, s * 0.13 + 0.09, 0, 0.12, -0.08, 0.2, OR);
  g.userData = { head, fl, body: R, kind: 'penguin' };
  return g;
}
function makeMonkey(sc, sitting = true) {
  const g = new THREE.Group(), BR = 0x8a5a3a, FC = 0xe8b8a0, DK = 0x6a4228;
  const R = new THREE.Group(); R.scale.setScalar(sc); g.add(R);
  const legs = [], arms = [];
  if (sitting) {
    vbox(R, -0.28, 0.28, 0.12, 0.8, -0.24, 0.2, BR); vbox(R, -0.2, 0.2, 0.2, 0.65, 0.2, 0.24, FC);
    for (const s of [-1, 1]) { vbox(R, s * 0.16 - 0.11, s * 0.16 + 0.11, 0, 0.2, -0.15, 0.42, BR); vbox(R, s * 0.18 - 0.1, s * 0.18 + 0.1, 0, 0.08, 0.42, 0.56, FC);
      const a = new THREE.Group(); a.position.set(s * 0.33, 0.72, 0); R.add(a); vbox(a, -0.08, 0.08, -0.5, 0, -0.08, 0.08, BR); a.rotation.x = -0.5; arms.push(a); }
    const tl = new THREE.Group(); tl.position.set(0, 0.15, -0.24); R.add(tl); vbox(tl, -0.05, 0.05, -0.04, 0.05, -0.5, 0, BR); vbox(tl, -0.05, 0.05, 0, 0.4, -0.55, -0.45, BR);
    g.userData.tail = tl;
  } else {
    vbox(R, -0.24, 0.24, 0.55, 0.95, -0.45, 0.4, BR);
    for (const [lx, lz] of [[-0.18, 0.3], [0.18, 0.3], [-0.18, -0.32], [0.18, -0.32]]) { const p = new THREE.Group(); p.position.set(lx, 0.6, lz); R.add(p); vbox(p, -0.07, 0.07, -0.6, 0, -0.07, 0.07, BR); legs.push(p); }
    const tl = new THREE.Group(); tl.position.set(0, 0.85, -0.45); R.add(tl); vbox(tl, -0.05, 0.05, 0, 0.1, -0.55, 0, BR); vbox(tl, -0.05, 0.05, 0.1, 0.5, -0.6, -0.5, BR);
    g.userData.tail = tl;
  }
  const head = new THREE.Group(); head.position.set(0, sitting ? 0.8 : 0.95, sitting ? 0 : 0.42); R.add(head);
  vbox(head, -0.23, 0.23, 0, 0.42, -0.2, 0.2, BR); vbox(head, -0.17, 0.17, 0.04, 0.34, 0.2, 0.25, FC); vbox(head, -0.1, 0.1, 0.04, 0.14, 0.25, 0.32, FC);
  for (const s of [-1, 1]) { vbox(head, s * 0.23, s * 0.32, 0.18, 0.32, -0.05, 0.05, FC); vbox(head, s * 0.07 - 0.03, s * 0.07 + 0.03, 0.22, 0.28, 0.25, 0.27, 0x1a1a1a); }
  vbox(head, -0.2, 0.2, 0.36, 0.46, -0.18, 0.1, DK);
  Object.assign(g.userData, { head, legs, arms, kind: 'monkey' });
  return g;
}
const angD = (a, b) => { let d = (b - a) % (Math.PI * 2); if (d > Math.PI) d -= Math.PI * 2; if (d < -Math.PI) d += Math.PI * 2; return d; };
// だ円の上を歩く（進む向きを向く。向きは点の差から）。cx,cz：中心・rx,rz：半径・w：1 秒の角度
function ellipseWalker(A, obj, cx, cz, rx, rz, w, ph, y = 0) {
  return (t) => {
    const a = ph + t * w, x = cx + rx * Math.cos(a), z = cz + rz * Math.sin(a);
    const dx = -rx * Math.sin(a) * Math.sign(w), dz = rz * Math.cos(a) * Math.sign(w);
    obj.position.set(x, y, z); obj.rotation.y = Math.atan2(dx, dz);
    return a;
  };
}

// ---------- 動物園（入場ゲートと切符売り場、鉄の柵で囲み、まん中に十字の道。キリン・ゾウ・ペンギンの池・サル山の 4 つの囲い） ----------
//   正面（ゲート）は +z。道（土）は呼ぶ側で敷く：まん中の縦 x -3..3（z -19..23）と横 z -2..2（x -22..22）
function makeZoo(C) {
  const G = groupAt(C), A = groupAt(C); // A：動く動物（まとめない）
  const PI = Math.PI;
  const WOOD = 0x8a5a32, RAIL = 0xa8743e, CAP = 0x6a4626, STONE = 0xa9a49a, STONE2 = 0x938e84, IRON = 0x2f4a3a, STEEL = 0x7d868e;
  const ground = (x0, x1, z0, z1, hex) => { const m = new THREE.Mesh(new THREE.BoxGeometry(x1 - x0, 0.05, z1 - z0), new THREE.MeshLambertMaterial({ color: hex, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 })); m.position.set((x0 + x1) / 2, 0.035, (z0 + z1) / 2); m.receiveShadow = true; m.userData.keep = true; G.add(m); };
  // 木の柵：太い柱（頭に笠と玉）・厚い横木 n 本。開けたい所は open:[[a,b]]（その辺の上の位置）
  const woodFence = (ax, az, bx, bz, h, n, col = WOOD, rcol = RAIL) => {
    const len = Math.hypot(bx - ax, bz - az), m = Math.max(1, Math.round(len / 2.0));
    for (let k = 0; k <= m; k++) { const px = lerp(ax, bx, k / m), pz = lerp(az, bz, k / m); vbox(G, px - 0.16, px + 0.16, 0, h, pz - 0.16, pz + 0.16, col); vbox(G, px - 0.24, px + 0.24, h, h + 0.12, pz - 0.24, pz + 0.24, CAP); vbox(G, px - 0.1, px + 0.1, h + 0.12, h + 0.3, pz - 0.1, pz + 0.1, CAP); }
    for (let i = 0; i < n; i++) { const y = 0.45 + i * (h - 0.6) / Math.max(1, n - 1); vbox(G, Math.min(ax, bx) - 0.05, Math.max(ax, bx) + 0.05, y, y + 0.18, Math.min(az, bz) - 0.09, Math.max(az, bz) + 0.09, rcol); }
  };
  const woodRect = (x0, x1, z0, z1, h, n, col, rcol) => { woodFence(x0, z0, x1, z0, h, n, col, rcol); woodFence(x0, z1, x1, z1, h, n, col, rcol); woodFence(x0, z0, x0, z1, h, n, col, rcol); woodFence(x1, z0, x1, z1, h, n, col, rcol); };
  // 石の低い壁（笠木つき）の上に鉄の柵
  const wallFence = (ax, az, bx, bz) => {
    const x0 = Math.min(ax, bx), x1 = Math.max(ax, bx), z0 = Math.min(az, bz), z1 = Math.max(az, bz);
    vbox(G, x0 - 0.3, x1 + 0.3, 0, 0.18, z0 - 0.3, z1 + 0.3, STONE2); vbox(G, x0 - 0.22, x1 + 0.22, 0.18, 1.0, z0 - 0.22, z1 + 0.22, STONE); vbox(G, x0 - 0.3, x1 + 0.3, 1.0, 1.14, z0 - 0.3, z1 + 0.3, 0xc9c4b8);
    const len = Math.hypot(bx - ax, bz - az), m = Math.max(1, Math.round(len / 1.6));
    for (let k = 0; k <= m; k++) { const px = lerp(ax, bx, k / m), pz = lerp(az, bz, k / m); vbox(G, px - 0.08, px + 0.08, 1.14, 4.4, pz - 0.08, pz + 0.08, STEEL); vbox(G, px - 0.14, px + 0.14, 4.4, 4.5, pz - 0.14, pz + 0.14, 0x5d646b); }
    for (const y of [1.7, 2.6, 3.5, 4.28]) vbox(G, x0 - 0.04, x1 + 0.04, y, y + 0.1, z0 - 0.05, z1 + 0.05, STEEL);
  };
  const wallRect = (x0, x1, z0, z1) => { wallFence(x0, z0, x1, z0); wallFence(x0, z1, x1, z1); wallFence(x0, z0, x0, z1); wallFence(x1, z0, x1, z1); };
  const tick = [];
  // --- キリン（北西）：砂の地面・高い木の柵・まん中にアカシアの木・すみに干し草のかご ---
  { const x0 = -22, x1 = -3.5, z0 = -19, z1 = -2.6, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
    ground(x0, x1, z0, z1, 0xd9c08a); woodRect(x0, x1, z0, z1, 4.4, 6);
    cyl(G, 0.32, 5.8, 0x6a4626, cx, 0, cz, 8); for (const [a, l] of [[0.5, 1.6], [2.6, 1.4], [4.3, 1.5]]) { const b = new THREE.Mesh(new THREE.BoxGeometry(0.2, l, 0.2), mat(0x6a4626)); b.position.set(cx + Math.cos(a) * 0.45, 5.4, cz + Math.sin(a) * 0.45); b.rotation.set(Math.sin(a) * 0.7, 0, -Math.cos(a) * 0.7); b.castShadow = true; G.add(b); }
    for (const [dx, dz, r, y] of [[0, 0, 2.0, 6.0], [0.5, -0.3, 1.5, 6.5], [-0.6, 0.4, 1.2, 6.4]]) { const c = new THREE.Mesh(new THREE.CylinderGeometry(r, r * 0.9, 0.5, 10), mat(y > 6.2 ? 0x5fae45 : 0x4f9a3a)); c.position.set(cx + dx, y, cz + dz); c.castShadow = c.receiveShadow = true; G.add(c); }
    { const hx = x0 + 1.4, hz = z0 + 1.4; vbox(G, hx - 0.1, hx + 0.1, 0, 5.2, hz - 0.1, hz + 0.1, 0x6a4626); vbox(G, hx - 0.55, hx + 0.55, 5.2, 5.3, hz - 0.55, hz + 0.55, 0x6a4626); for (const s of [-1, 1]) { vbox(G, hx + s * 0.55 - 0.05, hx + s * 0.55 + 0.05, 5.3, 6.0, hz - 0.55, hz + 0.55, 0x8a6a40); vbox(G, hx - 0.55, hx + 0.55, 5.3, 6.0, hz + s * 0.55 - 0.05, hz + s * 0.55 + 0.05, 0x8a6a40); } vbox(G, hx - 0.48, hx + 0.48, 5.3, 5.85, hz - 0.48, hz + 0.48, 0xd8c060); }
    const big = makeGiraffe(1), small = makeGiraffe(0.72); A.add(big, small);
    const w1 = ellipseWalker(A, big, cx, cz, 4.3, 3.0, 0.16, 0), w2 = ellipseWalker(A, small, cx, cz, 4.3, 3.0, 0.16, PI);
    tick.push((t) => { for (const [gg, w, o] of [[big, w1, 0], [small, w2, 1.3]]) { w(t); const U = gg.userData, ph = t * 2.6 + o; U.legs.forEach((p, i) => { p.rotation.x = Math.sin(ph + (i === 0 || i === 3 ? 0 : PI)) * 0.28; }); U.neck.rotation.x = 0.42 + Math.sin(ph * 0.5) * 0.06; U.head.rotation.y = Math.sin(t * 0.7 + o) * 0.35; } });
    solidW(C, x0 - 0.3, x1 + 0.3, z0 - 0.3, z1 + 0.3, 'zoo');
  }
  // --- ゾウ（北東）：土の地面・石の壁＋鉄の柵・すみに段のある水場・まん中に干し草 ---
  { const x0 = 3.5, x1 = 22, z0 = -19, z1 = -2.6, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
    ground(x0, x1, z0, z1, 0xb99a6a); wallRect(x0, x1, z0, z1);
    const P = new THREE.Group(); P.position.set(x1 - 2.7, 0, z0 + 2.4); G.add(P);
    // 水場：外の縁（高い）・笠木・内の低い段・水（段々に下がる）
    flatOval(P, 0, 1.95, 1.55, 0, 0.6, STONE2, true); flatOval(P, 0, 2.05, 1.5, 0.6, 0.1, 0xc9c4b8, true);
    flatOval(P, 0, 1.55, 1.3, 0, 0.36, STONE, true); flatOval(P, 0, 1.3, 0, 0, 0.24, 0x3a8fc4);
    for (const [dx, dz, s] of [[0, 0, 1.0], [0.6, 0.3, 0.7], [-0.5, 0.4, 0.6]]) { const m = new THREE.Mesh(new THREE.ConeGeometry(0.7 * s, 0.9 * s, 8), mat(s > 0.8 ? 0xd8c060 : 0xc8b050)); m.position.set(cx + dx, 0.45 * s, cz + dz); m.castShadow = true; G.add(m); }
    const el = makeElephant(1); A.add(el);
    const w = ellipseWalker(A, el, cx, cz, 4.0, 2.8, -0.12, 1.0);
    tick.push((t) => { w(t); const U = el.userData, ph = t * 1.8; U.legs.forEach((p, i) => { p.rotation.x = Math.sin(ph + (i === 0 || i === 3 ? 0 : PI)) * 0.2; }); U.ears.forEach((e, i) => { e.rotation.y = (i ? -1 : 1) * (0.1 + Math.max(0, Math.sin(t * 1.3)) * 0.4); }); U.trunk.forEach((s, k) => { s.rotation.x = 0.12 + Math.sin(t * 1.1 - k * 0.6) * 0.18 * (k + 1) * 0.5; }); U.head.rotation.y = Math.sin(t * 0.5) * 0.12; });
    solidW(C, x0 - 0.35, x1 + 0.35, z0 - 0.35, z1 + 0.35, 'zoo');
  }
  // --- ペンギンの池（南西）：白い木の柵・段になった石の縁（外の高い縁・笠木・内の低い段）・水・まん中に段の岩の島 ---
  { const x0 = -22, x1 = -3.5, z0 = 2.6, z1 = 16, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, Ls = 3.5;
    ground(x0, x1, z0, z1, 0xd8d4c8);
    for (const [ax, az, bx, bz] of [[x0, z0, x1, z0], [x0, z1, x1, z1], [x0, z0, x0, z1]]) woodFence(ax, az, bx, bz, 4.2, 5, 0xf2efe6, 0xe2ded2);
    { // 道の側（東）は高いガラスの壁：下の石の帯・柱（頭に笠）・ガラス・上の横木
      vbox(G, x1 - 0.18, x1 + 0.18, 0, 0.32, z0, z1, STONE); const n = Math.round((z1 - z0) / 2.2);
      for (let k = 0; k <= n; k++) { const z = lerp(z0, z1, k / n); vbox(G, x1 - 0.1, x1 + 0.1, 0.32, 4.2, z - 0.1, z + 0.1, STEEL); vbox(G, x1 - 0.16, x1 + 0.16, 4.2, 4.3, z - 0.16, z + 0.16, 0x5d646b); }
      gpane(G, x1 - 0.03, x1 + 0.03, 0.32, 4.1, z0, z1); vbox(G, x1 - 0.08, x1 + 0.08, 4.04, 4.16, z0, z1, STEEL); }
    const P = new THREE.Group(); P.position.set(cx, 0, cz); G.add(P);
    // 池：外の壁（短い石の板を回して並べる。道の側の端は水の中が見えるガラス窓）・笠木・底・水（すける）
    const WT = 1.25, RM = 3.9, NSEG = 56;
    flatOval(P, Ls, 3.62, 0, 0, 0.04, 0x8fc6d8);
    for (let k = 0; k < NSEG; k++) {
      const q = ovalAt(Ls, RM, (k + 0.5) / NSEG), x = q.cx + RM * q.nx, z = RM * q.nz, yaw = Math.atan2(q.nx, q.nz), len = (4 * Ls + 2 * PI * RM) / NSEG * 1.08;
      const seg = new THREE.Group(); seg.position.set(x, 0, z); seg.rotation.y = yaw; P.add(seg);
      if (q.nx > 0.45) { vbox(seg, -len / 2, len / 2, 0, 0.28, -0.3, 0.3, STONE); gpane(seg, -len / 2, len / 2, 0.28, 1.5, -0.04, 0.04); if (k % 2) vbox(seg, len / 2 - 0.06, len / 2 + 0.06, 0.28, 1.5, -0.12, 0.12, STEEL); }
      else { vbox(seg, -len / 2, len / 2, 0, 1.5, -0.3, 0.3, k % 3 ? STONE : 0xb3ada2); vbox(seg, -len / 2, len / 2, 0.45, 0.55, 0.3, 0.36, 0xc9c4b8); }
    }
    flatOval(P, Ls, 4.32, 3.52, 1.5, 0.14, 0xc9c4b8, true);
    { const wm = flatOval(P, Ls, 3.6, 0, 0.04, WT - 0.04, 0x3a8fc4); wm.material = new THREE.MeshLambertMaterial({ color: 0x3a8fc4, transparent: true, opacity: 0.5, depthWrite: false }); wm.castShadow = false; wm.userData.keep = true; }
    const isl = (r, h, c) => { const m = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.94, r, h, 9), new THREE.MeshLambertMaterial({ color: c, flatShading: true })); m.position.y = h / 2; m.castShadow = m.receiveShadow = true; P.add(m); };
    isl(1.8, 1.55, 0x9a9590); isl(1.1, 2.05, 0xaba69e); isl(0.6, 2.45, 0xb8b2a8);
    const pens = [];
    const stand = (x, z, y, yaw, sc) => { const p = makePenguin(sc); p.position.set(cx + x, y, cz + z); p.rotation.y = yaw; A.add(p); pens.push(p); return p; };
    stand(1.05, 0.85, 1.55, 0.9, 0.8); stand(-1.15, -0.7, 1.55, -2.1, 0.75); stand(0, 0, 2.45, 0.4, 0.85); stand(0.6, -0.6, 2.05, 2.4, 0.7);
    stand(-Ls - 3.6, 4.6, 0, 0.5, 0.8); stand(Ls + 3.4, -4.4, 0, -2.8, 0.78); // 池の外の、柵の中
    // 泳ぐ 2 羽：1 羽は水面（頭と背中が出る）、1 羽は水の中（ガラスの窓から見える）
    const swim = [[0, WT - 0.12, 1.2, -0.12], [0.5, 0.55, PI / 2, 0]].map(([p0, y, tilt, dy]) => { const p = makePenguin(0.75); p.userData.body.rotation.x = tilt; p.userData.body.position.y = dy; A.add(p); return { p, p0, y }; });
    const walker = makePenguin(0.65); A.add(walker);
    tick.push((t) => {
      pens.forEach((p, i) => { const U = p.userData; U.head.rotation.y = Math.sin(t * 0.9 + i * 1.7) * 0.5; U.fl.forEach((f, k) => { f.rotation.z = (k ? -1 : 1) * Math.max(0, Math.sin(t * 2.2 + i)) * 0.5; }); });
      for (const { p, p0, y } of swim) { const q = ovalAt(Ls, 2.4, p0 + t * 0.035), q2 = ovalAt(Ls, 2.4, p0 + t * 0.035 + 0.002); const x = q.cx + 2.4 * q.nx, z = 2.4 * q.nz, x2 = q2.cx + 2.4 * q2.nx, z2 = 2.4 * q2.nz;
        p.position.set(cx + x, y + Math.sin(t * 3 + p0 * 9) * 0.03, cz + z); p.rotation.y = Math.atan2(x2 - x, z2 - z); p.userData.fl.forEach((f, k) => { f.rotation.z = (k ? -1 : 1) * (0.6 + Math.sin(t * 6) * 0.4); }); }
      { const u = 0.25 + t * 0.012, q = ovalAt(Ls, 3.92, u), q2 = ovalAt(Ls, 3.92, u + 0.002); const x = q.cx + 3.92 * q.nx, z = 3.92 * q.nz, x2 = q2.cx + 3.92 * q2.nx, z2 = 3.92 * q2.nz;
        walker.position.set(cx + x, 1.64, cz + z); walker.rotation.y = Math.atan2(x2 - x, z2 - z); walker.userData.body.rotation.z = Math.sin(t * 7) * 0.12; walker.userData.fl.forEach((f, k) => { f.rotation.z = (k ? -1 : 1) * 0.35; }); }
    });
    solidW(C, x0 - 0.3, x1 + 0.3, z0 - 0.3, z1 + 0.3, 'zoo');
  }
  // --- サル山（南東）：石の壁＋鉄の柵・段々の岩山（4 段）・上に枯れ木・段に座るサルと、ふもとを歩くサル ---
  { const x0 = 3.5, x1 = 22, z0 = 2.6, z1 = 16, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
    ground(x0, x1, z0, z1, 0xb08a5a); wallRect(x0, x1, z0, z1);
    const RS = [4.0, 3.1, 2.2, 1.3], H = 0.9;
    RS.forEach((r, i) => { const m = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.96, r, H, 11), new THREE.MeshLambertMaterial({ color: [0x8d8378, 0x9c9184, 0x8a8076, 0xa39a8c][i], flatShading: true })); m.position.set(cx, i * H + H / 2, cz); m.rotation.y = i * 0.4; m.castShadow = m.receiveShadow = true; G.add(m);
      const lip = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.98, r * 0.98, 0.1, 11), new THREE.MeshLambertMaterial({ color: 0xb8ae9e, flatShading: true })); lip.position.set(cx, (i + 1) * H + 0.0, cz); lip.rotation.y = i * 0.4; G.add(lip); });
    cyl(G, 0.18, 2.6, 0x5a4030, cx, RS.length * H, cz, 7);
    for (const [a, l, y] of [[0.3, 1.3, 1.5], [2.4, 1.1, 2.0], [4.4, 1.0, 1.1]]) { const b = new THREE.Mesh(new THREE.BoxGeometry(0.14, l, 0.14), mat(0x5a4030)); b.position.set(cx + Math.cos(a) * 0.4, RS.length * H + y, cz + Math.sin(a) * 0.4); b.rotation.set(Math.sin(a) * 0.9, 0, -Math.cos(a) * 0.9); b.castShadow = true; G.add(b); }
    const mons = [];
    [[0, 0.3], [0, 2.4], [0, 4.6], [1, 1.2], [1, 3.9], [2, 2.8]].forEach(([i, a], k) => { const r = RS[i + 1] + 0.35, m = makeMonkey(0.95); m.position.set(cx + Math.sin(a) * r, (i + 1) * H + 0.05, cz + Math.cos(a) * r); m.rotation.y = a; A.add(m); mons.push(m); });
    const wm = makeMonkey(0.95, false); A.add(wm);
    const ww = ellipseWalker(A, wm, cx, cz, 4.8, 4.8, 0.2, 2.0);
    tick.push((t) => {
      mons.forEach((m, i) => { const U = m.userData; U.head.rotation.y = Math.sin(t * 0.8 + i * 2.1) * 0.7; if (U.tail) U.tail.rotation.y = Math.sin(t * 1.5 + i) * 0.4; if (U.arms[0]) U.arms[i % 2].rotation.x = -0.5 - Math.max(0, Math.sin(t * 1.2 + i)) * 0.9; });
      ww(t); const U = wm.userData, ph = t * 7; U.legs.forEach((p, i) => { p.rotation.x = Math.sin(ph + (i === 0 || i === 3 ? 0 : PI)) * 0.5; }); U.tail.rotation.y = Math.sin(t * 2) * 0.3;
    });
    solidW(C, x0 - 0.35, x1 + 0.35, z0 - 0.35, z1 + 0.35, 'zoo');
  }
  // --- まわりの鉄の柵（濃い緑。柱の頭に玉）・入場ゲート・切符売り場 ---
  const ZX = 24, ZB = -21, ZF = 19.5;
  const ironFence = (ax, az, bx, bz) => {
    const len = Math.hypot(bx - ax, bz - az), m = Math.max(1, Math.round(len / 2.4)), np = Math.round(len / 0.32);
    for (let k = 0; k <= m; k++) { const px = lerp(ax, bx, k / m), pz = lerp(az, bz, k / m); vbox(G, px - 0.14, px + 0.14, 0, 4.3, pz - 0.14, pz + 0.14, IRON); vbox(G, px - 0.21, px + 0.21, 4.3, 4.42, pz - 0.21, pz + 0.21, 0x24382c); const b = new THREE.Mesh(new THREE.SphereGeometry(0.15, 8, 6), mat(0xc8a040)); b.position.set(px, 4.55, pz); G.add(b); }
    for (let k = 1; k < np; k++) { const px = lerp(ax, bx, k / np), pz = lerp(az, bz, k / np); vbox(G, px - 0.035, px + 0.035, 0.15, 4.15, pz - 0.035, pz + 0.035, IRON); const tp = new THREE.Mesh(new THREE.ConeGeometry(0.07, 0.2, 4), mat(IRON)); tp.position.set(px, 4.25, pz); G.add(tp); }
    for (const y of [0.3, 2.2, 3.9]) vbox(G, Math.min(ax, bx) - 0.04, Math.max(ax, bx) + 0.04, y, y + 0.1, Math.min(az, bz) - 0.06, Math.max(az, bz) + 0.06, IRON);
    solidW(C, Math.min(ax, bx) - 0.2, Math.max(ax, bx) + 0.2, Math.min(az, bz) - 0.2, Math.max(az, bz) + 0.2, 'fence');
  };
  ironFence(-ZX, ZB, ZX, ZB); ironFence(-ZX, ZB, -ZX, ZF); ironFence(ZX, ZB, ZX, ZF);
  const GX = 3.75;
  ironFence(-ZX, ZF, -GX - 0.6, ZF); ironFence(GX + 0.6, ZF, ZX, ZF);
  for (const s of [-1, 1]) { // ゲートの柱：土台・れんがの胴（目地の帯）・笠・玉
    const x = s * GX;
    vbox(G, x - 0.8, x + 0.8, 0, 0.45, ZF - 0.8, ZF + 0.8, STONE2); vbox(G, x - 0.6, x + 0.6, 0.45, 5.6, ZF - 0.6, ZF + 0.6, 0xb5643c);
    for (const y of [1.6, 2.8, 4.0]) vbox(G, x - 0.66, x + 0.66, y, y + 0.14, ZF - 0.66, ZF + 0.66, 0xd8c8b0);
    vbox(G, x - 0.78, x + 0.78, 5.6, 5.85, ZF - 0.78, ZF + 0.78, 0xd8c8b0); vbox(G, x - 0.5, x + 0.5, 5.85, 6.1, ZF - 0.5, ZF + 0.5, 0xd8c8b0);
    const b = new THREE.Mesh(new THREE.SphereGeometry(0.42, 12, 10), mat(0xc8a040)); b.position.set(x, 6.45, ZF); b.castShadow = true; G.add(b);
    solidW(C, x - 0.85, x + 0.85, ZF - 0.85, ZF + 0.85, 'pillar');
  }
  vbox(G, -GX + 0.6, GX - 0.6, 4.6, 5.0, ZF - 0.35, ZF + 0.35, 0x6a4626); vbox(G, -GX + 0.6, GX - 0.6, 5.0, 5.12, ZF - 0.45, ZF + 0.45, 0x5a3a1e);
  const sg = raisedSign(G, '動物園', 5.8, 2.0, { bg: 0xfff4d6, frame: 0x6a4626, fg: 0x2f7a3a, side: 0x1a4a22, depth: 0.3, fs: 0.95 }, 0, 5.12 + 1.0 + 0.02, ZF - 0.15); // 字は板の高さの 7 割ほど（柱の笠の内側に収まる幅）
  { const bx = 7.6, bz = ZF + 2.6; // 切符売り場（ゲートの右の外）：小屋・窓口・三角の屋根（軒が出る）
    vbox(G, bx - 1.7, bx + 1.7, 0, 0.3, bz - 1.4, bz + 1.4, STONE2); vbox(G, bx - 1.5, bx + 1.5, 0.3, 3.0, bz - 1.2, bz + 1.2, 0xf2e6c8);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) vbox(G, bx + sx * 1.5 - 0.15, bx + sx * 1.5 + 0.15, 0.3, 3.0, bz + sz * 1.2 - 0.15, bz + sz * 1.2 + 0.15, 0x8a5a32);
    vbox(G, bx - 1.0, bx + 1.0, 1.2, 2.3, bz + 1.2, bz + 1.24, 0x2e3a44); vbox(G, bx - 1.15, bx + 1.15, 1.05, 1.2, bz + 1.2, bz + 1.6, 0x8a5a32);
    vbox(G, bx - 1.15, bx + 1.15, 2.3, 2.45, bz + 1.2, bz + 1.4, 0x8a5a32); for (const s of [-1, 1]) vbox(G, bx + s * 1.0, bx + s * 1.15, 1.2, 2.3, bz + 1.2, bz + 1.38, 0x8a5a32);
    const roof = new THREE.Shape(); roof.moveTo(-2.0, 0); roof.lineTo(2.0, 0); roof.lineTo(0, 1.3); roof.lineTo(-2.0, 0);
    const rg = new THREE.ExtrudeGeometry(roof, { depth: 3.4, bevelEnabled: false }); rg.translate(0, 0, -1.7); const rm = new THREE.Mesh(rg, mat(0xc0442e)); rm.position.set(bx, 3.0, bz); rm.castShadow = rm.receiveShadow = true; G.add(rm);
    vbox(G, bx - 2.05, bx + 2.05, 2.9, 3.05, bz - 1.75, bz + 1.75, 0x8a3020);
    raisedSign(G, 'きっぷ', 1.8, 0.55, { bg: 0xffffff, frame: 0x8a5a32, fg: 0xc0442e, side: 0x6a2010, fw: 0.08 }, bx, 2.75, bz + 1.24);
    solidW(C, bx - 2.1, bx + 2.1, bz - 1.8, bz + 1.8, 'shop'); }
  // --- 作り込み：囲いの中（草むら・丸太・岩）。動物の歩く道からは離す ---
  const tuft = (x, z, s = 1) => { for (let k = 0; k < 7; k++) { const a = k * 2.4, r = k ? 0.22 * s : 0, h = (0.55 + (k % 3) * 0.18) * s; const c = new THREE.Mesh(new THREE.ConeGeometry(0.12 * s, h, 4), mat(k % 2 ? 0x5a9a3a : 0x6db04a)); c.position.set(x + Math.cos(a) * r, h / 2, z + Math.sin(a) * r); c.rotation.set(Math.sin(a) * 0.25, a, Math.cos(a) * 0.25); c.castShadow = true; G.add(c); } };
  const log = (x, z, len, ry) => { const g = new THREE.Group(); g.position.set(x, 0, z); g.rotation.y = ry; G.add(g);
    const b = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.36, len, 10), mat(0x6e4a2c)); b.rotation.z = PI / 2; b.position.y = 0.34; b.castShadow = true; g.add(b);
    for (const s of [-1, 1]) { const e = new THREE.Mesh(new THREE.CylinderGeometry(0.27, 0.27, 0.04, 10), mat(0xc9a06a)); e.rotation.z = PI / 2; e.position.set(s * (len / 2 + 0.01), 0.34, 0); g.add(e); }
    const br = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.11, 0.7, 6), mat(0x6e4a2c)); br.position.set(len * 0.15, 0.75, 0); br.rotation.z = -0.5; g.add(br); };
  const rock = (x, z, r, c = 0x8f8a82) => { const m = new THREE.Mesh(new THREE.DodecahedronGeometry(r, 0), new THREE.MeshLambertMaterial({ color: c, flatShading: true })); m.scale.y = 0.7; m.position.set(x, r * 0.55, z); m.rotation.y = x * 1.7; m.castShadow = m.receiveShadow = true; G.add(m);
    const s = new THREE.Mesh(new THREE.DodecahedronGeometry(r * 0.5, 0), new THREE.MeshLambertMaterial({ color: 0xa39d94, flatShading: true })); s.scale.y = 0.7; s.position.set(x + r * 0.95, r * 0.3, z + r * 0.4); s.castShadow = true; G.add(s); };
  tuft(-20.3, -4.4); tuft(-5.4, -4.6, 0.9); tuft(-6.2, -17.4); log(-20.3, -10.8, 3.2, PI / 2); rock(-5.6, -11.5, 0.75, 0xb09a78);  // キリン
  tuft(5.4, -4.5); tuft(20.4, -6.0, 0.9); log(5.8, -16.6, 3.0, 0.4); rock(20.2, -9.6, 0.9);                                      // ゾウ
  rock(-20.6, 3.9, 0.6, 0x9a9590); rock(-5.3, 15.0, 0.55, 0x9a9590);                                                              // ペンギン
  tuft(5.2, 14.6); tuft(20.5, 4.2, 0.9); log(5.4, 5.2, 2.6, 0.9); rock(20.3, 9.0, 0.7);                                           // サル
  // サル山：段から段へのはしご 2 本・柱と、木の上からの たるんだロープ
  { const cx = 12.75, cz = 9.3, RS = [4.0, 3.1, 2.2, 1.3], H = 0.9;
    const ladder = (a, rOut, y0, rIn, y1) => { const g = new THREE.Group(); g.position.set(cx, 0, cz); g.rotation.y = a; G.add(g);
      const dz = rIn - rOut, dy = y1 - y0, L = Math.hypot(dz, dy), tilt = Math.atan2(-dz, dy);
      for (const s of [-1, 1]) { const r = new THREE.Mesh(new THREE.BoxGeometry(0.09, L + 0.2, 0.09), mat(0x8a5a32)); r.position.set(s * 0.26, (y0 + y1) / 2, (rOut + rIn) / 2); r.rotation.x = -tilt; r.castShadow = true; g.add(r); }
      const n = Math.max(2, Math.round(L / 0.3)); for (let k = 1; k < n; k++) { const f = k / n, b = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.06, 0.06), mat(0xa57444)); b.position.set(0, y0 + dy * f, rOut + dz * f); g.add(b); } };
    ladder(5.5, RS[1] * 0.96 + 0.55, H + 0.1, RS[1] * 0.92, 2 * H + 0.12); ladder(5.9, RS[2] * 0.96 + 0.5, 2 * H + 0.1, RS[2] * 0.92, 3 * H + 0.12);
    const px = 19.5, pz = 13.5, PH = 5.4; cyl(G, 0.16, PH, 0x6a4626, px, 0, pz, 8); vbox(G, px - 0.28, px + 0.28, PH, PH + 0.1, pz - 0.28, pz + 0.28, 0x5a3a1e); cyl(G, 0.34, 0.3, 0x6a4626, px, 0, pz, 8);
    const ta = new THREE.Vector3(cx, RS.length * H + 2.3, cz), tb = new THREE.Vector3(px, PH - 0.1, pz), mid = ta.clone().lerp(tb, 0.5); mid.y -= 1.1;
    const rope = new THREE.Mesh(new THREE.TubeGeometry(new THREE.QuadraticBezierCurve3(ta, mid, tb), 20, 0.05, 6), mat(0xd8c8a0)); rope.castShadow = true; G.add(rope);
    solidW(C, px - 0.4, px + 0.4, pz - 0.4, pz + 0.4, 'pole'); }
  // --- 各囲いの説明板（十字の道に向けて。2 本の脚・名前の板・説明の板） ---
  const info = (x, z, ry, name, sub, col) => {
    const g = new THREE.Group(); g.position.set(x, 0, z); g.rotation.y = ry; G.add(g);
    for (const s of [-1, 1]) { vbox(g, s * 1.05 - 0.09, s * 1.05 + 0.09, 0, 2.55, 0.02, 0.2, 0x5a3a1e); vbox(g, s * 1.05 - 0.13, s * 1.05 + 0.13, 2.55, 2.65, -0.02, 0.24, 0x3e2812); }
    raisedSign(g, name, 2.3, 0.72, { bg: 0xfff8e6, frame: col, fg: col, side: 0x2a2a2a, depth: 0.16, fw: 0.1, fs: 0.82 }, 0, 2.15, 0.2);
    vbox(g, -1.05, 1.05, 0.9, 1.72, 0.2, 0.3, 0x5a3a1e);
    const { tex } = textTex(sub, 1.9, 0.5, 0.7); const p = new THREE.Mesh(new THREE.PlaneGeometry(1.9, 0.5), new THREE.MeshLambertMaterial({ map: tex, color: 0x2a2a2a, transparent: true, alphaTest: 0.45 }));
    vbox(g, -0.98, 0.98, 0.96, 1.66, 0.3, 0.34, 0xf4ecd6); p.position.set(0, 1.31, 0.345); g.add(p);
    const w = toW({ x, z, rot: ry }, 0, 0.2); solidW(C, w.x - 0.45, w.x + 0.45, w.z - 1.25, w.z + 1.25, 'sign'); // 板は z に沿う（ry は ±90°）
  };
  info(-3.32, -4.4, PI / 2, 'キリン', 'アフリカの草原にすむ', 0xb07a2a);
  info(-3.3, 4.4, PI / 2, 'ペンギン', 'ガラスから水の中が見える', 0x2a6aa0);
  info(3.18, -4.4, -PI / 2, 'アジアゾウ', '陸でいちばん大きい動物', 0x6a6a6a);
  info(3.18, 4.4, -PI / 2, 'ニホンザル', '日本の山にすむサル', 0xa0502a);
  // --- ゲートの内の広場：案内板（園内の地図）・ベンチ・水飲み場・植えこみ・街灯・ごみ箱 ---
  { const mx = 7.4, mz = 16.75; // 案内板：+z（ゲートの方）を向く
    for (const s of [-1, 1]) { vbox(G, mx + s * 1.6 - 0.12, mx + s * 1.6 + 0.12, 0, 3.3, mz - 0.12, mz + 0.12, 0x3a4a3e); vbox(G, mx + s * 1.6 - 0.18, mx + s * 1.6 + 0.18, 3.3, 3.42, mz - 0.18, mz + 0.18, 0x24382c); }
    vbox(G, mx - 1.6, mx + 1.6, 0.9, 2.95, mz - 0.08, mz + 0.08, 0x3a4a3e);
    const cv = document.createElement('canvas'); cv.width = 512; cv.height = 320; const g2 = cv.getContext('2d');
    g2.fillStyle = '#e9e2c8'; g2.fillRect(0, 0, 512, 320); g2.fillStyle = '#c9b089'; g2.fillRect(226, 10, 60, 300); g2.fillRect(10, 136, 492, 48);
    const qd = [['キリン', '#e3c27a', 10, 10], ['ゾウ', '#b9a58a', 286, 10], ['ペンギン', '#8fc6d8', 10, 184], ['サル', '#b9906a', 286, 184]];
    g2.textAlign = 'center'; g2.textBaseline = 'middle';
    for (const [t, c, x, y] of qd) { g2.fillStyle = c; g2.fillRect(x, y, 216, 126); g2.strokeStyle = '#5a3a1e'; g2.lineWidth = 6; g2.strokeRect(x + 3, y + 3, 210, 120); g2.fillStyle = '#2a2a2a'; g2.font = `900 44px ${FONT}`; g2.fillText(t, x + 108, y + 65); }
    g2.fillStyle = '#d83a2a'; g2.beginPath(); g2.arc(256, 296, 14, 0, PI * 2); g2.fill(); g2.fillStyle = '#2a2a2a'; g2.font = `900 26px ${FONT}`; g2.textAlign = 'left'; g2.fillText('いまここ', 290, 296);
    const mt = new THREE.CanvasTexture(cv); mt.colorSpace = THREE.SRGBColorSpace; mt.anisotropy = 8;
    const mp = new THREE.Mesh(new THREE.PlaneGeometry(2.9, 1.8), new THREE.MeshLambertMaterial({ map: mt })); mp.position.set(mx, 1.92, mz + 0.12); G.add(mp);
    for (const [y0, y1] of [[0.86, 1.0], [2.86, 3.0]]) vbox(G, mx - 1.62, mx + 1.62, y0, y1, mz + 0.08, mz + 0.2, 0x5a3a1e);
    for (const s of [-1, 1]) vbox(G, mx + s * 1.5 - 0.07, mx + s * 1.5 + 0.07, 1.0, 2.86, mz + 0.08, mz + 0.2, 0x5a3a1e);
    raisedSign(G, '園内マップ', 2.6, 0.6, { bg: 0x2f7a3a, frame: 0x1a4a22, fg: 0xffffff, side: 0x123018, depth: 0.14, fw: 0.08, fs: 0.8 }, mx, 3.0 + 0.32, mz + 0.0);
    solidW(C, mx - 1.9, mx + 1.9, mz - 0.4, mz + 0.5, 'sign'); }
  { const fx = -7.4, fz = 17.0; // 水飲み場：石の台（段）・鉢・蛇口
    vbox(G, fx - 0.55, fx + 0.55, 0, 0.18, fz - 0.55, fz + 0.55, STONE2); vbox(G, fx - 0.35, fx + 0.35, 0.18, 1.0, fz - 0.35, fz + 0.35, STONE);
    vbox(G, fx - 0.5, fx + 0.5, 1.0, 1.12, fz - 0.5, fz + 0.5, 0xc9c4b8); vbox(G, fx - 0.5, fx + 0.5, 1.12, 1.3, fz - 0.5, fz - 0.4, 0xc9c4b8); vbox(G, fx - 0.5, fx + 0.5, 1.12, 1.3, fz + 0.4, fz + 0.5, 0xc9c4b8);
    for (const s of [-1, 1]) vbox(G, fx + s * 0.45 - 0.05, fx + s * 0.45 + 0.05, 1.12, 1.3, fz - 0.4, fz + 0.4, 0xc9c4b8);
    vbox(G, fx - 0.4, fx + 0.4, 1.12, 1.16, fz - 0.4, fz + 0.4, 0x6fb6d8); cyl(G, 0.05, 0.3, 0xc0c4c8, fx, 1.16, fz - 0.1, 8); vbox(G, fx - 0.04, fx + 0.04, 1.4, 1.48, fz - 0.1, fz + 0.12, 0xc0c4c8);
    solidW(C, fx - 0.6, fx + 0.6, fz - 0.6, fz + 0.6, 'fountain'); }
  // ベンチ（人の大きさに合わせる：座面の高さ ZBH＝世界で 0.55、奥行き 0.82＝太もも分、背もたれは座面の上 1.15）。B の中の (0,0) に -z 向きで作る。hw：はばの半分
  const ZBH = 1.05, ZBF = -0.45, ZBK = 0.37; // 座面の高さ・前のふち・うしろのふち
  const zbBuild = (B, hw) => {
    for (const s of [-1, 1]) { const lx = s * (hw - 0.25); vbox(B, lx - 0.09, lx + 0.09, 0, ZBH - 0.12, ZBF + 0.08, ZBK, 0x2f4a3a); vbox(B, lx - 0.09, lx + 0.09, ZBH - 0.12, ZBH + 1.15, ZBK - 0.06, ZBK + 0.08, 0x2f4a3a); }
    for (let k = 0; k < 3; k++) { const z0 = ZBF + k * (ZBK - ZBF) / 3; vbox(B, -hw, hw, ZBH - 0.12, ZBH, z0 + 0.02, z0 + (ZBK - ZBF) / 3 - 0.02, 0xa57444); }
    for (let k = 0; k < 3; k++) vbox(B, -hw, hw, ZBH + 0.2 + k * 0.32, ZBH + 0.42 + k * 0.32, ZBK - 0.04, ZBK + 0.08, 0x8a5a32); };
  const zbench = (x, z) => { const B = new THREE.Group(); B.position.set(x, 0, z); G.add(B); zbBuild(B, 1.3); solidW(C, x - 1.4, x + 1.4, z + ZBF - 0.05, z + ZBK + 0.12, 'bench'); }; // 外の柵を背に、中（-z）を向く
  const bin = (x, z) => { cyl(G, 0.34, 0.95, 0x2f4a3a, x, 0, z, 10); cyl(G, 0.4, 0.1, 0x24382c, x, 0.95, z, 10); cyl(G, 0.2, 0.12, 0x24382c, x, 1.05, z, 8); cyl(G, 0.37, 0.08, 0x3e5e4a, x, 0.35, z, 10); solidW(C, x - 0.45, x + 0.45, z - 0.45, z + 0.45, 'bin'); };
  const planter = (x, z) => { vbox(G, x - 0.95, x + 0.95, 0, 0.12, z - 0.5, z + 0.5, STONE2); vbox(G, x - 0.85, x + 0.85, 0.12, 0.7, z - 0.4, z + 0.4, 0xb5643c); vbox(G, x - 0.92, x + 0.92, 0.7, 0.82, z - 0.47, z + 0.47, 0xd8c8b0); vbox(G, x - 0.78, x + 0.78, 0.7, 0.78, z - 0.33, z + 0.33, 0x5a4030);
    for (let k = 0; k < 6; k++) { const b = new THREE.Mesh(new THREE.SphereGeometry(0.24, 8, 6), mat(k % 3 ? 0x4f9a3a : 0x5fae45)); b.position.set(x - 0.6 + k * 0.24, 0.92 + (k % 2) * 0.08, z + (k % 2 ? 0.1 : -0.1)); b.castShadow = true; G.add(b); const f = new THREE.Mesh(new THREE.SphereGeometry(0.08, 6, 4), mat([0xf05a7a, 0xffd34a, 0xffffff][k % 3])); f.position.set(b.position.x, b.position.y + 0.22, b.position.z); G.add(f); }
    solidW(C, x - 1.0, x + 1.0, z - 0.55, z + 0.55, 'planter'); };
  const lamp = (x, z) => { vbox(G, x - 0.26, x + 0.26, 0, 0.3, z - 0.26, z + 0.26, 0x24382c); cyl(G, 0.08, 3.9, 0x2f4a3a, x, 0.3, z, 8);
    vbox(G, x - 0.24, x + 0.24, 4.2, 4.3, z - 0.24, z + 0.24, 0x24382c); const l = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.5, 0.34), new THREE.MeshLambertMaterial({ color: 0xffe6a0, emissive: 0xffc860, emissiveIntensity: 0.55 })); l.position.set(x, 4.55, z); G.add(l);
    vbox(G, x - 0.28, x + 0.28, 4.8, 4.9, z - 0.28, z + 0.28, 0x24382c); vbox(G, x - 0.08, x + 0.08, 4.9, 5.05, z - 0.08, z + 0.08, 0x24382c); solidW(C, x - 0.3, x + 0.3, z - 0.3, z + 0.3, 'lamp'); };
  for (const s of [-1, 1]) { zbench(s * 10.0, 18.75); zbench(s * 18.3, 18.75); bin(s * 12.2, 18.8); planter(s * 13.0, 16.95); planter(s * 20.0, 16.95); lamp(s * 5.6, 18.8); lamp(s * 14.6, 18.8); lamp(s * 22.8, 18.8); }
  // 見物のベンチ：まん中の南北の道（柵の台の間 |x|<3.2）に 1 つずつ。座った人（背もたれ〜足の先）が道のまん中に来るように置き、
  // うしろも前も柵から 2 ほどあける。a：ベンチの向き（0 なら -z）。-PI/2 で東（+x）、PI/2 で西（-x）の囲いを向く
  const VB = [[-0.6, -12.5, -PI / 2], [0.6, -7.5, PI / 2], [0.6, 7.5, PI / 2], [-0.6, 12.5, -PI / 2]];
  for (const [x, z, a] of VB) {
    const B = new THREE.Group(); B.position.set(x, 0, z); B.rotation.y = a; G.add(B); zbBuild(B, 2.05); // 2 人（人の間 2.0＝腕まで入る）
    solidW(C, x - 0.55, x + 0.55, z - 2.1, z + 2.1, 'bench');
  }
  // ベンチに座って動物を見る人（座面に腰・足は地面。頭はゆっくり動物の方へ）
  if (C.scene) {
    const spots = []; // [x, z, a]
    for (const [x, z, a] of VB) for (const dx of [-1.0, 1.0]) spots.push([x + dx * Math.cos(a), z - dx * Math.sin(a), a]);
    for (const [x, dx] of [[-10.0, -0.6], [10.0, 0.62], [18.3, -0.6], [-18.3, 0.62]]) spots.push([x + dx, 18.75, 0]);
    const sitters = spots.map(([x, z, a], i) => {
      const H = makeHero({ key: 'zoovisit' + i, skin: 104 + ((i * 29) % 86), display: 'おきゃく' }), o = ZBF + 0.23, p = toW(C, x + o * Math.sin(a), z + o * Math.cos(a)); // 腰は座面の前のふちから 0.23 うしろ
      H.ch.position.set(p.x * K, ZBH * K + 0.06, p.z * K); H.ch.rotation.y = (C.rot || 0) + PI + a; C.scene.add(H.ch);
      return { ch: H.ch, ph: i * 1.7 };
    });
    const _hp = new THREE.Vector3(), _hs = new THREE.Vector3(), PXu = 1 / 16;
    C.anims.push((t) => {
      for (const S of sitters) {
        const ch = S.ch, P = ch.userData.parts; if (!P) continue;
        animate(ch, 'sit', t + S.ph);
        P.body.rotation.x = 0; P.head.rotation.set(0.1, Math.sin(t * 0.4 + S.ph) * 0.45, 0);
        P.rarm.rotation.set(-0.75, 0, -0.08); P.larm.rotation.set(-0.75, 0, 0.08);
        ch.updateMatrixWorld(true); P.rleg.getWorldPosition(_hp); P.rleg.getWorldScale(_hs);
        const L = 12 * PXu * _hs.y, th = Math.asin(Math.max(0, Math.min(1, (_hp.y - 0.06 * K - 2 * PXu * _hs.z) / L)));
        P.rleg.rotation.set(-PI / 2 + th, 0, -0.04); P.lleg.rotation.set(-PI / 2 + th, 0, 0.04);
      }
    });
  }
  mergeStatic(G);
  C.anims.push((t) => { for (const f of tick) f(t); });
  return { group: G, animals: A, sign: sg };
}

// ---------- 釣り場（島の岸から海へ木の桟橋。手すり・T 字の先・灯り・ベンチ・小舟。釣りをする村人 3 人） ----------
//   原点は岸（陸と海のさかい）、+z が海の方。Lland：陸の上の長さ。脚は陸では地面まで、海では深い所まで
function makeFishing(C) {
  const G = groupAt(C), A = groupAt(C);
  const { Lland, Lsea } = C, DY = 0.75, WATER = -0.25 / K;
  const WOODS = [0x9a6a3e, 0x8d5f36, 0xa57444], POST = 0x6a4626, CAP = 0x5a3a1e, BEAM = 0x6e4a2c;
  const onLand = (x, z) => { const p = toW(C, x, z); return shoreDist(C.isle, p.x * K, p.z * K) > 0.2; };
  const TW = 9.4, TZ0 = Lsea - 5.0; // T 字の先（幅 ±TW。5 人が並べる長さ）
  // 板（すき間あり・色を少しずつ変える）・縁の板・下の桁
  const deck = (x0, x1, z0, z1, across) => {
    const n = Math.max(1, Math.round((across ? z1 - z0 : x1 - x0) / 0.42));
    for (let k = 0; k < n; k++) { const a = k / n, b = (k + 1) / n, c = WOODS[k % 3];
      if (across) vbox(G, x0, x1, DY - 0.16, DY, lerp(z0, z1, a) + 0.03, lerp(z0, z1, b) - 0.03, c); else vbox(G, lerp(x0, x1, a) + 0.03, lerp(x0, x1, b) - 0.03, DY - 0.16, DY, z0, z1, c); }
  };
  deck(-1.6, 1.6, -Lland, TZ0, true); deck(-TW, TW, TZ0, Lsea, false);
  for (const s of [-1, 1]) { vbox(G, s * 1.6, s * 1.74, DY - 0.4, DY + 0.03, -Lland, TZ0, BEAM); vbox(G, s * 1.15 - 0.15, s * 1.15 + 0.15, DY - 0.5, DY - 0.16, -Lland, TZ0, BEAM); }
  vbox(G, -TW - 0.14, TW + 0.14, DY - 0.4, DY + 0.03, Lsea, Lsea + 0.14, BEAM); vbox(G, -TW - 0.14, TW + 0.14, DY - 0.4, DY + 0.03, TZ0 - 0.14, TZ0, BEAM);
  for (const s of [-1, 1]) vbox(G, s * TW, s * (TW + 0.14), DY - 0.4, DY + 0.03, TZ0, Lsea, BEAM);
  for (let x = -TW + 1.2; x < TW - 1; x += 2.0) vbox(G, x - 0.15, x + 0.15, DY - 0.5, DY - 0.16, TZ0, Lsea, BEAM);
  // 脚（丸太。陸は地面へ、海は深い所まで）・横のつなぎ・ななめの支え
  const leg = (x, z) => { const land = onLand(x, z), y0 = land ? -0.3 : -6.4; cyl(G, 0.19, DY - 0.4 - y0, POST, x, y0, z, 10); if (!land) cyl(G, 0.24, 0.3, 0x4a3a2a, x, WATER - 0.15, z, 10); return land; };
  for (let z = -Lland + 0.6; z < TZ0 - 0.5; z += 2.4) { const land = [leg(-1.45, z), leg(1.45, z)];
    if (!land[0] || !land[1]) { vbox(G, -1.45, 1.45, -0.05, 0.15, z - 0.1, z + 0.1, BEAM); const d = new THREE.Mesh(new THREE.BoxGeometry(0.14, 3.6, 0.14), mat(BEAM)); d.position.set(0, -1.3, z); d.rotation.z = 0.95; G.add(d); } }
  for (const x of [-TW + 0.3, -6.2, -3.6, -1.45, 1.45, 3.6, 6.2, TW - 0.3]) { for (const z of [TZ0 + 0.3, Lsea - 0.3]) leg(x, z); vbox(G, x - 0.1, x + 0.1, -0.05, 0.15, TZ0 + 0.3, Lsea - 0.3, BEAM); }
  for (const z of [TZ0 + 0.3, Lsea - 0.3]) vbox(G, -TW + 0.3, TW - 0.3, -0.05, 0.15, z - 0.1, z + 0.1, BEAM);
  // 手すり（柱の頭に笠・厚い上の横木・中の横木）：海の上の両側と T 字のまわり。陸の上は無し（入口は開ける）
  const RH = 1.4;
  const rail = (ax, az, bx, bz) => {
    const len = Math.hypot(bx - ax, bz - az), m = Math.max(1, Math.round(len / 2.0));
    for (let k = 0; k <= m; k++) { const px = lerp(ax, bx, k / m), pz = lerp(az, bz, k / m); vbox(G, px - 0.11, px + 0.11, DY, DY + RH, pz - 0.11, pz + 0.11, POST); vbox(G, px - 0.17, px + 0.17, DY + RH, DY + RH + 0.1, pz - 0.17, pz + 0.17, CAP); }
    vbox(G, Math.min(ax, bx) - 0.06, Math.max(ax, bx) + 0.06, DY + RH - 0.16, DY + RH, Math.min(az, bz) - 0.13, Math.max(az, bz) + 0.13, 0xa57444);
    vbox(G, Math.min(ax, bx), Math.max(ax, bx), DY + 0.6, DY + 0.72, Math.min(az, bz) - 0.06, Math.max(az, bz) + 0.06, 0x8d5f36);
  };
  for (const s of [-1, 1]) { rail(s * 1.5, 0, s * 1.5, TZ0); rail(s * 1.5, TZ0, s * (TW - 0.1), TZ0); rail(s * (TW - 0.1), TZ0, s * (TW - 0.1), Lsea - 0.1); }
  rail(-TW + 0.1, Lsea - 0.1, TW - 0.1, Lsea - 0.1);
  // 入口の段（陸の側）・灯り（T 字の角）・浮き輪
  vbox(G, -1.6, 1.6, 0, 0.27, -Lland - 0.9, -Lland - 0.45, WOODS[1]); vbox(G, -1.6, 1.6, 0, 0.52, -Lland - 0.45, -Lland, WOODS[2]);
  for (const s of [-1, 1]) { const x = s * (TW - 0.1), z = Lsea - 0.1; vbox(G, x - 0.12, x + 0.12, DY + RH + 0.1, DY + 3.9, z - 0.12, z + 0.12, 0x3a3a3e); vbox(G, x - 0.3, x + 0.3, DY + 3.9, DY + 4.0, z - 0.3, z + 0.3, 0x2e2e32);
    const lan = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.5, 0.46), new THREE.MeshLambertMaterial({ color: 0xffe6a0, emissive: 0xffc860, emissiveIntensity: 0.55 })); lan.position.set(x, DY + 4.25, z); G.add(lan); vbox(G, x - 0.32, x + 0.32, DY + 4.5, DY + 4.6, z - 0.32, z + 0.32, 0x2e2e32); }
  { const ring = new THREE.Mesh(new THREE.TorusGeometry(0.5, 0.14, 8, 16), mat(0xf04a3a)); ring.position.set(-1.95, DY + 0.6, TZ0 - 2.0); ring.rotation.y = Math.PI / 2; ring.castShadow = true; G.add(ring);
    for (let k = 0; k < 4; k++) { const w = new THREE.Mesh(new THREE.TorusGeometry(0.5, 0.145, 8, 4, 0.35), mat(0xffffff)); w.position.copy(ring.position); w.rotation.set(0, Math.PI / 2, k * Math.PI / 2 + 0.2); G.add(w); } }
  // ベンチ 2 つ（陸の上、桟橋の入口の左右。海を向く）
  const bench = (x, z, y = 0) => {
    const g = new THREE.Group(); g.position.set(x, y, z); G.add(g);
    for (const s of [-1, 1]) { vbox(g, s * 1.3 - 0.1, s * 1.3 + 0.1, 0, 0.85, -0.4, 0.35, 0x3a3a3e); vbox(g, s * 1.3 - 0.1, s * 1.3 + 0.1, 0.85, 1.9, -0.45, -0.3, 0x3a3a3e); }
    for (let k = 0; k < 3; k++) vbox(g, -1.55, 1.55, 0.85, 0.97, -0.38 + k * 0.26, -0.16 + k * 0.26, WOODS[k]);
    for (let k = 0; k < 2; k++) vbox(g, -1.55, 1.55, 1.25 + k * 0.38, 1.47 + k * 0.38, -0.47, -0.35, WOODS[k + 1]);
    solidW(C, x - 1.7, x + 1.7, z - 0.6, z + 0.5, 'bench');
  };
  bench(-4.6, -Lland + 1.2); bench(4.6, -Lland + 1.2);
  for (const x of [-6.7, -3.4, 3.4, 6.7]) bench(x, TZ0 + 0.75, DY); // T 字の上にも 4 つ（うしろの手すりを背に、海を向く）
  // 小舟（桟橋の横に、ロープでつなぐ）：底・側板（へりに厚い縁）・腰かけ 2 枚・オール
  const boat = new THREE.Group(); A.add(boat);
  const bz = Math.max(3.4, (TZ0 - 1.6) * 0.62);
  { const bx = 3.2; boat.position.set(bx, 0, bz); boat.userData.home = { x: bx, z: bz };
    const sh = (s) => { const p = new THREE.Shape(); p.moveTo(0, 2.4 * s); p.quadraticCurveTo(1.0 * s, 1.3 * s, 1.0 * s, -0.4 * s); p.lineTo(0.85 * s, -2.0 * s); p.lineTo(-0.85 * s, -2.0 * s); p.lineTo(-1.0 * s, -0.4 * s); p.quadraticCurveTo(-1.0 * s, 1.3 * s, 0, 2.4 * s); return p; };
    const ring = sh(1); ring.holes.push(sh(0.86));
    const ext = (shape, d, c, y) => { const g = new THREE.ExtrudeGeometry(shape, { depth: d, bevelEnabled: false, curveSegments: 10 }); g.rotateX(-Math.PI / 2); const m = new THREE.Mesh(g, mat(c)); m.position.y = y; m.castShadow = m.receiveShadow = true; boat.add(m); return m; };
    ext(sh(0.88), 0.14, 0x6e4a2c, WATER - 0.35);
    ext(ring, 0.85, 0xf2efe6, WATER - 0.35);
    const rim = sh(1.04); rim.holes.push(sh(0.84)); ext(rim, 0.12, 0x2f6fb0, WATER + 0.5);
    for (const z of [-0.9, 0.7]) vbox(boat, -0.85, 0.85, WATER + 0.12, WATER + 0.24, z - 0.22, z + 0.22, 0xa57444);
    for (const s of [-1, 1]) { const o = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.08, 2.6), mat(0xa57444)); o.position.set(s * 0.55, WATER + 0.3, -0.1); o.rotation.y = s * 0.12; boat.add(o); vbox(boat, s * 0.55 - 0.14, s * 0.55 + 0.14, WATER + 0.28, WATER + 0.32, 1.1, 1.5, 0xa57444); } }
  const rope = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 1, 6), mat(0xd8c8a0)); A.add(rope);
  const ropeA = new THREE.Vector3(1.74, DY - 0.2, bz - 1.6);
  // 釣りをする村人（T 字の先の手すりのうしろ・海を向く）：竿・糸・浮き
  const fishers = [];
  (C.villagers || []).slice(0, 5).forEach((v, i) => {
    const H = makeHero(v); setTool(H.ch, 'rod'); H.mode = 'rod'; H.rod = { phase: 'wait', k: 0 };
    const lx = [-7.4, -3.7, 0.1, 3.8, 7.5][i], lz = Lsea - 1.6, p = toW(C, lx, lz);
    H.ch.position.set(p.x * K, DY * K, p.z * K); H.yaw = C.rot || 0; H.ch.rotation.y = H.yaw; C.scene.add(H.ch);
    const line = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, 1, 4), new THREE.MeshBasicMaterial({ color: 0xf4f4f4 })); C.scene.add(line);
    const fl = new THREE.Group(); const f1 = new THREE.Mesh(new THREE.SphereGeometry(0.07, 10, 8), mat(0xe8302a)); const f2 = new THREE.Mesh(new THREE.SphereGeometry(0.07, 10, 8, 0, Math.PI * 2, 0, Math.PI / 2), mat(0xffffff)); f2.position.y = 0.02; fl.add(f1, f2); C.scene.add(fl);
    const fp = toW(C, lx + (i - 2) * 0.4, Lsea + 4.2 + (i % 3) * 0.9);
    fishers.push({ H, line, fl, fx: fp.x * K, fz: fp.z * K, ph: i * 1.9 });
  });
  const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _d = new THREE.Vector3(), _UPV = new THREE.Vector3(0, 1, 0);
  const stretch = (m, a, b) => { _d.subVectors(b, a); const l = _d.length(); m.position.copy(a).addScaledVector(_d, 0.5); m.scale.set(1, l, 1); m.quaternion.setFromUnitVectors(_UPV, _d.normalize()); };
  let last = null;
  C.anims.push((t) => {
    const dt = last == null ? 0.016 : Math.min(0.05, Math.max(0, t - last)); last = t;
    const by = Math.sin(t * 1.1) * 0.06;
    boat.position.y = by; boat.rotation.z = Math.sin(t * 0.9) * 0.03; boat.rotation.x = Math.sin(t * 0.7 + 1) * 0.02;
    boat.updateMatrix(); _b.set(-0.5, WATER + 0.62, -1.6).applyMatrix4(boat.matrix); stretch(rope, ropeA, _b); // へさき（-z…シェイプの +y が -z）の手前の縁へ
    for (const F of fishers) {
      tickHero(F.H, dt, t + F.ph);
      const tip = rodTip(F.H); if (!tip) continue;
      const fy = -0.25 + 0.03 + Math.sin(t * 2.0 + F.ph) * 0.025;
      F.fl.position.set(F.fx, fy, F.fz);
      _a.copy(tip); _b.set(F.fx, fy + 0.06, F.fz); stretch(F.line, _a, _b);
    }
  });
  // 陸の上の桟橋は歩ける（床の高さ）
  { const r = rectW(C, -1.6, 1.6, -Lland, 0); C.addPad({ h: DY, ...r }); const r2 = rectW(C, -1.6, 1.6, -Lland - 0.9, -Lland); C.addPad({ h: 0.52, ...r2 }); }
  mergeStatic(G);
  return { group: G, fishers, boat };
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
function layoutA(HUT_FP, BAK_FP, LSH_FP, want = 20, keep = [], APT = null) { // APT：マンションの大きさ { A, C: { x0, x1, zb, zf } }（テスト。家が置けなくなったら建てる） // keep：家と路地を置かない所（施設とその道。四角 { x0..z1 } か だ円 { ell: { cx, cz, rx, rz } }）
  const huts = [], plots = [], paths = [], deco = [];
  const road = (x0, x1, z0, z1, kind = 'dirt') => paths.push({ x0: Math.min(x0, x1), x1: Math.max(x0, x1), z0: Math.min(z0, z1), z1: Math.max(z0, z1), kind });
  const HUT_GAP = HUT_FP.hw, PITCH = 2 * HUT_FP.hw + HUT_GAP;
  const doorPath = (h, RW) => { const fx = Math.sin(h.rot), fz = Math.cos(h.rot); const fxw = h.x + fx * HUT_FP.hf, fzw = h.z + fz * HUT_FP.hf;
    const len = (w, c) => Math.min(Math.max(0, Math.abs(w - (c ?? 0)) - (h.rw ?? RW)), 6); // 玄関から道のふちまで（長くても 6。道の向こうへ伸ばさない）
    if (Math.abs(fx) > 0.5) road(fxw, fxw + fx * len(fxw, h.rx), h.z - 0.9, h.z + 0.9, 'door'); else road(h.x - 0.9, h.x + 0.9, fzw, fzw + fz * len(fzw, h.rz), 'door'); }; // rw：路地の家は路地のはばの半分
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
  const hutAt = (ai, k, side) => { const [ax, az, start] = ARMS[ai], px = -az, pz = ax, d = start + k * PITCH; return { x: CX + ax * d + px * side * (HS + HUT_FP.hf), z: CZ + az * d + pz * side * (HS + HUT_FP.hf), rot: rotOf(-px * side, -pz * side), rx: ax === 0 ? CX : undefined, rz: az === 0 ? CZ : undefined }; };
  const nBase = (ai, side) => (side === 1 ? ARMS[ai][3] : ARMS[ai][4]);
  const isShop = (ai, side, k) => ARMS[ai][0] !== 0 && k === Math.max(ARMS[ai][3], ARMS[ai][4]) - 1 && k >= nBase(ai, side); // 東西の通りの空いた区画は店
  // ---- 住む人が 20 人より多い時：家と家のすき間に路地を通して、路地ぞいに家を建てる（路地の家は路地を向く） ----
  //   路地は通りの家 2 軒おき（k が偶数のすき間）。通りから外へまっすぐ、通りの家のうしろより先に路地の両側へ家を並べる。
  //   置けない所（店の敷地・予定地・広場・通り・keep＝施設とその道）は飛ばす。広場に近い所から順に埋め、路地が埋まったら通りを先へのばす。
  const LW = 2.6, YARD = 1.6, LOFF = LW / 2 + YARD + HUT_FP.hf;              // 路地のはば・家の前の庭・路地の中心から家の中心まで
  const T0 = HS + HUT_FP.hf + HUT_FP.hb + 1.5 + HUT_FP.hw, PL = 2 * HUT_FP.hw + 2.0; // 路地の家の 1 軒目（通りの中心から）・路地の家の間隔
  const rectOfHut = (h) => { const fx = Math.sin(h.rot), fz = Math.cos(h.rot), rx = Math.cos(h.rot), rz = -Math.sin(h.rot); let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
    for (const a of [-HUT_FP.hb, HUT_FP.hf]) for (const b of [-HUT_FP.hw, HUT_FP.hw]) { const x = h.x + fx * a + rx * b, z = h.z + fz * a + rz * b; x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z); } return { x0, x1, z0, z1 }; };
  const laneRect = (ai, side, k, t1) => { const [ax, az, start] = ARMS[ai], px = -az, pz = ax, dl = start + k * PITCH + PITCH / 2;
    const a = { x: CX + ax * dl + px * side * RW, z: CZ + az * dl + pz * side * RW }, b = { x: CX + ax * dl + px * side * t1, z: CZ + az * dl + pz * side * t1 }, w = LW / 2;
    return { x0: Math.min(a.x, b.x) - (ax ? w : 0), x1: Math.max(a.x, b.x) + (ax ? w : 0), z0: Math.min(a.z, b.z) - (az ? w : 0), z1: Math.max(a.z, b.z) + (az ? w : 0) }; };
  const BIG = 1e4, MAX_D = 250;
  const fixed = [ // 置かない所（村の中）：広場・4 本の通り・予定地・店の敷地と店
    { x0: CX - PH, x1: CX + PH, z0: CZ - PH, z1: CZ + PH },
    { x0: CX - RW, x1: CX + RW, z0: -BIG, z1: BIG }, { x0: -BIG, x1: BIG, z0: CZ - RW, z1: CZ + RW },
    ...plots.map((p) => ({ x0: p.x - p.w / 2, x1: p.x + p.w / 2, z0: p.z - p.d / 2, z1: p.z + p.d / 2 })),
    ...lots.map((q) => ({ x0: q.x0, x1: q.x1, z0: q.z0, z1: q.z1 })),
    rectOfHut({ ...bak, }), rectOfHut({ ...lsh }),
  ];
  const ov = (a, b, m) => a.x0 - m < b.x1 && a.x1 + m > b.x0 && a.z0 - m < b.z1 && a.z1 + m > b.z0;
  const inEll = (e, x, z) => ((x - e.cx) / e.rx) ** 2 + ((z - e.cz) / e.rz) ** 2 < 1;
  // 楕円：四角の中で楕円の中心にいちばん近い点が楕円（m だけ広げる）に入るか（細長い路地のまん中にかかる小さな円も拾う）
  const keepHit = (r, m, noRoad = false) => keep.some((q) => (noRoad && q.road) ? false : q.ell ? inEll({ ...q.ell, rx: q.ell.rx + m, rz: q.ell.rz + m }, Math.min(Math.max(q.ell.cx, r.x0), r.x1), Math.min(Math.max(q.ell.cz, r.z0), r.z1)) : ov(r, q, m));
  const occ = new Set(), key = (...a) => a.join(':');
  const taken = [], laneOf = new Map(); // 置いた家の四角・路地（key → { ai, side, k, t1 }）
  // はじめの 20 軒の区画でも、町の建物・建設中の囲い（keep の site。トップの島だけ）にかかる所には建てない（その分はあとで空いた区画に足す）。区画は使った印にして、通りの先はのばせる
  const siteHit = (r) => keep.some((q) => q.site && q.ell && inEll({ ...q.ell, rx: q.ell.rx + 0.6, rz: q.ell.rz + 0.6 }, Math.min(Math.max(q.ell.cx, r.x0), r.x1), Math.min(Math.max(q.ell.cz, r.z0), r.z1)));
  ARMS.forEach(([, , , nL, nR], ai) => { for (let k = 0; k < Math.max(nL, nR); k++) for (const side of [1, -1]) { if (k >= (side === 1 ? nL : nR)) continue; const h = hutAt(ai, k, side); occ.add(key('m', ai, side, k)); if (siteHit(rectOfHut(h))) continue; huts.push(h); taken.push(rectOfHut(h)); } });
  const cands = [];
  ARMS.forEach((A, ai) => { for (const side of [1, -1]) {
    for (let k = nBase(ai, side); k < 60; k++) cands.push({ t: 'm', ai, side, k, h: hutAt(ai, k, side) }); // 通りを先へ（4 本とも。施設で止まった通りはそこまで）
    for (let k = 0; k < 24; k += 2) for (let j = 0; j < 8; j++) for (const q of [1, -1]) { // 路地の家
      const [ax, az, start] = A, px = -az, pz = ax, dl = start + k * PITCH + PITCH / 2, t = T0 + j * PL, sx = dl + q * LOFF;
      cands.push({ t: 'l', ai, side, k, j, q, tt: t, h: { x: CX + ax * sx + px * side * t, z: CZ + az * sx + pz * side * t, rot: rotOf(-q * ax, -q * az), rx: ax ? CX + ax * dl : undefined, rz: az ? CZ + az * dl : undefined, rw: LW / 2 } });
    }
  } });
  const has = (ai, side, k) => k < nBase(ai, side) || occ.has(key('m', ai, side, k)) || isShop(ai, side, k);
  const HUT_D = 118; // マンションのある時：家はここまで。その先はマンション
  const okCand = (c) => {
    if (c.done) return false;
    if (APT && Math.hypot(c.h.x - CX, c.h.z - CZ) > HUT_D) return false;
    if (c.t === 'm') {
      if (c.k > 0 && !has(c.ai, c.side, c.k - 1)) return false;
      const [ax, az, start] = ARMS[c.ai], d = start + c.k * PITCH + HUT_FP.hw; // 村のまん中から MAX_D より先には置かない（海に出ない）
      if (d > MAX_D) return false;
      const rr = ax ? { x0: Math.min(CX + ax * PH, CX + ax * (d + 3)), x1: Math.max(CX + ax * PH, CX + ax * (d + 3)), z0: CZ - RW, z1: CZ + RW } : { x0: CX - RW, x1: CX + RW, z0: Math.min(CZ + az * PH, CZ + az * (d + 3)), z1: Math.max(CZ + az * PH, CZ + az * (d + 3)) };
      if (keepHit(rr, 0.3, true)) return false; // 通りの先に施設（動物園など）：そこから先の区画は使わない（道が通せない）
    }
    else {
      if (!has(c.ai, c.side, c.k) || !has(c.ai, c.side, c.k + 1) || isShop(c.ai, c.side, c.k) || isShop(c.ai, c.side, c.k + 1)) return false;
      if (c.j > 0 && !occ.has(key('l', c.ai, c.side, c.k, c.j - 1, c.q))) return false;
      const lr = laneRect(c.ai, c.side, c.k, c.tt + HUT_FP.hw + 0.6), lk = key(c.ai, c.side, c.k);
      if (keepHit(lr, 0.6) || fixed.slice(3).some((f) => ov(lr, f, 0.6))) return false;
      if (taken.some((r) => ov(lr, r, 0.3))) return false; // 路地が家を突きぬけない（路地ぞいの家は路地の外）
      for (const [k2, L2] of laneOf) if (k2 !== lk && ov(lr, laneRect(L2.ai, L2.side, L2.k, L2.t1), 0.6)) return false;
    }
    const r = rectOfHut(c.h);
    if (keepHit(r, 1.2) || fixed.some((f) => ov(r, f, 1.0)) || taken.some((t) => ov(r, t, 0.9))) return false;
    for (const [, L2] of laneOf) if (!(c.t === 'l' && L2.ai === c.ai && L2.side === c.side && L2.k === c.k) && ov(r, laneRect(L2.ai, L2.side, L2.k, L2.t1), 0.6)) return false;
    return true;
  };
  const extraHuts = [];
  for (let extra = Math.max(0, want - huts.length); extra > 0; extra--) {
    let best = null, bd = Infinity;
    for (const c of cands) { const d = Math.hypot(c.h.x - CX, c.h.z - CZ); if (d < bd && okCand(c)) { best = c; bd = d; } }
    if (!best) break;
    best.done = true; taken.push(rectOfHut(best.h)); extraHuts.push(best);
    if (best.t === 'm') occ.add(key('m', best.ai, best.side, best.k));
    else { occ.add(key('l', best.ai, best.side, best.k, best.j, best.q)); const lk = key(best.ai, best.side, best.k), t1 = best.tt + HUT_FP.hw + 0.6, L0 = laneOf.get(lk); laneOf.set(lk, { ai: best.ai, side: best.side, k: best.k, t1: Math.max(t1, L0 ? L0.t1 : 0) }); }
  }
  // ---- マンション（テスト）：家が置けなくなったら、通りの先に 2 区画ぶん使って建てる（正面は通り）。はじめの 2 棟は A（12 部屋）、その先は C（24 部屋） ----
  const apts = [];
  const rectLocal = (x, z, rot, a) => { const fx = Math.sin(rot), fz = Math.cos(rot), rx = Math.cos(rot), rz = -Math.sin(rot); let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
    for (const lz of [a.z0, a.z1]) for (const lx of [a.x0, a.x1]) { const wx = x + fx * lz + rx * lx, wz = z + fz * lz + rz * lx; x0 = Math.min(x0, wx); x1 = Math.max(x1, wx); z0 = Math.min(z0, wz); z1 = Math.max(z1, wz); } return { x0, x1, z0, z1 }; };
  if (APT) {
    let left = Math.max(0, want - huts.length - extraHuts.length) + (APT.pinned || 0); // pinned：部屋を決めた人（config.village.aptRooms）の分も
    const aptAt = (ai, side, k, fp) => { const [ax, az, start] = ARMS[ai], px = -az, pz = ax, d = start + (k + 0.5) * PITCH, t = HS + fp.zf; return { x: CX + ax * d + px * side * t, z: CZ + az * d + pz * side * t, rot: rotOf(-px * side, -pz * side), d }; };
    while (left > 0 || apts.length < (APT.min || 0)) { // min：人が少なくても A を何棟か建てておく（空き部屋は空室のまま）
      const type = apts.length < 2 ? 'A' : 'C', fp = APT[type], cap = type === 'A' ? 12 : 24;
      let best = null, bd = Infinity;
      // 並べ方：北の通りの先（町と遊ぶの村で同じ）。1 棟目は広場にいちばん近い所、2 棟目はその向かい。そのあとも、となり→向かいの順で 2 棟ずつ向かい合わせに（A 2 棟、その奥に C 2 棟、…）
      const last = apts[apts.length - 1], ref = !last ? { x: CX, z: CZ } : apts.length % 2 ? { x: 2 * CX - last.x, z: last.z } : { x: CX, z: last.z }; // 奇数棟目のあとは向かい、偶数棟目のあとはそのとなり
      for (const arms of [[2], [0, 1, 2, 3]]) { if (best) break; for (const ai of arms) for (const side of [1, -1]) for (let k = 0; k < 40; k++) { // 北の通りに置けない時だけ、ほかの通りへ
        if (occ.has(key('m', ai, side, k)) || occ.has(key('m', ai, side, k + 1)) || isShop(ai, side, k) || isShop(ai, side, k + 1) || k < nBase(ai, side)) continue;
        if (k > 0 && !has(ai, side, k - 1)) continue; // 通りの家のつづき
        const p = aptAt(ai, side, k, fp), dd = Math.hypot(p.x - ref.x, p.z - ref.z);
        if (dd >= bd || p.d + PITCH > MAX_D) continue;
        const [ax, az] = ARMS[ai], e = p.d + PITCH + 3;
        const rr = ax ? { x0: Math.min(CX + ax * PH, CX + ax * e), x1: Math.max(CX + ax * PH, CX + ax * e), z0: CZ - RW, z1: CZ + RW } : { x0: CX - RW, x1: CX + RW, z0: Math.min(CZ + az * PH, CZ + az * e), z1: Math.max(CZ + az * PH, CZ + az * e) };
        if (keepHit(rr, 0.3, true)) continue;
        const r = rectLocal(p.x, p.z, p.rot, { x0: fp.x0, x1: fp.x1, z0: -fp.zb, z1: fp.zf + (HS - RW) }); // 前の庭（通りまで）も入れて
        if (keepHit(r, 1.5) || fixed.slice(3).some((q) => ov(r, q, 1.0)) || taken.some((q) => ov(r, q, 1.0))) continue;
        if ([...laneOf.values()].some((L2) => ov(r, laneRect(L2.ai, L2.side, L2.k, L2.t1), 0.8))) continue;
        best = { ...p, ai, side, k, type, cap }; bd = dd;
      } }
      if (!best) break;
      apts.push(best); left -= best.cap;
      occ.add(key('m', best.ai, best.side, best.k)); occ.add(key('m', best.ai, best.side, best.k + 1));
      taken.push(rectLocal(best.x, best.z, best.rot, { x0: APT[best.type].x0, x1: APT[best.type].x1, z0: -APT[best.type].zb, z1: APT[best.type].zf }));
      // 入口の前から通りまでの小道（はば 6）
      const fx = Math.sin(best.rot), fz = Math.cos(best.rot), zf = APT[best.type].zf;
      const pr = rectLocal(best.x, best.z, best.rot, { x0: -3, x1: 3, z0: zf, z1: zf + (HS - RW) + 0.2 }); road(pr.x0, pr.x1, pr.z0, pr.z1, 'door');
      void fx; void fz;
    }
  }
  let zN = 0;
  ARMS.forEach(([ax, az, start, nL, nR], ai) => {
    const px = -az, pz = ax;
    const nLots = Math.max(nL, nR);
    const mine = extraHuts.filter((m) => m.t === 'm' && m.ai === ai);
    const lastK = Math.max(nLots - 1, ...mine.map((m) => m.k), ...apts.filter((a) => a.ai === ai).map((a) => a.k + 1));
    const aptMid = (k, side) => apts.some((a) => a.ai === ai && a.side === side && a.k === k); // マンションの前（2 区画のまん中）には街灯を立てない
    // 店の側の いちばん先の街灯は、店の札の前に立たないよう、店の外側（通りの先の角）へ
    const shopSide = ax ? (nL < nLots ? 1 : nR < nLots ? -1 : 0) : 0;
    // 路地の口の街灯は、路地をよけて通りの先の側の角へ
    const lampAt = (k, side, d) => { const lane = laneOf.has(key(ai, side, k)) && d === start + k * PITCH + PITCH / 2; const dd = lane ? d + LW / 2 + 0.75 : d; const lx = CX + ax * dd + px * side * (RW + 0.9), lz = CZ + az * dd + pz * side * (RW + 0.9); if (siteHit({ x0: lx - 1.2, x1: lx + 1.2, z0: lz - 1.2, z1: lz + 1.2 })) return; /* 建設中の囲いに街灯がかからない */ deco.push({ t: 'lamp', x: CX + ax * dd + px * side * (RW + 0.9), z: CZ + az * dd + pz * side * (RW + 0.9) }); };
    for (let k = 0; k + 1 < nLots; k++) for (const side of [1, -1]) { const d = shopSide && side === shopSide && k === nLots - 2 ? start + (nLots - 1) * PITCH + Math.max(BAK_FP.hw, LSH_FP.hw) + 1.2 : start + k * PITCH + PITCH / 2; lampAt(k, side, d); }
    // のばした所の街灯（家と家のあいだ。店の側の店のすぐ先はさっきの街灯があるので置かない）
    for (let k = nLots - 1; k < lastK; k++) for (const side of [1, -1]) { if (shopSide && side === shopSide && k === nLots - 1) continue; if (aptMid(k, side)) continue; lampAt(k, side, start + k * PITCH + PITCH / 2); }
    const end = start + lastK * PITCH + HUT_FP.hw + 3;
    const far = az < 0 ? end + 2.5 : end;
    if (az < 0) zN = CZ - far;
    if (ax) road(CX + ax * PH, CX + ax * far, CZ - RW, CZ + RW); else road(CX - RW, CX + RW, CZ + az * PH, CZ + az * far);
  });
  // 路地（土。通りより少し低い：通りのふちから先だけなので重ならない）
  for (const [, L2] of laneOf) { const r = laneRect(L2.ai, L2.side, L2.k, L2.t1); paths.push({ ...r, kind: 'lane' }); }
  // 足した家は元の 20 軒のあと（広場に近い所から）
  for (const e of extraHuts) huts.push(e.h);
  road(CX - PH, CX + PH, CZ - PH, CZ + PH, 'stone');
  for (const sx of [1, -1]) deco.push({ t: 'bed', x: CX + sx * (PH - 4), z: CZ + (PH - 2.2), rot: 0 });
  for (const [sx, sz] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) deco.push({ t: 'lamp', x: CX + sx * (PH - 0.8), z: CZ + sz * (PH - 0.8) });
  for (const h of huts) doorPath(h, RW);
  return { huts, apts, plots, paths, deco, bak, lsh, lots, fc, lc, zN, PH, RW, HS, PITCH };
}

// 道の高さ（動画の単位）：地面 0 ＜ 家の前の小道 0.07 ＜ 土の通り 0.10 ＜ 石畳の目地 0.125 ＜ 石畳 0.16
const PATH_H = { door: 0.07, lane: 0.085, dirt: 0.10, stone: 0.16, asphalt: 0.08 }, STONE_BASE = 0.125; // asphalt：病院の車寄せ

// 家を押した時：1 人で住む家の中（js/homeinside.js。部屋は 1 つ）。v は住む人（いなければ空き家）
//   小屋 1 軒に 1 人なので、1 人で暮らす家として広めに（はば 7.6・奥行き 6.4＝7×6 マス）。壁の丸太などの見た目は小屋のまま。
//   まだ飾っていない人の部屋は、ベッドとチェストだけ（12/8 本人「インテリアも必要最小限、チェストとベッドだけでいい」。前は机・本だな・絵なども足していた）。自分で飾った人はその飾りのまま
export const HUT_LOOK = { kind: 'house', w: 6.6, d: 5.6, h: 4.8, wall: '#9b6b3d', roof: '#5e4026', roofType: 'gable', log: true, style: 'cabin' };
export const HUT_ROOM = { w: 7.6, d: 6.4 };
// apt：マンションの部屋の時の棟の種類（'A' もりのハイツ・'C' そらのテラス）。部屋の広さは家と同じで、中はマンションの部屋（js/decor3d.js の aptRoom）
export async function openVillageHouse(v, config, apt = null, opt = {}) { // opt.sleep：夜に家の中で寝ている（ベッドで布団をかけて Zzz）
  const { openHomeInside } = await import('../homeinside.js');
  const B = (config && config.buildings) || {};
  const look = apt ? { kind: 'house', w: HUT_LOOK.w, d: HUT_LOOK.d, h: HUT_LOOK.h, apt, ...HUT_ROOM } : { ...((B.hut && B.hut.look) || HUT_LOOK), ...HUT_ROOM };
  return openHomeInside({ v, look, sleep: !!(opt && opt.sleep) });
}

// 部屋を決めた人（config.village.aptRooms：{ 村人の key: 'C1-704' }）→ Map(key → { type, no, floor, room })。
//   A は 1〜3 階・C は 2〜7 階、どちらも 1 階に 4 部屋。いない人・ない部屋・同じ部屋の 2 人目は入れない（先に書いた方）
export function aptPins(cfg, villagers) {
  const out = new Map(), used = new Set(), have = new Set((villagers || []).map((v) => v && v.key));
  for (const [key, s] of Object.entries((cfg && cfg.village && cfg.village.aptRooms) || {})) {
    const m = /^([AC])(\d+)-(\d)0(\d)$/.exec(String(s || '').trim()); if (!m || !have.has(key)) continue;
    const type = m[1], no = +m[2], floor = +m[3], room = +m[4];
    if (no < 1 || (type === 'A' && no > 2) || room < 1 || room > 4 || floor < (type === 'A' ? 1 : 2) || floor > (type === 'A' ? 3 : 7)) continue;
    const id = `${type}${no}-${floor}0${room}`; if (used.has(id)) continue;
    used.add(id); out.set(key, { type, no, floor, room });
  }
  return out;
}

// マンションを押した時（テスト）：住んでいる人の一覧（〇階 〇号室）。名前を押すとその人の部屋（家の中と同じ。1 人 1 部屋）
export function openVillageApt(apt, config) {
  const old = document.getElementById('aptcard'); if (old) old.remove();
  const bg = document.createElement('div'); bg.id = 'aptcard';
  bg.style.cssText = 'position:fixed;inset:0;z-index:60;background:rgba(0,0,0,.35);display:flex;align-items:center;justify-content:center;padding:12px';
  const box = document.createElement('div');
  box.style.cssText = 'background:#fffaf0;border-radius:16px;width:min(420px,100%);max-height:80vh;display:flex;flex-direction:column;box-shadow:0 8px 30px rgba(0,0,0,.3);font-family:inherit';
  const one = 'white-space:nowrap;overflow:hidden;text-overflow:ellipsis';
  const top = apt.type === 'A' ? 3 : 7, low = apt.type === 'A' ? 1 : 2, floors = []; for (let f = top; f >= low; f--) floors.push(f); // 空き部屋も並べる（上の階から）
  const nRooms = floors.length * 4;
  box.innerHTML = `<div style="display:flex;align-items:center;gap:8px;padding:14px 16px 8px"><b style="font-size:18px;flex:1;${one}">${apt.name}</b><button id="aptclose" style="border:0;background:#eee;border-radius:10px;padding:6px 12px;font-size:15px;cursor:pointer;flex:none">とじる</button></div>
    <div style="padding:0 16px 8px;color:#7a5a3a;font-size:13px;${one}">${top} 階建て・${nRooms} 部屋（住んでいる ${apt.res.length}・空き ${nRooms - apt.res.length}）</div>
    <div id="aptlist" style="overflow:auto;padding:0 12px 14px"></div>`;
  bg.appendChild(box); document.body.appendChild(bg);
  const list = box.querySelector('#aptlist');
  for (const fl of floors) {
    const h = document.createElement('div'); h.textContent = fl + ' 階'; h.style.cssText = 'font-weight:700;color:#5e4026;margin:10px 4px 4px;font-size:14px'; list.appendChild(h);
    for (let room = 1; room <= 4; room++) {
      const r = apt.res.find((x) => x.floor === fl && x.room === room && x.v), b = document.createElement('button');
      b.style.cssText = 'display:flex;gap:10px;align-items:center;width:100%;text-align:left;border:1px solid #ead9bd;border-radius:10px;padding:8px 10px;margin:3px 0;font-size:15px;' + (r ? 'background:#fff;cursor:pointer' : 'background:#f6efe2;cursor:default');
      b.innerHTML = `<span style="color:#9b6b3d;flex:none">${fl}0${room} 号室</span><span style="flex:1;${one}"></span>`;
      b.lastChild.textContent = r ? (r.v.display || r.v.key) : '空き';
      if (r) b.onclick = () => { bg.remove(); openVillageHouse(r.v, config, apt.type); }; else b.style.color = '#a08b70';
      list.appendChild(b);
    }
  }
  const close = () => bg.remove();
  box.querySelector('#aptclose').onclick = close; bg.onclick = (e) => { if (e.target === bg) close(); };
}

export function buildVillage({ config, villagers, top = false, keep = [] }) { // top：トップの島に出す時（遊ぶ物＝ゲーセンの入口は付けない）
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
  // 確かめ用：?vfake=150 で住む人を 150 人まで足す（家・マンションの並びを見る。名札は「テスト 73」など）
  { const n = typeof location !== 'undefined' ? +(new URLSearchParams(location.search).get('vfake') || 0) : 0; for (let i = VILL.length; i < Math.min(n, 2000); i++) VILL.push({ key: 'vfake' + i, display: 'テスト ' + (i + 1), fake: true }); }
  // マンション（テスト）：config.village.apts か ?apts=1 の時だけ。家が置けなくなった分の人が住む
  const APTS = !!(cfg.village && cfg.village.apts) || (typeof location !== 'undefined' && /[?&]apts=1\b/.test(location.search || ''));
  const aptFp = (g) => { const b = new THREE.Box3().setFromObject(g); return { x0: b.min.x, x1: b.max.x, zb: -b.min.z, zf: b.max.z }; };
  // 部屋を決めた人（コメントで「〇〇号室に住みたい」。config.village.aptRooms）：家には入れず、その部屋に住む。PIN は key → { type, no, floor, room }
  const PIN = APTS ? aptPins(cfg, VILL) : new Map();
  const FREE = PIN.size ? VILL.filter((v) => !PIN.has(v.key)) : VILL; // 家とあいている部屋に順に入る人
  const pinMin = Math.max(0, ...[...PIN.values()].map((p) => (p.type === 'A' ? p.no : 2 + p.no))); // その部屋の棟まで建てる（はじめの 2 棟が A、その先が C）
  const APT_FP = APTS ? { A: aptFp(makeAptA()), C: aptFp(makeAptC()), min: Math.max(pinMin, +((cfg.village && cfg.village.aptsMin) ?? 1)), pinned: PIN.size } : null; // aptsMin：人が少なくても建てておく棟数（はじめは A）
  // 競技場（南東：南の通りの東の家と、東の通りの南の家の外側）と病院（南西：南の通りの西の家のうしろ・正面は南）。動画の単位
  //   競技場は 12/7 に東へ 6 ずらした（65 → 71。南の通りの東の 3 軒目の家の裏が、競技場の外の床にかかっていた）
  //   野球のために大きくした分は東と南へ（北と西の外壁の位置は前のまま。前は中心 71, 60）
  const STAD = { x: 74.4, z: 66.1 }, HOS = { x: -29, z: 29 };
  // 競技場・病院・薬局・ゲームセンター・動物園・釣り場はまだテスト：config.village.extras か ?extras=1 の時だけ。rot は正面の向き（0 が南 +z）
  const EXTRAS = !!(cfg.village && cfg.village.extras) || (typeof location !== 'undefined' && /[?&]extras=1\b/.test(location.search || ''));
  //   薬局：病院の駐車場の南（正面は北）。ゲームセンター：動物園へ行く道の北の空き地（動物園の柵と果樹園の柵の間の奥。正面は南・道を向き、入口から道へ土の小道）。
  //   動物園：西の通りの先（ゲートは東・通りの続き）。釣り場：東の通り（競技場への道）をさらに東へのばした先の岸
  const PHA = { x: -30, z: 74, rot: Math.PI }, ARC = { x: -71, z: -32.6, rot: 0 }, ZOO = { x: -96, z: 0, rot: Math.PI / 2 }, FISH = { x: 128, z: 0, ux: 1, uz: 0 };
  // 足す家と路地を置かない所：施設の外わく（測った大きさ）とその道。競技場はだ円（観客席・外壁）＋北のテニスコート
  const box = (c, x0, x1, z0, z1) => ({ x0: c.x + x0, x1: c.x + x1, z0: c.z + z0, z1: c.z + z1 });
  const KEEP = EXTRAS ? [
    box(STAD, -55, 55, -56, 38), box(STAD, 14, 34, -54.5, -44), { ...box(STAD, -3, 3, -56, -37), road: true }, // 競技場（スタンド・外壁・照明の塔・ゲートの床・テニスコートまで。四すみの照明があるので楕円でなく四角）
    box(HOS, -26, 14, -6.5, 24.5), { ...box(HOS, 14, 25, 11, 13.5), road: true }, box(PHA, -9, 6.6, -22, 5.7),
    box(ARC, -8.6, 9, -6, 29), box(ZOO, -21.3, 24, -24.3, 24.3),
  ] : [];
  // プラネタリウム（12/12 の動画のコメントでいちばんいいねが多かった建物。config.village.planetarium か ?planet=1 の時）：東の通りの北、パン屋の麦畑の東の空き地。正面（南）は東の通り
  //   家・路地・マンションは、この敷地と通りまでの石の道にかからない（今の家並みに重ならない所を選んだ。人が増えても、家はほかの空いた区画へ）
  const PLANET_ON = !!(cfg.village && cfg.village.planetarium) || (typeof location !== 'undefined' && /[?&]planet=1\b/.test(location.search || ''));
  const PLA = { x: 86, z: -28, rot: 0 };
  if (PLANET_ON) KEEP.push(box(PLA, -PLANET.plinth - 1.2, PLANET.plinth + 1.2, -PLANET.back - 1.2, PLANET.front + 0.8), { ...box(PLA, -2.6, 2.6, PLANET.front, -4 - PLA.z), road: true });
  KEEP.push(...keep); // トップの島：町の予定地（教会のシルエット・集会所からの小道。js/village_top.js）にも家・道を置かない
  const L = layoutA(HUT_FP, BAK_FP, LSH_FP, FREE.length, KEEP, APT_FP);
  if (EXTRAS) {
    L.paths.push({ x0: HOS.x - 26, x1: HOS.x + 14, z0: HOS.z + 6, z1: HOS.z + 24, kind: 'asphalt' }); // 病院の前の車寄せ・救急入口の前（車はまだ島に無いので駐車場は作らない）
    L.paths.push({ x0: HOS.x + 14, x1: -L.RW, z0: 40, z1: 42.5, kind: 'asphalt' });                  // 南の通りから車寄せへ（家と家のすき間）
    // 東の通りの先から、競技場の北のゲート（正面）へ土の道。37.4 は競技場の中心から外壁の外の床の先まで（makeStadium の RW1 + 1.4）
    const eastEnd = Math.max(...L.paths.filter((p) => p.kind === 'dirt' && p.z0 === -L.RW && p.x0 > 0).map((p) => p.x1));
    L.paths.push({ x0: eastEnd - 2, x1: STAD.x + 3, z0: -L.RW, z1: L.RW, kind: 'dirt' });
    L.paths.push({ x0: STAD.x - 3, x1: STAD.x + 3, z0: L.RW, z1: STAD.z - 37.4, kind: 'dirt' });
    L.paths.push({ x0: PHA.x - 3, x1: PHA.x + 3, z0: HOS.z + 23.5, z1: PHA.z - 5.5, kind: 'asphalt' });    // 病院の前から薬局の入口へ
    L.paths.push({ x0: ARC.x - 1, x1: ARC.x + 3, z0: ARC.z + 5.5, z1: -L.RW + 0.5, kind: 'dirt' });          // ゲームセンターの入口から動物園へ行く道へ（西の動物園の券売所をよける）
    { const zr = rectW({ x: ZOO.x, z: ZOO.z, rot: ZOO.rot }, -23.6, 23.6, 16.6, 19.2); L.paths.push({ ...zr, kind: 'dirt' }); } // 動物園のゲートの内の広場（ベンチ・水飲み場など）
    const westEnd = Math.min(...L.paths.filter((p) => p.kind === 'dirt' && p.z0 === -L.RW && p.x1 < 0).map((p) => p.x0));
    L.paths.push({ x0: ZOO.x + 19, x1: westEnd + 2, z0: -L.RW, z1: L.RW, kind: 'dirt' });                  // 西の通りの先から動物園のゲートへ（ゲートの中まで）
    L.paths.push({ x0: ZOO.x - 19, x1: ZOO.x + 19, z0: -3, z1: 3, kind: 'dirt' });                         // 動物園の中の道（ゲートから奥へ）
    L.paths.push({ x0: ZOO.x - 2, x1: ZOO.x + 2, z0: -22, z1: 22, kind: 'dirt' });                         // 動物園の中の道（左右の囲いの間）
    L.paths.push({ x0: STAD.x + 1, x1: FISH.x, z0: -L.RW, z1: L.RW, kind: 'dirt' });                       // 競技場への道の先から釣り場へ
  }
  if (PLANET_ON) L.paths.push({ x0: PLA.x - 2.2, x1: PLA.x + 2.2, z0: PLA.z + PLANET.front - 0.2, z1: -L.RW, kind: 'stone' }); // 階段の前から東の通りへ石の道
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
    const v = FREE[i];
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

  // ---- マンション（テスト）：家に入りきらなかった人が住む。1 人 1 部屋（A は 1〜3 階、C は 2〜7 階に 4 部屋ずつ） ----
  const apts = [];
  { let vi = L.huts.length, nA = 0, nC = 0;
    for (const a of L.apts || []) {
      const g = a.type === 'A' ? makeAptA() : makeAptC();
      g.position.set(a.x, 0, a.z); g.rotation.y = a.rot; root.add(g); solidOf(g, 'apt');
      const name = a.type === 'A' ? `もりのハイツ ${++nA}号棟` : `そらのテラス ${++nC}号棟`;
      const res = [], no = a.type === 'A' ? nA : nC, low = a.type === 'A' ? 1 : 2;
      for (const [key, p] of PIN) if (p.type === a.type && p.no === no) res.push({ v: VILL.find((x) => x.key === key), floor: p.floor, room: p.room });
      for (let r = 0; r < a.cap && vi < FREE.length; r++) {
        const floor = low + Math.floor(r / 4), room = (r % 4) + 1;
        if (res.some((q) => q.floor === floor && q.room === room)) continue; // 決まった人の部屋はとばす
        res.push({ v: FREE[vi++], floor, room });
      }
      res.sort((p, q) => p.floor - q.floor || p.room - q.room);
      const fp = APT_FP[a.type], fx = Math.sin(a.rot), fz = Math.cos(a.rot), rx = Math.cos(a.rot), rz = -Math.sin(a.rot), lat = -4.6; // 入口の小道（はば 6）の左
      const sign = makeSign(name, { w: 5.2, h: 0.95, postH: 1.15, bg: '#fff8e6' });
      sign.position.set(a.x + fx * (fp.zf + 1.2) + rx * lat, 0, a.z + fz * (fp.zf + 1.2) + rz * lat); sign.rotation.y = a.rot;
      root.add(sign); solidOf(sign, 'sign');
      apts.push({ g, x: a.x * K, z: a.z * K, rot: a.rot, type: a.type, name, res, sign });
    }
  }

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
      for (let i = 0; i < 6; i++) for (let j = 0; j < 2; j++) { const fx0 = -bw / 2 + 0.42 + i * (bw - 0.84) / 5, fz0 = -bd / 2 + 0.48 + j * (bd - 0.96), c = FL[(((i + j * 2 + Math.round(d.x)) % FL.length) + FL.length) % FL.length]; // 西側（x が負）でも色がぬけないように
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
  const anims = []; // 動く物（動物・釣り人・小舟）：描く前に毎回まわす
  const ctx = (p) => ({ root, scene, x: p.x, z: p.z, rot: p.rot || 0, solidRect, solidOf, addPad: (q) => pads.push(q), anims });
  const stadium = EXTRAS ? makeStadium(ctx(STAD)) : null;
  const hospital = EXTRAS ? makeHospital(ctx(HOS)) : null;
  const extras = EXTRAS ? { pharmacy: makePharmacy(ctx(PHA)), arcade: makeArcade(ctx(ARC)), zoo: makeZoo(ctx(ZOO)) } : null;
  // プラネタリウム：押すとすぐ中（星空のドームと座席。js/planetarium.js）
  let planetarium = null;
  if (PLANET_ON) {
    const g = makePlanetarium(); g.position.set(PLA.x, 0, PLA.z); g.rotation.y = PLA.rot; root.add(g);
    // 当たり：丸い台は円に近い 3 つの四角で（四角 1 つだと、まわりの道の角まで通れなくなる）、玄関と階段は 1 つ
    const P0 = PLANET.plinth, c45 = P0 * 0.72;
    solidRect(PLA.x - c45, PLA.x + c45, PLA.z - P0, PLA.z + P0, 'planetarium'); solidRect(PLA.x - P0, PLA.x + P0, PLA.z - c45, PLA.z + c45, 'planetarium');
    solidRect(PLA.x - 5.7, PLA.x + 5.7, PLA.z + P0 - 1, PLA.z + PLANET.front - 0.2, 'planetarium');
    planetarium = { group: g, open: () => import('../planetarium.js').then((m) => m.openPlanetariumInside()) };
  }
  // 看板を押した時（押したら返事の文。押していなければ null）
  const _rc = new THREE.Raycaster();
  function tap(ray) {
    _rc.set(ray.origin, ray.direction);
    if (planetarium && _rc.intersectObject(planetarium.group, true).length) { planetarium.open(); return 'プラネタリウムの中へ'; }
    if (stadium && _rc.intersectObject(stadium.board, true).length) { const f = stadium.setField({ soccer: 'rugby', rugby: 'baseball', baseball: 'track' }[stadium.field] || 'soccer'); return { rugby: 'ラグビーのラインにしました', baseball: '野球の球場にしました', track: 'トラックと芝だけにしました' }[f] || 'サッカーのラインにしました'; }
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

  // ---- 釣り場：道の先（FISH）から外へ進んで岸を見つけ、そこから海へ桟橋を出す ----
  const noTree = []; // 木・岩を置かない所（動画の単位）
  if (EXTRAS) {
    let s = 0; while (s < 200 && shoreDist(ISLE, (FISH.x + FISH.ux * s) * K, (FISH.z + FISH.uz * s) * K) > 0) s += 0.25;
    const fv = VILL.slice(3).concat(Array.from({ length: 5 }, (_, i) => ({ key: 'fisher' + i, skin: i + 3 }))).slice(0, 5);
    const FC = ctx({ x: FISH.x + FISH.ux * s, z: FISH.z + FISH.uz * s, rot: Math.atan2(FISH.ux, FISH.uz) });
    extras.fishing = makeFishing({ ...FC, isle: ISLE, Lland: s, Lsea: 17, villagers: fv });
    noTree.push(rectW(FC, -11, 11, -s - 4, 2)); // 桟橋の陸の上とベンチのまわりは木を置かない
    noTree.push(rectW(ARC, -11, 11, -8, 10)); // ゲームセンターのまわり・入口の前は木・岩を置かない
  }
  if (anims.length) { const t0 = performance.now(); scene.onBeforeRender = () => { const t = (performance.now() - t0) / 1000; for (const f of anims) f(t); }; }

  // ---- 岩（ごつごつの自然な岩）と木：村の外の草地に。北の端（通りの先）は草だけにする ----
  {
    const rng = makeRng('village-rocks');
    const freeAt = (x, z, r) => shoreDist(ISLE, x, z) > SANDW + r && !solids.some((s) => x > s.x0 - r - 1.2 && x < s.x1 + r + 1.2 && z > s.z0 - r - 1.2 && z < s.z1 + r + 1.2) && onPath(x / K, z / K) === 0 && !(z < L.zN * K + 4 && Math.abs(x) < 26)
      && !(EXTRAS && Math.abs(x - (HOS.x - 6) * K) < 16 && z > (HOS.z + 24) * K && z < (HOS.z + 48) * K) // 病院の前（薬局への道のまわり）は木を置かない（正面が見えるように）
      && !noTree.some((q) => x > q.x0 * K - r && x < q.x1 * K + r && z > q.z0 * K - r && z < q.z1 * K + r);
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
  const blocked = (x, z, pad = CLEAR) => { const list = buckets.get(Math.floor(x / BK) * 4096 + Math.floor(z / BK)); if (list) for (const s of list) if (!s.off && x > s.x0 - pad && x < s.x1 + pad && z > s.z0 - pad && z < s.z1 + pad) return true; return false; };
  const walkable = (x, z) => shoreDist(ISLE, x, z) > 0.7 && !blocked(x, z);
  const lineOk = (a, b) => { const n = Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / 0.15); for (let i = 1; i <= n; i++) { const k = i / n; if (!walkable(a.x + (b.x - a.x) * k, a.z + (b.z - a.z) * k)) return false; } return true; };
  const RG = RI + 2; // 升は氷の島まで
  const S = 0.5, O = -RG, N = Math.ceil((2 * RG) / S) + 1;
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
    while (heap.length && guard++ < 200000) {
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
  // ゲームセンター（EXTRAS）：入口の前に来ると「あそぶ」が出て、押すとゲーセンの画面（js/play/arcade.js）
  let arcadeNear = null;
  // 競技場の試合（EXTRAS。トップの島では動かさない）：決まった時間ごとに村人が集まって試合（js/play/stadiumgames.js。?stadiumtest=1 ですぐ見られる）
  if (EXTRAS && !top && typeof document !== 'undefined') import('./stadiumgames.js').then((m) => { extras.games = m.startStadiumGames({ scene, K, STAD, stadium, houses, findPath, nearestWalkable, walkable, floorAt }); }).catch((e) => console.warn('stadiumgames', e));
  if (EXTRAS && !top && typeof document !== 'undefined') import('./arcade.js').then((m) => { const e = toW(ARC, 0, 9.0); arcadeNear = m.attachArcade({ x: e.x * K, z: e.z * K, r: 4.5 * K, parent: document.querySelector('.pvillage') || undefined }); }) /* 持ち物だけの遊ぶ（ログインした人の「村」タイル・js/play/invonly.js）は .pvillage の中に出す */.catch(() => {});
  function follow(target) { _t.set(target.x, 0, target.z); sun.target.position.copy(_t); sun.position.copy(_t).add(SUN_OFF); if (arcadeNear) arcadeNear(target); }
  follow({ x: 0, z: 0 });
  const start = { x: 0, z: (L.PH - 4) * K, yaw: Math.PI }; // 広場の南のほう、北（予定地のほう）を向く
  const info = { huts: houses.length, solids: solids.length, R: RI, north: L.zN * K, layout: { bak: { x: L.bak.x * K, z: L.bak.z * K }, lsh: { x: L.lsh.x * K, z: L.lsh.z * K }, fc: { x: L.fc.x * K, z: L.fc.z * K }, lc: { x: L.lc.x * K, z: L.lc.z * K }, plots: L.plots.map((p) => ({ x: p.x * K, z: p.z * K })), stadium: EXTRAS ? { x: STAD.x * K, z: STAD.z * K } : null, hospital: EXTRAS ? { x: HOS.x * K, z: HOS.z * K } : null, planetarium: PLANET_ON ? { x: PLA.x * K, z: PLA.z * K, rot: PLA.rot } : null } };
  if (EXTRAS) Object.assign(info.layout, { pharmacy: { x: PHA.x * K, z: PHA.z * K }, arcade: { x: ARC.x * K, z: ARC.z * K }, zoo: { x: ZOO.x * K, z: ZOO.z * K }, fishing: { x: extras.fishing.group.position.x * K, z: extras.fishing.group.position.z * K, rot: extras.fishing.group.rotation.y } });
  const padAt = (x, z) => padH(x / K, z / K) * K; // 道でない床（競技場のトラック・テニスコートなど）の高さ。トップは道の板だけ低くするので分けて使う
  return { scene, sun, root, houses, apts, shops, solids, walkable, lineOk, findPath, floorAt, padAt, nearestWalkable, follow, start, info, K, isle: ISLE, stadium, hospital, extras, planetarium, tap, houseAt };
}

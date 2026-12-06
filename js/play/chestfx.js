// 宝箱が開いてアイテムが出る演出（部品・テスト。使う場所はあとで決める）
//   chestReveal({ rarity, name, icon, onClose }) で画面のまん中にパネルを出す。
//   流れ：宝箱がぽつんと置かれる → カタカタ揺れる → すき間から金の光の筋が扇に広がる → ふたが開き、アイテムが浮かぶ
//         → 上にレア度とアイテム名、下にボタン 2 つ（受け取る・もう一回）
//   rarity：'legend'（レジェンダリー）・'rare'（レア）・'common'（ふつう）。日本語の名前でもよい。光の色と強さが変わる
//   icon：'crown'・'gem'・'apple'（中のドット絵）か、画像の URL・data: か、絵文字 1 つ
//   onClose(how)：how は 'take'（受け取る）か 'again'（もう一回）
//   単体で見る：play.html?chestfx=1&extras=1（EXTRAS の時だけ。js/playgate.js から chestDemo() を呼ぶ）
//   魔法陣は使わない。
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { sfx, sfxUnlock, sfxPreload } from './arcsfx.js';

const FONT = '"BIZ UDPGothic", "Yu Gothic", "Meiryo", sans-serif';

// ---------- レア度 ----------
export const RARITY = {
  legend: { label: 'レジェンダリー', ray: 0xffd34a, glow: 0xffc83a, inner: 0xffb020, rays: 16, len: 3.3, spread: 1.35, alpha: 0.9, spark: 30, bits: 56, shake: 1.0, light: 3.2,
    pill: 'linear-gradient(180deg,#fff4a8 0%,#ffd23a 45%,#ff9a1a 100%)', pillFg: '#7a3a00', pillEdge: '#c86a00' },
  rare: { label: 'レア', ray: 0xc9a2ff, glow: 0xb48cff, inner: 0x9a7cff, rays: 11, len: 2.7, spread: 1.1, alpha: 0.85, spark: 16, bits: 28, shake: 0.75, light: 2.2,
    pill: 'linear-gradient(180deg,#f3e8ff 0%,#bb8cff 45%,#7a48e0 100%)', pillFg: '#ffffff', pillEdge: '#4a2a9a' },
  common: { label: 'ふつう', ray: 0xfff3c8, glow: 0xfff0b0, inner: 0xffe6a0, rays: 7, len: 2.0, spread: 0.85, alpha: 0.5, spark: 7, bits: 12, shake: 0.5, light: 1.3,
    pill: 'linear-gradient(180deg,#eaffd8 0%,#9be07a 45%,#4fae3c 100%)', pillFg: '#ffffff', pillEdge: '#2f7a22' },
};
const RAR_ALIAS = { legendary: 'legend', 'レジェンダリー': 'legend', 'レア': 'rare', 'ふつう': 'common', normal: 'common' };
const rarityOf = (r) => RARITY[RAR_ALIAS[r] || r] || RARITY.common;

// ---------- ドット絵のアイコン（16×16。. は透明） ----------
const PIX = {
  crown: { pal: { o: '#6b3a00', y: '#ffcf3a', h: '#fff2a8', d: '#e09a10', r: '#e83a4a', b: '#3a8ee8' }, rows: [
    '..o....oo....o..', '.oho..ohho..oho.', '.oyo..oyyo..oyo.', '.oyyo.oyyo.oyyo.', '.oyyyooyyooyyyo.', '.ohyyyyyyyyyyyo.',
    '.ohyrryyyybbydo.', '.ohyrryyyybbydo.', '.ohyyyyyyyyyydo.', '.oddddddddddddo.', '.oooooooooooooo.'] },
  gem: { pal: { o: '#1d3f8a', w: '#ffffff', l: '#bfe8ff', m: '#5fb4ff', d: '#2f6fd6' }, rows: [
    '....oooooooo....', '...owwlmmmmdo...', '..owllmmmmmddo..', '.oooooooooooooo.', '.owlllmmmmmmddo.', '..owllmmmmmddo..',
    '...owlmmmmmdo...', '....owlmmmdo....', '.....owmmdo.....', '......omdo......', '.......oo.......'] },
  apple: { pal: { o: '#5a1a10', r: '#e8453a', h: '#ff9a8a', d: '#b02a22', g: '#4fbf3a', s: '#7a4a1a' }, rows: [
    '........sgg.....', '........sggg....', '...ooooosoooo...', '..ohhrrrrrrrro..', '.ohhrrrrrrrrrdo.', '.ohrrrrrrrrrrdo.',
    '.orrrrrrrrrrrdo.', '.orrrrrrrrrrrdo.', '.orrrrrrrrrrddo.', '..orrrrrrrrddo..', '..ordrrrrrdddo..', '...oddo..oddo...', '....oo....oo....'] },
};

function iconCanvas(icon) {
  const cv = document.createElement('canvas'); cv.width = cv.height = 192;
  const g = cv.getContext('2d'); g.imageSmoothingEnabled = false;
  const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.magFilter = THREE.NearestFilter; tex.minFilter = THREE.LinearFilter;
  const P = typeof icon === 'string' ? PIX[icon] : null;
  if (P || icon == null || icon === '') {
    const p = P || PIX.gem, n = p.rows.length, s = 11, oy = Math.round((192 - n * s) / 2), ox = Math.round((192 - 16 * s) / 2);
    p.rows.forEach((row, y) => { for (let x = 0; x < 16; x++) { const c = p.pal[row[x]]; if (c) { g.fillStyle = c; g.fillRect(ox + x * s, oy + y * s, s, s); } } });
  } else if (typeof icon === 'string' && /^(data:|https?:|\.{0,2}\/)|\.(png|svg|jpe?g|webp|gif)$/i.test(icon)) {
    const im = new Image(); im.onload = () => { const k = Math.min(160 / im.width, 160 / im.height); const w = im.width * k, h = im.height * k; g.drawImage(im, (192 - w) / 2, (192 - h) / 2, w, h); tex.needsUpdate = true; }; im.src = icon;
  } else if (icon instanceof HTMLCanvasElement || icon instanceof HTMLImageElement) {
    const k = Math.min(160 / (icon.width || 1), 160 / (icon.height || 1)); g.drawImage(icon, (192 - icon.width * k) / 2, (192 - icon.height * k) / 2, icon.width * k, icon.height * k);
  } else {
    g.font = `140px ${FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(String(icon), 96, 104);
  }
  tex.needsUpdate = true; return tex;
}

// ---------- 光の絵（canvas） ----------
function rayTex() { // 細い根元から上へ広がるくさび。上と左右はぼかす
  const cv = document.createElement('canvas'); cv.width = 64; cv.height = 256; const g = cv.getContext('2d');
  const lg = g.createLinearGradient(0, 256, 0, 0); lg.addColorStop(0, 'rgba(255,255,255,1)'); lg.addColorStop(0.55, 'rgba(255,255,255,0.55)'); lg.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = lg; g.beginPath(); g.moveTo(30, 256); g.lineTo(34, 256); g.lineTo(64, 0); g.lineTo(0, 0); g.closePath(); g.fill();
  g.globalCompositeOperation = 'destination-in';
  const hg = g.createLinearGradient(0, 0, 64, 0); hg.addColorStop(0, 'rgba(0,0,0,0)'); hg.addColorStop(0.5, 'rgba(0,0,0,1)'); hg.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = hg; g.fillRect(0, 0, 64, 256);
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; return t;
}
function glowTex() {
  const cv = document.createElement('canvas'); cv.width = cv.height = 128; const g = cv.getContext('2d');
  const rg = g.createRadialGradient(64, 64, 0, 64, 64, 64); rg.addColorStop(0, 'rgba(255,255,255,1)'); rg.addColorStop(0.35, 'rgba(255,255,255,0.45)'); rg.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = rg; g.fillRect(0, 0, 128, 128); const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; return t;
}
function starTex() { // 4 本の光のキラキラ
  const cv = document.createElement('canvas'); cv.width = cv.height = 64; const g = cv.getContext('2d');
  const rg = g.createRadialGradient(32, 32, 0, 32, 32, 14); rg.addColorStop(0, 'rgba(255,255,255,1)'); rg.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = rg; g.fillRect(0, 0, 64, 64);
  g.fillStyle = '#fff'; g.beginPath(); g.moveTo(32, 0); g.quadraticCurveTo(35, 29, 64, 32); g.quadraticCurveTo(35, 35, 32, 64); g.quadraticCurveTo(29, 35, 0, 32); g.quadraticCurveTo(29, 29, 32, 0); g.fill();
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; return t;
}
function shadowTex() {
  const cv = document.createElement('canvas'); cv.width = cv.height = 64; const g = cv.getContext('2d');
  const rg = g.createRadialGradient(32, 32, 0, 32, 32, 32); rg.addColorStop(0, 'rgba(40,60,20,0.55)'); rg.addColorStop(0.7, 'rgba(40,60,20,0.25)'); rg.addColorStop(1, 'rgba(40,60,20,0)');
  g.fillStyle = rg; g.fillRect(0, 0, 64, 64); return new THREE.CanvasTexture(cv);
}

// ---------- 3D の部品 ----------
const mat = (c, o = {}) => new THREE.MeshStandardMaterial({ color: c, roughness: o.r ?? 0.75, metalness: o.m ?? 0, emissive: o.e ?? 0x000000, emissiveIntensity: o.ei ?? 1 });
function rb(par, x0, x1, y0, y1, z0, z1, m, r = 0.02) {
  const w = x1 - x0, h = y1 - y0, d = z1 - z0; const rr = Math.max(0.002, Math.min(r, w / 2 - 0.001, h / 2 - 0.001, d / 2 - 0.001));
  const o = new THREE.Mesh(new RoundedBoxGeometry(w, h, d, 3, rr), m); o.position.set((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2); o.castShadow = o.receiveShadow = true; par.add(o); return o;
}
function sph(par, r, x, y, z, m, sx = 1, sy = 1, sz = 1) { const o = new THREE.Mesh(new THREE.SphereGeometry(r, 16, 12), m); o.position.set(x, y, z); o.scale.set(sx, sy, sz); o.castShadow = true; par.add(o); return o; }

// 宝箱：大きさ W×D×H（ふたは別。lidPivot を x 軸で回すと開く）
const W = 1.7, D = 1.05, H = 0.82, T = 0.09, RIM = 0.14;
function buildChest() {
  const root = new THREE.Group();
  const wood = [mat(0xc98242), mat(0xb4692f)], groove = mat(0x5a3014, { r: 0.9 }), inside = mat(0x6e3c18, { r: 0.95 });
  const gold = mat(0xf2c240, { r: 0.32, m: 0.45, e: 0x5a3a00, ei: 0.35 }), goldD = mat(0xc98a18, { r: 0.4, m: 0.4, e: 0x3a2200, ei: 0.3 }), dark = mat(0x2a1606, { r: 0.9 });
  const base = new THREE.Group(); root.add(base);
  // 底と内側の壁（こげ茶。開いた時の中）
  rb(base, -W / 2 + 0.01, W / 2 - 0.01, 0, 0.09, -D / 2 + 0.01, D / 2 - 0.01, inside, 0.02);
  rb(base, -W / 2 + 0.02, W / 2 - 0.02, 0.02, H, D / 2 - T, D / 2 - 0.03, inside, 0.015);
  rb(base, -W / 2 + 0.02, W / 2 - 0.02, 0.02, H, -D / 2 + 0.03, -D / 2 + T, inside, 0.015);
  rb(base, -W / 2 + 0.03, -W / 2 + T, 0.02, H, -D / 2 + 0.02, D / 2 - 0.02, inside, 0.015);
  rb(base, W / 2 - T, W / 2 - 0.03, 0.02, H, -D / 2 + 0.02, D / 2 - 0.02, inside, 0.015);
  // 外の板（3 段。すき間の奥は溝の色）
  const ph = (H - 0.03) / 3, gp = 0.013;
  for (let i = 0; i < 3; i++) {
    const y0 = 0.015 + i * ph + gp, y1 = y0 + ph - gp * 2, m = wood[i % 2];
    rb(base, -W / 2 + 0.05, W / 2 - 0.05, y0, y1, D / 2 - 0.04, D / 2 + 0.005, m, 0.018); // 前
    rb(base, -W / 2 + 0.05, W / 2 - 0.05, y0, y1, -D / 2 - 0.005, -D / 2 + 0.04, m, 0.018); // 後ろ
    rb(base, -W / 2 - 0.005, -W / 2 + 0.04, y0, y1, -D / 2 + 0.05, D / 2 - 0.05, wood[(i + 1) % 2], 0.018); // 左
    rb(base, W / 2 - 0.04, W / 2 + 0.005, y0, y1, -D / 2 + 0.05, D / 2 - 0.05, wood[(i + 1) % 2], 0.018); // 右
  }
  rb(base, -W / 2 + 0.01, W / 2 - 0.01, 0.0, H - 0.005, D / 2 - 0.05, D / 2 - 0.02, groove, 0.01); // 板の溝の奥（前）
  rb(base, -W / 2 + 0.01, W / 2 - 0.01, 0.0, H - 0.005, -D / 2 + 0.02, -D / 2 + 0.05, groove, 0.01);
  rb(base, -W / 2 + 0.02, -W / 2 + 0.05, 0.0, H - 0.005, -D / 2 + 0.01, D / 2 - 0.01, groove, 0.01);
  rb(base, W / 2 - 0.05, W / 2 - 0.02, 0.0, H - 0.005, -D / 2 + 0.01, D / 2 - 0.01, groove, 0.01);
  // 金の角・帯・びょう
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const x0 = sx > 0 ? W / 2 - 0.1 : -W / 2 - 0.02, z0 = sz > 0 ? D / 2 - 0.1 : -D / 2 - 0.02;
    rb(base, x0, x0 + 0.12, 0, H, z0, z0 + 0.12, gold, 0.025);
  }
  for (const cx of [-0.5, 0.5]) {
    rb(base, cx - 0.075, cx + 0.075, 0, H, D / 2 - 0.02, D / 2 + 0.03, gold, 0.02);
    rb(base, cx - 0.075, cx + 0.075, 0, H, -D / 2 - 0.03, -D / 2 + 0.02, gold, 0.02);
    for (const y of [0.16, 0.42, 0.68]) sph(base, 0.026, cx, y, D / 2 + 0.03, goldD, 1, 1, 0.7);
    // ちょうつがい（後ろ）
    const hg = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.2, 16), goldD); hg.rotation.z = Math.PI / 2; hg.position.set(cx, H, -D / 2 - 0.035); hg.castShadow = true; base.add(hg);
  }
  // じょう前（箱の側）とかぎ穴
  rb(base, -0.17, 0.17, H - 0.34, H - 0.02, D / 2 - 0.01, D / 2 + 0.065, gold, 0.035);
  rb(base, -0.13, 0.13, H - 0.30, H - 0.06, D / 2 + 0.05, D / 2 + 0.075, goldD, 0.02);
  const kh = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.02, 16), dark); kh.rotation.x = Math.PI / 2; kh.position.set(0, H - 0.15, D / 2 + 0.08); base.add(kh);
  rb(base, -0.018, 0.018, H - 0.25, H - 0.15, D / 2 + 0.07, D / 2 + 0.09, dark, 0.006);
  // 中の金貨の山
  const coins = new THREE.Group(); base.add(coins);
  sph(coins, 1, 0, 0.09, 0, gold, 0.66, 0.26, 0.36);
  for (let i = 0; i < 9; i++) {
    const a = i * 2.4, rr = 0.15 + (i % 3) * 0.14; const c = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.022, 18), i % 2 ? gold : goldD);
    const x = Math.cos(a) * rr * 1.5, z = Math.sin(a) * rr * 0.7; const top = 0.09 + 0.26 * Math.sqrt(Math.max(0, 1 - (x / 0.66) ** 2 - (z / 0.36) ** 2));
    c.position.set(x, top + 0.005, z); c.rotation.set(0.3 * Math.sin(a), 0, 0.3 * Math.cos(a)); coins.add(c);
  }
  // ふた（後ろの上の辺で回る）
  const lidPivot = new THREE.Group(); lidPivot.position.set(0, H, -D / 2); root.add(lidPivot);
  const lid = new THREE.Group(); lidPivot.add(lid);
  rb(lid, -W / 2 + 0.01, W / 2 - 0.01, 0.003, RIM, 0.01, D - 0.01, inside, 0.015); // ふたの裏
  rb(lid, -W / 2 + 0.05, W / 2 - 0.05, 0.012, RIM, D - 0.04, D + 0.005, wood[1], 0.018);
  rb(lid, -W / 2 + 0.05, W / 2 - 0.05, 0.012, RIM, -0.005, 0.04, wood[1], 0.018);
  rb(lid, -W / 2 - 0.005, -W / 2 + 0.04, 0.012, RIM, 0.05, D - 0.05, wood[0], 0.018);
  rb(lid, W / 2 - 0.04, W / 2 + 0.005, 0.012, RIM, 0.05, D - 0.05, wood[0], 0.018);
  const r = D / 2, cyl = (rad, w, a0, a1, m) => { const g = new THREE.CylinderGeometry(rad, rad, w, 40, 1, false, a0, a1 - a0); g.rotateZ(Math.PI / 2); const o = new THREE.Mesh(g, m); o.position.set(0, RIM, D / 2); o.castShadow = o.receiveShadow = true; lid.add(o); return o; };
  cyl(r - 0.03, W - 0.02, 0, Math.PI, groove); // 丸いふたの芯（溝の色）
  const NP = 5, gap = 0.012;
  for (let i = 0; i < NP; i++) cyl(r + 0.004, W - 0.1, (Math.PI / NP) * i + gap, (Math.PI / NP) * (i + 1) - gap, wood[i % 2]);
  for (const cx of [-0.5, 0.5]) { // 金の帯（ふた）
    const g = new THREE.CylinderGeometry(r + 0.035, r + 0.035, 0.15, 40, 1, false, 0, Math.PI); g.rotateZ(Math.PI / 2); const o = new THREE.Mesh(g, gold); o.position.set(cx, RIM, D / 2); o.castShadow = true; lid.add(o);
    rb(lid, cx - 0.075, cx + 0.075, 0.012, RIM + 0.005, -0.03, D + 0.03, gold, 0.02);
    sph(lid, 0.026, cx, RIM + r + 0.035, D / 2, goldD, 1, 0.7, 1);
    sph(lid, 0.026, cx, RIM + (r + 0.035) * Math.sin(1.0), D / 2 + (r + 0.035) * Math.cos(1.0), goldD, 1, 1, 1);
  }
  for (const sx of [-1, 1]) { // ふたの角
    const x0 = sx > 0 ? W / 2 - 0.1 : -W / 2 - 0.02;
    rb(lid, x0, x0 + 0.12, 0.012, RIM, D - 0.1, D + 0.02, gold, 0.025);
    rb(lid, x0, x0 + 0.12, 0.012, RIM, -0.02, 0.1, gold, 0.025);
  }
  // 留め金（ふたの側）：ふたの前の面から、箱のじょう前の前へ垂れる
  rb(lid, -0.1, 0.1, 0.02, RIM + 0.06, D - 0.02, D + 0.1, gold, 0.03);
  rb(lid, -0.1, 0.1, -0.075, 0.03, D + 0.075, D + 0.11, gold, 0.02);
  // 開いた時の中の光
  const innerGlow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex(), color: 0xffd060, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0 }));
  innerGlow.position.set(0, H - 0.05, 0); innerGlow.scale.set(1.6, 0.9, 1); base.add(innerGlow);
  return { root, lidPivot, innerGlow };
}

// 台（島の草の丸い台）
function buildStand() {
  const g = new THREE.Group();
  const soil = new THREE.Mesh(new THREE.CylinderGeometry(1.32, 1.18, 0.34, 40), mat(0xa0683a, { r: 0.95 })); soil.position.y = -0.2; soil.receiveShadow = true; g.add(soil);
  const grass = new THREE.Mesh(new THREE.CylinderGeometry(1.38, 1.36, 0.1, 40), mat(0x78cc4e, { r: 0.9 })); grass.position.y = -0.05; grass.receiveShadow = true; g.add(grass);
  const lip = new THREE.Mesh(new THREE.TorusGeometry(1.37, 0.05, 10, 48), mat(0x5fb03c, { r: 0.9 })); lip.rotation.x = Math.PI / 2; lip.position.y = -0.03; g.add(lip);
  for (let i = 0; i < 10; i++) { // 草のふさ（前の方だけ。宝箱にかからない所）
    const a = Math.PI * (0.12 + 0.76 * (i / 9)), rr = 1.2; const tuft = new THREE.Mesh(new THREE.ConeGeometry(0.05, 0.16, 6), mat(i % 2 ? 0x62bb3e : 0x8ad85c));
    tuft.position.set(Math.cos(a) * rr, 0.06, Math.sin(a) * rr); tuft.rotation.z = (i % 3 - 1) * 0.25; tuft.castShadow = true; g.add(tuft);
  }
  const sh = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 1.6), new THREE.MeshBasicMaterial({ map: shadowTex(), transparent: true, depthWrite: false }));
  sh.rotation.x = -Math.PI / 2; sh.position.y = 0.002; g.add(sh);
  return g;
}

// ---------- 見た目（HTML） ----------
let cssDone = false;
function addCss() {
  if (cssDone) return; cssDone = true;
  const s = document.createElement('style');
  s.textContent = `
.cfx-back{position:fixed;inset:0;z-index:9000;display:flex;align-items:center;justify-content:center;background:rgba(18,46,84,.5);font-family:${FONT}}
.cfx-panel{position:relative;width:min(560px,94vw);height:min(660px,calc(100vh - 110px));border-radius:24px;overflow:hidden;
  background:radial-gradient(ellipse at 50% 42%,#e8f8ff 0%,#9edcff 32%,#55b6ef 70%,#3a94dc 100%);border:4px solid #fff;box-shadow:0 12px 40px rgba(10,40,90,.45),inset 0 -6px 0 rgba(20,80,160,.25)}
.cfx-panel canvas{position:absolute;inset:0;width:100%;height:100%;display:block}
.cfx-head{position:absolute;left:12px;right:12px;top:16px;display:flex;flex-direction:column;align-items:center;gap:8px;pointer-events:none}
.cfx-rar{display:inline-block;max-width:100%;box-sizing:border-box;white-space:nowrap;overflow:hidden;font-weight:900;font-size:22px;line-height:1.25;padding:5px 22px 6px;border-radius:999px;letter-spacing:.06em;border:3px solid #fff;box-shadow:0 3px 0 rgba(0,0,0,.18)}
.cfx-name{display:block;max-width:100%;white-space:nowrap;overflow:hidden;font-weight:900;font-size:30px;line-height:1.25;color:#fff;
  text-shadow:0 2px 0 #1d4f9a,2px 0 0 #1d4f9a,-2px 0 0 #1d4f9a,0 -2px 0 #1d4f9a,2px 2px 0 #1d4f9a,-2px 2px 0 #1d4f9a,2px -2px 0 #1d4f9a,-2px -2px 0 #1d4f9a,0 5px 6px rgba(0,30,80,.35)}
.cfx-btns{position:absolute;left:12px;right:12px;bottom:18px;display:flex;justify-content:center;gap:14px}
.cfx-btns button{flex:0 1 190px;min-width:0;white-space:nowrap;overflow:hidden;font-family:inherit;font-weight:900;font-size:20px;line-height:1.2;padding:12px 10px 13px;border-radius:16px;cursor:pointer;border:3px solid #fff}
.cfx-take{color:#6a3300;background:linear-gradient(180deg,#fff3a0 0%,#ffcf3a 50%,#ffa51e 100%);box-shadow:0 5px 0 #c8700a,0 8px 14px rgba(0,0,0,.2)}
.cfx-again{color:#1d4f9a;background:linear-gradient(180deg,#ffffff 0%,#e4f4ff 55%,#bfe2ff 100%);box-shadow:0 5px 0 #6fa8dc,0 8px 14px rgba(0,0,0,.2)}
.cfx-btns button:active{transform:translateY(3px)}
`;
  document.head.appendChild(s);
}
// 1 行に収まるまで字を小さくする（折り返さない）
function fit(el, max, min = 11) { let f = max; el.style.fontSize = f + 'px'; while (f > min && el.scrollWidth > el.clientWidth + 0.5) { f -= 1; el.style.fontSize = f + 'px'; } }

// ---------- 動き ----------
const clamp01 = (x) => Math.max(0, Math.min(1, x));
const outBack = (x, c = 1.4) => 1 + (c + 1) * (x - 1) ** 3 + c * (x - 1) ** 2;
const outCubic = (x) => 1 - (1 - x) ** 3;
function outBounce(x) { const n = 7.5625, d = 2.75; if (x < 1 / d) return n * x * x; if (x < 2 / d) return n * (x -= 1.5 / d) * x + 0.75; if (x < 2.5 / d) return n * (x -= 2.25 / d) * x + 0.9375; return n * (x -= 2.625 / d) * x + 0.984375; }
const TB = 2.75; // 光がはじける時刻（秒）
const OPEN = 1.66; // ふたの開く角度（95°）
const SHAKES = [[0.75, 1.0, 0.35], [1.3, 1.62, 0.7], [1.95, 2.45, 1.0]]; // ガタッ 3 回（だんだん強く。3 回目は浮き上がる）

export function chestReveal(opt = {}) {
  addCss();
  const R = rarityOf(opt.rarity);
  const back = document.createElement('div'); back.className = 'cfx-back';
  const panel = document.createElement('div'); panel.className = 'cfx-panel'; panel.setAttribute('role', 'dialog'); panel.setAttribute('aria-label', '宝箱');
  back.appendChild(panel);
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1)); renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  panel.appendChild(renderer.domElement);
  const head = document.createElement('div'); head.className = 'cfx-head';
  const rar = document.createElement('span'); rar.className = 'cfx-rar'; rar.textContent = R.label;
  Object.assign(rar.style, { background: R.pill, color: R.pillFg, textShadow: `0 1px 0 ${R.pillEdge === '#c86a00' ? 'rgba(255,255,255,.7)' : R.pillEdge}` });
  const nm = document.createElement('b'); nm.className = 'cfx-name'; nm.textContent = opt.name || 'なにか';
  head.append(rar, nm); panel.appendChild(head);
  const btns = document.createElement('div'); btns.className = 'cfx-btns';
  const bTake = document.createElement('button'); bTake.type = 'button'; bTake.className = 'cfx-take'; bTake.textContent = opt.takeLabel || '受け取る';
  const bAgain = document.createElement('button'); bAgain.type = 'button'; bAgain.className = 'cfx-again'; bAgain.textContent = opt.againLabel || 'もう一回';
  btns.append(bTake); if (opt.again !== false) btns.append(bAgain); panel.appendChild(btns);
  (opt.parent || document.body).appendChild(back);

  // 3D
  const scene = new THREE.Scene();
  const cam = new THREE.PerspectiveCamera(32, 1, 0.1, 50);
  scene.add(new THREE.HemisphereLight(0xeaf6ff, 0x8a6a40, 1.5));
  const sun = new THREE.DirectionalLight(0xffffff, 2.4); sun.position.set(-2.5, 5, 4); sun.castShadow = true;
  Object.assign(sun.shadow.camera, { left: -2, right: 2, top: 2, bottom: -2, near: 0.5, far: 15 }); sun.shadow.mapSize.set(1024, 1024); sun.shadow.bias = -0.0015; sun.shadow.normalBias = 0.02;
  scene.add(sun);
  const fill = new THREE.DirectionalLight(0xbfe4ff, 0.8); fill.position.set(3, 2, 2); scene.add(fill);
  const world = new THREE.Group(); scene.add(world);
  world.add(buildStand());
  const C = buildChest(); const chestY = new THREE.Group(); chestY.rotation.y = -0.42; chestY.add(C.root); world.add(chestY);
  const pl = new THREE.PointLight(R.inner, 0, 3.5, 1); pl.position.set(0, H + 0.2, 0.1); chestY.add(pl);
  C.innerGlow.material.color.setHex(R.glow);

  // 光の筋（すき間の前 → 開いたら箱のまん中へ）
  const rays = new THREE.Group(); chestY.add(rays);
  const rt = rayTex(), rg = new THREE.PlaneGeometry(1, 1); rg.translate(0, 0.5, 0);
  const rayList = [];
  for (let i = 0; i < R.rays; i++) {
    const f = R.rays === 1 ? 0.5 : i / (R.rays - 1); const a = (f - 0.5) * 2 * R.spread + (((i * 37) % 7) - 3) * 0.018;
    const m = new THREE.Mesh(rg, new THREE.MeshBasicMaterial({ map: rt, color: R.ray, transparent: true, depthWrite: false, opacity: 0, side: THREE.DoubleSide }));
    const w = (i % 2 ? 0.34 : 0.52) * (0.8 + 0.4 * Math.abs(Math.cos(a))), L = R.len * (0.72 + 0.28 * Math.cos(a)) * (i % 3 === 1 ? 0.82 : 1);
    m.rotation.z = -a; m.renderOrder = 1; rays.add(m); rayList.push({ m, w, L, a, ph: i * 1.7 });
  }
  const glowT = glowTex();
  const seam = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowT, color: R.glow, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0 }));
  seam.position.set(0, H + 0.02, D / 2 + 0.08); seam.scale.set(1.9, 0.22, 1); chestY.add(seam);
  const flash = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowT, color: 0xffffff, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0 }));
  flash.position.set(0, H + 0.2, D / 2); chestY.add(flash);

  // アイテム
  const itemG = new THREE.Group(); world.add(itemG);
  const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowT, color: R.glow, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0 })); halo.renderOrder = 2; itemG.add(halo);
  const item = new THREE.Sprite(new THREE.SpriteMaterial({ map: iconCanvas(opt.icon), transparent: true, alphaTest: 0.02 })); item.renderOrder = 3; itemG.add(item);
  const starT = starTex(), stars = [];
  for (let i = 0; i < R.spark; i++) {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: starT, color: i % 3 ? 0xffffff : R.glow, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0 }));
    const a = i * 2.39996, rr = 0.42 + ((i * 53) % 17) / 17 * 0.55;
    s.renderOrder = 4; itemG.add(s); stars.push({ s, x: Math.cos(a) * rr * 1.15, y: Math.sin(a) * rr * 0.95, sp: 2.2 + (i % 5) * 0.55, ph: i * 1.3, sz: 0.1 + (i % 4) * 0.045 });
  }
  // はじけた時に飛び出す金のかけら
  const bitT = (() => { const cv = document.createElement('canvas'); cv.width = cv.height = 8; const g = cv.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(1, 1, 6, 6); return new THREE.CanvasTexture(cv); })();
  const bits = [];
  for (let i = 0; i < R.bits; i++) {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: bitT, color: [0xffe066, 0xffffff, R.glow, 0xffb020][i % 4], transparent: true, depthWrite: false, opacity: 0 }));
    s.renderOrder = 5; chestY.add(s);
    const a = -Math.PI / 2 + ((i * 0.6180339) % 1 - 0.5) * 2.4, sp = 2.2 + ((i * 37) % 11) / 11 * 2.4;
    bits.push({ s, vx: Math.sin(a + Math.PI / 2) * sp * 0.55, vy: 2.6 + ((i * 17) % 13) / 13 * 2.6, vz: 0.4 + ((i * 7) % 5) * 0.15, sz: 0.04 + (i % 3) * 0.02, sp: (i % 2 ? 1 : -1) * (6 + i % 5) });
  }

  // ほこり（ガタッのたびに箱の下から。回ごとに多く）と小さな木くず（2 回目から）
  const hash = (n) => { const x = Math.sin(n * 127.1 + 1.7) * 43758.5453; return x - Math.floor(x); };
  const dust = [], chips = [];
  SHAKES.forEach(([a, , k], si) => {
    for (let j = 0, n = [5, 9, 15][si]; j < n; j++) { const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowT, color: 0xe6d6b4, transparent: true, depthWrite: false, opacity: 0 })); s.renderOrder = 1; chestY.add(s);
      dust.push({ s, t0: a + hash(j * 7 + si) * 0.08, x: (hash(j * 3.1 + si) - 0.5) * W * 1.05, z: D / 2 + 0.03 + hash(j * 5.3 + si) * 0.12, vx: (hash(j * 9.7 + si) - 0.5) * 0.5, sz: 0.16 + 0.12 * k, k }); }
    for (let j = 0, n = [0, 4, 10][si]; j < n; j++) { const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: bitT, color: j % 2 ? 0x9a6a3a : 0xc08a50, transparent: true, depthWrite: false })); s.renderOrder = 5; chestY.add(s);
      const ang = (hash(j * 2.3 + si * 11) - 0.5) * 2.2; chips.push({ s, t0: a + 0.02, x0: (hash(j * 4.1 + si) - 0.5) * W * 0.8, vx: Math.sin(ang) * 1.1, vy: 1.0 + hash(j * 6.6 + si) * 1.3 * k, vz: 0.3 + hash(j + si) * 0.5, sp: (j % 2 ? 1 : -1) * 9, sz: 0.035 + (j % 3) * 0.012 }); }
  });
  function dustStep(t) {
    for (const d of dust) { const u = (t - d.t0) / 0.9, on = u > 0 && u < 1; d.s.visible = on; if (!on) continue; d.s.position.set(d.x + d.vx * u * 0.6, 0.05 + 0.12 * u, d.z + 0.06 * u); const z = d.sz * (0.6 + 1.4 * u); d.s.scale.set(z * 1.4, z, 1); d.s.material.opacity = 0.55 * d.k * (1 - u) * Math.min(1, u * 6); }
    for (const c of chips) { const u = t - c.t0, y = H + 0.02 + c.vy * u - 4.9 * u * u, on = u > 0 && y > 0.04 && u < 1.5; c.s.visible = on; if (!on) continue; c.s.position.set(c.x0 + c.vx * u, y, D / 2 + c.vz * u); c.s.material.rotation = c.sp * u; c.s.scale.set(c.sz, c.sz * 0.6, 1); }
  }
  const camBase = new THREE.Vector3(), camJ = new THREE.Vector3();

  // カメラ：上の字と下のボタンのあいだに、台〜アイテムが入るように
  const ITEM_Y = H + 1.62, ITEM_S = 0.95;
  function layout() {
    const w = panel.clientWidth || 1, h = panel.clientHeight || 1;
    renderer.setSize(w, h, false); cam.aspect = w / h;
    fit(rar, 22, 12); fit(nm, Math.max(20, Math.min(30, w / 14)), 12);
    const top = head.offsetTop + head.offsetHeight + 6, bot = h - (btns.offsetHeight + 18) - 6;
    const f = Math.max(0.3, (bot - top) / h), y0 = -0.72, y1 = ITEM_Y + ITEM_S * 0.6, cw = 3.0;
    const half = Math.max((y1 - y0) / 2 / f, cw / 2 / cam.aspect / 0.94);
    const tan = Math.tan(THREE.MathUtils.degToRad(cam.fov / 2)), dist = half / tan;
    const cy = (y0 + y1) / 2 + ((top + bot) / 2 - h / 2) / (h / 2) * half;
    const el = 0.2; cam.position.set(0, cy + Math.sin(el) * dist, Math.cos(el) * dist); cam.lookAt(0, cy, 0); cam.updateProjectionMatrix(); camBase.copy(cam.position);
  }
  layout();
  const onResize = () => layout(); window.addEventListener('resize', onResize);

  const self = { t: 0, manual: false, rarity: R, closed: false, el: back };
  // 音：置かれる・カタカタ（3 回、だんだん強く）・光が広がる・ふたが開く・キラキラ・レア度ごとの当たり音
  const RK = R === RARITY.legend ? 'legend' : R === RARITY.rare ? 'rare' : 'common';
  sfxUnlock(); sfxPreload(['chest-knock1', 'chest-knock2', 'chest-knock3', 'chest-unlatch', 'chest-swell', 'chest-open', 'chest-sparkle', 'chest-common', 'chest-rare', 'chest-legend-hit']);
  // 置かれる → ガタッ（回ごとに重い木の音）→ 3 回目は浮いて落ちる → 留め具が外れる → ふたのきしみ → 光
  const [S3a, S3z] = SHAKES[2];
  const CUES = [[0.42, 'chest-knock1', 0.4, 0.85], [SHAKES[0][0] + 0.01, 'chest-knock1', 0.55, 1], [SHAKES[1][0] + 0.01, 'chest-knock2', 0.75, 1], [S3a + 0.01, 'chest-knock3', 0.95, 1], [S3a + (S3z - S3a) * 0.667, 'chest-knock2', 0.7, 0.85],
    [TB - 0.25, 'chest-unlatch', 0.8, 1], [TB - 0.05, 'chest-open', 0.85, 1], [TB + 0.15, 'chest-swell', 0.55 + 0.3 * R.shake, 1],
    [TB + 0.75, 'chest-sparkle', 0.5, 1.1], [TB + 1.0, RK === 'legend' ? 'chest-legend-hit' : RK === 'rare' ? 'chest-rare' : 'chest-common', RK === 'common' ? 0.8 : 0.95, 1], [TB + 1.35, 'chest-sparkle', RK === 'common' ? 0 : 0.4, 1.3]];
  let lastT = -1;
  function update(t) {
    if (t > lastT) { for (const [at, nm, v, r] of CUES) if (v > 0 && lastT < at && t >= at) sfx(nm, { vol: v, rate: r }); } lastT = t;
    const b = t - TB;
    back.style.opacity = String(clamp01(t / 0.25));
    panel.style.transform = `scale(${0.86 + 0.14 * outBack(clamp01(t / 0.35))})`;
    // 置かれる
    const dp = clamp01((t - 0.12) / 0.55);
    C.root.position.y = (1 - outBounce(dp)) * 1.5;
    const land = t > 0.45 && t < 0.75 ? Math.sin((t - 0.45) / 0.3 * Math.PI) * 0.05 : 0;
    C.root.scale.set(1 + land, 1 - land, 1 + land);
    // カタカタ
    // ガタッ：いきなり強く揺れて収まる。3 回目は浮き上がって落ちる。すき間の光・ほこり・木くず・カメラの揺れは回ごとに強く
    let sk = 0, hop = 0, done = 0;
    SHAKES.forEach(([a, z, k], i) => { if (t >= a) done = i + 1; if (t > a && t < z) { const u = (t - a) / (z - a); sk = k * Math.pow(1 - u, 1.4) * Math.min(1, u * 12); if (i === 2) hop = Math.sin(Math.min(1, u * 1.5) * Math.PI) * 0.16; } });
    sk *= R.shake; hop *= 0.6 + 0.4 * R.shake;
    C.root.rotation.z = sk * 0.1 * Math.sin(t * 58); C.root.rotation.x = sk * 0.03 * Math.sin(t * 41 + 2); C.root.position.x = sk * 0.04 * Math.sin(t * 47 + 1);
    if (t > 0.75) C.root.position.y = hop;
    let lidA = sk * 0.12 * (0.5 + 0.5 * Math.sin(t * 40)) + hop * 0.22;
    const lvl = [0, 0.25, 0.5, 0.8][done];
    seam.material.opacity = done && b < 0 ? Math.min(1, lvl + sk * 0.9) * (0.75 + 0.25 * Math.sin(t * 50)) : 0;
    seam.scale.set(1.9, 0.1 + lvl * 0.12 + sk * 0.25, 1); seam.position.y = H + 0.02 + (t > 0.75 ? hop : 0);
    camJ.set(sk * [0, 0.006, 0.014, 0.03][done] * Math.sin(t * 71), sk * [0, 0.004, 0.01, 0.022][done] * Math.sin(t * 63 + 1), 0); cam.position.copy(camBase).add(camJ);
    dustStep(t);
    // はじける・開く
    if (b >= 0) {
      lidA = b < 0.1 ? 0.35 * (b / 0.1) : 0.35 + (OPEN - 0.35) * outBack(clamp01((b - 0.1) / 0.45), 0.9);
      const g = outBack(clamp01(b / 0.38), 1.6), idle = clamp01((b - 1.0) / 1.0);
      rays.position.set(0, H + 0.02, (D / 2 + 0.06) * (1 - outCubic(clamp01((b - 0.1) / 0.45))));
      rays.rotation.z = Math.sin(t * 0.7) * 0.06 * idle;
      for (const r of rayList) {
        const pul = 1 + 0.07 * Math.sin(t * 2.6 + r.ph) * idle;
        r.m.scale.set(r.w * (0.6 + 0.4 * g) * pul, r.L * g * pul, 1);
        r.m.material.opacity = R.alpha * Math.min(1, g) * (0.85 + 0.15 * Math.sin(t * 3.1 + r.ph));
      }
      const fl = clamp01(1 - b / 0.55); flash.material.opacity = fl * 0.95 * (0.6 + 0.4 * R.shake); const fs = 0.6 + outCubic(clamp01(b / 0.3)) * 3.2 * (0.6 + 0.4 * R.shake); flash.scale.set(fs, fs, 1);
      C.innerGlow.material.opacity = clamp01(b / 0.4) * (0.75 + 0.2 * Math.sin(t * 4));
      pl.intensity = R.light * clamp01(b / 0.3) * (0.9 + 0.1 * Math.sin(t * 5));
      for (const q of bits) {
        const u = b; const live = u < 1.6; q.s.visible = live; if (!live) continue;
        q.s.position.set(q.vx * u, H + 0.1 + q.vy * u - 3.6 * u * u, D / 2 * 0.3 + q.vz * u);
        q.s.material.opacity = clamp01(1 - (u - 0.9) / 0.7); q.s.material.rotation = q.sp * u; q.s.scale.set(q.sz, q.sz, 1);
      }
    } else {
      for (const r of rayList) { r.m.material.opacity = 0; r.m.scale.set(0.001, 0.001, 1); }
      rays.position.set(0, H + 0.02, D / 2 + 0.06); flash.material.opacity = 0; C.innerGlow.material.opacity = 0; pl.intensity = 0;
      for (const q of bits) q.s.visible = false;
    }
    C.lidPivot.rotation.x = -lidA;
    // アイテム：ふたが開き切ってから箱の中から上へ
    const ri = outCubic(clamp01((b - 0.42) / 0.75)), idle2 = clamp01((b - 1.1) / 0.6);
    itemG.visible = b > 0.42;
    const iy = (H - 0.3) + (ITEM_Y - (H - 0.3)) * ri + Math.sin(t * 2.2) * 0.05 * idle2;
    const s = ITEM_S * (0.35 + 0.65 * ri) * (1 + 0.04 * Math.sin(t * 3.3) * idle2);
    itemG.position.set(0, iy, 0);
    item.scale.set(s, s, 1); item.material.rotation = Math.sin(t * 1.6) * 0.06 * idle2;
    const hs = s * (1.9 + 0.5 * R.shake) * (1 + 0.06 * Math.sin(t * 2.4)); halo.scale.set(hs, hs, 1); halo.material.opacity = ri * (0.55 + 0.35 * R.shake);
    for (const q of stars) {
      const tw = Math.max(0, Math.sin(t * q.sp + q.ph)); const k = clamp01((b - 0.7) / 0.4);
      q.s.position.set(q.x * (0.7 + 0.3 * ri), q.y * (0.7 + 0.3 * ri), 0.12); const z = q.sz * (0.3 + tw * tw) * k * 1.6; q.s.scale.set(z, z, 1); q.s.material.opacity = k * (0.4 + 0.6 * tw);
    }
    // 字とボタン
    const tp = clamp01((b - 1.05) / 0.35), bp = clamp01((b - 1.35) / 0.35);
    head.style.opacity = String(Math.min(1, tp * 2)); head.style.transform = `translateY(${(1 - outCubic(tp)) * -14}px) scale(${0.6 + 0.4 * outBack(tp, 2.2)})`;
    btns.style.opacity = String(Math.min(1, bp * 2)); btns.style.transform = `translateY(${(1 - outCubic(bp)) * 24}px)`;
    btns.style.pointerEvents = bp > 0.5 ? '' : 'none';
  }
  function render() { renderer.render(scene, cam); }
  self.step = (dt = 1 / 30) => { self.t += dt; update(self.t); render(); };
  self.seek = (t) => { self.t = t; update(t); render(); };
  let last = performance.now(), raf = 0;
  const loop = (now) => { if (self.closed) return; const dt = Math.min(0.05, (now - last) / 1000); last = now; if (!self.manual) { self.t += dt; update(self.t); render(); } raf = requestAnimationFrame(loop); };
  update(0); render(); raf = requestAnimationFrame(loop);
  self.close = (how) => {
    if (self.closed) return; self.closed = true; cancelAnimationFrame(raf); window.removeEventListener('resize', onResize);
    scene.traverse((o) => { if (o.geometry) o.geometry.dispose(); if (o.material) { if (o.material.map) o.material.map.dispose(); o.material.dispose(); } });
    renderer.dispose(); back.remove();
    if (opt.onClose) opt.onClose(how);
  };
  bTake.addEventListener('click', () => self.close('take'));
  bAgain.addEventListener('click', () => self.close('again'));
  return self;
}

// ---------- 単体で見る（テスト） ----------
export const DEMO_ITEMS = {
  legend: { name: '王さまの金のかんむり', icon: 'crown' },
  rare: { name: '海色のほうせき', icon: 'gem' },
  common: { name: 'まっかなりんご', icon: 'apple' },
};
export function chestDemo(first = 'legend') {
  addCss();
  const bar = document.createElement('div');
  Object.assign(bar.style, { position: 'fixed', top: '10px', left: '50%', transform: 'translateX(-50%)', zIndex: 9500, display: 'flex', gap: '8px', alignItems: 'center', fontFamily: FONT, whiteSpace: 'nowrap' });
  const tag = document.createElement('span'); tag.textContent = 'テスト：宝箱';
  Object.assign(tag.style, { color: '#fff', fontWeight: 900, fontSize: '14px', textShadow: '0 1px 2px rgba(0,0,0,.5)' });
  bar.appendChild(tag);
  let cur = null;
  const open = (k) => {
    if (cur) cur.close('switch');
    cur = chestReveal({ rarity: k, ...DEMO_ITEMS[k], onClose: (how) => { if (how === 'again') setTimeout(() => open(k), 50); else if (how === 'take') cur = null; } });
    window.CHESTFX = cur;
  };
  for (const k of ['legend', 'rare', 'common']) {
    const b = document.createElement('button'); b.type = 'button'; b.textContent = RARITY[k].label; b.dataset.rarity = k;
    Object.assign(b.style, { fontFamily: FONT, fontWeight: 900, fontSize: '14px', padding: '6px 12px', borderRadius: '999px', border: '2px solid #fff', background: RARITY[k].pill, color: RARITY[k].pillFg, cursor: 'pointer', whiteSpace: 'nowrap' });
    b.addEventListener('click', () => open(k)); bar.appendChild(b);
  }
  document.body.appendChild(bar);
  window.CHESTFX_OPEN = open;
  open(first);
}

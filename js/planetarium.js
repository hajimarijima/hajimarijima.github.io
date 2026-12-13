// プラネタリウム（12/12 の動画のコメントで、いちばんいいねが多かった「建ててほしい物」。4 いいね）。
//   外：石の台の上に、丸い壁（柱型・丸窓・金の星）と、銀色のドームの屋根（すじ・てっぺんの金の星）。正面に柱の玄関と「プラネタリウム」の看板・階段・街灯。
//   中（押すとすぐ）：星空のドーム（天の川・明るい星・星座の線）、まん中に星を映す機械、まわりに背もたれを倒した座席。星はゆっくり回る。
//   外の形は 遊ぶの村（js/play/village.js の buildVillage）とトップの島（js/village_top.js）の両方で使う。単位は動画の単位（村人の背 3.8）。正面はローカルの +z。
//   箱どうしは面で接する（めり込み・すき間なし）。
import * as THREE from 'three';

const MATS = new Map();
const lam = (c) => { if (!MATS.has(c)) MATS.set(c, new THREE.MeshLambertMaterial({ color: c })); return MATS.get(c); };
const FONT = '"BIZ UDPGothic", "Hiragino Sans", "Noto Sans JP", "Yu Gothic", sans-serif';
function mesh(geo, m, p, x = 0, y = 0, z = 0) { const o = new THREE.Mesh(geo, typeof m === 'number' ? lam(m) : m); o.position.set(x, y, z); o.castShadow = o.receiveShadow = true; p.add(o); return o; }
function bx(p, x0, x1, y0, y1, z0, z1, c) { return mesh(new THREE.BoxGeometry(x1 - x0, y1 - y0, z1 - z0), c, p, (x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2); }
// 5 つの角の星（厚みのある形）
function starGeo(r, depth) {
  const s = new THREE.Shape();
  for (let i = 0; i < 10; i++) { const a = Math.PI / 2 + (i * Math.PI) / 5, rr = i % 2 ? r * 0.45 : r; const x = Math.cos(a) * rr, y = Math.sin(a) * rr; if (i) s.lineTo(x, y); else s.moveTo(x, y); }
  const g = new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: true, bevelThickness: depth * 0.3, bevelSize: r * 0.06, bevelSegments: 1 });
  g.translate(0, 0, -depth / 2); return g;
}
// 看板の字（1 行。はばに合わせて字を小さくし、折り返さない）
function signTex(text, w, h) {
  const cv = document.createElement('canvas'); cv.width = 1024; cv.height = Math.round(1024 * h / w);
  const g = cv.getContext('2d'), W = cv.width, H = cv.height;
  const gr = g.createLinearGradient(0, 0, 0, H); gr.addColorStop(0, '#2b3a78'); gr.addColorStop(1, '#1a2452'); g.fillStyle = gr; g.fillRect(0, 0, W, H);
  g.strokeStyle = '#e8c45a'; g.lineWidth = H * 0.08; g.strokeRect(H * 0.06, H * 0.06, W - H * 0.12, H - H * 0.12);
  // 小さな星を左右に
  g.fillStyle = '#ffe9a0';
  const st = (cx, cy, r) => { g.beginPath(); for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + (i * Math.PI) / 5, rr = i % 2 ? r * 0.45 : r; g.lineTo(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr); } g.closePath(); g.fill(); };
  st(H * 0.62, H / 2, H * 0.24); st(W - H * 0.62, H / 2, H * 0.24);
  let fs = Math.round(H * 0.62); const x0 = H * 1.05, x1 = W - H * 1.05;
  g.font = `800 ${fs}px ${FONT}`; while (fs > 10 && g.measureText(text).width > x1 - x0) { fs -= 2; g.font = `800 ${fs}px ${FONT}`; }
  g.fillStyle = '#fff4cc'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(text, W / 2, H / 2 + fs * 0.05);
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}

// 外の大きさ（動画の単位）：台の半径・ドームの半径・正面の階段の先
export const PLANET = { plinth: 11.4, drum: 9.2, dome: 9.6, front: 15.3, back: 11.4, h: 18.4 };

export function makePlanetarium() {
  const g = new THREE.Group(); g.name = 'planetarium';
  const STONE = 0xbfb8aa, STONE_D = 0x9c9486, WALL = 0xf2ead6, WALL_D = 0xd8ccb0, GOLD = 0xd9a93a, NAVY = 0x24305e;
  const R = PLANET.drum, Y0 = 0.6, Y1 = 6.2; // 丸い壁の下・上
  // 石の台（2 段）
  mesh(new THREE.CylinderGeometry(PLANET.plinth, PLANET.plinth + 0.3, 0.3, 48), STONE_D, g, 0, 0.15, 0);
  mesh(new THREE.CylinderGeometry(PLANET.plinth - 0.5, PLANET.plinth - 0.4, 0.3, 48), STONE, g, 0, 0.45, 0);
  // 丸い壁：腰の帯・壁・上のふち（張り出し）
  mesh(new THREE.CylinderGeometry(R + 0.15, R + 0.15, 0.7, 48), WALL_D, g, 0, Y0 + 0.35, 0);
  mesh(new THREE.CylinderGeometry(R, R, Y1 - Y0, 48), WALL, g, 0, (Y0 + Y1) / 2, 0);
  mesh(new THREE.CylinderGeometry(R + 0.55, R + 0.1, 0.45, 48), WALL_D, g, 0, Y1 + 0.225, 0);
  mesh(new THREE.CylinderGeometry(R + 0.55, R + 0.55, 0.3, 48), 0xe6dcc2, g, 0, Y1 + 0.6, 0);
  const YD = Y1 + 0.75; // ドームの下
  // 柱型（壁から少し出る）・丸窓・金の星。正面（玄関の所）はあける
  const glass = new THREE.MeshPhongMaterial({ color: 0x2a3d78, emissive: 0x0d1a40, shininess: 90, specular: 0x9fb8ff });
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2 + Math.PI / 16; // 正面（a=0）は柱と柱の間
    if (Math.abs(Math.atan2(Math.sin(a), Math.cos(a))) < 0.45) continue;
    const p = new THREE.Group(); p.rotation.y = a; g.add(p);
    bx(p, -0.35, 0.35, Y0 + 0.7, Y1, R - 0.2, R + 0.22, WALL_D); // 柱型（壁に 0.2 入る）
  }
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 + Math.PI / 8 * 0; // 柱型の間（2 つおき）
    if (Math.abs(Math.atan2(Math.sin(a), Math.cos(a))) < 0.6) continue;
    const p = new THREE.Group(); p.rotation.y = a; g.add(p);
    const w = mesh(new THREE.CylinderGeometry(0.75, 0.75, 0.24, 24), glass, p, 0, 3.4, R - 0.02); w.rotation.x = Math.PI / 2; // 丸窓（壁に半分入る）
    const f = mesh(new THREE.TorusGeometry(0.8, 0.13, 8, 24), GOLD, p, 0, 3.4, R + 0.08); void f; // 窓のわく
    mesh(starGeo(0.42, 0.14), GOLD, p, 0, 5.25, R + 0.08); // 窓の上の星（壁に少し入る）
  }
  // ドーム（銀色・つや）と、すじ・下の輪・てっぺんの塔と金の星
  const domeM = new THREE.MeshPhongMaterial({ color: 0xb4c4d6, specular: 0x8899aa, shininess: 55 });
  mesh(new THREE.SphereGeometry(PLANET.dome, 48, 20, 0, Math.PI * 2, 0, Math.PI / 2), domeM, g, 0, YD, 0);
  const ribM = new THREE.MeshPhongMaterial({ color: 0x7c93ad, specular: 0x556677, shininess: 40 });
  for (let i = 0; i < 12; i++) { const r = mesh(new THREE.TorusGeometry(PLANET.dome, 0.13, 6, 40, Math.PI / 2), ribM, g, 0, YD, 0); r.rotation.y = (i / 12) * Math.PI * 2; }
  const ring = mesh(new THREE.TorusGeometry(PLANET.dome + 0.02, 0.24, 8, 64), ribM, g, 0, YD + 0.12, 0); ring.rotation.x = Math.PI / 2;
  const TOP = YD + PLANET.dome;
  mesh(new THREE.CylinderGeometry(0.75, 1.0, 0.9, 20), ribM, g, 0, TOP + 0.25, 0); // てっぺん（ドームに入る）
  mesh(new THREE.SphereGeometry(0.45, 16, 10), GOLD, g, 0, TOP + 0.95, 0);
  const st = mesh(starGeo(0.9, 0.26), new THREE.MeshPhongMaterial({ color: 0xf2c440, emissive: 0x6a4a00, specular: 0xffffff, shininess: 80 }), g, 0, TOP + 2.15, 0); // 金の星（球に下の角が入る）
  void st;
  // 玄関：張り出し（壁に入る）・柱・梁・三角の屋根・看板・扉・階段
  const PW = 4.8, PZ0 = 7.2, PZ1 = 9.9, CZ = 12.7, EZ1 = 13.5;
  bx(g, -PW, PW, Y0, 5.2, PZ0, PZ1, WALL);                // 玄関の壁（うしろは丸い壁の中）
  bx(g, -PW - 0.2, PW + 0.2, Y0, Y0 + 0.5, PZ0, PZ1 + 0.1, WALL_D); // 腰の帯
  bx(g, -5.2, 5.2, 0.3, Y0, PZ0, EZ1 + 0.4, STONE);       // 玄関の床（台とつながる）
  bx(g, -4.2, 4.2, 0, 0.4, EZ1 + 0.4, EZ1 + 1.1, STONE_D); // 階段 1
  bx(g, -4.2, 4.2, 0, 0.2, EZ1 + 1.1, EZ1 + 1.8, STONE);   // 階段 2
  for (const x of [-3.9, -1.4, 1.4, 3.9]) {
    bx(g, x - 0.55, x + 0.55, Y0, Y0 + 0.35, CZ - 0.55, CZ + 0.55, WALL_D);          // 柱の台
    mesh(new THREE.CylinderGeometry(0.36, 0.42, 4.45 - Y0 - 0.35, 16), WALL, g, x, (Y0 + 0.35 + 4.45) / 2, CZ); // 柱
    bx(g, x - 0.55, x + 0.55, 4.45, 4.8, CZ - 0.55, CZ + 0.55, WALL_D);              // 柱の頭
  }
  bx(g, -5.3, 5.3, 4.8, 5.9, PZ0, EZ1, WALL_D);            // 梁（看板の板の台）
  const signM = new THREE.MeshLambertMaterial({ map: signTex('プラネタリウム', 8.6, 0.95) });
  const sb = new THREE.Mesh(new THREE.BoxGeometry(8.6, 0.95, 0.16), [lam(NAVY), lam(NAVY), lam(NAVY), lam(NAVY), signM, lam(NAVY)]);
  sb.position.set(0, 5.35, EZ1 + 0.08); sb.castShadow = true; g.add(sb);
  { // 三角の屋根（前とうしろに少し出る）と、まん中の金の星
    const s = new THREE.Shape(); s.moveTo(-5.7, 0); s.lineTo(5.7, 0); s.lineTo(0, 2.0); s.lineTo(-5.7, 0);
    const tri = new THREE.ExtrudeGeometry(s, { depth: EZ1 + 0.3 - PZ0, bevelEnabled: false }); tri.translate(0, 0, PZ0);
    mesh(tri, 0x8a94b8, g, 0, 5.9, 0);
    const s2 = new THREE.Shape(); s2.moveTo(-4.6, 0); s2.lineTo(4.6, 0); s2.lineTo(0, 1.55); s2.lineTo(-4.6, 0);
    mesh(new THREE.ExtrudeGeometry(s2, { depth: 0.1, bevelEnabled: false }), WALL, g, 0, 6.0, EZ1 + 0.3); // 三角の中の面
    mesh(starGeo(0.55, 0.16), GOLD, g, 0, 6.6, EZ1 + 0.4);
  }
  // 扉（紺に金のふち・まん中のすき間）と、扉の上の半円の窓
  bx(g, -1.55, 1.55, Y0, 3.75, PZ1, PZ1 + 0.08, GOLD);
  bx(g, -1.4, -0.04, Y0, 3.6, PZ1 + 0.08, PZ1 + 0.16, NAVY); bx(g, 0.04, 1.4, Y0, 3.6, PZ1 + 0.08, PZ1 + 0.16, NAVY);
  for (const x of [-0.35, 0.35]) bx(g, x - 0.08, x + 0.08, 1.9, 2.3, PZ1 + 0.16, PZ1 + 0.24, GOLD); // 取っ手
  { const half = mesh(new THREE.CylinderGeometry(1.2, 1.2, 0.12, 24, 1, false, -Math.PI / 2, Math.PI), glass, g, 0, 3.75, PZ1 + 0.02); half.rotation.x = Math.PI / 2; }
  // 階段の横の街灯（星の明かり）
  for (const x of [-5.3, 5.3]) {
    bx(g, x - 0.3, x + 0.3, 0, 0.3, EZ1 + 0.9, EZ1 + 1.5, 0x3a3a44);
    mesh(new THREE.CylinderGeometry(0.1, 0.12, 3.2, 8), 0x3a3a44, g, x, 0.3 + 1.6, EZ1 + 1.2);
    mesh(new THREE.SphereGeometry(0.38, 14, 10), new THREE.MeshLambertMaterial({ color: 0xfff1c0, emissive: 0xffd27a, emissiveIntensity: 0.6 }), g, x, 3.5 + 0.3, EZ1 + 1.2);
  }
  g.userData.lights = [{ x: -5.3, y: 3.8, z: EZ1 + 1.2 }, { x: 5.3, y: 3.8, z: EZ1 + 1.2 }];
  return g;
}

// ---------- 中：星空のドーム ----------
// 星の空の地の色（上ほど暗い。星と天の川は点で描くので、絵はのびない）
function skyTex() {
  const cv = document.createElement('canvas'); cv.width = 16; cv.height = 256; const g = cv.getContext('2d');
  const gr = g.createLinearGradient(0, 0, 0, 128); gr.addColorStop(0, '#050816'); gr.addColorStop(0.7, '#0e1838'); gr.addColorStop(1, '#1d2d5e'); g.fillStyle = gr; g.fillRect(0, 0, 16, 128);
  g.fillStyle = '#1d2d5e'; g.fillRect(0, 128, 16, 128);
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; return t;
}
// 丸い光の点（まん中が明るく、ふちはやわらかい）
function dotTex() {
  const cv = document.createElement('canvas'); cv.width = cv.height = 64; const g = cv.getContext('2d');
  const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.25, 'rgba(255,255,255,0.85)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 64, 64); const t = new THREE.CanvasTexture(cv); return t;
}
// まわりの町と山のかげ（ドームの下のふち）
function skylineTex() {
  const lite = typeof window !== 'undefined' && !!(window.TOWN && window.TOWN.lite); // スマホの軽い設定は半分の幅（形は同じ。x を半分にして描く）
  const cv = document.createElement('canvas'); cv.width = lite ? 1024 : 2048; cv.height = 128; const g = cv.getContext('2d'), H = cv.height;
  if (lite) g.scale(0.5, 1);
  const W = 2048;
  g.fillStyle = '#05070f'; g.beginPath(); g.moveTo(0, H);
  for (let x = 0; x <= W; x += 16) { const y = H * 0.55 - Math.sin(x / 210) * 18 - Math.sin(x / 67) * 6; g.lineTo(x, y); }
  g.lineTo(W, H); g.closePath(); g.fill();
  for (let i = 0; i < 26; i++) { const x = (i * 79) % W, w = 18 + (i % 4) * 10, h = 26 + ((i * 37) % 40); g.fillRect(x, H - h - 20, w, h + 20); if (i % 3 === 0) { g.beginPath(); g.moveTo(x - 3, H - h - 20); g.lineTo(x + w / 2, H - h - 38); g.lineTo(x + w + 3, H - h - 20); g.fill(); } }
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; return t;
}
// 星座（オリオン・カシオペヤ・北斗七星）：ドームの上の点（方位 az・高さ el）と線
const CONST = [
  { az: 0.4, el: 0.55, pts: [[0, 0], [0.09, 0.02], [0.18, 0], [0.04, 0.13], [0.15, 0.14], [0.06, -0.12], [0.16, -0.11]], ln: [[0, 1], [1, 2], [0, 3], [2, 4], [0, 5], [2, 6]] },
  { az: 2.5, el: 0.75, pts: [[0, 0], [0.08, 0.06], [0.15, 0], [0.22, 0.07], [0.3, 0.01]], ln: [[0, 1], [1, 2], [2, 3], [3, 4]] },
  { az: 4.3, el: 0.62, pts: [[0, 0], [0.08, 0.01], [0.15, -0.02], [0.21, 0.0], [0.24, 0.08], [0.32, 0.1], [0.33, 0.02]], ln: [[0, 1], [1, 2], [2, 3], [3, 4], [4, 5], [5, 6], [6, 3]] },
];
const PX = 1 / 16;
export function buildPlanetariumInside() {
  const g = new THREE.Group();
  const RIN = 12, FLOOR = 0;
  // 床（じゅうたん）とまわりの低い壁
  mesh(new THREE.CylinderGeometry(RIN, RIN, 0.2, 64), 0x2c2748, g, 0, -0.1, 0);
  const wall = mesh(new THREE.CylinderGeometry(RIN, RIN, 1.2, 64, 1, true), new THREE.MeshLambertMaterial({ color: 0x1c1a30, side: THREE.BackSide }), g, 0, 0.6, 0); void wall;
  // 星空のドーム（内側を見る）と、下のふちの町のかげ
  const sky = new THREE.Mesh(new THREE.SphereGeometry(RIN, 64, 32, 0, Math.PI * 2, 0, Math.PI / 2), new THREE.MeshBasicMaterial({ map: skyTex(), side: THREE.BackSide }));
  sky.position.y = 1.2; g.add(sky);
  const sl = new THREE.Mesh(new THREE.CylinderGeometry(RIN - 0.05, RIN - 0.05, 2.0, 64, 1, true), new THREE.MeshBasicMaterial({ map: skylineTex(), side: THREE.BackSide, transparent: true, alphaTest: 0.02 }));
  { const tx = sl.material.map; tx.wrapS = THREE.RepeatWrapping; } sl.position.y = 2.2; g.add(sl);
  // 明るい星（光の点）と星座の線（ドームといっしょに回る）
  const spin = new THREE.Group(); spin.position.y = 1.2; g.add(spin);
  const onDome = (az, el, r = RIN - 0.15) => new THREE.Vector3(Math.cos(el) * Math.sin(az) * r, Math.sin(el) * r, Math.cos(el) * Math.cos(az) * r);
  { let s = 11; const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
    const dot = dotTex();
    const pts = (list, o) => { const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(list.pos, 3)); if (list.col) geo.setAttribute('color', new THREE.Float32BufferAttribute(list.col, 3));
      return new THREE.Points(geo, new THREE.PointsMaterial({ map: dot, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, sizeAttenuation: true, vertexColors: !!list.col, ...o })); };
    // 天の川：ななめの大きな輪の上に、やわらかい光をたくさん（地平線より上だけ）
    const mw = { pos: [], col: [] }, tilt = new THREE.Quaternion().setFromEuler(new THREE.Euler(1.05, 0.4, 0));
    for (let i = 0; i < 900; i++) { const a = rnd() * Math.PI * 2, off = (rnd() + rnd() + rnd() - 1.5) * 0.22; const v = new THREE.Vector3(Math.cos(a), off, Math.sin(a)).normalize().applyQuaternion(tilt).multiplyScalar(RIN - 0.3); if (v.y < 0.6) continue; mw.pos.push(v.x, v.y, v.z); const c = new THREE.Color(rnd() < 0.5 ? 0x8f86ff : 0x6fb0ff); mw.col.push(c.r, c.g, c.b); }
    spin.add(pts(mw, { size: 2.6, opacity: 0.16 }));
    // 星：小さい星をたくさんと、明るい星を少し（色は白・青白・黄・だいだい）
    for (const [n, size, op] of [[1400, 0.13, 0.85], [160, 0.32, 1]]) {
      const L = { pos: [], col: [] };
      for (let i = 0; i < n; i++) { const v = onDome(rnd() * Math.PI * 2, Math.asin(0.08 + rnd() * 0.92)); L.pos.push(v.x, v.y, v.z); const c = new THREE.Color([0xffffff, 0xcfe0ff, 0xfff0c8, 0xffd0b0][Math.floor(rnd() * 4)]); L.col.push(c.r, c.g, c.b); }
      spin.add(pts(L, { size, opacity: op }));
    }
    const lp = [], sp = [];
    for (const c of CONST) { const P = c.pts.map(([dx, dy]) => onDome(c.az + dx * 2.2, c.el + dy * 1.6, RIN - 0.2)); for (const [a, b] of c.ln) lp.push(P[a].x, P[a].y, P[a].z, P[b].x, P[b].y, P[b].z); for (const p of P) sp.push(p.x, p.y, p.z); }
    const lg = new THREE.BufferGeometry(); lg.setAttribute('position', new THREE.Float32BufferAttribute(lp, 3));
    spin.add(new THREE.LineSegments(lg, new THREE.LineBasicMaterial({ color: 0x8fb4ff, transparent: true, opacity: 0.5 })));
    spin.add(pts({ pos: sp }, { size: 0.5, color: 0xfff6d8 }));
  }
  g.userData.sky = sky; g.userData.spin = spin;
  // まん中の星を映す機械（台・柱・ななめの軸・両はしの球と、たくさんの小さな窓）
  const metal = new THREE.MeshPhongMaterial({ color: 0x3a3f4e, specular: 0x9aa4b8, shininess: 70 });
  mesh(new THREE.CylinderGeometry(1.0, 1.2, 0.5, 24), metal, g, 0, 0.25, 0);
  mesh(new THREE.CylinderGeometry(0.2, 0.26, 1.5, 12), metal, g, 0, 0.5 + 0.75, 0); // 柱（上は軸のまん中の球に入る）
  const pj = new THREE.Group(); pj.position.set(0, 2.2, 0); pj.rotation.z = 0.5; pj.scale.setScalar(0.75); g.add(pj); g.userData.projector = pj;
  mesh(new THREE.CylinderGeometry(0.22, 0.22, 2.6, 12), metal, pj, 0, 0, 0).rotation.z = Math.PI / 2;
  mesh(new THREE.SphereGeometry(0.34, 14, 10), metal, pj, 0, 0, 0);
  const lensM = new THREE.MeshLambertMaterial({ color: 0xbfe0ff, emissive: 0x6aa0ff, emissiveIntensity: 0.8 });
  for (const sx of [-1, 1]) {
    mesh(new THREE.SphereGeometry(0.62, 20, 14), metal, pj, sx * 1.45, 0, 0);
    for (let i = 0; i < 14; i++) { const a = i * 2.4, b = Math.acos(1 - 2 * ((i + 0.5) / 14)); const n = new THREE.Vector3(Math.sin(b) * Math.cos(a), Math.cos(b), Math.sin(b) * Math.sin(a)); if (n.x * sx < -0.3) continue; mesh(new THREE.SphereGeometry(0.09, 8, 6), lensM, pj, sx * 1.45 + n.x * 0.6, n.y * 0.6, n.z * 0.6); }
  }
  // 座席：機械を囲む 3 つの輪（入口の所はあける）。座面・背もたれ（うしろへ倒す）・ひじかけ・脚は面で接する
  const seats = [];
  const RED = 0xa8323e, RED_D = 0x7e2430, LEG = 0x2a2a34;
  const SW = 0.9; // 1 席のはば
  for (const [r, n] of [[4.6, 16], [6.6, 22], [8.6, 28]]) {
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2; if (Math.abs(Math.atan2(Math.sin(a), Math.cos(a))) < 0.32) continue; // 入口（+z）の通路
      const s = new THREE.Group(); s.position.set(Math.sin(a) * r, FLOOR, Math.cos(a) * r); s.rotation.y = a + Math.PI; g.add(s); // 正面（+z）は機械の方
      bx(s, -0.12, 0.12, 0, 0.32, -0.2, 0.2, LEG);                           // 脚
      bx(s, -SW / 2 + 0.06, SW / 2 - 0.06, 0.32, 0.5, -0.36, 0.34, RED_D);   // 座面の台
      bx(s, -SW / 2 + 0.1, SW / 2 - 0.1, 0.5, 0.62, -0.32, 0.3, RED);        // クッション
      for (const sx of [-1, 1]) bx(s, sx * (SW / 2 - 0.06) - 0.06, sx * (SW / 2 - 0.06) + 0.06, 0.32, 0.78, -0.36, 0.2, LEG); // ひじかけ（座面のよこに接する）
      const back = new THREE.Group(); back.position.set(0, 0.5, -0.36); back.rotation.x = -0.55; s.add(back); // うしろへ倒した背もたれ（座面のうしろのふちから）
      bx(back, -SW / 2 + 0.06, SW / 2 - 0.06, 0, 1.15, -0.16, 0, RED_D);
      bx(back, -SW / 2 + 0.12, SW / 2 - 0.12, 0.08, 1.08, 0, 0.1, RED);
      seats.push({ x: s.position.x, z: s.position.z, rot: s.rotation.y });
    }
  }
  g.userData.seats = seats;
  // 足もとの明かり（通路のふち）
  const foot = new THREE.MeshLambertMaterial({ color: 0x6a5a30, emissive: 0xffc860, emissiveIntensity: 0.5 });
  for (let i = 0; i < 24; i++) { const a = (i / 24) * Math.PI * 2; mesh(new THREE.BoxGeometry(0.3, 0.06, 0.12), foot, g, Math.sin(a) * (RIN - 0.08), 0.12, Math.cos(a) * (RIN - 0.08)).rotation.y = a; }
  void PX;
  return g;
}

export async function openPlanetariumInside({ name = 'プラネタリウム' } = {}) {
  const [{ OrbitControls }, { icon }, { esc }] = await Promise.all([import('three/addons/controls/OrbitControls.js'), import('./icons.js'), import('./common.js')]);
  const box0 = document.createElement('div');
  box0.className = 'vroom hutrooms planetroom'; box0.setAttribute('role', 'dialog'); box0.setAttribute('aria-modal', 'true'); box0.setAttribute('aria-label', name + 'の中');
  box0.innerHTML = `<div class="vr-top hr-top"><b style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(name)}の中</b><span style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis">座席から星空を見上げる・ドラッグで見回す</span>` +
    `<button type="button" class="close hr-close" aria-label="閉じる" title="閉じる">${icon('x', { size: 20 })}</button></div><div class="vr-view"></div>`;
  document.body.append(box0); document.documentElement.classList.add('vroom-open');
  const view = box0.querySelector('.vr-view');
  // スマホの軽い設定（トップの島が LITE の時）は、町の 3D と 2 つ同時に動くので、画素の倍率を 1.5 までにする
  const lite = !!(window.TOWN && window.TOWN.lite);
  const renderer = new THREE.WebGLRenderer({ antialias: !lite });
  renderer.setPixelRatio(Math.min(devicePixelRatio, lite ? 1.5 : 2)); renderer.setClearColor(0x060a1e); view.prepend(renderer.domElement);
  const scene = new THREE.Scene();
  scene.add(new THREE.HemisphereLight(0x6f84c8, 0x1a1830, 0.9));
  const pl = new THREE.PointLight(0x9fc0ff, 22, 18, 1.4); pl.position.set(0, 3.2, 0); scene.add(pl);
  scene.add(new THREE.AmbientLight(0x404a80, 0.5));
  const inside = buildPlanetariumInside(); scene.add(inside);
  const cam = new THREE.PerspectiveCamera(62, 1, 0.1, 100);
  const orbit = new OrbitControls(cam, renderer.domElement);
  orbit.enablePan = false; orbit.enableDamping = true; orbit.rotateSpeed = -0.35; // 中から見回す（ドラッグの向きは空を動かす向き）
  orbit.minPolarAngle = 0.55; orbit.maxPolarAngle = 2.2; orbit.minDistance = 0.01; orbit.maxDistance = 0.01;
  // うしろの列の座席の目の高さから、まん中の上を見上げる
  const eye = new THREE.Vector3(0, 1.5, 9.4);
  orbit.target.set(-0.6, 5.2, -2.0);
  const look = new THREE.Vector3().subVectors(orbit.target, eye).normalize();
  orbit.target.copy(eye).addScaledVector(look, 0.01); cam.position.copy(eye); orbit.update();
  const size = () => { const W = view.clientWidth || 300, H = view.clientHeight || 300; renderer.setSize(W, H); cam.aspect = W / H; cam.fov = W < H ? 74 : 60; cam.updateProjectionMatrix(); };
  const ro = new ResizeObserver(size); ro.observe(view); size();
  let raf = 0, open = true; const t0 = performance.now();
  const tick = () => {
    if (!open) return;
    const t = (performance.now() - t0) / 1000;
    inside.userData.sky.rotation.y = t * 0.012; inside.userData.spin.rotation.y = t * 0.012; inside.userData.projector.rotation.y = t * 0.012;
    orbit.update(); renderer.render(scene, cam); raf = requestAnimationFrame(tick);
  };
  tick();
  return new Promise((resolve) => {
    const close = () => { open = false; cancelAnimationFrame(raf); ro.disconnect(); orbit.dispose(); renderer.dispose(); box0.remove(); document.documentElement.classList.remove('vroom-open'); document.removeEventListener('keydown', onKey); resolve(); };
    const onKey = (e) => { if (e.key === 'Escape') close(); };
    document.addEventListener('keydown', onKey);
    box0.querySelector('.hr-close').onclick = close;
    window.__planetinside = { close, cam, orbit, scene };
  });
}

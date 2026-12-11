// 部屋の模様替え（ためし）：壁紙・床・家具をランダムに並べる。room_test.html から読む。
//   置き方の決まり：床の物はマスに入れて重ねない／壁ぎわの物は背を壁（はば木）にぴったり／扉の前 2 マスはあける
//   机・棚の上の物は真上から天板の高さを調べて、平らな所にだけのせる／壁の物は壁にぴったり、扉・窓・家具にかぶらない
//   どれも箱の外形どうしで重なりを調べる（window.__check() で今の部屋を、window.__stress(n) で n 回引いて確かめる）
import * as THREE from 'three';
import { FURN, FURN_IDS, THEMES, BASE_PAL, makeFurniture, rng, voxMat } from '../room_test_furniture.js';

const release = (() => { try { return parent.PLAY?.coinRelease; } catch { return null; } })();
if (!release?.client.S) {
  document.body.replaceChildren(Object.assign(document.createElement('p'), { textContent: '「遊ぶ」から開いてください。' }));
  throw new Error('Open from Play');
}

const W = 6, D = 5, H = 2.5, BB = 0.03, EPS = 0.004, WIN_GAP = 0.075;
const $ = (s) => document.querySelector(s);

// ---------- 壁紙・床（ドットの小さな絵をくり返す） ----------
const hex = (c) => '#' + new THREE.Color(c).getHexString();
const shade = (c, k) => '#' + new THREE.Color(c).multiplyScalar(k).getHexString();
function tex(n, draw, seed) {
  const cv = document.createElement('canvas'); cv.width = cv.height = n;
  const g = cv.getContext('2d'), R = rng('tex' + seed);
  draw(g, n, R);
  // こまかな濃淡（のっぺりさせない）
  const im = g.getImageData(0, 0, n, n);
  for (let i = 0; i < im.data.length; i += 4) { const k = 0.95 + R() * 0.08; for (let j = 0; j < 3; j++) im.data[i + j] = Math.min(255, im.data[i + j] * k); }
  g.putImageData(im, 0, 0);
  const t = new THREE.CanvasTexture(cv); t.magFilter = THREE.NearestFilter; t.minFilter = THREE.NearestFilter; t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}
const fill = (g, c, x, y, w, h) => { g.fillStyle = typeof c === 'number' ? hex(c) : c; g.fillRect(x, y, w, h); };
const WALLS = [
  { id: 'cream', name: 'クリーム', tags: ['any', 'nordic'], size: 0.5, draw: (g, n) => fill(g, 0xf2e8d0, 0, 0, n, n) },
  { id: 'stripe', name: 'しま', tags: ['any', 'retro', 'sea'], size: 0.5, draw: (g, n) => { fill(g, 0xf4eedc, 0, 0, n, n); fill(g, 0xc8d8e8, 0, 0, 5, n); fill(g, 0xd8e4ee, 5, 0, 1, n); } },
  { id: 'dots', name: '水玉', tags: ['any', 'sweets', 'nordic'], size: 0.4, draw: (g, n) => { fill(g, 0xfaf0e8, 0, 0, n, n); for (const [x, y] of [[3, 3], [11, 11]]) { fill(g, 0xf2b8c8, x, y - 1, 2, 4); fill(g, 0xf2b8c8, x - 1, y, 4, 2); } } },
  { id: 'check', name: 'チェック', tags: ['any', 'retro', 'forest'], size: 0.4, draw: (g, n) => { fill(g, 0xf6f0e0, 0, 0, n, n); fill(g, 'rgba(184,80,58,.35)', 0, 0, 8, n); fill(g, 'rgba(184,80,58,.35)', 0, 0, n, 8); } },
  { id: 'flower', name: '花がら', tags: ['any', 'sweets', 'forest'], size: 0.5, draw: (g, n) => { fill(g, 0xf4f0dc, 0, 0, n, n); for (const [x, y, c] of [[4, 4, 0xe2809a], [12, 12, 0x9a8ad2]]) { fill(g, c, x - 2, y - 1, 5, 3); fill(g, c, x - 1, y - 2, 3, 5); fill(g, 0xf2d24a, x, y, 1, 1); fill(g, 0x7aa860, x + 2, y + 2, 2, 1); } } },
  { id: 'wood', name: '板ばり', tags: ['any', 'forest', 'nordic', 'sea'], size: 0.6, draw: (g, n, R) => { for (let i = 0; i < 4; i++) { fill(g, [0xc8a070, 0xbf9868, 0xd0a878, 0xc49c6c][i], i * 4, 0, 4, n); fill(g, 0x8a6a42, i * 4 + 3, 0, 1, n); fill(g, 0x9a7a52, i * 4, Math.floor(R() * n), 3, 1); } } },
  { id: 'tsuchi', name: '土かべ', tags: ['wa'], size: 0.5, draw: (g, n, R) => { fill(g, 0xd8c8a0, 0, 0, n, n); for (let i = 0; i < 40; i++) fill(g, R() < 0.5 ? 0xc8b48a : 0xe4d6b4, Math.floor(R() * n), Math.floor(R() * n), 1, 1); } },
  { id: 'shoji', name: '障子', tags: ['wa'], size: 0.5, draw: (g, n) => { fill(g, 0xf8f4ea, 0, 0, n, n); fill(g, 0xb89868, 0, 0, n, 1); fill(g, 0xb89868, 0, 8, n, 1); fill(g, 0xb89868, 0, 0, 1, n); fill(g, 0xb89868, 8, 0, 1, n); } },
  { id: 'brick', name: 'レンガ', tags: ['retro', 'forest', 'nordic'], size: 0.5, draw: (g, n) => { fill(g, 0xd8c8b0, 0, 0, n, n); for (let r = 0; r < 4; r++) for (let c = -1; c < 2; c++) fill(g, [0xb0583a, 0xa04a30, 0xb86444][(r + c + 3) % 3], c * 8 + (r % 2) * 4 + 1, r * 4 + 1, 7, 3); } },
  { id: 'tile', name: '白タイル', tags: ['any', 'sea', 'nordic'], size: 0.3, draw: (g, n) => { fill(g, 0xc8ccd0, 0, 0, n, n); fill(g, 0xf4f6f6, 1, 1, n - 2, n - 2); fill(g, 0xffffff, 2, 2, 3, 1); } },
  { id: 'wave', name: '波', tags: ['sea'], size: 0.5, draw: (g, n) => { fill(g, 0xe4f2f8, 0, 0, n, n); for (let x = 0; x < n; x++) { const y = Math.round(4 + Math.sin(x / n * Math.PI * 2) * 2); fill(g, 0x6ab0d8, x, y, 1, 2); fill(g, 0xa8d4ec, x, y + 8, 1, 1); } } },
  { id: 'leaf', name: '木の葉', tags: ['forest'], size: 0.5, draw: (g, n) => { fill(g, 0xe8f0dc, 0, 0, n, n); for (const [x, y, c] of [[3, 3, 0x7aa860], [11, 10, 0x5a9050]]) { fill(g, c, x, y, 3, 2); fill(g, c, x + 1, y - 1, 3, 2); fill(g, c, x - 1, y + 1, 3, 2); fill(g, 0x4a7a3a, x - 2, y + 2, 2, 1); } } },
  { id: 'candy', name: 'キャンディ', tags: ['sweets'], size: 0.5, draw: (g, n) => { fill(g, 0xfff4f4, 0, 0, n, n); for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (((x + y) % 8) < 3) fill(g, 0xf4a8bc, x, y, 1, 1); } },
  { id: 'stars', name: '星空', tags: ['any', 'retro', 'season'], size: 0.6, draw: (g, n) => { fill(g, 0x2a3a6a, 0, 0, n, n); for (const [x, y] of [[3, 4], [11, 2], [8, 11], [14, 13]]) { fill(g, 0xf2e08a, x, y - 1, 1, 3); fill(g, 0xf2e08a, x - 1, y, 3, 1); } fill(g, 0xffffff, 6, 7, 1, 1); } },
  { id: 'fir', name: 'もみの木', tags: ['nordic', 'season', 'forest'], size: 0.5, draw: (g, n) => { fill(g, 0xf6f2ea, 0, 0, n, n); for (const [x, y] of [[4, 2], [12, 10]]) { fill(g, 0x5a8a6a, x, y, 1, 1); fill(g, 0x5a8a6a, x - 1, y + 1, 3, 2); fill(g, 0x5a8a6a, x - 2, y + 3, 5, 2); fill(g, 0x8a6a42, x, y + 5, 1, 1); } } },
  { id: 'mint', name: 'ミント', tags: ['sweets', 'nordic', 'sea'], size: 0.5, draw: (g, n) => { fill(g, 0xc8ece0, 0, 0, n, n); for (const [x, y] of [[4, 4], [12, 12]]) { fill(g, 0xffffff, x - 1, y, 1, 1); fill(g, 0xffffff, x + 1, y, 1, 1); fill(g, 0xffffff, x - 1, y + 1, 3, 1); fill(g, 0xffffff, x, y + 2, 1, 1); } } },
];
const FLOORS = [
  { id: 'oak', name: 'フローリング', tags: ['any', 'nordic'], size: 1, draw: (g, n, R) => { for (let i = 0; i < 4; i++) { fill(g, [0xc89a62, 0xbe9058, 0xd0a46c, 0xc49660][i], 0, i * 4, n, 4); fill(g, 0x8a6a42, 0, i * 4 + 3, n, 1); fill(g, 0x8a6a42, ((i * 7) % 4) * 4 + 2, i * 4, 1, 3); } } },
  { id: 'walnut', name: 'こげ茶の板', tags: ['any', 'retro', 'forest'], size: 1, draw: (g, n) => { for (let i = 0; i < 4; i++) { fill(g, [0x7a5232, 0x6e4a2c, 0x845a38, 0x744e30][i], 0, i * 4, n, 4); fill(g, 0x4a3020, 0, i * 4 + 3, n, 1); fill(g, 0x4a3020, ((i * 5) % 4) * 4 + 1, i * 4, 1, 3); } } },
  { id: 'tatami', name: 'たたみ', tags: ['wa'], size: 1, draw: (g, n) => { fill(g, 0xc8c088, 0, 0, n, n); for (let y = 1; y < n; y += 2) fill(g, 0xb8b078, 0, y, n, 1); fill(g, 0x3a5a3a, 0, 0, n, 1); fill(g, 0x3a5a3a, 0, 0, 1, n); } },
  { id: 'checker', name: '白黒チェック', tags: ['retro', 'any'], size: 0.8, draw: (g, n) => { fill(g, 0xf2f0ea, 0, 0, n, n); fill(g, 0x2e2e32, 0, 0, 8, 8); fill(g, 0x2e2e32, 8, 8, 8, 8); } },
  { id: 'terracotta', name: 'テラコッタ', tags: ['sea', 'forest', 'any'], size: 0.6, draw: (g, n) => { fill(g, 0xd8c8b0, 0, 0, n, n); fill(g, 0xc8744c, 1, 1, 14, 14); fill(g, 0xd8845c, 2, 2, 4, 1); } },
  { id: 'carpet', name: 'じゅうたん', tags: ['any', 'retro', 'season'], size: 0.5, draw: (g, n, R) => { fill(g, 0x5a6e9a, 0, 0, n, n); for (let i = 0; i < 30; i++) fill(g, R() < 0.5 ? 0x4e6290 : 0x667aa6, Math.floor(R() * n), Math.floor(R() * n), 1, 1); } },
  { id: 'stone', name: '石だたみ', tags: ['forest', 'retro'], size: 1, draw: (g, n) => { fill(g, 0x7a7a72, 0, 0, n, n); for (const [x, y, w, h, c] of [[1, 1, 6, 5, 0xa8a89e], [8, 1, 7, 6, 0x9a9a90], [1, 7, 4, 8, 0x9e9e94], [6, 8, 9, 3, 0xb0b0a6], [6, 12, 9, 3, 0xa0a096]]) fill(g, c, x, y, w, h); } },
  { id: 'herring', name: 'ヘリンボーン', tags: ['nordic', 'any'], size: 0.8, draw: (g, n) => { fill(g, 0x9a7048, 0, 0, n, n); for (let k = 0; k < 4; k++) for (let i = 0; i < 4; i++) { fill(g, 0xd0a878, k * 4, i * 4 + k % 2 * 2, 4, 1); fill(g, 0xc29a6a, k * 4, i * 4 + k % 2 * 2 + 1, 3, 1); } } },
  { id: 'sand', name: '砂浜', tags: ['sea'], size: 0.5, draw: (g, n, R) => { fill(g, 0xead8a8, 0, 0, n, n); for (let i = 0; i < 26; i++) fill(g, [0xdcc890, 0xf4e4b8, 0xffffff][i % 3], Math.floor(R() * n), Math.floor(R() * n), 1, 1); } },
  { id: 'deck', name: 'ウッドデッキ', tags: ['sea', 'nordic'], size: 1, draw: (g, n) => { for (let i = 0; i < 4; i++) { fill(g, [0xb8a080, 0xae9676, 0xc2aa88, 0xb49c7c][i], i * 4, 0, 3, n); fill(g, 0x5a4a3a, i * 4 + 3, 0, 1, n); fill(g, 0x7a6a5a, i * 4 + 1, 4 + i * 2, 1, 1); } } },
  { id: 'moss', name: 'こけ', tags: ['forest'], size: 0.5, draw: (g, n, R) => { fill(g, 0x6a9a4a, 0, 0, n, n); for (let i = 0; i < 40; i++) fill(g, [0x5a8a3e, 0x7aaa56, 0x8aba62][i % 3], Math.floor(R() * n), Math.floor(R() * n), 1, 1); } },
  { id: 'biscuit', name: 'ビスケット', tags: ['sweets'], size: 0.7, draw: (g, n) => { fill(g, 0xc8904a, 0, 0, n, n); fill(g, 0xe0ac64, 1, 1, 14, 14); for (const [x, y] of [[4, 4], [11, 4], [4, 11], [11, 11], [7, 7]]) fill(g, 0xb07a3a, x, y, 1, 1); } },
  { id: 'pastel', name: 'パステル', tags: ['sweets', 'nordic'], size: 0.6, draw: (g, n) => { fill(g, 0xf8e0e8, 0, 0, 8, 8); fill(g, 0xd8eef0, 8, 0, 8, 8); fill(g, 0xfff2c8, 0, 8, 8, 8); fill(g, 0xe4dcf4, 8, 8, 8, 8); } },
  { id: 'parquet', name: '寄せ木', tags: ['retro', 'any', 'wa'], size: 0.8, draw: (g, n) => { for (let i = 0; i < 4; i++) fill(g, i % 2 ? 0xb08050 : 0xc89868, 0, i * 2, 8, 2); for (let i = 0; i < 4; i++) { fill(g, i % 2 ? 0xc89868 : 0xb08050, 8 + i * 2, 0, 2, 8); fill(g, i % 2 ? 0xc89868 : 0xb08050, i * 2, 8, 2, 8); } for (let i = 0; i < 4; i++) fill(g, i % 2 ? 0xb08050 : 0xc89868, 8, 8 + i * 2, 8, 2); } },
];
const texOf = {};
const surfTex = (s) => texOf[s.id] || (texOf[s.id] = tex(16, s.draw, s.id));

// ---------- 画面 ----------
const view = $('#view');
const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.setClearColor(0xeaf3f6);
view.prepend(renderer.domElement);
const scene = new THREE.Scene();
const cam = new THREE.PerspectiveCamera(28, 1, 0.1, 200);
scene.add(new THREE.HemisphereLight(0xf6f8ff, 0x8a7a62, 1.15));
const sun = new THREE.DirectionalLight(0xfff2dc, 1.7); sun.position.set(-2.5, 8, 6); sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048); Object.assign(sun.shadow.camera, { left: -6, right: 6, top: 6, bottom: -6, near: 1, far: 30 }); sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.02;
scene.add(sun); scene.add(sun.target);
const roomG = new THREE.Group(), itemsG = new THREE.Group(); scene.add(roomG, itemsG);

// ---------- 状態 ----------
const S = { theme: 'mix', wall: 0, floor: 0, door: null, win: null, recs: [], occ: [], rugAt: [], user: [], seed: 1 };
let pal = BASE_PAL;

// ---------- 部屋の箱 ----------
function wallMats(t, rep, inside) {
  const tt = t.clone(); tt.needsUpdate = true; tt.repeat.set(rep[0], rep[1]);
  const m = new THREE.MeshLambertMaterial({ map: tt }), side = voxMat(0xcfc4ae), top = voxMat(0x8a5a33);
  const a = [side, side, top, side, side, side]; a[inside] = m; return a;
}
function buildShell() {
  roomG.clear();
  const ws = WALLS[S.wall], fs = FLOORS[S.floor], wt = surfTex(ws), ft = surfTex(fs);
  const add = (geo, mats, x, y, z, name) => { const m = new THREE.Mesh(geo, mats); m.position.set(x, y, z); m.receiveShadow = true; m.castShadow = true; m.name = name || ''; roomG.add(m); return m; };
  // 床
  const ftt = ft.clone(); ftt.needsUpdate = true; ftt.repeat.set(W / fs.size, D / fs.size);
  const edge = voxMat(0x6b4628);
  add(new THREE.BoxGeometry(W, 0.14, D), [edge, edge, new THREE.MeshLambertMaterial({ map: ftt }), edge, edge, edge], 0, -0.07, 0, 'floor');
  // 奥の壁と左の壁（中が見えるように手前と右はない）
  add(new THREE.BoxGeometry(W + 0.16, H, 0.16), wallMats(wt, [(W + 0.16) / ws.size, H / ws.size], 4), -0.08, H / 2, -D / 2 - 0.08, 'wallB');
  add(new THREE.BoxGeometry(0.16, H, D), wallMats(wt, [D / ws.size, H / ws.size], 0), -W / 2 - 0.08, H / 2, 0, 'wallL');
  add(new THREE.BoxGeometry(W + 0.16, 0.14, 0.16), voxMat(0x6b4628), -0.08, -0.07, -D / 2 - 0.08); // 壁の下の土台
  add(new THREE.BoxGeometry(0.16, 0.14, D), voxMat(0x6b4628), -W / 2 - 0.08, -0.07, 0);
  // はば木と、上のふち
  const bw = voxMat(0x8a5a33), cr = voxMat(0xf2ead6);
  add(new THREE.BoxGeometry(W, 0.12, BB), bw, 0, 0.06, -D / 2 + BB / 2); add(new THREE.BoxGeometry(BB, 0.12, D - BB), bw, -W / 2 + BB / 2, 0.06, BB / 2);
  add(new THREE.BoxGeometry(W, 0.07, 0.04), cr, 0, H - 0.035, -D / 2 + 0.02); add(new THREE.BoxGeometry(0.04, 0.07, D - 0.04), cr, -W / 2 + 0.02, H - 0.035, 0.02);
}

// ---------- 寄せて置く ----------
const tmpBox = new THREE.Box3();
function boxOf(o) { o.updateMatrixWorld(true); return new THREE.Box3().setFromObject(o); }
// 壁の位置：wall 'B'（奥・z=-D/2）か 'L'（左・x=-W/2）。s は壁ぞいの位置（B は x、L は z）
function yawOfWall(w) { return w === 'B' ? 0 : Math.PI / 2; }
function snapWall(o, w, s, { gap = 0, cy = null, top = null, minY = null } = {}) {
  o.rotation.set(0, yawOfWall(w), 0); o.position.set(0, 0, 0);
  const b = boxOf(o), c = b.getCenter(new THREE.Vector3());
  let dy = 0;
  if (cy != null) dy = cy - c.y; else if (top != null) dy = top - b.max.y; else if (minY != null) dy = minY - b.min.y;
  if (w === 'B') o.position.set(s - c.x, dy, -D / 2 + gap - b.min.z);
  else o.position.set(-W / 2 + gap - b.min.x, dy, s - c.z);
  return boxOf(o);
}
function snapFloor(o, yaw, cx, cz, floorY) {
  o.rotation.set(0, yaw, 0); o.position.set(0, 0, 0);
  const b = boxOf(o), c = b.getCenter(new THREE.Vector3());
  o.position.set(cx - c.x, floorY - b.min.y, cz - c.z);
  return boxOf(o);
}
const overlap = (a, b) => a.min.x < b.max.x - EPS && a.max.x > b.min.x + EPS && a.min.y < b.max.y - EPS && a.max.y > b.min.y + EPS && a.min.z < b.max.z - EPS && a.max.z > b.min.z + EPS;
function hits(box, ignore = null) { for (const r of S.recs) { if (r === ignore) continue; if (overlap(box, r.box)) return r; } return null; }
const inRoom = (b) => b.min.x >= -W / 2 - 1e-4 && b.min.z >= -D / 2 - 1e-4 && b.max.x <= W / 2 + 1e-4 && b.max.z <= D / 2 + 1e-4 && b.max.y <= H - 0.08 && b.min.y >= -1e-4;
const inFloor = (b) => b.min.x >= -W / 2 + BB - 1e-3 && b.min.z >= -D / 2 + BB - 1e-3 && b.max.x <= W / 2 + 1e-4 && b.max.z <= D / 2 + 1e-4 && b.max.y <= H - 0.08;
function addRec(r) { S.recs.push(r); itemsG.add(r.obj); r.obj.traverse((m) => { if (m.isMesh) { m.receiveShadow = true; } }); return r; }
const cellsOf = (i0, j0, fw, fd) => { const a = []; for (let i = i0; i < i0 + fw; i++) for (let j = j0; j < j0 + fd; j++) a.push([i, j]); return a; };
const shuffle = (a, R) => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(R() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };

// 扉と窓
function makeDoor() {
  const g = new THREE.Group(), wd = 0x8a5a33, P = (w, h, d, c, x, y0, z) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), voxMat(c)); m.position.set(x, y0 + h / 2, z); m.castShadow = m.receiveShadow = true; g.add(m); };
  for (const s of [-1, 1]) P(0.08, 2.08, 0.07, 0x6b4628, s * 0.46, 0, 0.035); P(1.0, 0.08, 0.07, 0x6b4628, 0, 2.0, 0.035);
  P(0.84, 2.0, 0.04, wd, 0, 0, 0.02);
  for (const [y, h] of [[0.15, 0.8], [1.1, 0.75]]) P(0.62, h, 0.012, 0xa06a3a, 0, y, 0.046);
  P(0.06, 0.06, 0.06, 0xd8c27a, 0.32, 0.98, 0.06); P(0.1, 0.03, 0.04, 0xd8c27a, 0.29, 1.0, 0.08);
  return g;
}
function makeWindow(ww) {
  const g = new THREE.Group(), P = (w, h, d, c, x, y0, z) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), typeof c === 'object' ? c : voxMat(c)); m.position.set(x, y0 + h / 2, z); m.castShadow = c !== SKY; m.receiveShadow = true; g.add(m); };
  P(ww, 1.0, 0.012, SKY, 0, 0.96, 0.006);
  for (let i = 0; i < Math.round(ww * 3); i++) P(0.14, 0.06, 0.014, CLOUD, -ww / 2 + 0.16 + ((i * 0.37) % (ww - 0.3)), 1.55 + (i % 3) * 0.1, 0.008);
  P(ww, 0.16, 0.014, HILL, 0, 0.96, 0.008);
  for (const s of [-1, 1]) P(0.07, 1.12, 0.07, 0xf2ead6, s * (ww / 2 + 0.035), 0.9, 0.035);
  P(ww + 0.14, 0.07, 0.07, 0xf2ead6, 0, 1.96, 0.035); P(ww + 0.24, 0.05, 0.13, 0xe4d8c0, 0, 0.88, 0.065);
  P(0.04, 1.0, 0.04, 0xf2ead6, 0, 0.96, 0.02); P(ww, 0.04, 0.04, 0xf2ead6, 0, 1.44, 0.02);
  return g;
}
const SKY = new THREE.MeshBasicMaterial({ color: 0xa8daf4 }), CLOUD = new THREE.MeshBasicMaterial({ color: 0xffffff }), HILL = new THREE.MeshBasicMaterial({ color: 0x8ac870 });

// ---------- 置く ----------
function initGrid() { S.occ = Array.from({ length: W }, () => Array(D).fill(null)); S.rugAt = Array.from({ length: W }, () => Array(D).fill(null)); }
function clearItems() { itemsG.clear(); S.recs = []; S.user = []; initGrid(); }
function wallLen(w) { return w === 'B' ? W : D; }
function wallStart(w) { return w === 'B' ? -W / 2 : -D / 2; }
function placeFixed(R) {
  // 扉：奥の壁か左の壁。窓：もう片方か、同じ壁の離れた所
  const dw = R() < 0.5 ? 'B' : 'L', dc = 1 + Math.floor(R() * (wallLen(dw) - 2));
  S.door = { w: dw, c: dc };
  const dObj = makeDoor(); const db = snapWall(dObj, dw, wallStart(dw) + dc + 0.5, { minY: 0 });
  addRec({ id: 'door', kind: 'fixed', obj: dObj, box: db });
  for (let k = 0; k < 2; k++) { const [i, j] = dw === 'B' ? [dc, k] : [k, dc]; S.occ[i][j] = 'door'; }
  for (let t = 0; t < 30; t++) {
    const ww = R() < 0.55 ? 2 : 1, w = R() < 0.65 ? (dw === 'B' ? 'L' : 'B') : dw, c = 1 + Math.floor(R() * (wallLen(w) - ww - 1));
    if (w === dw && Math.abs(c + ww / 2 - (dc + 0.5)) < ww / 2 + 1.4) continue;
    const o = makeWindow(ww - 0.2), b = snapWall(o, w, wallStart(w) + c + ww / 2, {});
    if (hits(b)) continue;
    S.win = { w, c, ww }; addRec({ id: 'window', kind: 'fixed', obj: o, box: b }); return;
  }
}
function placeWindowDecor(id) {
  const old = S.recs.find((r) => r.kind === 'window'); if (old) removeRec(old);
  if (!S.win || !id) return null;
  const d = FURN[id], o = makeFurniture(id, S.seed, pal, { ww: S.win.ww - 0.2 });
  // 窓わくの前（0.075）に下げる。窓わくとは重ねてよい（窓の上にかける物）
  const b = snapWall(o, S.win.w, wallStart(S.win.w) + S.win.c + S.win.ww / 2, { gap: WIN_GAP, top: d.top });
  const wr = S.recs.find((r) => r.id === 'window');
  const h = S.recs.find((r) => r !== wr && overlap(b, r.box));
  if (h || !inRoom(b)) return null;
  return addRec({ id, kind: 'window', obj: o, box: b, parent: wr });
}
function rugTopAt(cells) {
  const r0 = S.rugAt[cells[0][0]][cells[0][1]];
  if (!r0) return 0;
  return cells.every(([i, j]) => S.rugAt[i][j] === r0) ? r0.box.max.y : 0;
}
function floorCands(d, R) {
  const [w, dd] = d.size, out = [];
  if (d.place === 'back' || d.place === 'rug' && false) {
    for (let i = 0; i <= W - w; i++) out.push({ wall: 'B', i0: i, j0: 0, fw: w, fd: dd, yaw: 0 });
    for (let j = 0; j <= D - w; j++) out.push({ wall: 'L', i0: 0, j0: j, fw: dd, fd: w, yaw: Math.PI / 2 });
  } else {
    for (let r = 0; r < 2; r++) { const [fw, fd] = r % 2 ? [dd, w] : [w, dd]; for (let i = 0; i <= W - fw; i++) for (let j = 0; j <= D - fd; j++) out.push({ i0: i, j0: j, fw, fd, yaw: r * Math.PI / 2 }); }
  }
  return shuffle(out, R);
}
// 床の物を 1 つ置く（cands を渡せばその中から）
function tryFloor(id, R, cands = null) {
  if (!id) return null;
  const d = FURN[id], o = makeFurniture(id, S.seed + ':' + S.recs.length, pal);
  for (const c of cands || floorCands(d, R)) {
    const cells = cellsOf(c.i0, c.j0, c.fw, c.fd);
    if (cells.some(([i, j]) => i < 0 || j < 0 || i >= W || j >= D || S.occ[i][j])) continue;
    const lift = rugTopAt(cells);
    const cx = -W / 2 + c.i0 + c.fw / 2, cz = -D / 2 + c.j0 + c.fd / 2;
    let b;
    if (c.wall) b = snapWall(o, c.wall, c.wall === 'B' ? cx : cz, { gap: BB, minY: lift });
    else b = snapFloor(o, c.yaw, cx, cz, lift);
    if (!inFloor(b) || hits(b)) continue;
    const rec = addRec({ id, kind: 'floor', obj: o, box: b, cells, yaw: c.yaw, wall: c.wall || null, lift, cx, cz, fw: c.fw, fd: c.fd });
    for (const [i, j] of cells) S.occ[i][j] = rec;
    return rec;
  }
  return null;
}
function tryRug(id, R) {
  if (!id) return null;
  const d = FURN[id], o = makeFurniture(id, S.seed + ':' + S.recs.length, pal), [w, dd] = d.size;
  const cands = [];
  for (let r = 0; r < 2; r++) { const [fw, fd] = r ? [dd, w] : [w, dd]; for (let i = 0; i <= W - fw; i++) for (let j = 0; j <= D - fd; j++) cands.push({ i0: i, j0: j, fw, fd, yaw: r * Math.PI / 2 }); }
  for (const c of shuffle(cands, R)) {
    const cells = cellsOf(c.i0, c.j0, c.fw, c.fd);
    if (cells.some(([i, j]) => S.rugAt[i][j] || (S.occ[i][j] && S.occ[i][j] !== 'door'))) continue;
    const b = snapFloor(o, c.yaw, -W / 2 + c.i0 + c.fw / 2, -D / 2 + c.j0 + c.fd / 2, 0);
    if (!inFloor(b) || hits(b)) continue;
    const rec = addRec({ id, kind: 'rug', obj: o, box: b, cells, cx: -W / 2 + c.i0 + c.fw / 2, cz: -D / 2 + c.j0 + c.fd / 2, fw: c.fw, fd: c.fd });
    for (const [i, j] of cells) S.rugAt[i][j] = rec;
    return rec;
  }
  return null;
}
// 机・棚の上：真上から天板の高さを 5 か所で調べ、どこも同じ高さの平らな所にだけのせる
const ray = new THREE.Raycaster(), DOWN = new THREE.Vector3(0, -1, 0);
function surfaceUnder(parentObj, b) {
  const sx = (b.max.x - b.min.x) * 0.47, sz = (b.max.z - b.min.z) * 0.47, cx = (b.max.x + b.min.x) / 2, cz = (b.max.z + b.min.z) / 2;
  const hs = [];
  for (const [ax, az] of [[0, 0], [-1, -1], [1, -1], [-1, 1], [1, 1]]) {
    ray.set(new THREE.Vector3(cx + ax * sx, 6, cz + az * sz), DOWN);
    const hit = ray.intersectObject(parentObj, true)[0];
    if (!hit) return null;
    hs.push(hit.point.y);
  }
  const mx = Math.max(...hs), mn = Math.min(...hs);
  return mx - mn < 0.006 ? mx : null;
}
function tryTop(id, parent, spot, R) {
  if (!id) return null;
  const o = makeFurniture(id, S.seed + ':' + S.recs.length, pal);
  const p = parent.obj.localToWorld(new THREE.Vector3(spot[0], 0, spot[1]));
  const yaw = FURN[parent.id].place === 'free' ? Math.floor(R() * 2) * Math.PI / 2 : parent.yaw; // 前（+z）か右（+x）を向く
  let b = snapFloor(o, yaw, p.x, p.z, 0);
  const y = surfaceUnder(parent.obj, b);
  if (y == null) return null;
  b = snapFloor(o, yaw, p.x, p.z, y);
  if (!inRoom(b)) return null;
  for (const r of S.recs) if (r !== parent && overlap(b, r.box)) return null;
  return addRec({ id, kind: 'top', obj: o, box: b, parent, spot });
}
function tryWall(id, R) {
  if (!id) return null;
  const d = FURN[id], o = makeFurniture(id, S.seed + ':' + S.recs.length, pal);
  const cands = [];
  for (const w of ['B', 'L']) for (let s = 0.4; s <= wallLen(w) - 0.4 + 1e-6; s += 0.25) for (const dy of [0, 0.15, -0.15, 0.3]) cands.push({ w, s: wallStart(w) + s, cy: (d.wy || 1.5) + dy });
  for (const c of shuffle(cands, R)) {
    const b = snapWall(o, c.w, c.s, { gap: 0, cy: c.cy });
    if (!inRoom(b) || b.min.y < 0.25) continue;
    if (c.w === 'L' && b.min.z < -D / 2 + 0.005) continue;
    if (hits(b)) continue;
    return addRec({ id, kind: 'wall', obj: o, box: b, w: c.w });
  }
  return null;
}
// drop = true：上の物は消さずに下へ落とす（しまう・取り消し）
function removeRec(r, drop = false) {
  const kids = S.recs.filter((x) => x.parent === r);
  if (!drop) for (const k of kids) removeRec(k);
  S.recs = S.recs.filter((x) => x !== r); itemsG.remove(r.obj);
  if (r.cells) for (const [i, j] of r.cells) { if (r.kind === 'rug') S.rugAt[i][j] = null; else if (S.occ[i][j] === r) S.occ[i][j] = null; }
  if (!drop) return 0;
  let lost = 0;
  if (r.kind === 'rug') {
    // ラグの上の家具は床まで下げる（上の物ごと）
    for (const f of S.recs.filter((x) => x.kind === 'floor' && x.lift > 0 && rIn(rectOf(x), rectOf(r)))) liftRec(f, 0);
    for (const l of S.recs.filter((x) => x.kind === 'loose' && x.on === r)) lost += resettle(l);
  }
  for (const k of kids) { k.parent = null; lost += dropRec(k, k.box.min.y); }
  return lost;
}
// ---------- 落ちる（台が動いた・しまわれた時の上の物） ----------
const yawOf = (o) => new THREE.Euler().setFromQuaternion(o.quaternion, 'YXZ').y;
const xzIn = (a, b) => a.min.x >= b.min.x - 1e-3 && a.max.x <= b.max.x + 1e-3 && a.min.z >= b.min.z - 1e-3 && a.max.z <= b.max.z + 1e-3;
const xzHit = (a, b) => a.min.x < b.max.x - EPS && a.max.x > b.min.x + EPS && a.min.z < b.max.z - EPS && a.max.z > b.min.z + EPS;
// 家具（とその上の物）を床の高さ y にそろえる
function liftRec(f, y) {
  const dy = y - f.lift; f.lift = y; if (Math.abs(dy) < 1e-6) return;
  for (const x of [f, ...S.recs.filter((k) => k.parent === f)]) { x.obj.position.y += dy; x.box = boxOf(x.obj); }
}
// x,z に下ろす。furn = true なら fromY より低い天板（机・棚）にものせる。のせられたら置き場所を返す
function landAt(k, x, z, yaw, fromY, furn) {
  const b0 = snapFloor(k.obj, yaw, x, z, 0), cands = [];
  if (furn) for (const r of S.recs) {
    if (r === k || r.kind !== 'floor' || !FURN[r.id].spots) continue;
    const y = surfaceUnder(r.obj, b0);
    if (y != null && y <= fromY + 0.002) cands.push({ y, sup: r });
  }
  const rug = S.recs.find((r) => r.kind === 'rug' && xzIn(b0, r.box));
  cands.push({ y: rug ? rug.box.max.y : 0, sup: rug || null, floor: true });
  cands.sort((a, b) => b.y - a.y);
  for (const c of cands) {
    const b = snapFloor(k.obj, yaw, x, z, c.y);
    if (!(c.floor ? inFloor(b) : inRoom(b))) continue;
    if (S.recs.some((o) => o !== k && o !== c.sup && overlap(b, o.box))) continue;
    return { ...c, b };
  }
  return null;
}
function applyLand(k, c) {
  k.box = c.b;
  if (c.floor) { k.kind = 'loose'; k.on = c.sup; k.parent = null; }
  else { k.kind = 'top'; k.parent = c.sup; k.on = null; const p = c.sup.obj.worldToLocal(c.b.getCenter(new THREE.Vector3())); k.spot = [p.x, p.z]; }
}
// 近くの空いている床（0.25 ずつ外へ）
function nearFloor(k, x, z, yaw) {
  const pts = [];
  for (let a = -12; a <= 12; a++) for (let b = -12; b <= 12; b++) if (a || b) pts.push([a * 0.25, b * 0.25]);
  pts.sort((p, q) => Math.hypot(...p) - Math.hypot(...q));
  for (const [dx, dz] of pts) { const c = landAt(k, x + dx, z + dz, yaw, 0, false); if (c) return c; }
  return null;
}
// 真下に落とす → だめなら近くの床 → それもだめならしまう（しまったら 1 を返す）
function dropRec(k, fromY, furn = true) {
  const c0 = k.box.getCenter(new THREE.Vector3()), yaw = yawOf(k.obj);
  const c = landAt(k, c0.x, c0.z, yaw, fromY, furn) || nearFloor(k, c0.x, c0.z, yaw);
  if (!c) { removeRec(k); return 1; }
  applyLand(k, c); return 0;
}
const resettle = (l) => dropRec(l, 0, false); // 床の小物をその場の床（ラグ）に置き直す
// 机の前のいす・ちゃぶ台のまわりのざぶとん
function placePairs(rec, R) {
  const d = FURN[rec.id]; if (!d.pair) return;
  const [w, dd] = d.size; let sides = [];
  for (let k = 0; k < w; k++) { sides.push([-w / 2 + k + 0.5, dd / 2 + 0.5]); if (d.pairBoth) sides.push([-w / 2 + k + 0.5, -dd / 2 - 0.5]); }
  if (d.pairBoth && w === 1) { sides.push([1, 0]); sides.push([-1, 0]); }
  if (!d.pairBoth) sides = [sides[Math.floor(R() * sides.length)]]; // 机のいすは 1 つ
  const c = Math.cos(rec.yaw), s = Math.sin(rec.yaw);
  for (const [lx, lz] of sides) {
    if (R() < (d.pairBoth ? 0.4 : 0.2)) continue;
    const wx = lx * c + lz * s, wz = -lx * s + lz * c, px = rec.cx + wx, pz = rec.cz + wz;
    const i = Math.floor(px + W / 2), j = Math.floor(pz + D / 2);
    if (i < 0 || j < 0 || i >= W || j >= D) continue;
    const dx = rec.cx - px, dz = rec.cz - pz, n = Math.hypot(dx, dz), yaw = Math.atan2(Math.round(dx / n), Math.round(dz / n));
    tryFloor(d.pair, R, [{ i0: i, j0: j, fw: 1, fd: 1, yaw }]);
  }
}

// ---------- テーマごとの選び方 ----------
function poolFor(theme, place) {
  const own = ownGet(), ids = FURN_IDS.filter((id) => FURN[id].place === place && own[id]); // 持っている家具だけ置ける
  if (theme === 'mix') return ids.map((id) => [id, 1]);
  const p = ids.map((id) => [id, FURN[id].tags.includes(theme) ? 6 : FURN[id].tags.includes('any') ? 1 : 0]).filter((x) => x[1] > 0);
  return p.length ? p : ids.map((id) => [id, 1]); // そのテーマの物を持っていなければ、持っている物から
}
function pick(pool, R, avoid) {
  if (!pool.length) return null;
  const p = pool.filter(([id]) => !avoid.has(id)); const list = p.length ? p : pool;
  let t = list.reduce((a, x) => a + x[1], 0) * R();
  for (const [id, w] of list) { t -= w; if (t <= 0) return id; }
  return list[list.length - 1][0];
}
function surfIndexFor(list, theme, R) {
  const ok = list.map((s, i) => [i, theme === 'mix' ? 1 : s.tags.includes(theme) ? 10 : s.tags.includes('any') ? 1 : 0]).filter((x) => x[1] > 0);
  let t = ok.reduce((a, x) => a + x[1], 0) * R();
  for (const [i, w] of ok) { t -= w; if (t <= 0) return i; }
  return ok[0][0];
}

// ---------- ランダムに模様替え ----------
function roll({ look = true, furn = true, seed = null } = {}) {
  S.seed = seed != null ? seed : Math.floor(Math.random() * 1e9);
  const R = rng('room' + S.seed), theme = S.theme;
  pal = theme === 'mix' ? Object.values(THEMES).filter((t) => t.pal)[Math.floor(R() * 7)].pal : THEMES[theme].pal;
  if (look) { S.wall = surfIndexFor(WALLS, theme, R); S.floor = surfIndexFor(FLOORS, theme, R); buildShell(); }
  if (!furn && S.recs.length) { refresh(); return; }
  clearItems();
  placeFixed(R);
  const used = new Set(), take = (place) => { const id = pick(poolFor(theme, place), R, used); used.add(id); return id; };
  // 窓の飾り
  if (R() < 0.9) { const pool = poolFor(theme, 'window'); placeWindowDecor(pick(pool, R, used)); }
  // ラグ
  const nr = R() < 0.8 ? (R() < 0.35 ? 2 : 1) : 0;
  for (let k = 0; k < nr; k++) tryRug(take('rug'), R);
  // 寝る所（たいてい 1 つ）
  const beds = poolFor(theme, 'back').filter(([id]) => /^(bed|bed_double|futon|bunk)$/.test(id));
  if (beds.length && R() < 0.85) { const id = pick(beds, R, used); tryFloor(id, R); }
  for (const id of ['bed', 'bed_double', 'futon', 'bunk']) used.add(id); // 寝る所は 1 つだけ
  // 壁ぎわの家具 → 床の家具
  const nb = 3 + Math.floor(R() * 4), nf = 4 + Math.floor(R() * 4);
  for (let k = 0; k < nb; k++) { const r = tryFloor(take('back'), R); if (r) placePairs(r, R); }
  for (let k = 0; k < nf; k++) { const r = tryFloor(take('free'), R); if (r) placePairs(r, R); }
  // 机・棚の上
  const topPool = poolFor(theme, 'top');
  for (const r of S.recs.filter((x) => x.kind === 'floor' && FURN[x.id].spots)) {
    for (const sp of shuffle(FURN[r.id].spots.slice(), R)) { if (R() < 0.35) continue; for (let t = 0; t < 3; t++) { const id = pick(topPool, R, used); if (tryTop(id, r, sp, R)) { used.add(id); break; } } }
  }
  // 壁
  const nw = 2 + Math.floor(R() * 4);
  for (let k = 0; k < nw; k++) tryWall(take('wall'), R);
  refresh();
}
function rebuildLook() { buildShell(); refresh(); }

// ---------- 1 つ置いてみる ----------
// 1 部屋に置ける家具の数（扉・窓はのぞく）。島に保存する中身が大きくなりすぎないように
const MAX_ITEMS = 40;
const itemCount = () => S.recs.filter((r) => r.kind !== 'fixed').length;
function placeOne(id, verb = '置いた') {
  if (itemCount() >= MAX_ITEMS) { toast('置けるのは ' + MAX_ITEMS + ' こまで'); return; }
  const d = FURN[id], R = rng('one' + Math.random());
  let r = null;
  if (d.place === 'back' || d.place === 'free') { r = tryFloor(id, R); if (r) placePairs(r, R); }
  else if (d.place === 'rug') r = tryRug(id, R);
  else if (d.place === 'wall') r = tryWall(id, R);
  else if (d.place === 'window') r = placeWindowDecor(id);
  else if (d.place === 'top') {
    const ps = shuffle(S.recs.filter((x) => x.kind === 'floor' && FURN[x.id].spots), R);
    outer: for (const p of ps) for (const sp of shuffle(FURN[p.id].spots.slice(), R)) { r = tryTop(id, p, sp, R); if (r) break outer; }
  }
  if (r) { S.user.push(r); toast(d.name + 'を' + verb); } else toast(d.place === 'top' ? '上に置ける台がない' : '置ける所がない');
  refresh();
}
function undo() {
  const r = S.user.pop() || [...S.recs].reverse().find((x) => x.kind !== 'fixed');
  if (r) { removeRec(r, true); S.user = S.user.filter((x) => S.recs.includes(x)); toast(FURN[r.id] ? FURN[r.id].name + 'を取った' : '取った'); }
  refresh();
}

// ---------- 映す（部屋の端まで全部入るように、真ん中に） ----------
const DIR = new THREE.Vector3(0.62, 0.7, 1).normalize();
function fit() {
  const Wd = view.clientWidth || 360, Hd = view.clientHeight || 300;
  renderer.setSize(Wd, Hd, false); cam.aspect = Wd / Hd; cam.updateProjectionMatrix();
  const pts = []; for (const x of [-W / 2 - 0.16, W / 2]) for (const y of [-0.14, H]) for (const z of [-D / 2 - 0.16, D / 2]) pts.push(new THREE.Vector3(x, y, z));
  const target = new THREE.Vector3(-0.08, H / 2 - 0.1, -0.08); let dist = 14;
  const tanH = Math.tan(cam.fov * Math.PI / 360);
  for (let it = 0; it < 12; it++) {
    cam.position.copy(target).addScaledVector(DIR, dist); cam.lookAt(target); cam.updateMatrixWorld(true);
    let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
    for (const p of pts) { const q = p.clone().project(cam); x0 = Math.min(x0, q.x); x1 = Math.max(x1, q.x); y0 = Math.min(y0, q.y); y1 = Math.max(y1, q.y); }
    const right = new THREE.Vector3().setFromMatrixColumn(cam.matrixWorld, 0), up = new THREE.Vector3().setFromMatrixColumn(cam.matrixWorld, 1);
    target.addScaledVector(right, (x0 + x1) / 2 * dist * tanH * cam.aspect).addScaledVector(up, (y0 + y1) / 2 * dist * tanH);
    dist *= Math.max((x1 - x0) / 2, (y1 - y0) / 2) / 0.9;
  }
  cam.position.copy(target).addScaledVector(DIR, dist); cam.lookAt(target);
  sun.target.position.set(0, 0, 0);
}
function render() { renderer.render(scene, cam); }
addEventListener('resize', () => { fit(); render(); });
new ResizeObserver(() => { fit(); render(); }).observe(view);

// ---------- 画面の文字 ----------
function refresh() {
  const n = S.recs.filter((r) => r.kind !== 'fixed').length;
  baseInfo = `${THEMES[S.theme].name}・家具 ${n} / ${MAX_ITEMS} こ`; $('#info').textContent = baseInfo;
  $('#wallName').textContent = WALLS[S.wall].name; $('#floorName').textContent = FLOORS[S.floor].name;
  showSel();
  fit(); render();
}
let toastT = 0, baseInfo = '';
function toast(t) { const e = $('#toast'); e.textContent = t; e.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => e.classList.remove('on'), 1400); }

// テーマのボタン
const themeKeys = Object.keys(THEMES);
$('#themes').innerHTML = themeKeys.map((k) => `<button data-t="${k}" class="${k === S.theme ? 'on' : ''}">${THEMES[k].name}</button>`).join('');
$('#themes').addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b) return; S.theme = b.dataset.t; for (const x of $('#themes').children) x.classList.toggle('on', x === b); roll(); });
$('#rollAll').onclick = () => roll();
$('#rollFurn').onclick = () => roll({ look: false });
$('#rollLook').onclick = () => { const R = rng('look' + Math.random()); S.wall = surfIndexFor(WALLS, S.theme, R); S.floor = surfIndexFor(FLOORS, S.theme, R); rebuildLook(); };
$('#clear').onclick = () => { const keep = S.recs.filter((r) => r.kind === 'fixed'); clearItems(); for (const r of keep) { addRec(r); for (const k of r.id === 'door' ? [0, 1] : []) { const [i, j] = S.door.w === 'B' ? [S.door.c, k] : [k, S.door.c]; S.occ[i][j] = 'door'; } } refresh(); };
$('#undo').onclick = undo;
$('#wPrev').onclick = () => { S.wall = (S.wall + WALLS.length - 1) % WALLS.length; rebuildLook(); };
$('#wNext').onclick = () => { S.wall = (S.wall + 1) % WALLS.length; rebuildLook(); };
$('#fPrev').onclick = () => { S.floor = (S.floor + FLOORS.length - 1) % FLOORS.length; rebuildLook(); };
$('#fNext').onclick = () => { S.floor = (S.floor + 1) % FLOORS.length; rebuildLook(); };

// ---------- 図鑑 ----------
const CATS = [['all', 'すべて'], ['back', '壁ぎわ'], ['free', '床'], ['top', '机の上'], ['wall', 'かべ'], ['window', '窓'], ['rug', 'ラグ']];
let cat = 'all';
$('#cats').innerHTML = CATS.map(([k, n]) => `<button data-c="${k}" class="${k === cat ? 'on' : ''}">${n}</button>`).join('');
$('#cats').addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b) return; cat = b.dataset.c; for (const x of $('#cats').children) x.classList.toggle('on', x === b); drawGrid(); });
$('#count').textContent = `家具の図鑑 ${FURN_IDS.length} 種類・壁紙 ${WALLS.length}・床 ${FLOORS.length}`;
const PLACE_NAME = { back: '壁ぎわ', free: '床', top: '机の上', wall: 'かべ', window: '窓', rug: 'ラグ' };
// 持っている家具（このブラウザだけ。ガチャのインテリアガチャと同じ入れ物）。持っている物だけ一覧に出て、置ける
//   最初は基本の家具（安い「どこでも合う」物）だけ。ほかはインテリアガチャで出た物
function ownGet() {
  // ガチャで当たった家具（受け口の own.furn＝{ 'F:id': 個数 }。12/10 本人「当たった家具をそのまま渡す」）。前のレシピ（own.recipes）も 1 こ持っている扱い
  const own = release.client.S?.own || {}, out = {};
  for (const id of own.recipes || []) if (String(id).startsWith('F:')) out[id.slice(2)] = 1;
  for (const [id, n] of Object.entries(own.furn || {})) if (id.startsWith('F:') && n > 0) out[id.slice(2)] = Math.max(out[id.slice(2)] || 0, n | 0);
  return out;
}
function drawGrid() {
  const own = ownGet(), ids = FURN_IDS.filter((id) => (cat === 'all' || FURN[id].place === cat) && own[id]);
  $('#grid').innerHTML = ids.map((id) => { const d = FURN[id]; return `<button class="it" data-id="${id}"><span class="mi">×${own[id]}</span><img alt="" data-icon="${id}" src="${iconCache[id] || ''}"><span class="nm">${d.name}</span><span class="sz">${PLACE_NAME[d.place]} ${d.place === 'top' || d.place === 'window' ? '' : d.size.join('×')}</span></button>`; }).join('')
    || '<p style="grid-column:1/-1;color:var(--sub);font-size:13px;text-align:center;white-space:nowrap">まだ持っていません（ガチャで出ます）</p>';
  $('#ownCount').textContent = `持っている家具 ${FURN_IDS.filter((id) => own[id]).length} / ${FURN_IDS.length}`;
}
$('#grid').addEventListener('click', (e) => { const b = e.target.closest('.it'); if (b) openSheet(b.dataset.id); });

// ---------- レシピと値段（ためし：素材もコインも減らない） ----------
// 素材は島の持ち物と同じ名前。家具の種類（id）と大きさで決める
const MAT = { planks: ['板', 2], stick: ['棒', 1], beam: ['柱', 4], log: ['原木', 2], stone_block: ['石材', 3], cobble: ['丸石', 1], coal: ['石炭', 3], iron: ['鉄鉱石', 8], gold: ['金鉱石', 20], diamond: ['ダイヤ', 60], wool: ['羊毛', 4], string: ['糸', 2], leather: ['革', 5], sapling: ['苗木', 3], flower_r: ['赤い花', 2], flower_y: ['黄色い花', 2], driftwood: ['流木', 4], pearl: ['真珠', 25], mushroom: ['きのこ', 3], wheat: ['小麦', 2], apple: ['りんご', 3], egg: ['たまご', 3], milk: ['ミルク', 3] };
const RULES = [
  [/arcade|jukebox|piano|aquarium/, { planks: 6, iron: 4, gold: 2, diamond: 1 }],
  [/tv|crt|pc|radio|record|telescope|globe|clock|cuckoo|fan|washer|fridge/, { planks: 2, iron: 3, gold: 1 }],
  [/fireplace|kitchen|stove|heater|anchor|candle|lamp|andon|lantern/, { stone_block: 3, iron: 2, coal: 1 }],
  [/candy|cake|cookie|choco|cupcake|donut|mikan|kagami/, { wheat: 3, egg: 2, milk: 1, apple: 1 }],
  [/bed|futon|sofa|rug|curtain|zabuton|beanbag|cushion|armchair|teddy|bunny|pet_bed|kotatsu|blind|sudare|garland/, { wool: 3, string: 2, planks: 2 }],
  [/monstera|cactus|tree|bamboo|sunflower|bonsai|plant|ivy|vase|kadomatsu|wreath|shimenawa/, { sapling: 1, flower_r: 1, flower_y: 1, cobble: 2 }],
  [/shell|ship|lifebuoy|beach|fish/, { driftwood: 3, pearl: 1, string: 1 }],
  [/mushroom|stump/, { mushroom: 3, log: 2 }],
  [/stone|maneki|daruma|snowman|pumpkin/, { cobble: 3, flower_y: 1 }],
];
export function recipeOf(id) {
  const d = FURN[id], rule = (RULES.find(([re]) => re.test(id)) || [null, { planks: 4, stick: 2 }])[1];
  const big = d.place === 'top' || d.place === 'wall' || d.place === 'window' ? 1 : Math.max(1, d.size[0] * d.size[1]);
  const k = big >= 4 ? 2.5 : big >= 2 ? 1.6 : 1;
  const list = Object.entries(rule).map(([m, n]) => [m, Math.max(1, Math.round(n * (MAT[m][1] >= 20 ? 1 : k)))]);
  if (d.size && big >= 2 && !rule.beam && /bed|shelf|wardrobe|table|desk|cupboard|bunk/.test(id)) list.push(['beam', Math.round(big / 2)]);
  // 値段は素材の重さで 100・200・500・700、高い物（金・ダイヤを使う大物）は 1000 から 500 きざみ
  const raw = list.reduce((a, [m, n]) => a + MAT[m][1] * n, 0);
  const price = raw < 18 ? 100 : raw < 32 ? 200 : raw < 60 ? 500 : raw < 130 ? 700 : Math.max(1000, Math.round(raw * 8 / 500) * 500);
  return { list: list.map(([m, n]) => ({ id: m, name: MAT[m][0], n })), price };
}
function openSheet(id) {
  const d = FURN[id], rc = recipeOf(id);
  $('#shIcon').src = iconCache[id] || ''; if (!iconCache[id]) { icon(id); $('#shIcon').src = iconCache[id]; }
  $('#shName').textContent = d.name; $('#shPlace').textContent = PLACE_NAME[d.place] + (d.place === 'top' || d.place === 'window' ? '' : '・' + d.size.join('×') + ' マス');
  $('#shRecipe').innerHTML = rc.list.map((m) => `<span>${m.name} ×${m.n}</span>`).join('');
  $('#shBuy').hidden = true; $('#shMake').textContent = '置く'; // 持っている物を置く（買う・作るはガチャに一本化）
  $('#sheet').dataset.id = id; $('#sheet').classList.add('on');
}
$('#shMake').onclick = () => { $('#sheet').classList.remove('on'); placeOne($('#sheet').dataset.id, '置いた'); };
$('#shClose').onclick = () => $('#sheet').classList.remove('on');

// ---------- 置いた家具を動かす（家具を押して選ぶ → 矢印・回す・しまう） ----------
let sel = null;
const selBox = new THREE.Box3Helper(new THREE.Box3(), 0xffc400); selBox.visible = false; scene.add(selBox);
function showSel() {
  if (!sel || !S.recs.includes(sel)) { sel = null; selBox.visible = false; $('#movebar').classList.remove('on'); renderer.domElement.style.touchAction = ''; $('#info').textContent = baseInfo; return; }
  selBox.box.copy(sel.box).expandByScalar(0.02); selBox.visible = true; $('#movebar').classList.add('on'); renderer.domElement.style.touchAction = 'none'; // 選んでいる間はスマホでもドラッグで動かせる
  $('#info').textContent = FURN[sel.id].name + 'を動かす';
}
function pickAt(ev) {
  const rc = renderer.domElement.getBoundingClientRect(), p = new THREE.Vector2(((ev.clientX - rc.left) / rc.width) * 2 - 1, -((ev.clientY - rc.top) / rc.height) * 2 + 1);
  ray.setFromCamera(p, cam);
  // 指の下の家具を手前から順に。同じ所をもう一度押すと、下（奥）の家具に切りかわる
  const list = [];
  for (const h of ray.intersectObjects(itemsG.children, true)) {
    let o = h.object; while (o && o.parent !== itemsG) o = o.parent;
    const r = S.recs.find((x) => x.obj === o && x.kind !== 'fixed');
    if (r && !list.includes(r)) list.push(r);
  }
  // 光線が下の家具に当たらなくても、のっている台・ラグを次の候補に入れる
  for (let k = 0; k < list.length; k++) {
    const r = list[k], under = r.parent && r.kind === 'top' ? r.parent : r.kind === 'loose' ? r.on : r.kind === 'floor' && r.lift > 0 ? rugOf(r) : null;
    if (under && !list.includes(under)) list.splice(k + 1, 0, under);
  }
  const same = lastTap && Math.hypot(ev.clientX - lastTap[0], ev.clientY - lastTap[1]) < 14;
  const at = same && sel ? list.indexOf(sel) : -1;
  sel = list.length ? list[(at + 1) % list.length] : null;
  lastTap = [ev.clientX, ev.clientY];
  showSel(); render();
  if (sel && list.length > 1 && at < 0) toast('もう一度押すと下の家具');
}
let lastTap = null;
let downAt = null;
const kidsOf = (r) => S.recs.filter((x) => x.parent === r);
// 動かす刻み（1 マス・半マス・1/4 マス）。床の家具・ラグは中心を刻みにそろえ、箱どうしで重なりを調べる
const STEPS = [[1, '1マス'], [0.5, '½マス'], [0.25, '¼マス']];
let stepK = 1;
const stepLen = () => STEPS[stepK][0];
const rectOf = (r) => ({ x0: r.cx - r.fw / 2, x1: r.cx + r.fw / 2, z0: r.cz - r.fd / 2, z1: r.cz + r.fd / 2 });
const rIn = (a, b) => a.x0 >= b.x0 - 1e-6 && a.x1 <= b.x1 + 1e-6 && a.z0 >= b.z0 - 1e-6 && a.z1 <= b.z1 + 1e-6;
const rHit = (a, b) => a.x0 < b.x1 - 1e-6 && a.x1 > b.x0 + 1e-6 && a.z0 < b.z1 - 1e-6 && a.z1 > b.z0 + 1e-6;
const rOut = (q) => q.x0 < -W / 2 - 1e-6 || q.z0 < -D / 2 - 1e-6 || q.x1 > W / 2 + 1e-6 || q.z1 > D / 2 + 1e-6;
// q にかかるマス（少しでも）／q がまるごとおおうマス
function cellsTouch(q) { const a = []; for (let i = Math.floor(q.x0 + W / 2 + 1e-6); i < Math.ceil(q.x1 + W / 2 - 1e-6); i++) for (let j = Math.floor(q.z0 + D / 2 + 1e-6); j < Math.ceil(q.z1 + D / 2 - 1e-6); j++) if (i >= 0 && j >= 0 && i < W && j < D) a.push([i, j]); return a; }
function cellsFull(q) { const a = []; for (let i = Math.ceil(q.x0 + W / 2 - 1e-6); i < Math.floor(q.x1 + W / 2 + 1e-6); i++) for (let j = Math.ceil(q.z0 + D / 2 - 1e-6); j < Math.floor(q.z1 + D / 2 + 1e-6); j++) if (i >= 0 && j >= 0 && i < W && j < D) a.push([i, j]); return a; }
// 家具がのっているラグ（家具の床の広さがラグの中にまるごと入っている時だけ）
const rugOf = (f) => (f && f.lift > 0 ? S.recs.find((x) => x.kind === 'rug' && rIn(rectOf(f), rectOf(x))) || null : null);
const q4 = (v) => Math.round(v * 4) / 4;
// 今の位置（動かす前の基準）
function curTarget(r) {
  if (r.kind === 'top' || r.kind === 'loose') { const c = r.box.getCenter(new THREE.Vector3()); return { x: c.x, z: c.z, yaw: yawOf(r.obj) }; }
  if (r.kind === 'wall') { const c = r.box.getCenter(new THREE.Vector3()); return { s: r.w === 'B' ? c.x : c.z, cy: c.y }; }
  return { x: r.cx, z: r.cz, yaw: r.kind === 'rug' ? r.obj.rotation.y : r.yaw, fw: r.fw, fd: r.fd };
}
function moveFloorTo(r, t, kids) {
  const q = { x0: t.x - t.fw / 2, x1: t.x + t.fw / 2, z0: t.z - t.fd / 2, z1: t.z + t.fd / 2 };
  if (rOut(q)) return '部屋の外には動かせない';
  const cells = cellsTouch(q);
  if (cells.some(([i, j]) => S.occ[i][j] === 'door')) return '扉の前はあけておく';
  const rug = S.recs.find((x) => x.kind === 'rug' && rIn(q, rectOf(x))), lift = rug ? rug.box.max.y : 0;
  const b = r.wall ? snapWall(r.obj, r.wall, r.wall === 'B' ? t.x : t.z, { gap: BB, minY: lift }) : snapFloor(r.obj, t.yaw, t.x, t.z, lift);
  if (!inFloor(b) || S.recs.some((x) => x !== r && !kids.includes(x) && overlap(b, x.box))) return 'そこには動かせない';
  for (const [i, j] of r.cells) if (S.occ[i][j] === r) S.occ[i][j] = null;
  for (const [i, j] of cells) if (!S.occ[i][j]) S.occ[i][j] = r;
  Object.assign(r, { cells, box: b, yaw: t.yaw, lift, cx: t.x, cz: t.z, fw: t.fw, fd: t.fd });
  return '';
}
// ラグ：上の家具はその場に残り、ラグがその下をすべる（家具はラグの高さぶん上がる／下がる）
function moveRugTo(r, t, quiet) {
  const q = { x0: t.x - t.fw / 2, x1: t.x + t.fw / 2, z0: t.z - t.fd / 2, z1: t.z + t.fd / 2 }, old = rectOf(r);
  if (rOut(q)) return '部屋の外には動かせない';
  if (S.recs.some((x) => x !== r && x.kind === 'rug' && rHit(q, rectOf(x)))) return 'そこには動かせない';
  const riders = S.recs.filter((f) => f.kind === 'floor' && (rHit(rectOf(f), old) || rHit(rectOf(f), q)));
  if (riders.some((f) => rHit(rectOf(f), q) && !rIn(rectOf(f), q))) return '家具に半分かかる所には動かせない';
  const b = snapFloor(r.obj, t.yaw, t.x, t.z, 0);
  const loose = S.recs.filter((x) => x.kind === 'loose' && (x.on === r || xzHit(x.box, b)));
  const skip = new Set([r, ...riders, ...loose]);
  if (!inFloor(b) || S.recs.some((x) => !skip.has(x) && overlap(b, x.box))) return 'そこには動かせない';
  // 家具の新しい高さで、ほかの物にぶつからないか先に見る
  const top = b.max.y, moved = [], yOf = (f) => (rIn(rectOf(f), q) ? top : 0);
  for (const f of riders) { const dy = yOf(f) - f.lift; for (const x of [f, ...kidsOf(f)]) { const bb = x.box.clone(); bb.min.y += dy; bb.max.y += dy; moved.push([x, bb]); } }
  const fam = new Set([r, ...moved.map(([x]) => x), ...loose]);
  if (moved.some(([x, bb]) => !inRoom(bb) || S.recs.some((o) => !fam.has(o) && overlap(bb, o.box)))) return '上の家具がぶつかる';
  for (const [i, j] of r.cells) if (S.rugAt[i][j] === r) S.rugAt[i][j] = null;
  const cells = cellsFull(q); for (const [i, j] of cells) S.rugAt[i][j] = r;
  Object.assign(r, { cells, box: b, cx: t.x, cz: t.z, fw: t.fw, fd: t.fd });
  for (const f of riders) liftRec(f, yOf(f));
  let lost = 0; for (const l of loose) lost += resettle(l);
  if (lost && !quiet) toast('置けない物をしまった');
  return '';
}
// t の位置へ動かす。だめなら元にもどして false（quiet＝ドラッグ中は知らせを出さない）
function moveTo(r, t, quiet = false) {
  if (!r) return false;
  if (r.kind === 'window') { if (!quiet) toast('窓の飾りは動かせない'); return false; }
  const kids = kidsOf(r);
  const keep = { pos: r.obj.position.clone(), rot: r.obj.rotation.clone(), box: r.box.clone(), kids: kids.map((k) => [k.obj.position.clone(), k.obj.rotation.clone(), k.box.clone()]) };
  const revert = (msg) => { r.obj.position.copy(keep.pos); r.obj.rotation.copy(keep.rot); r.box = keep.box; kids.forEach((k, i) => { k.obj.position.copy(keep.kids[i][0]); k.obj.rotation.copy(keep.kids[i][1]); k.box = keep.kids[i][2]; }); if (msg && !quiet) toast(msg); render(); return false; };
  if (r.kind === 'top' || r.kind === 'loose') {
    // 小物：今より高い台には上がらない（机のはしから出れば床へ落ちる）
    const c = landAt(r, t.x, t.z, t.yaw, r.box.min.y + 0.01, true);
    if (!c) return revert('そこには動かせない');
    const fell = c.y < r.box.min.y - 0.01;
    applyLand(r, c); showSel(); render(); if (fell && !quiet) toast('落ちた'); return true;
  }
  if (r.kind === 'wall') {
    const b = snapWall(r.obj, r.w, t.s, { gap: 0, cy: t.cy });
    if (!inRoom(b) || b.min.y < 0.25 || (r.w === 'L' && b.min.z < -D / 2 + 0.005) || S.recs.some((x) => x !== r && overlap(b, x.box))) return revert('そこには動かせない');
    r.box = b; showSel(); render(); return true;
  }
  t = { ...t, x: q4(t.x), z: q4(t.z) };
  const err = r.kind === 'rug' ? moveRugTo(r, t, quiet) : moveFloorTo(r, t, kids);
  if (err) return revert(err);
  if (r.kind === 'floor') {
    // 上の物はついて来ず、その場で真下へ落ちる（台の新しい天板・ほかの台・床・ラグ）
    let lost = 0; for (const k of kids) { k.parent = null; lost += dropRec(k, k.box.min.y); }
    const fell = kids.filter((k) => S.recs.includes(k) && k.parent !== r).length;
    if (!quiet) { if (lost) toast('置けない物をしまった'); else if (fell) toast('上の物が落ちた'); }
  }
  showSel(); render(); return true;
}
// 矢印・回す（1 回押すと今の刻みだけ動く）
function moveSel(dx, dz, rot = false) {
  const r = sel; if (!r) return;
  const t = curTarget(r), st = stepLen();
  if (r.kind === 'window') return toast('窓の飾りは動かせない');
  if (r.kind === 'wall') { if (rot) return toast('壁の物は回せない'); t.s += dx * st; t.cy -= dz * st * 0.6; }
  else if (r.kind === 'top' || r.kind === 'loose') { t.x += dx * st; t.z += dz * st; if (rot) t.yaw += Math.PI / 2; }
  else if (r.kind === 'floor' && r.wall) { if (rot) return toast('壁ぎわの家具は回せない'); if (r.wall === 'B') t.x += dx * st; else t.z += (dz || dx) * st; }
  else { t.x += dx * st; t.z += dz * st; if (rot) { t.yaw = (t.yaw + Math.PI / 2) % (Math.PI * 2); [t.fw, t.fd] = [t.fd, t.fw]; } }
  moveTo(r, t);
}
// ドラッグで動かす（PC はどの家具でも、スマホは選んでいる家具を）。刻みにそろえて、置ける所だけついて来る
let drag = null;
const dragPlane = new THREE.Plane(), dragHit = new THREE.Vector3();
function rayAt(ev) { const rc = renderer.domElement.getBoundingClientRect(); ray.setFromCamera(new THREE.Vector2(((ev.clientX - rc.left) / rc.width) * 2 - 1, -((ev.clientY - rc.top) / rc.height) * 2 + 1), cam); }
function grabAt(ev) {
  rayAt(ev); let first = null;
  for (const h of ray.intersectObjects(itemsG.children, true)) {
    let o = h.object; while (o && o.parent !== itemsG) o = o.parent;
    const r = S.recs.find((x) => x.obj === o && x.kind !== 'fixed' && x.kind !== 'window');
    if (!r) continue; if (r === sel) return [r, h.point]; if (!first) first = [r, h.point];
  }
  return first;
}
renderer.domElement.addEventListener('pointerdown', (e) => {
  downAt = [e.clientX, e.clientY]; drag = null;
  const g = e.pointerType === 'mouse' || sel ? grabAt(e) : null;
  if (!g || (e.pointerType !== 'mouse' && g[0] !== sel)) return;
  const [r, p] = g;
  if (r.kind === 'wall') dragPlane.setFromNormalAndCoplanarPoint(r.w === 'B' ? new THREE.Vector3(0, 0, 1) : new THREE.Vector3(1, 0, 0), p);
  else dragPlane.setFromNormalAndCoplanarPoint(new THREE.Vector3(0, 1, 0), p);
  drag = { r, start: curTarget(r), p0: p.clone(), moved: false, last: '' };
  try { renderer.domElement.setPointerCapture(e.pointerId); } catch (er) { /* なくてもよい */ }
});
renderer.domElement.addEventListener('pointermove', (e) => {
  if (!drag || !downAt) return;
  if (!drag.moved && Math.hypot(e.clientX - downAt[0], e.clientY - downAt[1]) < 8) return;
  if (!drag.moved) { drag.moved = true; if (sel !== drag.r) { sel = drag.r; showSel(); } }
  rayAt(e); if (!ray.ray.intersectPlane(dragPlane, dragHit)) return;
  const d = dragHit.clone().sub(drag.p0), st = stepLen(), sn = (v, k = st) => Math.round(v / k) * k, r = drag.r, t = { ...drag.start };
  if (r.kind === 'wall') { t.s += sn(r.w === 'B' ? d.x : d.z); t.cy += sn(d.y, st * 0.6); }
  else if (r.kind === 'floor' && r.wall) { if (r.wall === 'B') t.x += sn(d.x); else t.z += sn(d.z); }
  else { t.x += sn(d.x); t.z += sn(d.z); }
  const key = JSON.stringify(t); if (key === drag.last) return; drag.last = key;
  moveTo(r, t, true);
});
renderer.domElement.addEventListener('pointerup', (e) => {
  const moved = drag && drag.moved; drag = null;
  if (!moved && downAt && Math.hypot(e.clientX - downAt[0], e.clientY - downAt[1]) < 8) pickAt(e);
  downAt = null;
});
renderer.domElement.addEventListener('pointercancel', () => { drag = null; downAt = null; });
// PC：矢印キーで動かす・R で回す・Esc でやめる
addEventListener('keydown', (e) => {
  if (!sel || $('#sheet').classList.contains('on') || /INPUT|TEXTAREA|SELECT/.test((document.activeElement || {}).tagName || '')) return;
  const k = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
  if (k) { e.preventDefault(); moveSel(k[0], k[1]); }
  else if (e.key === 'r' || e.key === 'R') { e.preventDefault(); moveSel(0, 0, true); }
  else if (e.key === 'Escape') { sel = null; showSel(); render(); }
});
$('#mvL').onclick = () => moveSel(-1, 0); $('#mvR').onclick = () => moveSel(1, 0);
$('#mvU').onclick = () => moveSel(0, -1); $('#mvD').onclick = () => moveSel(0, 1);
$('#mvRot').onclick = () => moveSel(0, 0, true);
$('#mvStep').onclick = () => { stepK = (stepK + 1) % STEPS.length; $('#mvStep').textContent = STEPS[stepK][1]; };
$('#mvStep').textContent = STEPS[stepK][1];
$('#mvPut').onclick = () => { if (sel) { const nm = FURN[sel.id].name, had = kidsOf(sel).length, lost = removeRec(sel, true); S.user = S.user.filter((x) => S.recs.includes(x)); toast(nm + 'をしまった' + (lost ? '・置けない物も' : had ? '・上の物は落ちた' : '')); sel = null; showSel(); refresh(); } };
$('#mvX').onclick = () => { sel = null; showSel(); render(); };
// 絵（模型をななめ上から）
const iconCache = {};
const ic = { r: new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true }), s: new THREE.Scene(), c: new THREE.PerspectiveCamera(24, 1, 0.05, 50) };
ic.s.add(new THREE.HemisphereLight(0xffffff, 0x8a7a6a, 1.25)); { const l = new THREE.DirectionalLight(0xffffff, 1.6); l.position.set(-3, 5, 4); ic.s.add(l); }
ic.r.setSize(112, 112, false); ic.r.setPixelRatio(1);
function icon(id) {
  const d = FURN[id], m = makeFurniture(id, 'icon', d.tags.includes('any') ? BASE_PAL : (THEMES[d.tags[0]] && THEMES[d.tags[0]].pal) || BASE_PAL, { ww: 0.9 });
  ic.s.add(m); m.updateMatrixWorld(true);
  const b = new THREE.Box3().setFromObject(m), c = b.getCenter(new THREE.Vector3()), r = b.getSize(new THREE.Vector3()).length() / 2;
  const dir = (d.place === 'wall' || d.place === 'window') ? new THREE.Vector3(0.35, 0.2, 1).normalize() : new THREE.Vector3(0.9, 0.85, 1.1).normalize();
  ic.c.position.copy(c).addScaledVector(dir, r / Math.sin(12 * Math.PI / 180) * 0.98); ic.c.lookAt(c);
  ic.r.render(ic.s, ic.c);
  iconCache[id] = ic.r.domElement.toDataURL('image/png');
  ic.s.remove(m);
}
window.__iconsAll = () => { for (const id of FURN_IDS) if (!iconCache[id]) icon(id); for (const im of document.querySelectorAll('img[data-icon]')) im.src = iconCache[im.dataset.icon]; window.__iconsDone = true; return FURN_IDS.length; };
function iconsLater() {
  const ids = FURN_IDS.filter((id) => !iconCache[id]).slice(0, 8);
  for (const id of ids) { icon(id); const im = document.querySelector(`img[data-icon="${id}"]`); if (im) im.src = iconCache[id]; }
  if (ids.length) requestAnimationFrame(iconsLater); else window.__iconsDone = true;
}

// ---------- 確かめ ----------
// めり込み（箱の重なり）・はみ出し・浮き（床/ラグ/天板との高さ）・すき間（壁ぎわ・壁の物）・扉の前
function check() {
  const out = [], recs = S.recs;
  for (const r of recs) r.box = boxOf(r.obj);
  for (let a = 0; a < recs.length; a++) for (let b = a + 1; b < recs.length; b++) {
    const A = recs[a], Bq = recs[b];
    if (A.parent === Bq || Bq.parent === A) continue;
    if (overlap(A.box, Bq.box)) out.push(`重なり ${A.id} × ${Bq.id}`);
  }
  for (const r of recs) {
    if (r.kind === 'fixed') continue;
    const b = r.box, nm = r.id;
    if (r.kind === 'floor' || r.kind === 'rug') {
      if (!inFloor(b)) out.push(`はみ出し ${nm}`);
      const want = r.kind === 'rug' ? 0 : r.lift;
      if (Math.abs(b.min.y - want) > 0.002) out.push(`浮き ${nm} ${b.min.y.toFixed(3)}`);
      if (r.kind === 'floor' && r.lift > 0) { const rug = rugOf(r); if (!rug || Math.abs(rug.box.max.y - b.min.y) > 0.002) out.push(`ラグの上で浮き ${nm}`); }
      if (r.wall === 'B' && Math.abs(b.min.z - (-D / 2 + BB)) > 0.002) out.push(`壁とすき間 ${nm}`);
      if (r.wall === 'L' && Math.abs(b.min.x - (-W / 2 + BB)) > 0.002) out.push(`壁とすき間 ${nm}`);
      if (r.wall === 'B' && Math.abs(r.obj.rotation.y) > 1e-3) out.push(`壁に背を向けていない ${nm}`);
      if (r.wall === 'L' && Math.abs(r.obj.rotation.y - Math.PI / 2) > 1e-3) out.push(`壁に背を向けていない ${nm}`);
      if (r.kind === 'floor') for (const [i, j] of r.cells) { const dc = S.door; const front = dc.w === 'B' ? (i === dc.c && j < 2) : (j === dc.c && i < 2); if (front) out.push(`扉の前 ${nm}`); }
    }
    if (r.kind === 'top') {
      const y = surfaceUnder(r.parent.obj, b);
      if (y == null) out.push(`でこぼこの上 ${nm}`); else if (Math.abs(b.min.y - y) > 0.002) out.push(`天板から浮き/めり込み ${nm} ${(b.min.y - y).toFixed(3)}`);
      if (!recs.includes(r.parent)) out.push(`台がない ${nm}`);
    }
    if (r.kind === 'loose') {
      const want = r.on ? r.on.box.max.y : 0;
      if (Math.abs(b.min.y - want) > 0.002) out.push(`床の小物が浮き/めり込み ${nm} ${(b.min.y - want).toFixed(3)}`);
      if (r.on && (!recs.includes(r.on) || !xzIn(b, r.on.box))) out.push(`ラグからはみ出し ${nm}`);
      if (!r.on && recs.some((x) => x.kind === 'rug' && xzHit(b, x.box))) out.push(`ラグに半分かかる ${nm}`);
      if (!inFloor(b)) out.push(`はみ出し ${nm}`);
    }
    if (r.kind === 'wall' || r.kind === 'window') {
      if (!inRoom(b)) out.push(`はみ出し ${nm}`);
      const gap = r.w === 'L' || (r.kind === 'window' && S.win.w === 'L') ? b.min.x + W / 2 : b.min.z + D / 2;
      if (Math.abs(gap - (r.kind === 'window' ? WIN_GAP : 0)) > 0.002) out.push(`壁とすき間 ${nm} ${gap.toFixed(3)}`);
    }
  }
  return out;
}
window.__check = check;
window.__stress = (n = 20) => {
  const all = [], counts = [];
  const keep = S.theme;
  for (let k = 0; k < n; k++) { S.theme = themeKeys[k % themeKeys.length]; roll(); const p = check(); counts.push(S.recs.length); if (p.length) all.push({ k, theme: S.theme, seed: S.seed, p }); }
  S.theme = keep;
  return { bad: all, min: Math.min(...counts), max: Math.max(...counts) };
};
window.__S = S;
// 確かめの撮影：大きめに描いて jpg にする（画面の大きさは元にもどす）
window.__shot = (w = 1280, h = 860) => {
  const Wd = view.clientWidth, Hd = view.clientHeight;
  renderer.setPixelRatio(1); renderer.setSize(w, h, false); cam.aspect = w / h; cam.updateProjectionMatrix();
  Object.defineProperty(view, 'clientWidth', { value: w, configurable: true }); Object.defineProperty(view, 'clientHeight', { value: h, configurable: true });
  fit(); render(); const url = renderer.domElement.toDataURL('image/jpeg', 0.9);
  delete view.clientWidth; delete view.clientHeight; renderer.setPixelRatio(Math.min(devicePixelRatio, 2)); fit(); render();
  return url;
};
window.__save = async (name, url, dir = '') => { const b = await (await fetch(url)).blob(); return (await fetch(`/__save?name=${encodeURIComponent(name)}&dir=${dir}`, { method: 'POST', body: b })).text(); };
window.__setTheme = (t) => { S.theme = t; for (const x of $('#themes').children) x.classList.toggle('on', x.dataset.t === t); };
window.__roll = roll;
// 動画（video/room_reel.js）から使う
window.__room = { S, scene, cam, renderer, sun, roll, fit, render, buildShell, check, icon, iconCache, DIR, W, D, H, WALLS, FLOORS, THEMES, FURN, FURN_IDS, boxOf, overlap, view, placeOne, recipeOf, select: (r) => { sel = r; showSel(); }, moveSel, selBox };
window.__lineCheck = () => [...document.querySelectorAll('button, .nm, .sz, h1, .hint, #count, .pick span, .pick b')].filter((e) => e.offsetParent && e.scrollWidth > e.clientWidth + 1).map((e) => e.textContent);
window.__overflowX = () => [...document.querySelectorAll('.page *')].filter((e) => e.offsetParent && e.getBoundingClientRect().right > innerWidth + 0.5).map((e) => e.className || e.tagName).slice(0, 5);

const layoutKey = 'town.interior.' + release.scope;
const saveLayout = () => {
  const records = S.recs.filter(r => r.kind !== 'fixed');
  try {
    localStorage.setItem(layoutKey, JSON.stringify({theme:S.theme, seed:S.seed, wall:S.wall, floor:S.floor,
      records: records.map(r => ({ id:r.id, kind:r.kind, pos:r.obj.position.toArray(),
        rot:r.obj.quaternion.toArray(), cells:r.cells, cx:r.cx, cz:r.cz, yaw:r.yaw, lift:r.lift,
        spot:r.spot, parent:records.indexOf(r.parent), on:records.indexOf(r.on) })) }));
  } catch {}
};
function loadLayout() {
  let data;
  try { data = JSON.parse(localStorage.getItem(layoutKey) || 'null'); } catch {}
  if (!data || !Object.hasOwn(THEMES, data.theme) || !Array.isArray(data.records)
    || !WALLS[data.wall] || !FLOORS[data.floor]) return false;
  S.theme = data.theme; S.seed = data.seed; S.wall = data.wall; S.floor = data.floor;
  const random = rng('room' + S.seed);
  pal = S.theme === 'mix' ? Object.values(THEMES).filter(t => t.pal)[Math.floor(random() * 7)].pal : THEMES[S.theme].pal;
  buildShell(); clearItems(); placeFixed(random);
  const own = ownGet();
  const records = data.records.slice(0, MAX_ITEMS).map(v => {
    if (!Object.hasOwn(FURN, v.id) || !own[v.id] || !Array.isArray(v.pos) || !Array.isArray(v.rot)) return null;
    const obj = makeFurniture(v.id, pal, random);
    obj.position.fromArray(v.pos); obj.quaternion.fromArray(v.rot);
    const r = addRec({ ...v, obj, box: boxOf(obj), parent: null, on: null });
    for (const [i, j] of r.cells || []) if (S.occ[i]?.length && j >= 0 && j < D) {
      if (r.kind === 'rug') S.rugAt[i][j] = r; else S.occ[i][j] = r;
    }
    return r;
  });
  records.forEach((r, i) => { if (r) {
    r.parent = records[data.records[i].parent] || null;
    r.on = records[data.records[i].on] || null;
  }});
  for (const btn of $('#themes').children) btn.classList.toggle('on', btn.dataset.t === S.theme);
  refresh(); return true;
}
drawGrid();
if (!loadLayout()) roll();
requestAnimationFrame(iconsLater);
const hint = document.createElement('p');
hint.textContent = '部屋の並べ方はこの端末に保存されます。';
hint.style.cssText = 'font-size:12px;color:var(--sub)';
$('#view').after(hint);
for (const event of ['click', 'pointerup', 'change']) {
  addEventListener(event, () => setTimeout(saveLayout, 40), true);
}
addEventListener('pagehide', saveLayout);

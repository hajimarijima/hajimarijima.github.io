// トップの島（index.html の 3D）の釣り場：見た目だけ（押すと施設カード。釣りは「遊ぶ」の釣りタブ）。
//   村のまん中からいちばん近い、砂浜で平らな岸をさがして、海へ木の桟橋を出す。釣りざお 2 本・バケツ・道具箱・「釣り場」の札。
//   桟橋の陸の上は地面（0）に、海の上は杭を海の底まで下ろす（浮き・めり込みなし）。まわりの木・岩・草花は描かない。
import * as THREE from 'three';
import { makeTerrain, BLOCK } from './terrain_gen.js';
import { shoreDist } from './island.js';

const LAND = 4.5, SEA = 15, HW = 1.7;            // 桟橋：陸の上の長さ・海の上の長さ・はばの半分（トップの単位。村人の背 3.8）
const DECK0 = 0.42, DECK1 = 0.6;                   // 板の下と上の高さ
const WATER_Y = -0.3;                              // js/terrain.js の水面
const cellTop = (c) => (c.h >= 0 ? c.h * BLOCK : c.h * 1.1); // js/terrain.js の topY と同じ

// 岸の場所をさがす：from（村のまん中）から向き a へ進んで海に出る所。陸の側は砂か草で高さ 0、海の側は水
export function pickFishSpot(world, from, avoid) {
  const isl = (world.islands || []).find((i) => i.id === 'main');
  if (!isl || !from) return null;
  const gen = makeTerrain({ islands: world.islands, seaZ: world.seaZ, zone: { x0: -112, x1: 112, z0: -112, z1: (world.seaZ || 34) + 2 } });
  const cellAt = (x, z) => gen.cell(Math.floor(x / BLOCK), Math.floor(z / BLOCK));
  let best = null;
  for (let k = 0; k < 72; k++) {
    const a = (k / 72) * Math.PI * 2, ux = Math.cos(a), uz = Math.sin(a);
    let t = 0; while (t < 2000 && shoreDist(isl, from.x + ux * t, from.z + uz * t) > 0) t += 1;
    if (t >= 2000) continue;
    // 岸の線（地形のマスの水の始まり）
    let q = t - 12; while (q < t + 12 && cellAt(from.x + ux * q, from.z + uz * q).kind !== 'water') q += 0.25;
    const sx = from.x + ux * q, sz = from.z + uz * q, px = -uz, pz = ux;
    let ok = true;
    for (let d = -LAND - 4; ok && d <= SEA + 2; d += 0.5) for (let l = -HW - 1.5; ok && l <= HW + 1.5; l += 0.5) {
      const c = cellAt(sx + ux * d + px * l, sz + uz * d + pz * l);
      if (d < -0.6 && (c.kind === 'water' || c.h !== 0)) ok = false;     // 陸：平らな浜か草地
      if (d > 1.2 && c.kind !== 'water') ok = false;                      // 海：水（岩の柱・小島なし）
    }
    if (!ok) continue;
    if (avoid && avoid(sx - ux * (LAND + 6), sz - uz * (LAND + 6))) continue;
    const score = q - Math.cos(a) * 25; // 近い所。同じくらいなら東（村の東の通りの先）
    if (!best || score < best.score) best = { score, x: sx, z: sz, ux, uz, ang: a, cellAt };
  }
  return best;
}

const M = {};
const mat = (c) => M[c] || (M[c] = new THREE.MeshLambertMaterial({ color: c }));
function bx(par, w, h, d, c, x, y0, z) { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), typeof c === 'number' ? mat(c) : c); m.position.set(x, y0 + h / 2, z); m.castShadow = m.receiveShadow = true; par.add(m); return m; }
function cyl(par, r0, r1, h, c, x, y0, z, n = 10) { const m = new THREE.Mesh(new THREE.CylinderGeometry(r0, r1, h, n), mat(c)); m.position.set(x, y0 + h / 2, z); m.castShadow = m.receiveShadow = true; par.add(m); return m; }
function signTex(text) {
  const cv = document.createElement('canvas'); cv.width = 256; cv.height = 96;
  const g = cv.getContext('2d');
  g.fillStyle = '#f6e7c4'; g.fillRect(0, 0, 256, 96); g.strokeStyle = '#7a5230'; g.lineWidth = 10; g.strokeRect(5, 5, 246, 86);
  g.fillStyle = '#2f6fa8'; g.font = '900 54px "BIZ UDPGothic","Yu Gothic",sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(text, 128, 52);
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; return t;
}

// 桟橋と道具。ローカル：+z が海へ、x が横。z=0 が岸の線。ground(z, x) はその所の地面（海の底）の高さ
function buildPier(ground) {
  const g = new THREE.Group();
  const WOOD = 0x9a6a3c, DARK = 0x6e4826, POST = 0x5a3c22, ROPE = 0xd8c08a;
  // 板（すき間を少しあけて並べる）と下の桁
  for (let z = -LAND; z < SEA - 0.01; z += 0.6) { const c = (Math.round(z / 0.6) % 3 === 0) ? 0xa47442 : WOOD; bx(g, HW * 2, DECK1 - DECK0 - 0.06, 0.54, c, 0, DECK0 + 0.06, z + 0.3); }
  for (const x of [-HW + 0.25, HW - 0.25]) bx(g, 0.24, 0.12, LAND + SEA, DARK, x, DECK0 - 0.06, (SEA - LAND) / 2);
  // 柱：陸は地面の上の台、海は海の底まで（水から出ている所が見える）
  for (let z = -LAND + 0.5; z <= SEA - 0.3; z += 2.5) for (const x of [-HW + 0.25, HW - 0.25]) {
    const y0 = Math.min(0, ground(z, x));
    if (z < 0) bx(g, 0.5, DECK0 - 0.06 - y0, 0.5, 0x8d8a82, x, y0, z); // 石の台
    else { cyl(g, 0.17, 0.2, DECK1 + 0.5 - y0, POST, x, y0, z, 8); cyl(g, 0.205, 0.205, 0.14, ROPE, x, WATER_Y + 0.12, z, 8); }
  }
  // 陸の端の段（地面から板へ）
  bx(g, HW * 2 - 0.2, 0.2, 0.7, 0x8d8a82, 0, 0, -LAND - 0.35);
  // 海の上の手すり（左右）。先の 3 m はあけて釣りざおを出す
  for (const x of [-HW + 0.1, HW - 0.1]) {
    for (let z = 0.6; z <= SEA - 3.2; z += 2.5) bx(g, 0.14, 0.9, 0.14, DARK, x, DECK1, z);
    bx(g, 0.12, 0.1, SEA - 3.8 + 0.14, WOOD, x, DECK1 + 0.82, 0.6 + (SEA - 3.8) / 2);
  }
  // 先の端の低い縁
  bx(g, HW * 2, 0.16, 0.2, DARK, 0, DECK1, SEA - 0.1);
  // 釣りざお 2 本：さお立て（板に立てた短い筒）から海へ。糸の先にうき（水面）
  const rod = (x, side) => {
    const z0 = SEA - 0.55;
    cyl(g, 0.09, 0.09, 0.38, 0x4a4a52, x, DECK1, z0, 8);
    const L = 3.4, el = 0.62, yaw = side * 0.25;
    const dir = new THREE.Vector3(Math.sin(yaw) * Math.cos(el), Math.sin(el), Math.cos(yaw) * Math.cos(el));
    const base = new THREE.Vector3(x, DECK1 + 0.2, z0), tip = base.clone().addScaledVector(dir, L);
    const r = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.05, L, 6), mat(0x3a2a1a)); r.position.copy(base).addScaledVector(dir, L / 2); r.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir); r.castShadow = true; g.add(r);
    const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.065, 0.5, 8), mat(0xc0392b)); grip.position.copy(base).addScaledVector(dir, 0.3); grip.quaternion.copy(r.quaternion); g.add(grip);
    const bob = new THREE.Vector3(tip.x + Math.sin(yaw) * 1.4, WATER_Y + 0.06, tip.z + Math.cos(yaw) * 1.4);
    const ln = new THREE.Line(new THREE.BufferGeometry().setFromPoints([tip, bob]), new THREE.LineBasicMaterial({ color: 0xf4f4f4 })); g.add(ln);
    const b = new THREE.Mesh(new THREE.SphereGeometry(0.13, 10, 8), mat(0xff4a3a)); b.position.copy(bob); g.add(b);
    const b2 = new THREE.Mesh(new THREE.SphereGeometry(0.135, 10, 8, 0, Math.PI * 2, 0, Math.PI / 2), mat(0xffffff)); b2.position.copy(bob); g.add(b2);
  };
  rod(-HW + 0.45, -1); rod(HW - 0.45, 1);
  // バケツ（魚が 2 ひき）と道具箱
  { const bxz = SEA - 2.2, bxx = -0.55;
    cyl(g, 0.34, 0.27, 0.5, 0x4f86c6, bxx, DECK1, bxz, 14); cyl(g, 0.3, 0.3, 0.02, 0x2d5f99, bxx, DECK1 + 0.4, bxz, 14);
    const h = new THREE.Mesh(new THREE.TorusGeometry(0.32, 0.018, 6, 16, Math.PI), mat(0x999999)); h.position.set(bxx, DECK1 + 0.5, bxz); g.add(h);
    for (const [dx, ry] of [[-0.08, 0.5], [0.1, -0.7]]) { const f = bx(g, 0.1, 0.1, 0.34, 0x9ab8c8, bxx + dx, DECK1 + 0.4, bxz); f.rotation.set(-0.9, ry, 0); }
  }
  { const tz = SEA - 2.0, tx = 0.75;
    bx(g, 0.7, 0.34, 0.42, 0x3f7f4a, tx, DECK1, tz); bx(g, 0.74, 0.08, 0.46, 0x2f6a3a, tx, DECK1 + 0.34, tz); bx(g, 0.24, 0.06, 0.08, 0xd8c08a, tx, DECK1 + 0.42, tz); }
  // 「釣り場」の札（陸の端の横。柱 2 本）
  { const sxp = HW + 1.25, szp = -LAND + 0.6;
    for (const dx of [-0.75, 0.75]) bx(g, 0.14, 2.0, 0.14, POST, sxp + dx, 0, szp);
    const face = new THREE.MeshLambertMaterial({ map: signTex('釣り場') });
    const s = bx(g, 1.9, 0.72, 0.1, [mat(0x7a5230), mat(0x7a5230), mat(0x7a5230), mat(0x7a5230), face, face], sxp, 1.25, szp); s.rotation.y = Math.PI * 0.12;
  }
  return g;
}

// トップに置く：{ group, box, model, keep（木を生やさない所）, solids, covered, at }
export function makeFishSpot(world, from, avoid) {
  const S = pickFishSpot(world, from, avoid);
  if (!S) return null;
  const ry = Math.atan2(S.ux, S.uz); // ローカル +z を海の向きへ
  const px = -S.uz, pz = S.ux;
  const toW = (z, x) => ({ x: S.x + S.ux * z + px * x, z: S.z + S.uz * z + pz * x });
  const ground = (z, x) => { const w = toW(z, x); return cellTop(S.cellAt(w.x, w.z)); };
  const group = buildPier(ground); group.position.set(S.x, 0, S.z); group.rotation.y = ry;
  group.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(group);
  // カード用の模型：桟橋に砂浜と水を足す（施設カードの下の草の台は出さない）
  const model = new THREE.Group(); model.userData.noBase = true;
  const pier = buildPier(ground); model.add(pier);
  const sand = new THREE.Mesh(new THREE.BoxGeometry(HW * 2 + 7, 0.6, LAND + 4), mat(0xe3d29a)); sand.position.set(0, -0.3, -(LAND + 4) / 2); sand.receiveShadow = true; model.add(sand);
  const bed = new THREE.Mesh(new THREE.BoxGeometry(HW * 2 + 7, 0.4, SEA + 7), mat(0xc2b48a)); bed.position.set(0, -1.1 - 0.2, (SEA + 7) / 2); bed.receiveShadow = true; model.add(bed);
  const water = new THREE.Mesh(new THREE.BoxGeometry(HW * 2 + 7, 0.8, SEA + 7), new THREE.MeshLambertMaterial({ color: 0x3f8fc8, transparent: true, opacity: 0.8 })); water.position.set(0, WATER_Y - 0.4, (SEA + 7) / 2); model.add(water);
  // 木を生やさない所・当たり（陸の上の部分）・草花を隠す所
  const keep = [], solids = [];
  for (let z = -LAND - 3; z <= SEA; z += 3) { const w = toW(z, 0); keep.push({ x: w.x, z: w.z, r: 4.5 }); }
  for (let z = -LAND; z <= 0; z += 1.5) for (const x of [-HW + 0.6, HW - 0.6]) { const w = toW(z, x); solids.push({ x: w.x, z: w.z, r: 0.9 }); }
  { const w = toW(-LAND + 0.6, HW + 1.25); solids.push({ x: w.x, z: w.z, r: 1.1 }); }
  const local = (x, z) => { const dx = x - S.x, dz = z - S.z; return { lz: dx * S.ux + dz * S.uz, lx: dx * px + dz * pz }; };
  const covered = (x, z, m = 0) => { const l = local(x, z); return l.lz > -LAND - 1 - m && l.lz < SEA + m && Math.abs(l.lx) < HW + 2.3 + m; };
  const nearTree = (o) => { const l = local(o.x, o.z); return l.lz > -LAND - 8 && l.lz < SEA + 2 && Math.abs(l.lx) < HW + 7; };
  return { group, box, model, keep, solids, covered, nearTree, at: toW(-LAND + 0.6, HW + 1.25), spot: S };
}

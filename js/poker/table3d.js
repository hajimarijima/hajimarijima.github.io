// テキサスポーカーのテーブル（3D）：緑のフェルト・木のふち・脚・いす・チップの山・ポット・場のカード 5 枚の置き場・ディーラーボタン。
//   村人は島の村人の見た目（js/character.js の makeCharacter・skinSrc）で、いすに腰かける（js/villager_acts.js の sitOn）。
//   ディーラーも島の村人。テーブルの奥に立ち、山札から 1 枚ずつ各席へカードをすべらせて配り、めくる。チップを集めて、勝った人へ押し出す。
//   決まり（だれが何を賭けたか）は知らない。js/poker/game.js が「この席へ配る」「チップを動かす」を順に呼ぶ。
//   めり込みなし：もも（いすの上 0.375〜0.625）はふちの下（0.72）を通り、腕はふちの上（0.88）に浮かせる。
import * as THREE from 'three';
import { makeCharacter, animate, chibiOf } from '../character.js';
import { sitOn, updateFace } from '../villager_acts.js';
import { skinSrc, skinSlim } from '../common.js';
import { rankOf, suitOf, rankLabel, SUIT_MARK } from './rules.js';

// ---------- 大きさ（村人の背が 2） ----------
export const HT = 0.82; // フェルトの高さ
const RIM_IN = [2.55, 1.55], RIM_OUT = [2.95, 1.95], RIM_Y0 = 0.72, RIM_TOP = 0.88; // 木のふち（だ円の内と外）
const SKIRT = [2.2, 1.15]; // 台の下のかこい（脚が当たらない内側）
const SEAT_R = [3.25, 2.25], SEAT_TOP = 0.375; // 村人の立つ所（だ円）といすの高さ
const CW = 0.44, CD = 0.62, CT = 0.01; // カードのはば・長さ・厚み
const CHIP_R = 0.075, CHIP_H = 0.022;
export const SLOT_ANG = { 3: [165, 237, 303], 4: [160, 232, 308, 20], 5: [150, 200, 240, 300, 345] }; // 相手の人数ごとの席の角度（度。90 が自分＝手前、270 がディーラー＝奥）
export const SLOT_ANG_P = { 3: [65, 140, 285], 4: [55, 130, 230, 305], 5: [50, 105, 150, 250, 310] }; // 縦長の画面（自分 0 度・ディーラー 180 度）。長い辺に並ぶ
const rad = (d) => (d * Math.PI) / 180;
const ell = (th, r, out = new THREE.Vector3(), y = HT) => out.set(r[0] * Math.cos(th), y, r[1] * Math.sin(th));
const tang = (th) => new THREE.Vector3(-SEAT_R[0] * Math.sin(th), 0, SEAT_R[1] * Math.cos(th)).normalize();
const ease = (u) => u * u * (3 - 2 * u);
const easeOut = (u) => 1 - (1 - u) * (1 - u);

// ---------- 絵 ----------
function canvasTex(w, h, draw) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}
function rr(g, x, y, w, h, r) { g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); }
const SUIT_COL = ['#1e2430', '#d0262a', '#d0262a', '#1e2430'];
const FONT = '"Hiragino Sans","Yu Gothic UI","Noto Sans JP",system-ui,sans-serif';
// カードの表（左上と右下にランクとマーク、まん中に大きなマーク）
export function drawCardFace(g, w, h, c) {
  g.clearRect(0, 0, w, h);
  rr(g, 2, 2, w - 4, h - 4, w * 0.09); g.fillStyle = '#fffdf6'; g.fill(); g.lineWidth = 3; g.strokeStyle = '#c9bfa8'; g.stroke();
  const col = SUIT_COL[suitOf(c)], rk = rankLabel(c), mk = SUIT_MARK[suitOf(c)];
  g.fillStyle = col; g.textAlign = 'center'; g.textBaseline = 'middle';
  const corner = (rot) => {
    g.save(); if (rot) { g.translate(w, h); g.rotate(Math.PI); }
    g.font = `900 ${Math.round(w * (rk === '10' ? 0.27 : 0.32))}px ${FONT}`; g.fillText(rk, w * 0.2, h * 0.13);
    g.font = `900 ${Math.round(w * 0.24)}px ${FONT}`; g.fillText(mk, w * 0.2, h * 0.29);
    g.restore();
  };
  corner(false); corner(true);
  const r = rankOf(c);
  if (r >= 11 && r <= 13) { // 絵札：島の村人の帽子の印（実在の絵柄は使わない）
    rr(g, w * 0.3, h * 0.3, w * 0.4, h * 0.4, w * 0.05); g.fillStyle = suitOf(c) % 3 ? '#fde3d8' : '#e3e8f4'; g.fill(); g.lineWidth = 3; g.strokeStyle = col; g.stroke();
    g.fillStyle = col; g.font = `900 ${Math.round(w * 0.3)}px ${FONT}`; g.fillText(rk, w * 0.5, h * 0.44); g.font = `900 ${Math.round(w * 0.2)}px ${FONT}`; g.fillText(mk, w * 0.5, h * 0.6);
  } else { g.font = `900 ${Math.round(w * 0.5)}px ${FONT}`; g.fillText(mk, w * 0.5, h * 0.54); }
}
function cardBackTex() {
  return canvasTex(256, 360, (g, w, h) => {
    rr(g, 2, 2, w - 4, h - 4, 22); g.fillStyle = '#fffdf6'; g.fill();
    rr(g, 14, 14, w - 28, h - 28, 14); g.fillStyle = '#1f7a7a'; g.fill();
    // 波と ヤシの葉（島の絵）。くり返しの細い線
    g.save(); rr(g, 14, 14, w - 28, h - 28, 14); g.clip();
    g.strokeStyle = 'rgba(255,255,255,.22)'; g.lineWidth = 4;
    for (let y = 20; y < h; y += 26) { g.beginPath(); for (let x = 0; x <= w; x += 8) g.lineTo(x, y + Math.sin(x / 18) * 5); g.stroke(); }
    g.restore();
    g.fillStyle = '#ffd96a'; g.beginPath(); g.arc(w / 2, h / 2, 46, 0, Math.PI * 2); g.fill();
    g.strokeStyle = '#1f7a7a'; g.lineWidth = 7; g.lineCap = 'round';
    g.beginPath(); g.moveTo(w / 2, h / 2 + 34); g.quadraticCurveTo(w / 2 + 6, h / 2, w / 2 - 2, h / 2 - 18); g.stroke(); // ヤシの幹
    for (const a of [-2.6, -1.9, -1.2, -0.5]) { g.beginPath(); g.moveTo(w / 2 - 2, h / 2 - 18); g.quadraticCurveTo(w / 2 - 2 + Math.cos(a) * 22, h / 2 - 18 + Math.sin(a) * 30, w / 2 - 2 + Math.cos(a) * 34, h / 2 - 8 + Math.sin(a) * 18); g.stroke(); }
    g.lineWidth = 6; g.strokeStyle = '#fffdf6'; rr(g, 14, 14, w - 28, h - 28, 14); g.stroke();
  });
}
const FACE_TEX = new Map();
const faceTex = (c) => { if (!FACE_TEX.has(c)) FACE_TEX.set(c, canvasTex(256, 360, (g, w, h) => drawCardFace(g, w, h, c))); return FACE_TEX.get(c); };
function feltTex(port) {
  return canvasTex(1024, 640, (g, w, h) => {
    const gr = g.createRadialGradient(w / 2, h / 2, 40, w / 2, h / 2, w * 0.6); gr.addColorStop(0, '#2f9a5e'); gr.addColorStop(1, '#1d6b40'); g.fillStyle = gr; g.fillRect(0, 0, w, h);
    const im = g.getImageData(0, 0, w, h), d = im.data; let s = 7;
    for (let i = 0; i < d.length; i += 4) { s = (s * 16807) % 2147483647; const n = ((s / 2147483647) - 0.5) * 14; d[i] += n; d[i + 1] += n; d[i + 2] += n; } // けばの細かいむら
    g.putImageData(im, 0, 0);
    g.strokeStyle = 'rgba(255,240,190,.5)'; g.lineWidth = 5; // 場のカードの置き場を囲む線
    if (port) rr(g, w * 0.433, h * 0.12, w * 0.133, h * 0.76, 26); else rr(g, w * 0.27, h * 0.39, w * 0.46, h * 0.22, 26); g.stroke();
    g.strokeStyle = 'rgba(255,240,190,.28)'; g.lineWidth = 4; g.beginPath(); g.ellipse(w / 2, h / 2, w * 0.4, h * 0.38, 0, 0, Math.PI * 2); g.stroke(); // 賭けの線
  });
}
function woodTex(base = '#7a4a24', dark = '#4a2a12') {
  return canvasTex(512, 128, (g, w, h) => {
    g.fillStyle = base; g.fillRect(0, 0, w, h);
    g.strokeStyle = dark; g.globalAlpha = 0.25;
    for (let k = 0; k < 16; k++) { g.lineWidth = 1 + (k % 3); g.beginPath(); const y = (k + 0.5) * h / 16; g.moveTo(0, y); g.bezierCurveTo(w * 0.3, y + 5, w * 0.6, y - 5, w, y + 2); g.stroke(); }
    g.globalAlpha = 1;
  });
}
const CHIP_COL = { 500: ['#7a3fb0', '#f3e6ff'], 100: ['#2a2a30', '#ffd75a'], 25: ['#2f9a4a', '#ffffff'], 5: ['#d2382a', '#ffffff'], 1: ['#f4efe2', '#3a6ad0'] };
const DENOMS = [100, 25, 5, 1];
const chipMats = {};
function chipMat(d) {
  if (chipMats[d]) return chipMats[d];
  const [base, stripe] = CHIP_COL[d];
  const top = canvasTex(128, 128, (g, w) => {
    g.fillStyle = base; g.beginPath(); g.arc(w / 2, w / 2, w / 2, 0, Math.PI * 2); g.fill();
    g.fillStyle = stripe; for (let k = 0; k < 8; k++) { g.save(); g.translate(w / 2, w / 2); g.rotate((k * Math.PI) / 4); g.fillRect(-7, -w / 2, 14, 18); g.restore(); }
    g.strokeStyle = stripe; g.lineWidth = 4; g.beginPath(); g.arc(w / 2, w / 2, w * 0.3, 0, Math.PI * 2); g.stroke();
    g.fillStyle = base; g.beginPath(); g.arc(w / 2, w / 2, w * 0.27, 0, Math.PI * 2); g.fill();
  });
  const side = canvasTex(128, 16, (g, w, h) => { g.fillStyle = base; g.fillRect(0, 0, w, h); g.fillStyle = stripe; for (let k = 0; k < 8; k++) g.fillRect(k * 16 + 4, 0, 7, h); });
  return (chipMats[d] = [new THREE.MeshLambertMaterial({ map: side }), new THREE.MeshLambertMaterial({ map: top }), new THREE.MeshLambertMaterial({ map: top })]);
}
const chipGeo = new THREE.CylinderGeometry(CHIP_R, CHIP_R, CHIP_H, 22);
// 額をチップの柱に分ける（1 本 12 枚まで。多い時は柱を足す）
export function chipColumns(amount, maxCols = 6) {
  const cols = []; let a = Math.max(0, Math.floor(amount));
  for (const d of DENOMS) { let n = Math.floor(a / d); a -= n * d; while (n > 0 && cols.length < maxCols) { const k = Math.min(12, n); cols.push({ d, n: k }); n -= k; } }
  return cols;
}
const COL_OFF = [[0, 0], [0.16, 0], [0.08, 0.14], [-0.08, 0.14], [-0.16, 0], [0.08, -0.14]];
function makeStack(amount) {
  const g = new THREE.Group();
  chipColumns(amount).forEach((c, k) => {
    const [ox, oz] = COL_OFF[k];
    for (let i = 0; i < c.n; i++) { const m = new THREE.Mesh(chipGeo, chipMat(c.d)); m.position.set(ox + Math.sin(i * 2.1 + k) * 0.004, CHIP_H / 2 + i * CHIP_H, oz + Math.cos(i * 1.7) * 0.004); m.rotation.y = i * 0.7; m.castShadow = true; m.receiveShadow = true; g.add(m); }
  });
  g.userData.amount = amount;
  return g;
}

export function createTable(host, opts = {}) {
  const PORT = opts.portrait != null ? !!opts.portrait : (host.clientWidth || 1) < (host.clientHeight || 1); // 縦長の画面か（開いた時に決める）
  const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: !!opts.shot });
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2)); renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.setClearColor(0x2a2320);
  host.prepend(renderer.domElement);
  const scene = new THREE.Scene();
  scene.add(new THREE.HemisphereLight(0xfff1dc, 0x3a2a1e, 1.05));
  const sun = new THREE.DirectionalLight(0xfff0d8, 1.5); sun.position.set(-3, 9, 5); sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024); Object.assign(sun.shadow.camera, { left: -5, right: 5, top: 4, bottom: -4, near: 1, far: 20 }); sun.shadow.bias = -0.0008;
  scene.add(sun);
  const lamp = new THREE.PointLight(0xffd9a0, 9, 9, 1.6); lamp.position.set(0, 3.6, 0); scene.add(lamp); // テーブルの上の明かり
  const M = (c, o = {}) => new THREE.MeshLambertMaterial({ color: c, ...o });

  // 床と、テーブルの下のじゅうたん
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(40, 40), new THREE.MeshLambertMaterial({ map: (() => { const t = woodTex('#8a6240', '#5a3a20'); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(6, 24); return t; })() }));
  floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; scene.add(floor);
  const rug = new THREE.Mesh(new THREE.CircleGeometry(1, 64), M(0x8a2a24)); rug.scale.set(4.6, 3.6, 1); rug.rotation.x = -Math.PI / 2; rug.position.y = 0.005; rug.receiveShadow = true; scene.add(rug);
  const rug2 = new THREE.Mesh(new THREE.RingGeometry(0.93, 0.97, 64), M(0xe8c070)); rug2.scale.set(4.6, 3.6, 1); rug2.rotation.x = -Math.PI / 2; rug2.position.y = 0.007; scene.add(rug2);

  // ---------- テーブル ----------
  const ellShape = (r, hole) => { const s = new THREE.Shape(); s.absellipse(0, 0, r[0], r[1], 0, Math.PI * 2, false); if (hole) { const h = new THREE.Path(); h.absellipse(0, 0, hole[0], hole[1], 0, Math.PI * 2, true); s.holes.push(h); } return s; };
  const table = new THREE.Group(); scene.add(table);
  const fTex = feltTex(PORT);
  const felt = new THREE.Mesh(new THREE.ShapeGeometry(ellShape(RIM_IN), 64), new THREE.MeshLambertMaterial({ map: fTex }));
  { const uv = felt.geometry.attributes.uv, p = felt.geometry.attributes.position; for (let i = 0; i < uv.count; i++) uv.setXY(i, (p.getX(i) / RIM_IN[0] + 1) / 2, (p.getY(i) / RIM_IN[1] + 1) / 2); }
  felt.rotation.x = -Math.PI / 2; felt.position.y = HT; felt.receiveShadow = true; table.add(felt);
  const wood = woodTex(); wood.wrapS = wood.wrapT = THREE.RepeatWrapping; wood.repeat.set(0.6, 0.6);
  const woodM = new THREE.MeshLambertMaterial({ map: wood, color: 0xffffff });
  // 木のふち：外と内のだ円の輪を、角を丸めて押し出す
  const rimGeo = new THREE.ExtrudeGeometry(ellShape([RIM_OUT[0] - 0.05, RIM_OUT[1] - 0.05], [RIM_IN[0] + 0.05, RIM_IN[1] + 0.05]), { depth: RIM_TOP - RIM_Y0 - 0.1, bevelEnabled: true, bevelThickness: 0.05, bevelSize: 0.05, bevelSegments: 4, curveSegments: 72 });
  const rim = new THREE.Mesh(rimGeo, woodM); rim.rotation.x = -Math.PI / 2; rim.position.y = RIM_Y0 + 0.05; rim.castShadow = true; rim.receiveShadow = true; table.add(rim);
  // ふちの金の線（象眼）と、フェルトのきわの黒い革
  const inlay = new THREE.Mesh(new THREE.RingGeometry(0.985, 0.995, 96), M(0xe8c060, { side: THREE.DoubleSide })); inlay.scale.set((RIM_IN[0] + RIM_OUT[0]) / 2, (RIM_IN[1] + RIM_OUT[1]) / 2, 1); inlay.rotation.x = -Math.PI / 2; inlay.position.y = RIM_TOP + 0.0015; table.add(inlay);
  const lip = new THREE.Mesh(new THREE.ExtrudeGeometry(ellShape([RIM_IN[0] + 0.06, RIM_IN[1] + 0.06], [RIM_IN[0] - 0.03, RIM_IN[1] - 0.03]), { depth: 0.03, bevelEnabled: false, curveSegments: 72 }), M(0x2a1a12));
  lip.rotation.x = -Math.PI / 2; lip.position.y = HT - 0.005; table.add(lip);
  // 台（かこいの板）と脚
  const skirt = new THREE.Mesh(new THREE.ExtrudeGeometry(ellShape(SKIRT), { depth: RIM_Y0 - 0.3, bevelEnabled: false, curveSegments: 64 }), new THREE.MeshLambertMaterial({ map: woodTex('#5a3418', '#3a200c') }));
  skirt.rotation.x = -Math.PI / 2; skirt.position.y = 0.3; skirt.castShadow = true; table.add(skirt);
  const top0 = new THREE.Mesh(new THREE.ExtrudeGeometry(ellShape(RIM_IN), { depth: HT - RIM_Y0 - 0.01, bevelEnabled: false, curveSegments: 64 }), M(0x3a2412)); // フェルトの下の板（ふちとのすき間をふさぐ）
  top0.rotation.x = -Math.PI / 2; top0.position.y = RIM_Y0; table.add(top0);
  for (const [x, z] of [[-1.5, -0.6], [1.5, -0.6], [-1.5, 0.6], [1.5, 0.6]]) { const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.16, 0.3, 12), M(0x4a2a12)); leg.position.set(x, 0.15, z); leg.castShadow = true; table.add(leg); }

  // ---------- 置き場 ----------
  // 横長の画面：自分は手前の長い辺（+z）、ディーラーは奥。縦長の画面：自分はだ円の右のはし（+x）、ディーラーは左のはし（テーブルが縦に長く見える）
  //   rot：横長の時の置き場（x, z）を、縦長の時の向きへ回す（+z → +x）
  const rot = (x, z, y = HT) => (PORT ? new THREE.Vector3(z, y, -x) : new THREE.Vector3(x, y, z));
  const P = { deck: rot(0.55, -1.22), muck: rot(-0.6, -1.2), pot: rot(0, -0.66) };
  const boardPos = (k) => rot((k - 2) * 0.52, 0.02);
  const FRONT_YAW = PORT ? Math.PI / 2 : 0; // 自分から読める向き（カードの上が奥）
  const DEALER_AT = PORT ? new THREE.Vector3(-(RIM_OUT[0] + 0.37), 0, 0) : new THREE.Vector3(0, 0, -(RIM_OUT[1] + 0.37)); // ディーラーの立つ所（ふちの外）
  // 山札（ディーラーの手もと）
  const backTex = cardBackTex();
  const edgeM = new THREE.MeshLambertMaterial({ color: 0xf2ecdc });
  const backM = new THREE.MeshLambertMaterial({ map: backTex });
  const cardGeo = new THREE.BoxGeometry(CW, CT, CD);
  const deck = new THREE.Mesh(new THREE.BoxGeometry(CW, 0.09, CD), [edgeM, edgeM, backM, edgeM, edgeM, edgeM]); deck.position.copy(P.deck).add(new THREE.Vector3(0, 0.045, 0)); deck.rotation.y = FRONT_YAW - 0.25; deck.castShadow = true; table.add(deck);
  // ディーラーボタン
  const dBtn = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.035, 24), [M(0xf4f0e6), new THREE.MeshLambertMaterial({ map: canvasTex(128, 128, (g, w) => { g.fillStyle = '#fbf8ee'; g.beginPath(); g.arc(64, 64, 64, 0, 7); g.fill(); g.strokeStyle = '#c8a040'; g.lineWidth = 8; g.beginPath(); g.arc(64, 64, 52, 0, 7); g.stroke(); g.fillStyle = '#2a2a30'; g.font = `900 64px ${FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('D', 64, 68); }) }), M(0xf4f0e6)]);
  dBtn.position.set(0, HT + 0.0175, 0.6); dBtn.castShadow = true; dBtn.visible = false; scene.add(dBtn);

  // ---------- 席 ----------
  const seats = []; // { th, v, ch, chair, stack, bet, cards: [], name }
  const chars = []; // 毎コマ動かす村人
  const chairM = new THREE.MeshLambertMaterial({ map: woodTex('#9a6a3a', '#6a4220') }), cushM = M(0xb8402e);
  function makeChair() {
    const g = new THREE.Group();
    const seat = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.06, 0.56), chairM); seat.position.set(0, SEAT_TOP - 0.06 - 0.03, -0.04); g.add(seat);
    const cush = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.06, 0.5), cushM); cush.position.set(0, SEAT_TOP - 0.03, -0.04); g.add(cush);
    for (const [x, z] of [[-0.26, 0.19], [0.26, 0.19], [-0.26, -0.27], [0.26, -0.27]]) { const l = new THREE.Mesh(new THREE.BoxGeometry(0.06, SEAT_TOP - 0.06, 0.06), chairM); l.position.set(x, (SEAT_TOP - 0.06) / 2, z); g.add(l); }
    for (const x of [-0.26, 0.26]) { const p = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.78, 0.06), chairM); p.position.set(x, SEAT_TOP + 0.36, -0.3); g.add(p); }
    const back = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.3, 0.05), chairM); back.position.set(0, SEAT_TOP + 0.58, -0.3); g.add(back);
    g.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
    return g;
  }
  function charOf(v) {
    const m = makeCharacter(skinSrc(v), { slim: skinSlim(v), chibi: chibiOf(v) });
    m.traverse((o) => { if (o.isMesh) o.castShadow = true; });
    return m;
  }
  function spot(i, kind, r = 0) {
    const s = seats[i], th = s.th, t = tang(th), o = new THREE.Vector3();
    if (kind === 'card') { ell(th, s.me ? [2.15, 1.16] : [2.05, 1.08], o); return o.addScaledVector(t, s.me ? (r ? -0.25 : 0.25) : (r ? 0.05 : -0.13)); }
    if (kind === 'stack') { ell(th, [2.15, 1.2], o); return o.addScaledVector(t, s.me ? 0.85 : 0.44); }
    if (kind === 'bet') { ell(th, [1.6, 0.84], o); return o; }
    if (kind === 'btn') { ell(th, [1.72, 0.92], o); return o.addScaledVector(t, -0.36); }
    if (kind === 'head') { ell(th, SEAT_R, o, 0); o.y = s.me ? HT : 2.05; return o; }
    return o;
  }
  // list：[{ me, v, th（度） }]（席の順＝時計回り）
  function setSeats(list) {
    for (const s of seats) { if (s.root) scene.remove(s.root); if (s.stack) scene.remove(s.stack); if (s.betG) scene.remove(s.betG); }
    seats.length = 0; chars.length = 0;
    list.forEach((it, i) => {
      const th = rad(it.th), s = { th, me: !!it.me, v: it.v, cards: [], stack: null, betG: null, mood: 'idle', moodT: 0 };
      seats.push(s);
      if (!s.me && it.v) {
        const root = new THREE.Group(); ell(th, SEAT_R, root.position, 0);
        root.rotation.y = Math.atan2(-root.position.x, -root.position.z); // テーブルのまん中を向く（模型の正面は +z）
        const chair = makeChair(); root.add(chair);
        const ch = charOf(it.v); root.add(ch); s.ch = ch; s.root = root; scene.add(root);
        chars.push(s);
      }
    });
    if (typeof size === 'function') size(); // 席が決まったら、みんなが入るようにカメラを合わせ直す
  }
  // ディーラー（奥に立つ）
  let dealer = null;
  function setDealer(v) {
    if (dealer) scene.remove(dealer.root);
    const root = new THREE.Group(); root.position.copy(DEALER_AT); root.rotation.y = FRONT_YAW; const ch = charOf(v); root.add(ch); scene.add(root);
    dealer = { root, ch, reach: 0, reachT: -9, tx: 0, tz: 0, sweep: 0 };
  }

  // ---------- 動き（tween） ----------
  const tweens = [];
  let clock = 0;
  function tween(dur, fn, ez = ease) {
    return new Promise((res) => { tweens.push({ t0: clock, dur: Math.max(0.001, dur), fn, ez, res }); });
  }
  const wait = (s) => tween(s, () => {});
  const fast = () => (opts.speed ? opts.speed() : 1);

  // カード 1 枚
  function newCard(c) {
    const m = new THREE.Mesh(cardGeo, [edgeM, edgeM, c != null ? new THREE.MeshLambertMaterial({ map: faceTex(c) }) : backM, backM, edgeM, edgeM]);
    m.castShadow = true; m.receiveShadow = true; m.userData.card = c; scene.add(m); return m;
  }
  function setFace(m, c) { m.userData.card = c; m.material[2] = new THREE.MeshLambertMaterial({ map: faceTex(c) }); }
  // ディーラーの手を、ある所へのばす（右手）
  function reachTo(p) { if (!dealer) return; dealer.reachT = clock; const lp = dealer.root.worldToLocal(p.clone()); dealer.tx = lp.x; dealer.tz = lp.z; }
  // 山札から place へすべらせる。faceUp なら着いてからめくる
  async function slideCard(c, to, yaw, faceUp, lift = 0.0) {
    const m = newCard(c);
    m.rotation.set(0, FRONT_YAW - 0.25, Math.PI); // 山札の上は裏
    const from = P.deck.clone(); from.y = HT + 0.1;
    reachTo(from); sfxT('deal');
    const y0 = FRONT_YAW - 0.25, dur = 0.34 / fast();
    await tween(dur, (u) => {
      m.position.lerpVectors(from, to, easeOut(u)); m.position.y = HT + CT / 2 + 0.002 + lift + Math.sin(Math.PI * u) * 0.12;
      m.rotation.y = y0 + (yaw - y0) * easeOut(u) + Math.sin(Math.PI * u) * 0.6; // すべりながら少し回る
    }, (u) => u);
    m.position.y = HT + CT / 2 + 0.002 + lift; m.rotation.y = yaw;
    if (faceUp) await flip(m);
    return m;
  }
  async function flip(m, up = true) {
    sfxT('flip');
    const z0 = m.rotation.z, z1 = up ? 0 : Math.PI, y0 = m.position.y;
    await tween(0.26 / fast(), (u) => { m.rotation.z = z0 + (z1 - z0) * u; m.position.y = y0 + Math.sin(Math.PI * u) * 0.14; });
    m.position.y = y0;
  }
  const yawFor = (i) => (seats[i].me ? FRONT_YAW : Math.atan2(seats[i].root.position.x, seats[i].root.position.z) + Math.PI);
  async function dealTo(i, r, c, faceUp) {
    const s = seats[i], to = spot(i, 'card', r), yaw = yawFor(i) + (s.me ? (r ? 0.1 : -0.1) : (r ? 0.12 : -0.06));
    const m = await slideCard(faceUp ? c : c, to, yaw, false, r * 0.012);
    if (faceUp) await flip(m);
    s.cards.push(m);
  }
  async function showHole(i) { for (const m of seats[i].cards) if (m.rotation.z !== 0) flip(m); await wait(0.3 / fast()); }
  async function muck(i) {
    const s = seats[i]; const ms = s.cards.splice(0);
    reachTo(spot(i, 'card'));
    await Promise.all(ms.map((m, k) => { const f = m.position.clone(), to = P.muck.clone().add(new THREE.Vector3(k * 0.02, 0.003 * (muckN + k), 0)); const z0 = m.rotation.z; return tween(0.4 / fast(), (u) => { m.position.lerpVectors(f, to, u); m.position.y += Math.sin(Math.PI * u) * 0.1; m.rotation.z = z0 + (Math.PI - z0) * u; }); }));
    muckN += ms.length; muckCards.push(...ms);
  }
  let muckN = 0; const muckCards = [], boardCards = [];
  async function burn() { const m = await slideCard(null, P.muck.clone().add(new THREE.Vector3(0.04, 0.003 * muckN, 0.03)), 0.4, false); muckN++; muckCards.push(m); }
  async function boardCard(k, c) { const m = await slideCard(c, boardPos(k), FRONT_YAW, false); boardCards.push(m); return m; }
  async function flipBoard(ms) { for (const m of ms) await flip(m); }

  // ---------- チップ ----------
  const potG = new THREE.Group(); potG.position.copy(P.pot); scene.add(potG);
  function setStack(i, amount) {
    const s = seats[i]; if (s.stack) scene.remove(s.stack);
    s.stack = makeStack(amount); s.stack.position.copy(spot(i, 'stack')); s.stack.rotation.y = -s.th; scene.add(s.stack);
  }
  function setBet(i, amount) {
    const s = seats[i]; if (s.betG) scene.remove(s.betG); s.betG = null;
    if (amount > 0) { s.betG = makeStack(amount); s.betG.position.copy(spot(i, 'bet')); scene.add(s.betG); }
  }
  function setPot(amount) { potG.clear(); if (amount > 0) potG.add(makeStack(amount)); potG.userData.amount = amount; }
  // 額の分のチップを a から b へ動かす（動かす間だけの山）
  async function flyChips(amount, from, to, dur = 0.42) {
    if (!(amount > 0)) return;
    const g = makeStack(amount); scene.add(g); g.position.copy(from);
    sfxT('chip');
    await tween(dur / fast(), (u) => { g.position.lerpVectors(from, to, u); g.position.y = HT + Math.sin(Math.PI * u) * 0.12; });
    scene.remove(g);
  }
  // 賭ける：席の山 → 席の前
  async function bet(i, add, total, stackLeft) {
    setStack(i, stackLeft);
    await flyChips(add, spot(i, 'stack'), spot(i, 'bet'), 0.36);
    setBet(i, total);
  }
  // 集める：みんなの前 → ポット（ディーラーが手でかき集める）
  async function collect(potAmount) {
    const moving = seats.map((s, i) => ({ s, i })).filter((x) => x.s.betG);
    if (!moving.length) { setPot(potAmount); return; }
    if (dealer) { dealer.sweep = 1; dealer.reachT = clock; }
    sfxT('chip');
    await Promise.all(moving.map(({ s }) => { const g = s.betG, f = g.position.clone(); return tween(0.45 / fast(), (u) => { g.position.lerpVectors(f, P.pot, ease(u)); }); }));
    for (const { s } of moving) { scene.remove(s.betG); s.betG = null; }
    setPot(potAmount);
  }
  // 配る：ポット → 勝った人の山
  async function award(i, amount, potLeft, stackAfter) {
    setPot(potLeft);
    reachTo(spot(i, 'bet'));
    await flyChips(amount, P.pot, spot(i, 'stack'), 0.6);
    setStack(i, stackAfter);
    sfxT('win');
  }
  async function moveButton(i) {
    const to = spot(i, 'btn'); to.y = HT + 0.0175;
    if (!dBtn.visible) { dBtn.visible = true; dBtn.position.copy(to); return; }
    const f = dBtn.position.clone(); await tween(0.4 / fast(), (u) => { dBtn.position.lerpVectors(f, to, u); dBtn.position.y = HT + 0.0175 + Math.sin(Math.PI * u) * 0.06; });
  }
  function clearHand() {
    for (const s of seats) { for (const m of s.cards) scene.remove(m); s.cards = []; setBet(seats.indexOf(s), 0); }
    for (const m of [...muckCards, ...boardCards]) scene.remove(m); muckCards.length = 0; boardCards.length = 0; muckN = 0; setPot(0);
  }
  function mood(i, m) { const s = seats[i]; if (s) { s.mood = m; s.moodT = clock; } }

  // ---------- 効果音（game.js から） ----------
  const sfxT = (k) => { if (opts.sfx) opts.sfx(k); };

  // ---------- カメラ ----------
  const cam = new THREE.PerspectiveCamera(36, 1, 0.1, 80);
  const target = rot(0, 0.1);
  let W = 1, H = 1;
  const fitPts = () => {
    const pts = [new THREE.Vector3(-RIM_OUT[0], RIM_TOP, 0), new THREE.Vector3(RIM_OUT[0], RIM_TOP, 0), new THREE.Vector3(0, RIM_TOP, RIM_OUT[1] + 0.05), new THREE.Vector3(0, RIM_TOP, -RIM_OUT[1] - 0.05), DEALER_AT.clone().setY(2.1)];
    for (const s of seats) if (!s.me) { const h = ell(s.th, SEAT_R, new THREE.Vector3(), 2.05); for (const [dx, dz] of [[0.42, 0], [-0.42, 0], [0, 0.42], [0, -0.42]]) pts.push(h.clone().add(new THREE.Vector3(dx, 0, dz)), h.clone().add(new THREE.Vector3(dx, -1.55, dz))); } // 体のはばといすまで
    return pts;
  };
  const margin = { top: 88, bottom: 6, side: 6 }; // 上は名前の札の分をあける（px）
  function size() {
    W = host.clientWidth || 300; H = host.clientHeight || 300;
    renderer.setSize(W, H, false); renderer.domElement.style.width = W + 'px'; renderer.domElement.style.height = H + 'px';
    cam.aspect = W / H; cam.updateProjectionMatrix();
    const elev = rad(PORT ? 64 : 40); // 縦長は上から見下ろし気味にして、テーブルを縦いっぱいに
    const dir = PORT ? new THREE.Vector3(Math.cos(elev), Math.sin(elev), 0) : new THREE.Vector3(0, Math.sin(elev), Math.cos(elev));
    const pts = fitPts(), v = new THREE.Vector3();
    const avail = 2 - (2 * (margin.top + margin.bottom)) / H, sx = 1 - (2 * margin.side) / W;
    cam.clearViewOffset();
    // 近づけるだけ近づける：横ははみ出さない・縦は上下の幅が入る（上下の位置はあとでずらす）
    const at = (d) => { cam.position.copy(target).addScaledVector(dir, d); cam.lookAt(target); cam.updateMatrixWorld(); let x = 0, y0 = 9, y1 = -9; for (const p of pts) { v.copy(p).project(cam); x = Math.max(x, Math.abs(v.x)); y0 = Math.min(y0, v.y); y1 = Math.max(y1, v.y); } return { x, y0, y1 }; };
    let lo = 1.5, hi = 60;
    for (let k = 0; k < 32; k++) { const d = (lo + hi) / 2, r = at(d); if (r.x <= sx && r.y1 - r.y0 <= avail) hi = d; else lo = d; }
    const r = at(hi);
    // 上下：中身のまん中を、使える所（上の札の分をあけた所）のまん中へ
    const cMid = (r.y0 + r.y1) / 2, aMid = ((1 - (2 * margin.top) / H) + (-1 + (2 * margin.bottom) / H)) / 2;
    cam.setViewOffset(W, H, 0, -((cMid - aMid) * H) / 2, W, H);
    cam.updateProjectionMatrix();
  }
  const ro = new ResizeObserver(() => size()); ro.observe(host); size();
  const v3 = new THREE.Vector3();
  function toScreen(p) { v3.copy(p).project(cam); return { x: ((v3.x + 1) / 2) * W, y: ((1 - v3.y) / 2) * H }; }

  // ---------- 毎コマ ----------
  let raf = 0, last = performance.now(), alive = true;
  const T0 = performance.now();
  function frame(now) {
    if (!alive) return;
    const dt = Math.min(0.05, (now - last) / 1000); last = now; clock += dt;
    for (let k = tweens.length - 1; k >= 0; k--) { const w = tweens[k], u = Math.min(1, (clock - w.t0) / w.dur); w.fn(w.ez(u)); if (u >= 1) { tweens.splice(k, 1); w.res(); } }
    const t = (now - T0) / 1000;
    for (const s of chars) {
      const ch = s.ch, Pp = ch.userData.parts;
      animate(ch, 'idle', t + s.th * 3);
      sitOn(ch, SEAT_TOP);
      const age = clock - s.moodT;
      // 腕：ふちの上に浮かせて、前でカードを持つ形（1.3 rad 前へ）。降りた人は手をひざへ、勝った人は両手を上げる
      let ax = -1.3, az = 0.12, lean = 0.06;
      if (s.mood === 'fold') { ax = -0.55; az = 0.1; lean = -0.04; }
      if (s.mood === 'think') { ax = -1.3 + Math.sin(t * 2.2) * 0.04; Pp.head.rotation.x = 0.25; }
      if (s.mood === 'win' && age < 1.8) { const k = Math.min(1, age * 4) * (age > 1.4 ? (1.8 - age) / 0.4 : 1); ax = -1.3 + (-1.5 * k); az = 0.12 + 0.35 * k; }
      Pp.rarm.rotation.set(ax, 0, -az); Pp.larm.rotation.set(ax, 0, az);
      Pp.body.rotation.x = lean;
      updateFace(ch, t, s.mood === 'win' && age < 3 ? 'joy' : s.mood === 'fold' && age < 2 ? 'worry' : s.mood === 'think' ? undefined : undefined);
    }
    if (dealer) {
      const ch = dealer.ch, Pp = ch.userData.parts;
      animate(ch, 'idle', t);
      const age = clock - dealer.reachT, k = age < 0.5 ? Math.sin(Math.min(1, age / 0.5) * Math.PI) : 0;
      // ふだんは両手を台の上に。配る時は右手を配る所へのばす
      Pp.rarm.rotation.set(-0.95 - k * 0.35, 0, -0.1 + (dealer.tx > 0 ? -1 : 1) * k * Math.min(0.5, Math.abs(dealer.tx) * 0.2));
      Pp.larm.rotation.set(-0.9, 0, 0.1);
      if (dealer.sweep && age < 0.6) { const s = Math.sin(age / 0.6 * Math.PI); Pp.larm.rotation.set(-1.15 - s * 0.2, 0, 0.1 + s * 0.4); Pp.rarm.rotation.set(-1.15 - s * 0.2, 0, -0.1 - s * 0.4); } else dealer.sweep = 0;
      Pp.head.rotation.x = 0.35; Pp.head.rotation.y = k * Math.max(-0.5, Math.min(0.5, -dealer.tx * 0.2));
      Pp.body.rotation.x = 0.08;
      updateFace(ch, t);
    }
    renderer.render(scene, cam);
    if (opts.onFrame) try { opts.onFrame(); } catch (e) { /* 札が置けなくても 3D は止めない */ }
    raf = requestAnimationFrame(frame);
  }
  raf = requestAnimationFrame(frame);
  function dispose() { alive = false; cancelAnimationFrame(raf); ro.disconnect(); renderer.dispose(); }

  return { portrait: PORT, setSeats, setDealer, dealTo, showHole, muck, burn, boardCard, flipBoard, bet, collect, award, moveButton, setStack, setBet, setPot, clearHand, mood, wait, toScreen, spot, seats, size, dispose, scene, cam, renderer, P, boardPos, get clock() { return clock; } };
}

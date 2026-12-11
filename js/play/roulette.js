// ゲーセンのルーレット（テスト。js/play/arcade.js のタブから開く）
//   立体のルーレット台：木の外枠・すり鉢の盤・外周の溝・菱形のでっぱり 8 つ・回る盤（0〜36 のポケットと仕切り）・まん中のハンドル。
//   物理は自分で書いた簡単なもの：ボールは外周の溝を盤と逆向きに転がって減速し、すり鉢を内側へ落ちる。
//   でっぱりに当たって跳ね、仕切りに当たりながら、最後に 1 つのポケットに収まる。
//   賭けは島コインをそのまま（12/8 本人：メダルに替えない）。受け口がある時は受け口（A.coin）、ない時はゲーセンの財布（A.coins）。赤／黒・偶数／奇数・1〜18／19〜36 は 2 倍、数字 1 つは 36 倍。0 は数字だけ。
import * as THREE from 'three';

const FONT = '"BIZ UDPGothic", "Yu Gothic", "Meiryo", sans-serif';
const ORDER = [0, 32, 15, 19, 4, 21, 2, 25, 17, 34, 6, 27, 13, 36, 11, 30, 8, 23, 10, 5, 24, 16, 33, 1, 20, 14, 31, 9, 22, 18, 29, 7, 28, 12, 35, 3, 26];
const RED = new Set([1, 3, 5, 7, 9, 12, 14, 16, 18, 19, 21, 23, 25, 27, 30, 32, 34, 36]);
const colorOf = (n) => (n === 0 ? 'green' : RED.has(n) ? 'red' : 'black');
const N = ORDER.length, SEC = (Math.PI * 2) / N;
const BETS = [['red', '赤'], ['black', '黒'], ['even', '偶数'], ['odd', '奇数'], ['low', '1〜18'], ['high', '19〜36'], ['num', '数字']];
const AMOUNTS = [1, 5, 10];
export function betWins(bet, n) { // 当たれば払い戻し（賭けた分も入れた枚数）、外れは 0
  const k = bet.type, a = bet.amt;
  if (k === 'num') return n === bet.n ? a * 36 : 0;
  if (n === 0) return 0;
  const ok = k === 'red' ? RED.has(n) : k === 'black' ? !RED.has(n) : k === 'even' ? n % 2 === 0 : k === 'odd' ? n % 2 === 1 : k === 'low' ? n <= 18 : n >= 19;
  return ok ? a * 2 : 0;
}

// 形（m）：盤の上の面の高さ h(r)。ボールのまん中は h + BR*√(1+h'²)（坂でもめりこまない）
const BR = 0.016;
const R = { hub: 0.26, pk: 0.33, rot: 0.37, cone: 0.372, track: 0.47, wall: 0.56 };
const DIA = { r: 0.42, n: 8, hit: 0.031 }; // 当たりの半径はでっぱりのいちばん長い所より少し大きく（めりこまない）
function surf(r) { // [高さ, 坂（外へ行くほど上がる向き）]
  if (r < R.pk - 0.004) return [0.02, 0];
  if (r < R.pk + 0.004) return [0.02 + (r - (R.pk - 0.004)) * 2.5, 2.5]; // ポケットのふち（段）
  if (r < R.rot) return [0.04, 0];
  if (r < R.cone) return [0.04 + (r - R.rot) * 2.8, 2.8];
  if (r < R.track) return [0.0456 + (r - R.cone) * 0.3, 0.3];
  return [0.075 + (r - R.track) * 0.15, 0.15];
}

function woodTex(base, line) {
  const cv = document.createElement('canvas'); cv.width = 512; cv.height = 64; const g = cv.getContext('2d');
  g.fillStyle = base; g.fillRect(0, 0, 512, 64);
  for (let i = 0; i < 46; i++) { g.strokeStyle = line; g.globalAlpha = 0.18 + Math.random() * 0.25; g.lineWidth = 1 + Math.random() * 2; g.beginPath(); const y = Math.random() * 64; g.moveTo(0, y); for (let x = 0; x <= 512; x += 32) g.lineTo(x, y + Math.sin((x / 512) * Math.PI * 4 + i) * 3); g.stroke(); }
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(6, 1); return t; // 木目は左右がつながる形（盤の継ぎ目が出ない）
}
function numTex(n) {
  const cv = document.createElement('canvas'); cv.width = 64; cv.height = 64; const g = cv.getContext('2d');
  g.font = `900 ${n > 9 ? 36 : 42}px ${FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#fffbe8'; g.fillText(String(n), 32, 35);
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}
// 断面は「内の下 → 上の面 → 外の下」の順に書く。面の表が外を向くよう、逆の順にして回す
const lathe = (pts, m, seg = 96) => { const o = new THREE.Mesh(new THREE.LatheGeometry(pts.slice().reverse().map(([x, y]) => new THREE.Vector2(x, y)), seg), m); o.castShadow = true; o.receiveShadow = true; return o; };

let cssOn = false;
const CSS = `
.rl-wrap{display:flex;flex-direction:column;gap:7px;width:100%;max-width:520px}
.rl-row{display:flex;align-items:center;gap:6px;flex-wrap:nowrap}
.rl-bets{display:grid;grid-template-columns:repeat(4,1fr);gap:7px}
.arc .rl-chip{position:relative;height:46px;padding:0 4px;background:#fff;font-size:16px;font-weight:900;box-shadow:0 3px 0 #e2c49a;display:flex;align-items:center;justify-content:center;gap:4px}
.arc .rl-chip.red{color:#d81a3a}.arc .rl-chip.black{color:#2a2228}.arc .rl-chip.wide{grid-column:span 2}
.arc .rl-chip.on{background:#fff2a0;box-shadow:inset 0 0 0 3px #ff8a00,0 3px 0 #e2a040}
.rl-chip b,.rl-num .gd b{font-size:12px;line-height:18px;min-width:18px;padding:0 5px;border-radius:999px;background:#ff8a00;color:#fff}
.rl-lbl{font-weight:900;font-size:13px;white-space:nowrap;flex:none}
.arc .rl-amt{flex:1;min-width:0;height:44px;background:#fff;font-weight:900;font-size:15px;box-shadow:0 3px 0 #e2c49a}
.arc .rl-amt.on{background:#ffd84a;color:#5a3200;box-shadow:inset 0 0 0 3px #e08a00,0 3px 0 #c99a1a}
.arc .rl-spin{height:46px;padding:0 24px;color:#fff;background:linear-gradient(#ff6fbc,#e0287f);font-weight:900;font-size:17px;box-shadow:0 4px 0 #8f1450}
.rl-list{flex:1;min-width:0;overflow:hidden;white-space:nowrap;font-weight:800;font-size:13px;background:rgba(255,255,255,.8);border-radius:10px;padding:0 10px;height:38px;line-height:38px}
.arc .rl-undo{height:38px;padding:0 12px;background:#fff;color:#c0186a;font-weight:900;font-size:13px;box-shadow:0 3px 0 #e2c49a}
.rl-num{position:absolute;left:50%;bottom:6px;transform:translateX(-50%);padding:8px;background:#fffaf0;border:2px solid #ff5fb4;border-radius:12px;box-shadow:0 6px 20px rgba(120,80,40,.35);z-index:3}
.rl-num .hd{display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:6px;font-weight:900;font-size:13px;white-space:nowrap}
.arc .rl-num .x{height:34px;padding:0 14px;background:#ffd84a;color:#5a3200;font-weight:900;font-size:13px;box-shadow:0 3px 0 #c99a1a}
.rl-num .gd{display:grid;grid-template-columns:repeat(7,46px);grid-auto-rows:42px;gap:4px}
.arc .rl-num .gd button{position:relative;padding:0;color:#fff;font-weight:900;font-size:17px;border-radius:8px}
.arc .rl-num .gd button.on{box-shadow:inset 0 0 0 3px #ffd84a,0 0 0 2px #ff8a00}
.rl-num .gd b{position:absolute;right:-3px;top:-5px;font-size:10px;line-height:15px;min-width:15px;padding:0 3px}
@media (max-width:420px){.rl-wrap{gap:6px}.rl-bets{gap:5px}.arc .rl-chip{font-size:15px}.rl-num .gd{grid-template-columns:repeat(7,44px)}.arc .rl-spin{padding:0 18px}}
`;

export function rouletteGame(A) {
  if (!cssOn) { cssOn = true; const s = document.createElement('style'); s.textContent = CSS; document.head.append(s); }
  const scene = new THREE.Scene(); scene.background = new THREE.Color(0xfff1d6);
  // 部屋（明るい木の床）・台（緑のフェルト）・明かり
  { const fl = new THREE.Mesh(new THREE.PlaneGeometry(12, 12), new THREE.MeshStandardMaterial({ map: woodTex('#e2b27a', '#b07a40'), roughness: 0.7 })); fl.material.map.repeat.set(3, 24); fl.rotation.x = -Math.PI / 2; fl.rotation.z = Math.PI / 2; fl.position.y = -0.8; fl.receiveShadow = true; scene.add(fl);
    const felt = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.08, 1.7), new THREE.MeshStandardMaterial({ color: 0x1f7a4a, roughness: 0.95 })); felt.position.y = -0.08; felt.receiveShadow = true; scene.add(felt);
    const edge = new THREE.MeshStandardMaterial({ map: woodTex('#6b3a1c', '#2e160a'), roughness: 0.35, metalness: 0.05 });
    for (const [w, d, x, z] of [[2.2, 0.06, 0, 0.88], [2.2, 0.06, 0, -0.88], [0.06, 1.82, 1.08, 0], [0.06, 1.82, -1.08, 0]]) { const b = new THREE.Mesh(new THREE.BoxGeometry(w, 0.1, d), edge); b.position.set(x, -0.07, z); b.castShadow = b.receiveShadow = true; scene.add(b); }
    const legM = new THREE.MeshStandardMaterial({ color: 0x3a2012, roughness: 0.5 });
    for (const [x, z] of [[-0.95, -0.75], [0.95, -0.75], [-0.95, 0.75], [0.95, 0.75]]) { const l = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.68, 0.1), legM); l.position.set(x, -0.46, z); l.castShadow = true; scene.add(l); } }
  scene.add(new THREE.HemisphereLight(0xffffff, 0xd8b890, 1.4));
  const sun = new THREE.DirectionalLight(0xffffff, 2.2); sun.position.set(0.8, 3, 1.6); sun.castShadow = true; sun.shadow.mapSize.set(1024, 1024);
  Object.assign(sun.shadow.camera, { left: -1, right: 1, top: 1, bottom: -1, near: 0.5, far: 6 }); sun.shadow.bias = -0.0004; scene.add(sun);
  const spot = new THREE.PointLight(0xfff0d0, 2.5, 3, 1); spot.position.set(-0.5, 0.9, 0.6); scene.add(spot);

  const G = new THREE.Group(); scene.add(G);
  const WOOD = new THREE.MeshStandardMaterial({ map: woodTex('#8a4a22', '#3a1a08'), roughness: 0.28, metalness: 0.05 });
  const DARKW = new THREE.MeshStandardMaterial({ map: woodTex('#4a2410', '#1e0c04'), roughness: 0.3, metalness: 0.05 });
  const GOLD = new THREE.MeshStandardMaterial({ color: 0xe8b84a, roughness: 0.22, metalness: 0.8, emissive: 0x3a2400, emissiveIntensity: 0.4 });
  const CHROME = new THREE.MeshStandardMaterial({ color: 0xe6e9ef, roughness: 0.15, metalness: 0.85, emissive: 0x202428, emissiveIntensity: 0.5 });
  // 動かない所：外の木の枠（外周の溝・外の壁・上のふち）とすり鉢
  G.add(lathe([[R.track, -0.04], [R.track, surf(R.track)[0]], [R.wall, surf(R.wall - 1e-6)[0]], [R.wall, 0.12], [R.wall + 0.012, 0.135], [0.655, 0.135], [0.672, 0.118], [0.672, -0.04]], WOOD));
  G.add(lathe([[R.cone, -0.04], [R.cone, surf(R.cone)[0]], [R.track, surf(R.track - 1e-6)[0]], [R.track, -0.04]], DARKW));
  { const t = new THREE.Mesh(new THREE.TorusGeometry(0.664, 0.008, 8, 96), GOLD); t.rotation.x = Math.PI / 2; t.position.y = 0.128; G.add(t); }
  // 菱形のでっぱり（たて・よこを交互に）
  const dias = [];
  for (let i = 0; i < DIA.n; i++) {
    const a = (i / DIA.n) * Math.PI * 2 + Math.PI / 8, x = Math.cos(a) * DIA.r, z = Math.sin(a) * DIA.r, y = surf(DIA.r)[0];
    const d = new THREE.Mesh(new THREE.OctahedronGeometry(0.026, 0), CHROME); d.castShadow = true;
    d.scale.set(i % 2 ? 0.55 : 1.15, 0.55, i % 2 ? 1.15 : 0.55); d.position.set(x, y + 0.006, z); d.rotation.y = -a; G.add(d);
    dias.push({ x, z });
  }
  // 回る盤：ポケットの底（赤・黒・緑）・仕切り・数字の輪・まん中の山とハンドル
  const rotor = new THREE.Group(); G.add(rotor);
  rotor.add(lathe([[0, 0.085], [0.2, 0.062], [R.hub - 0.004, 0.047], [R.hub, 0.04], [R.hub, 0.02], [R.pk, 0.02], [R.pk, 0.04], [R.rot - 0.004, 0.04], [R.rot, 0.034], [R.rot, -0.03], [0, -0.03]], DARKW));
  const colM = { red: new THREE.MeshStandardMaterial({ color: 0xc8162a, roughness: 0.3 }), black: new THREE.MeshStandardMaterial({ color: 0x141218, roughness: 0.3 }), green: new THREE.MeshStandardMaterial({ color: 0x0f8a3c, roughness: 0.3 }) };
  for (let k = 0; k < N; k++) {
    const n = ORDER[k], m = colM[colorOf(n)];
    for (const [r0, r1, y] of [[R.hub, R.pk, 0.0206], [R.pk, R.rot - 0.004, 0.0406]]) { const s = new THREE.Mesh(new THREE.RingGeometry(r0, r1, 4, 1, -(k + 1) * SEC, SEC), m); s.rotation.x = -Math.PI / 2; s.position.y = y; s.receiveShadow = true; rotor.add(s); }
    const a = (k + 0.5) * SEC, lbl = new THREE.Mesh(new THREE.PlaneGeometry(0.03, 0.03), new THREE.MeshBasicMaterial({ map: numTex(n), transparent: true, alphaTest: 0.3 }));
    lbl.rotation.set(-Math.PI / 2, 0, -a - Math.PI / 2); lbl.position.set(Math.cos(a) * 0.352, 0.0412, Math.sin(a) * 0.352); rotor.add(lbl);
    const fa = k * SEC, fret = new THREE.Mesh(new THREE.BoxGeometry(R.pk - R.hub + 0.004, 0.014, 0.004), CHROME); fret.castShadow = true;
    fret.position.set(Math.cos(fa) * (R.hub + R.pk) / 2, 0.027, Math.sin(fa) * (R.hub + R.pk) / 2); fret.rotation.y = -fa; rotor.add(fret);
  }
  { const r1 = new THREE.Mesh(new THREE.TorusGeometry(R.pk, 0.003, 6, 96), GOLD); r1.rotation.x = Math.PI / 2; r1.position.y = 0.0405; rotor.add(r1); }
  // ハンドル（まん中の軸・十字の腕・先の玉・上の飾り）
  { const add = (geo, m, x, y, z) => { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); o.castShadow = true; rotor.add(o); return o; };
    add(new THREE.CylinderGeometry(0.05, 0.07, 0.03, 32), GOLD, 0, 0.098, 0);
    add(new THREE.CylinderGeometry(0.016, 0.022, 0.11, 20), CHROME, 0, 0.165, 0);
    for (let i = 0; i < 4; i++) { const a = (i * Math.PI) / 2; const arm = add(new THREE.CylinderGeometry(0.007, 0.009, 0.14, 12), CHROME, Math.cos(a) * 0.07, 0.19, Math.sin(a) * 0.07); arm.rotation.z = Math.PI / 2; arm.rotation.y = -a; add(new THREE.SphereGeometry(0.016, 16, 12), GOLD, Math.cos(a) * 0.145, 0.19, Math.sin(a) * 0.145); }
    add(new THREE.SphereGeometry(0.022, 18, 14), GOLD, 0, 0.235, 0); add(new THREE.ConeGeometry(0.012, 0.03, 12), CHROME, 0, 0.268, 0); }
  // ボール（白・うすい帯の模様：ころがると回って見える）
  const ballTex = (() => { const cv = document.createElement('canvas'); cv.width = 64; cv.height = 32; const g = cv.getContext('2d'); g.fillStyle = '#fbfaf4'; g.fillRect(0, 0, 64, 32); g.fillStyle = '#b8c4d8'; g.fillRect(0, 13, 64, 6); g.fillRect(14, 0, 4, 32); g.fillRect(46, 0, 4, 32); const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; return t; })();
  const ball = new THREE.Mesh(new THREE.SphereGeometry(BR, 24, 18), new THREE.MeshStandardMaterial({ map: ballTex, roughness: 0.12, metalness: 0.1 })); ball.castShadow = true; G.add(ball);

  // ---------- 物理 ----------
  const S = { alpha: 0, om: 0.6, spinning: false, settle: 0, bets: [], amt: 1, numOpen: false, last: null, toss: null, hits: 0 };
  const B = { x: 0, z: 0, vx: 0, vz: 0, hop: 0, vy: 0 };
  const seeded = (a) => () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  let rnd = Math.random;
  const setPolar = (r, a) => { B.x = Math.cos(a) * r; B.z = Math.sin(a) * r; };
  setPolar(0.295, 0.5 * SEC); // はじめは 0 のポケットに
  const q = new THREE.Quaternion(), ax = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
  const onRotor = (r) => r < R.rot + 0.001;
  function step(h) {
    S.alpha += S.om * h;
    if (S.toss) return;
    const r = Math.hypot(B.x, B.z) || 1e-6, nx = B.x / r, nz = B.z / r;
    const sx = onRotor(r) ? -S.om * B.z : 0, sz = onRotor(r) ? S.om * B.x : 0; // 下の面の速さ（回る盤の上なら盤といっしょ）
    const [, sl] = surf(r);
    const air = B.hop > 0.0005;
    if (!air) { B.vx -= 9.8 * sl * nx * h; B.vz -= 9.8 * sl * nz * h; } // 坂で内へ
    // ころがりの抵抗（下の面に対する速さを減らす）：溝は小さく、ポケットの中は大きい
    let rx = B.vx - sx, rz = B.vz - sz; const rv = Math.hypot(rx, rz);
    if (!air && rv > 1e-6) { const mu = r < R.pk + 0.004 ? 1.1 : r < R.rot ? 0.6 : r < R.track ? 0.45 : 0.32, dv = Math.min(rv, mu * h); rx -= (rx / rv) * dv; rz -= (rz / rv) * dv; B.vx = sx + rx; B.vz = sz + rz; }
    B.x += B.vx * h; B.z += B.vz * h;
    if (!air && B.vy <= 0) { B.hop = 0; B.vy = 0; }
    if (air || B.vy > 0) { B.vy -= 9.8 * h; B.hop = Math.max(0, B.hop + B.vy * h); if (B.hop === 0) B.vy = Math.abs(B.vy) > 0.08 ? -B.vy * 0.3 : 0; }
    // 外の壁
    let r2 = Math.hypot(B.x, B.z); const n2x = B.x / r2, n2z = B.z / r2;
    if (r2 > R.wall - BR) { B.x = n2x * (R.wall - BR); B.z = n2z * (R.wall - BR); const vr = B.vx * n2x + B.vz * n2z; if (vr > 0) { B.vx -= vr * 1.25 * n2x; B.vz -= vr * 1.25 * n2z; } r2 = R.wall - BR; }
    // 回る盤のまん中の山のかべ
    if (r2 < R.hub + BR) { B.x = n2x * (R.hub + BR); B.z = n2z * (R.hub + BR); const svx = -S.om * B.z, svz = S.om * B.x, vr = (B.vx - svx) * n2x + (B.vz - svz) * n2z; if (vr < 0) { B.vx -= vr * 1.4 * n2x; B.vz -= vr * 1.4 * n2z; } r2 = R.hub + BR; }
    const by = () => surf(Math.hypot(B.x, B.z))[0] + BR * Math.hypot(1, surf(Math.hypot(B.x, B.z))[1]) + B.hop;
    // 菱形のでっぱり：当たると跳ね返り、少し浮く
    if (r2 > DIA.r - 0.05 && r2 < DIA.r + 0.05) for (const d of dias) {
      const dx = B.x - d.x, dz = B.z - d.z, dd = Math.hypot(dx, dz), lim = BR + DIA.hit; if (dd >= lim || B.hop > 0.012) continue;
      const ux = dx / dd, uz = dz / dd; B.x = d.x + ux * lim; B.z = d.z + uz * lim; const vn = B.vx * ux + B.vz * uz;
      if (vn < 0) { B.vx -= vn * 1.55 * ux; B.vz -= vn * 1.55 * uz; B.vy = Math.min(0.45, -vn * 0.35 + 0.08); B.hop = Math.max(B.hop, 0.001); S.hits++; }
    }
    // ポケットの仕切り（盤といっしょに回る）：横から当たると跳ね返る（上を越えるほど浮いていれば当たらない）
    if (r2 < R.pk + BR * 0.6 && r2 > R.hub) {
      const a = Math.atan2(B.z, B.x) - S.alpha, k = Math.round(a / SEC), g = (a - k * SEC) * r2, lim = BR + 0.002;
      if (Math.abs(g) < lim && by() - BR < 0.0342) {
        const sgn = Math.sign(g) || 1, na = S.alpha + k * SEC + (sgn * lim) / r2; B.x = Math.cos(na) * r2; B.z = Math.sin(na) * r2;
        const tx = -Math.sin(na), tz = Math.cos(na), svx = -S.om * B.z, svz = S.om * B.x, vt = (B.vx - svx) * tx + (B.vz - svz) * tz;
        if (vt * sgn < 0) { const dv = -vt * 1.6; B.vx += dv * tx; B.vz += dv * tz; const ux = Math.cos(na), uz = Math.sin(na); const kick = (rnd() - 0.5) * 0.12; B.vx += ux * kick; B.vz += uz * kick; B.vy = Math.min(0.3, Math.abs(vt) * 0.35); B.hop = Math.max(B.hop, 0.001); S.hits++; }
      }
    }
  }
  function settleCheck(dt) {
    if (!S.spinning || S.toss) return;
    const r = Math.hypot(B.x, B.z), rv = Math.hypot(B.vx + S.om * B.z, B.vz - S.om * B.x);
    if (r < R.pk && rv < 0.03 && B.hop < 0.0005) S.settle += dt; else S.settle = 0;
    if (S.settle > 0.6) {
      S.spinning = false; S.settle = 0;
      const a = ((Math.atan2(B.z, B.x) - S.alpha) % (Math.PI * 2) + Math.PI * 4) % (Math.PI * 2), n = ORDER[Math.floor(a / SEC) % N]; S.last = n;
      let win = S.bets.reduce((s, b) => s + betWins(b, n), 0); const cn = { red: '赤', black: '黒', green: '緑' }[colorOf(n)];
      if (S.srv) { if (S.srv.n !== n) console.warn('roulette: 台', n, '受け口', S.srv.n); win = S.srv.back; A.coin.done(S.srv); S.srv = null; }
      else if (win) A.coinAdd(win);
      if (win && A.best) A.best('roulette', win); // みんなのランキング（1 回の当たりの最高）
      S.bets = [];
      A.say(win ? `${n}（${cn}）あたり！ +${win} 枚` : `${n}（${cn}）はずれ`);
      A.pop(win ? `+${win}` : `${n}`, new THREE.Vector3(B.x, 0.12, B.z), win ? '#ffe45a' : '#ffffff');
      A.ctlUi();
    }
  }
  // 賭ける：押すたびに、選んだ枚数をその場所に足す（島コインはその時に出す。「取り消し」で全部もどる）
  const betKey = (b) => (b.type === 'num' ? `n${b.n}` : b.type);
  function place(type, n) {
    if (S.spinning) return false;
    const tot = S.bets.reduce((s, b) => s + b.amt, 0);
    if (A.coin) { if (A.coin.have() - tot < S.amt) { A.say('コインが足りません'); return false; } if (tot + S.amt > A.coin.max) { A.say(`1 回 ${A.coin.max} 枚まで`); return false; } }
    else if (!A.spend(S.amt)) { A.say('コインが足りません'); return false; }
    const k = betKey({ type, n }), b = S.bets.find((x) => betKey(x) === k);
    if (b) b.amt += S.amt; else S.bets.push(type === 'num' ? { type, n, amt: S.amt } : { type, amt: S.amt });
    A.say(''); return true;
  }
  function undo() { if (S.spinning || !S.bets.length) return; const t = S.bets.reduce((s, b) => s + b.amt, 0); if (!A.coin) A.coinAdd(t); S.bets = []; A.say(`取り消して ${t} 枚もどしました`); }
  // 回す：盤を回し、ボールを外周の溝へ投げ入れる（ポケットから溝まで、上を通って移る）
  function spin() {
    if (S.spinning) return;
    if (!S.bets.length) { A.say('先に賭けるところを押してね'); return; }
    if (A.coin) { // 島コイン：賭けを受け口に送り、止まる数（n）と払い戻しをもらってから投げる
      if (S.asking) return; S.asking = true; A.say('…');
      A.coin.spin(S.bets.map((b) => ({ ...b }))).then((r) => { S.asking = false; S.srv = r; throwBall(r.n); }, (e) => { S.asking = false; A.say(String((e && e.message) || e).slice(0, 20)); });
      return;
    }
    throwBall(null);
  }
  function throwBall(target) {
    closeNum(); S.numOpen = false; S.spinning = true; S.settle = 0; S.hits = 0; S.om = 1.1 + Math.random() * 0.3;
    const a0 = Math.random() * Math.PI * 2, from = new THREE.Vector3(B.x, 0, B.z);
    S.toss = { t: 0, from, a0, r0: Math.hypot(B.x, B.z), y0: ball.position.y }; S.shift = null;
    const seed = (Math.random() * 4294967296) >>> 0;
    if (target != null) { const p = landIndex(seed), qi = ORDER.indexOf(target); if (p >= 0) { const j = (((p - qi) % N) + N) % N, all = j * SEC; S.shift = { all, left: all }; } }
    else rnd = seeded(seed);
    A.say('ボールを投げた！'); A.ctlUi();
  }
  function tossStep(dt) {
    const T = S.toss; T.t += dt; const u = Math.min(1, T.t / 0.45), a = Math.atan2(T.from.z, T.from.x);
    let da = T.a0 - a; da = Math.atan2(Math.sin(da), Math.cos(da));
    const rr = T.r0 + (R.wall - BR - 0.002 - T.r0) * u, aa = a + da * u; setPolar(rr, aa); B.hop = Math.sin(u * Math.PI) * 0.16 + (1 - u) * 0.0 ;
    if (u >= 1) { S.toss = null; B.hop = 0; B.vy = 0; const sp = 2.5 + rnd() * 0.35, tx = -Math.sin(aa), tz = Math.cos(aa); B.vx = -tx * sp; B.vz = -tz * sp; }
  }
  let acc = 0; const prev = new THREE.Vector3();
  // 1/240 秒ぶん：盤の減速・投げる動き・物理。島コインの時は、投げている間に盤を shift だけ足して回す（止まるポケットを受け口の数に合わせる）
  function sub(h) {
    if (S.spinning) S.om = Math.max(0.5, S.om - 0.02 * h);
    if (S.toss) { if (S.shift) { const k = Math.min(S.shift.left, S.shift.all * h / 0.45); S.alpha += k; S.shift.left -= k; } tossStep(h); if (!S.toss && S.shift) { S.alpha += S.shift.left; S.shift = null; } }
    step(h);
  }
  // 同じ種で先に回してみて、止まるポケットの番号（ORDER の何番目）を返す。台の様子はもとにもどす
  function landIndex(seed) {
    const s0 = { alpha: S.alpha, om: S.om, toss: S.toss && { ...S.toss }, hits: S.hits }, b0 = { ...B }, a0 = acc; let st = 0, idx = -1;
    rnd = seeded(seed);
    for (let i = 0; i < 240 * 60 && idx < 0; i++) {
      sub(1 / 240);
      if (S.toss) continue;
      const r = Math.hypot(B.x, B.z), rv = Math.hypot(B.vx + S.om * B.z, B.vz - S.om * B.x);
      if (r < R.pk && rv < 0.03 && B.hop < 0.0005) st += 1 / 240; else st = 0;
      if (st > 0.6) { const a = ((Math.atan2(B.z, B.x) - S.alpha) % (Math.PI * 2) + Math.PI * 4) % (Math.PI * 2); idx = Math.floor(a / SEC) % N; }
    }
    Object.assign(S, s0); Object.assign(B, b0); acc = a0; rnd = seeded(seed);
    return idx;
  }
  function update(dt) {
    if (!S.spinning) S.om += (0.6 - S.om) * Math.min(1, dt * 0.3); // 止まっている時はゆっくり回す
    acc += dt; while (acc >= 1 / 240) { sub(1 / 240); settleCheck(1 / 240); acc -= 1 / 240; }
    rotor.rotation.y = -S.alpha;
    prev.copy(ball.position);
    const r = Math.hypot(B.x, B.z), [hh, sl] = surf(r);
    ball.position.set(B.x, hh + BR * Math.hypot(1, sl) + B.hop, B.z);
    // ころがった向きに回す（下の面に対して動いた分。盤といっしょに回っている時は回さない）
    let dx = ball.position.x - prev.x, dz = ball.position.z - prev.z;
    if (onRotor(r) && !S.toss) { dx -= -S.om * B.z * dt; dz -= S.om * B.x * dt; }
    const dl = Math.hypot(dx, dz); if (dl > 1e-6 && B.hop < 0.002) { ax.set(dz, 0, -dx).normalize(); q.setFromAxisAngle(ax, dl / BR); ball.quaternion.premultiply(q); }
  }
  for (let i = 0; i < 30; i++) update(1 / 30); // はじめの置き場所をなじませる

  let numEl = null;
  const closeNum = () => { if (numEl) { numEl.remove(); numEl = null; } };
  // 数字の表：7 列の押しやすいマス。押すたびにその数字へ賭ける（賭けたマスは金のわくと枚数）。表は「とじる」まで開いたまま
  function openNum(el) {
    closeNum(); const view = el.parentElement && el.parentElement.querySelector('.arc-view'); if (!view) return;
    numEl = document.createElement('div'); numEl.className = 'rl-num';
    const on = (n) => S.bets.find((b) => b.type === 'num' && b.n === n);
    numEl.innerHTML = `<div class="hd"><span>数字に ${S.amt} 枚ずつ（当たると 36 倍）</span><button type="button" class="x">とじる</button></div><div class="gd">` +
      Array.from({ length: 37 }, (_, n) => { const b = on(n); return `<button type="button" data-n="${n}"${b ? ' class="on"' : ''} style="background:${n === 0 ? '#14a04a' : RED.has(n) ? '#e0283e' : '#2a2228'}">${n}${b ? `<b>${b.amt}</b>` : ''}</button>`; }).join('') + '</div>';
    numEl.querySelector('.x').onclick = () => { S.numOpen = false; closeNum(); A.ctlUi(); };
    numEl.querySelectorAll('.gd button').forEach((b) => (b.onclick = () => { if (place('num', +b.dataset.n)) A.ctlUi(); }));
    view.append(numEl);
  }
  const nameOf = (b) => (b.type === 'num' ? `${b.n}番` : BETS.find((x) => x[0] === b.type)[1]);
  // 賭けの一覧（1 行）：入りきらない分は「ほか N」にまとめる（文字のとちゅうで切らない）
  function listText(maxW) {
    if (!S.bets.length) return '賭けるところを押してね';
    const tot = S.bets.reduce((s, b) => s + b.amt, 0), w = (s) => [...s].reduce((a, c) => a + (c.charCodeAt(0) < 256 ? 0.56 : 1), 0);
    const items = S.bets.map((b) => `${nameOf(b)} ${b.amt}`);
    for (let k = items.length; k >= 1; k--) { const s = items.slice(0, k).join('・') + (k < items.length ? ` ほか${items.length - k}` : '') + `（計 ${tot} 枚）`; if (w(s) <= maxW || k === 1) return s; }
    return '';
  }
  return {
    scene, S, B, step, spin,
    // 盤は、上の数・ひとことと下のボタンの間（すき間）に収める。ボタンが遊ぶ欄の上にのる時（タブの中）は、その分を除いた高さで合わせ、setViewOffset で上へずらす
    view(cam, aspect) {
      const vEl = S.ctlEl && S.ctlEl.closest('.arc-view');
      let W = 0, H = 0, top = 0, bot = 0;
      if (vEl) {
        W = vEl.clientWidth; H = vEl.clientHeight; bot = S.ctlEl.offsetHeight + 22; // 台の手前の側面がボタンにかからないよう少し空ける
        const hd = vEl.querySelector('.arc-hud'), m = vEl.querySelector('.arc-msg');
        top = (hd ? hd.offsetTop + hd.offsetHeight : 0) + ((m && m.offsetHeight) || 40) + 8;
      }
      const hh = W && H ? Math.max(H * 0.4, H - top - bot) : 0, a2 = hh ? W / hh : aspect;
      const c = new THREE.Vector3(0, 0.04, 0.02), w = 1.42, h = 1.12, t = Math.tan(THREE.MathUtils.degToRad(cam.fov / 2)), d = Math.max(h / 2 / t, w / 2 / (t * a2)) * 1.02;
      const v = new THREE.Vector3(0, 1.25, 1).normalize(); cam.aspect = a2; cam.position.copy(c).addScaledVector(v, d); cam.lookAt(c);
      if (hh) cam.setViewOffset(W, hh, 0, -(H - hh - bot), W, H); else cam.clearViewOffset();
      cam.updateProjectionMatrix();
    },
    update, insert: spin, tap() {}, busy: () => S.spinning,
    ctl(el) {
      closeNum();
      const dis = S.spinning ? ' disabled' : '';
      const amtOn = (k) => S.bets.filter((b) => (k === 'num' ? b.type === 'num' : b.type === k)).reduce((s, b) => s + b.amt, 0);
      const chip = ([k, n]) => { const a = amtOn(k); return `<button type="button" class="rl-chip${k === 'red' ? ' red' : k === 'black' ? ' black' : ''}${k === 'num' ? ' wide' : ''}${a ? ' on' : ''}" data-b="${k}"${dis}>${a ? '✓' : ''}${k === 'num' ? '数字をえらぶ' : n}${a ? `<b>${a}</b>` : ''}</button>`; };
      el.innerHTML = '<div class="rl-wrap">' +
        `<div class="rl-row">${AMOUNTS.map((a) => `<button type="button" class="rl-amt${S.amt === a ? ' on' : ''}" data-m="${a}"${dis}>${a} 枚</button>`).join('')}<button type="button" class="rl-spin" data-a="spin"${dis}>回す</button></div>` +
        `<div class="rl-bets">${BETS.map(chip).join('')}</div>` +
        `<div class="rl-row"><div class="rl-list"></div><button type="button" class="rl-undo" data-a="undo"${dis || (S.bets.length ? '' : ' disabled')}>取り消し</button></div></div>`;
      const li = el.querySelector('.rl-list'); li.textContent = listText(Math.max(10, ((li.clientWidth || 220) - 20) / 13.2));
      el.querySelectorAll('[data-b]').forEach((b) => (b.onclick = () => { const k = b.dataset.b; if (k === 'num') { S.numOpen = true; openNum(el); return; } if (place(k)) A.ctlUi(); }));
      el.querySelectorAll('[data-m]').forEach((b) => (b.onclick = () => { S.amt = +b.dataset.m; A.ctlUi(); }));
      el.querySelector('[data-a="spin"]').onclick = spin;
      el.querySelector('[data-a="undo"]').onclick = () => { undo(); A.ctlUi(); };
      if (S.numOpen && !S.spinning) openNum(el);
      const h = el.offsetHeight; if (S.ctlEl !== el || S.ctlH !== h) { S.ctlEl = el; S.ctlH = h; if (A.reView) A.reView(); } // ボタンの高さが変わったら盤を置き直す
    },
    place, undo,
    leave() { closeNum(); S.numOpen = false; if (!S.spinning && S.bets.length) { if (!A.coin) A.coinAdd(S.bets.reduce((s, b) => s + b.amt, 0)); S.bets = []; } },
    key(e, down) { if (down && (e.key === ' ' || e.key === 'Enter')) { spin(); return true; } return false; },
    hud: () => `<span><img src="icons/coin.svg" alt="コイン" style="width:1.1em;height:1.1em;vertical-align:-.2em;image-rendering:pixelated;margin-right:3px">${A.coin ? A.coin.have() : A.coins()}</span>`,
    start: () => A.say('賭けるところを押して「回す」'),
  };
}

// 洞窟の中（cave.html）。3 つ目の島の山の斜面に自然にできた洞窟を、入口 → 中で掘る村人 → 地底湖の順に見せる（くり返し）。
//   持ち主が「いい感じ」と言った見本（動画の cave_world.js）と同じ作り方：地形は js/worldgen.js。
//   ・入口：山の急な斜面のふもと（findSlope）から、3 マスで 1 段ずつゆるく下るトンネルを掘り（carveTunnel）、奥で深い空洞へつなぐ
//     （自然生成の洞窟は地上まで横に開かないため）。掘った跡は、となりのチャンクにも渡す（境目の面がぬけて壁が透けないように）
//   ・鉄は細い鉱脈、金はまれに 1 個（ダイヤは出さない）。地底湖は水面を泳ぐ黒い魚影
//   村人が 200 人になって洞窟が開くまでは、3D を作らずに「まだ閉じています」だけ出す（見本は ?demo=1）
import * as THREE from 'three';
import { meshChunk, lavaSpots, CH, B } from './worldgen.js';
import { buildCaveSite } from './cavesite.js';
import { XRAY, xrayGLSL, patchXray } from './godcam.js';
import { makeCharacter, animate, setTool } from './character.js';

const box = document.getElementById('cv3d'), capEl = document.getElementById('cvcap');
let W = box.clientWidth || 800, H = box.clientHeight || 450;
const MOBILE = Math.min(innerWidth, innerHeight) < 600;
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, MOBILE ? 1.5 : 2)); renderer.setSize(W, H);
box.prepend(renderer.domElement);
const scene = new THREE.Scene();
const SKY_DAY = new THREE.Color(0x9cc8e8), SKY_CAVE = new THREE.Color(0x07080a);
scene.background = SKY_DAY.clone();
const VIEW = 12 * CH;
const camera = new THREE.PerspectiveCamera(60, W / H, 0.1, VIEW * 1.5);
addEventListener('resize', () => { W = box.clientWidth; H = box.clientHeight; renderer.setSize(W, H); camera.aspect = W / H; camera.updateProjectionMatrix(); });
const hemi = new THREE.HemisphereLight(0xeaf2ff, 0x5a5040, 1.0); scene.add(hemi);
const sunL = new THREE.DirectionalLight(0xfff0d8, 1.4); sunL.position.set(0.5, 1, 0.3); scene.add(sunL);
const NL = 10;
const plights = Array.from({ length: 4 }, () => { const l = new THREE.PointLight(0xffa850, 0, 12, 1.4); scene.add(l); return l; });

// ---------- 地形のシェーダー（洞窟デモと同じ） ----------
const U = {
  uSun: { value: new THREE.Vector3(0.45, 0.85, 0.3).normalize() },
  uSkyK: { value: 1 }, uFogC: { value: new THREE.Color() }, uFogN: { value: VIEW * 0.55 }, uFogF: { value: VIEW * 0.98 },
  uLP: { value: Array.from({ length: NL }, () => new THREE.Vector4(0, -999, 0, 1)) },
  uLC: { value: Array.from({ length: NL }, () => new THREE.Vector3()) },
  uTime: { value: 0 }, uAmb: { value: new THREE.Vector3(0.035, 0.035, 0.045) },
  ...XRAY,
};
const VS = `
attribute float sky; varying vec3 vC; varying vec3 vN; varying vec3 vW; varying float vSky; varying float vOre;
void main() { vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; vN = normal; vC = color; float s = sky * 255.0 + 0.5; vOre = mod(floor(s), 2.0); vSky = floor(s / 60.0) / 4.0; gl_Position = projectionMatrix * viewMatrix * w; }`;
const FS = (kind) => `
uniform vec3 uSun; uniform float uSkyK; uniform vec3 uFogC; uniform float uFogN; uniform float uFogF; uniform vec4 uLP[${NL}]; uniform vec3 uLC[${NL}]; uniform float uTime; uniform vec3 uAmb;
${xrayGLSL.pars}
varying vec3 vC; varying vec3 vN; varying vec3 vW; varying float vSky; varying float vOre;
float h3(vec3 p) { return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
void main() {
  ${xrayGLSL.test.replace(/W_POS/g, 'vW')}
  vec3 cell = floor(vW - vN * 0.5);
  vec3 col = vC;
  vec3 f = fract(vW);
  if (vOre > 0.5) { vec3 sub = floor(vW * 4.0 - vN * 0.1); col = h3(sub) > 0.62 ? vC * 1.25 : vec3(0.5, 0.5, 0.52) * (0.85 + 0.3 * h3(sub + 7.0)); }
  col *= 0.9 + 0.18 * h3(cell);
  vec3 a = abs(vN);
  float e = 1.0;
  if (a.x < 0.5) e = min(e, min(f.x, 1.0 - f.x));
  if (a.y < 0.5) e = min(e, min(f.y, 1.0 - f.y));
  if (a.z < 0.5) e = min(e, min(f.z, 1.0 - f.z));
  col *= mix(0.8, 1.0, smoothstep(0.0, 0.06, e));
  ${kind === 'lava' ? `
  float fl = 0.85 + 0.15 * sin(uTime * 2.0 + h3(cell) * 6.0);
  vec3 c = mix(vec3(1.0, 0.35, 0.05), vec3(1.0, 0.8, 0.2), h3(floor(vW * 2.0) + floor(uTime))) * fl * 1.3;
  float d = distance(cameraPosition, vW); c = mix(c, uFogC, smoothstep(uFogN, uFogF, d) * 0.7);
  gl_FragColor = vec4(c, 1.0);` : `
  float face = a.y > 0.5 ? (vN.y > 0.0 ? 1.0 : 0.55) : (a.x > 0.5 ? 0.82 : 0.68);
  float sk = pow(vSky, 1.7) * uSkyK;
  vec3 light = vec3(sk * (0.55 + 0.6 * max(dot(vN, uSun), 0.0)) * (0.6 + 0.4 * face)) + uAmb * face;
  for (int i = 0; i < ${NL}; i++) {
    vec3 L = uLP[i].xyz - vW; float d = length(L); float at = clamp(1.0 - d / uLP[i].w, 0.0, 1.0);
    light += uLC[i] * at * at * (0.45 + 0.55 * max(dot(vN, L / max(d, 0.001)), 0.0));
  }
  vec3 c = col * light;
  float d = distance(cameraPosition, vW);
  c = mix(c, uFogC, smoothstep(uFogN, uFogF, d));
  gl_FragColor = vec4(c, ${kind === 'water' ? '0.74' : '1.0'});`}
}`;
const mk = (kind) => new THREE.ShaderMaterial({ uniforms: U, vertexShader: VS, fragmentShader: FS(kind), vertexColors: true, transparent: kind === 'water', depthWrite: kind !== 'water', side: kind === 'water' ? THREE.DoubleSide : THREE.FrontSide });
const MAT = { opaque: mk('opaque'), water: mk('water'), lava: mk('lava') };
function geoOf(m) {
  if (!m.idx.length) return null;
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(m.pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(m.nor, 3));
  g.setAttribute('color', new THREE.BufferAttribute(m.col, 3, true));
  g.setAttribute('sky', new THREE.BufferAttribute(m.sky, 1, true));
  g.setIndex(new THREE.BufferAttribute(m.idx, 1));
  g.computeBoundingSphere();
  return g;
}

// ---------- 場所さがし（js/cavesite.js） ----------
const { GEN, SITE, SEED, EDITS, blockAt, air, sol, solid, floorAt, ORES } = buildCaveSite();

// ---------- チャンクを作る（動画の間ずっと同じ。場所の近くだけ細かく） ----------
const pts = [SITE.mouth.p, SITE.cavern, SITE.lake, ...SITE.spots.map((s) => s.stand), ...SITE.path];
const lavaAll = [];
{
  const c0 = SITE.mouth.p, R = MOBILE ? 5 : 8; // スマホは近くのチャンクだけ
  for (let cz = Math.floor(c0[2] / CH) - R; cz <= Math.floor(c0[2] / CH) + R; cz++) for (let cx = Math.floor(c0[0] / CH) - R; cx <= Math.floor(c0[0] / CH) + R; cx++) {
    const near = Math.min(...pts.map((p) => Math.max(Math.abs(cx - Math.floor(p[0] / CH)), Math.abs(cz - Math.floor(p[2] / CH)))));
    const lod = near <= 2 ? 1 : near <= 6 ? 2 : 4;
    const g = GEN.generate(cx, cz, { pad: lod, caves: lod === 1 });
    // 掘った跡は、となりのチャンクの分も（境目の面がぬけて透けないように）
    let ed = null;
    if (lod === 1) for (let nz = -1; nz <= 1; nz++) for (let nx = -1; nx <= 1; nx++) {
      const src = EDITS.get((cx + nx) + ',' + (cz + nz)); if (!src) continue;
      for (const [k, v] of src) { const [lx, y, lz] = k.split(',').map(Number), X = lx + nx * CH, Z = lz + nz * CH;
        if (X < -g.pad || X >= CH + g.pad || Z < -g.pad || Z >= CH + g.pad) continue; (ed || (ed = new Map())).set(X + ',' + y + ',' + Z, v); }
    }
    const mesh = meshChunk(g, lod, ed);
    const group = new THREE.Group(); group.position.set(cx * CH, 0, cz * CH);
    for (const kind of ['opaque', 'water', 'lava']) { const ge = geoOf(mesh[kind]); if (ge) { const mm = new THREE.Mesh(ge, MAT[kind]); mm.renderOrder = kind === 'water' ? 2 : 0; group.add(mm); } }
    scene.add(group);
    if (lod === 1) for (const [x, y, z] of lavaSpots(g)) lavaAll.push([cx * CH + x, y, cz * CH + z]);
  }
}

// ---------- 村人・たいまつ ----------
const torchMat = { stick: new THREE.MeshLambertMaterial({ color: 0x7a5230 }), flame: new THREE.MeshBasicMaterial({ color: 0xffb040 }), core: new THREE.MeshBasicMaterial({ color: 0xfff0a0 }) };
function makeTorch() { const g = new THREE.Group(); const s = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.6, 0.12), torchMat.stick); s.position.y = 0.3; g.add(s); const f = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.22, 0.2), torchMat.flame); f.position.y = 0.68; g.add(f); const c = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.12, 0.1), torchMat.core); c.position.y = 0.78; g.add(c); g.userData.flame = f; return g; }
const lightSrc = [], torches = [];
const person = (i, tool) => { const ch = makeCharacter(`skins/skin_${String(i).padStart(3, '0')}.png`, { scale: 1 }); ch.traverse((o) => { if (o.isMesh) patchXray(o.material); }); if (tool) setTool(ch, tool); scene.add(ch); return ch; };
const placeTorch = (p) => { const t = makeTorch(); t.position.set(p[0], p[1] - 0.4, p[2]); t.traverse((o) => { if (o.isMesh) patchXray(o.material); }); scene.add(t); torches.push(t); lightSrc.push({ pos: new THREE.Vector3(p[0], p[1] + 0.4, p[2]), col: [1.0, 0.8, 0.55], r: 13, flick: p[0] }); };
// 口の両わきにたいまつ（村人がつけた目印）
{ const [x, y, z] = SITE.mouth.p, [dx, dz] = SITE.mouth.d;
  for (const s of [-1, 1]) { const tx = x + 0.5 + dx * 3.5 + dz * s * 3.0, tz = z + 0.5 + dz * 3.5 + dx * s * 3.0; placeTorch([tx, floorAt(tx, tz, y + 3) + 0.4, tz]); } }
// 入っていく 3 人
const walkers = [person(3, 'torch'), person(7, 'pick'), person(11, null)];
// 鉱石を掘る人（2 人）と、たいまつを持つ人
const miners = SITE.spots.slice(0, 2).map((sp, i) => { const ch = person([5, 9][i], 'pick'); const [x, y, z] = sp.stand; ch.position.set(x + 0.5, y, z + 0.5); ch.rotation.y = Math.atan2(sp.face[0], sp.face[1]);
  const tp = [x + 0.5 - sp.face[1] * 1.1 + sp.face[0] * 0.8, y + 1.2, z + 0.5 + sp.face[0] * 1.1 + sp.face[1] * 0.8]; placeTorch(tp); return { ch, sp, t0: i * 0.37 }; });
// 地底湖：天井の青い光と岸のたいまつ。はねる魚
lightSrc.push({ pos: new THREE.Vector3(SITE.lake[0] + 0.5, SITE.lake[1] + 4, SITE.lake[2] + 0.5), col: [0.55, 0.85, 1.2], r: 22, flick: 0.3 });
{ const [a, b, c] = SITE.lakeCam; placeTorch([a, b - 1.0, c]); }
// 岸で釣る村人（湖を見る所から湖へ 2 マス・横へ 1.5 マス。床が水なら置かない）
if (false) { const [lx, ly, lz] = SITE.lake, c = SITE.lakeCam, vx = lx + 0.5 - c[0], vz = lz + 0.5 - c[2], n = Math.hypot(vx, vz) || 1;
  for (const [fw, sg] of [[2, 1.5], [2, -1.5], [1.2, 2], [1.2, -2], [2.5, 0.8], [2.5, -0.8], [3, 1.5], [3, -1.5]]) { const x = c[0] + vx / n * fw - vz / n * sg, z = c[2] + vz / n * fw + vx / n * sg, y = floorAt(x, z, Math.floor(c[1]) + 1);
    if (solid(blockAt(Math.floor(x), y - 1, Math.floor(z))) && air(Math.floor(x), y + 1, Math.floor(z))) { const ch = person(14, 'rod'); ch.position.set(x, y, z); ch.rotation.y = Math.atan2(vx, vz); miners.push({ ch, sp: null, t0: 0, pose: 'fish' }); break; } } }
// 魚影：水面のすぐ上にうすい黒い影（頭が +X）。大・中・小がゆっくり回る
const WY = SITE.lake[1] + 0.92;
const shadows = [[1.25, 1.6, 0.55, 0, 0, 0.3], [0.9, 2.3, -0.4, 1.2, -0.8, 2.1], [0.65, 1.2, 0.7, -1.0, 0.9, 4.0]].map(([sc, r, w, ox, oz, a0]) => {
  const s = new THREE.Shape(); s.absellipse(0, 0, 0.55, 0.2, 0, Math.PI * 2, false, 0);
  const tail = new THREE.Shape(); tail.moveTo(-0.45, 0); tail.lineTo(-0.8, 0.16); tail.lineTo(-0.8, -0.16); tail.lineTo(-0.45, 0);
  const m = new THREE.MeshBasicMaterial({ color: 0x050a12, transparent: true, opacity: 0.55, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4 });
  const g = new THREE.Group(); g.add(new THREE.Mesh(new THREE.ShapeGeometry(s), m), new THREE.Mesh(new THREE.ShapeGeometry(tail), m));
  g.scale.setScalar(sc); g.renderOrder = 5; g.visible = false; g.userData = { r, w, ox, oz, a0 }; scene.add(g); return g;
});
let fish;
{ const m = makeCharacter('skins/skin_000.png', { scale: 1 }); m.userData.showFish = { key: 'fish_hoshi', cm: 40 }; animate(m, 'showfish', 0);
  fish = m.userData.parts.fish; m.userData.parts.body.remove(fish); fish.scale.setScalar(2.4); scene.add(fish); }

// ---------- 文字 ----------
let lastCap = '';
function caption(text) { if (text !== lastCap) { lastCap = text; capEl.textContent = text; } }

// ---------- カメラと毎フレーム ----------
const ease = (k) => k * k * (3 - 2 * k);
const lerp3 = (a, b, k) => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
function setCam(p, l) { camera.position.set(...p); camera.lookAt(...l); }
const M = SITE.mouth, [mx, my, mz] = M.p, [mdx, mdz] = M.d;
const mc = [mx + 0.5, my, mz + 0.5];
// 掘る所を真横から見る位置
function mineCam(sp) {
  const [x, y, z] = sp.stand, f = sp.face; let best = null;
  for (const sg of [1, -1]) for (const d of [3.4, 2.8, 2.2]) {
    const px = x + 0.5 - f[1] * d * sg - f[0] * 1.2, pz = z + 0.5 + f[0] * d * sg - f[1] * 1.2;
    let free = 0; for (let k = 1; k <= 4; k++) { const t = k / 5; if (air(Math.floor(x + 0.5 + (px - x - 0.5) * t), y + 1, Math.floor(z + 0.5 + (pz - z - 0.5) * t))) free++; }
    if (air(Math.floor(px), y + 1, Math.floor(pz))) free += 2;
    const sc = free * 10 + d; if (!best || sc > best.sc) best = { sc, pos: [px, y + 1.6, pz] };
  }
  return { pos: best.pos, look: [x + 0.5 + f[0] * 0.5, y + 1.0, z + 0.5 + f[1] * 0.5] };
}
// カメラ選び：目標まで岩にさえぎられず、カメラが空気の中にある所（outside：地面より上＝山の外）
const blocks = (b) => b !== B.AIR && b !== B.WATER;
function los(a, b) { const d = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]), n = Math.ceil(d * 3); for (let i = 1; i < n; i++) { const f = i / n; if (blocks(blockAt(Math.floor(a[0] + (b[0] - a[0]) * f), Math.floor(a[1] + (b[1] - a[1]) * f), Math.floor(a[2] + (b[2] - a[2]) * f)))) return false; } return true; }
function findView(tgt, { dirs, dmin, dmax, hmin, hmax, spread = 60, outside = false, also = [] }) {
  let best = null;
  for (const [ux, uz] of dirs) for (let ang = -spread; ang <= spread; ang += 10) {
    const a = ang * Math.PI / 180, vx = ux * Math.cos(a) - uz * Math.sin(a), vz = ux * Math.sin(a) + uz * Math.cos(a);
    for (let d = dmin; d <= dmax; d += 0.5) for (let h = hmin; h <= hmax; h += 0.5) {
      const p = [tgt[0] + vx * d, tgt[1] + h, tgt[2] + vz * d];
      if (blocks(blockAt(Math.floor(p[0]), Math.floor(p[1]), Math.floor(p[2]))) || blocks(blockAt(Math.floor(p[0]), Math.floor(p[1] + 0.6), Math.floor(p[2])))) continue;
      if (outside && GEN.heightAt(Math.floor(p[0]), Math.floor(p[2])) > p[1] - 1.5) continue;
      if (!los(p, tgt) || also.some((q) => !los(p, q))) continue;
      const sc = -Math.abs(ang) * 0.04 - Math.abs(d - (dmin + dmax) / 2) * 0.25 - Math.abs(h - (hmin + hmax) / 2) * 0.15;
      if (!best || sc > best.sc) best = { sc, p };
    }
  }
  return best && best.p;
}
// ---------- 歩く道（外 → トンネル → 奥の空洞）。段差は手前でジャンプして上る ----------
const ROUTE = [];
for (let s = 10; s > 1.5; s -= 0.5) ROUTE.push([mc[0] + mdx * s, my, mc[2] + mdz * s]);
const OUT_N = ROUTE.length;
for (const q of SITE.tun) ROUTE.push([q[0], q[1], q[2]]);
const RL = [0]; for (let i = 1; i < ROUTE.length; i++) RL.push(RL[i - 1] + Math.hypot(ROUTE[i][0] - ROUTE[i - 1][0], ROUTE[i][2] - ROUTE[i - 1][2]));
const LEN = RL[RL.length - 1], OUT_L = RL[OUT_N - 1];
function at(s) { // 道の上の点 [x, 床の目安, z, 向きx, 向きz]
  s = Math.max(0, Math.min(LEN, s)); let i = 1; while (i < RL.length - 1 && RL[i] < s) i++;
  const a = ROUTE[i - 1], b = ROUTE[i], f = (s - RL[i - 1]) / Math.max(1e-6, RL[i] - RL[i - 1]);
  const vx = b[0] - a[0], vz = b[2] - a[2], n = Math.hypot(vx, vz) || 1;
  return [a[0] + vx * f, a[1] + (b[1] - a[1]) * f, a[2] + vz * f, vx / n, vz / n];
}
const DS = 0.1, FL = [];
for (let j = 0; j * DS <= LEN; j++) { const p = at(j * DS); FL.push(floorAt(p[0], p[2], Math.floor(p[1]) + 3)); }
const STEPS = []; for (let j = 1; j < FL.length; j++) if (FL[j] !== FL[j - 1]) STEPS.push({ s: j * DS, a: FL[j - 1], b: FL[j] });
function bodyY(s) {
  let y = FL[Math.max(0, Math.min(FL.length - 1, Math.round(s / DS)))];
  for (const st of STEPS) {
    if (st.b > st.a) { const s0 = st.s - 0.8, s1 = st.s + 0.1; if (s >= s0 && s < s1) { const p = (s - s0) / (s1 - s0); y = st.a + (st.b - st.a) * ease(p) + 0.45 * Math.sin(Math.PI * p); } }
    else { const s0 = st.s - 0.05, s1 = st.s + 0.5; if (s >= s0 && s < s1) { const p = (s - s0) / (s1 - s0); y = st.a + (st.b - st.a) * p * p; } }
  }
  return y;
}
// 時間わり：外 5 秒、トンネルは歩く速さ 3 マス/秒ぐらい（5〜10 秒）
// 奥の空洞で床が大きく下がる所の手前で止まる（落ちないように）
let SEND = LEN - 1;
// 歩くのは坂がゆるい所まで（3 マス進んで 3 マス以上下がる所の手前で止まる）
SEND = RL[OUT_N - 1 + SITE.gentle] - 1.0;
// カメラ用：床の高さを前後 4 マスでならした値（重みはつりがね形）
const CYS = FL.map((_, j) => { let a = 0, w = 0; for (let d = -40; d <= 40; d++) { const k = Math.max(0, Math.min(FL.length - 1, j + d)), q = Math.exp(-(d * d) / (2 * 18 * 18)); a += FL[k] * q; w += q; } return a / w; });
const camY = (s) => { const f = Math.max(0, Math.min(FL.length - 1, s / DS)), i = Math.floor(f), k = Math.min(FL.length - 1, i + 1); return CYS[i] + (CYS[k] - CYS[i]) * (f - i); };
const flAvg = (s) => { let a = 0, n = 0; for (let d = -1.5; d <= 1.5; d += 0.5) { a += FL[Math.max(0, Math.min(FL.length - 1, Math.round((s + d) / DS)))]; n++; } return a / n; };
const T1 = 5, TIN = Math.max(5, Math.min(10, (SEND - OUT_L - 4) / 3.0)), T2 = T1 + TIN, T3 = T2 + 5, TEND = T3 + 5;
const GAP = 1.6;
function leadS(t) { return t < T1 ? GAP * 2 + (OUT_L + 2) * (t / T1) : Math.min(SEND, GAP * 2 + OUT_L + 2 + (SEND - GAP * 2 - OUT_L - 2) * ((t - T1) / TIN)); }
// トンネルの壁ぎわにたいまつ（8 マスごと、左右こうごに）
SITE.tun.forEach((q, i) => { if (i < 10 || i % 16) return; const p = at(OUT_L + RL[OUT_N - 1 + i] - OUT_L), sg = (i / 16) % 2 ? 1 : -1, r = SITE.tunR[i] * 0.72;
  const x = q[0] - p[4] * sg * r, z = q[2] + p[3] * sg * r, y = floorAt(x, z, Math.floor(q[1]) + 3);
  if (air(Math.floor(x), y, Math.floor(z)) && sol(Math.floor(x), y - 1, Math.floor(z))) placeTorch([x, y + 0.4, z]); });
const MT = [mc[0] - mdx * 1.5, my + 2.0, mc[2] - mdz * 1.5]; // 入口の口のまん中
const AV = findView(MT, { dirs: [[mdx, mdz]], dmin: 12, dmax: 22, hmin: 3, hmax: 10, spread: 50, outside: true, also: [[mc[0] + mdx * 8, my + 1, mc[2] + mdz * 8]] })
  || [mc[0] + mdx * 16, my + 6, mc[2] + mdz * 16];
let sp0 = SITE.spots[0], f0, ST, BV = null;
for (const sp of SITE.spots) {
  const f = sp.face, st = [sp.stand[0] + 0.5 + f[0] * 0.4, sp.stand[1] + 1.1, sp.stand[2] + 0.5 + f[1] * 0.4];
  const v = findView(st, { dirs: [[-f[1], f[0]], [f[1], -f[0]], [-f[0], -f[1]]], dmin: 1.8, dmax: 5.5, hmin: 0, hmax: 2.4, spread: 70, also: [[sp.ore[0] + 0.5, sp.ore[1] + 0.5, sp.ore[2] + 0.5]] });
  if (v) { sp0 = sp; BV = v; break; }
}
if (!miners.some((m) => m.sp === sp0) && !BV) { /* 見つからない時は 1 人目のまま */ } else if (!miners.some((m) => m.sp === sp0)) { const m = miners[0]; const [x, y, z] = sp0.stand; m.sp = sp0; m.ch.position.set(x + 0.5, y, z + 0.5); m.ch.rotation.y = Math.atan2(sp0.face[0], sp0.face[1]); placeTorch([x + 0.5 - sp0.face[1] * 1.1 + sp0.face[0] * 0.8, y + 1.2, z + 0.5 + sp0.face[0] * 1.1 + sp0.face[1] * 0.8]); }
f0 = sp0.face; ST = [sp0.stand[0] + 0.5 + f0[0] * 0.4, sp0.stand[1] + 1.1, sp0.stand[2] + 0.5 + f0[1] * 0.4];
// 見つからない時は、掘る人の肩ごしに後ろから（findSpots で後ろ 3 マスは空いている）
let MC = null;
{ // 広げた所から、ななめ後ろで人と鉱石の壁を一緒に
  const [x, y, z] = sp0.stand, sx = -f0[1], sz = f0[0];
  MC = { pos: [x + 0.5 - f0[0] * 3.3 + sx * 1.5, y + 2.0, z + 0.5 - f0[1] * 3.3 + sz * 1.5], look: [x + 0.5 + f0[0] * 0.9 - sx * 0.3, y + 1.1, z + 0.5 + f0[1] * 0.9 - sz * 0.3] };
}
if (!MC) { // 少しはなれた所から、掘っている人と壁が見えるように
  const v = findView(ST, { dirs: [[1, 0], [-1, 0], [0, 1], [0, -1]], dmin: 3.5, dmax: 8, hmin: 0.3, hmax: 2.5, spread: 40 });
  if (v) MC = { pos: v, look: [ST[0] + f0[0] * 0.4, ST[1], ST[2] + f0[1] * 0.4] };
}
if (!MC) { // 横が 1 マス空いている側から、ななめ後ろ（鉱石が人にかくれない）
  const [x, y, z] = sp0.stand, OC = [sp0.ore[0] + 0.5, sp0.ore[1] + 0.5, sp0.ore[2] + 0.5];
  for (const sg of [1, -1]) { const sx = -f0[1] * sg, sz = f0[0] * sg; if (air(x + sx, y + 1, z + sz) && air(x + sx, y + 2, z + sz) && air(x + sx - f0[0], y + 1, z + sz - f0[1])) { MC = { pos: [x + 0.5 + sx * 0.95 - f0[0] * 2.3, y + 2.1, z + 0.5 + sz * 0.95 - f0[1] * 2.3], look: OC }; break; } }
  if (!MC) MC = { pos: [x + 0.5 - f0[0] * 2.4 - f0[1] * 0.35, y + 1.75, z + 0.5 - f0[1] * 2.4 + f0[0] * 0.35], look: OC };
}
window.renderFrame = (t) => {
  U.uTime.value = t; XRAY.uXMode.value = 0;
  let cap;
  if (t < T2) {
    const sl = leadS(t), sp = t < T1 ? (OUT_L + 2) / T1 : (SEND - 2 - GAP * 2 - OUT_L) / TIN;
    walkers.forEach((ch, i) => {
      const s = sl - i * GAP, p = at(s), p2 = at(s + 0.3);
      ch.visible = true; ch.position.set(p[0], bodyY(s), p[2]); ch.rotation.y = Math.atan2(p2[0] - p[0], p2[2] - p[2]);
      animate(ch, 'walk', (t * sp) / 2.2 + i * 0.3);
    });
    if (t < T1) { const k = ease(t / T1); setCam(lerp3(AV, lerp3(AV, MT, 0.3), k), MT); cap = '3つ目の島の山に 自然にできた洞窟'; }
    else { // 後ろからついて行く
      // 段差でカタカタしないよう、高さはなめらかにした床（camY）を使う
      const cs = sl - GAP * 2 - 2.4, c = at(cs), l = at(sl + 1.5);
      setCam([c[0], camY(cs) + 1.8, c[2]], [l[0], camY(sl + 1.5) + 1.3, l[2]]); cap = 'たいまつを持って 奥へ進む';
    }
  } else {
    walkers.forEach((ch) => { ch.visible = false; });
    if (t < T3) { const u = t - T2, k = ease(u / 5); setCam(lerp3(MC.pos, lerp3(MC.pos, MC.look, 0.15), k), MC.look); cap = '鉄の鉱脈を掘る 金やダイヤはまれ'; }
    else { const u = t - T3, k = ease(u / 5), [lx, ly, lz] = SITE.lake, c = SITE.lakeCam; setCam(lerp3(c, lerp3(c, [lx + 0.5, ly + 1, lz + 0.5], 0.2), k), [lx + 0.5, ly + 1.0, lz + 0.5]); cap = '地底湖の魚影をねらって釣る'; }
  }
  for (const m of miners) animate(m.ch, m.pose || 'dig', t + m.t0);
  // 魚：湖から 2.4 秒ごとにはねる（体は進む向きに傾ける）
  { const ph = ((t - T3) % 2.0) / 1.2, [lx, ly, lz] = SITE.lake, c = SITE.lakeCam;
    // カメラと湖のまん中の間（湖寄り 55%）ではねる。横向きに進む
    const fx = c[0] + (lx + 0.5 - c[0]) * 0.72, fz = c[2] + (lz + 0.5 - c[2]) * 0.72, sx = -(lz + 0.5 - c[2]), sz = lx + 0.5 - c[0], sn = Math.hypot(sx, sz) || 1;
    fish.visible = false;
    shadows.forEach((sh, i) => { const o = sh.userData, a = o.a0 + (t - T3) * o.w, x = fx + o.ox + Math.cos(a) * o.r, z = fz + o.oz + Math.sin(a) * o.r * 0.7;
      sh.visible = t >= T3; sh.position.set(x, WY, z); sh.rotation.set(-Math.PI / 2, 0, Math.atan2(-Math.cos(a) * o.r * 0.7 * Math.sign(o.w), -Math.sin(a) * o.r * Math.sign(o.w))); }); }
  // 地下にいるか：空と霧を暗くする
  const surf = GEN.heightAt(Math.floor(camera.position.x), Math.floor(camera.position.z));
  const under = XRAY.uXMode.value ? 0 : Math.max(t >= T1 && t < T2 ? 0.85 : 0, Math.min(1, (surf - 2 - camera.position.y) / 6));
  scene.background.copy(SKY_DAY).lerp(SKY_CAVE, under); U.uFogC.value.copy(scene.background);
  U.uFogN.value = VIEW * (0.55 - 0.45 * under); U.uFogF.value = VIEW * (0.98 - 0.72 * under);
  hemi.intensity = 1.0 * (1 - under * 0.7); sunL.intensity = 1.4 * (1 - under);
  const xb = XRAY.uXMode.value ? 0.32 : 0; U.uAmb.value.set(0.08 + xb, 0.085 + xb, 0.105 + xb);
  const fw = new THREE.Vector3(); camera.getWorldDirection(fw);
  XRAY.uXCenter.value = [camera.position.x + fw.x * 6, camera.position.y + fw.y * 6, camera.position.z + fw.z * 6]; XRAY.uXR.value = 9;
  // 光：たいまつ・持っているたいまつ・溶岩（カメラに近いものから）
  for (const tt of torches) tt.userData.flame.scale.y = 0.85 + 0.2 * Math.sin(t * 13 + tt.position.x);
  const ls = lightSrc.slice();
  if (walkers[0].visible) { const p = new THREE.Vector3(); walkers[0].userData.parts.hand.getWorldPosition(p); ls.push({ pos: p.add(new THREE.Vector3(0, 0.6, 0)), col: [1.0, 0.6, 0.28], r: 10, flick: 3 }); }
  for (const [x, y, z] of lavaAll) ls.push({ pos: new THREE.Vector3(x + 0.5, y + 1.2, z + 0.5), col: [1.0, 0.42, 0.12], r: 9, flick: x + z });
  ls.sort((a, b) => a.pos.distanceToSquared(camera.position) - b.pos.distanceToSquared(camera.position));
  for (let i = 0; i < NL; i++) { const l = ls[i]; if (!l) { U.uLP.value[i].set(0, -999, 0, 1); U.uLC.value[i].set(0, 0, 0); continue; }
    const f = 0.9 + 0.1 * Math.sin(t * 9 + l.flick); U.uLP.value[i].set(l.pos.x, l.pos.y, l.pos.z, l.r); const lk = t >= T1 && t < T2 ? 0.55 : 1; U.uLC.value[i].set(l.col[0] * f * 1.5 * lk, l.col[1] * f * 1.5 * lk, l.col[2] * f * 1.5 * lk); }
  plights.forEach((p, i) => { const l = ls[i]; if (!l) { p.intensity = 0; return; } p.position.copy(l.pos); p.color.setRGB(l.col[0], l.col[1], l.col[2]); p.intensity = t >= T1 && t < T2 ? 1.1 : 2.2; p.distance = l.r; });
  renderer.render(scene, camera);
  caption(cap);
};
// くり返し見せる。下のボタン（data-at：入口・掘る所・地底湖）でその場面へ飛ぶ。止める・動かすも
const SCENES = { mouth: 0, mine: T2, lake: T3 };
let base = performance.now() / 1000, paused = false, tNow = 0;
for (const b of document.querySelectorAll('[data-at]')) b.addEventListener('click', () => { tNow = SCENES[b.dataset.at] || 0; base = performance.now() / 1000 - tNow; paused = false; syncBtns(); });
const pauseBtn = document.getElementById('cvpause');
function syncBtns() {
  for (const b of document.querySelectorAll('[data-at]')) { const s = SCENES[b.dataset.at], e = b.dataset.at === 'mouth' ? T2 : b.dataset.at === 'mine' ? T3 : TEND; b.classList.toggle('on', tNow >= s && tNow < e); }
  if (pauseBtn) pauseBtn.textContent = paused ? '動かす' : '止める';
}
pauseBtn?.addEventListener('click', () => { paused = !paused; if (!paused) base = performance.now() / 1000 - tNow; syncBtns(); });
function loop() {
  if (!paused) { tNow = (performance.now() / 1000 - base) % TEND; syncBtns(); }
  window.renderFrame(tNow);
  requestAnimationFrame(loop);
}
document.getElementById('cvload')?.remove();
requestAnimationFrame(loop);
window.CAVE3D = { SITE, SEED, T1, T2, T3, TEND, EDITS }; // 確かめ用

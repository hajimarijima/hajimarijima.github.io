// 秘境ハンター（slot2.html）の液晶：島のダンジョンと同じ箱の立体（three.js）。
//   洞窟の床と壁は冒険の舞台と同じドット絵（js/dungeon/cavebg.js）。村人はログインした本人の見た目（js/character.js）で、鉄の剣を持つ。
//   モンスターは冒険の模型そのまま（js/mobs.js・js/nightfoes.js・js/dungeon/bossmodels.js）。
//   動き：ふだんは右へ歩く（体は進む向きを向く。床と壁が流れる）→ 前ぶれで奥に影 → 出る（落ちてくる・歩いてくる）→
//   攻撃（踏みこんで振りかぶり、振り下ろす。当たるとヒットストップ・白く光る・のけぞる・数字）→ 被弾（相手が飛びかかる・村人が吹き飛ぶ・赤く光る）→
//   とどめ（ため → 光の一閃 → 倒れて煙になって消える）。逃げる時は相手が向きを変えて走り去る。負けた時は村人がひざをつく。
import * as THREE from 'three';
import { makeCharacter, setTool, animate } from '../character.js';
import { makeMob, animateMob } from '../mobs.js';
import { makeFoe, animateFoe } from '../nightfoes.js';
import { makeBoss, BOSS_H } from '../dungeon/bossmodels.js';
import { floorTile, caveScene, wallTile } from '../dungeon/cavebg.js';
import { thicken } from '../dungeon/gear.js';
import { LAP_HUE } from './rules.js';

const ease = (k) => k * k * (3 - 2 * k), clamp = (x) => Math.max(0, Math.min(1, x)), bell = (k) => Math.sin(clamp(k) * Math.PI);
function pixTex(url, rx = 1, ry = 1) {
  const t = new THREE.TextureLoader().load(url);
  t.magFilter = THREE.NearestFilter; t.minFilter = THREE.NearestFilter; t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(rx, ry);
  return t;
}
// モンスターの背の高さは冒険の舞台（js/dungeon/stage3d.js の HEIGHT・BOSS_H、ボスは 2 倍）と同じ。村人は縮めない。
//   12/20 本人「敵のサイズ、ちゃんとそのサイズにしてほしい」：同じ枠に縮めない。大きい相手はカメラを引いて全身を見せる。
const HEIGHT = { zombie: 2.15, skeleton: 1.95, spider: 0.95, shroom: 1.75, wolf: 1.45, mud: 2.2 };
export const monHeight = (look) => ((look && (HEIGHT[look.mob || look.foe] || (look.kind === 'boss3' ? BOSS_H[look.boss] : 0))) || 0) * (look && look.big ? 2 : 1);

export function createHuntStage(host, { skin, slim = false, chibi = false } = {}) {
  const R = new THREE.WebGLRenderer({ antialias: true, alpha: false, preserveDrawingBuffer: false });
  R.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
  R.outputColorSpace = THREE.SRGBColorSpace;
  R.domElement.className = 'h2-cv';
  host.prepend(R.domElement);
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x0e0b16);
  scene.fog = new THREE.Fog(0x0e0b16, 14, 34);
  scene.add(new THREE.HemisphereLight(0xe8e2ff, 0x4a4060, 2.0));
  const sun = new THREE.DirectionalLight(0xfff0dc, 1.7); sun.position.set(2, 9, 9); scene.add(sun);
  const rim = new THREE.DirectionalLight(0xb8c8ff, 1.5); rim.position.set(0, 6, -10); scene.add(rim);
  // 松明はなし（12/20 本人「松明もなくしてもらっていい」）。壁は火のゆらぎのない、やわらかい明かりで照らす
  const fill = new THREE.PointLight(0xffa04a, 48, 40, 1.1); fill.position.set(0, 4.5, -1.5); scene.add(fill);
  const cam = new THREE.PerspectiveCamera(30, 16 / 7, 0.1, 200);

  // 床（石だたみ）と奥の壁（洞窟の絵）。歩く間は模様を左へ流す（村人は右へ進む）。カメラを引いても端が見えない広さ
  const ftex = pixTex(floorTile(), 30, 20);
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(60, 40), new THREE.MeshLambertMaterial({ map: ftex, color: 0xc8c0e0 }));
  floor.rotation.x = -Math.PI / 2; floor.position.z = 15; scene.add(floor);
  const wtex = pixTex(wallTile(), 15, 4);
  const wall = new THREE.Mesh(new THREE.PlaneGeometry(60, 16), new THREE.MeshLambertMaterial({ map: wtex, color: 0x9a92b0 }));
  wall.position.set(0, 7.6, -5); scene.add(wall);
  // 奥へ続くトンネル（洞窟の絵）。壁と同じ速さで流れ、画面の外（TUN_SPAN の端）で次の周へ回る（12/20 本人「背景が急に変わる」：見える所で飛ばない）
  // 絵のふち（左右と上）は壁へなじむように少しずつ透かす（四角い板に見せない）
  const tunFade = (() => { const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d'); const h = g.createLinearGradient(0, 0, 64, 0); h.addColorStop(0, '#000'); h.addColorStop(0.18, '#fff'); h.addColorStop(0.82, '#fff'); h.addColorStop(1, '#000'); g.fillStyle = h; g.fillRect(0, 0, 64, 64); g.globalCompositeOperation = 'multiply'; const v = g.createLinearGradient(0, 0, 0, 64); v.addColorStop(0, '#000'); v.addColorStop(0.2, '#fff'); v.addColorStop(1, '#fff'); g.fillStyle = v; g.fillRect(0, 0, 64, 64); return new THREE.CanvasTexture(c); })();
  const tun = new THREE.Mesh(new THREE.PlaneGeometry(9, 9 * 180 / 200), new THREE.MeshBasicMaterial({ map: pixTex(caveScene(200, 180, 'cave-wide', { torch: false })), alphaMap: tunFade, transparent: true, depthWrite: false }));
  tun.position.set(2.4, 3.1, -4.95); scene.add(tun);
  const TUN_SPAN = 48;
  // 編（段階）ごとの洞窟の色・明かりの色・剣（12/19 本人「段階が上がると景色・装備の見た目が変わる」）
  const STAGE_LOOK = [
    { bg: 0x0e0b16, floor: 0xc8c0e0, wall: 0x9a92b0, light: 0xffa04a, sword: 'sword:stone', cut: 0xcfe8ff },
    { bg: 0x1a1206, floor: 0xf0d8a0, wall: 0xd8b878, light: 0xffc060, sword: 'sword:iron', cut: 0x7ad8ff },
    { bg: 0x1a0806, floor: 0xf0a888, wall: 0xb8c8f0, light: 0xff6a3a, sword: 'sword:diamond', cut: 0xd08aff },
    { bg: 0x120618, floor: 0xd0a8f0, wall: 0xa888d0, light: 0xb06aff, sword: 'sword:gold', cut: 0xffe27a },
    { bg: 0x0a1424, floor: 0xe8f4ff, wall: 0xc8e0ff, light: 0xfff0d0, sword: 'sword:diamond', cut: 0xffffff },
    { bg: 0x060a1e, floor: 0xb8c4f0, wall: 0x8a96d8, light: 0xa8c0ff, sword: 'sword:gold', cut: 0xfff27a }, // 真章 星の頂編（二周目から）：夜空の青に金の剣
  ];
  let SL = STAGE_LOOK[0], rainbowCut = false;
  function setStage(s) {
    SL = STAGE_LOOK[Math.max(0, Math.min(STAGE_LOOK.length - 1, s | 0))]; rainbowCut = s === 4;
    scene.background.setHex(SL.bg); scene.fog.color.setHex(SL.bg); floor.material.color.setHex(SL.floor); wall.material.color.setHex(SL.wall);
    fill.color.setHex(SL.light);
    setTool(hero, SL.sword);
  }
  const blob = (() => { const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d'); const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32); gr.addColorStop(0, 'rgba(0,0,0,.6)'); gr.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = gr; g.fillRect(0, 0, 64, 64); return new THREE.CanvasTexture(c); })();
  const shadowOf = (w) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, w * 0.5), new THREE.MeshBasicMaterial({ map: blob, transparent: true, depthWrite: false })); m.rotation.x = -Math.PI / 2; m.position.y = 0.01; scene.add(m); return m; };

  // ---------- 村人（本人） ----------
  const hero = makeCharacter(skin, { slim, chibi });
  hero.userData.oneHand = true; hero.userData.balance = 'down';
  setTool(hero, 'sword:iron');
  const H = { root: new THREE.Group(), x: -2.3, y: 0, yaw: Math.PI / 2 - 0.45, mode: 'walk', k: 0, kneel: 0, flash: 0, dip: 0, bend: 0, mats: [] };
  // tilt：足もとを支点に前後へ傾け、縦につぶす（構え・のけぞり）
  H.tilt = new THREE.Group(); H.tilt.add(hero); H.root.add(H.tilt); scene.add(H.root); H.sh = shadowOf(1.4); H.yaw = Math.PI / 2; H.root.rotation.y = H.yaw; H.root.position.x = H.x; // 最初のコマから進む向き（右）を向く
  hero.traverse((o) => { if (o.isMesh) { o.material = o.material.clone(); H.mats.push({ m: o.material, c: o.material.color.clone() }); } });

  // ---------- 相手 ----------
  let M = null; // { key, look, tier, root, obj, kind, x, y, yaw, mode, k, fade, flash, mats, sh, h }
  function buildMon(key, look, tier) {
    let obj, kind = look.kind, fwdX = false;
    if (kind === 'mob') { obj = makeMob(look.mob); thicken(obj); }
    else if (kind === 'boss3') obj = makeBoss(look.boss);
    else { obj = makeFoe(look.foe); fwdX = true; kind = 'foe'; }
    const model = new THREE.Group(); model.add(obj); model.rotation.y = fwdX ? -Math.PI / 2 : 0; // 正面を +z にそろえる
    const lean = new THREE.Group(); lean.add(model);
    const root = new THREE.Group(); root.add(lean); scene.add(root);
    const u = { key, look, tier, root, lean, model, obj, kind, x: 2.6, y: 0, yaw: -Math.PI / 2 + 0.45, mode: 'idle', k: 0, fade: 1, flash: 0, hurt: 0, mats: [], t0: Math.random() * 9 };
    pose(u, 0);
    root.updateMatrixWorld(true);
    const b0 = new THREE.Box3().setFromObject(lean), want = monHeight(look);
    if (want) model.scale.multiplyScalar(want / Math.max(0.1, b0.max.y)); // 冒険と同じ背の高さ（模型の大きさのまま。枠に合わせて縮めない）
    else if (look.big) model.scale.multiplyScalar(2);
    root.updateMatrixWorld(true);
    const bb = new THREE.Box3().setFromObject(lean); u.h = bb.max.y; u.w = Math.max(bb.max.x - bb.min.x, bb.max.z - bb.min.z);
    u.x = u.home = Math.max(2.6, 1.0 + u.w / 2); // 大きい相手は少し奥（右）に立つ。村人とぶつからない
    obj.traverse((o) => { if (!o.isMesh) return; o.material = Array.isArray(o.material) ? o.material.map((m) => m.clone()) : o.material.clone(); for (const m of [].concat(o.material)) u.mats.push({ m, c: m.color ? m.color.clone() : null, op: m.opacity, tr: m.transparent }); });
    u.sh = shadowOf(Math.max(1.4, u.w * 0.9));
    u.sc0 = model.scale.clone(); u.sq = 0; // 呼吸・崩れ落ちは足もとを支点に縦横をのばす（床にめり込まない）
    lapTint(u);
    return u;
  }
  // 二周目の色違い（12/20 本人「二周目を作って」）：周ごとに色相を回す（CSS の hue-rotate と同じ式）。模様の絵は回した写し、色はそのまま回す
  let lapN = 0; const hueCache = new Map();
  const hueM = (deg) => { const a = deg * Math.PI / 180, c = Math.cos(a), s = Math.sin(a); return [0.213 + 0.787 * c - 0.213 * s, 0.715 - 0.715 * c - 0.715 * s, 0.072 - 0.072 * c + 0.928 * s, 0.213 - 0.213 * c + 0.143 * s, 0.715 + 0.285 * c + 0.14 * s, 0.072 - 0.072 * c - 0.283 * s, 0.213 - 0.213 * c - 0.787 * s, 0.715 - 0.715 * c + 0.715 * s, 0.072 + 0.928 * c + 0.072 * s]; };
  const hueRGB = (M, r, g, b) => [M[0] * r + M[1] * g + M[2] * b, M[3] * r + M[4] * g + M[5] * b, M[6] * r + M[7] * g + M[8] * b];
  function hueTex(t, deg) {
    const img = t && t.image, key = t && t.uuid + ':' + deg;
    if (!img || !(img.width > 0)) return t;
    if (hueCache.has(key)) return hueCache.get(key);
    let out = t;
    try {
      const cv = document.createElement('canvas'); cv.width = img.width; cv.height = img.height; const g = cv.getContext('2d'); g.drawImage(img, 0, 0);
      const d = g.getImageData(0, 0, cv.width, cv.height), p = d.data, HM = hueM(deg);
      for (let i = 0; i < p.length; i += 4) { const [r, gg, b] = hueRGB(HM, p[i], p[i + 1], p[i + 2]); p[i] = r; p[i + 1] = gg; p[i + 2] = b; }
      g.putImageData(d, 0, 0); out = t.clone(); out.image = cv; out.needsUpdate = true;
    } catch (e) { out = t; } // 読めない絵はそのまま
    hueCache.set(key, out); return out;
  }
  function lapTint(u) {
    const deg = LAP_HUE(lapN); if (!deg) return; const HM = hueM(deg);
    for (const x of u.mats) { if (x.m.map) x.m.map = hueTex(x.m.map, deg); if (x.c) { const [r, g, b] = hueRGB(HM, x.c.r, x.c.g, x.c.b); x.c.setRGB(Math.max(0, r), Math.max(0, g), Math.max(0, b)); } }
  }
  function dropMon() { if (!M) return; scene.remove(M.root); scene.remove(M.sh); M = null; }
  function pose(u, t) {
    const k = u.k;
    if (u.kind === 'mob') {
      if (u.mode === 'die') animateMob(u.obj, 'die', t, k);
      else if (u.mode === 'walk' || u.mode === 'flee') animateMob(u.obj, u.mode === 'flee' ? 'flee' : 'walk', t);
      else if (u.mode === 'atk') animateMob(u.obj, u.obj.userData.mob.type === 'skeleton' ? 'punch' : 'punch', t, k);
      else if (u.mode === 'hit') animateMob(u.obj, 'hit', t, k);
      else animateMob(u.obj, 'idle', t);
    } else if (u.kind === 'boss3') u.obj.userData.bossm.anim(t, u.mode === 'atk' ? k : null);
    else animateFoe(u.obj, t, u.mode === 'walk' || u.mode === 'flee' ? 1 : u.mode === 'atk' ? 0.6 : 0.12);
  }
  // 白く光る（a）・赤く光る（r）・うすく消える（fade）
  function tint(list, a, r, fade = 1) {
    for (const x of list) {
      if (x.c) { x.m.color.copy(x.c); if (a > 0) x.m.color.lerp(new THREE.Color(1, 1, 1), a); if (r > 0) x.m.color.lerp(new THREE.Color(1, 0.15, 0.1), r); }
      if (fade < 1) { x.m.transparent = true; x.m.opacity = (x.op ?? 1) * fade; x.m.depthWrite = fade > 0.6; }
      else if (x.tr != null) { x.m.transparent = x.tr; x.m.opacity = x.op ?? 1; x.m.depthWrite = true; }
    }
  }

  // ---------- 影（前ぶれ）：トンネルの奥に黒い姿と光る目 ----------
  let SHD = null;
  function shadow(key, look, tier, heat) {
    clearShadow();
    const u = buildMon(key, look, tier);
    scene.remove(u.sh);
    const col = [0x3ab4ff, 0x3aff8a, 0xff3a3a, 0xffd23a, 0xff7ad8][Math.max(0, Math.min(4, heat))];
    for (const x of u.mats) { x.m.color && x.m.color.set(0x000000); if (x.m.emissive) x.m.emissive.set(0x000000); x.m.transparent = true; x.m.opacity = 0.9; }
    u.c = col; u.x = 3.2; u.root.position.set(3.2, 0, -3.6); u.root.scale.setScalar(0.7);
    const eye = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.08, 0.04), new THREE.MeshBasicMaterial({ color: col })); const e2 = eye.clone();
    const head = u.h * 0.82; eye.position.set(-0.16, head, 0.6); e2.position.set(0.16, head, 0.6); u.root.add(eye, e2); u.eyes = [eye, e2];
    const glow = new THREE.PointLight(col, 14, 6, 1.4); glow.position.set(0, u.h * 0.6, 1.2); u.root.add(glow);
    u.t0 = T; SHD = u;
  }
  function clearShadow() { if (SHD) { scene.remove(SHD.root); SHD = null; } }

  // ---------- 時間と動き ----------
  let T = 0, walk = true, scroll = 0, shake = 0, stop = 0, slow = 1, zoom = 0, cine = 0, cineV = 0;
  // ボスのとどめの黒い帯（液晶の上下。字は乗せない）
  const bars = ['t', 'b'].map((p) => { const e = document.createElement('i'); e.className = 'h2-bar ' + p; e.setAttribute('aria-hidden', 'true'); host.append(e); return e; });
  // カメラの寄り・引き：今の相手の背の高さと幅から、全身が入る距離を決めて、なめらかに動かす（急に変えない）
  const VIEW = { d: 9.6, y: 1.45, x: 0.15 };
  const tw = [];
  const tween = (dur, fn) => new Promise((ok) => { fn(0); tw.push({ t0: T, dur: Math.max(0.001, dur), fn, ok }); });
  const wait = (d) => tween(d, () => {});
  const fxs = []; // 飛び散る箱
  function burst(x, y, z, col, n = 14, spd = 4) {
    for (let i = 0; i < n; i++) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.12, 0.12), new THREE.MeshBasicMaterial({ color: col, transparent: true }));
      m.position.set(x, y, z); scene.add(m);
      const a = Math.random() * Math.PI * 2, e = Math.random() * 1.2 - 0.2;
      fxs.push({ m, v: new THREE.Vector3(Math.cos(a) * spd * (0.4 + Math.random()), Math.sin(e) * spd + 2, Math.sin(a) * spd * 0.5), t0: T, life: 0.6 + Math.random() * 0.3 });
    }
  }
  const slashes = [];
  // 12/19 本人「攻撃モーションもうちょっと凝って。アニメーションとかエフェクト」：光る玉・弧の軌跡（残像）・火花・衝撃の輪・当たった所の明かり
  const glowTex = (() => { const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d'); const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.25, 'rgba(255,255,255,.75)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(0, 0, 64, 64); return new THREE.CanvasTexture(c); })();
  const ADD = { transparent: true, blending: THREE.AdditiveBlending, depthWrite: false };
  const efx = []; // { m, t0, life, kind, ... }
  function flashAt(x, y, col, size = 2, life = 0.2) {
    const m = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: col, ...ADD })); m.position.set(x, y, 1.0); scene.add(m);
    efx.push({ m, t0: T, life, kind: 'flash', size });
  }
  function arc(x, y, col, { r = 1.35, w = 0.3, a0 = -1.1, len = 2.6, life = 0.3, spin = -1, op = 1, z = 0.9 } = {}) { // 振り抜いた剣の弧
    const m = new THREE.Mesh(new THREE.RingGeometry(r - w, r, 28, 1, a0, len), new THREE.MeshBasicMaterial({ color: col, side: THREE.DoubleSide, ...ADD, opacity: op }));
    m.position.set(x, y, z); scene.add(m); efx.push({ m, t0: T, life, kind: 'arc', spin, op });
  }
  function ring(x, y, col, life = 0.4) { // 衝撃の輪（会心・とどめ）
    const m = new THREE.Mesh(new THREE.RingGeometry(0.5, 0.62, 36), new THREE.MeshBasicMaterial({ color: col, side: THREE.DoubleSide, ...ADD })); m.position.set(x, y, 1.0); scene.add(m);
    efx.push({ m, t0: T, life, kind: 'ring' });
  }
  function floorRing(x, r, col, life = 0.6) { // 床を走る衝撃（大きい相手の着地・ボスのとどめ）。床の少し上に寝かせる
    const m = new THREE.Mesh(new THREE.RingGeometry(0.82, 1, 40), new THREE.MeshBasicMaterial({ color: col, side: THREE.DoubleSide, ...ADD }));
    m.rotation.x = -Math.PI / 2; m.position.set(x, 0.03, 0); scene.add(m);
    efx.push({ m, t0: T, life, kind: 'fring', r });
  }
  const sparkG = new THREE.BoxGeometry(0.36, 0.05, 0.05);
  function sparks(x, y, col, n = 14, spd = 6) { // 火花：速さの向きに細長い光
    for (let i = 0; i < n; i++) {
      const m = new THREE.Mesh(sparkG, new THREE.MeshBasicMaterial({ color: col, ...ADD })); m.position.set(x, y, 0.95); scene.add(m);
      const a = (Math.random() - 0.5) * 2.6 + (Math.random() < 0.75 ? 0 : Math.PI), s = spd * (0.5 + Math.random());
      efx.push({ m, t0: T, life: 0.25 + Math.random() * 0.2, kind: 'spark', v: new THREE.Vector3(Math.cos(a) * s, Math.sin(a) * s + 1.5, 0) });
    }
  }
  // 溜め（会心・とどめ）：まわりから光の粒が剣へ集まる。魂の粒：倒れた相手から光の粒が昇って消える（どちらも点の光だけ。円の模様は描かない）
  function gather(x, y, col, n = 14, life = 0.42) {
    for (let i = 0; i < n; i++) {
      const m = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: col, ...ADD, opacity: 0 })), a = Math.random() * Math.PI * 2, r = 1.1 + Math.random() * 0.9;
      const sx = x + Math.cos(a) * r, sy = y + Math.sin(a) * r * 0.8; m.position.set(sx, sy, 1.0); m.scale.setScalar(0.3); scene.add(m);
      efx.push({ m, t0: T + i * 0.014, life, kind: 'gath', sx, sy, tx: x, ty: y });
    }
  }
  function motes(x, y, w, col, n = 16) {
    for (let i = 0; i < n; i++) {
      const m = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: col, ...ADD })); m.position.set(x + (Math.random() - 0.5) * w, y * Math.random() + 0.2, 0.6); m.scale.setScalar(0.22 + Math.random() * 0.2); scene.add(m);
      efx.push({ m, t0: T + Math.random() * 0.25, life: 0.9 + Math.random() * 0.5, kind: 'mote', v: new THREE.Vector3(0, 1.4 + Math.random() * 1.2, 0), ph: Math.random() * 6 });
    }
  }
  // 当たった一瞬、液晶ぜんたいが光る（強さで段階：1 会心・2 とどめ・3 ボスのとどめ）
  const impEl = document.createElement('i'); impEl.setAttribute('aria-hidden', 'true'); impEl.style.cssText = 'position:absolute;inset:0;z-index:6;pointer-events:none;opacity:0;border-radius:9px;background:#fff;mix-blend-mode:screen'; host.append(impEl);
  const impact = (lv) => { if (!(lv > 0) || !impEl.animate) return; const o = [0.22, 0.38, 0.55][Math.min(3, lv) - 1]; impEl.animate(lv >= 3 ? [{ opacity: 0, background: '#000' }, { opacity: 0.5, background: '#000', offset: 0.15 }, { opacity: o, background: '#fff', offset: 0.35 }, { opacity: 0, background: '#fff' }] : [{ opacity: o }, { opacity: 0 }], { duration: lv >= 3 ? 320 : 160 + lv * 40, easing: 'ease-out' }); };
  const hitL = new THREE.PointLight(0xffffff, 0, 7, 1.5); hitL.position.set(0, 1.4, 1.4); scene.add(hitL);
  const cutCol = () => (rainbowCut ? new THREE.Color().setHSL((T * 0.7) % 1, 1, 0.7).getHex() : SL.cut);
  const monCols = (u) => { const cs = u.mats.filter((x) => x.c).slice(0, 3).map((x) => x.c.getHex()); return cs.length ? cs : [0x8a8094]; };
  // 当たった瞬間：ヒットストップ・揺れ・寄り・閃光・斬撃の線・火花・破片・白く光る
  function hit(u, dmg, { crit = false, kill = false, cc = 0xffffff, label = '' } = {}) {
    const big = crit || kill, huge = kill && u.h > 3, hx = u.x - u.w * 0.3, hy = Math.min(1.6, u.h * 0.55);
    stop = kill ? (huge ? 0.22 : 0.12) : crit ? 0.1 : 0.06; shake = huge ? 0.8 : kill ? 0.55 : crit ? 0.45 : 0.22; zoom = huge ? 0.9 : kill ? 0.6 : crit ? 0.45 : 0.2;
    if (huge) { ring(hx, hy, cc, 0.7); floorRing(u.x, u.w + 1.5, 0xffffff); setTimeout(() => { ring(hx, hy, 0xffe27a, 0.6); flashAt(hx, hy, 0xffffff, 4.5, 0.25); }, 140); }
    impact(huge ? 3 : kill ? 2 : crit ? 1 : 0); // 一瞬の光（強さで段階）
    flashAt(hx, hy, 0xffffff, big ? 2.2 : 1.5, 0.14); flashAt(hx, hy, crit ? 0xffc040 : cc, big ? 3.2 : 2.2, 0.28);
    slash(hx, hy, crit ? 0xffe27a : kill ? 0xffffff : cc, big);
    sparks(hx, hy, crit ? 0xffd23a : 0xfff0c0, big ? 26 : 14, big ? 9 : 6);
    for (const c of monCols(u)) burst(hx + 0.2, hy, 0.5, c, big ? 6 : 3, 3.5); // 破片
    if (crit) ring(hx, hy, 0xffd23a); if (kill) ring(hx, hy, 0xffffff, 0.5);
    hitL.color.setHex(crit ? 0xffc040 : cc); hitL.position.set(hx, hy, 1.4); hitL.intensity = big ? 70 : 40;
    if (dmg > 0 || label) pop(label || (crit ? '会心 ' : '') + dmg, u.x - u.w * 0.25, Math.min(u.h + 0.3, hy + 1.4), big ? 'crit big' : ''); // 大きい相手でも右上の名前・HP に重ならない高さ
    u.flash = 1; u.mode = 'hit'; u.k = 0;
  }
  function slash(x, y, col = 0xffffff, big = false) { // 剣の軌跡（光る板が回りながら消える）
    const m = new THREE.Mesh(new THREE.PlaneGeometry(big ? 3.4 : 2.2, big ? 0.34 : 0.2), new THREE.MeshBasicMaterial({ color: col, transparent: true, side: THREE.DoubleSide, depthWrite: false }));
    m.position.set(x, y, 0.8); m.rotation.z = -0.7; scene.add(m); slashes.push({ m, t0: T });
  }
  // 頭の上の数字（DOM。host の中）
  const pop = (txt, x, y, cls) => {
    const v = new THREE.Vector3(x, y, 0).project(cam), r = host.getBoundingClientRect();
    const e = document.createElement('b'); e.className = 'h2-pop ' + (cls || ''); e.textContent = txt;
    e.style.left = ((v.x + 1) / 2 * r.width) + 'px'; e.style.top = ((1 - v.y) / 2 * r.height) + 'px';
    host.append(e); setTimeout(() => e.remove(), 1100);
    // 会心・とどめの数字は 0 から一気に数え上がる（12/20 本人「もっと演出」）
    const m = /^(.*?)(\d+)$/.exec(txt);
    if (m && /big|crit/.test(cls || '') && +m[2] > 9) { const n = +m[2], t0 = performance.now(); const up = () => { const k = Math.min(1, (performance.now() - t0) / 320); e.textContent = m[1] + Math.round(n * (1 - (1 - k) ** 3)); if (k < 1 && e.isConnected) requestAnimationFrame(up); }; e.textContent = m[1] + '0'; requestAnimationFrame(up); }
  };

  // 出る：上から落ちてくる（強い相手は地ならし）か、右から歩いてくる
  async function appear(key, look, tier, how = 'walk') {
    clearShadow(); dropMon(); walk = false;
    M = buildMon(key, look, tier); H.mode = 'idle';
    if (how === 'drop' || tier >= 1) {
      const y0 = 9 + M.h, heavy = M.h > 3; // 大きい相手は画面の上の外から落ちる。重いほど強く揺れる
      M.x = M.home; M.y = y0;
      await tween(heavy ? 0.55 : 0.45, (k) => { M.y = y0 * (1 - k * k); });
      M.y = 0; shake = heavy ? 0.75 : tier >= 2 ? 0.5 : 0.3; zoom = heavy ? 0.35 : 0; burst(M.x, 0.2, 0.4, 0x8a8094, heavy ? 30 : 18, heavy ? 4.5 : 3);
      if (heavy) floorRing(M.x, M.w * 0.6 + 0.8, 0xd8c8a8);
      await wait(heavy ? 0.4 : 0.25);
    } else {
      const x0 = M.home + 4.9; M.x = x0; M.yaw = -Math.PI / 2; M.mode = 'walk'; // 進む向き（左）を向いて歩く
      await tween(0.9, (k) => { M.x = x0 - 4.9 * ease(k); });
      M.mode = 'idle'; await tween(0.2, (k) => { M.yaw = -Math.PI / 2 + 0.45 * k; });
    }
  }
  // 攻撃：dmg（与えたダメージ）・crit（会心）・kill（とどめ）・extra（追撃）
  //   構える（ため・少し沈む）→ 踏みこむ → 振り抜く（弧の軌跡と残像）→ 当たる → 戻る。会心は金の輪と大きな寄り、とどめは跳んで振りかぶりスローで斬る
  async function attack(dmg, { crit = false, kill = false, extra = false } = {}) {
    if (!M) return;
    const u = M, fromX = H.x, toX = u.x - u.w * 0.5 - 0.8, cc = cutCol(), big = crit || kill; // 相手の前に立つ（大きい相手にもめり込まない）
    const huge = kill && u.h > 3; // ボス級のとどめ：黒い帯・大きく寄る・衝撃の輪をいくつも（12/20 本人「もっと演出」）
    if (huge) { cine = 1; }
    H.mode = 'walk'; H.yaw = Math.PI / 2; // 進む向きを向いて走る
    await tween(0.22, (k) => { H.x = fromX + (toX - fromX) * ease(k); });
    H.yaw = Math.PI / 2 - 0.3; H.mode = 'strike';
    // 1 構え
    if (kill) { // とどめ：大きく振りかぶって光をためる（スロー）
      slow = 0.45; flashAt(H.x + 0.2, 2.3, 0xffffff, 1.2, 0.5); gather(H.x + 0.25, 2.2, cc, 18, 0.48);
      await tween(0.5, (k) => { H.k = 0.5 * k; H.dip = ease(k); H.bend = -0.3 * ease(k); H.flash = 0.45 * k; });
      sparks(H.x + 0.1, 2.4, 0xfff2b0, 8, 3); slow = 1;
    } else if (crit) {
      flashAt(H.x + 0.2, 2.2, 0xffd23a, 1.1, 0.35); gather(H.x + 0.25, 2.1, 0xffd23a, 12, 0.3);
      await tween(0.28, (k) => { H.k = 0.5 * k; H.dip = 0.8 * ease(k); H.bend = -0.22 * ease(k); H.flash = 0.25 * k; });
    } else await tween(0.18, (k) => { H.k = 0.5 * k; H.dip = 0.6 * ease(k); H.bend = -0.14 * ease(k); });
    // 2 踏みこみ・振り抜き（とどめは跳んで斬り下ろす）
    const sx = H.x, d0 = H.dip, b0 = H.bend;
    await tween(kill ? 0.12 : 0.08, (k) => { H.k = 0.5 + 0.25 * k; H.x = sx + (kill ? 0.22 : 0.15) * ease(k); H.dip = d0 * (1 - k); H.bend = b0 + (0.32 - b0) * k; H.y = kill ? 0.55 * Math.sin(k * Math.PI * 0.6) : 0; });
    const ax = H.x + 0.15, ay = 1.3 + H.y * 0.6; // 弧は村人の前（進む向き）側：上から前下へ
    arc(ax, ay, cc, { r: big ? 1.75 : 1.4, w: big ? 0.36 : 0.28, life: 0.32 });
    arc(ax - 0.1, ay + 0.05, cc, { r: big ? 1.5 : 1.2, w: 0.18, a0: -0.6, len: 2.2, life: 0.22, op: 0.4 }); // 残像
    if (big) arc(ax - 0.2, ay + 0.1, cc, { r: 1.3, w: 0.12, a0: -0.2, len: 1.9, life: 0.18, op: 0.25 });
    // 3 当たる
    hit(u, extra ? Math.ceil(dmg * 0.6) : dmg, { crit, kill, cc });
    H.flash = 0;
    if (kill) slow = 0.35; // とどめはスローで振り抜く
    const mx = u.x, y0 = H.y, kb = big ? 0.95 : 0.6;
    await tween(0.32, (k) => { H.k = 0.75 + 0.25 * k; H.bend = 0.32 * (1 - k); H.y = y0 * (1 - ease(k)); if (M === u) { u.k = k; u.x = mx + kb * bell(k * 0.8); u.lean.rotation.z = (big ? 0.5 : 0.35) * bell(k); u.flash = 1 - k; } });
    slow = 1; H.y = 0;
    if (M === u) { u.lean.rotation.z = 0; u.mode = 'idle'; u.x = mx; }
    // 追撃：逆から 2 太刀め（下から斬り上げる）
    if (extra && M === u) {
      await tween(0.07, (k) => { H.k = 0.75 - 0.3 * k; H.bend = -0.1 * k; });
      await tween(0.07, (k) => { H.k = 0.45 + 0.35 * k; H.bend = -0.1 + 0.35 * k; });
      arc(H.x + 0.15, 1.25, cc, { r: 1.3, w: 0.26, a0: -1.3, len: 2.4, spin: 1, life: 0.28 });
      hit(u, dmg - Math.ceil(dmg * 0.6), { cc, label: '追撃 ' + dmg });
      await tween(0.24, (k) => { H.k = 0.8 + 0.2 * k; H.bend = 0.25 * (1 - k); if (M === u) { u.k = k; u.x = mx + 0.45 * bell(k); u.lean.rotation.z = 0.3 * bell(k); u.flash = 1 - k; } });
      if (M === u) { u.lean.rotation.z = 0; u.mode = 'idle'; u.x = mx; }
    }
    H.dip = 0; H.bend = 0;
    if (kill) await die();
    H.mode = 'walk'; H.yaw = -Math.PI / 2; // もどる：進む向き（左）を向いて歩く
    const bx = H.x; await tween(0.3, (k) => { H.x = bx + (-2.3 - bx) * ease(k); });
    H.mode = 'idle'; await tween(0.15, (k) => { H.yaw = -Math.PI / 2 + (Math.PI - 0.45) * k; });
    H.yaw = Math.PI / 2 - 0.45;
  }
  // 倒れる：のけぞって倒れこみ、白く光って崩れる（破片と煙）→ 消える
  async function die() {
    if (!M) return;
    const u = M; u.mode = 'die';
    const huge = u.h > 3, n = huge ? 3 : 1;
    await tween(huge ? 0.7 : 0.5, (k) => { u.k = k; if (u.kind !== 'mob') { u.lean.rotation.z = -1.2 * ease(k); } u.flash = 0.7 * k; });
    flashAt(u.x, Math.min(2, u.h * 0.4), 0xffffff, 3.2 * n, 0.3); shake = huge ? 0.7 : 0.3;
    for (const c of monCols(u)) burst(u.x, u.h * 0.35, 0.3, c, 9 * n, 4 + n);
    burst(u.x, u.h * 0.2, 0.3, 0x8a8794, 14 * n, 2.5 + n * 0.5);
    if (huge) { floorRing(u.x, u.w + 2.5, 0xffe9b0); for (let i = 1; i <= 3; i++) setTimeout(() => { if (alive) burst(u.x + (Math.random() - 0.5) * u.w * 0.6, u.h * (0.3 + 0.2 * i), 0.4, monCols(u)[i % monCols(u).length], 10, 5); }, i * 120); } // ボスは崩れながら何度も砕ける
    motes(u.x, Math.min(3, u.h * 0.8), Math.max(1, u.w * 0.7), 0xfff2c0, huge ? 28 : 14); // 光の粒が昇る
    await tween(huge ? 0.6 : 0.4, (k) => { u.fade = 1 - k; u.flash = 0.7 + 0.3 * k; u.sq = ease(k); }); // 崩れ落ちる（つぶれて広がりながら消える。床の下へは沈めない）
    dropMon(); cine = 0;
  }
  // 被弾：相手が後ろへ引いてためる（赤く光る）→ 飛びかかる → 当たる（赤い閃光）→ 村人がのけぞってよろける
  async function hurt(n) {
    if (!M) return;
    const u = M, mx = u.x; u.mode = 'atk'; u.k = 0;
    pop('!', u.x - u.w * 0.2, Math.min(u.h + 0.4, 3.2), 'warn'); // 予備動作の合図
    await tween(0.38, (k) => { u.k = k * 0.45; u.x = mx + 0.35 * ease(k); u.lean.rotation.z = -0.22 * ease(k); u.sq = 0.14 * ease(k); }); // 後ろへ引いて身をちぢめる（ため）
    flashAt(u.x - 0.35, u.h * 0.78, 0xff3a2a, 1.3, 0.3); await wait(0.1);
    u.sq = 0; burst(u.x + 0.3, 0.15, 0.3, 0x9a9080, 10, 2.5); // 突進で床のほこり
    await tween(0.12, (k) => { u.k = 0.45 + 0.1 * k; u.x = mx + 0.35 - 1.7 * k; u.lean.rotation.z = -0.22 + 0.5 * k; });
    stop = 0.08; shake = 0.4; zoom = 0.25; H.flash = -1;
    arc(H.x + 0.45, 1.35, 0xff4a3a, { r: 1.2, w: 0.24, a0: -0.6, len: 2.2, spin: 1, life: 0.25 });
    flashAt(H.x + 0.3, 1.35, 0xff5a3a, 2.4, 0.22); sparks(H.x + 0.3, 1.35, 0xff8a6a, 12, 5);
    hitL.color.setHex(0xff3a2a); hitL.position.set(H.x, 1.4, 1.4); hitL.intensity = 40;
    pop('-' + n, H.x, 2.4, 'ouch');
    const hx = H.x;
    await tween(0.5, (k) => { u.k = 0.55 + 0.45 * k; u.x = mx - 1.35 + 1.35 * ease(k); u.lean.rotation.z = 0.28 * (1 - k); H.x = hx - 0.75 * bell(k * 0.7); H.bend = -0.45 * bell(k); H.dip = 0.5 * bell(k); H.flash = -(1 - k); });
    H.x = hx; H.y = 0; H.bend = 0; H.dip = 0; H.flash = 0; u.lean.rotation.z = 0; u.mode = 'idle'; u.x = mx;
  }
  // ガード（防具）：相手の攻撃を受け止める。耐える数はへらない
  async function guard() {
    if (!M) return;
    const mx = M.x; M.mode = 'atk'; M.k = 0;
    await tween(0.3, (k) => { M.k = k * 0.45; M.x = mx - 0.3 * k; });
    await tween(0.1, (k) => { M.k = 0.45 + 0.1 * k; M.x = mx - 0.3 - 1.0 * k; });
    stop = 0.06; shake = 0.15; burst(H.x + 0.6, 1.3, 0.6, 0x9ad8ff, 16, 4); slash(H.x + 0.7, 1.3, 0x9ad8ff, true); pop('ガード!', H.x, 2.5, 'dodge');
    const hx = H.x; H.flash = 0.5;
    await tween(0.3, (k) => { M.k = 0.55 + 0.45 * k; M.x = mx - 1.3 + 1.3 * ease(k); H.x = hx - 0.2 * bell(k); H.flash = 0.5 * (1 - k); });
    H.x = hx; H.flash = 0; M.mode = 'idle'; M.x = mx;
  }
  // 回避（リプレイ）：相手の攻撃を後ろへ跳んでかわす
  async function dodge() {
    if (!M) return;
    const mx = M.x; M.mode = 'atk'; M.k = 0;
    await tween(0.3, (k) => { M.k = k * 0.45; });
    pop('かわした!', H.x, 2.5, 'dodge');
    const hx = H.x;
    await tween(0.4, (k) => { M.k = 0.45 + 0.55 * k; M.x = mx - 1.0 * bell(k); H.x = hx - 0.9 * bell(k); H.y = 0.9 * bell(k); });
    H.x = hx; H.y = 0; M.mode = 'idle'; M.x = mx;
  }
  // 逃げられた：向きを変えて右へ走り去る
  async function escape() {
    if (!M) return;
    const u = M; await tween(0.2, (k) => { u.yaw = -Math.PI / 2 + 0.45 + (Math.PI - 0.45) * k; }); // 右を向く
    u.yaw = Math.PI / 2; u.mode = 'flee';
    const x0 = u.x; await tween(0.9, (k) => { u.x = x0 + (12 + u.w * 1.5) * k * k; }); // 画面の外まで走ってから消える
    dropMon(); walk = true;
  }
  // 負け：村人がひざをつく
  async function lose() {
    await tween(0.6, (k) => { H.kneel = ease(k); });
    await wait(0.5);
    if (M) { const u = M; await tween(0.2, (k) => { u.yaw = -Math.PI / 2 + 0.45 + (Math.PI - 0.45) * k; }); u.yaw = Math.PI / 2; u.mode = 'walk'; const x0 = u.x; await tween(1.3, (k) => { u.x = x0 + (12 + u.w * 1.5) * k; }); dropMon(); }
    await tween(0.4, (k) => { H.kneel = 1 - k; }); H.kneel = 0; walk = true; H.mode = 'walk'; H.yaw = Math.PI / 2;
  }
  function reset() { clearShadow(); dropMon(); walk = true; cine = 0; H.mode = 'walk'; H.x = -2.3; H.y = 0; H.k = 0; H.kneel = 0; H.flash = 0; H.dip = 0; H.bend = 0; H.yaw = Math.PI / 2; }
  // 村人の顔（カットインに使う絵）
  function portrait() {
    const c2 = new THREE.PerspectiveCamera(22, 1, 0.1, 50), pr = R.getPixelRatio();
    animate(hero, 'idle', 0); H.root.position.set(H.x, 0, 0); H.root.rotation.y = 0.35; H.root.updateMatrixWorld(true);
    c2.position.set(H.x + 0.7, 2.0, 3.4); c2.lookAt(H.x, 1.55, 0);
    R.setPixelRatio(1); R.setSize(256, 256, false); R.render(scene, c2); const url = R.domElement.toDataURL('image/png');
    R.setPixelRatio(pr); fit(); return url;
  }

  function fit() { const r = host.getBoundingClientRect(); const w = Math.max(1, r.width), h = Math.max(1, r.height); R.setSize(w, h, false); cam.aspect = w / h; cam.fov = w / h < 1.8 ? 36 : 30; cam.updateProjectionMatrix(); }
  new ResizeObserver(fit).observe(host); fit();

  let last = performance.now(), alive = true, frozen = false;
  function loop(now) { if (!alive) return; if (!frozen) frame(Math.min(0.05, (now - last) / 1000)); last = now; requestAnimationFrame(loop); }
  function frame(dt) {
    const rdt = dt;
    if (stop > 0) { stop -= dt; dt = 0; } else dt *= slow;
    T += dt;
    for (let i = tw.length - 1; i >= 0; i--) { const w = tw[i], k = clamp((T - w.t0) / w.dur); w.fn(k); if (k >= 1) { tw.splice(i, 1); w.ok(); } }
    // 歩く：床と壁を左へ流す（村人は右へ進む向き）。トンネルは壁の模様と同じ速さ（1 こま 4 の幅 × 1/6）
    if (walk) { scroll += dt * 1.6; ftex.offset.x = scroll / 2; wtex.offset.x = scroll / 6; }
    tun.position.x = ((2.4 - scroll * (4 / 6) + TUN_SPAN / 2) % TUN_SPAN + TUN_SPAN) % TUN_SPAN - TUN_SPAN / 2;
    // 村人
    const P = hero.userData.parts;
    if (H.mode === 'strike') animate(hero, 'strike', T, Math.min(0.999, H.k));
    else animate(hero, walk || H.mode === 'walk' ? 'walk' : 'idle', T);
    const hb = H.mode === 'idle' && !walk && !H.kneel ? Math.sin(T * 2.6) * 0.014 : 0; // 構えて待つ間の呼吸
    H.tilt.rotation.x = H.bend; H.tilt.scale.set(1 + 0.05 * H.dip - hb * 0.4, 1 - 0.09 * H.dip + hb, 1 + 0.05 * H.dip - hb * 0.4); // 構えで沈む（つぶれる）・振り抜きで前へ・被弾でのけぞる。足もとが支点なので床にめり込まない
    if (H.kneel > 0) { P.body.position.y -= 0.35 * H.kneel; P.rleg.rotation.x = -1.4 * H.kneel; P.lleg.rotation.x = 0.2 * H.kneel; P.body.rotation.x = 0.35 * H.kneel; P.head.rotation.x = 0.4 * H.kneel; P.rarm.rotation.x = -0.4 * H.kneel; }
    H.root.position.set(H.x, H.y, 0); H.root.rotation.y = H.yaw; H.sh.position.set(H.x, 0.01, 0);
    tint(H.mats, Math.max(0, H.flash), Math.max(0, -H.flash));
    // 相手
    if (M) {
      pose(M, T + M.t0);
      { // 待機の呼吸と揺れ（12/21 本人「エフェクトとアニメーションがまだまだ」）：止まった絵にしない。大きい相手ほどゆっくり深く。崩れ落ちる時（sq）はつぶれて横に広がる
        const idle = M.mode === 'idle', sp = M.h > 3 ? 1.3 : 2.4, b = idle ? Math.sin((T + M.t0) * sp) * (M.h > 3 ? 0.035 : 0.028) : 0, q = M.sq || 0;
        M.model.scale.set(M.sc0.x * (1 - b * 0.45 + q * 0.25), M.sc0.y * (1 + b - q * 0.45), M.sc0.z * (1 - b * 0.45 + q * 0.25));
        if (idle) M.lean.rotation.z = Math.sin((T + M.t0) * sp * 0.5) * 0.035;
      }
      M.root.position.set(M.x, M.y, 0); M.root.rotation.y = M.yaw; M.sh.position.set(M.x, 0.01, 0.1); M.sh.visible = M.y < 3;
      tint(M.mats, M.flash, 0, M.fade);
    }
    if (SHD) { pose(SHD, T); const a = clamp((T - SHD.t0) / 0.6); SHD.root.position.x = 3.2 + Math.sin(T * 0.8) * 0.15; for (const x of SHD.mats) x.m.opacity = 0.9 * a; for (const e of SHD.eyes) e.visible = Math.sin(T * 3) > -0.7; }
    // 飛び散る箱・剣の軌跡
    for (let i = fxs.length - 1; i >= 0; i--) { const f = fxs[i], a = (T - f.t0) / f.life; if (a >= 1) { scene.remove(f.m); fxs.splice(i, 1); continue; } f.v.y -= 9 * dt; f.m.position.addScaledVector(f.v, dt); f.m.material.opacity = 1 - a; f.m.rotation.x += dt * 8; }
    for (let i = slashes.length - 1; i >= 0; i--) { const s = slashes[i], a = (T - s.t0) / 0.3; if (a >= 1) { scene.remove(s.m); slashes.splice(i, 1); continue; } s.m.material.opacity = 1 - a; s.m.scale.x = 0.6 + a * 0.8; s.m.rotation.z = -0.7 + a * 0.5; }
    for (let i = efx.length - 1; i >= 0; i--) {
      const f = efx[i], a = (T - f.t0) / f.life;
      if (a >= 1) { scene.remove(f.m); if (f.kind !== 'spark') f.m.geometry.dispose(); f.m.material.dispose(); efx.splice(i, 1); continue; }
      if (f.kind === 'gath') { if (a < 0) continue; const e = ease(a); f.m.position.set(f.sx + (f.tx - f.sx) * e, f.sy + (f.ty - f.sy) * e, 1.0); f.m.scale.setScalar(0.3 * (1 - 0.5 * e)); f.m.material.opacity = Math.min(1, a * 4); continue; }
      if (f.kind === 'mote') { if (a < 0) continue; f.m.position.addScaledVector(f.v, dt); f.m.position.x += Math.sin(T * 3 + f.ph) * dt * 0.4; f.m.material.opacity = a < 0.2 ? a * 5 : 1 - (a - 0.2) / 0.8; continue; }
      if (f.kind === 'flash') { f.m.scale.setScalar(f.size * (0.5 + a * 0.7)); f.m.material.opacity = 1 - a; }
      else if (f.kind === 'arc') { f.m.material.opacity = f.op * (1 - a * a); f.m.scale.setScalar(1 + a * 0.22); f.m.rotation.z = f.spin * a * 0.5; }
      else if (f.kind === 'ring') { f.m.scale.setScalar(1 + a * 4); f.m.material.opacity = 1 - a; }
      else if (f.kind === 'fring') { f.m.scale.setScalar(f.r * (0.25 + 0.75 * ease(a))); f.m.material.opacity = 0.9 * (1 - a); }
      else { f.v.y -= 10 * dt; f.m.position.addScaledVector(f.v, dt); f.m.rotation.z = Math.atan2(f.v.y, f.v.x); f.m.material.opacity = 1 - a; }
    }
    hitL.intensity = Math.max(0, hitL.intensity - dt * 220);
    zoom = Math.max(0, zoom - dt * 3.2);
    // カメラ：横から少し上。相手が大きい時は引いて全身を入れる（上は頭＋数字の分・左は村人）。ゆれ・当たった時は少し寄る
    {
      const th = Math.tan(cam.fov * Math.PI / 360), asp = Math.max(0.5, cam.aspect);
      // 大きい相手は手前（カメラ側）にも張り出して大きく写るので、その分（前 = 幅の半分）近いとして測る
      const top = Math.max(2.6, M ? M.h * 1.08 + 1.0 : 0), xl = -3.6, xr = Math.max(3.6, M ? M.home + M.w / 2 + 0.5 : 0), fr = M && M.h > 3 ? M.w / 2 : 0;
      const need = Math.max(9.6, ((top + 0.3) / 2 + 0.25) / th + fr, ((xr - xl) / 2 + 0.3) / (th * asp) + fr * 0.5);
      const ly = Math.max(1.45, top - (need - fr) * th * 0.95), lx = Math.max(0.15, (xl + xr) / 2), q = 1 - Math.exp(-rdt * 3);
      VIEW.d += (need - VIEW.d) * q; VIEW.y += (ly - VIEW.y) * q; VIEW.x += (lx - VIEW.x) * q;
    }
    const zs = VIEW.d / 9.6, sx = shake > 0 ? (Math.random() - 0.5) * shake : 0, sy = shake > 0 ? (Math.random() - 0.5) * shake : 0; shake = Math.max(0, shake - dt * 1.6);
    cam.position.set(VIEW.x + sx + zoom * 0.25 * zs, VIEW.y + 0.9 * zs + sy - zoom * 0.1, VIEW.d - zoom * zs); cam.lookAt(VIEW.x + zoom * 0.3 * zs, VIEW.y, 0);
    scene.fog.near = VIEW.d + 4.4; scene.fog.far = VIEW.d + 24.4;
    cineV += (cine - cineV) * (1 - Math.exp(-rdt * 9)); bars[0].style.transform = `scaleY(${cineV.toFixed(3)})`; bars[1].style.transform = bars[0].style.transform;
    R.render(scene, cam);
  }
  requestAnimationFrame(loop);
  return {
    appear, attack, hurt, guard, dodge, escape, lose, die, reset, shadow, clearShadow, portrait, setStage,
    setLap: (n) => { lapN = n | 0; }, // 二周目から相手を色違いに（次に出る相手から）
    walking: (on) => { walk = on; if (on) { H.mode = 'walk'; H.yaw = Math.PI / 2; } else { H.mode = 'idle'; H.yaw = Math.PI / 2 - 0.45; } },
    get mon() { return M ? M.key : ''; },
    get size() { if (!M) return null; M.root.updateMatrixWorld(true); const b = new THREE.Box3().setFromObject(M.lean); return { h: M.h, w: M.w, x: M.x, y0: b.min.y, view: VIEW.d }; }, // 確かめ用（y0：足もと。0 なら床に付いている）
    hero: () => { const b = new THREE.Box3().setFromObject(hero); return { h: b.max.y - b.min.y, y0: b.min.y }; }, // 確かめ用：村人の背の高さ
    monScreen: () => { if (!M) return null; const v = new THREE.Vector3(M.x, Math.min(M.h * 0.5, 2), 0).project(cam), r = host.getBoundingClientRect(); return { x: r.left + (v.x + 1) / 2 * r.width, y: r.top + (1 - v.y) / 2 * r.height }; },
    seek: (sec) => { for (let i = 0; i < sec * 60; i++) frame(1 / 60); },
    freeze: (on) => { frozen = !!on; }, // 確かめ用：止めて 1 コマずつ（seek）見る
    destroy: () => { alive = false; R.dispose(); },
  };
}

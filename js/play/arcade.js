// ゲームセンター（遊ぶの村・テスト。EXTRAS の時だけ village.js から読む）
//   入口に近づくと「あそぶ」が出て、押すとゲーセンの画面が開く。クレーンゲーム・もぐらたたき・メダルゲーム。
//   島コインはまだだれも持っていない（L.coin）ので、テスト用の残高を localStorage に置く。1 回 1 枚。
//   点数・ランキング・取ったものも localStorage だけ（サーバー・data/ には書かない）。
//   コインの絵はガチャのページのドット絵のコイン（video/chira/island_coin.svg と同じ）。
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { rouletteGame } from './roulette.js';
import { sfx, sfxUnlock, sfxPreload, soundOn, setSound } from './arcsfx.js';
import { makeHammer, HAMMER } from './hammer3d.js';
import { coinBurst } from './coinfx.js';
import { runnerGame } from './runner.js'; // 島ダッシュ（テスト）
import { coinCfg } from '../workshop.js';
import { icon } from '../icons.js';

// 両替の割合（メダルゲーム）：島コイン coins 枚 → メダル medals 枚。ここを変えるだけで画面の表示も変わる
export const EXCHANGE = { coins: 100, medals: 10 };

const FONT = '"BIZ UDPGothic", "Yu Gothic", "Meiryo", sans-serif';
const COIN_SVG = "<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 16 16' shape-rendering='crispEdges'><rect x='5' y='0' width='6' height='16' fill='#a86a10'/><rect x='0' y='5' width='16' height='6' fill='#a86a10'/><rect x='2' y='2' width='12' height='12' fill='#a86a10'/><rect x='1' y='3' width='14' height='10' fill='#a86a10'/><rect x='3' y='1' width='10' height='14' fill='#a86a10'/><rect x='5' y='1' width='6' height='14' fill='#f0b830'/><rect x='1' y='5' width='14' height='6' fill='#f0b830'/><rect x='3' y='2' width='10' height='12' fill='#f0b830'/><rect x='2' y='3' width='12' height='10' fill='#f0b830'/><rect x='4' y='3' width='8' height='10' fill='#ffd860'/><rect x='3' y='4' width='10' height='8' fill='#ffd860'/><rect x='4' y='2' width='3' height='1' fill='#fff2b8'/><rect x='2' y='4' width='1' height='3' fill='#fff2b8'/><rect x='8' y='7' width='1' height='4' fill='#b07818'/><rect x='5' y='11' width='6' height='1' fill='#b07818'/><rect x='6' y='5' width='2' height='1' fill='#b07818'/><rect x='5' y='6' width='2' height='1' fill='#b07818'/><rect x='9' y='5' width='2' height='1' fill='#b07818'/><rect x='10' y='6' width='1' height='1' fill='#b07818'/><rect x='8' y='6' width='1' height='1' fill='#b07818'/></svg>";
const COIN_URL = 'data:image/svg+xml,' + encodeURIComponent(COIN_SVG);

// ---------- 記録（localStorage だけ） ----------
const KEY = { coins: 'arcade.coins', prizes: 'arcade.prizes', rank: 'arcade.rank' };
const START_COINS = 300; // テスト用の最初の島コイン
const lsGet = (k, d) => { try { const s = localStorage.getItem(k); return s == null ? d : JSON.parse(s); } catch (e) { return d; } };
const lsSet = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* 入らなくても遊べる */ } };
export const wallet = {
  get: () => { const n = lsGet(KEY.coins, null); return Number.isInteger(n) && n >= 0 ? n : START_COINS; },
  spend(k = 1) { const n = wallet.get(); if (n < k) return false; lsSet(KEY.coins, n - k); return true; },
  add(k) { lsSet(KEY.coins, wallet.get() + k); },
};
export const prizeList = { get: () => lsGet(KEY.prizes, []), add(p) { const a = prizeList.get(); a.unshift({ ...p, d: Date.now() }); lsSet(KEY.prizes, a.slice(0, 200)); } };
// ランキング：遊びごとに上から 10（点の高い順・同じ点は先の人が上）
export function addRank(game, score) {
  const r = lsGet(KEY.rank, {}); const a = (r[game] || []).concat([{ s: score, d: Date.now() }]);
  a.sort((x, y) => y.s - x.s || x.d - y.d); r[game] = a.slice(0, 10); lsSet(KEY.rank, r); // 12/10 本人「ランキングは上位 10 まで」
  return r[game].findIndex((e) => e.s === score) + 1;
}
const rankOf = (game) => lsGet(KEY.rank, {})[game] || [];
// クレーンで取った数（取ったものの一覧は 200 こまでなので、数は別に数える）
const prizeN = { get: () => { const n = lsGet('arcade.prizeN', null); return Number.isInteger(n) && n >= 0 ? n : prizeList.get().length; }, add() { const n = prizeN.get() + 1; lsSet('arcade.prizeN', n); return n; } };

// ---------- みんなのランキング（受け口の /play/arcade/score・/play/arcade/top。台と上限は worker.mjs の ARCADE_GAMES と同じ） ----------
//   自分の最高記録を上げた時だけ送る（この端末で送った最高は arcade.sent。受け口も同じか低い記録は書かない）。
//   受け口にまだ口がない・つながっていない時は送らない。「みんな」タブは「準備中」
export const ARC_RANK = { crane: { name: 'クレーン', unit: 'こ', max: 10000 }, mole: { name: 'もぐらたたき', short: 'もぐら', unit: '点', max: 300 }, medal: { name: 'メダルゲーム', short: 'メダル', unit: '枚', max: 100000 }, roulette: { name: 'ルーレット', unit: '枚', max: 100000 }, runner: { name: '島ダッシュ', short: 'ダッシュ', unit: '点', max: 20000 } };
// 受け口の ARCADE_GAMES にまだない台（いまはなし。島ダッシュは 12/11 に受け口へ足した）
const ARC_SOON = {};
const ARC_ALL = { ...ARC_RANK, ...ARC_SOON };
const ARC_NOTE = { crane: '取った数', mole: '1 回の点の最高', medal: '持ったメダルの最高', roulette: '1 回の当たりの最高', runner: '1 回の点の最高' };
const ARC_ORDER = ['mole', 'runner', 'crane', 'medal', 'roulette'];
let rankDep = null; const arcOff = {}; const arcTimer = {}, arcTopMemo = {};
const rankDeps = () => (rankDep ||= Promise.all([import('../mine.js'), import('../common.js')]).then(async ([Mi, Co]) => ({ Mi, Co, config: await Co.load('config').catch(() => ({})) })).catch(() => null));
export function arcReport(game, score) {
  const g = ARC_ALL[game];
  if (arcOff[game] || !g || !Number.isInteger(score) || score <= 0 || score > g.max || score <= (lsGet('arcade.sent', {})[game] || 0)) return;
  clearTimeout(arcTimer[game]); arcTimer[game] = setTimeout(() => arcSend(game, score), 2500); // メダルは何度も増えるので、落ち着いてから 1 回
}
async function arcSend(game, score) {
  const d = await rankDeps();
  if (!d || d.Mi.isDemo() || !d.Mi.apiBase(d.config) || !d.Mi.getToken(d.config)) return;
  try {
    const j = await d.Mi.api(d.config, '/play/arcade/score', { game, score });
    const s = lsGet('arcade.sent', {}); s[game] = Math.max(s[game] || 0, Number(j.best) || 0); lsSet('arcade.sent', s); delete arcTopMemo[game];
  } catch (e) { arcOff[game] = true; } // 口がまだない（古い受け口・島ダッシュ）・きょうの上限：この画面ではその台は送らない（ほかの台は送る）
}
// 上位の表（null＝準備中）。同じ台は 60 秒この画面で覚える
async function arcTop(game) {
  const m = arcTopMemo[game]; if (m && Date.now() - m.t < 60e3) return m.j;
  const d = await rankDeps(); if (!d) return null;
  if (d.Mi.isDemo()) return arcDemo(game, d);
  const base = d.Mi.apiBase(d.config); if (!base) return null;
  const r = await fetch(base + '/play/arcade/top?game=' + game).catch(() => null);
  const j = r && r.ok ? await r.json().catch(() => null) : null;
  if (!j || !Array.isArray(j.top)) return null;
  arcTopMemo[game] = { t: Date.now(), j }; return j;
}
// 見本（?demo-me=1）：村人の名前で 14 人。自分は 12 位
async function arcDemo(game, d) {
  const vs = (await d.Co.load('villagers').catch(() => [])).filter((x) => x && !x.gone), me = (await d.Mi.whoami().catch(() => null))?.villager;
  const others = vs.filter((x) => !me || x.key !== me.key), mx = { mole: 120, crane: 40, medal: 2400, roulette: 720, runner: 900 }[game];
  const top = others.slice(0, 13).map((x, i) => ({ v: x.key, s: Math.max(1, Math.round(mx * (1 - i * 0.065))) }));
  top.splice(1, 0, { v: null, s: Math.round(mx * 0.97), st: 1 }); if (me) top.splice(11, 0, { v: me.key, s: Math.max(1, Math.round(mx * 0.3)) });
  return { game, top, keep: 100 };
}

// ---------- 3D の部品 ----------
const M = {};
const mat = (c, o = {}) => {
  const k = [c, o.r, o.m, o.e, o.op].join('_');
  return (M[k] ||= new THREE.MeshStandardMaterial({ color: c, roughness: o.r ?? 0.6, metalness: o.m ?? 0, emissive: o.e ? c : 0x000000, emissiveIntensity: o.e || 0, transparent: o.op != null, opacity: o.op ?? 1, depthWrite: o.op == null }));
};
const sh = (m, cast = true) => { m.castShadow = cast; m.receiveShadow = true; return m; };
function rbox(par, w, h, d, x, y, z, m, r = 0.04) {
  const rr = Math.max(0.002, Math.min(r, w / 2 - 0.001, h / 2 - 0.001, d / 2 - 0.001));
  const o = sh(new THREE.Mesh(new RoundedBoxGeometry(w, h, d, 3, rr), m)); o.position.set(x, y, z); par.add(o); return o;
}
// x0..x1・y0..y1・z0..z1 の角の丸い箱
const rb = (par, x0, x1, y0, y1, z0, z1, m, r) => rbox(par, x1 - x0, y1 - y0, z1 - z0, (x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2, m, r);
function sph(par, r, x, y, z, m, sx = 1, sy = 1, sz = 1, seg = 18) { const o = sh(new THREE.Mesh(new THREE.SphereGeometry(r, seg, Math.round(seg * 0.75)), m)); o.position.set(x, y, z); o.scale.set(sx, sy, sz); par.add(o); return o; }
function cyl(par, rt, rbt, h, x, y, z, m, seg = 20) { const o = sh(new THREE.Mesh(new THREE.CylinderGeometry(rt, rbt, h, seg), m)); o.position.set(x, y, z); par.add(o); return o; }
function textTex(text, w, h, fg, bg) {
  const cv = document.createElement('canvas'); cv.width = 512; cv.height = Math.max(32, Math.round(512 * h / w));
  const g = cv.getContext('2d'); if (bg) { g.fillStyle = bg; g.fillRect(0, 0, cv.width, cv.height); }
  let fs = Math.round(cv.height * 0.78); g.font = `900 ${fs}px ${FONT}`;
  while (fs > 8 && g.measureText(text).width > cv.width * 0.9) { fs -= 2; g.font = `900 ${fs}px ${FONT}`; }
  g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineWidth = fs * 0.14; g.strokeStyle = 'rgba(0,0,0,0.55)'; g.strokeText(text, cv.width / 2, cv.height / 2 + fs * 0.05);
  g.fillStyle = fg; g.fillText(text, cv.width / 2, cv.height / 2 + fs * 0.05);
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}
// 字の板（看板の面に少し浮かせて貼る）
function label(par, text, w, h, x, y, z, fg, glow = 0.6) {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshStandardMaterial({ map: textTex(text, w, h, fg), transparent: true, alphaTest: 0.3, emissive: 0xffffff, emissiveMap: null, emissiveIntensity: 0, roughness: 0.5 }));
  m.material.emissiveMap = m.material.map; m.material.emissiveIntensity = glow; m.position.set(x, y, z); par.add(m); return m;
}
// 電球の列（光る小さな玉。土台の上に半分うめずに乗せる）
function bulbs(par, n, x0, x1, y, z, cols) { for (let i = 0; i < n; i++) { const x = x0 + (x1 - x0) * (n === 1 ? 0.5 : i / (n - 1)); sph(par, 0.035, x, y, z, mat(cols[i % cols.length], { e: 1.2, r: 0.3 }), 1, 1, 1, 10).castShadow = false; } }
// ゲーセンの部屋（床のタイル・奥の壁・ネオンの筋）
function room(scene, w = 14, back = -3.2) {
  // 明るい木の床（板の色を少しずつ変える）・クリーム色の壁・下はパステルピンクの腰板と白い見切り
  const fl = new THREE.Mesh(new THREE.PlaneGeometry(w, 12), mat(0xd9a86c, { r: 0.7 })); fl.rotation.x = -Math.PI / 2; fl.receiveShadow = true; scene.add(fl);
  // 板は 1 枚の絵にまとめる（12/11 軽くする：前は板ごとに 28 枚。色・幅・すき間は前と同じ）
  { const n = Math.ceil(w / 0.5), cv = document.createElement('canvas'); cv.width = n * 16; cv.height = 4; const g = cv.getContext('2d'); g.fillStyle = '#d9a86c'; g.fillRect(0, 0, cv.width, 4);
    const PL = ['#e2b27a', '#cf9a5e', '#dcaa70']; for (let i = 0; i < n; i++) { g.fillStyle = PL[i % 3]; g.fillRect(i * 16, 0, 16 * 0.98, 4); }
    const tx = new THREE.CanvasTexture(cv); tx.colorSpace = THREE.SRGBColorSpace; tx.magFilter = THREE.NearestFilter; tx.minFilter = THREE.LinearFilter; tx.generateMipmaps = false;
    const t = new THREE.Mesh(new THREE.PlaneGeometry(n * 0.5, 12), new THREE.MeshStandardMaterial({ map: tx, roughness: 0.7 })); t.rotation.x = -Math.PI / 2; t.position.set(-w / 2 + n * 0.25, 0.002, 0); t.receiveShadow = true; scene.add(t); }
  const wall = new THREE.Mesh(new THREE.PlaneGeometry(w, 8), mat(0xfff1d6, { r: 0.9 })); wall.position.set(0, 4, back); wall.receiveShadow = true; scene.add(wall);
  const wain = new THREE.Mesh(new THREE.PlaneGeometry(w, 1.0), mat(0xffc6dc, { r: 0.8 })); wain.position.set(0, 0.5, back + 0.004); wain.receiveShadow = true; scene.add(wain);
  rb(scene, -w / 2, w / 2, 0.98, 1.06, back, back + 0.04, mat(0xffffff, { r: 0.5 }), 0.01);
  rb(scene, -w / 2, w / 2, 0, 0.12, back, back + 0.03, mat(0xffffff, { r: 0.5 }), 0.01);
}
function lights(scene, top = 6) {
  scene.add(new THREE.HemisphereLight(0xffffff, 0xd8b890, 1.5));
  const d = new THREE.DirectionalLight(0xfff4e0, 2.2); d.position.set(1.2, top, 3.0); d.castShadow = true;
  d.shadow.mapSize.set(1024, 1024); Object.assign(d.shadow.camera, { left: -3, right: 3, top: 4, bottom: -2, near: 0.5, far: 14 }); d.shadow.bias = -0.0006; d.shadow.normalBias = 0.02;
  scene.add(d); scene.add(d.target); d.target.position.set(0, 1, 0);
  const f = new THREE.DirectionalLight(0xffe8f4, 0.7); f.position.set(-2, 2.5, 5); scene.add(f);
  return d;
}
// カメラ：中心 c・幅 w・高さ h の枠が、たて・よこどちらの画面にも入る遠さ
function fitCam(cam, aspect, c, w, h, dir) {
  const t = Math.tan(THREE.MathUtils.degToRad(cam.fov / 2));
  const dist = Math.max(h / 2 / t, w / 2 / (t * aspect)) * 1.04;
  const v = new THREE.Vector3(...dir).normalize();
  cam.aspect = aspect; cam.position.set(c[0] + v.x * dist, c[1] + v.y * dist, c[2] + v.z * dist); cam.lookAt(c[0], c[1], c[2]); cam.updateProjectionMatrix();
}

// ---------- ぬいぐるみ（足もとが y=0・正面は +z。当たりの玉はどれも縦の軸の上） ----------
export const PRIZES = [
  { k: 'bear', name: 'くま', col: 0xb57a48, sub: 0xf0d2a8 },
  { k: 'bear', name: 'しろくま', col: 0xf3f0ea, sub: 0xd8d2c8 },
  { k: 'cat', name: 'ねこ', col: 0xf2a24a, sub: 0xfff2dc },
  { k: 'rabbit', name: 'うさぎ', col: 0xffc4da, sub: 0xffffff },
  { k: 'chick', name: 'ひよこ', col: 0xffd84a, sub: 0xff9a2a },
  { k: 'penguin', name: 'ペンギン', col: 0x2f3e62, sub: 0xf6f4ee },
];
function makePlush(P) {
  const g = new THREE.Group(), C = mat(P.col, { r: 0.95 }), S = mat(P.sub, { r: 0.95 }), BK = mat(0x1a1420, { r: 0.3 }), PK = mat(0xff8aa8, { r: 0.8 });
  const eyes = (y, z, r = 0.02) => { for (const s of [-1, 1]) { sph(g, r, s * 0.048, y, z, BK, 1, 1, 0.7, 10); sph(g, r * 0.35, s * 0.048 + 0.006, y + 0.007, z + r * 0.6, mat(0xffffff, { e: 0.4 }), 1, 1, 1, 6); } };
  let spheres;
  if (P.k === 'chick') {
    sph(g, 0.2, 0, 0.2, 0, C, 1, 0.98, 0.95);
    for (const s of [-1, 1]) sph(g, 0.07, s * 0.19, 0.2, 0.0, C, 0.5, 1, 1.1);
    const beak = sh(new THREE.Mesh(new THREE.ConeGeometry(0.045, 0.09, 12), S)); beak.rotation.x = Math.PI / 2; beak.position.set(0, 0.25, 0.22); g.add(beak);
    eyes(0.3, 0.17);
    for (const s of [-1, 1]) sph(g, 0.045, s * 0.07, 0.02, 0.08, S, 1, 0.45, 1.4);
    sph(g, 0.035, 0, 0.405, 0, C, 1, 1.4, 1);
    spheres = [{ y: 0.2, r: 0.205 }, { y: 0.36, r: 0.09 }];
  } else if (P.k === 'penguin') {
    sph(g, 0.17, 0, 0.19, 0, C, 1, 1.12, 0.92);
    sph(g, 0.13, 0, 0.17, 0.05, S, 1, 1.15, 0.8);
    sph(g, 0.125, 0, 0.39, 0, C);
    sph(g, 0.08, 0, 0.37, 0.06, S, 1.1, 0.9, 0.75);
    const beak = sh(new THREE.Mesh(new THREE.ConeGeometry(0.03, 0.07, 10), mat(0xffa020, { r: 0.7 }))); beak.rotation.x = Math.PI / 2; beak.position.set(0, 0.37, 0.14); g.add(beak);
    eyes(0.41, 0.105, 0.018);
    for (const s of [-1, 1]) { sph(g, 0.06, s * 0.165, 0.2, 0, C, 0.35, 1.3, 0.8); sph(g, 0.05, s * 0.06, 0.02, 0.07, mat(0xffa020, { r: 0.7 }), 1, 0.4, 1.4); }
    spheres = [{ y: 0.19, r: 0.18 }, { y: 0.39, r: 0.13 }];
  } else {
    sph(g, 0.165, 0, 0.175, 0, C, 1, 1.05, 0.9);
    sph(g, 0.1, 0, 0.15, 0.075, S, 1, 1.1, 0.75);
    sph(g, 0.135, 0, 0.37, 0, C);
    sph(g, 0.06, 0, 0.345, 0.1, S, 1.1, 0.85, 0.8);
    sph(g, 0.02, 0, 0.365, 0.152, P.k === 'bear' ? BK : PK, 1.2, 0.8, 0.8, 10);
    eyes(0.4, 0.112);
    for (const s of [-1, 1]) { sph(g, 0.055, s * 0.155, 0.18, 0.04, C); sph(g, 0.06, s * 0.08, 0.036, 0.07, C, 1, 0.6, 1.25); }
    if (P.k === 'bear') for (const s of [-1, 1]) { sph(g, 0.05, s * 0.095, 0.47, 0, C, 1, 1, 0.7); sph(g, 0.028, s * 0.095, 0.47, 0.025, S, 1, 1, 0.5, 10); }
    if (P.k === 'cat') for (const s of [-1, 1]) { const e = sh(new THREE.Mesh(new THREE.ConeGeometry(0.05, 0.1, 4), C)); e.position.set(s * 0.08, 0.48, 0); e.rotation.set(0, Math.PI / 4, -s * 0.25); g.add(e); }
    if (P.k === 'cat') for (const s of [-1, 1]) for (const k of [0, 1]) { const w = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.004, 0.004), BK); w.position.set(s * 0.085, 0.35 + k * 0.018, 0.12); w.rotation.z = s * (k ? 0.15 : -0.1); g.add(w); }
    if (P.k === 'rabbit') for (const s of [-1, 1]) { const e = sh(new THREE.Mesh(new THREE.CapsuleGeometry(0.035, 0.13, 4, 10), C)); e.position.set(s * 0.05, 0.56, 0); e.rotation.z = -s * 0.12; g.add(e); const ie = sh(new THREE.Mesh(new THREE.CapsuleGeometry(0.018, 0.1, 4, 8), PK)); ie.position.set(s * 0.05, 0.56, 0.022); ie.rotation.z = -s * 0.12; g.add(ie); }
    spheres = [{ y: 0.175, r: 0.17 }, { y: 0.37, r: 0.14 }];
    if (P.k === 'rabbit') spheres.push({ y: 0.56, r: 0.07 });
  }
  const top = Math.max(...spheres.map((s) => s.y + s.r));
  return { g, spheres, top, head: spheres[1].y };
}

// ---------- クレーンゲーム ----------
const FY = 1.02;                                  // 台の床の高さ
const PIT = { x: 1.0, z: 0.8 };                   // 台の中の半分の幅・奥行き
const HOLE = { x0: -1.0, x1: -0.42, z0: 0.22, z1: 0.8 }; // 景品の落とし口（左手前）
const HOME = { x: -0.71, z: 0.51 };
const HY_TOP = 2.3, CLAMP = { x: 0.74, z: 0.54 };
const TH_OPEN = 1.0, TH_SHUT = 0.2, L1 = 0.22, L2 = 0.16;
const CRANE_SFX = ['arc-claw', 'arc-small'], MOLE_SFX = ['arc-insert', 'arc-mole-up', 'arc-piko', 'arc-small', 'arc-stop'];
function craneGame(A) {
  const scene = new THREE.Scene(); scene.background = new THREE.Color(0xfff1d6);
  room(scene); lights(scene, 7);
  const BODY = mat(0xff5fa0, { r: 0.45 }), BODY2 = mat(0xd63c80, { r: 0.5 }), WH = mat(0xf4f2fa, { r: 0.4 }), DK = mat(0x7a2450, { r: 0.7 }), STEEL = mat(0xc8ccd4, { r: 0.3, m: 0.5 }), GL = mat(0xd8f0ff, { r: 0.05, op: 0.12 });
  const G = new THREE.Group(); scene.add(G);
  // 土台：下の箱と、落とし口の穴が上から通る上の箱（角を丸めた押し出し）・まわりの白い帯・前の板・足
  rb(G, -1.2, 1.2, 0.08, 0.34, -1.0, 1.0, BODY, 0.06);
  { const B = 0.03, s = new THREE.Shape(); s.moveTo(-1.2 + B, -1.0 + B); s.lineTo(1.2 - B, -1.0 + B); s.lineTo(1.2 - B, 1.0 - B); s.lineTo(-1.2 + B, 1.0 - B); s.lineTo(-1.2 + B, -1.0 + B);
    const h = new THREE.Path(); h.moveTo(HOLE.x0 - B, HOLE.z0 - B); h.lineTo(HOLE.x0 - B, HOLE.z1 + B); h.lineTo(HOLE.x1 + B, HOLE.z1 + B); h.lineTo(HOLE.x1 + B, HOLE.z0 - B); h.lineTo(HOLE.x0 - B, HOLE.z0 - B); s.holes.push(h);
    const up = sh(new THREE.Mesh(new THREE.ExtrudeGeometry(s, { depth: (FY - 0.02) - 0.3 - 2 * B, bevelEnabled: true, bevelSize: B, bevelThickness: B, bevelSegments: 2 }), BODY));
    up.rotation.x = Math.PI / 2; up.position.y = FY - 0.02 - B; G.add(up);
    const chute = new THREE.Mesh(new THREE.BoxGeometry(HOLE.x1 - HOLE.x0 - 0.01, FY - 0.34, HOLE.z1 - HOLE.z0 - 0.01), new THREE.MeshStandardMaterial({ color: 0x120e20, side: THREE.BackSide, roughness: 1 }));
    chute.position.set((HOLE.x0 + HOLE.x1) / 2, (FY + 0.34) / 2, (HOLE.z0 + HOLE.z1) / 2); G.add(chute); }
  rb(G, -1.24, 1.24, 0.58, 0.7, 0.98, 1.04, WH, 0.03); rb(G, -1.24, 1.24, 0.58, 0.7, -1.04, -0.98, WH, 0.03);
  for (const sx of [-1, 1]) rb(G, sx * 1.21 - 0.03, sx * 1.21 + 0.03, 0.58, 0.7, -1.04, 1.04, WH, 0.03);
  rb(G, -0.3, 1.0, 0.16, 0.5, 1.0, 1.04, BODY2, 0.02);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) rb(G, sx * 1.1 - 0.08, sx * 1.1 + 0.08, 0, 0.1, sz * 0.9 - 0.08, sz * 0.9 + 0.08, DK, 0.02);
  // 取り出し口（前へ出た箱。中は暗い。前は開いている）
  const PX0 = -0.98, PX1 = -0.42, PY0 = 0.12, PY1 = 0.52, PZ1 = 1.34;
  rb(G, PX0 - 0.06, PX1 + 0.06, PY0 - 0.06, PY0, 1.0, PZ1, WH, 0.02);
  rb(G, PX0 - 0.06, PX1 + 0.06, PY1, PY1 + 0.06, 1.0, PZ1, WH, 0.02);
  for (const x of [PX0 - 0.06, PX1]) rb(G, x, x + 0.06, PY0, PY1, 1.0, PZ1, WH, 0.02);
  rb(G, PX0, PX1, PY0, PY1, 1.0, 1.02, DK, 0.005);
  // 札：口の真上、土台の前の面に出っぱった板（濃いピンクの縁・白い面）。字は大きく 1 行
  rb(G, -1.17, -0.31, 0.72, 0.97, 1.0, 1.045, mat(0xd63c80, { r: 0.5 }), 0.02);
  rb(G, -1.14, -0.34, 0.745, 0.945, 1.045, 1.06, WH, 0.008);
  label(G, 'とりだしぐち', 0.78, 0.19, -0.74, 0.845, 1.064, '#d0206f', 0.05);
  // 操作の台（右手前。レバーとボタン）
  rb(G, 0.05, 1.0, FY - 0.02, FY + 0.1, 0.84, 1.12, BODY2, 0.03);
  cyl(G, 0.018, 0.018, 0.14, 0.32, FY + 0.17, 0.98, STEEL, 10); sph(G, 0.045, 0.32, FY + 0.26, 0.98, mat(0xff3040, { r: 0.3 }));
  cyl(G, 0.07, 0.075, 0.03, 0.72, FY + 0.115, 0.98, mat(0x30303a)); const btn = cyl(G, 0.055, 0.055, 0.04, 0.72, FY + 0.15, 0.98, mat(0x4fd0ff, { e: 0.6, r: 0.3 }));
  // 床（落とし口のところは穴）と、落とし口の囲い（透明の板と縁）
  { const s = new THREE.Shape(); s.moveTo(-PIT.x, -PIT.z); s.lineTo(PIT.x, -PIT.z); s.lineTo(PIT.x, PIT.z); s.lineTo(-PIT.x, PIT.z); s.lineTo(-PIT.x, -PIT.z);
    const h = new THREE.Path(); h.moveTo(HOLE.x0, HOLE.z0); h.lineTo(HOLE.x0, HOLE.z1); h.lineTo(HOLE.x1, HOLE.z1); h.lineTo(HOLE.x1, HOLE.z0); h.lineTo(HOLE.x0, HOLE.z0); s.holes.push(h);
    const fl = sh(new THREE.Mesh(new THREE.ExtrudeGeometry(s, { depth: 0.04, bevelEnabled: false }), mat(0xfff0f6, { r: 0.7 })), false);
    fl.rotation.x = Math.PI / 2; fl.position.y = FY; G.add(fl); }
  const GUARD_H = 0.22, GUARDS = [{ x0: HOLE.x1, x1: HOLE.x1 + 0.03, z0: HOLE.z0, z1: HOLE.z1 }, { x0: HOLE.x0, x1: HOLE.x1 + 0.03, z0: HOLE.z0 - 0.03, z1: HOLE.z0 }];
  for (const q of GUARDS) { const m = new THREE.Mesh(new THREE.BoxGeometry(q.x1 - q.x0, GUARD_H, q.z1 - q.z0), mat(0xbfe8ff, { r: 0.1, op: 0.35 })); m.position.set((q.x0 + q.x1) / 2, FY + GUARD_H / 2, (q.z0 + q.z1) / 2); G.add(m);
    rb(G, q.x0 - 0.008, q.x1 + 0.008, FY + GUARD_H, FY + GUARD_H + 0.025, q.z0 - 0.008, q.z1 + 0.008, mat(0xffd23a, { r: 0.4 }), 0.008); }
  // ガラス・四すみの柱・上の箱（看板と電球）
  for (const s of [-1, 1]) { const f = new THREE.Mesh(new THREE.BoxGeometry(2.04, 1.6, 0.02), GL); f.position.set(0, FY + 0.8, s * 0.82); G.add(f); const sd = new THREE.Mesh(new THREE.BoxGeometry(0.02, 1.6, 1.62), GL); sd.position.set(s * 1.02, FY + 0.8, 0); G.add(sd); }
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) rb(G, sx * 1.03 - 0.05, sx * 1.03 + 0.05, FY, FY + 1.6, sz * 0.83 - 0.05, sz * 0.83 + 0.05, WH, 0.02);
  { const top = rb(G, -1.16, 1.16, FY + 1.6, FY + 2.12, -0.95, 0.95, BODY, 0.07); top.castShadow = false;
    const band = rb(G, -1.2, 1.2, FY + 1.58, FY + 1.66, -0.99, 0.99, WH, 0.03); band.castShadow = false;
    const pan = rb(G, -0.95, 0.95, FY + 1.72, FY + 2.04, 0.95, 0.99, mat(0x2a1c48, { r: 0.6 }), 0.02); pan.castShadow = false;
    label(G, 'クレーンゲーム', 1.8, 0.3, 0, FY + 1.88, 0.995, '#ffe45a', 0.9);
    bulbs(G, 14, -1.04, 1.04, FY + 2.12 + 0.034, 0.84, [0xffe45a, 0xff8ad0, 0x7ae8ff]);
    const lamp = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.02, 1.4), mat(0xffffff, { e: 1.0 })); lamp.position.set(0, FY + 1.59, 0); G.add(lamp); }
  // つり下げのレール（左右）・横の棒・台車
  for (const s of [-1, 1]) rb(G, s * 0.96 - 0.03, s * 0.96 + 0.03, 2.5, 2.56, -0.78, 0.78, STEEL, 0.01).castShadow = false;
  const bar = rbox(G, 1.98, 0.05, 0.06, 0, 2.47, 0, STEEL, 0.01); bar.castShadow = false;
  const cart = rbox(G, 0.18, 0.08, 0.16, 0, 2.44, 0, mat(0x3a3a48, { r: 0.4 }), 0.02);
  const cable = cyl(G, 0.008, 0.008, 1, 0, 2.3, 0, mat(0x222228), 6);
  // つめ（3 本。根もとで開いて、ひざで内へ曲がる）
  const claw = new THREE.Group(); G.add(claw);
  cyl(claw, 0.075, 0.085, 0.12, 0, 0.06, 0, STEEL); cyl(claw, 0.04, 0.04, 0.04, 0, 0.14, 0, mat(0x3a3a48));
  const pivs = [], samples = [];
  for (let i = 0; i < 3; i++) {
    const root = new THREE.Group(); root.rotation.y = i * Math.PI * 2 / 3 + Math.PI / 2; claw.add(root);
    const piv = new THREE.Group(); piv.position.set(0.06, 0.01, 0); root.add(piv); pivs.push(piv);
    rbox(piv, 0.028, L1, 0.045, 0, -L1 / 2, 0, STEEL, 0.01);
    const knee = new THREE.Group(); knee.position.set(0, -L1, 0); knee.rotation.z = -0.7; piv.add(knee);
    sph(knee, 0.024, 0, 0, 0, STEEL, 1, 1, 1, 10);
    rbox(knee, 0.024, L2, 0.04, 0, -L2 / 2, 0, STEEL, 0.01);
    sph(knee, 0.02, 0, -L2, 0, mat(0x3a3a48), 1, 1, 1, 8);
    for (const [p, y] of [[piv, 0], [piv, -L1 / 2], [knee, 0], [knee, -L2 / 2], [knee, -L2]]) { const o = new THREE.Object3D(); o.position.y = y; p.add(o); samples.push(o); }
  }
  for (const [x, z] of [[0, 0], [0.07, 0], [-0.07, 0], [0, 0.07], [0, -0.07]]) { const o = new THREE.Object3D(); o.position.set(x, 0, z); claw.add(o); samples.push(o); }
  // 景品（ぬいぐるみ）：玉をつなげた形のかんたんな物理（重さ・回転・まさつ・はね返り）。
  //   床・壁・落とし口の囲い・ほかのぬいぐるみに当たって、傾いたり、横に倒れたり、転がったり、積み重なったりする。底は平ら（4 つの足の点）なので立っていられる
  const prizes = [];
  const V3 = THREE.Vector3, Q4 = THREE.Quaternion, ZERO = new V3();
  const _a = new V3(), _b = new V3(), _n = new V3(), _r = new V3(), _t = new V3(), _q = new Q4();
  const inHole = (x, z) => x > HOLE.x0 && x < HOLE.x1 && z > HOLE.z0 && z < HOLE.z1;
  const freeAt = (x, z, skip, gap = 0.5) => Math.abs(x) <= PIT.x - 0.22 && Math.abs(z) <= PIT.z - 0.22 && !(x < HOLE.x1 + 0.25 && z > HOLE.z0 - 0.25) && prizes.every((p) => p === skip || p.state !== 'pit' || Math.hypot(p.X.x - x, p.X.z - z) >= gap);
  function spot(x0, z0, skip, gap) {
    for (let r = 0; r < 2.4; r += 0.04) for (let i = 0, n = r ? 18 : 1; i < n; i++) { const a = (i / n) * Math.PI * 2, x = x0 + Math.cos(a) * r, z = z0 + Math.sin(a) * r; if (freeAt(x, z, skip, gap)) return { x, z }; }
    return null;
  }
  const wc = (p, pt, out) => out.copy(pt.o).applyQuaternion(p.q).add(p.X); // 玉のまん中（世界の位置）
  function addPrize(x, z, P, y0 = 0, tilt = 0) {
    const b = makePlush(P), s = 0.92 + Math.random() * 0.12;
    let w3 = 0, wy = 0; for (const q of b.spheres) { const k = q.r ** 3; w3 += k; wy += q.y * k; }
    const comY = (wy / w3) * s, fr = 0.085 * s;
    const parts = b.spheres.map((q) => ({ o: new V3(0, q.y * s - comY, 0), r: q.r * s }));
    const feet = [[1, 1], [1, -1], [-1, 1], [-1, -1]].map(([a, c]) => new V3(a * fr, -comY, c * fr));
    const q = new Q4().setFromEuler(new THREE.Euler((Math.random() - 0.5) * tilt, (Math.random() - 0.5) * 1.2, (Math.random() - 0.5) * tilt));
    const p = { P, ...b, s, comY, parts, feet, X: new V3(x, FY + comY + y0, z), q, v: new V3(), w: new V3(), kv: new V3(), state: 'pit', x, y: FY, z, still: 0 };
    p.invM = 1 / ((w3 / 0.17 ** 3) * s ** 3); p.invI = p.invM / 0.022;
    b.g.scale.setScalar(s); G.add(b.g); prizes.push(p); place(p); return p;
  }
  const place = (p) => { p.g.quaternion.copy(p.q); _t.set(0, -p.comY, 0).applyQuaternion(p.q).add(p.X); p.g.position.copy(_t); p.x = _t.x; p.y = _t.y; p.z = _t.z; };
  const velAt = (p, r, out) => (p.state === 'pit' ? out.copy(p.w).cross(r).add(p.v) : out.copy(p.kv || ZERO));
  const applyImp = (p, r, dir, j) => { p.v.addScaledVector(dir, j * p.invM); p.w.addScaledVector(_t.copy(r).cross(dir), j * p.invI); };
  // 1 つの当たり：p は動く体、o は相手（null＝台・つかまれている物はつめといっしょに動く）。n は相手から p への向き
  function impulse(p, o, wp, n, pen, e, mu) {
    const dyn2 = o && o.state === 'pit', ra = new V3().copy(wp).sub(p.X), rb = o ? new V3().copy(wp).sub(o.X) : null;
    const corr = Math.max(0, pen - 0.0004) * 0.8;
    if (dyn2) { p.X.addScaledVector(n, corr * 0.5); o.X.addScaledVector(n, -corr * 0.5); } else p.X.addScaledVector(n, corr);
    if (n.y > 0.5 && !o) p.touch = true;
    const rv = velAt(p, ra, new V3()).sub(o ? velAt(o, rb, new V3()) : ZERO), vn = rv.dot(n); if (vn >= 0) return;
    const kA = p.invM + p.invI * _t.copy(ra).cross(n).lengthSq(), kB = dyn2 ? o.invM + o.invI * _t.copy(rb).cross(n).lengthSq() : 0;
    const j = (-(1 + (vn < -0.35 ? e : 0)) * vn) / (kA + kB);
    applyImp(p, ra, n, j); if (dyn2) applyImp(o, rb, n, -j);
    const rv2 = velAt(p, ra, new V3()).sub(o ? velAt(o, rb, new V3()) : ZERO), vt = rv2.addScaledVector(n, -rv2.dot(n)), sp = vt.length();
    if (sp > 1e-5) { vt.multiplyScalar(1 / sp); const kt = p.invM + p.invI * _t.copy(ra).cross(vt).lengthSq() + (dyn2 ? o.invM + o.invI * _t.copy(rb).cross(vt).lengthSq() : 0); const jt = Math.min(sp / kt, mu * j); applyImp(p, ra, vt, -jt); if (dyn2) applyImp(o, rb, vt, jt); }
    if (dyn2 && Math.abs(vn) > 0.05) o.still = 0;
  }
  // 台との当たり：床（落とし口の上はなし）・まわりの壁・落とし口の囲い・落とし口の中の壁
  function envContacts(p) {
    for (const pt of p.parts) {
      wc(p, pt, _a); const r = pt.r, hole = inHole(_a.x, _a.z);
      if (!hole && _a.y - r < FY && _a.y > FY - 0.15) impulse(p, null, _b.set(_a.x, FY, _a.z), _n.set(0, 1, 0), FY - (_a.y - r), 0.25, 0.75);
      if (_a.x + r > PIT.x) impulse(p, null, _b.set(PIT.x, _a.y, _a.z), _n.set(-1, 0, 0), _a.x + r - PIT.x, 0.2, 0.4);
      if (_a.x - r < -PIT.x) impulse(p, null, _b.set(-PIT.x, _a.y, _a.z), _n.set(1, 0, 0), -PIT.x - (_a.x - r), 0.2, 0.4);
      if (_a.z + r > PIT.z) impulse(p, null, _b.set(_a.x, _a.y, PIT.z), _n.set(0, 0, -1), _a.z + r - PIT.z, 0.2, 0.4);
      if (_a.z - r < -PIT.z) impulse(p, null, _b.set(_a.x, _a.y, -PIT.z), _n.set(0, 0, 1), -PIT.z - (_a.z - r), 0.2, 0.4);
      if (hole && _a.y < FY + 0.02) { // 落とし口の中：床の下にもぐらない
        if (_a.x + r > HOLE.x1) impulse(p, null, _b.set(HOLE.x1, _a.y, _a.z), _n.set(-1, 0, 0), _a.x + r - HOLE.x1, 0.1, 0.3);
        if (_a.z - r < HOLE.z0) impulse(p, null, _b.set(_a.x, _a.y, HOLE.z0), _n.set(0, 0, 1), HOLE.z0 - (_a.z - r), 0.1, 0.3);
      }
      for (const g of GUARDS) {
        const cx = Math.max(g.x0, Math.min(g.x1, _a.x)), cy = Math.max(FY, Math.min(FY + GUARD_H + 0.025, _a.y)), cz = Math.max(g.z0, Math.min(g.z1, _a.z));
        const dx = _a.x - cx, dy = _a.y - cy, dz = _a.z - cz, d = Math.hypot(dx, dy, dz);
        if (d < r && d > 1e-6) impulse(p, null, _b.set(cx, cy, cz), _n.set(dx / d, dy / d, dz / d), r - d, 0.2, 0.5);
      }
    }
    for (const f of p.feet) { _a.copy(f).applyQuaternion(p.q).add(p.X); if (!inHole(_a.x, _a.z) && _a.y < FY && _a.y > FY - 0.15) impulse(p, null, _b.copy(_a), _n.set(0, 1, 0), FY - _a.y, 0.1, 0.8); }
  }
  // ぬいぐるみどうし（つかまれている物は、つめといっしょに動いてほかを押す）
  function pairContacts() {
    const L = prizes.filter((p) => p.state === 'pit' || p.state === 'held');
    for (let i = 0; i < L.length; i++) for (let j = i + 1; j < L.length; j++) {
      const A = L[i], B = L[j]; if (A.state !== 'pit' && B.state !== 'pit') continue; if (A.X.distanceToSquared(B.X) > 0.64) continue;
      for (const pa of A.parts) for (const pb of B.parts) {
        const ca = wc(A, pa, new V3()), cb = wc(B, pb, new V3()), d = ca.distanceTo(cb), rr = pa.r + pb.r; if (d >= rr || d < 1e-6) continue;
        const n = ca.clone().sub(cb).multiplyScalar(1 / d), wp = cb.clone().addScaledVector(n, pb.r);
        if (A.state === 'pit') impulse(A, B, wp, n, rr - d, 0.15, 0.5); else impulse(B, A, wp, n.negate(), rr - d, 0.15, 0.5);
      }
    }
  }
  function stepBodies(dt) {
    const SUB = 3, h = dt / SUB, dyn = prizes.filter((p) => p.state === 'pit');
    for (let k = 0; k < SUB; k++) {
      for (const p of dyn) { p.touch = false; p.v.y -= 9.8 * h; p.X.addScaledVector(p.v, h); const wl = p.w.length(); if (wl > 1e-6) { _q.setFromAxisAngle(_t.copy(p.w).multiplyScalar(1 / wl), wl * h); p.q.premultiply(_q).normalize(); } }
      for (let it = 0; it < 2; it++) { for (const p of dyn) envContacts(p); pairContacts(); }
      for (const p of dyn) { // 止まりかけたら止める（床の上でいつまでも転がらない）
        if (p.touch) { p.w.multiplyScalar(0.97); if (p.v.lengthSq() < 0.0025) p.v.multiplyScalar(0.8); if (p.w.lengthSq() < 0.16) p.w.multiplyScalar(0.8); }
        p.still = p.v.lengthSq() < 0.0009 && p.w.lengthSq() < 0.04 ? p.still + h : 0;
      }
    }
    for (const p of prizes) if (p.state === 'pit' || p.state === 'held') place(p);
  }
  // はじめのぬいぐるみ：少しすき間をあけて、少し傾けて少し上から落とし、しばらく動かしてなじませる（寄りかかったり、倒れたりしたまま始まる）
  //   1 こずつ上から落とすので、先に落ちた物の上に乗ったり、寄りかかったりする。3 こに 1 こは横に倒れた向きで落とす
  { for (let n = 0; n < 6; n++) { // 6 こ：床が見えて、1 こずつ狙える数
      let x = 0, z = 0; for (let k = 0; k < 200; k++) { x = (Math.random() * 2 - 1) * (PIT.x - 0.22); z = (Math.random() * 2 - 1) * (PIT.z - 0.22); if (freeAt(x, z, null, n < 9 ? 0.36 : 0.12)) break; }
      const p = addPrize(x, z, PRIZES[n % PRIZES.length], 0.45, 0.7);
      if (n % 3 === 1) p.q.premultiply(_q.setFromAxisAngle(_t.set(Math.random() - 0.5, 0, Math.random() - 0.5).normalize(), 1.45 + Math.random() * 0.3));
      for (let k = 0; k < 14; k++) stepBodies(1 / 30);
    }
    for (let k = 0; k < 150; k++) stepBodies(1 / 30);
    for (let i = prizes.length - 1; i >= 0; i--) { const p = prizes[i]; if (p.X.y < FY - 0.1 || Math.abs(p.X.x) > PIT.x || Math.abs(p.X.z) > PIT.z) { G.remove(p.g); prizes.splice(i, 1); } } }
  // つめの状態
  //   ox・oz：ワイヤーにつるされたつめの、台車からのずれ（振り子。台車が動き出す・止まるとゆれて、だんだん収まる）
  const C = { x: HOME.x, z: HOME.z, hy: HY_TOP, th: TH_OPEN, st: 'idle', t: 0, grab: null, win: null, slipAt: -1, input: { x: 0, z: 0 }, ox: 0, oz: 0, vx: 0, vz: 0, pvx: 0, pvz: 0 };
  const _w = new THREE.Vector3(), _up = new THREE.Vector3(0, 1, 0), _pt = new THREE.Vector3(), _pa = new THREE.Vector3(), _pb = new THREE.Vector3();
  const cX = () => C.x + C.ox, cZ = () => C.z + C.oz; // つめの本当の位置
  function pose() {
    const L = Math.max(0.05, 2.4 - (C.hy + 0.16));
    claw.position.set(cX(), C.hy, cZ()); claw.rotation.set(Math.atan2(C.oz, L), 0, -Math.atan2(C.ox, L)); pivs.forEach((p) => { p.rotation.z = C.th; });
    bar.position.z = C.z; cart.position.set(C.x, 2.44, C.z);
    // ワイヤー：台車からつめの上（傾いたつめの軸の上）まで
    _pt.set(0, 0.16, 0).applyEuler(claw.rotation).add(claw.position); _pa.set(C.x, 2.4, C.z); const len = _pa.distanceTo(_pt);
    cable.scale.y = Math.max(0.01, len); cable.position.copy(_pa).add(_pt).multiplyScalar(0.5); cable.quaternion.setFromUnitVectors(_up, _pb.copy(_pa).sub(_pt).normalize());
    G.updateMatrixWorld(true);
  }
  // 振り子：台車の加速の反対へふれ、重力で戻り、空気と軸のまさつで収まる。下がるほどワイヤーが長く、ゆっくりゆれる
  function swing(dt, ax, az) {
    const L = Math.max(0.15, 2.4 - (C.hy + 0.16)), w2 = 9.8 / L, dmp = 4, fk = 0.5; // ゆれ幅は台車の加速の半分ぶん・1〜1.5 秒で収まる
    C.vx += (-w2 * C.ox - ax * fk - dmp * C.vx) * dt; C.vz += (-w2 * C.oz - az * fk - dmp * C.vz) * dt;
    C.ox += C.vx * dt; C.oz += C.vz * dt;
    const lim = 0.08; if (Math.hypot(C.ox, C.oz) > lim) { const k = lim / Math.hypot(C.ox, C.oz); C.ox *= k; C.oz *= k; }
    // ガラスの内側から出ない
    const mx = PIT.x - 0.13, mz = PIT.z - 0.13;
    if (Math.abs(cX()) > mx) { C.ox = Math.sign(cX()) * mx - C.x; C.vx *= -0.3; }
    if (Math.abs(cZ()) > mz) { C.oz = Math.sign(cZ()) * mz - C.z; C.vz *= -0.3; }
  }
  // つめが物に当たっているか（床・落とし口の囲い・景品の玉）
  function hits(only) {
    for (const o of samples) {
      o.getWorldPosition(_w); if (_w.y < FY + 0.012) return 'floor';
      for (const q of GUARDS) if (_w.x > q.x0 - 0.015 && _w.x < q.x1 + 0.015 && _w.z > q.z0 - 0.015 && _w.z < q.z1 + 0.015 && _w.y < FY + GUARD_H + 0.04) return 'guard';
      if (_w.x > HOLE.x0 && _w.x < HOLE.x1 && _w.z > HOLE.z0 && _w.z < HOLE.z1 && _w.y < FY + 0.05) return 'guard';
      for (const p of prizes) {
        if (p.state !== 'pit' || p === C.grab || (only && p !== only)) continue;
        for (const pt of p.parts) if (_w.distanceTo(wc(p, pt, _a)) < pt.r + 0.012) return p;
      }
    }
    return null;
  }
  const near = () => { let best = null, bd = 9; for (const p of prizes) if (p.state === 'pit') { const d = Math.hypot(p.X.x - cX(), p.X.z - cZ()); if (d < bd) { bd = d; best = p; } } return { p: best, d: bd }; };
  function insert() {
    if (C.st !== 'idle') return;
    if (!A.spend()) { A.say('コインが足りません'); return; }
    C.st = 'ready'; A.say('動かして「さげる」'); A.ctlUi(); sfxUnlock(); sfxPreload(CRANE_SFX);
  }
  function drop() { if (C.st !== 'ready') return; C.st = 'down'; C.shove = 0; C.shallow = false; C.input = { x: 0, z: 0 }; A.say('つかめるかな…'); A.ctlUi(); }
  // つかんでいた物を離す：つめの動きと、ゆれの回転をそのまま持って物理へ（落ちて、はねて、転がる）
  function letGo(p, why) {
    p.state = 'pit'; p.v.copy(p.kv); p.w.copy(C.sw ? C.sw.av : ZERO).add(_t.set((Math.random() - 0.5) * 1.5, (Math.random() - 0.5) * 1.0, (Math.random() - 0.5) * 1.5)); p.still = 0;
    p.watch = why; p.wt = 0; C.grab = null;
  }
  // つかんでいる間：つめの先（つかんだ所）からぶら下がる。動き出し・止まりでゆれ、重い方が下へ回る
  function holdStep(dt) {
    const p = C.grab; if (!p) return;
    _a.set(cX(), C.hy, cZ()).add(C.gpo); // つかんだ所
    const cv = C.cpos ? _b.set(cX(), C.hy, cZ()).sub(C.cpos).divideScalar(Math.max(dt, 1e-4)) : _b.set(0, 0, 0), acc = C.cvel ? new V3().copy(cv).sub(C.cvel).divideScalar(Math.max(dt, 1e-4)) : new V3();
    C.cpos = new V3(cX(), C.hy, cZ()); C.cvel = cv.clone();
    const S2 = C.sw, Lp = 0.3; acc.clampLength(0, 6);
    const f = new V3().copy(S2.aT).sub(S2.a).multiplyScalar(26).addScaledVector(S2.av, -3.2).add(_t.set(acc.z / Lp, 0, -acc.x / Lp));
    S2.av.addScaledVector(f, dt); S2.a.addScaledVector(S2.av, dt); S2.a.y = 0; if (S2.a.length() > 0.9) S2.a.setLength(0.9);
    const al = S2.a.length(); _q.set(0, 0, 0, 1); if (al > 1e-6) _q.setFromAxisAngle(_t.copy(S2.a).multiplyScalar(1 / al), al);
    const X0 = p.X.clone(); p.X.copy(C.off0).applyQuaternion(_q).add(_a); p.q.copy(_q).multiply(C.q0);
    p.kv.copy(p.X).sub(X0).divideScalar(Math.max(dt, 1e-4)); place(p);
  }
  function done(msg) { C.st = 'home'; A.say(msg); }
  function update(dt) {
    const sp = 0.75;
    // 振り子：台車の速さの変わり方（前のコマ）でゆらす。つめが景品の上に下りて閉じている間はほぼ止まる
    { const vx = C.lx == null ? 0 : (C.x - C.lx) / Math.max(dt, 1e-4), vz = C.lz == null ? 0 : (C.z - C.lz) / Math.max(dt, 1e-4); let ax = (vx - C.pvx) / Math.max(dt, 1e-4), az = (vz - C.pvz) / Math.max(dt, 1e-4); const al = Math.hypot(ax, az); if (al > 25) { ax *= 25 / al; az *= 25 / al; }
      C.lx = C.x; C.lz = C.z; C.pvx = vx; C.pvz = vz; C.pox = C.ox; C.poz = C.oz;
      if (C.st === 'close') { C.vx *= 0.7; C.vz *= 0.7; } else swing(dt, ax, az); }
    btn.material = C.st === 'ready' ? mat(0x4fd0ff, { e: 0.9, r: 0.3 }) : mat(0x4fd0ff, { e: 0.15, r: 0.3 });
    if (C.st === 'ready') {
      C.x = THREE.MathUtils.clamp(C.x + C.input.x * sp * dt, -CLAMP.x, CLAMP.x); C.z = THREE.MathUtils.clamp(C.z + C.input.z * sp * dt, -CLAMP.z, CLAMP.z);
    } else if (C.st === 'down') {
      const y0 = C.hy; C.hy -= 0.85 * dt; pose();
      let h = hits();
      // 12/10 本人「クレーンがちゃんと取れるか」：ねらった景品のとなりの景品に腕が当たると、そこで止まって浅くなり、真上からでも取れなかった（寝ている景品で多い）。
      //   となりの景品は腕で横へ押しのけて、そのまま下がる（押しのけるのは 15 cm 下がる分まで）
      if (h && typeof h === 'object') { const t = near(); if (t.p && t.d < 0.15 && h !== t.p && (C.shove || 0) < 0.15) { _t.set(h.X.x - cX(), 0, h.X.z - cZ()); const l = _t.length() || 1; h.v.addScaledVector(_t, 0.9 / l); h.v.y = Math.max(0, h.v.y); h.still = 0; C.shove = (C.shove || 0) + (y0 - C.hy); h = null; } }
      if (h) {
        C.hy = y0; C.ox = C.pox; C.oz = C.poz; C.vx = C.vz = 0; pose();
        // つめの先が頭の玉のまん中より下まで入ったら、つかめるかも
        const { p, d } = near(); let deep = false;
        if (p && d < 0.15) { let low = 9; for (let i = 4; i < 15; i += 5) { samples[i].getWorldPosition(_w); low = Math.min(low, _w.y); } deep = p.parts.some((pt) => { wc(p, pt, _a); return Math.hypot(_a.x - cX(), _a.z - cZ()) < pt.r + 0.04 && low < _a.y; });
          // 寝ている景品：真上からつめが体に当たると、玉のまん中まで届かず「浅い」で必ず失敗していた（12/10 確かめ：寝たうさぎは 7 回とも）。
          //   つめの先が玉の下 4 割まで入っていれば、つかめるかも（ただし持ちにくいので弱め＝shallow）
          if (!deep && h === p && p.parts.some((pt) => { wc(p, pt, _a); return Math.hypot(_a.x - cX(), _a.z - cZ()) < pt.r + 0.04 && low < _a.y + pt.r * 0.4; })) { deep = true; C.shallow = true; } } // 傾いた・寝た物も、つめの下にある玉のまん中より下まで入れば
        C.cand = deep ? p : null; C.cd = d; C.st = 'close'; C.t = 0; sfx('arc-claw', { vol: 0.75 });
        C.dbg = { deep, d: +d.toFixed(3), hy: +C.hy.toFixed(3), hit: typeof h === 'string' ? h : h === p ? 'target' : 'other' }; // 確かめ用
      } else if (C.hy < FY - 0.2) { C.st = 'close'; C.t = 0; C.cand = null; sfx('arc-claw', { vol: 0.75 }); }
    } else if (C.st === 'close') {
      C.t += dt;
      if (!C.stuck) {
        // 閉じるとつめの先が下がるので、床に当たる分はつめごと少し上げる（床にめりこまない）
        const th0 = C.th, hy0 = C.hy; C.th = Math.max(TH_SHUT, C.th - 1.6 * dt); pose();
        let h = hits(); for (let k = 0; h === 'floor' && k < 30; k++) { C.hy += 0.005; pose(); h = hits(); }
        if (h) { C.th = th0; C.hy = hy0; C.stuck = true; pose(); } else if (C.th <= TH_SHUT) C.stuck = true;
      }
      if (C.t > 0.9) {
        C.stuck = false;
        // つかめるか：閉じた 3 本のつめの先が、頭の玉のどこにかかっているかで決める（玉のまん中より下・玉のふちに近いほど下から支えられる）。
        //   体が大きい景品は重い。アームの力には少しだけむらがある。支えが弱いと、持ち上げる途中や運ぶ途中ですべり落ちる
        C.slipAt = -1; C.q = null; C.tips = [];
        if (C.cand) {
          // つめの先ごとに、いちばん近い玉の面にふれているか（ふれていれば、はさむ力で少し持てる）。
          //   玉のまん中より下にかかっていれば、下から引っかけて持てる（首の下・体の下側）
          const p = C.cand; let under = 0, hold = 0;
          for (let i = 4; i < 15; i += 5) {
            samples[i].getWorldPosition(_w); let best = null, bg = 9;
            for (const pt of p.parts) { wc(p, pt, _a); const gap = _w.distanceTo(_a) - pt.r; if (gap < bg) { bg = gap; best = { cy: _a.y, r: pt.r }; } }
            if (bg < 0.07) { const hook = Math.max(0, Math.min(1, (best.cy - _w.y) / (best.r * 0.6))); if (hook > 0.15) under++; hold += (0.35 + 0.65 * hook) * (1 - Math.max(0, bg) / 0.07 * 0.5); }
            C.tips.push([+bg.toFixed(3), +((best.cy - _w.y) / best.r).toFixed(2)]);
          }
          const heavy = (p.spheres[0].r * p.s) / 0.18, jit = ((A.luck != null ? A.luck : Math.random()) - 0.5) * 0.3;
          const q = hold / 3 / heavy + 0.12 - C.cd * 1.5 + jit - (C.shallow ? 0.12 : 0); C.q = +q.toFixed(2); C.under = under;
          if (q > 0.1) {
            C.grab = p; p.state = 'held'; p.kv.set(0, 0, 0);
            // つかんだ所＝3 本のつめの先のまん中。重い方（重心）がつかんだ所の真下へ回ろうとする（つめのはさむ力が強いほど回りにくい）
            const tp = new V3(); for (let i = 4; i < 15; i += 5) { samples[i].getWorldPosition(_w); tp.add(_w); } tp.multiplyScalar(1 / 3);
            C.gpo = tp.clone().sub(_b.set(cX(), C.hy, cZ())); C.off0 = p.X.clone().sub(tp); C.q0 = p.q.clone(); C.cpos = null; C.cvel = null;
            const dn = C.off0.clone().normalize(), ax = new V3().crossVectors(dn, _n.set(0, -1, 0)), ang = Math.acos(Math.max(-1, Math.min(1, dn.dot(_n)))) * Math.max(0.15, 0.75 - q);
            C.sw = { a: new V3(), av: new V3(), aT: ax.lengthSq() > 1e-8 ? ax.normalize().multiplyScalar(ang) : new V3() };
            C.slipAt = q > 0.32 ? -1 : q > 0.2 ? 0.35 + (q - 0.2) * 4 : 0.1; C.slipH = FY + 0.3 + q * 3;
          }
        }
        C.st = 'up'; C.t = 0;
      }
    } else if (C.st === 'up') {
      C.hy = Math.min(HY_TOP, C.hy + 0.6 * dt); pose();
      if (C.grab && C.slipAt >= 0 && C.slipAt < 0.2 && C.hy > C.slipH) { letGo(C.grab, 'slip'); A.say('あっ、落ちた！'); }
      if (C.hy >= HY_TOP) { C.st = 'carry'; C.t = 0; if (!C.grab && !A.msgHas('落ちた')) A.say('ざんねん…'); }
    } else if (C.st === 'carry') {
      C.t += dt;
      const dx = HOME.x - C.x, dz = HOME.z - C.z, dl = Math.hypot(dx, dz), st = sp * 0.8 * dt;
      if (dl <= st) { C.x = HOME.x; C.z = HOME.z; C.st = 'release'; C.t = 0; } else { C.x += dx / dl * st; C.z += dz / dl * st; }
      if (C.grab && C.slipAt >= 0.2 && C.t > C.slipAt * 2) { letGo(C.grab, 'slip'); A.say('あっ、落ちた！'); }
    } else if (C.st === 'release') {
      C.t += dt; C.th = Math.min(TH_OPEN, C.th + 1.6 * dt);
      if (C.grab && C.t > 0.25) letGo(C.grab, 'drop');
      if (C.t > 1.0 && !prizes.some((p) => p.watch)) { if (C.st === 'release') { C.st = 'idle'; if (!A.msgHas('取れた') && !A.msgHas('落ちた') && !A.msgHas('ざんねん')) A.say('ざんねん…'); A.ctlUi(); } }
    } else if (C.st === 'home') { C.st = 'idle'; A.ctlUi(); }
    // つめが開くのは「落とし口の上で離す時（release）」と「つかみ損ねた時（つかんでいない up・carry）」と、遊ぶ前だけ。
    //   つかんでいる間（up・carry）は、はさんだ角度のまま閉じておく
    const holding = (C.grab && (C.st === 'up' || C.st === 'carry')) || (C.st === 'up' && C.hy < FY + 0.95); // 低い所ではまわりの景品に当たらないよう、上がりきるまで開かない
    if (C.st !== 'close' && C.st !== 'release' && !holding) C.th = Math.min(TH_OPEN, C.th + 1.6 * dt);
    pose();
    // ぬいぐるみの物理・つかんでいる物・取り出し口
    holdStep(dt); stepBodies(dt);
    for (const p of prizes) {
      if (p.state === 'pit') {
        if (inHole(p.X.x, p.X.z) && p.X.y < FY - 0.3) win(p); // 落とし口の中へ落ちた
        else if (p.watch) { p.wt += dt; if (p.still > 0.5 || p.wt > 5) { if (p.watch === 'drop' && !A.msgHas('取れた')) A.say('ざんねん…'); p.watch = null; } }
      } else if (p.state === 'port') {
        p.t += dt; const u = Math.min(1, p.t / 0.28);
        p.g.quaternion.copy(p.q0p).slerp(p.pq, u * u); p.g.position.copy(p.pos); p.g.position.y += Math.max(0, p.drop * (1 - u * u)) + (u >= 1 ? Math.max(0, 0.025 * Math.sin((p.t - 0.28) * 18) * Math.exp(-(p.t - 0.28) * 9)) : 0);
        if (p.t > 2.6) { G.remove(p.g); p.state = 'gone'; }
      }
    }
    for (let i = prizes.length - 1; i >= 0; i--) if (prizes[i].state === 'gone') prizes.splice(i, 1);
  }
  function win(p) {
    // 取り出し口に出てくる（口の中に入る大きさに小さく）
    p.state = 'port'; p.t = 0; p.watch = null; const k = Math.min(0.66, (PY1 - PY0 - 0.04) / (p.top * p.s)); p.g.scale.setScalar(p.s * k);
    // 取り出し口に落ちた向き：立ったまま傾く か 横に寝る（口の中に収まる向きだけ）。少し上から落ちて、ぽんとはねる
    const bounds = (q) => { const mn = new V3(9, 9, 9), mx = new V3(-9, -9, -9); for (const pt of p.parts) { const c = new V3(0, (pt.o.y + p.comY) * k, 0).applyQuaternion(q), rr = pt.r * k; mn.min(c.clone().subScalar(rr)); mx.max(c.clone().addScalar(rr)); } return { mn, mx }; };
    const side = Math.random() < 0.55, sg = Math.random() < 0.5 ? 1 : -1;
    let pq = new Q4().setFromEuler(side ? new THREE.Euler(0.1, (Math.random() - 0.5) * 0.5, sg * (1.38 + Math.random() * 0.15)) : new THREE.Euler(0.12 + Math.random() * 0.15, (Math.random() - 0.5) * 0.8, (Math.random() - 0.5) * 0.45));
    let B = bounds(pq); if (B.mx.x - B.mn.x > PX1 - PX0 - 0.03 || B.mx.z - B.mn.z > PZ1 - 1.05) { pq = new Q4().setFromEuler(new THREE.Euler(0.15, 0.1, 0.12)); B = bounds(pq); }
    p.pq = pq; p.q0p = p.q.clone(); p.drop = 0.14;
    p.pos = new V3((PX0 + PX1) / 2 - (B.mn.x + B.mx.x) / 2, PY0 + 0.002 - B.mn.y, 1.03 - B.mn.z);
    A.prize({ k: p.P.k, name: p.P.name, col: p.P.col });
    A.say(`取れた！ ${p.P.name}`); sfx('arc-small', { vol: 0.85 });
    if (C.st === 'release' || C.st === 'carry' || C.st === 'up') { /* つめはそのまま帰る */ }
    setTimeout(() => { const s = spot((Math.random() - 0.3) * 1.2, (Math.random() - 0.5) * 0.9, null, 0.42); if (s) addPrize(s.x, s.z, PRIZES[Math.floor(Math.random() * PRIZES.length)], 0.8, 0.8); }, 900); // 新しいぬいぐるみは上から落ちてくる
  }
  pose();
  return {
    scene, C, prizes,
    // 正面と真横（横のガラスからのぞきこむ）。横長の画面ではクレーンが高さの 8 割ほど
    view: (cam, aspect) => (C.side ? fitCam(cam, aspect, [0.1, 1.68, 0.05], 2.6, 4.7, [1, 0.22, 0]) : fitCam(cam, aspect, [0, 1.5, 0.5], 2.75, 4.0, [0, 0.3, 1])),
    sideView: () => (C.side = !C.side),
    update, insert, drop, hits,
    tap() {},
    busy: () => C.st !== 'idle',
    ctl(el) {
      const st = C.st;
      const arr = (deg) => `<svg viewBox="0 0 20 20" width="20" height="20" style="transform:rotate(${deg}deg)"><path d="M6 3 L16 10 L6 17 Z" fill="#e0287f"/></svg>`;
      el.innerHTML = `<button type="button" class="pad" data-d="-1,0" aria-label="左">${arr(180)}</button><button type="button" class="pad" data-d="0,-1" aria-label="奥">${arr(-90)}</button><button type="button" class="pad" data-d="0,1" aria-label="手前">${arr(90)}</button><button type="button" class="pad" data-d="1,0" aria-label="右">${arr(0)}</button>` +
        (st === 'ready' ? '<button type="button" class="big" data-a="drop">さげる</button>' : `<button type="button" class="big" data-a="ins"${st === 'idle' ? '' : ' disabled'}><img src="${COIN_URL}" alt="">1 枚で遊ぶ</button>`);
      el.querySelectorAll('.pad').forEach((b) => {
        b.disabled = st !== 'ready';
        const [dx, dz] = b.dataset.d.split(',').map(Number);
        const on = (e) => { e.preventDefault(); if (C.st === 'ready') { C.input = { x: dx, z: dz }; b.classList.add('on'); } };
        const off = () => { if (C.input.x === dx && C.input.z === dz) C.input = { x: 0, z: 0 }; b.classList.remove('on'); };
        b.addEventListener('pointerdown', on); for (const ev of ['pointerup', 'pointerleave', 'pointercancel']) b.addEventListener(ev, off);
      });
      const big = el.querySelector('.big'); big.onclick = () => (big.dataset.a === 'drop' ? drop() : insert());
    },
    key(e, down) {
      const m = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
      if (m && C.st === 'ready') { if (down) C.input = { x: m[0], z: m[1] }; else if (C.input.x === m[0] && C.input.z === m[1]) C.input = { x: 0, z: 0 }; return true; }
      if (down && (e.key === ' ' || e.key === 'Enter')) { if (C.st === 'ready') drop(); else insert(); return true; }
      return false;
    },
    hud: () => '',
    start: () => A.say('1 枚入れてね'),
  };
}

// ---------- もぐらたたき ----------
const MOLE_T = 30;
function moleGame(A) {
  const scene = new THREE.Scene(); scene.background = new THREE.Color(0xfff1d6);
  room(scene); lights(scene, 7);
  const G = new THREE.Group(); scene.add(G);
  const TOP = 1.0, PT = 0.08, HR = 0.27, W = 3.0, D = 2.2;
  const GRN = mat(0x3bb36a, { r: 0.55 }), GRN2 = mat(0x2a8a50, { r: 0.6 }), WOOD = mat(0xc8894a, { r: 0.7 }), DK = mat(0x2a1a10, { r: 0.9 });
  // 箱（4 枚の壁と底。中は暗い）・前の看板・足
  rb(G, -W / 2, W / 2, 0.06, 0.12, -D / 2, D / 2, DK, 0.02);
  rb(G, -W / 2, W / 2, 0.06, TOP, D / 2 - 0.12, D / 2, GRN, 0.05); rb(G, -W / 2, W / 2, 0.06, TOP, -D / 2, -D / 2 + 0.12, GRN, 0.05);
  for (const s of [-1, 1]) rb(G, s * W / 2 - (s > 0 ? 0.12 : 0), s * W / 2 + (s < 0 ? 0.12 : 0), 0.06, TOP, -D / 2 + 0.1, D / 2 - 0.1, GRN, 0.05);
  rb(G, -W / 2 - 0.04, W / 2 + 0.04, 0.0, 0.1, -D / 2 - 0.04, D / 2 + 0.04, GRN2, 0.03);
  rb(G, -1.2, 1.2, 0.22, 0.74, D / 2, D / 2 + 0.06, mat(0xffe9a8, { r: 0.6 }), 0.03);
  label(G, 'もぐらたたき', 2.2, 0.42, 0, 0.48, D / 2 + 0.065, '#e2462e', 0.15);
  // 天板（穴が 9 つ・ふちが丸い）
  const COLS = [-0.92, 0, 0.92], ROWS = [-0.62, 0.02, 0.66], holes = [];
  { const s = new THREE.Shape(); s.moveTo(-W / 2 + 0.06, -D / 2 + 0.06); s.lineTo(W / 2 - 0.06, -D / 2 + 0.06); s.lineTo(W / 2 - 0.06, D / 2 - 0.06); s.lineTo(-W / 2 + 0.06, D / 2 - 0.06); s.lineTo(-W / 2 + 0.06, -D / 2 + 0.06);
    for (const z of ROWS) for (const x of COLS) { const h = new THREE.Path(); h.absarc(x, z, HR, 0, Math.PI * 2, true); s.holes.push(h); holes.push({ x, z }); }
    const tp = sh(new THREE.Mesh(new THREE.ExtrudeGeometry(s, { depth: PT - 0.02, bevelEnabled: true, bevelSize: 0.012, bevelThickness: 0.01, bevelSegments: 2, curveSegments: 40 }), WOOD));
    tp.rotation.x = Math.PI / 2; tp.position.y = TOP + PT - 0.01; G.add(tp); }
  const tube = new THREE.MeshStandardMaterial({ color: 0x1a1226, side: THREE.BackSide, roughness: 1 });
  for (const h of holes) {
    const rim = sh(new THREE.Mesh(new THREE.TorusGeometry(HR + 0.01, 0.035, 10, 40), mat(0x8a5a2a, { r: 0.5 }))); rim.rotation.x = Math.PI / 2; rim.position.set(h.x, TOP + PT + 0.012, h.z); G.add(rim);
    const tb = new THREE.Mesh(new THREE.CylinderGeometry(HR - 0.002, HR - 0.002, 0.5, 32, 1, true), tube); tb.position.set(h.x, TOP + PT - 0.25, h.z); G.add(tb);
  }
  // もぐら（カプセルの体・鼻先・目・ほっぺ。金のもぐらはヘルメット）
  const MH = 0.72, UP = TOP + PT + 0.44 - MH / 2, DOWN = TOP - 0.06 - MH / 2;
  const moles = holes.map((h) => {
    const g = new THREE.Group(); g.position.set(h.x, DOWN, h.z); G.add(g);
    const body = sh(new THREE.Mesh(new THREE.CapsuleGeometry(0.2, MH - 0.4, 6, 20), mat(0x7a5236, { r: 0.85 }))); g.add(body);
    sph(g, 0.15, 0, -0.05, 0.08, mat(0xc89a72, { r: 0.85 }), 1, 1.2, 0.8);
    sph(g, 0.085, 0, 0.06, 0.15, mat(0xe8c0a0, { r: 0.8 }), 1.15, 0.85, 0.9);
    sph(g, 0.04, 0, 0.09, 0.225, mat(0xff6a8a, { r: 0.35 }), 1, 0.85, 1);
    for (const s of [-1, 1]) { sph(g, 0.03, s * 0.075, 0.17, 0.165, mat(0x151018, { r: 0.25 }), 1, 1.15, 0.7, 12); sph(g, 0.009, s * 0.075 + 0.008, 0.183, 0.185, mat(0xffffff, { e: 0.5 }), 1, 1, 1, 6); sph(g, 0.035, s * 0.12, 0.06, 0.15, mat(0xff9ab0, { r: 0.9 }), 1, 0.7, 0.5, 10); }
    const hat = new THREE.Group(); g.add(hat); hat.visible = false;
    // ヘルメット：頭の丸みにかぶせる（つばの内側は頭の面にふれる高さ）。目より上
    const HY = MH / 2 - 0.2 + 0.075, dome = sh(new THREE.Mesh(new THREE.SphereGeometry(0.21, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2), mat(0xffd23a, { r: 0.3, m: 0.3 }))); dome.position.y = HY; hat.add(dome);
    const brim = sh(new THREE.Mesh(new THREE.CylinderGeometry(0.23, 0.23, 0.025, 28, 1, true), mat(0xffd23a, { r: 0.3, m: 0.3 }))); brim.position.y = HY; hat.add(brim);
    const brimTop = sh(new THREE.Mesh(new THREE.RingGeometry(Math.sqrt(0.2 * 0.2 - 0.075 * 0.075) - 0.003, 0.23, 28), mat(0xffd23a, { r: 0.3, m: 0.3 }))); brimTop.rotation.x = -Math.PI / 2; brimTop.position.y = HY + 0.0125; hat.add(brimTop);
    const brimBot = brimTop.clone(); brimBot.rotation.x = Math.PI / 2; brimBot.position.y = HY - 0.0125; hat.add(brimBot);
    // 12/10 本人「まちがえて叩くと減る物（マイナスのもぐら・爆弾）を、むずかしいけど見分けられるように」
    //   マイナスのもぐら：体が少しむらさきがかった灰色で、目の上に怒ったまゆ（よく見るとわかる）。爆弾：黒い玉に火のついた導火線
    const brows = new THREE.Group(); g.add(brows); brows.visible = false;
    for (const s of [-1, 1]) { const b = rbox(brows, 0.07, 0.018, 0.02, s * 0.078, 0.222, 0.19, mat(0x151018, { r: 0.4 }), 0.006); b.rotation.z = s * 0.45; }
    const mole = [...g.children], bomb = new THREE.Group(); g.add(bomb); bomb.visible = false;
    sph(bomb, 0.2, 0, 0.08, 0, mat(0x24222c, { r: 0.35, m: 0.4 })); sph(bomb, 0.05, -0.07, 0.17, 0.12, mat(0xffffff, { r: 0.2, e: 0.2 }), 1, 1, 0.6, 8);
    cyl(bomb, 0.06, 0.07, 0.06, 0, 0.29, 0, mat(0x55525e, { r: 0.4, m: 0.5 }), 12); const fuse = cyl(bomb, 0.012, 0.012, 0.12, 0.02, 0.37, 0, mat(0xc8a070, { r: 0.9 }), 6); fuse.rotation.z = -0.4;
    const spark = sph(bomb, 0.035, 0.05, 0.44, 0, mat(0xffc040, { e: 2.2 }), 1, 1, 1, 8);
    g.visible = false;
    return { g, body, hat, brows, mole, bomb, spark, x: h.x, z: h.z, k: 0, st: 'down', t: 0, life: 0, gold: false, kind: 'n' };
  });
  // ハンマー（占領戦と同じピコピコハンマー。js/play/hammer3d.js）。持ち手は手前、頭は上から縦に振り下ろして、打つ面が真下でもぐらの頭に当たる
  const HS = 1.1, ham = makeHammer(HS); scene.add(ham); ham.visible = false;
  const HAM_UP = 1.15; // 振り上げた角度（0 で柄が真上・頭はいちばん上）
  const hamA = (k) => -Math.PI / 2 + k; // k = 0：柄が奥へ水平・頭の筒が上下（打った所）
  const S = { st: 'idle', left: MOLE_T, score: 0, next: 0, hamT: -1 };
  function insert() { if (S.st !== 'idle') return; if (!A.spend()) { A.say('コインが足りません'); return; } Object.assign(S, { st: 'play', left: MOLE_T, score: 0, next: 0.4 }); A.say('出てきたらタップ！'); A.ctlUi(); sfxUnlock(); sfxPreload(MOLE_SFX); sfx('arc-insert', { vol: 0.7 }); }
  function update(dt) {
    if (S.st === 'play') {
      S.left -= dt;
      if (S.left <= 0) { S.left = 0; S.st = 'idle'; moles.forEach((m) => { if (m.st !== 'down') m.st = 'hide'; }); const r = addRank('mole', S.score); arcReport('mole', S.score); A.say(`おしまい！ ${S.score} 点${r === 1 ? '（1 位）' : ''}`); A.ctlUi(); sfx(r === 1 ? 'arc-small' : 'arc-stop', { vol: 0.8 }); }
      S.next -= dt;
      if (S.st === 'play' && S.next <= 0) {
        const free = moles.filter((m) => m.st === 'down'); const sp = 1 - (MOLE_T - S.left) / MOLE_T * 0.45;
        if (free.length) { const m = free[Math.floor(Math.random() * free.length)], r = Math.random(), late = S.left < MOLE_T - 4; m.st = 'rise'; m.life = (0.75 + Math.random() * 0.55) * sp;
          m.kind = r < 0.12 ? 'gold' : late && r < 0.26 ? 'minus' : late && r < 0.34 ? 'bomb' : 'n'; m.gold = m.kind === 'gold'; m.hat.visible = m.gold; m.brows.visible = m.kind === 'minus';
          for (const o of m.mole) o.visible = m.kind !== 'bomb'; if (m.kind !== 'bomb') m.hat.visible = m.gold, m.brows.visible = m.kind === 'minus'; m.bomb.visible = m.kind === 'bomb';
          m.body.material = mat(m.gold ? 0xd8a838 : m.kind === 'minus' ? 0x6e5a6e : 0x7a5236, { r: m.gold ? 0.4 : 0.85, m: m.gold ? 0.3 : 0 }); m.g.visible = true; m.g.scale.set(1, 1, 1); sfx('arc-mole-up', { vol: 0.4, rate: 0.92 + Math.random() * 0.16 }); }
        S.next = (0.35 + Math.random() * 0.45) * sp;
      }
    }
    for (const m of moles) {
      if (m.st === 'rise') { m.k = Math.min(1, m.k + dt * 6); if (m.k >= 1) { m.st = 'up'; m.t = 0; } }
      else if (m.st === 'up') { m.t += dt; if (m.t > m.life) m.st = 'hide'; }
      else if (m.st === 'hide') { m.k = Math.max(0, m.k - dt * 5); if (m.k <= 0) { m.st = 'down'; m.g.visible = false; } }
      else if (m.st === 'hit') { m.t += dt; m.g.scale.set(1 + 0.15 * Math.max(0, 1 - m.t * 4), Math.max(0.7, 1 - m.t * 2), 1); if (m.t > 0.18) { m.k = Math.max(0, m.k - dt * 7); if (m.k <= 0) { m.st = 'down'; m.g.visible = false; m.g.scale.set(1, 1, 1); } } }
      if (m.kind === 'bomb' && m.g.visible) m.spark.scale.setScalar(0.7 + 0.5 * Math.abs(Math.sin(performance.now() / 70)));
      const e = m.st === 'hit' ? m.k : 1 - Math.pow(1 - m.k, 2.4);
      m.g.position.y = DOWN + (UP - DOWN) * e + (m.st === 'hit' ? -(1 - m.g.scale.y) * MH / 2 : 0);
    }
    if (S.hamT >= 0) {
      S.hamT += dt; const t = S.hamT;
      ham.rotation.x = hamA(t < 0.07 ? HAM_UP * (1 - (t / 0.07) * (t / 0.07)) : t < 0.2 ? 0 : Math.min(HAM_UP, (t - 0.2) * 6));
      if (t > 0.42) { ham.visible = false; S.hamT = -1; }
    }
  }
  const ray = new THREE.Raycaster();
  function tap(r) {
    if (S.st !== 'play') return;
    ray.ray.copy(r);
    const live = moles.filter((m) => (m.st === 'up' || m.st === 'rise') && m.k > 0.35);
    const hit = ray.intersectObjects(live.map((m) => m.g), true)[0];
    if (!hit) return;
    let o = hit.object; const m = live.find((q) => { let p = o; while (p) { if (p === q.g) return true; p = p.parent; } return false; });
    if (!m) return;
    m.st = 'hit'; m.t = 0; const pts = m.gold ? 3 : m.kind === 'minus' ? -2 : m.kind === 'bomb' ? -3 : 1; S.score = Math.max(0, S.score + pts); if (pts < 0) sfx('arc-miss', { vol: 0.5 }); else sfx('arc-piko', { vol: 0.35, rate: /* 12/10 本人「たたく音が大きい」0.9 → 0.35 */ m.gold ? 1.12 : 0.96 + Math.random() * 0.08 });
    // ハンマーの頭の下が、もぐらの頭のてっぺんにちょうど当たる所
    const topY = m.g.position.y + MH / 2;
    ham.position.set(m.x, topY + HAMMER.half * HS, m.z + HAMMER.headY * HS); ham.rotation.x = hamA(HAM_UP); ham.visible = true; S.hamT = 0;
    A.pop(pts > 0 ? `+${pts}` : `${pts}`, new THREE.Vector3(m.x, topY + 0.3, m.z), pts < 0 ? '#ff4a4a' : m.gold ? '#ffd23a' : '#ffffff');
  }
  return {
    scene, S, moles,
    view: (cam, aspect) => fitCam(cam, aspect, [0, 0.85, 0.15], 3.3, 3.1, [0, 1.05, 1]),
    update, insert, tap, busy: () => S.st !== 'idle',
    ctl(el) { el.innerHTML = `<button type="button" class="big" data-a="ins"${S.st === 'idle' ? '' : ' disabled'}><img src="${COIN_URL}" alt="">1 枚で遊ぶ</button>`; el.querySelector('.big').onclick = insert; },
    key: (e, down) => { if (down && (e.key === ' ' || e.key === 'Enter')) { insert(); return true; } return false; },
    hud: () => `<span>のこり ${Math.ceil(S.left)} 秒</span><span>${S.score} 点</span>`,
    start: () => A.say('まゆの怒ったもぐらと爆弾はたたかない'),
  };
}

// ---------- メダルゲーム ----------
//   島コインをメダルに替える（割合は先頭の EXCHANGE）。投入口を左右に動かして「入れる」。台は 3 段：
//   いちばん上のステージ → 2 段目の押し台（前後と左右にゆれる。上のメダルは左右へ流れ、壁で回り込む）→ 下の床。
//   前のふちから落ちたメダルは筒を通って受け皿に出て、持ちメダルにもどる。
//   ステージの前を左右に動くチャンスの穴：メダルが入ると、押し台のまん中からメダルのタワー（らせんにずれて積み重なる）が伸び、崩れて場へ流れる。
//   ときどき上からボール（赤・青・緑・まれに光る金）が場に落ちる。メダルといっしょに押されて前から落ちたら、色ごとの枚数のタワー。
//   金はジャックポット（高いタワー）。持ちメダルの数は localStorage。
const MED = { r: 0.058, h: 0.016 };
export const medals = {
  get: () => { const n = lsGet('arcade.medals', 0); return Number.isInteger(n) && n >= 0 ? n : 0; },
  set: (n) => lsSet('arcade.medals', Math.max(0, n | 0)), // のこり回数（点ではないので、みんなのランキングには送らない）
};
function medalGame(A) {
  const scene = new THREE.Scene(); scene.background = new THREE.Color(0xfff1d6);
  room(scene); const sun = lights(scene, 7); sun.position.set(0.6, 7, 3.2);
  const G = new THREE.Group(); scene.add(G);
  const FY = 1.0, W = 0.9, FE = 0.55, WB = -0.86, PH = 0.13, PZ0 = -0.56, PZ1 = -0.2;
  const BODY = mat(0x2f6fd8, { r: 0.45 }), BODY2 = mat(0x1f4fa8, { r: 0.5 }), CHROME = mat(0xdfe4ec, { r: 0.22, m: 0.75 }), GOLDM = mat(0xffc83a, { r: 0.3, m: 0.6 }), DK = mat(0x3a2a30, { r: 0.8 });
  // 台：土台（前の面は床の前のふちと同じ所）・遊ぶ床・左右の壁（上に光る縁）・前の払い出し口
  rb(G, -1.05, 1.05, 0.08, FY - 0.03, -1.5, FE, BODY, 0.03);
  rb(G, -W, W, FY - 0.03, FY, -1.5, FE, mat(0xb8d8f0, { r: 0.35, m: 0.2 }), 0.004);
  for (const s of [-1, 1]) {
    const X = (a, b) => (s > 0 ? [a, b] : [-b, -a]);
    // 壁：押し台が左右にゆれて入りこむ横の口（押し台の高さ・押し台が動く所だけ）をあけ、外を板でふさぐ
    rb(G, ...X(W, W + 0.1), FY + PH + 0.006, FY + 0.5, -1.5, FE, BODY2, 0.02);
    rb(G, ...X(W, W + 0.1), FY - 0.03, FY + PH + 0.006, PZ1 + 0.004, FE, BODY2, 0.01);
    rb(G, ...X(W, W + 0.2), FY + PH + 0.006, FY + PH + 0.03, -1.5, PZ1 + 0.004, BODY2, 0.006);
    rb(G, ...X(1.05, 1.1), 0.08, FY + PH + 0.03, -1.5, PZ1 + 0.004, BODY2, 0.01);
    const gl = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.6, 1.55), mat(0xd8f0ff, { r: 0.05, op: 0.14 })); gl.position.set(s * (W + 0.05), FY + 0.8, -0.22); G.add(gl);
    rb(G, s * (W + 0.05) - 0.04, s * (W + 0.05) + 0.04, FY + 0.5, FY + 1.1, FE - 0.06, FE + 0.02, CHROME, 0.015);
    rb(G, s > 0 ? W : -W - 0.1, s > 0 ? W + 0.1 : -W, FY + 0.5, FY + 0.515, -1.0, FE - 0.07, mat(0x36e2ff, { e: 1.0, r: 0.3 }), 0.006); // 壁の上の光る縁
  }
  // 2 段目の左右の壁の口：銀のわくの中の暗い口から、メダルがポンと横へ飛び出す
  const SY = FY + PH + 0.17, SZ = -0.74, SIDE = [];
  for (const s of [-1, 1]) {
    const X = (a, b) => (s > 0 ? [a, b] : [-b, -a]);
    rb(G, ...X(W - 0.035, W), SY - 0.05, SY - 0.03, SZ - 0.1, SZ + 0.1, CHROME, 0.006); rb(G, ...X(W - 0.035, W), SY + 0.03, SY + 0.05, SZ - 0.1, SZ + 0.1, CHROME, 0.006);
    rb(G, ...X(W - 0.035, W), SY - 0.03, SY + 0.03, SZ - 0.1, SZ - 0.08, CHROME, 0.004); rb(G, ...X(W - 0.035, W), SY - 0.03, SY + 0.03, SZ + 0.08, SZ + 0.1, CHROME, 0.004);
    rb(G, ...X(W - 0.004, W), SY - 0.03, SY + 0.03, SZ - 0.08, SZ + 0.08, DK, 0.002); // 口の奥（暗い）
    const lamp = new THREE.Mesh(new THREE.BoxGeometry(0.006, 0.012, 0.16), mat(0xffe45a, { e: 0.3 })); lamp.material = lamp.material.clone(); lamp.position.set(s * (W - 0.038), SY + 0.06, SZ); G.add(lamp);
    SIDE.push({ s, lamp, fl: 0 });
  }
  // 払い出し口：前のふちから下へななめの板と、手前の受け皿
  //   受け皿：底・前と左右の低い壁・金のふち（上はあけておく。落ちてくるメダルが通る）
  { rb(G, -0.77, 0.77, 0.3, 0.36, FE, 1.02, CHROME, 0.02);
    rb(G, -0.77, 0.77, 0.36, 0.5, 0.98, 1.02, CHROME, 0.015); for (const s of [-1, 1]) rb(G, s * 0.77 - 0.02, s * 0.77 + 0.02, 0.36, 0.5, FE, 1.02, CHROME, 0.01);
    rb(G, -0.8, 0.8, 0.5, 0.54, 0.97, 1.04, mat(0xffd23a, { r: 0.4 }), 0.015); for (const s of [-1, 1]) rb(G, s * 0.77 - 0.03, s * 0.77 + 0.03, 0.5, 0.54, FE, 1.04, mat(0xffd23a, { r: 0.4 }), 0.01);
    label(G, 'はらいだし', 0.9, 0.12, 0, 0.43, 1.025, '#1f4fa8', 0.1);
    // 落ちる道（筒）：床の前のふちから受け皿の上まで。左右の板・奥の暗い板・前はうすいスモークの板（中を落ちるメダルが見える）と銀のわく
    const CH = { z1: FE + 0.14, y0: 0.56, top: FY + 0.03 };
    for (const s of [-1, 1]) rb(G, s > 0 ? W : -W - 0.04, s > 0 ? W + 0.04 : -W, CH.y0, CH.top, FE, CH.z1 + 0.02, BODY2, 0.01);
    rb(G, -W, W, CH.y0, FY - 0.004, FE, FE + 0.002, DK, 0.001);
    rb(G, -W, W, CH.y0 + 0.02, CH.top - 0.02, CH.z1, CH.z1 + 0.012, mat(0x9ad8ff, { r: 0.08, m: 0.1, op: 0.3 }), 0.004);
    rb(G, -W - 0.04, W + 0.04, CH.top - 0.02, CH.top + 0.01, CH.z1 - 0.002, CH.z1 + 0.024, CHROME, 0.008);
    rb(G, -W - 0.04, W + 0.04, CH.y0 - 0.002, CH.y0 + 0.02, CH.z1 - 0.002, CH.z1 + 0.024, CHROME, 0.008); }
  // うしろの柱と看板・電球。抽選は 2 通り：スロット風（壁にはめこんだ画面）・横のルーレット（?jp=roulette：柱をくりぬいた所に寝かせた円盤。前へは出っ張らない）
  const JPM = typeof location !== 'undefined' && new URLSearchParams(location.search).get('jp') === 'slot' ? 'slot' : 'roulette'; // ふだんは横ルーレット（?jp=slot の時だけスロット。本番では出さない）
  const BAY = { x: 0.47, y0: 1.5, y1: 1.93 };
  // 12/10 本人「UP のマスで、はずれの少ない上のステージへ」（テスト）。st 2＝上のステージ（JP 2・+10 6・はずれ 4）
  const WK = (i, st = 1) => (st === 2 ? (i % 6 === 0 ? 'jp' : i % 2 ? 'small' : 'miss') : i === 0 ? 'jp' : i % 3 === 0 ? 'small' : i === 7 ? 'up' : 'miss'); // ポケットの種類（12 こ：JP 1・小当たり 3・はずれ 8）
  const lampMat = (c) => new THREE.MeshBasicMaterial({ color: c, toneMapped: false });
  const chase = []; // 流れるライト（{ m, i, n }）
  rb(G, -1.05, 1.05, FY + PH + 0.004, 2.45, -1.5, -0.95, BODY, 0.04); // うしろの柱（下は押し台がもぐる口）
  rb(G, -0.95, 0.95, 2.0, 2.4, -0.95, -0.9, mat(0xc0186a, { r: 0.6 }), 0.02);
  label(G, 'メダルゲーム', 1.6, 0.32, 0, 2.2, -0.895, '#ffe45a', 0.9);
  bulbs(G, 15, -0.98, 0.98, 2.45 + 0.034, -1.05, [0xffe45a, 0xff8ad0, 0x7ae8ff]);
  // 抽選の画面（スロット）：壁の穴の奥にはめこみ（厚みのある金のふち・ガラスの光り・まわりに流れるライト）。ルーレットの時は壁の上の細い字幕
  const SLOT = true, OP = { x: 0.62, y0: 1.22, y1: 1.69 }; // 上の投入口の箱にかからない高さ
  const LCV = document.createElement('canvas'); LCV.width = 1024; LCV.height = SLOT ? 384 : 112;
  const LTX = new THREE.CanvasTexture(LCV); LTX.colorSpace = THREE.SRGBColorSpace; LTX.anisotropy = 4; LTX.generateMipmaps = false; LTX.minFilter = THREE.LinearFilter; // 字がにじまない
  if (SLOT) {
    const scr = new THREE.Mesh(new THREE.PlaneGeometry(1.2, 0.45), new THREE.MeshBasicMaterial({ map: LTX, toneMapped: false })); scr.position.set(0, 1.455, WB - 0.04); G.add(scr);
    const BZ = mat(0xffc83a, { r: 0.25, m: 0.7 });
    rb(G, -OP.x, OP.x, OP.y1 - 0.01, OP.y1, WB - 0.042, WB, BZ, 0.003); rb(G, -OP.x, OP.x, OP.y0, OP.y0 + 0.01, WB - 0.042, WB, BZ, 0.003);
    for (const s of [-1, 1]) rb(G, s > 0 ? OP.x - 0.02 : -OP.x, s > 0 ? OP.x : -OP.x + 0.02, OP.y0, OP.y1, WB - 0.042, WB, BZ, 0.003);
    // ガラス：ななめの光の筋
    { const gc = document.createElement('canvas'); gc.width = 256; gc.height = 96; const g = gc.getContext('2d'); const gr = g.createLinearGradient(0, 0, 256, 96); gr.addColorStop(0, 'rgba(255,255,255,0)'); gr.addColorStop(0.32, 'rgba(255,255,255,0)'); gr.addColorStop(0.4, 'rgba(255,255,255,0.28)'); gr.addColorStop(0.47, 'rgba(255,255,255,0.05)'); gr.addColorStop(0.55, 'rgba(255,255,255,0.16)'); gr.addColorStop(0.6, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(0, 0, 256, 96);
      const gl = new THREE.Mesh(new THREE.PlaneGeometry(1.16, 0.43), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(gc), transparent: true, depthWrite: false, toneMapped: false })); gl.position.set(0, 1.455, WB - 0.006); G.add(gl); }
    // 壁の面のピンクの帯と、流れるライト（面にはめこみ・平ら）
    { const sh2 = new THREE.Shape(); sh2.moveTo(-0.69, 1.155); sh2.lineTo(0.69, 1.155); sh2.lineTo(0.69, 1.755); sh2.lineTo(-0.69, 1.755); sh2.closePath();
      const hole = new THREE.Path(); hole.moveTo(-OP.x, OP.y0); hole.lineTo(-OP.x, OP.y1); hole.lineTo(OP.x, OP.y1); hole.lineTo(OP.x, OP.y0); hole.closePath(); sh2.holes.push(hole);
      const band = new THREE.Mesh(new THREE.ShapeGeometry(sh2), mat(0xff5fb0, { r: 0.35, e: 0.15 })); band.position.z = WB + 0.001; G.add(band);
      const pts = []; const X = 0.655, Y0 = 1.1875, Y1 = 1.7225; const per = 2 * (2 * X + (Y1 - Y0)); const n = 44;
      for (let i = 0; i < n; i++) { let d = i / n * per; let x, y; if (d < 2 * X) { x = -X + d; y = Y1; } else if ((d -= 2 * X) < Y1 - Y0) { x = X; y = Y1 - d; } else if ((d -= Y1 - Y0) < 2 * X) { x = X - d; y = Y0; } else { d -= 2 * X; x = -X; y = Y0 + d; } pts.push([x, y]); }
      pts.forEach(([x, y], i) => { const l = new THREE.Mesh(new THREE.CircleGeometry(0.0115, 16), lampMat(0xffe45a)); l.position.set(x, y, WB + 0.002); G.add(l); chase.push({ m: l, i, n }); }); }
  }
  // 投入口（上で左右に動く。下に細い口）。うしろの壁の前に下げる
  const slot = new THREE.Group(); G.add(slot);
  rbox(slot, 0.2, 0.12, 0.13, 0, 1.86, -0.79, mat(0xffd23a, { r: 0.35 }), 0.03);
  rbox(slot, 0.13, 0.02, 0.03, 0, 1.79, -0.8, DK, 0.005);
  rb(G, -W, W, 1.93, 1.97, -0.95, -0.72, CHROME, 0.01);
  // ボールの箱（うしろの柱の上）と、場の上まで出る透明な管
  const BALLR = 0.045, LIFT = { x: 0.755, z: -0.64, r: 0.078, y0: 1.4, y1: 1.86 }, LIFTC = { c: null };
  const PIPE = new THREE.CatmullRomCurve3([new THREE.Vector3(0, 2.62, -1.13), new THREE.Vector3(0.16, 2.63, -0.96), new THREE.Vector3(0.3, 2.61, -0.85), new THREE.Vector3(0.36, 2.56, -0.8)]); // ボールは台のいちばん奥から出る（まん中のタワーの穴のふたの上には落とさない）。管は看板（y 2.0〜2.4）より上で終わり、字に重ねない（12/8）
  {
    rb(G, -0.2, 0.2, 2.45, 2.76, -1.45, -1.12, mat(0xffe07a, { r: 0.4 }), 0.04);
    label(G, 'ボール', 0.26, 0.08, 0, 2.712, -1.118, '#e0287f', 0.2);
    const pp = new THREE.Mesh(new THREE.TubeGeometry(PIPE, 40, BALLR + 0.012, 20, false), mat(0xe8f8ff, { r: 0.05, op: 0.22 })); pp.material = pp.material.clone(); pp.material.side = THREE.DoubleSide; pp.material.depthWrite = false; G.add(pp);
    // 12/10 本人「ボールのリフト：らせんで上に運ばれてから落ちてくる」（テスト）。右の壁ぎわ（画面の横）のらせんの透明な管を、ボールが回りながら上がり、看板のうしろの箱へ。下の受け皿は場のメダルより上（メダルとはさわらない）
    { const lp = []; for (let i = 0; i <= 60; i++) { const u = i / 60, a = u * Math.PI * 2 * 2.5; lp.push(new THREE.Vector3(LIFT.x + Math.cos(a) * LIFT.r, LIFT.y0 + (LIFT.y1 - LIFT.y0) * u, LIFT.z + Math.sin(a) * LIFT.r)); }
      lp.push(new THREE.Vector3(LIFT.x, 1.95, LIFT.z - 0.02)); const tubeC = new THREE.CatmullRomCurve3(lp.slice()); // 見える管は、上のたなの下まで
      lp.push(new THREE.Vector3(LIFT.x - 0.05, 2.1, -0.9), new THREE.Vector3(0.21, 2.62, -1.25)); // 上はたなと看板のうしろを通って箱へ（見えない）
      LIFTC.c = new THREE.CatmullRomCurve3(lp);
      // 12/11 粗：管が細くて分かりにくい → 太く、水色のふちの線（光る 2 本のレール）でらせんが見えるように。管そのものはうすいまま（中のボールが見える）
      for (const dy of [-1, 1]) { const rp = lp.slice(0, 61).map((p) => { const q = p.clone(), dx = q.x - LIFT.x, dz = q.z - LIFT.z, l = Math.hypot(dx, dz) || 1; q.x += (dx / l) * 0.028; q.z += (dz / l) * 0.028; q.y += dy * 0.04; return q; });
        G.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(rp), 160, 0.007, 6, false), mat(0x5fe0ff, { r: 0.3, e: 0.9 }))); }
      const lt = new THREE.Mesh(new THREE.TubeGeometry(tubeC, 160, BALLR + 0.016, 16, false), mat(0xd8f6ff, { r: 0.05, op: 0.28 })); lt.material = lt.material.clone(); lt.material.side = THREE.DoubleSide; lt.material.depthWrite = false; G.add(lt);
      cyl(G, 0.008, 0.008, LIFT.y1 - LIFT.y0 + 0.08, LIFT.x, (LIFT.y0 + LIFT.y1) / 2, LIFT.z, CHROME, 10); // まん中の銀の軸
      const base = cyl(G, LIFT.r + 0.06, LIFT.r + 0.03, 0.06, LIFT.x, LIFT.y0 - 0.06, LIFT.z, mat(0xffe07a, { r: 0.4 }), 24); base.castShadow = false;
      rb(G, LIFT.x + LIFT.r + 0.02, 0.9, LIFT.y0 - 0.08, LIFT.y0 - 0.04, LIFT.z - 0.03, LIFT.z + 0.03, CHROME, 0.008); } // 受け皿を壁にとめる金具
    const mouth = sh(new THREE.Mesh(new THREE.TorusGeometry(BALLR + 0.014, 0.007, 8, 24), CHROME)); mouth.rotation.x = Math.PI / 2; mouth.position.copy(PIPE.getPoint(1)); mouth.castShadow = false; G.add(mouth); // 影も看板に落とさない // 銀の輪は管の出口（前は管から離れて看板の字の前に浮いていた）
  }
  // 2 段目の押し台（赤い箱・上は銀の板。前後に動き、左右にもゆれる。うしろは壁の下へ、左右は壁の横の口へもぐる）とうしろの壁
  const PW = W + 0.08, SWAY = 0.06, MH = { z: -0.36, r: 0.22 }; // MH：押し台のまん中の大きい穴（ふたつきの払い出し口）
  const pusher = new THREE.Group(); G.add(pusher);
  { const slab = (y0, y1, m) => { const sp = new THREE.Shape(); sp.moveTo(-PW, 0); sp.lineTo(PW, 0); sp.lineTo(PW, 0.9); sp.lineTo(-PW, 0.9); sp.closePath(); const h = new THREE.Path(); h.absarc(0, -MH.z, MH.r, 0, Math.PI * 2, true); sp.holes.push(h);
      const o = sh(new THREE.Mesh(new THREE.ExtrudeGeometry(sp, { depth: y1 - y0, bevelEnabled: false, curveSegments: 64 }), m)); o.rotation.x = -Math.PI / 2; o.position.y = y0; pusher.add(o); };
    slab(FY, FY + PH - 0.012, mat(0xe2364a, { r: 0.4 })); slab(FY + PH - 0.012, FY + PH, CHROME); }
  rb(pusher, -PW, PW, FY + 0.02, FY + 0.05, -0.006, 0.004, mat(0xffe45a, { e: 0.6 }), 0.004);
  for (let i = -3; i <= 3; i++) rb(pusher, i * 0.24 - 0.05, i * 0.24 + 0.05, FY + 0.065, FY + 0.095, -0.004, 0.003, mat(i % 2 ? 0x7ae8ff : 0xff8ad0, { e: 0.8 }), 0.003); // 前の面のランプ
  // まん中の大きい穴：ふだんは 2 枚のふたが床と同じ高さで閉じる。メダルを出す時だけ、少し沈んで左右の床の下へすべって開く
  const lid = [];
  { const rg = new THREE.Mesh(new THREE.RingGeometry(MH.r, MH.r + 0.014, 64), mat(0xffd23a, { e: 0.5, r: 0.3 })); rg.rotation.x = -Math.PI / 2; rg.position.set(0, FY + PH + 0.0012, MH.z); pusher.add(rg);
    const wl = new THREE.Mesh(new THREE.CylinderGeometry(MH.r - 0.0008, MH.r - 0.0008, PH - 0.004, 64, 1, true), mat(0x2a1a20, { r: 0.9 })); wl.material = wl.material.clone(); wl.material.side = THREE.BackSide; wl.position.set(0, FY + 0.002 + (PH - 0.004) / 2, MH.z); pusher.add(wl);
    const bt = new THREE.Mesh(new THREE.CircleGeometry(MH.r, 48), mat(0x1a1018, { r: 0.9 })); bt.rotation.x = -Math.PI / 2; bt.position.set(0, FY + 0.003, MH.z); pusher.add(bt);
    const LM = mat(0xeef1f6, { r: 0.22, m: 0.65 }), LS = mat(0xff8ad0, { r: 0.35, e: 0.25 }), LY = mat(0xffd23a, { r: 0.3, e: 0.3 });
    for (const s of [1, -1]) { const g = new THREE.Group(); g.position.set(0, 0, MH.z); pusher.add(g);
      const d = sh(new THREE.Mesh(new THREE.CylinderGeometry(MH.r - 0.0004, MH.r - 0.0004, 0.01, 64, 1, false, s > 0 ? 0 : Math.PI, Math.PI), LM)); d.position.y = FY + PH - 0.005; g.add(d);
      const cap = new THREE.Mesh(new THREE.BoxGeometry(0.002, 0.01, (MH.r - 0.0004) * 2), LM); cap.position.set(s * 0.001, FY + PH - 0.005, 0); g.add(cap);
      const st = new THREE.Mesh(new THREE.PlaneGeometry(0.026, (MH.r - 0.012) * 2), LS); st.rotation.x = -Math.PI / 2; st.position.set(s * 0.015, FY + PH + 0.0006, 0); g.add(st);
      const ar = new THREE.Mesh(new THREE.CircleGeometry(0.03, 3), LY); ar.rotation.x = -Math.PI / 2; ar.rotation.z = s > 0 ? 0 : Math.PI; ar.position.set(s * 0.1, FY + PH + 0.0006, 0); g.add(ar); // 開く向きの矢じるし
      lid.push({ g, s }); } }
  function lidPose() { const u = S.lid, dr = Math.min(1, u / 0.25) * 0.016, sl = Math.max(0, (u - 0.25) / 0.75) * (MH.r + 0.014); for (const l of lid) { l.g.position.y = -dr; l.g.position.x = l.s * sl; } }
  // 入賞口（押し台のいちばん手前のふちのまん中。いつも見える。ここに落ちたメダルで抽選）
  // 入賞口と当たりのメダルの出口：押し台の前のまん中から手前へ出っ張った台（上は押し台と同じ高さ・下は床のメダルやボールが通れる高さ）。
  //   上の四角い口にメダルが入ると抽選。当たりのメダルはこの口から飛び出して、出っ張りから前の床へ落ちる
  const PRX = 0.16, PRZ = 0.16, PRB = FY + 0.095, CK = { z: 0.08, hx: 0.09, hz: 0.062 };
  { rb(pusher, -PRX, PRX, PRB, FY + PH - 0.012, -0.002, PRZ, mat(0xe2364a, { r: 0.4 }), 0.012); rb(pusher, -PRX, PRX, FY + PH - 0.012, FY + PH, -0.002, PRZ, CHROME, 0.006);
    rb(pusher, -PRX + 0.01, PRX - 0.01, PRB + 0.008, PRB + 0.02, PRZ - 0.002, PRZ + 0.003, mat(0xffe45a, { e: 0.6 }), 0.003); }
  { const ck = new THREE.Mesh(new THREE.PlaneGeometry(CK.hx * 2, CK.hz * 2), mat(0x3a1030, { r: 0.8 })); ck.rotation.x = -Math.PI / 2; ck.position.set(0, FY + PH + 0.0012, CK.z); pusher.add(ck);
    const fr = mat(0xff5fb0, { e: 0.35, r: 0.35 }), b = 0.012, y = FY + PH + 0.0014;
    for (const [w, d, x, z] of [[CK.hx * 2 + b * 2, b, 0, CK.z - CK.hz - b / 2], [CK.hx * 2 + b * 2, b, 0, CK.z + CK.hz + b / 2], [b, CK.hz * 2, -CK.hx - b / 2, CK.z], [b, CK.hz * 2, CK.hx + b / 2, CK.z]]) { const p = new THREE.Mesh(new THREE.PlaneGeometry(w, d), fr); p.rotation.x = -Math.PI / 2; p.position.set(x, y, z); pusher.add(p); }
    pusher.userData.ckLamp = []; for (const s of [-1, 1]) { const l = new THREE.Mesh(new THREE.CircleGeometry(0.018, 20), mat(0xffe45a, { e: 1.0 })); l.material = l.material.clone(); l.rotation.x = -Math.PI / 2; l.position.set(s * (CK.hx + 0.045), y, CK.z); pusher.add(l); pusher.userData.ckLamp.push(l); } }
  // うしろの壁（上の段はなくし、平らな壁だけ。スロットは画面の穴・ルーレットはくぼみの所をあける）
  if (SLOT) { rb(G, -W, W, FY + PH + 0.004, OP.y0, -0.95, WB, BODY2, 0.01); rb(G, -W, W, OP.y1, 1.93, -0.95, WB, BODY2, 0.01); for (const s of [-1, 1]) rb(G, s > 0 ? OP.x : -W, s > 0 ? W : -OP.x, OP.y0 - 0.01, OP.y1 + 0.01, -0.95, WB, BODY2, 0.01); }
  else { rb(G, -BAY.x, BAY.x, FY + PH + 0.004, BAY.y0 - 0.012, -0.95, WB, BODY2, 0.01); for (const s of [-1, 1]) rb(G, s > 0 ? BAY.x : -W, s > 0 ? W : -BAY.x, FY + PH + 0.004, 1.93, -0.95, WB, BODY2, 0.01); }
  // メダル（ふちが立った金色の円盤。InstancedMesh）
  const prof = [[0, -MED.h / 2], [MED.r * 0.98, -MED.h / 2], [MED.r, -MED.h * 0.3], [MED.r, MED.h * 0.3], [MED.r * 0.98, MED.h / 2], [MED.r * 0.82, MED.h / 2], [MED.r * 0.78, MED.h * 0.3], [0, MED.h * 0.3]].map(([x, y]) => new THREE.Vector2(x, y));
  const MAX = 420, inst = new THREE.InstancedMesh(new THREE.LatheGeometry(prof, 20), mat(0xf0b830, { r: 0.28, m: 0.65 }), MAX);
  inst.castShadow = true; inst.receiveShadow = true; inst.frustumCulled = false; G.add(inst);
  const ms = [], R2 = MED.r * 2;
  const P = { z: PZ0, x: 0, t: 0, v: 0, ph: 0, sw: 0 };
  const pz = () => P.z; // 押し台の前の面
  const onPu = (x, z, y) => z < P.z || (y >= PRB - 0.004 && Math.abs(x - P.x) < PRX + MED.r * 0.3 && z < P.z + PRZ); // 押し台（と前の出っ張り）の上か
  const baseAt = (x, z, y) => (onPu(x, z, y) && z > -0.95 ? FY + PH : FY);
  function add(x, y, z, st = 'on') { if (ms.length >= MAX) return null; const m = { x, y, z, vx: 0, vy: 0, vz: 0, st, yaw: Math.random() * 6.28, t: 0, ax: 0, az: 0, wx: 0, wz: 0, md: 'rest', sl: 0, sp: null, gx: 0, gz: 0 }; ms.push(m); return m; } // gx・gz：塔のメダルが欠けた同じコマで 3) の傾きに使っても NaN にならないように（12/12）
  // はじめのメダル：床と押し台の上に 1 段ならべ、ところどころ 2 段目
  { const SP = R2 + 0.006, RZ = SP * 0.866; // 少しすき間をあけた六角のならび（ところどころ抜く）
    const row = (z, y, odd, skip, sp = SP) => { for (let x = -W + MED.r + 0.004 + (odd ? sp / 2 : 0); x <= W - MED.r - 0.004; x += sp) if (Math.random() > skip) add(x + (Math.random() - 0.5) * 0.004, y, z); };
    for (let z = WB + MED.r + 0.008, i = 0; z <= PZ0 - MED.r - 0.01; z += RZ, i++) row(z, FY + PH, i % 2, 0.2);
    for (let z = PZ1 + MED.r - 0.035, i = 0; z <= FE - MED.r * 0.25; z += (R2 + 0.0005) * 0.866, i++) row(z, FY, i % 2, 0.04, R2 + 0.0005); } // 床はすき間なく、押し台がいちばん前に来た時より少しうしろから（押すと前まで伝わる）
  for (let k = 0; k < 18; k++) { const b = ms[Math.floor(Math.random() * ms.length)]; const a = Math.random() * 6.28, d = MED.r * 0.7; const x = b.x + Math.cos(a) * d, z = b.z + Math.sin(a) * d; if (Math.abs(x) < W - MED.r && z < FE - 0.1 && z > WB + MED.r) add(x, b.y + MED.h, z); }
  // ---------- メダルの物理 ----------
  //   1 枚ずつ平たい円柱の剛体として動かす（動かしてから重なり・支えを直し、動いた分をそのまま速さにする）。
  //   ・押し台の上のメダルは、まさつで押し台に運ばれる。前の面に押されたメダルは前のメダルを押し、まさつで止まる
  //   ・ほかのメダルのふちにかかると、そのふちと床の間で傾いてもたれる。深く重なると上に乗る
  //   ・重心がふちの外へ出ると、ふちを軸に回って倒れ、回りながら落ちる。落ちて当たるとふちから着いて、平らにねる
  //   ・止まったメダルは休ませて計算しない（押されたり、下が動いたりしたら起きる）
  const MU = 0.35, SLEEP = 20, CELL = R2, HALF = MED.h / 2;
  const grid = new Map(), _nb = [];
  const gx = (x) => Math.floor((x + 1.2) / CELL), gz = (z) => Math.floor((z + 1.6) / CELL);
  function gridBuild() { grid.clear(); for (const m of ms) if (m.st === 'on') { const k = (gx(m.x) << 6) | gz(m.z); let a = grid.get(k); if (!a) grid.set(k, (a = [])); a.push(m); } }
  function nbList(x, z) { _nb.length = 0; const ix = gx(x), iz = gz(z); for (let a = ix - 1; a <= ix + 1; a++) for (let b = iz - 1; b <= iz + 1; b++) { const c = grid.get((a << 6) | b); if (c) for (const o of c) _nb.push(o); } return _nb; }
  // その点の床の高さ（押し台の上・下の床・前のふちの外は無し）
  const floorAt = (x, z, y) => (y >= FY + PH - 0.02 && z > -0.95 && onPu(x, z, y) ? FY + PH : z > FE ? -9 : FY);
  const tiltA = (m) => Math.hypot(m.ax, m.az);
  const topAt = (o, x, z) => { const t = tiltA(o); return o.y + MED.h + (t > 1e-4 ? (((x - o.x) * o.az - (z - o.z) * o.ax) / t) * Math.tan(Math.min(t, 1.2)) : 0); }; // 傾いたメダルの上の面の高さ
  // 支え：まん中の下の床・メダルと、ふちのかかる下のメダル。いちばん高くなる面にのせる（m.gy：まん中の高さ、m.gx/m.gz：傾き）
  function rest(m) {
    let hc = floorAt(m.x, m.z, m.y), bc = -9, best = null, ux = 0, uz = 0, sl = 0;
    if (T.top && m.y > T.top - 0.06 && Math.hypot(m.x - twX(), m.z - twZ()) < TW.R) hc = Math.max(hc, T.top); // 塔の中の空いた所には落ちず、塔のてっぺんに当たる
    const L = nbList(m.x, m.z);
    for (const o of L) {
      if (o === m || o.y >= m.y - 0.002) continue;
      const dx = o.x - m.x, dz = o.z - m.z, d = Math.hypot(dx, dz); if (d >= R2 - 0.001) continue;
      const top = o.y + MED.h;
      if (d < MED.r * 0.98) { if (top > hc) hc = top; continue; } // まん中が乗っている
      // ふちがかかる：o のいちばん近いふち（まん中から s のところ）と、反対のふちの下の床とで支える
      const s = d - MED.r, vx = dx / d, vz = dz / d, ho = floorAt(m.x - vx * MED.r * 0.9, m.z - vz * MED.r * 0.9, m.y);
      const c = ho + ((top - ho) * MED.r * 0.9) / (s + MED.r * 0.9);
      if (c > bc) { bc = c; best = o; ux = vx; uz = vz; sl = (top - ho) / (s + MED.r * 0.9); }
    }
    if (best) { // 反対のふちの下にもメダルがあれば、その上で支える
      const qx = m.x - ux * MED.r * 0.9, qz = m.z - uz * MED.r * 0.9; let ho = floorAt(qx, qz, m.y);
      for (const o of L) if (o !== m && o !== best && o.y < m.y - 0.002 && Math.hypot(o.x - qx, o.z - qz) < MED.r) ho = Math.max(ho, o.y + MED.h);
      const top = best.y + MED.h, s = Math.hypot(best.x - m.x, best.z - m.z) - MED.r;
      bc = ho + ((top - ho) * MED.r * 0.9) / (s + MED.r * 0.9); sl = (top - ho) / (s + MED.r * 0.9);
    }
    let c0, k = 0;
    if (best && bc > hc + 0.0008 && sl > 0 && sl < 0.9) { c0 = bc; k = sl; m.sp = best; } // もたれる（上がる向き＝もたれた相手の方）
    else { c0 = hc; ux = uz = 0; m.sp = null; }
    // 面の下に入りこむ所がないか：下のメダルの重なる所（近いふち・重なりの角・こちらのふち）と、ふちの下の床。
    //   めりこむ所があれば、そこを下の支えにして傾きを直し、それでも足りない分は持ち上げる
    const below = (px, pz) => c0 + (px * ux + pz * uz) * k; // まん中から (px, pz) の所の面の高さ
    let vh = 0, vx = 0, vz = 0;
    const chk = (px, pz, H) => { const v = H - below(px, pz); if (v > vh) { vh = v; vx = px; vz = pz; } };
    if (k > 0) for (let a = 0; a < 8; a++) { const ca = Math.cos(a * Math.PI / 4) * MED.r, sa = Math.sin(a * Math.PI / 4) * MED.r; chk(ca, sa, floorAt(m.x + ca, m.z + sa, m.y)); } // 傾いている時だけ、下がった側が床にめりこまないか
    for (const o of L) {
      if (o === m || o.y >= m.y - 0.002) continue;
      const dx = o.x - m.x, dz = o.z - m.z, d = Math.hypot(dx, dz); if (d >= R2 - 0.001 || d < 1e-6) continue;
      const wx = dx / d, wz = dz / d, hw = Math.sqrt(Math.max(0, MED.r * MED.r - d * d / 4)), T2 = (px, pz) => chk(px, pz, topAt(o, m.x + px, m.z + pz));
      T2(wx * Math.max(0, d - MED.r), wz * Math.max(0, d - MED.r)); T2(wx * MED.r, wz * MED.r); T2(wx * d / 2 - wz * hw, wz * d / 2 + wx * hw); T2(wx * d / 2 + wz * hw, wz * d / 2 - wx * hw);
    }
    if (vh > 0.0003 && m.sp) { // もたれた相手と、めりこむ所の間で支える
      const pr = vx * ux + vz * uz, s = Math.hypot(m.sp.x - m.x, m.sp.z - m.z) - MED.r, H = m.sp.y + MED.h, Hv = below(vx, vz) + vh;
      if (pr < s - 0.01) { const k2 = (H - Hv) / (s - pr); if (k2 >= 0 && k2 < 0.9) { k = k2; c0 = H - k2 * s; } }
      vh = 0; chk(0, 0, -9); if (k > 0) for (let a = 0; a < 8; a++) { const ca = Math.cos(a * Math.PI / 4) * MED.r, sa = Math.sin(a * Math.PI / 4) * MED.r; chk(ca, sa, floorAt(m.x + ca, m.z + sa, m.y)); } // 傾いている時だけ、下がった側が床にめりこまないか
      for (const o of L) { if (o === m || o.y >= m.y - 0.002) continue; const dx = o.x - m.x, dz = o.z - m.z, d = Math.hypot(dx, dz); if (d >= R2 - 0.001 || d < 1e-6) continue; const wx = dx / d, wz = dz / d, hw = Math.sqrt(Math.max(0, MED.r * MED.r - d * d / 4)), T2 = (px, pz) => chk(px, pz, topAt(o, m.x + px, m.z + pz)); T2(wx * Math.max(0, d - MED.r), wz * Math.max(0, d - MED.r)); T2(wx * MED.r, wz * MED.r); T2(wx * d / 2 - wz * hw, wz * d / 2 + wx * hw); T2(wx * d / 2 + wz * hw, wz * d / 2 - wx * hw); }
    }
    if (vh > 0 && hc > FY - 0.5) c0 += vh; // まん中の下に床がない（ふちの外）時は持ち上げない：倒れるか落ちる
    const th = Math.atan(k); m.gy = c0; m.gx = -uz * th; m.gz = ux * th;
    return hc;
  }
  // 重心がふちの外：ふちを軸に倒れはじめる（押し台の前のふち・出っ張りのふち・床の前のふち）
  function tipStart(m) {
    if (m.tw || m.y < FY - 0.01) return false;
    const lv = m.y; let sx = 0, sz = 0, n = 0;
    for (let k = 0; k < 8; k++) { const a = (k / 8) * Math.PI * 2, px = m.x + Math.cos(a) * MED.r * 0.95, pz = m.z + Math.sin(a) * MED.r * 0.95; if (floorAt(px, pz, lv) >= lv - 0.004) { sx += Math.cos(a); sz += Math.sin(a); n++; } }
    if (!n) return false;
    const l = Math.hypot(sx, sz) || 1, nx = -sx / l, nz = -sz / l; // 倒れる向き
    let e = 0; for (; e < MED.r; e += 0.003) if (floorAt(m.x - nx * e, m.z - nz * e, lv) >= lv - 0.004) break; // まん中からふちまで
    const pu = lv > FY + PH - 0.02;
    m.md = 'tip'; m.ex = m.x; m.ez = m.z; m.tp = { px: m.x - nx * e, pz: m.z - nz * e, py: lv, nx, nz, e, th: 0, w: Math.max(0, m.vx * nx + m.vz * nz) * 2, sv: Math.max(0, m.vx * nx + m.vz * nz), pu };
    return true;
  }
  function tipStep(m, dt, dx, dz) {
    const t = m.tp; if (t.pu) { t.px += dx; t.pz += dz; }
    const c = Math.cos(t.th), sn = Math.sin(t.th);
    t.w += (9.8 * (t.e * c - HALF * sn)) / (MED.r * MED.r / 4 + t.e * t.e + MED.h * MED.h / 3) * dt; t.th += t.w * dt;
    const sa = 9.8 * (sn - MU * c); if (sa > 0) t.sv += sa * dt; t.e += t.sv * dt; // 傾くほど、ふちの上をすべり出す
    const C = Math.cos(t.th), S2 = Math.sin(t.th), off = t.e * C + HALF * S2;
    m.x = t.px + t.nx * off; m.z = t.pz + t.nz * off; m.y = t.py - t.e * S2 + HALF * C - HALF;
    m.ax = t.nz * t.th; m.az = -t.nx * t.th;
    // うしろのふちは持ち上がる：そこに乗っているメダルもいっしょに持ち上げる（めりこまない）
    { const bb = Math.max(0, MED.r - t.e), tx = -t.nz, tz = t.nx;
      for (const [q, l] of [[bb, 0], [bb * 0.5, 0.75], [bb * 0.5, -0.75]]) { const ql = q * C, bx = t.px - t.nx * ql + tx * l * MED.r, bz = t.pz - t.nz * ql + tz * l * MED.r, top = t.py + q * S2 + MED.h * C;
        if (q * S2 > 0.0005) for (const o of nbList(bx, bz)) if (o !== m && o.st === 'on' && o.y > t.py - 0.002 && o.y < top && Math.hypot(o.x - bx, o.z - bz) < MED.r) { o.y = top; wake(o); } } }
    if (t.th > 1.15 || t.e > MED.r * 1.02 || t.th < -0.05) { m.md = 'fly'; m.wx = t.nz * t.w; m.wz = -t.nx * t.w; m.tp = null; } // はなれて、回りながら落ちる
    m.ex = m.x; m.ez = m.z;
  }
  function wake(m) { if (m.sl >= SLEEP) { m.x0 = m.x; m.y0 = m.y; m.z0 = m.z; } m.sl = 0; }
  const extZ = (m) => MED.r * Math.abs(Math.cos(Math.min(tiltA(m), Math.PI / 2))) + HALF * Math.abs(Math.sin(Math.min(tiltA(m), Math.PI / 2))); // 傾いたメダルの横のはば（半分）
  function physics(dt) {
    const pz0 = P.z, px0 = P.x; P.t += dt;
    // タワーの間は、押し台をいちばん前（ph = π）で止める
    const hold = T.st === 'wait' || T.st === 'grow' || T.st === 'stand', r = ((P.ph % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
    if (!hold) { P.ph += dt * 1.6; P.sw += dt * 0.75; } else if (Math.abs(r - Math.PI) > 1e-9) { const nr = r + dt * 1.6; P.ph += r < Math.PI && nr >= Math.PI ? Math.PI - r : dt * 1.6; }
    P.z = PZ0 + (PZ1 - PZ0) * (0.5 - 0.5 * Math.cos(P.ph)); P.x = SWAY * Math.sin(P.sw); const dz = P.z - pz0, dx = P.x - px0, pvx = dx / dt, pvz = dz / dt;
    pusher.position.set(P.x, 0, P.z);
    // 1) 動かす（落ちているメダルは、通り道にあるメダルの上の面で止める：1 コマで層を突き抜けて、横へはじかれないように）
    gridBuild();
    for (const m of ms) {
      if (m.st !== 'on') continue;
      m.qx = m.qz = 0;
      if (m.ax === undefined) { m.ax = m.az = m.wx = m.wz = 0; m.md = 'rest'; m.sl = 0; }
      // 12/12 DM「タワーができたらメダルゲームが消える」：塔のメダルは x0 が無いまま、同じコマの中で壁にこすられ（tw = false）3) で速さ＝NaN になり、場から消えていた。塔のメダルにも先に入れる
      if (m.tw) { // 立っている塔は、まるごと押し台に乗って動く（塔のメダルは平らなまま）
        m.x0 = m.x; m.y0 = m.y; m.z0 = m.z;
        if (m.y >= FY + PH - 0.001 && onPu(m.x, m.z, m.y)) { m.z += dz; m.x += dx; }
        m.vy -= 9.8 * dt; m.y += m.vy * dt; m.x += m.vx * dt; m.z += m.vz * dt; m.vx *= 0.9; m.vz *= 0.9; m.sl = 0; continue;
      }
      if (m.sl >= SLEEP) continue;
      m.x0 = m.x; m.y0 = m.y; m.z0 = m.z;
      if (m.md === 'tip') { tipStep(m, dt, dx, dz); continue; }
      m.vy -= 9.8 * dt; m.x += m.vx * dt; m.y += m.vy * dt; m.z += m.vz * dt;
      if (m.md === 'fly') {
        m.ax += m.wx * dt; m.az += m.wz * dt;
        if (m.vy < 0) { let top = -9; for (const o of nbList(m.x, m.z)) { if (o === m || o.tw || o.st !== 'on') continue; const t = o.y + MED.h; if (t <= m.y0 + 0.002 && t > m.y && t > top && Math.hypot(o.x - m.x, o.z - m.z) < R2 * 0.9) top = t; } const fl = floorAt(m.x, m.z, m.y0); if (fl > top && m.y < fl && m.y0 >= fl - 0.002) top = fl; if (top > -9) { m.y = top; m.vy = 0; } }
      }
    }
    ballPre(dt, dz, dx);
    ms.sort((a, b) => a.y - b.y); // 下のメダルから支えを決める（高く積んでも 1 コマで支えが上まで伝わる）
    ms.forEach((m, i) => { m.i = i; });
    const twN = (m) => T.list.length && m.y >= FY + PH - 0.03 && Math.hypot(m.x - twX(), m.z - twZ()) < TRAD + MED.r + 0.003; // タワーに当たっている方も動かさない
    for (let it = 0; it < 4; it++) {
      gridBuild();
      for (const m of ms) {
        if (m.st !== 'on') continue;
        if (m.sl >= SLEEP) { if (m.y < FY + PH - 0.02 && m.z - MED.r < P.z + 0.005) wake(m); else continue; } // 休んでいても、押し台の前の面が来たら起きる
        // 壁・うしろの壁（押し台の上）・押し台の前の面
        m.x = Math.max(-W + MED.r, Math.min(W - MED.r, m.x));
        if (m.y < 1.9 && m.z < WB + MED.r) { m.qz = (m.qz || 0) + WB + MED.r - m.z; m.z = WB + MED.r; if (m.tw) { m.tw = false; m.vz += 0.25 + (m.y - FY - PH) * 1.5; } } // 塔がうしろの壁にこすられると、当たった所から前へ倒れる
        if (S.lid > 0.02 && !m.tw && m.y >= FY + PH - 0.012 && m.y < FY + PH + MED.h * 1.5) { const hx = m.x - P.x, hz = m.z - (P.z + MH.z), d = Math.hypot(hx, hz); if (d < MH.r) { const k = Math.min(MH.r - d, 0.004); m.x += (d > 1e-6 ? hx / d : 0) * k; m.z += (d > 1e-6 ? hz / d : 1) * k; } } // ふたが開くと、穴の上のメダルは外へよける
        if (m.md !== 'tip' && m.y < FY + PH - 0.02) { const ex = extZ(m); if (m.z - ex < P.z + 0.005) { m.z = P.z + 0.005 + ex; m.x += dx * 0.5; } } // 前の面に押される（ゆれにつられて横へも少し）
        tPush(m, MED.r);
        if (m.tw) { // 塔のメダル：平らなまま、下のメダルの上に積む
          let sup = floorAt(m.x, m.z, m.y);
          for (const o of nbList(m.x, m.z)) { if (o === m || o.y >= m.y - 0.002) continue; if (Math.hypot(o.x - m.x, o.z - m.z) < MED.r * 1.82) sup = Math.max(sup, o.y + MED.h); }
          if (m.y <= sup) { if (m.vy < -0.6 && it === 0) tHit(m); m.y = sup; m.vy = 0; }
          else if (m.y > sup + 0.004) { const ox = m.x - twX(), oz = m.z - twZ(), od = Math.hypot(ox, oz) || 1; m.vx += (ox / od) * 0.08; m.vz += (oz / od) * 0.08; } // 支えがなくなった塔のメダルは、外へ倒れながら落ちる
          continue;
        }
        if (m.md === 'tip') continue;
        // 筒の中（前のふちの外で下へ落ちている）：筒の前の板と奥の板の間
        if (m.z > FE - MED.r && m.y < FY - 0.004) { const ex = extZ(m); m.z = Math.max(FE + ex, Math.min(FE + 0.14 - ex - 0.002, m.z)); continue; }
        const hc = rest(m);
        // 傾いている（落ちてきて、ふちから着いた）分は、そのぶん高い
        let gx = m.gx, gz = m.gz; if (tiltA(m) > Math.PI / 2) { const a = tiltA(m), k = (a - Math.PI) / a; m.ax *= k; m.az *= k; m.fl = !m.fl; } // 裏返った：反対の向きにそろえる（円盤なので見た目は同じ）
        const dev = Math.hypot(m.ax - gx, m.az - gz), gy = m.gy + MED.r * Math.sin(Math.min(dev, Math.PI / 2));
        if (m.y <= gy) {
          if (m.md === 'fly') { if (m.vy < -0.6 && it === 0) tHit(m); m.md = 'rest'; m.wx = m.wz = 0; m.vx *= 0.25; m.vz *= 0.25; } // 着いたら、はねずにその場にとどまる
          m.y = gy; if (m.vy < 0) m.vy = 0;
        } else if (m.md === 'rest' && m.y > gy + 0.006) {
          // 支えがなくなった：まん中の下が空いていて、ふちだけ乗っている → ふちを軸に倒れる。そうでなければ落ちる
          if (hc < m.y - 0.03 && !m.sp && tipStart(m)) continue;
          m.md = 'fly';
        }
      }
      // 同じ高さで重なったメダルは横へ押し合う。深く重なって動けない時は、片方が上に乗る
      for (const a of ms) {
        if (a.st !== 'on') continue;
        const L = nbList(a.x, a.z);
        for (const b of L) {
          if (b.i <= a.i || b.st !== 'on') continue;
          const as = a.sl >= SLEEP, bs = b.sl >= SLEEP; if (as && bs) continue;
          if (a.sp === b || b.sp === a) continue; // もたれている相手とは押し合わない
          const dx2 = b.x - a.x, dzz = b.z - a.z, d = Math.hypot(dx2, dzz); if (d >= R2) continue;
          const dy = b.y - a.y; if (Math.abs(dy) >= MED.h - 0.0005) continue;
          if (as) wake(a); if (bs) wake(b);
          const fa = a.md === 'fly' && a.vy < 0 && a.y > b.y, fb = b.md === 'fly' && b.vy < 0 && b.y > a.y; // 落ちてきた方は、横へはじかず上に乗せる
          if (d < R2 * 0.9 && (it === 3 || fa || fb)) { const up = fa ? a : fb ? b : a.z < b.z ? a : b, dn = up === a ? b : a; up.y = dn.y + MED.h; up.vy = 0; continue; }
          const nx = d > 1e-6 ? dx2 / d : 1, nz = d > 1e-6 ? dzz / d : 0, push = Math.min((R2 - d) / 2, 0.006);
          if (!a.tw !== !b.tw) { const f = a.tw ? b : a; if (!f.hit && !f.ft && (f.vy < -0.4 || Math.hypot(f.vx, f.vz) > 0.25)) { f.hit = true; tChip(a.tw ? a : b, a.tw ? -nx : nx, a.tw ? -nz : nz, f); } } // 飛んできたメダルが塔の横に当たると欠ける
          // 押し台に押されている方（うしろ）は動かさず、前の方を押す
          const aw = (a.y < FY + PH - 0.02 && a.z - MED.r <= P.z + 0.006) || twN(a) ? 0 : 1, bw = (b.y < FY + PH - 0.02 && b.z - MED.r <= P.z + 0.006) || twN(b) ? 0 : 1, sw = aw + bw || 1;
          if (!aw && !bw) { a.x -= nx * push; b.x += nx * push; continue; } // どちらも押し台の前の面に押されている時は、横へだけ分かれる
          const ka = push * 2 * aw / sw, kb = push * 2 * bw / sw;
          a.x -= nx * ka; a.z -= nz * ka; b.x += nx * kb; b.z += nz * kb; a.qx -= nx * ka; a.qz -= nz * ka; b.qx += nx * kb; b.qz += nz * kb; // 押し出した分（速さには入れない）
        }
      }
      ballSolve(dz, dt); // ボールとメダル・ボールどうし
    }
    // 3) 動いた分を速さに。支えの上ではまさつで支えといっしょに動くようになる。止まったら休む
    for (const m of ms) {
      if (m.st !== 'on' || m.tw || m.sl >= SLEEP) continue;
      if (m.md === 'tip') { const t = m.tp; t.e += (m.x - m.ex) * t.nx + (m.z - m.ez) * t.nz; if (t.e < -0.002) { m.md = 'rest'; m.tp = null; } } // 押されてふちの外へ／内へ
      const qk = m.y >= FY + PH - 0.02 ? 1 : 0; // 入れたメダルが落ちる押し台の上（2 段目）だけ、押し出しを速さにしない。下の床は押されて前へ流れる
      m.vx = (m.x - m.x0 - qk * (m.qx || 0)) / dt; m.vz = (m.z - m.z0 - qk * (m.qz || 0)) / dt; m.vy = Math.min(m.vy, (m.y - m.y0) / dt);
      { const hv = Math.hypot(m.vx, m.vz); if (hv > 2.5) { m.vx *= 2.5 / hv; m.vz *= 2.5 / hv; } }
      if (m.md === 'rest') {
        m.vy = 0;
        // 支えの速さ：押し台の上なら押し台、メダルの上ならそのメダル
        let sx = 0, sz = 0; const on = m.sp || null;
        if (Math.abs(m.y - (FY + PH)) < 0.003 && onPu(m.x, m.z, m.y)) { sx = pvx; sz = pvz; }
        else if (on) { sx = on.vx * 0.5; sz = on.vz * 0.5; }
        else if (m.y > FY + 0.004) for (const o of nbList(m.x, m.z)) if (o !== m && o.st === 'on' && Math.abs(o.y + MED.h - m.y) < 0.003 && Math.hypot(o.x - m.x, o.z - m.z) < MED.r) { sx = o.vx || 0; sz = o.vz || 0; break; }
        const rx = m.vx - sx, rz = m.vz - sz, rl = Math.hypot(rx, rz), f = MU * 9.8 * dt;
        if (rl <= f) { m.vx = sx; m.vz = sz; } else { const k = Math.min(rl - f, 0.5) / rl; m.vx = sx + rx * k; m.vz = sz + rz * k; } // 寝ているメダルは支えに対して速くすべらない（はじけない）
        // 傾き：着いたあと、支えの面にそってねる
        const k = 1 - Math.exp(-dt * 16); m.ax += (m.gx - m.ax) * k; m.az += (m.gz - m.az) * k;
        const mv = Math.abs(m.x - m.x0) + Math.abs(m.z - m.z0) + Math.abs(m.y - m.y0);
        if (mv > 0.0004) for (const o of nbList(m.x, m.z)) if (o.sl >= SLEEP && o.y > m.y + 0.004) wake(o); // 下が動いたら、上のメダルも起きる
        const still = Math.hypot(m.vx, m.vz) < 0.008 && Math.hypot(m.ax - m.gx, m.az - m.gz) < 0.004 && sx === 0 && sz === 0 && !(m.y >= FY + PH - 0.02 && onPu(m.x, m.z, m.y));
        m.sl = still ? m.sl + 1 : 0;
      } else m.sl = 0;
    }
    // 前のふちから落ちたメダル → 払い出し口へ
    for (const m of ms) {
      if (m.st === 'on' && m.y < FY - 0.04 && warm) m.st = 'gone'; // ならし中に落ちた分は数えない
      else if (m.st === 'on' && m.y < FY - 0.04) { m.st = 'out'; m.t = 0; m.vz = 0.5; m.tx = Math.max(-0.66, Math.min(0.66, m.x)); }
      else if (m.st === 'out') {
        // 筒の中を落ちて受け皿へ：回りながら落ち、皿の中に入るよう横へ寄りながら、底か先に落ちたメダルの上にねる
        m.t += dt; m.x += (m.tx - m.x) * Math.min(1, dt * 12);
        if (!m.got) { m.vy -= 9.8 * dt; m.y += m.vy * dt; m.ax += (m.wx || 0) * dt; m.az += (m.wz || 0) * dt; const ex = Math.min(MED.r, MED.r * Math.abs(Math.cos(tiltA(m))) + HALF); m.z = Math.min(m.y + MED.h > 0.545 ? FE + 0.14 - ex - 0.002 : 0.86, m.z + m.vz * dt); }
        else { const a = tiltA(m); if (a > 1e-4) { const tgt = a > Math.PI / 2 ? Math.PI : 0, na = a + (tgt - a) * Math.min(1, dt * 14); m.ax *= na / a; m.az *= na / a; } }
        let fl = 0.36; for (const o of ms) if (o !== m && o.st === 'out' && o.got && Math.hypot(o.x - m.x, o.z - m.z) < R2) fl = Math.max(fl, o.y + MED.h);
        const lift = m.got ? MED.r * Math.abs(Math.sin(Math.min(tiltA(m), Math.PI - tiltA(m)))) : 0;
        if (!m.got && m.y <= fl + MED.r * Math.abs(Math.sin(tiltA(m)))) { m.y = fl + MED.r * Math.abs(Math.sin(tiltA(m))); m.gy0 = fl; m.vy = 0; m.got = true; S.gain++; A.medalAdd(1); S.popN++; if (P.t - S.payT > 0.08) { S.payT = P.t; sfx('arc-payout', { vol: 0.45, rate: 0.92 + Math.random() * 0.16 }); } }
        if (m.got) m.y = m.gy0 + lift; // 皿に着いたら、その高さで平らにねる
        if (m.t > 2.2) m.st = 'gone';
      } else if (m.st === 'drop') { // 入れたメダル：投入口からまっすぐ落ちて、押し台の上（2 段目）へ
        m.t += dt; m.vy -= 9.8 * dt; m.y += m.vy * dt;
        if (m.y < 1.66) { m.st = 'on'; m.md = 'fly'; m.vz = T.st === 'stand' ? 0.25 + Math.random() * 0.55 : 0.03; } // 塔が立つ間は、塔の上・中ほど・横のいろいろな所へ当たる
      } else if (m.st === 'pop' || m.st === 'side') { // 前の出っ張りの口・左右の壁の口から飛び出すメダル（落ちてきたら場のメダル）
        m.vy -= 9.8 * dt; m.x += m.vx * dt; m.y += m.vy * dt; m.z += m.vz * dt; m.ax += m.wx * dt; m.az += m.wz * dt;
        if (m.st === 'pop') m.x = Math.max(-W + MED.r, Math.min(W - MED.r, m.x));
        for (const o of ms) { // 飛んでいるメダルどうしも重ならない（当たったら横へよける）
          if (o === m || (o.st !== 'pop' && o.st !== 'side') || Math.abs(o.y - m.y) > MED.h * 2) continue;
          const ddx = m.x - o.x, ddz = m.z - o.z, d = Math.hypot(ddx, ddz); if (d >= MED.r * 2 + 0.002) continue;
          const k = (MED.r * 2 + 0.002 - d) / 2 / (d || 1), ux = d ? ddx : 1, uz = d ? ddz : 0; m.x += ux * k; m.z += uz * k; o.x -= ux * k; o.z -= uz * k;
        }
        if (m.st === 'pop' ? m.vy < 0 && m.y < FY + PH + 0.1 : Math.abs(m.x) < W - MED.r - 0.002) { if (m.st === 'pop') { m.vx *= 0.5; m.vz *= 0.5; } else if (m.spin) { m.wx = m.spin[0]; m.wz = m.spin[1]; } m.st = 'on'; m.md = 'fly'; m.sl = 0; } // 横の口から出きってから回りはじめる（口のわくに当たらない）
      } else if (m.st === 'jet') { // まん中の穴から吹き出すメダル（穴の中は壁にそって上がり、落ちてきたら場のメダルになる）
        m.vy -= 9.8 * dt; m.x += m.vx * dt; m.y += m.vy * dt; m.z += m.vz * dt; m.x = Math.max(-W + MED.r, Math.min(W - MED.r, m.x)); if (m.z < WB + MED.r) { m.z = WB + MED.r; m.vz = Math.abs(m.vz) * 0.3; }
        if (m.y < FY + PH) { const hx = m.x - P.x, hz = m.z - (P.z + MH.z), d = Math.hypot(hx, hz) || 1, lim = MH.r - MED.r - 0.003; if (d > lim) { m.x = P.x + hx / d * lim; m.z = P.z + MH.z + hz / d * lim; } }
        if (m.vy < 0 && m.y < FY + PH + 0.12) { m.st = 'on'; m.md = 'fly'; m.vx *= 0.5; m.vz *= 0.5; }
      } else if (m.st === 'ck') { m.vy -= 9.8 * dt; m.y += m.vy * dt; m.x = P.x + m.cx; m.z = P.z + CK.z + m.cz; if (m.y < FY + PH - 0.03) m.st = 'gone'; } // 入賞口の中へ落ちる
      // 入賞口：押し台の上の 1 段目の平らなメダルで、まん中が口の中に入ったら落ちる
      //   12/10 本人「抽選の枠に入っていない時がある」：前は口より 2 cm 内側にまん中が来ないと落ちず、傾いたメダルも落ちなかった（口の上に乗ったまま見えた）。
      //   いまは、まん中が見えている口の中なら傾いていても落とす。当たりで降ったメダル（nk）は落ちるが抽選には数えない
      if (m.st === 'on' && !m.tw && m.y - (FY + PH) < 0.012 && m.y > FY + PH - 0.004) { const cx = m.x - P.x, cz = m.z - (P.z + CK.z); if (Math.abs(cx) < CK.hx - 0.004 && Math.abs(cz) < CK.hz - 0.004) { m.st = 'ck'; m.md = 'rest'; m.cx = cx * 0.5; m.cz = cz * 0.5; m.vy = -0.4; m.ax = m.az = 0; if (!warm && !m.nk) lotIn(); } }
    }
    ballPost(dt);
    for (let i = ms.length - 1; i >= 0; i--) if (ms[i].st === 'gone' || !Number.isFinite(ms[i].x + ms[i].y + ms[i].z)) ms.splice(i, 1); // 念のため：位置がこわれたメダルは見えないまま場所をとるので取りのぞく
  }
  const _m4 = new THREE.Matrix4(), _tq = new THREE.Quaternion(), _q = new THREE.Quaternion(), _p = new THREE.Vector3(), _s = new THREE.Vector3(1, 1, 1), _y = new THREE.Vector3(0, 1, 0), _n = new THREE.Vector3();
  function draw() {
    let n = 0;
    for (const m of ms) { _q.setFromAxisAngle(_y, m.yaw); const a = Math.hypot(m.ax || 0, m.az || 0); if (a > 1e-5) { _tq.setFromAxisAngle(_n.set(m.ax / a, 0, m.az / a), a); _q.premultiply(_tq); } _p.set(m.x, m.y + MED.h / 2, m.z); _s.setScalar(m.st === 'out' && m.t > 1.1 ? Math.max(0.01, 1 - (m.t - 1.1) * 2) : 1); _m4.compose(_p, _q, _s); inst.setMatrixAt(n++, _m4); }
    inst.count = n; inst.instanceMatrix.needsUpdate = true;
  }
  const S = { lid: 0, lidH: 0, slotX: 0, input: 0, gain: 0, fever: 0, cool: 0, popN: 0, popT: 0, nextBall: 6 + Math.floor(Math.random() * 6), lastBall: null };
  // ---------- メダルのタワー ----------
  //   当たりの時、押し台のまん中の口から、メダル 8 枚の輪が 1 段ずつ下から押し上げられて積み上がる（段ごとに少し右へ回す、らせんの塔）。
  //   積み上がったら、塔のメダルは本物のメダルになって立ったまま残る。上から降ってきたメダルが当たると、当たった所から欠けて少しずつ崩れる。
  //   しばらく残ったら押し台が動き出し、うしろの壁にこすられて倒れる。塔が立つ間、チャンスの穴は横へよける
  const TW = { lz: MH.z, R: MED.r / Math.sin(Math.PI / 8) + 0.0006, n: 8, step: 0.13 }; // 輪はメダルどうしが接する太さ
  const T = { st: null, list: [], need: 0, rate: 4, s: 0, serial: 0, t: 0, q: 0, qGold: false, gold: false, stand: 5 };
  const TRAD = TW.R + MED.r + 0.004; // 塔の太さ（半径）
  const twX = () => P.x, twZ = () => P.z + TW.lz;
  function tower(layers, gold = false) {
    if (T.st === 'wait' || T.st === 'grow') { T.need += layers; T.H += layers; if (gold) T.gold = true; return; }
    if (T.st) { T.q += layers; T.qGold = T.qGold || gold; return; }
    Object.assign(T, { st: 'wait', list: [], need: layers, H: layers,rate: gold ? 5 : 4, s: 0, t: 0, gold, stand: gold ? 6 : 5 });
  }
  function tSpawn() { // 下に新しい段（8 枚の輪）を入れる
    if (ms.length + TW.n > MAX) { T.need = 0; return false; }
    const a0 = T.serial-- * TW.step, row = [];
    for (let k = 0; k < TW.n; k++) { const m = add(twX(), FY + PH - MED.h, twZ(), 'tower'); m.ta = a0 + (k / TW.n) * Math.PI * 2; m.yaw = m.ta; row.push(m); }
    T.list.unshift(row); T.need--; return true;
  }
  function tPlace() {
    const cx = twX(), cz = twZ();
    T.list.forEach((row, i) => { const y = FY + PH + (i - (1 - T.s)) * MED.h; for (const m of row) { m.y = y; m.x = cx + TW.R * Math.cos(m.ta); m.z = cz + TW.R * Math.sin(m.ta); } });
  }
  function towerStep(dt) {
    if (!T.st) { if (T.q) { const n = T.q, g = T.qGold; T.q = 0; T.qGold = false; tower(n, g); } return; }
    T.t += dt;
    if (T.st === 'wait') { if (Math.abs(P.z - PZ1) < 1e-4 && S.lid >= 1) { T.st = 'grow'; T.t = 0; T.s = 1; A.say(T.gold ? 'コインのタワーが高く伸びる！' : 'コインのタワー！'); } }
    if (T.st === 'grow') {
      T.s += T.rate * dt;
      while (T.s >= 1) { if (T.need > 0 && tSpawn()) T.s -= 1; else { T.s = 1; tPlace(); for (const row of T.list) for (const m of row) { m.st = 'on'; m.tw = m.ft = true; m.vx = m.vy = m.vz = 0; } T.list = []; T.st = 'stand'; T.t = 0; T.cx = twX(); T.cz = twZ(); break; } }
    } else if (T.st === 'stand') { if (T.t > T.stand) { T.st = 'push'; T.t = 0; } } // 長く残ったら押し台が動き出す
    else if (T.st === 'push') {
      // 壁にこすられたあとは、残った塔が上から順にぐらついて外へ倒れる（下の 2 段は場のメダルとして残る）
      if (T.t > 1.4) { let n = Math.ceil(dt * 45); const tw = ms.filter((m) => m.tw && m.st === 'on' && m.y > FY + PH + MED.h * 1.5).sort((a, b) => b.y - a.y);
        for (const m of tw) { if (n-- <= 0) break; const ox = m.x - twX(), oz = m.z - twZ(), od = Math.hypot(ox, oz) || 1; m.tw = false; m.vx += (ox / od) * (0.5 + Math.random() * 0.4); m.vz += (oz / od) * (0.5 + Math.random() * 0.4) + 0.15; } }
      if (T.t > 6) { for (const m of ms) m.tw = m.ft = false; T.st = null; } }
    T.top = 0; if (T.st === 'stand') for (const m of ms) if (m.tw && m.st === 'on') T.top = Math.max(T.top, m.y + MED.h);
    if (T.list.length) tPlace();
  }
  // 塔が伸びる間：まわりのメダル・ボールを外へ押し出す
  function tPush(o, r) {
    if (!T.list.length) return; const top = FY + PH + T.list.length * MED.h;
    if (o.y > top || o.y < FY + PH - 0.03) return;
    const dx = o.x - twX(), dz = o.z - twZ(), d = Math.hypot(dx, dz), lim = TRAD + r; if (d >= lim) return;
    const ux = d > 1e-6 ? dx / d : 0, uz = d > 1e-6 ? dz / d : 1; o.x = twX() + ux * lim; o.z = twZ() + uz * lim;
  }
  // 降ってきたメダルが塔に当たる：当たった所のまわりの塔のメダルを外へはじく（下の支えがずれると、上の段が欠けて落ちる）
  function tHit(m) {
    const k = Math.min(2, -m.vy) * (m.ft ? 0.3 : 1); // 塔から欠けて落ちたメダルは弱く当たる（いっぺんに崩れない）
    for (const o of ms) {
      if (!o.tw || o.st !== 'on' || o === m || Math.abs(o.y - m.y) > 0.045) continue;
      const dx = o.x - m.x, dz = o.z - m.z, d = Math.hypot(dx, dz); if (d > 0.15 || d < 1e-6) continue;
      const f = (0.35 + Math.random() * 0.35) * k * (1 - d / 0.15); o.vx += (dx / d) * f; o.vz += (dz / d) * f;
    }
  }
  // 横から当たった：当たったメダルとそのまわり（同じ段と上下 2 段ほど）が外へはじかれて欠ける。当たったメダルははね返る
  function tChip(t, nx, nz, f) {
    for (const o of ms) {
      if (!o.tw || o.st !== 'on' || Math.abs(o.y - t.y) > 0.035) continue;
      const d = Math.hypot(o.x - t.x, o.z - t.z); if (d > 0.13) continue;
      const w = 1 - d / 0.13, s = (0.45 + Math.random() * 0.3) * w; o.vx += nx * s; o.vz += nz * s; if (w > 0.45) o.tw = false;
    }
    f.vx -= nx * 0.25; f.vz -= nz * 0.25;
  }
  // ---------- ボール ----------
  //   入れたメダルの数がたまると、上の箱から管を通ってボールが場へ落ちる。メダルといっしょに押され、前から落ちたら当たり
  //   メダル 8 枚の輪で、赤 12 段・青 14 段・緑 16 段のタワー。金（光る・まれ）はジャックポットで 20 段
  const BALLS = { red: { c: 0xe8283c, band: '#ffe0e4', n: 12, name: '赤', w: 45 }, blue: { c: 0x2f7bff, band: '#e0ecff', n: 14, name: '青', w: 30 }, green: { c: 0x2fc25a, band: '#e4ffe8', n: 16, name: '緑', w: 18 }, gold: { c: 0xffc83a, band: '#fff8d0', n: 20, name: '金', w: 7 } };
  const ballMat = {};
  for (const [k, B] of Object.entries(BALLS)) {
    const cv = document.createElement('canvas'); cv.width = 128; cv.height = 64; const g = cv.getContext('2d');
    g.fillStyle = '#' + B.c.toString(16).padStart(6, '0'); g.fillRect(0, 0, 128, 64); g.fillStyle = B.band; g.fillRect(0, 27, 128, 10);
    for (const [x, y] of [[20, 12], [64, 12], [108, 12], [42, 52], [86, 52]]) { g.beginPath(); g.arc(x, y, 5, 0, 7); g.fill(); }
    const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace;
    ballMat[k] = new THREE.MeshStandardMaterial(k === 'gold' ? { map: t, roughness: 0.15, metalness: 0.75, emissive: 0xffa000, emissiveIntensity: 0.55 } : { map: t, roughness: 0.2, metalness: 0.1 });
  }
  const haloTex = (() => { const cv = document.createElement('canvas'); cv.width = cv.height = 64; const g = cv.getContext('2d'); const gr = g.createRadialGradient(32, 32, 4, 32, 32, 32); gr.addColorStop(0, 'rgba(255,240,150,0.9)'); gr.addColorStop(0.45, 'rgba(255,200,60,0.35)'); gr.addColorStop(1, 'rgba(255,200,60,0)'); g.fillStyle = gr; g.fillRect(0, 0, 64, 64); const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; return t; })();
  const balls = [];
  function makeBall(col) {
    const mesh = sph(G, BALLR, 0, 2.6, -1.13, ballMat[col], 1, 1, 1, 24);
    const b = { col, st: LIFTC.c ? 'lift' : 'pipe', t: 0, x: 0, y: 2.6, z: -1.13, vx: 0, vy: 0, vz: 0, mesh, px: 0, py: 2.6, pz: -1.13 };
    if (col === 'gold') {
      const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: haloTex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending })); halo.scale.setScalar(0.24); mesh.add(halo);
      const pl = new THREE.PointLight(0xffd060, 2.5, 1.1, 1.2); mesh.add(pl); b.halo = halo; b.light = pl;
    }
    balls.push(b); return b;
  }
  function pickColor() { const tot = Object.values(BALLS).reduce((s, B) => s + B.w, 0); let r = Math.random() * tot; for (const [k, B] of Object.entries(BALLS)) { r -= B.w; if (r < 0) return k; } return 'red'; }
  function ballOut(col = pickColor()) { const b = makeBall(col); A.say(col === 'gold' ? '金のボールだ！' : `${BALLS[col].name}のボールが出た！`); return b; }
  // テスト用：場の上の好きな所から落とす
  function dropBall(col = 'gold', x = 0, z = 0.3) { const b = makeBall(col); Object.assign(b, { st: 'on', x, y: 1.5, z, px: x, py: 1.5, pz: z }); b.mesh.position.set(x, 1.5, z); return b; }
  function ballPre(dt, dz, dx) {
    for (const m of ms) if (m.st === 'on') { m.ox = m.x; m.oz = m.z; } // このコマの前の位置（上に乗ったボールを運ぶため）
    for (const b of balls) {
      b.on = null;
      if (b.st === 'lift') { b.t += dt; const u = Math.min(1, b.t / 2.4); LIFTC.c.getPoint(u, _p); b.x = _p.x; b.y = _p.y; b.z = _p.z; b.mesh.visible = b.y < 1.93; if (u >= 1) { b.st = 'pipe'; b.t = 0; b.mesh.visible = true; } continue; } // リフトで上がって箱へ（箱の中は見えない）
      if (b.st === 'pipe') { b.t += dt; if ((T.st === 'wait' || T.st === 'grow') && b.t > 0.7) b.t = 0.7; // タワーの間は管の中で待つ
        const u = Math.min(1, b.t / 0.9); PIPE.getPoint(u * u, _p); b.x = _p.x; b.y = _p.y; b.z = _p.z; if (u >= 1) { b.st = 'on'; b.vy = -0.6; b.vz = 0.02; } continue; }
      if (b.st !== 'on') continue;
      if (b.y - BALLR >= FY + PH - 0.003 && onPu(b.x, b.z, b.y - BALLR) && b.y - BALLR < FY + PH + 0.01) { b.z += dz; b.x += dx; b.vz += 0.6 * dt; } // 押し台の上なら、いっしょに動く（上の面はほんの少し手前へ下がっていて、ボールはゆっくり手前へころがる）
      b.vy -= 9.8 * dt; b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt; b.vx *= 0.95; b.vz *= 0.95;
    }
  }
  // 角（z・y の線）からめりこまないように押し出す
  const corner = (b, cz, cy) => { const ez = b.z - cz, ey = b.y - cy, d = Math.hypot(ez, ey); if (d < BALLR && ez >= 0 && ey >= 0) { const k = BALLR / Math.max(d, 1e-6); b.z = cz + ez * k; b.y = cy + ey * k; if (b.vy < 0) b.vy = 0; b.vz += 0.02; } };
  function ballSolve(dz, dt) {
    for (const b of balls) {
      if (b.st !== 'on') continue;
      b.x = Math.max(-W + BALLR, Math.min(W - BALLR, b.x));
      if (b.y < 1.9 && b.z < WB + BALLR) b.z = WB + BALLR;
      if (b.y < FY + PH && b.z - BALLR < P.z + 0.005) { b.z = P.z + 0.005 + BALLR; b.vz = Math.max(b.vz, dz / Math.max(dt, 1e-4)); }
      const onTop = onPu(b.x, b.z, b.y - BALLR) && b.z > -0.95;
      let base = onTop ? FY + PH : FY; if (!onTop && b.z > FE) base = -9;
      if (b.y - BALLR <= base) { b.y = base + BALLR; if (b.vy < 0) b.vy = 0; }
      corner(b, Math.abs(b.x - P.x) < PRX && b.y - BALLR >= PRB - 0.004 ? P.z + PRZ : P.z, FY + PH); corner(b, FE, FY); tPush(b, BALLR);
      if (S.lid > 0.02 && b.y - BALLR < FY + PH + 0.02) { const hx = b.x - P.x, hz = b.z - (P.z + MH.z), d = Math.hypot(hx, hz), lim = MH.r + BALLR * 0.2; if (d < lim) { const k = Math.min(lim - d, 0.01); b.x += (d > 1e-6 ? hx / d : 1) * k; b.z += (d > 1e-6 ? hz / d : 0) * k; } } // ふたが開くと、穴の上のボールは外へよける（穴にはまって止まらない）
      if (b.z > FE + 0.14 - BALLR - 0.004) { b.z = FE + 0.14 - BALLR - 0.004; b.vz = 0; }
      // メダルと当たる：メダル（平たい円柱）のいちばん近い点から押し出す
      for (const m of ms) {
        if (m.st !== 'on') continue;
        const hx = b.x - m.x, hz = b.z - m.z, dh = Math.hypot(hx, hz); if (dh >= MED.r + BALLR) continue;
        const cx = dh > MED.r ? m.x + (hx / dh) * MED.r : b.x, cz = dh > MED.r ? m.z + (hz / dh) * MED.r : b.z, cy = Math.max(m.y, Math.min(m.y + MED.h, b.y));
        let nx = b.x - cx, ny = b.y - cy, nz = b.z - cz; const d = Math.hypot(nx, ny, nz); if (d >= BALLR) continue;
        if (d < 1e-6) { nx = 0; ny = 1; nz = 0; } else { nx /= d; ny /= d; nz /= d; }
        const pen = BALLR - d; wake(m);
        if (ny > 0.6) { b.x += nx * pen; b.y += ny * pen; b.z += nz * pen; if (b.vy < 0) b.vy = 0; b.on = m; } // ボールがメダルの上に乗る
        else if (ny < -0.6) { m.x -= nx * pen; m.y -= ny * pen; m.z -= nz * pen; m.vy = Math.max(0, m.vy); const sx = m.x - b.x, sz = m.z - b.z, sd = Math.hypot(sx, sz) || 1; m.x += (sx / sd) * 0.0015; m.z += (sz / sd) * 0.0015; } // メダルがボールに乗ったら、すべり落ちる
        else { // 横から：重いボールは少しだけ動く。押し台に押されている方は動かさない
          const hn = Math.hypot(nx, nz) || 1, ux = nx / hn, uz = nz / hn, p = pen / hn;
          const pinM = m.y < FY + PH - 0.02 && m.z - MED.r <= P.z + 0.006, pinB = b.y < FY + PH && b.z - BALLR <= P.z + 0.006;
          const wb = pinB && !pinM ? 0 : pinM && !pinB ? 1 : 0.35;
          b.x += ux * p * wb; b.z += uz * p * wb; m.x -= ux * p * (1 - wb); m.z -= uz * p * (1 - wb);
        }
      }
    }
    for (let i = 0; i < balls.length; i++) for (let j = i + 1; j < balls.length; j++) { // ボールどうし
      const a = balls[i], c = balls[j]; if (a.st !== 'on' || c.st !== 'on') continue;
      const ex = c.x - a.x, ey = c.y - a.y, ez = c.z - a.z, d = Math.hypot(ex, ey, ez); if (d >= BALLR * 2 || d < 1e-6) continue;
      const p = (BALLR * 2 - d) / 2 / d; a.x -= ex * p; a.y -= ey * p; a.z -= ez * p; c.x += ex * p; c.y += ey * p; c.z += ez * p;
    }
  }
  function ballPost(dt) {
    for (const b of balls) if (b.on && b.st === 'on') { b.x += (b.on.x - b.on.ox) * 0.8; b.z += (b.on.z - b.on.oz) * 0.8; } // 下のメダルが押されたら、上のボールもいっしょに動く
    for (let i = balls.length - 1; i >= 0; i--) {
      const b = balls[i];
      if (b.st === 'on' && b.y < FY - 0.04) { b.st = 'out'; b.t = 0; b.tx = Math.max(-0.6, Math.min(0.6, b.x)); }
      else if (b.st === 'on' && b.y - BALLR - (FY + PH) < 0.03 && b.y - BALLR > FY + PH - 0.02 && Math.abs(b.x - P.x) < CK.hx + BALLR * 0.4 && Math.abs(b.z - (P.z + CK.z)) < CK.hz + BALLR * 0.6) { b.st = 'ck'; b.cx = b.x - P.x; b.cz = b.z - (P.z + CK.z); b.vy = -0.3; if (!warm) lotIn(true); } // 入賞口に入った：引っかからずに中へ落ちて、抽選へ
      else if (b.st === 'ck') { b.vy -= 9.8 * dt; b.y += b.vy * dt; const k = Math.min(1, dt * 14), lx = CK.hx - BALLR - 0.004, lz = CK.hz - BALLR - 0.004; b.cx += (Math.max(-lx, Math.min(lx, b.cx)) - b.cx) * k; b.cz += (Math.max(-lz, Math.min(lz, b.cz)) - b.cz) * k; b.x = P.x + b.cx; b.z = P.z + CK.z + b.cz; /* ふちにかかっていたら口のまん中へ寄せながら落とす */ if (b.y < FY + PH - BALLR * 2.2) { G.remove(b.mesh); balls.splice(i, 1); } } // 口の中へ消える
      else if (b.st === 'out') { // 筒の中を落ちて受け皿へ。着いたら当たり
        b.t += dt; b.x += (b.tx - b.x) * Math.min(1, dt * 10);
        if (!b.got) { b.vy -= 9.8 * dt; b.y += b.vy * dt; b.z = Math.min(b.y + BALLR > 0.545 ? FE + 0.14 - BALLR - 0.004 : 0.8, b.z + 0.5 * dt); }
        if (!b.got && b.y <= 0.36 + BALLR) { b.y = 0.36 + BALLR; b.vy = 0; b.got = true; award(b); }
        if (b.t > 2.2) { G.remove(b.mesh); balls.splice(i, 1); }
      }
    }
  }
  function award(b) {
    const B = BALLS[b.col]; tower(B.n, b.col === 'gold'); S.lastBall = b.col;
    if (b.col === 'gold') { S.fever = 5; A.say(`金のボール！ ${B.n} 段のコインのタワー！`); }
    else { S.fever = Math.max(S.fever, 1.5); A.say(`${B.name}のボール！ ${B.n} 段のコインのタワー`); }
    A.pop(b.col === 'gold' ? `金 +${B.n * 8}` : `${B.name} +${B.n * 8}`, new THREE.Vector3(b.x, 0.7, 0.8), b.col === 'gold' ? '#ffd23a' : '#' + B.c.toString(16).padStart(6, '0'));
  }
  const _r = new THREE.Vector3(), _bq = new THREE.Quaternion();
  function ballDraw(t) {
    for (const b of balls) {
      const dx = b.x - b.px, dz = b.z - b.pz, dl = Math.hypot(dx, dz);
      if (dl > 1e-5 && b.st !== 'pipe') { _r.set(dz, 0, -dx).normalize(); _bq.setFromAxisAngle(_r, dl / BALLR); b.mesh.quaternion.premultiply(_bq); }
      b.px = b.x; b.py = b.y; b.pz = b.z;
      b.mesh.position.set(b.x, b.y, b.z); b.mesh.scale.setScalar(b.st === 'out' && b.t > 1.6 ? Math.max(0.01, 1 - (b.t - 1.6) * 2) : 1);
      if (b.light) { const k = 0.5 + 0.5 * Math.sin(t * 7); b.light.intensity = 1.6 + 1.8 * k; b.halo.scale.setScalar(0.2 + 0.08 * k); }
    }
  }
  function insert() {
    if (S.cool > 0) return;
    if (A.medals() < 1) { A.say(`のこりがありません（コイン ${EXCHANGE.coins} 枚で ${EXCHANGE.medals} 回）`); return; }
    A.medalAdd(-1); S.cool = 0.25; sfxUnlock(); sfxPreload(ARC_SFX); sfx('arc-insert', { vol: 0.7, rate: 0.95 + Math.random() * 0.1 });
    if (--S.nextBall <= 0) { S.nextBall = 6 + Math.floor(Math.random() * 7); if (balls.length < 4) ballOut(); } // ときどきボール（赤・青・緑・まれに金）
    const m = add(S.slotX, 1.76, -0.8, 'drop'); if (m) m.vy = 0;
    A.say('');
  }
  // 島コインで あそぶ回数を足す（メダルに替える言い方はしない。12/8 本人）。受け口がある時は受け口が数える
  async function exchange() { if (S.buying) return; S.buying = true; const ok = await A.payPlays(EXCHANGE.coins).catch(() => false); S.buying = false; if (!ok) { A.say('コインが足りません'); return; } A.medalAdd(EXCHANGE.medals); A.say(`${EXCHANGE.medals} 回 あそべます`); }
  // ---------- 入賞口の抽選（スロット風・横のルーレット） ----------
  //   入賞口にメダルが入ると抽選。ジャックポット（メダル 60 枚が降る＋紙ふぶき）・小当たり（10 枚）・はずれ。抽選中に入った分は保留（4 つまで）
  //   スロット：壁の画面のリール（リーチ → 当たりの順に盛り上がる）。横のルーレット：JP・+10・はずれの帯が横に流れ、減って、まん中の線で止まる（JP の近くはじらす）
  const SYM = [{ t: '7', c: '#ff2a4a', img: 's_seven' }, { t: '★', c: '#ffa800', img: 's_star' }, { t: '♥', c: '#ff4fa8', img: 's_heart' }, { t: '◆', c: '#2f8bff', img: 's_dia' }, { t: '♪', c: '#1fb05a', img: 's_note' }];
  // 抽選画面の絵（Codex で作った絵。img/arcade/。読めるまでは描いた形で代わりにする）
  const AIMG = {};
  if (typeof Image !== 'undefined') for (const n of ['s_seven', 's_star', 's_heart', 's_dia', 's_note']) { const im = new Image(); im.onload = () => { L.dirty = true; }; im.src = 'img/arcade/' + n + '.jpg'; AIMG[n] = im; }
  const aok = (n) => !!(AIMG[n] && AIMG[n].complete && AIMG[n].naturalWidth > 0);
  const TAU = Math.PI * 2;
  const L = { stage: 1, mode: JPM, st: null, t: 0, hold: 0, res: 'miss', reel: [0.4, 1.6, 3.2], fin: [0, 0, 0], stop: [1, 1.5, 2], done: [true, true, true], reach: false, hot: false, dirty: true, party: 0, ck: 0, rs: false, hp: 0, h0: 0, hD: 0, hT: 4, rr: false, dT: 0, tk: 0 };
  S.lotQ = []; S.rain = 0; S.rainT = 0; S.shT = 0; S.payT = -1;
  const ARC_SFX = ['arc-insert', 'arc-payout', 'arc-chucker', 'arc-tick', 'arc-reach', 'arc-miss', 'arc-small', 'arc-shower', 'arc-jackpot', 'arc-spin', 'arc-stop', 'arc-lid', 'arc-jp-hit'];
  // 小当たりの払い出し：左右の壁の口から交互に n 枚ポンと出す（口のランプも光る）
  function sideOut(n) { const q = []; for (let k = 0; k < n; k++) { const s = k % 2 ? 1 : -1; q.push({ s, t: 0.15 + k * 0.14 }); } S.sideQ = (S.sideQ || []).concat(q); for (const sd of SIDE) sd.fl = 0.6; }
  // 保留は 4 つまで（画面の玉 4 つ）。ボールが入った時は 4 つを超えても数える（前は捨てていて「入ったのに抽選されない」になった）
  function lotIn(ball) { L.ck = 0.8; sfx('arc-chucker', { vol: 0.8 }); if (L.st) { if (L.hold < 4 || ball) { L.hold++; L.dirty = true; } return; } lotStart(); }
  function lotStart() {
    const q = S.lotQ.length ? S.lotQ.shift() : null, r = Math.random();
    L.st = 'spin'; L.t = 0; L.dirty = true; L.rs = false; A.say('入賞！ 抽選スタート');
    if (L.mode === 'slot') {
      L.res = q || (r < 0.06 ? 'jp' : r < 0.26 ? 'small' : 'miss');
      const k = L.res === 'jp' ? 0 : L.res === 'small' ? 1 + Math.floor(Math.random() * 4) : -1;
      if (k >= 0) L.fin = [k, k, k];
      else { const a = Math.floor(Math.random() * 5), b = Math.random() < 0.45 ? a : (a + 1 + Math.floor(Math.random() * 4)) % 5; let c = Math.floor(Math.random() * 5); if (c === a && b === a) c = (c + 1 + Math.floor(Math.random() * 4)) % 5; L.fin = [a, b, c]; }
      L.reach = L.fin[0] === L.fin[1]; L.hot = L.reach; sfx('arc-spin', { vol: 0.55 });L.stop = [1.0, 1.5, L.reach ? 3.6 : 2.0]; L.done = [false, false, false];
    } else {
      const st2 = L.stage === 2;
      L.res = q || (st2 ? (r < 0.2 ? 'jp' : r < 0.7 ? 'small' : 'miss') : r < 0.06 ? 'jp' : r < 0.26 ? 'small' : r < 0.36 ? 'up' : 'miss');
      const near = L.res === 'jp' || (L.res === 'miss' && Math.random() < 0.4), cand = []; // near：JP の近くでじらす
      for (let i = 0; i < 12; i++) if (WK(i, L.stage) === L.res && (L.res !== 'miss' || !near || i === 1 || i === 11)) cand.push(i);
      if (!cand.length) for (let i = 0; i < 12; i++) if (WK(i, L.stage) === L.res) cand.push(i);
      const k = cand[Math.floor(Math.random() * cand.length)]; let tg = Math.round(L.hp) + 36; tg += (((k - tg) % 12) + 12) % 12;
      L.h0 = L.hp; L.hD = tg - L.hp; L.hT = near ? 6.2 : 4.4; L.hot = near; L.rr = false; sfx('arc-spin', { vol: 0.55 });
    }
  }
  function lotEnd() {
    L.st = 'show'; L.t = 0; L.dirty = true;
    if (L.res === 'up') { L.up = true; A.say('UP！ 上のステージで もう 1 回'); A.pop('UP!', new THREE.Vector3(0, 2.0, -0.6), '#3ad07a'); sfx('arc-reach', { vol: 0.8 }); return; }
    if (L.stage === 2) L.down = true;
    if (L.res === 'jp') { A.say('ジャックポット！ コインが 60 枚ふる'); S.rain += 60; L.party = 3.2; A.pop('JACKPOT!', new THREE.Vector3(0, 2.1, -0.6), '#ffd23a'); sfx('arc-jp-hit', { vol: 1 }); L.fanT = 0.45; } // きらっと当たって、そのままファンファーレへ
    else if (L.res === 'small') { A.say('小当たり！ 左右から 10 枚'); sideOut(10); A.pop('+10', new THREE.Vector3(0, 2.0, -0.6), '#ff5fb0'); sfx('arc-small', { vol: 0.85 }); }
    else { A.say('はずれ… また入れてね'); sfx('arc-miss', { vol: 0.55 }); }
  }
  // 紙ふぶき（ジャックポットの時）
  const CFN = 220, cfm = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.032, 0.018), new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, toneMapped: false }), CFN);
  cfm.frustumCulled = false; cfm.count = 0; G.add(cfm);
  const CFC = [0xff5fb0, 0xffd23a, 0x5fd0ff, 0x7ae87a, 0xffffff, 0xff8a3a].map((c) => new THREE.Color(c)); for (let i = 0; i < CFN; i++) cfm.setColorAt(i, CFC[i % CFC.length]);
  const cf = [], _cq = new THREE.Quaternion(), _ce = new THREE.Euler();
  function party(dt) {
    if (L.party > 0) { L.party -= dt; let n = Math.round(dt * 90 + Math.random()); while (n-- > 0 && cf.length < CFN) cf.push({ x: (Math.random() - 0.5) * 1.7, y: 2.0 + Math.random() * 0.35, z: -0.8 + Math.random() * 1.2, vx: (Math.random() - 0.5) * 0.4, vy: -0.25 - Math.random() * 0.3, rx: Math.random() * 6, ry: Math.random() * 6, w: 3 + Math.random() * 5, ph: Math.random() * 6 }); }
    let n = 0;
    for (let i = cf.length - 1; i >= 0; i--) { const c = cf[i]; c.ph += dt * c.w; c.x += (c.vx + Math.sin(c.ph) * 0.25) * dt; c.y += c.vy * dt; c.rx += dt * c.w; c.ry += dt * c.w * 0.7; if (c.y < FY + PH + 0.06) cf.splice(i, 1); } // 場に着く前に消える（メダルにめりこまない）
    for (const c of cf) { const s = Math.min(1, (c.y - FY - PH - 0.06) / 0.08); _ce.set(c.rx, c.ry, 0); _cq.setFromEuler(_ce); _p.set(c.x, c.y, c.z); _s.setScalar(Math.max(0.01, s)); _m4.compose(_p, _cq, _s); cfm.setMatrixAt(n, _m4); cfm.setColorAt(n, CFC[n % CFC.length]); n++; }
    _s.set(1, 1, 1); cfm.count = n; cfm.instanceMatrix.needsUpdate = true; if (cfm.instanceColor) cfm.instanceColor.needsUpdate = true;
  }
  const _lc = new THREE.Color(), LC = { y: new THREE.Color(0xffe45a), w: new THREE.Color(0xfff6dc), p: new THREE.Color(0xff6fb8), r: new THREE.Color(0xff2a3a), o: new THREE.Color(0xff9a1a), d: new THREE.Color(0x9a6a8a) };
  function chaseLights() { // 流れるライト：ふだんはゆっくり、抽選中は速く、リーチは赤と黄、ジャックポットは虹色
    const jp = L.st === 'show' && L.res === 'jp', reach = L.st === 'spin' && (L.mode === 'slot' ? L.reach && L.done[1] && !L.done[2] : L.rr);
    const sp = reach ? 22 : L.st ? 12 : 4, k = Math.floor(P.t * sp);
    for (const c of chase) {
      if (jp) { _lc.setHSL((c.i / c.n + P.t * 0.9) % 1, 1, 0.6); c.m.material.color.copy(_lc); continue; }
      const on = (c.i + k) % 4 < 2;
      c.m.material.color.copy(reach ? (on ? LC.r : LC.o) : L.st ? (on ? LC.y : LC.p) : on ? LC.y : LC.w);
    }
  }
  function lotUpdate(dt) {
    if (L.ck > 0) L.ck -= dt;
    if (L.fanT > 0 && (L.fanT -= dt) <= 0) sfx('arc-jackpot', { vol: 1 });
    for (const l of pusher.userData.ckLamp) l.visible = L.ck > 0 || L.st ? Math.sin(P.t * 24) > 0 : true;
    if (L.st === 'spin') {
      L.t += dt; L.dirty = true;
      if (L.mode === 'slot') {
        for (let i = 0; i < 3; i++) {
          if (L.done[i]) continue;
          if (L.t >= L.stop[i]) { L.done[i] = true; L.reel[i] = L.fin[i]; sfx('arc-stop', { vol: 0.75 }); if (i === 1 && L.reach) { L.rs = true; sfx('arc-reach', { vol: 0.7 }); A.say('リーチ！'); } }
          else { const o = L.reel[i]; L.reel[i] = (L.reel[i] + dt * (L.reach && i === 2 && L.t > 2.0 ? 5.5 : 15)) % 5; if (i === 0 && Math.floor(o) !== Math.floor(L.reel[i]) && P.t - L.tk > 0.06) { L.tk = P.t; sfx('arc-tick', { vol: 0.25, rate: 1.3 }); } if (i === 2 && L.done[1] && Math.floor(o) !== Math.floor(L.reel[i])) sfx('arc-tick', { vol: 0.5, rate: 1.0 }); }
        }
        if (L.done[2]) lotEnd();
      } else {
        // なめらかに減って、止まる時に少し行き過ぎて戻る（毎フレームの時刻から位置を出す）
        const u = Math.min(1, L.t / L.hT), w = Math.max(0, Math.min(1, (L.t - L.hT * 0.9) / (L.hT * 0.1 + 0.3))), o = L.hp;
        L.hp = L.h0 + L.hD * (1 - Math.pow(1 - u, 3.2)) + 0.22 * Math.sin(w * Math.PI) * (1 - 0.3 * w);
        if (Math.floor(o + 0.5) !== Math.floor(L.hp + 0.5) && P.t - L.tk > 0.045) { L.tk = P.t; sfx('arc-tick', { vol: 0.25 + 0.35 * u, rate: 1.2 - 0.3 * u }); }
        if (L.hot && !L.rr && L.h0 + L.hD - L.hp < 3.2) { L.rr = true; sfx('arc-reach', { vol: 0.7 }); A.say('リーチ！'); }
        if (w >= 1) { L.hp = L.h0 + L.hD; if (L.res !== 'jp') sfx('arc-stop', { vol: 0.85 }); lotEnd(); }
      }
    } else if (L.st === 'show') { L.t += dt; L.dirty = true; if (L.t > (L.res === 'jp' ? 4.5 : 1.4)) { L.st = null;
      if (L.up) { L.up = false; L.stage = 2; L.hp = 0; lotStart(); } // 上のステージはその場でもう 1 回（保留は使わない）
      else { if (L.down) { L.down = false; L.stage = 1; L.hp = 0; } if (L.hold > 0) { L.hold--; lotStart(); } } } }
    chaseLights();
    // 回っている間は毎フレーム描く
    L.dT += dt; if (L.st === 'spin' || (L.dT > 1 / 30 && (L.dirty || L.st === 'show'))) { L.dT = 0; L.dirty = false; lotDraw(); } // 12/11 軽くする：止まっている時は描き直さない
    // まん中の穴のふた：タワーが出てくる時だけ開き、出きったら閉じる（穴はタワー専用）
    { const want = T.st === 'wait' || T.st === 'grow';
      const o = S.lid; S.lid = Math.max(0, Math.min(1, S.lid + (want ? 1.5 : -1.5) * dt)); if ((o === 0 && S.lid > 0) || (o === 1 && S.lid < 1)) sfx('arc-lid', { vol: 0.7 }); lidPose(); }
    // 当たりのメダルは上から降ってくる
    if (S.rain > 0) { S.shT -= dt; if (S.shT <= 0) { S.shT = 0.55; sfx('arc-shower', { vol: 0.55, rate: 0.95 + Math.random() * 0.1 }); }
      S.rainT -= dt; while (S.rain > 0 && S.rainT <= 0) { S.rainT += 0.05; S.rain--; const m = add(P.x + (Math.random() - 0.5) * (CK.hx - MED.r) * 2, FY + PH - 0.014, P.z + CK.z + (Math.random() - 0.5) * 0.008, 'pop'); if (!m) { S.rain = 0; break; } m.vy = 0.85 + Math.random() * 0.5; m.vz = 0.3 + Math.random() * 0.45; m.vx = (Math.random() - 0.5) * 0.7; m.wx = (Math.random() - 0.5) * 16; m.wz = (Math.random() - 0.5) * 16; m.nk = true; /* 前の出っ張りの口から飛び出して、前の床へ */ } } else { S.rainT = 0; S.shT = 0; }
    // 左右の壁の口：抽選の小当たり（+10）の払い出しだけ（sideOut）。12/10 本人：何もしていない時に出るのはやめる（前は決まった間で出ていた）
    if (S.sideQ && S.sideQ.length) for (let k = S.sideQ.length - 1; k >= 0; k--) { const q = S.sideQ[k]; q.t -= dt; if (q.t > 0) continue; S.sideQ.splice(k, 1);
      SIDE[q.s > 0 ? 1 : 0].fl = 0.45; const m = add(q.s * (W + 0.005), SY - MED.h / 2, SZ + (Math.random() - 0.5) * 0.05, 'side'); if (!m) continue;
      m.vx = -q.s * (0.9 + Math.random() * 0.5); m.vy = 0.45 + Math.random() * 0.35; m.vz = (Math.random() - 0.3) * 0.5; m.spin = [(Math.random() - 0.5) * 6, q.s * (6 + Math.random() * 8)];
      sfx('arc-insert', { vol: 0.6, rate: 1.25 + Math.random() * 0.1 }); }
    for (const sdm of SIDE) { sdm.fl = Math.max(0, sdm.fl - dt); sdm.lamp.material.emissiveIntensity = 0.3 + sdm.fl * 2.2; }
    party(dt);
  }
  function lotDraw() {
    const c = LCV.getContext('2d'), Wd = LCV.width, Hd = LCV.height, F = '"Hiragino Maru Gothic ProN","Yu Gothic UI","Meiryo",sans-serif';
    const rr = (x, y, w, h, r) => { c.beginPath(); c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r); c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath(); };
    const jp = L.st === 'show' && L.res === 'jp', sm = L.st === 'show' && L.res === 'small', reach = L.st === 'spin' && (L.mode === 'slot' ? L.reach && L.done[1] && !L.done[2] : L.rr);
    const head = L.st === 'show' ? (L.res === 'jp' ? 'ジャックポット！' : L.res === 'small' ? '小当たり！' : L.res === 'up' ? 'UP！ 上のステージへ' : 'はずれ') : L.stage === 2 && L.st === 'spin' && !reach ? '上のステージ' : L.st === 'spin' ? (reach ? 'リーチ！' : '抽選中…') : '入賞口に入るとスタート';
    const hold = (x, y, r) => { for (let i = 0; i < 4; i++) { const g = c.createRadialGradient(x + i * r * 2.8 - r * 0.3, y - r * 0.3, 1, x + i * r * 2.8, y, r); g.addColorStop(0, i < L.hold ? '#fff0f8' : '#ffffff'); g.addColorStop(1, i < L.hold ? '#ff2f94' : '#f3c8dc'); c.fillStyle = g; c.beginPath(); c.arc(x + i * r * 2.8, y, r, 0, TAU); c.fill(); } };
    // 背景：無地に近いやわらかいグラデーション（リーチは赤とだいだい、当たりはゆっくり変わる虹色）
    const cx0 = Wd / 2;
    { const g = c.createLinearGradient(0, 0, 0, Hd);
      if (jp) { const h = (L.t * 90) % 360; g.addColorStop(0, `hsl(${h},90%,82%)`); g.addColorStop(1, `hsl(${(h + 60) % 360},90%,70%)`); }
      else if (reach) { const k = 0.5 + 0.5 * Math.sin(P.t * 10); g.addColorStop(0, `rgb(255,${Math.round(120 + 40 * k)},80)`); g.addColorStop(1, '#e0281a'); }
      else if (sm) { g.addColorStop(0, '#ffe0f0'); g.addColorStop(1, '#ff9fcf'); } else if (L.stage === 2 || (L.st === 'show' && L.res === 'up')) { g.addColorStop(0, '#e6fff0'); g.addColorStop(1, '#7ee0a8'); } else { g.addColorStop(0, '#fff6fb'); g.addColorStop(1, '#ffd9ea'); }
      c.fillStyle = g; c.fillRect(0, 0, Wd, Hd); }
    // 上の札（金）
    { const g = c.createLinearGradient(0, 14, 0, 78); g.addColorStop(0, '#fff6b0'); g.addColorStop(0.5, '#ffc83a'); g.addColorStop(1, '#d88a00'); c.fillStyle = g; rr(cx0 - 270, 12, 540, 66, 33); c.fill(); c.lineWidth = 4; c.strokeStyle = '#ffffff'; c.stroke();
      c.font = `bold 44px ${F}`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.lineWidth = 8; c.strokeStyle = reach ? '#b00018' : '#c0186a'; c.strokeText(head, cx0, 47); c.fillStyle = '#ffffff'; c.fillText(head, cx0, 47); }
    // リール：金の厚いわく・丸い筒（上下が奥へ回りこむ）・光の筋
    if (L.mode === 'slot') {
    for (let i = 0; i < 3; i++) {
      const cx = cx0 + (i - 1) * 186, w = 158, h = 232, x = cx - w / 2, y = 96, cy = y + h / 2;
      const gb = c.createLinearGradient(0, y - 12, 0, y + h + 12); gb.addColorStop(0, '#fff3a8'); gb.addColorStop(0.5, '#e8a414'); gb.addColorStop(1, '#fff0a0'); c.fillStyle = gb; rr(x - 12, y - 12, w + 24, h + 24, 22); c.fill();
      if ((jp || sm) && Math.floor(L.t * 8) % 2) { c.lineWidth = 8; c.strokeStyle = '#ffffff'; rr(x - 12, y - 12, w + 24, h + 24, 22); c.stroke(); }
      c.fillStyle = '#ffffff'; rr(x, y, w, h, 14); c.fill();
      c.save(); rr(x, y, w, h, 14); c.clip(); const p = L.reel[i], f = p - Math.floor(p);
      for (let k = -2; k <= 2; k++) { const a = (k - f) * 0.62; if (Math.abs(a) > 1.5) continue; const s = SYM[(Math.floor(p) + k + 50) % 5], sc = Math.cos(a);
        c.save(); c.translate(cx, cy + Math.sin(a) * 120); c.scale(1, sc); if (aok(s.img)) c.drawImage(AIMG[s.img], -68, -66, 136, 136); else { c.font = `bold 112px ${F}`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.lineWidth = 10; c.strokeStyle = '#ffffff'; c.strokeText(s.t, 0, 6); c.fillStyle = s.c; c.fillText(s.t, 0, 6); } c.restore(); }
      const sh = c.createLinearGradient(0, y, 0, y + h); sh.addColorStop(0, 'rgba(110,40,80,0.6)'); sh.addColorStop(0.22, 'rgba(255,255,255,0)'); sh.addColorStop(0.3, 'rgba(255,255,255,0.25)'); sh.addColorStop(0.36, 'rgba(255,255,255,0)'); sh.addColorStop(0.78, 'rgba(255,255,255,0)'); sh.addColorStop(1, 'rgba(110,40,80,0.6)'); c.fillStyle = sh; c.fillRect(x, y, w, h); c.restore();
    }
    // 当たりの線
    { const on = !reach || Math.floor(P.t * 10) % 2; c.strokeStyle = on ? '#ff2a4a' : '#ffffff'; c.lineWidth = 5; c.beginPath(); c.moveTo(cx0 - 290, 212); c.lineTo(cx0 + 290, 212); c.stroke();
      for (const s of [-1, 1]) { c.fillStyle = '#ff2a4a'; c.beginPath(); c.moveTo(cx0 + s * 300, 212); c.lineTo(cx0 + s * 322, 198); c.lineTo(cx0 + s * 322, 226); c.closePath(); c.fill(); } }
    } else {
      // 横のルーレット：金の厚いわく・横に丸い筒（左右が奥へ回りこむ）・流れが速い時はぶれる・まん中の当たりわく
      const x0 = 60, y = 100, w = Wd - 120, h = 208, cy = y + h / 2, CW = 196, RR = 470;
      const gb = c.createLinearGradient(0, y - 14, 0, y + h + 14); gb.addColorStop(0, '#fff3a8'); gb.addColorStop(0.5, '#e8a414'); gb.addColorStop(1, '#fff0a0'); c.fillStyle = gb; rr(x0 - 14, y - 14, w + 28, h + 28, 26); c.fill();
      if ((jp || sm) && Math.floor(L.t * 8) % 2) { c.lineWidth = 8; c.strokeStyle = '#ffffff'; rr(x0 - 14, y - 14, w + 28, h + 28, 26); c.stroke(); }
      c.fillStyle = '#ffffff'; rr(x0, y, w, h, 16); c.fill();
      c.save(); rr(x0, y, w, h, 16); c.clip();
      const u = L.st === 'spin' ? Math.min(1, L.t / L.hT) : 1, v = L.st === 'spin' ? (L.hD * 3.2 * Math.pow(1 - u, 2.2)) / L.hT : 0;
      for (let i = Math.floor(L.hp) - 4; i <= Math.floor(L.hp) + 5; i++) {
        const a = ((i - L.hp) * CW) / RR; if (Math.abs(a) > 1.45) continue; const kd = WK(((i % 12) + 12) % 12, L.stage), sc = Math.cos(a);
        c.save(); c.translate(cx0 + Math.sin(a) * RR, cy); c.scale(sc, 1);
        // マスはシンプルに：JP＝白地に金の大きい「JP」と星 1 つ、+10＝ピンク地に白い「+10」、はずれ＝淡い無地に小さい「はずれ」
        const tw = CW - 16, th = h - 30;
        c.fillStyle = kd === 'jp' ? '#fffaf0' : kd === 'small' ? '#ff6fb8' : kd === 'up' ? '#2fbf6a' : i % 2 ? '#eaf6fd' : '#fbf5ea'; rr(-tw / 2, -th / 2, tw, th, 20); c.fill();
        if (kd === 'jp') { c.lineWidth = 6; c.strokeStyle = '#ffc21a'; rr(-tw / 2 + 5, -th / 2 + 5, tw - 10, th - 10, 16); c.stroke();
          c.fillStyle = '#ffc21a'; c.beginPath(); for (let k = 0; k < 10; k++) { const r = k % 2 ? 9 : 22, b = -Math.PI / 2 + (k * Math.PI) / 5; c.lineTo(Math.cos(b) * r, -th / 2 + 36 + Math.sin(b) * r); } c.closePath(); c.fill(); }
        const t = kd === 'jp' ? 'JP' : kd === 'small' ? '+10' : kd === 'up' ? 'UP' : 'はずれ', ty = kd === 'jp' ? 22 : 4; c.font = `900 ${kd === 'miss' ? 38 : kd === 'jp' ? 100 : 84}px ${F}`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.lineJoin = 'round';
        if (kd === 'jp') { const gg = c.createLinearGradient(0, ty - 44, 0, ty + 44); gg.addColorStop(0, '#ffe27a'); gg.addColorStop(1, '#e09200'); c.lineWidth = 12; c.strokeStyle = '#8a4a00'; c.strokeText(t, 0, ty); c.fillStyle = gg; c.fillText(t, 0, ty); }
        else if (kd === 'small' || kd === 'up') { c.lineWidth = 10; c.strokeStyle = kd === 'up' ? '#0e6a34' : '#b0105a'; c.strokeText(t, 0, ty); c.fillStyle = '#ffffff'; c.fillText(t, 0, ty); }
        else { c.fillStyle = '#a89cb4'; c.fillText(t, 0, ty); }
        c.restore();
      }
      c.filter = 'none';
      const sh = c.createLinearGradient(x0, 0, x0 + w, 0); sh.addColorStop(0, 'rgba(110,40,80,0.7)'); sh.addColorStop(0.2, 'rgba(255,255,255,0)'); sh.addColorStop(0.8, 'rgba(255,255,255,0)'); sh.addColorStop(1, 'rgba(110,40,80,0.7)'); c.fillStyle = sh; c.fillRect(x0, y, w, h);
      const hl = c.createLinearGradient(0, y, 0, y + h); hl.addColorStop(0, 'rgba(255,255,255,0.45)'); hl.addColorStop(0.16, 'rgba(255,255,255,0)'); hl.addColorStop(0.85, 'rgba(255,255,255,0)'); hl.addColorStop(1, 'rgba(110,40,80,0.25)'); c.fillStyle = hl; c.fillRect(x0, y, w, h); c.restore();
      const on = !reach || Math.floor(P.t * 10) % 2; c.lineWidth = 8; c.strokeStyle = on ? '#ff2a4a' : '#ffffff'; rr(cx0 - CW / 2 + 2, y - 6, CW - 4, h + 12, 20); c.stroke();
      for (const s of [-1, 1]) { const yy = s < 0 ? y - 8 : y + h + 8; c.fillStyle = '#ff2a4a'; c.beginPath(); c.moveTo(cx0, yy + s * 2); c.lineTo(cx0 - 16, yy - s * 16); c.lineTo(cx0 + 16, yy - s * 16); c.closePath(); c.fill(); }
    }
    // ジャックポット：大きな字
    if (jp) { const k = 1 + 0.06 * Math.sin(L.t * 10); c.save(); c.translate(cx0, 212); c.scale(k, k); c.font = `bold 118px ${F}`; c.textAlign = 'center'; c.textBaseline = 'middle'; const g = c.createLinearGradient(-300, 0, 300, 0); for (let i = 0; i <= 6; i++) g.addColorStop(i / 6, `hsl(${(i * 60 + L.t * 200) % 360},100%,55%)`); c.lineWidth = 16; c.strokeStyle = '#ffffff'; c.strokeText('JACKPOT!', 0, 4); c.fillStyle = g; c.fillText('JACKPOT!', 0, 4); c.restore(); }
    // 下：種類と保留
    c.font = `bold 26px ${F}`; c.textAlign = 'left'; c.textBaseline = 'middle'; c.fillStyle = '#ffffff'; rr(28, Hd - 64, 176, 40, 20); c.fill(); c.fillStyle = '#c0186a'; c.fillText(L.mode === 'slot' ? 'スロット' : L.stage === 2 ? 'ステージ 2' : 'ルーレット', 46, Hd - 44);
    c.fillStyle = '#ffffff'; rr(Wd - 230, Hd - 64, 202, 40, 20); c.fill(); c.fillStyle = '#c0186a'; c.fillText('保留', Wd - 216, Hd - 44); hold(Wd - 136, Hd - 44, 11);
    LTX.needsUpdate = true;
  }
  lotDraw();
  let acc = 0, warm = true;
  // はじめに押し台を 1 往復ぶん動かしてならす（開くたびにただでメダルが出ないように）
  // 12/11 軽くする：前にならした置き場所（arcade.pile1）があれば、それを並べて少しだけならす（スマホで開くのが 1 秒ほど速くなる）
  const PILE_K = 'arcade.pile1', pileSig = [W, FE, WB, PH, MAX].join(',');
  const pileIn = () => { const d = lsGet(PILE_K, null); if (!d || d.sig !== pileSig || !Array.isArray(d.m) || d.m.length < 60 || d.m.length > MAX || !d.m.every((a) => Array.isArray(a) && a.length === 6 && a.every(Number.isFinite))) return false;
    ms.length = 0; for (const [x, y, z, yaw, ax, az] of d.m) { const m = add(x, y, z); if (m) Object.assign(m, { yaw, ax, az }); }
    P.ph = d.ph; P.sw = d.sw; P.z = PZ0 + (PZ1 - PZ0) * (0.5 - 0.5 * Math.cos(P.ph)); P.x = SWAY * Math.sin(P.sw); return true; };
  const pileOut = () => { const r4 = (v) => Math.round(v * 1e4) / 1e4; lsSet(PILE_K, { sig: pileSig, ph: r4(P.ph % (Math.PI * 2)), sw: r4(P.sw % (Math.PI * 2)), m: ms.filter((m) => m.st === 'on' && !m.tw).map((m) => [r4(m.x), r4(m.y), r4(m.z), r4(m.yaw % 6.2832), r4(m.ax || 0), r4(m.az || 0)]) }); };
  { const n = pileIn() ? 30 : 240; for (let i = 0; i < n; i++) physics(1 / 60); }
  warm = false; pileOut();
  function update(dt) {
    S.cool = Math.max(0, S.cool - dt);
    // 出たメダルの「+N」はまとめて出す（文字が重ならないように）
    S.popT -= dt; if (S.popN && S.popT <= 0) { A.pop(`+${S.popN}`, new THREE.Vector3(0, 0.66, 0.8), '#ffe45a'); S.popN = 0; S.popT = 0.6; }
    S.slotT = (S.slotT || 0) + dt; S.slotX = (W - 0.12) * Math.sin(S.slotT * 1.9); slot.position.x = S.slotX; // 12/11 本人：発射口はいつも左右に動く（端でゆっくり・1 往復 約 3.3 秒）。押した時の位置で落ちる
    lotUpdate(dt); if (S.fever > 0) S.fever -= dt;
    towerStep(dt);
    // 塔が立ってから崩れて散るまで、カメラを塔に寄せる（塔が画面の高さの半分くらい）。抽選の間は画面と入賞口に寄せる。終わったら戻す
    { const k = T.st === 'stand' || (T.st === 'push' && T.t < 4.2) ? 1 : L.st === 'spin' && L.hot ? 2 : 0; if (k !== CK2) { CK2 = k; } const g = camGoal(k); let moved = false; for (let i = 0; i < 9; i++) { const d = g[i] - CC[i]; if (Math.abs(d) > 1e-4) { CC[i] += d * Math.min(1, dt * 1.8); moved = true; } else CC[i] = g[i]; } if (moved) camSet(); }
    acc += dt; while (acc >= 1 / 60) { physics(1 / 60); acc -= 1 / 60; }
    draw(); ballDraw(P.t);
  }
  draw();
  let camR = null, camA = 1, CK2 = 0;
  function camGoal(k) { // [中心 x,y,z, 幅, 高さ, 向き x,y,z の y] → 9 個
    if (k === 1) { const Ht = Math.max(10, T.H || 0) * MED.h; return [T.cx || 0, FY + PH + Ht * 0.5, T.cz || PZ1 + TW.lz, Ht * 2.1, Ht * 2.6, 0, 0.38, 1, 0]; }
    if (k === 2) return [0, 1.68, -0.6, 1.7, 1.55, 0, 0.42, 1, 0]; // 抽選の寄り：上の看板の字まで入る引き方（12/8 字の上が切れていた）
    return [0, 1.64, -0.45, 2.12, 2.1, 0, 0.55, 1, 0]; // 12/11 粗：スマホ縦で上の「のこり」の札が看板の飾りに重なった → 少し引いて上を空ける
  }
  const CC = camGoal(0);
  function camSet() { if (camR) fitCam(camR, camA, [CC[0], CC[1], CC[2]], CC[3], CC[4], [CC[5], CC[6], CC[7]]); }
  return {
    scene, S, ms, physics, P, ballOut, dropBall, balls, T, tower, L, lotIn, lotStart,
    view: (cam, aspect) => { camR = cam; camA = aspect; camSet(); },
    update, insert, tap() {}, busy: () => false,
    ctl(el) {
      el.innerHTML = '<button type="button" class="big" data-a="in">入れる</button>' +
        `<button type="button" class="big sub" data-a="ex"><img src="${COIN_URL}" alt="">${EXCHANGE.coins} で ${EXCHANGE.medals} 回</button>`;
      el.querySelector('[data-a="in"]').onclick = insert; el.querySelector('[data-a="ex"]').onclick = exchange;
    },
    key(e, down) {
      if (down && (e.key === ' ' || e.key === 'Enter')) { insert(); return true; }
      return false;
    },
    hud: () => (CK2 === 2 ? '' : `<span>のこり ${A.medals()} 回</span>`), // 抽選で寄っている間は札を出さない（大きくなった看板に重なる）
    start: () => A.say(A.medals() ? 'ねらった所で「入れる」' : `コイン ${EXCHANGE.coins} 枚で ${EXCHANGE.medals} 回あそべる`),
  };
}

// ---------- 画面 ----------
const CSS = `
.arc-go{position:absolute;left:50%;bottom:86px;transform:translateX(-50%);z-index:6;display:flex;align-items:center;gap:8px;padding:12px 30px;border:0;border-radius:999px;background:linear-gradient(#ff6fbc,#e0287f);color:#fff;font:900 18px/1 ${FONT};white-space:nowrap;box-shadow:0 5px 0 #8f1450,0 8px 18px rgba(0,0,0,.35);cursor:pointer}
.arc-go[hidden]{display:none}
.arc-go img{width:24px;height:24px;image-rendering:pixelated}
.arc{position:fixed;inset:0;z-index:3000;display:flex;flex-direction:column;background:linear-gradient(#bfe9ff 0%,#fff6e2 40%,#ffe4f0 100%);color:#5a3a1a;font:14px/1.2 ${FONT};user-select:none;-webkit-user-select:none;touch-action:manipulation}
.arc *{box-sizing:border-box}
.arc button{font:inherit;white-space:nowrap;border:0;border-radius:10px;cursor:pointer;color:#5a3a1a}
.arc button:disabled{opacity:.45;cursor:default}
.arc-top{display:flex;align-items:center;gap:8px;padding:8px 10px;white-space:nowrap}
.arc-ttl{flex:1;font-size:17px;font-weight:900;color:#e0287f;letter-spacing:.04em;overflow:hidden}
.arc-coin{display:flex;align-items:center;gap:4px;background:#fff;border-radius:999px;padding:3px 12px 3px 4px;font-weight:900;font-size:16px;box-shadow:inset 0 -2px 0 rgba(150,100,40,.25),0 1px 3px rgba(120,80,40,.25)}
.arc-coin img{width:26px;height:26px;image-rendering:pixelated}
.arc-x{width:38px;height:38px;background:#fff;font-size:20px;box-shadow:0 3px 0 #d8b98a}
.arc-snd{height:38px;padding:0 12px;margin-right:8px;border-radius:999px;background:#fff;color:#e0287f;font-weight:900;font-size:14px;white-space:nowrap;box-shadow:0 3px 0 #d8b98a}.arc-snd.off{color:#9a8aa0}
.arc-tabs{display:flex;gap:6px;padding:0 10px 8px}
.arc-tabs button{flex:1;min-width:0;padding:9px 2px;background:#fff;color:#a0607a;font-weight:800;box-shadow:0 3px 0 #e2c49a}
@media (max-width:600px){.arc-tabs:has(> :nth-child(5)){display:grid;grid-template-columns:repeat(3,minmax(0,1fr))}} /* 5 つの時、せまい画面は 3 つ・2 つの 2 段（字を切らない） */
.arc-tabs button.on{background:#ff5fb4;color:#fff;box-shadow:0 3px 0 #a0206a}
.arc-view{position:relative;flex:1;min-height:0;overflow:hidden}
.arc-view canvas{position:absolute;inset:0;display:block;width:100%;height:100%;touch-action:none}
.arc-hud{position:absolute;top:8px;left:50%;transform:translateX(-50%);display:flex;gap:8px;white-space:nowrap;pointer-events:none}
.arc-hud span{background:rgba(255,255,255,.92);color:#5a3a1a;box-shadow:0 2px 6px rgba(120,80,40,.3);padding:5px 12px;border-radius:999px;font-weight:900;font-size:15px}
.arc-hud:empty{display:none}
.arc-hud:empty + .arc-msg{top:8px}
.arc-msg{position:absolute;top:46px;left:50%;transform:translateX(-50%);background:#fff;color:#c0186a;box-shadow:0 0 0 4px rgba(255,120,190,.45),0 3px 8px rgba(120,80,40,.3);padding:7px 16px;border-radius:999px;white-space:nowrap;font-weight:800;font-size:15px;pointer-events:none}
.arc-msg:empty{display:none}
.arc-cam{position:absolute;right:8px;bottom:8px;height:44px;padding:0 14px;border-radius:999px;background:rgba(255,255,255,.95);color:#e0287f;font-weight:900;font-size:15px;white-space:nowrap;box-shadow:0 3px 0 #d8b98a}
.arc-cam[hidden]{display:none}
.arc.arc-in{position:relative;inset:auto;z-index:auto;background:none;font-size:14px}
.arc-in .arc-tabs{order:3;padding:8px 0 0}
.arc-in .arc-view{order:2;flex:none;height:min(66svh,560px);min-height:380px;border-radius:18px;box-shadow:0 6px 18px rgba(80,60,30,.18);background:#fff1d6}
.arc-in .arc-top{order:4;margin-top:8px;padding:8px 10px;background:#fff;border-radius:14px;box-shadow:0 2px 8px rgba(80,60,30,.12)}
.arc-in .arc-x{display:none}
.arc-in .arc-ttl{font-size:15px}
.arc-in .arc-sub{order:5;padding:8px 0 0}
.arc-in .arc-ctl{position:absolute;left:0;right:0;bottom:10px;min-height:0;padding:0 6px;pointer-events:none}
.arc-in .arc-ctl button{pointer-events:auto}
.arc-in .arc-view.g-medal .arc-msg{bottom:74px}
.arc-in .arc-cam{bottom:72px}
@media (max-width:600px){.arc-in .arc-view{height:62svh;min-height:360px;border-radius:14px}}
.arc-guest{margin:0;padding:40px 12px;text-align:center;font-weight:800;font-size:16px;background:#fff;border-radius:14px;white-space:nowrap}
.arc-view.g-medal .arc-msg{top:auto!important;bottom:10px}
.arc-pt{position:absolute;font-weight:900;font-size:22px;white-space:nowrap;pointer-events:none;text-shadow:0 2px 0 #000,0 0 6px rgba(0,0,0,.6);transform:translate(-50%,-50%)}
.arc-ctl{display:flex;justify-content:center;align-items:center;gap:6px;padding:8px 8px;min-height:66px}
.arc-ctl .pad{display:flex;align-items:center;justify-content:center;padding:0;width:46px;height:46px;flex:none;background:#fff;font-size:18px;box-shadow:0 4px 0 #d8b98a}
.arc-ctl .pad.on{transform:translateY(3px);box-shadow:0 1px 0 #d8b98a;background:#ffe08a}
.arc-ctl .big{display:flex;align-items:center;gap:6px;height:50px;padding:0 18px;margin-left:6px;color:#fff;background:linear-gradient(#ff6fbc,#e0287f);font-weight:900;font-size:17px;box-shadow:0 4px 0 #8f1450}
.arc-ctl .big.sub{background:linear-gradient(#ffd84a,#e8a10c);color:#5a3200;box-shadow:0 4px 0 #9a6400;padding:0 12px;font-size:15px}
@media (max-width:420px){.arc-ctl{gap:4px;padding:8px 4px}.arc-ctl .pad{width:40px}.arc-ctl .big{padding:0 12px;margin-left:2px}.arc-ctl .big.sub{padding:0 8px;font-size:13px;gap:3px}}
@media (max-width:420px){.arc-tabs{gap:4px;padding:0 8px 8px}.arc-tabs button{font-size:12px}}
.arc-ctl .big img{width:22px;height:22px;image-rendering:pixelated}
.arc-ctl .pad.rpad{width:calc(50% - 10px);max-width:260px;height:78px;font-size:32px;border-radius:18px} /* 島ダッシュの左右：親指で押しやすい大きさ */
.arc-ctl .pad.rpad:first-child{margin-right:auto}.arc-ctl .pad.rpad:last-child{margin-left:auto}
/* 12/10 本人「スマホを横向きにした時に操作ボタンを横向きに合わせる」：横向きのスマホは遊ぶ欄を画面の高さいっぱいにし、
   クレーンは矢印を左下に十字で（左手の親指）、「さげる」「1 枚で遊ぶ」を右下に（右手の親指）。見る向きのボタンは右上へ */
@media (orientation:landscape) and (max-height:500px){
.arc-in .arc-view{height:calc(100svh - 64px);min-height:0;scroll-margin-top:56px} /* 上の帯（町・年表…）の下に全部入る高さ */
.arc-in .arc-view.g-crane .arc-ctl{top:0;bottom:0;padding:0}
.arc-view.g-crane .arc-ctl .pad{position:absolute;width:48px;height:48px}
.arc-view.g-crane .arc-ctl .pad[data-d="-1,0"]{left:12px;bottom:62px}
.arc-view.g-crane .arc-ctl .pad[data-d="1,0"]{left:116px;bottom:62px}
.arc-view.g-crane .arc-ctl .pad[data-d="0,-1"]{left:64px;bottom:112px}
.arc-view.g-crane .arc-ctl .pad[data-d="0,1"]{left:64px;bottom:12px}
.arc-view.g-crane .arc-ctl .big{position:absolute;right:12px;bottom:40px;height:58px;margin:0;padding:0 20px}
.arc-in .arc-view.g-crane .arc-cam{top:8px;bottom:auto}
} /* 12/11 ここで閉じる（閉じ忘れで、下の .arc-sub・.arc-pop が横向きの時しか効いていなかった） */
.arc-sub{display:flex;gap:6px;padding:0 10px 10px}
.arc-sub button{flex:1;min-width:0;padding:9px 2px;background:#fff;font-size:13px;font-weight:700;box-shadow:0 3px 0 #e2c49a;white-space:nowrap}.arc-sub:has(> :nth-child(4)) button{font-size:12px;padding:9px 1px}
.arc-pop{position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);width:min(92%,420px);max-height:86%;overflow:auto;background:#fffaf0;color:#5a3a1a;border:2px solid #ff5fb4;border-radius:14px;padding:12px;box-shadow:0 10px 30px rgba(0,0,0,.5)}
.arc-pop h3{margin:0 0 8px;font-size:16px;white-space:nowrap}
.arc-pop .row{display:flex;align-items:center;gap:8px;padding:5px 2px;border-top:1px solid #f0dcc0;white-space:nowrap}
.arc-pop .row img{width:44px;height:44px;border-radius:8px;background:#fff0dc}
.arc-pop .row b{min-width:2.2em}
.arc-pop .grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(76px,1fr));gap:6px}
.arc-pop .cell{display:flex;flex-direction:column;align-items:center;gap:2px;background:#fff0dc;border-radius:10px;padding:5px 2px;white-space:nowrap;font-size:12px}
.arc-pop .cell img{width:56px;height:56px}
.arc-pop .muted{color:#9a7a5a;white-space:nowrap}
.arc-rk-hd{display:flex;align-items:center;gap:10px;margin:0 0 8px}.arc-rk-hd h3{margin:0}.arc-rk-hd .arc-rk-tabs{flex:1;margin:0}
.arc-rk-tabs,.arc-rk-games{display:flex;gap:6px;margin:0 0 8px}
.arc-rk-tabs button,.arc-rk-games button{flex:1;min-width:0;padding:7px 2px;background:#fff;font-weight:800;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;box-shadow:0 2px 0 #e2c49a}
.arc-rk-tabs button{font-size:14px}.arc-rk-games button{font-size:12px;padding:6px 1px}.arc-rk-games{gap:4px;flex-wrap:wrap}.arc-rk-games button{flex:1 1 auto;min-width:auto;padding:6px 4px;overflow:visible;text-overflow:clip}.arc-pop{z-index:20}
.arc-rk-tabs button.on,.arc-rk-games button.on{background:#ff5fb4;color:#fff;box-shadow:0 2px 0 #c23d86}
.arc-pop .arc-rk-row{padding:2px}.arc-pop:has(.arc-rk-hd) .close{margin-top:6px;padding:6px 26px}.arc-pop .arc-rk-row b{min-width:3.4em;white-space:nowrap}
.arc-pop .arc-rk-row .nm{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.arc-pop .arc-rk-row .sc{font-weight:800;white-space:nowrap}
.arc-pop .arc-rk-you{background:#fff0c8;border-radius:6px}
.arc-pop .arc-rk-me{margin-top:6px;border-top:2px dashed #e8c89a;background:#fff0c8;border-radius:0 0 6px 6px}
.arc-pop .arc-rk-note{margin:6px 0 0;font-size:12px;overflow:hidden;text-overflow:ellipsis}
.arc-pop .close{display:block;margin:10px auto 0;padding:8px 26px;background:#ffd84a;box-shadow:0 3px 0 #c99a1a}
/* 12/11 本人「遊ぶのレイアウトをきれいに・レスポンシブに」：遊ぶ欄の中（.arc-in）は 見出し → 台の切りかえ → 台 → 下のボタン の順。
   縦スマホ＝切りかえは横スクロールの 1 行・下のボタンは同じ幅の 2 列／タブレット・PC＝切りかえ 1 行に全部・下のボタン 1 行／
   横向きスマホ（高さが低い）＝台を左に大きく、切りかえと下のボタンを右に縦に並べる。押す所は 44px 以上・字は 1 行 */
.arc-in{--ar:var(--pl-r,16px);--ash:var(--pl-sh,0 2px 10px rgba(80,60,30,.12));gap:10px}
.arc-in .arc-top{order:1;margin:0;min-height:52px;padding:6px 8px 6px 14px;border-radius:var(--ar);box-shadow:var(--ash)}
.arc-in .arc-snd{margin-right:0;height:40px}
.arc-in .arc-tabs{order:2;display:flex!important;gap:8px;padding:2px 0 4px;overflow-x:auto;scrollbar-width:none;scroll-snap-type:x proximity;-webkit-overflow-scrolling:touch}
.arc-in .arc-tabs::-webkit-scrollbar{display:none}
.arc-in .arc-tabs button{flex:1 0 auto;min-width:88px;height:44px;padding:0 14px;font-size:14px;border-radius:999px;scroll-snap-align:start;box-shadow:0 2px 0 #e2c49a}
.arc-in .arc-tabs button.on{box-shadow:0 2px 0 #a0206a}
.arc-in .arc-view{order:3;border-radius:var(--ar);box-shadow:var(--ash)}
.arc-in .arc-sub{order:4;display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:8px;padding:0}
.arc-in .arc-sub button,.arc-in .arc-sub:has(> :nth-child(4)) button{min-height:44px;padding:0 6px;font-size:14px;border-radius:var(--pl-r-s,12px);box-shadow:0 2px 0 #e2c49a;overflow:hidden;text-overflow:ellipsis}
@media (max-width:480px){.arc-in .arc-tabs button{flex:0 0 auto}.arc-in .arc-sub{grid-template-columns:repeat(2,minmax(0,1fr))}}
@media (orientation:landscape) and (max-height:500px){
.arc.arc-in{display:grid;grid-template-columns:minmax(0,1fr) 228px;grid-template-rows:auto auto 1fr;grid-template-areas:"view top" "view tabs" "view sub";align-items:start}
.arc-in .arc-view{grid-area:view;height:calc(100svh - 72px)}
.arc-in .arc-top{grid-area:top;padding:6px 8px}.arc-in .arc-ttl{display:none}
.arc-in .arc-tabs{grid-area:tabs;display:grid!important;grid-template-columns:repeat(2,minmax(0,1fr));overflow:visible;padding:0}
.arc-in .arc-tabs button{min-width:0;width:100%;padding:0 4px;font-size:13px}
.arc-in .arc-sub{grid-area:sub;grid-template-columns:repeat(2,minmax(0,1fr))}
.arc-in .arc-sub button{font-size:12px;padding:0 4px}}
/* 12/11 本人「前みたいに並べて、押すとその画面に移る」：遊ぶ欄の中は 台の一覧（タイル）→ 台だけの画面（上に「ゲーセンにもどる」）。台の画面では切りかえタブを出さない */
.arc-in .arc-tabs{display:none!important}
.arc-back{display:inline-flex;align-items:center;gap:6px;align-self:flex-start;min-height:44px;margin:0;padding:0 14px 0 8px;border-radius:999px;background:transparent;color:var(--sub,#7a6a55);font-size:14px;font-weight:700;white-space:nowrap;box-shadow:none}
.arc-back:hover,.arc-back:focus-visible{background:rgba(0,0,0,.05);outline:none}
.arc.arc-in .arc-back{order:0;font-weight:700!important;color:#7a6a55}
.arc-list{display:none}
.arc-in.arc-listing>*{display:none!important}.arc-in.arc-listing>.arc-list{display:block!important}
.arc-in.arc-listing{display:block!important}
.arc-list h2{display:flex;align-items:center;gap:8px;margin:0 0 10px;font-size:18px;font-weight:900;color:var(--ink,#3a2a1a);white-space:nowrap}
.arc-grid{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:var(--pl-gap,12px)}
.arc-grid .phub-tile{min-height:96px;gap:8px;font-size:14px}

.arc-grid .phub-tile svg{width:30px;height:30px}
.arc-grid a.phub-tile{text-decoration:none;color:inherit} /* 12/20 コロコロタワー・島スロット・秘境ハンター（別のページへ行くタイル） */
@media (max-width:600px){.arc-grid{grid-template-columns:repeat(3,minmax(0,1fr))}}
@media (min-width:1000px){.arc-grid{grid-template-columns:repeat(5,minmax(0,170px))}}
body:has(#arcade:not([hidden]) .arc-in:not(.arc-listing)) .pinv-back{display:none}
@media (orientation:landscape) and (max-height:500px){
.arc.arc-in{grid-template-rows:auto auto 1fr;grid-template-areas:"view back" "view top" "view sub"}
.arc-in .arc-back{grid-area:back}
.arc-grid{grid-template-columns:repeat(5,minmax(0,1fr))}}
`;
let cssOn = false;
const addCss = () => { if (cssOn) return; cssOn = true; const s = document.createElement('style'); s.textContent = CSS; document.head.append(s); };

// 景品の小さな絵（その場で 3D から撮る）
let thumbR = null; const thumbC = {};
function thumb(P) {
  const key = P.k + P.col; if (thumbC[key]) return thumbC[key];
  try {
    if (!thumbR) { thumbR = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true }); thumbR.setSize(112, 112); thumbR.outputColorSpace = THREE.SRGBColorSpace; }
    const sc = new THREE.Scene(); sc.add(new THREE.HemisphereLight(0xffffff, 0x50406a, 1.6)); const d = new THREE.DirectionalLight(0xffffff, 1.8); d.position.set(1, 2, 3); sc.add(d);
    const full = PRIZES.find((q) => q.k === P.k && q.col === P.col) || PRIZES.find((q) => q.k === P.k) || PRIZES[0];
    const b = makePlush(full); b.g.rotation.y = -0.35; sc.add(b.g);
    const cam = new THREE.PerspectiveCamera(30, 1, 0.1, 10); cam.position.set(0, b.top * 0.62, 1.45); cam.lookAt(0, b.top * 0.48, 0);
    thumbR.render(sc, cam); return (thumbC[key] = thumbR.domElement.toDataURL());
  } catch (e) { return COIN_URL; }
}

const GAMES = [['crane', 'クレーン', craneGame], ['mole', 'もぐらたたき', moleGame], ['medal', 'メダルゲーム', medalGame], ['roulette', 'ルーレット', rouletteGame], ['runner', '島ダッシュ', runnerGame]];
const GICON = { crane: icon('claw-machine', { size: 30 }), mole: icon('hammer', { size: 30 }), medal: icon('coins', { size: 30 }), roulette: icon('dices', { size: 30 }), runner: icon('footprints', { size: 30 }) }; // ゲーセン一覧のタイルの絵
const RANK_NAME = { mole: 'もぐらたたき', runnerPt: '島ダッシュ' }, RANK_UNIT = { mole: '点', runnerPt: '点' }; // 島ダッシュは点（前の m の記録 runner は出さない）

// 「テスト +100 枚」（だれでもコインを増やせるので本番では出さない）：ローカル（localhost・127.0.0.1・file:）か ?test=1 の時だけ
const TEST_ADD = typeof location !== 'undefined' && (/^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname) || location.protocol === 'file:'); // 本番では出さない（管理者は opts.staff で出す）
// host を渡すと、その中（遊ぶのゲーセンタブ）で動かす。渡さなければ画面いっぱいに開く
export function openArcade(first = 'crane', opts = {}) {
  addCss();
  const host = opts.host || null, testOn = TEST_ADD || !!opts.staff; // テスト+100：手元か管理者だけ
  const el = document.createElement('div'); el.className = host ? 'arc arc-in' : 'arc';
  el.innerHTML = `<div class="arc-top"><span class="arc-ttl">ゲームセンター</span><span class="arc-coin" title="コイン"><img src="${COIN_URL}" alt="コイン"><b></b></span><button type="button" class="arc-snd" aria-label="音の切りかえ"></button><button type="button" class="arc-x" aria-label="閉じる">×</button></div>` +
    `<div class="arc-tabs">${GAMES.map(([k, n]) => `<button type="button" data-g="${k}">${n}</button>`).join('')}</div>` +
    (host ? `<button type="button" class="arc-back">${icon('arrow-left', { size: 18 })}<span>ゲーセンにもどる</span></button>` +
      `<div class="arc-list"><h2>${icon('gamepad-2', { size: 20 })}<span>ゲームセンター</span></h2><div class="arc-grid" role="list">${GAMES.map(([k, n]) => `<button type="button" class="phub-tile" role="listitem" data-pick="${k}">${GICON[k] || icon('gamepad-2', { size: 30 })}<span>${n}</span></button>`).join('')}${(opts.links || []).map(([href, ic, n]) => `<a class="phub-tile" role="listitem" href="${href}">${icon(ic, { size: 30 })}<span>${n}</span></a>`).join('')}</div></div>` : '') +
    '<div class="arc-view"><div class="arc-hud"></div><div class="arc-msg"></div><button type="button" class="arc-cam" hidden></button></div><div class="arc-ctl"></div>' +
    `<div class="arc-sub"><button type="button" data-s="prz"></button><button type="button" data-s="rank">ランキング</button>${testOn ? '<button type="button" data-s="add">テスト+100</button>' : ''}</div>`;
  (host || document.body).append(el);
  const $ = (s) => el.querySelector(s), view = $('.arc-view'), hudEl = $('.arc-hud'), msgEl = $('.arc-msg'), ctlEl = $('.arc-ctl');
  if (host) view.append(ctlEl); // タブの中では、釣りのボタンと同じく遊ぶ欄の下にのせる
  let icoin = null; // 島コイン（テスト）の時だけ：ルーレットの賭けと上の数
  if (opts.coin) { // 島コイン（テスト。js/play/coinpanel.js。数えるのは受け口）：ミッション・お仕事・使い道の欄を遊ぶ欄の上に重ねて開く
    const b = document.createElement('button'); b.type = 'button'; b.dataset.s = 'icoin'; b.textContent = 'コイン'; if (testOn) $('.arc-sub').prepend(b); // お仕事・お薬の欄：まだ本番に出さない（手元か管理者だけ）
    import('./coinpanel.js').then((m) => {
      const cl = (opts.coin.shared && opts.coin.shared(m)) || m.coinClient(opts.coin.config, opts.coin.W); // shared：遊ぶページのミッション・ガチャと同じ数
      let rhold = 0; // ルーレットの払い戻し（ボールが止まるまで数に出さない。下の hold＝止める とは別）
      icoin = api.coin = { // ルーレットは島コインで賭ける（止まる数は受け口が決める。js/play/roulette.js）
        have: () => Math.max(0, ((cl.S && cl.S.coin) || 0) - rhold), get max() { return (cl.S && cl.S.roulette.max) || 100; },
        async spin(bets) { const r = await cl.call({ t: 'roulette', bets }); rhold = r.spin.back; coinUi(); return r.spin; },
        done() { rhold = 0; coinUi(); },
        async plays() { await cl.call({ t: 'medal' }); coinUi(); return true; }, // コイン落としの回数（受け口の price.medal）
        async runner(run) { const r = await cl.call({ t: 'runner', ...run }); coinUi(); return r.runner; }, // 島ダッシュ：取ったコインをまとめて 1 回
      };
      cl.subs.push(() => coinUi()); cl.call().catch(() => {});
      b.onclick = () => { A.coinPanel = m.openCoinPanel(view, { ...opts.coin, client: cl, coinUrl: COIN_URL }); };
    });
  }
  // 軽くする（本番と同じ）：スマホは描く細かさを 1.5 倍まで・影はやわらかくしない PCF・シェーダーのエラー確かめは切る。影は frame() で 2 コマに 1 回
  const small = Math.min(innerWidth, innerHeight) < 700;
  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  renderer.debug.checkShaderErrors = false;
  renderer.setPixelRatio(Math.min(devicePixelRatio, small ? 1.5 : 2)); renderer.shadowMap.enabled = true; renderer.shadowMap.autoUpdate = false; renderer.shadowMap.type = small ? THREE.PCFShadowMap : THREE.PCFSoftShadowMap; renderer.outputColorSpace = THREE.SRGBColorSpace;
  view.prepend(renderer.domElement);
  const cam = new THREE.PerspectiveCamera(36, 1, 0.05, 60);
  let game = null, gkey = null, pop = null; const kept = {};
  let coinWas = null, coinSrc = null; const coinT0 = performance.now(); // ふえた時だけ、コインが散らばって上の表示に吸いこまれる（js/play/coinfx.js）
  const coinUi = () => { const v = icoin ? icoin.have() : wallet.get(); $('.arc-coin b').textContent = v; if (icoin) $('.arc-coin').title = 'コイン'; if (coinWas !== null && coinSrc === !!icoin && performance.now() - coinT0 > 2000 && v > coinWas) coinBurst($('.arc-coin'), v - coinWas, COIN_URL); coinWas = v; coinSrc = !!icoin; };
  const przUi = () => { $('[data-s="prz"]').textContent = `取ったもの ${prizeList.get().length}`; };
  const api = {
    luck: null,
    spend(k = 1) { const ok = wallet.spend(k); coinUi(); return ok; },
    medals: () => medals.get(), // コイン落としの のこり回数（localStorage の名前は前のまま）
    medalAdd(k) { medals.set(medals.get() + k); },
    coins: () => (icoin ? icoin.have() : wallet.get()),
    coinAdd(k) { wallet.add(k); coinUi(); },
    rank: addRank, coinUrl: COIN_URL,
    // 島ダッシュ：取ったコインを島コインに（受け口が 1 回・1 日の上限で数える。島コインのテストでない時は、この端末のテストのコインに同じ上限で）
    async payRun(run) {
      if (icoin) { const r = await icoin.runner(run); return r ? r.got : 0; }
      const R = coinCfg(null).runner, d = new Date().toDateString(), o = lsGet('arcade.runDay', {}), used = o.d === d ? o.n | 0 : 0;
      const got = Math.max(0, Math.min(run.coins, R.perRun, R.perDay - used)); lsSet('arcade.runDay', { d, n: used + got }); if (got) wallet.add(got); coinUi(); return got;
    },
    async payPlays(n) { if (icoin) return icoin.plays(); const ok = wallet.spend(n); coinUi(); return ok; },
    say(t) { msgEl.textContent = t || ''; },
    msgHas: (w) => msgEl.textContent.includes(w),
    ctlUi() { if (game) game.ctl(ctlEl); },
    reView() { resize(); },
    prize(p) { prizeList.add(p); przUi(); arcReport('crane', prizeN.add()); },
    best: (game, n) => arcReport(game, n), // ルーレットの 1 回の当たり など
    pop(text, v3, color) {
      const p = v3.clone().project(cam), d = document.createElement('div'); d.className = 'arc-pt'; d.textContent = text; d.style.color = color || '#fff';
      d.style.left = ((p.x * 0.5 + 0.5) * view.clientWidth) + 'px'; d.style.top = ((-p.y * 0.5 + 0.5) * view.clientHeight) + 'px'; view.append(d);
      const t0 = performance.now(); const step = () => { const k = (performance.now() - t0) / 700; d.style.transform = `translate(-50%,${-50 - k * 60}%)`; d.style.opacity = String(1 - Math.max(0, k - 0.5) * 2); if (k < 1) requestAnimationFrame(step); else d.remove(); }; requestAnimationFrame(step);
    },
  };
  function resize() { const w = view.clientWidth, h = view.clientHeight; renderer.setSize(w, h, false); cam.clearViewOffset(); if (game) game.view(cam, w / Math.max(1, h)); } // ずらし（ルーレットの setViewOffset）はほかの遊びに持ちこさない
  function setGame(k) {
    if (game && game.busy()) { api.say('いまの遊びが終わってから'); return; }
    if (game && game.leave) game.leave(); // 遊びをはなれる時の後かたづけ（ルーレットの賭けをもどす など）
    // 12/10 本人「コイン落としのメダルやボールの位置を、ほかの遊びに切りかえて戻っても そのままに」：コイン落としは作り直さず取っておく
    if (game) { if (gkey === 'medal') kept.medal = game; else game.scene.traverse((o) => { if (o.geometry) o.geometry.dispose(); }); }
    const G = GAMES.find((g) => g[0] === k) || GAMES[0]; gkey = G[0]; game = (gkey === 'medal' && kept.medal) || G[2](api);
    el.querySelectorAll('.arc-tabs button').forEach((b) => b.classList.toggle('on', b.dataset.g === gkey)); if (host) $('.arc-ttl').textContent = G[1]; // 遊ぶ欄の中は、見出しを台の名前に
    view.classList.toggle('g-medal', gkey === 'medal'); // メダルは看板と抽選画面が上にあるので、ひとことは下に出す
    renderer.domElement.style.touchAction = gkey === 'runner' ? 'pan-y' : ''; // 島ダッシュ：よこのスワイプで道を移る
    view.classList.toggle('g-crane', gkey === 'crane'); // スマホ横向きの時、クレーンの矢印は左手・「さげる」は右手に分ける
    camUi(); closePop(); resize(); game.ctl(ctlEl); api.say(''); game.start();
  }
  // 見る向きの切りかえ（クレーンだけ）：正面 ⇄ 真横
  const camBtn = $('.arc-cam');
  function camUi() { camBtn.hidden = !(game && game.sideView); if (game && game.C) camBtn.textContent = game.C.side ? '正面から見る' : '横から見る'; }
  camBtn.onclick = () => { if (!game || !game.sideView) return; game.sideView(); camUi(); resize(); };
  function closePop() { if (pop) { pop.remove(); pop = null; } }
  function showPop(html) { closePop(); pop = document.createElement('div'); pop.className = 'arc-pop'; pop.innerHTML = html + '<button type="button" class="close">閉じる</button>'; view.append(pop); pop.querySelector('.close').onclick = closePop; }
  function showPrizes() {
    const a = prizeList.get();
    if (!a.length) { showPop('<h3>取ったもの</h3><p class="muted">まだありません</p>'); return; }
    const cnt = {}; for (const p of a) { const k = p.k + '_' + p.col; (cnt[k] ||= { p, n: 0 }).n++; }
    showPop(`<h3>取ったもの（${a.length} こ）</h3><div class="grid">${Object.values(cnt).map(({ p, n }) => `<div class="cell"><img src="${thumb(p)}" alt=""><span>${p.name}${n > 1 ? ` ×${n}` : ''}</span></div>`).join('')}</div>`);
  }
  // ランキング：「みんな」（受け口の上位 10 人・台ごと）と「この端末」
  let rkTab = 'all', rkGame = 'mole', rkNo = 0;
  function showRank(tab = rkTab, g = rkGame) {
    rkTab = tab; rkGame = ARC_ALL[g] ? g : 'mole';
    const tabs = `<div class="arc-rk-tabs">${[['all', 'みんな'], ['dev', 'この端末']].map(([k, n]) => `<button type="button" data-rt="${k}"${k === rkTab ? ' class="on"' : ''}>${n}</button>`).join('')}</div>`;
    if (rkTab === 'dev') { showPop('<div class="arc-rk-hd"><h3>ランキング</h3>' + tabs + '</div>' + devRank()); bindRk(); return; }
    const games = `<div class="arc-rk-games">${ARC_ORDER.map((k) => `<button type="button" data-rg="${k}"${k === rkGame ? ' class="on"' : ''}>${ARC_ALL[k].short || ARC_ALL[k].name}</button>`).join('')}</div>`;
    showPop('<div class="arc-rk-hd"><h3>ランキング</h3>' + tabs + '</div>' + games + '<div class="arc-rk-body"><div class="row muted">読み込み中…</div></div>'); bindRk();
    const no = ++rkNo, game = rkGame;
    Promise.all([arcTop(game), rankDeps()]).then(async ([j, d]) => {
      if (no !== rkNo || !pop) return;
      const body = pop.querySelector('.arc-rk-body'); if (!body) return;
      if (!j) { body.innerHTML = '<div class="row muted">みんなのランキングは準備中です</div>'; return; }
      const esc = d ? d.Co.esc : String, vs = d ? await d.Co.load('villagers').catch(() => []) : [], by = Object.fromEntries((vs || []).map((x) => [x.key, x]));
      const W = d ? await d.Mi.whoami().catch(() => null) : null, me = W && W.villager, meStaff = !!(W && W.me && W.me.staff);
      const nameOf = (r) => (r.st ? 'admin' : (by[r.v] || {}).display || (me && r.v === me.key ? me.display : '') || '島の人');
      const isMe = (r) => !!me && (r.st ? meStaff : r.v === me.key);
      const U = ARC_ALL[game].unit, row = (r, i, cls = '') => `<div class="row arc-rk-row${cls}"><b>${i + 1} 位</b><span class="nm">${esc(nameOf(r))}</span><span class="sc">${r.s} ${U}</span></div>`;
      const top = j.top.slice(0, 10), mi = j.top.findIndex(isMe);
      let html = top.length ? top.map((r, i) => row(r, i, isMe(r) ? ' arc-rk-you' : '')).join('') : '<div class="row muted">まだだれもいません</div>';
      if (me && mi >= 10) html += row(j.top[mi], mi, ' arc-rk-me');
      else if (me && mi < 0) { const b = lsGet('arcade.sent', {})[game] || 0; if (b) html += `<div class="row arc-rk-row arc-rk-me"><b>${j.keep || 100} 位より下</b><span class="nm">${esc(nameOf({ v: me.key }))}</span><span class="sc">${b} ${U}</span></div>`; }
      body.innerHTML = html + `<p class="muted arc-rk-note">${ARC_NOTE[game]}（1 分ごとに新しくなります）</p>`;
    });
  }
  function bindRk() {
    pop.querySelectorAll('[data-rt]').forEach((b) => (b.onclick = () => showRank(b.dataset.rt, rkGame)));
    pop.querySelectorAll('[data-rg]').forEach((b) => (b.onclick = () => showRank('all', b.dataset.rg)));
  }
  function devRank() {
    const d2 = (t) => { const d = new Date(t); return `${d.getMonth() + 1}/${d.getDate()}`; };
    return ['mole', 'runnerPt'].map((g) => { const a = rankOf(g); return `<p class="muted" style="margin:10px 0 4px">${RANK_NAME[g]}</p>` + (a.length ? a.map((e, i) => `<div class="row"><b>${i + 1} 位</b><span>${e.s} ${RANK_UNIT[g]}</span><span class="muted">${d2(e.d)}</span></div>`).join('') : '<div class="row muted">まだありません</div>'); }).join('') +
      `<p class="muted" style="margin:10px 0 4px">クレーン</p><div class="row"><span>取ったもの ${prizeN.get()} こ</span></div>` +
      `<p class="muted" style="margin:10px 0 4px">メダルゲーム</p><div class="row"><span>のこり ${medals.get()} 回</span></div>`;
  }
  el.querySelectorAll('.arc-tabs button').forEach((b) => (b.onclick = () => setGame(b.dataset.g)));
  el.querySelector('[data-s="prz"]').onclick = showPrizes;
  el.querySelector('[data-s="rank"]').onclick = () => showRank();
  if (testOn) el.querySelector('[data-s="add"]').onclick = () => { wallet.add(100); coinUi(); api.say('テストのコインを 100 枚足しました'); };
  // タップ（もぐら）
  const rc = new THREE.Raycaster(), ndc = new THREE.Vector2();
  renderer.domElement.addEventListener('pointerdown', (e) => {
    if (pop || !game) return; const r = renderer.domElement.getBoundingClientRect(); swp = { x: e.clientX, y: e.clientY };
    ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1); rc.setFromCamera(ndc, cam); game.tap(rc.ray);
  });
  // スワイプ（島ダッシュ：左右で道を移る）
  let swp = null;
  // 指が動いている間に決める（ページのたての動きで pointerup が来ないことがあるので）。島ダッシュの間はよこの指の動きをページに渡さない（touch-action: pan-y）
  const swipeAt = (e, end) => { if (!swp || !game || !game.swipe) return; const dx = e.clientX - swp.x, dy = e.clientY - swp.y; if (Math.abs(dx) > 28 && Math.abs(dx) > Math.abs(dy) * 1.2) { game.swipe(dx, dy); swp = null; } else if (end) swp = null; };
  renderer.domElement.addEventListener('pointermove', (e) => swipeAt(e, false));
  renderer.domElement.addEventListener('pointerup', (e) => swipeAt(e, true));
  renderer.domElement.addEventListener('pointercancel', () => { swp = null; });
  // 島ダッシュ：ページを閉じる・ほかのアプリへ移る時も、そこまでを記録する（とりこぼさない）
  const onHide = () => { if (document.visibilityState === 'hidden' && game && game.pauseEnd) game.pauseEnd(); };
  document.addEventListener('visibilitychange', onHide); addEventListener('pagehide', onHide);
  const onKey = (e) => { if (game && game.key(e, e.type === 'keydown')) e.preventDefault(); };
  addEventListener('keydown', onKey); addEventListener('keyup', onKey);
  const ro = new ResizeObserver(resize); ro.observe(view);
  // 村の 3D は止めておく（重ならないし、軽くなる）
  const P = window.PLAY; const paused = !host && !!(P && P.renderer && P.frame); if (paused) P.renderer.setAnimationLoop(null); // タブの中の時は、遊ぶの方がタブで止める
  let last = performance.now(), hudTxt = null, fno = 0, offView = false;
  // 12/11 軽くする：遊ぶ欄が画面の外（下までスクロールした時など）にある間は描かない
  const io = typeof IntersectionObserver !== 'undefined' ? new IntersectionObserver((es) => { const o = offView; offView = !es[es.length - 1].isIntersecting; if (o && !offView) last = performance.now(); }) : null; if (io) io.observe(view);
  function frame(dtFix) {
    const now = performance.now(), dt = dtFix || Math.min(0.05, (now - last) / 1000); last = now;
    if (game) { game.update(dt); const h = game.hud(); if (h !== hudTxt) { hudEl.innerHTML = h; hudTxt = h; } renderer.shadowMap.needsUpdate = dtFix != null || (fno++ & 1) === 0; renderer.render(game.scene, cam); }
  }
  const A = { manual: false };
  let hold = false;
  let listing = false;
  renderer.setAnimationLoop(() => { if (!A.manual && !hold && !offView && !listing) frame(); });
  A.pause = (on) => { if (on && game && game.pauseEnd) game.pauseEnd(); hold = !!on; last = performance.now(); if (!on) resize(); }; // ほかのタブの間は止める
  function close() {
    if (game && game.busy() && !confirmClose()) return;
    if (game && game.leave) game.leave();
    renderer.setAnimationLoop(null); ro.disconnect(); if (io) io.disconnect(); removeEventListener('keydown', onKey); removeEventListener('keyup', onKey); document.removeEventListener('visibilitychange', onHide); removeEventListener('pagehide', onHide);
    renderer.dispose(); el.remove(); if (paused) P.renderer.setAnimationLoop(P.frame);
    window.ARCADE = null; if (A.onClose) A.onClose();
  }
  const confirmClose = () => true; // 遊んでいる途中でも閉じられる（使ったコインはもどらない）
  $('.arc-x').onclick = close;
  { const b = $('.arc-snd'), show = () => { b.textContent = soundOn() ? '音 ON' : '音 OFF'; b.classList.toggle('off', !soundOn()); }; show(); b.onclick = () => { setSound(!soundOn()); sfxUnlock(); show(); }; }
  // 台の一覧 ⇄ 台の画面（遊ぶ欄の中だけ）
  function showList() { if (game && game.busy()) { api.say('いまの遊びが終わってから'); return; } closePop(); listing = true; el.classList.add('arc-listing'); }
  function pick(k) { listing = false; el.classList.remove('arc-listing'); last = performance.now(); if (k !== gkey || !game) setGame(k); else resize(); }
  if (host) { $('.arc-back').onclick = showList; el.querySelectorAll('[data-pick]').forEach((b) => (b.onclick = () => pick(b.dataset.pick))); }
  coinUi(); przUi(); if (host && !first) { listing = true; el.classList.add('arc-listing'); } else setGame(first || 'crane');
  // 確かめ用（撮影の台本から動かす）
  Object.assign(A, { el, api, renderer, cam, close, setGame, showList, pick, frame, step: (dt) => frame(dt), showPrizes, showRank, closePop });
  Object.defineProperty(A, 'game', { get: () => game });
  window.ARCADE = A;
  return A;
}

// 村につなぐ：入口のまわり（x・z・半径 r）に村人がいる時だけ「あそぶ」を出す。返す関数を毎コマ、村人のいる所で呼ぶ
export function attachArcade({ x, z, r, parent }) {
  addCss();
  const host = parent || document.getElementById('stage') || document.body;
  const b = document.createElement('button'); b.type = 'button'; b.className = 'arc-go'; b.innerHTML = `<img src="${COIN_URL}" alt=""><span>あそぶ</span>`; b.hidden = true; host.append(b);
  let seen = 0, near = false, open = null;
  b.onclick = () => { if (open) return; b.hidden = true; open = openArcade(); open.onClose = () => { open = null; }; };
  setInterval(() => { if (!b.hidden && performance.now() - seen > 400) b.hidden = true; }, 200); // 村のタブを離れたら消す
  return (p) => {
    seen = performance.now();
    near = Math.hypot(p.x - x, p.z - z) < r;
    b.hidden = !near || !!open;
  };
}

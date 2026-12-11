// 島の新しい建物と村人の出来事（ためし・管理者だけ）。js/town.js が、管理者（W.me.staff）か手元（localhost）の時だけ読み込む。ほかの人には何も変わらない。
//   1. 建物：動画 minade5 の並び（video/p21/cap.cjs の PLAN と placed.json）をそのまま島の単位（1.9 倍）にして、1 つの通りごと空き地に置く。
//      板の通りの北に 警察署・歯医者さん・スーパー・映画館、そのうしろに広い遊園地（門から通りへ土の小道）。南に 犬猫カフェ・八百屋・はにわの銅像と田んぼ。
//      家・道・家並み・木・岩・池・水・動物に重ならない所をさがし、ほかの物は動かさない。当たりは window.TOWN.addSolid の円で。
//   2. 押すとカード：名前（格）・誰の案か・いいね数・今の長・出来事の記録・中のようす。遊園地は「入園 50 島コイン」（受け口の /play/coin に { t: 'park' }。その日 1 回）を払うと、観覧車などに乗った景色が見られる。
//   3. 出来事（js/townevents_rules.js：日付と村人から決まる。サーバーに書かない）：通りを歩いて来て（進む向きを向いて）建物の前で、建物に合った動き
//      （警察署で敬礼と手をふる・田んぼで稲刈り・スーパーと八百屋はかごを持つ ほか）。頭の上に吹き出し・前の看板に 1 行。
//   4. 遊園地ではいつも村人が遊ぶ：メリーゴーランドの馬にまたがって回る・コーヒーカップに座って回る・観覧車のゴンドラに座る（めり込まない大きさ・姿勢）。
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { CSS2DObject } from 'three/addons/renderers/CSS2DRenderer.js';
import { makeCharacter, animate, chibiOf, setTool } from './character.js';
import { skinSrc, skinSlim } from './common.js';
import { icon } from './icons.js';
import { whoami, api } from './mine.js';
import { hideDecoInVillage } from './village_top.js';
import { mergeStatic, movingParts } from './merge3d.js';
import { BLOCK, CHUNK } from './terrain_gen.js';
import { EV_BLDGS, eventsOn, bldgStatus, jstDate, evPeople, seeded } from './townevents_rules.js';

const PX = 1 / 16; // キャラの 1 ドット（js/character.js と同じ）
// ---------- 動画 minade5 の並び（遊びの村の単位 × 1.9 ＝ 島の単位） ----------
const VS = 1.9, ROAD = 2.0 * VS, MIDX = 92 * VS; // ROAD：通りのまん中から建物の正面まで。MIDX：並びの原点（通りのまん中あたり）
const PLAN = [
  { id: 'police', row: 'n', x: 71.5 }, { id: 'dentist', row: 'n', x: 78.6 }, { id: 'super', row: 'n', x: 91.8 }, { id: 'theater', row: 'n', x: 103.2 },
  { id: 'petcafe', row: 's', x: 71.5 }, { id: 'yaoya', row: 's', x: 78.8 }, { id: 'haniwa', row: 's', x: 85.0 },
  { id: 'park', big: true, cx: 88.0, front: -11.2, rot: 0 }, { id: 'paddy', big: true, cx: 104.0, front: 3.6, rot: Math.PI },
];
const STREET = { x0: 69.5 * VS - MIDX, x1: 114.5 * VS - MIDX, hw: 0.95 * VS }; // 板の通り（幅 3.6）
const LANE = 0.95; // 通りの上の歩く筋（北の建物へ行く人は -、南へは +。向かいの人とぶつからない）
const SPOT = 1.3;  // 建物の正面から人が立つ所まで（看板は 0.6）
const ACT = { police: 'salute', dentist: 'nod', super: 'basket', yaoya: 'basket', paddy: 'gather', park: 'wave', theater: 'talk', petcafe: 'wave', haniwa: 'bow' }; // 出来事の時の動き
// 遊園地の入園（受け口 tools/webhook/worker.mjs の PARK_PRICE と同じ数）。PARK：きょう払ったか・のこりの枚数（カードを開くたびに受け口へ 1 回聞く）
const PARK_PRICE = 50;
const PARK = { paid: false, coin: null, mode: '', err: '', W: null };
const isLocal = () => /^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname);
async function parkLoad() {
  try {
    const W = PARK.W = await whoami();
    if (W && W.mode === 'live') { const j = await api(W.config, '/play/coin'); PARK.mode = 'live'; PARK.paid = !!(j.day && j.day.park); PARK.coin = j.coin; PARK.err = ''; }
    else if (isLocal()) PARK.mode = 'local'; // 手元の見本：払うと、その画面の中だけ入園（どこにも送らない）
    else PARK.mode = 'none';
  } catch (e) { PARK.mode = 'live'; PARK.err = (e.body && e.body.error) || e.message || '入園券を確かめられませんでした'; }
}
const LOCK_SVG = '<svg class="tev-lock" viewBox="0 0 24 24" width="14" height="14" aria-hidden="true"><rect x="5" y="11" width="14" height="10" rx="2" fill="currentColor"/><path d="M8 11V8a4 4 0 0 1 8 0v3" fill="none" stroke="currentColor" stroke-width="2.4"/></svg>';
const FACE_IN = new Set(['paddy', 'haniwa']); // 田んぼ（稲を刈る）・銅像（おじぎ）は建物の方を向く
const INSIDE = {
  police: '受付と相談の窓口・2 階に通信室',
  dentist: '診察いす 2 台・明るい待合室',
  super: '野菜・パン・牛乳の棚とレジ 3 台',
  park: '観覧車・メリーゴーランド・コーヒーカップ',
  paddy: 'あぜで分けた田 4 枚・かかし・納屋',
  theater: 'スクリーン 1 つ・赤いいす・売店',
  petcafe: '犬と猫がくつろぐ部屋・カウンター',
  yaoya: '店先に野菜と果物のかご・はかり',
  haniwa: 'ブロックのちびはにわ・石の台',
};
const CSS = `.tev-bub{font:800 13px/1.4"BIZ UDPGothic","Yu Gothic",sans-serif;color:#3a2a1a;background:#fffdf4;border:2px solid #6a4e2a;border-radius:12px;padding:3px 9px;white-space:nowrap;pointer-events:none;position:relative;box-shadow:0 2px 5px rgba(0,0,0,.25)}
.tev-bub::after{content:"";position:absolute;left:50%;bottom:-7px;margin-left:-6px;border:6px solid transparent;border-top-color:#6a4e2a;border-bottom:0}
.tev-sign{font:800 12px/1.5"BIZ UDPGothic","Yu Gothic",sans-serif;color:#fff8e2;background:#7a4e22;border:2px solid #4a2e12;border-radius:6px;padding:3px 8px;white-space:nowrap;pointer-events:none;max-width:min(360px,86vw);overflow:hidden;text-overflow:ellipsis;box-shadow:0 2px 6px rgba(0,0,0,.3)}
.tevcard{position:fixed;inset:0;z-index:1000;display:flex;align-items:center;justify-content:center;background:rgba(24,18,10,.45)}
.tevcard *{box-sizing:border-box}
.tev-box{width:min(460px,calc(100vw - 16px));max-height:calc(100dvh - 16px);display:flex;flex-direction:column;background:#fffaf0;border-radius:16px;overflow:hidden;box-shadow:0 8px 28px rgba(0,0,0,.35);font:700 14px/1.45 "BIZ UDPGothic","Yu Gothic",sans-serif;color:#3a2a1a}
.tev-top{display:flex;align-items:center;gap:8px;padding:6px 6px 6px 14px;white-space:nowrap}
.tev-top b{font:900 18px/1.2 "BIZ UDPGothic","Yu Gothic",sans-serif;flex:none}.tev-top span{flex:1;min-width:0;overflow:hidden;font-size:12px;color:#8a7a66}
.tev-close{flex:none;width:40px;height:40px;border:0;border-radius:12px;background:#efe4d0;color:#5a4630;display:flex;align-items:center;justify-content:center;cursor:pointer}
.tev-view{position:relative;flex:none;height:min(260px,32dvh);background:#a9d8f2;touch-action:none;cursor:grab}
.tev-rides{display:flex;gap:6px;padding:8px 10px 0}
.tev-rides button{flex:1 1 0;min-width:0;height:36px;border:0;border-radius:10px;background:#efe4d0;color:#6a5236;font:800 13px/1 "BIZ UDPGothic","Yu Gothic",sans-serif;white-space:nowrap;cursor:pointer;box-shadow:inset 0 -3px 0 rgba(0,0,0,.12);overflow:hidden}
.tev-rides button[aria-pressed="true"]{background:#d84a3a;color:#fff}.tev-rides button.locked{background:#e4ddd0;color:#9a8a76;cursor:not-allowed}.tev-lock{vertical-align:-2px;margin-right:3px}.tev-pay{flex:none;height:30px;padding:0 12px;border:0;border-radius:9px;font:800 13px/1 "BIZ UDPGothic","Yu Gothic",sans-serif;white-space:nowrap;cursor:pointer;box-shadow:inset 0 -3px 0 rgba(0,0,0,.14)}.tev-pay.yes{background:#f2a226;color:#fff}.tev-pay.no{background:#efe4d0;color:#6a5236}.tev-payrow{min-height:32px}
.tev-rows{padding:8px 12px 12px;display:flex;flex-direction:column;gap:4px;overflow-y:auto;min-height:0}
.tev-row{display:flex;align-items:center;gap:8px;white-space:nowrap;min-width:0}
.tev-row i{flex:none;font-style:normal;font-size:12px;padding:1px 8px;border-radius:9px;background:#efe4d0;color:#6a5236}
.tev-row i.coin{background:#fff0c8;color:#8a5a00}.tev-row i.log{background:#e2ecf8;color:#3a5a8a}.tev-row i.up{background:#fde3c0;color:#a0561c}.tev-row i.in{background:#dcefd8;color:#3a7a3a}
.tev-row span{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;line-height:1.5;padding-bottom:3px;margin-bottom:-3px}
@media (max-width:400px){.tev-sign{font-size:11px;padding:2px 6px}.tev-bub{font-size:12px}.tev-box{font-size:13px}.tev-top b{font-size:17px}.tev-row{gap:6px}.tev-row i{font-size:11px;padding:1px 6px}.tev-rides button{font-size:12px}}`;
function addCss() { if (document.getElementById('tev-css')) return; const s = document.createElement('style'); s.id = 'tev-css'; s.textContent = CSS; document.head.append(s); }
// 1 行に収める：はみ出す時は字を少しずつ小さく（10px まで）
function fitLine(el, min = 10) { let fs = parseFloat(getComputedStyle(el).fontSize) || 14; while (el.scrollWidth > el.clientWidth + 0.5 && fs > min) { fs -= 0.5; el.style.fontSize = fs + 'px'; } if (el.scrollWidth <= el.clientWidth + 0.5) el.style.overflow = 'visible'; } // 収まったら切らない（_ の下がけずれない）

// ---------- 置く所をさがす ----------
// 回した長方形（まん中 x,z・向き ry・模型の座標の x0..x1, z0..z1）の上の点
function rectPts(x, z, ry, r, step = 1.6) {
  const c = Math.cos(ry), s = Math.sin(ry), out = [];
  const nx = Math.max(1, Math.ceil((r.x1 - r.x0) / step)), nz = Math.max(1, Math.ceil((r.z1 - r.z0) / step));
  for (let i = 0; i <= nx; i++) for (let j = 0; j <= nz; j++) { const lx = r.x0 + (r.x1 - r.x0) * i / nx, lz = r.z0 + (r.z1 - r.z0) * j / nz; out.push([x + lx * c + lz * s, z - lx * s + lz * c]); }
  return out;
}
const toLocal = (P, wx, wz) => { const dx = wx - P.x, dz = wz - P.z, c = Math.cos(P.ry), s = Math.sin(P.ry); return [dx * c - dz * s, dx * s + dz * c]; };
const W2L = (P, lx, lz) => { const c = Math.cos(P.ry), s = Math.sin(P.ry); return { x: P.x + lx * c + lz * s, z: P.z - lx * s + lz * c }; }; // 模型の座標 → 世界
const inBox = (r, lx, lz, m = 0) => lx > r.x0 - m && lx < r.x1 + m && lz > r.z0 - m && lz < r.z1 + m;
const B2C = (B, bx, bz) => { const c = Math.cos(B.rot), s = Math.sin(B.rot); return { x: B.lx + bx * c + bz * s, z: B.lz - bx * s + bz * c }; }; // 建物の座標 → 並びの座標

// 並び（並びの座標：x が通りに沿う向き・z が通りを横切る向き。北の列は z が負）を動画と同じ決め方で作る
function layout(MKS) {
  const L = [];
  for (const p of PLAN) {
    const g = MKS[p.id](); g.updateMatrixWorld(true);
    const b = new THREE.Box3().setFromObject(g);
    const rot = p.big ? p.rot : p.row === 'n' ? 0 : Math.PI, flip = rot !== 0;
    const rx0 = flip ? -b.max.x : b.min.x, rz0 = flip ? -b.max.z : b.min.z, rz1 = flip ? -b.min.z : b.max.z;
    let x, z;
    if (p.big) { x = p.cx * VS; z = rot === 0 ? p.front * VS - rz1 : p.front * VS - rz0; } // 大きい物は決まった中心と正面
    else { x = p.x * VS - rx0; z = p.row === 'n' ? -ROAD - rz1 : ROAD - rz0; }         // 通りの両がわ：左のはしと正面をそろえる
    const B = { id: p.id, g, lx: x - MIDX, lz: z, rot, row: p.row || (rot === 0 ? 'n' : 's'), body: { x0: b.min.x, x1: b.max.x, z0: b.min.z, z1: b.max.z }, top: b.max.y };
    const cx = (B.body.x0 + B.body.x1) / 2;
    B.spotX = p.id === 'park' ? 0 : cx; // 人が立つ所（正面の前）。遊園地は門の前
    B.signAt = p.id === 'park' ? [10.5, B.body.z1 + 0.6] : B.body.x1 - cx >= 3.4 ? [cx + 2.7, B.body.z1 + 0.6] : [B.body.x0 - 0.9, B.body.z1 - 0.6]; // 看板：正面の右（せまい銅像は横）
    const a = B2C(B, B.body.x0, B.body.z0), c2 = B2C(B, B.body.x1, B.body.z1);
    B.cbox = { x0: Math.min(a.x, c2.x), x1: Math.max(a.x, c2.x), z0: Math.min(a.z, c2.z), z1: Math.max(a.z, c2.z) }; // 並びの座標の箱
    L.push(B);
  }
  // 土の小道：遊園地の門から通りへ・田んぼと各建物の入口から通りへ
  const paths = [];
  for (const B of L) {
    const f = B2C(B, B.spotX, B.body.z1), w = B.id === 'park' ? 1.9 : 0.8;
    const zEdge = f.z < 0 ? -STREET.hw : STREET.hw;
    paths.push({ x0: f.x - w, x1: f.x + w, z0: Math.min(f.z, zEdge), z1: Math.max(f.z, zEdge) });
  }
  // 空いているか確かめる四角（並びの座標）：建物＋まわり 0.8・通り・小道・遊園地と田んぼの前
  const pk = L.find((b) => b.id === 'park'), pd = L.find((b) => b.id === 'paddy');
  const checks = [...L.map((b) => ({ x0: b.cbox.x0 - 0.8, x1: b.cbox.x1 + 0.8, z0: b.cbox.z0 - 0.8, z1: b.cbox.z1 + 0.8 })),
    { x0: STREET.x0, x1: STREET.x1, z0: -ROAD, z1: ROAD }, ...paths,
    { x0: pk.cbox.x0, x1: pk.cbox.x1, z0: pk.cbox.z1, z1: pk.cbox.z1 + 2.2 }, { x0: pd.cbox.x0, x1: pd.cbox.x1, z0: ROAD, z1: pd.cbox.z0 }];
  return { L, paths, checks };
}

let MK = null;
async function makers() {
  if (MK) return MK;
  const [A, B] = await Promise.all([import('./townev_models_a.js'), import('./townev_models_b.js')]);
  MK = { dentist: A.makeDentist, super: A.makeSuper, park: A.makePark, paddy: A.makePaddy, police: B.makePolice, theater: B.makeTheater, petcafe: B.makePetCafe, yaoya: B.makeGreengrocer, haniwa: B.makeHaniwaL };
  return MK;
}

// 村人（背 3.8）
const holderOf = (v, s = 1.9) => { const h = new THREE.Group(); h.scale.setScalar(s); const m = makeCharacter(skinSrc(v), { slim: skinSlim(v), chibi: chibiOf(v) }); Object.assign(h.userData, m.userData); h.add(m); h.traverse((o) => { if (o.isMesh) o.castShadow = true; }); return h; };
const hipOf = (h) => h.userData.parts.rleg.position.y; // 脚の付け根の高さ（キャラの単位）

// ---------- 乗り物に乗る ----------
// 馬：またがる（脚を馬の胴の両がわへ開く。馬の胴・くらの幅 ±0.25 に当たらない所から下ろす）・両手は前の柱へ
// カップ：カップの中に座って脚を前へ（床に当たらない角度）。手は体の横
// ゴンドラ：床に座って脚をまっすぐ前へ。手はひざの上
function ridePose(h, kind, t) {
  animate(h, 'idle', t);
  const P = h.userData.parts;
  if (kind === 'merry') {
    P.rleg.position.x = -5 * PX; P.lleg.position.x = 5 * PX;
    P.rleg.rotation.set(-0.3, 0, -0.6); P.lleg.rotation.set(-0.3, 0, 0.6);
    P.rarm.rotation.set(-0.95, 0, 0.1); P.larm.rotation.set(-0.95, 0, -0.1);
    P.head.rotation.y = Math.sin(t * 0.9 + h.userData.seed * 6) * 0.25;
  } else if (kind === 'cups') {
    P.rleg.rotation.set(-1.05, 0, -0.03); P.lleg.rotation.set(-1.05, 0, 0.03);
    P.rarm.rotation.set(-0.3, 0, 0); P.larm.rotation.set(-0.3, 0, 0);
    P.head.rotation.x = -0.12;
  } else {
    P.rleg.rotation.set(-1.55, 0, 0); P.lleg.rotation.set(-1.55, 0, 0);
    P.rarm.rotation.set(-0.7, 0, 0); P.larm.rotation.set(-0.7, 0, 0);
    P.head.rotation.y = Math.sin(t * 0.5 + h.userData.seed * 6) * 0.4;
  }
}
// 遊園地の模型（userData.rides）に村人を乗せる。skip：カードの「乗る」景色に使う席（0 番）はあける
function seatRiders(g, people) {
  const RD = g.userData.rides; if (!RD || !people.length) return [];
  const out = []; let k = 0;
  const put = (par, kind, x, yOf, z, ry, sc) => { const h = holderOf(people[k++ % people.length], sc); h.position.set(x, yOf(hipOf(h) * 1.9), z); h.rotation.y = ry; par.add(h); out.push({ h, kind }); ridePose(h, kind, 0); };
  for (const i of [2, 3, 5, 6]) if (RD.merry.hg[i]) put(RD.merry.hg[i], 'merry', 0, (hp) => 2.02 - hp, -0.1, 0, 1.9);               // くら（馬 1.9 倍で上 1.9・幅 ±0.38）の 0.12 上に腰
  for (const i of [1, 2, 3]) if (RD.cups.cp[i]) put(RD.cups.cp[i], 'cups', 0, (hp) => (1.45 - hp) / 1.5, -0.7 / 1.5, 0, 1.9 / 1.5); // カップは 1.5 倍の中なので割る
  for (const i of [2, 4, 6, 8, 10]) if (RD.wheel.gp[i]) put(RD.wheel.gp[i], 'wheel', -0.82, (hp) => -3.94 - hp, 0, Math.PI / 2, 1.9); // 床 -4.22 の上に腰
  return out;
}

// ---------- 出来事の時の動き ----------
const _down = new THREE.Vector3(0, -1, 0), _sal = new THREE.Vector3(0.14, 0.74, 0.62).normalize();
function actPose(ch, kind, t) {
  if (kind === 'salute') { // 敬礼（3.5 秒）→ 手をふる（2.5 秒）
    const c = t % 6;
    if (c < 3.5) { animate(ch, 'idle', t); const P = ch.userData.parts; P.rarm.quaternion.setFromUnitVectors(_down, _sal); P.head.rotation.set(-0.05, 0, 0); } // 右手の先をひたいの前へ
    else animate(ch, 'wave', t, (c - 3.5) / 2.5);
  } else if (kind === 'wave' || kind === 'bow' || kind === 'nod') animate(ch, kind, t, (t % 2.8) / 2.8);
  else if (kind === 'gather') animate(ch, 'gather', t); // しゃがんで稲を刈る
  else animate(ch, 'talk', t);
}

export async function startTownEvents({ VT, world, villagers }) {
  const T = window.TOWN; if (!T || !T.scene || T.events) return null;
  T.events = { pending: true };
  addCss();
  const MKS = await makers();
  const scene = T.scene, camera = T.camera, C = VT ? VT.center : (world.square || { x: 0, z: 0 });
  // 木の葉の広さ（幹の当たりだけでは葉が屋根にかかる）
  const trees = (world.trees || []).filter((t) => t.state !== 'stump' && !t.gone), grid = new Map(), GS = 8;
  for (const t of trees) { const k = Math.floor(t.x / GS) + ',' + Math.floor(t.z / GS); if (!grid.has(k)) grid.set(k, []); grid.get(k).push(t); }
  // 地形の見た目だけの森の木・岩（js/terrain_gen.js の chunkObjects。チャンクごとに覚えておく）
  const TG = T.terrainGen, CH = BLOCK * CHUNK, chunkC = new Map();
  const chunkOf = (ci, cj) => { const k = ci + ',' + cj; if (!chunkC.has(k)) { let o = { trees: [], rocks: [] }; try { o = TG ? TG.chunkObjects(ci, cj) : o; } catch (e) { /* なければ無し */ } chunkC.set(k, o); } return chunkC.get(k); };
  const nearTree = (x, z, forestOk) => {
    const gx = Math.floor(x / GS), gz = Math.floor(z / GS);
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (const t of grid.get((gx + i) + ',' + (gz + j)) || []) if (Math.hypot(t.x - x, t.z - z) < 2.9 * (t.size || 1) + 0.6) return true;
    if (forestOk) return false; // 見た目だけの森は、そこだけ描かないことにする（通りごと入る空き地がない時）
    const ci = Math.floor(x / CH), cj = Math.floor(z / CH);
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) {
      const o = chunkOf(ci + i, cj + j);
      for (const t of o.trees) if (Math.abs(t.x - x) < 8 && Math.abs(t.z - z) < 8 && Math.hypot(t.x - x, t.z - z) < 2.9 * (t.size || 1) + 0.6) return true;
      for (const r of o.rocks) if (Math.abs(r.x - x) < 4 && Math.abs(r.z - z) < 4 && Math.hypot(r.x - x, r.z - z) < BLOCK * 1.5 + 0.6) return true;
    }
    return false;
  };
  const bushes = Array.isArray(world.bushes) ? world.bushes : [];
  // 動物（今いる所・歩き始めの所）の上には置かない
  const ani = (T.animals || []).flatMap((A) => [A.o && A.o.position, A.a]).filter(Boolean);
  const okPt = (x, z, fo) => T.spotFree(x, z) && !ani.some((q) => Math.abs(q.x - x) < 2.2 && Math.abs(q.z - z) < 2.2) && !(VT && VT.covered(x, z, 3)) && !nearTree(x, z, fo) && !bushes.some((b) => Math.hypot(b.x - x, b.z - z) < 1.6);

  // ---------- 通りごと 1 か所に置く（動画の並びのまま。向きは 90 度ずつ） ----------
  const LY = layout(MKS);
  const ptsAt = (step) => LY.checks.flatMap((r) => rectPts(0, 0, 0, r, step));
  const fine = ptsAt(1.6), coarse = ptsAt(9);
  const CW = (A, lx, lz) => { const c = Math.cos(A.ry), s = Math.sin(A.ry); return { x: A.x + lx * c + lz * s, z: A.z - lx * s + lz * c }; }; // 並びの座標 → 世界
  const fitsAt = (A, pts, fo) => pts.every(([lx, lz]) => { const q = CW(A, lx, lz); return okPt(q.x, q.z, fo); });
  let A = null;
  for (const fo of [false, true]) for (let r = 40; r < (fo ? 260 : 360) && !A; r += 4) { // まず森にかからない所、なければ見た目だけの森を空けて（村に近い所）
    const n = Math.max(24, Math.floor(Math.PI * 2 * r / 6));
    for (let k = 0; k < n && !A; k++) {
      const a = (k / n) * Math.PI * 2 + r * 0.37, x = C.x + Math.cos(a) * r, z = C.z + Math.sin(a) * r;
      // 向き：通りの西のはし（警察署の方）が村の方を向く順に試す
      const rots = [0, 1, 2, 3].map((i) => i * Math.PI / 2).sort((p, q) => { const d = (ry) => -(-Math.cos(ry) * (C.x - x) + Math.sin(ry) * (C.z - z)); return d(p) - d(q); });
      for (const ry of rots) { const cand = { x, z, ry }; if (fitsAt(cand, coarse, fo) && fitsAt(cand, fine, fo)) { A = { ...cand, fo }; break; } }
    }
  }
  if (!A) { console.warn('新しい建物：通りを置く所がない'); T.events = null; return null; }
  const out = [];
  for (const B of LY.L) {
    const w = CW(A, B.lx, B.lz), ry = A.ry + B.rot;
    B.g.position.set(w.x, 0, w.z); B.g.rotation.y = ry; scene.add(B.g); B.g.updateMatrixWorld(true);
    B.g.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
    // 動かない部品をまとめて描く（建物 9 つで 4000 回ほど描いていた）。動く乗り物（update で動く物）は、その中だけでまとめる（js/merge3d.js）
    mergeStatic(B.g, { owners: B.g.userData.update ? movingParts(B.g, B.g.userData.update) : null });
    const P = { ...B, x: w.x, z: w.z, ry };
    out.push(P);
    // 当たり：建物の四角を円でおおう（人が通りぬけない）
    const bw = P.body.x1 - P.body.x0, bd = P.body.z1 - P.body.z0, r0 = Math.max(0.6, Math.min(2.5, Math.min(bw, bd) / 2));
    const nx = Math.max(1, Math.ceil(bw / (r0 * 1.4))), nz = Math.max(1, Math.ceil(bd / (r0 * 1.4))), cw = bw / nx, cd = bd / nz, rr = Math.hypot(cw, cd) / 2;
    for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) { const q = W2L(P, P.body.x0 + (i + 0.5) * cw, P.body.z0 + (j + 0.5) * cd); T.addSolid(q.x, q.z, rr); }
  }
  // 板の通り・土の小道（地面から 0.03。人の足はその上）
  const ground = new THREE.Group(); ground.position.set(A.x, 0, A.z); ground.rotation.y = A.ry; scene.add(ground);
  {
    const PW = 0.9, n = Math.floor((STREET.x1 - STREET.x0) / (PW + 0.06));
    const pm = new THREE.MeshLambertMaterial({ color: 0xffffff, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
    const im = new THREE.InstancedMesh(new THREE.BoxGeometry(PW, 0.03, STREET.hw * 2), pm, n); im.receiveShadow = true;
    const m4 = new THREE.Matrix4(), col = new THREE.Color(), cols = [0xa8764a, 0x9a6a40, 0xb07e50];
    for (let i = 0; i < n; i++) { m4.makeTranslation(STREET.x0 + (i + 0.5) * (PW + 0.06), 0.015, 0); im.setMatrixAt(i, m4); im.setColorAt(i, col.setHex(cols[(i * 7) % 3])); }
    ground.add(im);
    const edge = new THREE.MeshLambertMaterial({ color: 0x6a4a2a, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 });
    for (const s of [-1, 1]) { const e = new THREE.Mesh(new THREE.BoxGeometry(STREET.x1 - STREET.x0, 0.035, 0.16), edge); e.position.set((STREET.x0 + STREET.x1) / 2, 0.0175, s * (STREET.hw - 0.08)); e.receiveShadow = true; ground.add(e); }
    const dirt = new THREE.MeshLambertMaterial({ color: 0xb08a5a, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 });
    for (const p of LY.paths) { const m = new THREE.Mesh(new THREE.BoxGeometry(p.x1 - p.x0, 0.025, p.z1 - p.z0), dirt); m.position.set((p.x0 + p.x1) / 2, 0.0125, (p.z0 + p.z1) / 2); m.receiveShadow = true; ground.add(m); }
  }
  // 並びの中か（並びの座標の四角＋m）
  const toCl = (x, z) => { const dx = x - A.x, dz = z - A.z, c = Math.cos(A.ry), s = Math.sin(A.ry); return [dx * c - dz * s, dx * s + dz * c]; };
  const inCl = (x, z, m) => { const [lx, lz] = toCl(x, z); return LY.checks.some((r) => inBox(r, lx, lz, m)); };
  // 敷地と、葉がかかるまわり 3.2 の見た目だけの森の木・岩は描かない（管理者の画面だけ。world.json・地形は変えない）
  if (T.terrain && T.terrain.dropObjects) T.terrain.dropObjects((x, z) => inCl(x, z, 3.2));
  // 草花（見た目だけ）が床・通りをつきぬけないよう隠す
  if (T.decoInst) hideDecoInVillage(T.decoInst, { covered: (x, z, m) => inCl(x, z, (m || 0) + 0.3) });

  const today = jstDate();
  const ST = bldgStatus(today, villagers);
  const byKey = new Map((villagers || []).map((v) => [v.key, v]));
  // 名札・看板（2 本の柱と板。正面の右。通りの手前の草の上）
  for (const P of out) {
    const el = document.createElement('div'); el.className = 'btag gardentag'; el.textContent = ST[P.id].name;
    const tag = new CSS2DObject(el); tag.position.set(0, P.top + 0.9, 0); P.g.add(tag); P.tagEl = el;
    const [sx, sz] = P.signAt;
    const sg = new THREE.Group(); sg.position.set(sx, 0, sz); P.g.add(sg);
    const wood = new THREE.MeshLambertMaterial({ color: 0x7a5a3a }), board = new THREE.MeshLambertMaterial({ color: 0xc89c64 });
    for (const k of [-1, 1]) { const p = new THREE.Mesh(new THREE.BoxGeometry(0.14, 1.55, 0.14), wood); p.position.set(k * 0.62, 0.775, 0); p.castShadow = true; sg.add(p); }
    const bd = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.8, 0.1), board); bd.position.set(0, 1.15, 0.08); bd.castShadow = true; sg.add(bd);
    const fr = new THREE.Mesh(new THREE.BoxGeometry(1.62, 0.1, 0.16), wood); fr.position.set(0, 1.58, 0.08); sg.add(fr);
    const sEl = document.createElement('div'); sEl.className = 'tev-sign'; sEl.style.visibility = 'hidden';
    const sLab = new CSS2DObject(sEl); sLab.position.set(0, 2.3, 0); sg.add(sLab);
    Object.assign(P, { signEl: sEl, sign: sg });
    { const q = W2L(P, sx, sz); T.addSolid(q.x, q.z, 0.85); } // 看板も通りぬけない
  }

  // ---------- 遊園地で遊ぶ村人（日付で決まる。admin・かくれている人・2 頭身は乗せない：ゴンドラ・カップの大きさに合わせてある） ----------
  const people = evPeople(villagers).map((p) => byKey.get(p.key)).filter((v) => v && !chibiOf(v));
  { const rnd = seeded(today + ':ride'); for (let i = people.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [people[i], people[j]] = [people[j], people[i]]; } }
  const parkP = out.find((p) => p.id === 'park');
  const riders = parkP ? seatRiders(parkP.g, people) : [];

  // ---------- 押すとカード ----------
  T.facilities = T.facilities || [];
  for (const P of out) { const box = new THREE.Box3().setFromObject(P.g); T.facilities.push({ kind: 'ev_' + P.id, box, model: P.g, pick: P.g, open: () => (P.id === 'super' && T.care && T.care.openShop ? T.care.openShop() : openEvCard(P.id)) }); } // スーパー：お世話（js/care.js）が動いていれば食べ物の店

  // ---------- 出来事（12/12 本人「〇〇が建った・誰々が〇〇を建てたいと言っていた、はいらない」：ひとりでには見せない。確かめ用の T.events.play(i) だけ） ----------
  const evs = eventsOn(today, villagers);
  const busy = new Set(), actors = [];
  // 歩く道：通りの筋（その建物の側）を歩いて来て → 建物の前の筋 → 立つ所。帰りは逆
  const lane = (P) => (P.row === 'n' ? -LANE : LANE);
  function pathOf(P, off, dir) {
    const sp = B2C(P, P.spotX + off, P.body.z1 + SPOT), lz = lane(P);
    let sx = sp.x + dir * 10; if (sx > STREET.x1 - 1 || sx < STREET.x0 + 1) sx = sp.x - dir * 10;
    return [CW(A, sx, lz), CW(A, sp.x, lz), CW(A, sp.x, sp.z)];
  }
  function play(e, P) {
    busy.add(P.id);
    const who = e.who.map((k) => byKey.get(k)).filter(Boolean);
    const dir = (e.hour + P.id.length) % 2 ? 1 : -1;
    const group = who.map((v, i) => {
      const off = who.length > 1 ? (i ? 1.25 : -1.25) : 0;
      const wp = pathOf(P, off * (P.rot ? -1 : 1) * dir, dir); // 2 人は来る向きの奥の人が奥の場所へ（筋の上ですれちがわない）
      const ch = holderOf(v); ch.position.set(wp[0].x, 0.03, wp[0].z); ch.rotation.y = Math.atan2(wp[1].x - wp[0].x, wp[1].z - wp[0].z); scene.add(ch);
      if (ACT[P.id] === 'basket') setTool(ch, 'basket');
      return { v, ch, wp, wi: 1, phase: 'in', t: 0 };
    });
    if (!group.length) { busy.delete(P.id); return; }
    const bEl = document.createElement('div'); bEl.className = 'tev-bub'; bEl.textContent = e.bubble; bEl.style.visibility = 'hidden';
    const bub = new CSS2DObject(bEl); bub.position.set(0, 2.45, 0); group[0].ch.add(bub);
    actors.push({ e, P, group, bub, bEl, t: 0 });
  }
  const SPEED = 2.6, STAY = 13;
  const face = (ch, yaw, dt) => { let d = yaw - ch.rotation.y; d = Math.atan2(Math.sin(d), Math.cos(d)); ch.rotation.y += Math.sign(d) * Math.min(Math.abs(d), dt * 6); return Math.abs(d) < 0.05; };
  const P_face = (P) => P.ry + (FACE_IN.has(P.id) ? Math.PI : 0); // 模型の正面（+z）が外向き：世界の向き＝ry
  let last = performance.now(), clock = 0;
  const tick = () => {
    const now = performance.now(), dt = Math.min(0.05, (now - last) / 1000); last = now; clock += dt;
    for (const P of out) if (P.g.userData.update) P.g.userData.update(clock);
    for (const R of riders) ridePose(R.h, R.kind, clock);
    for (let i = actors.length - 1; i >= 0; i--) {
      const Q = actors[i]; Q.t += dt;
      let done = true;
      for (const q of Q.group) {
        const ch = q.ch;
        if (q.phase === 'in' || q.phase === 'out') {
          const to = q.wp[q.wi], dx = to.x - ch.position.x, dz = to.z - ch.position.z, dist = Math.hypot(dx, dz);
          if (dist < 0.05) { if (q.wi < q.wp.length - 1) q.wi++; else { q.phase = q.phase === 'in' ? 'turn' : 'gone'; q.t = 0; } }
          else if (face(ch, Math.atan2(dx, dz), dt)) { const st = Math.min(dist, SPEED * dt); ch.position.x += dx / dist * st; ch.position.z += dz / dist * st; animate(ch, 'walk', clock); }
          else animate(ch, 'idle', clock);
        } else if (q.phase === 'turn') { // 着いたら外を向く（顔が見えるように。田んぼ・銅像は建物の方）
          if (face(ch, P_face(Q.P), dt)) q.phase = 'stay'; animate(ch, 'idle', clock);
        } else if (q.phase === 'stay') {
          q.t += dt; actPose(ch, ACT[Q.P.id] || 'talk', clock + Q.group.indexOf(q) * 0.7);
          if (q === Q.group[0] && Q.bEl.style.visibility === 'hidden') { Q.bEl.style.visibility = 'visible'; Q.P.signEl.textContent = Q.e.text; Q.P.signEl.style.visibility = 'visible'; }
          if (q.t > STAY) { q.phase = 'out'; q.wp = q.wp.slice().reverse(); q.wi = 1; if (q === Q.group[0]) Q.bEl.style.visibility = 'hidden'; }
        }
        if (q.phase !== 'gone') done = false;
      }
      if (done) { for (const q of Q.group) { scene.remove(q.ch); q.ch.traverse((o) => { if (o.isCSS2DObject && o.element) o.element.remove(); }); } busy.delete(Q.P.id); actors.splice(i, 1); }
    }
    // 遠い所の吹き出し・看板は出さない（地図いっぱいに字が散らばらない）
    const cp = camera.position;
    for (const P of out) { const far = Math.hypot(cp.x - P.x, cp.z - P.z) > 150; P.sign.children.forEach((o) => { if (o.isCSS2DObject) o.visible = !far; }); }
    for (const Q of actors) Q.bub.visible = Math.hypot(cp.x - Q.P.x, cp.z - Q.P.z) <= 150;
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
  // 確かめ用
  T.events = { street: { x: +A.x.toFixed(1), z: +A.z.toFixed(1), ry: A.ry, forest: A.fo }, placed: out.map((p) => ({ id: p.id, x: +p.x.toFixed(1), z: +p.z.toFixed(1), ry: p.ry, w: +(p.body.x1 - p.body.x0).toFixed(1), d: +(p.body.z1 - p.body.z0).toFixed(1) })), riders: riders.length, today: evs, status: ST, open: (id) => openEvCard(id), play: (i) => { const e = evs[i], P = e && out.find((p) => p.id === e.bid); if (P && !busy.has(P.id)) play(e, P); }, actors, group: out, toWorld: (lx, lz) => CW(A, lx, lz),
    free: (x, z) => okPt(x, z, false) && !inCl(x, z, 1.5) }; // free：ほかの物（建物・木・道・動物・この通り）にかからない所か（温泉を置く所をさがす。js/care.js）
  return T.events;

  // ---------- カード ----------
  function openEvCard(id) {
    const P = out.find((p) => p.id === id), S = ST[id], B = EV_BLDGS.find((b) => b.id === id); if (!P || !S) return null;
    document.querySelectorAll('.tevcard, .fcard').forEach((x) => x.remove());
    const box = document.createElement('div'); box.className = 'tevcard'; box.setAttribute('role', 'dialog'); box.setAttribute('aria-modal', 'true'); box.setAttribute('aria-label', S.name);
    const rides = id === 'park' ? '<div class="tev-rides" role="group" aria-label="乗り物"><button type="button" data-r="" aria-pressed="true">外から</button><button type="button" data-r="wheel" aria-pressed="false">観覧車</button><button type="button" data-r="merry" aria-pressed="false">メリーゴー</button><button type="button" data-r="cups" aria-pressed="false">カップ</button></div>' : '';
    box.innerHTML = `<div class="tev-box"><div class="tev-top"><b></b><span>ドラッグで回して見られます</span><button type="button" class="tev-close" aria-label="閉じる" title="閉じる">${icon('x', { size: 20 })}</button></div><div class="tev-view"></div>${rides}<div class="tev-rows"></div></div>`;
    box.querySelector('.tev-top b').textContent = S.name;
    const rows = box.querySelector('.tev-rows');
    const addRow = (tag, text, cls = '') => { const r = document.createElement('div'); r.className = 'tev-row'; const i = document.createElement('i'); i.className = cls; i.textContent = tag; const s = document.createElement('span'); s.textContent = text; r.append(i, s); rows.append(r); return s; };
    const lines = [];
    // 遊園地の入園：島コインを 50 枚（受け口の /play/coin に { t: 'park' }。その日 1 回）。払うまで乗り物の景色は鍵
    let payRow = null;
    if (id === 'park') { payRow = addRow('入園', `${PARK_PRICE} 島コイン`, 'coin'); lines.push(payRow); payRow.parentNode.classList.add('tev-payrow'); }
    // 「誰の案か」「〇〇になりました」などの出来事の記録は出さない（12/12 本人「いらない」）
    lines.push(addRow(S.headTitle, S.head ? `${S.head} さん` : '募集中'));
    lines.push(addRow('中のようす', INSIDE[id] || '', 'in'));
    document.body.append(box);
    for (const s of lines) fitLine(s);
    const view = box.querySelector('.tev-view');
    const renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.setPixelRatio(Math.min(devicePixelRatio, 2)); renderer.shadowMap.enabled = true; renderer.setClearColor(0xa9d8f2); view.append(renderer.domElement);
    const sc = new THREE.Scene();
    sc.add(new THREE.HemisphereLight(0xfff8ee, 0x4a3e32, 1.0));
    const sun = new THREE.DirectionalLight(0xfff0d8, 1.5); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); sun.shadow.bias = -0.0006; sc.add(sun, sun.target);
    const g = MKS[id](); sc.add(g); g.updateMatrixWorld(true);
    const bb = new THREE.Box3().setFromObject(g), size = bb.getSize(new THREE.Vector3()), ctr = bb.getCenter(new THREE.Vector3());
    g.position.x -= ctr.x; g.position.z -= ctr.z;
    const cardRiders = id === 'park' ? seatRiders(g, people) : []; // カードの中の遊園地にも同じ人が乗る（0 番の席は「乗る」景色用にあける）
    const span = Math.max(size.x, size.z), sr = span / 2 + 3;
    const ground = new THREE.Mesh(new THREE.BoxGeometry(size.x * 1.08 + 2, 0.3, size.z * 1.08 + 2), new THREE.MeshLambertMaterial({ color: 0x86c45a })); ground.position.y = -0.15; ground.receiveShadow = true; sc.add(ground);
    sun.position.set(span * 0.35, span * 0.9 + 6, span * 0.6); Object.assign(sun.shadow.camera, { left: -sr, right: sr, top: sr, bottom: -sr, near: 0.5, far: span * 3 + 30 }); sun.shadow.camera.updateProjectionMatrix();
    const cam = new THREE.PerspectiveCamera(40, 1, 0.1, span * 12 + 200);
    const orbit = new OrbitControls(cam, renderer.domElement); orbit.enablePan = false; orbit.enableDamping = true; orbit.minPolarAngle = 0.3; orbit.maxPolarAngle = 1.3;
    orbit.target.set(0, Math.min(size.y * 0.35, Math.max(span * 0.12, 1)), 0);
    let ride = '';
    const fitCam = () => {
      const Wp = view.clientWidth || 300, Hp = view.clientHeight || 260; renderer.setSize(Wp, Hp); cam.aspect = Wp / Hp; cam.updateProjectionMatrix();
      const vf = THREE.MathUtils.degToRad(cam.fov) / 2, hf = Math.atan(Math.tan(vf) * cam.aspect);
      const halfW = Math.hypot(size.x, size.z) / 2 + 0.4, halfH = Math.max(span * 0.42 + 0.5, size.y * 0.9 + 0.6);
      const dist = Math.max(halfH / Math.tan(vf), halfW / Math.tan(hf)) * 0.92;
      orbit.minDistance = dist * 0.4; orbit.maxDistance = dist * 1.5;
      cam.position.copy(new THREE.Vector3(0.6, 0.85, 1).setLength(dist).add(orbit.target)); orbit.update();
    };
    const ro = new ResizeObserver(fitCam); ro.observe(view); fitCam();
    const tb = box.querySelector('.tev-rides');
    // 入園：払っていなければ乗り物のボタンは鍵。「入園する」→ 確認 1 行（払う・やめる）→ 払うと開く
    const lockRides = () => { if (!tb) return; for (const b of tb.querySelectorAll('button[data-r]:not([data-r=""])')) { const lk = !PARK.paid; b.disabled = lk; b.classList.toggle('locked', lk); const nm = b.dataset.nm || (b.dataset.nm = b.textContent); b.innerHTML = (lk ? LOCK_SVG : '') + nm; } };
    const showPay = (mode) => {
      if (!payRow) return;
      const row = payRow.parentNode; row.querySelectorAll('button').forEach((x) => x.remove()); payRow.style.fontSize = ''; payRow.style.overflow = '';
      const btn = (txt, cls, fn) => { const b = document.createElement('button'); b.type = 'button'; b.className = 'tev-pay ' + cls; b.textContent = txt; b.onclick = fn; row.append(b); return b; };
      const left = PARK.coin == null ? '' : `（のこり ${PARK.coin} 枚）`;
      if (PARK.paid) payRow.textContent = 'きょうの入園券あり・乗り物に乗れます';
      else if (mode === 'ask') { payRow.textContent = `${PARK_PRICE} 枚払って入園しますか`; btn('やめる', 'no', () => showPay()); btn('払う', 'yes', payPark); }
      else if (mode === 'busy') payRow.textContent = '払っています…';
      else if (PARK.mode === 'none') payRow.textContent = `${PARK_PRICE} 島コイン・ログインすると入れます`;
      else { payRow.textContent = PARK.err || `${PARK_PRICE} 島コイン${left}`; btn('入園する', 'yes', () => showPay('ask')); }
      fitLine(payRow); lockRides();
    };
    async function payPark() {
      showPay('busy');
      try {
        if (PARK.mode === 'live') { const j = await api(PARK.W.config, '/play/coin', { t: 'park' }); PARK.paid = !!j.park; PARK.coin = j.coin; }
        else PARK.paid = true; // 手元（localhost）の見本：どこにも送らない
        PARK.err = '';
      } catch (e) { PARK.err = (e.body && e.body.error) || e.message || '払えませんでした'; }
      if (open) showPay();
    }
    if (payRow) { showPay('busy'); payRow.textContent = '入園券を確かめています…'; parkLoad().then(() => { if (open) showPay(); }); }
    if (tb) tb.querySelectorAll('button').forEach((b) => { b.onclick = () => { if (b.dataset.r && !PARK.paid) return; ride = b.dataset.r; tb.querySelectorAll('button').forEach((x) => x.setAttribute('aria-pressed', String(x === b))); orbit.enabled = !ride; poleSee(ride !== 'merry'); cam.near = ride ? 0.05 : 0.1; cam.updateProjectionMatrix(); if (!ride) fitCam(); }; });
    const RD = g.userData.rides, wp = new THREE.Vector3(), wc = new THREE.Vector3();
    // メリーゴーの「乗る」景色：自分の馬の柱（目の前）はうすくする（ほかの景色ではもどす）
    const pole0 = RD && RD.merry.pole && RD.merry.pole[0];
    if (pole0) { pole0.material = pole0.material.clone(); pole0.material.transparent = true; }
    function poleSee(on) { if (pole0) { pole0.material.opacity = on ? 1 : 0.18; pole0.material.depthWrite = on; } }
    let open = true, t0 = performance.now();
    renderer.setAnimationLoop(() => {
      if (!open) return;
      const t = (performance.now() - t0) / 1000;
      if (g.userData.update) g.userData.update(t);
      for (const R of cardRiders) ridePose(R.h, R.kind, t);
      g.updateMatrixWorld(true);
      if (ride && RD) {
        // 「乗る」：あけてある 0 番の席に座った目の高さから
        if (ride === 'wheel') { const q = RD.wheel.gp[0]; q.localToWorld(wp.set(-0.4, -2.2, 0)); cam.position.copy(wp); cam.lookAt(0, 0.5, 4); } // ゴンドラの中から窓ごしに遊園地を見下ろす
        else if (ride === 'merry') { const h = RD.merry.hg[0]; h.localToWorld(wp.set(0.3, 3.95, -0.25)); h.localToWorld(wc.set(0.3, 3.1, 8)); cam.position.copy(wp); cam.lookAt(wc); } // 馬の上から進む向き
        else if (ride === 'cups') { const c = RD.cups.cp[0]; c.localToWorld(wp.set(0, 2.25, -0.45)); c.localToWorld(wc.set(0, 0.9, 6)); cam.position.copy(wp); cam.lookAt(wc); } // 回るカップの中から
      } else orbit.update();
      renderer.render(sc, cam);
    });
    const close = () => {
      if (!open) return; open = false; renderer.setAnimationLoop(null); ro.disconnect(); orbit.dispose();
      g.traverse((o) => { if (o.isMesh) o.geometry.dispose(); }); renderer.dispose(); box.remove(); document.removeEventListener('keydown', onKey);
    };
    const onKey = (e) => { if (e.key === 'Escape') close(); };
    document.addEventListener('keydown', onKey);
    box.querySelector('.tev-close').onclick = close;
    box.addEventListener('pointerdown', (e) => { if (e.target === box) close(); });
    window.__evcard = { box, close, cam, ask: () => showPay('ask'), pay: () => payPark(), setRide: (r) => { const b = tb && tb.querySelector(`[data-r="${r}"]`); if (b) b.onclick(); } };
    return window.__evcard;
  }
}

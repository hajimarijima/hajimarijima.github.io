// 島の新しい建物と村人の出来事（ためし・管理者だけ）。js/town.js が、管理者（W.me.staff）か手元（localhost）の時だけ読み込む。ほかの人には何も変わらない。
//   1. 建物：動画の模型（js/townev_models_a.js：はいしゃさん・スーパー・ゆうえんち・田んぼ／js/townev_models_b.js：警察署・映画館・犬ねこカフェ・八百屋・はにわの銅像）を、
//      家並み・道・家・木・岩・池・水に重ならない空いた所に置く（正面の前も人が立てるように空ける）。当たりは window.TOWN.addSolid の円で。
//   2. 押すとカード：名前（格）・誰の案か・いいね数・今の長・出来事の記録・中のようす。ゆうえんちは観覧車などに「乗る」（見るだけ）。
//   3. 出来事（js/townevents_rules.js：日付と村人から決まる。サーバーに書かない）：その建物の前へ村人が歩いて来て（進む向きを向いて）、頭の上に吹き出し・前の看板に 1 行。
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { CSS2DObject } from 'three/addons/renderers/CSS2DRenderer.js';
import { makeCharacter, animate, chibiOf } from './character.js';
import { skinSrc, skinSlim } from './common.js';
import { icon } from './icons.js';
import { hideDecoInVillage } from './village_top.js';
import { BLOCK, CHUNK } from './terrain_gen.js';
import { EV_BLDGS, eventsOn, bldgStatus, jstDate } from './townevents_rules.js';

const ORDER = ['park', 'paddy', 'super', 'theater', 'police', 'dentist', 'petcafe', 'yaoya', 'haniwa']; // 大きい物から場所を決める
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
.tev-rides button[aria-pressed="true"]{background:#d84a3a;color:#fff}
.tev-rows{padding:8px 12px 12px;display:flex;flex-direction:column;gap:4px;overflow-y:auto;min-height:0}
.tev-row{display:flex;align-items:center;gap:8px;white-space:nowrap;min-width:0}
.tev-row i{flex:none;font-style:normal;font-size:12px;padding:1px 8px;border-radius:9px;background:#efe4d0;color:#6a5236}
.tev-row i.log{background:#e2ecf8;color:#3a5a8a}.tev-row i.up{background:#fde3c0;color:#a0561c}.tev-row i.in{background:#dcefd8;color:#3a7a3a}
.tev-row span{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;line-height:1.5;padding-bottom:3px;margin-bottom:-3px}
@media (max-width:400px){.tev-sign{font-size:11px;padding:2px 6px}.tev-bub{font-size:12px}.tev-box{font-size:13px}.tev-top b{font-size:17px}.tev-row{gap:6px}.tev-row i{font-size:11px;padding:1px 6px}.tev-rides button{font-size:12px}}`;
function addCss() { if (document.getElementById('tev-css')) return; const s = document.createElement('style'); s.id = 'tev-css'; s.textContent = CSS; document.head.append(s); }
// 1 行に収める：はみ出す時は字を少しずつ小さく（10px まで）
function fitLine(el, min = 10) { let fs = parseFloat(getComputedStyle(el).fontSize) || 14; while (el.scrollWidth > el.clientWidth + 0.5 && fs > min) { fs -= 0.5; el.style.fontSize = fs + 'px'; } if (el.scrollWidth <= el.clientWidth + 0.5) el.style.overflow = 'visible'; } // 収まったら切らない（_ の下がけずれない）

let MK = null;
async function makers() {
  if (MK) return MK;
  const [A, B] = await Promise.all([import('./townev_models_a.js'), import('./townev_models_b.js')]);
  MK = { dentist: A.makeDentist, super: A.makeSuper, park: A.makePark, paddy: A.makePaddy, police: B.makePolice, theater: B.makeTheater, petcafe: B.makePetCafe, yaoya: B.makeGreengrocer, haniwa: B.makeHaniwaL };
  return MK;
}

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
const inRect = (P, r, wx, wz, m = 0) => { const [lx, lz] = toLocal(P, wx, wz); return lx > r.x0 - m && lx < r.x1 + m && lz > r.z0 - m && lz < r.z1 + m; };

export async function startTownEvents({ VT, world, villagers }) {
  const T = window.TOWN; if (!T || !T.scene || T.events) return null;
  T.events = { pending: true };
  addCss();
  const MKS = await makers();
  const scene = T.scene, camera = T.camera, C = VT ? VT.center : (world.square || { x: 0, z: 0 });
  const R0 = 8; // 村のまん中から外へ、いちばん近い空いた所（家並みのすき間の区画も）
  // 木の葉の広さ（幹の当たりだけでは葉が屋根にかかる）
  const trees = (world.trees || []).filter((t) => t.state !== 'stump' && !t.gone), grid = new Map(), GS = 8;
  for (const t of trees) { const k = Math.floor(t.x / GS) + ',' + Math.floor(t.z / GS); if (!grid.has(k)) grid.set(k, []); grid.get(k).push(t); }
  // 地形の見た目だけの森の木・岩（js/terrain_gen.js の chunkObjects。チャンクごとに覚えておく）
  const TG = T.terrainGen, CH = BLOCK * CHUNK, chunkC = new Map();
  const chunkOf = (ci, cj) => { const k = ci + ',' + cj; if (!chunkC.has(k)) { let o = { trees: [], rocks: [] }; try { o = TG ? TG.chunkObjects(ci, cj) : o; } catch (e) { /* なければ無し */ } chunkC.set(k, o); } return chunkC.get(k); };
  const nearTree = (x, z, forestOk) => {
    const gx = Math.floor(x / GS), gz = Math.floor(z / GS);
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (const t of grid.get((gx + i) + ',' + (gz + j)) || []) if (Math.hypot(t.x - x, t.z - z) < 2.9 * (t.size || 1) + 0.6) return true;
    if (forestOk) return false; // 見た目だけの森は、そこだけ描かないことにする（大きなゆうえんち・田んぼの空き地がない時）
    const ci = Math.floor(x / CH), cj = Math.floor(z / CH);
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) {
      const o = chunkOf(ci + i, cj + j);
      for (const t of o.trees) if (Math.abs(t.x - x) < 8 && Math.abs(t.z - z) < 8 && Math.hypot(t.x - x, t.z - z) < 2.9 * (t.size || 1) + 0.6) return true;
      for (const r of o.rocks) if (Math.abs(r.x - x) < 4 && Math.abs(r.z - z) < 4 && Math.hypot(r.x - x, r.z - z) < BLOCK * 1.5 + 0.6) return true;
    }
    return false;
  };
  const bushes = Array.isArray(world.bushes) ? world.bushes : [];
  const placed = [];
  // 動物（今いる所・歩き始めの所）の上には置かない（中に閉じこめると床・段にめり込む。外にいれば当たりで入ってこない）
  const ani = (T.animals || []).flatMap((A) => [A.o && A.o.position, A.a]).filter(Boolean);
  const okPt = (x, z, fo) => T.spotFree(x, z) && !ani.some((q) => Math.abs(q.x - x) < 2.2 && Math.abs(q.z - z) < 2.2) && !(VT && VT.covered(x, z, 1.2)) && !nearTree(x, z, fo) && !bushes.some((b) => Math.hypot(b.x - x, b.z - z) < 1.6) && !placed.some((p) => inRect(p, p.R, x, z, 2.0));
  const fits = (x, z, ry, r, fo) => rectPts(x, z, ry, r).every(([px, pz]) => okPt(px, pz, fo));
  const out = [];
  for (const id of ORDER) {
    const g = MKS[id](); g.updateMatrixWorld(true);
    const b = new THREE.Box3().setFromObject(g);
    const R = { x0: Math.min(b.min.x, -5.2) - 0.6, x1: Math.max(b.max.x, 5.2) + 0.6, z0: b.min.z - 0.6, z1: b.max.z + 5.5 }; // 前に人と看板の場所（小さな銅像も看板の分は広く）
    let at = null;
    for (const fo of [false, true]) for (let r = R0; r < (fo ? 200 : 320) && !at; r += 3) { // まず森にかからない所、なければ見た目だけの森を空けて（村に近い所）
      const n = Math.max(16, Math.floor(Math.PI * 2 * r / 5));
      for (let k = 0; k < n && !at; k++) {
        const a = (k / n) * Math.PI * 2 + (r * 0.37), x = C.x + Math.cos(a) * r, z = C.z + Math.sin(a) * r;
        const face = Math.atan2(C.x - x, C.z - z), ry = Math.round(face / (Math.PI / 2)) * (Math.PI / 2); // 正面を村のまん中へ（90 度ずつ）
        if (fits(x, z, ry, R, fo)) at = { x, z, ry, fo };
      }
    }
    if (!at) { console.warn('新しい建物：置く所がない', id); continue; }
    g.position.set(at.x, 0, at.z); g.rotation.y = at.ry; scene.add(g); g.updateMatrixWorld(true);
    const P = { id, x: at.x, z: at.z, ry: at.ry, R, body: { x0: b.min.x, x1: b.max.x, z0: b.min.z, z1: b.max.z }, g, top: b.max.y };
    placed.push(P); out.push(P);
    // 当たり：建物の四角を円でおおう（人が通りぬけない）
    const w = P.body.x1 - P.body.x0, d = P.body.z1 - P.body.z0, r0 = Math.max(0.6, Math.min(2.5, Math.min(w, d) / 2));
    const nx = Math.max(1, Math.ceil(w / (r0 * 1.4))), nz = Math.max(1, Math.ceil(d / (r0 * 1.4))), cw = w / nx, cd = d / nz, rr = Math.hypot(cw, cd) / 2;
    const c = Math.cos(at.ry), s = Math.sin(at.ry);
    for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) { const lx = P.body.x0 + (i + 0.5) * cw, lz = P.body.z0 + (j + 0.5) * cd; T.addSolid(at.x + lx * c + lz * s, at.z - lx * s + lz * c, rr); }
  }
  // 敷地と、葉がかかるまわり 3.2 の見た目だけの森の木・岩は描かない（管理者の画面だけ。world.json・地形は変えない）
  if (T.terrain && T.terrain.dropObjects) T.terrain.dropObjects((x, z) => out.some((p) => inRect(p, p.R, x, z, 3.2)));
  // 草花（見た目だけ）が床をつきぬけないよう隠す
  if (T.decoInst) hideDecoInVillage(T.decoInst, { covered: (x, z, m) => out.some((p) => inRect(p, p.body, x, z, (m || 0) + 0.3)) });

  const today = jstDate();
  const ST = bldgStatus(today, villagers);
  const byKey = new Map((villagers || []).map((v) => [v.key, v]));
  // 名札・看板（2 本の柱と板）
  for (const P of out) {
    const el = document.createElement('div'); el.className = 'btag gardentag'; el.textContent = ST[P.id].name;
    const tag = new CSS2DObject(el); tag.position.set(0, P.top + 0.9, 0); P.g.add(tag); P.tagEl = el;
    const sx = P.id === 'park' ? 10.5 : Math.max(3.6, Math.min(P.body.x1 - 1.6, 4.2)), sz = P.body.z1 + 1.4; // 正面の右寄り（ゆうえんちは門の右）
    const sg = new THREE.Group(); sg.position.set(sx, 0, sz); P.g.add(sg);
    const wood = new THREE.MeshLambertMaterial({ color: 0x7a5a3a }), board = new THREE.MeshLambertMaterial({ color: 0xc89c64 });
    for (const k of [-1, 1]) { const p = new THREE.Mesh(new THREE.BoxGeometry(0.2, 2.2, 0.2), wood); p.position.set(k * 1.1, 1.1, 0); p.castShadow = true; sg.add(p); }
    const bd = new THREE.Mesh(new THREE.BoxGeometry(2.8, 1.0, 0.14), board); bd.position.set(0, 1.75, 0.12); bd.castShadow = true; sg.add(bd);
    const fr = new THREE.Mesh(new THREE.BoxGeometry(2.96, 0.12, 0.2), wood); fr.position.set(0, 2.3, 0.12); sg.add(fr);
    const sEl = document.createElement('div'); sEl.className = 'tev-sign'; sEl.style.visibility = 'hidden';
    const sLab = new CSS2DObject(sEl); sLab.position.set(0, 3.0, 0); sg.add(sLab);
    Object.assign(P, { signEl: sEl, sign: sg, spot: { x: 0, z: P.body.z1 + 2.6 } });
    { const q = W2L(P, sx, sz); T.addSolid(q.x, q.z, 1.5); } // 看板も通りぬけない
  }

  // ---------- 押すとカード ----------
  T.facilities = T.facilities || [];
  for (const P of out) { const box = new THREE.Box3().setFromObject(P.g); T.facilities.push({ kind: 'ev_' + P.id, box, model: P.g, pick: P.g, open: () => openEvCard(P.id) }); }

  // ---------- 出来事を順に見せる ----------
  const evs = eventsOn(today, villagers);
  const busy = new Set(), actors = [];
  const holder = (v) => { const h = new THREE.Group(); h.scale.setScalar(1.9); const m = makeCharacter(skinSrc(v), { slim: skinSlim(v), chibi: chibiOf(v) }); Object.assign(h.userData, m.userData); h.add(m); return h; };
  let evIx = 0;
  const startNext = () => {
    for (let k = 0; k < evs.length; k++) {
      const e = evs[(evIx + k) % evs.length], P = out.find((p) => p.id === e.bid);
      if (!P || busy.has(P.id)) continue;
      evIx = (evIx + k + 1) % evs.length; play(e, P); return;
    }
  };
  function play(e, P) {
    busy.add(P.id);
    const who = e.who.map((k) => byKey.get(k)).filter(Boolean);
    const group = who.map((v, i) => {
      const off = who.length > 1 ? (i ? 1.25 : -1.25) : 0;
      const end = W2L(P, P.spot.x + off, P.spot.z);
      // 来る所：正面からまっすぐ外へ（通れる所まで。9 まで）
      let L = 3; for (let d = 3.5; d <= 9; d += 0.5) { const q = W2L(P, P.spot.x + off, P.spot.z + d); if (!T.spotFree(q.x, q.z)) break; L = d; }
      const st = W2L(P, P.spot.x + off, P.spot.z + L);
      const ch = holder(v); ch.position.set(st.x, 0, st.z); ch.rotation.y = Math.atan2(end.x - st.x, end.z - st.z); scene.add(ch);
      return { v, ch, st, end, phase: 'in', t: 0 };
    });
    if (!group.length) { busy.delete(P.id); return; }
    const bEl = document.createElement('div'); bEl.className = 'tev-bub'; bEl.textContent = e.bubble; bEl.style.visibility = 'hidden';
    const bub = new CSS2DObject(bEl); bub.position.set(0, 2.45, 0); group[0].ch.add(bub);
    actors.push({ e, P, group, bub, bEl, t: 0 });
  }
  const SPEED = 2.6, STAY = 13;
  const face = (ch, yaw, dt) => { let d = yaw - ch.rotation.y; d = Math.atan2(Math.sin(d), Math.cos(d)); ch.rotation.y += Math.sign(d) * Math.min(Math.abs(d), dt * 6); return Math.abs(d) < 0.05; };
  let last = performance.now(), clock = 0, nextAt = 1.5;
  const tick = () => {
    const now = performance.now(), dt = Math.min(0.05, (now - last) / 1000); last = now; clock += dt;
    for (const P of out) if (P.g.userData.update) P.g.userData.update(clock);
    if (clock > nextAt) { nextAt = clock + 7; if (actors.length < 3) startNext(); }
    for (let i = actors.length - 1; i >= 0; i--) {
      const A = actors[i]; A.t += dt;
      let done = true;
      for (const q of A.group) {
        const ch = q.ch;
        if (q.phase === 'in' || q.phase === 'out') {
          const to = q.phase === 'in' ? q.end : q.st, dx = to.x - ch.position.x, dz = to.z - ch.position.z, dist = Math.hypot(dx, dz);
          if (dist < 0.05) { q.phase = q.phase === 'in' ? 'turn' : 'gone'; q.t = 0; }
          else if (face(ch, Math.atan2(dx, dz), dt)) { const st = Math.min(dist, SPEED * dt); ch.position.x += dx / dist * st; ch.position.z += dz / dist * st; animate(ch, 'walk', clock); }
          else animate(ch, 'idle', clock);
        } else if (q.phase === 'turn') { // 着いたら外を向く（顔が見えるように）
          if (face(ch, P_face(A.P), dt)) q.phase = 'stay'; animate(ch, 'idle', clock);
        } else if (q.phase === 'stay') {
          q.t += dt; animate(ch, 'talk', clock);
          if (q === A.group[0] && A.bEl.style.visibility === 'hidden') { A.bEl.style.visibility = 'visible'; A.P.signEl.textContent = A.e.text; A.P.signEl.style.visibility = 'visible'; }
          if (q.t > STAY) { q.phase = 'out'; if (q === A.group[0]) A.bEl.style.visibility = 'hidden'; }
        }
        if (q.phase !== 'gone') done = false;
      }
      if (done) { for (const q of A.group) { scene.remove(q.ch); q.ch.traverse((o) => { if (o.isCSS2DObject && o.element) o.element.remove(); }); } busy.delete(A.P.id); actors.splice(i, 1); }
    }
    // 遠い所の吹き出し・看板は出さない（地図いっぱいに字が散らばらない）
    const cp = camera.position;
    for (const P of out) { const far = Math.hypot(cp.x - P.x, cp.z - P.z) > 150; P.sign.children.forEach((o) => { if (o.isCSS2DObject) o.visible = !far; }); }
    for (const A of actors) A.bub.visible = Math.hypot(cp.x - A.P.x, cp.z - A.P.z) <= 150;
    requestAnimationFrame(tick);
  };
  const P_face = (P) => P.ry; // 模型の正面（+z）が外向き：世界の向き＝ry
  requestAnimationFrame(tick);
  // 確かめ用
  T.events = { placed: out.map((p) => ({ id: p.id, x: +p.x.toFixed(1), z: +p.z.toFixed(1), ry: p.ry, w: +(p.body.x1 - p.body.x0).toFixed(1), d: +(p.body.z1 - p.body.z0).toFixed(1) })), today: evs, status: ST, open: (id) => openEvCard(id), play: (i) => { const e = evs[i], P = e && out.find((p) => p.id === e.bid); if (P && !busy.has(P.id)) play(e, P); }, actors, group: out };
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
    lines.push(addRow('案', S.by ? `${S.by} さん（いいね ${S.likes}）` : B.wish));
    lines.push(addRow(S.headTitle, S.head ? `${S.head} さん` : '募集中'));
    lines.push(addRow('中のようす', INSIDE[id] || '', 'in'));
    for (const e of S.log.slice(0, 8)) lines.push(addRow(e.md, e.text, e.kind === 'act' ? 'log' : 'up'));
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
    if (tb) tb.querySelectorAll('button').forEach((b) => { b.onclick = () => { ride = b.dataset.r; tb.querySelectorAll('button').forEach((x) => x.setAttribute('aria-pressed', String(x === b))); orbit.enabled = !ride; if (!ride) fitCam(); }; });
    const RD = g.userData.rides, wp = new THREE.Vector3(), wc = new THREE.Vector3();
    let open = true, t0 = performance.now();
    renderer.setAnimationLoop(() => {
      if (!open) return;
      const t = (performance.now() - t0) / 1000;
      if (g.userData.update) g.userData.update(t);
      g.updateMatrixWorld(true);
      if (ride && RD) {
        if (ride === 'wheel') { RD.wheel.gp[0].getWorldPosition(wp); cam.position.set(wp.x, wp.y - 1.45, wp.z + 1.0); cam.lookAt(0, 0.5, 4); } // ゴンドラの窓の前から、ゆうえんちを見下ろす
        else if (ride === 'merry') { const h = RD.merry.hg[0]; h.getWorldPosition(wp); h.getWorldDirection(wc); cam.position.set(wp.x, wp.y + 2.3, wp.z); cam.lookAt(wp.x + wc.x * 10, wp.y + 1.2, wp.z + wc.z * 10); } // 馬の上（屋根の下）から進む向き
        else if (ride === 'cups') { RD.cups.cp[0].getWorldPosition(wp); cam.position.set(wp.x, wp.y + 2.6, wp.z); cam.lookAt(wp.x + Math.sin(t * 1.4) * 20, wp.y - 1.5, wp.z + Math.cos(t * 1.4) * 20); }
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
    window.__evcard = { box, close, cam, setRide: (r) => { const b = tb && tb.querySelector(`[data-r="${r}"]`); if (b) b.onclick(); } };
    return window.__evcard;
  }
}

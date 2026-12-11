// 村人のお世話（ためし・管理者と手元だけ。js/town.js が js/townevents.js のあとに読み込む）。たまごっちのように、自分の村人の世話をする。
//   ・ようす（おなか・すいみん・せいけつ・たいちょう・風邪）は受け口の /play/care が数える（決まりは js/workshop.js の CARE_DEF）。画面は見せて頼むだけ。
//   ・自分の村人の頭の上に「お腹すいた」などの吹き出し（自分の画面だけ。ほかの人の村人には出さない）。押すとお世話の画面。
//   ・スーパー（新しい建物の通りのスーパー）を押すと食べ物の店：島コインで買う（受け口が残高を見てから引く）。
//   ・温泉：通りのそばの空いた所（建物・木・道・動物にかからない所）に建てる。押して入ると、せいけつ・たいちょうが戻る。湯気とお湯がゆれる。
//   ・汚れ（せいけつが少ない）：体に泥のしみ（ふくらんだ小さな箱）・ハエ（はねのある小さな粒が頭のまわりを飛ぶ）。風邪：赤い鼻・おでこの冷えシート・時々くしゃみ。
//   ・ログイン（DM で届いた ID）している人だけ。手元（localhost）は見本：この画面の中だけで動く（どこにも送らない）
import * as THREE from 'three';
import { CSS2DObject } from 'three/addons/renderers/CSS2DRenderer.js';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { makeCharacter, animate, chibiOf } from './character.js';
import { whoami, api } from './mine.js';
import { mergeStatic } from './merge3d.js';
import { icon } from './icons.js';
import { esc, skinSrc, skinSlim } from './common.js';
import { careCfg, careNow, careOut, careWants, careDo, careNight, careMissions, careFood, careEarly, wsName, carePxBlock, careBases, carePriceNext, carePriceOf } from './workshop.js';

const isLocal = () => /^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname);
const PX = 1 / 16;
const img = (it, s = 28) => `<img class="pixel" src="icons/${esc(it)}.png" alt="" width="${s}" height="${s}">`;
const BARS = [['h', 'おなか', '#f0a23a'], ['r', 'すいみん', '#6f8fe0'], ['c', 'せいけつ', '#4cb8c8'], ['hp', 'たいちょう', '#e0607a']];

const CSS = `.cr-bub{display:flex;align-items:center;gap:4px;font:800 13px/1.3 "BIZ UDPGothic","Yu Gothic",sans-serif;color:#3a2a1a;background:#fffdf4;border:2px solid #d0782a;border-radius:12px;padding:3px 9px;white-space:nowrap;cursor:pointer;pointer-events:auto;position:relative;box-shadow:0 2px 5px rgba(0,0,0,.25)}
.cr-bub.ok{border-color:#7ab04a;color:#4a6a2a}.cr-bub.zzz{border-color:#6f8fe0;color:#3a4a8a}
.cr-bub::after{content:"";position:absolute;left:50%;bottom:-7px;margin-left:-6px;border:6px solid transparent;border-top-color:inherit;border-bottom:0}
.crcard{position:fixed;inset:0;z-index:1000;display:flex;align-items:flex-end;justify-content:center;background:rgba(24,18,10,.45)}
.crcard *{box-sizing:border-box}
.cr-box{width:min(460px,100vw);max-height:100dvh;height:100dvh;display:flex;flex-direction:column;background:#fffaf0;overflow:hidden;font:700 14px/1.45 "BIZ UDPGothic","Yu Gothic",sans-serif;color:#3a2a1a}
@media (min-width:600px){.crcard{align-items:center}.cr-box{height:auto;max-height:calc(100dvh - 24px);border-radius:16px;box-shadow:0 8px 28px rgba(0,0,0,.35)}}
.cr-top{flex:none;display:flex;align-items:center;gap:8px;padding:6px 6px 6px 14px;white-space:nowrap}
.cr-top b{font:900 18px/1.2 "BIZ UDPGothic","Yu Gothic",sans-serif;flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis}
.cr-coin{flex:none;display:flex;align-items:center;gap:4px;padding:3px 10px;border-radius:12px;background:#fff0c8;color:#8a5a00;font-size:14px}
.cr-x{flex:none;width:40px;height:40px;border:0;border-radius:12px;background:#efe4d0;color:#5a4630;display:flex;align-items:center;justify-content:center;cursor:pointer}
.cr-view{position:relative;flex:1 1 140px;min-height:120px;background:#a9d8f2;touch-action:none}
.cr-body{flex:none;padding:8px 12px 12px;display:flex;flex-direction:column;gap:6px;overflow-y:auto;max-height:62dvh}
.cr-bar{display:flex;align-items:center;gap:8px;white-space:nowrap}.cr-bar span{flex:none;width:68px;font-size:13px}
.cr-bar i{flex:1;height:12px;border-radius:7px;background:#ece2cf;overflow:hidden;box-shadow:inset 0 1px 2px rgba(0,0,0,.18)}.cr-bar i u{display:block;height:100%;border-radius:7px}
.cr-bar em{flex:none;width:30px;text-align:right;font-style:normal;font-size:12px;color:#8a7a66}
.cr-say{white-space:nowrap;overflow:hidden;text-overflow:ellipsis;color:#a0561c;font-size:13px;min-height:19px}
.cr-tabs{display:flex;gap:6px}.cr-tabs button{flex:1;height:34px;border:0;border-radius:10px;background:#efe4d0;color:#6a5236;font:800 13px/1 "BIZ UDPGothic","Yu Gothic",sans-serif;cursor:pointer;white-space:nowrap}.cr-tabs button[aria-pressed="true"]{background:#d0782a;color:#fff}
.cr-acts{display:grid;grid-template-columns:1fr 1fr;gap:6px}
.cr-btn{height:42px;border:0;border-radius:11px;background:#f2a226;color:#fff;font:800 14px/1 "BIZ UDPGothic","Yu Gothic",sans-serif;display:flex;align-items:center;justify-content:center;gap:6px;white-space:nowrap;cursor:pointer;box-shadow:inset 0 -3px 0 rgba(0,0,0,.14);overflow:hidden;padding:0 6px}
.cr-btn.sub{background:#efe4d0;color:#6a5236}.cr-btn:disabled{background:#e4ddd0;color:#9a8a76;cursor:default}
.cr-row{display:flex;align-items:center;gap:8px;white-space:nowrap;min-height:40px}.cr-row .nm{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis}.cr-row small{flex:none;color:#8a7a66;font-size:12px}
.cr-row .cr-btn{flex:none;height:34px;min-width:72px;font-size:13px}
.pxm{flex:none;display:flex;align-items:center;gap:3px}.pxm svg{display:block}.pxm b{font-size:12px;min-width:26px;font-weight:800}.cr-px .sb{margin-left:6px}.cr-px .cr-btn{min-width:62px}
.cr-msg{white-space:nowrap;overflow:hidden;text-overflow:ellipsis;font-size:13px;color:#3a7a3a;min-height:19px}.cr-msg.err{color:#b8452a}
.cr-h{font-size:12px;color:#8a7a66;margin-top:2px}
@media (max-width:380px){.cr-box{font-size:13px}.cr-bar span{width:62px;font-size:12px}.cr-btn{font-size:13px}.cr-top b{font-size:17px}}`;
function addCss() { if (document.getElementById('cr-css')) return; const s = document.createElement('style'); s.id = 'cr-css'; s.textContent = CSS; document.head.append(s); }

// 値段の動きの印：小さな折れ線（点線が基準の値段）＋ きのうの同じ時刻より ↑ 上がった（赤）/ ↓ 下がった（青）/ → 同じ
function pxMark(f) {
  const h = (f.hist && f.hist.length ? f.hist : [f.price]).slice(-8), lo = Math.min(...h, f.base), hi = Math.max(...h, f.base), W = 40, H = 18;
  const x = (i) => (h.length < 2 ? W - 3 : 3 + i * (W - 6) / (h.length - 1)), y = (v) => (hi === lo ? H / 2 : H - 3 - (v - lo) / (hi - lo) * (H - 6));
  const col = f.dir > 0 ? '#d0482a' : f.dir < 0 ? '#2a72c8' : '#9a8a76', d = Math.abs(f.price - f.y);
  const pts = h.map((v, i) => `${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(' '), by = y(f.base).toFixed(1);
  return `<span class="pxm" title="きのう ${f.y}・ふだん ${f.base}"><svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" aria-hidden="true"><line x1="0" x2="${W}" y1="${by}" y2="${by}" stroke="#d6c9b2" stroke-dasharray="2 2"/>` +
    `${h.length > 1 ? `<polyline points="${pts}" fill="none" stroke="${col}" stroke-width="1.6" stroke-linejoin="round" stroke-linecap="round"/>` : ''}<circle cx="${x(h.length - 1).toFixed(1)}" cy="${y(h[h.length - 1]).toFixed(1)}" r="2.3" fill="${col}"/></svg>` +
    `<b style="color:${col}">${f.dir > 0 ? '↑' : f.dir < 0 ? '↓' : '→'}${f.dir ? d : ''}</b></span>`;
}

// ---------- 見本（手元）：受け口と同じ決まりで、この画面の中だけ ----------
function localApi(config) {
  const K = careCfg(config), st = { care: null, coin: 300, have: { care_onigiri: 1 }, day: {} };
  const pre = { sick: { h: 18, r: 22, c: 8, hp: 20, cold: 1 }, dirty: { h: 60, r: 70, c: 20, hp: 70, cold: 0 }, hungry: { h: 20, r: 70, c: 70, hp: 70, cold: 0 } }[new URLSearchParams(location.search).get('care')]; // 確かめ用 ?care=sick|dirty|hungry
  if (pre) st.care = { ...pre, at: Date.now() };
  // 値段：受け口と同じ式で、前の 8 区切りをそれらしい売れ方で進めた表（見本だけ）
  const pxTbl = () => { const n = carePxBlock(config, Date.now()); let t = null; for (let i = n - 8; i <= n; i++) { const sold = {}; for (const k of Object.keys(careBases(config))) sold[k] = (i * 7 + k.length * 3) % 9; t = carePriceNext(config, i, sold, t); } return t; };
  const pxOut = (k) => { const q = carePriceOf(config, pxTbl(), k); return { price: q.price, base: q.base, y: q.y, dir: q.dir, hist: q.hist }; };
  const view = (extra = {}) => { const now = Date.now(), s = careNow(config, st.care, now); return { care: careOut(s), wants: careWants(config, s, now), night: careNight(config, now) ? 1 : 0, coin: st.coin, have: { ...st.have }, room: 300, shop: Object.entries(K.foods).map(([item, f]) => ({ item, name: wsName(config, item), full: f.full, ...pxOut(item) })), medicine: { item: K.medicine.item, name: wsName(config, K.medicine.item), ...pxOut(K.medicine.item) }, onsen: pxOut('onsen'), pxNext: (carePxBlock(config, now) + 1) * K.move.hours * 3600e3 - 9 * 3600e3, missions: careMissions(config, st.day, [st.day]), ...extra }; };
  return async (body) => {
    if (!body) return view();
    const now = Date.now(); let s = careNow(config, st.care, now); const err = (m) => { throw Object.assign(new Error(m), { body: { error: m } }); };
    const t = body.t, bump = (k) => { st.day[k] = (st.day[k] || 0) + 1; };
    if (t === 'buy') { const isMed = body.item === K.medicine.item, f = careFood(config, body.item), cost = pxOut(body.item).price * (body.n || 1); if (!isMed && !f) err('bad item'); if (st.coin < cost) err('島コインが足りない'); st.coin -= cost; st.have[body.item] = (st.have[body.item] || 0) + (body.n || 1); bump('cBuy'); }
    else if (t === 'eat' || t === 'medicine') { const it = t === 'medicine' ? K.medicine.item : body.item; if (!(st.have[it] > 0)) err(`${wsName(config, it)}を持っていない`); const r = careDo(config, s, t === 'eat' ? { t, item: it } : { t }, now); if (!r.ok) err(r.why); s = r.s; st.have[it]--; bump(t === 'eat' ? 'cE' : 'cMed'); }
    else if (t === 'onsen') { const op = pxOut('onsen').price; if (st.coin < op) err('島コインが足りない'); const r = careDo(config, s, { t }, now); if (!r.ok) err(r.why); s = r.s; st.coin -= op; bump('cB'); }
    else if (t === 'sleep' || t === 'wake') { const r = careDo(config, s, { t }, now); if (!r.ok) err(r.why); s = r.s; if (t === 'sleep' && careEarly(config, now)) st.day.cS = 1; }
    else if (t === 'claim') { const M = careMissions(config, st.day, [st.day]), m = [...M.daily, ...M.weekly].find((x) => x.id === body.id); if (!m || m.done) return view(); if (m.have < m.n) err('まだ届いていない'); st.coin += m.coin; (st.day.cmc = st.day.cmc || []).push(m.id); st.care = careOut(s); return view({ claimed: { id: m.id, coin: m.coin } }); }
    st.care = careOut(s);
    return view({ did: t });
  };
}

// ---------- 自分の村人の見た目：汚れ（泥・ハエ）・風邪（赤い鼻・冷えシート・くしゃみ） ----------
const MUD = [0x6b4a2a, 0x7d5832, 0x5a3c20];
export function makeLooks(ch) {
  const P = ch.userData.parts, mat = (c) => new THREE.MeshLambertMaterial({ color: c });
  const box = (par, w, h, d, c, x, y, z) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w * PX, h * PX, d * PX), mat(c)); m.position.set(x * PX, y * PX, z * PX); m.castShadow = true; par.add(m); return m; };
  // 泥のしみ：服の外の面（重ね着の外がわ）に、少しふくらんだ小さな箱（2 段にして凹凸）
  const spot = (par, x, y, z, w, h, k, face = 'f') => {
    const g = new THREE.Group(); par.add(g);
    const c = MUD[k % 3], d = 0.7;
    if (face === 'f') { box(g, w, h, d, c, x, y, z + d / 2); box(g, w * 0.55, h * 0.55, d * 0.7, MUD[(k + 1) % 3], x + w * 0.12, y + h * 0.1, z + d + 0.2); }
    else { box(g, d, h, w, c, x + d / 2 * face, y, z); box(g, d * 0.7, h * 0.55, w * 0.55, MUD[(k + 1) % 3], x + (d + 0.2) * face, y + h * 0.1, z); }
    return g;
  };
  const mudParts = [
    spot(P.torso, -1.6, -2.5, 2.3, 2.6, 2.0, 0), spot(P.torso, 2.0, 2.2, 2.3, 1.8, 1.6, 1), spot(P.torso, 0.6, -4.6, 2.3, 2.2, 1.4, 2),
    spot(P.rleg, 0.2, -9.5, 2.3, 2.4, 2.2, 1), spot(P.lleg, -0.3, -6.2, 2.3, 1.8, 1.6, 0), spot(P.lleg, 0.4, -10.6, 2.3, 2.6, 1.6, 2),
    spot(P.rarm, 0, -8.4, 2.3, 2.0, 1.8, 2), spot(P.head, 3.2, 2.0, 4.65, 1.6, 1.3, 0),
  ];
  // ハエ：黒い体と、うすい 2 枚のはね。頭のまわりを回る（体の外。頭にめり込まない半径）
  const flies = new THREE.Group(); ch.add(flies);
  const fl = [];
  for (let i = 0; i < 3; i++) {
    const f = new THREE.Group(); flies.add(f);
    const b = new THREE.Mesh(new THREE.SphereGeometry(0.8 * PX, 8, 6), mat(0x22242a)); b.scale.set(0.9, 0.8, 1.4); f.add(b);
    const hd = new THREE.Mesh(new THREE.SphereGeometry(0.5 * PX, 6, 5), mat(0x6a1a1a)); hd.position.set(0, 0.1 * PX, 1.1 * PX); f.add(hd); // 赤い目の頭
    const wm = new THREE.MeshLambertMaterial({ color: 0xe8f0f8, transparent: true, opacity: 0.75, side: THREE.DoubleSide });
    for (const s of [-1, 1]) { const w = new THREE.Mesh(new THREE.PlaneGeometry(1.9 * PX, 1.1 * PX), wm); w.position.set(s * 1.0 * PX, 0.6 * PX, -0.2 * PX); w.rotation.x = -Math.PI / 2; w.userData.s = s; f.add(w); }
    fl.push(f);
  }
  // 風邪：赤い鼻・ほっぺ・おでこの冷えシート（顔の外の面に、少しふくらませて）
  const cold = new THREE.Group(); P.head.add(cold);
  box(cold, 1.6, 1.2, 0.9, 0xe0484a, 0, 2.6, 4.9);
  box(cold, 1.4, 0.8, 0.4, 0xf2a0a8, -2.6, 2.2, 4.75); box(cold, 1.4, 0.8, 0.4, 0xf2a0a8, 2.6, 2.2, 4.75);
  box(cold, 5.4, 2.0, 0.5, 0xe8f4ff, 0, 7.0, 4.8); box(cold, 4.6, 1.4, 0.3, 0xb8dcf6, 0, 7.0, 5.15);
  // くしゃみのしぶき
  const spray = []; const sm = new THREE.MeshLambertMaterial({ color: 0xffffff, transparent: true, opacity: 0.85 });
  for (let i = 0; i < 7; i++) { const m = new THREE.Mesh(new THREE.SphereGeometry(0.45 * PX, 6, 5), sm); m.visible = false; P.head.add(m); spray.push({ m, dx: (Math.random() - 0.5) * 3, dy: Math.random() * 2 - 0.5 }); }
  mudParts.forEach((g) => { g.visible = false; }); flies.visible = false; cold.visible = false;
  let lvl = 0, isCold = false;
  return {
    set(s) { // せいけつ c：35 より下で泥 3 つ、25 より下で全部、15 より下でハエ
      lvl = s.c < 15 ? 3 : s.c < 25 ? 2 : s.c < 35 ? 1 : 0;
      mudParts.forEach((g, i) => { g.visible = lvl >= 2 || (lvl === 1 && i % 3 === 0); });
      flies.visible = lvl >= 3; isCold = !!s.cold; cold.visible = isCold;
    },
    tick(t) {
      if (flies.visible) { const hy = (ch.userData.base ? ch.userData.base.head : 1.5) + 4 * PX; fl.forEach((f, i) => { const a = t * (2.2 + i * 0.5) + i * 2.1, r = (7 + Math.sin(t * 3 + i) * 1.2) * PX; f.position.set(Math.cos(a) * r, hy + Math.sin(t * 4.3 + i) * 2 * PX, Math.sin(a) * r); f.rotation.y = -a; f.children.forEach((w) => { if (w.userData.s) w.rotation.z = w.userData.s * Math.sin(t * 60) * 0.6; }); }); }
      if (isCold) { // くしゃみ：7 秒ごとに、頭を前へ → しぶきが前へ飛ぶ
        const k = t % 7;
        if (k < 0.5) P.head.rotation.x = -k * 0.4; else if (k < 0.8) P.head.rotation.x = 0.35 - (k - 0.5) * 1.2;
        spray.forEach((q) => { const u = k - 0.5; q.m.visible = u > 0 && u < 0.7; if (q.m.visible) q.m.position.set((q.dx * u * 4) * PX, (2.6 + q.dy * u * 3) * PX, (5 + u * 14) * PX); });
      }
    },
    sneezing: () => isCold,
    P,
  };
}

// ---------- 温泉の模型（はば 7.2・奥行き 6.0。原点は床のまん中、正面は +z） ----------
export const ONSEN = { w: 7.2, d: 6.0 };
export function makeOnsen() {
  const g = new THREE.Group(), M = (c, o = {}) => new THREE.MeshLambertMaterial({ color: c, ...o });
  const add = (geo, m, x, y, z, ry = 0) => { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); o.rotation.y = ry; o.castShadow = true; o.receiveShadow = true; g.add(o); return o; };
  // 石だたみの床（すき間で段）
  const st = [0x9a9890, 0x8a8880, 0xa6a39a];
  for (let i = 0; i < 6; i++) for (let j = 0; j < 5; j++) add(new THREE.BoxGeometry(1.16, 0.16, 1.16), M(st[(i * 3 + j) % 3]), -ONSEN.w / 2 + 0.6 + i * 1.2, 0.08, -ONSEN.d / 2 + 0.6 + j * 1.2);
  // 湯ぶね：石のふち（高さ 0.7）の中にお湯。内のりは 4.0 × 2.8
  const TX = -0.4, TZ = 0.5, IW = 4.0, ID = 2.8, rim = M(0x6e6a62), rimT = M(0x82807a);
  for (const s of [-1, 1]) { add(new THREE.BoxGeometry(IW + 0.9, 0.55, 0.45), rim, TX, 0.43, TZ + s * (ID / 2 + 0.22)); add(new THREE.BoxGeometry(0.45, 0.55, ID), rim, TX + s * (IW / 2 + 0.22), 0.43, TZ); }
  // ふちの上の丸い石（大きさをばらして、でこぼこ）
  const rock = (x, z, r, c) => { const o = add(new THREE.DodecahedronGeometry(r, 0), M(c), x, 0.7 + r * 0.45, z); o.scale.y = 0.6; o.rotation.set(r * 3, r * 7, 0); };
  let k = 0;
  for (let x = -IW / 2 - 0.2; x <= IW / 2 + 0.2; x += 0.62) for (const s of [-1, 1]) rock(TX + x, TZ + s * (ID / 2 + 0.22), 0.28 + (k++ % 3) * 0.05, [0x7a766e, 0x68645c, 0x8a867c][k % 3]);
  for (let z = -ID / 2 + 0.3; z <= ID / 2 - 0.2; z += 0.62) for (const s of [-1, 1]) rock(TX + s * (IW / 2 + 0.22), TZ + z, 0.27 + (k++ % 3) * 0.05, [0x7a766e, 0x68645c, 0x8a867c][k % 3]);
  // 湯ぶねの底とお湯（ふちの内がわにぴったり。お湯の面は 0.6）
  add(new THREE.BoxGeometry(IW, 0.1, ID), M(0x5a6a6a), TX, 0.2, TZ);
  const water = add(new THREE.BoxGeometry(IW, 0.36, ID), M(0x5fc0c8, { transparent: true, opacity: 0.82, emissive: 0x0a3a40 }), TX, 0.43, TZ); water.castShadow = false; water.userData.noMerge = true; // ゆれるお湯はまとめない
  // 奥の竹のかき（体が通らない高さ 2.2）
  const bam = [0x8aa04a, 0x7a9440, 0x9ab05a];
  for (let x = -ONSEN.w / 2 + 0.12; x < ONSEN.w / 2; x += 0.24) add(new THREE.CylinderGeometry(0.11, 0.11, 2.2, 8), M(bam[Math.round(x * 4 + 20) % 3]), x, 1.1 + 0.16, -ONSEN.d / 2 + 0.2);
  for (const y of [0.7, 1.7]) add(new THREE.BoxGeometry(ONSEN.w, 0.1, 0.08), M(0x5a4a2a), 0, y + 0.16, -ONSEN.d / 2 + 0.34);
  // 右の着がえ小屋（木の壁・かわらの屋根・入口ののれん）
  const HX = ONSEN.w / 2 - 0.95;
  add(new THREE.BoxGeometry(1.5, 2.3, 2.2), M(0xb07a48), HX, 0.16 + 1.15, -0.6);
  for (let i = 0; i < 5; i++) add(new THREE.BoxGeometry(1.5 + 0.02, 0.05, 2.22), M(0x8a5a33), HX, 0.4 + i * 0.45, -0.6);
  const roof = M(0x4a5a6a);
  for (const s of [-1, 1]) { const r = add(new THREE.BoxGeometry(1.1, 0.1, 2.6), roof, HX + s * 0.42, 2.72, -0.6); r.rotation.z = -s * 0.5; }
  add(new THREE.BoxGeometry(0.12, 0.12, 2.6), M(0x3a4a5a), HX, 2.95, -0.6);
  const noren = [0xc83a3a, 0x2e4a8a];
  for (let i = 0; i < 3; i++) add(new THREE.BoxGeometry(0.3, 0.7, 0.04), M(noren[i % 2]), HX - 0.38 + i * 0.38, 1.85, 0.53);
  // 看板（♨ の湯気の形を板に描く）
  const c = document.createElement('canvas'); c.width = 128; c.height = 64; const x2 = c.getContext('2d');
  x2.fillStyle = '#f6ead0'; x2.fillRect(0, 0, 128, 64); x2.strokeStyle = '#6a3a1a'; x2.lineWidth = 6; x2.strokeRect(3, 3, 122, 58);
  x2.fillStyle = '#c83a3a'; x2.font = '900 40px "BIZ UDPGothic",sans-serif'; x2.textAlign = 'center'; x2.textBaseline = 'middle'; x2.fillText('ゆ', 64, 34);
  const sign = add(new THREE.BoxGeometry(0.9, 0.45, 0.06), [M(0x6a4a2a), M(0x6a4a2a), M(0x6a4a2a), M(0x6a4a2a), new THREE.MeshLambertMaterial({ map: new THREE.CanvasTexture(c) }), M(0x6a4a2a)], HX, 2.35, 0.54);
  sign.castShadow = false;
  // 湯気：やわらかい丸の絵の板（いつもカメラを向く）が、お湯の面から上って消える
  const sc = document.createElement('canvas'); sc.width = sc.height = 64; const sx = sc.getContext('2d'), gr = sx.createRadialGradient(32, 32, 2, 32, 32, 30);
  gr.addColorStop(0, 'rgba(255,255,255,0.9)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); sx.fillStyle = gr; sx.fillRect(0, 0, 64, 64);
  const stex = new THREE.CanvasTexture(sc), steam = [];
  for (let i = 0; i < 34; i++) { const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: stex, transparent: true, depthWrite: false, opacity: 0 })); g.add(sp); steam.push({ sp, x: TX + (Math.random() - 0.5) * IW * 0.9, z: TZ + (Math.random() - 0.5) * ID * 0.9, p: i / 34, sp0: 0.7 + Math.random() * 0.6 }); }
  const wc = new THREE.Color();
  g.userData.update = (t) => {
    for (const q of steam) { const u = (t * 0.16 + q.p) % 1; q.sp.position.set(q.x + Math.sin(t * 0.7 + q.p * 9) * 0.25 * u, 0.65 + u * 2.6, q.z + u * 0.3); q.sp.scale.setScalar(q.sp0 + u * 1.2); q.sp.material.opacity = (u < 0.2 ? u / 0.2 : 1 - (u - 0.2) / 0.8) * 0.75; }
    water.material.emissive.copy(wc.setHex(0x0a3a40).multiplyScalar(1 + Math.sin(t * 2.2) * 0.25)); water.position.y = 0.43 + Math.sin(t * 1.7) * 0.008;
  };
  g.userData.tub = { x: TX, z: TZ, w: IW, d: ID, y: 0.61 };
  return g;
}

export async function startCare({ config, VT }) {
  const T = window.TOWN; if (!T || !T.scene || T.care) return null;
  T.care = { pending: true };
  addCss();
  const W = await whoami().catch(() => null);
  const live = !!(W && W.mode === 'live' && W.villager), local = !live && isLocal();
  const people = T.people || [];
  const meKey = live ? W.villager.key : local ? (new URLSearchParams(location.search).get('carev') || (people.find((p) => p.v && !chibiOf(p.v)) || people[0] || {}).v?.key) : null;
  const call = live ? (body) => api(W.config || config, '/play/care', body) : local ? localApi(config) : null;
  const meP = () => people.find((p) => p.v && p.v.key === meKey) || null;
  let S = null, err = '', panel = null;
  const load = async (body) => { try { S = await call(body); err = ''; } catch (e) { err = (e.body && e.body.error) || e.message || 'うまくいきませんでした'; if (!S) S = null; throw e; } finally { refresh(); } return S; };

  // ---------- 温泉を置く（通りのそばの、ほかの物にかからない所） ----------
  const ev = T.events, onsen = makeOnsen();
  let OP = null;
  if (ev && ev.free && ev.street) {
    const pts = []; for (let x = -ONSEN.w / 2 - 1; x <= ONSEN.w / 2 + 1; x += 1.2) for (let z = -ONSEN.d / 2 - 1; z <= ONSEN.d / 2 + 2.2; z += 1.2) pts.push([x, z]);
    const fits = (cx, cz, ry) => pts.every(([lx, lz]) => { const c = Math.cos(ry), s = Math.sin(ry); return ev.free(cx + lx * c + lz * s, cz - lx * s + lz * c); });
    for (let r = 12; r < 120 && !OP; r += 3) for (let k = 0, n = Math.max(16, Math.round(r)); k < n && !OP; k++) {
      const a = (k / n) * Math.PI * 2, x = ev.street.x + Math.cos(a) * r, z = ev.street.z + Math.sin(a) * r;
      const ry = Math.atan2(ev.street.x - x, ev.street.z - z); // 正面（入口）を通りの方へ
      const r4 = Math.round(ry / (Math.PI / 2)) * (Math.PI / 2);
      if (fits(x, z, r4)) OP = { x, z, ry: r4 };
    }
  }
  if (OP) {
    onsen.position.set(OP.x, 0, OP.z); onsen.rotation.y = OP.ry; T.scene.add(onsen); onsen.updateMatrixWorld(true);
    mergeStatic(onsen); // 動かない石・かき・小屋をまとめて描く（js/merge3d.js）。お湯・湯気はそのまま
    const c = Math.cos(OP.ry), s = Math.sin(OP.ry);
    for (let x = -ONSEN.w / 2 + 0.9; x <= ONSEN.w / 2 - 0.9; x += 1.4) for (let z = -ONSEN.d / 2 + 0.9; z <= ONSEN.d / 2 - 0.9; z += 1.4) T.addSolid(OP.x + x * c + z * s, OP.z - x * s + z * c, 1.0);
    const el = document.createElement('div'); el.className = 'btag gardentag'; el.textContent = '温泉'; const tag = new CSS2DObject(el); tag.position.set(0, 3.6, 0); onsen.add(tag);
    T.facilities = T.facilities || [];
    T.facilities.push({ kind: 'ev_onsen', box: new THREE.Box3().setFromObject(onsen), model: onsen, pick: onsen, open: () => openOnsen() });
  }

  // ---------- 自分の村人：吹き出しと見た目 ----------
  let bub = null, bEl = null, looks = null, onCh = null;
  function attach() {
    const p = meP(); if (!p || !p.ch || onCh === p.ch) return;
    onCh = p.ch;
    bEl = document.createElement('div'); bEl.className = 'cr-bub'; bEl.addEventListener('pointerup', (e) => { e.stopPropagation(); openCare(); }); bEl.addEventListener('pointerdown', (e) => e.stopPropagation());
    bub = new CSS2DObject(bEl); bub.position.set(0, 1.32, 0); p.ch.add(bub); // 町の吹き出し（p.bubble）と同じ高さ。出ている間は町の吹き出しを隠す（重ならない）
  }
  // 見た目は体の部品（parts）に付ける。近くで体が作り直された時（遠い時の軽い形 → 近い時の形）は付け直す
  function lookFix(p) {
    const P = p && p.ch && p.ch.userData.parts;
    if (!P || (looks && looks.P === P)) return;
    try { looks = makeLooks(p.ch); if (S) looks.set(S.care); } catch (e) { console.warn('お世話の見た目', e); looks = null; }
  }
  function refresh() {
    attach();
    if (bEl) {
      const w = S && S.wants && S.wants[0];
      bEl.className = 'cr-bub' + (!S ? ' ok' : !w ? ' ok' : w.k === 'zzz' ? ' zzz' : '');
      bEl.textContent = !S ? 'お世話する' : w ? w.text : 'ごきげん';
    }
    if (looks && S) looks.set(S.care);
    if (panel) panel.draw();
  }
  // 見えない間（家の中・遠く）は吹き出しを消す。時間で変わる分は 1 分ごとに手元で計算しなおす（受け口には聞かない）
  let last = performance.now(), clock = 0, recalc = 0;
  const tick = () => {
    const now = performance.now(), dt = Math.min(0.05, (now - last) / 1000); last = now; clock += dt;
    if (onsen.parent) onsen.userData.update(clock);
    const p = meP();
    lookFix(p);
    if (looks) looks.tick(clock);
    if (bub && p) { const far = Math.hypot(T.camera.position.x - p.ch.position.x, T.camera.position.z - p.ch.position.z) > 120; bub.visible = p.ch.visible !== false && !far; if (p.bubble) p.bubble.style.visibility = bub.visible ? 'hidden' : ''; }
    recalc += dt;
    if (S && S.care && recalc > 60) { recalc = 0; const s = careNow(config, S.care, Date.now()); S = { ...S, care: careOut(s), wants: careWants(config, s, Date.now()), night: careNight(config, Date.now()) ? 1 : 0 }; refresh(); }
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
  if (call) load().catch((e) => console.warn('お世話', e));

  // ---------- お世話の画面 ----------
  const coinHtml = () => `<span class="cr-coin">${icon('coins', { size: 16 })}<span>${S ? S.coin : '…'}</span></span>`;
  function sheet(title, { view = null, body }) {
    document.querySelectorAll('.crcard, .tevcard').forEach((x) => x.remove());
    const box = document.createElement('div'); box.className = 'crcard'; box.setAttribute('role', 'dialog'); box.setAttribute('aria-modal', 'true'); box.setAttribute('aria-label', title);
    box.innerHTML = `<div class="cr-box"><div class="cr-top"><b></b><span class="cr-c"></span><button type="button" class="cr-x" aria-label="閉じる" title="閉じる">${icon('x', { size: 20 })}</button></div>${view ? '<div class="cr-view"></div>' : ''}<div class="cr-body"></div></div>`;
    box.querySelector('.cr-top b').textContent = title;
    document.body.append(box);
    let open = true; const closers = [];
    const close = () => { if (!open) return; open = false; closers.forEach((f) => f()); box.remove(); if (panel && panel.box === box) panel = null; document.removeEventListener('keydown', onKey); };
    const onKey = (e) => { if (e.key === 'Escape') close(); };
    document.addEventListener('keydown', onKey);
    box.querySelector('.cr-x').onclick = close;
    box.addEventListener('pointerdown', (e) => { if (e.target === box) close(); });
    const P = { box, close, closers, el: box.querySelector('.cr-body'), draw: () => { box.querySelector('.cr-c').innerHTML = coinHtml(); body(P); } };
    if (view) view(box.querySelector('.cr-view'), P);
    panel = P; P.draw();
    return P;
  }
  const msg = { text: '', err: false };
  const run = async (body, ok) => { msg.text = '…'; msg.err = false; refresh(); try { const j = await load(body); msg.text = typeof ok === 'function' ? ok(j) : ok; msg.err = false; } catch (e) { msg.text = err; msg.err = true; if (body && body.t === 'buy') await load().catch(() => {}); } refresh(); }; // 値段が変わった（409）時などは、新しい値段を読み直す
  const btn = (label, fn, { sub = false, dis = false, ic = '' } = {}) => { const b = document.createElement('button'); b.type = 'button'; b.className = 'cr-btn' + (sub ? ' sub' : ''); b.innerHTML = (ic ? icon(ic, { size: 18 }) : '') + `<span>${esc(label)}</span>`; b.disabled = dis; b.onclick = fn; return b; };
  const name = () => { const p = meP(); return p ? (p.v.display || p.v.name || '村人') : '村人'; };

  let tab = 'care';
  function openCare() {
    if (!call) return;
    msg.text = ''; tab = 'care';
    sheet(`${name()}のお世話`, { view: meView, body: (P) => {
      const el = P.el; el.innerHTML = '';
      if (!S) { el.innerHTML = `<div class="cr-msg${err ? ' err' : ''}">${esc(err || '読みこんでいます…')}</div>`; return; }
      const s = S.care;
      for (const [k, lab, col] of BARS) { const v = Math.round(s[k]); el.insertAdjacentHTML('beforeend', `<div class="cr-bar"><span>${lab}</span><i><u style="width:${v}%;background:${v < 25 ? '#d8503a' : col}"></u></i><em>${v}</em></div>`); }
      el.insertAdjacentHTML('beforeend', `<div class="cr-say">${esc(s.sl ? 'すやすや寝ています（朝になると起きます）' : s.cold ? '風邪をひいています（お薬・温泉・ひと晩ねると治ります）' : (S.wants[0] || {}).text ? `「${S.wants[0].text}」` : '「ごきげん！」')}</div>`);
      const tb = document.createElement('div'); tb.className = 'cr-tabs';
      for (const [k, l] of [['care', 'お世話'], ['food', 'ごはん'], ['ms', 'ミッション']]) { const b = document.createElement('button'); b.type = 'button'; b.textContent = l; b.setAttribute('aria-pressed', String(tab === k)); b.onclick = () => { tab = k; msg.text = ''; P.draw(); }; tb.append(b); }
      el.append(tb);
      if (tab === 'care') {
        const g = document.createElement('div'); g.className = 'cr-acts';
        const med = (S.have || {})[S.medicine.item] || 0;
        g.append(btn('ごはん', () => { tab = 'food'; P.draw(); }, { ic: 'apple' }));
        g.append(btn(`お薬（${med}）`, () => run({ t: 'medicine' }, '風邪が治った！'), { ic: 'heart', dis: !med }));
        g.append(btn(`温泉 ${S.onsen.price}`, () => { P.close(); goOnsen(); }, { ic: 'waves' }));
        g.append(s.sl ? btn('起こす', () => run({ t: 'wake' }, 'おはよう！'), { ic: 'sun', sub: true }) : btn('寝かせる', () => run({ t: 'sleep' }, 'おやすみなさい'), { ic: 'moon' }));
        g.append(btn('スーパーへ', () => { P.close(); goSuper(); }, { ic: 'backpack', sub: true }));
        g.append(btn('家を見る', () => { P.close(); goHome(); }, { ic: 'house', sub: true }));
        el.append(g);
      } else if (tab === 'food') {
        const own = Object.entries(S.have || {}).filter(([it, n]) => n > 0 && S.shop.some((x) => x.item === it));
        if (!own.length) el.insertAdjacentHTML('beforeend', '<div class="cr-say">食べ物がありません。スーパーで買えます</div>');
        for (const [it, n] of own) { const f = S.shop.find((x) => x.item === it); const r = document.createElement('div'); r.className = 'cr-row'; r.innerHTML = `${img(it)}<span class="nm">${esc(f.name)} × ${n}</span><small>おなか +${f.full}</small>`; r.append(btn('食べる', () => run({ t: 'eat', item: it }, `${f.name}をおいしく食べた`))); el.append(r); }
        el.append(btn('スーパーで買う', () => { P.close(); goSuper(); }, { sub: true, ic: 'backpack' }));
      } else {
        const M = S.missions || { daily: [], weekly: [] };
        for (const [h, list] of [['きょうのミッション', M.daily], ['今週のミッション', M.weekly]]) {
          el.insertAdjacentHTML('beforeend', `<div class="cr-h">${h}</div>`);
          for (const m of list) { const r = document.createElement('div'); r.className = 'cr-row'; r.innerHTML = `<span class="nm">${esc(m.name)}</span><small>${m.have}/${m.n}</small>`; r.append(m.done ? btn('済み', () => {}, { sub: true, dis: true }) : btn(`+${m.coin}`, () => run({ t: 'claim', id: m.id }, (j) => `島コイン +${(j.claimed || {}).coin || 0}`), { ic: 'coins', dis: m.have < m.n })); el.append(r); }
        }
      }
      el.insertAdjacentHTML('beforeend', `<div class="cr-msg${msg.err ? ' err' : ''}">${esc(msg.text)}</div>`);
    } });
  }
  // 画面の上の小さな景色：自分の村人（汚れ・風邪の見た目も同じ）
  function meView(view, P) {
    const p = meP(); if (!p) return;
    const r = mini(view, 0xa9d8f2);
    const ch = makeCharacter(skinSrc(p.v), { slim: skinSlim(p.v), chibi: chibiOf(p.v) }); ch.traverse((o) => { if (o.isMesh) o.castShadow = true; }); r.scene.add(ch);
    const lk = makeLooks(ch); const upd = () => S && lk.set(S.care);
    const fl = new THREE.Mesh(new THREE.CylinderGeometry(1.6, 1.6, 0.2, 24), new THREE.MeshLambertMaterial({ color: 0x86c45a })); fl.position.y = -0.1; fl.receiveShadow = true; r.scene.add(fl);
    r.cam.position.set(1.7, 1.9, 4.9); r.orbit.target.set(0, 1.0, 0); r.orbit.minDistance = 2.4; r.orbit.maxDistance = 7;
    r.loop((t) => { upd(); if (S && S.care.sl) { animate(ch, 'idle', t); ch.userData.parts.head.rotation.x = 0.35; } else { const tired = S && S.wants && S.wants.length; animate(ch, tired ? 'idle' : 'wave', t, (t % 3) / 3); if (tired) { const Pp = ch.userData.parts; Pp.rarm.rotation.set(0.05, 0, -0.05); Pp.larm.rotation.set(-0.05, 0, 0.05); Pp.head.rotation.set(0.12, 0, 0); } } lk.tick(t); }); // 困っている時は伸びをしない（腕を下げて少しうつむく）
    P.closers.push(r.dispose);
  }
  function mini(view, bg) {
    const renderer = new THREE.WebGLRenderer({ antialias: true }); renderer.setPixelRatio(Math.min(devicePixelRatio, 2)); renderer.shadowMap.enabled = true; renderer.setClearColor(bg); view.append(renderer.domElement);
    const scene = new THREE.Scene(); scene.add(new THREE.HemisphereLight(0xfff8ee, 0x4a3e32, 1.0));
    const sun = new THREE.DirectionalLight(0xfff0d8, 1.4); sun.position.set(3, 8, 5); sun.castShadow = true; sun.shadow.mapSize.set(1024, 1024); Object.assign(sun.shadow.camera, { left: -6, right: 6, top: 6, bottom: -6 }); scene.add(sun);
    const cam = new THREE.PerspectiveCamera(36, 1, 0.05, 200), orbit = new OrbitControls(cam, renderer.domElement); orbit.enablePan = false; orbit.enableDamping = true; orbit.maxPolarAngle = 1.35;
    const fit = () => { const w = view.clientWidth || 300, h = view.clientHeight || 160; renderer.setSize(w, h); cam.aspect = w / h; cam.updateProjectionMatrix(); };
    const ro = new ResizeObserver(fit); ro.observe(view); fit();
    let fn = null; const t0 = performance.now();
    renderer.setAnimationLoop(() => { const t = (performance.now() - t0) / 1000; if (fn) fn(t); orbit.update(); renderer.render(scene, cam); });
    return { scene, cam, orbit, sun, loop: (f) => { fn = f; }, dispose: () => { renderer.setAnimationLoop(null); ro.disconnect(); orbit.dispose(); renderer.dispose(); } };
  }

  // ---------- スーパー（食べ物の店） ----------
  function openShop() {
    if (!call) { const p = T.events && T.events.open; if (p) T.events.open('super'); return; }
    msg.text = '';
    sheet('スーパー', { body: (P) => {
      const el = P.el; el.innerHTML = '';
      if (!S) { el.innerHTML = `<div class="cr-msg${err ? ' err' : ''}">${esc(err || '読みこんでいます…')}</div>`; return; }
      const nx = S.pxNext ? new Date(S.pxNext + 9 * 3600e3) : null;
      el.insertAdjacentHTML('beforeend', `<div class="cr-h">値段は売れ行きで変わる・↑↓はきのう比${nx ? `・次は ${nx.getUTCHours()}時` : ''}</div>`);
      const rows = [...S.shop.map((f) => ({ ...f, sub: `おなか+${f.full}` })), { ...S.medicine, sub: '風邪に' }];
      for (const f of rows) {
        const r = document.createElement('div'); r.className = 'cr-row cr-px'; const n = (S.have || {})[f.item] || 0;
        r.innerHTML = `${img(f.item)}<span class="nm">${esc(f.name)}${n ? `<small> 持${n}</small>` : ''}<small class="sb">${esc(f.sub)}</small></span>${pxMark(f)}`;
        r.append(btn(`${f.price}`, () => run({ t: 'buy', item: f.item, n: 1, price: f.price }, `${f.name}を買った`), { ic: 'coins', dis: S.coin < f.price }));
        el.append(r);
      }
      el.insertAdjacentHTML('beforeend', `<div class="cr-msg${msg.err ? ' err' : ''}">${esc(msg.text)}</div>`);
    } });
  }
  // ---------- 温泉 ----------
  let soak = 0;
  function openOnsen() {
    if (!call) return;
    msg.text = '';
    sheet('温泉', { view: (view, P) => {
      const r = mini(view, 0xa9d8f2), g = makeOnsen(); r.scene.add(g);
      const fl = new THREE.Mesh(new THREE.BoxGeometry(ONSEN.w + 2, 0.2, ONSEN.d + 2), new THREE.MeshLambertMaterial({ color: 0x86c45a })); fl.position.y = -0.1; fl.receiveShadow = true; r.scene.add(fl);
      r.cam.position.set(4.5, 6.5, 8.5); r.orbit.target.set(-0.3, 0.6, 0.4); r.orbit.minDistance = 4; r.orbit.maxDistance = 14;
      // 入った時：自分の村人がお湯につかる（肩までお湯。ふち・底にめり込まない深さ）
      const p = meP(); let ch = null;
      if (p) { ch = makeCharacter(skinSrc(p.v), { slim: skinSlim(p.v), chibi: chibiOf(p.v) }); ch.scale.setScalar(0.9); const tb = g.userData.tub; ch.position.set(tb.x + 0.6, 0.25, tb.z - 0.4); ch.rotation.y = 0.5; ch.visible = false; g.add(ch); }
      r.loop((t) => { g.userData.update(t); if (ch) { ch.visible = soak > performance.now(); if (ch.visible) { animate(ch, 'idle', t); const Pp = ch.userData.parts; Pp.rleg.rotation.x = Pp.lleg.rotation.x = -1.4; Pp.rarm.rotation.z = -0.5; Pp.larm.rotation.z = 0.5; Pp.head.rotation.z = Math.sin(t * 0.8) * 0.12; } } });
      P.closers.push(r.dispose);
    }, body: (P) => {
      const el = P.el; el.innerHTML = '';
      if (!S) { el.innerHTML = `<div class="cr-msg">${esc(err || '読みこんでいます…')}</div>`; return; }
      el.insertAdjacentHTML('beforeend', `<div class="cr-say">入ると、せいけつ 100・たいちょうと すいみんも戻ります</div>`);
      el.insertAdjacentHTML('beforeend', `<div class="cr-row cr-px"><span class="nm">きょうの入浴料<small class="sb">きのう ${S.onsen.y}・ふだん ${S.onsen.base}</small></span>${pxMark(S.onsen)}</div>`);
      el.append(btn(`${S.onsen.price} 島コインで入る`, () => run({ t: 'onsen' }, () => { soak = performance.now() + 15000; return 'ぽかぽか、さっぱりした！'; }), { ic: 'waves', dis: S.coin < S.onsen.price || !!S.care.sl }));
      el.insertAdjacentHTML('beforeend', `<div class="cr-msg${msg.err ? ' err' : ''}">${esc(msg.text)}</div>`);
    } });
  }
  const fly = (x, z, d = 26) => { if (T.lookAt) return T.lookAt(x, z, d); const c = T.controls; if (!c) return; const dx = T.camera.position.x - c.target.x, dz = T.camera.position.z - c.target.z, k = d / Math.max(1, Math.hypot(dx, dz, T.camera.position.y - c.target.y)); c.target.set(x, 0, z); T.camera.position.set(x + dx * k, c.target.y + (T.camera.position.y - c.target.y) * k, z + dz * k); c.update(); };
  function goSuper() { const s = T.events && T.events.placed.find((p) => p.id === 'super'); if (s) fly(s.x, s.z); openShop(); }
  function goOnsen() { if (OP) fly(OP.x, OP.z); openOnsen(); }
  function goHome() { const p = meP(); if (p) fly(p.ch.position.x, p.ch.position.z, 18); }

  // 家を押した時、その家の人が中で寝ているか（自分の村人はお世話の「寝かせる」、ほかの人は夜の暮らしのまま）
  const sleepingIn = (v) => { if (!v) return false; if (v.key === meKey && S && S.care) return !!S.care.sl; const p = people.find((q) => q.v && q.v.key === v.key); return !!(p && p.mode === 'sleep' && p.sleepAt && p.sleepAt.inside); };

  T.care = { openCare, openShop, openOnsen, sleepingIn, onsen: OP ? { x: +OP.x.toFixed(1), z: +OP.z.toFixed(1), ry: OP.ry } : null, me: meKey, mode: live ? 'live' : local ? 'local' : 'none', state: () => S, looks: () => looks, reload: () => load() };
  return T.care;
}

// 野菜畑（テスト）を町に置く：畑・直売所・名札・当たり・畑の係の頭の上の「畑の係」・係の動き（js/garden3d.js）。
//   world.garden（tools/garden.js が毎日書く）と config.farming.garden（on・係・野菜）から作る。on でなければ何もしない。
//   ?farm=demo：見本（動画・確かめ用）。係 2 人が門の前から入り、耕す → 種をまく → 水やり → 育つ（早回し）→ 収穫 を順に見せる。
import * as THREE from 'three';
import { CSS2DObject } from 'three/addons/renderers/CSS2DRenderer.js';
import { makeGarden, makeStand, gardenSolids, makeGardenWork, GL, STAND_LOCAL, plotLocal } from './garden3d.js';
import { gardenCfg, vegStage } from './workshop.js';

const T = () => window.TOWN || {};
const DEMO = /[?&]farm=demo\b/.test(location.search);
// トップの島に野菜畑と直売所を出すか（本人の希望で 12/7 から本番には出さない）：config.farming.garden.top が true の時か、?test=1・?farm=demo の時だけ。
//   js/town.js も同じ決まりで、畑の上の木・岩を消す・当たりを置くのをやめる（出さない時は、そこはふつうの野原）
export const gardenOnTop = (config) => !!(config && config.farming && config.farming.garden && config.farming.garden.top === true) || DEMO || /[?&]test=1(&|$)/.test(location.search);

function setup() {
  const TW = T(), world = TW.world, config = TW.config;
  const G = world && world.garden, GC = gardenCfg(config || {});
  if (!G || !Array.isArray(G.plots) || !GC.on || !gardenOnTop(config)) return;
  const GA = makeGarden(G, config);
  TW.scene.add(GA.group);
  // 直売所（畑の右の柵の外）
  GA.group.updateWorldMatrix(true, true); const fieldBox = new THREE.Box3().setFromObject(GA.group); // 押すとカード（js/facilitycard.js）：畑の場所
  const stand = makeStand(); stand.position.set(STAND_LOCAL.x, 0, STAND_LOCAL.z); stand.rotation.y = STAND_LOCAL.rot; GA.group.add(stand);
  stand.updateWorldMatrix(true, true);
  (TW.facilities = TW.facilities || []).push({ kind: 'stand', box: new THREE.Box3().setFromObject(stand), model: stand }, { kind: 'garden', box: fieldBox, model: GA.group });
  // 当たり：柵と直売所（ほかの村人は柵の中へ入らない。門はあいている）
  for (const o of gardenSolids(GA)) TW.addSolid(o.x, o.z, o.r);
  for (const dx of [-0.75, 0.75]) { const w = GA.toWorld(STAND_LOCAL.x + dx, STAND_LOCAL.z); TW.addSolid(w.x, w.z, 0.85); }
  // 柵の中と直売所の上の草花（見た目だけの飾り）は隠す
  {
    const m4 = new THREE.Matrix4(), v = new THREE.Vector3();
    for (const inst of TW.decoInst || []) {
      let ch = false;
      for (let i = 0; i < inst.count; i++) {
        inst.getMatrixAt(i, m4); v.setFromMatrixPosition(m4); const l = GA.toLocal(v.x, v.z);
        const inG = Math.abs(l.x) < GL.FX + 0.5 && Math.abs(l.z) < GL.FZ + 0.5, inS = Math.abs(l.x - STAND_LOCAL.x) < 2 && Math.abs(l.z - STAND_LOCAL.z) < 1.8;
        if (inG || inS) { m4.makeTranslation(v.x, -60, v.z); inst.setMatrixAt(i, m4); ch = true; }
      }
      if (ch) inst.instanceMatrix.needsUpdate = true;
    }
  }
  // 名札（建物と同じ形）
  const tag = (text, lx, lz, y) => { const el = document.createElement('div'); el.className = 'btag gardentag'; el.textContent = text; const o = new CSS2DObject(el); const w = GA.toWorld(lx, lz); o.position.set(w.x, y, w.z); TW.scene.add(o); return o; };
  const fieldTag = tag(GC.name || '野菜畑', 0, GL.FZ, 3.0);
  const standTag = tag('直売所', STAND_LOCAL.x, STAND_LOCAL.z, 3.4);
  // 遠くから見ると「直売所」が「野菜畑」の真うしろに重なり、同じ札が 2 枚ずれて出ているように見える。重なる間は「直売所」を隠す
  {
    const prev = TW.scene.onBeforeRender; let n = 0;
    TW.scene.onBeforeRender = (...a) => {
      if (prev) prev(...a);
      if ((n++ & 3) !== 0) return;
      const A = fieldTag.element.getBoundingClientRect(), B = standTag.element.getBoundingClientRect();
      const hit = A.width > 0 && B.width > 0 && A.left < B.right + 4 && B.left < A.right + 4 && A.top < B.bottom + 2 && B.top < A.bottom + 2;
      const v = hit ? 'hidden' : '';
      if (standTag.element.style.visibility !== v) standTag.element.style.visibility = v;
    };
  }
  // 畑の係：名札の上に「畑の係」
  const keys = (GC.staff || []).map((s) => s && s.key).filter(Boolean);
  for (const p of TW.people || []) {
    if (!keys.includes(p.v.key) || !p.label) continue;
    p.label.classList.add('hasrole');
    const r = document.createElement('span'); r.className = 'roletag'; r.textContent = GC.role || '畑の係'; p.label.append(r);
  }
  // 次にまく野菜（tools/garden.js の rotation と同じ。季節ごと）
  GA.nextCrop = (i) => { const rot = (GC.rotation && GC.rotation[seasonNow()]) || Object.keys(GC.crops || { turnip: 1 }); return rot[(i + Math.floor(GA.today / 3)) % rot.length] || 'turnip'; };
  const demo = DEMO ? makeDemo(GA, keys) : null;
  const GW = makeGardenWork(GA, keys, { demo });
  TW.gardenStep = (p, dt, time) => GW.step(p, dt, time);
  // 放し飼いの動物（にわとりなど）は柵の中・直売所に入らない：描く前に、柵の外のいちばん近い所へ出す
  {
    const prev = TW.scene.onBeforeRender, PADX = GL.FX + 1.0, PADZ = GL.FZ + 1.0; // 体の長さの分だけ柵からはなす
    TW.scene.onBeforeRender = (...a) => {
      if (prev) prev(...a); // 先に町の動き（動物の位置）を当ててから、畑の外へ出す
      for (const A of TW.animals || []) {
        const o = A.o; if (!o || !o.visible) continue;
        const l = GA.toLocal(o.position.x, o.position.z);
        const inG = Math.abs(l.x) < PADX && Math.abs(l.z) < PADZ, inS = l.x > STAND_LOCAL.x - 1.9 && l.x < STAND_LOCAL.x + 1.9 && Math.abs(l.z - STAND_LOCAL.z) < 1.3;
        if (!inG && !inS) continue;
        const ex = inG ? [[PADX - l.x, PADX, l.z], [l.x + PADX, -PADX, l.z], [PADZ - l.z, l.x, PADZ], [l.z + PADZ, l.x, -PADZ]].sort((p, q) => p[0] - q[0])[0] : [0, l.x, l.z < STAND_LOCAL.z ? STAND_LOCAL.z - 1.3 : STAND_LOCAL.z + 1.3];
        const w = GA.toWorld(ex[1], ex[2]); o.position.x = w.x; o.position.z = w.z;
        o.updateMatrixWorld(true); // 描く前の行列の計算はもう済んでいるので、ここで計算しなおす
      }
    };
  }
  // 見本の &solo=1（動画用）：ほかの村人は描かない（畑の係だけを見せる）
  if (DEMO && /[?&]solo=1\b/.test(location.search)) { const prev = TW.scene.onBeforeRender; TW.scene.onBeforeRender = (...a) => { for (const p of TW.people || []) if (!keys.includes(p.v.key)) { p.ch.visible = false; if (p.label) p.label.style.opacity = '0'; } if (prev) prev(...a); }; }
  window.TOWN_GARDEN = { GA, GW, demo, keys };
  let last = performance.now();
  (function tick() { requestAnimationFrame(tick); const now = performance.now(), dt = Math.min(0.05, (now - last) / 1000); last = now; GA.update(now / 1000, dt); })();
}
function seasonNow() { const m = +new Date(Date.now() + 9 * 3600e3).toISOString().slice(5, 7); return m >= 3 && m <= 5 ? 'spring' : m >= 6 && m <= 8 ? 'summer' : m >= 9 && m <= 11 ? 'autumn' : 'winter'; }

// ---------- 見本（?farm=demo） ----------
//   区画 g0（前の段の左）の門の側のうねを使う：草 → 耕す → にんじんの種 → 水 → 早回しで育つ → 収穫。もう 1 人は となりで水やりと見回り
function makeDemo(GA, keys) {
  const [A, B] = keys, plot = 0, crop = 'carrot'; // 左の区画（門の前は通り道なので、門のすぐ内側では仕事をしない）
  for (let c = 0; c < 3; c++) GA.setCell(plot, 1, c, 'grass', null, 0); // 門の側のうねを草に（見本のはじめ）
  GA.setWet(plot, 0, true);
  const Q = {
    [A]: [{ t: 'till', plot, side: 'out' }, { t: 'sow', plot, side: 'out', crop }, { t: 'water', plot, side: 'out', crop }, { t: 'grow', plot, side: 'out', crop, dur: 7 }, { t: 'harvest', plot, side: 'out', crop }],
    [B]: [{ t: 'wait', dur: 3 }, { t: 'water', plot: 2, side: 'out', crop: GA.G.plots[2].crop }], // もう 1 人は右の区画（カメラと係の間を通らない）
  };
  const D = {
    on: true, who: [A, B].filter(Boolean), phase: 'はじめ', log: [],
    next(k) { const q = Q[k]; if (!q || !q.length) { if (k !== A) D.who = D.who.filter((x) => x !== k); return null; } /* もう 1 人は仕事を終えたら畑を出る（門で係とすれちがわない） */ const t = q.shift(); if (k === A && t.t !== 'wait') D.phase = t.t; return t; },
    // 育つ（早回し）：7 秒で 種 → 芽 → 育つ → 実る。何日目かは need（vegStage と同じ日数）で数える
    grow(t, r, tt) {
      const need = vegStage(GA.config, { crop, sown: GA.today, wet: [] }, GA.today + 99).need || 5, u = Math.min(1, tt / 6);
      const day = Math.round(u * need), sp = Math.max(1, Math.floor(need * 0.34));
      const st = day === 0 ? 'seed' : day <= sp ? 'sprout' : day < need ? 'grow' : 'ripe', k = st === 'grow' ? (day - sp) / Math.max(1, need - sp) : st === 'sprout' ? day / sp : 1;
      for (let c = 0; c < 3; c++) GA.setCell(t.plot, r, c, st, crop, k);
      GA.setWet(t.plot, day % 2 ? 0.6 : 1, true);
      D.day = day; D.need = need;
    },
  };
  // 係 2 人を門の前へ（見本のはじめ）・朝 9 時
  if (T().setHour) T().setHour(9);
  const put = () => { const ps = (T().people || []).filter((p) => D.who.includes(p.v.key)); ps.forEach((p) => { const b = p.v.key !== A, w = GA.toWorld(b ? 5.4 : 2.0, GL.FZ + (b ? 1.5 : 1.3)); /* もう 1 人は遠くから（門で重ならないよう、少しおくれて着く） */ p.pos.x = w.x; p.pos.z = w.z; p.ch.position.set(w.x, 0, w.z); }); };
  put();
  D.put = put;
  D.plotWorld = (i = plot) => { const pl = plotLocal(i); return GA.toWorld(pl.x, pl.z); };
  return D;
}

(function wait(n = 0) {
  const TW = T();
  if (TW && TW.walk && TW.people && TW.scene && TW.world && TW.config && TW.addSolid) { try { setup(); } catch (e) { console.error('garden', e); } return; }
  if (n < 600) setTimeout(() => wait(n + 1), 100);
})();

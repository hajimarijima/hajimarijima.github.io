// 町割り（建物を置く場所の決まり）。tools/sim.js・js/town.js・テストで共通（three は使わない）。
//   config.townPlan に書く。場所はどれも拠点（world.square）からのずれ（dx, dz）なので、拠点がどこでも同じ形になる。
//   ・集会所（hall）：町のまん中。場所だけ空けておく（形が決まったら、buildings の 'hall' の種類で建てる）
//   ・広場（plaza）：集会所の前（拠点のたき火から来る側）。木・岩・建物を置かない
//   ・区（districts）：住む区（広場を輪で囲む）、仕事の区（住む区と分けた所）。区ごとに輪の半径・間・向き
//   ・buildings：どの建物がどの区か（書いていない建物は、区・広場・集会所をよけて前の区画に建てる）
//   区や建物の種類は config に足すだけで増やせる（区は around か dx・dz、rings、spacing、fit、face）
import { shoreDist, bridgeDist, islandAt, inFlat, MAIN } from './island.js';
import { tentCandidates, tentCfg, inTent } from './tents.js';

const ang = (a, b) => Math.atan2(b.z - a.z, b.x - a.x);
const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const r2 = (v) => +v.toFixed(2);
// 向き：b.rot は (x, z) から見て (cx, cz) を向く角度（sim.js の小屋と同じ式）
export const faceTo = (x, z, c) => +Math.atan2(-(x - c.x), -(z - c.z)).toFixed(3);

// config.townPlan が使えるか（島の町で、拠点が決まっている時だけ）
export function planOn(world, config) {
  const P = config && config.townPlan;
  return !!(P && P.on !== false && world && world.islands && world.square && world.square.leveled);
}
const at = (world, o) => ({ x: r2(world.square.x + (o.dx || 0)), z: r2(world.square.z + (o.dz || 0)) });
// 集会所・広場の場所（{ x, z, r, rot, name }）
export function hallOf(world, config) { const H = config.townPlan.hall; return H ? { ...at(world, H), r: H.r || 6, rot: H.rot ?? faceTo(world.square.x + (H.dx || 0), world.square.z + (H.dz || 0), config.townPlan.plaza ? at(world, config.townPlan.plaza) : world.square), name: H.name || '集会所' } : null; }
// これから建てる予定の建物の場所（config.townPlan.soon：[{ id, name, s, v, r }]。通りの町の s・v で置く）。
//   中身はまだなので、町の画面では黒いシルエットと「？」だけ出す。向きは集会所の方。ほかの建物はここに建てない（pickSlot）
//   本番には出さない（本人の OK がまだ。12/7）：config.townPlan.soonOn が true の時か、画面の ?test=1 の時だけ。出さない時は予定地も取らない（木・岩・ほかの建物もふつうに置く）
export const soonOn = (config) => !!(config && config.townPlan && config.townPlan.soonOn === true) || (typeof location !== 'undefined' && /[?&]test=1(&|$)/.test(location.search || ''));
export function soonSites(world, config) {
  const P = config && config.townPlan, L = (P && P.soon) || [];
  if (!L.length || !soonOn(config) || !planOn(world, config)) return [];
  const ST = streetOf(world, config), hall = hallOf(world, config);
  if (!ST) return [];
  return L.map((q) => { const p0 = ST.at(q.s, q.v), p = { x: r2(p0.x), z: r2(p0.z) }; return { id: q.id, name: q.name || '名前募集中', x: p.x, z: p.z, r: q.r || 5, rot: hall ? faceTo(p.x, p.z, hall) : 0, kind: q.kind || 'church' }; });
}
export function plazaOf(world, config) { const Q = config.townPlan.plaza; return Q ? { ...at(world, Q), r: Q.r || 5, name: Q.name || '広場' } : null; }
// 区の中心
export function districtCenter(world, config, id) {
  const D = config.townPlan.districts[id];
  if (!D) return null;
  if (D.around === 'plaza') return plazaOf(world, config);
  if (D.around === 'hall') return hallOf(world, config);
  return at(world, D);
}
// 区のはば（外の輪＋建物の大きさ）
export const districtR = (D) => Math.max(0, ...(D.rings || [0])) + (D.fit || 4.7);
// その建物の種類の区（'home'・'work'・'hall'・'plaza'。書いていなければ null）
// はじまり島の建物か（橋の向こうの島に建てた小屋は、町割りの区・番号・道に入れない）
const onMainB = (world, b) => !(world.islands && world.islands.length) || (islandAt(world, b.x, b.z, -3) || { id: MAIN }).id === MAIN;
export function zoneOf(config, type) { const P = config && config.townPlan; return (P && P.buildings && P.buildings[type]) || null; }

// 通りの町（住む区の layout: 'street'）：拠点（たき火）から集会所へまっすぐ大通り。広場は大通りのとちゅう。
//   場所は大通りにそったものさし (s, v) で書く。s：拠点から大通りぞいに進んだ長さ、v：大通りから横へのずれ（+ が左右どちらかは axis で決まる）
//   axis：大通りの向き [dx, dz]。slots：小屋の場所 [[s, v], …]（この順に 1 号、2 号…）。street：小屋の前の道の v、cross：横の道の s
export function streetOf(world, config) {
  const P = config && config.townPlan;
  if (!P || !world || !world.square) return null;
  const id = Object.keys(P.districts || {}).find((k) => P.districts[k].layout === 'street');
  if (!id) return null;
  const D = P.districts[id], ax = D.axis || [1, 0], A = Math.atan2(ax[1], ax[0]);
  const d = { x: Math.cos(A), z: Math.sin(A) }, n = { x: -d.z, z: d.x }, S = world.square;
  const at = (s, v) => ({ x: S.x + d.x * s + n.x * v, z: S.z + d.z * s + n.z * v });
  const sv = (p) => ({ s: (p.x - S.x) * d.x + (p.z - S.z) * d.z, v: (p.x - S.x) * n.x + (p.z - S.z) * n.z });
  return { id, D, A, d, n, at, sv };
}
// 通りの町の、決まった道（大通り・小屋の前の道・横の道）。[{ s1, v1, s2, v2, w, kind }]
function streetLines(world, config, ST) {
  const D = ST.D, hall = hallOf(world, config), plaza = plazaOf(world, config);
  const HS = hall ? ST.sv(hall).s : 40, PS = plaza ? ST.sv(plaza).s : null, PR = plaza ? plaza.r : 0;
  const s0 = world.square.r + 0.3, V = D.street || 22, C = D.cross || [];
  const sEnd = Math.max(HS + (hall ? hall.r : 0) + 1, ...C);
  const out = [];
  if (PS != null) { out.push({ s1: s0, v1: 0, s2: PS - PR + 0.3, v2: 0, w: D.avenue || 3.6, kind: 'gate' }); out.push({ s1: PS + PR - 0.3, v1: 0, s2: HS - (hall ? hall.r : 0) + 1.8, v2: 0, w: (D.avenue || 3.6) - 0.4, kind: 'gate' }); }
  for (const s of C) out.push({ s1: s, v1: -V, s2: s, v2: V, w: D.road || 2.2, kind: 'ring' });
  for (const v of [-V, V]) out.push({ s1: D.streetFrom ?? 3, v1: v, s2: Math.min(sEnd, Math.max(...C, HS)), v2: v, w: D.road || 2.2, kind: 'ring' });
  // 拠点の裏の小屋の区の小道（config の lanes：[s1, v1, s2, v2, はば]）。小屋の並びの前を通って、前の道・拠点の丸につなぐ
  for (const L of D.lanes || []) out.push({ s1: L[0], v1: L[1], s2: L[2], v2: L[3], w: L[4] || 1.8, kind: 'ring' });
  return out;
}
// 小屋の向き：集会所より奥の小屋は、まっすぐ拠点の側（大通りと同じ向き。ななめにしない）を向く。ほかは大通りの方（同じ s の大通りの上）を向く
const streetFace = (world, config, ST, s, v) => { const hall = hallOf(world, config), HS = hall ? ST.sv(hall).s : Infinity; return s > HS + 2 ? ST.at(s - 10, v) : ST.at(s, 0); };

// 区ごとの、建てる場所の候補（地形だけで決まる。建物・畑はあとで pickSlot が見る）。
//   [{ id: 'home:輪:番号', zone, ring, x, z, rot }]。内側の輪から順
const cache = new WeakMap();
export function planSlots(world, config) {
  const key = JSON.stringify([config.townPlan, world.square.x, world.square.z, (world.islands || [])[0], (world.bridges || []).length]);
  const c = cache.get(world);
  if (c && c.key === key) return c.slots;
  const P = config.townPlan, plaza = plazaOf(world, config), hall = hallOf(world, config);
  const main = (world.islands || []).find((i) => i.id === MAIN);
  const sp = world.special || {};
  const coast = [sp.coast, sp.coast2, sp.coast3].filter(Boolean);
  const { perTent, maxTents, on: tentOn } = tentCfg(config);
  const tents = tentOn ? tentCandidates(world.square, perTent).slice(0, maxTents) : []; // テントをやめた町（config.tent.on: false）は、テントの場所を空けない
  const ids = Object.keys(P.districts || {});
  const out = [];
  for (const id of ids) {
    const D = P.districts[id], C = districtCenter(world, config, id), fit = D.fit || 4.7;
    // 通りの町の住む区：slots の順に 1 号、2 号…（海・池・橋・岸の建物・やぶ・たき火・チェスト・広場・集会所にかかる所は使わない）
    if (D.layout === 'street') {
      const ST = streetOf(world, config);
      if (!ST || ST.id !== id) continue;
      let seq = 0;
      // 3 つめ（あれば）：その場所だけの決まり { shore：岸からの余白、face：向く所 [s, v] }
      (D.slots || []).forEach(([s, v, o], k) => {
        const q = ST.at(s, v), x = r2(q.x), z = r2(q.z), p = { x, z };
        const isl = islandAt(world, x, z, 0);
        if (!isl || isl.id !== MAIN || !main || shoreDist(main, x, z) < fit + ((o && o.shore) ?? D.shore ?? 2.5)) return;
        if (!inFlat(world, x, z, fit + 1)) return; // 大きな島：平らな所の中だけ（丘・川の上に建てない）
        if (world.pond && dist(p, world.pond) < world.pond.r + fit + 1.5) return;
        if ((world.bridges || []).some((b) => bridgeDist(b, x, z) < fit + 3.5)) return;
        if (coast.some((q2) => dist(p, q2) < fit + 5)) return;
        if ((world.bushes || []).some((b) => dist(p, b) < fit + 1)) return;
        if (world.campfire && dist(p, world.campfire) < fit + 2.5) return;
        if (world.square && dist(p, world.square) < world.square.r + fit - 1) return;
        if (world.chest && dist(p, world.chest) < fit + 1.5) return;
        if (tents.some((t) => inTent(t, x, z, fit + 0.6))) return;
        if (plaza && dist(p, plaza) < plaza.r + fit + 1.5) return;
        if (hall && dist(p, hall) < hall.r + 3.6) return;
        out.push({ id: `${id}:s:${k}`, zone: id, ring: 0, x, z, rot: faceTo(x, z, o && o.face ? ST.at(o.face[0], o.face[1]) : streetFace(world, config, ST, s, v)), s, v, seq: ++seq });
      });
      continue;
    }
    if (!C) continue;
    // 門（拠点の側の、広場へ入る道）は空けておく
    const gateA = D.gate && plaza ? ang(plaza, world.square) : null;
    const others = ids.filter((o) => o !== id && (D.keepOut || []).includes(o)).map((o) => ({ c: districtCenter(world, config, o), r: districtR(P.districts[o]) }));
    const own = world.buildings.filter((b) => zoneOf(config, b.type) === id && onMainB(world, b));
    const ordered = D.order === 'clockwise' && gateA != null;
    (D.rings || [0]).forEach((R, ri) => {
      const n = R ? Math.max(1, Math.floor((2 * Math.PI * R) / (D.spacing || 8))) : 1;
      // もう建っている区の建物が輪の上にあれば、そこに輪の目をそろえる（建っている家は動かさない）
      //   order: 'clockwise' の区は、いつも門から決まった目（建物の場所で目がずれない。番号順に並べるため）
      const on = !ordered && own.find((b) => Math.abs(dist(b, C) - R) < 1.6);
      //   番号順の区は、門のまん中に目を 1 つ置いて（門なので使わない）、そのとなりから 1 号、2 号…（門の道がひろく空く）
      const off = on ? ang(C, on) : gateA != null ? gateA + (ordered ? 0 : Math.PI / n) : (D.off || 0) + ri * 0.37;
      for (let k = 0; k < n; k++) {
        const a = off + (k / n) * Math.PI * 2;
        const x = r2(C.x + Math.cos(a) * R), z = r2(C.z + Math.sin(a) * R);
        const p = { x, z };
        if (R && gateA != null && Math.abs(Math.atan2(Math.sin(a - gateA), Math.cos(a - gateA))) < D.gate) continue;
        const isl = islandAt(world, x, z, 0);
        if (!isl || isl.id !== MAIN || !main || shoreDist(main, x, z) < fit + 4) continue;
        if (!inFlat(world, x, z, fit + 1)) continue; // 大きな島：平らな所の中だけ
        if (world.pond && dist(p, world.pond) < world.pond.r + fit + 1.5) continue;
        if ((world.bridges || []).some((b) => bridgeDist(b, x, z) < fit + 3.5)) continue;
        if (coast.some((q) => dist(p, q) < fit + 5)) continue;
        if ((world.bushes || []).some((b) => dist(p, b) < fit + 1)) continue;
        if (world.campfire && dist(p, world.campfire) < fit + 2.5) continue;
        if (ordered && world.square && dist(p, world.square) < world.square.r + fit - 1) continue; // 拠点（たき火の丸）にかからない
        if (world.chest && dist(p, world.chest) < fit + 1.5) continue;
        if (tents.some((t) => inTent(t, x, z, fit + 0.6))) continue;
        if (plaza && dist(p, plaza) < plaza.r + fit + 1.5) continue;
        // 番号順の区は、集会所の予定地を輪の内側に入れる（小屋の奥行きの半分＋すき間だけ空ける）
        if (hall && dist(p, hall) < hall.r + (ordered ? 3.6 : fit + 1.5)) continue;
        if (others.some((o) => o.c && dist(p, o.c) < o.r + fit)) continue;
        // 広場から離れた区（dx・dz で決めた区）は、広場より区の中心に近い所だけ（住む所と分ける）
        if (!D.around && plaza && dist(p, plaza) < dist(p, C)) continue;
        // ほかの区の場所（通りの町の小屋の場所など）にかからない
        if (out.some((s) => s.zone !== id && dist(s, p) < Math.max(D.gap || 7.6, (P.districts[s.zone] || {}).gap || 7.6))) continue;
        if (out.some((s) => s.zone === id && dist(s, p) < (D.gap || 7.6))) continue; // 内側の輪の目に近すぎる所は使わない（どの 2 つも gap 以上はなれる）
        const face = D.face === 'plaza' && plaza ? plaza : D.face === 'hall' && hall ? hall : R ? C : plaza || C;
        // turn：門から時計回りに何度目か（上から見て北が上・東が右の時の時計回り＝角度 atan2(z, x) が増える向き）
        const turn = gateA != null ? +(((a - gateA) % (2 * Math.PI) + 2 * Math.PI) % (2 * Math.PI)).toFixed(4) : 0;
        out.push({ id: `${id}:${ri}:${k}`, zone: id, ring: ri, x, z, rot: faceTo(x, z, face), turn });
      }
    });
    // 番号順の区：内側の輪から、門から時計回りに 1, 2, 3…（seq）
    if (ordered) out.filter((s) => s.zone === id).sort((a, b) => a.ring - b.ring || a.turn - b.turn).forEach((s, i) => { s.seq = i + 1; });
  }
  cache.set(world, { key, slots: out });
  return out;
}

// 区の中の、今あいている場所を 1 つ（なければ null）。
//   near：近づけたい所（投票で選ばれた所など）。内側の輪から順、同じ輪では near（なければ同じ区の建物）に近い順
//   reserved：ほかに取っておく場所 [{ x, z }]（投票で決まって建てる前の場所）
export function pickSlot(world, config, zone, { near = null, reserved = [] } = {}) {
  if (!planOn(world, config)) return null;
  const D = config.townPlan.districts[zone];
  if (!D) return null;
  const gap = D.gap || 7.6, fit = D.fit || 4.7;
  const own = world.buildings.filter((b) => zoneOf(config, b.type) === zone && onMainB(world, b));
  const free = planSlots(world, config).filter((s) => s.zone === zone
    && !world.buildings.some((b) => b.plot === s.id || dist(b, s) < (zoneOf(config, b.type) === zone ? gap : Math.max(gap, fit + 4.5)))
    && !reserved.some((q) => q && dist(q, s) < gap)
    && !soonSites(world, config).some((q) => dist(q, s) < q.r + fit + 1.5) // 教会などの予定地
    && !(world.fields || []).some((f) => dist(f, s) < fit + 1.6 && !(f.wild && s.seq != null)) // 番号順の区では、野生の麦畑はどかして建てる（sim.js）
    && !(world.fieldSlots || []).some((f) => dist(f, s) < fit + 1.6));
  // 番号順の区（order: 'clockwise'）：いちばん大きい番号の建物の、次の番号の場所（ふさがっていれば、その次）。
  //   前の番号の空き（畑がどいた所など）にはもどらない（小屋の「N号」が輪の上で順番に並ぶように）。うしろが無い時だけ前の空き
  if (free.length && free[0].seq != null) {
    const seqOf = new Map(planSlots(world, config).filter((s) => s.zone === zone).map((s) => [s.id, s.seq]));
    const last = Math.max(0, ...own.map((b) => seqOf.get(b.plot) || 0));
    free.sort((a, b) => a.seq - b.seq);
    return free.find((s) => s.seq > last) || free[0];
  }
  const score = (s) => (near ? dist(s, near) : own.length ? Math.min(...own.map((b) => dist(b, s))) : 0);
  free.sort((a, b) => a.ring - b.ring || score(a) - score(b) || (a.id < b.id ? -1 : 1));
  return free[0] || null;
}
// 番号順の住む区（広場を囲む・order: 'clockwise'）の道。[{ x1, z1, x2, z2, w }]（three は使わない。町の画面とテストで共通）
//   ・門の道：広場の石畳のふちから拠点（たき火）の方へ。外側の輪の道があれば、拠点の向こうまでのばす（拠点の丸の中は引かない）
//   ・輪の道：家の並ぶ輪のすぐ内側（家の前）を、門から時計回りにいちばん先の家まで（拠点の丸・集会所の予定地・建物の下はとばす）
//   ・家の道：家の前の輪の道から家まで。家の下で終わる
//   foot(b)：建物の半径（道を建物の下に通さない）
export function homeRoads(world, config, foot = () => 4.7) {
  if (!planOn(world, config)) return [];
  const P = config.townPlan, plaza = plazaOf(world, config), sq = world.square;
  const ST = streetOf(world, config);
  if (ST) return streetRoads(world, config, ST, foot);
  const id =Object.keys(P.districts || {}).find((k) => P.districts[k].around === 'plaza' && P.districts[k].order === 'clockwise');
  if (!id || !plaza) return [];
  const D = P.districts[id], rings = D.rings || [0], gateA = ang(plaza, sq);
  const hall = hallOf(world, config);
  const homes = world.buildings.filter((b) => zoneOf(config, b.type) === id && onMainB(world, b));
  const ringOf = (b) => { const m = /:(\d+):\d+$/.exec(String(b.plot || '')); if (m && String(b.plot).startsWith(id + ':')) return +m[1]; const r = dist(b, plaza); let best = 0; rings.forEach((R, i) => { if (Math.abs(R - r) < Math.abs(rings[best] - r)) best = i; }); return best; };
  // 輪の道の半径：家の並ぶ輪から、家の奥行きの半分（2.8）＋道のはばの半分＋すき間だけ内側（家の前を通る）
  const mid = (ri) => rings[ri] - (D.roadIn || 4);
  const turnOf = (b) => ((ang(plaza, b) - gateA) % (2 * Math.PI) + 2 * Math.PI) % (2 * Math.PI);
  const at = (a, r) => ({ x: plaza.x + Math.cos(a) * r, z: plaza.z + Math.sin(a) * r });
  const land = (p) => { const isl = islandAt(world, p.x, p.z, 0); return !!isl; };
  // 輪の上の家は、前の壁（奥行きの半分 2.8）まで道を寄せてよい。ほかの建物は半径の 0.85 まで
  const free = (p) => land(p) && dist(p, sq) > sq.r + 0.3 && !(hall && dist(p, hall) < hall.r) && !world.buildings.some((o) => dist(p, o) < (homes.includes(o) ? 3.0 : foot(o) * 0.85));
  const out = [];
  const used = [...new Set(homes.map(ringOf))].sort((a, b) => a - b);
  // 門の道
  const rEnd = Math.max(dist(plaza, sq) - sq.r + 0.5, ...used.map(mid));
  for (let r = plaza.r - 0.3; r < rEnd - 1e-6; r += 1) {
    const p = at(gateA, r), q = at(gateA, Math.min(rEnd, r + 1)), c = { x: (p.x + q.x) / 2, z: (p.z + q.z) / 2 };
    if (dist(c, sq) > sq.r + 0.3 && land(c) && !world.buildings.some((o) => dist(c, o) < foot(o) * 0.85)) out.push({ x1: p.x, z1: p.z, x2: q.x, z2: q.z, w: 1.4, kind: 'gate' });
  }
  // 輪の道
  for (const ri of used) {
    // 門から時計回りに、その輪のいちばん先の家の前まで（まだ家のない所には引かない。木や畑を横切らない）
    const r = mid(ri), tMax = Math.max(...homes.filter((b) => ringOf(b) === ri).map(turnOf)) + 3.4 / r, step = 1 / r;
    for (let t = 0; t < tMax - 1e-6; t += step) {
      const p = at(gateA + t, r), q = at(gateA + Math.min(tMax, t + step), r), c = { x: (p.x + q.x) / 2, z: (p.z + q.z) / 2 };
      if (free(c)) out.push({ x1: p.x, z1: p.z, x2: q.x, z2: q.z, w: 1.4, kind: 'ring' });
    }
  }
  // 家の道
  for (const b of homes) {
    const a = ang(plaza, b), p = at(a, mid(ringOf(b)));
    if (dist(p, plaza) < dist(b, plaza)) out.push({ x1: p.x, z1: p.z, x2: b.x, z2: b.z, w: 1.2, kind: 'home', id: b.id });
  }
  return out;
}
// 小屋の向いている側（v の向き）にある、いちばん近い横の小道（lanes のうち v が一定のもの）。{ v, sg } か null
function laneFront(D, ST, b, s, v) {
  const f = { x: Math.sin(b.rot || 0), z: Math.cos(b.rot || 0) }, fv = f.x * ST.n.x + f.z * ST.n.z;
  if (Math.abs(fv) < 0.7) return null;
  const sg = Math.sign(fv);
  let best = null;
  for (const L of D.lanes || []) {
    if (L[1] !== L[3] || s < Math.min(L[0], L[2]) - 0.5 || s > Math.max(L[0], L[2]) + 0.5) continue;
    const d = (L[1] - v) * sg;
    if (d > 2.8 && d < 8.6 && (!best || d < best.d)) best = { v: L[1], sg, d }; // 小屋のすぐ前の小道だけ（ほかの小屋の向こうの道へは引かない）
  }
  return best;
}
// 通りの町の道：決まった道（1 ずつに切って、海・拠点の丸・建物の下はとばす）と、家から前の道までの道
function streetRoads(world, config, ST, foot) {
  const sq = world.square, out = [], D = ST.D, V = D.street || 22;
  const homes = world.buildings.filter((b) => zoneOf(config, b.type) === ST.id && onMainB(world, b));
  const land = (p) => !!islandAt(world, p.x, p.z, 0);
  const under = (c) => world.buildings.some((o) => dist(c, o) < (homes.includes(o) ? 3.0 : foot(o) * 0.85));
  // 広場の石畳・集会所の予定地の中には引かない（大通りは石畳のふちでつながる）
  const PL = plazaOf(world, config), HL = hallOf(world, config);
  const inside = (p) => (PL && dist(p, PL) < PL.r - 0.4) || (HL && dist(p, HL) < HL.r - 0.4);
  for (const L of streetLines(world, config, ST)) {
    const len = Math.hypot(L.s2 - L.s1, L.v2 - L.v1), n = Math.max(1, Math.ceil(len));
    for (let k = 0; k < n; k++) {
      const t1 = k / n, t2 = (k + 1) / n;
      const p = ST.at(L.s1 + (L.s2 - L.s1) * t1, L.v1 + (L.v2 - L.v1) * t1), q = ST.at(L.s1 + (L.s2 - L.s1) * t2, L.v1 + (L.v2 - L.v1) * t2);
      const c = { x: (p.x + q.x) / 2, z: (p.z + q.z) / 2 };
      if (dist(c, sq) > sq.r + 0.3 && land(c) && !under(c) && !inside(p) && !inside(q)) out.push({ x1: r2(p.x), z1: r2(p.z), x2: r2(q.x), z2: r2(q.z), w: L.w, kind: L.kind });
    }
  }
  // 家の道：大通りの方を向く家は、前の道（v = ±street）まで。集会所の奥の家は、いちばん奥の横の道まで
  const hall = hallOf(world, config), HS = hall ? ST.sv(hall).s : Infinity, back = Math.max(...(D.cross || [HS]));
  for (const b of homes) {
    const { s, v } = ST.sv(b);
    let p, q;
    // 拠点の裏の小屋の区（lanes のある所）：小屋の前（向いている側）のいちばん近い小道まで
    const lane = s < (D.streetFrom ?? 3) && laneFront(D, ST, b, s, v);
    if (lane) { p = ST.at(s, v + lane.sg * 2.8); q = ST.at(s, lane.v); }
    else if (s > HS + 2 && Math.abs(v) < V + 8.6) {
      // 集会所の奥の家：前（拠点の側）にすぐ縦の小道（lanes の s が一定のもの）があればそこまで、なければいちばん奥の横の道まで
      const ls = (D.lanes || []).filter((L) => L[0] === L[2] && v >= Math.min(L[1], L[3]) - 0.5 && v <= Math.max(L[1], L[3]) + 0.5 && s - L[0] > 2.8 && s - L[0] < 8.6).map((L) => L[0]);
      p = ST.at(s - 2.8, v); q = ST.at(ls.length ? Math.max(...ls) : back, v);
    }
    else {
      const sg = Math.sign(v) || 1; p = ST.at(s, sg * (Math.abs(v) - 2.8));
      // 前の道より外側の列の家：前（大通りの側）にすぐ横の小道（lanes の v が一定のもの）があればそこまで
      const lv = Math.abs(v) > V + 8.6 ? (D.lanes || []).filter((L) => L[1] === L[3] && Math.sign(L[1]) === sg && s >= Math.min(L[0], L[2]) - 0.5 && s <= Math.max(L[0], L[2]) + 0.5 && Math.abs(v) - Math.abs(L[1]) > 2.8 && Math.abs(v) - Math.abs(L[1]) < 8.6).map((L) => Math.abs(L[1])) : [];
      q = ST.at(s, sg * (lv.length ? Math.max(...lv) : V));
      // 拠点の裏の小屋の区（通りのない所）で、前の道より内側の家は、拠点の丸のふちから家まで（外側の家の下を通さない）
      if (s < (D.streetFrom ?? 3) && Math.abs(v) < V) { const L = dist(b, sq) || 1, r = sq.r + 0.3; q = { x: sq.x + (b.x - sq.x) / L * r, z: sq.z + (b.z - sq.z) / L * r }; }
    }
    out.push({ x1: r2(q.x), z1: r2(q.z), x2: r2(b.x), z2: r2(b.z), w: 1.3, kind: 'home', id: b.id, from: { x: r2(p.x), z: r2(p.z) } });
  }
  return out;
}
// 通りの町で、家でない建物（博物館・作業台・柵など）から、いちばん近い決まった道までの道。通りと同じ縦・横の向きだけ（斜めにしない）。
//   HR：homeRoads の答え。[[p, q], …]（x, z の点の組。1 本か、角で曲がる 2 本）
export function streetLink(b, HR, ST) {
  const o = ST.sv(b);
  let best = null;
  for (const r of HR) {
    if (r.kind === 'home') continue;
    const a = ST.sv({ x: r.x1, z: r.z1 }), c = ST.sv({ x: r.x2, z: r.z2 });
    const horiz = Math.abs(a.v - c.v) < 0.05, vert = Math.abs(a.s - c.s) < 0.05;
    if (!horiz && !vert) continue;
    const sMin = Math.min(a.s, c.s), sMax = Math.max(a.s, c.s), vMin = Math.min(a.v, c.v), vMax = Math.max(a.v, c.v);
    // 道の上のいちばん近い点（縦・横に曲がって行く長さ ＝ s と v の差の和 で比べる）
    const ts = Math.max(sMin, Math.min(sMax, o.s)), tv = Math.max(vMin, Math.min(vMax, o.v));
    const d = Math.abs(o.s - ts) + Math.abs(o.v - tv);
    if (!best || d < best.d - 1e-6) best = { d, s: ts, v: tv };
  }
  if (!best || best.d < 0.5) return [];
  const B = ST.at(o.s, o.v), E = ST.at(best.s, best.v);
  if (Math.abs(o.s - best.s) < 0.05 || Math.abs(o.v - best.v) < 0.05) return [[B, E]];
  const K = ST.at(o.s, best.v); // 角：建物から v の向きに出て、s の向きに道へ
  return [[B, K], [K, E]];
}
// 通りの町で、道の上か（木・岩・畑を置かない。pad はまわりの余白）
export function onStreet(world, config, x, z, pad = 0) {
  const ST = streetOf(world, config);
  if (!ST) return false;
  const { s, v } = ST.sv({ x, z });
  return streetLines(world, config, ST).some((L) => {
    const sMin = Math.min(L.s1, L.s2), sMax = Math.max(L.s1, L.s2), vMin = Math.min(L.v1, L.v2), vMax = Math.max(L.v1, L.v2), h = L.w / 2 + pad;
    return s > sMin - h && s < sMax + h && v > vMin - h && v < vMax + h;
  });
}
// 番号順の区の、n 番目（1 から）の場所（なければ null）
export function slotBySeq(world, config, zone, n) {
  if (!planOn(world, config)) return null;
  return planSlots(world, config).find((s) => s.zone === zone && s.seq === n) || null;
}

// 前の区画（world.plots）のうち、町割りの場所（広場・集会所・区）にかかる物か。区のない建物はここに建てない
export function inPlanArea(world, config, x, z, pad = 4.7) {
  if (!planOn(world, config)) return false;
  const P = config.townPlan, p = { x, z };
  const plaza = plazaOf(world, config), hall = hallOf(world, config);
  if (plaza && dist(p, plaza) < plaza.r + pad + 1.5) return true;
  if (hall && dist(p, hall) < hall.r + pad + 1.5) return true;
  if (planSlots(world, config).some((s) => dist(s, p) < (P.districts[s.zone].gap || 7.6))) return true;
  return false;
}
// 木・岩・畑を置かない所（広場と集会所。まわり pad まで）
export function inReserved(world, config, x, z, pad = 1.5) {
  if (!planOn(world, config)) return false;
  const p = { x, z };
  return [plazaOf(world, config), hallOf(world, config)].some((q) => q && dist(p, q) < q.r + pad) || onStreet(world, config, x, z, pad * 0.5);
}

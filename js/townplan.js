// 町割り（建物を置く場所の決まり）。tools/sim.js・js/town.js・テストで共通（three は使わない）。
//   config.townPlan に書く。場所はどれも拠点（world.square）からのずれ（dx, dz）なので、拠点がどこでも同じ形になる。
//   ・集会所（hall）：町のまん中。場所だけ空けておく（形が決まったら、buildings の 'hall' の種類で建てる）
//   ・広場（plaza）：集会所の前（拠点のたき火から来る側）。木・岩・建物を置かない
//   ・区（districts）：住む区（広場を輪で囲む）、仕事の区（住む区と分けた所）。区ごとに輪の半径・間・向き
//   ・buildings：どの建物がどの区か（書いていない建物は、区・広場・集会所をよけて前の区画に建てる）
//   区や建物の種類は config に足すだけで増やせる（区は around か dx・dz、rings、spacing、fit、face）
import { shoreDist, bridgeDist, islandAt, MAIN } from './island.js';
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
export function zoneOf(config, type) { const P = config && config.townPlan; return (P && P.buildings && P.buildings[type]) || null; }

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
    if (!C) continue;
    // 門（拠点の側の、広場へ入る道）は空けておく
    const gateA = D.gate && plaza ? ang(plaza, world.square) : null;
    const others = ids.filter((o) => o !== id && (D.keepOut || []).includes(o)).map((o) => ({ c: districtCenter(world, config, o), r: districtR(P.districts[o]) }));
    const own = world.buildings.filter((b) => zoneOf(config, b.type) === id);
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
  const own = world.buildings.filter((b) => zoneOf(config, b.type) === zone);
  const free = planSlots(world, config).filter((s) => s.zone === zone
    && !world.buildings.some((b) => b.plot === s.id || dist(b, s) < (zoneOf(config, b.type) === zone ? gap : Math.max(gap, fit + 4.5)))
    && !reserved.some((q) => q && dist(q, s) < gap)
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
  const id = Object.keys(P.districts || {}).find((k) => P.districts[k].around === 'plaza' && P.districts[k].order === 'clockwise');
  if (!id || !plaza) return [];
  const D = P.districts[id], rings = D.rings || [0], gateA = ang(plaza, sq);
  const hall = hallOf(world, config);
  const homes = world.buildings.filter((b) => zoneOf(config, b.type) === id);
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
  return [plazaOf(world, config), hallOf(world, config)].some((q) => q && dist(p, q) < q.r + pad);
}

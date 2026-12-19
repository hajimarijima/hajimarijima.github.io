// メダルの塔（medal.html・ためし。管理者だけ）の形と、ボールの物理。絵は js/medal/game.js、決まりは js/medal/rules.js。
//   ボールは決めた道を走らない。重力・といの曲面・摩擦ところがりの抵抗・かべやしきりへのはね返り・回る輪との接触で動く。
//   ・といは前（FRONT）がいちばん低い弓形の谷で、内側へ少しかたむく。速い間は遠心力で外のレールにおしつけられ、
//     おそくなると内側へ転がって、前の「窓」（内のふちがない所）から目の前を通るポケットへ落ちる。窓の外は内のふちが止める。
//   ・入ったポケット（輪の上で止まった所）が、そのまま結果。割合はポケットの幅（rules.js の STAGES の w）と門で決まる。
//   ・衝突は球と、箱（OBB）・円の管（ふち・レール）・円板（輪の床）・曲面（といの床）・円筒（ガラス）を、1/240 秒ごとに解く。
//     1 回に動くのは最大 3m/s×1/240＝1.3cm で、いちばんうすい物（しきり 8mm）＋ボールの半径より小さいので、すり抜けない。
//   外のライブラリは使わない（自分で書いた衝突計算）。
import { STAGES, gateAt } from './rules.js';

export const BR = 0.04;                 // ボールの半径（m のつもり）
export const G = 9.8;
export const H = 1 / 240;               // 物理の 1 こまの秒
export const ST = [{ R: 0.62, r: 0.26, Y: 0 }, { R: 0.48, r: 0.2, Y: 0.42 }, { R: 0.36, r: 0.15, Y: 0.82 }, { R: 0.24, r: 0.085, Y: 1.2 }]; // 輪の外・内の半径、上の面の高さ
export const NS = ST.length;
export const RT = (k) => ST[k].R + 0.06; // といのまん中の半径
export const TW = 0.05;                 // といの床の半分の幅
export const ROLL_UP = 0.06;            // といの床（前のいちばん低い所）の高さ（輪の床から）
// 12/19 本人：仕切りの壁を高く（×2 に入ったと思ったら UP に移る、をなくす）。ボールの直径（0.08）より高いので、入ったボールは越えられない。
//   かべの外のはしは DIV_OUT だけ輪のふちより内に止める。といの上のボール（まん中は RT−TW より外）とは、かべがどれだけ高くても当たらない
export const DIV_H = 0.088;             // ポケットの箱の横のかべの高さ（前は 0.045）
export const DIV_T = 0.008;             // 横のかべの厚さ
export const DIV_OUT = 0.032;           // かべの外のはしと、輪の外のはしとの間（ここはふちの金の管が止める）
export const HOOD_H = 0.1;              // 箱の奥の屋根の高さ（かべより高い）
export const SIGN_H = 0.05;             // 屋根の上に立つ札の高さ
export const LIP_H = 0.02, LIP_R = 0.008; // 輪の外のふち（金の管）の上のはしの高さ・管の太さ
export const CAGE = 0.06, ROD = 0.004;  // 塔の中のかご（金の柱 3 本）
export const A = 0.75;                  // といの谷の、前から左右への角度（ここで谷の高さ VALLEY）
export const END = A + 0.12;            // といのはしの角度（前から）
export const FRONT = Math.PI / 2;       // 前（カメラの方・+z）
export const VALLEY = 0.045;            // といの谷の深さ（前と ±A の高さの差）
export const VTH = 0.45;                // これより速いと遠心力で外におしつけられる（m/s）。内へのかたむきはここから決める
export const RAIL_R = 0.012, RAIL_OFF = 0.055, RAIL_UP = 0.016; // 外のレール（光る管）：太さ・まん中からの外への距離・床からの高さ
export const ILIP_R = 0.008, ILIP_UP = 0.012;                    // 内のふち（窓の外）：太さ・床からの高さ
// 前の窓（ボールがといからポケットへ落ちる入り口）の、まん中からはしまでの長さ（m）。12/19 本人：入り口が広すぎる → せまく。
//   前は 1 段目で 0.2（窓の幅 40cm・ポケット 1.5 こ分）。今は 0.075（幅 15cm。ボールの直径 8cm＋内のふちのはしの玉 2 つが通る幅）
export const WIN = 0.075;
export const BOX = { t: 0.08, w: 0.12, h: 0.12 };               // 発射・出口の箱：といにそった長さ・はば・高さ
export const CAP_T = 0.02;              // といのはしのせき
export const GATE_UP = 0.085, GATE_PL = 0.04, GATE_T = 0.006; // 1 段目の UP の門：輪の外のふちの切れ目から出る板。上がった時の上のはし・板の高さ・厚さ（下がると上のはしがふちと同じ高さ）
export const GLASS_LO = 0.1, GLASS_HI = 0.2; // 外のガラスの上のはし（輪の床から）：前は低く（ボールとポケットが見えるように）、うしろは高く
export const glassTop = (th) => GLASS_LO + ((GLASS_HI - GLASS_LO) * (1 - Math.cos(th - FRONT))) / 2;
export const DOME_R = 0.43, DOME_Y = -0.03; // 最上段のドーム：半径・まん中の高さ（輪の床から）
export const INNER_H = HOOD_H + SIGN_H + 0.02; // 輪の内のかべ（円筒）の高さ
export const HD = (k) => Math.min(0.1, ST[k].R - ST[k].r - 2 * BR - 0.04); // ポケットの箱の奥の屋根の深さ
export const GLASS_R = (k) => RT(k) + 0.085;
export const spinW = (k) => (2 * Math.PI) / STAGES[k].spin; // 輪の回る速さ（rad/s）
export const ringAngle = (k, T) => spinW(k) * T;              // 輪の回った角度（three の rotation.y）

// ---------- 形 ----------
// ポケットの並び：i 番目は b[i]〜b[i+1]（輪の上の角度）。0 番のまん中が角度 0
const LAY = [];
export function layout(k) {
  if (LAY[k]) return LAY[k];
  const P = STAGES[k].pockets, W = STAGES[k].w, N = P.length, b = [-W[0] * Math.PI];
  for (let i = 0; i < N; i++) b.push(b[i] + W[i] * 2 * Math.PI);
  const c = P.map((_, i) => (b[i] + b[i + 1]) / 2);
  return (LAY[k] = { P, W, N, b, c });
}
const wrap2 = (a) => { a %= 2 * Math.PI; return a < 0 ? a + 2 * Math.PI : a; };
export function pocketAt(k, a) { // 輪の上の角度 a のポケット
  const L = layout(k), x = wrap2(a - L.b[0]);
  for (let i = 0; i < L.N; i++) if (x < L.b[i + 1] - L.b[0]) return i;
  return L.N - 1;
}
// といの形（段の上の、回らない所）
const TR = [];
export function trough(k) {
  if (TR[k]) return TR[k];
  const Rt = RT(k), th0 = FRONT - END, th1 = FRONT + END, Y = ST[k].Y;
  const C = VALLEY / (Rt * A) ** 2, tilt = (VTH * VTH) / (G * Rt);
  const win = WIN / Rt;                                     // 前の窓（内のふちがない所）の半分の角度
  const right = k === 0;                                    // 1 段目は右のはしの箱から打つ。2 段目より上は左のはしの箱から出る
  const bw = BOX.t / Rt, cw = CAP_T / Rt;
  const box = right ? { a0: th0, a1: th0 + bw } : { a0: th1 - bw, a1: th1 };
  const cap = right ? { a0: th1 - cw, a1: th1 } : { a0: th0, a1: th0 + cw };
  const thS = right ? box.a1 + (BR + 0.004) / Rt : box.a0 - (BR + 0.004) / Rt; // ボールの出る所
  const h = (r, th) => Y + ROLL_UP + C * (Rt * (th - FRONT)) ** 2 + tilt * (r - Rt); // 床の高さ
  return (TR[k] = { k, Rt, th0, th1, C, tilt, win, box, cap, thS, dir: right ? 1 : -1, h, Y });
}
// 輪の上の箱（しきり・屋根・札）。輪の上の座標（回る前）。u：外向き、t：角度が増える向き
const RC = [];
function obb(a, rc, y, hu, hy, ht) { const ux = Math.cos(a), uz = Math.sin(a); return { cx: rc * ux, cy: y, cz: rc * uz, ux, uz, hu, hy, ht }; }
export function ringBoxes(k) {
  if (RC[k]) return RC[k];
  const { R: RR, r } = ST[k], L = layout(k), hd = HD(k), out = { div: [], divTop: [], hood: [], sign: [], gate: [] };
  for (let i = 0; i < L.N; i++) {
    const a = L.b[i + 1], half = (L.b[i + 1] - L.b[i]) / 2, c = L.c[i];
    // かべ：箱（高さ DIV_H − 半分の厚さ）＋上のはしは丸い棒（ボールがかべの上に乗って止まらない。乗ってもどちらかへ転がり落ちる）
    const hB = DIV_H - DIV_T / 2, rc = (RR - DIV_OUT + r + 0.001) / 2, hu = (RR - DIV_OUT - r - 0.001) / 2;
    out.div.push(obb(a, rc, hB / 2, hu, hB / 2, DIV_T / 2));
    out.divTop.push({ ux: Math.cos(a), uz: Math.sin(a), r0: rc - hu, r1: rc + hu, y: hB, rad: DIV_T / 2 });
    out.hood.push(obb(c, r + hd / 2, HOOD_H / 2, hd / 2, HOOD_H / 2, r * Math.sin(half) - DIV_T));
    out.sign.push(obb(c, r + hd - 0.006, HOOD_H + SIGN_H / 2, 0.004, SIGN_H / 2, (r + hd) * Math.sin(half) - 0.008));
    if (k === 0 && L.P[i] === 'up') out.gate.push({ c, half, rg: RR - 0.004, gh: half - 0.012 / RR });
  }
  return (RC[k] = out);
}
// 輪の上の角度 a が門の所か
export function inGate(k, a) {
  for (const g of ringBoxes(k).gate) { let d = (a - g.c) % (2 * Math.PI); if (d > Math.PI) d -= 2 * Math.PI; if (d < -Math.PI) d += 2 * Math.PI; if (Math.abs(d) < g.gh) return true; }
  return false;
}
// 門の箱（lift：0 下がっている〜1 上がっている）。板は外のふちにそった短い箱をならべる（弦にすると内へへこむので）
export const gateTop = (lift) => LIP_H + (GATE_UP - LIP_H) * lift;
export const GATE_SEG = (g) => Math.max(2, Math.ceil((2 * g.gh) / 0.05));
export function gateBoxes(g, lift) {
  const top = gateTop(lift), n = GATE_SEG(g), da = (2 * g.gh) / n, out = [];
  for (let i = 0; i < n; i++) {
    const a = g.c - g.gh + da * (i + 0.5);
    out.push(obb(a, g.rg * Math.cos(da / 2), top - GATE_PL / 2, GATE_T / 2, GATE_PL / 2, g.rg * Math.sin(da / 2) + 0.0005));
  }
  return out;
}
// といの箱とせき（段の上、回らない）
export function troughBoxes(k) {
  const t = trough(k), Rt = t.Rt, bc = (t.box.a0 + t.box.a1) / 2, cc = (t.cap.a0 + t.cap.a1) / 2;
  return [
    obb(bc, Rt, t.h(Rt, bc) - 0.004 + BOX.h / 2 - t.Y, BOX.w / 2, BOX.h / 2, BOX.t / 2 * Math.cos(0)),
    obb(cc, Rt, t.h(Rt, cc) - 0.004 + 0.025 - t.Y, BOX.w / 2, 0.025, CAP_T / 2),
  ].map((o) => { const a = Math.atan2(o.uz, o.ux); return { ...o, tx: -Math.sin(a), tz: Math.cos(a) }; });
}

// ---------- 物理 ----------
const MU = 0.35;      // 摩擦
const REST = 0.45;    // はね返り
const CRR = 0.018;    // ころがりの抵抗
export const VMAX = 3; // ボールのいちばん速い速さ（1 こまで 1.25cm。ボールの半径とうすい板の半分より小さいので、すり抜けない）
// 球と箱。p は箱と同じ座標。当たっていれば { nx,ny,nz, pen, qx,qy,qz }
function hitBox(px, py, pz, o, out) {
  const tx = -o.uz, tz = o.ux, dx = px - o.cx, dy = py - o.cy, dz = pz - o.cz;
  const du = dx * o.ux + dz * o.uz, dt = dx * tx + dz * tz;
  const cu = Math.max(-o.hu, Math.min(o.hu, du)), cy = Math.max(-o.hy, Math.min(o.hy, dy)), ct = Math.max(-o.ht, Math.min(o.ht, dt));
  const qx = o.cx + o.ux * cu + tx * ct, qy = o.cy + cy, qz = o.cz + o.uz * cu + tz * ct;
  let ex = px - qx, ey = py - qy, ez = pz - qz, d = Math.hypot(ex, ey, ez);
  if (d >= BR) return false;
  if (d < 1e-6) { // まん中が箱の中：いちばん近い面へ出す
    const su = o.hu - Math.abs(du), sy = o.hy - Math.abs(dy), st = o.ht - Math.abs(dt);
    if (su <= sy && su <= st) { const s = Math.sign(du) || 1; ex = o.ux * s; ey = 0; ez = o.uz * s; d = -su; }
    else if (sy <= st) { ex = 0; ey = Math.sign(dy) || 1; ez = 0; d = -sy; }
    else { const s = Math.sign(dt) || 1; ex = tx * s; ey = 0; ez = tz * s; d = -st; }
    out.nx = ex; out.ny = ey; out.nz = ez;
  } else { out.nx = ex / d; out.ny = ey / d; out.nz = ez / d; }
  out.pen = BR - d; out.qx = qx; out.qy = qy; out.qz = qz; return true;
}
// 球と点（とがった所）
function hitPoint(px, py, pz, qx, qy, qz, rad, out) {
  const ex = px - qx, ey = py - qy, ez = pz - qz, d = Math.hypot(ex, ey, ez);
  if (d >= BR + rad || d < 1e-9) return false;
  out.nx = ex / d; out.ny = ey / d; out.nz = ez / d; out.pen = BR + rad - d;
  out.qx = qx + out.nx * rad; out.qy = qy + out.ny * rad; out.qz = qz + out.nz * rad; return true;
}

// といの床の向き（上向きの法線）。r・th の所
export function troughNormal(t, r, th) {
  const ct = Math.cos(th), sn = Math.sin(th), gr = t.tilt, gth = (2 * t.C * t.Rt * t.Rt * (th - FRONT)) / r;
  const nx = -(gr * ct - gth * sn), nz = -(gr * sn + gth * ct), l = Math.hypot(nx, 1, nz);
  return [nx / l, 1 / l, nz / l];
}
// ボールの出る所（箱の穴の前で、床に乗ったまん中）
export function startPos(k) {
  const t = trough(k), th = t.thS, [nx, ny, nz] = troughNormal(t, t.Rt, th), d = BR + 0.0005;
  return [t.Rt * Math.cos(th) + nx * d, t.h(t.Rt, th) + ny * d, t.Rt * Math.sin(th) + nz * d];
}
export function makeBall(k, T, speed) {
  const t = trough(k), th = t.thS, [x0, y, z0] = startPos(k);
  const s = { k, x: x0, y, z: z0, vx: 0, vy: 0, vz: 0, wx: 0, wy: 0, wz: 0, t: 0, settle: 0, cell: -1, zone: 'roll', T };
  const tx = -Math.sin(th) * t.dir, tz = Math.cos(th) * t.dir;
  s.vx = tx * speed; s.vz = tz * speed;
  // 転がっている回り方（すべらない）：w = n × v / BR（n は上）
  s.wx = s.vz / BR; s.wz = -s.vx / BR;
  s.y0 = ST[k].Y;
  return s;
}

const C = { nx: 0, ny: 0, nz: 0, pen: 0, qx: 0, qy: 0, qz: 0 };
// 1 つの当たりを解く（vsx..：当たった物の速さ）。床なら true
function solve(s, vsx, vsy, vsz) {
  const nx = C.nx, ny = C.ny, nz = C.nz;
  s.x += nx * C.pen; s.y += ny * C.pen; s.z += nz * C.pen;
  const rvx = s.vx - vsx, rvy = s.vy - vsy, rvz = s.vz - vsz, vn = rvx * nx + rvy * ny + rvz * nz;
  C.jv = vn < 0 ? -vn : 0; // ぶつかった強さ（音のため）
  if (vn >= 0) return ny > 0.5;
  const jn = -(1 + (vn < -0.25 ? REST : 0)) * vn;
  s.vx += nx * jn; s.vy += ny * jn; s.vz += nz * jn;
  // 当たった点のすべり（ボールの回りもふくむ）。r = -n*BR、w×r
  const rx = -nx * BR, ry = -ny * BR, rz = -nz * BR;
  const cvx = s.vx - vsx + (s.wy * rz - s.wz * ry), cvy = s.vy - vsy + (s.wz * rx - s.wx * rz), cvz = s.vz - vsz + (s.wx * ry - s.wy * rx);
  const cn = cvx * nx + cvy * ny + cvz * nz, tx = cvx - nx * cn, ty = cvy - ny * cn, tz = cvz - nz * cn, tl = Math.hypot(tx, ty, tz);
  if (tl > 1e-9) {
    const j = Math.min((tl * 2) / 7, MU * jn), Jx = (-tx / tl) * j, Jy = (-ty / tl) * j, Jz = (-tz / tl) * j;
    s.vx += Jx; s.vy += Jy; s.vz += Jz;
    const ii = 1 / (0.4 * BR * BR);
    s.wx += (ry * Jz - rz * Jy) * ii; s.wy += (rz * Jx - rx * Jz) * ii; s.wz += (rx * Jy - ry * Jx) * ii;
  }
  return ny > 0.5;
}

const FLOORS = new Set(['といの床', '輪の床']);
// 音の分け方：丸い棒・はしの玉・門＝ピン（B05）、そのほかのかべ・ガラス・箱＝かべ（B04）
export const PIN_HITS = new Set(['しきりの上', '門', '内のふち', 'といのはし', 'レール']);
// 当たりを見る。probe：解かずに、いちばん深いめり込み（m）と相手を返す（テスト用）
export function collide(s, T, probe = false) {
  const k = s.k, st = ST[k], tr = trough(k), Y = st.Y;
  const w = spinW(k), phi = w * T, cph = Math.cos(phi), sph = Math.sin(phi);
  let floor = false, fvx = 0, fvz = 0, deep = 0, who = '';
  const act = (vx, vy, vz, name) => {
    if (probe) { if (C.pen > deep) { deep = C.pen; who = name; } return false; }
    const f = solve(s, vx, vy, vz); if (f) { floor = true; fvx = vx; fvz = vz; }
    if (C.jv > 0.25 && !FLOORS.has(name) && (!s.hits || s.hits.length < 8)) (s.hits || (s.hits = [])).push([name, C.jv]); // ぶつかった物と強さ（画面が音を鳴らす。動きは変えない）
    return f;
  };
  for (let it = 0; it < (probe ? 1 : 4); it++) {
    const py = s.y - Y, r = Math.hypot(s.x, s.z), th = Math.atan2(s.z, s.x), thp = th < 0 ? th + 2 * Math.PI : th;
    // --- とい（回らない） ---
    if (thp > tr.th0 - 0.3 && thp < tr.th1 + 0.3) {
      const thc = Math.max(tr.th0, Math.min(tr.th1, thp)), ct = Math.cos(thc), sn = Math.sin(thc);
      if (r >= tr.Rt - TW && r <= tr.Rt + TW && thp >= tr.th0 && thp <= tr.th1) { // 床（曲面）
        const hh = tr.h(r, thp), gr = tr.tilt, gth = (2 * tr.C * tr.Rt * tr.Rt * (thp - FRONT)) / r; // ∂h/∂r、(1/r)∂h/∂θ
        let nx = -(gr * ct - gth * sn), ny = 1, nz = -(gr * sn + gth * ct); const nl = Math.hypot(nx, ny, nz); nx /= nl; ny /= nl; nz /= nl;
        const dist = (s.y - hh) * ny;
        if (dist < BR && s.y > hh - 0.03) { C.nx = nx; C.ny = ny; C.nz = nz; C.pen = BR - dist; act(0, 0, 0, 'といの床'); }
      } else if (r < tr.Rt - TW && r > tr.Rt - TW - BR && thp >= tr.th0 && thp <= tr.th1) { // 床の内のはし
        const re = tr.Rt - TW; if (hitPoint(s.x, s.y, s.z, re * ct, tr.h(re, thc), re * sn, 0, C)) act(0, 0, 0, 'といのはし');
      }
      { const rr2 = tr.Rt + RAIL_OFF; if (hitPoint(s.x, s.y, s.z, rr2 * ct, tr.h(tr.Rt + TW, thc) + RAIL_UP, rr2 * sn, RAIL_R, C)) act(0, 0, 0, 'レール'); }
      const off = thc - FRONT;
      { // 内のふち（窓の外。窓の中では、近い方のはしの丸い玉）
        const a = off > 0 ? Math.max(FRONT + tr.win, thc) : Math.min(FRONT - tr.win, thc), ri = tr.Rt - TW + 0.004;
        if (hitPoint(s.x, s.y, s.z, ri * Math.cos(a), tr.h(tr.Rt - TW, a) + ILIP_UP, ri * Math.sin(a), ILIP_R, C)) act(0, 0, 0, '内のふち');
      }
      for (const o of troughBoxes(k)) if (hitBox(s.x, py, s.z, o, C)) act(0, 0, 0, 'といの箱');
    }
    // --- 外のガラス（回らない） ---
    if (k === NS - 1) { // 最上段：透明なドーム（半球）の内がわ
      const dy = py - DOME_Y, d = Math.hypot(s.x, dy, s.z);
      if (dy > 0 && d > DOME_R - BR) { C.nx = -s.x / d; C.ny = -dy / d; C.nz = -s.z / d; C.pen = d - (DOME_R - BR); act(0, 0, 0, 'ドーム'); }
    }
    if (k < NS - 1 && r > GLASS_R(k) - BR && py < glassTop(th) + BR) { const f = 1 / r; C.nx = -s.x * f; C.ny = 0; C.nz = -s.z * f; C.pen = r - (GLASS_R(k) - BR); act(0, 0, 0, 'ガラス'); }
    // --- 回る輪（輪の上の座標で当たりを見て、外の向きへもどす） ---
    if (r < st.R + BR + 0.01 && py < HOOD_H + SIGN_H + BR) {
      const lx = s.x * cph - s.z * sph, lz = s.x * sph + s.z * cph, lr = Math.hypot(lx, lz);
      const ringAct = (vy, name) => {
        const nx = C.nx * cph + C.nz * sph, nz = -C.nx * sph + C.nz * cph; C.nx = nx; C.nz = nz;
        const qx = C.qx * cph + C.qz * sph, qz = -C.qx * sph + C.qz * cph;
        return act(w * qz, vy, -w * qx, name); // 回る輪の、その点の速さ
      };
      if (py < BR && lr > st.r - BR && lr < st.R + BR) { // 床（円板 r〜R、y=0）
        const cr = Math.max(st.r, Math.min(st.R, lr)), f = lr > 1e-9 ? cr / lr : 0;
        if (hitPoint(lx, py, lz, lx * f, 0, lz * f, 0, C)) ringAct(0, '輪の床');
      }
      if (lr > st.R - 0.06 && !inGate(k, Math.atan2(lz, lx))) { // 外のふち（金の管。門の所は切れていて、門の板が代わり）
        const rc = st.R - 0.004, f = rc / Math.max(lr, 1e-9);
        if (hitPoint(lx, py, lz, lx * f, LIP_H - LIP_R, lz * f, LIP_R, C)) ringAct(0, '輪のふち');
      }
      if (lr < st.r + BR && py < INNER_H) { // 内のかべ（屋根の奥・円筒）
        const f = st.r / Math.max(lr, 1e-9), cy = Math.min(INNER_H, Math.max(0, py));
        if (hitPoint(lx, py, lz, lx * f, cy, lz * f, 0, C)) ringAct(0, '内のかべ');
      }
      const RB = ringBoxes(k);
      for (const [list, name] of [[RB.div, 'しきり'], [RB.hood, '屋根'], [RB.sign, '札']]) for (const o of list) {
        if (Math.abs(o.cx - lx) > 0.3 || Math.abs(o.cz - lz) > 0.3) continue;
        if (hitBox(lx, py, lz, o, C)) ringAct(0, name);
      }
      for (const e of RB.divTop) { // かべの上のはしの丸い棒
        const d = Math.max(e.r0, Math.min(e.r1, lx * e.ux + lz * e.uz)), qx = e.ux * d, qz = e.uz * d;
        if (Math.abs(qx - lx) > BR + e.rad || Math.abs(qz - lz) > BR + e.rad) continue;
        if (hitPoint(lx, py, lz, qx, e.y, qz, e.rad, C)) ringAct(0, 'しきりの上');
      }
      if (RB.gate.length) {
        const l1 = gateAt(T).lift, l0 = gateAt(T - H).lift, vy = (gateTop(l1) - gateTop(l0)) / H;
        for (const g of RB.gate) for (const o of gateBoxes(g, l1)) if (hitBox(lx, py, lz, o, C)) ringAct(vy, '門');
      }
    }
  }
  return probe ? { deep, who } : { floor, fvx, fvz };
}

// 1 こま進める。T はこのこまの後の時計（輪の角度・門）
export function stepBall(s, T) {
  const k = s.k, st = ST[k], Y = st.Y, w = spinW(k);
  s.vy -= G * H;
  const sp = Math.hypot(s.vx, s.vy, s.vz); if (sp > VMAX) { const f = VMAX / sp; s.vx *= f; s.vy *= f; s.vz *= f; }
  s.x += s.vx * H; s.y += s.vy * H; s.z += s.vz * H; s.t += H;
  const { floor, fvx, fvz } = collide(s, T);
  // ころがりの抵抗（床の上だけ）
  if (floor) {
    const rx = s.vx - fvx, rz = s.vz - fvz, m = Math.hypot(rx, rz), dec = CRR * G * H;
    const f = m > dec ? (m - dec) / m : 0; s.vx = fvx + rx * f; s.vz = fvz + rz * f; s.wx *= f; s.wz *= f; s.wy *= 0.98;
  }
  // どこにいるか・止まったか
  const py = s.y - Y, r = Math.hypot(s.x, s.z);
  s.zone = r > st.R + 0.005 && py > ROLL_UP - 0.01 ? 'roll' : 'ring';
  if (s.zone === 'ring' && py < BR + 0.012 && r > st.r && r < st.R) {
    const vx = w * s.z, vz = -w * s.x, rel = Math.hypot(s.vx - vx, s.vz - vz, s.vy);
    s.settle = rel < 0.04 ? s.settle + H : 0;
    if (s.settle > 0.3 && s.cell < 0) { const phi = w * T, lx = s.x * Math.cos(phi) - s.z * Math.sin(phi), lz = s.x * Math.sin(phi) + s.z * Math.cos(phi); s.cell = pocketAt(k, Math.atan2(lz, lx)); }
  } else s.settle = 0;
  // かべや屋根の上に乗ったまま輪といっしょに回る時（0.3 秒）は、台をゆらすつもりで横と少し内へ押す（ポケットへ落とす。外へは押さない：ふちを越えないように）
  if (s.zone === 'ring' && s.cell < 0 && py > DIV_H + BR * 0.5 && r < st.R) {
    s.perch = (s.perch || 0) + H;
    if (s.perch > 0.3) { s.perch = 0; s.pn = (s.pn || 0) + 1; const sg = s.pn % 2 ? 1 : -1, f = 1 / Math.max(r, 1e-6); s.vx += (-s.z * f * sg * 0.2 - s.x * f * 0.05); s.vz += (s.x * f * sg * 0.2 - s.z * f * 0.05); }
  } else s.perch = 0;
  // 長く止まらない時（しきりの上に乗った等。床の上でない時だけ）は、少しゆらす（横・内へ、向きを変えながら。台をゆらすつもり）
  if (s.t > 12 && s.cell < 0 && py > BR + 0.012 && Math.floor(s.t * 2) !== Math.floor((s.t - H) * 2)) {
    const n = Math.floor(s.t * 2), sg = n % 2 ? 1 : -1, f = 1 / Math.max(r, 1e-6);
    s.vx += (-s.z * f * sg - s.x * f * 0.5) * 0.2; s.vz += (s.x * f * sg - s.z * f * 0.5) * 0.2; s.vy += 0.1;
  }
}
// 打ってから止まるまでを計算する（テストと、確かめ用の早送り）。T0：打った時の時計。probe でめり込みの最大も測る
export function simulate(k, T0, speed, maxT = 40, probe = false) {
  const s = makeBall(k, T0, speed); let T = T0, deep = 0, who = '';
  while (s.cell < 0 && s.t < maxT) { T += H; stepBall(s, T); if (probe) { const p = collide(s, T, true); if (p.deep > deep) { deep = p.deep; who = p.who; } } }
  return { cell: s.cell, code: s.cell >= 0 ? layout(k).P[s.cell] : null, t: s.t, T, deep, who };
}
// 打つ強さ（ゆらぎ）：u は 0〜1
export const launchSpeed = (k, u) => (k === 0 ? 1.05 : 0.95) * (0.85 + 0.3 * u);

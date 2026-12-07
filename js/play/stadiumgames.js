// 競技場の試合（テスト。EXTRAS の村だけ。js/play/village.js が読みこむ）
//   決まった時間（日本時間の 9・12・15・18・21 時）に、みんなの競技場で試合を開く。競技は回ごと・日ごとに替わる
//   （サッカー・かけっこ・テニス・リレー・ラグビー）。1 回は 入場 3 分 → 試合 8〜10 分 → 結果 2 分。
//   入場：村人が家から歩いて来る。選手は北のゲートから中へ（テニスは外のコートの入口から）、ほかの村人は北のゲートの中へ入って観客席に座る。
//   試合：競技ごとの動き（ボールを追う・トラックを走る・ラリー・バトンを渡す・タックル）。画面の上に 1 行の札。
//   結果：勝ったチーム・1 位を 1 行で。そのあと みんな家へ歩いて帰る。
//   点・勝ち負けは、日付と回から決まる（だれが見ても同じ結果）。動きはその場で作る。
//   歩く・走る時は、いつも進む向きを向く（向きを変える時は その場で回ってから進む）。人どうし・ボールと人は重ならない。
//   すぐ見る：play.html?village=1&extras=1&tab=village&stadiumtest=1（=soccer などで競技を選ぶ。&stadiumat=play で入場を飛ばす）
import * as THREE from 'three';
import { makeHero } from './hero.js';
import { animate, setArmor } from '../character.js';

const PX = 1 / 16, PI = Math.PI;
const H9 = 9 * 3600e3, DAY = 86400e3;
export const GAME_HOURS = [9, 12, 15, 18, 21];
export const SPORTS = ['soccer', 'sprint', 'tennis', 'relay', 'rugby'];
export const SPORT_NAME = { soccer: 'サッカー', sprint: 'かけっこ', tennis: 'テニス', relay: 'リレー', rugby: 'ラグビー' };
export const DUR = { enter: 180, result: 120, play: { soccer: 600, rugby: 600, tennis: 540, sprint: 480, relay: 480 } };
const TEST_PLAY = { soccer: 75, rugby: 75, tennis: 60, sprint: 110, relay: 110 };
const TEAM = [{ name: '赤', hex: 'd8383a' }, { name: '青', hex: '2f6fd0' }, { name: '黄', hex: 'f2c81e' }, { name: '緑', hex: '3aa655' }];

// ---------- 時間の決まり（日本時間） ----------
export function matchAt(ms) {
  const day = Math.floor((ms + H9) / DAY), base = day * DAY - H9;
  for (let i = 0; i < GAME_HOURS.length; i++) {
    const sport = SPORTS[(day + i) % SPORTS.length], start = base + GAME_HOURS[i] * 3600e3;
    const len = (DUR.enter + DUR.play[sport] + DUR.result) * 1000;
    if (ms >= start && ms < start + len) return { sport, start, enter: DUR.enter, play: DUR.play[sport], result: DUR.result, seed: day * 16 + i };
  }
  return null;
}
export function nextMatch(ms) {
  const day0 = Math.floor((ms + H9) / DAY);
  for (let day = day0; day <= day0 + 1; day++) for (let i = 0; i < GAME_HOURS.length; i++) {
    const start = day * DAY - H9 + GAME_HOURS[i] * 3600e3;
    if (start > ms) return { sport: SPORTS[(day + i) % SPORTS.length], start, hour: GAME_HOURS[i] };
  }
  return null;
}

const angDiff = (a, b) => { let d = (b - a) % (2 * PI); if (d > PI) d -= 2 * PI; if (d < -PI) d += 2 * PI; return d; };
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
function mkRng(seed) { let s = (seed >>> 0) || 1; return () => { s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const shortName = (v) => { const s = String((v && (v.display || v.name)) || '村人'); return s.length > 7 ? s.slice(0, 7) : s; };

// ---------- 道具（ボール・ラケット・バトン）：丸みと影で立体に ----------
function canvasTex(w, h, draw) { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t; }
function soccerBall() {
  const tex = canvasTex(128, 64, (g, w, h) => { g.fillStyle = '#f7f7f4'; g.fillRect(0, 0, w, h); g.fillStyle = '#1d1f24';
    for (const [x, y] of [[16, 14], [48, 30], [80, 14], [112, 30], [16, 50], [80, 50], [48, 0], [112, 64], [32, 64]]) { g.beginPath(); for (let k = 0; k < 5; k++) { const a = k / 5 * PI * 2; g.lineTo(x + Math.cos(a) * 8, y + Math.sin(a) * 8); } g.fill(); } });
  const m = new THREE.Mesh(new THREE.SphereGeometry(0.16, 22, 16), new THREE.MeshLambertMaterial({ map: tex })); m.castShadow = true; return m;
}
function rugbyBall() {
  const tex = canvasTex(64, 32, (g, w, h) => { g.fillStyle = '#8a4a22'; g.fillRect(0, 0, w, h); g.fillStyle = '#f1ece2'; g.fillRect(14, 0, 4, h); g.fillRect(46, 0, 4, h); g.fillStyle = '#6e3a1a'; g.fillRect(0, 15, w, 2); });
  const geo = new THREE.SphereGeometry(0.13, 20, 14); geo.scale(1, 1, 1.6);
  const m = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ map: tex })); m.castShadow = true; return m;
}
function tennisBall() {
  const tex = canvasTex(32, 16, (g, w, h) => { g.fillStyle = '#d6ec3a'; g.fillRect(0, 0, w, h); g.strokeStyle = '#f6f8e8'; g.lineWidth = 1.4; g.beginPath(); for (let x = 0; x <= w; x++) g.lineTo(x, h / 2 + Math.sin(x / w * PI * 4) * 4); g.stroke(); });
  const m = new THREE.Mesh(new THREE.SphereGeometry(0.07, 14, 10), new THREE.MeshLambertMaterial({ map: tex })); m.castShadow = true; return m;
}
const _mat = {}; const mat = (hex) => (_mat[hex] ||= new THREE.MeshLambertMaterial({ color: hex }));
function racket(frameHex) {
  const g = new THREE.Group();
  const grip = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.22, 0.05), mat(0x2a2a2e)); grip.position.y = -0.08; g.add(grip);
  const neck = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.12, 0.035), mat(frameHex)); neck.position.y = -0.24; g.add(neck);
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.13, 0.018, 8, 22), mat(frameHex)); ring.scale.set(0.82, 1.08, 1); ring.position.y = -0.44; g.add(ring);
  const str = new THREE.Mesh(new THREE.CircleGeometry(0.125, 20), new THREE.MeshLambertMaterial({ color: 0xf2f2ea, transparent: true, opacity: 0.55, side: THREE.DoubleSide, depthWrite: false })); str.scale.set(0.82, 1.08, 1); str.position.y = -0.44; g.add(str);
  g.traverse((o) => { if (o.isMesh) o.castShadow = true; });
  return g;
}
function baton(hex) { const m = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.32, 10), mat(hex)); m.rotation.x = PI / 2; m.castShadow = true; return m; }

// ---------- 札（画面の上に 1 行） ----------
function makeBar() {
  if (typeof document === 'undefined') return { set() {}, tick() {} };
  let host = document.querySelector('.pstage') || document.body;
  const el = document.createElement('div'); el.className = 'stad-bar';
  el.style.cssText = 'position:absolute;left:50%;top:10px;transform:translateX(-50%);z-index:4;max-width:calc(100% - 20px);box-sizing:border-box;white-space:nowrap;overflow:hidden;padding:6px 14px;border-radius:999px;background:linear-gradient(#2c3a52,#1c2638);color:#fff;font:800 15px/1.25 system-ui,"BIZ UDPGothic","Yu Gothic",sans-serif;box-shadow:0 2px 0 #0f1520,0 3px 10px rgba(0,0,0,.28);border:2px solid #f2c81e;pointer-events:none;display:none';
  host.append(el);
  let text = '', lastSeen = 0;
  const fit = () => { let px = 15; el.style.fontSize = px + 'px'; while (px > 9 && el.scrollWidth > el.clientWidth + 1) { px -= 0.5; el.style.fontSize = px + 'px'; } };
  setInterval(() => {
    const on = !!text && performance.now() - lastSeen < 1500;
    const chip = host.querySelector('.sk-chip:not([hidden])'); el.style.top = chip && chip.offsetParent ? '46px' : '10px'; // かぜの札（左上）と重ならない
    if ((el.style.display !== 'none') !== on) { el.style.display = on ? 'block' : 'none'; if (on) fit(); }
  }, 200);
  return { el, host(h) { if (h && h !== host) { host = h; host.append(el); } }, set(t) { if (t === text) return; text = t; el.textContent = t; if (el.style.display !== 'none') fit(); }, tick() { lastSeen = performance.now(); }, get text() { return text; } };
}

export function startStadiumGames(o) {
  const { scene, K, STAD, stadium, houses, findPath, nearestWalkable, walkable, floorAt } = o;
  const Q = typeof location !== 'undefined' ? new URLSearchParams(location.search) : new URLSearchParams();
  const TEST = Q.get('stadiumtest'), TEST_AT = Q.get('stadiumat');
  const d = stadium.dims, f = d.SF * K;
  const CX = STAD.x * K, CZ = STAD.z * K;
  const W = (x, z) => ({ x: CX + x * K, z: CZ + z * K }); // 競技場の中の寸法（動画の単位）→ 世界
  // 芝・トラック（世界の単位。中心からの差）
  const FXH = 16 * f, FZH = 8 * f, LSw = d.Ls * f, R0w = d.R0 * f, RTw = d.RT * K;
  const KERB0 = (d.R0 - 0.32) * f, KERB1 = (d.R0 + 0.06) * f, KERBH = (0.24 - d.TOP) * f;
  const laneR = (i) => (d.R0 + (i + 0.5) * d.LW) * f;
  const lapLen = (i) => 4 * LSw + 2 * PI * laneR(i);
  const FINISH_S = 6.0 * f + LSw; // ゴールの線（南のまっすぐ）までの道のり
  const ovalD = (x, z) => Math.hypot(Math.max(0, Math.abs(x - CX) - LSw), z - CZ);
  function lanePos(i, s) {
    const r = laneR(i), L2 = 2 * LSw, lap = lapLen(i); s = ((s % lap) + lap) % lap;
    let x, z, yaw;
    if (s < L2) { x = -LSw + s; z = r; yaw = PI / 2; }
    else if (s < L2 + PI * r) { const th = (s - L2) / r; x = LSw + r * Math.sin(th); z = r * Math.cos(th); yaw = Math.atan2(Math.cos(th), -Math.sin(th)); }
    else if (s < 2 * L2 + PI * r) { x = LSw - (s - L2 - PI * r); z = -r; yaw = -PI / 2; }
    else { const th = (s - 2 * L2 - PI * r) / r; x = -LSw - r * Math.sin(th); z = -r * Math.cos(th); yaw = Math.atan2(-Math.cos(th), Math.sin(th)); }
    return { x: CX + x, z: CZ + z, yaw };
  }
  // 内側のふち石（芝とトラックのさかい）の上を通る時は、足が石に入らないよう少し上げる
  function floorY(x, z) {
    let y = floorAt(x, z);
    const od = ovalD(x, z);
    if (od > KERB0 - 0.75 && od < KERB1 + 0.75) { const out = Math.max(0, KERB0 - 0.3 - od, od - KERB1 - 0.3); y += KERBH * clamp(1 - out / 0.45, 0, 1); }
    return y;
  }
  const inGoal = (x, z) => { const ax = Math.abs(x - CX), az = Math.abs(z - CZ); return ax > 10.69 && ax < 13.3 && az < 2.92; };
  const okAt = (x, z) => (ovalD(x, z) < RTw - 0.45 ? !inGoal(x, z) : walkable(x, z));
  const gateOut = W(0, -(d.RW1 + 2.4)), gateIn = W(0, -(d.RT - 1.0)), gateMid = W(0, -(d.RW0 + 0.3));
  // テニスコート（北東・外。西の 1 面でダブルス）：T は コートの組のまん中（動画の単位）
  const TX = 24, TZ = -49, TCX = -8.5;
  const TW = (x, z) => W(TX + x, TZ + z);
  const court = TW(TCX, 0), CHL = 6.5 * K, CSW = 2.3 * K;

  // ---------- 観客席の席（village.js の ringEach と同じ並び）。1 段おき・3 席おき ----------
  const seats = [];
  {
    const { LS, RS0, RD, RH, NR, GH, GA, AISLE_X, AISLE_A } = d;
    for (let i = 1; i < NR; i += 2) {
      const r = RS0 + (i + 1) * RD - 0.5, top = RH * (i + 1), step = 0.95;
      const n = Math.round(2 * LS / step);
      for (const sd of [1, -1]) for (let k = 0; k <= n; k += 3) { const x = -LS + 2 * LS * k / n; if (Math.abs(x) < GH + 0.5 || AISLE_X.some((a) => Math.abs(x - a) < 0.6)) continue; seats.push({ x, z: sd * r, nx: 0, nz: sd, top, tier: i }); }
      const m = Math.round(PI * r / step);
      for (const sd of [1, -1]) for (let k = 0; k <= m; k += 3) { const a = PI * k / m; if (Math.abs(a - PI / 2) < GA + 0.5 / r || AISLE_A.some((b) => Math.abs(a - b) < 0.6 / r)) continue; const nx = Math.sin(a) * sd, nz = Math.cos(a) * sd; seats.push({ x: sd * LS + r * nx, z: r * nz, nx, nz, top, tier: i }); }
    }
    // 近い段・まっすぐの所のまん中から
    seats.forEach((s) => { s.pref = s.tier * 4 + (s.nx === 0 ? Math.abs(s.x) * 0.5 : 12 + Math.abs(s.nz) * 4) + (s.nz < 0 ? 0 : 1.5); });
    seats.sort((a, b) => a.pref - b.pref);
  }
  const seatW = (s) => { const p = W(s.x - s.nx * 0.03, s.z - s.nz * 0.03); return { x: p.x, z: p.z, y: (s.top + 0.4) * K + 0.06, yaw: Math.atan2(-s.nx, -s.nz) }; };

  // ---------- 人 ----------
  const actors = [];
  const hero = () => (typeof window !== 'undefined' && window.PLAY && window.PLAY.H && window.PLAY.H.ch.parent === scene ? window.PLAY.H.ch : null);
  function newActor(v, home) {
    const H = makeHero(v), ch = H.ch; ch.visible = false; scene.add(ch);
    const a = { v, ch, name: shortName(v), home, x: 0, z: 0, yaw: 0, path: [], spd: 2.4, face: null, pose: 'idle', moved: 0, ph: Math.random() * 6, r: 0.48, blockT: 0, seat: null, on: false, team: -1, rail: false, running: false, kickT: -9, swingT: -9, cheerT: -9, carry: false, onArrive: null, pending: null, ghost: false };
    actors.push(a); return a;
  }
  function show(a, x, z, yaw) { a.x = x; a.z = z; if (yaw != null) a.yaw = yaw; a.on = true; a.ch.visible = true; }
  function hide(a) { a.on = false; a.ch.visible = false; a.path = []; a.seat = null; a.onArrive = null; }
  function goPath(a, pts, spd, onArrive) { a.path = pts.map((p) => ({ x: p.x, z: p.z })); a.spd = spd || 2.4; a.running = (spd || 2.4) > 3; a.onArrive = onArrive || null; a.face = null; a.pending = null; }
  // 家などから：A* で道をさがしてから extra をつなぐ（重いので 1 コマに 2 人まで）
  function routeTo(a, dest, extra, spd, onArrive) { a.pending = { dest, extra: extra || [], spd: spd || 2.4, onArrive }; a.path = []; a.face = null; }
  function doRoute(a) {
    const P = a.pending; a.pending = null;
    const from = nearestWalkable(a.x, a.z) || { x: a.x, z: a.z }, to = nearestWalkable(P.dest.x, P.dest.z) || P.dest;
    let path = findPath(from, to);
    if (!path) { a.x = to.x; a.z = to.z; path = []; } // 道が見つからない時は着いた所から
    goPath(a, [...path, ...P.extra], P.spd, P.onArrive);
  }
  function blockedAt(a, nx, nz) {
    for (const b of actors) {
      if (b === a || !b.on || b.seat) continue;
      const lim = a.r + b.r, dn = Math.hypot(nx - b.x, nz - b.z);
      if (dn < lim && dn < Math.hypot(a.x - b.x, a.z - b.z)) return true;
    }
    // ボールにめり込まない：持っていない人はボールへ踏み込まず、ドリブルの人はボールを人へ押しこまない
    const B = G && G.ball;
    if (B && B.mesh.visible && !a.ghost && B.mode !== 'air' && B.mode !== 'shot' && B.y < 1.9) {
      if (B.owner !== a) { const dn = Math.hypot(nx - B.x, nz - B.z); if (dn < 0.46 && dn < Math.hypot(a.x - B.x, a.z - B.z)) return true; }
      else if (B.mode === 'carry') {
        const yw = Math.atan2(nx - a.x, nz - a.z), bx = nx + Math.sin(yw) * 0.75, bz = nz + Math.cos(yw) * 0.75;
        for (const b of actors) { if (b === a || !b.on || b.seat) continue; const dn = Math.hypot(bx - b.x, bz - b.z); if (dn < 0.46 && dn < Math.hypot(B.x - b.x, B.z - b.z)) return true; }
      }
    }
    const h = hero(); if (h) { const dn = Math.hypot(nx - h.position.x, nz - h.position.z); if (dn < a.r + 0.48 && dn < Math.hypot(a.x - h.position.x, a.z - h.position.z)) return true; }
    if (!a.ghost && !okAt(nx, nz) && okAt(a.x, a.z)) return true;
    return false;
  }
  const TURN = 10;
  function drive(a, dt) {
    a.moved = 0;
    if (!a.path.length) { if (a.face != null) { const df = angDiff(a.yaw, a.face); a.yaw += Math.sign(df) * Math.min(Math.abs(df), TURN * dt); } return; }
    const p = a.path[0], dx = p.x - a.x, dz = p.z - a.z, dd = Math.hypot(dx, dz);
    if (dd < (a.path.length > 1 ? 0.3 : 0.06)) { a.path.shift(); if (!a.path.length) { const fn = a.onArrive; a.onArrive = null; if (fn) fn(a); } return; }
    // よける：前にいる人の横へそれる（人は進む向きを向いたまま）
    let ux = dx / dd, uz = dz / dd;
    if (!a.noAvoid) {
      const px = -uz, pz = ux;
      for (const b of actors) {
        if (b === a || !b.on || b.seat) continue;
        const rx = b.x - a.x, rz = b.z - a.z, r = Math.hypot(rx, rz);
        if (r > 1.9 || r < 1e-4) continue;
        const along = rx * ux + rz * uz; if (along <= 0 || along > dd + 0.5) continue;
        const side = Math.sign(rx * px + rz * pz) || (a.ph > 3 ? 1 : -1), push = (1.9 - r) / 1.9;
        ux -= px * side * push * 1.3; uz -= pz * side * push * 1.3;
      }
      const n = Math.hypot(ux, uz) || 1; ux /= n; uz /= n;
      if (!a.ghost && !okAt(a.x + ux * 0.9, a.z + uz * 0.9) && okAt(a.x + dx / dd * 0.9, a.z + dz / dd * 0.9)) { ux = dx / dd; uz = dz / dd; }
    }
    const want = Math.atan2(ux, uz), diff = angDiff(a.yaw, want);
    a.yaw += Math.sign(diff) * Math.min(Math.abs(diff), (a.turn || TURN) * dt);
    const rest = angDiff(a.yaw, want);
    if (Math.abs(rest) < 0.45) {
      const step = Math.min(dd, a.spd * dt * Math.cos(rest));
      const nx = a.x + Math.sin(a.yaw) * step, nz = a.z + Math.cos(a.yaw) * step;
      if (!blockedAt(a, nx, nz)) { a.x = nx; a.z = nz; a.moved = step; a.blockT = 0; }
      else {
        a.blockT += dt;
        if (a.blockT > 1.3 && !a.ghost) { // 詰まったら少し右へ回って よける
          const ang = a.yaw - 1.0, wx = a.x + Math.sin(ang) * 1.1, wz = a.z + Math.cos(ang) * 1.1;
          if (okAt(wx, wz)) a.path.unshift({ x: wx, z: wz });
          a.blockT = 0;
        }
      }
    }
  }
  // ---------- ポーズ ----------
  function raiseArms(P, C, w) {
    const k = C ? 1 : 1;
    P.rarm.position.y -= 3.5 * PX * P.rarm.scale.y * k; P.larm.position.y -= 3.5 * PX * P.larm.scale.y * k;
    P.rarm.rotation.set(-2.85, 0, -(C ? 0.9 : 0.3) - w); P.larm.rotation.set(-2.85, 0, (C ? 0.9 : 0.3) + w);
  }
  function poseActor(a, t) {
    const ch = a.ch, P = ch.userData.parts, C = ch.userData.chibi;
    if (a.seat) {
      animate(ch, 'sit', t + a.ph);
      P.body.rotation.x = 0; P.head.rotation.z = 0; P.head.rotation.x = 0.18;
      P.rleg.rotation.set(-PI / 2 + 0.04, 0, -0.04); P.lleg.rotation.set(-PI / 2 + 0.04, 0, 0.04);
      P.rarm.rotation.set(-0.75, 0, -0.08); P.larm.rotation.set(-0.75, 0, 0.08);
      if (a.look != null) P.head.rotation.y = clamp(angDiff(a.yaw, a.look), -0.7, 0.7);
      if (t - a.cheerT < 2.4) raiseArms(P, C, Math.abs(Math.sin((t + a.ph) * 9)) * 0.2);
      return;
    }
    if (a.moved > 1e-4) {
      const run = a.running;
      a.ph += a.moved * (run ? 1.9 : 2.58);
      animate(ch, a.carry ? 'carry' : 'walk', a.ph / 6.2);
      if (run) {
        P.rleg.rotation.x *= 1.45; P.lleg.rotation.x *= 1.45;
        if (!a.carry) { P.rarm.rotation.x *= 1.5; P.larm.rotation.x *= 1.5; }
        P.body.rotation.x = C ? 0.06 : 0.15; P.body.position.y *= 1.4;
      }
      if (a.baton && a.reach) P.rarm.rotation.set(-1.35, 0, 0.05);
    } else {
      const pose = a.pose;
      if (pose === 'crouch') animate(ch, 'gather', t + a.ph);
      else if (pose === 'groundsit') { animate(ch, 'sit', t + a.ph); P.body.rotation.x = -0.05; P.head.rotation.z = 0; P.head.rotation.x = 0.05; }
      else if (a.carry) animate(ch, 'carry', 0);
      else animate(ch, 'idle', t + a.ph);
      if (pose === 'set') { P.body.rotation.x = C ? 0.08 : 0.2; P.body.position.y = 0.02; P.rleg.rotation.x = 0.28; P.lleg.rotation.x = -0.22; P.rarm.rotation.x = 0.35; P.larm.rotation.x = -0.45; }
      if (pose === 'ready') { P.body.rotation.x = C ? 0.05 : 0.12; P.rleg.rotation.x = 0.12; P.lleg.rotation.x = -0.12; }
      if (pose === 'reachback') P.rarm.rotation.set(0.75, 0, -0.12);
      if (a.look != null && !a.carry) P.head.rotation.y = clamp(angDiff(a.yaw, a.look), -0.6, 0.6);
      if (t - a.cheerT < 2.6) raiseArms(P, C, Math.abs(Math.sin((t + a.ph) * 10)) * 0.2);
    }
    // ける（0.3 秒）
    const kk = (t - a.kickT) / 0.3;
    if (kk >= 0 && kk < 1) { P.rleg.rotation.x = -1.05 * Math.sin(kk * PI); P.lleg.rotation.x = 0.18; }
    // テニス：構え・振る（右の横で、前へ振りぬく）
    if (a.racket) {
      const sk = (t - a.swingT) / 0.45;
      if (sk >= 0 && sk < 1) { const phi = -0.95 + 2.0 * sk; P.rarm.rotation.set(0, phi, -1.2); P.body.rotation.y = phi * 0.28; P.larm.rotation.set(-0.5, 0, 0.35); }
      else if (!a.moved) P.rarm.rotation.set(-0.7, 0, -0.32);
      else P.rarm.rotation.set(-0.55, 0, -0.32);
    }
  }

  // ---------- 試合 ----------
  const bar = makeBar();
  let G = null, lastMs = 0, dead = [];
  const nowMs = () => Date.now();
  let testMatch = null;
  if (TEST) {
    const sp = SPORTS.includes(TEST) ? TEST : SPORTS[Math.floor(Date.now() / 1000) % SPORTS.length];
    testMatch = { sport: sp, start: Date.now() + 800, enter: TEST_AT === 'play' ? 0 : 45, play: TEST_PLAY[sp], result: 14, seed: 7 + SPORTS.indexOf(sp) * 101, test: true };
  }
  const curMatch = (ms) => (testMatch ? (ms < testMatch.start + (testMatch.enter + testMatch.play + testMatch.result) * 1000 + 60e3 ? testMatch : null) : matchAt(ms));

  function homeOf(h) { const fx = Math.sin(h.rot), fz = Math.cos(h.rot); return nearestWalkable(h.x + fx * 2.3, h.z + fz * 2.3) || { x: h.x + fx * 2.3, z: h.z + fz * 2.3 }; }
  const people = houses.filter((h) => h.v).map((h) => ({ v: h.v, home: homeOf(h) }));

  function newGame(m) {
    const rnd = mkRng(m.seed * 7919 + 13);
    const order = people.slice(); for (let i = order.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [order[i], order[j]] = [order[j], order[i]]; }
    const need = { soccer: 10, rugby: 10, tennis: 4, sprint: 8, relay: 16 }[m.sport];
    const g = { m, sport: m.sport, rnd, players: [], fans: [], visitors: [], ball: null, msg: '', flash: null, state: 'new', e: 0, t: 0 };
    order.forEach((p, i) => { const a = newActor(p.v, p.home); (i < need ? g.players : g.fans).push(a); });
    for (let i = g.players.length; i < need; i++) g.players.push(newActor({ key: 'guest' + i, skin: 120 + i * 3, display: 'おきゃく' + (i + 1) }, null)); // 村人が足りない時
    if (m.sport !== 'tennis') for (let i = 0; i < 26; i++) g.visitors.push(newActor({ key: 'visitor' + i, skin: 100 + Math.floor(rnd() * 90) }, null));
    SPORT[m.sport].setup(g);
    return g;
  }
  // 観客：席に座る（村人はゲートまで歩いてから中へ。おきゃくは はじめから）
  function seatFans(g, instant) {
    if (g.sport === 'tennis') {
      g.fans.forEach((a, i) => {
        const x = (i < 5 ? -15 + i * 3.1 : 2 + (i - 5) * 3.1), sp = TW(x, 6.9);
        if (instant) { show(a, sp.x, sp.z, PI); a.face = PI; }
        else { show(a, a.home.x, a.home.z); routeTo(a, sp, [], 2.4, (b) => { b.face = PI; }); }
      });
      return;
    }
    let si = 0;
    for (const a of g.fans) {
      const s = seats[si++ % seats.length]; a.seatAt = seatW(s);
      if (instant) { sit(a); continue; }
      show(a, a.home.x, a.home.z);
      routeTo(a, gateOut, [gateMid], 2.4, (b) => { hide(b); b.sitAt = g.t + 3 + Math.random() * 4; });
    }
    for (const a of g.visitors) { const s = seats[si++ % seats.length]; a.seatAt = seatW(s); sit(a); }
  }
  function sit(a) { const s = a.seatAt; a.on = true; a.ch.visible = true; a.seat = s; a.x = s.x; a.z = s.z; a.yaw = s.yaw; a.path = []; }
  // 帰る：選手はゲートから外へ、観客は席から消えてゲートの外に出て、家へ
  function goHome(g) {
    const all = [...g.players, ...g.fans, ...g.visitors];
    for (const a of all) {
      a.carry = false; a.pose = 'idle'; a.rail = false; a.look = null; if (a.racket) { a.racket.parent && a.racket.parent.remove(a.racket); a.racket = null; } if (a.baton) { a.baton.parent && a.baton.parent.remove(a.baton); a.baton = null; }
      if (!a.on) { a.leaveAt = g.t + Math.random() * 6; a.waitGate = !!a.home; continue; }
      if (a.seat) { a.leaveAt = g.t + 0.5 + Math.random() * 10; continue; }
      const inside = ovalD(a.x, a.z) < RTw + 0.5 && g.sport !== 'tennis';
      const home = a.home;
      if (inside) goPath(a, [gateIn, gateMid, gateOut], 2.4, (b) => (home ? routeTo(b, home, [], 2.4, hide) : hide(b)));
      else if (g.sport === 'tennis' && a.exitPts) goPath(a, a.exitPts, 2.4, (b) => (home ? routeTo(b, home, [], 2.4, hide) : hide(b)));
      else if (home) routeTo(a, home, [], 2.4, hide); else hide(a);
    }
    if (g.ball) { scene.remove(g.ball.mesh); g.ball = null; }
  }
  function tickLeaving(g) {
    for (const a of [...g.fans, ...g.visitors]) {
      if (!a.on && !a.seat && !a.waitGate && a.leaveAt != null && !a.home) a.leaveAt = null;
      if (a.leaveAt == null || g.t < a.leaveAt) continue;
      if (a.seat) { hide(a); a.waitGate = !!a.home; a.leaveAt = g.t + 3 + Math.random() * 3; continue; }
      if (a.waitGate) {
        if (actors.some((b) => b.on && !b.seat && Math.hypot(b.x - gateOut.x, b.z - gateOut.z) < 1.6)) { a.leaveAt = g.t + 0.6; continue; }
        a.waitGate = false; a.leaveAt = null; show(a, gateOut.x, gateOut.z, 0); routeTo(a, a.home, [], 2.4, hide);
      }
    }
  }

  // ---------- サッカー・ラグビー（共通：チームの向き） ----------
  const dirOf = (team) => (team === 0 ? 1 : -1);
  const toW2 = (team, u, v) => ({ x: CX + dirOf(team) * u, z: CZ + dirOf(team) * v });
  const toU = (team, x, z) => ({ u: dirOf(team) * (x - CX), v: dirOf(team) * (z - CZ) });
  const fwdOf = (a) => ({ x: Math.sin(a.yaw), z: Math.cos(a.yaw) });
  function laneClear(x0, z0, x1, z1, skip, rad) {
    const lx = x1 - x0, lz = z1 - z0, L2 = lx * lx + lz * lz || 1;
    for (const b of actors) {
      if (!b.on || b.seat || skip.includes(b)) continue;
      const k = clamp(((b.x - x0) * lx + (b.z - z0) * lz) / L2, 0, 1), px = x0 + lx * k - b.x, pz = z0 + lz * k - b.z;
      if (Math.hypot(px, pz) < rad) return false;
    }
    return true;
  }
  function scriptGoals(g, nMin, nMax, minGap) {
    const n = nMin + Math.floor(g.rnd() * (nMax - nMin + 1)), out = [], P = g.m.play;
    for (let tries = 0; out.length < n && tries < 200; tries++) {
      const t = P * (0.12 + g.rnd() * 0.8);
      if (out.every((q) => Math.abs(q.t - t) > minGap)) out.push({ t, team: g.rnd() < 0.5 ? 0 : 1, done: false });
    }
    return out.sort((a, b) => a.t - b.t);
  }
  const scoreOf = (g, team, per = 1) => g.goals.filter((q) => q.team === team && (q.done || g.pe > q.t + 6)).length * per;

  const SOC_BASE = [[-10.35, 0], [-6.2, -2.6], [-6.2, 2.6], [-1.9, -2.2], [-1.9, 2.2]];
  const RUG_BASE = [[-8.2, 0], [-5.6, -3.4], [-5.6, 3.4], [-3.0, -1.4], [-3.0, 1.4]];

  const SPORT = {};
  // ===== サッカー =====
  SPORT.soccer = {
    setup(g) {
      stadium.setField('soccer');
      g.goals = scriptGoals(g, g.m.test ? 2 : 2, g.m.test ? 3 : 5, g.m.test ? 16 : 40);
      g.players.forEach((a, i) => { a.team = i < 5 ? 0 : 1; a.role = i % 5; a.gk = a.role === 0; setArmor(a.ch, { body: (a.gk ? 'wool#' + (a.team ? '7ed0f0' : 'f0a040') : 'leather#' + TEAM[a.team].hex) }); });
      const m = soccerBall(); scene.add(m);
      g.ball = { mesh: m, x: CX, z: CZ, y: 0.16, vx: 0, vz: 0, mode: 'free', owner: null, r: 0.16, noPick: null, noPickT: 0 };
    },
    spot(g, a) { const [u, v] = SOC_BASE[a.role]; return toW2(a.team, a.role === 3 && a.team === 0 ? -0.9 : u, a.role === 3 && a.team === 0 ? 0 : v); },
    tick(g, dt, t) { footballTick(g, dt, t, false); },
    status(g) { return `サッカーの試合中　${TEAM[0].name} ${scoreOf(g, 0)} - ${scoreOf(g, 1)} ${TEAM[1].name}`; },
    result(g) { const a = scoreOf(g, 0), b = scoreOf(g, 1); return a === b ? `サッカー：引き分け ${a} - ${b}` : `サッカー：${TEAM[a > b ? 0 : 1].name}チームの勝ち ${Math.max(a, b)} - ${Math.min(a, b)}`; },
  };
  // ===== ラグビー =====
  SPORT.rugby = {
    setup(g) {
      stadium.setField('rugby');
      g.goals = scriptGoals(g, 2, g.m.test ? 3 : 5, g.m.test ? 16 : 40);
      g.players.forEach((a, i) => { a.team = i < 5 ? 0 : 1; a.role = i % 5; setArmor(a.ch, { body: 'leather#' + TEAM[a.team].hex }); });
      const m = rugbyBall(); scene.add(m);
      g.ball = { mesh: m, x: CX, z: CZ, y: 0.13, vx: 0, vz: 0, mode: 'free', owner: null, r: 0.13 };
    },
    spot(g, a) { const [u, v] = RUG_BASE[a.role]; return toW2(a.team, a.role === 0 && a.team === 0 ? -1.0 : u, a.role === 0 && a.team === 0 ? 0 : v); },
    tick(g, dt, t) { footballTick(g, dt, t, true); },
    status(g) { return `ラグビーの試合中　${TEAM[0].name} ${scoreOf(g, 0, 5)} - ${scoreOf(g, 1, 5)} ${TEAM[1].name}`; },
    result(g) { const a = scoreOf(g, 0, 5), b = scoreOf(g, 1, 5); return a === b ? `ラグビー：引き分け ${a} - ${b}` : `ラグビー：${TEAM[a > b ? 0 : 1].name}チームの勝ち ${Math.max(a, b)} - ${Math.min(a, b)}`; },
  };

  // サッカー・ラグビーの動き（rug：手で持って走る・タックル・トライ）
  function footballTick(g, dt, t, rug) {
    const B = g.ball, pe = g.pe;
    const inPlay = g.players.filter((a) => a.arrived);
    const ballTo = (a) => { if (rug) { const fw = fwdOf(a); return { x: a.x + fw.x * 0.42, z: a.z + fw.z * 0.42, y: 1.08 }; } const fw = fwdOf(a); return { x: a.x + fw.x * 0.75, z: a.z + fw.z * 0.75, y: B.r }; };
    const give = (a) => { if (B.owner && B.owner !== a) { B.owner.carry = false; B.owner.r = 0.48; } B.owner = a; B.mode = rug ? 'hand' : 'carry'; a.carry = rug; a.r = rug ? 0.55 : 0.72; a.passAt = t + (rug ? 1.6 : 1.0) + g.rnd() * 2.0; a.drib = null; for (const b of g.players) b.waitBall = false; };
    const release = () => { if (B.owner) { B.owner.carry = false; B.owner.r = 0.48; } B.owner = null; };
    // ボールを転がす・飛ばす（パス・シュート・ラグビーの投げるパス）
    const kickTo = (a, x, z, speed) => { const p = ballTo(a); release(); B.x = p.x; B.z = p.z; const dx = x - B.x, dz = z - B.z, L = Math.hypot(dx, dz) || 1; B.mode = 'free'; B.vx = dx / L * speed; B.vz = dz / L * speed; B.noPick = a; B.noPickT = t + 0.35; a.kickT = t; };
    // 受ける人の側から放る（後ろへのパスで自分の体を通さない）
    const tossTo = (a, b, dur) => { const p = ballTo(a), L = Math.hypot(b.x - a.x, b.z - a.z) || 1; p.x = a.x + (b.x - a.x) / L * 0.5; p.z = a.z + (b.z - a.z) / L * 0.5; release(); B.mode = 'air'; B.air = { x0: p.x, z0: p.z, y0: p.y, to: b, t0: t, dur, h: 0.55 }; b.waitBall = true; b.path = []; a.passAt = 0; };
    const next = g.goals.find((q) => !q.done && q.t > pe - 6);
    const forcing = next && next.t - pe < 9 ? next : null;
    const F = forcing ? forcing.team : -1;

    // --- ゴール・トライのあと：喜ぶ → ボールを取りに行く → 続ける ---
    if (g.pause) {
      const P = g.pause;
      for (const a of inPlay) {
        if (P.kind === 'cheer' && a.team === P.team && !a.cheered) { a.cheered = true; a.cheerT = t + Math.random() * 0.4; }
        if (a === P.keeper) continue;
        if (!rug || a !== B.owner) { const s = formation(g, a, rug, true); if (Math.hypot(s.x - a.x, s.z - a.z) > 0.4) { if (!a.path.length || Math.hypot(a.path[a.path.length - 1].x - s.x, a.path[a.path.length - 1].z - s.z) > 0.8) goPath(a, [s], 2.4); } else { a.path = []; a.face = Math.atan2(B.x - a.x, B.z - a.z); } }
        a.look = Math.atan2(B.x - a.x, B.z - a.z);
      }
      if (t > P.until && P.kind === 'cheer') {
        for (const a of inPlay) a.cheered = false;
        if (rug) { // 置いたボールを拾って、相手の近くの人へ投げて返す
          const c = B.owner || P.scorer; c.pose = 'idle'; if (B.mode !== 'hand') give(c);
          const opp = inPlay.filter((b) => b.team !== c.team).sort((p, q) => Math.hypot(p.x - c.x, p.z - c.z) - Math.hypot(q.x - c.x, q.z - c.z))[0];
          if (opp && laneClear(c.x, c.z, opp.x, opp.z, [c, opp], 0.75)) { tossTo(c, opp, 0.7); g.pause = null; }
          else if (opp) { goPath(c, [{ x: c.x - dirOf(c.team) * 2.5, z: c.z * 0.9 + CZ * 0.1 }], 2.4); P.until = t + 1.2; }
          else g.pause = null;
        } else { P.kind = 'fetch'; }
      }
      if (P.kind === 'fetch') { // キーパーがゴールの中のボールを拾う
        const k = P.keeper, bu = toU(k.team, B.x, B.z);
        if (!P.step) { P.step = 'walk'; k.ghost = true; goPath(k, [toW2(k.team, -10.95, clamp(bu.v, -1.45, 1.45))], 2.4, () => { P.step = 'face'; k.face = Math.atan2(B.x - k.x, B.z - k.z); }); }
        if (P.step === 'face' && Math.abs(angDiff(k.yaw, k.face)) < 0.05) { P.step = 'crouch'; k.pose = 'crouch'; P.t1 = t + 0.6; }
        if (P.step === 'crouch' && t > P.t1) { k.pose = 'idle'; B.mode = 'hold'; B.owner = k; k.carry = true; P.step = 'out'; goPath(k, [toW2(k.team, -9.6, clamp(bu.v, -1.4, 1.4))], 2.4, () => { P.step = 'drop'; }); }
        if (P.step === 'drop') { k.carry = false; k.ghost = false; give(k); k.passAt = t + 0.4; g.pause = null; }
      }
      moveBall(g, dt, t, rug, inPlay, give);
      return;
    }

    // --- ふだん ---
    const own = B.owner;
    // 決まった点の前は、その組がボールを持つ（相手が持っていたら、F の人へのパスがずれて取られる）
    if (forcing && own && own.team !== F && !g.tackle) {
      const tgt = inPlay.filter((b) => b.team === F && !b.gk).sort((p, q) => Math.hypot(p.x - own.x, p.z - own.z) - Math.hypot(q.x - own.x, q.z - own.z))[0];
      if (tgt && (!rug || laneClear(own.x, own.z, tgt.x, tgt.z, [own, tgt], 0.75))) { if (rug) tossTo(own, tgt, 0.6); else kickTo(own, tgt.x, tgt.z, Math.sqrt(2 * 2.5 * Math.hypot(tgt.x - own.x, tgt.z - own.z)) + 0.4); }
    }
    for (const a of inPlay) {
      a.look = Math.atan2(B.x - a.x, B.z - a.z);
      if (a.pose === 'crouch' && !(g.tackle && (g.tackle.c === a || g.tackle.d === a))) a.pose = 'idle';
      if (g.tackle && (g.tackle.c === a || g.tackle.d === a)) continue;
      if (a.waitBall) { a.path = []; a.face = a.look; continue; }
      const slow = forcing && a.team !== F ? 0.68 : 1;
      if (a === B.owner) { carrierAI(g, a, t, rug, forcing, inPlay, kickTo, tossTo); continue; }
      if (a.gk) { // キーパー：ゴールの前で ボールの横の位置に
        const bu = toU(a.team, B.x, B.z);
        if (B.mode === 'free' && Math.hypot(B.x - a.x, B.z - a.z) < 2.6 && bu.u < -7.5 && !(g.shot)) { goPath(a, [{ x: B.x, z: B.z }], 3.4 * slow); continue; }
        const s = toW2(a.team, -10.35, clamp(bu.v * 0.4, -1.0, 1.0));
        if (Math.hypot(s.x - a.x, s.z - a.z) > 0.25 && !g.shot) goPath(a, [s], 2.4); else { a.path = []; a.face = a.look; }
        continue;
      }
      const ours = B.owner && B.owner.team === a.team;
      const chaser = !ours && !g.shot && nearestTo(inPlay.filter((b) => b.team === a.team && !b.gk && !b.waitBall), B.x, B.z) === a;
      if (chaser) {
        const lead = B.mode === 'free' ? 0.35 : 0.1, tx = B.x + B.vx * lead, tz = B.z + B.vz * lead;
        const c = clampField(a.team, tx, tz, rug);
        if (rug && B.owner) { // タックル
          const dd = Math.hypot(B.owner.x - a.x, B.owner.z - a.z);
          if (dd < 1.3 && B.owner.team !== F && !g.tackle && Math.random() < dt * 1.6) { startTackle(g, B.owner, a, t); continue; }
        }
        if (!rug && B.owner && Math.hypot(B.owner.x - a.x, B.owner.z - a.z) < 1.3 && B.owner.team !== F && Math.random() < dt * 0.9) { // 足でうばう
          const o = B.owner, fw = fwdOf(a); release(); B.mode = 'free'; const p = ballTo(o); B.x = p.x; B.z = p.z; B.vx = (a.x - B.x) * 1.5 + fw.x * 0.2; B.vz = (a.z - B.z) * 1.5 + fw.z * 0.2; B.noPick = o; B.noPickT = t + 0.6; a.kickT = t; continue;
        }
        goPath(a, [c], 4.4 * slow); continue;
      }
      const s = formation(g, a, rug, false);
      const far = Math.hypot(s.x - a.x, s.z - a.z);
      if (far > 0.45) goPath(a, [s], far > 2.2 ? 3.8 * slow : 2.4); else { a.path = []; a.face = a.look; }
    }
    if (g.tackle) tickTackle(g, t, inPlay, give, tossTo);
    moveBall(g, dt, t, rug, inPlay, give);
  }
  function nearestTo(list, x, z) { let best = null, bd = 1e9; for (const a of list) { const dd = Math.hypot(a.x - x, a.z - z); if (dd < bd) { bd = dd; best = a; } } return best; }
  function clampField(team, x, z, rug) { return { x: clamp(x, CX - FXH + 1.0, CX + FXH - 1.0), z: clamp(z, CZ - FZH + 0.6, CZ + FZH - 0.6) }; }
  function formation(g, a, rug, reset) {
    const B = g.ball, base = (rug ? RUG_BASE : SOC_BASE)[a.role];
    const bu = toU(a.team, B.x, B.z), att = B.owner && B.owner.team === a.team;
    let u = base[0], v = base[1];
    if (!reset) {
      if (rug && att && B.owner) { // ラグビーは持つ人のうしろ・横（パスはうしろへ）
        const cu = toU(a.team, B.owner.x, B.owner.z); u = cu.u - 2.2 - (a.role % 2) * 0.6; v = cu.v + (v >= 0 ? 1 : -1) * (2.2 + (a.role > 2 ? 1.4 : 0));
      } else { u = base[0] + (bu.u + (att ? 1.5 : -1.0)) * 0.55; v = base[1] + bu.v * 0.25; }
    }
    u = clamp(u, -9.6, rug ? 9.0 : 7.0); v = clamp(v, -4.9, 4.9);
    return toW2(a.team, u, v);
  }
  function carrierAI(g, a, t, rug, forcing, inPlay, kickTo, tossTo) {
    const B = g.ball, me = toU(a.team, a.x, a.z), mine = forcing && forcing.team === a.team, pe = g.pe;
    a.look = null;
    if (mine) {
      if (rug) { // トライ：インゴールの横（ゴールの柱をよける）へ走りこむ
        if (!a.tryTo) { const sv = me.v >= 0 ? 1 : -1; a.tryTo = { u: 12.2, v: sv * (3.3 + g.rnd() * 0.9) }; }
        const tw = toW2(a.team, a.tryTo.u, a.tryTo.v);
        if (me.u < 10.3) { const w = toW2(a.team, Math.min(me.u + 3, 10.6), a.tryTo.v); goPath(a, [w, tw], 4.0); }
        if (Math.hypot(tw.x - a.x, tw.z - a.z) < 0.15 || (!a.path.length && me.u > 11.6)) { // 地面にボールを置く
          a.path = []; a.pose = 'crouch'; a.carry = false; const fw = fwdOf(a); B.owner = null; B.mode = 'rest'; B.x = a.x + fw.x * 0.62; B.z = a.z + fw.z * 0.62; B.y = 0.13; B.restYaw = a.yaw;
          forcing.done = true; a.tryTo = null; a.r = 0.48; g.pause = { kind: 'cheer', team: a.team, until: t + 3.2, scorer: a };
          setTimeout(() => { if (a.pose === 'crouch') a.pose = 'idle'; }, 1300);
          cheerFans(g, t);
        }
        return;
      }
      // サッカー：ゴールへドリブルして、時間になったらシュート
      const gt = toW2(a.team, 7.6, clamp(me.v * 0.5, -1.6, 1.6));
      if (Math.hypot(gt.x - a.x, gt.z - a.z) > 0.3) goPath(a, [gt], 3.9); else { a.path = []; a.face = Math.atan2(toW2(a.team, 11.5, 0).x - a.x, toW2(a.team, 11.5, 0).z - a.z); }
      if (pe >= forcing.t - 0.8 && me.u > 2.5) {
        const gk = g.players.find((b) => b.gk && b.team !== a.team);
        const kz = gk ? toU(a.team, gk.x, gk.z).v : 0, zt = kz > 0 ? -1.45 : 1.45;
        const p1 = toW2(a.team, 11.75, zt), p0 = { x: B.x, z: B.z };
        if (laneClear(p0.x, p0.z, p1.x, p1.z, [a], 0.72)) {
          const owner = a; owner.carry = false; B.owner = null; B.mode = 'shot'; B.shot = { x0: p0.x, z0: p0.z, x1: p1.x, z1: p1.z, t0: t, dur: Math.hypot(p1.x - p0.x, p1.z - p0.z) / 11, goal: forcing, team: a.team }; g.shot = true; a.kickT = t;
          if (gk) { gk.path = []; }
        }
      }
      return;
    }
    // ふだん：前へ運んで、ときどきパス（キーパーは動かずにパス）
    if (a.gk) { a.path = []; a.face = Math.atan2(dirOf(a.team), 0); }
    if (!a.drib || t > a.drib.until) { const lim = rug ? 8.6 : 6.4; a.drib = { u: Math.min(me.u + 3.5, lim), v: clamp(me.v * 0.6 + (g.rnd() - 0.5) * 3, -4.5, 4.5), until: t + 1.2 + g.rnd() * 1.2 }; }
    const tw = toW2(a.team, a.drib.u, a.drib.v);
    if (!a.gk) goPath(a, [tw], rug ? 3.9 : 3.7);
    const tooDeep = me.u > (rug ? 8.0 : 6.0);
    if (t > a.passAt || tooDeep) {
      const mates = inPlay.filter((b) => b.team === a.team && b !== a && !b.waitBall && (!b.gk || tooDeep));
      const cands = mates.map((b) => ({ b, u: toU(a.team, b.x, b.z).u, d: Math.hypot(b.x - a.x, b.z - a.z) }))
        .filter((c) => c.d > 2 && c.d < 11 && (rug ? c.u < me.u + 0.2 : true) && (!tooDeep || c.u < me.u - 1.5))
        .sort((p, q) => (rug ? p.d - q.d : (q.u - p.u) * 0.6 + (p.d - q.d) * 0.4));
      for (const c of cands) {
        const p = rug ? { x: a.x, z: a.z } : { x: a.x + fwdOf(a).x * 0.75, z: a.z + fwdOf(a).z * 0.75 };
        if (!laneClear(p.x, p.z, c.b.x, c.b.z, [a, c.b], rug ? 0.75 : 0.55)) continue;
        if (rug) tossTo(a, c.b, 0.45 + c.d * 0.06); else { kickTo(a, c.b.x, c.b.z, Math.sqrt(2 * 2.5 * c.d) + 0.35); c.b.waitBall = true; c.b.path = []; }
        return;
      }
      a.passAt = t + 0.5;
    }
  }
  function startTackle(g, c, d, t) {
    g.tackle = { c, d, until: t + 1.15 }; c.path = []; d.path = []; c.pose = 'crouch'; d.pose = 'crouch';
    d.face = Math.atan2(c.x - d.x, c.z - d.z);
  }
  function tickTackle(g, t, inPlay, give, tossTo) {
    const T = g.tackle; if (t < T.until) return;
    g.tackle = null; T.c.pose = 'idle'; T.d.pose = 'idle';
    const B = g.ball; if (B.owner !== T.c) return;
    if (g.rnd() < 0.35) { if (laneClear(T.c.x, T.c.z, T.d.x, T.d.z, [T.c, T.d], 0.7)) tossTo(T.c, T.d, 0.45); return; }
    const mates = inPlay.filter((b) => b.team === T.c.team && b !== T.c).sort((p, q) => Math.hypot(p.x - T.c.x, p.z - T.c.z) - Math.hypot(q.x - T.c.x, q.z - T.c.z));
    for (const b of mates) if (laneClear(T.c.x, T.c.z, b.x, b.z, [T.c, b], 0.75)) { tossTo(T.c, b, 0.6); return; }
    T.c.passAt = t + 0.6;
  }
  function moveBall(g, dt, t, rug, inPlay, give) {
    const B = g.ball, m = B.mesh;
    const px = B.x, pz = B.z;
    if (B.mode === 'carry' || B.mode === 'hand' || B.mode === 'hold') {
      const a = B.owner, fw = fwdOf(a);
      if (B.mode === 'carry') {
        B.x = a.x + fw.x * 0.75; B.z = a.z + fw.z * 0.75;
        // 向きを変えた時に相手の足へ入らないよう、ボールを外へ押し出す
        for (const b of actors) { if (b === a || !b.on || b.seat) continue; const dx = B.x - b.x, dz = B.z - b.z, dn = Math.hypot(dx, dz); if (dn < 0.46) { const k = dn > 1e-3 ? 0.46 / dn : 0; B.x = k ? b.x + dx * k : px; B.z = k ? b.z + dz * k : pz; } }
        B.y = B.r + floorY(B.x, B.z);
      }
      else { B.x = a.x + fw.x * 0.43; B.z = a.z + fw.z * 0.43; B.y = (a.ch.userData.chibi ? 0.9 : 1.08) + floorY(a.x, a.z); if (rug) m.rotation.set(0, a.yaw, 0); }
    } else if (B.mode === 'free') {
      const sp = Math.hypot(B.vx, B.vz);
      if (sp > 0) { const ns = Math.max(0, sp - 2.5 * dt); B.vx *= ns / sp; B.vz *= ns / sp; }
      B.x += B.vx * dt; B.z += B.vz * dt;
      // 芝の外へ出そうなら止める（ラインの外へは転がさない）
      if (Math.abs(B.x - CX) > FXH - 0.25 || Math.abs(B.z - CZ) > FZH - 0.25) { B.x = clamp(B.x, CX - FXH + 0.25, CX + FXH - 0.25); B.z = clamp(B.z, CZ - FZH + 0.25, CZ + FZH - 0.25); B.vx *= 0.2; B.vz *= 0.2; }
      // 人の足にぶつかる前に、その人が止める
      const h = hero(); if (h && Math.hypot(B.x - h.position.x, B.z - h.position.z) < 0.62) { B.x = px; B.z = pz; B.vx = B.vz = 0; }
      B.y = B.r + floorY(B.x, B.z);
      for (const a of inPlay) {
        if (a === B.noPick && t < B.noPickT) continue;
        if (a.pose === 'crouch' || (g.pause && g.pause.kind !== 'fetch')) continue;
        if (Math.hypot(B.x - a.x, B.z - a.z) < 0.72) { give(a); break; }
      }
      if (g.pause) { for (const a of inPlay) if (Math.hypot(B.x - a.x, B.z - a.z) < 0.62) { B.x = px; B.z = pz; B.vx = B.vz = 0; } }
      // 拾えない人（蹴った直後など）の足には入らない：手前で止める
      if (B.mode === 'free') for (const a of actors) { if (!a.on || a.seat || a.ghost) continue; const dn = Math.hypot(B.x - a.x, B.z - a.z); if (dn < 0.5 && dn < Math.hypot(px - a.x, pz - a.z)) { B.x = px; B.z = pz; B.vx = B.vz = 0; break; } }
    } else if (B.mode === 'air') { // 投げたボール（手から手へ）
      const A = B.air, k = Math.min(1, (t - A.t0) / A.dur), to = A.to;
      const fw0 = fwdOf(to), bx0 = A.x0 - to.x, bz0 = A.z0 - to.z, bl = Math.hypot(bx0, bz0) || 1;
      // 受ける人の前から来るなら手元へ、後ろや横からなら投げた側の体の外で受ける
      const fw = fw0.x * bx0 + fw0.z * bz0 > 0 ? fw0 : { x: bx0 / bl, z: bz0 / bl };
      const tx = to.x + fw.x * 0.5, tz = to.z + fw.z * 0.5, ty = (to.ch.userData.chibi ? 0.9 : 1.08) + floorY(to.x, to.z);
      B.x = A.x0 + (tx - A.x0) * k; B.z = A.z0 + (tz - A.z0) * k; B.y = A.y0 + (ty - A.y0) * k + A.h * 4 * k * (1 - k);
      if (rug) m.rotation.set(-0.5 + k, Math.atan2(tx - A.x0, tz - A.z0), 0);
      if (k >= 1) give(to);
    } else if (B.mode === 'shot') {
      const S = B.shot, k = Math.min(1, (t - S.t0) / S.dur);
      B.x = S.x0 + (S.x1 - S.x0) * k; B.z = S.z0 + (S.z1 - S.z0) * k; B.y = B.r + floorY(B.x, B.z) + 0.85 * 4 * k * (1 - k);
      if (k >= 1) {
        B.mode = 'rest'; g.shot = false; S.goal.done = true;
        const keeper = g.players.find((b) => b.gk && b.team !== S.team);
        g.pause = { kind: 'cheer', team: S.team, until: t + 3.0, keeper };
        cheerFans(g, t);
      }
    }
    // 転がる向きに回す
    const mx = B.x - px, mz = B.z - pz, md = Math.hypot(mx, mz);
    if (!rug && md > 1e-5 && (B.mode === 'free' || B.mode === 'carry' || B.mode === 'shot')) m.rotateOnWorldAxis(_ax.set(mz / md, 0, -mx / md), md / B.r);
    if (rug && B.mode === 'rest') m.rotation.set(0, B.restYaw || 0, 0);
    m.position.set(B.x, B.y, B.z);
  }
  const _ax = new THREE.Vector3();
  function cheerFans(g, t) { for (const a of [...g.fans, ...g.visitors]) if (a.on && Math.random() < 0.7) a.cheerT = t + Math.random() * 0.8; }

  // ===== テニス（外の西のコートでダブルス） =====
  SPORT.tennis = {
    setup(g) {
      g.players.forEach((a, i) => {
        a.team = i < 2 ? 0 : 1; a.side = i % 2 ? 1 : -1; setArmor(a.ch, { body: 'leather#' + (a.team ? 'd8383a' : '2f6fd0') });
        a.racket = racket(a.team ? 0xd8383a : 0x2f6fd0); a.ch.userData.parts.hand.add(a.racket); a.turn = 12;
        const ent = a.team === 0 ? [TW(-18.8, a.side * 0.4), TW(-15.6, a.side * 0.4)] : [TW(0, 6.8), TW(0, 3.6)];
        a.entPts = ent; a.exitPts = ent.slice().reverse();
      });
      // ゲームの勝ち負け（先に 6、2 つ差。6-6 は 7-6）
      const gs = [0, 0], seq = [], pw = 0.5 + (g.rnd() - 0.5) * 0.3;
      while (true) { const w = g.rnd() < pw ? 0 : 1; gs[w]++; seq.push(w); if ((gs[w] >= 6 && gs[w] - gs[1 - w] >= 2) || gs[w] === 7) break; }
      g.games = seq; g.tb = { ball: null };
      const m = tennisBall(); m.visible = false; scene.add(m); g.ball = { mesh: m };
      g.rally = { st: 'idle', server: 0, srvIdx: 0, until: 0 };
    },
    spot(g, a) { return this.base(a); },
    base(a) { const u = (a.team === 0 ? -1 : 1) * 5.6 * K, v = a.side * 0.85; return { x: court.x + u, z: court.z + v }; },
    tick(g, dt, t) { tennisTick(g, dt, t); },
    games(g) { const n = Math.min(g.games.length, Math.floor(g.pe / (g.m.play / g.games.length))); const s = [0, 0]; for (let i = 0; i < n; i++) s[g.games[i]]++; return s; },
    status(g) { const s = this.games(g); return `テニスの試合中　ゲーム ${s[0]} - ${s[1]}`; },
    result(g) { const s = [0, 0]; for (const w of g.games) s[w]++; const w = s[0] > s[1] ? 0 : 1, p = g.players.filter((a) => a.team === w); return `テニス：${p.map((a) => a.name).join('・')} の勝ち ${s[w]} - ${s[1 - w]}`; },
  };
  const yawFace = (team) => (team === 0 ? PI / 2 : -PI / 2);
  function tennisTick(g, dt, t) {
    const R = g.rally, B = g.ball, m = B.mesh, ps = g.players.filter((a) => a.arrived);
    for (const a of ps) { a.look = m.visible ? Math.atan2(m.position.x - a.x, m.position.z - a.z) : null; }
    if (ps.length < 4) return;
    // 打つ所（ラケットの面）：右の横 1.1・前 0.35・高さ 1.0
    const hitPt = (a, yaw) => { const y = yaw ?? a.yaw; return { x: a.x - Math.cos(y) * 1.1 + Math.sin(y) * 0.35, z: a.z + Math.sin(y) * 1.1 + Math.cos(y) * 0.35, y: 1.0 }; };
    const bodyFor = (hp, yaw) => ({ x: hp.x + Math.cos(yaw) * 1.1 - Math.sin(yaw) * 0.35, z: hp.z - Math.sin(yaw) * 1.1 - Math.cos(yaw) * 0.35 });
    const goBase = (a) => { const s = SPORT.tennis.base(a); if (Math.hypot(s.x - a.x, s.z - a.z) > 0.3) goPath(a, [s], 3.0, (b) => { b.face = yawFace(b.team); }); else { a.path = []; a.face = yawFace(a.team); } };
    const ux = (x) => (x - court.x), vz = (z) => (z - court.z);
    if (R.st === 'idle' && t > R.until) {
      // サーブ：サーブの人が手からボールを落として、はねたのを打つ
      const sv = ps.filter((a) => a.team === R.server)[R.srvIdx % 2];
      for (const a of ps) if (a !== sv) goBase(a);
      R.st = 'drop'; R.hitter = sv; R.t0 = t + 1.2; R.rallyLeft = 3 + Math.floor(g.rnd() * 6);
      sv.path = []; sv.face = yawFace(sv.team);
    }
    if (R.st === 'drop') {
      const sv = R.hitter, hp = hitPt(sv, yawFace(sv.team)), k = (t - R.t0) / 0.7;
      if (k < 0) { m.visible = false; return; }
      m.visible = true; m.scale.setScalar(1);
      const y = k < 0.5 ? 1.45 - (1.45 - 0.07) * (k / 0.5) ** 2 : 0.07 + (1.0 - 0.07) * Math.sin((k - 0.5) / 0.5 * PI / 2);
      m.position.set(hp.x, y, hp.z);
      if (k > 0.45 && sv.swingT < R.t0) sv.swingT = t + (1 - k) * 0.7 - 0.22;
      if (k >= 1) shot(g, t, sv, hp);
    }
    if (R.st === 'fly') {
      const S = R.s, k = (t - S.t0) / S.dur;
      if (k < S.k1) { const q = k / S.k1, by = S.b.y ?? 0.07; m.position.set(S.h.x + (S.b.x - S.h.x) * q, S.h.y + (by - S.h.y) * q + S.arc * 4 * q * (1 - q), S.h.z + (S.b.z - S.h.z) * q); }
      else if (!S.net) { const q = Math.min(1, (k - S.k1) / (1 - S.k1)); m.position.set(S.b.x + (S.e.x - S.b.x) * q, 0.07 + (S.e.y - 0.07) * q + S.arc2 * 4 * q * (1 - q), S.b.z + (S.e.z - S.b.z) * q); }
      else { const q = Math.min(1, (k - S.k1) / (1 - S.k1)); m.position.set(S.b.x + Math.sign(ux(S.b.x)) * 0.12 * q, S.b.y + (0.07 - S.b.y) * q * q, S.b.z); }
      const rc = S.recv;
      if (rc && !S.miss && rc.swingT < S.t0 && t > S.t0 + S.dur - 0.24) rc.swingT = t;
      if (k >= 1) {
        if (S.miss || S.net || !rc) { R.st = 'dead'; R.until = t + 1.6; cheerTennis(g, t); }
        else shot(g, t, rc, S.e);
      }
    }
    if (R.st === 'dead') {
      if (t > R.until - 0.3) m.scale.setScalar(Math.max(0.01, (R.until - t) / 0.3));
      if (t > R.until) { m.visible = false; R.st = 'idle'; R.until = t + 0.8; R.srvIdx++; if (R.srvIdx % 4 === 0) R.server = 1 - R.server; }
    }
    function shot(g, t, hitter, hp) {
      const rt = 1 - hitter.team, recvs = ps.filter((a) => a.team === rt), sgn = rt === 0 ? -1 : 1, yawR = yawFace(rt);
      R.rallyLeft--;
      const last = R.rallyLeft <= 0;
      const S = { t0: t, h: { x: hp.x, y: hp.y ?? 1.0, z: hp.z }, arc: 0.95 };
      if (last && g.rnd() < 0.5) { // ネットにかける
        const bx = court.x - sgn * 0.0, bz = clamp(hp.z + (g.rnd() - 0.5) * 1.2, court.z - 1.4, court.z + 1.4);
        const ny = 0.4; S.b = { x: court.x + Math.sign(hp.x - court.x) * 0.06, y: ny, z: bz }; S.net = true;
        S.arc = 0.25; S.k1 = 0.8; S.dur = Math.hypot(S.b.x - S.h.x, S.b.z - S.h.z) / 4.6 / 0.8;
        // ネットの面で止まって下へ落ちる（はね返らない）
        S.b.y = ny; S.recv = null; S.h2 = true;
        R.s = S; R.st = 'fly'; R.hitter = hitter; return;
      }
      // 受ける人と、その人が立つ所
      const rc = recvs[g.rnd() < 0.5 ? 0 : 1];
      let body = { x: rc.x, z: rc.z };
      if (!last && g.rnd() < 0.5) { const du = (g.rnd() - 0.5) * 0.8, dv = (g.rnd() < 0.5 ? -1 : 1) * (0.45 + g.rnd() * 0.35); body = { x: rc.x + du, z: rc.z + dv }; }
      body.x = court.x + sgn * clamp(Math.abs(ux(body.x)), 2.6, 3.55);
      const lo = rc.side < 0 ? -1.65 : 0.55, hi = rc.side < 0 ? -0.55 : 1.65; body.z = court.z + clamp(vz(body.z), lo, hi);
      let e = { ...hitPt({ x: body.x, z: body.z, yaw: yawR }, yawR), y: 1.0 };
      const hx = e.x - S.h.x, hz = e.z - S.h.z, hl = Math.hypot(hx, hz);
      let b = { x: e.x - hx / hl * 0.9, z: e.z - hz / hl * 0.9 };
      if (Math.abs(ux(b.x)) < 1.0 || Math.abs(vz(b.z)) > CSW - 0.05) { // はねる所はシングルスの中に
        b.z = court.z + clamp(vz(b.z), -CSW + 0.1, CSW - 0.1); b.x = court.x + sgn * clamp(Math.abs(ux(b.x)), 1.0, CHL - 0.2);
      }
      if (last) { // 取れない球：受ける人は動かず、ボールは 2 人の間を抜けて止まる
        b = { x: court.x + sgn * (1.6 + g.rnd() * 0.8), z: court.z + clamp(vz(S.h.z) * 0.2 + (g.rnd() - 0.5) * 0.3, -0.25, 0.25) };
        const dx = b.x - S.h.x, dz = b.z - S.h.z, dl = Math.hypot(dx, dz);
        e = { x: b.x + dx / dl * 1.3, z: b.z + dz / dl * 1.3, y: 0.07 };
        if (!laneClear(b.x, b.z, e.x, e.z, [], 0.42)) { e = { x: b.x + dx / dl * 0.35, z: b.z + dz / dl * 0.35, y: 0.07 }; }
        S.miss = true; S.arc2 = 0.18;
      } else { S.arc2 = 0.42; rc.path = []; goPath(rc, [body], 4.2, (a) => { a.face = yawR; }); if (Math.hypot(body.x - rc.x, body.z - rc.z) < 0.2) { rc.path = []; rc.face = yawR; } }
      S.b = b; S.e = e; S.recv = last ? null : rc;
      const d1 = Math.hypot(b.x - S.h.x, b.z - S.h.z), d2 = Math.hypot(e.x - b.x, e.z - b.z);
      S.dur = d1 / 4.6 + d2 / 3.8; S.k1 = (d1 / 4.6) / S.dur;
      for (const a of recvs) if (a !== rc || last) goBase(a);
      R.s = S; R.st = 'fly'; R.hitter = hitter;
    }
  }
  function cheerTennis(g, t) { for (const a of g.fans) if (a.on && Math.random() < 0.6) a.cheerT = t + Math.random() * 0.5; }

  // ===== かけっこ（半周・4 レーン・2 組が交代で走る） =====
  const SPR_D = 2 * LSw + PI * laneR(0);
  const sprStart = () => FINISH_S - SPR_D; // どのレーンも同じ道のり（外のレーンほど前から出る）
  SPORT.sprint = {
    setup(g) {
      g.players.forEach((a, i) => { a.group = i < 4 ? 0 : 1; a.lane = i % 4; a.vmax = 4.3 + g.rnd() * 0.7; setArmor(a.ch, { body: 'wool#' + (a.group ? 'f4f1e8' : 'ffd36a') }); });
      const fast = g.players.slice().sort((p, q) => q.vmax - p.vmax); if (fast[0].vmax - fast[1].vmax < 0.08) fast[0].vmax = fast[1].vmax + 0.08;
      g.winner = fast[0]; g.heat = 0; g.hs = { st: 'out', group: 0 };
    },
    rest(a) { // 待つ所：芝の東のほうに 2 列（1 組目は南の列・2 組目は北の列）。草の上に座って待つ
      return { x: CX + 2.5 + (3 - a.lane) * 1.6, z: CZ + (a.group ? -3.0 : 3.0) };
    },
    spot(g, a) { return this.rest(a); },
    tick(g, dt, t) { sprintTick(g, dt, t); },
    status(g) { return g.flash && g.t < g.flash.until ? g.flash.text : `かけっこの試合中（${Math.max(1, g.heat)} 組目）`; },
    result(g) { return `かけっこ 1 位：${g.winner.name}`; },
  };
  function sprintTick(g, dt, t) {
    const S = g.hs, grp = g.players.filter((a) => a.group === S.group && a.arrived);
    if (grp.length < 4) return;
    if (S.st === 'out') {
      if (!S.sent) { S.sent = true; g.heat++; for (const a of grp) { a.pose = 'idle'; const p = lanePos(a.lane, sprStart()); goPath(a, [p], 2.4, (b) => { b.face = p.yaw; b.ready = true; }); } S.until = g.t + 30; }
      if (grp.every((a) => a.ready && Math.abs(angDiff(a.yaw, a.face)) < 0.05) || g.t > S.until) { if (g.endPlay) return; S.st = 'set'; S.go = t + 1.6; for (const a of grp) { a.pose = 'set'; a.path = []; } }
    }
    if (S.st === 'set' && t > S.go) { S.st = 'run'; S.order = []; for (const a of grp) { a.pose = 'idle'; a.rail = true; a.s = 0; a.v = 0; a.running = true; a.fin = false; } }
    if (S.st === 'run') {
      for (const a of grp) {
        if (!a.fin) a.v = Math.min(a.vmax, a.v + 7 * dt); else a.v = Math.max(0, a.v - 6 * dt);
        a.s += a.v * dt; const p = lanePos(a.lane, sprStart() + a.s); a.x = p.x; a.z = p.z; a.yaw = p.yaw; a.moved = a.v * dt;
        if (!a.fin && a.s >= SPR_D) { a.fin = true; S.order.push(a); }
      }
      if (grp.every((a) => a.fin && a.v === 0)) {
        S.st = 'back'; S.until = g.t + 30; const w = S.order[0];
        g.flash = { text: `${g.heat} 組目：${w.name} が 1 位`, until: g.t + 6 }; cheerFans(g, t);
        // 走り終えた人は、自分のレーンをそのまま ゆっくり走って スタートの所まで回り、芝の内の待つ所へ（もう 1 組の前を横切らない）
        for (const a of grp) {
          a.rail = false; a.ready = false; const r = SPORT.sprint.rest(a), s0 = sprStart() + a.s, s1 = sprStart() + lapLen(a.lane), pts = [];
          for (let s = s0 + 3; s < s1 - 0.5; s += 3) pts.push(lanePos(a.lane, s));
          pts.push(lanePos(a.lane, s1), r);
          goPath(a, pts, 3.0, (b) => { b.face = b.group ? PI : 0; b.home2 = true; b.pose = 'groundsit'; });
        }
      }
    }
    if (S.st === 'back' && (grp.every((a) => a.home2) || g.t > S.until + 20)) { for (const a of grp) a.home2 = false; g.hs = { st: 'out', group: 1 - S.group }; }
  }

  // ===== リレー（4 チーム×4 人・1 周。1 人 4 分の 1 周。バトンをわたす） =====
  const REL_L = lapLen(0) / 4;
  const relStart = () => FINISH_S - lapLen(0);
  const relSpot = (a) => relStart() + a.leg * REL_L;
  SPORT.relay = {
    setup(g) {
      g.players.forEach((a, i) => { a.lane = Math.floor(i / 4); a.team = a.lane; a.leg = i % 4; a.vmax = 4.2 + g.rnd() * 0.6; setArmor(a.ch, { body: 'leather#' + TEAM[a.team].hex }); });
      const tt = [0, 1, 2, 3].map((k) => g.players.filter((a) => a.team === k).reduce((s, a) => s + REL_L / a.vmax, 0));
      const best = tt.indexOf(Math.min(...tt));
      for (let k = 0; k < 4; k++) if (k !== best && tt[k] - tt[best] < 0.5) g.players.filter((a) => a.team === k).forEach((a) => { a.vmax *= 0.97; });
      g.winner = best; g.race = 0; g.rs = { st: 'out' };
    },
    spot(g, a) { return lanePos(a.lane, relSpot(a)); },
    tick(g, dt, t) { relayTick(g, dt, t); },
    status(g) { return g.flash && g.t < g.flash.until ? g.flash.text : `リレーの試合中（${Math.max(1, g.race)} 本目）`; },
    result(g) { return `リレー 1 位：${TEAM[g.winner].name}チーム`; },
  };
  function relayTick(g, dt, t) {
    const S = g.rs, ps = g.players.filter((a) => a.arrived);
    if (ps.length < 16) return;
    if (S.st === 'out') {
      if (!S.sent) {
        S.sent = true; S.until = g.t + 40; g.race++;
        for (const a of ps) {
          if (a.baton) { a.baton.parent && a.baton.parent.remove(a.baton); a.baton = null; }
          if (a.leg === 0) { a.baton = baton(parseInt(TEAM[a.team].hex, 16)); a.ch.userData.parts.hand.add(a.baton); }
          if (a.s == null) { const p = lanePos(a.lane, relSpot(a)); goPath(a, [p], 2.4, (b) => { b.face = p.yaw; b.ready = true; }); }
          else { a.back = true; a.rail = true; a.yawGoal = lanePos(a.lane, a.pos).yaw + PI; a.ready = false; }
        }
      }
      // 走ったあとの人：向きを変えて、自分のレーンを歩いてもどる
      for (const a of ps) if (a.back) {
        const dyaw = angDiff(a.yaw, a.yawGoal);
        if (Math.abs(dyaw) > 0.02) { a.yaw += Math.sign(dyaw) * Math.min(Math.abs(dyaw), TURN * dt); a.moved = 0; continue; }
        const target = relSpot(a), lap = lapLen(a.lane);
        let rem = ((a.pos - target) % lap + lap) % lap; if (rem > lap / 2) rem = 0;
        const st = Math.min(rem, 2.4 * dt); a.pos -= st; a.moved = st; a.running = false;
        const p = lanePos(a.lane, a.pos); a.x = p.x; a.z = p.z; a.yaw = p.yaw + PI; a.yawGoal = a.yaw;
        if (rem - st < 0.01) { a.back = false; a.rail = false; a.face = p.yaw; a.ready = true; }
      }
      if (ps.every((a) => a.ready && Math.abs(angDiff(a.yaw, a.face)) < 0.05) || g.t > S.until) {
        if (g.endPlay) return;
        S.st = 'set'; S.go = t + 1.6; S.order = [];
        for (const a of ps) { a.path = []; a.back = false; a.rail = true; a.pos = relSpot(a); const p = lanePos(a.lane, a.pos); a.x = a.x; a.z = a.z; a.yaw = p.yaw; a.v = 0; a.fin = false; a.go = a.leg === 0; a.done = false; a.pose = a.leg === 0 ? 'set' : 'reachback'; }
      }
    }
    if (S.st === 'set' && t > S.go) { S.st = 'run'; for (const a of ps) if (a.leg === 0) a.pose = 'idle'; }
    if (S.st === 'run') {
      for (let team = 0; team < 4; team++) {
        const tm = ps.filter((a) => a.team === team).sort((p, q) => p.leg - q.leg);
        for (const a of tm) {
          const nx = tm[a.leg + 1];
          if (!a.go) { a.moved = 0; continue; }
          if (!a.fin) a.v = Math.min(a.vmax, a.v + 6 * dt); else a.v = Math.max(0, a.v - 7 * dt);
          // バトンをもらう前は、うしろの人より少しおそく（追いつかれて受け取れるように）
          const pv = tm[a.leg - 1];
          if (pv && pv.baton && !a.baton && a.v > 2.2) a.v = Math.min(a.v, Math.max(2.2, pv.v * 0.88));
          let ns = a.pos + a.v * dt;
          // 前の人（つぎの走者）に追いつかない
          if (nx && nx.go && ns > nx.pos - 1.05) { ns = Math.max(a.pos, nx.pos - 1.05); a.v = Math.min(a.v, nx.v); }
          a.moved = ns - a.pos; a.pos = ns; a.running = a.v > 0.5;
          const p = lanePos(a.lane, a.pos); a.x = p.x; a.z = p.z; a.yaw = p.yaw;
          const run = a.pos - relSpot(a);
          if (nx && !nx.go && relSpot(nx) - a.pos < 3.1) { nx.go = true; nx.pose = 'idle'; }
          a.reach = !!(a.baton && nx && relSpot(nx) - a.pos < 2.4);
          if (nx && a.baton && nx.go && (nx.pos - a.pos < 1.4 || a.pos - relSpot(a) > REL_L + 3)) { // バトンをわたす
            a.ch.userData.parts.hand.remove(a.baton); nx.baton = a.baton; nx.ch.userData.parts.hand.add(nx.baton); a.baton = null; a.reach = false; a.fin = true;
          }
          if (!nx && !a.fin && run >= REL_L) { a.fin = true; S.order.push(team); if (S.order.length === 1) { g.flash = { text: `${g.race} 本目：${TEAM[team].name}チームが 1 位`, until: g.t + 6 }; cheerFans(g, t); } }
          if (a.fin && a.v === 0) a.done = true;
        }
      }
      if (ps.every((a) => a.done || (!a.go))) { if (ps.filter((a) => a.leg === 3).every((a) => a.done)) { S.st = 'wait'; S.until = g.t + 2.0; for (const a of ps) { a.running = false; a.cheerT = S.order[0] === a.team ? t : -9; } } }
    }
    if (S.st === 'wait' && g.t > S.until) { g.rs = { st: 'out' }; for (const a of ps) { a.s = 1; } }
  }

  // ---------- 入場（選手は自分の位置へ） ----------
  function sendPlayers(g, instant) {
    for (const a of g.players) {
      const sp = SPORT[g.sport].spot(g, a);
      const yaw0 = g.sport === 'tennis' ? yawFace(a.team) : g.sport === 'relay' || g.sport === 'sprint' ? (sp.yaw ?? 0) : (a.team === 0 ? PI / 2 : -PI / 2);
      const done = (b) => { b.arrived = true; b.face = g.sport === 'sprint' ? (b.group ? PI : 0) : yaw0; if (g.sport === 'sprint') b.pose = 'groundsit'; if (g.sport === 'relay') { b.ready = true; } };
      if (instant || !a.home) { show(a, sp.x, sp.z, yaw0); done(a); if (!instant && !a.home) { /* おきゃく：はじめから中にいる */ } continue; }
      show(a, a.home.x, a.home.z);
      if (g.sport === 'tennis') routeTo(a, a.entPts[0], [...a.entPts.slice(1), sp], 2.4, done);
      else routeTo(a, gateOut, [gateMid, gateIn, sp], 2.4, done);
    }
  }

  // ---------- 毎コマ ----------
  let lastT = performance.now() / 1000;
  const prevBR = scene.onBeforeRender;
  scene.onBeforeRender = function (...args) { if (prevBR) prevBR.apply(this, args); try { const cv = args[0] && args[0].domElement; if (cv && cv.parentElement) bar.host(cv.parentElement); tick(); } catch (e) { console.warn('stadiumgames', e); } };
  function tick() {
    const t = performance.now() / 1000, dt = Math.min(0.05, Math.max(0, t - lastT)); lastT = t;
    bar.tick();
    const ms = nowMs(), m = curMatch(ms);
    if (m && (!G || G.m.start !== m.start || G.m.sport !== m.sport)) {
      if (G) cleanup(G);
      G = newGame(m); G.t = t;
    }
    if (G) tickGame(G, ms, t, dt);
    else bar.set('');
    // 道さがし（1 コマに 2 人まで）
    let budget = 2;
    for (const a of actors) if (a.pending && budget-- > 0) doRoute(a);
    for (const a of actors) if (a.on && !a.seat && !a.rail && !a.pending) drive(a, dt);
    for (const a of actors) {
      if (!a.on) continue;
      a.ch.position.set(a.x, a.seat ? a.seat.y : floorY(a.x, a.z), a.z); a.ch.rotation.y = a.yaw;
      poseActor(a, t);
      if (a.rail && !a.running) a.moved = 0;
    }
  }
  function tickGame(g, ms, t, dt) {
    const m = g.m, e = (ms - m.start) / 1000;
    g.t = t; g.e = e; g.pe = e - m.enter;
    const phase = e < 0 ? 'pre' : e < m.enter ? 'enter' : e < m.enter + m.play ? 'play' : e < m.enter + m.play + m.result ? 'result' : 'done';
    if (g.state === 'new') {
      if (phase === 'pre') { bar.set(`まもなく ${SPORT_NAME[g.sport]}の試合`); return; }
      const instant = phase !== 'enter';
      sendPlayers(g, instant); seatFans(g, instant);
      if (instant && g.goals) for (const q of g.goals) if (q.t < g.pe) q.done = true;
      g.state = 'live';
      if (phase === 'done') { goHome(g); g.state = 'leaving'; }
    }
    if (g.state === 'live') {
      for (const a of g.fans) if (!a.on && a.sitAt != null && t > a.sitAt) { a.sitAt = null; sit(a); }
      // 観客は ボールの方を見る
      const bp = g.ball && g.ball.mesh.visible ? g.ball.mesh.position : null;
      if (bp) for (const a of g.fans.concat(g.visitors)) if (a.seat) a.look = Math.atan2(bp.x - a.x, bp.z - a.z);
      if (phase === 'enter') { bar.set(`まもなく ${SPORT_NAME[g.sport]}の試合`); kickoffHold(g); }
      else if (phase === 'play') { bar.set(SPORT[g.sport].status(g)); SPORT[g.sport].tick(g, dt, t); }
      else if (phase === 'result') {
        if (!g.resultShown) { g.resultShown = true; g.endPlay = true; finishPlay(g, t); }
        bar.set(SPORT[g.sport].result(g));
        if (g.sport === 'sprint' || g.sport === 'relay') SPORT[g.sport].tick(g, dt, t); // 走っている途中の人は最後まで
        if (g.ball && g.sport !== 'tennis') moveBallIdle(g);
      } else if (phase === 'done') { goHome(g); g.state = 'leaving'; g.leaveT = t; }
    }
    if (g.state === 'leaving') {
      bar.set('');
      tickLeaving(g);
      if (t - g.leaveT > 150 || actors.every((a) => !a.on && !a.pending && a.leaveAt == null)) { cleanup(g); g.state = 'gone'; }
    }
    if (g.state === 'gone') bar.set('');
  }
  // 入場の間：ボールはまん中（サッカー）・最初の人の手（ラグビー）
  function kickoffHold(g) {
    if (!g.ball || g.sport === 'tennis') return;
    const B = g.ball;
    if (g.sport === 'soccer') { B.mesh.position.set(CX, 0.16 + floorY(CX, CZ), CZ); B.x = CX; B.z = CZ; }
    else { const k = g.players.find((a) => a.team === 0 && a.role === 0); if (k && k.arrived) { B.owner = k; B.mode = 'hand'; k.carry = true; k.r = 0.55; k.passAt = g.t + 2.5; moveBall(g, 0, g.t, true, [], () => {}); } else { B.mesh.position.set(CX, 0.13 + floorY(CX, CZ), CZ); } }
  }
  function moveBallIdle(g) { const B = g.ball; if (B.owner && (B.mode === 'carry' || B.mode === 'hand')) moveBall(g, 0, g.t, g.sport === 'rugby', [], () => {}); }
  // 試合の終わり：走っていない人は その場で止まり、勝った組は喜ぶ
  function finishPlay(g, t) {
    if (g.sport === 'soccer' || g.sport === 'rugby') {
      for (const q of g.goals) q.done = true;
      const a = scoreOf(g, 0), b = scoreOf(g, 1), w = a === b ? -1 : a > b ? 0 : 1;
      g.pause = null; g.tackle = null; g.shot = false;
      const B = g.ball; if (B.mode === 'shot' || B.mode === 'air' || B.mode === 'free') { B.mode = 'rest'; B.vx = B.vz = 0; B.y = B.r + floorY(B.x, B.z); B.mesh.position.set(B.x, B.y, B.z); }
      for (const p of g.players) { p.path = []; p.pose = 'idle'; p.ghost = false; if (p.team === w) p.cheerT = t + Math.random() * 0.6; p.face = Math.atan2(CX - p.x, CZ - p.z); }
    }
    if (g.sport === 'tennis') { for (const p of g.players) { p.path = []; if (p.team === (g.games.filter((x) => x === 0).length > g.games.filter((x) => x === 1).length ? 0 : 1)) p.cheerT = t; } g.ball.mesh.visible = false; g.rally.st = 'over'; }
    if (g.sport === 'relay') for (const p of g.players) if (p.team === g.winner) p.cheerT = t + 2;
    if (g.sport === 'sprint') g.winner.cheerT = t + 2;
    cheerFans(g, t);
  }
  function cleanup(g) {
    for (const a of [...g.players, ...g.fans, ...g.visitors]) { scene.remove(a.ch); const i = actors.indexOf(a); if (i >= 0) actors.splice(i, 1); }
    if (g.ball && g.ball.mesh) scene.remove(g.ball.mesh);
    bar.set('');
  }

  const api = {
    get game() { return G; }, actors, seats, matchAt, nextMatch, SPORT_NAME, bar,
    get text() { return bar.text; },
    court, center: { x: CX, z: CZ },
    // 確かめ用：重なり・めり込みを数える
    check() {
      const on = actors.filter((a) => a.on && !a.seat), bad = [];
      for (let i = 0; i < on.length; i++) for (let j = i + 1; j < on.length; j++) { const dd = Math.hypot(on[i].x - on[j].x, on[i].z - on[j].z); if (dd < 0.9) bad.push(['near', on[i].name, on[j].name, +dd.toFixed(2)]); }
      if (G && G.ball && G.ball.mesh.visible) { const p = G.ball.mesh.position; for (const a of on) { const dd = Math.hypot(p.x - a.x, p.z - a.z); if (dd < 0.36 && p.y < 1.9 && G.ball.owner !== a) bad.push(['ball', a.name, +dd.toFixed(2), G.ball.mode, G.ball.owner && G.ball.owner.name, a.pose || '', a.ghost ? 'g' : '']); } }
      for (const a of on) if (!a.ghost && !okAt(a.x, a.z) && ovalD(a.x, a.z) < RTw + 3 && Math.abs(a.x - CX) > 1.0) bad.push(['wall', a.name, +a.x.toFixed(1), +a.z.toFixed(1)]);
      return bad;
    },
  };
  if (typeof window !== 'undefined') window.STADIUM = api;
  return api;
}

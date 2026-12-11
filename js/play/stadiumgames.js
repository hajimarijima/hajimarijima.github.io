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
export const SPORTS = ['soccer', 'sprint', 'tennis', 'relay', 'rugby', 'baseball'];
export const SPORT_NAME = { soccer: 'サッカー', sprint: 'かけっこ', tennis: 'テニス', relay: 'リレー', rugby: 'ラグビー', baseball: '野球' };
export const DUR = { enter: 180, result: 120, play: { soccer: 600, rugby: 600, tennis: 540, sprint: 480, relay: 480, baseball: 720 } };
const TEST_PLAY = { soccer: 75, rugby: 75, tennis: 60, sprint: 110, relay: 110, baseball: 150 };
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
// サッカーボール：本物と同じ 12 の黒い五角形（正二十面体の頂点に五角形・まわりは白い六角形）。球の向きから色を決めるので、どこから見ても形がくずれない
export const SOCCER_R = 0.25; // 選手のひざくらい（直径 0.5）
function soccerBall() {
  const ph = (1 + Math.sqrt(5)) / 2, ico = [];
  for (const [a, b] of [[1, ph], [-1, ph], [1, -ph], [-1, -ph]]) { ico.push([0, a, b], [a, b, 0], [b, 0, a]); }
  const C = ico.map(([x, y, z]) => { const l = Math.hypot(x, y, z); return [x / l, y / l, z / l]; });
  // 五角形の角は となりの五角形の方を向く（角までの角度 0.37）
  const NB = C.map((c) => C.map((q, j) => [c[0] * q[0] + c[1] * q[1] + c[2] * q[2], j]).sort((p, q) => q[0] - p[0])[1][1]);
  const tex = canvasTex(512, 256, (g, w, h) => {
    const img = g.createImageData(w, h);
    for (let py = 0; py < h; py++) for (let px = 0; px < w; px++) {
      const th = (py + 0.5) / h * PI, phi = (px + 0.5) / w * 2 * PI;
      const p = [-Math.cos(phi) * Math.sin(th), Math.cos(th), Math.sin(phi) * Math.sin(th)];
      let bi = 0, bd = -2; for (let i = 0; i < 12; i++) { const dd = p[0] * C[i][0] + p[1] * C[i][1] + p[2] * C[i][2]; if (dd > bd) { bd = dd; bi = i; } }
      const c = C[bi], n = C[NB[bi]], ang = Math.acos(Math.min(1, bd));
      // 接平面での向き（となりの方を 0）
      const e1 = [n[0] - c[0] * (n[0] * c[0] + n[1] * c[1] + n[2] * c[2]), n[1] - c[1] * (n[0] * c[0] + n[1] * c[1] + n[2] * c[2]), n[2] - c[2] * (n[0] * c[0] + n[1] * c[1] + n[2] * c[2])];
      const l1 = Math.hypot(...e1); e1[0] /= l1; e1[1] /= l1; e1[2] /= l1;
      const e2 = [c[1] * e1[2] - c[2] * e1[1], c[2] * e1[0] - c[0] * e1[2], c[0] * e1[1] - c[1] * e1[0]];
      const az = Math.atan2(p[0] * e2[0] + p[1] * e2[1] + p[2] * e2[2], p[0] * e1[0] + p[1] * e1[1] + p[2] * e1[2]);
      const seg = 2 * PI / 5, m = ((az % seg) + seg) % seg - seg / 2, R = 0.37 * Math.cos(PI / 5) / Math.cos(m);
      const o = (py * w + px) * 4; let col;
      if (ang < R) col = [28, 30, 36];
      else if (ang < R + 0.035) col = [120, 122, 126]; // 縫い目
      else { // 六角形のさかい（となり合う 2 つの五角形のまん中）にも うすい縫い目
        let d2 = -2; for (let i = 0; i < 12; i++) if (i !== bi) d2 = Math.max(d2, p[0] * C[i][0] + p[1] * C[i][1] + p[2] * C[i][2]);
        col = Math.acos(Math.min(1, d2)) - ang < 0.03 ? [170, 172, 174] : [247, 247, 243];
      }
      img.data[o] = col[0]; img.data[o + 1] = col[1]; img.data[o + 2] = col[2]; img.data[o + 3] = 255;
    }
    g.putImageData(img, 0, 0);
  });
  const m = new THREE.Mesh(new THREE.SphereGeometry(SOCCER_R, 40, 28), new THREE.MeshLambertMaterial({ map: tex })); m.castShadow = true; return m;
}
function baseball() {
  const tex = canvasTex(128, 64, (g, w, h) => { g.fillStyle = '#f8f6ef'; g.fillRect(0, 0, w, h); g.strokeStyle = '#d23a32'; g.lineWidth = 3; for (const s of [0, 1]) { g.beginPath(); for (let x = 0; x <= w; x += 2) g.lineTo(x, h / 2 + (s ? 1 : -1) * 8 + Math.sin(x / w * PI * 4 + s * PI) * 12); g.stroke(); } });
  const m = new THREE.Mesh(new THREE.SphereGeometry(0.095, 16, 12), new THREE.MeshLambertMaterial({ map: tex })); m.castShadow = true; return m;
}
function bat() {
  const g = new THREE.Group();
  const wood = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.055, 0.62, 12), new THREE.MeshLambertMaterial({ color: 0xc99a5c })); wood.position.y = -0.47; g.add(wood);
  const cap = new THREE.Mesh(new THREE.SphereGeometry(0.055, 12, 8, 0, PI * 2, PI / 2, PI / 2), new THREE.MeshLambertMaterial({ color: 0xc99a5c })); cap.position.y = -0.78; g.add(cap);
  const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.2, 10), mat(0x2a2a2e)); grip.position.y = -0.08; g.add(grip);
  const knob = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.042, 0.03, 10), mat(0x2a2a2e)); knob.position.y = 0.03; g.add(knob);
  g.traverse((o) => { if (o.isMesh) o.castShadow = true; });
  return g;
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

// o.scene は場面か組（トップの島：js/stadiumtop.js が、村の座標の組＝位置 C・大きさ VS を渡す）。組の時は、世界の座標を組の中の座標に直して使う。
//   トップ用のほか：manual（毎コマ api.tick を呼ぶ側で）・bar（札）・startAt(v)（村人が出てくる所）・onAway(a)／onBack(a)（村人の本人を隠す・もどす）・
//   onResult(r)（結果）・limits（観客の人数）・skip(v)（出さない人）
export function startStadiumGames(o) {
  const { scene, K, STAD, stadium, houses, findPath, nearestWalkable, walkable, floorAt } = o;
  const LIM = o.limits || {};
  const _gs = new THREE.Vector3();
  const toLoc = (v) => (scene.isScene ? v : scene.worldToLocal(v));
  const locScale = () => (scene.isScene ? 1 : scene.getWorldScale(_gs).y);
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
    if (!BBF.on && od > KERB0 - 0.75 && od < KERB1 + 0.75) { const out = Math.max(0, KERB0 - 0.3 - od, od - KERB1 - 0.3); y += KERBH * clamp(1 - out / 0.45, 0, 1); }
    if (BBF.on) y += BBF.bump(x, z);
    return y;
  }
  // 野球場（village.js の makeBallpark が芝の西寄りに作る。ホームから東へ u・南へ v。世界の単位）
  const BD = d.bb, BH = BD.h, HX = CX + BD.hx, HZ = CZ;
  const rFb = (th) => BD.RC - (BD.RC - BD.RP) * (th / (PI / 4)) ** 2;
  const BBF = {
    on: false, y0: 0, DT: BD.DT,
    inDirt(u, v) {
      if (Math.hypot(u, v) <= BD.RHC) return true;
      if (u <= BH ? Math.abs(u - BH) + Math.abs(v) <= BD.R : Math.hypot(u - BH, v) <= BD.R) return true;
      const th = Math.atan2(v, u), r = Math.hypot(u, v);
      return Math.abs(th) <= PI / 4 && r >= rFb(th) - BD.WT && r <= rFb(th);
    },
    bump(x, z) {
      const u = x - HX, v = z - HZ; if (u < -3 || u > BD.RC + 1 || Math.abs(v) > 14) return 0;
      { const q = dgLoc(x, z); if (Math.abs(q.a) <= DGc.HA && q.b >= -DGc.BD && q.b <= DGc.BD) return this.DT + 0.003; } // ダッグアウトの床（斜め）
      let y = this.inDirt(u, v) ? this.DT : 0;
      const dm = Math.hypot(u - BH, v); if (dm < 0.95) y += BD.moundH * clamp((0.95 - dm) / 0.45, 0, 1);
      return y;
    },
  };
  const BW = (u, v) => ({ x: HX + u, z: HZ + v });
  // ダッグアウト（斜め）：a＝ベンチにそって、b＝奥（前がグラウンド）。dgP は世界の点、dgLoc はその逆、inDug は中にいるか
  const DGc = BD.dug, DGcs = Math.cos(DGc.phi), DGsn = Math.sin(DGc.phi);
  const dgP = (sd, a, b) => BW(DGc.cu + a * DGcs - b * DGsn, sd * (DGc.cv + a * DGsn + b * DGcs));
  const dgLoc = (x, z) => { const u = x - HX, v = z - HZ, sd = v >= 0 ? 1 : -1, du = u - DGc.cu, dv = sd * v - DGc.cv; return { sd, a: du * DGcs + dv * DGsn, b: -du * DGsn + dv * DGcs }; };
  const inDug = (x, z) => { const q = dgLoc(x, z); return Math.abs(q.a) < DGc.HA + 0.3 && q.b > -DGc.BD - 0.2 && q.b < DGc.BD + 0.1; };
  // 野球の間の当たり：バックネット・外野の柵・ポール・ダッグアウトの壁・得点板（village の当たりと同じ箱。人の体の分だけ少し広げる）
  const bbSolids = stadium.bbSolids || [];
  const bbBlocked = (x, z) => { for (const s of bbSolids) if (x > s.x0 - 0.3 && x < s.x1 + 0.3 && z > s.z0 - 0.3 && z < s.z1 + 0.3) return true; return false; };
  const inGoal = (x, z) => { const ax = Math.abs(x - CX), az = Math.abs(z - CZ); return ax > 10.69 && ax < 13.3 && az < 2.92; };
  const okAt = (x, z) => (ovalD(x, z) < RTw - 0.45 ? (BBF.on ? !bbBlocked(x, z) : !((stadium.field === 'soccer' || stadium.field === 'rugby') && inGoal(x, z))) : walkable(x, z));
  const gateOut = W(0, -(d.RW1 + 2.4)), gateIn = W(0, -(d.RT - 1.0)), gateMid = W(0, -(d.RW0 + 0.3));
  // 野球の選手は西のゲート（ホームのうしろ）から出入りする。バックネットの横（u=-2.5・v=±2.6）を回る
  const gateOutW = W(-(d.LS + d.RW1 + 2.4), 0), gateMidW = W(-(d.LS + d.RW0 + 0.3), 0), gateInW = W(-(d.LS + d.RT - 1.0), 0);
  const bnPt = (sd, k = 1) => BW(-2.5, sd * (2.35 + 0.15 * (k % 3))); const dgW = (sd) => BW(-0.8, sd * 2.5); // dgW：ダッグアウトの西のはしの前（斜めの角とネットの間） // 人ごとに少しずらして、1 点に集まらない（バックネットの端より外）
  const westIn = (sd, k = 1) => [gateOutW, gateMidW, gateInW, BW(-3.9 + 0.3 * (k % 3), sd * (2.4 + 0.4 * (k % 3))), bnPt(sd, k), dgW(sd)];
  const gOff = (p, k) => ({ x: p.x - 1.0, z: p.z + ((k % 3) - 1) * 0.9 }); // ゲートの外（広い所）は 3 列に分ける。ゲートの中は 1 列
  const westOut = (sd, k = 1) => [dgW(sd), bnPt(sd, k), BW(-3.9 + 0.3 * (k % 3), sd * (2.4 + 0.4 * (k % 3))), gateInW, gateMidW, gateOutW, gOff(gateOutW, k)];
  // テニスコート（北東・外。西の 1 面でダブルス）：T は コートの組のまん中（動画の単位）
  const TX = d.TX, TZ = d.TZ, TCX = -8.5;
  const TW = (x, z) => W(TX + x, TZ + z);
  const court = TW(TCX, 0), CHL = 6.5 * K, CSW = 2.3 * K;

  // ---------- 観客席の席（village.js の ringEach と同じ並び）。1 段おき・3 席おき ----------
  const seats = [];
  {
    const { LS, RS0, RD, RH, NR, GH, GA, AISLE_X, AISLE_A, SEAT } = d;
    for (let i = 1; i < NR; i += 2) {
      const r = RS0 + (i + 1) * RD - SEAT.c, top = RH * (i + 1), step = SEAT.pitch;
      const n = Math.round(2 * LS / step);
      for (const sd of [1, -1]) for (let k = 0; k <= n; k += 2) { const x = -LS + 2 * LS * k / n; if (Math.abs(x) < GH + 0.8 || AISLE_X.some((a) => Math.abs(x - a) < 1.3)) continue; seats.push({ x, z: sd * r, nx: 0, nz: sd, top, tier: i }); }
      const m = Math.round(PI * r / step);
      for (const sd of [1, -1]) for (let k = 0; k <= m; k += 2) { const a = PI * k / m; if (Math.abs(a - PI / 2) < GA + 0.8 / r || AISLE_A.some((b) => Math.abs(a - b) < 1.3 / r)) continue; const nx = Math.sin(a) * sd, nz = Math.cos(a) * sd; seats.push({ x: sd * LS + r * nx, z: r * nz, nx, nz, top, tier: i }); }
    }
    // 近い段・まっすぐの所のまん中から
    seats.forEach((s) => { s.pref = s.tier * 4 + (s.nx === 0 ? Math.abs(s.x) * 0.5 : 12 + Math.abs(s.nz) * 4) + (s.nz < 0 ? 0 : 1.5); });
    seats.sort((a, b) => a.pref - b.pref);
  }
  // 腰は座面の前のふちから 0.23 うしろ（背中は背もたれの手前）。脚を前へ下ろして自分の段の床に足を着ける（前の段にかからない）
  const seatW = (s) => { const o = d.SEAT.d / 2 - 0.23, p = W(s.x - s.nx * o, s.z - s.nz * o); return { x: p.x, z: p.z, y: (s.top + d.SEAT.h) * K + 0.06, gy: s.top * K, yaw: Math.atan2(-s.nx, -s.nz) }; };

  // ---------- 人 ----------
  const actors = [];
  const hero = () => (typeof window !== 'undefined' && window.PLAY && window.PLAY.H && window.PLAY.H.ch.parent === scene ? window.PLAY.H.ch : null);
  function newActor(v, home) {
    const H = makeHero(v), ch = H.ch; ch.visible = false; scene.add(ch);
    const a = { v, ch, name: shortName(v), home, x: 0, z: 0, yaw: 0, path: [], spd: 2.4, face: null, pose: 'idle', moved: 0, ph: Math.random() * 6, r: 0.48, blockT: 0, seat: null, on: false, team: -1, rail: false, running: false, kickT: -9, swingT: -9, throwT: -9, cheerT: -9, carry: false, onArrive: null, pending: null, ghost: false };
    actors.push(a); return a;
  }
  // 村人（家のある人）が出ている間は、呼ぶ側（トップ）の本人を隠す（同じ人が 2 人にならない）。家に帰ったら もどす
  function away(a) { if (a.home && !a.away) { a.away = true; if (o.onAway) o.onAway(a); } }
  function back(a, at) { if (a.away) { a.away = false; if (o.onBack) o.onBack(a, at || { x: a.x, z: a.z }); } }
  function show(a, x, z, yaw) { a.x = x; a.z = z; if (yaw != null) a.yaw = yaw; a.on = true; a.ch.visible = true; away(a); }
  function hide(a) { a.on = false; a.ch.visible = false; a.path = []; a.seat = null; a.onArrive = null; }
  const atHome = (b) => { hide(b); back(b); };
  // 出てくる所：呼ぶ側が決めた所（トップ：本人のいる所）か、家の前
  //   呼ぶ側が決めた所から来た人は、帰りもそこへ歩いてもどる（本人がそこで また動き出す。ぱっと動かない）
  const startOf = (a) => {
    const s = o.startAt && o.startAt(a.v); a.back = s || null;
    let p = s || a.home;
    // ほかの人と同じ所（マンションの入口・並んで座っていた人など）なら、横へずらして出る（重ならない）
    const taken = (x, z) => actors.some((b) => b !== a && b.on && !b.seat && Math.hypot(b.x - x, b.z - z) < 1.0);
    if (p && taken(p.x, p.z)) for (let k = 0; k < 24; k++) { const ang = k * 2.4, r = 1.1 + 0.25 * Math.floor(k / 6), q = { x: p.x + Math.cos(ang) * r, z: p.z + Math.sin(ang) * r }; if (walkable(q.x, q.z) && !taken(q.x, q.z)) { p = q; break; } }
    return p;
  };
  const homeOfA = (a) => a.back || a.home;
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
    if (B && B.x != null && B.mesh.visible && !a.ghost && B.mode !== 'air' && B.mode !== 'shot' && B.y < 1.9) {
      if (B.owner !== a) { const dn = Math.hypot(nx - B.x, nz - B.z); if (dn < B.r + 0.33 && dn < Math.hypot(a.x - B.x, a.z - B.z)) return true; }
      else if (B.mode === 'carry') {
        const yw = Math.atan2(nx - a.x, nz - a.z), bx = nx + Math.sin(yw) * 0.82, bz = nz + Math.cos(yw) * 0.82;
        for (const b of actors) { if (b === a || !b.on || b.seat) continue; const dn = Math.hypot(bx - b.x, bz - b.z); if (dn < B.r + 0.33 && dn < Math.hypot(B.x - b.x, B.z - b.z)) return true; }
      }
    }
    if (o.blockedBy && !a.ghost && o.blockedBy(nx, nz, a.x, a.z)) return true; // 呼ぶ側の人（トップで歩いている村人）に近づきすぎない
    const h = hero(); if (h) { const dn = Math.hypot(nx - h.position.x, nz - h.position.z); if (dn < a.r + 0.48 && dn < Math.hypot(a.x - h.position.x, a.z - h.position.z)) return true; }
    if (!a.ghost && !okAt(nx, nz) && okAt(a.x, a.z)) return true;
    return false;
  }
  const TURN = 10;
  function drive(a, dt) {
    a.moved = 0;
    if (a.holdUntil && G && G.t < a.holdUntil) return; // 順番待ち（帰る時に出口へ一度に集まらない）
    if (!a.path.length) { if (a.face != null) { const df = angDiff(a.yaw, a.face); a.yaw += Math.sign(df) * Math.min(Math.abs(df), TURN * dt); } return; }
    const p = a.path[0], dx = p.x - a.x, dz = p.z - a.z, dd = Math.hypot(dx, dz);
    if (dd < (a.path.length > 1 ? 0.3 : a.loose ? 0.5 : 0.06)) { a.path.shift(); if (!a.path.length) { const fn = a.onArrive; a.onArrive = null; if (fn) fn(a); } return; }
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
      const sx = Math.sin(a.yaw) * step, sz = Math.cos(a.yaw) * step;
      if (!blockedAt(a, nx, nz)) { a.x = nx; a.z = nz; a.moved = step; a.blockT = 0; }
      // 角や柱に引っかかった時は、壁にそって すべる（x だけ・z だけ進む）
      else if (Math.abs(sx) > step * 0.3 && !blockedAt(a, a.x + sx, a.z)) { a.x += sx; a.moved = Math.abs(sx); }
      else if (Math.abs(sz) > step * 0.3 && !blockedAt(a, a.x, a.z + sz)) { a.z += sz; a.moved = Math.abs(sz); }
      else {
        a.blockT += dt;
        if (a.blockT > 1.3 && !a.ghost) { // 詰まったら少し右へ回って よける（だめなら左・それもだめなら一歩さがる）
          const free = (x, z) => okAt(x, z) && okAt((a.x + x) / 2, (a.z + z) / 2) && !actors.some((b) => b !== a && b.on && !b.seat && Math.hypot(b.x - x, b.z - z) < a.r + b.r);
          const side = (k) => { const ang = a.yaw + k, wx = a.x + Math.sin(ang) * 1.1, wz = a.z + Math.cos(ang) * 1.1; return free(wx, wz) ? { x: wx, z: wz } : null; };
          const w = side(a.ph > 3 ? -1.0 : 1.0) || side(a.ph > 3 ? 1.0 : -1.0) || side(PI);
          if (w && a.path.length < 14) a.path.unshift(w);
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
  // 座った人の脚の角度：腰の高さと脚の長さから、足の先が床（gy）に着くまで前から下ろす（水平から th だけ下）
  const _hp = new THREE.Vector3(), _hs = new THREE.Vector3();
  function legDrop(ch, P, gy) {
    ch.updateMatrixWorld(true); toLoc(P.rleg.getWorldPosition(_hp)); P.rleg.getWorldScale(_hs).divideScalar(locScale());
    const L = 12 * PX * _hs.y, h = _hp.y - gy - 2 * PX * _hs.z; // 脚の太さの半分だけ上で着く
    return L > 0 ? Math.asin(clamp(h / L, 0, 1)) : 0;
  }
  function poseActor(a, t) {
    const ch = a.ch, P = ch.userData.parts, C = ch.userData.chibi;
    if (a.seat) {
      animate(ch, 'sit', t + a.ph);
      P.body.rotation.x = 0; P.head.rotation.z = 0; P.head.rotation.x = 0.18;
      { const th = a.seat.gy != null ? legDrop(ch, P, a.seat.gy) : 0.04; P.rleg.rotation.set(-PI / 2 + th, 0, -0.04); P.lleg.rotation.set(-PI / 2 + th, 0, 0.04); } // 足の裏を床・段に着ける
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
    if (kk >= 0 && kk < 1) { P.rleg.rotation.x = -0.9 * Math.sin(kk * PI); P.lleg.rotation.x = 0.18; }
    // テニス：構え・振る（右の横で、前へ振りぬく）
    if (a.racket) {
      const sk = (t - a.swingT) / 0.45;
      if (sk >= 0 && sk < 1) { const phi = -0.95 + 2.0 * sk; P.rarm.rotation.set(0, phi, -1.2); P.body.rotation.y = phi * 0.28; P.larm.rotation.set(-0.5, 0, 0.35); }
      else if (!a.moved) P.rarm.rotation.set(-0.7, 0, -0.32);
      else P.rarm.rotation.set(-0.55, 0, -0.32);
    }
    if (a.bat) {
      const sk = (t - a.swingT) / 0.3;
      if (sk >= 0 && sk < 1.7) { const phi = sk < 1 ? -0.7 + 3.1 * sk : 2.4; P.rarm.rotation.set(0, phi, -1.45); P.larm.rotation.set(-1.1, 0, 0.45); P.body.rotation.y = (phi - 0.85) * 0.22; }
      else if (a.moved > 1e-4) P.rarm.rotation.set(-0.9, 0, -0.15);
      else { P.rarm.rotation.set(2.6, 0, -0.3); P.larm.rotation.set(-0.7, 0, 0.3); }
    }
    const tk = (t - a.throwT) / 0.45;
    if (tk >= 0 && tk < 1) { P.rarm.rotation.set(tk < 0.45 ? 0.3 + 1.6 * tk / 0.45 : 1.9 + 3.1 * (tk - 0.45) / 0.55, 0, -0.15); P.larm.rotation.set(-1.0, 0, 0.25); if (a.pitching && !a.moved) P.lleg.rotation.x = -0.85 * Math.sin(Math.min(1, tk / 0.75) * PI); }
    else if (!a.moved && a.pose === 'reachup') { P.rarm.rotation.set(-2.9, 0, -0.12); P.larm.rotation.set(-2.9, 0, 0.12); }
    else if (!a.moved && a.pose === 'glove') { P.rarm.rotation.set(-1.35, 0, -0.1); P.larm.rotation.set(-1.35, 0, 0.1); }
  }

  // ---------- 試合 ----------
  const bar = o.bar || makeBar();
  let G = null, lastMs = 0, dead = [];
  // 確かめ用：&stadiumhour=11.9 で、きょうのその時刻（日本時間）として動かす（時間で床が替わるのを見る）
  const SH = Q.get('stadiumhour'), clockOff = SH != null && SH !== '' ? (() => { const n = Date.now(), day = Math.floor((n + H9) / DAY); return day * DAY - H9 + Number(SH) * 3600e3 - n; })() : 0;
  const nowMs = () => Date.now() + clockOff;
  let testMatch = null;
  if (TEST) {
    const sp = SPORTS.includes(TEST) ? TEST : SPORTS[Math.floor(Date.now() / 1000) % SPORTS.length];
    testMatch = { sport: sp, start: Date.now() + 800, enter: TEST_AT === 'play' ? 0 : 45, play: TEST_PLAY[sp], result: 14, seed: 7 + SPORTS.indexOf(sp) * 101, test: true };
  }
  const curMatch = (ms) => (testMatch ? (ms < testMatch.start + (testMatch.enter + testMatch.play + testMatch.result) * 1000 + 60e3 ? testMatch : null) : matchAt(ms));

  function homeOf(h) { const fx = Math.sin(h.rot), fz = Math.cos(h.rot); return nearestWalkable(h.x + fx * 2.3, h.z + fz * 2.3) || { x: h.x + fx * 2.3, z: h.z + fz * 2.3 }; }
  const people = houses.filter((h) => h.v && !h.v.fake && !(o.skip && o.skip(h.v))).map((h) => ({ v: h.v, home: homeOf(h) }));

  function newGame(m) {
    const rnd = mkRng(m.seed * 7919 + 13);
    const order = people.slice(); for (let i = order.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [order[i], order[j]] = [order[j], order[i]]; }
    const need = { soccer: 10, rugby: 10, tennis: 4, sprint: 8, relay: 16, baseball: 16 }[m.sport];
    const g = { m, sport: m.sport, rnd, players: [], fans: [], visitors: [], ball: null, msg: '', flash: null, state: 'new', e: 0, t: 0 };
    const nFans = LIM.fans ?? Infinity, nVis = LIM.visitors ?? 26; // トップは人数をしぼる（スマホで重くならない）
    order.forEach((p, i) => { if (i < need) g.players.push(newActor(p.v, p.home)); else if (i - need < nFans) g.fans.push(newActor(p.v, p.home)); });
    for (let i = g.players.length; i < need; i++) g.players.push(newActor({ key: 'guest' + i, skin: 120 + i * 3, display: 'おきゃく' + (i + 1) }, null)); // 村人が足りない時
    if (m.sport !== 'tennis') for (let i = 0; i < nVis; i++) g.visitors.push(newActor({ key: 'visitor' + i, skin: 100 + Math.floor(rnd() * 90) }, null));
    SPORT[m.sport].setup(g);
    return g;
  }
  // 観客：席に座る（村人はゲートまで歩いてから中へ。おきゃくは はじめから）
  function seatFans(g, instant) {
    if (g.sport === 'tennis') {
      g.fans.forEach((a, i) => {
        const x = (i < 5 ? -15 + i * 3.1 : 2 + (i - 5) * 3.1), sp = TW(x, 6.9);
        if (instant) { show(a, sp.x, sp.z, PI); a.face = PI; }
        else { const s0 = startOf(a); show(a, s0.x, s0.z); routeTo(a, sp, [], 2.4, (b) => { b.face = PI; }); }
      });
      return;
    }
    let si = 0;
    for (const a of g.fans) {
      const s = seats[si++ % seats.length]; a.seatAt = seatW(s);
      if (instant) { sit(a); continue; }
      { const s0 = startOf(a); show(a, s0.x, s0.z); }
      routeTo(a, gateOut, [gateMid], 2.4, (b) => { hide(b); b.sitAt = g.t + 3 + Math.random() * 4; });
    }
    for (const a of g.visitors) { const s = seats[si++ % seats.length]; a.seatAt = seatW(s); sit(a); }
  }
  function sit(a) { away(a); const s = a.seatAt; a.on = true; a.ch.visible = true; a.seat = s; a.x = s.x; a.z = s.z; a.yaw = s.yaw; a.path = []; }
  // 帰る：選手はゲートから外へ、観客は席から消えてゲートの外に出て、家へ
  function goHome(g) {
    const all = [...g.players, ...g.fans, ...g.visitors];
    for (const a of all) {
      a.carry = false; a.pose = 'idle'; a.rail = false; a.look = null; if (a.racket) { a.racket.parent && a.racket.parent.remove(a.racket); a.racket = null; } if (a.baton) { a.baton.parent && a.baton.parent.remove(a.baton); a.baton = null; } if (a.bat) { a.bat.parent && a.bat.parent.remove(a.bat); a.bat = null; } a.rp = null; a.crouchAt = a.reachAt = 0;
      if (!a.on) { a.leaveAt = g.t + Math.random() * 6; a.waitGate = !!a.home; continue; }
      if (a.seat && g.sport === 'baseball' && g.players.includes(a)) a.seat = null; // ベンチの選手は立って歩いて帰る
      if (a.seat) { a.leaveAt = g.t + 0.5 + Math.random() * 10; continue; }
      const inside = ovalD(a.x, a.z) < RTw + 0.5 && g.sport !== 'tennis';
      const home = homeOfA(a);
      if (inside && g.sport === 'baseball') { // 帰り：3 塁がわ（北）の人は北のゲート、1 塁がわ（南）の人は南のゲートから（せまい西のゲートに集まらない）。ファウルの所を通り、ポールの外を回る
        const sd = a.z < HZ ? -1 : 1, mz = (p) => (sd < 0 ? p : { x: p.x, z: 2 * CZ - p.z });
        const pts = [], u = a.x - HX, v = a.z - HZ, k = g.players.indexOf(a), cn = dgP(sd, DGc.HA + 1.0, -DGc.BD - 1.0);
        if (inDug(a.x, a.z)) pts.push(benchFront(a.team, a.role), benchApp(a.team, a.role), cn); // ダッグアウトから
        else if (u < 0.2 && Math.hypot(u, v) < 2.3) pts.push(netGap(sd), cn); // 捕手
        else if (dgLoc(a.x, a.z).b < -DGc.BD && u < 4.5) pts.push(cn);
        // 同じがわの人は 1 人ずつ間をあけて出る（ゲートの前で固まらない）
        if (!g.exitN) g.exitN = { '-1': 0, '1': 0 };
        const q = g.exitN[sd]++;
        a.holdUntil = g.t + q * 1.3; a.loose = true;
        const ln = ((q % 3) - 1) * 0.45, gi = mz(gateIn); // ゲートの前までは 3 列に分かれて歩く（1 点に集まらない）。その先は routeTo（壁の中の点を目ざさない）
        const nIn = { x: CX - 2.5 + ln, z: CZ + sd * (RTw - 0.75) };
        // 家が反対がわの人は、ゲートを出たら外へ歩いてから帰る（競技場の中へもどって、出てくる人とぶつからない）
        const far = home && home.z != null && (home.z - CZ) * sd < 0, go = mz(gateOut);
        const after = (b) => (far ? routeTo(b, { x: go.x + ln * 1.5, z: go.z }, [], 2.4, (c) => (home ? routeTo(c, home, [], 2.4, atHome) : hide(c))) : home ? routeTo(b, home, [], 2.4, atHome) : hide(b));
        goPath(a, [...pts, BW(7.0 + 0.5 * (k % 3), sd * 12.1), nIn, { x: gi.x + ln, z: gi.z }], 2.4, after);
      } else if (inside && g.sport === 'baseball') { // 1 塁がわは西のゲートから（柵をこえない）。ダッグアウトの人は前へ出てから
        const sd = a.z > HZ ? 1 : -1, pts = [], u = a.x - HX, k = g.players.indexOf(a);
        if (inDug(a.x, a.z)) pts.push(benchFront(a.team, a.role), benchApp(a.team, a.role)); // ダッグアウトから
        else pts.push(...corner(a, sd));
        if (u < 0.2 && Math.hypot(u, a.z - HZ) < 2.3) pts.push(netGap(sd)); // 捕手
        if (u > 2.5) pts.push(BW(4.2, sd * 2.6));
        a.holdUntil = g.t + (Math.hypot(u, a.z - HZ) < 6 ? 0 : 2) + k * 0.6; a.loose = true; // 1 人ずつ順に
        goPath(a, [...pts, ...westOut(sd, k)], 2.4, (b) => (home ? routeTo(b, home, [], 2.4, atHome) : hide(b)));
      } else if (inside) goPath(a, [gateIn, gateMid, gateOut], 2.4, (b) => (home ? routeTo(b, home, [], 2.4, atHome) : hide(b)));
      else if (g.sport === 'tennis' && a.exitPts) goPath(a, a.exitPts, 2.4, (b) => (home ? routeTo(b, home, [], 2.4, atHome) : hide(b)));
      else if (home) routeTo(a, home, [], 2.4, atHome); else hide(a);
    }
    if (g.ball) { g.ball.mesh.parent && g.ball.mesh.parent.remove(g.ball.mesh); g.ball = null; }
    if (g.bb && g.bb.drop) { scene.remove(g.bb.drop); g.bb.drop = null; }
  }
  function tickLeaving(g) {
    for (const a of [...g.fans, ...g.visitors]) {
      if (!a.on && !a.seat && !a.waitGate && a.leaveAt != null && !a.home) a.leaveAt = null;
      if (a.leaveAt == null || g.t < a.leaveAt) continue;
      if (a.seat) { hide(a); a.waitGate = !!a.home; a.leaveAt = g.t + 3 + Math.random() * 3; continue; }
      if (a.waitGate) {
        if (actors.some((b) => b.on && !b.seat && Math.hypot(b.x - gateOut.x, b.z - gateOut.z) < 1.6)) { a.leaveAt = g.t + 0.6; continue; }
        a.waitGate = false; a.leaveAt = null; show(a, gateOut.x, gateOut.z, 0); routeTo(a, homeOfA(a), [], 2.4, atHome);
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
  const halfOf = (g) => (g.pe < g.m.play / 2 ? '前半' : '後半');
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
      g.ball = { mesh: m, x: CX, z: CZ, y: SOCCER_R, vx: 0, vz: 0, mode: 'free', owner: null, r: SOCCER_R, noPick: null, noPickT: 0 };
    },
    spot(g, a) { const [u, v] = SOC_BASE[a.role]; return toW2(a.team, a.role === 3 && a.team === 0 ? -0.9 : u, a.role === 3 && a.team === 0 ? 0 : v); },
    tick(g, dt, t) { footballTick(g, dt, t, false); },
    status(g) { return `サッカー ${halfOf(g)}　${TEAM[0].name} ${scoreOf(g, 0)} - ${scoreOf(g, 1)} ${TEAM[1].name}`; },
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
    status(g) { return `ラグビー ${halfOf(g)}　${TEAM[0].name} ${scoreOf(g, 0, 5)} - ${scoreOf(g, 1, 5)} ${TEAM[1].name}`; },
    result(g) { const a = scoreOf(g, 0, 5), b = scoreOf(g, 1, 5); return a === b ? `ラグビー：引き分け ${a} - ${b}` : `ラグビー：${TEAM[a > b ? 0 : 1].name}チームの勝ち ${Math.max(a, b)} - ${Math.min(a, b)}`; },
  };

  // サッカー・ラグビーの動き（rug：手で持って走る・タックル・トライ）
  function footballTick(g, dt, t, rug) {
    const B = g.ball, pe = g.pe;
    const inPlay = g.players.filter((a) => a.arrived);
    const ballTo = (a) => { if (rug) { const fw = fwdOf(a); return { x: a.x + fw.x * 0.42, z: a.z + fw.z * 0.42, y: 1.08 }; } const fw = fwdOf(a); return { x: a.x + fw.x * 0.82, z: a.z + fw.z * 0.82, y: B.r }; };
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
          forcing.done = true; forcing.by = a; a.tryTo = null; a.r = 0.48; g.pause = { kind: 'cheer', team: a.team, until: t + 3.2, scorer: a };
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
          const owner = a; owner.carry = false; B.owner = null; B.mode = 'shot'; B.shot = { x0: p0.x, z0: p0.z, x1: p1.x, z1: p1.z, t0: t, dur: Math.hypot(p1.x - p0.x, p1.z - p0.z) / 11, goal: forcing, team: a.team }; forcing.by = a; g.shot = true; a.kickT = t;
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
        B.x = a.x + fw.x * 0.82; B.z = a.z + fw.z * 0.82;
        // 向きを変えた時に相手の足へ入らないよう、ボールを外へ押し出す
        for (const b of actors) { if (b === a || !b.on || b.seat) continue; const dx = B.x - b.x, dz = B.z - b.z, dn = Math.hypot(dx, dz), lim = B.r + 0.33; if (dn < lim) { const k = dn > 1e-3 ? lim / dn : 0; B.x = k ? b.x + dx * k : px; B.z = k ? b.z + dz * k : pz; } }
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
      if (B.mode === 'free') for (const a of actors) { if (!a.on || a.seat || a.ghost) continue; const dn = Math.hypot(B.x - a.x, B.z - a.z); if (dn < B.r + 0.35 && dn < Math.hypot(px - a.x, pz - a.z)) { B.x = px; B.z = pz; B.vx = B.vz = 0; break; } }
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
    status(g) { return g.flash && g.t < g.flash.until ? g.flash.text : `リレー 決勝（${Math.max(1, g.race)} 本目）`; },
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

  // ===== 野球（8 人ずつ。表は赤が打つ。投げる → 打つ → 走る → 守る） =====
  // 守り：0 投手 1 捕手 2 一塁 3 二塁 4 遊撃 5 三塁 6 左翼 7 右翼。打つ側は 3 塁がわのファウルの芝に座って待つ
  const OFU = 2 * BH + 9.5, OFV = 7.5; // 外野の 2 人（左翼・右翼）
  const BB_POS = [[BH, 0], [-0.95, 0], [BH + 2.3, BH + 0.3], [2 * BH + 0.8, 2.4], [2 * BH + 0.8, -2.4], [BH + 2.3, -BH - 0.3], [OFU, -OFV], [OFU, OFV]];
  const BASE = [[0, 0], [BH, BH], [2 * BH, 0], [BH, -BH]];
  const BOX = [0.25, -0.85], COVER1 = [BH + 0.85, BH - 0.85], CONTACT = [-0.1, 0.45, 1.35];
  const bSide = (team) => (team === 0 ? -1 : 1); // 赤は 3 塁がわ・青は 1 塁がわのダッグアウト
  // ダッグアウト：5 人はベンチに座る（1.0 おき・腕が となりにふれない）。6〜8 人目はダッグアウトの外野がわの横に、ファウルラインと並んで立つ（1 塁・3 塁の先。線から 1.7 はなす）。
  //   入る時は前（フィールドがわ）から まっすぐ
  const DG = BD.dug, NSEAT = 5, seatA = (i) => (i - 2) * DG.seatGap, STAND = [[5.6, 7.8], [6.3, 8.5], [7.0, 9.2]];
  const benchW = (team, i) => (i < NSEAT ? dgP(bSide(team), seatA(i), DG.seatB - DG.seatD / 2 + 0.12) : BW(STAND[i - NSEAT][0], bSide(team) * STAND[i - NSEAT][1]));
  const benchFront = (team, i) => (i < NSEAT ? dgP(bSide(team), seatA(i), -DG.BD - 0.1) : BW(STAND[i - NSEAT][0] + 0.5, bSide(team) * (STAND[i - NSEAT][1] - 0.5)));
  const benchSit = (a) => { // 着いたら座る（フィールドを向く）
    const sd = bSide(a.team), p = benchW(a.team, a.role); a.face = sd < 0 ? DG.phi : PI - DG.phi; // 斜めのベンチの前（内野）を向く
    if (a.role >= NSEAT) { a.pose = 'idle'; return; }
    a.path = []; a.seat = { x: p.x, z: p.z, y: floorY(p.x, p.z) - BBF.DT - 0.003 + DG.seatY + 0.06, gy: floorY(p.x, p.z), yaw: a.face }; a.x = p.x; a.z = p.z; a.yaw = a.face; a.pose = 'idle';
  };
  // 前の点からベンチ（立つ所）までは、まっすぐ ゆっくり（よけ道を作らない）
  const toSeat = (b) => { const p = benchW(b.team, b.role); b.ghost = true; b.noAvoid = true; goPath(b, [p], 1.6, (c) => { c.ghost = false; c.noAvoid = false; benchSit(c); }); };
  const unseat = (a) => { if (a.seat && a.team != null) { a.seat = null; } };
  // ダッグアウトの外 → 中：前の点から座る所へ
  const benchApp = (team, i) => (i < NSEAT ? dgP(bSide(team), seatA(i), -DG.BD - 0.75) : BW(STAND[i - NSEAT][0] + 1.0, bSide(team) * (STAND[i - NSEAT][1] - 1.0))); // ダッグアウトの前のフィールド（立つ人は線の外の すぐ横）（ここから まっすぐ入る）
  // ダッグアウトより外野がわの奥（ファウルの芝）にいる人は、まずフィールドがわへ出てから
  const corner = (a, sd) => { const q = dgLoc(a.x, a.z); return q.sd === sd && q.a > DG.HA - 0.2 && q.b > -DG.BD - 0.6 ? [dgP(sd, Math.max(q.a, DG.HA + 1.0), -DG.BD - 1.0)] : []; };
  const benchPts = (a) => [...corner(a, bSide(a.team)), benchApp(a.team, a.role), benchFront(a.team, a.role)]; // このあと toSeat
  // 捕手の位置（バックネットの内がわ）への出入りは、ネットの切れ目（1 塁・3 塁がわの前）を通る
  const netGap = (sd) => BW(0.3, sd * 2.6);
  // ホームの前を横切って反対がわへ（バックネットがあるので、うしろは回らない）
  const crossHome = (sd) => [BW(1.5, -sd * 1.3), BW(1.5, sd * 1.3)];
  const homeYaw = (p) => Math.atan2(HX - p.x, HZ - p.z);
  const _v3 = new THREE.Vector3();
  const handW = (a) => { a.ch.updateMatrixWorld(true); const p = toLoc(a.ch.userData.parts.hand.getWorldPosition(_v3)); return { x: p.x, y: p.y, z: p.z }; };
  SPORT.baseball = {
    setup(g) {
      stadium.setField('baseball'); BBF.on = true; BBF.y0 = floorAt(CX, CZ);
      g.players.forEach((a, i) => { a.team = i < 8 ? 0 : 1; a.role = i % 8; setArmor(a.ch, { body: (a.role === 1 ? 'iron#' : 'leather#') + TEAM[a.team].hex }); });
      const m = baseball(); m.visible = false; scene.add(m);
      g.ball = { mesh: m, owner: null, target: null, from: null, fl: null, roll: null };
      g.bb = { half: 0, outs: 0, score: [0, 0], bases: [null, null, null, null], order: [0, 0], st: 'call', until: 0, drop: null };
    },
    spot(g, a) {
      const bat = g.bb.half % 2;
      if (a.team === bat) { const p = benchW(a.team, a.role); return { x: p.x, z: p.z, yaw: a.team === 0 ? 0 : PI, sit: true, front: benchFront(a.team, a.role) }; }
      const [u, v] = BB_POS[a.role], p = BW(u, v); return { x: p.x, z: p.z, yaw: homeYaw(p) };
    },
    tick(g, dt, t) { baseballTick(g, dt, t); },
    inning(g) { return `${Math.floor(g.bb.half / 2) + 1} 回${g.bb.half % 2 ? '裏' : '表'}`; },
    status(g) { if (g.flash && g.t < g.flash.until) return g.flash.text; const s = g.bb.score; return `野球の試合中　${TEAM[0].name} ${s[0]} - ${s[1]} ${TEAM[1].name}　${this.inning(g)}`; },
    result(g) { const [a, b] = g.bb.score; return a === b ? `野球：引き分け ${a} - ${b}` : `野球：${TEAM[a > b ? 0 : 1].name}チームの勝ち ${Math.max(a, b)} - ${Math.min(a, b)}`; },
  };
  function baseballTick(g, dt, t) {
    const S = g.bb, B = g.ball, ps = g.players;
    // 外野のうしろの得点板（点・回・アウト）。変わった時だけ書きかえる
    const bk = S.score.join('-') + '|' + S.half + '|' + S.outs + '|' + S.st;
    if (stadium.setScore && bk !== S.boardKey) { S.boardKey = bk; stadium.setScore({ score: S.score, inning: SPORT.baseball.inning(g), outs: Math.min(2, S.outs), msg: S.st === 'over' ? 'ゲームセット' : 'プレイボール' }); }
    if (S.st === 'over' || !ps.every((a) => a.arrived)) return;
    const bteam = S.half % 2, fld = 1 - bteam;
    const F = (role) => ps.find((a) => a.team === fld && a.role === role);
    const P = F(0), Cc = F(1), y0 = BBF.y0;
    const posOf = (role) => { const [u, v] = BB_POS[role]; return BW(u, v); };
    // ---- ボール ----
    const detach = () => { const w = toLoc(B.mesh.getWorldPosition(_v3)); const p = { x: w.x, y: w.y, z: w.z }; scene.add(B.mesh); B.mesh.position.set(p.x, p.y, p.z); B.owner = null; return p; };
    const hold = (a) => { B.owner = a; B.target = null; B.from = null; B.fl = null; B.roll = null; a.ch.userData.parts.hand.add(B.mesh); B.mesh.position.set(0, -0.07, 0.04); B.mesh.visible = true; };
    // 投げる：投げる人が相手の方を向いてから、腕を振って 0.38 秒で手をはなす
    const throwTo = (from, to, dur, arc, cb, pitch) => { S.tq = { from, to, dur, arc, cb, pitch }; if (!pitch) from.face = Math.atan2(to.x - from.x, to.z - from.z); };
    if (S.tq) {
      const q = S.tq, fr = q.from;
      if (!fr.path.length && (q.pitch || Math.abs(angDiff(fr.yaw, fr.face ?? fr.yaw)) < 0.12)) {
        S.tq = null; fr.throwT = t; fr.pitching = !!q.pitch;
        const tgt = typeof q.to === 'function' ? q.to : () => handW(q.to);
        B.fl = { t0: t + 0.38, p0: null, to: tgt, dur: q.dur, arc: q.arc, rcv: typeof q.to === 'function' ? null : q.to, cb: q.cb, from: fr };
      }
    }
    if (B.fl && t >= B.fl.t0) {
      const L = B.fl;
      if (!L.p0) { L.p0 = detach(); B.target = L.rcv; B.from = L.from; }
      const k = Math.min(1, (t - L.t0) / L.dur), e = L.to();
      B.mesh.position.set(L.p0.x + (e.x - L.p0.x) * k, L.p0.y + (e.y - L.p0.y) * k + L.arc * 4 * k * (1 - k), L.p0.z + (e.z - L.p0.z) * k);
      if (k >= 1) { B.fl = null; if (L.rcv) hold(L.rcv); else B.target = null; if (L.cb) L.cb(); }
    }
    if (B.roll) {
      const R = B.roll, k = Math.min(1, (t - R.t0) / R.dur), x = R.p0.x + (R.p1.x - R.p0.x) * k, z = R.p0.z + (R.p1.z - R.p0.z) * k;
      const gy = floorY(x, z) + 0.095, drop = Math.max(0, R.p0.y - gy) * Math.max(0, 1 - k / 0.22) ** 2, hop = Math.abs(Math.sin(k * PI * 3.5)) * 0.32 * (1 - k) * (k > 0.22 ? 1 : 0);
      B.mesh.position.set(x, gy + drop + hop, z);
      if (k >= 1) { const cb = R.cb; B.roll = null; if (cb) cb(); }
    }
    // ---- 走る人（塁の上を まっすぐ。向きを変えてから進む） ----
    if (S.dropAt && t > S.dropAt) {
      const bt = S.dropBy; S.dropAt = 0;
      if (bt.bat) { bt.bat.parent && bt.bat.parent.remove(bt.bat); bt.bat = null; const b2 = bat(); b2.rotation.set(0, 0.4, PI / 2); const p = BW(-0.9, -1.35); b2.position.set(p.x, floorY(p.x, p.z) + 0.055, p.z); scene.add(b2); S.drop = b2; }
    }
    for (const a of ps) if (a.rp) {
      if (a.railWait && t < a.railWait) { a.moved = 0; continue; }
      const p = a.rp[0]; if (!p) { const cb = a.rcb; a.rp = null; a.rail = false; a.running = false; a.rcb = null; if (cb) cb(a); continue; }
      const dx = p.x - a.x, dz = p.z - a.z, dd = Math.hypot(dx, dz);
      if (dd < 0.02) { a.rp.shift(); continue; }
      const want = Math.atan2(dx, dz), df = angDiff(a.yaw, want); a.yaw += Math.sign(df) * Math.min(Math.abs(df), 14 * dt);
      if (Math.abs(angDiff(a.yaw, want)) < 0.5) { const st = Math.min(dd, a.rspd * dt); a.x += dx / dd * st; a.z += dz / dd * st; a.moved = st; } else a.moved = 0;
    }
    const runRail = (a, pts, spd, cb) => { a.path = []; a.pose = 'idle'; a.rail = true; a.running = spd > 3; a.rspd = spd; a.rp = pts.map((q) => ({ x: q.x, z: q.z })); a.rcb = cb || null; };
    const toBench = (a) => {
      a.onBase = 0; a.rail = false; const sd = bSide(a.team), v = a.z - HZ, pts = [];
      if (a.x - HX < 0.2 && Math.hypot(a.x - HX, v) < 2.3) pts.push(netGap(sd));
      else if (v * sd < 0.3 && a.x - HX < 2.5) pts.push(...crossHome(sd));
      pts.push(...benchPts(a)); goPath(a, pts, 2.4, toSeat);
    };
    const bagW = (k) => BW(BASE[k % 4][0], BASE[k % 4][1]);
    // 塁を進む：from → to（4 ならホーム。点が入る）
    const advance = (a, to, spd) => {
      const from = a.onBase || 0, pts = []; for (let k = from + 1; k <= to; k++) pts.push(bagW(k));
      S.bases[from] = S.bases[from] === a ? null : S.bases[from];
      if (to >= 4) { a.onBase = 0; runRail(a, [...pts, BW(0.8, bSide(a.team) * 1.6)], spd, (b) => { S.score[b.team]++; cheerTeam(g, b.team, t); toBench(b); }); }
      else { a.onBase = to; S.bases[to] = a; runRail(a, pts, spd, (b) => { b.face = Math.atan2(bagW(to + 1).x - b.x, bagW(to + 1).z - b.z); }); }
    };
    const backToSpots = () => { for (const a of ps) if (a.team === fld && !a.path.length) { const p = posOf(a.role); if (Math.hypot(p.x - a.x, p.z - a.z) > 0.25) goPath(a, [p], 2.8, (b) => { b.face = homeYaw(b); b.pose = b.role === 1 ? 'crouch' : 'ready'; }); else { a.face = homeYaw(a); } } };
    const out = () => { S.outs++; cheerTeam(g, fld, t); };

    if (S.st === 'call') {
      if (g.endPlay) return;
      if (!B.owner && !B.fl && !B.roll && P && Math.hypot(P.x - posOf(0).x, P.z - posOf(0).z) < 0.4) hold(P);
      if (B.owner !== P) return;
      const team = ps.filter((a) => a.team === bteam);
      if (!S.cw) S.cw = t;
      // 1 塁へ走る線・ホームのまわりを歩いている人がいなくなってから
      const onLane = (b) => { const u = b.x - HX, v = b.z - HZ, k = clamp((u + v) / 2, 0, BH + 0.8); return Math.hypot(u - k, v - k) < 1.3 || Math.hypot(u, v) < 2.6; };
      if (t - S.cw < 10 && team.some((b) => !b.onBase && (b.rp || b.path.length) && onLane(b))) return;
      S.cw = 0; // ホームの近くを歩いている人がいなくなってから
      let bt = null; for (let k = 0; k < 8 && !bt; k++) { const a = team.find((b) => b.role === (S.order[bteam] + k) % 8); if (a && !a.onBase && !a.path.length && !a.rp) { bt = a; S.order[bteam] = (a.role + 1) % 8; } }
      if (!bt) return;
      if (S.drop) { scene.remove(S.drop); S.drop = null; }
      bt.pose = 'idle'; bt.bat = bat(); bt.ch.userData.parts.hand.add(bt.bat);
      const bx = BW(BOX[0], BOX[1]), fr = (bt.seat || inDug(bt.x, bt.z)) ? [benchFront(bt.team, bt.role), ...(bt.role >= NSEAT ? [benchApp(bt.team, bt.role), BW(3.3, bSide(bt.team) * 2.9)] : [])] : []; unseat(bt);
      goPath(bt, bteam === 0 ? [...fr, BW(BOX[0], -2.4), bx] : [...fr, ...crossHome(-1), BW(BOX[0], -2.0), bx], 2.4, (b) => { b.face = 0; b.inBox = true; });
      S.batter = bt; S.st = 'walk'; S.until = t + 25;
      backToSpots();
    }
    if (S.st === 'walk') {
      const bt = S.batter;
      if (bt.inBox && Math.abs(angDiff(bt.yaw, 0)) < 0.05 && (ps.every((a) => a.team !== fld || !a.path.length) || t > S.until)) {
        const r = g.rnd(), kind = r < 0.2 ? 'k' : r < 0.45 ? 'go' : r < 0.64 ? 'fo' : r < 0.92 ? 'si' : 'hr';
        const pre = kind === 'k' ? 3 : Math.floor(g.rnd() * 3);
        S.pitches = []; for (let i = 0; i < pre; i++) S.pitches.push(g.rnd() < 0.5 ? 'take' : 'miss');
        if (kind !== 'k') S.pitches.push('hit');
        S.kind = kind; S.pi = 0; S.st = 'pitch'; S.next = t + 1.0; Cc.pose = 'crouch'; Cc.face = PI / 2;
      }
    }
    if (S.st === 'pitch' && t > S.next && B.owner === P && !S.tq && !B.fl) {
      const kind = S.pitches[S.pi], bt = S.batter, rel = t + 0.38;
      if (kind === 'hit') {
        const cp = { x: HX + CONTACT[0], y: y0 + BBF.DT + CONTACT[2], z: HZ + CONTACT[1] };
        throwTo(P, () => cp, 0.42, 0.12, () => doHit(cp), true);
        bt.swingT = rel + 0.42 - 0.73 * 0.3;
      } else {
        throwTo(P, Cc, 0.5, 0.1, () => {
          S.pi++;
          if (S.pi >= S.pitches.length) { out(); bt.inBox = false; if (bt.bat) { bt.bat.parent && bt.bat.parent.remove(bt.bat); bt.bat = null; } toBench(bt); }
          S.st = 'ret'; S.retAt = t + 0.7;
        }, true);
        if (kind === 'miss') bt.swingT = rel + 0.5 * 0.82 - 0.73 * 0.3;
      }
      S.st = 'pitching';
    }
    if (S.st === 'ret' && t > S.retAt) {
      S.st = 'retfly'; Cc.pose = 'idle';
      throwTo(Cc, P, 0.75, 0.9, () => { Cc.pose = 'crouch'; Cc.face = PI / 2; Cc.path = []; if (S.pi >= S.pitches.length) { S.st = 'settle'; } else { S.st = 'pitch'; S.next = t + 1.0; } });
    }
    if (S.st === 'settle') {
      if (B.owner === P && ps.every((a) => !a.rp)) {
        backToSpots();
        if (S.outs >= 3) { S.st = 'change'; S.until = t + 1.5; }
        else { S.st = 'call'; }
      }
    }
    if (S.st === 'change' && t > S.until) {
      // 攻守交代：守りの人は待つ所へ、打っていた人は守りの位置へ
      S.outs = 0; S.half++; S.bases = [null, null, null, null];
      if (B.owner) detach(); B.mesh.visible = false; B.fl = B.roll = null; S.tq = null;
      if (S.drop) { scene.remove(S.drop); S.drop = null; }
      for (const a of ps) {
        a.onBase = 0; a.inBox = false; a.rp = null; a.rail = false; a.arr2 = false; a.pose = 'idle';
        if (a.bat) { a.bat.parent && a.bat.parent.remove(a.bat); a.bat = null; }
        const sp = SPORT.baseball.spot(g, a);
        a.goAt = a.team === S.half % 2 ? t : t + 2.5; a.goSp = sp;
      }
      g.flash = { text: `${SPORT.baseball.inning(g)}　攻守交代`, until: g.t + 4 };
      S.st = 'changing'; S.until = t + 40;
    }
    if (S.st === 'changing') {
      for (const a of ps) if (a.goAt && t > a.goAt) {
        const sp = a.goSp; a.goAt = 0;
        const pts = [];
        const u0 = a.x - HX, v0 = a.z - HZ, sd0 = v0 > 0 ? 1 : -1;
        if (a.seat || inDug(a.x, a.z)) { // ダッグアウトから出る時は前へ。守る所へは ダッグアウトの角の外を回る
          pts.push(benchFront(a.team, a.role), benchApp(a.team, a.role));
          if (!sp.sit && a.role !== 1) pts.push(BW(4.2, bSide(a.team) * 2.6));
        } else if (u0 < -0.5 && !sp.sit) { // ダッグアウトの横に立っていた人：バックネットの外を回って フィールドへ
          pts.push(BW(-2.6, sd0 * 2.9), netGap(sd0));
          if (a.role !== 1) pts.push(BW(4.2, sd0 * 2.6));
        } else if (!sp.sit) pts.push(...corner(a, sd0));
        unseat(a);
        if (u0 < 0.2 && Math.hypot(u0, v0) < 2.3) pts.push(netGap(sp.sit ? bSide(a.team) : sd0)); // 捕手の所から出る
        else if (sp.sit && v0 * bSide(a.team) < 0.3 && u0 < 2.5 && u0 > -0.5) pts.push(...crossHome(bSide(a.team)));
        if (sp.sit) pts.push(...corner(a, bSide(a.team)), benchApp(a.team, a.role), sp.front);
        else if (a.role === 1) pts.push(netGap(sd0)); // 捕手の所へ入る
        if (sp.sit) goPath(a, pts, 2.8, (b) => { b.arr2 = true; toSeat(b); });
        else goPath(a, [...pts, sp], 2.8, (b) => { b.face = sp.yaw; b.arr2 = true; b.pose = b.role === 1 ? 'crouch' : 'ready'; });
      }
      if (ps.every((a) => a.arr2) || t > S.until) S.st = 'call';
    }

    function doHit(cp) {
      const bt = S.batter, kind = S.kind; bt.inBox = false;
      cheerFansSome(g, t);
      // 振り切ってから バットを置いて走る（バットはホームのうしろの土の上に寝かせる）
      S.dropAt = t + 0.3; S.dropBy = bt; bt.railWait = t + 0.32;
      const runFirst = (spd, cb) => { const b1 = bagW(1), over = BW(BH + 0.75, BH + 0.75); runRail(bt, [BW(0.55, 0.55), b1, over], spd, cb); };
      const lane = (p, skip) => laneClear(cp.x, cp.z, p.x, p.z, [bt, ...(skip || [])], 0.55);
      S.st = 'play';
      if (kind === 'go') {
        const cand = [3, 4, 5].map(F).filter((f) => { const q = posOf(f.role); return lane(q, [f]); });
        const f = cand.length ? cand[Math.floor(g.rnd() * cand.length)] : null;
        if (!f) { S.kind = 'fo'; return doHit2(cp); }
        const fp = posOf(f.role), hy = homeYaw(fp), tp = { x: fp.x + Math.sin(hy) * 0.6, z: fp.z + Math.cos(hy) * 0.6 };
        const dur = Math.hypot(tp.x - cp.x, tp.z - cp.z) / 10;
        B.roll = { p0: cp, p1: tp, t0: t, dur, cb: () => {
          hold(f); f.pose = 'idle';
          const c1 = F(2); throwTo(f, c1, 0.5, 0.35, () => { out(); S.st = 'settle1'; S.retAt = t + 0.3; });
        } };
        f.face = hy; f.crouchAt = t + dur - 0.35;
        const c1 = F(2), cv = BW(COVER1[0], COVER1[1]); goPath(c1, [cv], 4.2, (b) => { b.face = Math.atan2(f.x - b.x, f.z - b.z); b.pose = 'glove'; });
        const D = Math.hypot(bagW(1).x - bt.x, bagW(1).z - bt.z), Tc = dur + 0.35 + 0.5 + 0.38 + 0.5;
        for (const k of [3, 2, 1]) { const r = S.bases[k]; if (r) advance(r, k + 1, 4.4); }
        runFirst(clamp(D / (Tc + 0.35), 2.6, 4.6), (b) => toBench(b));
        return;
      }
      doHit2(cp);
    }
    function doHit2(cp) {
      const bt = S.batter, kind = S.kind;
      const runFirst = (spd, cb) => { const b1 = bagW(1), over = BW(BH + 0.75, BH + 0.75); runRail(bt, [BW(0.55, 0.55), b1, over], spd, cb); };
      if (kind === 'fo') {
        const of = F(g.rnd() < 0.5 ? 6 : 7), op = posOf(of.role), L = { x: op.x + (g.rnd() - 0.5) * 2.0, z: op.z + (g.rnd() - 0.5) * 1.4 };
        goPath(of, [L], 4.4, (b) => { b.face = homeYaw(b); });
        of.reachAt = t + 2.3 - 0.7;
        B.fl = { t0: t, p0: null, to: () => handW(of), dur: 2.3, arc: 6.5, rcv: of, from: null, cb: () => {
          out(); of.pose = 'idle';
          S.st = 'relay'; S.relayFrom = of;
        } };
        { const b1 = bagW(1), bx0 = BW(0.55, 0.55); runRail(bt, [bx0, { x: bx0.x + (b1.x - bx0.x) * 0.5, z: bx0.z + (b1.z - bx0.z) * 0.5 }], 3.4, (b) => toBench(b)); bt.railWait = t + 0.32; }
        return;
      }
      if (kind === 'si') {
        const SU = 2 * BH + 7.0, SV = 6.8;
        const side = laneClear(cp.x, cp.z, BW(SU, SV).x, BW(SU, SV).z, [], 0.55) ? 1 : -1;
        const L = BW(SU, side * SV), of = F(side > 0 ? 7 : 6), hy = homeYaw(L), stand = { x: L.x - Math.sin(hy) * 0.6, z: L.z - Math.cos(hy) * 0.6 };
        const dur = Math.hypot(L.x - cp.x, L.z - cp.z) / 8;
        goPath(of, [stand], 4.4, (b) => { b.face = homeYaw(b); });
        of.crouchAt = t + dur - 0.3;
        B.roll = { p0: cp, p1: L, t0: t, dur, cb: () => { S.siBall = true; } };
        S.siFielder = of;
        // 塁にいる人は 1 つずつ進む（3 塁の人はホームへ）
        for (const k of [3, 2, 1]) { const r = S.bases[k]; if (r) advance(r, k + 1, 4.4); }
        const b1 = bagW(1), over = BW(BH + 0.75, BH + 0.75);
        runRail(bt, [BW(0.55, 0.55), b1, over], 4.6, (b) => { runRail(b, [b1], 2.0, (c) => { c.onBase = 1; S.bases[1] = c; c.face = Math.atan2(bagW(2).x - c.x, bagW(2).z - c.z); }); });
        S.st = 'single';
        return;
      }
      if (kind === 'hr') {
        const E = BW(BD.RC + 6.5, (g.rnd() - 0.5) * 7); // 外野の柵と得点板をこえて、東の観客席へ
        B.fl = { t0: t, p0: null, to: () => ({ x: E.x, y: y0 + 3.2, z: E.z }), dur: 3.0, arc: 9.5, rcv: null, from: null, cb: () => { B.mesh.visible = false; } };
        g.flash = { text: `ホームラン！　${bt.name}`, until: g.t + 5 }; cheerFans(g, t); cheerTeam(g, bteam, t);
        for (const k of [3, 2, 1]) { const r = S.bases[k]; if (r) advance(r, 4, 3.4); }
        bt.onBase = 0; advance(bt, 4, 3.4);
        S.st = 'hr'; S.until = t + 3.2;
      }
    }
    if (S.st === 'settle1' && t > S.retAt && B.owner === F(2)) { S.st = 'relay'; S.relayFrom = F(2); }
    if (S.st === 'single' && S.siBall && !S.siFielder.path.length) { S.siBall = false; S.siFielder.pose = 'idle'; hold(S.siFielder); S.st = 'relay'; S.relayFrom = S.siFielder; }
    if (S.st === 'relay') { const f = S.relayFrom; S.st = 'relayfly'; throwTo(f, P, Math.max(0.6, Math.hypot(P.x - f.x, P.z - f.z) / 8), Math.min(2.8, 0.5 + Math.hypot(P.x - f.x, P.z - f.z) * 0.22), () => { S.st = 'settle'; f.pose = 'idle'; }); }
    if (S.st === 'hr' && t > S.until) { S.st = 'hrwait'; }
    if (S.st === 'hrwait' && ps.every((a) => !a.rp)) { hold(P); S.st = 'settle'; }
    // ゴロ・外野：取る前にかがむ・手を上げる
    for (const a of ps) {
      if (a.crouchAt && t > a.crouchAt) { a.crouchAt = 0; a.pose = 'crouch'; }
      if (a.reachAt && t > a.reachAt && !a.path.length) { a.reachAt = 0; a.pose = 'reachup'; }
    }
  }
  function cheerTeam(g, team, t) { for (const a of g.players) if (a.team === team && (a.pose === 'groundsit' || !a.rp)) a.cheerT = t + Math.random() * 0.4; }
  function cheerFansSome(g, t) { for (const a of [...g.fans, ...g.visitors]) if (a.on && Math.random() < 0.3) a.cheerT = t + Math.random() * 0.5; }

  // ---------- 入場（選手は自分の位置へ） ----------
  function sendPlayers(g, instant) {
    for (const a of g.players) {
      const sp = SPORT[g.sport].spot(g, a);
      const yaw0 = g.sport === 'tennis' ? yawFace(a.team) : g.sport === 'relay' || g.sport === 'sprint' || g.sport === 'baseball' ? (sp.yaw ?? 0) : (a.team === 0 ? PI / 2 : -PI / 2);
      const done = (b) => { b.arrived = true; b.face = g.sport === 'sprint' ? (b.group ? PI : 0) : yaw0; if (g.sport === 'sprint') b.pose = 'groundsit'; if (g.sport === 'relay') { b.ready = true; } if (g.sport === 'baseball') { if (sp.sit) benchSit(b); else b.pose = b.role === 1 ? 'crouch' : 'ready'; } };
      if (instant || !a.home) { show(a, sp.x, sp.z, yaw0); done(a); if (!instant && !a.home) { /* おきゃく：はじめから中にいる */ } continue; }
      { const s0 = startOf(a); show(a, s0.x, s0.z); }
      if (g.sport === 'tennis') routeTo(a, a.entPts[0], [...a.entPts.slice(1), sp], 2.4, done);
      else if (g.sport === 'baseball') { const sd = sp.sit ? bSide(a.team) : (sp.z > HZ ? 1 : -1); if (sp.sit) routeTo(a, gateOutW, [...westIn(sd, a.role).slice(1), benchApp(a.team, a.role), sp.front], 2.4, (b) => { b.arrived = true; toSeat(b); });
        else routeTo(a, gateOutW, [...westIn(sd, a.role).slice(1), ...(a.role === 1 ? [netGap(sd)] : [netGap(sd), BW(4.2, sd * 2.6)]), sp], 2.4, done); } // 守る人はバックネットの前の外を回る
      else routeTo(a, gateOut, [gateMid, gateIn, sp], 2.4, done);
    }
  }

  // ---------- 毎コマ ----------
  let lastT = performance.now() / 1000;
  if (!o.manual) {
    const prevBR = scene.onBeforeRender;
    scene.onBeforeRender = function (...args) { if (prevBR) prevBR.apply(this, args); try { const cv = args[0] && args[0].domElement; if (cv && cv.parentElement) bar.host(cv.parentElement); tick(); } catch (e) { console.warn('stadiumgames', e); } };
  }
  // lite：遠くて見えない時は、動き（位置・試合の進み）だけ進めて、体の形（ポーズ）は作らない
  function tick(lite) {
    const t = performance.now() / 1000, dt = Math.min(0.05, Math.max(0, t - lastT)); lastT = t;
    bar.tick();
    const ms = nowMs(), m = curMatch(ms);
    if (m && (!G || G.m.start !== m.start || G.m.sport !== m.sport)) {
      if (G) cleanup(G);
      G = newGame(m); G.t = t;
    }
    if (G) tickGame(G, ms, t, dt);
    else bar.set(idleText(ms));
    schedField(ms);
    setIdle(!G || G.state === 'gone' || G.state === 'new');
    // 道さがし（1 コマに 2 人まで）
    let budget = 2;
    for (const a of actors) if (a.pending && budget-- > 0) doRoute(a);
    for (const a of actors) if (a.on && !a.seat && !a.rail && !a.pending) drive(a, dt);
    for (const a of actors) {
      if (!a.on) continue;
      if (lite) { if (a.rail && !a.running) a.moved = 0; continue; }
      a.ch.position.set(a.x, a.seat ? a.seat.y : floorY(a.x, a.z), a.z); a.ch.rotation.y = a.yaw;
      poseActor(a, t);
      if (a.rail && !a.running) a.moved = 0;
    }
  }
  // ---------- 時間で床が切りかわる：いまの試合（なければ次の試合）の競技に合わせて、床・道具・柵と得点板の字を替える ----------
  //   野球＝全面の芝と球場、サッカー・ラグビー＝トラックと線・ゴール、リレー・かけっこ・テニス＝トラックと芝だけ。得点板を押した時は、次に競技が替わるまでそのまま
  const FIELD_OF = { soccer: 'soccer', rugby: 'rugby', baseball: 'baseball' };
  let schedKey = '';
  function schedField(ms) {
    const cur = G && G.state !== 'gone' ? G : null, nx = cur ? null : nextMatch(ms), sp = cur ? cur.sport : nx && nx.sport;
    if (!sp) return;
    const label = cur ? (cur.state === 'new' ? 'まもなく：' : 'いま：') + SPORT_NAME[sp] : `つぎ：${nx.hour}時 ${SPORT_NAME[sp]}`;
    if (sp + '|' + label === schedKey) return; schedKey = sp + '|' + label;
    const f = FIELD_OF[sp] || 'track';
    stadium.setField(f, label);
    BBF.on = f === 'baseball'; if (BBF.on) BBF.y0 = floorAt(CX, CZ);
  }
  const idleText = (ms) => { const nx = nextMatch(ms); return nx ? `競技場：つぎは ${nx.hour} 時から ${SPORT_NAME[nx.sport]}` : ''; };
  // 試合のない時も、観客席に おきゃくが少し座っている（グラウンドを向く）
  const idleCrowd = []; let idleOn = false;
  function setIdle(on) {
    if (on === idleOn) return; idleOn = on;
    if (on && !idleCrowd.length) for (let i = 0; i < (LIM.idle ?? 20); i++) idleCrowd.push(newActor({ key: 'idle' + i, skin: 100 + ((i * 37) % 90) }, null));
    idleCrowd.forEach((a, i) => { if (on) { a.seatAt = seatW(seats[(i * 7 + 3) % seats.length]); sit(a); a.look = null; } else hide(a); });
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
      const bp = g.ball && g.ball.mesh.visible ? toLoc(g.ball.mesh.getWorldPosition(new THREE.Vector3())) : null;
      if (bp) for (const a of g.fans.concat(g.visitors)) if (a.seat) a.look = Math.atan2(bp.x - a.x, bp.z - a.z);
      if (phase === 'enter') { bar.set(`まもなく ${SPORT_NAME[g.sport]}の試合`); kickoffHold(g); }
      else if (phase === 'play') { bar.set(SPORT[g.sport].status(g)); SPORT[g.sport].tick(g, dt, t); }
      else if (phase === 'result') {
        if (!g.resultShown) {
          g.resultShown = true; g.endPlay = true; finishPlay(g, t);
          const mv = mvpOf(g); g.mvp = mv ? mv.name : '';
          if (o.onResult) try { o.onResult({ sport: g.sport, name: SPORT_NAME[g.sport], hour: new Date(m.start + H9).getUTCHours(), start: m.start, test: !!m.test, text: SPORT[g.sport].result(g), mvp: g.mvp }); } catch (e) { console.warn('stadium result', e); }
        }
        bar.set(SPORT[g.sport].result(g) + (g.mvp && g.sport !== 'sprint' ? `　MVP ${g.mvp}` : ''));
        if (g.sport === 'sprint' || g.sport === 'relay') SPORT[g.sport].tick(g, dt, t); // 走っている途中の人は最後まで
        if (g.ball && g.sport !== 'tennis' && g.sport !== 'baseball') moveBallIdle(g);
      } else if (phase === 'done') { goHome(g); g.state = 'leaving'; g.leaveT = t; }
    }
    if (g.state === 'leaving') {
      bar.set(idleText(ms));
      tickLeaving(g);
      if (t - g.leaveT > 150 || actors.every((a) => !a.on && !a.pending && a.leaveAt == null)) { cleanup(g); g.state = 'gone'; }
    }
    if (g.state === 'gone') bar.set(idleText(ms));
  }
  // 入場の間：ボールはまん中（サッカー）・最初の人の手（ラグビー）
  function kickoffHold(g) {
    if (!g.ball || g.sport === 'tennis' || g.sport === 'baseball') return;
    const B = g.ball;
    if (g.sport === 'soccer') { B.mesh.position.set(CX, SOCCER_R + floorY(CX, CZ), CZ); B.x = CX; B.z = CZ; }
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
    if (g.sport === 'baseball') { const [a, b] = g.bb.score, w = a === b ? -1 : a > b ? 0 : 1; g.bb.st = 'over';
      if (stadium.setScore) stadium.setScore({ score: g.bb.score, inning: SPORT.baseball.inning(g), outs: 0, msg: 'ゲームセット' }); g.bb.tq = null; if (g.ball.fl || g.ball.roll) { g.ball.fl = g.ball.roll = null; g.ball.mesh.visible = false; } for (const p of g.players) { p.rp = null; p.rail = false; p.running = false; p.path = []; p.railWait = 0; p.ghost = false; p.noAvoid = false; if (p.team === w) p.cheerT = t + Math.random() * 0.6; } }
    if (g.sport === 'sprint') g.winner.cheerT = t + 2;
    cheerFans(g, t);
  }
  // MVP：サッカー・ラグビーは勝った組でいちばん点を入れた人、かけっこは 1 位、ほかは勝った組から（日付と回で決まる）。村人を先に
  function mvpOf(g) {
    const vil = (arr) => { const v = arr.filter((a) => a.home); return v.length ? v : arr; };
    const pick = (arr) => { arr = vil(arr); return arr.length ? arr[Math.floor(mkRng(g.m.seed * 31 + 7)() * arr.length)] : null; };
    const sp = g.sport; let win = -1;
    if (sp === 'sprint') return g.winner || null;
    if (sp === 'soccer' || sp === 'rugby') {
      const a = scoreOf(g, 0), b = scoreOf(g, 1); win = a === b ? -1 : a > b ? 0 : 1;
      const cnt = new Map(); for (const q of g.goals || []) if (q.by && (win < 0 || q.by.team === win)) cnt.set(q.by, (cnt.get(q.by) || 0) + 1);
      let best = null, bn = 0; for (const [p, n] of cnt) if (n > bn || (n === bn && best && !best.home && p.home)) { best = p; bn = n; }
      if (best) return best;
    } else if (sp === 'tennis') { const s = [0, 0]; for (const w of g.games || []) s[w]++; win = s[0] > s[1] ? 0 : 1; }
    else if (sp === 'relay') win = g.winner;
    else if (sp === 'baseball') { const [a, b] = g.bb.score; win = a === b ? -1 : a > b ? 0 : 1; }
    return pick(win < 0 ? g.players : g.players.filter((a) => a.team === win));
  }
  function cleanup(g) {
    for (const a of [...g.players, ...g.fans, ...g.visitors]) { back(a, a.on && !a.seat ? { x: a.x, z: a.z } : a.home); scene.remove(a.ch); const i = actors.indexOf(a); if (i >= 0) actors.splice(i, 1); }
    if (g.ball && g.ball.mesh) g.ball.mesh.parent && g.ball.mesh.parent.remove(g.ball.mesh);
    if (g.sport === 'baseball') { BBF.on = false; if (g.bb.drop) scene.remove(g.bb.drop); schedKey = ''; if (stadium.setScore) stadium.setScore(null); } // 床は schedField が次の競技に合わせる
    bar.set('');
  }

  const api = {
    get game() { return G; }, actors, seats, matchAt, nextMatch, SPORT_NAME, bar, tick: (lite) => tick(lite),
    get text() { return bar.text; },
    court, center: { x: CX, z: CZ }, okAt,
    // 確かめ用：重なり・めり込みを数える
    check() {
      const on = actors.filter((a) => a.on && !a.seat), bad = [];
      for (let i = 0; i < on.length; i++) for (let j = i + 1; j < on.length; j++) { const dd = Math.hypot(on[i].x - on[j].x, on[i].z - on[j].z); if (dd < 0.9) bad.push(['near', on[i].name, on[j].name, +dd.toFixed(2)]); }
      if (G && G.ball && G.ball.mesh.visible) { const p = toLoc(G.ball.mesh.getWorldPosition(new THREE.Vector3())), lim = (G.sport === 'soccer' ? SOCCER_R : 0.12) + 0.22; for (const a of on) { const dd = Math.hypot(p.x - a.x, p.z - a.z); if (dd < lim && p.y < 1.9 && G.ball.owner !== a && G.ball.target !== a && G.ball.from !== a) bad.push(['ball', a.name, +dd.toFixed(2), G.ball.mode, G.ball.owner && G.ball.owner.name, a.pose || '', a.ghost ? 'g' : '']); } }
      for (const a of on) if (!a.ghost && !okAt(a.x, a.z) && ovalD(a.x, a.z) < RTw + 3 && Math.abs(a.x - CX) > 1.0) bad.push(['wall', a.name, +a.x.toFixed(1), +a.z.toFixed(1)]);
      return bad;
    },
  };
  if (typeof window !== 'undefined') window.STADIUM = api;
  return api;
}

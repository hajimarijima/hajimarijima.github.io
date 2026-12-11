// テニスの対戦（ためし・管理者だけ）：フレンドコード・ランダムで相手と WebRTC（端末どうしを直接）でつなぐ。
//   合図（offer・answer。ICE の候補は SDP にまとめて入れる＝trickle しない）だけ受け口（tools/webhook/worker.mjs の /tennis/）を通す。
//   つなぐ間だけ、受け口に「届くまで待つ」POST（long-poll）をする。つないだら受け口は使わない（試合中の呼び出しは 0）。
//   試合：部屋を作った人（ホスト）が match.js の step を回して球・点を決める。相手（ゲスト）は入力を送り、ホストは snapshot（1 秒 30 回）と出来事を返す。
//     データチャネルは 2 本：f＝速い道（順番なし・送り直しなし。snapshot・入力・ping）、r＝確かな道（順番どおり。出来事・振った）。
//   ゲストの画面は、ホストの時計より「片道ぶん」先の時刻で動かす（自分の振りがホストに着いた時、画面と同じ所に球がある）。自分の動き・トス・打球は先に見せ、届いた物でなめらかに直す。
//   手元の確かめ（localhost の ?net=local）：受け口の代わりに localStorage。?lag=50-200 でデータチャネルにわざと遅れを入れる。
import { stepBall, cloneBall } from './rules.js';

export const CODE_CHARS = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ'; // 0・O・1・I は使わない
export const CODE_LEN = 5;
export const WAIT_MS = 25000; // 受け口で待つ長さ（1 回の POST）
export const SNAP_HZ = 30; // ホスト → ゲストの snapshot・ゲスト → ホストの入力（1 秒の回数）
export const PEER_LOST_MS = 4000; // データチャネルで便りがこれより長く無いと「とぎれた」
export const STUN = [{ urls: ['stun:stun.cloudflare.com:3478', 'stun:stun.l.google.com:19302'] }]; // 受け口から ICE が来ない時

export const okCode = (c) => typeof c === 'string' && c.length === CODE_LEN && [...c].every((ch) => CODE_CHARS.includes(ch));
export function normCode(s) { return [...String(s || '').toUpperCase()].filter((ch) => CODE_CHARS.includes(ch)).join('').slice(0, CODE_LEN); }

const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const num = (x, a) => (typeof x === 'number' && Number.isFinite(x) ? clamp(x, -a, a) : 0);
const r2 = (x) => Math.round(x * 100) / 100, r3 = (x) => Math.round(x * 1000) / 1000;
const wrapA = (a) => Math.atan2(Math.sin(a), Math.cos(a));
// 向きを相手の側に直す（コートのまん中で 180 度まわす）
export const flipBall = (b) => ({ p: { x: -b.p.x, y: b.p.y, z: -b.p.z }, v: { x: -b.v.x, y: b.v.y, z: -b.v.z }, spin: { top: (b.spin && b.spin.top) || 0, side: (b.spin && b.spin.side) || 0 }, rolling: !!b.rolling });
export const packBall = (b) => ({ p: { x: r3(b.p.x), y: r3(b.p.y), z: r3(b.p.z) }, v: { x: r3(b.v.x), y: r3(b.v.y), z: r3(b.v.z) }, spin: { top: r3(b.spin.top), side: r3(b.spin.side) }, ...(b.rolling ? { rolling: true } : {}) });
const packScore = (M) => ({ g: [...M.score.games], p: [...M.score.pts], sv: M.score.server, tr: M.serveTry, d: M.score.done ? 1 : 0, w: M.score.winner });
const SHOTS = ['normal', 'lob', 'slice', 'topL', 'topR'];

// ---------- ホスト：試合を回す ----------
// send(m, sure)：sure は確かな道（r）、そうでなければ速い道（f）
export function hostSync(M, send) {
  const H = { nh: 0, gIn: { mx: 0, mz: 0 }, swq: [], acc: 0, late: 0, heard: 0 };
  H.recv = (m) => {
    if (!m || typeof m !== 'object') return;
    H.heard = M.t;
    if (m.k === 'i') H.gIn = { mx: -num(m.mx, 1), mz: -num(m.mz, 1) }; // ゲストの向き → ホストの向き
    else if (m.k === 'sw') {
      const tv = typeof m.tv === 'number' && Number.isFinite(m.tv) ? m.tv : M.t;
      H.swq.push({ tv, at: M.t, shot: SHOTS.includes(m.shot) ? m.shot : null, aim: typeof m.aim === 'number' ? -num(m.aim, 1.35) : null, depth: typeof m.depth === 'number' ? num(m.depth, 1) : null });
      if (H.swq.length > 4) H.swq.splice(0, H.swq.length - 4);
    } else if (m.k === 'pi') send({ k: 'po', c: m.c }, false);
  };
  // この 1 コマのゲストの入力。振りは、ゲストが振った時刻（tv）になってから（遅れて着いた時は、着いてすぐ。遅れた分は振りの始まりを前にずらす）
  H.input = () => {
    const inp = { mx: H.gIn.mx, mz: H.gIn.mz }; H.late = 0;
    const s = H.swq[0];
    if (s && M.t >= Math.min(s.tv, s.at + 0.3) - 1e-6) { H.swq.shift(); Object.assign(inp, { swing: true, shot: s.shot, aim: s.aim, depth: s.depth }); H.late = clamp(M.t - s.tv, 0, 0.25); }
    return inp;
  };
  H.after = (events) => {
    for (const e of events) {
      if (e.type === 'swing' && e.side === 1 && H.late > 0 && M.players[1].swing) M.players[1].swing.t0 -= H.late;
      if (e.type === 'toss' && e.side === 1 && H.late > 0) { for (let left = H.late; left > 1e-4;) { const h = Math.min(1 / 60, left); left -= h; stepBall(M.ball, h, false); } }
      if (e.type === 'hit' && e.ball) { H.nh++; send({ k: 'h', n: H.nh, t: r3(M.t), sd: e.side, b: packBall(e.ball), kind: e.kind, tm: e.timing, g: e.grade, pw: r2(e.power || 1), sv: e.serve ? 1 : 0 }, true); }
      else if (e.type === 'swing' && e.side === 0) send({ k: 'sw', h: e.hand, ty: M.players[0].swing ? M.players[0].swing.type : 'rally' }, true);
      else if ((e.type === 'toss' || e.type === 'retoss') && e.side === 0) send({ k: e.type }, true);
      else if (e.type === 'point') send({ k: 'pt', w: e.winner, r: e.reason, sc: packScore(M) }, true);
      else if (e.type === 'fault') send({ k: 'flt', r: e.reason, sc: packScore(M) }, true);
      else if (e.type === 'serveReady') send({ k: 'sr', sc: packScore(M) }, true);
      else if (e.type === 'over') send({ k: 'ov', w: e.winner, sc: packScore(M) }, true);
    }
    H.late = 0;
  };
  H.snap = () => ({ k: 's', t: r3(M.t), n: H.nh, ph: M.phase, lv: M.live ? 1 : 0, hd: M.held ? 1 : 0, to: M.toss ? 1 : 0, lh: M.lastHitter, bo: M.bounces, b: packBall(M.ball), p: M.players.map((p) => [r2(p.x), r2(p.z), r2(wrapA(p.yaw)), r2(p.run)]), sc: packScore(M) });
  H.tick = (dt) => { H.acc += dt; if (H.acc >= 1 / SNAP_HZ) { H.acc = Math.min(H.acc - 1 / SNAP_HZ, 1 / SNAP_HZ); send(H.snap(), false); } };
  return H;
}

// ---------- ゲスト：ホストより片道ぶん先の時刻で見せる ----------
// now()：壁の時計（秒）。ping の往復を測る
export function guestSync(M, send, now = () => performance.now() / 1000) {
  const S = { rtt: 0.15, rttN: 0, pings: [], offs: [], err: 0, known: 0, peer: null, hist: [], acc: 0, pingAcc: 0.4, lastSnap: -1, inp: { mx: 0, mz: 0 }, fixes: 0, maxFix: 0, heard: now() };
  const rttMin = () => (S.pings.length ? Math.min(...S.pings.map((q) => q.v)) : S.rtt);
  S.speed = () => 1 + clamp(S.err * 0.8, -0.12, 0.12); // 時計を少し速く・遅くして、目当ての時刻に合わせる
  S.before = (inp) => { S.inp = inp; return inp; };
  // 1 コマ進めたあと：自分が振った・トスした時だけホストへ（手元で振れなかった押しは送らない）
  S.after = (events) => {
    for (const e of events) if (e.side === 0 && !e.remote && (e.type === 'swing' || e.type === 'toss')) send({ k: 'sw', tv: r3(M.t), shot: S.inp.shot || null, aim: S.inp.aim == null ? null : r2(S.inp.aim), depth: S.inp.depth == null ? null : r2(S.inp.depth) }, true);
    const p = M.players[0]; S.hist.push({ t: M.t, x: p.x, z: p.z });
    while (S.hist.length && S.hist[0].t < M.t - 2) S.hist.shift();
  };
  const syncScore = (sc) => {
    if (!sc || !Array.isArray(sc.g) || !Array.isArray(sc.p)) return;
    const s = M.score; s.games = [sc.g[1] | 0, sc.g[0] | 0]; s.pts = [sc.p[1] | 0, sc.p[0] | 0]; s.server = sc.sv === 0 ? 1 : 0; s.done = !!sc.d; s.winner = sc.w == null ? null : 1 - sc.w;
    if (sc.tr === 1 || sc.tr === 2) M.serveTry = sc.tr;
  };
  S.recv = (m) => {
    if (!m || typeof m !== 'object') return null;
    const w = now(); S.heard = w;
    if (m.k === 'po') { const v = w - m.c; if (v >= 0 && v < 5) { S.rtt = S.rttN++ ? S.rtt * 0.8 + v * 0.2 : v; S.pings.push({ w, v }); while (S.pings.length && S.pings[0].w < w - 10) S.pings.shift(); } return null; }
    if (m.k === 's') { snapIn(m, w); return null; }
    if (m.k === 'h' && m.b && m.b.p && m.b.v) {
      S.known = m.n | 0;
      const ball = flipBall(m.b), age = clamp(M.t - m.t, 0, 0.6), o = { kind: m.kind, timing: m.tm, grade: m.g, power: m.pw, serve: !!m.sv };
      if (m.sd === 1) M.confirmHit(ball, o, age); else M.remoteHit(ball, o, age);
      return 'hit';
    }
    if (m.k === 'sw') M.remoteSwing(m.h, m.ty);
    else if (m.k === 'toss') M.remoteToss();
    else if (m.k === 'retoss') M.remoteRetoss();
    else if (m.k === 'pt') { if (M.phase === 'point') M.setupServe(); M.point(m.w === 0 ? 1 : 0, String(m.r || ''), true); syncScore(m.sc); return 'score'; }
    else if (m.k === 'flt') { if (M.phase === 'point') M.setupServe(); M.fault(String(m.r || 'フォルト'), true); syncScore(m.sc); return 'score'; }
    else if (m.k === 'sr') { syncScore(m.sc); M.remoteServeReady(); return 'score'; }
    else if (m.k === 'ov') { syncScore(m.sc); M.remoteOver(m.w === 0 ? 1 : 0); return 'score'; }
    return null;
  };
  function snapIn(m, w) {
    if (!(m.t > S.lastSnap) || !Array.isArray(m.p) || m.p.length !== 2) return; // 順番が入れかわった古い物は使わない
    S.lastSnap = m.t;
    // 時計：いちばん早く着いた snapshot（2 秒の間）から、ホストの今を見積もる
    S.offs.push({ w, o: m.t - M.t }); while (S.offs.length && S.offs[0].w < w - 2) S.offs.shift();
    const oMax = Math.max(...S.offs.map((q) => q.o));
    S.err = oMax + rttMin() / 2 + S.rtt / 2 + 0.02;
    if (Math.abs(S.err) > 0.35 && M.held && M.phase !== 'rally' && !M.players[0].swing) { // 始め・サーブ待ちの間だけ、時計を一度に合わせる
      M.t += S.err; for (const q of S.hist) q.t += S.err; for (const q of S.offs) q.o -= S.err; S.err = 0;
    }
    // 相手（ホスト）の立ち位置：受け取った所と速さ（このあと tick で寄せる）
    const hp = m.p[0], pv = S.peer;
    const np = { t: m.t, x: -num(hp[0], 40), z: -num(hp[1], 40), yaw: num(hp[2], 4) + Math.PI, run: num(hp[3], 3), vx: 0, vz: 0 };
    if (pv && m.t - pv.t > 1e-3 && m.t - pv.t < 0.5) { np.vx = (np.x - pv.x) / (m.t - pv.t); np.vz = (np.z - pv.z) / (m.t - pv.t); }
    S.peer = np;
    // 自分の立ち位置：ホストの所と、その時刻に自分の画面でいた所の差を、少しずつ直す
    const gx = -num(m.p[1][0], 40), gz = -num(m.p[1][1], 40), H = S.hist;
    let h = null;
    for (let i = H.length - 1; i > 0; i--) if (H[i - 1].t <= m.t && H[i].t >= m.t) { const k = (m.t - H[i - 1].t) / Math.max(1e-6, H[i].t - H[i - 1].t); h = { x: H[i - 1].x + (H[i].x - H[i - 1].x) * k, z: H[i - 1].z + (H[i].z - H[i - 1].z) * k, i }; break; }
    const me = M.players[0];
    if (h) {
      const dx = gx - h.x, dz = gz - h.z, d = Math.hypot(dx, dz);
      if (d > 1.5) { me.x += dx; me.z += dz; for (let i = h.i; i < H.length; i++) { H[i].x += dx; H[i].z += dz; } }
      else if (d > 0.01) { const k = 0.25; me.x += dx * k; me.z += dz * k; for (let i = h.i; i < H.length; i++) { H[i].x += dx * k; H[i].z += dz * k; } }
    }
    if (M.phase === 'serve' && M.held && m.sc) syncScore(m.sc);
    // 球：同じ打球の間で、ずれていたら直す（先に見せた自分の打球の答えを待つ間は直さない）
    const lh = m.lh == null ? null : 1 - m.lh;
    if ((m.n | 0) === S.known && M.pendHit == null && m.lv && m.ph === 'rally' && M.live && M.phase === 'rally' && !M.toss && lh === M.lastHitter && m.b && m.b.p && m.b.v) {
      const b = flipBall(m.b); let bo = m.bo | 0;
      for (let left = clamp(M.t - m.t, 0, 0.5); left > 1e-4;) { const hh = Math.min(1 / 60, left); left -= hh; for (const e of stepBall(b, hh, true)) if (e.type === 'bounce') bo++; }
      const d = Math.hypot(b.p.x - M.ball.p.x, b.p.y - M.ball.p.y, b.p.z - M.ball.p.z);
      if (d > 0.03) { M.ball = b; M.bounces = bo; M.fixN++; S.fixes++; S.maxFix = Math.max(S.maxFix, d); }
    }
  }
  // 毎フレーム（コマを進めたあと）：入力・ping を送る、相手の立ち位置を寄せる
  S.tick = (dt) => {
    S.acc += dt; S.pingAcc += dt;
    if (S.acc >= 1 / SNAP_HZ) { S.acc = Math.min(S.acc - 1 / SNAP_HZ, 1 / SNAP_HZ); send({ k: 'i', mx: r2(S.inp.mx || 0), mz: r2(S.inp.mz || 0) }, false); }
    if (S.pingAcc >= 0.5) { S.pingAcc = 0; send({ k: 'pi', c: now() }, false); }
    if (M.pendHit != null && M.t - M.pendHit > S.rtt * 1.5 + 0.35) M.pendHit = null; // 答えが来ない（ホストでは空ぶり）→ snapshot で直す
    const P = S.peer, p = M.players[1];
    if (P) {
      const ahead = clamp(M.t - P.t, 0, 0.25), tx = P.x + P.vx * ahead, tz = P.z + P.vz * ahead, k = Math.min(1, dt * 12);
      p.x += (tx - p.x) * k; p.z += (tz - p.z) * k; p.yaw += wrapA(P.yaw - p.yaw) * Math.min(1, dt * 14); p.run = P.run; p.auto = null;
    }
  };
  return S;
}

// ---------- ゲストの画面の球の見え方（瞬間移動しない） ----------
//   ・自分が打った球が相手の所まで行っても、相手の「打った」がまだ来ない → 相手のラケットの前で球をほぼ止めて待つ（最大 1.5 秒）
//   ・相手の「打った」が来た → 物理は遅れた分だけ先へ進めるが、見た目は打点から 1.6 倍の速さで同じ道すじを再生して追いつく
//   ・ホストの答えで球を直した（fixN）→ 見えている所から 0.35 秒でなめらかに寄せる
export function makeVis() {
  const V = { lh: -1, n: 0, fix: 0, rb: null, lag: 0, off: null, t0: 0, hold: null, holdT: 0, used: false, shown: null, last: 0 };
  return function vis(M, bp, t, on) {
    const dt = Math.min(0.05, Math.max(0, t - V.last)); V.last = t;
    if (!(on && M)) { V.rb = null; V.off = null; V.hold = null; V.shown = null; V.lh = M ? M.lastHitter : -1; V.n = M && M.remoteVis ? M.remoteVis.n : 0; V.fix = M ? M.fixN : 0; return bp; }
    const from = (q) => { if (V.shown) { V.off = { x: V.shown.x - q.x, y: V.shown.y - q.y, z: V.shown.z - q.z }; V.t0 = t; } };
    if (M.remoteVis && M.remoteVis.n !== V.n) { // 相手の打球が届いた
      V.n = M.remoteVis.n; V.hold = null; V.off = null;
      if (M.remoteVis.age > 0.02) { V.rb = cloneBall(M.remoteVis.ball); V.lag = M.remoteVis.age; } else V.rb = null;
      from(V.rb ? V.rb.p : bp); // 待っていた所から打点へも、ひと続きに寄せる
    }
    if (M.lastHitter !== V.lh || M.held) {
      if (M.lastHitter === 0 && M.lastHitter !== V.lh && !M.held) from(bp); // 自分が打った：再生の途中でも、見えている所からつなぐ
      V.used = false; V.lh = M.lastHitter; V.hold = null; if (M.lastHitter !== 1 || M.held) V.rb = null;
    }
    if (M.fixN !== V.fix) { V.fix = M.fixN; if (!V.rb && !V.hold) from(bp); }
    let p = bp;
    if (V.rb) {
      if (!M.live || M.phase !== 'rally') V.rb = null;
      else {
        const rate = 1.6, step = dt * rate; V.lag -= dt * (rate - 1);
        for (let left = step; left > 1e-4;) { const h = Math.min(1 / 60, left); left -= h; stepBall(V.rb, h, true); }
        if (V.lag <= 0) V.rb = null; else p = V.rb.p;
        if (!V.rb && V.shown) from(bp); // 追いついた：ほぼ同じ所なので、小さな差だけ寄せる
      }
    }
    const o = M.players[1];
    const near = Math.hypot(bp.x - o.x, bp.z - o.z) < 3.2;
    const wait = M.lastHitter === 0 && M.live && M.phase === 'rally' && !M.held && M.ball.v.z < 0 && bp.z < o.z + 0.7 && near;
    if (wait && !V.hold && !V.used) { V.hold = { x: V.shown ? V.shown.x : bp.x, y: Math.max(0.3, V.shown ? V.shown.y : bp.y), z: V.shown ? V.shown.z : bp.z }; V.holdT = t; V.used = true; V.off = null; }
    if (V.hold) {
      if (wait && t - V.holdT < 1.5) { const k = Math.min(1, (t - V.holdT) / 1.5) * 0.08; p = { x: V.hold.x + (bp.x - V.hold.x) * k, y: V.hold.y + (bp.y - V.hold.y) * k, z: V.hold.z + (bp.z - V.hold.z) * k }; }
      else { V.hold = null; from(bp); } // 待ちきれない・点が決まった：見えている所から本当の所へ寄せる
    }
    if (V.off) {
      const k = (t - V.t0) / 0.35;
      if (k >= 1 || k < 0) V.off = null;
      else { const e = 1 - k * k * (3 - 2 * k); p = { x: p.x + V.off.x * e, y: p.y + V.off.y * e, z: p.z + V.off.z * e }; }
    }
    V.shown = { x: p.x, y: p.y, z: p.z };
    return p;
  };
}

// ---------- 合図の口（受け口）：部屋を作る・入る・offer と answer を受けわたす ----------
// post(path, body) → Promise<json>（play/main.js・tennis_test.html が mine.js の api で作って渡す）
export function makeLink(post) {
  const L = { code: null, side: 0, tok: null, mode: null, peerLook: null, ice: STUN, turn: false, seq: 0, ack: 0, alive: false, peer: null };
  // 席 ID：タブごと（sessionStorage）。管理者が同じアカウントの 2 タブ・2 台で対戦できるように受け口へ送る
  const seat = (() => { try { let s = sessionStorage.getItem('tn.seat'); if (!s) { s = Array.from({ length: 12 }, () => '0123456789abcdef'[Math.floor(Math.random() * 16)]).join(''); sessionStorage.setItem('tn.seat', s); } return s; } catch (e) { return ''; } })();
  // 受け口が古い（テニスの口がまだ無い）と、コードの無い返事や 404 になる → 'old' にして画面に理由を出す
  const need = (j) => { if (!j || j.error || !j.code || !j.tok) throw Object.assign(new Error('old'), { code: (j && j.error) || 'old' }); return j; };
  const took = (j, mode) => { Object.assign(L, { code: j.code, side: j.side, tok: j.tok, mode, peerLook: j.peerLook || null, ice: Array.isArray(j.ice) && j.ice.length ? j.ice : STUN, turn: !!j.turn, alive: true }); return j; };
  L.make = async (mode, look) => took(need(await post('/tennis/make', { mode, look, seat })), mode);
  L.join = async (code, look) => took(need(await post('/tennis/join', { code, look, seat })), 'friend');
  // 1 回の POST：自分の分を置いて、相手の分（ack より新しい物）を受け取る。wait があれば、届くまで受け口で待つ
  L.sync = async (msgs = [], wait = 0) => {
    const j = await post('/tennis/sync', { code: L.code, side: L.side, tok: L.tok, msgs, ack: L.ack, wait });
    if (!j || j.error) throw Object.assign(new Error((j && j.error) || 'net'), { code: (j && j.error) || 'net' });
    if (j.peer) { L.peer = j.peer; if (j.peer.look) L.peerLook = j.peer.look; }
    const got = [];
    for (const m of j.msgs || []) if (m && m.s > L.ack) { L.ack = m.s; got.push(m); }
    return { peer: j.peer || null, msgs: got };
  };
  L.sendSig = (o, wait = 0) => L.sync([{ s: ++L.seq, k: 'sig', ...o }], wait);
  // 相手の合図（kind：'o' offer・'a' answer）を待つ。相手が抜けたら 'bye'、間に合わなければ 'noanswer'
  L.waitSig = async (kind, maxMs = 10 * 60e3, first = null) => {
    const t0 = Date.now();
    let r = first;
    for (;;) {
      if (r) {
        const m = r.msgs.find((q) => q.k === 'sig' && q.t === kind && typeof q.sdp === 'string');
        if (m) return m;
        if (r.peer && r.peer.bye) throw Object.assign(new Error('bye'), { code: 'bye' });
        if (L.onPeer) L.onPeer(r.peer);
      }
      if (!L.alive) throw Object.assign(new Error('stop'), { code: 'stop' });
      if (Date.now() - t0 > maxMs) throw Object.assign(new Error('noanswer'), { code: 'noanswer' });
      r = await L.sync([], WAIT_MS);
    }
  };
  L.leave = async () => {
    const was = L.alive; L.alive = false;
    if (was && L.code && L.tok) { try { await post('/tennis/leave', { code: L.code, side: L.side, tok: L.tok }); } catch (e) { /* 消えなくても 10 分で消える */ } }
  };
  L.stop = () => { L.alive = false; }; // つながった：受け口はもう使わない（部屋は 10 分で消える）
  return L;
}

// ---------- WebRTC：つなぐ（ゲストが offer、ホストが answer）。lag は確かめ用の遅れ [ms, ms] ----------
const gather = (pc, ms = 4000) => new Promise((res) => {
  if (pc.iceGatheringState === 'complete') return res();
  const done = () => { if (pc.iceGatheringState === 'complete') { pc.removeEventListener('icegatheringstatechange', done); res(); } };
  pc.addEventListener('icegatheringstatechange', done); setTimeout(res, ms); // 候補がそろうまで（そろわなくても 4 秒で送る）
});
export async function connectRtc(L, { lag = null, timeoutMs = 15000 } = {}) {
  const pc = new RTCPeerConnection({ iceServers: L.ice });
  const T = { pc, f: null, r: null, onMsg: null, onClose: null, closed: false, heard: Date.now(), sent: 0, recvN: 0, relay: false };
  const fail = (code) => Object.assign(new Error(code), { code });
  let lastR = 0;
  const delay = (sure, fn) => { // 確かめ用の遅れ：速い道は 1 通ずつばらばら、確かな道は順番を保つ
    if (!lag) return fn();
    const d = lag[0] + Math.random() * Math.max(0, lag[1] - lag[0]);
    if (!sure) return setTimeout(fn, d);
    const at = Math.max(Date.now() + d, lastR); lastR = at; setTimeout(fn, at - Date.now());
  };
  T.send = (m, sure) => {
    const ch = sure ? T.r : T.f; if (!ch || ch.readyState !== 'open') return;
    const s = JSON.stringify(m); T.sent += s.length;
    delay(sure, () => { try { if (ch.readyState === 'open') ch.send(s); } catch (e) { /* 閉じた */ } });
  };
  const wire = (ch) => {
    if (ch.label === 'f') T.f = ch; else T.r = ch;
    ch.onmessage = (e) => { T.heard = Date.now(); T.recvN++; let m = null; try { m = JSON.parse(e.data); } catch (er) { return; } if (m && m.k === 'bye') { T.end('bye'); return; } if (T.onMsg) T.onMsg(m); };
    ch.onclose = () => T.end('close');
  };
  T.end = (why) => { if (T.closed) return; T.closed = true; try { pc.close(); } catch (e) { /* もう閉じた */ } if (T.onClose) T.onClose(why); };
  T.close = () => { if (T.closed) return; try { if (T.r && T.r.readyState === 'open') T.r.send(JSON.stringify({ k: 'bye' })); } catch (e) { /* 閉じた */ } T.closed = true; setTimeout(() => { try { pc.close(); } catch (e) { /* もう閉じた */ } }, 200); };
  pc.addEventListener('connectionstatechange', () => { if (pc.connectionState === 'failed' && T.opened) T.end('close'); });
  const opened = new Promise((res, rej) => {
    const check = () => { if (T.f && T.r && T.f.readyState === 'open' && T.r.readyState === 'open') { T.opened = true; res(); } };
    pc.addEventListener('connectionstatechange', () => { if (pc.connectionState === 'failed') rej(fail('ice')); });
    T._check = check;
  });
  opened.catch(() => {}); // 待つ前に失敗しても、下の race で受ける
  const hook = (ch) => { wire(ch); ch.addEventListener('open', () => T._check()); };
  try {
    if (L.side === 1) {
      hook(pc.createDataChannel('f', { ordered: false, maxRetransmits: 0 }));
      hook(pc.createDataChannel('r', { ordered: true }));
      await pc.setLocalDescription(await pc.createOffer());
      await gather(pc);
      const r = await L.sendSig({ t: 'o', sdp: pc.localDescription.sdp }, WAIT_MS);
      const a = await L.waitSig('a', 45000, r);
      await pc.setRemoteDescription({ type: 'answer', sdp: a.sdp });
    } else {
      pc.ondatachannel = (e) => hook(e.channel);
      const o = await L.waitSig('o');
      await pc.setRemoteDescription({ type: 'offer', sdp: o.sdp });
      await pc.setLocalDescription(await pc.createAnswer());
      await gather(pc);
      await L.sendSig({ t: 'a', sdp: pc.localDescription.sdp }, 0);
    }
    if (L.onPeer) L.onPeer({ joined: true });
    let to = 0;
    await Promise.race([opened, new Promise((res, rej) => { to = setTimeout(() => rej(fail('ice')), timeoutMs); })]);
    clearTimeout(to);
  } catch (e) { try { pc.close(); } catch (er) { /* もう閉じた */ } throw e; }
  L.stop();
  try { const st = await pc.getStats(); st.forEach((s) => { if (s.type === 'candidate-pair' && s.nominated && s.state === 'succeeded') { const lc = st.get(s.localCandidateId), rc = st.get(s.remoteCandidateId); if ((lc && lc.candidateType === 'relay') || (rc && rc.candidateType === 'relay')) T.relay = true; } }); } catch (e) { /* 分からなくてもよい */ }
  return T;
}
// 確かめ用：?lag=50-200 → [50, 200]（localhost だけ）
export function lagParam() {
  try {
    if (!/^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname)) return null;
    const q = new URLSearchParams(location.search).get('lag'); if (!q) return null;
    const [a, b] = q.split('-').map(Number); return Number.isFinite(a) ? [a, Number.isFinite(b) ? b : a] : null;
  } catch (e) { return null; }
}

// ---------- 手元の確かめ：受け口のまね（localStorage。tools/webhook/worker.mjs の tennisCore と同じ決まり） ----------
export function localPost() {
  const P = 'tnlocal:', get = (k) => { try { return JSON.parse(localStorage.getItem(P + k) || 'null'); } catch (e) { return null; } };
  const put = (k, v) => localStorage.setItem(P + k, JSON.stringify(v));
  const rnd = (n) => Array.from({ length: n }, () => CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)]).join('');
  const tok = () => Array.from({ length: 32 }, () => '0123456789abcdef'[Math.floor(Math.random() * 16)]).join('');
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  return async (path, b) => {
    await sleep(40 + Math.random() * 40);
    const t = Date.now();
    const side = (code, s, look) => { const k = tok(); put(`${code}:${s}`, { tok: k, at: t, seq: 0, ack: 0, q: [], look: look || null }); return k; };
    if (path === '/tennis/make') {
      if (b.mode === 'random') {
        const q = get('q');
        if (q && get(q.code + ':0') && !get(q.code + ':1') && t - get(q.code + ":0").at < 40000 && q.who !== sessionStorage.getItem('tnwho')) {
          localStorage.removeItem(P + 'q');
          return { code: q.code, side: 1, tok: side(q.code, 1, b.look), peerLook: get(q.code + ':0').look, ice: [] };
        }
      }
      const code = rnd(CODE_LEN); put(code, { at: t, kind: b.mode });
      if (!sessionStorage.getItem('tnwho')) sessionStorage.setItem('tnwho', tok());
      if (b.mode === 'random') put('q', { code, at: t, who: sessionStorage.getItem('tnwho') });
      return { code, side: 0, tok: side(code, 0, b.look), ice: [] };
    }
    if (path === '/tennis/join') {
      const m = get(b.code); if (!m || t - m.at > 600e3) return { error: 'nocode' };
      if (get(b.code + ':1')) return { error: 'full' };
      return { code: b.code, side: 1, tok: side(b.code, 1, b.look), peerLook: (get(b.code + ':0') || {}).look || null, ice: [] };
    }
    const key = `${b.code}:${b.side}`, me = get(key);
    if (!me || me.tok !== b.tok) return { error: 'gone' };
    if (path === '/tennis/leave') { me.bye = true; me.at = t; put(key, me); return { ok: true }; }
    const peer0 = get(`${b.code}:${1 - b.side}`);
    me.q = (me.q || []).filter((m) => m.s > ((peer0 && peer0.ack) || 0));
    for (const m of b.msgs || []) if (m.s > (me.seq || 0)) { me.q.push(m); me.seq = m.s; }
    me.ack = b.ack; me.at = t; put(key, me);
    const reply = () => { const peer = get(`${b.code}:${1 - b.side}`); return { now: Date.now(), peer: peer ? { at: peer.at, look: peer.look || null, bye: !!peer.bye } : null, msgs: peer ? (peer.q || []).filter((m) => m.s > (b.ack || 0)) : [] }; };
    let r = reply();
    for (const end = t + Math.min(WAIT_MS, Number(b.wait) || 0); !r.msgs.length && !(r.peer && r.peer.bye) && Date.now() < end;) { await sleep(250); r = reply(); }
    return r;
  };
}

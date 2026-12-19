// テニスの対戦（ログインした村人みんな）：フレンドコード・ランダムで相手と WebRTC（端末どうしを直接）でつなぐ。
//   合図（offer・answer。ICE の候補は SDP にまとめて入れる＝trickle しない）だけ受け口（tools/webhook/worker.mjs の /tennis/）を通す。
//   つなぐ間だけ、受け口に「届くまで待つ」POST（long-poll）をする。つないだら受け口は使わない（試合中の呼び出しは 0）。
//   試合：打つ側が決める（peerSync）。データチャネルは 2 本：f＝速い道（順番なし・送り直しなし。立ち位置・ping）、r＝確かな道（順番どおり。出来事）。
//   手元の確かめ（localhost の ?net=local）：受け口の代わりに localStorage。?lag=50-200 でデータチャネルにわざと遅れを入れる。
import { stepBall, cloneBall } from './rules.js';

export const CODE_CHARS = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ'; // 0・O・1・I は使わない
export const CODE_LEN = 5;
export const WAIT_MS = 25000; // 受け口で待つ長さ（1 回の POST）
export const SNAP_HZ = 20; // 立ち位置を送る回数（1 秒。30 → 20 で送る量を減らす。球は打った時だけ送る）
export const PROTO = 2; // 合図の形（受け口の TENNIS.proto と同じ。ちがえば「読み込み直して」）
export const RANDOM_WAIT_MS = 165e3; // ランダムで相手を待つ長さ（受け口の tnq は 3 分）
export const PEER_LOST_MS = 4000; // データチャネルで便りがこれより長く無いと「とぎれた」
export const STUN = [{ urls: ['stun:stun.cloudflare.com:3478', 'stun:stun.l.google.com:19302'] }]; // 受け口から ICE が来ない時

const SEAT = Array.from({ length: 12 }, () => '0123456789abcdef'[Math.floor(Math.random() * 16)]).join(''); // このページの席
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

// ---------- 試合のやりとり：打つ側が決める（どちらの端末も同じ） ----------
//   どちらも自分が手前（side 0）の試合を回す。自分の打球・トス・振りは、自分の画面ですぐ決めて送る（自分の操作は遅れ 0）。
//   球はどちらの画面でも、最後の「打った」（打点・速さ・回転）から同じ rules.js の物理で動く。
//   自分のコートに来た球（相手が打った球）の当たり・イン／アウト・点は、受ける側の端末が決めて送る（match.js の mine）。
//   点は番号（n）つきで送り、受けた側は番号の順に入れて、点数表を送った側（決めた側）に合わせる。
export function outMsg(e, M) {
  if (!e || e.remote) return null;
  if (e.type === 'hit' && e.side === 0 && e.ball) return { k: 'hit', b: packBall(e.ball), kind: e.kind, tm: e.timing, g: e.grade, pw: r2(e.power || 1), sv: e.serve ? 1 : 0, ...(e.skill ? { sk: 1 } : {}) }; // sk：ひっさつスマッシュ（相手の画面でも同じ演出）
  if (e.type === 'swing' && e.side === 0) return { k: 'sw', h: e.hand, ty: M.players[0].swing ? M.players[0].swing.type : 'rally' };
  if ((e.type === 'toss' || e.type === 'retoss') && e.side === 0) return { k: e.type };
  if (e.type === 'point') return { k: 'pt', n: M.stats.points[0] + M.stats.points[1], w: e.winner, r: e.reason, sc: { g: [...M.score.games], p: [...M.score.pts], sv: M.score.server } };
  if (e.type === 'fault') return { k: 'flt', r: e.reason };
  return null;
}
// オンライン対戦は 8 分まで（ホストの時計が正）。時間切れの勝ちは、ゲーム数 → 今のゲームのポイント。同じなら -1（次の 1 点で決める）
export const MATCH_MS = 480e3;
// 手元の確かめ用：localhost だけ ?tnclock=秒 で短くできる（本番は 8 分のまま）
export function matchMs() { try { if (/^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname)) { const s = Number(new URLSearchParams(location.search).get('tnclock')); if (s > 0) return s * 1000; } } catch (e) { /* node */ } return MATCH_MS; }
export function timeLeader(sc) { const d = (sc.games[0] - sc.games[1]) || (sc.pts[0] - sc.pts[1]); return d > 0 ? 0 : d < 0 ? 1 : -1; }
// 届いた物を試合に入れる（座標は相手の向き → 180 度まわす）。点数が決めた側とずれていたら合わせて true
export function applyMsg(M, m, age = 0) {
  if (!m || typeof m !== 'object') return false;
  if (m.k === 'hit' && m.b && m.b.p && m.b.v) M.remoteHit(flipBall(m.b), { kind: m.kind, timing: m.tm, grade: m.g, power: m.pw, serve: !!m.sv, skill: m.sk === 1 }, age);
  else if (m.k === 'sw') M.remoteSwing(m.h, m.ty);
  else if (m.k === 'toss') M.remoteToss();
  else if (m.k === 'retoss') M.remoteRetoss();
  else if (m.k === 'flt') M.fault(String(m.r || 'フォルト'), true);
  else if (m.k === 'pt') {
    const n = M.stats.points[0] + M.stats.points[1];
    if (Number.isInteger(m.n) && m.n <= n) return false; // もう入れた点（同じ番号は 2 回入れない）
    if (M.phase === 'point' && M.pointWinner == null) M.setupServe(); // フォルトのあとの間：こちらがまだ次のサーブ前でも入れる
    M.point(m.w === 0 ? 1 : 0, String(m.r || ''), true);
    const sc = m.sc, S = M.score;
    if (sc && Array.isArray(sc.g) && Array.isArray(sc.p) && (S.games[0] !== sc.g[1] || S.games[1] !== sc.g[0] || S.pts[0] !== sc.p[1] || S.pts[1] !== sc.p[0] || S.server !== (sc.sv === 0 ? 1 : 0))) {
      S.games = [sc.g[1] | 0, sc.g[0] | 0]; S.pts = [sc.p[1] | 0, sc.p[0] | 0]; S.server = sc.sv === 0 ? 1 : 0; return true;
    }
  }
  return false;
}
// send(m, sure)：sure は確かな道（r）、そうでなければ速い道（f）。now()：壁の時計（秒）
export function peerSync(M, send, now = () => performance.now() / 1000) {
  const S = { rtt: 0.06, rttN: 0, buf: [], acc: 0, pingAcc: 0.4, gaps: [], lastSt: 0, fixes: 0, delay: 0.075 }; // 相手は 75ms 前の所（送る間隔 50ms の 1.5 倍。1 通落ちても補間できる）
  S.after = (events) => { for (const e of events) { const m = outMsg(e, M); if (m) send(m, true); } };
  S.recv = (m) => {
    if (!m || typeof m !== 'object') return null;
    const w = now();
    if (m.k === 'pi') { send({ k: 'po', c: m.c }, false); return null; }
    if (m.k === 'po') { const v = w - m.c; if (v >= 0 && v < 5) S.rtt = S.rttN++ ? S.rtt * 0.8 + v * 0.2 : v; return null; }
    if (m.k === 'st') {
      if (S.lastSt) { S.gaps.push(w - S.lastSt); if (S.gaps.length > 60) S.gaps.shift(); }
      S.lastSt = w;
      S.buf.push({ w, x: -num(m.x, 40), z: -num(m.z, 40), yaw: num(m.y, 4) + Math.PI, run: num(m.r, 3) });
      while (S.buf.length > 2 && S.buf[1].w < w - 1) S.buf.shift();
      return null;
    }
    if (applyMsg(M, m, clamp(S.rtt / 2, 0, 0.3))) S.fixes++; // 届くまでの片道ぶん、球を先へ進める
    return m.k === 'pt' || m.k === 'flt' ? 'score' : m.k === 'hit' ? 'hit' : null;
  };
  S.gap = () => (S.gaps.length ? S.gaps.reduce((a, b) => a + b, 0) / S.gaps.length : 0);
  // 毎フレーム：自分の立ち位置（1 秒 20 回）と ping を送る。相手は 75ms 前の所を、届いた 2 つの間でなめらかに
  S.tick = (dt) => {
    S.acc += dt; S.pingAcc += dt;
    const me = M.players[0];
    if (S.acc >= 1 / SNAP_HZ) { S.acc = Math.min(S.acc - 1 / SNAP_HZ, 1 / SNAP_HZ); send({ k: 'st', x: r2(me.x), z: r2(me.z), y: r2(wrapA(me.yaw)), r: r2(me.run) }, false); }
    if (S.pingAcc >= 0.5) { S.pingAcc = 0; send({ k: 'pi', c: now() }, false); }
    const B = S.buf, p = M.players[1]; if (!B.length) return;
    const t = now() - S.delay;
    let q;
    if (t <= B[0].w) q = B[0];
    else if (t >= B[B.length - 1].w) { // まだ来ていない：最後の 2 つの速さで少しだけ先へ（0.1 秒まで）
      const a = B[B.length - 2], b = B[B.length - 1], k = a && b.w - a.w > 1e-3 ? Math.min(t - b.w, 0.1) / (b.w - a.w) : 0;
      q = a ? { x: b.x + (b.x - a.x) * k, z: b.z + (b.z - a.z) * k, yaw: b.yaw, run: b.run } : b;
    } else { let i = B.length - 1; while (i > 0 && B[i - 1].w > t) i--; const a = B[i - 1], b = B[i], k = (t - a.w) / Math.max(1e-6, b.w - a.w); q = { x: a.x + (b.x - a.x) * k, z: a.z + (b.z - a.z) * k, yaw: a.yaw + wrapA(b.yaw - a.yaw) * k, run: b.run }; }
    p.x = q.x; p.z = q.z; p.yaw = q.yaw; p.run = q.run; p.auto = null;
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
  // 席 ID：ページを開くごと（タブを複製すると sessionStorage も写されて同じ席になるので、保存しない）。管理者が同じアカウントの 2 タブ・2 台で対戦できるように受け口へ送る
  const seat = SEAT;
  // 受け口が古い（テニスの口がまだ無い）と、コードの無い返事や 404 になる → 'old' にして画面に理由を出す
  const need = (j) => { if (!j || j.error || !j.code || !j.tok) throw Object.assign(new Error('old'), { code: (j && j.error) || 'old' }); if (j.proto !== PROTO) throw Object.assign(new Error('old'), { code: 'old' }); return j; }; // 受け口の合図の形がちがう（受け口が古い）
  L.stage = ''; L.gotSig = false; L.t1 = 0; L.pc = null; // 管理者の表示用：合図の段階
  const took = (j, mode) => { Object.assign(L, { code: j.code, side: j.side, tok: j.tok, mode, peerLook: j.peerLook || null, ice: Array.isArray(j.ice) && j.ice.length ? j.ice : STUN, turn: !!j.turn, turnMsg: j.turnMsg || '', refreshMs: Number(j.refreshMs) || 0, gv: typeof j.gv === 'string' ? j.gv : '', alive: true }); return j; };
  L.make = async (mode, look) => { L.look = look; return took(need(await post('/tennis/make', { mode, look, seat })), mode); };
  L.join = async (code, look) => { L.look = look; return took(need(await post('/tennis/join', { code, look, seat })), 'friend'); };
  // 1 回の POST：自分の sdp（ゲストは offer・ホストは answer）を置いて、相手の sdp を受け取る。wait があれば、届くまで受け口で待つ（待つ間、受け口は書かない）
  L.sync = async (sdp = null, wait = 0, until = '') => {
    if (sdp && L.side === 1) L.sentOffer = true;
    const j = await post('/tennis/sync', { proto: PROTO, code: L.code, side: L.side, tok: L.tok, gv: L.gv, ...(sdp ? { sdp, look: L.look || null, seat } : { seat }), wait, ...(until ? { until } : {}) });
    if (!j || j.error) throw Object.assign(new Error((j && j.error) || 'net'), { code: (j && j.error) || 'net' });
    if (j.peer) { L.peer = j.peer; if (j.peer.look) L.peerLook = j.peer.look; }
    return { peer: j.peer || null, sdp: j.peer && typeof j.peer.sdp === 'string' ? j.peer.sdp : null };
  };
  L.sendSig = (o, wait = 0) => L.sync(o.sdp, wait);
  // 相手の sdp を待つ。相手が抜けたら 'bye'、間に合わなければ 'noanswer'（ランダムでだれも来ない時は 'nobody'）
  L.waitSig = async (kind, maxMs = 10 * 60e3, first = null) => {
    const t0 = Date.now();
    let r = first;
    for (;;) {
      if (r) {
        if (r.sdp) return { t: kind, sdp: r.sdp };
        if (r.peer && r.peer.bye) throw Object.assign(new Error('bye'), { code: 'bye' });
      }
      if (!L.alive) throw Object.assign(new Error('stop'), { code: 'stop' });
      if (Date.now() - t0 > maxMs) { const c = kind === 'o' && L.mode === 'random' ? 'nobody' : 'noanswer'; throw Object.assign(new Error(c), { code: c }); }
      r = await L.sync(null, Math.min(WAIT_MS, Math.max(1000, maxMs - (Date.now() - t0))));
    }
  };
  L.leave = async () => {
    const was = L.alive; L.alive = false;
    // ゲストが offer を置く前なら、ホストはまだ知らないので伝えない（ホストの部屋はそのまま待てる）
    if (was && L.code && L.tok && (L.side === 0 || L.sentOffer)) { try { await post('/tennis/leave', { code: L.code, side: L.side, tok: L.tok, gv: L.gv }); } catch (e) { /* 消えなくても 10 分で消える */ } }
  };
  // 大会の試合（12/19）：始まった後に抜ける → 受け口が抜けた方の負けにする。quit はボタン、bye はページを閉じた時（sendBeacon。返事は読めない）
  const lb = () => ({ proto: PROTO, code: L.code, side: L.side, tok: L.tok, gv: L.gv });
  L.quit = () => Promise.resolve(post('/tennis/leave', lb())).catch(() => null);
  L.bye = () => { try { if (post.beacon && post.beacon('/tennis/leave', lb())) return; } catch (e) { /* 送れなければ下で */ } L.quit(); };
  L.lost = () => Promise.resolve(post('/tennis/lost', lb())).catch(() => null); // 相手と切れた（相手から 60 秒何も来なければ相手の負け）
  // 中継（TURN）の資格の出し直し（試合中 8 分ごと。資格は 10 分で切れる）：新しい ICE サーバーに差し替える。中継が止まった・失敗した時はそのまま
  L.refreshIce = async (pc) => {
    try { const j = await post('/tennis/ice', { proto: PROTO, code: L.code, side: L.side, tok: L.tok, gv: L.gv }); if (j && j.turn && Array.isArray(j.ice) && pc && pc.signalingState !== 'closed') { pc.setConfiguration({ ...pc.getConfiguration(), iceServers: j.ice }); L.ice = j.ice; return true; } } catch (e) { /* 次の回に */ }
    return false;
  };
  L.result = (b) => Promise.resolve(post('/tennis/result', { proto: PROTO, code: L.code, side: L.side, tok: L.tok, gv: L.gv, ...b })).catch(() => null); // 試合の結果（ランキング）
  L.rpup = (z, meta) => Promise.resolve(post('/tennis/rpup', { proto: PROTO, code: L.code, side: L.side, tok: L.tok, gv: L.gv, z, meta })).catch(() => null); // 上位 3 人の記録を預ける
  L.started = () => Promise.resolve(post('/tennis/start', { proto: PROTO, code: L.code, side: L.side, tok: L.tok })).catch(() => null); // 試合が始まった（受け口で 2 人のスタミナを 1 回だけ減らす）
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
  const T = { pc, f: null, r: null, onMsg: null, onClose: null, closed: false, heard: Date.now(), sent: 0, recvN: 0, relay: false, kind: '?' };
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
  L.pc = pc;
  try {
    if (L.side === 1) {
      L.t1 = Date.now(); L.stage = 'offer 作る';
      hook(pc.createDataChannel('f', { ordered: false, maxRetransmits: 0 }));
      hook(pc.createDataChannel('r', { ordered: true }));
      await pc.setLocalDescription(await pc.createOffer());
      await gather(pc);
      L.stage = 'offer 送った';
      const r = await L.sendSig({ t: 'o', sdp: pc.localDescription.sdp }, WAIT_MS);
      const a = await L.waitSig('a', 45000, r);
      L.gotSig = true; L.stage = 'answer 受けた';
      await pc.setRemoteDescription({ type: 'answer', sdp: a.sdp });
    } else {
      L.stage = '相手を待つ';
      pc.ondatachannel = (e) => hook(e.channel);
      const o = await L.waitSig('o', L.mode === 'random' ? RANDOM_WAIT_MS : 10 * 60e3); // ランダムは待つ部屋が 3 分で見えなくなるので、それまで
      L.t1 = Date.now(); L.gotSig = true; L.stage = 'offer 受けた';
      if (L.onPeer) L.onPeer({ joined: true });
      await pc.setRemoteDescription({ type: 'offer', sdp: o.sdp });
      await pc.setLocalDescription(await pc.createAnswer());
      await gather(pc);
      await L.sendSig({ t: 'a', sdp: pc.localDescription.sdp }, 0);
      L.stage = 'answer 送った';
    }
    if (L.onPeer) L.onPeer({ joined: true });
    let to = 0, watch = true;
    // 合図のあと 3 秒でつながらなければ、相手が「キャンセル」したかを受け口で見る（読むだけ。ふつうは 1 秒もかからずつながるので呼ばない）
    const bye = new Promise((res, rej) => { setTimeout(async () => { while (watch && L.alive) { try { const r = await L.sync(null, WAIT_MS, 'bye'); if (watch && r.peer && r.peer.bye) return rej(fail('bye')); } catch (e) { return; } } }, 3000); });
    bye.catch(() => {});
    try { await Promise.race([opened, bye, new Promise((res, rej) => { to = setTimeout(() => rej(fail('ice')), timeoutMs); })]); } finally { watch = false; clearTimeout(to); }
  } catch (e) { try { pc.close(); } catch (er) { /* もう閉じた */ } throw e; }
  L.stop();
  T.heard = Date.now(); // つながった時から数える（ホストが相手を長く待っていても、始めてすぐ「とぎれた」にしない）
  try { const st = await pc.getStats(); st.forEach((s) => { if (s.type === 'candidate-pair' && s.nominated && s.state === 'succeeded') { const lc = st.get(s.localCandidateId), rc = st.get(s.remoteCandidateId); const ty = [lc && lc.candidateType, rc && rc.candidateType]; if (ty.includes('relay')) T.relay = true; T.kind = ty.includes('relay') ? '中継' : ty[0] === 'host' && ty[1] === 'host' ? 'ローカル' : '直接'; } }); } catch (e) { /* 分からなくてもよい */ }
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
    const open = (r) => r && !r.g && !r.bye && t - r.at < 600e3;
    const join = (code, r) => ({ code, side: 1, tok: r.t1, peerLook: r.h || null, ice: [], proto: PROTO }); // 書かない（席は offer を置いた時に取る）
    if (path === '/tennis/make') {
      if (b.mode === 'random') {
        const q = get('q'), r = q && get(q.code);
        if (open(r) && t - r.at < 170e3 && q.seat !== b.seat) return join(q.code, r);
      }
      const code = rnd(CODE_LEN); put(code, { at: t, kind: b.mode, seat: b.seat, t0: tok(), t1: tok(), h: b.look || null, g: null, o: null, a: null, bye: 0 });
      if (b.mode === 'random') put('q', { code, at: t, seat: b.seat });
      return { code, side: 0, tok: get(code).t0, ice: [], proto: PROTO };
    }
    if (path === '/tennis/join') {
      const r = get(b.code); if (!r || r.kind !== 'friend' || r.bye || t - r.at > 600e3) return { error: 'nocode' };
      if (r.g) return { error: 'full' };
      return join(b.code, r);
    }
    if (path === '/tennis/lobby') { let n = 0; for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (k && /^tnlocal:[A-Z0-9]{5}$/.test(k)) { const x = get(k.slice(P.length)); if (x && !x.g && !x.bye && t - x.at < 600e3) n++; } } return { waiting: n, st: 5, max: 5, next: 0 }; }
    if (path === '/tennis/start') return { ok: true };
    if (path === '/tennis/result') return b.side === 0 ? { rc: 'local' } : { ok: true, rated: true, d: 16, up: [false, false] }; // 端末だけで確かめる時のランキング
    if (path === '/tennis/rpup') return { ok: true, parts: 1 };
    if (path === '/tennis/rank') return { top: [{ rk: 1, nm: 'いちばんの人のながい名前', r: 1100, g: 9, w: 8 }, { rk: 2, nm: 'admin', r: 1040, g: 5, w: 3 }, { rk: 3, nm: 'むらびと', r: 1016, g: 2, w: 1 }, { rk: 4, nm: 'さんかく', r: 984, g: 3, w: 1 }], me: { rk: 2, nm: 'admin', r: 1040, g: 5, w: 3 }, n: 4, staff: true };
    if (path === '/tennis/rp') return { error: 'none' };
    if (path === '/tennis/cup') { // 大会の申し込み（端末だけで確かめる時。見本の 3 人＋自分）
      let me = !!get('cup'); if (b.act === 'join') me = true; else if (b.act === 'leave') me = false; put('cup', me);
      const list = [{ nm: 'いちばんの人のながい名前ながい名前', skin: 12 }, { nm: 'むらびと', skin: 30 }, { nm: 'さんかく', skin: 55 }, ...(me ? [{ nm: 'admin', skin: 7 }] : [])];
      return { ok: true, in: me, n: list.length, list, staff: true };
    }
    if (path === '/tennis/lg') { // テニス大会の順位（端末だけで確かめる時の見本。?lgphase=end で終わった後）
      const ph = new URLSearchParams(location.search).get('lgphase') || 'open';
      const nms = ['いちばんの人のながい名前ながい名前', 'むらびと', 'さんかく', 'しかく', 'まる', 'ほし'], top = nms.map((nm, i) => ({ rk: i + 1, k: '', nm, p: 47 - i * 7, n: 12 - i, w: 8 - i }));
      return { on: false, no: 1, days: ['2026-12-19', '2026-12-20'], from: '10:00', to: '22:00', open: ph === 'open', phase: ph, free: ph === 'open', pt: { win: 5, lose: 2, upset: 2, upsetGap: 100, pairPerDay: 3 }, top, me: { rk: 2, k: '', nm: 'admin', p: 40, n: 11, w: 7 }, n: top.length, staff: true };
    }
    if (path === '/tennis/ice') return { ice: [], turn: false };
    if (b.proto !== PROTO) return { error: 'reload' };
    let r = get(b.code);
    if (!r || b.tok !== (b.side ? r.t1 : r.t0)) return { error: 'gone' };
    if (path === '/tennis/leave') { r.bye |= 1 << b.side; put(b.code, r); return { ok: true }; }
    if (b.side === 1) {
      if (r.g && r.g.seat !== b.seat) return { error: 'full' };
      if (b.sdp && !r.o) { r.o = b.sdp; r.g = { seat: b.seat, look: b.look || null }; put(b.code, r); }
    } else if (b.sdp && !r.a) { r.a = b.sdp; put(b.code, r); }
    const peerOf = (x) => (b.side === 0 ? { look: (x.g && x.g.look) || null, sdp: x.o, bye: !!(x.bye & 2) } : { look: x.h || null, sdp: x.a, bye: !!(x.bye & 1) });
    const done = b.until === 'bye' ? (x) => x.bye : (x) => x.sdp || x.bye;
    let p = peerOf(r);
    for (const end = t + Math.min(WAIT_MS, Number(b.wait) || 0); !done(p) && Date.now() < end;) { await sleep(250); r = get(b.code); if (!r) return { error: 'gone' }; p = peerOf(r); }
    return { now: Date.now(), peer: p };
  };
}

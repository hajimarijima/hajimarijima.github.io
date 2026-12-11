// テニスの対戦（ためし・管理者だけ）：フレンドコード・ランダムで相手とつなぐ。
//   通信は受け口（tools/webhook/worker.mjs の /tennis/）に短い間隔で POST するだけ（WebSocket は使わない）。
//   送る物：自分の立ち位置（x・z・向き・走り）と、出来事（振った・打った球の形・トス・点・フォルト）。球の計算は打った側が決め、相手は受け取って再生する。
//   1 回の POST で「自分の分を置く＋相手の分を受け取る」。出来事は番号（s）をつけ、相手が受け取った番号（ack）まで受け口に残す（取りこぼさない）。
//   手元の確かめ（localhost の ?net=local）：受け口の代わりに localStorage で同じ動きをする（同じブラウザの 2 つのタブで対戦できる）。
export const CODE_CHARS = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ'; // 0・O・1・I は使わない
export const CODE_LEN = 5;
export const RATE = { play: 250, pause: 600, lobby: 1500 }; // POST の間（ミリ秒）：打ち合い中・点のあと・待っている間
export const PEER_LOST_MS = 12000; // 相手の便りがこれより長く無いと「とぎれた」

export const okCode = (c) => typeof c === 'string' && c.length === CODE_LEN && [...c].every((ch) => CODE_CHARS.includes(ch));
export function normCode(s) { return [...String(s || '').toUpperCase()].filter((ch) => CODE_CHARS.includes(ch)).join('').slice(0, CODE_LEN); }

// 向きを相手の側に直す（コートのまん中で 180 度まわす）
const r2 = (x) => Math.round(x * 100) / 100;
export const flipBall = (b) => ({ p: { x: -b.p.x, y: b.p.y, z: -b.p.z }, v: { x: -b.v.x, y: b.v.y, z: -b.v.z }, spin: { top: b.spin.top, side: b.spin.side }, rolling: !!b.rolling });
export const packBall = (b) => ({ p: { x: r2(b.p.x), y: r2(b.p.y), z: r2(b.p.z) }, v: { x: Math.round(b.v.x * 1000) / 1000, y: Math.round(b.v.y * 1000) / 1000, z: Math.round(b.v.z * 1000) / 1000 }, spin: { top: Math.round(b.spin.top * 1000) / 1000, side: Math.round(b.spin.side * 1000) / 1000 } });

// 試合の出来事 → 送る物（自分＝ side 0 の分だけ。座標は自分の向きのまま。受けた側が 180 度まわす）
export function outMsg(e, M) {
  if (!e || e.remote) return null;
  if (e.type === 'hit' && e.side === 0 && e.ball) return { k: 'hit', b: packBall(e.ball), kind: e.kind, tm: e.timing, g: e.grade, pw: Math.round((e.power || 1) * 100) / 100, sv: e.serve ? 1 : 0 };
  if (e.type === 'swing' && e.side === 0) return { k: 'sw', h: e.hand, ty: M.players[0].swing ? M.players[0].swing.type : 'rally' };
  if ((e.type === 'toss' || e.type === 'retoss') && e.side === 0) return { k: e.type };
  if (e.type === 'point') return { k: 'pt', w: e.winner, r: e.reason, sc: { g: [...M.score.games], p: [...M.score.pts], sv: M.score.server } };
  if (e.type === 'fault') return { k: 'flt', r: e.reason };
  return null;
}
// 届いた物を試合に入れる（match.js の remote〜）。点の数が判定した側とずれていたら合わせて true
export function applyMsg(M, m, age = 0) {
  if (!m || typeof m !== 'object') return false;
  if (m.k === 'hit' && m.b && m.b.p && m.b.v) M.remoteHit(flipBall({ spin: { top: 0, side: 0 }, ...m.b }), { kind: m.kind, timing: m.tm, grade: m.g, power: m.pw, serve: !!m.sv }, age);
  else if (m.k === 'sw') M.remoteSwing(m.h, m.ty);
  else if (m.k === 'toss') M.remoteToss();
  else if (m.k === 'retoss') M.remoteRetoss();
  else if (m.k === 'flt') M.fault(String(m.r || 'フォルト'), true);
  else if (m.k === 'pt') {
    M.point(m.w === 0 ? 1 : 0, String(m.r || ''), true);
    const sc = m.sc, S = M.score;
    if (sc && Array.isArray(sc.g) && Array.isArray(sc.p) && (S.games[0] !== sc.g[1] || S.games[1] !== sc.g[0] || S.pts[0] !== sc.p[1] || S.pts[1] !== sc.p[0])) {
      S.games = [sc.g[1] | 0, sc.g[0] | 0]; S.pts = [sc.p[1] | 0, sc.p[0] | 0]; S.server = sc.sv === 0 ? 1 : 0; return true;
    }
  }
  return false;
}

// post(path, body) → Promise<json>（受け口へ。play/main.js・tennis_test.html が mine.js の api で作って渡す）
export function makeLink(post) {
  const L = {
    code: null, side: 0, tok: null, mode: null, peer: null, peerAt: 0, peerLook: null, rtt: 150, rate: RATE.lobby, alive: false,
    st: null, onMsg: null, onPeer: null, onError: null,
    seq: 0, out: [], ack: 0, busy: false, timer: 0, lastOk: Date.now(), gone: false,
  };
  const now = () => Date.now();
  async function call(path, body) { const t0 = now(); const j = await post(path, body); L.rtt = L.rtt * 0.7 + (now() - t0) * 0.3; return j; }
  // 受け口が古い（テニスの口がまだ無い）と、コードの無い返事や 404 になる → 'old' にして画面に理由を出す
  // 席 ID：タブごと（sessionStorage）。管理者が同じアカウントの 2 タブ・2 台で対戦できるように受け口へ送る
  const seat = (() => { try { let s = sessionStorage.getItem('tn.seat'); if (!s) { s = Array.from({ length: 12 }, () => '0123456789abcdef'[Math.floor(Math.random() * 16)]).join(''); sessionStorage.setItem('tn.seat', s); } return s; } catch (e) { return ''; } })();
  const need = (j) => { if (!j || j.error || !j.code || !j.tok) throw Object.assign(new Error('old'), { code: (j && j.error) || 'old' }); return j; };
  async function make(mode, look) { const j = need(await call('/tennis/make', { mode, look, seat })); Object.assign(L, { code: j.code, side: j.side, tok: j.tok, mode, peerLook: j.peerLook || null }); start(); return j; }
  async function join(code, look) { const j = need(await call('/tennis/join', { code, look, seat })); Object.assign(L, { code: j.code, side: j.side, tok: j.tok, mode: 'friend', peerLook: j.peerLook || null }); start(); return j; }
  function start() { L.alive = true; L.lastOk = now(); tick(); }
  async function tick() {
    clearTimeout(L.timer); L.timer = 0;
    if (!L.alive) return;
    if (L.busy) { L.again = true; return; }
    L.busy = true;
    const t = now(), msgs = L.out.map((m) => ({ ...m, d: Math.round(t - m.t0 + L.rtt / 2) })).map(({ t0, ...m }) => m);
    try {
      const j = await call('/tennis/sync', { code: L.code, side: L.side, tok: L.tok, st: L.st, msgs, ack: L.ack });
      L.lastOk = now();
      if (j.error) throw Object.assign(new Error(j.error), { code: j.error });
      const sent = msgs.length ? msgs[msgs.length - 1].s : 0; L.out = L.out.filter((m) => m.s > sent);
      if (j.peer) {
        L.peer = j.peer; if (j.peer.look) L.peerLook = j.peer.look;
        if (j.peer.at) L.peerAt = now() - Math.max(0, (j.now || 0) - j.peer.at);
      }
      if (L.onPeer) L.onPeer(L.peer);
      for (const m of j.msgs || []) {
        if (!(m.s > L.ack)) continue; L.ack = m.s;
        const age = Math.max(0, ((j.now || 0) - (m.at || j.now || 0)) + L.rtt / 2) / 1000;
        if (L.onMsg) L.onMsg(m, age);
      }
    } catch (e) {
      if (e && (e.code === 'gone' || e.code === 410 || e.code === 'long')) { L.alive = false; L.busy = false; if (L.onError) L.onError(e); return; }
      if (now() - L.lastOk > PEER_LOST_MS && L.onError) { L.alive = false; L.busy = false; L.onError(Object.assign(new Error('net'), { code: 'net' })); return; }
    }
    L.busy = false;
    if (!L.alive) return;
    if (L.again) { L.again = false; L.timer = setTimeout(tick, 30); return; }
    L.timer = setTimeout(tick, L.rate);
  }
  // 出来事を送る（すぐに送る。送っている途中なら、終わってすぐ）
  function send(m) { L.out.push({ ...m, s: ++L.seq, t0: now() }); if (L.out.length > 30) L.out.splice(0, L.out.length - 30); if (L.alive) { if (L.busy) L.again = true; else tick(); } }
  async function leave() {
    const was = L.alive; L.alive = false; clearTimeout(L.timer);
    if (was && L.code && L.tok) { try { await post('/tennis/leave', { code: L.code, side: L.side, tok: L.tok }); } catch (e) { /* 消えなくても 10 分で消える */ } }
  }
  const peerLost = () => L.peer && L.peerAt && now() - L.peerAt > PEER_LOST_MS;
  return Object.assign(L, { make, join, send, leave, tick, peerLost });
}

// ---------- 手元の確かめ：受け口のまね（localStorage。tools/webhook/worker.mjs の tennisCore と同じ決まり） ----------
export function localPost() {
  const P = 'tnlocal:', get = (k) => { try { return JSON.parse(localStorage.getItem(P + k) || 'null'); } catch (e) { return null; } };
  const put = (k, v) => localStorage.setItem(P + k, JSON.stringify(v));
  const rnd = (n) => Array.from({ length: n }, () => CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)]).join('');
  const tok = () => Array.from({ length: 32 }, () => '0123456789abcdef'[Math.floor(Math.random() * 16)]).join('');
  // 通信の遅れのまね。確かめ用に ?lag=300-800 で、その間の遅れ（ms）をわざと入れる
  const lagQ = (typeof location !== 'undefined' && new URLSearchParams(location.search).get('lag')) || '';
  const [lag0, lag1] = lagQ ? lagQ.split('-').map(Number).concat([NaN]).slice(0, 2).map((v, i, a) => (Number.isFinite(v) ? v : a[0] || 0)) : [0, 0];
  const wait = () => new Promise((r) => setTimeout(r, 40 + Math.random() * 40 + (lag0 + Math.random() * Math.max(0, lag1 - lag0)) / 2));
  return async (path, b) => {
    await wait();
    const t = Date.now();
    const side = (code, s, look) => { const k = tok(); put(`${code}:${s}`, { tok: k, at: t, seq: 0, ack: 0, q: [], look: look || null }); return k; };
    if (path === '/tennis/make') {
      if (b.mode === 'random') {
        const q = get('q');
        if (q && get(q.code + ':0') && !get(q.code + ':1') && t - get(q.code + ':0').at < 25000 && q.who !== sessionStorage.getItem('tnwho')) {
          localStorage.removeItem(P + 'q');
          return { code: q.code, side: 1, tok: side(q.code, 1, b.look), peerLook: get(q.code + ':0').look };
        }
      }
      const code = rnd(CODE_LEN); put(code, { at: t, kind: b.mode });
      if (!sessionStorage.getItem('tnwho')) sessionStorage.setItem('tnwho', tok());
      if (b.mode === 'random') put('q', { code, at: t, who: sessionStorage.getItem('tnwho') });
      return { code, side: 0, tok: side(code, 0, b.look) };
    }
    if (path === '/tennis/join') {
      const m = get(b.code); if (!m || t - m.at > 600e3) throw Object.assign(new Error('nocode'), { code: 'nocode' });
      if (get(b.code + ':1')) throw Object.assign(new Error('full'), { code: 'full' });
      return { code: b.code, side: 1, tok: side(b.code, 1, b.look), peerLook: (get(b.code + ':0') || {}).look || null };
    }
    const me = get(`${b.code}:${b.side}`);
    if (!me || me.tok !== b.tok) return { error: 'gone' };
    if (path === '/tennis/leave') { me.bye = true; me.at = t; put(`${b.code}:${b.side}`, me); return { ok: true }; }
    const peer = get(`${b.code}:${1 - b.side}`);
    me.q = (me.q || []).filter((m) => m.s > ((peer && peer.ack) || 0));
    for (const m of b.msgs || []) if (m.s > (me.seq || 0)) { me.q.push({ ...m, at: t - Math.min(2000, m.d || 0) }); me.seq = m.s; }
    me.st = b.st; me.ack = b.ack; me.at = t; put(`${b.code}:${b.side}`, me);
    return { now: t, peer: peer ? { st: peer.st || null, at: peer.at, look: peer.look || null, bye: !!peer.bye } : null, msgs: peer ? (peer.q || []).filter((m) => m.s > (b.ack || 0)) : [] };
  };
}

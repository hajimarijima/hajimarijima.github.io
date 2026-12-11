// テニス：オンライン対戦の見返し（リプレイ）。端末の中（IndexedDB）だけに置く。受け口・D1 には送らない
//   記録：試合の時計（M.t）で 20 回／秒、2 人の位置・向き・走り・球・場面を Float32Array に。振り（swing）と点数は変わった時だけ。
//   大きさ：8 分で 約 0.6 MB（9600 コマ × 17 数 × 4 バイト）。直近 RP_KEEP 試合だけ残す（古い物から消す）
//   再生：replayState(r, t) が、その時刻の「試合の形」（game.js が絵にする M と同じ形）を作る。コマの間は線でつなぐ
export const RP_HZ = 20;
export const RP_F = 17;
export const RP_KEEP = 5;
const PH = ['serve', 'rally', 'point', 'over'];
const r3 = (x) => Math.round(x * 1000) / 1000;

export function makeRecorder() {
  const R = { buf: [], sw: [], sc: [], last: -1, cur: [null, null], t0: null };
  R.sample = (M) => {
    if (!M) return;
    if (R.t0 == null) R.t0 = M.t;
    const t = M.t - R.t0;
    // 振り：始まりで 1 つ作り、当たった所（contact）は振りの間に書き足す。終わった時刻も
    for (let i = 0; i < 2; i++) {
      const sw = M.players[i].swing, c = R.cur[i];
      if (sw && (!c || c.ref !== sw)) { const s = { i, t0: r3(sw.t0 - R.t0), hand: sw.hand || 'fore', jump: sw.jump ? 1 : 0, hit: 0, contact: 0.5, t1: null }; R.sw.push(s); R.cur[i] = { ref: sw, s }; }
      else if (!sw && c) { c.s.t1 = r3(t); R.cur[i] = null; }
      if (sw && R.cur[i]) { R.cur[i].s.hit = sw.hit ? 1 : 0; if (sw.hit && typeof sw.contact === 'number') R.cur[i].s.contact = r3(sw.contact); }
    }
    const S = M.score, lc = R.sc[R.sc.length - 1];
    if (!lc || lc.g[0] !== S.games[0] || lc.g[1] !== S.games[1] || lc.p[0] !== S.pts[0] || lc.p[1] !== S.pts[1] || lc.sv !== S.server) R.sc.push({ t: r3(t), g: [...S.games], p: [...S.pts], sv: S.server });
    if (R.last >= 0 && t - R.last < 1 / RP_HZ - 1e-6) return;
    R.last = R.last < 0 ? t : R.last + 1 / RP_HZ;
    const P = M.players, b = M.ball.p;
    R.buf.push(t, P[0].x, P[0].z, P[0].yaw, P[0].run || 0, P[1].x, P[1].z, P[1].yaw, P[1].run || 0, b.x, b.y, b.z, Math.max(0, PH.indexOf(M.phase)), M.toss ? 1 : 0, M.held ? 1 : 0, M.live ? 1 : 0, S.server);
  };
  R.frames = () => R.buf.length / RP_F;
  R.finish = (meta = {}) => { for (const c of R.cur) if (c) c.s.t1 = R.buf.length ? R.buf[R.buf.length - RP_F] : 0; const d = Float32Array.from(R.buf); return { ...meta, v: 1, dur: d.length ? d[d.length - RP_F] : 0, d, sw: R.sw, sc: R.sc }; };
  return R;
}

// 再生：時刻 t の形（game.js の M と同じ読み方ができる物）
export function replayState(r, t) {
  const d = r.d, n = Math.floor(d.length / RP_F);
  if (!n) return null;
  t = Math.max(0, Math.min(r.dur, t));
  let lo = 0, hi = n - 1;
  while (lo < hi) { const m = (lo + hi + 1) >> 1; if (d[m * RP_F] <= t) lo = m; else hi = m - 1; }
  const a = lo * RP_F, b = Math.min(n - 1, lo + 1) * RP_F, ta = d[a], tb = d[b], k = tb > ta ? Math.max(0, Math.min(1, (t - ta) / (tb - ta))) : 0;
  const L = (j) => d[a + j] + (d[b + j] - d[a + j]) * k;
  const LA = (j) => { let x = d[b + j] - d[a + j]; while (x > Math.PI) x -= 2 * Math.PI; while (x < -Math.PI) x += 2 * Math.PI; return d[a + j] + x * k; }; // 向きは近い回り方で
  const swingOf = (i) => { for (let q = r.sw.length - 1; q >= 0; q--) { const s = r.sw[q]; if (s.i === i && s.t0 <= t && (s.t1 == null || t < s.t1)) return { t0: s.t0, type: 'rally', hand: s.hand, jump: !!s.jump, hit: !!s.hit && t >= s.t0, contact: s.contact }; } return null; };
  let sc = r.sc[0] || { g: [0, 0], p: [0, 0], sv: 0 }; for (const s of r.sc) { if (s.t <= t) sc = s; else break; }
  const dt = tb > ta ? tb - ta : 1 / RP_HZ, bj = (j) => (d[b + j] - d[a + j]) / dt;
  const pl = (i, o) => ({ side: i, x: L(o), z: L(o + 1), yaw: LA(o + 2), run: L(o + 3), swing: swingOf(i), charge: 0, armed: false, skill: 'smash', auto: null });
  return {
    replay: true, t, phase: PH[d[a + 12]] || 'rally', toss: !!d[a + 13], held: !!d[a + 14], live: !!d[a + 15], judging: false, pred: null, bounces: 0,
    score: { server: sc.sv, games: [...sc.g], pts: [...sc.p], done: false, winner: null, gamesToWin: 3 }, scIdx: r.sc.indexOf(sc),
    ball: { p: { x: L(9), y: L(10), z: L(11) }, v: { x: bj(9), y: bj(10), z: bj(11) }, spin: { top: 0, side: 0 }, rolling: false },
    players: [pl(0, 1), pl(1, 5)], stats: { rallyMax: 0, just: [0, 0], smash: [0, 0], points: [0, 0] }, events: [], step() {},
  };
}

// ---------- 受け口に預ける形（上位 3 人だけ）：数を整数にして、列ごとに前との差 → gzip → base64。8 分で 約 100〜200 KB ----------
const SCALE = [1000, 100, 100, 1000, 1000, 100, 100, 1000, 1000, 100, 100, 100, 1, 1, 1, 1, 1];
const b64 = (u8) => { let s = ''; for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000)); return btoa(s); };
const unb64 = (s) => { const b = atob(s), u = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return u; };
const gz = async (u8, pack) => new Uint8Array(await new Response(new Blob([u8]).stream().pipeThrough(pack ? new CompressionStream('gzip') : new DecompressionStream('gzip'))).arrayBuffer());
export async function packReplay(r) {
  if (typeof CompressionStream === 'undefined' || !r || !r.d) return null;
  const d = r.d, n = Math.floor(d.length / RP_F), q = new Int32Array(n * RP_F), prev = new Int32Array(RP_F);
  for (let i = 0; i < n; i++) for (let j = 0; j < RP_F; j++) { const v = Math.round(d[i * RP_F + j] * SCALE[j]); q[j * n + i] = v - prev[j]; prev[j] = v; }
  const head = new TextEncoder().encode(JSON.stringify({ v: 1, n, dur: r.dur, sw: r.sw, sc: r.sc, res: r.res, g: r.g, look: r.look, at: r.at }));
  const all = new Uint8Array(4 + head.length + q.byteLength);
  new DataView(all.buffer).setUint32(0, head.length); all.set(head, 4); all.set(new Uint8Array(q.buffer), 4 + head.length);
  return b64(await gz(all, true));
}
export async function unpackReplay(z) {
  const all = await gz(unb64(z), false), hl = new DataView(all.buffer, all.byteOffset).getUint32(0), h = JSON.parse(new TextDecoder().decode(all.subarray(4, 4 + hl)));
  const q = new Int32Array(all.slice(4 + hl).buffer), n = h.n, d = new Float32Array(n * RP_F);
  for (let j = 0; j < RP_F; j++) { let v = 0; for (let i = 0; i < n; i++) { v += q[j * n + i]; d[i * RP_F + j] = v / SCALE[j]; } }
  return { ...h, d };
}

// ---------- 端末に置く（IndexedDB）。使えない端末では何もしない ----------
const DB = 'tennis-replay', ST = 'm';
function open() {
  return new Promise((res) => {
    try {
      if (typeof indexedDB === 'undefined') return res(null);
      const q = indexedDB.open(DB, 1);
      q.onupgradeneeded = () => { q.result.createObjectStore(ST, { keyPath: 'id' }); };
      q.onsuccess = () => res(q.result); q.onerror = () => res(null);
    } catch (e) { res(null); }
  });
}
const done = (tx) => new Promise((res) => { tx.oncomplete = () => res(true); tx.onerror = tx.onabort = () => res(false); });
export async function listReplays() {
  const db = await open(); if (!db) return [];
  const all = await new Promise((res) => { const q = db.transaction(ST).objectStore(ST).getAll(); q.onsuccess = () => res(q.result || []); q.onerror = () => res([]); });
  db.close();
  return all.map(({ d, sw, sc, ...m }) => m).sort((x, y) => y.at - x.at);
}
export async function loadReplay(id) {
  const db = await open(); if (!db) return null;
  const r = await new Promise((res) => { const q = db.transaction(ST).objectStore(ST).get(id); q.onsuccess = () => res(q.result || null); q.onerror = () => res(null); });
  db.close(); return r;
}
export async function saveReplay(r) {
  const db = await open(); if (!db) return false;
  const old = await listReplaysOf(db);
  const tx = db.transaction(ST, 'readwrite'), os = tx.objectStore(ST);
  os.put({ ...r, id: r.id || String(r.at) });
  for (const m of old.slice(RP_KEEP - 1)) os.delete(m.id); // 直近 RP_KEEP 試合だけ
  const ok = await done(tx); db.close(); return ok;
}
function listReplaysOf(db) { return new Promise((res) => { const q = db.transaction(ST).objectStore(ST).getAll(); q.onsuccess = () => res((q.result || []).map((x) => ({ id: x.id, at: x.at })).sort((x, y) => y.at - x.at)); q.onerror = () => res([]); }); }

// ゲームセンター・宝箱の効果音（audio/arcade/*.ogg。lumina-sfx で作った音。CREDITS.json に元の録音の出どころ）
//   音量はひかえめ（全体 0.35）。localStorage 'arcade.sound' が 'off' の時は鳴らさない（ゲームセンターの上の「音」ボタンで切りかえ）
//   ブラウザは最初のタップまで音を出せないので、鳴らせない間は何もしない
let ctx = null, master = null;
const bufs = new Map(), wait = new Map();
const BASE = 'audio/arcade/';
export const sfxLog = []; // テスト：鳴らした音の記録（動画に音を付ける時に使う）
export function soundOn() { try { return localStorage.getItem('arcade.sound') !== 'off'; } catch (e) { return true; } }
export function setSound(on) { try { localStorage.setItem('arcade.sound', on ? 'on' : 'off'); } catch (e) {} if (master) master.gain.value = on ? 0.35 : 0; }
function ac() {
  if (ctx) { if (ctx.state === 'suspended') ctx.resume().catch(() => {}); return ctx; }
  try { const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return null; ctx = new AC(); master = ctx.createGain(); master.gain.value = soundOn() ? 0.35 : 0; master.connect(ctx.destination); } catch (e) { ctx = null; }
  return ctx;
}
function load(name) {
  if (bufs.has(name) || wait.has(name) || !ac()) return;
  wait.set(name, fetch(BASE + name + '.ogg').then((r) => r.arrayBuffer()).then((a) => ctx.decodeAudioData(a)).then((b) => { bufs.set(name, b); }).catch(() => {}).finally(() => wait.delete(name)));
}
export function sfxPreload(names) { for (const n of names) load(n); }
export function sfxUnlock() { ac(); }
// play('arc-insert', { vol: 0.8, rate: 1.05 })
export function sfx(name, o = {}) {
  const vol = o.vol ?? 1, rate = o.rate ?? 1;
  sfxLog.push({ name, t: typeof window !== 'undefined' && window.__sfxT != null ? window.__sfxT : performance.now() / 1000, vol, rate });
  if (sfxLog.length > 3000) sfxLog.splice(0, 1000);
  if (!soundOn()) return;
  const a = ac(); if (!a || a.state !== 'running') { load(name); return; }
  const b = bufs.get(name); if (!b) { load(name); return; }
  const s = a.createBufferSource(), g = a.createGain(); s.buffer = b; s.playbackRate.value = rate; g.gain.value = vol; s.connect(g).connect(master); s.start();
}
if (typeof window !== 'undefined') window.ARCSFX_LOG = sfxLog;

// 画面が裏に回る・ページを抜ける時は音をすぐ止める（もどったら続き）。遊ぶ画面のどの遊びでも、抜けた後に音が残らないように
if (typeof document !== 'undefined') {
  const pause = () => { if (ctx && ctx.state === 'running') ctx.suspend().catch(() => {}); };
  document.addEventListener('visibilitychange', () => { if (document.hidden) pause(); else if (ctx && ctx.state === 'suspended') ctx.resume().catch(() => {}); });
  addEventListener('pagehide', pause);
}

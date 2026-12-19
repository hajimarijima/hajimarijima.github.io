// メダルの塔・スロットの音（12/19 本人がくれた素材「Pushun 重低音版」と Volcano。sounds/medal/*.ogg。元の wav を ogg にして小さくした）
//   音を出す・出さないは ゲームセンターと同じ（js/play/arcsfx.js の soundOn。上の「音」ボタン）。
//   大きさは GAIN でそろえる（Pushun の A・B・C は元が大きいので小さく）。
//   転がりのループ（B01・B02・B03）は 3 本を同時に流しっぱなしにして、音量だけをなめらかに動かす（切りかえで音が切れない・プツッと鳴らない）。
//   大当たりの直前（Guide のとおり）：煽りと転がりを止めて Pushun の B を鳴らし、B の始まりから 1.5 秒後に F05_Jackpot（cutIn）
import { soundOn } from '../play/arcsfx.js';

const BASE = 'sounds/medal/';
export const GAIN = {
  A_Air_Bass: 0.32, B_PowerDown_Bass: 0.4, C_Shutter_Bass: 0.34,
  B01_Slow_Loop: 0.5, B02_Fast_Loop: 0.43, B03_Rim_Loop: 0.35, // 転がりは半分に（12/19 本人「ボールが転がる音もうちょっと音量小さく」）
  B04_Wall: 0.5, B05_Pin: 0.55, B06_Drop: 0.65, B07_Launch: 0.7,
  F01_LockOn: 0.6, F02_Rush: 0.55, F03_Overheat: 0.6, F04_Rainbow: 0.6, F05_Jackpot: 0.65,
};
export const LOOPS = ['B01_Slow_Loop', 'B02_Fast_Loop', 'B03_Rim_Loop'];
export const sndLog = []; // テスト・撮影：鳴らした音の記録
let ctx = null, master = null;
const bufs = new Map(), wait = new Map(), loops = new Map(), live = new Set();
function ac() {
  if (ctx) { if (ctx.state === 'suspended') ctx.resume().catch(() => {}); return ctx; }
  try { const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return null; ctx = new AC(); master = ctx.createGain(); master.gain.value = 0.6; master.connect(ctx.destination); } catch (e) { ctx = null; }
  return ctx;
}
function load(name) {
  if (bufs.has(name) || wait.has(name) || !ac()) return;
  wait.set(name, fetch(BASE + name + '.ogg').then((r) => r.arrayBuffer()).then((a) => ctx.decodeAudioData(a)).then((b) => { bufs.set(name, b); }).catch(() => {}).finally(() => wait.delete(name)));
}
// 最初のタップで呼ぶ（ブラウザは触るまで音を出せない）。全部を先に読んでおく
export function sndUnlock() { if (!ac()) return; for (const n of Object.keys(GAIN)) load(n); }
const now = () => (ctx ? ctx.currentTime : 0);
// 1 回鳴らす。at 秒あとから。返り値の stop(秒) で、なめらかに消す
export function snd(name, o = {}) {
  const vol = o.vol ?? 1, rate = o.rate ?? 1, at = o.at ?? 0;
  sndLog.push({ name, t: typeof window !== 'undefined' && window.__sfxT != null ? window.__sfxT + at : performance.now() / 1000 + at, vol, rate });
  if (sndLog.length > 3000) sndLog.splice(0, 1000);
  const h = { stop: () => {} };
  if (!soundOn()) return h;
  const a = ac(); if (!a || a.state !== 'running') { load(name); return h; }
  const b = bufs.get(name); if (!b) { load(name); return h; }
  const s = a.createBufferSource(), g = a.createGain(); s.buffer = b; s.playbackRate.value = rate; g.gain.value = (GAIN[name] ?? 1) * vol; s.connect(g).connect(master);
  const t0 = a.currentTime + at; s.start(t0); live.add(h); s.onended = () => live.delete(h);
  h.stop = (fade = 0.08) => { try { const t = Math.max(a.currentTime, t0); g.gain.cancelScheduledValues(t); g.gain.setValueAtTime(g.gain.value, t); g.gain.linearRampToValueAtTime(0, t + fade); s.stop(t + fade + 0.02); } catch (e) {} live.delete(h); };
  return h;
}
// 転がりのループの音量（0〜1）。{ B01_Slow_Loop: 0.6, B02_Fast_Loop: 0.2, B03_Rim_Loop: 0 } のように。書かないループは 0 へ
export function loopLevels(lv = {}) {
  const a = ctx; if (!a || a.state !== 'running') return;
  const on = soundOn();
  for (const n of LOOPS) {
    const want = on ? Math.max(0, Math.min(1, lv[n] || 0)) * (GAIN[n] ?? 1) : 0;
    let L = loops.get(n);
    if (!L) {
      if (want <= 0.001) continue;
      const b = bufs.get(n); if (!b) { load(n); continue; }
      const s = a.createBufferSource(), g = a.createGain(); s.buffer = b; s.loop = true; g.gain.value = 0; s.connect(g).connect(master); s.start(); L = { s, g, v: 0 }; loops.set(n, L);
    }
    if (Math.abs(L.v - want) > 0.002) { L.v = want; L.g.gain.setTargetAtTime(want, a.currentTime, 0.06); }
  }
}
export const loopStop = () => loopLevels({});
// 大当たりの直前（Guide のとおり）：鳴っている煽り（keep に入れた物以外）と転がりを止めて Pushun の B → 1.5 秒後に F05_Jackpot
export function cutIn() {
  loopStop(); for (const h of [...live]) h.stop(0.05);
  snd('B_PowerDown_Bass'); snd('F05_Jackpot', { at: 1.5 });
}
export { now as sndTime };
// ほかの音（スロットの BGM など）を同じ所へ流す：{ ctx, master }（まだ音を出せない時は null）
export const sndOut = () => (ac() && ctx.state === 'running' ? { ctx, master } : null);

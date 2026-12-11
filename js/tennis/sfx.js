// テニス（テスト）の効果音：audio/tennis/*.ogg（lumina-sfx で作った音。CREDITS.json に出どころ）と、その場で作るひかえめな拍手。
//   localStorage 'tennis.sound' が 'off' の時は鳴らさない。ブラウザは最初のタップまで音を出せないので、それまでは読みこみだけ
let ctx = null, master = null, clapBuf = null;
const bufs = new Map(), wait = new Map();
const BASE = 'audio/tennis/';
const NAMES = ['tn-hit', 'tn-smash', 'tn-bounce', 'tn-net', 'tn-point', 'tn-just', 'tn-whoosh'];
const VOL = 0.5;
export const sfxLog = []; // 確かめ・動画に音を付ける時用
export function soundOn() { try { return localStorage.getItem('tennis.sound') !== 'off'; } catch (e) { return true; } }
export function setSound(on) { try { localStorage.setItem('tennis.sound', on ? 'on' : 'off'); } catch (e) { /* 入らなくてもよい */ } if (master) master.gain.value = on ? VOL : 0; if (on) unlock(); }
function ac() {
  if (ctx) { if (ctx.state === 'suspended') ctx.resume().catch(() => {}); return ctx; }
  try { const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return null; ctx = new AC(); master = ctx.createGain(); master.gain.value = soundOn() ? VOL : 0; master.connect(ctx.destination); } catch (e) { ctx = null; }
  return ctx;
}
function load(name) {
  if (bufs.has(name) || wait.has(name) || !ac()) return;
  wait.set(name, fetch(BASE + name + '.ogg').then((r) => r.arrayBuffer()).then((a) => ctx.decodeAudioData(a)).then((b) => { bufs.set(name, b); }).catch(() => {}).finally(() => wait.delete(name)));
}
export function unlock() { if (!ac()) return; for (const n of NAMES) load(n); }
// play('tn-hit', { vol, rate, pan })
export function sfx(name, o = {}) {
  sfxLog.push({ name, t: performance.now() / 1000, vol: o.vol ?? 1, rate: o.rate ?? 1 });
  if (sfxLog.length > 2000) sfxLog.splice(0, 800);
  if (!soundOn()) return;
  const a = ac(); if (!a || a.state !== 'running') { load(name); return; }
  const b = bufs.get(name); if (!b) { load(name); return; }
  const s = a.createBufferSource(), g = a.createGain(); s.buffer = b; s.playbackRate.value = o.rate ?? 1; g.gain.value = o.vol ?? 1;
  let out = g;
  if (o.pan && a.createStereoPanner) { const p = a.createStereoPanner(); p.pan.value = Math.max(-1, Math.min(1, o.pan)); g.connect(p); out = p; }
  s.connect(g); out.connect(master); s.start();
}
// ひかえめな拍手（遠くの数人。ノイズの短い粒を帯域でしぼる）。k：0..1 の大きさ
export function clap(k = 0.5) {
  sfxLog.push({ name: 'clap', t: performance.now() / 1000, vol: k, rate: 1 });
  if (!soundOn()) return;
  const a = ac(); if (!a || a.state !== 'running') return;
  if (!clapBuf) {
    const sr = a.sampleRate, n = Math.round(sr * 1.8), buf = a.createBuffer(2, n, sr);
    for (let c = 0; c < 2; c++) {
      const d = buf.getChannelData(c);
      let seed = 1234 + c * 777; const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
      for (let hands = 0; hands < 7; hands++) {
        let t = rnd() * 0.12; const per = 0.11 + rnd() * 0.06;
        while (t < 1.6) {
          const env = Math.max(0, 1 - t / 1.7), i0 = Math.round(t * sr), len = Math.round(sr * 0.012), amp = (0.25 + rnd() * 0.25) * env;
          for (let i = 0; i < len && i0 + i < n; i++) d[i0 + i] += (rnd() * 2 - 1) * amp * Math.exp(-i / (len * 0.28));
          t += per * (0.85 + rnd() * 0.3);
        }
      }
    }
    clapBuf = buf;
  }
  const s = a.createBufferSource(), bp = a.createBiquadFilter(), g = a.createGain();
  s.buffer = clapBuf; bp.type = 'bandpass'; bp.frequency.value = 1700; bp.Q.value = 0.7; g.gain.value = 0.32 * k;
  s.connect(bp).connect(g).connect(master); s.start();
}

// 画面が裏に回る・ページを抜ける時は音をすぐ止める（もどったら続き）。遊ぶ画面のどの遊びでも、抜けた後に音が残らないように
if (typeof document !== 'undefined') {
  const pause = () => { if (ctx && ctx.state === 'running') ctx.suspend().catch(() => {}); };
  document.addEventListener('visibilitychange', () => { if (document.hidden) pause(); else if (ctx && ctx.state === 'suspended') ctx.resume().catch(() => {}); });
  addEventListener('pagehide', pause);
}

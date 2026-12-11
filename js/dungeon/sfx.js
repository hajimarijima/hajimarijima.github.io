// ダンジョンの効果音（assets/dungeon/sfx/*.wav）と曲（assets/dungeon/bgm/*.ogg・.mp3）。小さめでやさしい音だけ。
//   消音は 1 つのボタンで効果音も曲も止める（localStorage に覚える）。
//   音は最初に画面をさわった時に読みこむ（ブラウザは、さわる前は音を出させないため）。
//   同じ音が一度にたくさん重なってうるさくならないよう、同じ音は 0.06 秒あける。
//   曲は効果音より小さく、切りかえは 1 秒ほどでなめらかに入れかえる（同じ曲ならそのまま）。
const BASE = 'assets/dungeon/sfx/', BGM_BASE = 'assets/dungeon/bgm/';
const VOL = {
  tap: 0.5, hit: 0.42, crit: 0.55, arrow_hit: 0.4, bow: 0.34, bow_big: 0.4, mhit: 0.32, cast: 0.24,
  fire: 0.36, fire_hit: 0.46, thunder: 0.42, ice: 0.36, meteor_fall: 0.34, meteor: 0.52, mbolt: 0.26,
  heal: 0.36, bless: 0.32, guard: 0.46, debuff: 0.3, poison: 0.26, death: 0.34, win: 0.4, clear: 0.44, boss_in: 0.5, boss_hit: 0.48,
};
// 曲（ループ）。len は 1 周の秒数（mp3 は前後に無音が入るので、ここでループの所を決める）
const BGM = { title: { len: 29.0909, v: 0.2 }, battle: { len: 41.7391, v: 0.17 }, boss: { len: 30.4762, v: 0.19 }, win: { len: 19.2, v: 0.2 } };
const MASTER = 0.55;
const KEY = 'dg_mute';
let ctx = null, out = null, music = null, muted = false;
const bufs = {}, last = {}, tracks = {};
let want = null, playing = null; // 流したい曲・流れている曲 { name, src, g }
try { muted = localStorage.getItem(KEY) === '1'; } catch (_) { /* 覚えられなくても鳴らすだけ */ }

function canOgg() { try { return !!new Audio().canPlayType('audio/ogg; codecs="vorbis"'); } catch (_) { return false; } }
function load() {
  if (ctx) return;
  const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
  ctx = new AC(); out = ctx.createGain(); out.gain.value = muted ? 0 : MASTER; out.connect(ctx.destination);
  music = ctx.createGain(); music.gain.value = 1; music.connect(out);
  const get = (u) => fetch(u).then((r) => { if (!r.ok) throw new Error(u); return r.arrayBuffer(); }).then((a) => ctx.decodeAudioData(a));
  for (const k of Object.keys(VOL)) get(BASE + k + '.wav').then((b) => { bufs[k] = b; }).catch(() => {});
  const ext = canOgg() ? '.ogg' : '.mp3';
  for (const k of Object.keys(BGM)) get(BGM_BASE + k + ext).then((b) => { tracks[k] = b; if (want === k && (!playing || playing.name !== k)) startBgm(k); }).catch(() => {});
}
// 最初にさわった時に音を使えるようにする
export function unlockSfx() {
  const go = () => { load(); if (ctx && ctx.state === 'suspended') ctx.resume(); };
  addEventListener('pointerdown', go, { capture: true }); addEventListener('keydown', go, { capture: true });
}
// その場で作る音（ファイルなし）：技ごとの音。剣のひゅっ・盾のかーん・地鳴り・鐘・おたけび・くさり・遠ぼえ・どろ・呪い・風・ひび割れ・どーん
const SYN = { swish: 0.5, clang: 0.36, rumble: 0.6, chime: 0.34, shout: 0.32, chain: 0.4, howl: 0.3, squish: 0.45, dark: 0.42, wind: 0.42, crack: 0.45, boom: 0.55,
  holy: 0.3, beam: 0.3, gaze: 0.3, blink: 0.4, flap: 0.45, sand: 0.4, hiss: 0.35 }; // 大ボスの技の音（天使の光・光線・にらみ・まばたき・羽ばたき・砂嵐・しゅーっ）
let noiseBuf = null;
function noise() {
  if (noiseBuf) return noiseBuf;
  noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 1.5, ctx.sampleRate);
  const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  return noiseBuf;
}
function synth(name, v) {
  const t = ctx.currentTime, g = ctx.createGain(); g.gain.value = SYN[name] * v; g.connect(out);
  const env = (node, a, peak, dur, curve = 'exp') => { const e = ctx.createGain(); e.gain.setValueAtTime(0.0001, t); e.gain.linearRampToValueAtTime(peak, t + a); if (curve === 'exp') e.gain.exponentialRampToValueAtTime(0.0001, t + dur); else e.gain.linearRampToValueAtTime(0, t + dur); node.connect(e); e.connect(g); return e; };
  const nz = (dur, type, f0, f1, q = 1, peak = 1, a = 0.01) => { const s = ctx.createBufferSource(); s.buffer = noise(); const f = ctx.createBiquadFilter(); f.type = type; f.Q.value = q; f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(f1, t + dur); s.connect(f); env(f, a, peak, dur); s.start(t); s.stop(t + dur + 0.05); };
  const osc = (type, f0, f1, dur, peak = 1, a = 0.005, at = 0) => { const o = ctx.createOscillator(); o.type = type; o.frequency.setValueAtTime(f0, t + at); o.frequency.exponentialRampToValueAtTime(f1, t + at + dur); const e = ctx.createGain(); e.gain.setValueAtTime(0.0001, t + at); e.gain.linearRampToValueAtTime(peak, t + at + a); e.gain.exponentialRampToValueAtTime(0.0001, t + at + dur); o.connect(e); e.connect(g); o.start(t + at); o.stop(t + at + dur + 0.05); return o; };
  if (name === 'swish') nz(0.22, 'bandpass', 600, 4200, 1.6, 1.2, 0.04);
  else if (name === 'wind') nz(0.55, 'bandpass', 300, 2400, 0.9, 0.9, 0.18);
  else if (name === 'clang') { for (const [f, p] of [[523, 0.5], [1312, 0.35], [2093, 0.22], [3150, 0.12]]) osc('triangle', f, f * 0.99, 0.6, p); nz(0.05, 'highpass', 3000, 3000, 0.7, 0.6); }
  else if (name === 'rumble') { nz(0.9, 'lowpass', 400, 80, 0.8, 1.4, 0.03); osc('sine', 70, 38, 0.8, 0.9, 0.02); }
  else if (name === 'boom') { osc('sine', 120, 40, 0.6, 1.2, 0.005); nz(0.35, 'lowpass', 1500, 120, 0.7, 1, 0.005); }
  else if (name === 'chime') { [1047, 1319, 1568, 2093].forEach((f, i) => osc('sine', f, f, 1.1, 0.4, 0.005, i * 0.07)); }
  else if (name === 'shout') { const o = osc('sawtooth', 220, 165, 0.5, 0.5, 0.03); const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 900; f.Q.value = 2; o.disconnect(); o.connect(f); env(f, 0.04, 0.9, 0.5, 'lin'); }
  else if (name === 'chain') { for (let i = 0; i < 5; i++) { osc('square', 1800 + i * 160, 1500, 0.06, 0.25, 0.002, i * 0.07); } nz(0.4, 'highpass', 4000, 6000, 0.7, 0.3); }
  else if (name === 'howl') { const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.setValueAtTime(330, t); o.frequency.linearRampToValueAtTime(620, t + 0.4); o.frequency.linearRampToValueAtTime(470, t + 1.2); const lf = ctx.createOscillator(), lg = ctx.createGain(); lf.frequency.value = 6; lg.gain.value = 12; lf.connect(lg); lg.connect(o.frequency); const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 1400; o.connect(f); env(f, 0.15, 0.6, 1.25, 'lin'); o.start(t); lf.start(t); o.stop(t + 1.3); lf.stop(t + 1.3); }
  else if (name === 'squish') { nz(0.25, 'lowpass', 1200, 200, 2, 1.2, 0.005); osc('sine', 260, 90, 0.2, 0.6); }
  else if (name === 'dark') { osc('sawtooth', 110, 55, 0.9, 0.35, 0.08); osc('sine', 220, 110, 0.9, 0.4, 0.08); nz(0.8, 'bandpass', 500, 200, 2, 0.5, 0.2); }
  else if (name === 'holy') { [523, 659, 784, 1047, 1319].forEach((f, i) => osc('sine', f, f * 1.002, 1.4, 0.35, 0.05, i * 0.05)); nz(1.0, 'highpass', 6000, 9000, 0.7, 0.25, 0.2); }
  else if (name === 'beam') { osc('sawtooth', 1800, 400, 0.35, 0.35, 0.005); osc('sine', 900, 200, 0.4, 0.5, 0.005); }
  else if (name === 'gaze') { const o = osc('sine', 180, 260, 0.9, 0.6, 0.15); const lf = ctx.createOscillator(), lg = ctx.createGain(); lf.frequency.value = 9; lg.gain.value = 25; lf.connect(lg); lg.connect(o.frequency); lf.start(t); lf.stop(t + 1); osc('triangle', 720, 980, 0.8, 0.2, 0.2); }
  else if (name === 'blink') { osc('sine', 420, 120, 0.12, 0.8, 0.003); osc('sine', 160, 520, 0.14, 0.6, 0.003, 0.16); }
  else if (name === 'flap') { for (let i = 0; i < 3; i++) { const s = ctx.createBufferSource(); s.buffer = noise(); const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 900; s.connect(f); const e = ctx.createGain(); e.gain.setValueAtTime(0.0001, t + i * 0.22); e.gain.linearRampToValueAtTime(1, t + i * 0.22 + 0.05); e.gain.exponentialRampToValueAtTime(0.0001, t + i * 0.22 + 0.2); f.connect(e); e.connect(g); s.start(t + i * 0.22); s.stop(t + i * 0.22 + 0.25); } }
  else if (name === 'sand') nz(1.2, 'bandpass', 2500, 900, 0.6, 1, 0.25);
  else if (name === 'hiss') nz(0.8, 'highpass', 4000, 6500, 0.8, 1, 0.08);
  else if (name === 'crack') { nz(0.12, 'highpass', 2500, 1200, 0.8, 1.3, 0.002); osc('square', 900, 300, 0.15, 0.3); osc('sine', 150, 60, 0.3, 0.7, 0.003, 0.02); }
}
// 鳴らす。v は音量の倍率（1 がふつう）
export function sfx(name, v = 1) {
  if (name in SYN) {
    const now = performance.now(); if (last[name] && now - last[name] < 60) return; last[name] = now;
    if (window.__sfxlog) window.__sfxlog.push([name, SYN[name] * v * MASTER]);
    if (muted || !ctx || ctx.state !== 'running') return;
    try { synth(name, v); } catch (_) { /* 鳴らせなくても遊べる */ }
    return;
  }
  if (!(name in VOL)) return;
  const now = performance.now();
  if (last[name] && now - last[name] < 60) return;
  last[name] = now;
  if (window.__sfxlog) window.__sfxlog.push([name, VOL[name] * v * MASTER]); // 動画を作る時に、鳴った時刻を残す
  if (muted || !ctx || !bufs[name]) return;
  const s = ctx.createBufferSource(), g = ctx.createGain();
  const fixed = name === 'tap' || name === 'win' || name === 'clear' || name === 'heal' || name === 'bless';
  s.buffer = bufs[name]; s.playbackRate.value = fixed ? 1 : 0.96 + Math.random() * 0.08; // 少しだけ高さをゆらして、同じ音のくり返しに聞こえないように
  g.gain.value = VOL[name] * v; s.connect(g); g.connect(out); s.start();
}
function startBgm(name) {
  const t = ctx.currentTime, X = 1.0;
  if (playing) { const p = playing; p.g.gain.cancelScheduledValues(t); p.g.gain.setValueAtTime(p.g.gain.value, t); p.g.gain.linearRampToValueAtTime(0, t + X); p.src.stop(t + X + 0.05); }
  playing = null;
  const b = tracks[name]; if (!b) return;
  const src = ctx.createBufferSource(), g = ctx.createGain();
  src.buffer = b; src.loop = true;
  const len = BGM[name].len || b.duration; src.loopStart = Math.max(0, b.duration - len) / 2; src.loopEnd = src.loopStart + len; // mp3 の前後の無音を避ける
  g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(BGM[name].v, t + X);
  src.connect(g); g.connect(music); src.start(t, src.loopStart);
  playing = { name, src, g };
}
// 曲を切りかえる（name が null なら止める）
export function bgm(name) {
  if (want === name) return;
  want = name;
  if (window.__sfxlog) window.__sfxlog.push(['bgm:' + (name || ''), name ? BGM[name].v * MASTER : 0]);
  if (!ctx) return; // さわった後に読みこみが終わったら流れる
  if (name && tracks[name]) startBgm(name);
  else if (!name && playing) startBgm(null);
}
export const sfxMuted = () => muted;
export function setSfxMuted(m) {
  muted = !!m;
  try { localStorage.setItem(KEY, muted ? '1' : '0'); } catch (_) { /* 覚えられなくてもよい */ }
  if (out) out.gain.value = muted ? 0 : MASTER;
}

// ---------- 画面を抜ける・閉じる・裏に回る時は、曲も効果音もすぐ止める（0 秒）。もどったら続きから ----------
let hushed = false;
export function hush() {
  hushed = true;
  if (!ctx) return;
  try { music.gain.cancelScheduledValues(ctx.currentTime); music.gain.setValueAtTime(0, ctx.currentTime); music.gain.value = 0; } catch (_) { /* なくてもよい */ }
  if (ctx.state === 'running') ctx.suspend().catch(() => {});
}
function wake() {
  if (!hushed || document.hidden) return;
  hushed = false;
  if (!ctx) return;
  music.gain.value = 1;
  if (ctx.state === 'suspended') ctx.resume().catch(() => {});
}
export const audioState = () => ({ ctx: ctx ? ctx.state : 'none', music: music ? music.gain.value : null, want, playing: playing ? playing.name : null });
document.addEventListener('visibilitychange', () => { if (document.hidden) hush(); else wake(); });
addEventListener('pagehide', hush);
addEventListener('beforeunload', hush);
addEventListener('pageshow', (e) => { if (e.persisted) wake(); });
addEventListener('pointerdown', () => { if (hushed && !document.hidden) wake(); }, { capture: true }); // リンクを押したのにページが変わらなかった時は、次にさわった時にもどす
// ほかのページへ行くリンク・ボタン：押した時にもう止める（読みこみを待たない）
document.addEventListener('click', (e) => {
  const a = e.target.closest && e.target.closest('a[href]');
  if (!a || a.target === '_blank' || e.defaultPrevented) return;
  const u = new URL(a.href, location.href);
  if (u.origin === location.origin && u.pathname === location.pathname) return;
  hush();
});

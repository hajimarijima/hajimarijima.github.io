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
// 鳴らす。v は音量の倍率（1 がふつう）
export function sfx(name, v = 1) {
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

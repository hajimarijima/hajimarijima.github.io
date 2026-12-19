// 島スロットの BGM（12/19 本人「コーデックスに頼んで、これに合うような BGM を作ってもらう」）。Codex が書いた、WebAudio で音を組み立てる譜面（音のファイルなし・島オリジナルの曲）。
//   normal＝ふだん（南の島の明るいループ）・rush＝確変・ボーナス中（アップテンポ）・battle＝継続バトル（緊張感）。どれもつなぎ目なしのループ（24〜28 秒）。
//   確かめた数（OfflineAudioContext で 2 周書き出し）：ピーク 0.25〜0.33・RMS 約 0.047・つなぎ目のとびはふつうの所の 1/10 以下・ループの後ろに音が残らない（tests/slot_tests.js）
export const TRACKS = ['normal', 'rush', 'battle'];
const BPM = { normal: 105, rush: 145, battle: 120 };
const BARS = { normal: 12, rush: 16, battle: 12 };
export const LOOP_SEC = Object.fromEntries(TRACKS.map(n => [n, BARS[n] * 4 * 60 / BPM[n]]));

const noises = new WeakMap();
function noiseBuffer(ctx) {
  let buffer = noises.get(ctx);
  if (buffer) return buffer;
  buffer = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * 2), ctx.sampleRate);
  const data = buffer.getChannelData(0);
  let seed = 0x7254ab31;
  for (let i = 0; i < data.length; i++) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    data[i] = seed / 2147483648 - 1;
  }
  noises.set(ctx, buffer);
  return buffer;
}
const hz = n => 440 * Math.pow(2, (n - 69) / 12);

// Every voice ends at zero, including notes close to the loop boundary.
function envelope(ctx, dest, start, duration, level, end, attack = 0.008, decay = 0) {
  const d = Math.min(duration, end - start - 0.002);
  if (d < 0.025) return null;
  const a = Math.min(Math.max(0.005, attack), d * 0.25);
  const release = Math.min(Math.max(0.006, d * 0.22), d - a);
  const g = ctx.createGain();
  g.gain.setValueAtTime(0, start);
  g.gain.linearRampToValueAtTime(level, start + a);
  if (decay && d - release > a + 0.005) {
    g.gain.exponentialRampToValueAtTime(Math.max(0.0001, level * decay), start + d - release);
  } else {
    g.gain.setValueAtTime(level, start + d - release);
  }
  g.gain.linearRampToValueAtTime(0, start + d);
  g.connect(dest);
  return { g, d };
}
function tone(ctx, dest, start, duration, midi, level, end, type = 'sine', detune = 0, decay = 0.14) {
  const e = envelope(ctx, dest, start, duration, level, end, 0.008, decay);
  if (!e) return;
  const o = ctx.createOscillator();
  o.type = type;
  o.frequency.setValueAtTime(hz(midi), start);
  o.detune.setValueAtTime(detune, start);
  o.connect(e.g); o.start(start); o.stop(start + e.d);
}
function pluck(ctx, dest, t, dur, note, level, end, bright = false) {
  tone(ctx, dest, t, dur, note, level, end, 'sine', -3, 0.12);
  tone(ctx, dest, t, dur * 0.7, note + 12, level * (bright ? 0.28 : 0.18), end, 'triangle', 5, 0.08);
}
function hiss(ctx, dest, t, dur, level, end, freq, kind = 'highpass') {
  const e = envelope(ctx, dest, t, dur, level, end, 0.005, 0.09);
  if (!e) return;
  const s = ctx.createBufferSource(), f = ctx.createBiquadFilter();
  s.buffer = noiseBuffer(ctx);
  f.type = kind; f.frequency.setValueAtTime(freq, t);
  s.connect(f); f.connect(e.g); s.start(t); s.stop(t + e.d);
}
function drum(ctx, dest, t, dur, level, end, high = 145, low = 48) {
  const e = envelope(ctx, dest, t, dur, level, end, 0.006, 0.08);
  if (!e) return;
  const o = ctx.createOscillator();
  o.type = 'sine';
  o.frequency.setValueAtTime(high, t);
  o.frequency.exponentialRampToValueAtTime(low, t + Math.min(0.12, e.d * 0.7));
  o.connect(e.g); o.start(t); o.stop(t + e.d);
}

export function renderTrack(ctx, name, dest, t0) {
  if (!TRACKS.includes(name)) throw new RangeError('Unknown track: ' + name);
  const beat = 60 / BPM[name], end = t0 + LOOP_SEC[name];
  const at = (bar, b) => t0 + (bar * 4 + b) * beat;
  if (name === 'normal') {
    // C6, Am7, Fmaj7, G6, with an answering phrase every four bars.
    const chords = [[60,64,67,69], [57,60,64,67], [53,57,60,64], [55,59,62,67]];
    const roots = [36,33,29,31];
    const melody = [
      [[0,76],[0.75,79],[1.5,81],[2.5,79],[3.25,76]],
      [[0.5,72],[1.25,76],[2,79],[2.75,76],[3.5,74]],
      [[0,77],[1,76],[1.75,72],[2.5,69],[3.25,72]],
      [[0.5,74],[1.25,79],[2,77],[2.75,74],[3.5,71]],
      [[0,79],[0.75,76],[1.5,72],[2.25,76],[3,81]],
      [[0.5,79],[1.25,76],[2,72],[3,69]],
      [[0,77],[0.75,81],[1.5,79],[2.5,76],[3.25,72]],
      [[0.5,74],[1.5,71],[2.25,74],[3,79]],
      [[0,76],[0.75,72],[1.5,76],[2.25,79],[3,84]],
      [[0.5,81],[1.25,79],[2,76],[2.75,72]],
      [[0,77],[1,81],[1.75,76],[2.5,72],[3.25,69]],
      [[0.5,71],[1.25,74],[2,79],[2.75,74],[3.5,71]]
    ];
    for (let bar = 0; bar < BARS.normal; bar++) {
      const c = bar % 4;
      for (const [b, n] of melody[bar]) pluck(ctx, dest, at(bar,b), beat * 0.65, n, 0.105, end);
      for (const b of [0, 1.5, 2.5, 3.5]) {
        chords[c].forEach((n,i) => tone(ctx, dest, at(bar,b) + i * 0.012, beat * 0.42, n, 0.022, end, 'triangle', i * 2 - 3, 0.12));
      }
      for (const b of [0, 2, 3]) tone(ctx, dest, at(bar,b), beat * 0.72, roots[c] + (b === 3 ? 7 : 0), 0.115, end, 'sine', 0, 0.45);
      for (let eighth = 0; eighth < 8; eighth++) hiss(ctx, dest, at(bar,eighth / 2), 0.075, eighth % 2 ? 0.035 : 0.022, end, 6500);
    }
  } else if (name === 'rush') {
    // D major: D, Bm, G, A. Sixteen bars, with a rising turnaround.
    const roots = [38,35,31,33], scales = [[74,78,81,83],[71,74,78,81],[67,71,74,79],[69,73,76,81]];
    for (let bar = 0; bar < BARS.rush; bar++) {
      const c = bar % 4, notes = scales[c];
      for (let k = 0; k < 8; k++) {
        const b = k / 2;
        tone(ctx, dest, at(bar,b), beat * 0.38, roots[c] + ([0,0,7,0,12,7,0,7][k]), 0.108, end, 'triangle', 0, 0.55);
        hiss(ctx, dest, at(bar,b), 0.055, k % 2 ? 0.045 : 0.027, end, 7500);
      }
      for (const b of [0,2]) drum(ctx, dest, at(bar,b), 0.2, 0.14, end, 135, 48);
      for (const b of [1,3]) hiss(ctx, dest, at(bar,b), 0.14, 0.105, end, 1800, 'bandpass');
      for (let k = 0; k < 6; k++) {
        const b = [0,0.75,1.5,2,2.75,3.5][k];
        const n = bar % 4 === 3 && k >= 2 ? [73,74,76,78][k - 2] + (bar >= 12 ? 12 : 0) : notes[[0,2,1,3,2,1][(k + (bar >> 2)) % 6]];
        pluck(ctx, dest, at(bar,b), beat * 0.45, n, 0.085, end, true);
      }
      for (const b of [1.5,3.5]) notes.slice(0,3).forEach((n,i) => tone(ctx, dest, at(bar,b) + i * 0.009, beat * 0.3, n - 12, 0.021, end, 'triangle', i * 3, 0.12));
    }
  } else {
    // D minor: Dm, Bb, Gm, A; the final bars increase the pulse.
    const roots = [38,34,31,33], chords = [[62,65,69],[58,62,65],[55,58,62],[57,61,64]];
    for (let bar = 0; bar < BARS.battle; bar++) {
      const c = bar % 4;
      for (let k = 0; k < 8; k++) {
        const b = k / 2;
        tone(ctx, dest, at(bar,b), beat * 0.34, roots[c] - 12 + (k === 6 ? 7 : 0), k % 2 ? 0.075 : 0.105, end, 'sine', 0, 0.5);
        if (bar >= 8 || k % 2 === 1) hiss(ctx, dest, at(bar,b), 0.045, bar >= 8 ? 0.025 : 0.016, end, 5800);
      }
      for (const b of (bar >= 8 ? [0,1.5,2,3] : [0,2.5])) drum(ctx, dest, at(bar,b), 0.31, b === 0 ? 0.19 : 0.13, end, 110, 43);
      for (const b of [0.75, 2.75]) chords[c].forEach((n,i) => {
        tone(ctx, dest, at(bar,b), beat * 0.38, n + (bar >= 8 ? 12 : 0), 0.031, end, 'sawtooth', i * 4 - 4, 0.35);
      });
      const motif = c === 3 ? [69,70,73,76] : [69,65,62,65];
      for (let k = 0; k < 4; k++) pluck(ctx, dest, at(bar,k + 0.25), beat * 0.3, motif[(k + (bar >> 2)) % 4], 0.055, end, true);
    }
  }
}

export function createBgm(ctx, out) {
  const master = ctx.createGain();
  master.gain.value = 0.5;
  master.connect(out);
  let current = null, timer = null;
  const retiring = new Set();
  function valueAt(lane, time) {
    if (time <= lane.fromTime) return lane.from;
    if (time >= lane.toTime) return lane.to;
    return lane.from + (lane.to - lane.from) * (time - lane.fromTime) / (lane.toTime - lane.fromTime);
  }
  function fade(lane, target, seconds, now) {
    const value = valueAt(lane, now);
    lane.gain.gain.cancelScheduledValues(now);
    lane.gain.gain.setValueAtTime(value, now);
    lane.gain.gain.linearRampToValueAtTime(target, now + seconds);
    Object.assign(lane, { from: value, to: target, fromTime: now, toTime: now + seconds });
  }
  function tick() {
    timer = null;
    const now = ctx.currentTime;
    for (const lane of retiring) {
      if (now >= lane.toTime) { lane.gain.disconnect(); retiring.delete(lane); }
    }
    if (current) {
      // If a browser throttled timers, skip missed loops and schedule the next boundary.
      while (current.next < now) current.next += LOOP_SEC[current.name];
      if (current.next - now <= 2) {
        renderTrack(ctx, current.name, current.gain, current.next);
        current.next += LOOP_SEC[current.name];
      }
    }
    if (current || retiring.size) timer = setTimeout(tick, 250);
  }
  function wake() { if (timer === null) tick(); }
  return {
    play(name) {
      if (!TRACKS.includes(name)) throw new RangeError('Unknown track: ' + name);
      if (current && current.name === name) return;
      const now = ctx.currentTime;
      if (current) { fade(current, 0, 0.4, now); retiring.add(current); }
      const gain = ctx.createGain(); gain.connect(master);
      const lane = { name, gain, next: now + LOOP_SEC[name], from: 0, to: 0, fromTime: now, toTime: now };
      gain.gain.setValueAtTime(0, now);
      fade(lane, 1, 0.4, now);
      renderTrack(ctx, name, gain, now);
      current = lane;
      wake();
    },
    stop() {
      if (!current) return;
      const now = ctx.currentTime;
      fade(current, 0, 0.3, now); retiring.add(current); current = null;
      // Also shorten any crossfade already in progress.
      for (const lane of retiring) fade(lane, 0, 0.3, now);
      wake();
    },
    setVolume(v) {
      const value = Number(v);
      master.gain.setValueAtTime(Number.isFinite(value) ? Math.max(0, Math.min(1, value)) : 0, ctx.currentTime);
    }
  };
}

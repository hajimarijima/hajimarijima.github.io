// 島ハンターの戦いの効果音（12/19 本人「コーデックス、多分効果音とか作れるはず」）。Codex（codex.exe exec）が書いた、音を組み立てるスクリプト（音素材なし・島オリジナル）。
// node make_sfx.mjs で ./out/*.wav（44100Hz・モノラル）を作り、ffmpeg で sounds/hunt/*.ogg（libvorbis -q:a 5）にした。鳴らすのは js/slot2/huntsnd.js
import fs from 'node:fs';
import path from 'node:path';

const SR = 44100, TAU = 2 * Math.PI, PEAK = Math.round(32767 * 10 ** (-2 / 20));
let seed = 0x49c2a17b;
function noise() { seed ^= seed << 13; seed ^= seed >>> 17; seed ^= seed << 5; return (seed >>> 0) / 2147483648 - 1; }
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
function buffer(seconds) { return new Float64Array(Math.round(seconds * SR)); }
function add(a, start, duration, fn) {
  const from = Math.round(start * SR), n = Math.round(duration * SR);
  for (let j = 0; j < n && from + j < a.length; j++) if (from + j >= 0) a[from + j] += fn(j / SR, j / n, j);
}
function tone(a, start, duration, f0, f1, gain, decay = 3, harmonics = [1]) {
  let phase = 0;
  add(a, start, duration, (t, u) => {
    const f = f0 * (f1 / f0) ** u; phase += TAU * f / SR;
    const attack = Math.min(1, t / 0.008), env = attack * Math.exp(-decay * u) * Math.min(1, (1-u)*12);
    return gain * env * harmonics.reduce((s, h, i) => s + h * Math.sin(phase * (i + 1)), 0);
  });
}
function burst(a, start, duration, gain, cutoff, decay, low = false) {
  let s = 0;
  add(a, start, duration, (t, u) => {
    const n = noise(); s += cutoff * (n - s);
    return gain * (low ? s : n - s) * Math.min(1, t / .006) * Math.exp(-decay * u) * Math.min(1, (1-u)*15);
  });
}
function whoosh(a, start, duration, gain) {
  let lp = 0, sm = 0;
  add(a, start, duration, (t, u) => {
    const n = noise(); lp += (.10 + .34*u) * (n-lp); sm += .025 * (lp-sm);
    return gain * (lp-sm) * Math.sin(Math.PI*u) ** 1.3;
  });
}
function impact(a, start, scale = 1) {
  tone(a, start, .40, 165, 48, 1.15*scale, 4.6, [1,.22]);
  burst(a, start, .26, .78*scale, .24, 5, true);
  burst(a, start, .14, .42*scale, .20, 7);
}
function bell(a, start, frequency, gain, duration = .52) {
  tone(a,start,duration,frequency,frequency*.995,gain,3.6,[1,.22,.15,.07]);
  tone(a,start,duration*.65,frequency*2.76,frequency*2.74,gain*.17,5,[1]);
}
function reverb(a, wet = .11) {
  const dry = Float64Array.from(a), lines = [0.071, 0.113, 0.173].map(s => Math.round(s*SR));
  for (let i=0;i<a.length;i++) {
    let v=0;
    for (const d of lines) if (i>=d) v += (dry[i-d] + .24*(i>=2*d ? dry[i-2*d] : 0));
    a[i] += wet*v/lines.length;
  }
}
const sounds = [
  ['h2_slash.wav', .72, a => { whoosh(a,.015,.34,1.1); tone(a,.105,.48,2100,1250,.29,4.5,[1,.35,.18]); tone(a,.12,.36,3400,2350,.12,5); reverb(a,.10); }],
  ['h2_hit.wav', .60, a => { impact(a,.012); burst(a,.018,.20,.32,.09,5); reverb(a,.09); }],
  ['h2_hurt.wav', .70, a => { impact(a,.012,.75); tone(a,.07,.42,260,112,.55,2.9,[1,.28,.09]); reverb(a,.08); }],
  ['h2_roar.wav', 1.20, a => { let phase=0, filt=0; add(a,.015,1.08,(t,u)=>{ const f=(95+38*Math.sin(Math.PI*u))*(1+.035*Math.sin(TAU*6.2*t)); phase=(phase+f/SR)%1; const saw=2*phase-1; filt+=.055*(saw-filt); const env=Math.min(1,t/.12)*Math.min(1,(1-u)*5); return env*(.78*Math.tanh(2.5*filt)+.18*noise()+.16*Math.sin(TAU*2*phase)); }); reverb(a,.12); }],
  ['h2_finish.wav', 1.05, a => { whoosh(a,.01,.28,1.05); tone(a,.07,.36,1700,840,.25,4,[1,.3]); impact(a,.17,1.5); tone(a,.17,.64,100,38,.9,4); burst(a,.18,.40,.5,.13,4,true); reverb(a,.17); }],
  ['h2_win.wav', 1.20, a => { [523.25,659.25,783.99,1046.5].forEach((f,i)=>bell(a,.025+i*.16,f,.57,.60)); bell(a,.55,1318.5,.25,.52); reverb(a,.13); }],
  ['h2_drop.wav', .82, a => { tone(a,.035,.21,230,125,.35,5,[1,.2]); bell(a,.075,1380,.50,.48); bell(a,.24,1850,.43,.48); reverb(a,.12); }],
  ['h2_trade.wav', .95, a => { bell(a,.035,659.25,.50,.53); bell(a,.22,987.77,.51,.55); [0,.055,.115].forEach((t,i)=>bell(a,.34+t,2200+i*340,.14,.26)); reverb(a,.12); }]
];
function finish(a) {
  const fadeIn = Math.round(.005*SR), fadeOut = Math.round(.025*SR), w = new Float64Array(a.length);
  for(let i=0;i<a.length;i++) w[i]=Math.min(1, i/fadeIn, (a.length-1-i)/fadeOut);
  let pcm, stats;
  for (const [drive, exponent] of [[1,1],[1,1.5],[1,2],[1,3],[1,4],[1,6],[1,9],[1.5,1],[2,1],[3,1],[4,1],[6,1],[9,1],[14,1],[22,1],[35,1]]) {
    let sum=0, ws=0;
    const x = new Float64Array(a.length);
    for(let i=0;i<a.length;i++){ const v=Math.tanh(a[i]*drive); x[i]=Math.sign(v)*Math.abs(v)**exponent; sum+=x[i]*w[i]; ws+=w[i]; }
    const mean=sum/ws;
    let peak=0;
    for(let i=0;i<a.length;i++){ x[i]=(x[i]-mean)*w[i]; peak=Math.max(peak,Math.abs(x[i])); }
    if (!peak) throw Error('Silent sound');
    pcm = Int16Array.from(x, v=>Math.round(v/peak*PEAK));
    // Correct quantization residual exactly, keeping the fades and maximum peak intact.
    let residual=0; for(const v of pcm) residual+=v;
    for(let i=fadeIn;residual && i<pcm.length-fadeOut;i++) {
      const step = residual > 0 ? -1 : 1;
      if (Math.abs(pcm[i]+step)<PEAK) { pcm[i]+=step; residual+=step; }
    }
    if(residual) throw Error('Could not remove PCM DC offset');
    let sq=0, max=0, jump=0, total=0;
    for(let i=0;i<pcm.length;i++){ const v=pcm[i]; sq+=v*v; total+=v; max=Math.max(max,Math.abs(v)); if(i)jump=Math.max(jump,Math.abs(v-pcm[i-1])); }
    stats={peak:20*Math.log10(max/32767), rms:20*Math.log10(Math.sqrt(sq/pcm.length)/32767), jump:jump/32767, max, total};
    if(stats.rms>=-24 && stats.rms<=-12) break;
  }
  if(pcm[0]!==0 || pcm.at(-1)!==0 || stats.total!==0 || stats.max!==PEAK || stats.rms < -24 || stats.rms > -12) throw Error(`QA failed: ${JSON.stringify(stats)}`);
  return {pcm,stats};
}
function wav(pcm) {
  const b=Buffer.alloc(44+pcm.length*2);
  b.write('RIFF',0); b.writeUInt32LE(b.length-8,4); b.write('WAVEfmt ',8); b.writeUInt32LE(16,16); b.writeUInt16LE(1,20); b.writeUInt16LE(1,22); b.writeUInt32LE(SR,24); b.writeUInt32LE(SR*2,28); b.writeUInt16LE(2,32); b.writeUInt16LE(16,34); b.write('data',36); b.writeUInt32LE(pcm.length*2,40);
  for(let i=0;i<pcm.length;i++) b.writeInt16LE(pcm[i],44+i*2);
  return b;
}
fs.mkdirSync('./out',{recursive:true});
console.log('File            Duration   Peak dBFS   RMS dBFS   Max jump (FS)');
for(const [name,seconds,render] of sounds) {
  const a=buffer(seconds); render(a); const {pcm,stats}=finish(a);
  fs.writeFileSync(path.join('out',name),wav(pcm));
  console.log(`${name.padEnd(16)} ${(pcm.length/SR).toFixed(2).padStart(6)} s   ${stats.peak.toFixed(3).padStart(9)}   ${stats.rms.toFixed(2).padStart(8)}   ${stats.jump.toFixed(5).padStart(13)}`);
}


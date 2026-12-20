// 秘境ハンターの戦いの音（12/19 本人「コーデックス、多分効果音とか作れるはず」）。sounds/hunt/*.ogg。
//   Codex が書いた音を組み立てるスクリプト（音素材なし・島オリジナル）で作った wav を ogg にした物。本人の素材（Pushun）は今の場面のまま使い、この音は戦いの場面に足す。
//   音を切っている時（arcsfx の soundOn）は鳴らさない。
import { soundOn } from '../play/arcsfx.js';

const BASE = 'sounds/hunt/';
export const HUNT_SFX = ['h2_slash', 'h2_hit', 'h2_hurt', 'h2_roar', 'h2_finish', 'h2_win', 'h2_drop', 'h2_trade', 'h2_boss'];
// h2_boss：強い相手（ボス）が出る音。地響きの「ドン、ドン」（各 0.15 秒で切れる）→ 不穏に上がる弦 → 金属の「ギャーン」。前は雄たけびを遅く鳴らしていて、低い「ボー」が 1 秒以上のびた（12/19 本人「おならみたい」）
let ctx = null;
const bufs = new Map(), wait = new Map();
function load(name) {
  if (!ctx || bufs.has(name) || wait.has(name)) return wait.get(name);
  const p = fetch(BASE + name + '.ogg').then((r) => r.arrayBuffer()).then((a) => ctx.decodeAudioData(a)).then((b) => { bufs.set(name, b); }).catch(() => {}).finally(() => wait.delete(name));
  wait.set(name, p); return p;
}
export function huntUnlock() { // 最初のタップの時に呼ぶ
  try { if (!ctx) { const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return; ctx = new AC(); } if (ctx.state === 'suspended') ctx.resume(); for (const n of HUNT_SFX) load(n); } catch (e) { /* 音はなくてもよい */ }
}
export function hsfx(name, { vol = 0.8, rate = 1, at = 0 } = {}) {
  if (!ctx || !soundOn()) return;
  const b = bufs.get(name); if (!b) { load(name); return; }
  try { const s = ctx.createBufferSource(), g = ctx.createGain(); s.buffer = b; s.playbackRate.value = rate; g.gain.value = vol; s.connect(g).connect(ctx.destination); s.start(ctx.currentTime + at); } catch (e) { /* 鳴らなくてもよい */ }
}

// レア狙いの釣り（テスト。12/11 本人）：浮きが沈んで「引く！」が間に合ったら、この画面で魚と引き合う。
//   たての水の筒の中で魚が上下に暴れる。自分の「網のわく」は押している間に上がり、離すと下がる。わくに魚が入っている間はゲージがたまり、外れると減る。
//   ゲージが満タンで釣れる・空で逃げる。star（レア度）が高い魚ほど速く・不規則に動く。釣りざおのレベルでわくが広くなる（js/workshop.js の toolFx）。
//   どの魚かは受け口が先に決める（store.rarePeek）。ここは引き合いだけ。
import { toolFx } from '../workshop.js';

// star ごとの動き：spd＝1 秒に動ける高さ（筒の高さを 1）・every＝次の行き先を決めるまでの秒・dart＝急に遠くへ走る見こみ・jit＝小さな震え
const MOVE = [null, { spd: 0.42, every: 1.3, dart: 0, jit: 0.008 }, { spd: 0.62, every: 1.0, dart: 0.12, jit: 0.016 }, { spd: 0.85, every: 0.75, dart: 0.25, jit: 0.026 }, { spd: 1.15, every: 0.55, dart: 0.38, jit: 0.04 }, { spd: 1.4, every: 0.42, dart: 0.5, jit: 0.05 }];
const ZONE = 0.27, GAIN = 0.3, START = 0.3;

const CSS = `
.rf{position:absolute;inset:0;z-index:6;display:flex;align-items:center;justify-content:flex-end;gap:12px;padding-right:16px;background:linear-gradient(90deg,rgba(14,40,60,0) 30%,rgba(14,40,60,.4));touch-action:none;user-select:none;-webkit-user-select:none}
.rf-head{position:absolute;right:12px;top:50px;display:flex;align-items:center;gap:6px;padding:5px 12px;border-radius:999px;background:#fffaf0;color:#3a2a10;font-weight:900;font-size:15px;white-space:nowrap;box-shadow:0 3px 8px rgba(0,0,0,.25)}
.rf-head .st{color:#e8a10c;letter-spacing:-1px}
.rf-tube{position:relative;width:52px;height:min(58%,300px);border-radius:14px;padding:6px;background:linear-gradient(90deg,#8a5a2e,#b8824c 30%,#9a6636 70%,#7a4c24);box-shadow:0 4px 0 #5a3616,0 8px 18px rgba(0,0,0,.35)}
.rf-water{position:relative;width:100%;height:100%;border-radius:9px;overflow:hidden;background:linear-gradient(#7fd4ee,#2f8fc0 55%,#1a5f92);box-shadow:inset 0 0 0 2px rgba(255,255,255,.25),inset 0 6px 12px rgba(0,0,0,.25)}
.rf-water::before{content:"";position:absolute;inset:0;background:repeating-linear-gradient(180deg,rgba(255,255,255,.0) 0 22px,rgba(255,255,255,.09) 22px 24px)}
.rf-zone{position:absolute;left:3px;right:3px;border-radius:7px;background:rgba(150,255,170,.42);border:2px solid #b8ffb0;box-shadow:0 0 10px rgba(160,255,170,.55)}
.rf-zone.in{background:rgba(255,240,120,.5);border-color:#fff6a0}
.rf-fish{position:absolute;left:50%;width:34px;height:34px;margin:-17px 0 0 -17px;image-rendering:pixelated;filter:drop-shadow(0 2px 0 rgba(0,0,0,.35))}
.rf-gauge{position:relative;width:16px;height:min(58%,300px);border-radius:9px;background:#3a2a1a;box-shadow:0 3px 0 #22180c;overflow:hidden}
.rf-gauge i{position:absolute;left:3px;right:3px;bottom:3px;border-radius:6px;background:linear-gradient(#ffe45a,#36c46a)}
.rf-tip{position:absolute;left:50%;bottom:14px;transform:translateX(-50%);padding:10px 22px;border-radius:999px;background:#e2442f;color:#fff;font-weight:900;font-size:16px;white-space:nowrap;box-shadow:0 4px 0 #a92e1c;pointer-events:none}
.rf.hold .rf-tip{transform:translate(-50%,3px);box-shadow:0 1px 0 #a92e1c}
`;
let cssOn = false;

// host（.pstage）の上に開く。fish = { item, star, name }。終わったら onDone(true＝釣れた / false＝逃げた)
export function openReel({ host, fish, rodLv = 1, config = null, onDone, rnd = Math.random }) {
  if (!cssOn) { cssOn = true; const s = document.createElement('style'); s.textContent = CSS; document.head.append(s); }
  const M = MOVE[Math.max(1, Math.min(5, fish.star | 0))], zh = Math.min(0.5, ZONE * toolFx(config, 'rod', rodLv).bar), lose = 0.2 + 0.03 * fish.star;
  const el = document.createElement('div'); el.className = 'rf';
  el.innerHTML = `<div class="rf-head"><span class="st">${'★'.repeat(fish.star)}</span><span>${fish.name}</span></div>` +
    `<div class="rf-tube"><div class="rf-water"><div class="rf-zone"></div><img class="rf-fish" src="icons/${fish.item}.png" alt=""></div></div>` +
    '<div class="rf-gauge"><i></i></div><div class="rf-tip">押している間 わくが上がる</div>';
  host.append(el);
  const zoneEl = el.querySelector('.rf-zone'), fishEl = el.querySelector('.rf-fish'), gEl = el.querySelector('.rf-gauge i'), water = el.querySelector('.rf-water');
  // 位置は 0（下）〜1（上）
  const S = { zy: 0, zv: 0, fy: 0.5, ty: 0.5, next: 0.6, prog: START, hold: false, done: false, t: 0, dart: 0 };
  const on = (e) => { S.hold = true; el.classList.add('hold'); if (e && e.cancelable) e.preventDefault(); };
  const off = () => { S.hold = false; el.classList.remove('hold'); };
  el.addEventListener('pointerdown', on); el.addEventListener('pointerup', off); el.addEventListener('pointercancel', off); el.addEventListener('pointerleave', off);
  const key = (e) => { if (e.key === ' ' || e.key === 'ArrowUp' || e.key === 'Enter') { e.preventDefault(); if (e.type === 'keydown') on(); else off(); } };
  addEventListener('keydown', key); addEventListener('keyup', key);
  function step(dt) {
    if (S.done) return;
    S.t += dt;
    // わく：押す＝上へ加速・離す＝下へ。上下の端で止まる（下は少しはねる）
    S.zv += (S.hold ? 2.6 : -2.2) * dt; S.zv = Math.max(-1.3, Math.min(1.3, S.zv));
    S.zy += S.zv * dt;
    if (S.zy < 0) { S.zy = 0; S.zv = Math.abs(S.zv) < 0.3 ? 0 : -S.zv * 0.3; }
    if (S.zy > 1 - zh) { S.zy = 1 - zh; S.zv = Math.min(0, S.zv); }
    // 魚：行き先を決めては向かう。ときどき急に遠くへ走る。小さく震える
    S.next -= dt;
    if (S.next <= 0) { const far = rnd() < M.dart; S.ty = far ? (S.fy > 0.5 ? 0.05 + rnd() * 0.25 : 0.7 + rnd() * 0.25) : Math.max(0.04, Math.min(0.96, S.fy + (rnd() - 0.5) * 0.6)); S.dart = far ? 1 : 0; S.next = M.every * (0.6 + rnd() * 0.8); }
    const sp = M.spd * (S.dart ? 1.8 : 1), d = S.ty - S.fy;
    S.fy += Math.sign(d) * Math.min(Math.abs(d), sp * dt);
    if (Math.abs(d) < 0.01) S.dart = 0;
    const fy = Math.max(0.03, Math.min(0.97, S.fy + Math.sin(S.t * 31) * M.jit));
    const inZone = fy >= S.zy && fy <= S.zy + zh;
    S.prog = Math.max(0, Math.min(1, S.prog + (inZone ? GAIN : -lose) * dt));
    // 見た目
    const H = water.clientHeight;
    zoneEl.style.height = (zh * H) + 'px'; zoneEl.style.bottom = (S.zy * H) + 'px'; zoneEl.classList.toggle('in', inZone);
    fishEl.style.top = ((1 - fy) * H) + 'px'; fishEl.style.transform = `rotate(${Math.max(-25, Math.min(25, -d * 120))}deg)`;
    gEl.style.height = `calc(${(S.prog * 100).toFixed(1)}% - 6px)`;
    if (S.prog >= 1 || S.prog <= 0) finish(S.prog >= 1);
  }
  let raf = 0, last = performance.now(), manual = false;
  const loop = () => { const now = performance.now(), dt = Math.min(0.05, (now - last) / 1000); last = now; if (!manual) step(dt); if (!S.done) raf = requestAnimationFrame(loop); };
  raf = requestAnimationFrame(loop);
  function finish(ok) { if (S.done) return; S.done = true; cancelAnimationFrame(raf); removeEventListener('keydown', key); removeEventListener('keyup', key); el.remove(); if (onDone) onDone(ok); }
  // 確かめ用：撮影の台本から止めて動かす
  return { el, S, step: (dt) => step(dt), setManual: (v) => { manual = !!v; }, close: () => finish(false), zh };
}

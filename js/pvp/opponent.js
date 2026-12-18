// 対戦の「入力を作る所」。決まり（js/pvp/rules.js の step）は、ふたりの入力 { mx, my, jump, atk, strong, skill, guard } だけで動く。
//   どの入力も同じ形：{ kind, read(S, side) → 入力, dispose() }。毎コマ（1/60 秒）read を呼ぶ。
//   今は 自分＝keyInput（キーボード）か padInput（スマホのスティックとボタン）、相手＝npcInput（村人の NPC）。
//   人どうしの対戦にする時：相手の入力を通信で受け取る netInput を、この形（read・dispose）で書いて game.js の makeOpponent から返すだけ。
import { STAGE, MOVES, BODY, makeRng, skillOf, offStage } from './rules.js';

const NONE = () => ({ mx: 0, my: 0, jump: false, atk: false, strong: false, skill: false, guard: false });

// キーボード：A D／← → で動く・W S／↑ ↓ で向き（上・下の技、↓でしゃがむ）・スペースでジャンプ・J 弱・K 強・L スキル・Shift か U でガード
export const KEYS = [['A D', '移動'], ['W S', '上・下'], ['スペース', 'ジャンプ'], ['J', '弱'], ['K', '強'], ['L', 'スキル'], ['Shift', 'ガード']];
export function keyInput(target = window) {
  const down = new Set();
  const map = { KeyA: 'l', ArrowLeft: 'l', KeyD: 'r', ArrowRight: 'r', KeyW: 'u', ArrowUp: 'u', KeyS: 'd', ArrowDown: 'd', Space: 'jump', KeyI: 'jump', KeyJ: 'atk', KeyZ: 'atk', KeyK: 'strong', KeyX: 'strong', KeyL: 'skill', KeyC: 'skill', ShiftLeft: 'guard', ShiftRight: 'guard', KeyU: 'guard' };
  const kd = (e) => { const k = map[e.code]; if (!k) return; e.preventDefault(); down.add(k); };
  const ku = (e) => { const k = map[e.code]; if (k) down.delete(k); };
  const blur = () => down.clear();
  target.addEventListener('keydown', kd); target.addEventListener('keyup', ku); window.addEventListener('blur', blur);
  return {
    kind: 'key',
    read: () => ({ mx: (down.has('r') ? 1 : 0) - (down.has('l') ? 1 : 0), my: (down.has('u') ? 1 : 0) - (down.has('d') ? 1 : 0), jump: down.has('jump'), atk: down.has('atk'), strong: down.has('strong'), skill: down.has('skill'), guard: down.has('guard') }),
    dispose() { target.removeEventListener('keydown', kd); target.removeEventListener('keyup', ku); window.removeEventListener('blur', blur); },
  };
}

// スマホ：左のスティック（pad.stick）と右のボタン（data-k を持つ要素）。いくつ指で押してもよい（指ごとに追う）
export function padInput(stick, knob, buttons) {
  const st = { mx: 0, my: 0 }, held = new Set();
  let sid = null, c = null;
  const R = () => stick.clientWidth * 0.36;
  const move = (e) => {
    const dx = e.clientX - c.x, dy = e.clientY - c.y, d = Math.hypot(dx, dy), r = R(), k = d > r ? r / d : 1;
    st.mx = Math.max(-1, Math.min(1, dx / r)); st.my = Math.max(-1, Math.min(1, -dy / r));
    if (Math.abs(st.mx) < 0.25) st.mx = 0; if (Math.abs(st.my) < 0.35) st.my = 0;
    knob.style.transform = `translate(calc(-50% + ${dx * k}px), calc(-50% + ${dy * k}px))`;
  };
  const sdown = (e) => { if (sid !== null) return; sid = e.pointerId; stick.setPointerCapture(e.pointerId); const b = stick.getBoundingClientRect(); c = { x: b.left + b.width / 2, y: b.top + b.height / 2 }; move(e); e.preventDefault(); };
  const smove = (e) => { if (e.pointerId === sid) move(e); };
  const sup = (e) => { if (e.pointerId !== sid) return; sid = null; st.mx = st.my = 0; knob.style.transform = 'translate(-50%,-50%)'; };
  stick.addEventListener('pointerdown', sdown); stick.addEventListener('pointermove', smove); stick.addEventListener('pointerup', sup); stick.addEventListener('pointercancel', sup);
  const offs = [];
  for (const b of buttons) {
    const k = b.dataset.k, on = (e) => { held.add(k); b.classList.add('on'); b.setPointerCapture && b.setPointerCapture(e.pointerId); e.preventDefault(); }, off = () => { held.delete(k); b.classList.remove('on'); };
    b.addEventListener('pointerdown', on); b.addEventListener('pointerup', off); b.addEventListener('pointercancel', off); b.addEventListener('lostpointercapture', off);
    offs.push(() => { b.removeEventListener('pointerdown', on); b.removeEventListener('pointerup', off); b.removeEventListener('pointercancel', off); b.removeEventListener('lostpointercapture', off); });
  }
  return {
    kind: 'pad',
    read: () => ({ mx: st.mx, my: st.my, jump: held.has('jump'), atk: held.has('atk'), strong: held.has('strong'), skill: held.has('skill'), guard: held.has('guard') }),
    dispose() { stick.removeEventListener('pointerdown', sdown); stick.removeEventListener('pointermove', smove); stick.removeEventListener('pointerup', sup); stick.removeEventListener('pointercancel', sup); offs.forEach((f) => f()); },
  };
}

// ふたつの入力をまぜる（PC でもスマホのボタンを押せる・スマホにキーボードをつないでもよい）
export function mixInput(...xs) {
  return {
    kind: 'mix',
    read: (S, side) => { const o = NONE(); for (const x of xs) { const r = x.read(S, side); if (Math.abs(r.mx) > Math.abs(o.mx)) o.mx = r.mx; if (Math.abs(r.my) > Math.abs(o.my)) o.my = r.my; for (const k of ['jump', 'atk', 'strong', 'skill', 'guard']) o[k] = o[k] || r[k]; } return o; },
    dispose() { xs.forEach((x) => x.dispose()); },
  };
}

// 村人の NPC。rank 1〜3：考える間（よみの速さ）・ガードとよけ・決め技をねらう・ふちから戻るのがうまい
//   動く → 近づく → 技を出す → よける → ふちから戻る。足場から自分で落ちないよう、ふちでは止まる
const LV = {
  1: { think: 0.34, guard: 0.08, dodge: 0.02, kill: 0.15, aggro: 0.45, aim: 0.5, jumpIn: 0.15 },
  2: { think: 0.2, guard: 0.28, dodge: 0.1, kill: 0.5, aggro: 0.7, aim: 0.75, jumpIn: 0.3 },
  3: { think: 0.09, guard: 0.5, dodge: 0.22, kill: 0.85, aggro: 0.9, aim: 0.95, jumpIn: 0.4 },
};
export function npcInput(rank = 2, seed = 'npc') {
  const L = LV[rank] || LV[2], rng = makeRng('pvp-npc:' + seed);
  let hold = NONE(), wait = 0.5, tap = null;
  const m = STAGE.main;
  // 前へ出る技で足場から落ちないか（出る分＋少し）
  const safe = (me, key, dir) => { const mv = MOVES[key]; const go = mv.lunge ? mv.lunge * Math.max(0, mv.t1 - mv.t0 * 0.6) + 0.6 : 0.3; const x = me.x + dir * go; return !me.ground || me.plat >= 0 ? !mv.lunge : x > m.x0 + 0.3 && x < m.x1 - 0.3; };
  function decide(me, foe, S) {
    const o = NONE(), dx = foe.x - me.x, dy = foe.y - me.y, dist = Math.abs(dx), toward = Math.sign(dx) || 1;
    // ふちから戻る：場外にいる時はまん中へ。下にいたらジャンプ → 上スキル
    if (offStage(me) || (!me.ground && (me.x < m.x0 || me.x > m.x1))) {
      const under = me.y < m.y - 0.2 && me.x > m.x0 - BODY.w && me.x < m.x1 + BODY.w; // 足場の下：先に外へ出る（下からは入れない）
      o.mx = under ? (me.x < 0 ? -1 : 1) : me.x < 0 ? 1 : -1;
      if (me.vy < 2 && (me.y < m.y + 1.5)) { if (me.jumps > 0) o.jump = true; else if (!me.helpless && me.y < m.y + 0.5 && !under) { o.skill = true; o.my = 1; o.mx = me.x < 0 ? 0.3 : -0.3; } }
      return { o, t: 0.05, tap: true };
    }
    if (foe.dead) { o.mx = Math.abs(me.x) > 2 ? -Math.sign(me.x) : 0; return { o, t: 0.3 }; }
    // 守る：相手が近くで技を出していたら ガードかよける
    if (foe.st === 'atk' && dist < 2.6 && Math.abs(dy) < 2 && me.ground) {
      if (rng() < L.dodge) { o.guard = true; o.mx = -toward; return { o, t: 0.2, tap: true }; }
      if (rng() < L.guard) { o.guard = true; return { o, t: 0.25 + rng() * 0.15 }; }
    }
    // 飛んでくる玉
    for (const p of S.proj) if (p.from === foe.side && Math.sign(me.x - p.x) === Math.sign(p.vx) && Math.abs(me.x - p.x) < 3.5 && Math.abs(me.y + 1 - p.y) < 1.2 && rng() < L.guard + L.dodge) { if (me.ground && rng() < 0.5) { o.jump = true; o.mx = toward; return { o, t: 0.15, tap: true }; } o.guard = true; return { o, t: 0.3 }; }
    if (rng() > L.aggro) { o.mx = rng() < 0.5 ? -toward * 0.6 : 0; return { o, t: 0.25 }; } // ようすを見る
    // 飛び道具の職業は少しはなれて撃つ
    const mv = MOVES[skillOf(me.job)];
    if (mv.proj && dist > 2.8 && dist < 9 && Math.abs(dy) < 1.2 && me.cd <= 0 && rng() < L.aim) { o.skill = true; o.mx = toward * 0.5; return { o, t: 0.1, tap: true }; }
    // 近い：技を出す
    if (dist < 1.6 && Math.abs(dy) < 1.3) {
      if (foe.pct > 85 && rng() < L.kill && safe(me, 'fs', toward)) { o.strong = true; o.mx = toward; if (rng() < 0.3) { o.mx = 0; o.my = 1; } return { o, t: 0.1, tap: true }; }
      if (rng() < 0.25 && me.cd <= 0 && !mv.proj && safe(me, skillOf(me.job), toward)) { o.skill = true; o.mx = toward; return { o, t: 0.1, tap: true }; }
      if (rng() < 0.25) { o.strong = true; o.my = rng() < 0.5 ? -1 : 0; o.mx = o.my ? 0 : toward; return { o, t: 0.1, tap: true }; }
      o.atk = true; return { o, t: 0.06, tap: true };
    }
    // 上にいる相手
    if (dist < 1.6 && dy > 1.2) { if (me.ground && rng() < 0.6) { o.strong = true; o.my = 1; } else { o.jump = true; } return { o, t: 0.1, tap: true }; }
    if (!me.ground && dist < 1.8 && Math.abs(dy) < 1.6) { o.atk = true; o.my = dy > 0.8 ? 1 : dy < -0.8 ? -1 : 0; o.mx = toward * 0.4; return { o, t: 0.1, tap: true }; }
    // 近づく（相手が場外の近くにいても、自分はふちで止まる）
    o.mx = toward;
    if (me.ground && (dy > 1.5 || rng() < L.jumpIn * 0.4) && dist < 6) o.jump = true;
    if (!mv.proj && dist > 3 && dist < 5.5 && me.cd <= 0 && rng() < L.aim * 0.3 && me.job === 'sword' && safe(me, 'sk_sword', toward)) { o.skill = true; return { o, t: 0.1, tap: true }; }
    return { o, t: 0.12 + rng() * 0.1, tap: o.jump };
  }
  return {
    kind: 'npc',
    rank,
    read(S, side) {
      const me = S[side], foe = S[side === 'a' ? 'b' : 'a'];
      if (me.dead) return NONE();
      // ふちの手前で止まる（考える間とは別に毎コマ見る）
      const edge = (x) => me.ground && me.plat < 0 && (x < m.x0 + 0.6 || x > m.x1 - 0.6);
      wait -= 1 / 60;
      if (tap) { const t = tap; tap = null; return t; } // 押した次のコマははなす（押した瞬間を作る）
      if (wait <= 0 || (offStage(me) && wait > 0.06)) {
        const d = decide(me, foe, S); wait = d.t + L.think * (0.6 + rng() * 0.8) * (offStage(me) ? 0.2 : 1);
        if (d.tap) { const press = { ...d.o }; hold = { ...NONE(), mx: d.o.mx, my: d.o.my, guard: false }; tap = { ...hold }; return press; }
        hold = d.o;
      }
      const o = { ...hold };
      if (edge(me.x + o.mx * 0.5) && Math.sign(o.mx) === Math.sign(me.x)) o.mx = 0;
      return o;
    },
    dispose() {},
  };
}

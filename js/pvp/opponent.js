// 対戦の「入力を作る所」。決まり（js/pvp/rules.js の step）は、ふたりの入力 { mx, mz, jump, atk, strong, skill, guard } だけで動く（mx・mz は世界の向き）。
//   どの入力も同じ形：{ kind, read(S, side) → 入力, dispose() }。毎コマ（1/60 秒）read を呼ぶ。
//   人の操作（キー・スティック）は画面の向き（mx 右・my 奥）で返し、game.js がカメラの向きから世界の向き（mx・mz）に直す。NPC と通信は世界の向きで返す。
//   今は 自分＝keyInput（キーボード）か padInput（スマホのスティックとボタン）、相手＝npcInput（村人の NPC）。
//   人どうしの対戦にする時：相手の入力を通信で受け取る netInput を、この形（read・dispose）で書いて game.js の makeOpponent から返すだけ。
import { STAGE, SURF, MOVES, makeRng, skillOf, offStage, groundUnder } from './rules.js';

const NONE = () => ({ mx: 0, my: 0, mz: 0, jump: false, atk: false, strong: false, skill: false, guard: false });
const NPC0 = () => ({ ...NONE(), lock: true }); // NPC はいつも相手を見る

// キーボード：W A S D／矢印で 360 度動く・スペースでジャンプ・J 弱・K 強（走りながら＝前の強・止まって＝まわし斬り）・L スキル（2 段ジャンプのあと＝上昇）・Shift か U でガード（＋方向でよける）
export const KEYS = [['W A S D', '移動'], ['スペース', 'ジャンプ'], ['J', '弱'], ['K', '強'], ['L', 'スキル'], ['Shift', 'ガード'], ['Q', '相手を見る']];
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

// スマホ：左のスティック（pad.stick の中を押した所に base が出る＝フローティング）と右のボタン（data-k を持つ要素）。いくつ指で押してもよい（指ごとに追う）
export function padInput(stick, knob, buttons, base = null) {
  const st = { mx: 0, my: 0 }, held = new Set();
  let sid = null, c = null, home = null;
  const R = () => (base || stick).clientWidth * 0.4;
  const move = (e) => {
    const dx = e.clientX - c.x, dy = e.clientY - c.y, d = Math.hypot(dx, dy), r = R(), k = d > r ? r / d : 1;
    st.mx = Math.max(-1, Math.min(1, dx / r)); st.my = Math.max(-1, Math.min(1, -dy / r));
    if (Math.hypot(st.mx, st.my) < 0.22) st.mx = st.my = 0;
    knob.style.transform = `translate(calc(-50% + ${dx * k}px), calc(-50% + ${dy * k}px))`;
  };
  const sdown = (e) => {
    if (sid !== null) return; sid = e.pointerId; stick.setPointerCapture(e.pointerId);
    if (base) { // 指を置いた所に台を出す（はみ出さないように少し内側へ）
      const sb = stick.getBoundingClientRect(), w = base.offsetWidth, x = Math.max(w / 2, Math.min(sb.width - w / 2, e.clientX - sb.left)), y = Math.max(w / 2, Math.min(sb.height - w / 2, e.clientY - sb.top));
      if (!home) home = { l: base.style.left, b: base.style.bottom };
      base.style.left = `${x - w / 2}px`; base.style.bottom = `${sb.height - y - w / 2}px`; stick.classList.add('on');
      c = { x: sb.left + x, y: sb.top + y };
    } else { const b = stick.getBoundingClientRect(); c = { x: b.left + b.width / 2, y: b.top + b.height / 2 }; }
    move(e); e.preventDefault();
  };
  const smove = (e) => { if (e.pointerId === sid) move(e); };
  const sup = (e) => { if (e.pointerId !== sid) return; sid = null; st.mx = st.my = 0; knob.style.transform = 'translate(-50%,-50%)'; if (base && home) { base.style.left = home.l; base.style.bottom = home.b; stick.classList.remove('on'); } };
  stick.addEventListener('pointerdown', sdown); stick.addEventListener('pointermove', smove); stick.addEventListener('pointerup', sup); stick.addEventListener('pointercancel', sup);
  const offs = [];
  for (const b of buttons) {
    const k = b.dataset.k, on = (e) => { held.add(k); b.classList.add('on'); try { b.setPointerCapture(e.pointerId); } catch {} e.preventDefault(); }, off = () => { held.delete(k); b.classList.remove('on'); };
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

// 村人の NPC。rank 1〜3：考える間（よみの速さ）・ガードとよけ・決め技をねらう・回りこむ・ふちから戻るのがうまい
//   3D で近づく・回りこむ・技を出す・よける・場外から戻る。足場から自分で落ちないよう、ふちの手前では止まる。返す向きは世界の向き（mx・mz）
const LV = {
  1: { think: 0.34, guard: 0.08, dodge: 0.03, kill: 0.15, aggro: 0.45, aim: 0.5, jumpIn: 0.15, circle: 0.1 },
  2: { think: 0.2, guard: 0.28, dodge: 0.12, kill: 0.5, aggro: 0.7, aim: 0.75, jumpIn: 0.3, circle: 0.3 },
  3: { think: 0.09, guard: 0.5, dodge: 0.25, kill: 0.85, aggro: 0.9, aim: 0.95, jumpIn: 0.4, circle: 0.45 },
};
export function npcInput(rank = 2, seed = 'npc') {
  const L = LV[rank] || LV[2], rng = makeRng('pvp-npc:' + seed);
  let hold = NPC0(), wait = 0.5, tap = null, side = rng() < 0.5 ? 1 : -1;
  const m = STAGE.main;
  const unit = (x, z) => { const d = Math.hypot(x, z) || 1; return [x / d, z / d]; };
  // 前へ出る技で足場から落ちないか
  const safe = (me, key, ux, uz) => { const mv = MOVES[key]; if (!mv.lunge) return true; if (!me.ground) return false; const go = mv.lunge * Math.max(0, mv.t1 - mv.t0 * 0.6) + 0.7; return !!groundUnder(me.x + ux * go, me.z + uz * go, me.y + 0.05); };
  // ふちの手前で止まる（考える間とは別に毎コマ見る）。よけ・空中もふちの外へは向かわない。場外から戻る時は見ない
  const edge = (me, o) => {
    if (offStage(me) || !(o.mx || o.mz)) return o;
    const far = o.guard && me.ground ? 3 : me.ground ? 0.8 : 1.6, land = (k) => !!groundUnder(me.x + o.mx * k, me.z + o.mz * k, me.y + 0.05);
    if (!land(far) || (o.guard && !land(1.5)) || (o.jump && !land(2.4))) {
      if (me.ground && SURF[me.on] && !SURF[me.on].solid && !o.guard) return o; // うすい板からは下へ降りてよい
      o.mx = 0; o.mz = 0;
    }
    return o;
  };
  function decide(me, foe, S) {
    const o = NPC0(), dx = foe.x - me.x, dz = foe.z - me.z, dy = foe.y - me.y, dist = Math.hypot(dx, dz), [ux, uz] = unit(dx, dz);
    // 場外から戻る：島のまん中へ。下にいたらジャンプ → 上昇。島の下にいる時は先に外へ（下からは入れない）
    if (offStage(me)) {
      const under = me.y < m.y1 - 0.2 && me.x > m.x0 - 0.5 && me.x < m.x1 + 0.5 && me.z > m.z0 - 0.5 && me.z < m.z1 + 0.5;
      const [cx, cz] = unit(-me.x, 1.5 - me.z); [o.mx, o.mz] = under ? unit(me.x || 1, me.z) : [cx, cz];
      if (me.vy < 2 && me.y < m.y1 + 1.5) { if (me.jumps > 0) o.jump = true; else if (!me.helpless && me.y < m.y1 + 0.5 && !under) o.skill = true; }
      return { o, t: 0.05, tap: true };
    }
    if (foe.dead) { [o.mx, o.mz] = Math.hypot(me.x, me.z - 1.5) > 2 ? unit(-me.x, 1.5 - me.z) : [0, 0]; return { o, t: 0.3 }; }
    // 守る：相手が近くで技を出していたら ガードかよける（よけは横へ）
    if (foe.st === 'atk' && dist < 2.6 && Math.abs(dy) < 2 && me.ground) {
      if (rng() < L.dodge) { o.guard = true; o.mx = -uz * side; o.mz = ux * side; return { o, t: 0.2, tap: true }; }
      if (rng() < L.guard) { o.guard = true; return { o, t: 0.25 + rng() * 0.15 }; }
    }
    // 飛んでくる玉
    for (const p of S.proj) if (p.from === foe.side && Math.hypot(me.x - p.x, me.z - p.z) < 3.5 && rng() < L.guard + L.dodge) { if (me.ground && rng() < 0.5) { o.jump = true; o.mx = -uz * side; o.mz = ux * side; return { o, t: 0.15, tap: true }; } o.guard = true; return { o, t: 0.3 }; }
    if (rng() > L.aggro) { if (rng() < 0.5) { o.mx = -uz * side * 0.7; o.mz = ux * side * 0.7; } return { o, t: 0.25 }; } // ようすを見る（横へ回る）
    const mv = MOVES[skillOf(me.job)];
    if (mv.proj && dist > 2.8 && dist < 9 && Math.abs(dy) < 1.2 && me.cd <= 0 && rng() < L.aim) { o.skill = true; return { o, t: 0.1, tap: true }; }
    // 近い：技を出す
    if (dist < 1.6 && Math.abs(dy) < 1.3) {
      if (foe.pct > 85 && rng() < L.kill && safe(me, 'fs', ux, uz)) { o.strong = true; o.mx = ux * 0.4; o.mz = uz * 0.4; return { o, t: 0.1, tap: true }; } // 少しだけ倒す＝自動で前の強（相手の方へ）
      if (uz > 0.75 && rng() < 0.15) { o.atk = true; o.mz = 1; return { o, t: 0.1, tap: true }; } // 相手が手前＝下＋弱の足払い
      if (rng() < 0.25 && me.cd <= 0 && !mv.proj && safe(me, skillOf(me.job), ux, uz)) { o.skill = true; return { o, t: 0.1, tap: true }; }
      if (rng() < 0.25) { o.strong = true; return { o, t: 0.1, tap: true }; } // 止まって＝まわし斬り
      o.atk = true; return { o, t: 0.06, tap: true };
    }
    if (dist < 1.6 && dy > 1.2) { if (me.ground && rng() < 0.3) { o.atk = true; o.mz = -1; } else if (me.ground && rng() < 0.6) o.strong = true; else o.jump = true; return { o, t: 0.1, tap: true }; } // 上の相手：上＋弱の突き上げ・上の強
    if (!me.ground && dist < 1.8 && Math.abs(dy) < 1.6) { o.atk = true; o.mx = ux * 0.4; o.mz = uz * 0.4; return { o, t: 0.1, tap: true }; }
    // 近づく。ときどき横へ回りこむ
    if (rng() < L.circle) side = rng() < 0.5 ? 1 : -1;
    const k = dist > 3 && rng() < L.circle ? 0.6 : 0;
    [o.mx, o.mz] = unit(ux - uz * side * k, uz + ux * side * k);
    if (me.ground && (dy > 0.6 || rng() < L.jumpIn * 0.4) && dist < 6) o.jump = true;
    if (!mv.proj && dist > 3 && dist < 5.5 && me.cd <= 0 && rng() < L.aim * 0.3 && me.job === 'sword' && safe(me, 'sk_sword', ux, uz)) { o.skill = true; return { o, t: 0.1, tap: true }; }
    return { o, t: 0.12 + rng() * 0.1, tap: o.jump };
  }
  return {
    kind: 'npc',
    rank,
    read(S, side) {
      const me = S[side], foe = S[side === 'a' ? 'b' : 'a'];
      if (me.dead) return NPC0();
      wait -= 1 / 60;
      if (tap) { const t = tap; tap = null; return t; } // 押した次のコマははなす（押した瞬間を作る）
      if (wait <= 0 || (offStage(me) && wait > 0.06)) {
        const d = decide(me, foe, S); wait = d.t + L.think * (0.6 + rng() * 0.8) * (offStage(me) ? 0.2 : 1);
        if (d.tap) { const press = edge(me, { ...d.o }); hold = { ...NPC0(), mx: d.o.mx, mz: d.o.mz }; tap = { ...hold }; return press; }
        hold = d.o;
      }
      return edge(me, { ...hold });
    },
    dispose() {},
  };
}

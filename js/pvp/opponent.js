// 対戦の「入力を作る所」。決まり（js/pvp/rules.js の step）は、ふたりの入力 { mx, mz, jump, atk, strong, skill, guard } だけで動く（mx・mz は世界の向き）。
//   どの入力も同じ形：{ kind, read(S, side) → 入力, dispose() }。毎コマ（1/60 秒）read を呼ぶ。
//   人の操作（キー・スティック）は画面の向き（mx 右・my 奥）で返し、game.js がカメラの向きから世界の向き（mx・mz）に直す。NPC と通信は世界の向きで返す。
//   今は 自分＝keyInput（キーボード）か padInput（スマホのスティックとボタン）、相手＝npcInput（村人の NPC）。
//   人どうしの対戦にする時：相手の入力を通信で受け取る netInput を、この形（read・dispose）で書いて game.js の makeOpponent から返すだけ。
import { MOVES, makeRng, skillOf, LIM, SURF, RANGED } from './rules.js';

const NONE = () => ({ mx: 0, my: 0, mz: 0, jump: false, atk: false, strong: false, skill: false, guard: false });
const NPC0 = () => ({ ...NONE(), lock: true }); // NPC はいつも相手を見る

// キーボード：W A S D／矢印で 360 度動く・スペースでジャンプ・J 弱・K 強（走りながら＝前の強・止まって＝まわし斬り）・L スキル（2 段ジャンプのあと＝上昇）・Shift か U でガード（＋方向でよける）
export const KEYS = [['W A S D', '移動'], ['スペース', 'ジャンプ'], ['J', '弱'], ['K', '強（長押しでため）'], ['L', 'スキル'], ['Shift', 'ガード'], ['Q', '相手を見る'], ['向き', '＋技で技が変わる']];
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
      home = { l: base.style.left, b: base.style.bottom }; // 毎回とる（ボタンの設定で台の場所が変わるため）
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

// 村人の NPC。rank 1〜3：考える間（よみの速さ）・ガードとよけ・決め技をねらう・回りこむ・壁ぎわの動きがうまい
//   3D で近づく・回りこむ・技を出す・よける。場外はない（囲いがある）ので、壁ぎわに追い詰める・壁から離れる。
//   浮いた足場へはジャンプで乗る（相手が上にいる時）。相手が下にいる時は足場のふちから歩いて降りる。返す向きは世界の向き（mx・mz）
const LV = {
  1: { think: 0.34, guard: 0.08, dodge: 0.03, kill: 0.15, aggro: 0.45, aim: 0.5, jumpIn: 0.15, circle: 0.1 },
  2: { think: 0.2, guard: 0.28, dodge: 0.12, kill: 0.5, aggro: 0.7, aim: 0.75, jumpIn: 0.3, circle: 0.3 },
  3: { think: 0.09, guard: 0.5, dodge: 0.25, kill: 0.85, aggro: 0.9, aim: 0.95, jumpIn: 0.4, circle: 0.45 },
};
export function npcInput(rank = 2, seed = 'npc') {
  const L = LV[rank] || LV[2], rng = makeRng('pvp-npc:' + seed);
  let hold = NPC0(), wait = 0.5, tap = null, side = rng() < 0.5 ? 1 : -1;
  const unit = (x, z) => { const d = Math.hypot(x, z) || 1; return [x / d, z / d]; };
  const safe = () => true; // 場外がないので、前へ出る技はいつ出してもよい
  const wallNear = (f, k = 1.2) => LIM.x - Math.abs(f.x) < k || LIM.z - Math.abs(f.z) < k; // 壁ぎわか
  function decide(me, foe, S) {
    const o = NPC0(), dx = foe.x - me.x, dz = foe.z - me.z, dy = foe.y - me.y, dist = Math.hypot(dx, dz), [ux, uz] = unit(dx, dz);
    // 相手が倒れている（ダウン）：少し離れて待つ
    if (foe.dead || foe.down > 0) { if (dist < 3.5) [o.mx, o.mz] = unit(-dx - me.x * 0.3, -dz - me.z * 0.3); return { o, t: 0.25 }; }
    // 自分が壁ぎわで追い詰められている：壁にそって横へぬける（強いほどよくする）
    if (me.ground && wallNear(me) && dist < 2.6 && rng() < L.circle + 0.2) { const [cx, cz] = unit(-me.x, -me.z), sx = -uz * side, sz = ux * side; [o.mx, o.mz] = unit(cx + sx * 1.5, cz + sz * 1.5); if (rng() < 0.3) o.jump = true; return { o, t: 0.25, tap: o.jump }; }
    // 守る：相手が近くで技を出していたら ガードかよける（よけは横へ）
    if (foe.st === 'atk' && dist < 2.6 && Math.abs(dy) < 2 && me.ground) {
      if (rng() < L.dodge) { o.guard = true; o.mx = -uz * side; o.mz = ux * side; return { o, t: 0.2, tap: true }; }
      if (rng() < L.guard) { o.guard = true; return { o, t: 0.25 + rng() * 0.15 }; }
    }
    // 飛んでくる玉
    for (const p of S.proj) if (p.from === foe.side && Math.hypot(me.x - p.x, me.z - p.z) < 3.5 && rng() < L.guard + L.dodge) { if (me.ground && rng() < 0.5) { o.jump = true; o.mx = -uz * side; o.mz = ux * side; return { o, t: 0.15, tap: true }; } o.guard = true; return { o, t: 0.3 }; }
    // 相手が高い所（荷車・城壁の段・やぐら）：いちばん近いふちへ寄ってジャンプ。上に出たら横の入力をはなして乗る
    if (foe.ground && foe.on > 0 && me.on !== foe.on && (dy > 0.6 || (!me.ground && me.vy > -2)) && rng() < 0.5 + L.aggro * 0.5) {
      const s = SURF[foe.on], tx = Math.max(s.x0 + 0.6, Math.min(s.x1 - 0.6, me.x)), tz = Math.max(s.z0 + 0.6, Math.min(s.z1 - 0.6, me.z)), hd = Math.hypot(tx - me.x, tz - me.z);
      const over = me.x > s.x0 + 0.15 && me.x < s.x1 - 0.15 && me.z > s.z0 + 0.15 && me.z < s.z1 - 0.15;
      if (!me.ground && me.y > s.y1 + 0.05 && over) return { o, t: 0.03 };
      if (hd > 0.05) [o.mx, o.mz] = unit(tx - me.x, tz - me.z);
      if (me.ground && hd < 2.2) o.jump = true;
      if (!me.ground && me.vy < 1 && me.jumps > 0 && me.y < s.y1 + 0.3) o.jump = true;
      return { o, t: 0.03, tap: o.jump };
    }
    // 弓・魔法・呪術：近いと けり・足もとの技か、離れる。中くらいの間では 弱（速い玉）と 強（大きい玉）を撃つ
    if (RANGED.includes(me.job) && me.ground && Math.abs(dy) < 1.3) {
      if (dist < 2.2 && rng() < 0.6) {
        if (rng() < 0.5) { o.strong = true; return { o, t: 0.1, tap: true }; } // 止まって強＝下の技（わな・岩・呪いの輪）
        [o.mx, o.mz] = unit(-ux - uz * side * 0.6, -uz + ux * side * 0.6); if (rng() < 0.4) o.jump = true; return { o, t: 0.3, tap: o.jump };
      }
      if (dist < 9 && rng() < L.aim) { if (rng() < 0.35) { o.strong = true; o.mx = ux * 0.3; o.mz = uz * 0.3; } else o.atk = true; return { o, t: 0.1, tap: true }; }
    }
    if (rng() > L.aggro) { if (rng() < 0.5) { o.mx = -uz * side * 0.7; o.mz = ux * side * 0.7; } return { o, t: 0.25 }; } // ようすを見る（横へ回る）
    const mv = MOVES[skillOf(me.job)];
    if (mv.proj && dist > 2.8 && dist < 9 && Math.abs(dy) < 1.2 && me.cd <= 0 && rng() < L.aim) { o.skill = true; return { o, t: 0.1, tap: true }; }
    // 近い：技を出す
    if (dist < 1.6 && Math.abs(dy) < 1.3) {
      if (foe.hp < 25 && rng() < L.kill && safe(me, 'fs', ux, uz)) { o.strong = true; o.mx = ux * 0.4; o.mz = uz * 0.4; return { o, t: 0.1, tap: true }; } // 少しだけ倒す＝自動で前の強（相手の方へ）
      if (uz > 0.75 && rng() < 0.15) { o.atk = true; o.mz = 1; return { o, t: 0.1, tap: true }; } // 相手が手前＝下＋弱の足払い
      if (rng() < 0.25 && me.cd <= 0 && !mv.proj && safe(me, skillOf(me.job), ux, uz)) { o.skill = true; return { o, t: 0.1, tap: true }; }
      if (rng() < 0.25) { o.strong = true; return rng() < L.kill * 0.4 ? { o, t: 0.35 + rng() * 0.5 } : { o, t: 0.1, tap: true }; } // 止まって＝まわし斬り（ときどき ためてから）
      o.atk = true; return { o, t: 0.06, tap: true };
    }
    if (dist < 1.6 && dy > 1.2) { if (me.ground && rng() < 0.3) { o.atk = true; o.mz = -1; } else if (me.ground && rng() < 0.6) o.strong = true; else o.jump = true; return { o, t: 0.1, tap: true }; } // 上の相手：上＋弱の突き上げ・上の強
    if (!me.ground && dist < 1.8 && Math.abs(dy) < 1.6) { o.atk = true; o.mx = ux * 0.4; o.mz = uz * 0.4; return { o, t: 0.1, tap: true }; }
    // 近づく。ときどき横へ回りこむ。相手が壁ぎわなら、まん中側から寄って壁へ追い詰める
    if (rng() < L.circle) side = rng() < 0.5 ? 1 : -1;
    const k = dist > 3 && rng() < L.circle ? 0.6 : 0;
    [o.mx, o.mz] = unit(ux - uz * side * k, uz + ux * side * k);
    if (wallNear(foe, 2) && dist > 1.8) { const [cx, cz] = unit(-foe.x, -foe.z); [o.mx, o.mz] = unit(foe.x + cx * 1.6 - me.x, foe.z + cz * 1.6 - me.z); }
    if (dy < -1.2 && me.ground && me.on > 0) [o.mx, o.mz] = [Math.sign(dx) || 1, 0]; // 足場の上で相手が下：左右のふちから歩いて降りる
    if (me.ground && (dy > 0.6 || rng() < L.jumpIn * 0.4) && dist < 6) o.jump = true;
    if (!me.ground && me.vy < 1 && me.jumps > 0 && dy > 0.6 && dist < 4) o.jump = true; // 足場に届かない時は 2 段目
    if (!mv.proj && dist > 3 && dist < 5.5 && me.cd <= 0 && rng() < L.aim * 0.3 && me.job === 'sword' && safe(me, 'sk_sword', ux, uz)) { o.skill = true; return { o, t: 0.1, tap: true }; }
    return { o, t: 0.12 + rng() * 0.1, tap: o.jump };
  }
  return {
    kind: 'npc',
    rank,
    read(S, side) {
      const me = S[side], foe = S[side === 'a' ? 'b' : 'a'];
      if (me.dead || me.down > 0) return NPC0();
      wait -= 1 / 60;
      if (tap) { const t = tap; tap = null; return t; } // 押した次のコマははなす（押した瞬間を作る）
      if (wait <= 0) {
        const d = decide(me, foe, S); wait = d.t + L.think * (0.6 + rng() * 0.8);
        if (d.tap) { const press = { ...d.o }; hold = { ...NPC0(), mx: d.o.mx, mz: d.o.mz }; tap = { ...hold }; return press; }
        hold = d.o;
      }
      return { ...hold };
    },
    dispose() {},
  };
}

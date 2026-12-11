// テニス（テスト）：試合の進み（球の物理・当たり・得点）。画面・音・three.js は使わない。
//   2 人の「相手」（自分のキー操作・コンピューター・あとでネットの相手）は、毎コマ同じ形の入力を渡すだけ：
//     { mx, mz（走りたい向き。長さ 0..1）, swing（振る。押した時だけ true）, skill（スキルをためた分で使う）, aim（左右のねらい -1..1 か null）, skillKind（コンピューターだけ） }
//   オンライン（WebRTC・js/tennis/net.js）：部屋を作った人（ホスト）がふつうの試合（online なし）を回して球・点を決める。
//   相手（ゲスト）は view: true の試合を回す：自分の動き・トス・打った球は先に見せて（先読み）、点・相手の打球・ずれはホストから届いた物で直す。
import { COURT, SWING, EASY, SKILL_CHARGE, MOVE, LEVELS, DIVE, newBall, cloneBall, stepBall, trajectory, planHit, planServe, serveBox, inServeBox, inCourt, newScore, addPoint, isDeuceCourt, timingOf, serveGrade, SERVE_PERFECT, SMASH, sideSign, sideOf, rng, PHYS } from './rules.js';

const angDiff = (a, b) => { let d = (b - a) % (Math.PI * 2); if (d > Math.PI) d -= Math.PI * 2; if (d < -Math.PI) d += Math.PI * 2; return d; };
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
export const facingYaw = (side) => (side === 0 ? Math.PI : 0); // 相手の方を向く向き（村人の正面は +z）

function mkPlayer(side, skill, speedMul, easy = false) {
  return { side, x: 0, z: sideSign(side) * (COURT.halfL + 0.4), yaw: facingYaw(side), run: 0, swing: null, skill, charge: 0, armed: false, speedMul, easy, auto: null };
}

// online：友だちとの対戦（js/tennis/net.js）。自分はいつも side 0（手前）、相手は side 1。相手の動き・打った球・判定は受け取って再生する。
//   判定は「球を受ける側」だけがする（相手が打った球が自分の方へ来ている間＝ lastHitter が 1 の時）。自分が打った球の判定は相手から届く
export function makeMatch({ seed = 1, firstServer = 0, gamesToWin, skills = ['smash', 'smash'], speedMul = [1, 1], easy = [false, false], online = false, view = false } = {}) {
  if (view) online = true; // ゲストの画面：判定はしない（点はホストから）
  const rand = rng(seed);
  const M = {
    t: 0, phase: 'serve', phaseT: 0, ball: newBall(), live: false, held: true, toss: false,
    lastHitter: null, lastHitT: -1, bounces: 0, netTouched: false, serving: true, serveTry: 1, rally: 0,
    score: newScore(firstServer, gamesToWin), players: [mkPlayer(0, skills[0], speedMul[0], easy[0]), mkPlayer(1, skills[1], speedMul[1], easy[1])],
    events: [], pred: null, rand, judging: false, pointWinner: null, pointReason: '', lastShot: null,
    stats: { rallyMax: 0, just: [0, 0], skills: [0, 0], smash: [0, 0], points: [0, 0], aces: [0, 0] }, online, view, pendHit: null, fixN: 0,
  };
  const emit = (e) => { M.events.push({ ...e, t: M.t }); };
  const mine = () => !view && (!online || M.lastHitter === 1); // この端末で判定してよいか（ゲストの画面はしない）
  const predict = () => { const tr = trajectory(M.ball, 4); M.pred = tr.land ? { x: tr.land.x, z: tr.land.z, t: M.t + tr.land.t } : null; }; // 落ちる所の予想だけ（イン／アウトは、はねた時に決めて出す）

  // サーブの位置へ
  function servePos() {
    const sc = M.score, sv = sc.server, deuce = isDeuceCourt(sc), box = serveBox(sv, deuce), rc = 1 - sv;
    const rRight = sideSign(rc); // 奥の人の右は -x、手前の人の右は +x
    return [{ side: sv, x: box.fromX, z: sideSign(sv) * (COURT.halfL + 0.45) }, { side: rc, x: (deuce ? 1 : -1) * rRight * 1.9, z: sideSign(rc) * (COURT.halfL + 0.1) }];
  }
  function setupServe() {
    M.phase = 'serve'; M.phaseT = 0; M.live = false; M.held = true; M.toss = false; M.judging = false;
    M.lastHitter = null; M.bounces = 0; M.netTouched = false; M.serving = true; M.rally = 0; M.pred = null;
    for (const s of servePos()) { const p = M.players[s.side]; p.x = s.x; p.z = s.z; p.yaw = facingYaw(s.side); p.swing = null; p.auto = null; p.run = 0; }
    holdBall();
    emit({ type: 'serveReady', server: M.score.server, try: M.serveTry });
  }
  // 球はサーブの人の左手の前に
  function holdBall() {
    const p = M.players[M.score.server], s = sideSign(p.side);
    M.ball = newBall({ x: p.x + s * 0.12, y: 1.0, z: p.z - s * 0.42 });
  }
  function point(winner, reason, remote = false) {
    if (M.phase === 'point' || M.phase === 'over') return;
    M.judging = false; M.phase = 'point'; M.phaseT = 0; M.pointWinner = winner; M.pointReason = reason; M.pred = null;
    M.stats.points[winner]++; M.stats.rallyMax = Math.max(M.stats.rallyMax, M.rally);
    for (const p of M.players) { p.charge = 0; p.armed = false; } // 点が入ったらスマッシュは 0 から
    if (reason === 'エース') M.stats.aces[winner]++;
    const res = addPoint(M.score, winner);
    M.serveTry = 1;
    emit({ type: 'point', winner, reason, game: res.game, match: res.match, rally: M.rally, remote });
    // 次のサーブの位置へ歩いてもどる（自動）
    if (!M.score.done) for (const s of servePos()) M.players[s.side].auto = { x: s.x, z: s.z };
    else for (const p of M.players) p.auto = { x: p.x * 0.6, z: sideSign(p.side) * (COURT.halfL - 2) };
  }
  function fault(reason, remote = false) {
    if (M.phase === 'point' || M.phase === 'over') return;
    if (M.serveTry === 1) {
      M.serveTry = 2; M.judging = false; M.phase = 'point'; M.phaseT = 0.9; M.pointWinner = null; M.pointReason = reason; M.pred = null; // 少し間をおいて、セカンドサーブ
      emit({ type: 'fault', reason, server: M.score.server, remote });
      for (const s of servePos()) M.players[s.side].auto = { x: s.x, z: s.z };
    } else point(1 - M.score.server, 'ダブルフォルト', remote);
  }

  // 打てるか：相手が打った球が自分の陣地にあって、まだ 2 回はねていない。サーブはワンバウンドしてから
  const canHit = (p) => M.live && M.judging && M.lastHitter === 1 - p.side && sideOf(M.ball.p.z) === p.side && M.bounces < 2 && !(M.serving && M.bounces === 0) && !M.netTouched;

  function doHit(p, phase, inp, dive = false) {
    const sw = p.swing, b = M.ball, tm = timingOf(phase, p.easy);
    let kind = 'normal', skill = false;
    // 打ち方：スキル ＞ 高い球の強打 ＞ スワイプ（lob・slice・top）＞ ふつう
    const shot = inp && inp.shot;
    let aim = inp && inp.aim != null ? inp.aim : null;
    if (p.armed) { kind = p.skill; skill = true; }
    else if (b.p.y > 2.3 && shot !== 'lob') kind = 'smash'; // 高い球は上から打ちおろす（ロブのスワイプなら高く返す）
    else if (shot === 'lob' || shot === 'slice') kind = shot;
    else if (shot === 'topL' || shot === 'topR') { kind = 'top'; const left = -sideSign(p.side); if (aim == null) aim = (shot === 'topL' ? left : -left) * 0.8; } // スティックを倒していればその向き
    if (dive) { kind = 'dive'; skill = false; } // 届くか届かないかの球：飛びついて、まん中へゆるく返す
    else if (!skill && b.p.y < DIVE.pickY && kind !== 'lob') kind = 'pick'; // はねた直後・落ちる直前の低い球：すくい上げる（少しゆるい）
    if (dive) { // 球の方へすべりこむ（打ったあと少し動けない）
      const dx = b.p.x - p.x, dz = b.p.z - p.z, d = Math.hypot(dx, dz) || 1, go = Math.max(0, d - (p.easy ? EASY : SWING).reach * 0.6);
      p.slide = { vx: dx / d * go / DIVE.slide, vz: dz / d * go / DIVE.slide, t: DIVE.slide }; p.recover = DIVE.slide + DIVE.recover;
    }
    const opp = M.players[1 - p.side];
    const from = { ...b.p };
    const depth = inp && inp.depth != null ? inp.depth : null;
    const pl = planHit({ side: p.side, from, off: tm.off, justW: p.easy ? EASY.just : 0.38, aim, depth, kind, skill, opp, rand, power: kind === 'smash' && !skill ? 0.92 : 1 });
    b.v = pl.v; b.spin = { ...pl.spin }; b.rolling = false;
    M.lastHitter = p.side; M.lastHitT = M.t; M.bounces = 0; M.netTouched = false; M.serving = false; M.rally++;
    if (skill) { p.armed = false; p.charge = 0; M.stats.skills[p.side]++; }
    if (tm.word === 'just') M.stats.just[p.side]++;
    if (kind === 'smash') M.stats.smash[p.side]++;
    sw.hit = true; sw.contact = phase;
    M.lastShot = { side: p.side, kind, skill, t: M.t, power: pl.power, timing: tm.word, grade: pl.grade };
    if (view) M.pendHit = M.t; // 先に見せた打球（ホストの答えで直す）
    emit({ type: 'hit', side: p.side, kind, skill, timing: tm.word, grade: pl.grade, sweet: !!pl.sweet, power: pl.power, x: from.x, y: from.y, z: from.z, target: pl.target, ball: cloneBall(b) });
    predict();
  }
  // スマッシュのたまり：1 打ち返しで 1/SMASH.hits。満タンになった時に知らせる（ボタンが光る）
  // スマッシュのたまり：ラリーが続いている間の時間で（SMASH.secs 秒で満タン）。点が入ったら 0 から。満タンになった時に知らせる（ボタンが光る）
  function gain(p, dt) { if (p.armed || p.charge >= 1) return; p.charge = Math.min(1, p.charge + dt / SMASH.secs); if (p.charge >= 1) emit({ type: 'full', side: p.side }); }
  function doServe(p, inp) {
    const b = M.ball, sc = M.score, y = b.p.y;
    // 上がっている途中で当てた（トスの直後の早押し・連打）＝はやい。いちばん良いのは、落ちてきた球が打ち頃（2.55）を通る瞬間だけ
    const up = b.v.y > 0, d = Math.abs(y - 2.55);
    const q = y < 1.25 ? 0.05 : Math.min(up ? 0.6 : 1, clamp(1 - d / 0.95, 0.08, 1));
    const kind = p.armed && p.skill === 'smash' ? 'smash' : 'normal';
    const pl = planServe({ server: p.side, deuce: isDeuceCourt(sc), from: { ...b.p }, q, rand, kind });
    b.v = pl.v; b.spin = { ...pl.spin }; b.rolling = false;
    if (kind === 'smash') { p.armed = false; p.charge = 0; M.stats.skills[p.side]++; }
    M.live = true; M.judging = true; M.toss = false; M.held = false; M.lastHitter = p.side; M.lastHitT = M.t; M.bounces = 0; M.netTouched = false; M.serving = true; M.rally = 0;
    M.phase = 'rally'; M.phaseT = 0;
    p.swing.hit = true; p.swing.contact = 0.5;
    const word = up ? 'early' : q > 0.78 ? 'just' : y > 2.55 ? 'early' : 'late', grade = serveGrade(q, !up && d <= SERVE_PERFECT);
    if (word === 'just') M.stats.just[p.side]++;
    M.lastShot = { side: p.side, kind: kind === 'smash' ? 'smash' : 'serve', skill: kind === 'smash', t: M.t, power: 0.6 + q * 0.5, timing: word };
    if (view) M.pendHit = M.t;
    emit({ type: 'hit', side: p.side, kind: M.lastShot.kind, skill: kind === 'smash', serve: true, timing: word, grade, power: M.lastShot.power, x: b.p.x, y: b.p.y, z: b.p.z, target: pl.target, ball: cloneBall(b) });
    predict();
  }

  function movePlayer(p, mx, mz, dt) {
    if (p.recover > 0) {
      p.recover -= dt;
      if (p.slide && p.slide.t > 0) { const h = Math.min(dt, p.slide.t); p.slide.t -= h; p.x += p.slide.vx * h; p.z += p.slide.vz * h; p.run = 1; }
      else p.run = 0;
      const s = sideSign(p.side);
      p.x = clamp(p.x, -COURT.halfW - 3.6, COURT.halfW + 3.6);
      p.z = s > 0 ? clamp(p.z, 0.7, COURT.halfL + 4.5) : clamp(p.z, -COURT.halfL - 4.5, -0.7);
      return;
    }
    p.slide = null;
    let m = Math.hypot(mx, mz);
    const serving = p.swing && p.swing.type === 'serve';
    const isServer = M.phase === 'serve' && p.side === M.score.server;
    if (serving || isServer) m = 0;
    if (m > 0.06) {
      const want = Math.atan2(mx, mz), diff = angDiff(p.yaw, want);
      p.yaw += Math.sign(diff) * Math.min(Math.abs(diff), MOVE.turn * dt);
      // 体の向きにだけ進む（横歩き・後ろ歩きをしない）。向きがずれている間は、ずれた分だけゆっくり
      const fwd = Math.max(0, Math.cos(angDiff(p.yaw, want)));
      const sp = MOVE.speed * p.speedMul * Math.min(1, m) * (p.swing ? 0.3 : 1) * fwd * fwd;
      p.x += Math.sin(p.yaw) * sp * dt; p.z += Math.cos(p.yaw) * sp * dt;
      p.run = sp / MOVE.speed;
    } else {
      // 止まっている時・振る時は相手の方を向く
      const want = facingYaw(p.side), diff = angDiff(p.yaw, want);
      p.yaw += Math.sign(diff) * Math.min(Math.abs(diff), MOVE.turn * 0.7 * dt);
      p.run = 0;
    }
    const s = sideSign(p.side);
    p.x = clamp(p.x, -COURT.halfW - 3.6, COURT.halfW + 3.6);
    p.z = s > 0 ? clamp(p.z, 0.7, COURT.halfL + 4.5) : clamp(p.z, -COURT.halfL - 4.5, -0.7);
  }

  // 毎コマ。inputs は [手前の人, 奥の人]
  function step(dt, inputs) {
    M.t += dt; M.phaseT += dt; M.events = [];
    const P = M.players;
    if (M.phase === 'rally' && M.live) for (const p of P) gain(p, dt); // ラリー中の時間でスマッシュがたまる（両方の画面で同じ時計）
    // 入力：走る・振る・スキル
    P.forEach((p, i) => {
      const inp = inputs[i] || {};
      if (inp.skill && p.charge >= 1 && !p.armed && M.phase !== 'over') { if (inp.skillKind) p.skill = inp.skillKind; p.armed = true; emit({ type: 'arm', side: i, skill: p.skill }); }
      if (p.auto) {
        const dx = p.auto.x - p.x, dz = p.auto.z - p.z, d = Math.hypot(dx, dz);
        if (d < 0.08) { p.auto.done = true; movePlayer(p, 0, 0, dt); } else movePlayer(p, dx / d * Math.min(1, d / 0.5) * 0.75, dz / d * Math.min(1, d / 0.5) * 0.75, dt);
      } else movePlayer(p, inp.mx || 0, inp.mz || 0, dt);
      if (inp.swing && !p.swing && !p.auto && M.phase !== 'over') {
        if (M.phase === 'serve' && i === M.score.server) {
          if (M.held) { M.held = false; M.toss = true; const s = sideSign(p.side); M.ball = newBall({ x: p.x + s * 0.2, y: 1.35, z: p.z - s * 0.42 }, { x: 0, y: 5.3, z: 0 }); emit({ type: 'toss', side: i }); }
          else if (M.toss) { p.swing = { t0: M.t, type: 'serve', hand: 'over', hit: false, prevD: Infinity, jump: p.armed && p.skill === 'smash' }; emit({ type: 'swing', side: i, hand: 'over' }); }
        } else if (M.phase !== 'serve' || i !== M.score.server) {
          // 球の来る方で、右（フォア）か左（バック）か・高い球は上から
          const hand = handFor(p);
          p.swing = { t0: M.t, type: 'rally', hand: hand.hand, hy: hand.y, hit: false, prevD: Infinity, jump: p.armed && p.skill === 'smash' && hand.hand === 'over' }; // スマッシュで高い球は跳んで打つ
          emit({ type: 'swing', side: i, hand: hand.hand });
        }
      }
    });
    // 球
    if (M.toss) {
      stepBall(M.ball, dt, false);
      const server = P[M.score.server];
      if (online && M.score.server === 1) { if (M.ball.v.y < 0 && M.ball.p.y < 1.05) { M.ball.p.y = 1.05; M.ball.v.y = 0; } } // 相手のサーブ：打つか、もう一度のトスが届くまで待つ
      else if (!(server.swing && server.swing.type === 'serve') && M.ball.v.y < 0 && M.ball.p.y < 1.05) { M.toss = false; M.held = true; holdBall(); emit({ type: 'retoss', side: M.score.server }); }
    } else if (M.held) holdBall();
    else if (M.live) {
      const ev = stepBall(M.ball, dt, true);
      for (const e of ev) {
        if (e.type === 'net') { M.netTouched = true; emit({ type: 'net', x: e.x, y: e.y }); predict(); }
        if (e.type === 'bounce') { emit({ type: 'bounce', x: e.x, z: e.z, speed: Math.hypot(M.ball.v.x, M.ball.v.y, M.ball.v.z) }); if (M.judging) judgeBounce(e); }
      }
      if (M.judging && M.ball.rolling && mine()) point(M.lastHitter, '2バウンド');
    }
    // 当たり
    P.forEach((p, i) => {
      const sw = p.swing; if (!sw) return;
      const ph = (M.t - sw.t0) / SWING.dur;
      if (online && i === 1) { if (ph >= 1) p.swing = null; return; } // 相手の振りは見た目だけ（当たりは相手の端末から届く）
      if (sw.type === 'serve') {
        if (!sw.hit && ph >= 0.5) {
          if (M.toss && M.ball.p.y > 1.2) doServe(p, inputs[i]);
          else sw.hit = true; // 空ぶり（もう一度トス）
        }
      } else if (!sw.hit && ph >= (p.easy ? EASY : SWING).win0 && ph <= (p.easy ? EASY : SWING).win1 && canHit(p)) {
        const b = M.ball.p, d = Math.hypot(b.x - p.x, b.z - p.z);
        const W = p.easy ? EASY : SWING, inReach = d <= W.reach && b.y > DIVE.low && b.y < W.reachHigh;
        const canDive = !inReach && d <= W.reach + DIVE.extra && b.y > DIVE.low && b.y < 2.2; // 少し遠い：とびつき
        if (inReach && (d > sw.prevD + 1e-4 || ph >= W.win1 - 0.02 || d < SWING.body + 0.3)) doHit(p, ph, inputs[i]);
        else if (canDive && (d > sw.prevDD + 1e-4 || ph >= W.win1 - 0.02)) doHit(p, ph, inputs[i], true);
        sw.prevD = inReach ? d : Infinity; sw.prevDD = canDive ? d : Infinity;
      }
      if (ph >= 1) p.swing = null;
    });
    // 体に当たった（打てずに）
    if (M.live && M.judging && !view) for (const p of P) {
      if (M.lastHitter === p.side || (online && p.side === 1)) continue;
      const b = M.ball.p, d = Math.hypot(b.x - p.x, b.z - p.z);
      if (d < SWING.body && b.y < 2.0 && b.y > 0.1 && sideOf(b.z) === p.side) {
        M.ball.v.x *= -0.25; M.ball.v.z *= -0.25; M.ball.v.y = Math.min(M.ball.v.y, 0); M.ball.spin = { top: 0, side: 0 };
        emit({ type: 'body', side: p.side });
        point(1 - p.side, 'からだに当たった');
      }
    }
    // 長い間はねない球（念のため）
    if (M.phase === 'rally' && M.t - M.lastHitT > 7 && M.judging && mine()) point(M.lastHitter == null ? 0 : 1 - M.lastHitter, 'ミス');
    // 点のあと
    if (M.phase === 'point') {
      if (M.live && !M.ball.rolling) stepBall(M.ball, 0, false);
      const back = P.every((p) => !p.auto || p.auto.done);
      if (view) { /* ゲストの画面：次のサーブ・終わりはホストの合図で */ } else if (M.score.done) { if (M.phaseT > 2.4) { M.phase = 'over'; M.phaseT = 0; emit({ type: 'over', winner: M.score.winner }); } }
      else if (M.phaseT > 2.6 && back) setupServe();
      else if (M.phaseT > 4.5) setupServe();
    }
  }
  function judgeBounce(e) {
    M.bounces++;
    if (!mine()) return; // 自分が打った球：判定は相手の端末から届く
    const bs = sideOf(e.z), hitter = M.lastHitter;
    if (M.bounces === 1) {
      if (M.serving) {
        const box = serveBox(M.score.server, isDeuceCourt(M.score));
        if (M.netTouched) fault('ネット');
        else if (!inServeBox(box, e.x, e.z)) fault('フォルト');
        else predictAfter();
      } else if (bs === hitter) point(1 - hitter, M.netTouched ? 'ネット' : 'ミス');
      else if (!inCourt(e.x, e.z, bs)) point(1 - hitter, 'アウト');
      else predictAfter();
    } else if (M.bounces >= 2) {
      point(hitter, M.rally === 0 ? 'エース' : '2バウンド');
    }
  }
  function predictAfter() { M.pred = null; }
  // 振った時、球がどちらから来るか（自分の向きで右＝フォア）
  function handFor(p) {
    const yaw = facingYaw(p.side);
    const tr = M.live ? trajectory(M.ball, 0.6, 1 / 60) : { pts: [] };
    let best = { d: Infinity, x: M.ball.p.x, y: M.ball.p.y, z: M.ball.p.z };
    for (const q of tr.pts) { const d = Math.hypot(q.x - p.x, q.z - p.z); if (d < best.d) best = { d, x: q.x, y: q.y, z: q.z }; }
    const dx = best.x - p.x, dz = best.z - p.z;
    const lx = dx * Math.cos(yaw) - dz * Math.sin(yaw); // 村人から見た横（+ が左）
    return { hand: best.y > 2.3 ? 'over' : lx < 0 ? 'fore' : 'back', y: best.y };
  }

  // 確かめ・オンライン用：今の形（送る物）
  function snapshot() {
    return { t: M.t, phase: M.phase, ball: { p: { ...M.ball.p }, v: { ...M.ball.v }, spin: { ...M.ball.spin } }, live: M.live, held: M.held, score: JSON.parse(JSON.stringify(M.score)), players: M.players.map((p) => ({ x: p.x, z: p.z, yaw: p.yaw, run: p.run, swing: p.swing && { t0: p.swing.t0, type: p.swing.type, hand: p.swing.hand }, charge: p.charge, armed: p.armed, skill: p.skill })) };
  }
  // ---------- 相手の端末から届いた事（online の時だけ使う）。物の座標はもう自分の向き（相手は奥）に直してある ----------
  // 相手が打った：球の形をそのまま入れて、届くまでにかかった age 秒だけ先へ進める（はねた・ネットはここで判定）
  function remoteHit(ball, o = {}, age = 0) {
    if (M.phase === 'over') return;
    M.pendHit = null;
    if (o.serve && M.phase === 'point') setupServe(); // 点のあとの間がこちらだけ長かった時
    M.ball = cloneBall(ball); M.live = true; M.judging = true; M.toss = false; M.held = false;
    M.lastHitter = 1; M.lastHitT = M.t; M.bounces = 0; M.netTouched = false; M.serving = !!o.serve; M.phase = 'rally'; M.phaseT = 0;
    if (o.serve) M.rally = 0; else M.rally++;
    const p = M.players[1]; if (p.swing) { p.swing.hit = true; p.swing.contact = 0.5; }
    if (o.timing === 'just') M.stats.just[1]++;
    if (o.kind === 'smash') M.stats.smash[1]++;
    const sk = !!o.skill && o.kind === 'smash'; // 相手のひっさつスマッシュ（球は届いた形のまま。演出だけ両方の画面で同じに）
    if (sk) { p.armed = false; p.charge = 0; M.stats.skills[1]++; }
    M.lastShot = { side: 1, kind: o.kind || 'normal', skill: sk, t: M.t, power: o.power || 1, timing: o.timing || 'ok', grade: o.grade };
    emit({ type: 'hit', side: 1, kind: o.kind || 'normal', skill: sk, serve: !!o.serve, timing: o.timing || 'ok', grade: o.grade, power: o.power || 1, x: ball.p.x, y: ball.p.y, z: ball.p.z, remote: true });
    let left = clamp(age, 0, 0.6);
    M.remoteVis = { ball: cloneBall(M.ball), age: left, n: ((M.remoteVis && M.remoteVis.n) || 0) + 1 }; // 見た目用：打点から少し速めに再生して追いつく（game.js の visBall）
    while (left > 1e-4 && M.judging) { // 遅れた分を進める（はねた・ネットも見る）
      const h = Math.min(1 / 60, left); left -= h;
      for (const e of stepBall(M.ball, h, true)) { if (e.type === 'net') M.netTouched = true; if (e.type === 'bounce') judgeBounce(e); }
    }
    if (M.judging) predict();
  }
  function remoteSwing(hand, type) { const p = M.players[1]; p.swing = { t0: M.t, type: type === 'serve' ? 'serve' : 'rally', hand: hand || 'fore', hit: false, prevD: Infinity, jump: false }; emit({ type: 'swing', side: 1, hand: p.swing.hand, remote: true }); }
  function remoteToss() {
    if (M.phase === 'point') setupServe();
    if (M.phase !== 'serve' || M.score.server !== 1) return;
    const p = M.players[1], s = sideSign(1);
    M.held = false; M.toss = true; M.ball = newBall({ x: p.x + s * 0.2, y: 1.35, z: p.z - s * 0.42 }, { x: 0, y: 5.3, z: 0 }); emit({ type: 'toss', side: 1, remote: true });
  }
  function remoteRetoss() { if (M.phase === 'serve' && M.score.server === 1) { M.toss = false; M.held = true; holdBall(); } }
  // ゲストの画面：自分の打球の答え（ホストが決めた球）。先に見せた打球があればその球を差しかえるだけ（見た目は game.js がなめらかに寄せる）
  function confirmHit(ball, o = {}, age = 0) {
    if (M.phase === 'over') return;
    const predicted = M.pendHit != null && M.lastHitter === 0 && M.live;
    if (!predicted && o.serve && M.phase !== 'serve') setupServe();
    M.ball = cloneBall(ball); M.live = true; M.judging = true; M.toss = false; M.held = false;
    M.lastHitter = 0; M.bounces = 0; M.netTouched = false; M.serving = !!o.serve; M.phase = 'rally'; M.pendHit = null;
    if (!predicted) {
      M.lastHitT = M.t; M.phaseT = 0; if (o.serve) M.rally = 0; else M.rally++;
      if (o.timing === 'just') M.stats.just[0]++;
      if (o.kind === 'smash') M.stats.smash[0]++;
      const sk = !!o.skill && o.kind === 'smash';
      M.lastShot = { side: 0, kind: o.kind || 'normal', skill: sk, t: M.t, power: o.power || 1, timing: o.timing || 'ok', grade: o.grade };
      emit({ type: 'hit', side: 0, kind: o.kind || 'normal', skill: sk, serve: !!o.serve, timing: o.timing || 'ok', grade: o.grade, power: o.power || 1, x: ball.p.x, y: ball.p.y, z: ball.p.z, remote: true });
    }
    let left = clamp(age, 0, 0.6);
    while (left > 1e-4) { const h = Math.min(1 / 60, left); left -= h; for (const e of stepBall(M.ball, h, true)) { if (e.type === 'net') M.netTouched = true; if (e.type === 'bounce') M.bounces++; } }
    M.fixN++; predict();
  }
  // ゲストの画面：ホストの合図（次のサーブ・試合の終わり）
  function remoteServeReady() { if (M.phase !== 'serve' || !M.held) setupServe(); }
  function remoteOver(winner) { if (M.phase === 'over') return; M.phase = 'over'; M.phaseT = 0; M.live = false; emit({ type: 'over', winner, remote: true }); }
  setupServe();
  return Object.assign(M, { step, snapshot, setupServe, point, fault, remoteHit, remoteSwing, remoteToss, remoteRetoss, confirmHit, remoteServeReady, remoteOver });
}

// 球を打ちに行く所（コンピューターと「おまかせ移動」で使う）。はねたあと、打ちやすい高さに下りてくる所。
//   stand：そこに立つと球が利き手（フォア）か逆（バック）の横を通る位置。out：入らない球の予想
export function interceptFor(M, side) {
  const tr = trajectory(M.ball, 3.2, 1 / 60), p = M.players[side], s = sideSign(side);
  let pick = null, apex = null;
  const b0 = M.bounces || 0; // もうはねた分（道すじの数はこれから数える）
  for (const q of tr.pts) q.bounces += b0;
  if (tr.land && b0 > 0) tr.land = null;
  const right = s; // 手前の人の右は +x
  const sp = MOVE.speed * (p.speedMul || 1);
  const standOf = (q) => {
    const zc = (z) => (s > 0 ? clamp(z, 0.7, COURT.halfL + 4.5) : clamp(z, -COURT.halfL - 4.5, -0.7));
    const fore = { x: q.x - right * 1.05, z: zc(q.z + s * 0.2) }, back = { x: q.x + right * 1.0, z: zc(q.z + s * 0.2) };
    const df = Math.hypot(fore.x - p.x, fore.z - p.z), db = Math.hypot(back.x - p.x, back.z - p.z);
    return df <= db + 0.6 ? { st: fore, d: df } : { st: back, d: db };
  };
  // 打てる高さで、走って間に合ういちばん早い所（はねて上がる途中でもよい）。ネット近くにいる時はボレーも
  const nearNet = Math.abs(p.z) < 5;
  let best = null, bestLate = Infinity, stand = null;
  for (let i = 1; i < tr.pts.length; i++) {
    const q = tr.pts[i];
    if (sideOf(q.z) !== side || Math.abs(q.z) > COURT.halfL + 4.2) continue;
    const okB = (q.bounces === 1 && q.y > 0.68 && q.y < 1.9) || (nearNet && !M.serving && q.bounces === 0 && q.y > 0.6 && q.y < 1.9);
    if (!okB) continue;
    const c = standOf(q), late = c.d / sp + 0.12 - q.t;
    if (late <= 0) { pick = q; stand = c.st; break; }
    if (late < bestLate) { bestLate = late; best = { q, st: c.st }; }
  }
  // 打ちやすい高さに間に合わない：着地点の少し前（落ちる直前・はねた直後の低い所）で、間に合ういちばん早い所
  if (!pick) for (let i = 1; i < tr.pts.length; i++) {
    const q = tr.pts[i];
    if (sideOf(q.z) !== side || Math.abs(q.z) > COURT.halfL + 4.2) continue;
    const low = (q.bounces === 1 && q.y > 0.1 && q.y <= 0.68) || (q.bounces === 0 && !M.serving && q.y > 0.15 && q.y < 0.9);
    if (!low) continue;
    const c = standOf(q);
    if (c.d / sp + 0.12 - q.t <= 0) { pick = q; stand = c.st; break; }
  }
  if (!pick && best) { pick = best.q; stand = best.st; }
  if (!pick) { pick = apex || tr.pts.find((q) => q.bounces === 1) || tr.pts[tr.pts.length - 1]; if (!pick) return null; stand = standOf(pick).st; }
  const land = tr.land, out = land ? !inCourt(land.x, land.z, side) && !M.serving : false;
  return { ...pick, stand, out, land, t: pick.t };
}

// ---------- コンピューターの相手 ----------
export function makeNpc(levelKey = 'normal', seed = 7) {
  const L = LEVELS[levelKey] || LEVELS.normal, rand = rng(seed);
  const st = { seen: -1, reactAt: 0, plan: null, planAt: -1, miss: false, err: 0, letGo: false, aim: 0, skill: null, shot: null, serveAt: null, serveErr: 0 };
  function read(M, side) {
    const me = M.players[side], opp = M.players[1 - side], s = sideSign(side);
    const inp = { mx: 0, mz: 0, swing: false, skill: false, aim: null };
    const go = (x, z, k = 1) => { const dx = x - me.x, dz = z - me.z, d = Math.hypot(dx, dz); if (d > 0.12) { const m = Math.min(1, d / 0.6) * k; inp.mx = dx / d * m; inp.mz = dz / d * m; } };
    if (M.phase === 'serve') {
      if (M.score.server === side) {
        if (M.held) { if (st.serveAt == null) { st.serveAt = M.t + 0.8 + rand() * 0.7; st.serveErr = (rand() - 0.5) * 2 * L.timing * 2.2; } if (M.t >= st.serveAt) { inp.swing = true; st.serveAt = null; } }
        else if (M.toss && !me.swing) {
          const tc = SWING.dur * 0.5, b = M.ball, yF = b.p.y + b.v.y * tc - 0.5 * PHYS.g * tc * tc, vF = b.v.y - PHYS.g * tc;
          if (vF < 0 && yF <= 2.55 + st.serveErr) inp.swing = true;
        }
      } else go(me.x, me.z);
      return inp;
    }
    const incoming = M.live && M.judging && M.lastHitter === 1 - side;
    if (incoming && M.lastHitT !== st.seen) {
      st.seen = M.lastHitT; st.reactAt = M.t + L.react * (0.7 + 0.6 * rand()); st.plan = null;
      // ロブ・スライス・トップスピンは少し返しにくい（強いほど差は小さい）
      const tough = (M.lastShot && M.lastShot.skill && M.lastShot.kind === 'smash' ? SMASH.tough : { lob: 0.07, slice: 0.1, top: 0.06 }[M.lastShot && M.lastShot.kind] || 0) * (levelKey === 'hard' ? 0.5 : 1); // ひっさつスマッシュは返しにくい（でも返せる時もある）
      st.reactAt += tough;
      const skSmash = M.lastShot && M.lastShot.skill && M.lastShot.kind === 'smash';
      st.miss = rand() < (skSmash ? SMASH.npcMiss[levelKey] || SMASH.npcMiss.normal : L.miss + tough * 0.8);
 st.err = (rand() - 0.5) * 2 * L.timing; st.letGo = null;
      if (skSmash && st.miss) st.letGo = true; // ひっさつスマッシュの速さに追いつけない（見送る）。返せる時は、ふつうに追って返す
      const away = opp.x > 0.4 ? -1 : opp.x < -0.4 ? 1 : (rand() < 0.5 ? -1 : 1);
      st.aim = away * (0.45 + rand() * 0.5 * L.deep) + (rand() - 0.5) * L.aim * 0.55;
      // スキル：たまっていて、相手がネット前ならロブ・下がっていたらドロップ・高い球は強打・ほかはスピン
      st.skill = null;
      // 打ち方：相手がネット前ならロブ、ほかはトップスピン・スライスをときどき
      const SP = L.shots || {}, oz0 = Math.abs(opp.z), u = rand();
      st.shot = oz0 < 5 && rand() < (SP.lobNet || 0) ? 'lob' : u < (SP.top || 0) ? (st.aim < 0 === (s > 0) ? 'topL' : 'topR') : u < (SP.top || 0) + (SP.lob || 0) ? 'lob' : u < (SP.top || 0) + (SP.lob || 0) + (SP.slice || 0) ? 'slice' : null;
      if (me.charge >= 1 && rand() < L.skill) st.skill = 'smash'; // 特技はスマッシュだけ（ロブ・スピンはスワイプの打ち方）
    }
    if (incoming && M.t >= st.reactAt) {
      if (!st.plan || M.t - st.planAt > 0.2 || M.bounces !== st.planB) { st.plan = interceptFor(M, side); st.planAt = M.t; st.planB = M.bounces; }
      const pl = st.plan;
      if (pl) {
        if (st.letGo == null) st.letGo = false; // アウトかどうかは、はねるまで分からない（先に見送って、ばらさない）
        if (!st.letGo) {
          go(pl.stand.x, pl.stand.z);
          const tHit = pl.t - (M.t - st.planAt);
          const lead = SWING.dur * (0.5 + st.err) + (st.miss ? 0.3 : 0);
          if (!me.swing && tHit <= lead && tHit > -0.1) { inp.swing = true; inp.shot = st.shot; inp.aim = Math.max(-1.35, Math.min(1.35, st.aim)); if (st.skill) { inp.skill = true; inp.skillKind = st.skill; } }
        } else go(me.x * 0.7, s * (COURT.halfL - 0.2));
      }
      if (me.swing) { inp.aim = Math.max(-1.35, Math.min(1.35, st.aim)); inp.shot = st.shot; }
    } else if (!incoming) {
      // 打ったあとは、まん中のうしろへもどる
      const bx = M.ball.p.x;
      go(Math.max(-1.6, Math.min(1.6, bx * 0.3)), s * (COURT.halfL - 0.3), 0.85);
    }
    if (st.skill && me.armed === false && inp.swing) { inp.skill = true; inp.skillKind = st.skill; }
    return inp;
  }
  return { read, level: L };
}

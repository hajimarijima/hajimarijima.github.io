// テニス（テスト）：きまりと球の動き。three.js も画面も使わない（node のテストでも、あとで WebRTC の相手と同じ計算をする所でも使う）。
//   コートは z が前後（手前が自分＝ side 0 で z>0、奥が相手＝ side 1 で z<0）、x が左右、y が高さ。1 = 村人の 1/2 の背くらい（村人は 2）。
//   球：重力・空気抵抗・スピン（上がトップスピン＝落ちる・下がバックスピン＝浮く・横回転＝曲がる）・バウンド（回転で前へ伸びる／止まる）。
//   得点：0・15・30・40・デュース・アドバンテージ・ゲーム。GAMES_TO_WIN ゲーム先取で 1 セット。

export const COURT = { halfL: 10, halfW: 4, svc: 5.4, netH: 0.9, postH: 1.06, postX: 4.9, ballR: 0.11 };
// 線にふれたらイン：白線の幅 0.08（外側の端は境目から 0.04）＋ボールの半径。中心がここまでならイン
export const LINE_IN = 0.04 + COURT.ballR;
export const PHYS = { g: 9.8, drag: 0.014, magnus: 0.05, rest: 0.68, fric: 0.7, kick: 1.3, spinDecay: 0.12 };
export const GAMES_TO_WIN = 3;
export const SWING = { dur: 0.38, win0: 0.1, win1: 0.92, reach: 1.75, reachHigh: 3.1, body: 0.3 }; // 振る時間・当たる間・届く遠さ・体の太さ（コンピューター）
// 人が打つ時はゆるく：当たる間を広く・届く遠さを長く・ずれの割りを大きく（ジャストの幅が広い）。コンピューターの強さは変えない
export const EASY = { win0: 0.09, win1: 0.93, reach: 1.87, reachHigh: 3.18, div: 0.42, just: 0.4 }; // ふつうの難しさ（空振りが少し減る程度） // 振る時間・当たる間・届く遠さ・体の太さ
export const SKILL_CHARGE = 7; // （前の版：時間でたまる秒。今は使わない）
// ひっさつスマッシュ：ラリーが続いている間の時間でたまる（secs 秒で満タン・点が入ったら 0 から）。満タンでボタンが光り、押すと次の 1 球がスマッシュ
//   速く、相手のいない奥の隅へ。決まりやすいが、相手の近くに来れば返せる（コンピューターも少しは返す）
export const SMASH = { secs: 15, speed: 29, tough: 0.32, npcMiss: { easy: 0.85, normal: 0.7, hard: 0.55 } }; // npcMiss：コンピューターが返しそこねる割合
// PERFECT のさらに真ん中（表示は同じ PERFECT）：ロブはさらに奥・スライスはさらに手前・速さも少し上がる
export const SWEET = 0.07;
export const MOVE = { speed: 5.6, turn: 18 }; // 走る速さ・向きを変える速さ（ラジアン／秒）
// とびつき：届く遠さの少し外（extra まで）でも、振れば飛びついて打てる（返る球はゆるい）。slide 秒すべって、recover 秒は動けない
//   low：この高さまで低い球も打てる（はねた直後のすくい上げ）。pickY より低い球は「すくい」（返る球は少しゆるい）
export const DIVE = { extra: 1.0, slide: 0.26, recover: 0.42, low: 0.04, pickY: 0.12 }; // pickY：今まで低すぎて打てなかった高さだけ「すくい」

// ラケットのスキル（ボタン 1 つ。ためてから使う）。色は軌跡の光と衝撃の輪
export const SKILLS = {
  smash: { name: 'スマッシュ', desc: '次の 1 球が速く鋭い球。高い球は跳んで打つ', color: 0xff5a2e, css: '#ff6a3d' },
  lob: { name: 'ロブ', desc: '相手の頭の上をこえる高い球', color: 0x55c4ff, css: '#4cb8f5' },
  drop: { name: 'ドロップ', desc: 'ネットの前にぽとっと落ちる', color: 0x5ee08a, css: '#3fcf74' },
  spin: { name: 'スピン', desc: '曲がって、はねると横へ逃げる', color: 0xc07cff, css: '#b06cf5' },
};
export const SKILL_KEYS = Object.keys(SKILLS);

// コンピューターの強さ：反応の遅れ（秒）・走る速さ・打ちミス（からぶり・大きくずれる）の確率・ねらいのぶれ・スキルを使う確率
export const LEVELS = {
  easy: { name: 'やさしい', react: 0.45, speed: 0.68, miss: 0.24, timing: 0.34, aim: 1.8, skill: 0, deep: 0.55, shots: { top: 0.06, lob: 0.04, slice: 0.03, lobNet: 0.15 } },
  normal: { name: 'ふつう', react: 0.26, speed: 0.9, miss: 0.11, timing: 0.2, aim: 1.25, skill: 0.35, deep: 0.8, shots: { top: 0.2, lob: 0.07, slice: 0.08, lobNet: 0.4 } },
  hard: { name: 'つよい', react: 0.12, speed: 1.0, miss: 0.06, timing: 0.1, aim: 0.75, skill: 0.7, deep: 1, shots: { top: 0.3, lob: 0.08, slice: 0.12, lobNet: 0.55 } },
};
export const LEVEL_KEYS = Object.keys(LEVELS);

// 決まった種からの乱数（オンラインの時に両方で同じ結果にできる）
export function rng(seed = 1) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

export const sideSign = (side) => (side === 0 ? 1 : -1); // その人の陣地の z の向き
export const sideOf = (z) => (z >= 0 ? 0 : 1);
export const netHeightAt = (x) => { const k = Math.min(1, Math.abs(x) / COURT.postX); return COURT.netH + (COURT.postH - COURT.netH) * k * k; };

// ---------- 球 ----------
export function newBall(p = { x: 0, y: 1, z: 0 }, v = { x: 0, y: 0, z: 0 }, spin = { top: 0, side: 0 }) {
  return { p: { ...p }, v: { ...v }, spin: { ...spin }, rolling: false };
}
export const cloneBall = (b) => ({ p: { ...b.p }, v: { ...b.v }, spin: { ...b.spin }, rolling: b.rolling });

// dt 秒すすめる。起きたこと（bounce・net）を返す。useNet=false はネットを見ない（ねらいの計算用）
export function stepBall(b, dt, useNet = true) {
  const ev = [];
  const n = Math.max(1, Math.ceil(dt / (1 / 240))), h = dt / n, r = COURT.ballR;
  for (let i = 0; i < n; i++) {
    const { p, v, spin } = b;
    if (b.rolling) {
      const sp = Math.hypot(v.x, v.z), k = Math.max(0, 1 - 2.2 * h / Math.max(0.2, sp));
      v.x *= k; v.z *= k; v.y = 0; p.x += v.x * h; p.z += v.z * h; p.y = r; continue;
    }
    const sp = Math.hypot(v.x, v.y, v.z), hs = Math.hypot(v.x, v.z) || 1e-6;
    const hx = v.x / hs, hz = v.z / hs;
    let ax = -PHYS.drag * sp * v.x, ay = -PHYS.g - PHYS.drag * sp * v.y, az = -PHYS.drag * sp * v.z;
    // トップスピンは下へ・バックスピンは上へ（進む速さに比べて）。横回転は進む向きの右へ曲げる（side>0 で +x 寄り…進む向きから見て）
    ay -= PHYS.magnus * spin.top * hs;
    ax += PHYS.magnus * spin.side * hs * -hz; az += PHYS.magnus * spin.side * hs * hx;
    const pz = p.z;
    v.x += ax * h; v.y += ay * h; v.z += az * h;
    p.x += v.x * h; p.y += v.y * h; p.z += v.z * h;
    spin.top *= 1 - PHYS.spinDecay * h; spin.side *= 1 - PHYS.spinDecay * h;
    // ネット：z=0 をまたいだ時、その時の高さがネットの上より低ければ当たる
    if (useNet && (pz > 0) !== (p.z > 0) && pz !== 0) {
      const u = pz / (pz - p.z), yc = p.y - v.y * h * (1 - u), xc = p.x - v.x * h * (1 - u);
      if (Math.abs(xc) <= COURT.postX + 0.2 && yc - r < netHeightAt(xc)) {
        const s = pz > 0 ? 1 : -1;
        p.z = s * (r + 0.03); v.z = -v.z * 0.12; v.x *= 0.35; v.y = Math.min(v.y * 0.3, 0.6); spin.top = 0; spin.side = 0;
        ev.push({ type: 'net', x: xc, y: yc, z: 0 });
      }
    }
    if (p.y < r && v.y < 0) {
      p.y = r;
      const before = { x: p.x, z: p.z };
      v.y = -v.y * PHYS.rest;
      // 回転でのびる・止まる（トップスピンは前へ、バックスピンは手前へ）。横回転ははねた時に横へ
      v.x = v.x * PHYS.fric + hx * PHYS.kick * spin.top * 0.5 + -hz * PHYS.kick * spin.side * 0.5;
      v.z = v.z * PHYS.fric + hz * PHYS.kick * spin.top * 0.5 + hx * PHYS.kick * spin.side * 0.5;
      spin.top *= 0.4; spin.side *= 0.4;
      if (v.y < 0.6) { v.y = 0; b.rolling = true; }
      ev.push({ type: 'bounce', x: before.x, z: before.z, y: 0 });
    }
  }
  return ev;
}

// これからの道すじ（dt ごとの点）。最初にはねた所も返す
export function trajectory(b0, maxT = 3, dt = 1 / 60, useNet = true) {
  const b = cloneBall(b0), pts = [];
  let land = null, net = null, bounces = 0;
  for (let t = 0; t < maxT; t += dt) {
    const ev = stepBall(b, dt, useNet);
    for (const e of ev) { if (e.type === 'bounce') { bounces++; if (!land) land = { x: e.x, z: e.z, t: t + dt }; } if (e.type === 'net' && !net) net = { ...e, t: t + dt }; }
    pts.push({ t: t + dt, x: b.p.x, y: b.p.y, z: b.p.z, bounces });
    if (bounces >= 2 || b.rolling) break;
  }
  return { pts, land, net };
}
export const predictLanding = (b) => trajectory(b, 4).land;

// ---------- ねらった所へ打つ（空気抵抗・回転のあるまま、落ちる所が target になる速さを探す） ----------
//   from：打った所、target：はねてほしい所 {x,z}、T：だいたいの飛ぶ時間、spin：回転、clear：ネットの上にあける高さ
export function solveShot(from, target, T, spin = { top: 0, side: 0 }, clear = 0.25) {
  const r = COURT.ballR;
  let tries = 0, v = null;
  while (tries++ < 10) {
    v = { x: (target.x - from.x) / T, y: (r - from.y + 0.5 * PHYS.g * T * T) / T, z: (target.z - from.z) / T };
    for (let it = 0; it < 6; it++) {
      const tr = trajectory(newBall(from, v, spin), T * 2.5 + 1, 1 / 120, false);
      if (!tr.land) { v.y *= 0.9; continue; }
      const ex = target.x - tr.land.x, ez = target.z - tr.land.z, tl = tr.land.t;
      v.x += ex / tl; v.z += ez / tl;
      if (Math.abs(ex) + Math.abs(ez) < 0.05) break;
    }
    // ネットの上を通るか（コートの向こうへ打つ時だけ）
    if ((from.z > 0) === (target.z > 0)) break;
    const tr = trajectory(newBall(from, v, spin), T * 2.5 + 1, 1 / 120, false);
    let ok = true;
    for (let i = 1; i < tr.pts.length; i++) {
      const a = tr.pts[i - 1], c = tr.pts[i];
      if ((a.z > 0) !== (c.z > 0)) { const u = a.z / (a.z - c.z), y = a.y + (c.y - a.y) * u, x = a.x + (c.x - a.x) * u; ok = y - r >= netHeightAt(x) + clear; break; }
    }
    if (ok) break;
    T *= 1.12; // 低すぎた時は少し山なりに
  }
  return v;
}

// 打つ時の合い方：振り始めてから当たるまでの進み（0..1）。まん中（0.5）がちょうど。
//   早く振った（当たる時に振り終わりに近い）＝ early、遅れた（振り始めてすぐ当たる）＝ late
export function timingOf(phase, easy = false) {
  const div = easy ? EASY.div : 0.4, j = easy ? EASY.just : 0.38;
  const off = Math.max(-1, Math.min(1, (phase - 0.5) / div));
  return { off, word: off > j ? 'early' : off < -j ? 'late' : 'just' };
}
export const TIMING_WORD = { early: 'はやい', just: 'ジャスト！', late: 'おそい' };
// 当たりの良さ（打った後に球の近くへ出す文字）。良いほど速い球になる
export const GRADE = { perfect: 'PERFECT', good: 'GOOD', ok: 'OK', miss: 'MISS' };
export function gradeOf(off) { const a = Math.abs(off); return a <= 0.18 ? 'perfect' : a <= 0.42 ? 'good' : a <= 0.74 ? 'ok' : 'miss'; }
// サーブの PERFECT：落ちてくる球が打ち頃の高さ ±SERVE_PERFECT（m）の時だけ（60 コマで 4 コマ＝約 70 ミリ秒）。上がる途中の早押しはならない
export const SERVE_PERFECT = 0.07;
export function serveGrade(q, sweet = false) { return sweet ? 'perfect' : q > 0.65 ? 'good' : q > 0.35 ? 'ok' : 'miss'; }
// 打ち方（「打つ」ボタンのスワイプ）：タップ＝ふつう、上＝ロブ、下＝スライス、左右＝その向きへトップスピン
export const SHOTS = { normal: 'ふつう', lob: 'ロブ', slice: 'スライス', top: 'トップスピン', smash: 'スマッシュ', dive: 'とびつき', pick: 'すくい' };

// 打つ球を決める。side：打つ人、from：当たった所、off：合い方（-1..1）、aim：左右のねらい（-1..1、なければおまかせ）、kind：普通 or スキル名、opp：相手の位置
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export function planHit({ side, from, off = 0, justW = 0.38, aim = null, depth = null, kind = 'normal', skill = true, opp = null, power: pw = 1, rand = Math.random }) {
  const s = sideSign(side), toward = -s; // 相手の陣地は z の符号が -s
  const just = Math.abs(off) <= justW, grade = gradeOf(off), sweet = grade === 'perfect' && Math.abs(off) <= SWEET; // sweet：PERFECT のさらに真ん中（表示は同じ）
  let power = (sweet ? 1.22 : grade === 'perfect' ? 1.16 : just ? 1.06 : 1 - 0.42 * Math.abs(off)) * pw;
  // 左右：ねらい（スティック）があればそれ、なければ相手のいない方へ。早いと打つ人の左、遅いと右へずれる（打つ人から見て）。
  //   打つ人の左は、手前の人（-z を向く）なら -x、奥の人（+z を向く）なら +x
  const left = -s;
  let tx = aim != null ? aim * 3.1 : opp ? (opp.x > 0 ? -2.4 : 2.4) : (from.x > 0 ? -2 : 2);
  tx += left * off * 2.6 * (just ? 0.4 : 1);
  if (!just) tx += (rand() - 0.5) * 1.2 * Math.abs(off);
  let tz = toward * (COURT.halfL - 1.6 - (1 - Math.min(1, power)) * 3.2);
  let T, spin = { top: 0.55, side: 0 }, clear = 0.28;
  const dist = () => Math.hypot(tx - from.x, tz - from.z), spd = () => Math.min(1.1, power) + (sweet ? 0.1 : 0); // 真ん中は少し速い
  if (kind === 'smash' && skill) { tx = clamp(aim != null ? aim * 3.3 : opp ? (opp.x > 0 ? -3.2 : 3.2) : (from.x > 0 ? -3 : 3), -COURT.halfW + 0.4, COURT.halfW - 0.4); spin = { top: 0.7, side: 0 }; tz = toward * (COURT.halfL - 1.3); T = dist() / SMASH.speed; clear = 0.06; power = Math.max(power, 1.3); depth = null; } // ひっさつスマッシュ：速く鋭く、相手のいない奥の隅へ（合い方でずれない）
  else if (kind === 'smash') { spin = { top: 0.5, side: 0 }; tz = toward * (COURT.halfL - 1.3); T = dist() / 27; clear = 0.08; power = Math.max(power, 1.2); }
  else if (kind === 'lob' && skill) { spin = { top: 0.2, side: 0 }; tz = toward * (COURT.halfL - 1.2); T = 2.0; clear = 1.5; }
  else if (kind === 'lob') { spin = { top: 0.35, side: 0 }; tz = toward * (grade === 'perfect' ? COURT.halfL - (sweet ? 0.45 : 0.85) : COURT.halfL - 1.9 - (1 - Math.min(1, power)) * 2.2); T = sweet ? 1.55 : grade === 'perfect' ? 1.62 : 1.55; clear = 1.15; } // スワイプのロブ：高く深く。PERFECT はベースライン近く（真ん中はさらに奥・少し速い）
  else if (kind === 'slice') { spin = { top: -0.95, side: 0 }; tz = toward * (sweet ? 1.55 + rand() * 0.25 : grade === 'perfect' ? 1.9 + rand() * 0.5 : 4.2 + rand() * 1.4); T = dist() / (11.5 + 2 * spd()); clear = 0.12; } // 低く短く・はねが低い。PERFECT はネットすれすれの手前（真ん中はさらに手前）
  else if (kind === 'top') { const sd = tx >= 0 ? 1 : -1; spin = { top: 1.45, side: sd * 0.6 * -toward }; T = dist() / (14.5 + 3 * spd()); clear = 0.5; } // 曲がってすとんと落ちる
  else if (kind === 'drop') { spin = { top: -1.4, side: 0 }; tz = toward * (1.3 + rand() * 0.8); T = 1.05; clear = 0.22; }
  else if (kind === 'dive') { tx = (rand() - 0.5) * 1.6; tz = toward * (COURT.halfL - 5.2 + rand() * 1.0); spin = { top: 0.2, side: 0 }; T = 1.45 + rand() * 0.15; clear = 1.3; power = 0.6; } // とびつき：まん中へ高くふわっと（相手が返しやすい・打ちこまれやすい）
  else if (kind === 'pick') { tx = tx * 0.6; tz = toward * (COURT.halfL - 3.6 + rand() * 1.2); spin = { top: 0.35, side: 0 }; T = dist() / 11.5; clear = 0.55; power = Math.min(power, 0.85); } // すくい：低い所から持ち上げる（少しゆるい）
  else if (kind === 'spin') { const sd = tx >= 0 ? 1 : -1; spin = { top: 1.7, side: sd * 0.9 * -toward }; T = dist() / 15.5; clear = 0.45; }
  else T = dist() / (11 + 7 * spd());
  // 遅れ・早すぎで高く浮く／ネットに近くなる
  if (kind === 'normal' && !just && Math.abs(off) > 0.75) clear = 0.02 + rand() * 0.3;
  if (kind === 'dive' || (grade === 'perfect' && (kind === 'lob' || kind === 'slice'))) depth = null; // とびつきはねらえない・PERFECT のロブ／スライスは自分で一番奥／手前へ
  // ② 前後のねらい（スティックを前＝深く、後ろ＝浅く）。速さは変えない（時間を道のりに合わせる）
  if (depth != null && kind !== 'drop') {
    const d0 = dist(), az = Math.abs(tz);
    const dk = kind === 'slice' || kind === 'lob' ? 0.5 : 1; // スライス・ロブは少しだけ
    const nz = depth > 0 ? az + depth * dk * (COURT.halfL - 0.7 - az) : az + depth * dk * (az - 3.2);
    tz = toward * clamp(nz, 3.0, COURT.halfL - 0.7);
    if (kind !== 'lob') T *= dist() / Math.max(0.1, d0);
  }
  tx = Math.max(-COURT.halfW - 1.4, Math.min(COURT.halfW + 1.4, tx));
  const v = solveShot(from, { x: tx, z: tz }, T, spin, clear);
  return { v, spin, target: { x: tx, z: tz }, power, just, grade, sweet };
}

// サーブ：右（デュース）か左（アドバンテージ）のサービスエリアへ。q：合い方の良さ 0..1
export function serveBox(server, deuce) {
  // 手前の人（-z を向く）の右は +x。デュースのサーブは自分の右から、相手の右（＝こちらから見て左）の箱へ
  const s = sideSign(server), right = s; // 手前：右 = +x、奥：右 = -x
  const fromX = (deuce ? 1 : -1) * right * 1.1;
  const boxX = deuce ? -right : right; // 対角の箱の x の向き
  return { fromX, x0: boxX > 0 ? 0 : -COURT.halfW, x1: boxX > 0 ? COURT.halfW : 0, z0: -s * COURT.svc, z1: 0 };
}
export function inServeBox(box, x, z) {
  const zs = Math.min(box.z0, box.z1), ze = Math.max(box.z0, box.z1), r = LINE_IN;
  return x >= box.x0 - r && x <= box.x1 + r && z >= zs - r && z <= ze + r;
}
export function planServe({ server, deuce, from, q = 1, rand = Math.random, kind = 'normal' }) {
  const box = serveBox(server, deuce), s = sideSign(server);
  const midX = (box.x0 + box.x1) / 2;
  const err = (1 - q) * 1.6;
  const tx = midX + (box.x1 - box.x0) * 0.32 * (rand() - 0.5) * 2 * (0.5 + 0.5 * q) + (rand() - 0.5) * err * 2;
  const tz = -s * (COURT.svc - 0.8) + (rand() - 0.5) * err * 2.2 + -s * (q > 0.85 ? 0.3 : 0);
  const speed = kind === 'smash' ? 26 : 15 + 7 * q;
  const spin = { top: 0.6, side: 0 };
  const T = Math.hypot(tx - from.x, tz - from.z) / speed;
  const v = solveShot(from, { x: tx, z: tz }, T, spin, 0.06 + (1 - q) * 0.05 - (q < 0.45 ? 0.2 : 0));
  return { v, spin, target: { x: tx, z: tz }, box };
}

// 打った球がコートに入ったか（はねた所で決める）
export const inCourt = (x, z, side) => Math.abs(x) <= COURT.halfW + LINE_IN && Math.abs(z) <= COURT.halfL + LINE_IN && sideOf(z) === side;

// ---------- 得点 ----------
export function newScore(server = 0, gamesToWin = GAMES_TO_WIN) { return { pts: [0, 0], games: [0, 0], server, gamesToWin, winner: null, done: false }; }
export const isDeuceCourt = (sc) => (sc.pts[0] + sc.pts[1]) % 2 === 0;
// 1 点入れる。ゲームを取ったら game、セットを取ったら match を返す
export function addPoint(sc, side) {
  const o = 1 - side;
  sc.pts[side]++;
  const res = { game: null, match: null };
  if (sc.pts[side] >= 4 && sc.pts[side] - sc.pts[o] >= 2) {
    sc.games[side]++; sc.pts = [0, 0]; res.game = side; sc.server = 1 - sc.server;
    if (sc.games[side] >= sc.gamesToWin) { sc.winner = side; sc.done = true; res.match = side; }
  }
  return res;
}
const CALL = ['0', '15', '30', '40'];
// 表示の文字：['15','30']、デュース、アドバンテージ
export function pointText(sc) {
  const [a, b] = sc.pts;
  if (a >= 3 && b >= 3) {
    if (a === b) return { each: ['40', '40'], call: 'デュース' };
    return a > b ? { each: ['AD', '40'], call: 'アドバンテージ' } : { each: ['40', 'AD'], call: 'アドバンテージ' };
  }
  return { each: [CALL[a], CALL[b]], call: a === b && a > 0 ? `${CALL[a]}オール` : '' };
}

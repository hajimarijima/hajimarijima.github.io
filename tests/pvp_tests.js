'use strict';
// 対戦（pvp.html・ためし・管理者だけ）：リアルタイムの 3D 乱闘。吹っ飛びの計算・当たり判定・場外とストック・時間切れ・技を出す流れ・NPC・自分の装備・入口（管理者だけ）
const fs = require('fs');
const path = require('path');
const assert = require('assert');

module.exports = function pvpTests({ t, at, ROOT }) {
  const imp = (f) => import(require('url').pathToFileURL(path.join(ROOT, f)).href);
  const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
  const match = (R, ja = 'sword', jb = 'sword') => { const S = R.newMatch(R.makeFighter({ job: ja, lv: 20 }), R.makeFighter({ job: jb, lv: 20 })); S.start = 0; return S; };
  const run = (R, S, n, a = {}, b = {}) => { for (let i = 0; i < n && !S.over; i++) R.step(S, { a: typeof a === 'function' ? a(i) : a, b: typeof b === 'function' ? b(i) : b }); };

  // ふたりを置く（x・z。y は 0。向きは相手の方）
  const put = (R, S, ax, az, bx, bz) => { Object.assign(S.a, { x: ax, z: az }); Object.assign(S.b, { x: bx, z: bz }); S.a.yaw = R.yawTo(S.a, S.b); S.b.yaw = R.yawTo(S.b, S.a); };

  at('対戦：吹っ飛びの計算（% がたまるほど遠く・重いほど飛びにくい・のけぞりの長さ・3D の向きへ飛ぶ）', async () => {
    const R = await imp('js/pvp/rules.js');
    const mv = R.MOVES.fs;
    assert.ok(R.knockback(mv, 100) > R.knockback(mv, 50) && R.knockback(mv, 50) > R.knockback(mv, 0), '% がたまるほど速く飛ぶ');
    assert.ok(R.knockback(mv, 80, 1.2) < R.knockback(mv, 80, 1), '重いほど飛びにくい');
    assert.ok(R.knockback(R.MOVES.jab, 80) < R.knockback(mv, 80), '弱い攻撃は飛ばしにくい');
    assert.ok(R.hitstun(R.knockback(mv, 120)) > R.hitstun(R.knockback(mv, 10)), '強く飛ぶほど長くのけぞる');
    // 斜め奥にいる相手を前の強で打つと、その向き（斜め奥）へ飛ぶ。0% より 120% の方がずっと遠い
    const fly = (pct) => {
      const S = match(R); put(R, S, 0, 1, 0.92, 1 - 0.92); S.b.pct = pct;
      const d = { x: 0.707, z: -0.707 };
      run(R, S, 1, { strong: true, mx: d.x, mz: d.z }); run(R, S, 90);
      return { along: (S.b.x - 0.92) * d.x + (S.b.z - 0.08) * d.z, side: Math.abs((S.b.x - 0.92) * d.z - (S.b.z - 0.08) * d.x) };
    };
    const near = fly(0), far = fly(120);
    assert.ok(near.along > 0.3 && far.along > near.along * 2.5, `0%: ${near.along.toFixed(2)} / 120%: ${far.along.toFixed(2)}`);
    assert.ok(far.side < far.along * 0.2, '打たれた向き（3D）へまっすぐ飛ぶ');
  });

  at('対戦：当たり判定 3D（距離と角度・高さ・届かない／うしろは当たらない・技は相手の方へ・ガード・無敵・矢）', async () => {
    const R = await imp('js/pvp/rules.js');
    const f = { x: 0, y: 0, z: 0 };
    assert.ok(R.sphereHitsBody({ x: 0.9, y: 1, z: 0, r: 0.55 }, f) && !R.sphereHitsBody({ x: 1.0, y: 1, z: 0, r: 0.55 }, f), '横の距離');
    assert.ok(R.sphereHitsBody({ x: 0, y: 1, z: -0.9, r: 0.55 }, f) && R.sphereHitsBody({ x: 0, y: 2.3, z: 0, r: 0.55 }, f) && !R.sphereHitsBody({ x: 0, y: 2.5, z: 0, r: 0.55 }, f), '奥行き・高さ');
    const hitAt = (bx, bz, a = { atk: true }) => { const S = match(R); put(R, S, 0, 0, bx, bz); run(R, S, 1, a); run(R, S, 15); return S; };
    assert.ok(hitAt(1.1, 0).b.pct > 0 && hitAt(0, -1.1).b.pct > 0 && hitAt(-0.78, 0.78).b.pct > 0, 'どの向きでも、近いと（相手の方へ出して）当たる');
    assert.strictEqual(hitAt(2.4, 0).b.pct, 0, '届かないと当たらない');
    assert.strictEqual(hitAt(0, 2.4).b.pct, 0, '奥へも届かないと当たらない');
    // 角度：前を向いて出した玉は、横やうしろの相手には当たらない
    const S0 = match(R); put(R, S0, 0, 0, 0, 1.1); S0.a.yaw = Math.PI / 2;
    const [c] = R.hitSpheres(S0.a, R.MOVES.jab); assert.ok(!R.sphereHitsBody(c, S0.b) && R.sphereHitsBody(c, { x: 1.1, y: 0, z: 0 }), '向いている方だけ');
    assert.ok(R.sphereHitsBody(R.hitSpheres(S0.a, R.MOVES.ds)[0], S0.b), 'まわし斬りは まわりぜんぶ');
    // スティックの向きで技が変わる（上＝奥・下＝手前・横＝左右）。少しだけ倒した時は自動
    const pick = (inp, air = false) => { const S = match(R); put(R, S, 0, 0, 3, 3); if (air) { S.a.y = 2; S.a.ground = false; S.a.on = -1; } run(R, S, 1, inp); return S.a.mv; };
    const table = [[{ strong: true, mx: 1 }, 'fs'], [{ strong: true, mx: -1 }, 'fs'], [{ strong: true, mz: -1 }, 'us'], [{ strong: true, mz: 1 }, 'ds'], [{ strong: true }, 'ds'], [{ strong: true, mx: 0.3 }, 'fs'],
      [{ atk: true, mx: 1 }, 'jab'], [{ atk: true }, 'jab'], [{ atk: true, mz: -1 }, 'jup'], [{ atk: true, mz: 1 }, 'jlow'], [{ atk: true, mz: -0.4 }, 'jab'], [{ atk: true, mx: 0.8, mz: -0.5 }, 'jab'], [{ atk: true, mx: 0.5, mz: -0.8 }, 'jup']];
    for (const [inp, want] of table) assert.strictEqual(pick(inp), want, JSON.stringify(inp));
    for (const [inp, want] of [[{ atk: true, mx: 1 }, 'fair'], [{ strong: true, mz: -1 }, 'uair'], [{ atk: true, mz: 1 }, 'dair'], [{ strong: true }, 'fair']]) assert.strictEqual(pick(inp, true), want, '空中 ' + JSON.stringify(inp));
    assert.ok(R.stickDir(0.45, 0) === null && R.stickDir(0.6, 0) === 'side' && R.stickDir(0, -0.6) === 'up' && R.stickDir(0, 0.6) === 'down', '遊びの範囲');
    { const S = match(R); put(R, S, 0, 0, 3, 3); run(R, S, 1, { atk: true, mz: -1 }); assert.ok(Math.abs(Math.cos(S.a.yaw) + 1) < 1e-6, '上＝奥へ出す'); run(R, S, 30); run(R, S, 1, { atk: true, mz: 1 }); assert.ok(Math.abs(Math.cos(S.a.yaw) - 1) < 1e-6, '下＝手前へ出す'); }
    // 突き上げは上の相手に・足払いは低く当たって浮かせる
    { const S = match(R); put(R, S, 0, 0, 0, -0.7); S.b.y = 1.2; S.b.ground = false; S.b.vy = 0; run(R, S, 1, { atk: true, mz: -1 }); run(R, S, 10); assert.ok(S.b.pct > 0 && S.b.vy > 0, '突き上げが上の相手に当たる'); }
    { const S = match(R); put(R, S, 0, 0, 0, 1.2); run(R, S, 1, { atk: true, mz: 1 }); run(R, S, 10); assert.ok(S.b.pct > 0 && !S.b.ground, '足払いで浮かせる'); }
    // 上にいる相手には上の強
    const U = match(R); put(R, U, 0, 0, 0.3, 0); U.b.y = 1.5; U.b.ground = false; U.b.vy = 0;
    run(R, U, 1, { strong: true }); assert.strictEqual(U.a.mv, 'us');
    // ガード：% はふえず、盾がへる
    const G = match(R); put(R, G, 0, 0, 0.8, 0.8);
    run(R, G, 3, {}, { guard: true }); const sh0 = G.b.shield;
    run(R, G, 1, { atk: true }, { guard: true }); run(R, G, 12, {}, { guard: true });
    assert.ok(G.b.pct === 0 && G.b.shield < sh0, 'ガードで受ける');
    const I = match(R); put(R, I, 0, 0, 1.1, 0); I.b.inv = 1;
    run(R, I, 1, { atk: true }); run(R, I, 12);
    assert.strictEqual(I.b.pct, 0, '無敵の間は当たらない');
    // 飛び道具（弓）は斜めの遠くまで届く
    const P = match(R, 'bow'); put(R, P, -3, 2, 3, -2);
    run(R, P, 1, { skill: true }); run(R, P, 40);
    assert.ok(P.b.pct > 0, '矢が届く');
  });

  at('対戦：場外とストック（前後左右と上下の線・出てくる・最後のストックで負け・自分で落ちる・足場にめり込まない・強い技で場外）', async () => {
    const R = await imp('js/pvp/rules.js');
    const S = match(R);
    S.b.x = R.STAGE.blast.x + 1; run(R, S, 1);
    assert.strictEqual(S.b.stocks, R.STOCKS - 1); assert.ok(S.b.dead > 0 && S.a.kos === 1 && S.b.pct === 0);
    run(R, S, 100);
    assert.ok(!(S.b.dead > 0) && S.b.inv > 0 && Math.abs(S.b.x) < 1, '少しあとで上から出てくる（しばらく無敵）');
    S.b.z = -R.STAGE.blast.z - 1; S.b.ground = false; run(R, S, 1);
    assert.strictEqual(S.b.stocks, R.STOCKS - 2, '奥の線の外も場外');
    run(R, S, 100); S.b.y = R.STAGE.blast.bottom - 1; S.b.ground = false; run(R, S, 1);
    assert.ok(S.over && S.winner === 'a', '最後のストックで負け');
    // 歩いて手前のふちから落ちると場外まで落ちる
    const W = match(R); put(R, W, 0, 3, 3, -3);
    run(R, W, 100, { mz: 1 });
    assert.strictEqual(W.a.stocks, R.STOCKS - 1, '自分で落ちても場外');
    // 足場の下からは入れない・奥の段は横から入れない（めり込まない）
    const U = match(R); U.a.x = 0; U.a.z = 0; U.a.y = R.STAGE.main.y0 - R.BODY.h - 0.1; U.a.ground = false; U.a.on = -1; U.a.vy = 20;
    run(R, U, 6);
    assert.ok(U.a.y + R.BODY.h <= R.STAGE.main.y0 + 1e-6, '下から足場に入らない');
    const st = R.SURF.find((x) => x.id === 'step'), T = match(R); put(R, T, 0, 0, 6, 3);
    run(R, T, 60, { mz: -1 });
    assert.ok(T.a.z >= st.z1 + R.BODY.w - 1e-6 && T.a.y === 0, '段に横から入らない');
    run(R, T, 1, { jump: true, mz: -1 }); run(R, T, 14, { mz: -1 }); run(R, T, 60);
    assert.ok(T.a.ground && SURF_ID(R, T.a) === 'step' && Math.abs(T.a.y - st.y1) < 1e-6, 'ジャンプで段に上がる');
    // 強い技で、% が高い相手を場外へ（奥へも）
    const K = match(R); put(R, K, 5, -2, 5, -3.3); K.b.pct = 180;
    run(R, K, 1, { strong: true, mz: -0.4 }); run(R, K, 240); // 少しだけ倒す＝自動（走りながら＝前の強）
    assert.ok(K.b.stocks === R.STOCKS - 1, '% が高いと強い技で場外（奥へ）');
  });
  const SURF_ID = (R, f) => (R.SURF[f.on] || {}).id;

  at('対戦：時間切れ・動き（360 度走る・進む向きを向く・止まると相手を向く・2 段ジャンプ・うすい板・上昇）', async () => {
    const R = await imp('js/pvp/rules.js');
    let S = match(R); S.time = 0.01; S.a.stocks = 2; run(R, S, 2);
    assert.ok(S.over && S.winner === 'b');
    S = match(R); S.time = 0.01; S.a.pct = 30; S.b.pct = 60; run(R, S, 2);
    assert.strictEqual(S.winner, 'a');
    S = match(R); S.time = 0.01; run(R, S, 2);
    assert.strictEqual(S.winner, 'draw');
    // 360 度：斜め奥へ走ると、そちらへ進み、そちらを向く
    S = match(R); put(R, S, 0, 2, 5, 2);
    const d = { x: -0.6, z: -0.8 }; run(R, S, 30, { mx: d.x, mz: d.z });
    const mx = S.a.x, mz = S.a.z - 2, ml = Math.hypot(mx, mz);
    assert.ok(ml > 2 && Math.abs(mx / ml - d.x) < 0.05 && Math.abs(mz / ml - d.z) < 0.05, '走った向きへ進む');
    assert.ok(Math.abs(Math.sin(S.a.yaw) - d.x) < 0.02 && Math.abs(Math.cos(S.a.yaw) - d.z) < 0.02, '進む向きを向く');
    run(R, S, 20); const fy = R.yawTo(S.a, S.b); assert.ok(Math.abs(Math.atan2(Math.sin(S.a.yaw - fy), Math.cos(S.a.yaw - fy))) < 0.01, '止まると相手を向く');
    // いつも相手を見る（lock）：入＝横へ走っても相手を向いたまま。切＝技は近くの相手へ少しだけ向き直る
    S = match(R); put(R, S, 0, 2, 4, 2);
    run(R, S, 20, { mz: -1, lock: true }); { const w = R.yawTo(S.a, S.b); assert.ok(S.a.z < 1 && Math.abs(Math.atan2(Math.sin(S.a.yaw - w), Math.cos(S.a.yaw - w))) < 0.06, 'ロック入：横へ動いても相手を向く'); }
    run(R, S, 10, { mz: 1 }); assert.ok(Math.abs(Math.cos(S.a.yaw) - 1) < 0.02, 'ロック切：進む向きを向く');
    // 突進・連続技で前へ出ても、相手の手前で止まる（体が重ならない）
    for (const mv of [['skill'], ['atk', 'atk', 'atk'], ['strong']]) {
      S = match(R); S.a.job = 'sword'; put(R, S, -3, 0, 0.2, 0); let minD = 9;
      for (const k of mv) { run(R, S, 1, { [k]: true, mx: 1 }); for (let i = 0; i < 30; i++) { R.step(S, { a: { mx: 1 }, b: {} }); minD = Math.min(minD, Math.hypot(S.a.x - S.b.x, S.a.z - S.b.z)); } }
      assert.ok(minD >= R.GAP - 0.05, mv.join('+') + '：相手の手前で止まる ' + minD.toFixed(2));
    }
    S = match(R); put(R, S, 0, 0, 1.1, 0); S.a.yaw = Math.PI / 2 + 0.8; run(R, S, 1, { atk: true }); assert.ok(Math.abs(S.a.yaw - Math.PI / 2) < 1e-6, 'ロック切：近くなら相手へ向き直る（小さい角度）');
    S = match(R); put(R, S, 0, 0, 1.1, 0); S.a.yaw = -Math.PI / 2; run(R, S, 1, { atk: true }); assert.ok(Math.abs(S.a.yaw - (-Math.PI / 2 + R.TURN.max)) < 1e-6 || Math.abs(S.a.yaw - (-Math.PI / 2 - R.TURN.max)) < 1e-6, 'ロック切：うしろの相手へは少しだけ');
    S = match(R); put(R, S, 0, 0, 1.1, 0); S.a.yaw = -Math.PI / 2; run(R, S, 1, { atk: true, lock: true }); assert.ok(Math.abs(S.a.yaw - Math.PI / 2) < 1e-6, 'ロック入：技は相手の方へ');
    // 2 段ジャンプ（3 段目はない）
    S = match(R);
    run(R, S, 1, { jump: true }); run(R, S, 15); const y1 = S.a.y;
    run(R, S, 1, { jump: true }); run(R, S, 1); assert.ok(S.a.vy > 10 && S.a.jumps === 0, '2 段目');
    run(R, S, 10); run(R, S, 1, { jump: true }); run(R, S, 1); assert.ok(S.a.vy < 10, '3 段目はない');
    assert.ok(y1 > 1);
    // うすい板：下から通りぬけて上に乗る
    const pl = R.SURF.find((x) => x.id === 'plat2');
    S = match(R); put(R, S, 4.6, 0, -4, 3);
    run(R, S, 1, { jump: true }); run(R, S, 18); run(R, S, 1, { jump: true }); run(R, S, 90);
    assert.ok(S.a.ground && SURF_ID(R, S.a) === 'plat2' && Math.abs(S.a.y - pl.y1) < 1e-6, 'うすい板に乗る');
    // 2 段ジャンプのあとのスキル＝上昇。着地まで 1 回
    S = match(R); S.a.x = 0; S.a.y = 2; S.a.ground = false; S.a.on = -1; S.a.jumps = 0;
    run(R, S, 1, { skill: true }); assert.ok(S.a.vy > 12 && S.a.helpless, '上昇');
    run(R, S, 40); assert.ok(!S.a.ground && S.a.mv === null, '上昇が終わって落ちている');
    run(R, S, 1, { skill: true }); assert.ok(S.a.mv !== 'rise' && S.a.helpless, '着地まで 2 回目はない');
    run(R, S, 120); assert.ok(S.a.ground && !S.a.helpless, '着地でもどる');
  });

  at('対戦：NPC 3D（つよいほど勝つ・ふちで止まる・場外から戻る・奥行きも使う）・自分の装備が効く', async () => {
    const R = await imp('js/pvp/rules.js'), O = await imp('js/pvp/opponent.js');
    let zUse = 0;
    const duel = (ra, rb, seed) => {
      const S = R.newMatch(R.makeFighter({ job: 'sword', lv: 20 }), R.makeFighter({ job: 'sword', lv: 20 }));
      const A = O.npcInput(ra, 'ta' + seed), B = O.npcInput(rb, 'tb' + seed);
      let n = 0, z0 = 9, z1 = -9; while (!S.over && n++ < 60 * 200) { R.step(S, { a: A.read(S, 'a'), b: B.read(S, 'b') }); S.ev.length = 0; if (!S.b.dead) { z0 = Math.min(z0, S.b.z); z1 = Math.max(z1, S.b.z); } }
      assert.ok(S.over, '試合は終わる');
      zUse = Math.max(zUse, z1 - z0);
      return S.winner;
    };
    let w3 = 0; for (let i = 0; i < 8; i++) if (duel(1, 3, i) === 'b') w3++;
    assert.ok(w3 >= 6, `つよい（3）は よわい（1）に勝つ：${w3}/8`);
    assert.ok(zUse > 3, '奥・手前にも動く（回りこむ）');
    // ふちで止まる：相手が手前のふちの外にいても、自分は落ちない
    const S = R.newMatch(R.makeFighter({ job: 'sword' }), R.makeFighter({ job: 'sword' })); S.start = 0;
    const B = O.npcInput(3, 'edge'); S.b.x = 0; S.b.z = 3;
    for (let i = 0; i < 150; i++) { Object.assign(S.a, { x: 0, z: 6.2, y: 0, vy: 0, ground: false }); R.step(S, { a: {}, b: B.read(S, 'b') }); }
    assert.strictEqual(S.b.stocks, R.STOCKS, 'ふちから落ちない');
    // 場外から戻る（横・奥・手前）
    let back = 0;
    const spots = [[9.5, 0], [-9.8, 1], [0, 6.8], [2, -7], [9, 6], [-9, -6.3]];
    spots.forEach(([x, z], i) => {
      const T = R.newMatch(R.makeFighter({ job: 'sword' }), R.makeFighter({ job: 'knight' })); T.start = 0;
      const N = O.npcInput(3, 'rec' + i); Object.assign(T.b, { x, z, y: 0.5, ground: false, on: -1, jumps: 1 }); T.a.x = -2; T.a.z = 0;
      for (let k = 0; k < 240; k++) R.step(T, { a: {}, b: N.read(T, 'b') });
      if (T.b.stocks === R.STOCKS) back++;
    });
    assert.ok(back >= 5, `場外から戻る ${back}/6`);
    // 自分の装備・紋章が効く（冒険の kit と同じ形）
    const base = R.makeFighter({ job: 'sword', lv: 20 });
    const armed = R.makeFighter({ job: 'sword', lv: 20, kit: { emb: 'aegis', forge: { boss_w: 3, b75_l: 2 }, play: { hp: 10 } } });
    assert.ok(armed.pow > base.pow && armed.spdMul > base.spdMul && armed.weight > base.weight, '武器で技が強く・足で速く・HP で重く');
    assert.ok(armed.pow <= 1.3 && armed.weight <= 1.3 && armed.spdMul <= 1.2, '差は小さめ（腕前で勝てる）');
    assert.ok(R.power(armed) > R.power(base));
    assert.ok(R.NPCS.length >= 3 && R.NPCS.every((n) => R.RANK[n.rank] && n.name && Number.isInteger(n.skin) && R.SKILL_OF[n.job]));
  });

  t('対戦：管理者だけ（遊ぶのタイル・ページの関所）・入力を作る所は分けてある（人どうしに替えられる）・受け口は使わない・スキルは魔法陣・決まりの言葉', () => {
    const m = read('js/play/main.js');
    assert.ok(/const pvpOn = !guest && bagStaff;/.test(m), 'タイルは管理者（bagStaff）だけ');
    assert.ok(/\.\.\.\(pvpOn \? \['pvp'\] : \[\]\)/.test(m) && /pvp: \['swords', '対戦'\]/.test(m) && /if \(k === 'pvp'\) \{ location\.assign\('pvp\.html'\); return; \}/.test(m));
    const h = read('pvp.html');
    assert.ok(/<script src="js\/loginwall\.js"><\/script>/.test(h) && /js\/pvp\/app\.js/.test(h) && /viewport-fit=cover/.test(h));
    const a = read('js/pvp/app.js'), r = read('js/pvp/rules.js'), g = read('js/pvp/game.js'), o = read('js/pvp/opponent.js'), x = read('js/pvp/fx.js'), ps = read('js/pvp/pose.js');
    assert.ok(/W\.me\.staff/.test(a) && /canPlay\(\{ local, staff \}\)/.test(a) && /showLocked/.test(a), 'ほかの人は「準備中」');
    assert.ok(/export const canPlay = \(\{ local, staff \}\) => !!\(local \|\| staff\)/.test(r), 'config で皆に開くスイッチはまだない');
    assert.ok(/'admin'/.test(a), '管理者は admin と出す');
    assert.ok(/makeOpponent/.test(g) && /opp\.read\(S, 'b'\)/.test(g) && /export function npcInput/.test(o) && /export function keyInput/.test(o) && /export function padInput/.test(o), '入力は read(S, side) の形（NPC・人・通信を入れ替えられる）');
    assert.ok(!/from '\.\/game|document|window/.test(r), '決まりは画面を使わない');
    const code = [a, r, g, o, x, ps].join('\n').replace(/\/\/.*$/gm, '');
    assert.ok(!/fetch\(|apiBase|\/play\/coin|worker/.test(code), '受け口・島コインは使わない');
    assert.ok(/e\.mv\.startsWith\('sk_'\)[^\n]*fx\.sigil\(/.test(g) && /function sigilTex/.test(x) && !/stage3d/.test(code), 'スキルは足元の魔法陣から出す（12/19 本人）');
    assert.ok(/ため[^\n]*振り[^\n]*残心/.test(ps) && /h1:/.test(ps) && /h2:/.test(ps) && /thrust:/.test(ps) && /heavy:/.test(ps) && /f\.jabN % 2/.test(ps), '技の動き：ため・振り・残心。弱は段ごとに振り方が変わる');
    assert.ok(/makeTrail/.test(g) && /hitStop = Math\.max\(hitStop/.test(g) && /fx\.stars\(/.test(g) && /fx\.wind\(/.test(g) && /pv-dmg/.test(g) && /emissive/.test(g), '軌跡・ヒットストップ・星・風の線・ダメージの数字・白く光る');
    assert.ok(/FX_MAX = \d+/.test(x) && /room\(/.test(x), '粒の数に上限（重くしない）');
    assert.ok(!/pvp/i.test(read('tools/webhook/worker.mjs')), '受け口は変えない');
    for (const f of ['pvp.html', 'js/pvp/app.js', 'js/pvp/game.js', 'js/pvp/rules.js', 'js/pvp/opponent.js', 'js/pvp/fx.js', 'js/pvp/pose.js']) assert.ok(!/マイクラ|マインクラフト|スマブラ|スマッシュ|大乱闘/.test(read(f)), f + '：使わない言葉');
    for (const f of fs.readdirSync(path.join(ROOT, 'js', 'pvp'))) assert.ok(!/fullscreen|ads|banner|popup|track/i.test(f), 'ファイル名 ' + f);
    assert.ok(/height:100dvh/.test(g), 'スマホは高さいっぱい');
    assert.ok(/LOCK_KEY = 'town\.pvp\.lock'/.test(g) && /localStorage\.setItem\(LOCK_KEY/.test(g) && /e\.code === 'KeyQ'/.test(g) && /id="pvlock"/.test(g) && /lock: lockOn/.test(g) && /\['Q', '相手を見る'\]/.test(o), 'いつも相手を見る：Q とボタンで切り替え・覚えておく・キーの一覧に出す');
    assert.ok(/\.pv-lock\.on\{[^}]*box-shadow/.test(g), '入の時は光る');
    assert.ok(/class="pv-stage" id="pvst">[^\n]*class="pv-pad"/.test(g) && /\.pv-pad\{position:absolute;inset:0/.test(g) && /\.pv-b\{[^}]*border-radius:50%/.test(g) && /id="pvbase"/.test(g) && /export function padInput\(stick, knob, buttons, base = null\)/.test(o), 'スマホの操作は舞台の上に重ねる（丸いボタン・指を置いた所に出るスティック）');
    assert.ok(/\.pv-cdm\{[^}]*conic-gradient/.test(g) && /setProperty\('--cd'/.test(g) && /classList\.add\('ready'\)/.test(g), 'スキルの待ち時間（時計回りに晴れる・使えるとキラッ）');
    assert.ok(/\.pv-b::before\{[^}]*radial-gradient/.test(g) && /\.pv-b::after\{[^}]*linear-gradient/.test(g) && /\.pv-b\.on\{[^}]*translateY/.test(g) && /pv-rip/.test(g) && /navigator\.vibrate/.test(g), 'ボタンは縁・ツヤ・影。押すと沈んで光の輪');
    assert.ok(/R\.SURF/.test(g) && /toWorld\(/.test(g) && /const yaw = 0;/.test(g) && !/lockOn &&[^\n]*yaw/.test(g), '3D：足場は決まりと同じ形・操作は画面のまま・カメラはいつも正面（回りこまない・相手を見るでも変えない）');
    assert.ok(!/shake|Math\.random\(\)[^;]*cam\./.test(g.replace(/\/\/.*$/gm, '')) && /if \(kick\.t < 0\.2\)/.test(g), 'カメラは強く当たった時だけ 0.2 秒小さくはねる（乱数で揺らさない）');
    for (const cls of ['pv-lock', 'pv-go', 'pv-rt', 'pv-keys', 'pv-rules p', 'pv-cn', 'pv-back', 'pv-b', 'pv-big', 'pv-clock', 'pv-dmg']) assert.ok(new RegExp('\\.' + cls + '\\{[^}]*white-space:nowrap').test(g), cls + ' は 1 行');
  });
};

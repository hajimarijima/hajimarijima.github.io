'use strict';
// 対戦（pvp.html・ためし・管理者だけ）：リアルタイムの 3D 乱闘。吹っ飛びの計算・当たり判定・囲い（場外なし）と体力・ハート・時間切れ・技を出す流れ・NPC・自分の装備・入口（管理者だけ）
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
    // 少し奥にいる相手を前の強で打つと、その向きへ飛ぶ。体力が少ないほどずっと遠い（舞台は横に長く、奥行きはせまい）
    const fly = (pct) => {
      const d = { x: 0.97, z: -0.243 }, bx = -5 + 0.92 * d.x, bz = 0.4 + 0.92 * d.z;
      const S = match(R); put(R, S, -5, 0.4, bx, bz); S.b.hp = R.HP - pct / 1.6; S.b.pct = pct;
      run(R, S, 1, { strong: true, mx: d.x, mz: d.z }); run(R, S, 90);
      return { along: (S.b.x - bx) * d.x + (S.b.z - bz) * d.z, side: Math.abs((S.b.x - bx) * d.z - (S.b.z - bz) * d.x) };
    };
    const near = fly(0), far = fly(80);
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
    { const S = match(R); put(R, S, 0, -1.1, 0, 1.1); run(R, S, 1, { atk: true }); run(R, S, 15); assert.strictEqual(S.b.pct, 0, '奥へも届かないと当たらない'); }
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

  at('対戦：場外なし（囲いで跳ね返る・どの高さでも出ない）・体力 0 でダウン（ハート −1・起き上がると満タン）・最後のハートで負け・足場にめり込まない', async () => {
    const R = await imp('js/pvp/rules.js');
    assert.ok(!R.isOut && !R.STAGE.blast, '場外の線はない');
    // 囲い：強く飛ばされても内側で跳ね返る
    const S = match(R); put(R, S, 6, 0, 3, 0); S.a.x = 6; Object.assign(S.a, { vx: 25, vy: 6, ground: false, on: -1, st: 'tumble', stun: 1 });
    let wall = 0, maxX = 0; for (let i = 0; i < 40; i++) { R.step(S, {}); maxX = Math.max(maxX, S.a.x); wall += S.ev.filter((e) => e.t === 'wall').length; S.ev.length = 0; }
    assert.ok(maxX <= R.LIM.x + 1e-9 && S.a.vx <= 0 && wall === 1, '壁で跳ね返る（1 回・小さな火花の出来事） ' + maxX.toFixed(2));
    for (const [vx, vz, vy] of [[-30, 0, 20], [0, 30, 4], [0, -30, 25]]) { const T = match(R); Object.assign(T.a, { vx, vy, vz, ground: false, on: -1, st: 'tumble', stun: 2 }); for (let i = 0; i < 120; i++) { R.step(T, {}); assert.ok(Math.abs(T.a.x) <= R.LIM.x + 1e-9 && Math.abs(T.a.z) <= R.LIM.z + 1e-9 && T.a.y + R.BODY.h <= R.WALL.ceil + 1e-9, '囲いの外へ出ない'); } assert.ok(T.a.y > -0.01, '床の下へも落ちない'); }
    // 歩いて手前へ：柵の手前で止まる
    const W = match(R); put(R, W, 0, 3, 3, -3); run(R, W, 100, { mz: 1 });
    assert.ok(Math.abs(W.a.z - R.LIM.z) < 1e-6 && W.a.ground && W.a.stocks === R.STOCKS, '手前の柵で止まる（落ちない）');
    // 体力 0：ダウン（ハート −1）→ 起き上がると満タン・少し無敵
    const D = match(R); put(R, D, 0, 0, 1.1, 0); D.b.hp = 2;
    run(R, D, 1, { atk: true }); run(R, D, 3);
    assert.ok(D.b.down > 0 && D.b.stocks === R.STOCKS - 1 && D.a.kos === 1 && D.b.hp === 0, 'ダウン');
    run(R, D, 1, { atk: true }); run(R, D, 10); assert.strictEqual(D.b.stocks, R.STOCKS - 1, '倒れている間は当たらない');
    run(R, D, 150); assert.ok(!(D.b.down > 0) && D.b.hp === R.HP && D.b.inv > 0 && D.b.st === 'idle', '起き上がると満タン');
    // 倒れた体（頭はうしろ）も相手と重ならない
    { const E = match(R); put(R, E, 0, 0, 1.1, 0); E.b.hp = 1; run(R, E, 1, { atk: true, mx: 1 }); let minD = 9; for (let i = 0; i < 90; i++) { R.step(E, { a: { mx: 1 }, b: {} }); if (E.b.down > 0 && E.b.ground) { const d = R.fwd(E.b.yaw); minD = Math.min(minD, Math.hypot(E.a.x - (E.b.x - d.x * 0.8), E.a.z - (E.b.z - d.z * 0.8))); } } assert.ok(minD >= R.GAP + 0.3, '倒れた体と重ならない ' + minD.toFixed(2)); }
    // 最後のハートで負け
    const L = match(R); put(R, L, 0, 0, 1.1, 0); L.b.stocks = 1; L.b.hp = 1; run(R, L, 1, { atk: true }); run(R, L, 5);
    assert.ok(L.over && L.winner === 'a', '最後のハートで負け');
    // 足場の下からは入れない（めり込まない）
    const U = match(R); U.a.x = 0; U.a.z = 0; U.a.y = R.STAGE.main.y0 - R.BODY.h - 0.1; U.a.ground = false; U.a.on = -1; U.a.vy = 20;
    run(R, U, 6);
    assert.ok(U.a.y + R.BODY.h <= R.STAGE.main.y0 + 1e-6, '下から足場に入らない');
    // 戦場：正方形の地面＋地面に立つ高い所（城壁の段・荷車・やぐら・土のう）。浮いた足場はない（やぐらの床は 4 本の柱の上）
    const F = R.SURF[0]; assert.ok(F.id === 'field' && F.x1 - F.x0 === F.z1 - F.z0 && F.y1 === 0, '正方形の地面');
    const id = (k) => R.SURF.find((x) => x.id === k);
    assert.ok(id('rampart').solid && id('cart').solid && id('sandbag').solid && !id('tower').solid, '城壁の段・荷車・土のう・やぐら');
    for (const s of R.SURF.slice(1)) { const held = s.y0 === 0 || R.SURF.filter((q) => q.id.startsWith('post') && q.y1 === s.y0 && q.x0 >= s.x0 - 1e-9 && q.x1 <= s.x1 + 1e-9 && q.z0 >= s.z0 - 1e-9 && q.z1 <= s.z1 + 1e-9).length === 4; assert.ok(held, s.id + '：地面か柱に立っている'); assert.ok(s.x0 >= -R.WALL.x - 1e-9 && s.x1 <= R.WALL.x + 1e-9 && s.z0 >= -R.WALL.z - 1e-9 && s.z1 <= R.WALL.z + 1e-9, s.id + '：囲いの中'); }
  });
  const SURF_ID = (R, f) => (R.SURF[f.on] || {}).id;

  at('対戦：時間切れ・動き（360 度走る・進む向きを向く・止まると相手を向く・2 段ジャンプ・うすい板・上昇）', async () => {
    const R = await imp('js/pvp/rules.js');
    let S = match(R); S.time = 0.01; S.a.stocks = 2; S.a.hp = R.HP; S.b.hp = 5; run(R, S, 2);
    assert.ok(S.over && S.winner === 'b', '時間切れ：ハートが多い方');
    S = match(R); S.time = 0.01; S.a.hp = 50; S.b.hp = 20; run(R, S, 2);
    assert.strictEqual(S.winner, 'a', '時間切れ：同じハートなら体力が多い方');
    S = match(R); S.time = 0.01; run(R, S, 2);
    assert.strictEqual(S.winner, 'draw');
    // 360 度：斜め奥へ走ると、そちらへ進み、そちらを向く
    S = match(R); put(R, S, 0, 1.1, 5, 1.1);
    const d = { x: -0.94, z: -0.34 }; run(R, S, 30, { mx: d.x, mz: d.z });
    const mx = S.a.x, mz = S.a.z - 1.1, ml = Math.hypot(mx, mz);
    assert.ok(ml > 2 && Math.abs(mx / ml - d.x) < 0.05 && Math.abs(mz / ml - d.z) < 0.05, '走った向きへ進む');
    assert.ok(Math.abs(Math.sin(S.a.yaw) - d.x) < 0.02 && Math.abs(Math.cos(S.a.yaw) - d.z) < 0.02, '進む向きを向く');
    run(R, S, 20); const fy = R.yawTo(S.a, S.b); assert.ok(Math.abs(Math.atan2(Math.sin(S.a.yaw - fy), Math.cos(S.a.yaw - fy))) < 0.01, '止まると相手を向く');
    // いつも相手を見る（lock）：入＝横へ走っても相手を向いたまま。切＝技は近くの相手へ少しだけ向き直る
    S = match(R); put(R, S, 0, 1, 4, 1);
    run(R, S, 20, { mz: -1, lock: true }); { const w = R.yawTo(S.a, S.b); assert.ok(S.a.z < 0 && Math.abs(Math.atan2(Math.sin(S.a.yaw - w), Math.cos(S.a.yaw - w))) < 0.06, 'ロック入：横へ動いても相手を向く'); }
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
    // 高い所：荷車へはジャンプで乗る（横からはめり込まない）・やぐらの床は下から 2 段ジャンプで通りぬけて乗る・城壁の段は低い段から上がる
    const cart = R.SURF.find((x) => x.id === 'cart'), tw = R.SURF.find((x) => x.id === 'tower'), rp = R.SURF.find((x) => x.id === 'rampart');
    S = match(R); put(R, S, 4.6, 2.2, -4, 4); run(R, S, 40, { mz: -1 });
    assert.ok(S.a.ground && SURF_ID(R, S.a) === 'field' && S.a.z >= cart.z1 + R.BODY.w - 1e-6, '荷車の横からは入らない');
    run(R, S, 1, { jump: true, mz: -1 }); run(R, S, 12, { mz: -1 }); run(R, S, 60);
    assert.ok(S.a.ground && SURF_ID(R, S.a) === 'cart' && Math.abs(S.a.y - cart.y1) < 1e-6, '荷車に乗る');
    S = match(R); put(R, S, 0, -3.2, 4, 4); run(R, S, 1, { jump: true }); run(R, S, 14); run(R, S, 1, { jump: true }); run(R, S, 90);
    assert.ok(S.a.ground && SURF_ID(R, S.a) === 'tower' && Math.abs(S.a.y - tw.y1) < 1e-6, 'やぐらの床に下から乗る');
    run(R, S, 60, { mz: 1 }); run(R, S, 60); assert.ok(S.a.ground && SURF_ID(R, S.a) === 'field', 'やぐらから歩いて降りる');
    S = match(R); put(R, S, -5.9, -2.6, 4, 4); run(R, S, 1, { jump: true, mz: -1 }); run(R, S, 40, { mz: -1 }); run(R, S, 1, { jump: true, mz: -1 }); run(R, S, 12, { mz: -1 }); run(R, S, 60);
    assert.ok(S.a.ground && SURF_ID(R, S.a) === 'rampart' && Math.abs(S.a.y - rp.y1) < 1e-6, '城壁の段を上がる');
    // 上＋スキル＝上へ上がる技（空中でも出る）。着地まで 1 回
    S = match(R); S.a.x = 0; S.a.y = 2; S.a.ground = false; S.a.on = -1; S.a.jumps = 0;
    run(R, S, 1, { skill: true, mz: -1 }); assert.ok(S.a.mv === 'sk_sword_u' && S.a.vy > 12 && S.a.helpless, '上昇');
    run(R, S, 40); assert.ok(!S.a.ground && S.a.mv === null, '上昇が終わって落ちている');
    S.a.cd = 0; run(R, S, 1, { skill: true, mz: -1 }); assert.ok(S.a.mv === null && S.a.helpless, '着地まで 2 回目はない');
    run(R, S, 120); assert.ok(S.a.ground && !S.a.helpless, '着地でもどる');
  });

  at('対戦：職業ごとの技（弓・魔法は近くで剣を振らない・スキルは向きで 4 つ・待ち時間は技ごと・上のスキルで高い所へ）', async () => {
    const R = await imp('js/pvp/rules.js');
    const use = (job, inp, setup) => { const S = R.newMatch(R.makeFighter({ job }), R.makeFighter({ job: 'sword' })); S.start = 0; put(R, S, 0, 0, 3, 0); if (setup) setup(S); run(R, S, 1, inp); return S; };
    for (const job of Object.keys(R.SKILLS)) {
      const L = R.moveList(job), names = new Set([L.skill.n, L.skill.side, L.skill.up, L.skill.down]);
      assert.strictEqual(names.size, 4, job + '：スキルは 4 つちがう');
      for (const [d, inp] of [['n', {}], ['side', { mx: 1 }], ['up', { mz: -1 }], ['down', { mz: 1 }]]) assert.strictEqual(use(job, { skill: true, ...inp }).a.mv, R.SKILLS[job][d], job + ' スキル ' + d);
      assert.ok(R.DESC[job] && R.DESC[job].length <= 18, job + '：説明は 1 行');
      for (const row of Object.values(L)) for (const n of Object.values(row)) assert.ok(n && n.length <= 6, job + '：技の名前は 6 字まで ' + n);
    }
    const cds = new Set(Object.values(R.SKILLS.mage).map((k) => R.MOVES[k].cd)); assert.ok(cds.size >= 3, '待ち時間は技ごと');
    { const S = use('mage', { skill: true }); assert.ok(Math.abs(S.a.cdMax - R.MOVES.sk_mage.cd) < 1e-9, 'ボタンの待ち時間は出した技の長さ'); }
    // 弓・魔法・呪術：弱・強・上は飛び道具か魔法。近くで剣を振らない
    for (const job of R.RANGED) for (const slot of ['jab', 'jab3', 'fs', 'us', 'ds', 'jup', 'jlow', 'fair', 'uair', 'dair']) { const mv = R.MOVES[R.jobMove(job, slot)]; assert.ok(mv.proj || mv.style, job + ' ' + slot + ' は剣を振らない'); }
    // 弓：弱＝速い矢・強＝強い矢（遠くまで）・上＝上へ射つ・矢の雨は相手の上から降る・わなは足もとに置く
    { const S = use('bow', { atk: true }); run(R, S, 30); assert.ok(S.b.pct > 0, '弱の矢が届く'); }
    { const S = use('bow', { atk: true, mz: -1 }, (T) => { T.b.x = 0; T.b.z = -2; }); run(R, S, 6); assert.ok(S.proj.some((p) => p.vy > 5), '上へ射つ'); }
    { const S = use('bow', { skill: true }, (T) => { T.b.x = 4; T.b.z = -2; }); run(R, S, 20); assert.ok(S.proj.length >= 3 && S.proj.every((p) => p.vy < 0 && Math.hypot(p.x - 4, p.z + 2) < 2.2), '矢の雨'); run(R, S, 60); assert.ok(S.b.pct > 0, '矢の雨が当たる'); }
    { const S = use('bow', { strong: true }); run(R, S, 20); const tr = S.proj.filter((p) => p.kind === 'trap'); assert.ok(tr.length === 1 && tr[0].vx === 0 && tr[0].y < 0.5, 'わなを置く'); }
    // 魔法使い：上＝雷（前の離れた所）・下＝岩（足もとの前から）
    { const S = use('mage', { strong: true, mz: -1 }, (T) => { T.b.x = 0; T.b.z = -2.4; }); run(R, S, 40); assert.ok(S.b.pct > 0 && S.b.vy > 0, '雷が離れた相手に当たる'); }
    { const S = use('mage', { strong: true, mz: 1 }, (T) => { T.b.x = 0; T.b.z = 1.6; }); run(R, S, 40); assert.ok(S.b.pct > 0, '岩が当たる'); }
    // 上のスキルで高い所へ（やぐらの床に乗れる）
    { const tw = R.SURF.find((x) => x.id === 'tower'); const S = use('mage', { skill: true, mz: -1 }, (T) => { T.a.x = 0; T.a.z = -3.2; T.b.x = 4; T.b.z = 4; }); run(R, S, 90); assert.ok(S.a.ground && Math.abs(S.a.y - tw.y1) < 1e-6, '上のスキルでやぐらに乗る ' + S.a.y.toFixed(2)); }
    // 僧侶：いやしの陣で自分の体力がもどる・弓の飛びのきは うしろへ
    { const S = use('cleric', { skill: true, mz: 1 }, (T) => { T.a.hp = 30; }); assert.ok(S.a.hp > 30, 'いやす'); }
    { const S = use('bow', { skill: true, mz: 1 }); run(R, S, 5); assert.ok(S.a.x < -0.5 && !S.a.ground, '飛びのく'); }
    // 相手の職業をえらべる（おまかせ＝その人の職業）
    assert.strictEqual(R.npcFighter(R.NPCS[0], 10, 'mage').job, 'mage'); assert.strictEqual(R.npcFighter(R.NPCS[0], 10, 'auto').job, R.NPCS[0].job);
  });

  at('対戦：強のため（長押しの間ためる・はなすと出る・ためるほど強く遠く・満タンの合図・最大 1 秒）', async () => {
    const R = await imp('js/pvp/rules.js');
    const hit = (hold) => { const S = match(R); put(R, S, 0, 0, 1.1, 0); run(R, S, 1, { strong: true }); const ev = []; for (let i = 0; i < hold; i++) { R.step(S, { a: { strong: true }, b: {} }); ev.push(...S.ev); S.ev.length = 0; if (i === Math.floor(hold / 2)) { assert.ok(S.a.charging && S.b.pct === 0, 'ためている間は出ない'); } } run(R, S, 40); return { S, ev }; };
    const tap = hit(0), half = hit(30), full = hit(70);
    assert.ok(tap.S.b.pct > 0 && half.S.b.pct > tap.S.b.pct && full.S.b.pct > tap.S.b.pct * 1.45, `ためるほど強い ${tap.S.b.pct.toFixed(1)} / ${half.S.b.pct.toFixed(1)} / ${full.S.b.pct.toFixed(1)}`);
    assert.ok(full.ev.filter((e) => e.t === 'full').length === 1 && !half.ev.some((e) => e.t === 'full'), '満タン（1 秒）の合図は 1 回');
    { const S = match(R); put(R, S, 0, 0, 1.1, 0); run(R, S, 1, { strong: true }); run(R, S, 200, { strong: true }); assert.ok(!S.a.charging && S.b.pct > 0, '2 秒持つと出る'); }
    { const S = match(R); put(R, S, 0, 0, 1.1, 0); S.a.y = 2; S.a.ground = false; S.a.on = -1; run(R, S, 1, { strong: true }); assert.ok(!S.a.charging, '空中の強はためない'); }
    // 弓の強い矢：ためると遠くまで
    const reach = (hold) => { const S = R.newMatch(R.makeFighter({ job: 'bow' }), R.makeFighter({ job: 'sword' })); S.start = 0; put(R, S, -6, 2.5, 6, 6.2); S.a.yaw = Math.PI / 2; run(R, S, 1, { strong: true, mx: 1 }); run(R, S, hold, { strong: true, mx: 1 }); let far = 0; for (let i = 0; i < 30 && !far; i++) { R.step(S, {}); for (const p of S.proj) far = Math.hypot(p.vx, p.vy, p.vz) * p.life; } return far; }; // 届く長さ＝速さ×残りの時間（囲いの壁で止まる前の力）
    { const r0 = reach(0), r1 = reach(65); assert.ok(r0 > 0 && r1 > r0 * 1.8, `矢はためると遠くまで ${r0.toFixed(1)} → ${r1.toFixed(1)}`); }
    // 画面：体が光る・粒が集まる・満タンの合図・スマホの強のボタンに輪
    const g = read('js/pvp/game.js'), x = read('js/pvp/fx.js');
    assert.ok(/f\.charging && f\.st === 'atk'[^\n]*\n[^\n]*emissive|emissive[\s\S]{0,400}f\.charging/.test(g) || /if \(f\.charging && f\.st === 'atk'\) \{/.test(g), 'ためている間 体が光る');
    assert.ok(/fx\.gather\(/.test(g) && /const gather = /.test(x) && /e\.t === 'full'/.test(g) && /class=\\?"pv-chg/.test(g) && /\.pv-b\.full \.pv-chg/.test(g), '粒が集まる・満タンの合図・強のボタンの輪');
    assert.ok(/K', '強（長押しでため）'/.test(read('js/pvp/opponent.js')), 'キーの一覧に長押し');
  });

  at('対戦：NPC 3D（つよいほど勝つ・奥行きも使う・足場に乗り降りする・囲いの中）・自分の装備が効く', async () => {
    const R = await imp('js/pvp/rules.js'), O = await imp('js/pvp/opponent.js');
    let zUse = 0, plat = 0;
    const duel = (ra, rb, seed) => {
      const S = R.newMatch(R.makeFighter({ job: 'sword', lv: 20 }), R.makeFighter({ job: 'sword', lv: 20 }));
      const A = O.npcInput(ra, 'ta' + seed), B = O.npcInput(rb, 'tb' + seed);
      let n = 0, z0 = 9, z1 = -9; while (!S.over && n++ < 60 * 200) { R.step(S, { a: A.read(S, 'a'), b: B.read(S, 'b') }); S.ev.length = 0; z0 = Math.min(z0, S.b.z); z1 = Math.max(z1, S.b.z); if (S.b.on > 0) plat++; }
      assert.ok(S.over, '試合は終わる');
      zUse = Math.max(zUse, z1 - z0);
      return S.winner;
    };
    let w3 = 0; for (let i = 0; i < 8; i++) if (duel(1, 3, i) === 'b') w3++;
    assert.ok(w3 >= 6, `つよい（3）は よわい（1）に勝つ：${w3}/8`);
    assert.ok(zUse > 1.2, '奥・手前にも動く（回りこむ）');
    assert.ok(plat > 0, '高い所にも乗る');
    // 相手が足場の上：ジャンプで乗りに行く
    { const T = R.newMatch(R.makeFighter({ job: 'sword' }), R.makeFighter({ job: 'knight' })); T.start = 0; const N = O.npcInput(3, 'up');
      const ci = R.SURF.findIndex((x) => x.id === 'cart'), c = R.SURF[ci];
      Object.assign(T.a, { x: 4.6, z: -0.3, y: c.y1, ground: true, on: ci }); Object.assign(T.b, { x: 1, z: 2 }); let up = false;
      for (let k = 0; k < 600 && !up; k++) { Object.assign(T.a, { x: 4.6, z: -0.3, y: c.y1, vx: 0, vy: 0, vz: 0 }); R.step(T, { a: {}, b: N.read(T, 'b') }); up = T.b.ground && T.b.on > 0; }
      assert.ok(up, 'NPC が足場に乗る'); }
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
    assert.ok(/\.\.\.\(pvpOn \? \['pvp'\] : \[\]\)/.test(m) && /pvp: \['swords', '対戦'\]/.test(m) && /if \(k === 'pvp'\) \{ location\.assign\('pvp'\); return; \}/.test(m));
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
    for (const f of ['pvp.html', 'js/pvp/app.js', 'js/pvp/game.js', 'js/pvp/rules.js', 'js/pvp/opponent.js', 'js/pvp/fx.js', 'js/pvp/pose.js', 'js/pvp/stage.js']) assert.ok(!/マイクラ|マインクラフト|スマブラ|スマッシュ|大乱闘/.test(read(f)), f + '：使わない言葉');
    for (const f of fs.readdirSync(path.join(ROOT, 'js', 'pvp'))) assert.ok(!/fullscreen|ads|banner|popup|track/i.test(f), 'ファイル名 ' + f);
    assert.ok(/height:100dvh/.test(g), 'スマホは高さいっぱい');
    assert.ok(/LOCK_KEY = 'town\.pvp\.lock'/.test(g) && /localStorage\.setItem\(LOCK_KEY/.test(g) && /e\.code === 'KeyQ'/.test(g) && /id="pvlock"/.test(g) && /lock: lockOn/.test(g) && /\['Q', '相手を見る'\]/.test(o), 'いつも相手を見る：Q とボタンで切り替え・覚えておく・キーの一覧に出す');
    assert.ok(/\.pv-lock\.on\{[^}]*box-shadow/.test(g), '入の時は光る');
    assert.ok(/lockOn = lsGet\(LOCK_KEY\) !== '0'/.test(g), 'いつも相手を見るは最初から入（12/19 本人）');
    { const pl = read('js/pvp/padlayout.js'); assert.ok(/PAD_KEY \+ orient\(\)/.test(pl) && /function valid\(/.test(pl) && /元に戻す/.test(pl) && /保存/.test(pl) && /padLayout\(host/.test(g) && /api\.freeze \|\| paused/.test(g), 'ボタンの大きさ・置き場所：縦横で別に覚える・はみ出し重なり止め・設定中は止める'); }
    assert.ok(/V\.rx/.test(g) && !/V\.spin/.test(g) && /lift = Math\.max/.test(g), 'ダウン：床にめり込まず、なめらかに倒れて起き上がる');
    assert.ok(/class="pv-stage" id="pvst">[^\n]*class="pv-pad"/.test(g) && /\.pv-pad\{position:absolute;inset:0/.test(g) && /\.pv-b\{[^}]*border-radius:50%/.test(g) && /id="pvbase"/.test(g) && /export function padInput\(stick, knob, buttons, base = null\)/.test(o), 'スマホの操作は舞台の上に重ねる（丸いボタン・指を置いた所に出るスティック）');
    assert.ok(/\.pv-cdm\{[^}]*conic-gradient/.test(g) && /setProperty\('--cd'/.test(g) && /classList\.add\('ready'\)/.test(g), 'スキルの待ち時間（時計回りに晴れる・使えるとキラッ）');
    assert.ok(/\.pv-b::before\{[^}]*radial-gradient/.test(g) && /\.pv-b::after\{[^}]*linear-gradient/.test(g) && /\.pv-b\.on\{[^}]*translateY/.test(g) && /pv-rip/.test(g) && /navigator\.vibrate/.test(g), 'ボタンは縁・ツヤ・影。押すと沈んで光の輪');
    const stg = read('js/pvp/stage.js');
    assert.ok(/R\.SURF/.test(stg) && /import \{ buildWorld \} from '\.\/stage\.js'/.test(g) && /toWorld\(/.test(g) && /const me = S\.a, yaw = 0/.test(g) && !/lockOn &&[^\n]*yaw/.test(g), '3D：足場は決まりと同じ形・操作は画面のまま・カメラの向きは回さない（相手を見るでも変えない）');
    assert.ok(/camAt\.z \+= \(me\.z - AHEAD - camAt\.z\)/.test(g) && !/showYaw/.test(g) && /let d = f\.yaw - V\.yaw/.test(g), 'カメラは自分の少し後ろ・上から（前へ進むと背中が見える）。体は進む向きを向く（12/19 本人「後ろから見た感じにしとってほしくて」）');
    assert.ok(/stone|石垣/.test(stg) && /バリケード/.test(stg) && /土のう/.test(stg) && /槍/.test(stg) && /軍旗/.test(stg) && /とりで/.test(stg) && /煙/.test(stg), '舞台は「ザ・戦場」（石垣・バリケード・土のう・槍と矢・軍旗・とりで・煙）（12/19 本人）');
    assert.ok(/camAt\.x \+= \(me\.x - camAt\.x\)/.test(g) && !/sep \/ 2|probe/.test(g), 'カメラは自分に固定（寄り引きしない・相手で動かない）（12/19 本人「キャラこていがいいかも」）');
    assert.ok(/id="pvarw"/.test(g) && /function arrow\(\)/.test(g), '相手が画面の外：ふちに矢印');
    assert.ok(/R\.WALL/.test(stg) && /e\.t === 'wall'/.test(g) && /e\.t === 'down'/.test(g) && !/場外！/.test(g) && /class="pv-hp"/.test(g), '囲い・壁の火花・ダウン・体力のゲージ（場外なし 12/19 本人）');
    assert.ok(!/shake|Math\.random\(\)[^;]*cam\./.test(g.replace(/\/\/.*$/gm, '')) && /if \(kick\.t < 0\.2\)/.test(g), 'カメラは強く当たった時だけ 0.2 秒小さくはねる（乱数で揺らさない）');
    for (const cls of ['pv-tab', 'pv-job b', 'pv-ih b', 'pv-desc', 'pv-mt td', 'pv-mt th', 'pv-nj', 'pv-lock', 'pv-go', 'pv-rt', 'pv-keys', 'pv-rules p', 'pv-cn', 'pv-back', 'pv-b', 'pv-big', 'pv-clock', 'pv-dmg']) assert.ok(new RegExp('\\.' + cls + '\\{[^}]*white-space:nowrap').test(g), cls + ' は 1 行');
  });
};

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

  at('対戦：吹っ飛びの計算（% がたまるほど遠く・重いほど飛びにくい・のけぞりの長さ）', async () => {
    const R = await imp('js/pvp/rules.js');
    const mv = R.MOVES.fs;
    assert.ok(R.knockback(mv, 100) > R.knockback(mv, 50) && R.knockback(mv, 50) > R.knockback(mv, 0), '% がたまるほど速く飛ぶ');
    assert.ok(R.knockback(mv, 80, 1.2) < R.knockback(mv, 80, 1), '重いほど飛びにくい');
    assert.ok(R.knockback(R.MOVES.jab, 80) < R.knockback(mv, 80), '弱い攻撃は飛ばしにくい');
    assert.ok(R.hitstun(R.knockback(mv, 120)) > R.hitstun(R.knockback(mv, 10)), '強く飛ぶほど長くのけぞる');
    // 実際に当てて飛んだ距離：0% より 120% の方がずっと遠い
    const fly = (pct) => {
      const S = match(R); S.a.x = 0; S.b.x = 1.3; S.b.pct = pct;
      run(R, S, 1, { strong: true, mx: 1 }); run(R, S, 90);
      return S.b.x - 1.3;
    };
    const near = fly(0), far = fly(120);
    assert.ok(near > 0.3 && far > near * 2.5, `0%: ${near.toFixed(2)} / 120%: ${far.toFixed(2)}`);
  });

  at('対戦：当たり判定（技の丸と体の四角・届かないと当たらない・しゃがむと上を空ぶる・ガードで受ける・無敵の間は当たらない）', async () => {
    const R = await imp('js/pvp/rules.js');
    const box = { x0: -0.4, x1: 0.4, y0: 0, y1: 1.8 };
    assert.ok(R.circleHitsBox({ x: 0.9, y: 1, r: 0.55 }, box) && !R.circleHitsBox({ x: 1.0, y: 1, r: 0.55 }, box) && R.circleHitsBox({ x: 0, y: 2.3, r: 0.55 }, box));
    const hitAt = (dx, setup = () => {}) => { const S = match(R); S.a.x = 0; S.b.x = dx; setup(S); run(R, S, 1, { atk: true }); run(R, S, 15, {}, (S.b.st === 'guard' ? { guard: true } : {})); return S; };
    assert.ok(hitAt(1.1).b.pct > 0, '近いと当たる');
    assert.strictEqual(hitAt(2.4).b.pct, 0, '届かないと当たらない');
    assert.strictEqual(hitAt(-1.1).b.pct, 0, 'うしろには当たらない（向いている方だけ）');
    // しゃがむと上の技（上の強）は当たらない
    const S = match(R); S.a.x = 0; S.b.x = 1.25; S.a.face = 1;
    run(R, S, 1, { strong: true, my: 1 }, { my: -1 }); run(R, S, 30, {}, { my: -1 });
    assert.strictEqual(S.b.pct, 0, 'しゃがむと上の技は空ぶる');
    // ガード：% はふえず、盾がへる
    const G = match(R); G.a.x = 0; G.b.x = 1.1;
    run(R, G, 3, {}, { guard: true }); const sh0 = G.b.shield;
    run(R, G, 1, { atk: true }, { guard: true }); run(R, G, 12, {}, { guard: true });
    assert.ok(G.b.pct === 0 && G.b.shield < sh0, 'ガードで受ける');
    const I = match(R); I.a.x = 0; I.b.x = 1.1; I.b.inv = 1;
    run(R, I, 1, { atk: true }); run(R, I, 12);
    assert.strictEqual(I.b.pct, 0, '無敵の間は当たらない');
    // 飛び道具（弓）は遠くまで届く
    const P = match(R, 'bow'); P.a.x = -3; P.b.x = 3;
    run(R, P, 1, { skill: true }); run(R, P, 40);
    assert.ok(P.b.pct > 0, '矢が届く');
  });

  at('対戦：場外とストック（ふっとびラインの外でストック −1・出てくる・最後のストックで負け・自分で落ちても場外）', async () => {
    const R = await imp('js/pvp/rules.js');
    const S = match(R);
    S.b.x = R.STAGE.blast.x + 1; run(R, S, 1);
    assert.strictEqual(S.b.stocks, R.STOCKS - 1); assert.ok(S.b.dead > 0 && S.a.kos === 1 && S.b.pct === 0);
    run(R, S, 100);
    assert.ok(!(S.b.dead > 0) && S.b.inv > 0 && Math.abs(S.b.x) < 1, '少しあとで上から出てくる（しばらく無敵）');
    // 下へ落ちても場外
    S.b.x = 0; S.b.y = R.STAGE.blast.bottom - 1; S.b.ground = false; run(R, S, 1);
    assert.strictEqual(S.b.stocks, R.STOCKS - 2);
    run(R, S, 100); S.b.y = R.STAGE.blast.top + 1; S.b.ground = false; run(R, S, 1);
    assert.ok(S.over && S.winner === 'a', '最後のストックで負け');
    // 歩いてふちから落ちると場外まで落ちる（足場の横からは入れない・すり抜けない）
    const W = match(R); W.a.x = 6.5;
    run(R, W, 200, { mx: 1 });
    assert.strictEqual(W.a.stocks, R.STOCKS - 1, '自分で落ちても場外');
    // 足場の下からは入れない
    const U = match(R); U.a.x = 0; U.a.y = R.STAGE.main.bottom - R.BODY.h - 0.1; U.a.ground = false; U.a.vy = 20;
    run(R, U, 6);
    assert.ok(U.a.y + R.BODY.h <= R.STAGE.main.bottom + 1e-6, '下から足場に入らない');
    // 強い技で、% が高い相手を場外へ
    const K = match(R); K.a.x = 4.6; K.b.x = 5.9; K.b.pct = 180; K.a.face = 1;
    run(R, K, 1, { strong: true, mx: 1 }); run(R, K, 240);
    assert.ok(K.b.stocks === R.STOCKS - 1, '% が高いと強い技で場外');
  });

  at('対戦：時間切れ（ストックが多い方・同じなら % が少ない方・同じなら引き分け）・動き（2 段ジャンプ・うすい足場・止まると相手を向く）', async () => {
    const R = await imp('js/pvp/rules.js');
    let S = match(R); S.time = 0.01; S.a.stocks = 2; run(R, S, 2);
    assert.ok(S.over && S.winner === 'b');
    S = match(R); S.time = 0.01; S.a.pct = 30; S.b.pct = 60; run(R, S, 2);
    assert.strictEqual(S.winner, 'a');
    S = match(R); S.time = 0.01; run(R, S, 2);
    assert.strictEqual(S.winner, 'draw');
    // 2 段ジャンプ（3 段目はない）
    S = match(R);
    run(R, S, 1, { jump: true }); run(R, S, 15); const y1 = S.a.y;
    run(R, S, 1, { jump: true }); run(R, S, 1); assert.ok(S.a.vy > 10 && S.a.jumps === 0, '2 段目');
    run(R, S, 10); run(R, S, 1, { jump: true }); run(R, S, 1); assert.ok(S.a.vy < 10, '3 段目はない');
    assert.ok(y1 > 1);
    // うすい足場：下から通りぬけて上に乗る
    S = match(R); S.a.x = 3.6;
    run(R, S, 1, { jump: true }); run(R, S, 18); run(R, S, 1, { jump: true }); run(R, S, 90);
    assert.ok(S.a.ground && S.a.plat >= 0 && Math.abs(S.a.y - R.STAGE.plats[1].y) < 1e-6, 'うすい足場に乗る');
    run(R, S, 2, { my: -1 }); run(R, S, 60);
    assert.ok(S.a.ground && S.a.plat < 0 && S.a.y === R.STAGE.main.y, '↓で下りる');
    // 止まると相手を向く・走ると進む向きを向く
    S = match(R); S.a.x = 2; S.b.x = -2;
    run(R, S, 3); assert.strictEqual(S.a.face, -1, '止まると相手を向く');
    run(R, S, 3, { mx: 1 }); assert.strictEqual(S.a.face, 1, '走ると進む向き');
    // 上＋スキルで上へ戻れる・使ったら着地まで出せない
    S = match(R); S.a.x = 0; S.a.y = 2; S.a.ground = false; S.a.jumps = 0;
    run(R, S, 1, { skill: true, my: 1 }); assert.ok(S.a.vy > 12 && S.a.helpless, '上昇');
    run(R, S, 40); assert.ok(!S.a.ground && S.a.mv === null, '上昇が終わって落ちている');
    run(R, S, 1, { skill: true, my: 1 }); assert.ok(S.a.mv !== 'rise' && S.a.helpless, '着地まで 2 回目はない');
    run(R, S, 120); assert.ok(S.a.ground && !S.a.helpless, '着地でもどる');
  });

  at('対戦：NPC（つよいほど勝つ・ふちで止まる・場外から戻る）・自分の装備が効く', async () => {
    const R = await imp('js/pvp/rules.js'), O = await imp('js/pvp/opponent.js');
    const duel = (ra, rb, seed) => {
      const S = R.newMatch(R.makeFighter({ job: 'sword', lv: 20 }), R.makeFighter({ job: 'sword', lv: 20 }));
      const A = O.npcInput(ra, 'ta' + seed), B = O.npcInput(rb, 'tb' + seed);
      let n = 0; while (!S.over && n++ < 60 * 200) { R.step(S, { a: A.read(S, 'a'), b: B.read(S, 'b') }); S.ev.length = 0; }
      assert.ok(S.over, '試合は終わる');
      return S.winner;
    };
    let w3 = 0; for (let i = 0; i < 8; i++) if (duel(1, 3, i) === 'b') w3++;
    assert.ok(w3 >= 6, `つよい（3）は よわい（1）に勝つ：${w3}/8`);
    // ふちで止まる：相手が場外の向こうにいても、自分は落ちない
    const S = R.newMatch(R.makeFighter({ job: 'sword' }), R.makeFighter({ job: 'sword' })); S.start = 0;
    const B = O.npcInput(3, 'edge'); S.a.x = 6.8; S.b.x = 5;
    for (let i = 0; i < 120; i++) { S.a.x = 6.8; S.a.y = 0; R.step(S, { a: {}, b: B.read(S, 'b') }); }
    assert.strictEqual(S.b.stocks, R.STOCKS, 'ふちから落ちない');
    // 場外から戻る
    let back = 0;
    for (let i = 0; i < 6; i++) {
      const T = R.newMatch(R.makeFighter({ job: 'sword' }), R.makeFighter({ job: 'knight' })); T.start = 0;
      const N = O.npcInput(3, 'rec' + i); T.b.x = 9 + i * 0.3; T.b.y = 0.5; T.b.ground = false; T.b.jumps = 1; T.a.x = -6;
      for (let k = 0; k < 240; k++) R.step(T, { a: {}, b: N.read(T, 'b') });
      if (T.b.stocks === R.STOCKS) back++;
    }
    assert.ok(back >= 5, `場外から戻る ${back}/6`);
    // 自分の装備・紋章が効く（冒険の kit と同じ形）
    const base = R.makeFighter({ job: 'sword', lv: 20 });
    const armed = R.makeFighter({ job: 'sword', lv: 20, kit: { emb: 'aegis', forge: { boss_w: 3, b75_l: 2 }, play: { hp: 10 } } });
    assert.ok(armed.pow > base.pow && armed.spdMul > base.spdMul && armed.weight > base.weight, '武器で技が強く・足で速く・HP で重く');
    assert.ok(armed.pow <= 1.3 && armed.weight <= 1.3 && armed.spdMul <= 1.2, '差は小さめ（腕前で勝てる）');
    assert.ok(R.power(armed) > R.power(base));
    assert.ok(R.NPCS.length >= 3 && R.NPCS.every((n) => R.RANK[n.rank] && n.name && Number.isInteger(n.skin) && R.SKILL_OF[n.job]));
  });

  t('対戦：管理者だけ（遊ぶのタイル・ページの関所）・入力を作る所は分けてある（人どうしに替えられる）・受け口は使わない・魔法陣なし・決まりの言葉', () => {
    const m = read('js/play/main.js');
    assert.ok(/const pvpOn = !guest && bagStaff;/.test(m), 'タイルは管理者（bagStaff）だけ');
    assert.ok(/\.\.\.\(pvpOn \? \['pvp'\] : \[\]\)/.test(m) && /pvp: \['swords', '対戦'\]/.test(m) && /if \(k === 'pvp'\) \{ location\.assign\('pvp\.html'\); return; \}/.test(m));
    const h = read('pvp.html');
    assert.ok(/<script src="js\/loginwall\.js"><\/script>/.test(h) && /js\/pvp\/app\.js/.test(h) && /viewport-fit=cover/.test(h));
    const a = read('js/pvp/app.js'), r = read('js/pvp/rules.js'), g = read('js/pvp/game.js'), o = read('js/pvp/opponent.js');
    assert.ok(/W\.me\.staff/.test(a) && /canPlay\(\{ local, staff \}\)/.test(a) && /showLocked/.test(a), 'ほかの人は「準備中」');
    assert.ok(/export const canPlay = \(\{ local, staff \}\) => !!\(local \|\| staff\)/.test(r), 'config で皆に開くスイッチはまだない');
    assert.ok(/'admin'/.test(a), '管理者は admin と出す');
    assert.ok(/makeOpponent/.test(g) && /opp\.read\(S, 'b'\)/.test(g) && /export function npcInput/.test(o) && /export function keyInput/.test(o) && /export function padInput/.test(o), '入力は read(S, side) の形（NPC・人・通信を入れ替えられる）');
    assert.ok(!/from '\.\/game|document|window/.test(r), '決まりは画面を使わない');
    const code = [a, r, g, o].join('\n').replace(/\/\/.*$/gm, '');
    assert.ok(!/fetch\(|apiBase|\/play\/coin|worker/.test(code), '受け口・島コインは使わない');
    assert.ok(!/circleTex|magicCircle|vCircle|skyCircle|RingGeometry|stage3d/.test(code), '魔法陣・輪の模様は使わない');
    assert.ok(!/pvp/i.test(read('tools/webhook/worker.mjs')), '受け口は変えない');
    for (const f of ['pvp.html', 'js/pvp/app.js', 'js/pvp/game.js', 'js/pvp/rules.js', 'js/pvp/opponent.js']) assert.ok(!/マイクラ|マインクラフト|スマブラ|スマッシュ|大乱闘/.test(read(f)), f + '：使わない言葉');
    for (const f of fs.readdirSync(path.join(ROOT, 'js', 'pvp'))) assert.ok(!/fullscreen|ads|banner|popup|track/i.test(f), 'ファイル名 ' + f);
    assert.ok(/height:100dvh/.test(g), 'スマホは高さいっぱい');
    for (const cls of ['pv-go', 'pv-rt', 'pv-keys', 'pv-rules p', 'pv-cn', 'pv-back', 'pv-b', 'pv-big', 'pv-clock']) assert.ok(new RegExp('\\.' + cls + '\\{[^}]*white-space:nowrap').test(g), cls + ' は 1 行');
  });
};

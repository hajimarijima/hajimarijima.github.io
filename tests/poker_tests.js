'use strict';
// テキサスポーカー（poker.html・ためし・管理者だけ）：役の判定と強さ・キッカー・引き分け・ブラインドと順番・レイズの決まり・サイドポット・NPC・入口
const fs = require('fs');
const path = require('path');
const assert = require('assert');

module.exports = function pokerTests({ t, at, ROOT }) {
  const imp = (f) => import(require('url').pathToFileURL(path.join(ROOT, f)).href);
  const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
  const seeded = (s) => () => { s = (s * 16807) % 2147483647; return s / 2147483647; };

  at('ポーカー：役の判定（ロイヤル〜ハイカード・A-5 のストレート・7 枚から最強の 5 枚）', async () => {
    const R = await imp('js/poker/rules.js');
    const H = (s) => R.bestHand(R.cards(s));
    const name = (s) => H(s).name;
    assert.strictEqual(name('As Ks Qs Js Ts'), 'ロイヤルフラッシュ');
    assert.strictEqual(name('9h Kh Qh Jh Th'), 'ストレートフラッシュ');
    assert.strictEqual(name('Ad 2d 3d 4d 5d'), 'ストレートフラッシュ', 'A-5 のストレートフラッシュ');
    assert.strictEqual(name('7c 7d 7h 7s 2d'), 'フォーカード');
    assert.strictEqual(name('Kc Kd Kh 4s 4d'), 'フルハウス');
    assert.strictEqual(name('2h 9h Jh 4h Kh'), 'フラッシュ');
    assert.strictEqual(name('5c 6d 7h 8s 9d'), 'ストレート');
    assert.strictEqual(name('Ac 2d 3h 4s 5d'), 'ストレート', 'A-2-3-4-5');
    assert.strictEqual(name('Tc Jd Qh Ks Ad'), 'ストレート', '10-A');
    assert.strictEqual(name('Qc Kd Ah 2s 3d'), 'ハイカード', 'A をはさんで回るストレートはない');
    assert.strictEqual(name('9c 9d 9h Ks 2d'), 'スリーカード');
    assert.strictEqual(name('9c 9d Kh Ks 2d'), 'ツーペア');
    assert.strictEqual(name('9c 9d Kh 3s 2d'), 'ワンペア');
    assert.strictEqual(name('9c Jd Kh 3s 2d'), 'ハイカード');
    // 7 枚から
    assert.strictEqual(name('As Ks Qs Js Ts 2c 3d'), 'ロイヤルフラッシュ');
    assert.strictEqual(name('Ah Kh 7h 7c 7d 2h 9h'), 'フラッシュ', 'スリーカードよりフラッシュ');
    assert.strictEqual(name('7h 7c 7d 2h 2c 2s Ad'), 'フルハウス', 'スリーカード 2 組はフルハウス');
    assert.strictEqual(name('6h 7c 8d 9h Tc Jd 2s'), 'ストレート');
    assert.deepStrictEqual(H('6h 7c 8d 9h Tc Jd 2s').hi, 11, '高い方のストレート（7-J）');
    assert.deepStrictEqual(H('Ac 2d 3h 4s 5d 6c Kd').hi, 6, '2-6 は A-5 より強い');
    assert.strictEqual(name('Ah 2h 3h 4h 5h 6h Kd'), 'ストレートフラッシュ');
    assert.strictEqual(H('Ah 2h 3h 4h 5h 6h Kd').hi, 6);
    assert.strictEqual(name('Kc Kd Kh Ks Ac Ad Ah'), 'フォーカード', 'フォーカードはフルハウスより強い');
    assert.strictEqual(name('9c 9d Kh Ks 2d 2c 5h'), 'ツーペア', 'ペア 3 組は上の 2 組');
    assert.deepStrictEqual(H('9c 9d Kh Ks 2d 2c 5h').cards.map((c) => R.rankOf(c)).sort((a, b) => b - a), [13, 13, 9, 9, 5], 'キッカーは 5（2 より強い）');
    // カードの字
    assert.strictEqual(R.cardName(R.card('10h')), 'Th');
    assert.throws(() => R.card('1x'));
  });

  at('ポーカー：役の強さの順・キッカー・引き分け', async () => {
    const R = await imp('js/poker/rules.js');
    const S = (s) => R.bestHand(R.cards(s)).score;
    const order = ['As Ks Qs Js Ts', 'Kh Qh Jh Th 9h', '5d 4d 3d 2d Ad', '7c 7d 7h 7s 2d', 'Kc Kd Kh 4s 4d', '2h 9h Jh 4h Kh', 'Tc Jd Qh Ks Ad', '5c 6d 7h 8s 9d', 'Ac 2d 3h 4s 5d', '9c 9d 9h Ks 2d', '9c 9d Kh Ks 2d', '9c 9d Kh 3s 2d', 'Ac Jd Kh 3s 2d', '7c 5d 4h 3s 2d'];
    for (let i = 0; i + 1 < order.length; i++) assert.ok(S(order[i]) > S(order[i + 1]), `${order[i]} は ${order[i + 1]} より強い`);
    // キッカー
    assert.ok(S('Ac Ad Kh 7s 2d') > S('Ah As Qh Js Td'), 'ワンペア：キッカー K > Q');
    assert.ok(S('Ac Ad Kh 7s 3d') > S('Ah As Kd 7c 2h'), 'ワンペア：3 枚目のキッカーまで比べる');
    assert.ok(S('Kc Kd 5h 5s Ad') > S('Kh Ks 5c 5d Qd'), 'ツーペア：キッカー');
    assert.ok(S('Kc Kd 6h 6s 2d') > S('Kh Ks 5c 5d Ad'), 'ツーペア：下のペアが先');
    assert.ok(S('8c 8d 8h As 2d') > S('8c 8d 8h Ks Qd'), 'スリーカード：キッカー');
    assert.ok(S('9c 9d 9h 9s Ad') > S('9c 9d 9h 9s Kd'), 'フォーカード：キッカー');
    assert.ok(S('Kc Kd Kh 2s 2d') > S('Qc Qd Qh As Ad'), 'フルハウス：3 枚の方が先');
    assert.ok(S('Ah 9h 7h 4h 3h') > S('Ad 9d 7d 4d 2d'), 'フラッシュ：5 枚目まで');
    assert.ok(S('Ac Kd Qh 9s 3d') > S('Ac Kd Qh 9s 2h'), 'ハイカード：5 枚目まで');
    // 引き分け（マークはちがっても同じ強さ）
    assert.strictEqual(S('Ac Kd Qh Js 9d'), S('Ad Kc Qs Jh 9c'));
    assert.strictEqual(S('5c 6d 7h 8s 9d'), S('5d 6c 7s 8h 9c'));
    assert.strictEqual(R.compareHands(R.cards('2c 3d Ah Ks Qd Jc Tc'), R.cards('4c 5d Ah Ks Qd Jc Tc')), 0, '場のストレートは引き分け');
    assert.ok(R.compareHands(R.cards('Ac 3d 9h 9s 5d 5c 2h'), R.cards('Kc 3h 9h 9s 5d 5c 2h')) > 0, '場のツーペア：キッカー A');
    assert.strictEqual(R.compareHands(R.cards('Ac 3d 9h 9s 5d 5c Kh'), R.cards('Ad 4h 9h 9s 5d 5c Kh')), 0, 'キッカーが場の K なら同じ');
  });

  // テストの山札：配る順（SB から 1 枚ずつ 2 周）→ バーン → フロップ 3 → バーン → ターン → バーン → リバー
  const deckFor = (R, holes, board) => {
    const n = holes.length, d = [];
    for (let r = 0; r < 2; r++) for (let k = 0; k < n; k++) d.push(R.card(holes[k][r]));
    const b = R.cards(board), used = new Set([...d, ...b]), free = [];
    for (let c = 0; c < 52 && free.length < 3; c++) if (!used.has(c)) free.push(c); // すてる札は、使っていないカードから
    d.push(free[0], b[0], b[1], b[2], free[1], b[3], free[2], b[4]);
    assert.strictEqual(new Set(d).size, d.length, '山札に同じカードがない');
    return d;
  };

  at('ポーカー：ブラインドと話す順（3 人・2 人）・チェックで回る・フォールドで終わる', async () => {
    const R = await imp('js/poker/rules.js');
    const T = R.newTable({ seats: [{ id: 'a', chips: 1000 }, { id: 'b', chips: 1000 }, { id: 'c', chips: 1000 }], sb: 5, bb: 10, rng: seeded(3) });
    assert.ok(R.startHand(T, { button: 0 }));
    assert.strictEqual(T.sbI, 1); assert.strictEqual(T.bbI, 2);
    assert.deepStrictEqual(T.seats.map((p) => p.bet), [0, 5, 10]);
    assert.strictEqual(T.toAct, 0, 'プリフロップは BB の左から');
    assert.ok(T.seats.every((p) => p.hole.length === 2));
    const deals = T.events.filter((e) => e.t === 'deal').map((e) => e.i);
    assert.deepStrictEqual(deals, [1, 2, 0, 1, 2, 0], 'SB から 1 枚ずつ 2 周');
    let L = R.legalActions(T); assert.strictEqual(L.toCall, 10); assert.strictEqual(L.minTo, 20); assert.ok(!L.canCheck);
    R.act(T, { type: 'call' }); R.act(T, { type: 'call' });
    assert.strictEqual(T.toAct, 2, 'BB にも話す番（オプション）');
    L = R.legalActions(T); assert.ok(L.canCheck);
    R.act(T, { type: 'check' });
    assert.strictEqual(T.street, 'flop'); assert.strictEqual(T.board.length, 3);
    assert.strictEqual(T.toAct, 1, 'フロップからはボタンの左から');
    assert.strictEqual(R.legalActions(T).minTo, 10, '最初のベットは BB から');
    R.act(T, { type: 'check' }); R.act(T, { type: 'check' }); R.act(T, { type: 'check' });
    assert.strictEqual(T.street, 'turn'); assert.strictEqual(T.board.length, 4);
    R.act(T, { type: 'raise', to: 30 });
    R.act(T, { type: 'fold' }); R.act(T, { type: 'fold' });
    assert.strictEqual(T.street, 'done'); assert.ok(T.result.byFold); assert.deepStrictEqual(T.result.winners, [1]);
    assert.deepStrictEqual(T.seats.map((p) => p.chips), [990, 1020, 990]);
    assert.strictEqual(T.seats.reduce((s, p) => s + p.chips, 0), 3000, 'チップは増えも減りもしない');
    // 次のゲームはボタンが動く
    R.startHand(T); assert.strictEqual(T.button, 1); assert.strictEqual(T.sbI, 2); assert.strictEqual(T.bbI, 0);
    // 2 人：ボタンが SB で、プリフロップは先、フロップからはあと
    const H = R.newTable({ seats: [{ id: 'a', chips: 500 }, { id: 'b', chips: 500 }], rng: seeded(9) });
    R.startHand(H, { button: 0 });
    assert.strictEqual(H.sbI, 0); assert.strictEqual(H.bbI, 1); assert.strictEqual(H.toAct, 0);
    R.act(H, { type: 'call' }); R.act(H, { type: 'check' });
    assert.strictEqual(H.street, 'flop'); assert.strictEqual(H.toAct, 1, '2 人のフロップは BB から');
  });

  at('ポーカー：レイズの決まり（最小レイズ・リレイズ・足りないオールインはレイズを開き直さない・できない行動は断る）', async () => {
    const R = await imp('js/poker/rules.js');
    const T = R.newTable({ seats: [{ id: 'a', chips: 1000 }, { id: 'b', chips: 1000 }, { id: 'c', chips: 55 }, { id: 'd', chips: 1000 }], rng: seeded(5) });
    R.startHand(T, { button: 0 }); // SB=1 BB=2 先は 3
    assert.strictEqual(T.toAct, 3);
    assert.throws(() => R.act(T, { type: 'check' }), /チェックできない/);
    assert.throws(() => R.act(T, { type: 'raise', to: 15 }), /小さい/, '最小は 20 まで');
    R.act(T, { type: 'raise', to: 40 }); // 30 上げ
    assert.strictEqual(T.curBet, 40); assert.strictEqual(T.minRaise, 30);
    assert.strictEqual(R.legalActions(T).minTo, 70, '次のレイズは 40 + 30');
    R.act(T, { type: 'call' }); // 0 が 40
    R.act(T, { type: 'call' }); // 1（SB）
    assert.strictEqual(T.toAct, 2);
    R.act(T, { type: 'allin' }); // 2 は 55 まで（15 だけ上げる＝足りない）
    assert.strictEqual(T.curBet, 55); assert.strictEqual(T.minRaise, 30, '足りないオールインで最小レイズは変わらない');
    assert.strictEqual(T.toAct, 3);
    let L = R.legalActions(T); assert.ok(!L.canRaise, 'もう話した人は、足りないオールインの後はコールかフォールドだけ'); assert.strictEqual(L.toCall, 15);
    assert.throws(() => R.act(T, { type: 'raise', to: 200 }), /レイズできない/);
    R.act(T, { type: 'call' }); R.act(T, { type: 'call' }); R.act(T, { type: 'fold' });
    assert.strictEqual(T.street, 'flop');
    assert.strictEqual(R.potTotal(T), 55 * 3 + 40);
  });

  at('ポーカー：サイドポット（3 人のオールイン・降りた人の分・割り切れない 1 枚・余った賭けはもどる）', async () => {
    const R = await imp('js/poker/rules.js');
    // a 100・b 300・c 1000。全員オールイン（c はコール）。a が一番強い・b が二番・c が最弱
    const T = R.newTable({ seats: [{ id: 'a', chips: 100 }, { id: 'b', chips: 300 }, { id: 'c', chips: 1000 }], rng: seeded(2) });
    R.startHand(T, { button: 2, deck: deckFor(R, [['Kd', 'Kc'], ['Qd', 'Qc'], ['Ah', 'As']], '3s 7d 9c Jh 4h') });
    // ボタン 2 → SB 0・BB 1。配る順は SB(0)・BB(1)・2
    const handOf = (i) => T.seats[i].hole.map(R.cardName).sort().join(' ');
    assert.strictEqual(handOf(0), 'Kc Kd'); assert.strictEqual(handOf(1), 'Qc Qd'); assert.strictEqual(handOf(2), 'Ah As');
    // c(2) が先：オールイン 1000。a・b もオールイン（コール）
    R.act(T, { type: 'allin' }); R.act(T, { type: 'allin' }); R.act(T, { type: 'allin' });
    assert.strictEqual(T.street, 'done'); assert.strictEqual(T.board.length, 5, 'オールインなら残りを開ける');
    const pots = T.result.pots;
    assert.deepStrictEqual(pots.map((p) => p.amount), [300, 400, 700], 'メイン 300・サイド 400・余り 700（c だけ）');
    assert.deepStrictEqual(pots.map((p) => p.winners), [[2], [2], [2]], 'AA の c が全部');
    assert.deepStrictEqual(T.seats.map((p) => p.chips), [0, 0, 1400]);
    // 一番少ない人が勝つ：メインだけ。サイドは次に強い人
    const U = R.newTable({ seats: [{ id: 'a', chips: 100 }, { id: 'b', chips: 300 }, { id: 'c', chips: 1000 }], rng: seeded(2) });
    R.startHand(U, { button: 2, deck: deckFor(R, [['Ah', 'As'], ['Kd', 'Kc'], ['Qd', 'Qc']], '3s 7d 9c Jh 4h') });
    R.act(U, { type: 'allin' }); R.act(U, { type: 'allin' }); R.act(U, { type: 'call' });
    assert.deepStrictEqual(U.result.pots.map((p) => [p.amount, p.winners]), [[300, [0]], [400, [1]], [700, [2]]], 'メインは a・サイドは b・だれも受けなかった 700 は c にもどる');
    assert.deepStrictEqual(U.seats.map((p) => p.chips), [300, 400, 700]);
    assert.strictEqual(U.seats.reduce((s, p) => s + p.chips, 0), 1400);
    // 降りた人の分もポットに入る・割り切れない 1 枚はボタンの左に近い人へ
    const V = R.newTable({ seats: [{ id: 'a', chips: 1000 }, { id: 'b', chips: 1000 }, { id: 'c', chips: 1000 }], sb: 5, bb: 10, rng: seeded(4) });
    R.startHand(V, { button: 0, deck: deckFor(R, [['2s', '3d'], ['4h', '5c'], ['9h', '8c']], 'Ac Kd Qh Js Td') }); // 場がロイヤル級のストレート：全員引き分け
    R.act(V, { type: 'raise', to: 25 }); // 0（ボタン）
    R.act(V, { type: 'call' }); // 1（SB）
    R.act(V, { type: 'fold' }); // 2（BB 10 を残して降りる）
    for (let k = 0; k < 6; k++) R.act(V, { type: 'check' });
    assert.strictEqual(V.street, 'done');
    assert.deepStrictEqual(V.result.pots, [{ amount: 60, eligible: [0, 1], winners: [0, 1], side: false }], '降りた人の 10 も入る');
    assert.deepStrictEqual(V.seats.map((p) => p.chips), [1005, 1005, 990], '60 を 2 人で');
    const W = R.newTable({ seats: [{ id: 'a', chips: 1000 }, { id: 'b', chips: 1000 }, { id: 'c', chips: 1000 }], sb: 5, bb: 10, rng: seeded(4) });
    R.startHand(W, { button: 0, deck: deckFor(R, [['2s', '3d'], ['4h', '5c'], ['9h', '8c']], 'Ac Kd Qh Js Td') });
    R.act(W, { type: 'call' }); R.act(W, { type: 'fold' }); // SB 5 を残して降りる
    R.act(W, { type: 'check' });
    for (let k = 0; k < 6; k++) R.act(W, { type: 'check' });
    assert.deepStrictEqual(W.result.pots.map((p) => [p.amount, p.winners]), [[25, [0, 2]]]);
    assert.deepStrictEqual(W.seats.map((p) => p.chips), [1002, 995, 1003], '25 は 12 と 13。1 枚多いのはボタンの左に近い 2');
    // buildPots だけ
    const pots2 = R.buildPots([{ total: 50, folded: false, out: false }, { total: 200, folded: true, out: false }, { total: 300, folded: false, out: false }, { total: 300, folded: false, out: false }]);
    assert.deepStrictEqual(pots2, [{ amount: 200, eligible: [0, 2, 3] }, { amount: 650, eligible: [2, 3] }], '降りた人の 200 も、残った 2 人のサイドへ');
  });

  at('ポーカー：ブラインドでオールイン・チップのない人は休み・2 人そろわないと始まらない・チップの合計は変わらない（何回も）', async () => {
    const R = await imp('js/poker/rules.js'), A = await imp('js/poker/ai.js');
    const T = R.newTable({ seats: [{ id: 'a', chips: 3 }, { id: 'b', chips: 1000 }], rng: seeded(8) });
    R.startHand(T, { button: 0 }); // a は SB 3 で全部
    assert.ok(T.seats[0].allin); assert.strictEqual(T.street, 'done', '話せる人が 1 人だけなら残りを開けて終わる');
    assert.strictEqual(T.seats.reduce((s, p) => s + p.chips, 0), 1003);
    const U = R.newTable({ seats: [{ id: 'a', chips: 0 }, { id: 'b', chips: 1000 }], rng: seeded(8) });
    assert.strictEqual(R.startHand(U), false);
    // NPC どうしで 200 回：いつも打てる行動を返し、合計は 6000 のまま
    const rng = seeded(77);
    const G = R.newTable({ seats: Array.from({ length: 6 }, (_, k) => ({ id: 'n' + k, chips: 1000, style: A.styleFor(k) })), rng });
    let hands = 0, folds = 0, shows = 0;
    for (let h = 0; h < 200 && R.startHand(G); h++) {
      hands++;
      for (let k = 0; k < 200 && G.street !== 'done'; k++) R.act(G, A.decide(G, rng, { iters: 30 }));
      assert.strictEqual(G.street, 'done');
      assert.strictEqual(G.seats.reduce((s, p) => s + p.chips, 0), 6000, 'チップの合計');
      if (G.result.byFold) folds++; else shows++;
      assert.ok(G.seats.every((p) => p.chips >= 0));
    }
    assert.ok(hands > 20 && folds > 0 && shows > 0, `いろいろ起きる ${hands} ${folds} ${shows}`);
  });

  at('ポーカー：NPC の打ち方（強い手は上げる・弱い手で大きな賭けは降りる・勝てる見こみ）', async () => {
    const R = await imp('js/poker/rules.js'), A = await imp('js/poker/ai.js');
    const rng = seeded(11);
    assert.ok(A.equity(R.cards('Ah As'), [], 1, rng, 600) > 0.78, 'AA は 1 人相手に 8 割強');
    assert.ok(A.equity(R.cards('7d 2c'), [], 1, rng, 600) < 0.4, '7-2 は弱い');
    assert.ok(A.equity(R.cards('Ah Kh'), R.cards('Qh Jh Th'), 3, rng, 200) > 0.99, 'ロイヤルが出来ていれば負けない');
    assert.ok(A.preflopScore(R.cards('Ah Ad')) > A.preflopScore(R.cards('Kh Qd')) && A.preflopScore(R.cards('Kh Qd')) > A.preflopScore(R.cards('7d 2c')));
    // AA は上げることが多い・7-2 に大きく賭けられたら降りる
    let raises = 0, folds = 0;
    for (let k = 0; k < 40; k++) {
      const T = R.newTable({ seats: [{ id: 'a', chips: 1000, style: A.styleFor(0) }, { id: 'b', chips: 1000, style: A.styleFor(0) }, { id: 'c', chips: 1000, style: A.styleFor(0) }], rng: seeded(100 + k) });
      R.startHand(T, { button: 0, deck: deckFor(R, [['Kd', '9c'], ['8d', '3c'], ['Ah', 'As']], 'Jc 5d 4h 2s 3d') });
      const d = A.decide(T, seeded(200 + k), { iters: 120 });
      if (d.type === 'raise' || d.type === 'allin') raises++;
      const U = R.newTable({ seats: [{ id: 'a', chips: 1000, style: A.styleFor(0) }, { id: 'b', chips: 1000, style: A.styleFor(0) }, { id: 'c', chips: 1000, style: A.styleFor(0) }], rng: seeded(300 + k) });
      R.startHand(U, { button: 0, deck: deckFor(R, [['Kd', '9c'], ['7d', '2c'], ['8d', '3c']], 'Jc 5d 4h 2s 3d') }); // 2（BB）が 7-2
      R.act(U, { type: 'allin' }); // 0 が 1000 オールイン
      R.act(U, { type: 'fold' }); // 1 は降りる
      assert.strictEqual(U.toAct, 2);
      if (A.decide(U, seeded(400 + k), { iters: 120 }).type === 'fold') folds++;
    }
    assert.ok(raises >= 22,'AA は多くの時に上げる ' + raises);
    assert.ok(folds >= 36, '7-2 で全部を賭けられたら降りる ' + folds);
  });

  t('ポーカー：管理者だけ（遊ぶのタイル・ページの入口）・高さいっぱい・使わない名前', () => {
    const m = read('js/play/main.js');
    assert.ok(/const pokerOn = !guest && bagStaff;/.test(m), 'タイルは管理者（bagStaff）だけ');
    assert.ok(/\.\.\.\(pokerOn \? \['poker'\] : \[\]\)/.test(m) && /poker: \['spade', 'ポーカー'\]/.test(m) && /if \(k === 'poker'\) \{ location\.assign\('poker\.html'\); return; \}/.test(m));
    const h = read('poker.html');
    assert.ok(/<script src="js\/loginwall\.js"><\/script>/.test(h) && /js\/poker\/app\.js/.test(h) && /viewport-fit=cover/.test(h) && /noindex/.test(h));
    const a = read('js/poker/app.js');
    assert.ok(/ok = !!\(W && W\.me && W\.me\.staff && W\.villager\)/.test(a) && /showLocked/.test(a) && !/pokerCup/.test(a), 'ページも staff だけ（ほかの人は「準備中」）。大会の on ではページを開けない');
    for (const f of fs.readdirSync(path.join(ROOT, 'js', 'poker'))) {
      assert.ok(!/fullscreen|ads|banner|popup|track/i.test(f), 'ファイル名 ' + f);
      const s = read('js/poker/' + f); assert.ok(!/マイクラ|マインクラフト|カジノ|casino|WSOP|PokerStars/i.test(s), f + '：使わない名前');
    }
    const g = read('js/poker/game.js');
    assert.ok(/height:100dvh/.test(g), 'スマホは高さいっぱい');
    assert.ok(/name: npcName\(\), human: false/.test(g) && /const seatName = \(p\) => \(p\.human \? nameOf\(p\.v\) : p\.name\)/.test(g) && !/esc\(p\.name\)/.test(g), '12/19：NPC の名札は作った名前（見た目を借りた村人の名前は出さない）。本人の名前は参加している人（human）だけ');
    const w = read('tools/webhook/worker.mjs');
    assert.ok(!/t === 'poker'/.test(w), 'ふだんのチップは端末だけ（受け口に送らない）');
    const wp = w.slice(w.indexOf("if (t === 'pkcup') {"), w.indexOf("if (body.act === 'hi') return view({ pkcup"));
    assert.ok(wp.length > 0 && wp.includes("const P = pkcCfg(cfg && cfg.pokerCup);") && wp.includes("if (!P.on && !(await readJ(kv, 'staff:' + v, null))) return res({ error: 'forbidden' }, 403);"), '大会の受け口も on が false の間は staff だけ');
    assert.strictEqual(JSON.parse(read('data/config.json')).pokerCup.on, false, '大会はまだみんなに出さない');
    // 12/19 本人「レイズとかオールインとかのボタン欲しい」「ブラインドとかの時間とか今何歩とか」
    assert.ok(/data-a="fold">フォールド<\/button>.*data-a="raise".*class="allin" data-a="allin"/.test(g), '自分の番はフォールド・チェック/コール・レイズ・オールインを並べる');
    assert.ok(/data-a="allinGo"/.test(g), 'オールインは確かめを 1 回はさむ');
    assert.ok(/class="pk-hud"/.test(g) && /ハンド目/.test(g) && /ブラインド <b>/.test(g) && / BB`/.test(g) && /次 \$\{fmt/.test(g), '上の帯：ブラインド・何ハンド目・何 BB・次のブラインドまで');
  });

  t('ポーカーの大会：ブラインドが時間で上がる・順位・島コインの分け方（画面と受け口が同じ数）', async () => {
    const C0 = await imp('js/poker/cup.js'), W = await imp('tools/webhook/worker.mjs');
    const cfg = JSON.parse(read('data/config.json')).pokerCup;
    assert.deepStrictEqual(C0.CUP_DEF, W.PKC_DEF, '決まりの数は画面と受け口で同じ');
    const C = C0.cupCfg(cfg);
    assert.deepStrictEqual(C, { ...W.pkcCfg(cfg) }, 'config の読み方も同じ');
    assert.deepStrictEqual(C0.cupCfg({ fee: -5, blinds: [[20, 10]], split: [80, 40], solo: [300], npc: 9 }), C0.cupCfg({}), '変な値は使わない（集まった分より多く配らない）');
    assert.deepStrictEqual(W.pkcCfg({ fee: -5, blinds: [[20, 10]], split: [80, 40], solo: [300], npc: 9 }), W.pkcCfg({}));
    // ブラインド：levelSec ごとに次の段・最後の段で止まる
    const L = C.levelSec * 1000;
    assert.deepStrictEqual(C0.blindsAt(C, 0), { sb: 10, bb: 20 });
    assert.deepStrictEqual(C0.blindsAt(C, L - 1), { sb: 10, bb: 20 });
    assert.deepStrictEqual(C0.blindsAt(C, L), { sb: 15, bb: 30 }, '5 分で上がる');
    assert.deepStrictEqual(C0.blindsAt(C, 3 * L + 5), { sb: 50, bb: 100 });
    assert.deepStrictEqual(C0.blindsAt(C, 999 * L), { sb: 1000, bb: 2000 }, '最後の段で止まる');
    assert.strictEqual(C0.nextIn(C, 0), L); assert.strictEqual(C0.nextIn(C, L + 1000), L - 1000); assert.strictEqual(C0.nextIn(C, 999 * L), -1);
    for (let k = 1; k < C.blinds.length; k++) assert.ok(C.blinds[k][1] > C.blinds[k - 1][1], '段ごとに上がる');
    assert.strictEqual(C0.fmtClock(192000), '3:12');
    // 同じゲームで抜けた人：前のチップが少ない人が下
    const o = C0.bustOrder([{ i: 2, before: 300 }, { i: 4, before: 100 }, { i: 1, before: 300 }]);
    assert.deepStrictEqual(o.map((x) => x.i), [4, 1, 2]);
    // 人が 1 人（NPC だけが相手）：1 位でも参加料の 120％、平均は参加料より少ない
    const N = C.npc + 1, pays = []; for (let r = 1; r <= N; r++) pays.push(C0.soloPay(C, r));
    assert.deepStrictEqual(pays, [120, 100, 70, 40, 20, 0]);
    assert.ok(pays.reduce((s, x) => s + x, 0) / N < C.fee, '平均すると参加料より少ない（もうけ放題にしない）');
    assert.ok(Math.max(...pays) - C.fee <= C.fee * 0.2, '1 回の大会で増えるのは参加料の 2 割まで');
    for (let r = 1; r <= N; r++) assert.strictEqual(W.pkcSolo(C, r), C0.soloPay(C, r));
    // 人が 2 人以上：集まった参加料を split で（端数は 1 位・集まった分より多くは配らない）
    for (const h of [2, 3, 5, 7]) { const p = C0.poolPay({ ...C, fee: 33 }, h); assert.deepStrictEqual(p, W.pkcPool({ ...C, fee: 33 }, h)); assert.ok(p.reduce((s, x) => s + x, 0) <= 33 * h, '配りすぎない ' + h); assert.ok(p.every((x, k) => k === 0 || x <= p[k - 1])); }
    assert.deepStrictEqual(C0.poolPay(C, 3), [150, 90, 60]);
    // ありえる順位：N − 順位 人が抜けるのに 1 人 minBustSec 秒
    assert.strictEqual(C0.plausibleRank(C, 1, 6, 10e3), 6, '10 秒で 1 位はありえない');
    assert.strictEqual(C0.plausibleRank(C, 1, 6, 5 * C.minBustSec * 1000), 1);
    assert.strictEqual(C0.plausibleRank(C, 1, 6, 2 * C.minBustSec * 1000), 4, 'その時間で届く順位まで');
    assert.strictEqual(C0.plausibleRank(C, 6, 6, 1000), 6);
    for (const bad of [0, 7, 1.5, '1', null]) assert.strictEqual(C0.plausibleRank(C, bad, 6, 3600e3), 6, '変な順位は最下位 ' + bad);
    assert.strictEqual(C0.plausibleRank(C, 1, 6, (C.maxMin + 1) * 60e3), 6, '時間を過ぎたら最下位');
    for (const [r, n, e] of [[1, 6, 10e3], [2, 6, 90e3], [3, 4, 3600e3], [1, 6, 99 * 60e3]]) assert.strictEqual(W.pkcRank(C, r, n, e), C0.plausibleRank(C, r, n, e));
  });

  t('ポーカーの大会：NPC だけで最後まで打つと、順位が 1〜N に 1 つずつ決まる（ブラインドが上がって終わる）', async () => {
    const R = await imp('js/poker/rules.js'), A = await imp('js/poker/ai.js'), C0 = await imp('js/poker/cup.js');
    const C = C0.cupCfg({}), rng = seeded(77);
    const T = R.newTable({ seats: [0, 1, 2, 3, 4, 5].map((k) => ({ id: 'n' + k, chips: C.startChips, style: A.styleFor(k) })), rng });
    const rank = new Map(); let t = 0, h = 0;
    for (; h < 500 && T.seats.filter((p) => p.chips > 0).length > 1; h++) {
      ({ sb: T.sb, bb: T.bb } = C0.blindsAt(C, t));
      const bef = T.seats.map((p) => p.chips);
      assert.ok(R.startHand(T));
      for (let g = 0; T.street !== 'done' && g < 300; g++) R.act(T, A.decide(T, rng, { iters: 8 }));
      t += 30e3;
      assert.strictEqual(T.seats.reduce((s, p) => s + p.chips, 0), 6 * C.startChips, 'チップは増えも減りもしない');
      const bust = []; T.seats.forEach((p, i) => { if (p.chips <= 0 && !rank.has(i)) bust.push({ i, before: bef[i] }); });
      const al = T.seats.filter((p) => p.chips > 0).length;
      C0.bustOrder(bust).forEach((x, k) => rank.set(x.i, al + bust.length - k));
    }
    T.seats.forEach((p, i) => { if (!rank.has(i)) rank.set(i, 1); });
    assert.ok(h < 500, '終わる ' + h);
    assert.deepStrictEqual([...rank.values()].sort((a, b) => a - b), [1, 2, 3, 4, 5, 6], '順位が 1 つずつ');
  });

  at('ポーカーの大会：受け口が参加料を引き、順位で島コインを足す（1 つの大会に 1 回・ありえない順位はしぼる・1 日の回数・staff 以外は断る）', async () => {
    const W = await imp('tools/webhook/worker.mjs');
    W._resetSiteConfig(); W._resetSiteFiles();
    const config = JSON.parse(read('data/config.json'));
    const store = new Map(); let puts = [];
    const kv = { get: async (k) => (store.has(k) ? store.get(k) : null), put: async (k, v) => { puts.push(k); store.set(k, v); }, delete: async (k) => { store.delete(k); }, list: async ({ prefix }) => ({ keys: [...store.keys()].filter((k) => k.startsWith(prefix)).map((name) => ({ name })), list_complete: true }) };
    const cfg = { ...config, coin: { ...(config.coin || {}), on: true }, pokerCup: { ...config.pokerCup, on: false } };
    const life = { bob: { level: 3, slots: 8, coin: 1000, inv: [] }, amy: { level: 3, slots: 8, coin: 500, inv: [] }, cat: { level: 3, slots: 8, coin: 50, inv: [] } };
    const realFetch = globalThis.fetch;
    globalThis.fetch = async (url) => { const u = String(url); if (u.endsWith('/data/config.json')) return new Response(JSON.stringify(cfg), { status: 200 }); if (u.endsWith('/data/life.json')) return new Response(JSON.stringify(life), { status: 200 }); return new Response('{}', { status: 404 }); };
    try {
      const env = { TOWN_KV: kv, DM_QUEUE_TOKEN: 'q'.repeat(24), SITE_ORIGIN: 'https://isle.example', META_APP_SECRET: 's'.repeat(16) };
      store.set('staff:bob', JSON.stringify({ v: 'bob' })); store.set('staff:cat', JSON.stringify({ v: 'cat' }));
      const t0 = Date.parse('2026-12-19T03:00:00Z');
      const tb = await W.issueMe(env, 'bob', t0), ta = await W.issueMe(env, 'amy', t0), tc = await W.issueMe(env, 'cat', t0);
      let now = Date.parse('2026-12-19T04:00:00Z');
      const call = (tok, body) => W.playApi(new Request('https://w.example/play/coin', { method: 'POST', headers: { Authorization: 'Bearer ' + tok, 'Content-Type': 'application/json' }, body: JSON.stringify(body) }), env, now).then(async (r) => ({ status: r.status, j: await r.json() }));
      assert.strictEqual((await call(ta, { t: 'pkcup', act: 'hi' })).status, 403, 'staff でない人は断る');
      assert.strictEqual((await call(ta, { t: 'pkcup', act: 'join' })).status, 403);
      puts = []; let r = await call(tb, { t: 'pkcup', act: 'hi' });
      assert.strictEqual(r.status, 200); assert.strictEqual(r.j.pkcup.ready, 1); assert.strictEqual(r.j.pkcup.fee, 100); assert.strictEqual(r.j.coin, 1000); assert.strictEqual(r.j.pkcup.cur, null);
      assert.ok(!puts.some((k) => k.startsWith('pkc:')), '読むだけの時は書かない');
      // 参加：参加料を引いて、大会の id を残す
      puts = []; r = await call(tb, { t: 'pkcup', act: 'join' });
      assert.strictEqual(r.status, 200, JSON.stringify(r.j)); assert.strictEqual(r.j.coin, 900); assert.strictEqual(r.j.pkcup.paid, 100); assert.strictEqual(r.j.pkcup.cur.N, 6);
      const id = r.j.pkcup.cur.id; assert.ok(typeof id === 'string' && id.length >= 8);
      assert.ok(puts.filter((k) => k.startsWith('pkc:')).length === 1&& puts.length <= 3, '書き込みは少なく ' + puts.join(','));
      // 開き直し：同じ大会の続き（二重に払わない）
      now += 60e3; r = await call(tb, { t: 'pkcup', act: 'join' });
      assert.strictEqual(r.j.pkcup.again, 1); assert.strictEqual(r.j.pkcup.cur.id, id); assert.strictEqual(r.j.coin, 900);
      // 知らない id には払わない
      assert.strictEqual((await call(tb, { t: 'pkcup', act: 'end', id: 'nope', rank: 1 })).status, 400);
      // 2 分で「1 位」は ありえない：その時間で届く順位までにしぼる（40 秒に 1 人 → 3 人抜けて 3 位）
      now += 60e3; r = await call(tb, { t: 'pkcup', act: 'end', id, rank: 1, got: 9999, coin: 9999 });
      assert.strictEqual(r.status, 200, JSON.stringify(r.j)); assert.strictEqual(r.j.pkcup.last.rank, 3); assert.strictEqual(r.j.pkcup.last.asked, 1); assert.strictEqual(r.j.pkcup.last.got, 70); assert.strictEqual(r.j.coin, 970, '画面が送った got・coin は使わない');
      // 同じ大会は 1 回だけ
      assert.strictEqual((await call(tb, { t: 'pkcup', act: 'end', id, rank: 1 })).status, 400, '2 回は払わない'); assert.strictEqual((await call(tb, { t: 'pkcup', act: 'hi' })).j.coin, 970);
      // 時間をかけた 1 位：120
      r = await call(tb, { t: 'pkcup', act: 'join' }); const id2 = r.j.pkcup.cur.id; assert.strictEqual(r.j.coin, 870);
      now += 20 * 60e3; r = await call(tb, { t: 'pkcup', act: 'end', id: id2, rank: 1 }); assert.strictEqual(r.j.pkcup.last.rank, 1); assert.strictEqual(r.j.coin, 990);
      // 最下位は 0（書くのは pkc: だけ）
      r = await call(tb, { t: 'pkcup', act: 'join' }); const id3 = r.j.pkcup.cur.id; now += 60e3;
      puts = []; r = await call(tb, { t: 'pkcup', act: 'end', id: id3, rank: 6 }); assert.strictEqual(r.j.pkcup.last.got, 0); assert.strictEqual(r.j.coin, 890); assert.deepStrictEqual(puts.filter((k) => !k.startsWith('pkc:')), [], '0 枚の時は島コインの記録を書かない');
      // 時間を過ぎた大会は最下位（島コインなし）
      r = await call(tb, { t: 'pkcup', act: 'join' }); const id4 = r.j.pkcup.cur.id; now += (cfg.pokerCup.maxMin + 1) * 60e3;
      r = await call(tb, { t: 'pkcup', act: 'end', id: id4, rank: 1 }); assert.strictEqual(r.j.pkcup.last.rank, 6); assert.strictEqual(r.j.pkcup.last.got, 0);
      // 1 日 perDay 回まで（その日 JST）
      now = Date.parse('2026-12-19T10:00:00Z');
      r = await call(tb, { t: 'pkcup', act: 'join' }); assert.strictEqual(r.status, 200, '5 回目'); now += 600e3; await call(tb, { t: 'pkcup', act: 'end', id: r.j.pkcup.cur.id, rank: 2 });
      assert.strictEqual((await call(tb, { t: 'pkcup', act: 'join' })).status, 429, '6 回目は断る');
      now = Date.parse('2026-12-20T01:00:00Z'); assert.strictEqual((await call(tb, { t: 'pkcup', act: 'join' })).status, 200, '次の日はまた参加できる');
      // 島コインが足りない
      r = await call(tc, { t: 'pkcup', act: 'join' }); assert.strictEqual(r.status, 400); assert.ok(/足りない/.test(r.j.error)); assert.strictEqual((await call(tc, { t: 'pkcup', act: 'hi' })).j.pkcup.cur, null);
      assert.strictEqual((await call(tb, { t: 'pkcup', act: 'zzz' })).status, 400);
      // on にすればみんな
      cfg.pokerCup.on = true; W._resetSiteConfig();
      assert.strictEqual((await call(ta, { t: 'pkcup', act: 'hi' })).status, 200);
    } finally { globalThis.fetch = realFetch; W._resetSiteConfig(); W._resetSiteFiles(); }
  });
};

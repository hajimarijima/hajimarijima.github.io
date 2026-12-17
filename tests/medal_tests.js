'use strict';
// メダルの塔（medal.html・ためし・管理者だけ）：財布と BET・4 段の割合と払い戻し・入口（管理者だけ）・寸法（めり込まない）
const fs = require('fs');
const path = require('path');
const assert = require('assert');

module.exports = function medalTests({ t, at, ROOT }) {
  const imp = (f) => import(require('url').pathToFileURL(path.join(ROOT, f)).href);
  const J = (s) => Date.parse(s + '+09:00'); // 日本時間
  const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');

  at('メダルの塔：はじめ 50 枚・毎日 0 時（日本時間）に 50 枚まで補充（多い人には足さない）・BET は 1〜10 で持っている枚数まで・打つと BET 枚へる', async () => {
    const R = await imp('js/medal/rules.js');
    const w0 = R.wallet(null, J('2026-12-17T10:00:00'));
    assert.strictEqual(w0.n, 50); assert.strictEqual(w0.first, true); assert.strictEqual(w0.bet, 1);
    const same = R.wallet({ ...R.pack(w0), n: 3 }, J('2026-12-17T23:59:00'));
    assert.strictEqual(same.n, 3, '同じ日は足さない'); assert.strictEqual(same.gift, 0);
    const next = R.wallet({ ...R.pack(w0), n: 3 }, J('2026-12-18T00:00:30'));
    assert.strictEqual(next.n, 50, '次の日の 0 時に 50 枚まで'); assert.strictEqual(next.gift, 47);
    assert.strictEqual(R.wallet({ ...R.pack(w0), n: 320, day: '2026-12-16' }, J('2026-12-17T08:00:00')).n, 320, '多い人には足さない');
    assert.strictEqual(R.wallet({ n: 10 ** 9, day: '2026-12-17' }, J('2026-12-17T08:00:00')).n, R.MEDAL.max, '上限');
    assert.strictEqual(R.wallet({ n: -5 }, J('2026-12-17T08:00:00')).n, 50, 'こわれた記録ははじめから');
    assert.strictEqual(R.setBet(w0, 99).bet, 10); assert.strictEqual(R.setBet(w0, 0).bet, 1); assert.strictEqual(R.setBet({ ...w0, n: 4 }, 9).bet, 4, '持っている枚数まで');
    const w5 = R.setBet(w0, 5); assert.strictEqual(R.bet(w5).n, 45); assert.strictEqual(R.bet({ ...w5, n: 4 }), null, '足りなければ打てない');
    assert.strictEqual(R.gain(w0, 7).n, 57); assert.strictEqual(R.untilRefill(J('2026-12-17T23:00:00')), 3600000);
  });

  at('メダルの塔：動画の仕組み（4 段の回る輪・1 段目は OUT と UP 2 つ・倍率）と、払い戻しが賭けた分の 85〜95%（計算と、40 万回打った数が合う）', async () => {
    const R = await imp('js/medal/rules.js');
    assert.strictEqual(R.STAGES.length, 4, '4 段');
    const p0 = R.STAGES[0].pockets; assert.strictEqual(p0.filter((c) => c === 'up').length, 2); assert.ok(p0.every((c) => c === 'up' || c === 'out' || c === 'out2'));
    assert.strictEqual(p0.indexOf('up', 1) - p0.indexOf('up'), p0.length / 2, 'UP は向かい合わせ');
    const kinds = (k) => [...new Set(R.STAGES[k].pockets)].sort().join(',');
    assert.strictEqual(kinds(1), 'up,x1,x2,xq'); assert.strictEqual(kinds(2), 'hold,up,x3,x6,xq'); assert.strictEqual(kinds(3), 'jp,x12,x15,x6');
    for (let k = 1; k < 4; k++) { assert.ok(Math.abs(Object.values(R.ODDS[k]).reduce((a, b) => a + b, 0) - 1) < 1e-9); for (const c of Object.keys(R.ODDS[k])) assert.ok(R.STAGES[k].pockets.includes(c), c + ' のポケットがある'); }
    assert.ok(R.P_UP_OPEN > R.P_UP_SHUT, '門が下がった時に打つと UP に入りやすい');
    assert.ok(R.rtpRandom >= 0.85 && R.rtpRandom <= 0.95, '適当に打つ ' + R.rtpRandom);
    assert.ok(R.rtpTimed >= 0.85 && R.rtpTimed <= 0.95, 'うまく打つ ' + R.rtpTimed);
    let seed = 11; const rng = () => { seed = (seed + 0x6d2b79f5) | 0; let x = Math.imul(seed ^ (seed >>> 15), 1 | seed); x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x; return ((x ^ (x >>> 14)) >>> 0) / 4294967296; }; // mulberry32
    const N = 400000, bet = 3; let paid = 0, open = 0;
    for (let i = 0; i < N; i++) {
      const g = R.gateAt(rng() * R.gatePeriod * 100); if (g.open) open++;
      if (!R.shot(g.open, rng)) continue;
      for (let k = 1; k < 4;) { const c = R.draw(k, rng); if (c === 'up') { k++; continue; } if (c === 'hold') continue; paid += R.pay(c, bet, c === 'xq' ? R.drawQ(rng) : 1); break; }
    }
    assert.ok(Math.abs(open / N - R.openShare) < 0.01, '門が下がっている割合 ' + open / N);
    assert.ok(Math.abs(paid / (N * bet) - R.rtpRandom) < 0.03, '打った数の払い戻し ' + paid / (N * bet) + ' / 計算 ' + R.rtpRandom);
    assert.strictEqual(R.pay('x6', 4), 24); assert.strictEqual(R.pay('xq', 4, 7), 28); assert.strictEqual(R.pay('jp', 2), 120); assert.strictEqual(R.pay('out', 9), 0);
  });

  t('メダル落とし：管理者だけ（config.medalPusher.on は false）・遊ぶのタイルから medal.html・ページもログインの関所と staff の判定', () => {
    const cfgTxt = read('data/config.json'), cfg = JSON.parse(cfgTxt);
    assert.strictEqual(cfg.medalPusher.on, false, 'みんなにはまだ出さない');
    assert.ok(/"medalPusher": \{ "on": false, "note": "/.test(cfgTxt), 'config は "key": "value" の形');
    const m = read('js/play/main.js');
    assert.ok(/const medalOn = !guest && \(bagStaff \|\| !!\(config\.medalPusher && config\.medalPusher\.on\)\)/.test(m), 'タイルは管理者（bagStaff）か config.medalPusher.on');
    assert.ok(/\.\.\.\(medalOn \? \['medal'\] : \[\]\)/.test(m) && /medal: \['coins', 'メダル落とし'\]/.test(m) && /if \(k === 'medal'\) \{ location\.assign\('medal\.html'\); return; \}/.test(m));
    const h = read('medal.html');
    assert.ok(/<script src="js\/loginwall\.js"><\/script>/.test(h) && /js\/medal\/app\.js/.test(h) && /viewport-fit=cover/.test(h));
    const a = read('js/medal/app.js');
    assert.ok(/W\.me\.staff/.test(a) && /medalPusher/.test(a) && /showLocked/.test(a), 'ほかの人は「準備中」');
    for (const f of ['medal.html', 'js/medal/app.js', 'js/medal/game.js', 'js/medal/rules.js']) {
      const s = read(f); assert.ok(!/マイクラ|マインクラフト/.test(s), f + '：使わない言葉');
    }
    for (const f of fs.readdirSync(path.join(ROOT, 'js', 'medal'))) assert.ok(!/fullscreen|ads|banner|popup|track/i.test(f), 'ファイル名');
    assert.ok(/height:100dvh/.test(read('js/medal/game.js')), 'スマホは高さいっぱい');
  });

  t('メダルの塔：寸法（輪の上の物は、上を通るといの床・腕より低い。かごのすき間をボールが通る。門が上がった時の札はボールより上）', () => {
    const g = read('js/medal/game.js');
    const num = (n) => { const r = new RegExp(`\\b${n} = (-?[0-9.]+)`).exec(g); assert.ok(r, n); return +r[1]; };
    const BR = num('BR'), ROLL_UP = num('ROLL_UP'), DIV_H = num('DIV_H'), SIGN_H = num('SIGN_H'), LIP_H = num('LIP_H'), CAGE = num('CAGE'), ROD = num('ROD'), CHUTE_TOP = num('CHUTE_TOP'), GATE_UP = num('GATE_UP'), ARM_Y = num('ARM_Y');
    assert.ok(DIV_H < ROLL_UP - 0.008 && LIP_H < ROLL_UP - 0.008, 'しきり・ふちは、といの床の下');
    assert.ok(ARM_Y > SIGN_H && ARM_Y > 2 * BR, '右の腕は札とポケットのボールより上');
    assert.ok(CAGE - ROD > BR, 'かごの中をボールが上がる');
    assert.ok(2 * CAGE * Math.sin(Math.PI / 3) - 2 * ROD > 2 * BR, 'かごのすき間（120°）をボールが通る');
    assert.ok(0.05 < ROLL_UP && 0.05 + GATE_UP - 0.045 > ROLL_UP + 2 * BR, '門の札：下がった時はボールの下・上がった時はボールの上');
    assert.ok(CHUTE_TOP > SIGN_H + 0.04, '坂は札の上を通る');
    assert.ok(!/pusher|PPER|medalFaceTex/.test(g), '押し出しの台はない');
    assert.ok(/sweep/.test(g) && /ballHits/.test(g), 'ボールのめり込みを早送りで確かめる仕組み');
  });
};

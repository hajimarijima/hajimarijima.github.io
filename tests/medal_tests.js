'use strict';
// メダル落とし（medal.html・ためし・管理者だけ）：財布（はじめの枚数・毎日の補充・上限）・ボールの段の抽選の割合・入口（管理者だけ）・ボールの段の寸法（めり込まない）
const fs = require('fs');
const path = require('path');
const assert = require('assert');

module.exports = function medalTests({ t, at, ROOT }) {
  const imp = (f) => import(require('url').pathToFileURL(path.join(ROOT, f)).href);
  const J = (s) => Date.parse(s + '+09:00'); // 日本時間
  const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');

  at('メダル落とし：はじめ 50 枚・毎日 0 時（日本時間）に 50 枚まで補充（多い人には足さない）・入れると 1 枚へって JP が育つ・0 枚では入れられない', async () => {
    const R = await imp('js/medal/rules.js');
    const w0 = R.wallet(null, J('2026-12-17T10:00:00'));
    assert.strictEqual(w0.n, 50); assert.strictEqual(w0.first, true); assert.strictEqual(w0.day, '2026-12-17');
    const same = R.wallet({ ...R.pack(w0), n: 3 }, J('2026-12-17T23:59:00'));
    assert.strictEqual(same.n, 3, '同じ日は足さない'); assert.strictEqual(same.gift, 0);
    const next = R.wallet({ ...R.pack(w0), n: 3 }, J('2026-12-18T00:00:30'));
    assert.strictEqual(next.n, 50, '次の日の 0 時に 50 枚まで'); assert.strictEqual(next.gift, 47);
    const rich = R.wallet({ ...R.pack(w0), n: 320, day: '2026-12-16' }, J('2026-12-17T08:00:00'));
    assert.strictEqual(rich.n, 320, '50 枚より多い人には足さない'); assert.strictEqual(rich.gift, 0);
    assert.strictEqual(R.wallet({ n: 10 ** 9, day: '2026-12-17' }, J('2026-12-17T08:00:00')).n, R.MEDAL.max, '上限');
    assert.strictEqual(R.wallet({ n: -5 }, J('2026-12-17T08:00:00')).n, 50, 'こわれた記録ははじめから');
    const w1 = R.insert(w0); assert.strictEqual(w1.n, 49); assert.strictEqual(w1.jp, R.MEDAL.jpBase + R.MEDAL.jpAdd);
    assert.strictEqual(R.insert({ ...w0, n: 0 }), null, '0 枚では入れられない');
    assert.strictEqual(R.gain(w1, 5).n, 54); assert.ok(R.gain(w1, 5).best >= 54);
    assert.strictEqual(R.untilRefill(J('2026-12-17T23:00:00')), 3600000);
  });

  at('メダル落とし：ボールの抽選（動画の仕組み）は 3 段。適当に押すと UP は 1/8 前後・うまく押すと 1/3 前後。上の段ほど口が短く OUT の枚数が多い', async () => {
    const R = await imp('js/medal/rules.js');
    let seed = 7; const rng = () => { seed = (seed + 0x6d2b79f5) | 0; let x = Math.imul(seed ^ (seed >>> 15), 1 | seed); x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x; return ((x ^ (x >>> 14)) >>> 0) / 4294967296; }; // mulberry32
    assert.ok(R.STAGES.length >= 3 && R.STAGES.length <= 4, '3〜4 段');
    for (let s = 0; s < R.STAGES.length; s++) {
      // 適当に押す：時計のどこかで押して、その時の口で決める
      let up = 0, open = 0; const N = 120000, P = R.upPeriod(s);
      for (let i = 0; i < N; i++) { const u = R.upAt(s, rng() * P * 50); if (u.open) open++; if (R.shot(u.open, rng)) up++; }
      assert.ok(Math.abs(open / N - R.openShare(s)) < 0.01, `${s} 段目の口が開いている割合 ${open / N}`);
      assert.ok(Math.abs(up / N - R.randomRate(s)) < 0.006, `${s} 段目の UP ${up / N}`);
      assert.ok(R.randomRate(s) > 1 / 11 && R.randomRate(s) < 1 / 6.5, `${s} 段目の適当押し ${R.randomRate(s)}（1/8 前後）`);
      if (s) { assert.ok(R.STAGES[s].open < R.STAGES[s - 1].open, '上の段ほど口が短い'); assert.ok(R.payOut(s) > R.payOut(s - 1), '上の段ほど OUT の枚数が多い'); }
    }
    assert.ok(Math.abs(R.P_OPEN - 1 / 3) < 1e-9, 'うまく押すと 1/3');
    // UP の動き：開いている間は 1 つのポケットに止まり（下がっている）、次は別のポケット。場所は 0〜CELLS-1
    for (let s = 0; s < R.STAGES.length; s++) for (let n = 0; n < 200; n++) {
      const c = R.upCell(s, n); assert.ok(c >= 0 && c < R.CELLS && c !== R.upCell(s, n + 1));
      const u = R.upAt(s, n * R.upPeriod(s) + 0.01); assert.ok(u.open && u.lift === 0 && u.pos === c);
      const m = R.upAt(s, n * R.upPeriod(s) + R.STAGES[s].open + R.UP_RISE + R.UP_MOVE / 2); assert.ok(!m.open && m.lift === 1, '横へ動く間は上がっている');
    }
    assert.strictEqual(R.payJP(123.5), 123);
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

  t('メダル落とし：ボールの段の寸法（ボールはポケット・UP に収まり、上がった UP はボールとしきりの上を通る）', () => {
    const g = read('js/medal/game.js');
    const num = (n) => { const r = new RegExp(`\\b${n} = (-?[0-9.]+)`).exec(g); assert.ok(r, n); return +r[1]; };
    const BR = num('BR'), CW = num('CW'), CD = num('CD'), CELLD = num('CELLD'), UPH = num('UPH'), CAR = num('CAR');
    assert.ok(CW / 2 - 0.003 > BR, 'しきり（厚み 0.006）の間にボールが入る');
    assert.ok(CD / 2 > BR, 'ポケットの奥行き');
    assert.ok(0.044 - 0.002 >= BR, 'UP の左右の板の内側にボールが入る');
    assert.ok(0.044 + 0.002 < CW / 2 - 0.003, 'UP の板としきりがぶつからない');
    assert.ok(-CELLD + UPH > 2 * BR, '上がった UP の底は、台の上を転がるボールより上');
    assert.ok(Math.hypot(0.034, CAR) >= BR + 0.005 - 1e-4, '台車の輪にボールがめり込まない');
    assert.ok(/sweep/.test(g) && /ballHits/.test(g), 'ボールのめり込みを早送りで確かめる仕組み');
  });
};

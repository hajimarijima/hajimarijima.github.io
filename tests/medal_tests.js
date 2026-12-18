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

  at('メダルの塔：動画の仕組み（4 段の回る輪・1 段目は OUT・×1・×2 と UP 2 つ・倍率）と、ポケットの幅は全部同じ', async () => {
    const R = await imp('js/medal/rules.js');
    assert.strictEqual(R.STAGES.length, 4, '4 段');
    const p0 = R.STAGES[0].pockets; assert.strictEqual(p0.filter((c) => c === 'up').length, 2); assert.ok(p0.every((c) => ['up', 'out', 'out2', 'x1', 'x2'].includes(c))); assert.ok(p0.includes('x1') && p0.includes('x2'), '1 段目に等倍と ×2（12/18）');
    assert.strictEqual(p0.indexOf('up', 1) - p0.indexOf('up'), p0.length / 2, 'UP は向かい合わせ');
    const kinds = (k) => [...new Set(R.STAGES[k].pockets)].sort().join(',');
    assert.strictEqual(kinds(1), 'up,x1,x2,xq'); assert.strictEqual(kinds(2), 'hold,up,x3,x6,xq'); assert.strictEqual(kinds(3), 'jp,x12,x15,x6');
    for (let k = 0; k < 4; k++) assert.ok(Math.abs(R.STAGES[k].w.reduce((a, b) => a + b, 0) - 1) < 1e-9, '幅の合計は 1 周');
    for (let k = 0; k < 4; k++) assert.ok(R.STAGES[k].w.every((w) => Math.abs(w - R.STAGES[k].w[0]) < 1e-12), `${k + 1} 段目：ポケットの幅は全部同じ（12/18）`);
    for (let k = 0; k < 4; k++) { assert.ok(Math.abs(Object.values(R.ODDS[k]).reduce((a, b) => a + b, 0) - 1) < 1e-9); for (const c of Object.keys(R.ODDS[k])) assert.ok(R.STAGES[k].pockets.includes(c), c + ' のポケットがある'); }
    assert.ok(!('shot' in R) && !('P_UP_OPEN' in R), '結果をくじで決めない（物理で止まったポケットが結果）');
    assert.strictEqual(R.pay('x6', 4), 24); assert.strictEqual(R.pay('xq', 4, 7), 28); assert.strictEqual(R.pay('jp', 2), 120); assert.strictEqual(R.pay('out', 9), 0);
    const g = R.gateAt(0.1); assert.ok(g.open && g.lift === 0, '門は下がった所から');
  });

  at('メダルの塔：物理で多く打つと、入る割合はほぼポケットの幅・払い戻しは賭けた分の 85〜95%・めり込み 0.5mm 未満・すり抜けて落ちない', async () => {
    const R = await imp('js/medal/rules.js'), P = await imp('js/medal/physics.js');
    let seed = 2026; const rnd = () => { seed = (seed + 0x6d2b79f5) | 0; let x = Math.imul(seed ^ (seed >>> 15), 1 | seed); x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x; return ((x ^ (x >>> 14)) >>> 0) / 4294967296; }; // mulberry32
    const N = [3000, 2500, 2500, 2500], f = [];
    let deep = 0, who = '';
    for (let k = 0; k < 4; k++) {
      const c = {};
      for (let i = 0; i < N[k]; i++) {
        const r = P.simulate(k, rnd() * 1000, P.launchSpeed(k, rnd()), 40, i % 10 === 0);
        if (r.deep > deep) { deep = r.deep; who = `${k}段目 ${r.who}`; }
        assert.ok(r.cell >= 0, `${k + 1} 段目：止まらない・落ちた（${i} 回目）`);
        c[r.code] = (c[r.code] || 0) + 1 / N[k];
      }
      f[k] = c;
      if (k) { const want = {}; R.STAGES[k].pockets.forEach((q, i) => (want[q] = (want[q] || 0) + R.STAGES[k].w[i])); for (const q in want) assert.ok(Math.abs((c[q] || 0) - want[q]) < 0.06, `${k + 1} 段目 ${q}：${(c[q] || 0).toFixed(3)} / 幅 ${want[q].toFixed(3)}`); }
    }
    assert.ok(deep < 0.0005, 'めり込み ' + (deep * 1000).toFixed(2) + 'mm ' + who);
    const g = (o, q) => o[q] || 0;
    const ev3 = 6 * g(f[3], 'x6') + 12 * g(f[3], 'x12') + 15 * g(f[3], 'x15') + R.MULT.jp * g(f[3], 'jp');
    const ev2 = (3 * g(f[2], 'x3') + 6 * g(f[2], 'x6') + ((R.XQ_MAX + 1) / 2) * g(f[2], 'xq') + g(f[2], 'up') * ev3) / (1 - g(f[2], 'hold'));
    const ev1 = g(f[1], 'x1') + 2 * g(f[1], 'x2') + ((R.XQ_MAX + 1) / 2) * g(f[1], 'xq') + g(f[1], 'up') * ev2;
    const pUp = g(f[0], 'up'), rtp = pUp * ev1 + g(f[0], 'x1') + 2 * g(f[0], 'x2');
    assert.ok(pUp < R.ODDS[0].up, '門が上がると UP に入れない時がある ' + pUp);
    assert.ok(rtp >= 0.85 && rtp <= 0.95, `払い戻し ${rtp.toFixed(3)}（UP ${pUp.toFixed(3)}・×1 ${g(f[0], 'x1').toFixed(3)}・×2 ${g(f[0], 'x2').toFixed(3)}・2 段目から先の見込み ${ev1.toFixed(2)}）`);
    assert.ok(Math.abs(R.rtp(f[0]) - rtp) < 0.05, 'rules の見込みと物理の測りがほぼ同じ');
    // すり抜け：いちばん速く打っても、どの段も止まる（1 こまで動くのは、ボールの半径とうすい板の半分より小さい）
    assert.ok(P.VMAX * P.H < P.BR - P.DIV_T / 2);
    for (let k = 0; k < 4; k++) for (let i = 0; i < 6; i++) { const r = P.simulate(k, 7 + i * 1.3, P.VMAX, 60, true); assert.ok(r.cell >= 0 && r.deep < 0.0005, `${k + 1} 段目を速く打つ ${JSON.stringify(r)}`); }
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

  at('メダルの塔：寸法（ポケットは手前が開いた箱で札は屋根の上・かべは輪のふちの内側・ガラスの前は低い・絵は当たりの形と同じ数から・結果は物理）', async () => {
    const P = await imp('js/medal/physics.js'), g = read('js/medal/game.js');
    assert.ok(P.DIV_H < P.ROLL_UP - 0.008 && P.LIP_H < P.ROLL_UP - 0.008, '箱のかべ・ふちは、といの床より低い');
    assert.ok(P.HOOD_H > P.DIV_H, '奥の屋根はかべより高い（箱に見える）');
    for (let k = 0; k < 4; k++) { const RB = P.ringBoxes(k), st = P.ST[k]; for (const o of RB.div) { const r = Math.hypot(o.cx, o.cz); assert.ok(r + o.hu < st.R - 0.012 && r - o.hu > st.r, 'かべは輪の内'); } }
    assert.ok(P.CAGE - P.ROD > P.BR, 'かごの中をボールが上がる');
    assert.ok(P.gateTop(0) === P.LIP_H && P.gateTop(1) - P.GATE_PL > 0 && P.gateTop(1) - P.GATE_PL < 2 * P.BR, '門：下がるとふちと同じ高さ・上がると板の下をボールが通れない');
    assert.ok(P.glassTop(P.FRONT) <= 0.1 && P.glassTop(P.FRONT + Math.PI) >= 0.18, 'ガラスは前が低く、うしろが高い');
    for (let k = 0; k < 3; k++) assert.ok(P.GLASS_R(k) > P.RT(k) + P.RAIL_OFF + P.RAIL_R + 0.01, 'ガラスはレールの外');
    assert.ok(/P\.ringBoxes\(k\)/.test(g) && /P\.troughBoxes\(k\)/.test(g) && /P\.gateBoxes\(g, 0\)/.test(g) && /tr\.h\(/.test(g), '絵は当たりの形（physics.js）と同じ数から作る');
    assert.ok(/P\.stepBall\(s, T\)/.test(g) && /P\.makeBall\(/.test(g) && !/R\.draw\(|R\.shot\(/.test(g), 'ボールは物理で動き、止まったポケットが結果');
    assert.ok(!/CHUTE_TOP|ARM_Y|THR\b/.test(g), 'といの外へ出る坂・腕はない（出口は箱の穴）');
    assert.ok(!/pusher|PPER|medalFaceTex/.test(g), '押し出しの台はない');
    assert.ok(/sweep/.test(g) && /ballHits/.test(g), 'ボールと絵のめり込みを早送りで確かめる仕組み');
    for (const f of ['js/medal/physics.js']) assert.ok(!/マイクラ|マインクラフト/.test(read(f)), f + '：使わない言葉');
  });

};

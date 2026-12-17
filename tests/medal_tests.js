'use strict';
// メダル落とし（medal.html・ためし・管理者だけ）：財布（はじめの枚数・毎日の補充・上限）・ボールの行き先の割合・入口（管理者だけ）・ボールの塔の寸法（めり込まない）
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

  at('メダル落とし：ボールの行き先（JP・30・10・4・はずれ）は決まった割合で、入るポケットは盤の上の同じ種類のどれか', async () => {
    const R = await imp('js/medal/rules.js');
    let seed = 7; const rng = () => { seed = (seed + 0x6d2b79f5) | 0; let x = Math.imul(seed ^ (seed >>> 15), 1 | seed); x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x; return ((x ^ (x >>> 14)) >>> 0) / 4294967296; }; // mulberry32
    const c = {}, N = 200000;
    for (let i = 0; i < N; i++) { const r = R.draw(rng); c[r.win] = (c[r.win] || 0) + 1; assert.strictEqual(R.POCKETS[r.pocket], r.win); }
    for (const [k, p] of R.ODDS) assert.ok(Math.abs(c[k] / N - p) < p * 0.12 + 0.002, `${k} の割合 ${c[k] / N}`);
    assert.ok(R.POCKETS.includes('jp') && R.POCKETS.includes('miss'));
    assert.strictEqual(R.payOf('jp', 123.5), 123); assert.strictEqual(R.payOf('s10', 200), 10); assert.strictEqual(R.payOf('miss', 200), 0);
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

  t('メダル落とし：ボールの塔の寸法（ボールはレール 2 本に乗る高さ・管と橋のはなれ・盤のふちとポケットの輪に当たらない）', () => {
    const g = read('js/medal/game.js');
    const num = (n) => { const r = new RegExp(`\\b${n} = (-?[0-9.]+)`).exec(g); assert.ok(r, n); return +r[1]; };
    const BR = num('BR'), RG = num('RG'), RR = num('RR'), BH = num('BH'), RIM = num('RIM'), PK = num('PK'), PKR = num('PKR');
    // らせんの坂（2 周で 0.56 下がる）でも、ボールのまん中からレールの線までが BR+RR 以上
    const slope = Math.atan((1.3 - 0.75) / (2 * 2 * Math.PI * 0.2));
    assert.ok(Math.hypot(RG, BH * Math.cos(slope)) >= BR + RR - 1e-4, 'レールにめり込まない');
    // ふちを回る所：盤のふちの輪（半径 0.305・太さ 0.008・高さ 0.012）とポケットの輪（半径 PKR・太さ 0.006・高さ 0.006）
    assert.ok(Math.hypot(0.305 - RIM, BR - 0.012) >= BR + 0.008, 'ふちの輪');
    assert.ok(Math.hypot(RIM - (PK + PKR), BR - 0.006) >= BR + 0.006, 'ポケットの輪');
    assert.ok(Math.hypot(PKR, BR - 0.006) >= BR + 0.006, 'ポケットに入ったボールと輪');
    // ポケットの輪の口（130°）は、ボールの通る高さでの幅より広い
    const gapW = 2 * PKR * Math.sin((130 / 2) * Math.PI / 180) - 2 * 0.006, ballW = 2 * Math.sqrt(BR * BR - (BR - 0.006) ** 2);
    assert.ok(gapW > ballW, 'ポケットの口からボールが入る');
    assert.ok(/LX \+ 0\.035/.test(g), '橋のレールはリフトの管の真上から少しはなす');
  });
};

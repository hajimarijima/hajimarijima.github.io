'use strict';
// スタミナ（js/stamina.js・config.stamina）と、あそぶ画面の回数（js/play/rules.js の PLAY_LIMITS）。tests/run_tests.js から読む
const fs = require('fs');
const os = require('os');
const path = require('path');
const assert = require('assert');
const { execFileSync } = require('child_process');

module.exports = function staminaTests({ t, ROOT }) {
  const ST = require(path.join(ROOT, 'js', 'stamina.js'));
  const HR = require(path.join(ROOT, 'js', 'hours.js'));
  const RU = require(path.join(ROOT, 'js', 'play', 'rules.js'));
  const STORE = require(path.join(ROOT, 'tools', 'store'));
  const cfg = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'config.json'), 'utf8'));
  const SC = ST.staminaCfg(cfg);

  t('スタミナ：表は重い仕事ほど多く減る（採掘・耕す＝大、鍛冶・建築＝中、釣り・水やり＝小）', () => {
    assert.strictEqual(SC.max, 100);
    for (const a of ['dig', 'mine', 'till']) assert.strictEqual(ST.sizeOf(a, SC), 'big', a);
    for (const a of ['smith', 'build']) assert.strictEqual(ST.sizeOf(a, SC), 'mid', a);
    for (const a of ['fish', 'water']) assert.strictEqual(ST.sizeOf(a, SC), 'small', a);
    assert.ok(ST.costOf('dig', SC) > ST.costOf('smith', SC) && ST.costOf('smith', SC) > ST.costOf('fish', SC));
    // hours.js の仕事はぜんぶ表で数えられる（減るか戻るか）
    for (const a of HR.WORK) assert.ok(ST.costOf(a, SC) > 0 || ST.gainOf(a, SC) > 0, a);
  });

  t('スタミナ：表にない仕事（畑・採掘の新しい仕事）は名前を足すだけ。なければ「中」', () => {
    assert.strictEqual(ST.costOf('newjob', SC), SC.size.mid);
    const S2 = ST.staminaCfg({ stamina: { cost: { plow: 15 }, jobSize: { weed: 'small' } } });
    assert.strictEqual(ST.costOf('plow', S2), 15); assert.strictEqual(ST.sizeOf('plow', S2), 'big');
    assert.strictEqual(ST.costOf('weed', S2), S2.size.small); assert.ok(ST.isLight('weed', S2));
    assert.strictEqual(ST.costOf('dig', S2), SC.cost.dig, 'ほかの数は残る');
  });

  t('スタミナ：ご飯・寝る・休む・家でくつろぐで戻る。0〜max におさまる', () => {
    assert.ok(ST.stepStamina(50, 'eat', SC) > 50);
    assert.ok(ST.stepStamina(50, 'home', SC) > 50);
    assert.ok(ST.stepStamina(50, 'rest', SC) > 50);
    assert.ok(ST.stepStamina(50, 'sleep', SC, 'bed') > ST.stepStamina(50, 'sleep', SC, 'ground'), 'ベッドはよく戻る');
    assert.ok(SC.gain.pray > 0, '教会のお祈りは表にある（教会ができたら使う）');
    assert.strictEqual(HR.parseCode('pr').action, 'pray'); assert.strictEqual(HR.parseCode('hm').action, 'home');
    assert.strictEqual(ST.stepStamina(98, 'sleep', SC, 'bed'), 100);
    assert.strictEqual(ST.stepStamina(2, 'dig', SC), 0);
  });

  t('スタミナ：24 時間ぶんを 24 文字で持ち、時刻ごとに読める。古い形（最大 20）は直す', () => {
    const arr = Array.from({ length: 24 }, (_, h) => 100 - h * 4);
    const s = ST.encodeDay(arr, SC);
    assert.strictEqual(s.length, 24);
    for (const h of [0, 7, 15, 23]) assert.ok(Math.abs(ST.decodeAt(s, h, SC) - arr[h]) <= 2, 'h' + h);
    assert.ok(ST.tiredAt({ stH: s }, 23, SC) && !ST.tiredAt({ stH: s }, 0, SC));
    const L = { stamina: 10 }; ST.migrate(L, SC); assert.strictEqual(L.stamina, 50);
    const L2 = { stamina: 10, stH: s }; ST.migrate(L2, SC); assert.strictEqual(L2.stamina, 10, '新しい形はそのまま');
  });

  t('スタミナ：sim.js で 1 日の流れが入り、疲れた人は軽い仕事にして早く家に帰る', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'town-stamina-'));
    try {
      fs.writeFileSync(path.join(dir, 'config.json'), JSON.stringify(cfg));
      const env = { ...process.env, TOWN_DATA: dir };
      execFileSync(process.execPath, [path.join(ROOT, 'tools/init.js'), '--demo'], { env });
      // 半分の人を、ゆうべ疲れたままにする（前の日の終わりのスタミナが少ない）
      execFileSync(process.execPath, [path.join(ROOT, 'tools/sim.js'), '--demo', '--days', '2'], { env });
      const life0 = STORE.readLife(dir);
      const keys = Object.keys(life0).filter((k, i) => i % 2 === 0);
      for (const k of keys) { const L = life0[k]; L.stamina = 5; delete L.zz; L.sleepy = 0; L.awakeH = 0; } // 0 時に起きていて、へとへと
      STORE.writeLife(dir, life0);
      execFileSync(process.execPath, [path.join(ROOT, 'tools/sim.js'), '--demo', '--days', '1'], { env });
      const life = STORE.readLife(dir);
      for (const L of Object.values(life)) {
        assert.strictEqual(typeof L.stH, 'string'); assert.strictEqual(L.stH.length, 24);
        assert.ok(L.stamina >= 0 && L.stamina <= SC.max);
      }
      const tired = keys.map((k) => life[k]).filter((L) => L.tiredDay != null);
      assert.ok(tired.length >= keys.length / 2, '疲れた日の人がいる ' + tired.length);
      // 疲れた日の人は、大の仕事（採掘・耕す・整地）をしない
      //   （その時間の初めのスタミナ＝前の時間の値で見る）
      for (const L of tired) {
        const codes = HR.decodeHours(L.hours);
        const bad = codes.filter((c, h) => h > 0 && ST.decodeAt(L.stH, h - 1, SC) < SC.tiredBelow - 2 && ['dig', 'till', 'level'].includes(HR.parseCode(c).action));
        assert.strictEqual(bad.length, 0, '疲れている時間に大の仕事をしない ' + L.hours + ' ' + L.stH);
      }
      assert.ok(Object.values(life).some((L) => /(^|,)hm/.test(L.hours || '')), 'だれかは早めに家に帰ってくつろぐ');
    } finally { fs.rmSync(dir, { recursive: true, force: true }); }
  });

  t('あそぶ：回数は遊びごと（釣り・おてつだい・宝探し・探索）。採掘は上限なし。0:00 に戻る', () => {
    const P = RU.playCfg({});
    const d = { fish: 2, chores: 5, treasure: true, explore: { n: 0 } };
    assert.strictEqual(RU.leftOf(d, P, 'fish'), P.fishPerDay - 2);
    assert.strictEqual(RU.leftOf(d, P, 'chore'), 0);
    assert.strictEqual(RU.leftOf(d, P, 'treasure'), 0);
    assert.strictEqual(RU.leftOf(RU.emptyDay(), P, 'treasure'), 1);
    assert.strictEqual(RU.leftOf(d, { explorePerDay: 1 }, 'explore'), 1);
    assert.strictEqual(RU.leftOf(d, P, 'mine'), Infinity, '採掘は鉱石の数で止まる');
    assert.strictEqual(RU.leftWord(3), 'きょう あと 3 回');
    // 日本時間 23:59:30 → 30 秒で戻る
    const ms = Date.UTC(2026, 11, 4, 14, 59, 30);
    assert.strictEqual(RU.msToReset(ms), 30000);
    assert.strictEqual(RU.msToReset(Date.UTC(2026, 11, 4, 15, 0, 0)), 86400e3);
  });
};

'use strict';
// 対戦（pvp.html・ためし・管理者だけ）：ダメージの計算・攻撃／ガード／スキルの読み合い・勝ち負け・NPC の強さの順・自分の装備が効く・入口（管理者だけ）
const fs = require('fs');
const path = require('path');
const assert = require('assert');

module.exports = function pvpTests({ t, at, ROOT }) {
  const imp = (f) => import(require('url').pathToFileURL(path.join(ROOT, f)).href);
  const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
  const fixed = (...xs) => { let i = 0; return () => xs[Math.min(i++, xs.length - 1)]; }; // 決まった順に出る乱数

  at('対戦：ダメージの計算（守りで減る・スキルは強い・会心・ゆらぎ・最低 1）', async () => {
    const R = await imp('js/pvp/rules.js');
    assert.ok(Math.abs(R.defCut(100) - 0.25) < 1e-9, '防御 100 で 25% へる（冒険と同じ）');
    assert.strictEqual(R.defCut(0), 0);
    const u = R.makeFighter({ job: 'sword', lv: 10 }), v = R.makeFighter({ job: 'knight', lv: 10 });
    // 乱数 0.99（会心なし）・0.5（ゆらぎ 1 倍）
    const d1 = R.damage(u, v, 1, fixed(0.99, 0.5));
    const want = Math.round(u.atk * R.POW * (1 - R.defCut(v.pdef)));
    assert.strictEqual(d1.dmg, want); assert.strictEqual(d1.crit, false);
    const d2 = R.damage(u, v, R.SKILL_POW, fixed(0.99, 0.5));
    assert.ok(d2.dmg > d1.dmg * 2, 'スキルは攻撃の 2 倍より強い');
    const d3 = R.damage(u, v, 1, fixed(0, 0.5));
    assert.ok(d3.crit && Math.abs(d3.dmg - Math.round(u.atk * R.POW * u.critMul * (1 - R.defCut(v.pdef)))) <= 1, '会心は critMul 倍');
    const lo = R.damage(u, v, 1, fixed(0.99, 0)).dmg, hi = R.damage(u, v, 1, fixed(0.99, 0.999)).dmg;
    assert.ok(lo < d1.dmg && d1.dmg < hi, 'ゆらぎ ±10%');
    assert.strictEqual(R.damage({ ...u, atk: 0 }, v, 1, fixed(0.99, 0.5)).dmg, 1, '最低 1');
    // 魔法使いは魔防で減る
    const m = R.makeFighter({ job: 'mage', lv: 10 });
    assert.strictEqual(m.phys, false);
    assert.strictEqual(R.damage(m, v, 1, fixed(0.99, 0.5)).dmg, Math.round(m.atk * R.POW * (1 - R.defCut(v.mdef))));
  });

  at('対戦：読み合い（攻撃はパリィされる・ガードはスキルにくずされる・ガードは続けられない・スキルは待つ・えらべない手は攻撃）', async () => {
    const R = await imp('js/pvp/rules.js');
    const mk = () => R.newBattle(R.makeFighter({ job: 'sword', lv: 10, name: 'A' }), R.makeFighter({ job: 'sword', lv: 10, name: 'B' }), 1);
    const rng = R.makeRng('t');
    // はじめはスキルを使えない
    let S = mk();
    assert.deepStrictEqual(R.legal(S.a), ['atk', 'guard']);
    // 攻撃 × ガード：ガードした方は無傷、攻撃した方がはね返しを受ける
    S = mk(); let ev = R.resolveTurn(S, { a: 'atk', b: 'guard' }, rng);
    assert.ok(ev.some((e) => e.t === 'parry' && e.by === 'b' && e.from === 'a'));
    assert.strictEqual(S.b.hp, S.b.maxHp, 'ガードした方は無傷');
    assert.ok(S.a.hp < S.a.maxHp, '攻撃した方がはね返される');
    const ct = ev.find((e) => e.t === 'hit'); assert.strictEqual(ct.act, 'counter'); assert.strictEqual(ct.to, 'a');
    // ガードは続けて使えない
    assert.ok(!R.legal(S.b).includes('guard'));
    assert.strictEqual(R.fix(S.b, 'guard'), 'atk', 'えらべない手は攻撃になる');
    ev = R.resolveTurn(S, { a: 'guard', b: 'guard' }, rng);
    assert.strictEqual(ev[0].b, 'atk', '続けてガードは攻撃に直る');
    // スキル × ガード：くずして当たる
    S = mk(); S.a.cd = 0; const hp0 = S.b.hp;
    ev = R.resolveTurn(S, { a: 'skill', b: 'guard' }, rng);
    const h = ev.find((e) => e.t === 'hit' && e.from === 'a');
    assert.ok(h && h.act === 'skill' && h.brk === true && h.dmg > 0 && S.b.hp === hp0 - h.dmg, 'ガードくずし');
    assert.strictEqual(S.a.cd, R.SKILL_CD, 'スキルを使うと待つ');
    for (let i = 0; i < R.SKILL_CD; i++) { assert.ok(!R.legal(S.a).includes('skill')); R.resolveTurn(S, { a: 'atk', b: 'atk' }, rng); if (S.over) break; }
    if (!S.over) assert.ok(R.legal(S.a).includes('skill'), `${R.SKILL_CD} ターンでまた使える`);
    // ふたりとも攻撃：速い方から当てる
    S = R.newBattle(R.makeFighter({ job: 'bow', lv: 10 }), R.makeFighter({ job: 'knight', lv: 10 }), 2);
    ev = R.resolveTurn(S, { a: 'atk', b: 'atk' }, rng).filter((e) => e.t === 'hit');
    assert.deepStrictEqual(ev.map((e) => e.from), ['a', 'b'], '弓使い（速い）が先');
    // ふたりともガード：何も起きない（次のターンはガードできない）
    S = mk(); ev = R.resolveTurn(S, { a: 'guard', b: 'guard' }, rng);
    assert.ok(!ev.some((e) => e.t === 'hit') && S.a.hp === S.a.maxHp && S.b.hp === S.b.maxHp);
  });

  at('対戦：勝ち負け（倒れた方の負け・先に倒れたら動けない・引き分け・時間切れは残り HP の割合）', async () => {
    const R = await imp('js/pvp/rules.js');
    const rng = R.makeRng('w');
    let S = R.newBattle(R.makeFighter({ job: 'sword', lv: 30 }), R.makeFighter({ job: 'mage', lv: 1 }), 3);
    S.b.hp = 1; S.b.endure = false;
    let ev = R.resolveTurn(S, { a: 'atk', b: 'atk' }, rng);
    assert.ok(S.over && S.winner === 'a' && ev.some((e) => e.t === 'down' && e.who === 'b') && ev[ev.length - 1].t === 'end');
    assert.ok(!ev.some((e) => e.t === 'hit' && e.from === 'b'), '倒れた方は動けない');
    assert.deepStrictEqual(R.resolveTurn(S, { a: 'atk', b: 'atk' }, rng), [], '終わったら進まない');
    S = R.newBattle(R.makeFighter({ job: 'sword' }), R.makeFighter({ job: 'sword' }), 4);
    S.a.hp = 0; S.b.hp = 0; assert.strictEqual(R.winnerOf(S), 'draw');
    S = R.newBattle(R.makeFighter({ job: 'sword' }), R.makeFighter({ job: 'sword' }), 5);
    S.turn = R.TURN_MAX; S.a.hp = Math.round(S.a.maxHp * 0.4); S.b.hp = Math.round(S.b.maxHp * 0.6);
    assert.strictEqual(R.winnerOf(S), 'b', '時間切れは残り HP の割合');
    // 不屈（endure）：1 回だけ HP 1 で耐える
    S = R.newBattle(R.makeFighter({ job: 'sword', lv: 40 }), R.makeFighter({ job: 'knight', lv: 1 }), 6);
    S.b.endure = true; S.b.hp = 2;
    ev = R.resolveTurn(S, { a: 'atk', b: 'atk' }, R.makeRng('e'));
    assert.ok(ev.some((e) => e.t === 'endure') && S.b.hp >= 1, '不屈で耐える');
    // どの組み合わせでも TURN_MAX までに必ず終わる
    for (let i = 0; i < 30; i++) {
      const r = R.makeRng('end' + i), S2 = R.newBattle(R.makeFighter({ job: R.NPCS[i % 4].job, lv: 10 }), R.makeFighter({ job: 'knight', lv: 10 }), i);
      while (!S2.over) R.resolveTurn(S2, { a: 'guard', b: 'guard' }, r);
      assert.ok(S2.turn <= R.TURN_MAX && ['a', 'b', 'draw'].includes(S2.winner));
    }
  });

  at('対戦：NPC の強さ（よわい → つよい の順に勝ちにくい）・読みは使える手だけ', async () => {
    const R = await imp('js/pvp/rules.js');
    assert.ok(R.NPCS.length >= 3 && R.NPCS.every((n) => R.RANK[n.rank] && n.name && Number.isInteger(n.skin)));
    const rate = (n) => {
      let w = 0; const N = 300;
      for (let i = 0; i < N; i++) {
        const rng = R.makeRng('sim:' + n.id + ':' + i), me = R.makeFighter({ side: 'a', job: 'sword', lv: 12 });
        const S = R.newBattle(me, R.npcFighter(n, me.lv), i);
        while (!S.over) {
          const a = R.npcPick(S.a, S.b, 0.5, rng), b = R.npcPick(S.b, S.a, n.smart, rng);
          assert.ok(R.legal(S.a).includes(a) && R.legal(S.b).includes(b), 'えらぶのは使える手だけ');
          R.resolveTurn(S, { a, b }, rng);
        }
        if (S.winner === 'a') w++;
      }
      return w / N;
    };
    const rs = R.NPCS.map((n) => [n.rank, rate(n)]);
    const by = (k) => rs.filter(([r]) => r === k).map(([, x]) => x);
    const avg = (a) => a.reduce((s, x) => s + x, 0) / a.length;
    assert.ok(avg(by(1)) > avg(by(2)) && avg(by(2)) > avg(by(3)), '勝ちやすさ ' + JSON.stringify(rs));
    assert.ok(avg(by(1)) >= 0.6 && avg(by(3)) <= 0.45, 'よわいは勝てる・つよいは手ごわい ' + JSON.stringify(rs));
  });

  at('対戦：自分の装備・紋章が効く（冒険の kit と同じ形）', async () => {
    const R = await imp('js/pvp/rules.js');
    const base = R.makeFighter({ job: 'sword', lv: 20 });
    const armed = R.makeFighter({ job: 'sword', lv: 20, kit: { emb: 'aegis', forge: { boss_w: 3, b75_l: 2 }, play: { hp: 10 } } });
    assert.ok(armed.atk > base.atk, '冒険の武器で攻撃が上がる');
    assert.ok(armed.spd > base.spd, '足の装備で速さが上がる');
    assert.ok(armed.maxHp > base.maxHp, 'ストーンで HP が上がる');
    assert.ok(armed.sh > 0, '守護の紋章でシールド');
    // シールドは HP の前に減る
    const S = R.newBattle(R.makeFighter({ job: 'sword', lv: 20 }), armed, 1), sh0 = S.b.sh;
    const ev = R.resolveTurn(S, { a: 'atk', b: 'atk' }, R.makeRng('sh'));
    const h = ev.find((e) => e.t === 'hit' && e.to === 'b');
    assert.ok(h.sh > 0 && S.b.sh === sh0 - h.sh);
    assert.ok(R.power(armed) > R.power(base));
  });

  t('対戦：管理者だけ（遊ぶのタイル・ページの関所）・相手を動かす所は分けてある・受け口は使わない・魔法陣なし・決まりの言葉', () => {
    const m = read('js/play/main.js');
    assert.ok(/const pvpOn = !guest && bagStaff;/.test(m), 'タイルは管理者（bagStaff）だけ');
    assert.ok(/\.\.\.\(pvpOn \? \['pvp'\] : \[\]\)/.test(m) && /pvp: \['swords', '対戦'\]/.test(m) && /if \(k === 'pvp'\) \{ location\.assign\('pvp\.html'\); return; \}/.test(m));
    const h = read('pvp.html');
    assert.ok(/<script src="js\/loginwall\.js"><\/script>/.test(h) && /js\/pvp\/app\.js/.test(h) && /viewport-fit=cover/.test(h));
    const a = read('js/pvp/app.js'), r = read('js/pvp/rules.js'), g = read('js/pvp/game.js'), o = read('js/pvp/opponent.js');
    assert.ok(/W\.me\.staff/.test(a) && /canPlay\(\{ local, staff \}\)/.test(a) && /showLocked/.test(a), 'ほかの人は「準備中」');
    assert.ok(/export const canPlay = \(\{ local, staff \}\) => !!\(local \|\| staff\)/.test(r), 'config で皆に開くスイッチはまだない');
    assert.ok(/'admin'/.test(a), '管理者は admin と出す');
    assert.ok(/choose: \(view\)/.test(o) && /makeOpponent/.test(g) && /opp\.choose\(/.test(g), '相手は choose(view) だけで動かす（人どうしにする時はここを替える）');
    assert.ok(/plain: true/.test(g) && /duel: true/.test(g), '舞台は 1 対 1・魔法陣なし');
    const st = read('js/dungeon/stage3d.js');
    for (const fn of ['magicCircle', 'vCircle', 'skyCircle']) assert.ok(new RegExp('function ' + fn + '\\([^)]*\\) \\{\\r?\\n\\s*if \\(plain\\) return Promise\\.resolve\\(\\);').test(st), fn + '：plain の時は出さない');
    const code = [a, r, g, o].join('\n').replace(/\/\/.*$/gm, '');
    assert.ok(!/fetch\(|apiBase|\/play\/coin|worker/.test(code), '受け口・島コインは使わない');
    assert.ok(!/pvp/i.test(read('tools/webhook/worker.mjs')), '受け口は変えない');
    for (const f of ['pvp.html', 'js/pvp/app.js', 'js/pvp/game.js', 'js/pvp/rules.js', 'js/pvp/opponent.js']) assert.ok(!/マイクラ|マインクラフト/.test(read(f)), f + '：使わない言葉');
    for (const f of fs.readdirSync(path.join(ROOT, 'js', 'pvp'))) assert.ok(!/fullscreen|ads|banner|popup|track/i.test(f), 'ファイル名 ' + f);
    assert.ok(/height:100dvh/.test(g), 'スマホは高さいっぱい');
    for (const cls of ['pv-act', 'pv-go', 'pv-rt', 'pv-msg', 'pv-rules p', 'pv-nm', 'pv-back']) assert.ok(new RegExp('\\.' + cls.replace(' ', ' ') + '\\{[^}]*white-space:nowrap').test(g), cls + ' は 1 行');
  });
};

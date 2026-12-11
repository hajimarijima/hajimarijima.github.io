'use strict';
// ダンジョン（ためし・管理者だけ）：js/dungeon/rules.js（一本道・はじまり島の役職・オートバトル・会心・報酬・技の枠）と、入り口のタイルが管理者だけに出ること
const fs = require('fs');
const path = require('path');
const assert = require('assert');

module.exports = function dungeonTests({ at, ROOT }) {
  const imp = (f) => import(require('url').pathToFileURL(path.join(ROOT, f)).href);
  const rd = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');

  at('ダンジョン：一本道は 9 マス＋ボス・休憩と強敵と宝箱は決まった番・進むと今のマスが 1 つ進む', async () => {
    const G = await imp('js/dungeon/rules.js');
    assert.strictEqual(G.STEPS.length, G.FLOORS + 1, '9 マス＋ボス');
    assert.strictEqual(G.STEPS[G.FLOORS], 'boss');
    assert.strictEqual(G.STEPS[0], 'battle', '1 マス目は戦闘');
    const battles = (i) => G.STEPS.slice(0, i).filter((t) => t === 'battle' || t === 'elite').length;
    const r1 = G.STEPS.indexOf('rest');
    assert.ok(r1 > 0 && battles(r1) === 5, '休憩は 5 戦目のあと（決まった番） ' + r1);
    assert.strictEqual(G.STEPS[7], 'elite', '8 マス目は強敵');
    assert.strictEqual(G.STEPS[G.FLOORS - 1], 'treasure', 'ボスの前は宝箱');
    assert.ok(!('genMap' in G) && !('moveTo' in G) && !('nextNodes' in G), '分かれ道の地図はもうない');
    const run = G.newRun('t0', 'sword');
    assert.strictEqual(run.step, 0); assert.strictEqual(run.phase, 'prebattle', 'すぐ 1 戦目');
    const seen = [];
    for (let i = 0; i < G.FLOORS; i++) { G.advance(run); seen.push(run.phase); }
    assert.strictEqual(run.step, G.FLOORS); assert.strictEqual(G.stepOf(run).type, 'boss');
    assert.deepStrictEqual(seen, G.STEPS.slice(1).map((t) => (t === 'rest' ? 'rest' : t === 'treasure' ? 'reward' : 'prebattle')), 'マスの種類で画面が決まる');
    assert.deepStrictEqual(run.done, [0, 1, 2, 3, 4, 5, 6, 7, 8], '終わったマス');
    G.advance(run); assert.strictEqual(run.step, G.FLOORS, 'ボスより先はない');
    // 敵：最初は 1 体・5 マス目から 4 体・強敵は 4 体・ボスはぬし＋取り巻き 2 体（4 体まで）
    assert.strictEqual(G.encounter(0, 'battle', 's').length, 1);
    assert.strictEqual(G.encounter(4, 'battle', 's').length, 4, '4 対 4');
    for (let r = 0; r < 10; r++) assert.ok(G.encounter(r, G.STEPS[r] === 'rest' || G.STEPS[r] === 'treasure' ? 'battle' : G.STEPS[r], 's').length <= 4, '敵は 4 体まで');
    const bs = G.encounter(9, 'boss', 's');
    assert.ok(bs[0].key === 'boss' && bs.length === 3 && bs.slice(1).every((e) => !G.ENEMIES[e.key].boss && e.lv < bs[0].lv), 'ボスはぬし＋少し弱い取り巻き 2 体');
    assert.ok(G.encounter(7, 'elite', 's').some((e) => G.ENEMIES[e.key].elite) && G.encounter(7, 'elite', 's').length === 4);
  });

  at('ダンジョン：仲間ははじまり島の 6 役職（job_test.html と同じ名前・色・スキン・能力・特性・技）・どれからでも始められる', async () => {
    const G = await imp('js/dungeon/rules.js');
    const { PIX } = await imp('js/dungeon/pix.js');
    // はじまり島の役職（job_test.html の JOBS）と同じ
    const ISLAND = {
      sword: ['剣士', '#e05a48', 12, 'dps', { HP: 170, 物攻: 85, 魔攻: 15, 物防: 70, 魔防: 35, 素早さ: 55 }, '不屈', ['突進斬り', '回転斬り', '鉄壁のかまえ', '大地割り']],
      knight: ['騎士', '#3a7ad8', 21, 'tank', { HP: 220, 物攻: 55, 魔攻: 45, 物防: 100, 魔防: 65, 素早さ: 30 }, '鉄の守り', ['盾打ち', '挑発', 'かばう', '聖剣']],
      mage: ['魔法使い', '#8a6ae8', 33, 'dps', { HP: 90, 物攻: 20, 魔攻: 100, 物防: 30, 魔防: 80, 素早さ: 55 }, '魔力の泉', ['ファイアボール', '氷の槍', 'いかずち', 'メテオ']],
      bow: ['弓使い', '#4cb85c', 57, 'dps', { HP: 110, 物攻: 80, 魔攻: 25, 物防: 45, 魔防: 40, 素早さ: 95 }, '鷹の目', ['三連射', '貫く矢', '矢の雨', '跳び撃ち']],
      cleric: ['僧侶', '#e8b020', 88, 'heal', { HP: 120, 物攻: 30, 魔攻: 75, 物防: 50, 魔防: 90, 素早さ: 50 }, 'やすらぎ', ['ヒール', '聖なる十字', '祝福', '癒しの雨']],
      hex: ['呪術師', '#7a3aa8', 45, 'debuff', { HP: 105, 物攻: 20, 魔攻: 85, 物防: 40, 魔防: 85, 素早さ: 65 }, '呪いの心得', ['弱化の呪い', '鎧くだき', '鈍足の呪い', '金縛り']],
    };
    assert.deepStrictEqual(Object.keys(G.ALLIES).sort(), Object.keys(ISLAND).sort(), '島の 6 役職だけ（戦士・盗賊・吟遊詩人はいない）');
    for (const [k, [name, col, skin, role, st, pas, sk]] of Object.entries(ISLAND)) {
      const A = G.ALLIES[k];
      assert.strictEqual(A.name, name); assert.strictEqual(A.col, col, '色 ' + k); assert.strictEqual(A.look.skin, skin, 'スキン ' + k);
      assert.strictEqual(A.role, role, '役わり ' + k); assert.deepStrictEqual(A.st, st, '能力 ' + k); assert.strictEqual(A.pas[0], pas, '特性 ' + k);
      assert.deepStrictEqual(A.skills.map((s) => G.SKILLS[s].name), sk, '4 つの技 ' + k);
      assert.strictEqual(A.look.kind, 'villager'); assert.strictEqual(A.look.gear, k, '島の装備 ' + k);
      assert.ok(PIX[A.icon.slice(3)], '役職のアイコン ' + k);
      assert.strictEqual(G.SKILLS[A.atk].cd, 0, '通常攻撃 ' + k);
      for (const s of A.skills) assert.ok(G.SKILLS[s].d && G.SKILLS[s].d.length <= 12, '技の説明は短く 1 行 ' + s);
    }
    assert.deepStrictEqual(G.STARTERS.slice().sort(), Object.keys(ISLAND).sort(), '最初は 6 役職のどれからでも');
    assert.strictEqual(G.TEAM_MAX, 4, '仲間は 4 体まで');
    const { GEAR } = await imp('js/dungeon/gear.js').catch(() => ({ GEAR: null }));
    if (GEAR) for (const k of Object.keys(G.ALLIES)) assert.ok(GEAR[k], '装備の決まり ' + k);
    const gear = rd('js/dungeon/gear.js');
    assert.ok(/0xb8312f/.test(gear) && /0x2a5ab8/.test(gear) && /iron#c0c8d0/.test(gear) && /iron#9ab0d0/.test(gear), '剣士の赤い盾・騎士の青い大盾と鎧は島と同じ');
  });

  at('ダンジョン：オートバトルは速い順・同じ種なら同じ結果・ダメージと HP の記録が合う・物理と魔法・会心', async () => {
    const G = await imp('js/dungeon/rules.js');
    const mk = () => [[{ key: 'knight', lv: 3, up: {} }, { key: 'bow', lv: 3, up: {} }, { key: 'mage', lv: 3, up: {} }].map((m, i) => G.makeFighter({ ...m, eq: G.ALLIES[m.key].skills.slice(0, 2) }, 'a', i)), [{ key: 'zombie', lv: 2 }, { key: 'skeleton', lv: 2 }].map((e, i) => G.makeFighter(e, 'e', i))];
    const [a1, e1] = mk(), [a2, e2] = mk();
    const r1 = G.simulate(a1, e1, { seed: 7 }), r2 = G.simulate(a2, e2, { seed: 7 });
    assert.deepStrictEqual(r1.events, r2.events, '同じ種なら同じ戦い');
    assert.strictEqual(r1.events[r1.events.length - 1].t, 'end');
    assert.strictEqual(r1.events.find((e) => e.t === 'turn').u, 'a1', '速い順に動く（弓使いの素早さ 95）');
    const hp0 = Object.fromEntries(mk().flat().map((f) => [f.id, f.maxHp]));
    for (const f of r1.fighters) {
      const lost = r1.events.filter((e) => (e.t === 'hit' || e.t === 'tick') && e.v === f.id).reduce((s, e) => s + e.dmg, 0);
      const got = r1.events.filter((e) => e.t === 'heal' && e.v === f.id).reduce((s, e) => s + e.amt, 0);
      assert.strictEqual(Math.max(0, hp0[f.id] - lost + got), f.hp, 'HP の記録が合う ' + f.id);
    }
    assert.ok(r1.events.some((e) => e.t === 'hit' && e.k === '魔' && e.u === 'a2') && r1.events.some((e) => e.t === 'hit' && e.k === '物' && e.u === 'a1'), '魔法と物理の当たり');
    { const F = mk(); const n = F[0].length + F[1].length; assert.ok(G.simulate(...F, { seed: 3 }).events.filter((e) => e.t === 'turn').length <= G.MAX_ROUNDS * n, '行動の回数の上限'); }
    // 会心：弓使い（鷹の目）は出やすく、会心は大きい
    let hb = 0, cb = 0, ho = 0, co = 0;
    for (let s = 0; s < 60; s++) {
      for (const key of ['bow', 'sword']) {
        const a = G.makeFighter({ key, lv: 6, up: {}, eq: [] }, 'a', 0); a.hp = a.maxHp = 99999;
        const e = G.makeFighter({ key: 'mud', lv: 9 }, 'e', 0); e.hp = e.maxHp = 99999; e.atk = e.patk = e.matk = 0;
        for (const x of G.simulate([a], [e], { seed: 'c' + s }).events) if (x.t === 'hit' && x.u === 'a0') { if (key === 'bow') { hb++; cb += x.crit; } else { ho++; co += x.crit; } }
      }
    }
    assert.ok(cb / hb > 0.2 && co / ho < 0.15 && co > 0, '鷹の目で会心が出やすい ' + (cb / hb).toFixed(2) + ' / ' + (co / ho).toFixed(2));
    const rate = (crit) => { const a = G.makeFighter({ key: 'sword', lv: 5, up: {}, eq: [] }, 'a', 0); const e = G.makeFighter({ key: 'mud', lv: 9 }, 'e', 0); e.hp = e.maxHp = 99999; e.atk = e.patk = 0; return G.simulate([a], [e], { seed: 1 }).events.filter((x) => x.t === 'hit' && x.u === 'a0' && !!x.crit === crit); };
    const avg = (l) => l.reduce((s, x) => s + x.dmg, 0) / Math.max(1, l.length);
    assert.ok(avg(rate(true)) > avg(rate(false)) * 1.4, '会心は大きい');
  });

  at('ダンジョン：弱体は本当に効く（攻撃ダウン・防御ダウン・鈍足・気絶）・いかずちは 3 回・かばう・特性', async () => {
    const G = await imp('js/dungeon/rules.js');
    const one = (ak, ek, st = {}) => { const a = G.makeFighter({ key: ak, lv: 5, up: {}, eq: [] }, 'a', 0), e = G.makeFighter({ key: ek, lv: 5 }, 'e', 0); Object.assign(e.st, st); return [a, e]; };
    const dmg1 = (st) => { const [a, e] = one('sword', 'zombie', st); a.spd = 99; e.atk = e.patk = 0; const r = G.simulate([a], [e], { seed: 5 }); return r.events.find((x) => x.t === 'hit' && x.u === 'a0').dmg; };
    assert.ok(dmg1({ defdown: { t: 3 } }) > dmg1({}), '防御ダウンで受けるダメージがふえる');
    const dmgE = (st) => { const [a, e] = one('knight', 'zombie', st); e.spd = 99; const r = G.simulate([a], [e], { seed: 5 }); return r.events.find((x) => x.t === 'hit' && x.u === 'e0').dmg; };
    assert.ok(dmgE({ atkdown: { t: 2 } }) < dmgE({}), '攻撃ダウンで与えるダメージがへる');
    { const [a, e] = one('knight', 'zombie', { stun: { t: 1 } }); const r = G.simulate([a], [e], { seed: 2 }); assert.ok(r.events.some((x) => x.t === 'stunned' && x.u === 'e0'), '気絶で休む'); }
    { const [a, e] = one('knight', 'spider'); e.spd = 15; a.spd = 10; e.st.slow = { t: 3 }; const r = G.simulate([a], [e], { seed: 2 }); assert.strictEqual(r.events.find((x) => x.t === 'turn').u, 'a0', '鈍足で遅くなる'); }
    // 呪術師の 4 つの技は敵に状態を付け、ターンが残る
    const hx = G.makeFighter({ key: 'hex', lv: 5, up: {}, eq: ['cweak', 'cbreak'] }, 'a', 0); hx.hp = hx.maxHp = 9999;
    hx.skills.push(...['cslow', 'bind'].map((k) => ({ k, lv: 1, cd: G.SKILLS[k].cd, left: 0 })));
    const rj = G.simulate([hx], [G.makeFighter({ key: 'mud', lv: 9 }, 'e', 0)], { seed: 4 });
    for (const k of ['atkdown', 'defdown', 'slow', 'stun']) assert.ok(rj.events.some((x) => x.t === 'status' && x.k === k && x.v === 'e0'), '呪術師が ' + k + ' を付ける');
    assert.ok(rj.events.some((x) => x.t === 'st' && x.u === 'e0' && Object.keys(x.st).some((k) => !G.STATUS[k].good)), '敵の状態の残りターンが見える');
    // いかずちは 3 回当たる
    const mg = G.makeFighter({ key: 'mage', lv: 5, up: {}, eq: ['thunder'] }, 'a', 0); mg.hp = mg.maxHp = 9999; mg.skills.forEach((s) => { s.left = 0; });
    const rm = G.simulate([mg], [G.makeFighter({ key: 'mud', lv: 9 }, 'e', 0)], { seed: 4 });
    const i0 = rm.events.findIndex((x) => x.t === 'skill' && x.k === 'thunder');
    assert.strictEqual(rm.events.slice(i0 + 1).findIndex((x) => x.t !== 'hit'), 3, 'いかずちは 3 回当たる');
    // かばう：弱った仲間への攻撃を騎士が受ける
    const k = G.makeFighter({ key: 'knight', lv: 5, up: {}, eq: ['cover'] }, 'a', 0), y = G.makeFighter({ key: 'bow', lv: 5, up: {}, eq: [] }, 'a', 1);
    y.hp = 30; k.spd = 99; y.spd = 1; k.skills.forEach((s) => { s.left = s.k === 'cover' ? 0 : 9; });
    const z = G.makeFighter({ key: 'zombie', lv: 5 }, 'e', 0); z.spd = 50;
    const rc = G.simulate([k, y], [z], { seed: 11 });
    assert.ok(rc.events.some((x) => x.t === 'status' && x.k === 'cover' && x.v === 'a1'), '弓使いをかばう');
    const cv = rc.events.findIndex((x) => x.t === 'cover');
    if (cv >= 0) assert.strictEqual(rc.events.slice(cv).find((x) => x.t === 'hit').v, 'a0', 'かばった騎士が受ける');
    // 僧侶のやすらぎ：となりの仲間が少しずつ回復
    const c = G.makeFighter({ key: 'cleric', lv: 5, up: {}, eq: [] }, 'a', 0), b = G.makeFighter({ key: 'knight', lv: 5, up: {}, eq: [] }, 'a', 1); b.hp = 20;
    const rh = G.simulate([c, b], [G.makeFighter({ key: 'zombie', lv: 1 }, 'e', 0)], { seed: 3 });
    assert.ok(rh.events.some((x) => x.t === 'heal' && x.u === 'a0' && x.v === 'a1'), 'やすらぎで回復');
  });

  at('ダンジョン：報酬は「仲間をえらぶ」か「仲間を強化（Lv・技の★・新しい技）」だけ・技は 2 つの枠に入れかえ・仲間は 4 体まで', async () => {
    const G = await imp('js/dungeon/rules.js');
    const run = G.newRun('t1', 'knight');
    assert.strictEqual(run.team.length, 1); assert.deepStrictEqual(run.pick, [run.team[0].uid]);
    const m0 = run.team[0];
    assert.deepStrictEqual(m0.known, ['bash', 'taunt'], 'はじめは 2 つの技を覚えている'); assert.deepStrictEqual(G.eqOf(m0), ['bash', 'taunt'], '2 つの枠に入っている');
    assert.ok(!('RELICS' in G), '遺物はない');
    const n = G.stepOf(run);
    const res = G.simulate(G.fieldTeam(run).map((m, i) => G.makeFighter(m, 'a', i)), G.encounter(n.row, n.type, run.seed).map((e, i) => G.makeFighter(e, 'e', i)), { seed: 1 });
    res.win = true; res.fighters.filter((f) => f.side === 'a').forEach((f) => { f.hp = 10; });
    G.applyBattle(run, res);
    assert.strictEqual(run.phase, 'reward'); assert.strictEqual(m0.lv, 2, '出た仲間は Lv +1');
    // 報酬は 1 種類だけ：仲間 3 体か、強化 3 つ（まぜない）。どちらもくじで出る
    const kinds = new Set();
    for (let i = 0; i < 40; i++) {
      const o = G.rollReward(run, 'x' + i);
      assert.strictEqual(o.length, 3);
      const allAlly = o.every((x) => x.type === 'ally'), allUp = o.every((x) => ['lv', 'up', 'learn'].includes(x.type));
      assert.ok(allAlly || allUp, '仲間えらびか強化えらびのどちらか 1 つ');
      assert.strictEqual(G.rewardKind(run, 'x' + i), allAlly ? 'ally' : 'up');
      if (allAlly) assert.strictEqual(new Set(o.map((x) => x.key)).size, 3, '同じ仲間は並ばない');
      if (allUp) assert.ok(o.some((x) => x.type === 'learn'), '強化には新しい技が出る');
      kinds.add(allAlly ? 'ally' : 'up');
    }
    assert.strictEqual(kinds.size, 2, '仲間えらびも強化えらびも出る');
    let seedA = 0; while (G.rewardKind(run, 'x' + seedA) !== 'ally') seedA++;
    const opts = G.rollReward(run, 'x' + seedA);
    G.takeReward(run, opts[0]);
    assert.strictEqual(run.team.length, 2); assert.strictEqual(run.pick.length, 2, '空きがあれば出る仲間に入る');
    // 新しい技：枠がいっぱいなら入れる枠を選ぶ（外した技は控えに残る）
    const learn = { type: 'learn', uid: m0.uid, sk: 'holyblade', n: 0 };
    assert.ok(G.needSlot(run, learn), '枠がいっぱい');
    G.takeReward(run, learn, 1);
    assert.deepStrictEqual(G.eqOf(m0), ['bash', 'holyblade'], '枠 2 に入る'); assert.ok(m0.known.includes('taunt'), '外した技は控えに');
    assert.ok(G.equip(run, m0.uid, 'taunt', 0) && G.eqOf(m0)[0] === 'taunt', '控えの技を枠に入れかえ');
    assert.ok(G.equip(run, m0.uid, 'holyblade', 0) && G.eqOf(m0).join() === 'holyblade,taunt', '枠どうしの入れかえ');
    assert.ok(!G.equip(run, m0.uid, 'cover', 0), '覚えていない技は入れられない');
    assert.deepStrictEqual(G.makeFighter(m0, 'a', 0).skills.map((s) => s.k), ['atk_knight', 'holyblade', 'taunt'], '戦闘は通常攻撃＋枠の技');
    // 技の★と Lv
    G.takeReward(run, { type: 'up', uid: m0.uid, sk: 'taunt', n: 1 }); assert.strictEqual(G.skillLv(m0, 'taunt'), 2, '技の★が上がる');
    assert.ok(G.skillNum('holyblade', 2, G.makeFighter(m0, 'a', 0)) > G.skillNum('holyblade', 1, G.makeFighter(m0, 'a', 0)), '強化で数字が上がる');
    const hp0 = G.maxHpOf(m0); G.takeReward(run, { type: 'lv', uid: m0.uid, n: 2 }); assert.ok(m0.lv === 4 && G.maxHpOf(m0) > hp0, 'Lv が上がる');
    G.advance(run); assert.strictEqual(run.step, 1);
    for (const k of Object.keys(G.ALLIES)) G.addAlly(run, k, 2);
    assert.strictEqual(run.team.length, G.TEAM_MAX, '4 体まで');
    for (let i = 0; i < 20; i++) assert.ok(G.rewardKind(run, 'y' + i) === 'up' && !G.rollReward(run, 'y' + i).some((o) => o.type === 'ally'), '4 体いればいつも強化えらび');
    assert.strictEqual(G.FIELD_MAX, 4, '戦闘に出るのも 4 体（4 対 4）');
    assert.strictEqual(run.pick.length, 4, '4 体そろえば 4 体とも出る');
    // 宝箱・強敵：強化だけで、上がる量が大きい
    for (const t of ['treasure', 'elite']) { run.step = G.STEPS.indexOf(t); const tr = G.rollReward(run, t); assert.ok(tr.length === 3 && tr.every((o) => o.type !== 'ally' && (o.type === 'learn' ? o.n === 1 : o.type === 'lv' ? o.n === 4 : o.n === 2)), t + 'は大きな強化'); }
    run.team[0].hp = 0; G.rest(run); assert.ok(run.team[0].hp > 0, '休むと倒れた仲間も起きる');
    run.step = G.FLOORS; const rb = { win: true, fighters: [] }; G.applyBattle(run, rb); assert.strictEqual(run.phase, 'clear', 'ボスに勝つと踏破');
  });

  at('ダンジョン：入り口のタイルは管理者だけ（役職の隣）・ページは管理者か手元でないと遊べない・データは端末だけ・アイコンの絵がある', async () => {
    const main = rd('js/play/main.js');
    assert.ok(/\.\.\.\(tennisOn \? \['tennis', 'jobs', (?:'[a-z]+', )*'dungeon'(?:, '[a-z]+')*\] : \[\]\)/.test(main), 'タイルは管理者だけ（tennisOn）・役職の近く（あいだにレイドなど管理者だけのタイルが入ってもよい）');
    assert.ok(main.includes("dungeon: ['door-open', 'ダンジョン']") && main.includes("if (k === 'dungeon') { location.assign('dungeon.html'); return; }"));
    assert.ok(!/TEST_TILES|dungeon/.test(rd('js/play/invonly.js')), '持ち物だけの入り口には出さない');
    const app = rd('js/dungeon/app.js');
    assert.ok(app.includes('localhost|127\\.0\\.0\\.1') && /W\.me && W\.me\.staff/.test(app) && /if \(!OK\)/.test(app), '管理者か手元でないと準備中');
    assert.ok(/<p class="dg-soon1">ダンジョンは準備中です <a href="play\.html">遊ぶへ<\/a><\/p>/.test(app) && /\.dg-soon1 \{[^}]*white-space: nowrap/.test(rd('css/dungeon.css')), '準備中は 1 行と「遊ぶへ」');
    assert.ok(!/get\('test'\)/.test(app), '?test=1 では開かない');
    assert.ok(!/viewMap|dg-map|dg-node/.test(app + rd('css/dungeon.css')), '地図の画面は片付けた');
    const code = ['rules', 'app', 'sprites', 'cavebg', 'stage3d', 'gear', 'pix'].map((f) => rd('js/dungeon/' + f + '.js')).join('\n').replace(/\/\/.*$/gm, '');
    assert.ok(!/fetch\(|apiBase|getToken|data\//.test(code), '受け口・data/ を使わない');
    assert.ok(/localStorage/.test(app));
    assert.ok(rd('dungeon.html').includes('src="js/dungeon/app.js"'));
    const G = await imp('js/dungeon/rules.js');
    const { PIX } = await imp('js/dungeon/pix.js');
    const names = new Set();
    for (const T of [G.SKILLS, G.STATUS, G.NODE, G.ALLIES]) for (const v of Object.values(T)) { names.add(v.icon); if (v.pasIcon) names.add(v.pasIcon); }
    const { LIC } = await imp('js/dungeon/lic.js');
    for (const k of Object.keys(G.ALLIES)) assert.ok(G.ALLIES[k].pasIcon && G.ALLIES[k].pasIcon.startsWith('lc:'), '特性は色つきのアイコン ' + k);
    for (const k of Object.keys(G.STATUS)) assert.ok(G.STATUS[k].icon.startsWith('lc:'), '状態は色つきのアイコン ' + k);
    for (const k of Object.keys(G.SKILLS)) assert.ok(/^lc:[a-z-]+#[0-9a-f]{6}$/.test(G.SKILLS[k].icon), '技は色つきのアイコン ' + k);
    const { ICONS } = await imp('js/icons.js');
    for (const n of names) {
      if (n.startsWith('cx:')) assert.ok(fs.existsSync(path.join(ROOT, 'assets', 'dungeon', n.slice(3) + '.png')), '線の絵がある ' + n);
      else if (n.startsWith('lc:')) { const [nm, c] = n.slice(3).split('#'); assert.ok(LIC[nm] && /^#[0-9a-f]{6}$/.test(c ? '#' + c : LIC[nm].c), '色つきの線のアイコンがある ' + n); }
      else if (n.startsWith('px:')) assert.ok(PIX[n.slice(3)] && PIX[n.slice(3)].length === 10 && PIX[n.slice(3)].every((r) => r.length === 10), 'ドット絵がある（10×10） ' + n);
      else assert.ok(ICONS[n], 'Lucide のアイコンがある ' + n);
    }
    for (const f of fs.readdirSync(path.join(ROOT, 'js', 'dungeon'))) assert.ok(!/fullscreen/i.test(f), 'ファイル名に fullscreen を入れない');
  });

  at('ダンジョン：手動（G.fight）はオートと同じ結果・選んだ技と相手を使う・技の能力のカード・縦の列・キャラのカード', async () => {
    const G = await imp('js/dungeon/rules.js');
    const mk = () => [[G.makeFighter({ key: 'sword', lv: 3, up: {}, eq: ['dash', 'spin'] }, 'a', 0), G.makeFighter({ key: 'mage', lv: 3, up: {}, eq: ['fire', 'ice'] }, 'a', 1)],
      [G.makeFighter({ key: 'zombie', lv: 3 }, 'e', 0), G.makeFighter({ key: 'skeleton', lv: 3 }, 'e', 1)]];
    const auto = G.simulate(...mk(), { seed: 11 });
    const g = G.fight(...mk(), { seed: 11 }); let r = g.next(); while (!r.done) r = g.next(null);
    assert.deepStrictEqual(JSON.stringify(r.value), JSON.stringify(auto), '毎回 null ならオートと同じ');
    // 仲間の番に、通常攻撃で 2 体目（e1）をねらう
    const g2 = G.fight(...mk(), { seed: 11 }); let q = g2.next(), used = null;
    while (!q.done) {
      if (q.value.need === 'pick' && !used) { assert.ok(q.value.skills.length >= 1 && q.value.skills.every((s) => 'ready' in s)); used = q.value.u; const atk = q.value.skills[0].k; q = g2.next({ k: atk, v: 'e1' }); const hit = q.value.events ? q.value.events.find((e) => e.t === 'hit' && e.u === used) : null; if (hit) assert.strictEqual(hit.v, 'e1', 'えらんだ相手に当たる'); continue; }
      q = g2.next(null);
    }
    assert.ok(used, '仲間の番で止まる');
    assert.strictEqual(G.pickTargets(G.SKILLS.spin), null, '全体技は相手をえらばない');
    assert.strictEqual(G.pickTargets(G.SKILLS.fire), 'foe');
    assert.strictEqual(G.pickTargets(G.SKILLS.heal), 'mate');
    const app = rd('js/dungeon/app.js'), css = rd('css/dungeon.css'), st = rd('js/dungeon/stage3d.js');
    assert.ok(app.includes('dg-sinfo') && /function skillCard/.test(app) && /'威力'/.test(app) && /'対象'/.test(app) && /'待ち'/.test(app), '技の能力のカード');
    assert.ok(/\.dg-stpop, \.dg-skpop \{[^}]*white-space: nowrap[^}]*user-select: none[^}]*touch-callout: none/.test(css), 'カードは 1 行ずつ・文字を選べない');
    assert.ok(/id="dgman"/.test(app) && app.includes("'手動' : 'オート'"), 'オート／手動の切りかえ');
    assert.ok(/u\.home = new V3\(side === 'a' \? -x : x, 0, z\)/.test(st) && /const rowZ = /.test(st) && /u\.row = r;/.test(st), '戦いは縦の列（行ごとに奥へ）');
    assert.ok(/function cardHtml/.test(app) && ['スピード', '会心率', '攻撃', '防御', '状態'].every((w) => app.includes(`L('${w}'`)), 'キャラのカード');
    assert.ok(app.includes('dg-gb') && /\.dg-gb i \{/.test(css), 'ゲージのバー');
    assert.ok(/\.dg-foes \{[^}]*repeat\(4, minmax\(0, 1fr\)\)/.test(css), '戦う前の敵のカードは 4 体まで横 1 行');
    assert.ok(/body\.dgpage \{[^}]*background: var\(--bg\)/.test(css) && /\.dg-panel \{[^}]*var\(--card\)/.test(css), '白い地');
  });
  at('ダンジョン：ゲージ式（スピードが速いほど多く動く・同じなら仲間が先・ゲージをのせる）', async () => {
    const G = await imp('js/dungeon/rules.js');
    // 弓使い（速い）と騎士（遅い）を、かたい敵の前に：行動の回数は、だいたいスピードの比になる
    const a = [G.makeFighter({ key: 'bow', lv: 5, up: {}, eq: [] }, 'a', 0), G.makeFighter({ key: 'knight', lv: 5, up: {}, eq: [] }, 'a', 1)];
    const e = [G.makeFighter({ key: 'mud', lv: 8 }, 'e', 0)];
    const r = G.simulate(a, e, { seed: 5 });
    const turns = r.events.filter((x) => x.t === 'turn');
    const n = (id) => turns.filter((x) => x.u === id).length;
    assert.ok(G.SPEED.bow > G.SPEED.knight * 1.5, '速い役職と遅い役職の差');
    assert.ok(n('a0') > n('a1'), '速い方が多く動く');
    assert.strictEqual(turns[0].u, 'a0', 'いちばん速い人が最初');
    assert.ok(turns.every((x) => x.g && x.g[x.u] === G.GAUGE), 'turn にみんなのゲージ（動く人はいっぱい）');
    assert.ok(!r.events.some((x) => x.t === 'round'), '番の順（ラウンド）はもうない');
    // 同じスピードなら仲間が先
    const s2 = G.simulate([G.makeFighter({ key: 'knight', lv: 1, up: {}, eq: [] }, 'a', 0)], [G.makeFighter({ key: 'mud', lv: 1 }, 'e', 0)], { seed: 1 });
    assert.strictEqual(G.ENEMIES.mud.spd, G.SPEED.knight); assert.strictEqual(s2.events.find((x) => x.t === 'turn').u, 'a0', '同じなら仲間が先');
    const app = rd('js/dungeon/app.js');
    assert.ok(app.includes('自分の番 ${S.cd + 1} 回に 1 回'), '技の待ちは自分の番の回数');
  });

  at('ダンジョン：役職の元データは js/jobs/data.js の 1 か所（MP はない）・job_test.html と raid_jobs.js もここを読む', async () => {
    const D = await imp('js/jobs/data.js');
    const G = await imp('js/dungeon/rules.js');
    assert.deepStrictEqual(D.JOB_KEYS.slice().sort(), Object.keys(G.ALLIES).sort());
    for (const k of D.JOB_KEYS) {
      assert.ok(!('MP' in D.JOB[k].st), 'MP はない ' + k);
      assert.deepStrictEqual(G.ALLIES[k].st, D.JOB[k].st, '能力は同じ元 ' + k);
      assert.strictEqual(G.ALLIES[k].name, D.JOB[k].name); assert.strictEqual(G.ALLIES[k].col, D.JOB[k].col);
    }
    const jt = rd('job_test.html'), rj = rd('raid_jobs.js'), rt = rd('raid_test.html');
    assert.ok(jt.includes("import('./js/jobs/data.js')") && rj.includes("from './js/jobs/data.js'"), 'job_test・raid_jobs は data.js を読む');
    for (const [n, s] of [['job_test.html', jt], ['raid_jobs.js', rj], ['raid_test.html', rt]]) {
      assert.ok(!/MPが足りない|MP が足りない|MP回復|\bMP: \d/.test(s), 'MP の言葉・数字が残っていない ' + n);
    }
    assert.ok(!/H\.mp < s\.c|H\.mp -= s\.c|B2\.mp -= s\.c/.test(jt + rt), '技に MP を使わない');
  });

  at('ダンジョン：シールドは HP の前に減る・恵み（攻撃・速さ・積み上げ・不屈の心）が戦いに効く', async () => {
    const G = await imp('js/dungeon/rules.js');
    const mk = () => [[G.makeFighter({ key: 'knight', lv: 1, up: {}, eq: [] }, 'a', 0)], [G.makeFighter({ key: 'zombie', lv: 30 }, 'e', 0)]];
    const [a, e] = mk(); a[0].sh = 99999;
    const r = G.simulate(a, e, { seed: 3 });
    const hits = r.events.filter((x) => x.t === 'hit' && x.v === 'a0');
    assert.ok(hits.length && hits.every((x) => x.abs === x.dmg && x.hp === a[0].maxHp), 'シールドが全部受ける間は HP が減らない');
    const [a2, e2] = mk(); a2[0].endure = true;
    const r2 = G.simulate(a2, e2, { seed: 3 });
    assert.ok(r2.events.some((x) => x.t === 'endure'), '不屈の心：1 回耐える');
    const [a3, e3] = mk(); a3[0].stack = true; G.simulate(a3, e3, { seed: 3 });
    assert.ok(a3[0].stk > 0 && a3[0].stk <= 30, '積み上げ：自分の番ごとに +1（30 まで）');
  });

  at('ダンジョン：通常は 1→100 階・25 階ごとに大ボス 1 体だけ・10 階ごとに恵み・負けたら 1 階から・与えたダメージとドロップ', async () => {
    const F = await imp('js/dungeon/floors.js');
    const G = await imp('js/dungeon/rules.js');
    assert.strictEqual(F.FLOOR_MAX, 100); assert.deepStrictEqual(F.bossFloors(), [25, 50, 75, 100]);
    for (const fl of [25, 50, 75, 100]) { const e = F.encounter(fl, 's'), on = e.filter((x) => !x.reserve); assert.ok(on.length === 1 && G.ENEMIES[on[0].key].boss && e.length - on.length <= 2, '最初は大ボス 1 体だけ（手下は控えから呼ぶ・2 体まで） ' + fl); }
    for (let fl = 1; fl <= 100; fl++) assert.ok(F.encounter(fl, 's').length <= 4, '敵は 4 体まで');
    { const run = F.newClimb('sm', { key: 'knight', lv: 50, who: '自分' }, []); run.floor = 25; const { a, e } = F.fighters(run); const r = G.simulate(a, e, { seed: 5 }); assert.ok(r.events.some((x) => x.t === 'summon'), '25 階の大ボスは手下を呼ぶ'); }
    assert.strictEqual(F.floorType(10), 'elite'); assert.strictEqual(F.floorType(11), 'battle');
    const me = { key: 'knight', lv: 50, who: '自分', eq: ['taunt', 'bash'] };
    const mates = [{ id: 'a', who: 'あ', key: 'cleric', lv: 50 }, { id: 'b', who: 'い', key: 'mage', lv: 50 }, { id: 'c', who: 'う', key: 'bow', lv: 50 }];
    const run = F.newClimb('t1', me, mates);
    assert.strictEqual(run.team.length, 4); assert.strictEqual(run.floor, 1); assert.deepStrictEqual(run.team[0].eq, ['taunt', 'bash'], '自分の技の枠');
    let blessAt = [];
    while (run.phase !== 'over' && run.phase !== 'clear' && run.floor <= 30) {
      const { a, e } = F.fighters(run);
      assert.ok(a.some((f) => f.name === 'あ'), 'プレイヤーの名前で出る');
      const res = G.simulate(a, e, { seed: F.seedOf(run) });
      const out = F.applyClimb(run, res);
      if (res.win) assert.strictEqual(Object.values(out.dealt).reduce((s, n) => s + n, 0) > 0, true, 'だれが何ダメージ');
      if (run.phase === 'bless') { blessAt.push(run.floor); const o = F.rollBless(run); assert.strictEqual(o.length, 3); F.nextFloor(run, o[0]); } else if (run.phase === 'next') F.nextFloor(run);
      if (run.floor > 30) break;
    }
    assert.deepStrictEqual(blessAt.slice(0, 2), [10, 20], '10 階ごとに恵み');
    assert.ok(run.drops.stone > 0, 'ドロップがたまる');
    // 負けたら終わり（次は新しい挑戦＝1 階から）
    const weak = F.newClimb('t2', { key: 'mage', lv: 1, who: '自分' }, mates.map((m) => ({ ...m, lv: 1 })));
    weak.floor = 60;
    const { a, e } = F.fighters(weak); const res = G.simulate(a, e, { seed: 1 }); F.applyClimb(weak, res);
    assert.strictEqual(weak.phase, 'over', '負けたら挑戦おわり');
    assert.strictEqual(F.newClimb('t3', me, mates).floor, 1, '次は 1 階から');
    const app = rd('js/dungeon/app.js'), cl = rd('js/dungeon/climb.js');
    assert.ok(app.includes('CL.viewModes()') && app.includes('FL.fighters(run)') && app.includes('CL.after(res)'), '入口はモードえらび・戦いは app.js の battle() を使い回す');
    assert.ok(cl.includes('data-m="climb"') && cl.includes('data-m="boss"') && cl.includes('data-m="strong"'), 'モードは 通常・ボス・強化 の 3 つ');
  });
};

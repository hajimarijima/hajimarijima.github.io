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
    assert.ok(G.elemMul('fire', 'wind') === 1.3 && G.elemMul('wind', 'water') === 1.3 && G.elemMul('water', 'fire') === 1.3 && G.elemMul('wind', 'fire') === 0.8 && G.elemMul('light', 'dark') === 1.3 && G.elemMul('dark', 'light') === 1.3 && G.elemMul('fire', 'light') === 1 && G.elemMul(null, 'fire') === 1, '属性の相性（火→風→水→火・光⇄闇・無属性は ×1）');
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
    assert.ok(main.includes("...(advOn ? ['dungeon'] : [])") && main.includes('advOn = staffTry || !!advCfg.on;'), 'タイルは config.adventure.on でみんなに。false の間は管理者だけ（staffTry）');
    { const cf = JSON.parse(rd('data/config.json')).adventure; assert.ok(cf && typeof cf.on === 'boolean' && typeof cf.raid === 'boolean' && cf.classLv >= 1, '冒険の旗。レイドは別の旗'); }
    assert.ok(main.includes("dungeon: ['door-open', '冒険']") && main.includes("if (k === 'dungeon') { if (!advLock) location.assign('dungeon.html'); return; }"));
    assert.ok(!/TEST_TILES|dungeon/.test(rd('js/play/invonly.js')), '持ち物だけの入り口には出さない');
    const app = rd('js/dungeon/app.js');
    assert.ok(app.includes('localhost|127\\.0\\.0\\.1') && /W\.me\.staff \|\| \(W\.villager && W\.config && W\.config\.adventure && W\.config\.adventure\.on\)/.test(app) && /if \(!OK\)/.test(app), '管理者か手元でないと準備中');
    assert.ok(/<p class="dg-soon1">冒険は準備中です <a href="play\.html">遊ぶへ<\/a><\/p>/.test(app) && /\.dg-soon1 \{[^}]*white-space: nowrap/.test(rd('css/dungeon.css')), '準備中は 1 行と「遊ぶへ」');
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

  at('ダンジョン：通常は 1→100 階・25 階ごとに大ボス 1 体だけ・恵みは出ない・負けたら 1 階から・与えたダメージとドロップ', async () => {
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
    assert.deepStrictEqual(blessAt, [], '通常（エンドレス）に階の恵みは出ない（12/13 本人）');
    { const tw = F.newClimb('twb', { key: 'sword', lv: 10, who: '自分' }, [], { mode: 'tower' }); const won = { win: true, fighters: [] }; tw.floor = 10; F.applyClimb(tw, won); assert.strictEqual(tw.phase, 'bless', '塔は 10 階ごとに恵み'); tw.phase = 'prebattle'; tw.floor = 11; F.applyClimb(tw, won); assert.strictEqual(tw.phase, 'tpick'); }
    { const cl = rd('js/dungeon/climb.js'); const c = F.newClimb('sw', me, mates); c.team[1].hp = 5; F.swapMates(c, [mates[0], { id: 'd', who: 'え', key: 'sword', lv: 50 }, mates[2]]);
      assert.deepStrictEqual(c.team.map((m) => m.who), ['自分', 'あ', 'え', 'う'], '続きに入る時に仲間を選び直せる'); assert.ok(c.team.every((m) => m.hp === G.maxHpOf(m)), '続きに入るたびに自分も仲間も HP 満タン'); assert.strictEqual(c.team[1].uid, 'u2', '同じ人は同じ番号');
      assert.strictEqual(F.mateLv({ il: 23 }), 23, '仲間の Lv は村人本人の Lv'); assert.strictEqual(F.mateLv({}), 1); assert.strictEqual(F.mateLv({ il: 999 }), F.LV_MAX); assert.ok(!cl.includes('（仲間も Lv') && cl.includes('lv: F.mateLv(v)'), '仲間えらびは自分の Lv を仲間に使わない'); assert.strictEqual(new Set(c.team.map((m) => m.uid)).size, 4); assert.deepStrictEqual(c.pick, c.team.map((m) => m.uid));
      assert.ok(cl.includes("if (m === 'climb') { const r = progressOf('climb'); if (r) return viewParty('climb', r.phase === 'next' ? r.floor + 1 : r.floor, null, r); }"), '通常の続きは仲間えらびから'); }
    assert.ok(run.drops.stone > 0, 'ドロップがたまる');
    // 負けたら終わり（次は新しい挑戦＝1 階から）
    const weak = F.newClimb('t2', { key: 'mage', lv: 1, who: '自分' }, mates.map((m) => ({ ...m, lv: 1 })));
    weak.floor = 60;
    const { a, e } = F.fighters(weak); const res = G.simulate(a, e, { seed: 1 }); F.applyClimb(weak, res);
    assert.strictEqual(weak.phase, 'over', '負けたら挑戦おわり');
    assert.strictEqual(F.newClimb('t3', me, mates).floor, 1, '次は 1 階から');
    const app = rd('js/dungeon/app.js'), cl = rd('js/dungeon/climb.js');
    assert.ok(app.includes('CL.viewModes()') && app.includes('FL.fighters(run)') && app.includes('CL.after(res)'), '入口はモードえらび・戦いは app.js の battle() を使い回す');
    assert.ok(["m: 'climb'", "m: 'tower'", "m: 'boss'", "m: 'raid'", "name: '百階の塔'", "name: 'レイド'"].every((x) => cl.includes(x)) && !cl.includes("m: 'dojo'") && !cl.includes("'修行'") && !cl.includes("'強化'") && !cl.includes('レイドと戦う'), 'モードは 通常・百階の塔・ボス・レイド の 4 つ（修行はなくした）');
    assert.ok(cl.includes('.dgc-home .dgc-modes{flex:1 1 auto;min-height:0;overflow:auto;grid-template-columns:1fr 1fr'), 'モードは 2 行 × 2 列');
    assert.ok(app.includes('CL.atHome()') && cl.includes('つづきから') && cl.includes("SLOTS = 'town.dg.slots'") && !cl.includes('をやめて、'), 'モードは別々に進む（途中は端末に置く・やめるか聞かない）');
  });

  at('ダンジョン：技は役職ごとに 24（特殊な力つき・Lv で覚える・おすすめ 1 押し）', async () => {
    const G = await imp('js/dungeon/rules.js'), T = await imp('js/dungeon/skills20.js'), F = await imp('js/dungeon/floors.js');
    for (const k of G.STARTERS) {
      const tr = T.TREE[k];
      assert.strictEqual(tr.length, 24, k + ' は 24');
      assert.deepStrictEqual(tr.slice(0, 4), G.ALLIES[k].skills, 'はじめの 4 つは今までの技');
      assert.strictEqual(new Set(tr).size, 24, '同じ技はない');
      for (const s of tr) { const S = G.SKILLS[s]; assert.ok(S, s); assert.ok(S.d && S.d.length <= 12, s + ' の説明は 1 行（12 字まで）'); assert.ok(/^lc:[a-z-]+#[0-9a-f]{6}$/.test(S.icon), s + ' の絵'); }
      assert.deepStrictEqual(T.learned(k, 1), tr.slice(0, 4), 'Lv1 は 4 つ');
      assert.strictEqual(T.learned(k, 50).length, 24, 'Lv50 で全部');
      const r = T.recSkills(k, 1); assert.strictEqual(r.length, 2); assert.ok(r.every((s) => T.learned(k, 1).includes(s)), 'おすすめは覚えた物から');
      assert.ok(T.recSkills(k, 50).every((s) => !G.ALLIES[k].skills.includes(s)) || k === 'knight', 'Lv が高いと新しい技がおすすめ');
    }
    const lic = rd('js/dungeon/lic.js');
    for (const s of Object.keys(T.NEW_SKILLS)) { const n = G.SKILLS[s].icon.slice(3).split('#')[0]; assert.ok(lic.includes(`  ${n}: {`) || lic.includes(`'${n}': {`), s + ' の絵 ' + n + ' が lic.js にある'); }
    // 特殊な力が戦いで働く
    const one = (key, eq, foe = 'boss', flv = 30) => { const a = [G.makeFighter({ key, lv: 50, eq, up: {}, known: T.TREE[key], hp: null }, 'a', 0)]; const e = [G.makeFighter({ key: foe, lv: flv }, 'e', 0)]; return G.simulate(a, e, { seed: 3 }); };
    let r = one('sword', ['sw_drain', 'sw_exec']); assert.ok(r.events.some((x) => x.t === 'heal' || x.t === 'hp'), '吸血で回復する');
    r = one('knight', ['kn_wall', 'kn_fort']); assert.ok(r.events.some((x) => x.t === 'shield'), 'シールドをはる');
    // たおれた仲間を起こす
    { const a = [G.makeFighter({ key: 'cleric', lv: 50, eq: ['cl_revive', 'heal'], up: {}, known: T.TREE.cleric, hp: null }, 'a', 0), G.makeFighter({ key: 'sword', lv: 50, up: {}, hp: 0 }, 'a', 1)];
      a[1].hp = 0; const e = [G.makeFighter({ key: 'boss', lv: 20 }, 'e', 0)];
      const r2 = G.simulate(a, e, { seed: 2 }); assert.ok(r2.events.some((x) => x.t === 'summon' && x.revive), 'リザレクトで起きる'); }
    // 仲間（ほかのプレイヤー）はおすすめの技
    const run = F.newClimb('r20', { key: 'mage', lv: 50, who: '自分' }, [{ id: 'a', who: 'あ', key: 'bow', lv: 50 }]);
    assert.deepStrictEqual(run.team[1].eq, T.recSkills('bow', 50));
  });

  at('ダンジョン：紋章（1 人 1 つ・いつ／効果・たどり着いた階で手に入る・おすすめ）とレイドの装備', async () => {
    const G = await imp('js/dungeon/rules.js'), K = await imp('js/dungeon/kit.js'), F = await imp('js/dungeon/floors.js');
    for (const M of Object.values(K.EMB)) assert.ok(M.d.length <= 16 && M.when && M.when.length <= 10 && /^[a-z-]+#[0-9a-f]{6}$/.test(M.icon), M.name + '（いつ・効果は 1 行）');
    assert.ok(Object.values(K.EMB).some((M) => M.at > 0) && Object.values(K.EMB).some((M) => M.at === 0), '最初から使える物と、上の階で出る物');
    const r0 = K.recEmb('tank', 0); assert.ok(typeof r0 === 'string' && K.EMB[r0].at === 0, 'おすすめは 1 つ・手に入れた物から');
    assert.strictEqual(K.embKey({ b: 'star', s: ['pow'] }), 'star', '前の形からも 1 つ');
    // 紋章と装備が戦いの形に付く
    const run = F.newClimb('k1', { key: 'sword', lv: 30, who: '自分' }, [{ id: 'a', who: 'あ', key: 'cleric', lv: 30 }], { kit: { emb: 'blaze', wear: 'angel', arm: ['head', 'chest', 'legs', 'feet'] } });
    const { a } = F.fighters(run); const me = a[0];
    assert.ok(Math.abs(me.atkMul - 1.12) < 1e-9 && me.regen === 0.03 && me.bossDef === 0.9, '紋章 1 つと天翼の 4 部位');
    { const r2 = F.newClimb('k2', { key: 'sword', lv: 30, who: '自分' }, [], { kit: { emb: 'blaze', wear: 'angel', arm: [] } }); const m2 = F.fighters(r2).a[0]; assert.ok(!m2.bossDef && !m2.regen, '持っていない装備は効かない'); }
    assert.ok(!a[1].atkMul || a[1].atkMul === 1, '仲間には付かない（軍旗だけ仲間にも）');
    // 役職 Lv
    assert.deepStrictEqual(K.addXp(1, 0, 3), { lv: 2, xp: 1 }); assert.strictEqual(K.addXp(50, 0, 99).lv, 50);
  });

  at('ダンジョン：大ボスは 4 体とも別の見た目・ボスのモードにレイドのボス（魔眼・天翼は鍵で入る）', async () => {
    const G = await imp('js/dungeon/rules.js'), F = await imp('js/dungeon/floors.js');
    const looks = F.bossFloors().map((fl) => { const e = F.encounter(fl, 's'); assert.strictEqual(e.length, 3); assert.ok(e[1].reserve && e[2].reserve, '大ボス 1 体から（手下は呼ぶ）'); return JSON.stringify(G.ENEMIES[e[0].key].look); });
    assert.strictEqual(new Set(looks).size, 4, '25・50・75・100 階で見た目が別');
    for (const k of Object.keys(F.RAIDS)) {
      const e = F.encounter(25, 's', k); assert.strictEqual(e[0].key, k); assert.ok(G.ENEMIES[k].boss && G.ENEMIES[k].look.kind === 'boss3', k);
      for (const s of G.ENEMIES[k].skills) assert.ok(G.SKILLS[s], k + ' の技 ' + s);
    }
    assert.ok(F.RAIDS.r_eye.key === 'eye' && F.RAIDS.r_angel.key === 'angel', '魔眼・天翼は鍵');
    const run = F.newClimb('rd', { key: 'knight', lv: 50, who: '自分' }, [], { mode: 'boss', floor: 25, raid: 'r_eye' });
    assert.strictEqual(F.fighters(run).e[0].key, 'r_eye');
    run.phase = 'prebattle'; const d = F.rollDrop(run); assert.ok(d.e_shard >= 4, '魔眼の素材が出る');
    { const mk = (fl) => { const r = F.newClimb('bc' + fl, { key: 'sword', lv: 30, who: 'a' }, [], { mode: 'boss', floor: fl }); r.wins = 1; return F.rollDrop(r); };
      const d25 = mk(25), d100 = mk(100);
      assert.ok(d25.b_fang >= 2 && d100.b_sand >= 5 && !d25.b_sand, '大ボスの宝箱にはその大ボスの素材');
      assert.ok(Object.keys({ ...d25, ...d100 }).every((k) => !F.DROP[k].set || F.DROP[k].keyOf), 'レイドの素材は大ボスから出ない');
      assert.ok(d100.stone > d25.stone && !d100.shard && !d25.shard, '深い階ほど多い・紋章のかけらは出ない'); assert.strictEqual(F.DROP.stone.name, 'ストーンのかけら'); }
    { const K2 = await import(require('url').pathToFileURL(path.join(ROOT, 'js/dungeon/kit.js')).href); const a = { atkMul: 1 }, b = { atkMul: 1 }; K2.applyKit(a, [a], { emb: 'aegis' }); K2.applyKit(b, [b], { emb: 'aegis', embStar: 3 }); assert.ok(Math.abs(b.atkMul - 1.1) < 1e-9 && a.atkMul === 1, '紋章の★3 は 攻撃 +10%'); }
    { const K3 = await import(require('url').pathToFileURL(path.join(ROOT, 'js/dungeon/kit.js')).href); const a = { atkMul: 1, maxHp: 100 }; K3.applyKit(a, [a], { emb: 'aegis', forge: { boss_w: 2, b75_c: 1 } }); assert.ok(Math.abs(a.atkMul - 1.12) < 1e-9 && a.sh === 30 + 9, '冒険の装備は戦いで効く'); assert.strictEqual(Object.keys(K3.FORGE).length, 16, '大ボス 4 体 × 武器・頭・胸・足'); { const rd = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8'), gh = rd('js/play/gearhub.js'), fx = rd('js/play/forgefx.js'), wk = rd('tools/webhook/worker.mjs'); assert.ok(!/forgeRate|failCost|pityGet|dgForge|Math\.random/.test(gh + rd('js/dungeon/kit.js') + rd('js/play/store.js').match(/dgForge|$/)[0]), '装備の強化に抽選なし'); assert.ok(!/確率|失敗|大成功|成功率|おしい/.test(gh + fx), '強化の画面に 確率・失敗 の字なし'); assert.ok(!wk.includes('DG_FORGE') && !wk.includes("'dgf:'") && wk.includes("body.do === 'forge'"), '受け口も必ずできる（数えない）'); assert.deepStrictEqual([1, 2, 3].map(K3.forgeRank), ['★', '★★', '★★★']); assert.deepStrictEqual(K3.FORGE.boss_w.cost, [{ b_fang: 3 }, { b_fang: 6, b_fang_r: 2, hiden: 1 }, { b_fang: 4, b_fang_r: 3, b_fang_s: 1 }], '材料の数は前のまま'); } assert.ok(Object.values(K3.FBOSS).every((B) => B.mats.map((m) => F.DROP[m].tier).join() === '1,2,3'), 'ボスの素材は ノーマル・レア・激レア'); assert.ok(Object.values(K3.FORGE).every((f) => Object.keys(f.cost[2]).some((m) => F.DROP[m].tier === 3)), '3 段目は激レアを使う'); { const o = { fang: 2, sand: 1 }; K3.migrateForge(o); assert.deepStrictEqual(o, { boss_w: 2, b100_h: 1 }, '前の装備は移る'); assert.deepStrictEqual(K3.wornForge({ boss_c: 1, b50_c: 2 }, {}), { b50_c: 2 }, '同じ部位は強い方を 1 つ着る'); assert.deepStrictEqual(K3.wornForge({ boss_c: 1, b50_c: 2 }, { c: 'boss_c' }), { boss_c: 1 }, '選んだ物を着る'); } assert.ok(Object.values(K3.FORGE).every((f) => Object.keys(f.cost[0]).every((m) => F.DROP[m])), '冒険の装備は今ある素材で作る'); assert.ok(!fs.readFileSync(path.join(ROOT, 'js/play/main.js'), 'utf8').includes("['tennis', 'raid', 'dungeon']"), 'レイドは冒険から（遊ぶの別入口なし）'); }
    { const bg = fs.readFileSync(path.join(ROOT, 'js/play/bag.js'), 'utf8'), mn = fs.readFileSync(path.join(ROOT, 'js/play/main.js'), 'utf8'); assert.ok(bg.includes('INV_MAX = 999') && bg.includes('if (sub === \'inv\')') && !bg.includes('showSlots') && bg.includes('これまでの記録') && mn.includes('staff: bagStaff'), '持ち物の一覧はみんな・記録は管理者だけ'); }
    { // 紋章：共通＋役職の専用で 40 くらい・どれも fight（simulate）で効く
      const K4 = await import(require('url').pathToFileURL(path.join(ROOT, 'js/dungeon/kit.js')).href), ks = Object.keys(K4.EMB);
      assert.ok(ks.length >= 38 && ks.length <= 46, '紋章は 40 くらい ' + ks.length);
      for (const j of ['sword', 'knight', 'mage', 'bow', 'cleric', 'hex']) { const n = ks.filter((k) => K4.EMB[k].job === j).length; assert.ok(n >= 3 && n <= 4, j + ' の専用 ' + n); }
      for (const k of ks) { const M = K4.EMB[k]; assert.ok(M.d.length <= 16 && M.when.length <= 10 && /^[a-z-]+#[0-9a-f]{6}$/.test(M.icon), M.name + ' 1 行'); }
      const T2 = await import(require('url').pathToFileURL(path.join(ROOT, 'js/dungeon/skills20.js')).href), eqOf = (job) => { const pz = T2.TREE[job].find((s) => G.SKILLS[s] && JSON.stringify(G.SKILLS[s]).includes('"poison"')); return (pz ? [pz] : []).concat(G.ALLIES[job].skills.slice(0, pz ? 3 : 4)); };
      const run1 = (job, e) => { const me = G.makeFighter({ key: job, lv: 12, eq: eqOf(job), up: {}, hp: null }, 'a', 0), al = G.makeFighter({ key: 'cleric', lv: 4, eq: [], up: {}, hp: null }, 'a', 1); if (e) K4.applyKit(me, [me, al], { emb: e }); const me2 = G.makeFighter({ key: job, lv: 12, eq: eqOf(job), up: {}, hp: null }, 'a', 0); if (e) K4.applyKit(me2, [me2], { emb: e }); const nk = Object.keys(G.ENEMIES).find((x) => !/boss|^b\d|^r_|kakashi/.test(x)); return JSON.stringify(G.simulate([me, al], [G.makeFighter({ key: 'boss', lv: 25 }, 'e', 0)], { seed: 5 }).events) + JSON.stringify(G.simulate([me2], [G.makeFighter({ key: nk, lv: 12 }, 'e', 0), G.makeFighter({ key: nk, lv: 12 }, 'e', 1)], { seed: 6 }).events); };
      const base = {}; for (const j of ['sword', 'knight', 'mage', 'bow', 'cleric', 'hex']) base[j] = run1(j, null);
      for (const k of ks) { const js = K4.EMB[k].job ? [K4.EMB[k].job] : ['sword', 'knight', 'mage', 'bow', 'cleric', 'hex']; assert.ok(js.some((j) => run1(j, k) !== base[j]), K4.EMB[k].name + ' は戦いで効く'); }
      assert.ok(K4.embHave('j_sw1', { job: 'sword', lv: 10 }) && !K4.embHave('j_sw1', { job: 'knight', lv: 30 }) && !K4.embHave('e_nushi', {}) && K4.embHave('e_nushi', { got: ['e_nushi'] }) && K4.embHave('r_fish', { rec: { fished: 100 } }), '手に入れ方');
      assert.ok(F.DROP.emb_e_nushi && K4.BOSS_EMB.boss === 'e_nushi' && K4.BOSS_EMB_P <= 0.15, 'ボスの紋章は宝箱からまれに'); }
    assert.ok(fs.readFileSync(path.join(ROOT, 'js/play/gearhub.js'), 'utf8').includes("dgShard({ do: 'give', n })") && fs.readFileSync(path.join(ROOT, 'js/dungeon/climb.js'), 'utf8').includes('GH.flushDgShards(store)') && fs.readFileSync(path.join(ROOT, 'js/dungeon/climb.js'), 'utf8').includes("'town.dg.embstar'") && fs.readFileSync(path.join(ROOT, 'js/dungeon/climb.js'), 'utf8').includes('modeCard') && !fs.readFileSync(path.join(ROOT, 'js/dungeon/climb.js'), 'utf8').includes('MAT_PTS') && !fs.readFileSync(path.join(ROOT, 'js/dungeon/climb.js'), 'utf8').includes('town.dg.mast'), '冒険で出たかけらは ストーンのかけら へ入れる・大ボスの素材は紋章の★と装備作りだけ（技の★はなくした）');
    const bm = rd('js/dungeon/bossmodels.js'), st = rd('js/dungeon/stage3d.js'), sp = rd('js/dungeon/sprites.js');
    assert.ok(bm.includes('function angelBoss()') && bm.includes('function makeEye()') && bm.includes('makeMob(THREE, kind)'), '天使・魔眼・battle_mobs の模型');
    assert.ok(st.includes("kind === 'boss3'") && sp.includes("look.kind === 'boss3'"), '戦いとカードの絵で出る');
  });

  at('ダンジョン：役職の入口はダンジョンへまとめた（遊ぶのタイル・知らせ・job_test.html）', async () => {
    const pm = rd('js/play/main.js'), jt = rd('job_test.html');
    assert.ok(!pm.includes("'jobs', 'raid'") && !pm.includes("jobs: ['swords'"), '遊ぶに「役職」のタイルはない');
    assert.ok(pm.includes("location.assign('dungeon.html?prep=job')") && !pm.includes("location.assign('job_test.html"), '知らせはダンジョンのじゅんびへ');
    assert.ok(/location\.replace\('dungeon\.html\?from=job'\)/.test(jt.slice(0, 1500)), 'job_test.html はダンジョンへ案内');
  });

  at('ダンジョン：受け口の記録（POST /play/dungeon）は 10 階ごとのまとめ 1 回・ありえない階やドロップは 400', async () => {
    const W = await imp('tools/webhook/worker.mjs');
    const ok = (me, b, t) => W.dungeonCheck(me, b, t);
    // 画面の本当のドロップ（floors.js）が、どの階・どのボスでも照合を通る（まじめに遊んだ人がチート疑いにならない）
    const F = await imp('js/dungeon/floors.js'), K = await imp('js/dungeon/kit.js'), noEmb = (d) => Object.fromEntries(Object.entries(d).filter(([k]) => !k.startsWith('emb_'))), mate = { key: 'sword', lv: 10, who: 'a' };
    for (let s = 0; s < 60; s++) {
      const run = F.newClimb('s' + s, mate, []), sum = {}; let last = 0;
      for (let fl = 1; fl <= 100; fl++) { run.floor = fl; run.wins = fl; for (const [k, n] of Object.entries(noEmb(F.rollDrop(run)))) sum[k] = (sum[k] || 0) + n;
        if (fl % 10 === 0) { const c = ok({ run: { id: 'abc123', fl: last, at: 1 } }, { run: 'abc123', mode: 'climb', floor: fl, drops: sum }, 1e9); assert.ok(!c.bad, fl + '階 ' + JSON.stringify(sum)); last = fl; for (const k of Object.keys(sum)) delete sum[k]; } }
      for (const [fl, raid] of [[25], [50], [75], [100], [25, 'r_eye'], [25, 'r_angel']]) { const b = F.newClimb('b' + s, mate, [], { mode: 'boss', floor: fl, raid }), c = ok({ run: null }, { run: 'abc123', mode: 'boss', floor: fl, won: true, end: true, drops: noEmb(F.rollDrop(b)), ...(raid ? { key: raid } : {}) }, 1e9); assert.ok(!c.bad, fl + ' ' + raid); }
    }
    for (const fk of Object.keys(K.FORGE)) assert.ok(K.FORGE[fk].icon && K.FORGE[fk].icon.length === 2, fk + ' の印（じゅんびの画面で使う）');
    { const t0 = parseInt('mjabc123', 36), me9 = { run: null }; assert.ok(!ok(me9, { run: 'mjabc123', mode: 'climb', floor: 20 }, t0 + 60e3).bad, '前のまとめが届かなかった人も、時間が足りていれば通す'); assert.strictEqual(ok(me9, { run: 'mjabc123', mode: 'climb', floor: 90 }, t0 + 60e3).bad, 'bad floor', '早すぎる'); }
    const me0 = { top: 0, run: null };
    let c = ok(me0, { run: 'abc123', mode: 'climb', floor: 10, drops: { stone: 4, shard: 6 } }, 1e6); assert.ok(!c.bad && c.step === 10, JSON.stringify(c));
    assert.strictEqual(ok(me0, { run: 'abc123', mode: 'climb', floor: 11 }, 1e6).bad, 'bad floor', '1 回で 10 階より多くは進めない');
    assert.strictEqual(ok(me0, { run: 'abc123', mode: 'climb', floor: 10, drops: { stone: 999 } }, 1e6).bad, 'bad item', 'ドロップが多すぎ');
    assert.strictEqual(ok(me0, { run: 'abc123', mode: 'climb', floor: 10, drops: { gold: 1 } }, 1e6).bad, 'bad item', 'ない物');
    const me1 = { top: 10, run: { id: 'abc123', fl: 10, at: 1e6 } };
    assert.strictEqual(ok(me1, { run: 'abc123', mode: 'climb', floor: 20 }, 1e6 + 3000).bad, 'bad floor', '早すぎる');
    assert.ok(!ok(me1, { run: 'abc123', mode: 'climb', floor: 20 }, 1e6 + 20000).bad);
    assert.ok(!ok(me1, { run: 'abc123', mode: 'climb', floor: 10, end: true }, 1e6 + 20000).bad, '同じ階で終わり（負け）は送れる');
    assert.strictEqual(ok(me1, { run: 'abc123', mode: 'climb', floor: 9 }, 1e6 + 20000).bad, 'bad floor', 'もどる');
    const cl = rd('js/dungeon/climb.js');
    assert.ok(cl.includes('% F.BLESS_EVERY === 0) report(run, false)') && cl.includes('report(run, true)'), '画面は 10 階ごとと終わりだけ送る');
    const src = rd('tools/webhook/worker.mjs'), fn = src.slice(src.indexOf('async function dungeonRec'), src.indexOf('// 島コインのみんなのランキング'));
    assert.strictEqual((fn.match(/kv\.put\(/g) || []).length, 1,  '1 回の頼みで書くのは 1 回');
  });
  at('ダンジョン：大ボスは見た目に合う技だけ（泥はぬしだけ）・天使と魔眼は専用の技と動き・手下は分身／光の使い', async () => {
    const G = await imp('js/dungeon/rules.js'), F = await imp('js/dungeon/floors.js'), st = rd('js/dungeon/stage3d.js');
    const MUD = ['doro', 'taiho'];
    for (const [k, E] of Object.entries(G.ENEMIES)) {
      if (!E.boss || k === 'boss') continue;
      for (const s of E.skills) { assert.ok(!MUD.includes(s), k + ' が泥の技 ' + s); assert.ok(new RegExp('\\b' + s + ': \'').test(st), k + ' の技 ' + s + ' の動きが stage3d.js にある'); }
    }
    assert.deepStrictEqual(G.ENEMIES.r_angel.skills, ['an_lance', 'an_wind', 'an_judge', 'an_shield']);
    assert.deepStrictEqual(G.ENEMIES.r_eye.skills, ['ey_glare', 'ey_blink', 'ey_stop', 'ey_prism']);
    for (const kd of ['lightlance', 'wingwind', 'judgement', 'holyshield', 'glare', 'blinkcurse', 'stopgaze', 'prism']) assert.ok(st.includes(`kind === '${kd}'`), kd);
    assert.strictEqual(F.encounter(25, 's', 'r_eye')[1].key, 'eyelet'); assert.strictEqual(F.encounter(25, 's', 'r_angel')[1].key, 'lightling');
    // 1 人ずつの表：攻撃・守り・回復・受けた
    const run = F.newClimb('st', { key: 'knight', lv: 30, who: '自分', eq: ['kn_wall', 'taunt'] }, [{ id: 'a', who: 'a', key: 'cleric', lv: 30 }, { id: 'b', who: 'b', key: 'mage', lv: 30 }, { id: 'c', who: 'c', key: 'sword', lv: 30 }]);
    run.floor = 5; const { a, e } = F.fighters(run); const out = F.applyClimb(run, G.simulate(a, e, { seed: 4 }));
    const S = Object.values(out.stat); assert.strictEqual(S.length, 4);
    assert.ok(S.every((s) => ['d', 'b', 'h', 't'].every((k) => Number.isFinite(s[k]))), '4 つの数');
    assert.ok(S.some((s) => s.t > 0) && S.some((s) => s.d > 0), '受けた・攻撃');
    const cl = rd('js/dungeon/climb.js'); assert.ok(cl.includes('dg-tbl dgc-tbl') && cl.includes('<small>受けた</small>') && cl.includes('dgc-mvp') && !cl.includes('dgc-stabs'), '前の戦いの表と同じ形（1 行に 4 つ・タブなし）と MVP');
  });
  at('冒険：百階の塔（1 人から・仲間えらび・3 択・パッシブと技の相性・100 階で踏破）と 通常は終わりなく続く', async () => {
    const G = await imp('js/dungeon/rules.js'), F = await imp('js/dungeon/floors.js'), T = await imp('js/dungeon/tower.js'), S20 = await imp('js/dungeon/skills20.js');
    const tagEq = (job, tag) => S20.TREE[job].filter((s) => T.skillTags(s).includes(tag)).slice(0, 2);
    const run = F.newClimb('tw', { key: 'sword', who: '自分' }, [], { mode: 'tower' });
    assert.strictEqual(run.team.length, 1, '1 人から'); assert.strictEqual(run.team[0].lv, T.TW_LV0);
    run.floor = T.TW_ALLY_AT[0]; const o = T.rollPick(run); assert.strictEqual(o.length, 3); assert.ok(o.every((x) => x.type === 'ally'), '仲間えらび');
    T.takePick(run, o[0]); assert.strictEqual(run.team.length, 2, '仲間が増える');
    run.floor = 4; const u = T.rollPick(run); assert.strictEqual(u.length, 3); assert.ok(u.some((x) => x.type === 'ps') && u.some((x) => x.type === 'learn'), '技とパッシブの 3 択');
    const ps = u.find((x) => x.type === 'ps'); T.takePick(run, ps); assert.ok(run.team.find((m) => m.uid === ps.uid).ps.includes(ps.p), 'パッシブを足す');
    assert.ok(Object.keys(T.PASSIVE).length >= 18);
    for (const P of Object.values(T.PASSIVE)) assert.ok([P.name, P.when, P.d].every((s) => s && s.length <= 16), P.name + ' は 1 行ずつ');
    // パッシブはどれも戦いで効く（相性の技を持った時も）
    const fight = (job, eq, ps) => { const r = F.newClimb('p', { key: job }, [], { mode: 'tower' }); const m = r.team[0]; m.lv = 20; if (eq) m.eq = eq; m.ps = ps; r.team.push(T.towerMember('cleric', 1, 'u2')); r.floor = 25; const { a, e } = F.fighters(r); return JSON.stringify(G.simulate(a, e, { seed: 3 }).events); };
    for (const [p, P] of Object.entries(T.PASSIVE)) {
      const eff = T.TW_JOBS.some((job) => [null, P.tag ? tagEq(job, P.tag) : null].some((eq) => (eq === null || eq.length) && fight(job, eq, []) !== fight(job, eq, [p])));
      assert.ok(eff, P.name + ' は戦いで効く');
    }
    // 相性：型が合う技を持つと 1.5 倍
    assert.strictEqual(T.comboOf({ eq: ['hx_poison'] }, 'p_venom'), T.COMBO); assert.strictEqual(T.comboOf({ eq: [] }, 'p_venom'), 1);
    const sw = (eq, ps) => { const r = F.newClimb('c', { key: 'hex' }, [], { mode: 'tower' }); r.team[0].eq = eq; r.team[0].ps = ps; const { a } = F.fighters(r); return a[0]; };
    assert.ok(sw(['hx_poison'], ['p_venom']).poisonMul > sw(['cweak'], ['p_venom']).poisonMul, '相性の技で強くなる');
    // 100 階で踏破・通常は 100 階のあとも続く
    const fake = () => ({ win: true, fighters: [], events: [] });
    run.floor = 100; F.applyClimb(run, fake()); assert.strictEqual(run.phase, 'clear', '塔は 100 階で踏破');
    const c = F.newClimb('cl', { key: 'sword', lv: 10, who: '自分' }, [], {}); c.floor = 100; F.applyClimb(c, fake()); assert.notStrictEqual(c.phase, 'clear', '通常は終わらない'); F.nextFloor(c); assert.strictEqual(c.floor, 101); assert.strictEqual(F.bossOf(125), F.bossOf(25));
    const cl = rd('js/dungeon/climb.js'); assert.ok(cl.includes('viewTowerPick') && cl.includes('dgc-t3') && !cl.includes('相性◎'), '3 択は 1 枚 1 行（名前・短い効果・だれ）。相性は出さない');
  });
  at('ダンジョン：技の★はなくした・呼び出しの技・紋章の条件・技の数字のグリッド・装備はダンジョンの中で開く', async () => {
    const G = await imp('js/dungeon/rules.js'), F = await imp('js/dungeon/floors.js'), K = await imp('js/dungeon/kit.js'), T = await imp('js/dungeon/skills20.js');
    // 技の★はなくした：前に★が上がっていても、戦いは★なしの強さ
    const run = F.newClimb('dj', { key: 'mage', lv: 50, who: '自分', eq: ['mg_fam', 'mg_nova'], up: { mg_nova: 2 } }, [{ id: 'a', who: 'あ', key: 'cleric', lv: 50 }, { id: 'b', who: 'い', key: 'sword', lv: 50 }, { id: 'c', who: 'う', key: 'bow', lv: 50 }], {});
    run.floor = 25; const { a, e } = F.fighters(run); const r = G.simulate(a, e, { seed: 5 });
    const run0 = F.newClimb('dj', { key: 'mage', lv: 50, who: '自分', eq: ['mg_fam', 'mg_nova'] }, [{ id: 'a', who: 'あ', key: 'cleric', lv: 50 }, { id: 'b', who: 'い', key: 'sword', lv: 50 }, { id: 'c', who: 'う', key: 'bow', lv: 50 }], {});
    run0.floor = 25; const f0 = F.fighters(run0); assert.strictEqual(JSON.stringify(G.simulate(f0.a, f0.e, { seed: 5 }).events), JSON.stringify(r.events), '★の分は入れない');
    assert.ok(r.events.some((x) => x.t === 'hit' && x.pet), '呼び出した仲間も攻撃する');
    // いいね応援：100 いいねごとに +5%・最大 +50%。数え方は設定 1 つ。読めない時は 0 で前と同じ戦い
    { const P = F.likePct, n = (x) => ({ post: x, latest: x * 2, sum10: x * 3 });
      assert.deepStrictEqual([0, 99, 100, 730, 1000, 99999].map((x) => P(n(x))), [0, 0, 5, 35, 50, 50]); assert.strictEqual(P(n(200), { src: 'sum10' }), 30); assert.strictEqual(P(n(200), { src: 'latest' }), 20); assert.strictEqual(P({ latest: 900, sum10: 900 }, { src: 'post', post: '' }), 0, '投稿を決めていない間は +0%');
      { const A = JSON.parse(rd('data/config.json')).adventure; assert.ok(A.like.src === 'post' && typeof A.like.post === 'string' && A.like.per === 100 && A.like.add === 5 && A.like.max === 50 && A.classLv === 5); }
      for (const x of [null, undefined, {}, { latest: null }, { latest: 'x' }, n(-5)]) assert.strictEqual(P(x, null), 0);
      const mk = (like, o = {}) => { const r3 = F.newClimb('lk', { key: 'sword', lv: 10, who: 'a' }, [{ id: 'b', key: 'mage', lv: 10 }], o); r3.like = like; return F.fighters(r3); }, M = (f) => f.atkMul || 1;
      const z = mk(undefined), f35 = mk(35); assert.deepStrictEqual(mk(0), z, '0% は前と同じ'); f35.a.forEach((f, i) => assert.ok(Math.abs(M(f) / M(z.a[i]) - 1.35) < 1e-9, '味方みんな')); f35.e.forEach((f, i) => assert.strictEqual(M(f), M(z.e[i]), '敵には付かない'));
      for (const o of [{ mode: 'tower' }, { mode: 'boss', floor: 25 }]) assert.ok(M(mk(50, o).a[0]) > M(mk(0, o).a[0]) * 1.49);
      const c = rd('js/dungeon/climb.js'), ap = rd('js/dungeon/app.js'); assert.ok(c.includes('いいね応援') && c.includes('${likeLine()}') && ap.includes('run.like = CL.likeNow()') && ap.includes('CL.likeLine()'), 'じゅんびと戦いに 1 行'); assert.ok(/A0\.need = cf\.classLv/.test(c) && c.includes('冒険は村人 Lv${A0.need} から遊べます'), 'クラス・冒険の Lv は設定の字'); }
    // 各役職に 呼び出し・回復・弱体 がそろう
    for (const k of G.STARTERS) { const S = T.TREE[k].map((s) => G.SKILLS[s]); assert.ok(S.some((x) => x.pet), k + ' 呼び出し'); assert.ok(S.some((x) => x.heal || x.drain), k + ' 回復'); assert.ok(S.some((x) => (x.st || []).some(([s]) => ['atkdown', 'defdown', 'slow', 'stun', 'poison'].includes(s))), k + ' 弱体'); }
    // 紋章の条件（背水・不動・弔い）
    const kn = G.makeFighter({ key: 'knight', lv: 30, eq: ['taunt'], up: {}, hp: null }, 'a', 0); K.EMB.bulwark.on(kn);
    const r2 = G.simulate([kn], [G.makeFighter({ key: 'boss', lv: 25 }, 'e', 0)], { seed: 2 }); assert.ok(r2.events.some((x) => x.t === 'shield' && x.u === 'a0' && x.v === 'a0'), '3 回受けるとシールド');
    // 画面：技は 3 列のグリッドに数字・紋章はいつ／効果・持っていない装備は着られない・装備は play の部品をこの中で開く
    const cl = rd('js/dungeon/climb.js');
    assert.ok(cl.includes('grid-template-columns:repeat(3,minmax(0,1fr))') && cl.includes("'威力' + n") && cl.includes("'回復' + n") && cl.includes("'待ち' + S.cd"), '技はグリッド・数字つき');
    assert.ok(cl.includes('<i>いつ</i>') && cl.includes('<i>効果</i>'), '紋章のカード');
    assert.ok(cl.includes("'持っていません'") && cl.includes('owned(w) ? w : null'), '持っていない装備');
    { const gh = rd('js/play/gearhub.js'), mn = rd('js/play/main.js'), wk = rd('js/workshop.js'), wo = rd('tools/webhook/worker.mjs');
      assert.ok(cl.includes("[['sk', '技'], ['emb', '紋章']]") && !cl.includes("['gear', '装備']") && !cl.includes("['stone', 'ストーン']") && cl.includes('href="play.html?tab=gear"') && cl.includes('href="play.html?tab=craft"'), '冒険の準備は 技・紋章 だけ。装備・ストーン・クラフトはホームへ案内');
      assert.ok(gh.includes("bag.act('socket'") && gh.includes('dgc-shb') && gh.includes('<b>ストーンのかけら</b>') && gh.includes("[['wear', 'shirt', '着る'], ['stone', 'gem', 'ストーン'], ['tool', 'pickaxe', '道具']]") && gh.includes('repeat(3,minmax(0,1fr))') && gh.includes('export function forgeSection'), 'ホームの装備＝着る・ストーン・道具（等分のタブ）・クラフトに冒険の装備');
      assert.ok(mn.includes('const gearNew = staffTry || !!(config.gearhub && config.gearhub.on)') && mn.includes('toolsOn && !gearNew') && mn.includes("'craft', 'gear' /*"), '管理者だけ（config.gearhub.on で皆へ）・道具のタイルは装備の中へ');
      assert.ok(wk.includes('if (op.spend != null)') && wo.includes('if (op.spend != null)') && wo.includes('spend: D.cost') && !/stone: 10/.test(rd('js/dungeon/kit.js')), 'ストーンのかけら 10 個でストーン（受け口が引く）・装備作りにはかけらを使わない');
      const K9 = await import(require('url').pathToFileURL(path.join(ROOT, 'js/dungeon/kit.js')).href), f0 = G.makeFighter({ key: 'sword', lv: 10, eq: [], up: {}, hp: null }, 'a', 0), f1 = G.makeFighter({ key: 'sword', lv: 10, eq: [], up: {}, hp: null }, 'a', 0);
      K9.applyKit(f1, [f1], { play: { atk: 10, hp: 20, crit: 5 } });
      assert.ok((f1.atkMul || 1) > (f0.atkMul || 1) && f1.maxHp > f0.maxHp && (f1.critAdd || 0) > 0 && cl.includes("play: ls().get('town.dg.playgear', null)"), 'ホームの防具にはめたストーンが冒険で効く'); }
    assert.ok(cl.includes("[['pick', 'ボスをえらぶ'], ['gift', 'ごほうび・セット']]") && cl.includes('このボスのセット') && cl.includes("KEY_BOSS = ['r_eye', 'r_angel']") && cl.includes("location.assign('raid_test.html?from=dungeon')") && cl.includes("'town.raid'") && cl.includes('<span>冒険</span>'), 'ボスのモード＝大ボス 4 体と鍵のボス（魔眼・天翼）・ごほうび・セット。レイドのモード＝時間制のレイド（raid_test.html）。見出しは「冒険」');
    assert.ok(cl.includes('BOSS_PER_DAY = 2') && cl.includes('Date.now() + 9 * 3600e3') && cl.includes("import('../play/chestfx.js')"), '大ボスは 1 日 2 体まで（日本時間）・倒すと 3D の宝箱');
    { const r1 = F.newClimb('bl', { key: 'sword', lv: 10, who: 'a' }, [{ id: 'b', key: 'cleric', lv: 10 }], { mode: 'boss', floor: 25 }), r5 = F.newClimb('bl', { key: 'sword', lv: 50, who: 'a' }, [{ id: 'b', key: 'cleric', lv: 50 }], { mode: 'boss', floor: 25 });
      assert.ok(F.foesOf(r5)[0].lv > F.foesOf(r1)[0].lv && F.foesOf(r1)[0].lv < 20, 'ボスの強さは 4 人の Lv に合わせる'); assert.strictEqual(F.bossLv(r1), F.bossLv(r1), '倒しても変わらない'); }
  });
  at('紋章のランダムの形（config.adventure.emblemRandom）：だれでも使える 15 個は、はじめに 3 つから 1 つ選び、のこり 14 個は強い敵・大ボスの宝箱から・ほかの紋章は今のまま', async () => {
    const K = await imp('js/dungeon/kit.js'), F = await imp('js/dungeon/floors.js'), cl = rd('js/dungeon/climb.js'), cf = JSON.parse(rd('data/config.json')).adventure;
    assert.deepStrictEqual(cf.emblemRandom, { staff: true, all: false }, 'まず管理者と手元だけ');
    assert.strictEqual(K.randEmbKeys.length, 15); assert.deepStrictEqual(K.STARTER, ['blaze', 'aegis', 'mender']);
    { const t = (k) => { const f = { maxHp: 1000 }; K.EMB[k].on(f); return f; }; const b = t('blaze'), a = t('aegis'), m = t('mender');
      assert.ok(Math.abs(b.atkMul - 1.12) < 1e-9 && a.sh === 300 && Math.abs(m.healMul - 1.3) < 1e-9 && !m.atkMul, 'はじめの 3 つの数字（12/13）');
      assert.deepStrictEqual([K.EMB.blaze.d, K.EMB.aegis.d, K.EMB.mender.d], ['攻撃 +12%', 'HP 30% のシールド', '回復の量 +30%'], '説明文も数字に合わせる'); }
    const R = { rand: true, top: 100 };
    assert.ok(K.STARTER.every((k) => !K.embHave(k, R)) && K.embHave('aegis', { ...R, got: ['aegis'] }) && !K.embHave('blaze', { ...R, got: ['aegis'] }) && K.embHave('blaze', { top: 0 }), 'はじめの 3 つは選んだ 1 つだけ（前の形は今のまま）');
    assert.ok(!K.embHave('first', R) && K.embHave('first', { ...R, got: ['first'] }) && K.embHave('first', { top: 5 }), 'ランダムの形では階では手に入らない（前の形は今のまま）');
    assert.ok(K.embHave('j_sw1', { rand: true, job: 'sword', lv: 10 }) && !K.embHave('e_nushi', R) && K.embHave('r_clear', { rand: true, rec: { clears: 1 } }), 'クラス・大ボス・記録は今のまま');
    assert.strictEqual(K.recEmb('dps', 100, (k) => K.embHave(k, { ...R, got: ['mender', 'vamp'] })), 'blaze', 'おすすめは持っている物から（なければ烈火）');
    const mk = (fl, seed, embR) => { const r = F.newClimb(seed, { key: 'sword', lv: 30, who: 'a' }, [], fl % 25 ? {} : { mode: 'boss', floor: fl }); r.floor = fl; r.wins = 3; if (embR) r.embR = embR; return F.rollDrop(r); };
    const got = (d) => Object.keys(d).filter((k) => k.startsWith('emb_') && K.randEmbKeys.includes(k.slice(4)));
    const rate = (fl, embR = K.randEmbKeys) => { let n = 0; const seen = new Set(); for (let s = 0; s < 3000; s++) { const g = got(mk(fl, 'e' + fl + 's' + s, embR)); n += g.length; g.forEach((k) => seen.add(k.slice(4))); } return [n / 3000, seen]; };
    const [e5, s5] = rate(5), [e95] = rate(95), [b25, s25] = rate(25), [b100, s100] = rate(100);
    assert.ok(e5 > 0.03 && e5 < 0.06 && e95 > 0.08 && e95 < 0.12, '強い敵：浅い階 4%・深い階ほど出やすい ' + e5 + ' ' + e95);
    assert.ok(b25 > 0.26 && b25 < 0.34 && b100 > 0.26 && b100 < 0.34, '大ボスの宝箱 30% ' + b25 + ' ' + b100);
    assert.ok([...s5].every((k) => K.EMB[k].at <= 25) && [...s25].every((k) => K.EMB[k].at <= 45) && s100.has('star'), '深い階ほど良い物');
    assert.strictEqual(rate(10, null)[0] + rate(25, null)[0], 0, 'ランダムの形でない人には出ない');
    assert.strictEqual(rate(25, ['first'])[1].size <= 1 && rate(25, [])[0], 0, '持っていない物だけ（全部持っていたら出ない）');
    { const r = F.newClimb('dup', { key: 'sword', lv: 30, who: 'a' }, [], { mode: 'boss', floor: 25 }); r.embR = ['first']; r.drops = { emb_first: 1 }; for (let w = 0; w < 200; w++) { r.wins = w; assert.ok(!got(F.rollDrop(r)).length, '同じ挑戦で 2 回は出ない'); } }
    assert.ok(F.DROP.emb_star && F.DROP.emb_star.emb === 'star' && F.DROP.emb_blaze && !F.DROP.emb_j_sw1, '宝箱のタイルに名前と絵（選ばなかったはじめの紋章も出る）');
    assert.ok(cl.includes('viewEmbPick') && cl.includes('if (needEmb()) return viewEmbPick();') && cl.includes('if (top > 0) for (const k of K.randEmbKeys)'), 'はじめの 3 枚のカード・前から遊んでいる人の紋章は残す');
    { const pm = rd('js/play/main.js'), wk = rd('tools/webhook/worker.mjs');
      assert.ok(cl.includes('const advLocked = () => !A0.staff && A0.lv < A0.need;') && cl.includes('if (advLocked()) return viewLocked();') && cl.includes('const needClass = () => !hasJob() && !advLocked();') && cl.indexOf('if (advLocked())') < cl.indexOf('if (needClass())') && cl.indexOf('if (needClass())') < cl.indexOf('if (needEmb())') && !cl.includes('いまは剣士'), '冒険は村人 Lv5 から：鍵 → クラス → はじめの紋章 の順。剣士で遊ぶ形はなし');
      assert.ok(pm.includes('村人 Lv${advNeed} から') && pm.includes("if (!advLock) location.assign('dungeon.html')") && wk.includes("return res({ error: 'lv', need }, 403)"), '遊ぶのタイルは鍵つき・受け口も Lv5 未満を受け付けない'); }
    assert.ok(cl.includes("'強い敵・大ボスの宝箱から出る'") && cl.includes('embMigrate') && cl.includes('else bag.stone = (bag.stone || 0) + 3;') && cl.includes('(LOCAL || (W.me && W.me.staff))'), '画面の文・前に持っていた物は残す・持っている物が出たらかけら 3 つ・管理者と手元だけ');
  });
  at('冒険のランキング（art:dg）：最高の階の高い順・同じ階は先に着いた人が上・上がった時だけ書く・上位に入らない人は書かない・管理者は st・rank.html の「冒険」', async () => {
    const W = await imp('tools/webhook/worker.mjs'), M = new Map(); let n = 0, reads = 0;
    const kv = { get: async (k) => { if (k.startsWith('dgr:')) reads++; return M.has(k) ? M.get(k) : null; }, put: async (k, v) => { M.set(k, v); n++; }, list: async ({ prefix }) => ({ keys: [...M.keys()].filter((k) => k.startsWith(prefix)).sort().map((name) => ({ name })), list_complete: true }) };
    const put = (v, top, at) => M.set('dgr:' + v, JSON.stringify({ top, topAt: at }));
    put('aaa', 30, '2026-12-13T01:00:00Z'); put('bbb', 30, '2026-12-13T00:00:00Z'); put('ccc', 10, '2026-12-12T00:00:00Z'); put('zero', 0, 'x'); put('sss', 50, '2026-12-13T02:00:00Z'); M.set('staff:sss', '{}');
    const tbl = () => JSON.parse(M.get('art:dg')).rows.map((r) => [r.v, r.s, r.st ? 1 : 0]);
    assert.ok(await W.dgTopSeen(null, kv, 'ccc', 10, '2026-12-12T00:00:00Z', Date.now()), '表がない時は 1 回作る');
    assert.deepStrictEqual(tbl(), [['sss', 50, 1], ['bbb', 30, 0], ['aaa', 30, 0], ['ccc', 10, 0]], '高い順・同じ階は先に着いた人・0 階は入れない・管理者は st');
    n = 0; reads = 0; assert.ok(await W.dgTopSeen(null, kv, 'ccc', 40, '2026-12-13T03:00:00Z', Date.now())); assert.deepStrictEqual(tbl()[1], ['ccc', 40, 0]); assert.strictEqual(n, 1, '上がった時は 1 回だけ書く'); assert.strictEqual(reads, 0, '表があれば dgr: は読まない');
    const full = { rows: Array.from({ length: W.DG_TOP_KEEP }, (_, i) => ({ v: 'p' + i, s: 100 - i, at: 'a' })), at: 'a', full: 1 }; M.set('art:dg', JSON.stringify(full)); n = 0;
    assert.ok(!(await W.dgTopSeen(null, kv, 'low', 5, 'b', Date.now())) && n === 0, '上位に入らない人は書かない');
    const src = rd('tools/webhook/worker.mjs'), rk = rd('rank.html'), fn = src.slice(src.indexOf('async function dungeonRec'), src.indexOf('// 島コインのみんなのランキング'));
    assert.ok(fn.includes('if (up) await dgTopSeen(') && fn.includes('...(up ? { topAt: iso } : {})') && src.includes("game !== 'dg'") && src.includes("if (game === 'dg' && !t.full) t = (await dgTopRebuild("), '記録で最高の階が上がった時だけ・GET /play/arcade/top?game=dg');
    assert.ok(rk.includes("['dg', '冒険', 'door-open',") && rk.includes("arcRank('dg', '階',"), 'rank.html に「冒険」（〇階）');
  });
};

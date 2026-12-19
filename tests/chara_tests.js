'use strict';
// キャラクターを作る（chara.html・js/charapage.js・js/charamake.js）：ID で初めてログインした後に 1 回だけ・今は管理者だけ・保存の形を受け口で確かめる・作り直し
const fs = require('fs');
const path = require('path');
const assert = require('assert');
const { pathToFileURL } = require('url');

module.exports = ({ t, at, ROOT }) => {
  const imp = (rel) => import(pathToFileURL(path.join(ROOT, rel)).href);
  const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
  const CH = JSON.parse(read('js/choices.json'));
  const cfg = JSON.parse(read('data/config.json'));
  const good = { mbti: 'INFP', hobbies: [CH.hobby[0], CH.hobby[1]], job: '漁業', msg: CH.message[0], bd: '03-14', bdPub: true };

  at('キャラクターを作る：初めての人だけ・管理者だけ（config.charaMake.on は false）・作り終えたら出さない', async () => {
    const M = await imp('js/charamake.js');
    assert.strictEqual(cfg.charaMake && cfg.charaMake.on, false, 'みんなにはまだ出さない');
    const live = (me) => ({ mode: 'live', villager: { key: 'a' }, me });
    assert.strictEqual(M.charaNeeded(live({ staff: { n: 1 }, settings: {} }), cfg), true, '管理者で、まだ作っていない → 出す');
    assert.strictEqual(M.charaNeeded(live({ staff: { n: 1 }, settings: { chara: { ...good, at: '2026-12-19T00:00:00Z' } } }), cfg), false, '作り終えた人には出さない');
    assert.strictEqual(M.charaNeeded(live({ settings: {} }), cfg), false, 'ほかの村人は今と同じ（出さない）');
    assert.strictEqual(M.charaNeeded(live({ settings: {} }), { charaMake: { on: true } }), true, 'スイッチを入れたら、みんなの初めての時に出る');
    assert.strictEqual(M.charaNeeded({ mode: 'demo', villager: { key: 'a' }, me: null }, cfg), false);
    assert.strictEqual(M.charaNeeded({ mode: 'none', villager: null }, cfg), false);
    // ログインの後・自分の村人を開いた時に「キャラクターを作る」へ。ほかの人は今までどおり自分の村人へ
    const lg = read('js/login.js'), me = read('js/me.js');
    assert.ok(/location\.replace\(charaNeeded\(W2, config\) \? 'chara' : 'me'\)/.test(lg), 'ログインの後');
    assert.ok(/if \(charaNeeded\(W, config\)\) \{ location\.replace\('chara'\); return; \}/.test(me), '自分の村人を開いた時');
    assert.ok(/const CA = charaAllowed\(W, config\);/.test(me) && /\(CA \? `[^`]*href="chara\?redo=1"[^`]*キャラクターを作り直す/.test(me), '作り直すボタンは使える人だけ');
    // 画面：4 つの段・進み具合・戻る/次へ・使えない人は自分の村人へ
    const pg = read('js/charapage.js'), html = read('chara.html');
    assert.deepStrictEqual(M.STEPS.map((s) => s[1]), ['見た目', '服', 'MBTI', '好み']);
    assert.ok(/if \(!demo && !charaAllowed\(W, config\)\) \{ location\.replace\('me'\); return; \}/.test(pg) && /if \(!W\.villager\) \{ location\.replace\('login'\); return; \}/.test(pg));
    assert.ok(/`\$\{st\.step \+ 1\}\/\$\{STEPS\.length\}`/.test(pg) && /id="cmback"/.test(pg) && /id="cmnext"/.test(pg));
    assert.ok(/wearFrame\.src = withDemo\('gacha_coin\?mode=wear'\)/.test(pg), '服は持っている着せ替えから（ガチャの着せ替えの画面）');
    assert.ok(/settingsBody\(cleanLookOpt\(st\.look\) \|\| \{\}, chara, st\.food\)/.test(pg) && /if \(!demo\) await api\(config, '\/me\/settings'/.test(pg), '保存は 1 回・見本は送らない');
    assert.ok(/css\/chara\.css/.test(html) && /js\/charapage\.js/.test(html));
    const css = read('css/chara.css');
    assert.ok(/height: 100dvh/.test(css) && /\.cm-btn::before/.test(css) && /\.cm-next \{[^}]*box-shadow: 0 4px 0/.test(css), '高さいっぱい・ボタンは縁・ツヤ・影');
  });

  at('キャラクターを作る：MBTI（16 タイプ・わからない・質問で決める）と送る形', async () => {
    const M = await imp('js/charamake.js');
    assert.strictEqual(M.MBTI16.length, 16);
    assert.strictEqual(M.mbtiFromAnswers([0, 1, 1, 1]), 'ENFP');
    assert.strictEqual(M.mbtiFromAnswers([1, 0, 0, 0]), 'ISTJ');
    assert.strictEqual(M.mbtiFromAnswers([1, 0, null, 0]), '', '全部答えるまで決めない');
    assert.deepStrictEqual(M.cleanChara(good, CH, cfg), good);
    assert.ok(M.cleanChara({ ...good, mbti: '?' }, CH, cfg), 'わからない');
    for (const bad of [{ mbti: 'XXXX' }, { hobbies: CH.hobby.slice(0, 4) }, { hobbies: ['ばか'] }, { hobbies: [CH.hobby[0], CH.hobby[0]] }, { job: '市長' }, { msg: 'しね' }, { msg: 'あ'.repeat(21) }, { bd: '02-30' }, { bdPub: 'yes' }]) {
      assert.strictEqual(M.cleanChara({ ...good, ...bad }, CH, cfg), null, JSON.stringify(bad));
    }
    // 誕生日を公開しない時は birthday を送らない（公開のデータに入れない）。MBTI がわからない時は mbti を送らない
    assert.deepStrictEqual(Object.keys(M.settingsBody({}, good)).sort(), ['birthday', 'chara', 'look', 'mbti']);
    assert.deepStrictEqual(Object.keys(M.settingsBody({}, { ...good, bdPub: false, mbti: '?' })).sort(), ['chara', 'look']);
    // 好きな食べ物（前は自分の村人の設定）も好みの段から。選んだ時だけ送る。受け口は同じ 1 回の保存で food も入れる
    assert.strictEqual(M.settingsBody({}, good, CH.food[0]).food, CH.food[0]);
    assert.ok(!('food' in M.settingsBody({}, good, '')));
    const pg2 = read('js/charapage.js');
    assert.ok(/id="cmfood"/.test(pg2) && /st\.food = pick\('food', e\.target\.value\)/.test(pg2) && /food: pick\('food', S0\.food \|\| \(v\.profile && v\.profile\.food\) \|\| ''\)/.test(pg2), '好みの段に好きな食べ物（前の値から）');
    // 受け口の cleanChara と同じ決まり
    const W = await imp('tools/webhook/worker.mjs');
    for (const o of [good, { ...good, mbti: '?' }, { ...good, job: '' , msg: '' , bd: '' }, { ...good, mbti: 'ABCD' }, { ...good, hobbies: CH.hobby.slice(0, 4) }, { ...good, msg: 'うぜえ' }, { ...good, bdPub: 1 }, null, []]) {
      assert.deepStrictEqual(W.cleanChara(o, CH, cfg), M.cleanChara(o, CH, cfg), JSON.stringify(o));
    }
  });

  at('キャラクターを作る：受け口で保存（管理者だけ・形を確かめる・書くのは 1 回・作り直し）→ 毎日の更新で村人のプロフィールへ', async () => {
    const W = await imp('tools/webhook/worker.mjs');
    W._resetSiteConfig(); W._resetDmConfig();
    const store = new Map();
    let puts = 0;
    const kv = {
      get: async (k) => (store.has(k) ? store.get(k) : null), put: async (k, v) => { puts++; store.set(k, v); },
      delete: async (k) => { store.delete(k); }, list: async ({ prefix }) => ({ keys: [...store.keys()].filter((k) => k.startsWith(prefix)).map((name) => ({ name })), list_complete: true }),
    };
    const env = { TOWN_KV: kv, DM_QUEUE_TOKEN: 'z'.repeat(24), SITE_ORIGIN: 'https://isle.example' };
    const realFetch = globalThis.fetch;
    globalThis.fetch = async (url) => {
      const u = String(url);
      if (u.endsWith('/data/config.json')) return new Response(read('data/config.json'), { status: 200 });
      if (u.endsWith('/js/choices.json')) return new Response(read('js/choices.json'), { status: 200 });
      return new Response('{}', { status: 404 });
    };
    const call = async (tok, body) => {
      const res = await W.default.fetch(new Request('https://w.example/me/settings', { method: 'POST', headers: { Authorization: 'Bearer ' + tok }, body: JSON.stringify(body) }), env, { waitUntil: () => {} });
      return { status: res.status, j: await res.json().catch(() => null) };
    };
    try {
      const ta = await W.issueMe(env, 'adminv'), tb = await W.issueMe(env, 'bob');
      store.set('staff:adminv', JSON.stringify({ name: 'admin' }));
      assert.strictEqual((await call(tb, { chara: good })).status, 403, 'ほかの村人はまだ使えない');
      assert.strictEqual(store.get('set:bob'), undefined);
      assert.strictEqual((await call(ta, { chara: { ...good, mbti: 'ABCD' } })).status, 400);
      assert.strictEqual((await call(ta, { chara: { ...good, msg: 'よろしくお願いします、なかよくしてくださいね！' } })).status, 400, '一覧にない・長いひとこと');
      assert.strictEqual((await call(ta, { chara: { ...good, bdPub: false }, birthday: '03-14' })).status, 400, '公開しない誕生日は birthday に入れない');
      puts = 0;
      const r = await call(ta, { look: { hs: 'bob' }, chara: good, birthday: '03-14', mbti: 'INFP' });
      assert.strictEqual(r.status, 200);
      assert.strictEqual(puts, 1, '書き込みは保存の時 1 回だけ');
      const s = JSON.parse(store.get('set:adminv'));
      assert.ok(s.chara.at && s.chara.mbti === 'INFP' && s.birthday === '03-14' && s.mbti === 'INFP' && s.look.hs === 'bob');
      // 作り直し：誕生日を見せないにすると、前に公開した誕生日も消す
      const r2 = await call(ta, { look: {}, chara: { ...good, mbti: '?', bdPub: false, hobbies: [CH.hobby[2]] } });
      assert.strictEqual(r2.status, 200);
      const s2 = JSON.parse(store.get('set:adminv'));
      assert.ok(s2.chara.mbti === '?' && !s2.birthday && s2.chara.bd === '03-14' && s2.chara.at >= s.chara.at);
      assert.ok(!JSON.stringify(s2).includes(ta), 'ログインの印は保存しない');
      // 好きな食べ物も、キャラ作りの同じ 1 回の保存で入る（一覧にない物は断る）
      assert.strictEqual((await call(ta, { look: {}, chara: good, food: 'ばか' })).status, 400);
      const { settingsBody } = await imp('js/charamake.js');
      assert.strictEqual((await call(ta, settingsBody({}, good, CH.food[1]))).status, 200);
      assert.strictEqual(JSON.parse(store.get('set:adminv')).food, CH.food[1], '好きな食べ物を保存');
      // 毎日の更新：好きなこと・なりたい職業・ひとことを村人のプロフィールへ。誕生日を見せない人は bdHidden
      const O = require(path.join(ROOT, 'tools', 'oremode.js'));
      const S = { config: cfg, villagers: [{ key: 'adminv', display: 'admin', birthday: '01-01', profile: { food: 'カレー' } }] };
      const out = O.applyPlaySettings(S, { adminv: s2 }, { day: 3, date: '2026-12-19' });
      const v = S.villagers[0];
      assert.strictEqual(out.chara.length, 1);
      assert.deepStrictEqual([v.profile.hobbies, v.profile.wantJob, v.profile.message, v.profile.food, v.bdHidden], [[CH.hobby[2]], '漁業', CH.message[0], 'カレー', true]);
      assert.strictEqual(O.applyPlaySettings(S, { adminv: s2 }, { day: 4 }).chara.length, 0, '同じ設定は 2 回入れない');
      // 見た目：キャラ作りで選べる項目は全部（めがねの形 gs も）村人に入る
      const { LOOK_PARTS } = await imp('js/skingen.js');
      const lk = Object.fromEntries(LOOK_PARTS.map((p) => [p.k, p.items[p.items.length - 1].v]));
      const SL = { config: cfg, villagers: [{ key: 'lookv', display: 'x' }] };
      O.applyPlaySettings(SL, { lookv: { look: lk, at: '2026-12-19T00:00:00Z' } }, { day: 5, date: '2026-12-19' });
      const opt = (SL.villagers[0].look || {}).opt || {};
      for (const p of LOOK_PARTS) assert.strictEqual(opt[p.k], lk[p.k], '村人の見た目に ' + p.k + ' が入る');
      const C = await imp('js/cardinfo.js');
      assert.strictEqual(C.hobbyText(v), CH.hobby[2]);
      assert.strictEqual(C.wantJobText(v), '漁業');
      assert.strictEqual(C.birthdayShown(v), false, '見せない誕生日は村人のページに出さない');
      assert.ok(/birthdayShown\(v\) \? \[\['誕生日'/.test(read('js/villager.js')) && /\['なりたい職業', wantJobText\(v\)\]/.test(read('js/villager.js')));
    } finally { globalThis.fetch = realFetch; W._resetSiteConfig(); }
  });
  t('キャラクターを作る：自分の村人の「見た目を変える」は、キャラ作りが使える人はボタン 1 つ（中身はキャラ作りに全部ある）・使えない人は今の欄のまま', () => {
    const me = read('js/me.js'), pg = read('js/charapage.js'), le = read('js/lookedit.js');
    assert.ok(/const CA = charaAllowed\(W, config\);/.test(me));
    assert.ok(/\(CA \? \`<section class="card mecard me-chara">[^\`]*href="chara\?redo=1"[^\`]*キャラクターを作り直す/.test(me), '使える人はボタン 1 つ');
    assert.ok(/: '<section class="card mecard lookedit" id="melook"><\/section>'\)/.test(me) && /if \(!CA\) renderLookEdit\(/.test(me), '使えない人は今の見た目の欄');
    // 設定（誕生日・好きな食べ物・MBTI）は、使える人には欄ごと出さない（全部キャラ作りにある）。使えない人は今のまま
    assert.ok(/\(CA \? '' : `<h2 class="me-h">[^`]*<span>設定<\/span>/.test(me) && /if \(!CA\) bindSettings\(\);/.test(me), '使える人は設定の欄なし');
    assert.ok(/const body = \{ birthday: bd \};/.test(me) && /id="pfood"/.test(me) && /class="me-mbti"/.test(me), '使えない人は誕生日・好きな食べ物・MBTI のまま');
    // 見た目の項目はキャラ作りに全部ある（lookedit.js の TAB と同じ）
    const tabs = (src, re) => [...(re.exec(src) || [''])[0].matchAll(/(\w+): '|\['(\w+)', '/g)].map((m) => m[1] || m[2]);
    const leK = tabs(le, /const TAB = \{[^}]*\}/), pgK = tabs(pg, /const LOOK_TABS = \[[^;]*\];/);
    assert.ok(leK.length >= 12, leK.join());
    assert.deepStrictEqual(pgK.slice().sort(), leK.slice().sort());
    assert.ok(/GL\.items\.filter/.test(pg), 'めがねの色もある');
  });
};

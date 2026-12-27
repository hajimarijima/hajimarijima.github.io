#!/usr/bin/env node
'use strict';
// 参加の登録（「参加したい」コメント）・投票の集計・フォロワー取り込み・名前かくしを、見本の JSON で確かめる。
// 使い方: node tests/run_tests.js   （本物の data/ はさわらない。一時フォルダで動かす）
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');
const assert = require('assert');
process.env.TOWN_SALT_QUIET = '1'; // テストは開発用の塩で動かす（警告は出さない。子の sim.js にも引きつがれる）
const P = require('../tools/people');
const STORE = require('../tools/store'); // world.json（地図の文字）と日記（人ごとのファイル）を読む

const ROOT = path.join(__dirname, '..');
// 投票のお休み（config.votePause）は、本番で on にしていても、テストではお休みしていない形で試す（お休みは専用のテストで試す）。
//   一時フォルダへ本番の config.json を写す所は、みなここを通る
//   本番の config.json を読む所・一時フォルダへ写す所は、みなここを通る（読んだ文字の "votePause": { "on": true を false にする）
const LIVE_CFG = path.join(ROOT, 'data', 'config.json');
const isLive = (p) => typeof p === 'string' && path.resolve(p) === path.resolve(LIVE_CFG);
const read0 = fs.readFileSync, copy0 = fs.copyFileSync;
// 育った町（拠点・小屋・村人がある島）を読む所は TOWN_DIR から。本番の data/ が 1 日目より後ならそれ、
//   始め直した直後（0 日目・村人なし）なら、いちばん新しい data_archive/<日付>/（始め直す前の町）を読む。どちらも読むだけ
const TOWN_DIR = (() => {
  const d = path.join(ROOT, 'data');
  try { if ((JSON.parse(read0(path.join(d, 'state.json'), 'utf8')).day || 0) > 0) return d; } catch (e) { /* 読めなければ保管の方 */ }
  const A = path.join(ROOT, 'data_archive');
  const last = fs.existsSync(A) ? fs.readdirSync(A).filter((x) => fs.existsSync(path.join(A, x, 'state.json'))).sort().pop() : null;
  return last ? path.join(A, last) : d;
})();
// 新しいアカウントで始めた直後は votePostUrl が空。テストでは liveCfg() と同じく、投票の投稿の URL を貼った後として試す
// 本番で止めた橋（expansion.bridges を空に）と博物館（museum.enabled を false に）も、仕組みのテストは止める前の形で試す（54d368d で止めた。tests/expansion_bridges.json）
const OLD_BRIDGES = JSON.stringify(JSON.parse(read0(path.join(__dirname, 'expansion_bridges.json'), 'utf8')).bridges);
const unpause = (s) => s.replace(/("votePause"\s*:\s*\{\s*"on"\s*:\s*)true/, '$1false').replace(/("votePostUrl"\s*:\s*)""/, '$1"https://www.instagram.com/p/TEST/"')
  .replace(/("buildVote"\s*:\s*\{\s*"note"\s*:\s*"(?:[^"\\]|\\.)*",\s*"off"\s*:\s*)true/, '$1false') // 投票をやめた（12/12）のも、仕組みのテストはやめる前の形で
  .replace(/("bridges"\s*:\s*)\{\s*\}/, (m, a) => a + OLD_BRIDGES)
  .replace(/("museum"\s*:\s*\{\s*"note"\s*:\s*"(?:[^"\\]|\\.)*",\s*"enabled"\s*:\s*)false/, '$1true');
fs.readFileSync = (p, ...a) => { const r = read0(p, ...a); return isLive(p) && typeof r === 'string' ? unpause(r) : r; };
fs.copyFileSync = (src, dst, ...a) => (isLive(src) ? fs.writeFileSync(dst, unpause(read0(LIVE_CFG, 'utf8'))) : copy0(src, dst, ...a));
// 本番の config.json を読む。拠点の投票（needPost）は、投票の投稿の URL を貼った後として試す
function liveCfg() {
  const c = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'config.json'), 'utf8'));
  if (!c.votePostUrl) c.votePostUrl = 'https://www.instagram.com/p/TEST/';
  return c;
}
const sample = JSON.parse(fs.readFileSync(path.join(__dirname, 'sample_comments.json'), 'utf8'));
// 町のアカウントのユーザー名（本番の config.json の account の 1 か所から。js/account.js）
const OWNER = require('../js/account.js').ownerAccounts(JSON.parse(read0(LIVE_CFG, 'utf8')))[0] || 'town_account';
let ok = 0;
const t = (name, fn) => { fn(); ok++; console.log('OK  ' + name); };

// ---------- 関数ごと ----------
t('遊ぶの入り口：名前の行の下にタイル（出している遊びだけ）・上のタブの列は出さない・押すとその遊び・「遊ぶにもどる」でタイル・?tab= は直接開く', () => {
  const m = fs.readFileSync(path.join(ROOT, 'js', 'play', 'main.js'), 'utf8');
  const ph = fs.readFileSync(path.join(ROOT, 'play.html'), 'utf8');
  assert.ok(!/class="ptabs|class="ptab /.test(ph) && !/querySelectorAll\('\.ptab'\)/.test(m) && /stage\.before\(hub, back\)/.test(m), '上のタブの列はない（入り口はタイルだけ）');
  // 整理（管理者のためし・config.tidy.on）：見出しで 3 段・おしゃれ 1 つ。ほかの人は今のまま
  assert.ok(/const tidyOn = bagStaff && !!\(config\.tidy && config\.tidy\.on\)/.test(m) && /\['遊び', 'gamepad-2'/.test(m) && /\['島コイン', 'coins', \['mission', 'oshare', 'kuji'\]\]/.test(m) && /\['持ち物', 'backpack'/.test(m), '整理：遊び・島コイン・持ち物の見出し');
  assert.ok(/tidyOn \? \{ oshare: \['shirt', 'おしゃれ'\] \} : \{ gacha: \['capsule', 'ガチャ'\], room: \['armchair', 'インテリア'\], wear: \['shirt', '着せ替え'\] \}/.test(m) && /class="posh-tabs" role="tablist"/.test(m), '整理：ガチャ・着せ替え・インテリアは「おしゃれ」の中のタブ（ほかの人は 3 つのタイル）');
  assert.ok(!/raid: \['crown'/.test(m) && !/k === 'raid'/.test(m), 'レイドのタイルはない（冒険のモードから入る）');
  const cm = fs.readFileSync(path.join(ROOT, 'js', 'common.js'), 'utf8'), tw = fs.readFileSync(path.join(ROOT, 'js', 'town.js'), 'utf8');
  assert.ok(/export async function tidyOn\(cfg\)/.test(cm) && /m\.body && m\.body\.staff/.test(cm.slice(cm.indexOf('export async function tidyOn'))) && /a\[href="history"\]/.test(cm), '整理：管理者だけメニューから年表を外す');
  assert.ok(!/\['vote\.html', '投票'\]/.test(cm), 'メニューに投票はない');
  assert.ok(/querySelectorAll\('\.btag:not\(\.basetag\)'\)/.test(tw) && /it\.el\.style\.visibility = ok \? '' : 'hidden'/.test(tw), '建物の札どうしが重なる時は上へずらし、ずらしきれない時は隠す（全員）');
  assert.ok(/class="chip nc-pop"/.test(tw) && /tidyHowtoHtml\(config\)/.test(tw) && !/nowband/.test(tw), '整理：島のいまの住民は管理者だけ隠す・せつめいを短く');
  assert.ok(/okTabs\.filter\(\(k\) => TILE\[k\]\)/.test(m) && /class="phub-tile"/.test(m) && /\.\.\.\(arcadeOn \? \['arcade'\] : \[\]\)/.test(m), 'タイルは出している遊びだけ');
  assert.ok(/craft: \['hammer', 'クラフト'\], gear: \['shield', '装備'\], exch: \['arrow-left-right', '交換所'\], skill: \['award', bagStaff \? '記録' : '熟練度'\]/.test(m), '持ち物の中の画面をクラフト・装備・交換所・熟練度（管理者は記録）のタイルに');
  assert.ok(!/'tab=' \+ k\)\); \} catch/.test(m.slice(m.indexOf('function setTab'), m.indexOf('function setTab') + 4000)), '開いた遊びを URL に残さない（遊ぶを開いたらタイルから）');
  const b = fs.readFileSync(path.join(ROOT, 'js', 'play', 'bag.js'), 'utf8');
  assert.ok(!/チェスト<i class="bg-tx">へ<\/i>/.test(b) && !/class="bg-tabs"/.test(b), '持ち物の中のボタン列（チェストへ・作る…）は出さない');
  assert.ok(/boxBag\.setSub\('box'\)/.test(m), '宝箱は宝探しの中');
  assert.ok(/<span>遊ぶにもどる<\/span>/.test(m) && /back\.addEventListener\('click', showHub\)/.test(m), 'もどるでタイル');
  assert.ok(/const openRequestedTile = okTabs\.includes\(q\)[^;\n]*;\s*if \(openRequestedTile\) openTile\(q\); else \{ setTab\('fish'\); showHub\(\); \}/.test(m), '?tab= の時は直接その遊び（?tab=arcade でゲーセン）');
});
t('遊ぶ画面の関所（js/loginwall.js）：ログインしていない端末にはゲームを読ませず「ログインすると遊べます」だけ・遊ぶ画面はぜんぶ最初に読む・上のタブの「遊ぶ」はログインした人だけ', () => {
  const src = fs.readFileSync(path.join(ROOT, 'js', 'loginwall.js'), 'utf8');
  const cfg = JSON.parse(read0(LIVE_CFG, 'utf8'));
  assert.ok(src.includes(`var OLD_UNTIL = '${(cfg.login || {}).oldLinkUntil}'`), '前のリンクの期限は config.json と同じ');
  const vm = require('vm');
  const run = (ls, search = '', host = 'hajimarijima.github.io', now = Date.parse('2026-12-20T00:00:00+09:00')) => {
    let wrote = '';
    const ctx = { localStorage: { getItem: (k) => (k in ls ? ls[k] : null) }, location: { search, hostname: host }, URLSearchParams, Date: { parse: Date.parse, now: () => now },
      document: { write: (s) => { wrote += s; }, readyState: 'loading', addEventListener: () => {} }, window: {} };
    ctx.window = ctx; vm.runInNewContext(src, ctx);
    return { wall: ctx.__loginWall, wrote };
  };
  const T = 'A'.repeat(32);
  assert.ok(run({}).wall && /<plaintext/.test(run({}).wrote), 'ログインしていない：このあとの HTML を読ませない');
  assert.ok(!run({ 'town.idme': T }).wall && run({ 'town.idme': T }).wrote === '', 'ID の印があれば今までどおり');
  assert.ok(!run({ 'town.loginById': '1', 'town.me': T }).wall, '前の版の ID の印');
  assert.ok(!run({}, '?idme=' + T).wall, 'ホーム画面のアプリの開き口（?idme=）');
  assert.ok(run({ 'town.me': T }).wall && !run({ 'town.me': T }, '', 'x', Date.parse('2026-12-11T12:00:00+09:00')).wall, '前のリンクの印は期限まで');
  assert.ok(run({}, '?demo-me=1').wall && !run({}, '?demo-me=1', 'localhost').wall, '見本は手元だけ');
  for (const f of ['play', 'dungeon', 'tennis_test', 'job_test', 'raid_test', 'cave', 'gacha_coin', 'interior']) {
    const h = fs.readFileSync(path.join(ROOT, f + '.html'), 'utf8');
    const i = h.indexOf('<script src="js/loginwall.js"></script>');
    assert.ok(i > 0 && i < h.indexOf('<script', h.indexOf('<script') + 1) && h.indexOf('<script') === i, f + '.html は最初に関所を読む');
  }
  const c = fs.readFileSync(path.join(ROOT, 'js', 'common.js'), 'utf8');
  assert.ok(/h === 'play\.html' && !loggedIn\(cfg\)/.test(c), '上のタブの「遊ぶ」はログインした人だけ');
});
t('A/B/C の読み取り', () => {
  const cases = { 'A': 'A', 'c': 'C', 'Ｂがいい': 'B', 'b案': 'B', 'I like A': 'A', 'Aで！': 'A', 'ａ': 'A', 'BとCで迷う': null, 'ABC': null, 'かわいい': null, 'CAFE': null, '断然C': 'C' };
  for (const [k, v] of Object.entries(cases)) assert.strictEqual(P.parseChoice(k), v, k);
});
t('大きな島の遠景：チャンクができた所だけ消す（読み込み中に本島のまわりが四角く抜けない）', () => {
  const src = fs.readFileSync(path.join(ROOT, 'js/terrain.js'), 'utf8');
  // 前は描くはずの四角（uH）を最初からぜんぶ消していた → 4G のスマホで読み込み中、明るい四角い海と四角い板が見えた
  assert.ok(!/abs\(vFarW\.x - uC\.x\) < uH/.test(src), '遠景を四角ぜんぶ消さない');
  assert.ok(/if \(farMasked\(vFarW\)\) discard;/.test(src), '遠景はマスク（できたチャンク）の所だけ消す');
  assert.ok(/mask\.fill\(chunks\.values\(\), ci, cj\)/.test(src), 'マスクは今あるチャンクから作る');
  // マスクの決まりを JS で同じように試す（GLSL の farMasked と同じ計算）
  const CS = 16 * 1.9, R = 10, M = R * 2 + 1, data = new Uint8Array(M * M);
  const ci0 = 0, cj0 = 0, have = [[0, 0], [1, 0], [-1, -1]];
  for (const [a, b] of have) data[(b - cj0 + R) * M + (a - ci0 + R)] = 1;
  const uO = [(ci0 - R) * CS, (cj0 - R) * CS];
  const masked = (x, z) => { const gx = Math.floor((x - uO[0]) / CS), gy = Math.floor((z - uO[1]) / CS); return gx >= 0 && gy >= 0 && gx < M && gy < M && data[gy * M + gx] > 0; };
  assert.ok(masked(5, 5) && masked(CS + 3, 2) && masked(-3, -3), 'できたチャンクの上は遠景を消す');
  assert.ok(!masked(5, CS + 5) && !masked(3 * CS, 0) && !masked(-CS * 0.5, CS * 0.5), 'まだのチャンクの上は遠景の島を残す');
  assert.ok(!masked(1e5, 0), 'マスクの外は遠景のまま');
});
t('投票：1 人 1 票・最後のコメント・締め切り後は数えない', () => {
  const r = P.tallyVote(sample.voteComments, sample.vote);
  assert.deepStrictEqual(r.votes, sample.expect.votes);
  assert.strictEqual(r.voters, sample.expect.voters);
  assert.ok(r.timeline.length > 3, '時間ごとの伸びがある');
  const last = r.timeline[r.timeline.length - 1];
  assert.deepStrictEqual({ A: last.A, B: last.B, C: last.C }, sample.expect.votes);
});
t('「参加したい」の読み取り（前の「住民登録」も読む・「参加しない」は読まない）', () => {
  for (const s of ['参加したい', '参加します！', '参加', 'わたしも参加したいです', '住民登録', '参加したい！！']) assert.ok(P.isJoin(s), s);
  for (const s of ['参加しない', '今回は参加できないです', '不参加で', 'かわいい町', '参加しません']) assert.ok(!P.isJoin(s), s);
  // はじまり島の参加のことば「住みたい」「すみたい」（「参加したい」も今までどおり）
  for (const s of ['住みたい', 'すみたい！', 'わたしも住みたいです', '住みたい ピッケル', '参加したい 斧']) assert.ok(P.isJoin(s, '住みたい'), s);
  for (const s of ['住みたくない', 'すみたくないかも', 'ここには住めない']) assert.ok(!P.isJoin(s, '住みたい'), s);
});
t('参加の登録：重複は from.id で 1 回・名前が変わったら新しい名前', () => {
  const regs = P.registrationsFrom(sample.joinComments);
  assert.strictEqual(regs.length, 3);
  const vs = [];
  for (const r of regs) P.upsertVillager(vs, { ...r, joined: '2026-11-02', joinedDay: 2 }, new Set());
  assert.strictEqual(vs.length, 3);
  assert.ok(vs.some((v) => v.name === 'taro_pan_new'));
  // 同じ人がもう一度来ても増えない。名前が変わっても同じ人
  P.upsertVillager(vs, { igId: '1001', username: 'hanako_renamed', joined: 'x', joinedDay: 9 }, new Set());
  assert.strictEqual(vs.length, 3);
  const h = vs.find((v) => v.igId === P.igHash('1001'));
  assert.strictEqual(h.name, 'hanako_renamed');
  assert.strictEqual(h.joinedDay, 2, '参加日は最初のまま');
});
t('フォロワー一覧の取り込み：重複しない', () => {
  const list = P.readFollowerExport(JSON.parse(fs.readFileSync(path.join(__dirname, 'sample_followers_1.json'), 'utf8')));
  assert.strictEqual(list.length, 4);
  const vs = [];
  P.upsertVillager(vs, { username: 'sora_no_iro', joinedDay: 1 }, new Set());
  let added = 0;
  for (const u of list) if (P.upsertVillager(vs, { username: u.username, joinedDay: 3 }, new Set())) added++;
  assert.strictEqual(added, 2);
  assert.strictEqual(vs.length, 3);
  // あとからコメントで来ても同じ人として扱う（名前で合わせて ID を付ける）
  assert.strictEqual(P.upsertVillager(vs, { igId: '777', username: 'sample_owl' }, new Set()), null);
  assert.strictEqual(vs.find((v) => v.name === 'sample_owl').igId, P.igHash('777'));
});
t('名前かくし：hidden.json の人はあだ名・名前は JSON に残らない', () => {
  const hidden = new Set([P.userHash('secret_cat')]);
  const vs = [];
  const v = P.upsertVillager(vs, { igId: '1004', username: 'secret_cat', joinedDay: 1 }, hidden);
  assert.strictEqual(v.hidden, true);
  assert.ok(!('name' in v));
  assert.ok(!JSON.stringify(vs).includes('secret_cat'));
  assert.strictEqual(v.display, P.nickname(v.key));
});

t('名前かくし：公開ファイルのどこからも、かくした人のユーザー名・インスタ ID がたどれない（塩入りの印）', () => {
  const crypto = require('crypto');
  const hc = sample.joinComments.find((c) => (c.from && c.from.username || c.username) === 'secret_cat');
  assert.ok(hc, '見本に secret_cat の参加コメントがある');
  const uname = 'secret_cat', igid = hc.from && hc.from.id ? String(hc.from.id) : null;
  const SALT = 'test-salt-' + Date.now();
  const hm = (s) => crypto.createHmac('sha256', SALT).update(s).digest('hex');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'town-priv-'));
  fs.copyFileSync(path.join(ROOT, 'data', 'config.json'), path.join(dir, 'config.json'));
  // hidden.json には名前ではなく塩入りの印だけ（tools/hide.js と同じ形）
  fs.writeFileSync(path.join(dir, 'hidden.json'), JSON.stringify(['hmac:' + hm('user:' + uname).slice(0, 16)]));
  const env = { ...process.env, TOWN_DATA: dir, TOWN_SALT: SALT, TOWN_SALT_QUIET: '1' };
  const node = (f, ...a) => execFileSync(process.execPath, [path.join(ROOT, f), ...a], { env, encoding: 'utf8' });
  node('tools/init.js', '--seed', 'test', '--start', '2026-11-01', '--fixed-base');
  const inboxDir = path.join(dir, 'inbox'); fs.mkdirSync(inboxDir);
  const inbox = path.join(inboxDir, 'instagram.json'); // 生のコメントは inbox/ にだけ置く（.gitignore で公開しない）
  fs.writeFileSync(inbox, JSON.stringify({ followers: sample.followers, joinComments: sample.joinComments, voteComments: null }));
  node('tools/sim.js', '--inbox', inbox);
  node('tools/sim.js', '--days', '2');
  const vs = JSON.parse(fs.readFileSync(path.join(dir, 'villagers.json'), 'utf8'));
  const hv = vs.find((v) => v.hidden);
  assert.ok(hv, 'かくした人も村人になっている');
  // 公開されるファイル（inbox/ 以外ぜんぶ）を集める
  const files = [];
  const walk = (d) => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); if (e.isDirectory()) { if (e.name !== 'inbox') walk(p); } else files.push(p); } };
  walk(dir);
  const text = files.map((f) => fs.readFileSync(f, 'utf8')).join('\n').toLowerCase();
  // だれでも計算できる形（塩なし・開発用の塩）の印。どれも公開ファイルに入っていてはいけない
  const plain = (s) => crypto.createHash('sha256').update(s).digest('hex');
  const dev = (s) => crypto.createHmac('sha256', 'town-dev-salt-NOT-SECRET').update(s).digest('hex');
  const bad = [uname];
  if (igid) bad.push(igid);
  for (const h of [plain, dev]) {
    bad.push(h('user:' + uname).slice(0, 16), h('key:user:' + uname).slice(0, 10));
    if (igid) bad.push(h('ig:' + igid).slice(0, 16), h('key:ig:' + igid).slice(0, 10));
  }
  // 数字だけの ID（見本は 4 けた）は、ハッシュの 16 進の中にたまたま並ぶことがあるので、前後が英数字でない所だけ見る
  for (const b of bad) {
    const hit = /^\d+$/.test(b) ? new RegExp(`(^|[^0-9a-z])${b}($|[^0-9a-z])`).test(text) : text.includes(b.toLowerCase());
    assert.ok(!hit, '公開ファイルに入っている：' + b);
  }
  // 印は塩入りの HMAC になっている（塩を知らなければ名前から作れない）
  assert.strictEqual(hv.userHash, hm('user:' + uname).slice(0, 16));
  if (igid) assert.strictEqual(hv.key, hm('key:ig:' + igid).slice(0, 10));
  assert.ok(!('name' in hv) && hv.display === P.nickname(hv.key));
});

// ---------- 町を動かして確かめる ----------
t('sim.js にコメントを入れると村人が増え、投票が数えられて決まる', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'town-test-'));
  fs.copyFileSync(path.join(ROOT, 'data', 'config.json'), path.join(dir, 'config.json'));
  fs.writeFileSync(path.join(dir, 'hidden.json'), JSON.stringify(['secret_cat']));
  const env = { ...process.env, TOWN_DATA: dir };
  const node = (f, ...a) => execFileSync(process.execPath, [path.join(ROOT, f), ...a], { env, encoding: 'utf8' });
  node('tools/init.js', '--seed', 'test', '--start', '2026-11-01', '--fixed-base');
  // 1 日目：参加の登録とフォロワー 12 人 → 投票が開く
  const inbox = path.join(dir, 'inbox.json');
  fs.writeFileSync(inbox, JSON.stringify({ followers: sample.followers, joinComments: sample.joinComments, voteComments: null }));
  node('tools/sim.js', '--inbox', inbox);
  let vs = JSON.parse(fs.readFileSync(path.join(dir, 'villagers.json'), 'utf8'));
  assert.strictEqual(vs.length, sample.expect.newVillagers);
  assert.ok(!fs.readFileSync(path.join(dir, 'villagers.json'), 'utf8').includes('secret_cat'), 'かくす人の名前は出ない');
  let st = JSON.parse(fs.readFileSync(path.join(dir, 'state.json'), 'utf8'));
  // 1 日目：村人が来たら「何を建てる？」と「どこに建てる？」が A/B/C で開く。最初の候補は 小屋・倉庫・作業台
  assert.strictEqual(st.votes.length, 2, '投票が 2 つ開く');
  const [vw, vp] = st.votes;
  assert.strictEqual(vw.kind, 'what'); assert.strictEqual(vp.kind, 'where');
  assert.deepStrictEqual(vw.options.map((o) => o.key + o.build), ['Ahut', 'Bstorehouse', 'Cworkbench']);
  assert.ok(vp.options.every((o) => typeof o.x === 'number' && typeof o.z === 'number' && o.name), '場所の候補には地図の位置がある');
  assert.ok(Date.parse(vw.closesAt) <= Date.parse(vp.opensAt), '「何を」が締まってから「どこに」が開く');
  // 投票の時刻を見本に合わせて、コメントを入れて 1 日進める → 締め切って決まる
  for (const v of st.votes) { v.opensAt = sample.vote.opensAt; v.closesAt = sample.vote.closesAt; }
  fs.writeFileSync(path.join(dir, 'state.json'), JSON.stringify(st));
  fs.writeFileSync(inbox, JSON.stringify({ followers: sample.followers, joinComments: sample.joinComments, voteComments: sample.voteComments }));
  node('tools/sim.js', '--inbox', inbox);
  st = JSON.parse(fs.readFileSync(path.join(dir, 'state.json'), 'utf8'));
  // 「どこに建てる？」は次の日に開くので（buildVote.whereNextDay）、決まるのはもう 1 日あと
  assert.strictEqual(st.decisions.length, 1, '次の朝は「何を」だけ決まる');
  assert.ok(st.plan && !st.plan.site && st.votes.some((v) => v.kind === 'where'), '場所はまだ（「どこに」の投票中）');
  node('tools/sim.js', '--inbox', inbox);
  st = JSON.parse(fs.readFileSync(path.join(dir, 'state.json'), 'utf8'));
  assert.strictEqual(st.decisions.length, 2);
  const d = st.decisions[0];
  assert.strictEqual(d.kind, 'what');
  assert.deepStrictEqual(d.votes, sample.expect.votes);
  assert.ok(d.key === 'A' || d.key === 'B', '同点の A と B のどちらか（くじ引き）');
  assert.strictEqual(d.tie, true);
  assert.strictEqual(st.plan.build, d.build, '決まった物を建てる');
  assert.ok(st.plan.site && st.decisions[1].kind === 'where', '場所も決まる');
  assert.ok(!st.votes.some((v) => v.kind === 'what'), '建つまでは次の「何を」は開かない');
  node('tools/sim.js', '--inbox', inbox, '--days', '2');
  const hist = JSON.parse(fs.readFileSync(path.join(dir, 'history.json'), 'utf8'));
  assert.ok(hist.some((h) => h.type === 'vote_result'));
  vs = JSON.parse(fs.readFileSync(path.join(dir, 'villagers.json'), 'utf8'));
  assert.strictEqual(vs.length, 3, '何日コメントを読んでも重複しない');
  // フォロワー一覧の取り込み
  fs.mkdirSync(path.join(dir, 'import'));
  fs.copyFileSync(path.join(__dirname, 'sample_followers_1.json'), path.join(dir, 'import', 'followers_1.json'));
  node('tools/import_followers.js');
  node('tools/import_followers.js');
  vs = JSON.parse(fs.readFileSync(path.join(dir, 'villagers.json'), 'utf8'));
  assert.strictEqual(vs.length, 6, '3 人 + フォロワー 3 人（2 回取り込んでも同じ）');
  fs.rmSync(dir, { recursive: true, force: true });
});
t('インスタを読めなかった日（failed の印）：sim は住む人・票を数え直さず前のまま進む・join.js も止まらない', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'town-test-'));
  fs.copyFileSync(path.join(ROOT, 'data', 'config.json'), path.join(dir, 'config.json'));
  const env = { ...process.env, TOWN_DATA: dir };
  const node = (f, ...a) => execFileSync(process.execPath, [path.join(ROOT, f), ...a], { env, encoding: 'utf8' });
  node('tools/init.js', '--seed', 'test', '--start', '2026-11-01', '--fixed-base');
  const inbox = path.join(dir, 'inbox.json');
  fs.writeFileSync(inbox, JSON.stringify({ followers: sample.followers, joinComments: sample.joinComments, voteComments: null }));
  node('tools/sim.js', '--inbox', inbox);
  let st = JSON.parse(fs.readFileSync(path.join(dir, 'state.json'), 'utf8'));
  assert.ok(st.votes.length >= 1, '投票が開く');
  for (const v of st.votes) { v.opensAt = sample.vote.opensAt; v.closesAt = '2099-01-01T00:00:00+09:00'; v.closesDay = st.day + 50; }
  fs.writeFileSync(path.join(dir, 'state.json'), JSON.stringify(st));
  fs.writeFileSync(inbox, JSON.stringify({ followers: sample.followers, joinComments: sample.joinComments, voteComments: sample.voteComments }));
  node('tools/sim.js', '--inbox', inbox);
  st = JSON.parse(fs.readFileSync(path.join(dir, 'state.json'), 'utf8'));
  const before = st.votes.map((v) => ({ kind: v.kind, votes: v.votes, voters: v.voters }));
  assert.ok(before.some((v) => v.votes && (v.votes.A + v.votes.B + v.votes.C) > 0), '読めた日は票が入る');
  const vs0 = JSON.parse(fs.readFileSync(path.join(dir, 'villagers.json'), 'utf8')).length;
  // 読めなかった日：instagram.js が書く印だけの inbox
  fs.writeFileSync(inbox, JSON.stringify(require('../tools/instagram.js').failedInbox(new Error('Graph API 400: Object with ID does not exist'))));
  const out = node('tools/sim.js', '--inbox', inbox);
  assert.ok(/インスタを読めなかった日/.test(out), 'log に出す');
  st = JSON.parse(fs.readFileSync(path.join(dir, 'state.json'), 'utf8'));
  for (const b of before) { const v = st.votes.find((x) => x.kind === b.kind); assert.deepStrictEqual(v && { kind: v.kind, votes: v.votes, voters: v.voters }, b, '票は前に数えたまま（0 に戻さない）：' + b.kind); }
  assert.strictEqual(JSON.parse(fs.readFileSync(path.join(dir, 'villagers.json'), 'utf8')).length, vs0, '住む人は増えも減りもしない');
  node('tools/join.js', '--inbox', inbox); // 受付も止まらない
  // 次の日にまた読めたら、同じコメントでも二重に数えない
  fs.writeFileSync(inbox, JSON.stringify({ followers: sample.followers, joinComments: sample.joinComments, voteComments: sample.voteComments }));
  node('tools/sim.js', '--inbox', inbox);
  st = JSON.parse(fs.readFileSync(path.join(dir, 'state.json'), 'utf8'));
  for (const b of before) { const v = st.votes.find((x) => x.kind === b.kind); assert.deepStrictEqual(v.votes, b.votes, '読めた日にもう一度数えても同じ票：' + b.kind); }
  assert.strictEqual(JSON.parse(fs.readFileSync(path.join(dir, 'villagers.json'), 'utf8')).length, vs0, '同じコメントで住む人は二重にならない');
  fs.rmSync(dir, { recursive: true, force: true });
});
t('投票のお休み（config.votePause）：お休みの間は新しい投票を開かず、お休みの後の投票は消す。前の投票の結果は残す。on を false で再開', () => {
  const live = JSON.parse(read0(LIVE_CFG, 'utf8')); // 本番のまま読む
  assert.ok(live.votePause && live.votePause.on === true && live.votePause.from === '2026-12-01 00:00', '本番は 12/1 0:00 からお休み');
  const cfg = { votePause: { on: true, from: '2026-12-01 00:00' } };
  assert.strictEqual(P.voteInPause({ kind: 'hall', opensAt: '2026-11-30T00:00:00+09:00' }, cfg), false, '11/30 の投票はお休みの前');
  assert.strictEqual(P.voteInPause({ kind: 'what', opensAt: '2026-12-01T00:00:00+09:00' }, cfg), true, '12/1 0:00 からの投票はお休み');
  assert.strictEqual(P.voteInPause({ kind: 'base', opensAt: '2026-12-01T00:00:00+09:00' }, cfg), false, '拠点の投票は止めない');
  assert.strictEqual(P.voteInPause({ kind: 'what', opensAt: '2026-12-01T00:00:00+09:00' }, { votePause: { on: false, from: '2026-12-01 00:00' } }), false, 'on が false なら止めない');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'town-test-'));
  const c = JSON.parse(fs.readFileSync(LIVE_CFG, 'utf8'));
  c.votePause = { on: false, from: '2026-11-02 00:00' };
  fs.writeFileSync(path.join(dir, 'config.json'), JSON.stringify(c));
  const env = { ...process.env, TOWN_DATA: dir };
  const node = (f, ...a) => execFileSync(process.execPath, [path.join(ROOT, f), ...a], { env, encoding: 'utf8' });
  node('tools/init.js', '--seed', 'test', '--start', '2026-11-01', '--fixed-base');
  const inbox = path.join(dir, 'inbox.json');
  fs.writeFileSync(inbox, JSON.stringify({ followers: sample.followers, joinComments: sample.joinComments, voteComments: null }));
  node('tools/sim.js', '--inbox', inbox); // お休みの前：「何を」「どこに」が開く
  let st = JSON.parse(fs.readFileSync(path.join(dir, 'state.json'), 'utf8'));
  assert.strictEqual(st.votes.length, 2);
  const [vw, vp] = st.votes;
  // 「何を」はお休みの前に始まった投票、「どこに」はお休みの後に始まる投票にする
  vw.opensAt = '2026-11-01T00:00:00+09:00'; vw.closesAt = '2026-11-02T00:00:00+09:00'; vw.closesDay = st.day + 1;
  vp.opensAt = '2026-11-02T00:00:00+09:00'; vp.closesAt = '2026-11-03T00:00:00+09:00'; vp.manual = { A: 0, B: 5, C: 0 };
  fs.writeFileSync(path.join(dir, 'state.json'), JSON.stringify(st));
  c.votePause.on = true; fs.writeFileSync(path.join(dir, 'config.json'), JSON.stringify(c));
  node('tools/sim.js', '--inbox', inbox);
  st = JSON.parse(fs.readFileSync(path.join(dir, 'state.json'), 'utf8'));
  assert.strictEqual(st.decisions.length, 1, 'お休みの前の「何を」は締めて結果を残す');
  assert.strictEqual(st.decisions[0].kind, 'what');
  assert.strictEqual(st.votes.length, 0, 'お休みの後の「どこに」は消える');
  assert.strictEqual(st.vote, null);
  node('tools/sim.js', '--inbox', inbox, '--days', '2');
  st = JSON.parse(fs.readFileSync(path.join(dir, 'state.json'), 'utf8'));
  assert.strictEqual(st.votes.length, 0, 'お休みの間は新しい投票を開かない');
  assert.strictEqual(st.decisions.length, 1, '結果は残ったまま');
  fs.rmSync(dir, { recursive: true, force: true });
});
t('投票をやめた（config.buildVote.off・12/12）：建物・場所の投票は開かず、残っていても決めずに消す。小屋は材料がそろえば今までどおり建つ', () => {
  const live = JSON.parse(read0(LIVE_CFG, 'utf8')); // 本番のまま読む
  assert.strictEqual(live.buildVote.off, true, '本番は投票をやめている');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'town-test-'));
  const c = JSON.parse(fs.readFileSync(LIVE_CFG, 'utf8')); // テスト用（off は false の形）
  c.votePause = { on: false, from: '2026-11-02 00:00' };
  fs.writeFileSync(path.join(dir, 'config.json'), JSON.stringify(c));
  const env = { ...process.env, TOWN_DATA: dir };
  const node = (f, ...a) => execFileSync(process.execPath, [path.join(ROOT, f), ...a], { env, encoding: 'utf8' });
  node('tools/init.js', '--seed', 'test', '--start', '2026-11-01', '--fixed-base');
  const inbox = path.join(dir, 'inbox.json');
  fs.writeFileSync(inbox, JSON.stringify({ followers: sample.followers, joinComments: sample.joinComments, voteComments: null }));
  node('tools/sim.js', '--inbox', inbox);
  let st = JSON.parse(fs.readFileSync(path.join(dir, 'state.json'), 'utf8'));
  assert.strictEqual(st.votes.length, 2, 'やめる前は開く');
  st.votes[0].manual = { A: 9, B: 0, C: 0 }; st.votes[0].closesDay = st.day + 1;
  fs.writeFileSync(path.join(dir, 'state.json'), JSON.stringify(st));
  c.buildVote.off = true; fs.writeFileSync(path.join(dir, 'config.json'), JSON.stringify(c));
  node('tools/sim.js', '--inbox', inbox, '--days', '3');
  st = JSON.parse(fs.readFileSync(path.join(dir, 'state.json'), 'utf8'));
  assert.strictEqual(st.votes.length, 0, '残っていた投票は消える・新しい投票も開かない');
  assert.strictEqual(st.decisions.length, 0, '決めない');
  assert.strictEqual(st.plan, null, '投票で建てる物は決まらない');
  const h = JSON.parse(fs.readFileSync(path.join(dir, 'history.json'), 'utf8'));
  assert.ok(!h.some((x) => x.type === 'vote_result'), '投票の結果を年表に書かない');
  fs.rmSync(dir, { recursive: true, force: true });
});

t('同じ種なら同じ町になる', () => {
  const runs = [0, 1].map(() => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'town-det-'));
    fs.copyFileSync(path.join(ROOT, 'data', 'config.json'), path.join(dir, 'config.json'));
    const env = { ...process.env, TOWN_DATA: dir };
    execFileSync(process.execPath, [path.join(ROOT, 'tools/init.js'), '--demo'], { env });
    execFileSync(process.execPath, [path.join(ROOT, 'tools/sim.js'), '--demo', '--days', '10'], { env });
    const w = JSON.stringify(STORE.readWorld(dir)) + JSON.stringify(STORE.readLife(dir)); // 日記（人ごとのファイル）もふくめて
    fs.rmSync(dir, { recursive: true, force: true });
    return w;
  });
  assert.strictEqual(runs[0], runs[1]);
});

// ---------- 持ち物欄 ----------
const I = require('../tools/inventory');
const IC = liveCfg().inventory;
t('持ち物：枠はない・同じ物は 1 つにまとまる・1 種類 999 まで', () => {
  const inv = [{ item: 'log', n: 64 }, null, { item: 'wood_axe', dur: 3, max: 30 }, { item: 'log', n: 10 }, null];
  I.tidy(inv);
  assert.deepStrictEqual(inv, [{ item: 'log', n: 74 }, { item: 'wood_axe', dur: 3, max: 30 }], '前の形の枠もまとまる（数は減らない）');
  for (let i = 0; i < 60; i++) assert.strictEqual(I.addItem(inv, 'x' + i, 1), 0, '何種類でも入る');
  assert.strictEqual(I.addItem(inv, 'log', 1000), 75, '999 をこえた分だけ返す');
  assert.ok(!I.canFit(inv, 'log') && I.canFit(inv, 'cobble'));
  for (const k of ['base', 'max', 'stack', 'levelSlots', 'daySlots', 'tripCost']) assert.ok(!(k in IC), '枠の設定は残っていない：' + k);
});
t('レベル：経験値で上がる', () => {
  assert.strictEqual(I.levelFor(0, IC), 1);
  assert.strictEqual(I.levelFor(I.xpForLevel(6, IC), IC), 6);
  assert.strictEqual(I.levelFor(I.xpForLevel(6, IC) - 1, IC), 5);
});
t('道具は使うと耐久が減り、0 でこわれる', () => {
  const inv = [];
  assert.strictEqual(I.addTool(inv, 'axe', 3), true);
  assert.strictEqual(I.addItem(inv, 'log', 256), 0);
  assert.strictEqual(I.useTool(inv, 'axe'), false);
  I.useTool(inv, 'axe');
  assert.strictEqual(I.useTool(inv, 'axe'), true, '3 回でこわれる');
  assert.ok(!I.hasTool(inv, 'axe'));
  assert.strictEqual(I.unload(inv).log, 256);
});
t('sim.js：枠と倉庫への往復がない・レベルが決まった結果になる', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'town-inv-'));
  fs.copyFileSync(path.join(ROOT, 'data', 'config.json'), path.join(dir, 'config.json'));
  const env = { ...process.env, TOWN_DATA: dir };
  execFileSync(process.execPath, [path.join(ROOT, 'tools/init.js'), '--demo'], { env });
  execFileSync(process.execPath, [path.join(ROOT, 'tools/sim.js'), '--demo', '--days', '15'], { env });
  const life = STORE.readLife(dir);
  for (const L of Object.values(life)) {
    for (const k of ['slots', 'locks', 'next', 'held', 'trips', 'debt']) assert.ok(!(k in L), '枠の名残がない：' + k);
    assert.ok(!L.diary.some((d) => /往復|持ち物の枠|持ち物がいっぱい/.test(d.text)), '日記に往復・枠が出ない');
    assert.ok(L.level >= 1 && L.xpNext > L.xpBase);
  }
  fs.rmSync(dir, { recursive: true, force: true });
});

// ---------- 関係・プロフィール ----------
const SO = require('../tools/social');
t('プロフィールのコメントの読み取り', () => {
  const ok1 = { 'プロフ INFP 0512': ['INFP', '05-12'], 'ﾌﾟﾛﾌ infp 5/12': ['INFP', '05-12'], 'プロフ　ENTJ 12-03 です': ['ENTJ', '12-03'], 'プロフ ISFJ 2月29日': ['ISFJ', '02-29'] };
  for (const [k, [m, b]] of Object.entries(ok1)) { const p = SO.parseProfile(k); assert.ok(p, k); assert.strictEqual(p.mbti, m, k); assert.strictEqual(p.birthday, b, k); }
  for (const bad of ['プロフ XXXX 0512', 'プロフ INFP 1332', 'INFP 0512', 'プロフ INFP 02-30', 'プロフ INFP 19990512']) assert.strictEqual(SO.parseProfile(bad), null, bad);
});
t('プロフィールは from.id で 1 人 1 つ（あとのコメントが勝つ・id なしは使わない）', () => {
  const cs = [
    { text: 'プロフ INFP 0512', timestamp: '2026-11-02T01:00:00Z', from: { id: '1', username: 'a' } },
    { text: 'プロフ ENFP 0513', timestamp: '2026-11-03T01:00:00Z', from: { id: '1', username: 'a' } },
    { text: 'プロフ ISTJ 0101', timestamp: '2026-11-03T02:00:00Z', from: { username: 'nobody' } },
  ];
  const r = SO.profilesFrom(cs);
  assert.deepStrictEqual(r, [{ igId: '1', mbti: 'ENFP', birthday: '05-13' }]);
});
t('相性と関係の種類', () => {
  assert.ok(SO.compat({ key: 'a', mbti: 'INFP' }, { key: 'b', mbti: 'ENFP' }) > SO.compat({ key: 'a', mbti: 'INFP' }, { key: 'b', mbti: 'ESTJ' }));
  assert.strictEqual(SO.kindOf({ s: 50, w: 0, family: 0 }), 'best');
  assert.strictEqual(SO.kindOf({ s: 50, w: 0, family: 6 }), 'family');
  assert.strictEqual(SO.kindOf({ s: 5, w: 6, family: 0, rival: true }), 'rival');
  assert.strictEqual(SO.viewOf({ s: 25, family: 0, crush: 'a' }, 'a'), 'crush');
  assert.strictEqual(SO.viewOf({ s: 25, family: 0, crush: 'a' }, 'b'), 'friend');
});
t('sim の関係・会話・誕生日（同じ種なら同じ結果、年は持たない）', () => {
  const runOnce = () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'town-soc-'));
    fs.copyFileSync(path.join(ROOT, 'data', 'config.json'), path.join(dir, 'config.json'));
    const env = { ...process.env, TOWN_DATA: dir };
    execFileSync(process.execPath, [path.join(ROOT, 'tools/init.js'), '--demo'], { env });
    execFileSync(process.execPath, [path.join(ROOT, 'tools/sim.js'), '--demo', '--days', '30'], { env });
    const r = { social: fs.readFileSync(path.join(dir, 'social.json'), 'utf8'), vs: JSON.parse(fs.readFileSync(path.join(dir, 'villagers.json'), 'utf8')), hist: JSON.parse(fs.readFileSync(path.join(dir, 'history.json'), 'utf8')) };
    fs.rmSync(dir, { recursive: true, force: true });
    return r;
  };
  const a = runOnce(), b = runOnce();
  assert.strictEqual(a.social, b.social);
  const soc = JSON.parse(a.social);
  assert.ok(soc.talks.length > 20);
  for (const tk of soc.talks) { assert.ok(tk.lines.length >= 2 && tk.lines.length <= 3); for (const [w, s] of tk.lines) { assert.ok(w === tk.a || w === tk.b); assert.ok(s.length <= 16, s); } }
  // 1 日に同じ人が 2 回話さない
  const perDay = {};
  for (const tk of soc.talks) { const s = perDay[tk.day] || (perDay[tk.day] = new Set()); assert.ok(!s.has(tk.a) && !s.has(tk.b)); s.add(tk.a); s.add(tk.b); }
  assert.ok(a.hist.some((h) => h.type === 'social'));
  for (const v of a.vs) if (v.birthday) assert.ok(/^\d{2}-\d{2}$/.test(v.birthday), '月日だけ');
  // 見本では、名前から決めた誕生日（autoBirthday）のあとにプロフィールで誕生日が変わることがある（profileDay）。変わる前の誕生日会は、今の誕生日とは比べない（始める日しだいで落ちていた）
  for (const h of a.hist.filter((x) => x.type === 'birthday')) { const v = a.vs.find((x) => x.key === h.who[0]); if (v.profileDay != null && v.profileDay > h.day) continue; assert.strictEqual(v.birthday, h.date.slice(5)); }
});

const PF = require('../js/profile-fields.js');
const PR = require('../tools/profiles');
const FIELDS = liveCfg().profileFields;
t('プロフィールの項目：確かめ・悪い言葉・文字数', () => {
  for (const w of ['カステラ', 'ちょっとばかり', 'くずもち', 'らーめん']) assert.ok(!PF.badWord(w), w);
  for (const w of ['バーカ', '死ね', 'し ね', 'ｸｿ', '馬鹿']) assert.ok(PF.badWord(w), w);
  const r = PF.validate(FIELDS, { mbti: 'INFP', birthday: '5-2', food: 'カレー', color: '#AABBCC', hobby: 'https://x.example', message: 'あ'.repeat(60), wantJob: '採掘' });
  assert.strictEqual(r.ok.birthday, '05-02');
  assert.strictEqual(r.ok.color, '#aabbcc');
  assert.ok(r.errors.hobby, 'URL はだめ');
  assert.ok(r.errors.message, 'ひとことは選ぶ一覧（js/choices.json）の文だけ');
  assert.strictEqual(r.ok.food, 'カレー', '一覧の食べ物は通る');
  const fr = PF.validate(FIELDS, { food: '市長になりたい', hobby: '釣り', message: 'よろしくね' });
  assert.ok(fr.errors.food, '一覧にない食べ物（自由記入）はだめ');
  assert.strictEqual(fr.ok.hobby, '釣り'); assert.strictEqual(fr.ok.message, 'よろしくね');
  const bad = PF.validate(FIELDS, { mbti: 'ABCD', birthday: '2-30', wantJob: '勇者', color: 'red' });
  assert.deepStrictEqual(Object.keys(bad.errors).sort(), ['birthday', 'color', 'mbti', 'wantJob']);
});
t('つなぐコード：読み取りと from.id', () => {
  assert.strictEqual(PR.parseLink('つなぐ 7K3Q'), '7K3Q');
  assert.strictEqual(PR.parseLink('つなぐ７ｋ３ｑ'), '7K3Q');
  assert.strictEqual(PR.parseLink('つなぐ 7K3B'), null, '使わない字');
  assert.strictEqual(PR.parseLink('つなぐ 7K3QX'), null, '長すぎ');
  const L = PR.linksFrom([{ text: 'つなぐ 7K3Q', from: { id: '11' }, timestamp: '2026-01-01T00:00:00Z' }, { text: 'つなぐ AC4D', timestamp: '2026-01-01T00:00:00Z' }]);
  assert.deepStrictEqual(L, [{ code: '7K3Q', igId: '11' }]);
});
t('プロフィールの反映：悪い値は弾き、メールなど知らない項目は入れない', () => {
  const vs = [{ key: 'a' }, { key: 'b' }];
  const { report, priv } = PR.applyProfiles(vs, { a: { mbti: 'ENTJ', birthday: '12-24', food: 'くそまずい', color: '#112233', email: 'x@example.com' }, zz: { mbti: 'INFP' } }, { a: { secret: 1 } }, FIELDS);
  assert.strictEqual(vs[0].mbti, 'ENTJ');
  assert.strictEqual(vs[0].birthday, '12-24');
  assert.deepStrictEqual(vs[0].profile, { color: '#112233' });
  assert.ok(report.rejected.some((r) => r.field === 'food'));
  assert.ok(!JSON.stringify(vs).includes('example.com'));
  assert.deepStrictEqual(priv, {});
  assert.strictEqual(vs[1].profile, undefined);
});

t('本番の 0 日目：村人 0・建物 0 で、コメントがなくても何日進めても壊れない', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'town-empty-'));
  fs.copyFileSync(path.join(ROOT, 'data', 'config.json'), path.join(dir, 'config.json'));
  const env = { ...process.env, TOWN_DATA: dir };
  const node = (f, ...a) => execFileSync(process.execPath, [path.join(ROOT, f), ...a], { env, encoding: 'utf8' });
  node('tools/init.js');
  const rd = (f) => (f === 'world.json' ? STORE.readWorld(dir) : f === 'life.json' ? STORE.readLife(dir) : JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')));
  assert.strictEqual(rd('villagers.json').length, 0);
  assert.strictEqual(rd('world.json').buildings.length, 0);
  assert.ok(rd('world.json').trees.length > 50 && rd('world.json').rocks.length > 5);
  const empty = path.join(dir, 'inbox.json');
  fs.writeFileSync(empty, JSON.stringify({ followers: 0, joinComments: [], voteComments: null }));
  node('tools/sim.js', '--inbox', empty, '--days', '3');
  assert.strictEqual(rd('villagers.json').length, 0);
  assert.strictEqual(rd('world.json').buildings.length, 0);
  // 最初に「参加したい」と書いた人が最初の村人になる
  fs.writeFileSync(empty, JSON.stringify({ followers: 1, joinComments: [{ id: 'c1', text: '参加したい！', timestamp: '2026-11-04T00:00:00Z', from: { id: '77', username: 'first_one' } }], voteComments: null }));
  node('tools/sim.js', '--inbox', empty);
  const vs = rd('villagers.json');
  assert.strictEqual(vs.length, 1);
  assert.strictEqual(vs[0].name, 'first_one');
});
t('夜：敵は来ても村人は死なない・ケガは次の日だけ休む・守りが強いほど来る数が減る', () => {
  const NI = require('../tools/night');
  const config = liveCfg();
  const mk = (n) => Array.from({ length: n }, (_, i) => ({ key: 'v' + i, display: 'v' + i }));
  const run = (buildings) => {
    let sum = 0, nights = 0;
    for (let d = 2; d < 80; d++) {
      const active = mk(6), life = {}; for (const v of active) life[v.key] = { diary: [{ day: d, text: '' }], home: 'h' };
      const state = { res: { food: 20 }, night: null };
      const world = { buildings, fields: [{ id: 'f0', stage: 2 }] };
      const n = NI.stepNight({ day: d, seed: 'test', active, life, world, state, config, hist: () => {} });
      assert.strictEqual(active.length, 6); // だれも減らない
      for (const k of n.hurt) assert.strictEqual(life[k].hurt, d + 1);
      sum += n.count; nights++;
    }
    return sum / nights;
  };
  const none = run([]), strong = run([{ type: 'wall' }, { type: 'fence' }, { type: 'watch' }, { type: 'lamps' }]);
  assert.ok(strong < none * 0.6, `守りなし ${none.toFixed(2)} / 守りあり ${strong.toFixed(2)}`);
  assert.strictEqual(NI.stepNight({ day: 1, seed: 'x', active: mk(3), life: {}, world: { buildings: [] }, state: {}, config, hist: () => {} }), null, '1 日目の夜はまだ来ない');
});
t('夜：sim.js で履歴に残り、ケガをした人は次の日「休み」になる', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'town-night-'));
  const cfgN = liveCfg();
  cfgN.enemies = { ...(cfgN.enemies || {}), enabled: true }; // ふだんは止めてある。コードは残っているので、出す設定で確かめる
  fs.writeFileSync(path.join(dir, 'config.json'), JSON.stringify(cfgN));
  const env = { ...process.env, TOWN_DATA: dir };
  const node = (f, ...a) => execFileSync(process.execPath, [path.join(ROOT, f), ...a], { env, encoding: 'utf8' });
  node('tools/init.js', '--demo'); node('tools/sim.js', '--demo', '--days', '30');
  const rd = (f) => (f === 'world.json' ? STORE.readWorld(dir) : f === 'life.json' ? STORE.readLife(dir) : JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')));
  const h = rd('history.json').filter((x) => x.type === 'night');
  assert.ok(h.length >= 5, '夜のできごとが履歴にある');
  assert.ok(h.every((x) => /日目の夜、/.test(x.text)));
  assert.strictEqual(rd('villagers.json').length, 20);
  const life = rd('life.json');
  for (const k in life) for (const d of life[k].diary) if (/ケガで、今日は家で休んだ/.test(d.text)) assert.ok(life[k].diary.some((e) => e.day === d.day - 1 && /ケガをした|たおれた/.test(e.text)), 'ケガの次の日だけ休む');
  // 戦い：倒した数・経験値・落とし物・記録
  const killers = Object.values(life).filter((l) => l.kills && l.kills.total > 0);
  assert.ok(killers.length > 0, '敵を倒した見張りがいる');
  assert.ok(killers.every((l) => l.kills.total === ['zombie', 'skeleton', 'spider'].reduce((a, t) => a + (l.kills[t] || 0), 0)), '倒した数の合計が合う');
  assert.ok(h.some((x) => /を \d+ 体倒した/.test(x.text)), '町の歴史に「〇〇を n 体倒した」');
  assert.ok(Object.values(life).some((l) => l.diary.some((d) => /倒した。/.test(d.text))), '日記に倒した数');
  const st = rd('state.json');
  assert.ok(st.night === null || st.night.quiet || (st.night.fight && Array.isArray(st.night.fight.log)), '夜の戦いの記録（町の画面で数字を出す元）');
  assert.ok(rd('history.json').some((x) => /落とし物/.test(x.text)), '落とし物をチェストに入れた記録');
  assert.ok(!h.some((x) => /逃げ|追い払/.test(x.text)), '敵は逃げない');
  // 建てる段取り：部品を作る → 建て始める（土台）→ 壁・屋根 → できあがり
  const hAll = rd('history.json');
  assert.ok(hAll.some((x) => x.type === 'first' && /建てる部品/.test(x.text)), 'はじめて部品を作った記録');
  assert.ok(hAll.some((x) => x.type === 'build_start' && /まず土台から/.test(x.text)), '建て始めた記録');
  assert.ok(hAll.some((x) => x.type === 'build_stage' && /土台ができた/.test(x.text)), '土台ができた記録');
  const iS = hAll.findIndex((x) => x.type === 'build_start'), iB = hAll.findIndex((x, i) => i > iS && x.type === 'build');
  assert.ok(iS >= 0 && iB > iS, '建て始めてから、あとでできあがる');
  assert.ok(h.some((x) => /守りきった|みんなたおれた/.test(x.text)), '守りきったか、見張りが全員たおれたかが残る');
  // 同じ種なら同じ結果
  const dir2 = fs.mkdtempSync(path.join(os.tmpdir(), 'town-night2-'));
  fs.writeFileSync(path.join(dir2, 'config.json'), JSON.stringify(cfgN));
  const env2 = { ...process.env, TOWN_DATA: dir2 };
  for (const a of [['tools/init.js', '--demo'], ['tools/sim.js', '--demo', '--days', '30']]) execFileSync(process.execPath, [path.join(ROOT, a[0]), ...a.slice(1)], { env: env2, encoding: 'utf8' });
  assert.deepStrictEqual(JSON.parse(fs.readFileSync(path.join(dir2, 'state.json'), 'utf8')).night, st.night, '同じ種で同じ夜の戦い');
});
t('戦い：攻撃力は装備で決まる・クリティカルは良い装備ほど少し出やすい・同じ乱数で同じ結果・落とし物・バッジの段', () => {
  const CB = require('../js/combat.js');
  const config = liveCfg(), C = config.combat;
  const ws = [null, 'stone_pickaxe', 'wood_sword', 'stone_sword', 'iron_sword'];
  for (let i = 1; i < ws.length; i++) {
    assert.ok(CB.attackOf(ws[i], C) > CB.attackOf(ws[i - 1], C), `攻撃力 ${ws[i - 1]} < ${ws[i]}`);
    assert.ok(CB.critChance(ws[i], C) > CB.critChance(ws[i - 1], C), `クリティカル ${ws[i - 1]} < ${ws[i]}`);
  }
  assert.strictEqual(CB.weaponKind('torch'), 'tool');
  const mobs = [{ type: 'zombie' }, { type: 'skeleton' }, { type: 'spider' }];
  const run = (w, seed) => CB.fightNight({ mobs, guards: [{ key: 'a', weapon: w, shield: true }, { key: 'b', weapon: w, shield: false }], C, rng: CB.seededRng(seed) });
  assert.deepStrictEqual(run('stone_sword', 's1'), run('stone_sword', 's1'), '同じ乱数なら同じ結果');
  let kHand = 0, kIron = 0, crit = 0, hits = 0;
  for (let i = 0; i < 300; i++) {
    kHand += run(null, 'k' + i).mobs.filter((m) => m.fate === 'killed').length;
    const F = run('iron_sword', 'k' + i); kIron += F.mobs.filter((m) => m.fate === 'killed').length;
    for (const e of F.log) if (e.dmg) { hits++; if (e.crit) crit++; }
    for (const m of F.mobs) assert.ok(['killed', 'raid'].includes(m.fate), '敵は逃げない：倒れるか、見張りが全員たおれて残るか');
    if (F.end === 'won') assert.ok(F.mobs.every((m) => m.fate === 'killed'), '守りきった夜は敵が全員倒れている');
    else assert.ok(F.guards.every((g) => g.down !== null), '負けた夜は見張りが全員たおれている');
    for (const g of F.guards) assert.strictEqual(g.down !== null, F.log.some((e) => e.g === g.key && e.down), 'たおれた記録が合う');
    for (const g of F.guards) if (g.down !== null) assert.ok(!F.log.some((e) => e.g === g.key && e.r > g.down), 'たおれた見張りはそのあと戦わない');
    for (const e of F.log) if (e.kill) assert.strictEqual(F.mobs[e.m].fate, 'killed');
  }
  assert.ok(kIron > kHand * 1.2, `鉄の剣の方がたくさん倒す（素手 ${kHand} / 鉄 ${kIron}）`);
  const cr = crit / hits; assert.ok(Math.abs(cr - CB.critChance('iron_sword', C)) < 0.04, `クリティカルの割合 ${cr.toFixed(3)}`);
  const d = CB.rollDrops('skeleton', C, CB.seededRng('d'));
  assert.ok(Object.keys(d).every((k) => ['bone', 'arrow'].includes(k)), 'スケルトンは骨と矢');
  for (const k of ['rotten_flesh', 'bone', 'arrow', 'string', 'bone_meal', 'bow']) {
    assert.ok(config.items[k] && config.items[k].name, `${k} の名前`);
    assert.ok(fs.existsSync(path.join(ROOT, 'icons', k + '.png')), `${k} のアイコン`);
  }
  const T = config.badges.list.guard.tiers;
  assert.deepStrictEqual([9, 10, 99, 100, 500, 999, 1000].map((n) => CB.badgeTier(n, T)), [-1, 0, 0, 1, 2, 2, 3], '見張り番バッジの段（銅・銀・金・ダイヤ）');
  for (const k of ['guard', 'repel', 'kill_zombie', 'kill_skeleton', 'kill_spider']) assert.ok(config.inventory.xp[k] > 0, `経験値 ${k}`);
});
t('バッジ：はじまりの住人と技能バッジ（銅・銀・金・ダイヤ）・数の読み方・絵がある', () => {
  const CB = require('../js/combat.js');
  const BG = liveCfg().badges;
  const L = { kills: { total: 120, zombie: 100 }, gathered: { wood: 600, stone: 10, food: 50 }, built: ['a', 'b', 'c', 'd', 'e'] };
  assert.strictEqual(CB.badgeCount(L, 'kills'), 120, 'kills は total を読む');
  assert.strictEqual(CB.badgeCount(L, 'gathered.wood'), 600);
  assert.strictEqual(CB.badgeCount(L, 'built'), 5, '配列は数');
  assert.strictEqual(CB.badgeCount(L, 'nothing.here'), 0);
  assert.deepStrictEqual(CB.badgesOf(L, { joinedDay: 1 }, BG), { founder: 0, guard: 1, lumber: 0 }); // 木こりは 100/1000/5000/10000 本（600 本は銅）・食べもの 50 はまだ・大工は 10 軒から（5 軒はまだ）
  assert.ok(!('founder' in CB.badgesOf(L, { joinedDay: BG.list.founder.founder + 1 }, BG)), 'あとから来た人ははじまりの住人ではない');
  for (const [id, B] of Object.entries(BG.list)) {
    assert.ok(B.name && B.note, id + ' の名前と説明');
    if (B.founder) { assert.ok(fs.existsSync(path.join(ROOT, 'icons', `badge_${id}.png`)), id + ' の絵'); continue; }
    if (id === 'donor') assert.strictEqual(B.tiers.length, 3, '寄贈（博物館）は 3 段'); // 寄贈できる数が限られるので銅・銀・金まで
    else assert.strictEqual(B.tiers.length, BG.tierNames.length, id + ' は 4 段');
    assert.ok(B.tiers.every((v, i) => i === 0 || v > B.tiers[i - 1]), id + ' の段は増えていく');
    B.tiers.forEach((_, i) => assert.ok(fs.existsSync(path.join(ROOT, 'icons', `badge_${id}_${i}.png`)), `${id} ${BG.tierNames[i]} の絵`));
  }
});
t('鉱石：岩の中身は種と岩の id で毎回同じ・確率は config.json・まれな物ほど少ない', () => {
  const O = require('../tools/ores');
  const config = liveCfg();
  assert.ok(config.ores && config.ores.iron > 0 && config.ores.diamond < config.ores.iron, 'config.json に ores がある');
  const rock = { id: 'r5', max: 12 };
  assert.strictEqual(O.genBlocks('machi-12', rock, config.ores), O.genBlocks('machi-12', rock, config.ores));
  assert.notStrictEqual(O.genBlocks('machi-12', rock, config.ores), O.genBlocks('machi-12', { id: 'r6', max: 12 }, config.ores));
  const cnt = { s: 0, c: 0, i: 0, g: 0, d: 0 };
  for (let k = 0; k < 3000; k++) for (const ch of O.genBlocks('t', { id: 'r' + k, max: 10 }, config.ores)) cnt[ch]++;
  assert.ok(cnt.s > cnt.c && cnt.c > cnt.g && cnt.i > cnt.g && cnt.g > cnt.d && cnt.d > 0, JSON.stringify(cnt));
  assert.strictEqual(O.genBlocks('t', { id: 'x', max: 10 }, { coal: 0, iron: 0, gold: 0, diamond: 0 }), 'ssssssssss', '確率 0 なら石だけ');
});
t('鉱石：鉄・金・ダイヤを掘ると履歴に「〇〇が鉄鉱石を見つけた」と残り、見本の名前は「村人N」', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'town-ore-'));
  fs.copyFileSync(path.join(ROOT, 'data', 'config.json'), path.join(dir, 'config.json'));
  const env = { ...process.env, TOWN_DATA: dir };
  const node = (f, ...a) => execFileSync(process.execPath, [path.join(ROOT, f), ...a], { env, encoding: 'utf8' });
  node('tools/init.js', '--demo');
  const w0 = STORE.readWorld(dir);
  assert.ok(w0.rocks.every((r) => typeof r.blocks === 'string' && r.blocks.length === r.max), '岩ごとに中身がある');
  // 小さな島の町：森は島の岸の近くまであり、北の島にも森がある（前の広い平地は「町の外まで森が続く」だった）
  assert.ok(w0.trees.some((t) => Math.hypot(t.x, t.z) > 38 && t.z > -60) && w0.trees.some((t) => t.z < -80), '島の岸の近くまで森があり、北の島にも森がある');
  const vs = JSON.parse(fs.readFileSync(path.join(dir, 'villagers.json'), 'utf8'));
  assert.ok(vs.every((v) => /^村人\d+$/.test(v.name)), '見本の名前は実在しえない形');
  node('tools/sim.js', '--demo', '--days', '30');
  const h = JSON.parse(fs.readFileSync(path.join(dir, 'history.json'), 'utf8'));
  const finds = h.filter((x) => x.type === 'find');
  assert.ok(finds.length >= 1, '30 日で 1 回は何か見つかる');
  for (const f of finds) { assert.ok(/が(鉄鉱石|金鉱石|ダイヤ)を見つけた。$/.test(f.text), f.text); assert.ok(['iron', 'gold', 'diamond'].includes(f.item)); }
  // 2 回動かしても同じ
  const dir2 = fs.mkdtempSync(path.join(os.tmpdir(), 'town-ore2-'));
  fs.copyFileSync(path.join(ROOT, 'data', 'config.json'), path.join(dir2, 'config.json'));
  const env2 = { ...process.env, TOWN_DATA: dir2 };
  execFileSync(process.execPath, [path.join(ROOT, 'tools/init.js'), '--demo'], { env: env2 });
  execFileSync(process.execPath, [path.join(ROOT, 'tools/sim.js'), '--demo', '--days', '30'], { env: env2 });
  const h2 = JSON.parse(fs.readFileSync(path.join(dir2, 'history.json'), 'utf8'));
  assert.deepStrictEqual(h2.filter((x) => x.type === 'find').map((x) => x.text), finds.map((x) => x.text));
});
t('投票：候補は普通の村の建物だけ。時計台などの特別な建物はフォロワーが増えても自動では候補に入らない', () => {
  const config = liveCfg();
  const plain = new Set(['hut', 'house', 'well', 'storehouse', 'workbench', 'fence', 'workshop', 'watch', 'garden', 'plaza', 'shop', 'lamps', 'wall', 'inn', 'farm', 'canal', 'pen']);
  for (const b of config.firstChoices.concat(config.choicePool)) assert.ok(plain.has(b), b);
  assert.ok(config.firstChoices.includes('workbench'), '作業台は最初から選べる');
  assert.ok(!('milestones' in config), 'フォロワーの節目で候補を足す決まりはない');
  assert.ok(config.buildings.clocktower, '時計台そのものは config に残る（手で選べば建てられる）');
  // フォロワーが 1000 人になっても、候補に特別な建物は入らない
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'town-ms-'));
  fs.copyFileSync(path.join(ROOT, 'data', 'config.json'), path.join(dir, 'config.json'));
  const env = { ...process.env, TOWN_DATA: dir };
  execFileSync(process.execPath, [path.join(ROOT, 'tools/init.js'), '--seed', 'ms', '--start', '2026-11-01'], { env });
  const inbox = path.join(dir, 'inbox.json');
  fs.writeFileSync(inbox, JSON.stringify({ followers: 1000, joinComments: sample.joinComments, voteComments: null }));
  execFileSync(process.execPath, [path.join(ROOT, 'tools/sim.js'), '--inbox', inbox, '--days', '3'], { env });
  const st = JSON.parse(fs.readFileSync(path.join(dir, 'state.json'), 'utf8'));
  const offered = new Set([...(st.pool || []), ...st.votes.flatMap((v) => (v.options || []).map((o) => o.build).filter(Boolean))]);
  for (const b of offered) assert.ok(plain.has(b), '候補に特別な建物：' + b);
});

// ---------- 建物のリクエスト（tools/requests.js） ----------
const RQ = require('../tools/requests');
const RCFG = liveCfg();
t('リクエスト：いろいろな言い方を建物に読む。ただの感想・A/B/C の票は数えない', () => {
  const cases = { '図書館たててほしい': ['library'], '温泉ほしい！': ['onsen'], 'おんせん欲しいです': ['onsen'], '灯台つくって〜': ['lighthouse'], '時計台がいいな': ['clocktower'],
    '港と風車ができたらうれしい': ['port', 'windmill'], 'パン屋さんお願いします': ['bakery'], '大噴水ほしい': ['fountain'], '教会たてて': ['cathedral'] };
  for (const [s, ids] of Object.entries(cases)) assert.deepStrictEqual(RQ.parseRequest(s, RCFG).ids.sort(), ids.sort(), s);
  assert.strictEqual(RQ.parseRequest('図書館きれい', RCFG), null, '「ほしい」がなければ数えない');
  assert.deepStrictEqual(RQ.parseRequest('ジェットコースターつくって', RCFG), { ids: [], other: 'ジェットコースター' });
  const { req } = RQ.tally([{ text: 'A', from: { id: '1' } }, { text: 'Bがいい', from: { id: '2' } }], RCFG, 1);
  assert.deepStrictEqual(req.buildings, {}, 'A/B/C の票はリクエストにしない');
});
t('リクエスト：1 人 1 建物 1 回。日をまたいでも同じ人は増えない', () => {
  const c = (id, text) => ({ text, from: { id, username: 'user' + id } });
  let { req, seen } = RQ.tally([c('1', '温泉ほしい'), c('1', 'やっぱり温泉ほしい！'), c('2', 'おんせんたてて'), c('1', '図書館ほしい')], RCFG, 3);
  assert.strictEqual(req.buildings.onsen.count, 2);
  assert.strictEqual(req.buildings.library.count, 1);
  ({ req, seen } = RQ.tally([c('1', '温泉ほしい'), c('3', '温泉お願い')], RCFG, 5, req, seen));
  assert.strictEqual(req.buildings.onsen.count, 3, '次の日に同じ人が書いても増えない・新しい人は増える');
  assert.deepStrictEqual([req.buildings.onsen.firstDay, req.buildings.onsen.lastDay], [3, 5]);
  assert.strictEqual(req.buildings.onsen.name, '温泉');
});
t('リクエスト：その他はよくない言葉を捨て、20 文字まで。ユーザー名・ID は残らない', () => {
  const cs = [{ text: 'しねって書いた看板ほしい', from: { id: '11', username: 'bad_guy' } }, { text: 'くそでかい滑り台つくって', from: { id: '12', username: 'x' } },
    { text: 'あいうえおかきくけこさしすせそたちつてとなにぬねの 作って', from: { id: '13', username: 'long_name_user' } }, { text: 'https://example.com ほしい', from: { id: '14', username: 'spam' } },
    { text: '温泉ほしい', from: { id: '98765', username: 'secret_cat' } }, { text: '観覧車ほしい', username: 'only_name' }];
  const { req, seen } = RQ.tally(cs, RCFG, 2);
  const out = JSON.stringify(req) + JSON.stringify(seen);
  assert.ok(!/しね|くそ|http/.test(out), 'よくない言葉・リンクは入らない');
  assert.ok(req.other.every((o) => Array.from(o.text).length <= 20), '20 文字まで');
  assert.ok(req.other.some((o) => o.text === '観覧車'));
  for (const s of ['bad_guy', 'long_name_user', 'secret_cat', 'only_name', '98765', P.igHash('98765'), P.userHash('only_name')]) assert.ok(!out.includes(s), '残っている：' + s);
  // ファイルに書いても同じ
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'town-req-'));
  RQ.updateFiles(dir, cs, RCFG, 2);
  const files = fs.readFileSync(path.join(dir, 'requests.json'), 'utf8') + fs.readFileSync(path.join(dir, 'requests_seen.json'), 'utf8');
  for (const s of ['secret_cat', 'only_name', '98765']) assert.ok(!files.includes(s));
  assert.ok(RQ.ranking(JSON.parse(fs.readFileSync(path.join(dir, 'requests.json'), 'utf8'))).includes('温泉'));
});

// ---------- 道具作り ----------
t('道具作り：板 3＋棒 2 で木のつるはし。原木から板・棒を自動で作る。足りない時は「あと いくつ」', () => {
  const CR = require('../tools/craft');
  const config = liveCfg();
  const CC = config.crafting, IT = config.items;
  assert.deepStrictEqual(CC.recipes.wood_pickaxe.from, { planks: 3, stick: 2 });
  // 原木 2 → 板 8 → 棒に板 2 を使う → 板 3 を使って、板 3 と棒 2 が残る
  const p = CR.plan({ log: 2 }, CC.recipes.wood_pickaxe, CC);
  assert.ok(p.ok); assert.deepStrictEqual(p.store, { planks: 3, stick: 2 });
  assert.deepStrictEqual(CR.plan({ log: 1 }, CC.recipes.wood_pickaxe, CC).missing, { log: 1 });
  const m = CR.plan({ cobble: 1, stick: 2 }, CC.recipes.stone_pickaxe, CC);
  assert.ok(!m.ok); assert.strictEqual(CR.missingText(m.missing, IT), '丸石 あと 2');
  // 石の道具は作業台がいる。あれば石を選ぶ。投票で決まった道具（goal）を先に作る
  const store = { log: 4, cobble: 6 };
  assert.strictEqual(CR.choose(store, 'pickaxe', CC, { built: [] }).key, 'wood_pickaxe');
  assert.strictEqual(CR.choose(store, 'pickaxe', CC, { built: ['workbench'] }).key, 'stone_pickaxe');
  assert.strictEqual(CR.choose(store, 'pickaxe', CC, { built: ['workbench'], have: 'stone' }).key, null);
  assert.strictEqual(CR.choose({ log: 4, iron: 3, coal: 1, cobble: 3 }, 'pickaxe', CC, { built: ['workbench'], goal: 'iron_pickaxe' }).key, 'iron_pickaxe');
  // 良い道具ほど少ない回数で落ち、多く落ち、長く持つ
  const T = CC.tiers;
  assert.ok(T.hand.hits > T.wood.hits && T.wood.hits > T.stone.hits && T.stone.hits > T.iron.hits);
  assert.ok(T.wood.drop <= T.stone.drop && T.stone.drop < T.iron.drop);
  assert.ok(T.wood.durability < T.stone.durability && T.stone.durability < T.iron.durability);
});
t('道具作り：sim.js で序盤に木の道具を作り、こわれたら作り直す・同じ種なら同じ結果', () => {
  const runs = [0, 1].map(() => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'town-craft-'));
    fs.copyFileSync(path.join(ROOT, 'data', 'config.json'), path.join(dir, 'config.json'));
    const env = { ...process.env, TOWN_DATA: dir };
    execFileSync(process.execPath, [path.join(ROOT, 'tools/init.js'), '--demo'], { env });
    execFileSync(process.execPath, [path.join(ROOT, 'tools/sim.js'), '--demo', '--days', '40'], { env });
    const rd = (f) => (f === 'world.json' ? STORE.readWorld(dir) : f === 'life.json' ? STORE.readLife(dir) : JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')));
    const out = { life: rd('life.json'), state: rd('state.json'), world: rd('world.json'), hist: rd('history.json') };
    fs.rmSync(dir, { recursive: true, force: true });
    return out;
  });
  const [r] = runs;
  const key = (r) => JSON.stringify([r.life, r.world, r.state.store, r.state.decisions, r.hist.map((h) => h.text)]);
  assert.ok(key(runs[0]) === key(runs[1]), '同じ種なら同じ');
  const diary = Object.values(r.life).flatMap((L) => L.diary);
  // 最初の道具（木）は持って来るので、作るのは別の種類の道具がいる時。序盤（6 日目まで）に木の道具を作る
  assert.ok(diary.some((d) => d.day <= 6 && /チェストの材料で木の(つるはし|斧|釣りざお|くわ)を作った/.test(d.text)), '序盤に木の道具を作る');
  // 最初の道具があるので、足りない日はないこともある。あれば「あと いくつ」の形
  assert.ok(diary.filter((d) => /材料が足りない/.test(d.text)).every((d) => /材料が足りない（.+ あと \d+）/.test(d.text)), '足りない時は「あと いくつ」');
  assert.ok(diary.some((d) => /こわれた|作り直した/.test(d.text)), '道具はこわれて、作り直す');
  if (r.world.buildings.some((b) => b.type === 'workbench')) assert.ok(diary.some((d) => /石の(つるはし|斧)を作った/.test(d.text)), '作業台ができたら石の道具');
  assert.ok((r.state.store.log || 0) + (r.state.store.planks || 0) > 0, 'チェストに木がある');
  assert.ok(r.state.store.cobble > 0, 'チェストに丸石がある');
  assert.ok(r.world.buildings.length >= 3, '投票で決まった物が建つ');
  assert.ok(r.world.buildings.every((b) => b.voted || (b.auto && b.type === 'hut')), 'どの建物も投票で決まった（家が足りない時に足す小屋はのぞく）');
  // 家が足りない時に足す小屋：家の数（cap の合計）が村人より多くなるまでで、ほかの建物とは離れている
  const autoH = r.world.buildings.filter((b) => b.auto);
  for (const b of autoH) assert.ok(r.world.buildings.every((o) => o === b || Math.hypot(o.x - b.x, o.z - b.z) >= 7.5), '足した小屋はほかの建物と重ならない');
  assert.ok(!r.hist.some((h) => h.type === 'night'), '敵は止めてある（config.enemies.enabled=false）');
});

// ---------- 木と岩 ----------
t('木と岩：切った木は切り株になり、別の場所に苗木→木・掘り切った岩は何日かで戻る（日数は config.json）・地図の全体に散らばる', () => {
  const config = liveCfg();
  const RS = config.respawn;
  assert.ok(RS.stumpDays > 0 && RS.saplingDays > 0 && RS.rockDays[0] > 0, 'config.json に日数がある');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'town-regrow-'));
  fs.copyFileSync(path.join(ROOT, 'data', 'config.json'), path.join(dir, 'config.json'));
  const env = { ...process.env, TOWN_DATA: dir };
  const node = (f, ...a) => execFileSync(process.execPath, [path.join(ROOT, f), ...a], { env, encoding: 'utf8' });
  node('tools/init.js', '--demo');
  const rd = (f) => (f === 'world.json' ? STORE.readWorld(dir) : f === 'life.json' ? STORE.readLife(dir) : JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')));
  const w0 = rd('world.json');
  const near = (a) => a.filter((o) => Math.hypot(o.x, o.z) < 40).length;
  assert.ok(near(w0.trees) >= 8 && near(w0.rocks) >= 2, `町の近くにも木 ${near(w0.trees)}・岩 ${near(w0.rocks)}`);
  const quad = (a) => [[1, 1], [1, -1], [-1, 1], [-1, -1]].map(([sx, sz]) => a.filter((o) => o.x * sx > 0 && o.z * sz > 0).length);
  assert.ok(quad(w0.rocks).every((n) => n >= 3), '岩が四方にある ' + quad(w0.rocks));
  const seen = { stump: 0, sapling: 0, regrown: 0, rockGone: 0, rockBack: 0 };
  const prev = {};
  for (let d = 0; d < 20; d++) {
    node('tools/sim.js', '--demo');
    const w = rd('world.json');
    for (const t of w.trees) {
      if (t.state === 'stump') seen.stump++;
      if (t.state === 'sapling') seen.sapling++;
      if (prev[t.id] === 'sapling' && t.state === 'tree') seen.regrown++;
      prev[t.id] = t.state;
    }
    for (const r of w.rocks) {
      if (r.hp <= 0) { seen.rockGone++; assert.ok(r.back > 0, '戻る日がある'); }
      if (prev[r.id] === 0 && r.hp > 0) seen.rockBack++;
      prev[r.id] = r.hp > 0 ? 1 : 0;
    }
  }
  assert.ok(seen.stump && seen.sapling && seen.regrown, '切り株 → 苗木 → 木 ' + JSON.stringify(seen));
  assert.ok(seen.rockGone && seen.rockBack, '岩はなくなって、また出る ' + JSON.stringify(seen));
  fs.rmSync(dir, { recursive: true, force: true });
});
t('1 日目：村のまん中の草と石を整地し、チェストを置く', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'town-level-'));
  fs.copyFileSync(path.join(ROOT, 'data', 'config.json'), path.join(dir, 'config.json'));
  const env = { ...process.env, TOWN_DATA: dir };
  const node = (f, ...a) => execFileSync(process.execPath, [path.join(ROOT, f), ...a], { env, encoding: 'utf8' });
  node('tools/init.js', '--demo');
  const rd = (f) => (f === 'world.json' ? STORE.readWorld(dir) : f === 'life.json' ? STORE.readLife(dir) : JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')));
  assert.ok(rd('world.json').debris.length > 0 && !rd('world.json').square.leveled, '最初は草と石がある');
  node('tools/sim.js', '--demo');
  const w = rd('world.json'), life = rd('life.json');
  assert.ok(w.square.leveled, '1 日目に整地が終わる');
  assert.ok(Object.values(life).some((L) => L.action === 'level'), '整地する人がいる');
  assert.ok(w.chest && w.chest.day === 1, 'チェストを置く');
  fs.rmSync(dir, { recursive: true, force: true });
});
t('釣り・畑・動物：同じ種なら同じ結果・動物は減らない・はじめては歴史に残る', () => {
  const cfg = liveCfg();
  // 確率は config.json から読む（0〜1 の間・重みは正・宝物とがらくたはまれ）
  assert.ok(cfg.fishing.biteChance > 0 && cfg.fishing.biteChance <= 1);
  assert.ok(cfg.fishing.treasure.p < 0.1 && cfg.fishing.junk.p < 0.2, '宝物とがらくたはまれ');
  for (const [id, w] of [...cfg.fishing.fish, ...cfg.fishing.treasure.items, ...cfg.fishing.junk.items]) assert.ok(w > 0 && cfg.items[id], id);
  for (const k of ['wheat', 'carrot', 'potato']) assert.ok(cfg.farming.crops[k].days >= 3, k);
  const run = () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'town-farm-'));
    fs.copyFileSync(path.join(ROOT, 'data', 'config.json'), path.join(dir, 'config.json'));
    const env = { ...process.env, TOWN_DATA: dir };
    const rd = (f) => (f === 'world.json' ? STORE.readWorld(dir) : f === 'life.json' ? STORE.readLife(dir) : JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')));
    execFileSync(process.execPath, [path.join(ROOT, 'tools/init.js'), '--demo'], { env });
    const n0 = rd('world.json').animals.length;
    const counts = [];
    for (let d = 0; d < 6; d++) {
      execFileSync(process.execPath, [path.join(ROOT, 'tools/sim.js'), '--demo', '--days', '5'], { env });
      counts.push(rd('world.json').animals.length);
    }
    const out = { n0, counts, world: rd('world.json'), history: rd('history.json'), store: rd('state.json').store, state: rd('state.json') };
    fs.rmSync(dir, { recursive: true, force: true });
    return out;
  };
  const a = run(), b = run();
  assert.deepStrictEqual(a.world.animals, b.world.animals, '動物の動きが同じ');
  assert.deepStrictEqual(a.world.fields, b.world.fields, '畑が同じ');
  assert.deepStrictEqual(a.store, b.store, 'チェストの中身が同じ');
  // 動物は攻撃すると逃げる：減るのは柵の中でしとめた時だけ。ふえるのは柵の中で子が生まれた時だけ
  const births = a.history.filter((h) => /の子が生まれた/.test(h.text)).length;
  assert.ok(a.n0 >= 8 && a.world.animals.length === a.n0 + births - (a.state.hunted || 0), `動物の数 = はじめ + 生まれた - しとめた ${a.n0} ${births} ${a.state.hunted} ${a.world.animals.length}`);
  if (!a.state.hunted) assert.ok(a.counts.every((n) => n >= a.n0), '柵でしとめるまで動物は減らない');
  const firsts = a.history.filter((h) => h.type === 'first').map((h) => h.text).join('\n');
  assert.ok(/はじめて魚を釣った/.test(firsts), '初めての魚 ' + firsts);
  // 柵を建てるかは投票しだいなので、柵ができた時だけ確かめる
  const hasPen = a.world.buildings.some((b) => b.type === 'pen');
  if (hasPen) assert.ok(/はじめて.*柵の中に入れて/.test(firsts), '初めて飼った');
  assert.ok(/はじめて畑を耕して/.test(firsts) && /畑ではじめて.*とれた/.test(firsts), '初めての畑と収穫');
  // たまごは食べ物なので、食べ物が足りない日はチェストから食べられて 0 になることがある（ニワトリ 1 羽だと特に）。もらったことを記録で確かめる
  // たまごは、ニワトリを柵に入れた日と世話の日・確率しだいで、30 日のうちにもらえないことがある（町の並びが変わると柵に入れる日も変わる）。
  //   入れてから every 日の 3 回ぶん以上たったニワトリがいる時だけ、もらったことを確かめる
  const lastDay = Math.max(0, ...a.history.map((h) => h.day || 0)), CK = (liveCfg().animals.kinds || {}).chicken || {};
  const oldHen = a.world.animals.some((x) => x.pen && x.kind === 'chicken' && lastDay - (x.tamedDay || 0) >= 3 * (CK.every || 1) / Math.max(0.05, CK.p || 1));
  if (hasPen) assert.ok((/たまごをもらった/.test(firsts) || a.store.egg > 0 || !oldHen) && a.store.milk > 0 && a.store.wool > 0, 'たまご・ミルク・羊毛がたまる ' + JSON.stringify({ milk: a.store.milk, wool: a.store.wool, egg: a.store.egg, lastDay, hens: a.world.animals.filter((x) => x.pen && x.kind === 'chicken').map((x) => x.tamedDay), CK }));
  assert.ok(Object.keys(a.store).some((k) => k.startsWith('fish_')), '魚がたまる');
  assert.ok(a.world.animals.filter((x) => x.pen).length <= cfg.animals.penCap, '柵の数を超えない');
});
t('最初の道具：コメントの言葉で選ぶ・なければ人の少ない仕事・木の道具を 1 つ持つ・プロフィールは参加した日に 1 回だけ', () => {
  const cfg = liveCfg();
  const ST = cfg.startTools;
  const cases = { '参加したい ピッケル': 'pickaxe', '参加したい つるはし': 'pickaxe', '参加したい！採掘': 'pickaxe', '参加したい 斧': 'axe', '参加します 木こり': 'axe', '参加したい 釣り': 'fishing_rod', '参加したい 釣りざお': 'fishing_rod', '参加 くわ': 'hoe', '参加したい 畑やりたい': 'hoe', '参加したい': null, '参加したい 剣': null, '参加したい 釣りと畑': 'fishing_rod' };
  for (const [k, v] of Object.entries(cases)) assert.strictEqual(P.parseStartTool(k, ST), v, k);
  assert.strictEqual(P.parseStartTool('参加したい 剣', ST, { enemies: true }), 'sword', '敵が出るようになったら剣も選べる');
  for (const o of ST.options) assert.ok(cfg.items[o.item] && o.item.startsWith('wood_'), o.id);
  const regs = P.registrationsFrom([
    { text: '参加したい ピッケル', timestamp: '2026-11-02T01:00:00Z', from: { id: '9001', username: 'a' } },
    { text: '参加したい', timestamp: '2026-11-02T02:00:00Z', from: { id: '9002', username: 'b' } },
    { text: '参加したい', timestamp: '2026-11-02T03:00:00Z', from: { id: '9001', username: 'a' } },
  ], cfg.joinWord, ST);
  assert.strictEqual(regs.find((r) => r.username === 'a').startTool, 'pickaxe', 'あとの「参加したい」だけのコメントで消えない');
  assert.strictEqual(regs.find((r) => r.username === 'b').startTool, undefined);
  const vs = [];
  for (const r of regs) P.upsertVillager(vs, { ...r, joined: 'x', joinedDay: 2 }, new Set());
  assert.strictEqual(vs[0].startTool, 'pickaxe');
  // プロフィール：参加した日なら 1 回だけ変えられる。次の日や 2 回目は変わらない
  const PR = require('../tools/profiles');
  const fields = cfg.profileFields;
  assert.ok(fields.find((f) => f.id === 'startTool' && f.options.includes('つるはし') && !f.options.includes('剣')));
  let r = PR.applyProfiles(vs, { [vs[0].key]: { startTool: '釣りざお' } }, {}, fields, { day: 2, startTools: ST });
  assert.strictEqual(vs[0].startTool, 'fishing_rod');
  r = PR.applyProfiles(vs, { [vs[0].key]: { startTool: 'くわ' } }, {}, fields, { day: 2, startTools: ST });
  assert.strictEqual(vs[0].startTool, 'fishing_rod', '2 回目は変わらない');
  assert.ok(r.report.rejected.some((x) => x.field === 'startTool'));
  PR.applyProfiles(vs, { [vs[1].key]: { startTool: 'くわ' } }, {}, fields, { day: 3, startTools: ST });
  assert.strictEqual(vs[1].startTool, undefined, '次の日は変えられない');
  // sim.js：見本の町で、全員が木の道具を 1 つ持って来る・自動の分け方はかたよらない・同じ種なら同じ
  const run = () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'town-start-'));
    fs.copyFileSync(path.join(ROOT, 'data', 'config.json'), path.join(dir, 'config.json'));
    const env = { ...process.env, TOWN_DATA: dir };
    const rd = (f) => (f === 'world.json' ? STORE.readWorld(dir) : f === 'life.json' ? STORE.readLife(dir) : JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')));
    execFileSync(process.execPath, [path.join(ROOT, 'tools/init.js'), '--demo'], { env });
    execFileSync(process.execPath, [path.join(ROOT, 'tools/sim.js'), '--demo', '--days', '1'], { env });
    const out = { life: rd('life.json'), villagers: rd('villagers.json'), day: rd('state.json').day };
    fs.rmSync(dir, { recursive: true, force: true });
    return out;
  };
  const a = run(), b = run();
  const act = a.villagers.filter((v) => v.joinedDay <= a.day);
  assert.ok(act.length >= 2, '見本の村人がいる');
  const n = {};
  for (const v of act) {
    const L = a.life[v.key];
    const o = ST.options.find((x) => x.id === L.startTool);
    assert.ok(o && !o.needsEnemies, v.key + ' の最初の道具');
    assert.ok(L.inv.some((s) => s && s.item === o.item), '木の道具を持っている');
    n[o.id] = (n[o.id] || 0) + 1;
  }
  const cnt = ST.options.filter((o) => !o.needsEnemies).map((o) => n[o.id] || 0);
  assert.ok(Math.max(...cnt) - Math.min(...cnt) <= 1, '自動の分け方がかたよらない ' + JSON.stringify(n));
  assert.deepStrictEqual(Object.fromEntries(Object.entries(a.life).map(([k, L]) => [k, L.startTool])), Object.fromEntries(Object.entries(b.life).map(([k, L]) => [k, L.startTool])), '同じ種なら同じ');
});

// ---------- 切り株・建物のまわり・草の畑・動物・体力とおなか ----------
t('切り株はその場所に生えず別の場所に木が出る・建物のまわりに木と岩なし・草の畑と種・動物は種を持つ人が連れる・体力とおなか', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'town-life-'));
  const config = liveCfg();
  fs.writeFileSync(path.join(dir, 'config.json'), JSON.stringify(config));
  const env = { ...process.env, TOWN_DATA: dir };
  const node = (f, ...a) => execFileSync(process.execPath, [path.join(ROOT, f), ...a], { env, encoding: 'utf8' });
  const rd = (f) => (f === 'world.json' ? STORE.readWorld(dir) : f === 'life.json' ? STORE.readLife(dir) : JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')));
  node('tools/init.js', '--demo');
  const clearR = config.terrain.clearBlocks * 1.9 + 2.5;
  const stumpAt = [], prev = {};
  const seen = { stump: 0, dug: 0, rot: 0, newTree: 0, wild: 0, weak: 0 };
  for (let d = 0; d < 45; d++) {
    node('tools/sim.js', '--demo');
    const w = rd('world.json'), life = rd('life.json'), st = rd('state.json');
    for (const t of w.trees) {
      if (t.state === 'stump' && prev[t.id] !== 'stump') { seen.stump++; stumpAt.push(t); }
      assert.ok(!(prev[t.id] === 'stump' && (t.state === 'tree' || t.state === 'sapling')), '切り株の場所には生えない ' + t.id);
      if (t.state === 'removed' && prev[t.id] === 'stump') seen.dug++;
      if (t.born === st.day) {
        seen.newTree++;
        assert.ok(stumpAt.every((s) => Math.hypot(s.x - t.x, s.z - t.z) > 1), '新しい木は切り株と別の場所 ' + t.id);
      }
      prev[t.id] = t.state;
      if (!t.gone && (t.state === 'tree' || t.state === 'sapling')) for (const b of w.buildings) assert.ok(Math.hypot(b.x - t.x, b.z - t.z) >= clearR - 1e-6, `建物 ${b.id} のそばに木 ${t.id}`);
    }
    for (const r of w.rocks) if (r.hp > 0) for (const b of w.buildings) assert.ok(Math.hypot(b.x - r.x, b.z - r.z) >= clearR - 1e-6, `建物 ${b.id} のそばに岩 ${r.id}`);
    seen.wild = w.fields.filter((f) => f.wild).length;
    for (const a of w.animals) if (a.pen && a.tamedDay === st.day && !a.born) assert.ok(a.ledBy && life[a.ledBy] && life[a.ledBy].lure, '柵に入った動物は、種や作物を持った人が連れてきた');
    for (const [k, L] of Object.entries(life)) {
      assert.ok(L.hp >= 1 && L.hp <= 20 && L.hunger >= 0 && L.hunger <= 20, `体力とおなかは 0〜20 ${k} ${L.hp}/${L.hunger}`);
    }
  }
  const items = Object.values(rd('life.json')).reduce((m, L) => { for (const [k, n] of Object.entries(L.items || {})) m[k] = (m[k] || 0) + n; return m; }, {});
  assert.ok(seen.stump > 5 && seen.newTree > 3, '切り株ができて、別の場所に木が出た ' + JSON.stringify(seen));
  assert.ok(seen.dug > 0 && (items.stump || 0) > 0, '切り株をたたくと掘り出せて「切り株」が落ちる ' + JSON.stringify(seen) + ' ' + items.stump);
  assert.ok((items.seeds || 0) > 0, '草を摘むと種が取れる');
  assert.ok(seen.wild > 0, 'くわで草を耕して畑にした ' + JSON.stringify(seen));
  assert.ok(rd('history.json').some((h) => h.type === 'first' && /草を耕して畑/.test(h.text)), '草の畑のはじめては歴史に残る');
  fs.rmSync(dir, { recursive: true, force: true });

  // 食べ物がまったくない町：おなかが 0 になると体力が減るが、死なずに休んで戻す
  const dir2 = fs.mkdtempSync(path.join(os.tmpdir(), 'town-hunger-'));
  const c2 = JSON.parse(JSON.stringify(config)); c2.needs.eat = 0;
  fs.writeFileSync(path.join(dir2, 'config.json'), JSON.stringify(c2));
  const env2 = { ...process.env, TOWN_DATA: dir2 };
  execFileSync(process.execPath, [path.join(ROOT, 'tools/init.js'), '--demo'], { env: env2 });
  const hp = [];
  for (let d = 0; d < 14; d++) {
    execFileSync(process.execPath, [path.join(ROOT, 'tools/sim.js'), '--demo'], { env: env2 });
    const life = STORE.readLife(dir2);
    const L = Object.values(life)[0]; hp.push([L.hunger, L.hp, L.action]);
  }
  assert.ok(hp.some(([h]) => h === 0), 'おなかが 0 になる ' + JSON.stringify(hp));
  assert.ok(hp.some(([, h]) => h < 20) && hp.every(([, h]) => h >= 1), '体力が減るが 1 より下がらない ' + JSON.stringify(hp));
  assert.ok(hp.some(([, , a]) => a === 'rest'), '体力が少ないと休む ' + JSON.stringify(hp));
  fs.rmSync(dir2, { recursive: true, force: true });
});

t('見た目：同じシードと体の種類なら同じスキン・プロフィールの「見た目」は 体:シード だけ通す・引き直しは体を変えた時に 1 回だけ（2 回目と開き直し後は断る）', () => {
  const PF = require('../js/profile-fields.js');
  const f = { id: 'look', type: 'skin', public: true };
  assert.strictEqual(PF.check(f, 'female:123').value, 'female:123');
  for (const bad of ['girl:1', 'male:', 'male:-1', 'male:1e5', 'none:99999999999', '<b>']) assert.ok(PF.check(f, bad).error, bad);
  const out = execFileSync(process.execPath, ['--input-type=module', '-e', `import { makeSkin } from ${JSON.stringify(require('url').pathToFileURL(path.join(ROOT, 'js/skingen.js')).href)};
    const a = makeSkin(42, 'female'), b = makeSkin(42, 'female'), c = makeSkin(42, 'male'), n = makeSkin(43, 'female');
    const same = (x, y) => x.px.every((v, i) => v === y.px[i]);
    console.log(JSON.stringify({ same: same(a, b), diffBody: !same(a, c), diffSeed: !same(a, n), slimF: a.slim, size: a.px.length }));`], { encoding: 'utf8' });
  const r = JSON.parse(out.trim().split('\n').pop());
  assert.ok(r.same && r.diffBody && r.diffSeed && r.size === 64 * 64 * 4, JSON.stringify(r));
  const PR = require('../tools/profiles.js');
  // 最初のスキンは参加した時の番号（none:skin）。体の種類だけ変えるのはいつでも通る
  const vs = [{ key: 'k1', joinedDay: 1, skin: 12 }];
  let r1 = PR.applyProfiles(vs, { k1: { look: 'male:12:0' } }, {}, [f], { day: 1 });
  assert.deepStrictEqual(vs[0].look, { body: 'male', seed: 12 }); assert.ok(!vs[0].lookRerolls && !r1.report.rejected.length);
  // 体の種類を変えて引き直す：1 回目は通る
  r1 = PR.applyProfiles(vs, { k1: { look: 'female:77:1' } }, {}, [f], { day: 2 });
  assert.deepStrictEqual(vs[0].look, { body: 'female', seed: 77 }); assert.strictEqual(vs[0].lookRerolls, 1); assert.ok(!r1.report.rejected.length);
  // 同じ保存のままの次の日は、変化なしで通る
  r1 = PR.applyProfiles(vs, { k1: { look: 'female:77:1' } }, {}, [f], { day: 3 });
  assert.ok(!r1.report.rejected.length && vs[0].lookRerolls === 1);
  // 2 回目は断る（体の種類を変えても、保存の回数を 0 に書きかえても）
  r1 = PR.applyProfiles(vs, { k1: { look: 'male:999:0' } }, {}, [f], { day: 4 });
  assert.deepStrictEqual(vs[0].look, { body: 'female', seed: 77 }); assert.ok(r1.report.rejected.some((x) => x.field === 'look'));
  // 開き直した（villagers.json を読み直した）あとも断る
  const again = JSON.parse(JSON.stringify(vs));
  r1 = PR.applyProfiles(again, { k1: { look: 'none:5:1' } }, {}, [f], { day: 5 });
  assert.ok(r1.report.rejected.some((x) => x.field === 'look') && again[0].look.seed === 77);
  // 体の種類を変えずにシードだけ変えるのは断る
  const vs2 = [{ key: 'k2', joinedDay: 1, skin: 3 }];
  r1 = PR.applyProfiles(vs2, { k2: { look: 'none:44:1' } }, {}, [f], { day: 1 });
  assert.ok(r1.report.rejected.length && !vs2[0].look);
  // 画面の決まり：体の種類を変えた時だけ 1 回。保存したプロフィールに 1 が残っていれば、開き直しても押せない
  assert.strictEqual(PF.rerollAllowed({ used: 0, bodyChanged: false }), false);
  assert.strictEqual(PF.rerollAllowed({ used: 0, bodyChanged: true }), true);
  assert.strictEqual(PF.rerollAllowed({ used: 1, bodyChanged: true }), false);
  const reopened = PF.parseLookValue('female:77:1');
  assert.strictEqual(PF.rerollAllowed({ used: reopened.used, bodyChanged: true }), false);
});

t('体型：normal と chibi だけ通す・何度でも変えられる（見た目の引き直しの回数とは別）・villagers の body とプロフィールに入る', () => {
  const PF = require('../js/profile-fields.js'), PR = require('../tools/profiles.js');
  const cfg = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/config.json'), 'utf8'));
  const fields = cfg.profileFields.filter((f) => f.id === 'look' || f.id === 'body');
  const fb = fields.find((f) => f.id === 'body');
  assert.ok(fb && fb.type === 'shape' && fb.public);
  assert.strictEqual(PF.check(fb, 'chibi').value, 'chibi');
  for (const bad of ['big', 'CHIBI', '<b>', 1]) assert.ok(PF.check(fb, bad).error, String(bad));
  const vs = [{ key: 'k1', joinedDay: 1, skin: 7, lookRerolls: 1, look: { body: 'female', seed: 9 } }];
  for (const [d, b] of [[2, 'chibi'], [3, 'normal'], [4, 'chibi'], [5, 'chibi']]) {
    const r = PR.applyProfiles(vs, { k1: { look: 'female:9:1', body: b } }, {}, fields, { day: d });
    assert.ok(!r.report.rejected.length, JSON.stringify(r.report));
    assert.strictEqual(vs[0].body, b); assert.strictEqual(vs[0].profile.body, b);
  }
  assert.strictEqual(vs[0].lookRerolls, 1); // 引き直しの回数は増えない
  assert.deepStrictEqual(vs[0].look, { body: 'female', seed: 9 });
});

// ---------- 投稿ツール（tools/poster）のブラウザを使わない部分 ----------
t('投稿ツール：引数の読み取り（既定は非公開・まちがいは断る）', () => {
  const PL = require('../tools/poster/lib.js');
  let r = PL.parseArgs(['youtube', 'a.mp4', 'c.txt', '--title', 'たいとる']);
  assert.deepStrictEqual(r, { cmd: 'youtube', args: ['a.mp4', 'c.txt'], flags: { dryRun: false, title: 'たいとる', visibility: 'private' } });
  r = PL.parseArgs(['youtube', 'a.mp4', 'c.txt', '--visibility=Unlisted', '--dry-run']);
  assert.strictEqual(r.flags.visibility, 'unlisted'); assert.strictEqual(r.flags.dryRun, true);
  assert.strictEqual(PL.parseArgs(['instagram', 'a.mp4', 'c.txt', '--dry-run']).flags.dryRun, true);
  assert.strictEqual(PL.parseArgs(['comments', 'https://www.instagram.com/p/AbC_12-x/', '--out', 'x.json']).flags.out, 'x.json');
  assert.strictEqual(PL.parseArgs(['comments', 'https://www.instagram.com/reel/AbC123/?igsh=1']).cmd, 'comments');
  assert.deepStrictEqual(PL.parseArgs(['dm', '@Hanako.Town', 'm.txt']).args, ['hanako.town', 'm.txt']);
  assert.deepStrictEqual(PL.parseArgs(['login']).args, []);
  for (const bad of [[], ['tweet'], ['youtube', 'a.mp4'], ['youtube', 'a.mp4', 'c.txt', '--visibility', 'secret'], ['youtube', 'a.mp4', 'c.txt', '--title'],
    ['instagram', 'a.mp4', 'c.txt', '--title', 'x'], ['comments', 'https://example.com/p/x'], ['comments', 'u', '--dry-run'], ['dm', 'bad name!', 'm.txt'], ['login', '--zzz']]) {
    assert.throws(() => PL.parseArgs(bad), Error, JSON.stringify(bad));
  }
  const y = PL.youtubeText('1行目の説明 <b>\n2行目', '');
  assert.strictEqual(y.title, '1行目の説明 ＜b＞'); assert.ok(!/[<>]/.test(y.description));
  assert.strictEqual([...PL.youtubeText('x', 'あ'.repeat(150)).title].length, 100);
  assert.throws(() => PL.youtubeText('  \n ', ''));
  assert.strictEqual(PL.isUploadDone('アップロード中… 45%'), false);
  assert.strictEqual(PL.isUploadDone('アップロード完了 ... 処理しています'), true);
  assert.strictEqual(PL.isUploadDone('Checks complete. No issues found.'), true);
  assert.strictEqual(PL.isUploadDone(''), false);
});
t('投稿ツール：DM は 1 日 20 件まで・40〜90 秒あける・同じ人に 2 回送らない', () => {
  const PL = require('../tools/poster/lib.js');
  const t0 = Date.parse('2026-11-25T01:00:00Z'); // 日本時間 10 時
  const log = PL.loadDmLog('');
  assert.deepStrictEqual(PL.dmCheck(log, 'a', t0), { ok: true, waitMs: 0, today: 0 });
  PL.dmRecord(log, '@A', t0, () => 0);
  assert.strictEqual(PL.dmCheck(log, 'a', t0 + 999e3).ok, false, '同じ人（大文字・@ ちがい）は断る');
  assert.strictEqual(PL.dmCheck(log, 'b', t0 + 10e3).waitMs, 30e3, '最短 40 秒あける');
  assert.strictEqual(PL.dmCheck(log, 'b', t0 + 41e3).waitMs, 0);
  for (const r of [() => 0, () => 0.5, () => 0.999999]) { const w = PL.randomWaitMs(r); assert.ok(w >= 40e3 && w <= 90e3, String(w)); }
  for (let i = 1; i < 20; i++) PL.dmRecord(log, 'u' + i, t0 + i * 100e3);
  const late = t0 + 20 * 100e3;
  assert.ok(!PL.dmCheck(log, 'zz', late).ok && /20/.test(PL.dmCheck(log, 'zz', late).reason), '21 件目は断る');
  assert.ok(PL.dmCheck(log, 'zz', Date.parse('2026-11-25T15:30:00Z')).ok, '日本時間で次の日になれば送れる');
  const again = PL.loadDmLog(JSON.stringify(log));
  assert.strictEqual(again.sent.length, 20); assert.strictEqual(again.nextAt, log.nextAt);
});
t('投稿ツール：画面から読んだコメントを registrationsFrom の形にする', () => {
  const PL = require('../tools/poster/lib.js');
  const raw = [
    { username: 'owner', text: '参加したい人はコメントしてね', time: '2026-11-01T09:00:00.000Z', isCaption: true },
    { username: 'Taro_Pan', text: ' 参加したい ピッケル ', time: '2026-11-01T12:00:00.000Z' },
    { username: 'new_hanako', text: '参加したいです！', time: '2026-11-01T10:00:00.000Z' },
    { username: 'new_hanako', text: '参加したいです！', time: '2026-11-01T10:00:00.000Z' }, // 2 回読んだもの
    { username: 'x', text: '', time: '2026-11-01T10:00:00.000Z' },
  ];
  const c = PL.shapeComments(raw, Date.parse('2026-11-02T00:00:00Z'));
  assert.strictEqual(c.length, 2);
  assert.deepStrictEqual(c.map((x) => x.username), ['new_hanako', 'taro_pan'], '古い順・名前は小文字');
  assert.deepStrictEqual(c[1].from, { id: 'taro_pan', username: 'taro_pan' });
  assert.strictEqual(c[1].text, '参加したい ピッケル'); assert.strictEqual(c[1].time, c[1].timestamp);
  assert.ok(/^web_[0-9a-f]{12}$/.test(c[0].id));
  assert.strictEqual(PL.shapeComments([{ username: 'n', text: 'a', time: 'きのう' }], 0)[0].time, '1970-01-01T00:00:00.000Z');
  const cfg = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/config.json'), 'utf8'));
  const regs = P.registrationsFrom(c, cfg.joinWord, cfg.startTools);
  assert.strictEqual(regs.length, 2);
  assert.deepStrictEqual(regs.map((r) => [r.igId, r.username]), [['new_hanako', 'new_hanako'], ['taro_pan', 'taro_pan']]);
});

// ---------- 1 日 24 時間の行動 ----------
const HR = require('../js/hours.js');
const HC = liveCfg().hours;
const hourRun = (() => {
  let memo = null;
  return () => {
    if (memo) return memo;
    const one = () => {
      const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'town-hours-'));
      fs.copyFileSync(path.join(ROOT, 'data', 'config.json'), path.join(dir, 'config.json'));
      const env = { ...process.env, TOWN_DATA: dir };
      execFileSync(process.execPath, [path.join(ROOT, 'tools/init.js'), '--demo'], { env });
      execFileSync(process.execPath, [path.join(ROOT, 'tools/sim.js'), '--demo', '--days', '3'], { env });
      const life = STORE.readLife(dir), vs = JSON.parse(fs.readFileSync(path.join(dir, 'villagers.json'), 'utf8'));
      const world = STORE.readWorld(dir), FAR = JSON.parse(fs.readFileSync(path.join(dir, 'config.json'), 'utf8')).hours.far;
      fs.rmSync(dir, { recursive: true, force: true });
      return { life, vs, world, FAR };
    };
    memo = [one(), one()];
    return memo;
  };
})();
t('24 時間：村人はみんな 1 日 24 個の行動を持つ（L.action も残る）', () => {
  const { life, vs } = hourRun()[0];
  const act = vs.filter((v) => life[v.key] && life[v.key].hours);
  assert.ok(act.length >= 5, '行動のある村人 ' + act.length);
  for (const v of act) {
    const arr = HR.decodeHours(life[v.key].hours);
    assert.strictEqual(arr.length, 24, v.key + ' ' + life[v.key].hours);
    assert.ok(arr.every((c) => HR.parseCode(c).action), '知らない記号 ' + life[v.key].hours);
    assert.ok(life[v.key].action, 'その日のおもな行動 L.action');
    assert.strictEqual(HR.encodeHours(arr), life[v.key].hours, 'まとめ直しても同じ');
  }
});
t('持ち物の並び：持っている物だけ・同じ物は 1 つ・あいた枠は出さない・道具は耐久つき', () => {
  const INV = require('../js/invslots.js');
  const cfg = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'data', 'config.json'), 'utf8'));
  const L = { slots: 6, inv: [{ item: 'wood_axe', dur: 30, max: 60 }, null, { item: 'log', n: 12 }, { item: 'log', n: 5 }, null, null] };
  const h = INV.slotsHtml(L, cfg);
  assert.strictEqual((h.match(/class="islot"/g) || []).length, 2, '2 種類だけ');
  assert.ok(!h.includes('vacant') && h.includes('class="dur"') && h.includes('>17<'), '耐久と個数');
  assert.ok(INV.slotsHtml({ inv: [] }, cfg).includes('まだ何も'));
});
t('自分の持ち物は、次の日の更新でチェストに入らない（仕事で集めた物だけ入る）', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'town-own-'));
  fs.copyFileSync(path.join(ROOT, 'data', 'config.json'), path.join(dir, 'config.json'));
  const env = { ...process.env, TOWN_DATA: dir };
  execFileSync(process.execPath, [path.join(ROOT, 'tools/init.js'), '--demo'], { env });
  const run = (n) => execFileSync(process.execPath, [path.join(ROOT, 'tools/sim.js'), '--demo', '--days', String(n)], { env });
  run(2);
  const life = STORE.readLife(dir), k = Object.keys(life)[0];
  life[k].inv.push({ item: 'treasure_box', n: 2 }, { item: 'fish_tai', n: 3 });
  STORE.writeLife(dir, life);
  run(1);
  const L = STORE.readLife(dir)[k], n = (it) => L.inv.reduce((a, s) => a + (s && s.item === it ? s.n : 0), 0);
  assert.strictEqual(n('treasure_box'), 2); assert.strictEqual(n('fish_tai'), 3);
  fs.rmSync(dir, { recursive: true, force: true });
});
t('畑の水やり：晴れ・くもりの日は農家が畑に水をやり（wf: の行動・f.wet＝その日）、雨の日はやらない', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'town-water-'));
  try {
    fs.copyFileSync(path.join(ROOT, 'data', 'config.json'), path.join(dir, 'config.json'));
    const env = { ...process.env, TOWN_DATA: dir };
    execFileSync(process.execPath, [path.join(ROOT, 'tools/init.js'), '--demo'], { env });
    let dryDays = 0, wetDays = 0, rainDays = 0;
    for (let i = 0; i < 8; i++) {
      execFileSync(process.execPath, [path.join(ROOT, 'tools/sim.js'), '--demo', '--days', '1'], { env });
      const st = JSON.parse(fs.readFileSync(path.join(dir, 'state.json'), 'utf8')), w = STORE.readWorld(dir), life = STORE.readLife(dir);
      const codes = Object.values(life).flatMap((L) => HR.decodeHours(L && L.hours)).filter((c) => /^wf:/.test(c));
      const wet = (w.fields || []).filter((f) => f.wet === st.day);
      const H = JSON.parse(fs.readFileSync(path.join(dir, 'config.json'), 'utf8')).hours;
      for (const L of Object.values(life)) HR.decodeHours(L && L.hours).forEach((c, h) => { if (/^wf:/.test(c)) assert.ok(!HR.isNight(h, H), '夜は水やりしない ' + h); });
      if (st.weather === '雨') { rainDays++; assert.strictEqual(codes.length + wet.length, 0, '雨の日に水やり ' + st.day); continue; }
      if (!(w.fields || []).length) continue;
      dryDays++;
      for (const c of codes) assert.ok(w.fields.some((f) => f.id === c.slice(3) && f.wet === st.day), '水をやった畑は f.wet がその日 ' + c);
      if (codes.length) wetDays++;
    }
    assert.ok(dryDays === 0 || wetDays > 0, `晴れの日に水やりがない（${dryDays} 日中 ${wetDays}・雨 ${rainDays}）`);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});
t('畑の水やり：水をやった畑は 1 段早く育つ', () => {
  const src = fs.readFileSync(path.join(ROOT, 'tools', 'sim.js'), 'utf8');
  assert.ok(/else if \(f\.wet === day\) g\+\+/.test(src), '水をやった日は育ちが 1 つ多い');
  assert.ok(/!rain && !night && !c\.watered/.test(src), '雨の日は水やりに行かない');
});
// 遠出と寝る場所：近くの岩をぜんぶ掘り切った村で 1 日動かす
const farRun = (() => {
  let memo = null;
  return () => {
    if (memo) return memo;
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'town-far-'));
    fs.copyFileSync(path.join(ROOT, 'data', 'config.json'), path.join(dir, 'config.json'));
    const env = { ...process.env, TOWN_DATA: dir };
    execFileSync(process.execPath, [path.join(ROOT, 'tools/init.js'), '--demo'], { env });
    execFileSync(process.execPath, [path.join(ROOT, 'tools/sim.js'), '--demo', '--days', '2'], { env });
    const cfg = JSON.parse(fs.readFileSync(path.join(dir, 'config.json'), 'utf8')), FAR = cfg.hours.far;
    const w0 = STORE.readWorld(dir), st0 = JSON.parse(fs.readFileSync(path.join(dir, 'state.json'), 'utf8'));
    const ch = w0.chest;
    let gone = 0;
    for (const r of w0.rocks) if (Math.hypot(r.x - ch.x, r.z - ch.z) <= FAR.near + 0.5 && r.hp > 0) { r.hp = 0; r.back = st0.day + 50; gone++; }
    STORE.writeWorld(dir, w0);
    execFileSync(process.execPath, [path.join(ROOT, 'tools/sim.js'), '--demo', '--days', '1'], { env });
    const life = STORE.readLife(dir), vs = JSON.parse(fs.readFileSync(path.join(dir, 'villagers.json'), 'utf8')), world = STORE.readWorld(dir);
    fs.rmSync(dir, { recursive: true, force: true });
    memo = { life, vs, world, cfg, FAR, gone };
    return memo;
  };
})();
t('遠出：近くの岩がなくなっても、遠くの岩まで歩いて掘る（歩く 1 時間ぶん働く時間が減る）・寝る前に村へ帰る', () => {
  const { life, vs, world, cfg, FAR, gone } = farRun();
  assert.ok(gone > 0, '近くの岩を消した');
  const rocks = Object.fromEntries(world.rocks.map((r) => [r.id, r]));
  const ch = world.chest;
  let miners = 0;
  for (const v of vs) {
    const L = life[v.key]; if (!L || !L.hours) continue;
    const arr = HR.decodeHours(L.hours).map(HR.parseCode);
    const digs = arr.filter((x) => x.action === 'dig');
    if (!digs.length) continue;
    miners++;
    for (const d of digs) assert.ok(Math.hypot(rocks[d.target].x - ch.x, rocks[d.target].z - ch.z) > FAR.near, '近くの岩はもうない ' + d.target);
    assert.ok(arr.some((x) => x.action === 'walkout'), '歩いて行く 1 時間がある ' + L.hours);
    const work = arr.filter((x) => HR.WORK.has(x.action)).length;
    assert.ok(digs.length <= cfg.hours.workHours - 1, `掘る時間は workHours より短い ${digs.length}`);
    void work;
    assert.ok(L.diary[L.diary.length - 1].text.includes('まで歩いた'), '日記に遠出 ' + L.diary[L.diary.length - 1].text);
    // 最後に遠くで掘ったあと、次に寝る前に村へ帰る（wh）
    const last = arr.map((x) => x.action).lastIndexOf('dig');
    const rest = arr.slice(last + 1).concat(arr.slice(0, last + 1));
    const si = rest.findIndex((x) => x.action === 'sleep');
    assert.ok(si > 0 && rest.slice(0, si).some((x) => x.action === 'walkhome'), '寝る前に村へ帰る ' + L.hours);
  }
  assert.ok(miners >= 1, '岩を掘った人がいる');
});
t('寝る場所：木にもたれて寝る人の木は、みんな村のまん中から treeR 以内', () => {
  const runs = [farRun(), ...hourRun()];
  let n = 0;
  for (const r of runs) {
    const world = r.world || null;
    if (!world) continue;
    const trees = Object.fromEntries(world.trees.map((t) => [t.id, t]));
    const c = world.campfire;
    for (const v of r.vs) {
      const L = r.life[v.key]; if (!L || !L.hours) continue;
      for (const x of HR.decodeHours(L.hours).map(HR.parseCode)) {
        if (x.place !== 'tree') continue;
        assert.ok(x.target && trees[x.target], '木の id ' + L.hours);
        assert.ok(Math.hypot(trees[x.target].x - c.x, trees[x.target].z - c.z) <= r.FAR.treeR + 1e-6, '村から遠い木 ' + x.target);
        n++;
      }
    }
  }
  assert.ok(n >= 0);
});
t('町のチェスト：中身を 材料・食べ物・道具・その他 に分け、今つくっている物の あつまった数／いる数 を出す', () => {
  const CV = require('../js/chestview.js');
  const cfg = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'data', 'config.json'), 'utf8'));
  const g = CV.chestGroups({ log: 5, cobble: 3, berry: 4, wood_axe: 1, old_coin: 1, zero: 0 }, cfg);
  assert.deepStrictEqual(g.mat.map((x) => x[0]).sort(), ['cobble', 'log']);
  assert.deepStrictEqual(g.food, [['berry', 4]]);
  assert.deepStrictEqual(g.tool, [['wood_axe', 1]]);
  assert.deepStrictEqual(g.other, [['old_coin', 1]]);
  const b = Object.keys(cfg.buildings).find((k) => cfg.buildings[k].cost.wood && cfg.buildings[k].cost.stone);
  const c = require('../js/construction.js').needsOf(b, cfg).raw; // 部品にした分を引いた材料
  const st = { plan: { build: b, site: { label: 'テスト' }, leveled: 1 }, resources: { wood: c.wood + 50, stone: 1, food: 0 }, store: {} };
  const p = CV.goalProgress(st, cfg, 10);
  const w = p.rows.find((x) => x.key === 'wood'), s = p.rows.find((x) => x.key === 'stone');
  assert.strictEqual(w.have, c.wood, '多くてもいる数まで');
  assert.strictEqual(s.have, 1);
  assert.strictEqual(p.ready, false);
  assert.ok(CV.goalHtml(st, cfg, 10).includes(`1／${c.stone}`));
  assert.ok(p.rows.some((x) => x.part && x.icon === 'beam'), '部品（柱）の行もある');
  // 部品にした分＋残りの材料＝建物の cost（全体の量は変わらない）。部品のアイコンと名前がある
  const CON = require('../js/construction.js');
  for (const k of ['hut', 'house', 'workshop', 'castle']) {
    const nd = CON.needsOf(k, cfg), cost = cfg.buildings[k].cost, used = { wood: 0, stone: 0, food: 0 };
    for (const [pk, n] of Object.entries(nd.parts)) for (const [it, m] of Object.entries(cfg.construction.parts[pk].from)) for (const r in used) used[r] += ((cfg.items[it].value || {})[r] || 0) * m * n;
    for (const r of Object.keys(cost)) assert.ok(Math.abs(nd.raw[r] + used[r] - cost[r]) < 1, `${k} の ${r}：部品 ${used[r]} + 残り ${nd.raw[r]} ≒ ${cost[r]}`);
    assert.ok(nd.parts.beam > 0, `${k} は柱がいる`);
  }
  assert.deepStrictEqual(CON.needsOf('fence', cfg).parts, {}, '柵は部品なし');
  for (const k of Object.keys(cfg.construction.parts)) { assert.ok(cfg.items[k] && cfg.items[k].part, `${k} は部品`); assert.ok(fs.existsSync(path.join(__dirname, '..', 'icons', k + '.png')), `${k} のアイコン`); }
  assert.deepStrictEqual([0, 0.33, 0.34, 0.66, 0.67, 1].map((x) => CON.stageOf(x, cfg)), [0, 0, 1, 1, 2, 3], '土台 → 壁 → 屋根 → できあがり');
  assert.strictEqual(CV.goalProgress({ plan: null }, cfg), null);
  assert.ok(CV.chestHtml({}, cfg).includes('空っぽ'));
});
t('建てている物・橋：sim が いる数／あつまった数 を残し、押した時の「あと何個」が日ごとに正しい', () => {
  const CV = require('../js/chestview.js'), CON = require('../js/construction.js');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'town-proj-'));
  fs.copyFileSync(path.join(ROOT, 'data', 'config.json'), path.join(dir, 'config.json'));
  const env = { ...process.env, TOWN_DATA: dir };
  execFileSync(process.execPath, [path.join(ROOT, 'tools/init.js'), '--demo'], { env });
  const cfg = liveCfg();
  let seenGather = 0, seenBuild = 0;
  const paidBefore = {};
  for (let d = 0; d < 10; d++) {
    execFileSync(process.execPath, [path.join(ROOT, 'tools/sim.js'), '--demo', '--days', '4'], { env });
    const st = JSON.parse(fs.readFileSync(path.join(dir, 'state.json'), 'utf8')), world = STORE.readWorld(dir);
    const list = CV.projectList(st, world, cfg, 12);
    const pl = st.plan;
    if (pl && pl.build) {
      const nd = CON.needsOf(pl.build, cfg), need = { ...nd.raw, ...nd.parts };
      assert.deepStrictEqual(pl.need, need, 'plan.need は needsOf と同じ');
      for (const [k, n] of Object.entries(need)) {
        const live = ['wood', 'stone', 'food'].includes(k) ? st.resources[k] : (st.store[k] || 0);
        assert.strictEqual(pl.got[k], pl.started ? n : Math.min(n, Math.floor(live || 0)), `plan.got.${k}`);
      }
      const p = list.find((x) => x.id === 'plan');
      assert.ok(p && p.kind === 'building');
      for (const r of p.rows) { assert.strictEqual(r.left, r.need - r.have, r.key); assert.ok(r.left >= 0 && r.have <= r.need); assert.strictEqual(r.need, need[r.key]); }
      const html = CV.projectCardHtml(p);
      for (const r of p.rows) assert.ok(html.includes(`（${r.have} / ${r.need}）`), '札に あつまった数 / いる数');
      if (pl.started) { seenBuild++; assert.ok(p.rows.every((r) => r.left === 0)); } else if (p.rows.some((r) => r.left > 0)) { seenGather++; assert.ok(html.includes('あと <b>')); }
    } else assert.ok(!list.some((x) => x.id === 'plan'));
    for (const [id, ex] of Object.entries(st.expansion || {})) {
      const br = (world.bridges || []).find((b) => b.id === id);
      const p = list.find((x) => x.id === 'bridge:' + id);
      if (ex.built || (br && br.built)) { assert.ok(!p, 'できた橋は出さない'); continue; }
      assert.ok(p && p.kind === 'bridge', '作っている橋が出る');
      for (const r of p.rows) {
        assert.strictEqual(r.need, ex.cost[r.key]); assert.strictEqual(r.have, Math.min(r.need, ex.paid[r.key])); assert.strictEqual(r.left, r.need - r.have);
        assert.ok(r.have >= (paidBefore[id + r.key] || 0), '橋に使った数は減らない'); paidBefore[id + r.key] = r.have;
      }
    }
  }
  fs.rmSync(dir, { recursive: true, force: true });
  assert.ok(seenGather + seenBuild > 0, '40 日のうちに何か建てている日がある');
});
t('24 時間：2 人で同じ木を切ると 1 人より早い／木の斧 1 人でおよそ 1 時間', () => {
  const need = HC.treeWork;
  const one = HR.hoursToFinish(need, [HC.power.wood]), two = HR.hoursToFinish(need * 2, [HC.power.wood, HC.power.wood]);
  assert.strictEqual(one, 1, '木の斧 1 人で 1 時間');
  const big = need * 3; // 大きな木
  assert.ok(HR.hoursToFinish(big, [HC.power.wood, HC.power.stone]) < HR.hoursToFinish(big, [HC.power.wood]), '手伝うと早い');
  assert.ok(two <= one);
  assert.ok(HC.power.hand < HC.power.wood && HC.power.wood < HC.power.stone && HC.power.stone < HC.power.iron, '素手 < 木 < 石 < 鉄');
  const r = HR.addWork(0, big, [{ key: 'a', pow: 12 }, { key: 'b', pow: 24 }]);
  assert.ok(r.done && Math.abs(r.share.b - 2 / 3) < 1e-9, '力の割合で分ける');
});
t('24 時間：切り株を掘るのにも時間がかかる（素手は木の斧より遅い）', () => {
  assert.ok(HR.hoursToFinish(HC.stumpWork, [HC.power.wood]) >= 1);
  assert.ok(HR.hoursToFinish(HC.stumpWork, [HC.power.hand]) > HR.hoursToFinish(HC.stumpWork, [HC.power.wood]));
  const { life } = hourRun()[0];
  const all = Object.values(life).map((L) => HR.decodeHours(L.hours)).flat();
  assert.ok(all.some((c) => HR.parseCode(c).action === 'stump'), '切り株を掘る時間がある');
});
t('24 時間：ベッドで寝ると、木や地面より早く戻る', () => {
  const b = HR.sleepGain('bed', HC), g = HR.sleepGain('ground', HC), tr = HR.sleepGain('tree', HC);
  assert.ok(b.sleepy > g.sleepy && b.stamina > g.stamina && b.hp > g.hp);
  assert.ok(b.sleepy > tr.sleepy);
  const hoursTo = (place) => Math.ceil(HC.sleepAt / HR.sleepGain(place, HC).sleepy);
  assert.ok(hoursTo('bed') < hoursTo('ground') && hoursTo('bed') >= 5 && hoursTo('ground') <= 9, `ベッド ${hoursTo('bed')} 時間・地面 ${hoursTo('ground')} 時間`);
});
t('24 時間：夜にも起きて動く村人がいる（寝る時刻は人ごとにちがう）', () => {
  const { life } = hourRun()[0];
  const hs = Object.values(life).filter((L) => L.hours).map((L) => HR.decodeHours(L.hours));
  const nightAwake = hs.filter((a) => a.some((c, h) => HR.isNight(h, HC) && HR.parseCode(c).action !== 'sleep'));
  assert.ok(nightAwake.length > 0, '夜に起きている人');
  const firstSleep = new Set(hs.map((a) => a.findIndex((c, h) => h >= 12 && HR.parseCode(c).action === 'sleep')));
  assert.ok(firstSleep.size >= 2, '寝る時刻は 1 つに決まっていない');
  for (const a of hs) { const n = a.filter((c) => HR.parseCode(c).action === 'sleep').length; assert.ok(n >= 4 && n <= 11, '寝る時間 ' + n); }
});
t('24 時間：同じ種なら同じ 1 日になる', () => {
  const [a, b] = hourRun();
  const pick = (r) => JSON.stringify(Object.keys(r.life).sort().map((k) => [k, r.life[k].hours, r.life[k].action, r.life[k].diary]));
  assert.strictEqual(pick(a), pick(b));
});

// ---------- 村人さがし（js/search.js） ----------
const SR = require('../js/search.js');
// 名前かくしは本物の流れ（upsertVillager → applyPrivacy）で作る
const searchList = () => {
  const hidden = new Set([P.userHash('secret.user')]), vs = [];
  P.upsertVillager(vs, { username: 'Taro_Yamada', joined: '2026-11-01', joinedDay: 1 }, hidden);
  P.upsertVillager(vs, { username: 'hanako.k', joined: '2026-11-01', joinedDay: 2 }, hidden);
  P.upsertVillager(vs, { username: 'secret.user', joined: '2026-11-01', joinedDay: 3 }, hidden);
  return vs;
};
t('村人さがし：一部・大文字小文字・全角・先頭の @ を気にせず見つかる', () => {
  const vs = searchList();
  for (const q of ['taro', 'TARO', '@taro_y', '＠ＴＡＲＯ', ' yamada ', '@@Taro_Yamada']) assert.deepStrictEqual(SR.searchVillagers(vs, q).map((v) => v.name), ['Taro_Yamada'], q);
  assert.deepStrictEqual(SR.searchVillagers(vs, 'zzz'), []);
  assert.deepStrictEqual(SR.searchVillagers(vs, '@'), [], '@ だけでは出さない');
  assert.strictEqual(SR.findExact(vs, '@hanako.k').name, 'hanako.k');
  assert.strictEqual(SR.findExact(vs, 'hanako'), null, '?who= はぴったりの人だけ');
});
t('村人さがし：名前をかくした人はユーザー名では見つからず、あだ名でだけ見つかる', () => {
  const vs = searchList(), s = vs.find((v) => v.hidden);
  assert.ok(s && !s.name, 'かくした人の名前は公開データに入らない');
  for (const q of ['secret.user', 'secret', '@secret.user']) assert.ok(!SR.searchVillagers(vs, q).includes(s), q);
  assert.strictEqual(SR.findExact(vs, 'secret.user'), null);
  // もし名前が残っていても、かくした人はユーザー名では引かない
  const leak = { ...s, name: 'secret.user' };
  assert.deepStrictEqual(SR.searchVillagers([leak], 'secret'), []);
  assert.deepStrictEqual(SR.searchVillagers(vs, s.display).map((v) => v.key), [s.key], 'あだ名では見つかる');
});
t('村人さがし：インスタのリンクは、かくしていない人のユーザー名だけ', () => {
  const vs = searchList(), s = vs.find((v) => v.hidden), taro = vs.find((v) => v.name === 'Taro_Yamada');
  assert.strictEqual(SR.igUrl(taro), 'https://www.instagram.com/taro_yamada/');
  assert.strictEqual(SR.igUrl(s), null);
  assert.strictEqual(SR.igUrl({ ...s, name: 'secret.user' }), null, 'かくした人は名前が残っていてもリンクなし');
  assert.strictEqual(SR.igUrl({ name: '村人1', hidden: false }), null, 'ユーザー名の形でなければリンクなし');
  assert.strictEqual(SR.igUrl({ name: 'a/../b', hidden: false }), null);
});
t('名前札：かくしていない人は @ユーザー名・かくした人はあだ名・動画は config.nameTags.video で切りかえ', () => {
  const vs = searchList(), s = vs.find((v) => v.hidden), taro = vs.find((v) => v.name === 'Taro_Yamada');
  assert.strictEqual(SR.tagName(taro), '@taro_yamada');
  assert.strictEqual(SR.tagName({ ...s, name: 'secret.user' }), s.display, 'かくした人はユーザー名を出さない');
  assert.strictEqual(SR.tagName({ name: '村人1', display: '村人1', hidden: false }), '村人1');
  const cfg = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'data', 'config.json'), 'utf8'));
  assert.strictEqual(cfg.nameTags.video, true, '動画でも名前を出す（今の決まり）');
  assert.strictEqual(SR.tagName(taro, { video: true, cfg }), '@taro_yamada');
  assert.strictEqual(SR.tagName(taro, { video: true, cfg: { nameTags: { video: false } } }), taro.display, 'video を false にすると動画ではあだ名');
});

// ---------- 町を始める日（0 日目の待ち）と、すぐの入居 ----------
const W = require('../tools/welcome');
t('町を始める日：startAt の読み方と、gate のあいだは 0 日目のまま', () => {
  assert.strictEqual(W.parseStartAt('2026-11-28 06:00'), Date.parse('2026-11-28T06:00:00+09:00'));
  assert.strictEqual(W.parseStartAt('2026-11-28'), Date.parse('2026-11-28T06:00:00+09:00'), '日だけなら朝 6 時');
  assert.strictEqual(W.parseStartAt('2026-11-28T06:00:00+09:00'), Date.parse('2026-11-28T06:00:00+09:00'));
  assert.strictEqual(W.parseStartAt(null), null);
  const s0 = { day: 0 }, s1 = { day: 1 }, at = { startAt: '2026-11-28 06:00' };
  const before = new Date('2026-11-28T05:59:00+09:00'), after = new Date('2026-11-28T06:07:00+09:00');
  assert.strictEqual(W.shouldAdvance(s0, {}, {}), true, 'gate なし（手で・テスト）はいつも進める');
  assert.strictEqual(W.shouldAdvance(s0, { startAt: null }, { gate: true, now: after }), false, '始める日が決まっていなければ進めない');
  assert.strictEqual(W.shouldAdvance(s0, at, { gate: true, now: before }), false);
  assert.strictEqual(W.shouldAdvance(s0, at, { gate: true, now: after }), true);
  assert.strictEqual(W.shouldAdvance(s0, {}, { gate: true, start: true, now: before }), true, 'Actions の start で始める');
  assert.strictEqual(W.shouldAdvance(s1, {}, { gate: true, now: before }), true, '1 日目より後は毎朝進む');
});
t('「何を建てる？」の票：15 分ごとの join.js で数え直す（始まる前・締め切りのあと・持ち主は数えない）', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'town-jvote-'));
  const cfg = liveCfg(); cfg.startAt = null;
  fs.writeFileSync(path.join(dir, 'config.json'), JSON.stringify(cfg));
  const env = { ...process.env, TOWN_DATA: dir };
  const node = (f, ...a) => execFileSync(process.execPath, [path.join(ROOT, f), ...a], { env, encoding: 'utf8' });
  node('tools/init.js', '--seed', 'jv', '--start', '2026-11-01', '--fixed-base');
  const read = (f) => JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8'));
  const st = read('state.json');
  const opt = (k) => ({ key: k, name: k });
  st.votes = (st.votes || []).filter((v) => v.kind === 'base').concat(
    { kind: 'what', question: '何を建てる？', opensAt: '2026-11-28T00:00:00+09:00', closesAt: '2026-11-29T00:00:00+09:00', openedDay: 2, closesDay: 3, options: ['A', 'B', 'C'].map(opt), votes: { A: 0, B: 0, C: 0 }, voters: 0 },
    { kind: 'where', question: 'どこに建てる？', opensAt: '2026-11-29T00:00:00+09:00', closesAt: '2026-11-30T00:00:00+09:00', openedDay: 3, closesDay: 4, options: ['A', 'B', 'C'].map(opt), votes: { A: 0, B: 0, C: 0 }, voters: 0 });
  fs.writeFileSync(path.join(dir, 'state.json'), JSON.stringify(st));
  fs.mkdirSync(path.join(dir, 'inbox'));
  const cm = (id, u, text, ts) => ({ from: { id, username: u }, text, timestamp: ts });
  fs.writeFileSync(path.join(dir, 'inbox', 'instagram.json'), JSON.stringify({ owner: 'town_owner', joinComments: [], voteComments: [
    cm('1', 'aa', 'A', '2026-11-27T14:00:00Z'), // 11/27 23 時：始まる前
    cm('2', 'bb', 'Bがいい', '2026-11-28T01:00:00Z'),
    cm('3', 'cc', 'a', '2026-11-28T02:00:00Z'),
    cm('4', 'dd', 'B', '2026-11-28T03:00:00Z'),
    cm('5', 'town_owner', 'C', '2026-11-28T03:00:00Z'), // 持ち主
  ] }));
  node('tools/join.js', '--now', '2026-11-28T22:00:00+09:00');
  const vs = read('state.json').votes;
  const what = vs.find((v) => v.kind === 'what'), where = vs.find((v) => v.kind === 'where');
  assert.deepStrictEqual(what.votes, { A: 1, B: 2, C: 0 }, '始まってからのコメントだけ・持ち主は数えない');
  assert.strictEqual(what.voters, 3);
  assert.deepStrictEqual(where.votes, { A: 0, B: 0, C: 0 }, 'まだ始まっていない投票は数えない');
});

t('管理者用の村人（TOWN_STAFF）：住めるが、町の歴史・称号・島の動き・サイトの一覧に出ない', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'town-staff-'));
  const cfg = liveCfg(); cfg.startAt = null;
  fs.writeFileSync(path.join(dir, 'config.json'), JSON.stringify(cfg));
  const env = { ...process.env, TOWN_DATA: dir, TOWN_STAFF: '@Admin_Test' };
  const node = (f, ...a) => execFileSync(process.execPath, [path.join(ROOT, f), ...a], { env, encoding: 'utf8' });
  node('tools/init.js', '--seed', 'sf', '--start', '2026-11-01', '--fixed-base');
  fs.mkdirSync(path.join(dir, 'inbox'));
  const cm = (id, u, text, ts) => ({ from: { id, username: u }, text, timestamp: ts });
  fs.writeFileSync(path.join(dir, 'inbox', 'instagram.json'), JSON.stringify({ owner: 'town_owner', joinComments: [cm('8001', 'admin_test', '住みたい', '2026-11-27T00:30:00Z'), cm('8002', 'kaito_b', '住みたい', '2026-11-27T01:00:00Z')] }));
  node('tools/join.js', '--now', '2026-11-27T10:00:00+09:00');
  const read = (f) => JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8'));
  // 公開のファイル（data/ のどこにも）名前も key も出ない
  const vs = read('villagers.json'), other = vs.find((v) => v.name === 'kaito_b');
  assert.ok(other && !other.staff, 'ほかの人は住む');
  assert.ok(!vs.some((v) => v.name === 'admin_test' || v.staff), '村人の一覧に出ない');
  const SF = require(path.join(ROOT, 'tools/staff.js'));
  const box = SF.unseal(read('.k.json'));
  const staff = box.villagers[0];
  assert.ok(staff && staff.staff === true && staff.name === 'admin_test', '暗号の箱に入る');
  assert.ok(box.life[staff.key] && box.life[staff.key].inv, '暮らしも箱に入る（遊ぶページで遊べる）');
  const scan = (d) => { for (const f of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, f.name); if (f.isDirectory()) { if (f.name !== 'inbox') scan(p); } else if (f.name !== '.k.json' && f.name.endsWith('.json')) { const s = fs.readFileSync(p, 'utf8'); assert.ok(!s.includes(staff.key) && !s.includes('admin_test'), '公開のファイルに出ない：' + f.name); } } };
  scan(dir);
  const hist = read('history.json');
  assert.ok(hist.some((h) => h.type === 'join' && h.who.includes(other.key)), 'ほかの人の入居は残る');
  assert.ok(!(staff.titles || []).length, '称号（はじまりの村人など）をもらわない');
  // もう一度受付を動かしても、箱から読んで二重にならない・公開のファイルには出ない・箱は書き直さない（中身が同じ）
  const before = fs.readFileSync(path.join(dir, '.k.json'), 'utf8');
  node('tools/join.js', '--now', '2026-11-27T10:15:00+09:00');
  assert.strictEqual(fs.readFileSync(path.join(dir, '.k.json'), 'utf8'), before, '中身が同じなら箱は書き直さない');
  scan(dir);
  // 毎日の更新でも出ない（島の動きに出ない）
  node('tools/sim.js', '--days', '1');
  scan(dir);
  assert.strictEqual(SF.unseal(read('.k.json')).villagers.length, 1, '箱に残る');
  const H = [{ who: [staff.key] }, { who: [other.key] }, {}];
  assert.strictEqual(SF.scrubHistory(H, [staff, other]), 1); assert.strictEqual(H.length, 2);
  global.__staffForPush = { staff, life: box.life }; // 受け口に送る形は下の at で見る
});

t('すぐの入居：join.js で 0 日目に住み始め、daily（--gate）は始めるまで進まない・始めたら 1 日目', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'town-join-'));
  const cfg = liveCfg();
  cfg.startAt = null; cfg.joinExclude = ['town_owner2'];
  fs.writeFileSync(path.join(dir, 'config.json'), JSON.stringify(cfg));
  const env = { ...process.env, TOWN_DATA: dir };
  const node = (f, ...a) => execFileSync(process.execPath, [path.join(ROOT, f), ...a], { env, encoding: 'utf8' });
  node('tools/init.js', '--seed', 'jt', '--start', '2026-11-01', '--fixed-base');
  fs.mkdirSync(path.join(dir, 'inbox'));
  const inbox = path.join(dir, 'inbox', 'instagram.json');
  const cm = (id, u, text, ts) => ({ from: { id, username: u }, text, timestamp: ts });
  fs.writeFileSync(inbox, JSON.stringify({ owner: 'town_owner', joinComments: [cm('9001', 'kaito_a', '住みたい ピッケル', '2026-11-27T01:00:00Z'), cm('9002', 'town_owner', '住みたい', '2026-11-27T01:00:00Z'), cm('9003', 'town_owner2', '住みたい', '2026-11-27T01:00:00Z')] }));
  node('tools/join.js', '--now', '2026-11-27T10:00:00+09:00');
  const read = (f) => JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8'));
  let vs = read('villagers.json'), st = read('state.json');
  assert.strictEqual(st.day, 0, 'join.js は日を進めない');
  assert.strictEqual(vs.length, 1, '持ち主（inbox.owner・joinExclude）は村人にならない');
  const v = vs[0];
  assert.strictEqual(v.joinedDay, 0, '今の日（0 日目）の村人');
  assert.strictEqual(v.joined, '2026-11-27', '参加した日は本当の日付（日本時間）');
  let life = STORE.readLife(dir), L = life[v.key];
  assert.ok(L, 'その場で暮らしの入れ物ができる');
  assert.ok(L.inv.some((s) => s && s.item === 'wood_pickaxe'), '選んだ木の道具を持ってくる');
  assert.strictEqual(L.startTool, 'pickaxe');
  assert.strictEqual(L.home, null, '家がないのでテント');
  assert.strictEqual(L.hp, 20); assert.ok(!('slots' in L) && L.xpNext > 0);
  assert.ok(L.hours && L.hours.includes('sp') && L.hours.includes('sg'), 'その日の 24 時間（見て回る・夜は寝る）');
  assert.ok(L.diary.length === 1 && L.diary[0].day === 0 && L.diary[0].text.startsWith('今日から村に住むことになった。'), '日記の 1 行目');
  let hist = read('history.json');
  assert.ok(hist.some((h) => h.type === 'join' && h.day === 0 && h.who.includes(v.key)), '町の歴史に残る');
  assert.strictEqual(v.joinedAt, '10:00', '島に来た時刻（日本時間の 時:分）');
  assert.strictEqual(hist.find((h) => h.type === 'join').time, '10:00', '歴史の行にも時刻');
  assert.ok(!STORE.readWorld(dir).chest.day,'0 日目はまだチェストを置かない（1 日目の朝）');
  // もう一度動かしても、同じ人は増えない・日記も増えない
  node('tools/join.js', '--now', '2026-11-27T10:15:00+09:00');
  assert.strictEqual(read('villagers.json').length, 1);
  assert.strictEqual(STORE.readLife(dir)[v.key].diary.length, 1);
  assert.strictEqual(read('history.json').filter((h) => h.type === 'join').length, 1);
  // フォロワー数：受付のたびに state.followers を新しくする（変わった時だけ state.json を書く）
  fs.writeFileSync(inbox, JSON.stringify({ owner: 'town_owner', followers: 321, joinComments: [] }));
  node('tools/join.js', '--now', '2026-11-27T10:30:00+09:00');
  assert.strictEqual(read('state.json').followers, 321, 'join でフォロワー数が変わる');
  const stTxt = fs.readFileSync(path.join(dir, 'state.json'), 'utf8');
  node('tools/join.js', '--now', '2026-11-27T10:45:00+09:00');
  assert.strictEqual(fs.readFileSync(path.join(dir, 'state.json'), 'utf8'), stTxt, '同じ数なら書かない');
  fs.writeFileSync(inbox, JSON.stringify({ owner: 'town_owner', joinComments: [] }));
  node('tools/join.js', '--now', '2026-11-27T11:00:00+09:00');
  assert.strictEqual(read('state.json').followers, 321, '数がない時はそのまま');
  // daily（--gate）：始める日が決まっていないので進まない
  node('tools/sim.js', '--gate', '--now', '2026-11-28T06:05:00+09:00');
  assert.strictEqual(read('state.json').day, 0, 'まだ 0 日目');
  // startAt を決めた：その前は進まない、過ぎたら 1 日目（1 日目の日付はその日）
  cfg.startAt = '2026-11-29 06:00'; fs.writeFileSync(path.join(dir, 'config.json'), JSON.stringify(cfg));
  node('tools/sim.js', '--gate', '--now', '2026-11-28T06:05:00+09:00');
  assert.strictEqual(read('state.json').day, 0);
  node('tools/sim.js', '--gate', '--now', '2026-11-29T06:04:00+09:00');
  st = read('state.json');
  assert.strictEqual(st.day, 1, '始まった'); assert.strictEqual(st.date, '2026-11-29', '1 日目は始めた日');
  life = STORE.readLife(dir); L = life[v.key];
  assert.strictEqual(L.diary.length, 2, '1 日目の日記が足される');
  assert.ok(!L.diary[1].text.includes('今日から村に住む'), '1 日目に「今日から住む」をくり返さない');
  assert.strictEqual(read('history.json').filter((h) => h.type === 'join').length, 1, '入居の歴史は 1 回だけ');
  assert.ok(STORE.readWorld(dir).chest.day === 1, '1 日目にチェストを置く');
  // 1 日目より後に来た人も、その日のうちに住む（チェストはもうある）
  fs.writeFileSync(inbox, JSON.stringify({ owner: 'town_owner', joinComments: [cm('9004', 'mio_b', '住みたい 釣り', '2026-11-29T03:00:00Z')] }));
  node('tools/join.js', '--now', '2026-11-29T12:00:00+09:00');
  vs = read('villagers.json');
  const m = vs.find((x) => x.joinedDay === 1);
  assert.ok(m && STORE.readLife(dir)[m.key].diary[0].day === 1, '1 日目に来た人は 1 日目の村人');
  // 次の朝：2 日目。その人もふつうに働く
  node('tools/sim.js', '--gate', '--now', '2026-11-30T06:03:00+09:00');
  assert.strictEqual(read('state.json').day, 2);
  assert.strictEqual(STORE.readLife(dir)[m.key].diary.length, 2);
  // 前の受付（joinedDay ＝ 次の日）で待っていた人も、次の join.js でその場に入居する
  vs = read('villagers.json');
  P.upsertVillager(vs, { igId: '9005', username: 'old_wait', joined: 'x', joinedDay: 3, source: 'comment' }, new Set());
  fs.writeFileSync(path.join(dir, 'villagers.json'), JSON.stringify(vs));
  fs.writeFileSync(inbox, JSON.stringify({ joinComments: [] }));
  node('tools/join.js', '--now', '2026-11-30T09:00:00+09:00');
  const ow = read('villagers.json').find((x) => x.name === 'old_wait');
  assert.strictEqual(ow.joinedDay, 2); assert.ok(STORE.readLife(dir)[ow.key]);
});

// ---------- 小さな島と、となりの島への橋 ----------
const ISX = require('../js/island.js');
const islandRun = (() => {
  let memo = null;
  return () => {
    if (memo) return memo;
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'town-island-'));
    { // 北の島の橋は「村人 1 人・8 日目から」にして、8 日目に作り始めるか見る
      const c0 = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'config.json'), 'utf8'));
      Object.assign(c0.expansion.bridges.north, { villagers: 1, minDay: 8 });
      fs.writeFileSync(path.join(dir, 'config.json'), JSON.stringify(c0, null, 2));
    }
    const env = { ...process.env, TOWN_DATA: dir };
    const node = (f, ...a) => execFileSync(process.execPath, [path.join(ROOT, f), ...a], { env, encoding: 'utf8' });
    node('tools/init.js', '--demo', '--start', '2026-11-01');
    const w0 = STORE.readWorld(dir);
    const cfg = JSON.parse(fs.readFileSync(path.join(dir, 'config.json'), 'utf8'));
    const inbox = path.join(dir, 'inbox.json');
    const days = [];
    for (let d = 1; d <= 20; d++) {
      fs.writeFileSync(inbox, JSON.stringify({ followers: 10 })); // フォロワーは少ないまま（橋は村人の数で決まる）
      node('tools/sim.js', '--inbox', inbox);
      days.push({ state: JSON.parse(fs.readFileSync(path.join(dir, 'state.json'), 'utf8')), world: STORE.readWorld(dir), life: STORE.readLife(dir) });
    }
    const history = JSON.parse(fs.readFileSync(path.join(dir, 'history.json'), 'utf8'));
    fs.rmSync(dir, { recursive: true, force: true });
    memo = { w0, cfg, days, history };
    return memo;
  };
})();
t('小さな島：はじまり島は 1 画面ほど（前の一辺 220 の半分以下）で、まわりは海', () => {
  const { w0 } = islandRun();
  assert.ok(w0.islands && w0.islands.length >= 2, '島が 2 つ（はじまり島と北の島）');
  const m = w0.islands[0];
  let rmin = 1e9, rmax = 0;
  for (let a = 0; a < Math.PI * 2; a += 0.02) { const r = ISX.radiusAt(m, a); rmin = Math.min(rmin, r); rmax = Math.max(rmax, r); }
  assert.ok(rmax * 2 <= 220 * 0.56 && rmin * 2 >= 220 * 0.35, `はじまり島のはば ${(rmin * 2).toFixed(0)}〜${(rmax * 2).toFixed(0)}`);
  assert.ok(!ISX.onLand(w0, 0, rmax + 6, 0, { open: false }) && !ISX.onLand(w0, rmax + 6, 0, 0, { open: false }), '島の外は海');
  assert.ok(!ISX.isOpen(w0.islands[1]), '北の島は、はじめは行けない');
  for (const list of ['trees', 'rocks', 'bushes', 'animals', 'plots']) for (const o of w0[list]) assert.ok(ISX.onLand(w0, o.x, o.z, 0, { open: false }), `${list} が海の中 ${o.x},${o.z}`);
  const onMain = (o) => ISX.shoreDist(m, o.x, o.z) > 0;
  assert.ok(w0.trees.filter(onMain).length >= 80 && w0.rocks.filter(onMain).length >= 15, '30 人ほどが暮らせる木と岩');
  assert.ok(w0.plots.filter((p) => !p.island).length >= 30, '家を建てる区画が 30 以上');
  assert.ok(w0.animals.filter(onMain).length >= 12, '動物');
});
t('小さな島：広場・チェスト・たき火・池は島のまん中のそばで、岸から十分はなれている', () => {
  const { w0 } = islandRun();
  const m = w0.islands[0];
  for (const [nm, o] of [['広場', w0.square], ['チェスト', w0.chest], ['たき火', w0.campfire]]) {
    assert.ok(Math.hypot(o.x - m.x, o.z - m.z) < 8, nm + 'は島のまん中のそば');
    assert.ok(ISX.shoreDist(m, o.x, o.z) > 38, nm + 'から岸まで ' + ISX.shoreDist(m, o.x, o.z).toFixed(1));
  }
  assert.ok(ISX.shoreDist(m, w0.pond.x, w0.pond.z) > 15, '池も岸から離れている');
  for (const a of w0.animals) { const isl = ISX.islandAt(w0, a.x, a.z); assert.ok(isl && ISX.shoreDist(isl, a.x, a.z) >= 8.9, '動物の歩く輪が海に入らない ' + a.id); }
});
t('小さな島：建物・家・テントは陸の上で、重ならない', () => {
  const { days } = islandRun();
  const { world, life } = days[days.length - 1];
  const cfg = islandRun().cfg;
  const W3 = { footprint: (b) => { const L = cfg.buildings[b.type].look; return L.kind === 'house' ? Math.hypot(L.w, L.d) / 2 + 0.35 : 2; } };
  assert.ok(world.buildings.length >= 3, '建物が建った ' + world.buildings.length);
  for (const b of world.buildings) {
    if (b.plot === 'ring') continue;
    const isl = ISX.islandAt(world, b.x, b.z);
    assert.ok(isl && ISX.shoreDist(isl, b.x, b.z) > W3.footprint(b) + 2, `建物 ${b.id} が陸の上`);
    for (const o of world.buildings) if (o !== b && o.plot !== 'ring' && b.type !== 'canal' && o.type !== 'canal') assert.ok(Math.hypot(o.x - b.x, o.z - b.z) > 4, `建物 ${b.id} と ${o.id} が重なる`);
  }
  for (const k in life) { const h = life[k].home; if (h) assert.ok(world.buildings.some((b) => b.id === h && ISX.onLand(world, b.x, b.z, 2)), '家が陸の上 ' + h); }
  assert.ok(ISX.shoreDist(world.islands[0], world.campfire.x, world.campfire.z) > 30, 'テントはたき火のそば（島のまん中）');
});
t('橋：村人が節目をこえると橋を作り始め、できると北の島で働く（それまでは北の島の木と岩にさわらない）', () => {
  const { days, history, cfg } = islandRun();
  const north = (w) => w.islands.find((i) => i.id === 'north');
  const onN = (w, o) => ISX.shoreDist(north(w), o.x, o.z) > 0;
  const start = days.findIndex((d) => d.state.expansion && d.state.expansion.north) + 1;
  assert.strictEqual(start, 8, '8 日目に作り始める');
  const built = days.findIndex((d) => d.world.bridges[0].built) + 1;
  assert.ok(built > start && built <= start + 6, '何日かでできる ' + built);
  assert.ok(north(days[built - 1].world).open === built, '橋ができた日に北の島が開く');
  for (const d of days.slice(0, built)) {
    assert.ok(d.world.trees.filter((t) => onN(d.world, t)).every((t) => t.state === 'tree'), '橋の前に北の島の木を切らない');
    assert.ok(d.world.rocks.filter((r) => onN(d.world, r)).every((r) => r.hp === r.max), '橋の前に北の島の岩を掘らない');
  }
  const last = days[days.length - 1];
  const used = last.world.trees.filter((t) => onN(last.world, t) && t.state !== 'tree').length + last.world.rocks.filter((r) => onN(last.world, r) && r.hp < r.max).length;
  assert.ok(used >= 5, '橋のあと北の島で木を切り岩を掘る ' + used);
  const ex = last.state.expansion.north, c = cfg.expansion.bridges.north.cost;
  assert.ok(ex.paid.wood >= c.wood && ex.paid.stone >= c.stone, '材料はチェストから使った');
  assert.ok(history.some((h) => h.type === 'event' && h.day === start && /橋をかける/.test(h.text)), '歴史：作り始め');
  assert.ok(history.some((h) => h.type === 'event' && h.day === built && /橋ができあがった/.test(h.text)), '歴史：できあがり');
  assert.ok(Object.values(last.life).some((L) => L.diary.some((e) => /北の島/.test(e.text))), '日記にも残る');
  // 橋ができたあとの「どこに建てる？」には、北の島の区画が出る
  const where = history.filter((h) => h.type === 'vote_open' && h.day > built);
  assert.ok(!where.length || where.some((h) => /北の島/.test(h.text)), '北の島の区画が候補に出る');
});
t('海の島々：重ならず、橋は陸から陸へ（とちゅうで別の島を通らない）・開く条件は順に大きくなる', () => {
  const { w0, cfg } = islandRun();
  const sea = w0.islands.filter((i) => i.look);
  assert.ok(sea.length >= 8, '海の島が 8 つ以上 ' + sea.length);
  assert.ok(sea.every((i) => i.name && !ISX.isOpen(i)), 'どれも名前があり、はじめは行けない');
  // 橋がかかる島は、どれも村人が住める大きさ（いちばん細い所でも半径 17 以上）。大きさはばらばら：近い島は半径 30〜34、遠い島は 36〜40 で、小さい島が 1〜2 つまじる。橋のない小島は飾りで 2 つまで
  const bridged = sea.filter((i) => w0.bridges.some((b) => b.to === i.id));
  assert.ok(bridged.length >= 8 && sea.length - bridged.length <= 2, '開く島 ' + bridged.length + '・飾りの小島 ' + (sea.length - bridged.length));
  for (const i of bridged) { let m = 1e9; for (let a = 0; a < Math.PI * 2; a += 0.05) m = Math.min(m, ISX.radiusAt(i, a)); assert.ok(i.r >= 20 && m >= 17, `${i.id} が小さい（r ${i.r}・細い所 ${m.toFixed(1)}）`); }
  const smallN = bridged.filter((i) => i.r < 28).length;
  assert.ok(smallN >= 1 && smallN <= 2, '小さい島は 1〜2 つ ' + smallN);
  for (const i of bridged.filter((b) => b.r >= 28)) assert.ok(i.safe ? i.r >= 30 && i.r <= 34 : i.r >= 36 && i.r <= 40, `${i.id} の大きさ（近い島 30〜34・遠い島 36〜40）r ${i.r}`);
  // 特徴は 1〜2 個。敵が多いのは遠い島だけ。決まった種なので何度読んでも同じ
  for (const i of bridged) {
    assert.ok(Array.isArray(i.traits) && i.traits.length >= 1 && i.traits.length <= 2, '特徴は 1〜2 個 ' + i.id);
    assert.ok(!i.traits.includes('foe') || !i.safe, '敵の多い島は遠い島だけ ' + i.id);
  }
  for (const a of w0.islands) for (const b of w0.islands) {
    if (a === b) continue;
    for (let k = 0; k < 72; k++) { const p = ISX.shorePoint(a, (k / 72) * Math.PI * 2); assert.ok(ISX.shoreDist(b, p.x, p.z) < -10, `${a.id} と ${b.id} が近すぎる`); }
  }
  const EXB = cfg.expansion.bridges;
  let prev = EXB.north.villagers;
  for (const br of w0.bridges) {
    const from = w0.islands.find((i) => i.id === (br.from || 'main')), to = w0.islands.find((i) => i.id === br.to);
    assert.ok(EXB[br.id], '開く条件 ' + br.id);
    assert.ok(ISX.shoreDist(from, br.a.x, br.a.z) > 1 && ISX.shoreDist(to, br.b.x, br.b.z) > 1, '橋の両はしは陸 ' + br.id);
    for (let u = 0.05; u < 0.95; u += 0.05) {
      const x = br.a.x + (br.b.x - br.a.x) * u, z = br.a.z + (br.b.z - br.a.z) * u;
      for (const o of w0.islands) if (o !== from && o !== to) assert.ok(ISX.shoreDist(o, x, z) < -3, `${br.id} の橋が ${o.id} を通る`);
    }
    assert.ok(EXB[br.id].followers == null, 'フォロワーの条件は使わない ' + br.id);
    if (br.from) { assert.ok(EXB[br.id].villagers > prev, '開く順に villagers が大きい ' + br.id); prev = EXB[br.id].villagers; }
  }
});
t('周りの島：前の world.json も読む時に今の形・特徴へ（はじまり島は広がるだけで物は動かない）。行き先選び用の一覧・地形の木と岩は段や崖に埋まらない', () => {
  const ISL = require('../js/isles.js');
  const TG = require('../js/terrain_gen.js');
  // 前の形（半径 50・海の島は半径 26〜29）の world
  const old = { layout: 'island', islands: [{ id: 'main', x: 0, z: 0, r: 50, wob: [[0.05, 3, 0.7]] }, { id: 'iwa', name: 'いわ島', x: 87, z: 50, r: 27, wob: [], look: 'rocky', open: 0 }], bridges: [{ id: 'iwa', to: 'iwa', from: 'main', a: { x: 1, z: 1 }, b: { x: 2, z: 2 }, built: 0 }], trees: [{ id: 't', x: 3, z: 4 }] };
  const w = ISL.applyIsles(JSON.parse(JSON.stringify(old)));
  assert.strictEqual(w.islands[0].r, ISL.MAIN_R, 'はじまり島は一回り広がる');
  assert.ok(ISL.MAIN_R >= 54 && ISL.MAIN_R <= 56, 'はじまり島の半径 +4〜6');
  assert.deepStrictEqual(w.trees, old.trees, '木は動かない');
  const iwa = w.islands.find((i) => i.id === 'iwa');
  assert.ok(iwa.r === 32 && iwa.traits.length >= 1, '海の島は今の形と特徴');
  assert.ok(ISX.shoreDist(w.islands[0], w.bridges[0].a.x, w.bridges[0].a.z) > 1 && ISX.shoreDist(iwa, w.bridges[0].b.x, w.bridges[0].b.z) > 1, 'まだの橋の両はしは新しい岸');
  assert.deepStrictEqual(ISL.applyIsles(JSON.parse(JSON.stringify(w))).islands, w.islands, '何度読んでも同じ');
  // 開いた島は場所も形も変えない
  const op = JSON.parse(JSON.stringify(old)); op.islands[1].open = 3;
  const w2 = ISL.applyIsles(op), iwa2 = w2.islands.find((i) => i.id === 'iwa');
  assert.ok(iwa2.x === 87 && iwa2.r === 27 && iwa2.traits, '開いた島はそのまま（特徴だけ足す）');
  // 行き先選び・橋の投票の一覧
  const full = ISL.applyIsles({ layout: 'island', islands: [{ id: 'main', x: 0, z: 0, r: 50, wob: [] }, ...ISL.seaIslandsNew()], bridges: [] });
  const list = ISL.isleList(full);
  assert.strictEqual(list.length, ISL.SEA_ISLES.length);
  for (const e of list) {
    assert.ok(e.name && e.traitNames.length === e.traits.length && e.gap >= 18 && e.dist > 0 && typeof e.safe === 'boolean' && e.hops >= 1, '一覧の中身 ' + e.id);
    assert.strictEqual(e.safe, e.hops === 1, '本島のとなりは安全・遠い島は敵が出る ' + e.id);
  }
  // 地形：木と岩は地面の高さに立つ。木の葉が届く所（まわり 2 マス）に高い崖がない。岩はふちから浮かない
  const tg = TG.makeTerrain({ islands: full.islands });
  let nTree = 0, nRaised = 0;
  for (const isl of full.islands.filter((i) => i.traits)) {
    const B = TG.BLOCK, c0 = Math.floor((isl.x - isl.r * 1.3) / B / TG.CHUNK), c1 = Math.floor((isl.x + isl.r * 1.3) / B / TG.CHUNK), d0 = Math.floor((isl.z - isl.r * 1.3) / B / TG.CHUNK), d1 = Math.floor((isl.z + isl.r * 1.3) / B / TG.CHUNK);
    for (let ci = c0; ci <= c1; ci++) for (let cj = d0; cj <= d1; cj++) {
      const { trees, rocks } = tg.chunkObjects(ci, cj);
      for (const o of [...trees, ...rocks]) {
        const i = Math.floor(o.x / B), j = Math.floor(o.z / B), c = tg.cell(i, j);
        assert.ok(Math.abs(o.y - c.h * B) < 1e-6 && c.kind !== 'water', '地面の高さに置く');
        if (o.state === 'tree') { nTree++; if (c.h > 0) nRaised++; for (let a = -2; a <= 2; a++) for (let b = -2; b <= 2; b++) assert.ok(tg.cell(i + a, j + b).h <= c.h + 2, '木の葉が届く所に高い崖がない'); }
        else for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) assert.strictEqual(tg.cell(i + a, j + b).h, c.h, '岩のまわりは同じ高さ');
      }
    }
  }
  assert.ok(nTree > 200 && nRaised > 10, `周りの島に木（${nTree}・段の上 ${nRaised}）`);
});
t('海の島々：北の島のあと、1 つずつ橋を作って開き、開いた日に木と岩が置かれる', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'town-isles-'));
  { const c0 = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'config.json'), 'utf8')); for (const b of Object.values(c0.expansion.bridges)) b.villagers = 0; fs.writeFileSync(path.join(dir, 'config.json'), JSON.stringify(c0, null, 2)); }
  const env = { ...process.env, TOWN_DATA: dir };
  const node = (f, ...a) => execFileSync(process.execPath, [path.join(ROOT, f), ...a], { env, encoding: 'utf8' });
  node('tools/init.js', '--demo', '--start', '2026-11-01');
  const inbox = path.join(dir, 'inbox.json');
  let world, state;
  for (let d = 1; d <= 16; d++) {
    fs.writeFileSync(inbox, JSON.stringify({ followers: 5000 }));
    node('tools/sim.js', '--inbox', inbox);
    state = JSON.parse(fs.readFileSync(path.join(dir, 'state.json'), 'utf8'));
    world = STORE.readWorld(dir);
    assert.ok(Object.values(state.expansion || {}).filter((e) => !e.built).length <= 1, '同時に作る橋は 1 つ（' + d + ' 日目）');
    for (const isl of world.islands.filter((i) => i.look && i.open === state.day)) {
      assert.ok(world.trees.some((t) => t.state === 'tree' && ISX.shoreDist(isl, t.x, t.z) > 0), '開いた日に木が置かれる ' + isl.id);
      assert.ok(world.plots.filter((p) => p.island === isl.id).length >= 8, '開いた日に家の区画が 8 つ以上 ' + isl.id);
    }
  }
  fs.rmSync(dir, { recursive: true, force: true });
  const opened = world.islands.filter((i) => i.look && i.open);
  assert.ok(ISX.isOpen(world.islands.find((i) => i.id === 'north')) && opened.length >= 1, '北の島のあと海の島も開く ' + opened.map((i) => i.id));
  for (const isl of opened) {
    const br = world.bridges.find((b) => b.to === isl.id);
    assert.ok(br.built === isl.open, '橋ができた日に開く ' + isl.id);
    assert.ok(ISX.isOpen(world.islands.find((i) => i.id === (br.from || 'main'))), '元の島が先に開いている ' + isl.id);
    for (const o of [...world.trees, ...world.rocks]) if (ISX.shoreDist(isl, o.x, o.z) > -1) assert.ok(ISX.shoreDist(isl, o.x, o.z) > 2, '木と岩は岸の内側 ' + isl.id);
  }
});
t('前の広い平地の world.json（島なし）も、今までどおり読める・陸と海の決まりも前と同じ', () => {
  const w = { size: 220, seaZ: 34, trees: [], rocks: [] };
  assert.ok(ISX.onLand(w, 50, 20) && !ISX.onLand(w, 0, 40), '南の seaZ より先は海');
  assert.ok(ISX.reachable(w, -90, -90), '前の形はどこでも行ける');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'town-legacy-'));
  fs.copyFileSync(path.join(ROOT, 'data', 'config.json'), path.join(dir, 'config.json'));
  const env = { ...process.env, TOWN_DATA: dir };
  execFileSync(process.execPath, [path.join(ROOT, 'tools/init.js'), '--demo', '--legacy'], { env });
  execFileSync(process.execPath, [path.join(ROOT, 'tools/sim.js'), '--demo', '--days', '3'], { env });
  const lw = STORE.readWorld(dir);
  assert.ok(!lw.islands && lw.seaZ === 34 && lw.size === 220, '前の形のまま');
  assert.ok(lw.trees.length > 300, '前の広さの木');
  fs.rmSync(dir, { recursive: true, force: true });
});
t('作り直し（--keep-villagers）：住んでいる人は印のまま残り、持ち主は入らず、0 日目の島ですぐ暮らす', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'town-keep-'));
  const cfg = liveCfg();
  cfg.joinExclude = ['owner_acct'];
  cfg.startAt = null; // 本物の config の始める日時（startAt）を過ぎていても、ここでは「まだ始めていない島」を見る
  fs.writeFileSync(path.join(dir, 'config.json'), JSON.stringify(cfg));
  fs.writeFileSync(path.join(dir, 'villagers.json'), JSON.stringify([
    { key: 'k0wner0000', igId: 'i0', name: 'owner_acct', userHash: 'u0', skin: 1, joined: '2026-11-01', joinedDay: 1, source: 'comment', hidden: false, display: 'owner_acct' },
    { key: 'k1villager', igId: 'i1', name: 'someone_1', userHash: 'u1', skin: 42, joined: '2026-11-02', joinedDay: 2, source: 'comment', startTool: 'pickaxe', hidden: false, display: 'someone_1' },
  ]));
  const env = { ...process.env, TOWN_DATA: dir };
  execFileSync(process.execPath, [path.join(ROOT, 'tools/init.js'), '--keep-villagers'], { env });
  const vs = JSON.parse(fs.readFileSync(path.join(dir, 'villagers.json'), 'utf8'));
  const st = JSON.parse(fs.readFileSync(path.join(dir, 'state.json'), 'utf8'));
  const life = STORE.readLife(dir), w = STORE.readWorld(dir);
  assert.deepStrictEqual(vs.map((v) => v.key), ['k1villager'], '持ち主は入らない');
  assert.ok(vs[0].igId === 'i1' && vs[0].userHash === 'u1' && vs[0].skin === 42 && vs[0].joinedDay === 0, '印・スキンはそのまま、0 日目の人');
  assert.strictEqual(st.day, 0);
  assert.ok(w.islands && !w.buildings.length, '新しい小さな島');
  assert.ok(life.k1villager && life.k1villager.diary.length === 1 && life.k1villager.inv.some((s) => s && s.item === 'wood_pickaxe'), 'すぐ暮らし始める（日記・最初の道具）');
  const out = execFileSync(process.execPath, [path.join(ROOT, 'tools/sim.js'), '--gate'], { env, encoding: 'utf8' });
  assert.ok(/0 日目/.test(out) && JSON.parse(fs.readFileSync(path.join(dir, 'state.json'), 'utf8')).day === 0, 'daily では 0 日目のまま');
  fs.rmSync(dir, { recursive: true, force: true });
});

// ---------- 拠点の場所の投票（0 日目に A/B/C、1 日目に決まる） ----------
const BASE = require('../tools/base');
t('拠点の投票：0 日目は候補 A/B/C が陸の上に出て、チェスト・たき火・整地の草はまだない', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'town-base0-'));
  fs.copyFileSync(path.join(ROOT, 'data', 'config.json'), path.join(dir, 'config.json'));
  const env = { ...process.env, TOWN_DATA: dir };
  execFileSync(process.execPath, [path.join(ROOT, 'tools/init.js')], { env });
  const st = JSON.parse(fs.readFileSync(path.join(dir, 'state.json'), 'utf8')), w = STORE.readWorld(dir);
  const bv = st.votes.find((v) => v.kind === 'base');
  assert.ok(bv && bv.options.length === 3 && bv.question === '拠点はどこにする？', '拠点の投票が開いている');
  assert.deepStrictEqual(bv.options.map((o) => o.key), ['A', 'B', 'C']);
  assert.ok(!w.chest.day && !w.buildings.length && !(w.debris || []).length, 'チェスト・建物・整地の草はまだない');
  const m = w.islands[0];
  for (const o of bv.options) {
    assert.ok(ISX.shoreDist(m, o.x, o.z) >= 15, `${o.key} ${o.name} は岸から 15 以上（${ISX.shoreDist(m, o.x, o.z).toFixed(1)}。A は砂浜のそばなので 20 より近い）`);
    assert.ok(!w.trees.some((t) => Math.hypot(t.x - o.x, t.z - o.z) < 5) && !w.rocks.some((r) => Math.hypot(r.x - o.x, r.z - o.z) < 5), `${o.key} の旗のまわりは空いている`);
    assert.ok(Math.hypot(o.x - w.pond.x, o.z - w.pond.z) > w.pond.r + 10.5, `${o.key} の広場が池にかからない`);
    // そこに決まったら、家や建物の区画が十分ある
    const w2 = JSON.parse(JSON.stringify(w));
    BASE.applyBase(w2, o, { seed: 'x', key: o.key, name: o.name });
    const mp = w2.plots.filter((p) => !p.island);
    assert.ok(mp.length >= 16, `${o.key} のまわりの区画 ${mp.length}`);
    for (const p of mp) assert.ok(ISX.onLand(w2, p.x, p.z, 8, { open: false }) && Math.hypot(p.x - o.x, p.z - o.z) < 42, '区画は拠点のまわりの陸の上（輪は 12〜40。33・40 は広げた岸の内側）');
  }
  for (let i = 0; i < 3; i++) for (let j = i + 1; j < 3; j++) assert.ok(Math.hypot(bv.options[i].x - bv.options[j].x, bv.options[i].z - bv.options[j].z) >= 20, '候補どうしは離れている');
  assert.ok(JSON.parse(fs.readFileSync(path.join(dir, 'history.json'), 'utf8')).some((h) => h.kind === 'base' && /拠点の場所の投票が始まった/.test(h.text)), '歴史に残る');
  // 見本（--demo）は今までどおり島のまん中に拠点
  execFileSync(process.execPath, [path.join(ROOT, 'tools/init.js'), '--demo'], { env });
  assert.ok(!JSON.parse(fs.readFileSync(path.join(dir, 'state.json'), 'utf8')).votes.length && STORE.readWorld(dir).debris.length, '見本は拠点の投票なし');
  fs.rmSync(dir, { recursive: true, force: true });
});
t('拠点の投票：1 人 1 票（最後のコメント）・持ち主は数えない・「Ａ」「a」「浜辺」も読む・2 つ書いたら数えない', () => {
  const cfg = liveCfg();
  cfg.joinExclude = ['owner_b'];
  // needPost：投票の投稿の URL を貼るまでは数えない
  cfg.votePostUrl = '';
  { const st0 = { votes: [] }; const v0 = BASE.openBaseVote(st0, cfg, new Date('2026-11-27T10:00:00+09:00'));
    BASE.tallyBase(v0, { inbox: { voteComments: [{ from: { id: '1', username: 'aa' }, text: 'A', timestamp: '2026-11-27T11:00:00+09:00' }] }, config: { ...cfg, baseVote: { ...cfg.baseVote, needPost: true } }, now: new Date('2026-11-27T22:00:00+09:00') });
    assert.deepStrictEqual(v0.votes, { A: 0, B: 0, C: 0 }, 'URL を貼るまで数えない'); assert.ok(v0.waiting); }
  cfg.votePostUrl = 'https://www.instagram.com/p/TEST/';
  const state = { votes: [] };
  const v = BASE.openBaseVote(state, cfg, new Date('2026-11-27T10:00:00+09:00'));
  const c = (id, u, text, h) => ({ from: { id, username: u }, text, timestamp: `2026-11-27T${String(h).padStart(2, '0')}:00:00+09:00` });
  const inbox = { owner: 'owner_a', voteComments: [
    c('1', 'aa', 'Ａ', 11), c('2', 'bb', 'a がいい', 11), c('3', 'cc', '浜辺の近くがいい！', 12), c('4', 'dd', '池', 12),
    c('5', 'ee', 'B', 12), c('5', 'ee', 'C にする', 13), // 書き直した人は最後だけ
    c('6', 'ff', 'BとCで迷う', 13), // 2 つは数えない
    c('7', 'owner_a', 'C', 13), c('8', 'Owner_B', 'C', 13), // 持ち主（inbox.owner・joinExclude）は数えない
    c('9', 'gg', '森の入口', 23), c('10', 'hh', 'A', 9), // 0 時より前は数えない（9 時は数える）
  ] };
  BASE.tallyBase(v, { inbox, config: cfg, now: new Date('2026-11-27T22:00:00+09:00') });
  assert.deepStrictEqual(v.votes, { A: 4, B: 1, C: 1 }, '23 時のコメントは「今」より後なので、まだ数えない');
  assert.strictEqual(v.voters, 6);
  BASE.tallyBase(v, { inbox, config: cfg, now: new Date('2026-11-28T06:00:00+09:00') });
  assert.deepStrictEqual(v.votes, { A: 4, B: 1, C: 2 });
  assert.strictEqual(P.parseChoice('浜辺', BASE.wordsOf(v, cfg)), 'A');
  assert.strictEqual(P.parseChoice('浜辺と池', BASE.wordsOf(v, cfg)), null);
  // 同点・票なし：fallback（B）がその中にあれば B、なければ A→B→C の順
  assert.deepStrictEqual(BASE.winnerOf({ votes: { A: 0, B: 0, C: 0 } }, cfg), { key: 'B', how: 'none' });
  assert.deepStrictEqual(BASE.winnerOf({ votes: { A: 3, B: 3, C: 1 } }, cfg), { key: 'B', how: 'tie' });
  assert.deepStrictEqual(BASE.winnerOf({ votes: { A: 3, B: 1, C: 3 } }, cfg), { key: 'A', how: 'tie' });
  assert.deepStrictEqual(BASE.winnerOf({ votes: { A: 1, B: 2, C: 5 } }, cfg), { key: 'C', how: 'win' });
});
t('拠点の投票：1 日目にする朝に決まり、そこにチェスト・たき火・広場・区画・テントが移る（票なしは決めておいた場所）', () => {
  const run = (voteComments) => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'town-base1-'));
    const cfg = liveCfg();
    cfg.startAt = null; cfg.joinExclude = ['town_owner2'];
    cfg.votePostUrl = 'https://www.instagram.com/p/TEST/'; // needPost：URL を貼った後の投票として試す
    fs.writeFileSync(path.join(dir, 'config.json'), JSON.stringify(cfg));
    const env = { ...process.env, TOWN_DATA: dir };
    const node = (f, ...a) => execFileSync(process.execPath, [path.join(ROOT, f), ...a], { env, encoding: 'utf8' });
    node('tools/init.js', '--seed', 'bt', '--start', '2026-11-01');
    fs.mkdirSync(path.join(dir, 'inbox'));
    const inbox = path.join(dir, 'inbox', 'instagram.json');
    const now = new Date();
    const ts = (min) => new Date(now.getTime() - min * 60e3).toISOString();
    const cm = (id, u, text, min) => ({ from: { id, username: u }, text, timestamp: ts(min) });
    fs.writeFileSync(inbox, JSON.stringify({ owner: 'town_owner', joinComments: [cm('91', 'kaito_a', '住みたい ピッケル', 30), cm('92', 'mio_b', '住みたい 釣り', 30)], voteComments }));
    node('tools/join.js');
    const read = (f) => JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8'));
    const live = read('state.json').votes.find((v) => v.kind === 'base');
    node('tools/sim.js', '--gate', '--start');
    const out = { st: read('state.json'), w: STORE.readWorld(dir), life: STORE.readLife(dir), hist: read('history.json'), live, cfg };
    // 何日か進めても、建物は拠点のまわりに建つ
    node('tools/sim.js', '--days', '12');
    out.w12 = STORE.readWorld(dir);
    fs.rmSync(dir, { recursive: true, force: true });
    return out;
  };
  const c = (id, u, text) => ({ from: { id, username: u }, text, timestamp: new Date(Date.now() - 20e3).toISOString() });
  const r = run([c('1', 'a1', 'C'), c('2', 'a2', '森'), c('3', 'a3', 'ｃ'), c('4', 'a4', 'A'), c('5', 'town_owner', 'A'), c('6', 'town_owner2', 'A'), c('7', 'a7', 'A')]);
  assert.ok(r.live && r.live.votes.C === 3 && r.live.votes.A === 2, '0 日目の受付（join.js）で票を数える（持ち主は数えない）');
  const C = r.cfg.baseVote.candidates[2];
  assert.strictEqual(r.st.day, 1);
  assert.ok(!r.st.votes.some((v) => v.kind === 'base'), '拠点の投票は締まった');
  assert.ok(r.st.base && r.st.base.key === 'C' && r.st.base.votes.C === 3, '票の多い C に決まった');
  assert.ok(r.w.square.x === C.x && r.w.square.z === C.z && r.w.base.key === 'C', '広場は C の場所');
  assert.ok(Math.hypot(r.w.chest.x - C.x, r.w.chest.z - C.z) < 7 && r.w.chest.day === 1, 'チェストは拠点に、1 日目に置く');
  assert.ok(Math.hypot(r.w.campfire.x - C.x, r.w.campfire.z - C.z) < 6, 'たき火（テントのまわり）も拠点に');
  assert.ok(!r.w.trees.some((t) => !t.gone && t.state === 'tree' && Math.hypot(t.x - C.x, t.z - C.z) < 10), '拠点のまわりの木はどけた');
  assert.ok(r.hist.some((h) => h.type === 'base' && /拠点が「C 森の入口」に決まった（A 2票・B 0票・C 3票/.test(h.text)), '歴史：' + (r.hist.find((h) => h.type === 'base') || {}).text);
  for (const L of Object.values(r.life)) assert.ok(L.diary.some((d) => d.day === 1 && /拠点が森の入口に決まった/.test(d.text)), 'みんなの日記に残る');
  const where = r.st.votes.find((v) => v.kind === 'where');
  assert.ok(where && r.st.votes.some((v) => v.kind === 'what'), '「何を」「どこに」の投票はそのあと開く');
  for (const o of where.options) assert.ok(Math.hypot(o.x - C.x, o.z - C.z) < 30, '建てる場所の候補は拠点のまわり ' + o.name);
  const mp = r.w.plots.filter((p) => !p.island);
  assert.ok(mp.every((p) => Math.hypot(p.x - C.x, p.z - C.z) < 42), '区画は拠点のまわり（輪は 12〜40）');
  assert.ok(Date.parse(r.st.votes.find((v) => v.kind === 'what').opensAt) >= Date.parse(r.st.base.closesAt) - 1000, '拠点の票は「何を」に数えない');
  // 町割り（config.townPlan）の区に建つ物は、区の中（拠点からのずれで決まる）
  const TPq = require('../js/townplan.js');
  const inZone = (b) => { const z = TPq.zoneOf(r.cfg, b.type), D = z && r.cfg.townPlan.districts[z]; return D && Math.hypot(b.x - TPq.districtCenter(r.w12, r.cfg, z).x, b.z - TPq.districtCenter(r.w12, r.cfg, z).z) <= TPq.districtR(D) + 0.01; };
  for (const b of r.w12.buildings) assert.ok(b.plot === 'ring' || b.island || Math.hypot(b.x - C.x, b.z - C.z) < 30 || /coast/.test(b.plot) || (/^(home|work):/.test(b.plot) && inZone(b)), '建物は拠点のまわり ' + b.id);
  // 票がない時：決めない（1 日目になっても拠点の投票は開いたまま。次の朝にまた数える）
  const r0 = run(null);
  assert.strictEqual(r0.st.day, 1);
  assert.ok(!r0.st.base, '0 票では拠点を決めない');
  const ov = r0.st.votes.find((v) => v.kind === 'base');
  assert.ok(ov && ov.closesDay === 2, '拠点の投票は開いたまま（次の朝に数える）');
});
// ---------- 町割り（config.townPlan・js/townplan.js）：集会所・広場・住む区・仕事の区 ----------
{
  const TPm = require('../js/townplan.js'), TNm = require('../js/tents.js');
  const cfgTP = liveCfg();
  const live = () => STORE.readWorld(TOWN_DIR); // 本番の島（読むだけ）
  // 建物の四角（look の w・d、なければ半径の丸を四角に）。pad だけ広げる
  const rectOf = (b, pad = 0.3) => { const L = cfgTP.buildings[b.type].look; const w = (L.w || 4) / 2 + pad, d = (L.d || 4) / 2 + pad; const c = Math.cos(b.rot || 0), s = Math.sin(b.rot || 0); return [[-w, -d], [w, -d], [w, d], [-w, d]].map(([u, v]) => ({ x: b.x + u * c + v * s, z: b.z - u * s + v * c })); };
  const overlap = (A, B) => { for (const P of [A, B]) for (let i = 0; i < 4; i++) { const p = P[i], q = P[(i + 1) % 4], nx = q.z - p.z, nz = p.x - q.x; const pr = (Q) => Q.map((o) => o.x * nx + o.z * nz); const a = pr(A), b = pr(B); if (Math.max(...a) < Math.min(...b) || Math.max(...b) < Math.min(...a)) return false; } return true; };
  // 小屋を n 軒、町割りどおりに足していく（sim.js の自動の小屋と同じ pickSlot）
  const addHuts = (w, n) => { const out = []; for (let i = 0; i < n; i++) { const s = TPm.pickSlot(w, cfgTP, 'home'); if (!s) break; const b = { id: 'hut_' + w.buildings.length, type: 'hut', x: s.x, z: s.z, plot: s.id, rot: s.rot, ring: s.ring }; w.buildings.push(b); out.push(b); } return out; };
  t('町割り：集会所の前に広場、広場を囲む住む区に 30 軒ほど、仕事の区は別の所', () => {
    const w = live();
    assert.ok(TPm.planOn(w, cfgTP), '拠点が決まった島で町割りが使える');
    const pl = TPm.plazaOf(w, cfgTP), hall = TPm.hallOf(w, cfgTP), sq = w.square;
    // 広場は集会所と拠点（たき火）の間（集会所の前）
    assert.ok(Math.hypot(pl.x - sq.x, pl.z - sq.z) < Math.hypot(hall.x - sq.x, hall.z - sq.z), '広場は集会所より拠点の側');
    assert.ok(Math.hypot(pl.x - hall.x, pl.z - hall.z) < pl.r + hall.r + 4, '広場は集会所のすぐ前');
    for (const q of [pl, hall]) {
      assert.ok(ISX.shoreDist(w.islands[0], q.x, q.z) > q.r + 8, '海にかからない');
      assert.ok(Math.hypot(q.x - w.pond.x, q.z - w.pond.z) > q.r + w.pond.r + 2, '池にかからない');
      assert.ok(Math.hypot(q.x - w.campfire.x, q.z - w.campfire.z) > q.r + 2 && Math.hypot(q.x - w.chest.x, q.z - w.chest.z) > q.r + 1.5, 'たき火・チェストにかからない');
      assert.ok(!(w.bridges || []).some((b) => ISX.bridgeDist(b, q.x, q.z) < q.r + 4), '橋にかからない');
      assert.ok(!w.buildings.some((b) => b.type !== 'hall' && Math.hypot(b.x - q.x, b.z - q.z) < q.r + 4), 'もう建っている家にかからない'); // 集会所そのものは場所の上に建つ
      if (TNm.tentCfg(cfgTP).on) for (const T of TNm.tentCandidates(w.square, 4).slice(0, 3)) assert.ok(!TNm.inTent(T, q.x, q.z, q.r), 'テントにかからない');
    }
    const huts = addHuts(w, 40);
    const nHome = w.buildings.filter((b) => TPm.zoneOf(cfgTP, b.type) === 'home').length; // もう建っている家も入れて
    assert.ok(nHome >= 15, '住む区に小屋 ' + nHome + ' 軒分');
    const ST = TPm.streetOf(w, cfgTP);
    const wc = TPm.districtCenter(w, cfgTP, 'work'), wR = TPm.districtR(cfgTP.townPlan.districts.work);
    for (let i = 0; i < huts.length; i++) {
      const b = huts[i];
      if (i) assert.ok(b.ring >= huts[i - 1].ring, '内側の輪がうまってから外側の輪 ' + b.id);
      { const q = ST.sv(b), f = q.s > ST.sv(hall).s + 2 ? ST.at(q.s - 10, q.v) : ST.at(q.s, 0); assert.ok(Math.abs(Math.atan2(Math.sin(b.rot - TPm.faceTo(b.x, b.z, f)), Math.cos(b.rot - TPm.faceTo(b.x, b.z, f)))) < 3e-3, '小屋は大通り（奥の小屋はまっすぐ拠点の側）の方を向く ' + b.id); } // 場所の丸め（小数 2 けた）の分だけゆるく
      assert.ok(Math.hypot(b.x - pl.x, b.z - pl.z) > pl.r + 4.6 && Math.hypot(b.x - hall.x, b.z - hall.z) > hall.r + 3.3, '広場・集会所の場所に建たない ' + b.id);
      assert.ok(ISX.shoreDist(w.islands[0], b.x, b.z) > 7, '陸の上 ' + b.id);
      assert.ok(Math.hypot(b.x - w.pond.x, b.z - w.pond.z) > w.pond.r + 4.5 && Math.hypot(b.x - w.campfire.x, b.z - w.campfire.z) > 6, '池・たき火にかからない ' + b.id);
      if (TNm.tentCfg(cfgTP).on) for (const T of TNm.tentCandidates(w.square, 4).slice(0, 3)) assert.ok(!TNm.inTent(T, b.x, b.z, 4.5), 'テントにかからない ' + b.id);
      assert.ok(Math.hypot(b.x - w.square.x, b.z - w.square.z) > w.square.r + 3.5, '拠点（たき火の丸）にかからない ' + b.id);
      for (const o of w.buildings) if (o !== b) assert.ok(!overlap(rectOf(b), rectOf(o)), `小屋どうしが重ならない ${b.id} と ${o.id}`);
    }
    // 小屋は大通りの両側に並ぶ
    { const vs = w.buildings.filter((b) => TPm.zoneOf(cfgTP, b.type) === 'home').map((b) => ST.sv(b).v); assert.ok(vs.some((v) => v < -10) && vs.some((v) => v > 10), '大通りの両側'); }
    // 仕事の建物は仕事の区の中（住む区の輪には入らない）
    const w2 = live();
    // 動物の柵は、仕事の区が南へ動いたので読む時に新しい区へ引っ越す（tools/island_layout.js の applyPlan）。柵の動物もいっしょ。前の柵の所は小屋の区画
    for (const b of w2.buildings.filter((o) => o.type === 'pen')) {
      assert.ok(Math.hypot(b.x - wc.x, b.z - wc.z) <= wR && !TPm.planSlots(w2, cfgTP).some((h) => h.zone === 'home' && Math.hypot(h.x - b.x, h.z - b.z) < 8), '柵は仕事の区の中で、小屋の区画にかからない ' + b.id);
      for (const a of (w2.animals || []).filter((x) => x.pen === b.id)) assert.ok(Math.hypot(a.x - b.x, a.z - b.z) < 9, '柵の動物も柵のそば ' + a.id);
    }
    { // 教会 2 つの予定地：集会所をはさんで向かい合い、どちらも集会所の方を向く。家・小屋の場所・道・海にかからない
      assert.strictEqual(TPm.soonSites(w2, cfgTP).length, 0, '教会の予定地は本番には出さない（本人の OK がまだ。config.townPlan.soonOn か ?test=1 の時だけ）');
      const S = TPm.soonSites(w2, { ...cfgTP, townPlan: { ...cfgTP.townPlan, soonOn: true } });
      assert.strictEqual(S.length, 2, '教会の予定地 2 つ');
      assert.ok(Math.hypot((S[0].x + S[1].x) / 2 - hall.x, (S[0].z + S[1].z) / 2 - hall.z) < 0.5, '集会所をはさんで向かい合う');
      for (const q of S) {
        assert.ok(Math.abs(Math.atan2(Math.sin(q.rot - TPm.faceTo(q.x, q.z, hall)), Math.cos(q.rot - TPm.faceTo(q.x, q.z, hall)))) < 1e-3, '集会所の方を向く ' + q.id);
        assert.ok(Math.hypot(q.x - hall.x, q.z - hall.z) > hall.r + q.r + 1, '集会所にかからない ' + q.id);
        assert.ok(ISX.shoreDist(w2.islands[0], q.x, q.z) > q.r + 6, '陸の上 ' + q.id);
        assert.ok(!w2.buildings.some((b) => Math.hypot(b.x - q.x, b.z - q.z) < q.r + 5), '建物にかからない ' + q.id);
        assert.ok(!TPm.planSlots(w2, cfgTP).some((s) => s.zone === 'home' && Math.hypot(s.x - q.x, s.z - q.z) < q.r + 5), '小屋の場所にかからない ' + q.id);
        const v = Math.abs(ST.sv(q).v), hw = (cfgTP.buildings.hall.look.w || 12) / 2; assert.ok(v + q.r < (ST.D.street || 22) - 1.1 && v - q.r > hw + 1.5, '集会所の建物（東屋まで）と横の通りの間 ' + q.id);
      }
    }
    for (const type of ['workbench', 'storehouse']) { // 通りの町で、島の東がわは小屋の通り、柵のあった所も小屋の区画になった（はじまり島の仕事の区は、柵のほかに 2 つ）
      assert.strictEqual(TPm.zoneOf(cfgTP, type), 'work');
      const s = TPm.pickSlot(w2, cfgTP, 'work', { near: w2.square });
      assert.ok(s, '仕事の区に場所がある ' + type);
      w2.buildings.push({ id: type + '_' + w2.buildings.length, type, x: s.x, z: s.z, plot: s.id, rot: s.rot });
      assert.ok(Math.hypot(s.x - wc.x, s.z - wc.z) <= wR && Math.hypot(s.x - wc.x, s.z - wc.z) < Math.hypot(s.x - pl.x, s.z - pl.z),'仕事の区の中で、住む区とは分かれている ' + type);
      assert.ok(!TPm.planSlots(w2, cfgTP).some((h) => h.zone === 'home' && Math.hypot(h.x - s.x, h.z - s.z) < 8), '住む区の場所にかからない ' + type);
    }
    // 区も建物の種類も config に足すだけで増える
    const cfg2 = JSON.parse(JSON.stringify(cfgTP));
    cfg2.townPlan.districts.guild = { name: 'ギルドの区', dx: -6, dz: -30, rings: [0, 9], spacing: 9, fit: 4.7 }; // 拠点の北（dz 30）は新しい小屋の区（17 号から）になったので、南の空き地で試す
    cfg2.townPlan.buildings.guildhall = 'guild';
    assert.strictEqual(TPm.zoneOf(cfg2, 'guildhall'), 'guild');
    assert.ok(TPm.planSlots(live(), cfg2).some((s) => s.zone === 'guild'), '新しい区の場所ができる');
  });
  t('小屋の番号順：拠点（たき火）から集会所へ大通り。その両側と集会所の奥に 1 号、2 号…。広場は大通りのとちゅうで空いている。テントは小屋に建てかえた', () => {
    const w = live(), D = cfgTP.townPlan.districts.home, pl = TPm.plazaOf(w, cfgTP), hall = TPm.hallOf(w, cfgTP), ST = TPm.streetOf(w, cfgTP);
    assert.strictEqual(D.layout, 'street', '住む区は通りの町');
    // 広場と集会所は大通りの上で、拠点 → 広場 → 集会所の順
    const sp = ST.sv(pl), sh = ST.sv(hall);
    assert.ok(Math.abs(sp.v) < 0.1 && Math.abs(sh.v) < 0.1, '広場と集会所は大通りの上');
    assert.ok(sp.s > w.square.r + pl.r && sh.s > sp.s + pl.r, '拠点 → 広場 → 集会所');
    const slots = TPm.planSlots(w, cfgTP).filter((s) => s.zone === 'home');
    const seqOf = Object.fromEntries(slots.map((s) => [s.id, s]));
    const bySeq = slots.slice().sort((a, b) => a.seq - b.seq);
    assert.ok(bySeq.length >= 15, '小屋の場所 ' + bySeq.length + ' 軒分');
    let lastK = -1;
    bySeq.forEach((s, i) => {
      assert.strictEqual(s.seq, i + 1, '番号は 1 から続く');
      const k = +s.id.split(':')[2]; assert.ok(k > lastK, 'config の slots の順 ' + s.id); lastK = k;
      const [cs, cv] = D.slots[k], p = ST.at(cs, cv); assert.ok(Math.hypot(p.x - s.x, p.z - s.z) < 0.02, 'slots の場所 ' + s.id);
      // 集会所より手前の小屋は大通りの方、奥の小屋はまっすぐ拠点の側（ななめにしない）を向く
      //   slots の 3 つめに face [s, v] があれば、そこを向く（大通りの上の v = 0 の並びなど）
      const o = D.slots[k][2], face = o && o.face ? ST.at(o.face[0], o.face[1]) : cs > sh.s + 2 ? ST.at(cs - 10, cv) : ST.at(cs, 0);
      assert.ok(Math.abs(s.rot - TPm.faceTo(s.x, s.z, face)) < 1e-6, '向き ' + s.id);
      assert.ok(Math.hypot(s.x - hall.x, s.z - hall.z) > hall.r + 3.3 && Math.hypot(s.x - pl.x, s.z - pl.z) > pl.r + 4.6, '集会所・広場にかからない ' + s.id);
    });
    assert.ok(bySeq.slice(0, 8).some((s) => s.v < 0) && bySeq.slice(0, 8).some((s) => s.v > 0), '大通りの両側に並ぶ');
    // 今の小屋：「小屋 N号」（建物の並びの順）が、番号の場所の順に並ぶ
    const huts = w.buildings.filter((b) => b.type === 'hut' && !(w.plots[b.plot] || {}).island); // 橋の向こうの島の小屋は番号の場所に入れない
    // 始め直した島（1 日目）はまだ小屋が無いこともある（本番のデータで見るので、0 軒でも通す）
    huts.forEach((b, i) => {
      const s = seqOf[b.plot];
      assert.ok(s && s.x === b.x && s.z === b.z && Math.abs(s.rot - b.rot) < 1e-6, b.id + ' は住む区の番号の場所 ' + b.plot);
      assert.strictEqual(s.seq, i + 1, `小屋 ${i + 1}号は円の ${i + 1} 番目`);
    });
    // 次に建つ小屋（sim.js の自動の小屋と同じ pickSlot）も、番号の続きの場所
    //   番号の場所がもう小屋でうまっている時は、新しい方の 4 軒をどけた町で確かめる（どけた場所に、同じ番号の順でもどる）
    const rest0 = bySeq.length - huts.length;
    assert.ok(rest0 >= 0, '番号の場所より小屋が多くない');
    const cut = rest0 >= 4 ? 0 : 4 - rest0;
    const wA = cut ? { ...w, buildings: w.buildings.filter((b) => !(huts.includes(b) && seqOf[b.plot].seq > huts.length - cut)) } : w;
    const last = Math.max(0, ...wA.buildings.filter((b) => huts.includes(b)).map((b) => seqOf[b.plot].seq));
    const rest = rest0 + cut;
    const more = addHuts(wA, rest);
    assert.ok(more.length === rest, '次の小屋の場所がある');
    more.forEach((b, i) => assert.strictEqual(seqOf[b.plot].seq, last + i + 1, '次の小屋は次の番号の場所（飛ばさない） ' + b.plot));
    if (cut) more.slice(0, cut).forEach((b) => { const o = huts.find((h) => h.plot === b.plot); assert.ok(o && o.x === b.x && o.z === b.z, '今の小屋と同じ場所 ' + b.plot); });
    // 小屋どうし・畑・たき火・チェストにかからない（あとから足した小屋も）
    const w0 = live();
    for (const b of w.buildings.filter((x) => x.type === 'hut')) {
      for (const o of w.buildings) if (o !== b && o.type === 'hut') assert.ok(!overlap(rectOf(b), rectOf(o)), `小屋どうしが重ならない ${b.id} と ${o.id}`);
      assert.ok(!(w.fields || []).some((f) => (huts.includes(b) || !f.wild) && Math.hypot(f.x - b.x, f.z - b.z) < 5.5), '麦畑にかからない（野生の麦畑は建てる時に sim がどかす） ' + b.id);
      assert.ok(Math.hypot(b.x - w.campfire.x, b.z - w.campfire.z) > 6 && Math.hypot(b.x - w.chest.x, b.z - w.chest.z) > 5, 'たき火・チェストにかからない ' + b.id);
    }
    // 今の小屋に木・岩がめりこまない
    for (const b of huts) {
      assert.ok(!w0.trees.some((t) => t.state !== 'removed' && Math.hypot(t.x - b.x, t.z - b.z) < 5), '小屋に木がめりこまない ' + b.id);
      assert.ok(!w0.rocks.some((r) => r.hp > 0 && Math.hypot(r.x - b.x, r.z - b.z) < 5), '小屋に岩がめりこまない ' + b.id);
    }
    // 広場のまん中と石畳の上は空いている（建物・木・切り株・苗木・岩・畑なし）
    assert.ok(!w0.buildings.some((b) => Math.hypot(b.x - pl.x, b.z - pl.z) < pl.r + 4.5), '広場に建物がない');
    assert.ok(!w0.trees.some((t) => t.state !== 'removed' && Math.hypot(t.x - pl.x, t.z - pl.z) < pl.r + 1), '広場に木・切り株・苗木がない');
    // 始め直した島（まだ小屋が 1 軒もない）は、広場の場所の岩を村人が掘っている途中のことがある（本番のデータで見るので、小屋が建ってから確かめる）
    if (huts.length) assert.ok(!w0.rocks.some((r) => r.hp > 0 && Math.hypot(r.x - pl.x, r.z - pl.z) < pl.r + 1), '広場に岩がない');
    assert.ok(!(w0.fields || []).some((f) => Math.hypot(f.x - pl.x, f.z - pl.z) < pl.r + 1), '広場に畑がない');
    // 道：家の下や広場のまん中を通らない（その家の道は、その家の下で終わってよい）
    const RD = TPm.homeRoads(w0, cfgTP, () => 4.68);
    assert.ok(RD.some((s) => s.kind === 'gate') && huts.every((b) => RD.some((s) => s.kind === 'home' && s.id === b.id)), '門の道と、どの家からも道');
    const inRect = (P, p) => { let pos = 0, neg = 0; for (let i = 0; i < 4; i++) { const a = P[i], c = P[(i + 1) % 4]; const cr = (c.x - a.x) * (p.z - a.z) - (c.z - a.z) * (p.x - a.x); if (cr > 0) pos++; else if (cr < 0) neg++; } return !pos || !neg; };
    for (const s of RD) for (let k = 0; k <= 10; k++) {
      const p = { x: s.x1 + (s.x2 - s.x1) * k / 10, z: s.z1 + (s.z2 - s.z1) * k / 10 };
      for (const o of w0.buildings) if (o.id !== s.id && TPm.zoneOf(cfgTP, o.type)) assert.ok(!inRect(rectOf(o, 0.2), p), `道（${s.kind}）が ${o.id} の下を通らない`);
      assert.ok(Math.hypot(p.x - pl.x, p.z - pl.z) > pl.r - 0.5, '道は広場の石畳のふちから外');
    }
    // 道がつながっている：どの家の道も、ほかの道（または拠点の丸のふち）から出る。小屋 13〜16 号は拠点の裏の区（17〜20 号の 2×2 の続き）
    const ST0 = TPm.streetOf(w0, cfgTP);
    if (ST0 && huts.length) { // 小屋 13〜25 号の並びは始め直す前の町。始め直した島でまだ小屋がない時は見ない
      const segD = (p, s) => { const dx = s.x2 - s.x1, dz = s.z2 - s.z1, L2 = dx * dx + dz * dz || 1, u = Math.max(0, Math.min(1, ((p.x - s.x1) * dx + (p.z - s.z1) * dz) / L2)); return Math.hypot(p.x - s.x1 - dx * u, p.z - s.z1 - dz * u); };
      const net = RD.filter((s) => s.kind !== 'home');
      for (const s of RD.filter((x) => x.kind === 'home')) { const q = { x: s.x1, z: s.z1 }; assert.ok(net.some((n) => segD(q, n) < 1.3) || Math.abs(Math.hypot(q.x - w0.square.x, q.z - w0.square.z) - w0.square.r) < 0.6, '家の道は道か拠点の丸から ' + s.id); }
      // 小屋 13〜16 号は右の縦の列（5〜8 号）の裏（外側）の列。間の縦の小道につながる
      //   ここから下の「〇号はどの列」は始め直す前の町（小屋 13 号がある町）だけ見る。始め直した島（12/7〜。小屋 0〜2 号）は番号の並びがちがう
      const OLDTOWN = w0.buildings.some((x) => x.id === 'hut_13');
      if (OLDTOWN) for (const id of ['hut_13', 'hut_14', 'hut_15', 'hut_16']) { const b = w0.buildings.find((x) => x.id === id), sv = ST0.sv(b), h = RD.find((s) => s.kind === 'home' && s.id === id); assert.ok(b && Math.abs(sv.s - 62) < 0.1, id + ' は右の列の裏'); assert.ok(h && Math.abs(ST0.sv({ x: h.x1, z: h.z1 }).s - 56.75) < 0.1, id + ' は間の小道から'); }
      // 小屋 22 号〜は右下の列（v=28）の裏（外側 v=38.5）の列。間の横の小道（v=33.25）につながり、小道は上下の道につながる
      const hutsW = w0.buildings.filter((b) => b.type === 'hut'), noOf = (b) => hutsW.indexOf(b) + 1;
      // 右下の列（v=28）は 9〜13 号が順に並ぶ（21 号だった小屋は 13 号。住人はその小屋のまま）。裏の列は 9〜12 号の裏に 22〜25 号
      if (OLDTOWN) {
      assert.deepStrictEqual(hutsW.filter((b) => Math.abs(ST0.sv(b).v - 28) < 0.1).sort((a, b) => ST0.sv(b).s - ST0.sv(a).s).map(noOf), [9, 10, 11, 12, 13], '右下の列は 9〜13 号');
      assert.deepStrictEqual(hutsW.filter((b) => Math.abs(ST0.sv(b).v - 38.5) < 0.1).sort((a, b) => ST0.sv(b).s - ST0.sv(a).s).map(noOf), [22, 23, 24, 25], '右下の列の裏は 22〜25 号');
      { const lifeW = JSON.parse(fs.readFileSync(path.join(TOWN_DIR, 'life.json'), 'utf8')), perW = {}; for (const k in lifeW) if (lifeW[k].home) perW[lifeW[k].home] = (perW[lifeW[k].home] || 0) + 1;
        assert.strictEqual(perW.hut_21, 4, '13 号（もとの 21 号）の住人はそのまま'); }
      }
      { const lifeW = JSON.parse(fs.readFileSync(path.join(TOWN_DIR, 'life.json'), 'utf8')); for (const k in lifeW) if (lifeW[k].home) assert.ok(hutsW.some((b) => b.id === lifeW[k].home), '住人の家がある ' + lifeW[k].home); }
      // 家でない建物から道への道は、縦・横だけ（斜めなし）。小屋の下を通らない。道につながる
      const homeRoadIdsT = (x) => RD.some((s) => s.kind === 'home' && s.id === x.id);
      const onMainT = (x) => { const i = ISX.islandAt(w0, x.x, x.z, 0); return i && i.id === 'main'; };
      for (const b of w0.buildings.filter((x) => x.type !== 'hut' && x.type !== 'plaza' && !/^coast/.test(String(x.plot)) && onMainT(x) && !homeRoadIdsT(x))) {
        const segs = TPm.streetLink(b, RD, ST0);
        for (const [p, q] of segs) {
          const a = ST0.sv(p), c = ST0.sv(q);
          assert.ok(Math.abs(a.s - c.s) < 0.05 || Math.abs(a.v - c.v) < 0.05, '建物からの道は縦か横 ' + b.id);
          for (let k = 1; k < 10; k++) { const m = { x: p.x + (q.x - p.x) * k / 10, z: p.z + (q.z - p.z) * k / 10 }; for (const h of w0.buildings.filter((x) => x.type === 'hut')) { const r = ST0.sv(h), t = ST0.sv(m); assert.ok(Math.abs(r.s - t.s) > 2.9 || Math.abs(r.v - t.v) > 2.9, `建物からの道が小屋の下を通らない ${b.id} ${h.id}`); } }
        }
        if (segs.length) { const e = segs[segs.length - 1][1]; assert.ok(RD.filter((s) => s.kind !== 'home').some((s) => segD(e, s) < 0.2), '建物からの道は道につながる ' + b.id); }
      }
      if (OLDTOWN) {
      const outer = w0.buildings.filter((b) => b.type === 'hut' && Math.abs(ST0.sv(b).v - 38.5) < 0.1);
      assert.ok(outer.length >= 4 && outer.every((b) => +b.id.split('_')[1] >= 22), '右下の列の裏に小屋 22 号〜');
      for (const b of outer) { const h = RD.find((s) => s.kind === 'home' && s.id === b.id); assert.ok(h && Math.abs(ST0.sv({ x: h.x1, z: h.z1 }).v - 33.25) < 0.1, b.id + ' は間の小道から'); assert.ok(Math.abs(Math.cos(b.rot - outer[0].rot)) > 0.99, b.id + ' は小道の方を向く'); }
      assert.ok(cfgTP.townPlan.districts.home.lanes.some((L) => L[0] === L[2] && Math.min(L[1], L[3]) <= 22 && Math.max(L[1], L[3]) >= 33.25), '間の小道は前の道につながる');
      }
      assert.ok(/skip: \(b\) => homeRoadIds\.has\(b\.id\) \|\| !!STREET/.test(fs.readFileSync(path.join(ROOT, 'js', 'town.js'), 'utf8')), '通りの町は前の町の輪の道（切れた土の輪）を作らない');
    }
    // テント：やめた（家のない人は たき火のそば）。テントで寝ていた 8 人は小屋 4号・5号に住む
    assert.strictEqual(TNm.tentCfg(cfgTP).on, false, 'テントはやめた');
    const life = JSON.parse(fs.readFileSync(path.join(TOWN_DIR, 'life.json'), 'utf8'));
    const vs = JSON.parse(fs.readFileSync(path.join(TOWN_DIR, 'villagers.json'), 'utf8'));
    assert.strictEqual(TNm.tentPlan(vs, life, cfgTP).tents, 0, 'テントを張らない');
    const per = {}; for (const k in life) if (life[k].home) per[life[k].home] = (per[life[k].home] || 0) + 1;
    for (const [h, n] of Object.entries(per)) { const b = w0.buildings.find((x) => x.id === h); assert.ok(b && n <= cfgTP.buildings[b.type].cap, h + ' の定員'); }
  });
  t('町割り：毎日の sim で、自動の小屋は住む区に、広場には木も岩も建物も置かない', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'town-plan-'));
    for (const f of fs.readdirSync(TOWN_DIR)) { const p = path.join(TOWN_DIR, f); if (fs.statSync(p).isFile()) fs.copyFileSync(p, path.join(dir, f)); else fs.cpSync(p, path.join(dir, f), { recursive: true }); }
    fs.copyFileSync(LIVE_CFG, path.join(dir, 'config.json')); // 設定は今の config.json
    fs.rmSync(path.join(dir, 'inbox'), { recursive: true, force: true });
    const w0 = STORE.readWorld(dir);
    // 番号の場所がもう小屋でうまっている時は、新しい方の 3 軒をどけておく（自動の小屋がそこに建つかを見る）
    { const c0 = JSON.parse(fs.readFileSync(path.join(dir, 'config.json'), 'utf8')), sq0 = Object.fromEntries(TPm.planSlots(w0, c0).filter((s) => s.zone === 'home').map((s) => [s.id, s.seq]));
      if (!TPm.pickSlot(w0, c0, 'home')) { const top = Math.max(...w0.buildings.filter((b) => b.type === 'hut').map((b) => sq0[b.plot] || 0)); w0.buildings = w0.buildings.filter((b) => !(b.type === 'hut' && sq0[b.plot] > top - 3)); STORE.writeWorld(dir, w0); } }
    const n0 = w0.buildings.length;
    const st = JSON.parse(fs.readFileSync(path.join(dir, 'state.json'), 'utf8'));
    st.res.wood = Math.max(st.res.wood, 300); st.store.log = Math.max(st.store.log || 0, 300); fs.writeFileSync(path.join(dir, 'state.json'), JSON.stringify(st)); // 小屋の材料を足しておく
    execFileSync(process.execPath, [path.join(ROOT, 'tools/sim.js'), '--days', '2'], { env: { ...process.env, TOWN_DATA: dir }, encoding: 'utf8' });
    const w = STORE.readWorld(dir), cfg = JSON.parse(fs.readFileSync(path.join(dir, 'config.json'), 'utf8'));
    const pl = TPm.plazaOf(w, cfg), hall = TPm.hallOf(w, cfg);
    const added = w.buildings.slice(n0);
    { const seqOf = Object.fromEntries(TPm.planSlots(w, cfg).filter((s) => s.zone === 'home').map((s) => [s.id, s.seq])); const hs = w.buildings.filter((b) => b.type === 'hut' && seqOf[b.plot]);
      hs.forEach((b, i) => assert.strictEqual(seqOf[b.plot], i + 1, `自動の小屋も番号の続きの場所（飛ばさない） ${b.id} ${b.plot}`));
      for (const b of hs) assert.ok(!(w.fields || []).some((f) => Math.hypot(f.x - b.x, f.z - b.z) < 5.5), '小屋に麦畑がかからない（野生の麦畑はどかした） ' + b.id); }
    // 家並み（1 人 1 軒）がある町は、4 人用の小屋を足さない。年表にも「小屋を建てた」を出さない（12/8 本人「自動の 4 人小屋はなくして」）
    if ((cfg.village || {}).top !== false) {
      assert.ok(!added.some((b) => b.type === 'hut'), '家並みのある町は自動の小屋を建てない');
      const H = JSON.parse(fs.readFileSync(path.join(dir, 'history.json'), 'utf8')), hl = Array.isArray(H) ? H : (H.events || H.list || []);
      assert.ok(!hl.slice(-200).some((h) => h && h.buildingType === 'hut' && h.auto && h.day > (st.day || 0)), '年表に自動の小屋を出さない');
    } else assert.ok(added.some((b) => b.type === 'hut'), '小屋が建った');
    for (const b of added) {
      const z = TPm.zoneOf(cfg, b.type);
      if (z === 'home' || z === 'work') assert.ok(String(b.plot).startsWith(z + ':') || (z === 'home' && (w.plots[b.plot] || {}).island), `${b.id} は${z}の区の場所 ${b.plot}`); // 区がうまったら橋の向こうの島の区画
      assert.ok(Math.hypot(b.x - pl.x, b.z - pl.z) > pl.r + 4, '広場に建たない ' + b.id);
    }
    for (const q of [pl, hall]) {
      assert.ok(!w.trees.some((t) => t.state !== 'removed' && Math.hypot(t.x - q.x, t.z - q.z) < q.r + 1), '広場・集会所の場所に木・切り株・苗木がない');
      assert.ok(!w.rocks.some((r) => r.hp > 0 && Math.hypot(r.x - q.x, r.z - q.z) < q.r + 1), '広場・集会所の場所に岩がない');
    }
    if (w0.buildings.length) assert.ok(w.buildings.find((b) => b.id === 'hut_0' && b.x === w0.buildings[0].x && b.z === w0.buildings[0].z), 'もう建っている小屋は動かさない');
    const H = JSON.parse(fs.readFileSync(path.join(dir, 'history.json'), 'utf8'));
    assert.ok(H.some((h) => h.type === 'first' && /町割りが決まった/.test(h.text)), '歴史に町割りが残る');
    fs.rmSync(dir, { recursive: true, force: true });
  });
}
t('拠点の投票：config の until を過ぎたら、0 日目のうちに受付（join.js）で決まる', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'town-base2-'));
  const cfg = liveCfg();
  cfg.baseVote.until = '2099-01-01 05:00';
  fs.writeFileSync(path.join(dir, 'config.json'), JSON.stringify(cfg));
  const env = { ...process.env, TOWN_DATA: dir };
  const node = (f, ...a) => execFileSync(process.execPath, [path.join(ROOT, f), ...a], { env, encoding: 'utf8' });
  node('tools/init.js');
  fs.mkdirSync(path.join(dir, 'inbox'));
  const inbox = path.join(dir, 'inbox', 'instagram.json');
  fs.writeFileSync(inbox, JSON.stringify({ joinComments: [], voteComments: [{ from: { id: '1', username: 'x1' }, text: '浜辺', timestamp: new Date().toISOString() }, { from: { id: '2', username: 'x2' }, text: 'A', timestamp: '2099-01-01T06:00:00+09:00' }] }));
  node('tools/join.js');
  let st = JSON.parse(fs.readFileSync(path.join(dir, 'state.json'), 'utf8'));
  assert.ok(st.votes.some((v) => v.kind === 'base') && st.votes[0].votes.A === 1, 'まだ締め切り前');
  node('tools/join.js', '--now', '2099-01-01T07:00:00+09:00');
  st = JSON.parse(fs.readFileSync(path.join(dir, 'state.json'), 'utf8'));
  const w = STORE.readWorld(dir);
  assert.ok(st.day === 0 && st.base && st.base.key === 'A' && st.base.votes.A === 1, '締め切りのあとのコメントは数えず、A に決まる');
  assert.ok(w.square.x === cfg.baseVote.candidates[0].x && !w.chest.day, '拠点は決まり、チェストは 1 日目に置く');
  fs.rmSync(dir, { recursive: true, force: true });
});

// ---------- りんごの木 ----------
t('りんごの木：木のおよそ 10 本に 1 本（場所で決まる・新しい島も）', () => {
  const TMa = require('../js/tilemap.js');
  let n = 0, a = 0;
  for (let j = -100; j < 100; j++) for (let i = -100; i < 100; i++) { n++; const tr = TMa.plainTree(i, j); if (tr.fruit === 'apple') a++; assert.deepStrictEqual(TMa.plainTree(i, j), tr, '同じマスは毎回同じ'); }
  assert.ok(a / n > 0.09 && a / n < 0.11, `マス全体の割合 ${(a / n).toFixed(3)}`);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'town-apple0-'));
  const env = { ...process.env, TOWN_DATA: dir };
  execFileSync(process.execPath, [path.join(ROOT, 'tools/init.js')], { env });
  const w = STORE.readWorld(dir), ap = w.trees.filter((x) => x.fruit === 'apple');
  assert.ok(w.trees.length > 50 && ap.length / w.trees.length > 0.05 && ap.length / w.trees.length < 0.17, `島の木 ${w.trees.length} 本のうち りんご ${ap.length} 本`);
  assert.ok(ap.every((x) => !x.appleWait && x.state === 'tree'), 'はじめは全部実っている');
  fs.rmSync(dir, { recursive: true, force: true });
});
t('りんごの木：前の形の world.json（fruit を持たない）も読める。そのまま 10 本に 1 本がりんごの木になる', () => {
  const TMa = require('../js/tilemap.js');
  const trees = [];
  for (let j = 0; j < 30; j++) for (let i = 0; i < 30; i += 2) trees.push({ ...TMa.plainTree(i, j), ...(i % 6 === 0 ? { size: 1.1 } : {}) });
  const old = TMa.encodeWorld({ size: 120, seaZ: 200, trees, rocks: [], bushes: [], buildings: [], fields: [] });
  for (const k in old.objs) delete old.objs[k].fruit; // 前の版は fruit を書かない
  const w = TMa.decodeWorld(JSON.parse(JSON.stringify(old)));
  assert.strictEqual(w.trees.length, trees.length, '木の数は同じ');
  assert.deepStrictEqual(w.trees.map((x) => x.id).sort(), trees.map((x) => x.id).sort(), '木の id も同じ');
  const ap = w.trees.filter((x) => x.fruit === 'apple').length;
  assert.ok(ap > 0 && ap < trees.length * 0.2, `りんごの木 ${ap} / ${trees.length}`);
  // もう一度保存しても、りんごの木のぶんで objs は増えない（場所から決まるので、書き足しは要らない）
  const again = TMa.encodeWorld(w);
  assert.deepStrictEqual(again.objs, TMa.encodeWorld({ size: 120, seaZ: 200, trees, rocks: [], bushes: [], buildings: [], fields: [] }).objs);
  // 本物の data/world.json も読める（読むだけ）
  const live = STORE.readWorld(TOWN_DIR);
  assert.ok(Array.isArray(live.trees) && live.trees.every((x) => x.fruit === undefined || x.fruit === 'apple'));
});
t('りんごの木：食べ物の村人がもぐ・りんごはチェストへ・日記「りんごの木を見つけた」・もいだ木は regrowDays 日でまた実る', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'town-apple-'));
  const cfg = liveCfg();
  const RG = cfg.apples.regrowDays;
  fs.writeFileSync(path.join(dir, 'config.json'), JSON.stringify(cfg));
  const env = { ...process.env, TOWN_DATA: dir };
  execFileSync(process.execPath, [path.join(ROOT, 'tools/init.js'), '--demo'], { env });
  const pickedOn = {}; // 木 → もいだ日
  let apples = 0, chestApple = 0;
  for (let d = 1; d <= 9; d++) {
    execFileSync(process.execPath, [path.join(ROOT, 'tools/sim.js'), '--demo', '--days', '1'], { env });
    const life = STORE.readLife(dir), w = STORE.readWorld(dir), st = JSON.parse(fs.readFileSync(path.join(dir, 'state.json'), 'utf8'));
    const today = new Set();
    for (const L of Object.values(life)) for (const c of HR.decodeHours(L.hours)) if (c.startsWith('ga:')) today.add(c.slice(3));
    assert.ok(today.size <= cfg.apples.perDay, '1 日に perDay 本まで');
    for (const id of today) {
      const tr = w.trees.find((x) => x.id === id);
      assert.ok(tr && tr.fruit === 'apple', 'もいだのはりんごの木 ' + id);
      if (tr.state === 'tree') assert.strictEqual(tr.appleWait, RG - 1, 'もいだ日の夜は、あと regrowDays-1 日');
      for (const d0 of pickedOn[id] || []) assert.ok(st.day - d0 >= RG, `${id} は ${d0} 日目にもいで、${st.day} 日目にまたもいだ（早すぎる）`);
      (pickedOn[id] = pickedOn[id] || []).push(st.day);
    }
    for (const L of Object.values(life)) apples = Math.max(apples, (L.items || {}).apple || 0);
    chestApple = Math.max(chestApple, (st.store || {}).apple || 0);
  }
  const ids = Object.keys(pickedOn);
  assert.ok(ids.length >= 2, 'りんごをもいだ木がある');
  assert.ok(ids.some((id) => pickedOn[id].length >= 2), '実がまたなって、同じ木からもう一度もいだ');
  assert.ok(apples > 0, 'もいだりんごが村人の記録にある');
  assert.ok(chestApple > 0, 'りんごがチェストに入った');
  const life = STORE.readLife(dir);
  const finders = Object.values(life).filter((L) => L.diary.some((e) => /りんごの木を見つけた/.test(e.text)));
  assert.ok(finders.length >= 1, '日記に「りんごの木を見つけた」');
  for (const L of finders) assert.strictEqual(L.diary.filter((e) => /りんごの木を見つけた/.test(e.text)).length, 1, '見つけたと書くのは 1 回だけ');
  assert.ok(JSON.parse(fs.readFileSync(path.join(dir, 'history.json'), 'utf8')).some((x) => /りんごの木を見つけた/.test(x.text)), '町の歴史にも');
  fs.rmSync(dir, { recursive: true, force: true });
});
t('りんごの木：切ると原木（＋なっていたりんご）。実の数え方はほかの木と同じ', () => {
  const src = fs.readFileSync(path.join(ROOT, 'tools/sim.js'), 'utf8');
  assert.ok(/o\.fruit === 'apple' && AP/.test(src) && /AP\.chop/.test(src), '切った時にりんごが落ちる');
  const cfg = liveCfg().apples;
  assert.ok(cfg.note && cfg.pick[0] >= 1 && cfg.pick[1] >= cfg.pick[0] && cfg.regrowDays >= 1 && cfg.perDay >= 1, 'config.json の apples');
  assert.strictEqual(HR.CODE_ACTION.ga, 'apple'); assert.ok(HR.WORK.has('apple')); assert.ok(HR.hourText({ action: 'apple' }).includes('りんご'));
});

// ---------- 「住みたい」の誕生日・好きな食べ物、ベッドの大きさと家の中のベッド ----------
t('住みたい：誕生日の読み取り（いろいろな書き方・全角・空白・「誕生日」のあるなし・道具や食べ物といっしょ）', () => {
  const forms = ['3/14', '03/14', '3-14', '3.14', '3月14日', '３月１４日', '3月14', '0314', '誕生日3/14', '誕生日は3月14日', '3/14生まれ', '3月14日生まれ',
    '３／１４', '０３１４', '3 / 14', '3 月 14 日', 'たんじょうび3/14', 'たんじょうびは 3.14', '誕生日 0314', '誕生日は ３月１４日', '2000/3/14'];
  for (const f of forms) for (const s of [f, '住みたい ' + f, '住みたい ピッケル ' + f + ' りんご', '住みたい 好きな食べ物魚 ' + f + ' 釣り', f + ' 住みたい 斧']) assert.strictEqual(P.parseBirthday(s), '03-14', s);
  const ok1 = { '住みたい ピッケル 誕生日12月25日 魚': '12-25', '住みたい 12-03': '12-03', '住みたい 誕生日は0229': '02-29', '住みたい 誕生日 7.7': '07-07', '住みたい 1/5生まれ': '01-05' };
  for (const [k, v] of Object.entries(ok1)) assert.strictEqual(P.parseBirthday(k), v, k);
  // ありえない日・書いていない時は読まない
  for (const k of ['住みたい', '住みたい ピッケル', '住みたい りんご', '13/40', '住みたい 13/40', '住みたい 2月30日', '住みたい 13/1', '住みたい 0/5', '住みたい 1340', '住みたい 4月31日', '住みたい 3.14.15']) assert.strictEqual(P.parseBirthday(k), null, k);
  // 道具と食べ物もいっしょに読める
  const cfg = liveCfg();
  for (const s of ['住みたい ピッケル 3/14 りんご', '住みたい 0314 ピッケル りんご', '住みたい りんご 誕生日は3月14日 ピッケル']) {
    assert.strictEqual(P.parseStartTool(s, cfg.startTools), 'pickaxe', s); assert.strictEqual(P.parseFood(s), 'りんご', s); assert.strictEqual(P.parseBirthday(s), '03-14', s);
  }
});
t('住みたい：好きな食べ物の読み取り（町の食べ物・言いかえ・書いた言葉）', () => {
  const ok1 = { '住みたい 誕生日3月14日 好きな食べ物りんご': 'りんご', '住みたい 3/14 リンゴ': 'りんご', '住みたい ピッケル 誕生日12月25日 魚': '魚', '住みたい 釣り 刺身すき': '魚', '住みたい ベリー': '木の実', '住みたい 好物は卵焼き': 'たまご', '住みたい 好きな食べ物はカレーです': 'カレー', '住みたい 好きな食べ物：ﾗｰﾒﾝ': 'ラーメン', '住みたい パン': 'パン' };
  for (const [k, v] of Object.entries(ok1)) assert.strictEqual(P.parseFood(k), v, k);
  // 書いていない・知らない言葉だけ・悪い言葉・長すぎは読まない（自動の食べ物になる）
  for (const k of ['住みたい', '住みたい ピッケル', '住みたい よろしく', '住みたいですし', 'クリスマスに住みたい', '住みたい 好きな食べ物 バーカ', '住みたい 好きな食べ物 あいうえおかきくけこさしす', '住みたい 好きな食べ物 http://x.example']) assert.strictEqual(P.parseFood(k), null, k);
});
t('住みたい：道具・誕生日・食べ物をいっしょに書ける（あとのコメントが勝つ・書いていない物は前のまま）', () => {
  const cfg = liveCfg();
  const cm = (id, text, ts) => ({ from: { id, username: 'u' + id }, text, timestamp: ts });
  const regs = P.registrationsFrom([
    cm('1', '住みたい ピッケル 誕生日12月25日 魚', '2026-11-01T00:00:00Z'),
    cm('2', '住みたい 3/14 りんご', '2026-11-01T00:00:00Z'),
    cm('2', '住みたい 釣り', '2026-11-02T00:00:00Z'),
    cm('3', '住みたい', '2026-11-01T00:00:00Z'),
  ], '住みたい', cfg.startTools);
  const by = Object.fromEntries(regs.map((r) => [r.igId, r]));
  assert.deepStrictEqual([by['1'].startTool, by['1'].birthday, by['1'].food], ['pickaxe', '12-25', '魚']);
  assert.deepStrictEqual([by['2'].startTool, by['2'].birthday, by['2'].food], ['fishing_rod', '03-14', 'りんご']);
  assert.ok(!by['3'].birthday && !by['3'].food && !by['3'].startTool);
});
t('住みたい：1 つのコメントにまとめて（1 行・改行・名札つき・MBTI）', () => {
  const cfg = liveCfg();
  const pc = (s) => P.parseCommentProfile(s, { word: '住みたい', startTools: cfg.startTools });
  const one = (s, bd, food, mbti, at) => { const p = pc(s); assert.deepStrictEqual([p.birthday, p.food, p.mbti, p.mbtiAT], [bd, food, mbti, at], s); };
  one('住みたい ピッケル 12月11日 リンゴ', '12-11', 'りんご', undefined, undefined);
  one('住みたい ピッケル 12/11 りんご INFP', '12-11', 'りんご', 'INFP', undefined);
  one('住みたい\nピッケル\n12/11\nりんご\nINFP', '12-11', 'りんご', 'INFP', undefined);
  one('住みたい、ピッケル、12/11、カレー、enfp-t', '12-11', 'カレー', 'ENFP', 'T');
  one('住みたい ピッケル 12/11 カレー', '12-11', 'カレー', undefined, undefined);
  one('住みたい 誕生日 12/11 好きな食べ物 ラーメン MBTI INFP-A', '12-11', 'ラーメン', 'INFP', 'A');
  one('住みたい ＩＮＴＪ', undefined, undefined, 'INTJ', undefined);
  one('住みたい infpt 3/14', '03-14', undefined, 'INFP', 'T');
  one('住みたい ピッケル 12/11 よろしく', '12-11', undefined, undefined, undefined); // あいさつは食べ物にしない
  one('住みたい ピッケル よろしくお願いします カレー', undefined, 'カレー', undefined, undefined); // あいさつを除いて残った 1 語
  one('住みたい カレー', undefined, 'カレー', undefined, undefined); // 町にない物もそのまま（日付・MBTI がなくてもよい）
  one('住みたい12/11カレー', '12-11', 'カレー', undefined, undefined); // 続けて書いても日付・住みたいで区切る
  one('住みたいピッケル12月11日カレー', '12-11', 'カレー', undefined, undefined);
  one('住みたいピッケル12月11日カレーINFP', '12-11', 'カレー', 'INFP', undefined);
  one('住みたい斧ラーメン', undefined, 'ラーメン', undefined, undefined);
  for (const s of ['住みたい', '住みたいです！', 'わたしも住みたい', 'ぜひ住みたい！', '島に住みたい', '住みたい よろしく', '住みたい ピッケル 楽しそう', '住みたい たろうさん', '住みたい 😊✨', '住みたい 12時に見た', '住みたい http://x.example/curry', '住みたい あいうえおかきくけこさしす', '住みたい ピッケル です'])
    assert.strictEqual(pc(s).food, undefined, s);
  one('住みたい 12/11 カレー ラーメン', '12-11', undefined, undefined, undefined); // 2 つ残ったらどちらか分からない
  one('住みたい 12時に見た', undefined, undefined, undefined, undefined);
  one('住みたい https://example.com/ENTJ/3/14', undefined, undefined, undefined, undefined); // URL の中は読まない
  one('住みたい #INFP @entj_cat', undefined, undefined, undefined, undefined);
  one('住みたい 12/11 バーカ', '12-11', undefined, undefined, undefined); // 悪い言葉
  one('住みたい 12/11 🍎✨ りんご', '12-11', 'りんご', undefined, undefined);
  for (const s of ['INFOMATION', 'ENTJS', 'XNFP', 'information']) assert.strictEqual(P.parseMbti(s), null, s);
  // config.mbtiOn が false の時は MBTI を読まない
  assert.strictEqual(P.parseCommentProfile('住みたい INFP', { mbti: false }).mbti, undefined);
  const regs = P.registrationsFrom([{ from: { id: '1', username: 'a' }, text: '住みたい\n斧\n12/11\nりんご\nINFP', timestamp: '2026-11-01T00:00:00Z' }], '住みたい', cfg.startTools);
  assert.deepStrictEqual([regs[0].startTool, regs[0].birthday, regs[0].food, regs[0].mbti], ['axe', '12-11', 'りんご', 'INFP']);
});
t('住みたい：住んだあとのコメントでプロフィールを変える（道具は変えない・あとが勝つ・古いコメントで戻さない）', () => {
  const cfg = liveCfg();
  const o = { word: '住みたい', startTools: cfg.startTools };
  const cm = (id, text, ts) => ({ from: { id, username: 'u' + id }, text, timestamp: ts });
  const vs = [];
  const c1 = [cm('1', '住みたい ピッケル', '2026-11-01T00:00:00Z')];
  for (const r of P.registrationsFrom(c1, '住みたい', cfg.startTools)) P.upsertVillager(vs, { ...r, joined: 'x', joinedDay: 1, source: 'comment' }, new Set());
  P.applyCommentProfiles(vs, c1, o); P.fillJoinProfile(vs[0]);
  const v = vs[0];
  assert.strictEqual(v.startTool, 'pickaxe');
  assert.ok(!v.mbti, 'MBTI は自動で入れない');
  // あとから：名札つき・MBTI だけ・住みたい つき
  const c2 = [...c1, cm('1', '誕生日 12/11', '2026-11-02T00:00:00Z'), cm('1', 'MBTI ENFP', '2026-11-02T01:00:00Z'), cm('1', '好きな食べ物 カレー', '2026-11-02T02:00:00Z')];
  assert.ok(P.applyCommentProfiles(vs, c2, o));
  assert.deepStrictEqual([v.birthday, v.mbti, v.profile.food, v.startTool], ['12-11', 'ENFP', 'カレー', 'pickaxe']);
  const c3 = [...c2, cm('1', '住みたい 釣り 3/14 りんご', '2026-11-03T00:00:00Z'), cm('1', 'INFP-T', '2026-11-03T01:00:00Z')];
  P.applyCommentProfiles(vs, c3, o);
  assert.deepStrictEqual([v.birthday, v.profile.food, v.mbti, v.mbtiAT, v.startTool], ['03-14', 'りんご', 'INFP', 'T', 'pickaxe'], '道具は変わらない');
  assert.strictEqual(vs.length, 1, '住み直さない');
  // ログインで直した値は、同じ（古い）コメントを読み直しても戻さない
  v.birthday = '05-05';
  assert.strictEqual(P.applyCommentProfiles(vs, c3, o), 0);
  assert.strictEqual(v.birthday, '05-05');
  // 住んだあとのコメントで、名札のない日付・会話・お祝いは読まない。住んでいない人は何もしない
  P.applyCommentProfiles(vs, [...c3, cm('1', '12/24楽しみ！', '2026-11-04T00:00:00Z'), cm('1', '誕生日おめでとう 1/1', '2026-11-04T01:00:00Z'), cm('1', 'りんごおいしそう', '2026-11-04T02:00:00Z'), cm('1', 'https://x.com/ENTJ', '2026-11-04T03:00:00Z'), cm('9', '誕生日 1/2', '2026-11-04T00:00:00Z')], o);
  assert.deepStrictEqual([v.birthday, v.profile.food, v.mbti, vs.length], ['05-05', 'りんご', 'INFP', 1]);
  // mbtiOn: false なら MBTI は変えない
  P.applyCommentProfiles(vs, [cm('1', 'MBTI ESTJ', '2026-11-05T00:00:00Z')], { ...o, mbti: false });
  assert.strictEqual(v.mbti, 'INFP');
});
t('住みたい：何も書いていない人には、名前から決まった誕生日と町の食べ物（同じ人はいつも同じ・ある値は変えない）', () => {
  const mk = () => { const vs = []; P.upsertVillager(vs, { igId: '55', username: 'kaze', joinedDay: 0, source: 'comment' }, new Set()); return vs[0]; };
  const a = mk(), b = mk();
  assert.ok(/^\d{2}-\d{2}$/.test(a.birthday) && a.birthday === b.birthday, '同じ人は同じ誕生日');
  assert.ok(a.profile.food && a.profile.food === b.profile.food, '同じ人は同じ食べ物');
  assert.ok(P.FOODS.some((f) => f.auto && f.name === a.profile.food), '町にある食べ物');
  // いろいろな人：ありえる日・ばらける
  const days = new Set(), foods = new Set();
  for (let i = 0; i < 60; i++) { const k = 'k' + i, bd = P.autoBirthday(k), [m, d] = bd.split('-').map(Number); assert.ok(m >= 1 && m <= 12 && d >= 1 && d <= 31 && !(m === 2 && d > 28), bd); days.add(bd); foods.add(P.autoFood(k)); }
  assert.ok(days.size > 30 && foods.size >= 5);
  // コメントに書いてあればそれを使う
  const vs = []; const v = P.upsertVillager(vs, { igId: '56', username: 'mizu', joinedDay: 0, source: 'comment', birthday: '03-14', food: 'カレー' }, new Set());
  assert.deepStrictEqual([v.birthday, v.profile.food], ['03-14', 'カレー']);
  // 足すだけ：前からいる人（ryusei01040505 の形）に足す。もう一度でも変わらない。ログインで入れた値は変えない
  const old = { key: '51dd020030', source: 'comment', startTool: 'pickaxe', display: 'x' };
  assert.strictEqual(P.fillJoinProfile(old), true);
  const snap = JSON.stringify(old);
  assert.strictEqual(P.fillJoinProfile(old), false); assert.strictEqual(JSON.stringify(old), snap);
  // あとから誕生日を書いたら、自動の値から書いた値へ。ログインで入れた値（自動と違う値）は、コメントで変えない
  const g = { key: 'g1', source: 'comment', birthday: '01-01', profile: { food: 'うどん' } };
  P.fillJoinProfile(g, { birthday: '05-05', food: 'りんご' });
  assert.deepStrictEqual([g.birthday, g.profile.food], ['01-01', 'うどん']);
  const au = { key: 'g2', source: 'comment' }; P.fillJoinProfile(au); P.fillJoinProfile(au, { birthday: '05-05', food: 'りんご' });
  assert.deepStrictEqual([au.birthday, au.profile.food], ['05-05', 'りんご']);
  // フォロワー一覧から来た人（コメントでない）には入れない
  const fv = []; P.upsertVillager(fv, { username: 'follow_only', joinedDay: 1 }, new Set());
  assert.ok(!fv[0].birthday && !fv[0].profile);
  // ログインのプロフィールで食べ物を書かなくても、前の食べ物は消えない
  const pv = [{ key: 'p1', source: 'comment', profile: { food: 'りんご' } }];
  PR.applyProfiles(pv, { p1: { color: '#112233' } }, {}, FIELDS);
  assert.deepStrictEqual(pv[0].profile, { color: '#112233', food: 'りんご' });
});
t('住みたい：join.js で入った人に誕生日・食べ物が入り、前からいる人にも足される', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'town-bday-'));
  const cfg = liveCfg();
  cfg.startAt = null;
  fs.writeFileSync(path.join(dir, 'config.json'), JSON.stringify(cfg));
  const env = { ...process.env, TOWN_DATA: dir };
  const node = (f, ...a) => execFileSync(process.execPath, [path.join(ROOT, f), ...a], { env, encoding: 'utf8' });
  node('tools/init.js', '--seed', 'bd', '--start', '2026-11-01', '--fixed-base');
  // 前からいる人（誕生日・食べ物なし）
  fs.writeFileSync(path.join(dir, 'villagers.json'), JSON.stringify([{ key: '51dd020030', igId: P.igHash('8000'), name: 'old_one', userHash: P.userHash('old_one'), skin: 1, joined: '2026-11-26', joinedDay: 0, source: 'comment', startTool: 'pickaxe' }]));
  fs.mkdirSync(path.join(dir, 'inbox'));
  const cm = (id, u, text) => ({ from: { id, username: u }, text, timestamp: '2026-11-27T01:00:00Z' });
  fs.writeFileSync(path.join(dir, 'inbox', 'instagram.json'), JSON.stringify({ joinComments: [cm('8001', 'a_san', '住みたい 誕生日3月14日 好きな食べ物りんご'), cm('8002', 'b_san', '住みたい ピッケル 誕生日12月25日 魚'), cm('8003', 'c_san', '住みたい')] }));
  node('tools/join.js', '--now', '2026-11-27T10:00:00+09:00');
  const vs = JSON.parse(fs.readFileSync(path.join(dir, 'villagers.json'), 'utf8'));
  const by = Object.fromEntries(vs.map((v) => [v.name, v]));
  assert.deepStrictEqual([by.a_san.birthday, by.a_san.profile.food], ['03-14', 'りんご']);
  assert.deepStrictEqual([by.b_san.birthday, by.b_san.profile.food, by.b_san.startTool], ['12-25', '魚', 'pickaxe']);
  assert.deepStrictEqual([by.c_san.birthday, by.c_san.profile.food], [P.autoBirthday(by.c_san.key), P.autoFood(by.c_san.key)]);
  assert.deepStrictEqual([by.old_one.birthday, by.old_one.profile.food, by.old_one.startTool], [P.autoBirthday('51dd020030'), P.autoFood('51dd020030'), 'pickaxe'], '前からいる人にも足す');
  // 称号：いちばん最初に住んだ人（old_one）だけに「はじまりの村人」。歴史と日記に 1 回だけ
  const titleCheck = () => {
    const vs2 = JSON.parse(fs.readFileSync(path.join(dir, 'villagers.json'), 'utf8'));
    // 「はじまりの村人」だけを見る（日が進むと、鉄を初めて掘った人などの別の称号はつくことがある）
    assert.deepStrictEqual(vs2.filter((v) => (v.titles || []).includes('first_villager')).map((v) => [v.name, v.titles.filter((x) => x === 'first_villager')]), [['old_one', ['first_villager']]]);
    const h = JSON.parse(fs.readFileSync(path.join(dir, 'history.json'), 'utf8')).filter((x) => x.type === 'title' && /はじまりの村人/.test(x.text));
    assert.strictEqual(h.length, 1); assert.strictEqual(h[0].text, 'old_one に称号『はじまりの村人』がおくられた。');
    const dy = STORE.readLife(dir)['51dd020030'].diary;
    assert.strictEqual(dy.filter((e) => e.text.includes('称号「はじまりの村人」をもらった')).length, 1, '本人の日記に 1 回');
  };
  titleCheck();
  node('tools/join.js', '--now', '2026-11-27T10:15:00+09:00'); titleCheck(); // もう一度動かしても増えない
  node('tools/sim.js', '--days', '2'); titleCheck(); // 日が進んでも、ほかの人にはおくらない
  fs.rmSync(dir, { recursive: true, force: true });
});
t('称号：config の一覧・最初に住んだ 1 人だけ（来た順）・すでにおくった称号はおくらない', () => {
  const TT = require('../tools/titles');
  const cfg = liveCfg();
  const first = cfg.titles.list.find((x) => x.id === 'first_villager');
  assert.ok(cfg.titles.note && first && first.name === 'はじまりの村人' && first.desc === 'はじまり島に最初に住んだ人' && first.auto === 'first');
  const mk = () => ({ config: cfg, villagers: [{ key: 'b', display: 'B', joinedDay: 1, joined: '2026-11-02' }, { key: 'a', display: 'A', joinedDay: 0, joined: '2026-11-26' }, { key: 'c', display: 'C', joinedDay: 0, joined: '2026-11-26' }, { key: 'w', display: 'W', joinedDay: 5 }], life: { a: { diary: [{ day: 1, date: 'x', text: 'きょう。' }] }, b: { diary: [] }, c: { diary: [] } }, history: [] });
  const S = mk();
  const r = TT.awardTitles(S, { day: 1, date: 'x' });
  assert.deepStrictEqual(r.map((x) => x.v.key), ['a'], '0 日目に来た人のうち、先に来た人');
  assert.deepStrictEqual(S.villagers.find((v) => v.key === 'a').titles, ['first_villager']);
  assert.strictEqual(S.life.a.diary.length, 1); assert.ok(S.life.a.diary[0].text.endsWith('称号「はじまりの村人」をもらった（はじまり島に最初に住んだ人）。'), '今日の日記の後ろ');
  assert.strictEqual(TT.awardTitles(S, { day: 2, date: 'y' }).length, 0, '2 回目はない');
  // 持っていた人が町を出ても、ほかの人にはおくらない
  S.villagers.splice(1, 1); assert.strictEqual(TT.awardTitles(S, { day: 3, date: 'z' }).length, 0);
  // ページの表示（common.js の titleBadges）は説明を title 属性に入れ、文字はエスケープ
  const src = fs.readFileSync(path.join(ROOT, 'js/common.js'), 'utf8');
  assert.ok(/export const titleBadges/.test(src) && /esc\(b\.name/.test(src) && /export function badgeList/.test(src));
  assert.ok(/titleBadges\(v, D\.config, L\)/.test(fs.readFileSync(path.join(ROOT, 'people.html'), 'utf8')), '住人一覧にバッジ');
  assert.ok(/badgeList\(v, D\.config\)/.test(fs.readFileSync(path.join(ROOT, 'js/villager.js'), 'utf8')), '村人ページにバッジ');
  // 町のタップで出るカードは短くした（バッジは名札の★と、くわしくのページで見る）
  assert.ok(!/titleBadges\(v, config, L\)/.test(fs.readFileSync(path.join(ROOT, 'js/town.js'), 'utf8')), '町のカードは短く（バッジはくわしくのページ）');
});
t('称号バッジ：config の形・絵がある・自動でおくる決まり（1 人 1 回だけ）', () => {
  const TT = require('../tools/titles');
  const cfg = liveCfg();
  const L = cfg.titles.list, ids = L.map((x) => x.id);
  assert.strictEqual(new Set(ids).size, ids.length, 'id が重ならない');
  const AUTO = ['first', 'nth', 'count', 'allFish', 'days', 'friends', 'fishRecord', 'bridge', 'home', 'firstItem', 'referrals', 'tnLeague'];
  for (const x of L) {
    if (x.auto === 'firstItem') assert.ok(x.item && cfg.items[x.item], x.id + ' の item');
    assert.ok(/^[a-z0-9_]+$/.test(x.id) && x.name && x.desc, x.id + ' の名前と説明');
    assert.ok(!x.auto || AUTO.includes(x.auto), x.id + ' の auto');
    if (x.auto && x.auto !== 'first') assert.ok(x.how, x.id + ' のもらい方');
    if (['count', 'days', 'friends', 'nth', 'allFish', 'referrals'].includes(x.auto)) assert.ok(x.n > 0, x.id + ' の n');
    if (x.auto === 'count') assert.ok(x.stat, x.id + ' の stat');
    if (x.img) assert.ok(fs.existsSync(path.join(ROOT, x.img)), x.id + ' の絵 ' + x.img);
  }
  assert.ok(L.length >= 7, '称号は 7 つ以上');
  // 古い形（img・how・n がない称号）でも動く
  assert.strictEqual(TT.awardTitles({ config: { titles: { list: [{ id: 'z', name: 'Z', auto: 'first' }] } }, villagers: [{ key: 'a', display: 'A', joinedDay: 0 }], life: { a: { diary: [] } }, history: [] }, { day: 1, date: 'x' }).length, 1);
  assert.strictEqual(TT.awardTitles({ config: {}, villagers: [], life: {}, history: [] }, { day: 1, date: 'x' }).length, 0, 'titles がない config');
  // はじめてのダイヤ：町の歴史の「見つけた」でいちばん前の人。2 回目はおくらない
  {
    const S = { config: { titles: { list: [{ id: 'fd', name: 'FD', auto: 'firstItem', item: 'diamond' }] } }, villagers: [{ key: 'a', display: 'A', joinedDay: 0 }, { key: 'b', display: 'B', joinedDay: 0 }], life: { a: { diary: [], items: { diamond: 3 } }, b: { diary: [] } }, history: [{ type: 'find', who: ['b'], item: 'diamond' }] };
    const got = TT.awardTitles(S, { day: 2, date: 'x' });
    assert.deepStrictEqual(got.map((g) => g.v.key), ['b'], '歴史で先に見つけた人');
    assert.strictEqual(TT.awardTitles(S, { day: 3, date: 'x' }).length, 0, '1 人だけ');
    const S2 = { config: S.config, villagers: [{ key: 'a', display: 'A', joinedDay: 0 }], life: { a: { diary: [], items: { diamond: 1 } } }, history: [] };
    assert.strictEqual(TT.awardTitles(S2, { day: 1, date: 'x' }).length, 1, '歴史にない時は持っている人');
    const S3 = { config: S.config, villagers: [{ key: 'a', display: 'A', joinedDay: 0 }], life: { a: { diary: [] } }, history: [] };
    assert.strictEqual(TT.awardTitles(S3, { day: 1, date: 'x' }).length, 0, 'まだだれも持っていない');
  }
  // 数え方
  assert.strictEqual(TT.statCount({ items: { fish_funa: 3, fish_koi: 2, apple: 9, old_boot: 4 } }, 'items.fish_*'), 5, '* は前が同じ物を足す');
  assert.strictEqual(TT.statCount({ items: { apple: 9 } }, 'items.apple'), 9);
  assert.strictEqual(TT.statCount({}, 'items.apple'), 0);
  assert.strictEqual(TT.statCount({ built: [1, 2] }, 'built'), 2);
  // 自動でおくる
  const FISH = Object.keys(cfg.items).filter((k) => k.startsWith('fish_'));
  const allBy = (n) => Object.fromEntries(FISH.map((k) => [k, n]));
  const mk = () => ({
    config: cfg,
    villagers: [
      { key: 'a', display: 'A', joinedDay: 0, titles: ['first_villager'] },
      { key: 'b', display: 'B', joinedDay: 0 },
      { key: 'c', display: 'C', joinedDay: 20 },
      { key: 'w', display: 'W', joinedDay: 99 },
    ],
    life: {
      a: { diary: [{ day: 30, date: 'x', text: 'きょう。' }], items: { fish_funa: 12, fish_koi: 8, apple: 49 }, fishedBy: allBy(500), home: null },
      b: { diary: [], items: { apple: 50 }, home: 'h1' },
      c: { diary: [], items: { fish_funa: 19, old_boot: 5 }, fishedBy: { ...allBy(900), [FISH[0]]: 499 } },
      w: { diary: [], items: { apple: 500 } },
    },
    history: [],
    state: { fishing: { top: { fish_koi: [[60, 'c', 3], [50, 'a', 2]] } }, expansion: { north: { crew: ['b'] } } },
    social: { pairs: { 'a|b': { s: 45 }, 'a|c': { s: 25 }, 'a|w': { s: 1 } } },
  });
  const S = mk();
  const got = (k) => (S.villagers.find((v) => v.key === k).titles || []).slice().sort();
  const cfgN = (id) => cfg.titles.list.find((x) => x.id === id);
  // 友だちの数は config の n。ここでは 2 人まで下げて確かめる
  const cfg2 = JSON.parse(JSON.stringify(cfg)); cfg2.titles.list.find((x) => x.id === 'popular').n = 2; S.config = cfg2;
  const r = TT.awardTitles(S, { day: 30, date: 'x' });
  assert.ok(r.length > 0);
  assert.deepStrictEqual(got('a'), ['angler', 'first_villager', 'old_timer', 'popular'].sort(), 'a：全部の魚 500 匹・30 日・友だち 2 人（りんご 49 はまだ）');
  assert.deepStrictEqual(got('b'), ['apple_lover', 'bridge_builder', 'homeowner', 'old_timer'].sort(), 'b：りんご 50・橋・家・30 日');
  assert.deepStrictEqual(got('c'), ['big_catch'], 'c：コイの 1 位（1 種類だけ 499 匹なので釣り名人はまだ・10 日）');
  assert.deepStrictEqual(got('w'), [], 'まだ住んでいない人にはおくらない');
  assert.ok(cfgN('angler').auto === 'allFish' && cfgN('angler').n === 500 && cfgN('big_catch').live === true && cfgN('old_timer').n === 30);
  const hs = S.history.filter((h) => h.type === 'title');
  assert.strictEqual(new Set(hs.map((h) => h.title)).size, hs.length, '歴史は称号ごとに 1 行');
  assert.strictEqual(hs.reduce((s, h) => s + h.who.length, 0), r.length, 'もらった人は全員 who に入る');
  assert.strictEqual(hs.find((h) => h.title === 'old_timer').text, 'A、B に称号『古株』がおくられた。', '同じ日の人はまとめる');
  assert.ok(S.life.a.diary[0].text.startsWith('きょう。') && S.life.a.diary[0].text.includes('称号「釣り名人」をもらった'), '今日の日記の後ろに書く');
  // 2 回目はおくらない（同じ日も次の日も）。大物ハンター（live）は 1 位をとられると外れる
  assert.strictEqual(TT.awardTitles(S, { day: 30, date: 'x' }).length, 0, '同じ日にもう一度');
  S.state.fishing.top.fish_koi = [[70, 'b', 31]];
  const r2 = TT.awardTitles(S, { day: 31, date: 'y' });
  assert.deepStrictEqual(r2.map((x) => [x.v.key, x.title.id]), [['b', 'big_catch']], '新しい 1 位にだけ');
  assert.ok(!got('c').includes('big_catch'), 'c の大物ハンターは外れる');
  assert.strictEqual(TT.awardTitles(S, { day: 32, date: 'z' }).length, 0);
  // 1 位を取りもどしたら、また付く（町の歴史には 2 回目は書かない）
  const nh = S.history.length;
  S.state.fishing.top.fish_koi = [[80, 'c', 33]];
  TT.awardTitles(S, { day: 33, date: 'w' });
  assert.ok(got('c').includes('big_catch') && !got('b').includes('big_catch'), '取りもどした');
  assert.strictEqual(S.history.length, nh, '取りもどしは歴史に書かない');
  // n 人目の村人
  const many = { config: { items: {}, titles: { list: [{ id: 'v3', name: '3 人目', auto: 'nth', n: 3 }] } }, villagers: ['p', 'q', 'r', 's'].map((k, i) => ({ key: k, display: k, joinedDay: i })), life: { p: {}, q: {}, r: {}, s: {} }, history: [] };
  assert.strictEqual(TT.awardTitles(many, { day: 1, date: 'x' }).length, 0, 'まだ 2 人');
  assert.strictEqual(TT.awardTitles(many, { day: 5, date: 'x' })[0].v.key, 'r', '3 人目');
  assert.strictEqual(TT.awardTitles(many, { day: 6, date: 'x' }).length, 0, '1 人だけ');
  // state・social がない時（15 分ごとの受付）は、それを使う称号を飛ばす
  const S3 = mk(); delete S3.state; delete S3.social;
  TT.awardTitles(S3, { day: 30, date: 'x' });
  assert.ok(!S3.villagers.some((v) => (v.titles || []).some((id) => ['big_catch', 'bridge_builder', 'popular'].includes(id))));
  assert.ok(S3.villagers.find((v) => v.key === 'b').titles.includes('apple_lover'), '数で決まる称号はおくる');
  // ページ
  const page = fs.readFileSync(path.join(ROOT, 'badges.html'), 'utf8');
  assert.ok(/nav\('badges\.html'\)/.test(page) && /config\.titles/.test(page) && /config\.badges/.test(page), 'バッジのページ');
  assert.ok(/\['badges\.html', 'バッジ'\]/.test(fs.readFileSync(path.join(ROOT, 'js/common.js'), 'utf8')), 'ナビにバッジ');
  assert.ok(/awardTitles\(\{[^}]*state[^}]*social/.test(fs.readFileSync(path.join(ROOT, 'tools/sim.js'), 'utf8')), 'sim は一日の終わりに state と social も渡す');
});
t('ベッド：前より小さい（はば・高さ 75%、長さ 80%）。寝る人の頭はまくら側の板の内側', () => {
  const BD = require('../js/beds.js');
  assert.ok(Math.abs(BD.BED.w - 1.9 * 0.75) < 1e-9 && Math.abs(BD.BED.l - 3.8 * 1.0) < 1e-9 && BD.BED.h < 0.6);
  for (const chibi of [false, true]) for (const yaw of [0, Math.PI / 2, Math.PI, -Math.PI / 2]) {
    const bed = { cx: 10, cz: -4, yaw };
    const s = BD.sleeperOnBed(bed, chibi), len = chibi ? BD.BODY_LEN.chibi : BD.BODY_LEN.normal;
    // 頭のてっぺん＝足から yaw の反対へ体の長さ。まくら側の板（中心から -l/2）より内側で、まくらの上
    const hx = s.x - Math.sin(yaw) * len, hz = s.z - Math.cos(yaw) * len;
    const along = (hx - bed.cx) * Math.sin(yaw) + (hz - bed.cz) * Math.cos(yaw);
    assert.ok(along > -BD.BED.l / 2 + 0.12 && along < -BD.BED.l / 2 + 0.5, '頭はまくら側の板のすぐ内側 ' + along);
  }
  // 部品はベッドの大きさの中
  for (const [w, h, d, x, y, z] of BD.bedParts()) assert.ok(Math.abs(x) + w / 2 <= BD.BED.w / 2 + 1e-9 && Math.abs(z) + d / 2 <= BD.BED.l / 2 + 1e-9);
});
t('ベッド：家ができたら家の中（床の中に並べる）。家がないうちはテントの中（town.js）', () => {
  const BD = require('../js/beds.js');
  const cfg = liveCfg();
  const look = cfg.buildings.house.look;
  for (const rot of [0, Math.PI / 2, Math.PI, 0.6]) {
    const b = { id: 'h1', type: 'house', x: 20, z: 8, rot };
    for (let slot = 0; slot < 4; slot++) {
      const bd = BD.bedInHouse(b, look, slot);
      assert.ok(bd.inside, '家の中');
      for (const c of BD.bedCorners(bd)) assert.ok(BD.insideHouse(c, b, look, 0.05), `ベッドの角が家の壁の中 rot=${rot} slot=${slot}`);
    }
    // 2 人目は 1 人目と重ならない（横に並ぶ）
    const a0 = BD.bedInHouse(b, look, 0), a1 = BD.bedInHouse(b, look, 1);
    assert.ok(Math.hypot(a0.cx - a1.cx, a0.cz - a1.cz) >= BD.BED.w);
  }
  const src = fs.readFileSync(path.join(ROOT, 'js/town.js'), 'utf8');
  assert.ok(/if \(p\.homeB\) \{[\s\S]{0,200}bedInHouse\(p\.homeB/.test(src), '家があれば家の中のベッド');
  assert.ok(/p\.bedAt\.inside \? \{ x: p\.home\.x/.test(src), '家の中のベッドで寝る人は外から見えない（家の扉まで歩いて入る）');
  assert.ok(/filter\(\(p\) => !p\.bedAt\.inside\)/.test(src), '家の中のベッドは描かない');
  assert.ok(!/'Zz 寝ている'/.test(src) &&!/sleeptag/.test(src), '家の上に「Zz 寝ている」の札は出さない');
  const css = fs.readFileSync(path.join(ROOT, 'css/style.css'), 'utf8');
  assert.ok(/body:not\(\.showhuttag\) \.btag\.huttag \{ display: none/.test(css), '小屋の番号札はふだん出さない');
});
t('テント：家のない人は大きいテントの中（1 つに perTent 人、maxTents まで）。ベッドはテントか家の中だけ。入れない人はたき火のそば', () => {
  const TN = require('../js/tents.js'), BD = require('../js/beds.js');
  const cfg0 = liveCfg(), cfg = { ...cfg0, tent: { ...cfg0.tent, on: true } }; // 本番はテントをやめた（on: false）。テントの形・割り当ては on の時の決まり
  assert.strictEqual(TN.tentPlan([{ key: 'a' }], { a: {} }, cfg0).tents, cfg0.tent && cfg0.tent.on === false ? 0 : 1, 'on: false ならテントを張らない');
  const { perTent, maxTents } = TN.tentCfg(cfg);
  assert.ok(perTent >= 3 && maxTents >= 1, 'config の tent');
  const vs = Array.from({ length: perTent * maxTents + 3 }, (_, i) => ({ key: 'v' + i }));
  const life = Object.fromEntries(vs.map((v, i) => [v.key, { home: i === 0 ? 'h1' : null, bed: i === 5 ? 1 : 0 }]));
  const one = TN.tentPlan(vs.slice(1, 3), life, cfg);
  assert.strictEqual(one.tents, 1, '人が少なければテントは 1 つ');
  const pl = TN.tentPlan(vs, life, cfg);
  assert.strictEqual(pl.tents, maxTents);
  assert.ok(!pl.slot.v0 && !pl.outside.includes('v0'), '家のある人はテントに入らない');
  assert.deepStrictEqual(pl.slot.v5, { tent: 0, i: 0 }, 'ベッドを持っている人が先');
  assert.strictEqual(pl.outside.length, vs.length - 1 - perTent * maxTents, 'いっぱいの人はたき火のそば');
  // 寝床（ベッド・敷物）と寝ている人は、テントの壁の中（両はし・奥の壁・口にかからない）
  for (const sq of [{ x: 0, z: -1 }, { x: 14, z: -28 }]) for (const t of TN.tentCandidates(sq, perTent)) {
    for (let i = 0; i < perTent; i++) {
      const bd = TN.tentBed(t, i, perTent);
      for (const c of BD.bedCorners(bd)) assert.ok(TN.inTent(t, c.x, c.z, -0.08), 'ベッドの角がテントの中');
      for (const chibi of [false, true]) {
        const f = BD.sleeperOnBed(bd, chibi), L = chibi ? BD.BODY_LEN.chibi : BD.BODY_LEN.normal;
        assert.ok(TN.inTent(t, f.x, f.z, -0.08) && TN.inTent(t, f.x - Math.sin(f.yaw) * L, f.z - Math.cos(f.yaw) * L, -0.08), '寝ている人の足と頭がテントの中');
      }
      if (i) { const b0 = TN.tentBed(t, i - 1, perTent); assert.ok(Math.hypot(bd.cx - b0.cx, bd.cz - b0.cz) >= BD.BED.w + 0.2, 'となりの寝床と重ならない'); }
    }
  }
  // 形：三角屋根で入口は村人の背より高い。ベッドは奥の壁にかからず、足の先と前の壁の間を体の横はば（1.9）で通れる
  const T = TN.TENT;
  assert.ok(T.ridgeH > T.doorH && T.doorH >= 4 && T.door >= 2.2, '入口・てっぺんの高さ');
  assert.ok(TN.BED_U - BD.BED.l / 2 >= -T.depth / 2 + T.wall + 0.2, 'ベッドが奥の壁にかからない');
  assert.ok(TN.AISLE_U - 0.95 >= TN.BED_U + BD.BED.l / 2 + 0.2 && TN.AISLE_U + 0.95 <= T.depth / 2 - T.wall, '通り道のはば');
  { const t = TN.tentCandidates({ x: 0, z: 0 }, perTent)[0], bd = TN.tentBed(t, 0, perTent), ex = TN.tentExit(t, { x: bd.cx, z: bd.cz });
    assert.ok(TN.inTent(t, ex[1].x, ex[1].z) && !TN.inTent(t, ex[2].x, ex[2].z, 0.5), '出る道は入口の内がわ → 外'); }
  // テントどうしも重ならない
  const cs = TN.tentCandidates({ x: 0, z: 0 }, perTent);
  for (let a = 0; a < cs.length; a++) for (let b = 0; b < cs.length; b++) if (a !== b) for (const u of [-1, 0, 1]) for (const v of [-1, 0, 1]) {
    const q = TN.tentPoint(cs[a], u * cs[a].depth / 2, v * cs[a].len / 2);
    assert.ok(!TN.inTent(cs[b], q.x, q.z, -0.05), `テント ${a} と ${b} が重なる`);
  }
  const src = fs.readFileSync(path.join(ROOT, 'js/town.js'), 'utf8');
  assert.ok(/tentBed\(s\.t, s\.i, tentP\.perTent\)/.test(src) && !/ConeGeometry\(1, 1\.4, 4\)/.test(src), '町の画面：ベッドはテントの寝床の所（1 人 1 つの小さいテントはやめた）');
  const sim = fs.readFileSync(path.join(ROOT, 'tools/sim.js'), 'utf8');
  assert.ok(/tentNow\(\)\.slot/.test(sim) && /テントの中で敷物にくるまって眠った/.test(sim), 'sim：テントの中で寝る');
});
t('拠点の候補：A 浜辺・B 池・C 森 は島の陸の上で、たがいに 40 以上はなれ、それぞれの場所らしい', () => {
  const cfg = liveCfg();
  const IL = require('../tools/island_layout.js'), ISX2 = require('../js/island.js');
  const [A, B, C] = cfg.baseVote.candidates;
  const w = IL.buildIslandWorld({ seed: 'town', ores: {}, gather: null, debris: [], candidates: [A, B, C] });
  const m = w.islands[0];
  for (const c of [A, B, C]) assert.ok(ISX2.shoreDist(m, c.x, c.z) >= 15, '岸から 15 以上 ' + c.name);
  for (const [a, b] of [[A, B], [B, C], [A, C]]) assert.ok(Math.hypot(a.x - b.x, a.z - b.z) >= 40, `${a.name} と ${b.name} がはなれている`);
  assert.ok(ISX2.shoreDist(m, A.x, A.z) < 20 + (m.r - 50) && A.z > 25, 'A は南の砂浜のそば'); // はじまり島を広げた分（半径 50 → 55）だけ岸が遠い
  assert.ok(Math.hypot(B.x - w.pond.x, B.z - w.pond.z) < 17, 'B は池のそば');
  assert.ok(C.z < -20 && ISX2.bridgeDist(w.bridges[0], C.x, C.z) < 30, 'C は北（森と橋のほう）');
  for (const c of [A, B, C]) assert.ok(IL.basePlots(w, c).filter((p) => !p.island).length >= 16, '家を建てる区画が足りる ' + c.name);
  assert.ok(!cfg.baseVote.candidates.some((c) => /港/.test(c.desc)), '島に港はない');
});

// ---------- 釣った魚の大きさ・釣りランキング ----------
t('釣り：魚の大きさは魚ごとの範囲の中。大きいのはめったに出ない（大物はまれ）', () => {
  const FZ = require('../tools/fishsize');
  const { makeRng } = require('../tools/rand');
  const cfg = liveCfg();
  const sizes = cfg.fishing.sizes;
  const fishKinds = cfg.fishing.fish.map(([k]) => k).concat(cfg.hours.nightFish.map(([k]) => k));
  for (const k of fishKinds) assert.ok(sizes[k], '大きさの範囲がある ' + k);
  for (const [k, s] of Object.entries(sizes)) {
    assert.ok(cfg.items[k], '魚がある ' + k);
    assert.ok(s.min < s.max && s.max < s.bigMax, '範囲 ' + k);
    const R = makeRng('fishtest:' + k), N = 20000;
    let hi = 0, big = 0;
    for (let i = 0; i < N; i++) {
      const cm = FZ.rollSize(s, R);
      assert.ok(cm >= s.min && cm <= s.bigMax, `${k} ${cm}cm が範囲の外`);
      if (cm > s.max) big++;
      else if (cm > s.min + (s.max - s.min) * 0.75) hi++;
    }
    assert.ok(hi / N < 0.2, `${k}：大きい方の 1/4 は少ない ${hi / N}`);
    assert.ok(big / N > s.bigP * 0.5 && big / N < s.bigP * 1.6, `${k}：大物は bigP くらい ${big / N}`);
  }
  // 同じ種なら同じ大きさ
  assert.strictEqual(FZ.rollSize(sizes.fish_koi, makeRng('x')), FZ.rollSize(sizes.fish_koi, makeRng('x')));
});
t('釣り：ランキングは魚ごとに上位だけ。前の記録をこえた時だけ「島の新記録」。村人ごとの一番は魚ごとに 1 つ', () => {
  const FZ = require('../tools/fishsize');
  const st = {}, L = {};
  assert.strictEqual(FZ.addCatch(st, L, 'a', 'fish_funa', 20, 1, 3).record, false, 'はじめの 1 匹は記録あつかいにしない');
  let r = FZ.addCatch(st, L, 'b', 'fish_funa', 25, 2, 3);
  assert.ok(r.record && r.prev === 20, '大きいのが釣れたら新記録');
  assert.strictEqual(FZ.addCatch(st, L, 'c', 'fish_funa', 25, 3, 3).record, false, '同じ大きさは新記録ではない');
  FZ.addCatch(st, L, 'd', 'fish_funa', 10, 3, 3);
  FZ.addCatch(st, L, 'e', 'fish_funa', 22, 4, 3);
  assert.deepStrictEqual(st.fishing.top.fish_funa, [[25, 'b', 2], [25, 'c', 3], [22, 'e', 4]], '大きい順・同じなら先の人・3 匹まで');
  assert.strictEqual(st.fishing.catches, 5);
  const Lv = {};
  FZ.addCatch(st, Lv, 'a', 'fish_koi', 30, 5);
  assert.strictEqual(FZ.addCatch(st, Lv, 'a', 'fish_koi', 28, 6).best, false);
  FZ.addCatch(st, Lv, 'a', 'fish_koi', 41, 7);
  assert.deepStrictEqual(Lv.fishBest, { fish_koi: [41, 7] });
});
t('釣り：町を進めると大きさつきで記録され、データは小さいまま（ページ・歴史・日記・町の画面）', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'town-fish-'));
  fs.copyFileSync(path.join(ROOT, 'data', 'config.json'), path.join(dir, 'config.json'));
  const env = { ...process.env, TOWN_DATA: dir };
  execFileSync(process.execPath, [path.join(ROOT, 'tools/init.js'), '--demo'], { env });
  execFileSync(process.execPath, [path.join(ROOT, 'tools/sim.js'), '--demo', '--days', '20'], { env });
  const rd = (f) => JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8'));
  const cfg = rd('config.json'), st = rd('state.json'), hist = rd('history.json'), life = STORE.readLife(dir);
  const sizes = cfg.fishing.sizes, keep = cfg.fishing.rankKeep;
  assert.ok(st.fishing && st.fishing.catches > 0, '魚が釣れて数えられている');
  for (const [k, list] of Object.entries(st.fishing.top)) {
    assert.ok(list.length <= keep, '上位だけ');
    for (let i = 0; i < list.length; i++) {
      const [cm, key, day] = list[i];
      assert.ok(cm >= sizes[k].min && cm <= sizes[k].bigMax && typeof key === 'string' && day >= 1 && day <= 20);
      if (i) assert.ok(list[i - 1][0] >= cm, '大きい順');
    }
  }
  assert.ok(JSON.stringify(st.fishing).length < 6000, '記録は小さい ' + JSON.stringify(st.fishing).length);
  const nk = Object.keys(sizes).length;
  let withBest = 0;
  for (const L of Object.values(life)) if (L.fishBest) { withBest++; assert.ok(Object.keys(L.fishBest).length <= nk); }
  assert.ok(withBest > 0, '村人ごとの一番');
  const recs = hist.filter((h) => h.type === 'fish');
  for (const h of recs) {
    assert.ok(/^.+が \d+(\.\d)?cm の.+を釣った！ 島の新記録$/.test(h.text), h.text);
    const top = st.fishing.top[h.item];
    assert.ok(top && top[0][0] >= h.cm, '記録は今の一番以下');
  }
  // 同じ日・同じ魚の新記録は 1 行
  assert.strictEqual(new Set(recs.map((h) => h.day + h.item)).size, recs.length);
  // ページ：ナビに釣り、fish.html、村人ページ、町の画面の「+1 フナ 23cm」
  assert.ok(/\['rank\.html', 'ランキング'\]/.test(fs.readFileSync(path.join(ROOT, 'js/common.js'), 'utf8')));
  const page = fs.readFileSync(path.join(ROOT, 'fish.html'), 'utf8');
  assert.ok(/state\.fishing/.test(page) && /v\.display/.test(page), 'ランキングは表示名（かくしている人はあだ名）');
  assert.ok(/fishBest/.test(fs.readFileSync(path.join(ROOT, 'js/villager.js'), 'utf8')));
  const town = fs.readFileSync(path.join(ROOT, 'js/town.js'), 'utf8'), chr = fs.readFileSync(path.join(ROOT, 'js/character.js'), 'utf8');
  assert.ok(/today \|\| \{\}\)\.fish/.test(town));
  // 釣ったあと魚を持ち上げて見せる（大きさは cm で決める）・頭の上の札と新記録・村人カードのいちばんの大物
  assert.ok(/pose = 'showfish'/.test(town) && /pose === 'showfish'/.test(chr), '持ち上げて見せる動き');
  // いちばんの大物は、町のカードを短くしたので「くわしく」のページ（villager.js）に出す
  assert.ok(/'新記録！'/.test(town) && /bestFishText\(L, D\.config\)/.test(fs.readFileSync(path.join(ROOT, 'js', 'villager.js'), 'utf8')), '新記録の札・くわしくのページ');
  assert.ok(/fishLenPx = \(cm\) =>/.test(chr), '魚の模型の長さは cm から');
  // 今日の魚に新記録の印（3 つ目が 1）がある時は、町の画面の「新記録！」に使う
  for (const L of Object.values(life)) for (const e of ((L.today || {}).fish || [])) assert.ok(typeof e[0] === 'string' && e[1] > 0 && (e.length === 2 || e[2] === 1));
  fs.rmSync(dir, { recursive: true, force: true });
});
t('釣り：魚は池・海べ・夜で 17 種（激レアのサメも）。どの魚にも名前・食べ物の値・大きさ・絵・持ち上げる模型の色がある', () => {
  const cfg = liveCfg(), FC = cfg.fishing;
  const chr = fs.readFileSync(path.join(ROOT, 'js/character.js'), 'utf8');
  const keys = (l) => (l || []).map(([k]) => k);
  const pond = keys(FC.fish), sea = keys(FC.seaFish), all = new Set([...pond, ...sea, ...keys(FC.seaNightFish), ...keys(cfg.hours.nightFish)]);
  assert.ok(all.size >= 14, '魚の種類 ' + all.size);
  assert.ok(['fish_dojou', 'fish_bluegill', 'fish_ugui'].every((k) => pond.includes(k)), '池の魚');
  assert.ok(['fish_aji', 'fish_saba', 'fish_tai', 'fish_mebaru', 'fish_kasago', 'fish_maguro'].every((k) => sea.includes(k)), '海の魚');
  assert.ok(!sea.some((k) => pond.includes(k)), '池と海べで、昼の魚は分かれている');
  for (const k of all) {
    const it = cfg.items[k];
    assert.ok(it && /^[ァ-ヶー]+$/.test(it.name) && it.value.food > 0 && it.value.food <= 2, k + ' の名前と食べ物の値');
    const s = FC.sizes[k]; assert.ok(s && s.min < s.max && s.max < s.bigMax && s.bigP > 0 && s.bigP <= 0.02, k + ' の大きさ');
    assert.ok(cfg.spendOrder.food.includes(k), k + ' は食べ物として使う');
    assert.ok(new RegExp(k + ': \\[0x').test(chr), k + ' の模型の色');
    const png = fs.readFileSync(path.join(ROOT, 'icons', k + '.png'));
    assert.ok(png.readUInt32BE(16) === 16 && png.readUInt32BE(20) === 16, k + ' の絵は 16x16');
  }
  // マグロはごくまれな大物：海の中で 1% より出にくく、サメの次に大きい
  const w = Object.fromEntries(FC.seaFish), wSum = Object.values(w).reduce((a, b) => a + b, 0), maxBig = Math.max(...Object.values(FC.sizes).map((s) => s.bigMax));
  assert.ok(w.fish_maguro / wSum < 0.01 && FC.sizes.fish_maguro.bigMax === Math.max(...Object.entries(FC.sizes).filter(([k]) => k !== 'fish_same').map(([, s]) => s.bigMax)));
  // サメは激レア：海の魚の中で 0.5% より出にくく、ほかのどの魚の 3 分の 1 より出にくい。いちばん大きく、食べ物の値もいちばん上。図鑑・持ち物で ★激レア（rarity: legend）
  assert.ok(w.fish_same > 0 && w.fish_same / wSum < 0.005, 'サメの出やすさ ' + w.fish_same / wSum);
  for (const [k, n] of Object.entries(w)) if (k !== 'fish_same') assert.ok(w.fish_same * 3 <= n, 'サメは ' + k + ' よりずっとまれ');
  assert.ok(!keys(FC.seaNightFish).includes('fish_same') && !pond.includes('fish_same'), 'サメは昼の海べだけ');
  assert.ok(FC.sizes.fish_same.bigMax === maxBig && FC.sizes.fish_same.min > FC.sizes.fish_maguro.min && FC.sizes.fish_same.max > FC.sizes.fish_maguro.max, 'サメはいちばん大きい');
  assert.ok(cfg.items.fish_same.name === 'サメ' && cfg.items.fish_same.rarity === 'legend' && cfg.items.fish_same.value.food >= cfg.items.fish_maguro.value.food);
  assert.ok(/fish_same: \{ shark: true \}/.test(chr) && /if \(look\.shark\)/.test(chr), 'サメの模型は三角の背びれ・三日月の尾');
  assert.ok(cfg.badges.list.fish_same && cfg.badges.list.fish_same.stat === 'fishedBy.fish_same', 'サメ釣りのバッジ');
  assert.ok(/fish_same/.test(fs.readFileSync(path.join(ROOT, 'tools/sim.js'), 'utf8')), 'はじめてのサメは島の出来事に残る');
  assert.ok(/★激レア/.test(fs.readFileSync(path.join(ROOT, 'fish.html'), 'utf8')), '図鑑に激レアの印');
  // 夜だけの魚（昼の表にない）が海べに 1 種
  assert.ok(keys(FC.seaNightFish).some((k) => !sea.includes(k) && !pond.includes(k)), '夜の海べだけの魚');
});
t('釣り：島の町は日ごとに海べか池で釣る。海べでは海の魚、池では池の魚（日記・今していること・町の画面）', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'town-sea-'));
  fs.copyFileSync(path.join(ROOT, 'data', 'config.json'), path.join(dir, 'config.json'));
  const env = { ...process.env, TOWN_DATA: dir };
  execFileSync(process.execPath, [path.join(ROOT, 'tools/init.js'), '--demo'], { env });
  const rd = (f) => JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8'));
  const wd = rd('world.json'); if (!wd.islands || !wd.pond) return; // 前の形の町・池のない町は片方だけ
  const cfg = rd('config.json'), FC = cfg.fishing;
  const pondK = new Set([...FC.fish, ...cfg.hours.nightFish].map(([k]) => k)), seaK = new Set([...FC.seaFish, ...FC.seaNightFish].map(([k]) => k));
  const seen = { sea: 0, pond: 0 };
  for (let d = 0; d < 4; d++) { // 5 日ずつ進めて、その日の釣りを見る
    execFileSync(process.execPath, [path.join(ROOT, 'tools/sim.js'), '--demo', '--days', '5'], { env });
    const life = STORE.readLife(dir), today = rd('state.json').day;
    for (const L of Object.values(life)) {
      const fh = (Array.isArray(L.hours) ? L.hours : String(L.hours || '').split(',')).map((c) => c.replace(/\*\d+$/, '')).filter((c) => /^f(:|$)/.test(c));
      const fish = ((L.today || {}).fish || []).map((e) => e[0]);
      if (!fh.length) continue;
      const atSea = fh.includes('f:sea');
      assert.ok(fh.every((c) => (c === 'f:sea') === atSea), '1 日の釣り場は 1 つ');
      for (const k of fish) assert.ok(atSea ? seaK.has(k) : pondK.has(k), (atSea ? '海べ' : '池') + 'で ' + k);
      seen[atSea ? 'sea' : 'pond']++;
      const dl = (L.diary || []).find((x) => x.day === today);
      if (dl && /で釣りを/.test(dl.text)) assert.ok(atSea ? !/池で釣り/.test(dl.text) : !/海べで釣り/.test(dl.text), dl.text);
    }
  }
  // 20 日の間に、海の魚も池の魚も記録に入る
  const tops = Object.keys(rd('state.json').fishing.top);
  assert.ok(tops.some((k) => seaK.has(k)) && tops.some((k) => pondK.has(k) && !seaK.has(k)), '海の魚と池の魚 ' + tops.join(' ') + ' ' + JSON.stringify(seen));
  // 今していること・町の画面
  const HRm = fs.readFileSync(path.join(ROOT, 'js/hours.js'), 'utf8'), town = fs.readFileSync(path.join(ROOT, 'js/town.js'), 'utf8');
  assert.ok(/海べで釣りをしている/.test(HRm) && /seaSpotOf\(p\.v\.key\)/.test(town) && /a\.target === 'sea'/.test(town));
  fs.rmSync(dir, { recursive: true, force: true });
});

// ---------- 鍛冶屋と鍛冶職人・防具 ----------
const SMT = require('../js/smithing.js');
const smithRun = (() => {
  let cache = null;
  return () => {
    if (cache) return cache;
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'town-smith-'));
    fs.copyFileSync(path.join(ROOT, 'data', 'config.json'), path.join(dir, 'config.json'));
    const env = { ...process.env, TOWN_DATA: dir };
    const node = (...a) => execFileSync(process.execPath, a.map((x, i) => (i === 0 ? path.join(ROOT, x) : x)), { env, encoding: 'utf8' });
    node('tools/init.js', '--demo');
    node('tools/sim.js', '--demo', '--days', '4');
    const before = { life: STORE.readLife(dir), st: JSON.parse(fs.readFileSync(path.join(dir, 'state.json'), 'utf8')), w: STORE.readWorld(dir) };
    // 鍛冶屋を建てたことにして（前の日に建った）、チェストに羊毛・鉄・石炭・丸石を足す
    const w = before.w, st = before.st;
    w.buildings.push({ id: 'smithy_t', type: 'smithy', x: w.square.x + 14, z: w.square.z + 3, rot: 0, day: st.day, builders: [], variant: 0 });
    w.buildings.push({ id: 'workbench_t', type: 'workbench', x: w.square.x - 14, z: w.square.z + 3, rot: 0, day: st.day, builders: [], variant: 0 });
    STORE.writeWorld(dir, w);
    Object.assign(st.store, { wool: 20, iron: 12, coal: 6, cobble: 40, log: 30 });
    fs.writeFileSync(path.join(dir, 'state.json'), JSON.stringify(st));
    const store0 = { ...st.store };
    node('tools/sim.js', '--demo', '--days', '2');
    const after = { life: STORE.readLife(dir), st: JSON.parse(fs.readFileSync(path.join(dir, 'state.json'), 'utf8')), hist: JSON.parse(fs.readFileSync(path.join(dir, 'history.json'), 'utf8')) };
    fs.rmSync(dir, { recursive: true, force: true });
    return (cache = { before, after, store0 });
  };
})();
t('鍛冶：鍛冶屋ができるまでは、だれも鍛冶職人にならない（sm の時間も防具もない）', () => {
  const { before } = smithRun();
  assert.ok(!before.st.smiths, 'state.smiths はまだない');
  for (const L of Object.values(before.life)) {
    assert.ok(!L.smith && !L.gear, '鍛冶職人の印も防具もない');
    assert.ok(!HR.decodeHours(L.hours).some((c) => c.startsWith('sm')), 'sm の時間はない');
  }
  assert.ok(!before.st.pool.includes('smithy') || before.st.day >= RCFG.smithing.unlock.minDay, '作業台と倉庫が建つ前は候補に入らない');
});
t('鍛冶：鍛冶屋が建つと 1 人が鍛冶職人になり、チェストの材料で防具・道具を作る（材料が減る・装備は life.json に残る）', () => {
  const { after, store0 } = smithRun();
  assert.strictEqual((after.st.smiths || []).length, 1, '鍛冶職人は 1 人');
  const sk = after.st.smiths[0], SL = after.life[sk];
  assert.ok(SL.smith, '鍛冶職人の印');
  assert.ok(HR.decodeHours(SL.hours).some((c) => c === 'sm:smithy_t') || after.hist.some((h) => h.smith), '鍛冶屋で打った時間がある');
  const made = after.hist.filter((h) => h.smith);
  assert.ok(made.length >= 1 && made.length <= 2 * RCFG.smithing.perDay, `作った数 ${made.length}（1 日 perDay まで）`);
  assert.ok(after.hist.some((h) => /鍛冶職人になった/.test(h.text)), '歴史に「鍛冶職人になった」');
  assert.ok(made.every((h) => /鍛冶職人の.+(に|、自分の).+を作った/.test(h.text)), made.map((h) => h.text).join('\n'));
  const geared = Object.values(after.life).filter((L) => L.gear && Object.keys(L.gear).length);
  assert.ok(geared.length >= 1, '防具を身につけた人がいる（life.json の gear）');
  for (const L of geared) for (const [slot, it] of Object.entries(L.gear)) assert.strictEqual(RCFG.smithing.armor[it].slot, slot);
  // 材料が減った（羊毛か鉄）
  assert.ok((after.st.store.wool || 0) < store0.wool || (after.st.store.iron || 0) < store0.iron, '羊毛か鉄鉱石が使われた');
  assert.ok((after.st.store.wool || 0) >= RCFG.smithing.keep.wool || store0.wool < RCFG.smithing.keep.wool, '羊毛は keep の分を残す');
  // 日記に作った物が出る
  const diaryHit = Object.values(after.life).some((L) => (L.diary || []).some((d) => /作ってくれた|鍛冶屋で/.test(d.text)));
  assert.ok(diaryHit, '日記に「鍛冶屋で〜を作った」「作ってくれた」');
});
t('鍛冶：pickJob は見張り（剣）を先に、材料が足りない物は作らない。革の防具（革がない）は作れない', () => {
  const cfg = RCFG, CR = require('../tools/craft');
  const people = [
    { key: 'a', L: { inv: [{ item: 'stone_pickaxe', dur: 50 }], slots: 3, gear: {} }, guard: false },
    { key: 'g', L: { inv: [{ item: 'wood_sword', dur: 20 }], slots: 3, gear: {} }, guard: true },
  ];
  const r = SMT.pickJob({ store: { wool: 10 }, people, config: cfg, built: ['workbench', 'smithy'], CR });
  assert.ok(r.job && r.job.to === 'g' && r.job.type === 'armor', '見張りの防具が先');
  assert.ok(r.job.store.wool < 10 && r.job.store.wool >= cfg.smithing.keep.wool);
  const none = SMT.pickJob({ store: { leather: 0, wool: 2 }, people, config: cfg, built: ['workbench'], CR });
  assert.ok(!none.job, '羊毛は keep を残すので作れない・ほかの材料もない');
  const lea = SMT.pickJob({ store: { leather: 9 }, people: [{ key: 'x', L: { inv: [], slots: 3, gear: { head: 'iron_cap', body: 'iron_mail', feet: 'iron_boots' } } }], config: cfg, built: [], CR });
  assert.ok(!lea.job, '鉄の防具より弱い革は作らない');
  assert.ok(!cfg.items.leather.value.wood && /柵の中/.test(cfg.items.leather.note) && cfg.hunting.leather.cow, '革は柵の中の動物をしとめた時だけ手に入る');
  assert.strictEqual(SMT.smithyUnlocked(cfg.smithing, ['workbench'], 99), false);
  assert.strictEqual(SMT.smithyUnlocked(cfg.smithing, ['workbench', 'storehouse'], cfg.smithing.unlock.minDay), true);
});
t('鍛冶：防具は夜の敵の攻撃を少しへらす。防具のない人は前と同じ戦い', () => {
  const CBm = require('../js/combat.js'), C = RCFG.combat;
  const run = (armor, seed) => CBm.fightNight({ mobs: [{ type: 'zombie' }, { type: 'zombie' }, { type: 'skeleton' }], guards: [{ key: 'g', weapon: null, shield: false, ...(armor ? { armor } : {}) }], C, rng: CBm.seededRng('arm' + seed) });
  let plain = 0, armored = 0;
  for (let s = 0; s < 60; s++) {
    const a = run(0, s), b = run(0, s);
    assert.deepStrictEqual(a, b, '同じ種なら同じ');
    const per = (F) => (F.taken.g || 0) / Math.max(1, F.log.filter((e) => e.to).length);
    plain += per(a); armored += per(run(6, s));
  }
  assert.ok(armored < plain * 0.9, `1 回のダメージの平均が減る ${(plain / 60).toFixed(2)} → ${(armored / 60).toFixed(2)}`);
  assert.strictEqual(SMT.armorDef({ head: 'wool_cap', body: 'iron_mail' }, RCFG.smithing), 3);
  assert.ok(SMT.armorBlockP(100, C) <= C.armorMax);
});
t('鍛冶：前のデータ（gear も smith もない life）も読める。装備の名前・見た目は空', () => {
  const L = { inv: [{ item: 'wood_axe', dur: 10 }], slots: 3 };
  assert.deepStrictEqual(SMT.gearNames(L, RCFG.items), ['木の斧']);
  assert.strictEqual(SMT.armorDef(undefined, RCFG.smithing), 0);
  assert.deepStrictEqual(SMT.armorLook(undefined, RCFG.smithing), {});
  assert.deepStrictEqual(SMT.gearNames({ inv: [], gear: { body: 'wool_shirt' } }, RCFG.items), ['羊毛の服']);
  assert.strictEqual(HR.parseCode('sm:smithy_3').action, 'smith');
  assert.ok(/鍛冶/.test(HR.hourText(HR.parseCode('sm:smithy_3'))));
});

// ---------- 投稿の URL → 投稿の ID（Graph API はにせ物で） ----------
const asyncTests = [];
const at = (name, fn) => asyncTests.push([name, fn]);
at('インスタのアカウント：config.json の account の 1 か所から読む・引っ越しの案内は前の島でログインしていた人だけ', async () => {
  const href = (p) => require('url').pathToFileURL(path.join(ROOT, p)).href;
  const IGA = await import(href('js/igaccount.js'));
  const AN = await import(href('js/accountnotice.js'));
  const SS = await import(href('js/session.js'));
  const W = require('../tools/welcome');
  const cfg = liveCfg();
  assert.strictEqual(cfg.account, '@minade_island', 'config.account');
  assert.ok(!('instagram' in cfg), 'アカウント名のキーは account の 1 か所だけ');
  const withName = (u) => ({ ...cfg, account: u });
  // 空・名前に使えない字：リンクもお知らせも出さない
  for (const u of ['', '  ', 'a b', 'x/y']) {
    assert.strictEqual(IGA.igUser(withName(u)), '', u); assert.strictEqual(IGA.igProfileUrl(withName(u)), '', u);
    assert.strictEqual(AN.moveHtml(withName(u)), '', u); assert.strictEqual(IGA.fillAccount('{account} をフォロー', withName(u)), '', u);
  }
  const c1 = withName('@new_acct.1');
  assert.strictEqual(IGA.igUser(c1), 'new_acct.1');
  assert.strictEqual(IGA.igProfileUrl(c1), 'https://www.instagram.com/new_acct.1/');
  // DM の案内の {account}
  const how = IGA.fillAccount(cfg.dm.howTo, c1);
  assert.ok(how.includes('@new_acct.1') && !how.includes('{account}'));
  // ログインの印（js/session.js）：ID でログインした印（town.idme）と前のリンクの印（town.me）を見分ける
  const A = 'A'.repeat(32), B = 'B'.repeat(32);
  const store = (o) => (k) => (k in o ? o[k] : null);
  const until = SS.oldUntilMs(cfg);
  assert.strictEqual(until, Date.parse('2026-12-12T00:00:00+09:00'), '前のリンクは 12/11 23:59（日本時間）まで');
  assert.strictEqual(SS.oldUntilText(cfg), '12月11日（金）');
  const before = Date.parse('2026-12-11T23:59:30+09:00'), after = Date.parse('2026-12-12T00:00:00+09:00');
  const stOld = SS.readStore(store({ 'town.me': A }), ''), stId = SS.readStore(store({ 'town.me': A, 'town.idme': B }), ''), stNone = SS.readStore(store({}), '');
  assert.deepStrictEqual([stOld.old, stOld.id], [A, null]);
  // 期限の前：前のリンクの印もログイン中。後：ログインしていない（印は残す）
  assert.strictEqual(SS.sessionToken(cfg, stOld, before), A); assert.strictEqual(SS.sessionKind(cfg, stOld, before), 'old');
  assert.strictEqual(SS.sessionToken(cfg, stOld, after), null, '12/12 0:00 から前のリンクの印ではログインしていない');
  assert.strictEqual(SS.readStore(store({ 'town.me': A }), '').old, A, '前の印は消さない');
  assert.strictEqual(SS.sessionToken({}, stOld, before), null, '期限が書いていなければ前の印は使わない');
  // ID でログインした印は、前の印があってもいつでもログイン中・案内は出さない
  assert.strictEqual(SS.sessionToken(cfg, stId, before), B); assert.strictEqual(SS.sessionToken(cfg, stId, after), B); assert.strictEqual(SS.sessionKind(cfg, stId, after), 'id');
  assert.strictEqual(SS.sessionToken(cfg, stNone, before), null);
  // URL の ?me=（前のリンク）ではログインしない。?idme= は ID の印（ホーム画面のアプリ）
  assert.strictEqual(SS.sessionToken(cfg, SS.readStore(store({}), '?me=' + A), after), null);
  assert.strictEqual(SS.sessionToken(cfg, SS.readStore(store({}), '?me=' + A), before), null, 'URL の ?me= ではログインしない（前のリンクはなくした）');
  assert.strictEqual(SS.sessionKind(cfg, SS.readStore(store({}), '?idme=' + B), after), 'id');
  // 前の版で ID ログインした端末（town.loginById）：town.me の印を town.idme に写す
  const wrote = {}; const stMig = SS.readStore(store({ 'town.me': A, 'town.loginById': '1' }), '', (k, v) => { wrote[k] = v; });
  assert.strictEqual(SS.sessionKind(cfg, stMig, after), 'id'); assert.deepStrictEqual(wrote, { 'town.idme': A });
  // 引っ越しの案内：前の島の印がある・まだ新しい ID でログインしていない端末だけ・1 日 1 回（期限の後も出す）
  const md = c1;
  const now = Date.parse('2026-12-05T03:00:00Z');
  assert.strictEqual(AN.moveDue(md, { ...stOld, now }), true, '前の印でログイン中・まだ出していない');
  assert.strictEqual(AN.moveDue(md, { ...stOld, now: after }), true, '期限の後（ログインは外れた）も案内は出す');
  assert.strictEqual(AN.moveDue(md, { ...stNone, now }), false, 'ログインしていない人には出さない');
  assert.strictEqual(AN.moveDue(md, { ...stId, now }), false, '新しい ID でログインしたら出さない');
  assert.strictEqual(AN.moveDue(md, { ...stMig, now }), false, '前の版で ID ログインした端末にも出さない');
  assert.strictEqual(AN.moveDue(md, { ...stOld, seen: '2026-12-05', now }), false, '今日はもう出した');
  assert.strictEqual(AN.moveDue(md, { ...stOld, seen: '2026-12-05', now: now + 86400e3 }), true, '次の日にまた出す');
  assert.strictEqual(AN.moveDue(withName(''), { ...stOld, now }), false, '名前が空なら出さない');
  const mh = AN.moveHtml(md, before);
  assert.ok(mh.includes('href="https://www.instagram.com/new_acct.1/"') && mh.includes('新しい島が') && mh.includes('とじる') && mh.includes('href="login"'));
  assert.ok(mh.includes('12月11日（金）をすぎると、') && mh.includes('今のログインでは入れなくなります。'), '期限の前：いつまで使えるか');
  const ma = AN.moveHtml(md, after);
  assert.ok(ma.includes('12月11日（金）でおしまいです。') && !ma.includes('をすぎると'), '期限の後の文');
  for (const h of [mh, ma]) for (const p of h.match(/<p class="an-when">.*?<\/p>/)[0].replace(/<\/?p[^>]*>/g, '').split('</span>').filter(Boolean)) assert.ok(/^<span class="an-nw">/.test(p), '期限の文はかたまりごとに折り返さない：' + p);
  assert.ok(!/遊べなく|持ち物/.test(mh), '「遊べなくなる」は書かない（家や持ち物は引き継がない）');
  // サイトの JS は town.me を直接読まない（js/session.js だけ）
  for (const f of ['js/common.js', 'js/mine.js', 'js/pages.js', 'js/villager.js', 'js/accountnotice.js']) {
    assert.ok(!/localStorage\.getItem\('town\.me'\)|get\('me'\) \|\| localStorage/.test(fs.readFileSync(path.join(ROOT, f), 'utf8')), f + ' は js/session.js から読む');
  }
  // 町のアカウント（今のと前の）は村人にしない・票に数えない
  const own = W.ownerNames(null, c1);
  assert.ok(own.includes('new_acct.1'));
  for (const o of cfg.joinExclude || []) assert.ok(own.includes(o.toLowerCase()), o);
  // 前の名前を js に直接書かない・アカウント名は account だけから読む
  for (const f of ['js/joinsheet.js', 'js/photomode.js', 'js/common.js', 'js/town.js', 'vote.html', 'js/accountnotice.js']) {
    const s = fs.readFileSync(path.join(ROOT, f), 'utf8');
    for (const o of cfg.joinExclude || []) assert.ok(!s.includes(o), `${f} に ${o}`);
    assert.ok(!/\b(config|cfg|C)\.instagram\b/.test(s), `${f} は config.account から読む`);
  }
  // 町の画面の最初の呼びかけ（js/joinnotice.js）：ログインしていない人に 1 日 1 回。ログインしている人・前の島の人（引っ越しの案内が先）・はじめての人（住み方のシート）には出さない
  const JN = await import(href('js/joinnotice.js'));
  const base = { sheetSeen: true, now };
  assert.strictEqual(JN.joinDue(cfg, { ...stNone, ...base }), true, 'ログインしていない人に出す');
  assert.strictEqual(JN.joinDue(cfg, { ...stNone, ...base, seen: AN.jstDay(now) }), false, 'とじたらその日は出さない');
  assert.strictEqual(JN.joinDue(cfg, { ...stNone, ...base, seen: AN.jstDay(now), now: now + 86400e3 }), true, '次の日にまた出す');
  assert.strictEqual(JN.joinDue(cfg, { ...stId, ...base }), false, 'ID でログインしている人には出さない');
  assert.strictEqual(JN.joinDue(cfg, { ...stOld, ...base }), false, '前の島の印の人には出さない（遊ぶの引っ越しの案内が先）');
  assert.strictEqual(JN.joinDue(cfg, { ...stOld, ...base, now: after }), false, '期限の後も二重に出さない');
  assert.strictEqual(JN.joinDue(cfg, { ...stNone, ...base, demo: true }), false, '見本には出さない');
  assert.strictEqual(JN.joinDue(cfg, { ...stNone, now, sheetSeen: false }), false, 'はじめての人は住み方の案内のシートだけ');
  assert.strictEqual(JN.joinDue(withName(''), { ...stNone, ...base }), false, 'アカウント名が空なら出さない');
  const jh = JN.joinHtml(cfg);
  assert.ok(jh.includes('島に住もう！') && jh.includes('href="https://www.instagram.com/minade_island/"') && jh.includes('@minade_island') && jh.includes('『住みたい』') && jh.includes('href="login"') && jh.includes('ID でログイン') && jh.includes('とじる'), '見出し・フォローと DM・ID でログイン・とじる');
  for (const p of jh.match(/<p class="an-(text|due)">.*?<\/p>/g)) for (const part of p.replace(/^<p[^>]*>|<\/p>$/g, '').replace(/<br>.*$/, '').split(/(?=<span class="an-nw">)/)) assert.ok(/^<span class="an-nw">/.test(part), 'かたまりごとに折り返さない：' + part);
  assert.ok(fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8').includes('src="js/joinnotice.js"'), '町の画面で読みこむ');
  assert.ok(/document\.querySelector\('script\[src\$="js\/accountnotice\.js"\]'\)/.test(fs.readFileSync(path.join(ROOT, 'js', 'accountnotice.js'), 'utf8')), '引っ越しの案内は遊ぶだけ（呼びかけから借りても出さない）');
  // 引っ越しの案内は「遊ぶ」のページだけで読みこむ（全員向けのお知らせは出さない）
  for (const p of fs.readdirSync(ROOT).filter((f) => f.endsWith('.html'))) {
    assert.strictEqual(fs.readFileSync(path.join(ROOT, p), 'utf8').includes('js/accountnotice.js'), p === 'play.html', p);
  }
});
const IG = require('../tools/instagram');
t('投稿の URL：形がちがっても同じ投稿とわかる・インスタ以外は弾く', () => {
  const same = ['https://www.instagram.com/p/DAbc_12-x/', 'https://instagram.com/p/DAbc_12-x', 'instagram.com/reel/DAbc_12-x/?igsh=abc123', 'https://www.instagram.com/someone/p/DAbc_12-x/?img_index=1', 'https://m.instagram.com/reels/DAbc_12-x/'];
  for (const u of same) assert.strictEqual(IG.normPostUrl(u), 'instagram.com/p/DAbc_12-x', u);
  assert.ok(IG.sameMedia(same[0], same[2]));
  assert.ok(!IG.sameMedia('https://www.instagram.com/p/AAA/', 'https://www.instagram.com/p/AAB/'));
  for (const u of ['', 'https://example.com/p/AAA/', 'https://www.instagram.com/hajimari/', 'https://instagram.com.evil.example/p/AAA/', 'ふつうの文字']) assert.strictEqual(IG.postCode(u), null, u);
  assert.deepStrictEqual(IG.urlList(' a '), ['a']);
  assert.deepStrictEqual(IG.urlList(['a', '', null, 'b']), ['a', 'b']);
});
// にせの Graph API：/media は 2 ページ、/comments などは呼ばれたら記録
function fakeGraph(pages) {
  const calls = [];
  IG._setFetch(async (url) => {
    calls.push(url);
    const u = new URL(url);
    if (/\/media$/.test(u.pathname)) {
      const p = Number(u.searchParams.get('page') || 0);
      const body = { data: pages[p] || [] };
      if (p + 1 < pages.length) body.paging = { next: url.replace(/&page=\d+|$/, '') + '&page=' + (p + 1) };
      return { ok: true, json: async () => body, text: async () => '' };
    }
    return { ok: false, status: 404, text: async () => 'nope' };
  });
  return calls;
}
const PAGES = [
  [{ id: '111', permalink: 'https://www.instagram.com/p/NEWEST/', timestamp: '2026-11-26T00:00:00+0000' }, { id: '222', permalink: 'https://www.instagram.com/reel/VOTE1/', timestamp: '2026-11-25T00:00:00+0000' }],
  [{ id: '333', permalink: 'https://www.instagram.com/p/JOIN_OLD/', timestamp: '2026-11-01T00:00:00+0000' }],
];
at('投稿の URL から ID を探す：次のページもたどる・/reel/ と /p/ は同じ・住みたいはいくつでも', async () => {
  const calls = fakeGraph(PAGES);
  const logs = [];
  const r = await IG.resolveMedia({ votePostUrl: 'https://instagram.com/p/VOTE1?igsh=x', joinPostUrl: ['https://www.instagram.com/p/NEWEST/', 'instagram.com/p/JOIN_OLD/'] }, { IG_VOTE_MEDIA: '999', IG_JOIN_MEDIA: '998' }, 'U1', 'TOKEN_SECRET', (s) => logs.push(s));
  assert.strictEqual(r.vote, '222');
  assert.deepStrictEqual(r.join, ['111', '333']);
  assert.deepStrictEqual(r.source, { vote: 'url', join: 'url' });
  assert.ok(calls.every((c) => /fields=id,permalink,timestamp/.test(c)), '一覧だけ読む');
  assert.ok(logs.some((s) => /votePostUrl/.test(s)) && logs.some((s) => /joinPostUrl/.test(s)), 'どこから決めたか書く');
  assert.ok(!logs.join('\n').includes('TOKEN_SECRET'), '鍵は出さない');
});
at('投稿の URL が見つからない・空の時は Secrets の ID を使う（Secrets もなければ最近の投稿）', async () => {
  fakeGraph(PAGES);
  const logs = [];
  let r = await IG.resolveMedia({ votePostUrl: 'https://www.instagram.com/p/GONE/', joinPostUrl: '' }, { IG_VOTE_MEDIA: '999', IG_JOIN_MEDIA: '998, 997' }, 'U1', 'T', (s) => logs.push(s));
  assert.strictEqual(r.vote, '999');
  assert.deepStrictEqual(r.join, ['998', '997']);
  assert.deepStrictEqual(r.source, { vote: 'secret', join: 'secret' });
  assert.ok(logs.some((s) => /見つかりません/.test(s)));
  r = await IG.resolveMedia({}, {}, 'U1', 'T', () => {});
  assert.strictEqual(r.vote, '111', 'いちばん新しい投稿');
  assert.deepStrictEqual(r.source, { vote: 'recent', join: 'recent' });
  r = await IG.resolveMedia({ votePostUrl: 'https://example.com/x' }, { IG_VOTE_MEDIA: '999' }, 'U1', 'T', () => {});
  assert.strictEqual(r.vote, '999', 'インスタ以外の URL は使わない');
  IG._setFetch(null);
});
// ---------- 最近の投稿をまとめて読む（collect）：にせの Graph API ----------
// media：一覧（comments_count つき）、cm：投稿 ID → コメント。呼ばれた URL を返す
function fakeIG(media, cm, { me = { followers_count: 42, username: 'town_owner' }, fail = {} } = {}) { // fail：投稿 ID → 400 で返す文（消えた投稿）
  const calls = [];
  IG._setFetch(async (url) => {
    calls.push(url);
    const u = new URL(url);
    const ok = (body) => ({ ok: true, json: async () => body, text: async () => '' });
    if (/\/media$/.test(u.pathname)) return ok({ data: media });
    const m = /\/(\d+)\/comments$/.exec(u.pathname);
    if (m) {
      if (fail[m[1]]) return { ok: false, status: 400, text: async () => fail[m[1]] };
      const all = cm[m[1]] || [], p = Number(u.searchParams.get('page') || 0), per = 2; // 2 件ずつのページ
      const body = { data: all.slice(p * per, p * per + per) };
      if ((p + 1) * per < all.length) body.paging = { next: url.replace(/&page=\d+|$/, '') + '&page=' + (p + 1) };
      return ok(body);
    }
    if (/\/U1$/.test(u.pathname)) return ok(me);
    return { ok: false, status: 404, text: async () => 'nope' };
  });
  return calls;
}
const NOW_IG = new Date('2026-11-26T12:00:00Z');
const igC = (id, uid, user, text, ts = '2026-11-26T01:00:00+0000') => ({ id, text, timestamp: ts, from: { id: uid, username: user } });
const MEDIA = [
  { id: '111', permalink: 'https://www.instagram.com/p/NEWEST/', timestamp: '2026-11-26T00:00:00+0000', comments_count: 3 },
  { id: '222', permalink: 'https://www.instagram.com/reel/VOTE1/', timestamp: '2026-11-25T00:00:00+0000', comments_count: 3 },
  { id: '444', permalink: 'https://www.instagram.com/p/NOCOM/', timestamp: '2026-11-24T00:00:00+0000', comments_count: 0 },
  { id: '333', permalink: 'https://www.instagram.com/p/OLD/', timestamp: '2026-08-01T00:00:00+0000', comments_count: 1 },
];
const CM = {
  111: [igC('c1', '1', 'aki', '住みたい ピッケル'), igC('c2', '2', 'ben', 'A'), igC('c6', '1', 'aki', '誕生日 3/14')],
  222: [igC('c3', '3', 'cho', '住みたい'), igC('c4', '1', 'aki', 'B'), igC('c7', '9', 'town_owner', 'A')],
  333: [igC('c5', '4', 'dan', '住みたい')],
};
at('最近の投稿：どの投稿の「住みたい」も受け付ける・投票は投票の投稿だけ・同じ人は 1 人・持ち主は数えない', async () => {
  const calls = fakeIG(MEDIA, CM);
  const r = await IG.collect({ cfg: { votePostUrl: 'https://www.instagram.com/p/VOTE1/' }, env: {}, userId: 'U1', token: 'T', now: NOW_IG, log: () => {} });
  const ids = (cs) => cs.map((c) => c.id).sort();
  assert.deepStrictEqual(ids(r.data.voteComments), ['c3', 'c4'], '投票は投票の投稿だけ（ほかの投稿の A は数えない）・持ち主は外す');
  assert.deepStrictEqual(ids(r.data.joinComments), ['c1', 'c2', 'c3', 'c4', 'c6'], '最近の投稿ぜんぶ（60 日より古い投稿は読まない）・同じコメントは 1 回');
  const regs = P.registrationsFrom(r.data.joinComments);
  assert.deepStrictEqual(regs.map((x) => x.username).sort(), ['aki', 'cho'], 'from.id ごとに 1 人');
  assert.deepStrictEqual(P.tallyVote(r.data.voteComments, { opensAt: '2026-11-25T00:00:00Z', closesAt: '2026-11-27T00:00:00Z' }).votes, { A: 0, B: 1, C: 0 }, 'ほかの投稿の A は票にならない');
  assert.ok(!calls.some((c) => /\/444\/comments/.test(c)), 'コメントのない投稿は呼ばない');
  assert.ok(!calls.some((c) => /\/333\/comments/.test(c)), '古い投稿は呼ばない');
  assert.strictEqual(calls.filter((c) => /\/222\/comments/.test(c)).length, 2, '投票の投稿は 1 回だけ読む（2 ページ）');
  assert.strictEqual(r.calls, calls.length);
  assert.strictEqual(r.calls, 1 + 1 + 2 + 2, '一覧 1・フォロワーと名前 1・コメント（2 件ずつ）4');
  assert.strictEqual(r.data.followers, 42); assert.strictEqual(r.data.owner, 'town_owner');
  assert.deepStrictEqual(r.cache.media, { 111: 3, 222: 3, 444: 0 }, '覚え書きは ID と数だけ');
  assert.ok(!JSON.stringify(r.cache).includes('aki') && !JSON.stringify(r.cache).includes('住みたい'), '覚え書きに名前・コメントは入れない');
  // joinPostUrl の投稿は、古くても読む
  fakeIG(MEDIA, CM);
  const r2 = await IG.collect({ cfg: { votePostUrl: 'https://www.instagram.com/p/VOTE1/', joinPostUrl: 'https://www.instagram.com/p/OLD/' }, userId: 'U1', token: 'T', now: NOW_IG, log: () => {} });
  assert.ok(r2.data.joinComments.some((c) => c.id === 'c5'), 'joinPostUrl はいつも読む');
  IG._setFetch(null);
});
at('投票の投稿が読めない（400：消えた投稿）時も collect は最後まで進む・投票は null・ほかの投稿は読む', async () => {
  fakeIG(MEDIA, CM, { fail: { 999: '{"error":{"message":"Unsupported get request. Object with ID 999 does not exist"}}' } });
  const logs = [];
  const r = await IG.collect({ cfg: {}, env: { IG_VOTE_MEDIA: '999' }, userId: 'U1', token: 'T', now: NOW_IG, log: (m) => logs.push(m) });
  assert.strictEqual(r.data.voteComments, null, '投票は読めなかったので null（票を数えない）');
  assert.ok(r.data.joinComments.some((c) => c.id === 'c1'), 'ほかの投稿の「住みたい」は読む');
  assert.ok(logs.some((m) => /投票の投稿のコメントを読めませんでした/.test(m)), '読めなかったことを log に出す');
  assert.strictEqual(r.data.voteFailed, true, '投票の投稿を読めなかった印（sim.js は前の票のまま）');
  IG._setFetch(null);
});
at('アカウントごと読めない（投稿の一覧が 400）時は止めずに「読めなかった」印を返す（コメントは入れない）', async () => {
  IG._setFetch(async () => ({ ok: false, status: 400, text: async () => '{"error":{"message":"Object with ID 1 does not exist"}}' }));
  const r = await IG.collectOrFail({ cfg: { votePostUrl: 'https://www.instagram.com/p/VOTE1/' }, env: { IG_VOTE_MEDIA: '999' }, userId: 'U1', token: 'T', now: NOW_IG, log: () => {} });
  assert.strictEqual(r.ok, false, '投げずに返す');
  assert.strictEqual(r.data.failed, true, '読めなかった印');
  assert.strictEqual(r.data.joinComments, null); assert.strictEqual(r.data.voteComments, null);
  assert.ok(/400/.test(r.data.error) && !/access_token|T\b/.test(r.data.error.replace(/Object with ID 1/, '')), 'なぜ読めなかったかだけ（鍵は入れない）');
  // 読める時は今までどおり
  fakeIG(MEDIA, CM);
  const ok = await IG.collectOrFail({ cfg: { votePostUrl: 'https://www.instagram.com/p/VOTE1/' }, env: {}, userId: 'U1', token: 'T', now: NOW_IG, log: () => {} });
  assert.ok(ok.ok && ok.data.voteComments.length === 2 && !ok.data.failed && !ok.data.voteFailed);
  IG._setFetch(null);
  const src = fs.readFileSync(path.join(ROOT, 'tools', 'instagram.js'), 'utf8');
  assert.ok(/if \(!r\.ok\) \{[^]*?return;/.test(src) && !/process\.exit\(1\)[^\n]*collectOrFail/.test(src), '読めない時は印を書いて 0 で終わる（main）');
});
at('最近の投稿：数（joinScanPosts）・日にち（joinScanDays）で切る・おかしな値は既定', async () => {
  assert.deepStrictEqual(IG.scanOpts({}), { posts: 25, days: 60 });
  assert.deepStrictEqual(IG.scanOpts({ joinScanPosts: 500, joinScanDays: -1 }), { posts: 100, days: 60 });
  assert.deepStrictEqual(IG.scanOpts({ joinScanPosts: 'x', joinScanDays: 0 }), { posts: 25, days: 0 });
  let calls = fakeIG(MEDIA, CM);
  let r = await IG.collect({ cfg: { votePostUrl: 'https://www.instagram.com/p/VOTE1/', joinScanPosts: 1 }, userId: 'U1', token: 'T', now: NOW_IG, log: () => {} });
  assert.deepStrictEqual(r.data.joinComments.map((c) => c.id).sort(), ['c1', 'c2', 'c3', 'c4', 'c6'], '1 投稿＋投票の投稿');
  calls = fakeIG(MEDIA, CM);
  r = await IG.collect({ cfg: { votePostUrl: 'https://www.instagram.com/p/VOTE1/', joinScanPosts: 0 }, env: { IG_JOIN_MEDIA: '333' }, userId: 'U1', token: 'T', now: NOW_IG, log: () => {} });
  assert.ok(!calls.some((c) => /\/111\/comments/.test(c)), '0 なら最近の投稿は読まない（決めた投稿だけ）');
  assert.ok(r.data.joinComments.some((c) => c.id === 'c5'));
  fakeIG(MEDIA, CM);
  r = await IG.collect({ cfg: { votePostUrl: 'https://www.instagram.com/p/VOTE1/', joinScanDays: 0 }, userId: 'U1', token: 'T', now: NOW_IG, log: () => {} });
  assert.ok(r.data.joinComments.some((c) => c.id === 'c5'), '0 なら日にちで切らない');
  IG._setFetch(null);
});
at('覚え書き：コメントの数が同じ投稿は読まない・Webhook の投稿と数が変わった投稿は読む・6 時間で全部読み直す', async () => {
  fakeIG(MEDIA, CM);
  const cfg = { votePostUrl: 'https://www.instagram.com/p/VOTE1/' };
  const first = await IG.collect({ cfg, userId: 'U1', token: 'T', now: NOW_IG, log: () => {} });
  let calls = fakeIG(MEDIA, CM);
  let r = await IG.collect({ cfg, userId: 'U1', token: 'T', now: new Date(NOW_IG.getTime() + 10 * 60e3), cache: first.cache, log: () => {} });
  assert.ok(!calls.some((c) => /\/111\/comments/.test(c)), '数が同じ投稿は読まない');
  assert.ok(calls.some((c) => /\/222\/comments/.test(c)), '投票の投稿は毎回読む');
  assert.strictEqual(calls.filter((c) => /\/U1\?/.test(c)).length, 1, 'フォロワー数は毎回読む（1 回）');
  assert.strictEqual(r.calls, 1 + 1 + 2, '一覧 1・フォロワー 1・投票の投稿 2 ページ');
  assert.strictEqual(r.data.followers, 42);
  assert.strictEqual(r.stats.skipped, 1);
  // フォロワー数が読めない時は、前の値を使う
  IG._setFetch(async (url) => {
    const u = new URL(url), ok = (b) => ({ ok: true, json: async () => b, text: async () => '' });
    if (/\/media$/.test(u.pathname)) return ok({ data: MEDIA });
    const m = /\/(\d+)\/comments$/.exec(u.pathname);
    if (m) return ok({ data: CM[m[1]] || [] });
    return { ok: false, status: 500, text: async () => 'x' };
  });
  r = await IG.collect({ cfg, userId: 'U1', token: 'T', now: new Date(NOW_IG.getTime() + 10 * 60e3), cache: first.cache, log: () => {} });
  assert.strictEqual(r.data.followers, 42, '読めない時は前の数'); assert.strictEqual(r.data.owner, 'town_owner');
  // Webhook が教えた投稿は、数が同じでも読む（数字以外は捨てる）
  assert.deepStrictEqual(IG.hintIds('111, abc,222;x,'), ['111']);
  calls = fakeIG(MEDIA, CM);
  r = await IG.collect({ cfg, userId: 'U1', token: 'T', now: new Date(NOW_IG.getTime() + 10 * 60e3), cache: first.cache, hint: '111', log: () => {} });
  assert.ok(calls.some((c) => /\/111\/comments/.test(c)));
  // 数が変わったら読む
  calls = fakeIG(MEDIA.map((m) => (m.id === '111' ? { ...m, comments_count: 4 } : m)), CM);
  r = await IG.collect({ cfg, userId: 'U1', token: 'T', now: new Date(NOW_IG.getTime() + 10 * 60e3), cache: first.cache, log: () => {} });
  assert.ok(calls.some((c) => /\/111\/comments/.test(c)));
  assert.strictEqual(r.cache.media['111'], 4);
  // 6 時間たったら全部読み直す
  calls = fakeIG(MEDIA, CM);
  r = await IG.collect({ cfg, userId: 'U1', token: 'T', now: new Date(NOW_IG.getTime() + 7 * 3600e3), cache: first.cache, log: () => {} });
  assert.ok(calls.some((c) => /\/111\/comments/.test(c)) && r.stats.full);
  // 読めなかった投稿は覚え書きに入れない（次にまた読む）
  fakeIG(MEDIA, { 222: CM[222] });
  const failing = IG._setFetch;
  calls = [];
  IG._setFetch(async (url) => {
    calls.push(url);
    if (/\/111\/comments/.test(url)) return { ok: false, status: 500, text: async () => 'x' };
    const u = new URL(url), ok = (b) => ({ ok: true, json: async () => b, text: async () => '' });
    if (/\/media$/.test(u.pathname)) return ok({ data: MEDIA });
    if (/\/222\/comments/.test(u.pathname)) return ok({ data: CM[222] });
    return ok({ followers_count: 1, username: 'town_owner' });
  });
  r = await IG.collect({ cfg, userId: 'U1', token: 'T', now: NOW_IG, log: () => {} });
  assert.ok(!('111' in r.cache.media), '失敗した投稿は覚えない');
  assert.ok(failing);
  IG._setFetch(null);
});
at('Webhook の受け口（tools/webhook/worker.mjs）：署名を確かめる・コメントの投稿の ID だけ取る・GET の確かめ', async () => {
  const W = await import(require('url').pathToFileURL(path.join(ROOT, 'tools', 'webhook', 'worker.mjs')).href);
  const body = new TextEncoder().encode(JSON.stringify({ object: 'instagram', entry: [{ id: '1', changes: [{ field: 'comments', value: { comment_id: 'x', text: '住みたい', from: { id: '5' }, media: { id: '1789' } } }] }] }));
  const sig = 'sha256=' + require('crypto').createHmac('sha256', 'APPSECRET').update(body).digest('hex');
  assert.ok(await W.verifySignature(sig, body, ['APPSECRET']));
  assert.ok(await W.verifySignature(sig, body, [undefined, 'APPSECRET']), '2 つ目の秘密でも通す');
  assert.ok(!(await W.verifySignature(sig, body, ['WRONG'])));
  assert.ok(!(await W.verifySignature('sha1=abc', body, ['APPSECRET'])));
  assert.deepStrictEqual(W.commentMedia(JSON.parse(new TextDecoder().decode(body))), ['1789'], 'Facebook のログインの形');
  assert.deepStrictEqual(W.commentMedia([{ object: 'instagram', entry: [{ id: '1', field: 'comments', value: { id: 'c', media: { id: '42' } } }, { id: '1', field: 'mentions', value: {} }] }]), ['42'], 'インスタのログインの形・ほかの field は見ない');
  assert.deepStrictEqual(W.commentMedia({ object: 'page', entry: [] }), []);
  // GET（Meta の確かめ）と POST（署名ちがい）
  const env = { META_VERIFY_TOKEN: 'vt', META_APP_SECRET: 'APPSECRET' };
  let res = await W.default.fetch(new Request('https://w.example/?hub.mode=subscribe&hub.verify_token=vt&hub.challenge=12345'), env, { waitUntil() {} });
  assert.strictEqual(res.status, 200); assert.strictEqual(await res.text(), '12345');
  res = await W.default.fetch(new Request('https://w.example/?hub.mode=subscribe&hub.verify_token=no&hub.challenge=1'), env, { waitUntil() {} });
  assert.strictEqual(res.status, 403);
  res = await W.default.fetch(new Request('https://w.example/', { method: 'POST', body, headers: { 'X-Hub-Signature-256': 'sha256=' + '0'.repeat(64) } }), env, { waitUntil() {} });
  assert.strictEqual(res.status, 401);
  const waits = [];
  res = await W.default.fetch(new Request('https://w.example/', { method: 'POST', body, headers: { 'X-Hub-Signature-256': sig } }), env, { waitUntil: (p) => waits.push(p) });
  assert.strictEqual(res.status, 200);
  assert.strictEqual(waits.length, 0, 'GH_DISPATCH_TOKEN がない時は GitHub に頼まない');
  // 2 分ごとの見回り：フォロワー数を KV に置き、GET /stats で返す（サイトだけ・60 秒キャッシュ）
  const kvStore = new Map(); let puts = 0;
  const kv = { get: async (k) => (kvStore.has(k) ? kvStore.get(k) : null), put: async (k, v) => { puts++; kvStore.set(k, v); } };
  const realFetch = globalThis.fetch, igUrls = [];
  let fol = 120;
  let LK = { src: 'latest' }; const site = (u) => (/\/data\/config\.json/.test(String(u)) ? new Response(JSON.stringify({ adventure: { on: true, like: LK } }), { status: 200 }) : null); W._resetSiteConfig(); // 設定は site の分（インスタの呼び出しには数えない）
  globalThis.fetch = async (url) => { const s0 = site(url); if (s0) return s0; igUrls.push(String(url)); return new Response(JSON.stringify({ followers_count: fol }), { status: 200 }); };
  try {
    const penv = { IG_TOKEN: 'IGtok', IG_USER_ID: '77', TOWN_KV: kv };
    let res0 = await W.default.fetch(new Request('https://w.example/stats'), penv, { waitUntil() {} });
    assert.strictEqual(res0.status, 404, 'まだ数がない');
    const t0 = Date.parse('2026-11-26T03:00:00Z');
    await W.poll(penv, t0);
    assert.strictEqual(igUrls.length, 1, 'GH_DISPATCH_TOKEN がない時はフォロワー数だけ（API 1 回）');
    assert.ok(/graph\.instagram\.com\/v21\.0\/77\?fields=followers_count&/.test(igUrls[0]));
    await W.poll(penv, t0 + 2 * 60e3);
    assert.strictEqual(puts, 1, '同じ数なら KV に書かない');
    fol = 125; await W.poll(penv, t0 + 4 * 60e3);
    assert.strictEqual(puts, 1, '変わっても前に書いてから 10 分たつまでは書かない');
    await W.poll(penv, t0 + 10 * 60e3);
    assert.strictEqual(puts, 2, '10 分たてば変わった数を書く');
    await W.poll(penv, t0 + 30 * 60e3); assert.strictEqual(puts, 2, '同じ数なら 30 分たっても書かない');
    const res = await W.default.fetch(new Request('https://w.example/stats', { headers: { Origin: 'https://hajimarijima.github.io' } }), penv, { waitUntil() {} });
    assert.strictEqual(res.status, 200);
    assert.strictEqual(res.headers.get('Access-Control-Allow-Origin'), 'https://hajimarijima.github.io', 'サイトだけ読める');
    assert.ok(/max-age=60/.test(res.headers.get('Cache-Control')));
    const js = await res.json();
    assert.strictEqual(js.followers, 125); assert.strictEqual(js.at, new Date(t0 + 10 * 60e3).toISOString());
    assert.deepStrictEqual(Object.keys(js).sort(), ['at', 'followers', 'like'], 'フォロワー数と時刻と、応援のいいねの数だけ'); assert.strictEqual(js.like, null);
    // コメントの数も見る時は 1 回で両方読む
    igUrls.length = 0;
    await W.poll({ ...penv, GH_DISPATCH_TOKEN: 'x' }, t0 + 6 * 60e3);
    assert.strictEqual(igUrls.length, 1); assert.ok(/fields=followers_count,media\.limit\(10\)/.test(igUrls[0]));
    // 冒険の「いいね応援」：同じ 1 回でいいねの数も読む・書くのは 100 の位が変わった時だけ（フォロワー数と同じ所）・読めない時も止まらない
    let likes = [730, 40]; const base = globalThis.fetch, lenv = { ...penv, GH_DISPATCH_TOKEN: 'x' }, st = () => JSON.parse(kvStore.get('stats'));
    globalThis.fetch = async (url) => { const s0 = site(url); if (s0) return s0; igUrls.push(String(url)); if (likes === 'ng') return /like_count/.test(String(url)) ? new Response('{}', { status: 400 }) : new Response(JSON.stringify({ followers_count: fol, data: [] }), { status: 200 }); return new Response(JSON.stringify({ followers_count: fol, media: { data: likes.map((n, i) => ({ id: 'm' + i, comments_count: 0, ...(n == null ? {} : { like_count: n }) })) } }), { status: 200 }); };
    const T = (h) => t0 + h * 3600e3; igUrls.length = 0;
    await W.poll(lenv, T(1)); assert.strictEqual(igUrls.length, 1, '呼び出しは 1 回のまま'); assert.ok(/comments_count,like_count\}/.test(igUrls[0]));
    assert.deepStrictEqual({ ...st().likes, at: 0 }, { latest: 730, sum10: 770, at: 0 });
    const p0 = puts; likes = [760, 30]; await W.poll(lenv, T(2)); assert.strictEqual(puts, p0, '100 の位が同じなら書かない');
    likes = [801, 30]; await W.poll(lenv, T(3)); assert.strictEqual(puts, p0 + 1); assert.strictEqual(st().likes.latest, 801);
    likes = 'ng'; await W.poll(lenv, T(10)); assert.strictEqual(st().likes.latest, 801, '読めない時は前の数'); assert.strictEqual(st().likes.at, new Date(T(3)).toISOString(), '古い数だと分かるように時刻はそのまま');
    assert.deepStrictEqual(Object.keys(await (await W.default.fetch(new Request('https://w.example/stats'), penv, { waitUntil() {} })).json()).sort(), ['at', 'followers', 'like']);
    assert.strictEqual(W.likeNums([{ id: 1 }]), null); assert.strictEqual(W.likeNums(null), null); assert.deepStrictEqual(W.likeNums([{ id: 1 }, { like_count: 120 }]), { latest: 0, sum10: 120 });
    // 決めた投稿 1 件（src: post）：10 件の中なら呼び出し 1 回・外れたら 1 回だけ多く（前に覚えた id で読む）・知らない時は 50 件から探す・空なら何もしない
    assert.deepStrictEqual(['', null, 'a b', 'ABCde_1-x', 'https://www.instagram.com/reel/ABCde_1-x/?igsh=q', 'https://instagram.com/p/ABCde_1-x'].map(W.likeCode), ['', '', '', 'ABCde_1-x', 'ABCde_1-x', 'ABCde_1-x']);
    { let inTop = true, n = 260, ng = false; const at = (h2) => T(100 + h2), like = async () => (await (await W.default.fetch(new Request('https://w.example/stats'), penv, { waitUntil() {} })).json()).like;
      globalThis.fetch = async (url) => { const s0 = site(url); if (s0) return s0; const u = String(url); igUrls.push(u); if (ng) return new Response('{}', { status: 400 }); const me = { id: '555', shortcode: 'ABCde_1-x', like_count: n, comments_count: 0 }, other = { id: '9', shortcode: 'ZZZZZ', like_count: 5000, comments_count: 0 };
        if (/\/555\?/.test(u)) return new Response(JSON.stringify({ id: '555', like_count: n }), { status: 200 }); if (/\/media\?fields=id,shortcode/.test(u)) return new Response(JSON.stringify({ data: [other, me] }), { status: 200 });
        return new Response(JSON.stringify({ followers_count: fol, media: { data: inTop ? [other, me] : [other] } }), { status: 200 }); };
      const run = async (h2) => { igUrls.length = 0; W._resetSiteConfig(); await W.poll(lenv, at(h2)); return igUrls.length; };
      LK = { src: 'post', post: '' }; assert.strictEqual(await run(0), 1); assert.ok(!/shortcode/.test(igUrls[0])); assert.strictEqual(await like(), null, '空の間は数えない');
      LK = { src: 'post', post: 'ABCde_1-x' }; assert.strictEqual(await run(1), 1, '10 件の中なら増えない'); assert.strictEqual(await like(), 260); assert.strictEqual(st().likes.postId, '555');
      const p1 = puts; n = 290; await run(2); assert.strictEqual(puts, p1, '100 の位が同じなら書かない');
      inTop = false; n = 340; assert.strictEqual(await run(3), 2, '外れたら 1 回だけ多く'); assert.ok(/\/555\?fields=id,like_count/.test(igUrls[1])); assert.strictEqual(await like(), 340, '外れても数え続ける');
      assert.strictEqual(await run(3.5), 1, '30 分の時は多く読まない（1 時間に 1 回まで）'); ng = true; await run(4); assert.strictEqual(await like(), 340, '読めない時は前の数'); ng = false;
      kvStore.delete('stats'); assert.strictEqual(await run(5), 2); assert.ok(/limit=50/.test(igUrls[1])); assert.strictEqual(await like(), 340, 'はじめから 10 件の外でも見つける');
      LK = { src: 'post', post: 'NOTFOUND1' }; await run(6); assert.strictEqual(await like(), null, '別の投稿に変えたら前の数は使わない'); }
    W._resetSiteConfig(); globalThis.fetch = base;
  } finally { globalThis.fetch = realFetch; W._resetSiteConfig(); }
  const vh = fs.readFileSync(path.join(ROOT, 'vote.html'), 'utf8');
  assert.ok(/config\.liveStatsUrl/.test(vh) && /state\.followers\.toLocaleString/.test(vh), '投票のページ：liveStatsUrl があれば読む・なければ state.followers');
  assert.strictEqual(JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'config.json'), 'utf8')).liveStatsUrl.replace(/^https:\/\/[^/]+\.workers\.dev\/stats$/, ''), '', 'liveStatsUrl は空か、Worker の /stats');
  const src = fs.readFileSync(path.join(ROOT, 'tools', 'webhook', 'worker.mjs'), 'utf8');
  assert.ok(!/ghp_|github_pat_/.test(src), '鍵をコードに書かない');
  const wf = fs.readFileSync(path.join(ROOT, '.github', 'workflows', 'join.yml'), 'utf8');
  assert.ok(/repository_dispatch:\s*\n\s*types: \[ig-comment(, ig-dm)?\]/.test(wf) && /workflow_dispatch/.test(wf), 'join.yml は Webhook と手で動く');
  assert.ok(/IG_HINT_MEDIA: \$\{\{ github\.event\.client_payload\.media \}\}/.test(wf) && !/run:.*client_payload/.test(wf), 'Webhook の値は env で渡す');
  assert.ok(/instagram\.js --cache/.test(wf), 'join は覚え書きを使う');
});
t('投稿の URL を変える（set_post.js）：その値だけ書きかえ・住みたいは足していく・悪い URL は止める', () => {
  const SP = require('../tools/set_post');
  const src = fs.readFileSync(path.join(ROOT, 'data', 'config.json'), 'utf8');
  let r = SP.applyPostUrls(src, 'https://instagram.com/reel/ABC123/?igsh=zz', 'https://www.instagram.com/p/J1/');
  let c = JSON.parse(r.text);
  assert.strictEqual(c.votePostUrl, 'https://www.instagram.com/reel/ABC123/');
  assert.ok(IG.urlList(c.joinPostUrl).includes('https://www.instagram.com/p/J1/'));
  const before = JSON.parse(src);
  assert.deepStrictEqual({ ...c, votePostUrl: 0, joinPostUrl: 0 }, { ...before, votePostUrl: 0, joinPostUrl: 0 }, 'ほかは変えない');
  assert.strictEqual(r.text.split('\n').length, src.split('\n').length, '行の形はそのまま');
  r = SP.applyPostUrls(r.text, '', 'instagram.com/p/J2');
  c = JSON.parse(r.text);
  assert.strictEqual(c.votePostUrl, 'https://www.instagram.com/reel/ABC123/', '空なら変えない');
  assert.ok(IG.urlList(c.joinPostUrl).length >= 2 && IG.urlList(c.joinPostUrl).includes('https://www.instagram.com/p/J2/'), '足す');
  const n = IG.urlList(c.joinPostUrl).length;
  r = SP.applyPostUrls(r.text, '', 'https://www.instagram.com/p/J2/?x=1');
  assert.strictEqual(IG.urlList(JSON.parse(r.text).joinPostUrl).length, n, '同じ投稿は足さない');
  r = SP.applyPostUrls(r.text, '消す', '消す');
  c = JSON.parse(r.text);
  assert.strictEqual(c.votePostUrl, ''); assert.strictEqual(c.joinPostUrl, '');
  assert.throws(() => SP.applyPostUrls(src, 'https://example.com/p/AAA/', ''), /インスタの投稿に見えません/);
  // まだ joinPostUrl が無い config にも足せる
  const old = '{\n  "account": "@a",\n  "votePostUrl": "",\n  "votePostUrlNote": "x",\n  "list": [1, 2]\n}\n';
  r = SP.applyPostUrls(old, '', 'https://www.instagram.com/p/Q/');
  assert.strictEqual(JSON.parse(r.text).joinPostUrl, 'https://www.instagram.com/p/Q/');
  assert.ok(r.text.includes('"list": [1, 2]'));
  const wf = fs.readFileSync(path.join(ROOT, '.github', 'workflows', 'set-post.yml'), 'utf8');
  assert.ok(/VOTE_URL: \$\{\{ inputs\.vote_url \}\}/.test(wf) && !/run:.*\$\{\{ inputs/.test(wf), '貼った文字は env で渡す（run に直接入れない）');
});

t('名前から女性・男性：分かる名前だけ当てる（どちらにもある名前・分からない名前は null）', () => {
  const GD = require('../tools/gender');
  const cases = { mayu: 'f', ryusei: 'm', yuki: null, mayu_0312: 'f', 'kenta.official': 'm', yui_chan: 'f', takuya: 'm', _mayu1030: 'f', 'ayano.ay.0907': 'f', naoto68483: 'm',
    hikaru_k: null, sora: null, nao648074: null, peco_1019: null, 'korokke5.5': null, mayuchan: 'f', 'まゆ': 'f', 'ユイ': 'f', kentaro23: 'm', 'mayu_kenta': null };
  for (const [n, g] of Object.entries(cases)) assert.strictEqual(GD.confidentGender(n), g, n);
  // コメントの言葉：「女の子」「女性」「女」「♀」/「男の子」「男性」「男」「♂」。男前・女王などは読まない。両方あれば null
  const W = { '住みたい 女の子': 'f', '住みたい 女性です': 'f', '住みたい 女': 'f', '住みたい♀': 'f', '住みたい 男の子': 'm', '住みたい 男性': 'm', '住みたい 男です': 'm', '住みたい ♂': 'm',
    '住みたい 男前になりたい': null, '住みたい 女王': null, '住みたい 男の子と女の子': null, '住みたい ピッケル': null };
  for (const [t0, g] of Object.entries(W)) assert.strictEqual(GD.parseGenderWord(t0), g, t0);
  // あとからのコメントは、ほぼその言葉だけの時だけ
  assert.strictEqual(GD.parseGenderWord('女の子です', { strict: true }), 'f');
  assert.strictEqual(GD.parseGenderWord('男の子が釣りしてる', { strict: true }), null);
});
t('名前・コメントの性別でスキンの体の種類を合わせる（選んだ見た目は変えない・同じ人はいつも同じ）', () => {
  // 新しく来た人：名前で分かれば skinBody（シードは今の番号のまま）
  const vs = [];
  const a = P.upsertVillager(vs, { igId: 'g1', username: 'mayu_0312', joinedDay: 1, source: 'comment' }, new Set());
  const a2 = P.upsertVillager([], { igId: 'g1', username: 'mayu_0312', joinedDay: 1, source: 'comment' }, new Set());
  assert.ok(P.skinTag(a.skin) === 'f' || a.skinBody === 'female', 'まゆは女性に見える');
  assert.deepStrictEqual([a.skin, a.skinBody], [a2.skin, a2.skinBody], '同じ人は同じ');
  const y = P.upsertVillager(vs, { igId: 'g2', username: 'yuki', joinedDay: 1, source: 'comment' }, new Set());
  assert.ok(!y.skinBody, '分からない人はそのまま');
  // 男性：女性っぽいスキンの時だけ変える。どちらとも・男性っぽいスキンはそのまま（ryusei01040505 の 197 番）
  const r = { key: '51dd020030', name: 'ryusei01040505', skin: 197, source: 'comment' };
  assert.strictEqual(P.fitGenderSkin(r), false); assert.ok(!r.skinBody);
  const fSkin = JSON.parse(fs.readFileSync(path.join(ROOT, 'skins', 'gender.json'), 'utf8')).f[0];
  const k = { key: 'kk', name: 'kenta', skin: fSkin };
  assert.strictEqual(P.fitGenderSkin(k), true); assert.strictEqual(k.skinBody, 'male');
  // プロフィールで選んだ見た目（look）は変えない
  const chose = { key: 'c1', name: 'mayu', skin: 197, look: { body: 'male', seed: 5 } };
  const snap = JSON.stringify(chose);
  assert.strictEqual(P.fitGenderSkin(chose), false); assert.strictEqual(JSON.stringify(chose), snap);
  // コメントの「男の子」が名前より勝つ。あとからのコメントで直せる。選んだ見た目の人は性別だけ残してスキンは変えない
  const cm = (id, text, ts) => ({ from: { id, username: 'mayu' }, text, timestamp: ts });
  const vs2 = []; P.upsertVillager(vs2, { igId: '71', username: 'mayu', joinedDay: 1, source: 'comment' }, new Set());
  P.applyCommentProfiles(vs2, [cm('71', '住みたい 男の子', '2026-11-01T00:00:00Z')], {});
  assert.deepStrictEqual([vs2[0].gender, vs2[0].skinBody || (P.skinTag(vs2[0].skin) !== 'f' ? 'male' : '')], ['m', 'male']);
  P.fitGenderSkin(vs2[0]); assert.strictEqual(vs2[0].gender, 'm', '次の回も名前に戻らない');
  P.applyCommentProfiles(vs2, [cm('71', '住みたい 男の子', '2026-11-01T00:00:00Z'), cm('71', '女の子です', '2026-11-02T00:00:00Z')], {});
  assert.deepStrictEqual([vs2[0].gender, vs2[0].skinBody], ['f', 'female']);
  vs2[0].look = { body: 'male', seed: 3 }; delete vs2[0].skinBody;
  P.applyCommentProfiles(vs2, [cm('71', '男性', '2026-11-03T00:00:00Z')], {});
  assert.ok(vs2[0].gender === 'm' && !vs2[0].skinBody && vs2[0].look.seed === 3);
  // 「住みたい 女の子」の「女の子」を好きな食べ物にしない
  const p = P.parseCommentProfile('住みたい 女の子', { join: true });
  assert.ok(!p.food, JSON.stringify(p));
  // プロフィールの見た目の初めの値（体の種類）も skinBody に合わせる：体の種類を変えないなら引き直しにならない
  const PR = require('../tools/profiles');
  const f = { id: 'look', type: 'skin', public: true };
  const w = [{ key: 'w1', joinedDay: 1, skin: 12, skinBody: 'female' }];
  const rr = PR.applyProfiles(w, { w1: { look: 'female:12:0' } }, {}, [f], { day: 1 });
  assert.ok(!rr.report.rejected.length && !w[0].lookRerolls);
});
t('ユーザー名の数字から誕生日（コメントの誕生日が勝つ・読めない数字は使わない）', () => {
  const B = { '20001018': '10-18', '28514': '05-14', mayu_0312: '03-12', kenta1990: null, abc230: null, user_12: null, '514': '05-14', ryusei01040505: '05-05', 'a19991231b': '12-31', '991231': '12-31' };
  for (const [n, d] of Object.entries(B)) assert.strictEqual(P.nameBirthday(n), d, n);
  const vs = [];
  const v = P.upsertVillager(vs, { igId: 'b1', username: 'mayu_0312', joinedDay: 1, source: 'comment' }, new Set());
  assert.strictEqual(v.birthday, '03-12');
  const w = P.upsertVillager(vs, { igId: 'b2', username: 'mayu_0312x', joinedDay: 1, source: 'comment', birthday: '07-07' }, new Set());
  assert.strictEqual(w.birthday, '07-07', 'コメントの誕生日が勝つ');
  // 数字から決めた日も、あとのコメント「誕生日 1/2」で直せる
  P.applyCommentProfiles(vs, [{ from: { id: 'b1', username: 'mayu_0312' }, text: '誕生日 1/2', timestamp: '2026-11-02T00:00:00Z' }], {});
  assert.strictEqual(v.birthday, '01-02');
  P.fillJoinProfile(v); assert.strictEqual(v.birthday, '01-02', '直した日は戻さない');
  // 前に名前の印から決めた人は、数字の日に変わる（1 回だけ）
  const old = { key: '51dd020030', name: 'ryusei01040505', source: 'comment', birthday: P.autoBirthday('51dd020030') };
  assert.strictEqual(P.fillJoinProfile(old), true); assert.strictEqual(old.birthday, '05-05');
  assert.strictEqual(P.fillJoinProfile(old), false);
  const n0 = P.upsertVillager([], { igId: 'b3', username: 'kenta1990', joinedDay: 1, source: 'comment' }, new Set());
  assert.strictEqual(n0.birthday, P.autoBirthday(n0.key), '読めない人は今まで通り');
});

// ---------- 役職（仕事）の変更 ----------
t('役職の変更：コメントの読み取り（表記ゆれは「住みたい」の道具と同じ）', () => {
  const JB = require('../tools/jobs');
  const cfg = liveCfg();
  const pj = (s, o = {}) => JB.parseJobChange(s, { startTools: cfg.startTools, ...o });
  assert.strictEqual(pj('仕事 釣り'), 'fishing_rod');
  assert.strictEqual(pj('作業 釣り'), 'fishing_rod', '画面の言葉「作業」でも変えられる');
  assert.strictEqual(pj('作業：きこり'), 'axe');
  for (const s of ['作業台を建てよう', '作業がんばって', 'いい作業してるね']) assert.strictEqual(pj(s), null, s);
  assert.strictEqual(pj('役職：きこり'), 'axe');
  assert.strictEqual(pj('役職を漁業に'), 'fishing_rod');
  assert.strictEqual(pj('転職 ツルハシ'), 'pickaxe');
  assert.strictEqual(pj('職業は農業'), 'hoe');
  assert.strictEqual(pj('釣りに転職します'), 'fishing_rod');
  assert.strictEqual(pj('漁業になりたい！'), 'fishing_rod');
  assert.strictEqual(pj('ジョブ　オノ'), 'axe', '全角の空白・カタカナ');
  assert.strictEqual(pj('仕事 剣'), null, '敵が出ない間は剣は選べない');
  assert.strictEqual(pj('仕事 剣', { enemies: true }), 'sword');
  for (const s of ['仕事がんばって', '釣りの仕事たのしそう', '釣り', 'きこり最高', 'いい仕事してるね', 'おつりください', '']) assert.strictEqual(pj(s), null, s);
});
t('役職の変更：住人だけ・1 人 1 日 1 回まで・同じコメントは 2 回使わない・歴史に「〇〇さんが△△から□□になった」', () => {
  const JB = require('../tools/jobs');
  const cfg = liveCfg();
  const S = () => ({
    config: cfg,
    villagers: [
      { key: 'k1', igId: P.igHash('101'), userHash: P.userHash('aki'), name: 'aki', display: 'aki', joinedDay: 1, startTool: 'pickaxe' },
      { key: 'k2', igId: P.igHash('102'), userHash: P.userHash('bou'), name: 'bou', display: 'bou', joinedDay: 1 },
    ],
    life: { k1: { startTool: 'pickaxe', diary: [{ day: 3, date: 'd', text: 'きょう。' }] }, k2: { startTool: 'axe', startAuto: true, diary: [] } },
    history: [],
  });
  const c = (id, u, text, ts, cid) => ({ id: cid, from: { id, username: u }, text, timestamp: ts });
  const cs = [
    c('101', 'aki', '仕事 釣り', '2026-12-01T01:00:00Z', 'c1'), // 日本時間 12/1 10時
    c('101', 'aki', '役職 きこり', '2026-12-01T05:00:00Z', 'c2'), // 同じ日（日本時間）＝使わない
    c('101', 'aki', '転職 くわ', '2026-12-01T16:00:00Z', 'c3'), // 日本時間 12/2 1時＝次の日
    c('102', 'bou', '住みたい 釣り', '2026-12-01T01:00:00Z', 'c4'), // 「住みたい」は読まない
    c('103', 'nobody', '仕事 釣り', '2026-12-01T01:00:00Z', 'c5'), // 住んでいない人
    c('104', 'owner_acc', '仕事 釣り', '2026-12-01T01:00:00Z', 'c6'),
    c('102', 'bou', '仕事 オノ', '2026-12-01T02:00:00Z', 'c7'), // 今と同じ仕事（自動で斧）
  ];
  const s = S();
  const r = JB.applyJobChanges(s, cs, { day: 3, date: 'd', owners: ['owner_acc'] });
  assert.deepStrictEqual(r.map((x) => [x.v.key, x.from, x.to]), [['k1', '採掘', '漁業'], ['k1', '漁業', '農業']]);
  assert.strictEqual(r.rejected, 1, '同じ日の 2 回目');
  assert.deepStrictEqual(s.history.map((h) => h.text), ['akiさんが採掘から漁業になった。', 'akiさんが漁業から農業になった。']);
  assert.ok(s.history.every((h) => h.type === 'event' && h.kind === 'job' && h.who[0] === 'k1'));
  assert.strictEqual(s.villagers[0].startTool, 'hoe');
  assert.strictEqual(s.villagers[1].startTool, undefined, '同じ仕事なら変えない');
  assert.ok(s.life.k1.diary[0].text.startsWith('きょう。作業を採掘から漁業にかえた。'), '今日の日記の後ろ');
  // もう一度読んでも変わらない（15 分ごとに同じコメントを読み直す）
  assert.strictEqual(JB.applyJobChanges(s, cs, { day: 3, date: 'd', owners: ['owner_acc'] }).length, 0);
  assert.strictEqual(s.history.length, 2);
  // perDay を 2 にすると、同じ日の 2 回目も使う
  const s2 = S(); s2.config = { ...cfg, jobChange: { ...cfg.jobChange, perDay: 2 } };
  assert.strictEqual(JB.applyJobChanges(s2, cs, { day: 3, date: 'd' }).length, 3);
  // enabled: false なら読まない
  const s3 = S(); s3.config = { ...cfg, jobChange: { enabled: false } };
  assert.strictEqual(JB.applyJobChanges(s3, cs, { day: 3, date: 'd' }).length, 0);
  assert.ok(cfg.jobChange && cfg.jobChange.note && cfg.jobChange.perDay === 1, 'config に jobChange');
});
t('役職の変更：木の道具を持ちかえる（石の道具は持ったまま・何を持っていても道具は持てる）', () => {
  const W = require('../tools/welcome');
  const cfg = liveCfg();
  const life = {};
  const v = { key: 'k1', joinedDay: 1, startTool: 'fishing_rod', jobChangedTo: 'fishing_rod' };
  const L = life.k1 = { startTool: 'pickaxe', inv: [{ item: 'wood_pickaxe', dur: 20 }, null, null], xp: 0, diary: [] };
  const note = W.ensureLife(L, v, { day: 3, life, config: cfg });
  assert.strictEqual(L.startTool, 'fishing_rod');
  assert.ok(L.inv.some((s) => s && s.item === 'wood_fishing_rod') && !L.inv.some((s) => s && s.item === 'wood_pickaxe'), L.inv);
  assert.ok(note.includes('作業が漁業になったので'), note);
  // いろいろ持っていても、仕事が変わって道具も持てる（枠はない）
  const v2 = { key: 'k2', joinedDay: 1, startTool: 'hoe', jobChangedTo: 'hoe' };
  const L2 = life.k2 = { startTool: 'pickaxe', inv: [{ item: 'stone_pickaxe', dur: 50 }, { item: 'log', n: 64 }, { item: 'cobble', n: 64 }, { item: 'log', n: 64 }, { item: 'cobble', n: 64 }, { item: 'log', n: 64 }], xp: 0, diary: [] };
  const n2 = W.ensureLife(L2, v2, { day: 3, life, config: cfg });
  assert.strictEqual(L2.startTool, 'hoe'); assert.ok(L2.inv.some((s) => s && s.item === 'stone_pickaxe'), '石のつるはしは持ったまま');
  assert.ok(L2.inv.some((s) => s && s.item === 'wood_hoe') && n2.includes('を持った'), n2);
});
t('役職の変更：join.js（一時フォルダ）で住人の仕事が変わり、歴史と持ち物に出る', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'town-job-'));
  const cfg = liveCfg(); cfg.startAt = null;
  fs.writeFileSync(path.join(dir, 'config.json'), JSON.stringify(cfg));
  const env = { ...process.env, TOWN_DATA: dir };
  const node = (f, ...a) => execFileSync(process.execPath, [path.join(ROOT, f), ...a], { env, encoding: 'utf8' });
  node('tools/init.js', '--seed', 'jb', '--start', '2026-11-01', '--fixed-base');
  fs.mkdirSync(path.join(dir, 'inbox'));
  const cm = (id, u, text, ts) => ({ id: u + ts, from: { id, username: u }, text, timestamp: ts });
  const inbox = (cs) => fs.writeFileSync(path.join(dir, 'inbox', 'instagram.json'), JSON.stringify({ joinComments: cs }));
  inbox([cm('9001', 'job_san', '住みたい ピッケル', '2026-11-27T00:00:00Z')]);
  node('tools/join.js', '--now', '2026-11-27T10:00:00+09:00');
  inbox([cm('9001', 'job_san', '住みたい ピッケル', '2026-11-27T00:00:00Z'), cm('9001', 'job_san', '仕事 釣り', '2026-11-27T02:00:00Z'), cm('9001', 'job_san', '仕事 斧', '2026-11-27T03:00:00Z')]);
  const out = node('tools/join.js', '--now', '2026-11-27T12:30:00+09:00');
  assert.ok(out.includes('採掘 → 漁業'), out);
  const v = JSON.parse(fs.readFileSync(path.join(dir, 'villagers.json'), 'utf8')).find((x) => x.name === 'job_san');
  assert.strictEqual(v.startTool, 'fishing_rod', '同じ日の 2 回目（斧）は使わない');
  const h = JSON.parse(fs.readFileSync(path.join(dir, 'history.json'), 'utf8')).filter((x) => x.kind === 'job');
  assert.deepStrictEqual(h.map((x) => x.text), ['job_sanさんが採掘から漁業になった。']);
  const L = STORE.readLife(dir)[v.key];
  assert.strictEqual(L.startTool, 'fishing_rod');
  assert.ok(L.inv.some((s) => s && s.item === 'wood_fishing_rod'));
  node('tools/join.js', '--now', '2026-11-27T12:45:00+09:00'); // もう一度動かしても増えない
  assert.strictEqual(JSON.parse(fs.readFileSync(path.join(dir, 'history.json'), 'utf8')).filter((x) => x.kind === 'job').length, 1);
  node('tools/sim.js', '--days', '1'); // 日が進んでも同じコメントでは変わらない
  assert.strictEqual(JSON.parse(fs.readFileSync(path.join(dir, 'history.json'), 'utf8')).filter((x) => x.kind === 'job').length, 1);
  fs.rmSync(dir, { recursive: true, force: true });
});

// ---------- 一週間の対決投票 ----------
const duelCfg = (over = {}) => {
  const c = liveCfg();
  c.versus = { ...c.versus, topics: c.versus.topics.map((x) => ({ ...x })) };
  c.versus.topics[0].postUrl = 'https://www.instagram.com/p/DUEL1/';
  c.versus.topics[0].start = '2026-12-01 06:00';
  return Object.assign(c, over);
};
t('対決投票：A / B の読み取り・割合・残りの日数・称号の一覧', () => {
  const VJ = require('../js/versus.js');
  const cfg = duelCfg();
  const tp = VJ.topicList(cfg)[0];
  assert.deepStrictEqual([tp.id, tp.days, tp.A.color, tp.B.color], ['kinoko_takenoko', 7, '#d64541', '#3f78b8'], 'A 赤・B 青・7 日');
  const pk = (s) => VJ.pickOf(s, tp);
  assert.strictEqual(pk('A'), 'A'); assert.strictEqual(pk('ｂ'), 'B'); assert.strictEqual(pk('B派です'), 'B');
  assert.strictEqual(pk('きのこ！'), 'A'); assert.strictEqual(pk('たけのこの里しか勝たん'), 'B'); assert.strictEqual(pk('キノコ派'), 'A');
  assert.strictEqual(pk('きのこもたけのこも好き'), null, '両方は数えない');
  assert.strictEqual(pk('AとB'), null); assert.strictEqual(pk('INFP'), null); assert.strictEqual(pk('こんにちは'), null);
  assert.deepStrictEqual(VJ.shares({ A: 3, B: 1 }), { A: 75, B: 25, total: 4 });
  assert.deepStrictEqual(VJ.shares({ A: 0, B: 0 }), { A: 50, B: 50, total: 0 });
  const now = Date.parse('2026-12-01T00:00:00Z');
  assert.strictEqual(VJ.leftText('2026-12-04T00:00:00Z', now), 'あと 3 日');
  assert.strictEqual(VJ.leftText('2026-12-01T05:00:00Z', now), 'あと 5 時間');
  assert.strictEqual(VJ.leftText('2026-11-30T00:00:00Z', now), '締め切りました');
  const TT = VJ.versusTitles(cfg);
  assert.ok(TT.some((x) => x.id === 'vs_kinoko_takenoko_a' && x.name === 'きのこ派の勝者'));
  assert.strictEqual(new Set(TT.map((x) => x.id)).size, TT.length, '称号の id が重ならない');
  for (const x of TT) assert.ok(/^[a-z0-9_]+$/.test(x.id) && x.name && x.desc && x.how);
  assert.ok(!cfg.titles.list.some((x) => TT.some((y) => y.id === x.id)), 'ふつうの称号と重ならない');
  assert.deepStrictEqual(VJ.versusTitles({ versus: { enabled: false, topics: cfg.versus.topics } }), []);
});
t('対決投票：URL が空なら始まらない・start を過ぎたら始まる・1 人 1 票（最後）・住人でない票も数える・勝った側の住人に経験値と称号', () => {
  const VS = require('../tools/versus');
  const VJ = require('../js/versus.js');
  const c = (id, u, text, ts) => ({ id: u + ts, from: { id, username: u }, text, timestamp: ts });
  const mk = (cfg) => ({
    config: cfg, state: { day: 5 },
    villagers: [
      { key: 'r1', igId: P.igHash('1'), userHash: P.userHash('ra'), display: 'ra', joinedDay: 1 },
      { key: 'r2', igId: P.igHash('2'), userHash: P.userHash('rb'), display: 'rb', joinedDay: 1 },
      { key: 'r3', igId: P.igHash('3'), userHash: P.userHash('rc'), display: 'rc', joinedDay: 1 },
      { key: 'r9', igId: P.igHash('9'), userHash: P.userHash('rz'), display: 'rz', joinedDay: 99 }, // まだ住んでいない
    ],
    life: { r1: { xp: 0, diary: [] }, r2: { xp: 5, diary: [] }, r3: { xp: 0, diary: [] } },
    history: [],
  });
  // URL が空：始まらない（state に何も書かない）
  const s0 = mk(liveCfg());
  assert.strictEqual(VS.stepVersus(s0, { now: new Date('2026-12-02T00:00:00Z'), day: 5, date: 'd' }).changed, false);
  assert.strictEqual(s0.state.versus, undefined);
  assert.strictEqual(VS.targetTopic(liveCfg(), {}), null, 'インスタも読まない');
  // URL あり・start の前：まだ
  const cfg = duelCfg();
  const S = mk(cfg);
  assert.deepStrictEqual(VS.targetTopic(cfg, S.state), { id: 'kinoko_takenoko', postUrl: 'https://www.instagram.com/p/DUEL1/' });
  VS.stepVersus(S, { now: new Date('2026-11-30T00:00:00Z'), day: 5, date: 'd' });
  assert.ok(!S.state.versus || !S.state.versus.current, 'start の前');
  // start を過ぎた：始まる。締め切りは start から 7 日
  const cs = [
    c('1', 'ra', 'きのこ', '2026-12-01T00:00:00Z'), c('1', 'ra', 'たけのこ派に変えます', '2026-12-02T00:00:00Z'), // 最後の票（B）
    c('2', 'rb', 'B', '2026-12-02T00:00:00Z'), c('3', 'rc', 'A', '2026-12-02T00:00:00Z'), c('3', 'rc', 'がんばれー', '2026-12-03T00:00:00Z'), // 票のないコメントは消さない
    c('7', 'guest1', 'たけのこ', '2026-12-02T00:00:00Z'), c('8', 'guest2', 'b', '2026-12-02T00:00:00Z'), // 住人でない人
    c('9', 'rz', 'B', '2026-12-02T00:00:00Z'), c('5', OWNER, 'A', '2026-12-02T00:00:00Z'), // 町のアカウントは数えない
    c('6', 'late', 'A', '2026-12-09T00:00:00Z'), // 締め切りのあと
  ];
  const inbox = { versusComments: { id: 'kinoko_takenoko', comments: cs } };
  const r1 = VS.stepVersus(S, { inbox, now: new Date('2026-12-03T00:00:00Z'), day: 5, date: 'd' });
  assert.deepStrictEqual(r1.opened, ['kinoko_takenoko']);
  const cur = S.state.versus.current;
  assert.deepStrictEqual([cur.opensAt, cur.closesAt], ['2026-11-30T21:00:00.000Z', '2026-12-07T21:00:00.000Z']);
  assert.deepStrictEqual(cur.votes, { A: 1, B: 5 }); assert.strictEqual(cur.voters, 6);
  assert.ok(S.history.some((h) => h.type === 'vote_open' && h.kind === 'versus'));
  // 帯：名前は config から。割合と票と残りの日数
  const html = VJ.bandHtml(S.state, cfg, { now: Date.parse('2026-12-03T00:00:00Z') });
  assert.ok(html.includes('きのこ派') && html.includes('たけのこ派') && html.includes('16.7%') && html.includes('83.3%') && html.includes('あと 5 日') && html.includes('instagram.com/p/DUEL1'), html);
  assert.strictEqual(VJ.bandHtml(S.state, liveCfg()), '', 'config の URL を消したら出さない');
  // 締め切り：B の勝ち。B に投票した住人（ra・rb）に経験値と称号。rc（A）と、住んでいない rz にはなし
  const r2 = VS.stepVersus(S, { inbox, now: new Date('2026-12-08T00:00:00Z'), day: 6, date: 'e' });
  assert.strictEqual(r2.closed.length, 1);
  const done = S.state.versus.done[0];
  assert.deepStrictEqual([done.winner, done.votes, done.rewarded], ['B', { A: 1, B: 5 }, 2]);
  assert.strictEqual(S.state.versus.current, undefined);
  const V = (k) => S.villagers.find((v) => v.key === k);
  assert.deepStrictEqual([V('r1').titles, V('r2').titles, V('r3').titles, V('r9').titles], [['vs_kinoko_takenoko_b'], ['vs_kinoko_takenoko_b'], undefined, undefined]);
  assert.deepStrictEqual([S.life.r1.xp, S.life.r2.xp, S.life.r3.xp], [30, 35, 0]);
  assert.ok(S.life.r1.level >= 1 && S.life.r1.diary[0].text.includes('称号「たけのこ派の勝者」'));
  const res = S.history.find((h) => h.type === 'vote_result' && h.kind === 'versus');
  assert.ok(res.text.includes('たけのこ派の勝ち') && res.text.includes('住人 2 人') && res.text.includes('たけのこ派の勝者'), res.text);
  assert.ok(S.history.some((h) => h.type === 'title' && h.title === 'vs_kinoko_takenoko_b'));
  // 結果の帯（1 日だけ）と、これまでの対決
  assert.ok(VJ.bandHtml(S.state, cfg, { now: Date.parse('2026-12-08T01:00:00Z') }).includes('たけのこ派の勝ち'));
  assert.strictEqual(VJ.bandHtml(S.state, cfg, { now: Date.parse('2026-12-10T00:00:00Z') }), '');
  assert.ok(VJ.pastHtml(S.state, cfg).includes('たけのこ派の勝ち'));
  // もう一度動かしても、ごほうびは増えない。次のお題は URL が空なので始まらない
  VS.stepVersus(S, { inbox, now: new Date('2026-12-08T00:15:00Z'), day: 6, date: 'e' });
  assert.deepStrictEqual([S.life.r1.xp, S.state.versus.done.length, S.state.versus.current], [30, 1, undefined]);
  // 次のお題に URL を貼る：前のお題の締め切りより後で始まる（start なし＝貼って最初の受付の時）
  cfg.versus.topics[1].postUrl = 'https://www.instagram.com/p/DUEL2/';
  assert.deepStrictEqual(VS.targetTopic(cfg, S.state), { id: 'dog_cat', postUrl: 'https://www.instagram.com/p/DUEL2/' });
  VS.stepVersus(S, { inbox: { versusComments: { id: 'dog_cat', comments: [c('1', 'ra', '犬', '2026-12-08T03:00:00Z'), c('2', 'rb', '猫', '2026-12-08T03:00:00Z')] } }, now: new Date('2026-12-08T04:00:00Z'), day: 6, date: 'e' });
  const c2 = S.state.versus.current;
  assert.deepStrictEqual([c2.id, c2.opensAt, c2.votes], ['dog_cat', '2026-12-08T04:00:00.000Z', { A: 1, B: 1 }]);
  // 引き分け：投票した住人みんなに tieXp、称号なし
  VS.stepVersus(S, { inbox: { versusComments: { id: 'dog_cat', comments: [c('1', 'ra', '犬', '2026-12-08T03:00:00Z'), c('2', 'rb', '猫', '2026-12-08T03:00:00Z')] } }, now: new Date('2026-12-15T05:00:00Z'), day: 13, date: 'f' });
  const d2 = S.state.versus.done[1];
  assert.deepStrictEqual([d2.id, d2.winner, d2.tie, d2.rewarded], ['dog_cat', null, true, 2]);
  assert.deepStrictEqual([S.life.r1.xp, S.life.r2.xp], [40, 45]);
  assert.ok(!S.villagers.some((v) => (v.titles || []).some((x) => x.startsWith('vs_dog_cat'))), '引き分けは称号なし');
  assert.ok(S.history.some((h) => h.kind === 'versus' && h.tie && h.text.includes('引き分け')));
});
t('対決投票：締め切りの時にコメントが読めなければ待つ・待ってもだめなら最後の票で決める（ごほうびなし）・票がなければごほうびなし', () => {
  const VS = require('../tools/versus');
  const cfg = duelCfg();
  const S = { config: cfg, state: {}, villagers: [], life: {}, history: [] };
  VS.stepVersus(S, { now: new Date('2026-12-01T00:00:00Z'), day: 1, date: 'a' });
  S.state.versus.current.votes = { A: 2, B: 1 };
  VS.stepVersus(S, { now: new Date('2026-12-08T00:00:00Z'), day: 8, date: 'b' });
  assert.ok(S.state.versus.current && S.state.versus.current.closing, '読めるまで待つ');
  assert.ok(require('../js/versus.js').bandHtml(S.state, cfg, { now: Date.parse('2026-12-08T00:00:00Z') }).includes('集計中'));
  VS.stepVersus(S, { now: new Date('2026-12-09T00:00:00Z'), day: 9, date: 'c' });
  assert.deepStrictEqual([S.state.versus.done[0].winner, S.state.versus.done[0].rewarded], ['A', 0]);
  // 票なし
  const S2 = { config: duelCfg(), state: {}, villagers: [], life: {}, history: [] };
  VS.stepVersus(S2, { inbox: { versusComments: { id: 'kinoko_takenoko', comments: [] } }, now: new Date('2026-12-09T00:00:00Z'), day: 9, date: 'c' });
  assert.deepStrictEqual([S2.state.versus.done[0].winner, S2.state.versus.done[0].tie], [null, false]);
  assert.ok(S2.history.some((h) => h.text.includes('票が入らなかった')));
});
t('対決投票：join.js（一時フォルダ）で数えて締め、画面の決まった文言にお題の言葉を入れない', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'town-duel-'));
  const cfg = duelCfg(); cfg.startAt = null;
  fs.writeFileSync(path.join(dir, 'config.json'), JSON.stringify(cfg));
  const env = { ...process.env, TOWN_DATA: dir };
  const node = (f, ...a) => execFileSync(process.execPath, [path.join(ROOT, f), ...a], { env, encoding: 'utf8' });
  node('tools/init.js', '--seed', 'du', '--start', '2026-11-01', '--fixed-base');
  fs.mkdirSync(path.join(dir, 'inbox'));
  const cm = (id, u, text, ts) => ({ id: u + ts, from: { id, username: u }, text, timestamp: ts });
  fs.writeFileSync(path.join(dir, 'inbox', 'instagram.json'), JSON.stringify({
    joinComments: [cm('51', 'duel_a', '住みたい', '2026-11-30T00:00:00Z'), cm('52', 'duel_b', '住みたい', '2026-11-30T00:00:00Z')],
    versusComments: { id: 'kinoko_takenoko', comments: [cm('51', 'duel_a', 'きのこ', '2026-12-01T00:00:00Z'), cm('52', 'duel_b', 'B', '2026-12-01T00:00:00Z'), cm('53', 'guest', 'A', '2026-12-01T00:00:00Z')] },
  }));
  node('tools/join.js', '--now', '2026-12-02T10:00:00+09:00');
  let st = JSON.parse(fs.readFileSync(path.join(dir, 'state.json'), 'utf8'));
  assert.deepStrictEqual(st.versus.current.votes, { A: 2, B: 1 });
  const out = node('tools/join.js', '--now', '2026-12-08T07:00:00+09:00');
  assert.ok(out.includes('対決投票を締めました'), out);
  st = JSON.parse(fs.readFileSync(path.join(dir, 'state.json'), 'utf8'));
  assert.strictEqual(st.versus.done[0].winner, 'A');
  const vs = JSON.parse(fs.readFileSync(path.join(dir, 'villagers.json'), 'utf8'));
  assert.ok(vs.find((v) => v.name === 'duel_a').titles.includes('vs_kinoko_takenoko_a'));
  assert.ok(!(vs.find((v) => v.name === 'duel_b').titles || []).some((x) => x.startsWith('vs_')));
  assert.strictEqual(STORE.readLife(dir)[vs.find((v) => v.name === 'duel_a').key].xp, 30);
  assert.ok(JSON.parse(fs.readFileSync(path.join(dir, 'history.json'), 'utf8')).some((h) => h.kind === 'versus' && h.type === 'vote_result'));
  fs.rmSync(dir, { recursive: true, force: true });
  // 画面の決まった文言：お題の言葉（商品名など）は config からだけ出す
  for (const f of ['js/versus.js', 'js/town.js', 'vote.html', 'badges.html', 'js/common.js', 'tools/versus.js', 'tools/jobs.js', 'css/style.css']) {
    const src = fs.readFileSync(path.join(ROOT, f), 'utf8');
    for (const w of ['きのこ', 'たけのこ', 'キノコ', 'タケノコ']) assert.ok(!src.includes(w), `${f} に「${w}」`);
  }
  for (const f of ['js/versus.js', 'tools/versus.js', 'tools/jobs.js']) assert.ok(!/マイクラ|マインクラフト/.test(fs.readFileSync(path.join(ROOT, f), 'utf8')), f);
  assert.ok(!/versusBand\(/.test(fs.readFileSync(path.join(ROOT, 'js/town.js'), 'utf8')), '町の画面には帯を出さない（12/12 本人「いらない」）');
  assert.ok(/versusBand\(state, config, \{ big: true \}\)/.test(fs.readFileSync(path.join(ROOT, 'vote.html'), 'utf8')), '投票の画面に帯');
});
at('対決投票：instagram.js は対決の投稿のコメントを versusComments に入れる（URL が空なら読まない）', async () => {
  const cfg = duelCfg(); cfg.votePostUrl = 'https://www.instagram.com/p/VOTE1/';
  cfg.versus.topics[0].postUrl = 'https://www.instagram.com/p/OLD/'; // 対決の投稿（古くても読む）
  fakeIG(MEDIA, CM);
  const r = await IG.collect({ cfg, env: {}, userId: 'U1', token: 'T', now: NOW_IG, log: () => {}, state: {} });
  assert.deepStrictEqual([r.data.versusComments.id, r.data.versusComments.comments.map((c) => c.id)], ['kinoko_takenoko', ['c5']]);
  assert.ok(r.data.joinComments.some((c) => c.id === 'c5'), '対決の投稿の「住みたい」も受け付ける');
  // 投票中のお題があれば、そのお題の投稿
  fakeIG(MEDIA, CM);
  const r2 = await IG.collect({ cfg, env: {}, userId: 'U1', token: 'T', now: NOW_IG, log: () => {}, state: { versus: { current: { id: 'kinoko_takenoko', postUrl: '' }, done: [] } } });
  assert.strictEqual(r2.data.versusComments.id, 'kinoko_takenoko');
  // URL が空なら読まない
  const calls = fakeIG(MEDIA, CM);
  const r3 = await IG.collect({ cfg: { ...liveCfg(), joinPostUrl: '', joinScanPosts: 25, votePostUrl: 'https://www.instagram.com/p/VOTE1/' }, env: {}, userId: 'U1', token: 'T', now: NOW_IG, log: () => {}, state: {} });
  assert.strictEqual(r3.data.versusComments, undefined);
  assert.ok(!calls.some((c) => /\/333\/comments/.test(c)));
  IG._setFetch(null);
});
at('町の画面：年表は config.episodes から、空なら歴史の日ごとに作る。@名前 はチップ', async () => {
  const P = await import(require('url').pathToFileURL(path.join(ROOT, 'js', 'islandpanel.js')).href);
  const V = [{ key: 'k1', name: 'aki_01', display: 'aki_01', joinedDay: 0 }, { key: 'k2', name: 'momo', display: 'momo', joinedDay: 1 }, { key: 'k3', name: 'secret', display: 'ないしょ', hidden: true, joinedDay: 1 }];
  const H = [{ day: 0, date: '2026-11-26', type: 'start', text: '島が始まった' }, { day: 0, date: '2026-11-26', type: 'join', text: 'aki_01 が住んだ', who: ['k1'] },
    { day: 1, date: '2026-11-27', type: 'join', text: 'momo が住んだ', who: ['k2', 'k3'] }, { day: 1, date: '2026-11-27', type: 'title', text: 'momo に称号', who: ['k2'] }];
  const auto = P.buildEpisodes({ episodes: [] }, H, V);
  assert.deepStrictEqual(auto.map((e) => [e.no, e.date, e.title, e.pop]), [[1, '11/26', '島のはじまり', 1], [2, '11/27', '2人が引っこしてきた', 3]]);
  assert.strictEqual(auto[1].lines[0].text, '2人が島に住みはじめた');
  const html = P.timelineHtml({}, H, V);
  assert.ok(html.includes('data-key="k2"') && html.includes('第2話') && html.includes('● 住民 3人'));
  assert.ok(!html.includes('secret'), 'かくしている人のユーザー名は出さない');
  const cfg = { episodes: [{ no: 1, date: '11/19', title: 'はじめの島', icon: '🌱', pop: 0, lines: ['🏠 家が建った', '👑 店長 @aki_01'] }] };
  const e = P.buildEpisodes(cfg, H, V);
  assert.deepStrictEqual(e[0].lines.map((l) => l.icon), ['🏠', '👑']);
  const h2 = P.timelineHtml(cfg, H, V);
  assert.ok(h2.includes('class="vchip" data-key="k1"') && h2.includes('第1話 <span>11/19</span>'));
  assert.ok(P.storyHtml(H, V).includes('1日目'));
  assert.ok(!/マイクラ|マインクラフト/.test(fs.readFileSync(path.join(ROOT, 'js', 'islandpanel.js'), 'utf8') + fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8')));
});

// ---------- DM で入居（tools/dm.js・join.js・tools/webhook/worker.mjs。docs/DMで入居する手順.md） ----------
t('DM で入居：言葉の読み取り・config は切ってある・返事の文', () => {
  const DM = require('../tools/dm');
  const cfg = liveCfg();
  assert.strictEqual(typeof cfg.dm.enabled, 'boolean', 'dm.enabled は true / false');
  for (const w of ['住みたい', 'すみたい', '入居', '入村']) assert.ok(cfg.dm.words.includes(w), w);
  for (const s of ['住みたい', '入居したいです！', '入村 ピッケル', 'わたしも住みたい 12/11 りんご']) assert.ok(DM.dmJoinWord(s, cfg.dm.words), s);
  for (const s of ['住みたくない', '入居しない', 'こんにちは', '参加しない', '']) assert.strictEqual(DM.dmJoinWord(s, cfg.dm.words), null, s);
  assert.strictEqual(DM.houseUrl(DM.dmConfig(cfg), 'abc123'), 'https://hajimarijima.github.io/?v=abc123');
  assert.ok(/フォロー/.test(cfg.dm.messages.notFollowing) && /\{url\}/.test(cfg.dm.messages.welcome) && /\{url\}/.test(cfg.dm.messages.already));
  assert.ok(/DM/.test(cfg.dm.howTo) && cfg.dm.howToSteps.length >= 2, 'サイトの住み方に使う文');
  // 切ってある時は何もしない
  const S = { villagers: [] };
  const r = DM.dmJoins(S, [{ id: 'a'.repeat(32), igsid: '5551', username: 'dm_taro', follows: true, text: '住みたい', at: '2026-11-27T01:00:00Z' }], { config: { ...cfg, dm: { ...cfg.dm, enabled: false } }, hidden: new Set(), date: '2026-11-27', day: 0 });
  assert.strictEqual(r.registered.length + r.replies.length, 0); assert.strictEqual(S.villagers.length, 0);
});
t('DM で入居：コメントと同じ人は二重にならない・フォローしていない人・道具と誕生日も読む・名前をかくす人はあだ名', () => {
  const DM = require('../tools/dm');
  const cfg = liveCfg(); cfg.dm.enabled = true;
  const S = { villagers: [] };
  // 先にコメントで住んだ人（from.id 9001）
  P.upsertVillager(S.villagers, { igId: '9001', username: 'kaito_a', joined: '2026-11-27', joinedDay: 0, source: 'comment' }, new Set());
  const id = (n) => String(n).repeat(32).slice(0, 32);
  const hidden = new Set([P.userHash('secret_dm')]);
  const dms = [
    { id: id(1), igsid: '9001', username: 'kaito_a', follows: true, text: '住みたい', at: '2026-11-27T01:00:00Z' }, // 同じ ID
    { id: id(2), igsid: '7777', username: 'kaito_a', follows: true, text: '入居', at: '2026-11-27T01:01:00Z' }, // ID の形がちがっても名前で同じ人
    { id: id(3), igsid: '8001', username: 'new_mai', follows: true, text: '住みたい ピッケル 12月11日 りんご', at: '2026-11-27T01:02:00Z' },
    { id: id(4), igsid: '8001', username: 'new_mai', follows: true, text: '入村', at: '2026-11-27T01:03:00Z' }, // 続けて送っても返事は 1 つ
    { id: id(5), igsid: '8002', username: 'no_follow', follows: false, text: '住みたい', at: '2026-11-27T01:04:00Z' },
    { id: id(6), igsid: '8003', username: 'secret_dm', follows: null, text: '住みたい', at: '2026-11-27T01:05:00Z' }, // フォローが分からない時は通す
    { id: id(7), igsid: '8004', username: 'town_owner', follows: true, text: '住みたい', at: '2026-11-27T01:06:00Z' },
    { id: id(8), igsid: '8005', username: 'chat_only', follows: true, text: 'こんにちは', at: '2026-11-27T01:07:00Z' },
    { id: id(9), igsid: '8006', username: null, follows: true, text: '住みたい', at: '2026-11-27T01:08:00Z' }, // 名前が引けなかった
  ];
  const r = DM.dmJoins(S, dms, { config: cfg, owners: ['town_owner'], hidden, date: '2026-11-27', day: 0 });
  assert.deepStrictEqual(r.registered.map((v) => v.display).sort(), [P.nickname(r.registered.find((v) => v.hidden).key), 'new_mai'].sort());
  assert.strictEqual(S.villagers.filter((v) => v.name === 'kaito_a').length, 1, 'コメントと DM で二重にならない');
  const kaito = S.villagers.find((v) => v.name === 'kaito_a');
  assert.ok(kaito.igAlt && kaito.igAlt.includes(P.igHash('7777')), 'ちがう形の ID は印で覚える');
  assert.strictEqual(P.findVillager(S.villagers, { igId: '7777' }), kaito, '次からは ID だけでも同じ人');
  const mai = S.villagers.find((v) => v.name === 'new_mai');
  assert.strictEqual(mai.startTool, 'pickaxe'); assert.strictEqual(mai.birthday, '12-11'); assert.strictEqual(mai.profile.food, 'りんご');
  assert.strictEqual(mai.source, 'comment'); assert.strictEqual(mai.via, 'dm');
  assert.ok(!S.villagers.some((v) => v.name === 'no_follow' || v.name === 'town_owner' || v.name === 'chat_only'));
  for (const v of S.villagers) P.applyPrivacy(v, hidden);
  const rep = DM.replyTexts(r, cfg);
  const of = (n) => rep.find((x) => x.ids.includes(id(n)));
  assert.strictEqual(rep.reduce((a, x) => a + x.ids.length, 0), 9, 'どの DM も消す');
  assert.strictEqual(of(3), of(4)); assert.deepStrictEqual(of(3).ids, [id(3), id(4)]);
  assert.strictEqual(of(3).text, 'new_maiさん、はじまり島へようこそ！あなたの家はこちら（あなた専用のリンクです。人に教えないでね）→ {me}', 'リンクの場所は {me} 1 つ（受け口が専用のリンクに置きかえる）');
  assert.strictEqual(of(3).villager, mai.key); assert.strictEqual(of(3).house, `https://hajimarijima.github.io/?v=${mai.key}`);
  assert.strictEqual(of(1).kind, 'already'); assert.ok(of(1).house.endsWith('?v=' + kaito.key) && of(2).house.endsWith('?v=' + kaito.key) && of(1).text.endsWith('→ {me}'), '元の家のリンク');
  assert.strictEqual(of(5).kind, 'notFollowing'); assert.ok(/フォローしてから/.test(of(5).text));
  const sec = S.villagers.find((v) => v.hidden);
  assert.ok(of(6).text.startsWith(sec.display + 'さん') && !of(6).text.includes('secret_dm'), 'かくす人はあだ名');
  assert.strictEqual(of(7).text, null); assert.strictEqual(of(8).text, null);
  assert.strictEqual(of(9).kind, 'retry');
  assert.ok(!JSON.stringify(S.villagers).includes('secret_dm') && !JSON.stringify(S.villagers).includes('8003') && !JSON.stringify(S.villagers).includes('7777'), '公開データに IGSID・かくす名前を書かない');
});
t('DM で入居：join.js（一時フォルダ）で住み、返事のファイルを inbox/ に書く・公開ファイルに IGSID がない', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'town-dm-'));
  const cfg = liveCfg(); cfg.startAt = null; cfg.dm.enabled = true;
  fs.writeFileSync(path.join(dir, 'config.json'), JSON.stringify(cfg));
  const env = { ...process.env, TOWN_DATA: dir, TOWN_SALT: 'dm-test-salt', TOWN_SALT_QUIET: '1' };
  const node = (f, ...a) => execFileSync(process.execPath, [path.join(ROOT, f), ...a], { env, encoding: 'utf8' });
  node('tools/init.js', '--seed', 'dm', '--start', '2026-11-01', '--fixed-base');
  fs.mkdirSync(path.join(dir, 'inbox'));
  fs.writeFileSync(path.join(dir, 'inbox', 'instagram.json'), JSON.stringify({ joinComments: [{ from: { id: '424242', username: 'comment_first' }, text: '住みたい', timestamp: '2026-11-27T00:00:00Z' }] }));
  const id = (c) => c.repeat(32);
  fs.writeFileSync(path.join(dir, 'inbox', 'dm.json'), JSON.stringify({ items: [
    { id: id('a'), igsid: '31415926', username: 'dm_hana', follows: true, text: '住みたい 釣り 3/14', at: '2026-11-27T01:00:00Z' },
    { id: id('b'), igsid: '424242', username: 'comment_first', follows: true, text: '入居', at: '2026-11-27T01:00:00Z' },
  ] }));
  const out = node('tools/join.js', '--now', '2026-11-27T10:00:00+09:00');
  assert.ok(!/dm_hana|31415926/.test(out), 'ログに名前・IGSID を出さない');
  const vs = JSON.parse(fs.readFileSync(path.join(dir, 'villagers.json'), 'utf8'));
  assert.strictEqual(vs.length, 2, 'コメントの人と DM の人。二重にならない');
  const hana = vs.find((v) => v.name === 'dm_hana');
  assert.ok(hana && hana.joinedDay === 0 && hana.birthday === '03-14');
  const life = STORE.readLife(dir);
  assert.ok(life[hana.key], 'その場で町に迎える');
  const rep = JSON.parse(fs.readFileSync(path.join(dir, 'inbox', 'dm_replies.json'), 'utf8')).items;
  assert.ok(rep.find((x) => x.ids[0] === id('a')).house.endsWith('?v=' + hana.key));
  assert.strictEqual(rep.find((x) => x.ids[0] === id('b')).kind, 'already');
  const pub = fs.readdirSync(dir).filter((f) => f.endsWith('.json')).map((f) => fs.readFileSync(path.join(dir, f), 'utf8')).join('\n');
  assert.ok(!pub.includes('31415926') && !pub.includes('424242'), '公開ファイルに IGSID がない');
  // 次の受付（dm.json がない）では、古い返事のファイルを消す
  fs.unlinkSync(path.join(dir, 'inbox', 'dm.json'));
  node('tools/join.js', '--now', '2026-11-27T10:15:00+09:00');
  assert.ok(!fs.existsSync(path.join(dir, 'inbox', 'dm_replies.json')));
  // サイトの受け口（?v=）と、住み方の文
  const tj = fs.readFileSync(path.join(ROOT, 'js', 'town.js'), 'utf8');
  assert.ok(/QS\.get\('v'\)[^\n]*flyTo\(\(\) => \(\{ x: p\.ch\.position\.x/.test(tj) && /openCard\(p\.v\)/.test(tj), 'town.js の ?v= の受け口（本人に寄ってカードを開く）');
  const wf = fs.readFileSync(path.join(ROOT, '.github', 'workflows', 'join.yml'), 'utf8');
  assert.ok(/node tools\/dm\.js pull/.test(wf) && /node tools\/dm\.js done/.test(wf) && /DM_QUEUE_TOKEN: \$\{\{ secrets\.DM_QUEUE_TOKEN \}\}/.test(wf), 'join.yml が DM を読んで返事する');
  assert.ok(wf.indexOf('dm.js done') > wf.indexOf('git push'), '返事はコミットのあと');
});
at('DM で入居：受け口（worker.mjs）が messages の Webhook を積む・/dm/queue・/dm/done で返事', async () => {
  const W = await import(require('url').pathToFileURL(path.join(ROOT, 'tools', 'webhook', 'worker.mjs')).href);
  const crypto = require('crypto');
  W._resetDmConfig();
  const store = new Map();
  const kv = {
    get: async (k) => (store.has(k) ? store.get(k) : null), put: async (k, v, o) => { store.set(k, v); kv.ttl = o && o.expirationTtl; },
    delete: async (k) => { store.delete(k); }, list: async ({ prefix }) => ({ keys: [...store.keys()].filter((k) => k.startsWith(prefix)).map((name) => ({ name })) }),
  };
  const TOKEN = 'q'.repeat(24);
  const env = { META_APP_SECRET: 'APPSECRET', IG_TOKEN: 'IGtest', TOWN_KV: kv, GH_DISPATCH_TOKEN: 'gh', DM_QUEUE_TOKEN: TOKEN };
  let dmEnabled = true;
  const calls = [];
  const realFetch = globalThis.fetch;
  globalThis.fetch = async (url, init = {}) => {
    const u = String(url); calls.push({ u, init });
    if (u.endsWith('/data/config.json')) return new Response(JSON.stringify({ dm: { enabled: dmEnabled, words: ['住みたい', '入居'] } }), { status: 200 });
    if (/graph\.instagram\.com\/v21\.0\/5001\?fields=username,name,is_user_follow_business/.test(u)) return new Response(JSON.stringify({ username: 'dm_user', name: 'DM', is_user_follow_business: true }), { status: 200 });
    if (/\/me\/messages$/.test(u)) return new Response('{"message_id":"m"}', { status: 200 });
    if (/api\.github\.com/.test(u)) return new Response(null, { status: 204 });
    return new Response('{}', { status: 404 });
  };
  const post = async (payload) => {
    const body = new TextEncoder().encode(JSON.stringify(payload));
    const sig = 'sha256=' + crypto.createHmac('sha256', 'APPSECRET').update(body).digest('hex');
    const waits = [];
    const res = await W.default.fetch(new Request('https://w.example/', { method: 'POST', body, headers: { 'X-Hub-Signature-256': sig } }), env, { waitUntil: (p) => waits.push(p) });
    await Promise.all(waits);
    return res;
  };
  const msg = (sid, mid, text, extra = {}) => ({ sender: { id: sid }, recipient: { id: '17841' }, timestamp: Date.now(), message: { mid, text, ...extra } });
  try {
    // 偽の Webhook：ふつうの DM・入居の DM・自分の送った物（echo）・自分のアカウント
    assert.deepStrictEqual(W.dmMessages({ object: 'instagram', entry: [{ id: '17841', messaging: [msg('5001', 'mA', '住みたい'), msg('5002', 'mE', '住みたい', { is_echo: true }), msg('17841', 'mO', '住みたい')] }] }).map((m) => m.mid), ['mA']);
    assert.strictEqual(W.dmMessages({ object: 'instagram', entry: [{ id: '1', changes: [{ field: 'messages', value: msg('5003', 'mC', '入居') }] }] }).length, 1, 'テスト送信の形も読む');
    let res = await post({ object: 'instagram', entry: [{ id: '17841', messaging: [msg('5001', 'mid.1', '住みたい ピッケル'), msg('5001', 'mid.2', 'こんにちは')] }] });
    assert.strictEqual(res.status, 200);
    const keys = [...store.keys()].filter((k) => k.startsWith('dmq:'));
    assert.strictEqual(keys.length, 1, '入居の言葉の DM だけ積む');
    const item = JSON.parse(store.get(keys[0]));
    assert.deepStrictEqual({ u: item.username, f: item.follows, s: item.igsid }, { u: 'dm_user', f: true, s: '5001' });
    assert.ok(kv.ttl <= 24 * 3600, '24 時間で消える');
    const gh = calls.filter((c) => /api\.github\.com/.test(c.u));
    assert.strictEqual(gh.length, 1);
    const ghBody = JSON.parse(gh[0].init.body);
    assert.strictEqual(ghBody.event_type, 'ig-dm');
    assert.ok(!/5001|dm_user|住みたい/.test(gh[0].init.body), 'GitHub には中身を送らない');
    assert.ok(calls.every((c) => !/access_token=/.test(c.u) || !/IGtest/.test(c.u)), 'トークンは URL に入れない');
    // Meta の送り直しは積み直さない
    await post({ object: 'instagram', entry: [{ id: '17841', messaging: [msg('5001', 'mid.1', '住みたい ピッケル')] }] });
    assert.strictEqual([...store.keys()].filter((k) => k.startsWith('dmq:')).length, 1);
    // /dm/queue：合言葉がないと読めない
    res = await W.default.fetch(new Request('https://w.example/dm/queue'), env, { waitUntil() {} });
    assert.strictEqual(res.status, 403);
    res = await W.default.fetch(new Request('https://w.example/dm/queue', { headers: { Authorization: 'Bearer ' + TOKEN } }), env, { waitUntil() {} });
    const q = await res.json();
    assert.strictEqual(q.items.length, 1); assert.strictEqual(q.items[0].text, '住みたい ピッケル');
    // tools/dm.js の pull / done も同じ受け口で
    const DM = require('../tools/dm');
    const fetchFn = (u, init) => W.default.fetch(new Request(u, init), env, { waitUntil() {} });
    const pulled = await DM.pull({ env: { DM_QUEUE_URL: 'https://w.example/', DM_QUEUE_TOKEN: TOKEN }, fetchFn });
    assert.strictEqual(pulled[0].id, q.items[0].id);
    calls.length = 0;
    const r = await DM.done([{ ids: [pulled[0].id], text: 'ようこそ → https://hajimarijima.github.io/?v=k1' }], { env: { DM_QUEUE_URL: 'https://w.example', DM_QUEUE_TOKEN: TOKEN }, fetchFn });
    assert.deepStrictEqual(r, { sent: 0, removed: 1 }, 'PLAY_DB が無い時は返事しない（1 人 24 時間・1 日の上限を数えられないため）');
    assert.ok(!calls.some((c) => /\/me\/messages$/.test(c.u)), 'すぐには送らない');
    assert.strictEqual([...store.keys()].filter((k) => k.startsWith('dmq:')).length, 0, '返したら消す');
    // 24 時間を過ぎた DM には返事しない（消すだけ）
    store.set('dmq:' + 'c'.repeat(32), JSON.stringify({ igsid: '5009', text: '住みたい', at: new Date(Date.now() - 25 * 3600e3).toISOString() }));
    calls.length = 0;
    res = await W.default.fetch(new Request('https://w.example/dm/done', { method: 'POST', headers: { Authorization: 'Bearer ' + TOKEN }, body: JSON.stringify({ items: [{ ids: ['c'.repeat(32)], text: 'x' }] }) }), env, { waitUntil() {} });
    assert.deepStrictEqual(await res.json(), { sent: 0, removed: 1 });
    assert.ok(!calls.some((c) => /messages$/.test(c.u)));
    // /dm/done も合言葉がないと使えない・合言葉が短い時は使えない
    res = await W.default.fetch(new Request('https://w.example/dm/done', { method: 'POST', body: '{}' }), env, { waitUntil() {} });
    assert.strictEqual(res.status, 403);
    res = await W.default.fetch(new Request('https://w.example/dm/queue', { headers: { Authorization: 'Bearer short' } }), { ...env, DM_QUEUE_TOKEN: 'short' }, { waitUntil() {} });
    assert.strictEqual(res.status, 403);
    // サイトの config で切ってある時は積まない
    W._resetDmConfig(); dmEnabled = false;
    await post({ object: 'instagram', entry: [{ id: '17841', messaging: [msg('5001', 'mid.3', '住みたい')] }] });
    assert.strictEqual([...store.keys()].filter((k) => k.startsWith('dmq:')).length, 0, 'dm.enabled が false なら積まない');
  } finally { globalThis.fetch = realFetch; W._resetDmConfig(); }
  const src = fs.readFileSync(path.join(ROOT, 'tools', 'webhook', 'worker.mjs'), 'utf8') + fs.readFileSync(path.join(ROOT, 'tools', 'dm.js'), 'utf8');
  assert.ok(!/ghp_|github_pat_|IGQ|EAA[A-Za-z0-9]{10}/.test(src), '鍵をコードに書かない');
});
at('DM で入居：取りこぼした DM を会話から拾う（KV に書けなかった時など。sweepPick・sweepDm）', async () => {
  const W = await import(require('url').pathToFileURL(path.join(ROOT, 'tools', 'webhook', 'worker.mjs')).href);
  const now = Date.parse('2026-11-30T01:00:00Z'), ago = (min) => new Date(now - min * 60e3).toISOString().replace('.000Z', '+0000');
  const me = { id: '17841', username: OWNER };
  const conv = (user, sid, msgs) => ({ updated_time: msgs[0][1], messages: { data: msgs.map(([who, t, text], i) => ({ id: `m_${sid}_${i}`, created_time: t, from: who === 'me' ? me : { id: sid, username: user }, message: text })) } });
  const convs = [
    conv('alice', '501', [['u', ago(100), '住みたいです！']]), // 返事なし・100 分前 → 拾う
    conv('bob', '502', [['me', ago(30), 'ようこそ'], ['u', ago(40), '住みたい']]), // 返事済み → 拾わない
    conv('carol', '503', [['u', ago(60), '住みたい']]), // 60 分前（Webhook の返事を待つ）→ まだ拾わない
    conv('dave', '504', [['u', ago(60 * 25), '住みたい']]), // 23 時間より前 → 拾わない
    conv('erin', '505', [['u', ago(20), 'こんにちは']]), // 入居の言葉なし → 拾わない
    conv('Frank', '506', [['u', ago(300), '住みたい']]), // DM_SWEEP_SINCE より前。DM_RECOVER にいる時だけ拾う
    conv('gina', '507', [['u', ago(300), '住みたい']]), // DM_SWEEP_SINCE より前・DM_RECOVER にいない → 拾わない
  ];
  const opt = { nowMs: now, own: ['17841', OWNER], since: now - 120 * 60e3, recover: ['frank'], words: ['住みたい'] };
  const r = W.sweepPick(convs, opt);
  assert.deepStrictEqual(r.pick.map((x) => x.username).sort(), ['Frank', 'alice']);
  assert.deepStrictEqual(r.pending.sort(), ['alice', 'carol', 'gina'], '返事のない入居の DM の送り主（DM_RECOVER の人は別に数える）');
  assert.deepStrictEqual(r.found.frank, { join: true, hours: 5, replied: false });
  // DM_RECOVER の人は、町のアカウントがそのあと返事していても拾う（「すみたいです」も入居の言葉）
  const hank = conv('hank', '508', [['me', ago(100), 'フォローしてからもう一度'], ['u', ago(110), 'すみたいです']]);
  const r2 = W.sweepPick([hank], { ...opt, recover: ['hank'], words: ['住みたい', 'すみたい'] });
  assert.deepStrictEqual(r2.pick.map((x) => x.username), ['hank']); assert.strictEqual(r2.found.hank.replied, true);
  assert.strictEqual(W.sweepPick([hank], { ...opt, recover: [], words: ['住みたい', 'すみたい'] }).pick.length, 0, 'ふつうの人は返事のあとは拾わない');
  const a = r.pick.find((x) => x.username === 'alice');
  assert.deepStrictEqual({ igsid: a.igsid, mid: a.mid, text: a.text, at: a.at }, { igsid: '501', mid: 'm_501_0', text: '住みたいです！', at: new Date(now - 100 * 60e3).toISOString() });
  // sweepDm：会話を読んで handleDm と同じく積み、join を動かす。積んである DM は積み直さない
  W._resetDmConfig();
  const store = new Map();
  const kv = { get: async (k) => (store.has(k) ? store.get(k) : null), put: async (k, v) => { store.set(k, v); }, delete: async (k) => { store.delete(k); }, list: async ({ prefix }) => ({ keys: [...store.keys()].filter((k) => k.startsWith(prefix)).map((name) => ({ name })) }) };
  const calls = [], realFetch = globalThis.fetch;
  globalThis.fetch = async (url, init = {}) => {
    const u = String(url); calls.push({ u, init });
    if (u.endsWith('/data/config.json')) return new Response(JSON.stringify({ dm: { enabled: true, words: ['住みたい'] } }), { status: 200 });
    if (/\/17841\/conversations\?platform=instagram/.test(u)) return new Response('{"error":{"code":298}}', { status: 403 }); // 読めない時は次の ID（me）で
    if (/\/me\/conversations\?platform=instagram/.test(u)) return new Response(JSON.stringify({ data: convs }), { status: 200 });
    if (/\/501\?fields=username/.test(u)) return new Response(JSON.stringify({ username: 'alice', is_user_follow_business: true }), { status: 200 });
    if (/\/506\?fields=username/.test(u)) return new Response('{}', { status: 400 }); // 読めない時は会話の名前を使う
    if (/api\.github\.com/.test(u)) return new Response(null, { status: 204 });
    return new Response('{}', { status: 404 });
  };
  try {
    assert.strictEqual(await W.sweepDm({ TOWN_KV: kv, IG_TOKEN: 'IGtest', DM_SEND_ID: '17841' }, now), 0, '既定（DM_SWEEP なし）では拾わない');
    const env = { TOWN_KV: kv, IG_TOKEN: 'IGtest', GH_DISPATCH_TOKEN: 'gh', DM_SEND_ID: '17841', DM_SWEEP: 'on', DM_SWEEP_SINCE: new Date(now - 120 * 60e3).toISOString(), DM_RECOVER: '@Frank' };
    assert.strictEqual(await W.sweepDm(env, now), 2);
    const items = [...store.entries()].filter(([k]) => k.startsWith('dmq:')).map(([, v]) => JSON.parse(v));
    assert.deepStrictEqual(items.map((x) => [x.igsid, x.username, x.follows]).sort(), [['501', 'alice', true], ['506', 'Frank', null]]);
    assert.strictEqual(calls.filter((c) => /api\.github\.com/.test(c.u)).length, 1, 'join を 1 回動かす');
    assert.ok(store.has('rcv:frank'), 'DM_RECOVER の人は 1 回だけ拾う印');
    assert.ok(calls.every((c) => !/IGtest/.test(c.u)), 'トークンは URL に入れない');
    calls.length = 0;
    assert.strictEqual(await W.sweepDm(env, now), 0, '積んである DM は積み直さない');
    assert.strictEqual(calls.filter((c) => /api\.github\.com/.test(c.u)).length, 0);
    assert.strictEqual(await W.sweepDm({ ...env, DM_SWEEP: 'off' }, now), 0);
    // KV に書けない日（無料の上限）は積めないが、落ちずに次の見回りでまた拾う
    store.clear();
    const fail = { ...kv, put: async () => { throw new Error('KV put() limit exceeded for the day.'); } };
    await assert.rejects(W.sweepDm({ ...env, TOWN_KV: fail }, now));
    assert.strictEqual(await W.sweepDm(env, now), 2, '書けるようになったら拾う');
  } finally { globalThis.fetch = realFetch; W._resetDmConfig(); }
  const src = fs.readFileSync(path.join(ROOT, 'tools', 'webhook', 'worker.mjs'), 'utf8');
  assert.ok(/env\.DM_SWEEP === 'on' && min % SWEEP_EVERY_MIN === 0\) ctx\.waitUntil\(sweepDm\(env\)/.test(src), 'DM_SWEEP が on の時だけ拾う');
});
at('受け口の書き込みを減らす：もらった物はその日の記録（pd）に入れる・遊びの書き込みは 1 日 800 回で止める', async () => {
  const W = await import(require('url').pathToFileURL(path.join(ROOT, 'tools', 'webhook', 'worker.mjs')).href);
  W._resetSiteConfig(); W._resetWriteCount();
  const store = new Map(); let puts = 0;
  const kv = { get: async (k) => (store.has(k) ? store.get(k) : null), put: async (k, v) => { puts++; store.set(k, v); }, delete: async (k) => { store.delete(k); }, list: async ({ prefix }) => ({ keys: [...store.keys()].filter((k) => k.startsWith(prefix)).map((name) => ({ name })), list_complete: true }) };
  const QT = 'q'.repeat(24), env = { TOWN_KV: kv, DM_QUEUE_TOKEN: QT, SITE_ORIGIN: 'https://isle.example', _rnd: () => 0.99 };
  const realFetch = globalThis.fetch; globalThis.fetch = async () => new Response('{}', { status: 404 });
  const now = Date.parse('2026-11-30T03:00:00Z');
  try {
    const tok = await W.issueMe(env, 'alice', now);
    const call = async (p, body, t = tok) => { const r = await W.playApi(new Request('https://w.example' + p, { method: body ? 'POST' : 'GET', headers: { Authorization: 'Bearer ' + t, 'Content-Type': 'application/json' }, ...(body ? { body: JSON.stringify(body) } : {}) }), env, now); return { status: r.status, j: await r.json() }; };
    puts = 0;
    for (let i = 0; i < 5; i++) assert.strictEqual((await call('/play/chore', { kind: 'tree' })).status, 200);
    assert.strictEqual(puts, 10, 'おてつだい 1 回で 2 回（その日の記録・みんなの合計）。宝箱も記録といっしょ');
    assert.ok(![...store.keys()].some((k) => k.startsWith('wk:')), 'もらった物のために wk: を書かない');
    const day = JSON.parse(store.get('pd:2026-11-30:alice'));
    assert.deepStrictEqual(day.gains.map((o) => [o.t, o.src, o.items]), [['gain', 'chore', [['treasure_box', 1]]]]);
    // /play/pull：gains は shop の ops に入り、days には残らない（毎日の更新は前と同じ形で読む）
    const pr = await W.playApi(new Request('https://w.example/play/pull?days=1', { headers: { Authorization: 'Bearer ' + QT } }), env, now);
    const pj = await pr.json();
    assert.deepStrictEqual(pj.shop['2026-11-30'].alice.map((o) => o.src), ['chore']);
    assert.ok(!('gains' in pj.days['2026-11-30'].alice));
    // 持ち物の見え方（/shop/state）にも入る
    const st = await call('/shop/state');
    assert.ok(st.j.ops.some((o) => o.t === 'gain' && o.src === 'chore'), '工房の見え方にもらった物が出る');
    // 同じ設定なら書かない
    await call('/me/settings', { oreMode: 'self' }); puts = 0;
    await call('/me/settings', { oreMode: 'self' });
    assert.strictEqual(puts, 0, '同じ値なら書かない');
    // 1 日の遊びの書き込みが 800 回になったら止める（DM の入居・専用のリンクは止めない）
    store.set('wc:2026-11-30', '800'); W._resetWriteCount();
    const busy = await call('/play/chore', { kind: 'rock' });
    assert.strictEqual(busy.status, 429); assert.strictEqual(busy.j.error, 'busy');
    assert.strictEqual((await call('/me')).status, 200, '読むだけの口は止めない');
    const t2 = await W.issueMe(env, 'bob', now); assert.ok(t2, '専用のリンクは作れる');
    // 数えた回数は 20 回ごとに wc: に足す
    store.set('wc:2026-11-30', '0'); W._resetWriteCount();
    for (let i = 0; i < 5; i++) await call('/play/chore', { kind: 'rock' }, t2);
    for (let i = 0; i < 10; i++) await call('/me/settings', { oreMode: i % 2 ? 'self' : 'storage' }, t2);
    assert.ok(Number(store.get('wc:2026-11-30')) >= 20, '書いた回数を数える');
  } finally { globalThis.fetch = realFetch; W._resetSiteConfig(); W._resetWriteCount(); }
});
at('遊びの記録は D1（PLAY_DB）に：KV には書かない・D1 に無いキーは KV から読む・800 回では止めない・pull は同じ形', async () => {
  const W = await import(require('url').pathToFileURL(path.join(ROOT, 'tools', 'webhook', 'worker.mjs')).href);
  W._resetSiteConfig(); W._resetWriteCount(); W._resetPlayTable();
  const store = new Map(); let kvPuts = 0;
  const kv = { get: async (k) => (store.has(k) ? store.get(k) : null), put: async (k, v) => { kvPuts++; store.set(k, v); }, delete: async (k) => { kvPuts++; store.delete(k); }, list: async ({ prefix }) => ({ keys: [...store.keys()].filter((k) => k.startsWith(prefix)).sort().map((name) => ({ name })), list_complete: true }) };
  // D1 のかんたんなまね（worker.mjs が使う文だけ）
  const rows = new Map(); let dbWrites = 0, made = false;
  const db = { prepare: (sql) => { let a = []; const st = { bind: (...x) => { a = x; return st; },
    first: async () => { const r = rows.get(a[0]); return r ? { v: r.v, exp: r.exp } : null; },
    all: async () => ({ results: [...rows.entries()].filter(([k]) => k >= a[0] && k < a[1]).map(([k, r]) => ({ k, v: r.v, exp: r.exp })) }),
    run: async () => {
      if (/^CREATE TABLE/.test(sql)) { made = true; return { meta: {} }; }
      assert.ok(made, '表を作ってから使う');
      if (/^INSERT INTO play/.test(sql)) { dbWrites++; rows.set(a[0], { v: a[1], exp: a[2], at: a[3] }); return { meta: { changes: 1 } }; }
      if (/^DELETE FROM play/.test(sql)) { let n = 0; for (const [k, r] of rows) if (r.v != null && r.exp != null && r.exp < a[0]) { rows.delete(k); n++; } return { meta: { changes: n } }; }
      throw new Error('知らない文 ' + sql);
    } }; return st; } };
  const QT = 'q'.repeat(24), env = { TOWN_KV: kv, PLAY_DB: db, DM_QUEUE_TOKEN: QT, SITE_ORIGIN: 'https://isle.example', _rnd: () => 0.99 };
  const realFetch = globalThis.fetch; globalThis.fetch = async () => new Response('{}', { status: 404 });
  const now = Date.parse('2026-11-30T03:00:00Z');
  try {
    const tok = await W.issueMe(env, 'alice', now); // 専用のリンクも D1 に（2026-11-30）
    assert.ok(![...store.keys()].some((k) => k.startsWith('me:')) && [...rows.keys()].some((k) => k.startsWith('me:')));
    // 移る前に KV にあった分（設定・プレイ時間・きょうの記録・みんなの合計）
    store.set('set:alice', JSON.stringify({ oreMode: 'storage', birthday: '01-02' }));
    store.set('pt:alice', JSON.stringify({ total: 40, days: { '2026-11-30': 40 }, last: now - 3600e3 }));
    store.set('pd:2026-11-30:alice', JSON.stringify({ fish: 0, chores: 2, treasure: false, catches: [] }));
    store.set('chore:2026-11-30', JSON.stringify({ wood: 5, stone: 0, berry: 0, water: 0, total: 5 }));
    store.set('pd:2026-11-30:carol', JSON.stringify({ fish: 1, chores: 0, treasure: false, catches: [['sardine', 10]] }));
    store.set('wc:2026-11-30', '800'); // KV の時の上限（800）に来ていても、D1 なら止めない
    const call = async (p, body, t = tok) => { const r = await W.playApi(new Request('https://w.example' + p, { method: body ? 'POST' : 'GET', headers: { Authorization: 'Bearer ' + t, 'Content-Type': 'application/json' }, ...(body ? { body: JSON.stringify(body) } : {}) }), env, now); return { status: r.status, j: await r.json() }; };
    const me = await call('/me');
    assert.strictEqual(me.status, 200);
    assert.strictEqual(me.j.settings.oreMode, 'storage', 'D1 に無い設定は KV から読む');
    assert.strictEqual(me.j.day.chores, 2, 'D1 に無いきょうの記録は KV から読む');
    assert.strictEqual(me.j.choreTotal, 5);
    kvPuts = 0;
    const c = await call('/play/chore', { kind: 'tree' });
    assert.strictEqual(c.status, 200, '800 回では止めない');
    assert.strictEqual(c.j.choreTotal, 6, 'KV の合計の続きから数える');
    assert.strictEqual(JSON.parse(rows.get('pd:2026-11-30:alice').v).chores, 3);
    assert.ok(rows.get('pd:2026-11-30:alice').exp > now, '消える時刻（expirationTtl）も D1 に');
    await call('/me/settings', { mbti: 'INTJ' });
    const s = JSON.parse(rows.get('set:alice').v);
    assert.strictEqual(s.oreMode, 'storage'); assert.strictEqual(s.mbti, 'INTJ');
    await call('/play/ping', { min: 20 });
    assert.strictEqual(JSON.parse(rows.get('pt:alice').v).total, 60, 'プレイ時間は KV の分に足す');
    store.set('trs:2026-11-30', JSON.stringify({ villager: 'carol', at: '2026-11-30T01:00:00Z' })); // 宝探しのいちばん乗り（KV にだけある）
    for (let i = 0; i < 25; i++) await call('/me/settings', { oreMode: i % 2 ? 'self' : 'storage' });
    assert.ok(Number(rows.get('wc:2026-11-30').v) >= 800 + 20, '書いた回数は D1 に数える');
    assert.strictEqual(kvPuts, 0, '遊びでは KV に 1 回も書かない（数える分も）');
    assert.strictEqual(JSON.parse(store.get('pd:2026-11-30:alice')).chores, 2, 'KV の古い値はそのまま');
    // /play/pull：D1 と KV の両方から、前と同じ形で返す（D1 にあればそちら）
    const pr = await W.playApi(new Request('https://w.example/play/pull?days=1', { headers: { Authorization: 'Bearer ' + QT } }), env, now);
    const pj = await pr.json();
    assert.deepStrictEqual(Object.keys(pj).filter((k) => ['settings', 'days', 'chores', 'treasure'].includes(k)).sort(), ['chores', 'days', 'settings', 'treasure']);
    assert.strictEqual(pj.days['2026-11-30'].alice.chores, 3, 'D1 の新しい値');
    assert.strictEqual(pj.days['2026-11-30'].carol.fish, 1, 'KV にしかない人も入る');
    assert.strictEqual(pj.chores['2026-11-30'].total, 6);
    assert.strictEqual(pj.settings.alice.mbti, 'INTJ');
    assert.strictEqual(pj.treasure['2026-11-30'].villager, 'carol');
    // ストアの delete は消した印を残し、KV の古い値を出さない・list にも出さない
    const ps = W.playStore(db, kv, now);
    await ps.delete('pd:2026-11-30:carol');
    assert.strictEqual(await ps.get('pd:2026-11-30:carol'), null);
    assert.ok(!(await ps.list({ prefix: 'pd:2026-11-30:' })).keys.some((x) => x.name.endsWith(':carol')));
    // 時間が切れた記録は読まない・cron で消す（消した印は残す）
    await ps.put('tmp:x', '1', { expirationTtl: 60 });
    assert.strictEqual(await W.playStore(db, kv, now + 120e3).get('tmp:x'), null);
    assert.strictEqual(await W.playCleanup(env, now + 120e3), 1);
    assert.ok(rows.has('pd:2026-11-30:carol'), '消した印は残る');
    // 上限は 8 万回
    rows.set('wc:2026-11-30', { v: '80000', exp: null }); W._resetWriteCount();
    const busy = await call('/play/chore', { kind: 'rock' });
    assert.strictEqual(busy.status, 429); assert.strictEqual(busy.j.error, 'busy');
    // 入居の DM の受付（専用のリンク）も D1 に書く（KV には書かない）
    kvPuts = 0; await W.issueMe(env, 'dave', now); assert.strictEqual(kvPuts, 0); assert.ok(rows.has('mev:dave'));
    const src = fs.readFileSync(path.join(ROOT, 'tools', 'webhook', 'worker.mjs'), 'utf8');
    assert.ok(/min % 1440 === 0\) ctx\.waitUntil\(playCleanup\(env\)/.test(src), 'cron で 1 日 1 回消す');
  } finally { globalThis.fetch = realFetch; W._resetSiteConfig(); W._resetWriteCount(); W._resetPlayTable(); }
});
at('DM で入居：「住みてえ」「すみてぇ」なども入居の言葉（「住みたくない」は読まない）', async () => {
  const W = await import(require('url').pathToFileURL(path.join(ROOT, 'tools', 'webhook', 'worker.mjs')).href);
  const DM = require('../tools/dm.js');
  const words = ['住みたい', 'すみたい', '入居', '入村'];
  const yes = ['住みてえ', '住みてぇ！', 'すみてえ', 'すみてぇ〜', '住みたいです', '住みたぁい', '住みたーい🏠', 'スミタイ', '住み たい', '島に住みてえっす', '入居したい', 'ここに すみたい！！'];
  const no = ['住みたくない', 'すみたくないです', '住めないです', '入居しない', 'こんにちは', '住所おしえて', 'すごいね'];
  for (const s of yes) { assert.ok(W.dmWordHit(s, words), '受け口 ' + s); assert.ok(DM.dmJoinWord(s, words), 'dm.js ' + s); }
  for (const s of no) { assert.ok(!W.dmWordHit(s, words), '受け口 ' + s); assert.strictEqual(DM.dmJoinWord(s, words), null, 'dm.js ' + s); }
  assert.strictEqual(DM.dmJoinWord('住みてえ', words), '住みたい', '言い方のちがいは「住みたい」として読む');
  assert.strictEqual(DM.dmJoinWord('住みてえ', ['入居']), '住みたい', 'config の言葉に「住みたい」が無くても');
  // 取りこぼしを拾う（sweepPick）でも
  const now = Date.parse('2026-11-30T01:00:00Z');
  const conv = { updated_time: new Date(now - 120 * 60e3).toISOString(), messages: { data: [{ id: 'm1', created_time: new Date(now - 120 * 60e3).toISOString(), from: { id: '601', username: 'perupe' }, message: '住みてえ' }] } };
  assert.deepStrictEqual(W.sweepPick([conv], { nowMs: now, own: ['17841'], words }).pick.map((x) => x.username), ['perupe']);
});
at('DM で入居：KV に書けない日も止まらない（dmq:・rcv:・専用のリンク・フォロワー数も D1 に。KV は読むだけ）', async () => {
  const W = await import(require('url').pathToFileURL(path.join(ROOT, 'tools', 'webhook', 'worker.mjs')).href);
  W._resetDmConfig(); W._resetSiteConfig(); W._resetPlayTable(); W._resetDmTable(); W._resetWriteCount();
  const sha = (s) => require('crypto').createHash('sha256').update(s).digest('hex');
  const store = new Map(); let kvLists = 0;
  const full = async () => { throw new Error('KV put() limit exceeded for the day.'); };
  const kv = { get: async (k) => (store.has(k) ? store.get(k) : null), put: full, delete: full, list: async ({ prefix }) => { kvLists++; return { keys: [...store.keys()].filter((k) => k.startsWith(prefix)).map((name) => ({ name })), list_complete: true }; } };
  const rows = new Map(), out = new Map(), rate = new Map(), XD = dmD1();
  const viaX = (sql, a) => (/dm_sent|dm_hist|dm_who|SUM\(n\)/.test(sql) ? XD.ex(sql, a) : undefined);
  const db = { prepare: (sql) => { let a = []; const st = { bind: (...x) => { a = x; return st; },
    first: async () => { if (viaX(sql, a) !== undefined) return viaX(sql, a); if (/^SELECT v, exp FROM play/.test(sql)) { const r = rows.get(a[0]); return r ? { v: r.v, exp: r.exp } : null; } if (/^SELECT n FROM dm_rate/.test(sql)) return rate.has(a[0]) ? { n: rate.get(a[0]) } : null; throw new Error('知らない文 ' + sql); },
    all: async () => {
      if (viaX(sql, a) !== undefined) return viaX(sql, a);
      if (/^SELECT k, v, exp FROM play/.test(sql)) return { results: [...rows.entries()].filter(([k]) => k >= a[0] && k < a[1]).map(([k, r]) => ({ k, v: r.v, exp: r.exp })) };
      if (/FROM dm_out WHERE due/.test(sql)) return { results: [...out.entries()].map(([igsid, r]) => ({ igsid, ...r })).filter((r) => r.due <= a[0]).sort((x, y) => x.due - y.due).slice(0, a[1]) };
      throw new Error('知らない文 ' + sql);
    },
    run: async () => {
      if (/^CREATE TABLE/.test(sql)) return { meta: {} };
      if (viaX(sql, a) !== undefined) return viaX(sql, a);
      if (/^INSERT INTO play/.test(sql)) { rows.set(a[0], { v: a[1], exp: a[2] }); return { meta: { changes: 1 } }; }
      if (/^INSERT INTO dm_out/.test(sql)) { const o = out.get(a[0]); out.set(a[0], { text: a[1], due: o ? o.due : a[2], exp: a[3], at: a[4] }); return { meta: { changes: 1 } }; }
      if (/^DELETE FROM dm_out/.test(sql)) { const r = out.get(a[0]); if (r && r.at === a[1]) { out.delete(a[0]); return { meta: { changes: 1 } }; } return { meta: { changes: 0 } }; }
      if (/^INSERT INTO dm_rate/.test(sql)) { rate.set(a[0], (rate.get(a[0]) || 0) + 1); return { meta: { changes: 1 } }; }
      if (/^DELETE FROM dm_rate/.test(sql)) return { meta: { changes: 0 } };
      if (/^DELETE FROM dm_guide WHERE at < /.test(sql)) return { meta: { changes: 0 } }; // 1 時間に 1 回の古い記録の掃除（入居の案内。時刻しだいで走る）
      throw new Error('知らない文 ' + sql);
    } }; return st; } };
  const now = Date.now(), QT = 'q'.repeat(24); // handleDm・dmQueue は今の時刻で書く・読む
  const conv = { updated_time: new Date(now - 11 * 3600e3).toISOString(), messages: { data: [{ id: 'mx1', created_time: new Date(now - 11 * 3600e3).toISOString(), from: { id: '7002', username: 'perupe' }, message: '住みてえ' }] } };
  const sends = [], gh = [], realFetch = globalThis.fetch;
  globalThis.fetch = async (url, init = {}) => {
    const u = String(url);
    if (u.endsWith('/data/config.json')) return new Response(JSON.stringify({ dm: { enabled: true, words: ['住みたい', 'すみたい'] } }), { status: 200 });
    if (/\/7001\?fields=username/.test(u)) return new Response(JSON.stringify({ username: 'reyre', is_user_follow_business: true }), { status: 200 });
    if (/\/conversations\?platform=instagram/.test(u)) return new Response(JSON.stringify({ data: [conv] }), { status: 200 });
    if (/fields=followers_count/.test(u)) return new Response(JSON.stringify({ followers_count: 321 }), { status: 200 });
    if (/\/messages$/.test(u)) { sends.push(JSON.parse(init.body)); return new Response('{}', { status: 200 }); }
    if (/api\.github\.com/.test(u)) { gh.push(u); return new Response(null, { status: 204 }); }
    return new Response('{}', { status: 404 });
  };
  const env = { TOWN_KV: kv, PLAY_DB: db, IG_TOKEN: 'IGtest', IG_USER_ID: '17841', DM_SEND_ID: '17841', GH_DISPATCH_TOKEN: 'gh', DM_QUEUE_TOKEN: QT, SITE_ORIGIN: 'https://isle.example', _rnd: () => 0.5, _sleep: async () => {} };
  try {
    // Webhook の DM を積む（KV の put は失敗する日）
    assert.strictEqual(await W.handleDm(env, [{ mid: 'mid1', igsid: '7001', text: '住みたいです', at: new Date(now - 60e3).toISOString() }]), 1);
    assert.strictEqual(gh.length, 1, 'join を動かす');
    assert.ok([...rows.keys()].some((k) => k.startsWith('dmq:')));
    // 取りこぼし（DM_SWEEP_SINCE より前・DM_RECOVER の人）も拾い、rcv: も D1 に
    const env2 = { ...env, DM_SWEEP: 'on', DM_SWEEP_SINCE: new Date(now - 3600e3).toISOString(), DM_RECOVER: 'dgmryf,Perupe' };
    assert.strictEqual(await W.sweepDm(env2, now), 1);
    assert.ok(rows.has('rcv:perupe'));
    assert.strictEqual(await W.sweepDm(env2, now), 0, '同じ人は 2 回拾わない');
    // /dm/queue は D1 から（もう KV に積まないので KV の一覧は読まない）
    const q = await (await W.dmQueue(new Request('https://w.example/dm/queue', { headers: { Authorization: 'Bearer ' + QT } }), env)).json();
    assert.deepStrictEqual(q.items.map((x) => x.igsid).sort(), ['7001', '7002']);
    assert.strictEqual(kvLists, 0);
    // /dm/done：ID 入りの返事はその場で送る。送る時にログイン用の ID を D1 に作る。送るのは 1 人 1 通
    const items = q.items.map((x) => ({ ids: [x.id], text: 'ようこそ！', kind: 'welcome', villager: x.igsid === '7001' ? 'reyre' : 'perupe' }));
    const d = await (await W.dmDone(new Request('https://w.example/dm/done', { method: 'POST', headers: { Authorization: 'Bearer ' + QT }, body: JSON.stringify({ items }) }), env, now)).json();
    assert.deepStrictEqual(d, { sent: 2, removed: 2, queued: 0 });
    assert.strictEqual(await W.dmSendDue(env, now + 45 * 60e3), 0);
    assert.strictEqual(await W.dmSendDue(env, now + 47 * 60e3), 0);
    assert.deepStrictEqual(sends.map((s) => s.recipient.id).sort(), ['7001', '7002'], '二重に送らない');
    assert.ok(rows.has('lidv:reyre') && rows.has('lidv:perupe'));
    const lid = sends.find((s) => s.recipient.id === '7001').message.text.split('\n').pop();
    const lr = await W.loginId(new Request('https://w.example/login/id', { method: 'POST', body: JSON.stringify({ id: lid }) }), env, now + 50 * 60e3);
    const tok = (await lr.json()).token;
    // 遊ぶページのログイン確認（whoIs）：D1 の印で通る
    const me = (t) => W.playApi(new Request('https://w.example/me', { headers: { Authorization: 'Bearer ' + t } }), env, now);
    assert.strictEqual((await me(tok)).status, 200);
    // 移る前に KV に作った印も通る（D1 に無い時だけ KV から読む）。作り直すと KV の古い印は使えない
    const old = 'A'.repeat(32);
    store.set('me:' + sha(old), JSON.stringify({ v: 'carol', at: '2026-11-29T00:00:00Z' })); store.set('mev:carol', sha(old));
    assert.strictEqual((await me(old)).status, 200);
    const fresh = await W.issueMe(env, 'carol', now);
    assert.notStrictEqual((await me(old)).status, 200, '前の印は使えない');
    assert.strictEqual((await me(fresh)).status, 200);
    // フォロワー数も D1 に
    await W.poll({ ...env, GH_DISPATCH_TOKEN: '' }, now);
    assert.strictEqual(JSON.parse(rows.get('stats').v).followers, 321);
    assert.strictEqual((await (await W.stats(env)).json()).followers, 321);
    const src = fs.readFileSync(path.join(ROOT, 'tools', 'webhook', 'worker.mjs'), 'utf8').replace(/\/\/.*$/gm, '');
    assert.ok(!/env\.TOWN_KV\.(put|delete|get)\(/.test(src), 'TOWN_KV に直に書かない（kvOf を通す）');
  } finally { globalThis.fetch = realFetch; W._resetDmConfig(); W._resetSiteConfig(); W._resetPlayTable(); W._resetDmTable(); W._resetWriteCount(); }
});
at('受け口の STORE_MODE：kv・dual・d1kv（既定）・d1 で KV と D1 のどちらに読み書きするか・D1 が無ければ kv', async () => {
  const W = await import(require('url').pathToFileURL(path.join(ROOT, 'tools', 'webhook', 'worker.mjs')).href);
  const mk = () => {
    const store = new Map(), c = { put: 0, get: 0 };
    const kv = { store, c, get: async (k) => { c.get++; return store.has(k) ? store.get(k) : null; }, put: async (k, v) => { c.put++; store.set(k, v); }, delete: async (k) => { c.put++; store.delete(k); }, list: async ({ prefix }) => ({ keys: [...store.keys()].filter((k) => k.startsWith(prefix)).sort().map((name) => ({ name })), list_complete: true }) };
    const rows = new Map();
    const db = { rows, prepare: (sql) => { let a = []; const st = { bind: (...x) => { a = x; return st; },
      first: async () => { const r = rows.get(a[0]); return r ? { v: r.v, exp: r.exp } : null; },
      all: async () => ({ results: [...rows.entries()].filter(([k]) => k >= a[0] && k < a[1]).map(([k, r]) => ({ k, v: r.v, exp: r.exp })) }),
      run: async () => { if (/^CREATE TABLE/.test(sql)) return { meta: {} }; if (/^INSERT INTO play/.test(sql)) { rows.set(a[0], { v: a[1], exp: a[2] }); return { meta: { changes: 1 } }; } throw new Error('知らない文 ' + sql); } }; return st; } };
    return { kv, db };
  };
  assert.strictEqual(W.storeMode({ TOWN_KV: {} }), 'kv', 'D1 が無ければ kv');
  assert.strictEqual(W.storeMode({ TOWN_KV: {}, PLAY_DB: {}, STORE_MODE: 'd1' }), 'd1');
  assert.strictEqual(W.storeMode({ TOWN_KV: {}, PLAY_DB: {} }), 'd1kv', '入れていない時は今までと同じ');
  assert.strictEqual(W.storeMode({ TOWN_KV: {}, PLAY_DB: {}, STORE_MODE: 'へん' }), 'd1kv');
  assert.strictEqual(W.storeMode({ PLAY_DB: {}, STORE_MODE: 'dual' }), 'd1', 'KV が無ければ d1');
  assert.strictEqual(W.storeMode({ TOWN_KV: {}, STORE_MODE: 'd1' }), 'kv', 'D1 が無ければ d1 と書いても kv');
  const now = Date.parse('2026-11-30T03:00:00Z');
  for (const mode of W.STORE_MODES) {
    W._resetPlayTable();
    const { kv, db } = mk(), env = { TOWN_KV: kv, PLAY_DB: db, STORE_MODE: mode };
    kv.store.set('old:x', 'kv の古い値');
    const s = await W.kvOf(env, now);
    await s.put('a', '1', { expirationTtl: 3600 });
    await s.put('b', '2');
    await s.delete('b');
    const inKv = kv.store.has('a'), inD1 = db.rows.has('a');
    assert.strictEqual(inKv, mode === 'kv' || mode === 'dual', mode + '：KV に書くか');
    assert.strictEqual(inD1, mode !== 'kv', mode + '：D1 に書くか');
    if (inD1) assert.strictEqual(db.rows.get('a').exp, now + 3600e3, mode + '：期限も D1 に');
    assert.strictEqual(await s.get('a'), '1');
    assert.strictEqual(await s.get('b'), null, mode + '：消した物は読まない');
    assert.strictEqual(await s.get('old:x'), mode === 'd1' ? null : 'kv の古い値', mode + '：D1 に無い物を KV から読むか');
    assert.deepStrictEqual((await s.list({ prefix: 'old:' })).keys.map((x) => x.name), mode === 'd1' ? [] : ['old:x']);
    if (mode === 'd1') assert.strictEqual(kv.c.get + kv.c.put, 0, 'd1：KV に触らない');
    if (mode === 'dual') assert.ok(!kv.store.has('b'), 'dual：KV からも消す');
  }
  // dual：KV の書き込みが上限で失敗しても、D1 には書けて止まらない
  W._resetPlayTable();
  const { kv, db } = mk(); kv.put = async () => { throw new Error('KV put() limit exceeded for the day.'); };
  const s = await W.kvOf({ TOWN_KV: kv, PLAY_DB: db, STORE_MODE: 'dual' }, now);
  await s.put('dmq:1', '{}', { expirationTtl: 60 });
  assert.ok(db.rows.has('dmq:1'));
  W._resetPlayTable();
});

// ---------- 島の決まり：動物は攻撃すると逃げる（肉は柵で囲ってから）・海にはサメがいて入れない ----------
t('動物の体と柵：柵の中の置き場は重ならず柵に入る・外の動物は柵にかからない・逃げる向きは反対', () => {
  const AM = require('../js/animalmove.js');
  for (const rot of [0, 0.7, Math.PI / 2]) {
    const pen = { x: 10, z: -4, rot };
    for (const kind of Object.keys(AM.BODY)) {
      const qs = [];
      for (let i = 0; i < 9; i++) {
        const s = AM.penSlot(i), w = AM.toWorld(pen, s.x, s.z), q = AM.bodyQuad(kind, w.x, w.z, s.face + rot);
        assert.ok(AM.insidePen(pen, q), `${kind} の置き場 ${i} が柵からはみ出す（rot ${rot}）`);
        for (const o of qs) assert.ok(!AM.quadsOverlap(q, o), `${kind} の置き場が重なる ${i}`);
        qs.push(q);
      }
      // 柵ぎわ・外の点
      assert.ok(!AM.insidePen(pen, AM.bodyQuad(kind, pen.x, pen.z, rot + 0).map((v) => ({ x: v.x + 30, z: v.z }))), '柵の外は中ではない');
      const edge = AM.toWorld(pen, AM.PEN.half, 0);
      assert.ok(!AM.clearOfPen(pen, AM.bodyQuad(kind, edge.x, edge.z, 0)), '柵の線にかかる体はだめ');
      const far = AM.toWorld(pen, 9, 0);
      assert.ok(AM.clearOfPen(pen, AM.bodyQuad(kind, far.x, far.z, 1.2)), '遠くの体は柵にかからない');
    }
    // 柵の点の線はぐるり（門もふさがっている）
    const pts = AM.penFencePoints(pen, 0.9);
    for (const p of pts) { const l = AM.toLocal(pen, p.x, p.z); assert.ok(Math.abs(Math.max(Math.abs(l.x), Math.abs(l.z)) - AM.PEN.half) < 1e-6, '柵の点は柱の線の上'); }
    const gate = AM.toWorld(pen, 0, AM.PEN.half);
    assert.ok(pts.some((p) => Math.hypot(p.x - gate.x, p.z - gate.z) < 0.5), '門の所にも柵の点（人も動物も通れない）');
    const out = AM.outsidePen(pen, 3.0, 0.5, 0.95), lo = AM.toLocal(pen, out.x, out.z);
    assert.ok(Math.max(Math.abs(lo.x), Math.abs(lo.z)) > AM.PEN.half + 0.9, '人は柵の外に立つ');
  }
  // 逃げる向き：おそった人と反対。前は (cos, -sin)
  const h = AM.fleeHeading({ x: 0, z: 0 }, { x: 3, z: 0 }, null, () => true), f = AM.fwd(h);
  assert.ok(f.x > 0.99, '人と反対へ逃げる ' + h);
  const h2 = AM.fleeHeading({ x: 0, z: 0 }, { x: 3, z: 0 }, 0, (a) => Math.abs(AM.angDiff(a, 0)) > 0.6);
  assert.ok(h2 !== null && AM.fwd(h2).x > 0, 'まっすぐ行けなければ少しずらして、やはり離れる向き');
  assert.strictEqual(AM.fleeHeading({ x: 0, z: 0 }, { x: 3, z: 0 }, 0, () => false), null, '追いつめられたら止まる');
  // 動物の向きと進む向き：faceOf → fwd でもどる（横歩き・後ろ歩きをしない向きの決まり）
  for (const [dx, dz] of [[1, 0], [0, 1], [-1, 0.3], [0.2, -1]]) { const v = AM.fwd(AM.faceOf(dx, dz)), L = Math.hypot(dx, dz); assert.ok(Math.abs(v.x - dx / L) < 1e-9 && Math.abs(v.z - dz / L) < 1e-9); }
});
t('海のサメ：背びれは沖だけ（陸・浜・橋・桟橋に近づくと沈む）・進む向きを向く・ときどき見える', () => {
  const AM = require('../js/animalmove.js');
  const cfg = liveCfg(), S = cfg.sea;
  assert.ok(S && S.sharks >= 1 && S.margin >= 5, 'config.sea');
  const w = STORE.readWorld(TOWN_DIR); // 読むだけ
  const world = { ...w, buildings: [...w.buildings, { id: 'dk', type: 'dock', x: 0, z: 49 }] }; // 桟橋があっても近づかない
  let shown = 0;
  for (let k = 0; k < S.sharks; k++) for (let tt = 0; tt < 3000; tt += 0.5) {
    const p = AM.sharkPos(world, k, tt, S);
    if (p.rise <= 0.03) continue;
    shown++;
    assert.ok(AM.seaClear(world, p.x, p.z) > S.margin - 1e-6, `サメが陸・橋・桟橋に近い ${k} ${tt} ${p.x},${p.z}`);
    assert.ok(!AM.nearLand(world, p.x, p.z, S.margin), '浜に上がらない');
    const q = AM.sharkPos(world, k, tt + 0.5, S), v = AM.fwd(p.face), dx = q.x - p.x, dz = q.z - p.z, L = Math.hypot(dx, dz);
    assert.ok(L > 0.3 && (v.x * dx + v.z * dz) / L > 0.95, '進む向きを向く');
  }
  assert.ok(shown > 500, 'ときどき水面に出る ' + shown);
  assert.strictEqual(AM.sharkPos({ buildings: [] }, 0, 1, S), null, '島の町でなければ出ない');
});
t('動物を追う：柵がないと逃げられる（日記・歴史）→ 柵が候補の前へ → 柵の中ならしとめて肉・子も生まれる', () => {
  const HR = require('../js/hours.js');
  assert.strictEqual(HR.parseCode('ht:a3').action, 'hunt'); assert.strictEqual(HR.hourText(HR.parseCode('ht:a3')), '動物を追いかけている');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'town-hunt-'));
  const config = liveCfg();
  config.hunting = { ...config.hunting, tryP: 1, penTryP: 1, perDay: 1, penAfterFails: 1, breed: { every: 0, p: 1, perDay: 1 } };
  fs.writeFileSync(path.join(dir, 'config.json'), JSON.stringify(config));
  const env = { ...process.env, TOWN_DATA: dir };
  const node = (f, ...a) => execFileSync(process.execPath, [path.join(ROOT, f), ...a], { env, encoding: 'utf8' });
  const rd = (f) => (f === 'world.json' ? STORE.readWorld(dir) : f === 'life.json' ? STORE.readLife(dir) : JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')));
  node('tools/init.js', '--demo');
  node('tools/sim.js', '--demo', '--days', '4'); // 食べ物の仕事の人が出る 3 日目から追いかける。逃げられた次の日に柵が候補の前へ
  let w = rd('world.json'), st = rd('state.json'), hist = rd('history.json'), life = rd('life.json');
  const n0 = w.animals.length;
  assert.ok((st.huntFails || 0) >= 1, '逃げられた回数');
  assert.ok(hist.some((h) => /追いかけたが、逃げられた/.test(h.text)), '歴史に「逃げられた」');
  assert.ok(Object.values(life).some((L) => L.diary.some((d) => /走って逃げてしまった/.test(d.text))), '日記に「逃げてしまった」');
  assert.ok(Object.values(life).some((L) => /ht:/.test(L.hours || '')), '1 時間の行動に「動物を追う」');
  assert.ok(hist.some((h) => /柵で囲ってから捕まえよう/.test(h.text)) && st.penAsked, '柵が候補の前に出る');
  assert.strictEqual(w.animals.length, n0);
  assert.ok(!Object.values(st.store).length || !st.store.meat, '野の動物から肉は取れない');
  // 柵を建てた形にして、ブタを 4 頭入れる
  const c = w.campfire || { x: 0, z: 0 };
  const pen = { id: 'bpen', type: 'pen', x: c.x + 14, z: c.z + 6, rot: 0, built: st.day };
  w.buildings.push(pen);
  w.animals.slice(0, 4).forEach((a, i) => Object.assign(a, { kind: 'pig', pen: pen.id, tamedDay: st.day - 1, x: pen.x + i - 1.5, z: pen.z }));
  STORE.writeWorld(dir, w);
  node('tools/sim.js', '--demo');
  w = rd('world.json'); st = rd('state.json'); hist = rd('history.json');
  const items = Object.values(rd('life.json')).reduce((m, L) => { for (const [k, n] of Object.entries(L.items || {})) m[k] = (m[k] || 0) + n; return m; }, {});
  assert.strictEqual(st.hunted, 1, '柵の中の 1 頭をしとめた');
  assert.ok(items.meat >= config.hunting.meat.pig[0], '生肉が手に入る ' + items.meat);
  assert.ok(hist.some((h) => /はじめて肉が手に入った/.test(h.text)), '歴史に残る');
  const pigs = w.animals.filter((a) => a.pen === pen.id && a.kind === 'pig');
  assert.ok(pigs.length >= config.hunting.keepPerKind, 'ふやすための頭数は残す');
  assert.ok(w.animals.some((a) => a.born === st.day) && hist.some((h) => /子が生まれた/.test(h.text)), '柵の中で子が生まれる');
  assert.strictEqual(w.animals.length, n0 - 1 + w.animals.filter((a) => a.born).length, '数が合う');
  assert.ok(new Set(w.animals.map((a) => a.id)).size === w.animals.length, '動物の id は重ならない');
  fs.rmSync(dir, { recursive: true, force: true });
});
t('夜の魔物：3 つ目の大きな島の上だけ（海・段・木・岩に入らない）・重ならない・村の島からは海をはさんで遠い', () => {
  const FM = require('../js/foemove.js'), AM = require('../js/animalmove.js'), IS = require('../js/island.js'), TG = require('../js/terrain_gen.js');
  const cfg = liveCfg(), NF = cfg.nightFoes;
  const kinds = FM.foeKinds(NF);
  assert.ok(NF && NF.enabled && NF.perChunk > 0 && NF.perChunk < 1 && NF.near >= 1 && kinds.length >= 5 && kinds.every((k) => FM.FOE_BODY[k]), 'config.nightFoes');
  for (const k of ['zombie', 'skeleton', 'mud', 'wolf', 'shroom']) assert.ok(kinds.includes(k), '前からいる敵と新しい 3 種がいっしょに出る ' + k);
  assert.deepStrictEqual(FM.foeKinds({ counts: { zombie: 2, mud: 1, nope: 3 } }), ['zombie', 'zombie', 'mud'], '種類ごとの数');
  assert.ok(cfg.enemies && cfg.enemies.enabled === false && /村には来ない/.test(cfg.enemies.note), '村に攻めてくる敵（剣・見張り）はまだ出ない');
  const world = STORE.readWorld(TOWN_DIR); // 読むだけ
  const isl = FM.foeIsland(world, NF.island), main = world.islands.find((i) => i.id === 'main');
  assert.ok(isl && isl.id !== 'main' && isl.id !== 'north' && world.islands.every((i) => i === isl || i.id === 'main' || i.r < isl.r), '3 つ目の大きな島'); // はじまり島（main）が広がったので、main 以外でいちばん大きい島
  const area = FM.foeArea(world, isl, NF);
  assert.ok(IS.shoreDist(isl, area.x, area.z) > area.r, 'うろつく所は島の中');
  assert.ok(-IS.shoreDist(main, area.x, area.z) > 40, 'はじまり島から海をはさんで遠い');
  const T = TG.makeTerrain({ seed: (cfg.terrain || {}).seed || 'town', seaZ: world.seaZ, islands: world.islands });
  const obstacles = FM.foeObstacles(T.chunkObjects, area, TG.BLOCK, TG.CHUNK);
  const fits = FM.makeFoeFits({ isl, heightAt: T.heightAt, obstacles, margin: NF.shore, area });
  const foes = FM.spawnFoes({ list: kinds, area, fits, heightAt: T.heightAt, seed: 'foes:3', level: NF.level ?? 0 });
  assert.strictEqual(foes.length, kinds.length, '全員置ける');
  for (const f of foes) {
    assert.ok(fits(f.kind, f.x, f.z, f.face, f.h0), '置いた所は歩ける所');
    for (const g of foes) if (g !== f) assert.ok(!FM.foesTouch(f.kind, f.x, f.z, f.face, g.kind, g.x, g.z, g.face), '魔物どうし重ならない');
    for (const o of obstacles) assert.ok(Math.hypot(o.x - f.x, o.z - f.z) > o.r, '木・岩にめり込まない');
  }
  // 歩ける所の決まり：海・はじまり島・木の上はだめ。頭の先が海に出る向きもだめ
  const sea = IS.shorePoint(isl, area.ang, -6), f0 = foes[0];
  assert.ok(!fits('mud', sea.x, sea.z, 0, 0), '海には入らない');
  assert.ok(!fits('mud', 0, 0, 0, 0), 'はじまり島には来ない');
  const edge = IS.shorePoint(isl, area.ang, NF.shore + 0.4), outFace = AM.faceOf(Math.cos(area.ang), Math.sin(area.ang));
  assert.ok(!fits('wolf', edge.x, edge.z, outFace, T.heightAt(edge.x, edge.z)), '頭の先が海に出る向きもだめ');
  if (obstacles.length) { const o = obstacles[0]; assert.ok(!fits('mud', o.x, o.z, 0, T.heightAt(o.x, o.z)), '木・岩の所はだめ'); }
  assert.ok(!fits(f0.kind, f0.x, f0.z, f0.face, f0.h0 + TG.BLOCK), '段の高さがちがう所へは行かない');
  // 行き先はうろつく所の中
  for (let s = 0; s < 50; s++) { const g = FM.foeGoal(area, 'f1', s); assert.ok(Math.hypot(g.x - area.x, g.z - area.z) <= area.r + 1e-9); }
  const src = fs.readFileSync(path.join(ROOT, 'js', 'islandpanel.js'), 'utf8') + fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  assert.ok(/海の向こうの大きな島に魔物/.test(src), 'せつめいの島の決まりに 1 行');
  const art = fs.readFileSync(path.join(ROOT, 'js', 'nightfoes.js'), 'utf8') + Object.values(FM.FOE_JA).join('');
  assert.ok(!/マイクラ|マインクラフト|ゾンビ|スケルトン|クリーパー/.test(art), '新しい 3 種は既存の作品の名前を使わない');
});
t('せつめいに島の決まり（動物は柵で囲ってから・海にはサメ）', () => {
  const src = fs.readFileSync(path.join(ROOT, 'js', 'islandpanel.js'), 'utf8') + fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  assert.ok(/柵で囲ってから/.test(src) && /サメ/.test(src) && /islandrules/.test(src));
  assert.ok(!/マイクラ|マインクラフト/.test(src + fs.readFileSync(path.join(ROOT, 'js', 'animalmove.js'), 'utf8')));
});

// D1 のまね：DM の返事（dm_out・dm_rate・dm_sent・dm_hist）と play（kvOf の dmq:・lid: など）の文だけ
function dmD1() {
  const out = new Map(), rate = new Map(), sent = new Map(), hist = [], play = new Map(), guide = new Map(), who = new Map();
  const ex = (sql, a) => {
    if (/^CREATE TABLE IF NOT EXISTS (dm_\w+|play) /.test(sql)) return { meta: {} };
    if (/^SELECT n FROM dm_rate WHERE h = \?1$/.test(sql)) return rate.has(a[0]) ? { n: rate.get(a[0]) } : null;
    if (/^SELECT SUM\(n\) AS n FROM dm_rate WHERE h > \?1$/.test(sql)) { let n = 0, any = false; for (const [h, v] of rate) if (h > a[0]) { n += v; any = true; } return { n: any ? n : null }; }
    if (/^SELECT at FROM dm_sent WHERE igsid = \?1$/.test(sql)) return sent.has(a[0]) ? { at: sent.get(a[0]) } : null;
    if (/^SELECT k FROM dm_hist WHERE igsid = \?1$/.test(sql)) return { results: hist.filter((x) => x.igsid === a[0]).map((x) => ({ k: x.k })) };
    if (/^SELECT k FROM dm_hist ORDER BY at DESC LIMIT \?1$/.test(sql)) return { results: hist.map((x, i) => ({ ...x, i })).sort((x, y) => y.at - x.at || y.i - x.i).slice(0, a[0]).map((x) => ({ k: x.k })) };
    if (/^SELECT igsid, text, due, exp, at FROM dm_out WHERE due <= \?1 ORDER BY due LIMIT \?2$/.test(sql)) return { results: [...out.entries()].map(([igsid, r]) => ({ igsid, ...r })).filter((r) => r.due <= a[0]).sort((x, y) => x.due - y.due).slice(0, a[1]) };
    if (/^INSERT INTO dm_out .*DO NOTHING$/.test(sql)) { if (out.has(a[0])) return { meta: { changes: 0 } }; out.set(a[0], { text: a[1], due: a[2], exp: a[3], at: a[4] }); return { meta: { changes: 1 } }; }
    if (/^SELECT at FROM dm_guide WHERE igsid = \?1$/.test(sql)) return guide.has(a[0]) ? { at: guide.get(a[0]) } : null;
    if (/^SELECT COUNT\(\*\) AS n, SUM\(CASE WHEN at > \?2 THEN 1 ELSE 0 END\) AS h FROM dm_guide WHERE at > \?1$/.test(sql)) { const v = [...guide.values()].filter((t) => t > a[0]); return { n: v.length, h: v.length ? v.filter((t) => t > a[1]).length : null }; }
    if (/^INSERT INTO dm_who/.test(sql)) { const o = who.get(a[0]); who.set(a[0], { v: a[1], at: Math.max(o ? o.at : 0, a[2]) }); return { meta: { changes: 1 } }; }
    if (/^SELECT igsid, at FROM dm_who WHERE v = \?1/.test(sql)) { const l = [...who.entries()].filter(([, r]) => r.v === a[0]).sort((x, y) => y[1].at - x[1].at); return l.length ? { igsid: l[0][0], at: l[0][1].at } : null; }
    if (/^DELETE FROM dm_out WHERE igsid = \?1$/.test(sql)) { const had = out.delete(a[0]); return { meta: { changes: had ? 1 : 0 } }; }
    if (/^INSERT INTO dm_guide/.test(sql)) { guide.set(a[0], a[1]); return { meta: { changes: 1 } }; }
    if (/^INSERT INTO dm_out/.test(sql)) { const o = out.get(a[0]); out.set(a[0], { text: a[1], due: o ? o.due : a[2], exp: a[3], at: a[4] }); return { meta: { changes: 1 } }; }
    if (/^DELETE FROM dm_out WHERE igsid = \?1 AND at = \?2$/.test(sql)) { const r = out.get(a[0]); if (r && r.at === a[1]) { out.delete(a[0]); return { meta: { changes: 1 } }; } return { meta: { changes: 0 } }; }
    if (/^INSERT INTO dm_rate/.test(sql)) { rate.set(a[0], (rate.get(a[0]) || 0) + 1); return { meta: { changes: 1 } }; }
    if (/^INSERT INTO dm_sent/.test(sql)) { sent.set(a[0], a[1]); return { meta: { changes: 1 } }; }
    if (/^INSERT INTO dm_hist/.test(sql)) { hist.push({ igsid: a[0], k: a[1], at: a[2] }); return { meta: { changes: 1 } }; }
    if (/^DELETE FROM dm_(rate|sent|hist|guide) WHERE/.test(sql)) return { meta: { changes: 0 } };
    if (/^SELECT v, exp FROM play WHERE k = \?1$/.test(sql)) return play.get(a[0]) || null;
    if (/^SELECT k, v, exp FROM play/.test(sql)) return { results: [...play.entries()].filter(([k]) => k >= a[0] && k < a[1]).map(([k, r]) => ({ k, ...r })) };
    if (/^INSERT INTO play/.test(sql)) { play.set(a[0], { v: a[1], exp: a[2] }); return { meta: { changes: 1 } }; }
    return undefined;
  };
  const chk = (sql, x) => { if (x === undefined) throw new Error('知らない文 ' + sql); return x; };
  const db = { prepare: (sql) => { let a = []; const st = { bind: (...x) => { a = x; return st; }, first: async () => chk(sql, ex(sql, a)), all: async () => chk(sql, ex(sql, a)), run: async () => chk(sql, ex(sql, a)) }; return st; } };
  return { db, out, rate, sent, hist, play, guide, who, ex };
}
at('ID の送り直し（POST /dm/resend）：管理者だけ・村人の igId と合う送り先へその場で送る・相手の DM から 24 時間を過ぎたら送らない・10 分あける', async () => {
  const W = await import(require('url').pathToFileURL(path.join(ROOT, 'tools', 'webhook', 'worker.mjs')).href);
  W._resetDmTable(); W._resetPlayTable(); W._resetSiteFiles();
  const X = dmD1(), sends = [], sha = (x) => require('crypto').createHash('sha256').update(x).digest('hex');
  const now = Date.parse('2026-12-11T09:00:00Z');
  // 村人の igId は tools/people.js の igHash（塩入りの HMAC）。塩なしの sha256 では合わない（2026-12-11 に本番で mismatch になった）
  const hm = (id, salt = 's1') => require('crypto').createHmac('sha256', salt).update('ig:' + id).digest('hex').slice(0, 16);
  assert.strictEqual(await W.igHmac('s1', '9800'), hm('9800'), 'people.js の igHash と同じ印');
  assert.notStrictEqual(sha('ig:9800').slice(0, 16), hm('9800'));
  const vs = [{ key: 'mt1', name: 'matutake142', igId: hm('9800') }, { key: 'zz1', name: 'matutake142', igId: hm('1111') }, { key: 'zz2', name: 'someone', igId: hm('2222') }];
  let lastAt = now - 3600e3;
  const realFetch = globalThis.fetch;
  globalThis.fetch = async (url, init = {}) => {
    const u = String(url);
    if (u.endsWith('/data/villagers.json')) return new Response(JSON.stringify(vs), { status: 200 });
    if (/\/conversations\?platform=instagram/.test(u)) return new Response(JSON.stringify({ data: [{ messages: { data: [{ id: 'a', created_time: new Date(lastAt).toISOString(), from: { id: '9800', username: 'matutake142' } }, { id: 'b', created_time: new Date(lastAt - 60e3).toISOString(), from: { id: '17841', username: 'isle' } }] } }] }), { status: 200 });
    if (/\/messages$/.test(u)) { sends.push(JSON.parse(init.body)); return new Response('{}', { status: 200 }); }
    return new Response('{}', { status: 404 });
  };
  const env = { IG_TOKEN: 'IGtest', DM_SEND_ID: '17841', PLAY_DB: X.db, SITE_ORIGIN: 'https://isle.example', _rnd: () => 0.3 };
  try {
    let [o, st] = await W.dmResend(env, 'mt1', now);
    assert.deepStrictEqual([o, st], [{ sent: true }, 200]);
    assert.strictEqual(sends.length, 1); assert.strictEqual(sends[0].recipient.id, '9800');
    assert.ok(W.validLoginId(sends[0].message.text.split('\n').pop()) && X.play.has('lidv:mt1'));
    assert.ok(!/https?:/.test(sends[0].message.text));
    [o, st] = await W.dmResend(env, 'mt1', now + 60e3);
    assert.strictEqual(o.error, 'wait'); assert.strictEqual(sends.length, 1, '10 分の中は送らない');
    [o, st] = await W.dmResend(env, 'mt1', now + 24 * 3600e3);
    assert.strictEqual(o.error, 'expired'); assert.strictEqual(sends.length, 1, '24 時間を過ぎたら送らない');
    // 受け口に TOWN_SALT がある時は igId と HMAC で照らす：合えば送る・合わなければ送らない
    const envS = { ...env, TOWN_SALT: 's1' };
    assert.strictEqual((await W.dmResend(envS, 'zz1', now + 30 * 60e3))[0].error, 'mismatch', '会話の相手の ID が村人と合わない時は送らない');
    assert.deepStrictEqual(await W.dmResend(envS, 'mt1', now + 30 * 60e3), [{ sent: true }, 200]);
    assert.strictEqual(sends.length, 2);
    // TOWN_SALT が無い時：会話の相手の名前が村人の名前と同じでなければ送らない（会話が見つからない人は no igsid）
    assert.strictEqual((await W.dmResend(env, 'zz2', now + 60 * 60e3))[0].error, 'no igsid');
    assert.strictEqual((await W.dmResend(env, 'nobody', now))[1], 404);
    // 管理者でない人の頼みは通さない
    const src = fs.readFileSync(path.join(ROOT, 'tools', 'webhook', 'worker.mjs'), 'utf8');
    assert.ok(/path === '\/dm\/resend'[\s\S]{0,200}staff:' \+ v/.test(src));
    assert.ok(/dmResendButton/.test(fs.readFileSync(path.join(ROOT, 'js', 'villager.js'), 'utf8')));
  } finally { globalThis.fetch = realFetch; W._resetDmTable(); W._resetPlayTable(); W._resetSiteFiles(); }
});
at('DM の入居の案内：「住みたい」以外の DM に「住みたいと送ってね」を返す（順番待ち・1 人 1 回・住んでいる人には送らない・1 時間 5 通まで・入居の返事を上書きしない・文は毎回ちがう・URL なし）', async () => {
  const W = await import(require('url').pathToFileURL(path.join(ROOT, 'tools', 'webhook', 'worker.mjs')).href);
  W._resetDmTable(); W._resetPlayTable(); W._resetDmConfig();
  const X = dmD1(), sends = [], profiles = [], gh = [];
  let cfg = { dm: { enabled: true, words: ['住みたい'] } };
  const realFetch = globalThis.fetch;
  globalThis.fetch = async (url, init = {}) => {
    const u = String(url);
    if (u.endsWith('/data/config.json')) return new Response(JSON.stringify(cfg), { status: 200 });
    if (/fields=username/.test(u)) { profiles.push(u); return new Response(JSON.stringify({ username: 'someone', is_user_follow_business: true }), { status: 200 }); }
    if (/\/messages$/.test(u)) { sends.push(JSON.parse(init.body)); return new Response('{}', { status: 200 }); }
    if (/api\.github\.com/.test(u)) { gh.push(u); return new Response(null, { status: 204 }); }
    return new Response('{}', { status: 404 });
  };
  let rv = 0.1;
  const env = { IG_TOKEN: 'IGtest', PLAY_DB: X.db, STORE_MODE: 'd1', SITE_ORIGIN: 'https://isle.example', _rnd: () => { rv = (rv * 7.3 + 0.17) % 1; return rv; }, _sleep: async () => {} };
  const now = Date.now(), at = (ms = 60e3) => new Date(now - ms).toISOString();
  const dm = (igsid, text, mid = 'm' + igsid + Math.random()) => ({ mid, igsid, text, at: at() });
  try {
    // ふつうの話の DM：積まない（join を動かさない・プロフィールも引かない）が、案内を順番待ちに入れる
    assert.strictEqual(await W.handleDm(env, [dm('8001', 'こんにちは！島かわいいですね')]), 0);
    assert.strictEqual(gh.length, 0); assert.strictEqual(profiles.length, 0);
    const g1 = X.out.get('8001');
    assert.ok(g1 && /「住みたい」/.test(g1.text) && !/https?:|www\./.test(g1.text), '案内の文：' + (g1 && g1.text));
    assert.ok(g1.due >= now + 10 * 60e3 - 1000 && g1.due <= now + 40 * 60e3 + 1000, '10〜40 分あと');
    assert.ok(Math.abs(g1.exp - (now - 60e3 + 24 * 3600e3 - 60e3)) < 2000, '相手の DM から 24 時間の中');
    // 同じ人がまた送っても 2 通目は入れない（1 人 1 回）
    await W.handleDm(env, [dm('8001', 'もしもし')]);
    assert.strictEqual(X.guide.size, 1);
    assert.strictEqual(await W.dmSendDue(env, now + 41 * 60e3), 1);
    assert.strictEqual(sends.length, 1); assert.strictEqual(sends[0].recipient.id, '8001');
    X.sent.clear();
    await W.handleDm(env, [dm('8001', 'ねえねえ')]);
    assert.ok(!X.out.has('8001'), '24 時間たっても、案内はもう送らない（1 人 1 回）');
    // 住んでいる人（入居の返事を送ったことがある）には送らない
    X.hist.push({ igsid: '8002', k: 'welcome:12', at: now - 86400e3 });
    await W.handleDm(env, [dm('8002', 'ありがとう！')]);
    assert.ok(!X.out.has('8002'), '住んでいる人');
    // 「住みたい」の DM は今までどおり積んで join を動かす（案内はしない）・「住みたくない」は案内しない
    assert.strictEqual(await W.handleDm({ ...env, GH_DISPATCH_TOKEN: 'gh' }, [dm('8003', '住みたいです')]), 1);
    assert.ok(!X.out.has('8003') && gh.length === 1);
    await W.handleDm(env, [dm('8004', 'まだ住みたくないかな')]);
    assert.ok(!X.out.has('8004'));
    // プロフィールの書き直し（性別 女の子）は積む（案内しない）
    assert.strictEqual(await W.handleDm(env, [dm('8005', '性別 女の子')]), 1);
    assert.ok(!X.out.has('8005'));
    // 入居の返事がもう順番待ちにある人は上書きしない
    X.out.set('8006', { text: 'ようこそ', due: now + 5 * 60e3, exp: now + 3600e3, at: now - 1000 });
    await W.handleDm(env, [dm('8006', 'わーい')]);
    assert.strictEqual(X.out.get('8006').text, 'ようこそ');
    // 1 時間に 5 通まで（入居の返事の枠を残す）。文は人ごとにちがう
    const many = ['8101', '8102', '8103', '8104', '8105', '8106', '8107'];
    await W.handleDm(env, many.map((s) => dm(s, 'はじめまして')));
    const queuedG = many.filter((s) => X.out.has(s));
    assert.strictEqual(queuedG.length + 1, 5, '8001 とあわせて 1 時間 5 通まで：' + queuedG.length);
    const texts = new Set([g1.text, ...queuedG.map((s) => X.out.get(s).text)]);
    assert.strictEqual(texts.size, queuedG.length + 1, '同じ文をくり返さない');
    assert.ok(W.dmVariants('guide') >= 100, '案内の文は 100 通り以上：' + W.dmVariants('guide'));
    // config の dm.guide を false にすると止まる
    cfg = { dm: { enabled: true, words: ['住みたい'], guide: false } }; W._resetDmConfig();
    X.guide.clear();
    await W.handleDm(env, [dm('8201', 'やっほー')]);
    assert.ok(!X.out.has('8201'));
  } finally { globalThis.fetch = realFetch; W._resetDmConfig(); W._resetPlayTable(); W._resetDmTable(); }
});
at('DM の返事（インスタに機械的と見られないように）：10〜40 分あと・1 人 24 時間に 1 回・1 時間 4 通・1 日 30 通・超えた分は送らない・先に送らない', async () => {
  const W = await import(require('url').pathToFileURL(path.join(ROOT, 'tools', 'webhook', 'worker.mjs')).href);
  W._resetDmTable(); W._resetPlayTable();
  let X = dmD1();
  let rv = 0.5;
  const sleeps = [], sends = [];
  const TOKEN = 'q'.repeat(24);
  const mkEnv = (extra = {}) => ({ IG_TOKEN: 'IGtest', PLAY_DB: X.db, DM_QUEUE_TOKEN: TOKEN, SITE_ORIGIN: 'https://isle.example', _rnd: () => rv, _sleep: async (ms) => { sleeps.push(ms); }, ...extra });
  let env = mkEnv();
  const realFetch = globalThis.fetch;
  globalThis.fetch = async (url, init = {}) => { if (/\/me\/messages$/.test(String(url))) { sends.push(JSON.parse(init.body)); return new Response('{"message_id":"m"}', { status: 200 }); } return new Response('{}', { status: 404 }); };
  const id = (n) => String(n).padStart(32, '0');
  const put = (n, igsid, atMs) => X.play.set('dmq:' + id(n), { v: JSON.stringify({ igsid, text: '住みたい', ...(atMs === undefined ? {} : { at: new Date(atMs).toISOString() }) }), exp: null });
  const done = async (items, t) => (await W.dmDone(new Request('https://w.example/dm/done', { method: 'POST', headers: { Authorization: 'Bearer ' + TOKEN }, body: JSON.stringify({ items }) }), env, t)).json();
  const item = (n, extra = {}) => ({ ids: [id(n)], text: 'はなさん、はじまり島へようこそ！あなたの家はこちら（あなた専用のリンクです。人に教えないでね）→ {me}', kind: 'welcome', name: 'はな', villager: 'k1', ...extra });
  const NOID = { kind: 'notFollowing', villager: undefined, text: 'フォローしてから、もう一度「住みたい」と送ってね。' }; // ID のない返事（順番待ちに入る）
  try {
    // 上限の数（vars で上げ下げできる。上げても 30 通・500 通まで）
    assert.deepStrictEqual(W.DM_LIMITS, { perHour: 25, perDay: 300, hardHour: 30, hardDay: 500, sendMax: 6, waitMax: 40, waitTotal: 240, delayMin: 10, delayMax: 40, staleH: 3, personGapH: 24, recent: 30 });
    assert.deepStrictEqual(W.dmLimits({}), { perHour: 25, perDay: 300 });
    assert.deepStrictEqual(W.dmLimits({ DM_PER_HOUR: '2', DM_PER_DAY: '900' }), { perHour: 2, perDay: 500 });
    assert.deepStrictEqual(W.dmLimits({ DM_PER_HOUR: '0', DM_PER_DAY: 'x' }), { perHour: 0, perDay: 300 });
    assert.ok(W.dmDelayMs(() => 0) === 10 * 60e3 && W.dmDelayMs(() => 0.999999) <= 40 * 60e3 && W.dmDelayMs(() => 0.999999) > 39.9 * 60e3, '10〜40 分');
    // 見回りの間隔：既定 60 分・30 分より短くしない。町のユーザー名は vars で変えられる
    assert.strictEqual(W.pollEveryMin({}), 60); assert.strictEqual(W.pollEveryMin({ POLL_EVERY_MIN: '5' }), 30); assert.strictEqual(W.pollEveryMin({ POLL_EVERY_MIN: '120' }), 120);
    assert.strictEqual(W.ownUsername({}, { account: String(liveCfg().account) }), String(liveCfg().account).replace(/^@/, ''), '受け口の名前は config.json の account と同じ');
    assert.strictEqual(W.ownUsername({ DM_OWN_USERNAME: '@new_isle' }, { account: 'x' }), 'new_isle'); assert.strictEqual(W.ownUsername({}), '');

    // ログイン用の ID が入る返事（welcome）は /dm/done でその場で送る（順番待ちを使わない）。文は受け口が作り直す（URL なし）。最後の行は ID（送る時に作る）
    const now = Date.parse('2026-12-01T03:10:00Z');
    put(1, '7001', now - 60e3);
    let r = await done([item(1)], now);
    assert.deepStrictEqual(r, { sent: 1, removed: 1, queued: 0 });
    assert.strictEqual(sends.length, 1, 'ID 入りはすぐ送る'); assert.ok(!X.out.has('7001'));
    assert.strictEqual(X.hist.length, 1); assert.strictEqual(X.who.get('7001').v, 'k1', '送り直しの送り先を残す');
    const q = { due: now + 1000 };
    assert.strictEqual(await W.dmSendDue(env, q.due + 1000), 0);
    const lines = sends[0].message.text.split('\n');
    assert.strictEqual(lines.length, 3); assert.strictEqual(lines[1], ''); assert.ok(lines[0].includes('はなさん、'));
    const LID = lines[2];
    assert.ok(/^[a-hjkmnp-z2-9]{10}$/.test(LID) && W.validLoginId(LID), 'ID は 0・o・1・l・i を使わない 10 字');
    assert.ok(!/https?:/.test(sends[0].message.text));
    assert.ok(X.sent.has('7001') && X.sent.has('id:7001') && X.play.has('lidv:k1'));
    assert.strictEqual(await W.dmSendDue(env, q.due + 20 * 60e3), 0, '同じ人に 2 回送らない');

    // ID でログイン：合えば専用のリンクと同じ印（me:）を返す。大文字・すき間はゆるす
    const login = (idv, ip = '1.2.3.4', t = q.due + 60e3) => W.loginId(new Request('https://w.example/login/id', { method: 'POST', headers: { 'CF-Connecting-IP': ip, 'Content-Type': 'application/json' }, body: JSON.stringify({ id: idv }) }), env, t);
    let lr = await login(' ' + LID.slice(0, 5).toUpperCase() + ' ' + LID.slice(5) + ' ');
    assert.strictEqual(lr.status, 200);
    const lj = await lr.json();
    assert.ok(/^[A-Za-z0-9]{32}$/.test(lj.token) && lj.villager === 'k1');
    const sha = (s) => require('crypto').createHash('sha256').update(s).digest('hex');
    assert.strictEqual(JSON.parse(X.play.get('me:' + sha(lj.token)).v).v, 'k1', 'サイトの /me と同じ印で通る');
    assert.ok(lr.headers.get('Access-Control-Allow-Origin') === 'https://isle.example');
    assert.ok(![...X.play.keys()].some((k) => k.includes(LID)) && ![...X.play.values()].some((x) => String(x.v).includes(LID)), 'ID そのものは残さない（ハッシュだけ）');
    // まちがいは 15 分で 5 回まで。超えたら合っていても待たせる（ほかの IP は通る）。15 分たてばまた入れられる
    for (let i = 0; i < 5; i++) { lr = await login('abcdefghjk'); assert.strictEqual(lr.status, 401); assert.strictEqual((await lr.json()).left, 4 - i); }
    lr = await login(LID); assert.strictEqual(lr.status, 429); assert.ok((await lr.json()).wait > 0);
    assert.strictEqual((await login(LID, '5.6.7.8')).status, 200);
    assert.strictEqual((await login(LID, '1.2.3.4', q.due + 17 * 60e3)).status, 200);
    assert.strictEqual((await login('short', '1.2.3.4', q.due + 17 * 60e3)).status, 401, '形のちがう ID も 1 回と数える');
    assert.deepStrictEqual(W.LOGIN_LIMITS.tries, 5);
    // ID 入りの返事は 1 人 24 時間の枠で止めない（2 時間後の「住みたい」にも送る）。ただし ID 入りどうしは 10 分あける
    assert.strictEqual(W.DM_ID_GAP_MIN, 10);
    put(2, '7001', q.due + 2 * 3600e3);
    r = await done([item(2)], q.due + 2 * 3600e3 + 60e3);
    assert.deepStrictEqual(r, { sent: 1, removed: 1, queued: 0 });
    put(21, '7001', q.due + 2 * 3600e3 + 3 * 60e3);
    r = await done([item(21)], q.due + 2 * 3600e3 + 4 * 60e3);
    assert.deepStrictEqual(r, { sent: 0, removed: 1, queued: 0 }, '10 分の中の 2 通目は送らない'); assert.ok(!X.out.has('7001'));
    // ID のない返事（フォローしてね）は今までどおり 1 人 24 時間に 1 回
    put(22, '7001', q.due + 3 * 3600e3);
    r = await done([item(22, { kind: 'notFollowing', villager: undefined, text: 'フォローしてから、もう一度「住みたい」と送ってね。' })], q.due + 3 * 3600e3 + 60e3);
    assert.deepStrictEqual(r, { sent: 0, removed: 1, queued: 0 });
    put(3, '7001', q.due + 25 * 3600e3);
    r = await done([item(3)], q.due + 25 * 3600e3 + 60e3);
    assert.strictEqual(r.sent, 1);
    const ks = X.hist.filter((x) => x.igsid === '7001').map((x) => x.k);
    assert.strictEqual(new Set(ks).size, ks.length, '同じ人に同じ文は送らない');
    // 先に送らない：相手の DM の時刻がない物・積んでいない DM には返事しない。送り先はみな DM をくれた人
    put(4, '7100'); r = await done([item(4, { villager: 'k9' })], now);
    assert.deepStrictEqual(r, { sent: 0, removed: 1, queued: 0 });
    r = await done([item(999)], now); assert.deepStrictEqual(r, { sent: 0, removed: 0, queued: 0 });
    // text が null（プロフィールの書き直しなど）は順番待ちにも入れない
    put(5, '7200', now); r = await done([{ ids: [id(5)], text: null }], now);
    assert.deepStrictEqual(r, { sent: 0, removed: 1, queued: 0 });
    // 24 時間を過ぎた DM には返事しない
    put(6, '7300', now - 24.5 * 3600e3); r = await done([item(6)], now);
    assert.strictEqual(r.queued, 0);
    const src = fs.readFileSync(path.join(ROOT, 'tools', 'webhook', 'worker.mjs'), 'utf8').replace(/\/\/.*$/gm, '');
    assert.strictEqual((src.match(/\bsendDm\(/g) || []).length, 3, 'Send API を呼ぶのは cron の dmSendDue と、ID 入りの dmSendIdNow だけ（Webhook からは送らない）');
    assert.ok(/!withId && st\.last && nowMs - st\.last < DM_PERSON_GAP/.test(src), 'ID のない返事は 1 人 24 時間に 1 回');

    // 朝「フォローしてね」（notFollowing）を送った人が、フォローして「住みたい」を送った時：ID 入りの歓迎は止めずにすぐ送る（2026-12-11 の matutake142 の件）
    X = dmD1(); W._resetDmTable(); W._resetPlayTable(); env = mkEnv(); sends.length = 0;
    const tm = Date.parse('2026-12-11T00:00:00Z');
    put(600, '9800', tm); r = await done([item(600, NOID)], tm);
    assert.deepStrictEqual(r, { sent: 0, removed: 1, queued: 1 }, 'フォローしてね は順番待ち');
    assert.strictEqual(await W.dmSendDue(env, tm + 41 * 60e3), 1); assert.ok(/フォロー/.test(sends[0].message.text));
    put(601, '9800', tm + 8 * 3600e3); r = await done([item(601, { villager: 'mt1' })], tm + 8 * 3600e3 + 60e3);
    assert.deepStrictEqual(r, { sent: 1, removed: 1, queued: 0 }, '24 時間の中でも ID 入りの歓迎は送る');
    assert.strictEqual(sends.length, 2); assert.strictEqual(sends[1].recipient.id, '9800');
    assert.ok(W.validLoginId(sends[1].message.text.split('\n').pop()), '最後の行がログイン用の ID');
    // 順番待ちに残っていた「フォローしてね」は歓迎のあとに送らない
    put(602, '9801', tm); await done([item(602, NOID)], tm);
    put(603, '9801', tm + 60e3); r = await done([item(603, { villager: 'mt2' })], tm + 2 * 60e3);
    assert.strictEqual(r.sent, 1); assert.ok(!X.out.has('9801'));
    // 1 時間 4 通（vars で 4 通・30 通にした時）・時刻から 3 時間たったら送らずに消す
    X = dmD1(); W._resetDmTable(); W._resetPlayTable(); env = mkEnv({ DM_PER_HOUR: '4', DM_PER_DAY: '30' }); sends.length = 0;
    const t0 = Date.parse('2026-12-02T00:00:00Z');
    for (let i = 0; i < 40; i++) { put(100 + i, String(8000 + i), t0); rv = i / 40; await done([item(100 + i, NOID)], t0); }
    assert.strictEqual(X.out.size, 40);
    rv = 0;
    const perHour = new Map();
    for (let m = 15; m <= 24 * 60; m += 15) { const n = await W.dmSendDue(env, t0 + m * 60e3); perHour.set(Math.floor((t0 + m * 60e3) / 3600e3), (perHour.get(Math.floor((t0 + m * 60e3) / 3600e3)) || 0) + n); }
    assert.ok([...perHour.values()].every((n) => n <= 4), '1 時間に 4 通まで');
    assert.ok(sends.length <= 30 && sends.length >= 12, '送った数 ' + sends.length);
    assert.strictEqual(X.out.size, 0, '送れなかった分は送らずに消す（あとからまとめて送らない）');
    assert.strictEqual(new Set(sends.map((s) => s.recipient.id)).size, sends.length, 'だれにも 2 回送らない');
    // 24 時間に DM_PER_DAY 通まで（ここでは 12 通。1 時間の上限は 10 通、1 回の cron は 6 通まで）
    X = dmD1(); W._resetDmTable(); W._resetPlayTable(); env = mkEnv({ DM_PER_HOUR: '10', DM_PER_DAY: '12' }); sends.length = 0;
    for (let i = 0; i < 40; i++) { put(200 + i, String(9000 + i), t0); rv = i / 40; await done([item(200 + i, NOID)], t0); }
    rv = 0;
    for (let m = 15; m <= 6 * 60; m += 15) await W.dmSendDue(env, t0 + m * 60e3);
    assert.strictEqual(sends.length, 12, '1 日の上限で止まる'); assert.strictEqual(X.out.size, 0);
    // 1 日の上限に届いたら /dm/done も順番待ちに入れない
    put(300, '9900', t0 + 6 * 3600e3); r = await done([item(300, { villager: 'z1' })], t0 + 6 * 3600e3);
    assert.strictEqual(r.queued, 0);
    // ID 入りのその場の送りも 1 時間の上限を守る（超えた分は順番待ちへ。cron は ID 入りを 24 時間の枠で止めない）
    X = dmD1(); W._resetDmTable(); W._resetPlayTable(); env = mkEnv({ DM_PER_HOUR: '4', DM_PER_DAY: '30' }); sends.length = 0;
    for (let i = 0; i < 6; i++) { put(500 + i, String(9700 + i), t0); await done([item(500 + i, { villager: 'u' + i })], t0); }
    assert.strictEqual(sends.length, 4, '1 時間 4 通まで'); assert.strictEqual(X.out.size, 2);
    X.sent.set('9704', t0 - 3600e3); // 前に「フォローしてね」を送った人
    for (let m = 60; m <= 120; m += 15) await W.dmSendDue(env, t0 + m * 60e3);
    assert.strictEqual(sends.length, 6, '次の時間に送る（24 時間の枠で捨てない）'); assert.strictEqual(X.out.size, 0);
    // 次の cron と重なっても二重に送らない（行を消せた方だけ送る）
    X = dmD1(); W._resetDmTable(); W._resetPlayTable(); sends.length = 0;
    env = mkEnv({ _sleep: (ms) => new Promise((ok) => setTimeout(ok, ms / 1000)) });
    for (let i = 0; i < 2; i++) { put(400 + i, String(9500 + i), t0); rv = 0; await done([item(400 + i, NOID)], t0); }
    rv = 0.3;
    const [a1, a2] = await Promise.all([W.dmSendDue(env, t0 + 15 * 60e3), W.dmSendDue(env, t0 + 15 * 60e3)]);
    assert.strictEqual(a1 + a2, 2); assert.strictEqual(new Set(sends.map((s) => s.recipient.id)).size, 2);
    // PLAY_DB が無い時は返事しない（上限を数えられないので）
  } finally { globalThis.fetch = realFetch; W._resetDmTable(); W._resetPlayTable(); }
});
at('DM の返事の文：どの種類も 100 通り以上・同じ人と直近の文を避ける・URL を入れない・ID は最後の行だけ', async () => {
  const W = await import(require('url').pathToFileURL(path.join(ROOT, 'tools', 'webhook', 'worker.mjs')).href);
  for (const kind of ['welcome', 'already', 'notFollowing', 'retry']) {
    const total = W.dmVariants(kind);
    assert.ok(total >= 100, kind + ' ' + total);
    const avoid = new Set(), texts = new Set();
    for (let i = 0; i < total; i++) {
      const c = W.dmCompose({ kind, name: 'はな', text: 'フォローしてから「住みたい」と送ってね', villager: 'k1' }, { id: false, avoid, rnd: () => 0.37 });
      assert.ok(!avoid.has(c.key), '使った組み合わせは使わない'); avoid.add(c.key); texts.add(c.text);
      assert.ok(!/https?:|www\.|\{|\}|undefined|null/.test(c.text), c.text);
      assert.ok(!c.text.includes('\n'), '1 通は 1 段落');
      assert.ok(!/！！|。。|、、|！。|。！/.test(c.text), '句読点が重ならない ' + c.text);
      if (kind === 'welcome' || kind === 'already') assert.ok(c.text.includes('はなさん、') && c.text.includes('プロフィールのリンク'), c.text);
      else assert.ok(c.text.includes('「住みたい」'), c.text);
    }
    assert.strictEqual(texts.size, total, kind + '：言い回しがみなちがう');
  }
  // ID 付き：文、空行、ID の 3 行。ID の案内が入る
  const c = W.dmCompose({ kind: 'already', name: 'たろう', villager: 'k2' }, { id: true, rnd: () => 0.5 });
  const [l1, l2, l3] = c.text.split('\n');
  assert.ok(/ID/.test(l1) && l2 === '' && l3 === '{id:k2}');
  assert.ok(W.dmVariants('welcome', true) >= 300);
  // 直近と同じ組み合わせは避ける
  const a = W.dmCompose({ kind: 'welcome', villager: 'k3' }, { rnd: () => 0.2 }), b = W.dmCompose({ kind: 'welcome', villager: 'k3' }, { rnd: () => 0.2, avoid: new Set([a.key]) });
  assert.notStrictEqual(a.key, b.key);
  // 古い tools/dm.js（kind・name を送らない）でも、文から種類と名前を読み、URL は消す
  const old = W.dmCompose({ text: 'じろうさんは、もうはじまり島に住んでいます！あなたの家はこちら（あなた専用のリンクです。人に教えないでね）→ {me}', villager: 'k4' }, { rnd: () => 0.1 });
  assert.ok(old.key.startsWith('already:') && old.text.includes('じろうさん、') && !/\{|http/.test(old.text));
  const odd = W.dmCompose({ text: 'ようこそ → https://isle.example/?v=k1' }, { rnd: () => 0.1 });
  assert.ok(!/http/.test(odd.text) && odd.text.includes('ようこそ'));
  // サイト（js/mine.js）と受け口で ID の決まりが同じ
  const ms = fs.readFileSync(path.join(ROOT, 'js', 'mine.js'), 'utf8'), ws = fs.readFileSync(path.join(ROOT, 'tools', 'webhook', 'worker.mjs'), 'utf8');
  assert.strictEqual(/LOGIN_ID_CHARS = '([^']+)'/.exec(ms)[1], W.LOGIN_LIMITS.chars);
  assert.strictEqual(/const normLoginId = (.+);/.exec(ms)[1], /const normLoginId = (.+);/.exec(ws)[1]);
  assert.ok(!/[01ilo]/.test(W.LOGIN_LIMITS.chars) && W.LOGIN_LIMITS.chars.length === 31 && W.LOGIN_LIMITS.len === 10);
  const ids = new Set(); for (let i = 0; i < 300; i++) { const x = W.newLoginId(); assert.ok(W.validLoginId(x)); ids.add(x); }
  assert.strictEqual(ids.size, 300);
  assert.strictEqual(W.normLoginId(' ABCD-2345 ef '), 'abcd2345ef');
  // サイト：ID でログインの欄（login.html）。メニューの「自分の村人」・遊ぶ・村人のページから行ける。前の専用のリンク（?me=）も残す
  const lh = fs.readFileSync(path.join(ROOT, 'login.html'), 'utf8'), lj = fs.readFileSync(path.join(ROOT, 'js', 'login.js'), 'utf8');
  assert.ok(/js\/login\.js/.test(lh) && /loginFormHtml\(\)/.test(lj) && /bindLoginForm\(/.test(lj));
  assert.ok(/a\.setAttribute\('href', 'login'\)/.test(ms), 'つながっていない時の「自分の村人」は login.html へ');
  assert.ok(/q\.get\('me'\)/.test(ms) && !/saveOldToken\(tok\)/.test(ms) && /ID でログインしてね/.test(ms), '?me= のリンクではログインせず、ID でログインする案内を出す');
  assert.ok(/href="login"/.test(fs.readFileSync(path.join(ROOT, 'js', 'play', 'main.js'), 'utf8')) && /href="login"/.test(fs.readFileSync(path.join(ROOT, 'js', 'villager.js'), 'utf8')) && /loginFormHtml\(\)/.test(fs.readFileSync(path.join(ROOT, 'js', 'me.js'), 'utf8')));
  assert.ok(/'\/login\/id'/.test(ws));
  // サイトの loginWithId：形がちがうと送らない・429 は待ってね・合えば印を返す（ここでは送るところだけ見る）
  const css = fs.readFileSync(path.join(ROOT, 'css', 'style.css'), 'utf8');
  assert.ok(/\.loginform \.lf-go \{[^}]*white-space: nowrap/.test(css) && /\.loginform \.lf-in \{[^}]*min-width: 0/.test(css), '入力欄とボタンは 1 行で重ならない');
});
at('cron：フォロワー数・コメント数の見回りは 1 時間に 1 回・取りこぼし拾いは DM_SWEEP が on の時だけ', async () => {
  const W = await import(require('url').pathToFileURL(path.join(ROOT, 'tools', 'webhook', 'worker.mjs')).href);
  W._resetDmTable(); W._resetPlayTable(); W._resetDmConfig();
  const X = dmD1(), urls = [], realFetch = globalThis.fetch;
  globalThis.fetch = async (url) => { const u = String(url); urls.push(u); if (/fields=followers_count/.test(u)) return new Response(JSON.stringify({ followers_count: 5, media: { data: [] } }), { status: 200 }); if (u.endsWith('/data/config.json')) return new Response(JSON.stringify({ dm: { enabled: true } }), { status: 200 }); if (/conversations/.test(u)) return new Response('{"data":[]}', { status: 200 }); return new Response('{}', { status: 404 }); };
  const env = { IG_TOKEN: 'IGtest', IG_USER_ID: '17841', PLAY_DB: X.db, GH_DISPATCH_TOKEN: 'gh' };
  const run = async (iso, e = env) => { urls.length = 0; const w = []; await W.default.scheduled({ scheduledTime: Date.parse(iso) }, e, { waitUntil: (p) => w.push(p) }); await Promise.all(w); return urls.slice(); };
  try {
    let u = await run('2026-12-01T00:30:00Z');
    assert.ok(!u.some((x) => /graph\./.test(x)), '30 分の時はインスタを読まない');
    u = await run('2026-12-01T01:00:00Z');
    assert.strictEqual(u.filter((x) => /followers_count/.test(x)).length, 1, '毎時 0 分に 1 回');
    assert.ok(!u.some((x) => /conversations/.test(x)), '既定では取りこぼしを拾わない');
    u = await run('2026-12-01T06:00:00Z', { ...env, DM_SWEEP: 'on' });
    assert.ok(u.some((x) => /conversations/.test(x)), 'DM_SWEEP が on なら 6 時間に 1 回');
    u = await run('2026-12-01T07:00:00Z', { ...env, DM_SWEEP: 'on' });
    assert.ok(!u.some((x) => /conversations/.test(x)));
  } finally { globalThis.fetch = realFetch; W._resetDmConfig(); W._resetDmTable(); W._resetPlayTable(); }
});
// ---------- 遊ぶ・自分の村人（play.html・me.html・js/play/・js/mine.js・worker.mjs の 5)・tools/play.js。docs/遊びとログインの手順.md） ----------
at('遊ぶ：釣りの決まりが sim と同じ（大きさ・釣れる物の範囲）・合わせの判定・宝箱とおてつだいの見本', async () => {
  const R = await import(require('url').pathToFileURL(path.join(ROOT, 'js', 'play', 'rules.js')).href);
  const FS = require(path.join(ROOT, 'tools', 'fishsize.js'));
  const cfg = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'config.json'), 'utf8'));
  const FC = cfg.fishing;
  for (const [k, sz] of Object.entries(FC.sizes)) for (let s = 1; s < 40; s++) assert.strictEqual(R.rollSize(sz, R.makeRng(s * 7 + k.length)), FS.rollSize(sz, R.makeRng(s * 7 + k.length)), '大きさは sim と同じ：' + k);
  const all = [FC.seaFish, FC.seaNightFish, cfg.hours && cfg.hours.nightFish, FC.fish, FC.treasure && FC.treasure.items, FC.junk && FC.junk.items].filter(Array.isArray).flat().map(([k]) => k);
  const W = await import(require('url').pathToFileURL(path.join(ROOT, 'tools', 'webhook', 'worker.mjs')).href);
  const rng = R.makeRng(42);
  for (let i = 0; i < 400; i++) {
    const c = R.pickCatch(cfg, rng, { night: i % 2 === 0 });
    assert.ok(all.includes(c.item), '決まりの中の物：' + c.item);
    if (c.item.startsWith('fish_')) { const sz = FC.sizes[c.item]; assert.ok(c.cm >= sz.min && c.cm <= Math.max(sz.max, sz.bigMax || 0), '大きさの範囲'); }
    assert.ok(W.fishOk(cfg, c.item, c.item.startsWith('fish_') ? c.cm : null), '受け口も通す：' + c.item);
  }
  assert.ok(!W.fishOk(cfg, 'fish_nope', 10) && !W.fishOk(cfg, FC.seaFish[0][0], 99999) && !W.fishOk(cfg, FC.seaFish[0][0], 'big'), '変な魚・大きすぎは通さない');
  assert.strictEqual(R.judgeHook(1.0, 1.5), 'early');
  assert.strictEqual(R.judgeHook(1.8, 1.5), 'hit');
  assert.strictEqual(R.judgeHook(3.0, 1.5), 'late');
  for (let d = 1; d <= 28; d++) {
    const date = `2026-02-${String(d).padStart(2, '0')}`;
    const ix = R.treasureIndex(date, 6); assert.ok(ix >= 0 && ix < 6 && Number.isInteger(ix));
    const tot = R.demoChoreTotal(date, 300); assert.ok(tot >= 105 && tot <= 195);
  }
  assert.strictEqual(R.jstDate(Date.UTC(2026, 0, 1, 15, 0)), '2026-01-02', '日の変わり目は日本時間');
  assert.strictEqual(R.leftOf({ fish: 2 }, R.PLAY_DEFAULTS, 'fish'), 3);
});
at('自分の村人：DM のリンク（印）・/me・遊びの回数・宝箱のいちばん乗り・pull', async () => {
  const W = await import(require('url').pathToFileURL(path.join(ROOT, 'tools', 'webhook', 'worker.mjs')).href);
  W._resetSiteConfig(); W._resetDmConfig();
  const store = new Map();
  const kv = {
    get: async (k) => (store.has(k) ? store.get(k) : null), put: async (k, v) => { store.set(k, v); },
    delete: async (k) => { store.delete(k); }, list: async ({ prefix }) => ({ keys: [...store.keys()].filter((k) => k.startsWith(prefix)).map((name) => ({ name })), list_complete: true }),
  };
  const QT = 'z'.repeat(24);
  const env = { TOWN_KV: kv, DM_QUEUE_TOKEN: QT, SITE_ORIGIN: 'https://isle.example', IG_TOKEN: 'IGtest' };
  const sent = [];
  const realFetch = globalThis.fetch;
  globalThis.fetch = async (url, init = {}) => {
    const u = String(url);
    if (u.endsWith('/data/config.json')) return new Response(fs.readFileSync(path.join(ROOT, 'data', 'config.json'), 'utf8').replace('"fishPerDay": 5', '"fishPerDay": 2'), { status: 200 });
    if (/\/me\/messages$/.test(u)) { sent.push(JSON.parse(init.body)); return new Response('{"message_id":"m"}', { status: 200 }); }
    return new Response('{}', { status: 404 });
  };
  const call = async (p, tok, body, method) => {
    const res = await W.default.fetch(new Request('https://w.example' + p, { method: method || (body === undefined ? 'GET' : 'POST'), headers: tok ? { Authorization: 'Bearer ' + tok } : {}, body: body === undefined ? undefined : JSON.stringify(body) }), env, { waitUntil: () => {} });
    return { status: res.status, j: await res.json().catch(() => null), h: res.headers };
  };
  try {
    // 印：32 字・KV にはハッシュだけ。もう一度作ると前の印は使えない
    const t1 = await W.issueMe(env, 'alice');
    assert.ok(/^[A-Za-z0-9]{32}$/.test(t1));
    assert.ok(![...store.keys(), ...store.values()].some((s) => s.includes(t1)), 'KV に印そのものは置かない');
    let r = await call('/me', t1); assert.strictEqual(r.status, 200); assert.strictEqual(r.j.villager, 'alice');
    assert.strictEqual(r.h.get('Access-Control-Allow-Origin'), 'https://isle.example');
    const t2 = await W.issueMe(env, 'alice');
    assert.strictEqual((await call('/me', t1)).status, 401, '前の印は使えない');
    assert.strictEqual((await call('/me', t2)).j.villager, 'alice');
    assert.strictEqual((await call('/me')).status, 401, '印なしは 401');
    assert.strictEqual((await call('/me', 'x'.repeat(32))).status, 401, '知らない印は 401');
    const op = await W.default.fetch(new Request('https://w.example/play/fish', { method: 'OPTIONS' }), env, {});
    assert.strictEqual(op.status, 204); assert.ok(/Authorization/.test(op.headers.get('Access-Control-Allow-Headers')));
    // 設定
    assert.strictEqual((await call('/me/settings', t2, { oreMode: 'bad' })).status, 400);
    assert.strictEqual((await call('/me/settings', t2, { oreMode: 'storage' })).j.settings.oreMode, 'storage');
    // 誕生日（MM-DD）：片方だけでも保存できる。ありえない日は 400。鉱石の設定は消えない
    assert.strictEqual((await call('/me/settings', t2, { birthday: '02-30' })).status, 400);
    assert.strictEqual((await call('/me/settings', t2, {})).status, 400);
    { const s = (await call('/me/settings', t2, { birthday: '03-14' })).j.settings; assert.deepStrictEqual([s.birthday, s.oreMode, !!s.birthdayAt, !!s.oreAt], ['03-14', 'storage', true, true]); }
    // 性別（m・f・s）：遊ぶの画面から。変な値は 400。ほかの設定は消えない
    assert.strictEqual((await call('/me/settings', t2, { gender: 'x' })).status, 400);
    { const s = (await call('/me/settings', t2, { gender: 'f' })).j.settings; assert.deepStrictEqual([s.gender, !!s.genderAt, s.birthday], ['f', true, '03-14']); }
    // 釣り：変な魚は 400・回数は Worker が数える（config の fishPerDay=2）
    const cfg = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'config.json'), 'utf8'));
    const [fk] = cfg.fishing.seaFish[0], sz = cfg.fishing.sizes[fk];
    assert.strictEqual((await call('/play/fish', t2, { item: 'fish_nope', cm: 3 })).status, 400);
    assert.strictEqual((await call('/play/fish', t2, { item: fk, cm: sz.min })).j.day.fish, 1);
    assert.strictEqual((await call('/play/fish', t2, { miss: true })).j.day.fish, 2);
    r = await call('/play/fish', t2, { item: fk, cm: sz.min }); assert.strictEqual(r.status, 429); assert.strictEqual(r.j.error, 'limit');
    // おてつだい：みんなの合計
    assert.strictEqual((await call('/play/chore', t2, { kind: 'lava' })).status, 400);
    assert.strictEqual((await call('/play/chore', t2, { kind: 'tree' })).j.choreTotal, 1);
    const tb = await W.issueMe(env, 'bob');
    assert.strictEqual((await call('/play/chore', tb, { kind: 'rock' })).j.choreTotal, 2);
    assert.strictEqual((await call('/play/chore', tb, { kind: 'field' })).j.choreTotal, 3, '畑に水やりもおてつだいに入る');
    // プレイ時間：前の ping からの時間より多くは数えない（1 回 5 分まで）。みんなの分は管理者（staff）だけが読める
    r = await call('/play/ping', tb, { min: 99 }); assert.strictEqual(r.j.add, 30, '最初は 30 分まで');
    r = await call('/play/ping', tb, { min: 5 }); assert.strictEqual(r.j.add, 0, 'すぐ次の ping は数えない');
    assert.strictEqual((await call('/play/time', tb)).status, 403, 'ふつうの村人はみんなの時間を読めない');
    store.set('staff:alice', JSON.stringify({ villager: { key: 'alice' } }));
    r = await call('/play/time', t2); assert.strictEqual(r.status, 200); assert.deepStrictEqual(r.j.rows.map((x) => [x.v, x.total]), [['bob', 30]]);
    store.delete('staff:alice');
    // 宝箱：最初の人だけいちばん乗り
    r = await call('/play/treasure', tb, {}); assert.ok(r.j.first); assert.strictEqual(r.j.treasure.villager, 'bob');
    r = await call('/play/treasure', t2, {}); assert.ok(!r.j.first); assert.strictEqual(r.j.treasure.villager, 'bob');
    r = await call('/me', t2); assert.deepStrictEqual({ ...r.j.day, legend: [] }, { fish: 2, chores: 1, treasure: true, box: 0, legend: [] }, '掘った人はその場で宝箱を開ける（宝箱の数には入れない）'); assert.strictEqual(r.j.choreTotal, 3); assert.strictEqual(r.j.settings.oreMode, 'storage');
    // pull：合言葉が要る。印では読めない
    assert.strictEqual((await call('/play/pull', t2)).status, 403);
    r = await call('/play/pull?days=2', QT);
    assert.strictEqual(r.status, 200);
    const today = W.jstDate();
    assert.strictEqual(r.j.settings.alice.oreMode, 'storage');
    assert.strictEqual(r.j.days[today].alice.fish, 2); assert.strictEqual(r.j.days[today].bob.chores, 2);
    assert.strictEqual(r.j.chores[today].total, 3); assert.strictEqual(r.j.chores[today].water, 1, '水やりは water に数える'); assert.strictEqual(r.j.treasure[today].villager, 'bob');
    assert.strictEqual(Object.keys(r.j.days).length, 2);
    // tools/play.js：形をととのえて受け取る
    const PL = require(path.join(ROOT, 'tools', 'play.js'));
    let asked = null;
    const pj = await PL.pull({ env: { DM_QUEUE_URL: 'https://w.example/', DM_QUEUE_TOKEN: QT }, days: 2, fetchFn: async (u, init) => { asked = { u, init }; return new Response(JSON.stringify({ ...r.j, settings: { ...r.j.settings, 'bad key!': { oreMode: 'self' }, carol: { oreMode: 'lava' } } }), { status: 200 }); } });
    assert.strictEqual(asked.u, 'https://w.example/play/pull?days=2'); assert.strictEqual(asked.init.headers.Authorization, 'Bearer ' + QT);
    assert.deepStrictEqual(Object.keys(pj.settings), ['alice'], '変な名前・変な設定は捨てる');
    assert.deepStrictEqual(pj.days[today].alice.catches, [[fk, sz.min]]);
    assert.strictEqual(await PL.pull({ env: {} }), null, '受け口がなければ読まない');
    assert.deepStrictEqual(PL.clean({ days: { 'x': {} }, treasure: { '2026-01-01': { villager: '../x' } } }), { settings: {}, days: {}, chores: {}, treasure: {} });
    // DM の返事：PLAY_DB が無い時は返事しない（1 人 24 時間・1 日の上限を数えられないため）。URL は入れず、ID は送る時に作る（返事の順番待ちのテスト）
    store.set('dmq:' + 'a'.repeat(32), JSON.stringify({ igsid: '5001', at: new Date().toISOString() }));
    const done = await W.default.fetch(new Request('https://w.example/dm/done', { method: 'POST', headers: { Authorization: 'Bearer ' + QT }, body: JSON.stringify({ items: [{ ids: ['a'.repeat(32)], text: 'ようこそ', villager: 'alice' }] }) }), env, {});
    assert.deepStrictEqual(await done.json(), { sent: 0, removed: 1 });
    assert.strictEqual(sent.length, 0, 'すぐには送らない');
    assert.strictEqual((await call('/me', t2)).status, 200, '返事しない時は前の印もそのまま');
    // 前からの専用のリンクの決まり（?me= のログインは残す）
    assert.strictEqual(W.meText('a {me} b', 'U'), 'a U b');
    const H = 'https://hajimarijima.github.io/?v=carol';
    const n = (s, sub) => s.split(sub).length - 1;
    assert.strictEqual(W.houseLink(env, { villager: 'carol', house: 'javascript:alert(1)' }), 'https://isle.example/?v=carol', '変な house は使わない');
    delete env.ME_LINKS;
    // 専用のリンクが作れた時：リンクは 1 つ（専用のリンクだけ）
    const t3 = await W.replyText(env, { text: 'ようこそ → {me} {me}', villager: 'carol', house: H }, Date.now());
    // OG_PAGES：入口をランダムに（i/0〜9.html）。ない時は今までどおり /?
    assert.strictEqual(W.meUrl({ ...env, OG_PAGES: '10' }, 'T'.repeat(32), 'carol', () => 0.999), 'https://isle.example/i/9?v=carol&me=' + 'T'.repeat(32));
    assert.strictEqual(W.meUrl({ ...env, OG_PAGES: '10' }, 'T'.repeat(32), 'carol', () => 0), 'https://isle.example/i/0?v=carol&me=' + 'T'.repeat(32));
    assert.strictEqual(W.meUrl(env, 'T'.repeat(32), 'carol'), 'https://isle.example/?v=carol&me=' + 'T'.repeat(32));
    assert.strictEqual(n(t3, 'https://'), 1); assert.ok(/→ https:\/\/isle\.example\/\?v=carol&me=[A-Za-z0-9]{32} $/.test(t3)); assert.ok(!t3.includes('{me}'));
    // KV が失敗した時：家のリンク 1 つにして送る
    const badEnv = { ...env, TOWN_KV: { ...env.TOWN_KV, get: async () => null, put: async () => { throw new Error('kv down'); }, delete: async () => {} } };
    const t4 = await W.replyText(badEnv, { text: 'ようこそ → {me}', villager: 'carol', house: H });
    assert.strictEqual(t4, 'ようこそ → ' + H, 'KV の失敗でも家のリンク');
    assert.strictEqual(await W.replyText(env, { text: 'ようこそ → {me}', villager: 'bad key!' }), 'ようこそ → ', '村人の key がなければ {me} を消す');
  } finally { globalThis.fetch = realFetch; W._resetSiteConfig(); W._resetDmConfig(); }
});
t('自分の村人：DM の返事に村人の key を渡す（印は GitHub 側に作らない）', () => {
  const DM = require(path.join(ROOT, 'tools', 'dm.js'));
  const cfg = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'config.json'), 'utf8'));
  const rep = DM.replyTexts({ replies: [{ ids: ['a'.repeat(32)], kind: 'welcome', v: { key: 'alice', display: 'alice' } }] }, cfg);
  assert.strictEqual(rep[0].villager, 'alice');
  const src = ['tools/dm.js', 'tools/play.js', 'js/mine.js', 'js/me.js'].map((f) => fs.readFileSync(path.join(ROOT, f), 'utf8')).join('');
  assert.ok(!/newMeToken|getRandomValues/.test(fs.readFileSync(path.join(ROOT, 'tools', 'dm.js'), 'utf8')), '印は受け口だけが作る');
  assert.ok(/replaceState/.test(src), 'リンクを開いたら URL から印を消す');
});
t('DM の返事：リンクは 1 つ・置きかえ前の文字を残さない', () => {
  const DM = require(path.join(ROOT, 'tools', 'dm.js'));
  const base = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'config.json'), 'utf8'));
  const n = (s, sub) => s.split(sub).length - 1;
  const v = { key: 'alice', display: 'あり' };
  const run = (messages, vv = v, kind = 'welcome') => DM.replyTexts({ replies: [{ ids: ['a'.repeat(32)], kind, v: vv }] }, { ...base, dm: { ...base.dm, messages: { ...base.dm.messages, ...messages } } })[0];
  // 今の config の文
  const w = run({});
  assert.strictEqual(w.text, 'ありさん、はじまり島へようこそ！あなたの家はこちら（あなた専用のリンクです。人に教えないでね）→ {me}');
  assert.strictEqual(w.house, 'https://hajimarijima.github.io/?v=alice');
  assert.strictEqual(run({}, v, 'already').text, 'ありさんは、もうはじまり島に住んでいます！あなたの家はこちら（あなた専用のリンクです。人に教えないでね）→ {me}');
  // {url} が 2 つ・{me} と {url}・リンクの場所なし・知らない {foo}：どれも {me} がちょうど 1 つで、ほかの {…} は残らない
  for (const tpl of ['{name} {url} {url}', '{name} {me} → {url}', '{name}さん、ようこそ', '{name} {foo} {url} {word}']) {
    const r = run({ welcome: tpl });
    assert.strictEqual(n(r.text, '{me}'), 1, tpl); assert.ok(!/\{(?!me\})\w+\}/.test(r.text), tpl);
    assert.ok(!r.text.includes('https://'), 'リンクを入れるのは受け口（二重にしない）');
  }
  // 村人の key がない・変な時：家（サイト）のリンクを 1 つだけ入れ、{me} も villager も渡さない
  for (const vv of [{ display: 'なし' }, { key: '../x', display: 'へん' }]) {
    const r = run({}, vv);
    assert.strictEqual(n(r.text, 'https://'), 1); assert.ok(!/\{\w+\}/.test(r.text)); assert.ok(!('villager' in r));
  }
  // 村人のない返事（フォローしてね）にも {…} を残さない
  const nf = DM.replyTexts({ replies: [{ ids: ['b'.repeat(32)], kind: 'notFollowing', text: 'フォローして {foo}' }] }, base)[0];
  assert.strictEqual(nf.text, 'フォローして ');
});
at('DM の返事：島（GitHub Pages）に出てから送る', async () => {
  const DM = require(path.join(ROOT, 'tools', 'dm.js'));
  let clock = 0; const asked = [];
  const opts = (seq) => ({ site: 'https://isle.example/', now: () => clock, sleep: async (ms) => { clock += ms; }, everyMs: 12e3, maxMs: 5 * 60e3,
    fetchFn: async (u) => { asked.push(u); const x = seq.length > 1 ? seq.shift() : seq[0]; if (x instanceof Error) throw x; return new Response(JSON.stringify(x), { status: 200 }); } });
  const welcome = { ids: ['a'.repeat(32)], text: 'よ → {me}', kind: 'welcome', villager: 'alice' };
  // 新しい村人がいない（もう住んでいる・フォローしてね）：待たない・読みにも行かない
  let r = await DM.waitForSite([{ ...welcome, kind: 'already' }, { ids: ['b'.repeat(32)], text: 'フォローしてね', kind: 'notFollowing' }], opts([[]]));
  assert.deepStrictEqual(r, { waited: false }); assert.strictEqual(asked.length, 0);
  // 3 回目で出た（1 回目は読めない）：出たらすぐ送る。キャッシュよけの ?t=
  clock = 0;
  r = await DM.waitForSite([welcome], opts([new Error('net'), [{ key: 'bob' }], [{ key: 'bob' }, { key: 'alice' }]]));
  assert.deepStrictEqual([r.waited, r.ok, r.tries, r.ms], [true, true, 3, 24e3]);
  assert.ok(/^https:\/\/isle\.example\/data\/villagers\.json\?t=\d+$/.test(asked[0]));
  // 出ないまま：5 分で切り上げる（送るのは呼んだ側）
  clock = 0;
  r = await DM.waitForSite([welcome, { ...welcome, ids: ['c'.repeat(32)], villager: 'carol' }], opts([[{ key: 'alice' }]]));
  assert.strictEqual(r.ok, false); assert.deepStrictEqual(r.missing, ['carol']); assert.ok(r.ms <= 5 * 60e3 && r.ms >= 4 * 60e3, String(r.ms));
  // join.yml：done が push のあと・待つ時間の上限
  const wf = fs.readFileSync(path.join(ROOT, '.github', 'workflows', 'join.yml'), 'utf8');
  assert.ok(/node tools\/dm\.js done/.test(wf) && /timeout-minutes: 8/.test(wf));
  assert.ok(/waitForSite\(items/.test(fs.readFileSync(path.join(ROOT, 'tools', 'dm.js'), 'utf8')), 'done の前に待つ');
});
at('自分の村人：DM の done が villager を送る（text がある時だけ）', async () => {
  const DM = require(path.join(ROOT, 'tools', 'dm.js'));
  let body = null;
  await DM.done([{ ids: ['a'.repeat(32)], text: 'hi', villager: 'alice' }, { ids: ['b'.repeat(32)], text: null, villager: 'bob' }], { env: { DM_QUEUE_URL: 'https://w.example', DM_QUEUE_TOKEN: 'q'.repeat(24) }, fetchFn: async (u, init) => { body = JSON.parse(init.body); return new Response('{"sent":1,"removed":2}', { status: 200 }); } });
  assert.strictEqual(body.items[0].villager, 'alice');
  assert.ok(!('villager' in body.items[1]));
});
t('遊ぶ・自分の村人：メニュー・ページ・文字の決まり', () => {
  const files = ['play.html', 'me.html', 'js/mine.js', 'js/me.js', 'js/play/rules.js', 'js/play/scene.js', 'js/play/hero.js', 'js/play/store.js', 'js/play/main.js', 'tools/play.js', 'docs/遊びとログインの手順.md'];
  const all = files.map((f) => fs.readFileSync(path.join(ROOT, f), 'utf8')).join('\n');
  assert.ok(!/マイクラ|マインクラフト/.test(all), '作品の名前を入れない');
  assert.ok(!/firebase|signInWith/i.test(files.slice(0, 10).map((f) => fs.readFileSync(path.join(ROOT, f), 'utf8')).join('')), '遊び・自分の村人は Google ログインを使わない');
  const common = fs.readFileSync(path.join(ROOT, 'js', 'common.js'), 'utf8');
  assert.ok(/'play\.html'/.test(common) && /'me\.html'/.test(common) && /'自分の村人'/.test(common));
  assert.ok(/noindex/.test(fs.readFileSync(path.join(ROOT, 'me.html'), 'utf8')));
  const js = fs.readFileSync(path.join(ROOT, 'js', 'joinsheet.js'), 'utf8');
  assert.ok(/ログイン用の ID/.test(js), '住み方の案内は「DM で ID が届く」（URL は DM に入れない）');
  const cfg = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'config.json'), 'utf8'));
  assert.ok(cfg.play && typeof cfg.play.apiUrl === 'string' && cfg.play.fishPerDay > 0);
});

// ---------- 誕生日パーティ・島の行事・鉱石の持ち方 ----------
const loadEsm = (f) => require(path.join(ROOT, 'js', f));
t('島の行事：暦の窓（年をまたぐ時も）・冬祭りの日数・誕生日は何人でも 1 回', () => {
  const EVM = loadEsm('islandevents.js');
  assert.ok(EVM.inWindow('12-31', '12-30', '01-02') && EVM.inWindow('01-01', '12-30', '01-02') && !EVM.inWindow('01-03', '12-30', '01-02'));
  const w = EVM.seasonalOn('2026-11-27');
  assert.deepStrictEqual(w.map((e) => [e.id, e.name, e.day]), [['winter', '冬祭り', 2]]);
  assert.deepStrictEqual(EVM.seasonalOn('2026-06-01'), []);
  for (const id of ['fireworks', 'harvest', 'fishing']) assert.ok(EVM.EVENTS.some((e) => e.id === id), id);
  const ev = EVM.eventsOn('2026-11-27', ['a', 'b']);
  assert.strictEqual(ev.filter((e) => e.id === 'birthday').length, 1, '2 人でもパーティは 1 回');
  assert.deepStrictEqual(ev[0].who, ['a', 'b']);
  const nm = { a: 'ゆい', b: 'そら' };
  assert.strictEqual(EVM.todayLine(ev[0], (k) => nm[k]), '今日は ゆい さん・そら さんの誕生日');
  assert.strictEqual(EVM.todayLine(ev[1], (k) => nm[k]), '今日は冬祭り');
  assert.deepStrictEqual(EVM.seasonalOn('2026-11-27', { islandEventsOff: true }), [], '設定で行事を止められる');
  assert.strictEqual(EVM.partyTitle(['ゆい']), 'ゆいさんの誕生日パーティ');
  // 設定で行事を変えられる
  assert.deepStrictEqual(EVM.seasonalOn('2026-03-03', { islandEvents: [{ id: 'hina', name: 'ひなまつり', from: '03-03', to: '03-03' }] }).map((e) => e.name), ['ひなまつり']);
  // 3D・設定の文に作品の名前を入れない。town.js は p.party の人を party3d.js にまかせる
  const src = ['js/party3d.js', 'js/islandevents.js', 'tools/oremode.js', 'js/me.js'].map((f) => fs.readFileSync(path.join(ROOT, f), 'utf8')).join('\n');
  assert.ok(!/マイクラ|マインクラフト/.test(src));
  assert.ok(/partyStep/.test(fs.readFileSync(path.join(ROOT, 'js', 'town.js'), 'utf8')) && /party3d\.js/.test(fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8')));
  // 贈り物：好きな食べ物があればそれ
  assert.strictEqual(EVM.giftFor({ key: 'x', profile: { food: 'りんご' } }, { apple: {} }, P.hashStr || require('../tools/rand').hashStr), 'apple');
});
t('鉱石の持ち方：倉庫はなくした（いつも自分で持つ）・「鉱石 倉庫」は読まない・web の storage も自分で持つ・誕生日', () => {
  const OMx = require('../tools/oremode');
  for (const [s, m] of [['鉱石 自分', 'keep'], ['鉱石：倉庫', null], ['鉱石は自分で持つ', 'keep'], ['鉱石 チェスト', null], ['こうせき じぶん', 'keep'], ['こんにちは', null], ['倉庫 鉱石', null]]) assert.strictEqual(OMx.parseOreMode(s), m, s);
  const S = { config: { joinWord: '住みたい' }, villagers: [{ key: 'k1', igId: P.igHash('9001'), name: 'ore_a', display: 'ore_a' }, { key: 'k2', name: 'ore_b', display: 'ore_b', oreMode: 'chest' }], history: [] };
  const c = (text, ts, id) => ({ id, text, timestamp: ts, from: { id: '9001', username: 'ore_a' } });
  assert.strictEqual(OMx.applyOreComments(S, [c('鉱石 倉庫', '2026-11-02T01:00:00Z', 'c1')], { day: 2, date: '2026-11-02' }).length, 0, '倉庫のコメントは読まない');
  assert.ok(!S.villagers[0].oreMode);
  // 前に倉庫を選んでいた人（データは chest のまま）も自分で持つ。データは書きかえない
  assert.strictEqual(OMx.modeOf(S.villagers[1]), 'keep');
  assert.strictEqual(OMx.modeOf({}), 'keep', 'ふつうは自分で持つ');
  OMx.applyPlaySettings(S, { k1: { oreMode: 'storage', oreAt: '2026-11-03T00:00:00Z', birthday: '03-14', birthdayAt: '2026-11-03T00:00:00Z' } }, { day: 3 });
  assert.deepStrictEqual([S.villagers[0].oreMode, S.villagers[0].birthday], ['keep', '03-14'], 'web の storage も自分で持つ');
  OMx.applyPlaySettings(S, { k2: { oreMode: 'self', oreAt: '2026-11-04T00:00:00Z' } }, { day: 4 });
  assert.strictEqual(S.villagers[1].oreMode, 'chest', '自分で持つ扱いは同じなので書きかえない');
  assert.ok(!S.history.some((h) => h.kind === 'ore'), '年表に倉庫・持ち方の行を出さない');
  // play.js pull の形：誕生日と時刻も残す・変な誕生日は捨てる・storage は self にそろえる
  const PLx = require('../tools/play');
  const cl = PLx.clean({ settings: { a: { oreMode: 'storage', at: '2026-11-03T00:00:00Z', birthday: '13-01' }, b: { birthday: '03-14', birthdayAt: '2026-11-03T00:00:00Z' } } });
  assert.deepStrictEqual(cl.settings, { a: { oreMode: 'self', oreAt: '2026-11-03T00:00:00.000Z' }, b: { birthday: '03-14', birthdayAt: '2026-11-03T00:00:00.000Z' } });
  // 自分の村人の画面に鉱石の選ぶ欄を出さない
  assert.ok(!/name="ore"|倉庫に入れて/.test(fs.readFileSync(path.join(ROOT, 'js', 'me.js'), 'utf8')));
});
t('遊ぶの画面の性別：play.js が写し、oremode が新しい時だけ v.gender とスキンの体の種類を合わせる（同じ日の MBTI で捨てない）', () => {
  const PLx = require('../tools/play'), OMx = require('../tools/oremode');
  const cl = PLx.clean({ settings: { a: { gender: 'f', genderAt: '2026-12-06T01:00:00Z' }, b: { gender: 'x', at: '2026-12-06T01:00:00Z' } } });
  assert.deepStrictEqual(cl.settings, { a: { gender: 'f', genderAt: '2026-12-06T01:00:00.000Z' } }, '変な性別は捨てる');
  const S = { villagers: [{ key: 'a', skin: 7, gender: 'm', skinBody: 'male', profileAt: '2026-12-01T00:00:00Z' }], history: [] };
  const want = { ...S.villagers[0], gender: 'f' }; P.fitGenderSkin(want); // DM の「性別 女の子」と同じ決まり
  const out = OMx.applyPlaySettings(S, { a: { gender: 'f', genderAt: '2026-12-06T01:00:00Z', mbti: 'INFP', mbtiAt: '2026-12-06T02:00:00Z' } });
  const v = S.villagers[0];
  assert.deepStrictEqual([v.gender, v.mbti, v.skin, v.skinBody, v.profileAt], ['f', 'INFP', want.skin, want.skinBody, '2026-12-06T02:00:00.000Z']);
  assert.strictEqual(out.gender.length, 1);
  OMx.applyPlaySettings(S, { a: { gender: 'm', genderAt: '2026-12-05T00:00:00Z' } });
  assert.strictEqual(v.gender, 'f', 'コメントより古い web の性別は使わない');
  const s2 = { villagers: [{ key: 'b', skin: 7, look: { body: 'm', seed: 1 } }] };
  OMx.applyPlaySettings(s2, { b: { gender: 's', at: '2026-12-06T00:00:00Z' } });
  assert.deepStrictEqual([s2.villagers[0].gender, s2.villagers[0].skinBody], ['s', undefined], 'ひみつ・見た目を選んだ人はスキンを変えない');
});
t('見た目を変える：web の look は v.look.opt に入る（体の種類・シードはそのまま）・古い設定は使わない・{} でもとに戻る・服の絵は変わらない', () => {
  const PLx = require('../tools/play'), OMx = require('../tools/oremode');
  const cl = PLx.clean({ settings: { a: { look: { hs: 'bob', hc: 3 }, lookAt: '2026-12-10T01:00:00Z' } } });
  assert.deepStrictEqual(cl.settings.a, { look: { hs: 'bob', hc: 3 }, lookAt: '2026-12-10T01:00:00.000Z' });
  const S = { villagers: [{ key: 'a', skin: 9, skinBody: 'female' }] };
  const out = OMx.applyPlaySettings(S, { a: { look: { hs: 'bob', hc: 3, bad: 'x', sk: 99 }, lookAt: '2026-12-10T01:00:00Z' } });
  assert.deepStrictEqual(S.villagers[0].look, { body: 'female', seed: 9, opt: { hs: 'bob', hc: 3 } });
  assert.strictEqual(out.look.length, 1);
  assert.deepStrictEqual(PLx.clean({ settings: { a: { cls: 'mage' }, b: { cls: 'zzz' } } }).settings, { a: { cls: 'mage' } }); // 冒険のクラス
  { const C = { villagers: [{ key: 'a' }] }; OMx.applyPlaySettings(C, { a: { cls: 'mage' } }); assert.strictEqual(C.villagers[0].cls, 'mage'); }
  OMx.applyPlaySettings(S, { a: { look: { hs: 'long' }, lookAt: '2026-12-09T00:00:00Z' } });
  assert.strictEqual(S.villagers[0].look.opt.hs, 'bob', '古い設定は使わない');
  OMx.applyPlaySettings(S, { a: { look: {}, lookAt: '2026-12-11T00:00:00Z' } });
  assert.deepStrictEqual(S.villagers[0].look, { body: 'female', seed: 9 }, '{} でもとに戻る');
  const out2 = execFileSync(process.execPath, ['--input-type=module', '-e', `import { makeSkin, cleanLookOpt, LOOK_PARTS } from ${JSON.stringify(require('url').pathToFileURL(path.join(ROOT, 'js/skingen.js')).href)};
    import { cleanLook } from ${JSON.stringify(require('url').pathToFileURL(path.join(ROOT, 'tools/webhook/worker.mjs')).href)};
    const a = makeSkin(42, 'female'), b = makeSkin(42, 'female', { hs: 'bob', hc: 3, sk: 0, es: 'tall', mo: 'grin' });
    const head = (i) => { const x = (i / 4) % 64, y = Math.floor(i / 4 / 64); return y < 16; };
    let body = 0, face = 0; for (let i = 0; i < a.px.length; i++) { if (a.px[i] !== b.px[i] && head(i)) face++; }
    const c = makeSkin(42, 'female', { mo: 'grin', es: 'tall', ec: 2, br: 'thick' }); for (let i = 0; i < a.px.length; i++) if (a.px[i] !== c.px[i] && !head(i)) body++;
    const sameWorker = LOOK_PARTS.every((p) => p.items.every((it) => cleanLook({ [p.k]: it.v }) && cleanLook({ [p.k]: it.v })[p.k] === it.v));
    console.log(JSON.stringify({ face, body, bad: cleanLookOpt({ hs: 'x', sk: 1 }), w: cleanLook({ hs: 'x' }), sameWorker, cur: b.cur.hs, nHair: LOOK_PARTS[1].items.length }));`], { encoding: 'utf8' });
  const r = JSON.parse(out2.trim().split('\n').pop());
  assert.ok(r.face > 0, '顔は変わる');
  assert.strictEqual(r.body, 0, '顔だけ変えた時、服・体の絵は 1 点も変わらない');
  assert.deepStrictEqual(r.bad, { sk: 1 }, '表にない値は捨てる');
  assert.strictEqual(r.w, null, '受け口は変な値を断る');
  assert.ok(r.sameWorker, '受け口の表と js/skingen.js の表が同じ');
  assert.strictEqual(r.cur, 'bob');
  assert.ok(r.nHair >= 10);
});
t('鍛冶屋：鉱石を自分で持つ人の装備は、本人の鉱石を先に使う（チェストの分は残る）', () => {
  const SMx = loadEsm('smithing.js'), CRx = require('../tools/craft');
  const cfg = liveCfg();
  // 石のつるはしを持つ人に、鉄のつるはしを作る（鉄は本人が持っている）
  const iron = Object.entries(cfg.crafting.recipes).find(([, r]) => r.tool === 'pickaxe' && r.tier === 'iron');
  assert.ok(iron, '鉄のつるはしの作り方');
  const need = iron[1].from;
  const own = Object.fromEntries(Object.entries(need).filter(([k]) => ['iron', 'coal', 'gold', 'diamond'].includes(k)));
  assert.ok(Object.keys(own).length, '鉄を使う');
  const store = { log: 50, planks: 20, stick: 20, cobble: 50, iron: 0 };
  const L = { inv: [{ item: 'stone_pickaxe', n: 1, dur: 10 }], slots: 4, gear: { head: 'x', body: 'x', feet: 'x' }, ores: { ...own } };
  const smc = { ...cfg.smithing, armor: {} };
  const r = SMx.pickJob({ store, people: [{ key: 'me', L, guard: false }], config: { ...cfg, smithing: smc }, built: Object.keys(cfg.buildings), CR: CRx });
  assert.ok(r.job && r.job.key === iron[0], JSON.stringify(r));
  for (const k of Object.keys(own)) { assert.strictEqual(r.job.own[k], 0, '本人の ' + k + ' を使った'); assert.strictEqual(r.job.store[k] || 0, 0); }
  // 本人が持っていなければ、チェストに鉄がないので作れない
  const r2 = SMx.pickJob({ store, people: [{ key: 'me', L: { ...L, ores: {} }, guard: false }], config: { ...cfg, smithing: smc }, built: Object.keys(cfg.buildings), CR: CRx });
  assert.ok(!r2.job);
});
t('sim.js：誕生日パーティ（同じ日の人はまとめて 1 回・経験値と贈り物・年表）・冬祭り・鉱石の持ち方', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'town-party-'));
  fs.writeFileSync(path.join(dir, 'config.json'), JSON.stringify({ ...liveCfg(), islandEventsOff: false })); // 本番は行事を止めているが、ここでは行事の動きを確かめる
  const env = { ...process.env, TOWN_DATA: dir };
  const node = (f, ...a) => execFileSync(process.execPath, [path.join(ROOT, f), ...a], { env, encoding: 'utf8' });
  node('tools/init.js', '--seed', 'party', '--start', '2026-11-20', '--fixed-base');
  const inbox = path.join(dir, 'inbox.json');
  fs.writeFileSync(inbox, JSON.stringify({ followers: sample.followers, joinComments: sample.joinComments, voteComments: null }));
  node('tools/sim.js', '--inbox', inbox, '--now', '2026-11-20T12:00:00+09:00');
  let vs = JSON.parse(fs.readFileSync(path.join(dir, 'villagers.json'), 'utf8'));
  assert.ok(vs.length >= 2 && vs.every((v) => /^\d{2}-\d{2}$/.test(v.birthday)), 'みんな誕生日がある');
  const auto = vs.find((v) => v.source !== 'comment');
  if (auto) assert.strictEqual(auto.birthday, P.autoBirthday(auto.key), 'key から決まる');
  // 2 日目（11/21）が誕生日の人を 2 人。web の設定で 1 人目は倉庫（なくしたので自分で持つ扱い）、ほかは自分で持つ
  vs[0].birthday = '11-21'; vs[1].birthday = '11-21';
  fs.writeFileSync(path.join(dir, 'villagers.json'), JSON.stringify(vs));
  fs.mkdirSync(path.join(dir, 'inbox'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'inbox', 'play.json'), JSON.stringify({ settings: { [vs[0].key]: { oreMode: 'storage', oreAt: '2026-11-20T00:00:00Z' } } }));
  const life0 = STORE.readLife(dir);
  node('tools/sim.js', '--now', '2026-11-21T12:00:00+09:00');
  const st = JSON.parse(fs.readFileSync(path.join(dir, 'state.json'), 'utf8'));
  const hist = JSON.parse(fs.readFileSync(path.join(dir, 'history.json'), 'utf8'));
  const life = STORE.readLife(dir);
  vs = JSON.parse(fs.readFileSync(path.join(dir, 'villagers.json'), 'utf8'));
  assert.strictEqual(st.date, '2026-11-21');
  const bd = st.today.events.filter((e) => e.id === 'birthday');
  assert.strictEqual(bd.length, 1); assert.deepStrictEqual(bd[0].who.sort(), [vs[0].key, vs[1].key].sort());
  const ph = hist.filter((h) => h.day === st.day && h.type === 'birthday');
  assert.strictEqual(ph.length, 1, '年表は 1 行');
  assert.ok(/さん・.+さんの誕生日パーティ/.test(ph[0].text), ph[0].text);
  for (const v of vs.slice(0, 2)) {
    assert.ok(life[v.key].xp > (life0[v.key] || { xp: 0 }).xp + 15, '経験値');
    assert.ok((life[v.key].gifts || []).some((g) => g.day === st.day), '贈り物');
  }
  assert.strictEqual(vs[0].oreMode, 'keep'); assert.ok(!vs[1].oreMode || vs[1].oreMode === 'keep');
  // 冬祭り（11/26〜）まで進める：行事が年表と今日の行事に出る。前に倉庫を選んだ人（データが chest のまま）も鉱石を自分で持つ
  { const vsC = JSON.parse(fs.readFileSync(path.join(dir, 'villagers.json'), 'utf8')); vsC[0].oreMode = 'chest'; fs.writeFileSync(path.join(dir, 'villagers.json'), JSON.stringify(vsC)); }
  node('tools/sim.js', '--days', '6', '--now', '2026-11-27T12:00:00+09:00');
  const st2 = JSON.parse(fs.readFileSync(path.join(dir, 'state.json'), 'utf8'));
  const hist2 = JSON.parse(fs.readFileSync(path.join(dir, 'history.json'), 'utf8'));
  const life2 = STORE.readLife(dir);
  assert.ok(st2.today.events.some((e) => e.id === 'winter'), JSON.stringify(st2.today.events));
  assert.ok(hist2.some((h) => h.event === 'winter' && /^冬祭り/.test(h.text)));
  const o0 = life2[vs[0].key].ores || {};
  assert.ok(!Object.values(o0).some((n) => n > 0), '倉庫に入れる人は鉱石を持たない');
  for (const k of Object.keys(life2)) for (const [it, n] of Object.entries(life2[k].ores || {})) assert.ok(['coal', 'iron', 'gold', 'diamond'].includes(it) && n >= 0, it);
});

// ---------- 引っ越し（tools/moveout.js）：本物の data を一時フォルダに写して試す（本物の data/ では動かさない） ----------
t('引っ越し：その人の id がどこにも残らない・空き家にもどる・前のコメントでは住み直さず、新しい「住みたい」で住める', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'town-moveout-'));
  const src = TOWN_DIR;
  fs.cpSync(src, dir, { recursive: true, filter: (p) => !['inbox', 'import'].includes(path.relative(src, p).split(/[\\/]/)[0]) });
  fs.copyFileSync(LIVE_CFG, path.join(dir, 'config.json')); // 設定は今の config.json
  assert.ok(!fs.existsSync(path.join(dir, 'inbox')), 'inbox は写さない');
  assert.notStrictEqual(path.resolve(dir), path.resolve(src));
  const env = { ...process.env, TOWN_DATA: dir, TOWN_SALT_QUIET: '1', TOWN_VAULT: dir + '-vault' };
  delete env.TOWN_SALT; delete env.GITHUB_ACTIONS; delete env.TOWN_HIDDEN;
  const node = (f, ...a) => execFileSync(process.execPath, [path.join(ROOT, f), ...a], { env, encoding: 'utf8' });
  const realBefore = fs.readFileSync(path.join(src, 'villagers.json'), 'utf8');
  const readMoved = () => (fs.existsSync(path.join(src, 'moved.json')) ? fs.readFileSync(path.join(src, 'moved.json'), 'utf8') : null);
  const movedBefore = readMoved(); // 本番で引っ越しがあると、本物の data/ にも moved.json がある
  // 何日か動かして、関係・おしゃべり・建てた人の名簿などができてから試す
  node('tools/sim.js', '--days', '6', '--now', '2026-12-03T12:00:00+09:00');
  const readV = () => JSON.parse(fs.readFileSync(path.join(dir, 'villagers.json'), 'utf8'));
  const allText = () => {
    const files = [];
    const walk = (d) => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); if (e.isDirectory()) walk(p); else files.push(p); } };
    walk(dir);
    return Object.fromEntries(files.map((f) => [path.relative(dir, f), fs.readFileSync(f, 'utf8')]));
  };
  // いちばん多く参照されている、名前のある人を選ぶ
  const vs0 = readV(), txt0 = allText();
  const count = (k) => Object.values(txt0).reduce((a, s) => a + s.split(k).length - 1, 0);
  const v = vs0.filter((x) => x.name && !x.hidden).sort((a, b) => count(b.key) - count(a.key))[0];
  assert.ok(v && count(v.key) > 5, '参照のある村人がいる');
  const K = v.key;
  // テストの塩で名前の印を合わせる（本物の印は本物の塩で作ってあるため）
  for (const x of vs0) if (x.key === K) { x.userHash = P.userHash(x.name); delete x.igId; delete x.igAlt; }
  fs.writeFileSync(path.join(dir, 'villagers.json'), JSON.stringify(vs0, null, 1) + '\n');
  const lifeBefore = STORE.readLife(dir);
  const home = lifeBefore[K].home;
  // --dry：一覧は出すが、何も書かない
  const snap = allText();
  const dry = node('tools/moveout.js', v.name, '--dry', '--now', '2026-12-03T13:00:00+09:00');
  assert.ok(/ためし/.test(dry) && dry.includes(K), dry);
  assert.deepStrictEqual(allText(), snap, '--dry では何も書かない');
  // 本番：ユーザー名で引っ越し
  const out = node('tools/moveout.js', '@' + v.name, '--now', '2026-12-03T13:00:00+09:00');
  assert.ok(/引っ越しました/.test(out), out);
  const after = allText();
  for (const f of ['villagers.json', 'world.json', 'social.json', 'life.json', 'state.json', 'mail.json', 'visits.json', 'decor.json', 'requests.json']) {
    if (after[f] != null) assert.ok(!after[f].includes(K), `${f} に id が残っている`);
  }
  for (const [f, s] of Object.entries(after)) if (f.startsWith('diary')) assert.ok(!s.includes(K), `${f} に日記が残っている`);
  const hist = JSON.parse(after['history.json']);
  assert.ok(!hist.some((h) => (h.who || []).includes(K)), '歴史の who に残っていない');
  assert.strictEqual(hist[hist.length - 1].type, 'moveout');
  assert.strictEqual(hist[hist.length - 1].text, `${v.display}さんが島を引っ越した。`);
  assert.ok(!readV().some((x) => x.key === K));
  const lifeAfter = STORE.readLife(dir);
  assert.ok(!lifeAfter[K]);
  if (home) assert.ok(Object.values(lifeAfter).filter((L) => L.home === home).length < Object.values(lifeBefore).filter((L) => L.home === home).length, '家に空きができた');
  const moved = JSON.parse(after['moved.json']);
  assert.ok(moved.some((m) => m.u === P.userHash(v.name)) && !after['moved.json'].includes(K) && !after['moved.json'].includes(v.name), 'moved.json は印だけ');
  // 引っ越したあとも町はふつうに動く
  node('tools/sim.js', '--now', '2026-12-04T12:00:00+09:00');
  assert.ok(!readV().some((x) => x.name === v.name));
  // 前の「住みたい」コメント（引っ越す前）だけでは住み直さない
  const inboxDir = path.join(dir, 'inbox'); fs.mkdirSync(inboxDir, { recursive: true });
  const inbox = path.join(inboxDir, 'instagram.json');
  const oldC = { id: 'c-old', text: '住みたい', timestamp: '2026-11-20T10:00:00+0000', username: v.name, from: { username: v.name } };
  fs.writeFileSync(inbox, JSON.stringify({ joinComments: [oldC] }));
  node('tools/join.js', '--now', '2026-12-04T13:00:00+09:00');
  assert.ok(!readV().some((x) => x.name === v.name), '前のコメントで住み直した');
  // 引っ越したあとの新しい「住みたい」：ふつうに新しく住む（「もう住んでいます」にならない）
  fs.writeFileSync(inbox, JSON.stringify({ joinComments: [oldC, { id: 'c-new', text: '住みたい ピッケル', timestamp: '2026-12-04T05:00:00+0000', username: v.name, from: { username: v.name } }] }));
  const jo = node('tools/join.js', '--now', '2026-12-04T15:00:00+09:00');
  assert.ok(/新しく 1 人/.test(jo), jo);
  const nv = readV().find((x) => x.name === v.name);
  assert.ok(nv, '新しく住んだ');
  const nl = STORE.readLife(dir)[nv.key];
  assert.ok(nl && nl.diary.length === 1 && /今日から村に住む/.test(nl.diary[0].text), '新しい暮らし・日記が 1 行目から');
  assert.strictEqual(readV().filter((x) => x.name === v.name).length, 1);
  // 本物の data/ は変わっていない
  assert.strictEqual(fs.readFileSync(path.join(src, 'villagers.json'), 'utf8'), realBefore, '本物の data/ をさわった');
  assert.strictEqual(readMoved(), movedBefore, '本物の data/moved.json をさわった');
});

t('引っ越しの保管と復元：30 日以内なら元の家・関係ごともどる・30 日を過ぎるともどせず消える', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'town-restore-'));
  const vault = dir + '-vault';
  const src = TOWN_DIR;
  fs.cpSync(src, dir, { recursive: true, filter: (p) => !['inbox', 'import'].includes(path.relative(src, p).split(/[\\/]/)[0]) });
  fs.copyFileSync(LIVE_CFG, path.join(dir, 'config.json')); // 設定は今の config.json
  const env = { ...process.env, TOWN_DATA: dir, TOWN_SALT_QUIET: '1', TOWN_VAULT: vault };
  delete env.TOWN_SALT; delete env.GITHUB_ACTIONS; delete env.TOWN_HIDDEN;
  const node = (f, ...a) => execFileSync(process.execPath, [path.join(ROOT, f), ...a], { env, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  const fails = (f, ...a) => { try { node(f, ...a); return null; } catch (e) { return String(e.stderr || e.message); } };
  const realBefore = fs.readFileSync(path.join(src, 'villagers.json'), 'utf8');
  node('tools/sim.js', '--days', '6', '--now', '2026-12-03T12:00:00+09:00');
  const rd = (f) => JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8'));
  // 名前のある人の印をテストの塩に合わせる（本物の印は本物の塩で作ってあるため）
  const vs = rd('villagers.json');
  for (const x of vs) if (x.name) x.userHash = P.userHash(x.name);
  fs.writeFileSync(path.join(dir, 'villagers.json'), JSON.stringify(vs, null, 1) + '\n');
  // まだ家がない町なので、家を 2 つ建てたことにして、名前のある人を 1 軒目に住ませる
  const cfg0 = rd('config.json');
  const houseT = Object.keys(cfg0.buildings).find((t) => cfg0.buildings[t].cap);
  const W0 = STORE.readWorld(dir), base = W0.buildings[0] || { x: 0, z: 0 };
  W0.buildings.push({ id: 'house_t1', type: houseT, x: base.x + 3, z: base.z + 3, day: 1 }, { id: 'house_t2', type: houseT, x: base.x - 3, z: base.z - 3, day: 1 });
  STORE.writeWorld(dir, W0, { clearR: ((cfg0.terrain && cfg0.terrain.clearBlocks) ?? 4) * 1.9 + 2.5 });
  const L0 = STORE.readLife(dir);
  const named = vs.filter((x) => x.name && !x.hidden && L0[x.key]);
  L0[named[0].key].home = 'house_t1';
  STORE.writeLife(dir, L0);
  const snap = () => ({ villagers: rd('villagers.json'), life: STORE.readLife(dir), social: rd('social.json'), state: rd('state.json'), world: STORE.readWorld(dir), history: rd('history.json') });
  const S0 = snap();
  const txt = JSON.stringify(S0);
  const v = S0.villagers.find((x) => x.key === named[0].key);
  assert.ok(txt.split(v.key).length > 3, '参照のある村人');
  assert.ok(v, '家のある人がいる');
  const K = v.key;
  node('tools/moveout.js', v.name, '--now', '2026-12-03T13:00:00+09:00');
  // 保管は data/ の外。暗号化されていて、名前も id も読めない
  const vf = fs.readdirSync(vault);
  assert.deepStrictEqual(vf, [P.userHash(v.name) + '.json']);
  const raw = fs.readFileSync(path.join(vault, vf[0]), 'utf8');
  assert.ok(!raw.includes(K) && !raw.includes(v.name) && !raw.includes(v.display), '保管は暗号化されている');
  assert.ok(!fs.readdirSync(dir).some((f) => /vault/.test(f)), 'data/ の下に保管を置かない');
  assert.ok(!JSON.stringify(rd('villagers.json')).includes(K));
  // --dry：何も書かない
  const mid = JSON.stringify(snap());
  const dry = node('tools/movein-restore.js', v.name, '--dry', '--now', '2026-12-10T12:00:00+09:00');
  assert.ok(/ためし/.test(dry) && /元の家/.test(dry), dry);
  assert.strictEqual(JSON.stringify(snap()), mid);
  assert.ok(fs.existsSync(path.join(vault, vf[0])));
  // もどす（7 日後）：引っ越しの前とほぼ同じ
  const out = node('tools/movein-restore.js', '@' + v.name, '--now', '2026-12-10T12:00:00+09:00');
  assert.ok(/もどりました/.test(out), out);
  const S1 = snap();
  assert.deepStrictEqual(S1.villagers, S0.villagers, '村人の並び・中身');
  assert.deepStrictEqual(S1.life, S0.life, '暮らし・日記・家（ほかの人の行動も）');
  assert.deepStrictEqual(S1.social, S0.social, '関係');
  assert.deepStrictEqual(S1.state, S0.state, 'state の名簿');
  assert.deepStrictEqual(S1.world.buildings, S0.world.buildings, '建てた人の名簿');
  assert.deepStrictEqual(S1.history.slice(0, S0.history.length), S0.history, '歴史の who');
  assert.deepStrictEqual(S1.history.slice(S0.history.length).map((h) => h.type), ['moveout', 'movein']);
  assert.ok(!(rd('moved.json')).some((m) => m.u === P.userHash(v.name)), 'moved.json の印を外す');
  assert.ok(!fs.existsSync(path.join(vault, vf[0])), 'もどしたら保管を消す');
  assert.ok(/見つかりません/.test(fails('tools/movein-restore.js', v.name)), '二重にはもどせない');
  // 家が埋まっていたら、空いている家へ：引っ越したあとに家を他の人で埋める
  node('tools/moveout.js', v.name, '--now', '2026-12-10T13:00:00+09:00');
  const cfg = rd('config.json');
  const L1 = STORE.readLife(dir);
  const home = S0.life[K].home;
  const capOf = (id) => cfg.buildings[S1.world.buildings.find((b) => b.id === id).type].cap;
  const others = Object.keys(L1).filter((k) => L1[k].home !== home);
  let filled = Object.values(L1).filter((L) => L.home === home).length;
  for (const k of others) { if (filled >= capOf(home)) break; L1[k].home = home; filled++; }
  STORE.writeLife(dir, L1);
  const out2 = node('tools/movein-restore.js', v.name, '--now', '2026-12-11T12:00:00+09:00');
  assert.ok(/埋まっていた/.test(out2), out2);
  const L2 = STORE.readLife(dir);
  assert.notStrictEqual(L2[K].home, home);
  assert.ok(L2[K].home == null || Object.values(L2).filter((L) => L.home === L2[K].home).length <= capOf(L2[K].home), '空いている家に入った');
  // 30 日を過ぎると、もどせない（保管も消える）
  node('tools/moveout.js', v.name, '--now', '2026-12-11T13:00:00+09:00');
  const e = fails('tools/movein-restore.js', v.name, '--now', '2027-01-11T13:00:01+09:00');
  assert.ok(e && /30 日を過ぎた/.test(e), e);
  assert.ok(!fs.existsSync(path.join(vault, vf[0])), '30 日を過ぎた保管は消える');
  assert.ok(!rd('villagers.json').some((x) => x.key === K));
  // 自動の片づけ（--purge）：30 日を過ぎた保管分だけ消す
  const w = rd('villagers.json').find((x) => x.name);
  node('tools/moveout.js', w.name, '--now', '2026-12-12T13:00:00+09:00');
  assert.ok(/0 件/.test(node('tools/movein-restore.js', '--purge', '--now', '2027-01-10T13:00:00+09:00')));
  assert.ok(/1 件/.test(node('tools/movein-restore.js', '--purge', '--now', '2027-01-12T13:00:01+09:00')));
  assert.deepStrictEqual(fs.readdirSync(vault), []);
  assert.strictEqual(fs.readFileSync(path.join(src, 'villagers.json'), 'utf8'), realBefore, '本物の data/ をさわった');
  assert.ok(!fs.existsSync(path.join(ROOT, '.vault')), 'リポジトリに保管を書いた');
});

// ---------- 手紙と家の飾り（tests/home_tests.js） ----------
require('./home_tests.js')({ t, at, ROOT, TOWN_DIR });
// ---------- 誰かの家に遊びに行く（tests/visit_tests.js） ----------
require('./visit_tests.js')({ t, at, ROOT, TOWN_DIR });
// ---------- 掲示板＝町の左下のチャット欄（tests/board_tests.js） ----------
require('./board_tests.js')({ t, at, ROOT, TOWN_DIR });
// ---------- ゲーセンのみんなのランキング（tests/arcrank_tests.js） ----------
require('./arcrank_tests.js')({ t, at, ROOT, TOWN_DIR });
require('./treasure_tests.js')({ t, at, ROOT, TOWN_DIR }); // 遊ぶの宝探し（金属探知機）
require('./museum_tests.js')({ t, at, ROOT, TOWN_DIR }); // 博物館（150 人で建つ・寄贈・早い者勝ち・受け口・建設中の姿）
require('./workbench_tests.js')({ t, at, ROOT, TOWN_DIR }); // 作業台（テスト中）：道具を作る・ランクを上げる
t('集会所：11/30 の投票の A（舞台＋東屋）が、町割りの集会所の場所に 1 つ建っている・年表に残る・道や広場にかからない', () => {
  const ST0 = require('../tools/store.js'), cfg = liveCfg();
  const w = ST0.readWorld(TOWN_DIR);
  const hs = w.buildings.filter((b) => b.type === 'hall');
  assert.ok(hs.length <= 1, '集会所は 1 つまで');
  if (hs.length) { // 始め直した島では、まだ建っていない
  const H = cfg.townPlan.hall, b = hs[0];
  assert.ok(Math.hypot(b.x - (w.square.x + H.dx), b.z - (w.square.z + H.dz)) < 0.05, '集会所の場所');
  assert.strictEqual(cfg.buildings.hall.look.kind, 'hall');
  assert.strictEqual(cfg.buildings.hall.look.design, 'stage_gazebo');
  const st = JSON.parse(fs.readFileSync(path.join(TOWN_DIR, 'state.json'), 'utf8'));
  assert.ok([...(st.decisions || []), ...(st.votes || [])].some((v) => v.kind === 'hall' && v.hall === 'stage_gazebo'), '投票の結果は A');
  const hist = JSON.parse(fs.readFileSync(path.join(TOWN_DIR, 'history.json'), 'utf8'));
  assert.ok(hist.some((h) => h.type === 'build' && h.buildingType === 'hall' && /舞台/.test(h.text) && /東屋/.test(h.text)), '年表に「集会所（舞台＋東屋）が建った」');
  }
  const src = fs.readFileSync(path.join(ROOT, 'js', 'hall3d.js'), 'utf8');
  assert.ok(/export function makeHall/.test(src) && src.includes('みんなの舞台') && src.includes('みんなの広場'));
  assert.ok(fs.readFileSync(path.join(ROOT, 'js', 'world3d.js'), 'utf8').includes("kind === 'hall'"));
  // 押すと集会所の画面 → 舞台の中（見えない当たり箱・人や名札より先）
  assert.ok(src.includes('userData.hit = true'), '集会所の当たり箱');
  const town = fs.readFileSync(path.join(ROOT, 'js', 'town.js'), 'utf8');
  assert.ok(town.includes('bldHits') && town.includes('bldUnder(') && town.includes("b.type === 'hall') { openHall(b)") && town.includes('openHallInside({'), '押すとすぐ舞台の中');
  assert.ok(!/userData.hit[sS]*5.0, -0.4]]/.test(src), '東屋は押しても何も開かない（当たり箱は舞台の建物だけ）');
  const ins = fs.readFileSync(path.join(ROOT, 'js', 'hallinside.js'), 'utf8');
  assert.ok(/export function openHallInside/.test(ins) && ins.includes('みんなの舞台') && ins.includes('bench(') && ins.includes('長机') && ins.includes('立ち見') && ins.includes('sitPose('), '中は舞台と客席のベンチ・立ち見・お茶の机・ときどき村人');
});
require('./cave_tests.js')({ t, at, ROOT, TOWN_DIR }); // 洞窟と探索（3 つ目の島・200 人で開く・自動の採掘・遊ぶの探索・受け口・鉱石の出方）
require('./workshop_tests.js')({ t, at, ROOT, TOWN_DIR }); // 工房（チェストへ送る・作る・交換所・宝箱・熟練度・激レア・1 枠の上限）
require('./market_tests.js')({ t, at, ROOT, TOWN_DIR });
require('./care_tests.js')({ t, at, ROOT, TOWN_DIR }); // 村人のお世話（ようす・スーパー・温泉・寝かせる・風邪・お世話のミッション） // トレード（掲示板・島があずかる・指名・早い者勝ち・期限・coin）
require('./cardinfo_tests.js')({ t, at, ROOT, TOWN_DIR }); // 村人カードのプロフィール（性別・ひとこと・仲のよい人・好きな色…）
require('./stamina_tests.js')({ t, at, ROOT, TOWN_DIR }); // スタミナ（村人の暮らし）と、あそぶ画面の回数
require('./cooking_tests.js')({ t, at, ROOT, TOWN_DIR }); // 料理（たき火でチェストの材料から作って食べる・日記・好物・食べ物のつり合い）
require('./garden_tests.js')({ t, at, ROOT, TOWN_DIR });
require('./raid_tests.js')({ at, ROOT }); // レイド：同時・2 重・上限・回数・時間外・日付またぎ
require('./tnleague_tests.js')({ at, ROOT }); // テニス大会：ランダムだけ・2 人がそろった時だけ・同じ 2 人の上限・時間外・スタミナなし・管理者だけ・称号
require('./medal_tests.js')({ t, at, ROOT }); // メダル落とし（ためし・管理者だけ）：財布・ボールの行き先・入口・塔の寸法
require('./syntax_tests.js')({ t, ROOT }); // 画面の JS が全部読めるか（書きまちがいで画面がまるごと出なくなるのを防ぐ）
require('./slot_tests.js')({ t, at, ROOT }); // 島スロット（ためし・管理者だけ）：払い戻し・当たりは受け口・見た目・メダル不足・管理者だけ
require('./slot2_tests.js')({ t, at, ROOT }); // 島スロット 2 台目「秘境ハンター」（ためし・管理者だけ）：払い戻し・戦いと素材は受け口・交換所・図鑑・管理者だけ
require('./kuji_tests.js')({ t, at, ROOT }); // 4桁くじ（ためし・管理者だけ）：番号はみんな同じ・買う・受け取る・ごまかしを断る
require('./poker_tests.js')({ t, at, ROOT }); // テキサスポーカー（ためし・管理者だけ）：役の判定と強さ・ブラインドと順番・レイズ・サイドポット・NPC・入口
require('./mayor_tests.js')({ t, at, ROOT });// 村長の投票：1 人 1 票・入れ直し・期間外・候補にない人・管理者だけ・票数を返さない
require('./dungeon_tests.js')({ t, at, ROOT, TOWN_DIR }); // ダンジョン（ためし・管理者だけ）：一本道・オートバトル・報酬・入り口
require('./pvp_tests.js')({ t, at, ROOT }); // 対戦（ためし・管理者だけ）：ダメージ・読み合い・勝ち負け・NPC の強さ・装備・入口
require('./tools_tests.js')({ t, at, ROOT, TOWN_DIR }); // 道具のレベル・レア狙いの釣り・島ダッシュ（テスト）
require('./cleanurl_tests.js')({ t, ROOT }); // アドレスに .html を出さない：リンクは .html なし・404 なし・古い .html も開ける・sw のオフライン
require('./chara_tests.js')({ t, at, ROOT }); // キャラクターを作る：初めての人だけ・管理者だけ・保存の形を受け口で確かめる・作り直し
// ---------- 始め直し（新しいアカウント・島だけ） ----------
t('しまっておくページ：投票・ランキング・バッジはメニューに出さず「乞うご期待！」。遊ぶ（play.html）は本番でもだれでも開ける', () => {
  const P = require('../js/pages.js'), cfg = liveCfg();
  for (const p of ['vote.html', 'museum.html', 'badges.html']) assert.ok(P.pageHidden(cfg, p), 'メニューに出さない ' + p); // ランキングは出した・博物館はしまった（54d368d）
  for (const p of ['index.html', 'history.html', 'people.html', 'me.html', 'play.html', 'rank.html']) assert.ok(!P.pageHidden(cfg, p) && P.pageOpen(cfg, p, false), '出す ' + p);
  assert.ok(P.pageOpen(cfg, 'play.html', true) && P.pageOpen(cfg, 'play.html', false), '本番でも遊ぶはだれでも開ける（ログインしていなくても）');
  assert.ok(P.pageOpen({ pages: { hide: ['play.html'], loginOk: ['play.html'] } }, 'play.html', true), 'loginOk に入れればログインした端末だけ開ける（もどす時）');
  // 遊ぶのページ：開けない間は遊びの JS（js/play/main.js）を読みこまない
  const ph = fs.readFileSync(path.join(ROOT, 'play.html'), 'utf8'), pg = fs.readFileSync(path.join(ROOT, 'js', 'playgate.js'), 'utf8');
  assert.ok(!ph.includes('src="js/play/main.js"') && ph.includes('src="js/playgate.js"'), 'play.html は入り口（playgate.js）だけ読みこむ');
  assert.ok(/if \(mode === 'full'\) \{[^}]*import\('\.\/play\/main\.js'\)/.test(pg) && /nav\('play\.html'\)/.test(pg), '開いている時だけ main.js、ふさぐ時は nav で「乞うご期待！」');
  // 遊ぶ：ログインしている端末は持ち物だけ・ログインしていない端末は「乞うご期待！」とログインの呼びかけ
  assert.strictEqual(P.playMode(cfg, true), 'full', 'ログインありは今までどおり遊べる');
  assert.strictEqual(P.playMode(cfg, false), 'full', 'ログインなしも遊べる');
  // また閉じる時（hide に play.html を入れる）は、ログインありは持ち物だけ・なしは乞うご期待
  { const off = { pages: { hide: ['play.html'] } }; assert.strictEqual(P.playMode(off, true), 'inv', '閉じた時：ログインありは持ち物だけ'); assert.strictEqual(P.playMode(off, false), 'soon', '閉じた時：ログインなしは乞うご期待'); }
  assert.strictEqual(P.playMode({ pages: { hide: ['play.html'], loginOk: ['play.html'] } }, true), 'full', 'loginOk に入れればログインした端末は今までどおり遊べる');
  assert.strictEqual(P.playMode({}, false), 'full', '設定がなければ今までどおり');
  assert.ok(!P.pageHidden(cfg, 'play.html'), '遊ぶはメニューに出す');
  for (const p of ['vote.html', 'museum.html', 'badges.html']) assert.ok(!P.invOnly(cfg, p, true), '持ち物だけは遊ぶだけ ' + p);
  assert.ok(/mode === 'inv'\) import\('\.\/play\/invonly\.js'\)/.test(pg) && !/three/.test(pg.replace(/^\/\/.*$/gm, '')),'持ち物だけの時は invonly.js（遊びの main.js・three.js は読みこまない）');
  const inv = fs.readFileSync(path.join(ROOT, 'js', 'play', 'invonly.js'), 'utf8');
  assert.ok(!/from 'three'|main\.js|scene\.js|hero\.js|cave\.js|farm\.js|trade\.js/.test(inv.replace(/^\/\/.*$/gm, '')), '持ち物だけは遊び・3D の JS を読みこまない');
  assert.ok(/viewOnly: true/.test(inv), '持ち物は見るだけ');
  assert.ok(/else if \(!W\.expired && getToken\(config\) && apiBase\(config\)/.test(inv), '村人の一覧にまだいない（始め直した島）時も、受け口から持ち物を見られる');
  // 入り口の画面：上に名前の行、下にタイル。タイルは「持ち物」だけ（押すと見るだけの持ち物）
  const hubSrc = inv.slice(inv.indexOf('export const HUB_TILES'), inv.indexOf('export async function mountInv'));
  assert.ok(/HUB_TILES = \[\['bag', 'backpack', '持ち物'\]\];/.test(hubSrc), 'タイルは持ち物だけ');
  for (const w of ['釣り', '宝探し', 'おてつだい', 'マーケット', 'ミッション', 'たたかい', 'レイド', 'ガチャ', '着せ替え', '模様替え']) assert.ok(!hubSrc.includes(`'${w}'`), 'ほかのタイルは出さない ' + w);
  assert.ok(hubSrc.includes('ほかの遊びは、') && hubSrc.includes('乞うご期待！'), '下に小さく「ほかの遊びは、乞うご期待！」');
  assert.ok(/class="pw-me" href="\$\{withDemo\('me'\)\}">自分の村人/.test(inv), '名前の行と「自分の村人」は今の作り');
  // 遊ぶの画面に性別・MBTI を選ぶ欄は出さない（本人の希望 12/7）。前に選んだ性別を見た目に入れるのは残す
  for (const [nm, src] of [['invonly', inv], ['main', fs.readFileSync(path.join(ROOT, 'js', 'play', 'main.js'), 'utf8')]]) {
    const code = src.replace(/\/\/.*$/gm, '');
    assert.ok(!/mountGender/.test(code), nm + '：性別・MBTI の欄は出さない');
    assert.ok(/pickedGender\(v, meSet\)/.test(code), nm + '：前に選んだ性別は見た目に入れる');
  }
  assert.ok(/const isBag = k === 'bag'[;,][\s\S]*hub\.hidden = isBag[; ][\s\S]*bagEl\.hidden = !isBag;/.test(inv) && /data-go/.test(hubSrc), 'タイルを押すと持ち物、もどるで入り口');
  // 村のタイル：config.village.on の時だけ。押すと村の 3D（villageview.js をその時だけ読む）。釣りなどの遊びは出さない
  assert.ok(/VILLAGE_TILE = \['village', 'house', '村'\];/.test(hubSrc) && /villageOn\(config\) \? \[VILLAGE_TILE\]/.test(hubSrc), '村のタイルは config.village.on の時だけ');
  assert.ok(/import\('\.\/villageview\.js'\)/.test(inv), '村の 3D は押した時だけ読みこむ');
  const vv = fs.readFileSync(path.join(ROOT, 'js', 'play', 'villageview.js'), 'utf8');
  assert.ok(!/main\.js|scene\.js|cave\.js|farm\.js|trade\.js|detector\.js/.test(vv.replace(/^\/\/.*$/gm, '')), '村の 3D は村と自分の村人だけ（ほかの遊びは読まない）');  for (const s of ['.ptabs', '#stage', '#pinfo', '#cave', '#farm', '#trade']) assert.ok(inv.includes(`'${s}'`), '遊びの部品を消す ' + s);
  const bg = fs.readFileSync(path.join(ROOT, 'js', 'play', 'bag.js'), 'utf8');
  assert.ok(/if \(viewOnly\) \{ root\.innerHTML = viewHtml\(/.test(bg) && /if \(busy \|\| guest \|\| viewOnly\) return;[\s\S]*if \(busy \|\| guest \|\| viewOnly\) return;/.test(bg), '見るだけの時は送る・作る・宝箱などのタブもボタンも出さず、押しても動かない');
  const vh = bg.slice(bg.indexOf('function viewHtml'), bg.indexOf('// ---------- チェストへ送る'));
  assert.ok(!/<button|bg-tab|bg-go|data-act/.test(vh), '見るだけの一覧にボタンはない');
  // 町のチェスト：config.chest.show が true の時だけ出す（既定は出さない・押しても開かない）。データは残す
  const CS = require('../js/chestshow.js');
  assert.strictEqual(cfg.chest && cfg.chest.show, false, '本番の config ではチェストを出さない');
  assert.ok(!CS.chestOn(cfg) && !CS.chestOn({}) && CS.chestOn({ chest: { show: true } }), 'chest.show が true の時だけ出す（書いていなければ出さない）');
  const wj = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'world.json'), 'utf8'));
  if (wj.chest) assert.ok(typeof wj.chest.x === 'number', 'world.json の chest は消さずに残す');
  const tj = fs.readFileSync(path.join(ROOT, 'js', 'town.js'), 'utf8');
  assert.ok(/const CHEST_ON = chestOn\(config\) && /.test(tj) && /if \(CHEST_ON\) \{\s*chestObj = makeChest\(\)/.test(tj), '模型・名札・押せる所は CHEST_ON の時だけ置く');
  assert.strictEqual((tj.match(/world\.chest && world\.chest\.day\)? \{/g) || []).length, 0, 'チェストの模型をほかの条件で置かない');
  assert.ok(/async function openChestPop\(\) \{\s*if \(!chestObj\) return;/.test(tj) && /if \(!chestHit\) return false;/.test(tj), '置いていない時は押しても開かない（名札が重なっても）');
  assert.ok(/const drop = CHEST_ON \?/.test(tj) && /if \(CHEST_ON\) solids\.push/.test(tj), '村人はない所へ物を置きに行かない・見えない壁を作らない');
  assert.strictEqual(CS.chestText('拠点は「南の野原」。ここにチェストとたき火を置き、まわりに家や建物を建てていく。', false), '拠点は「南の野原」。ここにたき火を置き、まわりに家や建物を建てていく。', '年表の文からチェストを外す');
  assert.ok(CS.chestText('チェストとたき火', true).includes('チェスト'), '出す時は文もそのまま');
  const IP = require('../js/islandpanel.js');
  const vhist = IP.visibleHistory([{ day: 0, text: 'ここにチェストとたき火を置き' }], cfg);
  assert.ok(!/チェスト/.test(vhist[0].text), '年表の行にチェストが出ない');
  { // 島のいま：「次に建つもの」（投票）と「あつまり具合」（島ぜんぶの材料）の欄は 12/12 に外した
    const ih = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
    assert.ok(!['id="next"', 'id="votebox"', 'id="votehead"', 'id="chestcard"', 'id="chest"', 'id="nexttool"', '次に建つもの</h2>', 'あつまり具合</h2>'].some((w) => ih.includes(w)), '島のいまに投票・あつまり具合の欄が無い');
    assert.ok(!/getElementById\('(votebox|chest|nexttool)'\)/.test(tj), 'town.js が外した欄を書かない');
    const PP = require('../tools/people.js');
    assert.ok(PP.votesOff({ buildVote: { off: true } }) && !PP.votesOff({ buildVote: {} }) && !PP.votesOff(null), '投票をやめたか（config.buildVote.off）');
    { // マンションの部屋を決めた人（config.village.aptRooms）：いる村人・ある部屋・同じ部屋は 1 人だけ
      const realCfg = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'config.json'), 'utf8')), vs = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'villagers.json'), 'utf8'));
      const ar = (realCfg.village || {}).aptRooms || {}, rooms = Object.values(ar);
      assert.strictEqual(new Set(rooms).size, rooms.length, '同じ部屋に 2 人入れない');
      for (const [k, r] of Object.entries(ar)) { assert.ok(/^(A[12]-[1-3]0[1-4]|C\d+-[2-7]0[1-4])$/.test(r), '部屋の書き方 ' + r); assert.ok(vs.some((v) => v.key === k), '部屋を決めた村人がいる ' + k); }
    }
    assert.ok(!IP.howCommentHtml({ ...cfg, buildVote: { ...(cfg.buildVote || {}), off: true } }).includes('投票') && IP.howCommentHtml({ ...cfg, buildVote: { off: false } }).includes('投票'), '投票をやめた後はコメントの書き方に投票を出さない');
  }
  // ログインの呼びかけ：ID でログイン（login.html）と、DM の案内（インスタが開く）。かたまりごとに折り返さない
  const lp = P.loginPromptHtml(cfg);
  assert.ok(lp.includes('href="login"') && lp.includes('ID でログイン') && lp.includes('持ち物を見られます'), 'ログインへの呼びかけ');
  assert.ok(lp.includes('href="https://www.instagram.com/minade_island/"') && lp.includes('@minade_island') && lp.includes('『住みたい』'), 'DM の案内（押すとインスタ）');
  for (const p of lp.match(/<p class="pg-(lt|dm)">.*?<\/p>/g)) for (const part of p.replace(/^<p[^>]*>|<\/p>$/g, '').split(/(?=<span class="pg-nw">)/)) assert.ok(/^<span class="pg-nw">/.test(part), 'かたまりごとに折り返さない：' + part);
  assert.ok(!P.loginPromptHtml({ ...cfg, account: '' }).includes('instagram.com'), 'アカウントが空なら DM の案内は出さない');
  assert.ok(/INV_ONLY\.includes\(page\) \? loginPromptHtml\(config\)/.test(fs.readFileSync(path.join(ROOT, 'js', 'pages.js'), 'utf8')), '遊ぶの「乞うご期待！」の下に呼びかけを出す');
  assert.ok(/\.acctnotice/.test(fs.readFileSync(path.join(ROOT, 'js', 'pages.js'), 'utf8')), 'ふさいでも引っ越しの案内はかくさない');
  for (const p of ['vote.html', 'museum.html', 'badges.html']) assert.ok(!P.pageOpen(cfg, p, true), 'ログインしていても開けない ' + p);
  assert.ok(P.pageOpen({}, 'vote.html', false) && !P.pageHidden({}, 'rank.html'), '設定がなければ今までどおり全部出す');
  assert.ok(fs.readFileSync(path.join(ROOT, 'js', 'pages.js'), 'utf8').includes('乞うご期待！'));
  const cm = fs.readFileSync(path.join(ROOT, 'js', 'common.js'), 'utf8');
  assert.ok(/pageHidden\(cfg, h\)/.test(cm) && /gatePage\(cfg, current\)/.test(cm), 'メニューは設定で絞り、開けないページは nav() でふさぐ');
});
t('村人を動かす範囲：既定は「近く」・4 段・人が少ない間は全員動く・数千人でも近くだけ動く（js/moverange.js）', () => {
  const MR = require('../js/moverange.js');
  assert.deepStrictEqual(MR.MOVE_RANGES.map((m) => m.label), ['近く', 'ふつう', '広く', 'ぜんぶ']);
  assert.ok(MR.MOVE_RANGES.every((m) => m.label.length <= 3), 'ボタンの字は短く（1 行）');
  // 端末に覚える（既定は近く・知らない値は近く）
  const box = {}, get = (k) => (k in box ? box[k] : null), set = (k, v) => { box[k] = v; };
  assert.strictEqual(MR.getMoveRange(get), 'near');
  assert.strictEqual(MR.setMoveRange('wide', set), 'wide'); assert.strictEqual(box['town.moveRange'], 'wide'); assert.strictEqual(MR.getMoveRange(get), 'wide');
  box['town.moveRange'] = 'xxx'; assert.strictEqual(MR.getMoveRange(get), 'near');
  // 人が少ない今：どの範囲でも全員動く（見た目は変わらない）
  for (const m of MR.MOVE_RANGES) assert.strictEqual(MR.moveRadius(m.id, 60), Infinity, m.id);
  assert.strictEqual(MR.moveRadius('near', MR.MOVE_MIN_PEOPLE - 1), Infinity);
  // テスト用に村人を置く（本物の data/ は使わない）：半径 300 の島に 3000 人。カメラは島の真ん中を見ている
  let seed = 7; const rnd = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
  const crowd = Array.from({ length: 3000 }, () => { const a = rnd() * Math.PI * 2, r = Math.sqrt(rnd()) * 300; return { x: Math.cos(a) * r, z: Math.sin(a) * r }; });
  const moving = (id, cx = 0, cz = 0) => { const R = MR.moveRadius(id, crowd.length); return crowd.filter((p) => MR.movesAt(p.x, p.z, cx, cz, R)); };
  const n = Object.fromEntries(MR.MOVE_RANGES.map((m) => [m.id, moving(m.id).length]));
  assert.strictEqual(n.all, 3000, 'ぜんぶ：全員');
  assert.ok(n.near < n.normal && n.normal < n.wide && n.wide < n.all, JSON.stringify(n));
  assert.ok(n.near > 0 && n.near < 3000 * 0.1, '近く：1 割より少ない人だけ動く ' + n.near);
  assert.ok(moving('near').every((p) => Math.hypot(p.x, p.z) <= 60), '動くのはカメラの近くの人だけ');
  // カメラを動かすと、動く人も入れかわる
  const east = moving('near', 200, 0);
  assert.ok(east.length > 0 && east.every((p) => Math.hypot(p.x - 200, p.z) <= 60));
  // 町の画面：範囲の外の人は進めない（updatePerson も updateWork もしない）・設定のボタンは上のカード
  const tj = fs.readFileSync(path.join(ROOT, 'js', 'town.js'), 'utf8');
  assert.ok(/if \(p\.still\) \{ p\.acc = 0; continue; \}/.test(tj) && /if \(!p\.still\) updateWork\(p, time\)/.test(tj) && /moveRadius\(moveRange, people\.length, VIEW_K\)/.test(tj));
  assert.ok(/id="setbtn"/.test(fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8')));
  assert.ok(/\.setpanel \.sp-seg button \{[^}]*white-space: nowrap/.test(fs.readFileSync(path.join(ROOT, 'css', 'style.css'), 'utf8')), 'ボタンの字は折り返さない');
});
t('始め直し：町のアカウントのユーザー名は config.json の account の 1 か所だけ・大きな島（半径 180）が作れる', () => {
  const OLD = String(liveCfg().account || '').replace(/^@/, '');
  const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? (['node_modules', 'video'].includes(e.name) ? [] : walk(path.join(d, e.name))) : [path.join(d, e.name)]));
  const files = [...walk(path.join(ROOT, 'js')), ...walk(path.join(ROOT, 'tools')), ...fs.readdirSync(ROOT).filter((f) => f.endsWith('.html')).map((f) => path.join(ROOT, f))].filter((f) => /\.(js|mjs|html)$/.test(f));
  if (OLD) for (const f of files) assert.ok(!read0(f, 'utf8').includes(OLD), 'ユーザー名を直接書かない：' + path.relative(ROOT, f));
  const IL = require('../tools/island_layout.js'), cfg = liveCfg();
  const w = IL.buildIslandWorld({ seed: 'big-test', ores: cfg.ores, gather: cfg.gather, debris: [], candidates: cfg.baseVote.candidates, mainR: 180 });
  const m = w.islands[0];
  assert.strictEqual(m.r, 180); assert.ok(m.land && m.land.flat && m.land.flat.r > 100, '村を建てられる平らな所');
  for (const c of cfg.baseVote.candidates) assert.ok(Math.hypot(c.x - m.land.flat.x, c.z - m.land.flat.z) < m.land.flat.r - 20, '拠点の候補は平らな所 ' + c.name);
  const st = JSON.parse(read0(path.join(ROOT, 'data', 'state.json'), 'utf8'));
  if ((st.day || 0) === 0) { const lw = STORE.readWorld(path.join(ROOT, 'data')); assert.ok(lw.islands[0].r >= 180, '始め直した島は大きい'); }
}); // 野菜畑（テスト。区画の段階・係・受け口の /play/farm・毎日の更新・直売所・町の 3D）

t('招待リンク：DM の「紹介 key」で招待した人が付き、人数で称号とごほうび', () => {
  const REF = require('../tools/referral');
  const DM = require('../tools/dm');
  const TT = require('../tools/titles');
  const P = require('../tools/people');
  assert.deepStrictEqual(REF.parseRef('住みたい 紹介 abc_1 りんご'), { ref: 'abc_1', rest: '住みたい りんご' });
  assert.strictEqual(REF.parseRef('住みたい 招待:xy').ref, 'xy');
  assert.strictEqual(REF.parseRef('住みたい').ref, null);
  const cfg = liveCfg();
  const S = { villagers: [] };
  const host = P.upsertVillager(S.villagers, { igId: '9100', username: 'host_a', joined: '2026-11-27', joinedDay: 0, source: 'comment' }, new Set());
  const id = (n) => String(n).repeat(32).slice(0, 32);
  const r = DM.dmJoins(S, [
    { id: id(1), igsid: '9101', username: 'guest_b', follows: true, text: `住みたい 紹介 ${host.key} りんご`, at: '2026-11-27T01:00:00Z' },
    { id: id(2), igsid: '9102', username: 'guest_c', follows: true, text: '住みたい 紹介 nobody', at: '2026-11-27T01:01:00Z' },
  ], { config: cfg, hidden: new Set(), date: '2026-11-27', day: 0 });
  const b = S.villagers.find((v) => v.name === 'guest_b'), c = S.villagers.find((v) => v.name === 'guest_c');
  assert.strictEqual(b.referredBy, host.key, '招待した人が付く');
  assert.strictEqual(b.profile.food, 'りんご', '紹介の印は好きな食べ物にまぎれない');
  assert.ok(!c.referredBy, 'いない人の key は付けない');
  assert.strictEqual((r.referred || []).length, 1);
  assert.strictEqual(REF.referralCount(S.villagers, host.key), 1);
  // もう住んでいる人が紹介つきで送っても、あとから付けない
  host.referredBy = undefined;
  assert.strictEqual(REF.setReferrer(S.villagers, host, host.key), null, '自分自身は付けない');
  // 称号とごほうび（持ち物に入る）
  const life = { [host.key]: { diary: [], inv: [], slots: 5 }, [b.key]: { diary: [] }, [c.key]: { diary: [] } };
  const got = TT.awardTitles({ config: cfg, villagers: S.villagers, life, history: [] }, { day: 1, date: 'x' }).filter((g) => g.title.auto === 'referrals');
  assert.deepStrictEqual(got.map((g) => g.title.id), ['ref_1']);
  assert.strictEqual(life[host.key].coin, cfg.titles.list.find((x) => x.id === 'ref_1').gift.coin, 'ごほうびの島コイン（L.coin）');
  assert.ok(/ごほうび/.test(life[host.key].diary[0].text));
  for (const t of cfg.titles.list.filter((x) => x.auto === 'referrals')) {
    for (const k of Object.keys(t.gift || {})) assert.ok(k === 'coin' || cfg.items[k], t.id + ' のごほうび ' + k);
    for (const o of t.only || []) assert.ok(cfg.coin.inviteOnly[o], t.id + ' の招待だけの品 ' + o); // 招待だけの着せ替え・インテリア（ガチャには出ない）
  }
});

at('交換所の「どれでも」：pick でえらんだ魚だけ出す・合計がちがえばだめ・受け口と同じ', async () => {
  const WS = await import(require('url').pathToFileURL(path.join(ROOT, 'js', 'workshop.js')).href);
  const cfg = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'config.json'), 'utf8'));
  const T = WS.wsCfg(cfg).trades.find((t) => t.give && t.give['@fish'] === 3 && !t.need);
  const mk = () => ({ slots: 9, inv: [{ item: 'fish_aji', n: 5 }, { item: 'fish_funa', n: 2 }, null, null, null, null, null, null, null], badges: {} });
  const cnt = (L, k) => L.inv.reduce((s, x) => s + (x && x.item === k ? x.n : 0), 0);
  let L = mk(); assert.ok(WS.applyOp(cfg, L, { t: 'trade', trade: T.id }).ok); assert.strictEqual(cnt(L, 'fish_aji'), 2); // えらばなければ多い物から
  L = mk(); assert.ok(WS.applyOp(cfg, L, { t: 'trade', trade: T.id, pick: { fish_aji: 1, fish_funa: 2 } }).ok);
  assert.strictEqual(cnt(L, 'fish_aji'), 4); assert.strictEqual(cnt(L, 'fish_funa'), 0);
  for (const pick of [{ fish_funa: 3 }, { fish_aji: 2 }, { log: 3 }, { fish_aji: 1.5 }, []]) { L = mk(); assert.ok(!WS.applyOp(cfg, L, { t: 'trade', trade: T.id, pick }).ok, JSON.stringify(pick)); assert.strictEqual(cnt(L, 'fish_aji'), 5); }
  const W = fs.readFileSync(path.join(ROOT, 'tools', 'webhook', 'worker.mjs'), 'utf8');
  assert.ok(W.includes('op.pick = Object.fromEntries'), '受け口が pick を通す');
  assert.ok(require(path.join(ROOT, 'tools', 'sync_workshop.js')).block(W) === require(path.join(ROOT, 'tools', 'sync_workshop.js')).block(fs.readFileSync(path.join(ROOT, 'js', 'workshop.js'), 'utf8')), '受け口の決まりが同じ');
});

at('管理者の画面：チート疑い（ふつうの画面から来ない頼みだけ・1 日 5 回まで・管理者だけ読める）・プレイ時間を送る決まり・木の育ち', async () => {
  const W = await import('../tools/webhook/worker.mjs');
  W._resetWriteCount();
  const kvm = new Map(), kv = { get: async (k) => (kvm.has(k) ? kvm.get(k) : null), put: async (k, v) => { kvm.set(k, v); }, delete: async (k) => { kvm.delete(k); }, list: async ({ prefix = '' } = {}) => ({ keys: [...kvm.keys()].filter((k) => k.startsWith(prefix)).map((name) => ({ name })), list_complete: true }) };
  const env = { TOWN_KV: kv, DM_QUEUE_TOKEN: 'secret-q-0123456789', SITE_ORIGIN: 'https://site.example' };
  const call = async (p, tok, body) => { const r = await W.playApi(new Request('https://w.example' + p, { method: body === undefined ? 'GET' : 'POST', headers: { Authorization: 'Bearer ' + tok, 'Content-Type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) }), env); return { status: r.status, j: await r.json().catch(() => ({})) }; };
  const tc = await W.issueMe(env, 'cheater'), ta = await W.issueMe(env, 'boss');
  assert.strictEqual((await call('/play/fish', tc, { item: 'fish_nope', cm: 999 })).status, 400);
  assert.strictEqual((await call('/me/settings', tc, { birthday: '02-30' })).status, 400, '入力のまちがいは数えない');
  assert.strictEqual((await call('/play/chore', tc, { kind: 'lava' })).status, 400);
  let s = JSON.parse(kvm.get('sus:cheater'));
  assert.strictEqual(s.n, 2); assert.deepStrictEqual(s.last.map((e) => e.error), ['bad kind', 'bad catch']);
  for (let i = 0; i < 6; i++) await call('/play/fish', tc, { item: 'fish_nope', cm: 1 });
  s = JSON.parse(kvm.get('sus:cheater'));
  assert.strictEqual(s.n, W.SUS_PER_DAY, '1 日 5 回まで（書き込みを使いすぎない）');
  assert.strictEqual((await call('/play/suspects', tc)).status, 403, 'ふつうの村人は読めない');
  kvm.set('staff:boss', JSON.stringify({ villager: { key: 'boss' } }));
  const r = await call('/play/suspects', ta);
  assert.strictEqual(r.status, 200); assert.deepStrictEqual(r.j.rows.map((x) => [x.v, x.n]), [['cheater', 5]]);
  const PT = await import('../js/playtime.js').catch(() => null);
  if (PT) for (const e of W.SUS_ERRORS) assert.ok(PT.SUS_LABEL[e], '画面に名前がある：' + e);
  // プレイ時間：ページを移っても秒でためる。30 分で送る・裏へ回る時は 5 分・3 時間ぶりなら 1 分から（前は 15 分ためないと送らず、記録が届かなかった）
  const MI = await import('../js/mine.js');
  const now = Date.now();
  assert.strictEqual(MI.ptPlan(59, 0, now), 0, '1 分に足りない');
  assert.strictEqual(MI.ptPlan(4 * 60, now - 60e3, now, true), 0, '少し前に送ったばかりで 5 分に足りない');
  assert.strictEqual(MI.ptPlan(5 * 60, now - 60e3, now, true), 5, '裏へ回る時は 5 分から');
  assert.strictEqual(MI.ptPlan(2 * 60, 0, now), 2, '3 時間ぶり（はじめて）なら 1 分から');
  assert.strictEqual(MI.ptPlan(95 * 60, now - 60e3, now), 30, '1 回に 30 分まで');
  // 木：切ってから 3 日で木になる（前は 6 日）
  const RS = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'config.json'), 'utf8')).respawn;
  assert.ok(RS.stumpDays + RS.saplingDays <= 3 && RS.stumpRotDays > RS.stumpDays, '木が早く生える');
  // 村人のページ：今日の 24 時間・寝る所・スキンの番号は出さない。管理者用の村人のページも開ける
  const VJ = fs.readFileSync(path.join(ROOT, 'js', 'villager.js'), 'utf8');
  assert.ok(!/きょうの 24 時間|ねる所|\['スキン'/.test(VJ), 'プロフィールの項目を減らした');
  assert.ok(/loadAllVillagers\(\)/.test(VJ), '一覧にいない人（管理者用の村人）も探す');
});

at('管理者用の村人：受け口の /staff/put に送る・/me で本人にだけ返す', async () => {
  const SF = require('../tools/staff');
  const { staff, life } = global.__staffForPush;
  let sent = null;
  const n = await SF.push({ villagers: [staff], life, workshop: null }, { env: { DM_QUEUE_URL: 'https://q.example', DM_QUEUE_TOKEN: 't' }, fetchFn: async (u, o) => { sent = { u, body: JSON.parse(o.body) }; return { ok: true }; } });
  assert.strictEqual(n, 1); assert.strictEqual(sent.u, 'https://q.example/staff/put'); assert.ok(sent.body.items[staff.key].life);
  const W = await import('../tools/webhook/worker.mjs');
  const kvm = new Map(), kv = { get: async (k) => (kvm.has(k) ? kvm.get(k) : null), put: async (k, v) => { kvm.set(k, v); }, delete: async (k) => { kvm.delete(k); }, list: async () => ({ keys: [], list_complete: true }) };
  const env = { TOWN_KV: kv, DM_QUEUE_TOKEN: 'secret-q-0123456789', SITE_ORIGIN: 'https://site.example' };
  const bad = await W.playApi(new Request('https://w.example/staff/put', { method: 'POST', headers: { Authorization: 'Bearer nope' }, body: JSON.stringify(sent.body) }), env);
  assert.strictEqual(bad.status, 403, '合言葉がないと置けない');
  const ok = await W.playApi(new Request('https://w.example/staff/put', { method: 'POST', headers: { Authorization: 'Bearer secret-q-0123456789' }, body: JSON.stringify(sent.body) }), env);
  assert.strictEqual((await ok.json()).put, 1);
  const tok = await W.issueMe(env, staff.key);
  const me = await (await W.playApi(new Request('https://w.example/me', { headers: { Authorization: 'Bearer ' + tok } }), env)).json();
  assert.strictEqual(me.villager, staff.key); assert.ok(me.staff && me.staff.villager.key === staff.key && me.staff.life, '本人の /me に入る');
  const tok2 = await W.issueMe(env, 'someone');
  const me2 = await (await W.playApi(new Request('https://w.example/me', { headers: { Authorization: 'Bearer ' + tok2 } }), env)).json();
  assert.ok(!me2.staff, 'ほかの人の /me には入らない');
});

at('テニス（テスト）：球の物理・ねらい・得点・コンピューター同士で試合が終わる・書き込みなし', async () => {
  const href = (p) => require('url').pathToFileURL(path.join(ROOT, p)).href;
  const TR = await import(href('js/tennis/rules.js'));
  const TM = await import(href('js/tennis/match.js'));
  // 重力で落ちて、はねる（はねた高さは前より低い）。トップスピンは同じ速さでも早く落ちる
  const flat = TR.trajectory(TR.newBall({ x: 0, y: 1, z: 9 }, { x: 0, y: 3, z: -14 }, { top: 0, side: 0 }), 4, 1 / 60, false);
  const top = TR.trajectory(TR.newBall({ x: 0, y: 1, z: 9 }, { x: 0, y: 3, z: -14 }, { top: 2, side: 0 }), 4, 1 / 60, false);
  assert.ok(flat.land && top.land && top.land.z > flat.land.z, 'トップスピンは手前に落ちる');
  // ねらった所に落ちる（空気抵抗・回転があっても）。ネットの上を通る
  for (const [tx, tz, sp] of [[2, -8, { top: 0.5, side: 0 }], [-3, -6, { top: 1.7, side: 0.8 }], [1, -2, { top: -1.4, side: 0 }]]) {
    const from = { x: -1, y: 1, z: 9 }, v = TR.solveShot(from, { x: tx, z: tz }, 1.2, sp, 0.25), tr = TR.trajectory(TR.newBall(from, v, sp), 4);
    assert.ok(tr.land && Math.abs(tr.land.x - tx) < 0.15 && Math.abs(tr.land.z - tz) < 0.15, `落ちる所 ${tx},${tz} → ${tr.land && tr.land.x.toFixed(2)},${tr.land && tr.land.z.toFixed(2)}`);
    assert.ok(!tr.net, 'ネットに当たらない');
  }
  // ネットに当たる低い球
  const low = TR.trajectory(TR.newBall({ x: 0, y: 0.4, z: 6 }, { x: 0, y: 0.5, z: -16 }), 3);
  assert.ok(low.net, '低い球はネット');
  // 打つ合い方：まん中がジャスト、早い・遅いで左右にずれる
  assert.strictEqual(TR.timingOf(0.5).word, 'just'); assert.strictEqual(TR.timingOf(0.9).word, 'early'); assert.strictEqual(TR.timingOf(0.12).word, 'late');
  const e = TR.planHit({ side: 0, from: { x: 0, y: 1, z: 9 }, off: 0.9, rand: () => 0.5 }), l = TR.planHit({ side: 0, from: { x: 0, y: 1, z: 9 }, off: -0.9, rand: () => 0.5 });
  assert.ok(e.target.x < l.target.x && !e.just && e.power < 1, '早いと左・遅いと右、どちらも弱い');
  // 得点：15・30・40・デュース・アドバンテージ・ゲーム、3 ゲーム先取
  const sc = TR.newScore(0, 3);
  for (let i = 0; i < 3; i++) { TR.addPoint(sc, 0); TR.addPoint(sc, 1); }
  assert.strictEqual(TR.pointText(sc).call, 'デュース');
  TR.addPoint(sc, 0); assert.deepStrictEqual(TR.pointText(sc).each, ['AD', '40']);
  TR.addPoint(sc, 1); assert.strictEqual(TR.pointText(sc).call, 'デュース');
  TR.addPoint(sc, 0); const g = TR.addPoint(sc, 0); assert.strictEqual(g.game, 0); assert.deepStrictEqual(sc.games, [1, 0]); assert.strictEqual(sc.server, 1, 'ゲームごとにサーブ交代');
  // サーブの箱：手前の人のデュースサイドは、相手の左（x<0）の箱
  const bx = TR.serveBox(0, true); assert.ok(bx.fromX > 0 && bx.x1 <= 0 && TR.inServeBox(bx, -2, -3) && !TR.inServeBox(bx, 2, -3) && !TR.inServeBox(bx, -2, -6));
  // コンピューター同士で 1 セット終わる（入力の形は自分・ネットの相手と同じ）。打ち合いが続く
  for (const lv of TR.LEVEL_KEYS) {
    const M = TM.makeMatch({ seed: 11 }), A = TM.makeNpc('hard', 3), B = TM.makeNpc(lv, 5);
    let n = 0, hits = 0;
    while (M.phase !== 'over' && n++ < 60 * 60 * 40) { M.step(1 / 60, [A.read(M, 0), B.read(M, 1)]); hits += M.events.filter((x) => x.type === 'hit').length; }
    assert.strictEqual(M.phase, 'over', lv + ' で試合が終わる'); assert.ok(M.score.done && M.score.games.includes(3));
    assert.ok(hits > 30 && M.stats.rallyMax >= 3, lv + ' で打ち合いになる');
  }
  // 受け口・KV・D1・data/ に書かない（記録は localStorage だけ）。走る向き＝体の向き
  const src = ['rules.js', 'match.js', 'game.js', 'sfx.js'].map((f) => fs.readFileSync(path.join(ROOT, 'js', 'tennis', f), 'utf8')).join('\n');
  assert.ok(!/fetch\(\s*[^)]*(apiUrl|api\(|\/play\/|workers\.dev)/.test(src) && !/from '\.\.\/mine\.js'|from '\.\.\/play\/store\.js'/.test(src), '受け口・記録の仕組みを使わない');
  assert.ok(/p\.x \+= Math\.sin\(p\.yaw\) \* sp \* dt; p\.z \+= Math\.cos\(p\.yaw\) \* sp \* dt;/.test(src), '体の向きにだけ進む（横歩き・後ろ歩きしない）');
  const m = fs.readFileSync(path.join(ROOT, 'js', 'play', 'main.js'), 'utf8');
  assert.ok(!/tennisOn/.test(m) && /'exch', 'skill', [^\n]*'tennis', \.\.\.\(advOn \? \['dungeon'\] : \[\]\)/.test(m), 'テニスはみんなに出す（冒険のタイルは config.adventure.on の時だけ）');
  assert.ok(/const staffTry = !!\(W\.me && W\.me\.staff\) \|\| \(tnLocal && /.test(m) && /const gearNew = staffTry \|\| /.test(m) && /if \(advOn && !guest && lvT >= \(advCfg\.classLv \|\| 5\)/.test(m) && /const tidyOn = bagStaff && /.test(m), '新しい装備・整理は管理者だけのまま（クラスの知らせは冒険と同じ旗）');
  assert.ok(/if \(on && guest\) \{ tnEl\.innerHTML = [^\n]*ログインすると遊べる/.test(m) && /W\.mode === 'live' && W\.me && !guest \? \(p, b\) => api/.test(m), 'ログインしていない人には案内・ログインした村人は対戦もできる');
  assert.ok(/who\.style\.position = on \? 'static' : ''/.test(m), 'テニスの間は名前の行を上に固定しない（得点板を隠さない）');
  { const tj = fs.readFileSync(path.join(ROOT, 'js', 'town.js'), 'utf8'), ad = fs.readFileSync(path.join(ROOT, 'js', 'arcadedoor.js'), 'utf8'); assert.ok(!/tnOn/.test(tj) && /goTennis\(townSay\)/.test(tj) && /goTennis\(say\) \{[\s\S]{0,120}!W\.villager\) \{ if \(say\) say\('ログインすると遊べる'\)/.test(ad), '町のコートはだれでも押せる（ログインしていない人には一言）'); }
  assert.ok(!/config\.tennis/.test(m), '設定だけでみんなに出さない');
  const th = fs.readFileSync(path.join(ROOT, 'tennis_test.html'), 'utf8');
  assert.ok(/W\.me && W\.me\.staff/.test(th) && /play\?tab=tennis/.test(th), 'テニス単体ページは管理者と手元だけ（みんなは遊ぶから）');
  assert.ok(!/"tennis"/.test(fs.readFileSync(path.join(ROOT, 'data', 'config.json'), 'utf8')), '本番の config にはまだ入れない');
});

at('テニスの対戦（ためし）：打つ側が決める（自分の操作は遅れ 0）・受ける側が点を決めて番号で合わせる・球がワープしない・コード 5 字・受け口は合図だけ（待つ POST・TURN の鍵は secret）・管理者だけ・スキルなし', async () => {
  const href = (p) => require('url').pathToFileURL(path.join(ROOT, p)).href;
  const TM = await import(href('js/tennis/match.js'));
  const N = await import(href('js/tennis/net.js'));
  assert.ok(N.CODE_LEN === 5 && !/[0O1I]/.test(N.CODE_CHARS), 'コードは 5 字・まぎらわしい字なし');
  assert.strictEqual(N.normCode('ab-c2d9z'), 'ABC2D'); assert.ok(N.okCode('ABC2D') && !N.okCode('ABC0D') && !N.okCode('ABC2'));
  // 2 台（どちらも自分が手前）を遅れでつなぐ（同じ Wi-Fi 相当 20〜80ms と 150ms。速い道は 2% 落ちる）。どちらもコンピューターが打つ
  for (const [l0, l1] of [[20, 80], [150, 150]]) {
    let rs = 7; const rnd = () => { rs = (rs * 9301 + 49297) % 233280; return rs / 233280; };
    let wall = 0; const STEP = 1 / 60;
    const A = TM.makeMatch({ seed: 3, firstServer: 0, easy: [true, true], online: true }), B = TM.makeMatch({ seed: 4, firstServer: 1, easy: [true, true], online: true });
    const q = [[], []], lastR = [0, 0]; let bytes = 0;
    const pipe = (i) => (m, sure) => { const s = JSON.stringify(m); bytes += s.length; let at = wall + (l0 + rnd() * (l1 - l0)) / 1000; if (sure) { at = Math.max(at, lastR[i]); lastR[i] = at; } else if (rnd() < 0.02) return; q[i].push({ at, m: JSON.parse(s) }); };
    const Ms = [A, B], S = [N.peerSync(A, pipe(0), () => wall), N.peerSync(B, pipe(1), () => wall)], np = [TM.makeNpc('normal', 5), TM.makeNpc('hard', 9)], vis = [N.makeVis(), N.makeVis()];
    let f = 0, maxStep = 0; const prev = [null, null];
    while (!(A.phase === 'over' && B.phase === 'over') && f++ < 60 * 60 * 60) {
      wall += STEP;
      for (let i = 0; i < 2; i++) { const inc = q[1 - i]; inc.sort((x, y) => x.at - y.at); while (inc.length && inc[0].at <= wall) S[i].recv(inc.shift().m); }
      for (let i = 0; i < 2; i++) {
        const M = Ms[i]; M.step(STEP, [np[i].read(M, 0), {}]); S[i].after(M.events); S[i].tick(STEP);
        const p = vis[i](M, M.ball.p, wall, true), on = M.live && !M.held && M.phase === 'rally';
        if (on && prev[i]) maxStep = Math.max(maxStep, Math.hypot(p.x - prev[i].x, p.y - prev[i].y, p.z - prev[i].z));
        prev[i] = on ? { ...p } : null;
      }
    }
    assert.ok(A.phase === 'over' && B.phase === 'over', `2 台とも試合が終わる（${l0}〜${l1}ms）`);
    assert.deepStrictEqual(A.score.games, [B.score.games[1], B.score.games[0]], '点数が同じ（向きは逆）');
    assert.strictEqual(S[0].fixes + S[1].fixes, 0, '点数の合わせ直しはいらない（受ける側だけが決める）');
    assert.ok(A.stats.rallyMax >= 3 && B.stats.rallyMax >= 3, '打ち合いになる');
    assert.ok(maxStep < 1.5, 'どちらの画面でも球は 1 コマで大きく飛ばない（ワープしない）：' + maxStep.toFixed(2));
    assert.ok(bytes / (f / 60) < 6000, '1 秒に送る量は少ない：' + Math.round(bytes / (f / 60)));
  }
  // 画面の JS も文法の誤りがない（テストで import しない game.js も）
  for (const fn of ['game.js', 'net.js', 'match.js', 'rules.js', 'sfx.js']) { const tmp = path.join(require('os').tmpdir(), 'tn_chk_' + fn.replace('.js', '.mjs')); fs.copyFileSync(path.join(ROOT, 'js', 'tennis', fn), tmp); const r = require('child_process').spawnSync(process.execPath, ['--check', tmp], { encoding: 'utf8' }); assert.strictEqual(r.status, 0, fn + ' の文法：' + (r.stderr || '').slice(0, 300)); }
  // テニスのモジュールが全部読み込める：import の名前が相手の export にある（名前の食い違いは本番で画面が開かない）
  { const exportsOf = (f) => { const s = fs.readFileSync(f, 'utf8'), n = new Set(); for (const m of s.matchAll(/export\s+(?:async\s+)?(?:function\*?|const|let|var|class)\s+([A-Za-z_$][\w$]*)/g)) n.add(m[1]); for (const m of s.matchAll(/export\s*\{([^}]*)\}/g)) for (const p of m[1].split(',')) { const x = p.trim().split(/\s+as\s+/).pop().trim(); if (x) n.add(x); } return n; };
    for (const f of ['js/tennis/game.js', 'js/tennis/net.js', 'js/tennis/match.js', 'js/tennis/rules.js', 'js/tennis/sfx.js']) { const s = fs.readFileSync(path.join(ROOT, f), 'utf8');
      for (const m of s.matchAll(/import\s*\{([^}]*)\}\s*from\s*['"](\.[^'"]+)['"]/g)) { const tgt = path.join(ROOT, path.dirname(f), m[2]); assert.ok(fs.existsSync(tgt), f + ' の読み込み先がある：' + m[2]); const ex = exportsOf(tgt);
        for (const p of m[1].split(',')) { const x = p.trim().split(/\s+as\s+/)[0].trim(); if (x) assert.ok(ex.has(x), `${f} の import { ${x} } が ${m[2]} にある`); } } }
    const gx = exportsOf(path.join(ROOT, 'js/tennis/game.js')); assert.ok(gx.has('openTennis') && /m\.openTennis\(/.test(fs.readFileSync(path.join(ROOT, 'js/play/main.js'), 'utf8')) && /\{ openTennis \} = await import\('\.\/js\/tennis\/game\.js'\)/.test(fs.readFileSync(path.join(ROOT, 'tennis_test.html'), 'utf8')), 'play と tennis_test.html から openTennis を読める'); }
  // 点は番号つき：同じ点は 2 回入れない
  { const C = TM.makeMatch({ seed: 1, online: true }); const m = { k: 'pt', n: 1, w: 0, r: 'アウト', sc: { g: [0, 0], p: [1, 0], sv: 0 } };
    N.applyMsg(C, m); C.setupServe(); N.applyMsg(C, m); assert.deepStrictEqual(C.score.pts, [0, 1], '同じ番号の点は 1 回だけ'); }
  // とびつき（届く遠さの少し外）・すくい（はねた直後の低い球）：返る球はゆるい。イン／アウトは、はねるまで出さない
  const TR = await import(href('js/tennis/rules.js'));
  assert.ok(TR.DIVE.extra > 0.5 && TR.DIVE.low < 0.12 && TR.SHOTS.dive && TR.SHOTS.pick, 'とびつき・すくいがある');
  const dv = TR.planHit({ side: 0, from: { x: 3.5, y: 0.8, z: 8 }, kind: 'dive', skill: false, rand: () => 0.5 }), nm = TR.planHit({ side: 0, from: { x: 3.5, y: 0.8, z: 8 }, kind: 'normal', skill: false, rand: () => 0.5 });
  assert.ok(Math.hypot(dv.v.x, dv.v.z) < Math.hypot(nm.v.x, nm.v.z) * 0.8 && Math.abs(dv.target.x) < 1 && Math.abs(dv.target.z) < 6, 'とびつきの球はゆるく、まん中・浅めへ');
  { const D = TM.makeMatch({ seed: 2, firstServer: 1, easy: [true, true] }), nd = TM.makeNpc('hard', 3); let dives = 0;
    for (let k = 0; k < 60 * 60 * 3 && D.phase !== 'over'; k++) { const me = D.players[0], b = D.ball.p; const near = D.live && D.lastHitter === 1 && Math.hypot(b.x - me.x, b.z - me.z) < 3.2 && !me.swing;
      D.step(1 / 60, [{ swing: near }, nd.read(D, 1)]); for (const e of D.events) if (e.type === 'hit' && e.kind === 'dive') dives++; }
    assert.ok(dives > 0, '少し遠い球は振れば飛びついて打てる'); }
  const ms = fs.readFileSync(path.join(ROOT, 'js/tennis/match.js'), 'utf8'), gs2 = fs.readFileSync(path.join(ROOT, 'js/tennis/game.js'), 'utf8');
  assert.ok(!/M\.pred\.in\b/.test(ms + gs2) && /markX\.visible = false/.test(gs2) && /st\.letGo = false/.test(ms) && !/G\.plan\.out/.test(gs2), '落ちる前の印・相手の見送り・自分の自動走りでアウトをばらさない');
  // サーブ：トスのあと k コマ目にタップ（60 コマ/秒）。トス直後の早押し・連打は PERFECT にならない。落ちてくる打ち頃の瞬間だけ
  { const serveAt = (k) => { const S = TM.makeMatch({ seed: 3, firstServer: 0 }); S.step(1 / 60, [{ swing: true }, {}]); for (let i = 1; i <= 120; i++) { S.step(1 / 60, [i === k || (k < 0 && i <= 30) ? { swing: true } : {}, {}]); const h = S.events.find((e) => e.type === 'hit' && e.serve); if (h) return h; } return null; };
    const g = []; for (let k = 1; k <= 52; k++) { const h = serveAt(k); g.push(h ? h.grade : 'none'); }
    const early = g.slice(0, 18), pf = g.map((x, i) => (x === 'perfect' ? i + 1 : 0)).filter(Boolean);
    assert.ok(!early.includes('perfect') && serveAt(-1).grade !== 'perfect' && serveAt(-1).timing === 'early', 'トス直後の早押し・連打は PERFECT にならない（はやい）');
    assert.ok(pf.length >= 2 && pf.length <= 5 && pf.every((k) => k >= 26 && k <= 34) && pf[pf.length - 1] - pf[0] === pf.length - 1, '落ちてくる打ち頃の瞬間だけ PERFECT（60 コマで 2〜5 コマ）：' + pf.join(','));
    assert.ok(TR.SERVE_PERFECT <= 0.08 && TR.serveGrade(0.99) !== 'perfect', 'サーブの PERFECT は高さの幅で決める');
    // カット（スライス）：PERFECT の球はネット寄りに落ちる
    const land = (off) => { const p = TR.planHit({ side: 0, from: { x: 1, y: 0.9, z: 11 }, off, kind: 'slice', skill: false, rand: () => 0.5 }), tr = TR.trajectory(TR.newBall({ x: 1, y: 0.9, z: 11 }, p.v, p.spin), 4, 1 / 120, true), b = tr.pts.find((q) => q.bounces === 1); return { g: p.grade, z: b ? b.z : null }; };
    const lp = land(0), lg = land(0.3);
    assert.ok(lp.g === 'perfect' && lg.g === 'good' && lp.z != null && lg.z != null && lp.z < 0 && lp.z > -4.4 && Math.abs(lp.z) < Math.abs(lg.z) - 0.8, 'PERFECT のカットはネット寄り：' + lp.z.toFixed(2) + ' / ' + lg.z.toFixed(2));
    // ロブとスライスの差：PERFECT のロブはベースライン近く・スライスはネットすれすれ。さらに真ん中（sweet・表示は同じ PERFECT）はもっと奥／手前で少し速い
    const fall = (kind, off, from = { x: 1, y: 0.9, z: 11 }) => { const p = TR.planHit({ side: 0, from, off, kind, skill: false, rand: () => 0.5 }), tr = TR.trajectory(TR.newBall(from, p.v, p.spin), 5, 1 / 120, true), b = tr.pts.find((q) => q.bounces === 1); return { g: p.grade, sw: p.sweet, z: b ? -b.z : null, net: !!tr.net, v: Math.hypot(p.v.x, p.v.y, p.v.z) }; };
    for (const fr of [{ x: 1, y: 0.9, z: 11 }, { x: -2, y: 1.1, z: 8 }, { x: 0.5, y: 0.6, z: 10.5 }]) {
      const ls = fall('lob', 0, fr), lp2 = fall('lob', 0.12, fr), lg2 = fall('lob', 0.3, fr), ss = fall('slice', 0, fr), sp2 = fall('slice', 0.12, fr), sg = fall('slice', 0.3, fr);
      assert.ok(ls.g === 'perfect' && ls.sw && lp2.g === 'perfect' && !lp2.sw && ss.sw && !sp2.sw, '真ん中は sweet（表示は PERFECT のまま）');
      assert.ok([ls, lp2, lg2, ss, sp2, sg].every((x) => x.z != null && !x.net && x.z > 0 && x.z <= TR.COURT.halfL), 'どれもネットをこえてコートに入る');
      assert.ok(ls.z > lp2.z + 0.25 && lp2.z > 8.9 && lp2.z > lg2.z + 0.6, 'PERFECT のロブはベースライン近く・真ん中はさらに奥：' + [ls.z, lp2.z, lg2.z].map((x) => x.toFixed(2)));
      assert.ok(ss.z < sp2.z - 0.25 && sp2.z < 2.6 && sp2.z < sg.z - 2, 'PERFECT のスライスはネットすれすれ・真ん中はさらに手前：' + [ss.z, sp2.z, sg.z].map((x) => x.toFixed(2)));
      assert.ok(fall('normal', 0, fr).v > fall('normal', 0.12, fr).v + 0.4, '真ん中は少し速い');
    }
    // ひっさつスマッシュ：ラリー中の時間でたまる（15 秒で満タン・サーブ前の待ちではたまらない・点が入ったら 0 から）→ 満タンの知らせ → 押すと次の 1 球が速く奥の隅へ（入る）
    { const S = TM.makeMatch({ seed: 4 }), p0 = S.players[0], p1 = S.players[1]; for (let i = 0; i < 600; i++) S.step(1 / 60, [{}, {}]); assert.strictEqual(p0.charge, 0, 'サーブ前の待ちではたまらない');
      assert.strictEqual(TR.SMASH.secs, 15);
      let full = 0, rt = 0, reset = 0; const A = TM.makeNpc('hard', 2), B = TM.makeNpc('hard', 9);
      for (let i = 0; i < 60 * 600 && !full; i++) { const a = A.read(S, 0), b = B.read(S, 1); a.skill = false; b.skill = false; const inR = S.phase === 'rally' && S.live; S.step(1 / 60, [a, b]); if (inR) rt += 1 / 60;
        if (S.events.some((e) => e.type === 'point')) { if (p0.charge === 0 && p1.charge === 0) reset++; else reset = -1e9; rt = 0; }
        if (S.events.some((e) => e.type === 'full' && e.side === 0)) full = rt; }
      assert.ok(full > 14.9 && full < 15.1 && p0.charge === 1 && p1.charge === 1 && reset >= 0, `ラリーが 15 秒続くと満タン（${full.toFixed(2)} 秒・両方とも）`);
      let sk = null; for (let i = 0; i < 60 * 60 && !sk; i++) { const a = A.read(S, 0), b = B.read(S, 1); a.skill = true; b.skill = false; S.step(1 / 60, [a, b]); sk = S.events.find((e) => e.type === 'hit' && e.side === 0 && e.skill) || null; }
      assert.ok(sk && sk.kind === 'smash' && p0.charge === 0 && !p0.armed && Math.hypot(sk.ball.v.x, sk.ball.v.y, sk.ball.v.z) > 22, '押すと次の 1 球がひっさつスマッシュ（速い）・たまりは 0 に');
      let pt = false; for (let i = 0; i < 60 * 60 && !pt; i++) { const a = A.read(S, 0), b = B.read(S, 1); a.skill = false; b.skill = false; S.step(1 / 60, [a, b]); pt = S.events.some((e) => e.type === 'point'); }
      assert.ok(pt && p0.charge === 0 && p1.charge === 0 && !p1.armed, '点が入ると、両方とも 0 から（満タンだった相手も）');
      for (const from of [{ x: 1, y: 0.9, z: 9 }, { x: -2, y: 1.4, z: 11 }, { x: 0, y: 2.6, z: 5 }, { x: 3, y: 0.7, z: 10.5 }]) { const p = TR.planHit({ side: 0, from, off: 0.5, kind: 'smash', skill: true, opp: { x: 1, z: -9 }, rand: () => 0.5 }), tr = TR.trajectory(TR.newBall(from, p.v, p.spin), 5, 1 / 120, true), b = tr.pts.find((q) => q.bounces === 1); assert.ok(b && !tr.net && b.z < -7.5 && b.x < -2.5 && Math.abs(b.x) < TR.COURT.halfW, 'ひっさつスマッシュは相手のいない奥の隅に入る（合い方でずれない）'); } }
    // コンピューター同士：スマッシュは決まりやすいが、返される時もある（ラリーが長引きすぎない）
    { let sm = 0, won = 0, ret = 0, pts = 0; for (let seed = 1; seed <= 2; seed++) { const S = TM.makeMatch({ seed: seed * 7 }), A = TM.makeNpc('hard', seed), B = TM.makeNpc('hard', seed + 50); let pend = null, smr = null;
        for (let n = 0; S.phase !== 'over' && n < 60 * 60 * 20; n++) { S.step(1 / 60, [A.read(S, 0), B.read(S, 1)]); for (const e of S.events) { if (e.type === 'hit') { if (pend != null && e.side !== pend) ret++; pend = null; if (e.skill) { sm++; pend = e.side; smr = e.side; } } if (e.type === 'point') { pts++; if (smr != null && e.winner === smr) won++; pend = null; smr = null; } } } }
      assert.ok(sm >= 10 && won / sm > 0.5 && ret / sm > 0.05, `スマッシュ ${sm} 本・その点を取った ${won}・打ち返された ${ret}`); }
    // オンライン：ひっさつスマッシュの印（sk）を送り、相手の画面でも同じ演出（球は届いた形のまま）
    { const A2 = TM.makeMatch({ seed: 1, online: true }), B2 = TM.makeMatch({ seed: 1, online: true });
      const m = N.outMsg({ type: 'hit', side: 0, kind: 'smash', skill: true, timing: 'just', grade: 'perfect', power: 1.3, ball: TR.newBall({ x: 1, y: 1, z: 9 }, { x: 0, y: 1, z: -28 }) }, A2);
      N.applyMsg(B2, JSON.parse(JSON.stringify(m)), 0); const h = B2.events.find((e) => e.type === 'hit');
      assert.ok(m.sk === 1 && h && h.side === 1 && h.kind === 'smash' && h.skill === true && B2.lastShot.skill, '相手の画面でもひっさつスマッシュ');
      const m2 = N.outMsg({ type: 'hit', side: 0, kind: 'normal', skill: false, ball: TR.newBall({ x: 1, y: 1, z: 9 }, { x: 0, y: 1, z: -20 }) }, A2); assert.ok(!('sk' in m2), 'ふつうの球には付けない'); }
    assert.ok(/tn-myrec/.test(gs2) && /自分の記録：\$\{m\.g \|\| 0\}試合 \$\{m\.w \|\| 0\}勝 \$\{\(m\.g \|\| 0\) - \(m\.w \|\| 0\)\}敗・レート \$\{m\.r\}/.test(gs2) && /myRk = null;/.test(gs2), 'メニューに自分の記録（試合・勝ち・負け・レート）を 1 行。試合のあとは読み直す'); }
  // 受け口：管理者だけ・コード・ランダム・取りこぼさない・ちがう印は通さない・点数は書かない
  const W = await import(href('tools/webhook/worker.mjs'));
  W._resetSiteConfig(); W._resetWriteCount(); W._resetPlayTable();
  const rows = new Map();
  const db = { prepare: (sql) => { let a = []; const st = { bind: (...x) => { a = x; return st; },
    first: async () => { const r = rows.get(a[0]); return r ? { v: r.v, exp: r.exp } : null; },
    all: async () => ({ results: [...rows.entries()].filter(([k]) => k >= a[0] && k < a[1]).map(([k, r]) => ({ k, v: r.v, exp: r.exp })) }),
    run: async () => { if (/^CREATE TABLE/.test(sql)) return { meta: {} }; if (/^INSERT INTO play/.test(sql)) { rows.set(a[0], { v: a[1], exp: a[2], at: a[3] }); return { meta: { changes: 1 } }; } throw new Error('知らない文 ' + sql); } }; return st; } };
  const env = { PLAY_DB: db, STORE_MODE: 'd1', SITE_ORIGIN: 'https://isle.example' };
  const realFetch = globalThis.fetch; globalThis.fetch = async () => new Response('{}', { status: 404 });
  try {
    const now = Date.parse('2026-12-11T03:00:00Z');
    const kv = await W.kvOf(env, now);
    for (const k of ['alice', 'bob']) await kv.put('staff:' + k, JSON.stringify({ villager: { key: k } }));
    const tA = await W.issueMe(env, 'alice', now), tB = await W.issueMe(env, 'bob', now), tC = await W.issueMe(env, 'carol', now);
    const call = async (p, tok, b, t = now) => { const r = await W.tennisApi(new Request('https://w.example' + p, { method: 'POST', headers: { ...(tok ? { Authorization: 'Bearer ' + tok } : {}), 'Content-Type': 'application/json' }, body: JSON.stringify(b) }), env, t); return { s: r.status, j: await r.json() }; };
    { // 管理者でない村人どうし：作れる・入れる・自分の部屋には別の席でも入れない・同じ人のやめる 2 回目は書かない
      const tD = await W.issueMe(env, 'dave', now), mC = await call('/tennis/make', tC, { mode: 'friend', seat: 'c1' }), jD = await call('/tennis/join', tD, { code: mC.j.code, seat: 'd1' });
      assert.ok(mC.s === 200 && jD.s === 200 && jD.j.side === 1, '管理者でない村人も対戦できる');
      assert.strictEqual((await call('/tennis/join', tC, { code: mC.j.code, seat: 'c2' })).j.error, 'self', '同じ村人どうしは対戦にならない');
      assert.strictEqual((await call('/tennis/rp', tC, { v: 'alice' })).s, 403, '預けた記録は管理者だけのまま');
      await call('/tennis/leave', null, { code: mC.j.code, side: 0, tok: mC.j.tok }); const r0 = rows.get('tn:' + mC.j.code).at, e0 = rows.get('tn:' + mC.j.code).v; await call('/tennis/leave', null, { code: mC.j.code, side: 0, tok: mC.j.tok }, now + 5000); assert.ok(rows.get('tn:' + mC.j.code).at === r0 && rows.get('tn:' + mC.j.code).v === e0, 'やめるの 2 回目は書かない');
      const keep = rows.get('tnrank'); await kv.put('tnrank', JSON.stringify({ u: { _winter0203: [1200, 3, 3], carol: [1010, 1, 1] }, pd: {}, done: [] })); W._resetTennisMem();
      const rC = (await call('/tennis/rank', tC, {})).j, rA = (await call('/tennis/rank', tA, {})).j; assert.ok(rC.top.length === 1 && rC.me.rk === 1 && !JSON.stringify(rC).includes('admin') && rA.top.length === 2 && rA.top[0].nm === 'admin', '管理者の行は、管理者にだけ見せる');
      if (keep) rows.set('tnrank', keep); else rows.delete('tnrank'); rows.delete('tn:' + mC.j.code); W._resetTennisMem(); }
    assert.strictEqual((await call('/tennis/make', null, { mode: 'friend' })).s, 401);
    // 1 試合（フレンド）：書き込みは約 4 回・呼び出しは約 5 回。待つ間は書かない
    let ins = 0, calls = 0; { const s0 = rows.set.bind(rows); rows.set = (k, v) => { if (/^tn/.test(k)) ins++; return s0(k, v); }; }
    const tc = (...a) => { calls++; return call(...a); };
    const mk = await tc('/tennis/make', tA, { mode: 'friend', look: { skin: 7 }, seat: 'hosta1' });
    assert.ok(mk.s === 200 && N.okCode(mk.j.code) && mk.j.side === 0 && mk.j.tok, 'コードが出る');
    assert.strictEqual((await call('/tennis/join', tB, { code: 'ZZZZZ' })).s, 404, 'ない部屋');
    const c = mk.j.code;
    const jn = await tc('/tennis/join', tB, { code: c, look: { skin: 9 }, seat: 'guestb1' });
    assert.ok(jn.s === 200 && jn.j.side === 1 && jn.j.peerLook.skin === 7 && jn.j.tok !== mk.j.tok, '入れる・相手の見た目');
    assert.strictEqual(ins, 1, '作る時は部屋の 1 回だけ・入るだけでは書かない');
    const t2 = Date.now(); let g = await call('/tennis/sync', null, { proto: 2, code: c, side: 0, tok: mk.j.tok, seat: 'hosta1', wait: 1200 }, now + 100);
    assert.ok(g.s === 200 && !g.j.peer.sdp && Date.now() - t2 >= 900 && ins === 1, '無ければ少し待ってから返る（待つ間は書かない＝生きている書き込みはしない）');
    g = await tc('/tennis/sync', null, { proto: 2, code: c, side: 1, gv: jn.j.gv, tok: jn.j.tok, seat: 'guestb1', look: { skin: 9 }, sdp: 'v=0' + 'x'.repeat(3000) }, now + 200);
    assert.ok(g.s === 200 && !g.j.peer.sdp, 'ゲストが offer（大きくても通る）を置く＝席を取る');
    assert.strictEqual((await call('/tennis/join', tA, { code: c, seat: 'zz' })).s, 409, '3 人目は入れない');
    assert.strictEqual((await call('/tennis/sync', null, { proto: 2, code: c, side: 1, gv: jn.j.gv, tok: jn.j.tok, seat: 'other9', sdp: 'v=0y' })).s, 409, '別の席からは席を取れない');
    const t1 = Date.now(); g = await tc('/tennis/sync', null, { proto: 2, code: c, side: 0, tok: mk.j.tok, seat: 'hosta1', wait: 25000 }, now + 300);
    assert.ok(g.j.peer.sdp.length > 3000 && g.j.peer.look.skin === 9 && Date.now() - t1 < 900, '届いている offer はすぐ受け取れる・ゲストの見た目');
    await tc('/tennis/sync', null, { proto: 2, code: c, side: 0, tok: mk.j.tok, seat: 'hosta1', sdp: 'v=0ans' }, now + 400);
    g = await tc('/tennis/sync', null, { proto: 2, code: c, side: 1, gv: jn.j.gv, tok: jn.j.tok, seat: 'guestb1', wait: 25000 }, now + 500); // 本物は offer と同じ呼び出しで待つので、ここは 1 回少ない
    assert.strictEqual(g.j.peer.sdp, 'v=0ans', 'answer が届く');
    assert.strictEqual((await call('/tennis/start', null, { proto: 2, code: c, side: 1, gv: jn.j.gv, tok: jn.j.tok })).s, 400, '始めの数はホストから');
    assert.ok(!rows.has('tnst') || !JSON.parse(rows.get('tnst').v).u.alice, 'つながるまでは数えない（offer では数えない）');
    assert.strictEqual((await tc('/tennis/start', null, { proto: 2, code: c, side: 0, tok: mk.j.tok }, now + 550)).s, 200);
    await call('/tennis/start', null, { proto: 2, code: c, side: 0, tok: mk.j.tok }, now + 560);
    { const d1 = JSON.parse(rows.get('tnst').v); assert.ok(d1.n === 1 && d1.d === '2026-12-11' && JSON.stringify(d1.u.alice) === JSON.stringify([4, now + 550]) && d1.u.bob[0] === 4, '試合が始まった時に 2 人のスタミナを 1 回だけ減らす（残り＋最後に数えた時刻の 1 行）'); }
    assert.ok(ins <= 4 && calls - 1 <= 6, `1 試合の書き込みは 4 回・呼び出しは 6 回（書き込み ${ins}・呼び出し ${calls - 1}）`);
    { // ランキング：ホストは印だけ（書かない）→ ゲストが印＋自分の結果 → 合えば 2 人分を 1 回で書く
      const hb = { proto: 2, code: c, side: 0, tok: mk.j.tok }, gb = { proto: 2, code: c, side: 1, gv: jn.j.gv, tok: jn.j.tok }, sc = { w: 0, g: [3, 1], p: [0, 0] };
      assert.strictEqual(W.tnElo(1000, 1000, 1), 16); assert.ok(W.tnFast(16, 60e3) === 7 && W.tnFast(16, 1) === 8 && W.tnFast(16, 480e3) === 0 && W.tnFast(16, 900e3) === 0 && W.tnFast(16, NaN) === 0 && W.tnFast(40, 1) === 20, '早勝ちは早いほど多く・上限は上がり分の 50%'); assert.ok(W.tnElo(1000, 1400, 1) > 25 && W.tnElo(1400, 1000, 1) < 6, '強い相手に勝つほど多く上がる');
      assert.strictEqual((await call('/tennis/result', null, { ...hb, ...sc }, now + 30e3)).j.error, 'short', '1 分たたない結果は数えない');
      assert.strictEqual((await call('/tennis/result', null, { ...hb, w: 0, g: [3, 3], p: [0, 0] }, now + 300e3)).s, 400, 'ありえない点数');
      rows.set('tnrank', { v: JSON.stringify({ u: { x1: [1200, 9, 9], x2: [1100, 9, 9], bob: [1010, 3, 2] } }) });
      await kv.put('tnrp:bob:0', JSON.stringify({ at: 1, n: 1, z: 'AAAA' }));
      const i0 = ins, h = await call('/tennis/result', null, { ...hb, ...sc }, now + 300e3);
      assert.ok(h.s === 200 && typeof h.j.rc === 'string' && ins === i0, 'ホストには印だけ返す（書かない）');
      assert.strictEqual((await call('/tennis/result', null, { ...gb, ...sc, rc: 'f'.repeat(32) }, now + 301e3)).s, 409, '印がちがう');
      assert.strictEqual((await call('/tennis/result', null, { ...gb, w: 1, g: [1, 3], p: [0, 0], rc: h.j.rc }, now + 301e3)).s, 409, 'ゲストの結果がホストとちがう（自分の勝ちにした）→ 点は動かない');
      const i1 = ins, gr = await call('/tennis/result', null, { ...gb, ...sc, rc: h.j.rc }, now + 301e3);
      const rk = JSON.parse(rows.get('tnrank').v);
      assert.ok(gr.s === 200 && gr.j.rated && gr.j.d === 16 && gr.j.b === 3 && rk.u.alice[0] === 1019 && rk.u.bob[0] === 994 && rk.u.alice[2] === 1 && rk.u.bob[1] === 4, '2 人の結果が合えば 2 人分の点を動かす');
      const gone = (k) => !rows.has(k) || rows.get(k).v == null;
      assert.ok(gone('tnrp:bob:0') && gr.j.up[0] === true && gr.j.up[1] === false, '4 位に落ちた人の預けた記録は消す');
      assert.strictEqual(ins - i1, 2, '点は 2 人分で 1 回書く（ここは 4 位に落ちた人の記録を消す 1 回が足される）');
      assert.strictEqual((await call('/tennis/result', null, { ...gb, ...sc, rc: h.j.rc }, now + 302e3)).j.rated, false, '同じ試合は 2 度数えない');
      const r1 = await call('/tennis/rank', tC, {}, now + 303e3);
      assert.ok(r1.s === 200 && r1.j.top.length === 4 && r1.j.top[2].nm === 'むらびと' && r1.j.top[2].r === 1019 && r1.j.me.rk === 0 && r1.j.top.every((x) => !x.rp), '順位はだれでも見られる・「見る」は出さない');
      const z = Buffer.from('x'.repeat(900)).toString('base64');
      assert.strictEqual((await call('/tennis/rpup', null, { ...gb, z }, now + 304e3)).s, 403, '3 位以内でない人は預けられない');
      const up = await call('/tennis/rpup', null, { ...hb, z: z.repeat(500) }, now + 304e3);
      assert.ok(up.s === 200 && up.j.parts === 2 && !gone('tnrp:alice:1'), '上位 3 人の記録は分けて預ける（D1 の 1 行の上限）');
      assert.strictEqual((await call('/tennis/rpup', null, { ...hb, z: 'A'.repeat(1300e3) }, now + 304e3)).s, 400, '大きすぎる記録は断る');
      await call('/tennis/rpup', null, { ...hb, z }, now + 305e3);
      assert.ok(gone('tnrp:alice:1'), '上書きで小さくなったら余った分を消す');
      const r2 = await call('/tennis/rank', tA, {}, now + 370e3), r3 = await call('/tennis/rank', tC, {}, now + 371e3);
      assert.ok(r2.j.top[2].rp === 'alice' && r2.j.me.rk === 3 && r2.j.staff && r3.j.top.every((x) => !x.rp), '「見る」は管理者だけ');
      assert.strictEqual((await call('/tennis/rp', tC, { v: 'alice' }, now + 372e3)).s, 403, '預けた記録は管理者の印でしか返さない');
      const rp = await call('/tennis/rp', tA, { v: 'alice' }, now + 372e3);
      assert.ok(rp.s === 200 && rp.j.z === z, '管理者は見られる');
    }
    assert.strictEqual((await call('/tennis/sync', null, { proto: 2, code: c, side: 0, tok: 'x'.repeat(32) })).s, 410, 'ちがう印');
    { const rb = await call('/tennis/make', tA, { mode: 'friend', seat: 'hb' }), jb = await call('/tennis/join', tB, { code: rb.j.code, seat: 'gb' });
      const big = await call('/tennis/sync', null, { proto: 2, code: rb.j.code, side: 1, gv: jb.j.gv, tok: jb.j.tok, seat: 'gb', sdp: 'v=0' + 'x'.repeat(40000) }); assert.ok(big.s === 413 && big.j.error === 'big', '大きすぎる合図は黙って捨てずに断る（相手が待ち続けない）');
      const ok2 = await call('/tennis/sync', null, { proto: 2, code: rb.j.code, side: 1, gv: jb.j.gv, tok: jb.j.tok, seat: 'gb', sdp: 'v=0' + 'x'.repeat(20000) }); assert.ok(ok2.s === 200 && JSON.parse(rows.get('tn:' + rb.j.code).v).o.length > 20000, '中継の候補が多い合図（2 万字）も通る'); }
    { const t3 = Date.now(), o3 = await call('/tennis/sync', null, { code: c, side: 0, tok: mk.j.tok, msgs: [], ack: 0, wait: 25000 }); assert.ok(o3.s === 409 && o3.j.error === 'reload' && Date.now() - t3 < 900 && mk.j.proto === 2 && jn.j.proto === 2, '前の合図の形（古い画面）はすぐ「読み込み直して」で断る（待ち続けない）'); }
    assert.ok(rows.get('tn:' + c).exp - (now + 400) <= 3600e3 && ![...rows.keys()].some((k) => /^tn:\w{5}:[01]$/.test(k)), '部屋は 1 行・1 時間で消える');
    await call('/tennis/leave', null, { code: c, side: 0, tok: mk.j.tok }, now + 600);
    g = await call('/tennis/sync', null, { proto: 2, code: c, side: 1, gv: jn.j.gv, tok: jn.j.tok, seat: 'guestb1' }, now + 700);
    assert.ok(g.j.peer.bye, '抜けたのが伝わる');
    { const r5 = await call('/tennis/make', tA, { mode: 'friend', seat: 'h5' }), j5 = await call('/tennis/join', tB, { code: r5.j.code, seat: 'g5' }); const c5 = r5.j.code;
      await call('/tennis/sync', null, { proto: 2, code: c5, side: 1, gv: j5.j.gv, tok: j5.j.tok, seat: 'g5', sdp: 'v=0o' }); await call('/tennis/sync', null, { proto: 2, code: c5, side: 0, tok: r5.j.tok, seat: 'h5', sdp: 'v=0a' });
      const t5 = Date.now(); const q5 = await call('/tennis/sync', null, { proto: 2, code: c5, side: 0, tok: r5.j.tok, seat: 'h5', wait: 1200, until: 'bye' }); assert.ok(!q5.j.peer.bye && Date.now() - t5 >= 900, '合図のあとは、相手のキャンセルだけを待つ（sdp があっても待つ）');
      await call('/tennis/leave', null, { code: c5, side: 1, gv: j5.j.gv, tok: j5.j.tok }); const t6 = Date.now(); const q6 = await call('/tennis/sync', null, { proto: 2, code: c5, side: 0, tok: r5.j.tok, seat: 'h5', wait: 25000, until: 'bye' }); assert.ok(q6.j.peer.bye && Date.now() - t6 < 900, 'ゲストがキャンセルするとホストにすぐ伝わる'); }
    { const gs3 = fs.readFileSync(path.join(ROOT, 'js/tennis/game.js'), 'utf8'); assert.ok((gs3.match(/lobbyCard\(L, kind, /g) || []).length >= 3 && /bye: '相手がやめました'/.test(gs3) && /CANCEL = '<button[^']*white-space:nowrap[^']*>キャンセル</.test(gs3), 'つなぐ途中の画面は全部キャンセルあり（1 行）・相手には「相手がやめました」'); }
    // 1 日の部屋の数は、書き込みの残りと呼び出しの割り当てから決まる
    assert.ok(W.tnRoomLimit(0, 0) >= 100 && W.tnRoomLimit(0, 0) <= 2000 && W.tnRoomLimit(79990, 3) <= 3 && W.tnRoomLimit(70000, 0) < W.tnRoomLimit(0, 0), '部屋の数は書き込みの残りで減る');
    // 合図（SDP）は大きくても通る・ICE は STUN（鍵が無い時）
    assert.ok(Array.isArray(mk.j.ice) && mk.j.ice.length && mk.j.turn === false && JSON.stringify(mk.j.ice).includes('stun:'), '鍵が無ければ STUN だけ');
    { const ns = fs.readFileSync(path.join(ROOT, 'js/tennis/net.js'), 'utf8'); assert.ok(/L\.stop\(\);\s*T\.heard = Date\.now\(\);/.test(ns) && !/sessionStorage\.getItem\('tn\.seat'\)/.test(ns), 'つながった時から便りを数える（待っていた分で切らない）・席はページごと（複製したタブも別の席）'); }
    assert.ok(/waitMax: 25e3/.test(fs.readFileSync(path.join(ROOT, 'tools/webhook/worker.mjs'), 'utf8')), '待つのは 25 秒まで');
    // TURN（中継）：資格は 10 分・今月の送り出し 900 GB で出さない・950 GB でキーを消す（もう出さない）・集計が読めない／secret が無いと出さない・集計は 5 分に 1 回まで。鍵は返事に出さない
    { let gq = 0, del = 0, gen = 0, gb = 100, bad = false, ttlSeen = 0;
      globalThis.fetch = async (u, o) => { const s = String(u);
        if (s.includes('/client/v4/graphql')) { gq++; if (bad) return new Response(JSON.stringify({ errors: [{ message: 'no' }] }), { status: 200 }); const q = JSON.parse(o.body); assert.ok(/callsTurnUsageAdaptiveGroups/.test(q.query) && /egressBytes/.test(q.query) && /date_geq/.test(q.query) && q.variables.a === 'ACC' && o.headers.Authorization === 'Bearer CFTOK', 'GraphQL の集計（callsTurnUsageAdaptiveGroups・egressBytes）'); return new Response(JSON.stringify({ data: { viewer: { accounts: [{ callsTurnUsageAdaptiveGroups: [{ sum: { egressBytes: gb * 1e9 / 2 } }, { sum: { egressBytes: gb * 1e9 / 2 } }] }] } } }), { status: 200 }); }
        if (s.includes('/accounts/ACC/calls/turn_keys/KID') && o.method === 'DELETE' && o.headers.Authorization === 'Bearer CFTOK') { del++; return new Response('{}', { status: 200 }); }
        if (s.includes('/turn/keys/KID/credentials/generate-ice-servers') && o.headers.Authorization === 'Bearer SECRET') { gen++; ttlSeen = JSON.parse(o.body).ttl; return new Response(JSON.stringify({ iceServers: [{ urls: ['stun:stun.cloudflare.com:3478'] }, { urls: ['turn:turn.cloudflare.com:3478?transport=udp', 'turn:turn.cloudflare.com:53?transport=udp', 'turns:turn.cloudflare.com:443?transport=tcp'], username: 'u', credential: 'c' }] }), { status: 201 }); }
        return new Response('{}', { status: 404 }); };
      const tenv = { ...env, TURN_KEY_ID: 'KID', TURN_KEY_API_TOKEN: 'SECRET', CF_API_TOKEN: 'CFTOK', CF_ACCOUNT_ID: 'ACC' };
      const mkT = async (t, e = tenv) => (await W.tennisApi(new Request('https://w.example/tennis/make', { method: 'POST', headers: { Authorization: 'Bearer ' + tA, 'Content-Type': 'application/json' }, body: JSON.stringify({ mode: 'friend' }) }), e, t)).json();
      const clear = () => { W._resetTurnUsage(); rows.delete('tnturn'); };
      clear(); let ti = await mkT(now + 900);
      assert.ok(ti.turn === true && ttlSeen === 600 && ti.refreshMs === 480000 && !JSON.stringify(ti).includes(':53') && !/SECRET|CFTOK/.test(JSON.stringify(ti)) && JSON.stringify(ti).includes('turns:') && ti.ice.reduce((s, x) => s + x.urls.filter((u) => /^turns?:/.test(u)).length, 0) === 2, 'TURN の資格は 10 分（中継は UDP 3478 と TLS 443 の 2 つだけ）（8 分ごとに出し直す・53 番なし・鍵は出さない）');
      await mkT(now + 60e3); assert.strictEqual(gq, 1, '集計を読むのは 5 分に 1 回まで');
      W._resetTurnUsage(); await mkT(now + 120e3); assert.strictEqual(gq, 1, '5 分の内なら D1 に置いた分を使う（ほかの isolate でも読み直さない）');
      clear(); gb = 900; ti = await mkT(now + 400e3); assert.ok(!ti.turn && ti.turnMsg === '今月は中継が混んでいます' && del === 0, '900 GB で新しい資格を出さない');
      clear(); bad = true; ti = await mkT(now + 800e3); assert.ok(!ti.turn, '集計が読めないと中継を出さない'); bad = false;
      clear(); ti = await mkT(now + 1200e3, { ...env, TURN_KEY_ID: 'KID', TURN_KEY_API_TOKEN: 'SECRET' }); assert.ok(!ti.turn, '集計の secret が無いと中継を出さない');
      clear(); gb = 950; ti = await mkT(now + 1600e3); assert.ok(!ti.turn && del === 1 && JSON.parse(rows.get('tnturn:off').v).deleted === true, '950 GB で TURN キーを消す');
      clear(); gb = 10; const g0 = gen; ti = await mkT(now + 2000e3); assert.ok(!ti.turn && gen === g0, '消したあとは、量が減っても二度と資格を出さない');
      rows.delete('tnturn:off'); clear();
    }
    globalThis.fetch = async () => new Response('{}', { status: 404 });
    // ランダム：待っている部屋に入る
    const r1 = await call('/tennis/make', tA, { mode: 'random' }), r2 = await call('/tennis/make', tB, { mode: 'random' });
    assert.ok(r1.j.side === 0 && r2.j.side === 1 && r1.j.code === r2.j.code, 'ランダムでつながる');
    // 管理者は同じアカウントでも、席（タブ・端末）がちがえば入れる。同じ席からは入れない
    const s1 = await call('/tennis/make', tA, { mode: 'friend', seat: 'aaa111' });
    assert.strictEqual((await call('/tennis/join', tA, { code: s1.j.code, seat: 'aaa111' })).s, 409, '同じ席からは入れない');
    const s2 = await call('/tennis/join', tA, { code: s1.j.code, seat: 'bbb222' });
    assert.ok(s2.s === 200 && s2.j.side === 1, '同じアカウントでも別の席なら入れる');
    assert.ok([...rows.keys()].every((k) => /^(tn|tnq|tnst|me:|mev:|staff:|wc:)/.test(k)), '点数・記録は書かない');
    { const d0 = JSON.parse(rows.get('tnst').v); assert.ok(d0.u.alice[0] === 4 && d0.u.bob[0] === 4 && d0.n === 1, 'つながらなかった試み（offer だけ）は数えない');
      // スタミナ：最大 5・6 時間で 1 回復（1 日に最大 4）・回復は読む時に計算（書かない）
      const H6 = 6 * 3600e3, S = (e, t) => W.tnStamina(e, t);
      assert.deepStrictEqual([S([4, now], now).s, S([4, now], now + H6 - 1).s, S([4, now], now + H6).s, S([0, now], now + 4 * H6 + 5).s, S([0, now], now + 24 * 3600e3).s], [4, 4, 5, 4, 4], '6 時間で 1 回復・1 日で 4 まで');
      assert.ok(S([2, now], now + H6 + 1000).next === H6 - 1000 && S([5, now], now).next === 0 && S(undefined, now).s === 5, '次の回復までの時間・満タン・初めての人は 5');
      assert.ok(S([1, now + 30 * H6], now).s === 1 && S([1, now + 30 * H6], now + H6).s === 1 && S([99, now], now).s === 5 && S(['x', 'y'], now).s === 5 && S([-3, now], now).s === 0, '未来の時刻は今として扱う（回復しない）・変な値は丸める');
      const tA0 = now + 3000; await kv.put('tnst', JSON.stringify({ d: '2026-12-11', n: 3, u: { alice: [0, tA0] } }));
      const dm = await call('/tennis/make', tA, { mode: 'friend' }, tA0 + 1000); assert.ok(dm.s === 429 && dm.j.error === 'daily' && dm.j.next === H6 - 1000, 'スタミナ 0 では作れない');
      const dr = await call('/tennis/make', tB, { mode: 'friend', seat: 'bb9' }, tA0 + 1000); assert.strictEqual((await call('/tennis/join', tA, { code: dr.j.code, seat: 'aa9' }, tA0 + 1000)).s, 429, 'スタミナ 0 では入れない');
      const lb = (await call('/tennis/lobby', tA, {}, tA0 + 1000)).j; assert.ok(lb.st === 0 && lb.max === 5 && lb.next === H6 - 1000, 'メニューに残りと次の回復まで');
      const w0 = ins; assert.strictEqual((await call('/tennis/make', tA, { mode: 'friend', seat: 'r1' }, tA0 + H6)).s, 200, '6 時間たつと 1 回復して作れる'); assert.strictEqual(ins, w0 + 1, '回復のためには書かない（部屋の 1 回だけ）');
      // 同時にいくつも部屋を作って、残り 1 で 2 試合始めるのは止める（始める時にもう一度見る）
      await kv.put('tnst', JSON.stringify({ d: '2026-12-11', n: 3, u: { alice: [1, tA0] } }));
      const startOf = async (t) => { const r = await call('/tennis/make', tA, { mode: 'friend', seat: 'h' + t }, t), j = await call('/tennis/join', tB, { code: r.j.code, seat: 'g' + t }, t);
        await call('/tennis/sync', null, { proto: 2, code: r.j.code, side: 1, gv: j.j.gv, tok: j.j.tok, seat: 'g' + t, sdp: 'v=0o' }, t); await call('/tennis/sync', null, { proto: 2, code: r.j.code, side: 0, tok: r.j.tok, seat: 'h' + t, sdp: 'v=0a' }, t);
        return () => call('/tennis/start', null, { proto: 2, code: r.j.code, side: 0, tok: r.j.tok }, t + 10); };
      const sa = await startOf(tA0 + 2000), sb = await startOf(tA0 + 2100);
      assert.strictEqual((await sa()).s, 200); const s2 = await sb(); assert.ok(s2.s === 429 && s2.j.error === 'daily', '残り 1 で 2 試合目は始まらない');
      assert.strictEqual(JSON.parse(rows.get('tnst').v).u.alice[0], 0, '1 だけ減る');
      assert.strictEqual(W.tnStamina([7, tA0], tA0 + 5000).s, 5, '島コインで増やす口はない（5 より多くは持てない）'); assert.ok(!('bonusMax' in W.TN_ST));
      const gs4 = fs.readFileSync(path.join(ROOT, 'js/tennis/game.js'), 'utf8'); assert.ok(/daily: 'スタミナ切れ（6 時間で 1 回復）'/.test(gs4) && /次の回復まで \$\{hms\(left\)\}/.test(gs4) && /tn-st/.test(gs4), 'スタミナ切れは 1 行で知らせる・メニューに残りと回復まで'); }
    await kv.put('tnst', JSON.stringify({ d: '2026-12-11', n: 2000, u: {} })); assert.strictEqual((await call('/tennis/make', tA, { mode: 'friend' })).s, 429, 'きょうの部屋の上限');
    await kv.put('tnst', JSON.stringify({ d: '2026-12-10', n: 2000, u: {} })); assert.strictEqual((await call('/tennis/make', tA, { mode: 'friend', seat: 'nd' })).s, 200, 'きょうの数は日付が変わると 0 から');
    await kv.put('tnst', JSON.stringify({ d: '2026-12-11', n: 0, u: {} }));
    { const T = now + 2100e3; W._resetTennisMem();
      const l1 = (await call('/tennis/lobby', tB, {}, T)).j.waiting; assert.ok(Number.isInteger(l1), 'いま待っている部屋の数');
      assert.strictEqual((await call('/tennis/lobby', null, {}, T)).s, 401, '待っている部屋の数もログインした人だけ');
      const lr = await call('/tennis/make', tB, { mode: 'friend', seat: 'lb' }, T);
      assert.strictEqual((await call('/tennis/lobby', tB, {}, T + 1000)).j.waiting, l1, '数えるのは 30 秒に 1 回（受け口でまとめて）');
      W._resetTennisMem(); assert.strictEqual((await call('/tennis/lobby', tB, {}, T + 2000)).j.waiting, l1 + 1, '部屋を作ると 1 つ増える');
      await call('/tennis/leave', null, { code: lr.j.code, side: 0, tok: lr.j.tok }, T + 3000);
      W._resetTennisMem(); assert.strictEqual((await call('/tennis/lobby', tB, {}, T + 4000)).j.waiting, l1, 'キャンセルした部屋は数えない');
      let st = 0; for (let i = 0; i < 25 && st !== 429; i++) st = (await call('/tennis/make', tB, { mode: 'friend', seat: 'm' + i }, T + 5000 + i)).s;
      const mm = await call('/tennis/make', tB, { mode: 'friend', seat: 'mz' }, T + 6000); assert.ok(mm.s === 429 && mm.j.error === 'many', '作るだけの連打は 1 時間に 20 部屋まで（書かずに数える）'); }
    { const gs5 = fs.readFileSync(path.join(ROOT, 'js/tennis/game.js'), 'utf8'); assert.ok(/ほかのタブやアプリに移ると通信が切れます/.test(gs5) && /全画面がおすすめです/.test(gs5) && /tn-note\{[^}]*white-space:nowrap/.test(gs5) && /if \(host\) L\.started\(\)/.test(gs5) && /many: '/.test(gs5), '対戦の前の 2 行（1 行ずつ）・試合が始まった時に数える'); }
    { const nt = await import(require('url').pathToFileURL(path.join(ROOT, 'js/tennis/net.js')).href); assert.strictEqual(nt.MATCH_MS, 480e3, 'オンライン対戦は 8 分'); assert.strictEqual(nt.timeLeader({ games: [2, 1], pts: [0, 3] }), 0, 'ゲーム数が多い方'); assert.strictEqual(nt.timeLeader({ games: [1, 1], pts: [1, 2] }), 1, 'ゲーム同じならポイント'); assert.strictEqual(nt.timeLeader({ games: [1, 1], pts: [2, 2] }), -1, '同点は次の 1 点'); assert.strictEqual(nt.matchMs(), 480e3, 'node（本番と同じ）は 8 分');
      const gs6 = fs.readFileSync(path.join(ROOT, 'js/tennis/game.js'), 'utf8'); assert.ok(/k: 'tend'/.test(gs6) && /k: 'clk'/.test(gs6) && /if \(G\.isHost\)/.test(gs6) && /のこり \$\{/.test(gs6) && /tn-clk\{[^}]*white-space:nowrap/.test(gs6) && /tn-clk\.hot/.test(gs6), '時間切れはホストが決めて送る・のこりは 1 行・最後の 1 分で色'); }
    { const rp = await import(require('url').pathToFileURL(path.join(ROOT, 'js/tennis/replay.js')).href), R = rp.makeRecorder();
      const P = [{ x: 0, z: 10, yaw: 0, run: 0, swing: null }, { x: 0, z: -10, yaw: Math.PI, run: 0, swing: null }], M = { t: 5, phase: 'rally', toss: false, held: false, live: true, players: P, ball: { p: { x: 0, y: 1, z: 0 } }, score: { games: [0, 0], pts: [0, 0], server: 0 } };
      let sw = null; for (let i = 0; i <= 180; i++) { M.t = 5 + i / 60; P[0].x = (M.t - 5) * 2; if (i === 60) { sw = { t0: M.t, hand: 'fore', hit: false }; P[0].swing = sw; } if (i === 70) { sw.hit = true; sw.contact = 0.42; } if (i === 84) P[0].swing = null; if (i === 120) M.score.pts = [1, 0]; R.sample(M); }
      const r = R.finish({ at: 1 }), S = (t) => rp.replayState(r, t);
      assert.ok(Math.abs(R.frames() - 61) <= 1 && r.d instanceof Float32Array && r.d.length === R.frames() * rp.RP_F && Math.abs(r.dur - 3) < 0.06, `20 回／秒で記録（${R.frames()} コマ・${r.d.byteLength} バイト）`);
      assert.ok(Math.abs(S(0.525).players[0].x - 1.05) < 0.02 && S(1.2).players[0].swing && S(1.2).players[0].swing.hit && S(1.2).players[0].swing.contact === 0.42 && !S(1.6).players[0].swing, 'コマの間は線でつなぐ・振りは始まりから終わりまで');
      assert.ok(S(1.5).score.pts[0] === 0 && S(2.5).score.pts[0] === 1 && S(99).t === r.dur && S(-1).t === 0, '点数はその時刻の物・はみ出した時刻は端に');
      assert.ok(rp.RP_KEEP >= 3 && rp.RP_KEEP <= 10 && 8 * 60 * rp.RP_HZ * rp.RP_F * 4 < 700e3, '直近の数試合・1 試合 0.7 MB 未満（8 分）');
      const rs = fs.readFileSync(path.join(ROOT, 'js/tennis/replay.js'), 'utf8'), gs7 = fs.readFileSync(path.join(ROOT, 'js/tennis/game.js'), 'utf8');
      assert.ok(/indexedDB/.test(rs) && !/fetch\(|\/tennis\//.test(rs) && /tn-m-rp">リプレイ</.test(gs7) && !/>見返す</.test(gs7) && /tn-m-rk">ランキング</.test(gs7) && /速さ ×/.test(gs7) && /一時停止/.test(gs7) && /saveRec\('/.test(gs7), '見返しは端末だけ（受け口に送らない）・メニューから再生・早送り・一時停止'); }
  } finally { globalThis.fetch = realFetch; }
  assert.ok(fs.readFileSync(path.join(ROOT, 'js/tennis/game.js'), 'utf8').includes('G.assist && !G.online'), 'オンライン対戦では自動で走らない');
  // 特技はひっさつスマッシュだけ（ボタンは満タンで光る・打つ時は魔法陣）。対戦はログインした村人なら受け口につなぐ
  const gsrc = fs.readFileSync(path.join(ROOT, 'js', 'tennis', 'game.js'), 'utf8');
  assert.ok(/const NO_SKILL = false;/.test(gsrc) && /const npcSkill = 'smash';/.test(gsrc) && /\.tn-skill\.full\{animation:tnFull/.test(gsrc) && /e\.type === 'full'/.test(gsrc) && /magicCircle\(new THREE\.Vector3\(hp\.x, 0, hp\.z\)/.test(gsrc), 'ひっさつスマッシュ：満タンで光る・知らせる・魔法陣');
  assert.ok(/\.tn-call\{position:absolute;left:8px;right:8px;/.test(gsrc) && /@keyframes tnCall\{0%\{opacity:0\}/.test(gsrc) && /\.tn-call\.show b,\.tn-call\.show small\{animation:tnCallPop/.test(gsrc), '点の時の大きな文字：箱は画面の内（大きくなるのは文字だけ）');
  const m = fs.readFileSync(path.join(ROOT, 'js', 'play', 'main.js'), 'utf8');
  assert.ok(/const tnNet = \(\) => \(W\.mode === 'live' && W\.me && !guest \?/.test(m), '対戦はログインした村人みんな');
});

at('新しい建物と村人の出来事（ためし）：管理者か手元だけ・日付と村人で決まる（同じ日は同じ）・admin を出さない・警察署は 1_t324 さんが署長→次の日に警察庁・サーバーに書かない', async () => {
  const R = await import(require('url').pathToFileURL(path.join(ROOT, 'js', 'townevents_rules.js')).href);
  const vs = [{ key: 'a1', name: '1_t324', display: '1_t324' }, { key: 'a2', name: 'kuu40932', display: 'kuu40932' }, { key: 'a3', name: '____ayu.s2zt', display: '____ayu.s2zt' }, { key: 'w', name: '_winter0203', display: '_winter0203' }, { key: 'h', name: 'hidden_one', display: 'hidden_one', hidden: true }];
  for (let k = 4; k < 30; k++) vs.push({ key: 'v' + k, name: 'mura' + k, display: 'mura' + k });
  const d0 = R.EV_START, d1 = '2026-12-12';
  assert.deepStrictEqual(R.eventsOn(d0, vs), R.eventsOn(d0, vs), '同じ日は同じ');
  assert.notDeepStrictEqual(R.eventsOn(d0, vs).map((e) => e.text), R.eventsOn(d1, vs).map((e) => e.text), '日がちがえばちがう');
  for (const d of [d0, d1, '2026-12-20']) for (const e of R.eventsOn(d, vs)) {
    assert.ok(!e.who.includes('w') && !e.who.includes('h') && !/winter0203|admin/.test(e.text), 'admin・かくれた人は出ない');
    assert.ok(e.text && !/[{}]/.test(e.text) && !/\n/.test(e.text) && e.bubble.length <= 14, '1 行・吹き出しは短く');
    assert.ok(R.EV_BLDGS.some((b) => b.id === e.bid) && e.hour >= 8 && e.hour <= 20);
  }
  const e0 = R.eventsOn(d0, vs), e1 = R.eventsOn(d1, vs);
  assert.ok(e0.some((e) => e.bid === 'police' && e.kind === 'head' && e.text === '1_t324さんが警察署の署長になりました'), '最初は 1_t324 さんが署長');
  assert.ok(e1.some((e) => e.bid === 'police' && e.kind === 'up' && /警察署が警察庁になりました（1_t324さんが長官に）/.test(e.text)), '次の日に警察庁');
  assert.ok(e0.some((e) => e.bid === 'park') && e0.some((e) => e.bid === 'paddy'), 'ゆうえんち・田んぼの出来事もある');
  const S = R.bldgStatus('2026-12-14', vs);
  assert.strictEqual(S.police.name, '警察庁'); assert.strictEqual(S.police.head, '1_t324'); assert.strictEqual(S.park.head, 'kuu40932'); assert.strictEqual(S.dentist.head, '____ayu.s2zt');
  assert.ok(S.police.log.length > 3 && S.police.log[0].md === '12/14' && S.police.log[S.police.log.length - 1].md === '12/11', '記録は新しい順');
  // 出し分け：トップの島（js/town.js）は管理者（W.me.staff）か localhost の時だけ読み込む。受け口・data/ には書かない
  const tw = fs.readFileSync(path.join(ROOT, 'js', 'town.js'), 'utf8');
  assert.ok(/const evLocal = \/\^\(localhost\|127\\\.0\\\.0\\\.1\|\\\[::1\\\]\)\$\/\.test\(location\.hostname\)/.test(tw) && /if \(W && W\.me && W\.me\.staff\) evGo\(\)/.test(tw), '管理者か手元だけ');
  const src = ['townevents.js', 'townevents_rules.js'].map((f) => fs.readFileSync(path.join(ROOT, 'js', f), 'utf8')).join('\n');
  assert.ok(!/fetch\(|localStorage\.setItem|apiUrl|workers\.dev/.test(src), 'サーバーに書かない');
  assert.ok(/ch\.rotation\.y = Math\.atan2\(wp\[1\]\.x - wp\[0\]\.x, wp\[1\]\.z - wp\[0\]\.z\)/.test(src) && /face\(ch, Math\.atan2\(dx, dz\), dt\)\) \{ const st/.test(src), '進む向きを向いてから歩く');
  // 並びは動画 minade5（video/p21/cap.cjs の PLAN）と同じ。遊園地の入園は 50 島コイン（受け口に払う口がないので準備中の表示だけ）
  assert.ok(/\{ id: 'police', row: 'n', x: 71\.5 \}/.test(src) && /\{ id: 'park', big: true, cx: 88\.0, front: -11\.2, rot: 0 \}/.test(src) && /const VS = 1\.9/.test(src), '動画の並び');
  assert.ok(/const PARK_PRICE = 50;/.test(src) && src.includes("api(PARK.W.config, '/play/coin', { t: 'park' })") && src.includes('if (b.dataset.r && !PARK.paid) return;'), '入園 50 島コイン：受け口で払うまで乗り物は鍵');
  assert.ok(/export const PARK_PRICE = 50;/.test(fs.readFileSync(path.join(ROOT, 'tools', 'webhook', 'worker.mjs'), 'utf8')), '受け口と同じ値段');
});

t('毎日のログインボーナスの画面：受け口に頼むだけ（端末で足さない）・管理者だけ・ログインしていない人には出さない・ガチャのドット絵のコイン・字は 1 行', () => {
  const src = fs.readFileSync(path.join(ROOT, 'js', 'dailycoin.js'), 'utf8'), common = fs.readFileSync(path.join(ROOT, 'js', 'common.js'), 'utf8'), panel = fs.readFileSync(path.join(ROOT, 'js', 'play', 'coinpanel.js'), 'utf8');
  const wk = fs.readFileSync(path.join(ROOT, 'tools', 'webhook', 'worker.mjs'), 'utf8');
  assert.ok(src.includes("api(cfg, '/play/coin', { t: 'daily' })") && !/localStorage\.setItem\([^)]*coin/i.test(src), '島コインは受け口が足す');
  assert.ok(/if \(!pub && !m\.body\.staff\) return;/.test(src) && /if \(!\(m && m\.status === 200 && m\.body\)\) return;/.test(src), 'まず管理者だけ・ログインした人だけ');
  assert.ok(/export const LOGIN_BONUS = 50;/.test(src) && /export const LOGIN_BONUS = 50;/.test(wk), '受け口と同じ 50 枚');
  const svg = (s) => (/COIN_SVG = "([^"]+)"/.exec(s) || [])[1];
  assert.ok(svg(src) && svg(src) === svg(panel), 'ガチャのページと同じドット絵のコイン');
  assert.ok(!/魔法陣|マイクラ|マインクラフト/.test(src), '魔法陣・作品の名前を使わない');
  for (const c of ['.dlb-t{', '.dlb-d{', '.dlb-n{', '.dlb-h{', '.dlb-ok{']) assert.ok(new RegExp(c.replace(/[.{]/g, '\\$&') + '[^}]*white-space:nowrap').test(src), c + ' は 1 行');
  assert.ok(common.includes("import('./dailycoin.js').then((m) => m.dailyCoin(cfg))") && /loggedIn\(cfg\)/.test(common), 'どのページでも、ログインの印がある時だけ読む');
});

t('遊んだ分の村人の経験値：釣り・おてつだい・宝探しで入る・1 日の上限・同じ日は 2 回足さない・まだ来ていない日は足さない', () => {
  const PX = require('../tools/playxp.js');
  assert.strictEqual(PX.playXpOf({ fish: 3, chores: 2, treasure: true }), 3 + 4 + 5);
  assert.strictEqual(PX.playXpOf({ fish: 50, chores: 50 }), 30);
  const life = { a: { xp: 10 }, b: { xp: 0 } }, play = { days: { '2026-12-12': { a: { fish: 2 }, x: { fish: 9 } }, '2026-12-13': { a: { chores: 1 } }, '2026-12-14': { a: { fish: 5 } } } };
  const g = PX.stepPlayXp({ play, life, active: [{ key: 'a' }, { key: 'b' }], date: '2026-12-14' });
  assert.deepStrictEqual(g, { a: 4 }); assert.strictEqual(life.a.xp, 14); assert.deepStrictEqual(life.a.playXpDays, ['2026-12-12', '2026-12-13']);
  PX.stepPlayXp({ play, life, active: [{ key: 'a' }], date: '2026-12-14' }); assert.strictEqual(life.a.xp, 14);
});
t('プラネタリウム：12/12 のいちばんいいねの建物。村（遊ぶとトップの島）の東の通りの北に 1 つ・押すとすぐ中（星空のドームと座席）・投票では建てない', () => {
  const cfg = liveCfg();
  assert.strictEqual(cfg.village.planetarium, true, 'config.village.planetarium');
  const src = fs.readFileSync(path.join(ROOT, 'js', 'planetarium.js'), 'utf8');
  assert.ok(/export function makePlanetarium/.test(src) && /export async function openPlanetariumInside/.test(src) && src.includes("signTex('プラネタリウム'"), '外と中');
  assert.ok(src.includes('SphereGeometry(PLANET.dome') && src.includes('// 座席') && src.includes('天の川'), 'ドームの屋根・座席・星空');
  const vil = fs.readFileSync(path.join(ROOT, 'js', 'play', 'village.js'), 'utf8');
  assert.ok(vil.includes('makePlanetarium()') && vil.includes('KEEP.push(box(PLA,') && vil.includes("kind: 'stone' }); // 階段の前から東の通りへ"), '家・道にかからない敷地と通りへの道');
  assert.ok(vil.includes("planetarium.open(); return 'プラネタリウムの中へ'"), '遊ぶの村：押すと中');
  assert.ok(fs.readFileSync(path.join(ROOT, 'js', 'facilitycard.js'), 'utf8').includes("add('planetarium', V.planetarium)"), 'トップの島：押すと中（施設の当たり）');
  assert.ok(!/マイクラ|マインクラフト/.test(src));
});
(async () => {
  for (const [name, fn] of asyncTests) { await fn(); ok++; console.log('OK  ' + name); }
  console.log(`\nぜんぶ通りました（${ok} 件）`);
})().catch((e) => { console.error(e); process.exit(1); });

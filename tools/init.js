#!/usr/bin/env node
'use strict';
// 町を「何もない島に木と岩だけ」の 0 日目に戻す。
// 使い方: node tools/init.js [--demo] [--seed 文字列] [--start 2026-11-01] [--legacy] [--big [半径]]
//   --demo を付けると見本の村人 20 人を入れる（参加日はばらばら）。
//   ふだんは「小さな島（はじまり島）＋ 橋がかかるまで行けない北の島」を作る（tools/island_layout.js）。
//   --legacy（または環境変数 TOWN_LAYOUT=legacy）で、前の「南だけが海の広い平地」を作る（前の動画をそのまま作り直す時など）。
const fs = require('fs');
const path = require('path');
const { makeRng } = require('./rand');
const { loadHidden, upsertVillager } = require('./people');
const { genBlocks } = require('./ores');
const TM = require('../js/tilemap.js'); // 地図の文字の持ち方（木と岩はマスの中の決まった所に置く）
const { writeWorld } = require('./store');

const DATA = process.env.TOWN_DATA || path.join(__dirname, '..', 'data');
const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d; };
const demo = args.includes('--demo');
const seed = opt('--seed', 'machi-12');
// 1 日目の日付（0 日目はその前の日）。既定は「明日」（日本時間）＝今日が 0 日目。町を始めた時に sim.js --gate が始めた日へ合わせ直す
const start = opt('--start', new Date(Date.now() + 9 * 3600e3 + 24 * 3600e3).toISOString().slice(0, 10));
const R = makeRng('world:' + seed);
const legacy = args.includes('--legacy') || /^legacy$/i.test(process.env.TOWN_LAYOUT || '');

let ORES = null; try { ORES = JSON.parse(fs.readFileSync(path.join(DATA, 'config.json'), 'utf8')).ores; } catch (e) { /* なければ既定の確率 */ }
const write = (f, o) => fs.writeFileSync(path.join(DATA, f), JSON.stringify(o, null, 1) + '\n');

// ---------- 地形 ----------
// x: 西(-) 東(+)、z: 北(-) 南(+)。南の z > 24 は海。
const SEA_Z = 34;
const plots = [];
const ring = (r, n, off) => { for (let i = 0; i < n; i++) { const a = off + (i / n) * Math.PI * 2; plots.push({ x: +(Math.cos(a) * r).toFixed(2), z: +(Math.sin(a) * r * 0.92 - 1).toFixed(2) }); } };
ring(12, 8, 0.2);
ring(19, 12, 0.05);
ring(26, 16, 0.3);
const special = {
  center: { x: 0, z: -1 },
  coast: { x: 8, z: 32.5 }, coast2: { x: -7, z: 31 }, coast3: { x: 22, z: 32 },
};
const freePlots = plots.filter((p) => p.z < 28); // 海べは特別な場所用

let GATHER = { rockItems: [6, 10] }; try { GATHER = JSON.parse(fs.readFileSync(path.join(DATA, 'config.json'), 'utf8')).gather || GATHER; } catch (e) { /* 既定 */ }
const SQUARE = { x: 0, z: -1, r: 8 }; // 村のまん中（最初の日に整地する所）
const FIELD = (x, z) => x < -30 && x > -46 && z > -10 && z < 12; // 畑の場所
const BUSH = (x, z) => x > 30 && x < 46 && z > -2 && z < 16;      // 草むら
const near = (list, x, z, d) => list.some((t) => Math.hypot(t.x - x, t.z - z) < d);
const FAR = 44; // まん中からこれより遠い木と岩は、サイトでまとめて描く（far）

// ---------- 木と岩：地図全体にまんべんなく（格子の目ごとに少しずらして置く） ----------
// 一辺がおおよそ 220（x -108〜108、z -108〜海）。村のまん中・畑・草むら・海だけは空ける
const HALF = 108, CELL = 6;
const trees = [], rocks = [];
for (let gz = -HALF; gz < SEA_Z - 5; gz += CELL) {
  for (let gx = -HALF; gx < HALF; gx += CELL) {
    const sp = TM.spotIn(TM.tileOf(gx + R.range(0.6, CELL - 0.6)), TM.tileOf(gz + R.range(0.6, CELL - 0.6)));
    const x = sp.x, z = sp.z; // マスの中の決まった所（保存は地図の文字だけで済む）
    const roll = R.next();
    if (z > SEA_Z - 5 || Math.hypot(x - SQUARE.x, z - SQUARE.z) < SQUARE.r + 2.5 || FIELD(x, z) || BUSH(x, z)) continue;
    const far = Math.hypot(x, z + 1) > FAR ? 1 : 0;
    if (roll < 0.12) {
      if (near(rocks, x, z, 4)) continue;
      const max = R.int(GATHER.rockItems[0], GATHER.rockItems[1]); R.int(0, 2);
      const rk = { ...TM.rockAt(x, z), hp: max, max };
      rk.blocks = genBlocks(seed, rk, ORES); // 中身（1 つずつ落ちる物：石・石炭・鉄・金・ダイヤ）
      rocks.push(rk);
    } else if (roll < 0.66) {
      R.int(0, 2); R.range(0.85, 1.2); // 乱数の流れはそのまま（形と大きさはマスから決まる）
      trees.push(TM.treeAt(x, z));
    }
  }
}
// 最初の日に掘る岩が近くにあるように、まん中のそばに 2 つ
for (const [x0, z0] of [[11.5, -9.5], [-10.5, 7.5]]) {
  const { x, z } = TM.spotIn(TM.tileOf(x0), TM.tileOf(z0));
  if (near(rocks, x, z, 3)) continue;
  for (let i = trees.length - 1; i >= 0; i--) if (Math.hypot(trees[i].x - x, trees[i].z - z) < 3.2) trees.splice(i, 1);
  const max = R.int(GATHER.rockItems[0], GATHER.rockItems[1]);
  const rk = { ...TM.rockAt(x, z), hp: max, max, kind: 0 };
  rk.blocks = genBlocks(seed, rk, ORES);
  rocks.push(rk);
}
// 池（釣りをする所）：まわりの木と岩をどける
const POND = { x: -20, z: 15, r: 4.2 };
for (let i = trees.length - 1; i >= 0; i--) if (Math.hypot(trees[i].x - POND.x, trees[i].z - POND.z) < POND.r + 2.6) trees.splice(i, 1);
for (let i = rocks.length - 1; i >= 0; i--) if (Math.hypot(rocks[i].x - POND.x, rocks[i].z - POND.z) < POND.r + 3) rocks.splice(i, 1);

// 整地する前の村のまん中：草と小石
const debris = [];
for (let i = 0; i < 22; i++) {
  const a = R.range(0, Math.PI * 2), r = Math.sqrt(R.next()) * (SQUARE.r - 0.8);
  debris.push({ x: +(SQUARE.x + Math.cos(a) * r).toFixed(2), z: +(SQUARE.z + Math.sin(a) * r).toFixed(2), k: R.chance(0.6) ? 'grass' : 'stone', s: +R.range(0.7, 1.3).toFixed(2) });
}

const bushes = [];
let tries = 0;
while (bushes.length < 12 && tries++ < 2000) {
  const x = R.range(32, 44), z = R.range(0, 14);
  if (near(bushes, x, z, 2.2)) continue;
  bushes.push({ id: 'b' + bushes.length, x: +x.toFixed(2), z: +z.toFixed(2), ready: true, regrow: 0 });
}

// 畑の区画は、投票で「畑」が建った時にその場所にできる
const fieldSlots = [];

// 野の動物（森と野原を歩く）。別の乱数なので、木と岩の並びは変わらない
const RW = makeRng('wild:' + seed);
const animals = [];
const KINDS = ['cow', 'sheep', 'chicken', 'pig'];
const MEADOWS = [[-38, 1, 7], [38, 7, 7], [-6, -30, 10], [26, -22, 9]]; // 野原と森の入口（x, z, 広さ）
for (let i = 0; i < 16; i++) {
  const [mx, mz, mr] = MEADOWS[i % MEADOWS.length];
  let x = 0, z = 0;
  for (let k = 0; k < 30; k++) {
    const a = RW.range(0, Math.PI * 2), r = Math.sqrt(RW.next()) * mr;
    x = mx + Math.cos(a) * r; z = mz + Math.sin(a) * r;
    if (!near(trees, x, z, 1.4) && !near(rocks, x, z, 2) && !near(animals, x, z, 1.6)) break;
  }
  animals.push({ id: 'a' + i, kind: KINDS[(i + Math.floor(i / 4)) % 4], x: +x.toFixed(2), z: +z.toFixed(2), pen: null });
}

const oldWorld = {
  size: 220, seaZ: SEA_Z,
  trees, rocks, bushes,
  fields: [], fieldSlots,
  buildings: [],
  plots: freePlots.filter((p) => Math.hypot(p.x - POND.x, p.z - POND.z) > POND.r + 3.5), special,
  pond: POND, animals,
  campfire: { x: 2.5, z: 3 },
  square: { ...SQUARE, leveled: 0 }, debris,
  chest: { x: 5.2, z: 0.6, day: 0 }, // 集めた物を入れるチェスト（最初の村人が来た日に置く）
};
// 拠点の場所の投票（config.json の baseVote）：本番の島の 0 日目は、拠点（チェスト・たき火・広場）を置かずに候補 A/B/C を出す。
//   見本（--demo）・前の形（--legacy）・--fixed-base の時は、今までどおり島のまん中に拠点を置く
let CFG0 = null; try { CFG0 = JSON.parse(fs.readFileSync(path.join(DATA, 'config.json'), 'utf8')); } catch (e) { /* なし */ }
const BV = CFG0 && CFG0.baseVote;
// --base A：投票なしで、候補 A（B・C）の場所を拠点にして始める（投票のページをしまっている時。札は出さない）
const fixedCand = args.includes('--base') && BV && Array.isArray(BV.candidates) ? ((k) => (BV.candidates[k] ? { ...BV.candidates[k], key: 'ABC'[k] } : null))('ABC'.indexOf(String(opt('--base', 'A')).toUpperCase())) : null; // 候補の並び順が A・B・C
if (args.includes('--base') && !fixedCand) { console.error('--base の候補が config.json の baseVote.candidates にありません'); process.exit(1); }
const baseVote = !!(BV && BV.enabled && Array.isArray(BV.candidates) && BV.candidates.length === 3) && !demo && !legacy && !args.includes('--fixed-base') && !fixedCand;
// ふだんは小さな島（前の形は --legacy の時だけ）。島の乱数は別なので、下の村人の並びは前と同じ
// --big [半径]：とても大きなはじまり島（既定の半径 300。前の島 55 の約 5.5 倍・広さ約 30 倍）。まん中の平らな所に村、ふちに山・洞窟の入口・川・湖・浜
const bigR = args.includes('--big') ? (Number(opt('--big', '')) || 300) : null;
const world = legacy ? oldWorld : require('./island_layout').buildIslandWorld({ seed, ores: ORES, gather: GATHER, debris: oldWorld.debris, candidates: baseVote ? BV.candidates : fixedCand ? [fixedCand] : null, mainR: bigR });
if (baseVote) world.debris = []; // 整地する草と小石は、拠点が決まってからその場所に出る
if (fixedCand) require('./base').applyBase(world, fixedCand, { seed, key: fixedCand.key, name: fixedCand.name, day: 0, config: CFG0 }); // チェスト・たき火・広場・区画をその場所に

// ---------- 村人 ----------
// 見本の名前は「村人1」の形（Instagram の ID には日本語が使えないので、実在の人と重ならない）
const NAMES = Array.from({ length: 20 }, (_, i) => '村人' + (i + 1));
const addDays = (iso, n) => { const d = new Date(iso + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const villagers = [];
const hidden = loadHidden(DATA);
if (demo) NAMES.forEach((name, i) => {
  const joinedDay = i < 5 ? 1 : Math.min(24, 1 + Math.round((i - 4) * 1.3 + R.range(0, 1.5)));
  upsertVillager(villagers, { username: name, joined: addDays(start, joinedDay - 1), joinedDay, source: 'demo' }, hidden);
});

const state = {
  title: 'はじまり島',
  seed, startDate: start, day: 0, date: addDays(start, -1),
  demo,
  resources: { wood: 0, stone: 0, food: 10 },
  totals: { wood: 0, stone: 0, food: 0 },
  followers: demo ? 4 : 0,
  followerLog: [],
  reached: [], vote: null, votes: [], decisions: [], plan: null, pool: null, toolGoal: null,
  store: { berry: 30 }, // チェストの中身（はじめは持ってきた木の実だけ）
  bonus: { wood: 0, stone: 0, food: 0 },
  weather: '晴れ', updated: null,
};
if (baseVote) require('./base').openBaseVote(state, CFG0, new Date());
if (fixedCand) state.base = { kind: 'base', key: fixedCand.key, name: fixedCand.name, x: fixedCand.x, z: fixedCand.z, day: 0, fixed: true }; // 投票なしで決めた拠点

// --keep-villagers：もう住むと決まった村人（data/villagers.json）は残す。印（key・igId・userHash）・スキン・最初の道具は今のまま。
//   町のアカウントの持ち主（config.json の joinExclude）は外す。残した人は 0 日目の新しい島ですぐ暮らし始める（welcome.js）
const keepVillagers = args.includes('--keep-villagers');
let CFG = null; try { CFG = JSON.parse(fs.readFileSync(path.join(DATA, 'config.json'), 'utf8')); } catch (e) { /* なし */ }
if (keepVillagers && !demo) {
  const old = (() => { try { return JSON.parse(fs.readFileSync(path.join(DATA, 'villagers.json'), 'utf8')); } catch (e) { return []; } })();
  const owners = require('./welcome').ownerNames(null, CFG);
  for (const v of old) {
    if (owners.includes(String(v.name || '').toLowerCase())) continue;
    villagers.push({ ...v, joinedDay: 0, joined: state.date });
  }
}

writeWorld(DATA, world);
write('villagers.json', villagers);
write('state.json', state);
write('life.json', {});
fs.rmSync(path.join(DATA, 'diary'), { recursive: true, force: true }); // 日記（人ごとのファイル）も空に
write('social.json', { pairs: {}, talks: [] });
const history0 = [{ day: 0, date: state.date, type: 'start', text: legacy ? '何もない平地に、木と岩だけがある。ここから町づくりが始まる。' : bigR ? '海にかこまれた大きな島に、森と野原が広がっている。北には雪をかぶった山と洞窟の入口、西には川、東には湖、南には長い砂浜。ここから町づくりが始まる。' : '海にかこまれた小さな島に、木と岩だけがある。北の海の向こうにも、もう 1 つ島が見える。ここから町づくりが始まる。' }];
if (fixedCand) history0.push({ day: 0, date: state.date, type: 'base', kind: 'base', key: fixedCand.key, text: `拠点は「${fixedCand.name}」。ここにチェストとたき火を置き、まわりに家や建物を建てていく。` });
if (baseVote) {
  const bv = state.votes.find((v) => v.kind === 'base');
  history0.push({ day: 0, date: state.date, type: 'vote_open', kind: 'base', text: `拠点の場所の投票が始まった。「${bv.question}」（${bv.options.map((o) => o.key + ' ' + o.name).join(' / ')}）。決まった場所にチェストとたき火を置いて、まわりに家や建物を建てていく。` });
}
write('history.json', history0);
if (keepVillagers && villagers.length && CFG) {
  const { readLife, writeLife } = require('./store');
  const S = { config: CFG, villagers, world, state, life: readLife(DATA), history: history0, social: { pairs: {}, talks: [] } };
  require('./welcome').welcomeNow(S, { now: new Date() });
  write('villagers.json', S.villagers);
  writeLife(DATA, S.life);
  write('history.json', S.history);
  write('social.json', S.social);
}
console.log('0 日目にしました（' + (legacy ? '前の広い平地・' : bigR ? `大きな島（半径 ${bigR}）・` : '小さな島・') + (baseVote ? '拠点の場所は投票中・' : fixedCand ? `拠点は ${fixedCand.key} ${fixedCand.name}・` : '') + (demo ? '見本の村人 ' + villagers.length + ' 人' : keepVillagers ? '前からの村人 ' + villagers.length + ' 人を残した' : '村人なし') + '）');
// 町を始める日時（config.json の startAt）が、もう過ぎた時刻のままだと、次の朝すぐ 1 日目になる
try {
  const cfg = JSON.parse(fs.readFileSync(path.join(DATA, 'config.json'), 'utf8'));
  const at = require('./welcome').parseStartAt(cfg.startAt);
  if (at != null && at <= Date.now()) console.log(`注意：config.json の startAt（${cfg.startAt}）はもう過ぎています。次の朝の daily で 1 日目になります。待つなら null か新しい日時にしてください`);
} catch (e) { /* config がなければ何もしない */ }

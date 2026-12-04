'use strict';
// 0 日目の島を作る（tools/init.js から使う）。
//   はじまり島：半径およそ 50（約 26 ブロック）の小さな島。町の画面を開いた時の 1 画面に、ちょうど島ぜんぶが入る広さ。
//     村のまん中（広場の予定地・チェスト・たき火）は島のまん中で、どの向きも岸まで 40 以上ある。
//   北の島：北の海の向こう（はじまり島の岸から約 20 先）。はじめは行けない。橋がかかると（sim.js・config.json の expansion）
//     村人がそこで木を切り、岩を掘り、家を建てられるようになる。
const { makeRng } = require('./rand');
const { genBlocks } = require('./ores');
const TM = require('../js/tilemap.js');
const IS = require('../js/island.js');
const TN = require('../js/tents.js');

const MAIN = { id: 'main', name: 'はじまり島', x: 0, z: 0, r: 50, wob: [[0.05, 3, 0.7], [0.035, 5, 2.1], [0.02, 7, 4.0]] };
const NORTH = { id: 'north', name: '北の島', x: 6, z: -104, r: 32, wob: [[0.06, 3, 1.9], [0.04, 4, 0.3]], open: 0 };
// 遠くの大陸：北東の海の向こう（いちばん近い岸まで、はじまり島の岸から 50〜100）。山と森がある大きな陸。
//   見えるだけで、今は行けない（wild：木と岩は見た目だけ。村人は使わない）。町の画面を開くと右上にかすんで見える
const FARLAND = { id: 'far', x: 310, z: -190, r: 235, wob: [[0.05, 3, 0.4], [0.035, 5, 1.7], [0.02, 9, 2.9]], wild: true, open: 0 };

// 海の島々（周りの島）：形・場所・特徴（traits）は js/isles.js（サイトと共通）。はじめはどれも行けない。
//   from：橋をかける元の島（その島が開いてから、こちらへの橋を作り始める。config.json の expansion.bridges に開く条件）
//   開くまでは、地形（js/terrain_gen.js）が見た目だけの木と岩を出す。橋ができた日に sim.js が populateIsland で本物の木・岩・区画を置く
const ISL = require('../js/isles.js');
const SEA_ISLES = ISL.SEA_ISLES;
// world.islands に足す形（from は橋のほうに持たせる）と、その橋（まだかかっていない）
function seaIslands() { return ISL.seaIslandsNew(); }
function seaBridges(islands) {
  const by = Object.fromEntries(islands.map((i) => [i.id, i]));
  return SEA_ISLES.filter((s) => by[s.from] && by[s.id]).map((s) => {
    const e = IS.bridgeEnds(by[s.from], by[s.id], 2.5);
    return { id: s.id, to: s.id, from: s.from, name: (by[s.id].name || '島') + 'への橋', a: r2p(e.a), b: r2p(e.b), w: 3.4, built: 0 };
  });
}

// candidates（拠点の投票の候補 [{ key, x, z }]）を渡すと、候補の場所のまわり（半径 6）を少し空けておく（旗と札が見えるように）。
//   その時は、まん中のそばの「最初の日に掘る岩」は置かない（拠点が決まってから、そのまわりをならす）
// mainR（tools/init.js --big）：はじまり島の半径。MAIN_R より大きいと「大きな島」：まん中の丸（land.flat、半径の 0.65）は平らな草地で、
//   村・本物の木と岩・区画はその中だけ。外のふちは丘・山・洞窟の入口・川・湖・浜（js/terrain_gen.js）。北の島・遠くの大陸・周りの島は、広がった分だけ外へ
function buildIslandWorld({ seed, ores, gather, debris, candidates = null, mainR = null }) {
  const nearCand = (x, z, d) => !!candidates && candidates.some((c) => Math.hypot(c.x - x, c.z - z) < d);
  const R = makeRng('island:' + seed);
  const GA = gather || { rockItems: [6, 10] };
  const big = !!(mainR && mainR > ISL.MAIN_R);
  // はじまり島は一回り広い（js/isles.js の MAIN_R）。木と岩・区画の場所は前の大きさ（MAIN）で決め、広がった岸の内側は平らな草地のまま空けておく
  const grow = big ? mainR - ISL.MAIN_R : 0;
  const main = big ? { ...MAIN, r: mainR, land: { flat: { x: 0, z: 0, r: Math.round(mainR * 0.65) } } } : { ...MAIN, r: ISL.MAIN_R };
  const north = { ...NORTH }, main0 = big ? main : { ...MAIN };
  if (big) { const s = ISL.pushOut(main, NORTH, grow, 18); north.x = +(NORTH.x + s.x).toFixed(2); north.z = +(NORTH.z + s.z).toFixed(2); } // 北の島も広がった分だけ北へ（海のはば 18 以上）
  const fl = Math.hypot(FARLAND.x, FARLAND.z), far = big ? { ...FARLAND, x: +(FARLAND.x + FARLAND.x / fl * grow).toFixed(2), z: +(FARLAND.z + FARLAND.z / fl * grow).toFixed(2) } : { ...FARLAND };
  const islands = [main, north, far, ...(big ? ISL.seaIslandsNew(main) : seaIslands())];
  const flatOK = (x, z, pad) => !big || IS.inFlat({ islands }, x, z, pad); // 大きな島は平らな所の中だけ
  // 大きな島の平らな所の中の「野原」（木のない所）：ゆるい波の形で、林と野原がまじる
  const clearing = (x, z) => big && Math.sin(x / 23 + 1.3) + Math.cos(z / 19 - 0.4) + Math.sin((x + z) / 31) > 1.25;
  const ends = IS.bridgeEnds(main, north, 2.5);
  const bridge = { id: 'north', to: 'north', name: '北の島への橋', a: r2p(ends.a), b: r2p(ends.b), w: 3.4, built: 0 };
  const SQUARE = { x: 0, z: -1, r: 8 };
  const TENTS = TN.tentCandidates(SQUARE, TN.tentCfg(null).perTent); // 0 日目のテントは島のまん中のたき火のそば
  const POND = { x: -20, z: 15, r: 4.2 };
  const MEADOW = { x0: -42, x1: -29, z0: -10, z1: 10 }; // 木を置かない野原（西）
  const inMeadow = (x, z) => x > MEADOW.x0 && x < MEADOW.x1 && z > MEADOW.z0 && z < MEADOW.z1;
  const bridges = [bridge, ...seaBridges(islands)];
  const nearBridge = (x, z, d) => bridges.some((b) => IS.bridgeDist(b, x, z) < d); // 海の島への橋のたもとも空けておく
  const near = (list, x, z, d) => list.some((t) => Math.hypot(t.x - x, t.z - z) < d);

  // ---------- 草むら（東）：先に場所を決める ----------
  const bushes = [];
  for (let tries = 0; bushes.length < 12 && tries < 2000; tries++) {
    const a = R.range(-0.4, 0.4), r = R.range(31, 39);
    const x = Math.cos(a) * r, z = Math.sin(a) * r;
    if (IS.shoreDist(main0, x, z) < 6 || near(bushes, x, z, 2.2)) continue;
    bushes.push({ id: 'b' + bushes.length, x: +x.toFixed(2), z: +z.toFixed(2), ready: true, regrow: 0 });
  }

  // ---------- 木と岩：島ごとに、格子の目ごとに少しずらして置く ----------
  const trees = [], rocks = [];
  const addRock = (x, z, kind) => {
    const max = R.int(GA.rockItems[0], GA.rockItems[1]);
    const rk = { ...TM.rockAt(x, z), hp: max, max };
    if (kind !== undefined) rk.kind = kind;
    rk.blocks = genBlocks(seed, rk, ores);
    rocks.push(rk);
  };
  const scatter = (isl, cell, pRock, pTree) => {
    const span = isl.r * 1.12;
    for (let gz = isl.z - span; gz < isl.z + span; gz += cell) for (let gx = isl.x - span; gx < isl.x + span; gx += cell) {
      const sp = TM.spotIn(TM.tileOf(gx + R.range(0.6, cell - 0.6)), TM.tileOf(gz + R.range(0.6, cell - 0.6)));
      const x = sp.x, z = sp.z, roll = R.next();
      if (IS.shoreDist(isl, x, z) < 5.5) continue; // 砂浜と岸には置かない
      if (Math.hypot(x - SQUARE.x, z - SQUARE.z) < SQUARE.r + 2.5 || inMeadow(x, z) || nearBridge(x, z, 6)) continue;
      if (Math.hypot(x - POND.x, z - POND.z) < POND.r + 3) continue;
      if (near(bushes, x, z, 2.6) || nearCand(x, z, 6)) continue;
      if (TENTS.some((t) => TN.inTent(t, x, z, 1.6))) continue; // テントを置く所（js/tents.js）
      if (isl === main0 && !flatOK(x, z, 3)) continue; // 大きな島：丘・川の上には置かない（ふちは見た目だけの木と岩）
      if (roll < pRock) { if (!near(rocks, x, z, 4)) addRock(x, z); }
      else if (roll < pTree && !(isl === main0 && clearing(x, z))) trees.push(TM.treeAt(x, z));
    }
  };
  scatter(main0, 5, big ? 0.1 : 0.12, big ? 0.58 : 0.64);
  scatter(north, 4.6, 0.2, 0.78); // 北の島は森が深く、岩も多い
  // 最初の日に掘る岩が近くにあるように、まん中のそばに 2 つ
  for (const [x0, z0] of candidates ? [] : [[11.5, -9.5], [-10.5, 7.5]]) {
    const { x, z } = TM.spotIn(TM.tileOf(x0), TM.tileOf(z0));
    if (near(rocks, x, z, 3)) continue;
    for (let i = trees.length - 1; i >= 0; i--) if (Math.hypot(trees[i].x - x, trees[i].z - z) < 3.2) trees.splice(i, 1);
    addRock(x, z, 0);
  }
  // 同じマスに 2 つ置かない（地図の文字は 1 マス 1 つ）
  const seen = new Set();
  const uniq = (list) => list.filter((o) => { const k = TM.tileOf(o.x) + ',' + TM.tileOf(o.z); if (seen.has(k)) return false; seen.add(k); return true; });
  const rocksU = uniq(rocks), treesU = uniq(trees);

  // ---------- 建てる区画：村のまん中のまわりの輪（半径 12・19・26・33・40。道もこの輪にそう。33・40 は広げた岸の内側）と、北の島の輪 ----------
  const plots = [];
  const ring = (cx, cz, r, n, off, island) => { for (let i = 0; i < n; i++) { const a = off + (i / n) * Math.PI * 2; const p = { x: +(cx + Math.cos(a) * r).toFixed(2), z: +(cz + Math.sin(a) * r * 0.92 - (island ? 0 : 1)).toFixed(2) }; if (island) p.island = island; plots.push(p); } };
  ring(0, 0, 12, 8, 0.2);
  ring(0, 0, 19, 12, 0.05);
  ring(0, 0, 26, 16, 0.3);
  ring(0, 0, 33, 20, 0.12);
  ring(0, 0, 40, 24, 0.22);
  if (big) for (const [r, n, off] of bigRings(main)) ring(0, 0, r, n, off); // 大きな島：平らな所の外の輪まで（小屋の置き場所がなくならない）
  ring(north.x, north.z, 10, 6, 0.4, 'north');
  ring(north.x, north.z, 18, 10, 0.15, 'north');
  // 海べの特別な場所（港・漁師小屋・灯台）：南の岸から少し内側
  const sp = (ang, inset) => r2p(IS.shorePoint(main0, ang, inset)); // 海べの特別な場所は前の岸から（広げても動かさない）
  const special = { center: { x: 0, z: -1 }, coast: sp(Math.PI / 2, 9), coast2: sp(Math.PI / 2 + 0.45, 9), coast3: sp(Math.PI / 2 - 0.5, 8) };
  const coastPts = [special.coast, special.coast2, special.coast3];
  const okPlot = (p) => {
    const isl = p.island === 'north' ? north : main;
    if (IS.shoreDist(isl, p.x, p.z) < 12) return false;
    if (!p.island && !flatOK(p.x, p.z, 7)) return false; // 大きな島：家は平らな所の中だけ
    if (Math.hypot(p.x - POND.x, p.z - POND.z) < POND.r + 3.5) return false;
    if (near(coastPts, p.x, p.z, 9) || nearBridge(p.x, p.z, 7)) return false;
    if (!p.island && (near(rocksU, p.x, p.z, 2.6) || near(bushes, p.x, p.z, 3.5))) return false; // 外の輪は前の森の中にもかかるので、岩と草むらの上はよける
    return true;
  };

  // ---------- 野の動物（森と野原を歩く。歩く輪が海に入らないように、岸から 9 以上内側） ----------
  const RW = makeRng('wild:' + seed);
  const animals = [];
  const KINDS = ['cow', 'sheep', 'chicken', 'pig'];
  const MEADOWS = [[-33, 0, 4, main], [32, 9, 5, main], [-6, -28, 7, main], [22, -22, 6, main]];
  const NORTH_M = [[north.x, north.z, 12, north]];
  const place = (i, [mx, mz, mr, isl]) => {
    let x = mx, z = mz;
    for (let k = 0; k < 40; k++) {
      const a = RW.range(0, Math.PI * 2), r = Math.sqrt(RW.next()) * mr;
      const tx = mx + Math.cos(a) * r, tz = mz + Math.sin(a) * r;
      if (IS.shoreDist(isl === main ? main0 : isl, tx, tz) < 9) continue;
      x = tx; z = tz;
      if (!near(treesU, x, z, 1.4) && !near(rocksU, x, z, 2) && !near(animals, x, z, 1.6)) break;
    }
    animals.push({ id: 'a' + i, kind: KINDS[(i + Math.floor(i / 4)) % 4], x: +x.toFixed(2), z: +z.toFixed(2), pen: null });
  };
  for (let i = 0; i < 16; i++) place(i, MEADOWS[i % MEADOWS.length]);
  for (let i = 16; i < 21; i++) place(i, NORTH_M[0]);
  // 大きな島：平らな所の外がわの野原にも（番号は後ろに足す）
  if (big) { const F = main.land.flat, M2 = [[-0.55, 0.1], [0.6, 0.5], [0.3, -0.62], [-0.45, -0.55]].map(([fx, fz]) => [F.x + fx * F.r, F.z + fz * F.r, 8, main]); for (let i = 21; i < 33; i++) place(i, M2[(i - 21) % M2.length]); }

  const south = IS.shorePoint(main0, Math.PI / 2, 0);
  return {
    layout: 'island',
    size: 2 * Math.ceil(main.r * 1.15), seaZ: +south.z.toFixed(2), // seaZ・size は前の形の画面のため（島の南の岸）
    islands, bridges, meadow: MEADOW,
    trees: treesU, rocks: rocksU, bushes,
    fields: [], fieldSlots: [],
    buildings: [],
    plots: plots.filter(okPlot), special,
    pond: POND, animals,
    campfire: { x: 2.5, z: 3 },
    square: { ...SQUARE, leveled: 0 }, debris,
    chest: { x: 5.2, z: 0.6, day: 0 },
  };
}
function r2p(p) { return { x: +p.x.toFixed(2), z: +p.z.toFixed(2) }; }
// 大きな島（land.flat のある本島）の、40 より外の区画の輪：7 ずつ外へ、平らな所の端の手前まで。輪の目は 10.5 おき
function bigRings(main) {
  const F = IS.flatOf(main);
  if (!F) return [];
  const out = [];
  for (let r = 47, k = 0; r <= F.r * 1.6; r += 7, k++) out.push([r, Math.max(8, Math.round((2 * Math.PI * r) / 10.5)), 0.17 + k * 0.29]);
  return out;
}

// 橋がかかった海の島（look のある島）に、本物の木・岩・区画を置く（tools/sim.js が橋のできた日に 1 回だけ呼ぶ）。
//   look ごとに森の濃さと岩の多さを変える。岸・橋のたもと・ほかの木と岩のそばには置かない。決まった種なので何度呼んでも同じ所
//   [岩の割合, 岩＋木の割合, 格子の目の大きさ, 岸から空ける幅（砂浜の上には置かない）]。開く前の見た目（js/terrain_gen.js の ISLE_OBJ）と同じくらいの濃さ
//   周りの島（traits）は地形の段・池・入り江があるので、木・岩・区画は平らな所（高さ 0 の草地。水と段から離れた所）だけに置く（js/terrain_gen.js の形を見る）
const LOOK = { small: [0.1, 0.65, 3, 2.6], rocky: [0.32, 0.55, 4.4, 4.4], long: [0.12, 0.62, 4, 4.4], forest: [0.08, 0.85, 4.1, 4.4], beach: [0.06, 0.45, 4.4, 8], cove: [0.08, 0.55, 4.4, 4.4], meadow: [0.04, 0.22, 4.6, 4.4], dark: [0.1, 0.75, 4.1, 4.4] };
let TG = null;
// (x, z) のまわり rad ブロックが、どこも高さ 0 の陸（水・段がない）か
function flatAround(world, x, z, rad) {
  if (!TG || TG.islands !== world.islands) TG = require('../js/terrain_gen.js').makeTerrain({ islands: world.islands, seaZ: world.seaZ });
  const B = require('../js/terrain_gen.js').BLOCK, i0 = Math.floor(x / B), j0 = Math.floor(z / B);
  for (let a = -rad; a <= rad; a++) for (let b = -rad; b <= rad; b++) { const c = TG.cell(i0 + a, j0 + b); if (c.h !== 0 || c.kind === 'water') return false; }
  return true;
}
function populateIsland(world, isl, { seed, ores, gather } = {}) {
  const R = makeRng('isle:' + seed + ':' + isl.id);
  const GA = gather || { rockItems: [6, 10] };
  const [pRock, pTree, cell, shore] = LOOK[isl.look] || [0.15, 0.65, 4.4, 4.4];
  const nearBridge = (x, z, d) => (world.bridges || []).some((b) => IS.bridgeDist(b, x, z) < d);
  const taken = new Set([...world.trees, ...world.rocks].map((o) => TM.tileOf(o.x) + ',' + TM.tileOf(o.z)));
  const near = (list, x, z, d) => list.some((t) => Math.hypot(t.x - x, t.z - z) < d);
  const trees = [], rocks = [], plots = [];
  const span = isl.r * 1.5;
  for (let gz = isl.z - span; gz < isl.z + span; gz += cell) for (let gx = isl.x - span; gx < isl.x + span; gx += cell) {
    const sp = TM.spotIn(TM.tileOf(gx + R.range(0.6, cell - 0.6)), TM.tileOf(gz + R.range(0.6, cell - 0.6)));
    const x = sp.x, z = sp.z, roll = R.next();
    if (IS.shoreDist(isl, x, z) < shore || nearBridge(x, z, roll < pRock ? 4 : 5.5)) continue; // 木は葉が橋にかからないように少し広く空ける
    const k = TM.tileOf(x) + ',' + TM.tileOf(z);
    if (taken.has(k)) continue;
    if (isl.traits && !flatAround(world, x, z, roll < pRock ? 1 : 2)) continue;
    if (roll < pRock) {
      if (near(rocks, x, z, 4)) continue;
      const max = R.int(GA.rockItems[0], GA.rockItems[1]);
      const rk = { ...TM.rockAt(x, z), hp: max, max };
      rk.blocks = genBlocks(seed, rk, ores);
      rocks.push(rk); taken.add(k);
    } else if (roll < pTree) { trees.push(TM.treeAt(x, z)); taken.add(k); }
  }
  // 小さな島で木が 1 本も出なかった時は、まん中のそばに少しだけ（はだかの島にしない）
  for (let k = 0; k < 8 && trees.length < 2; k++) {
    const a = k * 2.4, rr = k ? Math.min(3, isl.r * 0.35) : 0;
    const sp = TM.spotIn(TM.tileOf(isl.x + Math.cos(a) * rr), TM.tileOf(isl.z + Math.sin(a) * rr));
    const kk = TM.tileOf(sp.x) + ',' + TM.tileOf(sp.z);
    if (taken.has(kk) || IS.shoreDist(isl, sp.x, sp.z) < 2.6 || (isl.traits && !flatAround(world, sp.x, sp.z, 2)) || nearBridge(sp.x, sp.z, 4) || near(rocks, sp.x, sp.z, 2) || near(trees, sp.x, sp.z, 2.5)) continue;
    trees.push(TM.treeAt(sp.x, sp.z)); taken.add(kk);
  }
  // 家を建てる区画：島のまん中のまわりの輪（岸から 10 以上・橋のたもとの外）。小さな島はなし
  //   北の島（半径 32 に 10 と 18 の輪）と同じ形で、島の大きさに合わせて輪を縮める
  //   小さめの島（半径 26 未満）は輪を少し外へ・岸からの幅を少し狭く。周りの島は、まわり 2 ブロックが平らな所だけ（家が段や水の上に出ない）
  if (isl.r >= 15) {
    const small = isl.r < 26;
    const rings = small ? [[isl.r * 0.3, 6, 0.3], [isl.r * 0.56, 9, 0.1]] : [[isl.r * 0.33, 6, 0.3], [isl.r * 0.6, 10, 0.1]];
    if (isl.r >= 34) rings.push([isl.r * 0.78, 14, 0.2]);
    if (isl.traits) rings.push([isl.r * 0.18, 4, 0.9], [isl.r * 0.46, 8, 0.6]); // 池・入り江・丘でつぶれる分の、予備の輪
    for (const [rr, n, off] of rings) for (let i = 0; i < n; i++) {
      const a = off + (i / n) * Math.PI * 2, p = { x: +(isl.x + Math.cos(a) * rr).toFixed(2), z: +(isl.z + Math.sin(a) * rr).toFixed(2), island: isl.id };
      if (IS.shoreDist(isl, p.x, p.z) >= (small ? 6 : 8.5) && !nearBridge(p.x, p.z, 7) && (!isl.traits || flatAround(world, p.x, p.z, 2)) && !near(plots, p.x, p.z, 6.5)) plots.push(p); // 区画どうしは 6.5 あける
    }
  }
  // 周りの島で区画が 8 つに足りない時（小さな島・池や岩山のある島）は、平らな所を格子で探して足す（まん中に近い順）
  if (isl.traits && isl.r >= 15 && plots.length < 8) {
    const cand = [];
    for (let gz = isl.z - isl.r; gz <= isl.z + isl.r; gz += 3) for (let gx = isl.x - isl.r; gx <= isl.x + isl.r; gx += 3) cand.push({ x: +gx.toFixed(2), z: +gz.toFixed(2), island: isl.id });
    cand.sort((a, b) => Math.hypot(a.x - isl.x, a.z - isl.z) - Math.hypot(b.x - isl.x, b.z - isl.z));
    for (const p of cand) {
      if (plots.length >= 8) break;
      if (IS.shoreDist(isl, p.x, p.z) >= 6 && !nearBridge(p.x, p.z, 7) && flatAround(world, p.x, p.z, 2) && !near(plots, p.x, p.z, 6.5)) plots.push(p);
    }
  }
  // 大きめの島（半径 24 以上）は、輪のかわりに通りの町：橋のたもとから島のまん中を通る大通りと、まん中で交わる横の道。家は道の両側に交互に、道を向いて並ぶ
  const stp = isl.r >= 24 ? streetPlots(world, isl) : null;
  if (stp && stp.plots.length >= 6) { plots.length = 0; plots.push(...stp.plots); isl.street = stp.street; }
  // 区画と通りの上の木と岩はよける
  const free = (o) => !plots.some((p) => Math.hypot(p.x - o.x, p.z - o.z) < (isl.street ? 6 : 3.2)) && !onStreet(isl, o.x, o.z, 2.2);
  const T = trees.filter(free), K = rocks.filter(free);
  world.trees.push(...T); world.rocks.push(...K); world.plots.push(...plots);
  return { trees: T, rocks: K, plots };
}

// 拠点（村のまん中）が決まった時の、はじまり島の区画：拠点のまわりの輪（半径 12・19・26・33・40。33・40 は広げた岸の内側）。
//   岸から 12 未満・池・海べの特別な場所・橋のたもと・草むらにかかる区画は使わない。北の島の区画は今のまま
function basePlots(world, c) {
  const main = world.islands[0];
  const out = [];
  const ring = (r, n, off) => { for (let i = 0; i < n; i++) { const a = off + (i / n) * Math.PI * 2; out.push({ x: +(c.x + Math.cos(a) * r).toFixed(2), z: +(c.z + Math.sin(a) * r * 0.92).toFixed(2) }); } };
  ring(12, 8, 0.2); ring(19, 12, 0.05); ring(26, 16, 0.3); ring(33, 20, 0.12); ring(40, 24, 0.22);
  for (const [r, n, off] of bigRings(main)) ring(r, n, off); // 大きな島：もっと外の輪（平らな所の中だけ使う）
  const sp = world.special || {};
  const coastPts = [sp.coast, sp.coast2, sp.coast3].filter(Boolean);
  const pond = world.pond;
  const ok = (p) => IS.shoreDist(main, p.x, p.z) >= 12
    && IS.inFlat(world, p.x, p.z, 7) // 大きな島：丘・川・浜には建てない
    && !(pond && Math.hypot(p.x - pond.x, p.z - pond.z) < pond.r + 3.5)
    && !coastPts.some((q) => Math.hypot(q.x - p.x, q.z - p.z) < 9)
    && !(world.bridges || []).some((b) => IS.bridgeDist(b, p.x, p.z) < 7)
    && !(world.bushes || []).some((b) => Math.hypot(b.x - p.x, b.z - p.z) < 3.5)
    && (Math.hypot(p.x - c.x, p.z - c.z) < 30 || !(world.rocks || []).some((r) => r.hp > 0 && Math.hypot(r.x - p.x, r.z - p.z) < 2.6)); // 外の輪は岩の上をよける
  return out.filter(ok).concat((world.plots || []).filter((p) => p.island));
}

// 前の大きさ（半径 50）で作った world.json の、はじまり島の区画に、広げた岸の内側の輪（33・40）を足す（tools/store.js が読む時に呼ぶ）。
//   後ろに足すだけなので、今の区画の番号（建物の plot）は変わらない。今の区画から 4 以内の所は足さない。何度呼んでも同じ
function extendMainPlots(world) {
  if (!world || world.layout !== 'island' || !Array.isArray(world.plots) || !world.islands) return world;
  const c = world.square ? { x: world.square.x, z: world.square.z } : { x: 0, z: -1 };
  const add = basePlots(world, c).filter((p) => !p.island && Math.hypot(p.x - c.x, p.z - c.z) > 30);
  for (const p of add) if (!world.plots.some((q) => !q.island && Math.hypot(q.x - p.x, q.z - p.z) < 4)) world.plots.push(p);
  return world;
}

// ---------- 橋の向こうの島の通りの町 ----------
// 大通り：橋のたもと（向こう岸）から島のまん中を通って奥の岸の手前まで。横の道：まん中で直角に交わる。
//   家は道の両側に、道から 6.3（家の奥行きの半分＋前の小道＋道のはばの半分）はなれて、10.5 おきに（はじまり島の通りと同じ）。左右で半分ずらす（千鳥）。扉は道を向く
//   isl.street = { lines: [[a, b], …] }（js/world3d.js の islandRoads が道をしく）
const segDist = (a, b, x, z) => { const vx = b.x - a.x, vz = b.z - a.z, L2 = vx * vx + vz * vz || 1, u = Math.max(0, Math.min(1, ((x - a.x) * vx + (z - a.z) * vz) / L2)); return Math.hypot(a.x + vx * u - x, a.z + vz * u - z); };
function onStreet(isl, x, z, d) { return !!(isl.street && isl.street.lines.some(([a, b]) => segDist(a, b, x, z) < d)); }
function streetPlots(world, isl) {
  const br = (world.bridges || []).find((b) => b.to === isl.id) || (world.bridges || []).find((b) => b.from === isl.id);
  if (!br) return null;
  const e = br.to === isl.id ? br.b : br.a, c = { x: isl.x, z: isl.z };
  const L0 = Math.hypot(c.x - e.x, c.z - e.z) || 1, u = { x: (c.x - e.x) / L0, z: (c.z - e.z) / L0 }, n = { x: -u.z, z: u.x };
  const r2 = (v) => +v.toFixed(2);
  // 道の端は岸から 4 手前まで
  const reach = (o, d) => { let t = 0; while (t < isl.r * 2 && IS.shoreDist(isl, o.x + d.x * (t + 1), o.z + d.z * (t + 1)) >= 4) t += 1; return t; };
  const far = reach(c, u), sideA = reach(c, n), sideB = reach(c, { x: -n.x, z: -n.z });
  const main = [{ x: r2(e.x), z: r2(e.z) }, { x: r2(c.x + u.x * far), z: r2(c.z + u.z * far) }];
  const cross = [{ x: r2(c.x - n.x * sideB), z: r2(c.z - n.z * sideB) }, { x: r2(c.x + n.x * sideA), z: r2(c.z + n.z * sideA) }];
  const street = { lines: [main, cross] };
  const plots = [];
  const ok = (p) => IS.shoreDist(isl, p.x, p.z) >= 5.5 && !plots.some((q) => Math.hypot(q.x - p.x, q.z - p.z) < 9.5)
    && street.lines.every(([a, b]) => segDist(a, b, p.x, p.z) >= 6.2) && !(world.bridges || []).some((b) => IS.bridgeDist(b, p.x, p.z) < 6);
  const row = (o, d, len, side, off) => { // 道 o + d*t の、side（+1/-1）の側に
    for (let t = off; t <= len; t += 10.5) {
      const sp = { x: o.x + d.x * t, z: o.z + d.z * t }, nn = { x: -d.z * side, z: d.x * side };
      const p = { x: r2(sp.x + nn.x * 6.3), z: r2(sp.z + nn.z * 6.3) };
      if (ok(p)) plots.push({ ...p, island: isl.id, rot: +Math.atan2(sp.x - p.x, sp.z - p.z).toFixed(3) });
    }
  };
  // 大通り（橋の側から）・横の道（まん中から両側へ）。まん中の交わる所の 4 すみはあける
  row(e, u, L0 + far, 1, 6); row(e, u, L0 + far, -1, 11.25);
  for (const s of [1, -1]) { const d = { x: n.x * s, z: n.z * s }; row(c, d, s > 0 ? sideA : sideB, 1, 10.5); row(c, d, s > 0 ? sideA : sideB, -1, 15.75); }
  return { plots, street };
}
// もう開いている島（前の輪の区画のまま）を通りの町に直す。その島の区画にまだ建物がない時だけ。区画の番号は前の島の区画を使い回して、足りない分は後ろに足す。
//   通りと区画の上の木と岩は取りのぞく（tools/store.js が読む時に呼ぶ。何度呼んでも同じ）
function relayoutIslands(world) {
  if (!world || !Array.isArray(world.plots) || !world.islands) return world;
  for (const isl of world.islands) {
    if (isl.id === MAIN || !isl.open || isl.street || isl.r < 24) continue;
    const idx = world.plots.map((p, i) => (p.island === isl.id ? i : -1)).filter((i) => i >= 0);
    if (!idx.length || world.buildings.some((b) => idx.includes(b.plot) || IS.shoreDist(isl, b.x, b.z) > 0)) continue;
    const stp = streetPlots(world, isl);
    if (!stp || stp.plots.length < 6) continue;
    isl.street = stp.street;
    stp.plots.forEach((p, k) => { if (k < idx.length) world.plots[idx[k]] = p; else world.plots.push(p); });
    for (const i of idx.slice(stp.plots.length).reverse()) world.plots[i] = { ...world.plots[i], island: isl.id + ':old' }; // 余った前の区画は使わない（番号は残す）
    const clear = (o) => onStreet(isl, o.x, o.z, 2.2) || stp.plots.some((p) => Math.hypot(p.x - o.x, p.z - o.z) < 6);
    world.trees = world.trees.filter((t) => !clear(t));
    world.rocks = world.rocks.filter((r) => !clear(r));
  }
  return world;
}

// 小屋の自動追加（sim.js の autoHut）で、はじまり島がうまった時に使う区画：橋のかかった（open の）島の、まだ使っていない区画。
//   先に開いた島から、橋のたもと（向こう岸）に近い順。となりの建物から gap 以上あける。扉は島のまん中を向く。なければ null
function islandHutPlot(world, used, gap = 7.6) {
  const open = (world.islands || []).filter((i) => i.id !== MAIN && IS.isOpen(i));
  const built = (world.bridges || []).filter((b) => b.built);
  let best = null, bd = Infinity;
  (world.plots || []).forEach((p, i) => {
    if (!p.island || used.has(i)) return;
    const isl = open.find((o) => o.id === p.island);
    if (!isl || !world.buildings.every((o) => Math.hypot(o.x - p.x, o.z - p.z) >= gap)) return;
    const ends = built.filter((b) => b.to === isl.id);
    // 橋のたもとから島のまん中への道（js/world3d.js の islandRoads）をふさがない：道の線から 5 以内には建てない
    const onWay = (e) => { const vx = isl.x - e.x, vz = isl.z - e.z, L2 = vx * vx + vz * vz || 1, u = Math.max(0, Math.min(1, ((p.x - e.x) * vx + (p.z - e.z) * vz) / L2)); return Math.hypot(e.x + vx * u - p.x, e.z + vz * u - p.z) < 5; };
    if (built.some((b) => (b.to === isl.id && onWay(b.b)) || (b.from === isl.id && onWay(b.a)))) return;
    // 先に開いた島から（北の島がうまってから次の島へ）。同じ島の中は橋のたもとに近い順
    const d = (+isl.open || 0) * 1e4 + (ends.length ? Math.min(...ends.map((b) => Math.hypot(b.b.x - p.x, b.b.z - p.z))) : Math.hypot(p.x - isl.x, p.z - isl.z));
    if (d < bd) { bd = d; best = { x: p.x, z: p.z, plot: i, rot: p.rot ?? +Math.atan2(-(p.x - isl.x), -(p.z - isl.z)).toFixed(3), island: isl.id }; }
  });
  return best;
}

// 町割り（config.townPlan）が変わった時の引っ越し（tools/store.js が読む時に呼ぶ。何度呼んでも同じ）
//   ・仕事の区が動いて区の外に出た、または小屋の区画の上になった仕事の建物（動物の柵など）は、今の仕事の区のあいている場所へ。柵の動物もいっしょに
//   ・これから建てる予定地（config.townPlan.soon：教会など）の上の木と岩は取りのぞく
function applyPlan(world, config) {
  const TP = require('../js/townplan.js');
  if (!world || !config || !TP.planOn(world, config)) return world;
  const D = config.townPlan.districts && config.townPlan.districts.work;
  if (D) {
    const c = TP.districtCenter(world, config, 'work'), R = TP.districtR(D), homeSlots = TP.planSlots(world, config).filter((h) => h.zone === 'home');
    for (const b of world.buildings) {
      if (TP.zoneOf(config, b.type) !== 'work' || !/^work:/.test(String(b.plot)) || (Math.hypot(b.x - c.x, b.z - c.z) <= R && !homeSlots.some((h) => Math.hypot(h.x - b.x, h.z - b.z) < 8))) continue;
      const s = TP.pickSlot({ ...world, buildings: world.buildings.filter((o) => o !== b) }, config, 'work', { near: world.square });
      if (!s) continue;
      const dx = s.x - b.x, dz = s.z - b.z;
      for (const a of world.animals || []) if (a.pen === b.id) { a.x = +(a.x + dx).toFixed(2); a.z = +(a.z + dz).toFixed(2); }
      Object.assign(b, { x: s.x, z: s.z, plot: s.id, rot: s.rot });
    }
  }
  const soon = TP.soonSites(world, config);
  if (soon.length) {
    const on = (o) => soon.some((q) => Math.hypot(q.x - o.x, q.z - o.z) < q.r + 1.5);
    world.trees = (world.trees || []).filter((t) => !on(t));
    world.rocks = (world.rocks || []).filter((r) => !on(r));
  }
  return world;
}

module.exports = { applyPlan, islandHutPlot, streetPlots, relayoutIslands, buildIslandWorld, basePlots, extendMainPlots, populateIsland, seaIslands, seaBridges, SEA_ISLES, MAIN, NORTH, FARLAND };

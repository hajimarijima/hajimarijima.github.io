'use strict';
// 博物館（毎日の更新の中。tools/sim.js から呼ぶ）。決まりは js/museum.js（サイト・受け口と共通）。数は data/config.json の museum。
//   ・村人が unlockVillagers 人になった日の朝、島の在庫（state.res）に cost があれば、町割りの「みんなの区」に自動で建てる（島に 1 つ）
//     足りなければ足りた朝に建つ。それまでは場所（state.museum.site）だけ決めて取っておく（町の 3D は「建設中」の足場を出す）
//   ・建ったあと：受け口（/play/donate）が積んだ寄贈（data/inbox/play.json の donate）を、時刻の早い順に並べる。
//     同じ物は最初の 1 人だけ。寄贈した物は持ち物から 1 つ減らす。1 人 1 日 perDay 点まで
//   ・寄贈した人の名前は data/museum.json・町の歴史（「〇〇さんがサメを寄贈した」）・本人の日記に残す
//   ・全部うまったら「博物館コンプリート」の行事
const MU = require('../js/museum.js');
const WS = require('../js/workshop.js');

const KEEP_SEEN = 400, KEEP_LOG = 80;
// play.donate：{ 日付: { 村人: [{ id, item, at }] } } → 平らな列
function donationsOf(play) {
  const out = [];
  for (const [date, m] of Object.entries((play && play.donate) || {})) for (const [v, list] of Object.entries(m || {})) for (const d of Array.isArray(list) ? list : []) if (d && d.id && d.item) out.push({ id: String(d.id), v, item: String(d.item), at: d.at || null, date });
  return out;
}

// S：sim の世界（config・state・life・villagers・world・museum）。
//   pickSite()：建てる場所（{ x, z, rot, plot, label } | null）。spend(r, n)・res：島の在庫。addBuilding(b)：world.buildings に入れて、まわりの木と岩をどける
function stepMuseum(S, { day, active, play = null, hist = () => {}, first = () => {}, diary = () => {}, pickSite = () => null, res = {}, spend = () => false, addBuilding = null, crew = () => [] }) {
  const config = S.config, MC = MU.museumCfg(config), state = S.state;
  if (!config.museum || MC.enabled === false) return null;
  const B = (config.buildings || {})[MC.build];
  if (!B) return null;
  const M = S.museum && typeof S.museum === 'object' ? S.museum : {};
  M.items = M.items && typeof M.items === 'object' ? M.items : {};
  M.seen = Array.isArray(M.seen) ? M.seen : [];
  M.log = Array.isArray(M.log) ? M.log : [];
  M.complete = M.complete || 0;
  S.museum = M;
  const mu = state.museum && typeof state.museum === 'object' ? state.museum : (state.museum = { open: 0 });
  const nameOf = (k) => { const v = active.find((x) => x.key === k) || (S.villagers || []).find((x) => x.key === k); return v ? v.display : k; };
  const itName = (it) => WS.wsName(config, it);
  // 建っていない：場所を取っておき、人数と材料がそろった朝に建てる
  if (!MU.museumIsOpen(mu)) {
    mu.open = 0; mu.need = MC.unlockVillagers; mu.have = active.length;
    if (!mu.site) { const s = pickSite(); if (s) mu.site = s; }
    if (active.length < MC.unlockVillagers || !mu.site) return mu;
    const cost = MC.cost || B.cost || {};
    const lack = Object.entries(cost).filter(([r, n]) => (res[r] || 0) + 1e-9 < n).map(([r]) => r);
    if (lack.length) {
      if (!mu.wait) { mu.wait = day; hist('event', `村人が${MC.unlockVillagers}人になった。${B.name}を建てたいけれど、島の在庫の材料が足りない（木材 ${cost.wood || 0}・石 ${cost.stone || 0} いる）。そろった朝に建てる。`, { museum: 'wait' }); }
      mu.lack = lack;
      return mu;
    }
    for (const [r, n] of Object.entries(cost)) if (n > 0) spend(r, n);
    const id = MC.build + '_' + ((S.world && S.world.buildings) || []).length;
    const builders = crew();
    const b = { id, type: MC.build, x: mu.site.x, z: mu.site.z, plot: mu.site.plot, rot: mu.site.rot ?? 0, day, builders, auto: true };
    if (addBuilding) addBuilding(b);
    delete mu.wait; delete mu.lack;
    mu.open = day; mu.building = id;
    hist('build', `村人が${MC.unlockVillagers}人になったので、島の在庫の木材 ${cost.wood || 0}・石 ${cost.stone || 0} で${mu.site.label || 'みんなの区'}に${B.name}が建った。明日から、遊ぶの「寄贈」で魚・鉱石・宝物を寄贈できる（寄贈した人の名前が展示に残る）。`, { building: id, buildingType: MC.build, museum: 'open', auto: true });
    first('museum_open', `${day}日目、島に${B.name}ができた。`, { museum: 'open' });
    for (const v of active) diary(v.key, `島に${B.name}ができた。何を寄贈しようかな。`);
    return mu;
  }
  // 建っている：寄贈を並べる（sim は朝いちばんに settleMuseum で持ち物から取っておく。ここでは歴史と日記に書く）
  const got = S._museumGot || settleMuseum(S, { day, active, play });
  delete S._museumGot;
  const stats = { ok: 0, failed: 0 };
  for (const r of got) {
    if (!r.ok) { stats.failed++; continue; }
    stats.ok++;
    const who = nameOf(r.v), nm = itName(r.item);
    const big = r.item === MC.center;
    hist('museum', `${who}さんが${nm}を${B.name}に寄贈した。${big ? '水そうのまん中に大きく飾られた！' : ''}`, { who: [r.v], item: r.item, room: MU.museumRoomOf(config, r.item) });
    diary(r.v, `${B.name}に${nm}を寄贈した。展示の札に自分の名前が出ている。`);
  }
  const pg = MU.museumProgress(config, M);
  if (pg.complete && !M.complete) {
    M.complete = day;
    hist('event', `${B.name}の展示が全部うまった！ 博物館コンプリート！ 島じゅうでお祝いした（${pg.total} 点）。`, { museum: 'complete' });
    first('museum_complete', `${day}日目、${B.name}の展示が全部そろった。`, { museum: 'complete' });
    for (const v of active) diary(v.key, `${B.name}の展示が全部そろった。島じゅうでお祝いした。`);
  }
  mu.have = active.length; mu.n = pg.n; mu.total = pg.total;
  if (M.complete) mu.complete = M.complete;
  M.day = day;
  return { ...mu, today: stats };
}

// 寄贈を並べる（持ち物から 1 つずつ取り、data/museum.json に名前つきで入れる）。博物館が建っている時だけ。
//   sim.js は 1 日の動き（村人がチェストへ荷物を運ぶ）より前の朝いちばんに呼ぶ：きのう遊んで持ち物に入った物を、運ぶ前に寄贈できるように
function settleMuseum(S, { day, active, play = null }) {
  const config = S.config, MC = MU.museumCfg(config);
  if (!config.museum || MC.enabled === false || !MU.museumIsOpen(S.state.museum)) return [];
  const M = S.museum && typeof S.museum === 'object' ? S.museum : (S.museum = {});
  M.items = M.items && typeof M.items === 'object' ? M.items : {};
  M.seen = Array.isArray(M.seen) ? M.seen : [];
  M.log = Array.isArray(M.log) ? M.log : [];
  const nameOf = (k) => { const v = active.find((x) => x.key === k) || (S.villagers || []).find((x) => x.key === k); return v ? v.display : k; };
  const seen = new Set(M.seen);
  const list = donationsOf(play).filter((d) => !seen.has(d.id));
  const activeSet = new Set(active.map((v) => v.key));
  const take = (k, it) => { const L = S.life[k]; return !!(activeSet.has(k) && L && Array.isArray(L.inv) && WS.takeFrom(L.inv, it, 1)); };
  // 1 日の数は、もう並べた分（同じ日付）も数える
  const done = {};
  for (const e of M.log) if (e.ok) done[e.v + '|' + e.date] = (done[e.v + '|' + e.date] || 0) + 1;
  const pre = list.filter((d) => (done[d.v + '|' + d.date] || 0) >= MC.perDay);
  const rest = list.filter((d) => !pre.includes(d));
  const got = [...pre.map((d) => ({ ...d, ok: false, why: 'limit' })), ...MU.settleDonations(config, M, rest, take, { day, nameOf })];
  for (const r of got) {
    seen.add(r.id);
    M.log.push({ id: r.id, v: r.v, item: r.item, date: r.date, day, ok: r.ok, ...(r.why ? { why: r.why } : {}) });
    if (r.ok) { const L = S.life[r.v]; if (L) L.donated = MU.donatedOf(L) + 1; }
  }
  M.seen = [...seen].slice(-KEEP_SEEN);
  M.log = M.log.slice(-KEEP_LOG);
  return got;
}

module.exports = { stepMuseum, settleMuseum, donationsOf };

'use strict';
// 野菜畑（テスト）の毎日の更新。tools/sim.js から呼ぶ。決まりは js/workshop.js の「野菜畑」（vegStage・gardenRun。受け口・遊ぶページと共通）。
//   1) 遊ぶページの操作（受け口の /play/farm。その日の記録 pd の farm）を、時刻の順に区画へ当てる（当てた id は garden.seen に残し、二度当てない）。
//      収穫した野菜は受け口がもう持ち物に入れている（pd の gains → tools/workshop.js）。ここは区画を変えるだけ。
//   2) 畑の係の毎日の仕事（係がその日に遊ぶページで来なかった区画）：実ってから ripeKeep 日たった区画は収穫して島のチェストへ、
//      耕してある区画には季節の野菜をまき、草の区画は耕し、2 日水をやっていない区画には水をやる（雨の日は雨が水やり）。
//   3) きょうの仕事の順番（garden.log）を書く：町の画面（js/garden3d.js）は、この時刻に係が歩いて行って耕す・まく・水やり・収穫を見せる。
//   見た目の段階は書かない（まいた日から何日たったかで、画面がその場で決める）。書くのは区画が変わった時だけ。
const WS = require('../js/workshop.js');

// 区画の並び（js/garden3d.js の PLOT と同じ 3 列 × 2 段）。id は g0..g5（前の段 g0〜g2、うしろの段 g3〜g5）
const PLOTS = 6;
// 置く所：博物館の横（tools の確かめで、道・家・柵・教会の予定地・小屋の区画とぶつからない所を選んだ）
const SITE = { x: -41, z: -9, rot: 2.273 };
// 畑（柵 12.2 × 9.4）と右の直売所をおおう四角の中か（畑の中の座標で見る）。木を生やさない・抜く所
function inGarden(GD, x, z, pad = 0.8) {
  if (!GD) return false;
  const c = Math.cos(GD.rot || 0), s = Math.sin(GD.rot || 0), dx = x - GD.x, dz = z - GD.z, lx = dx * c - dz * s, lz = dx * s + dz * c;
  return lx > -6.1 - pad && lx < 9.6 + pad && Math.abs(lz) < 4.7 + pad;
}

// はじめて置く畑。係の 2 人で交互に持つ。どの区画も耕したばかりの土（何もまいていない。見本の野菜は置かない）
function newGarden(config, today) {
  const G = WS.gardenCfg(config), staff = G.staff.map((s) => s.key);
  const own = (i) => staff[i % Math.max(1, staff.length)] || null;
  const plots = Array.from({ length: PLOTS }, (_, i) => ({ id: 'g' + i, owner: own(i), tilled: today, crop: null, sown: null, wet: [] }));
  return { ...SITE, plots, seen: [], log: { date: null, acts: [] } };
}

// 遊ぶページの操作：{ 日付: { 村人: { farm: [{ id, t, plot, crop?, at }] } } } から、まだ当てていない物を時刻の順に
function farmOpsOf(play) {
  const out = [];
  for (const [d, m] of Object.entries((play && play.days) || {})) for (const [k, r] of Object.entries(m || {})) for (const o of (r && r.farm) || []) if (o && o.id) out.push({ d, k, o });
  return out.sort((a, b) => String(a.o.at || '').localeCompare(String(b.o.at || '')));
}

// 毎日の更新。S：sim の状態（config・world・state・life）。返す：{ applied, auto: [仕事], harvested: { 野菜: 数 } }
function stepGarden(S, { day, date, play = null, hist = () => {}, diary = () => {}, rain = false } = {}) {
  const config = S.config, G = WS.gardenCfg(config), world = S.world;
  if (!G.on) return null;
  const today = WS.dayNo(date);
  if (!world.garden) world.garden = newGarden(config, today);
  const GD = world.garden;
  if (Array.isArray(world.trees)) world.trees = world.trees.filter((t) => !inGarden(GD, t.x, t.z)); // 畑と直売所の上の木は抜く（js/garden3d.js の柵・直売所の広さ）
  GD.seen = Array.isArray(GD.seen) ? GD.seen : [];
  const seen = new Set(GD.seen), nm = (it) => WS.wsName(config, it), who = (k) => ((S.villagers || []).find((v) => v.key === k) || { display: k }).display;
  const res = { applied: 0, failed: 0, auto: [], harvested: {} };
  // 1) 遊ぶページの操作
  //   受け口は村人ごとのキー（gd:<日付>:<村人>）なので、時刻が同じ操作の順はわからない。当たらなかった分は、ほかが当たったあとにもう一度ためす
  let pend = [];
  for (const x of farmOpsOf(play)) {
    if (seen.has(x.o.id)) continue;
    seen.add(x.o.id);
    if (WS.gardenShapeBad(config, [x.o])) { res.failed++; continue; }
    pend.push(x);
  }
  const done = [];
  for (let moved = true; moved && pend.length;) {
    moved = false;
    pend = pend.filter((x) => {
      const { d, k, o } = x;
      const r = WS.gardenRun(config, GD.plots, WS.dayNo(d), [{ t: o.t, plot: o.plot, ...(o.t === 'sow' ? { crop: o.crop } : {}) }], k);
      if (!r.ok) return true;
      GD.plots = r.plots; res.applied++; moved = true; done.push({ k, a: r.acts[0] });
      return false;
    });
  }
  res.failed += pend.length;
  for (const { k, a } of done) {
    if (a.t === 'harvest') diary(k, `野菜畑で${nm(a.crop)}を${a.n}個収穫した。`);
    else if (a.t === 'sow') diary(k, `野菜畑に${nm(a.crop)}の種をまいた。`);
    else if (a.t === 'till') diary(k, '野菜畑の土を耕した。');
    else diary(k, '野菜畑に水をやった。');
  }
  // 2) 係の毎日の仕事（係のいない区画は、いる係が受け持つ）
  const staff = G.staff.map((s) => s.key).filter((k) => !S.life || S.life[k]);
  const acts = [];
  if (staff.length) {
    const season = WS.seasonOf(date), rot = (G.rotation && G.rotation[season]) || Object.keys(G.crops);
    GD.plots.forEach((p, i) => {
      const k = p.owner && staff.includes(p.owner) ? p.owner : staff[i % staff.length];
      const s = WS.vegStage(config, p, today);
      let op = null;
      if (s.st === 'ripe' && s.age - s.need >= G.ripeKeep) op = { t: 'harvest' };
      else if (s.st === 'tilled' && p.tilled < today) op = { t: 'sow', crop: rot[(i + Math.floor(today / 3)) % rot.length] };
      else if (s.st === 'grass') op = { t: 'till' };
      else if (['seed', 'sprout', 'grow'].includes(s.st) && !rain && !p.wet.some((w) => w >= today - 1)) op = { t: 'water' };
      if (!op) return;
      const r = WS.gardenRun(config, GD.plots, today, [{ ...op, plot: p.id }], p.owner || k, {});
      if (!r.ok) return;
      GD.plots = r.plots;
      const a = r.acts[0];
      acts.push({ ...a, who: k });
      if (a.t === 'harvest') { const store = S.state.store || (S.state.store = {}); store[a.crop] = (store[a.crop] || 0) + a.n; res.harvested[a.crop] = (res.harvested[a.crop] || 0) + a.n; diary(k, `${G.role}として野菜畑の${nm(a.crop)}を${a.n}個収穫し、島のチェストに入れた。`); }
      else if (a.t === 'sow') diary(k, `${G.role}として野菜畑に${nm(a.crop)}の種をまいた。`);
      else if (a.t === 'till') diary(k, `${G.role}として野菜畑を耕した。`);
      else diary(k, `${G.role}として野菜畑に水をやった。`);
    });
    // 雨の日は雨が水やり（育っている区画みんな）
    if (rain) GD.plots = GD.plots.map((p) => (['seed', 'sprout', 'grow'].includes(WS.vegStage(config, p, today).st) && !p.wet.includes(today) ? { ...p, wet: [...p.wet, today].slice(-12) } : p));
  }
  res.auto = acts;
  // 3) きょうの仕事の順番：朝は水やり（8 時から）、昼前に耕す・まく、夕方に収穫（農業の人の 1 日：朝に水やり、昼に耕す、夕方に収穫）
  const H0 = { water: 8, till: 10, sow: 11, harvest: 15 }, used = {};
  GD.log = { date, acts: acts.map((a) => { const h = H0[a.t] + (used[a.t] = (used[a.t] ?? -1) + 1) % 2; return { ...a, h }; }) };
  if (Object.keys(res.harvested).length) hist('garden', `${G.name}で${Object.entries(res.harvested).map(([it, n]) => `${nm(it)} ${n} 個`).join('・')}がとれた（${staff.map(who).join('さん・')}さん）。`, { who: staff });
  GD.seen = [...seen].slice(-400);
  return res;
}

module.exports = { stepGarden, newGarden, farmOpsOf, inGarden, SITE, PLOTS };

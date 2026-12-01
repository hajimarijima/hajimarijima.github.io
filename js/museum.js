// 博物館（魚・鉱石・宝物を寄贈して並べる建物）の決まり。three.js も DOM も使わない。
//   サイト（museum.html・遊ぶの「寄贈」・町の 3D）・毎日の更新（tools/museum.js）・テストで共通。
//   受け口（tools/webhook/worker.mjs の /play/donate）は 1 つのファイルで置くので、同じ確かめを中に持つ（数は config.museum から読む）。
// 数は data/config.json の "museum"：
//   unlockVillagers 人になった日の朝の更新で、島の在庫（チェスト）から cost を使って自動で建つ（足りなければ足りた朝）。島に 1 つ
//   rooms：部屋ごとに並べる物。まん中に大きく置く物は center（サメ）
//   perDay：1 人が 1 日に寄贈できる数。同じ物は最初の 1 人だけ（同じ朝なら押した時刻が早い人）。寄贈したら持ち物から 1 つ減る
// data/museum.json（公開）：{ items: { 物: { by: 村人, name: 名前, day, at } }, complete: 日 | 0, seen: [当てた寄贈の id], log: [...] }
// state.museum（公開）：{ open: 建った日 | 0, need, have, site: { x, z, rot, plot, label }, building: id, wait: 材料が足りない }

export const MUSEUM_DEF = { enabled: true, unlockVillagers: 150, perDay: 3, build: 'hakubutsukan', cost: { wood: 60, stone: 40 }, rooms: {}, center: null };
export const museumCfg = (config) => ({ ...MUSEUM_DEF, ...((config && config.museum) || {}) });
export const museumIsOpen = (m) => !!(m && m.open > 0);
// 部屋の順と中身：[{ id, name, items: [物] }]
export function museumRooms(config) {
  return Object.entries(museumCfg(config).rooms || {}).map(([id, r]) => ({ id, name: (r && r.name) || id, items: Array.isArray(r && r.items) ? r.items.slice() : [] }));
}
// 並べる物ぜんぶ（重ならない）
export function museumItems(config) { const s = []; for (const r of museumRooms(config)) for (const it of r.items) if (!s.includes(it)) s.push(it); return s; }
export const museumRoomOf = (config, item) => (museumRooms(config).find((r) => r.items.includes(item)) || {}).id || null;
// 寄贈できるか（受け口・画面・テストで同じ）。だめな時は理由の短い言葉、よい時は null
//   M：data/museum.json、today：きょう寄贈した [{ item }]、have：持っている数
export function donateAsk(config, stMuseum, M, today, item, have) {
  const MC = museumCfg(config);
  if (MC.enabled === false || !museumIsOpen(stMuseum)) return 'closed';
  if (typeof item !== 'string' || !museumItems(config).includes(item)) return 'bad item';
  if (M && M.items && M.items[item]) return 'taken';
  const t = Array.isArray(today) ? today : [];
  if (t.some((x) => x && x.item === item)) return 'again';
  if (t.length >= MC.perDay) return 'limit';
  if (!(have > 0)) return 'no item';
  return null;
}
export const DONATE_WHY = { closed: '博物館はまだ建っていません', 'bad item': '博物館に並べない物です', taken: 'もうほかの人が寄贈しました', again: 'きょうはもう寄贈しました', limit: 'きょうの寄贈はおしまいです', 'no item': '持っていません' };
// 持ち物の中で、まだ博物館にない物（寄贈タブに出す物）：[[物, 数]]。pending：きょう押した物
export function donatable(config, M, counts, pending = []) {
  const have = M && M.items ? M.items : {};
  return museumItems(config).filter((it) => !have[it] && !pending.includes(it) && (counts[it] || 0) > 0).map((it) => [it, counts[it]]);
}
// うまった数・全部の数
export function museumProgress(config, M) {
  const all = museumItems(config), have = (M && M.items) || {};
  const n = all.filter((it) => have[it]).length;
  return { n, total: all.length, complete: all.length > 0 && n === all.length };
}
// 同じ朝に集まった寄贈を決める（時刻の早い順。同じ物は最初の 1 人だけ・1 人 1 日 perDay まで）。
//   list：[{ id, v, item, at, date }]、take(v, item)：持ち物から 1 つとれたら true
//   返す：[{ ...寄贈, ok, why? }]（M.items は書きかえる）
export function settleDonations(config, M, list, take, { day = 0, nameOf = (k) => k } = {}) {
  const MC = museumCfg(config), all = museumItems(config);
  M.items = M.items && typeof M.items === 'object' ? M.items : {};
  const per = {}, out = [];
  const sorted = list.slice().sort((a, b) => String(a.at || '').localeCompare(String(b.at || '')) || String(a.id || '').localeCompare(String(b.id || '')));
  for (const d of sorted) {
    const pk = d.v + '|' + (d.date || '');
    let why = null;
    if (!all.includes(d.item)) why = 'bad item';
    else if (M.items[d.item]) why = 'taken';
    else if ((per[pk] || 0) >= MC.perDay) why = 'limit';
    else if (!take(d.v, d.item)) why = 'no item';
    if (why) { out.push({ ...d, ok: false, why }); continue; }
    per[pk] = (per[pk] || 0) + 1;
    M.items[d.item] = { by: d.v, name: nameOf(d.v), day, at: d.at || null };
    out.push({ ...d, ok: true });
  }
  return out;
}
// 見本（?demo=1 の画面だけ。本番のデータは使わない・書かない）
export function demoMuseum(config) {
  const by = [['fish_same', 'sample1', 'ミナト'], ['fish_aji', 'sample2', 'ハル'], ['fish_saba', 'sample3', 'ソラ'], ['fish_funa', 'sample2', 'ハル'], ['fish_tai', 'sample4', 'ツムギ'], ['cobble', 'sample3', 'ソラ'], ['iron', 'sample1', 'ミナト'], ['old_coin', 'sample4', 'ツムギ'], ['pearl', 'sample5', 'リク']];
  const all = museumItems(config);
  return { demo: true, items: Object.fromEntries(by.filter(([it]) => all.includes(it)).map(([it, k, name], i) => [it, { by: k, name, day: 30 + i, at: null }])), complete: 0 };
}
// 寄贈した数（村人の L.donated）
export const donatedOf = (L) => Math.floor(Number(L && L.donated) || 0);

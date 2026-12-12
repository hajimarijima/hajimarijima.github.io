// 工房（持ち物をチェストへ送る・道具を作る・交換所・宝箱・熟練度）の決まり。three.js も DOM も使わない。
//   サイト（js/play/bag.js）・毎日の更新（tools/workshop.js）・テストで共通。
//   受け口（tools/webhook/worker.mjs）は 1 つのファイルで置けるよう、下の「ここから〜ここまで」を同じ文字のまま持つ
//   （書きかえたら node tools/sync_workshop.js で写す。テストで同じか確かめる）。
// 持ち物を増やす・減らすのは、受け口（その場の確かめ・宝箱の中身の抽選）と毎日の更新（本当に持ち物を動かす）だけ。画面は結果を見せるだけ。
// 数は data/config.json の "workshop"（交換の表・解放の条件・宝箱の中身と確率・激レアの出方）と items の stack（1 枠に重ねられる数）・rarity。

// ==== 工房の決まり：ここから（worker.mjs にも同じ物） ====
export const WS_DEF = { perDay: 20, keepDays: 8 };
export const wsCfg = (config) => ({ ...WS_DEF, ...((config && config.workshop) || {}) });
export const WS_TIER_ORDER = ['hand', 'wood', 'stone', 'iron', 'gold', 'diamond'];
// 道具か（wood_axe → { kind: 'axe', tier: 'wood' }）
export function wsTool(item) { const m = /^(?:(wood|stone|iron|gold|diamond)_)?(axe|pickaxe|hoe|shovel|sword|fishing_rod)$/.exec(item || ''); return m ? { kind: m[2], tier: m[1] || 'wood' } : null; }
export const wsItem = (config, item) => (config && config.items && Object.prototype.hasOwnProperty.call(config.items, item) ? config.items[item] : null);
export const wsName = (config, item) => (wsItem(config, item) || {}).name || item;
export const isLegend = (config, item) => (wsItem(config, item) || {}).rarity === 'legend';
// 1 枠に重ねられる数（items の stack。道具は重ねない）
export function stackOf(config, item) {
  if (wsTool(item)) return 1;
  const it = wsItem(config, item), def = (config && config.inventory && config.inventory.stack) || 64;
  return Math.max(1, Math.min(def, (it && it.stack) || def));
}
export function countOf(inv, item) { let n = 0; for (const s of inv || []) if (s && s.item === item && !wsTool(s.item)) n += s.n || 0; return n; }
export function invCounts(inv) { const o = {}; for (const s of inv || []) if (s && !wsTool(s.item)) o[s.item] = (o[s.item] || 0) + (s.n || 0); return o; }
// 入るだけ入れて、入らなかった数を返す（同じ物の枠を先に埋め、あとは空いた枠へ。1 枠は stackOf まで）
export function addTo(inv, slots, item, n, config) {
  if (wsTool(item)) return n;
  while (inv.length < slots) inv.push(null);
  const st = stackOf(config, item);
  for (let i = 0; i < slots && n > 0; i++) { const s = inv[i]; if (s && s.item === item && s.n < st) { const k = Math.min(n, st - s.n); s.n += k; n -= k; } }
  for (let i = 0; i < slots && n > 0; i++) if (!inv[i]) { const k = Math.min(n, st); inv[i] = { item, n: k }; n -= k; }
  return n;
}
// n 個とる（足りなければ何もしないで false）。うしろの枠から
export function takeFrom(inv, item, n) {
  if (!(n > 0) || countOf(inv, item) < n) return false;
  for (let i = inv.length - 1; i >= 0 && n > 0; i--) { const s = inv[i]; if (s && s.item === item && !wsTool(s.item)) { const k = Math.min(n, s.n); s.n -= k; n -= k; if (!s.n) inv[i] = null; } }
  return true;
}
// 交換の「どれでも」：@fish（魚）・@legend（激レア）
export const WS_GROUPS = { '@fish': '魚（どれでも）', '@legend': '激レア（どれでも）' };
const inGroup = (config, g, item) => (g === '@fish' ? /^fish_/.test(item) : g === '@legend' ? isLegend(config, item) : item === g);
export const groupCount = (config, inv, g) => Object.entries(invCounts(inv)).reduce((a, [k, n]) => a + (inGroup(config, g, k) ? n : 0), 0);
// そのグループで持っている物（多い物から）[[物, 数]]。画面の「えらぶ」にも使う
export const groupItems = (config, inv, g) => Object.entries(invCounts(inv)).filter(([k]) => inGroup(config, g, k)).sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1));
// 「どれでも」の自動の選び方：多い物から n 個 { 物: 数 }
export function groupAuto(config, inv, g, n) {
  const out = {};
  for (const [k, have] of groupItems(config, inv, g)) { if (n <= 0) break; const m = Math.min(n, have); out[k] = m; n -= m; }
  return out;
}
// pick（{ 物: 数 }）があれば、そのグループの分はその通りに出す（合計がちょうど n でないとだめ）。なければ多い物から
function takeGroup(config, inv, g, n, pick = null) {
  if (!g.startsWith('@')) return takeFrom(inv, g, n);
  if (groupCount(config, inv, g) < n) return false;
  const mine = pick ? Object.entries(pick).filter(([k]) => inGroup(config, g, k)) : [];
  const plan = mine.length ? mine : Object.entries(groupAuto(config, inv, g, n));
  if (plan.reduce((a, [, m]) => a + m, 0) !== n) return false;
  for (const [k, m] of plan) if (!takeFrom(inv, k, m)) return false;
  return true;
}
// 余った数（stackOf より多い枠）を、空いた枠へ分ける（消さない。空きがなければそのまま持つ）
export function splitOver(inv, slots, config) {
  while (inv.length < slots) inv.push(null);
  for (let i = 0; i < inv.length; i++) {
    const s = inv[i]; if (!s || wsTool(s.item)) continue;
    const st = stackOf(config, s.item);
    while (s.n > st) { const j = inv.findIndex((x, k) => !x && k < slots); if (j < 0) break; const k = Math.min(st, s.n - st); inv[j] = { item: s.item, n: k }; s.n -= k; }
  }
  return inv;
}

// ---------- 道具を作る（材料は自分の持ち物から。原木 → 板 → 棒は足りない時に自動で） ----------
// counts（{ 物: 数 }）で recipe を作れるか。{ ok, after（使ったあとの数）, missing }
export function craftUse(counts, recipe, CC) {
  const s = { ...counts }, inter = (CC && CC.intermediates) || { planks: { from: { log: 1 }, makes: 4 }, stick: { from: { planks: 2 }, makes: 4 } }, missing = {};
  const take = (it, n) => { const have = s[it] || 0, k = Math.min(have, n); s[it] = have - k; return n - k; };
  let planks = 0, sticks = 0;
  for (const [it, n] of Object.entries(recipe.from || {})) {
    if (it === 'planks') planks += n; else if (it === 'stick') sticks += n;
    else { const left = take(it, n); if (left) missing[it] = (missing[it] || 0) + left; }
  }
  const stLeft = take('stick', sticks);
  if (stLeft) { const b = Math.ceil(stLeft / inter.stick.makes); planks += b * inter.stick.from.planks; s.stick = (s.stick || 0) + b * inter.stick.makes - stLeft; }
  const plLeft = take('planks', planks);
  if (plLeft) { const b = Math.ceil(plLeft / inter.planks.makes), lack = take('log', b * inter.planks.from.log); if (lack) missing.log = (missing.log || 0) + lack; else s.planks = (s.planks || 0) + b * inter.planks.makes - plLeft; }
  for (const k of Object.keys(s)) if (!s[k]) delete s[k];
  return Object.keys(missing).length ? { ok: false, missing } : { ok: true, after: s };
}
// その道具のレシピが開いているか。開いていれば null、まだなら { text, badge, tier }
export function recipeLock(config, key, L) {
  const CC = (config && config.crafting) || {}, r = CC.recipes && CC.recipes[key];
  if (!r) return { text: 'ない道具' };
  const U = wsCfg(config).unlock || {};
  if ((U.start || []).includes(key)) return null;
  const BG = (config && config.badges) || {}, badge = (U.kinds || {})[r.tool], B = BG.list && BG.list[badge], bn = B ? B.name : badge;
  const have = L && L.badges && Number.isInteger(L.badges[badge]) ? L.badges[badge] : -1, names = BG.tierNames || ['銅', '銀', '金', 'ダイヤ'];
  if (r.tier === 'wood') {
    if (((L && L.level) || 1) >= (U.woodLevel || 1) || have >= 0) return null;
    return { text: `Lv${U.woodLevel} か「${bn}」の銅バッジで作れる`, badge, tier: 0, level: U.woodLevel };
  }
  const need = (U.tiers || {})[r.tier];
  if (!Number.isInteger(need)) return { text: '今は作れない' };
  return have >= need ? null : { text: `「${bn}」の${names[need]}バッジで作れる`, badge, tier: need };
}
// バッジ（熟練度）の数（js/combat.js の badgeCount と同じ）と、次の段まで
export function wsBadgeCount(L, stat) { let v = L; for (const p of String(stat).split('.')) v = v == null ? undefined : v[p]; if (Array.isArray(v)) return v.length; if (v && typeof v === 'object') v = v.total; return Math.floor(Number(v) || 0); }
export function badgeNext(config, L) {
  const BG = (config && config.badges) || {}, out = [];
  for (const [id, B] of Object.entries(BG.list || {})) {
    if (B.founder || !Array.isArray(B.tiers)) continue;
    const n = wsBadgeCount(L || {}, B.stat), tier = B.tiers.reduce((t, x, i) => (n >= x ? i : t), -1), next = B.tiers[tier + 1];
    out.push({ id, name: B.name, unit: B.unit || '', note: B.note || '', count: n, tier, next: next ?? null, nextTier: next == null ? null : tier + 1, left: next == null ? 0 : next - n });
  }
  return out;
}

// ---------- トレード（掲示板。出した物は島があずかる。画面 js/play/trade.js・受け口の /play/trade・毎日の更新 tools/market.js） ----------
// 品と数は [[物, 数]]。物は持ち物の物か 'coin'（島コイン。持ち物の枠ではなく L.coin の数。今はまだだれも持っていない）
// 頼みは工房と同じ列（wk:）に積む。持ち物を本当に動かすのは毎日の更新：
//   { t: 'mpost', pid, give, want, to? } 出す（give をあずける。to は指名した相手）
//   { t: 'mtake', pid, pay } 受ける（pay＝募集のほしい物をあずける。朝、押した時刻が早い 1 人だけ入れかえ、ほかの人には返す）
//   { t: 'mcancel', pid } 取り下げ（朝に give を返す）
export const MK_DEF = { open: 3, postPerDay: 5, takePerDay: 5, days: 3, fromDay: 3, kinds: 3, maxN: 999, coinMax: 99999, keepDone: 40 };
export const mkCfg = (config) => ({ ...MK_DEF, ...((config && config.market) || {}) });
export const MK_COIN = 'coin';
export const MK_OPS = ['mpost', 'mtake', 'mcancel'];
export const mkName = (config, it) => (it === MK_COIN ? '島コイン' : wsName(config, it));
// 出せる物か（道具・耐久のある物・noTrade の物・market.deny は出せない。バッジ・称号は持ち物ではないので出せない）
export function mkItemOk(config, it) {
  if (it === MK_COIN) return true;
  const I = typeof it === 'string' ? wsItem(config, it) : null;
  return !!I && !wsTool(it) && !I.noTrade && !I.durability && !(mkCfg(config).deny || []).includes(it);
}
// 品と数の並びが正しいか（1〜kinds 種類・同じ物は 1 回・数は 1〜maxN、コインは 1〜coinMax）。正しければ null、だめならわけ
export function mkListBad(config, list) {
  const K = mkCfg(config), seen = new Set();
  if (!Array.isArray(list) || !list.length || list.length > K.kinds) return '品の数がちがう';
  for (const e of list) {
    if (!Array.isArray(e) || e.length !== 2) return '形がちがう';
    const [it, n] = e;
    if (!mkItemOk(config, it)) return `${typeof it === 'string' ? mkName(config, it).slice(0, 20) : '?'}は出せない`;
    if (seen.has(it)) return '同じ物が 2 回ある';
    seen.add(it);
    if (!Number.isInteger(n) || n < 1 || n > (it === MK_COIN ? K.coinMax : K.maxN)) return '数がちがう';
  }
  return null;
}
export const mkText = (config, list) => (list || []).map(([it, n]) => `${mkName(config, it)}${n > 1 ? ` ${n}` : ''}`).join('・');
export const mkHave = (L, inv, it) => (it === MK_COIN ? Math.max(0, Math.floor(Number(L && L.coin) || 0)) : countOf(inv, it));
// あずける：list を inv（と L.coin）からとる。足りなければ何もとらずに { why }。とれたら { coin: 減るコインの数 }
function mkHold(config, L, inv, list) {
  for (const [it, n] of list) if (mkHave(L, inv, it) < n) return { why: `${mkName(config, it)}が足りない` };
  let coin = 0;
  for (const [it, n] of list) if (it === MK_COIN) coin += n; else takeFrom(inv, it, n);
  return { coin };
}
// 返す・渡す：list を L の持ち物へ入れる（コインは L.coin へ）。入らなかった分 [[物, 数]] を返す
export function mkGive(config, L, list) {
  const slots = L.slots || (L.inv || []).length || 3, over = [];
  L.inv = L.inv || [];
  for (const [it, n] of list || []) {
    if (it === MK_COIN) { L.coin = mkHave(L, null, MK_COIN) + n; continue; }
    const left = addTo(L.inv, slots, it, n, config);
    if (left) over.push([it, left]);
  }
  return over;
}
// ---------- マーケット（取引所。掲示板の募集のうち ex: 1 の物＝品 1 種類 ⇄ 島コイン。画面 js/play/market.js） ----------
//   出品＝{ give: [[品, n]], want: [['coin', 1 個の値段 × n]] }・買い注文＝{ give: [['coin', 値段 × n]], want: [[品, n]] }。1 個の値段は整数
//   買う・売る（mtake）は 1 件まるごと。毎日の更新（tools/market.js）が、値段の合う出品と買い注文を自動で決める（数が合わなければ残りは並んだまま。値段は先に出ていた方）
//   受け取るコインから手数料（fee）を引く。注文（出す・買う／売る・取り下げ）は 1 日 perDay 回まで。頼みには ex: 1 が付く（受け口が付ける）
//   on：みんなに出す。staff：管理者（staff・localhost の見本）だけに画面を出す
export const EX_DEF = { on: false, staff: true, fee: 0.05, perDay: 3, open: 5, days: 7, maxUnit: 9999, keepDone: 60, keepDays: 30 };
export const exCfg = (config) => ({ ...EX_DEF, ...((config && config.market && config.market.ex) || {}) });
export function exOrder(p) {
  if (!p || !Array.isArray(p.give) || !Array.isArray(p.want) || p.give.length !== 1 || p.want.length !== 1) return null;
  const [g, gn] = p.give[0] || [], [w, wn] = p.want[0] || [];
  const mk = (side, item, n, coin) => (typeof item === 'string' && item !== MK_COIN && Number.isInteger(n) && n > 0 && Number.isInteger(coin) && coin > 0 && coin % n === 0 ? { side, item, n, coin, unit: coin / n } : null);
  if (g !== MK_COIN && w === MK_COIN) return mk('sell', g, gn, wn);
  if (g === MK_COIN && w !== MK_COIN) return mk('buy', w, wn, gn);
  return null;
}
// 注文として正しいか（品 1 種類とコイン・値段は 1〜maxUnit・指名なし）。正しければ null
export function exBad(config, p) {
  const o = exOrder(p);
  if (!o) return 'マーケットの形がちがう';
  if (o.unit > exCfg(config).maxUnit) return '値段が高すぎる';
  if (p.to != null) return 'マーケットは指名できない';
  return null;
}
export const exNet = (config, c) => c - Math.floor(c * exCfg(config).fee); // 受け取るコイン（手数料を引いた後）
// 頼んでよいか（受け口がその場で確かめる）。よければ null、だめならわけ
//   ctx：{ v, me（村人の行。joinedDay）, day（町の今の日）, board（data/market.json の posts）, pend（まだ朝に入っていない自分の頼み）, todayOps（きょう積んだ自分の頼み）, isVillager(key), exOk（マーケットを使える人か） }
//   マーケットの注文（ask.ex か、募集が ex）は、掲示板とは別に数える（同時に ex.open 件・1 日 ex.perDay 回。取り下げも 1 回）
export function mkAskBad(config, ask, ctx) {
  const K = mkCfg(config), X = exCfg(config), board = ctx.board || [], pend = ctx.pend || [], todays = ctx.todayOps || [];
  if (!ctx.me || ctx.me.staff) return '島の村人だけ';
  if (!((ctx.me.joinedDay || 0) + K.fromDay - 1 <= (ctx.day || 0))) return `島に来て ${K.fromDay} 日目から`;
  const cancelled = new Set(pend.filter((o) => o && o.t === 'mcancel').map((o) => o.pid));
  const p = ask.t === 'mpost' ? null : board.find((x) => x.id === ask.pid);
  const ex = ask.t === 'mpost' ? !!ask.ex : !!(p && p.ex);
  if (ex) {
    if (!ctx.exOk) return 'マーケットはまだ準備中';
    if (todays.filter((o) => o && o.ex).length >= X.perDay) return `マーケットの注文は 1 日 ${X.perDay} 回まで`;
  }
  if (ask.t === 'mpost') {
    if (ex) {
      const bad = exBad(config, ask);
      if (bad) return bad;
      const open = board.filter((x) => x.by === ctx.v && x.ex && !cancelled.has(x.id)).length + pend.filter((o) => o && o.t === 'mpost' && o.ex).length;
      return open >= X.open ? `マーケットの注文は同時に ${X.open} 件まで` : null;
    }
    if (ask.to != null) { if (ask.to === ctx.v) return '自分は指名できない'; if (!ctx.isVillager || !ctx.isVillager(ask.to)) return 'いない村人'; }
    const open = board.filter((x) => x.by === ctx.v && !x.ex && !cancelled.has(x.id)).length + pend.filter((o) => o && o.t === 'mpost' && !o.ex).length;
    if (open >= K.open) return `出せるのは同時に ${K.open} 件まで`;
    if (todays.filter((o) => o && o.t === 'mpost' && !o.ex).length >= K.postPerDay) return `出せるのは 1 日 ${K.postPerDay} 件まで`;
    return null;
  }
  if (!p) return 'もうない募集';
  if (ask.t === 'mcancel') return p.by !== ctx.v ? '自分の募集ではない' : cancelled.has(p.id) ? 'もう取り下げた' : null;
  if (ask.t !== 'mtake') return '形がちがう';
  if (p.by === ctx.v) return '自分の募集';
  if (p.to && p.to !== ctx.v) return 'ほかの人への申し込み';
  if (pend.some((o) => o && o.t === 'mtake' && o.pid === p.id)) return 'もう交換を押した';
  if (!ex && todays.filter((o) => o && o.t === 'mtake' && !o.ex).length >= K.takePerDay) return `受けられるのは 1 日 ${K.takePerDay} 件まで`;
  return null;
}

// ---------- 島コイン（config.coin。数えるのは受け口の /play/coin。画面は数を出すだけ。L.coin に入れるのは毎日の更新） ----------
// もらう：ミッション（その日の遊びの回数がとどいたら 1 回ずつ）・お店や施設の仕事（時給 × 働いた時間 ＋ 売れた数 × sale）。1 日にもらえるのは dayMax 枚まで
// 使う：ルーレット（かけた分を出して、当たれば倍）・メダル（price.medal = [島コイン, メダル]）・お薬・ガチャ（着せ替え・インテリア）
// 数はみんな仮。持ち主が決めたら config.coin を書きかえる（ここは書かなかった時の値）
export const COIN_DEF = {
  on: false, dayMax: 300, workMaxH: 3, workStepMin: 15,
  slots: 5, // いつも出しておくミッションの数
  missions: [ // ここから出る（はじめの 5 つは前から）
    { id: 'fish3', name: '釣りを 3 回', stat: 'fish', n: 3, coin: 20 },
    { id: 'treasure', name: '宝探しをする', stat: 'treasure', n: 1, coin: 15 },
    { id: 'chore3', name: 'おてつだいを 3 回', stat: 'chores', n: 3, coin: 15 },
    { id: 'arcade', name: 'ゲーセンで遊ぶ', stat: 'arcade', n: 1, coin: 10 },
    { id: 'fish5', name: '釣りを 5 回', stat: 'fish', n: 5, coin: 30 },
    { id: 'fish1', name: '釣りを 1 回', stat: 'fish', n: 1, coin: 10 },
    { id: 'chore1', name: 'おてつだいを 1 回', stat: 'chores', n: 1, coin: 10 },
    { id: 'chore5', name: 'おてつだいを 5 回', stat: 'chores', n: 5, coin: 25 },
    { id: 'spin3', name: 'ルーレットを 3 回', stat: 'spins', n: 3, coin: 15 },
  ],
  jobs: {
    lemonshop: { name: 'レモンティー屋', hour: 20, sale: 3, sales: [2, 6] },
    bakery: { name: 'パン屋', hour: 20, sale: 3, sales: [2, 6] },
    hospital: { name: '病院', hour: 30, sale: 5, sales: [0, 3] },
    pharmacy: { name: '薬局', hour: 25, sale: 2, sales: [1, 5] },
    arcade: { name: 'ゲームセンター', hour: 20, sale: 1, sales: [3, 10] },
    stadium: { name: '競技場', hour: 20, sale: 2, sales: [1, 6] },
    zoo: { name: '動物園', hour: 20, sale: 2, sales: [1, 6] },
    fishspot: { name: '釣り場', hour: 15, sale: 2, sales: [1, 5] },
    shop: { name: '店', hour: 20, sale: 2, sales: [2, 6] },
    inn: { name: '宿屋', hour: 20, sale: 4, sales: [0, 3] },
    onsen: { name: '温泉', hour: 20, sale: 2, sales: [1, 5] },
    library: { name: '図書館', hour: 15, sale: 0, sales: [0, 0] },
    school: { name: '学校', hour: 15, sale: 0, sales: [0, 0] },
  },
  price: { medal: [100, 10], medicine: 10, gachaLook: 300, gachaRoom: 300, forge: [100, 200, 400] }, // forge：冒険の装備を 作る・★2 へ強化・★3 へ強化（12/12 本人「装備を作る・強化する時もコインがいる」）
  roulette: { min: 1, max: 100, perDay: 50 }, // 1 回に賭ける合計の枚数の幅・1 日に回せる数
  runner: { perRun: 30, perDay: 100, maxSpeed: 16, perM: 0.25 }, // 島ダッシュ：1 回・1 日にもらえる島コイン、1 秒に走れる m・1 m あたりのコインの数の上限（ありえない記録をはねる）
  gacha: { rate: { N: 70, R: 25, SR: 4.2, SSR: 0.8 }, roomRate: { N: 66, R: 28, SR: 5, SSR: 1 }, skinRate: 0.18, dupBack: 20 }, // 段の確率は gacha_test.html と同じ（着せ替え・インテリア）。持っている物が出たら dupBack 枚もどす
};
export function coinCfg(config) {
  const c = (config && config.coin) || {};
  return { ...COIN_DEF, ...c, price: { ...COIN_DEF.price, ...(c.price || {}) }, roulette: { ...COIN_DEF.roulette, ...(c.roulette || {}) }, runner: { ...COIN_DEF.runner, ...(c.runner || {}) }, gacha: { ...COIN_DEF.gacha, ...(c.gacha || {}) }, jobs: c.jobs || COIN_DEF.jobs, missions: c.missions || COIN_DEF.missions };
}
// ミッション（12/10 本人）：いつも 5 つ（day.ms = [{ id, b }]。b はその枠に出た時の回数）。できて島コインを受け取ったら、その枠にすぐ次のミッションがランダムで出る（同じ物がまた出てもよい）。
//   1 日にもらえるのは dayMax（300）枚まで。とどいたら「今日のミッションはおしまい」。はじめの 5 つは一覧の前から（見本・テストで同じになる）
const MS_ONCE = { treasure: 1, arcade: 1 }; // 1 日 1 回しか増えない回数（もう増えない時は次に出さない）
const msVal = (day, st) => (day && day[st] === true ? 1 : Number(day && day[st]) || 0);
export function coinMissionSlots(config, day, rnd = Math.random) {
  const C = coinCfg(config), pool = C.missions, n = C.slots || 5;
  const pick = () => { const ok = pool.filter((m) => !(MS_ONCE[m.stat] && msVal(day, m.stat) >= 1)); const m = ok[Math.floor(rnd() * ok.length)] || pool[0]; return { id: m.id, b: msVal(day, m.stat) }; };
  if (!Array.isArray(day.ms)) day.ms = pool.slice(0, n).map((m) => ({ id: m.id, b: 0 }));
  day.ms = day.ms.filter((s) => s && pool.some((m) => m.id === s.id));
  while (day.ms.length < n) day.ms.push(pick());
  return pick;
}
// 回数がとどいた枠 [{ k, id, name, coin }]（書きかえない）
export function coinMissionsDue(config, day) {
  const C = coinCfg(config), ms = Array.isArray(day && day.ms) ? day.ms : C.missions.slice(0, C.slots || 5).map((m) => ({ id: m.id, b: 0 }));
  if (coinRoom(config, day) <= 0) return [];
  return ms.map((s, k) => { const m = C.missions.find((q) => q.id === s.id); return m && msVal(day, m.stat) - s.b >= m.n ? { k, id: m.id, name: m.name, coin: m.coin } : null; }).filter(Boolean);
}
// とどいた枠の島コインを受け取り（earn(m) がもらえた枚数を返す）、その枠に次のミッションを出す。もらった物 [{ id, name, coin }]
export function coinMissionStep(config, day, earn, rnd = Math.random) {
  const pick = coinMissionSlots(config, day, rnd), out = [];
  for (const d of coinMissionsDue(config, day)) { if (coinRoom(config, day) <= 0) break; const got = earn(d); (day.mis = day.mis || []).push(d.id); out.push({ id: d.id, name: d.name, coin: got }); day.ms[d.k] = pick(); }
  return out;
}
// きょうまだもらえる島コイン（dayMax から、きょうもらった分 day.coinIn を引く）
export const coinRoom = (config, day) => Math.max(0, coinCfg(config).dayMax - (Number(day && day.coinIn) || 0));
// 働いた分：分（min）を workStepMin ごとに切り捨て、1 日 workMaxH 時間まで。売れた数は 1 時間ごとに sales の間（rnd で決める）
export function coinWorkPay(config, job, min, doneMin, rnd) {
  const C = coinCfg(config), J = C.jobs[job];
  if (!J) return null;
  const step = Math.max(1, C.workStepMin), left = Math.max(0, C.workMaxH * 60 - (doneMin || 0));
  const m = Math.min(left, Math.floor(Math.max(0, min) / step) * step);
  const [a, b] = Array.isArray(J.sales) ? J.sales : [0, 0];
  let sold = 0; const hours = m / 60;
  for (let h = 0; h < Math.ceil(hours); h++) { const part = Math.min(1, hours - h); sold += Math.round((a + Math.floor(rnd() * (b - a + 1))) * part); }
  return { min: m, sold, wage: Math.round(J.hour * hours), bonus: sold * (J.sale || 0) };
}
// ガチャ：段（N・R・SR・SSR）を rate で引く
export function coinGachaRank(config, rnd, kind = 'look') {
  const G = coinCfg(config).gacha, R = kind === 'room' ? G.roomRate : G.rate, ks = Object.keys(R); let sum = 0; for (const k of ks) sum += R[k];
  let r = rnd() * sum; for (const k of ks) { r -= R[k]; if (r < 0) return k; } return ks[ks.length - 1];
}
// ルーレット（ゲーセンの台と同じ決まり。js/play/roulette.js）：赤／黒・偶数／奇数・1〜18／19〜36 は 2 倍、数字 1 つは 36 倍。0 は数字だけ
export const RL_RED = [1, 3, 5, 7, 9, 12, 14, 16, 18, 19, 21, 23, 25, 27, 30, 32, 34, 36];
export const RL_TYPES = ['red', 'black', 'even', 'odd', 'low', 'high', 'num'];
export function rlWins(bet, n) {
  const k = bet.type, a = bet.amt;
  if (k === 'num') return n === bet.n ? a * 36 : 0;
  if (n === 0) return 0;
  const red = RL_RED.includes(n), ok = k === 'red' ? red : k === 'black' ? !red : k === 'even' ? n % 2 === 0 : k === 'odd' ? n % 2 === 1 : k === 'low' ? n <= 18 : n >= 19;
  return ok ? a * 2 : 0;
}
// 賭け [{ type, n?, amt }] が正しければ合計の枚数、だめなら 0
export function rlBetsTotal(config, bets) {
  const R = coinCfg(config).roulette;
  if (!Array.isArray(bets) || !bets.length || bets.length > 40) return 0;
  let t = 0;
  for (const b of bets) { if (!b || !RL_TYPES.includes(b.type) || !Number.isInteger(b.amt) || b.amt < 1 || (b.type === 'num' && !(Number.isInteger(b.n) && b.n >= 0 && b.n <= 36))) return 0; t += b.amt; }
  return t >= R.min && t <= R.max ? t : 0;
}
// 回す：0〜36 を rnd で 1 つ。back は払い戻し（賭けた分もふくむ）
export function coinRoulette(config, bets, rnd) {
  const n = Math.min(36, Math.floor(rnd() * 37));
  return { n, back: bets.reduce((s, b) => s + rlWins(b, n), 0) };
}
// その段の中から 1 つ（cat は data/gacha.json：look / room は [id, 名前, 段, 場所]）。着せ替えは skinRate の割合でスキン（その段にあれば）
export function coinGachaPick(config, cat, kind, rank, rnd) {
  const all = ((cat && cat[kind]) || []).filter((x) => Array.isArray(x) && x[2] === rank);
  let list = all;
  if (kind === 'look') { const skins = all.filter((x) => x[3] === 'skin'), rest = all.filter((x) => x[3] !== 'skin'); list = skins.length && rnd() < coinCfg(config).gacha.skinRate ? skins : rest.length ? rest : skins; }
  if (!list.length) return null;
  const x = list[Math.min(list.length - 1, Math.floor(rnd() * list.length))];
  return { id: x[0], name: x[1], rank: x[2], slot: x[3] };
}
export const COIN_SRC = { mission: 'ミッション', work: 'お仕事', roulette: 'ルーレット', medal: 'メダル', medicine: 'お薬', gacha: 'ガチャ', invite: '招待', arcade: 'ゲームセンター', runner: '島ダッシュ', tools: '道具', forge: '冒険の装備', park: '遊園地', super: 'スーパー', onsen: '温泉', care: 'お世話のミッション' };

// ---------- 1 つの頼み（op）を持ち物に当てる ----------
// op：{ t: 'send', items: [[物, 数]] } チェストへ送る・{ t: 'craft', recipe } 作る・{ t: 'trade', trade, times } 交換・{ t: 'open', got: [物, 数], tier } 宝箱を開けた（中身は受け口が先に決めた）
//     { t: 'gain', items, src } 遊ぶで手に入れた物（受け口が、釣れた時・宝を掘った時・おてつだいをぜんぶした時に積む）。頼みと同じ列に時刻の順で並ぶ
//     防具とストーン：{ t: 'armor', part, mat, holes, aid }・{ t: 'wear' | 'scrap', armor }・{ t: 'socket', armor, hole, stone }・{ t: 'unsocket', armor, hole }・{ t: 'crush', stone }・{ t: 'reroll', stone, lock?, mods }
//     （holes・aid・mods は受け口が決める。gain の stones・open の stone は見つけたストーン）
// L（村人の持ち物 inv・枠 slots・badges・level）を書きかえる（できた時だけ）。store があればチェストへ入れる。{ ok, why?, text?, toStore? }
export function applyOp(config, L, op, store = null) {
  const slots = L.slots || (L.inv || []).length || 3, inv = (L.inv || []).map((s) => (s ? { ...s } : null)), toStore = {};
  while (inv.length < slots) inv.push(null);
  const fail = (why) => ({ ok: false, why });
  const nm = (k) => wsName(config, k);
  if (!op || typeof op !== 'object') return fail('形がちがう');
  let text = '', gear = null; // 防具とストーン（L.kit）。さわった時だけ書きもどす
  if (GEAR_OPS.includes(op.t)) {
    gear = gearOf(L);
    const r = applyGear(config, inv, gear, op, L);
    if (!r.ok) return r;
    L.inv = inv; L.kit = gear;
    return { ok: true, text: r.text, toStore };
  }
  const addStones = (list) => { if (!list) return true; if (!Array.isArray(list) || list.length > 4 || !list.every((s) => stoneOk(config, s))) return false; gear = gear || gearOf(L); for (const s of list) gearAddStone(config, gear, s); return true; };
  if (op.t === 'send') {
    const list = Array.isArray(op.items) ? op.items : [];
    if (!list.length || list.length > 12) return fail('形がちがう');
    for (const [it, n] of list) {
      if (!wsItem(config, it) || wsTool(it) || !Number.isInteger(n) || n < 1 || n > 999) return fail('送れない物');
      if (!takeFrom(inv, it, n)) return fail(`${nm(it)}が足りない`);
      toStore[it] = (toStore[it] || 0) + n;
    }
    text = list.map(([it, n]) => `${nm(it)}${n > 1 ? ` ${n} 個` : ''}`).join('・');
  } else if (op.t === 'craft') {
    const CC = (config && config.crafting) || {}, r = CC.recipes && CC.recipes[op.recipe], T = r && wsTool(op.recipe);
    if (!r || !T) return fail('ない道具');
    const lock = recipeLock(config, op.recipe, L);
    if (lock) return fail(lock.text);
    const cur = inv.findIndex((s) => s && wsTool(s.item) && wsTool(s.item).kind === T.kind);
    if (cur >= 0 && WS_TIER_ORDER.indexOf(wsTool(inv[cur].item).tier) >= WS_TIER_ORDER.indexOf(T.tier)) return fail('同じか、もっと良い物を持っている');
    const before = invCounts(inv), p = craftUse(before, r, CC);
    if (!p.ok) return fail('材料が足りない：' + Object.entries(p.missing).map(([k, n]) => `${nm(k)} あと ${n}`).join('・'));
    for (const k of Object.keys(before)) { const d = before[k] - (p.after[k] || 0); if (d > 0) takeFrom(inv, k, d); }
    if (cur >= 0) { toStore[inv[cur].item] = 1; inv[cur] = null; } // 前の道具は島のチェストへ
    for (const [k, n] of Object.entries(p.after)) { const d = n - (before[k] || 0); if (d > 0 && addTo(inv, slots, k, d, config) > 0) return fail('持ち物がいっぱい'); }
    const j = inv.findIndex((s, i) => !s && i < slots);
    if (j < 0) return fail('持ち物がいっぱい');
    const dur = ((CC.tiers || {})[T.tier] || {}).durability || 30;
    inv[j] = { item: op.recipe, dur, max: dur };
    text = nm(op.recipe);
  } else if (op.t === 'trade') {
    const T = (wsCfg(config).trades || []).find((x) => x.id === op.trade), times = op.times == null ? 1 : op.times;
    if (!T) return fail('ない交換');
    if (!Number.isInteger(times) || times < 1 || times > 10) return fail('形がちがう');
    if (T.need) { const have = L.badges && Number.isInteger(L.badges[T.need.badge]) ? L.badges[T.need.badge] : -1; if (have < T.need.tier) return fail('まだ交換できない'); }
    // pick：「どれでも」で何を出すか（{ 物: 数 }。なければ多い物から）
    let pick = null;
    if (op.pick != null) {
      const groups = Object.keys(T.give || {}).filter((g) => g.startsWith('@'));
      const e = op.pick && typeof op.pick === 'object' && !Array.isArray(op.pick) ? Object.entries(op.pick) : null;
      if (!e || !e.length || e.length > 30 || e.some(([k, m]) => !Number.isInteger(m) || m < 1 || m > 999 || !groups.some((g) => inGroup(config, g, k)))) return fail('形がちがう');
      pick = op.pick;
    }
    for (const [g, n] of Object.entries(T.give || {})) if (!takeGroup(config, inv, g, n * times, pick)) return fail(pick && g.startsWith('@') ? `えらんだ${WS_GROUPS[g] || nm(g)}が合わない` : `${WS_GROUPS[g] || nm(g)}が足りない`);
    for (const [it, n] of Object.entries(T.get || {})) {
      if (wsTool(it)) { const dur = ((((config && config.crafting) || {}).tiers || {})[wsTool(it).tier] || {}).durability || 30; for (let k = 0; k < n * times; k++) { const j = inv.findIndex((s, i) => !s && i < slots); if (j < 0) return fail('持ち物がいっぱい'); inv[j] = { item: it, dur, max: dur }; } }
      else if (addTo(inv, slots, it, n * times, config) > 0) return fail('持ち物がいっぱい');
    }
    text = Object.entries(T.get || {}).map(([it, n]) => `${nm(it)}${n * times > 1 ? ` ${n * times} 個` : ''}`).join('・');
  } else if (op.t === 'gain') { // 遊ぶで手に入れた（釣れた・宝箱をもらった・激レア）。受け口が積む。入らない分は島のチェストへ（できないことはない）
    const list = Array.isArray(op.items) ? op.items : [];
    const sh = op.shards == null ? 0 : op.shards; // ストーンのかけら（冒険で出た分。受け口が数を確かめて積む）
    if (op.shards != null && (!Number.isInteger(sh) || sh < 1 || sh > 200)) return fail('形がちがう');
    if ((!list.length && !(Array.isArray(op.stones) && op.stones.length) && !sh) || list.length > 12) return fail('形がちがう');
    if (!addStones(op.stones)) return fail('形がちがう'); // 遊びで見つけたストーン
    if (sh) { gear = gear || gearOf(L); gear.shards += sh; }
    if (op.spend != null) { const sp = op.spend; if (!Number.isInteger(sp) || sp < 1 || sp > 100) return fail('形がちがう'); gear = gear || gearOf(L); if (gear.shards < sp) return fail(`ストーンのかけらが足りない（あと ${sp - gear.shards} 個）`); gear.shards -= sp; } // ストーンのかけらを使う（10 個でストーン 1 つ。受け口の /shop/dgshard だけが積む）
    for (const [it, n] of list) {
      if (!wsItem(config, it) || wsTool(it) || !Number.isInteger(n) || n < 1 || n > 99) return fail('形がちがう');
      const left = addTo(inv, slots, it, n, config);
      if (left) toStore[it] = (toStore[it] || 0) + left;
    }
    text = list.map(([it, n]) => `${nm(it)}${n > 1 ? ` ${n} 個` : ''}`).concat((op.stones || []).map(() => 'ストーン'), sh ? [`かけら ${sh} 個`] : []).join('・');
  } else if (op.t === 'eat') { // 村人のお世話（受け口の /play/care だけが積む）：持ち物の食べ物・お薬を 1 つ使う
    const it = op.item, K = careCfg(config);
    if (!(careFood(config, it) || it === K.medicine.item) || !wsItem(config, it)) return fail('形がちがう');
    if (!takeFrom(inv, it, 1)) return fail(`${nm(it)}がない`);
    text = it === K.medicine.item ? `${nm(it)}を飲んだ` : `${nm(it)}を食べた`;
  } else if (op.t === 'open') {
    if (!boxOk(config, op.got)) return fail('中身がちがう');
    if (op.stone != null && !addStones([op.stone])) return fail('中身がちがう');
    if (!takeFrom(inv, 'treasure_box', 1)) return fail('宝箱がない');
    if (addTo(inv, slots, op.got[0], op.got[1], config) > 0) return fail('持ち物がいっぱい');
    text = `${nm(op.got[0])}${op.got[1] > 1 ? ` ${op.got[1]} 個` : ''}${op.stone ? '・ストーン' : ''}`;
  } else if (MK_OPS.includes(op.t)) { // トレード：出す・受けるは持ち物からあずける（返す・入れかえは毎日の更新 tools/market.js）
    if (!(typeof op.pid === 'string' && /^[A-Za-z0-9]{4,24}$/.test(op.pid))) return fail('形がちがう');
    if (op.t === 'mcancel') text = 'トレードの取り下げ';
    else {
      const list = op.t === 'mpost' ? op.give : op.pay;
      const bad = mkListBad(config, list) || (op.t === 'mpost' ? mkListBad(config, op.want) : null);
      if (bad) return fail(bad);
      if (op.t === 'mpost' && op.give.some(([it]) => op.want.some(([w]) => w === it))) return fail('出す物とほしい物が同じ');
      if (op.t === 'mpost' && op.ex) { const xb = exBad(config, op); if (xb) return fail(xb); } // マーケットの注文は品 1 種類 ⇄ コイン
      const h = mkHold(config, L, inv, list);
      if (h.why) return fail(h.why);
      if (h.coin) L.coin = mkHave(L, null, MK_COIN) - h.coin;
      text = mkText(config, list);
    }
  } else if (op.t === 'sell') { // 直売所（野菜畑の横・博物館のとなり）：野菜を島コインに。値段は items の price
    const list = Array.isArray(op.items) ? op.items : [];
    if (!gardenCfg(config).on) return fail('直売所はまだ準備中');
    if (!list.length || list.length > 6) return fail('形がちがう');
    let coin = 0;
    for (const [it, n] of list) {
      const price = sellPrice(config, it);
      if (!price || !Number.isInteger(n) || n < 1 || n > 999) return fail('売れない物');
      if (!takeFrom(inv, it, n)) return fail(`${nm(it)}が足りない`);
      coin += price * n;
    }
    L.coin = mkHave(L, null, MK_COIN) + coin;
    text = list.map(([it, n]) => `${nm(it)}${n > 1 ? ` ${n} 個` : ''}`).join('・') + `（島コイン ${coin}）`;
  } else if (op.t === 'own') { // ガチャで出た着せ替え（L.looks）・インテリアの家具（L.furn = { 'F:id': 個数 }。12/10 本人「当たった家具をそのまま渡す」：レシピにせず、そのまま部屋に置ける）。受け口の /play/coin だけが積む
    const id = String(op.item || ''), key = op.kind === 'room' ? 'furn' : op.kind === 'look' ? 'looks' : null;
    if (!key || !/^(L\d{3}|S\d{1,3}|F:[a-z0-9_]{1,40})$/.test(id) || (key === 'furn') !== id.startsWith('F:')) return fail('形がちがう');
    if (key === 'furn') { const f = L.furn && typeof L.furn === 'object' && !Array.isArray(L.furn) ? { ...L.furn } : {}; f[id] = (f[id] | 0) + 1; L.furn = f; } else { const have = Array.isArray(L[key]) ? L[key] : []; if (!have.includes(id)) L[key] = [...have, id]; }
    text = `${key === 'furn' ? '家具' : '着せ替え'}「${String(op.name || id).slice(0, 30)}」`;
  } else if (op.t === 'coin') { // 島コインが増える・減る（受け口の /play/coin だけが積む。減る時は足りるか確かめる）
    const n = op.n;
    if (!Number.isInteger(n) || n === 0 || Math.abs(n) > 100000 || !COIN_SRC[op.src]) return fail('形がちがう');
    const have = mkHave(L, null, MK_COIN);
    if (n < 0 && have < -n) return fail('島コインが足りない');
    L.coin = have + n;
    text = `${COIN_SRC[op.src]}（島コイン ${n > 0 ? '+' : ''}${n}）`;
  } else if (op.t === 'tlv') { // 道具のレベルを 1 つ上げる（島コインと素材を使う）
    const def = toolCfg(config).list.find((x) => x.id === op.tool);
    if (!def) return fail('ない道具');
    const lv = toolLv(L, def.id), c = toolCost(config, def.id, lv);
    if (!c) return fail('もう最高のレベル');
    if (op.lv != null && op.lv !== lv + 1) return fail('もう上がっている');
    const have = mkHave(L, null, MK_COIN);
    if (have < c.coin) return fail(`島コインが あと ${c.coin - have} 枚`);
    for (const [it, n] of c.items) { const h = countOf(inv, it); if (h < n) return fail(`${nm(it)}が あと ${n - h} 個`); }
    for (const [it, n] of c.items) takeFrom(inv, it, n);
    L.coin = have - c.coin; L.tools = { ...(L.tools && typeof L.tools === 'object' && !Array.isArray(L.tools) ? L.tools : {}), [def.id]: lv + 1 };
    text = `${def.name}を Lv${lv + 1} に`;
  } else return fail('形がちがう');
  L.inv = inv;
  if (gear) L.kit = gear;
  if (store) for (const [k, n] of Object.entries(toStore)) store[k] = (store[k] || 0) + n;
  return { ok: true, text, toStore };
}
// 手に入れた物（釣った物・宝箱・激レア）を入れる。入らなかった分 { 物: 数 } を返す（毎日の更新はチェストへ）
export function applyGains(config, L, gains) {
  const slots = L.slots || (L.inv || []).length || 3, over = {};
  L.inv = L.inv || [];
  for (const [it, n] of gains) { if (!wsItem(config, it) || wsTool(it)) continue; const left = addTo(L.inv, slots, it, n, config); if (left) over[it] = (over[it] || 0) + left; }
  return over;
}
// まだ毎日の更新に入っていない分を足した、今の持ち物（受け口・画面の見本）。ops の順に確かめ、できない物は ok: false
export function simulate(config, L0, gains, ops) {
  const L = { ...L0, inv: (L0.inv || []).map((s) => (s ? { ...s } : null)) };
  if (L0.kit) L.kit = gearOf(L0);
  applyGains(config, L, gains || []);
  const results = (ops || []).map((op) => ({ id: op.id, ...applyOp(config, L, op, null) }));
  return { L, results };
}

// ---------- 宝箱と激レア（抽選は受け口。rnd は 0〜1 を返す関数） ----------
export const boxTiers = (config) => ((wsCfg(config).box || {}).tiers || []);
const pickW = (list, rnd) => { let sum = 0; for (const x of list) sum += x[2] ?? 1; let r = rnd() * sum; for (const x of list) { r -= x[2] ?? 1; if (r < 0) return x; } return list[list.length - 1]; };
export function rollBox(config, rnd) {
  const T = boxTiers(config); let r = rnd(), t = T[T.length - 1];
  for (const x of T) { r -= x.p; if (r < 0) { t = x; break; } }
  const [item, n] = pickW(t.items, rnd);
  return { tier: t.id, item, n };
}
// 帯に並べる物（本当の確率で引いた物。stop の所が当たり）
export function boxStrip(config, rnd, got, len = 44, stop = 37) { const a = []; for (let i = 0; i < len; i++) { const x = i === stop ? got : rollBox(config, rnd); a.push([x.item, x.n, x.tier]); } return a; }
export function boxOk(config, got) { return Array.isArray(got) && boxTiers(config).some((t) => t.items.some(([k, n]) => k === got[0] && n === got[1])); }
export const tierOfItem = (config, item) => { for (const t of boxTiers(config)) if (t.items.some(([k]) => k === item)) return t.id; return isLegend(config, item) ? 'legend' : null; };
// 激レア：釣り（fishP）・宝探し（treasureP）。当たれば物の key、外れは null
export function rollLegend(config, src, rnd, mul = 1) {
  const G = wsCfg(config).legend || {}, p = (src === 'treasure' ? G.treasureP : G.fishP) * mul, list = src === 'treasure' ? G.treasure : G.fish;
  if (!(p > 0) || !Array.isArray(list) || !list.length || rnd() >= p) return null;
  return pickW(list.map(([k, w]) => [k, 1, w]), rnd)[0];
}

// ---------- 防具とストーン ----------
// 防具：頭（かんむり。兜で顔をかくさない）・胴・脚・足 × 革・鎖（丸石）・鉄・金・ダイヤ。材料を集めればいつでも作れる（お金は使わない）。
//   作るたびに穴が 0〜3 個できる（数は受け口が決めて op.holes に入れる。画面は決めない）
// ストーン：防具の穴にはめる。色は宝箱と同じ 5 段。ごくまれにユニーク（ふつうの石に付かないモッドが 1 つ）。モッドは 1〜4 個・同じ石に同じモッドは付かない。
//   値には幅があり、色が上がるほど上限が上がる。同じ系統（攻め・守り・くらし）の石を 3 つはめるとセット効果
// かけら：いらない石を砕くと出る。10 個でモッドをぜんぶ振り直し・15 個で 1 つ固定して振り直し（新しいモッドは受け口が決めて op.mods に入れる）
// 持ち物の L.kit = {（L.gear は鍛冶職人の防具なので別） armor: [{ id, part, mat, holes, st: [石 | null] }], on: { 部位: 防具の id }, stones: [石], shards, sf（かけらの端数） }
//   石 = { id, c: 色, f: 系統（atk・def・life）, m: [[モッド, 値]], u?: [ユニークのモッド, 値] }
// 戦い・敵・ボスはまだないので、攻め・守りは数を持って見せるだけ。くらしのうち live の物は今も効く（受け口と画面で）
export const GEAR_DEF = {
  parts: { head: { name: 'かんむり', n: 3, def: 1 }, chest: { name: 'よろい', n: 5, def: 3 }, legs: { name: 'すねあて', n: 4, def: 2 }, feet: { name: 'くつ', n: 2, def: 1 } },
  mats: { leather: { name: '革', item: 'leather', mul: 1, def: 1 }, chain: { name: '鎖', item: 'cobble', mul: 3, def: 2 }, iron: { name: '鉄', item: 'iron', mul: 1, def: 3 }, gold: { name: '金', item: 'gold', mul: 1, def: 2 }, diamond: { name: 'ダイヤ', item: 'diamond', mul: 1, def: 4 } },
  holes: [0.35, 0.35, 0.22, 0.08],
  colors: [['common', 0.62, 1], ['uncommon', 0.22, 1.35], ['rare', 0.1, 1.75], ['epic', 0.04, 2.25], ['legend', 0.02, 3]],
  modCount: [0.5, 0.3, 0.15, 0.05],
  uniqueP: 0.002,
  drop: { box: 0.08, treasure: 0.1, fish: 0.03 },
  shards: { common: 1, uncommon: 2, rare: 4, epic: 7, legend: 12, unique: 20 },
  reroll: 10, rerollLock: 15, maxArmor: 16, maxStones: 40,
  sets: { atk: [['atk', 8], ['crit', 3]], def: [['hp', 8], ['armor', 8]], life: [['walk', 4], ['shard', 10]] },
};
export const gearCfg = (config) => ({ ...GEAR_DEF, ...(((config && config.workshop) || {}).gear || {}) });
export const GEAR_PARTS = ['head', 'chest', 'legs', 'feet'];
export const GEAR_MATS = ['leather', 'chain', 'iron', 'gold', 'diamond'];
export const GEAR_FAM = { atk: '攻め', def: '守り', life: 'くらし' };
// モッド：[系統, 名前, 下限, 上限（白の時）, 単位, 説明]。u_ はユニークの石だけ（色で上限は変わらない）
export const GEAR_MODS = {
  atk: ['atk', '攻撃力', 2, 6, '%', ''], aspd: ['atk', '攻撃速度', 2, 5, '%', ''], crit: ['atk', '会心率', 1, 4, '%', ''], critd: ['atk', '会心ダメージ', 5, 15, '%', ''],
  multi: ['atk', '連撃', 1, 4, '%', 'たまに 2 回当たる'], mob: ['atk', '敵モブへのダメージ', 3, 8, '%', ''], boss: ['atk', 'ボスへのダメージ', 3, 8, '%', ''],
  hp: ['def', '体力', 2, 6, '%', ''], armor: ['def', '防御', 2, 6, '%', ''], regen: ['def', '自動回復', 1, 3, '', '10 秒ごとに体力が回復'], leech: ['def', '吸収', 1, 3, '%', '与えたダメージの一部で回復'],
  dodge: ['def', '回避', 1, 4, '%', ''], bosshp: ['def', 'ボス戦の体力', 3, 8, '%', ''],
  gather: ['life', '採掘・木こりの速さ', 3, 8, '%', ''], fish: ['life', '釣りで良い物', 2, 6, '%', '激レアが出やすい'], dig: ['life', '宝探しで良い物', 2, 6, '%', '宝箱の段が上がりやすい'],
  walk: ['life', '歩く速さ', 2, 5, '%', ''], xp: ['life', '経験値', 3, 8, '%', ''], chore: ['life', 'おてつだいの報酬', 3, 8, '%', '宝箱がもう 1 つ出ることがある'], shard: ['life', 'かけら', 5, 15, '%', '砕いた時のかけらが増える'],
  u_star: ['atk', '流れ星', 10, 20, '%', '会心のあと、次の一撃も会心'], u_wall: ['def', '不動', 1, 1, '回', '倒れる一撃を 1 日に耐える'],
  u_gold: ['life', '黄金の手', 3, 8, '%', '宝箱の段が 1 つ上がる'], u_find: ['life', '石読み', 20, 50, '%', 'ストーンが見つかりやすい'],
  u_buffs: ['atk', '鼓舞', 6, 10, '%', '自分の強化 1 つごとに攻撃↑'], u_hexd: ['atk', '追い打ち', 8, 12, '%', '敵の弱体 1 つごとに攻撃↑'],
  u_grit: ['def', '踏んばり', 4, 6, '%', '減った体力 1 割ごとに防御↑'], u_bond: ['def', '絆', 5, 8, '%', '戦える仲間 1 人ごとに回復↑'],
};
// 今も効くモッド（くらし）。ほかは戦いができたら効く
export const GEAR_LIVE = ['fish', 'dig', 'walk', 'chore', 'shard', 'u_gold', 'u_find'];
// 戦いだけで出るユニーク（条件で強くなる）。宝箱・宝探しの石には出ない。役職の戦いの石（受け口の /shop/battle・管理者だけ）で出る
export const GEAR_BATTLE_UQ = ['u_buffs', 'u_hexd', 'u_grit', 'u_bond'];
const GID = /^[A-Za-z0-9]{4,24}$/;
const pickI = (ps, rnd) => { let r = rnd(); for (let i = 0; i < ps.length; i++) { r -= ps[i]; if (r < 0) return i; } return ps.length - 1; };
export const armorName = (config, part, mat) => { const G = gearCfg(config); return `${(G.mats[mat] || {}).name || mat}の${(G.parts[part] || {}).name || part}`; };
export const armorIcon = (part, mat) => `armor_${mat}_${part}`;
export const stoneIcon = (s) => (s && s.u ? 'stone_unique' : `stone_${(s && s.c) || 'common'}`);
export function armorCost(config, part, mat) { const G = gearCfg(config), P = G.parts[part], M = G.mats[mat]; return P && M ? { [M.item]: P.n * M.mul } : null; }
export const armorDef = (config, part, mat) => { const G = gearCfg(config); return ((G.parts[part] || {}).def || 0) * ((G.mats[mat] || {}).def || 0); };
const colorMul = (config, c) => { const x = gearCfg(config).colors.find((y) => y[0] === c); return x ? x[2] : 0; };
// そのモッドがその色で取れる幅 [下限, 上限]
export function modRange(config, key, c) { const M = GEAR_MODS[key]; if (!M) return null; if (key.startsWith('u_')) return [M[2], M[3]]; return [M[2], Math.max(M[2], Math.round(M[3] * colorMul(config, c)))]; }
export const modText = (key, v) => { const M = GEAR_MODS[key]; return M ? `${M[1]} +${v}${M[4]}` : key; };
export const holesP = (config) => gearCfg(config).holes;
export function rollHoles(config, rnd) { return pickI(holesP(config), rnd); }
const modVal = (config, key, c, rnd) => { const [a, b] = modRange(config, key, c); return a + Math.min(b - a, Math.floor(rnd() * (b - a + 1))); };
// keep（[[モッド, 値]]）は残し、同じ系統から n 個になるまで足す（同じモッドは付けない）
export function rollMods(config, f, c, n, rnd, keep = []) {
  const out = keep.map((x) => [x[0], x[1]]), pool = Object.keys(GEAR_MODS).filter((k) => !k.startsWith('u_') && GEAR_MODS[k][0] === f && !out.some((x) => x[0] === k));
  while (out.length < n && pool.length) { const k = pool.splice(Math.min(pool.length - 1, Math.floor(rnd() * pool.length)), 1)[0]; out.push([k, modVal(config, k, c, rnd)]); }
  return out;
}
export function rollStone(config, rnd, id) {
  const G = gearCfg(config), c = G.colors[pickI(G.colors.map((x) => x[1]), rnd)][0];
  let f = ['atk', 'def', 'life'][Math.min(2, Math.floor(rnd() * 3))], u = null;
  if (rnd() < G.uniqueP) { const U = Object.keys(GEAR_MODS).filter((k) => k.startsWith('u_') && !GEAR_BATTLE_UQ.includes(k)), k = U[Math.min(U.length - 1, Math.floor(rnd() * U.length))]; f = GEAR_MODS[k][0]; u = [k, modVal(config, k, c, rnd)]; }
  const s = { id, c, f, m: rollMods(config, f, c, 1 + pickI(G.modCount, rnd), rnd) };
  if (u) s.u = u;
  return s;
}
// 戦いの石：色は min 段から（ボスは緑から）。uq の見こみで戦いのユニーク（条件で強くなる）が付く
export function rollBattleStone(config, rnd, id, min = 0, uq = 0.04) {
  const G = gearCfg(config), cs = G.colors.slice(Math.max(0, Math.min(G.colors.length - 1, min))), tot = cs.reduce((a, y) => a + y[1], 0), c = cs[pickI(cs.map((x) => x[1] / tot), rnd)][0];
  if (rnd() < uq) { const k = GEAR_BATTLE_UQ[Math.min(GEAR_BATTLE_UQ.length - 1, Math.floor(rnd() * GEAR_BATTLE_UQ.length))], f = GEAR_MODS[k][0]; return { id, c, f, m: rollMods(config, f, c, 1 + pickI(G.modCount, rnd), rnd), u: [k, modVal(config, k, c, rnd)] }; }
  const s = rollStone(config, rnd, id); s.c = c; s.m = rollMods(config, s.f, c, s.m.length, rnd); if (s.u) s.u = [s.u[0], modVal(config, s.u[0], c, rnd)]; return s;
}
// 振り直し：数はそのまま。lock（モッドの名前）があればそれだけ残す
export function rerollMods(config, s, lock, rnd) { const keep = lock ? s.m.filter((x) => x[0] === lock) : []; return rollMods(config, s.f, s.c, s.m.length, rnd, keep); }
const modsOk = (config, f, c, m) => Array.isArray(m) && m.length >= 1 && m.length <= 4 && new Set(m.map((x) => x && x[0])).size === m.length &&
  m.every((x) => Array.isArray(x) && x.length === 2 && GEAR_MODS[x[0]] && !x[0].startsWith('u_') && GEAR_MODS[x[0]][0] === f && Number.isInteger(x[1]) && x[1] >= modRange(config, x[0], c)[0] && x[1] <= modRange(config, x[0], c)[1]);
export function stoneOk(config, s) {
  if (!s || typeof s !== 'object' || !GID.test(String(s.id)) || !colorMul(config, s.c) || !GEAR_FAM[s.f] || !modsOk(config, s.f, s.c, s.m)) return false;
  if (s.u != null) { const R = Array.isArray(s.u) && String(s.u[0]).startsWith('u_') && GEAR_MODS[s.u[0]] && GEAR_MODS[s.u[0]][0] === s.f ? modRange(config, s.u[0], s.c) : null; if (!R || !Number.isInteger(s.u[1]) || s.u[1] < R[0] || s.u[1] > R[1]) return false; }
  return true;
}
const cleanStone = (s) => { const o = { id: s.id, c: s.c, f: s.f, m: s.m.map((x) => [x[0], x[1]]) }; if (s.u) o.u = [s.u[0], s.u[1]]; return o; };
export function gearOf(L) {
  const g = (L && L.kit) || {};
  return { armor: (g.armor || []).map((a) => ({ ...a, st: (a.st || []).map((s) => (s ? cleanStone(s) : null)) })), on: { ...(g.on || {}) }, stones: (g.stones || []).map(cleanStone), shards: g.shards || 0, sf: g.sf || 0 };
}
// つけている防具の合計（はめた石のモッド・セット効果・守りの数）
export function gearStats(config, gear) {
  const G = gearCfg(config), g = gear || {}, on = g.on || {}, sum = {}, fams = { atk: 0, def: 0, life: 0 }, sets = {};
  let def = 0, n = 0;
  for (const a of g.armor || []) {
    if (!a || on[a.part] !== a.id) continue;
    def += armorDef(config, a.part, a.mat);
    for (const s of a.st || []) { if (!s) continue; n++; fams[s.f] = (fams[s.f] || 0) + 1; for (const [k, v] of s.m || []) sum[k] = (sum[k] || 0) + v; if (s.u) sum[s.u[0]] = (sum[s.u[0]] || 0) + s.u[1]; }
  }
  for (const [f, c] of Object.entries(fams)) { const k = Math.floor(c / 3); if (k) { sets[f] = k; for (const [m, v] of G.sets[f] || []) sum[m] = (sum[m] || 0) + v * k; } }
  return { sum, sets, def, n, fams };
}
// 体に重ねる見た目（js/character.js の setArmor）。{ head: '素材#色', crown: true, body, legs, feet }。つけていない所は入れない
export const GEAR_LOOK = { leather: '#9a6234', chain: '#8e9399', iron: '#d3d8de', gold: '#efb726', diamond: '#45d6cf' };
export function kitLook(L) {
  const g = (L && L.kit) || {}, on = g.on || {}, out = {}, slot = { head: 'head', chest: 'body', legs: 'legs', feet: 'feet' };
  for (const a of g.armor || []) if (a && on[a.part] === a.id && GEAR_LOOK[a.mat] && slot[a.part]) out[slot[a.part]] = a.mat + GEAR_LOOK[a.mat];
  if (out.feet) out.feet = out.feet.replace(/#(w{6})/, (m, h) => '#' + [0, 2, 4].map((i) => Math.round(parseInt(h.slice(i, i + 2), 16) * 0.82).toString(16).padStart(2, '0')).join('')); // くつは少し暗く（すねあてとの境目が見える）
  if (out.head) out.crown = true; // 頭はかんむり（兜で顔と髪をかくさない）
  return out;
}
// 今も効くモッドの倍（上限つき）。例：gearBoost(st, 'walk') → 1.08
const BOOST_CAP = { walk: 30, fish: 100, dig: 60, chore: 60, shard: 200, u_gold: 30, u_find: 200 };
export const gearBoost = (st, key) => 1 + Math.min(BOOST_CAP[key] || 100, (st && st.sum && st.sum[key]) || 0) / 100;
// 宝箱の段を 1 つ上げる（黄金の手・宝探しで良い物）。上の段の物から 1 つ
export function bumpBox(config, g, rnd) { const T = boxTiers(config), i = T.findIndex((x) => x.id === g.tier); if (i < 0 || i >= T.length - 1) return g; const t = T[i + 1], [item, n] = pickW(t.items, rnd); return { tier: t.id, item, n }; }
// 手に入れた石を入れる。いっぱいならかけらにする（なくさない）
function gearAddStone(config, gear, s) { const G = gearCfg(config); if (gear.stones.length < G.maxStones) { gear.stones.push(cleanStone(s)); return 0; } const k = (G.shards[s.c] || 1) + (s.u ? G.shards.unique : 0); gear.shards += k; return k; }
function findStone(gear, id) {
  const i = gear.stones.findIndex((s) => s.id === id); if (i >= 0) return { s: gear.stones[i], i };
  for (const a of gear.armor) { const j = (a.st || []).findIndex((s) => s && s.id === id); if (j >= 0) return { s: a.st[j], a, j }; }
  return null;
}
// 防具とストーンの頼み（applyOp から）。gear を書きかえる。{ ok, why?, text? }
function applyGear(config, inv, gear, op, L) {
  const G = gearCfg(config), fail = (why) => ({ ok: false, why }), nm = (k) => wsName(config, k);
  const arm = (id) => gear.armor.find((a) => a.id === id);
  if (op.t === 'armor') {
    const cost = armorCost(config, op.part, op.mat);
    if (!cost || !Number.isInteger(op.holes) || op.holes < 0 || op.holes >= G.holes.length || !GID.test(String(op.aid)) || arm(op.aid)) return fail('形がちがう');
    if (gear.armor.length >= G.maxArmor) return fail('防具がいっぱい（いらない防具を手放してね）');
    for (const [it, n] of Object.entries(cost)) if (countOf(inv, it) < n) return fail(`材料が足りない：${nm(it)} あと ${n - countOf(inv, it)}`);
    for (const [it, n] of Object.entries(cost)) takeFrom(inv, it, n);
    gear.armor.push({ id: op.aid, part: op.part, mat: op.mat, holes: op.holes, st: Array.from({ length: op.holes }, () => null) });
    if (!arm(gear.on[op.part])) gear.on[op.part] = op.aid; // その部位に何もつけていなければ、すぐつける
    return { ok: true, text: armorName(config, op.part, op.mat) };
  }
  if (op.t === 'wear') { const a = arm(op.armor); if (!a) return fail('ない防具'); gear.on[a.part] = a.id; return { ok: true, text: armorName(config, a.part, a.mat) }; }
  if (op.t === 'scrap') {
    const a = arm(op.armor); if (!a) return fail('ない防具');
    const back = (a.st || []).filter(Boolean);
    if (gear.stones.length + back.length > G.maxStones) return fail('ストーンがいっぱい（先に砕いてね）');
    for (const s of back) gear.stones.push(s);
    gear.armor = gear.armor.filter((x) => x !== a); if (gear.on[a.part] === a.id) delete gear.on[a.part];
    return { ok: true, text: armorName(config, a.part, a.mat) };
  }
  if (op.t === 'socket' || op.t === 'unsocket') {
    const a = arm(op.armor); if (!a) return fail('ない防具');
    if (!Number.isInteger(op.hole) || op.hole < 0 || op.hole >= a.holes) return fail('ない穴');
    const old = a.st[op.hole];
    if (op.t === 'unsocket') { if (!old) return fail('石がない'); if (gear.stones.length >= G.maxStones) return fail('ストーンがいっぱい'); gear.stones.push(old); a.st[op.hole] = null; return { ok: true, text: 'ストーン' }; }
    const i = gear.stones.findIndex((s) => s.id === op.stone); if (i < 0) return fail('ないストーン');
    a.st[op.hole] = gear.stones.splice(i, 1)[0]; if (old) gear.stones.push(old);
    return { ok: true, text: 'ストーン' };
  }
  if (op.t === 'crush') {
    const i = gear.stones.findIndex((s) => s.id === op.stone); if (i < 0) return fail('ないストーン（はめている石は外してから）');
    const s = gear.stones[i], base = (G.shards[s.c] || 1) + (s.u ? G.shards.unique : 0), tot = base * gearBoost(gearStats(config, gear), 'shard') + (gear.sf || 0), got = Math.floor(tot + 1e-9);
    gear.sf = Math.round((tot - got) * 1000) / 1000; gear.shards += got; gear.stones.splice(i, 1);
    return { ok: true, text: `かけら ${got} 個`, got };
  }
  if (op.t === 'reroll') {
    const F = findStone(gear, op.stone); if (!F) return fail('ないストーン');
    const s = F.s, cost = op.lock ? G.rerollLock : G.reroll;
    if (gear.shards < cost) return fail(`かけらが足りない（あと ${cost - gear.shards} 個）`);
    if (op.lock && !s.m.some((x) => x[0] === op.lock)) return fail('ないモッド');
    if (!modsOk(config, s.f, s.c, op.mods) || op.mods.length !== s.m.length) return fail('形がちがう');
    if (op.lock) { const k = s.m.find((x) => x[0] === op.lock); if (!op.mods.some((x) => x[0] === k[0] && x[1] === k[1])) return fail('形がちがう'); }
    s.m = op.mods.map((x) => [x[0], x[1]]); gear.shards -= cost;
    return { ok: true, text: 'ストーン' };
  }
  return fail('形がちがう');
}
export const GEAR_OPS = ['armor', 'wear', 'scrap', 'socket', 'unsocket', 'crush', 'reroll'];

// ---------- 洞窟と探索（config.cave。3 つ目の島＝海の向こうの大きな島 far の山の洞窟） ----------
// 村人が unlockVillagers 人になった日の毎朝の更新で開く（tools/cave.js が state.cave に { open: 開いた日, floor: 開いている一番深い階, prog } を書く）。
// 階は floors の順（地下 1 階 広間 → 2 階 地底湖 → 3 階 鉱脈 → 4 階 溶岩だまり → 5 階 奥の宝の部屋）。みんなの探索度（prog）が need に届くと次の階が開く。
// 自動の採掘：石掘りの何人か（mine.workShare）が洞窟で鉱石を掘る（caveMine）。鉱石はかたまりで出ない：鉄は細い鉱脈で 1〜2 個、金とダイヤはまれに 1 個。
// 遊ぶの探索：1 日 perDay 回。開いている階を 1 つ選び、道を steps 回選ぶ（左の道・まっすぐ・下へ）。道ごとに出来事が 1 つ（鉱石・洞窟の魚（地底湖だけ）・宝箱・魔物・何もない）。
//   魔物は今は運だけ（explore.winP）。負けたらそこで帰り、取った物は半分（切り捨て）持ち帰る。宝箱からはまれに宝の地図。
//   選んだ 3 つの道はまとめて受け口へ送り、受け口が caveRun で決める（画面は結果を見せるだけ）。KV の書き込みは 1 回の探索で 2 回（その日の記録・持ち物）
export const CAVE_PATHS = ['left', 'straight', 'down'];
export const CAVE_PATH_NAME = { left: '左の道', straight: 'まっすぐ', down: '下へ' };
export const CAVE_DEF = {
  enabled: true, unlockVillagers: 200, isle: 'far', perDay: 1, steps: 3,
  floors: [{ name: '広間', need: 100, ores: [['coal', 60], ['iron', 26], ['gold', 2]] }],
  mine: { workShare: 0.25, max: 12, perMiner: 2 },
  progress: { perMiner: 2, perExplorer: 3 },
  explore: {
    paths: { left: { w: { ore: 5, fish: 3, chest: 1, foe: 2, none: 2 } }, straight: { w: { ore: 3, fish: 3, chest: 3, foe: 2, none: 2 } }, down: { w: { ore: 5, fish: 2, chest: 2, foe: 4, none: 1 }, deep: 1 } },
    fish: [['fish_hoshi', 40], ['fish_hotaru', 35], ['fish_tsuki', 25]],
    chest: [['coal', 3, 30], ['iron', 2, 26], ['string', 3, 18], ['bone', 3, 18], ['gold', 1, 6], ['treasure_box', 1, 10]],
    mapP: 0.05,
    foes: [['bat', 'コウモリ', 3], ['slime', 'スライム', 2]],
    winP: [0.82, 0.76, 0.7, 0.62, 0.55],
    drops: { bat: [['string', 1]], slime: [['string', 2]] },
  },
};
export function caveCfg(config) {
  const c = (config && config.cave) || {}, D = CAVE_DEF;
  return { ...D, ...c, floors: Array.isArray(c.floors) && c.floors.length ? c.floors : D.floors, mine: { ...D.mine, ...(c.mine || {}) }, progress: { ...D.progress, ...(c.progress || {}) }, explore: { ...D.explore, ...(c.explore || {}), paths: { ...D.explore.paths, ...((c.explore && c.explore.paths) || {}) } } };
}
export const caveFloorDef = (config, n) => { const F = caveCfg(config).floors; return F[Math.max(0, Math.min(F.length - 1, (n | 0) - 1))]; };
export const caveFloorName = (config, n) => `地下${n}階（${caveFloorDef(config, n).name}）`;
export const caveIsOpen = (cave) => !!(cave && cave.open > 0);
export const caveDeepest = (config, cave) => (caveIsOpen(cave) ? Math.max(1, Math.min(caveCfg(config).floors.length, cave.floor | 0 || 1)) : 0);
// 同じ文字から同じ乱数（受け口は秘密の合言葉と日付・村人を混ぜて作る。画面の見本は Math.random）
export function caveRng(s) {
  let h = 2166136261 >>> 0; s = String(s); for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  let a = h >>> 0;
  return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
// 1 回掘った時の鉱石。deep：下への道（少し深い所の鉱石。階の表の 1 つ下を使う）
export const CAVE_ORE_N = { coal: [1, 3], iron: [1, 2], gold: [1, 1], diamond: [1, 1] };
export function caveMine(config, floor, rnd, deep = 0) {
  const F = caveFloorDef(config, Math.min(caveCfg(config).floors.length, floor + (deep ? 1 : 0)));
  const k = pickW(F.ores.map(([it, w]) => [it, 1, w]), rnd)[0], [a, b] = CAVE_ORE_N[k] || [1, 1];
  return [k, a + Math.min(b - a, Math.floor(rnd() * (b - a + 1)))];
}
export function caveStep(config, floor, choice, rnd) {
  const CV = caveCfg(config), E = CV.explore, F = caveFloorDef(config, floor), P = E.paths[choice] || E.paths.straight;
  const w = Object.entries(P.w || {}).filter(([k, x]) => x > 0 && (k !== 'fish' || F.fish));
  const kind = pickW(w.map(([k, x]) => [k, 1, x]), rnd)[0];
  if (kind === 'ore') return { kind, items: [caveMine(config, floor, rnd, P.deep)] };
  if (kind === 'fish') {
    const it = pickW(E.fish.map(([k, x]) => [k, 1, x]), rnd)[0], sz = ((config && config.fishing && config.fishing.sizes) || {})[it] || { min: 10, max: 30 };
    return { kind, items: [[it, 1]], cm: sz.min + Math.min(sz.max - sz.min, Math.floor(rnd() * (sz.max - sz.min + 1))) };
  }
  if (kind === 'chest') { const g = pickW(E.chest, rnd), items = [[g[0], g[1]]]; if (rnd() < E.mapP) items.push(['treasure_map', 1]); return { kind, items }; }
  if (kind === 'foe') {
    const f = pickW(E.foes.map(([k, nm, x]) => [k, nm, x]), rnd), p = E.winP[Math.min(E.winP.length - 1, floor - 1)] ?? 0.7, win = rnd() < p;
    return { kind, foe: f[0], foeName: f[1], win, items: win ? (E.drops[f[0]] || []).map((x) => [x[0], x[1]]) : [] };
  }
  return { kind: 'none', items: [] };
}
// 探索 1 回：道を順に進む。魔物に負けたらそこで帰り、それまでの物は半分（切り捨て）
export function caveRun(config, floor, path, rnd) {
  const steps = [];
  let lost = false;
  for (const ch of path.slice(0, caveCfg(config).steps)) {
    const s = { path: ch, ...caveStep(config, floor, ch, rnd) };
    steps.push(s);
    if (s.kind === 'foe' && !s.win) { lost = true; break; }
  }
  const sum = {};
  for (const s of steps) for (const [it, n] of s.items) sum[it] = (sum[it] || 0) + n;
  const items = Object.entries(sum).map(([it, n]) => [it, lost ? Math.floor(n / 2) : n]).filter(([, n]) => n > 0);
  return { floor, steps, items, lost };
}
// 送られた探索の形が正しいか（階は開いている階まで・道は steps 個）
export function caveAskOk(config, cave, floor, path) {
  const CV = caveCfg(config);
  if (CV.enabled === false || !caveIsOpen(cave)) return 'closed';
  if (!Number.isInteger(floor) || floor < 1 || floor > caveDeepest(config, cave)) return 'bad floor';
  if (!Array.isArray(path) || path.length !== CV.steps || !path.every((p) => CAVE_PATHS.includes(p))) return 'bad path';
  return null;
}

// ---------- 野菜畑（config.farming.garden。テスト中）：耕す → 種をまく → 水やり → 芽 → 育つ → 実る → 収穫 ----------
// 区画（world.json の garden.plots）は { id, owner, tilled: 耕した日の番号 | null, crop: 野菜 | null, sown: まいた日の番号, wet: [水をやった日の番号] } だけを持つ。
// 見た目の段階は「まいた日から何日たったか」で、その場で決める（毎日書きかえない）。日の番号は日付（日本時間）の通し番号（1970-01-01 が 0）。
// 水をやった日が 2 日あるごとに 1 日早く実る（2 日まで）。季節で育つ日数が変わる（crops の season：その季節の日数の倍率）。
// 耕す・まく・収穫は畑の係（staff）が自分の区画で。水やりはだれでも（1 日 1 区画 1 回）。遊ぶページはまとめて 1 回で受け口へ送る（KV の書き込み 1 回）
export const GARDEN_DEF = {
  on: false, name: '野菜畑', role: '畑の係', perDay: 12, maxOps: 12, ripeKeep: 2, staff: [],
  crops: {
    carrot: { name: 'にんじん', days: 5, yield: [3, 5], season: { winter: 1.2 } },
    turnip: { name: 'かぶ', days: 4, yield: [3, 5], season: { summer: 1.25 } },
    potato: { name: 'じゃがいも', days: 6, yield: [4, 7], season: {} },
    tomato: { name: 'トマト', days: 7, yield: [4, 8], season: { winter: 1.5, autumn: 1.2 } },
    pumpkin: { name: 'かぼちゃ', days: 9, yield: [1, 2], season: { winter: 1.3, spring: 1.15 } },
  },
};
export const gardenCfg = (config) => { const G = ((config && config.farming) || {}).garden || {}; return { ...GARDEN_DEF, ...G, crops: { ...GARDEN_DEF.crops, ...(G.crops || {}) }, staff: Array.isArray(G.staff) ? G.staff : [] }; };
export const GARDEN_OPS = ['till', 'sow', 'water', 'harvest'];
export const GARDEN_OP_NAME = { till: '耕す', sow: '種をまく', water: '水やり', harvest: '収穫' };
export const VEG_STAGE_NAME = { grass: '草', tilled: '耕した', seed: '種', sprout: '芽', grow: '育つ', ripe: '実った' };
export const SEASON_NAME = { spring: '春', summer: '夏', autumn: '秋', winter: '冬' };
export const dayNo = (date) => { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(date || '')); return m ? Math.floor(Date.UTC(+m[1], +m[2] - 1, +m[3]) / 86400e3) : 0; };
export const dateOfNo = (n) => new Date(n * 86400e3).toISOString().slice(0, 10);
export const seasonOf = (date) => { const m = +String(date).slice(5, 7); return m >= 3 && m <= 5 ? 'spring' : m >= 6 && m <= 8 ? 'summer' : m >= 9 && m <= 11 ? 'autumn' : 'winter'; };
export const isStaff = (config, v) => gardenCfg(config).staff.some((s) => s && s.key === v);
export const sellPrice = (config, item) => { const it = wsItem(config, item); return it && Number.isInteger(it.price) && it.price > 0 && Object.prototype.hasOwnProperty.call(gardenCfg(config).crops, item) ? it.price : 0; };
// その季節に育つ日数（まいた日の季節で決める）
export function vegDays(config, crop, season) {
  const C = gardenCfg(config).crops[crop]; if (!C) return 0;
  return Math.max(2, Math.round(C.days * (((C.season || {})[season]) || 1)));
}
// 区画の今の段階：{ st, k（育つの中の 0..1）, age（まいてから何日）, need（実るまでの日数）, wn（水をやった日の数） }
export function vegStage(config, plot, today) {
  if (!plot || !plot.crop) return { st: plot && plot.tilled != null ? 'tilled' : 'grass', k: 0, age: 0, need: 0, wn: 0 };
  const age = Math.max(0, today - (plot.sown | 0));
  const wn = (Array.isArray(plot.wet) ? plot.wet : []).filter((d) => d >= plot.sown && d < today).length; // きょうの水は、あしたから効く
  const need = Math.max(2, vegDays(config, plot.crop, seasonOf(dateOfNo(plot.sown | 0))) - Math.min(2, Math.floor(wn / 2)));
  const sp = Math.max(1, Math.floor(need * 0.34));
  if (age === 0) return { st: 'seed', k: 0, age, need, wn };
  if (age <= sp) return { st: 'sprout', k: age / sp, age, need, wn };
  if (age < need) return { st: 'grow', k: (age - sp) / Math.max(1, need - sp), age, need, wn };
  return { st: 'ripe', k: 1, age, need, wn };
}
// 収穫の数：同じ区画・同じまいた日なら同じ数。よく水をやった区画（実るまでの半分の日数より多く）は 1 つ多い
export function vegYield(config, plot, today) {
  const C = gardenCfg(config).crops[plot.crop] || { yield: [1, 1] }, s = vegStage(config, plot, today), [a, b] = C.yield;
  let h = 2166136261 >>> 0; const str = `${plot.id}|${plot.crop}|${plot.sown}`; for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); }
  return a + ((h >>> 0) % (b - a + 1)) + (s.wn * 2 > s.need ? 1 : 0);
}
// 頼みの形（形がおかしい時は 'bad op'。画面からは来ない形なのでチート疑いに数える）
export function gardenShapeBad(config, ops) {
  const G = gardenCfg(config);
  if (!Array.isArray(ops) || !ops.length || ops.length > G.maxOps) return 'bad op';
  for (const o of ops) {
    if (!o || typeof o !== 'object' || !GARDEN_OPS.includes(o.t) || typeof o.plot !== 'string' || !/^[a-z0-9_]{1,12}$/.test(o.plot)) return 'bad op';
    if (o.t === 'sow' ? !(typeof o.crop === 'string' && Object.prototype.hasOwnProperty.call(G.crops, o.crop)) : o.crop != null) return 'bad op';
  }
  return null;
}
// 頼みを順に当てる（受け口・遊ぶページの見本・毎日の更新で共通）。plots は写しを作って書きかえる。
//   { ok, why?, plots, gains: [[野菜, 数]], acts: [{ t, plot, crop?, n? }] }。できない頼みが 1 つでもあれば ok: false（何も当てない）
export function gardenRun(config, plots0, today, ops, who, { done = 0 } = {}) {
  const G = gardenCfg(config), plots = (plots0 || []).map((p) => ({ ...p, wet: Array.isArray(p.wet) ? p.wet.slice() : [] })), gains = {}, acts = [];
  const fail = (why) => ({ ok: false, why, plots: plots0, gains: [], acts: [] });
  if (!G.on) return fail('野菜畑はまだ準備中');
  if (done + ops.length > G.perDay) return fail(`きょうはあと ${Math.max(0, G.perDay - done)} 回まで`);
  const staff = isStaff(config, who);
  for (const o of ops) {
    const p = plots.find((q) => q.id === o.plot);
    if (!p) return fail('ない区画');
    const s = vegStage(config, p, today), mine = !p.owner || p.owner === who;
    if (o.t !== 'water' && !staff) return fail(`${GARDEN_OP_NAME[o.t]}は${G.role}だけ`);
    if (o.t !== 'water' && !mine) return fail('ほかの係の区画');
    if (o.t === 'till') { if (s.st !== 'grass') return fail('もう耕してある'); p.tilled = today; }
    else if (o.t === 'sow') { if (s.st !== 'tilled') return fail('耕してから種をまく'); p.crop = o.crop; p.sown = today; p.wet = []; }
    else if (o.t === 'water') {
      if (!['seed', 'sprout', 'grow'].includes(s.st)) return fail(s.st === 'ripe' ? 'もう実っている' : '種をまいてから水やり');
      if (p.wet.includes(today)) return fail('きょうはもう水をやった');
      p.wet = [...p.wet, today].slice(-12);
    } else { // harvest
      if (s.st !== 'ripe') return fail('まだ実っていない');
      const n = vegYield(config, p, today);
      gains[p.crop] = (gains[p.crop] || 0) + n;
      acts.push({ t: 'harvest', plot: p.id, crop: p.crop, n });
      p.crop = null; p.sown = null; p.wet = []; p.tilled = today;
      continue;
    }
    acts.push({ t: o.t, plot: p.id, ...(o.t === 'sow' ? { crop: o.crop } : {}) });
  }
  return { ok: true, plots, gains: Object.entries(gains), acts };
}

// ---------- 道具のレベル（テスト。12/11 本人：持ち物とは別の「道具」の欄。画面 js/play/tools.js） ----------
//   L.tools = { rod: 2, axe: 1, ... }（書いていない道具は Lv1）。上げるのは { t: 'tlv', tool, lv? }（lv は上げたあとのレベル。二重押しよけ）
//   上げるのに島コイン（L.coin）と素材（持ち物）を使う。効き目は toolFx：
//     釣りざお＝レア狙いの枠が広く・レアが少し出やすい／斧・つるはし・じょうろ＝おてつだいで素材がおまけ／スコップ＝宝探しで掘れる所が広い
export const TOOL_DEF = {
  max: 5,
  list: [
    { id: 'rod', name: '釣りざお', icon: 'wood_fishing_rod', mat: 'log' },
    { id: 'axe', name: '斧', icon: 'wood_axe', mat: 'log' },
    { id: 'pick', name: 'つるはし', icon: 'wood_pickaxe', mat: 'cobble' },
    { id: 'can', name: 'じょうろ', icon: 'can', mat: 'cobble' },
    { id: 'shovel', name: 'スコップ', icon: 'wood_shovel', mat: 'log' },
  ],
  // cost[n] は Lv(n-1) → Lv n に上げる分：島コイン・道具ごとの素材（mat）の数・ほかの素材
  // 12/11 本人「要求を上げてよい。Lv5 は長く遊んだ人のご褒美」：はじめの案の 2.5 倍くらい・Lv5 は 4 倍
  cost: [null, null, { coin: 250, mat: 25 }, { coin: 600, mat: 50, more: [['iron', 8]] }, { coin: 1500, mat: 80, more: [['gold', 8]] }, { coin: 4000, mat: 150, more: [['diamond', 6]] }],
};
export const toolCfg = (config) => { const c = (config && config.tools) || {}; return { ...TOOL_DEF, ...c, list: c.list || TOOL_DEF.list, cost: c.cost || TOOL_DEF.cost }; };
export const toolLv = (L, id) => { const n = L && L.tools && L.tools[id]; return Number.isInteger(n) && n >= 1 ? n : 1; };
// Lv lv から 1 つ上げる分 { coin, items: [[物, 数]] }。いちばん上なら null
export function toolCost(config, id, lv) {
  const T = toolCfg(config), def = T.list.find((x) => x.id === id), c = T.cost[lv + 1];
  if (!def || lv >= T.max || !c) return null;
  return { coin: c.coin || 0, items: [...(c.mat ? [[def.mat, c.mat]] : []), ...(c.more || [])] };
}
// レベルの効き目（Lv1 は何もなし）
export function toolFx(config, id, lv) {
  const k = Math.max(0, (Number.isInteger(lv) ? lv : 1) - 1);
  if (id === 'rod') return { bar: 1 + 0.1 * k, rare: 1 + 0.2 * k };
  if (id === 'shovel') return { dig: 1 + 0.25 * k };
  return { extra: k };
}
// おてつだいと道具（木＝斧・石＝つるはし・畑＝じょうろ）。おまけの素材
export const TOOL_CHORE = { tree: ['axe', 'log'], rock: ['pick', 'cobble'], field: ['can', 'wheat'] };

// ---------- レア狙いの釣り（テスト。画面 js/play/rarefish.js）：魚は受け口が決める。star が大きいほど暴れる ----------
//   釣りざおのレベルで star 2 以上の重みが増える（toolFx の rare）。ストーンは出さない
export const RARE_FISH = [['fish_kasago', 1, 34], ['fish_tai', 2, 30], ['fish_hoshi', 2, 16], ['fish_maguro', 3, 14], ['fish_same', 4, 6]];
export function rarePick(config, rnd, rodLv = 1) {
  const FC = (config && config.fishing) || {}, src = Array.isArray(FC.rare) ? FC.rare : RARE_FISH, mul = toolFx(config, 'rod', rodLv).rare;
  const list = src.map(([it, star, w]) => [it, star, star >= 2 ? w * mul : w]);
  let sum = 0; for (const x of list) sum += x[2];
  let r = rnd() * sum, pick = list[list.length - 1];
  for (const x of list) { r -= x[2]; if (r < 0) { pick = x; break; } }
  const sz = (FC.sizes || {})[pick[0]] || { min: 20, max: 40 }, min = +sz.min || 0, max = Math.max(min, +sz.max || min), big = sz.bigMax > max && rnd() < 0.06;
  const cm = Math.round(big ? max + (sz.bigMax - max) * Math.pow(rnd(), 1.5) : min + (max - min) * Math.pow(rnd(), 1.6));
  return { item: pick[0], star: pick[1], cm };
}

// ---------- 島ダッシュ（ゲーセン。js/play/runner.js）：取ったコインを島コインに ----------
//   1 回 runner.perRun 枚・1 日 runner.perDay 枚まで（ほかと同じ dayMax の中）。走った距離と時間から、ありえない記録ははねる
export function coinRunnerCheck(config, run) {
  const R = coinCfg(config).runner, d = Number(run && run.dist), s = Number(run && run.sec), c = run && run.coins;
  if (![d, s].every(Number.isFinite) || !Number.isInteger(c) || d < 0 || s <= 0 || s > 3 * 3600 || c < 0) return { ok: false, why: '形がちがう' };
  if (d > s * R.maxSpeed + 5 || c > Math.floor(d * R.perM) + 2) return { ok: false, why: '記録がおかしい' };
  return { ok: true, want: Math.min(c, R.perRun) };
}
export const coinRunnerRoom = (config, day) => Math.max(0, coinCfg(config).runner.perDay - (Number(day && day.runCoin) || 0));

// ---------- 村人のお世話（ためし・管理者だけ。画面 js/care.js・受け口の /play/care） ----------
// ようす：h おなか・r すいみん・c せいけつ・hp たいちょう（0〜100。どれも多いほど良い）・cold 風邪（0/1）・sl 寝かせた時刻・sw 起きる時刻。
// 時間で変わる分は読む時に計算する（careNow）。書くのは世話をした時だけ：その日の記録（pd）の care に、その時の値と時刻（at）を 1 回で書く。
// 食べ物・お薬は持ち物の物（スーパーで島コインで買う＝gain、食べる＝ op eat で 1 つ減る）。トレードにも出せる
export const CARE_DEF = {
  on: false, // 皆に出す時に true（それまでは管理者だけ）
  start: { h: 80, r: 80, c: 80, hp: 90 },
  hungry: 5, hungrySleep: 2,          // おなか：1 時間に減る（起きている・寝ている）
  tired: 4, tiredNight: 9, rest: 14,  // すいみん：昼に起きている・夜に寝かせていない時に減る／寝ている間に戻る
  dirty: 3,                            // せいけつ：1 時間に減る
  low: 25, hurt: 4, heal: 1.5,         // たいちょう：low より下のようす 1 つにつき hurt 減る。みんな low 以上なら heal 戻る
  coldAt: 30, coldHurt: 2, coldSleep: 6, // 風邪：たいちょうが coldAt より下でひく。風邪の間は coldHurt 減る。coldSleep 時間以上寝ると治る
  wakeHour: 7, nap: 2, nightFrom: 21, nightTo: 6, earlyBy: 23, // 夜に寝かせると朝 wakeHour 時まで。昼寝は nap 時間。earlyBy 時までに寝かせたら早寝
  foods: {
    care_onigiri: { price: 15, full: 35 }, care_bread: { price: 12, full: 28 }, care_bento: { price: 40, full: 75, hp: 5 },
    apple: { price: 8, full: 14 }, tomato: { price: 8, full: 14 }, carrot: { price: 6, full: 12 }, egg: { price: 6, full: 12 }, milk: { price: 10, full: 16, hp: 2 },
  },
  medicine: { item: 'care_medicine', price: 30, hp: 20 },
  onsen: { price: 20, hp: 15, rest: 10 },
  buyMax: 5,
  // 値段の動き（スーパー・温泉）：上の price が基準。hours 時間ごとに受け口が 1 回だけ決める（carePriceNext）。
  //   前の区切りに島全体で売れた数が want より多いと上がり・少ないと下がる（±push）＋日替わりのゆれ（±wobble）。前の値と半分ずつまぜてなめらかに。基準の ±swing まで
  move: { hours: 6, swing: 0.3, push: 0.15, wobble: 0.1, want: 4, keep: 8 },
  // ミッション（お世話の分。数は受け口がその日・その週の記録（pd）から数える。受け取る時だけ書く）
  daily: [
    { id: 'd_eat2', name: 'ご飯を 2 回あげる', stat: 'cE', n: 2, coin: 15 },
    { id: 'd_bath', name: '温泉に入れる', stat: 'cB', n: 1, coin: 10 },
    { id: 'd_early', name: '23 時までに寝かせる', stat: 'cS', n: 1, coin: 10 },
    { id: 'd_buy', name: 'スーパーで買い物', stat: 'cBuy', n: 1, coin: 10 },
    { id: 'd_chore3', name: 'お手伝いを 3 回', stat: 'chores', n: 3, coin: 15 },
    { id: 'd_treasure', name: '宝探しで掘る', stat: 'treasure', n: 1, coin: 10 },
  ],
  weekly: [
    { id: 'w_eat', name: 'ご飯を 12 回あげる', stat: 'cE', n: 12, coin: 60 },
    { id: 'w_bath', name: '温泉に 4 回入れる', stat: 'cB', n: 4, coin: 40 },
    { id: 'w_early', name: '早寝を 5 日', stat: 'cS', n: 5, coin: 50 },
    { id: 'w_chore', name: 'お手伝いを 15 回', stat: 'chores', n: 15, coin: 50 },
    { id: 'w_fish', name: '釣りを 15 回', stat: 'fish', n: 15, coin: 40 },
  ],
};
export function careCfg(config) {
  const c = (config && config.care) || {};
  return { ...CARE_DEF, ...c, start: { ...CARE_DEF.start, ...(c.start || {}) }, foods: c.foods || CARE_DEF.foods, medicine: { ...CARE_DEF.medicine, ...(c.medicine || {}) }, onsen: { ...CARE_DEF.onsen, ...(c.onsen || {}) }, move: { ...CARE_DEF.move, ...(c.move || {}) }, daily: c.daily || CARE_DEF.daily, weekly: c.weekly || CARE_DEF.weekly };
}
const cl100 = (x) => Math.max(0, Math.min(100, x));
const jstH = (ms) => ((ms / 3600e3 + 9) % 24 + 24) % 24; // 日本時間の時（小数）
export const careNight = (config, ms) => { const K = careCfg(config), h = jstH(ms); return h >= K.nightFrom || h < K.nightTo; };
// 寝かせた時刻から、起きる時刻（夜は次の朝 wakeHour 時・昼は nap 時間あと）
export function careWakeAt(config, ms) {
  const K = careCfg(config), h = jstH(ms);
  if (!careNight(config, ms) && h >= K.wakeHour) return ms + K.nap * 3600e3;
  const add = (K.wakeHour - h + 24) % 24 || 24;
  return ms + add * 3600e3;
}
// 前の値（S）から nowMs の値を計算する（書かない）。S が無い時は start の値
export function careNow(config, S, nowMs) {
  const K = careCfg(config);
  const s = S && Number.isFinite(S.at) ? { h: +S.h || 0, r: +S.r || 0, c: +S.c || 0, hp: +S.hp || 0, cold: S.cold ? 1 : 0, sl: +S.sl || 0, sw: +S.sw || 0, at: S.at } : { ...K.start, cold: 0, sl: 0, sw: 0, at: nowMs };
  let t = Math.max(s.at, nowMs - 8 * 86400e3);
  const STEP = 10 * 60e3;
  while (t < nowMs) {
    const t1 = Math.min(nowMs, t + STEP), dt = (t1 - t) / 3600e3, mid = (t + t1) / 2;
    const asleep = s.sl && mid < s.sw;
    if (asleep) { s.h -= K.hungrySleep * dt; s.r += K.rest * dt; }
    else { s.h -= K.hungry * dt; s.r -= (careNight(config, mid) ? K.tiredNight : K.tired) * dt; }
    s.c -= K.dirty * dt;
    s.h = cl100(s.h); s.r = cl100(s.r); s.c = cl100(s.c);
    const lows = (s.h < K.low) + (s.r < K.low) + (s.c < K.low);
    s.hp += (lows ? -lows * K.hurt - (s.cold ? K.coldHurt : 0) : asleep ? K.heal * 2 : s.cold ? -K.coldHurt : K.heal) * dt; // ぐっすり寝ている間は風邪でも戻る
    s.hp = cl100(s.hp);
    if (!s.cold && s.hp < K.coldAt) s.cold = 1;
    if (s.sl && t1 >= s.sw) { if ((s.sw - s.sl) / 3600e3 >= K.coldSleep) careCure(K, s); s.sl = 0; s.sw = 0; } // 起きる時刻になった
    t = t1;
  }
  s.at = nowMs;
  return s;
}
// 風邪が治る（すぐまたひかないよう、たいちょうは coldAt＋15 まで戻す）
function careCure(K, s) { if (s.cold) { s.cold = 0; s.hp = Math.max(s.hp, K.coldAt + 15); } }
// 書く形（小数 1 けた）
export const careOut = (s) => ({ at: s.at, h: Math.round(s.h * 10) / 10, r: Math.round(s.r * 10) / 10, c: Math.round(s.c * 10) / 10, hp: Math.round(s.hp * 10) / 10, cold: s.cold ? 1 : 0, ...(s.sl ? { sl: s.sl, sw: s.sw } : {}) });
// 村人が言いたいこと（急ぐ順）。[{ k, text }]
export function careWants(config, s, nowMs) {
  const K = careCfg(config), out = [];
  if (s.sl) return [{ k: 'zzz', text: 'すやすや…' }];
  if (s.cold) out.push({ k: 'cold', text: '風邪ひいたかも…' });
  if (s.h < 35) out.push({ k: 'eat', text: s.h < K.low ? 'お腹ぺこぺこ…' : 'お腹すいた' });
  if (s.r < 30 || (careNight(config, nowMs) && s.r < 70)) out.push({ k: 'sleep', text: '眠い…' });
  if (s.c < 35) out.push({ k: 'bath', text: s.c < K.low ? 'お風呂入りたい！' : 'お風呂入りたい' });
  if (!out.length && s.hp < 60) out.push({ k: 'rest', text: 'ちょっとだるい' });
  return out;
}
export const careFood = (config, item) => careCfg(config).foods[item] || null;
// 世話を 1 つ（s は careNow の後の値）。{ ok, why?, s }。持ち物・島コインの確かめは受け口
export function careDo(config, s0, act, nowMs) {
  const K = careCfg(config), s = { ...s0 }, fail = (why) => ({ ok: false, why });
  const t = act && act.t;
  if (s.sl && t !== 'wake') return fail('寝ています');
  if (t === 'eat') {
    const f = careFood(config, act.item);
    if (!f) return fail('食べられない物');
    if (s.h >= 95) return fail('お腹いっぱい');
    s.h = cl100(s.h + f.full); s.hp = cl100(s.hp + (f.hp || 0));
  } else if (t === 'medicine') {
    if (!s.cold && s.hp >= 80) return fail('元気なので いらない');
    s.hp = cl100(s.hp + K.medicine.hp); careCure(K, s);
  } else if (t === 'onsen') {
    s.c = 100; s.hp = cl100(s.hp + K.onsen.hp); s.r = cl100(s.r + K.onsen.rest); careCure(K, s);
  } else if (t === 'sleep') {
    if (!careNight(config, nowMs) && s.r >= 50) return fail('まだ眠くない');
    s.sl = nowMs; s.sw = careWakeAt(config, nowMs);
  } else if (t === 'wake') {
    if (!s.sl) return fail('起きています');
    if ((nowMs - s.sl) / 3600e3 >= K.coldSleep) careCure(K, s);
    s.sl = 0; s.sw = 0;
  } else return fail('形がちがう');
  s.at = nowMs;
  return { ok: true, s };
}
// 早寝か（その日の earlyBy 時まで・夕方 18 時から）
export const careEarly = (config, ms) => { const h = jstH(ms); return h >= 18 && h < careCfg(config).earlyBy; };
// ミッションの進み：days は [その日の記録（pd）]（daily は今日だけ・weekly はその週の月曜から今日まで）
// ---- 値段の動き ----
// 区切りの番号（日本時間で hours 時間ごと。ずっと増える整数）
export const carePxBlock = (config, ms) => { const H = careCfg(config).move.hours; return Math.floor((ms + 9 * 3600e3) / (H * 3600e3)); };
// 基準の値段 { 物: 値段, onsen: 値段 }
export function careBases(config) {
  const K = careCfg(config), o = {};
  for (const [k, f] of Object.entries(K.foods)) o[k] = f.price;
  o[K.medicine.item] = K.medicine.price; o.onsen = K.onsen.price;
  return o;
}
const pxHash = (s) => { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; };
// 区切り n の値段の表。sold：前の区切りに島全体で売れた数 { 物: 数 }。prev：前の区切りの表（無ければ基準から）
//   返す { n, m: { 物: 倍率 }, p: { 物: 値段 }, h: { 物: [前の値段…, 今の値段] } }
export function carePriceNext(config, n, sold, prev) {
  const M = careCfg(config).move, out = { n, m: {}, p: {}, h: {} };
  for (const [k, base] of Object.entries(careBases(config))) {
    const s = Math.max(0, Number(sold && sold[k]) || 0);
    const d = Math.max(-1, Math.min(1, (s - M.want) / M.want)) * M.push;
    const w = (pxHash(n + ':' + k) / 4294967296 * 2 - 1) * M.wobble;
    const pm = prev && prev.m && Number(prev.m[k]) > 0 ? prev.m[k] : 1;
    const m = Math.max(1 - M.swing, Math.min(1 + M.swing, pm * 0.5 + (1 + d + w) * 0.5));
    out.m[k] = Math.round(m * 1000) / 1000;
    out.p[k] = Math.max(1, Math.round(base * out.m[k]));
    out.h[k] = [...((prev && prev.h && Array.isArray(prev.h[k])) ? prev.h[k] : []), out.p[k]].slice(-M.keep);
  }
  return out;
}
// 表から、物 k の今の値段・きのうの同じ時の値段・向き（1 上がった / -1 下がった / 0）・動き（グラフ用）
export function carePriceOf(config, tbl, k) {
  const M = careCfg(config), base = careBases(config)[k] || 0, per = 24 / M.move.hours;
  const p = tbl && tbl.p && tbl.p[k] ? tbl.p[k] : base, h = tbl && tbl.h && Array.isArray(tbl.h[k]) && tbl.h[k].length ? tbl.h[k] : [p];
  const y = h.length > per ? h[h.length - 1 - per] : base;
  return { price: p, base, y, dir: p > y ? 1 : p < y ? -1 : 0, hist: h };
}
const cmVal = (day, st) => (day && day[st] === true ? 1 : Number(day && day[st]) || 0);
export function careMissions(config, today, week) {
  const K = careCfg(config), got = new Set();
  for (const d of week) for (const id of (d && Array.isArray(d.cmc) ? d.cmc : [])) got.add(id);
  const todayGot = new Set(today && Array.isArray(today.cmc) ? today.cmc : []);
  const row = (m, have, done) => ({ id: m.id, name: m.name, n: m.n, coin: m.coin, have: Math.min(m.n, have), done });
  return {
    daily: K.daily.map((m) => row(m, cmVal(today, m.stat), todayGot.has(m.id))),
    weekly: K.weekly.map((m) => row(m, week.reduce((a, d) => a + cmVal(d, m.stat), 0), got.has(m.id))),
  };
}
// ==== 工房の決まり：ここまで ====

// 画面の言葉
// 宝箱の段は 5 つ：ふつう＝白・すこしレア＝緑・レア＝青・とてもレア＝紫・激レア＝黄（枠・光・帯の物のふちの色をそろえる。css の .t-<段> と同じ）
export const TIER_LOOK = { common: { name: 'ふつう', color: '#f4f1ea' }, uncommon: { name: 'すこしレア', color: '#4cc35a' }, rare: { name: 'レア', color: '#3f8fe6' }, epic: { name: 'とてもレア', color: '#a457e0' }, legend: { name: '激レア', color: '#f5c518' } };
export const pct = (p) => (p * 100 >= 10 ? Math.round(p * 100) : Math.round(p * 1000) / 10) + '%';

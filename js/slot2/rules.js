// 島スロット 2 台目「秘境ハンター」（仮の名前。slot2.html・ためし・管理者だけ）の決まり。
//   12/19 本人「モンスターと戦ったり、装備が手に入ったり」「歩く村人は自分の村人に」「一旦それで作ってみて」。
//   よその機種・ゲームの名前・キャラ・見た目はまねしない。モンスターは島のダンジョンの物（js/dungeon/rules.js の ENEMIES）。
//   ふだん → 狩りのチャンス（BAR がそろう。3 回の勝負で倒せたら狩りラッシュ）→ 狩りラッシュ（1 体ずつ戦い、倒すと続く・耐えられなかったら終わり）。
//   当たり・ダメージ・ドロップ・メダルの増減は受け口（tools/webhook/worker.mjs の SLOT2。{ t: 'slot2' }）が決める。
//   ここの DEF・slot2Cfg・spin は受け口と同じ数・同じ引き方（テストで確かめる）。画面は返った flag に合わせて止めて、戦いを見せるだけ。
//   チャンスとラッシュの間はメダルを使わない（回すのはただ）。払い出しは「表の数 × 入った時にかけていた枚数」。

// ---------- 図柄（絵は js/slot2/game.js）----------
//   7（赤・青）・BAR と、島の素材（牙・ウロコ・骨・鉱石）と薬草（リプレイ）
export const SYM = ['r7', 'b7', 'bar', 'kiba', 'uro', 'hone', 'kou', 'yaku'];
export const NAME = { r7: '赤7', b7: '青7', bar: 'BAR', kiba: '牙', uro: 'ウロコ', hone: '骨', kou: '鉱石', yaku: '薬草' };
// リールの帯（21 こま。島オリジナルの並び）。骨と薬草は 5 こま以内に必ずある（すべりで引きこめる）
export const STRIPS = [
  ['r7', 'yaku', 'hone', 'kiba', 'uro', 'yaku', 'hone', 'bar', 'kou', 'yaku', 'hone', 'kiba', 'yaku', 'hone', 'b7', 'yaku', 'hone', 'uro', 'kiba', 'yaku', 'hone'],
  ['r7', 'hone', 'yaku', 'kiba', 'hone', 'kou', 'yaku', 'hone', 'bar', 'yaku', 'hone', 'uro', 'yaku', 'b7', 'hone', 'yaku', 'kiba', 'hone', 'uro', 'yaku', 'kou'],
  ['r7', 'yaku', 'kiba', 'hone', 'yaku', 'kou', 'hone', 'bar', 'yaku', 'uro', 'hone', 'b7', 'yaku', 'hone', 'kiba', 'uro', 'yaku', 'hone', 'bar', 'yaku', 'kou'],
];
export const N = 21;
export const SLIP = 4;
export const LINES = [[1, 1, 1], [0, 0, 0], [2, 2, 2], [0, 1, 2], [2, 1, 0]];
export const linesFor = (bet) => (bet >= 3 ? 5 : bet === 2 ? 3 : 1);
export const BET_MAX = 3;
// そろった図柄 → 当たり（flag）
export const FLAG_OF = { yaku: 'rpl', hone: 'hone', kiba: 'kiba', uro: 'uro', kou: 'kou', bar: 'chn', r7: 'big', b7: 'pre' };
export const SYM_OF = { rpl: 'yaku', hone: 'hone', kiba: 'kiba', uro: 'uro', kou: 'kou', chn: 'bar', big: 'r7', pre: 'b7' };
export const FLAG_NAME = { rpl: 'リプレイ', hone: '骨', kiba: '牙', uro: 'ウロコ', kou: '鉱石', chn: '狩りのチャンス', big: '狩りラッシュ直撃', pre: '強敵の乱入', none: 'はずれ' };

// ---------- モンスター（島のダンジョンの物。名前と見た目は js/dungeon/rules.js の ENEMIES）----------
//   段（tier）：0 弱・1 中・2 強。強い相手ほど続きやすく（村人の耐える数 life が多い）、ごほうびも大きい
export const MON = [
  ['zombie', 0], ['skeleton', 0], ['spider', 0], ['wolf', 0],
  ['boss', 1], ['b75', 1], ['r_snake', 1], ['b100', 1],
  ['r_fiend', 2], ['r_yeti', 2], ['r_eye', 2], ['r_angel', 2],
];
export const MON_KEYS = MON.map((m) => m[0]);
export const tierOf = (k) => { const m = MON.find((x) => x[0] === k); return m ? m[1] : 0; };
export const TIER_NAME = ['弱', '中', '強'];
// スロット専用の素材（受け口に保存）。色は 白 → 青 → 紫 → 金 → 虹。段階 s で段 t の相手を倒すと MAT[min(4, s + t)] が落ちる
//   6 つ目の「星のかけら」は二周目から（下の LAP）。一周目は虹までで止まる
export const MAT = ['kiba', 'uro', 'kou', 'kin', 'niji', 'hosi'];
export const MAT_NAME = { kiba: 'けものの牙', uro: 'ぬしのウロコ', kou: 'まぼろし鉱石', kin: '黄金のツノ', niji: 'にじの結晶', hosi: '星のかけら' };
export const MAT_COLOR = ['白', '青', '紫', '金', '虹', '星'];
export const matOf = (s, t, lp = 0) => MAT[Math.min(lp > 0 ? 5 : 4, s + t)];

// ---------- 装備と強化・編（12/19 本人「秘境ハンターの中で使える装備に。どんどん強化して、作り終えたら次の段階へ」「各編用のカットイン」）----------
//   この台の中だけの装備（冒険・着せ替えとは別）。武器・防具・お守りの 3 つを素材で作り（+0）、+3 まで強化する。
//   3 つとも +3 になったら次の編（段階）へ（0 洞窟編 → 1 砂の墓所編 → 2 炎と氷編 → 3 魔眼の神殿編 → 4 天空編）。編が進むと、出るモンスター・洞窟の色・素材の色・剣の見た目が変わる。
//   強さ（tw・ta・tc）＝ 段階 × 4 ＋ 今の装備の段（作っていない時 0、+0 で 1 … +3 で 4）。0〜20。段階を上げても下がらない。
//   効き目：武器＝当たりのダメージに +1 する「追撃」が tw × 1.5% で出る。防具＝相手の攻撃を「ガード」して耐える数を減らさない（ta × 1.5%）。
//   お守り＝素材が 2 つ落ちる割合が 30% ＋ tc × 2%（メダルには関係ない）。
//   払い戻しは装備で変えない：強くなった分（ラッシュが続きやすい）、ふだんのチャンス・直撃・乱入の割合を下げて、式で同じ払い戻しにそろえる（gearP）。
export const GEAR_SLOTS = ['w', 'a', 'c'];
export const SLOT_NAME = { w: '武器', a: '防具', c: 'お守り' };
export const CHAPTER = ['第一章', '第二章', '第三章', '第四章', '最終章', '真章'];
export const STAGE_NAME = ['洞窟編', '砂の墓所編', '炎と氷編', '魔眼の神殿編', '天空編', '星の頂編'];
export const STAGE_FACE = ['wolf', 'b100', 'r_fiend', 'r_eye', 'r_angel', 'r_yeti']; // 編の強敵（カットインに大きく出す）
//   STAGE_MAX＝一周目の最後の編。二周目からは 1 つ上の「真章 星の頂編」（STAGE_TOP）まで作れる（星のかけら＋余った虹で作る）
export const STAGE_MAX = 4, STAGE_TOP = 5, GEAR_MAX = 3;
export const GEAR_NAME = [
  { w: '骨の剣', a: 'けものの革よろい', c: '牙のお守り' },
  { w: 'ウロコの剣', a: 'ウロコのよろい', c: '青いお守り' },
  { w: '鉱石の剣', a: '鉱石のよろい', c: '紫のお守り' },
  { w: '黄金の剣', a: '黄金のよろい', c: '金のお守り' },
  { w: 'にじの剣', a: 'にじのよろい', c: '虹のお守り' },
  { w: '星の剣', a: '星のよろい', c: '星のお守り' },
];
export const GEAR0 = { s: 0, w: -1, a: -1, c: -1 };
export function normGear(g) {
  const o = g && typeof g === 'object' ? g : {}, lv = (x) => (Number.isInteger(x) && x >= -1 && x <= GEAR_MAX ? x : -1);
  return { s: Number.isInteger(o.s) && o.s >= 0 && o.s <= STAGE_TOP ? o.s : 0, w: lv(o.w), a: lv(o.a), c: lv(o.c) };
}
// 次に作る・強化する時の素材（lv は今の段。-1 は作っていない）。+3 にする時は 1 つ上の色も 1 つ（虹の編は虹を 1 つ多く）。
//   真章（星）は星のかけらと、同じ数の虹（余った虹の使い道）
export function gearCost(s, lv) {
  if (!(lv < GEAR_MAX)) return null;
  const n = [2, 3, 4, 5][lv + 1];
  if (s >= STAGE_TOP) return { hosi: n, niji: n };
  const m = MAT[s], up = MAT[Math.min(4, s + 1)];
  if (lv === GEAR_MAX - 1) return up !== m ? { [m]: n, [up]: 1 } : { [m]: n + 1 };
  return { [m]: n };
}
export const canNext = (g, lp = 0) => { const G = normGear(g); return G.s < (lp > 0 ? STAGE_TOP : STAGE_MAX) && GEAR_SLOTS.every((k) => G[k] >= GEAR_MAX); };

// ---------- 二周目（12/20 本人「二周目を作って」。まず管理者だけ）----------
//   図鑑の 12 体がそろったら次の周へ（一周目は全部の記録、二周目からはその周で倒した数 lz）。装備・メダル・素材・図鑑はそのまま。
//   周が進むと：相手の HP が増える（hp・chp）・倒したごほうびが増える（rw）・見た目は色違いで名前に「真」・星のかけらが落ちる・真章の装備が作れる。
//   払い戻しは周によらずそろえる（gearP の基準は一周目の数 b0）。強さは LAP_CAP 周目で止める（それより先は名前の周だけ進む）
export const LAP_MAX = 9, LAP_CAP = 4;
export const LAP_NAME = ['一周目', '二周目', '三周目', '四周目', '五周目', '六周目', '七周目', '八周目', '九周目', '十周目'];
export const normLap = (x) => (Number.isInteger(x) && x >= 0 && x <= LAP_MAX ? x : 0);
export function lapCfg(S, lp) {
  const n = Math.min(LAP_CAP, normLap(lp));
  if (!n) return S;
  const up = (x, k) => Math.min(99, Math.round(x * (1 + k * n)));
  return { ...S, lp: n, b0: S, hp: S.hp.map((h) => up(h, 0.25)), chp: S.chp + n, rw: { c: S.rw.c, t: S.rw.t.map((x) => Math.min(500, up(x, 0.25))) } };
}
// 二周目の色違い：周ごとに色相をずらす角度（液晶の立体も図鑑の絵も同じ角度。js/slot2/lcd3d.js・game.js）
export const LAP_HUE = (lp) => (normLap(lp) > 0 ? [150, 250, 40, 300][(normLap(lp) - 1) % 4] : 0);
export const lapDone =(lp, zk, lz) => { const z = normLap(lp) > 0 ? lz : zk; return MON.every(([k]) => z && z[k] > 0); };
export const canLap = (lp, zk, lz) => normLap(lp) < LAP_MAX && lapDone(lp, zk, lz);
export function gearFx(g) {
  const G = normGear(g), T = (k) => G.s * 4 + G[k] + 1, tw = T('w'), ta = T('a'), tc = T('c');
  return { s: G.s, tw, ta, tc, cw: tw * 0.015, ba: ta * 0.015, dp: 0.3 + tc * 0.02 };
}
const STAGE_SHIFT = [0, 1, 1, 2, 2, 2]; // 編が進むと、見た目はより強いモンスター（数はその段のまま）

// ---------- 数（65536 分の いくつ）----------
//   p＝ふだん、pc＝狩りのチャンス、pr＝狩りラッシュ。pay＝表の数（× かけた枚数）。dmg＝そろった役のダメージ（ラッシュの赤7 は会心）
//   chp・cg＝チャンスの相手の HP と勝負の回数。hp・life＝ラッシュの相手の HP と、村人が耐えられる数（段ごと）。rw＝倒した時のごほうび（× 枚数）
//   tw＝ラッシュで出る相手の段の割合（合わせて 100）。払い戻しの割合（rtp）は平均 96.6%（12/19 本人の頼み 95〜98%）
export const DEF = {
  on: false, perDay: 1000, gapMs: 1500,
  p: { rpl: 8978, hone: 5243, kiba: 1966, uro: 786, kou: 393, chn: 328, big: 82, pre: 8 },
  pc: { rpl: 6554, hone: 19661, kiba: 13107, uro: 6554, kou: 3277, big: 1311 },
  pr: { rpl: 6554, hone: 19661, kiba: 13107, uro: 6554, kou: 3277, big: 1311 },
  pay: { hone: 2, kiba: 3, uro: 6, kou: 10, chn: 0, big: 15, pre: 15 },
  dmg: { hone: 1, kiba: 2, uro: 3, kou: 4, big: 8 },
  chp: 6, cg: 3,
  hp: [6, 10, 14], life: [2, 4, 7],
  rw: { c: 10, t: [16, 30, 60] },
  tw: [60, 30, 10],
};
const FN = ['rpl', 'hone', 'kiba', 'uro', 'kou', 'chn', 'big', 'pre'];
const FR = ['rpl', 'hone', 'kiba', 'uro', 'kou', 'big'];
export const FLAGS_N = FN, FLAGS_R = FR;
const okInt = (x, lo, hi) => Number.isInteger(x) && x >= lo && x <= hi;
const okArr = (a, n, lo, hi) => Array.isArray(a) && a.length === n && a.every((x) => okInt(x, lo, hi));
export function slot2Cfg(c) {
  const o = c && typeof c === 'object' ? c : {}, D = DEF;
  const tab = (src, def, keys) => { const r = {}; let sum = 0; for (const k of keys) { const x = src && src[k]; r[k] = okInt(x, 0, 65536) ? x : def[k] || 0; sum += r[k]; } return sum <= 65536 ? r : { ...def }; };
  const num = (src, def, lo, hi) => { const r = {}; for (const k of Object.keys(def)) r[k] = src && okInt(src[k], lo, hi) ? src[k] : def[k]; return r; };
  const rw = o.rw && typeof o.rw === 'object' ? o.rw : {};
  return {
    on: !!o.on, perDay: okInt(o.perDay, 1, 100000) ? o.perDay : D.perDay, gapMs: okInt(o.gapMs, 0, 60000) ? o.gapMs : D.gapMs,
    p: tab(o.p, D.p, FN), pc: tab(o.pc, D.pc, FR), pr: tab(o.pr, D.pr, FR),
    pay: num(o.pay, D.pay, 0, 100), dmg: num(o.dmg, D.dmg, 0, 50),
    chp: okInt(o.chp, 1, 99) ? o.chp : D.chp, cg: okInt(o.cg, 1, 10) ? o.cg : D.cg,
    hp: okArr(o.hp, 3, 1, 99) ? o.hp.slice() : D.hp.slice(), life: okArr(o.life, 3, 1, 20) ? o.life.slice() : D.life.slice(),
    rw: { c: okInt(rw.c, 0, 500) ? rw.c : D.rw.c, t: okArr(rw.t, 3, 0, 500) ? rw.t.slice() : D.rw.t.slice() },
    tw: okArr(o.tw, 3, 0, 100) && o.tw.reduce((a, x) => a + x, 0) > 0 ? o.tw.slice() : D.tw.slice(),
  };
}
// 1 回の抽選（rnd を 1 回使う）
export function draw(tab, keys, rnd) {
  let r = Math.floor(rnd() * 65536);
  for (const k of keys) { const n = tab[k] || 0; if (r < n) return k; r -= n; }
  return 'none';
}
const pickTier = (S, rnd) => { const s = S.tw[0] + S.tw[1] + S.tw[2]; let r = rnd() * s; for (let t = 0; t < 3; t++) { if (r < S.tw[t]) return t; r -= S.tw[t]; } return 0; };
const pickMon = (t, rnd, s = 0) => { const tt = Math.min(2, t + (STAGE_SHIFT[s] || 0)), l = MON.filter((m) => m[1] === tt); return l[Math.min(l.length - 1, Math.floor(rnd() * l.length))][0]; };
// 状態 st：{ md: 'n' ふだん | 'c' チャンス | 'r' ラッシュ, b: 入った時の枚数, rp: リプレイの枚数, mon: 相手, t: 相手の段（数を決める。見た目は編で変わる）, hp・mh: 相手の HP・最大, lf・ml: 村人の耐える数・最大, g: チャンスの残り, k: このラッシュで倒した数 }
export const ST0 = { md: 'n', b: 0, rp: 0, mon: '', t: -1, hp: 0, mh: 0, lf: 0, ml: 0, g: 0, k: 0 };
const tierNow = (s) => (s.t >= 0 && s.t <= 2 ? s.t : tierOf(s.mon));
function fight(S, s, t, rnd, st = 0) { const mon = pickMon(t, rnd, st); return { ...s, md: 'r', mon, t, hp: S.hp[t], mh: S.hp[t], lf: S.life[t], ml: S.life[t], g: 0 }; }
export const FX0 = { s: 0, cw: 0, ba: 0, dp: 0.3 };
// 1 回まわす。受け口の slot2Spin と同じ（rnd を使う順も同じ）。E は装備の効き目（gearFx）。
//   返す ev：start（'c'|'r' 入った）・esc（チャンスで逃げられた）・dmg（与えたダメージ）・extra（武器の追撃 +1）・atk（相手の攻撃を受けた）・block（防具でガード）・
//   kill（倒した相手）・drop（{ 素材: 数 }）・lose（ラッシュ終わり）・next（次の相手）・rw（倒したごほうび）
export function spin(S, st, bet, rnd, E = FX0) {
  const s = { ...ST0, ...(st || {}) }, ev = {}, sg = E.s || 0;
  if (s.md === 'c' || s.md === 'r') {
    const b = s.b > 0 ? s.b : 1, flag = draw(s.md === 'c' ? S.pc : S.pr, FR, rnd);
    let d = S.dmg[flag] || 0;
    if (d > 0 && E.cw > 0 && rnd() < E.cw) { d += 1; ev.extra = 1; } // 武器の追撃
    let win = (S.pay[flag] || 0) * b, n = { ...s };
    n.hp = Math.max(0, s.hp - d); ev.dmg = d;
    if (s.md === 'c') n.g = s.g - 1;
    else if (flag === 'none') { if (E.ba > 0 && rnd() < E.ba) ev.block = 1; else { n.lf = s.lf - 1; ev.atk = 1; } } // 防具のガード
    if (n.hp <= 0) { // とどめ：ごほうびと素材。次の相手へ（チャンスはラッシュへ）
      const t = s.md === 'c' ? 0 : tierNow(s), rw = (s.md === 'c' ? S.rw.c : S.rw.t[t]) * b, m = matOf(sg, t, S.lp || 0);
      win += rw; ev.kill = s.mon; ev.rw = rw; ev.drop = { [m]: 1 + (rnd() < E.dp ? 1 : 0) };
      n = fight(S, { ...n, k: s.k + 1 }, pickTier(S, rnd), rnd, sg); ev.next = n.mon;
      if (s.md === 'c') ev.start = 'r';
    } else if (s.md === 'c' && n.g <= 0) { ev.esc = 1; n = { ...ST0 }; }
    else if (s.md === 'r' && n.lf <= 0) { ev.lose = 1; n = { ...ST0 }; }
    return { flag, sub: '', bet: b, free: true, cost: 0, win, st: n, ev };
  }
  const free = s.rp > 0, b = free ? s.rp : bet, flag = draw(gearP(S, E), FN, rnd);
  const win = (S.pay[flag] || 0) * b;
  let n = { ...ST0, rp: flag === 'rpl' ? b : 0 };
  if (flag === 'chn') { const mon = pickMon(0, rnd, sg); n = { ...ST0, md: 'c', b, mon, t: 0, hp: S.chp, mh: S.chp, g: S.cg }; ev.start = 'c'; }
  else if (flag === 'big') { n = fight(S, { ...ST0, b }, pickTier(S, rnd), rnd, sg); ev.start = 'r'; }
  else if (flag === 'pre') { n = fight(S, { ...ST0, b }, 2, rnd, sg); ev.start = 'r'; } // ごくまれ：強いモンスターがいきなり出てくる
  return { flag, sub: '', bet: b, free, cost: free ? 0 : b, win, st: n, ev };
}

// ---------- 払い戻しの割合（式で。リプレイは「かけた分が返る」と数える）----------
//   戦い 1 つ（相手の HP h・村人の耐える数 l）の中で、もらえる数の見こみ・倒せる割合を、状態ごとに順に計算する。cw＝追撃、ba＝ガード
function fightVal(S, tab, h0, l0, cap, E) { // cap：チャンスの勝負の回数（null はラッシュ：耐える数で終わる）
  const cw = E ? E.cw : 0, ba = E ? E.ba : 0;
  const P = {}; let rest = 0; for (const k of FR) { P[k] = (tab[k] || 0) / 65536; rest += P[k]; } P.none = 1 - rest;
  const memo = new Map();
  const V = (h, l) => { // → [もらう見こみ（倒したごほうびは別）, 倒せる割合]
    if (h <= 0) return [0, 1];
    if (l <= 0) return [0, 0];
    const key = h * 1000 + l; if (memo.has(key)) return memo.get(key);
    let e = 0, w = 0, self = 0;
    const go = (q, h2, l2) => { if (q > 0) { const [e2, w2] = V(h2, l2); e += q * e2; w += q * w2; } };
    for (const f of [...FR, 'none']) {
      const p = P[f], d = S.dmg[f] || 0, pay = S.pay[f] || 0;
      if (!p) continue;
      e += p * pay;
      if (cap != null) { if (d > 0) { go(p * cw, h - d - 1, l - 1); go(p * (1 - cw), h - d, l - 1); } else go(p, h, l - 1); continue; }
      if (f === 'none') { self += p * ba; go(p * (1 - ba), h, l - 1); continue; } // ガードした時はそのまま
      if (d === 0) { self += p; continue; } // リプレイ（回避）はそのまま
      go(p * cw, h - d - 1, l); go(p * (1 - cw), h - d, l);
    }
    const r = [e / (1 - self), w / (1 - self)]; memo.set(key, r); return r;
  };
  return V(h0, cap != null ? cap : l0);
}
export function rtp(S, E = FX0) {
  const pn = (k) => (S.p[k] || 0) / 65536;
  // ラッシュ：1 戦ごとに段を引く。倒せば続く（幾何級数）
  const tw = S.tw.map((x) => x / (S.tw[0] + S.tw[1] + S.tw[2]));
  const F = [0, 1, 2].map((t) => { const [e, w] = fightVal(S, S.pr, S.hp[t], S.life[t], null, E); return { e, w, v: e + w * S.rw.t[t] }; });
  const A = tw.reduce((a, p, t) => a + p * F[t].v, 0), C = tw.reduce((a, p, t) => a + p * F[t].w, 0);
  const rush = A / (1 - C); // ラッシュに入った時の見こみ（かけた枚数あたり）
  const [ce, cw] = fightVal(S, S.pc, S.chp, 0, S.cg, E);
  const chance = ce + cw * (S.rw.c + rush);
  const pre = F[2].v + F[2].w * rush;
  const small = pn('rpl') + ['hone', 'kiba', 'uro', 'kou', 'chn', 'big', 'pre'].reduce((a, k) => a + pn(k) * (S.pay[k] || 0), 0);
  const hunt = pn('chn') * chance + pn('big') * rush + pn('pre') * pre;
  return { rtp: small + hunt, small, hunt, rush, chance, pre, cont: C, chanceWin: cw, win: F.map((f) => f.w) };
}
// 装備に合わせたふだんの表：強くなって狩りの見こみが上がった分だけ、チャンス・直撃・乱入を減らす（払い戻しは装備なしと同じ）。
//   二周目（lapCfg の b0 がある）は、一周目の装備なしの払い戻しにそろえる（相手が強くなって下がった分はチャンスを増やす）
export function gearP(S, E) {
  if (!S.b0 && (!E || (!(E.cw > 0) && !(E.ba > 0)))) return S.p;
  const r0 = rtp(S.b0 || S, FX0), r1 = rtp(S, E || FX0), pn = (k) => (S.p[k] || 0) / 65536;
  const X = pn('chn') * (r1.chance + (S.pay.chn || 0)) + pn('big') * (r1.rush + (S.pay.big || 0)) + pn('pre') * (r1.pre + (S.pay.pre || 0)); // 減らせる所
  const f = (r0.rtp - (r1.rtp - X)) / X, sc = (k) => Math.max(1, Math.round((S.p[k] || 0) * f));
  return { ...S.p, chn: sc('chn'), big: sc('big'), pre: sc('pre') };
}
export const rtpGear = (S, E) => rtp({ ...S, p: gearP(S, E) }, E);

// ---------- 見え方（画面と同じ判定。js/slot/rules.js と同じ考え方）----------
const md = (i) => ((i % N) + N) % N;
export const symAt = (r, stop, row) => STRIPS[r][md(stop + row - 1)];
export function judge(stops, bet) {
  const out = [];
  for (let l = 0; l < linesFor(bet); l++) {
    const L = LINES[l], a = symAt(0, stops[0], L[0]), b = symAt(1, stops[1], L[1]), c = symAt(2, stops[2], L[2]);
    if (a === b && b === c) out.push({ line: l, flag: FLAG_OF[a] });
  }
  return out;
}
export function fits(stops, bet, flag) {
  const w = judge(stops, bet);
  if (flag === 'none') return w.length === 0;
  return w.length > 0 && w.every((x) => x.flag === flag);
}
export function stopAt(r, p0, fixed, bet, flag) {
  for (let d = 0; d < N; d++) { const c = md(p0 - d), f = fixed.slice(); f[r] = c; if (feasible(f, bet, flag)) return c; }
  return md(p0);
}
function feasible(f, bet, flag) {
  const free = [0, 1, 2].filter((i) => f[i] == null);
  if (!free.length) return fits(f, bet, flag);
  const g = f.slice(), rec = (k) => { if (k === free.length) return fits(g, bet, flag); for (let s = 0; s < N; s++) { g[free[k]] = s; if (rec(k + 1)) return true; } return false; };
  return rec(0);
}

// ---------- 称号（図鑑の 12 体を全部倒した時。この台の記録に入る）・素材が足りるか ----------
export const TITLES = { t_zukan: '伝説の狩人', t_lap: '真・伝説の狩人' };
export const ZUKAN_TITLE = 't_zukan'; // 図鑑の 12 体を全部倒した時
export const LAP_TITLE = 't_lap'; // 二周目の図鑑を全部そろえた時（二周目は管理者だけなので、ほかの人の称号の一覧には出さない）
export const canPay = (have, cost) => Object.entries(cost).every(([k, n]) => ((have && have[k]) || 0) >= n);

// ---------- 液晶の前ぶれ（ふだんの時。受け口が決めた flag から筋書きを決める）----------
//   影（モンスターの影が奥に見える）・足音・岩が落ちる。熱さの色 0 青 → 1 緑 → 2 赤 → 3 金 → 4 虹。チャンス・直撃はたいてい影が出る
export const PRE_T = {
  hot: { on: 0.9, heat: [0.06, 0.18, 0.4, 0.26, 0.1] },
  small: { on: 0.12, heat: [0.7, 0.3, 0, 0, 0] },
  none: { on: 0.04, heat: [0.66, 0.28, 0.06, 0, 0] },
};
const pickW = (w, u) => { let a = 0; for (let i = 0; i < w.length; i++) { a += w[i]; if (u < a) return i; } return w.length - 1; };
export const preKind = (flag) => (flag === 'chn' || flag === 'big' || flag === 'pre' ? 'hot' : flag === 'none' ? 'none' : 'small');
export function prePlan(flag, rnd) {
  const t = PRE_T[preKind(flag)];
  if (rnd() >= t.on) return null;
  const heat = flag === 'pre' ? 4 : pickW(t.heat, rnd());
  return { heat, shadow: heat >= 1 || rnd() < 0.5, steps: 1 + Math.min(3, heat) };
}
export const HEAT_LINE = ['なにかいる…?', 'けはいがする!', '大きな影!!', 'まちがいない!!', '強敵だ!!'];
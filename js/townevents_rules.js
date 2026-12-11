// 島の新しい建物（ためし・管理者だけ）の「村人の出来事」を決まりで作る。js/townevents.js から使う。
//   日付と村人から決まる乱数（同じ日なら何度開いても同じ結果）。サーバー・data/ には書かない。
//   出来事の種類：長になる（head）・建物の格が上がる（up）・ふだんの出来事（act：買い物・観覧車・稲刈り など）。
//   admin（_winter0203）は出来事に出さない。
export const EV_START = '2026-12-11'; // 建物を置いた日（この日を 0 日目に数える）
export const EV_DAYS = 7;             // カードの記録に残す日数

// 建物：名前・誰の案か（コメントの名前と、その時のいいね数）・長の呼び名・格（上がると名前と長の呼び名が変わる）・ふだんの出来事
//   {a}・{b} は村人の名前（〇〇さん）。bubble は頭の上の吹き出し（短く 1 行）
export const EV_BLDGS = [
  { id: 'police', name: '警察署', by: '1_t324', likes: 1, wish: '警察のトップやりたいです',
    ranks: [{ name: '警察署', head: '署長' }, { name: '警察庁', head: '長官', at: 1 }],
    acts: [['{a}さんが町をパトロールしました', 'パトロール中！'], ['{a}さんが落とし物を交番へ届けました', '落とし物です！'], ['{a}さんが{b}さんに道案内しました', 'こっちですよ'], ['{a}さんが交通安全の旗をふりました', '安全第一！']] },
  { id: 'dentist', name: 'はいしゃさん', by: '____ayu.s2zt', likes: 2, wish: '歯医者さんやスーパーと作って欲しいです',
    ranks: [{ name: 'はいしゃさん', head: '院長' }, { name: '歯科センター', head: 'センター長', at: 4 }],
    acts: [['{a}さんが歯のけんしんを受けました', 'むし歯ゼロ！'], ['{a}さんが歯みがきを教わりました', 'シャカシャカ'], ['{a}さんと{b}さんが待合室でおしゃべり', '次はだれ？']] },
  { id: 'super', name: 'スーパー', by: '____ayu.s2zt', likes: 2, wish: '歯医者さんやスーパーと作って欲しいです',
    ranks: [{ name: 'スーパー', head: '店長' }, { name: '大型スーパー', head: '支配人', at: 3 }],
    acts: [['{a}さんがスーパーで{g}を買いました', '{g}ゲット！'], ['{a}さんがレジのお手伝いをしました', 'いらっしゃいませ'], ['{a}さんがタイムセールで{g}をお得に買いました', 'タイムセール！']] },
  { id: 'park', name: 'ゆうえんち', by: 'kuu40932', likes: 2, wish: '遊園地とかはどうかな',
    ranks: [{ name: 'ゆうえんち', head: '園長' }, { name: 'テーマパーク', head: '社長', at: 5 }],
    acts: [['{a}さんと{b}さんが観覧車に乗りました', '観覧車たかい！'], ['{a}さんがメリーゴーランドに乗りました', 'お馬さん！'], ['{a}さんと{b}さんがコーヒーカップでくるくる', 'くるくる〜'], ['{a}さんがふうせんをもらいました', 'ふうせん！']] },
  { id: 'paddy', name: '田んぼ', by: 'kuu40932', likes: 2, wish: 'あと田んぼがあるといいかも',
    ranks: [{ name: '田んぼ', head: '親方' }, { name: '米どころ', head: '米づくり名人', at: 6 }],
    acts: [['田んぼで{a}さんが稲刈りをしました', '稲刈りだ！'], ['{a}さんと{b}さんがかかしを直しました', 'かかし直し'], ['{a}さんが田んぼの水を見回りました', '水よし！'], ['{a}さんが新米でおにぎりを作りました', '新米おにぎり']] },
  { id: 'theater', name: '映画館', by: '', likes: 0, wish: 'コメントの「劇場」',
    ranks: [{ name: '映画館', head: '館長' }, { name: '大劇場', head: '支配人', at: 5 }],
    acts: [['{a}さんと{b}さんが映画を見ました', '映画たのしみ'], ['{a}さんがポップコーンを買いました', 'ポップコーン！'], ['{a}さんが舞台で歌いました', 'ラララ〜']] },
  { id: 'petcafe', name: '犬ねこカフェ', by: '', likes: 0, wish: 'コメントの「犬カフェ」「猫カフェ」',
    ranks: [{ name: '犬ねこカフェ', head: '店長' }, { name: '犬ねこの森カフェ', head: 'オーナー', at: 6 }],
    acts: [['{a}さんが犬ねこカフェで猫をなでました', 'ねこかわいい'], ['{a}さんが子犬とあそびました', 'わんわん！'], ['{a}さんと{b}さんがラテを飲みました', 'ほっこり']] },
  { id: 'yaoya', name: '八百屋', by: '', likes: 0, wish: '島のみんなの案',
    ranks: [{ name: '八百屋', head: '店主' }, { name: '青果市場', head: '市場長', at: 4 }],
    acts: [['{a}さんが八百屋で{v}を買いました', '{v}ください'], ['{a}さんが畑の{v}をとどけました', '{v}とれた！']] },
  { id: 'haniwa', name: 'はにわの銅像', by: 'haniwatapo', likes: 0, wish: 'はにわの銅像欲しい！',
    ranks: [{ name: 'はにわの銅像', head: '守り人' }, { name: 'はにわ名所', head: '観光大使', at: 3 }],
    acts: [['{a}さんがはにわの銅像と写真をとりました', 'はい、はにわ！'], ['{a}さんと{b}さんが銅像をみがきました', 'ピカピカ']] },
];
const GOODS = ['パン', '牛乳', 'たまご', 'お米', 'りんご', 'アイス'];
const VEG = ['トマト', 'キャベツ', 'にんじん', 'だいこん', 'かぼちゃ', 'ねぎ'];

// 文字から 32 ビットの数（同じ文字なら同じ数）
export function hash32(s) { let h = 2166136261 >>> 0; for (const c of String(s)) { h ^= c.codePointAt(0); h = Math.imul(h, 16777619) >>> 0; } return h >>> 0; }
// 種からの乱数（0〜1）
export function seeded(seed) { let a = hash32(seed); return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
// 日本の日付（YYYY-MM-DD）
export function jstDate(ms = Date.now()) { return new Date(ms + 9 * 3600e3).toISOString().slice(0, 10); }
const dayMs = (d) => Date.parse(d + 'T00:00:00Z');
export function dayNo(date) { return Math.max(0, Math.round((dayMs(date) - dayMs(EV_START)) / 864e5)); }
const addDays = (date, n) => new Date(dayMs(date) + n * 864e5).toISOString().slice(0, 10);
const md = (date) => `${+date.slice(5, 7)}/${+date.slice(8, 10)}`;

// 出来事に出てよい村人：表示名があり、かくれていない・admin でない
const ADMIN = /^_?winter0203$/i;
export function evPeople(villagers) {
  const seen = new Set();
  return (villagers || []).filter((v) => v && v.key && !v.hidden && !v.left && !v.staff).map((v) => ({ key: v.key, name: String(v.display || v.name || '') }))
    .filter((p) => p.name && p.name !== 'admin' && !ADMIN.test(p.name) && !seen.has(p.key) && seen.add(p.key)).sort((a, b) => (a.key < b.key ? -1 : 1));
}

// その建物の長（ずっと同じ人）：案を出した人が村人ならその人、いなければ建物と村人から決まる人
export function headOf(b, people) {
  if (!people.length) return null;
  const by = b.by && people.find((p) => p.name === b.by);
  if (by) return by;
  return people[Math.floor(seeded('head|' + b.id + '|' + people.length)() * people.length)];
}
// その日の格（0 から）
export function rankOn(b, n) { let r = 0; b.ranks.forEach((x, i) => { if (x.at != null && n >= x.at) r = i; }); return r; }

// その日の出来事（時間の順）。{ date, day, hour, bid, kind, text, bubble, who: [key…] }
export function eventsOn(date, villagers) {
  const people = evPeople(villagers), n = dayNo(date), out = [];
  if (!people.length) return out;
  for (const b of EV_BLDGS) {
    const R = seeded(date + '|' + b.id), head = headOf(b, people), pick = (not = []) => { for (let k = 0; k < 20; k++) { const p = people[Math.floor(R() * people.length)]; if (!not.includes(p)) return p; } return people[0]; };
    const say = (kind, hour, text, bubble, who) => out.push({ date, day: n, hour, bid: b.id, kind, text, bubble, who: who.map((p) => p.key), names: who.map((p) => p.name) });
    const rk = rankOn(b, n), rank = b.ranks[rk];
    if (n === 0) say('head', 9, `${head.name}さんが${b.ranks[0].name}の${b.ranks[0].head}になりました`, `${b.ranks[0].head}になりました！`, [head]);
    if (rk > 0 && rank.at === n) say('up', 10, `${b.ranks[rk - 1].name}が${rank.name}になりました（${head.name}さんが${rank.head}に）`, `${rank.name}になった！`, [head]);
    const nAct = 2 + Math.floor(R() * 2);
    for (let i = 0; i < nAct; i++) {
      const [t, bub] = b.acts[Math.floor(R() * b.acts.length)], a = pick(), bb = pick([a]);
      const g = GOODS[Math.floor(R() * GOODS.length)], v = VEG[Math.floor(R() * VEG.length)];
      const fill = (s) => s.replace('{a}', a.name).replace('{b}', bb.name).replace(/\{g\}/g, g).replace(/\{v\}/g, v);
      say('act', 11 + Math.floor(R() * 9), fill(t), fill(bub), t.includes('{b}') ? [a, bb] : [a]);
    }
  }
  return out.sort((x, y) => x.hour - y.hour || (x.bid < y.bid ? -1 : 1));
}

// 建物ごとの今のようす：名前（格）・長・記録（新しい順。今日までの EV_DAYS 日）
export function bldgStatus(date, villagers) {
  const people = evPeople(villagers), n = dayNo(date), log = new Map(EV_BLDGS.map((b) => [b.id, []]));
  for (let k = Math.min(n, EV_DAYS - 1); k >= 0; k--) { const d = addDays(date, -k); for (const e of eventsOn(d, villagers)) log.get(e.bid).push({ ...e, md: md(d) }); }
  return Object.fromEntries(EV_BLDGS.map((b) => {
    const rk = rankOn(b, n), head = headOf(b, people);
    return [b.id, { id: b.id, name: b.ranks[rk].name, headTitle: b.ranks[rk].head, head: head ? head.name : '', rank: rk, by: b.by, likes: b.likes, wish: b.wish, log: log.get(b.id).reverse() }];
  }));
}

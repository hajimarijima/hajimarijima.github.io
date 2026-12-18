// どのページでも使うもの
import { makeSkin, lookOptKey } from './skingen.js';
import { decodeWorld } from './tilemap.js';
import { diaryPath } from './datafiles.js';
import { versusTitles } from './versus.js';
import { fillAccount } from './account.js'; // 町のアカウントのユーザー名（config.account の 1 か所）
import { icon } from './icons.js'; // 上のメニューのアイコン（Lucide の形）
import { setupMenu } from './menu.js'; // スマホの右上のメニュー
import { pageHidden, gatePage, loggedIn } from './pages.js'; // しまっておくページ（config.pages）
import { readStore, sessionToken } from './session.js'; // ログインの印（ID でログインした印・期限内の前のリンクの印）
export const JOB = { wood: '木を切る', stone: '岩を掘る', food: '食べ物を集める', smith: '鍛冶（道具や防具を作る）' };
export const RES = { wood: '木材', stone: '石', food: '食べ物' };
export const RES_COLOR = { wood: '#b07a45', stone: '#8d939b', food: '#6aa84f' };
export const ACTION = { level: '村のまん中を整地している', chop: '木を切っている', dig: '岩を掘っている', dig_last: '岩を掘り終えた', berry: '木の実を集めている', apple: 'りんごをもいでいる', till: '畑を耕している', tend: '畑の世話をしている', harvest: '畑で収穫している', forage: '草や実を集めている', fish: '池で釣りをしている', ranch: '柵の動物の世話をしている', hunt: '動物を追いかけている', rest: 'ケガで休んでいる', smith: '鍛冶屋で金づちをふるっている' };

// 関係の名前と色（tools/social.js の KIND と同じ）
export const KIND = { family: '家族', best: '親友', friend: '友だち', rival: 'ライバル', crush: '片思い', known: '知り合い' };
export const KIND_COLOR = { family: '#c58b2b', best: '#d9506a', friend: '#4b9a5e', rival: '#3f78b8', crush: '#b05cc4', known: '#9a9488' };
export const MBTI = ['ISTJ', 'ISFJ', 'INFJ', 'INTJ', 'ISTP', 'ISFP', 'INFP', 'INTP', 'ESTP', 'ESFP', 'ENFP', 'ENTP', 'ESTJ', 'ESFJ', 'ENFJ', 'ENTJ'];
export const LETTER = { E: 'よくしゃべる', I: 'ひとりで働くのが好き', N: '新しいものの話が好き', S: '目の前の仕事を大事にする', T: '段取りを考える', F: '仲間思い', J: '計画どおりに進めたい', P: '気まぐれ' };
export const mdText = (md) => { if (!md) return ''; const [m, d] = md.split('-'); return `${+m}月${+d}日`; };

const cache = {}, raw = {};
const fetchData = (name) => raw[name] || (raw[name] = fetch('data/' + name + '.json', { cache: 'no-cache' }).then((r) => { if (!r.ok) throw new Error(name + '.json を読めません'); return r.json(); }));
// 受け口の /me を 1 回だけ聞く（専用のリンクの印がある端末だけ。js/mine.js の whoami と共通）。{ status, body } か null
let meP = null;
export function meOnce() {
  if (meP) return meP;
  meP = (async () => {
    const cfg = await fetchData('config').catch(() => ({}));
    const tok = sessionToken(cfg); // ID でログインした印か、期限内の前のリンクの印（js/session.js）
    if (!tok) return null;
    const base = String((cfg && cfg.play && cfg.play.apiUrl) || '').trim().replace(/\/+$/, '');
    if (!base) return null;
    // cache: 'no-store'：Safari が前の印の答え（前の村人）を使い回さないように
    try { const r = await fetch(base + '/me', { headers: { Authorization: 'Bearer ' + tok }, cache: 'no-store' }); return { status: r.status, body: await r.json().catch(() => ({})) }; } catch (e) { return { status: 0, body: {} }; }
  })();
  return meP;
}
export function resetMe() { meP = null; }
// iPhone は「ホーム画面に追加」したアプリと Safari で保存場所（localStorage）が別なので、アプリで開くと印がなくログインが外れる。
//   ログイン中の端末では、ホーム画面のアプリが開く URL（manifest の start_url）を「./?idme=印」（ID でログインした印）か
//   「./?me=印」（期限内の前のリンクの印）にする。開くと js/mine.js が印を覚えて URL から消す
(function homeAppKeepsLogin() {
  try {
    const link = document.querySelector('link[rel="manifest"]');
    if (!link) return;
    fetchData('config').catch(() => ({})).then((cfg) => {
      const st = readStore(), tok = sessionToken(cfg, st);
      if (!tok) return;
      const src = new URL(link.getAttribute('href'), location.href).href;
      return fetch(src).then((r) => r.json()).then((m) => {
        const base = new URL('./', src).href;
        m.start_url = base + (st.id === tok ? '?idme=' : '?me=') + tok; m.scope = base; m.id = base; // id は印なしのまま（追加し直しても同じアプリ）
        m.icons = (m.icons || []).map((i) => ({ ...i, src: new URL(i.src, src).href }));
        link.setAttribute('href', 'data:application/manifest+json,' + encodeURIComponent(JSON.stringify(m)));
      });
    }).catch(() => { /* 変えられなくても、ふだんの manifest のまま */ });
  } catch (e) { /* なくてもよい */ }
})();
// 管理者用の村人（tools/staff.js）は公開のファイルにいない。自分の端末だけ /me が中身を返すので、暮らしと「自分を探す一覧」に足す
// 管理者用の村人は、名前を「admin」と出す（ユーザー名は出さない）
const staffSelf = async () => { const m = await meOnce(); const s = m && m.status === 200 && m.body && m.body.staff; return s && s.villager && s.villager.key ? { ...s, villager: { ...s.villager, display: 'admin' } } : null; };
export async function load(name) {
  if (!cache[name]) cache[name] = name === 'life' ? Promise.all([fetchData(name), staffSelf()]).then(([L, s]) => (s && s.life ? { ...L, [s.villager.key]: s.life } : L)) : fetchData(name);
  return cache[name];
}
// 自分を探す時の村人の一覧（管理者用の村人なら自分を足す。js/mine.js）
export const loadAllVillagers = () => Promise.all([fetchData('villagers'), staffSelf()]).then(([vs, s]) => (s && Array.isArray(vs) && !vs.some((v) => v.key === s.villager.key) ? [...vs, s.villager] : vs));
// 投票のお休み中か（config.votePause.on）。お休みの間は新しい投票を開かない
export const votePaused = (config) => !!(config && config.votePause && config.votePause.on);
export async function loadAll() {
  const [config, state, villagers, world, life, history, social] = await Promise.all([...['config', 'state', 'villagers', 'world', 'life', 'history'].map(load), load('social').catch(() => ({ pairs: {}, talks: [], view: {}, edges: [] }))]);
  const active = villagers.filter((v) => v.joinedDay <= state.day);
  // 投票のお休み（config.votePause.on）の間は、お休みのあとに始まった投票を画面に出さない（帯・投票のページ・案内。tools/people.js の voteInPause と同じ決まり）
  if (votePaused(config) && Array.isArray(state.votes)) {
    const f = String(config.votePause.from || '').trim();
    const from = f ? Date.parse(f.replace(' ', 'T') + (/[+Z]/.test(f.slice(10)) ? '' : '+09:00')) : 0;
    state.votes = state.votes.filter((v) => v.kind === 'base' || (v.opensAt && Date.parse(v.opensAt) < from));
    state.vote = state.votes[0] || null;
  }
  // world.json の木と岩は地図の文字で入っているので、いつもの一覧に戻す
  return { config, state, villagers, active, world: decodeWorld(world), life, history, social };
}
// 日記は人ごとのファイル（開いた時だけ読む）。古い形（life.json の中）ならそれを使う
export async function loadDiary(key, L) {
  if (L && Array.isArray(L.diary)) return L.diary;
  // 日記は 64 組のファイルに分けてある。{ key: {diary} }
  try {
    const r = await fetch('data/' + diaryPath(key), { cache: 'no-cache' });
    if (r.ok) {
      const d = await r.json();
      const e = (d && d[key]) || {};
      if (Array.isArray(e.diary)) return e.diary;
    }
  } catch (e) { /* 読めない時は今日の分だけ */ }
  return L && L.diaryLast ? [L.diaryLast] : [];
}

// 画面の整理（12/12 ためし。config.tidy.on）を見せる端末か：管理者（/me の staff）か、手元（localhost）の見本（?demo-me=1）だけ。ほかの人は今のまま
export async function tidyOn(cfg) {
  if (!(cfg && cfg.tidy && cfg.tidy.on)) return false;
  try { if (/^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname) && new URLSearchParams(location.search).get('demo-me') === '1') return true; } catch (e) { /* なくてもよい */ }
  const m = await meOnce().catch(() => null);
  return !!(m && m.status === 200 && m.body && m.body.staff);
}

export function nav(current) {
  // [ページ, 名前]。NAV_ICON はそのアイコン（js/icons.js）。PC は上の帯、スマホの幅は右上のメニューボタン（js/menu.js・css/style.css）
  //   投票（vote.html）は 12/12 にメニューから外した（次に建つ物の投票はもうない。ページのファイルはそのまま）
  const items = [['index.html', '町'], ['history.html', '年表'], ['people.html', '村人'], ['rank.html', 'ランキング'], ['badges.html', 'バッジ'], ['play.html', '遊ぶ'], ['me.html', '自分の村人']];
  const NAV_ICON = { 'index.html': 'house', 'history.html': 'calendar-days', 'people.html': 'users', 'rank.html': 'trophy', 'badges.html': 'award', 'play.html': 'gamepad-2', 'me.html': 'circle-user' };
  // DM で届いた専用のリンク（?me=印）で来た時は、最初の案内のシートを出さない（js/joinsheet.js）。印の保存と「自分の村人」の名前・顔は js/mine.js
  if (/[?&]me=/.test(location.search)) { try { localStorage.setItem('town.joinSeen', '1'); } catch (e) { /* 覚えられなくてもよい */ } }
  const el = document.createElement('header');
  el.className = 'site-head';
  // 町のページは「./」で開く（URL の末尾に index.html が付かないように）
  const link = (h) => (h === 'index.html' ? './' : h.replace(/\.html$/, '')); // アドレスに .html を出さない（12/19 本人「なしにして欲しいな」）
  el.innerHTML = '<a class="brand" href="./">はじまり島</a><nav aria-label="ページ"></nav>';
  document.body.prepend(el);
  // しまっておくページ（config.json の pages・js/pages.js）はメニューに出さない。設定を読むまでページの中身は見せない（町の画面はそのまま）
  const root = document.documentElement;
  if (current !== 'index.html') root.classList.add('pg-wait');
  fetchData('config').catch(() => ({})).then((cfg) => {
    // 整理（管理者だけ）：年表は島の画面の「年表」タブと同じ中身なので、メニューからは外す（タブの「年表をぜんぶ読む」から開ける）。
    //   /me の答えを待たずにメニューを出し、管理者とわかったら html に tidy を付けて年表の行を消す
    tidyOn(cfg).then((t) => {
      if (!t) return;
      root.classList.add('tidy');
      if (current !== 'history.html') for (const a of document.querySelectorAll('.site-head nav a[href="history"], #sitemenu a[href="history"]')) (a.closest('li') || a).remove();
    }).catch(() => {});
    // 「遊ぶ」はログインした人だけ（ログインしていない人には出さない。直リンクは js/loginwall.js の「ログインすると遊べます」）
    const shown = items.filter(([h]) => !pageHidden(cfg, h) && !(h === 'play.html' && !loggedIn(cfg)));
    el.querySelector('nav').innerHTML = shown.map(([h, t]) => `<a href="${link(h)}"${h === current ? ' class="on" aria-current="page"' : ''}>${icon(NAV_ICON[h], { size: 18 })}<span>${t}</span></a>`).join('');
    setupMenu(el, shown.map(([h, t]) => ({ href: link(h), text: t, icon: NAV_ICON[h], on: h === current })));
    gatePage(cfg, current);
    root.classList.remove('pg-wait');
    import('./mine.js').then((m) => m.setupMine()).catch((e) => console.warn('自分の村人の表示', e));
    // 毎日のログインボーナス（島コイン 50 枚。まず管理者だけ。足すのは受け口）：ログインの印がある時と、手元の見本だけ読み込む
    if (cfg && cfg.coin && cfg.coin.on && (loggedIn(cfg) || (/^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname) && /[?&]demo-me=1\b/.test(location.search)))) import('./dailycoin.js').then((m) => m.dailyCoin(cfg)).catch(() => {});
  });
}

// 村人が 0 人の時の案内（どの画面でも同じ言葉）
// 住むのは DM で（config.joinWord を DM で送る）。せまい画面では「まだだれもいません。」の後で 2 行に分かれ、とちゅうでは折り返さない
const emptyParts = (config) => ['まだだれもいません。', `DM で『${(config && config.joinWord) || '住みたい'}』と送ると、すぐ村人に`];
export const emptyText = (config) => emptyParts(config).join('');
export function emptyNote(config) { return `<p class="empty">${emptyParts(config).map((s) => `<span class="nw">${esc(s)}</span>`).join('')}</p>`; }

// 0 日目（町が始まる前）の案内。config.startAt（日本時間）が決まっていれば、その日時も出す。1 日目より後は ''
export function startAtMs(s) {
  if (!s) return null;
  let t = String(s).trim().replace(' ', 'T');
  if (/^\d{4}-\d{2}-\d{2}$/.test(t)) t += 'T06:00';
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(t)) t += ':00';
  if (!/[zZ]|[+-]\d{2}:?\d{2}$/.test(t)) t += '+09:00';
  const ms = Date.parse(t);
  return Number.isFinite(ms) ? ms : null;
}
export function startNote(state, config) {
  if (!state || state.day >= 1) return '';
  const ms = startAtMs(config && config.startAt);
  if (ms == null) return '町はまだ始まっていません（0日目）。始まる日は、町のアカウントでお知らせします。';
  const d = new Date(ms + 9 * 3600e3);
  const when = `${d.getUTCMonth() + 1}月${d.getUTCDate()}日 ${d.getUTCHours()}時${d.getUTCMinutes() ? String(d.getUTCMinutes()).padStart(2, '0') + '分' : ''}`;
  return `町はまだ始まっていません（0日目）。${when}から1日目が始まります。`;
}
// 「住みたい」の案内（どの画面でも同じ言葉）
export const joinText = (config) => `フォローして、インスタの投稿に「${(config && config.joinWord) || '住みたい'}」とコメントすると、すぐ町に住めます（15 分ほどで入居）。` +
  // 道具・誕生日・好きな食べ物などを書いて送る案内はなくした（12/11 本人：プロフィールで設定できるので不要）
  (config && config.jobChange && config.jobChange.enabled === false ? '' : `作業も「作業 釣り」のようにコメントすると変えられます（1 日 ${(config && config.jobChange && config.jobChange.perDay) || 1} 回まで）。`) +
  dmJoinText(config);
// DM で入居（config.dm.enabled の時だけ config.dm.howTo を出す。docs/DMで入居する手順.md）
//   文の {account} は config.account（js/account.js）
export const dmJoinText = (config) => (config && config.dm && config.dm.enabled === true && config.dm.howTo ? fillAccount(config.dm.howTo, config) : '');
// MBTI を出すか（config.mbtiOn）。村人の MBTI の文（書いていない人は ''）。例「MBTI：INFP-T」
export const mbtiOn = (config) => !config || config.mbtiOn !== false;
export const mbtiText = (v, config) => (mbtiOn(config) && v && v.mbti ? `MBTI：${v.mbti}${v.mbtiAT ? '-' + v.mbtiAT : ''}` : '');

export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
// 称号（v.titles の id → config.titles.list の名前と説明）。バッジの HTML（説明は title 属性）
// 対決投票の称号（js/versus.js の versusTitles。お題ごとに config.versus から作る）も同じように並べる
export const allTitles = (config) => [...((config && config.titles && config.titles.list) || []), ...versusTitles(config)];
export const titlesOf = (v, config) => { const all = allTitles(config); return ((v && v.titles) || []).map((id) => all.find((t) => t.id === id)).filter(Boolean); };
// 村人が持っているバッジを全部（称号バッジ → 技能バッジ config.badges の順）。{ kind, id, name, desc, src, icon }
// 称号の絵は config の img（icons/title_<id>.png）、技能バッジは icons/badge_<id>_<段>.png（はじまりの住人は icons/badge_founder.png）
export function badgeList(v, config, L) {
  const out = titlesOf(v, config).map((t) => ({ kind: 'title', id: t.id, name: t.name, desc: t.desc || '', src: t.img || '', icon: t.icon || '★' }));
  const BG = config && config.badges, got = (L && L.badges) || {};
  if (BG && BG.list) for (const [id, B] of Object.entries(BG.list)) {
    const tr = got[id]; if (tr == null || tr < 0) continue;
    out.push({ kind: 'skill', id, tier: tr, founder: !!B.founder, name: B.founder ? B.name : `${B.name}（${(BG.tierNames || [])[tr] || ''}）`, desc: B.note || '', src: B.founder ? `icons/badge_${id}.png` : `icons/badge_${id}_${tr}.png`, icon: '●' });
  }
  return out;
}
// バッジの絵 1 つ（絵がない称号は印の文字）
export const badgeIcon = (b, size = 24) => (b.src ? `<img class="bdgimg pixel" src="${esc(b.src)}" alt="${esc(b.name)}" width="${size}" height="${size}" loading="lazy" decoding="async">` : `<span class="bdgtxt">${esc(b.icon || '★')}</span>`);
// 小さなバッジの並び（町のカード・住人一覧）。称号が 2 つまでなら名前も出す。それより多い時と技能バッジは絵だけ（名前と説明は title に）
// バッジのめずらしさ（大きいほどめずらしい）：称号 ＞ 技能バッジの段の高い物 ＞ はじまりの住人
export const badgeRarity = (b) => (b.kind === 'title' ? 100 : b.founder ? 5 : 10 + (b.tier || 0) * 10);
//   max：その数まで（めずらしい順）。のこりは「+N」（全部は村人のページで見る）
export const titleBadges = (v, config, L, max = 0) => {
  let list = badgeList(v, config, L);
  // はじまりの称号（金のバッジ）がある人は、同じ意味の「はじまりの住人」バッジは重ねて出さない
  if (list.some((b) => b.kind === 'title' && /はじまり/.test(b.name))) list = list.filter((b) => !b.founder);
  if (!list.length) return '';
  let more = 0;
  if (max && list.length > max) { list = list.map((b, i) => ({ b, i })).sort((x, y) => badgeRarity(y.b) - badgeRarity(x.b) || x.i - y.i).map((o) => o.b); more = list.length - max; list = list.slice(0, max); }
  // カードはバッジの絵だけ（名前は押した時・長押しの説明で出す）
  return '<span class="bdgrow">' + list.map((b) => {
    const tip = esc(b.name + (b.desc ? '：' + b.desc : ''));
    return `<span class="bdgi" title="${tip}">${badgeIcon(b, 24)}</span>`;
  }).join('') + (more ? `<span class="bdgmore" title="ほかに ${more} 個">+${more}</span>` : '') + '</span>';
};
// いちばん大きい魚（life の fishBest）。「いちばんの大物：コイ 59cm」。釣っていなければ ''
// 今日たき火で作って食べた料理（data/config.json の cooking。同じ料理は「×2」）と、いちばんよく食べる料理
export function mealsText(L, config) {
  const recs = (config && config.cooking && config.cooking.recipes) || [];
  const nm = (id) => (recs.find((r) => r.id === id) || {}).name || '';
  const n = {};
  for (const id of (L && L.today && L.today.meals) || []) if (nm(id)) n[id] = (n[id] || 0) + 1;
  const today = Object.entries(n).map(([id, k]) => nm(id) + (k > 1 ? `×${k}` : '')).join('・');
  const top = Object.entries((L && L.dishes) || {}).filter(([id]) => nm(id)).sort((a, b) => b[1] - a[1])[0];
  return [today, top && top[1] >= 3 ? `よく食べる料理：${nm(top[0])}` : ''].filter(Boolean).join('（') + (today && top && top[1] >= 3 ? '）' : '');
}
export function bestFishText(L, config) {
  const fb = Object.entries((L && L.fishBest) || {}).sort((a, b) => b[1][0] - a[1][0])[0];
  return fb ? `いちばんの大物：${((config && config.items && config.items[fb[0]]) || {}).name || fb[0]} ${fb[1][0]}cm` : '';
}
export const skinUrl = (n) => 'skins/skin_' + String(n).padStart(3, '0') + '.png';
// 村人のスキンの画像：プロフィールで見た目を決めた人（v.look = { body, seed }）はその場で作る。ほかは番号の画像
const lookCache = {};
export function lookDataUrl(look) {
  const k = look.body + ':' + look.seed + ':' + (look.solid || '') + ':' + lookOptKey(look.opt); // opt：自分の村人のページで変えた見た目（js/skingen.js の LOOK_PARTS）
  if (!lookCache[k] && look.solid) { // 一色のスキン（体の面だけぬる。上着・帽子の層は透明）
    const c = document.createElement('canvas'); c.width = 64; c.height = 64; const g = c.getContext('2d'); g.fillStyle = look.solid;
    [[0, 0, 32, 16], [0, 16, 56, 16], [16, 48, 32, 16]].forEach((r) => g.fillRect(...r));
    lookCache[k] = { url: c.toDataURL('image/png'), slim: false, traits: {} };
  }
  if (!lookCache[k]) {
    const s = makeSkin(look.seed, look.body, look.opt);
    const c = document.createElement('canvas'); c.width = 64; c.height = 64;
    const g = c.getContext('2d'), img = g.createImageData(64, 64); img.data.set(s.px); g.putImageData(img, 0, 0);
    lookCache[k] = { url: c.toDataURL('image/png'), slim: s.slim, traits: s.traits, cur: s.cur };
  }
  return lookCache[k];
}
// 名前やコメントで女性・男性に合わせた人（v.skinBody = 'female' / 'male'）は、同じ番号をシードにしてその体の種類で作る（tools/people.js の fitGenderSkin）
const autoLook = (v) => v.look || (v.skinBody ? { body: v.skinBody, seed: v.skin } : null);
export const skinSrc = (v) => (v && typeof v === 'object' ? (autoLook(v) ? lookDataUrl(autoLook(v)).url : skinUrl(v.skin)) : skinUrl(v));
export const skinSlim = (v) => !!(v && typeof v === 'object' && autoLook(v) && lookDataUrl(autoLook(v)).slim);
export const villagerUrl = (v) => 'villager?k=' + encodeURIComponent(v.key);
export const fmtDate = (iso) => { if (!iso) return ''; const [y, m, d] = iso.slice(0, 10).split('-'); return `${y}年${+m}月${+d}日`; };
export const shortDate = (iso) => { const [, m, d] = iso.slice(0, 10).split('-'); return `${+m}/${+d}`; };

const imgCache = {};
export function loadImage(src) {
  if (!imgCache[src]) imgCache[src] = new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = src; });
  return imgCache[src];
}

// スキンを正面・背面の 2D で描く（16x32 ピクセル）
const FRONT = [
  // [sx, sy, w, h, dx, dy]  base
  [8, 8, 8, 8, 4, 0], [20, 20, 8, 12, 4, 8], [44, 20, 4, 12, 0, 8], [36, 52, 4, 12, 12, 8], [4, 20, 4, 12, 4, 20], [20, 52, 4, 12, 8, 20],
];
const FRONT_OV = [[40, 8, 8, 8, 4, 0], [20, 36, 8, 12, 4, 8], [44, 36, 4, 12, 0, 8], [52, 52, 4, 12, 12, 8], [4, 36, 4, 12, 4, 20], [4, 52, 4, 12, 8, 20]];
const BACK = [[24, 8, 8, 8, 4, 0], [32, 20, 8, 12, 4, 8], [44, 52, 4, 12, 0, 8], [52, 20, 4, 12, 12, 8], [28, 52, 4, 12, 4, 20], [12, 20, 4, 12, 8, 20]];
const BACK_OV = [[56, 8, 8, 8, 4, 0], [32, 36, 8, 12, 4, 8], [60, 52, 4, 12, 0, 8], [52, 36, 4, 12, 12, 8], [12, 52, 4, 12, 4, 20], [12, 36, 4, 12, 8, 20]];
// slim：細い腕（3px）のスキン。腕は幅 3 で、背面は元の位置が 1 つ左
export function drawFigure(ctx, img, back = false, scale = 1, ox = 0, oy = 0, slim = false) {
  ctx.imageSmoothingEnabled = false;
  for (const list of back ? [BACK, BACK_OV] : [FRONT, FRONT_OV]) {
    for (let [sx, sy, w, h, dx, dy] of list) {
      if (slim && dy === 8 && w === 4) { w = 3; if (back) sx -= 1; if (dx === 0) dx = 1; }
      ctx.drawImage(img, sx, sy, w, h, ox + dx * scale, oy + dy * scale, w * scale, h * scale);
    }
  }
}
export function drawFace(ctx, img, size) {
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(img, 8, 8, 8, 8, 0, 0, size, size);
  ctx.drawImage(img, 40, 8, 8, 8, 0, 0, size, size);
}
// skin：スキンの番号か、村人（見た目を決めた人はその見た目）
export async function faceCanvas(skin, size = 32) {
  const c = document.createElement('canvas');
  c.width = size; c.height = size; c.className = 'pixel';
  loadImage(skinSrc(skin)).then((img) => drawFace(c.getContext('2d'), img, size));
  return c;
}

// 体力（ハート）とおなか（肉）のゲージ。マイクラのように 10 個のアイコン、1 つで 2。半分も描く
const ICON_PX = {
  heart: ['.KK...KK.', 'KRRK.KRRK', 'KRWRKRRRK', 'KRRRRRRRK', '.KRRRRRK.', '..KRRRK..', '...KRK...', '....K....'],
  food: ['....KKKK.', '...KBLLBK', '..KBLBBBK', '..KBBBBBK', '..KBBBBK.', '.KWKKKK..', 'KWWK.....', '.KK......'],
};
const ICON_COL = { heart: { K: '#3a0d0d', R: '#d8232a', W: '#ffd4d4', E: '#4a3a3a' }, food: { K: '#3d2410', B: '#b5652a', L: '#e09a5c', W: '#efe6d2', E: '#4a4038' } };
const iconCache = {};
function gaugeIcon(kind, fill) { // fill: 2 ぜんぶ・1 半分（左）・0 から
  const k = kind + fill;
  if (iconCache[k]) return iconCache[k];
  const C = ICON_COL[kind]; let r = '';
  ICON_PX[kind].forEach((row, y) => [...row].forEach((ch, x) => {
    if (ch === '.') return;
    const on = ch === 'K' || fill === 2 || (fill === 1 && x <= 4);
    r += `<rect x="${x}" y="${y}" width="1" height="1" fill="${on ? C[ch] : C.E}"/>`;
  }));
  return (iconCache[k] = `<svg viewBox="0 0 9 8" width="16" height="14" shape-rendering="crispEdges" aria-hidden="true">${r}</svg>`);
}
const GAUGE_N = 8; // ハート・食べ物の絵の数
export function gaugeHtml(kind, val, max = 20) {
  const v = Math.max(0, Math.min(max, Math.round(val ?? max)));
  // 8 個の絵で表す（最大値の意味は同じ）。半分きざみ（16 段）に割り当てなおし、少しでも残っていれば半分は出す
  let u = Math.round((v / max) * GAUGE_N * 2);
  if (v > 0 && u === 0) u = 1;
  if (v < max && u === GAUGE_N * 2) u -= 1;
  let s = '';
  for (let i = 0; i < GAUGE_N; i++) s += gaugeIcon(kind, u >= i * 2 + 2 ? 2 : u === i * 2 + 1 ? 1 : 0);
  return `<span class="gauge" role="img" aria-label="${kind === 'heart' ? '体力' : 'おなか'} ${v}/${max}">${s}</span>`;
}

export function showError(e) {
  const d = document.createElement('div');
  d.className = 'wrap';
  d.innerHTML = '<p class="err">読み込みでつまずきました: ' + esc(e.message || e) + '</p>';
  document.body.append(d);
  console.error(e);
}

export function homeName(life, world, config, state) {
  // 拠点の場所の投票中（0 日目）は、たき火もチェストもまだ無い（テントは島のまん中）
  //   テントをやめた町（config.tent.on: false。テントは小屋に建てかえた）は、たき火のそばで寝る
  const tentOn = !(config && config.tent && config.tent.on === false);
  const tent = (state && (state.votes || []).some((v) => v.kind === 'base') ? '島のまん中' : 'たき火のそば') + (tentOn ? 'のテント' : '');
  if (!life.home) return tent;
  const b = world.buildings.find((x) => x.id === life.home);
  if (!b) return tent;
  const same = world.buildings.filter((x) => x.type === b.type);
  return config.buildings[b.type].name + (same.length > 1 ? ' ' + (same.indexOf(b) + 1) + '号' : '');
}
// 建物で何ができるか（1 行ずつの短い文の配列）。config.buildings[type].desc（その建物だけの働き）に、
//   住める人数（cap）・とれる量が増える割合（bonus。tools/sim.js の倍率に足される）・町の守り（敵が出る時だけ）を足す
const BONUS_JA = { wood: '原木（木を切った時）', stone: '丸石（岩を掘った時）', food: '食べ物（畑・木の実など）' };
export function buildingDesc(type, config) {
  const b = (config.buildings || {})[type];
  if (!b) return [];
  const out = [].concat(b.desc || []);
  if (b.cap) out.push(`${b.cap} 人が住める`);
  for (const [k, v] of Object.entries(b.bonus || {})) if (v > 0 && BONUS_JA[k]) out.push(`とれる${BONUS_JA[k]} +${Math.round(v * 100)}%`);
  if (b.defense && config.enemies && config.enemies.enabled) out.push(`町の守り +${b.defense}`);
  if (!out.length) out.push('島を飾る建物');
  return out;
}
export function buildingLabel(b, world, config) {
  const same = world.buildings.filter((x) => x.type === b.type);
  return config.buildings[b.type].name + (same.length > 1 ? ' ' + (same.indexOf(b) + 1) + '号' : '');
}

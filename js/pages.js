// しまっておくページ（data/config.json の pages。設定はそこ 1 か所）。
//   hide：上のメニュー・スマホのメニューに出さない。ほかの画面からのリンクもかくす（css/style.css の html.pg-off-○○）。
//         URL を開くと「乞うご期待！」と町へもどるボタンだけ出す。コードとデータはそのまま（hide から消せばもどる）
//   loginOk：hide のうち、ログインしている端末だけは URL で今までどおり開けるページ（メニューには出さない）
// ページの組：釣り（fish.html）はランキング、探索（cave.html）は遊ぶと同じ扱い（nav() に渡す名前で決まる）
export const pagesCfg = (config) => (config && config.pages) || {};
export const pageName = (page) => String(page || '').replace(/\.html$/, '');

import { sessionToken } from './session.js';
import { igUser, igProfileUrl } from './igaccount.js';
import { icon } from './icons.js';
// この端末がログインしているか：ID でログインした印か、期限内の前のリンクの印（js/session.js）か、見本（?demo-me=1）
export function loggedIn(config) {
  try {
    if (new URLSearchParams(location.search).get('demo-me') === '1') return true;
    return !!sessionToken(config);
  } catch (e) { return false; }
}
// メニューに出さないページか（ログインしていても出さない）
export const pageHidden = (config, page) => (pagesCfg(config).hide || []).includes(page);
// そのページを開いてよいか
export const pageOpen = (config, page, login = loggedIn(config)) => !pageHidden(config, page) || (!!login && (pagesCfg(config).loginOk || []).includes(page));

// 持ち物だけのページ：ふさいでいる間も、ログインしている端末には持ち物（インベントリ）だけ見せる（遊びは出さない）。
//   遊ぶ（play.html）：js/playgate.js が js/play/invonly.js を読みこむ。ログインしていない端末には「乞うご期待！」とログインの呼びかけ
export const INV_ONLY = ['play.html'];
export const invOnly = (config, page, login = loggedIn(config)) => INV_ONLY.includes(page) && !pageOpen(config, page, login) && !!login;
// 遊ぶ（play.html）をどう出すか：'full'（今までどおり遊べる）・'inv'（持ち物だけ）・'soon'（「乞うご期待！」とログインの呼びかけ）
export const playMode = (config, login = loggedIn(config)) => (pageOpen(config, 'play.html', login) ? 'full' : invOnly(config, 'play.html', login) ? 'inv' : 'soon');

// ログインの呼びかけ（「乞うご期待！」の下。ログインしていない人に毎回出す。やさしい言い方で、かたまりごとに折り返さない）
const escH = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export function loginPromptHtml(config) {
  const u = igUser(config), word = (config && config.joinWord) || '住みたい';
  return '<div class="pg-login">' +
    '<p class="pg-lt"><span class="pg-nw">ID でログインすると、</span><span class="pg-nw">自分の持ち物を見られます。</span></p>' +
    `<a class="btn pg-lbtn" href="login.html">${icon('log-in', { size: 18 })}<span>ID でログイン</span></a>` +
    (u ? `<p class="pg-dm"><span class="pg-nw">ID がまだの人は、</span><span class="pg-nw"><a class="pg-acct" href="${escH(igProfileUrl(config))}" target="_blank" rel="noopener">${icon('instagram', { size: 16 })}<span>@${escH(u)}</span></a> に</span><span class="pg-nw">DM で『${escH(word)}』と送ってね。</span><span class="pg-nw">ID が届きます。</span></p>` : '') +
    '</div>';
}

// 開いてはいけないページなら、中身をかくして「乞うご期待！」を出す。かくしたら true
export function gatePage(config, page, login = loggedIn(config)) {
  if (typeof document === 'undefined') return false;
  const root = document.documentElement;
  for (const p of pagesCfg(config).hide || []) root.classList.toggle('pg-off-' + pageName(p), !pageOpen(config, p, login) && !invOnly(config, p, login)); // 持ち物だけ開くページ（遊ぶ）は、ログインしている端末ではリンクを出す
  if (pageOpen(config, page, login) || invOnly(config, page, login)) return false; // 持ち物だけのページは、そのページの JS が中身を出す
  for (const el of document.body.children) if (!el.matches('header.site-head, .sitemenu, script, .acctnotice')) el.hidden = true; // 引っ越しの案内（js/accountnotice.js）は上に出したまま
  const m = document.createElement('main');
  m.className = 'wrap pg-soon'; m.id = 'soon';
  m.innerHTML = '<section class="card"><h1>乞うご期待！</h1>' + (INV_ONLY.includes(page) ? loginPromptHtml(config) : '') + `<p><a class="btn${INV_ONLY.includes(page) ? ' sub' : ''}" href="./">町へもどる</a></p></section>`;
  document.body.append(m);
  return true;
}

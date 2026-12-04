// しまっておくページ（data/config.json の pages。設定はそこ 1 か所）。
//   hide：上のメニュー・スマホのメニューに出さない。ほかの画面からのリンクもかくす（css/style.css の html.pg-off-○○）。
//         URL を開くと「乞うご期待！」と町へもどるボタンだけ出す。コードとデータはそのまま（hide から消せばもどる）
//   loginOk：hide のうち、ログインしている端末だけは URL で今までどおり開けるページ（メニューには出さない）
// ページの組：釣り（fish.html）はランキング、探索（cave.html）は遊ぶと同じ扱い（nav() に渡す名前で決まる）
export const pagesCfg = (config) => (config && config.pages) || {};
export const pageName = (page) => String(page || '').replace(/\.html$/, '');

import { sessionToken } from './session.js';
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

// 開いてはいけないページなら、中身をかくして「乞うご期待！」を出す。かくしたら true
export function gatePage(config, page, login = loggedIn(config)) {
  if (typeof document === 'undefined') return false;
  const root = document.documentElement;
  for (const p of pagesCfg(config).hide || []) root.classList.toggle('pg-off-' + pageName(p), !pageOpen(config, p, login));
  if (pageOpen(config, page, login)) return false;
  for (const el of document.body.children) if (!el.matches('header.site-head, .sitemenu, script, .acctnotice')) el.hidden = true; // 引っ越しの案内（js/accountnotice.js）は上に出したまま
  const m = document.createElement('main');
  m.className = 'wrap pg-soon'; m.id = 'soon';
  m.innerHTML = '<section class="card"><h1>乞うご期待！</h1><p><a class="btn" href="./">町へもどる</a></p></section>';
  document.body.append(m);
  return true;
}

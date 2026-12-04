// 自分の村人：DM で「住みたい」と送ると届く、その人専用のリンク（?me=印）でつなぐ。Google ログインは使わない。
//   ・リンクを開くと、その端末（localStorage の town.me）に印を覚え、URL から印を消して「あなたは @○○ として島にいます」と出す。
//   ・以後、どのページから来ても、印を受け口（config.play.apiUrl の Worker・tools/webhook/worker.mjs の 5)）に送って自分の村人を確かめる。
//   ・別の端末では、もう一度 DM すると新しい印が届き、前の印は使えなくなる。「この端末から出る」で印を忘れる。
//   ・?demo-me=1：見本（つながった状態。何も保存しない・受け口にも送らない）。?k=村人 で見本の村人を選べる。
// メニューの「自分の村人」は、つながっていれば顔と名前、つながっていなければ DM 版の住み方の案内（./?join=dm）へ。
import { load, loadAllVillagers, meOnce, resetMe, esc, skinSrc, loadImage, drawFace } from './common.js';
import { icon } from './icons.js';
// 印の置き場所と「ログイン中か」の決まりは js/session.js：ID でログインした印（town.idme）はいつでも、
// 前の専用のリンクの印（town.me）は config.login.oldLinkUntil まで。すぎたら前の印は「ログインしていない」扱い（印は残す）
import { validToken, sessionToken, saveIdToken, saveOldToken, dropToken, forgetAll, oldLinkOk, oldUntilText } from './session.js';
export { validToken };

const qs = () => new URLSearchParams(location.search);
export const isDemo = () => qs().get('demo-me') === '1';
export const getToken = (config) => sessionToken(config);
export const setToken = (t) => saveIdToken(t); // ID でログインした印
export const clearToken = (t) => dropToken(t);
export const apiBase = (config) => String((config && config.play && config.play.apiUrl) || '').trim().replace(/\/+$/, '');

// 見本の村人：?k= か、レベル・称号が多い人（いなければ最初の人）
export function demoVillager(villagers, life, key) {
  const list = villagers || [];
  return list.find((v) => v.key === key) || list.slice().sort((a, b) => (((life || {})[b.key] || {}).level || 1) - (((life || {})[a.key] || {}).level || 1) || ((b.titles || []).length - (a.titles || []).length))[0] || null;
}

// 受け口に送る（印は Authorization にだけ入れる。URL には入れない）
export async function api(config, path, body) {
  const base = apiBase(config), tok = getToken(config);
  if (!base || !tok) throw new Error('つながっていません');
  const r = await fetch(base + path, { method: body === undefined ? 'GET' : 'POST', headers: { Authorization: 'Bearer ' + tok, ...(body === undefined ? {} : { 'Content-Type': 'application/json' }) }, body: body === undefined ? undefined : JSON.stringify(body), cache: 'no-store' });
  const j = await r.json().catch(() => ({}));
  if (r.status === 401) { clearToken(tok); throw Object.assign(new Error('このリンクはもう使えません（新しいリンクが届いた時は、そちらを開いてください）'), { code: 'expired' }); }
  if (!r.ok) throw Object.assign(new Error(j.error === 'limit' ? 'きょうの回数はおしまいです' : j.error === 'busy' ? 'きょうの遊びはここまで。朝 9 時にまた遊べます' : '受け口でつまずきました（' + r.status + '）'), { code: j.error || r.status, body: j });
  return j;
}

// 今の自分。{ mode: 'demo' | 'live' | 'none' | 'off', villager, me（受け口の /me の中身）, error }
//   'off'：受け口の URL（config.play.apiUrl）がまだ空（準備中）。'none'：つながっていない
let cur = null;
export function whoami() {
  if (cur) return cur;
  cur = (async () => {
    const config = await load('config').catch(() => ({}));
    const villagers = await load('villagers').catch(() => []);
    const everyone = await loadAllVillagers().catch(() => villagers); // 管理者用の村人（staff）も自分として見つける
    if (isDemo()) {
      const life = await load('life').catch(() => ({}));
      const v = demoVillager(villagers.filter((x) => !x.gone), life, qs().get('demo-k') || qs().get('k')); // demo-k：?k= を別の意味で使うページ（村人のページ・町の画面）での見本の村人
      return { mode: v ? 'demo' : 'none', villager: v, config, me: null };
    }
    const tok = getToken(config);
    if (!apiBase(config)) return { mode: tok ? 'off' : 'none', off: true, villager: null, config };
    if (!tok) return { mode: 'none', villager: null, config };
    try {
      // /me は js/common.js の meOnce と共通（1 回だけ聞く）
      const m = await meOnce();
      if (m && m.status === 401) { clearToken(tok); throw Object.assign(new Error('このリンクはもう使えません（新しいリンクが届いた時は、そちらを開いてください）'), { code: 'expired' }); }
      const me = m && m.status === 200 ? m.body : await api(config, '/me');
      const v = everyone.find((x) => x.key === me.villager) || null;
      return v ? { mode: 'live', villager: v, config, me } : { mode: 'none', villager: null, config, error: '村人が見つかりません（毎日の更新のあとで開き直してください）' };
    } catch (e) { return { mode: 'none', villager: null, config, error: e.message, expired: e.code === 'expired' }; }
  })();
  return cur;
}
export function forget() { forgetAll(); cur = null; resetMe(); }

// ---------- ログイン用の ID（DM の返事の最後の行。受け口 worker.mjs の 4.7)） ----------
// 英小文字と数字の 10 字（0・o・1・l・i は使わない）。入れると受け口が専用のリンクと同じ印を返すので、この端末に覚える（?me= の時と同じ。毎回入れなくてよい）
// 受け口の normLoginId・validLoginId と同じ決まり（テストで同じか確かめる）。ID はどこにも残さない（印だけ覚える）
export const LOGIN_ID_CHARS = 'abcdefghjkmnpqrstuvwxyz23456789';
export const LOGIN_ID_LEN = 10;
export const normLoginId = (s) => String(s || '').normalize('NFKC').toLowerCase().replace(/[\s\-_ー・.]/g, '');
export const validLoginId = (s) => typeof s === 'string' && s.length === LOGIN_ID_LEN && [...s].every((c) => LOGIN_ID_CHARS.includes(c));
const loginErr = (msg, code) => Object.assign(new Error(msg), { code });
export async function loginWithId(config, raw, fetchFn = (...a) => fetch(...a)) {
  const id = normLoginId(raw);
  if (!validLoginId(id)) throw loginErr('ID は英数字 10 字です', 'form');
  const base = apiBase(config);
  if (!base) throw loginErr('受け口の準備中です', 'off');
  const r = await fetchFn(base + '/login/id', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id }), cache: 'no-store' });
  const j = await r.json().catch(() => ({}));
  if (r.status === 429) throw loginErr(`まちがいが続きました。${Math.max(1, Math.ceil((Number(j.wait) || 60) / 60))} 分待ってね`, 'wait');
  if (r.status === 401) throw loginErr('ID が合いません。DM の最後の行を見てね', 'nomatch');
  if (!r.ok || !validToken(j.token)) throw loginErr('受け口でつまずきました（' + r.status + '）', r.status);
  // ID でログインした印は town.idme に（前のリンクの印 town.me は消さない。引っ越しの案内はもう出さない。js/session.js）
  if (!setToken(j.token)) throw loginErr('この端末では覚えられませんでした', 'store');
  cur = null; resetMe();
  return j.villager || null;
}
// ID を入れる欄（login.html・me.html で共通）。文字は 1 行（ボタンは折り返さない）
export function loginFormHtml() {
  return '<form class="loginform" autocomplete="off" novalidate>' +
    '<label class="lf-label" for="lf-id">ログイン用の ID</label>' +
    '<div class="lf-row"><input id="lf-id" class="lf-in" name="id" type="text" inputmode="text" autocapitalize="off" autocorrect="off" spellcheck="false" maxlength="20" placeholder="abcd2345ef" aria-describedby="lf-msg">' +
    `<button type="submit" class="btn lf-go">${icon('log-in', { size: 18 })}<span>ログイン</span></button></div>` +
    '<p class="lf-msg muted" id="lf-msg" aria-live="polite">DM の返事の最後の行の 10 字です</p></form>';
}
export function bindLoginForm(root, config, onOk) {
  const f = root.querySelector('form.loginform');
  if (!f) return;
  const inp = f.querySelector('.lf-in'), msg = f.querySelector('.lf-msg'), go = f.querySelector('.lf-go');
  f.addEventListener('submit', async (e) => {
    e.preventDefault();
    go.disabled = true; msg.classList.remove('err'); msg.textContent = '確かめています…';
    try {
      const v = await loginWithId(config, inp.value);
      inp.value = '';
      msg.textContent = 'つながりました！';
      if (onOk) onOk(v);
    } catch (err) { msg.classList.add('err'); msg.textContent = err.message; }
    finally { go.disabled = false; }
  });
}

// 顔の小さな絵（canvas）
export function faceEl(v, size = 22) {
  const c = document.createElement('canvas'); c.width = c.height = size; c.className = 'pixel mineface';
  loadImage(skinSrc(v)).then((img) => drawFace(c.getContext('2d'), img, size)).catch(() => {});
  return c;
}
export const atName = (v) => (v ? (v.hidden ? v.display : '@' + v.display) : '');
// 見本の印（?demo-me=1）を、遊ぶ・自分の村人のリンクに引きつぐ
export const withDemo = (href) => (isDemo() ? href + (href.includes('?') ? '&' : '?') + 'demo-me=1' + (qs().get('k') ? '&k=' + encodeURIComponent(qs().get('k')) : '') : href);

// どのページでも：?me= の印を覚える → メニューの「自分の村人」を顔と名前に
export async function setupMine() {
  if (typeof document === 'undefined') return;
  const q = qs(), tok = q.get('me');
  let fresh = false, oldEnded = false;
  // ?idme=：ID でログインした端末の、ホーム画面のアプリの開き口（js/common.js）。覚えて URL から消す（あいさつは出さない）
  if (q.get('idme') !== null) {
    if (validToken(q.get('idme')) && !isDemo()) { setToken(q.get('idme')); cur = null; }
    q.delete('idme');
    history.replaceState(null, '', location.pathname + (q.toString() ? '?' + q : '') + location.hash);
  }
  if (tok !== null) {
    const demo = isDemo(); // 見本（?demo-me=1&me=x）は覚えずに「あなたは…」だけ出す
    // 前の専用のリンク（?me=）の印は town.me に覚える（消さずに残す。js/session.js）。期限をすぎていたらログインにはならない
    const config = demo ? null : await load('config').catch(() => ({}));
    if (demo) fresh = true;
    else if (validToken(tok)) { fresh = saveOldToken(tok); cur = null; oldEnded = !oldLinkOk(config); }
    q.delete('me'); // 印は URL に残さない（履歴・共有・スクリーンショットに出さない）
    history.replaceState(null, '', location.pathname + (q.toString() ? '?' + q : '') + location.hash);
    if (demo) { /* 下で出す */ } else if (!validToken(tok)) showWelcome(null, 'このリンクは形がちがいます。DM で届いたリンクをそのまま開いてください。');
    else if (oldEnded) { fresh = false; showWelcome(null, `このリンクでのログインは${oldUntilText(config) || '前の島'}でおしまいです。DM で届いた ID でログインしてね。`, true); }
    else if (!fresh) showWelcome(null, 'この端末では印を覚えられませんでした（プライベートブラウズでは覚えられないことがあります）。');
  }
  for (const a of document.querySelectorAll('a[href="play.html"], a[href="me.html"]')) a.setAttribute('href', withDemo(a.getAttribute('href')));
  const W = await whoami();
  decorateMenu(W);
  if (W && W.mode === 'live') startPlayClock(W.config);
  if (fresh) showWelcome(W);
}
function decorateMenu(W) {
  for (const a of document.querySelectorAll('a[href^="me.html"]')) {
    const span = a.querySelector('span');
    if (W.villager) {
      const old = a.querySelector('svg.ic:not(.sm-go)'); if (old) old.replaceWith(faceEl(W.villager, a.closest('.sm-list') ? 24 : 18));
      if (span) { span.textContent = W.villager.display; span.title = '自分の村人：' + W.villager.display; span.classList.add('minename'); }
      a.setAttribute('aria-label', '自分の村人：' + W.villager.display);
    } else if (!W.off || !getToken(W.config)) {
      // つながっていない：ID でログインするページへ（まだ住んでいない人への DM の案内もそこにある）
      a.setAttribute('href', 'login.html');
      a.title = 'DM で届いた ID でログイン';
    }
  }
}
// 「あなたは @○○ として島にいます」（リンクを開いた時だけ）
function showWelcome(W, err, toLogin = false) {
  const box = document.createElement('div');
  box.className = 'minewelcome'; box.setAttribute('role', 'dialog'); box.setAttribute('aria-modal', 'true'); box.setAttribute('aria-labelledby', 'mw-t');
  const v = W && W.villager;
  box.innerHTML = '<div class="mw-back" data-close></div><section class="mw-card card" tabindex="-1">' +
    `<button type="button" class="mw-x" data-close aria-label="閉じる">${icon('x', { size: 20 })}</button>` +
    (v ? `<div class="mw-face"></div><h2 id="mw-t">あなたは<br><b class="mw-name">${esc(atName(v))}</b><br>として島にいます</h2>` +
      '<p class="muted">この端末で、自分の村人として遊べます。リンクは人に教えないでね。別のスマホでは、もう一度 DM で「住みたい」と送ると新しいリンクが届きます（前のリンクは使えなくなります）。</p>' +
      `<div class="mw-btns"><a class="btn" href="${withDemo('play.html')}">${icon('gamepad-2', { size: 18 })}<span>遊ぶ</span></a><a class="btn sub" href="${withDemo('me.html')}">${icon('circle-user', { size: 18 })}<span>自分の村人</span></a></div>`
      : `<h2 id="mw-t">リンクを開けませんでした</h2><p>${esc(err || (W && W.error) || (W && W.off ? '受け口の準備中です' : '村人とつながりませんでした。'))}</p><div class="mw-btns">${toLogin ? `<a class="btn" href="login.html">${icon('log-in', { size: 18 })}<span>ID でログイン</span></a>` : '<a class="btn" href="./?join=dm">DM の案内を見る</a>'}</div>`) +
    '</section>';
  document.body.append(box);
  if (v) box.querySelector('.mw-face').append(faceEl(v, 64));
  const close = () => box.remove();
  box.addEventListener('click', (e) => { if (e.target.closest('[data-close]')) close(); });
  box.addEventListener('keydown', (e) => { if (e.key === 'Escape') close(); });
  requestAnimationFrame(() => box.querySelector('.mw-card').focus({ preventScroll: true }));
}
export { showWelcome as _showWelcome };

// プレイ時間：画面が表に出ている間の「秒」をこの端末にためる。受け口の書き込み（KV は 1 日 1000 回まで）を減らすため、まとめて送る。
// 前は「同じページに 60 秒いた時だけ 1 分足す」「15 分たまらないと送らない」だったので、ページを行き来する人・短く遊ぶ人の時間が
// 1 度も受け口に届かず、管理者の画面に「まだ記録がありません」と出ていた。今は：
//   ・ページを移っても続きから秒で数える（15 秒ごと・裏へ回る時・ページを閉じる時に足す）
//   ・30 分たまったら送る。裏へ回る・閉じる時は 5 分以上で送る。前に送ってから 3 時間たっていれば 1 分からでも送る
//   ・閉じる時でも届くように keepalive で送る
const PT_KEY = 'hj_playsec', PT_OLD = 'hj_playmin', PT_LAST = 'hj_playlast', PT_SEND = 30, PT_HIDE = 5, PT_GAP = 3 * 3600e3;
// 送る分（分）。sec：たまった秒、last：前に送った時刻、hide：裏へ回る・閉じる時か
export function ptPlan(sec, last, now, hide = false) {
  const min = Math.floor(Math.max(0, sec) / 60);
  if (min <= 0) return 0;
  if (min >= PT_SEND || (hide && min >= PT_HIDE) || now - (last || 0) >= PT_GAP) return Math.min(PT_SEND, min);
  return 0;
}
let clockOn = false;
function startPlayClock(config) {
  if (clockOn || typeof document === 'undefined') return; clockOn = true;
  let mem = { sec: 0, last: 0 };
  const num = (k) => { try { return Math.max(0, Number(localStorage.getItem(k)) || 0); } catch (e) { return null; } };
  const put = (k, n) => { try { localStorage.setItem(k, String(n)); } catch (e) { /* 取っておけない時はこのページの間だけ */ } };
  const getSec = () => { const s = num(PT_KEY); return s === null ? mem.sec : s; };
  const setSec = (n) => { mem.sec = n; put(PT_KEY, Math.floor(n)); };
  const getLast = () => { const s = num(PT_LAST); return s === null ? mem.last : s; };
  // 前の数え方（分）でためていた分は秒に直して引きつぐ
  const old = num(PT_OLD); if (old) { setSec(getSec() + old * 60); try { localStorage.removeItem(PT_OLD); } catch (e) { /* なくてもよい */ } }
  let mark = document.visibilityState === 'visible' ? Date.now() : 0;
  const tick = () => { // 表に出ていた時間を足す（1 回に 30 秒まで。スリープ明けなどで大きく足さない）
    if (mark) { const now = Date.now(); setSec(getSec() + Math.min(30, Math.max(0, (now - mark) / 1000))); mark = document.visibilityState === 'visible' ? now : 0; }
    else if (document.visibilityState === 'visible') mark = Date.now();
  };
  const send = (hide) => {
    const n = ptPlan(getSec(), getLast(), Date.now(), hide); if (!n) return;
    setSec(getSec() - n * 60); mem.last = Date.now(); put(PT_LAST, mem.last);
    const base = apiBase(config), tok = getToken(config); if (!base || !tok) { setSec(getSec() + n * 60); return; }
    fetch(base + '/play/ping', { method: 'POST', keepalive: true, headers: { Authorization: 'Bearer ' + tok, 'Content-Type': 'application/json' }, body: JSON.stringify({ min: n }), cache: 'no-store' })
      .then((r) => { if (!r.ok && r.status !== 401) throw new Error(String(r.status)); })
      .catch(() => setSec(getSec() + n * 60)); // 送れなかった分はもどす
  };
  setInterval(() => { tick(); send(false); }, 15e3);
  document.addEventListener('visibilitychange', () => { tick(); if (document.visibilityState === 'hidden') send(true); });
  addEventListener('pagehide', () => { tick(); send(true); });
  send(false); // 前に取っておいた分（30 分たまった・3 時間ぶり）は開いた時に送る
}

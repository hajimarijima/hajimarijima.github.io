// 引っ越しの案内：島の Instagram アカウントが変わったので、前の島の専用のリンク（?me=・端末の town.me）でログインしていた端末にだけ、
// 「遊ぶ」のページ（play.html。今は「乞うご期待！」だけ）を開いた時に真ん中に出す。新しい名前は data/config.json の account（js/igaccount.js）。空の間は出さない。
// 文はかたまりごとに .an-nw（とちゅうで折り返さない）にして、行の終わりに 1〜3 字だけ落ちないようにする。
import { igUser, igProfileUrl } from './igaccount.js';
import { icon } from './icons.js';
import { readStore, hadOldLogin, oldLinkOk, oldUntilText } from './session.js';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// 新しいアカウントに DM を送り、届いた ID でログインする（js/session.js の town.idme）までは、
// 閉じても次の日にまた出す（1 日 1 回。localStorage の town.moveSeen に日本時間の日付）。?igmove=1 でいつでも出せる（確かめ用）。
// 家や持ち物は引き継がない（島は新しくする）。前のリンクの期限（config.login.oldLinkUntil）は、こわくない言い方で 1 文だけ書く。
export const MOVE_SEEN = 'town.moveSeen';
export const jstDay = (ms) => new Date(ms + 9 * 3600e3).toISOString().slice(0, 10);
// 出すか：名前がある・前の島の印がある・まだ新しい ID でログインしていない（js/session.js の hadOldLogin）・今日まだ出していない
//   st：{ old, id, byId（readStore の中身）, seen, now, force }。期限をすぎても（ログインは外れても）案内は出しつづける
export function moveDue(config, st) {
  if (!igUser(config)) return false;
  if (!hadOldLogin(st)) return false;
  return !!st.force || st.seen !== jstDay(st.now);
}
// 期限の 1 文（期限の前と後で変える。期限が書いていなければ出さない）
export function whenHtml(config, now = Date.now()) {
  const day = oldUntilText(config);
  if (!day) return '';
  return oldLinkOk(config, now)
    ? `<p class="an-when"><span class="an-nw">${esc(day)}をすぎると、</span><span class="an-nw">今のログインでは入れなくなります。</span><span class="an-nw">届いた ID でログインしてね！</span></p>`
    : `<p class="an-when"><span class="an-nw">今のログインは</span><span class="an-nw">${esc(day)}でおしまいです。</span><span class="an-nw">届いた ID でログインしてね！</span></p>`;
}
export function moveHtml(config, now = Date.now()) {
  const u = igUser(config);
  if (!u) return '';
  const word = (config && config.joinWord) || '住みたい';
  return `<div class="an-badge" aria-hidden="true">${icon('sprout', { size: 30 })}</div>` +
    `<h2 class="an-title" id="an-title"><span class="an-nw">新しい島が</span><span class="an-nw">はじまりました！</span></h2>` +
    `<a class="an-acct" href="${esc(igProfileUrl(config))}" target="_blank" rel="noopener">${icon('instagram', { size: 22 })}<span>@${esc(u)}</span></a>` +
    `<p class="an-text"><span class="an-nw">をフォローして、</span><span class="an-nw">DM で『${esc(word)}』と送ってね。</span></p>` +
    `<p class="an-due"><span class="an-nw">新しい島に、</span><span class="an-nw"><b>あなたの家</b>が建ちます！</span></p>` +
    whenHtml(config, now) +
    `<button type="button" class="an-close" id="an-close">とじる</button>` +
    `<a class="an-sub" href="login.html">${icon('log-in', { size: 16 })}<span>ID が届いたら、ID でログイン</span></a>`;
}

const CSS = `
.acctnotice { position: fixed; inset: 0; z-index: 200; display: flex; align-items: center; justify-content: center; padding: 16px; }
.an-back { position: absolute; inset: 0; background: rgba(30, 24, 14, .5); }
.an-card { position: relative; width: 100%; max-width: 400px; max-height: calc(100svh - 32px); overflow: auto; background: #fff; color: var(--ink, #2b2620);
  border: 1px solid var(--line, #eee2c9); border-radius: 26px; padding: 26px 20px 20px; text-align: center; box-shadow: 0 12px 40px rgba(40, 28, 10, .28);
  font-family: "Hiragino Maru Gothic ProN", "Hiragino Sans", "Noto Sans JP", "Yu Gothic UI", "Meiryo", sans-serif; }
.an-badge { width: 60px; height: 60px; margin: 0 auto 8px; border-radius: 50%; display: grid; place-items: center; background: var(--accent, #f08a24); color: #fff;
  box-shadow: 0 4px 0 #c96a12, 0 0 0 6px var(--accent-soft, #fde3c6); }
.an-title { margin: 8px 0 12px; font-size: 22px; font-weight: 800; }
.an-text { margin: 0 0 6px; font-size: 16px; line-height: 1.7; }
.an-nw { display: inline-block; white-space: nowrap; }
.an-acct { display: inline-flex; align-items: center; justify-content: center; gap: 8px; max-width: 100%; margin: 4px 0 10px; padding: 10px 18px; border-radius: 999px;
  background: linear-gradient(45deg, #f09433, #dc2743 50%, #bc1888); color: #fff; font-size: 18px; font-weight: 800; text-decoration: none; box-shadow: 0 3px 0 #9c1570; }
.an-acct span { overflow-wrap: anywhere; }
.an-acct:active { transform: translateY(2px); box-shadow: 0 1px 0 #9c1570; }
.an-close { display: block; width: 100%; min-height: 50px; margin-top: 14px; border: 0; border-radius: 16px; background: var(--accent, #f08a24); color: #fff;
  font: inherit; font-size: 17px; font-weight: 800; white-space: nowrap; cursor: pointer; box-shadow: 0 4px 0 #c96a12; }
.an-close:active { transform: translateY(2px); box-shadow: 0 2px 0 #c96a12; }
.an-acct:focus-visible, .an-close:focus-visible, .an-sub:focus-visible { outline: 3px solid #2f7de1; outline-offset: 2px; }
.an-due { margin: 10px 0 6px; padding: 10px 12px; border-radius: 14px; background: #fff4e0; border: 2px solid #f3c27a; font-size: 16px; line-height: 1.7; }
.an-due b { color: #b4520c; }
.an-when { margin: 10px 0 0; font-size: 14px; line-height: 1.7; color: var(--sub, #6f6656); }
.an-login { display: inline-flex; align-items: center; justify-content: center; gap: 6px; margin-top: 6px; padding: 9px 18px; border-radius: 999px; border: 2px solid var(--accent, #f08a24); color: #b4520c; background: #fff; font-size: 15px; font-weight: 800; text-decoration: none; white-space: nowrap; }
.an-login:focus-visible { outline: 3px solid #2f7de1; outline-offset: 2px; }
.an-sub { display: inline-flex; align-items: center; gap: 6px; margin-top: 10px; font-size: 14px; color: var(--sub, #6f6656); white-space: nowrap; text-underline-offset: 3px; }
`;

const getLS = (k) => { try { return localStorage.getItem(k); } catch (e) { return null; } };
const setLS = (k, v) => { try { localStorage.setItem(k, v); } catch (e) { /* 覚えられなくてもよい */ } };

// カードを出す。閉じたら onClose（町の画面の呼びかけ js/joinnotice.js も同じ作りで使う）
export function showCard(html, onClose) {
  if (!document.getElementById('an-css')) { const st = document.createElement('style'); st.id = 'an-css'; st.textContent = CSS; document.head.append(st); }
  const wrap = document.createElement('div');
  wrap.className = 'acctnotice';
  wrap.innerHTML = `<div class="an-back"></div><div class="an-card" role="dialog" aria-modal="true" aria-labelledby="an-title">${html}</div>`;
  document.body.append(wrap);
  const close = () => { onClose(); wrap.remove(); document.removeEventListener('keydown', onKey); };
  const onKey = (e) => { if (e.key === 'Escape') close(); };
  wrap.querySelector('#an-close').addEventListener('click', close);
  document.addEventListener('keydown', onKey);
  wrap.querySelector('#an-close').focus({ preventScroll: true, focusVisible: false });
}

async function setup() {
  let config = null;
  try { const r = await fetch('data/config.json', { cache: 'no-cache' }); if (r.ok) config = await r.json(); } catch (e) { return; }
  const qs = new URLSearchParams(location.search);
  const st = { ...readStore(), seen: getLS(MOVE_SEEN), now: Date.now(), force: qs.get('igmove') === '1' };
  if (moveDue(config, st)) showCard(moveHtml(config, st.now), () => setLS(MOVE_SEEN, jstDay(Date.now())));
}
// 引っ越しの案内は、このファイルをページの <script> で読みこんだページ（遊ぶ）だけで出す（js/joinnotice.js から showCard を借りる時は出さない）
if (typeof document !== 'undefined' && document.querySelector('script[src$="js/accountnotice.js"]')) {
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', setup); else setup();
}

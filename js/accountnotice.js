// お知らせ：島の Instagram アカウントが変わった（主なページを開いた時に、真ん中に 1 回だけ出す）。
// 新しい名前は data/config.json の instagram.username（js/igaccount.js）。空の間は出さない。
// 「とじる」で閉じると、この端末では二度と出さない（localStorage の town.igNotice に「版:名前」を覚える）。
// 文面を変えて、もう一度みんなに見せたい時は instagram.noticeVersion を 1 上げる。?ignotice=1 でいつでも出せる（確かめ用）。
import { igUser, igProfileUrl } from './igaccount.js';
import { icon } from './icons.js';

const SEEN = 'town.igNotice';
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const noticeKey = (config) => `${Number((config && config.instagram && config.instagram.noticeVersion) || 1)}:${igUser(config)}`;

// 中身（DOM を使わないのでテストでも使える）。名前が空なら ''
// 文はかたまりごとに .an-nw（とちゅうで折り返さない）にして、行の終わりに 1〜3 字だけ落ちないようにする
export function noticeHtml(config) {
  const u = igUser(config);
  if (!u) return '';
  const url = igProfileUrl(config);
  return `<div class="an-badge" aria-hidden="true">${icon('info', { size: 30 })}</div>` +
    `<h2 class="an-title" id="an-title">お知らせ</h2>` +
    `<p class="an-text"><span class="an-nw">不具合のため、</span><span class="an-nw">島の Instagram</span><span class="an-nw">アカウントが</span><span class="an-nw">変わりました。</span></p>` +
    `<p class="an-text"><span class="an-nw">新しいアカウントは</span></p>` +
    `<a class="an-acct" href="${esc(url)}" target="_blank" rel="noopener">${icon('instagram', { size: 22 })}<span>@${esc(u)}</span></a>` +
    `<p class="an-text"><span class="an-nw">です。</span><span class="an-nw">これからも</span><span class="an-nw">よろしくお願いします！</span></p>` +
    `<button type="button" class="an-close" id="an-close">とじる</button>`;
}

// ---------- 引っ越しの案内（前からの専用のリンク ?me= でログインしている端末にだけ） ----------
// 新しいアカウントに DM を送り、届いた ID でログインする（js/mine.js の loginWithId が town.loginById を覚える）までは、
// 閉じても次の日にまた出す（1 日 1 回。localStorage の town.moveSeen に日本時間の日付）。?igmove=1 でいつでも出せる（確かめ用）。
// 期限は data/config.json の instagram.moveDeadline（"2026-12-18"）。空なら出さない。期限のあとに遊べなくする本体はまだない（表示だけ）。
export const TOKEN_KEY = 'town.me', BYID_KEY = 'town.loginById', MOVE_SEEN = 'town.moveSeen';
const WEEK = '日月火水木金土';
// "2026-12-18" → "12月18日（金）"。形がちがえば ''
export function deadlineText(config) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String((config && config.instagram && config.instagram.moveDeadline) || '').trim());
  if (!m) return '';
  const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
  if (d.getUTCMonth() !== +m[2] - 1) return '';
  return `${+m[2]}月${+m[3]}日（${WEEK[d.getUTCDay()]}）`;
}
export const jstDay = (ms) => new Date(ms + 9 * 3600e3).toISOString().slice(0, 10);
// 出すか：名前と期限がある・前からの印でログインしている・まだ新しい ID でログインしていない・今日まだ出していない
export function moveDue(config, st) {
  if (!igUser(config) || !deadlineText(config)) return false;
  if (!st || !/^[A-Za-z0-9]{32}$/.test(String(st.token || '')) || st.byId) return false;
  return st.force || st.seen !== jstDay(st.now);
}
export function moveHtml(config) {
  const u = igUser(config), when = deadlineText(config);
  if (!u || !when) return '';
  const word = (config && config.joinWord) || '住みたい';
  return `<div class="an-badge" aria-hidden="true">${icon('house', { size: 30 })}</div>` +
    `<h2 class="an-title" id="an-title">引っ越しのお願い</h2>` +
    `<a class="an-acct" href="${esc(igProfileUrl(config))}" target="_blank" rel="noopener">${icon('instagram', { size: 22 })}<span>@${esc(u)}</span></a>` +
    `<p class="an-text"><span class="an-nw">をフォローして、</span><span class="an-nw">DM で『${esc(word)}』と</span><span class="an-nw">送ってください。</span></p>` +
    `<p class="an-due"><span class="an-nw"><b>${esc(when)}までに</b>送ると、</span><span class="an-nw">今の家や持ち物は</span><span class="an-nw">そのまま使えます。</span></p>` +
    `<p class="an-warn"><span class="an-nw">送らないと、</span><span class="an-nw">それ以降は</span><span class="an-nw">遊べなくなります。</span></p>` +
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
.an-warn { margin: 6px 0 0; font-size: 15px; line-height: 1.7; color: #b23a2a; font-weight: 700; }
.an-sub { display: inline-flex; align-items: center; gap: 6px; margin-top: 10px; font-size: 14px; color: var(--sub, #6f6656); white-space: nowrap; text-underline-offset: 3px; }
`;

const getLS = (k) => { try { return localStorage.getItem(k); } catch (e) { return null; } };
const setLS = (k, v) => { try { localStorage.setItem(k, v); } catch (e) { /* 覚えられなくてもよい */ } };

// カードを 1 枚出す。閉じたら onClose → next
function showCard(html, onClose, next) {
  if (!document.getElementById('an-css')) { const st = document.createElement('style'); st.id = 'an-css'; st.textContent = CSS; document.head.append(st); }
  const wrap = document.createElement('div');
  wrap.className = 'acctnotice';
  wrap.innerHTML = `<div class="an-back"></div><div class="an-card" role="dialog" aria-modal="true" aria-labelledby="an-title">${html}</div>`;
  document.body.append(wrap);
  const close = () => { onClose(); wrap.remove(); document.removeEventListener('keydown', onKey); if (next) next(); };
  const onKey = (e) => { if (e.key === 'Escape') close(); };
  wrap.querySelector('#an-close').addEventListener('click', close);
  document.addEventListener('keydown', onKey);
  wrap.querySelector('#an-close').focus({ preventScroll: true, focusVisible: false });
}

async function setup() {
  let config = null;
  try { const r = await fetch('data/config.json', { cache: 'no-cache' }); if (r.ok) config = await r.json(); } catch (e) { return; }
  const qs = new URLSearchParams(location.search);
  // 引っ越しの案内（ログインしている端末だけ。全員向けのお知らせを閉じたあとに出す）
  const st = { token: qs.get('me') || getLS(TOKEN_KEY), byId: getLS(BYID_KEY) === '1', seen: getLS(MOVE_SEEN), now: Date.now(), force: qs.get('igmove') === '1' };
  const move = moveDue(config, st) ? () => showCard(moveHtml(config), () => setLS(MOVE_SEEN, jstDay(Date.now()))) : null;
  const html = noticeHtml(config);
  const key = noticeKey(config);
  if (html && (qs.get('ignotice') === '1' || getLS(SEEN) !== key)) showCard(html, () => setLS(SEEN, key), move);
  else if (move) move();
}
if (typeof document !== 'undefined') {
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', setup); else setup();
}

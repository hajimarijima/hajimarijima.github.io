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
.an-acct:focus-visible, .an-close:focus-visible { outline: 3px solid #2f7de1; outline-offset: 2px; }
`;

function getSeen() { try { return localStorage.getItem(SEEN); } catch (e) { return null; } }
function setSeen(v) { try { localStorage.setItem(SEEN, v); } catch (e) { /* 覚えられなくてもよい */ } }

async function setup() {
  let config = null;
  try { const r = await fetch('data/config.json', { cache: 'no-cache' }); if (r.ok) config = await r.json(); } catch (e) { return; }
  const html = noticeHtml(config);
  if (!html) return;
  const key = noticeKey(config);
  const force = new URLSearchParams(location.search).get('ignotice') === '1';
  if (!force && getSeen() === key) return;
  if (!document.getElementById('an-css')) { const st = document.createElement('style'); st.id = 'an-css'; st.textContent = CSS; document.head.append(st); }
  const wrap = document.createElement('div');
  wrap.className = 'acctnotice';
  wrap.innerHTML = `<div class="an-back"></div><div class="an-card" role="dialog" aria-modal="true" aria-labelledby="an-title">${html}</div>`;
  document.body.append(wrap);
  const close = () => { setSeen(key); wrap.remove(); document.removeEventListener('keydown', onKey); };
  const onKey = (e) => { if (e.key === 'Escape') close(); };
  wrap.querySelector('#an-close').addEventListener('click', close);
  document.addEventListener('keydown', onKey);
  wrap.querySelector('#an-close').focus({ preventScroll: true });
}
if (typeof document !== 'undefined') {
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', setup); else setup();
}

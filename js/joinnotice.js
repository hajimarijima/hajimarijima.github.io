// 町の画面（index.html）の最初の呼びかけ：ログインしていない人に「フォローして DM」「ID が届いたらログイン」を真ん中に出す。
// 作りは引っ越しの案内（js/accountnotice.js の showCard と CSS）・遊ぶの呼びかけ（js/pages.js の loginPromptHtml）とそろえる。
// 1 日 1 回（とじたら、その日は出さない。localStorage の town.joinNoticeSeen に日本時間の日付）。?joinnotice=1 でいつでも出せる（確かめ用）。
// 出さない人：ログインしている人（ID の印・期限内の前のリンクの印・見本）・前の島でログインしていた人（遊ぶの引っ越しの案内を先にする）・
//   はじめて来た人（住み方の案内のシート js/joinsheet.js が出るので重ねない）・アカウント名が空の間。
import { igUser, igProfileUrl } from './igaccount.js';
import { icon } from './icons.js';
import { readStore, sessionToken, hadOldLogin } from './session.js';
import { showCard, jstDay } from './accountnotice.js';

export const JOIN_NOTICE_SEEN = 'town.joinNoticeSeen';
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// 出すか。st：{ id, old, byId（readStore の中身）, seen（その日付）, sheetSeen（住み方の案内を閉じたか）, demo, now, force }
export function joinDue(config, st) {
  if (!igUser(config)) return false;
  if (st.demo || sessionToken(config, st, st.now)) return false; // ログインしている
  if (hadOldLogin(st)) return false; // 前の島の人には引っ越しの案内（遊ぶ）を先に
  if (st.force) return true;
  if (!st.sheetSeen) return false; // はじめての人は住み方の案内のシートが出る
  return st.seen !== jstDay(st.now);
}
// 中身（かたまりごとに .an-nw で折り返さない）
export function joinHtml(config, oldLink = false) {
  const u = igUser(config);
  if (!u) return '';
  const word = (config && config.joinWord) || '住みたい';
  return (oldLink ? '<p class="an-old" role="status">前のリンクは使えません</p>' : '') + // 前の専用のリンク（?me=）で来た人へ（js/mine.js）
    `<div class="an-badge" aria-hidden="true">${icon('house', { size: 30 })}</div>` +
    `<h2 class="an-title" id="an-title"><span class="an-nw">島に住もう！</span></h2>` +
    `<a class="an-acct" href="${esc(igProfileUrl(config))}" target="_blank" rel="noopener">${icon('instagram', { size: 22 })}<span>@${esc(u)}</span></a>` +
    `<p class="an-text"><span class="an-nw">をフォローして、</span><span class="an-nw">DM で『${esc(word)}』と送ってね。</span></p>` +
    `<p class="an-due"><span class="an-nw">ID が届いたら、</span><span class="an-nw">ログインして遊べます。</span><br><a class="an-login" href="login.html">${icon('log-in', { size: 18 })}<span>ID でログイン</span></a></p>` +
    `<button type="button" class="an-close" id="an-close">とじる</button>`;
}

const getLS = (k) => { try { return localStorage.getItem(k); } catch (e) { return null; } };
const setLS = (k, v) => { try { localStorage.setItem(k, v); } catch (e) { /* 覚えられなくてもよい */ } };

async function setup() {
  let config = null;
  try { const r = await fetch('data/config.json', { cache: 'no-cache' }); if (r.ok) config = await r.json(); } catch (e) { return; }
  const qs = new URLSearchParams(location.search);
  // 前の専用のリンク（?me=）で来た人：js/mine.js が URL から印を消して、ここに印を残す（先に読んだ時は URL で分かる）。札を必ず出して、上に 1 行の案内を足す
  let oldLink = false; try { oldLink = sessionStorage.getItem('town.oldLinkMsg') === '1'; sessionStorage.removeItem('town.oldLinkMsg'); } catch (e) { /* なし */ }
  if (qs.has('me') && qs.get('demo-me') !== '1') oldLink = true;
  if (!oldLink && !qs.get('joinnotice') && (qs.get('join') || qs.get('ref') || qs.get('v') || qs.get('who') || qs.has('me') || qs.has('idme'))) return; // 案内のシート・人の所へ飛ぶ時は出さない
  const st = { ...readStore(), seen: getLS(JOIN_NOTICE_SEEN), sheetSeen: getLS('town.joinSeen') === '1', demo: qs.get('demo-me') === '1', now: Date.now(), force: qs.get('joinnotice') === '1' || oldLink };
  if (joinDue(config, st)) setTimeout(() => showCard(joinHtml(config, oldLink), () => setLS(JOIN_NOTICE_SEEN, jstDay(Date.now()))), 500);
}
if (typeof document !== 'undefined') {
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', setup); else setup();
}

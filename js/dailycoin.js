// 毎日のログインボーナス（12/13 本人「ログインしてくれた人に毎日 50 コイン」）：ログインした村人が、その日（日本時間 0:00〜23:59）に初めて開いた時に島コイン 50 枚。
//   足すのは受け口だけ（tools/webhook/worker.mjs の /play/coin { t: 'daily' }。その日の記録 pd:日付:人 の login で 1 日 1 回）。この画面は答えを見せるだけ。
//   まず管理者（/me の staff）と、手元（localhost）の見本（?demo-me=1）だけ。みんなには config.coin.loginBonus.on（受け口と同じ）。
//   この端末で今日もう聞いた時は、受け口に聞かない（town.daily に日付だけ覚える。ID・印は覚えない）。
import { meOnce } from './common.js';

export const LOGIN_BONUS = 50; // 受け口の LOGIN_BONUS と同じ
const LS = 'town.daily';
const jstDay = (ms = Date.now()) => new Date(ms + 9 * 3600e3).toISOString().slice(0, 10);
const local = () => { try { return /^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname); } catch (e) { return false; } };
const demo = () => { try { return new URLSearchParams(location.search).get('demo-me') === '1'; } catch (e) { return false; } };
// ガチャのページのドット絵のコイン（js/play/coinpanel.js の MS_COIN_SVG と同じ）
const COIN_SVG = "<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 16 16' shape-rendering='crispEdges'><rect x='5' y='0' width='6' height='16' fill='#a86a10'/><rect x='0' y='5' width='16' height='6' fill='#a86a10'/><rect x='2' y='2' width='12' height='12' fill='#a86a10'/><rect x='1' y='3' width='14' height='10' fill='#a86a10'/><rect x='3' y='1' width='10' height='14' fill='#a86a10'/><rect x='5' y='1' width='6' height='14' fill='#f0b830'/><rect x='1' y='5' width='14' height='6' fill='#f0b830'/><rect x='3' y='2' width='10' height='12' fill='#f0b830'/><rect x='2' y='3' width='12' height='10' fill='#f0b830'/><rect x='4' y='3' width='8' height='10' fill='#ffd860'/><rect x='3' y='4' width='10' height='8' fill='#ffd860'/><rect x='4' y='2' width='3' height='1' fill='#fff2b8'/><rect x='2' y='4' width='1' height='3' fill='#fff2b8'/><rect x='8' y='7' width='1' height='4' fill='#b07818'/><rect x='5' y='11' width='6' height='1' fill='#b07818'/><rect x='6' y='5' width='2' height='1' fill='#b07818'/><rect x='5' y='6' width='2' height='1' fill='#b07818'/><rect x='9' y='5' width='2' height='1' fill='#b07818'/><rect x='10' y='6' width='1' height='1' fill='#b07818'/><rect x='8' y='6' width='1' height='1' fill='#b07818'/></svg>";
const COIN_URL = 'data:image/svg+xml,' + encodeURIComponent(COIN_SVG);

const CSS = `
.dlb{position:fixed;inset:0;z-index:9000;display:grid;place-items:center;padding:16px;background:rgba(40,28,10,.5);animation:dlbIn .25s ease-out}
.dlb-c{position:relative;width:min(360px,100%);padding:22px 18px 18px;border-radius:22px;background:linear-gradient(170deg,#fffaf0,#fff1d2);border:3px solid #f0c860;box-shadow:0 6px 0 #d9a63a,0 18px 40px rgba(60,35,0,.35);text-align:center;color:#3a2e22;animation:dlbPop .45s cubic-bezier(.2,1.4,.4,1)}
.dlb-t{margin:0;font-size:min(20px,5.4vw);font-weight:900;color:#8a5a00;white-space:nowrap;letter-spacing:.02em}
.dlb-d{margin:2px 0 0;font-size:min(13px,3.6vw);font-weight:700;color:#a8803c;white-space:nowrap}
.dlb-coin{position:relative;width:112px;height:112px;margin:14px auto 6px;display:grid;place-items:center}
.dlb-coin::before{content:'';position:absolute;inset:6px;border-radius:50%;background:radial-gradient(circle,rgba(255,226,120,.85),rgba(255,226,120,0) 70%);animation:dlbGlow 1.6s ease-in-out infinite}
.dlb-coin img{position:relative;width:88px;height:88px;image-rendering:pixelated;filter:drop-shadow(0 5px 0 rgba(150,95,10,.35)) drop-shadow(0 10px 10px rgba(90,55,0,.25));animation:dlbBob 1.6s ease-in-out infinite}
.dlb-sp{position:absolute;width:10px;height:10px;background:#fff6c8;clip-path:polygon(50% 0,62% 38%,100% 50%,62% 62%,50% 100%,38% 62%,0 50%,38% 38%);animation:dlbTw 1.4s ease-in-out infinite}
.dlb-n{display:flex;align-items:baseline;justify-content:center;gap:6px;margin:0;font-size:min(30px,8vw);font-weight:900;color:#c06a00;white-space:nowrap;line-height:1.2}
.dlb-n img{align-self:center;width:26px;height:26px;image-rendering:pixelated}
.dlb-n small{font-size:min(16px,4.4vw);font-weight:800;color:#8a5a00}
.dlb-h{margin:6px 0 0;font-size:min(13px,3.6vw);font-weight:700;color:#8a7a66;white-space:nowrap}
.dlb-h b{color:#3a2e22}
.dlb-ok{display:block;width:100%;margin:16px 0 0;padding:12px 10px;border:0;border-radius:14px;background:linear-gradient(180deg,#ffcf4a,#f0a020);box-shadow:0 4px 0 #c07a10;font:inherit;font-size:min(17px,4.6vw);font-weight:900;color:#4a2c00;white-space:nowrap;cursor:pointer}
.dlb-ok:active{transform:translateY(3px);box-shadow:0 1px 0 #c07a10}
@keyframes dlbIn{from{opacity:0}to{opacity:1}}
@keyframes dlbPop{0%{transform:scale(.7);opacity:0}100%{transform:none;opacity:1}}
@keyframes dlbBob{0%,100%{transform:translateY(0)}50%{transform:translateY(-6px)}}
@keyframes dlbGlow{0%,100%{opacity:.7;transform:scale(.95)}50%{opacity:1;transform:scale(1.05)}}
@keyframes dlbTw{0%,100%{opacity:0;transform:scale(.4)}50%{opacity:1;transform:scale(1)}}
@media (prefers-reduced-motion:reduce){.dlb,.dlb-c,.dlb-coin img,.dlb-coin::before,.dlb-sp{animation:none}}
`;

// 画面：{ got: もらった枚数, coin: 今の枚数（分からなければ null） }
export function showDailyBonus({ got = LOGIN_BONUS, coin = null } = {}) {
  if (document.querySelector('.dlb')) return null;
  if (!document.getElementById('dlb-css')) { const st = document.createElement('style'); st.id = 'dlb-css'; st.textContent = CSS; document.head.append(st); }
  const el = document.createElement('div'); el.className = 'dlb'; el.setAttribute('role', 'dialog'); el.setAttribute('aria-modal', 'true'); el.setAttribute('aria-label', '今日のログインボーナス');
  const sp = [[8, 18, 0], [86, 10, .4], [92, 62, .8], [4, 70, 1.1], [50, 0, .6]].map(([x, y, d]) => `<i class="dlb-sp" style="left:${x}%;top:${y}%;animation-delay:${d}s"></i>`).join('');
  el.innerHTML = `<div class="dlb-c"><p class="dlb-t">今日のログインボーナス</p><p class="dlb-d">毎日ログインすると島コインがもらえます</p>` +
    `<div class="dlb-coin">${sp}<img src="${COIN_URL}" alt=""></div>` +
    `<p class="dlb-n"><img src="${COIN_URL}" alt="">島コイン +${Number(got) | 0}<small>枚</small></p>` +
    (coin == null ? '' : `<p class="dlb-h">持っている島コイン <b>${Number(coin) | 0}</b> 枚</p>`) +
    `<button type="button" class="dlb-ok">受け取る</button></div>`;
  const close = () => el.remove();
  el.querySelector('.dlb-ok').addEventListener('click', close);
  el.addEventListener('click', (e) => { if (e.target === el) close(); });
  document.body.append(el);
  return el;
}

// どのページでも（js/common.js の nav から）1 回呼ぶ。もらえた時だけ画面を出す
export async function dailyCoin(cfg) {
  const C = (cfg && cfg.coin) || {};
  if (!C.on) return;
  if (local() && demo()) { showDailyBonus({ got: LOGIN_BONUS }); return; } // 手元の見本：毎回出す（何も送らない。持っている数は見本の欄とずれるので出さない）
  if (demo()) return;
  const today = jstDay();
  try { if (localStorage.getItem(LS) === today) return; } catch (e) { /* 覚えられない端末は毎回聞く（受け口は 2 回目を書かない） */ }
  const m = await meOnce().catch(() => null);
  if (!(m && m.status === 200 && m.body)) return; // ログインしていない人はもらえない
  const LB = C.loginBonus || {};
  const pub = !!(LB.on && (!LB.from || new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10) >= String(LB.from))); // from（JST の日付）から、みんなに
  if (!pub && !m.body.staff) return; // まだ管理者だけ
  const { api } = await import('./mine.js');
  const j = await api(cfg, '/play/coin', { t: 'daily' }).catch(() => null);
  if (!j || !j.daily) return;
  try { localStorage.setItem(LS, today); } catch (e) { /* なくてもよい */ }
  if (j.daily.got > 0) showDailyBonus({ got: j.daily.got, coin: j.coin });
}

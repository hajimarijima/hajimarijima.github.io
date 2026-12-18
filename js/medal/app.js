// メダルの塔（medal.html）の入口。管理者（staff）・config.medalPusher.on の時のログインした村人だけ遊べる。手元の確かめ（localhost）は見本。
//   ほかの人には「準備中」の 1 行と「遊ぶへ」だけ（js/dungeon/app.js と同じ形）。
//   12/18 本人：メダルを島コインに。賭ける・もらう・1 球の結果は受け口（/play/coin { t: 'mtower' }）が決める。
//   12/19 本人「島コイン100でメダル10」：島コインでメダルを買って、メダルで遊ぶ。medals を返さない古い受け口の時も「準備中」
//   開いた時に 1 回 { t: 'mtower', act: 'hi' } を聞き、受け口がまだこの遊びを知らない（古い）・断られた時は「準備中」（壊れない）
import { canPlay } from './rules.js';

const root = document.getElementById('md');
const local = /^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname);
const shot = new URLSearchParams(location.search).get('shot') === '1';
let ok = local, who = null;
if (!ok) {
  try { const { whoami } = await import('../mine.js'); const W = await whoami(); ok = canPlay({ local, staff: !!(W && W.me && W.me.staff), villager: !!(W && W.villager), cfgOn: !!(W && W.config && W.config.medalPusher && W.config.medalPusher.on) }); if (ok) who = W; } catch (e) { ok = false; }
}
const G = await import('./game.js');
if (ok && who) {
  const { api } = await import('../mine.js');
  const backend = (body) => api(who.config, '/play/coin', body);
  const hi = await backend({ t: 'mtower', act: 'hi' }).catch(() => null);
  if (hi && hi.mtower && hi.mtower.ready && Number.isFinite(hi.mtower.medals)) G.openMedal(root, { backend, coin: hi.coin, info: hi.mtower, shot });
  else G.showLocked(root);
} else if (ok) G.openMedal(root, { shot }); // 手元の確かめ：見本
else G.showLocked(root);

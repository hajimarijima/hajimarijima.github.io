// メダル落とし（medal.html）の入口。管理者（staff）・手元の確かめ（localhost）・config.medalPusher.on の時のログインした村人だけ遊べる。
//   ほかの人には「準備中」の 1 行と「遊ぶへ」だけ（js/dungeon/app.js と同じ形）。
import { canPlay } from './rules.js';

const root = document.getElementById('md');
const local = /^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname);
let ok = local;
if (!ok) {
  try { const { whoami } = await import('../mine.js'); const W = await whoami(); ok = canPlay({ local, staff: !!(W && W.me && W.me.staff), villager: !!(W && W.villager), cfgOn: !!(W && W.config && W.config.medalPusher && W.config.medalPusher.on) }); } catch (e) { ok = false; }
}
const G = await import('./game.js');
if (ok) G.openMedal(root, { shot: new URLSearchParams(location.search).get('shot') === '1' }); else G.showLocked(root);

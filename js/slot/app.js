// 島スロット（slot.html）の入口。管理者（staff）・config.slot.on の時のログインした村人だけ遊べる。手元の確かめ（localhost）は見本。
//   ほかの人には「準備中」の 1 行と「遊ぶへ」だけ（js/medal/app.js と同じ形）。メダルは塔と同じ（受け口の mt:<村人>）。
//   開いた時に 1 回 { t: 'slot', act: 'hi' } を聞き、受け口がまだスロットを知らない（古い）・断られた時は「準備中」（壊れない）
import { canPlay } from '../medal/rules.js';

const root = document.getElementById('sl');
const local = /^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname);
let ok = local, who = null;
if (!ok) {
  try { const { whoami } = await import('../mine.js'); const W = await whoami(); ok = canPlay({ local, staff: !!(W && W.me && W.me.staff), villager: !!(W && W.villager), cfgOn: !!(W && W.config && W.config.slot && W.config.slot.on) }); if (ok) who = W; } catch (e) { ok = false; }
}
const G = await import('./game.js');
if (ok && who) {
  const { api } = await import('../mine.js');
  const backend = (body) => api(who.config, '/play/coin', body);
  const hi = await backend({ t: 'slot', act: 'hi' }).catch(() => null);
  if (hi && hi.slot && hi.slot.ready && Number.isFinite(hi.slot.medals)) G.openSlot(root, { backend, coin: hi.coin, info: hi.slot });
  else G.showLocked(root);
} else if (ok) G.openSlot(root, {}); // 手元の確かめ：見本
else G.showLocked(root);

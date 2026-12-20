// 秘境ハンター（slot2.html）の入口。管理者（staff）・config.slot2.on の時のログインした村人だけ遊べる。手元の確かめ（localhost）は見本。
//   ほかの人には「準備中」の 1 行と「遊ぶへ」だけ（js/slot/app.js と同じ形）。メダルは塔・1 台目と同じ（受け口の mt:<村人>）。
//   開いた時に 1 回 { t: 'slot2', act: 'hi' } を聞き、受け口がまだこの台を知らない（古い）・断られた時は「準備中」（壊れない）。
//   液晶で歩くのは本人の村人（今の見た目：js/common.js の skinSrc）。見本は ?k= の村人か、決まった見た目
import { canPlay } from '../medal/rules.js';
import { skinSrc, skinSlim } from '../common.js';
import { chibiOf } from '../character.js';

const root = document.getElementById('sl');
const local = /^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname);
let ok = local, who = null;
try { const { whoami } = await import('../mine.js'); const W = await whoami(); who = W; if (!local) ok = canPlay({ local, staff: !!(W && W.me && W.me.staff), villager: !!(W && W.villager), cfgOn: !!(W && W.config && W.config.slot2 && W.config.slot2.on) }); } catch (e) { if (!local) ok = false; }
const v = who && who.villager, look = v ? { skin: skinSrc(v), slim: skinSlim(v), chibi: chibiOf(v) } : {};
const G = await import('./game.js');
if (ok && who && who.mode === 'live') {
  const { api } = await import('../mine.js');
  const backend = (body) => api(who.config, '/play/coin', body);
  const hi = await backend({ t: 'slot2', act: 'hi' }).catch(() => null);
  if (hi && hi.slot2 && hi.slot2.ready && Number.isFinite(hi.slot2.medals)) G.openSlot2(root, { backend, coin: hi.coin, info: hi.slot2, staff: !!(who.me && who.me.staff), ...look }); // 二周目はまず管理者（W.me.staff）だけ
  else G.showLocked(root);
} else if (ok && local) G.openSlot2(root, look); // 手元の確かめ：見本
else G.showLocked(root);

import { canPlay } from '../medal/rules.js';
import { openSlot, showLocked } from './game.js';

const root = document.getElementById('sl');
const local = /^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname);
let who = null, allowed = local;
if (!local) {
  try {
    const { whoami } = await import('../mine.js');
    const w = await whoami();
    allowed = canPlay({ local, staff: !!w?.me?.staff, villager: !!w?.villager, cfgOn: !!w?.config?.slot?.on });
    if (allowed) who = w;
  } catch { allowed = false; }
}
if (allowed && who) {
  const { api } = await import('../mine.js');
  const backend = body => api(who.config, '/play/coin', body);
  const hi = await backend({ t: 'slot', act: 'hi' }).catch(() => null);
  if (hi?.slot?.ready && Number.isFinite(hi.slot.medals)) openSlot(root, { backend, coin: hi.coin, info: hi.slot });
  else showLocked(root);
} else if (allowed) openSlot(root, {});
else showLocked(root);

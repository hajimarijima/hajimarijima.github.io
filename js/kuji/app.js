// 4桁くじ（kuji.html）の入口。管理者（staff）・config.kuji.on の時のログインした村人だけ遊べる。手元の確かめ（localhost）は見本。
//   ほかの人には「準備中」の 1 行と「遊ぶへ」だけ（js/slot/app.js と同じ形）。
//   開いた時に 1 回 { t: 'kuji', act: 'hi' } を聞き、受け口がまだくじを知らない（古い）・断られた時は「準備中」（壊れない）
import { canPlay, demoBackend } from './rules.js';

const root = document.getElementById('kj');
const local = /^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname);
let ok = local, who = null;
if (!ok) {
  try { const { whoami } = await import('../mine.js'); const W = await whoami(); ok = canPlay({ local, staff: !!(W && W.me && W.me.staff), villager: !!(W && W.villager), cfgOn: !!(W && W.config && W.config.kuji && W.config.kuji.on) }); if (ok) who = W; } catch (e) { ok = false; }
}
const G = await import('./game.js');
if (ok && who) {
  const { api } = await import('../mine.js');
  const call = (body) => api(who.config, '/play/coin', body);
  const hi = await call({ t: 'kuji', act: 'hi' }).catch(() => null);
  if (hi && hi.kuji && hi.kuji.ready && Number.isFinite(hi.coin)) window.KUJI = G.openKuji(root, { call, first: hi });
  else if (who.me && who.me.staff) { // 受け口がまだくじを知らない間、管理者には見本（何も保存しない・島コインも動かない。12/27 本人「携帯で見れるようにして」）
    const cfg = who.config && who.config.kuji, demo = demoBackend(cfg, { coin: 500 });
    window.KUJI = G.openKuji(root, { call: demo, first: await demo(), dev: demo, sample: true, memo: true });
  } else G.showLocked(root);
} else if (ok) { // 手元の確かめ：見本（?win=1234 で次の当せん番号・?coin=30 で持っている数・?shot=1 で見本のボタンを出さない）
  const q = new URLSearchParams(location.search), cfg = await fetch('data/config.json').then((r) => r.json()).then((c) => c.kuji).catch(() => null);
  const call = demoBackend(cfg, { win: /^\d{4}$/.test(q.get('win') || '') ? q.get('win') : null, coin: /^\d+$/.test(q.get('coin') || '') ? +q.get('coin') : 500 });
  window.KUJI = G.openKuji(root, { call, first: await call(), dev: q.get('shot') === '1' ? null : call, memo: true }); window.KUJI.dev = call;
} else G.showLocked(root);

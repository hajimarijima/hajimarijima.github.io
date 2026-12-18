// テキサスポーカー（poker.html）の入口。管理者（staff）でログインしている時だけ遊べる。手元の確かめ（localhost）は見本の村人で遊べる。
//   ほかの人には「準備中」の 1 行と「遊ぶへ」だけ（js/medal/app.js と同じ形）。みんなに出すスイッチはまだない（本人の OK のあと）。
//   チップは遊び用（端末の localStorage）。島コインは使わない・受け口にも送らない。
const root = document.getElementById('pk');
const local = /^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname);
let ok = local, me = null;
if (!ok) {
  try { const { whoami } = await import('../mine.js'); const W = await whoami(); ok = !!(W && W.me && W.me.staff && W.villager); if (ok) me = W.villager; } catch (e) { ok = false; }
}
const G = await import('./game.js');
if (ok) G.openPoker(root, { me, shot: new URLSearchParams(location.search).get('shot') });
else G.showLocked(root);

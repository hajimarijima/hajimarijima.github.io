// テキサスポーカー（poker.html）の入口。管理者（staff）でログインしている時だけ遊べる。手元の確かめ（localhost）は見本の村人で遊べる。
//   ほかの人には「準備中」の 1 行と「遊ぶへ」だけ（js/medal/app.js と同じ形）。みんなに出すスイッチはまだない（本人の OK のあと）。
//   ふだんのチップは遊び用（端末の localStorage）。大会（12/19）だけ島コインを使う：参加料と順位の島コインは受け口（/play/coin { t: 'pkcup' }）が決める。
//   開いた時に 1 回 { t: 'pkcup', act: 'hi' } を聞き、受け口がまだ大会を知らない（古い）時は、大会のボタンを出さない（ふだんの遊びはできる）
const root = document.getElementById('pk');
const local = /^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname);
let ok = local, me = null, who = null;
if (!ok) {
  try { const { whoami } = await import('../mine.js'); const W = await whoami(); ok = !!(W && W.me && W.me.staff && W.villager); if (ok) { me = W.villager; who = W; } } catch (e) { ok = false; }
}
const G = await import('./game.js');
if (ok) {
  let backend = null, cup = null;
  if (who) {
    const { api } = await import('../mine.js');
    backend = (body) => api(who.config, '/play/coin', body);
    const hi = await backend({ t: 'pkcup', act: 'hi' }).catch(() => null);
    if (hi && hi.pkcup && hi.pkcup.ready) cup = { coin: hi.coin, ...hi.pkcup }; else backend = null;
  }
  G.openPoker(root, { me, shot: new URLSearchParams(location.search).get('shot'), backend, cup, local });
} else G.showLocked(root);

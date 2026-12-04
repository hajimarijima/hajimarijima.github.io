// 「遊ぶ」のページ（play.html）の入り口。config.json の pages で遊ぶが開いていない間は、遊びの JS（js/play/main.js・three.js）を読みこまない。
//   開いている時（hide から消す）：main.js を読みこんで今までどおり遊べる。
//   開いていない時：ログインしている端末は持ち物だけ（js/play/invonly.js。釣り・宝探しなどの遊びは出さない）。
//   ログインしていない端末は「乞うご期待！」とログインの呼びかけだけ（js/common.js の nav → js/pages.js の gatePage）。
import { nav } from './common.js';
import { playMode } from './pages.js';

const main = document.getElementById('main');
if (main) main.hidden = true; // 設定を読むまで遊びの画面は見せない
fetch('data/config.json', { cache: 'no-cache' }).then((r) => (r.ok ? r.json() : {})).catch(() => ({})).then((config) => {
  const mode = playMode(config);
  if (mode === 'full') { if (main) main.hidden = false; import('./play/main.js'); return; }
  nav('play.html');
  if (mode === 'inv') import('./play/invonly.js').then((m) => m.mountInv(config)).catch((e) => console.warn('持ち物', e));
});

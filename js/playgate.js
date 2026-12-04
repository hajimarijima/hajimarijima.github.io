// 「遊ぶ」のページ（play.html）の入り口。config.json の pages で遊ぶが開いていない間は、遊びの JS（js/play/main.js・three.js）を読みこまない。
//   中身はかくして「乞うご期待！」だけ（js/common.js の nav → js/pages.js の gatePage）。開いた時（hide から消す）だけ main.js を読みこむ。
import { nav } from './common.js';
import { pageOpen } from './pages.js';

const main = document.getElementById('main');
if (main) main.hidden = true; // 設定を読むまで遊びの画面は見せない
fetch('data/config.json', { cache: 'no-cache' }).then((r) => (r.ok ? r.json() : {})).catch(() => ({})).then((config) => {
  if (pageOpen(config, 'play.html')) { if (main) main.hidden = false; import('./play/main.js'); return; }
  nav('play.html');
});

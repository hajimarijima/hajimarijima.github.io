// ID でログイン（login.html）：DM の返事の最後の行にあるログイン用の ID を入れると、その端末で自分の村人とつながる（覚えるので毎回入れなくてよい）。
// メニューの「自分の村人」は、つながっていない時はここへ来る（js/mine.js の decorateMenu）。まだ住んでいない人には DM の案内も出す
import { nav, esc, load } from './common.js';
import { icon } from './icons.js';
import { whoami, atName, loginFormHtml, bindLoginForm, forget, withDemo } from './mine.js';
import { charaNeeded } from './charamake.js';

nav('me.html');
const main = document.getElementById('main');

async function run() {
  const W = await whoami();
  const config = W.config || (await load('config').catch(() => ({})));
  const word = config.joinWord || '住みたい';
  if (W.villager && W.mode === 'live') {
    main.innerHTML = `<h1>ID でログイン</h1><section class="card mecard"><div class="me-lead">${icon('circle-user', { size: 28 })}<p><b>${esc(atName(W.villager))}</b> としてつながっています</p></div>` +
      `<div class="me-btns"><a class="btn" href="me">${icon('circle-user', { size: 18 })}<span>自分の村人</span></a><a class="btn sub" href="play">${icon('gamepad-2', { size: 18 })}<span>遊ぶ</span></a></div>` +
      `<p class="muted">別の村人でつなぐ時は、この端末から出てから ID を入れてね。</p><div class="me-btns"><button type="button" class="btn sub" id="lg-out">${icon('log-out', { size: 18 })}<span>この端末から出る</span></button></div></section>`;
    main.querySelector('#lg-out').addEventListener('click', () => { forget(); location.replace('login'); });
    return;
  }
  main.innerHTML = `<h1>ID でログイン</h1><section class="card mecard"><div class="me-lead">${icon('log-in', { size: 28 })}<p><b>DM で届いた ID を入れてね</b></p></div>` +
    loginFormHtml() +
    (W.error && !W.expired ? `<p class="err">${esc(W.error)}</p>` : '') +
    (W.off ? '<p class="muted"><span class="demo">準備中</span> 受け口を準備しています。もうしばらく待ってね。</p>' : '') +
    '<p class="muted">一度入れると端末が覚えます。<br>ID は人に教えないでね。</p></section>' +
    `<section class="card mecard"><p><b>まだ住んでいない人は</b></p><p class="muted">町のアカウントに DM で「${esc(word)}」と送ると、家が建ち、ID が届きます。</p>` +
    `<div class="me-btns"><a class="btn sub" href="./?join=dm">${icon('send', { size: 18 })}<span>DM の案内</span></a><a class="btn sub" href="${withDemo('me?demo-me=1')}">見本を見る</a></div></section>`;
  // ログインできたら、まだキャラクターを作っていない人（今は管理者だけ。config.charaMake.on）は「キャラクターを作る」へ。ほかの人は今までどおり自分の村人へ
  bindLoginForm(main, config, async () => { const W2 = await whoami().catch(() => null); location.replace(charaNeeded(W2, config) ? 'chara' : 'me'); });
}
run().catch((e) => { main.innerHTML = '<h1>ID でログイン</h1><p class="err">読みこめませんでした：' + esc(e.message) + '</p>'; });

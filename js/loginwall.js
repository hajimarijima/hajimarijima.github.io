// 遊ぶ画面の入口の関所（ふつうの script。各ページの <head> の最初に置く。module ではないので、ほかの何より先に動く）。
//   ログインしていない端末：このあとの HTML（three.js・ゲームの script・メニュー）を読みこませず、
//   「ログインすると遊べます」の 1 行と、ログイン（login.html）へのボタンだけを出す。
//   ログインの印は js/session.js と同じ決まり（ID の印 town.idme／前の版の ID の印／URL の ?idme=／期限内の前のリンクの印 town.me）。
//   見本（?demo-me=1）は手元（localhost）の確かめの時だけ通す。
(function () {
  var OLD_UNTIL = '2026-12-11 23:59'; // data/config.json の login.oldLinkUntil と同じ（npm test で突き合わせる）
  var ok = function (t) { return typeof t === 'string' && /^[A-Za-z0-9]{32}$/.test(t); };
  var get = function (k) { try { return localStorage.getItem(k); } catch (e) { return null; } };
  var q; try { q = new URLSearchParams(location.search); } catch (e) { q = null; }
  var local = /^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname);
  var login = false;
  if (ok(get('town.idme'))) login = true;
  else if (get('town.loginById') === '1' && ok(get('town.me'))) login = true;
  else if (q && ok(q.get('idme'))) login = true;
  else if (ok(get('town.me'))) {
    var m = /^(\d{4})-(\d{2})-(\d{2}) (\d{2}):(\d{2})$/.exec(OLD_UNTIL);
    var until = m ? Date.parse(m[1] + '-' + m[2] + '-' + m[3] + 'T' + m[4] + ':' + m[5] + ':00+09:00') + 60e3 : 0;
    login = Date.now() < until;
  }
  if (!login && local && q && q.get('demo-me') === '1') login = true;
  window.__loginWall = !login;
  if (login) return;
  // このあとの HTML はただの文字として読む（script も CSS も動かない）。スマホの幅の決まり（viewport）だけ先に入れる
  document.write('<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover"><plaintext id="lw-rest" style="display:none">');
  var show = function () {
    var rest = document.getElementById('lw-rest'); if (rest) rest.remove();
    document.title = 'ログインすると遊べます | はじまり島';
    var st = document.createElement('style');
    st.textContent = 'html,body{margin:0;height:100%;background:#fbf3e1;overflow:hidden}' +
      '.lw{position:fixed;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:18px;padding:16px;box-sizing:border-box;' +
      'font-family:"BIZ UDPGothic","Hiragino Sans","Yu Gothic UI",sans-serif;color:#2b2620}' +
      '.lw p{margin:0;font-size:18px;font-weight:700;white-space:nowrap}' +
      '.lw a{display:inline-flex;align-items:center;justify-content:center;min-height:44px;padding:0 28px;border-radius:999px;background:#f08a24;color:#fff;' +
      'font-size:16px;font-weight:700;text-decoration:none;white-space:nowrap}';
    document.head.appendChild(st);
    var box = document.createElement('main');
    box.className = 'lw';
    box.innerHTML = '<p>ログインすると遊べます</p><a href="login.html"' + (window.top !== window ? ' target="_top"' : '') + '>ログイン</a>';
    document.body.appendChild(box);
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', show); else show();
})();

// 遊ぶ（play.html）の「寄贈」：博物館が建つまでは、タブごと出さない（js/play/main.js）。
//   持ち物の中で、まだ博物館にない物だけを出す。押すと受け口（/play/donate）に積み、次の朝の更新で博物館に並ぶ（tools/museum.js）。
//   同じ物は最初の 1 人だけ（同じ朝なら押した時刻が早い人）。寄贈したら持ち物から 1 つ減る。1 人 1 日 3 点まで。決まりは js/museum.js
import { esc } from '../common.js';
import { icon } from '../icons.js';
import { invCounts } from '../workshop.js';
import { museumCfg, donatable, museumProgress, museumRoomOf, museumRooms } from '../museum.js';

export function makeDonate({ root, store, config, museum, guest, mode }) {
  const items = config.items || {}, MC = museumCfg(config);
  const nm = (it) => (items[it] || {}).name || it;
  const roomName = (it) => (museumRooms(config).find((r) => r.id === museumRoomOf(config, it)) || {}).name || '';
  const S = { busy: '', err: '', msg: '' };
  const img = (it, s = 28) => `<img class="pixel" src="icons/${esc(it)}.png" alt="" width="${s}" height="${s}">`;

  async function render() {
    const M = museum || { items: {} }, pg = museumProgress(config, M);
    let h = `<h2>${icon('landmark', { size: 20 })}<span>博物館に寄贈</span></h2>` +
      `<div class="dn-prog"><span class="cb-t">展示 <b>${pg.n}</b> / ${pg.total}</span><span class="cb-bar"><i style="width:${pg.total ? Math.min(100, (pg.n / pg.total) * 100) : 0}%"></i></span></div>` +
      `<p class="dn-in"><a class="btn sub" href="museum.html${mode === 'demo' ? '?demo=1' : ''}">博物館を見る</a></p>`;
    if (guest) { // つながっていない人：別のページへは飛ばさず、「寄贈する」を押したらその場でつなぎ方を出す
      const jw = esc(config.joinWord || '住みたい');
      root.innerHTML = h + `<p class="dn-left">自分の持ち物から選んで寄贈できます</p><p><button type="button" class="btn dn-go dn-guest">寄贈する</button></p>` +
        (S.guestAsk ? `<div class="dn-today dn-join"><p class="dn-msg">DM で「${jw}」と送ると専用リンクが届きます</p><p class="dn-note muted">リンクを開くと、ここから寄贈できます</p></div>` : '');
      root.querySelector('.dn-guest').addEventListener('click', () => { S.guestAsk = true; render(); });
      return;
    }
    let d, shop;
    try { [d, shop] = await Promise.all([store.donations(), store.shop()]); }
    catch (e) { root.innerHTML = h + `<p class="err">${esc(e.message || '読みこめませんでした')}</p>`; return; }
    const today = (d && d.donate && d.donate.items) || [], left = d ? d.left : 0;
    const pend = today.map((x) => x.item);
    const list = donatable(config, M, invCounts((shop && shop.inv) || []), pend);
    h += `<p class="dn-left">きょうあと <b>${left}</b> 点（1 日 ${d.perDay || MC.perDay} 点まで）</p>`;
    if (today.length) h += `<div class="dn-today"><p class="dn-t">あしたの朝に並ぶ物</p><div class="pcatch">${today.map((x) => `<span class="tag">${img(x.item, 20)}${esc(nm(x.item))}</span>`).join('')}</div></div>`;
    if (!list.length) h += `<p class="muted dn-none">${left ? 'まだ博物館にない物を持っていません' : 'また明日'}</p>`;
    else h += `<ul class="dn-list">${list.map(([it, n]) => `<li class="dn-row">${img(it)}<span class="dn-nm"><b>${esc(nm(it))}</b><small>${esc(roomName(it))}・${n} こ</small></span>` +
      `<button type="button" class="btn dn-go" data-it="${esc(it)}"${!left || S.busy ? ' disabled' : ''}>${S.busy === it ? '送っています' : '寄贈する'}</button></li>`).join('')}</ul>`;
    if (S.err) h += `<p class="err">${esc(S.err)}</p>`;
    if (S.msg) h += `<p class="dn-msg">${esc(S.msg)}</p>`;
    h += `<p class="muted dn-note">早い者勝ち・寄贈すると 1 つ減ります${mode === 'demo' ? '（見本）' : ''}</p>`;
    root.innerHTML = h;
    root.querySelectorAll('.dn-go').forEach((b) => b.addEventListener('click', () => go(b.dataset.it)));
  }
  async function go(it) {
    if (S.busy) return;
    S.busy = it; S.err = ''; S.msg = ''; render();
    try { await store.donate(it); S.msg = `${nm(it)}を寄贈しました`; }
    catch (e) { S.err = e.message || 'うまく送れませんでした'; }
    S.busy = ''; render();
  }
  return { render, state: S };
}

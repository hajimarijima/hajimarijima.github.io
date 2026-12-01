// 博物館への寄贈（町の画面の博物館の画面 js/chestpanel.js と、展示のページ museum.html の両方で使う）。
//   持ち物の中で、まだ博物館にない物だけを出す。1 つ選んで「寄贈する」（btn：下の行のボタン）を押すと受け口（/play/donate）に積み、次の朝の更新で博物館に並ぶ（tools/museum.js）。
//   同じ物は最初の 1 人だけ（同じ朝なら押した時刻が早い人）。寄贈したら持ち物から 1 つ減る。1 人 1 日 3 点まで。決まりは js/museum.js
//   つながっていない人（guest）：「寄贈する」を押すと、その場でつなぎ方（DM で「住みたい」）を出す。別のページへは飛ばさない
import { esc } from '../common.js';
import { icon } from '../icons.js';
import { invCounts } from '../workshop.js';
import { whoami } from '../mine.js';
import { museumCfg, donatable, museumProgress, museumRoomOf, museumRooms } from '../museum.js';

const CSS = `
.dn-list .dn-row { cursor: pointer; }
.dn-list .dn-row.on { border-color: #f08a24; background: #fff3e2; box-shadow: 0 0 0 2px #f6b25a inset; }
.dn-row .dn-ck { width: 26px; height: 26px; border-radius: 50%; border: 2px solid #d8d2c6; background: #fff; display: grid; place-items: center; color: #fff; }
.dn-row.on .dn-ck { border-color: #f08a24; background: #f08a24; }
.dn-join { margin: 8px 0; padding: 8px 12px; border-radius: 12px; background: #eaf6ec; }
.dn-join p { margin: 2px 0; white-space: nowrap; }
.dn-join .dn-msg { font-size: 13px; }
.dn-join .dn-note { font-size: 12px; }
p.dn-left { font-size: 14px; white-space: nowrap; }
.btn.dn-btn { white-space: nowrap; display: inline-flex; align-items: center; justify-content: center; gap: 6px; }`;

// head：見出し・展示の数・「博物館を見る」を出すか（展示のページでは出さない）
export function makeDonate({ root, store, config, museum, guest, mode, btn = null, head = true }) {
  if (!document.getElementById('dn-css')) { const st = document.createElement('style'); st.id = 'dn-css'; st.textContent = CSS; document.head.append(st); }
  const items = config.items || {}, MC = museumCfg(config);
  const nm = (it) => (items[it] || {}).name || it;
  const roomName = (it) => (museumRooms(config).find((r) => r.id === museumRoomOf(config, it)) || {}).name || '';
  const S = { busy: '', err: '', msg: '', sel: '', guestAsk: false, left: 0, list: [] };
  const img = (it, s = 28) => `<img class="pixel" src="icons/${esc(it)}.png" alt="" width="${s}" height="${s}">`;
  const setBtn = () => {
    if (!btn) return;
    btn.disabled = !guest && (!S.sel || !!S.busy || !S.left);
    btn.innerHTML = `${icon('landmark', { size: 18 })}<span>${S.busy ? '送っています' : '寄贈する'}</span>`;
  };
  if (btn) { btn.classList.add('dn-btn'); btn.addEventListener('click', () => { if (guest) { S.guestAsk = true; render(); } else if (S.sel) go(S.sel); }); }

  async function render() {
    const M = museum || { items: {} }, pg = museumProgress(config, M);
    let h = head ? `<h2>${icon('landmark', { size: 20 })}<span>博物館に寄贈</span></h2>` +
      `<div class="dn-prog"><span class="cb-t">展示 <b>${pg.n}</b> / ${pg.total}</span><span class="cb-bar"><i style="width:${pg.total ? Math.min(100, (pg.n / pg.total) * 100) : 0}%"></i></span></div>` +
      `<p class="dn-in"><a class="btn sub" href="museum.html${mode === 'demo' ? '?demo=1' : ''}">博物館を見る</a></p>` : '';
    if (guest) {
      const jw = esc(config.joinWord || '住みたい');
      root.innerHTML = h + `<p class="dn-left dn-guest">持ち物から選んで寄贈できます（1 日 ${MC.perDay} 点まで）</p>` +
        (S.guestAsk ? `<div class="dn-join" role="status"><p class="dn-msg">DM で「${jw}」と送ると専用リンクが届きます</p><p class="dn-note muted">リンクを開くと、ここから寄贈できます</p></div>` : '');
      setBtn(); return;
    }
    let d, shop;
    try { [d, shop] = await Promise.all([store.donations(), store.shop()]); }
    catch (e) { root.innerHTML = h + `<p class="err">${esc(e.message || '読みこめませんでした')}</p>`; S.left = 0; setBtn(); return; }
    const today = (d && d.donate && d.donate.items) || [];
    S.left = d ? d.left : 0;
    const list = donatable(config, M, invCounts((shop && shop.inv) || []), today.map((x) => x.item));
    if (S.sel && !list.some(([it]) => it === S.sel)) S.sel = '';
    h += `<p class="dn-left" title="1 日 ${d.perDay || MC.perDay} 点まで">きょうあと <b>${S.left}</b> 点・1 つ選んで「寄贈する」</p>`;
    if (today.length) h += `<div class="dn-today"><p class="dn-t">あしたの朝に並ぶ物</p><div class="pcatch">${today.map((x) => `<span class="tag">${img(x.item, 20)}${esc(nm(x.item))}</span>`).join('')}</div></div>`;
    if (!list.length) h += `<p class="muted dn-none">${S.left ? 'まだ博物館にない物を持っていません' : 'また明日'}</p>`;
    else h += `<ul class="dn-list" role="listbox" aria-label="寄贈する物">${list.map(([it, n]) => `<li class="dn-row${S.sel === it ? ' on' : ''}" role="option" aria-selected="${S.sel === it}" tabindex="0" data-it="${esc(it)}">${img(it)}<span class="dn-nm"><b>${esc(nm(it))}</b><small>${esc(roomName(it))}・${n} こ</small></span>` +
      `<span class="dn-ck">${S.sel === it ? icon('check', { size: 16 }) : ''}</span></li>`).join('')}</ul>`;
    if (S.err) h += `<p class="err">${esc(S.err)}</p>`;
    if (S.msg) h += `<p class="dn-msg">${esc(S.msg)}</p>`;
    h += `<p class="muted dn-note">早い者勝ち・寄贈すると 1 つ減ります${mode === 'demo' ? '（見本）' : ''}</p>`;
    root.innerHTML = h;
    root.querySelectorAll('.dn-row').forEach((li) => {
      const pick = () => { if (S.busy) return; S.sel = S.sel === li.dataset.it ? '' : li.dataset.it; S.msg = ''; S.err = ''; render(); };
      li.addEventListener('click', pick); li.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pick(); } });
    });
    setBtn();
  }
  async function go(it) {
    if (S.busy) return;
    S.busy = it; S.err = ''; S.msg = ''; setBtn();
    try { await store.donate(it); S.msg = `${nm(it)}を寄贈しました`; S.sel = ''; }
    catch (e) { S.err = e.message || 'うまく送れませんでした'; }
    S.busy = ''; render();
  }
  return { render, state: S, go };
}

// だれの持ち物で寄贈するか（遊ぶページと同じ whoami と store）を決めて、root に寄贈の欄を出す。btn：「寄贈する」のボタン
export async function mountDonate({ root, config, museum, life = {}, btn, head = true }) {
  let W = null; try { W = await whoami(); } catch (e) { W = null; }
  const v = W && W.villager, on = !!(v && (W.mode === 'live' || W.mode === 'demo'));
  const store = on ? (await import('./store.js')).makeStore(W, life[v.key] || {}) : null;
  const ui = makeDonate({ root, store, config, museum, guest: !on, mode: W && W.mode, btn, head });
  await ui.render();
  return ui;
}

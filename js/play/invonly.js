// 遊ぶ（play.html）の「持ち物だけ」：遊ぶがまだ開いていない間（config.pages の hide）、ログインしている端末に自分の持ち物を見せる。
//   入り口の画面（上に名前の行、下に遊びのタイル）で、タイルは「持ち物」だけ。押すと持ち物を見るだけの画面（js/play/bag.js の viewOnly）。
//   釣り・宝探し・おてつだいなど遊びのタイル・3D・操作は出さない（three.js も読みこまない）。
//   入り口は js/playgate.js（js/pages.js の playMode が 'inv' の時）。
import { esc, load } from '../common.js';
import { icon } from '../icons.js';
import { whoami, atName, faceEl, withDemo, getToken, apiBase, isDemo } from '../mine.js';
import { makeStore } from './store.js';
import { makeBag } from './bag.js';

// 遊びの部品（タブ・3D の舞台・遊びの説明・持ち物のほかの欄）。持ち物だけの時は消す
export const PLAY_PARTS = ['.ptabs', '#stage', '#pinfo', '#cave', '#farm', '#trade'];
// 入り口のタイル（今は持ち物だけ）
export const HUB_TILES = [['bag', 'backpack', '持ち物']];
export const hubHtml = () => `<div class="phub" role="list">${HUB_TILES.map(([k, ic, t]) => `<button type="button" class="phub-tile" role="listitem" data-go="${k}">${icon(ic, { size: 30 })}<span>${t}</span></button>`).join('')}</div>` +
  '<p class="muted pinv-soon"><span class="pg-nw">ほかの遊びは、</span><span class="pg-nw">乞うご期待！</span></p>';

export async function mountInv(config0) {
  const root = document.getElementById('main');
  if (!root) return;
  for (const s of PLAY_PARTS) root.querySelector(s)?.remove();
  root.classList.add('pinvonly');
  const bagEl = document.getElementById('bag'), who = document.getElementById('whobox');
  bagEl.hidden = true;
  root.hidden = false;
  const W = await whoami();
  const config = W.config || config0 || (await load('config').catch(() => ({})));
  const v = W.villager;
  let store, L = {};
  if (v) {
    const life = await load('life').catch(() => ({}));
    L = (life && life[v.key]) || {};
    who.innerHTML = `<div class="pwho"><span class="pw-face"></span><span class="pw-t"><b>${esc(atName(v))}</b><small>Lv${L.level || 1}${W.mode === 'demo' ? '・<span class="demo">見本</span>' : ''}</small></span><a class="pw-me" href="${withDemo('me.html')}">自分の村人</a></div>`;
    who.querySelector('.pw-face').append(faceEl(v, 40));
    store = makeStore(W, L);
  } else if (!W.expired && getToken(config) && apiBase(config) && !isDemo()) {
    // 受け口にはつながったが、島の村人の一覧（data/villagers.json）にまだいない時（始め直したばかりの島など）：名前の行は「自分の村人」だけ、持ち物は受け口から見る
    who.innerHTML = `<div class="pwho"><span class="pw-t"></span><a class="pw-me" href="me.html">自分の村人</a></div>`;
    store = makeStore({ mode: 'live', config, me: {} }, {});
  } else {
    // ログインの印はあるが、村人が見つからない・印が使えなくなった時
    who.innerHTML = `<div class="pguest card"><p><b>${esc(W.error || '自分の村人を読みこめませんでした。')}</b></p><div class="pg-btns"><a class="btn" href="login.html">${icon('log-in', { size: 18 })}<span>ID でログイン</span></a></div></div>`;
    return;
  }
  const bag = makeBag({ root: bagEl, store, config, L, guest: false, mode: W.mode === 'demo' ? 'demo' : 'live', viewOnly: true });
  // 入り口（タイル）と、持ち物を見る画面（上に「もどる」）
  const hub = document.createElement('div'); hub.className = 'phub-wrap'; hub.innerHTML = hubHtml();
  const back = document.createElement('button'); back.type = 'button'; back.className = 'pinv-back'; back.innerHTML = `${icon('arrow-left', { size: 18 })}<span>遊ぶにもどる</span>`; back.hidden = true;
  bagEl.before(hub, back);
  const show = (k) => {
    const isBag = k === 'bag';
    hub.hidden = isBag; back.hidden = !isBag; bagEl.hidden = !isBag;
    if (isBag) bag.refresh();
    try { history.replaceState(null, '', location.pathname + location.search.replace(/([?&])tab=[a-z]+&?/, '$1').replace(/[?&]$/, '') + (isBag ? (location.search.replace(/([?&])tab=[a-z]+&?/, '$1').replace(/[?&]$/, '') ? '&' : '?') + 'tab=bag' : '')); } catch (e) { /* なくてもよい */ }
    scrollTo(0, 0);
  };
  hub.querySelectorAll('.phub-tile').forEach((b) => b.addEventListener('click', () => show(b.dataset.go)));
  back.addEventListener('click', () => show('hub'));
  show(new URLSearchParams(location.search).get('tab') === 'bag' ? 'bag' : 'hub');
  window.PLAY = { bag, store, show, invOnly: true }; // 確かめ用
}

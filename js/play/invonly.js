// 遊ぶ（play.html）の「持ち物だけ」：遊ぶがまだ開いていない間（config.pages の hide）、ログインしている端末に自分の持ち物を見せる。
//   見るだけ（js/play/bag.js の viewOnly）。釣り・宝探し・おてつだいなど遊びのタブ・3D・操作は出さない（three.js も読みこまない）。
//   入り口は js/playgate.js（js/pages.js の playMode が 'inv' の時）。
import { esc, load } from '../common.js';
import { icon } from '../icons.js';
import { whoami, atName, faceEl, withDemo, getToken, apiBase, isDemo } from '../mine.js';
import { makeStore } from './store.js';
import { makeBag } from './bag.js';

// 遊びの部品（タブ・3D の舞台・遊びの説明・持ち物のほかの欄）。持ち物だけの時は消す
export const PLAY_PARTS = ['.ptabs', '#stage', '#pinfo', '#cave', '#farm', '#trade'];

export async function mountInv(config0) {
  const root = document.getElementById('main');
  if (!root) return;
  for (const s of PLAY_PARTS) root.querySelector(s)?.remove();
  root.classList.add('pinvonly');
  const bagEl = document.getElementById('bag'), who = document.getElementById('whobox');
  root.hidden = false;
  const W = await whoami();
  const config = W.config || config0 || (await load('config').catch(() => ({})));
  const v = W.villager;
  // 受け口にはつながったが、島の村人の一覧（data/villagers.json）にまだいない時（始め直したばかりの島など）：名前の欄は出さず、持ち物だけ受け口から見る
  if (!v && !W.expired && getToken(config) && apiBase(config) && !isDemo()) {
    who.innerHTML = '';
    const bag = makeBag({ root: bagEl, store: makeStore({ mode: 'live', config, me: {} }, {}), config, L: {}, guest: false, mode: 'live', viewOnly: true });
    bagEl.hidden = false;
    await bag.refresh();
    addSoon(bagEl);
    window.PLAY = { bag, invOnly: true }; // 確かめ用
    return;
  }
  if (!v) {
    // ログインの印はあるが、村人が見つからない・印が使えなくなった時
    who.innerHTML = `<div class="pguest card"><p><b>${esc(W.error || '自分の村人を読みこめませんでした。')}</b></p><div class="pg-btns"><a class="btn" href="login.html">${icon('log-in', { size: 18 })}<span>ID でログイン</span></a></div></div>`;
    bagEl.hidden = true;
    return;
  }
  const life = await load('life').catch(() => ({}));
  const L = (life && life[v.key]) || {};
  who.innerHTML = `<div class="pwho"><span class="pw-face"></span><span class="pw-t"><b>${esc(atName(v))}</b><small>Lv${L.level || 1}${W.mode === 'demo' ? '・<span class="demo">見本</span>' : ''}</small></span><a class="pw-me" href="${withDemo('me.html')}">自分の村人</a></div>`;
  who.querySelector('.pw-face').append(faceEl(v, 40));
  const store = makeStore(W, L);
  const bag = makeBag({ root: bagEl, store, config, L, guest: false, mode: W.mode, viewOnly: true });
  bagEl.hidden = false;
  await bag.refresh();
  addSoon(bagEl);
  window.PLAY = { bag, store, invOnly: true }; // 確かめ用
}
// 持ち物の下の一言（遊びはまだ）
function addSoon(bagEl) {
  const soon = document.createElement('p');
  soon.className = 'muted pinv-soon';
  soon.innerHTML = '<span class="pg-nw">釣り・宝探しなどの遊びは、</span><span class="pg-nw">乞うご期待！</span>';
  bagEl.after(soon);
}

// 町の画面（#map）だけを画面いっぱいにする。Fullscreen API が使える所はそれも使い、
// 使えない所（iPhone の Safari など）は CSS（html.fs-on → .map を position:fixed で画面いっぱい）だけで広げる。
// 全画面の間は右上に「シャッフル」「写真」「もどる」。Esc・ブラウザの戻るでも元にもどる。
import { icon } from './icons.js';

const S = { on: false, native: false, scroll: 0 };
const root = document.documentElement;
const fsEl = () => document.fullscreenElement || document.webkitFullscreenElement || null;
const canNative = () => !!(root.requestFullscreen || root.webkitRequestFullscreen);
const redraw = () => { layout(); dispatchEvent(new Event('resize')); requestAnimationFrame(() => { layout(); dispatchEvent(new Event('resize')); }); }; // 町（renderer・camera）を今の大きさで描き直す

// 全画面の上の段：札（日目・時刻・天気・村人）は左、ボタンは右上。横に並べると重なる幅（スマホの縦など）では
// 札をボタンの下の行へ下ろす（html.fs-stack）。投票などの帯（.mapbands）は札とボタンの両方より下に置く。
function layout() {
  const map = document.getElementById('map');
  const hud = document.getElementById('hud');
  const bar = map && map.querySelector('.fs-bar');
  if (!S.on || !map || !hud || !bar) { root.classList.remove('fs-stack'); return; }
  const mr = map.getBoundingClientRect(), br = bar.getBoundingClientRect();
  const chips = [...hud.children];
  const need = chips.reduce((s, c) => s + c.getBoundingClientRect().width, 0) + 6 * Math.max(0, chips.length - 1);
  map.style.setProperty('--fs-hud-right', Math.ceil(mr.right - br.left + 12) + 'px');
  root.classList.toggle('fs-stack', need > br.left - hud.getBoundingClientRect().left - 12);
  const hr = hud.getBoundingClientRect();
  map.style.setProperty('--fs-bands-top', Math.ceil(Math.max(chips.length ? hr.bottom : 0, br.bottom) - mr.top + 8) + 'px');
}

function enter() {
  if (S.on) return;
  S.on = true; S.scroll = scrollY;
  if (window.TOWN_MENU) window.TOWN_MENU.close(false);
  root.classList.add('fs-on');
  try { history.pushState({ townFs: 1 }, ''); } catch (e) { /* なくてもよい */ }
  if (canNative()) {
    const p = root.requestFullscreen ? root.requestFullscreen({ navigationUI: 'hide' }) : root.webkitRequestFullscreen();
    S.native = true;
    if (p && p.catch) p.catch(() => { S.native = false; }); // ことわられても CSS の全画面のまま
  }
  redraw();
  document.querySelector('.fs-back')?.focus({ preventScroll: true });
}

function exit(fromPop) {
  if (!S.on) return;
  S.on = false;
  root.classList.remove('fs-on', 'fs-stack');
  if (fsEl()) { try { (document.exitFullscreen || document.webkitExitFullscreen).call(document); } catch (e) { /* なくてもよい */ } }
  S.native = false;
  if (!fromPop && history.state && history.state.townFs) { try { history.back(); } catch (e) { /* なくてもよい */ } }
  redraw();
  scrollTo(0, S.scroll || 0);
  document.querySelector('.fs-open')?.focus({ preventScroll: true });
}

function setup() {
  const map = document.getElementById('map');
  if (!map) return;
  // 全画面にするボタン（町の右上の角）
  const open = document.createElement('button');
  open.type = 'button'; open.className = 'fs-open';
  open.setAttribute('aria-label', '町を全画面で見る'); open.title = '全画面';
  open.innerHTML = icon('maximize', { size: 20 });
  open.addEventListener('click', enter);
  // 全画面の間だけ出す右上のボタン
  const bar = document.createElement('div');
  bar.className = 'fs-bar';
  bar.innerHTML = `<button type="button" class="fs-btn fs-rand" aria-label="ランダムな人の家へ" title="シャッフル">${icon('dices', { size: 22 })}</button>`
    + `<button type="button" class="fs-btn fs-photo" aria-label="写真をとる" title="写真をとる">${icon('camera', { size: 20 })}</button>`
    + `<button type="button" class="fs-back" aria-label="全画面をやめてもどる">${icon('x', { size: 18 })}<span>もどる</span></button>`;
  // 町の上の文字（小屋の番号・建物の札・名前札・ふきだし）をまとめて隠す。全画面ボタンの左と、全画面中のバーの左はし
  const tagsBtn = (cls) => { const b = document.createElement('button'); b.type = 'button'; b.className = cls; b.innerHTML = icon('tag', { size: 20 }); return b; };
  const tg1 = tagsBtn('fs-open fs-tags'), tg2 = tagsBtn('fs-btn fs-tags');
  // 小屋の番号札はふだん出さない（css の body:not(.showhuttag)）。このボタンで「出す」にした時だけ、ほかの文字といっしょに出す（hut）
  let off = false, hut = false; try { off = localStorage.getItem('town.tags') === 'off'; hut = !off && localStorage.getItem('town.huttags') === 'on'; } catch (e) { off = false; hut = false; }
  const setTags = () => { document.body.classList.toggle('notags', off); document.body.classList.toggle('showhuttag', hut); for (const b of [tg1, tg2]) { b.setAttribute('aria-pressed', off ? 'true' : 'false'); b.title = off ? '町の文字を出す' : '町の文字を隠す'; b.setAttribute('aria-label', b.title); } };
  for (const b of [tg1, tg2]) b.addEventListener('click', () => { off = !off; hut = !off; try { localStorage.setItem('town.tags', off ? 'off' : 'on'); localStorage.setItem('town.huttags', hut ? 'on' : 'off'); } catch (e) { /* 覚えられなくても切りかえる */ } setTags(); });
  setTags();
  bar.prepend(tg2);
  map.append(tg1, open, bar);
  const rand = document.getElementById('randbtn');
  const fr = bar.querySelector('.fs-rand');
  fr.addEventListener('click', () => rand && rand.click()); // 検索欄の横のサイコロと同じ動き
  if (rand) { const sync = () => { fr.disabled = rand.disabled; }; sync(); new MutationObserver(sync).observe(rand, { attributes: true, attributeFilter: ['disabled'] }); }
  else fr.hidden = true;
  const photo = document.getElementById('photobtn');
  const fp = bar.querySelector('.fs-photo');
  if (photo) fp.addEventListener('click', () => photo.click()); else fp.hidden = true;
  bar.querySelector('.fs-back').addEventListener('click', () => exit());
  // 「島のこと」は全画面をやめてから下へ
  map.querySelector('.scroll-more')?.addEventListener('click', (e) => {
    if (!S.on) return;
    e.preventDefault(); exit();
    setTimeout(() => document.getElementById('info')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 60);
  });
  const onFs = () => { if (!fsEl() && S.on && S.native) exit(); else redraw(); }; // ブラウザの Esc で全画面がとけた時
  document.addEventListener('fullscreenchange', onFs);
  document.addEventListener('webkitfullscreenchange', onFs);
  addEventListener('popstate', () => { if (S.on) exit(true); });
  addEventListener('keydown', (e) => {
    if (e.key !== 'Escape' || !S.on || root.classList.contains('photo-on')) return; // 写真モードの Esc は写真モードが使う
    if (document.querySelector('.joinsheet:not([hidden]), .vroom:not([hidden]), .modal:not([hidden])')) return;
    exit();
  });
  addEventListener('orientationchange', () => setTimeout(redraw, 120)); // 向きが変わった時も大きさを合わせ直す
  // 札の中身（時刻・村人の数）やボタンの数が変わった時も上の段を並べ直す
  if (typeof ResizeObserver !== 'undefined') { const ro = new ResizeObserver(() => layout()); ro.observe(map); ro.observe(bar); const hud = document.getElementById('hud'); if (hud) new MutationObserver(() => layout()).observe(hud, { childList: true, subtree: true, characterData: true }); }
  window.TOWN_FS = { enter, exit, state: S }; // 確かめ用
}
if (typeof document !== 'undefined') {
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', setup); else setup();
}

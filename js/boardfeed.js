// 町の地図の左下の、MMO のようなチャット欄（テスト中）。掲示板はここだけ（前の掲示板のページはなくした）。
//   上に新しい書きこみの吹き出しを 5 件、下に「ひとことを選ぶ」と「送信」と「隠す」。自由記入はしない：決まったあいさつ・ひとこと（js/choices.json の board）から選んで送る
//   吹き出しを押すと、過去 100 件までの一覧（受け口の show 件）。一覧の 1 件を押すと全文と「通報」「消す」（書いた本人と admin）
//   「隠す」でチャット欄をたたみ、小さな「チャット」ボタンだけにする（この端末で覚える town.chatHidden）
//   一覧にない書きこみ（前に自由に書かれた物）は出さない（js/board.js の boardOk）
//   読む：つながっている村人は /board/state（残りの数・待ち秒・admin か も分かる）、ほかは /board/list（だれでも読める・30 秒キャッシュ）。2 分ごとに読み直す（画面が表に出ている時だけ）
//   書く：/board/post（100 字・1 日 20 件・30 秒あける・禁止語・URL。決まりは js/board.js、受け口は worker.mjs の 6.5)）。村人とつながっていない人は書けず、DM の案内を出す
//   送信を押した時に同意のポップアップ（書きこみのきまり・数の決まり・利用規約 tos.html へのリンク）。この端末で 1 回同意したら次から出さない。受け口に同意がまだなら /mail/agree も送る
//   ?demo-me=1 は見本（何も送らない。&demo-staff=1 で admin の見え方）。新しい物が下、古い物ほど上で薄く。吹き出し・入力欄・ボタンだけが押せる（ほかの所は地図をそのまま動かせる）
//   町の文字を隠す（body.notags）ボタンでは隠さない（スマホで一度押すと覚えていて、チャット欄ごと出なくなっていた）。村人のカードが出ている間も隠れる。全画面（html.fs-on）でも出す。スマホのキーボードが出たら、入力欄が見える所まで上げる
import { load, esc } from './common.js';
import { apiBase, isDemo, whoami, api } from './mine.js';
import { demoPosts, boardCfg, checkPost, BOARD_ERR, postTime, boardWords, boardOk } from './board.js';
import { TERMS_VERSION } from './terms.js';

// チャット欄に出す一言（ていねいな言葉。わけは受け口・js/board.js と同じ印）
const ERR = { choice: '一覧から選んでください', empty: 'ひとことを選んでください', long: '100 字以内で入力してください', lines: '改行は使えません', url: 'URL・連絡先・電話番号は投稿できません', ng: '不適切な表現が含まれています', limit: '本日の投稿数の上限に達しました', wait: '連続投稿は 30 秒あけてください', banned: '現在、投稿が制限されています', full: '本日の掲示板は上限に達しました', terms: '利用規約への同意が必要です', gone: 'すでに削除された投稿です', self: 'ご自身の投稿は通報できません', forbidden: 'この操作はできません' };
const errText = (c, m) => ERR[c] || BOARD_ERR[c] || m;
const N = 5, EVERY = 120e3, AKEY = 'town.boardChatAgree', RKEY = 'town.reported', HKEY = 'town.chatHidden';
const CSS = `
.bfeed { position: absolute; left: 10px; bottom: 10px; z-index: 6; display: flex; flex-direction: column; align-items: flex-start; gap: 4px; width: min(320px, calc(100% - 130px)); pointer-events: none; transition: transform .15s; }
.bfeed ul { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; align-items: flex-start; gap: 4px; width: 100%; }
.bfeed li { max-width: 100%; transition: opacity .6s, transform .6s; }
.bfeed li.in { animation: bfeed-in .5s ease-out; }
@keyframes bfeed-in { from { opacity: 0; transform: translateY(12px); } }
.bfeed ul button { pointer-events: auto; display: flex; align-items: baseline; gap: 6px; max-width: 100%; box-sizing: border-box; margin: 0; padding: 3px 10px; border: 0; border-radius: 12px 12px 12px 4px; background: rgba(255,253,247,.93); color: #2a2a2a; font: inherit; font-size: 12px; line-height: 1.5; text-align: left; box-shadow: 0 1px 4px rgba(0,0,0,.18); white-space: nowrap; cursor: pointer; }
.bfeed ul button b { flex: none; max-width: 42%; overflow: hidden; text-overflow: ellipsis; color: #b4551c; font-weight: 700; }
.bfeed ul button b.adm { color: #7a4fb0; }
.bfeed ul button span { min-width: 0; overflow: hidden; text-overflow: ellipsis; }
.bfeed-msg { margin: 0; max-width: 100%; box-sizing: border-box; padding: 2px 8px; border-radius: 6px; background: rgba(30,42,79,.86); color: #fff; font-size: 11px; line-height: 1.5; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.bfeed-f { pointer-events: auto; display: flex; align-items: center; gap: 4px; width: 100%; margin: 0; padding: 3px; box-sizing: border-box; border-radius: 10px; background: rgba(20,28,52,.62); touch-action: manipulation; }
.bfeed-f .bf-pick { flex: 1; min-width: 0; height: 32px; box-sizing: border-box; display: flex; align-items: center; gap: 4px; padding: 0 8px; border: 1px solid rgba(255,255,255,.35); border-radius: 7px; background: rgba(255,253,247,.95); color: #2a2a2a; font: inherit; font-size: 13px; font-weight: 400; text-align: left; white-space: nowrap; cursor: pointer; }
.bfeed-f .bf-pick span { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; }
.bfeed-f .bf-pick span.ph { color: #8a8174; }
.bfeed-f .bf-pick i { flex: none; font-style: normal; font-size: 10px; color: #8a8174; }
.bfeed-f .bf-pick:focus-visible { outline: 2px solid #f0b35a; outline-offset: 0; }
.bfeed-f button.bf-hide { min-width: 0; padding: 0 8px; background: rgba(255,255,255,.18); font-weight: 400; }
.bfeed-show { pointer-events: auto; display: none; height: 32px; padding: 0 12px; border: 0; border-radius: 16px; background: rgba(20,28,52,.72); color: #fff; font: inherit; font-size: 12px; font-weight: 700; white-space: nowrap; cursor: pointer; box-shadow: 0 1px 4px rgba(0,0,0,.25); }
.bfeed.off ul, .bfeed.off .bfeed-f, .bfeed.off .bfeed-msg { display: none; }
.bfeed.off .bfeed-show { display: inline-flex; align-items: center; }
.bfeed-f button { flex: none; height: 32px; box-sizing: border-box; display: inline-flex; align-items: center; justify-content: center; min-width: 3.6em; padding: 0 10px; border-radius: 7px; border: 0; background: #e07b39; color: #fff; font: inherit; font-size: 12px; font-weight: 700; white-space: nowrap; cursor: pointer; }
.bfeed-f button:disabled { background: #9a9a9a; cursor: default; }
html.photo-on .bfeed, .map:has(.vcard:not([hidden])) .bfeed { display: none; }
@media (max-width: 760px) {
  .townpage .bfeed { bottom: 42px; width: min(300px, calc(100% - 112px)); }
  .bfeed ul button { font-size: 11px; padding: 2px 8px; }
  .bfeed-f .bf-pick, .bfeed-f button, .bfeed-show { height: 36px; }
}
html.fs-on .bfeed { bottom: calc(10px + env(safe-area-inset-bottom)); left: calc(10px + env(safe-area-inset-left)); }
.bfeed-pop { position: fixed; inset: 0; z-index: 1000; display: flex; align-items: center; justify-content: center; padding: 16px; background: rgba(0,0,0,.45); }
.bfeed-pop > div { width: min(420px, 100%); max-height: calc(100% - 32px); overflow: auto; box-sizing: border-box; padding: 16px 18px; border-radius: 14px; background: #fffdf7; color: #2a2a2a; box-shadow: 0 8px 30px rgba(0,0,0,.3); font-size: 14px; line-height: 1.6; }
.bfeed-pop h2 { margin: 0 0 8px; font-size: 17px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.bfeed-pop h2 small { margin-left: 8px; font-size: 12px; font-weight: 400; color: #8a8174; }
.bfeed-pop ul { margin: 0 0 10px; padding-left: 1.2em; }
.bfeed-pop li { margin: 2px 0; }
.bfeed-pop p { margin: 0 0 8px; }
.bfeed-pop p, .bfeed-pop li { text-wrap: pretty; } /* 最後の数文字だけ次の行に落ちないように */
.bfeed-pop .bfp-num { display: flex; flex-wrap: wrap; gap: 6px; margin: 0 0 10px; padding: 0; list-style: none; }
.bfeed-pop .bfp-num li { margin: 0; padding: 3px 10px; border-radius: 999px; background: #f4ead8; font-size: 13px; font-weight: 700; white-space: nowrap; }
.bfeed-pop .bfp-text { padding: 10px 12px; border-radius: 10px; background: #f6f1e7; word-break: break-word; }
.bfeed-pop .bfp-tos { font-size: 13px; }
.bfeed-pop .bfp-btns { display: flex; gap: 8px; justify-content: flex-end; flex-wrap: wrap; margin-top: 10px; }
.bfeed-pop .bfp-btns > * { white-space: nowrap; padding: 8px 14px; border-radius: 9px; border: 1px solid #d8cfbf; background: #fff; color: #2a2a2a; font: inherit; font-weight: 700; text-decoration: none; cursor: pointer; }
.bfeed-pop .bfp-btns .go { background: #e07b39; border-color: #e07b39; color: #fff; }
.bfeed-pop .bfp-btns .warn { color: #b3261e; border-color: #e5b4ae; }
.bfeed-pop .bfp-words { display: grid; grid-template-columns: repeat(auto-fill, minmax(104px, 1fr)); gap: 6px; margin: 0; padding: 0; list-style: none; }
.bfeed-pop .bfp-words li { margin: 0; }
.bfeed-pop .bfp-words button { width: 100%; min-height: 42px; box-sizing: border-box; padding: 6px 4px; border: 1px solid #e3d6bf; border-radius: 10px; background: #fff; color: #2a2a2a; font: inherit; font-size: 14px; font-weight: 700; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; cursor: pointer; }
.bfeed-pop .bfp-words button.on { background: #fde7d3; border-color: #e07b39; }
.bfeed-pop .bfp-hist { margin: 0; padding: 0; list-style: none; }
.bfeed-pop .bfp-hist li { margin: 0; border-top: 1px solid #efe6d6; }
.bfeed-pop .bfp-hist li:first-child { border-top: 0; }
.bfeed-pop .bfp-hist button { display: flex; align-items: baseline; gap: 8px; width: 100%; min-height: 40px; box-sizing: border-box; padding: 6px 4px; border: 0; background: none; color: #2a2a2a; font: inherit; font-size: 14px; text-align: left; white-space: nowrap; cursor: pointer; }
.bfeed-pop .bfp-hist button.hit { background: #fdf1e2; }
.bfeed-pop .bfp-hist b { flex: none; max-width: 40%; overflow: hidden; text-overflow: ellipsis; color: #b4551c; }
.bfeed-pop .bfp-hist b.adm { color: #7a4fb0; }
.bfeed-pop .bfp-hist span { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; }
.bfeed-pop .bfp-hist small { flex: none; color: #8a8174; font-size: 12px; }
.bfeed-pop .bfp-none { color: #8a8174; }
`;

// この端末で同意したか（きまりの版が上がったら、もう一度）
const devAgreed = () => { try { return Number(localStorage.getItem(AKEY)) >= TERMS_VERSION; } catch (e) { return false; } };
const setDevAgreed = (on) => { try { if (on) localStorage.setItem(AKEY, String(TERMS_VERSION)); else localStorage.removeItem(AKEY); } catch (e) { /* 覚えられなくてもよい */ } };
// この端末で通報した書きこみ（すぐ見えなくする）
const reported = () => { try { return new Set(JSON.parse(localStorage.getItem(RKEY) || '[]')); } catch (e) { return new Set(); } };
const remember = (id) => { try { const a = [...reported()]; if (!a.includes(id)) a.push(id); localStorage.setItem(RKEY, JSON.stringify(a.slice(-300))); } catch (e) { /* 覚えられなくてもよい */ } };

// 文の最後の数文字だけが次の行に落ちないように、最後の 6 文字を折り返さないかたまりにする（短い文はそのまま 1 行）
export function noOrphan(els, n = 6) {
  for (const e of els) {
    const w = document.createTreeWalker(e, NodeFilter.SHOW_TEXT); let t = null, x;
    while ((x = w.nextNode())) if (x.nodeValue.trim()) t = x;
    if (!t || t.parentElement.closest('.nw')) continue;
    const v = t.nodeValue.replace(/\s+$/, '');
    if (Array.from(v).length <= n + 2) continue;
    const k = v.length - n, sp = document.createElement('span');
    sp.className = 'nw'; sp.style.whiteSpace = 'nowrap'; sp.textContent = v.slice(k);
    t.nodeValue = v.slice(0, k); t.after(sp);
  }
}
// ポップアップ。buttons：[{ label, value, go, warn, href }]。押したボタンの value で解ける（外を押す・Esc は null）
function popup(html, buttons) {
  return new Promise((res) => {
    const el = document.createElement('div'); el.className = 'bfeed-pop'; el.setAttribute('role', 'dialog'); el.setAttribute('aria-modal', 'true');
    const cls = (b) => [b.go ? 'go' : '', b.warn ? 'warn' : ''].filter(Boolean).join(' ');
    el.innerHTML = `<div>${html}<div class="bfp-btns">${buttons.map((b, i) => b.href ? `<a href="${b.href}" class="${cls(b)}">${esc(b.label)}</a>` : `<button type="button" data-i="${i}" class="${cls(b)}">${esc(b.label)}</button>`).join('')}</div></div>`;
    const done = (v) => { el.remove(); document.removeEventListener('keydown', onKey, true); res(v); };
    const onKey = (e) => { if (e.key === 'Escape') { e.stopPropagation(); done(null); } };
    el.addEventListener('click', (e) => {
      const h = e.target.closest('button[data-pid]'); if (h) { done({ pid: h.dataset.pid }); return; } // 一覧の 1 件
      const w = e.target.closest('button[data-w]'); if (w) { done({ w: w.dataset.w }); return; } // 選んだひとこと
      const b = e.target.closest('button[data-i]'); if (b) done(buttons[Number(b.dataset.i)].value); else if (e.target === el) done(null);
    });
    document.addEventListener('keydown', onKey, true);
    document.body.append(el);
    noOrphan(el.querySelectorAll('p, li'));
    const hit = el.querySelector('.hit, .on'); if (hit) hit.scrollIntoView({ block: 'center' });
    const first = hit || el.querySelector('.go') || el.querySelector('button'); if (first) first.focus({ preventScroll: true });
  });
}

export async function mountBoardFeed(map = document.getElementById('map')) {
  if (!map || map.querySelector('.bfeed')) return;
  if (!document.getElementById('bfeed-css')) { const st = document.createElement('style'); st.id = 'bfeed-css'; st.textContent = CSS; document.head.append(st); }
  const box = document.createElement('div'); box.className = 'bfeed'; box.setAttribute('aria-label', '掲示板のチャット');
  const demo = isDemo(), dq = demo ? '?demo-me=1' : '';
  box.innerHTML = `<ul aria-live="polite"></ul><p class="bfeed-msg" role="status" hidden></p>` +
    `<form class="bfeed-f" autocomplete="off" novalidate><button type="button" class="bf-pick" aria-haspopup="dialog" aria-label="送るひとことを選ぶ"><span class="ph">ひとことを選ぶ</span><i aria-hidden="true">▼</i></button><button type="submit" class="bf-send">送信</button><button type="button" class="bf-hide" aria-label="チャットを隠す">隠す</button></form>` +
    `<button type="button" class="bfeed-show" aria-label="チャットを出す">チャット</button>`;
  map.append(box);
  // 吹き出し・入力欄を押した時に、地図のドラッグ・ピンチ・ホイール・キー操作が始まらないように
  const stop = (e) => { if (e.target.closest('button, form')) e.stopPropagation(); };
  for (const t of ['pointerdown', 'mousedown', 'touchstart', 'touchmove', 'wheel', 'dblclick']) box.addEventListener(t, stop, { passive: true });
  for (const t of ['keydown', 'keyup', 'keypress']) box.addEventListener(t, (e) => e.stopPropagation());
  const ul = box.querySelector('ul'), msgEl = box.querySelector('.bfeed-msg'), f = box.querySelector('form'), pickBtn = f.querySelector('.bf-pick'), btn = f.querySelector('.bf-send');
  // 隠す・出す（この端末で覚える）
  const hidden0 = () => { try { return localStorage.getItem(HKEY) === '1'; } catch (e) { return false; } };
  const setHidden = (on) => { box.classList.toggle('off', on); try { if (on) localStorage.setItem(HKEY, '1'); else localStorage.removeItem(HKEY); } catch (e) { /* 覚えられなくてもよい */ } };
  box.classList.toggle('off', hidden0());
  f.querySelector('.bf-hide').addEventListener('click', () => setHidden(true));
  box.querySelector('.bfeed-show').addEventListener('click', () => setHidden(false));
  let chosen = ''; // 選んだひとこと（一覧の中の言葉だけ）
  const showChosen = (ph) => { const sp = pickBtn.querySelector('span'); sp.textContent = chosen || ph || 'ひとことを選ぶ'; sp.classList.toggle('ph', !chosen); };

  const [config, villagers, W] = await Promise.all([load('config').catch(() => ({})), load('villagers').catch(() => []), whoami().catch(() => ({ mode: 'none' }))]);
  const B = boardCfg(config), byKey = Object.fromEntries((villagers || []).map((v) => [v.key, v]));
  const v = W && W.villager, live = W && W.mode === 'live';
  let me = { left: B.perDay, perDay: B.perDay, maxLen: B.maxLen, gap: B.gap, wait: 0, agreed: false, banned: false, staff: demo && new URLSearchParams(location.search).get('demo-staff') === '1' };
  let posts = [], until = 0, tick = null, msgT = null;
  const seen = new Set();
  const nameOf = (p) => (p.st ? 'admin' : (byKey[p.v] || {}).display || '島の人');
  const draw = () => {
    const hide = reported();
    const list = posts.filter((p) => !hide.has(p.id)).slice(0, N).reverse(); // 古い物が上・新しい物が下
    ul.innerHTML = list.map((p, i) => {
      const op = [0.32, 0.5, 0.68, 0.84, 1][N - list.length + i];
      return `<li style="opacity:${op}"${seen.size && !seen.has(p.id) ? ' class="in"' : ''}><button type="button" data-id="${esc(p.id)}" title="過去の書きこみを見る"><b${p.st ? ' class="adm"' : ''}>${esc(nameOf(p))}</b><span>${esc(p.text)}</span></button></li>`;
    }).join('');
    for (const p of list) seen.add(p.id);
  };
  const say = (t, ms = 5000) => { clearTimeout(msgT); msgEl.textContent = t; msgEl.hidden = !t; if (t && ms) msgT = setTimeout(() => { msgEl.hidden = true; }, ms); };
  // 30 秒の待ちは「送信」のボタンに秒で出す
  const waitLeft = () => Math.max(0, Math.ceil((until - Date.now()) / 1000));
  const upBtn = () => {
    const w = waitLeft();
    btn.textContent = w > 0 ? `${w} 秒` : '送信';
    btn.disabled = w > 0;
    showChosen(!v ? 'ひとことを選ぶ' : me.banned ? '書けません' : me.left <= 0 ? 'また明日' : 'ひとことを選ぶ');
    if (w > 0 && !tick) tick = setInterval(() => { upBtn(); if (!waitLeft()) { clearInterval(tick); tick = null; } }, 1000);
  };

  // 読む
  const base = apiBase(config);
  const pull = async () => {
    if (document.hidden) return;
    try {
      if (live) { const s = await api(config, '/board/state'); posts = (s.posts || []).filter((p) => boardOk(p) && !p.hid); me = { ...me, ...(s.me || {}) }; if (me.wait) until = Date.now() + me.wait * 1000; }
      else if (base) { const r = await fetch(base + '/board/list'); if (r.ok) posts = ((await r.json()).posts || []).filter(boardOk); }
      draw(); upBtn();
    } catch (e) { /* 読めない時は前のまま */ }
  };
  if (demo) { posts = demoPosts((villagers || []).filter((x) => !x.gone && (!v || x.key !== v.key))); draw(); upBtn(); }
  else { await pull(); setInterval(pull, EVERY); }

  // 吹き出しを押す：過去 100 件までの一覧（新しい順）。1 件押すと、全文と通報・消す
  const history = (hitId) => {
    const hide = reported(), list = posts.filter((p) => !hide.has(p.id)).slice(0, B.show || 100);
    return popup(`<h2>チャット<small>最近 ${list.length} 件</small></h2>` + (list.length ? `<ul class="bfp-hist">${list.map((p) => `<li><button type="button" data-pid="${esc(p.id)}"${p.id === hitId ? ' class="hit"' : ''}><b${p.st ? ' class="adm"' : ''}>${esc(nameOf(p))}</b><span>${esc(p.text)}</span><small>${esc(postTime(p.at))}</small></button></li>`).join('')}</ul>` : '<p class="bfp-none">まだ書きこみはありません</p>'),
      [{ label: '閉じる', value: null }]);
  };
  ul.addEventListener('click', async (e) => {
    const b = e.target.closest('button[data-id]'); if (!b) return;
    const h = await history(b.dataset.id); if (!h || !h.pid) return;
    const p = posts.find((x) => x.id === h.pid); if (!p) return;
    const mine = !!v && !p.st && p.v === v.key, canDel = mine || me.staff, canRep = !!v && !mine;
    const btns = [{ label: '閉じる', value: null }];
    if (canRep) btns.unshift({ label: '通報する', value: 'rep', warn: true });
    if (canDel) btns.unshift({ label: mine ? '削除する' : '運営が削除', value: 'del', warn: true });
    const r = await popup(`<h2>${esc(nameOf(p))}<small>${esc(postTime(p.at))}</small></h2><p class="bfp-text">${esc(p.text)}</p>` +
      (!v ? '<p class="bfp-tos">通報は、村人登録後にご利用いただけます。</p>' : canRep ? '<p class="bfp-tos">ルールに反する投稿は「通報」からお知らせください。運営が確認します。</p>' : ''), btns);
    if (!r) return;
    try {
      if (!demo) await api(config, r === 'del' ? '/board/remove' : '/board/report', { id: p.id, d: p.d || '' });
      if (r === 'rep') remember(p.id);
      posts = posts.filter((x) => x.id !== p.id); draw();
      say(r === 'del' ? (demo ? '削除しました（見本のため送信していません）' : '削除しました') : (demo ? '通報しました（見本のため送信していません）' : '通報しました。運営が確認します'));
    } catch (er) { say(errText(er.code, '送信できませんでした'), 8000); }
  });

  // 送る
  const joinWord = (config && config.joinWord) || '住みたい';
  const notMine = () => popup(`<h2>投稿には村人登録が必要です</h2><p>投稿できるのは、島の村人に登録された方だけです。閲覧はどなたでもできます。</p><p>Instagram の DM で「${esc(joinWord)}」と送ると登録されます。届いた専用リンクを開くと投稿できます。</p>`,
    [{ label: '閉じる', value: null }, { label: '自分の村人', href: 'me.html' + dq, go: true }]);
  const askAgree = () => popup(`<h2>投稿前のご確認</h2><p>投稿は、島の利用者全員に公開されます。以下のルールをお守りください。</p>` +
    `<ul><li>誹謗中傷・差別的な表現・卑猥な内容・嫌がらせは禁止です。</li><li>URL・電話番号・住所・SNS など、連絡先や個人情報は投稿できません。</li><li>面会の約束、外部への誘導、宣伝・勧誘は禁止です。</li><li>通報が ${B.reportHide} 件に達した投稿は非表示になります。</li><li>ルール違反の投稿は削除し、投稿を制限することがあります。</li><li>投稿は ${B.days} 日後に自動で削除されます。</li></ul>` +
    `<ul class="bfp-num"><li>1 日 ${me.perDay} 件まで</li><li>一覧から選んで送る</li><li>連続投稿は ${me.gap} 秒あける</li></ul>` +
    `<p class="bfp-tos"><a href="tos.html${dq}" target="_blank" rel="noopener">利用規約</a>とルールに同意のうえ、投稿してください。</p>`,
    [{ label: 'やめる', value: false }, { label: '同意して送る', value: true, go: true }]);
  // ひとことを選ぶ（決まった言葉の一覧。押すと選んだ言葉が「送信」の横に出る）
  pickBtn.addEventListener('click', async () => {
    if (!v) { await notMine(); return; }
    const words = boardWords();
    const r = await popup(`<h2>ひとことを選ぶ</h2><ul class="bfp-words">${words.map((w) => `<li><button type="button" data-w="${esc(w)}"${w === chosen ? ' class="on"' : ''}>${esc(w)}</button></li>`).join('')}</ul>`, [{ label: '閉じる', value: null }]);
    if (r && r.w && words.includes(r.w)) { chosen = r.w; showChosen(); }
  });
  let busy = false;
  f.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (busy) return;
    if (!v) { await notMine(); return; }
    if (!chosen) { pickBtn.click(); return; }
    const c = checkPost(chosen, config);
    if (!c.ok) { say(c.error === 'empty' ? '' : errText(c.error, '投稿できませんでした')); return; }
    if (me.banned) { say(ERR.banned); return; }
    if (me.left <= 0) { say(ERR.limit); return; }
    if (waitLeft() > 0) { say(ERR.wait); return; }
    if (!devAgreed()) {
      if (!(await askAgree())) { say('投稿を取りやめました'); return; }
      setDevAgreed(true);
    }
    busy = true; btn.disabled = true; say('送信中…', 0);
    try {
      if (!demo && !me.agreed) { await api(config, '/mail/agree', { version: TERMS_VERSION }); me.agreed = true; }
      let p;
      if (demo) { p = { id: 'd' + Date.now(), v: v.key, text: c.text, at: new Date().toISOString() }; me.left--; say('見本のため送信していません'); }
      else { const r = await api(config, '/board/post', { text: c.text }); p = r.post; me.left = r.left; say('投稿しました'); }
      posts.unshift(p); draw(); until = Date.now() + me.gap * 1000; chosen = ''; showChosen();
    } catch (er) {
      if (er.code === 'terms') { setDevAgreed(false); me.agreed = false; }
      if (er.code === 'banned') me.banned = true;
      if (er.code === 'limit') me.left = 0;
      if (er.code === 'wait' && er.body && er.body.wait) until = Date.now() + er.body.wait * 1000;
      say(errText(er.code, '投稿できませんでした：' + er.message), 8000);
    }
    busy = false; upBtn();
  });
}

mountBoardFeed().catch((e) => console.warn('掲示板のチャット', e));

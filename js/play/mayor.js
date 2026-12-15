// 村長の投票（遊ぶ →「村長の投票」。12/15 本人）：立候補者から 1 人えらんで投票する
//   数えるのは受け口の /play/mayor だけ（D1。1 人 1 票・期間中は入れ直せる）。票数・順位・だれがだれに入れたかは、この画面にも公開のファイルにも出さない
//   決まりは config.mayorVote（on・from・to・cands＝村人 key・winner）。on が false の間は管理者だけ（main.js がタイルを出さない）
//   見本（W.mode === 'demo'）は受け口につながず、この画面の中だけで動く（保存しません）
import { esc } from '../common.js';
import { icon } from '../icons.js';
import { atName, faceEl, api } from '../mine.js';

const CSS = `.pmayor{display:flex;flex-direction:column;gap:10px;box-sizing:border-box}
.pmayor[hidden]{display:none}
.pmayor .mvt-h{display:flex;align-items:center;gap:8px;margin:0;font-size:min(18px,4.6vw);white-space:nowrap}
.pmayor .mvt-h>svg{flex:none;color:#c8902a}
.pmayor .mvt-h>span{flex:1;min-width:0}
.pmayor .mvt-when{flex:none;font-size:min(13px,3.3vw);font-weight:800;color:#8a6a2a;background:#fff3cc;border:1px solid #ecd9a6;border-radius:999px;padding:3px 10px;white-space:nowrap}
.pmayor .mvt-note{margin:0;display:flex;flex-direction:column;gap:2px;font-size:min(13px,3.3vw);font-weight:700;color:#8a7a66}
.pmayor .mvt-note>span{white-space:nowrap}
.pmayor .mvt-win{display:flex;align-items:center;gap:8px;padding:8px 12px;border:2px solid #e8b020;border-radius:14px;background:linear-gradient(150deg,#fff3cc,#fffaf0 65%);font-weight:800;white-space:nowrap;font-size:min(15px,3.8vw)}
.pmayor .mvt-win>svg{flex:none;color:#c8902a}
.pmayor .mvt-grid{flex:1;display:grid;grid-template-columns:repeat(3,minmax(0,1fr));grid-auto-rows:minmax(96px,1fr);gap:8px;min-height:0}
.pmayor .mvt-c{position:relative;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:6px;min-width:0;padding:8px 2px;border:2px solid #e6d8c0;border-radius:14px;background:#fffaf0;font:inherit;color:#3a2e22;cursor:pointer;box-shadow:0 3px 0 #ecd9a6}
.pmayor .mvt-c canvas{width:min(52px,12vw);height:min(52px,12vw);border-radius:8px;box-shadow:0 2px 0 rgba(0,0,0,.18)}
.pmayor .mvt-c b{max-width:100%;font-size:min(13px,2.75vw);font-weight:800;white-space:nowrap}
.pmayor .mvt-c.on{border-color:#e8b020;background:linear-gradient(150deg,#fff3cc,#fffaf0 70%);box-shadow:0 3px 0 #e8b020}
.pmayor .mvt-c .mvt-tag{position:absolute;top:4px;right:4px;display:grid;place-items:center;width:22px;height:22px;border-radius:50%;background:#e8b020;color:#fff}
.pmayor .mvt-c .mvt-crown{position:absolute;top:4px;left:4px;font-size:11px;font-weight:800;color:#fff;background:#c8902a;border-radius:999px;padding:1px 6px;white-space:nowrap}
@media (min-width:700px){.pmayor .mvt-grid{grid-auto-rows:minmax(64px,1fr)}.pmayor .mvt-c{flex-direction:row;gap:12px}.pmayor .mvt-c canvas{width:44px;height:44px}.pmayor .mvt-c b{font-size:15px}}
.pmayor .mvt-c:disabled{cursor:default;opacity:.85}
.pmayor .mvt-foot{display:flex;flex-direction:column;gap:6px}
.pmayor .mvt-msg{margin:0;min-height:1.4em;text-align:center;font-weight:800;font-size:min(14px,3.6vw);white-space:nowrap;color:#5a4a36}
.pmayor .mvt-msg.err{color:#b4442a}
.pmayor .mvt-go{display:flex;align-items:center;justify-content:center;gap:8px;width:100%;min-height:48px;border:0;border-radius:14px;background:#e8a020;color:#fff;font:inherit;font-weight:800;font-size:min(16px,4vw);white-space:nowrap;cursor:pointer;box-shadow:0 3px 0 #b97a12}
.pmayor .mvt-go:disabled{background:#d8ccb8;box-shadow:0 3px 0 #bfb29c;cursor:default}`;

const md = (d) => { const m = /^\d{4}-(\d{2})-(\d{2})$/.exec(d || ''); return m ? `${+m[1]}/${+m[2]}` : ''; };
const mayorCfgOf = (config) => (config && config.mayorVote) || {};

// 当選者の村人 key（config.mayorVote.winner）。名前の横の「村長」に使う
export const mayorKey = (config) => { const w = mayorCfgOf(config).winner; return typeof w === 'string' && w ? w : null; };

export function makeMayor({ root, config, W, villagers }) {
  if (!document.getElementById('pmayor-css')) { const st = document.createElement('style'); st.id = 'pmayor-css'; st.textContent = CSS; document.head.append(st); }
  const C = mayorCfgOf(config), byKey = new Map((villagers || []).map((x) => [x.key, x]));
  const demo = W.mode === 'demo';
  let S = null, pick = null, msg = '', err = false, busy = false;
  const demoState = { open: true, test: true, from: C.from, to: C.to, cands: (C.cands || []).filter((k) => byKey.has(k)), mine: null, winner: mayorKey(config) };
  const net = (body) => (demo ? Promise.resolve(body ? Object.assign(demoState, { mine: body.c }) : demoState).then((s) => ({ ...s })) : api(config, '/play/mayor', body));
  const nameOf = (k) => atName(byKey.get(k)) || k;
  // スマホでは画面の高さいっぱい（下に余白を作らない）
  const fit = () => { if (root.hidden) return; const top = root.getBoundingClientRect().top + scrollY; root.style.minHeight = `max(420px, calc(100dvh - ${Math.round(top) + 12}px))`; };
  addEventListener('resize', fit);

  function render() {
    if (!S) { root.innerHTML = '<p class="mvt-msg">読み込み中…</p>'; return; }
    const win = S.winner && byKey.get(S.winner);
    const when = `${md(S.from)}〜${md(S.to)}`;
    const head = `<h2 class="mvt-h">${icon('vote', { size: 22 })}<span>村長の投票${S.test ? '（ためし）' : ''}</span><em class="mvt-when">${esc(when)}</em></h2>`;
    const note = win ? '' : '<p class="mvt-note"><span>1 人 1 票。期間中は入れ直せます</span><span>だれがだれに入れたかは見えません</span></p>';
    const banner = win ? `<div class="mvt-win">${icon('crown', { size: 22 })}<span>村長は ${esc(atName(win))}</span></div>` : '';
    root.innerHTML = head + note + banner + '<div class="mvt-grid" role="radiogroup" aria-label="立候補者"></div><div class="mvt-foot"><p class="mvt-msg" aria-live="polite"></p><button type="button" class="mvt-go"></button></div>';
    const grid = root.querySelector('.mvt-grid');
    for (const k of S.cands) {
      const vv = byKey.get(k); if (!vv) continue;
      const b = document.createElement('button'); b.type = 'button'; b.className = 'mvt-c' + (k === pick ? ' on' : ''); b.dataset.k = k;
      b.setAttribute('role', 'radio'); b.setAttribute('aria-checked', k === pick ? 'true' : 'false'); b.disabled = !S.open || !!win;
      b.append(faceEl(vv, 52));
      const nm = document.createElement('b'); nm.textContent = vv.display || vv.name || k; b.append(nm); // 札の中は @ なし（せまいスマホでも 1 行に収める）
      if (k === S.mine) { const t = document.createElement('span'); t.className = 'mvt-tag'; t.title = '投票ずみ'; t.innerHTML = icon('check', { size: 14 }); b.append(t); }
      if (win && k === S.winner) { const t = document.createElement('span'); t.className = 'mvt-crown'; t.textContent = '村長'; b.append(t); }
      grid.append(b);
    }
    const go = root.querySelector('.mvt-go'), m = root.querySelector('.mvt-msg');
    const state = win ? '投票は終わりました' : !S.open ? (S.soon ? `投票は ${md(S.from)} から` : '投票は終わりました') : !pick ? '投票する人をえらんでね' : pick === S.mine ? 'この人に投票ずみ' : 'この人に投票する';
    go.innerHTML = `${icon('vote', { size: 20 })}<span>${esc(state)}</span>`;
    go.disabled = busy || !!win || !S.open || !pick || pick === S.mine;
    const def = win ? '' : S.mine ? `${nameOf(S.mine)} に投票ずみ` : S.open ? 'まだ投票していません' : '';
    m.textContent = msg || def; m.classList.toggle('err', err);
    fit();
  }
  root.addEventListener('click', (e) => {
    const c = e.target.closest('.mvt-c');
    if (c && !c.disabled) { pick = c.dataset.k; msg = ''; err = false; render(); return; }
    if (e.target.closest('.mvt-go') && pick && !busy) vote(pick);
  });
  async function vote(k) {
    busy = true; msg = '送っています…'; err = false; render();
    try { S = await net({ c: k }); msg = `${nameOf(k)} に投票しました`; }
    catch (e) { err = true; msg = e.code === 'closed' ? '投票の期間ではありません' : e.code === 'bad cand' ? 'その人には投票できません' : '送れませんでした。もう一度どうぞ'; if (e.body && e.body.cands) S = e.body; }
    busy = false; render();
  }
  async function refresh() {
    render(); fit();
    try { S = await net(); if (!pick && S.mine) pick = S.mine; msg = ''; err = false; }
    catch (e) { S = S || { ...demoState, open: false, mine: null }; err = true; msg = e.code === 'forbidden' ? 'まだ準備中です' : '読み込めませんでした'; }
    render();
  }
  return { refresh, get state() { return S; } };
}

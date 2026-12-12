// 遊ぶ（play.html）の「トレード」：掲示板に「出す物 → ほしい物」を出す・受ける・取り下げる。相手を指名することもできる。
//   出した物（受ける人はほしい物）は、押した時から島があずかる（持ち物から減って見える。二重に使えない）。
//   本当に入れかわるのは次の夜 0 時の更新（tools/market.js）。同じ募集に 2 人来たら、押した時刻が早い人。
//   決まりは js/workshop.js の「トレード」（受け口の /play/trade と同じ）。掲示板は data/market.json（毎朝の更新が書く）。
//   島コイン（coin）は、品と数の作りでは物と同じに扱える。今はだれも持っていないので、えらぶ欄には出さない。
//   画面：上に「出す → 島があずかる → 夜 0 時に交換」の流れ。しきり（掲示板・申し込み・出す）。
//   募集は「もらえる物 ⇄ わたす物」を、アイコン ×数 の大きなタイルで左右に並べる（見る人から見た向き）。
//   出す時は、持ち物の一覧（種類ごと：アイコン・名前・持っている数）から選んで、− ＋ で数を決める
//   ex（管理者だけ・config.market.ex）の時は、いちばん上に「マーケット」「掲示板」の 2 つのタブ。マーケットは js/play/market.js（ex: 1 の募集。掲示板には出さない）
import { esc } from '../common.js';
import { icon } from '../icons.js';
import { mkCfg, mkItemOk, mkName, invCounts, wsTool, MK_COIN } from '../workshop.js';
import { makeMarket } from './market.js';

const CSS = `
.tx-hero{position:relative;margin:2px 0 10px;padding:12px 12px 10px;border-radius:16px;background:linear-gradient(135deg,#f6a64a 0%,#e2772e 55%,#b9551f 100%);color:#fff;box-shadow:inset 0 -4px 0 rgba(0,0,0,.14),0 3px 0 rgba(120,60,20,.18);overflow:hidden}
.tx-hero::after{content:"";position:absolute;right:-24px;top:-30px;width:120px;height:120px;border-radius:50%;background:rgba(255,255,255,.12)}
.tx-hero h2{display:flex;align-items:center;gap:8px;margin:0;font-size:20px;white-space:nowrap;color:#fff}
.tx-hero h2 small{margin-left:auto;font-size:12px;font-weight:800;background:rgba(255,255,255,.22);padding:3px 9px;border-radius:999px;position:relative;z-index:1}
.tx-flow{display:grid;grid-template-columns:1fr auto 1fr auto 1fr;align-items:center;gap:4px;margin-top:10px;position:relative;z-index:1}
.tx-step{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:2px;min-width:0;height:46px;padding:0 4px;border-radius:10px;background:rgba(255,255,255,.95);color:#8a4a1c;font-size:11.5px;font-weight:800;white-space:nowrap}
.tx-step span{overflow:hidden;text-overflow:ellipsis;min-width:0}.tx-step svg{flex:none}
.tx-ar{color:#fff;opacity:.9;display:grid;place-items:center}
.tx-segs{display:grid;grid-template-columns:repeat(3,1fr);gap:4px;padding:4px;margin:0 0 10px;border-radius:14px;background:#efe3cf}
.tx-seg{position:relative;height:40px;border:0;border-radius:10px;background:transparent;color:#7a5a3a;font:inherit;font-size:14px;font-weight:800;white-space:nowrap;cursor:pointer;display:flex;align-items:center;justify-content:center;gap:5px}
.tx-seg.on{background:#fff;color:#c2611f;box-shadow:0 2px 0 rgba(120,80,40,.15)}
.tx-seg i{font-style:normal;min-width:18px;height:18px;padding:0 5px;border-radius:9px;background:#e2772e;color:#fff;font-size:11px;line-height:18px}
.tx-card{border:2px solid #eadcc6;border-radius:16px;background:#fff;padding:10px;margin:0 0 10px;box-shadow:0 3px 0 #efe3cf}
.tx-card.forme{border-color:#e2772e;background:#fff8ef}.tx-card.wait{border-style:dashed;background:#fffdf8}
.tx-who{display:flex;align-items:center;gap:6px;min-width:0;white-space:nowrap;font-size:14px;margin-bottom:8px}
.tx-av{flex:none;width:26px;height:26px;border-radius:50%;display:grid;place-items:center;background:#f2e4cf;color:#8a5a2a;font-size:13px;font-weight:900}
.tx-who b{overflow:hidden;text-overflow:ellipsis;min-width:0}
.tx-who .to{overflow:hidden;text-overflow:ellipsis;min-width:0;font-size:12px;color:#c2611f;font-weight:800}
.tx-who small{margin-left:auto;flex:none;font-size:12px;color:#8a7a66;display:flex;align-items:center;gap:3px}
.tx-deal{display:grid;grid-template-columns:minmax(0,1fr) 34px minmax(0,1fr);align-items:stretch;gap:6px}
.tx-side{min-width:0;border-radius:12px;padding:6px 6px 8px;background:#eef6e6;border:2px solid #d4e8c2}
.tx-side.give{background:#fff1e2;border-color:#f3d2ad}
.tx-side h4{margin:0 0 6px;font-size:12px;font-weight:900;color:#4f7a35;white-space:nowrap;text-align:center}
.tx-side.give h4{color:#b5591a}
.tx-tiles{display:flex;flex-wrap:wrap;justify-content:center;gap:8px 4px}
.tx-tile{position:relative;width:52px;display:flex;flex-direction:column;align-items:center;gap:8px;min-width:0}
.tx-ic{position:relative;width:46px;height:46px;border-radius:12px;background:#fff;display:grid;place-items:center;box-shadow:inset 0 -3px 0 rgba(0,0,0,.07),0 1px 0 rgba(0,0,0,.06)}
.tx-ic img{width:32px;height:32px;image-rendering:pixelated}
.tx-ic b{position:absolute;right:-6px;bottom:-5px;min-width:22px;height:20px;padding:0 5px;border-radius:10px;background:#3b2a1a;color:#fff;font-size:12px;line-height:20px;text-align:center;white-space:nowrap}
.tx-tn{max-width:56px;font-size:11px;font-weight:700;color:#5a4632;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.tx-mid{display:grid;place-items:center}
.tx-mid span{width:34px;height:34px;border-radius:50%;background:#e2772e;color:#fff;display:grid;place-items:center;box-shadow:0 2px 0 #b9551f}
.tx-act{display:flex;align-items:center;gap:8px;margin-top:10px}
.tx-act .tx-st span{overflow:hidden;text-overflow:ellipsis;min-width:0}
.tx-act .tx-st{flex:1;min-width:0;font-size:12px;color:#8a7a66;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;display:flex;align-items:center;gap:4px}
.tx-btn{flex:none;height:44px;padding:0 16px;border:0;border-radius:12px;background:#f08a2a;color:#fff;font:inherit;font-size:15px;font-weight:900;display:inline-flex;align-items:center;justify-content:center;gap:6px;white-space:nowrap;cursor:pointer;box-shadow:inset 0 -4px 0 rgba(0,0,0,.16)}
.tx-btn.wide{width:100%}.tx-btn.sub{background:#efe3cf;color:#7a5a3a}.tx-btn:disabled{background:#e4ddd0;color:#9a8a76;cursor:default}
.tx-empty{display:grid;justify-items:center;gap:8px;padding:22px 10px;border:2px dashed #eadcc6;border-radius:16px;background:#fffdf8;text-align:center}
.tx-empty .big{width:64px;height:64px;border-radius:50%;background:#fff1e2;color:#e2772e;display:grid;place-items:center}
.tx-empty p{margin:0;font-size:13px;color:#8a7a66;white-space:nowrap}
.tx-empty b{font-size:15px;white-space:nowrap}
.tx-hint{margin:0 0 8px;font-size:12px;color:#8a7a66;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.tx-msg{margin:0 0 8px;padding:8px 10px;border-radius:10px;background:#eef6e6;color:#3f6a2a;font-size:13px;font-weight:800;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.tx-msg.err{background:#fdeceb;color:#b8452a}
.tx-form .tx-side{padding-bottom:6px}
.tx-sel{display:flex;flex-direction:column;align-items:center;gap:4px}
.tx-step2{display:flex;align-items:center;gap:2px}
.tx-step2 button{width:26px;height:26px;border:0;border-radius:8px;background:#fff;color:#7a5a3a;font:inherit;font-size:16px;font-weight:900;line-height:1;cursor:pointer;box-shadow:inset 0 -2px 0 rgba(0,0,0,.08);display:grid;place-items:center;padding:0}
.tx-add{width:46px;height:46px;border:2px dashed #d9c3a2;border-radius:12px;background:transparent;color:#b08a5a;display:grid;place-items:center;cursor:pointer;padding:0}
.tx-add.on{border-style:solid;border-color:#e2772e;color:#e2772e;background:#fff}
.tx-pick{margin:8px 0 0;border:2px solid #eadcc6;border-radius:14px;background:#fffdf8;overflow:hidden}
.tx-pick-h{display:flex;align-items:center;gap:6px;padding:8px 10px;background:#f6ecdc;font-size:13px;font-weight:900;color:#7a5a3a;white-space:nowrap}
.tx-pick-h button{margin-left:auto;border:0;background:transparent;color:#7a5a3a;cursor:pointer;display:grid;place-items:center;width:30px;height:30px;padding:0}
.tx-cats{display:flex;gap:6px;padding:8px 10px 0;overflow-x:auto}
.tx-cat{flex:none;height:30px;padding:0 12px;border:2px solid #eadcc6;border-radius:999px;background:#fff;font:inherit;font-size:12px;font-weight:800;color:#6a5236;white-space:nowrap;cursor:pointer}
.tx-cat.on{background:#7a4a24;border-color:#7a4a24;color:#fff}
.tx-q{display:flex;align-items:center;gap:6px;margin:8px 10px 0;padding:0 10px;height:38px;border:2px solid #eadcc6;border-radius:10px;background:#fff;color:#9a8a76}
.tx-q input{flex:1;min-width:0;border:0;outline:0;font:inherit;font-size:14px;background:transparent}
.tx-list{list-style:none;margin:0;padding:6px 6px 8px;max-height:300px;overflow-y:auto}
.tx-list li{display:flex;align-items:center;gap:8px;min-height:44px;padding:0 6px;border-radius:10px;cursor:pointer;white-space:nowrap}
.tx-list li:hover{background:#f6ecdc}.tx-list li.on{background:#fff1e2}
.tx-list li img{width:28px;height:28px;image-rendering:pixelated;flex:none}
.tx-list li span{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;font-size:14px;font-weight:700}
.tx-list li small{flex:none;font-size:12px;color:#8a7a66}
.tx-list li i{flex:none;width:22px;height:22px;border-radius:50%;border:2px solid #d9c3a2;display:grid;place-items:center;color:#fff;font-style:normal}
.tx-list li.on i{background:#e2772e;border-color:#e2772e}
.tx-list .none{justify-content:center;color:#8a7a66;font-size:13px;cursor:default}
.tx-opt{display:flex;align-items:center;gap:10px;margin:10px 0 0;padding:10px;border-radius:12px;background:#f6ecdc;white-space:nowrap;font-weight:800;font-size:14px;cursor:pointer}
.tx-sw{flex:none;position:relative;width:42px;height:24px;border-radius:12px;background:#d9c3a2;transition:background .15s}
.tx-sw::after{content:"";position:absolute;left:3px;top:3px;width:18px;height:18px;border-radius:50%;background:#fff;transition:left .15s}
.tx-opt.on .tx-sw{background:#e2772e}.tx-opt.on .tx-sw::after{left:21px}
.tx-opt small{margin-left:auto;font-size:12px;color:#8a7a66;font-weight:700;overflow:hidden;text-overflow:ellipsis;min-width:0}
.tx-hits{display:flex;flex-wrap:wrap;gap:6px;margin-top:6px}
.tx-hit{height:34px;padding:0 12px;border:2px solid #eadcc6;border-radius:999px;background:#fff;font:inherit;font-size:13px;font-weight:800;white-space:nowrap;cursor:pointer;max-width:100%;overflow:hidden;text-overflow:ellipsis}
.tx-hit.on{border-color:#e2772e;color:#c2611f}
.tx-go{margin-top:12px}
.tx-foot{margin:12px 0 0;font-size:12px;color:#8a7a66;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
main.playpage:has(> .ptrade:not([hidden])){padding-bottom:12px}
@media (max-width:370px){.tx-step{font-size:11px}.tx-seg{font-size:13px}.tx-tile{width:47px}.tx-tiles{gap:8px 3px}.tx-side{padding:6px 4px 8px}}
`;
function addCss() { if (document.getElementById('tx-css')) return; const s = document.createElement('style'); s.id = 'tx-css'; s.textContent = CSS; document.head.append(s); }

export function makeTrade({ root, store, config, market, villagers, me, day, guest, mode, ex = false }) {
  const K = mkCfg(config), items = config.items || {};
  const names = new Map((villagers || []).map((v) => [v.key, v.display]));
  const nameOf = (k) => names.get(k) || '村人';
  // 見本（?demo-me=1）で掲示板が空の時は、見本の募集を並べる（この端末の中だけ）
  if (mode === 'demo' && !(market && market.posts && market.posts.length)) {
    const o = (villagers || []).filter((x) => !me || x.key !== me.key).slice(0, 3).map((x) => x.key);
    if (o.length >= 2) market = { posts: [
      { id: 'demoA1', by: o[0], to: me ? me.key : null, give: [['iron', 4]], want: [['fish_aji', 3]], day, until: day + 2 },
      { id: 'demoA2', by: o[1], to: null, give: [['diamond', 1]], want: [['gold', 3], ['log', 10]], day, until: day + 3 },
      { id: 'demoA3', by: o[o.length - 1], to: o[0], give: [['berry', 9]], want: [['cobble', 12]], day, until: day + 1 },
    ] };
  }
  if (ex && !market) market = { posts: [] };
  const allPosts = () => (market && Array.isArray(market.posts) ? market.posts : []);
  const board = () => allPosts().filter((p) => p && !p.ex); // マーケット（ex: 1）の注文は掲示板に出さない
  const S = { shop: null, give: [], want: [], pick: false, to: null, q: '', msg: '', err: '', busy: false, tab: 'board', open: null, cat: 'all', wq: '', mode: ex ? 'ex' : 'board' };
  const img = (it, s = 32) => (it === MK_COIN ? icon('gem', { size: s }) : `<img class="pixel" src="icons/${esc(it)}.png" alt="" width="${s}" height="${s}">`);
  const tradeables = Object.keys(items).filter((it) => mkItemOk(config, it)).sort((a, b) => (items[a].name || a).localeCompare(items[b].name || b, 'ja'));
  const pend = () => ((S.shop && S.shop.ops) || []).filter((o) => o && ['mpost', 'mtake', 'mcancel'].includes(o.t) && o.ok !== false && !o.ex);
  const lead = (p) => Math.max(0, (p.until || 0) - (day || 0));
  const canUse = !guest && me && ((me.joinedDay || 0) + K.fromDay - 1 <= (day || 0) || mode === 'demo');
  const have = () => invCounts((S.shop && S.shop.inv) || []);
  const catOf = (k) => (/^fish_/.test(k) ? 'fish' : /^care_/.test(k) || (items[k] && items[k].value) ? 'food' : 'mat');
  const CATS = [['all', 'ぜんぶ'], ['fish', '魚'], ['food', '食べ物'], ['mat', '材料']];

  async function refresh() {
    if (!guest) { try { S.shop = await store.shop(); } catch (e) { S.err = e.message || '読みこめませんでした'; } }
    render();
  }

  // 品のタイル：アイコン（大）・×数・名前
  const tile = ([it, n]) => `<div class="tx-tile" title="${esc(mkName(config, it))} ×${n}"><span class="tx-ic">${img(it)}<b>×${n}</b></span><span class="tx-tn">${esc(mkName(config, it))}</span></div>`;
  // 左右の 2 つ：左がもらう物（緑）・右がわたす物（だいだい）・まん中に入れかわりの矢印
  const deal = (get, giveL, getT, giveT) => `<div class="tx-deal"><div class="tx-side get"><h4>${getT}</h4><div class="tx-tiles">${get.map(tile).join('')}</div></div>` +
    `<div class="tx-mid"><span>${icon('arrow-left-right', { size: 18 })}</span></div>` +
    `<div class="tx-side give"><h4>${giveT}</h4><div class="tx-tiles">${giveL.map(tile).join('')}</div></div></div>`;
  const av = (k) => `<span class="tx-av">${esc(String(nameOf(k)).replace(/^[@_]+/, '').slice(0, 1).toUpperCase() || '?')}</span>`;

  function postCard(p) {
    const P = pend(), mine = !guest && me && p.by === me.key;
    const took = P.some((o) => o.t === 'mtake' && o.pid === p.id), cancel = P.some((o) => o.t === 'mcancel' && o.pid === p.id);
    const forMe = !guest && me && p.to === me.key;
    let st = '', btn = '';
    if (mine) { if (cancel) st = `${icon('clock', { size: 14 })}<span>取り下げ中（朝に返る）</span>`; else { st = '<span>自分の募集</span>'; btn = `<button type="button" class="tx-btn sub tr-cancel" data-pid="${esc(p.id)}">${icon('x', { size: 16 })}<span>取り下げ</span></button>`; } }
    else if (took) st = `${icon('check', { size: 14 })}<span>交換を押した（夜 0 時に決まる）</span>`;
    else if (p.to && !forMe) st = `<span>${esc(nameOf(p.to))}さんへの指名</span>`;
    else if (!guest && canUse) { st = '<span>押すと島があずかる</span>'; btn = `<button type="button" class="tx-btn tr-take" data-pid="${esc(p.id)}">${icon('arrow-left-right', { size: 18 })}<span>交換する</span></button>`; }
    const who = `<div class="tx-who">${av(p.by)}<b>${esc(nameOf(p.by))}</b>${p.to ? `<span class="to">${forMe ? '→ あなたへ' : '指名つき'}</span>` : ''}<small>${icon('clock', { size: 13 })}あと ${lead(p)} 日</small></div>`;
    // 見る人から見た向き：人の募集は「もらえる＝相手が出す物」「わたす＝相手がほしい物」。自分の募集は逆
    const body = mine ? deal(p.want, p.give, 'もらう', 'わたす') : deal(p.give, p.want, 'もらえる', 'わたす');
    return `<div class="tx-card${forMe ? ' forme' : ''}">${who}${body}${st || btn ? `<div class="tx-act"><span class="tx-st">${st}</span>${btn}</div>` : ''}</div>`;
  }

  function empty(ic, title, sub, go) {
    return `<div class="tx-empty"><span class="big">${icon(ic, { size: 30 })}</span><b>${title}</b><p>${sub}</p>${go ? `<button type="button" class="tx-btn tx-to-post">${icon('plus', { size: 18 })}<span>${go}</span></button>` : ''}</div>`;
  }

  // 出す：左右の 2 つに選んだ物のタイル（− ＋）と「＋」。＋ を押すと下に一覧
  function selTile(kind, i, [it, n], max) {
    return `<div class="tx-sel"><div class="tx-tile"><span class="tx-ic">${img(it)}<b>×${n}</b></span><span class="tx-tn">${esc(mkName(config, it))}</span></div>` +
      `<span class="tx-step2"><button type="button" class="tx-dn" data-k="${kind}" data-i="${i}" aria-label="へらす">${n <= 1 ? icon('x', { size: 14 }) : '−'}</button><button type="button" class="tx-up" data-k="${kind}" data-i="${i}" aria-label="ふやす"${n >= max ? ' disabled' : ''}>＋</button></span></div>`;
  }
  function formView() {
    const H = have();
    const maxOf = (kind, it) => (kind === 'give' ? Math.min(K.maxN, H[it] || 0) : K.maxN);
    const side = (kind, title) => `<div class="tx-side ${kind === 'give' ? 'give' : 'get'}"><h4>${title}</h4><div class="tx-tiles">${S[kind].map((x, i) => selTile(kind, i, x, maxOf(kind, x[0]))).join('')}` +
      (S[kind].length < K.kinds ? `<div class="tx-sel"><button type="button" class="tx-add${S.open === kind ? ' on' : ''}" data-k="${kind}" aria-label="品をえらぶ">${icon('plus', { size: 22 })}</button><span class="tx-tn">${S[kind].length ? '足す' : 'えらぶ'}</span></div>` : '') + '</div></div>';
    let h = `<div class="tx-form"><p class="tx-hint">わたす物は島があずかり、夜 0 時に入れかわります</p>` +
      `<div class="tx-deal">${side('want', 'ほしい物')}<div class="tx-mid"><span>${icon('arrow-left-right', { size: 18 })}</span></div>${side('give', 'わたす物')}</div>`;
    if (S.open) {
      const chosen = new Set(S[S.open].map(([k]) => k));
      let rows;
      if (S.open === 'give') rows = Object.entries(H).filter(([k, n]) => n > 0 && !wsTool(k) && mkItemOk(config, k)).sort((a, b) => b[1] - a[1]).map(([k, n]) => [k, `${n} 個`]);
      else rows = tradeables.filter((k) => (S.cat === 'all' || catOf(k) === S.cat) && (!S.wq || mkName(config, k).includes(S.wq))).map((k) => [k, H[k] ? `${H[k]} 個` : '']);
      h += `<div class="tx-pick"><div class="tx-pick-h">${icon(S.open === 'give' ? 'backpack' : 'search', { size: 16 })}<span>${S.open === 'give' ? '持ち物からえらぶ' : 'ほしい物をえらぶ'}</span><button type="button" class="tx-close" aria-label="とじる">${icon('x', { size: 18 })}</button></div>` +
        (S.open === 'want' ? `<div class="tx-cats">${CATS.map(([k, t]) => `<button type="button" class="tx-cat${S.cat === k ? ' on' : ''}" data-cat="${k}">${t}</button>`).join('')}</div><label class="tx-q">${icon('search', { size: 16 })}<input type="search" class="tx-wq" placeholder="名前でさがす" value="${esc(S.wq)}" aria-label="名前でさがす"></label>` : '') +
        `<ul class="tx-list">${rows.length ? rows.map(([k, sub]) => `<li class="${chosen.has(k) ? 'on' : ''}" data-it="${esc(k)}">${img(k, 28)}<span>${esc(mkName(config, k))}</span>${sub ? `<small>${sub}</small>` : ''}<i>${chosen.has(k) ? icon('check', { size: 14 }) : ''}</i></li>`).join('') : `<li class="none">${S.open === 'give' ? '出せる持ち物がありません' : '見つかりません'}</li>`}</ul></div>`;
    }
    const hits = S.q ? (villagers || []).filter((v) => v.key !== me.key && v.joinedDay <= day && String(v.display || '').toLowerCase().includes(S.q.toLowerCase())).slice(0, 6) : [];
    h += `<div class="tx-opt tr-pk${S.pick ? ' on' : ''}" role="switch" aria-checked="${S.pick}" tabindex="0"><span class="tx-sw"></span><span>相手を指名する</span><small>${S.pick && S.to ? esc(nameOf(S.to)) + 'さん' : 'だれでも受けられる'}</small></div>`;
    if (S.pick) h += S.to ? `<div class="tx-hits"><button type="button" class="tx-hit on tr-unpick">${esc(nameOf(S.to))}さん ・ えらびなおす</button></div>`
      : `<label class="tx-q" style="margin:8px 0 0">${icon('search', { size: 16 })}<input type="search" class="tr-q" placeholder="村人の名前でさがす" value="${esc(S.q)}" aria-label="村人をさがす"></label><div class="tx-hits">${hits.map((v) => `<button type="button" class="tx-hit tr-hit" data-k="${esc(v.key)}">${esc(v.display)}</button>`).join('') || (S.q ? '<span class="tx-hint">見つかりません</span>' : '')}</div>`;
    const ready = S.give.length && S.want.length && (!S.pick || S.to);
    h += `<button type="button" class="tx-btn wide tx-go tr-post-go"${S.busy || !ready ? ' disabled' : ''}>${icon('send', { size: 18 })}<span>掲示板に出す</span></button></div>`;
    return h;
  }

  const fit = () => { root.style.minHeight = ''; const want = innerHeight - 20 - (root.getBoundingClientRect().top + scrollY); if (root.offsetHeight < want) root.style.minHeight = `${Math.floor(want)}px`; }; // スマホは高さいっぱい
  const mk = ex ? makeMarket({ config, market, villagers, me, day, guest, mode, canUse, getShop: () => S.shop, send: (b, ok) => send(b, ok), rerender: () => render() }) : null;
  // いちばん上の 2 つのタブ（マーケットの品物のページでは隠す。左上は「もどる」）
  const modes = () => (ex && !(S.mode === 'ex' && mk.inItem()) ? `<div class="mx-modes" role="tablist"><button type="button" class="mx-mode${S.mode === 'ex' ? ' on' : ''}" data-mode="ex" role="tab">${icon('trending-up', { size: 18 })}<span>マーケット</span></button><button type="button" class="mx-mode${S.mode === 'board' ? ' on' : ''}" data-mode="board" role="tab">${icon('scroll-text', { size: 18 })}<span>掲示板</span></button></div>` : '');
  function wireModes() { root.querySelectorAll('[data-mode]').forEach((b) => b.addEventListener('click', () => { S.mode = b.dataset.mode; S.msg = ''; S.err = ''; render(); })); }
  function render() {
    addCss();
    if (ex && S.mode === 'ex') {
      let h = modes();
      if (S.msg) h += `<p class="tx-msg" role="status">${esc(S.msg)}</p>`;
      if (S.err) h += `<p class="tx-msg err">${esc(S.err)}</p>`;
      root.innerHTML = h + mk.html(); fit(); mk.wire(root); wireModes();
      return;
    }
    const P = pend(), all = board();
    const mineOpen = me ? all.filter((p) => p.by === me.key).length + P.filter((o) => o.t === 'mpost').length : 0;
    const toMe = me ? all.filter((p) => p.to === me.key) : [];
    if (S.tab === 'ask' && !toMe.length) S.tab = 'board';
    let h = modes() + `<div class="tx-hero"><h2>${icon('arrow-left-right', { size: 22 })}<span>トレード</span>${guest ? '' : `<small>あと ${Math.max(0, K.open - mineOpen)} 件出せる</small>`}</h2>` +
      `<div class="tx-flow"><span class="tx-step">${icon('send', { size: 14 })}<span>出す・押す</span></span><span class="tx-ar">${icon('chevron-right', { size: 16 })}</span>` +
      `<span class="tx-step">${icon('package', { size: 14 })}<span>島があずかる</span></span><span class="tx-ar">${icon('chevron-right', { size: 16 })}</span>` +
      `<span class="tx-step">${icon('moon', { size: 14 })}<span>夜0時に交換</span></span></div></div>`;
    const tabs = [['board', `掲示板`, all.length - toMe.length], ...(toMe.length ? [['ask', '申し込み', toMe.length]] : []), ...(!guest && canUse ? [['post', '出す', 0]] : [])];
    h += `<div class="tx-segs" style="grid-template-columns:repeat(${tabs.length},1fr)">${tabs.map(([k, t, n]) => `<button type="button" class="tx-seg${S.tab === k ? ' on' : ''}" data-tx="${k}">${t}${n ? `<i>${n}</i>` : ''}</button>`).join('')}</div>`;
    if (S.msg) h += `<p class="tx-msg" role="status">${esc(S.msg)}</p>`;
    if (S.err) h += `<p class="tx-msg err">${esc(S.err)}</p>`;
    if (S.tab === 'ask') {
      h += toMe.map((p) => `<p class="tx-hint"><b>${esc(nameOf(p.by))}</b>さんからトレードの申し込み</p>` + postCard(p)).join('');
    } else if (S.tab === 'post') {
      h += formView();
    } else {
      const mineP = P.filter((o) => o.t === 'mpost');
      h += mineP.map((o) => `<div class="tx-card wait"><div class="tx-who">${me ? av(me.key) : ''}<b>自分</b>${o.to ? `<span class="to">→ ${esc(nameOf(o.to))}さんへ</span>` : ''}<small>${icon('clock', { size: 13 })}朝に並ぶ</small></div>${deal(o.want, o.give, 'もらう', 'わたす')}</div>`).join('');
      const rest = all.filter((p) => !(me && p.to === me.key));
      h += rest.length ? rest.map(postCard).join('') : (mineP.length ? '' : empty('scroll-text', 'まだ募集はありません', 'ほしい物があれば、最初に出してみよう', !guest && canUse ? '募集を出す' : ''));
    }
    if (guest) h += '<p class="tx-foot">つながると、自分の村人でトレードできます。</p>';
    else if (!canUse) h += `<p class="tx-foot">トレードは島に来て ${K.fromDay} 日目からできます。</p>`;
    h += `<p class="tx-foot">同時に ${K.open} 件・1 日 ${K.postPerDay} 件まで・${K.days} 日で自動で返る</p><p class="tx-foot" style="margin-top:2px">道具は出せない${mode === 'demo' ? '（見本は保存しません）' : ''}</p>`;
    root.innerHTML = h;
    fit(); // スマホは高さいっぱい：カードの下が画面の下にそろう（中身が短い時も下に空きを作らない）
    wire(); wireModes();
  }

  async function send(b, ok) {
    if (S.busy) return;
    S.busy = true; S.err = ''; S.msg = '';
    try { await store.trade(b, allPosts()); S.msg = ok; return true; } catch (e) { S.err = e.message || 'うまく送れませんでした'; return false; } finally { S.busy = false; await refresh(); }
  }
  function wire() {
    const on = (sel, ev, fn) => root.querySelectorAll(sel).forEach((el) => el.addEventListener(ev, (e) => fn(el, e)));
    on('.tx-seg', 'click', (b) => { S.tab = b.dataset.tx; S.msg = ''; S.err = ''; render(); });
    on('.tx-to-post', 'click', () => { S.tab = 'post'; render(); });
    on('.tr-take', 'click', (b) => send({ do: 'take', pid: b.dataset.pid }, '交換を押しました（夜 0 時に決まる）'));
    on('.tr-cancel', 'click', (b) => send({ do: 'cancel', pid: b.dataset.pid }, '取り下げました（朝に返る）'));
    on('.tx-add', 'click', (b) => { S.open = S.open === b.dataset.k ? null : b.dataset.k; render(); root.querySelector('.tx-pick')?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); });
    on('.tx-close', 'click', () => { S.open = null; render(); });
    on('.tx-cat', 'click', (b) => { S.cat = b.dataset.cat; render(); });
    on('.tx-list li[data-it]', 'click', (li) => {
      const L = S[S.open], it = li.dataset.it, i = L.findIndex(([k]) => k === it);
      if (i >= 0) L.splice(i, 1); else if (L.length < K.kinds) L.push([it, 1]);
      if (L.length >= K.kinds) S.open = null;
      render();
    });
    on('.tx-dn', 'click', (b) => { const L = S[b.dataset.k], x = L[+b.dataset.i]; if (x[1] <= 1) L.splice(+b.dataset.i, 1); else x[1]--; render(); });
    on('.tx-up', 'click', (b) => { const x = S[b.dataset.k][+b.dataset.i], H = have(), max = b.dataset.k === 'give' ? Math.min(K.maxN, H[x[0]] || 0) : K.maxN; if (x[1] < max) x[1]++; render(); });
    const wq = root.querySelector('.tx-wq');
    if (wq) wq.addEventListener('input', () => { S.wq = wq.value; const pos = wq.selectionStart; render(); const w2 = root.querySelector('.tx-wq'); if (w2) { w2.focus(); try { w2.setSelectionRange(pos, pos); } catch (e) { /* なくてもよい */ } } });
    const pk = root.querySelector('.tr-pk');
    if (pk) { const tg = () => { S.pick = !S.pick; if (!S.pick) { S.to = null; S.q = ''; } render(); }; pk.addEventListener('click', tg); pk.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); tg(); } }); }
    const q = root.querySelector('.tr-q');
    if (q) q.addEventListener('input', () => { S.q = q.value; const pos = q.selectionStart; render(); const q2 = root.querySelector('.tr-q'); if (q2) { q2.focus(); try { q2.setSelectionRange(pos, pos); } catch (e) { /* なくてもよい */ } } });
    on('.tr-hit', 'click', (b) => { S.to = b.dataset.k; S.q = ''; render(); });
    on('.tr-unpick', 'click', () => { S.to = null; render(); });
    root.querySelector('.tr-post-go')?.addEventListener('click', async () => {
      if (!S.give.length || !S.want.length) { S.err = '出す物とほしい物をえらんでください'; render(); return; }
      if (S.pick && !S.to) { S.err = '指名する相手をえらんでください'; render(); return; }
      const done = await send({ do: 'post', give: S.give.map((x) => [...x]), want: S.want.map((x) => [...x]), ...(S.pick && S.to ? { to: S.to } : {}) }, '出しました（朝に掲示板に並ぶ）');
      if (done) { S.give = []; S.want = []; S.pick = false; S.to = null; S.open = null; S.tab = 'board'; render(); }
    });
  }
  return { render, refresh, state: S };
}

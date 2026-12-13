// ホームの「装備」（作り直し。管理者だけ。皆に出す時は config.gearhub.on を true にするだけ）
//   着る（防具・武器・冒険で作った装備・レイドの装備）／ストーン（はめる・外す・振り直す・固定・砕く・セット効果・ストーンのかけらで作る）／道具（島コインで Lv 上げ。js/play/tools.js）
//   中身は持ち物と同じ部品（js/play/bag.js の「装備」画面）を開いて、着る と ストーン に分けて見せる（data-sec）。
//   ホームの「クラフト」に足す 冒険の素材で作る装備（forgeSection）もここ。
//   ストーンのかけら：冒険で出たかけら（端末の town.dg.bag の stone）は受け口の /shop/dgshard で持ち物のかけらへ入れてから消す（flushDgShards）
import * as K from '../dungeon/kit.js';
import { DROP } from '../dungeon/floors.js';
import { elemIcon } from '../dungeon/rules.js';
import { lic as licRaw } from '../dungeon/lic.js';
import { icon } from '../icons.js';
import { esc } from '../common.js';

export const gearHubOn = (config, staff) => !!staff || !!(config && config.gearhub && config.gearhub.on);
const BAG = 'town.dg.bag', FORGE_K = 'town.dg.forge', FW_K = 'town.dg.forgewear', WEAR_K = 'town.jt.wear', PLAY_K = 'town.dg.playgear';
const lsGet = (k, d) => { try { const v = JSON.parse(localStorage.getItem(k)); return v ?? d; } catch (e) { return d; } };
const lsSet = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* 残せなくても遊べる */ } };
const lic = (n, col, size = 18) => licRaw(n, size, '', col ? '#' + col : '');
const dIc = (k, s = 14) => { const [n, c] = DROP[k].icon.split('#'); return lic(n, c, s); };
const myJob = () => { try { return localStorage.getItem('town.myjob') || 'sword'; } catch (e) { return 'sword'; } };
const wNoun = (k) => (['mage', 'hex', 'cleric'].includes(k) ? '杖' : k === 'bow' ? '弓' : '剣');
const forgeGet = () => { const f = lsGet(FORGE_K, {}) || {}; if (K.migrateForge(f)) lsSet(FORGE_K, f); return f; };
const fwGet = () => lsGet(FW_K, {}) || {};
try { localStorage.removeItem('town.dg.forgepity'); } catch (e) { /* なし */ } // 前の強化の記録（もう使わない）
const wornGet = () => K.wornForge(forgeGet(), fwGet());
const forgeName = (fk, l) => K.FORGE[fk].name(wNoun(myJob()))[Math.max(0, l - 1)];
const rsGet = (k) => { const o = lsGet(K.RAIDSET[k].key, {}) || {}; return { ...o, arm: Array.isArray(o.arm) ? o.arm : [] }; };
const owned = (k) => !!K.RAIDSET[k] && rsGet(k).arm.length > 0;
const wearGet = () => { let w = null; try { w = localStorage.getItem(WEAR_K); } catch (e) { /* なし */ } return owned(w) ? w : null; };
const wearSet = (k) => { try { if (k) localStorage.setItem(WEAR_K, k); else localStorage.removeItem(WEAR_K); } catch (e) { /* なし */ } };

// 冒険で出たかけらを ストーンのかけら（持ち物の L.kit.shards）へ入れる。入れた分だけ端末から消す（1 日 200 個まで。残りは次の日）
export async function flushDgShards(store) {
  const b0 = lsGet(BAG, {}) || {}; if (b0.shard > 0) { b0.stone = (b0.stone | 0) + b0.shard; delete b0.shard; lsSet(BAG, b0); } // 前の 紋章のかけら も ストーンのかけら へ
  const bag = lsGet(BAG, {}) || {}, n = Math.min(bag.stone | 0, 200);
  if (n < 1 || !store || !store.dgShard) return 0;
  let got = n; try { const r = await store.dgShard({ do: 'give', n }); if (r && r.op && Number.isInteger(r.op.shards)) got = r.op.shards; } catch (e) { return 0; } // 1 日の上限をこえた分は受け口が減らして入れる（残りは端末に残して次の日）
  const b2 = lsGet(BAG, {}) || {}; b2.stone = Math.max(0, (b2.stone | 0) - got); lsSet(BAG, b2);
  return got;
}

// 材料：アイコン 持っている/いる。足りない物は赤
const matNeed = (c, bag, first = '') => `<span class="dgc-need${first && Object.keys(c).length > 2 ? ' c2' : ''}">${first}${Object.entries(c).map(([m, n]) => `<span class="dgc-nd t${DROP[m].tier || 1}${(bag[m] || 0) >= n ? '' : ' no'}" title="${esc(DROP[m].name)}"><i>${dIc(m, 16)}</i><b>${bag[m] || 0}/${n}</b></span>`).join('')}</span>`;
// 冒険の装備のアイコン：島の防具・武器と同じドット絵（icons/）を素材の色に塗り直す（明るい所・暗い所はそのまま＝立体感を残す）。杖は同じ描き方でここで描く
const FG_PART = { w: '武器', h: '頭', c: '胸', l: '足' };
const STAFF = [ // 16×16 の杖（左上から光：明るい縁と暗い縁）。o=縁 w=白 h=明るい m=中 d=暗い b=木の明るい c=木 e=木の暗い
  '..........oooo..', '.........ohwmmo.', '........ohwmmmdo', '........owmmmddo', '........ommmddo.', '.......obodddo..', '......obceoo....', '.....obceo......',
  '....obceo.......', '...obceo........', '..obceo.........', '.obceo..........', '.oceo...........', '.oeo............', '..o.............', '................'];
const fgSrc = (fk) => { const j = myJob(), p = K.FORGE[fk].p; return p === 'w' ? (j === 'bow' ? 'bow' : ['mage', 'hex', 'cleric'].includes(j) ? '@staff' : 'iron_sword') : { c: 'armor_chain_chest', l: 'armor_leather_legs', h: 'armor_gold_head' }[p]; };
const hexRgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const ICACHE = {};
function staffCanvas(col) {
  const c = document.createElement('canvas'); c.width = c.height = 16; const g = c.getContext('2d'), [r, gg, b] = hexRgb(col);
  const P = { o: [40, 26, 10], w: [255, 255, 255], h: [Math.min(255, r + 50), Math.min(255, gg + 50), Math.min(255, b + 50)], m: [r, gg, b], d: [r * 0.62, gg * 0.62, b * 0.62], b: [176, 122, 64], c: [138, 90, 42], e: [90, 58, 24] };
  STAFF.forEach((row, y) => [...row].forEach((ch, x) => { const q = P[ch]; if (!q) return; g.fillStyle = `rgb(${q.map(Math.round).join(',')})`; g.fillRect(x, y, 1, 1); }));
  return c;
}
async function fgIconUrl(fk, l) {
  const src = fgSrc(fk), col = K.FORGE[fk].col(l | 0), key = src + col;
  if (ICACHE[key]) return ICACHE[key];
  if (src === '@staff') return (ICACHE[key] = staffCanvas(col).toDataURL());
  const im = new Image(); im.src = `icons/${src}.png`; await im.decode();
  const c = document.createElement('canvas'); c.width = im.naturalWidth; c.height = im.naturalHeight; const g = c.getContext('2d'); g.drawImage(im, 0, 0);
  const d = g.getImageData(0, 0, c.width, c.height), a = d.data, [r, gg, b] = hexRgb(col);
  for (let i = 0; i < a.length; i += 4) { if (!a[i + 3]) continue; const L = (0.3 * a[i] + 0.59 * a[i + 1] + 0.11 * a[i + 2]) / 255, k = L < 0.18 ? 0.28 : 0.35 + 0.95 * L; a[i] = Math.min(255, r * k); a[i + 1] = Math.min(255, gg * k); a[i + 2] = Math.min(255, b * k); }
  g.putImageData(d, 0, 0); return (ICACHE[key] = c.toDataURL());
}
export const fgIcon = (fk, l, s = 32) => `<img class="pixel dgc-fgim${(l | 0) >= 3 ? ' l3' : ''}" data-fgi="${fk}" data-l="${l | 0}" alt="" width="${s}" height="${s}">`;
export function fillFgIcons(root) { root.querySelectorAll('img[data-fgi]').forEach((im) => { fgIconUrl(im.dataset.fgi, +im.dataset.l || 1).then((u) => { im.src = u; }).catch(() => {}); }); }

// クラフトの中の「冒険の素材で作る装備」：大ボスごとに 武器・頭・胸・足。作ると その部位に着る（同じ部位は 1 つ）
//   ボタンは 1 つ：持っていない→作る／持っているが着ていない→着る／着ている→強化する（3 段目は激レアを使う。材料がそろえば必ずできる）
//   段の見せ方：アイコンの枠 ★1 銅・★2 銀・★3 金（光る）と、名前の横の小さな ★
const BOSS_NAME = { boss: '洞窟のぬし', b50: '闇の大コウモリ', b75: '大王スライム', b100: '深淵のファラオ' };
export function forgeSection(el, store, coinP) { // coinP：島コインの受け口（coinpanel.js の coinClient。Promise）。無い時は素材だけ
  addCss();
  let busy = false, cl = null, err = '';
  const price = (l) => (cl && cl.S && cl.S.price && Array.isArray(cl.S.price.forge) ? cl.S.price.forge[l] || 0 : 0);
  const coinNeed = (l) => { const p = price(l); return p ? `<span class="dgc-nd${cl.S.coin >= p ? '' : ' no'}" title="島コイン"><i><img class="pixel" src="icons/coin.svg" alt="島コイン" width="16" height="16"></i><b>${p}</b></span>` : ''; };
  const draw = () => {
    const fg = forgeGet(), bag = lsGet(BAG, {}) || {}, worn = wornGet();
    const row = (fk) => {
      const F0 = K.FORGE[fk], l = fg[fk] | 0, on = worn[fk] > 0, c = F0.cost[l], ok = c && (!coinP || (cl && cl.S && cl.S.coin >= price(l))) && Object.entries(c).every(([m, n]) => (bag[m] || 0) >= n), sl = Math.max(1, l); // 今の段（持っていない物は ★1 の見本）
      const act = l && !on ? `<button type="button" class="dg-btn sub" data-fw="${fk}">着る</button>` : c ? `<button type="button" class="dg-btn${l ? ' sub' : ''}" data-fg="${fk}"${ok ? '' : ' disabled'}>${l ? '強化する' : '作る'}</button>` : `<em class="dgc-fgok">${lic('check', '3aa060', 18)}</em>`;
      return `<li class="${l ? 'have' : ''}${on ? ' on' : ''}${sl >= 3 ? ' l3' : ''}"><span class="dgc-fgi f${sl}">${fgIcon(fk, sl)}</span><span class="dgc-fgt"><span class="dgc-fg1"><b>${esc(forgeName(fk, sl))}</b>${elemIcon(F0.el, 14)}<i class="dgc-st s${sl}">${K.forgeRank(sl)}</i><i class="dgc-pt">${FG_PART[F0.p]}</i><small>${esc(F0.d[sl - 1])}</small></span>
        <span class="dgc-fg2">${l && !on ? `<small class="dgc-fgc"><span>${K.forgeRank(l)} まで作った</span></small>` : c ? matNeed(c, bag, coinNeed(l)) : '<small class="dgc-fgc"><span>いちばん上まで作った</span></small>'}${act}</span></span></li>`;
    };
    el.innerHTML = `<h2>${icon('hammer', { size: 20 })}<span>冒険の素材で作る装備</span></h2>${err ? `<p role="status" style="color:#c0392b;font-weight:800;font-size:14px;white-space:nowrap;margin:0 0 6px">${err}</p>` : ''}<p class="dgc-fgk"><span class="t1">ノーマル</span><span class="t2">レア</span><span class="t3">激レア</span></p>` + Object.entries(K.FBOSS).map(([bk, B]) => `<h3 class="dgc-fgb">${dIc(B.mats[0], 18)}<span>${BOSS_NAME[bk]}</span></h3><ul class="dgc-fg">${Object.keys(K.FPART).map((pk) => row(bk + '_' + pk)).join('')}</ul>`).join('');
    fillFgIcons(el);
    el.querySelectorAll('[data-fg]').forEach((b) => b.addEventListener('click', async () => {
      const fk = b.dataset.fg, F0 = K.FORGE[fk], fg2 = forgeGet(), l = fg2[fk] | 0, c = F0.cost[l]; if (!c || busy) return;
      const bg = lsGet(BAG, {}) || {}; if (!Object.entries(c).every(([m, n]) => (bg[m] || 0) >= n)) return;
      const take = (cc) => { const b2 = lsGet(BAG, {}) || {}; for (const [m, n] of Object.entries(cc)) b2[m] = Math.max(0, (b2[m] || 0) - n); lsSet(BAG, b2); };
      const up = () => { const f3 = forgeGet(); f3[fk] = l + 1; lsSet(FORGE_K, f3); const fw = fwGet(); fw[F0.p] = fk; lsSet(FW_K, fw); };
      err = '';
      if (coinP) { // 先に島コインを払う（受け口）。払えた時だけ素材を使って作る
        busy = true; b.disabled = true;
        try { await cl.call({ t: 'forge', k: fk, lv: l }); } catch (e) { busy = false; err = 'うまく作れませんでした。もう一度押してね'; draw(); return; }
        busy = false;
      }
      take(c); up(); // 作る・強化する、どちらも材料と島コインがそろえば必ずできる
      if (!l) { draw(); return; }
      busy = true; b.disabled = true;
      try {
        const [{ forgeFx }, { sfx }] = await Promise.all([import('./forgefx.js'), import('./arcsfx.js')]);
        await forgeFx({ icon: await fgIconUrl(fk, l), from: l, rank: K.forgeRank, sfx });
      } catch (e) { /* 演出なしでも結果は入っている */ }
      busy = false; draw();
    }));
    el.querySelectorAll('[data-fw]').forEach((b) => b.addEventListener('click', () => { const fk = b.dataset.fw, fw = fwGet(); fw[K.FORGE[fk].p] = fk; lsSet(FW_K, fw); draw(); }));
  };
  if (coinP) Promise.resolve(coinP).then(async (c) => { cl = c; c.subs.push(() => { if (!busy) draw(); }); if (!c.S) await c.call(undefined); else draw(); }).catch(() => {});
  draw();
  return { refresh: draw };
}

// bag の「装備」画面の中を 着る（防具・しまってある防具）と ストーン（石・セット・振り直し）と 道具 に分ける印
function tagBag(el) {
  const b = el.querySelector('.bg-body'); if (!b) return;
  let sec = 'wear';
  for (const c of b.children) {
    const t = c.tagName === 'H3' ? c.textContent.trim() : '';
    if (t.includes('しまってある')) sec = 'wear';
    else if (t.includes('道具') || t.includes('武器') || c.dataset.tool) { sec = 'tool'; c.dataset.tool = '1'; }
    else if (t.includes('ストーン')) sec = 'stone';
    else if (t === '防具' || c.classList.contains('gr-parts')) { c.dataset.sec = 'wear'; sec = 'wear'; continue; }
    else if (c.classList.contains('gr-top') || c.classList.contains('gr-sd')) { c.dataset.sec = 'both'; continue; }
    if (c.classList.contains('gr-sets') || c.classList.contains('gr-fx') || c.classList.contains('bg-odds')) { c.dataset.sec = 'stone'; continue; }
    c.dataset.sec = sec;
  }
}
// 防具の空いた穴を押した時（着るのタブ）：持っているストーンから 1 つ選んではめる
function pickStone(bag, ws, armor, hole) {
  const S = bag.state, G = S ? ws.gearOf(S) : { stones: [] };
  const look = (s) => (s.u ? { name: 'ユニーク', color: '#ff7a3d' } : ws.TIER_LOOK[s.c] || ws.TIER_LOOK.common);
  const back = document.createElement('div'); back.className = 'dgc-pickb';
  back.innerHTML = `<div class="dgc-pick" role="dialog" aria-label="ストーンをはめる"><p class="dgc-pickh"><b>ストーンをはめる</b><button type="button" data-x>とじる</button></p>
    ${G.stones.length ? `<ul>${G.stones.map((s) => `<li><button type="button" data-st="${esc(s.id)}" style="--sc:${look(s).color}"><img class="pixel" src="icons/${esc(ws.stoneIcon(s))}.png" alt="" width="28" height="28"><b>${esc(ws.GEAR_FAM[s.f])}の石</b><small>${esc(look(s).name)}・${s.m.length} こ</small></button></li>`).join('')}</ul>` : '<p class="muted">はめられるストーンがありません</p>'}</div>`;
  document.body.appendChild(back);
  const close = () => back.remove();
  back.addEventListener('click', (ev) => { if (ev.target === back || ev.target.closest('[data-x]')) close(); });
  back.querySelectorAll('[data-st]').forEach((b) => b.addEventListener('click', () => { close(); bag.act('socket', { armor, hole, stone: b.dataset.st }); }));
}
// レイドのセットを着る：1 部位でも作っていれば着られる
function raidWear() {
  const w = wearGet();
  return Object.keys(K.RAIDSET).map((key) => {
    const R = K.RAIDSET[key], n = rsGet(key).arm.length, on = w === key, has = n > 0;
    return `<div class="dgc-set${on ? ' on' : ''}${has ? '' : ' none'}" style="--sc:${R.col}"><p class="dgc-sh"><b>${esc(R.name)}</b><small>${n}/4 部位</small><button type="button" class="dgc-wear${on ? ' on' : ''}" data-wear="${key}"${has ? '' : ' disabled'}>${!has ? '持っていません' : on ? '着ている' : '着る'}</button></p></div>`;
  }).join('');
}

// 着る：冒険で作った装備（4 部位）とレイドの装備。新しい「装備」の画面と、今の装備の画面の上（冒険だけみんなに出している時）の両方で使う
function drawWear(x) {
  const fg = forgeGet(), wf = wornGet(), worn = Object.keys(wf), w = wearGet();
  x.innerHTML = `<ul class="dgc-worn"><li class="gh-fgw"><i>冒険</i><span>${Object.keys(K.FPART).map((pk) => { const k = worn.find((x) => K.FORGE[x].p === pk) || 'boss_' + pk; return `<span class="${wf[k] ? 'on f' + wf[k] : 'off'}" data-fwp="${pk}" title="${esc(forgeName(k, Math.max(1, wf[k] | 0)))}">${fgIcon(k, Math.max(1, wf[k] | 0), 26)}<em>${wf[k] ? elemIcon(K.FORGE[k].el, 12) : ''}${FG_PART[pk]}</em></span>`; }).join('')}</span><small>${worn.length}/4</small></li><li><i>セット</i><b>${w ? esc(K.RAIDSET[w].name) : 'なし'}</b><small>${w ? rsGet(w).arm.length + '/4' : ''}</small></li></ul>${raidWear()}`;
  fillFgIcons(x);
  x.querySelectorAll('[data-fwp]').forEach((b) => b.addEventListener('click', () => { // 押すと その部位で持っている物を順に着かえる
    const pk = b.dataset.fwp, have = Object.keys(K.FORGE).filter((k) => K.FORGE[k].p === pk && (fg[k] | 0) > 0); if (have.length < 2) return;
    const fw = fwGet(), cur = Object.keys(wf).find((k) => K.FORGE[k].p === pk); fw[pk] = have[(have.indexOf(cur) + 1) % have.length]; lsSet(FW_K, fw); drawWear(x);
  }));
  x.querySelectorAll('[data-wear]').forEach((b) => b.addEventListener('click', () => { const k = b.dataset.wear; if (!owned(k)) return; wearSet(wearGet() === k ? null : k); drawWear(x); }));
}
// 今の装備の画面の上に足す欄（config.adventure.on で、新しい「装備」はまだの人）
export function wearSection(el) {
  addCss(); el.innerHTML = `<h2>${icon('swords', { size: 20 })}<span>冒険の装備</span></h2><div class="gh-x"></div>`;
  const x = el.querySelector('.gh-x'); drawWear(x);
  return { refresh: () => drawWear(x) };
}

const TABS = [['wear', 'shirt', '着る'], ['stone', 'gem', 'ストーン'], ['tool', 'pickaxe', '道具']];
export function makeGearHub({ root, makeBag, ws, store, config, L, guest, mode, mountTools, onChange }) {
  addCss();
  let tab = 'wear', toolsUi = null;
  root.innerHTML = `<h2>${icon('shield', { size: 20 })}<span>装備</span></h2>
    <div class="gh-tabs" role="tablist">${TABS.map(([k, ic, n]) => `<button type="button" role="tab" data-gt="${k}">${icon(ic, { size: 18 })}<span>${n}</span></button>`).join('')}</div>
    <div class="gh-x"></div><section class="pbag dgc-bag gh-bag"><p class="muted">読みこんでいます…</p></section><section class="ptools gh-tools" hidden></section>`;
  const x = root.querySelector('.gh-x'), bagEl = root.querySelector('.gh-bag'), toolEl = root.querySelector('.gh-tools');
  const bag = makeBag({ root: bagEl, store, config, L, guest, mode, gearNew: true, onChange: () => { savePlay(); drawX(); if (onChange) onChange(bag.state); } });
  new MutationObserver(() => { tagBag(bagEl); savePlay(); }).observe(bagEl, { childList: true }); // bag は押すたびに描き直す（はめた石も冒険へ写す）
  // 冒険で効かせる分（戦いのモッドの合計）を端末に写す（冒険の kit.play。js/dungeon/kit.js の applyPlayGear）
  const savePlay = () => { const S = bag.state; if (!S) return; const sum = ws.gearStats(config, S.kit || null).sum || {}; lsSet(PLAY_K, Object.fromEntries(K.PLAY_MODS.filter((k) => sum[k]).map((k) => [k, sum[k]]))); };
  bagEl.addEventListener('click', (ev) => { if (tab !== 'wear') return; const h = ev.target.closest('.gr-hole:not(.full)'); if (!h) return; ev.stopPropagation(); ev.preventDefault(); pickStone(bag, ws, h.dataset.armor, Number(h.dataset.hole)); }, true);
  const shards = () => { const S = bag.state; return S ? ws.gearOf(S).shards || 0 : 0; };
  function drawX() {
    if (tab === 'wear') {
      drawWear(x);
    } else if (tab === 'stone') {
      const n = shards();
      x.innerHTML = `<div class="dgc-shd"><svg class="dgc-shmc" viewBox="-50 -50 100 100" aria-hidden="true"><g fill="none" stroke="currentColor"><circle r="46" stroke-width="1"/><circle r="40" stroke-width="4" stroke-dasharray="1 2 3 1.5" opacity=".7"/><circle r="24" stroke-width=".8"/></g></svg>
        <p class="dgc-shd1"><span class="dgc-shi"><img class="pixel" src="icons/stone_shard.png" alt="" width="30" height="30"></span><span class="dgc-shn"><b>ストーンのかけら</b><small>振り直し・10 個でストーン 1 つ</small></span><em>${n}</em></p>
        <div class="dgc-shd2 one"><button type="button" class="dgc-shb main" id="ghmk"${n >= 10 && !guest ? '' : ' disabled'}>${icon('gem', { size: 18 })}<span>ストーンを作る</span><i class="dgc-nd${n >= 10 ? '' : ' short'}">${n}/10</i></button></div>
        <p class="dgc-shd3" id="ghmsg">冒険で出たかけらも ここに入る</p></div>`;
      x.querySelector('#ghmk').addEventListener('click', async () => {
        const m = x.querySelector('#ghmsg'); m.textContent = '作っています…';
        try { await store.dgShard({ do: 'stone' }); await bag.refresh(); tagBag(bagEl); drawX(); const m2 = x.querySelector('#ghmsg'); if (m2) m2.textContent = 'ストーンを 1 つ作りました'; } catch (e) { m.textContent = (e && (e.why || e.message)) || '作れませんでした'; }
      });
    } else x.innerHTML = '';
  }
  function show(t) {
    tab = t;
    root.querySelectorAll('[data-gt]').forEach((b) => { const on = b.dataset.gt === t; b.classList.toggle('on', on); b.setAttribute('aria-selected', on); });
    bagEl.classList.toggle('wear', t === 'wear'); bagEl.classList.toggle('stone', t === 'stone');
    const tl = t === 'tool' && !!mountTools; // 道具：島コインの Lv 上げの画面（js/play/tools.js）。使えない時は持ち物の道具の一覧
    bagEl.classList.toggle('tool', t === 'tool' && !tl); bagEl.hidden = tl; toolEl.hidden = !tl;
    if (tl) { if (!toolsUi) toolsUi = Promise.resolve(mountTools(toolEl)); else toolsUi.then((u) => u && u.refresh && u.refresh()); }
    drawX();
  }
  root.querySelectorAll('[data-gt]').forEach((b) => b.addEventListener('click', () => show(b.dataset.gt)));
  async function refresh() {
    if (!guest) await flushDgShards(store); // 冒険で出たかけらを先に入れてから読む
    bag.setSub('gear'); await bag.refresh(); tagBag(bagEl); savePlay(); drawX();
  }
  show(tab);
  return { refresh, bag, show, get tab() { return tab; } };
}

let cssDone = false;
function addCss() {
  if (cssDone || document.getElementById('gearhub-css')) return; cssDone = true;
  const st = document.createElement('style'); st.id = 'gearhub-css';
  st.textContent = `
.dg-lic{display:inline-grid;place-items:center;flex:none;border-radius:50%;color:color-mix(in srgb,var(--c) 72%,#2b2620);background:color-mix(in srgb,var(--c) 18%,#fff);box-shadow:inset 0 0 0 1px color-mix(in srgb,var(--c) 55%,transparent);vertical-align:middle;line-height:0}.dg-lic svg{display:block}
.pgear h2{display:flex;align-items:center;gap:6px;margin:0 0 8px;font-size:18px;white-space:nowrap}
.gh-tabs{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:6px;margin:0 0 8px}
.gh-tabs button{display:flex;align-items:center;justify-content:center;gap:4px;min-width:0;padding:8px 0;border-radius:12px;border:2px solid #e6d8c0;background:#fffaf0;font:inherit;font-weight:800;font-size:14px;color:#5a4a36;white-space:nowrap;cursor:pointer}
.gh-tabs button.on{background:#e0a020;border-color:#e0a020;color:#fff;box-shadow:0 3px 0 #b07a10}
.gh-tools{margin:0!important;padding:0!important;box-shadow:none!important;background:none!important}
.gh-tools[hidden],.gh-bag[hidden]{display:none!important}
.gh-bag.stone.stone .gr-top{display:none} /* かけらの数は上のパネルに出す */
.dgc-bag{margin:0!important;padding:0!important;box-shadow:none!important;background:none!important}.dgc-bag>h2{justify-content:flex-end;margin:0 0 4px;font-size:13px}.dgc-bag>h2>:not(.bg-left){display:none}
.dgc-bag .bg-slots,.dgc-bag .bg-note,.dgc-bag .bg-body p.muted{display:none}.dgc-bag .bg-body>h3{display:flex;width:100%}.dgc-bag div>small{display:block;white-space:nowrap;overflow:hidden}
.dgc-bag:not(.tool) [data-sec=tool],.dgc-bag.wear [data-sec=stone],.dgc-bag.stone [data-sec=wear],.dgc-bag.tool [data-sec]:not([data-sec=tool]){display:none}
.bg-mat.bg-gn{display:inline-flex;align-items:center;gap:3px;white-space:nowrap}.bg-mat.bg-gn b{font-size:13px}.bg-mat.bg-gn.no b{color:#c8402c}
.dgc-bag.wear .gr-hole:not(.full){outline:2px dashed #3a7ad8;outline-offset:1px}
.dgc-pickb{position:fixed;inset:0;z-index:50;background:rgba(0,0,0,.4);display:flex;align-items:flex-end;justify-content:center}.dgc-pick{width:min(480px,100%);max-height:70vh;overflow:auto;background:#fffaf0;border-radius:18px 18px 0 0;padding:12px}
.dgc-pickh{display:flex;align-items:center;justify-content:space-between;margin:0 0 8px;white-space:nowrap}.dgc-pickh b{font-size:17px}.dgc-pickh button{font:inherit;padding:4px 12px;border-radius:10px;border:2px solid rgba(0,0,0,.15);background:#fff}
.dgc-pick ul{list-style:none;margin:0;padding:0;display:grid;gap:6px}.dgc-pick li button{width:100%;display:flex;align-items:center;gap:8px;padding:8px 10px;border-radius:12px;border:2px solid var(--sc);background:#fff;font:inherit;white-space:nowrap}.dgc-pick li small{margin-left:auto;opacity:.7}
.dgc-worn{list-style:none;margin:0 0 6px;padding:0;display:grid;gap:4px}.dgc-worn li{display:flex;align-items:center;gap:8px;padding:6px 10px;border-radius:10px;background:rgba(255,255,255,.85);border:1px solid #efe2c8;white-space:nowrap;overflow:hidden}.dgc-worn b{min-width:0;overflow:hidden;text-overflow:ellipsis}.dgc-worn i{flex:none;font-style:normal;font-size:11px;font-weight:700;padding:1px 6px;border-radius:6px;background:rgba(0,0,0,.08)}.dgc-worn small{margin-left:auto;opacity:.7;flex:none}
.dgc-set{border:2px solid var(--sc);border-radius:12px;padding:6px 10px;background:rgba(255,255,255,.75);margin-bottom:6px}.dgc-set.none{opacity:.6}
.dgc-sh{display:flex;align-items:center;gap:8px;margin:0;white-space:nowrap}.dgc-sh b{flex:1}.dgc-sh small{opacity:.7}
.dgc-wear{font:inherit;font-size:12px;font-weight:700;padding:4px 10px;border-radius:8px;border:2px solid var(--sc);background:#fff;white-space:nowrap}.dgc-wear.on{background:var(--sc);color:#fff}.dgc-wear:disabled{opacity:.7;border-color:rgba(0,0,0,.2)}
.dgc-fg{list-style:none;margin:0 0 8px;padding:0;display:grid;gap:6px}.dgc-fg li{display:flex;align-items:center;gap:8px;padding:6px 8px;border-radius:12px;background:#fff;border:2px solid #ecdcc0}.dgc-fg li.have{border-color:#e0b860;background:#fffaf0}
.dgc-fgi{width:36px;height:36px;flex:none;display:grid;place-items:center;border-radius:10px;background:#f6efe2}.dgc-fgt{display:grid;gap:1px;min-width:0;flex:1 1 auto}.dgc-fgt b{font-size:14px;white-space:nowrap}.dgc-fgt small{font-size:11px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.dgc-fgc{display:flex;gap:6px}.dgc-fgi .dgc-fgim{width:32px;height:32px;image-rendering:pixelated;filter:drop-shadow(0 2px 0 rgba(0,0,0,.18))}
.dgc-fg2{display:flex;align-items:center;justify-content:space-between;gap:6px;min-width:0}.dgc-fg1{display:flex;align-items:center;gap:5px;min-width:0;white-space:nowrap}.dgc-fg1 b{flex:none}.dgc-fg1 small{flex:none;font-size:11px;opacity:.8}
.dgc-fgk{display:flex;gap:6px;margin:0 0 6px;font-size:11px;font-weight:800}.dgc-fgk span{padding:0 7px;border-radius:6px;line-height:18px;white-space:nowrap}
.dgc-fgk .t1{background:linear-gradient(#fbf8f2,#e2d9c8)}.dgc-fgk .t2{background:linear-gradient(#d6e8ff,#7fb0f0)}.dgc-fgk .t3{background:linear-gradient(#fff1b0,#f0c040)}.dgc-nd.t1 i{background:linear-gradient(#fbf8f2,#e2d9c8);box-shadow:inset 0 -2px 0 rgba(0,0,0,.08)}.dgc-nd.t2 i{background:linear-gradient(#d6e8ff,#7fb0f0);box-shadow:inset 0 -2px 0 rgba(0,0,0,.12)}.dgc-nd.t3 i{background:linear-gradient(#fff1b0,#f0c040);box-shadow:inset 0 -2px 0 rgba(0,0,0,.12),0 0 6px rgba(240,190,60,.75)}
.dgc-fgb{display:flex;align-items:center;gap:6px;margin:10px 0 6px;font-size:14px;white-space:nowrap}
.dgc-fg li.on{box-shadow:0 0 0 2px #3a7ad8 inset}.dgc-fgi.f1{box-shadow:0 0 0 2px #b8733a;background:linear-gradient(#fbeee2,#ecd2bc)}.dgc-fgi.f2{box-shadow:0 0 0 2px #a8b4c4,0 0 6px 1px rgba(200,215,235,.9);background:linear-gradient(#ffffff,#dfe6ef)}.dgc-fgi.f3{box-shadow:0 0 0 2px #e0a820,0 0 12px 2px rgba(255,210,80,.9);background:radial-gradient(circle,#fff8d8,#ffe7a0);animation:dgcFgGlow 1.4s ease-in-out infinite}@keyframes dgcFgGlow{50%{box-shadow:0 0 0 2px #e0a820,0 0 18px 5px rgba(255,214,90,1)}}
.dgc-st{flex:none;font-style:normal;font-size:10px;letter-spacing:-1px;line-height:1}.dgc-st.s1{color:#b8733a}.dgc-st.s2{color:#8a98ac}.dgc-st.s3{color:#e0a020;text-shadow:0 0 3px rgba(255,210,80,.9)}
.gh-fgw>span>span.f1 .dgc-fgim{box-shadow:0 0 0 2px #b8733a;border-radius:4px}.gh-fgw>span>span.f2 .dgc-fgim{box-shadow:0 0 0 2px #a8b4c4;border-radius:4px}.gh-fgw>span>span.f3 .dgc-fgim{box-shadow:0 0 0 2px #e0a820,0 0 8px rgba(255,210,80,.9);border-radius:4px}
.dgc-fgim.l3{filter:drop-shadow(0 0 3px rgba(255,220,90,1)) drop-shadow(0 2px 0 rgba(0,0,0,.18))}
.dgc-fg2 .dgc-need{min-width:0}.dgc-fg2 .dgc-need.c2{grid-template-columns:repeat(2,max-content)}@media (max-width:380px){.dgc-fg2 .dgc-need{column-gap:3px}.dgc-fg2 .dgc-nd{padding:1px 3px;gap:2px}.dgc-fg2 .dgc-nd i{width:20px;height:20px}.dgc-fg2 .dgc-nd b{font-size:12px}.dgc-fg2 .dg-btn{padding-left:9px;padding-right:9px;font-size:13px}} /* 360 でも材料 3 つが切れない */
.dgc-pt{flex:none;font-style:normal;font-size:11px;font-weight:800;padding:0 6px;border-radius:6px;background:#3a7ad8;color:#fff;line-height:17px}
.gh-fgw>span{display:flex;gap:6px;min-width:0}.gh-fgw>span>span{display:inline-flex;align-items:center;gap:1px;font-size:10px;font-weight:800}.gh-fgw>span>span.off{opacity:.3;filter:grayscale(1)}.gh-fgw em{font-style:normal;display:inline-flex;flex-direction:column;align-items:center;gap:2px;margin-left:2px;line-height:1.1}.gh-fgw em .dg-el{padding:0!important;margin:0!important;min-width:0}.gh-fgw .dgc-fgim{width:26px;height:26px;image-rendering:pixelated}.dgc-fg .dg-btn{flex:none;padding:6px 10px;border:0;border-radius:10px;background:#e0a020;color:#fff;font:inherit;font-weight:800;font-size:13px;white-space:nowrap;box-shadow:0 3px 0 #b07a10}.dgc-fg .dg-btn.sub{background:#3a7ad8;box-shadow:0 3px 0 #22508f}.dgc-fg .dg-btn:disabled{opacity:.45}.dgc-fgok{flex:none;font-style:normal}
.dgc-need{display:grid;grid-template-columns:repeat(3,max-content);gap:3px 6px;min-width:0}.dgc-nd{display:inline-flex;align-items:center;gap:3px;white-space:nowrap}
.dgc-nd i{width:22px;height:22px;display:grid;place-items:center;border-radius:7px;background:#fff;box-shadow:inset 0 0 0 1px #e6d8bc;font-style:normal}.dgc-nd b{font-size:13px}.dgc-nd.no b{color:#c8402c}
.dgc-shd{position:relative;overflow:hidden;isolation:isolate;display:grid;gap:8px;margin:0 0 8px;padding:12px;border-radius:16px;color:#fff;background:radial-gradient(80% 120% at 90% 30%,rgba(140,200,255,.55),transparent 60%),linear-gradient(135deg,#1d3a78,#3a7ad8);box-shadow:0 4px 0 #17306a,inset 0 0 0 2px rgba(255,255,255,.2)}
.dgc-shmc{position:absolute;right:-30px;top:-30px;width:140px;height:140px;color:#fff;opacity:.18;z-index:-1;pointer-events:none;animation:ghspin 60s linear infinite}
@keyframes ghspin{to{transform:rotate(360deg)}}@keyframes ghlive{50%{outline-color:transparent}}
.dgc-shd1{display:flex;align-items:center;gap:10px;margin:0;min-width:0}
.dgc-shi{flex:none;width:46px;height:46px;border-radius:12px;display:grid;place-items:center;background:radial-gradient(circle,rgba(255,255,255,.55),rgba(255,255,255,.1) 70%);box-shadow:0 0 14px rgba(120,190,255,.7)}.dgc-shi img{image-rendering:pixelated}
.dgc-shn{flex:1;min-width:0;display:flex;flex-direction:column}.dgc-shn b{font-size:16px;white-space:nowrap}.dgc-shn small{font-size:11px;opacity:.9;white-space:nowrap;overflow:hidden}
.dgc-shd1 em{font-style:normal;font-size:28px;font-weight:900;text-shadow:0 2px 0 rgba(0,0,0,.25)}
.dgc-shd2{display:grid;grid-template-columns:1fr;gap:8px}
.dgc-shb{display:flex;align-items:center;justify-content:center;gap:6px;min-width:0;padding:10px 4px;border-radius:12px;border:0;font:inherit;font-weight:800;font-size:14px;white-space:nowrap;color:#fff;background:linear-gradient(#ffae3a,#f08a1c);box-shadow:0 3px 0 #b86010;transition:transform .1s;cursor:pointer}
.dgc-shb:active:not(:disabled){transform:translateY(2px);box-shadow:0 1px 0 #b86010}.dgc-shb:disabled{opacity:.55}.dgc-shb>span{display:flex;align-items:center}
.dgc-shb .dgc-nd{font-style:normal;font-size:12px;padding:1px 8px;border-radius:8px;background:rgba(255,255,255,.25)}.dgc-shb .dgc-nd.short{color:#d8483a;background:#fff0ee}
.dgc-shd3{margin:0;font-size:11px;opacity:.9;white-space:nowrap;text-align:center}
.dgc-bag.stone .gr-top>span:not(.gr-sh){display:none}.dgc-bag.stone .gr-top{display:flex;justify-content:flex-end}
.dgc-bag.stone .gr-parts{display:grid!important;grid-template-columns:repeat(4,minmax(0,1fr));gap:6px}
.dgc-bag.stone .gr-part{min-width:0;padding:6px 2px;border-radius:12px;background:linear-gradient(#fff,#f4f0e8);box-shadow:inset 0 0 0 1px rgba(0,0,0,.08)}.dgc-bag.stone .gr-part .gr-an{display:none}
.dgc-bag .gr-hole.full{box-shadow:0 0 0 2px var(--sc),0 0 10px color-mix(in srgb,var(--sc) 70%,transparent)!important;background:radial-gradient(circle,color-mix(in srgb,var(--sc) 35%,#fff),#fff 75%)!important}
.dgc-bag.stone .gr-hole.can{outline:2px dashed #3a7ad8;outline-offset:1px;animation:ghlive 1.2s ease-in-out infinite}
.dgc-bag .gr-stones{display:grid;grid-template-columns:repeat(auto-fill,minmax(52px,1fr));gap:8px}
.dgc-bag .gr-st{width:auto!important;height:auto!important;aspect-ratio:1;border-radius:14px!important;border:0!important;background:radial-gradient(circle at 50% 55%,color-mix(in srgb,var(--sc) 45%,#fff),#fff 72%)!important;box-shadow:0 0 0 2px color-mix(in srgb,var(--sc) 70%,#fff),0 3px 0 color-mix(in srgb,var(--sc) 50%,#888)!important;display:grid;place-items:center;transition:transform .1s}
.dgc-bag .gr-st img{width:34px;height:34px}
.dgc-bag .gr-st.on{transform:translateY(-2px);box-shadow:0 0 0 3px var(--sc),0 0 16px var(--sc),0 4px 0 color-mix(in srgb,var(--sc) 50%,#888)!important}
.dgc-bag .gr-sd{border:2px solid var(--sc)!important;box-shadow:0 0 14px color-mix(in srgb,var(--sc) 45%,transparent)!important;background:linear-gradient(color-mix(in srgb,var(--sc) 10%,#fff),#fff)!important}
.dgc-bag .gr-btns{display:flex!important;flex-wrap:wrap;gap:6px}.dgc-bag .gr-btns .bg-go{flex:1 1 0;white-space:nowrap;min-width:0}.dgc-bag .gr-btns .bg-go:not(:disabled){box-shadow:0 3px 0 rgba(0,0,0,.18)}
.dgc-bag .gr-hint{flex:1 1 100%;white-space:nowrap;font-size:12px}
.dgc-bag .gr-sets{display:flex;flex-wrap:nowrap;gap:6px}.dgc-bag .gr-set{flex:1;min-width:0;justify-content:center;white-space:nowrap}
.pforge h2{display:flex;align-items:center;gap:6px;margin:0 0 8px;font-size:18px;white-space:nowrap}
`;
  document.head.append(st);
}

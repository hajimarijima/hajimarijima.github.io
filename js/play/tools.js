// 道具の欄（テスト。12/11 本人）：持ち物とは別に、釣りざお・斧・つるはし・じょうろ・スコップを出す。
//   どれも Lv1 から。島コインと素材でレベルを上げる（{ t: 'tlv', tool, lv } を工房の頼みとして送る。受け口の /shop/do・見本はその場だけ）。
//   決まり（値段・効き目）は js/workshop.js の TOOL_DEF・toolCost・toolFx。
import { toolCfg, toolLv, toolCost, toolFx, countOf, wsName } from '../workshop.js';
import { esc } from '../common.js';
import { icon } from '../icons.js';

const COIN_SVG = "<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 16 16' shape-rendering='crispEdges'><rect x='5' y='0' width='6' height='16' fill='#a86a10'/><rect x='0' y='5' width='16' height='6' fill='#a86a10'/><rect x='2' y='2' width='12' height='12' fill='#a86a10'/><rect x='1' y='3' width='14' height='10' fill='#a86a10'/><rect x='3' y='1' width='10' height='14' fill='#a86a10'/><rect x='5' y='1' width='6' height='14' fill='#f0b830'/><rect x='1' y='5' width='14' height='6' fill='#f0b830'/><rect x='3' y='2' width='10' height='12' fill='#f0b830'/><rect x='2' y='3' width='12' height='10' fill='#f0b830'/><rect x='4' y='3' width='8' height='10' fill='#ffd860'/><rect x='3' y='4' width='10' height='8' fill='#ffd860'/><rect x='4' y='2' width='3' height='1' fill='#fff2b8'/><rect x='2' y='4' width='1' height='3' fill='#fff2b8'/><rect x='8' y='7' width='1' height='4' fill='#b07818'/><rect x='5' y='11' width='6' height='1' fill='#b07818'/><rect x='6' y='5' width='2' height='1' fill='#b07818'/><rect x='5' y='6' width='2' height='1' fill='#b07818'/><rect x='9' y='5' width='2' height='1' fill='#b07818'/><rect x='10' y='6' width='1' height='1' fill='#b07818'/><rect x='8' y='6' width='1' height='1' fill='#b07818'/></svg>"; // 島コイン（js/play/arcade.js の COIN_SVG と同じ）
// じょうろ（icons/ に絵がないので、ここでドット絵。左上から光が当たる：左と上が明るく、右と下が暗い）
const CAN_SVG = "<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 16 16' shape-rendering='crispEdges'><rect x='5' y='2' width='6' height='1' fill='#134a63'/><rect x='4' y='3' width='1' height='3' fill='#134a63'/><rect x='11' y='3' width='1' height='3' fill='#134a63'/><rect x='2' y='6' width='11' height='9' fill='#134a63'/><rect x='3' y='7' width='9' height='7' fill='#2f8fbe'/><rect x='3' y='7' width='9' height='1' fill='#8fe0f4'/><rect x='3' y='8' width='2' height='5' fill='#5cc0e4'/><rect x='10' y='8' width='2' height='6' fill='#1f6f96'/><rect x='3' y='13' width='9' height='1' fill='#1f6f96'/><rect x='5' y='10' width='4' height='1' fill='#8fe0f4'/><rect x='13' y='9' width='1' height='3' fill='#134a63'/><rect x='14' y='7' width='1' height='3' fill='#134a63'/><rect x='13' y='10' width='1' height='1' fill='#5cc0e4'/><rect x='14' y='5' width='2' height='3' fill='#134a63'/><rect x='14' y='6' width='1' height='1' fill='#8fe0f4'/></svg>";
const COIN_URL = 'data:image/svg+xml,' + encodeURIComponent(COIN_SVG), CAN_URL = 'data:image/svg+xml,' + encodeURIComponent(CAN_SVG);
const imgOf = (k) => (k === 'can' ? CAN_URL : `icons/${k}.png`);
const USE = { rod: 'レア狙い', axe: '木を切る', pick: '石を掘る', can: '水やり', shovel: '宝探し' };
// 効き目の短い言葉（1 行に収まる長さ）
function fxWord(config, id, lv) {
  const f = toolFx(config, id, lv);
  if (id === 'rod') return `レア×${f.rare.toFixed(1)}・わく+${Math.round((f.bar - 1) * 100)}%`;
  if (id === 'shovel') return `掘れる所×${f.dig.toFixed(2).replace(/0$/, '')}`;
  return `${{ axe: '木材', pick: '石', can: '小麦' }[id]}のおまけ+${f.extra}`;
}

const CSS = `
.ptools[hidden]{display:none}
.ptools h2{display:flex;align-items:center;gap:6px;margin:0 0 4px;font-size:18px;white-space:nowrap}
.tl-top{display:flex;align-items:center;justify-content:space-between;gap:8px;margin:0 0 10px;white-space:nowrap}
.tl-top .muted{font-size:12px;overflow:hidden;text-overflow:ellipsis}
.tl-coin{display:inline-flex;align-items:center;gap:4px;padding:4px 10px;border-radius:999px;background:#fff4d6;font-weight:800;font-size:14px;color:#7a5200;flex:none}
.tl-coin img,.tl-cost img{width:18px;height:18px;image-rendering:pixelated}
.tl-row{display:grid;grid-template-columns:52px minmax(0,1fr) auto;grid-template-areas:"ic main main" "ic cost btn";align-items:center;gap:4px 10px;padding:10px 4px;border-top:1px solid #efe2c8}
.tl-ic{grid-area:ic;position:relative;width:52px;height:52px;border-radius:12px;background:linear-gradient(#fff8e6,#f3e2bd);box-shadow:inset 0 -3px 0 rgba(150,110,50,.18),0 2px 4px rgba(120,80,30,.18);display:flex;align-items:center;justify-content:center;align-self:start}
.tl-ic img{width:36px;height:36px;image-rendering:pixelated;filter:drop-shadow(1px 2px 0 rgba(90,60,20,.3))}
.tl-lv{position:absolute;right:-4px;bottom:-5px;padding:1px 6px;border-radius:999px;background:#5a8a2e;color:#fff;font-size:11px;font-weight:900;box-shadow:0 2px 0 #3a5e1a;white-space:nowrap}
.tl-main{grid-area:main;min-width:0}
.tl-name{display:flex;align-items:baseline;gap:6px;font-weight:900;font-size:15px;white-space:nowrap}
.tl-name small{font-weight:700;font-size:11px;color:#9a7a50}
.tl-fx{font-size:12px;color:#5a4a2a;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.tl-cost{grid-area:cost;display:flex;flex-wrap:wrap;gap:4px 10px;font-size:12px;font-weight:700;color:#5a4a2a}
.tl-cost span{display:inline-flex;align-items:center;gap:3px;white-space:nowrap}
.tl-cost .no{color:#d0402a}
.tl-up{grid-area:btn;justify-self:end;min-height:40px;padding:0 12px;border:0;border-radius:999px;background:#e8a10c;color:#fff;font:inherit;font-weight:900;font-size:14px;white-space:nowrap;box-shadow:0 3px 0 #9a6400;cursor:pointer}
.tl-up:disabled{background:#d8cfbd;box-shadow:0 3px 0 #b0a690;cursor:default}
.tl-max{grid-area:btn;justify-self:end;font-size:12px;font-weight:900;color:#5a8a2e;white-space:nowrap}
.tl-msg{margin:8px 0 0;min-height:1.4em;font-size:13px;font-weight:700;color:#5a8a2e;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.tl-msg.err{color:#d0402a}
`;
let cssOn = false;

export function makeTools({ root, store, config, onChange }) {
  if (!cssOn) { cssOn = true; const s = document.createElement('style'); s.textContent = CSS; document.head.append(s); }
  let st = null, msg = '', err = false, busy = false;
  function render() {
    const T = toolCfg(config), L = { tools: (st && st.tools) || {} }, inv = (st && st.inv) || [], coin = (st && st.coin) || 0;
    root.innerHTML = `<h2>${icon('hammer', { size: 20 })}<span>道具</span></h2>` +
      `<div class="tl-top"><span class="muted">島コインと素材でレベルを上げる</span><span class="tl-coin"><img src="${COIN_URL}" alt="島コイン"><b>${coin}</b></span></div>` +
      T.list.map((d) => {
        const lv = toolLv(L, d.id), c = toolCost(config, d.id, lv);
        const can = c && coin >= c.coin && c.items.every(([it, n]) => countOf(inv, it) >= n);
        const cost = c ? `<span class="${coin >= c.coin ? '' : 'no'}"><img src="${COIN_URL}" alt="島コイン">${c.coin}</span>` + c.items.map(([it, n]) => { const h = countOf(inv, it); return `<span class="${h >= n ? '' : 'no'}"><img src="icons/${esc(it)}.png" alt="">${esc(wsName(config, it))} ${h}/${n}</span>`; }).join('') : '';
        return `<div class="tl-row" data-tool="${d.id}"><div class="tl-ic"><img src="${imgOf(d.icon)}" alt=""><b class="tl-lv">Lv${lv}</b></div>` +
          `<div class="tl-main"><div class="tl-name">${esc(d.name)}<small>${USE[d.id] || ''}</small></div><div class="tl-fx">${c ? `次：${fxWord(config, d.id, lv + 1)}` : `最高：${fxWord(config, d.id, lv)}`}</div></div>` +
          (c ? `<button type="button" class="tl-up" data-up="${d.id}" data-lv="${lv + 1}"${can && !busy ? '' : ' disabled'}>Lv${lv + 1} にする</button><div class="tl-cost">${cost}</div>` : '<span class="tl-max">いちばん上</span>') + '</div>';
      }).join('') +
      `<p class="tl-msg${err ? ' err' : ''}">${esc(msg)}</p>`;
  }
  root.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-up]'); if (!b || busy) return;
    busy = true; render();
    try { const r = await store.shopDo({ t: 'tlv', tool: b.dataset.up, lv: Number(b.dataset.lv) }); st = r; msg = `${r.text}しました`; err = false; if (onChange) onChange(r); }
    catch (x) { msg = x.message || 'できませんでした'; err = true; }
    busy = false; render();
  });
  const api = {
    async refresh() { try { st = await store.shop(); if (onChange) onChange(st); } catch (e) { msg = e.message; err = true; } render(); },
    get state() { return st; },
  };
  render();
  return api;
}

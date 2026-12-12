// 村人の持ち物（検索のカード・自分の村人・くわしいページで共通。DOM は使わず HTML の文字を返す）
// 枠はない（12/12 本人）。持っている物だけを、種類ごとに 1 つ並べる。

// 持っている物 [{ item, n } か { item, dur, max }]（同じ物は 1 つにまとめる）
export function ownList(L) {
  const out = [], at = {};
  for (const s of (L && L.inv) || []) {
    if (!s) continue;
    if (s.dur !== undefined) { out.push(s); continue; }
    if (!(s.n > 0)) continue;
    if (at[s.item]) at[s.item].n += s.n; else out.push(at[s.item] = { item: s.item, n: s.n });
  }
  return out;
}

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// 耐久の色（多い 緑・半分より下 黄・少ない 赤）
const durColor = (k) => (k > 0.5 ? '#4ec04e' : k > 0.2 ? '#e0c040' : '#d84a3a');

// 1 つの物 → { html, tip }
export function slotCell(s, items) {
  const it = items[s.item] || { name: s.item };
  const tool = s.dur !== undefined && s.max;
  const html = `<img class="pixel" src="icons/${esc(s.item)}.png" alt="" onerror="this.style.visibility='hidden'">` +
    (s.n > 1 ? `<span class="n">${s.n}</span>` : '') +
    (tool ? `<span class="dur"><i style="width:${Math.max(0, Math.min(100, (s.dur / s.max) * 100))}%;background:${durColor(s.dur / s.max)}"></i></span>` : '');
  const tip = it.name + (s.n > 1 ? ` ${s.n} 個` : '') + (tool ? `（耐久 ${s.dur}/${s.max}）` : '');
  return { html, tip };
}

// 検索のカード用の小さな並び
export function slotsHtml(L, config) {
  const items = config.items || {}, list = ownList(L);
  if (!list.length) return '<span class="muted">まだ何も持っていません</span>';
  return '<div class="islots">' + list.map((s) => { const c = slotCell(s, items); return `<span class="islot" title="${esc(c.tip)}" aria-label="${esc(c.tip)}">${c.html}</span>`; }).join('') + '</div>';
}

'use strict';
// 村人の持ち物・レベル（sim.js とテストで共通）
// 枠はない（12/12 本人「インベントリの枠の機能はなくしたはず」）。持ち物は種類ごとに 1 つにまとめ、1 種類 KIND_MAX 個まで持てる。

const TOOLS = { axe: '斧', pickaxe: 'つるはし', hoe: 'くわ', shovel: 'シャベル', sword: '剣', fishing_rod: '釣りざお' };
// 道具の種類（wood_pickaxe → pickaxe）と段階（wood / stone / iron）
const toolKind = (item) => { if (!item) return null; const m = /^(?:(wood|stone|iron|gold|diamond)_)?(axe|pickaxe|hoe|shovel|sword|fishing_rod)$/.exec(item); return m ? m[2] : null; };
const toolTier = (item) => { const m = /^(wood|stone|iron|gold|diamond)_/.exec(item || ''); return m ? m[1] : toolKind(item) ? 'wood' : 'hand'; };

// レベル L に届くのに要る経験値の合計
function xpForLevel(L, cfg) { return L <= 1 ? 0 : Math.round(cfg.xpBase * Math.pow(L - 1, cfg.xpExp)); }
function levelFor(xp, cfg) { let L = 1; while (L < cfg.maxLevel && xp >= xpForLevel(L + 1, cfg)) L++; return L; }

// ---------- 持ち物 ----------
const KIND_MAX = 999; // 1 種類に持てる数（js/workshop.js の WS_MAX と同じ）
const isTool = (it) => !!(it && toolKind(it.item));
// 同じ物は 1 つにまとめ、空きをつめる（前の形の、枠ごとに分かれた持ち物もここでそろう。数は減らさない）
function tidy(inv) {
  const out = [], at = {};
  for (const s of inv) {
    if (!s) continue;
    if (isTool(s) || s.dur !== undefined || !(s.n > 0)) { if (isTool(s) || s.dur !== undefined) out.push(s); continue; }
    if (at[s.item]) at[s.item].n += s.n; else { at[s.item] = { ...s }; out.push(at[s.item]); }
  }
  inv.length = 0; inv.push(...out);
  return inv;
}
const countOf = (inv, item) => inv.reduce((a, s) => (s && s.item === item && !isTool(s) ? a + (s.n || 0) : a), 0);
const canFit = (inv, item) => countOf(inv, item) < KIND_MAX;
const put = (inv, o) => { const i = inv.findIndex((s) => !s); if (i >= 0) inv[i] = o; else inv.push(o); };
// 入れて、入らなかった数（1 種類 KIND_MAX 個をこえた分）を返す
function addItem(inv, item, n) {
  const k = Math.max(0, Math.min(n, KIND_MAX - countOf(inv, item)));
  if (k > 0) { const s = inv.find((x) => x && x.item === item && !isTool(x)); if (s) s.n += k; else put(inv, { item, n: k }); }
  return n - k;
}
// tool は種類（axe / pickaxe / hoe）か、道具の名前（stone_axe など）
const sameTool = (s, tool) => s && (s.item === tool || (toolKind(s.item) && toolKind(s.item) === tool));
function hasTool(inv, tool) { return inv.some((s) => sameTool(s, tool)); }
function getTool(inv, kind) { return inv.find((s) => sameTool(s, kind)) || null; }
function removeTool(inv, kind) { const i = inv.findIndex((s) => sameTool(s, kind)); if (i >= 0) inv[i] = null; }
function addTool(inv, tool, dur) { put(inv, { item: tool, dur, max: dur }); return true; }
// 道具を 1 回使う。こわれたら true
function useTool(inv, tool) {
  const s = inv.find((x) => sameTool(x, tool));
  if (!s) return false;
  s.dur -= 1;
  if (s.dur <= 0) { inv[inv.indexOf(s)] = null; return true; }
  return false;
}
// 道具以外をぜんぶ出す（倉庫へ置く）
function unload(inv) {
  const out = {};
  for (let i = 0; i < inv.length; i++) {
    const s = inv[i];
    if (s && !isTool(s)) { out[s.item] = (out[s.item] || 0) + s.n; inv[i] = null; }
  }
  // 道具を前へ詰める
  const tools = inv.filter(Boolean);
  for (let i = 0; i < inv.length; i++) inv[i] = tools[i] || null;
  return out;
}
const countItems = (inv) => inv.reduce((a, s) => (s && !isTool(s) ? a + s.n : a), 0);

module.exports = { KIND_MAX, tidy, TOOLS, toolKind, toolTier, getTool, removeTool, xpForLevel, levelFor, canFit, addItem, hasTool, addTool, useTool, unload, countItems, isTool };

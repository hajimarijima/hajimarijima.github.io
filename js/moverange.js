// 村人を動かす範囲（町の画面の「設定」）。人が増えても重くならないように、カメラの見ている所（controls.target）の近くの村人だけ歩かせる。
//   範囲の外の村人は、その場で止まる（消さない。遠くの小さな姿なので止まっていても目立たない。近づくと続きから動く）。
//   人数が MOVE_MIN_PEOPLE 人より少ない間は、どの範囲でも全員動く（今の島の見た目は変わらない）。
//   えらんだ範囲はこの端末に覚える（localStorage の town.moveRange）。既定は「近く」。
export const MOVE_RANGES = [
  { id: 'near', label: '近く', r: 60 },
  { id: 'normal', label: 'ふつう', r: 120 },
  { id: 'wide', label: '広く', r: 240 },
  { id: 'all', label: 'ぜんぶ', r: Infinity },
];
export const MOVE_KEY = 'town.moveRange', MOVE_DEFAULT = 'near', MOVE_MIN_PEOPLE = 200;
const byId = (id) => MOVE_RANGES.find((m) => m.id === id) || MOVE_RANGES.find((m) => m.id === MOVE_DEFAULT);
export function getMoveRange(get = (k) => { try { return localStorage.getItem(k); } catch (e) { return null; } }) { return byId(get(MOVE_KEY)).id; }
export function setMoveRange(id, set = (k, v) => { try { localStorage.setItem(k, v); } catch (e) { /* 覚えられなくても切りかえる */ } }) { const m = byId(id); set(MOVE_KEY, m.id); return m.id; }
// 動かす半径（ブロックの単位。viewK は町の画面のカメラの遠さの倍率）。人が少ない間は Infinity（全員）
export function moveRadius(id, count, viewK = 1) {
  if (!(count >= MOVE_MIN_PEOPLE)) return Infinity;
  const r = byId(id).r;
  return Number.isFinite(r) ? r * Math.max(1, viewK) : Infinity;
}
// この人を動かすか（cx, cz：カメラの見ている所）
export function movesAt(x, z, cx, cz, radius) {
  if (!Number.isFinite(radius)) return true;
  const dx = x - cx, dz = z - cz;
  return dx * dx + dz * dz <= radius * radius;
}

// ---------- 設定のボタンとパネル（町の画面の上のカードの「設定」） ----------
export function setupMoveSettings(onChange) {
  if (typeof document === 'undefined') return;
  const b = document.getElementById('setbtn');
  if (!b) return;
  const panel = document.createElement('div');
  panel.className = 'setpanel'; panel.id = 'setpanel'; panel.hidden = true;
  panel.setAttribute('role', 'dialog'); panel.setAttribute('aria-labelledby', 'setpanel-t');
  panel.innerHTML = '<p class="sp-title" id="setpanel-t">村人を動かす範囲</p>' +
    `<div class="sp-seg" role="radiogroup" aria-labelledby="setpanel-t">${MOVE_RANGES.map((m) => `<button type="button" role="radio" data-range="${m.id}">${m.label}</button>`).join('')}</div>` +
    '<p class="sp-note"><span class="nw">せまいほど軽くなります。</span><span class="nw">範囲の外の村人は、その場で休みます。</span></p>';
  document.body.append(panel);
  const mark = () => { const cur = getMoveRange(); for (const x of panel.querySelectorAll('[data-range]')) x.setAttribute('aria-checked', x.dataset.range === cur ? 'true' : 'false'); };
  const place = () => {
    const r = b.getBoundingClientRect(), w = Math.min(320, innerWidth - 16);
    panel.style.width = w + 'px';
    panel.style.left = Math.max(8, Math.min(innerWidth - w - 8, r.right - w)) + 'px';
    panel.style.top = (r.bottom + 8) + 'px';
  };
  const open = (on) => { panel.hidden = !on; b.setAttribute('aria-expanded', on ? 'true' : 'false'); if (on) { mark(); place(); } };
  b.setAttribute('aria-expanded', 'false'); b.setAttribute('aria-controls', 'setpanel');
  b.addEventListener('click', (e) => { e.stopPropagation(); open(panel.hidden); });
  panel.addEventListener('click', (e) => {
    e.stopPropagation();
    const x = e.target.closest('[data-range]'); if (!x) return;
    setMoveRange(x.dataset.range); mark(); if (onChange) onChange(getMoveRange());
  });
  document.addEventListener('click', () => open(false));
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') open(false); });
  addEventListener('resize', () => { if (!panel.hidden) place(); });
  if (/[?&]settings=1/.test(location.search)) open(true); // 確かめ用：開いた状態で始める
}

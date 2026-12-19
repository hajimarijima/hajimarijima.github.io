// 対戦のスマホのボタン：大きさと置き場所を自分で変える（12/19 本人「ボタンのサイズとかボタンの位置を設定できるように」）。
//   設定を開く → 舞台の上に編集の幕。ボタン・スティックを指でドラッグして動かす。選んだ物の大きさは下のつまみ（−・＋）で変える。
//   「元に戻す」＝はじめの並び。「保存」＝この端末に覚える（localStorage。縦と横で別々）。
//   画面（舞台）の外・上の体力の札・ほかのボタンと重なる所へは動かない・大きくならない（UI の重なり 0）。
//   置き場所は舞台の幅・高さに対する割合で持つ。舞台の大きさが変わって重なる時は、はじめの並びに戻して出す。
export const PAD_KEY = 'town.pvp.pad.'; // + 'v'（縦）か 'h'（横）
const NAME = { stick: 'スティック', atk: '弱', strong: '強', skill: 'スキル', jump: 'ジャンプ', guard: 'ガード' };
const S_MIN = 0.6, S_MAX = 1.6, GAP = 4, EDGE = 2;
const ls = { get(k) { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } }, set(k, v) { try { if (v) localStorage.setItem(k, JSON.stringify(v)); else localStorage.removeItem(k); } catch {} } };
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

// stage：.pv-stage・pad：.pv-pad。onOpen・onClose：開いている間は戦いを止める
export function padLayout(stage, pad, { onOpen = () => {}, onClose = () => {} } = {}) {
  const stick = pad.querySelector('.pv-stick'), base = pad.querySelector('.pv-base'), knob = pad.querySelector('.pv-knob');
  const btns = [...pad.querySelectorAll('.pv-b')];
  const ids = ['stick', ...btns.map((b) => b.dataset.k)];
  const el = (id) => (id === 'stick' ? base : btns.find((b) => b.dataset.k === id));
  const BASE0 = 108; // スティックの台のはじめの大きさ（css の .pv-base）
  const orient = () => (innerHeight >= innerWidth ? 'v' : 'h');
  const size = () => ({ W: pad.clientWidth, H: pad.clientHeight });
  const rad = (id, s) => (id === 'stick' ? BASE0 / 2 : el(id).offsetWidth / 2) * s;
  let ed = null; // 編集中：{ L, sel, box }

  // 上の札（体力）・編集の帯の下から使える
  function topLimit() {
    const pr = pad.getBoundingClientRect(); let y = 0;
    for (const q of [stage.querySelector('.pv-hud'), ed && ed.box.querySelector('.pv-edbar')]) if (q) { const r = q.getBoundingClientRect(); if (r.height) y = Math.max(y, r.bottom - pr.top); }
    return y;
  }
  function valid(L, only = null) {
    const { W, H } = size(), top = topLimit();
    for (const id of ids) {
      if (only && id !== only) continue;
      const c = L[id], r = rad(id, c.s);
      if (c.x - r < EDGE || c.x + r > W - EDGE || c.y - r < top + EDGE || c.y + r > H - EDGE) return false;
    }
    for (let i = 0; i < ids.length; i++) for (let j = i + 1; j < ids.length; j++) {
      if (only && ids[i] !== only && ids[j] !== only) continue;
      const a = L[ids[i]], b = L[ids[j]];
      if (Math.hypot(a.x - b.x, a.y - b.y) < rad(ids[i], a.s) + rad(ids[j], b.s) + GAP) return false;
    }
    return true;
  }
  // 形を当てる（L＝null ははじめの並び＝css のまま）
  function put(L) {
    if (!L) {
      pad.classList.remove('cus');
      for (const b of btns) { b.style.left = b.style.top = b.style.scale = ''; }
      stick.style.left = stick.style.top = stick.style.width = stick.style.height = '';
      base.style.left = base.style.bottom = base.style.width = base.style.height = ''; knob.style.scale = '';
      return;
    }
    pad.classList.add('cus');
    for (const b of btns) { const c = L[b.dataset.k], w = b.offsetWidth; b.style.left = `${c.x - w / 2}px`; b.style.top = `${c.y - w / 2}px`; b.style.scale = String(c.s); }
    const c = L.stick, bw = BASE0 * c.s, { W, H } = size(), z = Math.min(Math.max(240, bw * 2.4), W, H); // 指を置くとスティックが出る場所：台のまわり
    const l = clamp(c.x - z / 2, 0, W - z), t = clamp(c.y - z / 2, 0, H - z);
    Object.assign(stick.style, { left: `${l}px`, top: `${t}px`, width: `${z}px`, height: `${z}px` });
    Object.assign(base.style, { width: `${bw}px`, height: `${bw}px`, left: `${c.x - l - bw / 2}px`, bottom: `${t + z - c.y - bw / 2}px` });
    knob.style.scale = String(c.s);
  }
  // はじめの並び（css のまま）を測る
  function defaults() {
    const keep = pad.classList.contains('cus') ? read() : null; put(null);
    const pr = pad.getBoundingClientRect(), L = {};
    for (const id of ids) { const r = el(id).getBoundingClientRect(); L[id] = { x: r.left + r.width / 2 - pr.left, y: r.top + r.height / 2 - pr.top, s: 1, d: 1 }; }
    if (keep) put(keep);
    return L;
  }
  const read = () => { const L = {}, pr = pad.getBoundingClientRect(); for (const id of ids) { const r = el(id).getBoundingClientRect(); L[id] = { x: r.left + r.width / 2 - pr.left, y: r.top + r.height / 2 - pr.top, s: id === 'stick' ? base.offsetWidth / BASE0 : +(el(id).style.scale || 1) }; } return L; };
  // 覚えた形（割合）→ 今の舞台の px。合わない（はみ出す・重なる）時は null
  function load() {
    const v = ls.get(PAD_KEY + orient()); if (!v || typeof v !== 'object') return null;
    const { W, H } = size(), L = {};
    for (const id of ids) { const c = v[id]; if (!c || !isFinite(c.x) || !isFinite(c.y)) return null; L[id] = { x: c.x * W, y: c.y * H, s: clamp(+c.s || 1, S_MIN, S_MAX) }; }
    return valid(L) ? L : null;
  }
  function apply() { if (ed) return; put(load()); }

  // ---------- 編集 ----------
  function open() {
    if (ed) return;
    const box = document.createElement('div'); box.className = 'pv-ed';
    box.innerHTML = `<div class="pv-edbar"><div class="pv-edr"><b>ボタンの設定</b><span class="pv-sp"></span><button type="button" class="pv-edb" data-a="reset">元に戻す</button><button type="button" class="pv-edb ok" data-a="save">保存</button></div>
      <div class="pv-edr"><span class="pv-edn" id="pvedn"></span><button type="button" class="pv-eds" data-a="minus" aria-label="小さく">−</button><input type="range" class="pv-edrg" id="pvedrg" min="${S_MIN * 100}" max="${S_MAX * 100}" step="5" aria-label="大きさ"><button type="button" class="pv-eds" data-a="plus" aria-label="大きく">＋</button><span class="pv-edv" id="pvedv"></span></div></div>`;
    stage.append(box); pad.classList.add('edit');
    ed = { box, sel: 'atk', L: null };
    ed.L = load() || defaults(); // 今の向き・大きさで覚えた形（無い・合わない時ははじめの並び）
    for (const id of ids) delete ed.L[id].d;
    const rg = box.querySelector('#pvedrg');
    const show = () => { for (const id of ids) el(id).classList.toggle('pv-sel', id === ed.sel); box.querySelector('#pvedn').textContent = NAME[ed.sel] || ed.sel; rg.value = Math.round(ed.L[ed.sel].s * 100); box.querySelector('#pvedv').textContent = `${Math.round(ed.L[ed.sel].s * 100)}%`; };
    const resize = (s) => { // 大きくしてはみ出す・重なる時は、入るところまで
      const c = ed.L[ed.sel], s0 = c.s; s = clamp(s, S_MIN, S_MAX);
      const dir = Math.sign(s - s0); c.s = s;
      while (!valid(ed.L, ed.sel) && dir > 0 && c.s > s0) c.s = Math.max(s0, c.s - 0.01);
      if (!valid(ed.L, ed.sel) && dir > 0) c.s = s0;
      put(ed.L); show();
    };
    rg.addEventListener('input', () => resize(rg.value / 100));
    box.addEventListener('click', (e) => {
      const a = e.target.closest('[data-a]'); if (!a) return; a.blur();
      if (a.dataset.a === 'minus') resize(ed.L[ed.sel].s - 0.1);
      else if (a.dataset.a === 'plus') resize(ed.L[ed.sel].s + 0.1);
      else if (a.dataset.a === 'reset') { ed.L = defaults(); for (const id of ids) delete ed.L[id].d; ed.def = true; put(null); show(); }
      else if (a.dataset.a === 'save') close(true);
    });
    // ドラッグ：さわった所にいちばん近いボタン（またはスティック）を動かす。はみ出す・重なる時は、その向きへは動かない
    let drag = null;
    box.addEventListener('pointerdown', (e) => {
      if (e.target.closest('.pv-edbar')) return;
      const pr = pad.getBoundingClientRect(), px = e.clientX - pr.left, py = e.clientY - pr.top;
      let best = null, bd = 1e9;
      for (const id of ids) { const c = ed.L[id], d = Math.hypot(px - c.x, py - c.y) - rad(id, c.s); if (d < bd) { bd = d; best = id; } }
      if (!best || bd > 14) return;
      ed.sel = best; ed.def = false; show();
      drag = { id: e.pointerId, ox: ed.L[best].x - px, oy: ed.L[best].y - py };
      try { box.setPointerCapture(e.pointerId); } catch {}
      e.preventDefault();
    });
    box.addEventListener('pointermove', (e) => {
      if (!drag || e.pointerId !== drag.id) return;
      const pr = pad.getBoundingClientRect(), c = ed.L[ed.sel], { W, H } = size(), r = rad(ed.sel, c.s), top = topLimit();
      const nx = clamp(e.clientX - pr.left + drag.ox, r + EDGE, W - r - EDGE), ny = clamp(e.clientY - pr.top + drag.oy, top + r + EDGE, H - r - EDGE);
      const x0 = c.x, y0 = c.y;
      for (const [x, y] of [[nx, ny], [nx, y0], [x0, ny]]) { c.x = x; c.y = y; if (valid(ed.L, ed.sel)) break; c.x = x0; c.y = y0; }
      put(ed.L);
    });
    const up = (e) => { if (drag && e.pointerId === drag.id) drag = null; };
    box.addEventListener('pointerup', up); box.addEventListener('pointercancel', up);
    put(ed.L); show(); onOpen();
  }
  function close(save) {
    if (!ed) return;
    if (save && valid(ed.L)) {
      const { W, H } = size(), v = {};
      for (const id of ids) { const c = ed.L[id]; v[id] = { x: +(c.x / W).toFixed(4), y: +(c.y / H).toFixed(4), s: +c.s.toFixed(2) }; }
      ls.set(PAD_KEY + orient(), ed.def ? null : v);
    }
    for (const id of ids) el(id).classList.remove('pv-sel');
    pad.classList.remove('edit'); ed.box.remove(); ed = null;
    apply(); onClose();
  }
  const ro = new ResizeObserver(() => { if (ed) { ed.L = load() || defaults(); for (const id of ids) delete ed.L[id].d; put(ed.L); } else apply(); });
  ro.observe(pad);
  const onRs = () => { if (!ed) apply(); }; window.addEventListener('resize', onRs); // 向きを変えた時（念のため）
  apply();
  return { open, close, toggle: () => (ed ? close(false) : open()), editing: () => !!ed, apply, dispose() { ro.disconnect(); window.removeEventListener('resize', onRs); } };
}

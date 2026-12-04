// 遊ぶ（play.html）の「探索」：3 つ目の島の山の洞窟。村人が 200 人になって洞窟が開くまでは、タブごと出さない（js/play/main.js）。
//   1 日 1 回。開いている階から 1 つ選び、分かれ道を 3 回選ぶ（左の道・まっすぐ・下へ）。選んだ道はまとめて受け口へ送り、
//   受け口が結果を決める（js/workshop.js の caveRun）。画面は、1 つずつ出来事をめくって見せるだけ。
//   地底湖の魚は、水面を泳ぐ黒い魚影をタップしてねらう（どの魚が釣れるかは受け口が決めた物）。
import { esc } from '../common.js';
import { icon } from '../icons.js';
import { leftOf, leftWord } from './rules.js';
import { caveCfg, caveFloorDef, caveFloorName, caveDeepest, CAVE_PATHS, CAVE_PATH_NAME } from '../workshop.js';

const KIND = {
  ore: { t: '鉱石を見つけた', ic: 'pickaxe' },
  fish: { t: '地底湖で釣れた', ic: 'fish' },
  chest: { t: '古い宝箱があった', ic: 'gift' },
  foe: { t: '魔物が出た', ic: 'swords' },
  none: { t: '何もなかった', ic: 'footprints' },
};

export function makeCave({ root, store, config, cave, guest, mode }) {
  const CV = caveCfg(config), items = config.items || {};
  const nm = (it) => (items[it] || {}).name || it;
  const deepest = caveDeepest(config, cave);
  const S = { floor: deepest, path: [], run: null, step: -1, busy: false, err: '' };
  const itemTag = ([it, n]) => `<span class="tag"><img class="pixel" src="icons/${esc(it)}.png" alt="" width="20" height="20">${esc(nm(it))}${n > 1 ? ` ×${n}` : ''}</span>`;

  async function render() {
    const day = await store.today(), ex = day.explore;
    const need = cave && cave.need, prog = Math.max(0, (cave && cave.prog) || 0);
    let h = `<h2>${icon('pickaxe', { size: 20 })}<span>洞窟の探索</span></h2>` +
      `<p class="muted cv-lead">山の斜面の洞窟。地下 ${deepest} 階まで開いています</p>` +
      (need ? `<div class="cv-prog"><span class="cb-t">みんなの探索度 <b>${prog}</b> / ${need}</span><span class="cb-bar"><i style="width:${Math.min(100, (prog / need) * 100)}%"></i></span></div>` : '');
    h += `<p class="cv-in"><a class="btn sub" href="cave.html${mode === 'demo' ? '?demo=1' : ''}">洞窟の中を見る</a></p>`;
    if (guest) { root.innerHTML = h + `<p class="muted">つながると、自分の村人で探索できます（1 日 ${CV.perDay} 回）。</p>`; return; }
    // 回数（釣り・おてつだい・宝探しと同じ形。毎朝 0:00 に戻る）
    h += `<p class="cv-left"><span class="chip">${leftWord(leftOf(day, { explorePerDay: CV.perDay }, 'explore'))}</span></p>`;
    if (S.run) { root.innerHTML = h + runView(); bindRun(); return; }
    if (ex && ex.n >= CV.perDay) {
      root.innerHTML = h + `<div class="cv-done"><p><b>きょうの探索はおしまい</b>（${esc(caveFloorName(config, ex.f))}）</p>` +
        ((ex.items || []).length ? `<div class="pcatch">${ex.items.map(itemTag).join('')}</div>` : '<p class="muted">持ち帰った物はありませんでした。</p>') +
        `<p class="muted">また明日。</p></div>`;
      return;
    }
    // 階を選ぶ → 道を 3 回選ぶ
    h += `<div class="cv-floors" role="group" aria-label="階">${Array.from({ length: deepest }, (_, i) => i + 1).map((f) => `<button type="button" class="cv-f${f === S.floor ? ' on' : ''}" data-f="${f}" title="${esc(caveFloorDef(config, f).name)}">地下${f}階</button>`).join('')}</div>`;
    const k = S.path.length;
    h += `<div class="cv-way"><div class="cv-scene" aria-hidden="true">${forkArt(k)}</div>` +
      `<p class="cv-q">${esc(caveFloorDef(config, S.floor).name)}・${k < CV.steps ? `分かれ道 ${k + 1} / ${CV.steps}` : 'この道で進みます'}</p>` +
      `<p class="cv-trail">${S.path.length ? S.path.map((p, i) => `<span class="tag">${i + 1}. ${CAVE_PATH_NAME[p]}</span>`).join('') : '<span class="muted">左の道は鉱石、下へは魔物も多いが深い鉱石</span>'}</p>` +
      (k < CV.steps
        ? `<div class="cv-paths">${CAVE_PATHS.map((p) => `<button type="button" class="btn cv-p" data-p="${p}">${esc(CAVE_PATH_NAME[p])}</button>`).join('')}</div>`
        : `<div class="cv-paths"><button type="button" class="btn sub cv-back">選びなおす</button><button type="button" class="btn cv-go"${S.busy ? ' disabled' : ''}>${icon('pickaxe', { size: 18 })}<span>出発する</span></button></div>`) +
      (S.err ? `<p class="err">${esc(S.err)}</p>` : '') + '</div>';
    h += `<p class="muted cv-note">魔物に負けると、持ち物は半分で帰ります${mode === 'demo' ? '（見本）' : ''}</p>`;
    root.innerHTML = h;
    root.querySelectorAll('.cv-f').forEach((b) => b.addEventListener('click', () => { S.floor = +b.dataset.f; S.path = []; render(); }));
    root.querySelectorAll('.cv-p').forEach((b) => b.addEventListener('click', () => { if (S.path.length < CV.steps) S.path.push(b.dataset.p); render(); }));
    root.querySelector('.cv-back')?.addEventListener('click', () => { S.path = []; render(); });
    root.querySelector('.cv-go')?.addEventListener('click', go);
  }
  async function go() {
    if (S.busy) return;
    S.busy = true; S.err = ''; render();
    try { S.run = await store.explore(S.floor, S.path.slice()); S.step = 0; }
    catch (e) { S.err = e.message || 'うまく送れませんでした'; }
    S.busy = false; render();
  }
  // 結果：1 つずつめくる
  function runView() {
    const R = S.run, i = S.step, s = R.steps[i];
    if (!s) {
      return `<div class="cv-end"><h3>${R.lost ? '魔物に負けて、急いで帰ってきた' : '探索から帰ってきた'}</h3>` +
        (R.items.length ? `<p>${R.lost ? '持ち物は半分になりました。' : ''}持ち帰った物（持ち物に入ります）</p><div class="pcatch">${R.items.map(itemTag).join('')}</div>` : '<p class="muted">持ち帰った物はありませんでした。</p>') +
        `<button type="button" class="btn cv-close">おしまい</button></div>`;
    }
    const K = KIND[s.kind] || KIND.none;
    const title = s.kind === 'foe' ? `${esc(s.foeName || '魔物')}が出た！` : s.kind === 'fish' && !S.cast ? '地底湖に魚影が見える' : K.t;
    let body = '';
    if (s.kind === 'foe') body = `<p>${s.win ? '追いはらった！' : '負けてしまった…'}</p>`;
    if (s.kind === 'fish' && !S.cast) body = `<p class="cv-hint">水面を泳ぐ魚影をタップしてねらおう</p><canvas class="cv-lake" width="320" height="150"></canvas>`;
    const show = s.kind !== 'fish' || S.cast;
    return `<div class="cv-ev cv-${s.kind}"><p class="cv-step">分かれ道 ${i + 1}：${esc(CAVE_PATH_NAME[s.path])}</p><div class="cv-ic">${icon(K.ic, { size: 34 })}</div><h3>${title}</h3>${body}` +
      (show && s.items.length ? `<div class="pcatch">${s.items.map(itemTag).join('')}${s.cm ? `<span class="tag hot">${s.cm}cm</span>` : ''}</div>` : '') +
      (show ? `<button type="button" class="btn cv-next">${i + 1 < R.steps.length ? '次の道へ' : '帰る'}</button>` : '') + '</div>';
  }
  let raf = 0;
  function bindRun() {
    cancelAnimationFrame(raf);
    root.querySelector('.cv-next')?.addEventListener('click', () => { S.step++; S.cast = false; render(); });
    root.querySelector('.cv-close')?.addEventListener('click', () => { S.run = null; S.path = []; render(); });
    const cv = root.querySelector('.cv-lake');
    if (cv) lake(cv);
  }
  // 地底湖：暗い水面に、魚影（黒い楕円と尾）が 3 匹ゆっくり回る。タップした所に近い魚影をねらうと、浮きが沈んで釣れる
  function lake(cv) {
    const g = cv.getContext('2d'), W = cv.width, H = cv.height;
    const fish = [[0.3, 0.45, 46, 0.5, 1.2], [0.62, 0.55, 34, -0.7, 0.9], [0.48, 0.4, 26, 0.9, 0.7]].map(([cx, cy, r, w, sc], j) => ({ cx: cx * W, cy: cy * H, r, w, sc, a: j * 2.1 }));
    let t0 = performance.now(), hit = null, hitAt = 0;
    const pos = (f, t) => { const a = f.a + t * f.w; return { x: f.cx + Math.cos(a) * f.r, y: f.cy + Math.sin(a) * f.r * 0.45, d: Math.atan2(Math.cos(a) * f.r * 0.45 * Math.sign(f.w), -Math.sin(a) * f.r * Math.sign(f.w)) }; };
    function draw(now) {
      const t = (now - t0) / 1000;
      const gr = g.createRadialGradient(W / 2, H * 0.3, 10, W / 2, H / 2, W * 0.7); gr.addColorStop(0, '#2b5d7a'); gr.addColorStop(1, '#0c1d2b');
      g.fillStyle = gr; g.fillRect(0, 0, W, H);
      g.strokeStyle = 'rgba(160,220,255,.12)'; g.lineWidth = 1;
      for (let k = 0; k < 6; k++) { g.beginPath(); const y = 18 + k * 24 + Math.sin(t + k) * 3; g.moveTo(0, y); g.bezierCurveTo(W * 0.3, y - 4, W * 0.7, y + 4, W, y); g.stroke(); }
      for (const f of fish) {
        if (hit === f && now - hitAt > 500) continue; // 釣り上げた魚影は消える
        const p = pos(f, t); g.save(); g.translate(p.x, p.y); g.rotate(p.d); g.scale(f.sc, f.sc);
        g.fillStyle = 'rgba(3,8,14,.62)'; g.beginPath(); g.ellipse(0, 0, 16, 6, 0, 0, Math.PI * 2); g.fill();
        g.beginPath(); g.moveTo(-13, 0); g.lineTo(-24, 6); g.lineTo(-24, -6); g.closePath(); g.fill(); g.restore();
      }
      if (hit) { const p = pos(hit, t), k = Math.min(1, (now - hitAt) / 400); g.strokeStyle = `rgba(255,255,255,${1 - k})`; g.lineWidth = 2; g.beginPath(); g.arc(p.x, p.y, 8 + k * 26, 0, Math.PI * 2); g.stroke(); }
      if (hit && now - hitAt > 900) { S.cast = true; render(); return; }
      raf = requestAnimationFrame(draw);
    }
    cv.addEventListener('pointerdown', (e) => {
      if (hit) return;
      const r = cv.getBoundingClientRect(), x = ((e.clientX - r.left) / r.width) * W, y = ((e.clientY - r.top) / r.height) * H, t = (performance.now() - t0) / 1000;
      let best = null, bd = 1e9;
      for (const f of fish) { const p = pos(f, t), d = Math.hypot(p.x - x, p.y - y); if (d < bd) { bd = d; best = f; } }
      if (bd < 44) { hit = best; hitAt = performance.now(); }
    });
    raf = requestAnimationFrame(draw);
  }
  // 分かれ道の絵（3 つの穴。進んだ数だけ奥が暗くなる）
  function forkArt(k) {
    const dark = Math.min(0.85, 0.35 + k * 0.15);
    return `<svg viewBox="0 0 300 110" width="100%" height="110"><defs><radialGradient id="cvh" cx="50%" cy="60%" r="60%"><stop offset="0" stop-color="#000" stop-opacity="${dark + 0.1}"/><stop offset="1" stop-color="#000" stop-opacity="${dark - 0.2}"/></radialGradient></defs>` +
      '<rect width="300" height="110" rx="12" fill="#4b4640"/><path d="M0 0h300v18c-40 8-60-6-100 2s-70-8-110 0-60 4-90-4z" fill="#36322d"/><path d="M0 110h300v-16c-50-6-90 6-150 0s-100 6-150 0z" fill="#5d564d"/>' +
      [[60, 1], [150, 1.15], [240, 1]].map(([x, s]) => `<g transform="translate(${x} 66) scale(${s})"><ellipse rx="34" ry="30" fill="#2a2622"/><ellipse rx="27" ry="24" cy="3" fill="url(#cvh)"/><ellipse rx="27" ry="5" cy="25" fill="#3c3731"/></g>`).join('') +
      '<g fill="#f2b03a"><rect x="103" y="40" width="4" height="14" rx="1" fill="#7a5230"/><circle cx="105" cy="38" r="4"/><rect x="193" y="40" width="4" height="14" rx="1" fill="#7a5230"/><circle cx="195" cy="38" r="4"/></g></svg>';
  }
  return { render, state: S };
}

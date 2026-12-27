// コインを手に入れた時の演出（12/10 本人「コインが画面いっぱいに散らばって、上の表示に吸いこまれる」）。テストのゲーセン・ミッションで使う
//   coinBurst(target, n, src)：target（上のコインの表示）に向かって、画面のあちこちからコインが飛んでいく。数は n に合わせて 6〜28 こ
//   動きを減らす設定（prefers-reduced-motion）の端末では出さない
export function coinBurst(target, n, src) {
  if (!target || !src || typeof document === 'undefined' || !(n > 0)) return;
  if (window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const r = target.getBoundingClientRect(); if (!r.width) return;
  const tx = r.left + Math.min(r.width, 40) / 2, ty = r.top + r.height / 2, W = innerWidth, H = innerHeight;
  const k = Math.max(6, Math.min(28, Math.round(n / 2) + 5)), size = W < 500 ? 26 : 32;
  const layer = document.createElement('div');
  layer.style.cssText = 'position:fixed;inset:0;pointer-events:none;z-index:9999;overflow:hidden';
  document.body.append(layer);
  let left = k;
  for (let i = 0; i < k; i++) {
    const im = document.createElement('img'); im.src = src; im.alt = '';
    im.style.cssText = `position:absolute;left:0;top:0;width:${size}px;height:${size}px;image-rendering:pixelated;filter:drop-shadow(0 2px 2px rgba(80,50,0,.35));will-change:transform,opacity;opacity:0`;
    layer.append(im);
    // 画面のまん中あたりから、あちこちへぱっと散らばって、少し止まってから上の表示へ
    const sx = W / 2 + (Math.random() - 0.5) * 60, sy = H * 0.55 + (Math.random() - 0.5) * 40;
    const mx = W * (0.08 + Math.random() * 0.84), my = H * (0.18 + Math.random() * 0.7), rot = (Math.random() - 0.5) * 720;
    const at = (x, y, s, o, rz = 0) => ({ transform: `translate(${x - size / 2}px,${y - size / 2}px) scale(${s}) rotate(${rz}deg)`, opacity: o });
    const a = im.animate([at(sx, sy, 0.3, 0), at(mx, my, 1.1, 1, rot * 0.6), at(mx, my + 6, 1, 1, rot * 0.8), at(tx, ty, 0.55, 0.9, rot)],
      { duration: 1100 + Math.random() * 350, delay: i * 28, easing: 'cubic-bezier(.3,.6,.4,1)', fill: 'forwards' });
    a.onfinish = () => { im.remove(); if (--left === 0) { layer.remove(); target.animate([{ transform: 'scale(1)' }, { transform: 'scale(1.25)' }, { transform: 'scale(1)' }], { duration: 260 }); } };
  }
  setTimeout(() => layer.remove(), 4000); // 念のため
}

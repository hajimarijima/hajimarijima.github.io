// ダンジョンの背景（ボクセル風のドット絵）。小さな canvas に 1 マスずつ描いて、CSS で pixelated に大きく見せる。
//   戦闘：岩のブロックの壁・奥へ続くトンネル（奥ほど暗い）・天井のつらら石・地面の段・松明の明かり・鉱石の粒
//   地図：石だたみの床のタイル。どの画面も：暗い石の壁のタイル。戦闘の床と奥の壁にも使う（js/dungeon/stage3d.js）。
//   同じ絵は種から毎回同じに描く（1 度描いたら覚えておく）。
function rng(seed) { let h = 2166136261; for (const c of String(seed)) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return () => { h = (h + 0x6d2b79f5) | 0; let t = Math.imul(h ^ (h >>> 15), 1 | h); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const cache = {};
function canvas(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d'); g.imageSmoothingEnabled = false; return [c, g]; }
const px = (g, x, y, col, w = 1, h = 1) => { g.fillStyle = col; g.fillRect(x | 0, y | 0, w, h); };
// 色を明るく・暗く（k>1 で明るい）
function shade(hex, k) { const n = parseInt(hex.slice(1), 16); const f = (v) => Math.max(0, Math.min(255, Math.round(v * k))); return `rgb(${f(n >> 16)},${f((n >> 8) & 255)},${f(n & 255)})`; }

// 石のブロック 1 個（左上が明るく右下が暗い＝立体に見える）
function block(g, x, y, s, base) {
  px(g, x, y, base, s, s);
  px(g, x, y, shade(base, 1.28), s, 1); px(g, x, y, shade(base, 1.14), 1, s);
  px(g, x, y + s - 1, shade(base, 0.62), s, 1); px(g, x + s - 1, y, shade(base, 0.75), 1, s);
}
function ore(g, x, y, R) {
  const c = R() < 0.5 ? ['#7fd6ff', '#d9f6ff'] : R() < 0.6 ? ['#c79bff', '#f0e2ff'] : ['#f2c440', '#fff1b8'];
  px(g, x, y, c[0], 2, 1); px(g, x + 1, y + 1, c[0]); px(g, x, y, c[1]);
}
function torch(g, x, y) {
  px(g, x, y + 3, '#6b4a2a', 1, 5); px(g, x - 1, y + 2, '#3a2a1a', 3, 1);
  px(g, x - 1, y, '#ff9a2a', 3, 2); px(g, x, y - 1, '#ffd34a', 1, 2); px(g, x, y, '#fff3b0');
}
function glow(g, x, y, r, a) {
  const gr = g.createRadialGradient(x, y, 0, x, y, r);
  gr.addColorStop(0, `rgba(255,176,80,${a})`); gr.addColorStop(0.5, `rgba(255,130,50,${a * 0.4})`); gr.addColorStop(1, 'rgba(255,120,40,0)');
  g.globalCompositeOperation = 'lighter'; g.fillStyle = gr; g.fillRect(x - r, y - r, r * 2, r * 2); g.globalCompositeOperation = 'source-over';
}

// 戦闘の背景（縦長）。W×H は描く点の数
//   torch: false で松明を描かない（秘境ハンター。12/20 本人「松明もなくしてもらっていい」）
export function caveScene(W = 120, H = 210, seed = 'cave', { torch: withTorch = true } = {}) {
  const key = 'scene' + W + 'x' + H + seed + (withTorch ? '' : ':nt'); if (cache[key]) return cache[key];
  const [c, g] = canvas(W, H), R = rng(seed);
  const PAL = ['#2f2944', '#342d4b', '#2b2540', '#3a3352', '#30293f'];
  // 壁：ずらして積んだ石のブロック
  const S = 8;
  for (let y = -S; y < H; y += S) for (let x = ((y / S) & 1 ? -S / 2 : 0); x < W; x += S) {
    block(g, x, y, S, PAL[Math.floor(R() * PAL.length)]);
    if (R() < 0.06) ore(g, x + 2 + Math.floor(R() * 4), y + 2 + Math.floor(R() * 4), R);
  }
  // 奥へ続くトンネル：アーチの輪を重ね、奥ほど暗く
  const cx = W / 2, bottom = H * 0.8;
  const rings = [[1, '#1d1930'], [0.82, '#17142a'], [0.66, '#121021'], [0.5, '#0d0b18'], [0.34, '#090811']];
  for (const [s, col] of rings) {
    const hw = Math.round(W * 0.26 * s), top = Math.round(H * 0.2 + (1 - s) * H * 0.16), oy = top + hw;
    for (let y = top; y < bottom; y++) for (let x = cx - hw; x < cx + hw; x++) {
      if (y >= oy || (x + 0.5 - cx) ** 2 + (y + 0.5 - oy) ** 2 <= hw * hw) px(g, x, y, col);
    }
    // アーチの縁にブロックの段
    for (let a = 0; a <= Math.PI; a += 0.2) { const x = cx + Math.cos(a) * hw, y = oy - Math.sin(a) * hw; px(g, x - 1, y - 1, shade(col, 1.6), 2, 1); }
  }
  // 奥の明かり（トンネルの先がほんのり青い）
  const gr = g.createRadialGradient(cx, H * 0.55, 0, cx, H * 0.55, W * 0.12); gr.addColorStop(0, 'rgba(110,140,255,.28)'); gr.addColorStop(1, 'rgba(110,140,255,0)');
  g.fillStyle = gr; g.fillRect(0, 0, W, H);
  // 天井のつらら石
  for (let x = 0; x < W;) { const w = 3 + Math.floor(R() * 4), len = 4 + Math.floor(R() * 14); for (let i = 0; i < len; i++) { const ww = Math.max(1, Math.round(w * (1 - i / len))); px(g, x + (w - ww) / 2, i, i < 2 ? '#1a1626' : '#241f36', ww, 1); px(g, x + (w - ww) / 2, i, '#3a3352'); } x += w + 1 + Math.floor(R() * 5); }
  // 地面の段：奥の段と手前の段（上の面は明るく、前の面は暗い・ところどころこけ）
  const step = (y0, x0, x1, top, front) => {
    for (let x = x0; x < x1; x += 6) { const w = Math.min(6, x1 - x); px(g, x, y0, top, w, 3); px(g, x, y0, shade(top, 1.25), w, 1); px(g, x, y0 + 3, front, w, H - y0); px(g, x + w - 1, y0 + 3, shade(front, 0.7), 1, H - y0); if (R() < 0.35) px(g, x + 1 + Math.floor(R() * 3), y0, '#5f9a44', 2, 1); }
  };
  step(Math.round(H * 0.8), Math.round(W * 0.2), Math.round(W * 0.8), '#4a4360', '#2c2640');
  step(Math.round(H * 0.88), 0, W, '#575070', '#2a2440');
  // 松明（トンネルの両わきの壁）と明かり
  if (withTorch) for (const [tx, ty] of [[W * 0.16, H * 0.3], [W * 0.84, H * 0.3], [W * 0.1, H * 0.6], [W * 0.9, H * 0.6]]) { glow(g, tx, ty, 26, 0.42); torch(g, Math.round(tx), Math.round(ty)); }
  // 四すみを少し暗く
  const v = g.createRadialGradient(cx, H * 0.5, H * 0.3, cx, H * 0.5, H * 0.75); v.addColorStop(0, 'rgba(0,0,0,0)'); v.addColorStop(1, 'rgba(0,0,0,.45)');
  g.fillStyle = v; g.fillRect(0, 0, W, H);
  return (cache[key] = c.toDataURL());
}

// 地図の床：石だたみのタイル（32×32 点）
export function floorTile(seed = 'floor') {
  if (cache.floor) return cache.floor;
  const [c, g] = canvas(32, 32), R = rng(seed);
  const PAL = ['#3a3450', '#363049', '#3f3856', '#332d45'];
  px(g, 0, 0, '#1f1b2d', 32, 32);
  const stones = [[0, 0, 15, 9], [16, 0, 16, 7], [0, 10, 9, 11], [10, 10, 13, 11], [24, 8, 8, 13], [0, 22, 12, 10], [13, 22, 19, 10]];
  for (const [x, y, w, h] of stones) {
    const b = PAL[Math.floor(R() * PAL.length)];
    px(g, x + 1, y + 1, b, w - 1, h - 1); px(g, x + 1, y + 1, shade(b, 1.25), w - 1, 1); px(g, x + 1, y + 1, shade(b, 1.1), 1, h - 1); px(g, x + 1, y + h - 1, shade(b, 0.7), w - 1, 1);
    if (R() < 0.5) px(g, x + 2 + Math.floor(R() * (w - 4)), y + 2 + Math.floor(R() * (h - 4)), shade(b, 0.8));
    if (R() < 0.25) px(g, x + 1, y + h - 2, '#4f7a3a', 2, 1);
  }
  return (cache.floor = c.toDataURL());
}
// どの画面にも敷く、暗い石の壁のタイル（16×16 点を 4 倍に。ページの背景に直接しくので、絵の方で先に大きくしておく）
export function wallTile(seed = 'wall') {
  if (cache.wall) return cache.wall;
  const [c, g] = canvas(16, 16), R = rng(seed);
  const PAL = ['#1f1b2e', '#221e33', '#1c182a', '#25203a'];
  for (const [x, y] of [[0, 0], [8, 0], [-4, 8], [4, 8], [12, 8]]) block(g, x, y, 8, PAL[Math.floor(R() * PAL.length)]);
  const [b, bg] = canvas(64, 64); bg.drawImage(c, 0, 0, 64, 64);
  return (cache.wall = b.toDataURL());
}
// 画面に絵を入れる（CSS の変数にする）
export function applyCaveArt(root = document.documentElement) {
  root.style.setProperty('--dg-wall', `url(${wallTile()})`);
  root.style.setProperty('--dg-floor', `url(${floorTile()})`);
}

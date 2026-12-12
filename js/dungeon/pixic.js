// 宝箱のタイル用：線の絵（lic.js の LIC）を 20×20 のドット絵にする。
// 形は線を太らせてから点に落とし、左上が明るく右下が暗い縁・濃い色の外枠・右下の影を付けて立体感を出す（平面的にしない）
import { LIC } from './lic.js';

const N = 20, CACHE = {};
const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const mix = (c, t, k) => c.map((v, i) => Math.round(v + (t[i] - v) * k));

export async function pixIcon(name, color) {
  const I = LIC[name]; if (!I) return '';
  const col = color || I.c, key = name + col;
  if (CACHE[key]) return CACHE[key];
  // 1) 線を太く描いた絵を 20×20 に落として「形」を取る
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-1 -1 26 26" width="${N * 4}" height="${N * 4}" fill="none" stroke="#000" stroke-width="3.4" stroke-linecap="round" stroke-linejoin="round">${I.d}</svg>`;
  const im = new Image(); im.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg); await im.decode();
  const s = document.createElement('canvas'); s.width = s.height = N; const sg = s.getContext('2d'); sg.drawImage(im, 0, 0, N, N);
  const a = sg.getImageData(0, 0, N, N).data, M = (x, y) => x >= 0 && y >= 0 && x < N && y < N && a[(y * N + x) * 4 + 3] > 90;
  // 2) 色を塗る：上か左があいている所は明るく、下か右があいている所は暗く
  const base = rgb(col), hi = mix(base, [255, 255, 255], 0.45), lo = mix(base, [0, 0, 0], 0.38), ol = mix(base, [0, 0, 0], 0.72);
  const W = N + 2, c = document.createElement('canvas'); c.width = c.height = W; const g = c.getContext('2d');
  const px = (x, y, q, al = 1) => { g.fillStyle = `rgba(${q.join(',')},${al})`; g.fillRect(x, y, 1, 1); };
  for (let y = -1; y <= N; y++) for (let x = -1; x <= N; x++) { // 影（右下に 1 つずらす）
    if (M(x - 1, y - 1) && !M(x, y) && !(M(x - 1, y) || M(x + 1, y) || M(x, y - 1) || M(x, y + 1))) px(x + 1, y + 1, [0, 0, 0], 0.28);
  }
  for (let y = -1; y <= N; y++) for (let x = -1; x <= N; x++) { // 外枠
    if (!M(x, y) && (M(x - 1, y) || M(x + 1, y) || M(x, y - 1) || M(x, y + 1))) px(x + 1, y + 1, ol);
  }
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    if (!M(x, y)) continue;
    const up = !M(x, y - 1) || !M(x - 1, y), dn = !M(x, y + 1) || !M(x + 1, y);
    px(x + 1, y + 1, up && !dn ? hi : dn && !up ? lo : base);
  }
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) if (M(x, y) && !M(x, y - 1) && !M(x - 1, y) && M(x + 1, y)) { px(x + 1, y + 1, [255, 255, 255], 0.85); } // 光の点
  return (CACHE[key] = c.toDataURL());
}
// 中の <img data-pix="name#color"> に絵を入れる
export function fillPix(root) {
  root.querySelectorAll('img[data-pix]').forEach((im) => { const [n, c] = im.dataset.pix.split('#'); pixIcon(n, c ? '#' + c : '').then((u) => { if (u) im.src = u; }).catch(() => {}); });
}

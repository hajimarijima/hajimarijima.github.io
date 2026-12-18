// 対戦の舞台「戦場」（12/19 本人「もうなんかザ戦場って感じの作ってほしいんだよ」）。よその対戦ゲームの舞台はまねしない。
//   正方形の戦いの場（荒れた土と泥・踏み荒らした跡・焦げ跡）を、石垣（奥）・とがった杭のバリケード（左右）・壊れた木の柵（手前）で囲む（場外なし）。
//   乗れる高い所：崩れた城壁の段（固い）・荷車（固い）・木のやぐら（床は下からすり抜けて乗れる板。4 本の柱は固い）・土のう（固い・低い）。形と場所は rules.js の SURF と同じ。
//   囲いの外：地面に刺さった槍と矢・倒れた旗・破れた軍旗（風になびく）・奥に崩れた城壁ととりで・遠くの煙と火の粉。空は少しくもった夕方。
//   絵はドット絵の板（16〜32 ドット）を貼り、石垣・土のう・板は一つずつの塊で凹凸を出す。重くしないよう、粒と煙の数は少なめ（煙 18・火の粉 24）。
//   体が入る所（囲いの内側）には、平らな跡（焦げ・踏み跡・倒れた旗）しか置かない（めり込まない）。
import * as THREE from 'three';
import * as R from './rules.js';

export function pixTex(w, h, draw) { const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d'); draw(g, w, h); const t = new THREE.CanvasTexture(c); t.magFilter = THREE.NearestFilter; t.minFilter = THREE.NearestFilter; t.colorSpace = THREE.SRGBColorSpace; return t; }
const rngOf = (seed) => { let s = seed; return () => ((s = (s * 16807) % 2147483647) / 2147483647); };
export function noise(g, w, h, cols, seed = 1) { const r = rngOf(seed); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { g.fillStyle = cols[Math.floor(r() * cols.length)]; g.fillRect(x, y, 1, 1); } }
const rep = (t, a, b) => { const c = t.clone(); c.wrapS = c.wrapT = THREE.RepeatWrapping; c.repeat.set(a, b); c.needsUpdate = true; return c; };
const lam = (t, o = {}) => new THREE.MeshLambertMaterial({ map: t, ...o });

export function buildWorld(scene) {
  const rnd = rngOf(4242);
  // 空：少しくもった夕方（上は暗い灰色・地平は橙）。遠くはかすむ
  const sky = document.createElement('canvas'); sky.width = 2; sky.height = 256; const sg = sky.getContext('2d');
  const gr = sg.createLinearGradient(0, 0, 0, 256); gr.addColorStop(0, '#3c3a46'); gr.addColorStop(0.45, '#6e5e62'); gr.addColorStop(0.75, '#b07a5e'); gr.addColorStop(1, '#d8955e'); sg.fillStyle = gr; sg.fillRect(0, 0, 2, 256);
  const st = new THREE.CanvasTexture(sky); st.colorSpace = THREE.SRGBColorSpace; scene.background = st;
  scene.fog = new THREE.Fog(0x9a7462, 30, 85);
  scene.add(new THREE.HemisphereLight(0xe8d4c0, 0x4a3a2c, 1.35));
  const sun = new THREE.DirectionalLight(0xffc890, 1.5); sun.position.set(-9, 12, 7); scene.add(sun);

  // ドット絵の板
  const mudT = pixTex(32, 32, (g, w, h) => { noise(g, w, h, ['#6e5238', '#624830', '#785a3e', '#5a422c', '#6a4e34'], 3); const r = rngOf(7); g.fillStyle = '#4a3422'; for (let i = 0; i < 9; i++) { const x = r() * w | 0, y = r() * h | 0; g.fillRect(x, y, 3, 2); g.fillRect(x + 1, y + 2, 2, 1); } g.fillStyle = '#8a8478'; for (let i = 0; i < 6; i++) g.fillRect(r() * w | 0, r() * h | 0, 1, 1); g.fillStyle = '#3e2c1c'; for (let i = 0; i < 4; i++) { const x = r() * (w - 4) | 0, y = r() * (h - 6) | 0; g.fillRect(x, y, 2, 3); g.fillRect(x + 3, y + 3, 2, 3); } }); // 泥と踏み跡
  const fieldT = pixTex(32, 32, (g, w, h) => { noise(g, w, h, ['#6a6038', '#5e5632', '#746a40', '#62583a', '#7a6c44'], 5); const r = rngOf(9); g.fillStyle = '#4e6a2e'; for (let i = 0; i < 14; i++) { const x = r() * w | 0, y = r() * h | 0; g.fillRect(x, y, 1, 2); g.fillRect(x + 1, y + 1, 1, 1); } }); // 囲いの外の荒れ野
  const dirtT = pixTex(16, 16, (g, w, h) => { noise(g, w, h, ['#5a4230', '#4e3828', '#644a34', '#46321f'], 13); g.fillStyle = '#7a5e40'; g.fillRect(0, 0, w, 2); });
  const stoneT = pixTex(16, 16, (g, w, h) => { noise(g, w, h, ['#8a8478', '#7c766a', '#968e80', '#726c62'], 17); g.fillStyle = '#4e4a42'; g.fillRect(0, 0, w, 1); g.fillRect(0, 8, w, 1); g.fillRect(0, 0, 1, 8); g.fillRect(9, 0, 1, 8); g.fillRect(4, 8, 1, 8); g.fillRect(13, 8, 1, 8); g.fillStyle = '#a8a092'; g.fillRect(1, 1, 7, 1); g.fillRect(10, 1, 5, 1); g.fillRect(5, 9, 7, 1); }); // 石垣（石の継ぎ目と上の明るい角）
  const woodT = pixTex(16, 16, (g, w, h) => { noise(g, w, h, ['#7a5a3a', '#6c4e32', '#846446', '#5e442c'], 19); g.fillStyle = '#4a3420'; for (let y = 3; y < h; y += 5) g.fillRect(0, y, w, 1); g.fillStyle = '#9a7650'; for (let y = 0; y < h; y += 5) g.fillRect(0, y, w, 1); g.fillStyle = '#3a2816'; g.fillRect(3, 6, 1, 1); g.fillRect(11, 12, 1, 1); }); // 板（木目・板の継ぎ目・くぎ）
  const logT = pixTex(8, 16, (g, w, h) => { noise(g, w, h, ['#6a4c30', '#5c4028', '#765638'], 23); g.fillStyle = '#463018'; g.fillRect(2, 0, 1, h); g.fillRect(6, 0, 1, h); });
  const bagT = pixTex(16, 8, (g, w, h) => { noise(g, w, h, ['#b09a6c', '#a48e60', '#bca676', '#9a845a'], 29); g.fillStyle = '#7a6844'; g.fillRect(0, h - 1, w, 1); g.fillRect(0, 0, 1, h); g.fillStyle = '#d0bc8a'; g.fillRect(2, 1, w - 4, 1); g.fillStyle = '#6a5838'; g.fillRect(w - 3, 2, 1, 3); }); // 土のう（縫い目・上が明るい）
  const metalT = pixTex(4, 16, (g, w, h) => { noise(g, w, h, ['#9aa0a6', '#868c92', '#b0b6bc'], 31); });
  const darkT = pixTex(4, 4, (g, w, h) => noise(g, w, h, ['#3a2e24', '#30261e', '#44362a'], 37));
  // 平らな跡（焦げ・踏み跡）：まわりはすける
  const decal = (cols, seed, jag = 0.35) => pixTex(32, 32, (g, w, h) => { const r = rngOf(seed); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const dx = (x - 15.5) / 16, dy = (y - 15.5) / 16, d = Math.hypot(dx, dy) + (r() - 0.5) * jag; if (d < 0.95) { g.fillStyle = cols[Math.min(cols.length - 1, Math.floor(d * cols.length + r() * 0.8))]; g.fillRect(x, y, 1, 1); } } });
  const burnT = decal(['#141010', '#1e1612', '#2a1e16', '#3a2a1c'], 41), trampT = decal(['#4a3424', '#523a28', '#5a402c'], 43, 0.5);

  const planks = [], tick = [];
  const box = (w, h, d, x, y, z, m, ry = 0) => { const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); b.position.set(x, y, z); b.rotation.y = ry; scene.add(b); return b; };
  const flat = (tex, w, d, x, z, ry, y = 0.006, op = 0.85) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d), new THREE.MeshLambertMaterial({ map: tex, transparent: true, opacity: op, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 })); m.rotation.set(-Math.PI / 2, 0, ry); m.position.set(x, y, z); scene.add(m); return m; };

  // 囲いの外の荒れ野（遠くまで。かすむ）
  const out = new THREE.Mesh(new THREE.PlaneGeometry(220, 220), lam(rep(fieldT, 55, 55))); out.rotation.x = -Math.PI / 2; out.position.y = -0.02; scene.add(out);

  // 足場（rules.js の SURF と同じ形・同じ場所。見た目と当たりがずれない）
  const mWood = lam(rep(woodT, 1, 1)), mStone = (a, b) => lam(rep(stoneT, a, b));
  for (const sf of R.SURF) {
    const W = sf.x1 - sf.x0, D = sf.z1 - sf.z0, H = sf.y1 - sf.y0, cx = (sf.x0 + sf.x1) / 2, cy = (sf.y0 + sf.y1) / 2, cz = (sf.z0 + sf.z1) / 2;
    if (sf.id === 'field') { const sx = lam(rep(dirtT, W, H)), sz = lam(rep(dirtT, D, H)); box(W, H, D, cx, cy, cz, [sz, sz, lam(rep(mudT, W / 2, D / 2)), sx, sx, sx]); }
    else if (sf.id.startsWith('rampart')) { // 崩れた城壁の段：石を一つずつ積む（上の面は平ら＝立てる）
      box(W, H, D, cx, cy, cz, [mStone(D / 1.2, H / 0.6), mStone(D / 1.2, H / 0.6), mStone(W / 1.2, D / 1.2), mStone(W, D), mStone(W / 1.2, H / 0.6), mStone(W / 1.2, H / 0.6)]);
      const r = rngOf(sf.id.length * 7 + 3); for (let x = sf.x0 + 0.3; x < sf.x1 - 0.2; x += 0.62) box(0.5, 0.18, 0.08, x, sf.y0 + 0.2 + r() * (H - 0.4), sf.z1 + 0.02, lam(rep(stoneT, 0.5, 0.2))); // 前の面の出っぱった石（凹凸）
    } else if (sf.id === 'cart') { // 荷車：荷台・板の横板・車輪（ぜんぶ当たりの箱の中）
      box(W - 0.1, 0.16, D - 0.3, cx, sf.y1 - 0.08, cz, mWood); // 荷台の床
      for (const z of [sf.z0 + 0.2, sf.z1 - 0.2]) box(W - 0.1, 0.5, 0.08, cx, sf.y1 - 0.4, z, mWood); // 横の板
      for (const x of [sf.x0 + 0.08, sf.x1 - 0.08]) box(0.08, 0.5, D - 0.4, x, sf.y1 - 0.4, cz, mWood);
      const wm = lam(rep(logT, 1, 2)), hub = lam(rep(metalT, 1, 1));
      for (const [x, z] of [[sf.x0 + 0.55, sf.z0 + 0.1], [sf.x1 - 0.55, sf.z0 + 0.1], [sf.x0 + 0.55, sf.z1 - 0.1], [sf.x1 - 0.55, sf.z1 - 0.1]]) { const w = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.45, 0.14, 10), wm); w.rotation.x = Math.PI / 2; w.position.set(x, 0.45, z); scene.add(w); const h = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.18, 6), hub); h.rotation.x = Math.PI / 2; h.position.copy(w.position); scene.add(h); }
      box(W - 0.4, 0.12, 0.12, cx, 0.45, cz, lam(rep(logT, 1, 1))); // 車軸の台
    } else if (sf.id.startsWith('post')) box(W, H, D, cx, cy, cz, lam(rep(logT, 1, H / 1.5))); // やぐらの柱
    else if (sf.id === 'tower') { const m = [mWood, mWood, lam(rep(woodT, W / 1.4, D / 1.4)), lam(rep(darkT, W, D)), mWood, mWood].map((x) => { const c = x.clone(); c.transparent = true; return c; }); planks.push(box(W, H, D, cx, cy, cz, m)); } // やぐらの床（下から通りぬける板）
    else if (sf.id === 'sandbag') { // 土のう：袋を互い違いに積む（いちばん上が当たりの高さ）
      const bm = lam(rep(bagT, 1, 1)), rows = 3, bh = H / rows;
      for (let i = 0; i < rows; i++) for (let x = sf.x0 + (i % 2 ? 0.3 : 0), n = 0; x < sf.x1 - 0.05 && n < 12; x += 0.6, n++) box(Math.min(0.58, sf.x1 - x), bh * 0.96, D * (0.92 - i * 0.06), x + Math.min(0.58, sf.x1 - x) / 2, sf.y0 + bh * (i + 0.5), (sf.z0 + sf.z1) / 2, bm);
    }
  }

  // 囲い（場外なし。当たりは rules.js の WALL）：奥＝石垣・左右＝とがった杭のバリケード（外へ向けて傾ける）・手前＝壊れた木の柵
  const Wl = R.WALL, sm = mStone(2, 1);
  for (let x = -Wl.x - 0.4, i = 0; x < Wl.x + 0.4; x += 0.9, i++) { const h = 1.1 + ((i * 7) % 3) * 0.14; box(0.88, h, 0.6, x + 0.45, h / 2, -Wl.z - 0.38, sm); } // 奥の石垣（高さがでこぼこ）
  const stake = lam(rep(logT, 1, 1)), tip = lam(rep(woodT, 0.3, 0.3));
  for (const sx of [-1, 1]) {
    const x = sx * (Wl.x + 0.35);
    box(0.22, 0.22, Wl.z * 2 + 0.6, x, 0.42, 0, stake); // 横の丸太
    for (let z = -Wl.z + 0.4; z < Wl.z; z += 1.15) for (const k of [-1, 1]) { const s = new THREE.Mesh(new THREE.BoxGeometry(0.13, 1.5, 0.13), stake); s.position.set(x + sx * 0.25, 0.62, z); s.rotation.set(k * 0.55, 0, sx * -0.45); scene.add(s); const p = new THREE.Mesh(new THREE.ConeGeometry(0.1, 0.25, 4), tip); p.position.set(0, 0.85, 0); s.add(p); } // 交差したとがった杭（外へ傾く）
  }
  const fp = lam(rep(woodT, 0.4, 1));
  for (let x = -Wl.x, i = 0; x <= Wl.x + 1e-6; x += 1.12, i++) { if (i % 5 === 3) continue; const h = 0.75 - (i % 3) * 0.12; box(0.16, h, 0.16, x, h / 2, Wl.z + 0.3, fp, (i % 2 ? 0.12 : -0.08)); } // 手前の柵の杭（ところどころ折れて抜けている）
  for (let x = -Wl.x; x < Wl.x - 1; x += 2.24) { const b = box(2.1, 0.12, 0.08, x + 1.05, 0.5, Wl.z + 0.3, fp); b.rotation.z = (rnd() - 0.5) * 0.12; } // 横木（少しゆがむ）

  // 囲いの内側：平らな跡だけ（焦げ・踏み跡・倒れた旗）
  for (const [x, z, s, ry] of [[-2.2, 2.6, 2.6, 0.4], [3.4, -3.6, 2.0, 1.2], [-4.8, -1.2, 1.6, 2.2], [1.2, 4.6, 1.4, 0.9]]) flat(burnT, s, s, x, z, ry, 0.006, 0.8);
  for (const [x, z, s, ry] of [[0.6, 0.8, 3.6, 0.2], [-3.6, 3.8, 2.6, 1.1], [4.2, 3.2, 2.4, 2.4], [-1.8, -2.6, 2.8, 0.7]]) flat(trampT, s, s * 0.7, x, z, ry, 0.004, 0.75);
  const flagT = pixTex(24, 16, (g, w, h) => { noise(g, w, h, ['#9a2a24', '#8a2420', '#a8322a'], 47); g.fillStyle = '#e0b84a'; g.fillRect(9, 5, 6, 6); g.fillStyle = '#6a1a16'; g.fillRect(0, h - 1, w, 1); g.clearRect(w - 3, h - 5, 3, 5); g.clearRect(w - 6, h - 2, 3, 2); });
  { const f = flat(flagT, 1.6, 1.05, 2.4, 1.6, 0.5, 0.008, 1); f.material.alphaTest = 0.5; const pole = box(2.2, 0.07, 0.07, 1.6, 0.04, 1.3, stake); pole.rotation.y = 0.5; } // 倒れた旗と旗ざお（平ら）

  // 囲いの外：地面に刺さった槍と矢・盾・軍旗
  const spear = (x, z, a, b, len = 2.2) => { const g = new THREE.Group(); const s = new THREE.Mesh(new THREE.BoxGeometry(0.06, len, 0.06), stake); s.position.y = len / 2; g.add(s); const p = new THREE.Mesh(new THREE.ConeGeometry(0.07, 0.28, 4), lam(rep(metalT, 1, 1))); p.position.y = len + 0.12; g.add(p); g.position.set(x, -0.3, z); g.rotation.set(a, 0, b); scene.add(g); };
  const arrowM = lam(rep(logT, 1, 1)), fl = new THREE.MeshLambertMaterial({ color: 0xe8e0d0 });
  const arrow = (x, z, a, b) => { const g = new THREE.Group(); const s = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.7, 0.035), arrowM); s.position.y = 0.25; g.add(s); const f = new THREE.Mesh(new THREE.BoxGeometry(0.01, 0.16, 0.1), fl); f.position.y = 0.52; g.add(f); g.position.set(x, -0.05, z); g.rotation.set(a, 0, b); scene.add(g); };
  for (let i = 0; i < 26; i++) { const side = i % 4, t = rnd() * 2 - 1, far = 7.6 + rnd() * 3.5; const [x, z] = side === 0 ? [t * 9, -far - 0.4] : side === 1 ? [far, t * 9] : side === 2 ? [-far, t * 9] : [t * 9, far + 0.6]; if (i % 3 === 0) spear(x, z, (rnd() - 0.5) * 0.7, (rnd() - 0.5) * 0.7, 1.8 + rnd() * 0.8); else for (let k = 0; k < 3; k++) arrow(x + (rnd() - 0.5) * 0.6, z + (rnd() - 0.5) * 0.6, (rnd() - 0.5) * 0.9, (rnd() - 0.5) * 0.9); }
  const shieldM = lam(pixTex(12, 12, (g, w, h) => { noise(g, w, h, ['#5a6a8a', '#4e5e7e', '#66769a'], 53); g.fillStyle = '#9aa0a6'; g.fillRect(0, 0, w, 1); g.fillRect(0, h - 1, w, 1); g.fillRect(0, 0, 1, h); g.fillRect(w - 1, 0, 1, h); g.fillRect(5, 5, 2, 2); }));
  for (const [x, z, a] of [[-8.4, 3, 0.3], [9.1, -2.4, -0.6], [-3, 8.6, 1.2], [5.6, -9.4, 0.2]]) { const s = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.45, 0.08, 10), shieldM); s.position.set(x, 0.05, z); s.rotation.set(0.15, a, 0.1); scene.add(s); }
  // 破れた軍旗（風になびく）：石垣の外のさお 3 本
  const bannerT = pixTex(16, 32, (g, w, h) => { noise(g, w, h, ['#8a2420', '#7a201c', '#9a2a24'], 59); g.fillStyle = '#d8b04a'; g.fillRect(5, 7, 6, 6); g.fillRect(7, 5, 2, 10); g.fillStyle = '#5a1814'; g.fillRect(0, 0, w, 2); g.clearRect(2, h - 6, 3, 6); g.clearRect(9, h - 9, 2, 9); g.clearRect(13, h - 4, 3, 4); g.clearRect(11, 18, 2, 2); });
  const banners = [];
  for (const [x, z] of [[-5.2, -8.4], [0.6, -8.8], [6.2, -8.2]]) {
    box(0.12, 5.2, 0.12, x, 2.6, z, stake); box(1.5, 0.08, 0.08, x + 0.7, 5.0, z, stake);
    const geo = new THREE.PlaneGeometry(1.3, 2.6, 6, 8), m = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ map: bannerT, transparent: true, alphaTest: 0.5, side: THREE.DoubleSide }));
    m.position.set(x + 0.72, 3.68, z); scene.add(m); banners.push({ m, base: Float32Array.from(geo.attributes.position.array), ph: x });
  }
  // 奥に崩れた城壁ととりで（壊れた所・上の凹凸）
  const cw = mStone(1, 1);
  for (let x = -26, i = 0; x < 26; x += 2, i++) { if (i % 9 === 4 || i % 9 === 5) continue; const h = 3.2 + ((i * 5) % 4) * 0.5 - (i % 7 === 2 ? 1.6 : 0); box(2, h, 1.6, x + 1, h / 2, -16, cw); if (i % 2 === 0 && i % 7 !== 2) box(0.9, 0.7, 1.6, x + 0.5, h + 0.35, -16, cw); }
  for (const [x, z, h] of [[-12, -19, 7.5], [13, -20, 6]]) { box(4, h, 4, x, h / 2, z, cw); for (const [dx, dz] of [[-1.5, -1.5], [1.5, -1.5], [-1.5, 1.5]]) box(0.9, 1, 0.9, x + dx, h + 0.5, z + dz, cw); } // とりで（一つは上が欠けている）
  // 遠くの煙（ゆっくり上がって消える）と火の粉
  const smoke = [], smM = [0x2e2a28, 0x3e3834, 0x4a423c].map((c) => new THREE.MeshLambertMaterial({ color: c, transparent: true, opacity: 0.5, depthWrite: false }));
  for (const [x, z] of [[-14, -26], [9, -30], [22, -18]]) for (let i = 0; i < 6; i++) { const m = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), smM[i % 3].clone()); m.userData = { x, z, t: i / 6 }; scene.add(m); smoke.push(m); }
  const emG = new THREE.BufferGeometry(), emN = 24, emP = new Float32Array(emN * 3), em = [];
  for (let i = 0; i < emN; i++) em.push({ x: -16 + rnd() * 40, z: -30 + rnd() * 14, y: rnd() * 10, v: 0.6 + rnd() * 0.8, ph: rnd() * 6 });
  emG.setAttribute('position', new THREE.BufferAttribute(emP, 3));
  scene.add(new THREE.Points(emG, new THREE.PointsMaterial({ color: 0xffa040, size: 0.22, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false })));

  const far = new THREE.Group(); scene.add(far);
  return {
    far, planks,
    tick(t, dt) {
      for (const b of banners) { const p = b.m.geometry.attributes.position, a = p.array; for (let i = 0; i < p.count; i++) { const x0 = b.base[i * 3], y0 = b.base[i * 3 + 1], k = (x0 + 0.65) / 1.3; a[i * 3 + 2] = Math.sin(t * 3 + x0 * 3 + y0 * 1.2 + b.ph) * 0.22 * k; } p.needsUpdate = true; }
      for (const m of smoke) { const u = m.userData; u.t = (u.t + dt * 0.06) % 1; const s = 1.2 + u.t * 4; m.scale.set(s, s, s); m.position.set(u.x + Math.sin(u.t * 4 + u.x) * 1.2 + u.t * 3, 2 + u.t * 16, u.z); m.material.opacity = 0.55 * Math.sin(Math.PI * u.t); }
      for (let i = 0; i < emN; i++) { const e = em[i]; e.y = (e.y + e.v * dt) % 10; emP[i * 3] = e.x + Math.sin(t + e.ph) * 0.6; emP[i * 3 + 1] = e.y + 1; emP[i * 3 + 2] = e.z; } emG.attributes.position.needsUpdate = true;
    },
  };
}

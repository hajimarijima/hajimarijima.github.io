// どこまでも続く地形を描く（町の地図）。形は terrain_gen.js が決め、ここはカメラのまわりのチャンクだけを作って、離れたら捨てる。
// 軽くするための工夫（マイクラと同じ考え方）：
//   - 遠いチャンクほど簡単な形（LOD）：近くは 1 ブロックずつ、中くらいは 2×2、遠くは 4×4 をまとめた大きな箱
//   - 木と岩はチャンクごとに 1 つのメッシュにまとめる（見えない下の面は作らない）。遠くの木は幹と葉の塊 1 つだけで、影も落とさない
//   - 描く距離に上限をつけ、その手前から霧（フォグ）でかすませる
//   - 1 フレームに作るチャンクの数を決めて、カメラを動かしてもかくつかないようにする
import * as THREE from 'three';
import { BLOCK, CHUNK } from './terrain_gen.js';
import { makeChunkObjects } from './blocks.js';

// dgrass・dstone：敵の多い島の暗い草と石。ore_c・ore_i・ore_g：鉱石のまじった石（石炭・鉄・金）
// cave：大きなはじまり島の洞窟の入口の床（暗い土）
const TOP = { grass: 0x7fb456, sand: 0xe3d29a, stone: 0x8d9095, snow: 0xf1f4f8, water: 0xc2b48a, dgrass: 0x4f7440, dstone: 0x62656c, ore_c: 0x5f6166, ore_i: 0xa98e78, ore_g: 0xb9a356, cave: 0x4a423a };
const SIDE = { grass: 0x8a6a46, sand: 0xd0bc84, stone: 0x767a80, snow: 0x9a9ea6, water: 0xa89a74, dgrass: 0x725c42, dstone: 0x5c5f66, ore_c: 0x4f5155, ore_i: 0x917a66, ore_g: 0x9e8b4a, cave: 0x3a342e };
const WATER_Y = -0.3;
export const topY = (c) => (c.h >= 0 ? c.h * BLOCK : c.h * 1.1);
const topY0 = topY;

// span：チャンクの代わりに、(i0, j0) から n ブロック四方をまとめて作る（遠景の 1 枚の形）。dy は高さを少し下げる分
function chunkGeometry(gen, ci, cj, step, span = null) {
  const pos = [], nor = [], col = [];
  const N = span ? span.n : CHUNK, dy = span ? span.dy : 0;
  const C = new THREE.Color(), D = new THREE.Color();
  const rep = (i, j) => gen.cell(i + (step >> 1), j + (step >> 1)); // まとめた箱の代表のブロック
  const quad = (a, b, c, d, n, color) => { for (const p of [a, b, c, a, c, d]) { pos.push(p[0], p[1], p[2]); nor.push(n[0], n[1], n[2]); col.push(color.r, color.g, color.b); } };
  const i0 = span ? span.i0 : ci * CHUNK, j0 = span ? span.j0 : cj * CHUNK, S = step * BLOCK;
  const topY = (c) => topY0(c) + dy;
  for (let a = 0; a < N; a += step) for (let b = 0; b < N; b += step) {
    const i = i0 + a, j = j0 + b, c = rep(i, j), y = topY(c);
    const x0 = i * BLOCK, z0 = j * BLOCK, x1 = x0 + S, z1 = z0 + S;
    // 上の面：1 ブロックずつ少しだけ色をゆらして、ブロックらしく
    const jit = step === 1 ? ((((i * 73856093) ^ (j * 19349663)) >>> 0) % 1000) / 1000 - 0.5 : 0;
    C.setHex(TOP[c.kind]).multiplyScalar(1 + jit * 0.07);
    if (c.kind === 'grass' && c.w > 0) { const f = gen.forest(x0, z0); C.multiplyScalar(1 - f * 0.12); } // 森の中は少し暗い草
    quad([x0, y, z0], [x0, y, z1], [x1, y, z1], [x1, y, z0], [0, 1, 0], C);
    // 横の面：となりが低い所だけ
    for (const [dx, dz, n, shade] of [[1, 0, [1, 0, 0], 0.8], [-1, 0, [-1, 0, 0], 0.8], [0, 1, [0, 0, 1], 0.7], [0, -1, [0, 0, -1], 0.7]]) {
      const nc = rep(i + dx * step, j + dz * step), ny = topY(nc);
      if (ny >= y) continue;
      D.setHex(SIDE[c.kind]).multiplyScalar(shade);
      if (dx === 1) quad([x1, y, z0], [x1, y, z1], [x1, ny, z1], [x1, ny, z0], n, D);
      if (dx === -1) quad([x0, y, z1], [x0, y, z0], [x0, ny, z0], [x0, ny, z1], n, D);
      if (dz === 1) quad([x1, y, z1], [x0, y, z1], [x0, ny, z1], [x1, ny, z1], n, D);
      if (dz === -1) quad([x0, y, z0], [x1, y, z0], [x1, ny, z0], [x0, ny, z0], n, D);
      // 草のブロックは、横の面の上 1 段だけ緑（マイクラの草ブロック）
      if ((c.kind === 'grass' || c.kind === 'dgrass') && step === 1 && y - ny > 0.5) {
        const g = new THREE.Color(TOP[c.kind]).multiplyScalar(shade * 0.92), yy = y - 0.35, e = 0.01;
        if (dx === 1) quad([x1 + e, y, z0], [x1 + e, y, z1], [x1 + e, yy, z1], [x1 + e, yy, z0], n, g);
        if (dx === -1) quad([x0 - e, y, z1], [x0 - e, y, z0], [x0 - e, yy, z0], [x0 - e, yy, z1], n, g);
        if (dz === 1) quad([x1, y, z1 + e], [x0, y, z1 + e], [x0, yy, z1 + e], [x1, yy, z1 + e], n, g);
        if (dz === -1) quad([x0, y, z0 - e], [x1, y, z0 - e], [x1, yy, z0 - e], [x0, yy, z0 - e], n, g);
      }
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  geo.computeBoundingSphere();
  return geo;
}

// 遠景のマスク：カメラのまわり (2R+1)×(2R+1) チャンク。できたチャンクの所だけ 255（遠景を消す）。
//   uO はマスクの左下の角（世界の x・z）、uCS はチャンクの大きさ、uM はマスクのはば（チャンクの数）
export const FAR_MASK_GLSL = 'uniform sampler2D uMask; uniform vec2 uO; uniform float uCS; uniform float uM; varying vec2 vFarW;\n'
  + 'bool farMasked(vec2 w) { vec2 g = floor((w - uO) / uCS); if (g.x < 0.0 || g.y < 0.0 || g.x >= uM || g.y >= uM) return false; return texture2D(uMask, (g + 0.5) / uM).r > 0.5; }';
export function makeFarMask(R) {
  const M = R * 2 + 1, data = new Uint8Array(M * M * 4);
  const tex = new THREE.DataTexture(data, M, M, THREE.RGBAFormat);
  tex.magFilter = tex.minFilter = THREE.NearestFilter; tex.generateMipmaps = false; tex.needsUpdate = true;
  // chunks：{ ci, cj } の並び。(ci0, cj0) が真ん中。できているチャンクだけ印をつける
  const fill = (chunks, ci0, cj0) => {
    data.fill(0);
    let n = 0;
    for (const c of chunks) {
      const x = c.ci - ci0 + R, y = c.cj - cj0 + R;
      if (x < 0 || y < 0 || x >= M || y >= M) continue;
      data[(y * M + x) * 4] = 255; n++;
    }
    tex.needsUpdate = true;
    return n;
  };
  const has = (ci, cj, ci0, cj0) => { const x = ci - ci0 + R, y = cj - cj0 + R; return x >= 0 && y >= 0 && x < M && y < M && data[(y * M + x) * 4] > 0; };
  return { M, R, tex, data, fill, has };
}

// radius：描くチャンクの半径。lod：[1 ブロックずつの半径, 2×2 の半径]（それより遠くは 4×4）
// far：大きな島の遠景 { R, step }。原点から R までの地形を、粗い 1 枚の形（木なし・森は暗い草の色）で一度だけ作る。
//   チャンクを描いている四角の中は捨てる（近くはチャンクの細かい形）。水面も R までの 1 枚。
//   R の外は霧の色の輪でまるくぼかす（四角い海の端・切れた島を見せない）。1 回の描画なのでスマホでも軽い
export function makeTerrainView(scene, gen, { radius = 8, lod = [2, 5], perFrame = 3, treeNear = 3, rockNear = 4, shadow = true, far = null } = {}) {
  const groundMat = new THREE.MeshLambertMaterial({ vertexColors: true });
  const chunks = new Map(); // key → { mesh, step, ci, cj }
  const objCache = new Map();
  const group = new THREE.Group(); scene.add(group);
  // 水：カメラについて動く 1 枚の水面。陸は水面より上なので、低い所（海・川・湖）だけに見える。遠景がある時は R までの動かない 1 枚
  const water = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshLambertMaterial({ color: 0x3f8fc8, transparent: true, opacity: 0.86 }));
  water.rotation.x = -Math.PI / 2; water.position.y = WATER_Y; water.receiveShadow = true;
  const span = far ? far.R * 2 : (radius * 2 + 3) * CHUNK * BLOCK; water.scale.set(span, span, 1); scene.add(water);
  let farMesh = null, farU = null, mask = null;
  if (far) {
    const st = far.step || 8, n = Math.ceil((far.R * 2) / (BLOCK * st)) * st, i0 = -n / 2, j0 = -n / 2;
    const geo = chunkGeometry(gen, 0, 0, st, { i0, j0, n, dy: -0.15 });
    // 遠景を消すのは「もうチャンクができた所」だけ（マスク：チャンク 1 つ = 1 画素）。
    //   前は描くはずの四角ぜんぶを最初から消していたので、回線や端末が遅くてチャンクがまだの間、
    //   本島のまわりに四角い穴（明るい四角い海・四角い平らな板・縁で切れた木）が見えた。今はできるまで遠景の粗い島がそのまま見える
    mask = makeFarMask(radius + 1);
    farU = { uMask: { value: mask.tex }, uO: { value: new THREE.Vector2(1e9, 1e9) }, uCS: { value: CHUNK * BLOCK }, uM: { value: mask.M } };
    const mat = new THREE.MeshLambertMaterial({ vertexColors: true });
    mat.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, farU);
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vFarW;').replace('#include <project_vertex>', '#include <project_vertex>\nvFarW = (modelMatrix * vec4(transformed, 1.0)).xz;');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\n' + FAR_MASK_GLSL).replace('void main() {', 'void main() {\nif (farMasked(vFarW)) discard;');
    };
    farMesh = new THREE.Mesh(geo, mat); farMesh.matrixAutoUpdate = false; scene.add(farMesh);
  }
  let edgeMesh = null;
  if (far) {
    // 陸や木より高い所に置いた大きな板。中心から r0 までは透明、r1 から外は霧の色（空とつながる）
    const r1 = far.R - 10, r0 = r1 * 0.8;
    const mat = new THREE.ShaderMaterial({
      uniforms: { color: { value: new THREE.Color(0xbcd9ea) }, center: { value: new THREE.Vector2() }, r0: { value: r0 }, r1: { value: r1 } },
      vertexShader: 'varying vec2 vW; void main(){ vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xz; gl_Position = projectionMatrix * viewMatrix * w; }',
      fragmentShader: 'uniform vec3 color; uniform vec2 center; uniform float r0; uniform float r1; varying vec2 vW; void main(){ float a = smoothstep(r0, r1, distance(vW, center)); if (a <= 0.0) discard; gl_FragColor = vec4(color, a); }',
      transparent: true, depthWrite: false, fog: false,
    });
    edgeMesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), mat);
    edgeMesh.rotation.x = -Math.PI / 2; edgeMesh.position.y = 45; edgeMesh.scale.set(r1 * 12, r1 * 12, 1); edgeMesh.renderOrder = 5; edgeMesh.frustumCulled = false;
    scene.add(edgeMesh);
  }
  let center = null, maskSig = '';
  const objMeshes = new Map(); // チャンク → 木と岩をまとめた 1 つのメッシュ（近い・遠いで形がちがう）
  const keyOf = (ci, cj) => ci + ',' + cj;
  const stepFor = (d) => (d <= lod[0] ? 1 : d <= lod[1] ? 2 : 4);
  let objDrop = null; // 見た目だけの木・岩のうち描かない物（api.dropObjects。新しい建物（ためし・管理者だけ。js/townevents.js）の敷地）
  const objectsOf = (ci, cj) => { const k = keyOf(ci, cj); let o = objCache.get(k); if (!o) { o = gen.chunkObjects(ci, cj); if (objDrop) o = { trees: o.trees.filter((t) => !objDrop(t.x, t.z)), rocks: o.rocks.filter((r) => !objDrop(r.x, r.z)) }; objCache.set(k, o); if (objCache.size > 2000) objCache.delete(objCache.keys().next().value); } return o; };
  // 木と岩：チャンクごとに 1 つのメッシュ（その中の箱を全部まとめた形）。近いチャンクは細かい木と岩、遠いチャンクは簡単な木だけ。
  // カメラが動いたら、変わったチャンクだけ作り直す（1 フレームに perFrame 個まで）
  function updateObjects() {
    for (const [k, c] of objMeshes) if (Math.max(Math.abs(c.ci - center.ci), Math.abs(c.cj - center.cj)) > radius) { group.remove(c.g); c.g.userData.dispose(); objMeshes.delete(k); }
    const todo = [];
    for (let di = -radius; di <= radius; di++) for (let dj = -radius; dj <= radius; dj++) {
      const d = Math.max(Math.abs(di), Math.abs(dj)), lite = d > treeNear, rocks = d <= rockNear, k = keyOf(center.ci + di, center.cj + dj), c = objMeshes.get(k);
      if (!c || c.lite !== lite || c.rocks !== rocks) todo.push({ d, k, c, lite, rocks, ci: center.ci + di, cj: center.cj + dj });
    }
    todo.sort((a, b) => a.d - b.d);
    for (const t of todo.slice(0, perFrame * 2)) {
      const o = objectsOf(t.ci, t.cj);
      const g = makeChunkObjects(t.rocks ? o.trees.concat(o.rocks) : o.trees, { lite: t.lite, shadow: shadow && !t.lite });
      if (t.c) { group.remove(t.c.g); t.c.g.userData.dispose(); }
      group.add(g); objMeshes.set(t.k, { g, lite: t.lite, rocks: t.rocks, ci: t.ci, cj: t.cj });
    }
    api.counts = { chunks: chunks.size, objChunks: objMeshes.size, objPending: Math.max(0, todo.length - perFrame * 2) };
  }
  const api = {
    gen, counts: {},
    // fn(x, z) が true の木・岩を描かない（作ってあるチャンクも作り直す）
    dropObjects(fn) { objDrop = fn; objCache.clear(); for (const c of objMeshes.values()) { group.remove(c.g); c.g.userData.dispose(); } objMeshes.clear(); },
    // 毎フレーム呼ぶ。p はカメラの見ている所（controls.target）
    update(p) {
      const ci = Math.floor(p.x / (CHUNK * BLOCK)), cj = Math.floor(p.z / (CHUNK * BLOCK));
      if (!center || center.ci !== ci || center.cj !== cj) {
        center = { ci, cj };
        // 遠くなったチャンクは捨てる
        for (const [k, c] of chunks) if (Math.max(Math.abs(c.ci - ci), Math.abs(c.cj - cj)) > radius + 1) { group.remove(c.mesh); c.mesh.geometry.dispose(); chunks.delete(k); }
      }
      if (!far) { water.position.x = (ci + 0.5) * CHUNK * BLOCK; water.position.z = (cj + 0.5) * CHUNK * BLOCK; }
      if (edgeMesh && scene.fog) edgeMesh.material.uniforms.color.value.copy(scene.fog.color);
      // 作る・作り直す（近い順に、1 フレームに perFrame 個まで）
      const todo = [];
      for (let di = -radius; di <= radius; di++) for (let dj = -radius; dj <= radius; dj++) {
        const d = Math.max(Math.abs(di), Math.abs(dj)), step = stepFor(d), k = keyOf(ci + di, cj + dj), c = chunks.get(k);
        if (!c || c.step !== step) todo.push({ d, di, dj, step, k, c });
      }
      // まだ何もないチャンクは、先にいちばん簡単な形（4×4）ですぐ埋める（水だけの穴が見えないように）。そのあと近い順に細かくする
      const missing = todo.filter((t) => !t.c && t.step !== 4).sort((a, b) => a.d - b.d).slice(0, perFrame * 6).map((t) => ({ ...t, step: 4 }));
      todo.sort((a, b) => a.d - b.d);
      const work = missing.length ? missing.concat(todo.filter((t) => !t.c && t.step === 4).slice(0, perFrame * 6)) : todo.slice(0, perFrame);
      for (const t of work) {
        const geo = chunkGeometry(gen, ci + t.di, cj + t.dj, t.step);
        if (t.c) { group.remove(t.c.mesh); t.c.mesh.geometry.dispose(); }
        const mesh = new THREE.Mesh(geo, groundMat);
        mesh.receiveShadow = shadow; mesh.castShadow = shadow && t.step === 1; mesh.matrixAutoUpdate = false;
        group.add(mesh); chunks.set(t.k, { mesh, step: t.step, ci: ci + t.di, cj: cj + t.dj });
        t.c = chunks.get(t.k);
      }
      // 遠景のマスク：チャンクが増えた・減った・真ん中が動いた時だけ作り直す
      if (mask) {
        const sig = ci + ',' + cj + ',' + chunks.size; // チャンクを捨てるのは真ん中が動いた時だけ、作り直しは数が変わらない
        if (sig !== maskSig) {
          maskSig = sig;
          api.masked = mask.fill(chunks.values(), ci, cj);
          farU.uO.value.set((ci - mask.R) * CHUNK * BLOCK, (cj - mask.R) * CHUNK * BLOCK);
        }
      }
      updateObjects();
      api.pending = Math.max(0, todo.length - work.length);
      return api;
    },
    heightAt: (x, z) => gen.heightAt(x, z),
    // (x, z) のチャンクを今どの細かさで描いているか（1 = 1 ブロックずつ。まだ無ければ 0）
    stepAt: (x, z) => { const c = chunks.get(keyOf(Math.floor(x / (CHUNK * BLOCK)), Math.floor(z / (CHUNK * BLOCK)))); return c ? c.step : 0; },
  };
  return api;
}

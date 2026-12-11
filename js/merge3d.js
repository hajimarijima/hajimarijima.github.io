// 動かない箱などを、まとめて少ない描画にする（島の 3D を軽くする）。見た目は変えない。
//   ・色だけの材質（Lambert・Standard の絵なし）は、色を頂点の色に写して、色ちがいも 1 つの形にまとめる
//     （村は色の数だけ描画が分かれていた）。材質のほかの決まり（光る色・つや・両面・平らな陰・ずらし など）が同じ物どうしだけ
//   ・それ以外の材質（絵・透けた物・夜に光り方が変わる窓やたいまつ など）は、今までどおり同じ材質どうしだけまとめる
//   ・面ごとに材質がちがう箱（札：前の面だけ字）は、面の組ごとに分けてまとめる（字の面は字の材質のまま）
//   ・動く物（owners に入れた物）の下は、その動く物の中だけでまとめる（いっしょに動く）。owners 自身がメッシュなら、そのまま
//   ・見えない物・InstancedMesh・userData.noMerge の物はそのまま
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { WINDOW_MAT, TORCH_MAT, LAMP_MAT } from './world3d.js';

const LIVE = new Set([WINDOW_MAT, TORCH_MAT, LAMP_MAT]); // 夜に光り方が変わる材質（js/daynight.js）
const VC_MAT = new Map(); // 決まり → 頂点の色の材質（使い回す）
const NOOP = THREE.Material.prototype.onBeforeCompile;
const BLACK = (c) => !c || (c.r === 0 && c.g === 0 && c.b === 0);

// 色を頂点に写せる材質なら、その決まり（色をのぞく）。だめなら null
function plainKey(m) {
  if (!m || (m.type !== 'MeshLambertMaterial' && m.type !== 'MeshStandardMaterial') || !m.visible || LIVE.has(m) || m.userData.noMerge) return null;
  if (m.map || m.alphaMap || m.emissiveMap || m.lightMap || m.aoMap || m.envMap || m.bumpMap || m.normalMap || m.specularMap || m.displacementMap || m.roughnessMap || m.metalnessMap) return null;
  if (m.onBeforeCompile !== NOOP || (m.clippingPlanes && m.clippingPlanes.length)) return null;
  // 光る色（変わらない物）・つや（Standard）は決まりに入れる（同じ物どうしだけまとめる）
  const em = BLACK(m.emissive) ? '0' : m.emissive.getHexString() + '*' + m.emissiveIntensity;
  const st = m.type === 'MeshStandardMaterial' ? 'S' + m.roughness + ',' + m.metalness + ',' + m.envMapIntensity : 'L';
  return [st, em, m.transparent ? 1 : 0, m.opacity, m.side, m.flatShading ? 1 : 0, m.polygonOffset ? m.polygonOffsetFactor + ',' + m.polygonOffsetUnits : 'n', m.alphaTest, m.depthWrite ? 1 : 0, m.depthTest ? 1 : 0, m.fog ? 1 : 0, m.wireframe ? 1 : 0, m.blending, m.colorWrite ? 1 : 0, m.toneMapped ? 1 : 0, m.dithering ? 1 : 0, m.shadowSide == null ? 'd' : m.shadowSide].join('|');
}
function vcMatOf(key, m) {
  let v = VC_MAT.get(key);
  if (!v) {
    v = m.clone(); v.color.setRGB(1, 1, 1); v.vertexColors = true; v.userData = { merged: true };
    VC_MAT.set(key, v);
  }
  return v;
}

// root の下の動かない物をまとめる。
//   owners：動く物（Set か配列）。その下の物は、その動く物の中でまとめる
//   castAny：まとめた形の影は「どれか 1 つでも影を落とすなら落とす」（前の村のまとめ方と同じ）。false なら影を落とす物と落とさない物を分ける
//   transparent：透けた物もまとめるか（並べ替えの順が変わるので、ふつうは false）
//   receive：影を受けるか（null なら元の物のまま分ける）
//   userData.mergeOwn の組は、その組の中だけでまとめる（village.js の競技場の床の組）
export function mergeStatic(root, { owners = null, castAny = false, transparent = false, receive = null } = {}) {
  const own = new Set(owners || []);
  const M = new THREE.Matrix4(), invOf = new Map();
  const groups = new Map(), done = [];
  root.updateMatrixWorld(true);
  const shown = (o) => { for (let p = o; p && p !== root; p = p.parent) if (!p.visible) return false; return true; };
  const ownerOf = (o) => { for (let p = o.parent; p && p !== root; p = p.parent) if (own.has(p) || p.userData.mergeOwn) return p; return root; };
  // 形 g（index なし）を、材質 m で描く分の形にする（いらない属性を捨てる・色を頂点に）。だめなら null
  const prep = (g, m, pk) => {
    const need = ['position', 'normal'].concat(!pk && m.map ? ['uv'] : [], m.vertexColors || pk ? ['color'] : []);
    if (!g.attributes.position || !g.attributes.normal || (!pk && m.map && !g.attributes.uv) || (m.vertexColors && !g.attributes.color)) return null;
    if (m.vertexColors && g.attributes.color.itemSize !== 3) return null;
    const old = m.vertexColors ? g.attributes.color : null;
    if (pk) { // 色を頂点に（材質が頂点の色を使っていたなら、材質の色をかける）
      const n = g.attributes.position.count, c = m.color, arr = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) {
        const r = old ? old.getX(i) : 1, gg = old ? old.getY(i) : 1, b = old ? old.getZ(i) : 1;
        arr[i * 3] = r * c.r; arr[i * 3 + 1] = gg * c.g; arr[i * 3 + 2] = b * c.b;
      }
      g.setAttribute('color', new THREE.BufferAttribute(arr, 3));
    }
    for (const k of Object.keys(g.attributes)) if (!need.includes(k)) g.deleteAttribute(k);
    for (const k of Object.keys(g.morphAttributes)) delete g.morphAttributes[k];
    g.clearGroups();
    return g;
  };
  // 面ごとに材質がちがう形（札：前の面だけ字）は、面の組ごとに分ける
  const slice = (g, start, count) => {
    const s = new THREE.BufferGeometry();
    for (const [k, a] of Object.entries(g.attributes)) s.setAttribute(k, new THREE.BufferAttribute(a.array.slice(start * a.itemSize, (start + count) * a.itemSize), a.itemSize, a.normalized));
    return s;
  };
  const okMat = (m) => m && m.visible && (!m.transparent || transparent);
  root.traverse((o) => {
    if (!o.isMesh || o.isInstancedMesh || o.isSkinnedMesh || own.has(o) || o.userData.noMerge || !shown(o)) return;
    if (o.morphTargetInfluences && o.morphTargetInfluences.length) return;
    const src = o.geometry; if (!src || !src.attributes.position) return;
    if (Object.values(src.attributes).some((a) => a.isInterleavedBufferAttribute)) return;
    let pieces;
    if (Array.isArray(o.material)) {
      if (!src.groups.length || !o.material.every((m) => !m || okMat(m) || !m.visible)) return;
      const base = src.index ? src.toNonIndexed() : src, n = base.attributes.position.count;
      pieces = [];
      for (const gr of src.groups) {
        const m = o.material[gr.materialIndex]; if (!m || !m.visible) continue;
        const cnt = Math.min(gr.count, n - gr.start); if (cnt <= 0) continue;
        pieces.push({ g: slice(base, gr.start, cnt), m });
      }
      if (base !== src) base.dispose();
    } else {
      if (!okMat(o.material)) return;
      pieces = [{ g: src.index ? src.toNonIndexed() : src.clone(), m: o.material }];
    }
    const ready = pieces.map((p) => { const pk = p.m.transparent ? null : plainKey(p.m); return { pk, m: p.m, g: prep(p.g, p.m, pk) }; }); // 透けた物は前と同じく材質ごと（色ちがいをまとめると重なりの順が変わる）
    if (ready.some((p) => !p.g)) { for (const p of ready) if (p.g) p.g.dispose(); return; }
    const ow = ownerOf(o);
    if (!invOf.has(ow)) invOf.set(ow, new THREE.Matrix4().copy(ow.matrixWorld).invert());
    M.multiplyMatrices(invOf.get(ow), o.matrixWorld);
    const cast = castAny ? 'a' : o.castShadow ? 'c' : 'n', rec = receive == null ? (o.receiveShadow ? 'r' : 'n') : 'x';
    for (const { pk, m, g } of ready) {
      g.applyMatrix4(M);
      const key = ow.uuid + '|' + (pk ? 'P:' + pk : 'M:' + m.uuid) + '|' + cast + rec + (o.renderOrder || 0);
      let G = groups.get(key);
      if (!G) groups.set(key, (G = { m: pk ? vcMatOf(pk, m) : m, own: ow, list: [], cast: false, rec: false, order: o.renderOrder || 0 }));
      G.list.push(g); G.cast = G.cast || o.castShadow; G.rec = G.rec || o.receiveShadow;
    }
    done.push(o);
  });
  for (const o of done) o.parent.remove(o);
  const made = [];
  for (const { m, own: ow, list, cast, rec, order } of groups.values()) {
    const g = mergeGeometries(list, false);
    for (const x of list) x.dispose();
    if (!g) continue;
    const mesh = new THREE.Mesh(g, m);
    mesh.castShadow = cast; mesh.receiveShadow = receive == null ? rec : receive; mesh.renderOrder = order;
    ow.add(mesh); made.push(mesh);
  }
  return { merged: done.length, meshes: made.length };
}

// root の中で、update(t) を 2 回ちがう時刻で呼んで動いた物をさがす（動く物の入れ物）
export function movingParts(root, update) {
  const snap = () => { const s = new Map(); root.traverse((o) => s.set(o, o.matrix.toArray().map((x) => x.toFixed(5)).join() + (o.visible ? 'v' : 'h'))); return s; };
  root.updateMatrixWorld(true);
  update(0.37); root.updateMatrixWorld(true); const a = snap();
  update(2.91); root.updateMatrixWorld(true); const b = snap();
  update(0); root.updateMatrixWorld(true);
  const out = new Set();
  for (const [o, v] of a) if (b.get(o) !== v) out.add(o);
  return out;
}

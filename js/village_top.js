// トップ（index.html の 3D の島「島のいま」）に、遊ぶの「村」（js/play/village.js の並び A）と同じ家並みを出す。
//   村人の家 20 軒（名札つき）・石畳の広場・十字の通り・予定地・パン屋と麦畑・レモンティー屋とレモンの木・街灯・花壇・競技場・病院。
//   形は village.js の buildVillage をそのまま使う（village.js は動画の単位で組んで root を 1/1.9 にしている。トップは動画の単位なので root を 1 倍にもどす）。
//   村のまわりの飾りの木と岩（village.js が島の草地に置く物）は出さない。まわりはトップの木と岩（world.json）のまま。
// 町の日数とは別：家並みは「村の形」として 0 日目から出す（config.village.top が false の時は出さない。?village=0 / 1 で切りかえて確かめられる）。
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { buildVillage, VS } from './play/village.js';
import { villageFacilities } from './facilitycard.js';
import { arcadeSpot, tennisSpot } from './arcadedoor.js';
import { planOn, hallOf, streetOf } from './townplan.js';

const K = 1 / VS;

export function villageTopOn(config) {
  const q = new URLSearchParams(location.search).get('village');
  if (q === '0') return false;
  if (q === '1') return true;
  const c = (config && config.village) || {};
  return c.top !== false;
}

// 村のまん中：拠点（world.square）。池（world.pond）が家にかからないよう、南へ少しずらす（池は西の通りの北の家のうしろの空き地に入る）
export function villageCenter(world) {
  const sq = world.square || { x: 0, z: 0 };
  return { x: sq.x, z: sq.z + 6 };
}

// 動かない箱などを、材質ごとに 1 つの形にまとめる（家 20 軒は小さな箱が数千あり、そのままだとスマホで重い）。
//   見えていない物・材質が面ごとにちがう物（札の字の面）・InstancedMesh はそのまま
//   userData.mergeOwn の組（競技場の床の組：サッカー・ラグビーの線、トラック、野球場）は、その組の中だけでまとめる（あとで組ごとに出し入れできる）
function mergeStatic(root) {
  const M = new THREE.Matrix4(), invOf = new Map();
  const groups = new Map(), done = [];
  const shown = (o) => { for (let p = o; p && p !== root; p = p.parent) if (!p.visible) return false; return true; };
  const ownerOf = (o) => { for (let p = o.parent; p && p !== root; p = p.parent) if (p.userData.mergeOwn) return p; return root; };
  root.traverse((o) => {
    if (!o.isMesh || o.isInstancedMesh || o.isSkinnedMesh || Array.isArray(o.material) || !shown(o)) return;
    const m = o.material, need = ['position', 'normal'].concat(m.map ? ['uv'] : [], m.vertexColors ? ['color'] : []);
    let g = o.geometry; if (!need.every((k) => g.attributes[k])) return;
    const own = ownerOf(o);
    if (!invOf.has(own)) invOf.set(own, new THREE.Matrix4().copy(own.matrixWorld).invert());
    g = g.index ? g.toNonIndexed() : g.clone();
    for (const k of Object.keys(g.attributes)) if (!need.includes(k)) g.deleteAttribute(k);
    for (const k of Object.keys(g.morphAttributes)) delete g.morphAttributes[k];
    g.clearGroups();
    g.applyMatrix4(M.multiplyMatrices(invOf.get(own), o.matrixWorld));
    const key = own.uuid + '|' + m.uuid;
    let G = groups.get(key); if (!G) groups.set(key, (G = { m, own, list: [], cast: false }));
    G.list.push(g); G.cast = G.cast || o.castShadow; done.push(o);
  });
  for (const o of done) o.parent.remove(o);
  for (const { m, own, list, cast } of groups.values()) {
    const g = mergeGeometries(list, false);
    for (const x of list) x.dispose();
    if (!g) continue;
    const mesh = new THREE.Mesh(g, m); mesh.castShadow = cast; mesh.receiveShadow = true; own.add(mesh);
  }
}

// 長方形（真上から見た四角）を、すき間なくおおう円に分ける（トップの当たりは円）
function rectCircles(s, out, extra) {
  const w = s.x1 - s.x0, d = s.z1 - s.z0;
  const r0 = Math.max(0.3, Math.min(2.5, Math.min(w, d) / 2));
  const nx = Math.max(1, Math.ceil(w / (r0 * 1.4))), nz = Math.max(1, Math.ceil(d / (r0 * 1.4)));
  const cw = w / nx, cd = d / nz, r = Math.hypot(cw, cd) / 2;
  for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) out.push({ x: s.x0 + (i + 0.5) * cw, z: s.z0 + (j + 0.5) * cd, r, village: s.kind, ...extra });
}

export function makeVillageTop({ config, villagers, world, state = null }) {
  const C = villageCenter(world);
  // 村の家・間の路地を置かない所（村の座標＝トップ − C）：池（ふちに人が立つ分も）、
  //   町の予定地（config.townPlan.soon の黒い教会と、集会所から扉の前を通って横の通りへの小道）、野菜畑と直売所（world.garden）。
  //   教会と畑は今は本番に出していない（soonOn・farming.garden.top）が、あとで出した時に家と重ならないよう、出していなくても空けておく
  const keep = [];
  if (world.pond) keep.push({ ell: { cx: world.pond.x - C.x, cz: world.pond.z - C.z, rx: world.pond.r + 2.6, rz: world.pond.r + 2.6 } });
  const P = config && config.townPlan;
  if (planOn(world, config) && P.soon && P.soon.length) {
    const HL = hallOf(world, config), ST = streetOf(world, config);
    if (ST) for (const q of P.soon) {
      const p = ST.at(q.s, q.v), rot = HL ? Math.atan2(HL.x - p.x, HL.z - p.z) : 0, ux = Math.sin(rot), uz = Math.cos(rot);
      keep.push({ ell: { cx: p.x - C.x + ux * 0.3, cz: p.z - C.z + uz * 0.3, rx: 4.8, rz: 4.8 } });
      if (HL) {
        const v = ST.sv(p).v, sg = Math.sign(v) || 1, a = { x: HL.x - ux * (HL.r - 0.4), z: HL.z - uz * (HL.r - 0.4) }, e = ST.at(ST.sv(p).s, sg * (ST.D.street || 22));
        const n = Math.ceil(Math.hypot(e.x - a.x, e.z - a.z) / 1.5);
        for (let i = 0; i <= n; i++) keep.push({ ell: { cx: a.x + (e.x - a.x) * i / n - C.x, cz: a.z + (e.z - a.z) * i / n - C.z, rx: 1.6, rz: 1.6 } });
      }
    }
  }
  // 建設中の建物（博物館の 150 人待ち state.museum.site・投票で決まって材料を集めている state.plan.site）の足場と柵：家がかからないように空けておく
  //   （12/8 本人のスクショ：博物館の建設中の木の枠に家が重なっていた。建設中の囲いは半径 6.4）
  for (const s of [state && state.museum && !state.museum.open ? state.museum.site : null, state && state.plan ? state.plan.site : null]) {
    if (s && Number.isFinite(s.x) && Number.isFinite(s.z)) keep.push({ site: true, road: true, ell: { cx: s.x - C.x, cz: s.z - C.z, rx: 7.4, rz: 7.4 } });
  }
  // 町の建物（小屋はのぞく：家並みの家が住む所。js/town.js で出さない）にも家がかからないように
  for (const b of world.buildings || []) if (b.type !== 'hut') { const L = ((config.buildings || {})[b.type] || {}).look || {}, k = L.scale || 1, r = Math.hypot(L.w || 6, L.d || 6) / 2 * k + 1; keep.push({ site: true, road: true, ell: { cx: b.x - C.x, cz: b.z - C.z, rx: r, rz: r } }); }
  if (world.garden && Array.isArray(world.garden.plots)) { // 畑の四角（tools/garden.js の inGarden：横 -6.9〜10.4・前後 ±5.5）を、まん中から 11.5 の円で
    const G = world.garden, gc = Math.cos(G.rot || 0), gs = Math.sin(G.rot || 0), lx = 1.75; // 四角のまん中（畑の向きでまわす）
    keep.push({ ell: { cx: G.x + lx * gc - C.x, cz: G.z - lx * gs - C.z, rx: 10.5, rz: 10.5 } });
  }
  const V = buildVillage({ config, villagers, top: true, keep });
  const root = V.root;
  V.scene.remove(root);
  // 釣り場（桟橋・小舟・釣り人）は村の島の岸に合わせて作るので、トップ（岸の位置がちがう）では森の中に浮いてしまう。トップには出さない
  const fg = V.extras && V.extras.fishing && V.extras.fishing.group;
  if (fg) for (const o of root.children.slice()) if (o.isGroup && o.position.distanceTo(fg.position) < 1e-6 && o.rotation.y === fg.rotation.y) root.remove(o);
  // 村の場面の島（草地・浜・海）と光は使わないので捨てる
  V.scene.traverse((o) => { if (o.isMesh) { o.geometry.dispose(); for (const m of [].concat(o.material)) { if (m.map) m.map.dispose(); m.dispose(); } } });
  // まわりの飾りの岩（自然な岩）と木（実のない木）は出さない。レモンの木（実あり）は残す
  const ring = root.children.filter((o) => (o.isMesh && o.material && o.material.flatShading && o.material.vertexColors) || (o.userData.tree && !(o.userData.tree.apples && o.userData.tree.apples.visible)));
  const ringAt = ring.map((o) => ({ x: o.position.x * K, z: o.position.z * K }));
  for (const o of ring) root.remove(o);
  // 道の板の高さ（村は 0.07〜0.16）は 1/4 にする：トップの村人・動物・たき火は地面（0）に立つので、足が道にうまらない。
  //   道の上に立てた物（街灯・花壇・札）も同じだけ下げる（浮かない）
  const FLAT = 0.25;
  for (const o of root.children) {
    if (o.isInstancedMesh && o.material && o.material.polygonOffset) o.scale.y = FLAT;
    else if (o.position.y > 0.001 && o.position.y < 0.2) o.position.y *= FLAT;
  }
  root.scale.setScalar(1); root.position.set(C.x, 0, C.z);
  root.updateMatrixWorld(true);
  // 家の箱（トップの座標）と住む人。押した家の中を見る（houseAt）ため。まとめる前に測る
  // 押すとカードが出る施設（js/facilitycard.js）：まとめる前に、場所の箱と模型の写しを取っておく
  //   pick：押した所が本当に施設の形に当たったかを見る写し（トップの座標に置いたまま。描かない）。箱だけだと、競技場の高い観客席・照明の箱が
  //   となりの家の上にかぶって、家を押しても競技場のカードが出てしまう（12/8 本人「スタジアムの近くの家を触ったらスタジアムが出る」）
  const facilities = villageFacilities(V).map((f) => {
    f.model.updateWorldMatrix(true, false);
    const pick = f.model.clone(true); pick.matrixAutoUpdate = false; pick.matrix.copy(f.model.matrixWorld); pick.updateMatrixWorld(true);
    return { ...f, model: f.model.clone(true), pick };
  });
  const houseBoxes = V.houses.map((h) => ({ box: new THREE.Box3().setFromObject(h.g), v: h.v }));
  // 住む人ごとの家（トップの座標）：まん中・向き・半径（家の前に立つ所を決める。js/town.js の homeBOf）
  //   r：まん中から正面の壁まで（家の前に立つ所＝まん中から正面へ r＋0.6）。マンションの人は、その棟の入口の前（中に入って自分の部屋で寝る）
  const homeOf = (box, rot, key, apt) => { const sx = box.max.x - box.min.x, sz = box.max.z - box.min.z; return { key, x: (box.min.x + box.max.x) / 2, z: (box.min.z + box.max.z) / 2, rot, r: Math.abs(Math.sin(rot)) * sx / 2 + Math.abs(Math.cos(rot)) * sz / 2, apt: !!apt }; };
  const homes = V.houses.map((h, i) => (h.v ? homeOf(houseBoxes[i].box, h.rot, h.v.key) : null)).filter(Boolean);
  for (const a of V.apts || []) { const box = new THREE.Box3().setFromObject(a.g); for (const q of a.res) if (q.v) homes.push(homeOf(box, a.rot, q.v.key, true)); }
  for (const a of V.apts || []) houseBoxes.push({ box: new THREE.Box3().setFromObject(a.g), v: null, apt: { name: a.name, type: a.type, res: a.res } }); // マンション（テスト）：押すと住む人の一覧
  const tennis = tennisSpot(V); // テニスコート：押すと遊ぶのテニスタブへ（管理者だけ。js/town.js）
  const arcade = arcadeSpot(V); // ゲームセンター：押すと遊ぶのゲーセンタブへ（js/arcadedoor.js）
  // 競技場の試合（ためし・管理者だけ。js/stadiumtop.js）に渡す物：村の道さがし・床の高さ・家（遊びの単位。トップ＝ C ＋ 遊びの単位 × VS）
  const games = V.stadium && V.info.layout.stadium ? { stadium: V.stadium, houses: V.houses, findPath: V.findPath, nearestWalkable: V.nearestWalkable, walkable: V.walkable, floorAt: V.floorAt, padAt: V.padAt, K: V.K, STAD: { x: V.info.layout.stadium.x / V.K, z: V.info.layout.stadium.z / V.K }, box: new THREE.Box3().setFromObject(V.stadium.group), flat: FLAT } : null;
  mergeStatic(root);
  // 当たり（トップの座標）。飾りの木と岩の分は除く
  const isRing = (s) => (s.kind === 'rock') || (s.kind === 'tree' && ringAt.some((p) => Math.abs((s.x0 + s.x1) / 2 - p.x) < 0.05 && Math.abs((s.z0 + s.z1) / 2 - p.z) < 0.05));
  const rects = V.solids.filter((s) => !isRing(s)).map((s) => ({ kind: s.kind, x0: C.x + s.x0 * VS, x1: C.x + s.x1 * VS, z0: C.z + s.z0 * VS, z1: C.z + s.z1 * VS }));
  const circles = [];
  for (const s of rects) rectCircles(s, circles);
  // 道・広場・競技場の床の上か（トップの座標）
  const onFloor = (x, z) => V.floorAt((x - C.x) * K, (z - C.z) * K) > 0;
  const inRect = (x, z, m) => rects.some((s) => x > s.x0 - m && x < s.x1 + m && z > s.z0 - m && z < s.z1 + m);
  // その所に村の物（建物・柵・道・床）があるか。m はまわりにあける幅
  const covered = (x, z, m = 0) => {
    if (inRect(x, z, m) || onFloor(x, z)) return true;
    if (m > 0) for (let k = 0; k < 8; k++) { const a = (k / 8) * Math.PI * 2; if (onFloor(x + Math.cos(a) * m, z + Math.sin(a) * m)) return true; }
    return false;
  };
  // 村の外わく（カメラの寄せ方に使う）
  let R = 0;
  for (const s of rects) for (const [x, z] of [[s.x0, s.z0], [s.x1, s.z0], [s.x0, s.z1], [s.x1, s.z1]]) R = Math.max(R, Math.hypot(x - C.x, z - C.z));
  // 押した所の家（いちばん手前）：{ v（住む人。いなければ null）, d（カメラからの近さ） }
  const _p = new THREE.Vector3();
  const houseAt = (ray) => { let best = null; for (const h of houseBoxes) if (ray.intersectBox(h.box, _p)) { const d = _p.distanceTo(ray.origin); if (!best || d < best.d) best = { v: h.v, d, apt: h.apt }; } return best; };
  return { tennis, root, center: C, rects, circles, covered, radius: R, houses: V.houses.length, apts: (V.apts || []).map((a) => ({ name: a.name, type: a.type, n: a.res.length, x: a.x + C.x, z: a.z + C.z })), shops: V.shops.length, houseAt, homes, facilities, arcade, games };
}

// 村にかかるトップの木と岩を、描く・当たる一覧から除く（world.json は変えない）。
//   木は葉の広さ＋通れるすき間（家と家・競技場のあいだに 1 本だけ残って、葉が屋根や観客席に重なって見えないように）、岩は形の大きさ＋少し
export function clearForVillage(world, VT) {
  const A = VT.rects.filter((s) => s.kind === 'apt'), nearApt = (x, z, m) => A.some((s) => x > s.x0 - m && x < s.x1 + m && z > s.z0 - m && z < s.z1 + m); // マンション（テスト）：高いので葉が壁にかからないよう広めに
  const keepT = (t) => !VT.covered(t.x, t.z, 3.4 * (t.size || 1) + 4.5) && !nearApt(t.x, t.z, 3.4 * (t.size || 1) + 8);
  const keepR = (r) => !VT.covered(r.x, r.z, 4) && !nearApt(r.x, r.z, 7);
  const nT = world.trees.length, nR = world.rocks.length;
  world.trees = world.trees.filter(keepT); world.rocks = world.rocks.filter(keepR);
  if (Array.isArray(world.bushes)) world.bushes = world.bushes.filter((b) => !VT.covered(b.x, b.z, 1.2));
  return { trees: nT - world.trees.length, rocks: nR - world.rocks.length };
}

// 草花（見た目だけの小さな箱）のうち、村の建物・道の上の物を隠す
export function hideDecoInVillage(decoInst, VT) {
  const m4 = new THREE.Matrix4(), v3 = new THREE.Vector3();
  for (const inst of decoInst) {
    let ch = false;
    for (let i = 0; i < inst.count; i++) { inst.getMatrixAt(i, m4); v3.setFromMatrixPosition(m4); if (v3.y > -10 && VT.covered(v3.x, v3.z, 0.4)) { m4.makeTranslation(v3.x, -60, v3.z); inst.setMatrixAt(i, m4); ch = true; } }
    if (ch) inst.instanceMatrix.needsUpdate = true;
  }
}

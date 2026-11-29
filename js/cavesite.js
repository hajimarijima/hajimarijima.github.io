// 洞窟の場所さがし（three.js を使わない。js/cave3d.js とテストで共通）。持ち主が「いい感じ」と言った見本（動画の cave_world.js）と同じ決まり。
//   findCavern：深い大きな空洞と地底湖 / findSpots：鉱石の見える掘る所 / findSlope：山の急な斜面のふもと（入口）
//   carveTunnel：ふもとから山の中へ、3 マスで 1 段ずつゆるく下るトンネルを掘り、奥で深い空洞へつなぐ（自然生成の洞窟は地上まで横に開かないため）
//   掘った跡は EDITS（チャンクごと）。メッシュを作る時は、となりのチャンクの分も渡す（js/cave3d.js。境目の面がぬけて壁が透けないように）
import { createWorldGen, CH, HGT, SEA, B } from './worldgen.js';

export const CAVE_SEEDS = ['53', '19', '5', '37'];
export function buildCaveSite(seeds = CAVE_SEEDS) {
  // ---------- 場所さがし ----------
  let GEN, blk;
  const getBlocks = (cx, cz) => { const k = cx + ',' + cz; if (!blk.has(k)) blk.set(k, GEN.blocksOf(GEN.generate(cx, cz))); return blk.get(k); };
  let EDITS = new Map(); // 'cx,cz' → Map('lx,y,lz' → id)（入口のトンネルで掘った所）
  function blockAt(x, y, z) {
    if (y < 0) return B.BEDROCK; if (y >= HGT) return B.AIR;
    const cx = Math.floor(x / CH), cz = Math.floor(z / CH), lx = x - cx * CH, lz = z - cz * CH;
    const ed = EDITS.get(cx + ',' + cz); if (ed) { const e = ed.get(lx + ',' + y + ',' + lz); if (e !== undefined) return e; }
    return getBlocks(cx, cz)[(y * CH + lz) * CH + lx];
  }
  function setAir(x, y, z) {
    const b = blockAt(x, y, z); if (b === B.AIR || b === B.WATER || b === B.LAVA || b === B.BEDROCK) return;
    const cx = Math.floor(x / CH), cz = Math.floor(z / CH), k = cx + ',' + cz;
    if (!EDITS.has(k)) EDITS.set(k, new Map());
    EDITS.get(k).set((x - cx * CH) + ',' + y + ',' + (z - cz * CH), B.AIR);
  }
  function setBlock(x, y, z, id) {
    const cx = Math.floor(x / CH), cz = Math.floor(z / CH), k = cx + ',' + cz;
    if (!EDITS.has(k)) EDITS.set(k, new Map());
    EDITS.get(k).set((x - cx * CH) + ',' + y + ',' + (z - cz * CH), id);
  }
  // 掘る場所：後ろを少し広げ、正面の壁に鉱石を何個か見せる
  function prepSpot(sp) {
    const [x, y, z] = sp.stand, [ox, oz] = sp.face, sx = -oz, sz = ox;
    for (let k = 0; k <= 4; k++) for (let l = -2; l <= 2; l++) {
      const X = x - ox * k + sx * l, Z = z - oz * k + sz * l;
      for (let dy = 0; dy <= 3; dy++) setAir(X, y + dy, Z);
      if (blockAt(X, y - 1, Z) === B.AIR) setBlock(X, y - 1, Z, B.STONE);
    }
    // 鉄は斜めにのびる細い鉱脈（5 個）。金は少しはなれて 1 個だけ。ダイヤは出さない（まれ）
    for (const [l, dy] of [[-1, 0], [0, 0], [0, 1], [1, 1], [1, 2]]) setBlock(x + ox + sx * l, y + dy, z + oz + sz * l, B.IRON);
    setBlock(x + ox - sx * 3, y + 2, z + oz - sz * 3, B.GOLD);
  }
  // 山の急な斜面：そこから d の向きへ 6 マスで 7 マス以上下がる。ふもとの高さが入口の床
  function findSlope(c) {
    const D = [[1, 0], [-1, 0], [0, 1], [0, -1]]; let best = null;
    for (let r = 10; r <= 96; r += 2) for (let a = 0; a < 40; a++) {
      const x = Math.round(c[0] + Math.cos(a / 40 * Math.PI * 2) * r), z = Math.round(c[2] + Math.sin(a / 40 * Math.PI * 2) * r);
      const h0 = GEN.heightAt(x, z); if (h0 < SEA + 8) continue;
      for (const [dx, dz] of D) {
        const y0 = GEN.heightAt(x + dx * 6, z + dz * 6), yf = GEN.heightAt(x + dx * 10, z + dz * 10);
        if (y0 < SEA + 1 || h0 - y0 < 6 || Math.abs(yf - y0) > 3) continue; // 斜面の下はなだらか（村人が歩いて来られる）
        // 中へ向かっても山が低くならない（トンネルの上に岩がのる）
        if (GEN.heightAt(x - dx * 6, z - dz * 6) < h0) continue;
        // ふもとから急に立ち上がる崖（入口の 3 マス奥で +5、6 マス奥で +7 以上）。ゆるい坂だと口があかず溝になる
        const fx = x + dx * 6, fz = z + dz * 6;
        if (GEN.heightAt(fx - dx * 5, fz - dz * 5) < y0 + 6) continue;
        // 外は広く開けている（入口の前 6〜22 マス・左右 ±8 マスに高い所がない）。谷の中の入口はカメラが入らない
        let open = true;
        for (let s = 7; s <= 16 && open; s += 3) for (let l = -4; l <= 4 && open; l += 4) if (GEN.heightAt(x + dx * s - dz * l, z + dz * s + dx * l) > y0 + 4) open = false;
        if (!open) continue;
        const sc = (h0 - y0) * 2 - r * 0.3; if (!best || sc > best.sc) best = { sc, p: [x + dx * 6, y0, z + dz * 6], d: [dx, dz], h: h0 };
      }
    }
    return best;
  }
  // 入口のトンネル：ふもとから山の中へ、太さを少しずつ変えながら掘り、下りながら大空洞へつなぐ（自然な洞窟に見えるように）
  function carveTunnel(m, c) {
    const [ox, oy, oz] = m.p, [dx, dz] = m.d;
    const sx = -dz, sz = dx;
    // 入口からはゆるい下り坂（3 マスで 1 段）。山の中で地面から 6 マス以上下にいられる所まで（最大 26 マス）
    let L = 6; while (L < 26 && GEN.heightAt(Math.floor(ox - dx * (L + 2)), Math.floor(oz - dz * (L + 2))) >= oy - (L + 2) / 3 + 6) L++;
    const A0 = [ox + dx * 1.5, oy, oz + dz * 1.5], A1 = [ox - dx * L * 0.5 + sx * 2.5, oy - L / 6, oz - dz * L * 0.5 + sz * 2.5], A2 = [ox - dx * L, oy - L / 3, oz - dz * L];
    const B1 = [A2[0] - dx * 6 - sx * 2, A2[1] - 2, A2[2] - dz * 6 - sz * 2], B2 = [c[0] + 0.5, c[1], c[2] + 0.5];
    const NA = Math.ceil((L + 1.5) * 2), NB = Math.ceil((Math.hypot(B2[0] - A2[0], B2[2] - A2[2]) + Math.abs(B2[1] - A2[1]) + 6) * 2);
    const bez = (P, Q, R, s) => [0, 1, 2].map((k) => (1 - s) * (1 - s) * P[k] + 2 * (1 - s) * s * Q[k] + s * s * R[k]);
    const path = [];
    for (let i = 0; i <= NA + NB; i++) {
      const q = i <= NA ? bez(A0, A1, A2, i / NA) : bez(A2, B1, B2, (i - NA) / NB), s = i / (NA + NB);
      const r = (i < 4 ? 2.2 : 1.9) + 0.3 * Math.sin(s * 23.0) + 0.15 * Math.sin(s * 57.0 + 2.0);
      path.push([q, r]);
      const R = Math.ceil(r + 1);
      for (let yy = -1; yy <= Math.ceil(r * 1.25 * 2); yy++) for (let zz = -R; zz <= R; zz++) for (let xx = -R; xx <= R; xx++) {
        const X = Math.floor(q[0]) + xx, Y = Math.floor(q[1]) + yy, Z = Math.floor(q[2]) + zz;
        const cy = q[1] + r * 0.8; // 床がだいたい q の高さになるよう、楕円の中心を上げる（天井は床から 3.5 マスほど）
        const e = ((X + 0.5 - q[0]) ** 2 + (Z + 0.5 - q[2]) ** 2) / (r * r) + ((Y + 0.5 - cy) / (r * 0.95)) ** 2;
        // 天井は地面から 2 マス以上残す（上に穴があかないように）。斜面の前（外の地面が床と同じ高さの所）はそのまま開ける
        const top = GEN.heightAt(X, Z);
        if (e <= 1 && Y >= Math.floor(q[1]) && (Y <= top - 2 || top <= Math.floor(q[1]) + 3)) setAir(X, Y, Z);
      }
    }
    path.gentle = NA;
    return path;
  }
  const air =(x, y, z) => blockAt(x, y, z) === B.AIR;
  const solid = (b) => b !== B.AIR && b !== B.WATER && b !== B.LAVA && b !== B.LEAVES && b !== B.LOG;
  const sol = (x, y, z) => solid(blockAt(x, y, z));
  const ORES = new Set([B.COAL, B.IRON, B.GOLD, B.DIAMOND]);
  // 山の斜面に横向きに開いた口：中は 3 マスの高さの空気・床あり・上に 5 マス以上の岩。外の側は同じ高さの地面が続く
  function findMouth(R) {
    const D = [[1, 0], [-1, 0], [0, 1], [0, -1]];
    for (let r = 0; r <= R; r += 2) for (let a = 0; a < Math.max(8, r); a++) {
      const x = Math.round(Math.cos(a / Math.max(8, r) * Math.PI * 2) * r), z = Math.round(Math.sin(a / Math.max(8, r) * Math.PI * 2) * r);
      const h = GEN.heightAt(x, z); if (h < SEA + 8) continue;
      for (let y = Math.max(SEA + 2, h - 30); y <= h - 6; y++) {
        if (!(air(x, y, z) && air(x, y + 1, z) && air(x, y + 2, z) && sol(x, y - 1, z) && sol(x, y + 4, z) && sol(x, y + 5, z))) continue;
        for (const [dx, dz] of D) {
          let ok = true;
          // 外へ 2〜9 マス：同じくらいの高さの地面（上は空）
          for (let s = 3; s <= 9 && ok; s++) { const hh = GEN.heightAt(x + dx * s, z + dz * s); if (hh > y + 1 || hh < y - 2) ok = false; }
          for (let s = 1; s <= 2 && ok; s++) if (!(air(x + dx * s, y, z + dz * s) && air(x + dx * s, y + 1, z + dz * s))) ok = false;
          // 中へ 1〜4 マス：トンネルが続く
          for (let s = 1; s <= 4 && ok; s++) if (!(air(x - dx * s, y, z - dz * s) && air(x - dx * s, y + 1, z - dz * s))) ok = false;
          // 口の横は岩（壁に囲まれた口に見える）
          if (ok && !(sol(x + dz * 3, y + 1, z + dx * 3) || sol(x - dz * 3, y + 1, z - dx * 3))) ok = false;
          if (ok) return { p: [x, y, z], d: [dx, dz], h };
        }
      }
    }
    return null;
  }
  function findCavern(cxm, czm, R) {
    let cavern = null, lake = null;
    for (let cz = czm - R; cz <= czm + R; cz++) for (let cx = cxm - R; cx <= cxm + R; cx++) {
      const b = getBlocks(cx, cz); let lakeN = 0, lp = null;
      for (let z = 2; z < CH - 2; z += 2) for (let x = 2; x < CH - 2; x += 2) {
        const X = cx * CH + x, Z = cz * CH + z, top = GEN.heightAt(X, Z);
        for (let y = 14; y < Math.min(top - 10, 60); y += 2) {
          const v = b[(y * CH + z) * CH + x];
          if (v === B.WATER && b[((y + 1) * CH + z) * CH + x] === B.AIR) { lakeN++; if (!lp) lp = [X, y, Z]; }
          if (v === B.AIR && y % 4 === 0) {
            let n = 0; for (let dy = -4; dy <= 4; dy += 2) for (let dz = -6; dz <= 6; dz += 3) for (let dx = -6; dx <= 6; dx += 3) if (air(X + dx, y + dy, Z + dz)) n++;
            if (!cavern || n > cavern.n) cavern = { n, p: [X, y, Z] };
          }
        }
      }
      if (lakeN > 2 && (!lake || lakeN > lake.n)) lake = { n: lakeN, p: lp };
    }
    return { cavern: cavern && cavern.p, lake: lake && lake.p };
  }
  function findSpots(c) {
    const [cx0, cy0, cz0] = c, spots = [];
    for (let r = 0; r < 28 && spots.length < 3; r += 2) for (let dz = -r; dz <= r; dz++) for (let dx = -r; dx <= r; dx++) {
      if (Math.max(Math.abs(dx), Math.abs(dz)) !== r) continue;
      for (let dy = -8; dy <= 8; dy++) {
        const x = cx0 + dx, y = cy0 + dy, z = cz0 + dz;
        if (!air(x, y, z) || !air(x, y + 1, z) || !air(x, y + 2, z) || !sol(x, y - 1, z)) continue;
        for (const [ox, oz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const o = blockAt(x + ox, y, z + oz), o2 = blockAt(x + ox, y + 1, z + oz);
          // 鉱石はまれなので、鉱石が見えていなくても固い岩の壁なら選ぶ（prepSpot が細い鉄の鉱脈と金 1 個を置く）
          const ore = ORES.has(o) ? [x + ox, y, z + oz, o] : ORES.has(o2) ? [x + ox, y + 1, z + oz, o2] : solid(o) && solid(o2) && o !== B.DIRT && o !== B.GRASS ? [x + ox, y, z + oz, B.IRON] : null;
          // 後ろ（カメラ側）も 3 マス空いている所だけ
          const roomy = [2, 3, 4].every((k) => [-1, 0, 1].every((l) => air(x - ox * k + oz * l, y + 1, z - oz * k + ox * l)));
          if (ore && roomy && !spots.some((s) => Math.hypot(s.stand[0] - x, s.stand[2] - z) < 2.5)) spots.push({ stand: [x, y, z], ore, face: [ox, oz] });
        }
      }
    }
    return spots;
  }
  function lakeView(L) {
    const [lx, ly, lz] = L; let best = null;
    for (let r = 4; r <= 10; r++) for (let a = 0; a < 16; a++) for (let dy = 2; dy <= 6; dy++) {
      const x = Math.round(lx + Math.cos(a / 16 * Math.PI * 2) * r), z = Math.round(lz + Math.sin(a / 16 * Math.PI * 2) * r), y = ly + dy;
      if (!air(x, y, z) || !air(x, y + 1, z)) continue;
      let ok = 0; for (let t = 1; t <= 8; t++) { const f = t / 9, b = blockAt(Math.round(x + (lx - x) * f), Math.round(y + (ly + 1 - y) * f), Math.round(z + (lz - z) * f)); if (b !== B.AIR && b !== B.WATER) break; ok++; }
      const sc = ok * 10 + r; if (!best || sc > best.sc) best = { sc, p: [x + 0.5, y + 0.5, z + 0.5] };
    }
    return best && best.p;
  }
  // その場所の床の高さ（上から下へ、最初の固い所の上）
  function floorAt(x, z, yTop) { for (let y = yTop; y > 1; y--) if (sol(Math.floor(x), y - 1, Math.floor(z)) && air(Math.floor(x), y, Math.floor(z))) return y; return yTop; }

  let SITE = null, SEED = null;
  for (const s of seeds) { // 19：ふもとから 34 マス立ち上がる山がある
    GEN = createWorldGen(s); blk = new Map(); EDITS = new Map();
    const c = findCavern(0, 0, 3); if (!c.cavern || !c.lake) continue;
    const spots = findSpots(c.cavern); if (spots.length < 2) continue;
    const lv = lakeView(c.lake); if (!lv) continue;
    const m = findSlope(c.cavern); if (!m) continue;
    const path = carveTunnel(m, c.cavern);
    spots.slice(0, 2).forEach(prepSpot);
    SITE = { mouth: m, cavern: c.cavern, lake: c.lake, lakeCam: lv, spots, gentle: path.gentle, tun: path.map((p) => p[0]), tunR: path.map((p) => p[1]), path: path.filter((_, i) => i % 6 === 0).map((p) => p[0].map(Math.round)) }; SEED = s; break;
  }

  return { GEN, SITE, SEED, EDITS, blockAt, air, sol, solid, floorAt, ORES };
}

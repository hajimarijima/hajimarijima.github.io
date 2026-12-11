// たたかいの雑魚敵と中ボス（場面ごと）。どれも箱を組んだ立体。前は -x 向き、足もとは y = 0
//   makeMob(THREE, kind) → { g, body, fx, P, h, name, kind }
//     body：体（はねる・かたむく）。fx：飛び道具や衝撃波（g の子。攻撃の時だけ見える）。P：動く部分
//   animMob(m, t, atk) … t＝時刻（秒）、atk＝攻撃の進み 0〜1（攻撃していない時は null）
//     攻撃は どれも「ためる（0〜0.35）→ 当てる（0.35〜0.55）→ もどる（0.55〜1）」。当たるのは 0.45 ごろ
//   ためし用（job_test・mob_zoo）。まだ本番では使っていない
export const MOBS = {
  grass: { mobs: ['slime', 'blueslime', 'leafslime'], mid: 'kingslime' },
  cave: { mobs: ['bat', 'rockling', 'mushroom'], mid: 'bigbat' },
  snow: { mobs: ['snowman', 'penguin', 'icewisp'], mid: 'yeti' },
  desert: { mobs: ['cactus', 'mummy', 'snake'], mid: 'pharaoh' },
  volcano: { mobs: ['fireball', 'magmacrab', 'salamander'], mid: 'fiend' },
};
export const MOB_NAME = {
  slime: 'スライム', blueslime: 'あおスライム', leafslime: 'はっぱスライム', kingslime: 'キングスライム',
  bat: 'コウモリ', rockling: 'いわころ', mushroom: 'ひかりキノコ', bigbat: '大コウモリ',
  snowman: 'ゆきだるま', penguin: 'ペンギン', icewisp: 'こおりの精', yeti: '雪男',
  cactus: 'サボテンくん', mummy: 'ミイラ', snake: 'すなヘビ', pharaoh: 'ファラオ',
  fireball: 'ひのたま', magmacrab: 'マグマガニ', salamander: 'ほのおトカゲ', fiend: 'ほのおの魔人',
};
// 攻撃の名前（戦いの画面に出す）
export const MOB_ATK = {
  slime: 'たいあたり', blueslime: 'たいあたり', leafslime: 'はっぱとばし', kingslime: 'のしかかり',
  bat: 'きゅうこうか', rockling: 'ずつき', mushroom: 'ほうしの煙', bigbat: 'ちょうおんぱ',
  snowman: '雪玉なげ', penguin: 'はらすべり', icewisp: 'こおりの矢', yeti: '大地くだき',
  cactus: 'トゲとばし', mummy: 'つかみかかり', snake: 'かみつき', pharaoh: '王の呪い',
  fireball: 'ほのお突進', magmacrab: 'はさみうち', salamander: '火炎の息', fiend: '火球なげ',
};

export function makeMob(THREE, kind) {
  const lam = (c, o = {}) => new THREE.MeshLambertMaterial({ color: c, ...o });
  const basic = (c, o = {}) => new THREE.MeshBasicMaterial({ color: c, ...o });
  const box = (w, h, d, m, x = 0, y = 0, z = 0) => { const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); b.position.set(x, y, z); b.castShadow = true; b.receiveShadow = true; return b; };
  const grp = (par, x = 0, y = 0, z = 0) => { const q = new THREE.Group(); q.position.set(x, y, z); par.add(q); return q; };
  const glow = (m) => { m.castShadow = false; return m; };
  const g = new THREE.Group(), body = grp(g), fx = grp(g); fx.visible = false;
  const P = {};
  const add = (...a) => { const m = box(...a); body.add(m); return m; };
  const K = '#1a1a1a';
  const eyes = (x, y, zs, s = 1, col = K, par = body) => { for (const z of zs) { par.add(box(0.03, 0.13 * s, 0.1 * s, basic(col), x, y, z)); if (col === K) par.add(box(0.03, 0.05 * s, 0.05 * s, basic(0xffffff), x - 0.01, y + 0.04 * s, z - 0.02 * s)); } };
  const slime = (col, sc = 1) => {
    add(0.45 * sc, 0.38 * sc, 0.45 * sc, lam(new THREE.Color(col).multiplyScalar(0.7)), 0, 0.3 * sc, 0);
    add(0.8 * sc, 0.7 * sc, 0.8 * sc, lam(col, { transparent: true, opacity: 0.72 }), 0, 0.35 * sc, 0);
    eyes(-0.41 * sc, 0.42 * sc, [-0.16 * sc, 0.16 * sc], sc);
    add(0.03, 0.04 * sc, 0.18 * sc, basic(K), -0.41 * sc, 0.26 * sc, 0);
  };
  // 飛び道具（fx の中。攻撃の時に動かす）
  const shot = (mk) => { const q = grp(fx); mk(q); return q; };
  const ring = (col, r = 0.6) => shot((q) => { for (let i = 0; i < 12; i++) { const a = i / 12 * Math.PI * 2; q.add(glow(box(0.18, 0.06, 0.18, basic(col, { transparent: true, opacity: 0.85 }), Math.cos(a) * r, 0.05, Math.sin(a) * r))); } });
  const puffs = (col, n, sz) => shot((q) => { for (let i = 0; i < n; i++) q.add(glow(box(sz, sz, sz, basic(col, { transparent: true, opacity: 0.8 })))); });
  let h = 1, name = MOB_NAME[kind] || kind;

  // ───── 草原 ─────
  if (kind === 'slime' || kind === 'blueslime') slime(kind === 'slime' ? 0x5ad86a : 0x6ab0ff);
  else if (kind === 'leafslime') {
    slime(0xa8d84a);
    add(0.06, 0.22, 0.06, lam(0x4a8a2a), 0, 0.8, 0);
    for (const s of [-1, 1]) { const l = add(0.28, 0.05, 0.16, lam(0x5ab83a), 0.02, 0.9, s * 0.12); l.rotation.x = s * 0.5; }
    P.leaves = shot((q) => { for (let i = 0; i < 3; i++) { const l = glow(box(0.24, 0.04, 0.14, lam(0x5ab83a))); l.position.set(0, 0, (i - 1) * 0.3); q.add(l); } });
  } else if (kind === 'kingslime') {
    slime(0x4ac85a, 2.2); h = 2.3;
    const gd = lam(0xf2c030), rb = basic(0xe0304a);
    add(0.9, 0.22, 0.9, gd, 0, 1.66, 0);
    for (const [x, z] of [[-0.38, -0.38], [-0.38, 0.38], [0.38, -0.38], [0.38, 0.38], [-0.38, 0], [0.38, 0], [0, -0.38], [0, 0.38]]) add(0.14, 0.2, 0.14, gd, x, 1.86, z);
    add(0.06, 0.12, 0.12, rb, -0.46, 1.68, 0);
    P.ring = ring(0x9af0a0, 1.0);
  }
  // ───── 洞窟 ─────
  else if (kind === 'bat' || kind === 'bigbat') {
    const s = kind === 'bigbat' ? 2.3 : 1, fur = lam(0x6a5a80), mem = lam(0x8a5aa0, { side: THREE.DoubleSide }), y0 = kind === 'bigbat' ? 1.5 : 1.15;
    body.position.y = y0; P.y0 = y0; h = y0 + 0.5 * s;
    body.add(box(0.42 * s, 0.4 * s, 0.4 * s, fur, 0, 0, 0)); body.add(box(0.36 * s, 0.3 * s, 0.34 * s, fur, -0.05 * s, 0.3 * s, 0));
    P.wings = [];
    for (const z of [-1, 1]) {
      body.add(box(0.08 * s, 0.16 * s, 0.08 * s, fur, -0.02 * s, 0.52 * s, z * 0.11 * s));
      const w = grp(body, 0, 0.08 * s, z * 0.2 * s);
      w.add(box(0.06 * s, 0.06 * s, 0.6 * s, fur, 0, 0.1 * s, z * 0.3 * s));
      w.add(glow(box(0.42 * s, 0.03 * s, 0.6 * s, mem, 0.12 * s, 0.02 * s, z * 0.3 * s)));
      w.add(box(0.3 * s, 0.03 * s, 0.2 * s, mem, 0.12 * s, -0.04 * s, z * 0.66 * s));
      P.wings.push({ w, z });
    }
    eyes(-0.24 * s, 0.33 * s, [-0.08 * s, 0.08 * s], s * 0.8, 0xff3a3a);
    for (const z of [-1, 1]) body.add(box(0.03 * s, 0.07 * s, 0.03 * s, basic(0xffffff), -0.24 * s, 0.2 * s, z * 0.05 * s));
    if (kind === 'bigbat') {
      const cm = basic(0x60e0ff); for (const z of [-0.12, 0.12]) { const c = glow(box(0.12, 0.34, 0.12, cm, 0.1, 0.62 * s, z)); c.rotation.z = z * 2; body.add(c); }
      P.rings = [0, 1, 2].map(() => shot((q) => { for (let i = 0; i < 10; i++) { const a = i / 10 * Math.PI * 2; q.add(glow(box(0.06, 0.16, 0.16, basic(0xc8a0ff, { transparent: true, opacity: 0.8 }), 0, Math.sin(a) * 0.5, Math.cos(a) * 0.5))); } }));
    }
  } else if (kind === 'rockling') {
    const st = lam(0x7a757a), st2 = lam(0x5e5a60), cr = basic(0xa070ff);
    add(0.7, 0.55, 0.6, st, 0, 0.55, 0); add(0.5, 0.1, 0.5, st2, 0.05, 0.86, 0);
    P.legs = [];
    for (const z of [-1, 1]) { const l = grp(body, 0, 0.3, z * 0.18); l.add(box(0.22, 0.3, 0.22, st2, 0, -0.15, 0)); P.legs.push(l); add(0.18, 0.4, 0.18, st2, -0.05, 0.45, z * 0.42); }
    eyes(-0.36, 0.62, [-0.13, 0.13], 1, 0x60e0ff);
    for (const [x, z, hh, r] of [[0.15, -0.1, 0.36, 0.3], [0.2, 0.14, 0.26, -0.4]]) { const c = glow(box(0.12, hh, 0.12, cr, x, 0.9 + hh / 2, z)); c.rotation.z = r; body.add(c); }
    P.dust = puffs(0xb0aab0, 5, 0.14);
  } else if (kind === 'mushroom') {
    const stem = lam(0xf0e6d0), capm = basic(0x40c8e8), dot = basic(0xd8f8ff);
    add(0.34, 0.55, 0.34, stem, 0, 0.28, 0);
    const cap = P.cap = grp(body, 0, 0.66, 0);
    cap.add(box(0.82, 0.26, 0.82, capm, 0, 0, 0)); cap.add(box(0.56, 0.14, 0.56, capm, 0, 0.2, 0));
    for (const [x, z] of [[-0.2, -0.25], [0.15, 0.2], [-0.05, 0.3], [0.22, -0.18]]) cap.add(box(0.12, 0.03, 0.12, dot, x, 0.28, z));
    eyes(-0.18, 0.36, [-0.07, 0.07], 0.8);
    for (const z of [-1, 1]) add(0.12, 0.06, 0.14, stem, -0.04, 0.03, z * 0.12);
    P.spores = puffs(0x9af0ff, 9, 0.12);
  }
  // ───── 雪原 ─────
  else if (kind === 'snowman') {
    const sn = lam(0xf4f8fc), sn2 = lam(0xdce6f0), wood = lam(0x6a4a2a);
    add(0.8, 0.6, 0.8, sn, 0, 0.3, 0); add(0.62, 0.48, 0.62, sn2, 0, 0.84, 0); add(0.46, 0.42, 0.46, sn, 0, 1.29, 0);
    eyes(-0.24, 1.36, [-0.1, 0.1], 0.8);
    add(0.22, 0.07, 0.07, lam(0xff8a2a), -0.34, 1.26, 0);
    add(0.5, 0.06, 0.5, lam(0x3a3a48), 0, 1.53, 0); add(0.32, 0.24, 0.32, lam(0x3a3a48), 0, 1.68, 0);
    add(0.64, 0.1, 0.64, lam(0xd83a3a), 0, 1.07, 0); add(0.1, 0.3, 0.12, lam(0xd83a3a), -0.3, 0.92, 0.18);
    for (const y of [0.78, 0.92]) add(0.03, 0.06, 0.06, basic(K), -0.32, y, 0);
    P.arms = [];
    for (const z of [-1, 1]) { const a = grp(body, 0, 0.94, z * 0.3); const st = box(0.06, 0.06, 0.5, wood, 0, 0, z * 0.25); a.add(st); a.add(box(0.05, 0.14, 0.05, wood, 0, 0.06, z * 0.42)); a.rotation.x = z * -0.5; P.arms.push(a); }
    P.ball = shot((q) => q.add(box(0.36, 0.36, 0.36, sn)));
    h = 1.9;
  } else if (kind === 'penguin') {
    const bk = lam(0x2a2e3a), wh = lam(0xf4f6f8), or = lam(0xf2a02a);
    add(0.56, 0.8, 0.5, bk, 0, 0.5, 0); add(0.04, 0.6, 0.36, wh, -0.29, 0.46, 0);
    add(0.46, 0.36, 0.44, bk, 0, 1.06, 0); add(0.04, 0.2, 0.3, wh, -0.24, 1.04, 0);
    eyes(-0.26, 1.1, [-0.09, 0.09], 0.7);
    add(0.16, 0.07, 0.12, or, -0.32, 0.98, 0);
    P.flips = [];
    for (const z of [-1, 1]) { add(0.22, 0.06, 0.14, or, -0.08, 0.04, z * 0.12); const f = grp(body, 0, 0.84, z * 0.28); f.add(box(0.1, 0.46, 0.06, bk, 0, -0.22, 0)); f.rotation.x = z * 0.3; P.flips.push({ f, z }); }
    add(0.04, 0.14, 0.4, lam(0x3a8ad8), -0.29, 0.84, 0);
    P.spray = puffs(0xe8f6ff, 6, 0.12);
    h = 1.3;
  } else if (kind === 'icewisp') {
    const ic = lam(0x9ae0ff, { transparent: true, opacity: 0.85 }), ic2 = basic(0xe8fbff);
    body.position.y = 0.95; P.y0 = 0.95;
    const spin = P.spin = grp(body);
    const core = box(0.5, 0.5, 0.5, ic, 0, 0, 0); core.rotation.set(0.6, 0, 0.78); spin.add(core);
    const inn = glow(box(0.24, 0.24, 0.24, ic2, 0, 0, 0)); inn.rotation.copy(core.rotation); spin.add(inn);
    eyes(-0.37, 0.04, [-0.08, 0.08], 0.7);
    P.orbit = grp(body);
    for (const [x, y, z] of [[0.1, 0.42, 0.3], [0.05, -0.3, -0.38], [0.1, 0.2, -0.44], [0.08, -0.36, 0.34]]) { const s = box(0.1, 0.18, 0.1, ic, x, y, z); s.rotation.z = y; P.orbit.add(s); }
    P.shards = [0, 1, 2].map(() => shot((q) => { const s = glow(box(0.36, 0.08, 0.08, basic(0xc8f4ff))); q.add(s); q.add(glow(box(0.12, 0.14, 0.14, basic(0xffffff), -0.18, 0, 0))); }));
    h = 1.55;
  } else if (kind === 'yeti') {
    const fur = lam(0xeef2f6), fur2 = lam(0xd6dee8), sk = lam(0x6a9ad0), cl = lam(0x3a4050);
    add(1.2, 1.2, 1.0, fur, 0, 1.45, 0); add(1.0, 0.4, 0.86, fur2, 0, 0.75, 0);
    for (const z of [-1, 1]) { add(0.42, 0.62, 0.4, fur2, 0, 0.31, z * 0.27); add(0.46, 0.1, 0.44, cl, -0.04, 0.05, z * 0.27); }
    const hd = P.head = grp(body, -0.05, 2.38, 0);
    hd.add(box(0.8, 0.7, 0.76, fur, 0, 0, 0)); hd.add(box(0.06, 0.44, 0.5, sk, -0.41, -0.06, 0));
    eyes(-0.45, 0.04, [-0.13, 0.13], 1, K, hd);
    hd.add(box(0.04, 0.1, 0.3, basic(0x2a2e3a), -0.45, -0.2, 0));
    for (const z of [-1, 1]) hd.add(box(0.04, 0.1, 0.05, basic(0xffffff), -0.46, -0.25, z * 0.1));
    for (const [y, z] of [[0.4, -0.2], [0.42, 0.1], [0.38, 0.28]]) hd.add(box(0.24, 0.14, 0.2, fur2, 0.1, y, z));
    P.arms = [];
    for (const z of [-1, 1]) { const a = grp(body, 0, 1.9, z * 0.72); a.add(box(0.42, 1.3, 0.42, fur2, 0, -0.55, 0)); a.add(box(0.48, 0.32, 0.46, sk, -0.04, -1.3, 0)); for (const zz of [-0.13, 0, 0.13]) a.add(box(0.14, 0.08, 0.06, cl, -0.3, -1.38, zz)); P.arms.push({ a, z }); }
    P.quake = shot((q) => { for (let i = 0; i < 7; i++) { const s = box(0.2, 0.4, 0.2, lam(0xc8ecff, { transparent: true, opacity: 0.9 })); s.position.set(-0.6 - i * 0.42, 0, (i % 2 ? 0.25 : -0.25)); s.rotation.z = 0.3; q.add(s); } });
    h = 3.0;
  }
  // ───── 砂漠 ─────
  else if (kind === 'cactus') {
    const gr = lam(0x4a9a48), gr2 = lam(0x3a7a38), sp = lam(0xf6eec8);
    add(0.5, 1.1, 0.5, gr, 0, 0.55, 0); add(0.06, 1.0, 0.52, gr2, 0.2, 0.55, 0);
    P.arms = [];
    for (const z of [-1, 1]) { const a = grp(body, 0, 0.6, z * 0.25); a.add(box(0.2, 0.2, 0.3, gr, 0, 0, z * 0.13)); a.add(box(0.2, 0.44, 0.2, gr, 0, 0.22, z * 0.23)); P.arms.push({ a, z }); }
    for (const [x, y, z] of [[-0.26, 0.3, -0.15], [-0.26, 0.82, 0.18], [-0.26, 0.55, 0.2], [0, 0.95, -0.26], [0, 0.4, 0.26], [0.26, 0.7, 0]]) add(0.05, 0.05, 0.05, sp, x, y, z);
    eyes(-0.26, 0.86, [-0.1, 0.1], 0.8); add(0.03, 0.04, 0.14, basic(K), -0.26, 0.7, 0);
    add(0.2, 0.12, 0.2, lam(0xff6aa0), 0, 1.16, 0); add(0.08, 0.08, 0.08, lam(0xffe040), 0, 1.24, 0);
    for (const z of [-1, 1]) add(0.2, 0.08, 0.16, gr2, -0.05, 0.04, z * 0.14);
    P.needles = shot((q) => { for (let i = 0; i < 5; i++) { const n = box(0.22, 0.04, 0.04, sp); n.position.set(0, (i - 2) * 0.16, ((i * 7) % 5 - 2) * 0.12); q.add(n); } });
    h = 1.4;
  } else if (kind === 'mummy' || kind === 'pharaoh') {
    const s = kind === 'pharaoh' ? 1.75 : 1, bd = lam(0xe2d6b4), bd2 = lam(0xc8b890), ey = kind === 'pharaoh' ? 0xffd040 : 0x7aff6a;
    add(0.5 * s, 0.6 * s, 0.32 * s, bd, 0, 0.95 * s, 0);
    for (const y of [0.75, 0.95, 1.15]) add(0.52 * s, 0.05 * s, 0.34 * s, bd2, 0, y * s, 0);
    P.legs = [];
    for (const z of [-1, 1]) { const l = grp(body, 0, 0.66 * s, z * 0.13 * s); l.add(box(0.22 * s, 0.66 * s, 0.22 * s, bd, 0, -0.33 * s, 0)); l.add(box(0.24 * s, 0.05 * s, 0.24 * s, bd2, 0, -0.26 * s, 0)); P.legs.push({ l, z }); }
    add(0.44 * s, 0.44 * s, 0.42 * s, bd, 0, 1.47 * s, 0); add(0.46 * s, 0.05 * s, 0.44 * s, bd2, 0, 1.38 * s, 0);
    eyes(-0.23 * s, 1.5 * s, [-0.09 * s, 0.09 * s], 0.8 * s, ey);
    P.arms = [];
    for (const z of [-1, 1]) { const a = grp(body, 0, 1.12 * s, z * 0.33 * s); a.add(box(0.5 * s, 0.16 * s, 0.16 * s, bd, -0.25 * s, 0, 0)); a.add(box(0.06 * s, 0.17 * s, 0.17 * s, bd2, -0.3 * s, 0, 0)); a.rotation.z = 0.15; P.arms.push({ a, z }); }
    add(0.04 * s, 0.3 * s, 0.08 * s, bd2, 0.18 * s, 0.7 * s, 0.14 * s);
    if (kind === 'pharaoh') {
      const bl = lam(0x2a5ab8), gd = lam(0xf2c030);
      add(0.5 * s, 0.14 * s, 0.48 * s, gd, 0, 1.72 * s, 0); add(0.06 * s, 0.1 * s, 0.1 * s, gd, -0.27 * s, 1.84 * s, 0);
      for (const z of [-1, 1]) { add(0.3 * s, 0.5 * s, 0.1 * s, bl, 0.05 * s, 1.36 * s, z * 0.26 * s); for (const y of [1.22, 1.38, 1.54]) add(0.31 * s, 0.05 * s, 0.11 * s, gd, 0.05 * s, y * s, z * 0.26 * s); }
      add(0.06 * s, 0.24 * s, 0.4 * s, gd, -0.27 * s, 1.0 * s, 0); add(0.07 * s, 0.1 * s, 0.4 * s, bl, -0.28 * s, 1.0 * s, 0);
      // 杖は右うでに持たせる（うでといっしょに上がる）
      const arm = P.arms[1].a, st = P.staff = grp(arm, -0.45 * s, 0, 0.1 * s);
      st.add(box(0.07 * s, 1.7 * s, 0.07 * s, gd, 0, 0, 0)); st.add(box(0.2 * s, 0.2 * s, 0.2 * s, bl, 0, 0.9 * s, 0)); st.add(glow(box(0.1 * s, 0.1 * s, 0.1 * s, basic(0x60e0ff), -0.1 * s, 0.9 * s, 0)));
      P.orb = shot((q) => { q.add(glow(box(0.34, 0.34, 0.34, basic(0x60e0ff, { transparent: true, opacity: 0.9 })))); q.add(glow(box(0.18, 0.18, 0.18, basic(0xffffff)))); for (const [x, y, z] of [[0.2, 0.15, 0], [0.3, -0.1, 0.1], [0.4, 0, -0.12]]) q.add(glow(box(0.09, 0.09, 0.09, basic(0xffd040), x, y, z))); });
      h = 2.0 * s;
    } else h = 1.9;
  } else if (kind === 'snake') {
    const sk = lam(0xd8b060), sk2 = lam(0xa87a3a), bel = lam(0xf2e0a8);
    for (const [x, z, w] of [[0.3, 0.25, 0.32], [0.45, -0.05, 0.32], [0.25, -0.3, 0.3], [-0.05, -0.25, 0.3], [0.0, 0.1, 0.3]]) { add(w, 0.26, w, sk, x, 0.13, z); add(w * 0.6, 0.06, w * 0.6, sk2, x, 0.27, z); }
    // 首から上（まとめて曲げる）
    const nk = P.neck = grp(body, -0.05, 0.28, 0);
    for (const [x, y, w] of [[-0.05, 0.14, 0.26], [-0.11, 0.42, 0.24], [-0.15, 0.68, 0.22]]) { nk.add(box(w, 0.3, w, sk, x, y, 0)); nk.add(box(0.03, 0.24, w * 0.6, bel, x - w / 2, y, 0)); }
    const hd = P.head = grp(nk, -0.27, 0.88, 0);
    hd.add(box(0.42, 0.22, 0.32, sk, 0, 0, 0)); hd.add(box(0.3, 0.06, 0.26, sk2, 0.02, 0.13, 0));
    eyes(-0.22, 0.04, [-0.09, 0.09], 0.6, 0xff4a2a, hd);
    for (const z of [-1, 1]) hd.add(box(0.03, 0.08, 0.03, basic(0xffffff), -0.2, -0.13, z * 0.07));
    P.tongue = box(0.18, 0.02, 0.03, basic(0xe0304a), -0.3, -0.08, 0); hd.add(P.tongue);
    h = 1.5;
  }
  // ───── 火山 ─────
  else if (kind === 'fireball') {
    body.position.y = 0.9; P.y0 = 0.9;
    const c1 = basic(0xffe040), c2 = basic(0xff8a2a), c3 = basic(0xff4a1a, { transparent: true, opacity: 0.85 });
    body.add(glow(box(0.36, 0.36, 0.36, c1, 0, 0, 0))); body.add(glow(box(0.56, 0.5, 0.56, c2, 0, -0.02, 0)));
    P.flames = [];
    for (const [x, y, z, hh] of [[0.05, 0.36, 0, 0.36], [0.12, 0.28, 0.16, 0.24], [0.1, 0.26, -0.16, 0.22], [0.2, 0.18, 0, 0.3]]) { const f = glow(box(0.16, hh, 0.16, c3, x, y + hh / 2 - 0.1, z)); body.add(f); P.flames.push(f); }
    eyes(-0.29, 0.02, [-0.1, 0.1], 0.8);
    P.trail = puffs(0xff8a2a, 6, 0.16);
    h = 1.55;
  } else if (kind === 'magmacrab') {
    const sh = lam(0x5e504a), sh2 = lam(0x463a34), lv = basic(0xff7a2a);
    add(0.9, 0.36, 0.8, sh, 0, 0.42, 0); add(0.7, 0.14, 0.6, sh2, 0.05, 0.66, 0);
    for (const [x, z, w] of [[0, -0.2, 0.4], [0.15, 0.15, 0.3]]) add(...[w, 0.03, 0.05, lv, x, 0.735, z]).castShadow = false;
    add(0.03, 0.06, 0.5, lv, -0.46, 0.42, 0).castShadow = false;
    for (const x of [-0.15, 0.12, 0.35]) for (const z of [-1, 1]) { const l = add(0.1, 0.42, 0.1, sh2, x, 0.2, z * 0.46); l.rotation.x = z * 0.6; }
    for (const z of [-1, 1]) { add(0.06, 0.24, 0.06, sh2, -0.3, 0.72, z * 0.14); add(0.1, 0.1, 0.1, basic(0xffe040), -0.3, 0.86, z * 0.14); }
    P.claws = [];
    for (const z of [-1, 1]) {
      const a = grp(body, -0.45, 0.45, z * 0.42); a.add(box(0.2, 0.2, 0.2, sh2, -0.05, 0, 0)); a.add(box(0.32, 0.26, 0.26, sh, -0.27, 0.05, 0));
      const top = grp(a, -0.4, 0.14, 0); top.add(box(0.26, 0.08, 0.12, sh, -0.12, 0, 0)); a.add(glow(box(0.03, 0.04, 0.18, lv, -0.435, 0.0, 0)));
      P.claws.push({ a, top, z });
    }
    P.spark = puffs(0xffc040, 5, 0.1);
    h = 1.1;
  } else if (kind === 'salamander') {
    const rd = lam(0xd8402a), rd2 = lam(0xa82a1a), bel = lam(0xffb040), fl = basic(0xffc040);
    add(0.9, 0.3, 0.44, rd, 0.05, 0.32, 0); add(0.86, 0.04, 0.38, bel, 0.05, 0.16, 0);
    const hd = P.head = grp(body, -0.4, 0.4, 0);
    hd.add(box(0.42, 0.26, 0.36, rd, -0.16, 0, 0)); hd.add(box(0.22, 0.12, 0.28, rd2, -0.42, -0.07, 0));
    eyes(-0.38, 0.08, [-0.11, 0.11], 0.6, K, hd);
    for (const x of [-0.25, 0.35]) for (const z of [-1, 1]) { add(0.12, 0.2, 0.12, rd2, x, 0.12, z * 0.28); add(0.18, 0.05, 0.16, rd2, x - 0.03, 0.025, z * 0.3); }
    const tl = P.tail = grp(body, 0.5, 0.32, 0);
    for (const [x, y, w] of [[0.12, 0, 0.24], [0.38, -0.02, 0.18], [0.6, -0.02, 0.13]]) tl.add(box(w * 1.3, w, w, rd, x, y, 0));
    tl.add(glow(box(0.16, 0.26, 0.16, basic(0xff7a2a), 0.74, 0.14, 0)));
    for (const [x, hh] of [[-0.2, 0.18], [0.1, 0.24], [0.4, 0.16]]) add(0.12, hh, 0.12, fl, x, 0.47 + hh / 2, 0).castShadow = false;
    P.fire = puffs(0xff8a2a, 10, 0.18);
    h = 0.9;
  } else if (kind === 'fiend') {
    // ほのおの魔人：足のかわりに炎の渦で浮く。体は溶岩の岩で、すき間から中の炎が光る
    body.position.y = 0.35; P.y0 = 0.35;
    const rk = lam(0x3a2c28), rk2 = lam(0x2a1e1c), core = basic(0xff6a1a), fl = basic(0xffd040), flo = basic(0xff8a2a), flr = basic(0xff4a1a, { transparent: true, opacity: 0.9 }), crk = basic(0xffb030), ey = basic(0xfff4c0);
    // 下半身：炎の渦（下ほど細い）
    P.tailF = [];
    for (const [y, w, m, x] of [[1.1, 0.7, core, 0], [0.82, 0.56, flo, 0.06], [0.56, 0.42, flo, 0.12], [0.32, 0.3, fl, 0.16], [0.12, 0.18, fl, 0.2]]) { const f = glow(box(w, 0.32, w * 0.9, m, x, y, 0)); body.add(f); P.tailF.push(f); }
    for (const [x, y, z] of [[0.3, 0.9, 0.3], [0.25, 0.6, -0.28], [0.35, 0.4, 0.2]]) body.add(glow(box(0.14, 0.24, 0.14, flr, x, y, z)));
    // 胴：中の炎（芯）と、外の岩の板
    body.add(glow(box(0.86, 1.0, 0.6, core, 0, 1.75, 0)));
    for (const z of [-1, 1]) { add(0.12, 0.42, 0.36, rk, -0.4, 2.0, z * 0.2); add(0.1, 0.22, 0.28, rk2, -0.4, 1.6, z * 0.16); add(0.9, 0.9, 0.12, rk, 0.02, 1.8, z * 0.32); }
    add(0.14, 0.9, 0.62, rk2, 0.4, 1.8, 0);
    add(0.96, 0.18, 0.66, rk2, 0, 1.28, 0);
    for (const [y, z, w, r] of [[2.0, 0, 0.36, 0.0], [1.82, 0.05, 0.2, 0.9], [1.55, -0.1, 0.16, -0.6]]) { const c = glow(box(0.03, 0.04, w, crk, -0.47, y, z)); c.rotation.x = r; body.add(c); }
    // 肩：大きな岩
    for (const z of [-1, 1]) { add(0.56, 0.48, 0.56, rk, 0.02, 2.32, z * 0.6); add(0.03, 0.04, 0.3, crk, -0.295, 2.36, z * 0.6).castShadow = false; add(0.2, 0.26, 0.2, rk2, 0.05, 2.66, z * 0.68); }
    // うで：細い炎の二の腕と、大きな岩のこて・拳
    P.arms = [];
    for (const z of [-1, 1]) {
      const a = grp(body, 0, 2.2, z * 0.74);
      a.add(glow(box(0.2, 0.5, 0.2, core, 0, -0.3, 0)));
      a.add(box(0.44, 0.56, 0.44, rk, -0.02, -0.82, 0)); a.add(glow(box(0.03, 0.3, 0.04, crk, -0.245, -0.82, 0)));
      a.add(box(0.5, 0.42, 0.5, rk2, -0.04, -1.3, 0));
      for (const [x, y, zz, hh, m] of [[-0.06, -1.0, 0.18, 0.22, flo], [0.1, -1.04, -0.2, 0.2, flr], [-0.2, -1.12, 0, 0.18, fl]]) a.add(glow(box(0.12, hh, 0.12, m, x, y, zz)));
      P.arms.push({ a, z });
    }
    // 頭：岩の顔・光る目・口、上に炎の冠と短い角
    const hd = P.head = grp(body, 0, 2.62, 0);
    hd.add(glow(box(0.4, 0.2, 0.36, core, 0, -0.12, 0)));
    hd.add(box(0.56, 0.5, 0.54, rk, 0, 0.12, 0)); hd.add(box(0.06, 0.08, 0.5, rk2, -0.3, 0.22, 0));
    for (const z of [-1, 1]) { const e = glow(box(0.03, 0.08, 0.14, ey, -0.29, 0.13, z * 0.13)); e.rotation.x = z * 0.3; hd.add(e); }
    hd.add(glow(box(0.03, 0.05, 0.26, crk, -0.29, -0.03, 0)));
    for (const z of [-1, 1]) { const hn = box(0.1, 0.32, 0.1, rk2, -0.08, 0.46, z * 0.22); hn.rotation.z = 0.5; hn.rotation.x = z * -0.3; hd.add(hn); }
    P.crown = [];
    for (const [x, z, hh, m] of [[0.04, 0, 0.5, fl], [0.08, -0.16, 0.36, flo], [0.08, 0.16, 0.36, flo], [0.16, 0, 0.3, flr], [-0.08, -0.1, 0.24, flo], [-0.08, 0.1, 0.24, flo]]) { const f = glow(box(0.14, hh, 0.14, m, x, 0.37 + hh / 2, z)); hd.add(f); P.crown.push(f); }
    const pl = new THREE.PointLight(0xff6a2a, 0.9, 3.5); pl.position.set(-1.2, 1.6, 0); body.add(pl);
    // 火球（右手で作って投げる）
    P.orb = shot((q) => { q.add(glow(box(0.5, 0.5, 0.5, basic(0xff7a2a, { transparent: true, opacity: 0.9 })))); q.add(glow(box(0.3, 0.3, 0.3, basic(0xffe060)))); for (const [x, y, z] of [[0.3, 0.1, 0], [0.42, -0.12, 0.12], [0.5, 0.06, -0.12]]) q.add(glow(box(0.14, 0.14, 0.14, basic(0xff4a1a, { transparent: true, opacity: 0.85 }), x, y, z))); });
    P.boom = ring(0xffa030, 0.5);
    h = 3.4;
  }
  const m = { g, body, fx, P, h, name, kind, rest: {} };
  // もとの向き・位置を覚えておく（動かしたあと、ここへもどす）
  g.traverse((o) => { m.rest[o.uuid] = { p: o.position.clone(), r: o.rotation.clone(), s: o.scale.clone() }; });
  return m;
}

// ───────── 動き ─────────
const cl = (v) => Math.max(0, Math.min(1, v));
const ease = (v) => 1 - Math.pow(1 - cl(v), 3);
const seg = (p, a, b) => cl((p - a) / (b - a));
// ためる・当てる・もどる を 1 本の値に（0→-1 ためる→+1 当てる→0）
const swing = (p) => (p < 0.35 ? -ease(p / 0.35) : p < 0.5 ? -1 + 2 * ease((p - 0.35) / 0.15) : 1 - ease((p - 0.5) / 0.5));
function reset(m) { m.g.traverse((o) => { const r = o !== m.g && m.rest[o.uuid]; if (r) { o.position.copy(r.p); o.rotation.copy(r.r); o.scale.copy(r.s); } }); }
function show(q, on) { q.visible = on; }

export function animMob(m, t, atk) {
  reset(m);
  const { body, fx, P, kind } = m, ph = t * 2.2 + (m.ph || 0);
  const k = atk == null ? -1 : atk, A = k >= 0;
  fx.visible = A; fx.children.forEach((c) => (c.visible = false));
  const y0 = P.y0 || 0;
  // ふだん：小さく上下（浮く敵は大きめ）
  if (P.y0) body.position.y = y0 + Math.sin(ph) * 0.08; else if (!A) body.position.y = Math.abs(Math.sin(ph)) * 0.03;
  if (P.wings) P.wings.forEach(({ w, z }) => (w.rotation.x = z * Math.sin(t * 14) * 0.7));
  if (P.orbit) P.orbit.rotation.y = t * 1.6;
  if (P.crown) P.crown.forEach((f, i) => (f.scale.y = 1 + Math.sin(t * 9 + i * 1.7) * 0.25));
  if (P.tailF) P.tailF.forEach((f, i) => { f.position.z = Math.sin(t * 5 + i) * 0.06 * i; f.scale.x = 1 + Math.sin(t * 8 + i) * 0.08; });
  if (P.flames) P.flames.forEach((f, i) => (f.scale.y = 1 + Math.sin(t * 10 + i * 2) * 0.3));
  if (!A) { if (kind.includes('slime')) { const s = Math.sin(ph * 1.3) * 0.05; body.scale.set(1 + s, 1 - s, 1 + s); } return; }

  const sw = swing(k), hit = seg(k, 0.35, 0.5), back = seg(k, 0.5, 1);
  // 前へ飛ぶ道具：0.38 で出て、0.75 で 3.2 先へ
  const fly = (q, x0, y0, z0, dist = 3.2, arc = 0, y1 = y0) => { const u = seg(k, 0.38, 0.75); if (u <= 0 || u >= 1) return; show(q, true); q.position.set(x0 - dist * u, y0 + (y1 - y0) * u * u + Math.sin(u * Math.PI) * arc, z0); };
  switch (kind) {
    case 'slime': case 'blueslime': case 'leafslime': case 'kingslime': {
      const s = kind === 'kingslime' ? 1 : 0.55;
      // つぶれる→高くとぶ（前へ）→着地でつぶれる→もどる
      const sq = k < 0.3 ? ease(k / 0.3) : 0, air = seg(k, 0.3, 0.55), land = seg(k, 0.5, 0.62) * (1 - seg(k, 0.62, 0.8));
      body.scale.set(1 + sq * 0.25 + land * 0.3, 1 - sq * 0.35 - land * 0.35, 1 + sq * 0.25 + land * 0.3);
      const fwd = (k < 0.55 ? ease(air) : 1 - ease(seg(k, 0.6, 1))) * (kind === 'kingslime' ? 1.6 : 1.1);
      body.position.x = -fwd; body.position.y = Math.sin(air * Math.PI) * (kind === 'kingslime' ? 1.6 : 0.8) * (k < 0.56 ? 1 : 0);
      if (kind === 'kingslime' && k > 0.5 && k < 0.85) { show(P.ring, true); const u = seg(k, 0.5, 0.85); P.ring.position.set(-1.6, 0, 0); P.ring.scale.setScalar(0.6 + u * 2.6); P.ring.children.forEach((c) => (c.material.opacity = 0.85 * (1 - u))); }
      if (kind === 'leafslime') { const u = seg(k, 0.4, 0.8); if (u > 0 && u < 1) { show(P.leaves, true); P.leaves.position.set(-0.6 - u * 3, 0.5 + Math.sin(u * Math.PI) * 0.3, 0); P.leaves.children.forEach((l, i) => { l.rotation.y = u * 12 + i; l.position.z = (i - 1) * (0.2 + u * 0.4); }); } body.position.y *= 0.4; body.position.x *= 0.3; }
      void s; break;
    }
    case 'bat': case 'bigbat': {
      if (kind === 'bat') { // 上へ→前下へ急降下→もどる
        const up = k < 0.35 ? ease(k / 0.35) : 1 - ease(seg(k, 0.35, 0.5)), dive = k < 0.5 ? ease(seg(k, 0.35, 0.5)) : 1 - ease(back);
        body.position.y = y0 + up * 0.5 - dive * 0.6; body.position.x = -dive * 1.6 + up * 0.2; body.rotation.z = dive * 0.7 - up * 0.3;
        if (P.wings) P.wings.forEach(({ w, z }) => (w.rotation.x = z * (dive > 0.2 ? -0.9 : Math.sin(t * 22) * 0.9)));
      } else { // 羽を大きく広げて、超音波の輪を 3 つ
        const op = k < 0.35 ? ease(k / 0.35) : 1 - back;
        P.wings.forEach(({ w, z }) => (w.rotation.x = z * (-0.6 * op + (1 - op) * Math.sin(t * 14) * 0.7)));
        body.rotation.z = -op * 0.25; body.position.x = op * 0.2 - hit * 0.3 * (1 - back);
        P.rings.forEach((q, i) => { const u = seg(k, 0.36 + i * 0.08, 0.8 + i * 0.08); if (u <= 0 || u >= 1) return; show(q, true); q.position.set(-0.8 - u * 3.4, y0 + 0.4, 0); q.scale.setScalar(0.5 + u * 1.6); });
      }
      break;
    }
    case 'rockling': { // うしろにためて、頭から突っこむ
      body.rotation.z = -sw * 0.45; body.position.x = sw > 0 ? -sw * 1.2 : -sw * 0.2;
      P.legs.forEach((l, i) => (l.rotation.z = Math.sin(t * 30 + i * Math.PI) * 0.5 * (sw < 0 ? 1 : 0)));
      if (k > 0.45 && k < 0.8) { show(P.dust, true); const u = seg(k, 0.45, 0.8); P.dust.position.set(-1.3, 0.3, 0); P.dust.children.forEach((c, i) => { const a = i / 5 * Math.PI * 2; c.position.set(Math.cos(a) * u * 0.6, u * 0.4 + (i % 2) * 0.1, Math.sin(a) * u * 0.6); c.material.opacity = 0.8 * (1 - u); }); }
      break;
    }
    case 'mushroom': { // かさをつぶして、ほうしの煙を前へ
      const sq = k < 0.35 ? ease(k / 0.35) : 1 - ease(seg(k, 0.35, 0.45));
      P.cap.scale.set(1 + sq * 0.2, 1 - sq * 0.45, 1 + sq * 0.2); body.scale.y = 1 - sq * 0.15;
      if (k > 0.38) { show(P.spores, true); const u = seg(k, 0.38, 1); P.spores.position.set(-0.4, 0.8, 0); P.spores.children.forEach((c, i) => { c.position.set(-u * (1.4 + (i % 3) * 0.5), Math.sin(i * 2.3) * 0.3 + u * 0.4, Math.cos(i * 1.7) * (0.2 + u * 0.6)); c.scale.setScalar(1 + u * 1.5); c.material.opacity = 0.8 * (1 - u); }); }
      break;
    }
    case 'snowman': { // 右うでをうしろへ引いて、雪玉を投げる
      const a = P.arms[1]; a.rotation.z = -sw * 1.6; a.rotation.x = -0.5 + Math.max(0, -sw) * 0.4;
      body.rotation.y = -sw * 0.25;
      if (k < 0.4) { show(P.ball, true); P.ball.position.set(0.15 - sw * -0.2, 1.3, 0.6); }
      fly(P.ball, -0.3, 1.3, 0.5, 3.0, 0.6);
      break;
    }
    case 'penguin': { // うしろへのけぞって、おなかで前へすべる
      const lay = k < 0.3 ? -ease(k / 0.3) * 0.3 : k < 0.45 ? -0.3 + ease(seg(k, 0.3, 0.45)) * 1.75 : k < 0.75 ? 1.45 : 1.45 * (1 - ease(seg(k, 0.75, 1)));
      body.rotation.z = lay; body.position.y = Math.max(0, lay) * 0.2;
      body.position.x = -(k < 0.4 ? 0 : k < 0.75 ? ease(seg(k, 0.4, 0.75)) * 1.8 : 1.8 * (1 - ease(seg(k, 0.75, 1))));
      P.flips.forEach(({ f, z }) => (f.rotation.x = z * (0.3 + Math.max(0, lay) * 0.9)));
      if (k > 0.45 && k < 0.8) { show(P.spray, true); const u = seg(k, 0.45, 0.8); P.spray.position.set(body.position.x + 0.5, 0.1, 0); P.spray.children.forEach((c, i) => { c.position.set(u * 0.4 + i * 0.1, Math.sin(u * Math.PI) * 0.3 * ((i % 3) + 1) / 3, (i % 2 ? 1 : -1) * (0.2 + u * 0.3)); c.material.opacity = 0.8 * (1 - u); }); }
      break;
    }
    case 'icewisp': { // くるくる回って、氷の矢を 3 本
      const sp = k < 0.4 ? ease(k / 0.4) : 1 - back;
      P.spin.rotation.y = t * 2 + sp * 12; P.orbit.rotation.y = t * 1.6 + sp * 20; body.position.y = y0 + sp * 0.25;
      P.shards.forEach((q, i) => { const u = seg(k, 0.4 + i * 0.06, 0.72 + i * 0.06); if (u <= 0 || u >= 1) return; show(q, true); q.position.set(-0.4 - u * 3.2, y0 + 0.2 + (i - 1) * 0.22, (i - 1) * 0.25); });
      break;
    }
    case 'yeti': { // 両うでを頭の上へ→地面へたたきつける→氷のとげが前へ
      const up = k < 0.35 ? ease(k / 0.35) : 0, down = k >= 0.35 ? (k < 0.48 ? ease(seg(k, 0.35, 0.48)) : 1 - ease(seg(k, 0.6, 1))) : 0;
      P.arms.forEach(({ a, z }) => { a.rotation.z = -2.7 * up + (k >= 0.35 ? -2.7 * (1 - ease(seg(k, 0.35, 0.48))) - 0.9 * down : 0); a.rotation.x = z * -0.25 * up; });
      body.rotation.z = -up * 0.18 + down * 0.35; body.position.y = up * 0.12;
      P.head.rotation.z = -up * 0.25;
      if (k > 0.46 && k < 0.95) { show(P.quake, true); const u = seg(k, 0.46, 0.95); P.quake.children.forEach((s, i) => { const v = cl(u * 3 - i * 0.3); s.scale.y = Math.sin(cl(v) * Math.PI) * 1.6 + 0.001; s.position.y = s.scale.y * 0.2; }); }
      break;
    }
    case 'cactus': { // ぷるぷるふるえて、トゲを前へ
      const sh = k < 0.38 ? Math.sin(t * 60) * 0.08 * ease(k / 0.38) : 0;
      body.rotation.x = sh; body.scale.set(1 + hit * 0.1 * (1 - back), 1 - hit * 0.08 * (1 - back), 1 + hit * 0.1 * (1 - back));
      P.arms.forEach(({ a, z }) => (a.rotation.x = z * -0.4 * (k < 0.4 ? ease(k / 0.4) : 1 - back)));
      fly(P.needles, -0.4, 0.75, 0, 3.4, 0.1);
      break;
    }
    case 'mummy': case 'pharaoh': {
      if (kind === 'mummy') { // ゆらっと前へ歩いて、両手でつかむ
        const fw = k < 0.5 ? ease(seg(k, 0.1, 0.5)) : 1 - ease(back);
        body.position.x = -fw * 1.0; body.rotation.z = fw * 0.15;
        P.legs.forEach(({ l, z }) => (l.rotation.z = Math.sin(k * 18 + (z > 0 ? Math.PI : 0)) * 0.5 * (k < 0.5 ? 1 : 0)));
        P.arms.forEach(({ a, z }) => { a.rotation.z = 0.15 - sw * 0.5; a.rotation.y = z * (hit * 0.5 * (1 - back)); });
      } else { // 杖をかかげて、呪いの玉を撃つ
        const raise = k < 0.4 ? ease(k / 0.4) : 1 - back, s = 1.75;
        P.arms[1].a.rotation.z = 0.15 - raise * 1.4; P.arms[0].a.rotation.z = 0.15 - raise * 0.5;
        body.rotation.z = -raise * 0.08 + hit * 0.12 * (1 - back);
        if (k < 0.42) { show(P.orb, true); P.orb.position.set(-0.9 * s, 2.6 * s * 0.5 + raise * 1.6, 0.6); P.orb.scale.setScalar(0.3 + raise * 0.9); }
        fly(P.orb, -1.4, 2.4, 0.4, 3.0, 0.2);
      }
      break;
    }
    case 'snake': { // うしろへ首を引いて、ばねのようにかみつく
      P.neck.rotation.z = -sw * 0.75; P.head.rotation.z = sw * 0.3; body.position.x = Math.max(0, sw) * -0.5;
      P.tongue.scale.x = 1 + Math.abs(Math.sin(t * 20)) * 0.8;
      break;
    }
    case 'fireball': { // ふくらんで、炎の尾を引いて突進
      const grow = k < 0.35 ? ease(k / 0.35) : 1 - back;
      body.scale.setScalar(1 + grow * 0.35); body.position.x = sw > 0 ? -sw * 2.0 : -sw * 0.25;
      if (k > 0.35 && k < 0.85) { show(P.trail, true); P.trail.children.forEach((c, i) => { c.position.set(body.position.x + 0.3 + i * 0.22, y0 + Math.sin(t * 20 + i) * 0.08, Math.cos(t * 17 + i) * 0.08); c.material.opacity = 0.8 * (1 - i / 6); }); }
      break;
    }
    case 'magmacrab': { // はさみを上げて開き、前へ閉じる
      const up = k < 0.35 ? ease(k / 0.35) : 1 - back;
      P.claws.forEach(({ a, top, z }) => { a.rotation.z = -up * 0.6 + hit * 0.4 * (1 - back); top.rotation.z = (k < 0.4 ? up : 1 - hit) * 0.7; a.rotation.y = z * -0.2 * up; });
      body.position.x = -hit * 0.4 * (1 - back);
      if (k > 0.45 && k < 0.75) { show(P.spark, true); const u = seg(k, 0.45, 0.75); P.spark.position.set(-1.3, 0.55, 0); P.spark.children.forEach((c, i) => { const a = i / 5 * Math.PI * 2; c.position.set(Math.cos(a) * u * 0.5, Math.sin(a) * u * 0.5, (i - 2) * 0.1); c.material.opacity = 1 - u; }); }
      break;
    }
    case 'salamander': { // 頭を上げて吸いこみ、前へ火を吹く
      const up = k < 0.35 ? ease(k / 0.35) : 1 - ease(seg(k, 0.35, 0.45));
      P.head.rotation.z = -up * 0.5; body.rotation.z = -up * 0.08; P.tail.rotation.y = Math.sin(t * 8) * 0.3;
      if (k > 0.4 && k < 0.95) { show(P.fire, true); const u = seg(k, 0.4, 0.95); P.fire.position.set(-0.95, 0.35, 0); P.fire.children.forEach((c, i) => { const v = (u * 2 + i / 10) % 1; c.position.set(-v * 2.4, Math.sin(i * 3.1) * 0.1 * v * 3, Math.cos(i * 2.2) * 0.1 * v * 3); c.scale.setScalar(0.6 + v * 1.8); c.material.color.setHex(v < 0.3 ? 0xffe060 : v < 0.6 ? 0xff8a2a : 0xd83a1a); c.material.opacity = 0.9 * (1 - v) * (u < 0.85 ? 1 : (1 - u) / 0.15); }); }
      break;
    }
    case 'fiend': { // 右手に火球を作って、ふりかぶって投げる。当たると炎の輪
      const a = P.arms[1].a, raise = k < 0.35 ? ease(k / 0.35) : 0, thr = k >= 0.35 ? (k < 0.48 ? ease(seg(k, 0.35, 0.48)) : 1 - ease(seg(k, 0.55, 1))) : 0;
      a.rotation.z = raise * 2.2 - thr * 1.4 + (k >= 0.35 ? 2.2 * (1 - ease(seg(k, 0.35, 0.48))) : 0); a.rotation.x = -0.3 * raise;
      P.arms[0].a.rotation.z = -raise * 0.6 + thr * 0.3;
      body.rotation.z = -raise * 0.15 + thr * 0.25; body.rotation.y = raise * 0.3 - thr * 0.3; P.head.rotation.z = -raise * 0.1;
      if (k < 0.4) { show(P.orb, true); P.orb.position.set(0.9, y0 + 3.1 * raise + 1.0 * (1 - raise), 0.9); P.orb.scale.setScalar(0.3 + raise * 0.8); }
      fly(P.orb, -0.8, y0 + 2.6, 0.6, 3.0, 0.4, 0.3);
      if (k > 0.75 && k < 1) { show(P.boom, true); const u = seg(k, 0.75, 1); P.boom.position.set(-3.8, 0, 0.6); P.boom.scale.setScalar(1 + u * 3.2); P.boom.children.forEach((c) => (c.material.opacity = 0.85 * (1 - u))); }
      break;
    }
  }
}

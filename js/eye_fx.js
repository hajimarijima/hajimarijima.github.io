// 七彩の魔眼シリーズ（魔眼セット）を着た時の飾りと動き（ためし：job_test.html と見本で使う）
//   かんむり：正面に「魔眼」がまばたきし、頭の上を小さなオーブが回る
//   よろい：胸に魔眼の紋。瞳の色が 5 色にうつり、うしろがぼんやり光る
//   すねあて：脚のまわりから光の粒がのぼる
//   くつ：足もとに魔法陣が回る
//   4 部位そろうと：ボスと同じ 5 色のオーブが体のまわりを回る
// addEyeFx(THREE, ch, parts) → { update(t), dispose() }。ch は js/character.js の makeCharacter、parts は ['head','chest','legs','feet'] の中から
const PX = 1 / 16;
const COLS = [0xff3a3a, 0x3a8aff, 0x3ad85a, 0xffd23a, 0xb04aff];
const glowM = (c, o = 1) => new (globalThis.__T.MeshBasicMaterial)({ color: c, transparent: true, opacity: o, blending: globalThis.__T.AdditiveBlending, depthWrite: false });
function circleTex(T) {
  const S = 256, cv = document.createElement('canvas'); cv.width = cv.height = S; const g = cv.getContext('2d');
  g.translate(S / 2, S / 2); g.strokeStyle = '#ffffff'; g.lineCap = 'round';
  const ring = (r, w) => { g.lineWidth = w; g.beginPath(); g.arc(0, 0, r, 0, Math.PI * 2); g.stroke(); };
  ring(120, 6); ring(104, 3); ring(62, 4);
  // 外の輪の間に小さな記号（点と短い線）、内に七角の星
  for (let i = 0; i < 28; i++) { const a = i / 28 * Math.PI * 2; g.save(); g.rotate(a); g.lineWidth = 3; g.beginPath(); if (i % 2) { g.moveTo(0, -116); g.lineTo(0, -108); } else { g.arc(0, -112, 2.5, 0, Math.PI * 2); } g.stroke(); g.restore(); }
  g.lineWidth = 3; g.beginPath(); for (let i = 0; i <= 7; i++) { const a = (i * 3 % 7) / 7 * Math.PI * 2 - Math.PI / 2; const x = Math.cos(a) * 100, y = Math.sin(a) * 100; i ? g.lineTo(x, y) : g.moveTo(x, y); } g.stroke();
  // まん中に目
  g.lineWidth = 4; g.beginPath(); g.moveTo(-34, 0); g.quadraticCurveTo(0, -30, 34, 0); g.quadraticCurveTo(0, 30, -34, 0); g.stroke(); ring(11, 6);
  const t = new T.CanvasTexture(cv); t.colorSpace = T.SRGBColorSpace; return t;
}
function orb(T, c, s) {
  const o = new T.Group(), rt = new T.Euler(0.6, 0, 0.78);
  const a = new T.Mesh(new T.BoxGeometry(s, s, s), new T.MeshBasicMaterial({ color: c })); a.rotation.copy(rt); o.add(a);
  const b = new T.Mesh(new T.BoxGeometry(s * 0.5, s * 0.5, s * 0.5), new T.MeshBasicMaterial({ color: 0xffffff })); b.rotation.copy(rt); o.add(b);
  const h = new T.Mesh(new T.BoxGeometry(s * 1.7, s * 1.7, s * 1.7), glowM(c, 0.28)); h.rotation.copy(rt); o.add(h);
  return o;
}
export function addEyeFx(T, ch, parts) {
  globalThis.__T = T;
  const P = ch.userData.parts, has = (k) => parts.includes(k), made = [], ups = [];
  const keep = (parent, m) => { parent.add(m); made.push(m); return m; };
  if (has('head')) {
    // かんむり：正面に小さな魔眼の宝石（色がゆっくりうつる）。前後左右のとがった先に 1 つずつ小さな宝石。光は控えめ
    const R0 = (ch.userData.chibi ? 4.2 : 4.5) + 0.37, y0 = 8.05, gz = R0 + 0.5;
    const eye = new T.Group(); eye.position.set(0, y0 * PX, gz * PX); keep(P.head, eye);
    const rim = new T.Mesh(new T.BoxGeometry(1.7 * PX, 1.7 * PX, 0.3 * PX), new T.MeshLambertMaterial({ color: 0xe8c860 })); rim.rotation.z = Math.PI / 4; eye.add(rim);
    const iris = new T.Mesh(new T.BoxGeometry(1.15 * PX, 1.15 * PX, 0.36 * PX), new T.MeshBasicMaterial({ color: COLS[4] })); iris.rotation.z = Math.PI / 4; iris.position.z = 0.03 * PX; eye.add(iris);
    const pup = new T.Mesh(new T.BoxGeometry(0.3 * PX, 0.55 * PX, 0.4 * PX), new T.MeshBasicMaterial({ color: 0x14081e })); pup.position.z = 0.06 * PX; eye.add(pup);
    const tipY = y0 + 0.85 + 0.75 + 0.3 + 1.05 + 0.4, tips = [[0, R0], [R0, 0], [0, -R0], [-R0, 0]].map(([x, z], i) => { const g = new T.Mesh(new T.BoxGeometry(0.8 * PX, 0.8 * PX, 0.8 * PX), new T.MeshBasicMaterial({ color: COLS[i] })); g.position.set(x * PX, tipY * PX, z * PX); g.rotation.set(0.6, 0, 0.78); return keep(P.head, g); });
    for (const x of [-2.6, 2.6]) { const g = new T.Mesh(new T.BoxGeometry(1.1 * PX, 1.0 * PX, 0.35 * PX), new T.MeshLambertMaterial({ color: 0x6a2ab0 })); g.position.set(x * PX, y0 * PX, (R0 + 0.72) * PX); keep(P.head, g); } // 横の白い宝石は紫に
    ups.push((t) => {
      const k = Math.floor(t * 0.5) % 5, f = (t * 0.5) % 1; iris.material.color.setHex(COLS[k]); pup.scale.y = f > 0.93 ? 0.2 : 1; // 色がかわる時に、まばたき
      tips.forEach((g, i) => { g.rotation.y = t * 1.2 + i; g.scale.setScalar(1 + Math.max(0, Math.sin(t * 2 - i * 1.6)) * 0.25); });
    });
  }
  if (has('chest')) {
    // 胸の紋：ひし形の台に目。うしろに光
    const em = new T.Group(); em.position.set(0, 1.2 * PX, 2.85 * PX); keep(P.torso, em);
    const base = new T.Mesh(new T.BoxGeometry(3.2 * PX, 3.2 * PX, 0.3 * PX), new T.MeshLambertMaterial({ color: 0xe8d070 })); base.rotation.z = Math.PI / 4; em.add(base);
    const inner = new T.Mesh(new T.BoxGeometry(2.5 * PX, 2.5 * PX, 0.34 * PX), new T.MeshBasicMaterial({ color: 0x2a0e44 })); inner.rotation.z = Math.PI / 4; inner.position.z = 0.02 * PX; em.add(inner);
    const iris = new T.Mesh(new T.BoxGeometry(1.2 * PX, 1.2 * PX, 0.4 * PX), new T.MeshBasicMaterial({ color: COLS[0] })); iris.position.z = 0.04 * PX; em.add(iris);
    const pup = new T.Mesh(new T.BoxGeometry(0.45 * PX, 0.7 * PX, 0.44 * PX), new T.MeshBasicMaterial({ color: 0x0a0410 })); pup.position.z = 0.06 * PX; em.add(pup);
    const halo = new T.Mesh(new T.PlaneGeometry(4.6 * PX, 4.6 * PX), glowM(0xb04aff, 0.2)); halo.position.z = 0.5 * PX; halo.rotation.z = Math.PI / 4; em.add(halo);
    const gold = new T.MeshLambertMaterial({ color: 0xe8c860 }), armM = (P.armor || []).find((m) => m.parent === P.rarm), am = armM ? armM.material : new T.MeshLambertMaterial({ color: 0x9a4ee0 });
    for (const arm of [P.rarm, P.larm]) {
      const out = Math.sign(arm.position.x) || 1, g = new T.Group(); g.position.set(out * 1.3 * PX, 1.0 * PX, 0); keep(arm, g);
      const p1 = new T.Mesh(new T.BoxGeometry(5.6 * PX, 1.4 * PX, 6.6 * PX), am); g.add(p1);
      const t1 = new T.Mesh(new T.BoxGeometry(5.8 * PX, 0.45 * PX, 6.8 * PX), gold); t1.position.y = -0.75 * PX; g.add(t1);
      const p2 = new T.Mesh(new T.BoxGeometry(4.2 * PX, 1.1 * PX, 5.4 * PX), am); p2.position.set(out * 0.5 * PX, 1.2 * PX, 0); g.add(p2);
      const t2 = new T.Mesh(new T.BoxGeometry(4.4 * PX, 0.35 * PX, 5.6 * PX), gold); t2.position.set(out * 0.5 * PX, 0.7 * PX, 0); g.add(t2);
      const gm = new T.Mesh(new T.BoxGeometry(0.9 * PX, 0.9 * PX, 0.9 * PX), new T.MeshBasicMaterial({ color: 0xb04aff })); gm.position.set(out * 2.9 * PX, 0.2 * PX, 0); gm.rotation.set(0, 0, Math.PI / 4); g.add(gm);
    }
    // マント：たてに 7 本の布。下へいくほど少し広がり、すそは長短がまじったとがった形（先は金）。布ごとに少しずれてなびく
    //   首のうしろには立ったえり（V の形に開く 2 枚。頭のうしろより外に置き、頭に入らない）
    const cape = new T.Group(); cape.position.set(0, 5.4 * PX, -3.45 * PX); keep(P.torso, cape);
    const clothM = new T.MeshLambertMaterial({ color: 0x5e2c98 }), clothD = new T.MeshLambertMaterial({ color: 0x45207a }), ribM = new T.MeshLambertMaterial({ color: 0x7a40b8 }), linM = new T.MeshLambertMaterial({ color: 0x8a1a3a }), lineM = new T.MeshLambertMaterial({ color: 0x2c1048 }), colM = new T.MeshLambertMaterial({ color: 0x6a32a8 });
    const LEN = [9, 6.5, 9.5, 7, 9.5, 6.5, 9], strips = [];
    for (let i = 0; i < 7; i++) {
      const dz = i % 2 ? -0.38 : 0, cm = i % 2 ? clothD : clothM;
      const up = new T.Group(); up.position.set((i - 3) * 1.22 * PX, 0, dz * PX); up.rotation.z = (i - 3) * 0.035; cape.add(up);
      const u = new T.Mesh(new T.BoxGeometry(1.45 * PX, 7.2 * PX, 0.45 * PX), cm); u.position.y = -3.6 * PX; up.add(u);
      const ul = new T.Mesh(new T.BoxGeometry(1.35 * PX, 7.0 * PX, 0.1 * PX), linM); ul.position.set(0, -3.6 * PX, 0.26 * PX); up.add(ul);
      const ur = new T.Mesh(new T.BoxGeometry(0.32 * PX, 6.6 * PX, 0.2 * PX), ribM); ur.position.set(0, -3.6 * PX, -0.3 * PX); up.add(ur);
      if (i !== 3) { const st = new T.Mesh(new T.BoxGeometry(0.7 * PX, 0.7 * PX, 0.2 * PX), gold); st.rotation.z = Math.PI / 4; st.position.set(0, -1.6 * PX, -0.36 * PX); up.add(st); }
      const lo = new T.Group(); lo.position.y = -7 * PX; up.add(lo);
      const L = LEN[i], l = new T.Mesh(new T.BoxGeometry(1.45 * PX, L * PX, 0.45 * PX), cm); l.position.y = -L / 2 * PX; lo.add(l);
      const ll = new T.Mesh(new T.BoxGeometry(1.35 * PX, (L - 0.4) * PX, 0.1 * PX), linM); ll.position.set(0, -L / 2 * PX, 0.26 * PX); lo.add(ll);
      const lr = new T.Mesh(new T.BoxGeometry(0.32 * PX, (L - 1) * PX, 0.2 * PX), ribM); lr.position.set(0, -(L / 2 - 0.3) * PX, -0.3 * PX); lo.add(lr);
      const tip = new T.Mesh(new T.BoxGeometry(0.75 * PX, 1.3 * PX, 0.5 * PX), gold); tip.position.y = -(L + 0.55) * PX; lo.add(tip);
      const band = new T.Mesh(new T.BoxGeometry(1.5 * PX, 0.5 * PX, 0.5 * PX), gold); band.position.y = -(L - 0.25) * PX; lo.add(band);
      if (i === 0 || i === 6) for (const [h, y, g] of [[7.2, -3.6, up], [L, -L / 2, lo]]) { const ed = new T.Mesh(new T.BoxGeometry(0.4 * PX, h * PX, 0.5 * PX), gold); ed.position.set((i ? 0.6 : -0.6) * PX, y * PX, 0); g.add(ed); }
      else { const sl = new T.Mesh(new T.BoxGeometry(0.12 * PX, 6.6 * PX, 0.47 * PX), lineM); sl.position.set(-0.68 * PX, -3.6 * PX, 0); up.add(sl); }
      strips.push({ up, lo, i });
    }
    const top = new T.Mesh(new T.BoxGeometry(9.8 * PX, 0.7 * PX, 0.6 * PX), gold); top.position.y = -0.1 * PX; cape.add(top);
    const shelf = new T.Mesh(new T.BoxGeometry(9.6 * PX, 0.6 * PX, 1.7 * PX), colM); shelf.position.set(0, -0.2 * PX, -0.9 * PX); cape.add(shelf);
    for (const sx of [-1, 1]) {
      const w = new T.Group(); w.position.set(sx * 0.1 * PX, 0, -1.7 * PX); w.rotation.set(-0.32, 0, -sx * 0.2); cape.add(w);
      const p = new T.Mesh(new T.BoxGeometry(5.2 * PX, 4.6 * PX, 0.5 * PX), colM); p.position.set(sx * 2.6 * PX, 2.3 * PX, 0); w.add(p);
      const tr = new T.Mesh(new T.BoxGeometry(5.4 * PX, 0.5 * PX, 0.6 * PX), gold); tr.position.set(sx * 2.6 * PX, 4.6 * PX, 0); w.add(tr);
      const ts = new T.Mesh(new T.BoxGeometry(0.5 * PX, 4.6 * PX, 0.6 * PX), gold); ts.position.set(sx * 5.2 * PX, 2.3 * PX, 0); w.add(ts);
    }
    const be = new T.Mesh(new T.BoxGeometry(2.8 * PX, 2.8 * PX, 0.2 * PX), gold); be.rotation.z = Math.PI / 4; be.position.set(0, -4.2 * PX, -0.3 * PX); strips[3].up.add(be);
    const bi = new T.Mesh(new T.BoxGeometry(1.5 * PX, 1.5 * PX, 0.24 * PX), new T.MeshBasicMaterial({ color: COLS[4] })); bi.rotation.z = Math.PI / 4; bi.position.set(0, -4.2 * PX, -0.36 * PX); strips[3].up.add(bi);
    const wp = new T.Vector3(), lp = new T.Vector3(); let lt = null, w = 0, ph0 = 0;
    ups.push((t) => {
      ch.getWorldPosition(wp); const dt = lt == null ? 0 : Math.max(0.001, Math.min(0.1, t - lt));
      const v = lt == null ? 0 : wp.distanceTo(lp) / dt, leg = Math.min(1, Math.abs(P.rleg.rotation.x) / 0.45);
      const want = Math.min(1, Math.max(v / 1.4, leg > 0.05 ? 0.6 + leg * 0.4 : 0)); w += (want - w) * Math.min(1, dt * 4); lp.copy(wp); lt = t; ph0 += dt * (1.6 + w * 5);
      strips.forEach(({ up, lo, i }) => { const ph = ph0 + i * 0.45; up.rotation.x = 0.05 + w * 0.3 + Math.sin(ph) * (0.035 + w * 0.05); lo.rotation.x = 0.07 + w * 0.32 + Math.sin(ph - 0.9) * (0.09 + w * 0.14); up.rotation.z = (i - 3) * (0.035 + w * 0.02) + Math.sin(ph * 0.7 + i) * w * 0.03; });
      bi.material.color.setHex(COLS[Math.floor(t * 0.8 + 2) % 5]);
    });
    ups.push((t) => { const k = Math.floor(t * 0.8) % 5, f = (t * 0.8) % 1; iris.material.color.setHex(COLS[k]); halo.material.color.setHex(COLS[k]); halo.material.opacity = 0.06 + 0.12 * Math.sin(f * Math.PI); halo.scale.setScalar(0.95 + 0.2 * Math.sin(f * Math.PI)); });
  }
  if (has('legs')) {
    // 光の粒：脚のまわりからのぼって消える
    const g = new T.Group(); keep(ch, g); const N = 14;
    const ps = Array.from({ length: N }, (_, i) => { const m = new T.Mesh(new T.BoxGeometry(0.55 * PX, 0.55 * PX, 0.55 * PX), glowM(COLS[i % 5], 0.9)); g.add(m); return { m, ph: i / N, a: i * 2.4 }; });
    ups.push((t) => ps.forEach((p) => { const u = (t * 0.45 + p.ph) % 1, a = p.a + t * 0.8; p.m.position.set(Math.cos(a) * 6.8 * PX, (2 + u * 12) * PX, Math.sin(a) * 6.8 * PX); p.m.scale.setScalar(1 - u * 0.7); p.m.material.opacity = u < 0.15 ? u / 0.15 : 1 - (u - 0.15) / 0.85; p.m.rotation.set(t * 3, t * 2, 0); }));
  }
  if (has('feet')) {
    // 足もとの魔法陣
    const m = new T.Mesh(new T.PlaneGeometry(22 * PX, 22 * PX), new T.MeshBasicMaterial({ map: circleTex(T), color: 0xc070ff, transparent: true, opacity: 0.85, blending: T.AdditiveBlending, depthWrite: false }));
    m.rotation.x = -Math.PI / 2; m.position.y = 0.015; keep(ch, m);
    ups.push((t) => { m.rotation.z = t * 0.6; m.material.opacity = 0.6 + Math.sin(t * 2.2) * 0.2; });
  }
  if (parts.length >= 4) {
    // 4 部位：体のまわりを 5 色のオーブが回る（少しかたむいた輪）
    const ring = new T.Group(); ring.position.y = 17 * PX; ring.rotation.x = 0.25; keep(ch, ring);
    const os = COLS.map((c) => { const o = orb(T, c, 1.6 * PX); ring.add(o); return o; });
    ups.push((t) => os.forEach((o, i) => { const a = t * 1.1 + i / 5 * Math.PI * 2; o.position.set(Math.cos(a) * 12 * PX, Math.sin(t * 2 + i) * 1.2 * PX, Math.sin(a) * 12 * PX); o.rotation.y = t * 1.8; }));
  }
  return { update: (t) => ups.forEach((f) => f(t)), dispose: () => made.forEach((m) => m.parent && m.parent.remove(m)) };
}

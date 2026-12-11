// 天翼の聖装シリーズ（天使セット）を着た時の飾りと動き（ためし：job_test.html と見本で使う）
//   光輪のかんむり：頭の上に金の光の輪が浮かんで回り、横に小さな白い羽
//   聖衣：胸に太陽の紋（光の筋が回る）、金の肩当て、背中に白い大きな羽（ゆっくり羽ばたき、歩くと速く）
//   すねあて：白い羽根がひらひら舞い落ちる
//   くつ：足もとに金の太陽の陣
//   4 部位そろうと：背中に光背（光の筋の輪）、羽のふちが金に光る
// addAngelFx(THREE, ch, parts) → { update(t), dispose() }
const PX = 1 / 16;
function sunTex(T, rays) {
  const S = 256, cv = document.createElement('canvas'); cv.width = cv.height = S; const g = cv.getContext('2d');
  g.translate(S / 2, S / 2); g.strokeStyle = '#ffffff'; g.fillStyle = '#ffffff'; g.lineCap = 'round';
  if (rays) { // 光背：細い光の筋がならぶ輪
    for (let i = 0; i < 36; i++) { const a = i / 36 * Math.PI * 2, l = i % 2 ? 0.7 : 1; g.save(); g.rotate(a); const gr = g.createLinearGradient(0, -40, 0, -124 * l); gr.addColorStop(0, 'rgba(255,255,255,0.9)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.strokeStyle = gr; g.lineWidth = i % 2 ? 3 : 6; g.beginPath(); g.moveTo(0, -40); g.lineTo(0, -124 * l); g.stroke(); g.restore(); }
    g.lineWidth = 4; g.strokeStyle = '#fff'; g.beginPath(); g.arc(0, 0, 44, 0, Math.PI * 2); g.stroke();
  } else { // 足もとの太陽の陣
    const ring = (r, w) => { g.lineWidth = w; g.beginPath(); g.arc(0, 0, r, 0, Math.PI * 2); g.stroke(); };
    ring(120, 6); ring(106, 2.5); ring(54, 4);
    for (let i = 0; i < 16; i++) { const a = i / 16 * Math.PI * 2; g.save(); g.rotate(a); g.beginPath(); g.moveTo(-9, -58); g.lineTo(0, i % 2 ? -88 : -100); g.lineTo(9, -58); g.closePath(); g.fill(); g.restore(); }
    for (let i = 0; i < 24; i++) { const a = i / 24 * Math.PI * 2; g.beginPath(); g.arc(Math.cos(a) * 113, Math.sin(a) * 113, 2.6, 0, Math.PI * 2); g.fill(); }
    ring(20, 5);
  }
  const t = new T.CanvasTexture(cv); t.colorSpace = T.SRGBColorSpace; return t;
}
export function addAngelFx(T, ch, parts) {
  const P = ch.userData.parts, has = (k) => parts.includes(k), made = [], ups = [];
  const keep = (parent, m) => { parent.add(m); made.push(m); return m; };
  const glowM = (c, o = 1) => new T.MeshBasicMaterial({ color: c, transparent: true, opacity: o, blending: T.AdditiveBlending, depthWrite: false });
  const B = (w, h, d, m, x = 0, y = 0, z = 0) => { const o = new T.Mesh(new T.BoxGeometry(w * PX, h * PX, d * PX), m); o.position.set(x * PX, y * PX, z * PX); return o; };
  const gold = new T.MeshLambertMaterial({ color: 0xe8c050 }), gold2 = new T.MeshLambertMaterial({ color: 0xb88a2a }), white = new T.MeshLambertMaterial({ color: 0xfbf8f0 }), white2 = new T.MeshLambertMaterial({ color: 0xe6e0d0 }), tipM = new T.MeshLambertMaterial({ color: 0xcfe4ff }), lite = new T.MeshBasicMaterial({ color: 0xfff0a8 });
  const four = parts.length >= 4;
  if (has('head')) {
    // 光の輪：頭の上 3px に浮かぶ金の輪（小さな箱を輪に並べる）。少しうしろへかたむけ、ゆっくり回って上下する
    const halo = new T.Group(); halo.position.set(0, 12.2 * PX, -0.6 * PX); halo.rotation.x = -0.28; keep(P.head, halo);
    const hm = glowM(0xffe680, 1), N = 18;
    for (let i = 0; i < N; i++) { const a = i / N * Math.PI * 2, m = B(1.7, 0.8, 1.1, i % 3 ? lite : hm, Math.cos(a) * 4.4, 0, Math.sin(a) * 4.4); m.rotation.y = -a; halo.add(m); }
    const hg = new T.Mesh(new T.RingGeometry(3.4 * PX, 5.6 * PX, 32), glowM(0xffe680, 0.22)); hg.rotation.x = -Math.PI / 2; halo.add(hg);
    // かんむりの横に小さな白い羽（3 枚、上うしろへ）。前の宝石は金の太陽に
    const R0 = (ch.userData.chibi ? 4.2 : 4.5) + 0.37;
    for (const sx of [-1, 1]) { const w = new T.Group(); w.position.set(sx * (R0 + 0.5) * PX, 8.6 * PX, -0.5 * PX); w.rotation.set(-0.5, 0, -sx * 0.5); keep(P.head, w);
      [[3.4, 0], [2.7, 1.0], [2.0, 2.0]].forEach(([l, k]) => { const f = B(0.6, l, 1.1, k ? white2 : white, 0, l / 2, -k * 0.9); f.rotation.x = -k * 0.25; w.add(f); }); }
    const sun = B(1.4, 1.4, 0.4, lite, 0, 8.05, R0 + 0.6); sun.rotation.z = Math.PI / 4; keep(P.head, sun);
    for (const x of [-2.6, 2.6]) keep(P.head, B(1.1, 1.0, 0.35, new T.MeshLambertMaterial({ color: 0x8ad8ff }), x, 8.05, R0 + 0.72)); // 横の赤い宝石は空色に
    ups.push((t) => { halo.rotation.y = t * 0.6; halo.position.y = (12.2 + Math.sin(t * 1.6) * 0.35) * PX; hg.material.opacity = 0.16 + Math.sin(t * 2.4) * 0.08; });
  }
  let wings = null;
  if (has('chest')) {
    // 胸の太陽の紋：金の八角（2 枚の四角を 45° ずらす）と白い芯、そのまわりを光の筋が回る
    const em = new T.Group(); em.position.set(0, 1.2 * PX, 2.85 * PX); keep(P.torso, em);
    const s1 = B(3, 3, 0.3, gold); em.add(s1); const s2 = B(3, 3, 0.3, gold); s2.rotation.z = Math.PI / 4; em.add(s2);
    const core = B(1.6, 1.6, 0.4, lite, 0, 0, 0.05); core.rotation.z = Math.PI / 4; em.add(core);
    const rays = new T.Group(); rays.position.z = 0.25 * PX; em.add(rays);
    for (let i = 0; i < 8; i++) { const a = i / 8 * Math.PI * 2, r = B(0.35, 1.3, 0.15, glowM(0xffe680, 0.7), Math.sin(a) * 2.6, Math.cos(a) * 2.6, 0); r.rotation.z = -a; rays.add(r); }
    // 金の肩当て：2 段の板と、上に小さな羽の飾り
    for (const arm of [P.rarm, P.larm]) {
      const out = Math.sign(arm.position.x) || 1, g = new T.Group(); g.position.set(out * 1.3 * PX, 1.0 * PX, 0); keep(arm, g);
      g.add(B(5.6, 1.4, 6.6, white)); const t1 = B(5.8, 0.45, 6.8, gold, 0, -0.75, 0); g.add(t1);
      g.add(B(4.2, 1.1, 5.4, gold, out * 0.5, 1.2, 0));
      for (const [z, l] of [[-1.2, 2.6], [0, 3.2], [1.2, 2.6]]) { const f = B(0.5, l, 1.0, white, out * 2.4, 1.6 + l / 2, z); f.rotation.z = -out * 0.45; g.add(f); }
    }
    // 背中の羽：背中のまん中から左右へ。骨（金）から羽根が下へならぶ。外ほど長く、先は少し青い。前に短い羽根を重ねて段に
    wings = [];
    for (const sx of [-1, 1]) {
      const w = new T.Group(); w.position.set(sx * 1.2 * PX, 3.6 * PX, -3.2 * PX); w.rotation.y = sx * 0.62; keep(P.torso, w); // 外へ広がりながら、うしろへ
      const wf = new T.Group(); w.add(wf); const N = 8, step = 2.2;
      const bone = B(step * N, 1.1, 1.0, gold, sx * step * N / 2, 0, 0); wf.add(bone);
      const edges = [];
      for (let i = 0; i < N; i++) {
        const L = 3.2 + i * 1.25, fg = new T.Group(); fg.position.set(sx * (1.4 + i * step) * PX, -0.3 * PX, (i % 2 ? -0.35 : 0) * PX); fg.rotation.z = sx * i * 0.05; wf.add(fg);
        fg.add(B(2.0, L, 0.55, i % 2 ? white2 : white, 0, -L / 2, 0)); fg.add(B(1.9, 1.4, 0.6, tipM, 0, -L + 0.7, 0));
        fg.add(B(1.9, L * 0.45, 0.5, white, 0, -L * 0.22, 0.45));
        const ed = B(0.4, L, 0.62, glowM(0xffd860, 0.85), sx * 1.0, -L / 2, 0); ed.visible = four; fg.add(ed); edges.push(ed);
      }
      wings.push({ wf, sx });
    }
    const wp = new T.Vector3(), lp = new T.Vector3(); let lt = null, wk = 0, ph = 0;
    ups.push((t) => {
      ch.getWorldPosition(wp); const dt = lt == null ? 0 : Math.max(0.001, Math.min(0.1, t - lt));
      const v = lt == null ? 0 : wp.distanceTo(lp) / dt, leg = Math.min(1, Math.abs(P.rleg.rotation.x) / 0.45);
      const want = Math.min(1, Math.max(v / 1.4, leg > 0.05 ? 0.6 + leg * 0.4 : 0)); wk += (want - wk) * Math.min(1, dt * 4); lp.copy(wp); lt = t; ph += dt * (1.8 + wk * 4);
      // 羽ばたき：骨の外の端が上下する（z 軸まわり）。止まっている時はゆっくり小さく
      wings.forEach(({ wf, sx }) => { wf.rotation.z = sx * (0.42 + Math.sin(ph) * (0.1 + wk * 0.16)); });
      rays.rotation.z = -t * 0.5; core.material.color.setHSL(0.13, 1, 0.78 + Math.sin(t * 3) * 0.08);
    });
  }
  if (has('legs')) {
    // 白い羽根が、体のまわりで左右にゆれながら舞い落ちる
    const g = new T.Group(); keep(ch, g); const N = 10;
    const fm = new T.MeshLambertMaterial({ color: 0xffffff, transparent: true, opacity: 1 });
    const ps = Array.from({ length: N }, (_, i) => { const m = B(0.6, 1.7, 0.18, fm.clone()); g.add(m); return { m, ph: i / N, a: i * 2.3 }; });
    ups.push((t) => ps.forEach((p) => { const u = (t * 0.22 + p.ph) % 1, a = p.a + t * 0.3; p.m.position.set((Math.cos(a) * 12.5 + Math.sin(t * 2.4 + p.a) * 1.4) * PX, (24 - u * 23) * PX, Math.sin(a) * 12.5 * PX); p.m.rotation.set(Math.sin(t * 2.4 + p.a) * 0.7, a, Math.cos(t * 2 + p.a) * 0.6); p.m.material.opacity = u < 0.1 ? u / 0.1 : u > 0.85 ? (1 - u) / 0.15 : 1; }));
  }
  if (has('feet')) {
    const m = new T.Mesh(new T.PlaneGeometry(22 * PX, 22 * PX), new T.MeshBasicMaterial({ map: sunTex(T, false), color: 0xffd860, transparent: true, opacity: 0.8, blending: T.AdditiveBlending, depthWrite: false }));
    m.rotation.x = -Math.PI / 2; m.position.y = 0.015; keep(ch, m);
    ups.push((t) => { m.rotation.z = -t * 0.4; m.material.opacity = 0.6 + Math.sin(t * 2) * 0.18; });
  }
  if (four && has('chest')) {
    // 光背：背中の羽のうしろに、光の筋の輪がゆっくり回る
    const pl = new T.Mesh(new T.PlaneGeometry(30 * PX, 30 * PX), new T.MeshBasicMaterial({ map: sunTex(T, true), color: 0xffe08a, transparent: true, opacity: 0.55, blending: T.AdditiveBlending, depthWrite: false, side: T.DoubleSide }));
    pl.position.set(0, 4 * PX, -7.5 * PX); keep(P.torso, pl);
    ups.push((t) => { pl.rotation.z = t * 0.25; pl.material.opacity = 0.42 + Math.sin(t * 1.8) * 0.12; });
  }
  return { update: (t) => ups.forEach((f) => f(t)), dispose: () => made.forEach((m) => m.parent && m.parent.remove(m)) };
}

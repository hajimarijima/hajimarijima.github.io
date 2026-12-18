// 対戦の光（3D）。当たった火花・星の破片・吹っ飛ぶ時の風の線・剣の軌跡・スキルの魔法陣と技の光・ガードの盾の光。
//   どれも 3D の向きに出す（板の絵はカメラを向く・魔法陣は足元に寝かせる・斬撃の波は振った向きへ進む）。
//   粒は全部で FX_MAX まで（PC でもスマホでも重くしない）。
import * as THREE from 'three';

const V3 = THREE.Vector3;
export const FX_MAX = 220;
// 職業の色（スキルの魔法陣・ボタン・技の光）
export const JOB_FX = {
  sword: { main: 0x6ab8ff, sub: 0xffd86a, css: ['#7cc4ff', '#2a62c8', '#123072'] },
  knight: { main: 0xffc84a, sub: 0xfff2b0, css: ['#ffd86a', '#c88a1a', '#6a420a'] },
  bow: { main: 0x6ae8a0, sub: 0xe8fff0, css: ['#7cf0b0', '#1a9a5a', '#0a4a2a'] },
  mage: { main: 0xff7a2a, sub: 0xffe07a, css: ['#ffa05a', '#d0461a', '#6a1a08'] },
  hex: { main: 0xb86aff, sub: 0xf0c8ff, css: ['#c88aff', '#6a2ab8', '#2e0a5a'] },
  cleric: { main: 0xfff0a0, sub: 0xffffff, css: ['#fff4c0', '#d8b850', '#7a5a18'] },
};
export const jobFx = (job) => JOB_FX[job] || JOB_FX.sword;

function canvasTex(w, h, draw) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
const css = (n) => '#' + n.toString(16).padStart(6, '0');
// 丸いやわらかい光
const glowTex = canvasTex(64, 64, (g, w) => { const r = g.createRadialGradient(w / 2, w / 2, 0, w / 2, w / 2, w / 2); r.addColorStop(0, '#ffffff'); r.addColorStop(0.25, 'rgba(255,255,255,0.85)'); r.addColorStop(0.6, 'rgba(255,255,255,0.22)'); r.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = r; g.fillRect(0, 0, w, w); });
// 星の破片（5 つのとがり）
const starTex = canvasTex(64, 64, (g) => { g.translate(32, 32); g.beginPath(); for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + (i * Math.PI) / 5, r = i % 2 ? 11 : 28; g.lineTo(Math.cos(a) * r, Math.sin(a) * r); } g.closePath(); g.shadowColor = '#fff'; g.shadowBlur = 8; g.fillStyle = '#fff'; g.fill(); });
// 火花のすじ（細長い光）
const streakTex = canvasTex(64, 16, (g, w, h) => { const r = g.createLinearGradient(0, 0, w, 0); r.addColorStop(0, 'rgba(255,255,255,0)'); r.addColorStop(0.7, 'rgba(255,255,255,0.9)'); r.addColorStop(1, '#fff'); g.fillStyle = r; g.beginPath(); g.moveTo(0, h / 2); g.lineTo(w * 0.8, 1); g.lineTo(w, h / 2); g.lineTo(w * 0.8, h - 1); g.closePath(); g.fill(); });
// 三日月の斬撃
const crescentTex = canvasTex(128, 128, (g) => {
  g.translate(64, 64);
  const r = g.createRadialGradient(0, 0, 30, 0, 0, 62); r.addColorStop(0, 'rgba(255,255,255,0)'); r.addColorStop(0.55, 'rgba(255,255,255,0.35)'); r.addColorStop(0.86, '#ffffff'); r.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = r; g.beginPath(); g.arc(0, 0, 62, -Math.PI * 0.42, Math.PI * 0.42); g.arc(-16, 0, 52, Math.PI * 0.36, -Math.PI * 0.36, true); g.closePath(); g.fill();
});
// ガードの盾の光（ふちが明るい、まん中はうすい）
const shieldTex = canvasTex(128, 128, (g) => {
  g.translate(64, 64);
  const r = g.createRadialGradient(0, 0, 8, 0, 0, 62); r.addColorStop(0, 'rgba(200,235,255,0.18)'); r.addColorStop(0.72, 'rgba(160,215,255,0.35)'); r.addColorStop(0.9, 'rgba(235,250,255,0.95)'); r.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = r; g.beginPath(); g.arc(0, 0, 62, 0, Math.PI * 2); g.fill();
  g.strokeStyle = 'rgba(255,255,255,0.55)'; g.lineWidth = 3; g.beginPath(); g.arc(0, 0, 40, Math.PI * 1.1, Math.PI * 1.55); g.stroke(); // ツヤ
});
// 魔法陣（職業の色）。二重の輪・文字の帯・六芒の星・小さな輪
const sigils = {};
function sigilTex(job) {
  if (sigils[job]) return sigils[job];
  const c = jobFx(job), m = css(c.main), s = css(c.sub);
  return (sigils[job] = canvasTex(256, 256, (g) => {
    g.translate(128, 128); g.lineCap = 'round'; g.shadowColor = m; g.shadowBlur = 10;
    const ring = (r, w, col) => { g.strokeStyle = col; g.lineWidth = w; g.beginPath(); g.arc(0, 0, r, 0, Math.PI * 2); g.stroke(); };
    ring(120, 5, s); ring(110, 2.5, m); ring(80, 3, s); ring(72, 1.5, m);
    // 文字の帯（ルーンふうの短い線）
    g.strokeStyle = s; g.lineWidth = 2.2;
    for (let i = 0; i < 36; i++) {
      const a = (i / 36) * Math.PI * 2; g.save(); g.rotate(a); g.translate(0, -95);
      const k = (i * 7) % 5; g.beginPath();
      if (k === 0) { g.moveTo(-4, -7); g.lineTo(0, 7); g.lineTo(4, -7); } else if (k === 1) { g.moveTo(-4, 0); g.lineTo(4, 0); g.moveTo(0, -7); g.lineTo(0, 7); } else if (k === 2) { g.moveTo(-4, -7); g.lineTo(4, -7); g.lineTo(-4, 7); g.lineTo(4, 7); } else if (k === 3) { g.arc(0, 0, 5, 0, Math.PI * 1.5); } else { g.moveTo(0, -7); g.lineTo(0, 7); g.moveTo(-4, -2); g.lineTo(4, 3); }
      g.stroke(); g.restore();
    }
    // 六芒の星
    g.strokeStyle = s; g.lineWidth = 3;
    for (const off of [0, Math.PI / 3]) { g.beginPath(); for (let i = 0; i <= 3; i++) { const a = off - Math.PI / 2 + (i * Math.PI * 2) / 3; g.lineTo(Math.cos(a) * 72, Math.sin(a) * 72); } g.stroke(); }
    // 星の先の小さな輪
    for (let i = 0; i < 6; i++) { const a = -Math.PI / 2 + (i * Math.PI) / 3; g.save(); g.translate(Math.cos(a) * 80, Math.sin(a) * 80); ring(9, 2, m); g.restore(); }
    // まん中の光
    const r = g.createRadialGradient(0, 0, 0, 0, 0, 40); r.addColorStop(0, 'rgba(255,255,255,0.85)'); r.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = r; g.beginPath(); g.arc(0, 0, 40, 0, Math.PI * 2); g.fill();
  }));
}

// 足して光る（丸い光）と、ふつうに重ねる（線・魔法陣・星：明るい草の上でも色が変わらない）
const nrm = (color, map, opacity = 1) => new THREE.MeshBasicMaterial({ color, map, transparent: true, opacity, depthWrite: false, side: THREE.DoubleSide });
const add = (color, map, opacity = 1) => new THREE.MeshBasicMaterial({ color, map, transparent: true, opacity, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide });
const sprite = (color, map, normal = false) => new THREE.Sprite(new THREE.SpriteMaterial({ color, map, transparent: true, depthWrite: false, blending: normal ? THREE.NormalBlending : THREE.AdditiveBlending }));

export function makeFx(scene, cam) {
  const list = [], AX = new V3(), AY = new V3(), AZ = new V3(), MB = new THREE.Matrix4();
  const box = new THREE.BoxGeometry(1, 1, 1), plane = new THREE.PlaneGeometry(1, 1);
  const room = (n) => Math.max(0, Math.min(n, FX_MAX - list.length));
  const put = (m, o) => { scene.add(m); list.push({ m, vx: 0, vy: 0, vz: 0, g: 0, life: 0.3, t: 0, ...o }); };
  // 四角い粒（前からの光の粒）
  const burst = (x, y, z, n, color, sp = 6, size = 0.16, life = 0.35, up = 0) => {
    for (let i = room(n); i > 0; i--) {
      const m = new THREE.Mesh(box, add(color)); const a = Math.random() * Math.PI * 2, b = (Math.random() - 0.5) * Math.PI, v = sp * (0.4 + Math.random() * 0.8);
      m.position.set(x, y, z); m.scale.setScalar(size * (0.6 + Math.random() * 0.8));
      put(m, { vx: Math.cos(a) * Math.cos(b) * v, vy: Math.sin(b) * v + up, vz: Math.sin(a) * Math.cos(b) * v, g: 9, life, spin: 6 });
    }
  };
  // ぱっと広がる丸い光
  const flash = (x, y, z, color, size = 1.4, life = 0.16) => { if (!room(1)) return; const s = sprite(color, glowTex); s.position.set(x, y, z); s.scale.setScalar(size * 0.4); put(s, { life, grow: size, fade: true }); };
  // 当たった火花：光る丸＋飛び散るすじ。power（0..1）で大きく・多く。dir の向きへ多めに飛ぶ
  const spark = (x, y, z, color, power = 0.3, dir = null) => {
    const p = Math.max(0, Math.min(1, power));
    flash(x, y, z, 0xffffff, 1.2 + p * 2.2, 0.12 + p * 0.06); flash(x, y, z, color, 2 + p * 2.8, 0.2 + p * 0.08);
    const n = room(6 + Math.round(p * 12));
    for (let i = 0; i < n; i++) {
      const s = new THREE.Mesh(plane, nrm(i % 3 ? 0xffffff : color, streakTex)); const a = Math.random() * Math.PI * 2, b = (Math.random() - 0.3) * Math.PI * 0.8, v = (6 + p * 9) * (0.5 + Math.random() * 0.7);
      const d = new V3(Math.cos(a) * Math.cos(b), Math.sin(b), Math.sin(a) * Math.cos(b)); if (dir) d.addScaledVector(new V3(dir.x, 0, dir.z), 0.9).normalize();
      s.position.set(x, y, z); s.scale.set(0.5 + p * 0.6, 0.09 + p * 0.05, 1);
      put(s, { vx: d.x * v, vy: d.y * v, vz: d.z * v, g: 6, life: 0.18 + p * 0.12, aim: true });
    }
  };
  // 星の破片（強い技の時）
  const stars = (x, y, z, n, color = 0xffe27a) => {
    for (let i = room(n); i > 0; i--) { const s = sprite(color, starTex, true); const a = Math.random() * Math.PI * 2, v = 4 + Math.random() * 4; s.position.set(x, y, z); s.scale.setScalar(0.35 + Math.random() * 0.25); put(s, { vx: Math.cos(a) * v, vy: 3 + Math.random() * 4, vz: Math.sin(a) * v, g: 12, life: 0.5, rot: (Math.random() - 0.5) * 14, fade: true }); }
  };
  // 吹っ飛ぶ体の後ろの風の線（速さの向きにそって細長く）
  const wind = (x, y, z, vx, vy, vz) => {
    if (!room(1)) return; const sp = Math.hypot(vx, vy, vz) || 1, d = new V3(vx / sp, vy / sp, vz / sp);
    const m = new THREE.Mesh(box, nrm(0xffffff, null, 0.75)); m.scale.set(0.9 + Math.random() * 0.6, 0.05, 0.05); m.quaternion.setFromUnitVectors(new V3(1, 0, 0), d);
    m.position.set(x - d.x * 0.9 + (Math.random() - 0.5) * 0.5, y + 0.9 - d.y * 0.9 + (Math.random() - 0.5) * 0.9, z - d.z * 0.9 + (Math.random() - 0.5) * 0.5); put(m, { life: 0.22, thin: true });
  };
  // 場外の光の線（島のまん中から、飛んでいった所へ）
  const streak = (x, y, z, color) => {
    const to = new V3(x, y, z), from = new V3(0, 1, 0), dir = to.clone().sub(from).normalize();
    const m = new THREE.Mesh(box, add(color)); m.scale.set(9, 0.32, 0.32); m.quaternion.setFromUnitVectors(new V3(1, 0, 0), dir); m.position.copy(to).addScaledVector(dir, -4.5); put(m, { life: 0.9, thin: true });
  };
  // 魔法陣：足元に寝かせて回しながら広げる。消えるまで life 秒
  //   at() があれば毎こま技を出す人の足の真下（今いる地面）へ付いていく（走る・跳ぶ時もずれない）
  const sigil = (x, y, z, job, size = 3.2, life = 0.8, at = null) => {
    const m = new THREE.Mesh(plane, nrm(0xffffff, sigilTex(job))); m.rotation.x = -Math.PI / 2; m.position.set(x, y + 0.06, z); m.scale.setScalar(0.2); m.renderOrder = 2;
    m.material.polygonOffset = true; m.material.polygonOffsetFactor = -2; m.material.polygonOffsetUnits = -2; // 地面とちらつかない
    put(m, { life, sig: size, rot: 2.6, at });
    const c = jobFx(job).main; flash(x, y + 0.2, z, c, size * 0.9, 0.3); // 足元がぱっと光る
    // 立ちのぼる光の粒
    for (let i = room(8); i > 0; i--) { const s = sprite(c, glowTex); const a = Math.random() * Math.PI * 2, r = Math.random() * size * 0.4; s.position.set(x + Math.cos(a) * r, y + 0.1, z + Math.sin(a) * r); s.scale.setScalar(0.25); put(s, { vy: 2.5 + Math.random() * 2, life: 0.6, fade: true }); }
  };
  // 斬撃の波（三日月）：振った向き yaw へ進む。tilt で横・たて
  const wave = (x, y, z, yaw, color, { size = 2.6, speed = 12, life = 0.36, tilt = 0 } = {}) => {
    if (!room(2)) return;
    for (const [c, s] of [[color, 1], [0xffffff, 0.8]]) {
      const m = new THREE.Mesh(plane, nrm(c, crescentTex)); m.rotation.order = 'YXZ'; m.rotation.set(-Math.PI / 2 + tilt, yaw - Math.PI / 2, 0); m.position.set(x, y, z); m.scale.setScalar(size * s);
      put(m, { vx: Math.sin(yaw) * speed, vz: Math.cos(yaw) * speed, life, wgrow: size * s * 1.5, fade: true });
    }
  };
  // 光の矢の雨（弓のスキル）：前のほうへ上から降る
  const rain = (x, z, yaw, color) => {
    for (let i = room(6); i > 0; i--) {
      const f = 2 + i * 1.3, sx = x + Math.sin(yaw) * f + (Math.random() - 0.5) * 1.4, sz = z + Math.cos(yaw) * f + (Math.random() - 0.5) * 1.4;
      const m = new THREE.Mesh(box, add(color)); m.scale.set(0.08, 1.3, 0.08); m.position.set(sx, 7 + Math.random() * 2, sz);
      put(m, { vy: -26, life: 0.3 + i * 0.03, land: 0.1, color });
    }
  };
  // 火の玉・呪いの玉の爆発
  const blast = (x, y, z, color, size = 2.4) => {
    flash(x, y, z, 0xffffff, size * 0.9, 0.14); flash(x, y, z, color, size * 1.6, 0.38);
    for (let i = room(14); i > 0; i--) { const s = sprite(i % 3 ? color : 0xffe080, glowTex); const a = Math.random() * Math.PI * 2, b = Math.random() * Math.PI * 0.5, v = 3 + Math.random() * 5; s.position.set(x, y, z); s.scale.setScalar(0.5 + Math.random() * 0.5); put(s, { vx: Math.cos(a) * Math.cos(b) * v, vy: Math.sin(b) * v, vz: Math.sin(a) * Math.cos(b) * v, g: -1, life: 0.45, fade: true, grow: 1.3 }); }
  };
  // 光の柱（僧侶のスキル）
  const pillar = (x, y, z, color) => {
    if (!room(2)) return;
    const m = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 0.9, 7, 20, 1, true), add(color, glowTex, 0.8)); m.position.set(x, y + 3.5, z); put(m, { life: 0.5, fade: true, own: true, sx: 1 });
    flash(x, y + 1, z, 0xffffff, 3.4, 0.3);
  };
  // 雷（魔法使いの上）：空から地面まで、ぎざぎざの光の線（すじの長さは x。thin で太さだけ細くなる）
  const bolt = (x, y, z, color = 0xbfe4ff) => {
    if (!room(10)) return; let px = x, pz = z, py = y + 9;
    for (let i = 0; i < 7; i++) {
      const ny = i === 6 ? y : py - 1.3 - Math.random() * 0.3, nx = i === 6 ? x : x + (Math.random() - 0.5) * 1.1, nz = i === 6 ? z : z + (Math.random() - 0.5) * 0.6;
      const a = new V3(px, py, pz), b = new V3(nx, ny, nz), d = b.clone().sub(a), len = d.length();
      for (const [c, w] of [[color, 0.16], [0xffffff, 0.06]]) { const m = new THREE.Mesh(box, add(c)); m.scale.set(len + 0.1, w, w); m.quaternion.setFromUnitVectors(new V3(1, 0, 0), d.normalize()); m.position.copy(a).add(b).multiplyScalar(0.5); put(m, { life: 0.28, thin: true }); }
      px = nx; py = ny; pz = nz;
    }
    flash(x, y + 0.3, z, 0xffffff, 1.6, 0.14); flash(x, y + 0.3, z, color, 2.4, 0.3); burst(x, y + 0.2, z, 8, color, 6, 0.12, 0.35, 2);
  };
  // 地面から突き出る岩・氷の柱（rad の輪の上に n 本）
  const spikes = (x, y, z, color, n = 6, rad = 1, h = 1.1) => {
    for (let i = 0; i < Math.min(n, room(n)); i++) {
      const a = (i / n) * Math.PI * 2 + Math.random() * 0.4, r = rad * (0.4 + Math.random() * 0.6), m = new THREE.Mesh(box, nrm(color)); const hh = h * (0.6 + Math.random() * 0.6);
      m.scale.set(0.32, hh, 0.32); m.position.set(x + Math.cos(a) * r, y - hh / 2, z + Math.sin(a) * r); m.rotation.set((Math.random() - 0.5) * 0.5, Math.random() * 3, (Math.random() - 0.5) * 0.5);
      put(m, { vy: hh * 5, g: hh * 12, life: 0.55 });
    }
    burst(x, y + 0.2, z, 6, color, 4, 0.14, 0.35, 2);
  };
  // 地面を走る輪（地割れ・呪いの輪・いやしの陣）
  const ringFx = (x, y, z, color, size = 3) => { if (!room(1)) return; const m = new THREE.Mesh(plane, add(color, glowTex, 0.9)); m.rotation.x = -Math.PI / 2; m.position.set(x, y + 0.08, z); put(m, { life: 0.45, grow: size, fade: true }); };
  // ため：まわりから光の粒が体へ集まる。kind＝spark（すじ）・orb（丸い光）・swirl（うずを巻く）。職業で変える
  const gather = (x, y, z, color, kind = 'orb', r = 1.5) => {
    for (let i = room(kind === 'spark' ? 2 : 3); i > 0; i--) {
      const a = Math.random() * Math.PI * 2, b = (Math.random() - 0.3) * Math.PI * 0.6, d = new V3(Math.cos(a) * Math.cos(b), Math.sin(b), Math.sin(a) * Math.cos(b)), rr = r * (0.8 + Math.random() * 0.4), T = 0.28;
      const px = x + d.x * rr, py = y + d.y * rr, pz = z + d.z * rr;
      if (kind === 'spark') { const s = new THREE.Mesh(plane, nrm(i % 2 ? 0xffffff : color, streakTex)); s.position.set(px, py, pz); s.scale.set(0.5, 0.07, 1); put(s, { vx: -d.x * rr / T, vy: -d.y * rr / T, vz: -d.z * rr / T, life: T, aim: true }); }
      else { const s = sprite(i % 3 ? color : 0xffffff, glowTex); s.position.set(px, py, pz); s.scale.setScalar(kind === 'swirl' ? 0.32 : 0.28); const tx = -Math.sin(a), tz = Math.cos(a), sw = kind === 'swirl' ? 5 : 0; put(s, { vx: -d.x * rr / T + tx * sw, vy: -d.y * rr / T, vz: -d.z * rr / T + tz * sw, life: T }); }
    }
  };
  const tick = (dt) => {
    for (let i = list.length - 1; i >= 0; i--) {
      const p = list[i]; p.t += dt; const k = p.t / p.life;
      if (k >= 1 || (p.land && p.m.position.y < p.land)) {
        if (p.land && k < 1) { burst(p.m.position.x, 0.15, p.m.position.z, 3, p.color, 3, 0.1, 0.25); flash(p.m.position.x, 0.2, p.m.position.z, p.color, 1.2, 0.15); }
        scene.remove(p.m); p.m.material.dispose(); if (p.own) p.m.geometry.dispose(); list.splice(i, 1); continue;
      }
      const m = p.m; m.position.x += p.vx * dt; m.position.y += p.vy * dt; m.position.z += p.vz * dt; p.vy -= p.g * dt;
      const o = 1 - k; m.material.opacity = p.fade ? o * o : o;
      if (p.grow) m.scale.setScalar(p.grow * (0.4 + 0.6 * Math.sqrt(k)));
      if (p.spin) m.rotation.z += dt * p.spin;
      if (p.rot && m.isSprite) m.material.rotation += p.rot * dt;
      if (p.thin) { if (p.w0 === undefined) p.w0 = m.scale.y; m.scale.y = m.scale.z = p.w0 * (1 - k) + 0.02; } // 線は細くなって消える
      if (p.aim && cam) { // すじは飛ぶ向きにそって、カメラの方を向く
        AX.set(p.vx, p.vy, p.vz).normalize(); AZ.copy(cam.position).sub(m.position).normalize(); AY.crossVectors(AZ, AX).normalize(); AZ.crossVectors(AX, AY);
        m.quaternion.setFromRotationMatrix(MB.makeBasis(AX, AY, AZ));
      }
      if (p.at) { const q = p.at(); if (q) m.position.set(q.x, q.y + 0.06, q.z); }
      if (p.sig) { const e = Math.min(1, p.t / 0.15); m.scale.setScalar(p.sig * (1 - (1 - e) ** 3)); m.rotation.z += p.rot * dt; m.material.opacity = k < 0.7 ? 1 : (1 - k) / 0.3; }
      if (p.wgrow) m.scale.setScalar(p.wgrow * (0.65 + 0.35 * k));
    }
  };
  return { burst, flash, spark, stars, wind, streak, sigil, wave, rain, blast, pillar, bolt, spikes, ringFx, gather, tick, count: () => list.length };
}

// 武器の軌跡：手元と刃先の 2 点を毎コマ足して、帯にする。刃先は白く濃く、手元と古い所ほどすける
export function makeTrail(scene) {
  const N = 40, pos = new Float32Array(N * 2 * 3), col = new Float32Array(N * 2 * 4), idx = [];
  for (let i = 0; i < N - 1; i++) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setAttribute('color', new THREE.BufferAttribute(col, 4)); geo.setIndex(idx);
  const mesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide }));
  mesh.frustumCulled = false; mesh.visible = false; scene.add(mesh);
  const pts = []; // { h, t, age }
  const c = new THREE.Color();
  return {
    push(h, t) { pts.unshift({ h: h.clone(), t: t.clone(), age: 0 }); if (pts.length > N) pts.length = N; },
    clear() { pts.length = 0; },
    update(dt, color, life) {
      for (const p of pts) p.age += dt;
      while (pts.length && pts[pts.length - 1].age > life) pts.pop();
      mesh.visible = pts.length > 1; if (!mesh.visible) return;
      c.set(color);
      for (let i = 0; i < N; i++) {
        const p = pts[Math.min(i, pts.length - 1)], k = Math.max(0, 1 - p.age / life) * (1 - i / pts.length), j = i * 6;
        pos[j] = p.h.x; pos[j + 1] = p.h.y; pos[j + 2] = p.h.z; pos[j + 3] = p.t.x; pos[j + 4] = p.t.y; pos[j + 5] = p.t.z;
        const q = i * 8, w = Math.min(1, k * 1.6); // 刃先：白に近い色・手元：職業の色でうすく
        col[q] = c.r; col[q + 1] = c.g; col[q + 2] = c.b; col[q + 3] = k * 0.12;
        col[q + 4] = c.r + (1 - c.r) * w * 0.7; col[q + 5] = c.g + (1 - c.g) * w * 0.7; col[q + 6] = c.b + (1 - c.b) * w * 0.7; col[q + 7] = Math.min(0.9, k * 1.3);
      }
      geo.attributes.position.needsUpdate = true; geo.attributes.color.needsUpdate = true; geo.computeBoundingSphere();
    },
    dispose() { scene.remove(mesh); geo.dispose(); mesh.material.dispose(); },
  };
}

// ガードの盾の光（体の前に、相手の方へ向けて立てる）
export function makeGuardLight(scene) {
  const m = new THREE.Mesh(new THREE.SphereGeometry(1, 24, 12, -0.85, 1.7, Math.PI * 0.18, Math.PI * 0.64), add(0x9fd8ff, shieldTex, 0.85));
  m.visible = false; scene.add(m); return m;
}

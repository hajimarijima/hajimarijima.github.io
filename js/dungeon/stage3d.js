// ダンジョンの戦闘の舞台（three.js）：洞窟のひと続きの床の上に、仲間（左）と敵（右）が立つ。
//   奥行きは立つ位置の手前・奥と遠近で出す。足元には丸いかげ。うしろは洞窟の壁のドット絵（js/dungeon/cavebg.js）。
//   動き：待つ（息づかい・腕のゆれ）→ 歩いて近づく（進む向きを向く）→ 振りかぶって振り下ろす → 当たる（ヒットストップ・赤く光ってのけぞる・画面ゆれ）→ もどる。
//   役職ごとの動き（はじまり島の 6 役職：剣士＝突進斬り・回転斬り・大地割り・鉄壁、騎士＝盾打ち・挑発・かばう・聖剣、
//   魔法使い＝魔法陣から火の玉・いかずち・氷の槍・メテオ、弓使い＝左手の弓で射る・三連射・矢の雨・貫く矢・跳び撃ち、
//   僧侶＝光の杖・ヒール・祝福・癒しの雨・聖なる十字、呪術師＝紫の魔法陣で呪う）。会心は大きなヒットストップと白い光。
//   鎧・武器・盾・弓は js/dungeon/gear.js。敵も種類ごと（ゾンビは腕を前に歩く、クモははねる、スケルトンは弓…）。
//   倒れたら倒れこんでから煙になって消える。時間は speed 倍で進む（2 倍速でも同じ動きを速く回すだけ）。
//   並びはマス目に固定（仲間は左・敵は右、行は毎回同じ）。歩くのは自分の行の上だけで、相手が同じ行なら
//   「自分の前の端＋相手の体の端＋すき間」で止まり、ちがう行ならまん中のすき間の手前から斬撃を飛ばす。間の人は通り抜けない。
//   HP の札は立ち位置ごとに固定。ボスは 2 倍の大きさで、入場・地ならし・ためる大技（予告の印）・大きく崩れる・踏破の札がある。
import * as THREE from 'three';
import { makeCharacter, setTool, setShield, animate, setArmor } from '../character.js';
import { makeMob, animateMob, makeArrow, arrowAt } from '../mobs.js';
import { makeFoe, animateFoe, makeFoeSmoke, smokeAt } from '../nightfoes.js';
import { floorTile, wallTile, caveScene } from './cavebg.js';
import { dress, holdPose, thicken, GEAR } from './gear.js';
import { sfx } from './sfx.js';
import { makeBoss, BOSS_H } from './bossmodels.js'; // 大ボス・レイドのボスの見た目（look.kind 'boss3'）
import { SKILLS } from './rules.js';

const V3 = THREE.Vector3;
const tmp = new V3();
const ease = (k) => k * k * (3 - 2 * k);
const bell = (k) => Math.sin(Math.max(0, Math.min(1, k)) * Math.PI);
function pixTex(url, rx = 1, ry = 1) {
  const t = new THREE.TextureLoader().load(url);
  t.magFilter = THREE.NearestFilter; t.minFilter = THREE.NearestFilter; t.colorSpace = THREE.SRGBColorSpace;
  if (rx !== 1 || ry !== 1) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(rx, ry); }
  return t;
}
function blobTex() {
  const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d');
  const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32); gr.addColorStop(0, 'rgba(0,0,0,.62)'); gr.addColorStop(0.6, 'rgba(0,0,0,.4)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 64, 64); const t = new THREE.CanvasTexture(c); return t;
}
const boxMat = (c, opts = {}) => new THREE.MeshBasicMaterial({ color: c, transparent: true, ...opts });
const cube = (s, m) => new THREE.Mesh(new THREE.BoxGeometry(s, s, s), m);

// 技ごとの動き
const ANIM = {
  atk_sword: 'melee', spin: 'spin', guard: 'wall', dash: 'melee', quake: 'slam',
  atk_knight: 'melee', cover: 'cover', taunt: 'taunt', bash: 'bash', holyblade: 'melee',
  atk_mage: 'mbolt', fire: 'fireball', thunder: 'thunder', ice: 'ice', meteor: 'meteor',
  atk_bow: 'arrow', triple: 'arrow', rain: 'rain', pierce: 'snipe', leap: 'leap',
  atk_cleric: 'holyball', heal: 'heal', bless: 'bless', allheal: 'heal', holy: 'holycross',
  atk_hex: 'curseball', cslow: 'hex', cweak: 'hex', cbreak: 'hex', bind: 'hex',
  kamitsuki: 'melee', tsukami: 'melee', dokuga: 'melee', hikkaki: 'melee', donguri: 'melee',
  hone: 'shoot', nerai: 'shoot', ito: 'web', doro: 'throw', jinari: 'slam', taiho: 'charge', tooboe: 'howl', hoshi: 'spores', summon: 'summon',
  // 大ボス・レイドのボス（js/dungeon/skills20.js の FOE_SKILLS。見た目に合う物だけ）
  kyuuketsu: 'melee', chouonpa: 'sonic', sl_spit: 'throw', noshikakari: 'melee', nenneki: 'mist', tsue: 'melee', ph_ray: 'glare', noroi_o: 'curse', sunaarashi: 'sand',
  kobushi: 'melee', kaen: 'flame', ot_roar: 'roar', hyouga: 'frost', dokuga2: 'melee', dokumist: 'mist', shime: 'melee',
  kk_hit: 'melee', ey_glare: 'glare', ey_blink: 'blinkcurse', ey_stop: 'stopgaze', ey_prism: 'prism', an_lance: 'lightlance', an_wind: 'wingwind', an_judge: 'judgement', an_shield: 'holyshield',
};
// 振り方：strike（片手で振り下ろす）・chop（おのの大振り）・dig（つるはし・くわを地面へ）。H＝当たる所（0..1）
// 立った時の背の高さ（村人は 2）。島の模型は敵が大きめなので、ここで村人と並ぶ大きさにそろえる
const HEIGHT = { zombie: 2.15, skeleton: 1.95, spider: 0.95, shroom: 1.75, wolf: 1.45, mud: 2.2 };
const SWING = { strike: { H: 0.75, dur: 0.5 }, chop: { H: 0.75, dur: 0.62 }, dig: { H: 0.65, dur: 0.55 }, punch: { H: 0.45, dur: 0.6 }, lunge: { H: 0.5, dur: 0.45 } };

// duel：1 対 1（対戦 js/pvp/）。カメラは 1 行だけで合わせ、ふたりの間を広くとる。plain：魔法陣（床・立てた・空の）を出さない（対戦の決まり）
export function createStage(host, fighters, { speed = 1, duel = false, plain = false } = {}) {
  const R = new THREE.WebGLRenderer({ antialias: true, alpha: false });
  R.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
  R.outputColorSpace = THREE.SRGBColorSpace;
  R.domElement.className = 'dg-canvas';
  host.prepend(R.domElement);
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x0e0b16);
  scene.fog = new THREE.Fog(0x0e0b16, 30, 60);
  scene.add(new THREE.HemisphereLight(0xe8e2ff, 0x4a4060, 2.0));
  const sun = new THREE.DirectionalLight(0xfff0dc, 1.9); sun.position.set(2, 9, 9); scene.add(sun);
  // 松明の暖色の光（左右の奥の壁と、手前の両わき）
  for (const [x, y, z, i] of [[-6.5, 3, -6, 70], [6.5, 3, -6, 70], [-7, 2.5, 4, 45], [7, 2.5, 4, 45]]) { const p = new THREE.PointLight(0xffa04a, i, 0, 2); p.position.set(x, y, z); scene.add(p); }
  // ふち取りの光：うしろ上から青白く当てて、体のふちを光らせる（暗い床に沈まないように）
  const rim = new THREE.DirectionalLight(0xb8c8ff, 1.6); rim.position.set(0, 6, -10); scene.add(rim);
  const rim2 = new THREE.DirectionalLight(0xffd8a8, 0.8); rim2.position.set(-8, 4, -2); scene.add(rim2);
  const rim3 = new THREE.DirectionalLight(0xffd8a8, 0.8); rim3.position.set(8, 4, -2); scene.add(rim3);
  const cam = new THREE.PerspectiveCamera(30, 1, 0.1, 300);

  // ひと続きの床（石だたみ）と、うしろの壁（洞窟の絵＋まわりは石の壁のタイル）
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(90, 90), new THREE.MeshLambertMaterial({ map: pixTex(floorTile(), 30, 30), color: 0xc8c0e0 }));
  floor.rotation.x = -Math.PI / 2; floor.position.z = 32; scene.add(floor);
  // 壁は、いちばん奥の行（手前から 4 人目・ボス）の体のうしろの端よりさらに奥に置く（横からのカメラでも体が壁に入らない）
  const WZ = -13, WH = 18, WW = WH * 200 / 180;
  const wall = new THREE.Mesh(new THREE.PlaneGeometry(WW, WH), new THREE.MeshBasicMaterial({ map: pixTex(caveScene(200, 180, 'cave-wide')) }));
  wall.position.set(0, WH * 0.88 - WH / 2, WZ); scene.add(wall);
  const wall2 = new THREE.Mesh(new THREE.PlaneGeometry(80, 40), new THREE.MeshBasicMaterial({ map: pixTex(wallTile(), 80, 40), color: 0x9a92b0 }));
  wall2.position.set(0, 14, WZ - 0.05); scene.add(wall2);
  const shadowTex = blobTex();
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.62, 0.78, 40), boxMat(0xffd27a, { opacity: 0.9, depthWrite: false }));
  ring.rotation.x = -Math.PI / 2; ring.position.y = 0.02; ring.visible = false; scene.add(ring);

  const huds = {}; // 頭の上の札（app.js の .dg-u）
  const S = { hudW: 104, time: 0, speed, freeze: 0, shake: 0, paused: false, units: {}, tw: [], fx: [], pending: [], dead: false, onFrame: null, WZ };

  // ---------- 仲間・敵を作る ----------
  const byside = { a: fighters.filter((f) => f.side === 'a'), e: fighters.filter((f) => f.side === 'e') };
  // 並び：縦の列。仲間は左、敵は右に、手前から奥へ 1 体ずつ（行 0 がいちばん手前）。まん中は、歩いて行き来できるすき間を空ける
  //   ボスは大きいので、奥の 2 行の所（手前の手下をかくさない）。並び順は毎回同じ
  // カメラは横から少し上（見下ろし 17 度ほど）：顔と体の横が見える。縦長（スマホ）と横長（タブレット・PC）で並びの間と画角を変える
  //   横から見るので奥の人は手前の人のうしろに重なりやすい：1 行おきに外へ大きくずらし（ジグザグ）、行の間を広くとる
  const narrow = host.clientWidth < 700 || host.clientWidth / Math.max(1, host.clientHeight) < 1;
  if (!narrow) cam.fov = 16; // 横長：遠くから細い画角で（手前の人だけ大きくなりすぎない）
  const GAP0 = duel ? (narrow ? 1.2 : 2.4) : narrow ? 1.1 : 1.5, ROW = narrow ? 5.6 : 6, DX = narrow ? 0 : 1.0, ZX = narrow ? 3.2 : 2.4, CAM_EL = 0.3; // まん中のすき間の半分・行の間（奥行き）・1 行ごとに外へずらす幅・1 行おきに外へずらす幅（ジグザグ）・見下ろす角度（ラジアン） // まん中のすき間の半分・行の間（奥行き）・1 行ごとに外へずらす幅・1 行おきに外へずらす幅（ジグザグ）・見下ろす角度（ラジアン）
  const colX = (i) => GAP0 + hwS + DX * i + (i % 2 ? ZX : 0); // 行 i の立ち位置（まん中からの横の距離）
  const rowZ = (i) => (1.5 - i) * ROW; // 行 0 が手前（カメラ側）
  const built = {}; for (const f of fighters) built[f.id] = build(f);
  const hwS = Math.max(0.5, ...Object.values(built).filter((u) => !u.look.big).map((u) => (Math.max(u.half, u.front, u.back) + 0.1) * u.sc));
  for (const side of ['a', 'e']) {
    const list = byside[side].slice().sort((p, q) => (p.look.big ? 1 : 0) - (q.look.big ? 1 : 0));
    const us = list.map((f) => built[f.id]);
    // ボスがいる時：ボスは奥の 2 行の所（すき間のすぐ外）に大きく（手前の手下をかくさない）。手下は手前の行から、3 体目からはボスの外側
    const big = us.find((u) => u.look.big), bh = big ? (Math.max(big.half, big.front, big.back) + 0.3) * big.sc : 0;
    const ROWS = [0, 1, 2, 3];
    let row = 0;
    list.forEach((f, i) => {
      const u = us[i];
      let x, z;
      if (u.look.big) { x = GAP0 + bh; z = (rowZ(2) + rowZ(3)) / 2; u.row = -1; }
      else { const r = ROWS[row++]; x = big && r >= 2 ? GAP0 + bh * 2 + hwS + 0.3 : colX(r); z = rowZ(r); u.row = r; }
      u.home = new V3(side === 'a' ? -x : x, 0, z); u.pos = u.home.clone();
      u.baseYaw = side === 'a' ? Math.PI / 2 - 0.5 : -Math.PI / 2 + 0.5; u.yaw = u.yawTo = u.baseYaw; // 真横より 30 度ほど手前（カメラ）へ向けて、顔と体の前を見せる
      if (f.look.big) u.hopY = 16; // ボスは入場（intro）で天井から落ちてくる
      if (f.off) { u.die = { k: 1 }; u.fade = 0; u.root.visible = false; u.shadow.visible = false; u.off = true; } // まだ呼ばれていない手下（ボスが呼ぶと魔法陣から出る）
      S.units[f.id] = u;
    });
  }
  function build(f) {
    const look = f.look; let obj, kind = look.kind, fwdX = false;
    if (kind === 'villager') {
      obj = makeCharacter(`skins/skin_${String(look.skin).padStart(3, '0')}.png`);
      obj.userData.oneHand = true; obj.userData.balance = 'down';
      if (look.gear) {
        dress(obj, look.gear); // 役職の服・帽子・武器（js/dungeon/gear.js）
        const P = obj.userData.parts;
        if (look.armor && Object.keys(look.armor).length) setArmor(obj, { ...((GEAR[look.gear] || {}).armor || {}), ...look.armor }); // 着ている防具（対戦の自分。sprites.js と同じ）
        if (look.tint) for (const t of [P.tool, P.bow]) if (t) t.traverse((o) => { if (o.isMesh && o.material && o.material.color) { const c = o.material.color, l = c.r * 0.3 + c.g * 0.55 + c.b * 0.15; if (l > 0.35) { o.material = o.material.clone(); o.material.color.set(look.tint).multiplyScalar(0.6 + l * 0.5); } } }); // 作った武器の色
      }
      else { if (look.tool) setTool(obj, look.tool); if (look.shield) setShield(obj, true); }
    } else if (kind === 'mob') { obj = makeMob(look.mob); thicken(obj); }
    else if (kind === 'boss3') { obj = makeBoss(look.boss); } // 正面は +z にそろえてある
    else { obj = makeFoe(look.foe); fwdX = true; kind = 'foe'; }
    const model = new THREE.Group(); model.add(obj); model.rotation.y = fwdX ? -Math.PI / 2 : 0;
    const lean = new THREE.Group(); lean.add(model);
    const root = new THREE.Group(); root.add(lean);
    scene.add(root);
    // 待つ形にしてから大きさを測る（前の端・うしろの厚み・背の高さ）
    const u = { id: f.id, side: f.side, kind, type: look.mob || look.foe || look.boss || look.gear || look.tool, look, obj, model, lean, root, sc: 1, mode: 'idle', phase: 0, swing: 'strike', react: null, die: null, hopY: 0, lift: 0, leanX: 0, push: 0, fade: 1, extra: 0, aim: 0, left: false, seed: Math.random() * 10 };
    pose(u, 0);
    root.updateMatrixWorld(true);
    const b0 = new THREE.Box3().setFromObject(lean), want = HEIGHT[u.type] || (kind === 'boss3' ? BOSS_H[look.boss] : 0);
    if (want) model.scale.setScalar(want / Math.max(0.1, b0.max.y)); // 模型ごと縮める（のけぞり・倒れる軸は足元のまま）
    u.sc = look.big ? 2 : 1; root.scale.setScalar(u.sc); // ボスはほかの敵の 2 倍
    root.updateMatrixWorld(true);
    const bb = new THREE.Box3().setFromObject(lean); bb.min.divideScalar(u.sc); bb.max.divideScalar(u.sc);
    u.h = bb.max.y; u.front = Math.max(0.3, bb.max.z); u.back = Math.max(0.15, -bb.min.z); u.half = Math.max(Math.abs(bb.min.x), bb.max.x, 0.3);
    u.bodyH = kind === 'villager' ? Math.min(u.h, 2.05) : u.h; // 胸の高さは帽子をのぞいた背で
    if (kind === 'villager') u.front = Math.min(u.front, 0.9); // 武器の先は体の前の端に入れない（すき間はほかで取る）
    if (look.big && kind !== 'boss3') addCrown(u, bb); // 新しい大ボスは王冠なし（それぞれの形を見せる）
    // 光る・消えるための材質（ほかの敵と共有しないよう写す）
    u.mats = [];
    obj.traverse((o) => {
      if (!o.isMesh) return;
      o.material = Array.isArray(o.material) ? o.material.map((m) => m.clone()) : o.material.clone();
      for (const m of [].concat(o.material)) u.mats.push({ m, col: m.color ? m.color.clone() : null, op: m.opacity, tr: m.transparent });
    });
    const sh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false }));
    sh.rotation.x = -Math.PI / 2; sh.position.y = 0.012; scene.add(sh); u.shadow = sh;
    return u;
  }
  function addCrown(u, bb) {
    const gold = new THREE.MeshLambertMaterial({ color: 0xf2c440, emissive: 0x3a2a00 }), gem = new THREE.MeshLambertMaterial({ color: 0xe0303a });
    const crown = new THREE.Group(), r = Math.min(bb.max.x - bb.min.x, bb.max.z - bb.min.z) * 0.22, s = r * 0.5;
    for (let i = 0; i < 8; i++) { const t = (i / 8) * Math.PI * 2; const b = new THREE.Mesh(new THREE.BoxGeometry(s, s * (i % 2 ? 1 : 1.8), s * 0.5), gold); b.position.set(Math.cos(t) * r, s * (i % 2 ? 0.5 : 0.9), Math.sin(t) * r); b.rotation.y = -t; crown.add(b); }
    const g = new THREE.Mesh(new THREE.BoxGeometry(s * 0.7, s * 0.7, s * 0.3), gem); g.position.set(0, s * 0.5, r + s * 0.2); crown.add(g);
    const c = bb.getCenter(new V3());
    crown.position.set(c.x, bb.max.y - s * 0.3, c.z);
    u.lean.add(crown);
    const F = u.obj.userData.foe; if (F && F.body) F.body.attach(crown); // 体といっしょにゆれる
  }

  // ---------- 1 コマごとの形 ----------
  function pose(u, t) {
    const P = u.obj.userData.parts;
    if (u.kind === 'villager') {
      u.obj.userData.block = u.mode === 'guard' ? 1 : 0;
      if (u.mode === 'walk') { animate(u.obj, 'walk', t); holdPose(u.obj, 'walk', 0); }
      else if (u.mode === 'swing') {
        const c = Math.min(0.999, u.phase);
        if (u.swing === 'chop') animate(u.obj, 'chop', c / 1.6);
        else if (u.swing === 'dig') animate(u.obj, 'dig', c / 1.3);
        else animate(u.obj, 'strike', t, c);
        if (u.left) {
          // 左手の短剣で振る：右腕の振りを左腕へ写して、右腕は前に構えたまま
          const r = P.rarm.rotation; P.larm.rotation.set(r.x, -r.y, -r.z); P.rarm.rotation.set(-0.5, 0, -0.1);
          if (P.tool2 && P.tool) P.tool2.rotation.x = P.tool.rotation.x; if (P.tool) P.tool.rotation.x = Math.PI / 2;
          P.body.rotation.y *= -1;
        }
      } else if (u.mode === 'spell' || u.mode === 'aim' || u.mode === 'play') {
        // 杖をかざす・弓を引く・リュートを弾く（aim 0..1）
        animate(u.obj, 'idle', t);
        holdPose(u.obj, 'idle', u.aim);
        if (u.mode === 'spell') { P.body.rotation.x = -0.06 * u.aim; P.head.rotation.x = -0.1 * u.aim; }
        if (u.mode === 'aim') { P.body.rotation.y = -0.4 * u.aim; P.head.rotation.y = 0.35 * u.aim; } // 弓は左手：左の肩を相手へ向け、顔は相手を見る
      } else if (u.mode === 'cast') {
        // さおを後ろへ振りかぶって（〜0.45）、前へしならせて振る（〜0.6）。さおの先が少し遅れてついてくる
        animate(u.obj, 'idle', t);
        const k = u.phase, back = k < 0.45 ? ease(k / 0.45) : Math.max(0, 1 - (k - 0.45) / 0.15), fwd = k < 0.45 ? 0 : k < 0.6 ? ease((k - 0.45) / 0.15) : 1 - ease(Math.min(1, (k - 0.6) / 0.4)) * 0.6;
        P.rarm.rotation.set(-0.6 - back * 2.2 - fwd * 0.6 + fwd * 0.4, 0, 0.25); P.larm.rotation.set(-0.5 - fwd * 0.3, 0, -0.2);
        if (P.tool) P.tool.rotation.x = Math.PI / 2 + 0.3 - back * 0.5 + (k > 0.45 && k < 0.7 ? Math.sin((k - 0.45) / 0.25 * Math.PI) * 0.45 : 0);
        P.body.rotation.x = -0.12 * back + 0.14 * fwd;
      } else if (u.mode === 'raise') {
        // 両手（片手）を上へ：回復・合図
        animate(u.obj, 'idle', t);
        const k = bell(u.phase), w = Math.sin(t * 14) * 0.12 * k;
        P.rarm.rotation.set(-2.7 * k + w, 0, 0.15 * k);
        if (!P.shield && !P.gshield && u.type !== 'torch') P.larm.rotation.set(-2.7 * k - w, 0, -0.15 * k);
        P.head.rotation.x = -0.25 * k;
      } else { animate(u.obj, 'idle', t); holdPose(u.obj, u.mode === 'guard' ? 'guard' : 'idle', 0); }
    } else if (u.kind === 'mob') {
      const k = u.phase;
      if (u.die) animateMob(u.obj, 'die', t, u.die.k);
      else if (u.mode === 'walk') animateMob(u.obj, 'walk', t);
      else if (u.mode === 'swing') animateMob(u.obj, u.type === 'skeleton' ? 'shoot' : 'punch', t, k);
      else {
        animateMob(u.obj, 'idle', t);
        const M = u.obj.userData.mob.parts;
        if (u.type === 'zombie') { M.legL.rotation.x *= 0.12; M.legR.rotation.x *= 0.12; M.body.position.y *= 0.2; M.body.rotation.z *= 0.5; }
        if (u.type === 'skeleton') { M.armL.rotation.x += Math.sin(t * 1.6 + u.seed) * 0.06; M.torso.position.y = 0.8 + Math.sin(t * 2.2 + u.seed) * 0.012; }
        if (u.type === 'spider') M.body.position.y = 0.235 + Math.abs(Math.sin(t * 2.4 + u.seed)) * 0.03;
      }
    } else if (u.kind === 'boss3') {
      u.obj.userData.bossm.anim(t, u.mode === 'swing' ? u.phase : null);
    } else {
      animateFoe(u.obj, t, u.mode === 'walk' ? 1 : u.mode === 'swing' ? 0.6 : 0.12);
      const F = u.obj.userData.foe;
      if (u.mode === 'idle' && F.body) F.body.position.y += Math.sin(t * 2 + u.seed) * 0.02; // 息づかい
    }
  }

  // ---------- 時間（speed 倍）と、ゆっくり進める小さな仕事 ----------
  const tween = (dur, fn) => new Promise((ok) => { fn(0); S.tw.push({ t0: S.time, dur: Math.max(0.001, dur), fn, ok }); });
  const wait = (dur) => tween(dur, () => {});
  const mark = (name) => { const D = window.DUNGEON; if (D && D.pauseAt && D.pauseAt.has(name)) { D.pauseAt.delete(name); S.paused = true; D.pausedAt = name; } };

  // 歩く：まず進む向きを向いてから歩く（クモははねる）。着いたら止まる
  async function walkTo(u, to, spd = 7.5) {
    // いつもまっすぐ（回り道しない）。止まる所は laneStop が、通り道に人がいない所を選んである
    const from = u.pos.clone(), d = Math.hypot(to.x - from.x, to.z - from.z);
    if (d < 0.05) return;
    u.yawTo = Math.atan2(to.x - from.x, to.z - from.z);
    await wait(0.1);
    u.mode = 'walk';
    const hops = Math.max(1, Math.round(d / 1.3));
    await tween(d / spd, (k) => { u.pos.lerpVectors(from, to, k); u.hopY = u.type === 'spider' ? Math.abs(Math.sin(k * Math.PI * hops)) * 0.5 : 0; });
    u.hopY = 0; u.mode = 'idle';
  }
  const faceTo = (u, v) => { u.yawTo = Math.atan2(v.pos.x - u.pos.x, v.pos.z - u.pos.z); };
  // 帰り：来た道をまっすぐもどる（進む向きを向いて歩く）→ 立ち位置にぴったり置き、元の向きへふり向く（ずれを残さない）
  async function goHome(u) {
    if (u.pos.distanceTo(u.home) > 0.05) await walkTo(u, u.home);
    u.pos.copy(u.home); u.hopY = 0;
    u.yawTo = u.baseYaw; await wait(0.15);
    u.yaw = u.yawTo = u.baseYaw;
  }
  // 手（道具の先）の位置
  function handPos(u, out = new V3()) {
    const P = u.obj.userData.parts;
    if (P && P.bow && P.lhand) return P.lhand.getWorldPosition(out); // 弓は左手（矢はここから飛ぶ）
    if (P && P.tool) { P.tool.updateMatrixWorld(true); return P.tool.localToWorld(out.set(0, 0, 0.5)); }
    if (P && P.hand) return P.hand.getWorldPosition(out);
    return out.set(u.pos.x + Math.sin(u.yaw) * u.front * u.sc, u.h * 0.6 * u.sc, u.pos.z + Math.cos(u.yaw) * u.front * u.sc);
  }
  const chest = (u) => new V3(u.pos.x, (u.bodyH || u.h) * u.sc * 0.55, u.pos.z);
  // 横 1 列の上で、どこまで進めるか。相手の前（体の前の端どうし＋すき間）まで。v なしなら、まん中のすき間の手前
  //   途中に人（味方の前の人・相手の前の手下）がいれば、その手前で止まり（通り抜けない）、斬撃を飛ばして届かせる（same=false）
  //   縦の列なので、相手の行（z）まで行く。相手の手前に、同じ行の近くに人（ボスの前の手下）がいれば、その手前で止まる
  function laneStop(u, v, gap = 0.8) {
    const dir = u.side === 'a' ? 1 : -1;
    if (!v) { // 相手なし（回転斬り・地ならし）：自分の行の上をまっすぐ前へ、まん中のすき間の手前まで
      let x = -dir * 0.6;
      for (const w of Object.values(S.units)) {
        if (w === u || (w.die && w.fade < 0.3)) continue;
        if (Math.abs(w.pos.z - u.home.z) > (Math.max(w.half, w.back, w.front) * w.sc + u.half * u.sc + 0.3)) continue;
        if ((w.pos.x - u.home.x) * dir <= 0) continue;
        const lim = w.pos.x - dir * (Math.max(w.half, w.front) * w.sc + u.front * u.sc + 0.4);
        if ((lim - x) * dir < 0) x = lim;
      }
      if ((x - u.home.x) * dir < 0) x = u.home.x;
      return { to: new V3(x, 0, u.home.z), same: false };
    }
    // 相手の正面すぐ手前まで、立ち位置からまっすぐ踏み込む。通り道や止まる所に人がいる時は、止まる所を相手のまわりで少しずつずらす
    const reach = u.front * u.sc + Math.max(v.front, v.half) * v.sc + gap;
    const rad = (w) => Math.max(w.half, w.front, w.back) * w.sc;
    const ur = Math.max(u.half, u.front) * u.sc;
    const free = (p) => {
      const dx = p.x - u.home.x, dz = p.z - u.home.z, L2 = dx * dx + dz * dz || 1;
      for (const w of Object.values(S.units)) {
        if (w === u || w === v || (w.die && w.fade < 0.3)) continue;
        const k = Math.max(0, Math.min(1, ((w.pos.x - u.home.x) * dx + (w.pos.z - u.home.z) * dz) / L2));
        if (Math.hypot(u.home.x + dx * k - w.pos.x, u.home.z + dz * k - w.pos.z) < rad(w) + ur + 0.15) return false;
      }
      return true;
    };
    const base = Math.atan2(u.home.z - v.pos.z, u.home.x - v.pos.x); // 相手から自分への向き
    for (const da of [0, 0.35, -0.35, 0.7, -0.7, 1.05, -1.05]) {
      const p = new V3(v.pos.x + Math.cos(base + da) * reach, 0, v.pos.z + Math.sin(base + da) * reach);
      if (free(p)) return { to: p, same: true };
    }
    // どこも通れない：まっすぐの道の上、最初の人の手前で止まり、斬撃を飛ばして届かせる
    const dx = v.pos.x - u.home.x, dz = v.pos.z - u.home.z, L = Math.hypot(dx, dz) || 1;
    let t = Math.max(0, L - reach);
    for (const w of Object.values(S.units)) {
      if (w === u || w === v || (w.die && w.fade < 0.3)) continue;
      const k = ((w.pos.x - u.home.x) * dx + (w.pos.z - u.home.z) * dz) / L;
      const off = Math.abs((w.pos.x - u.home.x) * dz - (w.pos.z - u.home.z) * dx) / L;
      if (k > 0 && off < rad(w) + ur + 0.15) t = Math.min(t, Math.max(0, k - rad(w) - ur - 0.3));
    }
    return { to: new V3(u.home.x + dx / L * t, 0, u.home.z + dz / L * t), same: false };
  }
  // 矢：まっすぐ相手へ。途中に人がいる時だけ手前へふくらませる
  const arrowFly = (from, to) => { const bz = bowZ(from, to); return (m, k) => { arrowAt(m, from, to, k, 0); m.position.y += Math.sin(k * Math.PI) * bz; }; };
  // 飛ぶ物の通り道（上から見た線）の近くに人がいる時は、その人の頭の上を越える山なりにする（体を突き抜けない）。返すのは上へのふくらみ
  function bowZ(from, to) {
    const dx = to.x - from.x, dz = to.z - from.z, L2 = dx * dx + dz * dz || 1;
    let up = 0;
    for (const w of Object.values(S.units)) {
      if (w.die && w.fade < 0.3) continue;
      const k = Math.max(0, Math.min(1, ((w.pos.x - from.x) * dx + (w.pos.z - from.z) * dz) / L2));
      if (k < 0.06 || k > 0.94) continue;
      const r = Math.max(w.half, w.front, w.back) * w.sc + 0.25, d = Math.hypot(from.x + dx * k - w.pos.x, from.z + dz * k - w.pos.z);
      if (d > r || Math.hypot(w.pos.x - from.x, w.pos.z - from.z) < r || Math.hypot(w.pos.x - to.x, w.pos.z - to.z) < r) continue; // 撃つ人・当たる人
      const lineY = from.y + (to.y - from.y) * k, need = (w.h * w.sc + 0.35 - lineY) / Math.max(0.2, Math.sin(k * Math.PI));
      up = Math.max(up, need);
    }
    return up;
  }
  // 斬撃：武器を振った所から、三日月の光が相手の胸へ飛ぶ（途中に人がいて歩いて届かない相手に）
  function slashTo(u, v, color) {
    const from = handPos(u), to = chest(v), bz = bowZ(from, to);
    const m = new THREE.Mesh(new THREE.TorusGeometry(0.55, 0.07, 4, 18, Math.PI * 0.9), boxMat(color, { opacity: 0.95, depthWrite: false, side: THREE.DoubleSide }));
    const yaw = Math.atan2(to.x - from.x, to.z - from.z);
    return fx(0.26, () => m, (o, k) => { o.position.lerpVectors(from, to, k); o.position.y += Math.sin(k * Math.PI) * bz; o.rotation.set(0, yaw + Math.PI / 2, Math.PI * 0.55); o.scale.setScalar(0.7 + k * 0.6); o.material.opacity = 0.95 * (k < 0.85 ? 1 : (1 - k) / 0.15); })
      .then(() => { burst(to, [color, 0xffffff], 8, 0.5, 0.35); });
  }
  // ぬしの地ならし：その場で高く跳んで、着地で床ぜんぶに衝撃波
  async function bossSlam(u, ts, fire) {
    u.yawTo = u.baseYaw;
    await tween(0.35, (k) => { u.leanX = 0.25 * ease(k); u.hopY = -0.15 * ease(k); }); // かがむ
    mark('swing');
    await tween(0.42, (k) => { u.hopY = Math.sin(k * Math.PI * 0.5) * 2.4; u.leanX = 0.25 - 0.55 * k; });
    await tween(0.16, (k) => { u.hopY = 2.4 * (1 - k * k); });
    u.hopY = 0; u.leanX = 0.15;
    S.shake = Math.max(S.shake, 0.75); S.freeze = Math.max(S.freeze, 0.08); sfx('rumble'); sfx('boom', 0.7);
    const at = new V3(u.pos.x, 0, u.pos.z);
    magicCircle(at, 2.4, 0xd0a070, 1.0);
    for (const t of ts) fissure(at, new V3(t.pos.x, 0, t.pos.z));
    shock(at, 11, 0xd8b88a, 0.7); wait(0.12).then(() => shock(at, 9, 0x9a7a5a, 0.6));
    burst(new V3(at.x, 0.1, at.z), [0x6b4a2a, 0x9a7a5a, 0xc8a878], 22, 2.2, 0.6, 1.6);
    await wait(0.22);
    for (const t of ts) burst(new V3(t.pos.x, 0.1, t.pos.z), [0x9a7a5a, 0xc8a878], 10, 0.8, 0.45, 1.2);
    fire();
    await tween(0.3, (k) => { u.leanX = 0.15 * (1 - k); });
  }
  // 予告の印：ねらわれた人の足元の赤い輪と、体の前の「！」
  let warnTex = null;
  function makeWarn(v) {
    if (!warnTex) {
      const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d');
      g.fillStyle = '#e8303a'; g.beginPath(); g.arc(32, 32, 28, 0, Math.PI * 2); g.fill(); g.lineWidth = 5; g.strokeStyle = '#fff'; g.stroke();
      g.fillStyle = '#fff'; g.fillRect(28, 13, 8, 25); g.fillRect(28, 43, 8, 8);
      warnTex = new THREE.CanvasTexture(c); warnTex.colorSpace = THREE.SRGBColorSpace;
    }
    const g = new THREE.Group();
    const r = new THREE.Mesh(new THREE.RingGeometry(0.75, 1, 40), boxMat(0xff3a3a, { depthWrite: false })); r.rotation.x = -Math.PI / 2; r.position.y = 0.03; g.add(r);
    const d = new THREE.Mesh(new THREE.CircleGeometry(0.75, 40), boxMat(0xff3a3a, { opacity: 0.25, depthWrite: false })); d.rotation.x = -Math.PI / 2; d.position.y = 0.025; g.add(d);
    // 「！」は体の前（胸の高さ）。頭の上は HP バーがあるので使わない
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: warnTex, depthTest: false })); s.scale.setScalar(0.75); s.position.set(0, v.h * v.sc * 0.5, 0.9); g.add(s);
    g.position.set(v.pos.x, 0, v.pos.z); g.userData = { r, d, s }; scene.add(g);
    const rs = Math.max(1, v.sc * Math.max(v.half, v.front) * 1.3); r.scale.setScalar(rs); d.scale.setScalar(rs);
    return g;
  }

  // ---------- 飾り（火花・光の粒・衝撃波・煙・とび道具） ----------
  function fx(dur, make, step) { const o = make(); scene.add(o); return tween(dur, (k) => step(o, k)).then(() => { scene.remove(o); }); }
  function burst(at, colors, n = 10, spread = 0.9, dur = 0.45, up = 0.6) {
    return fx(dur, () => { const g = new THREE.Group(); for (let i = 0; i < n; i++) { const m = cube(0.09 + (i % 3) * 0.03, boxMat(colors[i % colors.length])); m.userData.d = new V3(Math.cos(i * 2.4) * spread, up * (0.5 + (i % 4) * 0.25), Math.sin(i * 2.4) * spread * 0.6); g.add(m); } g.position.copy(at); return g; },
      (g, k) => g.children.forEach((m) => { const d = m.userData.d; m.position.set(d.x * k, d.y * k - 1.4 * k * k, d.z * k); m.material.opacity = 1 - k * k; m.rotation.set(k * 6, k * 4, 0); }));
  }
  function rise(at, colors, n = 12, dur = 0.8) {
    return fx(dur, () => { const g = new THREE.Group(); for (let i = 0; i < n; i++) { const m = cube(0.1, boxMat(colors[i % colors.length])); m.userData.o = [Math.cos(i * 2.1) * 0.5, Math.sin(i * 2.1) * 0.35, (i % 5) / 5]; g.add(m); } g.position.copy(at); return g; },
      (g, k) => g.children.forEach((m) => { const [x, z, d] = m.userData.o, q = Math.max(0, Math.min(1, (k - d * 0.4) / 0.6)); m.position.set(x * (1 - q * 0.3), q * 2.2, z); m.material.opacity = q > 0 ? 1 - q * q : 0; m.rotation.y = q * 5; }));
  }
  function shock(at, maxR = 4, color = 0xd8c8a0, dur = 0.5) {
    return fx(dur, () => { const g = new THREE.Group(); const r = new THREE.Mesh(new THREE.RingGeometry(0.8, 1, 48), boxMat(color, { depthWrite: false, side: THREE.DoubleSide })); r.rotation.x = -Math.PI / 2; g.add(r);
      for (let i = 0; i < 14; i++) { const m = cube(0.16, boxMat(i % 2 ? 0x8a8096 : 0xb8ae9a)); m.userData.a = (i / 14) * Math.PI * 2; g.add(m); } g.position.set(at.x, 0.03, at.z); return g; },
    (g, k) => { const R0 = 0.3 + maxR * ease(k); g.children[0].scale.setScalar(R0); g.children[0].material.opacity = 0.85 * (1 - k);
      g.children.slice(1).forEach((m) => { const a = m.userData.a; m.position.set(Math.cos(a) * R0, Math.sin(k * Math.PI) * 0.5, Math.sin(a) * R0 * 0.8); m.material.opacity = 1 - k; }); });
  }
  function smoke(at, scale = 1) {
    return fx(0.9, () => { const g = makeFoeSmoke(); g.scale.setScalar(scale); g.position.copy(at); return g; }, (g, k) => smokeAt(g, k));
  }
  // とび道具：from から to へ放物線（arc）で飛ばす。着いたら消す
  function shot(mesh, from, to, dur, arc = 1, spin = true) {
    const bz = bowZ(from, to);
    return fx(dur, () => mesh, (m, k) => { m.position.lerpVectors(from, to, k); m.position.y += Math.sin(k * Math.PI) * arc; m.position.y += Math.sin(k * Math.PI) * bz; if (spin) m.rotation.set(k * 9, k * 7, 0); });
  }
  function line(from, toFn, dur, color = 0xf2efe6) {
    const geo = new THREE.BufferGeometry().setFromPoints(Array.from({ length: 16 }, () => new V3()));
    const ln = new THREE.Line(geo, new THREE.LineBasicMaterial({ color }));
    const bz = bowZ(from(), toFn(1));
    return fx(dur, () => ln, (l, k) => { const a = from(), b = toFn(k), p = l.geometry.attributes.position; for (let i = 0; i < 16; i++) { const s = i / 15; p.setXYZ(i, a.x + (b.x - a.x) * s, a.y + (b.y - a.y) * s - Math.sin(s * Math.PI) * 0.25 + Math.sin(s * Math.PI) * bz, a.z + (b.z - a.z) * s); } p.needsUpdate = true; });
  }

  // ---------- 魔法の飾り（魔法陣・火の玉・火柱・雷・呪い・結界・音符） ----------
  // 魔法陣の絵：外の二重の輪のあいだに記号の帯、内の輪に六つの角の星、星の先に小さな輪、まん中に輪と点。白で描いて、色は材質で付ける
  let circTex = null;
  function circleTex() {
    if (circTex) return circTex;
    const N = 256, c = document.createElement('canvas'); c.width = c.height = N; const g = c.getContext('2d');
    g.translate(N / 2, N / 2); g.strokeStyle = '#fff'; g.fillStyle = '#fff'; g.lineCap = 'round'; g.lineJoin = 'round';
    const ring = (r, w) => { g.lineWidth = w; g.beginPath(); g.arc(0, 0, r, 0, Math.PI * 2); g.stroke(); };
    ring(123, 5); ring(111, 2.5); ring(84, 3.5); ring(77, 1.5); ring(36, 2.5); ring(14, 2);
    // 記号の帯：縦の線に枝・かぎ・小さな輪などを組み合わせた、読めない記号を 22 こ
    let s = 7; const rnd = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
    const strokes = [[[0, -8, 0, 8]], [[-5, -8, 0, -2], [5, -8, 0, -2]], [[0, -2, 5, 4]], [[-5, 2, 0, 8]], [[0, -8, 5, -4], [5, -4, 0, 0]], [[-5, 0, 5, 0]], [[-4, -6, 4, 6]]];
    for (let i = 0; i < 22; i++) {
      g.save(); g.rotate((i / 22) * Math.PI * 2); g.translate(0, -97); g.lineWidth = 2.6; g.beginPath();
      const parts = [strokes[0]].concat([strokes[1 + Math.floor(rnd() * 6)], strokes[1 + Math.floor(rnd() * 6)]]);
      for (const p of parts) for (const [a, b, x, y] of p) { g.moveTo(a, b); g.lineTo(x, y); }
      g.stroke();
      if (rnd() < 0.4) { g.beginPath(); g.arc(rnd() < 0.5 ? -4 : 4, -6, 2.2, 0, Math.PI * 2); g.stroke(); }
      g.restore();
    }
    // 六つの角の星（三角を 2 つ重ねる）と、角の小さな輪
    g.lineWidth = 3;
    for (const off of [0, Math.PI / 3]) { g.beginPath(); for (let i = 0; i <= 3; i++) { const a = off + (i / 3) * Math.PI * 2 - Math.PI / 2; g[i ? 'lineTo' : 'moveTo'](Math.cos(a) * 77, Math.sin(a) * 77); } g.stroke(); }
    for (let i = 0; i < 6; i++) { const a = (i / 6) * Math.PI * 2 - Math.PI / 2; g.beginPath(); g.arc(Math.cos(a) * 77, Math.sin(a) * 77, 7, 0, Math.PI * 2); g.fillStyle = '#000'; g.fill(); g.stroke(); g.fillStyle = '#fff'; }
    for (let i = 0; i < 12; i++) { const a = (i / 12) * Math.PI * 2; g.beginPath(); g.arc(Math.cos(a) * 25, Math.sin(a) * 25, 2, 0, Math.PI * 2); g.fill(); }
    circTex = new THREE.CanvasTexture(c); circTex.colorSpace = THREE.SRGBColorSpace;
    return circTex;
  }
  const glow = (c, op = 1) => boxMat(c, { opacity: op, depthWrite: false, blending: THREE.AdditiveBlending });
  // 床の魔法陣：ふわっと広がって回り、消える。r は半径（m）
  function magicCircle(at, r, color, dur = 1.2, y = 0.04) {
    if (plain) return Promise.resolve(); // 対戦（plain）は魔法陣なし
    return fx(dur, () => { const m = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.MeshBasicMaterial({ map: circleTex(), color, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending })); m.rotation.x = -Math.PI / 2; m.position.set(at.x, y, at.z); return m; },
      (m, k) => { const a = Math.min(1, k / 0.2), b = k > 0.75 ? (1 - k) / 0.25 : 1; m.scale.setScalar(r * (0.4 + 0.6 * ease(a))); m.rotation.z = k * 2.2; m.material.opacity = a * b; });
  }
  function fireball(from, to, dur = 0.38) {
    const g = new THREE.Group();
    g.add(cube(0.2, glow(0xfff0a0))); const sh = cube(0.34, glow(0xff7a2a, 0.75)); g.add(sh);
    const bz = bowZ(from, to);
    const p = fx(dur, () => g, (o, k) => { o.position.lerpVectors(from, to, k); o.position.y += Math.sin(k * Math.PI) * 0.4; o.position.y += Math.sin(k * Math.PI) * bz; sh.rotation.set(k * 9, k * 7, 0); });
    for (let i = 0; i < 5; i++) wait(dur * i / 5).then(() => burst(g.position.clone(), [0xff9a3a, 0xffd27a, 0xe8303a], 3, 0.15, 0.3, 0.2));
    return p.then(() => { burst(to, [0xff9a3a, 0xffd27a, 0xe8303a, 0xffffff], 14, 0.9, 0.45, 0.9); shock(new V3(to.x, 0, to.z), 1.4, 0xff9a3a, 0.35); });
  }
  // 火柱：魔法陣の上に、火の粒がうずを巻いて上がる
  function firePillar(t) {
    const at = t.pos.clone(), cols = [0xe8303a, 0xff7a2a, 0xffb03a, 0xfff0a0];
    magicCircle(at, 1.1 * t.sc, 0xff7a2a, 1.0);
    return wait(0.25).then(() => fx(0.85, () => { const g = new THREE.Group(); for (let i = 0; i < 26; i++) { const m = cube(0.16 + (i % 3) * 0.05, glow(cols[i % 4], 0.9)); m.userData.a = i * 2.4; m.userData.p = (i % 7) / 7; g.add(m); } g.position.set(at.x, 0, at.z); return g; },
      (g, k) => g.children.forEach((m) => { const q = (m.userData.p + k * 1.6) % 1, a = m.userData.a + k * 9, rr = (0.45 - q * 0.25) * t.sc; m.position.set(Math.cos(a) * rr, q * 2.6 * t.sc * Math.min(1, k * 3), Math.sin(a) * rr); m.scale.setScalar(1 - q * 0.6); m.material.opacity = 0.9 * (1 - q) * (k > 0.8 ? (1 - k) / 0.2 : 1); })));
  }
  // 雷：天井から折れ曲がった光の筋が落ちる（白と黄色の箱をつなぐ）
  function bolt(t, n = 0) {
    const to = new V3(t.pos.x, 0.1, t.pos.z), top = new V3(t.pos.x + 0.6 - n * 0.5, 11, t.pos.z - 0.8);
    const pts = []; for (let i = 0; i <= 9; i++) { const k = i / 9, p = top.clone().lerp(to, k); if (i && i < 9) { p.x += Math.sin(i * 7.3 + t.seed + n * 2.1) * 0.45; p.z += Math.cos(i * 5.1 + n) * 0.25; } pts.push(p); }
    const light = new THREE.PointLight(0xfff2a0, 0, 0, 2); light.position.set(t.pos.x, 2, t.pos.z + 1);
    magicCircle(new V3(t.pos.x, 0, t.pos.z), 0.9 * t.sc, 0xffe27a, 0.7);
    return fx(0.42, () => { const g = new THREE.Group(); for (let i = 0; i < 9; i++) { const a = pts[i], b = pts[i + 1], len = a.distanceTo(b); for (const [w, c] of [[0.16, 0xffe27a], [0.07, 0xffffff]]) { const m = new THREE.Mesh(new THREE.BoxGeometry(w, len, w), glow(c)); m.position.copy(a).lerp(b, 0.5); m.quaternion.setFromUnitVectors(new V3(0, 1, 0), b.clone().sub(a).normalize()); g.add(m); } } g.add(light); return g; },
      (g, k) => { const f = k < 0.5 ? (Math.floor(k * 20) % 2 ? 1 : 0.45) : 1 - (k - 0.5) / 0.5; g.children.forEach((m) => { if (m.material) m.material.opacity = f; }); light.intensity = 60 * f; })
      .then(() => burst(chest(t), [0xffe27a, 0xffffff, 0x9fd8ff], 10, 0.8, 0.35, 0.8));
  }
  // 呪い：紫の魔法陣と、足元から上がる黒い霧の粒
  function hexOn(t) {
    magicCircle(t.pos.clone(), 0.95 * t.sc, 0xb070ff, 1.1);
    return wait(0.2).then(() => rise(t.pos.clone(), [0x5a2a8a, 0xb070ff, 0x1a0f24], 14, 0.8));
  }
  function orb(from, to, cols, dur = 0.42, curve = 0.6) {
    const g = new THREE.Group(); g.add(cube(0.17, glow(cols[0]))); const sh = cube(0.3, glow(cols[1], 0.6)); g.add(sh);
    const bz = bowZ(from, to);
    return fx(dur, () => g, (o, k) => { o.position.lerpVectors(from, to, k); o.position.y += Math.sin(k * Math.PI) * curve; o.position.z += Math.sin(k * Math.PI * 2) * 0.2; o.position.y += Math.sin(k * Math.PI) * bz; sh.rotation.set(k * 8, k * 6, 0); })
      .then(() => burst(to, cols.concat([0xffffff]), 10, 0.6, 0.4, 0.7));
  }
  // 結界：光の半球が仲間を包む
  function dome(t, color = 0xffd27a) {
    magicCircle(t.pos.clone(), 0.9 * t.sc, color, 1.0);
    return fx(0.9, () => { const m = new THREE.Mesh(new THREE.SphereGeometry(1, 18, 9, 0, Math.PI * 2, 0, Math.PI / 2), new THREE.MeshBasicMaterial({ color, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide })); m.position.set(t.pos.x, 0, t.pos.z); return m; },
      (m, k) => { m.scale.set(1.05 * t.sc, (t.bodyH || t.h) * 0.62 * t.sc * ease(Math.min(1, k * 2.5)), 1.05 * t.sc); m.material.opacity = 0.32 * (k > 0.7 ? (1 - k) / 0.3 : 1); });
  }
  // 氷の槍：相手の足元に青い魔法陣、上の斜めから氷の槍（先のとがった水色の箱）が刺さり、白い霜が散る
  function iceSpear(t) {
    const at = t.pos.clone();
    magicCircle(at, 0.95 * t.sc, 0x9fe0ff, 1.0);
    const to = chest(t), from = to.clone().add(new V3(-1.4, 4.5, 0.6)), dir = to.clone().sub(from).normalize();
    return wait(0.18).then(() => fx(0.22, () => { const g = new THREE.Group(); g.add(new THREE.Mesh(new THREE.BoxGeometry(0.16, 1.1, 0.16), glow(0xbfefff, 0.95))); const tip = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.3, 0.1), glow(0xffffff)); tip.position.y = -0.68; g.add(tip); g.add(new THREE.Mesh(new THREE.BoxGeometry(0.3, 1.2, 0.3), glow(0x4aa8ff, 0.35))); g.quaternion.setFromUnitVectors(new V3(0, -1, 0), dir); return g; },
      (g, k) => { g.position.lerpVectors(from, to, ease(k)); }))
      .then(() => { burst(to, [0xffffff, 0xbfefff, 0x6ac0ff], 12, 0.7, 0.45, 0.6); shock(new V3(at.x, 0, at.z), 1.3, 0xbfefff, 0.4); });
  }
  // メテオ：敵の上の空に赤い魔法陣が開き、燃える岩が落ちてくる。着地で大きくゆれて、敵ぜんぶに火の粉
  async function meteorFx(go) {
    if (!go.length) return;
    const c = go.reduce((s, t) => s.add(t.pos), new V3()).divideScalar(go.length);
    const sky = new V3(c.x - 1.5, 8, c.z - 1);
    if (!plain) fx(1.4, () => { const m = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.MeshBasicMaterial({ map: circleTex(), color: 0xff7a2a, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide })); m.rotation.x = Math.PI / 2; m.position.copy(sky); return m; },
      (m, k) => { const a = Math.min(1, k / 0.2), b = k > 0.75 ? (1 - k) / 0.25 : 1; m.scale.setScalar(2.4 * (0.4 + 0.6 * ease(a))); m.rotation.z = k * 2; m.material.opacity = a * b; });
    await wait(0.35);
    const to = new V3(c.x, 0.4, c.z);
    const rock = new THREE.Group(), cols = [0x5a3a2a, 0x7a4a2a, 0x3a2a20];
    for (let i = 0; i < 9; i++) { const m = cube(0.5, new THREE.MeshLambertMaterial({ color: cols[i % 3], emissive: 0x401000 })); m.position.set(((i % 3) - 1) * 0.32, (Math.floor(i / 3) - 1) * 0.32, ((i * 5) % 3 - 1) * 0.2); rock.add(m); }
    rock.add(cube(1.3, glow(0xff7a2a, 0.45)));
    for (let i = 0; i < 6; i++) wait(i * 0.07).then(() => burst(rock.position.clone(), [0xff9a3a, 0xffd27a, 0xe8303a], 4, 0.25, 0.35, 0.4));
    await fx(0.45, () => rock, (g, k) => { g.position.lerpVectors(sky, to, k * k); g.rotation.set(k * 5, k * 3, 0); });
    S.shake = Math.max(S.shake, 0.7); S.freeze = Math.max(S.freeze, 0.06);
    shock(new V3(c.x, 0, c.z), 6, 0xff9a3a, 0.6); wait(0.1).then(() => shock(new V3(c.x, 0, c.z), 4.5, 0xffd27a, 0.5));
    burst(new V3(c.x, 0.3, c.z), [0xff9a3a, 0xffd27a, 0xe8303a, 0x5a3a2a], 26, 2.2, 0.6, 1.8);
    for (const t of go) burst(chest(t), [0xff9a3a, 0xffd27a, 0xffffff], 10, 0.6, 0.4, 0.8);
    await wait(0.12);
  }
  // 聖なる十字：足元に金の魔法陣、上から光の十字（縦と横の光る箱）が降りて、光って消える
  function holyCross(t) {
    magicCircle(t.pos.clone(), 0.95 * t.sc, 0xffe8a0, 1.1);
    const top = (t.bodyH || t.h) * t.sc;
    return wait(0.15).then(() => fx(0.6, () => { const g = new THREE.Group(); g.add(new THREE.Mesh(new THREE.BoxGeometry(0.22, top * 1.1, 0.22), glow(0xfff6c0))); const h = new THREE.Mesh(new THREE.BoxGeometry(top * 0.6, 0.22, 0.22), glow(0xfff6c0)); h.position.y = top * 0.18; g.add(h); g.add(new THREE.Mesh(new THREE.BoxGeometry(0.5, top * 1.2, 0.5), glow(0xffd27a, 0.3))); return g; },
      (g, k) => { g.position.set(t.pos.x, top * 0.55 + (1 - ease(Math.min(1, k * 2.5))) * 3, t.pos.z + 0.35); const f = k < 0.6 ? 1 : (1 - k) / 0.4; g.children.forEach((m) => { m.material.opacity = f * (m === g.children[2] ? 0.3 : 1); }); g.scale.setScalar(1 + (k > 0.4 ? (k - 0.4) * 0.3 : 0)); }))
      .then(() => burst(chest(t), [0xffffff, 0xfff0a0, 0xffd27a], 14, 0.8, 0.45, 0.9));
  }
  // 音符：小さな絵（♪）を飛ばす
  let noteTex = null;
  function noteSprite(color) {
    if (!noteTex) {
      const c = document.createElement('canvas'); c.width = c.height = 32; const g = c.getContext('2d'); g.fillStyle = '#fff';
      g.save(); g.translate(11, 24); g.rotate(-0.4); g.beginPath(); g.ellipse(0, 0, 6, 4.4, 0, 0, Math.PI * 2); g.fill(); g.restore();
      g.fillRect(15, 5, 3, 19); g.beginPath(); g.moveTo(18, 5); g.quadraticCurveTo(27, 9, 24, 17); g.quadraticCurveTo(24, 11, 18, 11); g.fill();
      noteTex = new THREE.CanvasTexture(c); noteTex.colorSpace = THREE.SRGBColorSpace;
    }
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: noteTex, color, transparent: true, depthWrite: false })); s.scale.setScalar(0.42); return s;
  }
  function noteTo(from, to, color, dur = 0.5) {
    const bz = bowZ(from, to);
    return fx(dur, () => noteSprite(color), (s, k) => { s.position.lerpVectors(from, to, k); s.position.y += Math.sin(k * Math.PI) * bz; s.position.y += Math.sin(k * Math.PI) * 0.5 + Math.sin(k * Math.PI * 4) * 0.08; s.material.opacity = k > 0.85 ? (1 - k) / 0.15 : 1; });
  }
  function notesUp(t, color) {
    return Promise.all([0, 1, 2, 3].map((i) => wait(i * 0.08).then(() => fx(0.7, () => noteSprite(color), (s, k) => { const a = i * 1.6 + k * 3; s.position.set(t.pos.x + Math.cos(a) * 0.5 * t.sc, 0.4 + k * 1.9 * t.sc, t.pos.z + Math.sin(a) * 0.4); s.material.opacity = 1 - k * k; }))));
  }
  // つなぐ光の線（かばう）
  function beam(a, b, color, dur = 0.6) {
    return fx(dur, () => new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.08, 1), glow(color)), (m, k) => { const p = a(), q = b(); m.position.copy(p).lerp(q, 0.5); m.lookAt(q); m.scale.z = p.distanceTo(q) * Math.min(1, k * 3); m.material.opacity = k > 0.7 ? (1 - k) / 0.3 : 1; });
  }
  // 杖の先（宝石の所）
  function tipPos(u) {
    const P = u.obj.userData.parts;
    if (P && P.tool && P.tool.userData.orbY) { P.tool.updateMatrixWorld(true); return P.tool.localToWorld(new V3(P.tool.userData.orbX || 0, P.tool.userData.orbY, 0)); }
    return handPos(u);
  }
  // 杖をかざして（aim を上げて）、足元に魔法陣を出す
  async function raiseCast(u, color, dur = 0.45) {
    u.mode = 'spell';
    magicCircle(u.pos.clone(), 1.0, color, dur + 0.9); sfx('cast', 0.8); // 魔法陣が開く小さなきらめき
    await tween(dur, (k) => { u.aim = ease(k); });
  }
  async function lowerCast(u) { await tween(0.22, (k) => { u.aim = 1 - ease(k); }); u.aim = 0; u.mode = 'idle'; }

  // ---------- 技の飾り（剣・盾・弓・回復・呪い・強化・敵の技）。どれも魔法陣と、立体の光の粒・箱で作る ----------
  // 立てた魔法陣：yaw の向きに面を向けて開き、回って消える（弓の前・大砲の前）
  function vCircle(at, yaw, r, color, dur = 0.8) {
    if (plain) return Promise.resolve();
    return fx(dur, () => { const m = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.MeshBasicMaterial({ map: circleTex(), color, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide })); m.position.copy(at); m.rotation.set(0, yaw, 0); return m; },
      (m, k) => { const a = Math.min(1, k / 0.2), b = k > 0.7 ? (1 - k) / 0.3 : 1; m.scale.setScalar(r * (0.3 + 0.7 * ease(a))); m.rotation.z = k * 3; m.material.opacity = a * b; });
  }
  // 空の魔法陣：敵（仲間）の上に下向きで開く（矢の雨・癒しの雨）
  function skyCircle(c, r, color, y = 6.5, dur = 1.2) {
    if (plain) return Promise.resolve();
    return fx(dur, () => { const m = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.MeshBasicMaterial({ map: circleTex(), color, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide })); m.rotation.x = Math.PI / 2; m.position.set(c.x, y, c.z); return m; },
      (m, k) => { const a = Math.min(1, k / 0.2), b = k > 0.75 ? (1 - k) / 0.25 : 1; m.scale.setScalar(r * (0.4 + 0.6 * ease(a))); m.rotation.z = -k * 2; m.material.opacity = a * b; });
  }
  const center = (list) => list.reduce((a, t) => a.add(t.pos), new V3()).divideScalar(Math.max(1, list.length));
  // 走った後に残る光の筋（突進斬り）：体の横に縦の光の棒を 3 本、後ろへ残して消す
  function trail(u, color, dur) {
    let last = -1;
    return tween(dur, (k) => {
      const t = k * dur; if (t - last < 0.035) return; last = t;
      const h = (u.bodyH || u.h) * u.sc, yaw = u.yaw, x = u.pos.x, z = u.pos.z;
      fx(0.32, () => { const g = new THREE.Group(); for (let i = 0; i < 3; i++) { const m = new THREE.Mesh(new THREE.BoxGeometry(0.07, h * (0.8 - Math.abs(i - 1) * 0.25), 0.07), glow(color, 0.7)); m.position.set((i - 1) * 0.22, h * 0.48, 0); g.add(m); } g.position.set(x, 0, z); g.rotation.y = yaw; return g; },
        (g, q) => g.children.forEach((m) => { m.material.opacity = 0.7 * (1 - q); m.scale.y = 1 - q * 0.5; }));
    });
  }
  // 天から降りる光の柱（聖剣）：足元の金の魔法陣の上に、光の柱が上から伸びて消える。芯は白、外はうすい金
  function lightPillar(t, color = 0xffe8a0, dur = 0.75) {
    const at = t.pos.clone(), w = Math.max(0.6, Math.max(t.half, t.front) * t.sc * 1.2), H = 9;
    magicCircle(at, w * 1.3, color, dur + 0.4);
    return fx(dur, () => { const g = new THREE.Group(); g.add(new THREE.Mesh(new THREE.BoxGeometry(w * 0.35, H, w * 0.35), glow(0xffffff, 0.9))); g.add(new THREE.Mesh(new THREE.BoxGeometry(w, H, w), glow(color, 0.35))); g.position.set(at.x, H / 2, at.z); return g; },
      (g, k) => { const grow = ease(Math.min(1, k * 3)); g.scale.set(1 - k * 0.5, grow, 1 - k * 0.5); g.position.y = H - grow * H / 2; const f = k < 0.6 ? 1 : (1 - k) / 0.4; g.children[0].material.opacity = 0.9 * f; g.children[1].material.opacity = 0.35 * f; })
      .then(() => burst(chest(t), [0xffffff, 0xfff0a0, color], 12, 0.8, 0.45, 1));
  }
  // 地割れ：from から to へ、地面から岩がつぎつぎ突き出て、引っこむ（大地割り・地ならし）
  function fissure(from, to, cols = [0x7a6a5a, 0x9a8a72, 0x5a4a3e]) {
    const n = Math.max(4, Math.round(from.distanceTo(to) / 0.7));
    // 人の体のある所には岩を出さない（めり込まない）。地割れの先は相手の足元の手前で止まる
    const inBody = (p) => Object.values(S.units).some((w) => !(w.die && w.fade < 0.3) && Math.hypot(p.x - w.pos.x, p.z - w.pos.z) < Math.max(w.half, w.front, w.back) * w.sc + 0.35);
    return Promise.all(Array.from({ length: n }, (_, i) => wait(i * 0.03).then(() => {
      const p = from.clone().lerp(to, (i + 1) / n);
      if (inBody(p)) return null;
      return fx(0.65, () => { const g = new THREE.Group(); for (let j = 0; j < 3; j++) { const m = new THREE.Mesh(new THREE.BoxGeometry(0.3 - j * 0.06, 0.55 + j * 0.15, 0.3 - j * 0.05), new THREE.MeshLambertMaterial({ color: cols[j % 3], transparent: true })); m.position.set((j - 1) * 0.22, 0, j % 2 ? 0.16 : -0.12); m.rotation.set(0.3 * (j - 1), j, 0.25); g.add(m); } g.position.set(p.x, 0, p.z); return g; },
        (g, k) => { const up = k < 0.25 ? ease(k / 0.25) : k > 0.7 ? 1 - (k - 0.7) / 0.3 : 1; g.children.forEach((m, j) => { m.position.y = -0.45 + up * (0.45 + j * 0.08); m.material.opacity = k > 0.7 ? 1 - (k - 0.7) / 0.3 : 1; }); });
    })));
  }
  // くさり（金縛り）：輪をつないだくさりが 2 段、体のまわりを回りながら締まる
  function chains(t, color = 0xe0d4ff) {
    const h = (t.bodyH || t.h) * t.sc, R = Math.max(t.half, t.front) * t.sc + 0.25;
    const ls = Math.max(1, t.sc * 0.8), nL = Math.max(12, Math.round(R * 2 * Math.PI / (0.2 * ls))); // 輪の大きさは体に合わせる（ボスは大きな輪を多く）
    return fx(1.0, () => { const g = new THREE.Group(); for (let r = 0; r < 2; r++) for (let i = 0; i < nL; i++) { const m = new THREE.Mesh(new THREE.TorusGeometry(0.12 * ls, 0.045 * ls, 6, 12), new THREE.MeshLambertMaterial({ color, emissive: 0x6a3aa8, transparent: true })); m.userData = { a: (i / nL) * Math.PI * 2, r, i }; g.add(m); } g.position.set(t.pos.x, 0, t.pos.z); return g; },
      (g, k) => g.children.forEach((m) => { const { a, r, i } = m.userData, q = ease(Math.min(1, k * 2)), rr = R * (1.8 - 0.8 * q), aa = a + (r ? -1 : 1) * k * 2; m.position.set(Math.cos(aa) * rr, h * (0.3 + r * 0.32), Math.sin(aa) * rr); m.rotation.set(i % 2 ? Math.PI / 2 : 0, -aa, 0); m.material.opacity = k > 0.8 ? (1 - k) / 0.2 : 1; }));
  }
  // よろいのかけら（鎧くだき）：胸から金属の板がはじけ飛ぶ
  function shards(t) {
    const c = chest(t);
    burst(c, [0xffffff, 0xd8c8ff, 0xb070ff], 12, 0.8, 0.35, 0.6); // ひびの光
    return fx(0.7, () => { const g = new THREE.Group(); for (let i = 0; i < 10; i++) { const m = new THREE.Mesh(new THREE.BoxGeometry(0.34 * t.sc, 0.24 * t.sc, 0.07), new THREE.MeshLambertMaterial({ color: i % 2 ? 0xc8d0e0 : 0x8a94a8, emissive: 0x3a4258, transparent: true })); m.userData.d = new V3(Math.cos(i * 2.4) * 1.3, 0.6 + (i % 3) * 0.35, Math.sin(i * 2.4) * 0.9); g.add(m); } g.position.copy(c); return g; },
      (g, k) => g.children.forEach((m) => { const d = m.userData.d; m.position.set(d.x * k, d.y * k - 2.2 * k * k, d.z * k); m.rotation.set(k * 8, k * 5, k * 3); m.material.opacity = 1 - k * k; }));
  }
  // 力を吸う（弱化の呪い）：相手の胸から、赤と紫の光の粒が自分の杖へ流れる
  function drain(t, u, cols) {
    const a = chest(t), b = tipPos(u);
    return Promise.all(Array.from({ length: 9 }, (_, i) => wait(i * 0.05).then(() => fx(0.5, () => cube(0.13, glow(cols[i % cols.length])), (m, k) => { m.position.lerpVectors(a, b, ease(k)); m.position.y += Math.sin(k * Math.PI) * (0.6 + (i % 3) * 0.2); m.position.z += Math.sin(k * Math.PI) * ((i % 2) - 0.5) * 0.8; m.material.opacity = 1 - k * 0.6; m.rotation.set(k * 6, k * 4, 0); }))));
  }
  // うず（鈍足の呪いは下へ沈む・祝福は上へ上がる）：体のまわりを粒がらせんに回る
  function swirl(t, cols, down = true, dur = 0.9) {
    const h = (t.bodyH || t.h) * t.sc, R = Math.max(t.half, t.front) * t.sc + 0.2;
    return fx(dur, () => { const g = new THREE.Group(); for (let i = 0; i < 18; i++) { const m = cube(0.12, glow(cols[i % cols.length], 0.9)); m.userData.o = i / 18; g.add(m); } g.position.set(t.pos.x, 0, t.pos.z); return g; },
      (g, k) => g.children.forEach((m) => { const o = m.userData.o, q = (o + k) % 1, a = o * Math.PI * 4 + k * 8, y = down ? h * (1 - q) : h * q; m.position.set(Math.cos(a) * R, y, Math.sin(a) * R * 0.8); m.material.opacity = 0.9 * (1 - Math.abs(q - 0.5) * 2) * (k > 0.8 ? (1 - k) / 0.2 : 1); }));
  }
  // 頭のまわりを回る星（気絶）
  function stars(t, dur = 1.0) {
    const h = t.h * t.sc + 0.15, R = Math.max(0.35, t.half * t.sc);
    return fx(dur, () => { const g = new THREE.Group(); for (let i = 0; i < 5; i++) { const m = cube(0.13, glow(i % 2 ? 0xffe27a : 0xffffff)); m.userData.a = (i / 5) * Math.PI * 2; g.add(m); } g.position.set(t.pos.x, h, t.pos.z); return g; },
      (g, k) => g.children.forEach((m) => { const a = m.userData.a + k * 9; m.position.set(Math.cos(a) * R, Math.sin(a * 2) * 0.06, Math.sin(a) * R * 0.7); m.rotation.set(k * 6, k * 6, 0); m.material.opacity = k > 0.8 ? (1 - k) / 0.2 : 1; }));
  }
  // 上からふる光のしずく（癒しの雨・毒のしずく）
  function drops(t, color, n = 10) {
    const h = (t.bodyH || t.h) * t.sc;
    return Promise.all(Array.from({ length: n }, (_, i) => wait(i * 0.05).then(() => fx(0.4, () => new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.26, 0.06), glow(color, 0.9)),
      (m, k) => { m.position.set(t.pos.x + Math.cos(i * 2.4) * 0.5 * t.sc, h + 2.2 - k * (h + 2.1), t.pos.z + Math.sin(i * 2.4) * 0.35); m.material.opacity = 0.9 * (1 - k * 0.5); }))));
  }

  // ---------- 技の動き ----------
  // impact(i)：i 回目の当たりの時に呼ぶ（i なしは残りぜんぶ）。HP を減らす・数字を出すのは app.js。hits：何回当てるか
  async function perform(id, skill, targetIds, impact, hits = 1) {
    const u = S.units[id]; if (!u) { impact(); return; }
    const ts = targetIds.map((t) => S.units[t]).filter(Boolean);
    const v = ts.find((x) => x.side !== u.side) || ts[0];
    const foesT = ts.filter((x) => x.side !== u.side), mates = ts.filter((x) => x.side === u.side);
    const kind = ANIM[skill] || (SKILLS[skill] && ANIM[SKILLS[skill].like]) || 'melee'; // 20 の技：見た目は like の技を借りる
    let hit = false; const fire = () => { if (!hit) { hit = true; impact(); mark('impact'); } };
    const part = (i) => { if (!hit) { impact(i); if (i === 0) mark('impact'); } };
    if ((kind === 'combo' || kind === 'dual') && v && v !== u) {
      // 戦士の連続斬り・盗賊の二刀：相手の前（ちがう行なら手前）まで歩いて、速く何度も振る。盗賊は右と左の短剣を交互に
      const L = laneStop(u, v, 0.75);
      await walkTo(u, L.to, kind === 'dual' ? 9 : 7.5);
      faceTo(u, v); await wait(0.06);
      mark('approach');
      u.mode = 'swing'; u.swing = 'strike';
      const n = Math.max(1, hits), W = SWING.strike;
      for (let i = 0; i < n; i++) {
        u.left = kind === 'dual' && i % 2 === 1;
        const dur = (kind === 'dual' ? 0.34 : 0.4);
        await tween(dur * W.H, (k) => { u.phase = k * W.H; });
        if (i === 0) mark('swing');
        if (!L.same) await slashTo(u, v, kind === 'dual' ? 0xd8e8ff : 0xffe08a);
        part(i);
        if (L.same) burst(handPos(u), kind === 'dual' ? [0xffffff, 0xe8303a] : [0xffe08a, 0xffffff], 6, 0.5, 0.3);
        await tween(dur * (1 - W.H) * 0.6, (k) => { u.phase = W.H + k * (1 - W.H); });
      }
      u.left = false; u.mode = 'idle';
      fire();
      await goHome(u);
    } else if (kind === 'bash' && v && v !== u) {
      // 騎士の盾うち：盾を前に構えて体ごとぶつかる（かーんと鳴って、相手の足元に青い魔法陣）
      const L = laneStop(u, v, 0.7); sfx('swish', 0.6);
      await walkTo(u, L.to, 7);
      faceTo(u, v); await wait(0.06); mark('approach');
      u.mode = 'guard';
      await tween(0.22, (k) => { u.push = -0.25 * ease(k); u.leanX = -0.1 * k; });
      mark('swing');
      await tween(0.12, (k) => { u.push = -0.25 + 0.85 * k; u.leanX = -0.1 + 0.3 * k; });
      if (!L.same) await slashTo(u, v, 0x8fd0ff);
      fire(); burst(handPos(u), [0x8fd0ff, 0xffffff], 8, 0.5, 0.35); sfx('clang');
      magicCircle(v.pos.clone(), 0.95 * v.sc, 0x8fd0ff, 0.8); shock(new V3(v.pos.x, 0, v.pos.z), 1.8, 0x8fd0ff, 0.35); // 盾の青い魔法陣と輪
      S.shake = Math.max(S.shake, 0.2);
      await tween(0.25, (k) => { u.push = 0.6 * (1 - ease(k)); u.leanX = 0.2 * (1 - k); });
      u.push = 0; u.leanX = 0; u.mode = 'idle';
      await goHome(u);
    } else if (kind === 'taunt') {
      // 挑発：盾を構えて、赤い輪が広がる（敵を引きつける）
      u.mode = 'guard'; sfx('shout');
      magicCircle(u.pos.clone(), 1.4, 0xff5a4a, 1.1);
      shock(new V3(u.pos.x, 0, u.pos.z), 3.2, 0xff5a4a, 0.6);
      wait(0.18).then(() => shock(new V3(u.pos.x, 0, u.pos.z), 2.2, 0xffd27a, 0.5));
      burst(chest(u), [0xff5a4a, 0xffffff], 8, 0.5, 0.4, 0.8);
      await tween(0.3, (k) => { u.hopY = 0.25 * bell(k); });
      mark('swing'); fire(); await wait(0.45);
      u.mode = 'idle';
    } else if (kind === 'cover') {
      // かばう：盾を構えて、守る仲間へ青い光の線をつなぎ、その仲間を青い半球で包む
      u.mode = 'guard';
      const t = mates.find((x) => x !== u) || v;
      sfx('chime', 0.7); magicCircle(u.pos.clone(), 1.0, 0x8fd0ff, 1.0);
      if (t) { beam(() => chest(u), () => chest(t), 0x8fd0ff, 0.8); dome(t, 0x8fd0ff); }
      burst(chest(u), [0x8fd0ff, 0xffffff], 8, 0.5, 0.4, 0.8);
      mark('swing'); await wait(0.3); fire(); await wait(0.5);
      u.mode = 'idle';
    } else if (kind === 'fireball' || kind === 'curseball' || kind === 'holyball' || kind === 'mbolt') {
      // 杖をかざして魔法陣 → 杖の先から玉を飛ばす（火・呪い・光・魔法の矢）
      if (v) faceTo(u, v); await wait(0.06);
      const col = kind === 'fireball' ? 0xff7a2a : kind === 'curseball' ? 0xb070ff : kind === 'mbolt' ? 0xa08aff : 0xffe8a0;
      await raiseCast(u, col, kind === 'fireball' ? 0.45 : 0.32);
      mark('swing');
      const from = tipPos(u), to = v ? chest(v) : from;
      if (kind === 'fireball') { sfx('fire'); await fireball(from, to); }
      else if (kind === 'curseball') { await orb(from, to, [0xe0c0ff, 0x6a2aa8], 0.45, 0.8); hexOn(v); }
      else if (kind === 'mbolt') { sfx('mbolt'); await orb(from, to, [0xf0e8ff, 0x8a6ae8], 0.3, 0.25); }
      else await orb(from, to, [0xffffff, 0xffd27a], 0.32, 0.3);
      fire();
      await lowerCast(u); u.yawTo = u.baseYaw; await wait(0.08);
    } else if (kind === 'thunder' && ts.length === 1 && hits > 1 && v) {
      // いかずち：ねらった 1 体に雷が 3 回落ちる（1 回ずつ数字が出る）
      faceTo(u, v); await wait(0.06);
      await raiseCast(u, 0xffe27a, 0.5);
      mark('swing');
      for (let i = 0; i < hits; i++) { S.shake = Math.max(S.shake, 0.22); sfx('thunder', i ? 0.8 : 1); await bolt(v, i); part(i); }
      fire();
      await lowerCast(u); u.yawTo = u.baseYaw; await wait(0.08);
    } else if (kind === 'ice' || kind === 'meteor') {
      // 氷の槍：敵ぜんぶの上に青い魔法陣、氷の槍が斜めに刺さって白い霜。メテオ：空の赤い魔法陣から燃える岩が落ちて大きくゆれる
      if (v) faceTo(u, v); await wait(0.06);
      await raiseCast(u, kind === 'ice' ? 0x9fe0ff : 0xff7a2a, 0.55);
      mark('swing');
      const go = foesT.length ? foesT : v ? [v] : [];
      if (kind === 'ice') await Promise.all(go.map((t, i) => wait(i * 0.08).then(() => iceSpear(t))));
      else { sfx('meteor_fall'); await meteorFx(go); }
      fire();
      await lowerCast(u); u.yawTo = u.baseYaw; await wait(0.08);
    } else if (kind === 'holycross' && v) {
      // 聖なる十字：杖をかざすと、相手の足元に金の魔法陣、上から光の十字が降りて光る
      faceTo(u, v); await wait(0.06);
      await raiseCast(u, 0xffe8a0, 0.45);
      mark('swing'); sfx('chime');
      await holyCross(v);
      fire();
      await lowerCast(u); u.yawTo = u.baseYaw; await wait(0.08);
    } else if (kind === 'bless') {
      // 祝福：杖をかざして、仲間の足元に金の魔法陣と金の粒が上がる
      await raiseCast(u, 0xffd27a, 0.4);
      mark('swing'); sfx('chime');
      await Promise.all(mates.map((t) => { magicCircle(t.pos.clone(), 0.9 * t.sc, 0xffd27a, 1.0); swirl(t, [0xffd27a, 0xfff3a0, 0xffffff], false, 0.9); return rise(t.pos.clone(), [0xffd27a, 0xfff3a0, 0xff9a3a], 14, 0.8); }).concat(wait(0.3).then(fire)));
      await lowerCast(u);
    } else if (kind === 'wall') {
      // 鉄壁のかまえ：盾を構えると、仲間ぜんぶが青い光の半球に包まれる
      u.mode = 'guard'; sfx('clang');
      magicCircle(u.pos.clone(), 1.3, 0x8fd0ff, 1.1);
      burst(chest(u), [0x8fd0ff, 0xffffff], 8, 0.5, 0.4, 0.8);
      mark('swing');
      await Promise.all(mates.map((t) => dome(t, 0x8fd0ff)).concat(wait(0.35).then(fire)));
      u.mode = 'idle';
    } else if (kind === 'spin' && v) {
      // 回転斬り：まん中のすき間の手前まで出て、剣を水平に構えてその場で 1 回転。金の輪が広がって敵ぜんぶへ斬撃
      await walkTo(u, laneStop(u, null).to, 8);
      u.yawTo = u.baseYaw; await wait(0.08); mark('approach');
      u.mode = 'swing'; u.swing = 'strike';
      await tween(0.16, (k) => { u.phase = 0.3 * k; });
      mark('swing');
      const y0 = u.yaw;
      magicCircle(u.pos.clone(), 1.3, 0xffe08a, 1.0); sfx('swish'); wait(0.18).then(() => sfx('swish', 0.8));
      await tween(0.36, (k) => { u.yaw = u.yawTo = y0 + ease(k) * Math.PI * 2; u.phase = 0.3 + 0.45 * k; });
      u.yaw = u.yawTo = u.baseYaw;
      shock(new V3(u.pos.x, 0, u.pos.z), 3.2, 0xffe08a, 0.45);
      await Promise.all(foesT.map((t) => slashTo(u, t, 0xffe08a)));
      fire();
      await tween(0.2, (k) => { u.phase = 0.75 + 0.25 * k; });
      u.mode = 'idle';
      await goHome(u);
    } else if (kind === 'rain') {
      // 矢の雨：上へ向けて射ると、敵ぜんぶの上から矢がふる
      if (v) faceTo(u, v); await wait(0.06);
      u.mode = 'aim';
      await tween(0.35, (k) => { u.aim = ease(Math.min(1, k * 1.3)); });
      mark('swing');
      const up = handPos(u), ar = makeArrow(); sfx('bow'); sfx('wind', 0.7);
      fx(0.25, () => ar, (m, k) => arrowAt(m, up, up.clone().add(new V3(0.6, 6, 0)), k, 0));
      const skyY = Math.max(6.5, ...foesT.map((t) => t.h * t.sc + 1.5)); // いちばん背の高い敵の頭より上
      if (foesT.length) skyCircle(center(foesT), 3.0, 0x9fe8a0, skyY, 1.1); // 敵の上に緑の魔法陣が開き、そこから矢がふる
      await tween(0.2, (k) => { u.aim = 1 - ease(k); }); u.aim = 0; u.mode = 'idle';
      await Promise.all(foesT.map((t) => Promise.all([0, 1, 2, 3].map((j) => wait(j * 0.07 + Math.random() * 0.03).then(() => {
        const to = new V3(t.pos.x + (j - 1.5) * 0.35, 0.05 + (j % 2) * 0.8 * t.sc, t.pos.z + ((j * 3) % 4 - 1.5) * 0.2), from = new V3(to.x - 0.4, skyY - 0.2, to.z + 0.2), a = makeArrow();
        return fx(0.28, () => a, arrowFly(from, to));
      })))));
      fire();
      for (const t of foesT) burst(chest(t), [0xffffff, 0xffe08a], 8, 0.5, 0.35);
      u.yawTo = u.baseYaw; await wait(0.06);
    } else if (kind === 'leap' && v) {
      // 跳び撃ち：その場で高く跳び、いちばん高い所で射る（立ち位置は動かない）
      faceTo(u, v); await wait(0.06);
      u.mode = 'aim';
      await tween(0.16, (k) => { u.hopY = -0.12 * k; u.aim = 0.4 * k; });
      mark('swing'); sfx('wind'); magicCircle(u.pos.clone(), 0.9, 0x9fe8a0, 0.9); // 足元の緑の魔法陣から跳ぶ
      let shotP = null;
      await tween(0.6, (k) => {
        u.hopY = Math.sin(k * Math.PI) * 1.4; u.leanX = -0.45 * bell(k); u.aim = 0.4 + 0.6 * Math.min(1, k * 2);
        if (k >= 0.5 && !shotP) { const from = handPos(u), to = chest(v), a = makeArrow(); sfx('bow'); shotP = fx(0.18, () => a, arrowFly(from, to)); }
      });
      u.hopY = 0; u.leanX = 0;
      await shotP; fire(); burst(chest(v), [0xffffff, 0xfff0a0, 0x9fe8a0], 10, 0.6, 0.35);
      u.aim = 0; u.mode = 'idle'; u.yawTo = u.baseYaw; await wait(0.06);
    } else if (kind === 'pillar' || kind === 'thunder' || kind === 'hex') {
      // 敵ぜんぶ（呪いは 1 体のことも）：自分の魔法陣 → 相手の足元の魔法陣から火柱・雷・呪いの霧
      const col = kind === 'pillar' ? 0xff7a2a : kind === 'thunder' ? 0xffe27a : 0xb070ff;
      if (v) faceTo(u, v); await wait(0.06);
      await raiseCast(u, col, 0.55);
      mark('swing');
      const go = foesT.length ? foesT : v ? [v] : [];
      if (kind === 'pillar') { await Promise.all(go.map((t, i) => wait(i * 0.1).then(() => firePillar(t)))).then(() => {}); }
      else if (kind === 'thunder') { S.shake = Math.max(S.shake, 0.25); await Promise.all(go.map((t, i) => wait(i * 0.12).then(() => { sfx('thunder', 0.8); return bolt(t); }))); }
      else {
        // 呪い 4 つ：鈍足＝足元へ沈むうず、弱化＝力の粒を吸いとる、鎧くだき＝よろいのかけらが飛ぶ、金縛り＝くさりが締まって星が回る
        sfx(skill === 'bind' ? 'chain' : skill === 'cbreak' ? 'crack' : 'dark');
        await Promise.all(go.map((t) => {
          hexOn(t);
          if (skill === 'cslow') return swirl(t, [0x6a5ad8, 0xb070ff, 0x9fb8ff], true, 1.0);
          if (skill === 'cweak') return wait(0.2).then(() => drain(t, u, [0xff5a6a, 0xb070ff, 0xffb0c0]));
          if (skill === 'cbreak') return wait(0.25).then(() => { S.shake = Math.max(S.shake, 0.2); return shards(t); });
          if (skill === 'bind') return chains(t).then(() => stars(t, 0.7));
          return wait(0.8);
        }));
      }
      fire();
      await lowerCast(u); u.yawTo = u.baseYaw; await wait(0.08);
    } else if (kind === 'heal' && u.look.gear) {
      // 僧侶のいやし：杖をかざして、仲間の足元に白と緑の魔法陣、光の粒が上がる
      await raiseCast(u, 0x8affa8, 0.4);
      mark('swing'); sfx('chime', 0.8);
      if (skill === 'allheal' && mates.length) { skyCircle(center(mates), 3.2, 0x8affa8, 6, 1.1); mates.forEach((t) => drops(t, 0xbfffd0, 8)); await wait(0.25); } // 癒しの雨：仲間の上に緑の魔法陣、光のしずくがふる
      await Promise.all(mates.map((t) => { magicCircle(t.pos.clone(), 0.9 * t.sc, 0x8affa8, 1.0); return rise(t.pos.clone(), [0x8affa8, 0xfff3a0, 0xffffff], 14, 0.8); }).concat(wait(0.3).then(fire)));
      await lowerCast(u);
    } else if (kind === 'barrier') {
      await raiseCast(u, 0xffd27a, 0.45);
      mark('swing');
      await Promise.all(mates.map((t) => dome(t)).concat(wait(0.35).then(fire)));
      await lowerCast(u);
    } else if (kind === 'arrow' || kind === 'snipe') {
      // 弓を引いて射る。狙撃は長く引いて、弓の先が光ってから強く射る
      if (v) faceTo(u, v); await wait(0.06);
      u.mode = 'aim';
      const n = kind === 'arrow' ? Math.max(1, hits) : 1;
      await tween(kind === 'snipe' ? 0.7 : n > 1 ? 0.2 : 0.34, (k) => { u.aim = ease(Math.min(1, k * 1.3)); }); // 三連射は素早く引く
      if (kind === 'snipe') { burst(handPos(u), [0xffffff, 0xfff0a0], 8, 0.3, 0.3, 0.3); await wait(0.15); }
      if (kind === 'snipe' || n > 1) { const hp = handPos(u), yw = v ? Math.atan2(v.pos.x - u.pos.x, v.pos.z - u.pos.z) : u.yaw; vCircle(hp.clone().add(new V3(Math.sin(yw) * 0.45, 0, Math.cos(yw) * 0.45)), yw, kind === 'snipe' ? 0.75 : 0.5, kind === 'snipe' ? 0xffe8a0 : 0x9fe8a0, kind === 'snipe' ? 0.7 : 0.75); if (n > 1) sfx('wind', 0.5); } // 弓の前に立った魔法陣（矢はそこを抜ける）
      mark('swing');
      // 矢はまっすぐ（放物線にしない）、先を相手へ向けて飛ぶ。三連射は 0.13 秒ごとに放って、前の矢が飛んでいる間に次を引く
      const flights = []; S.rapid = n > 1;
      for (let i = 0; i < n; i++) {
        if (i) { u.aim = 0.55; await tween(0.13, (k) => { u.aim = 0.55 + 0.45 * k; }); }
        const from = handPos(u), to = v ? chest(v).add(new V3(0, (i - 1) * 0.12 * (n > 1 ? 1 : 0), 0)) : handPos(u), ar = makeArrow();
        sfx(kind === 'snipe' ? 'bow_big' : 'bow');
        if (kind === 'snipe') { ar.scale.setScalar(1.4); fx(0.2, () => new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.05, 1), glow(0xfff0a0)), (m, k) => { m.position.copy(from).lerp(to, k * 0.9); m.lookAt(to); m.scale.z = from.distanceTo(to) * k; m.material.opacity = 1 - k; }); }
        const f = fx(kind === 'snipe' ? 0.2 : n > 1 ? 0.16 : 0.24, () => ar, arrowFly(from, to));
        flights.push(n > 1 ? f.then(() => { part(i); if (v) burst(chest(v), [0xffffff, 0xffe08a], 5, 0.4, 0.3); }) : f);
      }
      await Promise.all(flights); S.rapid = false;
      fire();
      if (v && n === 1) burst(chest(v), kind === 'snipe' ? [0xffffff, 0xfff0a0, 0xe8303a] : [0xffffff, 0xffe08a], kind === 'snipe' ? 14 : 8, 0.6, 0.35);
      await tween(0.2, (k) => { u.aim = 1 - ease(k); }); u.aim = 0; u.mode = 'idle'; u.yawTo = u.baseYaw; await wait(0.06);
    } else if (kind === 'notes' || kind === 'song') {
      // 吟遊詩人：リュートを弾いて、音符を飛ばす（歌は仲間のまわりに音符が上がる）
      if (kind === 'notes' && v) faceTo(u, v); await wait(0.06);
      u.mode = 'play';
      const play = tween(kind === 'song' ? 1.0 : 0.6, (k) => { u.aim = 0.02 + k * 0.98; });
      await wait(0.25); mark('swing');
      const from = chest(u).add(new V3(0, 0.3, 0));
      if (kind === 'notes') { await Promise.all([0, 1, 2].map((i) => wait(i * 0.08).then(() => noteTo(from, v ? chest(v) : from, [0xffe27a, 0x9fd8ff, 0xffa0d0][i], 0.42)))); if (v) burst(chest(v), [0xffe27a, 0xffffff], 8, 0.5, 0.35); }
      else { const col = skill === 'kizuna' ? 0x8affa8 : 0xffe27a; await Promise.all(mates.map((t) => notesUp(t, col))); }
      fire();
      await play; u.aim = 0; u.mode = 'idle'; u.yawTo = u.baseYaw; await wait(0.06);
    } else if (kind === 'melee' && v && v !== u) {
      // 自分の行の上を進む。相手が同じ行なら相手の前で、ちがう行ならまん中のすき間の手前で止まり、そこから斬撃を飛ばして届かせる
      const L = laneStop(u, v, u.kind === 'villager' ? 0.75 : u.kind === 'mob' ? 0.9 : 0.7);
      const wsp = u.type === 'zombie' ? 5.5 : u.type === 'spider' ? 8 : skill === 'dash' ? 12 : 7.5;
      if (skill === 'dash') { magicCircle(u.pos.clone(), 1.0, 0xff9a5a, 0.8); sfx('wind'); wait(0.1).then(() => trail(u, 0xffc08a, u.pos.distanceTo(L.to) / wsp)); } // 突進斬り：赤い魔法陣をけって、光の筋を残して走る
      await walkTo(u, L.to, wsp);
      faceTo(u, v); await wait(L.same ? 0.06 : 0.12);
      mark('approach');
      u.swing = u.kind === 'mob' ? 'punch' : u.kind === 'foe' ? 'lunge' : skill === 'dash' || skill === 'holyblade' ? 'chop' : 'strike';
      const W = SWING[u.swing], big = skill === 'dash' || skill === 'holyblade' || skill === 'tsukami';
      if (skill === 'holyblade') { sfx('chime'); lightPillar(u, 0xffe8a0, 0.6); burst(tipPos(u), [0xfff6c0, 0xffffff], 8, 0.3, 0.4, 0.6); await wait(0.25); } // 聖剣：天から光の柱が降りて、剣が光る
      if (skill === 'tsukami') sfx('dark', 0.7); // つかみかかり：うなって、大きくつかむ
      u.mode = u.kind === 'foe' ? 'idle' : 'swing'; u.lunge = 0;
      const dur = W.dur * (big ? 1.3 : 1);
      await tween(dur * W.H, (k) => { u.phase = k * W.H; if (u.kind === 'foe') { u.leanX = -0.2 * ease(Math.min(1, k * 1.4)) + (k > 0.7 ? 0.55 * ease((k - 0.7) / 0.3) : 0); u.push = k > 0.7 ? 0.35 * ease((k - 0.7) / 0.3) : -0.1 * k; } if (big && u.kind === 'villager') u.extra = 0.25 * bell(k); });
      mark('swing'); if (u.kind === 'villager' && big) sfx('swish');
      if (!L.same) await slashTo(u, v, skill === 'holyblade' ? 0xfff6c0 : u.swing === 'chop' ? 0xffe08a : u.swing === 'dig' ? 0xd8d0c0 : u.kind === 'villager' ? 0xffffff : 0xc89cff);
      fire();
      if (L.same && (u.swing === 'chop' || u.swing === 'dig')) burst(handPos(u), u.swing === 'dig' ? [0x9a9aa8, 0xc8c0b0] : [0xffe08a, 0xffffff], 8, 0.6, 0.4);
      if (skill === 'holyblade') lightPillar(v, 0xfff0a0, 0.55); // 当たった相手にも光の柱
      if (skill === 'dokuga') { sfx('squish', 0.8); drops(v, 0x9fe85a, 6); burst(chest(v), [0x86e85a, 0x3a8a2a], 8, 0.5, 0.4); } // 毒のきば：緑のしずく
      if (skill === 'tsukami') { S.shake = Math.max(S.shake, 0.3); burst(chest(v), [0x6a8a5a, 0xc8c0b0], 10, 0.7, 0.4); }
      if (big && u.kind === 'villager') { S.shake = Math.max(S.shake, 0.4); shock(new V3(v.pos.x, 0, v.pos.z), 2.6, 0xffe08a, 0.45); burst(chest(v), [0xffe08a, 0xffffff, 0xff9a3a], 16, 1.0, 0.45, 1); } // 大振り：大きな当たり
      await tween(dur * (1 - W.H), (k) => { u.phase = W.H + k * (1 - W.H); if (u.kind === 'foe') { u.leanX = 0.35 * (1 - ease(k)); u.push = 0.35 * (1 - ease(k)); } u.extra = 0; });
      u.mode = 'idle'; u.leanX = 0; u.push = 0;
      await goHome(u);
    } else if (kind === 'slam') {
      // 自分の行の上を前へ出て、地面をたたく → 衝撃波が敵の方へ広がる（鉱夫・どろんこ）。ぬしはその場で大きく跳んで地ならし
      if (u.look.big) { await bossSlam(u, ts.filter((x) => x.side !== u.side), fire); await wait(0.2); return; }
      const foes2 = ts.filter((x) => x.side !== u.side);
      await walkTo(u, laneStop(u, null).to); // まん中のすき間の手前まで
      u.yawTo = u.baseYaw; await wait(0.1);
      u.swing = u.kind === 'villager' ? 'dig' : 'lunge'; u.mode = u.kind === 'villager' ? 'swing' : 'idle';
      const W = SWING[u.swing];
      await tween(0.62 * W.H, (k) => { u.phase = k * W.H; if (u.kind !== 'villager') { u.leanX = -0.3 * ease(Math.min(1, k * 1.3)) + (k > 0.7 ? 0.7 * ease((k - 0.7) / 0.3) : 0); u.hopY = Math.sin(Math.min(1, k) * Math.PI) * 0.6; } else if (skill === 'quake') u.hopY = Math.sin(Math.min(1, k) * Math.PI) * 0.9; });
      if (skill === 'quake') u.hopY = 0;
      mark('swing');
      const at = u.kind === 'villager' ? handPos(u) : new V3(u.pos.x + Math.sin(u.yaw) * u.front * u.sc, 0, u.pos.z);
      S.shake = Math.max(S.shake, 0.35); sfx('rumble');
      magicCircle(new V3(at.x, 0, at.z), 1.2, skill === 'quake' ? 0xff9a5a : 0xd0a070, 0.9);
      for (const t of foes2) fissure(new V3(at.x, 0, at.z), new V3(t.pos.x, 0, t.pos.z)); // 大地割り・地ならし：地割れが敵の足元まで走る
      shock(new V3(at.x, 0, at.z), 5.5);
      burst(new V3(at.x, 0.1, at.z), [0x9a9aa8, 0xc8c0b0, 0x6a6280], 14, 1.2, 0.5, 1.2);
      await wait(0.16); fire();
      await tween(0.62 * (1 - W.H), (k) => { u.phase = W.H + k * (1 - W.H); u.leanX *= 0.8; u.hopY = 0; });
      u.mode = 'idle'; u.leanX = 0; u.hopY = 0;
      await goHome(u);
    } else if (kind === 'cast' || kind === 'wave') {
      // 漁師：さおをしならせて糸を飛ばす（大波は、さおを振って波を立てる）
      if (v) faceTo(u, v); await wait(0.08);
      u.mode = 'cast';
      await tween(0.45, (k) => { u.phase = k * 0.45; });
      mark('swing');
      if (kind === 'cast' && v) {
        const bob = cube(0.14, boxMat(0xe8463a, { transparent: false })), tip = () => handPos(u);
        const from = tip(), to = chest(v);
        line(tip, (k) => (k < 0.55 ? bob.position : to), 0.9);
        await tween(0.15, (k) => { u.phase = 0.45 + k * 0.15; });
        await shot(bob, from, to, 0.3, 0.9, false);
        fire(); burst(to, [0xbfe8ff, 0xffffff], 8, 0.5, 0.35);
      } else {
        await tween(0.15, (k) => { u.phase = 0.45 + k * 0.15; });
        await waveFx(u, ts.filter((x) => x.side !== u.side));
        fire();
      }
      await tween(0.3, (k) => { u.phase = 0.6 + k * 0.4; });
      u.mode = 'idle'; u.yawTo = u.baseYaw; await wait(0.1);
    } else if (kind === 'throw' || kind === 'sparks' || kind === 'web' || kind === 'shoot' || kind === 'spores') {
      if (v) faceTo(u, v); await wait(0.08);
      const rel = kind === 'shoot' ? 0.6 : u.kind === 'mob' ? 0.4 : 0.55;
      u.swing = u.kind === 'mob' && kind !== 'shoot' ? 'punch' : 'strike';
      u.mode = u.kind === 'foe' ? 'idle' : 'swing';
      await tween(0.5 * rel, (k) => { u.phase = k * rel; if (u.kind === 'foe') { u.leanX = -0.25 * ease(k); u.hopY = kind === 'spores' ? Math.sin(k * Math.PI) * 0.35 : 0; } });
      mark('swing');
      const from = handPos(u), targets = kind === 'spores' ? ts.filter((x) => x.side !== u.side) : v ? [v] : [];
      if (skill === 'nerai' && v) { const yw = Math.atan2(v.pos.x - u.pos.x, v.pos.z - u.pos.z); vCircle(from.clone().add(new V3(Math.sin(yw) * 0.4, 0, Math.cos(yw) * 0.4)), yw, 0.55, 0xff6a5a, 0.6); sfx('bow_big', 0.8); } // ねらい撃ち：赤い魔法陣を通して射る
      if (kind === 'web') sfx('swish', 0.7); else if (kind === 'spores') { sfx('wind', 0.6); magicCircle(u.pos.clone(), 1.1 * u.sc, 0xb27ad8, 0.9); } else if (kind === 'throw') sfx('swish', 0.5);
      const flights = targets.map((t, i) => {
        const to = chest(t);
        if (kind === 'shoot') { const ar = makeArrow(); sfx('bow'); return fx(0.26, () => ar, arrowFly(from, to)); }
        if (kind === 'web') return Promise.all([line(() => from, (k) => from.clone().lerp(to, Math.min(1, k * 1.6)), 0.5, 0xffffff), wait(0.3)]);
        if (kind === 'sparks') return Promise.all([0, 1, 2, 3, 4].map((j) => wait(j * 0.04).then(() => shot(cube(0.12, boxMat(j % 2 ? 0xffb03a : 0xfff1a0)), from, to.clone().add(new V3(0, (j - 2) * 0.08, 0)), 0.32, 0.5 + j * 0.1))));
        if (kind === 'spores') return wait(i * 0.05).then(() => shot(cube(0.24, boxMat(0xb27ad8, { opacity: 0.85 })), from.clone().add(new V3(0, 0.6, 0)), to, 0.5, 1.4));
        const ball = cube(skill === 'sl_spit' ? 0.34 : 0.2, new THREE.MeshLambertMaterial({ color: u.kind === 'villager' ? 0xe0303a : skill === 'sl_spit' ? 0x5ad86e : 0x6b4a2a, ...(skill === 'sl_spit' ? { transparent: true, opacity: 0.85 } : {}) })); // スライム玉は緑のすける玉
        if (u.kind === 'villager') { const leaf = cube(0.08, boxMat(0x5ad86e, { transparent: false })); leaf.position.y = 0.13; ball.add(leaf); }
        return shot(ball, from, to, 0.34, 0.9);
      });
      u.leanX = u.kind === 'foe' ? 0.3 : 0;
      await tween(0.5 * (1 - rel) * 0.4, (k) => { u.phase = rel + k * (1 - rel) * 0.4; });
      await Promise.all(flights);
      fire();
      if (kind === 'web' && v) { sfx('chain', 0.5); stars(v, 0.8); } else if (kind === 'throw') { sfx('squish'); if (skill === 'sl_spit') for (const t of targets) drops(t, 0x5ad86e, 6); }
      for (const t of targets) burst(chest(t), kind === 'sparks' ? [0xffb03a, 0xfff1a0, 0xff6a2a] : kind === 'spores' ? [0xb27ad8, 0xe0c0ff] : kind === 'web' ? [0xffffff, 0xd8d8e8] : [0xffffff, 0xffe08a], 8, 0.5, 0.35);
      await tween(0.2, (k) => { u.phase = rel + (1 - rel) * (0.4 + k * 0.6); u.leanX *= 0.7; u.hopY = 0; });
      u.mode = 'idle'; u.leanX = 0; u.hopY = 0; u.yawTo = u.baseYaw; await wait(0.08);
    } else if (kind === 'heal' || kind === 'cheer') {
      // 料理人・農家：回復の光の粒。見張り：松明をかかげて火の粉の合図
      u.mode = 'raise';
      await tween(0.3, (k) => { u.phase = k * 0.5; });
      mark('swing');
      const cols = kind === 'heal' ? [0x8affa8, 0xfff3a0, 0xffffff] : [0xffb03a, 0xfff1a0, 0xff6a2a];
      burst(handPos(u), cols, 8, 0.4, 0.4, 1.2);
      await Promise.all(ts.map((t) => rise(t.pos.clone(), cols, 12, 0.8)).concat(wait(0.3).then(fire)));
      await tween(0.2, (k) => { u.phase = 0.5 + k * 0.5; });
      u.mode = 'idle';
    } else if (kind === 'guard') {
      // 鍛冶屋：盾を構える（青い光の輪）
      u.mode = 'guard';
      fx(0.6, () => { const r = new THREE.Mesh(new THREE.RingGeometry(0.7, 0.85, 40), boxMat(0x8fd0ff, { depthWrite: false })); r.rotation.x = -Math.PI / 2; r.position.set(u.pos.x, 0.03, u.pos.z); return r; }, (r, k) => { r.scale.setScalar(1 + k * 0.6); r.material.opacity = 0.9 * (1 - k); });
      burst(chest(u), [0x8fd0ff, 0xffffff], 8, 0.5, 0.4, 0.8);
      mark('swing');
      await wait(0.15); fire(); await wait(0.45);
      u.mode = 'idle';
    } else if (kind === 'charge') {
      // ぬしの大技：力をためる（体が赤く脈打ち、うしろへ反る）。ためる間は、ねらわれた人に予告の印 → どろの大玉を打ちこむ
      const tg = ts.filter((x) => x.side !== u.side); if (v) faceTo(u, v);
      const warns = tg.map(makeWarn);
      for (let i = 0; i < 4; i++) wait(i * 0.3).then(() => burst(chest(u).add(new V3(0, 0.8, 0)), [0xff8a3a, 0xffd27a, 0xffffff], 8, 1.1, 0.35, -0.6));
      await tween(1.4, (k) => {
        u.charge = 0.5 - 0.5 * Math.cos(k * Math.PI * 7);
        u.leanX = -0.3 * ease(Math.min(1, k * 1.5));
        for (const w of warns) { w.userData.s.scale.setScalar(0.75 * (1 + Math.sin(k * Math.PI * 8) * 0.1)); w.userData.r.material.opacity = 0.55 + 0.45 * Math.abs(Math.sin(k * Math.PI * 4)); }
        if (k > 0.55) mark('charge');
      });
      u.charge = 0; u.leanX = 0.45;
      mark('swing');
      const from = new V3(u.pos.x + Math.sin(u.yaw) * u.front * u.sc, u.h * u.sc * 0.6, u.pos.z + Math.cos(u.yaw) * u.front * u.sc);
      vCircle(from.clone(), u.yaw, 1.3, 0xd0a070, 0.7); sfx('boom', 0.8); // 口の前に大きな魔法陣 → どーん
      await Promise.all(tg.map((t) => shot(cube(0.85, new THREE.MeshLambertMaterial({ color: 0x5a3a1e })), from, chest(t), 0.42, 2.2)));
      for (const w of warns) scene.remove(w);
      S.shake = Math.max(S.shake, 0.55); sfx('squish');
      for (const t of tg) { burst(chest(t), [0x6b4a2a, 0x9a7a5a, 0xc8a878], 18, 1.2, 0.55, 1.2); shock(new V3(t.pos.x, 0, t.pos.z), 2.5, 0x9a7a5a, 0.45); }
      fire();
      await tween(0.35, (k) => { u.leanX = 0.45 * (1 - ease(k)); });
      u.leanX = 0; u.yawTo = u.baseYaw; await wait(0.1);
    } else if (kind === 'summon') {
      // 手下よび：ぬしが身をそらしてうなる → 手下の立ち位置に紫の魔法陣が開き、光の柱の中から手下が出てくる（app が summon(id) を呼ぶ）
      // 天使は金の光の輪を空に開いて呼ぶ（鐘の音）・魔眼は目をまたたかせて赤紫の魔法陣から分身を呼ぶ
      const bk = u.look.boss, sc = bk === 'angel' ? 0xffe8a0 : bk === 'eye' ? 0xff4a8a : 0xb070ff;
      sfx(bk === 'angel' ? 'holy' : bk === 'eye' ? 'blink' : 'dark'); magicCircle(u.pos.clone(), 1.4 * u.sc, sc, 1.3);
      if (bk === 'angel') skyCircle(new V3(u.pos.x, 0, u.pos.z), 1.6 * u.sc, 0xffe8a0, (BOSS_H[bk] || 2) * u.sc + 0.5, 1.3);
      await tween(0.5, (k) => { u.leanX = -0.3 * bell(k); u.hopY = 0.3 * bell(k); });
      mark('swing'); fire();
      await wait(1.1); u.leanX = 0; u.hopY = 0;
    } else if (kind === 'howl') {
      // 遠ぼえ：のけぞってほえる。足元に紫の魔法陣、声の輪が 2 つ広がり、仲間に赤い力の粒
      sfx('howl'); magicCircle(u.pos.clone(), 1.2 * u.sc, 0xb27ad8, 1.2);
      await tween(0.5, (k) => { u.leanX = -0.35 * bell(k); u.hopY = 0.25 * bell(k); });
      mark('swing');
      shock(new V3(u.pos.x, 0, u.pos.z), 4 * u.sc, 0xb27ad8, 0.6); wait(0.15).then(() => shock(new V3(u.pos.x, 0, u.pos.z), 3 * u.sc, 0xe0c0ff, 0.5));
      for (const t of mates) rise(t.pos.clone(), [0xff5a4a, 0xffb03a, 0xffffff], 10, 0.7);
      burst(chest(u), [0xb27ad8, 0xffffff], 10, 0.7, 0.45, 1); fire();
      await wait(0.25); u.leanX = 0; u.hopY = 0;
    } else if (kind === 'lightlance') {
      // 天使の光の槍：少し身を引いて、胸の前に金の立てた魔法陣 → 白く光る槍が飛んで刺さる（金の光の粒と輪）
      const tg = foesT.length ? foesT : v ? [v] : [];
      if (v) faceTo(u, v); sfx('holy', 0.6);
      const from = chest(u).add(new V3(0, 0.5 * u.sc, 0));
      await tween(0.32, (k) => { u.leanX = -0.22 * ease(k); u.hopY = 0.2 * ease(k); });
      mark('swing');
      for (const t of tg) {
        const to = chest(t), yw = Math.atan2(to.x - from.x, to.z - from.z);
        vCircle(from.clone(), yw, 0.9 * Math.min(2, u.sc), 0xffe8a0, 0.6); sfx('beam', 0.5);
        await fx(0.24, () => { const g = new THREE.Group(); g.add(new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.1, 1.6), glow(0xffffff))); g.add(new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.26, 1.8), glow(0xffd27a, 0.45))); const tip = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.22, 0.22), glow(0xfff6c0)); tip.position.z = 0.95; tip.rotation.set(Math.PI / 4, Math.PI / 4, 0); g.add(tip); return g; }, (g, k) => { g.position.lerpVectors(from, to, ease(k)); g.lookAt(to); });
        burst(to, [0xffffff, 0xfff0a0, 0xffd27a], 12, 0.7, 0.4, 0.8); shock(new V3(t.pos.x, 0, t.pos.z), 1.4, 0xffe8a0, 0.35);
      }
      fire();
      await tween(0.25, (k) => { u.leanX = -0.22 * (1 - k); u.hopY = 0.2 * (1 - k); }); u.leanX = 0; u.hopY = 0; u.yawTo = u.baseYaw;
    } else if (kind === 'wingwind') {
      // 天使の翼の風：足元に白緑の魔法陣、3 回大きく羽ばたいて浮く → 風の輪が広がり、相手のまわりを羽根の粒がうずを巻く
      sfx('flap'); magicCircle(u.pos.clone(), 1.5 * u.sc, 0xd8fff0, 1.4);
      for (let i = 0; i < 3; i++) { await tween(0.22, (k) => { u.hopY = 0.35 * Math.sin(k * Math.PI) + i * 0.08; u.leanX = -0.15 * Math.sin(k * Math.PI); }); shock(new V3(u.pos.x, 0.2, u.pos.z), 3 * u.sc, 0xe8fff4, 0.45); }
      mark('swing'); sfx('wind', 0.9);
      await Promise.all(foesT.map((t, i) => wait(i * 0.06).then(() => { burst(chest(t), [0xffffff, 0xfff6c0, 0xd8fff0], 10, 0.9, 0.5, 0.4); return swirl(t, [0xffffff, 0xe8fff4, 0xfff6c0], false, 0.8); })).concat(wait(0.25).then(fire)));
      await tween(0.25, (k) => { u.hopY = 0.16 * (1 - k); u.leanX = 0; }); u.hopY = 0;
    } else if (kind === 'judgement') {
      // 天使の聖なる裁き：両手をかかげて浮き、敵の上の空に大きな金の魔法陣 → 1 人ずつ天から光の柱。地面がゆれる
      sfx('holy'); await tween(0.4, (k) => { u.hopY = 0.5 * ease(k); u.leanX = -0.25 * ease(k); });
      const c = center(foesT.slice()); skyCircle(c, 3.2, 0xffe8a0, 7, 1.7); magicCircle(u.pos.clone(), 1.5 * u.sc, 0xffe8a0, 1.6);
      await wait(0.4); mark('swing'); S.shake = Math.max(S.shake, 0.45); sfx('boom', 0.6);
      await Promise.all(foesT.map((t, i) => wait(i * 0.12).then(() => lightPillar(t))).concat(wait(0.3).then(fire)));
      await tween(0.3, (k) => { u.hopY = 0.5 * (1 - k); u.leanX = -0.25 * (1 - k); }); u.hopY = 0; u.leanX = 0;
    } else if (kind === 'holyshield') {
      // 天使の光の盾：金の魔法陣の上で、光の半球が自分と仲間を包む（鐘の音）
      const tg = mates.length ? mates : [u];
      sfx('chime', 0.7); sfx('guard', 0.6);
      await tween(0.3, (k) => { u.hopY = 0.25 * Math.sin(k * Math.PI); });
      mark('swing');
      await Promise.all(tg.map((t) => dome(t, 0xffe8a0)).concat(wait(0.3).then(fire)));
    } else if (kind === 'glare' || kind === 'stopgaze') {
      // 魔眼のにらみ：目が光をためて（赤い粒が目へ集まる）、目の前に立てた魔法陣 → 太い光線。止めの視線は紫の細い光線とくさり
      const tg = v ? [v] : foesT; if (v) faceTo(u, v);
      const col = skill === 'ph_ray' ? 0xe0c060 : kind === 'stopgaze' ? 0xc08aff : 0xff4a6a;
      const from = chest(u).add(new V3(0, 0.3 * u.sc, 0));
      sfx('gaze', 0.7);
      for (let i = 0; i < 3; i++) wait(i * 0.12).then(() => burst(from.clone(), [col, 0xffffff], 6, 0.9, 0.3, -0.4));
      await tween(0.45, (k) => { u.leanX = -0.12 * ease(k); });
      mark('swing');
      for (const t of tg) {
        const to = chest(t), yw = Math.atan2(to.x - from.x, to.z - from.z), w = kind === 'stopgaze' ? 0.12 : 0.3;
        vCircle(from.clone(), yw, 0.8 * Math.min(2, u.sc), col, 0.7); sfx('beam', 0.7);
        fx(0.5, () => { const g = new THREE.Group(); g.add(new THREE.Mesh(new THREE.BoxGeometry(w * 0.4, w * 0.4, 1), glow(0xffffff))); g.add(new THREE.Mesh(new THREE.BoxGeometry(w, w, 1), glow(col, 0.55))); return g; }, (g, k) => { g.position.copy(from).lerp(to, 0.5); g.lookAt(to); g.scale.set(1, 1, from.distanceTo(to) * Math.min(1, k * 4)); g.children.forEach((m, j) => { m.material.opacity = (j ? 0.55 : 1) * (k > 0.6 ? (1 - k) / 0.4 : 1); }); });
        await wait(0.15);
        if (kind === 'stopgaze') { sfx('chain', 0.6); chains(t, 0xd8b8ff); stars(t, 1.0); } else { burst(to, [0xffffff, col], 12, 0.7, 0.4, 0.6); shock(new V3(t.pos.x, 0, t.pos.z), 1.3, col, 0.35); }
      }
      fire(); await tween(0.2, (k) => { u.leanX = -0.12 * (1 - k); }); u.leanX = 0; u.yawTo = u.baseYaw;
    } else if (kind === 'blinkcurse') {
      // 魔眼のまばたき：目をぎゅっと閉じて開く（体が縦につぶれる） → 相手の足元に紫の魔法陣と黒い霧
      sfx('blink'); const sy = u.lean.scale.y;
      await tween(0.35, (k) => { u.lean.scale.y = sy * (1 - 0.45 * Math.sin(k * Math.PI)); });
      u.lean.scale.y = sy; mark('swing'); sfx('dark', 0.6);
      await Promise.all(foesT.map((t, i) => wait(i * 0.06).then(() => hexOn(t))).concat(wait(0.3).then(fire)));
    } else if (kind === 'prism') {
      // 魔眼の七色の光：まわりの 4 色のオーブが光り、1 人ずつ色ちがいの光の玉が飛ぶ
      const cols = [0xff3a2a, 0x3a8aff, 0xffd23a, 0x3ad85a];
      magicCircle(u.pos.clone(), 1.4 * u.sc, 0xffffff, 1.3); sfx('mbolt', 0.8);
      await tween(0.35, (k) => { u.hopY = 0.25 * Math.sin(k * Math.PI); });
      mark('swing');
      await Promise.all(foesT.map((t, i) => { const a = i * Math.PI / 2, from = chest(u).add(new V3(Math.cos(a) * 1.2, 0.8 + (i % 2) * 0.4, Math.sin(a) * 0.8)); return wait(i * 0.08).then(() => orb(from, chest(t), [cols[i % 4], 0xffffff], 0.45, 0.9)); }));
      fire();
    } else if (kind === 'curse') {
      // ファラオの王の呪い：杖をかかげ、足元に金の魔法陣 → 相手の足元に紫の魔法陣と黒い霧
      sfx('dark'); magicCircle(u.pos.clone(), 1.3 * u.sc, 0xe0c060, 1.3);
      await tween(0.4, (k) => { u.leanX = -0.2 * ease(k); }); mark('swing');
      await Promise.all(foesT.map((t, i) => wait(i * 0.06).then(() => hexOn(t))).concat(wait(0.3).then(fire)));
      u.leanX = 0;
    } else if (kind === 'sand') {
      // ファラオの砂嵐：金の魔法陣から砂の粒がうずを巻き、相手を包む（ざーっという音）
      sfx('sand'); magicCircle(u.pos.clone(), 1.5 * u.sc, 0xd8b878, 1.5);
      await tween(0.35, (k) => { u.leanX = -0.2 * ease(k); }); mark('swing');
      await Promise.all(foesT.map((t, i) => wait(i * 0.05).then(() => { shock(new V3(t.pos.x, 0.1, t.pos.z), 1.6, 0xd8b878, 0.5); return swirl(t, [0xd8b878, 0xc8a058, 0xf0dca0], false, 1.0); })).concat(wait(0.35).then(fire)));
      u.leanX = 0;
    } else if (kind === 'flame') {
      // 業火の巨人の火炎：体を反らして力をため、相手の足元の魔法陣から火柱が上がる
      sfx('fire'); await tween(0.45, (k) => { u.leanX = -0.3 * ease(k); }); mark('swing'); S.shake = Math.max(S.shake, 0.3);
      await Promise.all(foesT.map((t, i) => wait(i * 0.1).then(() => firePillar(t))).concat(wait(0.35).then(fire)));
      await tween(0.2, (k) => { u.leanX = -0.3 * (1 - k); }); u.leanX = 0;
    } else if (kind === 'frost') {
      // 雪鬼の氷河：両腕をふり上げてたたきつけ、相手の上から氷の槍がささる
      sfx('wind', 0.6); await tween(0.4, (k) => { u.hopY = 0.4 * Math.sin(k * Math.PI); u.leanX = -0.25 * Math.sin(k * Math.PI); }); mark('swing'); S.shake = Math.max(S.shake, 0.3); sfx('ice');
      await Promise.all(foesT.map((t, i) => wait(i * 0.08).then(() => iceSpear(t))).concat(wait(0.3).then(fire)));
      u.hopY = 0; u.leanX = 0;
    } else if (kind === 'mist') {
      // 毒の霧・ねばねば：口を開けて緑の霧を吐く → 相手の足元に緑の魔法陣、緑のしずくがふる（しゅーっという音）
      sfx('hiss'); magicCircle(u.pos.clone(), 1.2 * u.sc, 0x86e85a, 1.2);
      await tween(0.4, (k) => { u.leanX = -0.25 * ease(k); }); mark('swing');
      await Promise.all(foesT.map((t, i) => wait(i * 0.06).then(() => { magicCircle(t.pos.clone(), 0.9 * t.sc, 0x86e85a, 1.0); return drops(t, 0x86e85a, 8); })).concat(wait(0.3).then(fire)));
      u.leanX = 0;
    } else if (kind === 'sonic' || kind === 'roar') {
      // 超音波（コウモリ）：うすい音の輪が 3 つ相手へ広がる。おたけび（巨人）：赤い魔法陣でほえ、仲間に赤い力の粒
      const col = kind === 'roar' ? 0xff6a2a : 0xc8b0ff;
      sfx(kind === 'roar' ? 'shout' : 'gaze', 0.8); if (kind === 'roar') sfx('rumble', 0.6);
      magicCircle(u.pos.clone(), 1.3 * u.sc, col, 1.2);
      await tween(0.4, (k) => { u.leanX = -0.3 * bell(k); u.hopY = 0.2 * bell(k); }); mark('swing');
      for (let i = 0; i < 3; i++) wait(i * 0.12).then(() => shock(new V3(u.pos.x, 0.6 + i * 0.3, u.pos.z), (3 + i) * u.sc, col, 0.5));
      if (kind === 'roar') for (const t of mates) rise(t.pos.clone(), [0xff5a4a, 0xffb03a, 0xffffff], 10, 0.7);
      else for (const t of foesT) swirl(t, [col, 0xffffff], true, 0.7);
      await wait(0.25); fire(); u.leanX = 0; u.hopY = 0;
    } else { fire(); await wait(0.3); }
    if (!hit) fire();
  }
  // 大波：青い箱の波が敵の列を横切る
  function waveFx(u, ts) {
    const sgn = u.side === 'a' ? 1 : -1, xs = ts.map((t) => t.pos.x);
    return fx(0.7, () => { const g = new THREE.Group(); for (let i = 0; i < 30; i++) { const m = cube(0.32, boxMat(i % 3 ? 0x3e8ed6 : 0xbfe8ff, { opacity: 0.9 })); m.userData.z = -3.4 + (i % 10) * 0.75; m.userData.r = Math.floor(i / 10); g.add(m); } return g; },
      (g, k) => { const x0 = sgn * (0.2 + k * 4.2); g.children.forEach((m) => { const r = m.userData.r; m.position.set(x0 - sgn * r * 0.34, (2 - r) * 0.34 * Math.sin(k * Math.PI) * 1.4 + 0.15, m.userData.z); m.material.opacity = 0.9 * (1 - k * k); }); });
  }

  // 当たった：ヒットストップ・赤く光ってのけぞる・画面ゆれ（会心は大きく）
  function hurt(id, crit = false, light = false) {
    const u = S.units[id]; if (!u) return;
    u.react = { t0: S.time, crit, light };
    if (!light) { S.freeze = Math.max(S.freeze, S.rapid ? 0.02 : crit ? 0.16 : 0.06); // 三連射の間は止めを短く（0.13 秒ごとの連射をくずさない）
 S.shake = Math.max(S.shake, crit ? 0.45 : 0.1); }
    if (crit) {
      // 会心：白い光が画面に一瞬かかり、当たった所に金の火花の輪
      const fl = document.createElement('div'); fl.className = 'dg-critflash'; host.append(fl);
      tween(0.32, (k) => { fl.style.opacity = String(0.55 * (1 - k)); }).then(() => fl.remove());
      const c = chest(u); burst(c, [0xffffff, 0xffe27a, 0xff9a3a], 16, 1.1, 0.4, 0.9);
      fx(0.3, () => { const r = new THREE.Mesh(new THREE.RingGeometry(0.3, 0.42, 32), glow(0xffe27a)); r.position.copy(c); r.lookAt(cam.position); return r; }, (r, k) => { r.scale.setScalar(1 + k * 3); r.material.opacity = 1 - k; });
    }
  }
  // 倒れる：のけぞりが終わってから倒れこみ、煙になって消える
  function die(id) {
    const u = S.units[id]; if (!u || u.die) return Promise.resolve();
    u.die = { k: 0 };
    // 倒れる向き：村人・魔物はカメラの方を向いてから後ろ（奥）へ、モブは横向きになって横（奥か手前）へ。画面の横へははみ出さない
    u.yawTo = u.kind === 'mob' ? (u.side === 'a' ? Math.PI / 2 : -Math.PI / 2) : 0;
    const p = u.look.big ? bossDown(u) : (async () => {
      await wait(0.22);
      mark('fall');
      u.mode = 'idle';
      await tween(0.45, (k) => { u.die.k = k; if (k > 0.55) mark('falling'); });
      await wait(0.15);
      mark('smoke');
      smoke(new V3(u.pos.x, 0.1, u.pos.z), u.sc * 0.9);
      await tween(0.5, (k) => { u.fade = 1 - k; });
      u.root.visible = false; u.shadow.visible = false;
    })();
    S.pending.push(p);
    return p;
  }

  // ぬしが倒れる：ふらついて、ゆっくり大きく崩れ、着地で画面がゆれて、煙がいくつも上がる
  async function bossDown(u) {
    await wait(0.3);
    mark('fall');
    await tween(0.7, (k) => { u.leanX = Math.sin(k * Math.PI * 3) * 0.12 * (1 - k); u.push = Math.sin(k * Math.PI * 5) * 0.08; });
    u.leanX = 0; u.push = 0;
    for (let i = 0; i < 5; i++) wait(i * 0.18).then(() => smoke(new V3(u.pos.x + Math.sin(i * 2.3) * 1.2, 0.2 + (i % 3) * 0.9, u.pos.z + Math.cos(i * 2.3) * 0.6), 1.3));
    await tween(0.9, (k) => { u.die.k = k; if (k > 0.55) mark('falling'); });
    S.shake = Math.max(S.shake, 0.8); S.freeze = Math.max(S.freeze, 0.1);
    shock(new V3(u.pos.x, 0, u.pos.z), 7, 0xc8a878, 0.7);
    burst(new V3(u.pos.x, 0.2, u.pos.z), [0x6b4a2a, 0x9a7a5a, 0xc8a878, 0xffd27a], 26, 2.4, 0.7, 2);
    await wait(0.3);
    mark('smoke');
    for (let i = 0; i < 4; i++) smoke(new V3(u.pos.x + (i - 1.5) * 1.1, 0.3, u.pos.z + (i % 2 ? 0.5 : -0.5)), 1.8);
    await tween(0.9, (k) => { u.fade = 1 - k; });
    u.root.visible = false; u.shadow.visible = false;
  }
  // 大きな文字の札（ボスの名前・踏破）。舞台の時間で動かす
  //   置き場所はボスの体の上（敵の側の半分の中）。仲間の HP の札とは重ならない
  function plate(cls, html, hold, u) {
    const el = document.createElement('div'); el.className = cls; el.innerHTML = html; el.style.opacity = '0'; host.append(el);
    if (u && u.hud) {
      const w = host.clientWidth, h = host.clientHeight, pw = el.offsetWidth, ph = el.offsetHeight;
      const x = Math.max(w / 2 + pw / 2 + 6, Math.min(w - pw / 2 - 6, u.hud.cx)), y = Math.max(ph / 2 + 70, Math.min(h - ph / 2 - 90, u.hud.cy));
      el.style.left = Math.round(x) + 'px'; el.style.top = Math.round(y) + 'px';
    }
    return tween(0.3, (k) => { el.style.opacity = String(k); el.style.transform = `translate(-50%, -50%) scale(${1.6 - 0.6 * ease(k)})`; })
      .then(() => wait(hold))
      .then(() => tween(0.3, (k) => { el.style.opacity = String(1 - k); }))
      .then(() => el.remove());
  }
  // 呼ばれた手下が出てくる：立ち位置（ほかの体・壁と重ならない控えの場所）に紫の魔法陣 → 光の柱 → 体がすうっと現れる
  async function summon(id) {
    const u = S.units[id]; if (!u) return;
    u.pos.copy(u.home); u.yaw = u.yawTo = u.baseYaw; u.react = null; u.hopY = 0; u.leanX = 0; u.push = 0; u.mode = 'idle'; u.charge = 0;
    const ty = u.look.boss, col = ty === 'angelet' ? 0xffe8a0 : ty === 'eyelet' ? 0xff4a8a : 0xb070ff; // 光の使いは金・目玉の分身は赤紫
    sfx(ty === 'angelet' ? 'chime' : 'dark', 0.7); magicCircle(u.home.clone(), Math.max(1.1, Math.max(u.half, u.front) * u.sc * 1.6), col, 1.6);
    await wait(0.25);
    sfx('boom', 0.5); lightPillar(u, ty === 'angelet' ? 0xffe8a0 : ty === 'eyelet' ? 0xff8ab0 : 0xc89cff, 0.7);
    u.die = null; u.off = false; u.fade = 0; u.root.visible = true; u.shadow.visible = true;
    rise(u.pos.clone(), [0xb070ff, 0xe0c0ff, 0x5a2a8a], 14, 0.8);
    await tween(0.5, (k) => { u.fade = k; });
    u.fade = 1;
  }
  // ボスの入場：天井から落ちてきて着地 → 画面が大きくゆれて、ほえる
  async function intro(id) {
    const u = S.units[id]; if (!u) return;
    u.hopY = 16; u.yawTo = u.yaw = u.baseYaw;
    await wait(0.5);
    await tween(0.55, (k) => { u.hopY = 16 * (1 - k * k); });
    u.hopY = 0; S.shake = Math.max(S.shake, 0.9); S.freeze = Math.max(S.freeze, 0.1);
    shock(new V3(u.pos.x, 0, u.pos.z), 9, 0xd8b88a, 0.7);
    burst(new V3(u.pos.x, 0.1, u.pos.z), [0x6b4a2a, 0x9a7a5a, 0xc8a878], 22, 2.2, 0.6, 1.6);
    await tween(0.25, (k) => { u.leanX = 0.2 * bell(k); });
    // 名前の大きな札は出さない（12/11 本人）。着地してほえるだけ
    await wait(0.3); mark('intro');
    await tween(0.5, (k) => { u.leanX = -0.3 * bell(k); u.hopY = 0.3 * bell(k); }); // ほえる
  }
  const banner = (text) => { const big = Object.values(S.units).find((x) => x.look.big); const p = plate('dg-banner', text, 1.5, big); wait(0.5).then(() => mark('banner')); return p; };

  // 画面の点（clientX, Y）にいるキャラ：体の箱に当たった中でいちばん手前。外れても、体の近く（画面で 36px 以内）ならその人
  const ray = new THREE.Raycaster();
  function pickAt(x, y) {
    const r = R.domElement.getBoundingClientRect(); if (!r.width) return null;
    ray.setFromCamera({ x: ((x - r.left) / r.width) * 2 - 1, y: -((y - r.top) / r.height) * 2 + 1 }, cam);
    let best = null, bd = 1e9;
    for (const u of Object.values(S.units)) { if (u.die) continue; const h = ray.intersectObject(u.obj, true)[0]; if (h && h.distance < bd) { bd = h.distance; best = u.id; } }
    if (best) return best;
    let near = null, nd = 36;
    for (const u of Object.values(S.units)) {
      if (u.die) continue;
      for (const yy of [0.2, 0.5, 0.85]) { const p = new V3(u.pos.x, u.h * u.sc * yy, u.pos.z).project(cam), sx = r.left + (p.x + 1) / 2 * r.width, sy = r.top + (1 - p.y) / 2 * r.height, d = Math.hypot(sx - x, sy - y); if (d < nd) { nd = d; near = u.id; } }
    }
    return near;
  }
  function setActive(id) { if (id) mark('turn'); const u = id && S.units[id]; ring.visible = !!u && !u.die; ring.userData.u = u; }

  // ---------- カメラ：全員（頭の上の札の分も）が入る近さを探す ----------
  //   近さは体の数で変えない：いつも 4 対 4 の並び（見えない立ち位置）も入れて決める。1 体の時も 4 体の時と同じ引いた距離
  const EL = CAM_EL, target = new V3(0, 0.9, 0.2);
  function fit() {
    const w = host.clientWidth, h = host.clientHeight; if (!w || !h) return;
    R.setSize(w, h, false); cam.aspect = w / h;
    const maxW = w < 700 ? 104 : 128;
    const top = 1 - (64 + (Object.values(S.units).some((u) => u.look.big) ? 64 : 0)) / (h / 2), bot = -1 + 24 / (h / 2); // 上の札の高さ（ボスの大きなバーの分も）・下の少しのすき間（ボタンは舞台の外）
    const pts = [];
    const H = Math.max(1.8, ...Object.values(S.units).filter((u) => !u.look.big).map((u) => u.h * u.sc));
    // 見えない 4 対 4 の立ち位置（縦の列で 4 行ずつ）：1 体の時も同じ引いた距離にする
    const slotX = colX;
    for (const s of [-1, 1]) for (let i = 0; i < (duel ? (narrow ? 1 : 3) : 4); i++) { const x = s * slotX(i), z = rowZ(i); pts.push([new V3(x, H + 0.15, z), 'head'], [new V3(x + s * hwS, 0, z + 0.4), 'foot'], [new V3(x - s * hwS, 0, z + 0.4), 'foot']); }
    for (const u of Object.values(S.units)) { pts.push([new V3(u.home.x, u.h * u.sc + 0.15, u.home.z), 'head']); const hw = (Math.max(u.half, u.front) + 0.2) * u.sc; pts.push([new V3(u.home.x + hw, 0, u.home.z + 0.4), 'foot'], [new V3(u.home.x - hw, 0, u.home.z + 0.4), 'foot'], [new V3(u.home.x + hw, u.h * u.sc, u.home.z), 'foot'], [new V3(u.home.x - hw, u.h * u.sc, u.home.z), 'foot']); } // 倒れる時は奥か手前へ倒れるので、横のはみ出しは体の幅だけ
    const range = () => { let y0 = 9, y1 = -9, xo = 0; for (const [p, k] of pts) { const q = p.clone().project(cam); y0 = Math.min(y0, q.y); y1 = Math.max(y1, q.y); xo = Math.max(xo, Math.abs(q.x) / (k === 'head' ? hudX : 0.96)); } return { y0, y1, xo }; };
    const place = (d) => { cam.position.set(target.x, target.y + Math.sin(EL) * d, target.z + Math.cos(EL) * d); cam.lookAt(target); cam.updateMatrixWorld(); cam.updateProjectionMatrix(); };
    // 頭の上の札の幅：となりの立ち位置との間（画面の点）から決める。狭い画面では札を細く
    const px = (x, z = 0) => new V3(x, H, z).project(cam).x * w / 2;
    const slotPx = () => { // 同じ行の仲間と敵の間（いちばん奥の行がいちばん狭い）。札は行ごとに上下に分かれるので、横はこの間だけ見る
      const lr = duel ? 0 : 3; let m = Math.abs(px(slotX(lr), rowZ(lr)) - px(-slotX(lr), rowZ(lr)));
      for (const u of Object.values(S.units)) if (!u.look.big) m = Math.min(m, Math.abs(px(u.home.x, u.home.z) - px(-u.home.x, u.home.z)));
      return m;
    };
    let hudX = 1;
    target.set(0, 0.9, 0.2);
    for (let it = 0; it < 2; it++) {
    hudX = duel ? 0.9 : 1 - (S.hudW / 2 + 6) / (w / 2); // 対戦は頭の上の札がない（上の HP の行だけ）
    target.set(0, 0.9, 0.2);
    for (let pass = 0; pass < 3; pass++) {
      const ok = (d) => { place(d); const r = range(); return r.xo <= 1 && r.y1 - r.y0 <= top - bot; };
      let lo = 3, hi = 200; for (let i = 0; i < 24; i++) { const m = (lo + hi) / 2; if (ok(m)) hi = m; else lo = m; }
      place(hi); const r = range();
      // 上下：縦に余る時は列を下の方へ寄せ、上は洞窟の壁と門を見せる（床だけの広い余白を作らない）
      const slack = (top - bot) - (r.y1 - r.y0), low = bot + Math.min(slack, Math.max(0, slack) * 0.18);
      const off = r.y0 - low, worldH = 2 * Math.tan((cam.fov * Math.PI) / 360) * hi;
      target.y += off * worldH / 2 / Math.cos(EL);
      if (pass === 2) place(hi);
    }
    // 札の幅：同じ行の仲間と敵の間まで（縦長は 60px まで：ジグザグのとなりの行の体にかからない幅）
    S.hudW = Math.max(36, Math.min(maxW, narrow ? 60 : maxW, Math.floor(slotPx() - 4)));
    }
    applyHudW();
    S.camBase = cam.position.clone();
    const dist = cam.position.distanceTo(target); scene.fog.near = dist + 12; scene.fog.far = dist + 45; // 遠い時も暗くしすぎない
    hudAnchors();
  }
  const ro = new ResizeObserver(fit); ro.observe(host); fit();

  // 頭の上の札（app.js の .dg-u）の位置

  function bindHud(id, el) { huds[id] = el; applyHudW(); }
  // 札の幅をそろえる（狭い時は .tight で字を小さく。Lv と HP は 1 行のまま）
  function applyHudW() {
    for (const [id, el] of Object.entries(huds)) {
      const u = S.units[id]; if (!u || u.look.big) continue;
      el.style.width = S.hudW + 'px'; el.classList.toggle('tight', S.hudW < 66);
    }
  }
  // 札は立ち位置（マス）ごとに決まった所に固定：立つ位置の真上、その人の背の高さの上。攻撃で動いても札は動かない
  //   バーの下の端をそこにそろえる（状態の札が下にふえても、バーは上下しない）。ボスは画面の上に大きく固定
  function hudAnchors() {
    const w = host.clientWidth, h = host.clientHeight, P = (x, y, z) => { tmp.set(x, y, z).project(cam); return [(tmp.x + 1) / 2 * w, (1 - tmp.y) / 2 * h]; };
    for (const u of Object.values(S.units)) {
      // 見下ろすカメラなので、頭の上（立ち位置の真上）に置く
      const [x, y] = P(u.home.x, u.h * u.sc + 0.12, u.home.z), [, fy] = P(u.home.x, 0, u.home.z), [cx, cy] = P(u.home.x, u.h * u.sc * 0.55, u.home.z);
      u.hud = { x, y, fy, cx, cy };
    }
    // 札は、それぞれの頭のすぐ上（行の高さはそろえない：背の低い人の札がうしろの人にかからないように）
  }
  function placeHuds() {
    const w = host.clientWidth, hh = host.clientHeight, boxes = [];
    for (const [id, el] of Object.entries(huds)) {
      const u = S.units[id]; if (!u || !u.hud) continue;
      const bw = el.offsetWidth; let x, y;
      if (u.look.big) {
        x = (w - bw) / 2; y = 8;
        el.style.setProperty('--nx', Math.round(u.hud.cx - x) + 'px'); el.style.setProperty('--ny', Math.round(u.hud.cy - y) + 'px');
      } else {
        const bar = el.querySelector('.dg-ubar');
        x = u.hud.x - bw / 2; y = u.hud.y - (bar.offsetTop + bar.offsetHeight);
        el.style.setProperty('--body', Math.max(20, u.hud.fy - u.hud.y) + 'px');
      }
      const tf = `translate(${Math.round(x)}px, ${Math.round(y)}px)`;
      if (el._tf !== tf) { el.style.transform = tf; el._tf = tf; }
      boxes.push({ el, u, x, y, w: bw, h: el.offsetHeight });
    }
    // 技の名前の札：自分の札の下（だめなら上）。ほかの人の札にかかる時は、まん中（すき間）の方へ横にずらして、あいた所に出す
    const hit = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
    for (const B of boxes) {
      const tag = B.el.querySelector('.dg-tag'); if (!tag || tag.hidden || B.u.look.big) continue;
      const tw = tag.offsetWidth, th = tag.offsetHeight, cx = B.x + B.w / 2, inward = B.u.home.x < 0 ? 1 : -1;
      const others = boxes.filter((o) => o !== B && !(o.u.die));
      let best = null;
      for (let k = 0; k <= 12 && !best; k++) for (const ty of [B.h + 2, -th - 4]) {
        const tx = Math.max(tw / 2 + 4, Math.min(w - tw / 2 - 4, cx + inward * k * 14)) - cx;
        const r = { x: cx + tx - tw / 2 - 2, y: B.y + ty - 2, w: tw + 4, h: th + 4 };
        if (r.y < 0 || r.y + r.h > hh) continue;
        if (!others.some((o) => hit(r, o))) { best = [tx, ty]; break; }
      }
      if (!best) best = [Math.max(tw / 2 + 4, Math.min(w - tw / 2 - 4, cx)) - cx, B.h + 2];
      const key = best.join(',');
      if (B.el._tg !== key) { B.el.style.setProperty('--tx', Math.round(best[0]) + 'px'); B.el.style.setProperty('--ty', Math.round(best[1]) + 'px'); B.el._tg = key; }
    }
  }

  // ---------- 毎コマ ----------
  let last = null; // 最初のコマの時刻から数える（requestAnimationFrame の時刻と performance.now() のずれで時間が逆に進まないように）
  function frame(now) {
    if (S.dead) return;
    requestAnimationFrame(frame);
    if (last === null) last = now;
    const real = Math.max(0, Math.min(0.05, (now - last) / 1000)); last = now;
    if (S.freeze > 0) S.freeze -= real; // ヒットストップ中は時間を止める
    else if (!S.paused) S.time += real * S.speed;
    const t = S.time;
    for (const w of S.tw.slice()) { const k = Math.min(1, (t - w.t0) / w.dur); w.fn(k); if (k >= 1) { S.tw.splice(S.tw.indexOf(w), 1); w.ok(); } }
    for (const u of Object.values(S.units)) {
      // 向き：短い方へ回る
      let d = u.yawTo - u.yaw; d = Math.atan2(Math.sin(d), Math.cos(d));
      u.yaw += d * Math.min(1, (S.freeze > 0 || S.paused ? 0 : real * S.speed) * 16);
      if (!(S.freeze > 0)) pose(u, t + u.seed);
      // のけぞり（0.3 秒）：後ろへ少し下がって体を反らす。会心は大きく
      let back = 0, lean = u.leanX, flash = 0;
      if (u.react) { const k = (t - u.react.t0) / (u.react.crit ? 0.42 : 0.3); if (k >= 1) u.react = null; else { const a = u.react.light ? 0.4 : u.react.crit ? 1.4 : 1; back = 0.28 * a * bell(k); lean -= 0.32 * a * bell(k); flash = Math.max(0, 1 - k * 2.6) * (u.react && u.react.light ? 0.4 : 1); } }
      if (u.charge) flash = Math.max(flash, u.charge * 0.75); // 力をためる間は赤く脈打つ
      // 倒れこむ（村人と夜の魔物は後ろへ。体の厚みの分だけ上げて、床に入らないように）
      let lift = 0;
      if (u.die && u.kind !== 'mob') { const k = u.die.k, e = k < 0.8 ? ease(k / 0.8) : 1, bo = k >= 0.8 ? Math.sin((k - 0.8) / 0.2 * Math.PI) * 0.06 : 0; lean = -(Math.PI / 2) * e + bo; lift = u.back * Math.sin(-lean); }
      if (u.extra) lean -= u.extra;
      u.lean.rotation.x = lean; u.lean.position.y = lift;
      const fwx = Math.sin(u.baseYaw), fwz = Math.cos(u.baseYaw);
      u.root.position.set(u.pos.x - fwx * back + Math.sin(u.yaw) * u.push, u.hopY, u.pos.z - fwz * back + Math.cos(u.yaw) * u.push);
      u.root.rotation.y = u.yaw;
      // かげ：はねると小さく薄く
      const s = (Math.max(u.half, u.front) * 2.1 + 0.3) * u.sc * (1 - Math.min(0.4, u.hopY * 0.5));
      u.shadow.position.set(u.root.position.x, 0.012, u.root.position.z); u.shadow.scale.set(s, s * 0.8, 1); u.shadow.material.opacity = u.fade;
      // 赤く光る・薄くなる
      if (flash !== u._fl || u.fade !== u._fd) {
        u._fl = flash; u._fd = u.fade;
        for (const { m, col, op, tr } of u.mats) {
          if (col) m.color.setRGB(col.r, col.g * (1 - 0.55 * flash), col.b * (1 - 0.55 * flash)); // 赤くする：緑と青をへらす（暗い洞窟でも色がとばない）
          m.transparent = tr || u.fade < 1; m.opacity = op * u.fade; m.depthWrite = u.fade > 0.5;
        }
      }
    }
    const ru = ring.userData.u; if (ru) { ring.position.set(ru.pos.x, 0.02, ru.pos.z); ring.visible = !ru.die; const s = ru.sc * (0.9 + Math.sin(t * 6) * 0.05); ring.scale.setScalar(s); }
    // 画面ゆれ
    if (S.camBase) { cam.position.copy(S.camBase); if (S.shake > 0.002) { cam.position.x += (Math.random() - 0.5) * S.shake; cam.position.y += (Math.random() - 0.5) * S.shake * 0.6; S.shake *= Math.pow(0.0008, real); } else S.shake = 0; }
    R.render(scene, cam);
    placeHuds();
    if (S.onFrame) S.onFrame();
  }
  requestAnimationFrame(frame);

  return {
    S, cam, perform, hurt, die, setActive, bindHud, wait, intro, banner, pickAt, summon, // cam は確かめ用（体と札の重なりを数で見る）
    set speed(v) { S.speed = v; },
    resume() { S.paused = false; },
    settle: () => Promise.all(S.pending),
    dispose() { S.dead = true; ro.disconnect(); R.dispose(); R.domElement.remove(); },
  };
}

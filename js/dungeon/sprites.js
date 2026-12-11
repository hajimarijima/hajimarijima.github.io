// ダンジョンの仲間・敵の絵：島の 3D の模型（js/character.js・js/farm3d.js・js/mobs.js・js/nightfoes.js）を、
//   正面を向いた 1 枚の絵（PNG の dataURL）にして使う。仲間も敵も顔が見えるように正面を向く。
//   絵は 1 度作ったら覚えておく（同じ見た目・向きはもう作らない）。
import * as THREE from 'three';
import { makeCharacter, setTool, setShield, skinTexture, animate, setArmor } from '../character.js';
import { dress, holdPose, thicken, GEAR } from './gear.js';
import { makeAnimal } from '../farm3d.js';
import { makeMob } from '../mobs.js';
import { makeFoe } from '../nightfoes.js';
import { makeBoss } from './bossmodels.js';

const W = 192, H = 224; // 絵の大きさ（表示は半分くらい）
let R = null, scene = null, cam = null;
const cache = new Map();

function setup() {
  if (R) return;
  R = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
  R.setPixelRatio(1); R.setSize(W, H, false);
  R.outputColorSpace = THREE.SRGBColorSpace;
  R.setClearColor(0x000000, 0);
  scene = new THREE.Scene();
  scene.add(new THREE.HemisphereLight(0xfff6e8, 0x5a5070, 1.25));
  const sun = new THREE.DirectionalLight(0xffffff, 1.6); sun.position.set(2.5, 4, 5); scene.add(sun);
  cam = new THREE.PerspectiveCamera(24, W / H, 0.1, 100);
}

// 弓（村人の弓使い用）：茶色の箱で弧を作り、白い弦を張る
function makeBow() {
  const g = new THREE.Group();
  const wood = new THREE.MeshLambertMaterial({ color: 0x8a5a32 }), str = new THREE.MeshLambertMaterial({ color: 0xf2efe6 });
  for (let i = -3; i <= 3; i++) { const b = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.12, 0.05), wood); const a = i / 3; b.position.set(0, a * 0.33, 0.09 * (1 - a * a)); b.rotation.x = -a * 0.7; g.add(b); }
  const s = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.66, 0.012), str); g.add(s);
  return g;
}

// 箱の模型の大きさを測って、カメラを合わせる
function frame(obj) {
  const box = new THREE.Box3().setFromObject(obj);
  const size = box.getSize(new THREE.Vector3()), c = box.getCenter(new THREE.Vector3());
  const h = Math.max(size.y, size.x * H / W * 0.92) * 1.12;
  const dist = h / 2 / Math.tan((cam.fov * Math.PI) / 360);
  cam.position.set(c.x, c.y + h * 0.1, c.z + dist);
  cam.lookAt(c.x, c.y, c.z);
}

const waitImg = (img) => new Promise((ok) => { if (!img || (img.complete && img.naturalWidth)) return ok(); img.addEventListener('load', ok, { once: true }); img.addEventListener('error', ok, { once: true }); setTimeout(ok, 4000); });

// look：rules.js の look。face：'right'（仲間）か 'left'（敵）
export async function spriteOf(look, face = 'right') {
  const key = JSON.stringify(look) + face;
  if (cache.has(key)) return cache.get(key);
  const p = (async () => {
    setup();
    const holder = new THREE.Group();
    let obj, fwd = 'z'; // 模型の正面：村人・ゾンビなどは +z、動物・夜の魔物は +x
    if (look.kind === 'villager') {
      const url = `skins/skin_${String(look.skin).padStart(3, '0')}.png`;
      obj = makeCharacter(url);
      if (look.gear) {
        // 役職の鎧・武器・盾・弓（js/dungeon/gear.js）。戦闘の舞台と同じ構え
        dress(obj, look.gear);
        animate(obj, 'idle', 0);
        holdPose(obj, 'idle', 0);
        const P = obj.userData.parts;
        if (look.gear === 'sword' || look.gear === 'knight') { P.rarm.rotation.x = -0.55; P.hand.rotation.set(0, 0, 0); if (P.tool) P.tool.rotation.x = Math.PI / 2 - 0.3; }
        if (look.armor && Object.keys(look.armor).length) setArmor(obj, { ...((GEAR[look.gear] || {}).armor || {}), ...look.armor }); // 冒険で着ている防具
        if (look.tint) for (const t of [P.tool, P.bow]) if (t) t.traverse((o) => { if (o.isMesh && o.material && o.material.color) { const c = o.material.color, l = c.r * 0.3 + c.g * 0.55 + c.b * 0.15; if (l > 0.35) { o.material = o.material.clone(); o.material.color.set(look.tint).multiplyScalar(0.6 + l * 0.5); } } }); // 作った武器の色（明るい所＝刃や玉だけ）
      } else {
        if (look.tool === 'bow') { const b = makeBow(); b.position.set(0, -0.02, 0.02); obj.userData.parts.hand.add(b); }
        else if (look.tool) setTool(obj, look.tool);
        // 道具を少し前へ出して構える
        const P = obj.userData.parts; P.rarm.rotation.x = -0.55; P.larm.rotation.x = -0.15;
        if (P.tool) P.tool.rotation.x = Math.PI / 2 - 0.3;
        if (look.shield) setShield(obj, true); // 鍛冶屋は盾を持つ（左手の前）
      }
      const tex = skinTexture(url);
      for (let i = 0; i < 80 && !(tex.image && tex.image.complete && tex.image.naturalWidth); i++) await new Promise((ok) => setTimeout(ok, 50)); // TextureLoader は読みこみ後に image を入れる
      await waitImg(tex.image);
      tex.needsUpdate = true; // 読みこみ終わった絵を GPU へ送る（まだなら黒くなる）
    } else if (look.kind === 'animal') { obj = makeAnimal(look.animal); fwd = 'x'; }
    else if (look.kind === 'mob') { obj = makeMob(look.mob); thicken(obj); obj.scale.setScalar(1); }
    else if (look.kind === 'boss3') { obj = makeBoss(look.boss); } // 大ボス・レイドのボス（正面 +z）
    else { obj = makeFoe(look.foe); fwd = 'x'; }
    // 正面を向かせて顔を見せる（役職えらび・報酬・出る仲間のカードもアイコンも）
    const base = fwd === 'z' ? 0 : -Math.PI / 2;
    obj.rotation.y = base;
    holder.add(obj);
    // ボス：頭に金の王冠（箱を輪に並べる）
    if (look.big && look.kind !== 'boss3') {
      obj.updateMatrixWorld(true);
      const bb = new THREE.Box3().setFromObject(obj), c = bb.getCenter(new THREE.Vector3());
      const gold = new THREE.MeshLambertMaterial({ color: 0xf2c440, emissive: 0x3a2a00 }), gem = new THREE.MeshLambertMaterial({ color: 0xe0303a });
      const crown = new THREE.Group(), r = Math.min(bb.max.x - bb.min.x, bb.max.z - bb.min.z) * 0.22, s = r * 0.5;
      for (let i = 0; i < 8; i++) { const t = (i / 8) * Math.PI * 2; const b = new THREE.Mesh(new THREE.BoxGeometry(s, s * (i % 2 ? 1 : 1.8), s * 0.5), gold); b.position.set(Math.cos(t) * r, s * (i % 2 ? 0.5 : 0.9), Math.sin(t) * r); b.rotation.y = -t; crown.add(b); }
      const band = new THREE.Mesh(new THREE.BoxGeometry(s * 0.3, s * 0.7, s * 0.7), gem); band.position.set(fwd === 'x' ? r + s * 0.2 : 0, s * 0.5, fwd === 'x' ? 0 : r + s * 0.2); crown.add(band); // 宝石は顔の側
      crown.position.set(c.x, bb.max.y - s * 0.2, c.z); crown.rotation.y = obj.rotation.y; holder.add(crown);
    }
    scene.add(holder);
    obj.updateMatrixWorld(true);
    frame(holder);
    R.render(scene, cam);
    const url = R.domElement.toDataURL('image/png');
    scene.remove(holder);
    return url;
  })();
  cache.set(key, p);
  return p;
}

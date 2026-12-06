// 遊ぶの「持ち物だけ」の時（js/play/invonly.js）に、入り口の「村」タイルから開く村の 3D。
//   js/play/village.js の村（広場と十字の通り・20 人の家・パン屋・レモンティー屋）を出して、自分の村人がタップした所へ歩くだけ。
//   釣り・宝探し・おてつだいなど、ほかの遊びは出さない。config.village.on の時だけ読みこむ（three.js もこの時だけ）。
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { buildVillage, openVillageHouse } from './village.js';
import { makeHero, place, walkTo, tickHero } from './hero.js';

export function mountVillage(stage, { config, villager, villagers }) {
  const v = villager || { key: 'sample', display: '見本の村人', skin: 7 };
  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  stage.prepend(renderer.domElement);
  const V = buildVillage({ config, villagers });
  const camera = new THREE.PerspectiveCamera(45, 1, 0.1, 400);
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true; controls.enablePan = false; controls.maxPolarAngle = 1.36; controls.minDistance = 4; controls.maxDistance = 90;
  const H = makeHero(v); V.scene.add(H.ch);
  const msg = stage.querySelector('.pmsg');
  const tag = document.createElement('div'); tag.className = 'nametag ptag'; tag.textContent = v.display || ''; stage.append(tag);
  const mark = new THREE.Mesh(new THREE.RingGeometry(0.18, 0.28, 20), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, depthWrite: false }));
  mark.rotation.x = -Math.PI / 2; V.scene.add(mark);
  // 案内は 3 秒で消す（看板・名札の前に残らない）
  let sayTimer = 0;
  const say = (t) => { if (!msg) return; msg.textContent = t; msg.hidden = !t; clearTimeout(sayTimer); if (t) sayTimer = setTimeout(() => { if (msg.textContent === t) { msg.textContent = ''; msg.hidden = true; } }, 3000); };
  const clock = new THREE.Clock();
  function reset() {
    place(H, V.start.x, V.start.z, V.start.yaw); H.ch.position.y = V.floorAt(V.start.x, V.start.z);
    const K2 = stage.clientWidth < stage.clientHeight ? 1.4 : 1;
    camera.position.set(V.start.x + 1.5, 1 + 13 * K2, V.start.z + 13 * K2); controls.target.set(V.start.x, 1, V.start.z - 1);
    say('タップした所へ歩きます');
  }
  function walk(x, z) {
    const to = V.nearestWalkable(x, z);
    const path = to && V.findPath({ x: H.ch.position.x, z: H.ch.position.z }, to);
    if (!path) { say('そこへは行けないみたい'); return; }
    mark.position.set(to.x, V.floorAt(to.x, to.z) + 0.02, to.z); mark.material.opacity = 0.85; mark.userData.t0 = clock.getElapsedTime();
    H.turnTo = null; walkTo(H, path, () => {}); say('');
  }
  // タップ（ドラッグと分ける）
  const ray = new THREE.Raycaster(), ndc = new THREE.Vector2(), ground = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  let down = null;
  renderer.domElement.addEventListener('pointerdown', (e) => { down = { x: e.clientX, y: e.clientY, t: performance.now() }; });
  renderer.domElement.addEventListener('pointerup', (e) => {
    if (!down || Math.hypot(e.clientX - down.x, e.clientY - down.y) > 8 || performance.now() - down.t > 600) { down = null; return; }
    down = null;
    const r = renderer.domElement.getBoundingClientRect();
    ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(ndc, camera);
    const m = V.tap && V.tap(ray.ray); if (m) { say(m); return; } // 競技場のラインの看板は押すと切りかえ
    const hs = V.houseAt && V.houseAt(ray.ray); if (hs) { openVillageHouse(hs.v, config); return; } // 家を押すと家の中
    const p =ray.ray.intersectPlane(ground, new THREE.Vector3()); if (p) walk(p.x, p.z);
  });
  function resize() { const w = stage.clientWidth, h = stage.clientHeight; if (!w || !h) return; renderer.setSize(w, h); camera.aspect = w / h; camera.updateProjectionMatrix(); }
  addEventListener('resize', resize);
  const _f = new THREE.Vector3(), _v = new THREE.Vector3();
  let last = 0;
  const api = { V, H, camera, controls, walk, camLock: false };
  function frame() {
    const t = clock.getElapsedTime(), dt = Math.min(0.05, t - last); last = t;
    tickHero(H, dt, t);
    H.ch.position.y = V.floorAt(H.ch.position.x, H.ch.position.z);
    if (mark.material.opacity > 0) mark.material.opacity = Math.max(0, 0.85 - (t - mark.userData.t0) * 0.6);
    if (!api.camLock) { _f.set(H.ch.position.x, 1, H.ch.position.z - 1).sub(controls.target).multiplyScalar(Math.min(1, dt * 3)); controls.target.add(_f); camera.position.add(_f); }
    controls.update(); V.follow(controls.target);
    renderer.render(V.scene, camera);
    H.ch.updateMatrixWorld(); _v.set(0, 2.45, 0).applyMatrix4(H.ch.matrixWorld).project(camera);
    const r = renderer.domElement;
    tag.style.transform = `translate(${(_v.x * 0.5 + 0.5) * r.clientWidth}px, ${(-_v.y * 0.5 + 0.5) * r.clientHeight}px) translate(-50%, -100%)`;
    tag.hidden = _v.z > 1;
  }
  api.start = () => { resize(); reset(); renderer.setAnimationLoop(frame); };
  api.stop = () => { renderer.setAnimationLoop(null); H.path = []; say(''); };
  return api;
}

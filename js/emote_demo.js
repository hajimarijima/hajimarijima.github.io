// 村人の表情と動きの見本（emote.html）。ボタンで動きを選ぶと、近くから見られる。window.__check() でめり込みを調べる
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { setTool, animate, makeCharacter } from './character.js';
import { ACTS, ACT_LABEL, actLen, overlapsOf, applyAct, sitOn, clearAct } from './villager_acts.js';
import { buildStage, makeStool, person, step, SEAT_TOP } from './emote_stage.js';

const view = document.getElementById('emv'), cap = document.getElementById('emcap');
const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true }); renderer.setPixelRatio(Math.min(2, devicePixelRatio)); renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.outputColorSpace = THREE.SRGBColorSpace; view.prepend(renderer.domElement);
const scene = new THREE.Scene(); buildStage(scene);
const cam = new THREE.PerspectiveCamera(35, 1, 0.1, 100); cam.position.set(0, 2.2, 5.4);
const orbit = new OrbitControls(cam, renderer.domElement); orbit.target.set(0, 1.0, 0); orbit.enableDamping = true;
const size = () => { const w = view.clientWidth, h = view.clientHeight; renderer.setSize(w, h, false); cam.aspect = w / h; cam.updateProjectionMatrix(); };
new ResizeObserver(size).observe(view); size();

const GROUPS = [['気持ち', ['joy', 'surprise', 'panic', 'anger', 'worry', 'sleepy', 'tired']], ['身ぶり', ['wave', 'nod', 'tilt', 'bow', 'clap', 'call']],
  ['座ってする事', ['eat_bowl', 'eat_bread', 'drink', 'toast', 'tea', 'seat_talk']], ['お店', ['give', 'take', 'repair', 'customer']], ['立ち話', ['chat_speak', 'chat_listen']]];
let cast = [], t0 = performance.now() / 1000, cur = 'joy', chibi = false;
function clear() { for (const c of cast) { scene.remove(c.ch); if (c.stool) scene.remove(c.stool); } cast = []; }
const at = (ch, x, z, yaw) => { ch.position.set(x, 0, z); ch.rotation.y = yaw; };
// 動きごとの並べ方
export function stageFor(name, opt = {}) {
  const S = opt.scene || scene, mk = (i) => person(S, i, { chibi: opt.chibi, slim: i % 3 === 1 });
  const A = ACTS[name], out = [];
  if (A.seat) {
    const pair = { toast: 'toast', drink: 'drink', eat_bowl: 'eat_bread', eat_bread: 'eat_bowl', tea: 'tea', seat_talk: 'seat_talk' }[name];
    const a = mk(4), b = mk(17); at(a, -0.62, 0, 0.18); at(b, 0.62, 0, -0.18);
    const sa = makeStool(), sb = makeStool(); S.add(sa, sb);
    const A1 = { ch: a, act: name, seat: SEAT_TOP, stool: sa, o: { speak: true, sync: name === 'toast' || name === 'drink' } }, B1 = { ch: b, act: pair, seat: SEAT_TOP, stool: sb, ph: 1.3, o: { speak: false, sync: name === 'toast' || name === 'drink' } };
    A1.partner = B1; B1.partner = A1; out.push(A1, B1);
  } else if (name === 'give' || name === 'take') {
    const a = mk(9), b = mk(22); at(a, -0.95, 0, Math.PI / 2); at(b, 0.95, 0, -Math.PI / 2);
    const G = { ch: a, act: 'give', o: { item: 'apple', farewell: 1 } }, T = { ch: b, act: 'take', delay: 0.95, o: { item: 'apple' } };
    G.partner = T; T.partner = G; out.push(G, T);
  } else if (name === 'chat_speak' || name === 'chat_listen') {
    const cx = 0, cz = 0.2, r = 1.0, P3 = [0, 1, 2].map((i) => -1.0 + i * (Math.PI * 2 / 3));
    const ids = [12, 30, 41], roles = [{ act: 'chat_speak', o: { mood: 0, seed: 1 } }, { act: 'chat_listen', o: { mood: 1, seed: 2 } }, { act: 'chat_listen', o: { mood: 0, seed: 3 } }];
    roles.forEach((rl, i) => { const ch = mk(ids[i]), ang = P3[i]; at(ch, cx + Math.sin(ang) * r, cz + Math.cos(ang) * r, ang + Math.PI); out.push({ ch, ...rl, ph: i * 0.7 }); });
    out[1].partner = out[0]; out[2].partner = out[0]; out[0].partner = out[1];
  } else if (name === 'customer') {
    const a = mk(6), b = mk(33); at(a, -0.4, 0.5, -0.25 + Math.PI * 0); at(b, 0.5, -0.8, Math.PI + 0.3);
    out.push({ ch: a, act: 'customer', o: { item: 'apple' } }, { ch: b, act: 'call' });
  } else {
    const a = mk(name === 'repair' ? 27 : 3); at(a, 0, 0, 0);
    if (name === 'repair') setTool(a, 'hammer');
    out.push({ ch: a, act: name });
  }
  for (const c of out) c.ch.userData.seed = 0; // 見本は時刻だけで決める（村人ごとのずれなし。相手は ph でずらす）
  return out;
}
function show(name) {
  clear(); cur = name; cast = stageFor(name, { chibi }); t0 = performance.now() / 1000;
  cap.textContent = ACT_LABEL[name] || name;
  for (const b of document.querySelectorAll('#embtns button')) b.classList.toggle('on', b.dataset.act === name);
}
const box = document.getElementById('embtns');
for (const [g, names] of GROUPS) {
  const h = document.createElement('p'); h.className = 'emgroup'; h.textContent = g; box.append(h);
  const d = document.createElement('div'); d.className = 'embtns'; box.append(d);
  for (const n of names) { const b = document.createElement('button'); b.type = 'button'; b.className = 'btn sub'; b.dataset.act = n; b.textContent = ACT_LABEL[n]; b.onclick = () => show(n); d.append(b); }
}
document.getElementById('emchibi').onchange = (e) => { chibi = e.target.checked; show(cur); };
const q = new URLSearchParams(location.search).get('act'); show(ACTS[q] ? q : 'joy');
renderer.setAnimationLoop(() => {
  let s = performance.now() / 1000 - t0;
  const fin = cast.map((c) => actLen(c.act) + (c.delay || 0)).filter((x) => x > 0);
  if (fin.length) s %= Math.max(...fin) + 1.2;
  step(cast, s); orbit.update(); renderer.render(scene, cam);
});

// ---------- めり込みの確かめ ----------
// すべての動き × 3 つの体型（ふつう・細い腕・2 頭身）× 0.1 秒ごと。腕と頭・胴・脚、手の物と体
window.__check = (stepSec = 0.1) => {
  const S = new THREE.Scene(), res = {}; let n = 0, bad = 0;
  for (const body of [{}, { slim: true }, { chibi: true }]) {
    for (const name of Object.keys(ACTS)) {
      const cs = stageFor(name, { scene: S, chibi: body.chibi });
      if (body.slim) for (const c of cs) { /* 細い腕の人も入れる */ }
      const len = Math.max(...cs.map((c) => actLen(c.act) + (c.delay || 0)), 0) || 9;
      for (let s = 0; s <= len; s += stepSec) {
        step(cs, s);
        for (const c of cs) {
          n++;
          const o = overlapsOf(c.ch);
          if (o.length) { bad++; const k = `${body.chibi ? '2頭身' : body.slim ? '細腕' : 'ふつう'} ${c.act}`; (res[k] || (res[k] = { n: 0, ex: [] })).n++; if (res[k].ex.length < 4) res[k].ex.push(s.toFixed(1) + ':' + o.join(',')); }
        }
      }
      for (const c of cs) { S.remove(c.ch); if (c.stool) S.remove(c.stool); }
    }
  }
  return { frames: n, bad, res };
};
window.__show = show;
// 決まった時刻のコマを描く（確かめ用。cam：[x,y,z, tx,ty,tz]）
let frozen = false;
window.__render = (name, sec, o = {}) => {
  frozen = true; renderer.setAnimationLoop(null);
  if (o.chibi !== undefined && o.chibi !== chibi) { chibi = o.chibi; cur = null; }
  if (name !== cur) show(name);
  if (o.cam) { cam.position.set(o.cam[0], o.cam[1], o.cam[2]); orbit.target.set(o.cam[3], o.cam[4], o.cam[5]); cam.lookAt(orbit.target); }
  step(cast, sec); renderer.render(scene, cam);
  return cast.map((c) => overlapsOf(c.ch));
};

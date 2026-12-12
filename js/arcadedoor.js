// トップの島（index.html）のゲームセンター：建物を押すと遊ぶのゲーセンタブ（play.html?tab=arcade）へ。
//   ログインしていない人には「ログインすると遊べる」。ゲーセンのタブを開いたあとでトップにもどると、
//   自分の村人がゲームセンターの入口の前に出てきて、カメラもそこへ寄る（印は sessionStorage の arcade.back。js/play/main.js が付ける）。
//   施設を押すとカード（js/facilitycard.js）とは別。ゲームセンターはカードを出さずに直接ゲーセンへ行く。
import * as THREE from 'three';
import { whoami } from './mine.js';

// buildVillage の戻り（V）と、トップでの置き方（村のまん中 C）から、建物の箱と入口の前の所を作る（まとめる前に呼ぶ）
export function arcadeSpot(V) {
  const g = V && V.extras && V.extras.arcade && V.extras.arcade.group;
  if (!g) return null;
  g.updateWorldMatrix(true, true);
  const box = new THREE.Box3().setFromObject(g);
  // 入口は建物の正面（+z の向きを建物の向きで回す）。正面の壁から少し前
  const q = new THREE.Quaternion(); g.getWorldQuaternion(q);
  const f = new THREE.Vector3(0, 0, 1).applyQuaternion(q); f.y = 0; f.normalize();
  const c = box.getCenter(new THREE.Vector3()), half = Math.abs(f.x) > Math.abs(f.z) ? (box.max.x - box.min.x) / 2 : (box.max.z - box.min.z) / 2;
  return { box, door: { x: c.x + f.x * (half + 2.2), z: c.z + f.z * (half + 2.2) }, face: Math.atan2(f.x, f.z) };
}

// ray がゲームセンターの建物に当たるなら、その遠さ。当たらなければ null
const _p = new THREE.Vector3();
export function arcadeHit(ray, spot) { return spot && ray.intersectBox(spot.box, _p) ? ray.origin.distanceTo(_p) : null; }

// テニスコート（競技場の外・北東の 2 面）：押すと遊ぶのテニスタブへ。ログインしていない人には「ログインすると遊べる」
//   コートは競技場の模型の中でまとめてあるので、競技場の寸法（dims.TX・TZ。柵は ±17 × ±5・高さ 3）から箱を作る（まとめる前に呼ぶ）
export function tennisSpot(V) {
  const S = V && V.stadium, d = S && S.dims;
  if (!S || !S.group || !d || d.TX == null) return null;
  S.group.updateWorldMatrix(true, false);
  const box = new THREE.Box3(), v = new THREE.Vector3();
  for (const x of [-17, 17]) for (const y of [0, 3]) for (const z of [-5, 5]) box.expandByPoint(v.set(d.TX + x, y, d.TZ + z).applyMatrix4(S.group.matrixWorld));
  return { box };
}
export async function goTennis(say) {
  const W = await whoami().catch(() => null);
  if (!W || !W.villager) { if (say) say('ログインすると遊べる'); return; }
  const keep = new URLSearchParams(location.search), q = new URLSearchParams();
  for (const k of ['village', 'extras', 'demo-me', 'demo-k', 'tennis']) if (keep.has(k)) q.set(k, keep.get(k));
  q.set('tab', 'tennis');
  location.href = 'play.html?' + q.toString();
}

// 押した：ログインしていればゲーセンタブへ。していなければ一言
export async function goArcade(say) {
  const W = await whoami().catch(() => null);
  if (!W || !W.villager) { say('ログインすると遊べる'); return; }
  const keep = new URLSearchParams(location.search), q = new URLSearchParams();
  for (const k of ['village', 'extras', 'demo-me', 'demo-k']) if (keep.has(k)) q.set(k, keep.get(k)); // 確かめ用の切りかえは持っていく
  q.set('tab', 'arcade');
  location.href = 'play.html?' + q.toString();
}

// ゲーセンからもどった時だけ true（印は 1 回で消す）
export function arcadeBack() {
  try { if (sessionStorage.getItem('arcade.back') !== '1') return false; sessionStorage.removeItem('arcade.back'); return true; } catch (e) { return false; }
}

// 画面の下に短く出す一言（トップには決まった置き場がないので、ここで作る）
export function townSay(text) {
  let el = document.querySelector('.arcsay');
  if (!el) {
    el = document.createElement('div'); el.className = 'arcsay'; el.setAttribute('role', 'status');
    Object.assign(el.style, { position: 'fixed', left: '50%', bottom: '88px', transform: 'translateX(-50%)', zIndex: 2000, background: '#fff', color: '#c0186a', fontWeight: '800', fontSize: '15px', padding: '9px 18px', borderRadius: '999px', whiteSpace: 'nowrap', boxShadow: '0 0 0 4px rgba(255,120,190,.45),0 3px 10px rgba(0,0,0,.25)', pointerEvents: 'none' });
    document.body.append(el);
  }
  el.textContent = text; el.hidden = false; clearTimeout(el._t); el._t = setTimeout(() => { el.hidden = true; }, 2600);
}

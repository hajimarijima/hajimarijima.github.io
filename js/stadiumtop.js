// 島のトップ（js/town.js の 3D）の競技場で、決まった時間に村人が試合をする（ためし・管理者だけ）。
//   js/town.js が、管理者（W.me.staff）か手元（localhost）の時だけ読み込む。ほかの人には何も変わらない（js/townevents.js と同じ出し分け）。
//   試合の中身は遊ぶの「村」と同じ js/play/stadiumgames.js（日本時間 9・12・15・18・21 時。サッカー・かけっこ・テニス・リレー・ラグビー・野球）。
//   トップの家並み（js/village_top.js）は 遊びの単位 × VS を C に置いたもの。なので試合の人・ボールは「位置 C・大きさ VS」の組に入れて、
//   中は遊びの単位のまま動かす（道さがし・当たり・床の高さは家並みを作った buildVillage の物をそのまま使う。道の板だけトップは 1/4 の高さ）。
//   村人：data/villagers.json の家並みの住人（admin は出さない）。トップで歩いている本人がその場から競技場へ歩いて行き（本人は隠す）、帰りは同じ所へもどって本人にもどる。
//   札：競技場の上に 1 行（「サッカー 前半　赤 2 - 1 青」など）。結果は 1 行（勝った組・MVP）で、端末の中（localStorage）に残して競技場のカードの「今日の試合」に出す。
//   ためし：?stadiumtest=1（=soccer などで競技を選ぶ）・?stadiumhour=13（その時刻として動かす）・?stadiumat=play（入場を飛ばす）。?stadium=0 で出さない（手元）
import * as THREE from 'three';
import { CSS2DObject } from 'three/addons/renderers/CSS2DRenderer.js';
import { VS } from './play/village.js';
import { startStadiumGames } from './play/stadiumgames.js';
import { saveStadiumResult } from './facilitycard.js';

const CSS = `.stad-top{font:800 14px/1.3 "BIZ UDPGothic","Yu Gothic",sans-serif;color:#fff;background:linear-gradient(#2c3a52,#1c2638);border:2px solid #f2c81e;border-radius:999px;padding:4px 12px 5px;white-space:nowrap;pointer-events:none;box-shadow:0 2px 0 #0f1520,0 3px 10px rgba(0,0,0,.28);max-width:min(420px,88vw);overflow:hidden;box-sizing:border-box}
@media (max-width:400px){.stad-top{font-size:13px;padding:3px 10px 4px}}`;
function addCss() { if (document.getElementById('stad-top-css')) return; const s = document.createElement('style'); s.id = 'stad-top-css'; s.textContent = CSS; document.head.append(s); }

const NEAR = 230; // これより遠い時は試合の人を描かない（動きだけ進める）・札も出さない

export function startStadiumTop({ VT, people }) {
  const T = window.TOWN; if (!T || !T.scene || !VT || !VT.games || T.stadiumGames) return null;
  addCss();
  const GC = VT.games, C = VT.center, scene = T.scene;
  // 試合の組：中は遊びの単位（トップ＝ C ＋ 遊びの単位 × VS）
  const group = new THREE.Group(); group.name = 'stadium-games'; group.position.set(C.x, 0, C.z); group.scale.setScalar(VS); scene.add(group); group.updateMatrixWorld(true);
  const toTop = (p) => ({ x: C.x + p.x * VS, z: C.z + p.z * VS });
  const toPlay = (x, z) => ({ x: (x - C.x) / VS, z: (z - C.z) / VS });
  // 床の高さ：競技場・テニスコートの床はそのまま、道の板はトップでは 1/4（js/village_top.js の FLAT）
  const floorAt = (x, z) => Math.max(GC.padAt(x, z), GC.floorAt(x, z) * (GC.flat ?? 0.25));

  // 札（競技場の屋根の上に 1 行）
  const box = GC.box, mid = box.getCenter(new THREE.Vector3());
  // 札は包み（CSS2D が位置を決める）の中。ほかの札と重なる時は、中の札を上へずらす（ずらしきれない時は隠す。競技場の札がいちばん後回し）
  const wrap = document.createElement('div'); wrap.style.pointerEvents = 'none';
  const el = document.createElement('div'); el.className = 'stad-top'; el.style.visibility = 'hidden'; el.style.position = 'relative'; wrap.append(el);
  const lab = new CSS2DObject(wrap); lab.position.set(mid.x, box.max.y + 2.2, mid.z); scene.add(lab);
  let text = '', near = true, lift = 0, clash = false;
  const fit = () => { el.style.fontSize = ''; let fs = parseFloat(getComputedStyle(el).fontSize) || 14; while (el.scrollWidth > el.clientWidth + 0.5 && fs > 10) { fs -= 0.5; el.style.fontSize = fs + 'px'; } };
  const showBar = () => { const on = !!text && near; el.style.visibility = on && !clash ? 'visible' : 'hidden'; lab.visible = on; };
  // 重なりを見る相手：画面の札（CSS2D）のうち、見えている物すべて（出来事の看板・吹き出し・建物の名札・村人の名札）
  const nameTags = new Set();
  const hit = (a, b, m = 3) => a.left < b.right + m && a.right > b.left - m && a.top < b.bottom + m && a.bottom > b.top - m;
  const labelRects = () => {
    const root = T.labels && T.labels.domElement; if (!root) return [];
    const out = [];
    for (const n of root.children) {
      if (n === wrap || n.style.display === 'none' || nameTags.has(n)) continue;
      for (const e of n.classList.length ? [n] : n.children) { // 包みの中の札も
        if (nameTags.has(e) || e.style.visibility === 'hidden' || e.hidden) continue; // getComputedStyle は重いので、札に書いた隠し方だけを見る
        const r = e.getBoundingClientRect(); if (r.width > 0 && r.height > 0) out.push(r);
      }
    }
    return out;
  };
  const unclash = () => {
    if (!text || !near || !lab.visible) return;
    const area = (T.labels && T.labels.domElement.getBoundingClientRect()) || { top: 0 };
    const rs = labelRects();
    el.style.top = '0px'; let r = el.getBoundingClientRect(), up = 0;
    for (let k = 0; k < 12; k++) { // 重なる札の上へ、順に持ち上げる
      const o = rs.find((q) => hit({ left: r.left, right: r.right, top: r.top - up, bottom: r.bottom - up }, q)); if (!o) break;
      up = r.bottom - o.top + 4;
    }
    const top = r.top - up, still = rs.some((q) => hit({ left: r.left, right: r.right, top, bottom: r.bottom - up }, q));
    clash = still || top < area.top + 44; // 地図の上のはし（日数などの札）にかかる時も隠す
    lift = clash ? 0 : up; el.style.top = -lift + 'px';
    showBar();
  };
  const bar = { el, host() {}, tick() {}, set(t) { if (t === text) return; text = t; el.textContent = t; showBar(); if (t) fit(); }, get text() { return text; } };

  // トップで歩いている村人（本人）
  const byKey = new Map((people || []).map((p) => [p.v.key, p]));
  const isAdmin = (v) => !!(v && (v.staff || /winter0203/i.test(String(v.key || '') + String(v.name || '') + String(v.display || ''))));
  // 本人がいる所から来る（寝ている・家の中・ほかの事をしている人は家の前から）。家並みの道さがしの届く所だけ
  const startAt = (v) => {
    const p = byKey.get(v.key); if (!p || p.away || !p.pos || !p.ch || p.ch.visible === false) return null;
    if (p.mode === 'sleep' || p.mode === 'gohome' || p.photo || p.emote || p.party || p.visit || p.talk || p.chat) return null;
    const q = toPlay(p.pos.x, p.pos.z);
    if (!GC.walkable(q.x, q.z)) return null; // 家並みの外（森・浜など）や物の上なら家の前から
    return q;
  };
  let others = []; // 試合に出ていない村人の位置（遊びの単位）。試合の人が歩いている間だけ、数コマに 1 回作る
  let othersAt = 0;
  const updateOthers = (now) => {
    if (now - othersAt < 200) return; othersAt = now;
    const g = api.game; if (!g || g.state === 'gone' || !api.actors.some((a) => a.on && !a.seat && a.path.length)) { others = []; return; }
    others = []; for (const p of people || []) if (!p.away && p.ch && p.ch.visible && p.pos) others.push(toPlay(p.pos.x, p.pos.z));
  };
  const coarse = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;
  const small = coarse || innerWidth < 700;
  const api = startStadiumGames({
    scene: group, K: GC.K, STAD: GC.STAD, stadium: GC.stadium, houses: GC.houses,
    findPath: GC.findPath, nearestWalkable: GC.nearestWalkable, walkable: GC.walkable, floorAt,
    manual: true, bar, startAt, skip: isAdmin,
    // トップで歩いている村人（試合に出ていない人）へ踏みこまない（体 2 つ分。遊びの単位）
    blockedBy: (nx, nz, x, z) => { for (const q of others) { const dn = Math.hypot(nx - q.x, nz - q.z); if (dn < 0.85 && dn < Math.hypot(x - q.x, z - q.z)) return true; } return false; },
    limits: small ? { fans: 6, visitors: 6, idle: 0 } : { fans: 12, visitors: 12, idle: 6 },
    // 本人を隠す：体と、名札・吹き出し（CSS2D は親が隠れても出るので、札そのものを隠す）
    onAway: (a) => { const p = byKey.get(a.v.key); if (!p) return; p.away = true; p.ch.visible = false; p.hidTags = []; p.ch.traverse((x) => { if (x.isCSS2DObject && x.visible) { x.visible = false; p.hidTags.push(x); } }); if (p.labelObj && p.labelObj.visible) { p.labelObj.visible = false; if (!p.hidTags.includes(p.labelObj)) p.hidTags.push(p.labelObj); } if (p.bubble) p.bubble.hidden = true; },
    onBack: (a) => { const p = byKey.get(a.v.key); if (!p) return; p.away = false; for (const x of p.hidTags || []) x.visible = true; p.hidTags = null; p.ch.visible = true; },
    onResult: (r) => saveStadiumResult(r),
  });
  // 毎コマ：カメラが遠い時は描かない（動きだけ）
  let last = 0, frame = 0;
  const loop = (now) => {
    requestAnimationFrame(loop);
    if (now - last < 15) return; last = now; // 画面の更新より速くは回さない
    const cp = T.camera.position, d = Math.hypot(cp.x - mid.x, cp.z - mid.z);
    const n = d <= NEAR; if (n !== near) { near = n; showBar(); }
    group.visible = near;
    // 札の重なりは 0.2 秒ごとに見る
    try { updateOthers(now); api.tick(!near); if (now - frame > 200) { frame = now; unclash(); } } catch (e) { console.warn('stadium top', e); }
  };
  requestAnimationFrame(loop);
  // 確かめ用：overlaps() は競技場の札とほかの札の重なりの数（見えている時だけ）
  T.stadiumGames = { api, group, bar, toTop, toPlay, get text() { return text; }, get lift() { return lift; }, get hidden() { return clash; }, overlaps: () => (el.style.visibility === 'visible' ? labelRects().filter((q) => hit(el.getBoundingClientRect(), q, 0)).length : 0) };
  return T.stadiumGames;
}

// 村（EXTRAS）の「病気・体調不良」：やさしめ。死なない・少し遅く歩く・ときどきくしゃみ・お店のお仕事はお休み。
//   治し方：病院で診てもらう（院長・医師・看護師がいなければ待合で待つと治る）／薬局で薬を買う（薬剤師がいなければ自動の売り場）／1〜2 日で自然に治る。
//   予防：家で寝る・ごはんを食べると、次の日かかりにくい。
//   テストの間は localStorage（village.sick.v1）だけに書く（サーバーには書かない）。コインもテスト用の財布。
//   つなぎ：js/play/main.js が村（V.extras がある時）でこのファイルを読み、毎コマ tick を呼ぶ。歩く速さは hero.js の H.sickMul。
import * as THREE from 'three';

// ---------- 数字はここだけ（あとで調整する） ----------
export const SICK = {
  RATE: 0.04,              // 1 日にかかる確率（4%。3〜5% のまん中）
  SLEEP_MUL: 0.5,          // 前の日に家で寝た → 確率 ×0.5
  FOOD_MUL: 0.7,           // 前の日にごはんを食べた → 確率 ×0.7（両方で 4% → 1.4%）
  COOLDOWN_DAYS: 7,        // 1 人につき多くても週 1 回（治ってからではなく、かかった日から 7 日）
  NEWBIE_DAYS: 7,          // 島に来て 7 日以内の人はかからない
  NATURAL_DAYS: [1, 2],    // 何もしなくても 1〜2 日で治る
  SPEED_MUL: 0.7,          // 歩く速さ ×0.7
  SNEEZE_SEC: [6, 11],     // くしゃみの間（秒）
  HOSPITAL_WAIT_SEC: 10,   // 病院：お医者さんがいない時の待合の時間（秒）
  HOSPITAL_STAFF_SEC: 4,   // 病院：お医者さんがいる時の時間（秒）
  HOSPITAL_FEE: 5,         // 病院：お医者さんがいる時の診察代（いない時は無料）
  HOSPITAL_PAY: 4,         // 　〃　そのうち診た人（院長・医師・看護師）へ
  MEDICINE_PRICE: 3,       // 薬局：薬の値段
  PHARMACIST_PAY: 1,       // 　〃　薬剤師がいる時、その人へ
  TEST_COINS: 20,          // テスト用の財布のはじめのコイン
};
const KEY = 'village.sick.v1';

// ---------- 日づけと、決まった乱数 ----------
const DAY_MS = 864e5;
const dayOfDate = (d) => Math.floor((d.getTime() - d.getTimezoneOffset() * 6e4) / DAY_MS);
const dayOfStr = (s) => { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s || ''); return m ? dayOfDate(new Date(+m[1], +m[2] - 1, +m[3])) : null; };
function hash01(str) { let h = 2166136261; for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); } h ^= h >>> 15; h = Math.imul(h, 2246822507); h ^= h >>> 13; return (h >>> 0) / 4294967296; }

// ---------- しくみ（画面なし。テストからも使う） ----------
export function makeSickModel({ villagers = [], me = null, staff = {}, storage = (typeof localStorage !== 'undefined' ? localStorage : null), now = () => new Date() } = {}) {
  let S = null;
  try { S = JSON.parse((storage && storage.getItem(KEY)) || 'null'); } catch (e) { S = null; }
  if (!S || S.v !== 1) S = { v: 1, dayOff: 0, coins: SICK.TEST_COINS, people: {}, earned: {} };
  const save = () => { try { if (storage) storage.setItem(KEY, JSON.stringify(S)); } catch (e) { /* 入らなくてもよい */ } };
  const today = () => dayOfDate(now()) + S.dayOff;
  const list = [...villagers.filter((v) => v && v.key), ...(me && me.key && !villagers.some((v) => v && v.key === me.key) ? [me] : [])];
  const P = (key) => (S.people[key] ||= { checked: null, from: null, until: null, last: null, sleep: null, ate: null });
  const joinedOf = (v) => { const d = dayOfStr(v && v.joined); return d == null ? null : d; };
  // その日の確率（前の日に寝た・食べたで下がる）
  const rateOn = (key, d) => { const p = P(key); return SICK.RATE * (p.sleep === d - 1 ? SICK.SLEEP_MUL : 1) * (p.ate === d - 1 ? SICK.FOOD_MUL : 1); };
  const canCatch = (v, d) => {
    const p = P(v.key), j = joinedOf(v);
    if (j != null && d - j < SICK.NEWBIE_DAYS) return false;           // 来て 1 週間以内
    if (p.last != null && d - p.last < SICK.COOLDOWN_DAYS) return false; // 週 1 回まで
    if (p.until != null && d < p.until) return false;                    // もうかかっている
    return true;
  };
  const sickDays = (key, d) => SICK.NATURAL_DAYS[0] + Math.floor(hash01('days:' + key + ':' + d) * (SICK.NATURAL_DAYS[1] - SICK.NATURAL_DAYS[0] + 1));
  const catchOn = (key, d) => { const p = P(key); p.from = d; p.last = d; p.until = d + sickDays(key, d); };
  // まだ見ていない日を 1 日ずつ見る（最大 14 日分）
  function roll() {
    const d = today();
    for (const v of list) {
      const p = P(v.key);
      let s = p.checked == null ? d : Math.max(p.checked + 1, d - 13);
      for (; s <= d; s++) if (canCatch(v, s) && hash01('sick:' + v.key + ':' + s) < rateOn(v.key, s)) catchOn(v.key, s);
      p.checked = d;
    }
    save();
  }
  const isSick = (key) => { const p = P(key), d = today(); return p.from != null && p.until != null && d >= p.from && d < p.until; };
  const daysLeft = (key) => (isSick(key) ? P(key).until - today() : 0);
  const cure = (key) => { const p = P(key); if (p.from != null) p.until = Math.min(p.until ?? today(), today()); save(); };
  const names = (k) => (Array.isArray(staff[k]) ? staff[k] : staff[k] ? [staff[k]] : []).filter(Boolean);
  const doctors = () => [...names('director'), ...names('doctors'), ...names('nurses')];
  const pharmacists = () => names('pharmacists');
  const pay = (who, n) => { if (who) S.earned[who] = (S.earned[who] || 0) + n; };
  roll();
  return {
    S, today, roll, isSick, daysLeft, rateOn: (key) => rateOn(key, today() + 1), canCatch: (key) => { const v = list.find((x) => x.key === key) || { key }; return canCatch(v, today() + 1); },
    // お店のお仕事：かぜの日はお休み（収入 0）
    workOk: (key) => !isSick(key), incomeMul: (key) => (isSick(key) ? 0 : 1),
    sickCount: () => list.filter((v) => isSick(v.key)).length,
    doctors, pharmacists,
    hospitalFee: () => (doctors().length ? SICK.HOSPITAL_FEE : 0),
    // 病院で治す（お医者さんがいれば診察代を払い、診た人にコイン）
    hospital(key) { const fee = this.hospitalFee(); if (S.coins < fee) return { ok: false, why: 'コインが足りません' }; const ds = doctors(); S.coins -= fee; if (ds.length) pay(ds[Math.floor(hash01('doc:' + key + ':' + today()) * ds.length)], SICK.HOSPITAL_PAY); cure(key); return { ok: true, fee }; },
    // 薬局で薬を買う（薬剤師がいればその人にコイン）
    medicine(key) { if (S.coins < SICK.MEDICINE_PRICE) return { ok: false, why: 'コインが足りません' }; const ph = pharmacists(); S.coins -= SICK.MEDICINE_PRICE; if (ph.length) pay(ph[0], SICK.PHARMACIST_PAY); cure(key); return { ok: true, fee: SICK.MEDICINE_PRICE }; },
    sleep(key) { P(key).sleep = today(); save(); }, eat(key) { P(key).ate = today(); save(); },
    // テスト用
    makeSick(key) { catchOn(key, today()); save(); }, cure, nextDay() { S.dayOff += 1; roll(); },
    resetTest() { S.dayOff = 0; S.coins = SICK.TEST_COINS; S.people = {}; S.earned = {}; roll(); },
  };
}

// ---------- 見た目（3D）：マスク・頭の上の小さなしずく・くしゃみの息・治った時の光 ----------
const lam = (c, o = {}) => new THREE.MeshLambertMaterial({ color: c, ...o });
function boxAt(g, x0, x1, y0, y1, z0, z1, m) { const b = new THREE.Mesh(new THREE.BoxGeometry(x1 - x0, y1 - y0, z1 - z0), m); b.position.set((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2); b.castShadow = true; g.add(b); return b; }
// 頭の箱（頭の向きの中で）
function headBox(head) {
  head.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(head.matrixWorld).invert(), box = new THREE.Box3(), tmp = new THREE.Box3();
  head.traverse((o) => { if (!o.isMesh || !o.geometry || o.userData.sick) return; if (!o.geometry.boundingBox) o.geometry.computeBoundingBox(); tmp.copy(o.geometry.boundingBox).applyMatrix4(new THREE.Matrix4().multiplyMatrices(inv, o.matrixWorld)); box.union(tmp); });
  return box;
}
// マスク：顔の下半分（目にはかからない）。顔の面にぴったり付けて、ひだ 2 本・耳ひも
function makeMask(hb) {
  const g = new THREE.Group(); g.userData.sick = true;
  const W = hb.max.x - hb.min.x, Hh = hb.max.y - hb.min.y, D = hb.max.z - hb.min.z, z0 = hb.max.z, T = W * 0.06;
  const WHITE = lam(0xfbfbf6), PLEAT = lam(0xe2e4de), STRAP = lam(0xf0f0ea);
  const x0 = hb.min.x + W * 0.14, x1 = hb.max.x - W * 0.14, y0 = hb.min.y + Hh * 0.1, y1 = hb.min.y + Hh * 0.44;
  boxAt(g, x0, x1, y0, y1, z0, z0 + T, WHITE);
  for (const k of [0.33, 0.66]) { const y = y0 + (y1 - y0) * k; boxAt(g, x0 + W * 0.02, x1 - W * 0.02, y - Hh * 0.018, y + Hh * 0.018, z0 + T, z0 + T * 1.6, PLEAT); }
  // 耳ひも：マスクの左右のはしから、顔の横の面にそって後ろへ
  const ys = y1 - Hh * 0.05, s = W * 0.035;
  for (const sx of [-1, 1]) {
    const xe = sx < 0 ? hb.min.x : hb.max.x;
    boxAt(g, Math.min(xe, sx < 0 ? x0 : x1), Math.max(xe, sx < 0 ? x0 : x1), ys - s, ys + s, z0, z0 + T * 0.7, STRAP);              // 顔の前（はしまで）
    boxAt(g, sx < 0 ? xe - T * 0.7 : xe, sx < 0 ? xe : xe + T * 0.7, ys - s, ys + s, z0 - D * 0.55, z0 + T * 0.7, STRAP);        // 顔の横
  }
  g.traverse((o) => { o.userData.sick = true; });
  return g;
}
// 頭の上の小さなマーク：青いしずく（球＋とがり。光の当たる白い点で立体に）
function makeDrop() {
  const g = new THREE.Group(); g.userData.sick = true;
  const BLUE = lam(0x5fb4f0, { emissive: 0x1a4a70, emissiveIntensity: 0.25 });
  const ball = new THREE.Mesh(new THREE.SphereGeometry(0.11, 14, 10), BLUE); g.add(ball);
  const tip = new THREE.Mesh(new THREE.ConeGeometry(0.095, 0.16, 14), BLUE); tip.position.y = 0.11; g.add(tip);
  const hl = new THREE.Mesh(new THREE.SphereGeometry(0.03, 8, 6), lam(0xffffff, { emissive: 0xffffff, emissiveIntensity: 0.6 })); hl.position.set(-0.04, 0.03, 0.085); g.add(hl);
  g.traverse((o) => { o.userData.sick = true; if (o.isMesh) o.castShadow = true; });
  return g;
}
const PUFF_G = new THREE.IcosahedronGeometry(1, 1); // 息のつぶ（少し角のある丸）
const STAR_G = new THREE.OctahedronGeometry(1, 0);

// ---------- 画面の部品 ----------
const CSS = `
.sk-chip{position:absolute;left:10px;top:10px;z-index:5;display:flex;align-items:center;gap:6px;padding:5px 11px;border-radius:999px;background:rgba(255,255,255,.94);color:#2a3a4a;font:700 13px/1.2 system-ui,sans-serif;white-space:nowrap;box-shadow:0 2px 6px rgba(0,0,0,.18);pointer-events:none}
.sk-chip b{color:#2f86c8}
.sk-test{position:absolute;right:8px;top:8px;z-index:5;display:flex;flex-direction:column;align-items:stretch;gap:4px;padding:6px;border-radius:12px;background:rgba(255,255,255,.9);box-shadow:0 2px 8px rgba(0,0,0,.18);font:700 12px/1.2 system-ui,sans-serif;color:#33414e}
.sk-test summary{cursor:pointer;white-space:nowrap;list-style:none;text-align:center}
.sk-test summary::-webkit-details-marker{display:none}
.sk-test .row{display:grid;grid-template-columns:1fr 1fr;gap:4px;margin-top:4px}
.sk-test button{border:0;border-radius:8px;padding:6px 8px;background:#eaf4fb;color:#24557a;font:700 12px/1.2 system-ui,sans-serif;white-space:nowrap;cursor:pointer}
.sk-test .note{white-space:nowrap;font-weight:600;font-size:11px;color:#55636f;text-align:center;margin-top:2px}
.sk-go{position:absolute;left:50%;bottom:136px;transform:translateX(-50%);z-index:6;display:flex;align-items:center;gap:8px;padding:11px 26px;border:0;border-radius:999px;color:#fff;font:900 17px/1 system-ui,sans-serif;white-space:nowrap;cursor:pointer}
.sk-go.hos{background:linear-gradient(#ff7a7a,#e03a3a);box-shadow:0 5px 0 #9a1f1f,0 8px 18px rgba(0,0,0,.3)}
.sk-go.pha{background:linear-gradient(#4fd08a,#1f9e4f);box-shadow:0 5px 0 #0f5a2c,0 8px 18px rgba(0,0,0,.3)}
.sk-go i{display:inline-block;width:18px;height:18px;position:relative;background:#fff;border-radius:4px}
.sk-go i:before,.sk-go i:after{content:"";position:absolute;background:currentColor;left:50%;top:50%;transform:translate(-50%,-50%)}
.sk-go.hos i{color:#e03a3a}.sk-go.pha i{color:#1f9e4f}
.sk-go i:before{width:12px;height:4px}.sk-go i:after{width:4px;height:12px}
.sk-wait{position:absolute;left:50%;bottom:130px;transform:translateX(-50%);z-index:6;width:min(320px,calc(100% - 24px));padding:10px 14px 12px;border-radius:14px;background:rgba(255,255,255,.96);box-shadow:0 4px 14px rgba(0,0,0,.22);font:700 14px/1.3 system-ui,sans-serif;color:#2a3a4a;text-align:center}
.sk-wait p{margin:0 0 6px;white-space:nowrap}
.sk-wait small{display:block;margin-top:6px;font-weight:600;font-size:11px;color:#66737e;white-space:nowrap}
.sk-bar{height:10px;border-radius:6px;background:#e3edf3;overflow:hidden}
.sk-bar span{display:block;height:100%;width:0;border-radius:6px;background:linear-gradient(90deg,#6cc6ff,#3a9be0)}
.sk-say{position:absolute;left:0;top:0;z-index:3;padding:2px 8px;border-radius:10px;background:#fff;color:#2f86c8;font:900 13px/1.3 system-ui,sans-serif;white-space:nowrap;box-shadow:0 2px 5px rgba(0,0,0,.2);pointer-events:none}
.sk-chip[hidden],.sk-test[hidden],.sk-go[hidden],.sk-wait[hidden],.sk-say[hidden]{display:none}
@media (max-width:520px){.sk-chip{font-size:12px;padding:4px 9px}.sk-test button{padding:5px 6px;font-size:11px}}
`;
function addCss() { if (document.getElementById('sk-css')) return; const s = document.createElement('style'); s.id = 'sk-css'; s.textContent = CSS; document.head.append(s); }

// main.js から：V（村）・H（自分の村人）・me（自分）・villagers・config・stage・camera・renderer・tag（名札）・walkTo（hero.js）・say
export function attachSickness({ V, H, me, villagers, config, stage, camera, renderer, tag, walkTo, say = () => {} }) {
  addCss();
  const cfg = (config && config.village && config.village.sickness) || {};
  const M = makeSickModel({ villagers, me, staff: cfg.staff || {} });
  const key = (me && me.key) || 'sample';
  const host = stage || document.body;
  const lay = V.info.layout, K = V.K;
  // 入口の前の点（遊びの単位）。病院の正面は南 +z、薬局の正面は北 -z
  const HOS_DOOR = { x: lay.hospital.x, z: lay.hospital.z + 9.6 * K, yaw: 0, inYaw: Math.PI };
  const PHA_DOOR = { x: lay.pharmacy.x, z: lay.pharmacy.z - 6.6 * K, yaw: Math.PI, inYaw: 0 };

  const el = (tagn, cls, html) => { const e = document.createElement(tagn); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; };
  const chip = el('div', 'sk-chip'); chip.hidden = true; host.append(chip);
  const sayEl = el('div', 'sk-say', 'くしゅん！'); sayEl.hidden = true; host.append(sayEl);
  const goH = el('button', 'sk-go hos', '<i></i><span>診てもらう</span>'); goH.type = 'button'; goH.hidden = true; host.append(goH);
  const goP = el('button', 'sk-go pha', `<i></i><span>薬を買う ${SICK.MEDICINE_PRICE} コイン</span>`); goP.type = 'button'; goP.hidden = true; host.append(goP);
  const wait = el('div', 'sk-wait', '<p></p><div class="sk-bar"><span></span></div><small></small>'); wait.hidden = true; host.append(wait);
  const test = el('details', 'sk-test', `<summary>体調テスト</summary><div class="row"><button data-a="sick">病気にする</button><button data-a="cure">治す</button><button data-a="day">日付を進める</button><button data-a="reset">はじめから</button><button data-a="sleep">家で寝る</button><button data-a="eat">ごはん</button></div><div class="note"></div>`);
  test.hidden = true; host.append(test);
  const note = test.querySelector('.note');

  // 3D：マスクとしずく（頭に付ける）
  const parts = H.ch.userData.parts, head = parts.head;
  const hb = headBox(head);
  const mask = makeMask(hb); mask.visible = false; head.add(mask);
  const drop = makeDrop(); drop.visible = false; head.add(drop);
  // しずくは頭の右上（名札とかさならない）
  const dropBase = new THREE.Vector3(hb.max.x + 0.16, hb.max.y - 0.02, (hb.min.z + hb.max.z) / 2 + (hb.max.z - hb.min.z) * 0.2);
  drop.position.copy(dropBase);
  const fx = []; // 息・光
  const scene = V.scene;
  const sneeze = { next: 0, at: -9 };
  let busy = null, seen = 0, lastT = 0;

  const sick = () => M.isSick(key);
  function refresh() {
    const s = sick();
    mask.visible = s; drop.visible = s;
    H.sickMul = s ? SICK.SPEED_MUL : 1;
    if (s) { const n = M.daysLeft(key); chip.innerHTML = `<b>かぜ</b><span>あと ${n} 日・お店のお仕事はお休み</span>`; }
    note.textContent = `${M.today() - dayOfDate(new Date()) ? `+${M.today() - dayOfDate(new Date())} 日・` : ''}コイン ${M.S.coins}・あすの確率 ${(M.rateOn(key) * 100).toFixed(1)}%・かぜ ${M.sickCount()} 人`;
  }
  const flash = (t) => say(t);
  test.addEventListener('click', (e) => {
    const a = e.target && e.target.dataset && e.target.dataset.a; if (!a) return;
    if (a === 'sick') { M.makeSick(key); flash('かぜをひきました（テスト）'); sneeze.next = lastT + 1.2; }
    else if (a === 'cure') { M.cure(key); flash('治しました（テスト）'); sparkle(); }
    else if (a === 'day') { M.nextDay(); flash(sick() ? `次の日：かぜ あと ${M.daysLeft(key)} 日` : '次の日になりました'); }
    else if (a === 'reset') { M.resetTest(); flash('テストの記録を消しました'); }
    else if (a === 'sleep') { M.sleep(key); flash('家でぐっすり寝ました（あすはかかりにくい）'); }
    else if (a === 'eat') { M.eat(key); flash('ごはんを食べました（あすはかかりにくい）'); }
    refresh();
  });

  // 入口へ歩いて、中へ（村人を隠す）→ 待つ → 出てくる
  function goIn(door, secs, label, sub, done) {
    const to = V.nearestWalkable(door.x, door.z), path = to && V.findPath({ x: H.ch.position.x, z: H.ch.position.z }, to);
    if (!path) { say('そこへは行けないみたい'); return; }
    busy = { phase: 'walk', door, secs, label, sub, done, t0: 0 };
    H.turnTo = null;
    walkTo(H, path, () => { if (!busy) return; busy.phase = 'turn'; H.turnTo = door.inYaw; H.onTurned = () => { if (busy) { busy.phase = 'in'; busy.t0 = lastT; H.ch.visible = false; wait.hidden = false; wait.querySelector('p').textContent = label; wait.querySelector('small').textContent = sub; } }; });
  }
  function comeOut() {
    const b = busy; busy = null; wait.hidden = true; H.ch.visible = true;
    H.yaw = b.door.yaw; H.ch.rotation.y = b.door.yaw; H.turnTo = null;
    const r = b.done(); refresh(); sparkle(); say(r);
  }
  goH.onclick = () => {
    if (busy) return;
    const fee = M.hospitalFee(); if (M.S.coins < fee) { say('コインが足りません'); return; }
    const staff = M.doctors().length;
    goIn(HOS_DOOR, staff ? SICK.HOSPITAL_STAFF_SEC : SICK.HOSPITAL_WAIT_SEC, '待合で待っています', staff ? `診察代 ${fee} コイン` : '院長・医師・看護師は募集中（無料）', () => { const r = M.hospital(key); return r.ok ? 'なおりました！ 元気いっぱい' : r.why; });
  };
  goP.onclick = () => {
    if (busy) return;
    if (M.S.coins < SICK.MEDICINE_PRICE) { say('コインが足りません'); return; }
    goIn(PHA_DOOR, 2.5, '薬を選んでいます', M.pharmacists().length ? '薬剤師さんが選んでくれます' : '薬剤師は募集中（自動の売り場）', () => { const r = M.medicine(key); return r.ok ? `薬を飲んで、なおりました！（-${r.fee} コイン）` : r.why; });
  };

  // 治った時の光：小さな黄色い八面体が体のまわりから上へ
  function sparkle() {
    const p = H.ch.position;
    for (let i = 0; i < 10; i++) {
      const m = new THREE.Mesh(STAR_G, lam(0xffe066, { emissive: 0xffc23a, emissiveIntensity: 0.6, transparent: true }));
      const a = (i / 10) * Math.PI * 2, r = 0.55 + (i % 2) * 0.2;
      m.position.set(p.x + Math.cos(a) * r, p.y + 0.4 + (i % 3) * 0.35, p.z + Math.sin(a) * r); m.scale.setScalar(0.07);
      scene.add(m); fx.push({ m, t0: lastT, life: 1.3, v: new THREE.Vector3(0, 1.1, 0), spin: 4 + i, kind: 'star' });
    }
  }
  // くしゃみ：頭が前へ「くっ」と動き、口の前から白い息のつぶ
  const _q = new THREE.Vector3(), _f = new THREE.Vector3();
  function doSneeze() {
    sneeze.at = lastT;
    H.ch.updateMatrixWorld(true);
    _q.set((hb.min.x + hb.max.x) / 2, hb.min.y + (hb.max.y - hb.min.y) * 0.28, hb.max.z + 0.12).applyMatrix4(head.matrixWorld);
    _f.set(Math.sin(H.yaw), 0, Math.cos(H.yaw));
    for (let i = 0; i < 7; i++) {
      const m = new THREE.Mesh(PUFF_G, lam(0xffffff, { emissive: 0xdfe8ee, emissiveIntensity: 0.55, transparent: true, opacity: 0.9, depthWrite: false }));
      m.position.copy(_q); m.scale.setScalar(0.05);
      const side = (i - 3) * 0.16, up = 0.15 + (i % 3) * 0.12;
      const v = new THREE.Vector3(_f.x + Math.cos(H.yaw) * side, up, _f.z - Math.sin(H.yaw) * side).multiplyScalar(1.6 + (i % 2) * 0.5);
      scene.add(m); fx.push({ m, t0: lastT + 0.18, life: 0.9, v, spin: 3, kind: 'puff' });
    }
    sayEl.hidden = false; sayEl.dataset.t = String(lastT);
  }

  // 村のタブを離れたら、ボタン・札を消す（中にいる時は外へ出す）
  setInterval(() => {
    if (performance.now() - seen < 400) return;
    goH.hidden = goP.hidden = chip.hidden = test.hidden = sayEl.hidden = true;
    if (busy && busy.phase === 'in') comeOut(); else if (busy) { busy = null; wait.hidden = true; }
  }, 200);

  const _v = new THREE.Vector3();
  const SHOW_TEST = typeof location !== 'undefined' && /[?&]sicktest=1\b/.test(location.search || '');
  let lastDay = M.today();
  refresh();
  function tick(t, dt) {
    seen = performance.now(); lastT = t;
    if (M.today() !== lastDay) { lastDay = M.today(); M.roll(); refresh(); } // 0 時をまたいだら
    test.hidden = !SHOW_TEST; // 「体調テスト」の札は ?sicktest=1 の時だけ（本番では出さない）
    const s = sick();
    chip.hidden = !s;
    // 入口の前のボタン（かぜの時だけ。中にいる間は出さない）
    const p = H.ch.position, near = (d) => Math.hypot(p.x - d.x, p.z - d.z) < 4.2 * K;
    goH.hidden = !s || !!busy || !near(HOS_DOOR);
    goP.hidden = !s || !!busy || !near(PHA_DOOR);
    if (busy && busy.phase === 'in') {
      H.path = []; // 中にいる間は歩かない
      const k = Math.min(1, (t - busy.t0) / busy.secs);
      wait.querySelector('.sk-bar span').style.width = (k * 100).toFixed(1) + '%';
      if (k >= 1) comeOut();
    }
    if (tag && !H.ch.visible) tag.hidden = true;
    // くしゃみ
    if (s && H.ch.visible) {
      if (!sneeze.next || sneeze.next < t - 30) sneeze.next = t + 2;
      if (t >= sneeze.next) { doSneeze(); sneeze.next = t + SICK.SNEEZE_SEC[0] + Math.random() * (SICK.SNEEZE_SEC[1] - SICK.SNEEZE_SEC[0]); }
      const k = t - sneeze.at;
      // 0〜0.18 秒：息をすって少し上へ、0.18〜0.5 秒：前へ「くっ」
      const nod = k < 0 ? 0 : k < 0.18 ? -0.18 * (k / 0.18) : k < 0.32 ? -0.18 + 0.58 * ((k - 0.18) / 0.14) : k < 0.7 ? 0.4 * (1 - (k - 0.32) / 0.38) : 0;
      head.rotation.x += nod;
      drop.position.copy(dropBase); drop.position.y += Math.sin(t * 3) * 0.04;
    }
    // くしゃみの吹き出し（頭の横・1 行）
    if (!sayEl.hidden) {
      const k = t - Number(sayEl.dataset.t || 0);
      if (k > 1.1 || !s) sayEl.hidden = true;
      else {
        // 口の前（顔の向き +z）の少し上。画面で口より右なら左はし、左なら右はしを合わせる（顔にかぶせない）
        H.ch.updateMatrixWorld(); head.updateMatrixWorld(true);
        _q.set((hb.min.x + hb.max.x) / 2, hb.min.y + (hb.max.y - hb.min.y) * 0.3, hb.max.z).applyMatrix4(head.matrixWorld).project(camera);
        _v.set((hb.min.x + hb.max.x) / 2, hb.min.y + (hb.max.y - hb.min.y) * 0.3, hb.max.z + 0.7).applyMatrix4(head.matrixWorld).project(camera);
        const r = renderer.domElement, right = _v.x >= _q.x;
        sayEl.style.transform = `translate(${(_v.x * 0.5 + 0.5) * r.clientWidth}px, ${(-_v.y * 0.5 + 0.5) * r.clientHeight}px) translate(${right ? '0' : '-100%'}, -100%)`;
      }
    }
    // 息・光
    for (let i = fx.length - 1; i >= 0; i--) {
      const f = fx[i], k = (t - f.t0) / f.life;
      if (k < 0) { f.m.visible = false; continue; }
      f.m.visible = true;
      f.m.position.addScaledVector(f.v, dt);
      if (f.kind === 'puff') { f.v.multiplyScalar(Math.max(0, 1 - dt * 2.2)); f.m.scale.setScalar(0.035 + k * 0.09); f.m.material.opacity = 0.9 * (1 - k); }
      else { f.m.rotation.y += f.spin * dt; f.m.scale.setScalar(0.07 * (1 - Math.max(0, k - 0.6) * 2.5)); f.m.material.opacity = 1 - Math.max(0, k - 0.6) * 2.5; }
      if (k >= 1) { scene.remove(f.m); f.m.material.dispose(); fx.splice(i, 1); }
    }
  }
  const api = { M, tick, refresh, sneeze: doSneeze, sparkle, doors: { hospital: HOS_DOOR, pharmacy: PHA_DOOR }, key, get busy() { return busy; } };
  return api;
}

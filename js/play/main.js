// 遊ぶ（play.html）：自分の村人が島の浜と森で遊ぶ。釣り・宝探し・毎日のおてつだい。
// 自分の村人は js/mine.js（DM で届く専用のリンク）。記録は js/play/store.js（本番は受け口の Worker、見本はその場だけ）。
// つながっていない人は、見本の村人が釣りをしているのを見るだけ（「DM で『住みたい』と送ると…」の案内）。
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { nav, esc, showError, load } from '../common.js';
import { icon } from '../icons.js';
import { setTool, holdCan, setArmor } from '../character.js';
import { whoami, atName, faceEl, withDemo, api, apiBase } from '../mine.js';
import { buildScene, tickScene, fadeLeaves, WATER_Y, setWet } from './scene.js';
import { makeHero, reachOf, place, walkTo, tickHero, faceTo, rodTip } from './hero.js';
import { makeStore } from './store.js';
import { pickCatch, biteDelay, judgeHook, sizeWord, CHORES, jstHour, isNight, leftOf, leftWord, msToReset, beepInterval, beepPitch, detectWord, DETECT } from './rules.js';
import { makeDetector, holdDetector, coilPos, makeBeeper } from './detector.js';
import { makeBag } from './bag.js';
import { TIER_LOOK, gearStats, gearBoost, stoneIcon, kitLook, caveIsOpen, gardenCfg, toolFx } from '../workshop.js';
import { makeCave } from './cave.js';
import { makeFarm } from './farm.js'; // 野菜畑と直売所（テスト。config.farming.garden.on の時だけ）
import { makeTrade } from './trade.js';
import { loadGenderTags, pickedGender, withGender } from './gender.js'; // 前に選んだ性別を見た目に入れる（選ぶ欄は出さない）

nav('play.html');
const $ = (id) => document.getElementById(id);

async function main() {
  const W = await whoami();
  const config = W.config || (await load('config'));
  const items = config.items || {};
  const guest = !W.villager;
  const life = await load('life').catch(() => ({}));
  // 洞窟（3 つ目の島の山）：毎日の更新が state.cave に開いた日を書くまで「探索」は出さない。見本だけ ?cave=1 で開いた形を見られる
  const stateJ = await load('state').catch(() => ({}));
  const caveDemo = W.mode === 'demo' && new URLSearchParams(location.search).get('cave') === '1';
  const cave = caveDemo ? { open: 1, floor: 2, prog: 40, need: 160 } : (stateJ && stateJ.cave) || null;
  const caveOn = caveIsOpen(cave);
  let v = W.villager || { key: 'sample', display: '見本の村人', skin: 7 };
  // 性別・MBTI を選ぶ（ログインした人と見本。js/play/gender.js）：web で選んだ性別がまだ島に入っていなくても、村人を作る前に入れて見せる
  const meSet = (W.me && W.me.settings) || {};
  if (!guest) { await loadGenderTags(); const g = pickedGender(v, meSet); if (g && g !== v.gender) v = withGender(v, g); }
  const L = (life && life[v.key]) || {};
  const store = makeStore(W, L), P = store.P;
  let day = await store.today();

  // ---------- 上の欄：だれが遊んでいるか ----------
  const who = $('whobox');
  if (guest) {
    who.innerHTML = `<div class="pguest card"><p><b>DM で「${esc(config.joinWord || '住みたい')}」と送ると、ログイン用の ID が届きます。</b>ID でログインすると、自分の村人で遊べます。今は見本の村人が釣りをしているのを見られます。</p>` +
      `<div class="pg-btns"><a class="btn" href="login">${icon('log-in', { size: 18 })}<span>ID でログイン</span></a><a class="btn sub" href="./?join=dm">${icon('send', { size: 18 })}<span>DM の案内</span></a><a class="btn sub" href="play?demo-me=1">見本で遊ぶ</a></div>` +
      (W.error ? `<p class="err">${esc(W.error)}</p>` : '') + '</div>';
  } else {
    who.innerHTML = `<div class="pwho"><span class="pw-face"></span><span class="pw-t"><b>${esc(atName(v))}${config.mayorVote && config.mayorVote.winner && config.mayorVote.winner === v.key ? '<span class="pw-mayor" style="margin-left:6px;padding:1px 7px;border-radius:999px;background:#c8902a;color:#fff;font-size:12px;white-space:nowrap">村長</span>' : ''}</b><small>Lv${L.level || 1}${W.mode === 'demo' ? '・<span class="demo">見本（保存しません）</span>' : ''}</small></span><a class="pw-me" href="${withDemo('me')}">自分の村人</a></div>`;
    who.querySelector('.pw-face').append(faceEl(v, 40));
    // 性別・MBTI を選ぶ欄（mountGender）は出さない（本人の希望 12/7）。前に選んだ値は上の pickedGender で見た目に入れたまま、ほかの画面もそのまま読む
  }

  // ---------- 3D ----------
  const stage = $('stage');
  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  stage.prepend(renderer.domElement);
  const S = buildScene();
  const camera = new THREE.PerspectiveCamera(45, 1, 0.1, 200);
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true; controls.enablePan = false; controls.maxPolarAngle = 1.36; controls.minDistance = 5; controls.maxDistance = 34;
  const H = makeHero(v);
  S.scene.add(H.ch);
  // 道具ごとの届く所（体と道具がいちばん前へ出る所）。物の半分にこれを足した所に立つ
  const REACH = { tree: reachOf(H, 'chop', CHORES.tree.tool), rock: reachOf(H, 'dig', CHORES.rock.tool), bush: reachOf(H, 'gather', CHORES.bush.tool), field: reachOf(H, 'water', CHORES.field.tool) };
  REACH.field = { ...REACH.field, front: Math.min(REACH.field.front, 0.35) }; // じょうろの口は畑の上へ出す（低い畑なので体だけ外にいればよい）
  const HALF = { tree: 0.5, rock: 0.5, bush: 0.63, field: 1.1 }; // 畑は枠の外まで // しげみは実の粒が面から出ている分まで
  window.PLAY = { S, H, REACH, camera, controls, renderer, v }; // v：ゲーセンの島ダッシュで自分のスキンを使う // 確かめ用
  const rodKind = 'rod:' + ((/^(stone|iron|gold|diamond)_fishing_rod$/.exec(((L.inv || []).find((s) => s && /fishing_rod$/.test(s.item)) || {}).item || '') || [])[1] || 'wood');

  // 浮きと糸
  const bob = new THREE.Group();
  const bm = (c) => new THREE.MeshLambertMaterial({ color: c });
  const bb = (w, h, d, m, y) => { const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); o.position.y = y; o.castShadow = true; bob.add(o); return o; };
  bb(0.16, 0.12, 0.16, bm(0xf4f4f0), 0.0); bb(0.16, 0.12, 0.16, bm(0xd83a2c), 0.12); bb(0.04, 0.1, 0.04, bm(0x2b2620), 0.23);
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.16, 0.22, 24), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.0, depthWrite: false }));
  ring.rotation.x = -Math.PI / 2; S.scene.add(ring);
  bob.visible = false; S.scene.add(bob);
  const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]), new THREE.LineBasicMaterial({ color: 0xf6f6f6 }));
  line.visible = false; S.scene.add(line);
  const alert = document.createElement('div'); alert.className = 'pbite'; alert.textContent = '！'; alert.hidden = true; stage.append(alert);
  const tag = document.createElement('div'); tag.className = 'nametag ptag'; tag.textContent = v.display; stage.append(tag);
  // レア狙いの釣り（テスト。見本・?rare=1・?coin=1・config.play.rare の時だけ）：右上で「ふつう／レア狙い」を切りかえる
  const rareOk = !guest && (W.mode === 'demo' || /[?&](rare|coin)=1\b/.test(location.search) || !!(config.play && config.play.rare));
  const modeEl = document.createElement('div'); modeEl.className = 'pmode'; modeEl.hidden = true;
  modeEl.innerHTML = '<button type="button" data-m="0" class="on">ふつう</button><button type="button" data-m="1">レア狙い</button>'; stage.append(modeEl);
  modeEl.addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b || F.state !== 'ready') return; F.rare = b.dataset.m === '1'; modeEl.querySelectorAll('button').forEach((x) => x.classList.toggle('on', x === b)); fishUi(); });
  let toolsNow = {}; // 道具のレベル（テスト。持ち物の受け口の答えの tools）

  // 宝箱（きょうの場所。地面の中にうまっていて、掘り出すまで見えない）
  const chest = S.placeChest(store.date);

  // ---------- 画面の部品 ----------
  const act = $('act'), msg = $('pmsg'), left = $('left'), card = $('pcard'), bar = $('cbar'), info = $('pinfo');
  // 文は 1 行に（数文字だけ 2 行目に落ちないように）：入らない時は字を 10px まで小さくする。それでも入らない長い文だけ、行を半分ずつに折る
  const say = (t) => {
    msg.textContent = t; msg.hidden = !t; msg.style.fontSize = ''; msg.style.whiteSpace = ''; msg.style.textWrap = 'balance';
    if (!t || !msg.offsetWidth) return; // まだ見えていない時は半分ずつ折るだけ
    msg.style.textWrap = ''; msg.style.whiteSpace = 'nowrap'; // この順（white-space は text-wrap も決めるので、あとに書く）
    for (let fs = 13; fs > 10 && msg.scrollWidth > msg.clientWidth; fs--) msg.style.fontSize = (fs - 1) + 'px';
    if (msg.scrollWidth > msg.clientWidth) { msg.style.whiteSpace = ''; msg.style.textWrap = 'balance'; }
  };
  // 舞台が見えた時・画面を回した時も合わせ直す（最初の文は舞台の幅が決まる前に出るため）
  if (typeof ResizeObserver === 'function' && msg.parentElement) new ResizeObserver(() => { if (!msg.hidden && msg.textContent) say(msg.textContent); }).observe(msg.parentElement);
  const showCard = (html) => { card.innerHTML = `<button type="button" class="pc-x" aria-label="閉じる">${icon('x', { size: 20 })}</button>` + html; card.hidden = false; act.hidden = true; say(''); alert.hidden = true; card.querySelector('.pc-x').onclick = closeCard; card.querySelector('.pc-ok')?.addEventListener('click', closeCard); };
  let onCardClose = null;
  function closeCard() { card.hidden = true; const f = onCardClose; onCardClose = null; if (f) f(); }
  const zoomK = () => (stage.clientWidth < stage.clientHeight ? 1.4 : 1); // たての画面は横が狭いので、少し遠くから
  const leftText = (k) => leftWord(leftOf(day, P, k));
  // 毎朝 0:00（日本時間）に回数が戻る：開いたままの画面も、遊んでいない時に読みなおして新しい日の回数にする
  const resetAt = Date.now() + msToReset();
  setInterval(() => { if (Date.now() >= resetAt && !C.busy && !T.busy && !(tab === 'fish' && F.state !== 'ready')) location.reload(); }, 20000);
  let tab = 'fish';
  let V = null, vmark = null, sick = null; // 村（テスト。?village=1 の時だけ js/play/village.js の場面が入る）

  // ---------- 釣り ----------
  const F = { state: 'ready', t0: 0, biteAt: 0, land: null, from: null };
  function toFishing() {
    place(H, S.fishSpot.x, S.fishSpot.z, S.fishSpot.yaw);
    setTool(H.ch, rodKind); H.mode = 'rod'; H.rod = { phase: 'ready', k: 0 }; H.ch.userData.showFish = null;
    F.state = 'ready'; bob.visible = false; line.visible = false; ring.material.opacity = 0;
    const fx = Math.sin(S.fishSpot.yaw), fz = Math.cos(S.fishSpot.yaw);
    F.land = new THREE.Vector3(S.fishSpot.x + fx * 4.4, WATER_Y, S.fishSpot.z + fz * 4.4);
    // 村人の左うしろから、沖の浮きまで入るように
    // 村人の右ななめ前から（顔と竿と、沖の浮きが入るように）
    //   たての画面（スマホ）は横が狭いので、少し後ろから・村人寄りを見る
    const tall = stage.clientWidth < stage.clientHeight, back = tall ? 1.35 : 1, ahead = tall ? 1.1 : 2.0;
    camera.position.set(S.fishSpot.x + (-fx * 2.2 - fz * 5.6) * back, 3.0 * back, S.fishSpot.z + (-fz * 2.2 + fx * 5.6) * back);
    controls.target.set(S.fishSpot.x + fx * ahead, 0.9, S.fishSpot.z + fz * ahead);
    controls.minDistance = 4; controls.maxDistance = 14;
    fishUi();
  }
  function fishUi() {
    left.textContent = leftText('fish'); left.hidden = guest; bar.hidden = true;
    const n = leftOf(day, P, 'fish');
    if (guest) { act.hidden = true; say('見本の村人が釣りをしています'); return; }
    act.hidden = F.state === 'reel'; modeEl.hidden = !rareOk || F.state !== 'ready' || n <= 0;
    if (F.state === 'ready') { act.disabled = n <= 0; act.innerHTML = n > 0 ? `${icon('fish', { size: 22 })}<span>${F.rare ? 'レアを狙う' : '竿を振る'}</span>` : '<span>きょうはおしまい（また明日）</span>'; say(n > 0 ? (F.rare ? '沈んだら「引く！」→ わくで魚を追う' : '「竿を振る」で浮きを投げます。浮きが沈んだらすぐ「引く！」') : ''); }
    else if (F.state === 'wait' || F.state === 'bite') { act.disabled = false; act.innerHTML = `<span>引く！</span>`; act.classList.add('hot'); }
    else { act.disabled = true; }
    if (F.state !== 'wait' && F.state !== 'bite') act.classList.remove('hot');
  }
  function cast() {
    if (F.state !== 'ready' || leftOf(day, P, 'fish') <= 0) return;
    F.state = 'windup'; F.t0 = clock.getElapsedTime(); H.rod = { phase: 'windup', k: 0 }; say(''); fishUi();
    F.peek = null; if (F.rare) store.rarePeek().then((r) => { F.peek = r.rare; F.rodLv = r.rod; }).catch((e) => say(e.message)); // どの魚かは受け口が先に決める
  }
  async function hook() {
    if (F.state !== 'wait' && F.state !== 'bite') return;
    const now = clock.getElapsedTime(), res = judgeHook(now, F.biteAt, P.biteWindow);
    if (F.rare && res === 'hit' && F.peek) { startReel(); return; }
    finish(res);
  }
  // レア狙い：引き合い（js/play/rarefish.js）。満タンで釣れる・空で逃げる
  function startReel() {
    F.state = 'reel'; alert.hidden = true; say(''); fishUi();
    const pk = F.peek;
    import('./rarefish.js').then((m) => { F.reel = window.PLAY.reel = m.openReel({ host: stage, fish: { item: pk.item, star: pk.star, name: (items[pk.item] || {}).name || pk.item }, rodLv: F.rodLv || 1, config, onDone: finishRare }); });
  }
  async function finishRare(ok) {
    const pk = F.peek; F.reel = null; F.peek = null;
    F.state = 'hook'; F.t0 = clock.getElapsedTime(); H.rod = { phase: 'hook', k: 0 }; fishUi();
    F.got = ok ? { item: pk.item, cm: pk.cm, kind: 'fish', big: false, star: pk.star } : null; F.res = ok ? 'hit' : 'escape';
    try { day = await store.useRare(ok); } catch (e) { say(e.message); }
    left.textContent = leftText('fish');
    renderInfo();
  }
  async function finish(res) {
    F.state = 'hook'; F.t0 = clock.getElapsedTime(); H.rod = { phase: 'hook', k: 0 }; alert.hidden = true; fishUi();
    const night = isNight(jstHour(), P);
    const got = res === 'hit' ? pickCatch(config, undefined, { night, sea: true }) : null;
    F.got = got; F.res = res;
    try { day = await store.useFish(got ? { item: got.item, cm: got.cm } : null); } catch (e) { say(e.message); }
    left.textContent = leftText('fish');
    renderInfo();
  }
  function fishTick(t, dt) {
    if (!F.land) return; // タブが決まる前（market・villagers を待つ間）は浮きの落ちる所がまだ無い。ここで止めないと毎コマの処理が止まり 3D が固まる
    const k = t - F.t0;
    if (guest) { guestFish(t); return; }
    if (F.state === 'windup') { H.rod.k = Math.min(1, k / 0.45); if (k >= 0.45) { F.state = 'throw'; F.t0 = t; H.rod = { phase: 'throw', k: 0 }; F.from = rodTip(H) || F.land.clone(); } }
    else if (F.state === 'throw') {
      H.rod.k = Math.min(1, k / 0.3);
      const u = Math.min(1, k / 0.75); bob.visible = true; line.visible = true;
      bob.position.lerpVectors(F.from, F.land, u); bob.position.y = F.from.y + (WATER_Y - F.from.y) * u + Math.sin(u * Math.PI) * 1.6;
      if (u >= 1) { F.state = 'wait'; F.t0 = t; F.biteAt = t + biteDelay(P); H.rod = { phase: 'wait', k: 0 }; fishUi(); say('浮きが沈むのを待って…'); ring.material.opacity = 0.6; ring.scale.setScalar(1); }
    } else if (F.state === 'wait' || F.state === 'bite') {
      const sink = t >= F.biteAt && t < F.biteAt + P.biteWindow ? Math.sin(Math.min(1, (t - F.biteAt) / 0.25) * Math.PI * 0.5) : 0;
      if (sink > 0 && F.state === 'wait') { F.state = 'bite'; alert.hidden = false; say('今だ！'); }
      bob.position.set(F.land.x, WATER_Y + Math.sin(t * 2.2) * 0.03 - sink * 0.2, F.land.z);
      if (t >= F.biteAt + P.biteWindow + 0.05) finish('late');
    } else if (F.state === 'reel') { // 引き合いの間：浮きは水の中で暴れ、村人は竿を立てて引く
      H.rod = { phase: 'hook', k: 0.3 + 0.12 * Math.sin(t * 7) };
      bob.position.set(F.land.x + Math.sin(t * 9) * 0.1, WATER_Y - 0.14 + Math.sin(t * 13) * 0.04, F.land.z + Math.cos(t * 7) * 0.08);
    } else if (F.state === 'hook') {
      H.rod.k = Math.min(1, k / 0.45);
      const u = Math.min(1, k / 0.6), tip = rodTip(H);
      if (tip) { bob.position.lerpVectors(F.land, tip, u * 0.85); bob.position.y = WATER_Y + (tip.y - 0.3 - WATER_Y) * u; }
      if (k >= 0.7) {
        bob.visible = false; line.visible = false; ring.material.opacity = 0;
        const g = F.got;
        if (g && g.kind === 'fish') { H.mode = 'show'; H.ch.userData.showFish = { cm: g.cm, key: g.item }; faceTo(H, Math.atan2(camera.position.x - H.ch.position.x, camera.position.z - H.ch.position.z)); } // その場でこちらを向いて、魚を見せる
        else { H.mode = 'rod'; H.rod = { phase: 'ready', k: 0 }; }
        F.state = 'card'; fishCard(); fishUi();
      }
    }
    if (line.visible) { const tip = rodTip(H); if (tip) line.geometry.setFromPoints([tip, bob.position.clone().setY(bob.position.y + 0.27)]); }
    if (ring.material.opacity > 0) { ring.position.set(F.land.x, WATER_Y + 0.01, F.land.z); const s = F.state === 'bite' ? 1 + ((t * 2) % 1) * 2.2 : 1 + Math.sin(t * 2) * 0.1; ring.scale.setScalar(s); ring.material.opacity = F.state === 'bite' ? 0.7 * (1 - ((t * 2) % 1)) : 0.35; }
  }
  function fishCard() {
    const g = F.got;
    const back = () => { H.mode = 'rod'; H.ch.userData.showFish = null; H.rod = { phase: 'ready', k: 0 }; F.state = 'turn'; fishUi(); faceTo(H, S.fishSpot.yaw, () => { F.state = 'ready'; fishUi(); }); };
    onCardClose = back;
    if (!g) { showCard(`<div class="pc-miss">${icon('waves', { size: 40 })}<h3>${F.res === 'early' ? '早すぎた！' : F.res === 'escape' ? '逃げられた…' : 'おそかった…'}</h3><p>魚に逃げられました。${F.res === 'early' ? '浮きが沈んでから引こう。' : F.res === 'escape' ? 'わくを魚に重ねて、ゲージをためよう。' : '浮きが沈んだら、すぐ引こう。'}</p><p class="muted">${leftText('fish')}</p><button type="button" class="btn pc-ok">もう一度</button></div>`); return; }
    const nm = (items[g.item] || {}).name || g.item;
    const best = g.kind === 'fish' && L.fishBest && L.fishBest[g.item] && g.cm > L.fishBest[g.item][0];
    showCard(`<div class="pc-fish"><div class="pc-img"><img class="pixel" src="icons/${esc(g.item)}.png" alt="" width="64" height="64"></div>` +
      `<h3>${esc(nm)}${g.kind === 'fish' ? ` <b class="pc-cm">${g.cm}cm</b>` : ''}</h3>` +
      `<p class="pc-tags">${g.kind === 'fish' ? `<span class="tag">${esc(sizeWord(g.item, g.cm, config))}</span>` : `<span class="tag">${g.kind === 'treasure' ? '宝物' : '落とし物'}</span>`}${g.star ? `<span class="tag hot">レア ${'★'.repeat(g.star)}</span>` : ''}${g.big ? '<span class="tag hot">大物！</span>' : ''}${best ? '<span class="tag hot">自己ベスト</span>' : ''}</p>` +
      legendLine() +
      `<p class="muted">${W.mode === 'live' ? '記録しました。' : W.mode === 'demo' ? '見本なので記録しません。' : ''}${leftText('fish')}</p><button type="button" class="btn pc-ok">つづける</button></div>`);
  }
  // 激レアが出た時の 1 行（抽選は受け口。store.last に答えが入る）
  function legendLine() {
    const lg = store.last && store.last.legend, sn = store.last && store.last.stone; // ストーン（防具の穴にはめる石）も受け口が決める
    return (lg ? `<p class="pc-legend"><img class="pixel" src="icons/${esc(lg)}.png" alt="" width="32" height="32"><span><b class="tag legend">激レア</b> ${esc((items[lg] || {}).name || lg)}も見つけた！</span></p>` : '') +
      (sn ? `<p class="pc-legend pc-stone" style="--sc:${sn.u ? '#ff7a3d' : (TIER_LOOK[sn.c] || TIER_LOOK.common).color}"><img class="pixel" src="icons/${esc(stoneIcon(sn))}.png" alt="" width="32" height="32"><span><b class="tag">${sn.u ? 'ユニーク' : esc((TIER_LOOK[sn.c] || TIER_LOOK.common).name)}</b> ストーンも見つけた！（持ち物の「防具」ではめられます）</span></p>` : '');
  }
  // 見本（つながっていない人）：決まった周期で投げて待って釣り上げる
  function guestFish(t) {
    const c = t % 7;
    if (c < 0.45) { H.rod = { phase: 'windup', k: c / 0.45 }; bob.visible = false; line.visible = false; H.mode = 'rod'; H.ch.userData.showFish = null; F.from = null; }
    else if (c < 1.2) { if (!F.from) F.from = rodTip(H) || F.land.clone(); H.rod = { phase: 'throw', k: Math.min(1, (c - 0.45) / 0.3) }; const u = Math.min(1, (c - 0.45) / 0.75); bob.visible = true; line.visible = true; bob.position.lerpVectors(F.from, F.land, u); bob.position.y = F.from.y + (WATER_Y - F.from.y) * u + Math.sin(u * Math.PI) * 1.6; }
    else if (c < 4.2) { H.rod = { phase: 'wait', k: 0 }; const sink = c > 3.6 ? Math.sin(Math.min(1, (c - 3.6) / 0.25) * Math.PI / 2) : 0; bob.position.set(F.land.x, WATER_Y + Math.sin(t * 2.2) * 0.03 - sink * 0.2, F.land.z); }
    else if (c < 4.9) { H.rod = { phase: 'hook', k: Math.min(1, (c - 4.2) / 0.45) }; const tip = rodTip(H), u = Math.min(1, (c - 4.2) / 0.6); if (tip) { bob.position.lerpVectors(F.land, tip, u * 0.85); bob.position.y = WATER_Y + (tip.y - 0.3 - WATER_Y) * u; } }
    else { bob.visible = false; line.visible = false; H.mode = 'show'; H.ch.userData.showFish = { cm: 28, key: 'fish_aji' }; }
    if (line.visible) { const tip = rodTip(H); if (tip) line.geometry.setFromPoints([tip, bob.position.clone().setY(bob.position.y + 0.27)]); }
  }

  // ---------- 宝探し ----------
  //   宝は島のどこかの地面の中（日付で決まる所。見た目の目印はない）。地面をタップすると村人がそこへ歩く。
  //   村人は金属探知機を持って歩き、宝に近いほど「ピッ」の間が短く・高くなる（rules.js の beepInterval・beepPitch）。
  //   宝のすぐ上（DETECT.dig の中）で「掘る」が出る。掘ると宝箱が出てきて、記録は今までと同じ（store.claimTreasure）
  const T = { found: !!day.treasure, busy: false, near: false, nextBeep: 0, d: 99 };
  const det = makeDetector(); det.visible = false; S.scene.add(det);
  const beeper = makeBeeper();
  const digR = () => DETECT.dig * toolFx(config, 'shovel', toolsNow.shovel || 1).dig; // スコップのレベル（テスト）で掘れる所が広くなる
  const DIG_R = reachOf(H, 'dig', 'shovel:iron'); // シャベルを振り下ろした時に、いちばん前へ出る所
  // タップした所の印（地面の上の小さな輪。少しずつ消える）
  const mark = new THREE.Mesh(new THREE.RingGeometry(0.18, 0.28, 20), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, depthWrite: false }));
  mark.rotation.x = -Math.PI / 2; mark.position.y = 0.02; S.scene.add(mark);
  // 掘った穴と、わきの土の山
  const holeG = new THREE.Group(); holeG.visible = false; S.scene.add(holeG);
  { const dm = new THREE.MeshLambertMaterial({ color: 0x3b2614 }), sm = new THREE.MeshLambertMaterial({ color: 0x7a4e2c });
    const hole = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.02, 1.2), dm); hole.position.y = 0.011; hole.receiveShadow = true; holeG.add(hole);
    const pile = new THREE.Group(); holeG.add(pile); holeG.userData.pile = pile;
    for (const [w, h, x, z] of [[0.34, 0.2, 0, 0], [0.26, 0.14, 0.22, 0.12], [0.22, 0.12, -0.18, 0.14]]) { const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, w), sm); b.position.set(x, h / 2, z); b.castShadow = true; b.receiveShadow = true; pile.add(b); } }
  // 画面の右上：探知機の画面（ランプと、あいまいな言葉）と、音のボタン
  const dpan = document.createElement('div'); dpan.className = 'pdet'; dpan.hidden = true;
  dpan.innerHTML = '<span class="pd-meter"><i class="pd-lamp"></i><b class="pd-w"></b></span><button type="button" class="pd-snd"></button>';
  stage.append(dpan);
  const lampEl = dpan.querySelector('.pd-lamp'), wordEl = dpan.querySelector('.pd-w'), sndBtn = dpan.querySelector('.pd-snd');
  let soundPref = null; try { soundPref = localStorage.getItem('play.detSound'); } catch (e) { /* なくてもよい */ }
  function sndUi() {
    sndBtn.classList.toggle('hot', !beeper.on && !beeper.ready);
    sndBtn.innerHTML = beeper.on ? '<span class="pd-ic on"></span><span>音を消す</span>' : `<span class="pd-ic"></span><span>${beeper.ready ? '音を出す' : '音が出ます'}</span>`;
    sndBtn.setAttribute('aria-pressed', beeper.on ? 'true' : 'false');
  }
  sndBtn.addEventListener('click', () => {
    if (beeper.on) beeper.stop(); else beeper.start();
    try { localStorage.setItem('play.detSound', beeper.on ? 'on' : 'off'); } catch (e) { /* なくてもよい */ }
    sndUi(); if (tab === 'treasure' && !T.found && !T.busy) say(beeper.on ? 'タップで歩こう。宝に近いほど音が速い' : '音を消しました（ランプでさがせます）');
  });
  function treasureMsg() {
    if (T.found) return 'きょうの宝は掘り出しました。また明日！';
    if (!beeper.on && !beeper.ready && soundPref === 'on') return '地面をタップして歩こう（音が鳴ります）';
    if (!beeper.on && !beeper.ready && soundPref !== 'off') return '右上で音を出して、地面をタップ';
    return 'タップで歩こう。宝に近いほど音が速い';
  }
  function toTreasure() {
    H.mode = 'idle'; H.ch.userData.showFish = null; setTool(H.ch, null);
    place(H, S.camp.x, S.camp.z, Math.PI);
    bob.visible = false; line.visible = false; ring.material.opacity = 0; alert.hidden = true;
    camera.position.set(S.camp.x + 1.2, 1 + 6.2 * zoomK(), S.camp.z - 1 + 7.4 * zoomK()); controls.target.set(S.camp.x, 1, S.camp.z - 1); controls.minDistance = 4; controls.maxDistance = 28; // 探知機が見えるくらい近くから（回す・遠ざけるのは自由）
    left.hidden = guest; left.textContent = leftText('treasure'); bar.hidden = true; act.hidden = true; act.classList.remove('hot');
    det.visible = !T.found; dpan.hidden = false; T.nextBeep = 0; T.near = false;
    sndUi(); say(treasureMsg());
  }
  const WALK_EX = 0.4;
  function walkHere(x, z) {
    // 海・物の上なら、近くの歩ける所へ。探知機を前に出して歩くので、物からはふだんより WALK_EX あける（腕・柄が物に入らない）
    let to = null;
    if (S.walkable(x, z, undefined, WALK_EX)) to = { x, z };
    else for (let r = 0.3; r <= 2.4 && !to; r += 0.3) for (let i = 0; i < 12; i++) { const a = (i / 12) * Math.PI * 2, px = x + Math.cos(a) * r, pz = z + Math.sin(a) * r; if (S.walkable(px, pz, undefined, WALK_EX)) { to = { x: px, z: pz }; break; } }
    if (!to) { say('そこへは行けないみたい'); return; }
    const from = { x: H.ch.position.x, z: H.ch.position.z };
    const path = S.findPath(from, to, undefined, WALK_EX) || S.findPath(from, to);
    if (!path) { say('そこへは行けないみたい'); return; }
    mark.position.set(to.x, 0.02, to.z); mark.material.opacity = 0.85; mark.userData.t0 = clock.getElapsedTime();
    H.turnTo = null; walkTo(H, path, () => {});
    if (!T.found) say('');
  }
  async function dig() {
    if (T.found || T.busy || !T.near) return;
    if (guest) { say('つながると、宝を掘り出せます（DM で届いた ID でログインしてね）'); return; }
    T.busy = true; act.hidden = true; act.classList.remove('hot'); H.path = []; say('');
    // 宝の所に向かって、シャベルが届く所に立つ（出てくる宝箱にも重ならない）
    const st = S.standNear(chest, Math.max(DIG_R.front, chest.r + 0.55), H.ch.position);
    const go = st && S.findPath({ x: H.ch.position.x, z: H.ch.position.z }, st, chest);
    const start = () => faceTo(H, st ? st.yaw : H.yaw, () => {
      det.visible = false; setTool(H.ch, 'shovel:iron');
      H.mode = 'work'; H.work = { pose: 'dig', o: { kind: 'ground' }, t0: clock.getElapsedTime() }; say('掘っています…');
      // 土の山は宝の横（あとで宝箱を横から見るカメラの側。島のまん中から外向き）に積む
      const dx = chest.x - H.ch.position.x, dz = chest.z - H.ch.position.z, dl = Math.hypot(dx, dz) || 1;
      let px = -dz / dl, pz = dx / dl; if (px * chest.x + pz * chest.z < 0) { px = -px; pz = -pz; }
      holeG.position.set(chest.x, 0, chest.z); holeG.rotation.y = 0;
      holeG.userData.pile.position.set(px * 0.95, 0, pz * 0.95); holeG.userData.pile.scale.setScalar(0.01); holeG.visible = true; T.digAt = clock.getElapsedTime();
      setTimeout(found, 2300);
    });
    if (go) walkTo(H, go, start); else start();
  }
  async function found() {
    H.mode = 'idle'; H.work = null; setTool(H.ch, null);
    T.found = true; T.riseAt = clock.getElapsedTime(); T.near = false; T.reveal = true; // reveal の間はカメラが村人について行かない
    dpan.hidden = true; // 開けている間は探知機の札を消す（村人と宝箱にかからない）
    chest.g.rotation.y = Math.atan2(H.ch.position.x - chest.x, H.ch.position.z - chest.z); // 前（留め金）を村人へ
    chest.g.position.y = -0.9; chest.g.visible = true; chest.passable = false;
    // 宝箱と村人を横から見る（下に出るカードに隠れないよう、2 人が画面の上の方に入る向き）。横の 2 つの向きのうち島のまん中から外向きの方
    { const dx = chest.x - H.ch.position.x, dz = chest.z - H.ch.position.z, dl = Math.hypot(dx, dz) || 1;
      let px = -dz / dl, pz = dx / dl; const mx = (chest.x + H.ch.position.x) / 2, mz = (chest.z + H.ch.position.z) / 2;
      if (px * chest.x + pz * chest.z < 0) { px = -px; pz = -pz; }
      const K = zoomK();
      // 村人と 3D の宝箱は画面のまん中あたりに（下には開ける宝箱、上には開けたあとのカードが出る）
      // 横に少しずらして、村人と 3D の宝箱を画面のまん中（2D の宝箱と飛び出す中身の所）からよける
      const sx = (dx / dl) * 1.1 * K, sz = (dz / dl) * 1.1 * K;
      controls.target.set(mx + sx, -0.5 * K, mz + sz); camera.position.set(mx + sx + px * 6.8 * K - (dx / dl) * 1.2, 4.0 * K, mz + sz + pz * 6.8 * K - (dz / dl) * 1.2); }
    say('宝箱だ！');
    let r = { first: true };
    try { r = await store.claimTreasure(v.key); day = await store.today(); } catch (e) { say(e.message); }
    left.textContent = leftText('treasure');
    // 掘り出した宝箱は、画面の真ん中の下に出てきて止まる。タップするとパカッと開き、中身（受け口が決めた物）がポンと飛び出す。
    // 持ち物には中身が入る（宝箱のままでは入れない）
    const got = store.last && store.last.got, look = TIER_LOOK[(store.last && store.last.tier) || 'common'] || TIER_LOOK.common;
    say('');
    Object.assign(PC, { got, look, inAt: clock.getElapsedTime() + 0.35, openAt: null, popped: false });
    pcItem.src = got ? `icons/${got[0]}.png` : 'icons/treasure_box.png'; pcItem.style.opacity = '0';
    pcLid.src = 'icons/chest_lid.png'; pch.style.setProperty('--tc', look.color); pch.classList.remove('open'); pch.hidden = false;
  }
  // ---------- 掘り出した宝箱（画面の上に出す 2D の宝箱。動きは clock で毎コマ決める） ----------
  const pch = document.createElement('div'); pch.className = 'pchest'; pch.hidden = true;
  pch.innerHTML = '<i class="pcx-beam"></i><i class="pcx-glow"></i><img class="pixel pcx-item" alt="" width="64" height="64">' +
    '<button type="button" class="pcx-box" aria-label="宝箱を開ける"><img class="pixel pcx-base" src="icons/chest_base.png" alt="" width="128" height="128"><img class="pixel pcx-lid" src="icons/chest_lid.png" alt="" width="128" height="128"></button>' +
    '<span class="pcx-hint">タップで開ける</span>';
  stage.append(pch);
  const pcBox = pch.querySelector('.pcx-box'), pcLid = pch.querySelector('.pcx-lid'), pcItem = pch.querySelector('.pcx-item'), pcGlow = pch.querySelector('.pcx-glow'), pcHint = pch.querySelector('.pcx-hint'), pcBeam = pch.querySelector('.pcx-beam');
  new Image().src = 'icons/chest_lid_open.png'; // 開いたふたを先に読んでおく
  const PC = { got: null, look: null, inAt: null, openAt: null, popped: false };
  pcBox.addEventListener('click', () => {
    if (PC.inAt == null || PC.openAt != null || clock.getElapsedTime() < PC.inAt + 0.45) return;
    PC.openAt = clock.getElapsedTime(); pch.classList.add('open');
    T.openAt = PC.openAt; // 3D の宝箱のふたもいっしょに開く
    H.mode = 'cheer'; H.cheerAt = PC.openAt;
    const { got, look } = PC;
    setTimeout(() => {
      // 宝探しは競争ではない（だれでも毎日 1 回掘り出せる）。順位や「いちばん」は出さない
      card.classList.add('ptop'); // カードは上に出す（下の宝箱と、飛び出した中身にかからない）
      onCardClose = () => { pch.hidden = true; PC.inAt = null; card.classList.remove('ptop'); H.mode = 'idle'; T.busy = false; T.reveal = false; if (tab === 'treasure') dpan.hidden = false; say(treasureMsg()); };
      const gn = got ? `${(items[got[0]] || {}).name || got[0]}${got[1] > 1 ? ` ×${got[1]}` : ''}` : '';
      showCard(`<div class="pc-fish"><div class="pc-img${got ? '' : ' chestimg'}">${got ? `<img class="pixel" src="icons/${esc(got[0])}.png" alt="" width="64" height="64">` : icon('gift', { size: 44 })}</div>` +
        `<h3>${got ? `${esc(gn)}<br>が出てきた！` : '見つけた！'}</h3>` +
        (got ? `<p class="pc-tags"><span class="tag" style="background:${look.color};color:#1a1830">${esc(look.name)}</span></p>` : '') +
        `<p>${got ? '持ち物に入ります。' : ''}${W.mode === 'live' ? '明日はまた別の所にうまります。' : '（見本なので記録しません）'}</p>` + legendLine() +
        `<button type="button" class="btn pc-ok">やったね</button></div>`);
    }, 1500);
  });
  const clamp01 = (x) => Math.max(0, Math.min(1, x)), easeBack = (u) => 1 + 2.2 * Math.pow(u - 1, 3) + 1.2 * Math.pow(u - 1, 2);
  function chestUiTick(t) {
    if (pch.hidden || PC.inAt == null) return;
    // 下から出てきて止まる（少し行きすぎてもどる）。開ける前は、ときどきカタカタゆれる
    const u = clamp01((t - PC.inAt) / 0.45), y = (1 - easeBack(u)) * 160;
    const waiting = PC.openAt == null && u >= 1;
    const rot = waiting && Math.sin(t * 1.9) > 0.55 ? Math.sin(t * 28) * 4 : 0;
    let pop = 0;
    if (PC.openAt != null) { const k = t - PC.openAt; pop = Math.max(0, 1 - k / 0.35) * 0.08; }
    pcBox.style.opacity = t < PC.inAt ? '0' : '1';
    pcBox.style.transform = `translate3d(0,${y.toFixed(1)}px,0) rotate(${rot.toFixed(2)}deg) scale(${(1 + pop).toFixed(3)})`;
    pcHint.style.opacity = waiting ? String(0.75 + 0.25 * Math.sin(t * 5)) : '0';
    if (PC.openAt == null) { pcLid.style.transform = waiting && rot ? 'translate3d(0,-4px,0)' : ''; pcGlow.style.opacity = '0'; pcItem.style.opacity = '0'; pcBeam.style.opacity = '0'; return; }
    const k = t - PC.openAt;
    // ふた：少し持ち上がってから、パカッと開く（開いた勢いで少しのびて、もどる）
    if (k < 0.12) pcLid.style.transform = `translate3d(0,${-Math.round(k / 0.12 * 2) * 4}px,0)`;
    else { if (!PC.popped) { PC.popped = true; pcLid.src = 'icons/chest_lid_open.png'; } const b = clamp01((k - 0.12) / 0.4); pcLid.style.transform = `scale(1,${(1 + Math.sin(b * Math.PI) * 0.18 * (1 - b)).toFixed(3)})`; }
    const lb = clamp01((k - 0.12) / 0.3); pcBeam.style.opacity = String(lb * (0.85 + 0.15 * Math.sin(k * 6))); pcBeam.style.transform = `scale(${(0.6 + 0.4 * lb).toFixed(3)},${lb.toFixed(3)})`; // 開いた口から光
    // 中身：口から上へポンと出て、ふわふわ浮く。うしろに段の色の光
    const k2 = k - 0.15;
    if (k2 > 0) {
      const v2 = clamp01(k2 / 0.5), iy = -(30 + 150 * easeBack(v2)) + (k2 > 0.5 ? Math.sin((k2 - 0.5) * 2.6) * 4 : 0), s = 0.4 + 0.9 * clamp01(k2 / 0.3);
      pcItem.style.opacity = '1'; pcItem.style.transform = `translate3d(-50%,${iy.toFixed(1)}px,0) scale(${s.toFixed(3)})`;
      pcGlow.style.opacity = String(Math.min(0.9, k2 * 3) * (0.8 + 0.2 * Math.sin(k2 * 5))); pcGlow.style.transform = `translate3d(-50%,${iy.toFixed(1)}px,0) scale(${(0.6 + 0.6 * clamp01(k2 / 0.4)).toFixed(3)})`;
    }
  }
  // 物の中か（探知機の輪・柄が入らないように。物はどれも回していない箱：半分の幅と高さ）
  const OBJ_HALF = { tree: 0.5, rock: 0.5, bush: 0.63, field: 1.12 }, OBJ_TOP = { tree: 99, rock: 1.4, bush: 1.2, field: 0.22 };
  const solidAt = (x, y, z, pad) => S.objs.some((o) => !o.passable && OBJ_HALF[o.kind] && y < OBJ_TOP[o.kind] && Math.abs(o.x - x) < OBJ_HALF[o.kind] + pad && Math.abs(o.z - z) < OBJ_HALF[o.kind] + pad);
  // 毎コマ：探知機を構えて、宝までの距離で「ピッ」とランプ
  function treasureTick(t, dt) {
    const walking = H.path.length > 0;
    if (det.visible) holdDetector(det, H, t, walking, dt, solidAt);
    if (mark.material.opacity > 0) mark.material.opacity = Math.max(0, 0.85 - (t - mark.userData.t0) * 0.6);
    if (T.digAt != null && T.riseAt == null) holeG.userData.pile.scale.setScalar(Math.min(1, 0.15 + (t - T.digAt) / 2.0));
    if (T.riseAt != null) chest.g.position.y = -0.9 + 0.9 * Math.min(1, (t - T.riseAt) / 0.7);
    if (T.found) { wordEl.textContent = '反応なし'; lampEl.style.opacity = 0.25; det.userData.flash = 0; act.hidden = true; return; }
    const c = coilPos(det), dc = Math.hypot(c.x - chest.x, c.z - chest.z), dh = Math.hypot(H.ch.position.x - chest.x, H.ch.position.z - chest.z);
    const d = det.visible ? Math.min(dc, dh) : dh; T.d = d;
    const now = performance.now();
    if (!T.busy && now >= T.nextBeep) {
      T.nextBeep = Math.max(now - 40, T.nextBeep) + beepInterval(d); T.flashAt = t; // 前の予定から数える（コマの間でずれがたまらない）
      beeper.beep(beepPitch(d), DETECT.beepMs);
    }
    const f = T.flashAt != null ? Math.max(0, 1 - (t - T.flashAt) / 0.09) : 0;
    det.userData.flash = f;
    lampEl.style.opacity = 0.25 + 0.75 * f; lampEl.dataset.lv = d <= digR() ? '3' : d <= 4 ? '2' : d <= 8 ? '1' : '0';
    wordEl.textContent = detectWord(d);
    const near = d <= digR() && !walking && !T.busy;
    if (near !== T.near) {
      T.near = near; act.hidden = !near; act.disabled = false;
      if (near) { act.innerHTML = `${icon('shovel', { size: 22 })}<span>掘る</span>`; act.classList.add('hot'); say('この下に何かある！「掘る」を押そう'); }
      else act.classList.remove('hot');
    }
  }

  // ---------- おてつだい ----------
  let total = await store.choreTotal();
  function toChores() {
    H.mode = 'idle'; H.ch.userData.showFish = null; setTool(H.ch, null);
    place(H, S.camp.x, S.camp.z, Math.PI);
    bob.visible = false; line.visible = false; ring.material.opacity = 0; alert.hidden = true;
    camera.position.set(S.camp.x + 0.8, 1 + 9.5 * zoomK(), S.camp.z - 1 + 10.5 * zoomK()); controls.target.set(S.camp.x, 1, S.camp.z - 1); controls.minDistance = 6; controls.maxDistance = 26;
    act.hidden = true; left.hidden = guest; left.textContent = leftText('chore'); bar.hidden = false; choreBar();
    say(guest ? '木・岩・しげみ・畑をタップ（つながると遊べます）' : leftOf(day, P, 'chore') > 0 ? '木・岩・しげみ・畑をタップしておてつだい' : 'きょうのおてつだいはおしまい。ありがとう！'); // 390 幅でも 1 行に収まる長さ
  }
  function choreBar() {
    const pct = Math.min(100, (total / P.choreGoal) * 100);
    bar.innerHTML = `<span class="cb-t">みんなで集めた きょうの合計 <b>${total}</b> / ${P.choreGoal}${W.mode === 'live' ? '' : '<small>（仮の数）</small>'}</span><span class="cb-bar"><i style="width:${pct}%"></i></span>`;
  }
  const C = { busy: false };
  function doChore(o) {
    if (C.busy) return;
    if (guest) { say('つながると、自分の村人で集められます'); return; }
    if (leftOf(day, P, 'chore') <= 0) { say('きょうのおてつだいはおしまい。また明日！'); return; }
    const kind = o.kind, R = REACH[kind], CH = CHORES[kind];
    const st = S.standNear(o, HALF[kind] + R.front + 0.04, H.ch.position);
    if (!st) { say('そこへは行けないみたい'); return; }
    const path = S.findPath({ x: H.ch.position.x, z: H.ch.position.z }, st, o);
    if (!path) { say('そこへは行けないみたい'); return; }
    C.busy = true; setTool(H.ch, CH.tool); say(CH.go || `${CH.name}を集めに行きます`);
    walkTo(H, path, () => faceTo(H, st.yaw, () => {
      H.mode = 'work'; H.work = { pose: CH.pose, o, t0: clock.getElapsedTime() }; say(CH.doing || `${CH.name}を集めています…`);
      setTimeout(async () => {
        H.mode = 'idle'; H.work = null;
        try { day = await store.useChore(kind); total = await store.choreTotal(); } catch (e) { say(e.message); C.busy = false; return; }
        if (kind === 'field') setWet(o, 1); else pop(CH.item, o);
        if (kind === 'bush') { const bs = o.g.userData.berries.children.filter((b) => b.visible); bs.slice(0, 3).forEach((b) => { b.visible = false; }); }
        left.textContent = leftText('chore'); choreBar();
        const bn = store.last && store.last.bonus; // 道具のレベル（テスト）のおまけ
        say(`${CH.verb}！ ${kind === 'field' ? (bn ? `小麦 +${bn[1]}　` : '') : `${CH.name} +${1 + (bn ? bn[1] : 0)}　`}${leftText('chore')}${store.last && store.last.box ? '　きょうのおてつだいをぜんぶしたので、宝箱を 1 つもらった！' : ''}`);
        C.busy = false; renderInfo();
      }, 2200);
    }));
  }
  // 水やり：じょうろの口から水の粒が落ち、当たった畑の土が少しずつ濃くなる
  const DROP_N = 60, drops = new THREE.InstancedMesh(new THREE.BoxGeometry(0.05, 0.11, 0.05), new THREE.MeshBasicMaterial({ color: 0x9fd6ff, transparent: true, opacity: 0.85 }), DROP_N);
  drops.frustumCulled = false; drops.count = 0; S.scene.add(drops);
  const dropAt = [], _m = new THREE.Matrix4(), _sp = new THREE.Vector3();
  let dropAcc = 0;
  function waterTick(t, dt) {
    const w = H.mode === 'work' && H.work && H.work.o.kind === 'field' ? H.work : null;
    if (w) {
      setWet(w.o, Math.max(w.o.g.userData.wet, (t - w.t0) / 2.0));
      // じょうろを持つ右手を畑の上へ前に出し、口を前下へ向ける（「水やり」の形は両手を少し出すだけなので、ここで右手を足す）
      const PP = H.ch.userData.parts;
      PP.rarm.rotation.x = -1.35 + Math.sin(t * 1.6) * 0.06; PP.rarm.rotation.z = 0.12;
      holdCan(H.ch, H.ch.rotation.y); // 取っ手が上・胴は立ち・口は前（畑）の前下
      const sp = PP.tool && PP.tool.userData.spout;
      if (sp) for (dropAcc += dt * 26; dropAcc >= 1 && dropAt.length < DROP_N; dropAcc--) { sp.getWorldPosition(_sp); const f = 0.8 + Math.random() * 0.5, yw = H.ch.rotation.y; dropAt.push({ x: _sp.x + (Math.random() - 0.5) * 0.1, y: _sp.y, z: _sp.z + (Math.random() - 0.5) * 0.1, vx: Math.sin(yw) * f, vz: Math.cos(yw) * f, vy: -0.2 - Math.random() * 0.4 }); } // 口の先から正面へ
    }
    for (let i = dropAt.length - 1; i >= 0; i--) { const d = dropAt[i]; d.vy -= 9.8 * dt; d.y += d.vy * dt; d.x += (d.vx || 0) * dt; d.z += (d.vz || 0) * dt; if (d.y < 0.14) dropAt.splice(i, 1); }
    drops.count = dropAt.length;
    dropAt.forEach((d, i) => { _m.makeTranslation(d.x, d.y, d.z); drops.setMatrixAt(i, _m); });
    drops.instanceMatrix.needsUpdate = true;
  }
  // 集めた物の絵がふわっと上がる
  const pops = [];
  const texCache = {};
  function pop(item, o) {
    const tx = texCache[item] || (texCache[item] = new THREE.TextureLoader().load(`icons/${item}.png`, (t) => { t.magFilter = THREE.NearestFilter; t.minFilter = THREE.NearestFilter; t.colorSpace = THREE.SRGBColorSpace; t.needsUpdate = true; }));
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tx, transparent: true, depthTest: false }));
    s.scale.setScalar(0.8); s.position.set((o.x + H.ch.position.x) / 2, 1.6, (o.z + H.ch.position.z) / 2); s.renderOrder = 10;
    S.scene.add(s); pops.push({ s, t0: clock.getElapsedTime() });
  }

  // ---------- 村（テスト）：広場から歩いて、家・お店を見て回る ----------
  function toVillage() {
    H.mode = 'idle'; H.ch.userData.showFish = null; setTool(H.ch, null);
    place(H, V.start.x, V.start.z, V.start.yaw); H.ch.position.y = V.floorAt(V.start.x, V.start.z);
    bob.visible = false; line.visible = false; ring.material.opacity = 0; alert.hidden = true;
    const K2 = zoomK();
    camera.position.set(V.start.x + 1.5, 1 + 13 * K2, V.start.z + 13 * K2); // 南の家の屋根ごしに、広場と北の予定地まで見える高さ controls.target.set(V.start.x, 1, V.start.z - 1);
    controls.minDistance = 4; controls.maxDistance = 90;
    left.hidden = true; bar.hidden = true; act.hidden = true; act.classList.remove('hot');
    vSay('タップした所へ歩きます');
  }
  // 村の案内は 3 秒で消す（看板・名札の前に残らない）
  let vSayTimer = 0;
  function vSay(t) { say(t); clearTimeout(vSayTimer); vSayTimer = setTimeout(() => { if (tab === 'village' && msg.textContent === t) say(''); }, 3000); }
  function villageWalk(x, z) {
    const to = V.nearestWalkable(x, z);
    const path = to && V.findPath({ x: H.ch.position.x, z: H.ch.position.z }, to);
    if (!path) { vSay('そこへは行けないみたい'); return; }
    vmark.position.set(to.x, V.floorAt(to.x, to.z) + 0.02, to.z); vmark.material.opacity = 0.85; vmark.userData.t0 = clock.getElapsedTime();
    H.turnTo = null; walkTo(H, path, () => {}); say('');
  }

  // ---------- タップ（ドラッグと分ける） ----------
  const ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
  let down = null;
  renderer.domElement.addEventListener('pointerdown', (e) => { down = { x: e.clientX, y: e.clientY, t: performance.now() }; });
  renderer.domElement.addEventListener('pointerup', (e) => {
    if (!down || Math.hypot(e.clientX - down.x, e.clientY - down.y) > 8 || performance.now() - down.t > 600) { down = null; return; }
    down = null;
    const r = renderer.domElement.getBoundingClientRect();
    ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(ndc, camera);
    if (tab === 'fish') { if (F.state === 'wait' || F.state === 'bite') hook(); return; }
    if (tab === 'village') { const m = V && V.tap && V.tap(ray.ray); if (m) { vSay(m); return; } const hs = V && V.houseAt && V.houseAt(ray.ray); if (hs) { import('./village.js').then((m) => m.openVillageHouse(hs.v, config)); return; } /* 家を押すと家の中 */ const p = V && ray.ray.intersectPlane(groundPlane, new THREE.Vector3()); if (p) villageWalk(p.x, p.z); return; } // 競技場のラインの看板は押すと切りかえ
    if (tab === 'treasure') {
      // 地面（y=0）のタップした所へ歩く。前に「音を出す」にしていた人は、最初のタップで音を出す（ブラウザの決まりで、操作のあとから鳴らせる）
      if (soundPref === 'on' && !beeper.ready) { beeper.start(); sndUi(); }
      if (T.busy || !card.hidden) return;
      const p = ray.ray.intersectPlane(groundPlane, new THREE.Vector3());
      if (p) walkHere(p.x, p.z);
      return;
    }
    const targets = S.objs.filter((o) => o.kind !== 'chest' && !o.id.startsWith('brock')).map((o) => o.g);
    const hits = ray.intersectObjects(targets, true);
    if (!hits.length) return;
    let g = hits[0].object; while (g && !g.userData.obj) g = g.parent;
    if (!g) return;
    doChore(g.userData.obj);
  });
  const groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  act.addEventListener('click', () => { if (tab === 'treasure') dig(); else if (F.state === 'ready') cast(); else hook(); });

  // ---------- 遊びの切りかえ（上のタブの列は 12/12 になくした。入り口は下のタイルの一覧だけ） ----------
  function setTab(k) {
    if (C.busy || T.busy || (tab === 'fish' && F.state !== 'ready' && F.state !== 'card') || (tab === 'arcade' && arc && arc.game && arc.game.busy())) { if (k !== tab) say('いまの遊びが終わってから切りかえてね'); return; }
    tab = k; card.hidden = true; onCardClose = null; H.path = []; H.turnTo = null;
    const inV = k === 'village' && !!V; // 村の時は自分の村人を村の場面へ（ほかの遊びでは島へもどす）
    (inV ? V.scene : S.scene).add(H.ch); if (!inV) H.ch.position.y = 0;
    camera.far = inV ? 400 : 200; camera.updateProjectionMatrix();
    chest.g.visible = k === 'treasure' && T.riseAt != null; // 宝箱は、宝探しで掘り出したあとだけ見える
    holeG.visible = k === 'treasure' && T.digAt != null;
    det.visible = false; dpan.hidden = true; mark.material.opacity = 0; T.near = false;
    // 持ち物（工房）：3D の代わりに持ち物の欄を出す
    const isBag = k === 'bag' || !!BAGPAGE[k], isCave = k === 'cave', isTrade = k === 'trade', isFarm = k === 'farm', isArc = k === 'arcade', isTn = k === 'tennis', panel = isBag || isCave || isTrade || isFarm || isArc || isTn; // 探索・トレード・畑・テニスも 3D の代わりに欄を出す
    stage.hidden = panel; info.hidden = panel; bagEl.hidden = !isBag; boxEl.hidden = k !== 'treasure'; if (isBag) bag.setSub(BAGPAGE[k] || 'inv'); if (k === 'treasure') boxBag.refresh(); caveEl.hidden = !isCave; tradeEl.hidden = !isTrade; farmEl.hidden = !isFarm; arcEl.hidden = !isArc; arcShow(isArc); if (tnEl) tnEl.hidden = !isTn; tnShow(isTn);
    if (panel) { H.mode = 'idle'; setTool(H.ch, null); left.hidden = true; bar.hidden = true; act.hidden = true; say(''); if (isBag) bag.refresh(); else if (isArc || isTn) { /* ゲーセン・テニス：それぞれの欄の中で動かす */ } else if (isTrade) tradeUi.refresh(); else if (isFarm) farmUi.render(); else caveUi.render(); }
    else if (k === 'fish') toFishing(); else if (k === 'treasure') toTreasure(); else if (inV) toVillage(); else toChores();
    if (!panel) renderInfo();
    // 開いた遊びは URL に残さない（12/7 本人の希望：遊ぶを開いたら いつもタイルの一覧から。?tab=〇〇 を付けて開いた時だけ直接開く）
  }
  // ゲーセン（クレーン・もぐらたたき・メダル・ルーレット）：はじめて開いた時に読みこみ、ほかのタブの間は止めておく
  const arcEl = $('arcade'); let arc = null;
  // 12/20 本人「ゲーセンの中にコロコロタワーとスロットと秘境ハンターを入れて」：3 つは遊ぶの一覧ではなくゲーセンの台の一覧に出す（押すとそれぞれのページ）。config の on が false の間は管理者だけ
  const arcLinks = () => { const st = !!(W.me && W.me.staff), on = (c) => st || !!(c && c.on); return [...(on(config.medalPusher) ? [['medal', 'landmark', 'コロコロタワー']] : []), ...(on(config.slot) ? [['slot', 'gem', '島スロット']] : []), ...(on(config.slot2) ? [['slot2', 'swords', '秘境ハンター']] : [])]; };
  function arcShow(on) {
    if (!arcEl) return;
    if (on) { try { sessionStorage.setItem('arcade.back', '1'); } catch (e) { /* なくてもよい */ } } // ホームにもどったら、ゲームセンターの前に出る
    if (on && guest) { arcEl.innerHTML = '<p class="arc-guest">ログインすると遊べる</p>'; return; }
    if (on && !arc) { arc = { pending: true }; import('./arcade.js').then((m) => { arc = m.openArcade(new URLSearchParams(location.search).get('game'), { host: arcEl, staff: !!(W.me && W.me.staff), links: arcLinks(), coin: (config.coin && config.coin.on) || /[?&]coin=1\b/.test(location.search) ? { config, W, shared: (m) => (window.PLAY.coin = window.PLAY.coin || m.coinClient(config, W)) } : null }); window.PLAY.arcade = arc; }); return; } // ?game= が無ければ台の一覧から
    if (arc && arc.pause) arc.pause(!on);
  }
  // テニス（12/13 からみんなに公開。js/tennis/game.js）：コンピューターと 1 セットか、オンライン対戦。報酬なし。はじめて開いた時に読みこむ
  const tnEl = $('tennis'); let tn = null;
  // テニスの欄の上を、上の見出し（固定の帯）の下にそろえる（得点板が帯に隠れない）
  const tnTop = () => { const hd = document.querySelector('.site-head'); const hh = hd && getComputedStyle(hd).position.match(/sticky|fixed/) ? hd.getBoundingClientRect().height : 0; scrollTo({ top: Math.max(0, tnEl.getBoundingClientRect().top + scrollY - hh - 6) }); };
  // 友だちとの対戦（フレンドコード・ランダム）：ログインしている村人なら受け口とつなぐ。手元の確かめは ?net=local（同じブラウザの 2 つのタブ）
  const tnBeacon = (p, b) => { const base = apiBase(config); return !!base && navigator.sendBeacon(base + p, JSON.stringify(b)); }; // ページを閉じた時の /tennis/leave（印は部屋の tok だけ。ログインの印は送らない）
  const tnNet = () => (W.mode === 'live' && W.me && !guest ? (p, b) => api(config, p, b) : /^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname) && new URLSearchParams(location.search).get('net') === 'local' ? 'local' : null);
  const tnNetB = () => { const f = tnNet(); if (typeof f === 'function') f.beacon = tnBeacon; return f; };
  function tnShow(on) {
    if (!tnEl) return;
    who.style.position = on ? 'static' : ''; // テニスの間は、上に固定の名前の行を外す（得点板・抜けるボタンが隠れる）
    if (on && guest) { tnEl.innerHTML = '<p class="tn-guest" style="margin:0;padding:40px 12px;text-align:center;font-weight:800;font-size:16px;background:#fff;border-radius:14px;white-space:nowrap">ログインすると遊べる</p>'; return; } // ゲーセンと同じ案内
    if (on && !tn) { tn = { pending: true }; import('../tennis/game.js').then((m) => { tn = m.openTennis({ host: tnEl, me: v, net: tnNetB(), staff: !!(W.me && W.me.staff), cup: !!(W.config && W.config.tnCup && W.config.tnCup.on), lg: !!(W.config && W.config.tnLeague && W.config.tnLeague.on), lgHide: !!(W.config && W.config.tnLeague && W.config.tnLeague.hide), start: new URLSearchParams(location.search).get('tn') === 'lg' ? 'lg' : '' /* ホーム・遊ぶの「テニス大会 開催中！」から：すぐ大会の画面 */ }); window.PLAY.tennis = tn; tnTop(); }); return; }
    if (on && tn && tn.pause) tnTop();
    if (tn && tn.pause) tn.pause(!on);
  }

  async function renderInfo() {
    if (tab === 'fish') {
      const cs = await store.catches();
      if (tab !== 'fish') return; // 読む間にほかのタブ（村など）へ切りかえた時は、そのタブの説明を上書きしない
      info.innerHTML = `<h2>${icon('fish', { size: 20 })}<span>浜の釣り</span></h2><p class="muted">釣れる魚と大きさは、島の釣りと同じ決まりです（海の魚。夜は夜の魚も）。1 日 ${P.fishPerDay} 回まで（逃げても 1 回）。</p>` +
        (cs.length ? '<div class="pcatch">' + cs.map(([it, cm]) => `<span class="tag"><img class="pixel" src="icons/${esc(it)}.png" alt="" width="20" height="20">${esc((items[it] || {}).name || it)}${cm ? ` ${cm}cm` : ''}</span>`).join('') + '</div>' : `<p class="muted">${guest ? '' : 'きょうはまだ釣っていません。'}</p>`);
    } else if (tab === 'treasure') {
      info.innerHTML = `<h2>${icon('gift', { size: 20 })}<span>宝探し</span></h2><p class="muted">毎日 1 つ、島のどこかの地面の中に宝箱がうまっています。村人は金属探知機を持っていて、宝に近づくほど「ピッ、ピッ」の間が短くなります。地面をタップして歩き、音が「ピピピピ…」と続けて鳴る所で「掘る」。掘り出すとその場で宝箱が開いて、中の物が 1 つ持ち物に入ります（まれに激レアの物も）。宝はみんなが 1 日 1 回ずつ掘り出せます。</p><p class="muted">音が出ない時は、右上のランプの点めつと、携帯なら小さな震えでもわかります。</p>`;
    } else if (tab === 'village' && V) {
      info.innerHTML = `<h2>${icon('house', { size: 20 })}<span>村（テスト）</span></h2><p class="muted">村人 ${V.houses.length} 人の家が、広場から十字にのびる 4 本の通りに並んでいます。東の通りにパン屋、西の通りにレモンティー屋。地面をタップすると、自分の村人がそこへ歩きます。</p>`;
    } else {
      info.innerHTML = `<h2>${icon('trees', { size: 20 })}<span>毎日のおてつだい</span></h2><p class="muted">木・石・木の実を集めたり、畑に水をやったり。1 日 ${P.chorePerDay} 回までできます。みんなで集めた合計が ${P.choreGoal} に届くと、島のみんなが助かります。</p>`;
    }
  }

  // ---------- 動かす ----------
  function resize() { const w = stage.clientWidth, h = stage.clientHeight; renderer.setSize(w, h); camera.aspect = w / h; camera.updateProjectionMatrix(); }
  addEventListener('resize', resize); resize();
  const clock = new THREE.Clock();
  const _v = new THREE.Vector3(), _f = new THREE.Vector3();
  let last = 0;
  function frame() {
    const t = clock.getElapsedTime(), dt = Math.min(0.05, t - last); last = t;
    if (tab === 'fish') fishTick(t, dt);
    tickHero(H, dt, t);
    if (tab === 'treasure') treasureTick(t, dt);
    if (H.mode === 'work' && H.work && H.work.o.kind === 'tree') { const k = Math.sin(t * 20) * 0.012 * Math.max(0, Math.sin((t - H.work.t0) * 10)); H.work.o.g.userData.leaves.rotation.z = k; }
    waterTick(t, dt);
    if (T.openAt != null) chest.g.userData.open = Math.min(1, (t - T.openAt) / 0.8);
    chestUiTick(t);
    tickScene(S, t);
    for (let i = pops.length - 1; i >= 0; i--) { const p = pops[i], k = (t - p.t0) / 1.4; p.s.position.y += dt * 0.9; p.s.material.opacity = 1 - Math.max(0, k - 0.5) * 2; if (k >= 1) { S.scene.remove(p.s); pops.splice(i, 1); } }
    // おてつだいの間は、カメラが村人について行く（回した向き・遠さはそのまま）
    const inV = tab === 'village' && !!V;
    if (inV) { H.ch.position.y = V.floorAt(H.ch.position.x, H.ch.position.z); if (vmark.material.opacity > 0) vmark.material.opacity = Math.max(0, 0.85 - (t - vmark.userData.t0) * 0.6); }
    // camLock：確かめ用（上から撮る時など、カメラを村人について行かせない）
    if (!window.PLAY.camLock && (tab === 'chore' || inV || (tab === 'treasure' && !T.reveal))) { _f.set(H.ch.position.x, 1, H.ch.position.z - 1).sub(controls.target).multiplyScalar(Math.min(1, dt * 3)); controls.target.add(_f); camera.position.add(_f); }
    controls.update();
    if (inV) V.follow(controls.target); else fadeLeaves(S, camera, H.ch.position, dt);
    if (inV && sick) sick.tick(t, dt); // かぜ（くしゃみ・マーク・病院と薬局のボタン。病院・薬局の中にいる間は村人を隠す）
    renderer.render(inV ? V.scene : S.scene, camera);
    // 名前の札（頭の上）と、浮きの「！」
    H.ch.updateMatrixWorld(); _v.set(0, 2.45, 0).applyMatrix4(H.ch.matrixWorld).project(camera);
    const r = renderer.domElement;
    tag.style.transform = `translate(${(_v.x * 0.5 + 0.5) * r.clientWidth}px, ${(-_v.y * 0.5 + 0.5) * r.clientHeight}px) translate(-50%, -100%)`;
    tag.hidden = _v.z > 1 || H.mode === 'show' || !H.ch.visible || (tab === 'treasure' && T.reveal); // 宝箱を開けている間は名札を隠す（飛び出した中身に重ならない）
    if (!alert.hidden) { _v.copy(bob.position).setY(bob.position.y + 0.8).project(camera); alert.style.transform = `translate(${(_v.x * 0.5 + 0.5) * r.clientWidth}px, ${(-_v.y * 0.5 + 0.5) * r.clientHeight}px) translate(-50%, -100%)`; }
  }
  renderer.setAnimationLoop(frame);
  Object.assign(window.PLAY, { frame, F, T, C, S, H, dig, walkHere, doChore, setTab, cast, hook, chest, det, beeper }); // 確かめ用
  // 防具のくらし「歩く速さ」を自分の村人に効かせる（持ち物が変わったら合わせなおす）
  const gearSpeed = (s) => { if (s && s.tools) toolsNow = s.tools; H.speedMul = gearBoost(gearStats(config, (s && s.kit) || null), 'walk'); if (s) setArmor(H.ch, kitLook(s)); }; // 着た防具も自分の村人に見せる
  const bagStaff = !!(W.me && W.me.staff) || (W.mode === 'demo' && /^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname)); // 持ち物の一覧・記録（ためし）は管理者だけ
  const bagEl = $('bag'), bag = makeBag({ root: bagEl, store, config, L, guest, mode: W.mode, staff: bagStaff, gearNew: !!(W.me && W.me.staff) || !!(config.gearhub && config.gearhub.on) || (W.mode === 'demo' && /^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname)), onChange: () => gearSpeed(bag.state) });
  const BAGPAGE = { craft: 'craft', gear: 'gear', exch: 'trade', skill: 'skill' }; // 持ち物の中にあった画面を、それぞれのタイルで開く
  // 宝箱は宝探しの中（3D の下に出す）。持ち物と同じ作りの欄を、宝箱の画面だけで使う
  const boxEl = document.createElement('section'); boxEl.className = 'card pbag pbox'; boxEl.hidden = true; info.after(boxEl);
  const boxBag = makeBag({ root: boxEl, store, config, L, guest, mode: W.mode, onChange: () => gearSpeed(boxBag.state) }); boxBag.setSub('box');
  window.PLAY.bag = bag; // 確かめ用
  if (!guest) store.shop().then(gearSpeed).catch(() => {});
  // 探索のタブ（洞窟が開いた時だけ。5 つになるので、せまい画面では絵をはずして 1 行に収める）
  const caveEl = $('cave'), caveUi = makeCave({ root: caveEl, store, config, cave, guest, mode: W.mode });
  window.PLAY.cave = caveUi; // 確かめ用
  // トレード（掲示板。data/market.json）：タブが 6 つになる時は 3 つずつ 2 段（文字を折り返さない）
  const exC = (config.market && config.market.ex) || {}, exOn = !!exC.on || (exC.staff !== false && (!!(W.me && W.me.staff) || (W.mode === 'demo' && /^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname)))); // マーケット（取引所）：管理者（staff・手元の見本）だけ。みんなには config.market.ex.on
  const tradeEl = $('trade'), tradeUi = makeTrade({ root: tradeEl, store, config, market: await load('market').catch(() => null), villagers: await load('villagers').catch(() => []), me: guest ? null : v, day: (stateJ && stateJ.day) || 0, guest, mode: W.mode, ex: exOn });
  window.PLAY.trade = tradeUi; // 確かめ用
  // トレードは config.market.on が true の時だけ（まだテスト中。見本では見られる）
  const tradeOn = W.mode === 'demo' || !!(config.market && config.market.on) || (W.mode === 'live' && !!(W.me && W.me.staff)); // 管理者（ログイン中の staff）は先に使える。受け口も staff だけ通す
  // 寄贈は遊ぶページには出さない（町の画面で博物館を押した画面から寄贈する。js/chestpanel.js の openMuseumPanel）
  // 野菜畑（テスト）：config.farming.garden.on の時だけ（見本では見られる）。見本は畑の係として遊べる
  const farmOn = W.mode === 'demo'; // 本番では畑タブを出さない（12/7 本人の希望でタブを外した。島の野菜畑と毎日の畑の更新はそのまま）
  const farmEl = $('farm'), vlist = await load('villagers').catch(() => []);
  const farmKey = W.mode === 'demo' ? ((gardenCfg(config).staff[0] || {}).key || v.key) : v.key;
  if (farmOn && store.farmInit) store.farmInit(((await load('world').catch(() => ({}))) || {}).garden, farmKey);
  const farmUi = makeFarm({ root: farmEl, store, config, meKey: farmKey, guest, mode: W.mode, villagers: vlist });
  window.PLAY.farm = farmUi; // 確かめ用
  // 村（テスト）：動画の村の並び A を歩いて見る。play.html?village=1 か config.village.on が true の時だけ（js/play/village.js は その時だけ読む）
  const villageOn = new URLSearchParams(location.search).get('village') === '1'; // 本番では村タブを出さない（12/7 本人の希望で外した。確かめ用の ?village=1 だけ。ゲーセン・競技場の js は残す：トップの島から入る形にする）
  if (villageOn) {
    V = (await import('./village.js')).buildVillage({ config, villagers: vlist }); if (window.PLAY) window.PLAY.V = V; // 確かめ用
    vmark = new THREE.Mesh(new THREE.RingGeometry(0.18, 0.28, 20), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, depthWrite: false }));
    vmark.rotation.x = -Math.PI / 2; V.scene.add(vmark);
    window.PLAY.V = V; window.PLAY.villageWalk = villageWalk; // 確かめ用
    // 病気・体調不良（テスト）：EXTRAS の村の時だけ（js/play/sickness.js。記録は localStorage だけ）
    if (V.extras) import('./sickness.js').then((m) => { sick = m.attachSickness({ V, H, me: v, villagers: vlist, config, stage, camera, renderer, tag, walkTo, say: vSay }); window.PLAY.sick = sick; }).catch(() => {});
  }
  // ゲーセンのタブ（テスト）：見本・?arcade=1・?tab=arcade・config.arcade.on の時だけ
  const qs = new URLSearchParams(location.search), arcadeOn = W.mode === 'demo' || qs.get('arcade') === '1' || qs.get('tab') === 'arcade' || !!(config.arcade && config.arcade.on);
  // ためし（冒険・新しい装備・役職の知らせ）：管理者（staff）でログインしている時だけ。手元の確かめ（localhost）では見本・?tennis=1 でも出す。テニスはみんなに公開したので、この門を使わない
  const tnLocal = /^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname);
  const staffTry = !!(W.me && W.me.staff) || (tnLocal && (W.mode === 'demo' || qs.get('tennis') === '1'));
  // 整理した見た目（12/12 本人。ためし）：管理者（bagStaff）で config.tidy.on の時だけ。タイルを「遊び・島コイン・持ち物」の見出しで分け、ガチャ・着せ替え・インテリアは「おしゃれ」1 つ（中はタブ）。ほかの人は今のまま
  // 装備・クラフトの作り直し（12/12 本人）：管理者だけ。皆に出す時は config.gearhub.on を true にするだけ（js/play/gearhub.js）
  // 冒険とクラス：みんなに出すのは config.adventure.on（false の間は staffTry の人だけ）。出る物＝タイル・クラスの知らせ・クラフトの冒険の装備・装備の画面の上の「冒険の装備」。新しい装備（gearNew）・整理・取引所は別
  const advCfg = config.adventure || {}, advOn = staffTry || !!advCfg.on;
  const gearNew = staffTry || !!(config.gearhub && config.gearhub.on);
  const tidyOn = bagStaff && !!(config.tidy && config.tidy.on);
  // 村長の投票（12/15 本人）：config.mayorVote.on でみんなに。false の間は管理者（bagStaff＝staff・手元の見本）だけ。ログインしていない人には出さない（js/play/mayor.js）
  const mayorV = config.mayorVote || {}, mayorOn = !guest && Array.isArray(mayorV.cands) && mayorV.cands.length > 0 && (!!mayorV.on || bagStaff) && !mayorV.hide; // hide（12/27 本人「一旦なくして」）：管理者にも出さない。名前の横の「村長」はそのまま
  // メダル落とし（12/17 本人。ためし）：管理者（bagStaff＝staff・手元の見本）だけ。みんなには config.medalPusher.on。押すと medal.html（js/medal/）
  const medalOn = !guest && (bagStaff || !!(config.medalPusher && config.medalPusher.on));
  // 対戦（12/19 本人。ためし）：管理者（bagStaff＝staff・手元の見本）だけ。押すと pvp.html（js/pvp/）。今の相手は NPC
  const pvpOn = !guest && bagStaff;
  // テキサスポーカー（12/19 本人。ためし）：管理者（bagStaff＝staff・手元の見本）だけ。みんなに出すスイッチはまだない。押すと poker.html（js/poker/）
  const pokerOn = !guest && bagStaff;
  // 島スロット（12/19 本人「スロット作って欲しい」。ためし）：管理者（bagStaff＝staff・手元の見本）だけ。みんなには config.slot.on。押すと slot.html（js/slot/）
  const slotOn = !guest && (bagStaff || !!(config.slot && config.slot.on));
  // 島スロット 2 台目「秘境ハンター」（12/19 本人「モンスターと戦う台」。ためし）：管理者（bagStaff）だけ。みんなには config.slot2.on。押すと slot2.html（js/slot2/）
  const slot2On = !guest && (bagStaff || !!(config.slot2 && config.slot2.on));
  // 4桁くじ（12/27 本人。ためし）：管理者（bagStaff＝staff・手元の見本）だけ。みんなには config.kuji.on。押すと kuji.html（js/kuji/）
  const kujiOn = !guest && (bagStaff || !!(config.kuji && config.kuji.on));
  const OSH = [['gacha', 'capsule', 'ガチャ'], ['wear', 'shirt', '着せ替え'], ['room', 'armchair', 'インテリア']];
  let q = new URLSearchParams(location.search).get('tab'), oshSub = 'gacha';
  if (tidyOn && OSH.some(([k]) => k === q)) { oshSub = q; q = 'oshare'; } // 前の ?tab=gacha などは「おしゃれ」のそのタブで開く
  const okTabs = [...(mayorOn ? ['mayor'] : []), 'fish','treasure', 'chore', 'bag', ...(tradeOn ? ['trade'] : []), 'craft', 'gear' /* 装備：gearNew の人（管理者・config.gearhub.on）は 着る・ストーン・道具 をまとめた画面（js/play/gearhub.js）、ほかの人は前の持ち物の装備画面。冒険の準備は技・紋章だけ */, 'exch', 'skill', ...(arcadeOn ? ['arcade'] : []), ...(pvpOn ? ['pvp'] : []), ...(pokerOn ? ['poker'] : []), ...(kujiOn ? ['kuji'] : []), 'tennis', ...(advOn ? ['dungeon'] : []) /* レイドは冒険のモードから入る */, ...(caveOn ? ['cave'] : []), ...(farmOn ? ['farm'] : []), ...(V ? ['village'] : [])]; // タイルの並び（12/7 本人の見本：釣り・宝探し・おてつだい・持ち物・マーケット…。本番にある遊びだけ）
  // タイルの絵と名前（[アイコン, 名前]）。レイドは冒険のモードから入る
  const TILE = { fish: ['fish', '釣り'], treasure: ['gift', '宝探し'], chore: ['trees', 'おてつだい'], arcade: ['gamepad-2', 'ゲーセン'], tennis: ['trophy', 'テニス'], village: ['house', '村'], farm: ['sprout', '畑'], cave: ['pickaxe', '探索'], bag: ['backpack', '持ち物'], trade: ['rotate-cw', 'トレード'],
    craft: ['hammer', 'クラフト'], gear: ['shield', '装備'], exch: ['arrow-left-right', '交換所'], skill: ['award', bagStaff ? '記録' : '熟練度'], dungeon: ['door-open', '冒険'], mayor: ['vote', '村長の投票'], medal: ['coins', 'コロコロタワー'], slot: ['dices', 'スロット'], slot2: ['swords', '秘境ハンター'], pvp: ['swords', '対戦'], poker: ['spade', 'ポーカー'], kuji: ['ticket', '4桁くじ'] };
  // ダンジョン（ためし）：仲間 4 体で左右に向き合うオートバトル。config.adventure.on でみんなに（advOn）。押すと dungeon.html を開く
  // 島コイン（config.coin.on。手元の確かめは ?coin=1）：数えるのは受け口の /play/coin（js/play/coinpanel.js の coinClient）。ログインしていない人はタイルだけ出し、押すとログインへ
  const coinTiles = !!(config.coin && config.coin.on) || /[?&]coin=1\b/.test(location.search);
  const coinOn = !guest && coinTiles;
  const toolsOn = !guest && (coinOn || W.mode === 'demo'); // 道具（島コインと素材でレベル上げ。js/play/tools.js）
  const COIN_TILES = { ...(toolsOn && !gearNew /* gearNew の人は「装備」の中の 道具 タブ */ ? { tools: ['pickaxe', '道具'] } : {}), ...(coinTiles ? { mission: ['scroll-text', 'ミッション'], ...(tidyOn ? { oshare: ['shirt', 'おしゃれ'] } : { gacha: ['capsule', 'ガチャ'], room: ['armchair', 'インテリア'], wear: ['shirt', '着せ替え'] }) } : {}) };
  Object.assign(TILE, COIN_TILES); okTabs.splice(okTabs.indexOf('bag') + 1, 0, ...Object.keys(COIN_TILES));
  // 遊ぶの入り口（12/7 本人の希望）：上に名前の行、下に大きいアイコンのタイル（出している遊びだけ）。
  //   押すとその遊び、「遊ぶにもどる」でタイルへ（?tab=〇〇 の時はその遊びを直接開く）
  const hub = document.createElement('div'); hub.className = 'phub-wrap';
  // 冒険は村人 Lv（config.adventure.classLv）から（12/13 本人。みんなに効く）。足りない間は鍵つきのタイル。管理者は Lv に関係なく入れる（手元は ?lv=3 でためせる）
  const advNeed = advCfg.classLv || 5, advQLv = tnLocal && /^\d+$/.test(qs.get('lv') || '');
  const advLock = !guest && !(W.me && W.me.staff) && !(tnLocal && !advQLv) && (advQLv ? +qs.get('lv') : (L.level || 1)) < advNeed;
  if (advLock && !document.getElementById('phublock-css')) { const st = document.createElement('style'); st.id = 'phublock-css'; st.textContent = '.phub-tile.phub-lock{position:relative;background:#f4efe6;color:#9a8a74;border-style:dashed}.phub-tile.phub-lock>span{white-space:nowrap}.phub-tile.phub-lock>small{margin-top:-4px;font-size:min(11px,2.8vw);font-weight:800;color:#b08a4a;white-space:nowrap}'; document.head.append(st); }
  const tileBtn = (k) => (k === 'dungeon' && advLock ? `<button type="button" class="phub-tile phub-lock" role="listitem" data-go="${k}" aria-disabled="true">${icon('lock', { size: 30 })}<span>${esc(TILE[k][1])}</span><small>村人 Lv${advNeed} から</small></button>` : `<button type="button" class="phub-tile" role="listitem" data-go="${k}">${icon(TILE[k][0], { size: 30 })}<span>${esc(TILE[k][1])}</span></button>`);
  const shown = okTabs.filter((k) => TILE[k]);
  if (tidyOn) { // 見出しで 3 段（どの段も同じ列数の格子なので、タイルの横幅はそろう）
    const GROUP = [['遊び', 'gamepad-2', ['mayor', 'fish', 'treasure', 'chore', 'arcade', 'medal', 'slot', 'slot2', 'pvp', 'poker', 'tennis', 'dungeon', 'cave', 'farm', 'village']], ['島コイン', 'coins', ['mission', 'oshare', 'kuji']], ['持ち物', 'backpack', []]];
    const inG = new Set(GROUP.flatMap((g) => g[2]));
    GROUP[2][2] = shown.filter((k) => !inG.has(k)); // 持ち物・道具・クラフト・装備・交換所・記録・トレード
    hub.innerHTML = GROUP.map(([t, ic, ks]) => { const list = ks.filter((k) => shown.includes(k)); return list.length ? `<h2 class="phub-h">${icon(ic, { size: 18 })}<span>${t}</span></h2><div class="phub" role="list">${list.map(tileBtn).join('')}</div>` : ''; }).join('');
    hub.classList.add('phub-tidy');
  } else hub.innerHTML = `<div class="phub" role="list">${shown.map(tileBtn).join('')}</div>`;
  const back = document.createElement('button'); back.type = 'button'; back.className = 'pinv-back'; back.innerHTML = `${icon('arrow-left', { size: 18 })}<span>遊ぶにもどる</span>`;
  stage.before(hub, back);
  // 役職がえらべるようになった知らせ（冒険が出ている人だけ＝advOn）：村人の Lv（上の名前の行と同じ L.level）が 5 になり、この端末でまだ役職を決めていない間は毎回（決めたら消える）。
  //   押すとダンジョンの「じゅんび」の役職（dungeon.html?prep=job）へ。?lv=5 で Lv を決めてためせる（その時は何回でも出す）
  try {
    const lvT = /^\d+$/.test(qs.get('lv') || '') ? +qs.get('lv') : (L.level || 1);
    if (advOn && !guest && lvT >= (advCfg.classLv || 5) && !localStorage.getItem('town.myjob')) { // 12/11 本人「× はなくていい。選ぶまで出てくるように」：役職を決めるまで毎回出す（閉じるボタンなし）
      if (!document.getElementById('pjobinv-css')) { const st = document.createElement('style'); st.id = 'pjobinv-css'; st.textContent = '.pjobinv{display:flex;gap:6px;align-items:stretch;margin:0 0 12px}.pjobinv .pji-go{flex:1;min-width:0;display:flex;align-items:center;gap:10px;padding:10px 12px;border:2px solid #e8b020;border-radius:14px;background:linear-gradient(150deg,#fff3cc,#fffaf0 65%);font:inherit;color:#3a2e22;text-align:left;cursor:pointer;box-shadow:0 3px 0 #ecd9a6;animation:pjiin .45s ease-out}.pjobinv .pji-go>svg:first-child{flex:none;color:#c8902a}.pjobinv .pji-go>span{flex:1;min-width:0;display:flex;flex-direction:column;gap:1px}.pjobinv b{font-size:min(15px,3.6vw);white-space:nowrap}.pjobinv small{font-size:min(12px,3vw);font-weight:700;color:#8a7a66;white-space:nowrap}.pjobinv .pji-go>svg:last-child{flex:none;color:#c8902a}.pjobinv .pji-x{flex:none;width:44px;border:2px solid #e6d8c0;border-radius:14px;background:#fffaf0;display:grid;place-items:center;cursor:pointer;color:#8a7a66}@media (max-width:420px){.pjobinv .pji-go>svg:last-child{display:none}.pjobinv .pji-go{gap:8px;padding:9px 10px}}@keyframes pjiin{0%{transform:translateY(-6px);opacity:0}100%{transform:none;opacity:1}}'; document.head.append(st); }
      const jb = document.createElement('div'); jb.className = 'pjobinv'; jb.setAttribute('role', 'status');
      jb.innerHTML = `<button type="button" class="pji-go">${icon('swords', { size: 26 })}<span><b>クラスがえらべるようになりました！</b><small>6 つのクラスから 1 つえらぼう</small></span>${icon('chevron-right', { size: 20 })}</button>`;
      jb.querySelector('.pji-go').onclick = () => location.assign('dungeon?prep=job'); // 役職はダンジョンの「じゅんび」にまとめた（12/11）
      hub.prepend(jb);
    }
  } catch (e) { /* 知らせは出なくてもよい */ }
  // レイドの 1 行（管理者と、config.adventure.raid が on の時）：開いている間は「敵が攻めてきた！」、閉じている間は次の時間。押すとレイドへ
  // テニス大会（土日）の 1 行：開催中だけ、タイルのいちばん上に。押すとテニスの「テニス大会」の画面（12/19 本人）
  import('../tnlgnote.js').then((m) => { if (m.tnLgOpen(config.tnLeague)) hub.prepend(m.tnLgNote(config.tnLeague, { guest })); }).catch(() => {});
  if ((W.me && W.me.staff) || (advCfg.raid && !guest)) import('../raidwin.js').then((m) => hub.prepend(m.raidNote(advCfg))).catch(() => {});
  // ミッション（テストだけ：島コインが on か ?coin=1）：前のデイリーミッションの見た目のまま、島コインの枚数を足す（js/play/coinpanel.js の renderMissions）
  const misEl = document.createElement('section'); misEl.className = 'card pmission'; misEl.id = 'mission'; misEl.hidden = true; (arcEl || info).after(misEl);
  // ガチャ（テストだけ）：前に作ったガチャの画面（gacha_coin.html＝gacha_test.html の写し）を枠で出し、払うのは島コイン（受け口の /play/coin）
  const gacEl = document.createElement('section'); gacEl.className = 'card pgacha'; gacEl.id = 'gacha'; gacEl.hidden = true; misEl.after(gacEl);
  const coinCl = () => (window.PLAY.coin ? Promise.resolve(window.PLAY.coin) : import('./coinpanel.js').then((m) => (window.PLAY.coin = window.PLAY.coin || m.coinClient(config, W)))); // ミッション・ガチャで同じ数を使う
  // 12/11 本人「遊ぶのレイアウトをきれいに」：上の名前の行に、コイン（絵＋数）を 1 つだけ出して上に固定する（ゲーセン・ミッション・道具で同じ数）
  if (coinOn) {
    const pw = who.querySelector('.pwho'), chip = document.createElement('span'); chip.className = 'pw-coin'; chip.title = 'コイン';
    chip.innerHTML = '<img src="icons/coin.svg" alt="コイン" width="22" height="22"><b>…</b>';
    if (pw) { pw.querySelector('.pw-me').before(chip); who.classList.add('pwho-stick'); document.documentElement.classList.add('has-pcoin'); }
    coinCl().then((cl) => { const show = () => { if (cl.S) chip.querySelector('b').textContent = cl.S.coin; }; cl.subs.push(show); if (cl.S) show(); else cl.call(undefined).catch(() => {}); });
  }
  // 道具（テスト。見本か島コインのテストの時だけ）：持ち物とは別の欄。レベル上げに島コインと素材（js/play/tools.js）
  const toolEl = document.createElement('section'); toolEl.className = 'card ptools'; toolEl.id = 'tools'; toolEl.hidden = true; gacEl.after(toolEl);
  let toolsUi = null;
  // 12/11：道具の画面のコインは上の行と同じ数にする（見本の店は 1500 枚を持つので、使った分だけ引いて上の行の数から出す）
  function toolStore() {
    if (!coinOn || W.mode !== 'demo') return store; // 本番の島コインは店の数がそのまま正しい
    let base = null; const ts = Object.create(store);
    const fix = async (r) => { if (!r || typeof r.coin !== 'number') return r; if (base === null) base = r.coin; const cl = await coinCl(); if (!cl.S) await cl.call(undefined).catch(() => {}); if (cl.S) r.coin = Math.max(0, cl.S.coin - (base - r.coin)); return r; };
    ts.shop = (...a) => store.shop(...a).then(fix); ts.shopDo = (...a) => store.shopDo(...a).then(fix);
    return ts;
  }
  // インテリア・着せ替え（本番 12/9 の画面 interior.html・gacha_coin.html?mode=wear）：parent.PLAY.coinRelease（数・持ち物の写し）を読む
  const roomEl = document.createElement('section'); roomEl.className = 'card proom'; roomEl.id = 'room'; roomEl.hidden = true; toolEl.after(roomEl);
  const wearEl = document.createElement('section'); wearEl.className = 'card pwear'; wearEl.id = 'wear'; wearEl.hidden = true; roomEl.after(wearEl);
  // 新しい装備（gearNew）：着る・ストーン・道具 を 1 つに。クラフトの下に 冒険の素材で作る装備
  const gearEl = document.createElement('section'); gearEl.className = 'card pgear'; gearEl.id = 'gear'; gearEl.hidden = true; wearEl.after(gearEl);
  const forgeEl = document.createElement('section'); forgeEl.className = 'card pforge'; forgeEl.hidden = true; bagEl.after(forgeEl);
  const advWearEl = document.createElement('section'); advWearEl.className = 'card pforge pgear'; advWearEl.hidden = true; bagEl.before(advWearEl); let advWearUi = null; // 冒険の装備を着る（gearNew の人は「装備」の中）
  let gearUi = null, forgeUi = null;
  const mayEl = document.createElement('section'); mayEl.className = 'card pmayor'; mayEl.id = 'mayor'; mayEl.hidden = true; gearEl.after(mayEl); let mayUi = null; // 村長の投票
  const PANEL = { mission: misEl, gacha: gacEl, tools: toolEl, room: roomEl, wear: wearEl, ...(gearNew ? { gear: gearEl } : {}), ...(mayorOn ? { mayor: mayEl } : {}) };
  const FRAME = { gacha: 'gacha_coin?mode=gacha&coin=1', room: 'interior', wear: 'gacha_coin?mode=wear' };
  // おしゃれ（tidyOn の時だけ）：上に等分のタブ（ガチャ・着せ替え・インテリア）、下にそれぞれの画面。開いた画面の枠は残しておく（切りかえで読み直さない）
  let oshEl = null;
  if (tidyOn) {
    oshEl = document.createElement('section'); oshEl.className = 'poshare'; oshEl.id = 'oshare'; oshEl.hidden = true;
    oshEl.innerHTML = `<div class="posh-tabs" role="tablist" aria-label="おしゃれ">${OSH.map(([k, ic, t]) => `<button type="button" role="tab" data-osh="${k}" aria-selected="false">${icon(ic, { size: 18 })}<span>${t}</span></button>`).join('')}</div>`;
    wearEl.after(oshEl); oshEl.append(gacEl, wearEl, roomEl);
    PANEL.oshare = oshEl;
    oshEl.querySelector('.posh-tabs').addEventListener('click', (e) => { const b = e.target.closest('[data-osh]'); if (b) { oshSub = b.dataset.osh; openPanel('oshare'); } });
  }
  const coinReady = () => coinCl().then(async (cl) => { if (!cl.S) await cl.call(undefined); window.PLAY.coinRelease = { client: cl, scope: W.mode === 'demo' ? 'demo' : String(v.key), skin: Number(v.skin) || 0 }; return cl; });
  function openPanel(k) {
    if (k === 'oshare') {
      for (const b of oshEl.querySelectorAll('[data-osh]')) { const on = b.dataset.osh === oshSub; b.classList.toggle('on', on); b.setAttribute('aria-selected', on ? 'true' : 'false'); }
      for (const [s] of OSH) PANEL[s].hidden = s !== oshSub;
      openPanel(oshSub); return;
    }
    const el = PANEL[k];
    if (k === 'tools') { import('./tools.js').then((m) => { toolsUi = toolsUi || m.makeTools({ root: toolEl, store: toolStore(), config, onChange: (st) => gearSpeed(st) }); window.PLAY.tools = toolsUi; toolsUi.refresh(); }); return; }
    if (k === 'gear') { Promise.all([import('./gearhub.js'), import('../workshop.js')]).then(([m, ws]) => { gearUi = gearUi || m.makeGearHub({ root: gearEl, makeBag, ws, store, config, L, guest, mode: W.mode, mountTools: toolsOn ? (el) => import('./tools.js').then((t2) => { const u = t2.makeTools({ root: el, store: toolStore(), config, onChange: (st) => gearSpeed(st) }); u.refresh(); return u; }) : null, onChange: (st) => gearSpeed(st) }); window.PLAY.gearhub = gearUi; gearUi.refresh(); }); return; }
    if (k === 'mayor') { import('./mayor.js').then((m) => { mayUi = mayUi || m.makeMayor({ root: mayEl, config, W, villagers: vlist }); window.PLAY.mayor = mayUi; mayUi.refresh(); }); return; }
    if (k === 'mission') { Promise.all([import('./coinpanel.js'), coinCl()]).then(([m, cl]) => m.renderMissions(misEl, { config, W, client: cl })); return; }
    if (el.querySelector('iframe')) return;
    el.textContent = '読み込み中…';
    coinReady().then(() => { const fr = document.createElement('iframe'); fr.title = (TILE[k] || [])[1] || (OSH.find((o) => o[0] === k) || [])[2] || k; fr.src = FRAME[k]; fr.style.cssText = `display:block;width:100%;height:max(640px, calc(100dvh - ${oshEl ? 214 : 160}px));border:0;border-radius:12px;background:transparent`; el.replaceChildren(fr); })
      .catch(() => { const b = document.createElement('button'); b.type = 'button'; b.className = 'btn'; b.textContent = 'もう一度読み込む'; b.onclick = () => { el.replaceChildren(); openPanel(k); }; el.replaceChildren('島コインを読み込めませんでした。', document.createElement('br'), b); });
  }
  function showHub() {
    if (C.busy || T.busy || (tab === 'fish' && F.state !== 'ready' && F.state !== 'card')) { say('いまの遊びが終わってから もどってね'); return; } // ゲーセンは止めておくだけなので、遊んでいる途中でももどれる
    hub.hidden = false; back.hidden = true; card.hidden = true;
    for (const e of [stage, info, bagEl, boxEl, caveEl, tradeEl, farmEl, arcEl, tnEl, misEl, gacEl, toolEl, roomEl, wearEl, oshEl, gearEl, forgeEl, advWearEl, mayEl]) if (e) e.hidden = true;
    arcShow(false); tnShow(false); renderer.setAnimationLoop(null); // タイルの間は 3D を止める
    try { history.replaceState(null, '', location.pathname + location.search.replace(/([?&])tab=[a-z]+&?/, '$1').replace(/[?&]$/, '')); } catch (e) { /* なくてもよい */ }
  }
  // 島の 3D を回すのは、その画面を出す遊び（釣り・宝探し・おてつだい など）の時だけ。ゲーセン・持ち物などの間は止めて軽くする（12/8）
  function openTile(k) {
    if (!okTabs.includes(k)) return;
    // 役職・レイドの入口は冒険（ダンジョン）へまとめた（12/11）
    if (k === 'slot') { location.assign('slot'); return; } // 島スロット（ためし）は別のページ
    if (k === 'slot2') { location.assign('slot2'); return; } // 秘境ハンター（ためし）も別のページ
    if (k === 'medal') { location.assign('medal'); return; } // メダル落とし（ためし）は別のページ
    if (k === 'pvp') { location.assign('pvp'); return; } // 対戦（ためし・管理者だけ）も別のページ
    if (k === 'kuji') { location.assign('kuji'); return; } // 4桁くじ（ためし）も別のページ
    if (k === 'poker') { location.assign('poker'); return; } // テキサスポーカー（ためし・管理者だけ）も別のページ
    if (k === 'dungeon') { if (!advLock) location.assign('dungeon'); return; } // 鍵つき（村人 Lv が足りない）の間は開かない // ダンジョン（ためし）も別のページ
    hub.hidden = true; back.hidden = false;
    for (const el of [stage, info, bagEl, boxEl, caveEl, tradeEl, farmEl, arcEl, tnEl, misEl, gacEl, toolEl, roomEl, wearEl, oshEl, gearEl, forgeEl, advWearEl, mayEl]) if (el) el.hidden = true;
    if (PANEL[k]) {
      arcShow(false); tnShow(false); renderer.setAnimationLoop(null);
      PANEL[k].hidden = false; openPanel(k);
      const qs = location.search.replace(/([?&])tab=[a-z]+&?/, '$1').replace(/[?&]$/, '');
      try { history.replaceState(null, '', location.pathname + qs + (qs ? '&' : '?') + 'tab=' + k); } catch (e) { /* なくてもよい */ }
      return;
    }
    setTab(k);
    if (advOn && !gearNew && k === 'gear') { advWearEl.hidden = false; import('./gearhub.js').then(async (m) => { advWearUi = advWearUi || m.wearSection(advWearEl); advWearUi.refresh(); if (!guest && (await m.flushDgShards(store))) bag.refresh(); }); }
    if ((gearNew || advOn) && k === 'craft') { forgeEl.hidden = false; import('./gearhub.js').then((m) => { forgeUi = forgeUi || m.forgeSection(forgeEl, store, coinOn ? coinCl() : null); forgeUi.refresh(); }); } // クラフト：島の道具・防具の下に 冒険の素材で作る装備
    renderer.setAnimationLoop(stage.hidden ? null : frame);
    if (!stage.hidden) resize();
  }
  hub.addEventListener('click', (e) => {
    const tile = e.target.closest('.phub-tile');
    if (!tile) return;
    if (guest && Object.hasOwn(COIN_TILES, tile.dataset.go)) location.assign('login');
    else openTile(tile.dataset.go);
  });
  back.addEventListener('click', showHub);
  window.PLAY.hub = { el: hub, back, show: showHub, open: openTile }; // 確かめ用
  // ゲーセンの JS は、タイルの一覧を出して手があいた時に先に読んでおく（押してからの待ちを短く。台を作るのは押してから）
  if (okTabs.includes('arcade')) { const pre = () => import('./arcade.js').catch(() => {}); if (window.requestIdleCallback) requestIdleCallback(pre, { timeout: 4000 }); else setTimeout(pre, 2000); }
  const openRequestedTile = okTabs.includes(q) && (!guest || !Object.hasOwn(COIN_TILES, q));
  if (openRequestedTile) openTile(q); else { setTab('fish'); showHub(); }
  addEventListener('pageshow', (e) => { if (e.persisted && !openRequestedTile) showHub(); }); // もどるで戻って来た時も、タイルの一覧から
  if (guest) hub.querySelectorAll('.phub-tile').forEach((b) => { if (b.dataset.go !== 'fish') b.title = 'つながると遊べます'; });
}

main().catch(showError);

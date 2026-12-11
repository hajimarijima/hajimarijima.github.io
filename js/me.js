// 自分の村人（me.html）：DM で届いた専用のリンクでつながった人の、村人の姿・名前・レベル・称号・持ち物と、設定（誕生日・好きな食べ物・MBTI）。
// つながっていない人には「DM で『住みたい』と送ると、あなた専用のリンクが届きます」の案内。?demo-me=1 で見本。
import * as THREE from 'three';
import { nav, esc, load, titleBadges, bestFishText, JOB, showError } from './common.js';
import { icon } from './icons.js';
import { slotsHtml } from './invslots.js';
import { makeCharacter, animate, setAccent, setArmor, chibiOf } from './character.js';
import { armorLook } from './smithing.js';
import { kitLook } from './workshop.js';
import { skinSrc, skinSlim } from './common.js';
import { whoami, atName, api, forget, withDemo, loginFormHtml, bindLoginForm } from './mine.js';
import { renderReferral } from './referral.js';
import { listOf, pick } from './choices.js'; // 好きな食べ物は選ぶだけ（js/choices.json）
import { renderLookEdit } from './lookedit.js';

nav('me.html');
const main = document.getElementById('main');

async function run() {
  const W = await whoami();
  const config = W.config || (await load('config'));
  const word = config.joinWord || '住みたい';
  if (!W.villager) {
    main.innerHTML = `<h1>自分の村人</h1><section class="card mecard"><div class="me-lead">${icon('log-in', { size: 28 })}<p><b>DM の ID でログイン</b></p></div>` +
      loginFormHtml() +
      `<ol class="me-steps"><li>DM で「${esc(word)}」と送る</li><li>返事の最後の行に ID が届く</li><li>ID を上に入れて遊ぶ</li></ol>` +
      (W.error && !W.expired ? `<p class="err">${esc(W.error)}</p>` : '') +
      (W.off ? '<p class="muted"><span class="demo">準備中</span> 受け口を準備しています。もうしばらく待ってね。</p>' : '') +
      `<div class="me-btns"><a class="btn sub" href="./?join=dm">${icon('send', { size: 18 })}<span>DM の案内</span></a><a class="btn sub" href="me.html?demo-me=1">見本を見る</a></div>` +
      '<p class="muted">一度入れると端末が覚えます。<br>別のスマホでも同じ ID で入れます。<br>ID は人に教えないでね。</p></section>';
    bindLoginForm(main, config, () => location.replace('me.html'));
    return;
  }
  const v = W.villager;
  const life = await load('life').catch(() => ({}));
  const L = life[v.key] || {};
  const lv = L.level || 1, xp = L.xp || 0, base = L.xpBase || 0, nxt = L.xpNext || 1;
  const pct = Math.max(0, Math.min(100, ((xp - base) / Math.max(1, nxt - base)) * 100));
  const demo = W.mode === 'demo';
  const tb = titleBadges(v, config, L);
  const fish = bestFishText(L, config);
  main.innerHTML = `<h1>自分の村人</h1>` + (demo ? '<p><span class="demo">見本の画面（保存しません）</span></p>' : '') +
    `<section class="card mecard meprof"><div class="me-view" id="meview"></div><div class="me-main">` +
    `<h2 class="me-name">${esc(atName(v))}</h2><p class="muted me-you">あなたは ${esc(atName(v))} として島にいます</p>` +
    `<div class="lvrow"><b class="lv">Lv${lv}</b><div class="xpbar"><i style="width:${pct}%"></i></div><span class="muted">${esc(JOB[L.job] || 'まだ作業なし')}</span></div>` +
    (tb ? `<div class="me-row"><span class="me-k">称号・バッジ</span>${tb}</div>` : '<div class="me-row"><span class="me-k">称号・バッジ</span><span class="muted">まだありません</span></div>') +
    `<div class="me-row"><span class="me-k">持ち物</span>${slotsHtml(L, config)}</div>` +
    (fish ? `<div class="me-row"><span class="me-k">釣り</span><span>${esc(fish.replace('いちばんの大物：', ''))}</span></div>` : '') +
    `<div class="me-btns"><a class="btn" href="${withDemo('play.html')}">${icon('gamepad-2', { size: 18 })}<span>遊ぶ</span></a></div>` +
    '</div></section>' +
    `<h2 class="me-h">${icon('circle-user', { size: 20 })}<span>見た目を変える</span></h2><section class="card mecard lookedit" id="melook"></section>` +
    `<h2 class="me-h">${icon('sliders-horizontal', { size: 20 })}<span>設定</span></h2>` +
    // 鉱石の持ち方（自分で持つ／倉庫）の選ぶ欄はなくした。掘った鉱石はいつも自分の持ち物に入る（tools/oremode.js）
    `<section class="card mecard"><form id="setf"><fieldset class="me-set me-bday"><legend>誕生日</legend>` +
    `<div class="me-bdrow"><label><select id="bdm" aria-label="誕生日の月">${Array.from({ length: 12 }, (_, i) => `<option value="${i + 1}">${i + 1}</option>`).join('')}</select><span>月</span></label>` +
    `<label><select id="bdd" aria-label="誕生日の日"></select><span>日</span></label></div>` +
    '<small class="muted">その日の夕方、島の広場でみんながパーティを開いてくれます。コメント「誕生日 3/14」でも変えられます。</small>' +
    `</fieldset><fieldset class="me-set me-bday"><legend>好きな食べ物・MBTI</legend>` +
    `<div class="me-bdrow"><label class="me-food"><span>食べ物</span><select id="pfood" aria-label="好きな食べ物"><option value="">えらぶ</option>${listOf('food').map((f) => `<option>${esc(f)}</option>`).join('')}</select></label>` +
    `</div><div class="me-mbti"><span class="me-mbk">MBTI</span><div class="mbgrid" role="group" aria-label="MBTI">${['E', 'N', 'T', 'J', 'I', 'S', 'F', 'P'].map((c, i) => `<label class="mbbtn"><input type="radio" name="mb${i % 4}" value="${c}"><span>${c}</span></label>`).join('')}</div><b class="mbnow" id="mbnow"></b></div>` +
    '<small class="muted">村人のカードに出ます。食べ物は一覧から選びます。</small>' +
    `</fieldset><div class="me-save"><button type="submit" class="savebtn">保存</button><span class="muted" id="setmsg" role="status"></span></div>` +
    '<p class="muted">保存した設定は、次の日の島の暮らしから使われます。</p></form></section>' +
    `<h2 class="me-h">${icon('user-plus', { size: 20 })}<span>友だちを招待</span></h2><section class="card mecard refcard" id="meref"></section>` + // 招待リンクは本人のここだけ（js/referral.js）
    // 郵便受け（手紙）と家を飾るは出さない（js/mepost.js は消した）：手紙はなくした（チャット欄があるため）・家の飾りは 1 軒 4〜8 人になったので今は休み
    `<section class="card mecard me-out"><p class="muted">この端末で自分の村人として遊ぶのをやめる時は「この端末から出る」。もう一度遊ぶには、DM のリンクを開き直します。</p><button type="button" class="btn sub" id="out">${icon('log-out', { size: 18 })}<span>この端末から出る</span></button><span class="muted" id="outmsg"></span></section>`;

  // 設定
  // 誕生日（月・日のえらぶ欄。今の誕生日：web で保存した日 → 島の村人の誕生日）
  const DAYS = [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  const bdm = main.querySelector('#bdm'), bdd = main.querySelector('#bdd');
  const fillD = () => { const keep = +bdd.value || 1, n = DAYS[+bdm.value - 1]; bdd.innerHTML = Array.from({ length: n }, (_, i) => `<option value="${i + 1}">${i + 1}</option>`).join(''); bdd.value = String(Math.min(keep, n)); };
  const bd0 = (demo && demoBd) || (W.me && W.me.settings && W.me.settings.birthday) || v.birthday || '01-01';
  bdm.value = String(+bd0.slice(0, 2) || 1); fillD(); bdd.value = String(+bd0.slice(3, 5) || 1);
  bdm.onchange = fillD;
  const bdVal = () => String(bdm.value).padStart(2, '0') + '-' + String(bdd.value).padStart(2, '0');
  // 好きな食べ物・MBTI（今の値：web で保存した値 → 島の村人の値）。変えた時だけ送る（コメントで変えた値を上書きしないため）
  const S0 = (W.me && W.me.settings) || {};
  const pfood = main.querySelector('#pfood'), mbnow = main.querySelector('#mbnow');
  let food0 = pick('food', (demo && demoFood) || S0.food || (v.profile && v.profile.food) || ''), mbti0 = (demo && demoMbti) || S0.mbti || (MBTI16.includes(v.mbti) ? v.mbti : '');
  pfood.value = food0;
  // MBTI：E/I・N/S・T/F・J/P の 4 列から 1 つずつ（横 4 つ × 2 行のボタン）
  const mbRadios = [...main.querySelectorAll('.mbgrid input')];
  const mbVal = () => [0, 1, 2, 3].map((i) => (mbRadios.find((r) => r.name === 'mb' + i && r.checked) || {}).value || '').join('');
  const showMb = () => { const t = mbVal(); mbnow.textContent = t.length === 4 ? t : '4 つえらんでね'; };
  mbRadios.forEach((r) => { r.checked = mbti0.length === 4 && mbti0['ENTJISFP'.indexOf(r.value) % 4] === r.value; r.onchange = showMb; });
  showMb();
  const pmbti = { get value() { const t = mbVal(); return t.length === 4 ? t : ''; } };
  main.querySelector('#setf').onsubmit = async (e) => {
    e.preventDefault();
    const m = main.querySelector('#setmsg');
    const bd = bdVal();
    const food = pick('food', pfood.value), mbti = pmbti.value; // 一覧の中から選んだ物だけ
    const body = { birthday: bd };
    if (food && food !== food0) body.food = food;
    if (mbti && mbti !== mbti0) body.mbti = mbti;
    m.textContent = '保存しています…';
    try {
      if (demo) { demoBd = bd; if (body.food) demoFood = food; if (body.mbti) demoMbti = mbti; m.textContent = '見本なので保存していません。'; return; }
      await api(config, '/me/settings', body);
      if (body.food) food0 = food; if (body.mbti) mbti0 = mbti;
      m.textContent = '保存しました。次の日の島から使われます。';
    } catch (err) { m.textContent = '保存できませんでした：' + err.message; }
  };
  main.querySelector('#out').onclick = () => {
    const m = main.querySelector('#outmsg');
    if (demo) { m.textContent = '見本なので、何も消していません。'; return; }
    if (!confirm('この端末から出ますか？（もう一度遊ぶには、DM のリンクを開き直します）')) return;
    forget(); location.replace('me.html');
  };
  if ((W.me && W.me.staff) || (demo && /^(localhost|127\.0\.0\.1)$/.test(location.hostname))) gearSkills(main, demo); // 手元の見本でも確かめられるように // 管理者だけ（ためし）：装備の「スキル」
  viewer(document.getElementById('meview'), v, L, config);
  // 見た目を変える（js/lookedit.js）。今の値：web で保存した見た目（島に入る前でも）→ 島の村人の見た目
  const SL = (W.me && W.me.settings) || {};
  const webNewer = SL.look && !(v.lookAt && Date.parse(v.lookAt) >= Date.parse(SL.lookAt || SL.at || 0));
  renderLookEdit(document.getElementById('melook'), v, {
    opt0: demo ? demoLook : webNewer ? SL.look : v.look && v.look.opt,
    save: async (o) => {
      if (demo) { demoLook = o; return '見本なので保存していません。'; }
      await api(config, '/me/settings', { look: o });
      return '保存しました。次の日の島から、この見た目になります。';
    },
  });
  load('villagers').then((vs) => renderReferral(document.getElementById('meref'), v, vs, config)).catch((e) => console.warn('招待', e));
  if (W.me && W.me.staff) import('./playtime.js').then((m) => m.renderPlaytime(main, W)).catch((e) => console.warn('プレイ時間', e)); // 管理者だけ
}
let demoBd = null, demoFood = null, demoMbti = null, demoLook = null;

// 装備（管理者だけ・ためし）：「スキル」は役職の 4 つの入れかえと技の力（job_test.html?view=skills を中に置く。記録は town.jobtest／town.myjob＝戦いの準備と同じ）。
//   「防具・ストーン」は遊ぶの持ち物の装備（play.html?tab=gear）へ
function gearSkills(main, demo) {
  if (!document.getElementById('megear-css')) { const st = document.createElement('style'); st.id = 'megear-css'; st.textContent = '.megear{padding:10px}.me-gtabs{display:flex;gap:6px;margin:0 0 8px}.me-gtabs>*{display:inline-flex;align-items:center;gap:5px;padding:6px 12px;border-radius:999px;border:1.5px solid #e2d3b4;background:#fff;color:#5a4a36;font:800 13px/1.2 inherit;text-decoration:none;white-space:nowrap}.me-gtabs>.on{background:#c0662a;border-color:#c0662a;color:#fff}.me-skf{display:block;width:100%;height:420px;border:0;background:transparent}'; document.head.append(st); }
  const box = document.createElement('div');
  box.innerHTML = `<h2 class="me-h">${icon('shield', { size: 20 })}<span>装備</span></h2><section class="card mecard megear"><div class="me-gtabs"><button type="button" class="on" aria-pressed="true">${icon('sparkles', { size: 16 })}<span>スキル</span></button><a href="${withDemo('play.html?tab=gear')}">${icon('gem', { size: 16 })}<span>防具・ストーン</span></a></div>` +
    `<iframe class="me-skf" src="job_test.html?view=skills&embed=1${demo ? '&demo-me=1' : ''}" title="スキル"></iframe></section>`;
  main.querySelector('.meprof').after(...box.children);
}
const MBTI16 = ['INTJ', 'INTP', 'ENTJ', 'ENTP', 'INFJ', 'INFP', 'ENFJ', 'ENFP', 'ISTJ', 'ISFJ', 'ESTJ', 'ESFJ', 'ISTP', 'ISFP', 'ESTP', 'ESFP'];

// 村人の 3D の姿（ゆっくり回る。ドラッグで回せる）
function viewer(el, v, L, config) {
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  el.append(renderer.domElement);
  const scene = new THREE.Scene();
  const cam = new THREE.PerspectiveCamera(30, 1, 0.1, 50);
  scene.add(new THREE.HemisphereLight(0xffffff, 0x8a9a7a, 1.3));
  const sun = new THREE.DirectionalLight(0xffffff, 1.6); sun.position.set(2, 4, 3); scene.add(sun);
  const ground = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 0.9, 0.12, 24), new THREE.MeshLambertMaterial({ color: 0x86b85a }));
  ground.position.y = -0.06; scene.add(ground);
  const ch = makeCharacter(skinSrc(v), { slim: skinSlim(v), chibi: chibiOf(v) });
  if (v.profile && v.profile.color) setAccent(ch, v.profile.color);
  setArmor(ch, { ...armorLook(L.gear, config.smithing), ...kitLook(L) });
  scene.add(ch);
  cam.position.set(0, 1.35, 5.2); cam.lookAt(0, 1.0, 0);
  let yaw = 0.5, drag = null;
  el.addEventListener('pointerdown', (e) => { drag = e.clientX; el.setPointerCapture(e.pointerId); });
  el.addEventListener('pointermove', (e) => { if (drag != null) { yaw += (e.clientX - drag) * 0.012; drag = e.clientX; } });
  el.addEventListener('pointerup', () => { drag = null; });
  const size = () => { const w = el.clientWidth, h = el.clientHeight; renderer.setSize(w, h); cam.aspect = w / h; cam.updateProjectionMatrix(); };
  addEventListener('resize', size); size();
  const clock = new THREE.Clock();
  renderer.setAnimationLoop(() => { const t = clock.getElapsedTime(); if (drag == null) yaw += 0.006; ch.rotation.y = yaw; animate(ch, 'idle', t); renderer.render(scene, cam); });
}

run().catch(showError);

// キャラクターを作る（chara.html）：ID で初めてログインした後に 1 回だけ出す 4 つの段（見た目・服・MBTI・好み）。
//   決まり（だれに出すか・送る形）は js/charamake.js。保存は受け口の /me/settings に 1 回だけ（look・chara・公開する誕生日・MBTI）。
//   今は管理者だけ（config.charaMake.on が false の間）。作り終えたら「自分の村人」へ。?redo=1 は作り直し（自分の村人の「作り直す」から）。?demo-me=1 は見本（保存しない）
import * as THREE from 'three';
import { esc, lookDataUrl, loadImage } from './common.js';
import { whoami, api, withDemo, atName } from './mine.js';
import { makeCharacter, animate, chibiOf } from './character.js';
import { LOOK_PARTS, cleanLookOpt } from './skingen.js';
import { headShot, HS_PX, HS_W } from './lookedit.js';
import { listOf, pick } from './choices.js';
import { MBTI16, MBTI_UNKNOWN, MBTI_Q, MBTI_NAME, mbtiFromAnswers, HOBBY_MAX, STEPS, jobList, charaAllowed, cleanChara, settingsBody } from './charamake.js';

const main = document.getElementById('main');
// 見た目は、自分の村人の「見た目を変える」（js/lookedit.js）と同じ項目を全部（キャラ作りが使える人は、そちらの欄の代わりにここで選ぶ）。めがねの色はめがねの下
const LOOK_TABS = [['sk', '肌'], ['hs', '髪型'], ['hc', '髪の色'], ['es', '目の形'], ['ec', '目の色'], ['br', 'まゆ'], ['la', 'まつ毛'], ['mo', '口'], ['ch', 'ほっぺ'], ['fa', 'ひげ'], ['gs', 'めがね'], ['ht', '帽子']];
const CHEV = (d) => `<svg class="cm-chev" viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="${d ? 'M9 5l7 7-7 7' : 'M15 5l-7 7 7 7'}" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
const DAYS = [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];

async function run() {
  const W = await whoami();
  const config = W.config || {};
  const demo = W.mode === 'demo';
  if (!W.villager) { location.replace('login'); return; }
  if (!demo && !charaAllowed(W, config)) { location.replace('me'); return; }
  const v = W.villager;
  const S0 = (W.me && W.me.settings) || {};
  const c0 = S0.chara || {};
  // 選んだ物（作り直しの時は前の値から）
  const st = {
    step: 0, lookTab: 'hs',
    look: { ...(cleanLookOpt(S0.look || (v.look && v.look.opt)) || {}) },
    mbti: c0.mbti || '', mbMode: 'pick', ans: [null, null, null, null],
    hobbies: Array.isArray(c0.hobbies) ? c0.hobbies.slice() : [],
    job: c0.job || '', msg: c0.msg || '',
    food: pick('food', S0.food || (v.profile && v.profile.food) || ''), // 好きな食べ物（前は自分の村人の設定にあった）
    bd: c0.bd || S0.birthday || '', bdPub: c0.bdPub !== false,
  };
  const base = v.look ? { body: v.look.body, seed: v.look.seed } : { body: v.skinBody || 'none', seed: v.skin || 0 };
  const L = () => lookDataUrl({ ...base, opt: st.look });

  main.innerHTML = `<header class="cm-head"><div class="cm-tl"><b>キャラクターを作る</b>${demo ? '<span class="cm-demo">見本</span>' : ''}<span class="cm-who">${esc(atName(v))}</span></div>` +
    `<ol class="cm-prog" aria-label="進み具合">${STEPS.map(([k, n], i) => `<li data-i="${i}"><i>${i + 1}</i><span>${n}</span></li>`).join('')}</ol></header>` +
    '<section class="cm-main" id="cmbody"></section>' +
    `<footer class="cm-foot"><button type="button" class="cm-btn cm-back" id="cmback">${CHEV(0)}<span>戻る</span></button>` +
    '<span class="cm-step" id="cmstep"></span>' +
    `<button type="button" class="cm-btn cm-next" id="cmnext"><span>次へ</span>${CHEV(1)}</button></footer>`;
  const body = main.querySelector('#cmbody'), back = main.querySelector('#cmback'), next = main.querySelector('#cmnext'), stepEl = main.querySelector('#cmstep');

  // ---------- 3D のプレビュー（見た目の段。ドラッグで回す・ゆっくり回る） ----------
  let R = null;
  function preview(el) {
    if (!R) {
      const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
      renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
      const scene = new THREE.Scene();
      const cam = new THREE.PerspectiveCamera(26, 1, 0.1, 50);
      scene.add(new THREE.HemisphereLight(0xffffff, 0x8a9a7a, 1.3));
      const sun = new THREE.DirectionalLight(0xffffff, 1.6); sun.position.set(2, 4, 3); scene.add(sun);
      const rim = new THREE.DirectionalLight(0xffffff, 0.55); rim.position.set(-2, 2, -3); scene.add(rim);
      const ground = new THREE.Mesh(new THREE.CylinderGeometry(0.75, 0.8, 0.12, 32), new THREE.MeshLambertMaterial({ color: 0x86b85a }));
      ground.position.y = -0.06; scene.add(ground);
      cam.position.set(0, 1.2, 6.3); cam.lookAt(0, 0.95, 0);
      R = { renderer, scene, cam, ch: null, yaw: 0.45, drag: null, key: '' };
      const cv = renderer.domElement;
      cv.addEventListener('pointerdown', (e) => { R.drag = e.clientX; cv.setPointerCapture(e.pointerId); });
      cv.addEventListener('pointermove', (e) => { if (R.drag != null) { R.yaw += (e.clientX - R.drag) * 0.012; R.drag = e.clientX; } });
      cv.addEventListener('pointerup', () => { R.drag = null; });
      const clock = new THREE.Clock();
      renderer.setAnimationLoop(() => {
        if (!R.renderer.domElement.isConnected) return;
        if (R.drag == null) R.yaw += 0.007;
        if (R.ch) { R.ch.rotation.y = R.yaw; animate(R.ch, 'idle', clock.getElapsedTime()); }
        renderer.render(scene, cam);
      });
      addEventListener('resize', () => size());
    }
    el.append(R.renderer.domElement);
    size(); rebuild();
  }
  function size() { if (!R) return; const p = R.renderer.domElement.parentElement; if (!p) return; const w = p.clientWidth, h = p.clientHeight; if (!w || !h) return; R.renderer.setSize(w, h); R.cam.aspect = w / h; R.cam.updateProjectionMatrix(); }
  function rebuild() {
    const S = L();
    if (R.key === S.url && R.ch) return;
    if (R.ch) R.scene.remove(R.ch);
    R.ch = makeCharacter(S.url, { slim: S.slim, chibi: chibiOf(v) }); R.key = S.url;
    R.scene.add(R.ch);
  }

  // ---------- 1. 見た目 ----------
  function viewLook() {
    body.innerHTML = '<div class="cm-look"><div class="cm-view" id="cmview"><span class="cm-hint">ドラッグでまわせます</span></div>' +
      `<div class="cm-tabs" role="tablist">${LOOK_TABS.map(([k, n]) => `<button type="button" role="tab" class="cm-tab" data-k="${k}">${n}</button>`).join('')}</div>` +
      '<div class="cm-opts" id="cmopts"></div></div>';
    preview(body.querySelector('#cmview'));
    body.querySelector('.cm-tabs').onclick = (e) => { const b = e.target.closest('.cm-tab'); if (b) { st.lookTab = b.dataset.k; drawLookOpts(); } };
    drawLookOpts();
  }
  function drawLookOpts() {
    for (const b of body.querySelectorAll('.cm-tab')) { const on = b.dataset.k === st.lookTab; b.classList.toggle('on', on); b.setAttribute('aria-selected', on); }
    const P = LOOK_PARTS.find((p) => p.k === st.lookTab), cur = L().cur || {};
    const el = body.querySelector('#cmopts');
    el.className = 'cm-opts' + (P.color ? ' cm-colors' : P.k === 'hs' ? ' cm-hair' : '');
    const btn = (P, it) => {
      const on = cur[P.k] === it.v;
      const pic = P.color ? `<i class="cm-sw" style="background:${it.c}"></i>` : P.k === 'hs' ? `<canvas class="cm-pic cm-head" width="${HS_W}" height="${HS_PX}"></canvas>` : '<canvas class="pixel cm-pic" width="32" height="24"></canvas>';
      return `<button type="button" class="cm-o${on ? ' on' : ''}" data-k="${P.k}" data-v="${esc(JSON.stringify(it.v))}" aria-pressed="${on}">${pic}<span>${esc(it.name)}</span></button>`;
    };
    const GL = LOOK_PARTS.find((p) => p.k === 'gl');
    el.innerHTML = (P.k === 'ht' && !cur.hasHat ? '<p class="cm-note">このスキンには帽子がありません</p>' : '') + P.items.filter((it) => !it.hide && !(P.k === 'ht' && !cur.hasHat && it.v === 'none')).map((it) => btn(P, it)).join('') +
      (P.k === 'gs' ? '<p class="cm-note">ふちの色</p>' + GL.items.filter((it) => !it.hide).map((it) => btn(GL, it)).join('') : '');
    for (const b of el.querySelectorAll('.cm-o')) {
      const cv = b.querySelector('canvas'); if (!cv) continue;
      const S = lookDataUrl({ ...base, opt: { ...st.look, [b.dataset.k]: JSON.parse(b.dataset.v) } });
      if (P.k === 'hs') headShot(S, chibiOf(v)).then((img) => { const g = cv.getContext('2d'); g.clearRect(0, 0, cv.width, cv.height); g.drawImage(img, 0, 0, cv.width, cv.height); });
      else if (P.k === 'ht') loadImage(S.url).then((img) => { const g = cv.getContext('2d'); g.imageSmoothingEnabled = false; g.clearRect(0, 0, cv.width, cv.height); g.drawImage(img, 8, 8, 8, 8, 4, 0, 24, 24); g.drawImage(img, 40, 8, 8, 8, 3, -1, 26, 26); }) // 帽子は頭まるごと
      else loadImage(S.url).then((img) => { const g = cv.getContext('2d'); g.imageSmoothingEnabled = false; g.clearRect(0, 0, cv.width, cv.height); g.drawImage(img, 8, 10, 8, 6, 0, 0, cv.width, cv.height); g.drawImage(img, 40, 10, 8, 6, 0, 0, cv.width, cv.height); }); // 目から口まで
    }
    el.onclick = (e) => {
      const b = e.target.closest('.cm-o'); if (!b) return;
      const k = b.dataset.k;
      st.look = { ...st.look, [k]: JSON.parse(b.dataset.v) };
      // めがね：形を選んだら前の「なし」の色（-1）を消す。色を選んだ時にめがねがなければ、ふつうの形でかける（js/lookedit.js と同じ）
      if (k === 'gs' && st.look.gs !== 'none' && st.look.gl === -1) delete st.look.gl;
      if (k === 'gl' && (L().cur || {}).gs === 'none') st.look.gs = 'std';
      rebuild(); drawLookOpts();
    };
  }

  // ---------- 2. 服（持っている着せ替えから。ガチャの着せ替えの画面をそのまま使う） ----------
  let wearFrame = null;
  function viewWear() {
    body.innerHTML = '<div class="cm-wear"><p class="cm-lead">持っている着せ替えから選んでね。ガチャで増やせます。</p><div class="cm-frame" id="cmframe"><p class="cm-wait">読みこんでいます…</p></div></div>';
    const box = body.querySelector('#cmframe');
    if (wearFrame) { box.replaceChildren(wearFrame); return; }
    import('./play/coinpanel.js').then(async (m) => {
      window.PLAY = window.PLAY || {};
      const cl = window.PLAY.coin || (window.PLAY.coin = m.coinClient(config, W));
      if (!cl.S) await cl.call(undefined);
      window.PLAY.coinRelease = { client: cl, scope: demo ? 'demo' : String(v.key), skin: Number(v.skin) || 0 };
      wearFrame = document.createElement('iframe'); wearFrame.title = '着せ替え'; wearFrame.src = withDemo('gacha_coin?mode=wear');
      if (body.querySelector('#cmframe') === box) box.replaceChildren(wearFrame);
    }).catch(() => { box.innerHTML = '<p class="cm-wait">着せ替えを読みこめませんでした。あとで「遊ぶ」の着せ替えから選べます。</p>'; });
  }

  // ---------- 3. MBTI ----------
  function viewMbti() {
    const q = st.mbMode === 'quiz';
    body.innerHTML = '<div class="cm-mbti">' +
      `<div class="cm-seg" role="tablist"><button type="button" role="tab" data-m="pick" class="${q ? '' : 'on'}">16 タイプから選ぶ</button><button type="button" role="tab" data-m="quiz" class="${q ? 'on' : ''}">質問で決める</button></div>` +
      (q ? '<div class="cm-quiz">' + MBTI_Q.map((x, i) => `<div class="cm-q"><p><b>${i + 1}</b>${esc(x.q)}</p><div class="cm-qa">${x.a.map((a, j) => `<button type="button" class="cm-chip${st.ans[i] === j ? ' on' : ''}" data-q="${i}" data-a="${j}"><span>${esc(a)}</span></button>`).join('')}</div></div>`).join('') + '</div>'
        : `<div class="cm-mbgrid">${MBTI16.map((t) => `<button type="button" class="cm-mb${st.mbti === t ? ' on' : ''}" data-t="${t}"><b>${t}</b><small>${esc(MBTI_NAME[t])}</small></button>`).join('')}</div>` +
          `<button type="button" class="cm-chip cm-unk${st.mbti === MBTI_UNKNOWN ? ' on' : ''}" data-t="${MBTI_UNKNOWN}"><span>わからない</span></button>`) +
      `<p class="cm-now" id="cmnow">${st.mbti && st.mbti !== MBTI_UNKNOWN ? `あなたは <b>${st.mbti}</b>（${esc(MBTI_NAME[st.mbti])}）` : st.mbti === MBTI_UNKNOWN ? 'わからない（あとで変えられます）' : 'ひとつ選んでね'}</p></div>`;
    body.querySelector('.cm-seg').onclick = (e) => { const b = e.target.closest('[data-m]'); if (b) { st.mbMode = b.dataset.m; viewMbti(); } };
    body.querySelector('.cm-mbti').addEventListener('click', (e) => {
      const t = e.target.closest('[data-t]'); if (t) { st.mbti = t.dataset.t; viewMbti(); upd(); return; }
      const a = e.target.closest('[data-q]'); if (a) { st.ans[+a.dataset.q] = +a.dataset.a; const r = mbtiFromAnswers(st.ans); if (r) st.mbti = r; viewMbti(); upd(); }
    });
  }

  // ---------- 4. 好み ----------
  function viewLike() {
    const hb = listOf('hobby'), jobs = jobList(config), msgs = listOf('message').filter((m) => [...m].length <= 20);
    const [bm, bdd] = st.bd ? [+st.bd.slice(0, 2), +st.bd.slice(3, 5)] : [0, 0];
    body.innerHTML = '<div class="cm-like">' +
      `<section class="cm-sec"><h3>好きなこと<small>${HOBBY_MAX} つまで</small></h3><div class="cm-chips" id="cmhb">${hb.map((h) => `<button type="button" class="cm-chip${st.hobbies.includes(h) ? ' on' : ''}" data-h="${esc(h)}"><span>${esc(h)}</span></button>`).join('')}</div></section>` +
      `<section class="cm-sec"><h3>なりたい職業</h3><div class="cm-chips" id="cmjob">${jobs.map((j) => `<button type="button" class="cm-chip${st.job === j ? ' on' : ''}" data-j="${esc(j)}"><span>${esc(j)}</span></button>`).join('')}</div></section>` +
      `<section class="cm-sec"><h3>ひとこと</h3><label class="cm-sel"><select id="cmmsg" aria-label="ひとこと"><option value="">えらぶ</option>${msgs.map((m) => `<option${st.msg === m ? ' selected' : ''}>${esc(m)}</option>`).join('')}</select></label></section>` +
      `<section class="cm-sec"><h3>好きな食べ物</h3><label class="cm-sel"><select id="cmfood" aria-label="好きな食べ物"><option value="">えらぶ</option>${listOf('food').map((f) => `<option${st.food === f ? ' selected' : ''}>${esc(f)}</option>`).join('')}</select></label></section>` +
      `<section class="cm-sec"><h3>誕生日<small>なくてもよい</small></h3><div class="cm-bd"><label class="cm-sel"><select id="cmbm" aria-label="誕生日の月"><option value="">--</option>${Array.from({ length: 12 }, (_, i) => `<option value="${i + 1}"${bm === i + 1 ? ' selected' : ''}>${i + 1}</option>`).join('')}</select><span>月</span></label>` +
      `<label class="cm-sel"><select id="cmbd" aria-label="誕生日の日"></select><span>日</span></label>` +
      `<button type="button" class="cm-tog${st.bdPub ? ' on' : ''}" id="cmpub" aria-pressed="${st.bdPub}"><i></i><span>${st.bdPub ? 'みんなに見せる' : '見せない'}</span></button></div></section></div>`;
    const selM = body.querySelector('#cmbm'), selD = body.querySelector('#cmbd');
    const fillD = () => { const n = DAYS[(+selM.value || 1) - 1], keep = +selD.value || bdd || 0; selD.innerHTML = '<option value="">--</option>' + Array.from({ length: n }, (_, i) => `<option value="${i + 1}">${i + 1}</option>`).join(''); selD.value = keep && keep <= n ? String(keep) : ''; };
    fillD();
    const setBd = () => { st.bd = selM.value && selD.value ? String(selM.value).padStart(2, '0') + '-' + String(selD.value).padStart(2, '0') : ''; };
    selM.onchange = () => { fillD(); setBd(); }; selD.onchange = setBd;
    body.querySelector('#cmmsg').onchange = (e) => { st.msg = e.target.value; };
    body.querySelector('#cmfood').onchange = (e) => { st.food = pick('food', e.target.value); };
    body.querySelector('#cmpub').onclick = () => { st.bdPub = !st.bdPub; viewLike(); };
    body.querySelector('#cmhb').onclick = (e) => {
      const b = e.target.closest('[data-h]'); if (!b) return;
      const h = b.dataset.h, i = st.hobbies.indexOf(h);
      if (i >= 0) st.hobbies.splice(i, 1); else if (st.hobbies.length < HOBBY_MAX) st.hobbies.push(h); else { st.hobbies.shift(); st.hobbies.push(h); }
      for (const x of body.querySelectorAll('#cmhb [data-h]')) x.classList.toggle('on', st.hobbies.includes(x.dataset.h));
    };
    body.querySelector('#cmjob').onclick = (e) => { const b = e.target.closest('[data-j]'); if (!b) return; st.job = st.job === b.dataset.j ? '' : b.dataset.j; for (const x of body.querySelectorAll('#cmjob [data-j]')) x.classList.toggle('on', st.job === x.dataset.j); };
  }

  // ---------- 進む・戻る・保存 ----------
  const VIEWS = [viewLook, viewWear, viewMbti, viewLike];
  function upd() {
    const last = st.step === STEPS.length - 1;
    back.disabled = st.step === 0;
    next.querySelector('span').textContent = last ? '完成！' : '次へ';
    next.classList.toggle('cm-done', last);
    next.disabled = st.step === 2 && !st.mbti;
    stepEl.textContent = `${st.step + 1}/${STEPS.length}`;
    for (const li of main.querySelectorAll('.cm-prog li')) { const i = +li.dataset.i; li.classList.toggle('on', i === st.step); li.classList.toggle('done', i < st.step); }
  }
  function go(i) { st.step = Math.max(0, Math.min(STEPS.length - 1, i)); body.scrollTop = 0; VIEWS[st.step](); upd(); }
  back.onclick = () => go(st.step - 1);
  next.onclick = async () => {
    if (st.step < STEPS.length - 1) { go(st.step + 1); return; }
    const chara = cleanChara({ mbti: st.mbti || MBTI_UNKNOWN, hobbies: st.hobbies, job: st.job, msg: st.msg, bd: st.bd, bdPub: st.bdPub }, { hobby: listOf('hobby'), message: listOf('message') }, config);
    if (!chara) { toast('選んだ物を確かめてね'); return; }
    next.disabled = true; toast('保存しています…');
    try {
      if (!demo) await api(config, '/me/settings', settingsBody(cleanLookOpt(st.look) || {}, chara, st.food));
      toast(demo ? '見本なので保存していません' : 'できあがり！');
      setTimeout(() => location.replace(withDemo('me')), demo ? 900 : 600);
    } catch (err) { next.disabled = false; toast('保存できませんでした：' + err.message); }
  };
  function toast(t) { let el = main.querySelector('.cm-toast'); if (!el) { el = document.createElement('p'); el.className = 'cm-toast'; el.setAttribute('role', 'status'); main.append(el); } el.textContent = t; el.classList.add('on'); clearTimeout(toast.t); toast.t = setTimeout(() => el.classList.remove('on'), 2600); }
  const s0 = Number(new URLSearchParams(location.search).get('step')); // 撮影・確かめ用（1〜4）
  go(s0 >= 1 && s0 <= 4 ? s0 - 1 : 0);
}

run().catch((e) => { main.innerHTML = '<p class="cm-wait">読みこめませんでした：' + esc(e.message) + '</p>'; });

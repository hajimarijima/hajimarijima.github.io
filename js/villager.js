import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { makeCharacter, animate, setTool, setAccent, setArmor, chibiOf } from './character.js';
import { armorLook, gearNames } from './smithing.js';
import { kitLook } from './workshop.js';
import { initAuth } from './auth.js';
import { meOnce, load, loadAll, loadAllVillagers, nav, esc, skinUrl, skinSrc, skinSlim, JOB, ACTION, RES, fmtDate, homeName, buildingLabel, showError, KIND, KIND_COLOR, MBTI, LETTER, mdText, villagerUrl, faceCanvas, emptyNote, lookDataUrl, loadImage, drawFigure, gaugeHtml, loadDiary, badgeList, badgeIcon, bestFishText, mealsText, mbtiText } from './common.js';
import { BODIES, BODY_LABEL } from './skingen.js';
import { favColor, favEdge, colorName, genderText, hitokoto, hobbyText, foodText, zodiac, birthdayRest, livedDays, moodText, treasureOf, bestFriends } from './cardinfo.js'; // 村人カードと同じプロフィールの値
import { heldOf } from './invslots.js';
import { listOf, inChoices } from './choices.js'; // 好きな食べ物・趣味・ひとことは選ぶだけ（js/choices.json）
import { badgeCount } from './combat.js';
import { renderReferral } from './referral.js';
import { whoami } from './mine.js';
import { sessionToken } from './session.js';
import { staminaCfg, staminaAt, staminaWord, isTired } from './stamina.js';

nav('people.html');

// スタミナの小さな棒（今の時間（日本時間。?hour=N でその時）の値。L.stH から）。疲れている時は橙、へとへとは赤
function staminaHtml(L, config) {
  const qh = new URLSearchParams(location.search).get('hour');
  const h = qh != null && qh !== '' ? Number(qh) % 24 : new Date(Date.now() + 9 * 3600e3).getUTCHours();
  const SC = staminaCfg(config), v = staminaAt(L, h, SC);
  if (v == null) return '';
  const cls = v <= SC.restBelow ? ' low' : isTired(v, SC) ? ' tired' : '';
  return `<span class="stam${cls}" role="img" aria-label="スタミナ ${v}/${SC.max}"><span class="stam-bar"><i style="width:${Math.round((v / SC.max) * 100)}%"></i></span><b>${v}</b><small>${esc(staminaWord(v, SC))}</small></span>`;
}

async function main() {
  const D = await loadAll();
  const key = new URLSearchParams(location.search).get('k');
  // 管理者用の村人（staff）は公開の村人の一覧にいないので、本人の端末だけ /me から足した一覧で探す（前は見つからず、一覧の最初の人のページが出ていた）
  let v = D.active.find((x) => x.key === key) || D.villagers.find((x) => x.key === key);
  if (!v && key) v = (await loadAllVillagers().catch(() => [])).find((x) => x.key === key) || null;
  if (!v && key) { document.getElementById('main').innerHTML = '<h1>村人</h1><p>この村人は見つかりませんでした（引っこした人かもしれません）。</p><p class="muted"><a href="people.html">村人の一覧を見る</a></p>'; return; }
  if (!v) v = D.active[0];
  if (!v) { document.getElementById('main').innerHTML = '<h1>村人</h1>' + emptyNote(D.config) + '<p class="muted"><a href="./">町を見る</a></p>'; return; }
  const L = D.life[v.key] || { gathered: { wood: 0, stone: 0, food: 0 }, built: [], diary: [] };
  document.title = v.display + ' | はじまり島';
  // プロフィールの欄は、config.json の ui.profileSection が true の時だけ出す（今は出さない）
  const ps = document.getElementById('profsec');
  if (ps) ps.hidden = !(D.config.ui && D.config.ui.profileSection);
  document.getElementById('name').textContent = v.display;
  // 称号のバッジ（名前のすぐ下。説明もそえる）
  // 絵（48 ドット）・名前・説明を並べる。技能バッジ（銅・銀・金・ダイヤ）は持ち物の下の「バッジ」に出る
  const tl = badgeList(v, D.config).filter((b) => b.kind === 'title'), nameEl = document.getElementById('name');
  if (tl.length) {
    const box = document.createElement('div'); box.className = 'titles badges';
    box.innerHTML = tl.map((b) => `<figure class="badge"${b.desc ? ` title="${esc(b.desc)}"` : ''}>${badgeIcon(b, 48)}<figcaption><b>${esc(b.name)}</b>${b.desc ? `<small>${esc(b.desc)}</small>` : ''}</figcaption></figure>`).join('') +
      '<a class="bdgall" href="badges.html">バッジをぜんぶ見る</a>';
    nameEl.after(box);
  }
  // トレードの申し込み（指名つきの募集。data/market.json）：「〇〇さんからトレードの申し込み」。押すと遊ぶの「トレード」へ
  load('market').then((M) => {
    const asks = (M && Array.isArray(M.posts) ? M.posts : []).filter((p) => p && p.to === v.key);
    if (!asks.length) return;
    const nm = (k) => (D.villagers.find((x) => x.key === k) || { display: '村人' }).display;
    const box = document.createElement('div'); box.className = 'trask';
    box.innerHTML = asks.slice(0, 3).map((p) => `<a href="play.html?tab=trade">${esc(nm(p.by))}さんからトレードの申し込み</a>`).join('');
    (nameEl.parentNode.querySelector('.titles') || nameEl).after(box);
  }).catch(() => {});
  // 招待リンクは本人にだけ出す（ほかの人のページでは見出しごと隠したまま）
  const refBox = document.getElementById('refcard'), refH = refBox && refBox.previousElementSibling;
  whoami().then((W) => {
    if (!refBox || !W.villager || W.villager.key !== v.key) return;
    refBox.hidden = false; if (refH && refH.tagName === 'H2') refH.hidden = false;
    renderReferral(refBox, v, D.villagers, D.config);
  }).catch(() => {});
  // 好きな色を書いた人は、名前の見出しの下の線と印をその色に（書いていない人は今までどおり）
  const fc = favColor(v);
  if (fc) { nameEl.classList.add('favname'); nameEl.style.setProperty('--fav', favEdge(fc)); }
  if (genderText(v)) { const g = document.createElement('span'); g.className = 'pgtag'; g.textContent = genderText(v); nameEl.append(g); }
  const tr = treasureOf(L, D.config), fr = bestFriends(v, D.social, D.active, 8), lived = livedDays(v, D.state);
  // [見出し, 値, 値が HTML か]（HTML の時は、中の文字をここでエスケープしてある）
  document.getElementById('info').innerHTML = [
    ['参加した日', v.joinedAt && /^\d{2}:\d{2}$/.test(v.joinedAt) ? `${fmtDate(v.joined)} ${v.joinedAt} に島に来た（${v.joinedDay}日目）` : `${fmtDate(v.joined)}（${v.joinedDay}日目）`],
    ...(lived ? [['住んで', `${lived} 日目`]] : []),
    // 本人がコメント・DM で書いた値（書いていない人は出さない）
    ...(genderText(v) ? [['性別', genderText(v)]] : []),
    ...(hitokoto(v) ? [['ひとこと', `「${hitokoto(v)}」`]] : []),
    // 誕生日・好きな食べ物（「住みたい 誕生日3月14日 りんご」で書いた値。書いていない人は島が決めた値）。プロフィールの欄を出す時はそちらに出る
    ...(ps && !ps.hidden ? [] : [...(v.birthday ? [['誕生日', `${mdText(v.birthday)}（${zodiac(v.birthday)}・${birthdayRest(v.birthday)}）`]] : []), ...(foodText(v) ? [['好きな食べ物', foodText(v)]] : []), ...(mbtiText(v, D.config) ? [['MBTI', mbtiText(v, D.config).replace('MBTI：', '')]] : [])]),
    ...(fc ? [['好きな色', `<span class="favchip" style="margin:0"><i style="background:${fc}"></i>${esc(colorName(fc) || '好きな色')}</span>`, true]] : []),
    ...(hobbyText(v) ? [['趣味', hobbyText(v)]] : []),
    ...(tr ? [['宝物', `<span class="treasure${tr.legend ? ' legend' : ''}">${tr.legend ? '★' : ''}${esc(tr.name)}</span>`, true]] : []),
    // 仲のよい人：最初の 3 人だけ。残りは「…」で開く
    ...(fr.length ? [['仲のよい人', fr.slice(0, 3).map((f) => `<a class="vlink" href="${villagerUrl(f.v)}">${esc(f.v.display)}</a>`).join('') + moreHtml(fr.slice(3).map((f) => `<a class="vlink" href="${villagerUrl(f.v)}">${esc(f.v.display)}</a>`).join(''), 'ほかの仲のよい人', 'span'), true]] : []),
    ['今の作業', `${JOB[L.job] || 'まだなし'}${L.action ? '（' + ACTION[L.action] + '）' : ''}${L.smith && L.job !== 'smith' ? '・村の鍛冶職人' : ''}`],
    ['装備', gearNames(L, D.config.items).join('・') || 'なし（素手）'],
    ['住んでいる家', homeName(L, D.world, D.config, D.state)],
    // 体力とおなかは 1 行に並べる
    ['体力・おなか', `<span class="pgauges">${gaugeHtml('heart', L.hp, (D.config.needs || {}).max || 20)}${gaugeHtml('food', L.hunger, (D.config.needs || {}).max || 20)}</span>` + (L.restWhy === 'weak' ? ' <small class="muted">休んで戻している</small>' : ''), true],
    // スタミナ（js/stamina.js）：今の時間の値を小さな棒で。疲れている時は汗の色
    ...(L.stH ? [['スタミナ', staminaHtml(L, D.config), true]] : []),
    ...(bestFishText(L, D.config) ? [['釣り', bestFishText(L, D.config)]] : []),
  ].map(([k, val, html]) => `<dt>${k}</dt><dd>${html ? val : esc(val)}</dd>`).join('') + (v.hidden ? '<dt>表示</dt><dd>名前をかくしてあだ名で出しています</dd>' : '');
  lastLogin(v.key, D.config); // 最後にログインした日時（管理者だけに見える）
  document.getElementById('stats').innerHTML = ['wood', 'stone', 'food'].map((r) => `<div class="stat"><b>${Math.floor(L.gathered[r])}</b><small>${RES[r]}</small></div>`).join('');
  // 釣った一番大きな魚（魚ごとに 1 つ。島の記録を持っている魚には印）
  const fb = Object.entries(L.fishBest || {}).sort((a, b) => b[1][0] - a[1][0]);
  const fsec = document.getElementById('fishsec');
  if (fsec && fb.length) {
    const top = (D.state.fishing && D.state.fishing.top) || {};
    fsec.hidden = false;
    document.getElementById('fishbest').innerHTML = fb.map(([it, [cm, day]]) => {
      const rec = top[it] && top[it][0] && top[it][0][1] === v.key;
      return `<span class="tag">${esc((D.config.items[it] || {}).name || it)} ${cm}cm（${day}日目）${rec ? ' ★島の記録' : ''}</span>`;
    }).join(' ');
  }
  const diary = await loadDiary(v.key, L);
  // 日記：新しい 2 日だけ。3 日目は「…」で開く（開いても 3 日分まで）
  const dl = diary.slice().reverse().slice(0, 3).map((d) => `<li><span class="d">${d.day}日目</span><span>${esc(d.text)}</span></li>`);
  document.getElementById('diary').innerHTML = dl.length ? dl.slice(0, 2).join('') + (dl.length > 2 ? `<li class="morerow">${moreHtml(`<ul class="list diary">${dl.slice(2).join('')}</ul>`, '前の日の日記')}</li>` : '') : '<li>まだ日記がありません。</li>';

  // 持ち物
  renderInventory(L, D.config, v);
  renderSocial(v, D);
  renderProfile(v, D.config, { day: D.state.day, L });

  // 3D の姿
  const el = document.getElementById('viewer');
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  el.appendChild(renderer.domElement);
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(35, 1, 0.1, 50);
  camera.position.set(1.6, 1.6, 3.6);
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.target.set(0, 1.0, 0);
  controls.enableDamping = true; controls.enablePan = false;
  controls.minDistance = 2; controls.maxDistance = 7;
  controls.autoRotate = true; controls.autoRotateSpeed = 1.6;
  scene.add(new THREE.HemisphereLight(0xffffff, 0x8a9a7a, 1.3));
  const sun = new THREE.DirectionalLight(0xffffff, 1.6); sun.position.set(2, 4, 3); scene.add(sun);
  const ground = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.1, 0.1, 24), new THREE.MeshLambertMaterial({ color: 0x86b85a }));
  ground.position.y = -0.05; scene.add(ground);
  const ch = makeCharacter(skinSrc(v), { scale: 1, slim: skinSlim(v), chibi: chibiOf(v) });
  scene.add(ch);
  if (v.profile && v.profile.color) setAccent(ch, v.profile.color);
  const kl = kitLook(L); // 持ち物で作った防具（かんむり・よろい・すねあて・くつ）
  setArmor(ch, { ...armorLook(L.gear, D.config.smithing), ...kl }); // 鍛冶職人が作った防具（帽子・服・くつ）
  if (kl.crown) { controls.target.y = 1.12; camera.position.set(1.75, 1.8, 3.95); } // かんむりの先が上で切れないように少し引く
  let tool = { level: 'hoe', chop: 'axe', dig: 'pick', dig_last: 'pick', till: 'hoe', tend: 'hoe', berry: 'basket', apple: 'basket', harvest: 'basket', forage: 'basket', fish: 'rod', ranch: 'basket', smith: 'hammer' }[L.action];
  if (tool && ['axe', 'pick', 'hoe', 'rod'].includes(tool)) tool += ':' + (L.toolTier && L.toolTier !== 'hand' ? L.toolTier : 'wood'); // 道具の素材で色と形を変える
  setTool(ch, tool || null);
  let mode = 'idle';
  const pose = { chop: 'chop', dig: 'dig', dig_last: 'dig', till: 'dig', berry: 'gather', apple: 'gather', harvest: 'gather', tend: 'gather', forage: 'gather', smith: 'smith' }[L.action] || 'idle';
  renderer.domElement.addEventListener('click', () => { mode = mode === 'idle' ? pose : 'idle'; });
  function resize() { const w = el.clientWidth, h = el.clientHeight; renderer.setSize(w, h); camera.aspect = w / h; camera.updateProjectionMatrix(); }
  addEventListener('resize', resize); resize();
  const clock = new THREE.Clock();
  renderer.setAnimationLoop(() => { animate(ch, mode, clock.getElapsedTime()); controls.update(); renderer.render(scene, camera); });
  const hint = document.createElement('div');
  hint.className = 'hint'; hint.textContent = 'タップで作業の動き'; el.appendChild(hint);
}
// 「…」を押すと開く（中身が空なら何も出さない）。tag は外側の要素（dd の中は span、ul の中は li で包む）
// 開くと「…」は消えて、その場所に中身が出る。いちばん下の「とじる」でたたむ
export const moreHtml = (inner, label, tag = 'div') => (inner ? `<${tag} class="vmore"><details><summary aria-label="${label}を見る">…</summary>${inner}<button type="button" class="vmore-close" aria-label="${label}をとじる">とじる</button></details></${tag}>` : '');
if (typeof document !== 'undefined') document.addEventListener('click', (e) => { const b = e.target.closest && e.target.closest('.vmore-close'); if (!b) return; const d = b.closest('details'); if (d) { d.open = false; const s = d.querySelector('summary'); if (s) s.focus(); } });
// 関係の一覧（最初の 3 人だけ。残りは「…」で開く）
function renderSocial(v, D) {
  const byKey = Object.fromEntries(D.villagers.map((x) => [x.key, x]));
  const rels = ((D.social.view || {})[v.key] || []).filter((r) => byKey[r.other]);
  const ul = document.getElementById('rels');
  if (!rels.length) ul.innerHTML = '<li class="muted">まだ親しい人はいません。いっしょに働くと仲よくなります。</li>';
  let restUl = null;
  rels.forEach((r, i) => {
    const o = byKey[r.other];
    const li = document.createElement('li');
    const pct = Math.max(0, Math.min(100, r.s));
    li.innerHTML = `<span class="face"></span><a href="${villagerUrl(o)}">${esc(o.display)}</a>` +
      `<span class="kind" style="background:${KIND_COLOR[r.kind]}">${KIND[r.kind]}</span>` +
      `<span class="bar" title="仲のよさ ${r.s}"><i style="width:${pct}%;background:${KIND_COLOR[r.kind]}"></i></span>`;
    faceCanvas(o, 28).then((c) => li.querySelector('.face').append(c));
    if (i < 3) { ul.append(li); return; }
    if (!restUl) { const m = document.createElement('li'); m.className = 'morerow'; m.innerHTML = moreHtml('<ul class="rels"></ul>', 'ほかの関係'); ul.append(m); restUl = m.querySelector('ul'); }
    restUl.append(li);
  });
}

// MBTI と誕生日の入力（ここでは保存しない。コメント用の文を作るだけ）
// 公開しているプロフィールの表示（項目の定義から作る。文字は必ずエスケープ）
function profileValues(v) { return { ...(v.profile || {}), ...(v.look ? { look: v.look.body + ':' + v.look.seed + ':' + (v.lookRerolls || 0) } : {}), ...(v.body ? { body: v.body } : {}), ...(v.mbti ? { mbti: v.mbti } : {}), ...(v.birthday ? { birthday: v.birthday } : {}) }; }
// 最初の道具（参加した時に選ぶ。選ばなかった人は、人が少ない仕事の道具）
const startOpt = (config, id) => ((config.startTools && config.startTools.options) || []).find((o) => o.id === id);
// 最後にログインした日時：管理者用の村人（staff）でつながっている端末だけ、受け口の /play/seen から聞いて「情報」のいちばん上に出す
async function lastLogin(key, config) {
  const m = await meOnce().catch(() => null);
  if (!(m && m.status === 200 && m.body && m.body.staff)) return;
  const tok = sessionToken(config); // ID でログインした印か、期限内の前のリンクの印（js/session.js）
  const base = String((config.play && config.play.apiUrl) || '').trim().replace(/\/+$/, '');
  if (!tok || !base) return;
  try {
    const r = await fetch(base + '/play/seen?k=' + encodeURIComponent(key), { headers: { Authorization: 'Bearer ' + tok }, cache: 'no-store' });
    const j = await r.json().catch(() => ({})), el = document.getElementById('info');
    if (!r.ok || !el) return;
    const txt = j.at ? new Date(j.at).toLocaleString('ja-JP', { timeZone: 'Asia/Tokyo', month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' }) : 'まだ記録がありません';
    el.insertAdjacentHTML('afterbegin', `<dt>最後のログイン</dt><dd>${esc(txt)} <small class="muted">管理者だけに見えます</small></dd>`);
  } catch (e) { /* 聞けなくても出さないだけ */ }
}
function startToolText(v, L, config) {
  const o = startOpt(config, v.startTool || L.startTool);
  if (!o) return 'まだなし';
  return `木の${o.label}（${o.job}が得意）${!v.startTool && L.startAuto ? '・自動で決まった' : ''}`;
}
// 「最初の道具」を変えられるのは、参加した日の間に 1 回だけ
const startLocked = (v, day) => !!v.startToolChanged || (day != null && day > Math.max(1, v.joinedDay)); // 0 日目に来た人は 1 日目まで
function showValue(f, val) {
  if (f.type === 'monthday') return esc(mdText(val));
  if (f.type === 'color') return `<span class="swatch" style="background:${/^#[0-9a-f]{6}$/i.test(val) ? val : '#ccc'}"></span>`;
  if (f.type === 'skin') { const [b, s] = String(val).split(':'); return esc((BODY_LABEL[b] || '') + '・' + s + ' 番'); }
  if (f.type === 'shape') return esc((f.labels || {})[val] || val);
  if (f.id === 'mbti') return `${esc(val)}（${esc(String(val).split('').map((c) => LETTER[c] || '').join('・'))}）`;
  return esc(val);
}
function renderProfileView(v, config) {
  const vals = profileValues(v);
  const rows = (config.profileFields || []).filter((f) => f.public && f.type !== 'skin' && vals[f.id] !== undefined && vals[f.id] !== '' && (!listOf(f.id).length || inChoices(f.id, vals[f.id])));
  document.getElementById('profview').innerHTML = rows.length ? rows.map((f) => `<dt>${esc(f.label)}</dt><dd>${showValue(f, vals[f.id])}</dd>`).join('') : '<dt>プロフィール</dt><dd>まだ登録されていません。</dd>';
}
// Google ログインで自分の村人を書きかえる
function renderAuth(v, config, ctx = {}) {
  const box = document.getElementById('authbox'), form = document.getElementById('profedit');
  const fields = config.profileFields || [];
  const word = (config.firebase && config.firebase.linkWord) || 'つなぐ';
  const invite = new URLSearchParams(location.search).get('invite');
  let inviteTried = false;
  const render = (A) => {
    form.hidden = true;
    if (A.mode === 'off') { box.innerHTML = '<button type="button" class="gbtn" disabled>Google でログイン（準備中）</button><p class="muted">ログインで書きかえる仕組みは準備中です。今は下の「コメントで送る」を使ってください。</p>'; return; }
    const tag = A.mode === 'demo' ? '<span class="demo">見本の画面（保存しません）</span>' : '';
    if (!A.user) { box.innerHTML = tag + (invite ? '<p><b>DM の招待リンクで開きました。</b>Google でログインすると、そのままこの村人とつながります（コードは要りません）。</p>' : '') + '<button type="button" class="gbtn" id="gin">Google でログイン</button><p class="muted">ログインすると、自分の村人のプロフィールを書きかえられます。メールアドレスは保存しません。</p>'; box.querySelector('#gin').onclick = () => A.signIn(); return; }
    const out = '<button type="button" class="linkbtn" id="gout">ログアウト</button>';
    if (A.linked && A.linked !== v.key) { box.innerHTML = tag + `<p>あなたは<a href="villager.html?k=${encodeURIComponent(A.linked)}">別の村人</a>とつながっています。そのページで書きかえられます。</p>` + out; box.querySelector('#gout').onclick = () => A.signOut(); return; }
    if (!A.linked && invite && !inviteTried) {
      inviteTried = true;
      box.innerHTML = tag + '<p>招待リンクで、この村人とつないでいます…</p>';
      A.useInvite(invite).then(() => render(A)).catch((e) => { box.innerHTML = tag + '<p class="err">' + esc(e.message) + '</p><p class="muted">招待リンクを付けずにこのページを開き直すと、予備の「つなぐ」コードの方法でつなげます。</p>'; });
      return;
    }
    if (!A.linked) {
      const text = `${word} ${A.code || '----'}`;
      box.innerHTML = tag + `<p><b>あと一歩：</b>あなたがどの村人か確かめるため、この文を<b>インスタの登録投稿にコメント</b>してください。次の毎日の更新でつながります（一度だけ使えるコードです）。</p><div class="profout"><code>${esc(text)}</code><button type="button" id="ccopy">コピー</button></div><p class="muted" id="cmsg"></p>` + out;
      box.querySelector('#ccopy').onclick = async () => { try { await navigator.clipboard.writeText(text); box.querySelector('#cmsg').textContent = 'コピーしました。'; } catch { box.querySelector('#cmsg').textContent = '長押しでコピーしてください。'; } };
      box.querySelector('#gout').onclick = () => A.signOut(); return;
    }
    box.innerHTML = tag + '<p>この村人とつながっています。下で書きかえて「保存」を押すと、次の毎日の更新で町に反映されます。</p>' + out;
    box.querySelector('#gout').onclick = () => A.signOut();
    const cur = startOpt(config, v.startTool || (ctx.L && ctx.L.startTool));
    const vals0 = { look: (v.skinBody || 'none') + ':' + v.skin + ':' + (v.lookRerolls || 0),...profileValues(v), ...(cur ? { startTool: cur.label } : {}) };
    const locked = new Set(fields.filter((f) => f.once === 'joinDay' && startLocked(v, ctx.day)).map((f) => f.id));
    // 見た目の引き直しを使った回数：村人の記録（毎日の更新）と、保存したプロフィールの大きい方（開き直しても戻らない）
    Promise.resolve(A.load ? A.load(v.key) : {}).catch(() => ({})).then((saved) => {
      const sv = window.ProfileFields.parseLookValue(saved && saved.look);
      const lookUsed = Math.max(v.lookRerolls || 0, sv ? sv.used : 0);
      if (sv && sv.used) vals0.look = saved.look; // 保存した見た目（まだ町に反映されていなくても）
      buildForm(form, fields, vals0, async (vals) => {
        for (const id of locked) delete vals[id];
        const r = await A.save(v.key, window.ProfileFields.publicOnly(fields, vals), window.ProfileFields.privateOnly(fields, vals));
        return r === 'demo' ? '見本なので保存していません（本番では Firestore に保存されます）。' : '保存しました。次の更新で町に反映されます。';
      }, locked, { lookUsed });
      form.hidden = false;
    });
  };
  initAuth(v.key, render).catch((e) => { box.innerHTML = '<p class="err">ログインの準備でつまずきました：' + esc(e.message) + '</p>'; });
}
// 項目の定義から入力欄を作る
function buildForm(form, fields0, vals, onSave, locked = new Set(), { lookUsed = 0 } = {}) {
  const PFm = window.ProfileFields;
  const fields = fields0.map((f) => (listOf(f.id).length && f.type === 'text' ? { ...f, type: 'select', options: listOf(f.id) } : f)); // 自由記入の欄は作らない
  form.innerHTML = fields.map((f) => {
    const id = 'f_' + f.id, val = vals[f.id] ?? '';
    let input;
    if (f.type === 'select') input = `<select id="${id}"${locked.has(f.id) ? ' disabled' : ''}><option value="">えらばない</option>${f.options.map((o) => `<option${o === val ? ' selected' : ''}>${esc(o)}</option>`).join('')}</select>`;
    else if (f.type === 'shape') input = `<select id="${id}">${(f.options || []).map((o) => `<option value="${esc(o)}"${o === (val || 'normal') ? ' selected' : ''}>${esc((f.labels || {})[o] || o)}</option>`).join('')}</select>`;
    else if (f.type === 'monthday') { const [m, d] = String(val).split('-'); input = `<span class="md"><select id="${id}_m"><option value="">--</option>${Array.from({ length: 12 }, (_, i) => `<option value="${i + 1}"${+m === i + 1 ? ' selected' : ''}>${i + 1}月</option>`).join('')}</select><select id="${id}_d"><option value="">--</option>${Array.from({ length: 31 }, (_, i) => `<option value="${i + 1}"${+d === i + 1 ? ' selected' : ''}>${i + 1}日</option>`).join('')}</select></span>`; }
    else if (f.type === 'color') input = `<input type="color" id="${id}" value="${/^#[0-9a-f]{6}$/i.test(val) ? val : '#7cb342'}"><label class="nocolor"><input type="checkbox" id="${id}_none"${val ? '' : ' checked'}>えらばない</label>`;
    else if (f.type === 'number') input = `<input type="number" id="${id}" value="${esc(val)}"${f.min !== undefined ? ` min="${f.min}"` : ''}${f.max !== undefined ? ` max="${f.max}"` : ''}>`;
    else if (f.type === 'date') input = `<input type="date" id="${id}" value="${esc(val)}">`;
    else if (f.type === 'skin') input = `<span class="lookpick"><canvas class="pixel" id="${id}_c" width="16" height="32"></canvas><span><select id="${id}_b">${BODIES.map((b) => `<option value="${b}">${BODY_LABEL[b]}</option>`).join('')}</select> <button type="button" class="btn sub" id="${id}_r">別のを引く</button><input type="hidden" id="${id}" value="${esc(val)}"><small class="muted" id="${id}_t"></small></span></span>`;
    else input = `<input type="text" id="${id}" maxlength="${f.max || 30}" value="${esc(val)}"><small class="cnt" data-for="${id}"></small>`;
    return `<div class="fld"><label for="${id}">${esc(f.label)}${f.public ? '' : '<span class="priv">非公開</span>'}</label>${input}${locked.has(f.id) ? '<small class="muted">もう変えられません（参加した日に 1 回だけ）</small>' : f.note ? `<small class="muted">${esc(f.note)}</small>` : ''}<small class="ferr" id="${id}_err"></small></div>`;
  }).join('') + '<div class="fld"><button type="submit" class="savebtn">保存</button><span class="muted" id="fmsg"></span></div>';
  // 見た目：体の種類を選ぶ。体の種類を変えた時だけ「別のを引く」を 1 回押せる（使ったら押せない）。下の絵がその見た目
  for (const f of fields.filter((x) => x.type === 'skin')) {
    const id = 'f_' + f.id, hid = form.querySelector('#' + id), sel = form.querySelector('#' + id + '_b'), cv = form.querySelector('#' + id + '_c'), btn = form.querySelector('#' + id + '_r');
    const st = PFm.parseLookValue(hid.value) || { body: 'none', seed: 0, used: 0 };
    st.used = Math.max(st.used, lookUsed);
    const body0 = st.body;
    const write = () => { hid.value = `${st.body}:${st.seed}:${st.used}`; };
    const show = () => {
      sel.value = st.body;
      const L = lookDataUrl({ body: st.body, seed: st.seed });
      loadImage(L.url).then((img) => { const g = cv.getContext('2d'); g.clearRect(0, 0, 16, 32); drawFigure(g, img, false, 1, 0, 0, L.slim); });
      form.querySelector('#' + id + '_t').textContent = L.traits.filter((t) => !t.startsWith('体')).slice(0, 4).join('・');
      const can = PFm.rerollAllowed({ used: st.used, bodyChanged: st.body !== body0 });
      btn.disabled = !can;
      btn.textContent = st.used ? '引き直しは使いました' : '別のを引く';
      btn.title = st.used ? '' : can ? '1 回だけ引き直せます' : '体の種類を変えると、1 回だけ引き直せます';
    };
    sel.onchange = () => { st.body = sel.value; write(); show(); };
    btn.onclick = () => { if (!PFm.rerollAllowed({ used: st.used, bodyChanged: st.body !== body0 })) return; st.seed = Math.floor(Math.random() * 1e9); st.used = 1; write(); show(); };
    write(); show();
  }
  for (const c of form.querySelectorAll('.cnt')) { const inp = form.querySelector('#' + c.dataset.for); const up = () => { c.textContent = `${Array.from(inp.value).length}/${inp.maxLength}`; }; inp.addEventListener('input', up); up(); }
  form.onsubmit = async (e) => {
    e.preventDefault();
    const raw = {};
    for (const f of fields) {
      const id = 'f_' + f.id;
      if (f.type === 'monthday') { const m = form.querySelector('#' + id + '_m').value, d = form.querySelector('#' + id + '_d').value; raw[f.id] = m && d ? `${m}-${d}` : ''; }
      else if (f.type === 'color') raw[f.id] = form.querySelector('#' + id + '_none').checked ? '' : form.querySelector('#' + id).value;
      else raw[f.id] = form.querySelector('#' + id).value;
    }
    const { ok, errors } = PFm.validate(fields, raw);
    for (const f of fields) form.querySelector('#f_' + f.id + '_err').textContent = errors[f.id] || '';
    const msg = form.querySelector('#fmsg');
    if (Object.keys(errors).length) { msg.textContent = '直すところがあります。'; return; }
    msg.textContent = '保存しています…';
    try { msg.textContent = await onSave(ok); } catch (err) { msg.textContent = '保存できませんでした：' + err.message; }
  };
}

function renderProfile(v, config, ctx) {
  renderProfileView(v, config);
  // Google ログイン（js/auth.js）は今は使わない（自分の村人は DM の招待リンク。js/mine.js・me.html）。config.firebase.enabled が true の時だけ
  if (config.firebase && config.firebase.enabled === true) renderAuth(v, config, ctx);
  else { const ab = document.getElementById('authbox'); if (ab) ab.innerHTML = '<p class="muted">自分の村人の設定は、DM で届いた ID で「<a href="login.html">ID でログイン</a>」すると、「自分の村人」のページでできます。</p>'; }
  const word = config.profileWord || 'プロフ';
  const sm = document.getElementById('pmbti'), mo = document.getElementById('pmonth'), da = document.getElementById('pday');
  sm.innerHTML = '<option value="">えらぶ</option>' + MBTI.map((m) => `<option>${m}</option>`).join('');
  mo.innerHTML = '<option value="">--</option>' + Array.from({ length: 12 }, (_, i) => `<option value="${i + 1}">${i + 1}月</option>`).join('');
  const fillDays = () => { const n = [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][(+mo.value || 1) - 1]; const cur = da.value; da.innerHTML = '<option value="">--</option>' + Array.from({ length: n }, (_, i) => `<option value="${i + 1}">${i + 1}日</option>`).join(''); if (+cur <= n) da.value = cur; };
  if (v.mbti) { sm.value = v.mbti; const [m, d] = (v.birthday || '').split('-'); mo.value = String(+m || ''); fillDays(); da.value = String(+d || ''); } else fillDays();
  const out = document.getElementById('ptext'), btn = document.getElementById('pcopy'), msg = document.getElementById('pmsg'), form = document.getElementById('pform');
  const update = () => {
    const ok = sm.value && mo.value && da.value;
    out.textContent = ok ? `${word} ${sm.value} ${String(mo.value).padStart(2, '0')}${String(da.value).padStart(2, '0')}` : '上の 3 つを選ぶと、ここに文ができます';
    btn.disabled = !ok;
    // 送り先は config.profileForm.url で差し替えられる（{text} が作った文になる）
    const url = config.profileForm && config.profileForm.url;
    form.hidden = !(ok && url);
    if (ok && url) form.href = url.replace('{text}', encodeURIComponent(out.textContent));
  };
  for (const el of [sm, da]) el.addEventListener('change', update);
  mo.addEventListener('change', () => { fillDays(); update(); });
  btn.addEventListener('click', async () => {
    try { await navigator.clipboard.writeText(out.textContent); msg.textContent = 'コピーしました。インスタの登録投稿にコメントしてください。'; }
    catch { const r = document.createRange(); r.selectNodeContents(out); getSelection().removeAllRanges(); getSelection().addRange(r); msg.textContent = '選んだ状態にしました。長押しでコピーしてください。'; }
  });
  update();
}

function renderInventory(L, config, v) {
  const IC = config.inventory, items = config.items;
  const slots = L.slots || IC.base, level = L.level || 1, xp = L.xp || 0;
  document.getElementById('lv').textContent = 'Lv' + level;
  const base = L.xpBase || 0, nxt = L.xpNext || 1;
  document.getElementById('xpbar').style.width = Math.max(0, Math.min(100, ((xp - base) / Math.max(1, nxt - base)) * 100)) + '%';
  document.getElementById('slotsnum').textContent = `枠 ${slots}/${IC.max}`;
  document.getElementById('nextslot').textContent = (L.next || '') + (L.trips ? `（倉庫への往復 これまで ${L.trips} 回）` : '');
  const box = document.getElementById('inv');
  const info = document.getElementById('invinfo');
  const locks = L.locks || [];
  // 夜にチェストへ入れる前（その日の仕事のおわり）の中身。古いデータは今の持ち物
  const held = heldOf(L);
  // 使える枠と、次に開く 2 マスまで（鍵のマスを全部は並べない）。のこりは一行で
  const showLocked = Math.min(2, IC.max - slots);
  for (let i = 0; i < slots + showLocked; i++) {
    const cell = document.createElement('button');
    cell.type = 'button';
    cell.className = 'slot';
    let tip = '';
    if (i < slots) {
      const s = held.list[i];
      if (s) {
        const it = items[s.item] || { name: s.item };
        cell.innerHTML = `<img class="pixel" src="icons/${s.item}.png" alt="">` + (s.n > 1 ? `<span class="n">${s.n}</span>` : '') +
          (s.dur !== undefined ? `<span class="dur"><i style="width:${(s.dur / s.max) * 100}%;background:${s.dur / s.max > 0.5 ? '#4ec04e' : s.dur / s.max > 0.2 ? '#e0c040' : '#d84a3a'}"></i></span>` : '');
        tip = it.name + (s.n ? ` ${s.n} 個` : '') + (s.dur !== undefined ? `（耐久 ${s.dur}/${s.max}）` : '');
      } else { tip = 'あき'; cell.classList.add('vacant'); }
    } else {
      const lk = locks[i - slots];
      cell.classList.add('locked');
      cell.innerHTML = '<img class="pixel lockimg" src="icons/lock.png" alt="">' + (lk ? `<span class="cond">${lk.short}</span>` : '');
      tip = lk ? lk.label : 'まだ開いていない枠';
    }
    cell.title = tip; cell.setAttribute('aria-label', tip);
    cell.addEventListener('click', () => { info.textContent = (i + 1) + ' 番の枠：' + tip; });
    box.append(cell);
  }
  const more = IC.max - slots - showLocked;
  if (more > 0) { const p = document.createElement('p'); p.className = 'invmore'; p.textContent = `ほかに あと ${more} 枠。レベルや住んだ日数で開きます。`; box.after(p); }
  info.textContent = held.label + '。枠を押すと中身が出ます。点線の枠は次に開く条件です。';
  // 夜の見張りで倒した敵
  let tail = info;
  if (L.kills && L.kills.total) {
    const NM = { zombie: 'ゾンビ', skeleton: 'スケルトン', spider: 'クモ' };
    const parts = Object.keys(NM).filter((k) => L.kills[k]).map((k) => `${NM[k]} ${L.kills[k]}`).join('・');
    const p = document.createElement('p'); p.className = 'invmore';
    p.textContent = `夜の見張りで倒した敵 ${L.kills.total} 体（${parts}）。`;
    tail.after(p); tail = p;
  }
  renderBadges(L, config, tail, v);
}

// バッジ：もらったものは絵で並べ、次の段までの残りを添える。まだのものは一番近い 2 つだけ「あと いくつ」
// 称号バッジ（名前の下に出す）がある人は、はじまりの住人（founder）を重ねて出さない（町のカードと同じ。common.js の titleBadges）
function renderBadges(L, config, after, v) {
  const BG = config.badges; if (!BG) return;
  const got = L.badges || {}, box = document.createElement('div'); box.className = 'badges';
  const near = [];
  const hasTitle = badgeList(v, config).some((b) => b.kind === 'title');
  for (const [id, B] of Object.entries(BG.list)) {
    if (B.founder && hasTitle) continue;
    const t = got[id] ?? -1;
    if (t < 0) {
      if (!B.founder) { const n = badgeCount(L, B.stat); near.push({ B, left: B.tiers[0] - n, r: n / B.tiers[0] }); }
      continue;
    }
    const n = B.founder ? 0 : badgeCount(L, B.stat), unit = B.unit || '';
    const title = B.founder ? B.name : `${B.name}（${BG.tierNames[t]}）`;
    const next = !B.founder && t < B.tiers.length - 1 ? `次の${BG.tierNames[t + 1]}まで あと ${B.tiers[t + 1] - n}${unit}` : '';
    const src = B.founder ? `icons/badge_${id}.png` : `icons/badge_${id}_${t}.png`;
    const tip = B.founder ? `${B.name}：${B.note}` : `${title}：${B.note} ${n}${unit}${next ? '。' + next : ''}`;
    const el = document.createElement('figure'); el.className = 'badge'; el.title = tip;
    el.innerHTML = `<img class="pixel" src="${src}" alt="" width="48" height="48"><figcaption>${esc(title)}${next ? `<small>${esc(next)}</small>` : ''}</figcaption>`;
    box.append(el);
  }
  const p = document.createElement('p'); p.className = 'invmore';
  near.sort((a, b) => b.r - a.r);
  const rest = near.slice(0, 2).map(({ B, left }) => `「${B.name}」の銅まで あと ${left}${B.unit || ''}`).join('、');
  p.textContent = (box.children.length ? 'バッジ。' : 'バッジはまだありません。') + (rest ? rest + '。' : '');
  after.after(p);
  if (box.children.length) p.after(box);
  // 熟練度ごとの進み具合（見張り番・木こり・石掘り…）。いまの数と、次の段までのバー。魚ごとは たたんでおく
  // 魚ごとの数（fishedBy）がまだ無い人：毎日の更新で入るまでは、持っている魚の数で見せる（釣った数と同じだけ持っている時。tools/sim.js と同じ決まり）
  const fishSum = Object.entries(L.items || {}).filter(([k]) => k.startsWith('fish_')).reduce((s, [, n]) => s + (n || 0), 0);
  const L2 = !L.fishedBy && L.fished && fishSum === L.fished ? { ...L, fishedBy: L.items } : L;
  const row = (id, B) => {
    const n = badgeCount(L2, B.stat), unit = B.unit || ' 個', t = got[id] ?? -1, last = t >= B.tiers.length - 1;
    const lo = t < 0 ? 0 : B.tiers[t], hi = last ? B.tiers[B.tiers.length - 1] : B.tiers[t + 1];
    const r = last ? 1 : Math.max(0, Math.min(1, (n - lo) / Math.max(1, hi - lo)));
    const goal = last ? `${BG.tierNames[t]}（いちばん上）` : `次の${BG.tierNames[t + 1]}まで あと ${hi - n}${unit}`;
    const img = t < 0 ? `<img class="pixel none" src="icons/badge_${id}_0.png" alt="" width="32" height="32">` : `<img class="pixel" src="icons/badge_${id}_${t}.png" alt="" width="32" height="32">`;
    return `<li>${img}<div class="sk-main"><div class="sk-top"><b>${esc(B.name)}</b><span>${n.toLocaleString()}${esc(unit)}</span></div><div class="sk-bar"><i style="width:${Math.round(r * 100)}%"></i></div><small>${esc(goal)}</small></div></li>`;
  };
  // 魚図鑑：釣った魚は色つきで数、まだの魚は影だけ（？）。押すと次の段までのバーが開く
  const fishBook = (fish) => {
    const caught = fish.filter(([, B]) => badgeCount(L2, B.stat) > 0).length;
    const tiles = fish.map(([id, B]) => {
      const n = badgeCount(L2, B.stat), nm = (config.items[id] || {}).name || B.name.replace(/釣り$/, '');
      return `<li class="fb${n ? '' : ' no'}" title="${esc(nm)}"><img class="pixel" src="icons/${id}.png" alt="" width="32" height="32"><span>${n ? esc(nm) : '？？？'}</span><b>${n ? n + ' 匹' : ''}</b></li>`;
    }).join('');
    return `<h3 class="sk-h">魚図鑑（${caught} / ${fish.length} 種類）</h3><ul class="fbook">${tiles}</ul>` +
      `<details class="sk-fish"><summary>魚ごとのバッジの進み具合</summary><ul class="sk-list">${fish.map(([id, B]) => row(id, B)).join('')}</ul></details>`;
  };
  const sk = Object.entries(BG.list).filter(([, B]) => !B.founder && Array.isArray(B.tiers));
  const skMain = sk.filter(([, B]) => !B.fish), fish = sk.filter(([, B]) => B.fish);
  const wrap = document.createElement('div'); wrap.className = 'skills';
  // 熟練度は、いちばん進んでいるもの 1 行だけ。残り（ほかの熟練度・魚図鑑）は「…」で開く
  const rank = ([id, B]) => [got[id] ?? -1, badgeCount(L2, B.stat)];
  const ord = skMain.slice().sort((a, b) => { const [ta, na] = rank(a), [tb, nb] = rank(b); return tb - ta || nb - na; });
  wrap.innerHTML = `<h3 class="sk-h">熟練度の進み具合</h3><ul class="sk-list">${ord.slice(0, 1).map(([id, B]) => row(id, B)).join('')}</ul>` +
    moreHtml(`<ul class="sk-list">${ord.slice(1).map(([id, B]) => row(id, B)).join('')}</ul>` + (fish.length ? fishBook(fish) : ''), 'ほかの熟練度');
  (box.children.length ? box : p).after(wrap);
}

main().catch(showError);

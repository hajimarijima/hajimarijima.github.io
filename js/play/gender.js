// 遊ぶの画面で、自分の村人の性別と MBTI を選ぶ（ログインした人と見本に出す。どちらも 1 行）
//   性別「男の子／女の子／ひみつ」を押すと v.gender が m・f・s になり、スキンの体の種類も DM で「性別 女の子」と送った時と同じ決まりで合わせる
//   （tools/people.js の fitGenderSkin と同じ：skins/gender.json の f・m・ff・mm を使う。プロフィールで見た目を選んだ人＝v.look は変えない。ひみつは今のスキンのまま）。
//   保存は store.saveSettings（本番は Worker の /me/settings → 毎日の更新 tools/play.js・tools/oremode.js が村人に入れる。見本は保存しない）。
//   続けて押しても送るのは最後の 1 回だけ（KV の書き込みを増やさないため、少し待ってから送る）
import { GENDER_LABEL } from '../cardinfo.js';
import { MBTI } from '../common.js';

const hashStr = (s) => { let h = 2166136261 >>> 0; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; } return h >>> 0; }; // tools/rand.js と同じ
export const GENDERS = ['m', 'f', 's'];

let TAGS = null;
export async function loadGenderTags() {
  if (TAGS) return TAGS;
  let j = {};
  try { j = await (await fetch('skins/gender.json')).json(); } catch (e) { /* ないなら体は変えない */ }
  TAGS = { f: new Set(j.f || []), m: new Set(j.m || []), ff: j.ff || [], mm: j.mm || [] };
  return TAGS;
}

// v を写して、性別 g と、それに合うスキン（skin・skinBody）にした村人を返す（fitGenderSkin と同じ決まり）
export function withGender(v, g, T = TAGS) {
  const nv = { ...v, gender: g };
  if (!T || nv.look || g === 's' || (g !== 'f' && g !== 'm')) return nv;
  const body = g === 'f' ? 'female' : 'male';
  if (nv.skinBody === body) return nv;
  const tag = T.f.has(nv.skin) ? 'f' : T.m.has(nv.skin) ? 'm' : null;
  if (!nv.skinBody && tag === g) return nv;
  const ok = T[g === 'f' ? 'ff' : 'mm'];
  if (!ok.length) return nv;
  if (!ok.includes(nv.skin)) nv.skin = ok[hashStr('gskin:' + nv.key) % ok.length];
  nv.skinBody = body;
  return nv;
}

// web で保存した設定（W.me.settings）が、コメントで書いたプロフィール（v.profileAt）より新しければその値。毎日の更新の前でも、選んだ値で見せる
const newer = (at, v) => !!at && !(v && v.profileAt && Date.parse(v.profileAt) > Date.parse(at));
export function pickedGender(v, S = {}) { return GENDERS.includes(S.gender) && newer(S.genderAt || S.at, v) ? S.gender : GENDERS.includes(v && v.gender) ? v.gender : null; }
export function pickedMbti(v, S = {}) { return MBTI.includes(S.mbti) && newer(S.mbtiAt || S.at, v) ? S.mbti : MBTI.includes(v && v.mbti) ? v.mbti : ''; }

const CSS = `
.pgender{display:flex;align-items:center;gap:6px;margin:0 0 8px;white-space:nowrap}
.pgender .pg-l{font-size:13px;font-weight:700;color:var(--sub,#7a6a55);flex:none;width:36px}
.pgender button{flex:1 1 0;min-width:0;padding:6px 4px;border:2px solid #e8dcc2;border-radius:999px;background:#fffaf0;color:#5a4a35;font:inherit;font-size:13px;font-weight:700;white-space:nowrap;cursor:pointer}
.pgender button.on{background:#f0902a;border-color:#f0902a;color:#fff;box-shadow:0 2px 0 #c06a10}
.pgender select{flex:1 1 0;min-width:0;padding:5px 6px;border:2px solid #e8dcc2;border-radius:999px;background:#fffaf0;color:#5a4a35;font:inherit;font-size:13px;font-weight:700}
.pgender .pg-s{font-size:11px;color:var(--sub,#7a6a55);flex:none;width:44px;text-align:right;overflow:hidden;text-overflow:clip}
`;
let cssOn = false;

// 送るのを少し待つ（続けて押したら最後の値だけ）。ok(j) で「保存しました」
function saver(store, demo, msg) {
  let t = 0, body = {};
  return (part) => {
    Object.assign(body, part);
    if (demo) { msg.textContent = '見本'; msg.title = '見本なので保存しません'; return; }
    msg.textContent = '…'; msg.title = '';
    clearTimeout(t);
    t = setTimeout(async () => {
      const b = body; body = {};
      try { await store.saveSettings(b); msg.textContent = '保存'; msg.title = '保存しました（あしたの更新で島の村人にも入ります）'; } catch (e) { msg.textContent = 'エラー'; msg.title = '保存できませんでした：' + ((e && e.message) || ''); }
    }, 1200);
  };
}

// root の中に性別と MBTI の欄を出す。性別を押すと onChange(新しい v) を呼ぶ（見た目を変えるのは呼んだ側）
export function mountGender({ root, v, store, demo = false, settings = {}, onChange }) {
  if (!cssOn) { cssOn = true; const s = document.createElement('style'); s.textContent = CSS; document.head.append(s); }
  const el = document.createElement('div'); el.className = 'pgender';
  el.innerHTML = '<span class="pg-l">性別</span>' + GENDERS.map((g) => `<button type="button" data-g="${g}">${GENDER_LABEL[g]}</button>`).join('') + '<span class="pg-s"></span>';
  const em = document.createElement('div'); em.className = 'pgender pmbti';
  em.innerHTML = '<span class="pg-l">MBTI</span><select aria-label="MBTI"><option value="">えらぶ</option>' + MBTI.map((m) => `<option>${m}</option>`).join('') + '</select><span class="pg-s"></span>';
  root.append(el, em);
  const save = saver(store, demo, el.querySelector('.pg-s')), saveM = saver(store, demo, em.querySelector('.pg-s'));
  let cur = v.gender || null, now = v; // 本番と同じく、今の見た目から合わせる（ひみつは今のスキンのまま）
  const ui = () => el.querySelectorAll('button').forEach((b) => { const on = b.dataset.g === cur; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on ? 'true' : 'false'); });
  el.querySelectorAll('button').forEach((b) => (b.onclick = () => {
    const g = b.dataset.g; if (g === cur) return;
    cur = g; ui(); save({ gender: g });
    now = withGender(now, g); onChange(now);
  }));
  const sel = em.querySelector('select');
  sel.value = pickedMbti(v, settings);
  sel.onchange = () => { if (sel.value) saveM({ mbti: sel.value }); };
  ui();
  return el;
}

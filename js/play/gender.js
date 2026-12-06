// 遊ぶの画面で村人の性別を選ぶ（テスト。見本 ?demo-me=1 か ?gender=1 の時だけ出す）
//   「性別：男の子／女の子／ひみつ」を押すと v.gender が m・f・s になり、スキンの体の種類も DM で「性別 女の子」と送った時と同じ決まりで合わせる
//   （tools/people.js の fitGenderSkin と同じ：skins/gender.json の f・m・ff・mm を使う。プロフィールで見た目を選んだ人＝v.look は変えない。ひみつは今のスキンのまま）。
//   保存はこの端末の localStorage だけ（play.gender.<村人の key>）。本番の受け口・data/ には送らない。
import { GENDER_LABEL } from '../cardinfo.js';

const KEY = (v) => 'play.gender.' + ((v && v.key) || 'sample');
const hashStr = (s) => { let h = 2166136261 >>> 0; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; } return h >>> 0; }; // tools/rand.js と同じ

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

export function savedGender(v) { try { const g = localStorage.getItem(KEY(v)); return ['m', 'f', 's'].includes(g) ? g : null; } catch (e) { return null; } }
const saveGender = (v, g) => { try { localStorage.setItem(KEY(v), g); } catch (e) { /* 保存できなくても、その場では変わる */ } };

const CSS = `
.pgender{display:flex;align-items:center;gap:6px;margin:0 0 10px;white-space:nowrap}
.pgender .pg-l{font-size:13px;font-weight:700;color:var(--sub,#7a6a55);flex:none}
.pgender button{flex:1 1 0;min-width:0;padding:6px 4px;border:2px solid #e8dcc2;border-radius:999px;background:#fffaf0;color:#5a4a35;font:inherit;font-size:13px;font-weight:700;white-space:nowrap;cursor:pointer}
.pgender button.on{background:#f0902a;border-color:#f0902a;color:#fff;box-shadow:0 2px 0 #c06a10}
.pgender .pg-s{font-size:11px;color:var(--sub,#7a6a55);flex:none}
`;
let cssOn = false;

// root の中に選ぶ欄を出す。押すと onChange(新しい v) を呼ぶ（見た目を変えるのは呼んだ側）
export function mountGender({ root, v, onChange }) {
  if (!cssOn) { cssOn = true; const s = document.createElement('style'); s.textContent = CSS; document.head.append(s); }
  const el = document.createElement('div'); el.className = 'pgender';
  el.innerHTML = '<span class="pg-l">性別</span>' + ['m', 'f', 's'].map((g) => `<button type="button" data-g="${g}">${GENDER_LABEL[g]}</button>`).join('') + '<span class="pg-s">テスト</span>';
  root.append(el);
  let cur = v.gender || null, now = v; // 本番と同じく、今の見た目から合わせる（ひみつは今のスキンのまま）
  const ui = () => el.querySelectorAll('button').forEach((b) => { const on = b.dataset.g === cur; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on ? 'true' : 'false'); });
  el.querySelectorAll('button').forEach((b) => (b.onclick = () => {
    const g = b.dataset.g; if (g === cur) return;
    cur = g; saveGender(v, g); ui();
    now = withGender(now, g); onChange(now);
  }));
  ui();
  return el;
}

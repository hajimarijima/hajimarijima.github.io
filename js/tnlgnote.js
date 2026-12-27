// テニス大会（土日のポイント制。config.tnLeague）の入口の 1 行（12/19 本人「ホームにテニス大会…もう一回そこに出してほしい」）
//   島のホーム（index.html の上のカード）と、遊ぶのタイルの上に出す。開催中（days の日の from〜to の前まで。日本時間）だけ。前・後は出さない
//   押すと play?tab=tennis&tn=lg（テニスを開いて、すぐ「テニス大会」の画面）。ログインしていない人は「ログインして参加」でログインへ

// 開催中か（受け口の tnLgCfg と同じ見方：日本時間の日付が days にあり、時刻が from 以上 to 未満）
export function tnLgOpen(lg, now = Date.now()) {
  if (!lg || !lg.on || lg.hide || !Array.isArray(lg.days)) return false; // hide（12/27 本人「一旦なくして」）：入口を全部出さない
  const j = new Date(now + 9 * 3600e3), day = j.toISOString().slice(0, 10), hm = j.toISOString().slice(11, 16);
  return lg.days.includes(day) && hm >= String(lg.from || '10:00') && hm < String(lg.to || '22:00');
}

export const TN_LG_URL = 'play?tab=tennis&tn=lg';

export function tnLgNote(lg, { guest = false } = {}) {
  if (!document.getElementById('tnlgnote-css')) {
    const st = document.createElement('style'); st.id = 'tnlgnote-css';
    st.textContent = `.tnlgnote{display:flex;align-items:center;gap:6px;width:100%;box-sizing:border-box;margin:0 0 12px;padding:10px 12px;border-radius:14px;font:inherit;font-size:min(15px,3.7vw);font-weight:800;white-space:nowrap;overflow:hidden;text-decoration:none;background:linear-gradient(100deg,#1f7a3a,#3cae4f);color:#fff;box-shadow:0 3px 0 #145a28}
.tnlgnote[hidden]{display:none}.tnlgnote .tl-ball{flex:none;font-size:1.25em;line-height:1}.tnlgnote b{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis}.tnlgnote i{flex:none;font-style:normal;padding:4px 10px;border-radius:999px;background:#fff;color:#1f7a3a;font-size:.92em}
.topcard .tnlgnote{margin:8px 0 0}`;
    document.head.append(st);
  }
  const el = document.createElement('a'); el.className = 'tnlgnote'; el.setAttribute('role', 'status');
  el.href = guest ? 'login' : TN_LG_URL;
  el.innerHTML = `<span class="tl-ball" aria-hidden="true">🎾</span><b>テニス大会 開催中！</b><i>${guest ? 'ログインして参加' : '参加する'}</i>`;
  const draw = () => { el.hidden = !tnLgOpen(lg); };
  draw(); setInterval(draw, 60e3);
  return el;
}

// 島のホーム（index.html）：上のカードの中、いちばん下に 1 行
export async function homeTnNote() {
  const card = document.querySelector('.topcard'); if (!card) return;
  try {
    const { load, meOnce } = await import('./common.js'), lg = ((await load('config')) || {}).tnLeague;
    if (!tnLgOpen(lg)) return;
    const m = await meOnce().catch(() => null), guest = !(m && m.status === 200 && m.body);
    card.append(tnLgNote(lg, { guest }));
  } catch (e) { /* 知らせは出なくてもよい */ }
}

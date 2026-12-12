// レイドの開いている時間（日本時間。config.adventure.raidCfg の from〜to）と、「敵が攻めてきた！」の 1 行。受け口には聞かない（時計だけ）
//   raidWin は tools/webhook/worker.mjs の raidWin と同じ計算（tests/raid_tests.js で同じか確かめる）
const hm = (s) => { const m = /^(\d{1,2}):(\d{2})$/.exec(String(s)); return m ? Number(m[1]) * 60 + Number(m[2]) : 0; };
export const raidTime = (adv) => ({ from: '20:00', to: '22:00', ...((adv && adv.raidCfg) || {}) });
export function raidWin(C, nowMs = Date.now()) {
  const j = nowMs + 9 * 3600e3, day0 = Math.floor(j / 86400e3) * 86400e3, m = (j - day0) / 60e3, f = hm(C.from), t = hm(C.to);
  const open = f < t ? m >= f && m < t : m >= f || m < t;
  const at = day0 + f * 60e3 - 9 * 3600e3;
  return { open, next: open ? null : at > nowMs ? at : at + 86400e3 };
}
// 知らせの 1 行（押すとレイドへ）。閉じている時は次の時間（openOnly なら出さない）。1 分ごとに時計を見直す
export function raidNote(adv, { openOnly = false } = {}) {
  if (!document.getElementById('raidnote-css')) {
    const st = document.createElement('style'); st.id = 'raidnote-css';
    st.textContent = `.raidnote{display:flex;align-items:center;gap:8px;width:100%;box-sizing:border-box;margin:0 0 12px;padding:9px 14px;border:0;border-radius:14px;font:inherit;font-size:14px;font-weight:800;white-space:nowrap;overflow:hidden;cursor:pointer;text-align:left;text-decoration:none;background:#efe6ff;color:#5a3a96}
.raidnote[hidden]{display:none}.raidnote b{flex:1;min-width:0}.raidnote i{flex:none;font-style:normal;font-size:12px;opacity:.85}.raidnote svg{flex:none;width:24px;height:24px}
.raidnote.open{background:linear-gradient(100deg,#b3241c,#e2562a);color:#fff;box-shadow:0 3px 0 #7c1410}.raidnote.open svg{animation:raidspin 9s linear infinite}
.topcard .raidnote{margin:8px 0 0}@keyframes raidspin{to{transform:rotate(360deg)}}@media (prefers-reduced-motion:reduce){.raidnote.open svg{animation:none}}`;
    document.head.append(st);
  }
  const C = raidTime(adv), el = document.createElement('a'); el.className = 'raidnote'; el.href = 'raid_test.html'; el.setAttribute('role', 'status');
  const CIRCLE = '<svg viewBox="-50 -50 100 100" aria-hidden="true"><g fill="none" stroke="currentColor"><circle r="46" stroke-width="4"/><circle r="36" stroke-width="5" stroke-dasharray="3 4 7 4"/><path d="M0-30L26 15H-26Z M0 30L-26-15H26Z" stroke-width="3.5"/></g></svg>'; // 魔法陣
  const draw = () => { const w = raidWin(C); el.classList.toggle('open', w.open); el.hidden = openOnly && !w.open; el.innerHTML = CIRCLE + (w.open ? `<b>敵が攻めてきた！</b><i>${C.to} まで</i>` : `<b>レイド</b><i>つぎは ${C.from} から</i>`); };
  draw(); setInterval(draw, 60e3);
  return el;
}
// 島の画面（index.html）の上のカードの中：開いている時だけ。出るのは管理者と、config.adventure.raid が on の時のログイン中の村人
export async function islandNote() {
  const card = document.querySelector('.topcard'); if (!card) return;
  try {
    const { load, meOnce } = await import('./common.js'), adv = ((await load('config')) || {}).adventure || {};
    if (!raidWin(raidTime(adv)).open) return;
    const m = await meOnce(); if (!(m && m.status === 200 && m.body && (m.body.staff || adv.raid))) return;
    card.append(raidNote(adv, { openOnly: true }));
  } catch (e) { /* 知らせは出なくてもよい */ }
}

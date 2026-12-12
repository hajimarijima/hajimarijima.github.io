// 管理者（staff）だけ：みんなのプレイ時間（受け口の /play/time）。のちの役職の「覚醒」を、いちばん遊んでいる人から決めるため。ランキングとしてみんなには出さない
// あわせて、チート疑い（受け口の /play/suspects。ふつうの画面からは来ない形の頼みを送った人）も出す。名前を押すとその村人のページ
import { esc, load, loadAllVillagers, villagerUrl } from './common.js';
import { api } from './mine.js';

const hm = (m) => (m >= 60 ? `${Math.floor(m / 60)}時間${m % 60 ? (m % 60) + '分' : ''}` : `${m}分`);
// 受け口が残す頼みのまちがい（worker.mjs の SUS_ERRORS）→ 短い名前
export const SUS_LABEL = { 'bad catch': '魚・大きさ', 'bad kind': 'おてつだい', 'bad op': '頼みの形', 'bad layout': '飾りの形', 'bad floor': '洞窟の階', 'bad path': '洞窟の道', 'bad item': '寄贈の物', 'bad score': 'ゲーセンの記録', 'bad damage': 'レイドのダメージ', 'bad time': 'レイドの時間' };
const md = (iso) => { const d = new Date(iso); return Number.isFinite(d.getTime()) ? d.toLocaleString('ja-JP', { timeZone: 'Asia/Tokyo', month: 'numeric', day: 'numeric' }) : '—'; };
export async function renderPlaytime(main, W) {
  const vsP = loadAllVillagers().catch(() => load('villagers').catch(() => []));
  const nameOf = (vs, k) => { const v = vs.find((x) => x.key === k); return v ? v.display : (k === W.villager.key ? 'admin' : k); };
  const link = (vs, k) => `<a href="${villagerUrl({ key: k })}">${esc(nameOf(vs, k))}</a>`;
  const box = document.createElement('section'); box.className = 'card playtime';
  box.innerHTML = '<h2>プレイ時間（管理者だけ）</h2><p class="muted">読みこんでいます…</p>';
  const sus = document.createElement('section'); sus.className = 'card playtime'; sus.id = 'suspects';
  sus.innerHTML = '<h2>チート疑い（管理者だけ）</h2><p class="muted">読みこんでいます…</p>';
  main.append(box, sus);
  try {
    const [r, vs] = await Promise.all([api(W.config, '/play/time'), vsP]);
    const last7 = Object.keys(r.rows.reduce((o, x) => Object.assign(o, x.days), {})).sort().slice(-7);
    const rows = r.rows.slice(0, 50).map((x, i) => `<tr><td>${i + 1}</td><td class="nm">${link(vs, x.v)}</td><td>${hm(x.total)}</td><td>${hm(last7.reduce((s, d) => s + (x.days[d] || 0), 0))}</td><td>${Object.keys(x.days).length}日</td></tr>`).join('');
    box.innerHTML = '<h2>プレイ時間（管理者だけ）</h2>' + (rows
      ? `<table class="pttable"><thead><tr><th></th><th>名前</th><th>合計</th><th>7日</th><th>遊んだ日</th></tr></thead><tbody>${rows}</tbody></table><p class="muted">専用のリンクで開いて、画面が表に出ている時間です（端末にためて、まとめて送ります）</p>`
      : '<p class="muted">まだ記録がありません（専用のリンクで開いた人の時間が、まとめて届きます）</p>');
  } catch (e) { box.innerHTML = '<h2>プレイ時間（管理者だけ）</h2><p class="muted">読めませんでした（' + esc(e.message) + '）</p>'; }
  try {
    const [r, vs] = await Promise.all([api(W.config, '/play/suspects'), vsP]);
    const rows = (r.rows || []).slice(0, 50).map((x) => {
      const kinds = [...new Set(x.last.map((e) => SUS_LABEL[e.error] || e.error))].slice(0, 2).join('・');
      return `<tr><td class="nm">${link(vs, x.v)}</td><td>${x.n}回</td><td>${Object.keys(x.days).length}日</td><td>${esc(md((x.last[0] || {}).at))}</td><td>${esc(kinds)}</td></tr>`;
    }).join('');
    sus.innerHTML = '<h2>チート疑い（管理者だけ）</h2>' + (rows
      ? `<table class="pttable sustable"><thead><tr><th>名前</th><th>回数</th><th>日数</th><th>最後</th><th>中身</th></tr></thead><tbody>${rows}</tbody></table><p class="muted">ふつうの画面からは送られない形の頼み（決まりの外の魚や大きさなど）を受け口が断った回数です。1 人 1 日 5 回まで数えます。設定を変えた直後は、古い画面のままの人が出ることもあります</p>`
      : '<p class="muted">いまはいません（ふつうの画面からは送られない頼みが来ると、ここに出ます）</p>');
  } catch (e) { sus.innerHTML = '<h2>チート疑い（管理者だけ）</h2><p class="muted">読めませんでした（' + esc(e.message) + '）</p>'; }
}

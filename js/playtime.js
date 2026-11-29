// 管理者（staff）だけ：みんなのプレイ時間（受け口の /play/time）。のちの役職の「覚醒」を、いちばん遊んでいる人から決めるため。ランキングとしてみんなには出さない
import { esc, load } from './common.js';
import { api } from './mine.js';

const hm = (m) => (m >= 60 ? `${Math.floor(m / 60)}時間${m % 60 ? (m % 60) + '分' : ''}` : `${m}分`);
export async function renderPlaytime(main, W) {
  const box = document.createElement('section'); box.className = 'card playtime';
  box.innerHTML = '<h2>プレイ時間（管理者だけ）</h2><p class="muted">読みこんでいます…</p>';
  main.append(box);
  try {
    const [r, vs] = await Promise.all([api(W.config, '/play/time'), load('villagers').catch(() => [])]);
    const name = (k) => { const v = vs.find((x) => x.key === k); return v ? v.display : (k === W.villager.key ? 'admin' : k); };
    const last7 = Object.keys(r.rows.reduce((o, x) => Object.assign(o, x.days), {})).sort().slice(-7);
    const rows = r.rows.slice(0, 50).map((x, i) => `<tr><td>${i + 1}</td><td>${esc(name(x.v))}</td><td>${hm(x.total)}</td><td>${hm(last7.reduce((s, d) => s + (x.days[d] || 0), 0))}</td><td>${Object.keys(x.days).length}日</td></tr>`).join('');
    box.innerHTML = '<h2>プレイ時間（管理者だけ）</h2>' + (rows
      ? `<table class="pttable"><thead><tr><th></th><th>名前</th><th>合計</th><th>7日</th><th>遊んだ日</th></tr></thead><tbody>${rows}</tbody></table><p class="muted">専用のリンクで開いて、画面が表に出ている時間です（5 分ごとに数えます）</p>`
      : '<p class="muted">まだ記録がありません</p>');
  } catch (e) { box.innerHTML = '<h2>プレイ時間（管理者だけ）</h2><p class="muted">読めませんでした（' + esc(e.message) + '）</p>'; }
}

// 招待：自分の村人の招待リンク（?ref=key）と、招待で住んだ人の数・次のごほうび（config.titles の auto: "referrals"。tools/referral.js）
// 出すのは本人にだけ（自分の村人のページと、自分の村人の「くわしく」）。ほかの人の招待リンクはコピーできないようにする
import { esc } from './common.js';

export function renderReferral(box, v, villagers, config) {
  if (!box || !v) return;
  const tiers = ((config.titles || {}).list || []).filter((t) => t.auto === 'referrals').sort((a, b) => a.n - b.n);
  const n = (villagers || []).filter((x) => x.referredBy === v.key && !x.left).length;
  const url = new URL('./?ref=' + encodeURIComponent(v.key), location.href).href;
  const ITEMS = config.items || {};
  const gift = (t) => Object.entries(t.gift || {}).map(([k, c]) => `${(ITEMS[k] || {}).name || k} ${c} こ`).join('・');
  const next = tiers.find((t) => t.n > n);
  box.innerHTML = `<p class="refnow">招待で島に来た人：<b>${n}</b> 人${next ? `<span class="muted">あと ${next.n - n} 人で「${esc(next.name)}」</span>` : ''}</p>` +
    `<div class="profout"><code class="refurl">${esc(url)}</code><button type="button" class="refcopy">コピー</button></div><p class="muted refmsg">友だちがこのリンクから住むと招待成功！</p>` +
    (tiers.length ? `<ul class="reftiers">${tiers.map((t) => `<li class="${n >= t.n ? 'got' : ''}"><b>${t.n} 人</b><span>${esc(t.name)}</span><small>${esc(gift(t))}</small></li>`).join('')}</ul>` : '');
  box.querySelector('.refcopy').onclick = () => {
    const done = (ok) => { box.querySelector('.refmsg').textContent = ok ? 'コピーしました。友だちに送ってね' : 'コピーできません。リンクを長押ししてね'; };
    try { navigator.clipboard.writeText(url).then(() => done(true), () => done(false)); } catch (e) { done(false); }
  };
}

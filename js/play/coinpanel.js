// 島コインの欄（テスト。config.coin.on か ?coin=1 の時だけ、ゲーセンの「島コイン」から開く）
//   数えるのは受け口の /play/coin だけ（tools/webhook/worker.mjs の coinApi）。この欄は数を出して頼むだけ。
//   見本（?demo-me=1）とつながっていない時は、その場だけ（同じ決まり js/workshop.js で数え、どこにも送らない）。
import { api } from '../mine.js';
import { esc } from '../common.js';
import { coinCfg, coinRoom, coinMissionRows, coinMissionsDue, coinWorkPay, coinRoulette, coinGachaRank, coinGachaPick, rlBetsTotal } from '../workshop.js';

export const coinOn = (config) => !!coinCfg(config).on || (typeof location !== 'undefined' && /[?&]coin=1\b/.test(location.search || ''));
const RANK = { N: 'コモン', R: 'レア', SR: 'エピック', SSR: 'レジェンド' };

// 見本の受け口：同じ形で答える（何も保存しない）
function demoBackend(config, readPlayDay) {
  const C = coinCfg(config), day = { fish: 0, chores: 0, treasure: false, arcade: 0, mis: [], coinIn: 0, spins: 0, workMin: 0, work: null };
  let coin = 300, cat = null;
  const own = { looks: [], recipes: [] };
  const earn = (n) => { const k = Math.min(n, coinRoom(config, day)); day.coinIn += k; coin += k; return k; };
  const view = (extra = {}) => ({ coin, day: { ...day, mis: [...day.mis], room: coinRoom(config, day) }, missions: coinMissionRows(config, day), claimable: coinMissionsDue(config, day).map(m => m.id), jobs: C.jobs, price: C.price, roulette: { min: C.roulette.min, max: C.roulette.max, perDay: C.roulette.perDay }, own: { looks: [...own.looks], recipes: [...own.recipes] }, ...extra });
  const pay = (n) => { if (coin < n) throw new Error('島コインが足りない'); coin -= n; };
  return async (body) => {
    if (readPlayDay) {
      const { fish, chores, treasure } = await readPlayDay();
      Object.assign(day, { fish, chores, treasure });
    }
    if (!body) return view();
    if (body.t === 'claim') {
      if (day.mis.includes(body.id)) return view();
      const m = coinMissionsDue(config, day).find(m => m.id === body.id);
      if (!m) throw Object.assign(new Error('ミッションはまだ達成していません'), { code: 'mission_unfinished' });
      const added = earn(m.coin);
      if (!added) throw Object.assign(new Error('きょうの獲得上限です'), { code: 'coin_limit' });
      day.mis.push(m.id);
      return view({ claimed: { id: m.id, coin: added } });
    }
    if (body.t === 'arcade') {
      const medals = body.game === 'medal' ? C.price.medal[1] : 0;
      if (body.game !== 'crane' && body.game !== 'mole' && body.game !== 'medal') throw new Error('遊びが見つかりません');
      pay(body.game === 'medal' ? C.price.medal[0] : 1); day.arcade++;
      return view({ arcade: { game: body.game, medals } });
    }
    if (body.t === 'medal') { pay(C.price.medal[0]); return view({ medals: C.price.medal[1] }); }
    if (body.t === 'medicine') { pay(C.price.medicine); return view({ medicine: 1 }); }
    if (body.t === 'gacha') { // 受け口と同じ：段 → その段の中から 1 つ。持っている物なら dupBack 枚もどす
      const kind = body.kind === 'room' ? 'room' : 'look';
      if (!cat) cat = await fetch('data/gacha.json').then((r) => r.json());
      const it = coinGachaPick(config, cat, kind, coinGachaRank(config, Math.random, kind), Math.random);
      if (!it) throw new Error('ガチャの中身がない');
      pay(kind === 'room' ? C.price.gachaRoom : C.price.gachaLook);
      const L = kind === 'room' ? own.recipes : own.looks, dup = L.includes(it.id);
      if (dup) coin += C.gacha.dupBack; else L.push(it.id);
      return view({ gacha: { kind, ...it, dup, back: dup ? C.gacha.dupBack : 0 } });
    }
    if (body.t === 'roulette') { const t = rlBetsTotal(config, body.bets); if (!t) throw new Error('賭け方がちがう'); pay(t); const r = coinRoulette(config, body.bets, Math.random); coin += r.back; day.spins++; return view({ spin: r }); }
    if (body.t === 'work' && body.act === 'in') { day.work = { job: body.job, at: Date.now() - 95 * 60e3 }; return view(); } // 見本は 1 時間 35 分前に入った扱い
    if (body.t === 'work' && body.act === 'out') { const p = coinWorkPay(config, body.job, (Date.now() - day.work.at) / 60e3, day.workMin, Math.random); day.work = null; day.workMin += p.min; return view({ work: { ...p, got: earn(p.wage + p.bonus) } }); }
    return view();
  };
}

// 受け口とのやりとり（ゲーセンの台と欄で同じ数を使う）。subs は数が変わった時に呼ぶ
export function coinClient(config, W, readPlayDay) {
  const demo = !W || W.mode === 'demo' || W.mode === 'guest';
  const raw = demo ? demoBackend(config, readPlayDay) : (body) => api(config, '/play/coin', body);
  let pending = Promise.resolve();
  const C = { S: null, subs: [], call(body) {
    const result = pending.then(async () => {
      const r = await raw(body);
      C.S = r;
      for (const f of C.subs) f(r);
      return r;
    });
    pending = result.catch(() => {});
    return result;
  } };
  return C;
}

const MS_COIN_SVG = "<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 16 16' shape-rendering='crispEdges'><rect x='5' y='0' width='6' height='16' fill='#a86a10'/><rect x='0' y='5' width='16' height='6' fill='#a86a10'/><rect x='2' y='2' width='12' height='12' fill='#a86a10'/><rect x='1' y='3' width='14' height='10' fill='#a86a10'/><rect x='3' y='1' width='10' height='14' fill='#a86a10'/><rect x='5' y='1' width='6' height='14' fill='#f0b830'/><rect x='1' y='5' width='14' height='6' fill='#f0b830'/><rect x='3' y='2' width='10' height='12' fill='#f0b830'/><rect x='2' y='3' width='12' height='10' fill='#f0b830'/><rect x='4' y='3' width='8' height='10' fill='#ffd860'/><rect x='3' y='4' width='10' height='8' fill='#ffd860'/><rect x='4' y='2' width='3' height='1' fill='#fff2b8'/><rect x='2' y='4' width='1' height='3' fill='#fff2b8'/><rect x='8' y='7' width='1' height='4' fill='#b07818'/><rect x='5' y='11' width='6' height='1' fill='#b07818'/><rect x='6' y='5' width='2' height='1' fill='#b07818'/><rect x='5' y='6' width='2' height='1' fill='#b07818'/><rect x='9' y='5' width='2' height='1' fill='#b07818'/><rect x='10' y='6' width='1' height='1' fill='#b07818'/><rect x='8' y='6' width='1' height='1' fill='#b07818'/></svg>"; // 島コインの絵（js/play/arcade.js の COIN_SVG と同じ。ガチャのドット絵のコイン）
// 遊ぶの「ミッション」タイルの中（テスト）：11 タイルの頃のミッション画面（wt_h12 の js/play/market.js・css/style.css の .ms2「きょうの合計」）の見た目で、島コインの枚数を出す
const MS_CSS = `
.pw-coin { display: inline-flex; align-items: center; gap: 4px; flex-shrink: 0; padding: 4px 8px; border-radius: 999px; background: #fff0ce; color: #78500c; font-size: 12px; font-weight: 800; white-space: nowrap; }
.pw-coin img { width: 18px; height: 18px; image-rendering: pixelated; }
.ms2-flying-coin { position: fixed; inset: 0 auto auto 0; z-index: 1000; width: 22px; height: 22px; image-rendering: pixelated; pointer-events: none; }
.ms2-top { display: grid; grid-template-columns: auto minmax(0, 1fr); grid-template-areas: "tl bal" "big sub" "bar bar"; align-items: center; gap: 2px 10px; margin: 0 0 10px; padding: 12px 14px; border-radius: 16px; background: linear-gradient(135deg, #fff7e3, #ffe8bf); border: 2px solid #f1d49a; }
.ms2-tl { grid-area: tl; display: flex; align-items: center; gap: 6px; font-size: 13px; font-weight: 800; color: #8a5a00; white-space: nowrap; }
.ms2-bal { grid-area: bal; justify-self: end; display: inline-flex; align-items: center; gap: 3px; font-size: 12px; font-weight: 700; color: #8a6a3a; white-space: nowrap; }
.ms2-bal b { font-size: 15px; color: var(--accent-ink); }
.ms2-bal img { width: 16px; height: 16px; image-rendering: pixelated; }
.ms2-big { grid-area: big; display: flex; align-items: baseline; gap: 4px; font-size: 36px; line-height: 1.1; color: var(--accent-ink); white-space: nowrap; }
.ms2-big img { align-self: center; width: 28px; height: 28px; image-rendering: pixelated; }
.ms2-big small { font-size: 20px; font-weight: 700; color: #a8803c; }
.ms2-big i { font-style: normal; font-size: 14px; font-weight: 700; color: #8a5a00; margin-left: 2px; }
.ms2-sub { grid-area: sub; justify-self: end; font-size: 12px; font-weight: 700; color: #8a6a3a; white-space: nowrap; }
.ms2-tbar { grid-area: bar; display: block; height: 8px; margin-top: 6px; border-radius: 999px; background: rgba(120, 80, 0, .12); overflow: hidden; }
.ms2-tbar i { display: block; height: 100%; border-radius: inherit; background: linear-gradient(90deg, #f6c34f, #f08a24); }
.ms2-list { display: grid; gap: 6px; }
.ms2-row { --mc: #3f9a55; --mk: #23743a; --mbg: #e3f4e7; position: relative; display: grid; grid-template-columns: 84px minmax(0, 1fr) minmax(64px, 104px) 88px; grid-template-areas: "k t p c"; align-items: center; gap: 12px; padding: 10px 12px 10px 16px; border-radius: 12px; background: #fff; border: 1px solid var(--line); overflow: hidden; scroll-margin-block: 12px; }
.ms2-row[data-next-mission] { outline: 2px solid var(--mc); outline-offset: -2px; }
.ms2-row::before { content: ''; position: absolute; left: 0; top: 0; bottom: 0; width: 6px; background: var(--mc); }
.ms2-row.hard { --mc: #e8692c; --mk: #b8410f; --mbg: #fde6d8; }
.ms2-k { grid-area: k; justify-self: start; font-size: 11px; font-weight: 800; padding: 2px 8px; border-radius: 999px; background: var(--mbg); color: var(--mk); white-space: nowrap; }
.ms2-t { grid-area: t; min-width: 0; font-size: 14px; line-height: 1.35; overflow-wrap: anywhere; }
.ms2-p { grid-area: p; display: grid; gap: 4px; min-width: 0; }
.ms2-n { display: inline-flex; align-items: center; justify-self: end; gap: 3px; font-size: 12px; color: var(--sub); white-space: nowrap; }
.ms2-n b { font-size: 14px; color: var(--ink); }
.ms2-ck { color: var(--mc); }
.ms2-pb { display: block; height: 5px; border-radius: 999px; background: #eee5d3; overflow: hidden; }
.ms2-pb i { display: block; height: 100%; border-radius: inherit; background: var(--mc); }
.ms2-c { grid-area: c; display: inline-flex; align-items: center; justify-content: flex-end; gap: 3px; font-size: 15px; color: var(--accent-ink); white-space: nowrap; }
.ms2-c img { width: 16px; height: 16px; image-rendering: pixelated; }
.ms2-row.done { background: #f6f4ee; border-color: #e9e3d5; }
.ms2-row.done::before { opacity: .45; }
.ms2-row.done .ms2-t { color: var(--sub); }
.ms2-row.done .ms2-k, .ms2-row.done .ms2-c { opacity: .6; }
.ms2-note { margin: 8px 0 0; font-size: 12px; }
.ms2-claim { display: grid; justify-items: center; align-content: center; justify-content: center; gap: 1px; width: 100%; min-height: 44px; border: 1px solid #d88c27; border-radius: 10px; padding: 4px; background: #ffda78; color: #624008; font-size: 12px; line-height: 1.2; font-weight: 800; cursor: pointer; }
.ms2-claim-amount { display: inline-flex; align-items: center; gap: 3px; }
.ms2-claim img { width: 14px; height: 14px; image-rendering: pixelated; }
.ms2-claim:disabled { opacity: .55; cursor: default; }
.ms2-reward { margin: 0 0 8px; padding: 7px 10px; border-radius: 10px; background: #fff0bd; color: #765019; font-size: 13px; font-weight: 800; }
.ms2-reward:empty { display: none; }
@media (max-width: 600px) {
  .ms2-big { font-size: 32px; }
  .ms2-row { grid-template-columns: auto minmax(0, 1fr) 76px; grid-template-areas: "k t c" "p p c"; gap: 5px 8px; padding: 9px 10px 9px 14px; }
  .ms2-k { align-self: start; margin-top: 1px; }
  .ms2-p { grid-template-columns: auto minmax(0, 1fr); align-items: center; gap: 8px; }
  .ms2-n { justify-self: start; }
}
`;
const MS_ICON = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 12h-5"/><path d="M15 8h-5"/><path d="M19 17V5a2 2 0 0 0-2-2H4"/><path d="M8 21h12a2 2 0 0 0 2-2v-1a1 1 0 0 0-1-1H11a1 1 0 0 0-1 1v1a2 2 0 1 1-4 0V5a2 2 0 1 0-4 0v2a1 1 0 0 0 1 1h3"/></svg>';
const MS_CK = '<svg class="ms2-ck" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 6 9 17l-5-5"/></svg>';
const COIN_URL = 'data:image/svg+xml,' + encodeURIComponent(MS_COIN_SVG);
function addMissionStyles() {
  if (!document.getElementById('mk-ms-css')) { const s = document.createElement('style'); s.id = 'mk-ms-css'; s.textContent = MS_CSS; document.head.append(s); }
}

export function mountCoinBalance(after, client) {
  if (!after) return;
  addMissionStyles();
  const balance = document.createElement('span');
  balance.className = 'pw-coin';
  balance.innerHTML = `<img src="${COIN_URL}" alt=""><b>—</b>`;
  balance.setAttribute('role', 'group');
  balance.setAttribute('aria-label', '島コイン残高');
  after.after(balance);
  const number = balance.querySelector('b');
  client.subs.push(({ coin }) => { number.textContent = `${coin} 枚`; });
}

async function flyMissionCoins(from, target, coinUrl) {
  if (!from || !target || !from.width || !target.getBoundingClientRect().width ||
      matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const to = target.getBoundingClientRect();
  const x = from.left + from.width / 2 - 11;
  const y = from.top + from.height / 2 - 11;
  const endX = to.left + to.width / 2 - 11;
  const endY = Math.max(0, to.top + to.height / 2 - 11);
  await Promise.all([-30, 25, -17, 38, 0].map(async (offset, index) => {
    const coin = document.createElement('img');
    coin.className = 'ms2-flying-coin';
    coin.src = coinUrl;
    coin.alt = '';
    document.body.append(coin);
    try {
      await coin.animate([
        { transform: `translate(${x}px, ${y}px) scale(.75)` },
        { transform: `translate(${(x + endX) / 2 + offset}px, ${Math.min(y, endY) + (y - endY) * .2}px) scale(1.15)`, offset: .52 },
        { transform: `translate(${endX}px, ${endY}px) scale(.65)`, opacity: .25 },
      ], { duration: 490, delay: index * 42, fill: 'both', easing: 'ease-out' }).finished;
    } catch {
      // Canceled animations still need to remove the temporary coins.
    } finally {
      coin.remove();
    }
  }));
  if (target.isConnected) target.animate([{ transform: 'scale(1.26)' }, { transform: 'scale(1)' }], { duration: 250, easing: 'ease-out' });
}

function missionName(m) {
  if (!m.stage || m.stage <= 1) return m.name;
  return { arcade: `ゲーセンで ${m.n} 回遊ぶ`, fish: `釣りを ${m.n} 回`, chores: `おてつだいを ${m.n} 回` }[m.stat] || m.name;
}

export async function renderMissions(el, { config, W, client, coinUrl = COIN_URL, afterClaim } = {}) {
  addMissionStyles();
  const cl = client || el._coinClient || (el._coinClient = coinClient(config, W));
  if (!cl.S) { el.innerHTML = '<p class="muted">よみこみ中…</p>'; try { await cl.call(undefined); } catch (e) { el.innerHTML = `<p class="muted">${String(e.message || e).slice(0, 30)}</p>`; return; } }
  const S = cl.S, d = S.day, got = new Set(d.mis || []), ready = new Set(S.claimable || []), ic = `<img src="${coinUrl}" alt="">`;
  const prog = (m) => m.progress ?? Math.min(m.n, m.stat === 'treasure' ? (d.treasure ? 1 : 0) : Number(d[m.stat]) || (got.has(m.id) ? m.n : 0));
  const done = d.coinIn || 0, total = done + d.room;
  const pct = (a, b) => (b ? Math.round((a / b) * 100) : 0);
  const incomplete = S.missions.filter(m => !(m.finished ?? got.has(m.id)) && !ready.has(m.id));
  const next = afterClaim && d.room > 0 &&
    (incomplete.find(m => m.stat === afterClaim.stat) || incomplete[0]);
  const available = [...incomplete, ...S.missions.filter(m => ready.has(m.id))];
  const missions = next ? [next, ...available.filter(m => m !== next)] : available;
  el.innerHTML = `<div class="mk-ms ms2"><div class="ms2-top"><span class="ms2-tl">${MS_ICON}<span>きょうの合計</span></span>` +
    `<span class="ms2-bal">持っている${ic}<b>${S.coin}</b></span>` +
    `<b class="ms2-big">${ic}<span>${done}</span><small>/ ${total}</small><i>島コイン</i></b><span class="ms2-sub">${d.room > 0 ? `あと ${d.room} 枚` : '今日の上限に到達'}</span>` +
    `<span class="ms2-tbar"><i style="width:${pct(done, total)}%"></i></span></div>` +
    '<p class="ms2-reward" role="status"></p>' +
    `<div class="ms2-list">${missions.map((m) => { const ok = m.finished ?? got.has(m.id), n = prog(m), hard = m.coin >= 20, name = esc(missionName(m));
      const reward = ready.has(m.id) ? `<button type="button" class="ms2-c ms2-claim" data-claim="${esc(m.id)}" aria-label="${name}の報酬を受け取る" ${d.room <= 0 ? 'disabled' : ''}><span class="ms2-claim-amount">${ic}${Math.min(m.coin, d.room)} 枚</span><span>受け取る</span></button>` : `<b class="ms2-c" ${ok ? 'title="受け取り済み"' : ''}>${ic}${m.coin}</b>`;
      return `<div class="ms2-row ${hard ? 'hard' : 'easy'}${ok ? ' done' : ''}"${m === next ? ' data-next-mission tabindex="-1"' : ''}><span class="ms2-k">${hard ? 'むずかしい' : 'かんたん'}</span><span class="ms2-t">${name}</span>` +
        `<span class="ms2-p"><span class="ms2-n">${ok ? MS_CK : ''}<b>${n}</b>/${m.n}</span><span class="ms2-pb"><i style="width:${pct(n, m.n)}%"></i></span></span>${reward}</div>`; }).join('')}</div>` +
    `<p class="muted ms2-note">${d.room > 0 ? '達成すると次のミッションが出ます。報酬はあとからも受け取れます。' : '次のミッションは明日から遊べます。'}</p></div>`;
  const buttons = [...el.querySelectorAll('.ms2-claim:not(:disabled)')];
  for (const button of buttons) button.onclick = async () => {
    buttons.forEach(b => { b.disabled = true; });
    let result;
    try { result = await cl.call({ t: 'claim', id: button.dataset.claim }); }
    catch (error) {
      if (!el.contains(button)) return;
      el.querySelector('.ms2-reward').textContent = error.code === 'coin_limit' ? 'きょうの獲得上限です' : '受け取れませんでした。もう一度お試しください。';
      buttons.forEach(b => { b.disabled = false; });
      return;
    }
    if (!el.contains(button)) return;
    if (result.claimed) {
      const from = button.querySelector('img').getBoundingClientRect();
      await flyMissionCoins(from, document.querySelector('#whobox .pw-coin img'), coinUrl);
      if (!el.contains(button)) return;
    }
    const claimedMission = result.claimed && S.missions.find(m => m.id === result.claimed.id);
    await renderMissions(el, { config, W, client: cl, coinUrl, afterClaim: claimedMission });
    const notice = el.querySelector('.ms2-reward');
    if (!notice) return;
    notice.textContent = result.claimed ? `島コイン +${result.claimed.coin} 枚！` : '受け取り済みです';
    const nextRow = el.querySelector('[data-next-mission]');
    if (!nextRow) return;
    notice.textContent += ` 次のミッションは「${nextRow.querySelector('.ms2-t').textContent}」です。`;
    nextRow.focus({ preventScroll: true });
    nextRow.scrollIntoView({ block: 'nearest' });
  };
}

const CSS = `
.cp{position:absolute;inset:0;z-index:5;background:#fffaf0;border-radius:inherit;overflow:auto;padding:12px 12px 16px;font-size:14px;color:#4a3420}
.cp h3{margin:12px 0 6px;font-size:14px;white-space:nowrap;color:#8a5a10}
.cp-top{display:flex;align-items:center;gap:8px;white-space:nowrap}
.cp-top img{width:28px;height:28px;image-rendering:pixelated}
.cp-top b{font-size:22px}
.cp-top .cp-x{margin-left:auto;border:0;background:#fff;border-radius:999px;padding:6px 14px;font-weight:800;box-shadow:0 1px 4px rgba(80,60,30,.2)}
.cp-room{font-size:12px;color:#8a7050;white-space:nowrap;margin-top:2px}
.cp-row{display:flex;align-items:center;gap:6px;background:#fff;border-radius:10px;padding:7px 10px;margin:4px 0;white-space:nowrap;box-shadow:0 1px 3px rgba(80,60,30,.1)}
.cp-row .n{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;font-weight:700}
.cp-row .s{font-size:12px;color:#8a7050}
.cp-row .c{font-weight:800;color:#c07800;min-width:44px;text-align:right}
.cp-row.done{opacity:.55}
.cp-row button{border:0;border-radius:999px;padding:5px 12px;font-weight:800;background:#ff8a3d;color:#fff;font-size:13px}
.cp-row button.off{background:#c9b9a0}
.cp-head{position:sticky;top:-12px;z-index:1;background:#fffaf0;margin:-12px -12px 0;padding:12px 12px 4px}
.cp-got{display:grid;grid-template-columns:56px auto minmax(0,1fr);grid-template-areas:"i r n" "i s s";align-items:center;gap:2px 8px;margin:4px 0 2px;padding:6px 10px;border-radius:12px;background:#fff;box-shadow:0 1px 4px rgba(80,60,30,.15);white-space:nowrap}
.cp-got img{grid-area:i;width:56px;height:56px;object-fit:contain;image-rendering:pixelated}
.cp-got .cp-gr{grid-area:r;font-size:11px;font-weight:800;padding:1px 8px;border-radius:999px;background:#eee;color:#555}
.cp-got b{grid-area:n;min-width:0;overflow:hidden;text-overflow:ellipsis;font-size:15px}
.cp-got small{grid-area:s;font-size:12px;color:#8a7050}
.cp-got.r-R .cp-gr{background:#dbeafe;color:#1d4ed8}.cp-got.r-SR .cp-gr{background:#f3e8ff;color:#7e22ce}.cp-got.r-SSR .cp-gr{background:#fef3c7;color:#b45309}
.cp-own{margin-top:6px;font-size:12px;color:#8a7050;white-space:nowrap;text-align:right}
.cp-msg{margin-top:4px;text-align:center;font-weight:800;color:#c0186a;white-space:nowrap;min-height:20px}
`;

// host の中に重ねて開く。opts: { config, W（W.mode === 'demo' なら見本）, coinUrl（コインの絵） }。メダルへの交換はない（12/8 本人：ゲーセンは島コインのまま遊ぶ）
export function openCoinPanel(host, opts = {}) {
  const { config, W, coinUrl } = opts;
  if (!document.getElementById('cp-css')) { const s = document.createElement('style'); s.id = 'cp-css'; s.textContent = CSS; document.head.append(s); }
  const el = document.createElement('div'); el.className = 'cp'; host.append(el);
  const cl = opts.client || coinClient(config, W), call = (body) => cl.call(body);
  let S = null, msg = '', got = null, tot = null;
  fetch('data/gacha.json').then((r) => r.json()).then((c) => { tot = { look: (c.look || []).length, room: (c.room || []).length }; if (S) draw(); }).catch(() => {});
  const say = (t) => { msg = t; got = null; const m = el.querySelector('.cp-msg'); if (m) m.textContent = t; const g = el.querySelector('.cp-got'); if (g) g.remove(); };
  // ガチャで出た物：絵（img/gacha/<id>.png。インテリアは F:fid → F_fid.png）・段・名前・持っていたか
  const gotHtml = () => {
    if (!got) return '';
    const src = 'img/gacha/' + String(got.id).replace(':', '_') + '.png';
    return `<div class="cp-got r-${got.rank}"><img src="${src}" alt=""><span class="cp-gr">${RANK[got.rank] || got.rank}</span><b>${got.name}</b>` +
      `<small>${got.dup ? `持っている・${got.back} 枚もどった` : got.kind === 'room' ? 'レシピを おぼえた' : 'NEW'}</small></div>`;
  };
  const draw = () => {
    if (!S) { el.innerHTML = '<p class="cp-msg">よみこみ中…</p>'; return; }
    const d = S.day, wk = d.work; // ミッションは「ミッション」タイル（renderMissions）だけに出す
    el.innerHTML =
      `<div class="cp-head"><div class="cp-top"><img src="${coinUrl || ''}" alt=""><span>島コイン</span><b>${S.coin}</b><span>枚</span><button type="button" class="cp-x">とじる</button></div>` +
      `<div class="cp-room">きょう もらえるのは あと ${d.room} 枚</div><p class="cp-msg">${msg}</p>${gotHtml()}</div>` + // 結果は上にとめて、どこを押しても見える
      '<h3>お仕事（時給 ＋ 売れた数）</h3>' +
      Object.entries(S.jobs).map(([k, j]) => `<div class="cp-row"><span class="n">${j.name}</span><span class="s">時給 ${j.hour}・売れて +${j.sale}</span><button type="button" data-job="${k}" class="${wk && wk.job !== k ? 'off' : ''}">${wk && wk.job === k ? 'おわる' : '働く'}</button></div>`).join('') +
      '<h3>つかう</h3>' +
      `<div class="cp-row"><span class="n">ルーレット</span><span class="s">1 回 ${S.roulette.max} 枚まで・台で賭ける</span></div>` +
      `<div class="cp-row"><span class="n">お薬</span><span class="c">${S.price.medicine}</span><button type="button" data-buy="medicine">買う</button></div>` +
      `<div class="cp-row"><span class="n">ガチャ</span><span class="s">遊ぶの「ガチャ」から引く</span></div>`; // ガチャは「ガチャ」タイル（gacha_coin.html）だけ
    el.querySelector('.cp-x').onclick = () => el.remove();
    for (const b of el.querySelectorAll('[data-job]')) b.onclick = () => job(b.dataset.job);
    for (const b of el.querySelectorAll('[data-buy]')) b.onclick = () => buy(b.dataset.buy);
  };
  const run = async (body, done) => { try { S = await call(body); if (done) done(S); } catch (e) { say(String(e.message || e).slice(0, 24)); return; } draw(); };
  const job = (k) => {
    const wk = S.day.work;
    if (wk && wk.job !== k) { say(`${S.jobs[wk.job].name}で働いています`); return; }
    if (!wk) run({ t: 'work', job: k, act: 'in' }, () => { msg = `${S.jobs[k].name}で働きはじめました`; });
    else run({ t: 'work', job: k, act: 'out' }, (r) => { const w = r.work; msg = `${Math.floor(w.min / 60)} 時間 ${w.min % 60} 分・${w.sold} つ売れて +${w.got} 枚`; });
  };
  const buy = (what) => {
    got = null;
    if (what === 'medicine') run({ t: 'medicine' }, () => { msg = 'お薬を買いました'; });
    else run({ t: 'gacha', kind: what }, (r) => { msg = `${RANK[r.gacha.rank]}が出た！`; got = r.gacha; });
  };
  draw(); run(undefined);
  return { el, close: () => el.remove(), state: () => S };
}

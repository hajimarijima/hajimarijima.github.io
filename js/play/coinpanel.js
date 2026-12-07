// 島コインの欄（テスト。config.coin.on か ?coin=1 の時だけ、ゲーセンの「島コイン」から開く）
//   数えるのは受け口の /play/coin だけ（tools/webhook/worker.mjs の coinApi）。この欄は数を出して頼むだけ。
//   見本（?demo-me=1）とつながっていない時は、その場だけ（同じ決まり js/workshop.js で数え、どこにも送らない）。
import { api } from '../mine.js';
import { coinCfg, coinRoom, coinMissionsDue, coinWorkPay, coinRoulette, coinGachaRank, rlBetsTotal } from '../workshop.js';

export const coinOn = (config) => !!coinCfg(config).on || (typeof location !== 'undefined' && /[?&]coin=1\b/.test(location.search || ''));
const RANK = { N: 'コモン', R: 'レア', SR: 'エピック', SSR: 'レジェンド' };

// 見本の受け口：同じ形で答える（何も保存しない）
function demoBackend(config) {
  const C = coinCfg(config), day = { fish: 1, chores: 3, treasure: false, arcade: 0, mis: [], coinIn: 0, spins: 0, workMin: 0, work: null };
  let coin = 300;
  const earn = (n) => { const k = Math.min(n, coinRoom(config, day)); day.coinIn += k; coin += k; return k; };
  for (const m of coinMissionsDue(config, day)) { day.mis.push(m.id); earn(m.coin); }
  const view = (extra = {}) => ({ coin, day: { ...day, room: coinRoom(config, day) }, missions: C.missions, jobs: C.jobs, price: C.price, roulette: { min: C.roulette.min, max: C.roulette.max, perDay: C.roulette.perDay }, ...extra });
  const pay = (n) => { if (coin < n) throw new Error('島コインが足りない'); coin -= n; };
  return async (body) => {
    if (!body) return view();
    if (body.t === 'medal') { pay(C.price.medal[0]); return view({ medals: C.price.medal[1] }); }
    if (body.t === 'medicine') { pay(C.price.medicine); return view({ medicine: 1 }); }
    if (body.t === 'gacha') { pay(body.kind === 'room' ? C.price.gachaRoom : C.price.gachaLook); return view({ gacha: { kind: body.kind, rank: coinGachaRank(config, Math.random), pick: Math.random() } }); }
    if (body.t === 'roulette') { const t = rlBetsTotal(config, body.bets); if (!t) throw new Error('賭け方がちがう'); pay(t); const r = coinRoulette(config, body.bets, Math.random); coin += r.back; day.spins++; return view({ spin: r }); }
    if (body.t === 'work' && body.act === 'in') { day.work = { job: body.job, at: Date.now() - 95 * 60e3 }; return view(); } // 見本は 1 時間 35 分前に入った扱い
    if (body.t === 'work' && body.act === 'out') { const p = coinWorkPay(config, body.job, (Date.now() - day.work.at) / 60e3, day.workMin, Math.random); day.work = null; day.workMin += p.min; return view({ work: { ...p, got: earn(p.wage + p.bonus) } }); }
    return view();
  };
}

// 受け口とのやりとり（ゲーセンの台と欄で同じ数を使う）。subs は数が変わった時に呼ぶ
export function coinClient(config, W) {
  const demo = !W || W.mode === 'demo' || W.mode === 'guest';
  const raw = demo ? demoBackend(config) : (body) => api(config, '/play/coin', body);
  const C = { S: null, subs: [], async call(body) { const r = await raw(body); C.S = r; for (const f of C.subs) f(r); return r; } };
  return C;
}

const MS_COIN_SVG = "<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 16 16' shape-rendering='crispEdges'><rect x='5' y='0' width='6' height='16' fill='#a86a10'/><rect x='0' y='5' width='16' height='6' fill='#a86a10'/><rect x='2' y='2' width='12' height='12' fill='#a86a10'/><rect x='1' y='3' width='14' height='10' fill='#a86a10'/><rect x='3' y='1' width='10' height='14' fill='#a86a10'/><rect x='5' y='1' width='6' height='14' fill='#f0b830'/><rect x='1' y='5' width='14' height='6' fill='#f0b830'/><rect x='3' y='2' width='10' height='12' fill='#f0b830'/><rect x='2' y='3' width='12' height='10' fill='#f0b830'/><rect x='4' y='3' width='8' height='10' fill='#ffd860'/><rect x='3' y='4' width='10' height='8' fill='#ffd860'/><rect x='4' y='2' width='3' height='1' fill='#fff2b8'/><rect x='2' y='4' width='1' height='3' fill='#fff2b8'/><rect x='8' y='7' width='1' height='4' fill='#b07818'/><rect x='5' y='11' width='6' height='1' fill='#b07818'/><rect x='6' y='5' width='2' height='1' fill='#b07818'/><rect x='5' y='6' width='2' height='1' fill='#b07818'/><rect x='9' y='5' width='2' height='1' fill='#b07818'/><rect x='10' y='6' width='1' height='1' fill='#b07818'/><rect x='8' y='6' width='1' height='1' fill='#b07818'/></svg>"; // 島コインの絵（js/play/arcade.js の COIN_SVG と同じ。ガチャのドット絵のコイン）
// 遊ぶの「ミッション」タイルの中（テスト）：前のデイリーミッション（d820493 の js/play/market.js・css/style.css の .mk-ms）の見た目のまま、島コインの枚数を足す
const MS_CSS = `
.mk-ms { border: 2px solid var(--line); border-radius: 12px; padding: 8px 10px; margin: 0 0 10px; background: #fffdf7; }
.mk-ms h3 { margin: 0 0 6px; display: flex; align-items: center; gap: 6px; white-space: nowrap; }
.mk-ms h3 small { margin-left: auto; }
.mk-mrow { display: grid; grid-template-columns: auto minmax(0, 1fr) auto auto; gap: 8px; align-items: center; padding: 4px 0; border-top: 1px dashed var(--line); font-size: 14px; }
.mk-mrow.done .mk-mt { color: var(--sub); text-decoration: line-through; }
.mk-mrow.done .mk-mn { color: var(--C); font-weight: 800; }
.mk-mk { font-size: 11px; font-weight: 700; padding: 1px 7px; border-radius: var(--radius-pill); background: var(--chip); color: var(--chip-ink); white-space: nowrap; }
.mk-mt { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; min-width: 0; }
.mk-mn { font-size: 13px; color: var(--sub); white-space: nowrap; }
.mk-mc { display: inline-flex; align-items: center; gap: 3px; white-space: nowrap; color: var(--accent-ink); }
.mk-mc img { width: 16px; height: 16px; image-rendering: pixelated; }
.mk-note { margin: 6px 0 0; font-size: 12px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.mk-bal { display: inline-flex; align-items: center; gap: 4px; padding: 4px 12px; border-radius: var(--radius-pill); background: var(--accent-soft); white-space: nowrap; margin: 0 0 8px; }
.mk-bal img { width: 20px; height: 20px; image-rendering: pixelated; }
.mk-bal b { font-size: 18px; color: var(--accent-ink); }
.mk-bal small { font-size: 12px; color: var(--sub); }
`;
export async function renderMissions(el, { config, W, client, coinUrl = 'data:image/svg+xml,' + encodeURIComponent(MS_COIN_SVG) } = {}) {
  if (!document.getElementById('mk-ms-css')) { const s = document.createElement('style'); s.id = 'mk-ms-css'; s.textContent = MS_CSS; document.head.append(s); }
  const cl = client || el._coinClient || (el._coinClient = coinClient(config, W));
  if (!cl.S) { el.innerHTML = '<p class="muted">よみこみ中…</p>'; try { await cl.call(undefined); } catch (e) { el.innerHTML = `<p class="muted">${String(e.message || e).slice(0, 30)}</p>`; return; } }
  const S = cl.S, d = S.day, got = new Set(d.mis || []), ic = `<img src="${coinUrl}" alt="">`;
  const prog = (m) => Math.min(m.n, m.stat === 'treasure' ? (d.treasure ? 1 : 0) : Number(d[m.stat]) || (got.has(m.id) ? m.n : 0));
  const done = S.missions.filter((m) => got.has(m.id)).reduce((a, m) => a + m.coin, 0);
  el.innerHTML = `<div class="mk-bal">${ic}<b>${S.coin}</b><small>島コイン</small></div>` +
    `<div class="mk-ms"><h3><span>きょうのミッション</span><small class="muted">きょう +${done}</small></h3>` +
    S.missions.map((m) => `<div class="mk-mrow${got.has(m.id) ? ' done' : ''}"><span class="mk-mk">${m.coin >= 20 ? 'むずかしい' : 'かんたん'}</span><span class="mk-mt">${m.name}</span><span class="mk-mn">${prog(m)}/${m.n}</span><b class="mk-mc">${ic}${m.coin}</b></div>`).join('') +
    `<p class="muted mk-note">できたら すぐもらえる（きょう あと ${d.room} 枚）</p></div>`;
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
.cp-msg{margin-top:4px;text-align:center;font-weight:800;color:#c0186a;white-space:nowrap;min-height:20px}
`;

// host の中に重ねて開く。opts: { config, W（W.mode === 'demo' なら見本）, coinUrl（コインの絵）, onMedals(n)（メダルを足す） }
export function openCoinPanel(host, opts = {}) {
  const { config, W, coinUrl, onMedals } = opts;
  if (!document.getElementById('cp-css')) { const s = document.createElement('style'); s.id = 'cp-css'; s.textContent = CSS; document.head.append(s); }
  const el = document.createElement('div'); el.className = 'cp'; host.append(el);
  const cl = opts.client || coinClient(config, W), call = (body) => cl.call(body);
  let S = null, msg = '';
  const say = (t) => { msg = t; const m = el.querySelector('.cp-msg'); if (m) m.textContent = t; };
  const draw = () => {
    if (!S) { el.innerHTML = '<p class="cp-msg">よみこみ中…</p>'; return; }
    const d = S.day, got = new Set(d.mis || []), wk = d.work;
    const prog = (m) => Math.min(m.n, m.stat === 'treasure' ? (d.treasure ? 1 : 0) : Number(d[m.stat]) || (got.has(m.id) ? m.n : 0));
    el.innerHTML =
      `<div class="cp-head"><div class="cp-top"><img src="${coinUrl || ''}" alt=""><span>島コイン</span><b>${S.coin}</b><span>枚</span><button type="button" class="cp-x">とじる</button></div>` +
      `<div class="cp-room">きょう もらえるのは あと ${d.room} 枚</div><p class="cp-msg">${msg}</p></div>` + // 結果は上にとめて、どこを押しても見える
      '<h3>きょうのミッション</h3>' +
      S.missions.map((m) => `<div class="cp-row${got.has(m.id) ? ' done' : ''}"><span class="n">${m.name}</span><span class="s">${got.has(m.id) ? 'できた' : `${prog(m)}/${m.n}`}</span><span class="c">+${m.coin}</span></div>`).join('') +
      '<h3>お仕事（時給 ＋ 売れた数）</h3>' +
      Object.entries(S.jobs).map(([k, j]) => `<div class="cp-row"><span class="n">${j.name}</span><span class="s">時給 ${j.hour}・売れて +${j.sale}</span><button type="button" data-job="${k}" class="${wk && wk.job !== k ? 'off' : ''}">${wk && wk.job === k ? 'おわる' : '働く'}</button></div>`).join('') +
      '<h3>つかう</h3>' +
      `<div class="cp-row"><span class="n">ルーレット</span><span class="s">1 回 ${S.roulette.max} 枚まで・台で賭ける</span></div>` +
      `<div class="cp-row"><span class="n">メダル ${S.price.medal[1]} 枚</span><span class="c">${S.price.medal[0]}</span><button type="button" data-buy="medal">替える</button></div>` +
      `<div class="cp-row"><span class="n">お薬</span><span class="c">${S.price.medicine}</span><button type="button" data-buy="medicine">買う</button></div>` +
      `<div class="cp-row"><span class="n">着せ替えガチャ</span><span class="c">${S.price.gachaLook}</span><button type="button" data-buy="look">引く</button></div>` +
      `<div class="cp-row"><span class="n">インテリアガチャ</span><span class="c">${S.price.gachaRoom}</span><button type="button" data-buy="room">引く</button></div>`;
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
    if (what === 'medal') run({ t: 'medal' }, (r) => { if (onMedals) onMedals(r.medals); msg = `メダル ${r.medals} 枚に替えました`; });
    else if (what === 'medicine') run({ t: 'medicine' }, () => { msg = 'お薬を買いました'; });
    else run({ t: 'gacha', kind: what }, (r) => { msg = `${RANK[r.gacha.rank]}が出た！`; });
  };
  draw(); run(undefined);
  return { el, close: () => el.remove(), state: () => S };
}

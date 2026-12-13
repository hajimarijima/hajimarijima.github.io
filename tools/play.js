#!/usr/bin/env node
'use strict';
// 遊びのページ（play.html）と「自分の村人」の設定の記録を、受け口（Cloudflare の Worker・tools/webhook/worker.mjs の 5)）から取り出す口。
//   node tools/play.js pull [--days 3]  … data/inbox/play.json（.gitignore の inbox。公開しない）に置く
// 中身：{ at, settings: { 村人: { oreMode } }, days: { 日付: { 村人: { fish, chores, treasure, catches: [[魚, cm]] } } }, chores: { 日付: { wood, stone, berry, water, total } }, treasure: { 日付: { villager, at } } }
// 設定（鉱石の持ち方・誕生日）は sim.js が play.json を読んで村人に入れる（tools/oremode.js の applyPlaySettings）。
// 宝箱のいちばん乗りの年表とバッジ・釣った魚のランキングは、別の担当が play.json を読んで足す。
// 手紙（mail）と家の飾り（decor）も同じ口で受け取り、sim.js が tools/mail.js・tools/decor.js で data/mail.json・data/decor.json に入れる。
// 遊びに行った分（visits）も同じ口で受け取り、tools/visit.js が data/visits.json（来た人ノート）と郵便受けに入れる。
// env：DM_QUEUE_URL・DM_QUEUE_TOKEN（DM の入居と同じ受け口・同じ合言葉）
const fs = require('fs');
const path = require('path');

function queueEnv(env = process.env) {
  const url = String(env.DM_QUEUE_URL || '').trim().replace(/\/+$/, '');
  const token = String(env.DM_QUEUE_TOKEN || '').trim();
  if (!url || !token) return null;
  if (!/^https:\/\//.test(url) && !/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(url)) throw new Error('DM_QUEUE_URL は https:// の URL にしてください');
  return { url, token };
}
// 受け取った中身の形をととのえる（変な値は捨てる）
const KEY = /^[A-Za-z0-9_-]{1,40}$/, DATE = /^\d{4}-\d{2}-\d{2}$/;
const CLS = ['sword', 'knight', 'mage', 'bow', 'cleric', 'hex']; // js/jobs/data.js の JOB_KEYS と同じ
function clean(j) {
  const out = { settings: {}, days: {}, chores: {}, treasure: {} };
  // 設定：鉱石の持ち方（self / storage）と誕生日（MM-DD）。いつ変えたか（oreAt・birthdayAt・at）も持つ（sim の tools/oremode.js が、コメントと新しい方を使う）
  const ISO = (x) => (typeof x === 'string' && Number.isFinite(Date.parse(x)) ? new Date(Date.parse(x)).toISOString() : null);
  for (const [k, s] of Object.entries((j && j.settings) || {})) {
    if (!KEY.test(k) || !s) continue;
    const o = {};
    if (['self', 'storage'].includes(s.oreMode)) { o.oreMode = 'self'; // 倉庫（storage）はなくしたので、自分で持つ（self）にそろえる
      const t = ISO(s.oreAt) || ISO(s.at); if (t) o.oreAt = t; }
    if (typeof s.birthday === 'string' && /^(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(s.birthday)) { o.birthday = s.birthday; const t = ISO(s.birthdayAt) || ISO(s.at); if (t) o.birthdayAt = t; }
    if (typeof s.food === 'string' && require('../js/profile-fields.js').inChoices('food', s.food)) { o.food = s.food; const t = ISO(s.foodAt) || ISO(s.at); if (t) o.foodAt = t; } // 好きな食べ物
    if (typeof s.mbti === 'string' && /^[EI][NS][TF][JP]$/.test(s.mbti)) { o.mbti = s.mbti; const t = ISO(s.mbtiAt) || ISO(s.at); if (t) o.mbtiAt = t; } // MBTI
    if (['m', 'f', 's'].includes(s.gender)) { o.gender = s.gender; const t = ISO(s.genderAt) || ISO(s.at); if (t) o.genderAt = t; } // 性別（遊ぶの画面）
    if (s.look && typeof s.look === 'object' && !Array.isArray(s.look)) { const t = ISO(s.lookAt) || ISO(s.at); if (t) { o.look = s.look; o.lookAt = t; } } // 見た目を変えた所（値は tools/oremode.js が js/skingen.js の決まりで確かめる）
    if (CLS.includes(s.cls)) o.cls = s.cls; // 冒険のクラス
    if (Object.keys(o).length) out.settings[k] = o;
  }
  for (const [d, m] of Object.entries((j && j.days) || {})) {
    if (!DATE.test(d)) continue;
    out.days[d] = {};
    for (const [k, r] of Object.entries(m || {})) {
      if (!KEY.test(k) || !r) continue;
      out.days[d][k] = { fish: +r.fish || 0, chores: +r.chores || 0, treasure: !!r.treasure, catches: (Array.isArray(r.catches) ? r.catches : []).filter((c) => Array.isArray(c) && typeof c[0] === 'string').map(([it, cm]) => [it, +cm || 0]),
        // 工房（8)）：その日にもらった宝箱の数と激レア（抽選は受け口。持ち物に入れるのは tools/workshop.js）
        box: Math.max(0, Math.min(20, r.box | 0)), legend: (Array.isArray(r.legend) ? r.legend : []).filter((x) => typeof x === 'string' && /^[a-z_]{2,30}$/.test(x)).slice(0, 20),
        // 洞窟の探索（受け口の /play/explore）：探索した日だけ { f: 階 }。tools/cave.js が探索した人の数を数える
        ...(r.explore && Number.isInteger(r.explore.f) && r.explore.f >= 1 && r.explore.f <= 9 ? { explore: { f: r.explore.f } } : {}),
        // 野菜畑（受け口の /play/farm）：その日の操作 [{ id, t, plot, crop?, at }]。区画に当てるのは tools/garden.js（もう一度確かめる）
        ...(Array.isArray(r.farm) && r.farm.length ? { farm: r.farm.filter((o) => o && /^[A-Za-z0-9]{4,24}$/.test(String(o.id)) && ['till', 'sow', 'water', 'harvest'].includes(o.t) && /^[a-z0-9_]{1,12}$/.test(String(o.plot))).slice(0, 24).map((o) => ({ id: o.id, t: o.t, plot: o.plot, ...(o.t === 'sow' && /^[a-z]{2,20}$/.test(String(o.crop)) ? { crop: o.crop } : {}), at: typeof o.at === 'string' ? o.at : null })) } : {}) };
    }
  }
  for (const [d, c] of Object.entries((j && j.chores) || {})) if (DATE.test(d) && c) out.chores[d] = { wood: +c.wood || 0, stone: +c.stone || 0, berry: +c.berry || 0, water: +c.water || 0, total: +c.total || 0 };
  for (const [d, t] of Object.entries((j && j.treasure) || {})) if (DATE.test(d) && t && KEY.test(t.villager)) out.treasure[d] = { villager: t.villager, at: t.at || null };
  if (j && (j.mail || j.decor)) Object.assign(out, cleanHome(j));
  if (j && j.visits) out.visits = cleanVisits(j.visits);
  if (j && j.shop) out.shop = cleanShop(j.shop);
  if (j && j.donate) out.donate = cleanDonate(j.donate);
  return out;
}
// 博物館の寄贈（donate：{ 日付: { 村人: [{ id, item, at }] } }。受け口の /play/donate）。並べるか・早い者勝ちは tools/museum.js が決める
function cleanDonate(X) {
  const out = {}, ID = /^[A-Za-z0-9]{4,24}$/, IT = /^[a-z_0-9]{2,40}$/;
  for (const [d, m] of Object.entries(X || {})) {
    if (!DATE.test(d) || !m || typeof m !== 'object') continue;
    out[d] = {};
    for (const [k, list] of Object.entries(m)) {
      if (!KEY.test(k) || !Array.isArray(list)) continue;
      const ok = list.filter((x) => x && ID.test(String(x.id)) && IT.test(String(x.item)) && Number.isFinite(Date.parse(x.at))).slice(0, 10).map((x) => ({ id: x.id, item: x.item, at: new Date(Date.parse(x.at)).toISOString() }));
      if (ok.length) out[d][k] = ok;
    }
  }
  return out;
}
// 工房の列（shop：{ 日付: { 村人: [{ id, t, items | recipe | trade・times | got・tier, at }] } }。t: 'gain' は遊ぶで手に入れた物）。できるかどうかは tools/workshop.js が持ち物でもう一度確かめる
const GEAR_T = ['armor', 'wear', 'scrap', 'socket', 'unsocket', 'crush', 'reroll'];
const MK_T = ['mpost', 'mtake', 'mcancel']; // トレード（受け口の /play/trade）
const cleanMods = (m) => (Array.isArray(m) ? m.slice(0, 4).filter((x) => Array.isArray(x) && /^[a-z_]{2,20}$/.test(String(x[0])) && Number.isInteger(x[1])).map((x) => [x[0], x[1]]) : []);
function cleanStoneOp(x) {
  if (!x || typeof x !== 'object' || !/^[A-Za-z0-9]{4,24}$/.test(String(x.id))) return null;
  const o = { id: x.id, c: String(x.c || '').slice(0, 12), f: String(x.f || '').slice(0, 8), m: cleanMods(x.m) };
  if (Array.isArray(x.u) && /^u_[a-z]{2,16}$/.test(String(x.u[0])) && Number.isInteger(x.u[1])) o.u = [x.u[0], x.u[1]];
  return o;
}
function cleanShop(X) {
  const out = {}, ID = /^[A-Za-z0-9]{4,24}$/, IT = /^[a-z_0-9]{2,40}$/;
  for (const [d, m] of Object.entries(X || {})) {
    if (!DATE.test(d)) continue;
    out[d] = {};
    for (const [k, list] of Object.entries(m || {})) {
      if (!KEY.test(k) || !Array.isArray(list)) continue;
      out[d][k] = list.filter((x) => x && ID.test(String(x.id)) && ['send', 'craft', 'trade', 'open', 'gain', 'sell', ...GEAR_T, ...MK_T].includes(x.t)).slice(0, 160).map((x) => {
        const o = { id: x.id, t: x.t, at: typeof x.at === 'string' ? x.at : null };
        // 防具とストーン（形だけそろえる。正しいかは tools/workshop.js が js/workshop.js の決まりでもう一度確かめる）
        const s = (v) => (typeof v === 'string' ? v.slice(0, 40) : ''), n = (v) => (Number.isInteger(v) ? v : -1);
        if (x.t === 'armor') { o.part = s(x.part); o.mat = s(x.mat); o.holes = n(x.holes); o.aid = s(x.aid); }
        if (x.t === 'wear' || x.t === 'scrap') o.armor = s(x.armor);
        if (x.t === 'socket' || x.t === 'unsocket') { o.armor = s(x.armor); o.hole = n(x.hole); if (x.t === 'socket') o.stone = s(x.stone); }
        if (x.t === 'crush') o.stone = s(x.stone);
        if (x.t === 'reroll') { o.stone = s(x.stone); if (x.lock) o.lock = s(x.lock); o.mods = cleanMods(x.mods); }
        if (x.t === 'gain' && Array.isArray(x.stones)) o.stones = x.stones.slice(0, 4).map(cleanStoneOp).filter(Boolean);
        if (x.t === 'open' && x.stone) o.stone = cleanStoneOp(x.stone);
        if (x.t === 'gain') o.src = ['fish', 'treasure', 'chore', 'cave', 'farm'].includes(x.src) ? x.src : null;
        if (x.t === 'send' || x.t === 'gain' || x.t === 'sell') o.items = (Array.isArray(x.items) ? x.items : []).filter((e) => Array.isArray(e) && IT.test(String(e[0])) && Number.isInteger(e[1])).slice(0, 12).map((e) => [e[0], e[1]]);
        if (MK_T.includes(x.t)) { // トレード（形だけそろえる。正しいかは js/workshop.js と tools/market.js がもう一度確かめる）
          const L = (l) => (Array.isArray(l) ? l.filter((e) => Array.isArray(e) && IT.test(String(e[0])) && Number.isInteger(e[1])).slice(0, 6).map((e) => [e[0], e[1]]) : []);
          o.pid = ID.test(String(x.pid)) ? x.pid : '';
          if (x.t === 'mpost') { o.give = L(x.give); o.want = L(x.want); o.to = KEY.test(String(x.to)) ? x.to : null; }
          if (x.t === 'mtake') o.pay = L(x.pay);
        }
        if (x.t === 'craft') o.recipe =IT.test(String(x.recipe)) ? x.recipe : '';
        if (x.t === 'trade') {
          o.trade = IT.test(String(x.trade)) ? x.trade : ''; o.times = Number.isInteger(x.times) ? x.times : 1;
          // 「どれでも」で出す物（{ 物: 数 }）。中身が正しいかは js/workshop.js がもう一度確かめる
          if (x.pick && typeof x.pick === 'object' && !Array.isArray(x.pick)) { const p = Object.entries(x.pick).filter(([k, m]) => IT.test(k) && Number.isInteger(m)).slice(0, 30); if (p.length) o.pick = Object.fromEntries(p); }
        }
        if (x.t === 'open') { o.got = Array.isArray(x.got) && IT.test(String(x.got[0])) && Number.isInteger(x.got[1]) ? [x.got[0], x.got[1]] : null; o.tier = typeof x.tier === 'string' ? x.tier.slice(0, 20) : null; }
        return o;
      });
    }
  }
  return out;
}
// 遊びに行った分（visits：{ 日付: { 村人: [{ id, to, at, note? }] } }）。行けるかどうかは sim の tools/visit.js がもう一度確かめる
function cleanVisits(V) {
  const out = {}, ID = /^[A-Za-z0-9]{4,24}$/;
  for (const [d, m] of Object.entries(V || {})) {
    if (!DATE.test(d)) continue;
    out[d] = {};
    for (const [k, list] of Object.entries(m || {})) {
      if (!KEY.test(k) || !Array.isArray(list)) continue;
      out[d][k] = list.filter((x) => x && ID.test(String(x.id)) && KEY.test(String(x.to))).slice(0, 10)
        .map((x) => ({ id: x.id, to: x.to, at: x.at || null, ...(Number.isInteger(x.note) && x.note >= 0 && x.note < 20 ? { note: x.note } : {}) }));
    }
  }
  return out;
}
// 手紙（mail：{ 日付: { 村人: [{ id, to, text, gift, at }] } }）と家の飾り（decor：{ 村人: { out, in, at } }）。本文と並べ方は sim の tools/mail.js・tools/decor.js がもう一度確かめる
function cleanHome(j) {
  const out = { mail: {}, decor: {} }, ID = /^[A-Za-z0-9]{4,24}$/, IT = /^[a-z_]{2,30}$/;
  for (const [d, m] of Object.entries(j.mail || {})) {
    if (!DATE.test(d)) continue;
    out.mail[d] = {};
    for (const [k, list] of Object.entries(m || {})) {
      if (!KEY.test(k) || !Array.isArray(list)) continue;
      out.mail[d][k] = list.filter((L) => L && ID.test(String(L.id)) && KEY.test(String(L.to)) && typeof L.text === 'string').slice(0, 10)
        .map((L) => ({ id: L.id, to: L.to, text: L.text.slice(0, 200), gift: IT.test(String(L.gift || '')) ? L.gift : null, at: L.at || null }));
    }
  }
  const lay = (x) => (Array.isArray(x) ? x.filter((e) => Array.isArray(e) && IT.test(String(e[0])) && [1, 2, 3].every((i) => Number.isInteger(e[i]))).slice(0, 40).map((e) => e.slice(0, 4)) : []);
  for (const [k, x] of Object.entries(j.decor || {})) if (KEY.test(k) && x) out.decor[k] = { out: lay(x.out), in: lay(x.in), at: typeof x.at === 'string' ? x.at : null };
  // 手紙のきまりへの同意（村人ごとの版と日時）と、通報の数（手紙ごと）
  if (j.terms) { out.terms = {}; for (const [k, x] of Object.entries(j.terms)) if (KEY.test(k) && x && Number.isInteger(x.version)) out.terms[k] = { version: x.version, at: typeof x.at === 'string' ? x.at : null }; }
  if (j.reports) { out.reports = {}; for (const [id, n] of Object.entries(j.reports)) if (/^[A-Za-z0-9_-]{1,40}$/.test(id) && Number.isInteger(n) && n > 0) out.reports[id] = n; }
  return out;
}
async function pull({ env = process.env, fetchFn = globalThis.fetch, days = 3 } = {}) {
  const q = queueEnv(env);
  if (!q) return null;
  const r = await fetchFn(`${q.url}/play/pull?days=${Math.max(1, Math.min(8, days | 0))}`, { headers: { Authorization: 'Bearer ' + q.token, 'User-Agent': 'town-play' } });
  if (!r.ok) throw new Error('受け口から遊びの記録を読めませんでした（' + r.status + '）');
  return clean(await r.json());
}

module.exports = { pull, clean, queueEnv };

if (require.main === module) {
  const DATA = process.env.TOWN_DATA || path.join(__dirname, '..', 'data');
  const cmd = process.argv[2];
  const i = process.argv.indexOf('--days');
  (async () => {
    if (cmd !== 'pull') { console.error('使い方: node tools/play.js pull [--days 3]'); process.exit(2); }
    if (!queueEnv()) { console.log('DM_QUEUE_URL / DM_QUEUE_TOKEN がないので、遊びの記録は読みません'); return; }
    const j = await pull({ days: i > 0 ? Number(process.argv[i + 1]) : 3 });
    const inbox = path.join(DATA, 'inbox');
    fs.mkdirSync(inbox, { recursive: true });
    fs.writeFileSync(path.join(inbox, 'play.json'), JSON.stringify({ at: new Date().toISOString(), ...j }) + '\n');
    console.log(`遊びの記録：設定 ${Object.keys(j.settings).length} 人・${Object.keys(j.days).length} 日分`);
  })().catch((e) => { console.error(String(e && e.message || e)); process.exit(1); });
}

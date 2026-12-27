// はじまり島：インスタのコメントがついたら、すぐ GitHub Actions の join を動かす受け口（Cloudflare Workers・無料）。
// 中身の説明と、置き方の手順は docs/すぐ反映する手順.md。
//
// すること（コメントの中身や名前はどこにも書かない・残さない）
//   1) Meta の Webhook（comments / live_comments）を受けて、本物か確かめ（X-Hub-Signature-256）、GitHub に「join を動かして」と頼む
//   2) POLL_EVERY_MIN 分ごと（既定 60 分。Cron の中で数える）：フォロワー数を読んで KV に置く。GH_DISPATCH_TOKEN があれば、投稿のコメントの数も見て、増えていたら 1) と同じく頼む
//   3) GET /stats：KV のフォロワー数を {"followers": 123, "at": "…"} で返す（サイト https://hajimarijima.github.io だけ読める・60 秒キャッシュ）
//   インスタの API は 2) で 1 時間に 1 回（コメントの数も見る時は 1 回で両方読む）。インスタに機械的な動きと見られないよう、見回りは少なくしてある（2026-12-04）
//
// Worker に入れる Secrets（値は持ち主が Cloudflare の画面で入れる。このファイルには書かない）
//   META_VERIFY_TOKEN   Meta の Webhook の「認証トークン（Verify Token）」に入れたのと同じ、自分で決めた合言葉
//   META_APP_SECRET     Meta のアプリの「app secret」（署名の確かめに使う）
//   IG_APP_SECRET       （任意）インスタのログインのアプリの「Instagram app secret」。どちらで署名されても通す
//   GH_DISPATCH_TOKEN   GitHub の fine-grained token（このリポジトリだけ・Contents: Read and write）
//   IG_TOKEN / IG_USER_ID（任意）2)・3) を使う時だけ。GitHub の Secrets と同じ値
// Bindings（任意）
//   TOWN_KV             KV。あると、続けて来たコメントで何度も頼まない（DEBOUNCE_SECONDS 秒に 1 回）。2)・3) には必須
// Variables（任意・ふつうは入れなくてよい）
//   GITHUB_REPO         既定 "hajimarijima/hajimarijima.github.io"
//   SITE_ORIGIN         /stats を読めるサイト。既定 "https://hajimarijima.github.io"
//   DEBOUNCE_SECONDS    既定 30
//   POLL_POSTS          2) で見る最近の投稿の数。既定 10
//   POLL_COMMENTS       "off" にすると 2) でコメントの数は見ない（フォロワー数だけ）
//   POLL_EVERY_MIN      2) の間隔（分）。既定 60・30 より短くはしない
//   DM_OWN_USERNAME     町のインスタのユーザー名（取りこぼし拾いで自分の返事を見分ける）。既定は前のアカウントの名前なので、新しいアカウントでは入れる
//
// 4) DM で入居（サイトの data/config.json の dm.enabled が true の時だけ。docs/DMで入居する手順.md）
//   ・Meta の messages の Webhook：入居の言葉（dm.words）が書いてある DM だけ、User Profile API で username と
//     is_user_follow_business を引いて KV（TOWN_KV）に積み（23 時間で消える）、GitHub に ig-dm を頼む（中身は送らない）
//   ・GET /dm/queue（Authorization: Bearer DM_QUEUE_TOKEN）：積んである DM を join.yml（tools/dm.js pull）に渡す
//   ・POST /dm/done（同じ合言葉）：join.yml が作った返事を Send API で送り、KV から消す
//   ・入居の言葉のない DM には「住みたい」と送ってねと案内する（1 人 1 回・住んでいる人には送らない・返事と同じ順番待ちと上限。下の 4.8)。config の dm.guide: false で止まる）
//   Secrets：DM_QUEUE_TOKEN（自分で決めた長い合言葉。GitHub の Secrets にも同じ値）・IG_TOKEN（instagram_business_manage_messages の入ったもの）
//   Variables（任意）：DM_SEND_ID（送る時の /{id}/messages。既定 "me"）・DM_CONFIG_URL（既定 SITE_ORIGIN + "/data/config.json"）
//
// 5) 自分の村人（DM の返事に入れる専用のリンク ?me=印）と、遊びのページ（play.html）の記録。下の「5)」と docs/遊びとログインの手順.md
//   STORE_MODE（任意）：'kv' | 'dual' | 'd1kv'（既定）| 'd1'。KV と D1 のどちらに読み書きするか（下の storeMode）
//   Bindings：TOWN_KV（必須）・PLAY_DB（D1 town-play。あれば遊びの記録はこちらに書く。下の「書き込みの枠」）。Variables（任意）：ME_LINKS（"off" で専用のリンクを入れない）・OG_PAGES（"10" で、専用のリンクをリンクの絵がちがう入口 i/0〜9.html からランダムに）
//
// 6) 手紙と家の飾り（5) と同じ印で。1 日に送れる手紙の数はここで数える）。下の「6)」
// 7) 誰かの家に遊びに行く（5) と同じ印で。1 日に行ける回数はここで数える）。下の「7)」
// 8) 工房（チェストへ送る・道具を作る・交換所・宝箱。5) と同じ印で。確かめと抽選はここ、持ち物を動かすのは毎日の更新）。下の「8)」

const DEFAULT_REPO = 'hajimarijima/hajimarijima.github.io';
const DEFAULT_SITE = 'https://hajimarijima.github.io';
const STATS_REWRITE = 6 * 3600e3; // フォロワー数が同じでも、6 時間に 1 回は時刻を書き直す（KV の書きこみは 1 日 1000 回まで）
const STATS_MIN_GAP = 10 * 60e3; // 数が変わっても、前に書いてから 10 分たつまでは書かない（2 分ごとの見回りで毎回書かないため）
const enc = new TextEncoder();

// ---------- 署名 ----------
async function hmacHex(secret, body) {
  const key = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const sig = new Uint8Array(await crypto.subtle.sign('HMAC', key, body));
  return [...sig].map((b) => b.toString(16).padStart(2, '0')).join('');
}
function sameText(a, b) { // 時間で中身がばれない比べ方
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}
export async function verifySignature(header, body, secrets) {
  const m = /^sha256=([0-9a-f]{64})$/i.exec(String(header || '').trim());
  if (!m) return false;
  const want = m[1].toLowerCase();
  for (const s of secrets.filter(Boolean)) if (sameText(await hmacHex(s, body), want)) return true;
  return false;
}

// ---------- 中身：コメントがついた投稿の ID だけ取り出す ----------
// インスタのログイン： entry[].field / entry[].value。Facebook のログイン： entry[].changes[].field / value
export function commentMedia(payload) {
  const out = new Set();
  const list = Array.isArray(payload) ? payload : [payload];
  for (const p of list) {
    if (!p || p.object !== 'instagram') continue;
    for (const e of p.entry || []) {
      const ch = Array.isArray(e.changes) ? e.changes : e.field ? [{ field: e.field, value: e.value }] : [];
      for (const c of ch) {
        if (c.field !== 'comments' && c.field !== 'live_comments') continue;
        const id = c.value && c.value.media && String(c.value.media.id || '');
        out.add(/^\d{1,30}$/.test(id) ? id : '');
      }
    }
  }
  return [...out];
}

// ---------- GitHub に頼む ----------
async function dispatch(env, media, why, type = 'ig-comment') {
  const repo = env.GITHUB_REPO || DEFAULT_REPO;
  const client_payload = type === 'ig-comment' ? { media: media.filter(Boolean).slice(0, 20).join(','), why } : { why }; // DM は中身を送らない（KV から読む）
  const r = await fetch(`https://api.github.com/repos/${repo}/dispatches`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${env.GH_DISPATCH_TOKEN}`,
      Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
      'User-Agent': 'town-webhook',
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ event_type: type, client_payload }),
  });
  if (r.status !== 204) console.log('GitHub に頼めませんでした', r.status, (await r.text()).slice(0, 200));
  else console.log('join を動かしました', why);
}

// 続けて来たら、DEBOUNCE_SECONDS 秒に 1 回だけ頼む（KV がない時は毎回頼む。Actions の順番待ちが 1 つにまとめる）
async function dispatchSoon(env, media, why) {
  const kv = await kvOf(env);
  const wait = Math.max(0, Number(env.DEBOUNCE_SECONDS || 30)) * 1000;
  if (kv && wait) {
    try {
      const last = Number(await kv.get('lastDispatch')) || 0;
      if (Date.now() - last < wait) { console.log('さっき頼んだばかりなので待つ'); return; }
      await kv.put('lastDispatch', String(Date.now()), { expirationTtl: 3600 });
    } catch (e) { console.log('KV を使えませんでした（そのまま頼む）'); }
  }
  await dispatch(env, media, why);
}

// ---------- 2) 2 分ごとに、コメントの数だけ見る（Webhook が届かない時の代わり） ----------
// 冒険の「いいね応援」に使う数：新しい投稿 1 件（latest）と、新しい 10 件の合計（sum10）。いいねを隠している投稿は数えない（1 件も読めなければ null）
export function likeNums(list) {
  const a = (list || []).slice(0, 10).map((m) => (Number.isInteger(m && m.like_count) && m.like_count >= 0 ? m.like_count : null)), ok = a.filter((x) => x != null);
  return ok.length ? { latest: a[0] || 0, sum10: ok.reduce((x, y) => x + y, 0) } : null;
}
// 決めた投稿（config.adventure.like.post）の短い番号：番号だけでも、投稿の URL（/p/〇〇/・/reel/〇〇/）でもよい。空・変な値は ''
export function likeCode(s) {
  const t = String(s || '').trim(), m = /\/(?:p|reel|reels|tv)\/([A-Za-z0-9_-]{5,40})/.exec(t);
  return m ? m[1] : /^[A-Za-z0-9_-]{5,40}$/.test(t) ? t : '';
}
const LIKE_OLD = 24 * 3600e3; // これより古い数は使わない（+0%）
// インスタを読む：フォロワー数と（要る時）最近の投稿のコメントの数。できれば 1 回で（だめなら分けて読む）
async function readInsta(env, withMedia, code = '') {
  const api = /^IG/.test(env.IG_TOKEN) ? 'https://graph.instagram.com/v21.0' : 'https://graph.facebook.com/v21.0';
  const id = encodeURIComponent(env.IG_USER_ID), tok = encodeURIComponent(env.IG_TOKEN);
  const n = Math.min(50, Math.max(1, Number(env.POLL_POSTS || 10)));
  const toMap = (list) => { const o = {}; for (const m of list || []) o[String(m.id)] = Number(m.comments_count) || 0; return o; };
  if (withMedia || code) { // いいねの数（like_count）も同じ 1 回で読む（呼び出しは増えない）。読めない時は分けて読む方へ（いいねはなし＝冒険の応援は前の数のまま・古くなれば +0%）
    const r = await fetch(`${api}/${id}?fields=followers_count,media.limit(${n}){id,comments_count,like_count${code ? ',shortcode' : ''}}&access_token=${tok}`);
    if (r.ok) { const j = await r.json(), list = j.media && j.media.data; return { followers: j.followers_count, media: toMap(list), likes: likeNums(list), list: list || [] }; }
  }
  const r = await fetch(`${api}/${id}?fields=followers_count&access_token=${tok}`);
  if (!r.ok) { console.log('インスタを読めませんでした', r.status); return null; }
  const out = { followers: (await r.json()).followers_count, media: null };
  if (withMedia) {
    const m = await fetch(`${api}/${id}/media?fields=id,comments_count&limit=${n}&access_token=${tok}`);
    if (m.ok) out.media = toMap((await m.json()).data);
  }
  return out;
}

// 決めた投稿 1 件のいいね：いつもの 10 件に入っていればその数（呼び出しは増えない）。外れた時だけ 1 回多く読む（1 時間に 1 回まで）。投稿の id は前に見つけた物を使い、まだ知らない時は最近の 50 件から探す
async function readPostLikes(env, got, code, id0, nowMs) {
  const pick = (m) => (m && Number.isInteger(m.like_count) && m.like_count >= 0 ? { code, postId: String(m.id), post: m.like_count, postAt: new Date(nowMs).toISOString() } : null);
  const hit = (got.list || []).find((m) => m && m.shortcode === code); if (hit) return pick(hit);
  if (!got.list || new Date(nowMs).getUTCMinutes() >= 30) return null;
  const api = /^IG/.test(env.IG_TOKEN) ? 'https://graph.instagram.com/v21.0' : 'https://graph.facebook.com/v21.0', tok = encodeURIComponent(env.IG_TOKEN);
  try {
    const r = await fetch(id0 ? `${api}/${encodeURIComponent(id0)}?fields=id,like_count&access_token=${tok}` : `${api}/${encodeURIComponent(env.IG_USER_ID)}/media?fields=id,shortcode,like_count&limit=50&access_token=${tok}`);
    if (!r.ok) return null; const j = await r.json();
    return pick(id0 ? { ...j, id: id0 } : (j.data || []).find((m) => m && m.shortcode === code));
  } catch (e) { return null; }
}

// 2) の間隔（分）。cron の時刻（分）がこれで割り切れる時だけ読む
export const pollEveryMin = (env) => Math.min(1440, Math.max(30, Math.floor(Number(env && env.POLL_EVERY_MIN) || 60)));
async function poll(env, nowMs = Date.now()) {
  if (!env.IG_TOKEN || !env.IG_USER_ID || !(env.TOWN_KV || env.PLAY_DB)) return;
  const kv = await kvOf(env, nowMs);
  const withMedia = !!env.GH_DISPATCH_TOKEN && env.POLL_COMMENTS !== 'off';
  const LC = ((await siteConfig(env, nowMs).catch(() => ({}))).adventure || {}).like || {}, code = likeCode(LC.post);
  const got = await readInsta(env, withMedia, code);
  if (!got) return;
  // フォロワー数（変わって 10 分以上たった時か、6 時間たった時だけ KV に書く）
  if (typeof got.followers === 'number') {
    let st = null;
    try { st = JSON.parse((await kv.get('stats')) || 'null'); } catch (e) { st = null; }
    const age = st ? nowMs - Date.parse(st.at || 0) : Infinity;
    // いいね（likes）は、フォロワー数を書く時にいっしょに入れる。いいねだけで書くのは、今の数え方（config.adventure.like.src）の 100 の位が変わった時だけ（書く回数を増やさない）
    const L0 = (st && st.likes) || null, P0 = code && L0 && L0.code === code ? { code, postId: L0.postId, post: L0.post, postAt: L0.postAt } : null;
    const P = code ? (await readPostLikes(env, got, code, P0 && P0.postId, nowMs)) || P0 : null; // 読めない時は前の数（24 時間で使わなくなる）
    const B = got.likes ? { ...got.likes, at: new Date(nowMs).toISOString() } : L0 && L0.at ? { latest: L0.latest, sum10: L0.sum10, at: L0.at } : null, L1 = B || P ? { ...B, ...P } : null;
    const src = ['latest', 'sum10'].includes(LC.src) ? LC.src : 'post', h = (x) => (x && x[src] != null ? (src === 'post' ? x.code : '') + ':' + Math.min(10, Math.floor(x[src] / 100)) : '');
    if (!st || !(age < STATS_REWRITE) || ((st.followers !== got.followers || h(L0) !== h(L1)) && !(age < STATS_MIN_GAP))) {
      await kv.put('stats', JSON.stringify({ followers: got.followers, at: new Date(nowMs).toISOString(), ...(L1 ? { likes: L1 } : {}) }));
    }
  }
  if (!withMedia || !got.media) return;
  const now = got.media;
  let before = null;
  try { before = JSON.parse((await kv.get('counts')) || 'null'); } catch (e) { before = null; }
  const changed = before ? Object.keys(now).filter((id) => before[id] !== undefined ? before[id] !== now[id] : now[id] > 0) : [];
  if (JSON.stringify(before) !== JSON.stringify(now)) await kv.put('counts', JSON.stringify(now));
  if (changed.length) await dispatchSoon(env, changed, 'poll');
}

// ---------- 3) GET /stats：サイトがフォロワー数を読む ----------
async function stats(env) {
  const headers = {
    'Content-Type': 'application/json; charset=utf-8',
    'Access-Control-Allow-Origin': env.SITE_ORIGIN || DEFAULT_SITE, // このサイトのページからだけ読める
    Vary: 'Origin',
    'Cache-Control': 'public, max-age=60',
  };
  let st = null;
  try { const kv = await kvOf(env); st = kv ? JSON.parse((await kv.get('stats')) || 'null') : null; } catch (e) { st = null; }
  if (!st || typeof st.followers !== 'number') return new Response('{}', { status: 404, headers });
  const like = st.likes && Number.isInteger(st.likes.post) ? st.likes.post : null; // 冒険の「いいね応援」に数える投稿のいいね（まだなら null）
  return new Response(JSON.stringify({ followers: st.followers, at: st.at, like }), { status: 200, headers });
}

// ---------- 4) DM で入居 ----------
const DM_TTL = 23 * 3600; // KV に置く長さ（秒）。Meta の 24 時間ルール（相手が送ってから 24 時間だけ返事できる）より少し短く
const DM_WORDS = ['住みたい', 'すみたい', '入居', '入村'];
const DM_MAX_TEXT = 500;
const nfkc = (s) => String(s || '').normalize('NFKC').trim();
const igApi = (env) => (/^IG/.test(env.IG_TOKEN || '') ? 'https://graph.instagram.com/v21.0' : 'https://graph.facebook.com/v21.0');
async function sha256Hex(s) { return [...new Uint8Array(await crypto.subtle.digest('SHA-256', enc.encode(s)))].map((b) => b.toString(16).padStart(2, '0')).join(''); }

// DM の Webhook から、人が送ってきた文の DM だけ取り出す（自分が送った物・消された物・文のない物は見ない）
//   entry[].messaging[]（ふつうの形）と entry[].changes[] の field "messages"（Meta の画面の「テスト送信」の形）の両方を読む
export function dmMessages(payload) {
  const out = [];
  for (const p of Array.isArray(payload) ? payload : [payload]) {
    if (!p || p.object !== 'instagram') continue;
    for (const e of p.entry || []) {
      const own = String(e.id || '');
      const list = [...(Array.isArray(e.messaging) ? e.messaging : []), ...(Array.isArray(e.changes) ? e.changes : []).filter((c) => c && c.field === 'messages' && c.value).map((c) => c.value)];
      for (const m of list) {
        const sid = String((m && m.sender && m.sender.id) || ''), msg = m && m.message;
        if (!/^\d{1,30}$/.test(sid) || sid === own || !msg || msg.is_echo || msg.is_deleted || msg.is_unsupported) continue;
        if (typeof msg.text !== 'string' || !msg.text.trim() || !msg.mid) continue;
        const ts = Number(m.timestamp);
        out.push({ mid: String(msg.mid).slice(0, 300), igsid: sid, text: msg.text.slice(0, DM_MAX_TEXT), at: new Date(ts > 0 ? ts : Date.now()).toISOString() });
      }
    }
  }
  return out;
}
// 住んでいる人がプロフィールを書き直す DM（「性別 女の子」「ひとこと よろしく」「趣味 釣り」「色 水色」「誕生日 12/11」「MBTI ENFP」「好きな食べ物 りんご」）。
// 名札で始まる DM だけ（どの村人かは join.js の tools/dm.js が決める。住んでいない人の DM は消すだけ）
//   名札なしでも「女の子」「男の子です」（性別の言葉だけ。tools/gender.js の strict と同じ）と「INFP」（MBTI だけ）は積む
const DM_PROFILE_RE = /^\s*(性別|せいべつ|ひとこと|一言|自己紹介|趣味|しゅみ|好きな色|すきな色|色|いろ|カラー|誕生日|たんじょうび|mbti|好きな食べ物|好物)/i;
const DM_GENDER_ONLY = /^\s*(?:(?:私|わたし|僕|ぼく|俺|おれ)は)?\s*(女の子|女のこ|おんなのこ|女性|女子|女|♀|男の子|男のこ|おとこのこ|男性|男子|男|♂)\s*(です|だよ|でーす)?[!！。]*\s*$/;
const DM_MBTI_ONLY = /^\s*[EI][NS][TF][JP](?:-?[AT])?\s*$/i;
export const dmProfileHit = (text) => { const t = nfkc(text); return DM_PROFILE_RE.test(t) || DM_GENDER_ONLY.test(t) || DM_MBTI_ONLY.test(t); };
// 「住みてえ」「すみてぇ」「住みたぁい」「住みたーい」「スミタイ」など言い方のちがいも入居の言葉として読む（tools/dm.js の DM_JOIN_LOOSE と同じ）。
// 「住みたくない」「住めない」「入居しない」などは読まない（tools/dm.js の NOT_DM_JOIN と同じ）
export const DM_JOIN_LOOSE = /[住すス]\s*[みミ]\s*(?:[たタ]\s*[ぁあァアー〜~]*\s*[いぃイィ]|[てテ]\s*[ぇえェエー〜~])/;
const DM_NOT_JOIN = /(住|す)みたくない|(住|す)めない|入居(し|でき)ない|入居しません|入村(し|でき)ない|入村しません/;
export const dmWordHit = (text, words) => { const t = nfkc(text); if (DM_NOT_JOIN.test(t)) return false; return DM_JOIN_LOOSE.test(t) || (words && words.length ? words : DM_WORDS).some((w) => nfkc(w) && t.includes(nfkc(w))); };

// サイトの data/config.json の dm（enabled・words）。5 分おぼえておく。読めない時は「積んでおく」（入居するかは join.js が config で決め直す）
let dmCfg = { at: 0, v: null };
export function _resetDmConfig() { dmCfg = { at: 0, v: null }; }
async function dmConfig(env, nowMs = Date.now()) {
  if (dmCfg.v && nowMs - dmCfg.at < 5 * 60e3) return dmCfg.v;
  const url = env.DM_CONFIG_URL || (env.SITE_ORIGIN || DEFAULT_SITE).replace(/\/+$/, '') + '/data/config.json';
  try {
    const r = await fetch(url, { cf: { cacheTtl: 300 } });
    if (r.ok) {
      const j = (await r.json()) || {}, d = j.dm || {};
      // account：町のアカウントのユーザー名（config.json の account の 1 か所。@ は外す）
      // guide：入居の言葉のない DM に「住みたいと送ってね」と案内する（4.8)）。config の dm.guide を false にすると止まる
      dmCfg = { at: nowMs, v: { enabled: d.enabled === true, words: Array.isArray(d.words) && d.words.length ? d.words.map(String) : DM_WORDS, account: String(j.account || '').trim().replace(/^@+/, ''), guide: d.guide !== false } };
      return dmCfg.v;
    }
    console.log('DM：config を読めませんでした', r.status);
  } catch (e) { console.log('DM：config を読めませんでした'); }
  return dmCfg.v || { enabled: true, words: DM_WORDS, guide: false }; // config が読めない時は案内しない
}

// 送り主の username と、町のアカウントをフォローしているか（User Profile API）。読めない時は null
async function igProfile(env, igsid) {
  try {
    const r = await fetch(`${igApi(env)}/${encodeURIComponent(igsid)}?fields=username,name,is_user_follow_business`, { headers: { Authorization: `Bearer ${env.IG_TOKEN}` } });
    if (!r.ok) { console.log('DM：送り主のプロフィールを読めませんでした', r.status); return null; }
    return await r.json();
  } catch (e) { console.log('DM：送り主のプロフィールを読めませんでした'); return null; }
}

// Send API で DM を返す（相手が送ってから 24 時間の中だけ）
async function sendDm(env, igsid, text) {
  const r = await fetch(`${igApi(env)}/${encodeURIComponent(env.DM_SEND_ID || 'me')}/messages`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${env.IG_TOKEN}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ recipient: { id: igsid }, message: { text: String(text).slice(0, 1000) } }),
  });
  if (!r.ok) console.log('DM：返事を送れませんでした', r.status);
  return r.ok;
}

// Webhook で来た DM を KV に積み、join を動かす。積んだ数を返す
async function handleDm(env, msgs) {
  if (!(env.TOWN_KV || env.PLAY_DB) || !env.IG_TOKEN) { console.log('DM：TOWN_KV（か PLAY_DB）か IG_TOKEN がないので受けられません'); return 0; }
  const kv = await kvOf(env);
  const cfg = await dmConfig(env);
  if (!cfg.enabled) return 0;
  let queued = 0;
  const others = new Map(); // 入居の言葉もプロフィールの書き直しもない DM（1 人 1 つ。いちばん新しい物）→ 4.8) の案内
  for (const m of msgs) {
    if (!dmWordHit(m.text, cfg.words) && !dmProfileHit(m.text)) { others.set(m.igsid, m); continue; } // ふつうの話の DM は積まない（住んでいる人のプロフィールの書き直しは積む）
    const key = 'dmq:' + (await sha256Hex(m.mid)).slice(0, 32);
    if (await kv.get(key)) continue; // Meta の送り直し
    const prof = await igProfile(env, m.igsid);
    const item = {
      igsid: m.igsid,
      username: prof && typeof prof.username === 'string' ? prof.username.slice(0, 60) : typeof m.username === 'string' && m.username ? m.username.slice(0, 60) : null,
      follows: prof && typeof prof.is_user_follow_business === 'boolean' ? prof.is_user_follow_business : null,
      text: m.text, at: m.at,
    };
    await kv.put(key, JSON.stringify(item), { expirationTtl: DM_TTL });
    queued++;
  }
  if (queued) console.log('DM：積みました', queued);
  if (queued && env.GH_DISPATCH_TOKEN) await dispatch(env, [], 'dm', 'ig-dm'); // 間をあけずに頼む（積んであるので、まとめて読まれても困らない）
  if (cfg.guide && env.PLAY_DB && others.size) {
    let g = 0;
    for (const m of others.values()) { try { if (await dmGuide(env, m)) g++; } catch (e) { console.log('DM：案内を順番待ちに入れられませんでした', String(e && e.message || e).slice(0, 200)); } }
    if (g) console.log('DM：入居の案内を順番待ちに入れました', g);
  }
  return queued;
}

// ---------- 4.5) 取りこぼした「住みたい」の DM を拾う（cron で 10 分に 1 回） ----------
// Webhook は届いたのに KV に書けなかった時（無料の KV の書き込みは 1 日 1000 回。使い切ると put が失敗し、DM は消えていた）や、
// Webhook が届かなかった時の代わり。Conversations API で最近の会話を読み、町のアカウントがまだ返事していない入居の言葉の DM を
// handleDm に渡す（同じ DM が dmq: に積んであれば積まない。返事をすると、そのあとは会話の最後が町のアカウントになるので拾わない）
//   拾う DM：作られて 15 分たった（Webhook で積んだ物の返事が先に済むように）・23 時間以内・DM_SWEEP_SINCE（ISO の時刻。任意）よりあと
//   DM_RECOVER（任意。"name1,name2"）：その人の DM は DM_SWEEP_SINCE より前でも拾う（取りこぼした人を 1 人ずつ戻す時）
//   DM_SWEEP_REPORT が "on" の時だけ：返事のない入居の DM の送り主をログに出す（取りこぼした人を調べる時だけ。ふだんは名前を出さない）
//   DM_SWEEP が "on" の時だけ動く（既定は動かない。2026-12-04 から：前のアカウントが「真正性」の規定で止められたので、過去の DM に
//   あとから返事するのをやめた）。"on" でも 6 時間に 1 回・1 回 3 件まで。インスタの API は 1 回（多い時は 3 回まで）
const SWEEP_EVERY_MIN = 360, SWEEP_LAG = 90 * 60e3, SWEEP_MAX = 3; // 90 分＝返事の順番待ち（10〜40 分＋cron）が済むより長く
const igTime = (s) => Date.parse(String(s || '').replace(/([+-]\d\d)(\d\d)$/, '$1:$2')) || 0;
// 会話の一覧（Conversations API の答え）から、拾う DM を取り出す
export function sweepPick(convs, { nowMs = Date.now(), own = [], since = 0, recover = [], words } = {}) {
  const ownSet = new Set(own.map((s) => String(s).toLowerCase()).filter(Boolean));
  const isOwn = (f) => !!f && (ownSet.has(String(f.id || '')) || ownSet.has(String(f.username || '').toLowerCase()));
  const oldest = nowMs - DM_TTL * 1000, pick = [], pending = [], found = {};
  const item = (m, at, sid, user) => ({ mid: String(m.id).slice(0, 300), igsid: sid, username: user || null, text: m.message.slice(0, DM_MAX_TEXT), at: new Date(at).toISOString() });
  for (const c of convs || []) {
    const list = [...((c && c.messages && c.messages.data) || [])].sort((a, b) => igTime(b.created_time) - igTime(a.created_time)); // 新しい順
    // DM_RECOVER の人：町のアカウントがそのあと返事していても、いちばん新しい入居の DM を拾う（23 時間以内。同じ人を 2 回拾わないのは sweepDm の rcv:）
    const them = list.map((m) => m && m.from).find((f) => f && !isOwn(f)), ru = them ? nfkc(them.username).toLowerCase() : '';
    if (ru && recover.includes(ru)) {
      const hit = list.find((m) => m && m.from && !isOwn(m.from) && typeof m.message === 'string' && m.id && dmWordHit(m.message, words));
      const at = hit ? igTime(hit.created_time) : 0, replied = hit ? list.some((m) => isOwn(m && m.from) && igTime(m.created_time) > at) : false;
      found[ru] = { join: !!hit, hours: hit ? Math.round((nowMs - at) / 360e3) / 10 : null, replied };
      if (hit && at >= oldest && /^\d{1,30}$/.test(String(hit.from.id || ''))) pick.push({ ...item(hit, at, String(hit.from.id), String(hit.from.username || '')), recover: ru });
      continue;
    }
    for (const m of list) {
      const f = m && m.from;
      if (isOwn(f)) break; // ここから前は、町のアカウントが返事したあと
      const at = igTime(m && m.created_time), sid = String((f && f.id) || ''), user = String((f && f.username) || '');
      if (!at || at < oldest || !/^\d{1,30}$/.test(sid) || typeof m.message !== 'string' || !m.message.trim() || !m.id) continue;
      if (!dmWordHit(m.message, words)) continue;
      pending.push(user || sid);
      if (nowMs - at < SWEEP_LAG) continue;
      if (since && at < since) continue;
      pick.push(item(m, at, sid, user));
    }
  }
  return { pick, pending: [...new Set(pending)], found };
}
// 町のインスタのユーザー名（vars.DM_OWN_USERNAME、なければ config.json の account。どちらもない時は ''＝ID だけで見分ける）
export const ownUsername = (env, cfg) => nfkc((env && env.DM_OWN_USERNAME) || (cfg && cfg.account) || '').replace(/^@/, '');
export async function sweepDm(env, nowMs = Date.now()) {
  if (!(env.TOWN_KV || env.PLAY_DB) || !env.IG_TOKEN || env.DM_SWEEP !== 'on') return 0;
  const cfg = await dmConfig(env, nowMs);
  if (!cfg.enabled) return 0;
  const kv = await kvOf(env, nowMs);
  const since = Date.parse(env.DM_SWEEP_SINCE || '') || 0;
  let recover = String(env.DM_RECOVER || '').split(',').map((s) => nfkc(s).replace(/^@/, '').toLowerCase()).filter(Boolean);
  const left = [];
  for (const u of recover) if (!(await kv.get('rcv:' + u))) left.push(u); // もう拾った人は見ない
  recover = left;
  const convs = [];
  // /me/conversations は鍵によって (#298) で通らないので、アカウントの ID（DM_SEND_ID・IG_USER_ID）から先に試す
  const ids = [...new Set([env.DM_SEND_ID, env.IG_USER_ID, 'me'].filter((s) => s && /^(\d{1,30}|me)$/.test(String(s))))];
  const first = (id) => `${igApi(env)}/${id}/conversations?platform=instagram&fields=updated_time,messages.limit(20){id,created_time,from,message}&limit=50`;
  const want = (c) => { const f = ((c && c.messages && c.messages.data) || []).map((m) => m && m.from).filter(Boolean); return f.some((x) => recover.includes(nfkc(x.username).toLowerCase())); };
  let url = first(ids.shift());
  // ふだんは 23 時間より前の会話まで来たら止める（3 ページまで）。DM_RECOVER の人がまだ見つからない時は 10 ページまで探す
  for (let page = 0; url && page < 10; page++) {
    const r = await fetch(url, { headers: { Authorization: `Bearer ${env.IG_TOKEN}` } });
    if (!r.ok) {
      console.log('DM：会話を読めませんでした', r.status, (await r.text()).slice(0, 200));
      url = page === 0 && !convs.length && ids.length ? first(ids.shift()) : null; page = -1; // 最初のページが読めない時だけ、次の ID で試す
      if (!url) break;
      continue;
    }
    const j = (await r.json()) || {};
    const data = Array.isArray(j.data) ? j.data : [];
    convs.push(...data);
    const next = j.paging && j.paging.next;
    const recent = data.length && igTime(data[data.length - 1].updated_time) > nowMs - DM_TTL * 1000;
    const missing = recover.length && !recover.every((u) => convs.some((c) => want(c) && ((c.messages.data || []).some((m) => m && m.from && nfkc(m.from.username).toLowerCase() === u))));
    url = typeof next === 'string' && next.startsWith(igApi(env)) && data.length && ((recent && page < 2) || missing) ? next : null;
  }
  const own = [env.DM_SEND_ID, env.IG_USER_ID, ownUsername(env, cfg)].filter((s) => s && s !== 'me'); // 町のアカウントの名前は config.json の account
  const { pick, pending, found } = sweepPick(convs, { nowMs, own, since, recover, words: cfg.words });
  for (const u of recover) console.log('DM：DM_RECOVER', u, found[u] ? `会話あり・入居の言葉 ${found[u].join ? 'あり' : 'なし'}・${found[u].hours ?? '-'} 時間前・町の返事 ${found[u].replied ? 'あり' : 'なし'}` : `会話が見つかりません（${convs.length} 会話を見ました）`);
  if (env.DM_SWEEP_REPORT === 'on') console.log('DM：返事のない入居の DM', pending.length, pending.join(','));
  if (!pick.length) return 0;
  const batch = pick.slice(0, SWEEP_MAX); // 1 回に 10 件まで（送り主のプロフィールを読む API を使いすぎない）
  const n = await handleDm(env, batch.map(({ recover: _r, ...x }) => x)); // 積んであれば積まない・積めたら join を動かす
  for (const x of batch) if (x.recover) await kv.put('rcv:' + x.recover, '1', { expirationTtl: 3 * 86400 }); // DM_RECOVER の人は 1 回だけ
  if (n) console.log('DM：取りこぼしを拾いました', n);
  return n;
}

const dmAuth = (request, env) => {
  const tok = String(env.DM_QUEUE_TOKEN || '');
  return tok.length >= 16 && sameText(String(request.headers.get('Authorization') || ''), 'Bearer ' + tok);
};
const jsonRes = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' } });

// GET /dm/queue：積んである DM（100 件まで）
async function dmQueue(request, env) {
  if (!dmAuth(request, env)) return jsonRes({ error: 'forbidden' }, 403);
  const kv = await kvOf(env, Date.now(), { listKv: false }); // dmq: はもう KV に書かないので、KV の一覧は読まない（list の回数の節約）
  if (!kv) return jsonRes({ items: [] });
  const list = await kv.list({ prefix: 'dmq:', limit: 100 });
  const items = [];
  for (const k of list.keys || []) {
    let v = null;
    try { v = JSON.parse((await kv.get(k.name)) || 'null'); } catch (e) { v = null; }
    if (v && v.igsid) items.push({ id: k.name.slice(4), igsid: v.igsid, username: v.username || null, follows: typeof v.follows === 'boolean' ? v.follows : null, text: v.text || '', at: v.at || null });
  }
  return jsonRes({ items });
}

// POST /dm/done：{ items: [{ ids: [...], text, kind?, name?, villager? }] }。ids の DM を KV から消し、返事を順番待ち（4.6)）に入れる（text が null なら返事しない）。
//   返事の文は受け口が作る（4.6) の dmCompose。あいさつ×本文×しめ を毎回えらび直す。URL は入れない）。kind・name は tools/dm.js が送る（無い時は text から読む）
//   villager（村人の key）があれば、最後の行にログイン用の ID（4.7)）を入れる。ID は送る時に作る（送らなかった返事で前の ID を消さないため）
//   返事は相手から DM が来た時だけ（dmq: に相手の DM の時刻がある物だけ。こちらから先には送らない）。
//   PLAY_DB が無い時は返事しない（1 人 24 時間・1 時間・1 日の上限を数えられないため）。入居の受付（join）は tools/dm.js の側で済んでいる
async function dmDone(request, env, nowMs = Date.now()) {
  if (!dmAuth(request, env)) return jsonRes({ error: 'forbidden' }, 403);
  const kv = await kvOf(env, nowMs);
  if (!kv) return jsonRes({ sent: 0, removed: 0 });
  let body = null;
  try { body = await request.json(); } catch (e) { return jsonRes({ error: 'bad json' }, 400); }
  let removed = 0, queued = 0, held = 0, sentNow = 0;
  for (const it of ((body && body.items) || []).slice(0, 100)) {
    const ids = (Array.isArray(it.ids) ? it.ids : []).map(String).filter((s) => /^[0-9a-f]{32}$/.test(s)).slice(0, 20);
    let to = null;
    for (const id of ids) {
      let v = null;
      try { v = JSON.parse((await kv.get('dmq:' + id)) || 'null'); } catch (e) { v = null; }
      if (v && v.igsid && !to) to = v;
      if (v) { await kv.delete('dmq:' + id); removed++; }
    }
    if (!to || typeof it.text !== 'string' || !it.text.trim()) continue;
    const atMs = Date.parse(to.at || '');
    if (!atMs) { console.log('DM：相手の DM の時刻がわからないので返事しません'); continue; } // こちらから先に送らない
    if (nowMs - atMs > 24 * 3600e3) { console.log('DM：24 時間を過ぎたので返事しません'); continue; }
    if (!env.PLAY_DB) { held++; continue; }
    try {
      const igsid = String(to.igsid), st = await dmState(env, igsid, nowMs);
      if (validKey(it.villager)) await dmWhoPut(env, igsid, it.villager, atMs); // 送り直し（/dm/resend）の送り先
      const c = dmCompose(it, { id: validKey(it.villager) && env.ME_LINKS !== 'off', avoid: new Set([...st.hist, ...st.recent]), rnd: dmRnd(env) });
      const withId = dmHasId(c.text);
      // ログイン用の ID が入る返事は 1 人 24 時間の枠で止めない（ID 入りどうしは DM_ID_GAP あける。4.6)）
      if (!withId && st.last && nowMs - st.last < DM_PERSON_GAP) { held++; continue; } // 1 人 24 時間に 1 回
      if (st.day >= dmLimits(env).perDay) { held++; continue; } // 1 日の上限（受付は済んでいる。返事だけしない）
      if (withId) { // ID 入りは順番待ちを使わず、その場で送る（1 時間・1 日の上限は守る。上限の時だけ順番待ちへ）
        const r = await dmSendIdNow(env, igsid, c.text, nowMs);
        if (r.ok || r.error !== 'rate') {
          if (r.ok) { await env.PLAY_DB.prepare('INSERT INTO dm_hist (igsid, k, at) VALUES (?1, ?2, ?3)').bind(igsid, c.key, nowMs).run(); sentNow++; } else held++;
          continue;
        }
      }
      await dmOutPut(env, to, c.text, nowMs);
      await env.PLAY_DB.prepare('INSERT INTO dm_hist (igsid, k, at) VALUES (?1, ?2, ?3)').bind(igsid, c.key, nowMs).run();
      queued++;
    } catch (e) { console.log('DM：順番待ちに入れられませんでした（返事しません）', String(e && e.message || e).slice(0, 200)); }
  }
  if (held) console.log('DM：上限のため返事しない分', held);
  return jsonRes(env.PLAY_DB ? { sent: sentNow, removed, queued } : { sent: 0, removed });
}

// ---------- 4.6) 返事の順番待ち（インスタに機械的な動きと見られないように。2026-12-04 にきびしくした） ----------
// 前のアカウントが「真正性」の規定違反で止められたので、返事はできるだけ人の手に近い量・間にする：
//   ・/dm/done の返事はすぐ送らず D1（PLAY_DB、表 dm_out）に入れ、DM_DELAY_MIN〜DM_DELAY_MAX 分（10〜40 分）のランダムな時刻を付ける。cron が時刻の来た分だけ送る
//   ・1 人に 24 時間に 1 回まで（表 dm_sent。ログイン用の ID が入る返事は別：4.6.1)。すぐ送る）。全体で 1 時間に DM_PER_HOUR 通・24 時間に DM_PER_DAY 通まで（表 dm_rate。vars で上げ下げできる。上げても 30 通・500 通まで。2026-12-04 に 1 日 300 通へ）
//   ・1 回の cron で DM_SEND_MAX 通まで。1 通ごとに送る前に 0〜DM_WAIT_MAX 秒のランダムな待ち（合わせて DM_WAIT_TOTAL 秒まで）
//   ・超えた分は送らない：24 時間の上限に届いた時・時刻から 3 時間たっても送れなかった時・相手の DM から 24 時間を過ぎた時は、送らずに消す
//   ・文は あいさつ×本文×しめ（×ID の案内）から選ぶ（どの種類も 100 通り以上）。同じ人に送った組み合わせと、全体の直近 DM_RECENT_N 通の組み合わせは使わない（表 dm_hist）
// 1 人 1 行（igsid）。送る前に同じ人の返事が来たら、文を新しい方に替える。時刻は早い方のまま
const DM_DELAY_MIN = 10, DM_DELAY_MAX = 40, DM_PER_HOUR = 25, DM_PER_DAY = 300, DM_HARD_HOUR = 30, DM_HARD_DAY = 500;
const DM_SEND_MAX = 6, DM_WAIT_MAX = 40, DM_WAIT_TOTAL = 240, DM_STALE = 3 * 3600e3, DM_PERSON_GAP = 24 * 3600e3, DM_RECENT_N = 30;
export const DM_LIMITS = { perHour: DM_PER_HOUR, perDay: DM_PER_DAY, hardHour: DM_HARD_HOUR, hardDay: DM_HARD_DAY, sendMax: DM_SEND_MAX, waitMax: DM_WAIT_MAX, waitTotal: DM_WAIT_TOTAL, delayMin: DM_DELAY_MIN, delayMax: DM_DELAY_MAX, staleH: DM_STALE / 3600e3, personGapH: DM_PERSON_GAP / 3600e3, recent: DM_RECENT_N };
const limNum = (v, d, max) => { if (v === undefined || v === null || v === '') return d; const n = Math.floor(Number(v)); return Number.isFinite(n) ? Math.min(max, Math.max(0, n)) : d; };
export const dmLimits = (env) => ({ perHour: limNum(env && env.DM_PER_HOUR, DM_PER_HOUR, DM_HARD_HOUR), perDay: limNum(env && env.DM_PER_DAY, DM_PER_DAY, DM_HARD_DAY) });
const dmSleep = (env) => (typeof env._sleep === 'function' ? env._sleep : (ms) => new Promise((ok) => setTimeout(ok, ms)));
const DM_OUT_TABLE = 'CREATE TABLE IF NOT EXISTS dm_out (igsid TEXT PRIMARY KEY, text TEXT NOT NULL, due INTEGER NOT NULL, exp INTEGER NOT NULL, at INTEGER NOT NULL) WITHOUT ROWID';
const DM_RATE_TABLE = 'CREATE TABLE IF NOT EXISTS dm_rate (h INTEGER PRIMARY KEY, n INTEGER NOT NULL)';
const DM_SENT_TABLE = 'CREATE TABLE IF NOT EXISTS dm_sent (igsid TEXT PRIMARY KEY, at INTEGER NOT NULL) WITHOUT ROWID';
const DM_HIST_TABLE = 'CREATE TABLE IF NOT EXISTS dm_hist (igsid TEXT NOT NULL, k TEXT NOT NULL, at INTEGER NOT NULL)';
const DM_GUIDE_TABLE = 'CREATE TABLE IF NOT EXISTS dm_guide (igsid TEXT PRIMARY KEY, at INTEGER NOT NULL) WITHOUT ROWID'; // 4.8) 入居の案内を送った人（1 人 1 回）
let dmTableOk = false;
export function _resetDmTable() { dmTableOk = false; }
async function dmTables(db) {
  if (dmTableOk) return;
  for (const s of [DM_OUT_TABLE, DM_RATE_TABLE, DM_SENT_TABLE, DM_HIST_TABLE, DM_GUIDE_TABLE, DM_WHO_TABLE]) await db.prepare(s).run();
  dmTableOk = true;
}
const dmRnd = (env) => (typeof env._rnd === 'function' ? env._rnd : () => crypto.getRandomValues(new Uint32Array(1))[0] / 4294967296);
// 1 人の様子：最後に送った時刻・その人に使った文の組み合わせ・全体の直近の組み合わせ・24 時間に送った数
async function dmState(env, igsid, nowMs) {
  const db = env.PLAY_DB;
  await dmTables(db);
  const s = await db.prepare('SELECT at FROM dm_sent WHERE igsid = ?1').bind(igsid).first();
  const hist = ((await db.prepare('SELECT k FROM dm_hist WHERE igsid = ?1').bind(igsid).all()).results || []).map((r) => String(r.k));
  const recent = ((await db.prepare('SELECT k FROM dm_hist ORDER BY at DESC LIMIT ?1').bind(DM_RECENT_N).all()).results || []).map((r) => String(r.k));
  const d = await db.prepare('SELECT SUM(n) AS n FROM dm_rate WHERE h > ?1').bind(Math.floor(nowMs / 3600e3) - 24).first();
  return { last: s ? Number(s.at) || 0 : 0, hist, recent, day: (d && Number(d.n)) || 0 };
}

// 返事の文：あいさつ × 本文 × （ID の案内）× しめ。意味は同じで言い回しだけちがう。URL は入れない（島へはプロフィールのリンクから）
//   {n} は「名前さん、」（名前がわからない時は空）、{w} は入居の言葉
export const DM_HEADS = ['', 'DMありがとう！', 'メッセージありがとうございます！', 'こんにちは！', 'お待たせしました！', 'ご連絡ありがとうございます！'];
const DM_TAILS_JOIN = ['', 'これからよろしくね！', 'ゆっくり楽しんでね。', 'のんびり遊んでいってね！', '島で会えるのを楽しみにしています！'];
const DM_TAILS_ASK = ['', 'よろしくね！', 'お待ちしています！', '待ってるね。', 'よろしくお願いします！'];
export const DM_BODIES = {
  welcome: [
    '{n}はじまり島へようこそ！島に家ができました。プロフィールのリンクから島に行けます。',
    '{n}はじまり島にようこそ！あなたの家を建てました。島へはプロフィールのリンクからどうぞ。',
    '{n}入居ありがとう！はじまり島に家ができています。プロフィールのリンクから見に行けます。',
    '{n}はじまり島の住人になりました！島にはプロフィールのリンクから行けます。',
    '{n}ようこそ、はじまり島へ！家の準備ができました。プロフィールのリンクから島をのぞいてみてね。',
  ],
  already: [
    '{n}もうはじまり島に住んでいます！島へはプロフィールのリンクから行けます。',
    '{n}すでに島の住人です！家はそのまま残っているので、プロフィールのリンクから見に行ってね。',
    '{n}もう島に家がありますよ！プロフィールのリンクから島に行けます。',
    '{n}はじまり島の住人として登録ずみです。プロフィールのリンクから家を見に行けます。',
    '{n}もう入居ずみです！島にはプロフィールのリンクからどうぞ。',
  ],
  notFollowing: [
    'フォローしてから、もう一度「{w}」と送ってね。',
    '入居はフォローしている人だけ受け付けています。フォローしてから「{w}」ともう一度送ってください。',
    'まだフォローされていないみたいです。フォローのあと、もう一度「{w}」と送ってね。',
    'フォローしてもらえたら入居できます！そのあと「{w}」ともう一度送ってください。',
    '先にフォローをお願いします。それから「{w}」と送ってもらえれば受け付けます。',
  ],
  retry: [
    'うまく受け付けられませんでした。少したってから、もう一度「{w}」と送ってね。',
    'ごめんなさい、受付がうまくいきませんでした。時間をおいて「{w}」ともう一度送ってください。',
    '受付に失敗してしまいました。少しあとで、もう一度「{w}」と送ってもらえますか？',
    'うまく読み取れませんでした。しばらくしてから「{w}」と送り直してね。',
    '受付が混み合っていたみたいです。少し時間をあけて、もう一度「{w}」と送ってください。',
  ],
  // 4.8) 入居の言葉のない DM への案内（名前は入れない。URL も入れない）
  guide: [
    'はじまり島に住みたい時は、このDMに「{w}」とだけ送ってね。',
    '島に住みたい場合は、「{w}」と一言送ってもらえれば受け付けます。',
    '入居の受付はDMの「{w}」で行っています。よかったら送ってみてね。',
    '「{w}」と送ってもらうと、はじまり島にあなたの家が建ちます。',
    'はじまり島への入居は、フォローしてから「{w}」と送るだけでできます。',
    '住んでみたくなったら、「{w}」と送ってください。島に家を用意します。',
  ],
};
// 案内のあいさつ（「お待たせしました」は合わないので外す）
export const DM_HEADS_GUIDE = ['', 'DMありがとう！', 'メッセージありがとうございます！', 'こんにちは！'];
const headsOf = (kind) => (kind === 'guide' ? DM_HEADS_GUIDE : DM_HEADS);
// ID の案内（最後の行の ID の前に入る。ID がある時だけ）
export const DM_ID_GUIDES = [
  '下の ID を島のページの「ID でログイン」に入れると、自分の村人で遊べます。ID は人に教えないでね。',
  '島のページで「ID でログイン」を開いて、下の ID を入れてね。自分の村人で遊べます（ID はひみつです）。',
  '自分の村人で遊ぶ時は、島のページの「ID でログイン」に下の ID を入れてください。人には教えないでね。',
];
const URL_RE = /\s*(?:→|->)?\s*https?:\/\/\S+/g;
const dmKind = (it) => {
  const k = String((it && it.kind) || ''), s = String((it && it.text) || '');
  if (k === 'staff') return 'already';
  if (DM_BODIES[k]) return k;
  if (validKey(it && it.villager)) return /もう|すでに/.test(s) ? 'already' : 'welcome';
  if (/フォロー/.test(s)) return 'notFollowing';
  if (/もう一度|送り直/.test(s)) return 'retry';
  return '';
};
const dmName = (it) => {
  const n = typeof (it && it.name) === 'string' ? it.name : ((/^(.{1,40}?)さん[、は]/.exec(String((it && it.text) || '')) || [])[1] || '');
  return n.replace(/[\r\n{}]/g, '').trim().slice(0, 40);
};
// 組み合わせの数（kind ごと）
export function dmVariants(kind, withId = false) {
  const b = DM_BODIES[kind];
  if (!b) return DM_HEADS.length * DM_TAILS_ASK.length;
  const tails = kind === 'welcome' || kind === 'already' ? DM_TAILS_JOIN : DM_TAILS_ASK;
  return headsOf(kind).length * b.length * tails.length * (withId ? DM_ID_GUIDES.length : 1);
}
const gcd = (a, b) => (b ? gcd(b, a % b) : a);
// 返事の文を作る。{ text, key }。key は組み合わせの印（dm_hist に残す。同じ人・直近と同じ組み合わせは avoid で外す）
//   id が true なら、文のあと空行をはさんで最後の行に {id:村人} を置く（送る時に dmSendDue がログイン用の ID に置きかえる）
export function dmCompose(it, { id = false, avoid = new Set(), rnd = Math.random } = {}) {
  const kind = dmKind(it);
  const villager = validKey(it && it.villager) ? it.villager : '';
  const withId = !!(id && villager && (kind === 'welcome' || kind === 'already'));
  const n = dmName(it), w = ((/「([^」]{1,20})」/.exec(String((it && it.text) || '')) || [])[1]) || '住みたい';
  const bodies = DM_BODIES[kind] || [String((it && it.text) || '').replace(URL_RE, '').replace(/（[^）]*リンク[^）]*）/g, '').replace(/\{\w+\}/g, '').trim()];
  const tails = kind === 'welcome' || kind === 'already' ? DM_TAILS_JOIN : DM_TAILS_ASK;
  const guides = withId ? DM_ID_GUIDES : [''];
  const HEADS = headsOf(kind);
  const total = HEADS.length * bodies.length * tails.length * guides.length;
  let step = 7; while (gcd(step, total) !== 1) step++;
  const start = Math.min(total - 1, Math.floor(rnd() * total));
  let pick = start;
  for (let i = 0; i < total; i++) { const j = (start + i * step) % total; if (!avoid.has((kind || 'x') + ':' + j)) { pick = j; break; } }
  let r = pick;
  const hi = r % HEADS.length; r = Math.floor(r / HEADS.length);
  const bi = r % bodies.length; r = Math.floor(r / bodies.length);
  const ti = r % tails.length; r = Math.floor(r / tails.length);
  const gi = r % guides.length;
  const body = bodies[bi].split('{n}').join(n ? n + 'さん、' : '').split('{w}').join(w);
  let text = HEADS[hi] + body + guides[gi] + tails[ti];
  if (withId) text += '\n\n{id:' + villager + '}';
  return { text, key: (kind || 'x') + ':' + pick };
}
export const dmDelayMs = (rnd = Math.random) => Math.round((DM_DELAY_MIN + rnd() * (DM_DELAY_MAX - DM_DELAY_MIN)) * 60e3);
async function dmOutPut(env, to, text, nowMs) {
  const db = env.PLAY_DB;
  await dmTables(db);
  const exp = (Date.parse(to.at || '') || nowMs) + 24 * 3600e3 - 60e3;
  await db.prepare('INSERT INTO dm_out (igsid, text, due, exp, at) VALUES (?1, ?2, ?3, ?4, ?5) ON CONFLICT(igsid) DO UPDATE SET text = excluded.text, exp = excluded.exp, at = excluded.at')
    .bind(String(to.igsid), String(text), nowMs + dmDelayMs(dmRnd(env)), exp, nowMs).run();
}
// ---------- 4.6.1) ログイン用の ID が入る返事（welcome・already・送り直し） ----------
//   ・1 人 24 時間に 1 回の枠では止めない（前に notFollowing を送った人にも、入居の ID はすぐ届ける。2026-12-11 に直した）
//   ・順番待ち（10〜40 分）を使わず、その場で送る。全体の 1 時間・1 日の上限（dm_rate）は守る（上限の時は順番待ちへ）
//   ・同じ人に ID 入りを続けて送らない：ID 入りどうしは DM_ID_GAP あける（dm_sent の 'id:<igsid>' の行）
//   ・送った人と村人を dm_who に残す（送り直しの送り先と、相手の最後の DM の時刻）
const DM_ID_GAP = 10 * 60e3;
export const DM_ID_GAP_MIN = DM_ID_GAP / 60e3;
const DM_WHO_TABLE = 'CREATE TABLE IF NOT EXISTS dm_who (igsid TEXT PRIMARY KEY, v TEXT NOT NULL, at INTEGER NOT NULL) WITHOUT ROWID';
export const dmHasId = (t) => /\{id:[A-Za-z0-9_-]{1,40}\}/.test(String(t || ''));
async function dmWhoPut(env, igsid, v, atMs) {
  const db = env.PLAY_DB;
  await dmTables(db);
  await db.prepare('INSERT INTO dm_who (igsid, v, at) VALUES (?1, ?2, ?3) ON CONFLICT(igsid) DO UPDATE SET v = excluded.v, at = MAX(dm_who.at, excluded.at)').bind(String(igsid), String(v), Number(atMs) || 0).run();
}
// ID 入りの文をその場で送る。{ ok } か { ok: false, error: 'rate' | 'wait' | 'send' | 'no db', wait? }
export async function dmSendIdNow(env, igsid, text, nowMs = Date.now()) {
  const db = env.PLAY_DB;
  if (!db || !env.IG_TOKEN) return { ok: false, error: 'no db' };
  await dmTables(db);
  const L = dmLimits(env), h = Math.floor(nowMs / 3600e3);
  const r0 = await db.prepare('SELECT n FROM dm_rate WHERE h = ?1').bind(h).first();
  const d0 = await db.prepare('SELECT SUM(n) AS n FROM dm_rate WHERE h > ?1').bind(h - 24).first();
  if (((r0 && Number(r0.n)) || 0) >= L.perHour || ((d0 && Number(d0.n)) || 0) >= L.perDay) return { ok: false, error: 'rate' };
  const s = await db.prepare('SELECT at FROM dm_sent WHERE igsid = ?1').bind('id:' + igsid).first();
  if (s && nowMs - Number(s.at) < DM_ID_GAP) return { ok: false, error: 'wait', wait: Math.ceil((Number(s.at) + DM_ID_GAP - nowMs) / 1000) };
  // 先に印を付ける（同じ人に 2 通送らない）。失敗も 1 通と数える
  await db.prepare('INSERT INTO dm_sent (igsid, at) VALUES (?1, ?2) ON CONFLICT(igsid) DO UPDATE SET at = excluded.at').bind('id:' + igsid, nowMs).run();
  await db.prepare('INSERT INTO dm_rate (h, n) VALUES (?1, 1) ON CONFLICT(h) DO UPDATE SET n = n + 1').bind(h).run();
  const t = await dmFillId(env, String(text), nowMs);
  if (!(await sendDm(env, igsid, t))) return { ok: false, error: 'send' };
  await db.prepare('INSERT INTO dm_sent (igsid, at) VALUES (?1, ?2) ON CONFLICT(igsid) DO UPDATE SET at = excluded.at').bind(igsid, nowMs).run();
  await db.prepare('DELETE FROM dm_out WHERE igsid = ?1').bind(igsid).run(); // 順番待ちの古い返事（フォローしてね 等）は送らない
  console.log('DM：ID 入りの返事をすぐ送りました');
  return { ok: true };
}
// tools/people.js の igHash と同じ印（塩入りの HMAC-SHA256('ig:'+id) の先頭 16 字）
export async function igHmac(salt, id) {
  const k = await crypto.subtle.importKey('raw', enc.encode(String(salt)), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return [...new Uint8Array(await crypto.subtle.sign('HMAC', k, enc.encode('ig:' + String(id))))].map((b) => b.toString(16).padStart(2, '0')).join('').slice(0, 16);
}
// 相手（村人）の igsid と最後の DM の時刻を、インスタの会話から読む（送り直しの時だけ。API は 1〜3 回）
async function igLastFrom(env, { igsid, username }) {
  const u = nfkc(username).replace(/^@/, '').toLowerCase();
  const ids = [...new Set([env.DM_SEND_ID, env.IG_USER_ID, 'me'].filter((s) => s && /^(\d{1,30}|me)$/.test(String(s))))];
  const own = new Set([env.DM_SEND_ID, env.IG_USER_ID].filter(Boolean).map(String));
  const fields = 'fields=updated_time,messages.limit(20){id,created_time,from}';
  for (const id of ids) {
    let url = `${igApi(env)}/${id}/conversations?platform=instagram&${fields}&limit=50` + (igsid ? '&user_id=' + encodeURIComponent(igsid) : '');
    let ok = false;
    for (let page = 0; url && page < 3; page++) {
      let j = null;
      try { const r = await fetch(url, { headers: { Authorization: `Bearer ${env.IG_TOKEN}` } }); if (!r.ok) break; j = (await r.json()) || {}; } catch (e) { break; }
      ok = true;
      for (const c of Array.isArray(j.data) ? j.data : []) {
        for (const m of (c && c.messages && c.messages.data) || []) {
          const f = m && m.from, sid = String((f && f.id) || '');
          if (!f || own.has(sid) || !/^\d{1,30}$/.test(sid)) continue;
          if (igsid ? sid !== String(igsid) : nfkc(f.username).toLowerCase() !== u) continue;
          let at = 0;
          for (const x of c.messages.data) if (x && x.from && String(x.from.id) === sid) at = Math.max(at, igTime(x.created_time));
          return { igsid: sid, at, username: String(f.username || '') };
        }
      }
      const next = j.paging && j.paging.next;
      url = !igsid && typeof next === 'string' && next.startsWith(igApi(env)) ? next : null;
    }
    if (ok) return null;
  }
  return null;
}
// POST /dm/resend { v }：管理者（staff）だけ。その村人に、新しいログイン用の ID 入りの返事（already の文）をその場で送る。
//   送り先は dm_who（DM の返事を作った時に残した igsid）か、インスタの会話（名前で探す）。村人の igId（igsid のハッシュ）と合うかを確かめる
//   相手の最後の DM から 24 時間を過ぎていたら送らない（expired）。答え：[{ sent: true } か { error, ... }, status]
export async function dmResend(env, target, nowMs = Date.now()) {
  if (!validKey(target)) return [{ error: 'v' }, 400];
  if (!env.PLAY_DB || !env.IG_TOKEN) return [{ error: 'no db' }, 503];
  const vs = await siteFile(env, 'villagers', nowMs), vl = (Array.isArray(vs) ? vs : []).find((x) => x && x.key === target);
  if (!vl) return [{ error: 'no villager' }, 404];
  const db = env.PLAY_DB;
  await dmTables(db);
  const who = await db.prepare('SELECT igsid, at FROM dm_who WHERE v = ?1 ORDER BY at DESC LIMIT 1').bind(target).first();
  const conv = await igLastFrom(env, { igsid: who && who.igsid, username: vl.name || vl.display || '' });
  const igsid = String((conv && conv.igsid) || (who && who.igsid) || '');
  if (!/^\d{1,30}$/.test(igsid)) return [{ error: 'no igsid' }, 404];
  // 送り先が本当にこの村人かを確かめる（別の人に ID を送らない）。村人の igId は tools/people.js の igHash＝塩（TOWN_SALT）入りの HMAC-SHA256('ig:'+igsid) の先頭 16 字。
  //   ・受け口に TOWN_SALT（GitHub Secrets と同じ値）がある時：igId・igAlt と HMAC で照らす
  //   ・無い時：dm_who（join が村人と igsid を結んだ記録）の igsid か、会話の相手のインスタの名前が村人の名前と同じ時だけ（名前はインスタで 1 人 1 つ）
  const hs = [vl.igId, ...(Array.isArray(vl.igAlt) ? vl.igAlt : [])].filter(Boolean);
  const sameName = !!(conv && conv.igsid === igsid && conv.username && vl.name && nfkc(conv.username).replace(/^@/, '').toLowerCase() === nfkc(vl.name).replace(/^@/, '').toLowerCase());
  const fromWho = !!(who && String(who.igsid) === igsid);
  const okId = env.TOWN_SALT && hs.length ? hs.includes(await igHmac(env.TOWN_SALT, igsid)) : fromWho || sameName;
  if (!okId) return [{ error: 'mismatch' }, 409]; // 名前で見つけた会話が別の人
  const at = Math.max(Number(conv && conv.at) || 0, who && String(who.igsid) === igsid ? Number(who.at) || 0 : 0);
  if (!at) return [{ error: 'no dm' }, 409];
  if (nowMs - at > 24 * 3600e3 - 60e3) return [{ error: 'expired', hours: Math.floor((nowMs - at) / 3600e3) }, 409];
  const st = await dmState(env, igsid, nowMs);
  const c = dmCompose({ kind: 'already', villager: target, name: String(vl.display || vl.name || '') }, { id: true, avoid: new Set([...st.hist, ...st.recent]), rnd: dmRnd(env) });
  const r = await dmSendIdNow(env, igsid, c.text, nowMs);
  if (!r.ok) return [{ error: r.error, ...(r.wait ? { wait: r.wait } : {}) }, r.error === 'send' ? 502 : 429];
  await db.prepare('INSERT INTO dm_hist (igsid, k, at) VALUES (?1, ?2, ?3)').bind(igsid, c.key, nowMs).run();
  await dmWhoPut(env, igsid, target, at);
  return [{ sent: true }, 200];
}
// ---------- 4.8) 入居の言葉のない DM への案内（「住みたい」と送ってね） ----------
// 入居の言葉もプロフィールの書き直しもない DM が来たら、「住みたい」と送れば入居できることを返す。返事と同じ順番待ち（dm_out・10〜40 分あと・
// 1 時間・1 日の上限・1 人 24 時間に 1 回）に入れ、文は あいさつ×本文×しめ を毎回えらび直す（URL・名前は入れない）。ほかに：
//   ・1 人 1 回（表 dm_guide。DM_GUIDE_KEEP の 90 日おぼえる）。入居の返事（welcome・already）を送ったことがある人（住んでいる人）には送らない
//   ・案内は 1 時間 DM_GUIDE_HOUR 通・24 時間 DM_GUIDE_DAY 通まで。1 日の上限の残りが DM_GUIDE_ROOM 通より少ない時も送らない（入居の返事を先に）
//   ・その人の返事がもう順番待ちにある時は入れない（入居の返事を上書きしない。あとから入居の返事が来たら、そちらに替わる）
//   ・「住みたくない」などは案内しない。相手の DM から 23 時間を過ぎた物も入れない。config の dm.guide を false にすると止まる
const DM_GUIDE_KEEP = 90 * 86400e3, DM_GUIDE_HOUR = 5, DM_GUIDE_DAY = 50, DM_GUIDE_ROOM = 50;
export const DM_GUIDE_LIMITS = { keepDays: DM_GUIDE_KEEP / 86400e3, perHour: DM_GUIDE_HOUR, perDay: DM_GUIDE_DAY, room: DM_GUIDE_ROOM };
export async function dmGuide(env, m, nowMs = Date.now()) {
  const db = env.PLAY_DB;
  const igsid = String((m && m.igsid) || '');
  if (!db || !/^\d{1,30}$/.test(igsid) || DM_NOT_JOIN.test(nfkc(m.text))) return false;
  const atMs = Date.parse(m.at || '') || nowMs;
  if (nowMs - atMs > DM_TTL * 1000) return false;
  await dmTables(db);
  if (await db.prepare('SELECT at FROM dm_guide WHERE igsid = ?1').bind(igsid).first()) return false; // 1 人 1 回
  const st = await dmState(env, igsid, nowMs);
  if (st.hist.some((k) => /^(welcome|already):/.test(k))) return false; // 住んでいる人
  if (st.last && nowMs - st.last < DM_PERSON_GAP) return false; // 24 時間の中で送った人
  if (st.day >= dmLimits(env).perDay - DM_GUIDE_ROOM) return false; // 1 日の残りは入居の返事に
  const g = await db.prepare('SELECT COUNT(*) AS n, SUM(CASE WHEN at > ?2 THEN 1 ELSE 0 END) AS h FROM dm_guide WHERE at > ?1').bind(nowMs - 24 * 3600e3, nowMs - 3600e3).first();
  if (((g && Number(g.n)) || 0) >= DM_GUIDE_DAY || ((g && Number(g.h)) || 0) >= DM_GUIDE_HOUR) return false;
  const c = dmCompose({ kind: 'guide' }, { avoid: new Set([...st.hist, ...st.recent]), rnd: dmRnd(env) });
  const r = await db.prepare('INSERT INTO dm_out (igsid, text, due, exp, at) VALUES (?1, ?2, ?3, ?4, ?5) ON CONFLICT(igsid) DO NOTHING')
    .bind(igsid, c.text, nowMs + dmDelayMs(dmRnd(env)), atMs + 24 * 3600e3 - 60e3, nowMs).run();
  if (!r || !r.meta || r.meta.changes !== 1) return false; // その人の返事がもう順番待ちにある
  await db.prepare('INSERT INTO dm_guide (igsid, at) VALUES (?1, ?2) ON CONFLICT(igsid) DO UPDATE SET at = excluded.at').bind(igsid, nowMs).run();
  await db.prepare('INSERT INTO dm_hist (igsid, k, at) VALUES (?1, ?2, ?3)').bind(igsid, c.key, nowMs).run();
  return true;
}
// 送る直前に {id:村人} をログイン用の ID に置きかえる（作れない時は ID の行を消す）
async function dmFillId(env, text, nowMs) {
  const m = /\{id:([A-Za-z0-9_-]{1,40})\}/.exec(text);
  if (!m) return text;
  let id = '';
  try { id = await issueLoginId(env, m[1], nowMs); } catch (e) { console.log('DM：ログイン用の ID を作れませんでした'); }
  return id ? text.replace(m[0], id) : text.replace(m[0], '').trimEnd();
}
// cron から：時刻の来た返事を送る。送った数を返す
export async function dmSendDue(env, nowMs = Date.now()) {
  const db = env.PLAY_DB;
  if (!db || !env.IG_TOKEN) return 0;
  await dmTables(db);
  const L = dmLimits(env), h = Math.floor(nowMs / 3600e3);
  const r0 = await db.prepare('SELECT n FROM dm_rate WHERE h = ?1').bind(h).first();
  const d0 = await db.prepare('SELECT SUM(n) AS n FROM dm_rate WHERE h > ?1').bind(h - 24).first();
  const dayLeft = L.perDay - ((d0 && Number(d0.n)) || 0);
  const room = Math.max(0, Math.min(DM_SEND_MAX, L.perHour - ((r0 && Number(r0.n)) || 0), dayLeft));
  const rows = (await db.prepare('SELECT igsid, text, due, exp, at FROM dm_out WHERE due <= ?1 ORDER BY due LIMIT ?2').bind(nowMs, room + DM_SEND_MAX).all()).results || [];
  let sent = 0, tried = 0, dropped = 0, waited = 0;
  const rnd = dmRnd(env), sleep = dmSleep(env);
  for (const r of rows) {
    // 送らずに消す：相手の DM から 24 時間を過ぎた・時刻から 3 時間たっても送れなかった・24 時間の上限に届いた・この人に 24 時間の中で送った
    let drop = Number(r.exp) < nowMs + waited || Number(r.due) < nowMs - DM_STALE || dayLeft <= 0;
    const withId = dmHasId(r.text);
    if (!drop && !withId) { const s = await db.prepare('SELECT at FROM dm_sent WHERE igsid = ?1').bind(r.igsid).first(); if (s && nowMs - Number(s.at) < DM_PERSON_GAP) drop = true; }
    if (!drop && withId) { const s = await db.prepare('SELECT at FROM dm_sent WHERE igsid = ?1').bind('id:' + r.igsid).first(); if (s && nowMs - Number(s.at) < DM_ID_GAP) continue; } // ID 入りは 24 時間の枠で止めない。ID 入りどうしは DM_ID_GAP あける（次の cron へ）
    if (!drop && tried >= room) break; // この時間の分は使い切った（次の時間に回す）
    if (!drop) {
      // 送る前のランダムな待ち（秒をばらす）。合わせて DM_WAIT_TOTAL 秒を超えるなら、この行から先は次の cron へ
      const w = Math.round(rnd() * DM_WAIT_MAX * 1000);
      if (waited + w > DM_WAIT_TOTAL * 1000) break;
      if (w > 0) await sleep(w);
      waited += w;
      if (Number(r.exp) < nowMs + waited) drop = true;
    }
    // 先に消して自分の分にする（同じ行を 2 回送らない。送る前に文が替わっていたら消えないので、次の cron で新しい文を送る）
    const d = await db.prepare('DELETE FROM dm_out WHERE igsid = ?1 AND at = ?2').bind(r.igsid, r.at).run();
    if (!d || !d.meta || d.meta.changes !== 1) continue;
    if (drop) { dropped++; continue; }
    await db.prepare('INSERT INTO dm_rate (h, n) VALUES (?1, 1) ON CONFLICT(h) DO UPDATE SET n = n + 1').bind(h).run();
    tried++; // 失敗も 1 通と数える（送ろうとした回数で上限を守る）
    const text = await dmFillId(env, String(r.text), nowMs + waited);
    if (await sendDm(env, r.igsid, text)) {
      sent++;
      await db.prepare('INSERT INTO dm_sent (igsid, at) VALUES (?1, ?2) ON CONFLICT(igsid) DO UPDATE SET at = excluded.at').bind(r.igsid, nowMs + waited).run();
      if (withId) await db.prepare('INSERT INTO dm_sent (igsid, at) VALUES (?1, ?2) ON CONFLICT(igsid) DO UPDATE SET at = excluded.at').bind('id:' + r.igsid, nowMs + waited).run();
    }
  }
  if (dropped) console.log('DM：上限・24 時間・古くなったので送らずに消しました', dropped);
  if (Math.floor(nowMs / 60e3) % 60 < 2) { // 1 時間に 1 回、古い数・記録を消す
    await db.prepare('DELETE FROM dm_rate WHERE h < ?1').bind(h - 48).run();
    await db.prepare('DELETE FROM dm_sent WHERE at < ?1').bind(nowMs - 2 * DM_PERSON_GAP).run();
    await db.prepare('DELETE FROM dm_hist WHERE at < ?1').bind(nowMs - 90 * 86400e3).run();
    await db.prepare('DELETE FROM dm_guide WHERE at < ?1').bind(nowMs - DM_GUIDE_KEEP).run();
  }
  if (sent) console.log('DM：順番待ちの返事を送りました', sent);
  return sent;
}

// ---------- 4.7) ログイン用の ID（DM の返事の最後の行。URL を DM に入れない代わり） ----------
// 英小文字と数字の 10 字（0・o・1・l・i は使わない 31 種類。31^10 ≒ 8×10^14 通り）。KV（D1）には ID のハッシュだけを置く（lid:<ハッシュ> → { v: 村人, at }）。
// 村人ごとに今の ID は 1 つ（lidv:<村人> → ハッシュ）。新しい ID を送ると前の ID は使えなくなる（その ID でログインした端末はそのまま）。
// POST /login/id { id } → { token, villager }：ID が合えば、専用のリンクと同じ印（me:）を新しく作って返す（サイトは ?me= の時と同じく端末に覚える）。
//   前からある専用のリンクの印（mev:）は消さない。まちがいは IP ごとに 15 分で LOGIN_TRIES 回まで（超えたら 429 wait）。全体でも 1 時間に LOGIN_ALL 回まで。ID はログに出さない
const LID_CHARS = 'abcdefghjkmnpqrstuvwxyz23456789', LID_LEN = 10;
const LOGIN_TRIES = 5, LOGIN_WINDOW = 15 * 60e3, LOGIN_ALL = 300;
export const LOGIN_LIMITS = { tries: LOGIN_TRIES, windowMin: LOGIN_WINDOW / 60e3, all: LOGIN_ALL, len: LID_LEN, chars: LID_CHARS };
export const normLoginId = (s) => String(s || '').normalize('NFKC').toLowerCase().replace(/[\s\-_ー・.]/g, '');
export const validLoginId = (s) => typeof s === 'string' && s.length === LID_LEN && [...s].every((c) => LID_CHARS.includes(c));
export function newLoginId() {
  let s = '';
  while (s.length < LID_LEN) for (const b of crypto.getRandomValues(new Uint8Array(16))) if (b < 248 && s.length < LID_LEN) s += LID_CHARS[b % 31]; // 248 = 31×8（かたよらないように）
  return s;
}
const lidHash = (id) => sha256Hex('lid:' + id);
export async function issueLoginId(env, villager, nowMs = Date.now()) {
  if (!validKey(villager)) throw new Error('bad villager');
  const kv = await kvOf(env, nowMs), id = newLoginId(), h = await lidHash(id);
  const old = await kv.get('lidv:' + villager);
  if (old) await kv.delete('lid:' + old);
  await kv.put('lid:' + h, JSON.stringify({ v: villager, at: new Date(nowMs).toISOString() }));
  await kv.put('lidv:' + villager, h);
  return id;
}
export async function loginId(request, env, nowMs = Date.now()) {
  const res = (o, status = 200) => cors(env, jsonRes(o, status));
  if (!(env.TOWN_KV || env.PLAY_DB)) return res({ error: 'off' }, 503);
  const kv = await kvOf(env, nowMs);
  const ip = String(request.headers.get('CF-Connecting-IP') || 'x');
  const fk = 'lgf:' + (await sha256Hex('ip:' + ip)).slice(0, 24), ak = 'lgf:all:' + Math.floor(nowMs / 3600e3);
  const f = await readJ(kv, fk, null), all = Number(await kv.get(ak)) || 0;
  const fails = f && nowMs - Number(f.at) < LOGIN_WINDOW ? Number(f.n) || 0 : 0;
  if (fails >= LOGIN_TRIES) return res({ error: 'wait', wait: Math.max(1, Math.ceil((Number(f.at) + LOGIN_WINDOW - nowMs) / 1000)) }, 429);
  if (all >= LOGIN_ALL) return res({ error: 'wait', wait: Math.max(1, Math.ceil((Math.floor(nowMs / 3600e3) + 1) * 3600 - nowMs / 1000)) }, 429);
  let body = null;
  try { body = await request.json(); } catch (e) { return res({ error: 'bad' }, 400); }
  const id = normLoginId(body && body.id);
  const d = validLoginId(id) ? await readJ(kv, 'lid:' + (await lidHash(id)), null) : null;
  if (!d || !validKey(d.v)) {
    await kv.put(fk, JSON.stringify({ n: fails + 1, at: fails ? Number(f.at) : nowMs }), { expirationTtl: LOGIN_WINDOW / 1000 });
    await kv.put(ak, String(all + 1), { expirationTtl: 7200 });
    return res({ error: 'nomatch', left: Math.max(0, LOGIN_TRIES - fails - 1) }, 401);
  }
  const tok = newMeToken();
  await kv.put('me:' + (await sha256Hex(tok)), JSON.stringify({ v: d.v, at: new Date(nowMs).toISOString(), by: 'id' }));
  return res({ token: tok, villager: d.v });
}

// ---------- 5) 自分の村人（DM で届く専用のリンク ?me=印）と遊びの記録 ----------
// 印は推測できない 32 字。KV には印のハッシュだけを置く（me:<ハッシュ> → { v: 村人, at }）。村人ごとに今の印は 1 つ（mev:<村人> → ハッシュ）。
// もう一度 DM すると新しい印を作り、前の印は消す（別の端末でつなぎ直す時）。公開リポジトリ・GitHub には印を渡さない。
// サイトは印を Authorization: Bearer <印> で送る：
//   GET  /me                 … { villager, date, day: { fish, chores, treasure }, settings: { oreMode }, choreTotal, treasure: { villager } | null, limits }
//   POST /me/settings        … { oreMode: 'self' | 'storage', birthday: 'MM-DD' }（誕生日など。鉱石の倉庫はなくした：前の画面が送る oreMode は受けるが、毎日の更新でどちらも自分で持つ扱い）
//   POST /play/fish          … { item, cm } 釣れた・{ miss: true } 逃げた。1 日 fishPerDay 回まで（Worker が数える）。魚と大きさは config.fishing の範囲か確かめる
//   POST /play/chore         … { kind: 'tree' | 'rock' | 'bush' | 'field' } 1 日 chorePerDay 回まで。みんなの合計（chore:<日付>）に 1 足す
//   POST /play/treasure      … その日の宝箱。まだだれも見つけていなければ、いちばん乗りとして記録（trs:<日付>）
// join.yml・sim 側が読む口（合言葉 DM_QUEUE_TOKEN）：
//   GET  /play/pull?days=3   … { settings: { 村人: {oreMode} }, days: { 日付: { 村人: {fish, chores, treasure, catches} } }, chores: { 日付: {...} }, treasure: { 日付: {villager, at} } }
// KV の書きこみ（無料は 1 日 1000 回）：遊び 1 回で 1〜2 回。1 日の記録は 8 日、宝の記録は 40 日で消える
const ME_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789';
const PLAY_DEF = { fishPerDay: 5, chorePerDay: 5, choreGoal: 300 };
const DAY_TTL = 8 * 86400, TRS_TTL = 40 * 86400;
const validKey = (k) => typeof k === 'string' && /^[A-Za-z0-9_-]{1,40}$/.test(k);
const validMe = (t) => typeof t === 'string' && /^[A-Za-z0-9]{32}$/.test(t);
// 誕生日 'MM-DD'（ありえない日は受け取らない。2/29 はよい）
const BD_DAYS = [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
// 見た目を変えた所（me.html の「見た目を変える」）。js/skingen.js の LOOK_PARTS と同じ値だけ通す。正しい項目だけの物を返す（{} も可）。変な形は null
const LOOK_OK = { sk: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9], hs: ['short', 'fshort', 'sidepart', 'spiky', 'curly', 'buzz', 'bald', 'bangs', 'bob', 'hime', 'semilong', 'long', 'longbangs', 'ponytail', 'twintail', 'bun', 'braid', 'braidf'], hc: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11], es: ['white', 'big', 'tall', 'dot', 'sleepy'], ec: [0, 1, 2, 3, 4, 5, 6, 7], br: ['normal', 'short', 'thick', 'light', 'none'], la: [0, 1], mo: ['line', 'smile', 'small', 'open', 'grin', 'tongue'], ch: ['none', 'pink', 'red', 'freckle', 'both'], fa: ['none', 'mustache', 'beard'], gs: ['none', 'std', 'round', 'square', 'thin', 'half', 'rimless', 'sun', 'heart', 'goggle', 'mono'], gl: [-1, 0, 1, 2, 3], ht: ['keep', 'none'] };
export function cleanLook(o) {
  if (!o || typeof o !== 'object' || Array.isArray(o) || Object.keys(o).length > 20) return null;
  const out = {};
  for (const [k, ok] of Object.entries(LOOK_OK)) if (k in o) { if (!ok.includes(o[k])) return null; out[k] = o[k]; }
  return out;
}
// キャラクターを作る（chara.html。js/charamake.js の cleanChara と同じ決まり。テストで同じか確かめる）。
//   { mbti: 16 タイプ | '?'（わからない）, hobbies: [一覧の趣味 3 つまで], job: 島の職業 | '', msg: 一覧のひとこと（20 字まで）| '', bd: 'MM-DD' | '', bdPub: true/false }。変な形は null
const CH_MBTI = ['INTJ', 'INTP', 'ENTJ', 'ENTP', 'INFJ', 'INFP', 'ENFJ', 'ENFP', 'ISTJ', 'ISFJ', 'ESTJ', 'ESFJ', 'ISTP', 'ISFP', 'ESTP', 'ESFP'];
const CH_JOBS = ['伐採', '採掘', '農業', '漁業', '牧場', '建築', '商い'];
export function cleanChara(o, C, cfg) {
  if (!o || typeof o !== 'object' || Array.isArray(o) || Object.keys(o).length > 10) return null;
  C = C || {};
  if (o.mbti !== '?' && !CH_MBTI.includes(o.mbti)) return null;
  const hb = Array.isArray(o.hobbies) ? o.hobbies : [];
  if (hb.length > 3 || new Set(hb).size !== hb.length || !hb.every((h) => typeof h === 'string' && (C.hobby || []).includes(h))) return null;
  const pf = ((cfg && cfg.profileFields) || []).find((x) => x && x.id === 'wantJob'), jobs = pf && Array.isArray(pf.options) && pf.options.length ? pf.options : CH_JOBS;
  if (o.job !== '' && !jobs.includes(o.job)) return null;
  if (o.msg !== '' && !(typeof o.msg === 'string' && [...o.msg].length <= 20 && (C.message || []).includes(o.msg))) return null; // 自由記入は受けない（一覧から選ぶ。悪口が入らない）
  if (o.bd !== '' && !validBirthday(o.bd)) return null;
  if (typeof o.bdPub !== 'boolean') return null;
  return { mbti: o.mbti, hobbies: hb.slice(), job: o.job, msg: o.msg, bd: o.bd, bdPub: o.bdPub };
}
export const validBirthday = (s) => { const m = typeof s === 'string' && /^(\d{2})-(\d{2})$/.exec(s); return !!m && +m[1] >= 1 && +m[1] <= 12 && +m[2] >= 1 && +m[2] <= BD_DAYS[+m[1] - 1]; };
export const jstDate = (ms = Date.now()) => new Date(ms + 9 * 3600e3).toISOString().slice(0, 10);
export function newMeToken() { return Array.from(crypto.getRandomValues(new Uint8Array(32)), (b) => ME_CHARS[b % ME_CHARS.length]).join(''); }
const siteOf = (env) => (env.SITE_ORIGIN || DEFAULT_SITE).replace(/\/+$/, '');
// 専用のリンク。?v=村人 も付けて、開くとその人の家にカメラが寄ってカードが開く（js/town.js の ?v=）。印は js/mine.js が覚えて URL から消す
// OG_PAGES（任意。例 "10"）：リンクの絵がちがう入口（サイトの i/0.html〜i/9.html）から 1 つをランダムにえらぶ。開くとすぐ島へ（?me= はそのまま）
const ogPage = (env, rnd = Math.random) => { const n = Math.floor(Number(env && env.OG_PAGES) || 0); return n > 0 ? 'i/' + Math.min(n - 1, Math.floor(rnd() * n)) : ''; }; // .html は付けない（12/19 本人：アドレスに .html を出さない。Pages は i/3 で i/3.html を返す）
export const meUrl = (env, tok, villager, rnd) => siteOf(env) + '/' + ogPage(env, rnd) + '?' + (validKey(villager) ? 'v=' + encodeURIComponent(villager) + '&' : '') + 'me=' + tok;
// 返事の文に専用のリンクを入れる（{me} があればそこ（2 つ目からは消す）、なければ最後の行に足す）
export function meText(text, url) {
  const s = String(text || '');
  if (!s.includes('{me}')) return `${s}\nあなた専用のリンク（開いた端末で、自分の村人として遊べます。人に教えないでね）→ ${url}`;
  const [a, ...b] = s.split('{me}');
  return a + url + b.join('');
}
// 専用のリンクを作れない時（ME_LINKS が off・KV の失敗）の家のリンク。tools/dm.js が送る house（https の URL）か、村人の ?v=
const okHouse = (u) => typeof u === 'string' && u.length <= 300 && /^https:\/\/[^\s{}<>"]+$/.test(u);
export function houseLink(env, it) {
  if (okHouse(it && it.house)) return it.house;
  return validKey(it && it.villager) ? siteOf(env) + '/?v=' + encodeURIComponent(it.villager) : '';
}
// 送る文：リンクは必ず 1 つ。専用のリンクが作れればそれ、作れなければ家のリンク（{me} は文に残さない）
export async function replyText(env, it, nowMs = Date.now()) {
  const text = String(it.text);
  let url = '';
  if (validKey(it.villager) && env.ME_LINKS !== 'off') {
    try { url = meUrl(env, await issueMe(env, it.villager, nowMs), it.villager); } catch (e) { console.log('DM：専用のリンクを作れませんでした（家のリンクにします）'); }
  }
  if (url) return meText(text, url);
  if (!text.includes('{me}')) return text;
  const [a, ...b] = text.split('{me}');
  return a + houseLink(env, it) + b.join('');
}
// 村人に新しい印を作る（前の印は消す）
export async function issueMe(env, villager, nowMs = Date.now()) {
  const kv = await kvOf(env, nowMs), tok = newMeToken(), h = await sha256Hex(tok);
  const old = await kv.get('mev:' + villager);
  if (old) await kv.delete('me:' + old);
  await kv.put('me:' + h, JSON.stringify({ v: villager, at: new Date(nowMs).toISOString() }));
  await kv.put('mev:' + villager, h);
  return tok;
}
async function whoIs(request, env) {
  const m = /^Bearer\s+(\S+)$/.exec(String(request.headers.get('Authorization') || ''));
  if (!m || !validMe(m[1]) || !(env.TOWN_KV || env.PLAY_DB)) return null;
  let d = null;
  try { const kv = await kvOf(env); d = JSON.parse((await kv.get('me:' + (await sha256Hex(m[1])))) || 'null'); } catch (e) { d = null; }
  return d && validKey(d.v) ? d.v : null;
}
// サイトの config（遊びの回数・釣りの決まり）。5 分おぼえておく
let siteCfg = { at: 0, v: null };
export function _resetSiteConfig() { siteCfg = { at: 0, v: null }; }
async function siteConfig(env, nowMs = Date.now()) {
  if (siteCfg.v && nowMs - siteCfg.at < 5 * 60e3) return siteCfg.v;
  const url = env.DM_CONFIG_URL || (env.SITE_ORIGIN || DEFAULT_SITE).replace(/\/+$/, '') + '/data/config.json';
  try { const r = await fetch(url, { cf: { cacheTtl: 300 } }); if (r.ok) { siteCfg = { at: nowMs, v: (await r.json()) || {} }; return siteCfg.v; } } catch (e) { /* 下へ */ }
  return siteCfg.v || {};
}
const limitsOf = (cfg) => ({ ...PLAY_DEF, ...((cfg && cfg.play) || {}) });
// 選ぶ言葉（サイトの js/choices.json。好きな食べ物 food・チャット board など）。自由記入は受け付けず、この一覧の中の言葉だけ。5 分おぼえておく
//   読めない時（前に読んだ物もない時）は null：食べ物・チャットは 503 choices で断る（一覧なしに自由な文を通さない）
let siteCh = { at: 0, v: null };
export function _resetSiteChoices() { siteCh = { at: 0, v: null }; }
async function siteChoices(env, nowMs = Date.now()) {
  if (siteCh.v && nowMs - siteCh.at < 5 * 60e3) return siteCh.v;
  const url = env.CHOICES_URL || (env.SITE_ORIGIN || DEFAULT_SITE).replace(/\/+$/, '') + '/js/choices.json';
  try { const r = await fetch(url, { cf: { cacheTtl: 300 } }); if (r.ok) { const j = await r.json(); if (j && typeof j === 'object') { siteCh = { at: nowMs, v: j }; return j; } } } catch (e) { /* 下へ */ }
  return siteCh.v || null;
}
export const inChoice = (C, kind, s) => !!(C && Array.isArray(C[kind]) && typeof s === 'string' && C[kind].includes(s.trim()));
// 釣れた物が config.fishing の決まりの中か（種類は海・夜の海・夜・宝・ごみのどれか、大きさは min〜bigMax）
export function fishOk(cfg, item, cm) {
  const FC = (cfg && cfg.fishing) || {}, H = (cfg && cfg.hours) || {};
  const lists = [FC.seaFish, FC.seaNightFish, H.nightFish, FC.fish, FC.treasure && FC.treasure.items, FC.junk && FC.junk.items].filter(Array.isArray);
  if (typeof item !== 'string' || !lists.some((l) => l.some(([k]) => k === item))) return false;
  if (!item.startsWith('fish_')) return cm == null || cm === 0;
  const sz = FC.sizes && FC.sizes[item];
  return !!sz && typeof cm === 'number' && cm >= sz.min && cm <= Math.max(sz.max, sz.bigMax || 0);
}
const CHORE_FIELD = { tree: 'wood', rock: 'stone', bush: 'berry', field: 'water' }; // field＝畑に水やり
const readJ = async (kv, k, d) => { try { return JSON.parse((await kv.get(k)) || 'null') || d; } catch (e) { return d; } };
const cors = (env, res) => {
  res.headers.set('Access-Control-Allow-Origin', env.SITE_ORIGIN || DEFAULT_SITE);
  res.headers.set('Access-Control-Allow-Headers', 'Authorization, Content-Type');
  res.headers.set('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.headers.set('Vary', 'Origin');
  return res;
};
// ---------- 書き込みの枠（無料の KV の書き込みは 1 日 1000 回、D1 は 1 日 10 万行。UTC の 0 時＝日本時間 9 時に戻る） ----------
// 遊び（/play/・/me/・/shop/・/mail/・/visit/・/box/）の記録は D1（PLAY_DB、表 play）に書く。入居の DM・専用のリンク・フォロワー数も同じ表（kvOf）。
// 移るまでの分：D1 に無いキーは KV から読む（KV へは書かない）。消した印は D1 に v = NULL で残す（KV の古い値が出てこないように）
// 遊びの書き込みは、1 日 PLAY_WRITE_MAX 回で止めて「きょうはここまで」（429 busy）を返す（D1 なら 8 万回、D1 が無い時は KV を守って 800 回）。
// 数え方：この Worker の中で数え、WC_FLUSH 回ごとに wc:<UTC の日付> に足す（数えるための書き込みは 20 回に 1 回。D1 があれば D1 に）。
// 読むのは 1 分に 1 回まで。いくつかの Worker が同時に足すと少し数えもれるので、上限は枠より少なめにしてある
const PLAY_WRITE_MAX_KV = 800, PLAY_WRITE_MAX_D1 = 80000, WC_FLUSH = 20, WC_READ_MS = 60e3;
const PLAY_TABLE = 'CREATE TABLE IF NOT EXISTS play (k TEXT PRIMARY KEY, v TEXT, exp INTEGER, at INTEGER) WITHOUT ROWID';
let playTableOk = false;
export function _resetPlayTable() { playTableOk = false; }
// D1 を KV と同じ形（get・put・delete・list）で使う。kv は読むだけ（D1 に無いキーの分）
//   kvRead: false … KV を読まない（D1 だけ。KV の中身を D1 に写し終わってから）
//   kvWrite: true … KV にも同じ物を書く（STORE_MODE 'dual'。KV の書き込みが失敗しても D1 の分は止めない）
export function playStore(db, kv, nowMs = Date.now(), { listKv = true, kvRead = true, kvWrite = false } = {}) {
  const alive = (r) => r && r.v != null && (r.exp == null || r.exp > nowMs);
  const upsert = (k, v, exp) => db.prepare('INSERT INTO play (k, v, exp, at) VALUES (?1, ?2, ?3, ?4) ON CONFLICT(k) DO UPDATE SET v = excluded.v, exp = excluded.exp, at = excluded.at').bind(k, v, exp, nowMs).run();
  const rkv = kvRead ? kv : null, wkv = kvWrite ? kv : null;
  const mirror = async (fn) => { try { await fn(); } catch (e) { console.log('store：KV に写せませんでした（D1 には書きました）', String(e && e.message || e).slice(0, 120)); } };
  return {
    async get(k) {
      const r = await db.prepare('SELECT v, exp FROM play WHERE k = ?1').bind(k).first();
      if (r) return alive(r) ? r.v : null;
      return rkv ? rkv.get(k) : null;
    },
    async put(k, v, o = {}) {
      const exp = o && o.expirationTtl ? nowMs + Number(o.expirationTtl) * 1000 : o && o.expiration ? Number(o.expiration) * 1000 : null;
      await upsert(k, String(v), exp);
      if (wkv) await mirror(() => wkv.put(k, String(v), o));
    },
    async delete(k) { await upsert(k, null, null); if (wkv) await mirror(() => wkv.delete(k)); },
    async list({ prefix = '', limit = 1000 } = {}) {
      const rs = (await db.prepare('SELECT k, v, exp FROM play WHERE k >= ?1 AND k < ?2').bind(prefix, prefix + '\u{10FFFF}').all()).results || [];
      const seen = new Set(), names = [];
      for (const r of rs) { if (!String(r.k).startsWith(prefix)) continue; seen.add(r.k); if (alive(r)) names.push(r.k); }
      if (rkv && listKv) { let cur; do { const l = await rkv.list({ prefix, cursor: cur }); for (const x of l.keys || []) if (!seen.has(x.name)) { seen.add(x.name); names.push(x.name); } cur = l.list_complete ? null : l.cursor; } while (cur); }
      names.sort();
      return { keys: names.slice(0, limit).map((name) => ({ name })), list_complete: true };
    },
    async scan(prefix) { // prefix で始まる物を中身ごと [[キー, 値]]（D1 だけ。読み出しは 1 回。4桁くじの集計）
      const rs = (await db.prepare('SELECT k, v, exp FROM play WHERE k >= ?1 AND k < ?2').bind(prefix, prefix + '\u{10FFFF}').all()).results || [];
      return rs.filter((r) => alive(r) && String(r.k).startsWith(prefix)).map((r) => [String(r.k), r.v]);
    },
  };
}
// どこに読み書きするか（vars.STORE_MODE）。入れていない時は今までと同じ 'd1kv'
//   'kv'   … KV だけ（D1 に移る前の動き。戻す時用）
//   'dual' … D1 と KV の両方に書く。読むのは D1（無ければ KV）
//   'd1kv' … D1 に書く。読むのは D1（無ければ KV）＝ 2026-11-30 からの本番の動き（既定）
//   'd1'   … D1 だけ（KV は読みも書きもしない。KV の中身を D1 に写し終わってから）
// PLAY_DB が無ければいつも 'kv'。TOWN_KV が無ければ 'kv'・'dual'・'d1kv' は 'd1' と同じ
export const STORE_MODES = ['kv', 'dual', 'd1kv', 'd1'];
export function storeMode(env) {
  if (!env.PLAY_DB) return 'kv';
  const m = STORE_MODES.includes(env.STORE_MODE) ? env.STORE_MODE : 'd1kv';
  return !env.TOWN_KV && m !== 'd1' ? 'd1' : m;
}
async function storeOf(env, nowMs, opt = {}) {
  const mode = storeMode(env);
  if (mode === 'kv') return env.TOWN_KV || null;
  if (!playTableOk) { await env.PLAY_DB.prepare(PLAY_TABLE).run(); playTableOk = true; }
  return playStore(env.PLAY_DB, mode === 'd1' ? null : env.TOWN_KV, nowMs, { ...opt, kvWrite: mode === 'dual' });
}
// 遊び以外（入居の DM の dmq:・rcv:、専用のリンクの me:・mev:、フォロワー数の stats・counts、lastDispatch）も D1 の同じ表に書く（2026-11-30。
// KV の 1 日 1000 回の書き込みを使い切ると、入居の DM が積めず返事が止まったため）。KV は読むだけ（D1 に無いキーの分）。PLAY_DB が無い時だけ KV に書く
//   どちらに読み書きするかは STORE_MODE（上の storeMode）
export async function kvOf(env, nowMs = Date.now(), opt = {}) {
  return storeOf(env, nowMs, opt);
}
// 古くなった遊びの記録を D1 から消す（1 日 1 回、cron から）。消した印（v = NULL）は残す
export async function playCleanup(env, nowMs = Date.now()) {
  if (!env.PLAY_DB) return 0;
  await env.PLAY_DB.prepare(PLAY_TABLE).run();
  const r = await env.PLAY_DB.prepare('DELETE FROM play WHERE v IS NOT NULL AND exp IS NOT NULL AND exp < ?1').bind(nowMs).run();
  try { await env.PLAY_DB.prepare('DELETE FROM raid_run WHERE at < ?1').bind(nowMs - 30 * 86400e3).run(); } catch (e) { /* レイドの表がまだない */ }
  return (r && r.meta && r.meta.changes) || 0;
}
let wc = { date: '', base: 0, local: 0, readAt: 0 };
export function _resetWriteCount() { wc = { date: '', base: 0, local: 0, readAt: 0 }; }
const utcDate = (ms) => new Date(ms).toISOString().slice(0, 10);
export async function playWrites(kv, nowMs = Date.now()) {
  const d = utcDate(nowMs);
  if (wc.date !== d) wc = { date: d, base: 0, local: 0, readAt: 0 };
  if (nowMs - wc.readAt >= WC_READ_MS) { wc.base = Number(await kv.get('wc:' + d)) || 0; wc.readAt = nowMs; }
  return wc.base + wc.local;
}
async function addPlayWrites(kv, n, nowMs) {
  if (!n) return;
  await playWrites(kv, nowMs);
  wc.local += n;
  if (wc.local < WC_FLUSH) return;
  const d = wc.date, cur = Number(await kv.get('wc:' + d)) || 0, next = cur + wc.local + 1; // +1 は、この書き込みの分
  try { await kv.put('wc:' + d, String(next), { expirationTtl: 2 * 86400 }); } catch (e) { /* 上限に当たった時など。数えるのは次に */ }
  wc = { date: d, base: next, local: 0, readAt: nowMs };
}
// 書いた回数を数える KV（put・delete を数える）
const countingKv = (kv) => {
  const o = { n: 0, get: (...a) => kv.get(...a), list: (...a) => kv.list(...a) };
  o.put = async (...a) => { o.n++; return kv.put(...a); };
  o.delete = async (...a) => { o.n++; return kv.delete(...a); };
  return o;
};
const BUSY = { error: 'busy', message: 'きょうの遊びはここまで（島の受け口の書き込みが 1 日の上限に近いため）。日本時間の朝 9 時にまた遊べます' };
export async function playApi(request, env, nowMs = Date.now()) {
  const path = new URL(request.url).pathname;
  if (!env.TOWN_KV && !env.PLAY_DB) return playCore(request, env, nowMs);
  const store = await storeOf(env, nowMs), max = storeMode(env) === 'kv' ? PLAY_WRITE_MAX_KV : PLAY_WRITE_MAX_D1;
  if (!store) return playCore(request, env, nowMs);
  if (path === '/play/pull' || path === '/staff/put' || request.method !== 'POST') return playCore(request, { ...env, PLAY_STORE: store }, nowMs); // 読むだけ・合言葉の口は数えない
  if ((await playWrites(store, nowMs)) >= max) return cors(env, jsonRes(BUSY, 429));
  const ck = countingKv(store);
  const r = await playCore(request, { ...env, PLAY_STORE: ck }, nowMs);
  if (r.status === 400) await noteSuspect(ck, request, env, path, r, nowMs); // チート疑い（ふつうの画面からは来ない頼み）
  await addPlayWrites(store, ck.n, nowMs);
  return r;
}
// ---------- チート疑い（管理者の画面の「チート疑い」。js/playtime.js） ----------
// ふつうの画面からは送られない形の頼み（決まりの外の魚・大きさ、ない種類のおてつだい、ない頼み、形のおかしい飾りの並べ方、
// ない階・道の探索、寄贈できない物）が来たら、その村人の sus:<村人> に残す。材料が足りない（cannot）・回数切れ（limit）は
// 画面が古いだけでも起きるので数えない。書き込みを使いすぎないよう、1 人 1 日 SUS_PER_DAY 回まで（それより多い分は数えない）
//   GET /play/suspects … 管理者用の村人（staff）だけ。[{ v, n, days: { 日付: 回数 }, last: [{ at, path, error }] }]（新しい順）
export const SUS_PER_DAY = 5;
export const SUS_ERRORS = ['bad catch', 'bad kind', 'bad op', 'bad layout', 'bad floor', 'bad path', 'bad item', 'bad score', 'bad damage', 'bad time'];
async function noteSuspect(kv, request, env, path, r, nowMs) {
  try {
    const j = await r.clone().json().catch(() => ({}));
    const error = String((j && j.error) || '');
    if (!SUS_ERRORS.includes(error)) return;
    const v = await whoIs(request, env); if (!v) return;
    const date = jstDate(nowMs), k = 'sus:' + v;
    const s = await readJ(kv, k, { n: 0, days: {}, last: [] });
    s.days = s.days && typeof s.days === 'object' ? s.days : {};
    if ((s.days[date] || 0) >= SUS_PER_DAY) return;
    s.n = (s.n || 0) + 1; s.days[date] = (s.days[date] || 0) + 1;
    const ds = Object.keys(s.days).sort(); while (ds.length > 30) delete s.days[ds.shift()]; // 日ごとは 30 日分だけ
    s.last = [{ at: new Date(nowMs).toISOString(), path: String(path).slice(0, 30), error }, ...(Array.isArray(s.last) ? s.last : [])].slice(0, 10);
    await kv.put(k, JSON.stringify(s));
  } catch (e) { /* 残せなくても、頼みの答えはそのまま */ }
}
async function playCore(request, env, nowMs = Date.now()) {
  const url = new URL(request.url), path = url.pathname, kv = env.PLAY_STORE || env.TOWN_KV; // 遊びの記録（D1、無ければ KV）。専用のリンク（me:）は whoIs が D1→KV の順で読む
  if (!kv) return jsonRes({ error: 'no kv' }, 503);
  if (path === '/play/pull') {
    if (!dmAuth(request, env)) return jsonRes({ error: 'forbidden' }, 403);
    const n = Math.min(8, Math.max(1, Number(url.searchParams.get('days')) || 3));
    const dates = Array.from({ length: n }, (_, i) => jstDate(nowMs - i * 86400e3));
    const out = { settings: {}, days: {}, chores: {}, treasure: {} };
    const each = async (prefix, fn) => { let cur; do { const l = await kv.list({ prefix, cursor: cur }); for (const k of l.keys || []) await fn(k.name); cur = l.list_complete ? null : l.cursor; } while (cur); };
    await each('set:', async (k) => { out.settings[k.slice(4)] = await readJ(kv, k, {}); });
    await each('dgr:', async (k) => { const j = (await readJ(kv, k, {})).job, w = k.slice(4); if (DG_JOBS.includes(j) && validKey(w)) (out.settings[w] = out.settings[w] || {}).cls = j; }); // えらんだクラス（村人カードとページに出す）
    for (const d of dates) {
      out.days[d] = {};
      await each(`pd:${d}:`, async (k) => { out.days[d][k.slice(4 + d.length)] = await readJ(kv, k, {}); });
      // 野菜畑（村人ごとのキー gd:<日付>:<村人>）を、その村人の farm と gains に入れる（キーの村人の分だけ）
      await each(`gd:${d}:`, async (k) => {
        const w = k.slice(4 + d.length); if (!validKey(w)) return;
        const gd = await gdRead(kv, k), at = () => (out.days[d][w] = out.days[d][w] || {});
        for (const o of gd.ops) if (o && o.who === w) { const { who, ...rest } = o; (at().farm = at().farm || []).push(rest); }
        for (const g of gd.gains) if (g && g.who === w && g.op) (at().gains = at().gains || []).push(g.op);
      });
      const c = await readJ(kv, 'chore:' + d, null); if (c) out.chores[d] = c;
      const t = await readJ(kv, 'trs:' + d, null); if (t) out.treasure[d] = t;
    }
    await pullHome(kv, dates, out, each); // 手紙と家の飾り（6)）
    await pullVisits(kv, dates, out, each); // 遊びに行く（7)）
    await pullShop(kv, dates, out, each); // 工房（8)）
    await pullDonate(kv, dates, out, each); // 博物館の寄贈（5.6)）
    return jsonRes(out);
  }
  // 管理者用の村人（tools/staff.js）：公開のファイルには書かないので、毎日の更新・受付がここに置く。本人の /me だけが受け取る
  //   POST /staff/put（合言葉 DM_QUEUE_TOKEN）… { items: { 村人: { villager, life, results } } }
  if (path === '/staff/put') {
    if (!dmAuth(request, env)) return jsonRes({ error: 'forbidden' }, 403);
    let body = null;
    try { body = await request.json(); } catch (e) { return jsonRes({ error: 'bad json' }, 400); }
    let n = 0;
    for (const [k, d] of Object.entries((body && body.items) || {}).slice(0, 5)) if (validKey(k) && d && typeof d === 'object') { await kv.put('staff:' + k, JSON.stringify(d)); n++; }
    return jsonRes({ put: n });
  }
  if (path === '/board/list' && request.method === 'GET') { // 掲示板を読むだけ（つながっていない人も。6.5)）
    // 30 秒は Cloudflare の場所ごとのキャッシュ（Cache API）から返す：みんなが 2 分ごとに読んでも KV の読み出しが増えすぎない（書き込みは 0）
    const cache = typeof caches !== 'undefined' && caches.default ? caches.default : null, ck = new Request(new URL('/board/list', request.url).href);
    if (cache) { const hit = await cache.match(ck).catch(() => null); if (hit) return hit; }
    const posts = await boardRead(kv, nowMs, await siteConfig(env, nowMs), false);
    const r = cors(env, jsonRes({ posts })); r.headers.set('Cache-Control', 'public, max-age=30');
    if (cache) await cache.put(ck, r.clone()).catch(() => {});
    return r;
  }
  if (path === '/play/arcade/top' && request.method === 'GET') return arcadeTop(request, env, kv); // ゲーセンのみんなのランキング（だれでも読める・60 秒キャッシュ）
  if (path === '/play/mayor/pledges' && request.method === 'GET') { // 村長の立候補者の意気込み（ログインしていない人も読める・票のことは返さない）
    const [o, st] = await mayorPublic(env, await siteConfig(env, nowMs), nowMs);
    const r = cors(env, jsonRes(o, st)); if (st === 200) r.headers.set('Cache-Control', 'public, max-age=60');
    return r;
  }
  const v = await whoIs(request, env);
  if (!v) return cors(env, jsonRes({ error: 'unknown link' }, 401));
  const date = jstDate(nowMs), cfg = await siteConfig(env, nowMs), L = limitsOf(cfg);
  const dk = `pd:${date}:${v}`;
  const day = await readJ(kv, dk, { fish: 0, chores: 0, treasure: false, catches: [] });
  let body = {};
  if (request.method === 'POST') { try { body = (await request.json()) || {}; } catch (e) { return cors(env, jsonRes({ error: 'bad json' }, 400)); } }
  const res = (o, s = 200) => cors(env, jsonRes(o, s));
  if (path.startsWith('/shop/') || path.startsWith('/box/')) return shopApi(path, request, body, { kv, v, date, cfg, nowMs, res, env }); // 工房（8)）
  if (path.startsWith('/visit/')) return visitApi(path, request, body, { kv, v, date, cfg, nowMs, res }); // 遊びに行く（7)）
  if (path.startsWith('/board/')) return boardApi(path, request, body, { kv, env, v, date, cfg, nowMs, res }); // 掲示板（6.5)）
  if (path.startsWith('/mail/') || path === '/me/decor') return homeApi(path, request, body, { kv, env, v, date, cfg, nowMs, res }); // 手紙と家の飾り（6)）
  // 最後にログインした時（サイトを専用のリンクの印つきで開くと /me が呼ばれる）。書き込みを減らすため 30 分に 1 回だけ書く
  //   GET /play/seen?k=村人 … 管理者用の村人（staff）だけ。{ at: ISO か null }（村人のページに管理者だけ出す）
  // POST /dm/resend { v } … 管理者用の村人（staff）だけ。その村人にログイン用の ID を DM でその場で送り直す（4.6.1)）
  if (path === '/dm/resend') {
    if (request.method !== 'POST') return res({ error: 'method' }, 405);
    if (!(await readJ(kv, 'staff:' + v, null))) return res({ error: 'forbidden' }, 403);
    try { const [o, s] = await dmResend(env, body && body.v, nowMs); return res(o, s); } catch (e) { console.log('DM：送り直しに失敗', String(e && e.message || e).slice(0, 200)); return res({ error: 'fail' }, 500); }
  }
  if (path === '/play/seen' && request.method === 'GET') {
    if (!(await readJ(kv, 'staff:' + v, null))) return res({ error: 'forbidden' }, 403);
    const k = url.searchParams.get('k') || '';
    if (!validKey(k)) return res({ error: 'bad key' }, 400);
    const at = Number(await readJ(kv, 'ls:' + k, 0)) || 0;
    return res({ at: at ? new Date(at).toISOString() : null });
  }
  if (path === '/me' && request.method === 'GET') {
    const ls = Number(await readJ(kv, 'ls:' + v, 0)) || 0;
    if (nowMs - ls > 30 * 60e3) await kv.put('ls:' + v, String(nowMs));
    const staff = await readJ(kv, 'staff:' + v, null); // 管理者用の村人だけ：自分の村人の行・暮らし（公開のファイルにはいない）
    const likes = staff || advOpen(cfg) ? await likesNow(kv, cfg, nowMs) : null; // 冒険の「いいね応援」（読むのは 1 回だけ増える。冒険を出していない間は読まない）
    return res({ ...(staff ? { staff } : {}), ...(likes && Object.keys(likes).length ? { likes } : {}), villager: v, date, day: { fish: day.fish, chores: day.chores, treasure: !!day.treasure, box: day.box || 0, legend: day.legend || [], ...(day.explore ? { explore: day.explore } : {}) }, catches: day.catches || [], settings: await readJ(kv, 'set:' + v, {}), choreTotal: (await readJ(kv, 'chore:' + date, {})).total || 0, treasure: await readJ(kv, 'trs:' + date, null), limits: L });
  }
  // プレイ時間（覚醒など、のちの役職で使う）。ランキングは出さない
  //   POST /play/ping  … { min: 1〜30 }。サイトを開いて画面が表に出ていた分を、画面が 15〜30 分ためてから送る。前の ping からの時間より多くは数えない
  //   GET  /play/time  … 管理者用の村人（staff）だけ。みんなのプレイ時間 [{ v, total, days: { 日付: 分 } }]（多い順）
  if (path === '/play/time' && request.method === 'GET') {
    if (!(await readJ(kv, 'staff:' + v, null))) return res({ error: 'forbidden' }, 403);
    const list = await kv.list({ prefix: 'pt:', limit: 1000 }), rows = [];
    for (const k of list.keys || []) { const d = await readJ(kv, k.name, null); if (d) rows.push({ v: k.name.slice(3), total: d.total || 0, days: d.days || {} }); }
    rows.sort((x, y) => y.total - x.total);
    return res({ rows, date });
  }
  if (path === '/play/suspects' && request.method === 'GET') {
    if (!(await readJ(kv, 'staff:' + v, null))) return res({ error: 'forbidden' }, 403);
    const list = await kv.list({ prefix: 'sus:', limit: 1000 }), rows = [];
    for (const k of list.keys || []) { const d = await readJ(kv, k.name, null); if (d && d.n) rows.push({ v: k.name.slice(4), n: d.n, days: d.days || {}, last: Array.isArray(d.last) ? d.last : [] }); }
    rows.sort((x, y) => String((y.last[0] || {}).at || '').localeCompare(String((x.last[0] || {}).at || '')));
    return res({ rows, date });
  }
  if (path === '/play/donate' && request.method === 'GET') return donateApi(request, body, { kv, env, v, date, cfg, nowMs, res }); // 博物館の寄贈（5.6)）
  if (path === '/play/farm' && request.method === 'GET') return farmApi(request, body, { kv, env, v, date, cfg, nowMs, day, dk, res }); // 野菜畑（5.7)）
  if (path === '/play/mayor') return mayorApi(request, body, { kv, env, v, date, cfg, nowMs, res }); // 村長の投票（D1 だけ。みんなには config.mayorVote.on）
  if (path === '/play/raid') return raidApi(request, body, { kv, env, v, date, cfg, nowMs, res }); // レイド（みんなで 1 体のボス。D1 だけ。みんなには config.adventure.raid）
  if (path === '/play/coin') return coinApi(request, body, { kv, env, v, cfg, nowMs, day, dk, res }); // 島コイン（config.coin）
  if (path === '/play/care') return careApi(request, body, { kv, env, v, cfg, nowMs, day, dk, res }); // 村人のお世話（ためし・管理者だけ。config.care）
  if (request.method !== 'POST') return res({ error: 'method' }, 405);
  if (path === '/play/arcade/score') return arcadeScore(request, body, { kv, v, date, nowMs, res }); // ゲーセンの記録（最高記録を上げた時だけ書く）
  if (path === '/play/dungeon') return dungeonRec(body, { request, kv, env, v, date, cfg, nowMs, res }); // 冒険の最高階・ドロップ（10 階ごとのまとめ 1 回。みんなには config.adventure.on）
  if (path === '/me/settings') {
    // 鉱石の持ち方（oreMode）と誕生日（birthday 'MM-DD'）。片方だけでもよい。送った項目が変な値なら 400
    //   倉庫はなくした（2026-12-11）。新しい画面は oreMode を送らない。古い画面の storage は受けるが、tools/play.js・oremode.js が自分で持つ扱いにする
    // 好きな食べ物（food：文字だけ 10 文字まで）と MBTI（mbti：16 タイプ）も。変わっていない項目は送らなくてよい
    // 性別（gender：m 男の子・f 女の子・s ひみつ。遊ぶの画面から）も。どれを送っても KV に書くのは 1 回だけ
    // 見た目（look：{ sk, hs, hc, … }。js/skingen.js の LOOK_PARTS と同じ値だけ。{} はもとの見た目に戻す）も
    // キャラクターを作る（chara：js/charamake.js。今は管理者だけ。みんなには config.charaMake.on）。作った時刻 chara.at が「作り終えた」しるし
    const hasOre = 'oreMode' in body, hasBd = 'birthday' in body, hasFood = 'food' in body, hasMbti = 'mbti' in body, hasGender = 'gender' in body, hasLook = 'look' in body, hasChara = 'chara' in body;
    if (!hasOre && !hasBd && !hasFood && !hasMbti && !hasGender && !hasLook && !hasChara) return res({ error: 'nothing to save' }, 400);
    const look = hasLook ? cleanLook(body.look) : null;
    if (hasLook && !look) return res({ error: 'bad look' }, 400);
    let chara = null;
    if (hasChara) {
      if (!(cfg && cfg.charaMake && cfg.charaMake.on) && !(await readJ(kv, 'staff:' + v, null))) return res({ error: 'forbidden' }, 403);
      const C = await siteChoices(env, nowMs);
      if (!C) return res({ error: 'choices' }, 503);
      chara = cleanChara(body.chara, C, cfg);
      if (!chara) return res({ error: 'bad chara' }, 400);
      if (hasBd && !(chara.bdPub && chara.bd === body.birthday)) return res({ error: 'bad birthday' }, 400); // 公開しない誕生日は birthday に入れない（公開のデータに出さない）
    }
    if (hasGender && !['m', 'f', 's'].includes(body.gender)) return res({ error: 'bad gender' }, 400);
    if (hasOre && !['self', 'storage'].includes(body.oreMode)) return res({ error: 'bad oreMode' }, 400);
    if (hasBd && !validBirthday(body.birthday)) return res({ error: 'bad birthday' }, 400);
    if (hasFood) { // 好きな食べ物は一覧（js/choices.json の food）から選んだ物だけ
      const C = await siteChoices(env, nowMs);
      if (!C) return res({ error: 'choices' }, 503);
      if (!inChoice(C, 'food', body.food)) return res({ error: 'bad food' }, 400);
    }
    if (hasMbti && !(typeof body.mbti === 'string' && /^[EI][NS][TF][JP]$/.test(body.mbti))) return res({ error: 'bad mbti' }, 400);
    const nowIso = new Date(nowMs).toISOString();
    const s0 = await readJ(kv, 'set:' + v, {});
    if ((!hasOre || s0.oreMode === body.oreMode) && (!hasBd || s0.birthday === body.birthday) && (!hasFood || s0.food === body.food) && (!hasMbti || s0.mbti === body.mbti) && (!hasGender || s0.gender === body.gender) && (!hasLook || JSON.stringify(s0.look || {}) === JSON.stringify(look)) && !hasChara) return res({ settings: s0 }); // 同じ値なら書かない（キャラを作った時はいつも書く：作り終えたしるし）
    const s = { ...s0, at: nowIso };
    if (hasOre) { s.oreMode = body.oreMode; s.oreAt = nowIso; }
    if (hasBd) { s.birthday = body.birthday; s.birthdayAt = nowIso; }
    if (hasFood) { s.food = body.food; s.foodAt = nowIso; }
    if (hasMbti) { s.mbti = body.mbti; s.mbtiAt = nowIso; }
    if (hasGender) { s.gender = body.gender; s.genderAt = nowIso; }
    if (hasLook) { s.look = look; s.lookAt = nowIso; }
    if (hasChara) { s.chara = { ...chara, at: nowIso }; if (!chara.bdPub && s.birthday) { delete s.birthday; delete s.birthdayAt; } } // 誕生日を公開しない時は、前に公開した誕生日も消す
    await kv.put('set:' + v, JSON.stringify(s)); // 書き込みは保存 1 回につき 1 回だけ
    return res({ settings: s });
  }
  if (path === '/play/ping') {
    const pt = await readJ(kv, 'pt:' + v, { total: 0, days: {}, last: 0 });
    const want = Math.max(0, Math.min(30, Math.floor(Number(body.min) || 0))); // 書き込みを減らすため、画面は 15〜30 分ためてから送る
    const since = pt.last ? Math.floor((nowMs - pt.last) / 60e3 + 0.25) : 30; // 前の ping から何分たったか（少しの遅れは 1 分に入れる）
    const add = Math.min(want, since);
    if (add > 0) {
      pt.total = (pt.total || 0) + add; pt.days = pt.days || {}; pt.days[date] = (pt.days[date] || 0) + add; pt.last = nowMs;
      const ds = Object.keys(pt.days).sort(); while (ds.length > 60) delete pt.days[ds.shift()]; // 日ごとは 60 日分だけ
      await kv.put('pt:' + v, JSON.stringify(pt));
    }
    return res({ add, today: (pt.days || {})[date] || 0 });
  }
  if (path === '/play/fish') {
    if (day.fish >= L.fishPerDay) return res({ error: 'limit', day }, 429);
    if (body.rare) { // レア狙い（テスト）：{ rare: 'peek' } で今の回の魚を見る（書かない）→ { rare: true, ok } で釣れた・逃げた。魚はここで決める。ストーンは出さない
      const rod = toolLv(await wsLife(kv, env, v, nowMs, cfg), 'rod'), pick = rarePick(cfg, await rareRnd(env, v, date, day.fish || 0), rod);
      if (body.rare === 'peek') return res({ rare: pick, rod });
      day.fish++;
      if (body.ok === true) { (day.catches = day.catches || []).push([pick.item, pick.cm]); dayGain(day, [[pick.item, 1]], 'fish', nowMs); }
      const mis = dayMissions(day, cfg, nowMs);
      await kv.put(dk, JSON.stringify(day), { expirationTtl: DAY_TTL });
      return res({ day: { fish: day.fish, chores: day.chores, treasure: !!day.treasure }, catches: day.catches || [], rare: { ...pick, ok: body.ok === true }, legend: null, stone: null, ...(mis.length ? { missionsGot: mis } : {}) });
    }
    const miss = body.miss === true;
    if (!miss && !fishOk(cfg, body.item, body.cm)) return res({ error: 'bad catch' }, 400);
    day.fish++;
    let legend = null, stone = null;
    if (!miss) {
      (day.catches = day.catches || []).push([body.item, body.cm ?? 0]);
      const rnd = wsRnd(env), st = await wsStats(kv, env, v, nowMs, cfg);
      legend = rollLegend(cfg, 'fish', rnd, gearBoost(st, 'fish')); // 激レア（ここで決める。画面は決めない。くらしの「釣りで良い物」で少し出やすい）
      if (legend) (day.legend = day.legend || []).push(legend);
      // 12/10 本人「釣りで石（ストーン）が釣れるのはやめる」：釣りではストーンを出さない（宝探しは今のまま）
    }
    if (!miss) dayGain(day, [[body.item, 1], ...(legend ? [[legend, 1]] : [])], 'fish', nowMs, stone ? [stone] : []); // 持ち物へ（工房 8)）。その日の記録といっしょに 1 回で書く
    const mis = dayMissions(day, cfg, nowMs); // 島コインのミッション（同じ書き込みに入る）
    await kv.put(dk, JSON.stringify(day), { expirationTtl: DAY_TTL });
    return res({ day: { fish: day.fish, chores: day.chores, treasure: !!day.treasure }, catches: day.catches || [], legend, stone, ...(mis.length ? { missionsGot: mis } : {}) });
  }
  if (path === '/play/chore') {
    const f = CHORE_FIELD[body.kind];
    if (!f) return res({ error: 'bad kind' }, 400);
    if (day.chores >= L.chorePerDay) return res({ error: 'limit', day }, 429);
    day.chores++;
    let box = day.chores === L.chorePerDay ? 1 : 0; // 1 日の回数をぜんぶした日は宝箱 1 つ
    if (box) { const st = await wsStats(kv, env, v, nowMs, cfg); if (st.sum.chore && wsRnd(env)() < gearBoost(st, 'chore') - 1) box = 2; } // くらしの「おてつだいの報酬」でもう 1 つ
    if (box) { day.box = (day.box || 0) + box; dayGain(day, [['treasure_box', box]], 'chore', nowMs); }
    let bonus = null; // 道具のレベル（テスト）：斧・つるはし・じょうろが Lv2 からは、その素材がおまけで（Lv − 1）個
    const TC = TOOL_CHORE[body.kind];
    if (TC) { const ex = toolFx(cfg, TC[0], toolLv(await wsLife(kv, env, v, nowMs, cfg), TC[0])).extra; if (ex > 0) { bonus = [TC[1], ex]; dayGain(day, [bonus], 'chore', nowMs); } }
    const mis = dayMissions(day, cfg, nowMs); // 島コインのミッション
    await kv.put(dk, JSON.stringify(day), { expirationTtl: DAY_TTL });
    const c = await readJ(kv, 'chore:' + date, { wood: 0, stone: 0, berry: 0, water: 0, total: 0 });
    c[f] = (c[f] || 0) + 1; c.total = (c.total || 0) + 1; // 同じ時に押した人がいると 1 つ数えもれることがある（KV は足し算を守らない）
    await kv.put('chore:' + date, JSON.stringify(c), { expirationTtl: DAY_TTL });
    return res({ day: { fish: day.fish, chores: day.chores, treasure: !!day.treasure }, choreTotal: c.total, box, ...(bonus ? { bonus } : {}), ...(mis.length ? { missionsGot: mis } : {}) });
  }
  if (path === '/play/treasure') {
    let t = await readJ(kv, 'trs:' + date, null), first = false;
    if (!t) { t = { villager: v, at: new Date(nowMs).toISOString() }; await kv.put('trs:' + date, JSON.stringify(t), { expirationTtl: TRS_TTL }); first = true; }
    let got = null, tier = null, legend = null, stone = null, mis = [];
    if (!day.treasure) { // 掘った人は（いちばんでなくても）その場で宝箱を開ける。中身（宝箱の段の抽選）とまれな激レアはここで決め、持ち物には中身が入る
      day.treasure = true;
      const st = await wsStats(kv, env, v, nowMs, cfg);
      legend = rollLegend(cfg, 'treasure', wsRnd(env));
      if (legend) (day.legend = day.legend || []).push(legend);
      let g = rollBox(cfg, wsRnd(env));
      const up = (gearBoost(st, 'dig') - 1) + (gearBoost(st, 'u_gold') - 1); // くらしの「宝探しで良い物」・黄金の手で段が 1 つ上がることがある
      if (up > 0 && wsRnd(env)() < up) g = bumpBox(cfg, g, wsRnd(env));
      got = [g.item, g.n]; tier = g.tier;
      stone = wsStone(cfg, st, 'treasure', wsRnd(env));
      dayGain(day, [got, ...(legend ? [[legend, 1]] : [])], 'treasure', nowMs, stone ? [stone] : []);
      mis = dayMissions(day, cfg, nowMs); // 島コインのミッション
      await kv.put(dk, JSON.stringify(day), { expirationTtl: DAY_TTL });
    }
    return res({ first, treasure: t, day: { fish: day.fish, chores: day.chores, treasure: true }, box: 0, got, tier, legend, stone, ...(mis.length ? { missionsGot: mis } : {}) });
  }
  if (path === '/play/explore') return exploreApi(body, { kv, env, v, date, cfg, nowMs, day, dk, res });
  if (path === '/play/farm') return farmApi(request, body, { kv, env, v, date, cfg, nowMs, day, dk, res }); // 野菜畑（5.7)）
  if (path === '/play/trade' && !(cfg.market && cfg.market.on) && !(await readJ(kv, 'staff:' + v, null))) return res({ error: 'トレードはまだ準備中です' }, 403); // まだテスト中（config.market.on）。管理者用の村人（staff）だけは先に使える（お世話で買った食べ物・お薬も出せる）
  if (path === '/play/trade') return tradeApi(body, { kv, env, v, date, cfg, nowMs, res }); // トレード（8.5)）
  if (path === '/play/donate') return donateApi(request, body, { kv, env, v, date, cfg, nowMs, res });
  return res({ error: 'not found' }, 404);
}
// ---------- 5.6) 博物館の寄贈（play.html の「寄贈」。決まりは js/museum.js の donateAsk と同じ。毎日の更新の側は tools/museum.js） ----------
//   GET  /play/donate … { donate: { items: [きょう押した { id, item, at }] }, left, perDay }
//   POST /play/donate … { item }。博物館が建っているか（data/state.json の museum）・まだない物か（data/museum.json）・持っているか（持ち物）・1 日 perDay 点まで
//   KV の書き込みは 1 寄贈 1 回：dn:<日付>:<村人>（8 日で消える）。並べる・持ち物を減らす・早い者勝ちは毎日の更新（押した時刻 at の早い順）
export const MUSEUM_PER_DAY = 3;
const museumList = (cfg) => { const s = []; for (const r of Object.values(((cfg && cfg.museum) || {}).rooms || {})) for (const it of (r && r.items) || []) if (!s.includes(it)) s.push(it); return s; };
async function donateApi(request, body, { kv, env, v, date, cfg, nowMs, res }) {
  const MC = (cfg && cfg.museum) || {}, perDay = MC.perDay || MUSEUM_PER_DAY, k = `dn:${date}:${v}`;
  const rec = await readJ(kv, k, { items: [] });
  rec.items = Array.isArray(rec.items) ? rec.items : [];
  if (request.method === 'GET') return res({ donate: rec, left: Math.max(0, perDay - rec.items.length), perDay });
  const st = (await siteFile(env, 'state', nowMs)) || {}, M = (await siteFile(env, 'museum', nowMs)) || { items: {} };
  const item = typeof body.item === 'string' ? body.item.slice(0, 40) : '';
  let bad = null;
  if (MC.enabled === false || !(st.museum && st.museum.open > 0)) bad = 'closed';
  else if (!museumList(cfg).includes(item)) bad = 'bad item';
  else if (M.items && M.items[item]) bad = 'taken';
  else if (rec.items.some((x) => x && x.item === item)) bad = 'again';
  else if (rec.items.length >= perDay) bad = 'limit';
  else {
    const P = await wsPending(kv, env, v, nowMs), sim = simulate(cfg, P.L0, P.gains, P.ops);
    if (countOf(sim.L.inv, item) < 1) bad = 'no item';
  }
  if (bad) return res({ error: bad, left: Math.max(0, perDay - rec.items.length) }, bad === 'closed' ? 403 : bad === 'limit' ? 429 : bad === 'taken' || bad === 'again' ? 409 : 400);
  rec.items.push({ id: rid(), item, at: new Date(nowMs).toISOString() });
  await kv.put(k, JSON.stringify(rec), { expirationTtl: DAY_TTL });
  return res({ donate: rec, left: Math.max(0, perDay - rec.items.length), perDay });
}
async function pullDonate(kv, dates, out, each) {
  out.donate = {};
  for (const d of dates) {
    out.donate[d] = {};
    await each(`dn:${d}:`, async (k) => { const r = await readJ(kv, k, { items: [] }); if (Array.isArray(r.items) && r.items.length) out.donate[d][k.slice(4 + d.length)] = r.items; });
  }
}
// ---------- 5.7) 野菜畑（play.html の「畑」。決まりは「工房の決まり」の中の「野菜畑」＝ js/workshop.js の写し。毎日の更新の側は tools/garden.js） ----------
//   GET  /play/farm … { plots（きょう自分が送った分も当てた形）, today, date, done: [きょう送った操作], left, perDay, staff: 畑の係か }
//   POST /play/farm … { ops: [{ t: 'till' | 'sow' | 'water' | 'harvest', plot, crop? }] } 1〜maxOps 個をまとめて送る。区画は data/world.json の garden
//   KV の書き込みは 1 回の送信で 1 回：自分のキー gd:<日付>:<村人> に操作を足し、収穫した野菜は同じキーの gains（持ち物に入れるのは毎日の更新 tools/workshop.js）。
//   区画を本当に変えるのは毎日の更新（tools/garden.js が pull の days の farm を時刻の順に当てる）。
// きょうの畑の頼みは村人ごとのキー gd:<日付>:<村人> に積む（{ ops: [{ id, who, t, plot, crop?, at }], gains: [{ who, op }] }）。
//   みんなで 1 つのキーにすると、同じころに送った 2 人が読んで足して書くと、あとの人が前の人の分を消してしまう（KV は上書き）ので、キーを分ける。
//   書き込みは 1 回の送信で 1 回のまま。自分のキーは書く直前に読み直して、まだ入っていない id を足してから書く（同じ人の 2 つの画面から同時に送った時も消さない）。
const gdKey = (date, v) => `gd:${date}:${v}`;
const gdRead = async (kv, k) => { const g = await readJ(kv, k, null) || {}; return { ops: Array.isArray(g.ops) ? g.ops : [], gains: Array.isArray(g.gains) ? g.gains : [] }; };
async function farmApi(request, body, { kv, env, v, date, cfg, nowMs, day, dk, res }) {
  //   ほかの人がきょう耕した・まいた区画は、畑の係（config の staff。耕す・まく・収穫は係だけ）のキーを読んで見せる（list は使わない。読むのは自分＋係の数）。
  //   係でない人どうしの水やりは、その日のうちはおたがいに見えない（同じ区画に 2 人が水をやったら、毎日の更新 tools/garden.js があとの分を当てないだけ）。
  const G = gardenCfg(cfg), today = dayNo(date), gk = gdKey(date, v);
  const W = (await siteFile(env, 'world', nowMs)) || {}, GD = W.garden && Array.isArray(W.garden.plots) ? W.garden : null;
  const gd = await gdRead(kv, gk);
  const others = [];
  for (const s of G.staff) if (s && validKey(s.key) && s.key !== v) others.push(...(await gdRead(kv, gdKey(date, s.key))).ops.filter((o) => o && o.who === s.key));
  let done = gd.ops.filter((o) => o.who === v), plots = GD ? GD.plots : [];
  const seen = new Set((GD && Array.isArray(GD.seen)) ? GD.seen : []);
  const all = [...gd.ops.filter((o) => o && o.who === v), ...others].sort((a, b) => String(a.at || '').localeCompare(String(b.at || '')));
  // きょう送った分で、まだ毎日の更新に入っていない分（自分と係の分）。キーが別なので時刻が同じ時の順はわからない：当たらなかった分は、ほかが当たったあとにもう一度ためす
  let pend = all.filter((o) => !seen.has(o.id));
  for (let moved = true; moved && pend.length;) {
    moved = false;
    pend = pend.filter((o) => { const r = gardenRun(cfg, plots, today, [{ t: o.t, plot: o.plot, ...(o.t === 'sow' ? { crop: o.crop } : {}) }], o.who); if (!r.ok) return true; plots = r.plots; moved = true; return false; });
  }
  const view = () => ({ plots, today, date, done, left: Math.max(0, G.perDay - done.length), perDay: G.perDay, staff: isStaff(cfg, v) });
  if (request.method === 'GET') return res(view());
  if (!G.on || !GD) return res({ error: 'closed' }, 403);
  const bad = gardenShapeBad(cfg, body.ops);
  if (bad) return res({ error: bad }, 400);
  const ops = body.ops.map((o) => ({ t: o.t, plot: o.plot, ...(o.t === 'sow' ? { crop: o.crop } : {}) }));
  const r = gardenRun(cfg, plots, today, ops, v, { done: done.length });
  if (!r.ok) return res({ error: done.length + ops.length > G.perDay ? 'limit' : 'cannot', why: r.why, ...view() }, done.length + ops.length > G.perDay ? 429 : 409);
  const at = new Date(nowMs).toISOString();
  const add = ops.map((o) => ({ id: rid(), who: v, ...o, at }));
  done = [...done, ...add];
  const fresh = await gdRead(kv, gk); // 書く直前に読み直して足す（読んでから今までに、同じ人が別の画面で送った分を消さない）
  const ids = new Set(fresh.ops.map((o) => o && o.id));
  for (const o of gd.ops) if (o && !ids.has(o.id)) fresh.ops.push(o);
  const gids = new Set(fresh.gains.map((g) => g && g.op && g.op.id));
  for (const g of gd.gains) if (g && g.op && !gids.has(g.op.id)) fresh.gains.push(g);
  fresh.ops.push(...add);
  if (r.gains.length) fresh.gains.push({ who: v, op: dayGain({}, r.gains, 'farm', nowMs) });
  await kv.put(gk, JSON.stringify(fresh), { expirationTtl: DAY_TTL });
  plots = r.plots;
  return res({ ...view(), acts: r.acts, gains: r.gains });
}
// ---------- 5.5) 洞窟の探索（play.html の「探索」。決まりは「工房の決まり」の中の「洞窟と探索」＝ js/workshop.js の写し） ----------
//   POST /play/explore … { floor: 階, path: ['left' | 'straight' | 'down' を steps 個] }。洞窟が開いているか・開いている階は data/state.json の cave（毎日の更新が書く）
//   1 日 cave.perDay 回（今は 1 回）。選んだ道はまとめて受け取り、ここで結果を決める（同じ日・同じ村人・同じ階・同じ道なら同じ結果。画面は見せるだけ）
//   KV の書き込みは 2 回：その日の記録（pd の explore）と持ち物（wk の gain、src: 'cave'）。みんなの探索度は毎日の更新が pd の数から数える（ここでは書かない）
async function exploreApi(body, { kv, env, v, date, cfg, nowMs, day, dk, res }) {
  const CV = caveCfg(cfg), st = (await siteFile(env, 'state', nowMs)) || {}, cave = st.cave || null;
  const floor = Number(body.floor), path = body.path;
  const bad = caveAskOk(cfg, cave, floor, path);
  if (bad) return res({ error: bad, cave: { open: caveIsOpen(cave), floor: caveDeepest(cfg, cave) } }, bad === 'closed' ? 403 : 400);
  const done = (day.explore && day.explore.n) || 0;
  if (done >= CV.perDay) return res({ error: 'limit', explore: day.explore }, 429);
  const seed = await sha256Hex([env.DM_QUEUE_TOKEN || '', 'cave', date, v, done, floor, path.join(',')].join('|'));
  const run = caveRun(cfg, floor, path, typeof env._rnd === 'function' ? env._rnd : caveRng(seed));
  day.explore = { n: done + 1, f: floor, lost: run.lost, items: run.items };
  if (run.items.length) dayGain(day, run.items, 'cave', nowMs); // 持ち物もその日の記録といっしょに 1 回で書く
  await kv.put(dk, JSON.stringify(day), { expirationTtl: DAY_TTL });
  return res({ run, explore: day.explore, left: Math.max(0, CV.perDay - day.explore.n) });
}

// ---------- 6) 手紙と家の飾り（mail.html・home.html。決まりは js/letters.js・js/decor.js と同じ。毎日の更新の側は tools/mail.js・tools/decor.js） ----------
// サイトは 5) と同じ印（Authorization: Bearer <印>）で送る：
//   GET  /mail/state         … { mail: { sent: [きょう送った手紙], left, perDay, maxLen }, decor: 置いた並べ方 | null }
//   POST /mail/send          … { to: 村人, text, gift?: 持ち物 } 1 日 mail.perDay 通まで（ここで数える）。禁止語・長さ・URL は 400
//   POST /me/decor           … { out: [[飾り, i, j, 向き]], in: [...] } 形だけ確かめる（持っている数・家のマスは毎日の更新が確かめる）。1 日 20 回まで
// /play/pull の答えに mail: { 日付: { 村人: [手紙] } } と decor: { 村人: { out, in, at } } を足す
// KV：ml:<日付>:<村人>（その日に送った手紙。8 日で消える）・dc:<村人>（並べ方。ずっと）
// 禁止語は js/letters.js の NG_WORDS・NG_OK と同じ（テストで同じか確かめる）。このファイルだけで置けるように、ここにも持つ
export const MAIL_DEF = { perDay: 3, maxLen: 80 };
// 手紙のきまりの版（js/terms.js の TERMS_VERSION と同じ。変えたら両方上げる）と、1 人が 1 日にできる通報の数
//   POST /mail/agree { version } … 同意を tm:<村人> に { version, at } で残す。/mail/send は同意した人だけ（403 terms）
//   POST /mail/report { id }     … rp:<手紙> に通報した村人を足す。pull の答えに terms: { 村人: { version, at } }・reports: { 手紙: 数 }
export const TERMS_VER = 2;
const REPORT_PER_DAY = 10;
export const NG_WORDS = ['しね', '死ね', 'しんでしまえ', 'ころす', '殺す', 'ころして', 'きえろ', '消えろ', 'きもい', 'きしょい', 'うざい', 'うぜえ', 'ぶす', 'でぶ', 'ぶさいく', 'くず', 'ごみくず', 'ばか', '馬鹿', 'あほ', 'まぬけ', 'だまれ', '黙れ', 'くたばれ', 'ざこ', '雑魚', 'いんきゃ', '陰キャ', 'きちがい', 'がいじ', 'ふぁっく', 'fuck', 'shit', 'bitch',
  // 出会い・連絡先の交換・お金や性的なさそい（はじまり島は出会いの場ではない）
  '会おう', '会える', '会いませんか', 'あいませんか', 'おふかい', 'オフ会', 'うらあか', '裏垢', '裏あか', 'line', 'らいん', 'かかお', 'kakao', 'でぃすこ', 'discord', 'telegram', 'てれぐら', '連絡先', 'れんらくさき', 'dmして', 'dmください', 'dmちょうだい', 'いんすたおしえ', 'いんすた教え', 'いんすた交換', '番号教え', 'ばんごうおしえ', 'ぱぱかつ', 'パパ活', 'ままかつ', 'えんこう', '援交', 'せっくす', 'えっち', 'おかねあげる', 'お金あげる', 'おかねちょうだい', 'お金ちょうだい', 'おかねおくって', 'お金送って'];
export const NG_OK = ['ばかり', 'ばかし', 'ばかでかい', 'くずもち', 'くずれ', 'くずし', 'くずゆ', 'ぶすっと', 'しねん', 'ざこね', 'あほうどり', 'でぶね', 'おんらいん', 'online', 'outline', 'deadline', 'lineup', 'すたとらいん', 'ごるらいん', 'かかおまめ', 'かかお豆', 'かかおます', 'かかおばた', 'かかお%', 'ちょこかかお'];
const foldText = (s) => String(s || '').normalize('NFKC').toLowerCase().replace(/[ァ-ヶ]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0x60)).replace(/[\s　・.,、。!！?？~〜ー\-_*＊/／\\|｜'"`()（）「」『』【】[\]{}<>＜＞♪☆★♡♥]/g, '');
const GIFT_RE = /^(log|cobble|berry|apple|flower_r|flower_y|sapling|wheat|seeds|carrot|potato|egg|milk|wool|mushroom|pearl|old_coin|driftwood|bone|string|leather|coal|iron|gold|diamond|fish_[a-z]+)$/;
const DECOR_RE = /^(flowerbed|fence|flag|lantern|bench|barrel|planter|bed|desk|chair|shelf|lamp|plant|rug|picture)$/;
export function checkLetter(raw, cfg) {
  const M = { ...MAIL_DEF, ...((cfg && cfg.mail) || {}) };
  const text = String(raw == null ? '' : raw).normalize('NFC').replace(/\r\n?/g, '\n').replace(/[\u0000-\u0009\u000b-\u001f\u007f]/g, '').replace(/\n{3,}/g, '\n\n').replace(/[ 　]{2,}/g, ' ').trim();
  if (!text) return { ok: false, error: 'empty', text };
  if (Array.from(text).length > M.maxLen) return { ok: false, error: 'long', text };
  if ((text.match(/\n/g) || []).length > 4) return { ok: false, error: 'lines', text };
  const n = text.normalize('NFKC');
  if (/(https?:|www\.|\.com\b|\.jp\b|\.net\b|line\.me|@[a-z0-9_.]{2,})/i.test(n) || /\d[\d-]{8,}\d/.test(n)) return { ok: false, error: 'url', text };
  let f = foldText(text);
  for (const w of NG_OK) f = f.split(w).join('');
  if ([...NG_WORDS, ...(Array.isArray(M.ngWords) ? M.ngWords : [])].some((w) => { const k = foldText(w); return k && f.includes(k); })) return { ok: false, error: 'ng', text };
  return { ok: true, text };
}
const rid = () => Array.from(crypto.getRandomValues(new Uint8Array(12)), (b) => ME_CHARS[b % ME_CHARS.length]).join('');
const layoutOk = (list) => Array.isArray(list) && list.length <= 40 && list.every((e) => Array.isArray(e) && e.length === 4 && DECOR_RE.test(e[0]) && [1, 2].every((i) => Number.isInteger(e[i]) && e[i] >= 0 && e[i] <= 12) && Number.isInteger(e[3]) && e[3] >= 0 && e[3] <= 3);
async function homeApi(path, request, body, { kv, env, v, date, cfg, nowMs, res }) {
  const M = { ...MAIL_DEF, ...((cfg && cfg.mail) || {}) };
  const mk = `ml:${date}:${v}`;
  const terms = await readJ(kv, 'tm:' + v, null), agreed = !!(terms && terms.version >= TERMS_VER);
  if (path === '/mail/state' && request.method === 'GET') {
    const m = await readJ(kv, mk, { letters: [] });
    return res({ mail: { sent: m.letters, left: Math.max(0, M.perDay - m.letters.length), perDay: M.perDay, maxLen: M.maxLen }, decor: await readJ(kv, 'dc:' + v, null), terms: { version: TERMS_VER, agreed, at: terms ? terms.at : null } });
  }
  if (request.method !== 'POST') return res({ error: 'method' }, 405);
  if (path === '/mail/agree') {
    // 手紙のきまり（terms.html）に同意した：村人ごとに、版と日時を残す（ずっと）
    if (body.version !== TERMS_VER) return res({ error: 'version', version: TERMS_VER }, 400);
    const t = { version: TERMS_VER, at: new Date(nowMs).toISOString() };
    await kv.put('tm:' + v, JSON.stringify(t));
    return res({ terms: { ...t, agreed: true } });
  }
  if (path === '/mail/report') {
    // 手紙の通報：手紙ごとに通報した村人を残す（同じ人は 1 回）。1 日 REPORT_PER_DAY 回まで
    if (!(typeof body.id === 'string' && /^[A-Za-z0-9_-]{1,40}$/.test(body.id))) return res({ error: 'id' }, 400);
    const rk = 'rp:' + body.id, r = await readJ(kv, rk, { by: [], at: null });
    if (r.by.includes(v)) return res({ n: r.by.length, again: true });
    const dk = `rpd:${date}:${v}`, n = Number(await kv.get(dk)) || 0;
    if (n >= REPORT_PER_DAY) return res({ error: 'limit' }, 429);
    r.by.push(v); r.at = new Date(nowMs).toISOString();
    await kv.put(rk, JSON.stringify(r));
    await kv.put(dk, String(n + 1), { expirationTtl: DAY_TTL });
    return res({ n: r.by.length });
  }
  if (path === '/mail/send') {
    if (!agreed) return res({ error: 'terms', version: TERMS_VER }, 403); // きまりに同意していない（版が上がった時も）
    if (!validKey(body.to) || body.to === v) return res({ error: 'to' }, 400);
    if (body.gift != null && !(typeof body.gift === 'string' && (GIFT_RE.test(body.gift) || DECOR_RE.test(body.gift)))) return res({ error: 'gift' }, 400);
    const c = checkLetter(body.text, cfg);
    if (!c.ok) return res({ error: c.error }, 400);
    const m = await readJ(kv, mk, { letters: [] });
    if (m.letters.length >= M.perDay) return res({ error: 'limit', left: 0 }, 429);
    const L = { id: rid(), to: body.to, text: c.text, gift: body.gift || null, at: new Date(nowMs).toISOString() };
    m.letters.push(L);
    await kv.put(mk, JSON.stringify(m), { expirationTtl: DAY_TTL });
    return res({ letter: L, left: Math.max(0, M.perDay - m.letters.length) });
  }
  if (path === '/me/decor') {
    if (!layoutOk(body.out) || !layoutOk(body.in)) return res({ error: 'bad layout' }, 400);
    const old = await readJ(kv, 'dc:' + v, null);
    const n = old && old.date === date ? (old.n || 0) : 0;
    if (n >= 20) return res({ error: 'limit' }, 429);
    const d = { out: body.out, in: body.in, at: new Date(nowMs).toISOString(), date, n: n + 1 };
    await kv.put('dc:' + v, JSON.stringify(d));
    return res({ decor: d });
  }
  return res({ error: 'not found' }, 404);
}
async function pullHome(kv, dates, out, each) {
  out.mail = {}; out.decor = {};
  for (const d of dates) {
    out.mail[d] = {};
    await each(`ml:${d}:`, async (k) => { out.mail[d][k.slice(4 + d.length)] = (await readJ(kv, k, { letters: [] })).letters || []; });
  }
  await each('dc:', async (k) => { const x = await readJ(kv, k, null); if (x) out.decor[k.slice(3)] = { out: x.out, in: x.in, at: x.at }; });
  out.terms = {}; out.reports = {};
  await each('tm:', async (k) => { const x = await readJ(kv, k, null); if (x) out.terms[k.slice(3)] = { version: x.version, at: x.at }; });
  await each('rp:', async (k) => { const x = await readJ(kv, k, null); if (x && Array.isArray(x.by)) out.reports[k.slice(3)] = x.by.length; });
}

// ---------- 6.5) 掲示板（mail.html。手紙の代わりに、島のみんなが読める書きこみ。決まりは js/board.js と同じ） ----------
//   GET  /board/list            … つながっていなくても読める。{ posts: [{ id, d, v, text, at }] }（新しい順。30 秒キャッシュ）
//   GET  /board/state           … { posts（admin には隠れた物も hid・rp つきで）, me: { left, perDay, maxLen, agreed, staff, banned } }
//   POST /board/post   { text } … 手紙のきまり（tm:）に同意した人だけ。1 日 board.perDay 件まで・前の書きこみから board.gap 秒あける（429 wait）。禁止語・長さ・URL・電話番号は 400（手紙と同じ checkLetter）
//   POST /board/remove { id, d } … 書いた本人か admin（staff）が消す
//   POST /board/report { id, d } … 通報（手紙と同じ rp:<id>・1 日 REPORT_PER_DAY 回）。board.reportHide 件たまると、その場で隠す
//   POST /board/ban    { v, on } … admin だけ。その村人を書きこめなくする（bdban:<村人>）
// 書き込みを減らすため、1 日の書きこみは 1 つのキー bd:<日付> にまとめる（1 件 1 回。読むのは days 日分の days 回だけ）。days 日で消える
//   同じ瞬間に 2 人が書くと片方が消えることがある（KV・D1 の読んで書く形のため。数が少ないうちは気にしない）
export const BOARD_DEF = { perDay: 20, maxLen: 100, days: 14, show: 100, dayMax: 600, reportHide: 3, gap: 30 }; // gap：続けて書く時にあける秒
const boardCfgW = (cfg) => ({ ...BOARD_DEF, ...((cfg && cfg.mail && cfg.mail.reportHide) ? { reportHide: cfg.mail.reportHide } : {}), ...((cfg && cfg.board) || {}) });
const BOARD_D = /^\d{4}-\d{2}-\d{2}$/, BOARD_ID = /^[A-Za-z0-9]{6,24}$/;
async function boardRead(kv, nowMs, cfg, staff) {
  const B = boardCfgW(cfg), out = [];
  for (let i = 0; i < B.days && out.length < B.show; i++) {
    const d = jstDate(nowMs - i * 86400e3), doc = await readJ(kv, 'bd:' + d, { posts: [] });
    for (const p of (doc.posts || []).slice().reverse()) {
      if (!p || p.del || (p.hid && !staff)) continue;
      const o = { id: p.id, d, v: p.v, text: p.text, at: p.at, ...(p.st ? { st: 1 } : {}) };
      out.push(staff ? { ...o, ...(p.hid ? { hid: true } : {}), rp: p.rp || 0 } : o);
      if (out.length >= B.show) break;
    }
  }
  return out;
}
async function boardApi(path, request, body, { kv, env, v, date, cfg, nowMs, res }) {
  const B = boardCfgW(cfg), M = { ...MAIL_DEF, ...((cfg && cfg.mail) || {}), maxLen: B.maxLen };
  const staff = !!(await readJ(kv, 'staff:' + v, null)), dk = 'bd:' + date, ttl = (B.days + 1) * 86400;
  if (path === '/board/state' && request.method === 'GET') {
    const doc = await readJ(kv, dk, { posts: [] }), mineL = (doc.posts || []).filter((p) => p && p.v === v), mine = mineL.length;
    const last = mineL.length ? Date.parse(mineL[mineL.length - 1].at) : 0, wait = last ? Math.max(0, Math.ceil((last + B.gap * 1000 - nowMs) / 1000)) : 0;
    const terms = await readJ(kv, 'tm:' + v, null), banned = !!(await kv.get('bdban:' + v));
    return res({ posts: await boardRead(kv, nowMs, cfg, staff), me: { left: Math.max(0, B.perDay - mine), perDay: B.perDay, maxLen: B.maxLen, gap: B.gap, wait, agreed: !!(terms && terms.version >= TERMS_VER), staff, banned } });
  }
  if (request.method !== 'POST') return res({ error: 'method' }, 405);
  if (path === '/board/post') {
    const terms = await readJ(kv, 'tm:' + v, null);
    if (!(terms && terms.version >= TERMS_VER)) return res({ error: 'terms', version: TERMS_VER }, 403);
    if (await kv.get('bdban:' + v)) return res({ error: 'banned' }, 403);
    const c = checkLetter(body.text, { mail: M });
    if (!c.ok) return res({ error: c.error }, 400);
    const doc = await readJ(kv, dk, { posts: [] }); doc.posts = Array.isArray(doc.posts) ? doc.posts : [];
    const mine = doc.posts.filter((p) => p && p.v === v).length; // 消した分も数える（消して書き直すのをくり返せないように）
    if (mine >= B.perDay) return res({ error: 'limit', left: 0 }, 429);
    const lastAt = doc.posts.filter((p) => p && p.v === v).reduce((m, p) => Math.max(m, Date.parse(p.at) || 0), 0), wait = lastAt ? Math.ceil((lastAt + B.gap * 1000 - nowMs) / 1000) : 0;
    if (wait > 0) return res({ error: 'wait', wait }, 429); // 続けて書くのは gap 秒あけてから
    if (doc.posts.length >= B.dayMax) return res({ error: 'full' }, 429);
    const p = { id: rid(), v, text: c.text, at: new Date(nowMs).toISOString(), ...(staff ? { st: 1 } : {}) }; // st：admin の書きこみ（名前を admin と出す）
    doc.posts.push(p);
    await kv.put(dk, JSON.stringify(doc), { expirationTtl: ttl });
    return res({ post: { ...p, d: date }, left: Math.max(0, B.perDay - mine - 1) });
  }
  if (path === '/board/ban') {
    if (!staff) return res({ error: 'forbidden' }, 403);
    if (!validKey(body.v) || body.v === v) return res({ error: 'v' }, 400);
    if (body.on === false) await kv.delete('bdban:' + body.v); else await kv.put('bdban:' + body.v, new Date(nowMs).toISOString());
    return res({ v: body.v, banned: body.on !== false });
  }
  if (path !== '/board/remove' && path !== '/board/report') return res({ error: 'not found' }, 404);
  if (!(typeof body.id === 'string' && BOARD_ID.test(body.id) && typeof body.d === 'string' && BOARD_D.test(body.d))) return res({ error: 'id' }, 400);
  const bk = 'bd:' + body.d, doc = await readJ(kv, bk, { posts: [] }), p = (doc.posts || []).find((x) => x && x.id === body.id);
  if (!p || p.del) return res({ error: 'gone' }, 404);
  if (path === '/board/remove') {
    if (!staff && p.v !== v) return res({ error: 'forbidden' }, 403);
    p.del = { by: p.v === v ? 'self' : 'staff', at: new Date(nowMs).toISOString() };
    await kv.put(bk, JSON.stringify(doc), { expirationTtl: ttl });
    return res({ removed: p.id });
  }
  // 通報（手紙の通報と同じ記録 rp:<id> と 1 日の数 rpd:）。自分の書きこみは通報できない
  if (p.v === v) return res({ error: 'self' }, 400);
  const rk = 'rp:' + body.id, r = await readJ(kv, rk, { by: [], at: null });
  if (r.by.includes(v)) return res({ n: r.by.length, again: true });
  const ck = `rpd:${date}:${v}`, n = Number(await kv.get(ck)) || 0;
  if (n >= REPORT_PER_DAY) return res({ error: 'limit' }, 429);
  r.by.push(v); r.at = new Date(nowMs).toISOString();
  await kv.put(rk, JSON.stringify(r));
  await kv.put(ck, String(n + 1), { expirationTtl: DAY_TTL });
  if (r.by.length >= B.reportHide && !p.hid) { p.hid = true; p.rp = r.by.length; await kv.put(bk, JSON.stringify(doc), { expirationTtl: ttl }); } // ここで隠す（admin には見える）
  return res({ n: r.by.length, hid: !!p.hid });
}

// ---------- 7) 誰かの家に遊びに行く（村人のページ・home.html の「遊びに行く」→ 町の画面。決まりは js/visits.js と同じ。毎日の更新の側は tools/visit.js） ----------
//   GET  /visit/state  … { visits: [きょう行った分], left, perDay }
//   POST /visit/go     … { to: 村人 } 1 日 visit.perDay 回まで（ここで数える）→ { visit: { id, to, at }, left }
//   POST /visit/note   … { id, note: 一言の番号 } きょう行った分に、来た人ノートの一言（選ぶだけ）を付ける
// /play/pull の答えに visits: { 日付: { 村人: [{ id, to, at, note? }] } } を足す。KV：vs:<日付>:<村人>（8 日で消える）
export const VISIT_DEF = { perDay: 3 };
export const NOTE_COUNT = 8; // js/visits.js の NOTE_WORDS の数（テストで同じか確かめる）
async function visitApi(path, request, body, { kv, v, date, cfg, nowMs, res }) {
  const C = { ...VISIT_DEF, ...((cfg && cfg.visit) || {}) }, k = `vs:${date}:${v}`;
  const m = await readJ(kv, k, { visits: [] });
  if (path === '/visit/state' && request.method === 'GET') return res({ visits: m.visits, left: Math.max(0, C.perDay - m.visits.length), perDay: C.perDay });
  if (request.method !== 'POST') return res({ error: 'method' }, 405);
  if (path === '/visit/go') {
    if (!validKey(body.to) || body.to === v) return res({ error: 'to' }, 400);
    if (m.visits.length >= C.perDay) return res({ error: 'limit', left: 0 }, 429);
    const x = { id: rid(), to: body.to, at: new Date(nowMs).toISOString() };
    m.visits.push(x);
    await kv.put(k, JSON.stringify(m), { expirationTtl: DAY_TTL });
    return res({ visit: x, left: Math.max(0, C.perDay - m.visits.length) });
  }
  if (path === '/visit/note') {
    const x = m.visits.find((y) => y.id === body.id);
    if (!x) return res({ error: 'no visit' }, 404);
    if (!(Number.isInteger(body.note) && body.note >= 0 && body.note < NOTE_COUNT)) return res({ error: 'note' }, 400);
    if (x.note != null) return res({ error: 'done' }, 409);
    x.note = body.note;
    await kv.put(k, JSON.stringify(m), { expirationTtl: DAY_TTL });
    return res({ visit: x });
  }
  return res({ error: 'not found' }, 404);
}
async function pullVisits(kv, dates, out, each) {
  out.visits = {};
  for (const d of dates) {
    out.visits[d] = {};
    await each(`vs:${d}:`, async (k) => { out.visits[d][k.slice(4 + d.length)] = (await readJ(kv, k, { visits: [] })).visits || []; });
  }
}

// ---------- ゲーセンのみんなのランキング（画面は js/play/arcade.js の「ランキング」→「みんな」） ----------
//   POST /play/arcade/score { game, score } … 自分の最高記録を上げた時だけ書く（同じか低い記録は書かない＝書き込み 0）。
//     arb:<村人> = { best: { 台: 記録 }, d: 日付, n: その日に上げた回数 }（1 人 1 キー）。上げられるのは 1 人 1 日 ARCADE_PER_DAY 回まで（それより多いと 429 limit）
//     台ごとの上位 ARCADE_KEEP 人は art:<台> = { rows: [{ v, s, at, st? }], at } の 1 キー。入る・上がる時だけ書く。st は管理者用の村人（画面は admin と出す）
//     ありえない記録（整数でない・0 以下・台ごとの max より上）は 400 bad score（チート疑いに残す）
//   GET /play/arcade/top?game=台 … { game, top: [{ v, s, st? }]（上位 ARCADE_KEEP 人・高い順）, keep }。だれでも読める。Cloudflare の場所ごとのキャッシュで 60 秒（D1 の読みを減らす）
//     管理者用の村人の行は v を出さない（st: 1 だけ）。上位 10 は画面が先頭から出し、10 位より下の自分の順位もこの表から数える
export const ARCADE_GAMES = { crane: { name: 'クレーン', max: 10000 }, mole: { name: 'もぐらたたき', max: 300 }, medal: { name: 'メダル', max: 100000 }, roulette: { name: 'ルーレット', max: 100000 }, runner: { name: '島ダッシュ', max: 20000 } };
export const ARCADE_PER_DAY = 20, ARCADE_KEEP = 100, ARCADE_TOP_SEC = 60;
const arcCache = () => (typeof caches !== 'undefined' && caches.default ? caches.default : null);
const arcTopReq = (request, game) => new Request(new URL('/play/arcade/top?game=' + game, request.url).href);
// 上位の表に入れる（同じ村人は 1 行。同じ記録は先に出した人が上）。変わらなければ null
export function arcadeRank(rows, row, keep = ARCADE_KEEP) {
  const a = (Array.isArray(rows) ? rows : []).filter((r) => r && r.v);
  const i = a.findIndex((r) => r.v === row.v);
  if (i >= 0 && a[i].s >= row.s) return null;
  if (i >= 0) a.splice(i, 1);
  if (a.length >= keep && a[keep - 1].s >= row.s) return null;
  a.push(row); a.sort((x, y) => y.s - x.s || String(x.at).localeCompare(String(y.at)));
  return a.slice(0, keep);
}
async function arcadeTop(request, env, kv) {
  const game = new URL(request.url).searchParams.get('game') || '';
  if (!ARCADE_GAMES[game] && game !== 'coin' && game !== 'dg') return cors(env, jsonRes({ error: 'bad game' }, 400)); // dg：冒険の最高の階（下の dgTopSeen） // coin：島コインのいまの枚数（下の coinTopSeen）
  const keep = game === 'coin' ? COIN_TOP_KEEP : game === 'dg' ? DG_TOP_KEEP : ARCADE_KEEP;
  const cache = arcCache(), ck = arcTopReq(request, game);
  if (cache) { const hit = await cache.match(ck).catch(() => null); if (hit) return hit; }
  let t = await readJ(kv, 'art:' + game, { rows: [] });
  if (game === 'coin' && !t.full) t = (await coinTopRebuild(env, kv, Date.now()).catch(() => null)) || t;
  if (game === 'dg' && !t.full) t = (await dgTopRebuild(kv, Date.now()).catch(() => null)) || t; // 冒険：表がまだない時だけ dgr: を 1 回読んで作る // まだ全員分を作っていない時は、ここで 1 回作る（あとは 15 分ごとの cron）
  const top = (Array.isArray(t.rows) ? t.rows : []).slice(0, keep).map((r) => (r.st ? { v: null, s: r.s, st: 1 } : { v: r.v, s: r.s }));
  const r = cors(env, jsonRes({ game, top, keep, ...(game === 'coin' && t.at ? { at: t.at } : {}) }));
  r.headers.set('Cache-Control', `public, max-age=${ARCADE_TOP_SEC}`);
  if (cache) await cache.put(ck, r.clone()).catch(() => {});
  return r;
}
async function arcadeScore(request, body, { kv, v, date, nowMs, res }) {
  const game = body && body.game, s = body && body.score;
  if (!ARCADE_GAMES[game]) return res({ error: 'bad game' }, 400);
  if (!Number.isInteger(s) || s <= 0 || s > ARCADE_GAMES[game].max) return res({ error: 'bad score' }, 400);
  const me = await readJ(kv, 'arb:' + v, { best: {}, d: date, n: 0 });
  const best = me.best && typeof me.best === 'object' ? me.best : {};
  if (s <= (best[game] || 0)) return res({ saved: false, best: best[game] || 0 }); // 同じか低い：書かない
  const n = me.d === date ? me.n || 0 : 0;
  if (n >= ARCADE_PER_DAY) return res({ error: 'limit', best: best[game] || 0 }, 429);
  best[game] = s;
  await kv.put('arb:' + v, JSON.stringify({ best, d: date, n: n + 1 }));
  const at = new Date(nowMs).toISOString(), tk = 'art:' + game, t = await readJ(kv, tk, { rows: [] });
  const staff = !!(await readJ(kv, 'staff:' + v, null));
  const rows = arcadeRank(t.rows, { v, s, at, ...(staff ? { st: 1 } : {}) });
  if (rows) {
    await kv.put(tk, JSON.stringify({ rows, at }));
    const cache = arcCache(); if (cache) await cache.delete(arcTopReq(request, game)).catch(() => {}); // この場所では、すぐ新しい表を読ませる
  }
  const list = rows || t.rows || [], i = list.findIndex((r) => r && r.v === v);
  return res({ saved: true, best: s, rank: i >= 0 ? i + 1 : null, left: ARCADE_PER_DAY - n - 1 });
}
// ---------- 村長の投票（遊ぶの「村長の投票」。js/play/mayor.js） ----------
//   記録は D1 の表 mayor_vote だけ（KV は使わない）。主キーが (s, v) なので、村人 1 人 1 票（何回送っても 1 行）。期間中は入れ直せる（同じ行を書きかえる。同じ人へは書かない）
//   GET  /play/mayor … { open, from, to, test, cands, mine（自分が入れた人）, winner }。票数・順位・だれがだれに入れたかは返さない（集計は管理者が tools_wrangler/q_mayor.cjs で D1 を読む）
//   POST /play/mayor { c: 候補の村人 key } … 期間（日本時間の from の 0:00〜to の 23:59）の外は 409（closed）・候補にない人は 400（bad cand）
//   config.mayorVote.on が false の間は管理者（staff）だけ。ためしの記録は別（s = 'test:<from>'）で、期間に関係なく試せる。本番は s = 'main:<from>'（次の選挙と混ざらない）
//   意気込み（12/16 本人「web から意気込み見れるように」）：D1 の表 mayor_pledge（主キー (s, c)＝候補 1 人 1 行）。GET の答えに pledges（候補 key → 文字）を足す
//     POST /play/mayor { pledge: 文字 } … 立候補者本人だけ・期間中だけ。1 行・40 字まで（改行などは 400 bad pledge・長いと 400 too long）。空にすると消す
//     POST /play/mayor { pledge, c: 候補 key } … 管理者（staff）は、どの候補のも期間に関係なく書きかえ・消せる（荒れた時のため）
//     config.mayorVote.pledges（key → 文字）があれば、それを優先して出す（'' にすると出さない）
//   GET /play/mayor/pledges … ログインしていない人も読める（みんなに出している時だけ）。{ open, from, to, cands, pledges, winner }。票のことは返さない
export const MAYOR_PLEDGE_MAX = 40;
export const mayorCfg = (cfg) => {
  const m = (cfg && cfg.mayorVote) || {}, day = (d) => (/^\d{4}-\d{2}-\d{2}$/.test(String(d || '')) ? String(d) : '');
  const cands = [...new Set((Array.isArray(m.cands) ? m.cands : []).filter(validKey))], pl = {};
  if (m.pledges && typeof m.pledges === 'object' && !Array.isArray(m.pledges)) for (const k of cands) if (typeof m.pledges[k] === 'string') pl[k] = [...m.pledges[k].replace(/[\u0000-\u001f\u007f\u2028\u2029]+/g, ' ').trim()].slice(0, MAYOR_PLEDGE_MAX).join('');
  return { on: !!m.on, from: day(m.from), to: day(m.to), cands, winner: validKey(m.winner) ? m.winner : null, ...(Object.keys(pl).length ? { pledges: pl } : {}) };
};
let mayorTableOk = false;
export function _resetMayorTable() { mayorTableOk = false; }
async function mayorTables(db) {
  if (mayorTableOk) return;
  await db.prepare('CREATE TABLE IF NOT EXISTS mayor_vote (s TEXT, v TEXT, c TEXT, at INTEGER, PRIMARY KEY (s, v)) WITHOUT ROWID').run();
  await db.prepare('CREATE TABLE IF NOT EXISTS mayor_pledge (s TEXT, c TEXT, t TEXT, at INTEGER, by TEXT, PRIMARY KEY (s, c)) WITHOUT ROWID').run();
  mayorTableOk = true;
}
// 出す意気込み：D1 の分に config の分を上書き（config で '' にした人は出さない）。候補にない人の行は出さない
async function mayorPledges(db, s, M) {
  const out = {}, rows = (await db.prepare('SELECT c, t FROM mayor_pledge WHERE s = ?1').bind(s).all()).results || [];
  for (const r of rows) if (M.cands.includes(r.c) && r.t) out[r.c] = String(r.t);
  for (const [k, t] of Object.entries(M.pledges || {})) { if (t) out[k] = t; else delete out[k]; }
  return out;
}
const mayorOpen = (M, date) => date >= M.from && date <= M.to;
// ログインしていない人用（GET /play/mayor/pledges）。みんなに出している時だけ・本番の記録だけ
export async function mayorPublic(env, cfg, nowMs) {
  const M = mayorCfg(cfg), date = jstDate(nowMs);
  if (!M.on || !M.cands.length || !M.from || !M.to) return [{ error: 'off' }, 404];
  const db = env.PLAY_DB; if (!db) return [{ error: 'no db' }, 503];
  await mayorTables(db);
  const open = mayorOpen(M, date);
  return [{ open, ...(!open && date < M.from ? { soon: true } : {}), from: M.from, to: M.to, cands: M.cands, pledges: await mayorPledges(db, 'main:' + M.from, M), winner: M.winner }, 200];
}
async function mayorApi(request, body, { kv, env, v, date, cfg, nowMs, res }) {
  const M = mayorCfg(cfg), staff = !!(await readJ(kv, 'staff:' + v, null));
  if (!M.on && !staff) return res({ error: 'forbidden' }, 403);
  if (!M.cands.length || !M.from || !M.to) return res({ error: 'off' }, 404);
  const db = env.PLAY_DB; if (!db) return res({ error: 'no db' }, 503);
  await mayorTables(db);
  const test = !M.on, s = (test ? 'test:' : 'main:') + M.from, open = test || mayorOpen(M, date);
  const view = async () => ({ open, ...(!open && date < M.from ? { soon: true } : {}), from: M.from, to: M.to, test, cands: M.cands, mine: ((await db.prepare('SELECT c FROM mayor_vote WHERE s = ?1 AND v = ?2').bind(s, v).first()) || {}).c || null, winner: M.winner,
    pledges: await mayorPledges(db, s, M), ...(M.cands.includes(v) ? { self: v } : {}), ...(staff ? { staff: true } : {}) });
  if (request.method === 'GET') return res(await view());
  if (request.method !== 'POST') return res({ error: 'method' }, 405);
  if (body && typeof body === 'object' && !Array.isArray(body) && Object.hasOwn(body, 'pledge')) { // 意気込みを書く・消す
    const c = body.c === undefined || body.c === null ? v : body.c, raw = body.pledge;
    if (typeof c !== 'string' || !M.cands.includes(c)) return res({ error: 'bad cand' }, 400);
    if (c !== v && !staff) return res({ error: 'forbidden' }, 403);
    if (!staff && (!open || M.winner)) return res({ error: 'closed', ...(await view()) }, 409);
    if (typeof raw !== 'string' || /[\u0000-\u001f\u007f\u2028\u2029]/.test(raw)) return res({ error: 'bad pledge' }, 400);
    const t = raw.trim();
    if ([...t].length > MAYOR_PLEDGE_MAX) return res({ error: 'too long' }, 400);
    const r = t
      ? await db.prepare('INSERT INTO mayor_pledge (s, c, t, at, by) VALUES (?1, ?2, ?3, ?4, ?5) ON CONFLICT (s, c) DO UPDATE SET t = excluded.t, at = excluded.at, by = excluded.by WHERE mayor_pledge.t <> excluded.t').bind(s, c, t, nowMs, v).run()
      : await db.prepare('DELETE FROM mayor_pledge WHERE s = ?1 AND c = ?2').bind(s, c).run();
    if (r.meta.changes && typeof kv.n === 'number') kv.n += 1;
    return res({ ok: true, ...(await view()) });
  }
  if (!open) return res({ error: 'closed', ...(await view()) }, 409);
  const c = body && body.c;
  if (typeof c !== 'string' || !M.cands.includes(c)) return res({ error: 'bad cand' }, 400);
  const r = await db.prepare('INSERT INTO mayor_vote (s, v, c, at) VALUES (?1, ?2, ?3, ?4) ON CONFLICT (s, v) DO UPDATE SET c = excluded.c, at = excluded.at WHERE mayor_vote.c <> excluded.c').bind(s, v, c, nowMs).run();
  if (r.meta.changes && typeof kv.n === 'number') kv.n += 1; // 書いた回数（1 日の上限の数え）
  return res({ ok: true, ...(await view()) });
}
// ---------- レイド（raid_test.html。決まった時間に、みんなで 1 体のボスの体力をけずる） ----------
//   記録は D1 の raid_boss・raid_run・raid_hit だけ（KV は使わない。D1 が無い時は 503）。体力はサーバーの 1 つの数で、引くのは 1 文の UPDATE（同時に送っても消えない）
//   GET  /play/raid … 今のボス・体力・順位（本当に戦った人だけ）・自分の残り回数・開いている時間。書かない
//   POST /play/raid { do: 'start', job } … 1 回だけ使える印（run）を出す。1 日 tries 回は印の数で数える（日本時間の 0 時で戻る）
//                   { do: 'end', run, dmg } … 戦いの終わりに 1 回だけ。クラス・Lv・装備・いいね・かかった時間から出せる上限をこえたら 400（bad damage）、早すぎたら 400（bad time）＝チート疑いに残る。印は使い切り
//                     同じ印をもう 1 回送っても足さない（前の結果を返す。電波が切れた時の送り直し用）
//                   { do: 'claim' } … 倒したボスの宝箱。1 体につき 1 人 1 回だけ
//   config.adventure.raid が false の間は管理者（staff）だけ。記録は別（s = 'test'）なので、みんなに出した時に混ざらない
export const RAID_DEF = { from: '20:00', to: '22:00', tries: 3, hp: 10000000, hpUp: 1.1, test: { always: true, tries: 20, hp: 600000 } };
// クラスごとの [攻撃の待ち秒, [[技の待ち秒, 1 回のダメージ, 使える Lv]…], 強化の技があるか（Lv）, 弱体の技があるか（Lv）]。raid_jobs.js から出した数（tests/raid_tests.js で同じか確かめる）
export const RAID_JOB = {
  sword: [2, [[6, 8100, 1], [5, 6600, 1], [8, 11100, 1], [5, 16800, 3], [6, 9000, 5], [8, 14400, 16], [7, 21600, 20]], 8, 99],
  knight: [2.5, [[5, 6600, 1], [8, 11100, 1], [6, 14400, 5], [8, 9600, 16]], 3, 99],
  mage: [2.5, [[5, 6600, 1], [8, 11100, 1], [6, 8100, 1], [25, 32400, 1], [5, 7200, 3], [6, 15600, 5], [6, 2400, 12], [10, 28800, 16], [11, 14400, 20]], 8, 12],
  bow: [1.5, [[3, 5100, 1], [7, 9600, 1], [6, 8100, 1], [5, 6600, 1], [5, 4800, 3], [5, 14400, 5], [7, 10800, 8], [5, 3600, 12], [8, 13200, 20]], 16, 12],
  cleric: [3, [[8, 11100, 1], [5, 13200, 8], [10, 33600, 20]], 1, 99],
  hex: [2.5, [[8, 3000, 1], [8, 3000, 1], [9, 4800, 1], [14, 2400, 1], [3, 6600, 3], [8, 4800, 12], [18, 21600, 20]], 5, 1],
};
const raidCfg = (cfg) => { const a = (cfg && cfg.adventure) || {}, c = a.raidCfg || {}; return { ...RAID_DEF, ...c, test: { ...RAID_DEF.test, ...(c.test || {}) } }; };
const hm = (s) => { const m = /^(\d{1,2}):(\d{2})$/.exec(String(s)); return m ? Number(m[1]) * 60 + Number(m[2]) : 0; };
// 開いている時間（日本時間）。js/raidwin.js と同じ計算
export function raidWin(C, nowMs) {
  const j = nowMs + 9 * 3600e3, day0 = Math.floor(j / 86400e3) * 86400e3, m = (j - day0) / 60e3, f = hm(C.from), t = hm(C.to);
  const open = f < t ? m >= f && m < t : m >= f || m < t;
  const at = day0 + f * 60e3 - 9 * 3600e3;
  return { open, next: open ? null : at > nowMs ? at : at + 86400e3 };
}
const lvlUp = (lvl) => 1 + 0.25 * (lvl - 1); // ボスの Lv ごとの、与えるダメージの伸び（raid_test.html の lvlMul と同じ）
export const raidHp = (hp, up, lvl) => Math.round((hp * lvlUp(lvl) * Math.pow(up, lvl - 1)) / 1000) * 1000;
// 強さ：クラスの Lv 1 つで +1%・着ている冒険の装備（武器 6・頭 4・足 5 % × 深さ × 段）・いいね応援。控え（save）は端末が書いた物なので、Lv は 50 まで、装備はその大ボスの階まで行った人の分だけ数える
const RG_PART = { w: 6, h: 4, l: 5 }, RG_BOSS = { boss: [1, 25], b50: [1.25, 50], b75: [1.5, 75], b100: [1.75, 100] };
export function raidPow(me, job, like = 0) {
  let o = {}; try { o = JSON.parse((me && me.save) || '{}') || {}; } catch (e) { o = {}; }
  const P = (k) => { try { const x = JSON.parse(o[k] || '{}'); return x && typeof x === 'object' ? x : {}; } catch (e) { return {}; } };
  const lv = Math.max(1, Math.min(50, Math.floor(Number((o.JL || {})[job])) || 10)), fg = P('town.dg.forge'), fw = P('town.dg.forgewear'), top = (me && me.top) || 0;
  let gear = 0;
  for (const p of Object.keys(RG_PART)) {
    const val = (id) => { const m = /^(boss|b50|b75|b100)_([whl])$/.exec(id || ''); return m && m[2] === p && top >= RG_BOSS[m[1]][1] ? RG_PART[p] * RG_BOSS[m[1]][0] * Math.max(0, Math.min(3, Math.floor(Number(fg[id])) || 0)) : 0; };
    gear += val(fw[p]) || Math.max(0, ...Object.keys(fg).map(val));
  }
  const lk = Math.max(0, Math.min(50, like)), pow = (1 + lv / 100) * (1 + gear / 100) * (1 + lk / 100);
  return { lv, gear: Math.round(gear * 10) / 10, like: lk, pow: Math.round(pow * 1000) / 1000 };
}
// sec 秒の戦いで出せるダメージの上限：つける技 4 つのいちばん多い組・運は全部いい方・強化と弱体はずっと・ガードのたびに次の 1 回が 2 倍
export function raidCap(job, lv, sec, mul) {
  const J = RAID_JOB[job] || RAID_JOB.sword, t = Math.max(0, Math.min(32, sec)), n = (cd) => Math.floor(t / cd) + 1;
  const sk = J[1].filter((x) => x[2] <= Math.max(10, lv)), four = sk.map(([cd, d]) => n(cd) * d * 1.15).sort((a, b) => b - a).slice(0, 4).reduce((a, b) => a + b, 0);
  const atk = 1600 * J[0] * 2.2, big = Math.max(atk, ...sk.map((x) => x[1] * 1.15));
  return Math.ceil((four + n(J[0]) * atk + n(5) * big) * (J[2] <= Math.max(10, lv) ? 1.4 : 1) * (J[3] <= Math.max(10, lv) ? 1.25 : 1) * mul);
}
// ごほうび（今ある冒険の素材だけ。島コインは入れない）：戦うたびに ストーンのかけら 1〜3／倒した時の宝箱は 1 人 1 回（floors.js の rollDrop のレイドと同じ物）
export const raidGift = (dmg) => (dmg > 0 ? { stone: dmg >= 200000 ? 3 : dmg >= 80000 ? 2 : 1 } : {});
export const raidChest = (lvl) => ((lvl - 1) % 4 === 1 ? { e_shard: 4, stone: 3, hiden: 1 } : { stone: 8, hiden: 1 });
let raidTableOk = false;
export function _resetRaidTable() { raidTableOk = false; }
async function raidTables(db) {
  if (raidTableOk) return;
  await db.prepare('CREATE TABLE IF NOT EXISTS raid_boss (s TEXT, lvl INTEGER, max INTEGER, hp INTEGER, at INTEGER, PRIMARY KEY (s, lvl)) WITHOUT ROWID').run();
  await db.prepare('CREATE TABLE IF NOT EXISTS raid_run (id TEXT PRIMARY KEY, s TEXT, v TEXT, d TEXT, lvl INTEGER, job TEXT, lv INTEGER, pow REAL, at INTEGER, used TEXT, dmg INTEGER) WITHOUT ROWID').run();
  await db.prepare('CREATE INDEX IF NOT EXISTS raid_run_day ON raid_run (s, v, d)').run();
  await db.prepare('CREATE TABLE IF NOT EXISTS raid_hit (s TEXT, lvl INTEGER, v TEXT, st INTEGER, dmg INTEGER, n INTEGER, last INTEGER, at INTEGER, got INTEGER, PRIMARY KEY (s, lvl, v)) WITHOUT ROWID').run();
  raidTableOk = true;
}
async function raidApi(request, body, { kv, env, v, date, cfg, nowMs, res }) {
  const staff = !!(await readJ(kv, 'staff:' + v, null)), pub = !!(cfg.adventure && cfg.adventure.raid);
  if (!pub && !staff) return res({ error: 'forbidden' }, 403);
  if (!staff) { const need = (cfg.adventure && cfg.adventure.classLv) || 5, life = await siteFile(env, 'life', nowMs), L = life && life[v]; if (L && (L.level || 1) < need) return res({ error: 'lv', need }, 403); } // 冒険と同じ：村人 Lv が足りない人は断る（life.json にいない人は通す）
  const db = env.PLAY_DB; if (!db) return res({ error: 'no db' }, 503);
  await raidTables(db);
  const C = raidCfg(cfg), s = pub ? 'main' : 'test', tries = pub ? C.tries : C.test.tries, hp0 = pub ? C.hp : C.test.hp, w = raidWin(C, nowMs), open = w.open || (!pub && !!C.test.always);
  const count = (n) => { if (typeof kv.n === 'number') kv.n += n; }; // 書いた回数（1 日の上限の数え）
  const boss = async () => {
    const q = () => db.prepare('SELECT lvl, max, hp FROM raid_boss WHERE s = ?1 ORDER BY lvl DESC LIMIT 1').bind(s).first();
    let b = await q();
    if (!b || b.hp <= 0) { const lvl = b ? b.lvl + 1 : 1, max = raidHp(hp0, C.hpUp, lvl); await db.prepare('INSERT OR IGNORE INTO raid_boss (s, lvl, max, hp, at) VALUES (?1, ?2, ?3, ?3, ?4)').bind(s, lvl, max, nowMs).run(); count(1); b = await q(); } // はじめてか、倒したあと：次のボス
    return b;
  };
  const me = await readJ(kv, 'dgr:' + v, {});
  const state = async () => {
    const b = await boss();
    const hits = ((await db.prepare('SELECT v, st, dmg, last, at FROM raid_hit WHERE s = ?1 AND lvl = ?2 AND dmg > 0 ORDER BY dmg DESC, at ASC').bind(s, b.lvl).all()).results) || [];
    const used = Number((await db.prepare('SELECT COUNT(*) AS n FROM raid_run WHERE s = ?1 AND v = ?2 AND d = ?3').bind(s, v, date).first()).n) || 0;
    const won = ((await db.prepare('SELECT h.lvl, h.got FROM raid_hit h JOIN raid_boss b ON b.s = h.s AND b.lvl = h.lvl WHERE h.s = ?1 AND h.v = ?2 AND h.dmg > 0 AND b.hp <= 0').bind(s, v).all()).results) || [];
    const i = hits.findIndex((h) => h.v === v), row = (h) => ({ v: h.v, d: h.dmg, ...(h.st ? { st: 1 } : {}) });
    return { open, from: C.from, to: C.to, next: open ? null : w.next, test: !pub, boss: { lvl: b.lvl, max: b.max, hp: b.hp }, n: hits.length, rank: hits.slice(0, 5).map(row),
      feed: hits.slice().sort((x, y) => y.at - x.at).slice(0, 3).map((h) => ({ ...row(h), d: h.last })), me: { v, d: i >= 0 ? hits[i].dmg : 0, rank: i >= 0 ? i + 1 : null, left: Math.max(0, tries - used) }, kills: won.length, chests: won.filter((x) => !x.got).map((x) => x.lvl) };
  };
  const power = async (job) => raidPow(me, job, likePctOf(await likesNow(kv, cfg, nowMs), (cfg.adventure || {}).like));
  const jobNow = DG_JOBS.includes(me.job) ? me.job : DG_JOBS.includes(body && body.job) ? body.job : 'sword';
  if (request.method === 'GET') return res({ ...(await state()), job: me.job || null, power: await power(jobNow) });
  const act = body && body.do;
  if (act === 'start') {
    if (!open) return res({ error: 'closed', ...(await state()) }, 409);
    const b = await boss(), p = await power(jobNow), id = rid() + rid();
    const r = await db.prepare('INSERT INTO raid_run (id, s, v, d, lvl, job, lv, pow, at) SELECT ?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9 WHERE (SELECT COUNT(*) FROM raid_run WHERE s = ?2 AND v = ?3 AND d = ?4) < ?10').bind(id, s, v, date, b.lvl, jobNow, p.lv, p.pow, nowMs, tries).run();
    if (!r.meta.changes) return res({ error: 'limit', ...(await state()) }, 429);
    count(1);
    return res({ ...(await state()), run: id, job: jobNow, power: p });
  }
  if (act === 'end') {
    const id = String((body && body.run) || '').slice(0, 60), dmg = body && body.dmg;
    const R = await db.prepare('SELECT * FROM raid_run WHERE id = ?1 AND v = ?2 AND s = ?3').bind(id, v, s).first();
    if (!R) return res({ error: 'no run' }, 404);
    const answer = async (o) => { const x = await db.prepare('SELECT hp FROM raid_boss WHERE s = ?1 AND lvl = ?2').bind(s, R.lvl).first(), h = await db.prepare('SELECT dmg FROM raid_hit WHERE s = ?1 AND lvl = ?2 AND v = ?3').bind(s, R.lvl, v).first(); const k = h && h.dmg > 0 ? await db.prepare('SELECT COUNT(*) AS n, SUM(CASE WHEN dmg > ?3 THEN 1 ELSE 0 END) AS up FROM raid_hit WHERE s = ?1 AND lvl = ?2 AND dmg > 0').bind(s, R.lvl, h.dmg).first() : null; return res({ saved: true, ...o, rk: k ? Number(k.up) + 1 : null, of: k ? k.n : 0, lvl: R.lvl, down: !!x && x.hp <= 0, my: h ? h.dmg : 0, ...(await state()) }); };
    if (R.used) return R.used === 'bad' ? res({ error: 'used' }, 409) : answer({ again: true, dmg: R.dmg, gift: raidGift(R.dmg) }); // もう送った印：足さずに前の結果だけ
    const sec = (nowMs - R.at) / 1000, spend = (u, d) => db.prepare('UPDATE raid_run SET used = ?2, dmg = ?3 WHERE id = ?1 AND used IS NULL').bind(id, u, d);
    const late = sec > 900, bad = !Number.isInteger(dmg) || dmg < 0 || dmg > raidCap(R.job, R.lv, sec, R.pow * lvlUp(R.lvl)) ? 'bad damage' : sec < 2.5 && dmg > 0 && dmg < Number((await db.prepare('SELECT hp FROM raid_boss WHERE s = ?1 AND lvl = ?2').bind(s, R.lvl).first() || {}).hp) ? 'bad time' : null; // 早く終わるのは、のこりの体力をけずりきった時だけ
    if (late || bad) { await spend('bad', Number.isInteger(dmg) ? dmg : -1).run(); count(1); return late ? res({ error: 'late' }, 409) : res({ error: bad }, 400); } // 外れ値：体力は引かない。送られた数は raid_run に残る
    const u = rid(); // この送りの印。同時に 2 つ来ても、used を書けた方の 1 回だけ下の 2 文が動く（batch は全部できるか全部やめるか）
    await db.batch([
      spend(u, dmg),
      db.prepare('UPDATE raid_boss SET hp = MAX(0, hp - ?3) WHERE s = ?1 AND lvl = ?2 AND EXISTS (SELECT 1 FROM raid_run WHERE id = ?4 AND used = ?5)').bind(s, R.lvl, dmg, id, u),
      db.prepare('INSERT INTO raid_hit (s, lvl, v, st, dmg, n, last, at, got) SELECT ?1, ?2, ?3, ?4, ?5, 1, ?5, ?6, 0 WHERE EXISTS (SELECT 1 FROM raid_run WHERE id = ?7 AND used = ?8) ON CONFLICT (s, lvl, v) DO UPDATE SET dmg = dmg + excluded.dmg, n = n + 1, last = excluded.last, at = excluded.at').bind(s, R.lvl, v, staff ? 1 : 0, dmg, nowMs, id, u),
    ]);
    count(3);
    return answer({ dmg, gift: raidGift(dmg) });
  }
  if (act === 'claim') {
    const L = (await state()).chests, got = {}, lv = [];
    for (const lvl of L.slice(0, 5)) {
      const r = await db.prepare('UPDATE raid_hit SET got = 1 WHERE s = ?1 AND lvl = ?2 AND v = ?3 AND got = 0').bind(s, lvl, v).run();
      if (!r.meta.changes) continue; // ほかの画面でもう開けた
      count(1); lv.push(lvl); for (const [k, n] of Object.entries(raidChest(lvl))) got[k] = (got[k] || 0) + n;
    }
    return res({ ...(await state()), opened: lv, gift: got });
  }
  return res({ error: 'bad op' }, 400);
}
// いいね応援の %（js/dungeon/floors.js の likePct と同じ）と、今つかえるいいねの数（/me・レイド）
export function likePctOf(likes, L) {
  const c = { src: 'post', per: 100, add: 5, max: 50, ...(L || {}) }, n = Number(likes && likes[['latest', 'sum10'].includes(c.src) ? c.src : 'post']);
  return Number.isFinite(n) && n > 0 && c.per > 0 ? Math.max(0, Math.min(c.max, Math.floor(n / c.per) * c.add)) : 0;
}
async function likesNow(kv, cfg, nowMs) {
  const lk = ((await readJ(kv, 'stats', null)) || {}).likes, fresh = (t) => nowMs - Date.parse(t) < LIKE_OLD, lc = likeCode(((cfg.adventure || {}).like || {}).post);
  return lk ? { ...(fresh(lk.at) ? { latest: lk.latest, sum10: lk.sum10 } : {}), ...(lc && lk.code === lc && fresh(lk.postAt) ? { post: lk.post } : {}) } : null;
}
// ---------- ダンジョンの記録（dungeon.html の「通常」「ボス」。決まりは js/dungeon/floors.js） ----------
//   POST /play/dungeon … { run: 挑戦の名前, mode: 'climb'|'boss', floor: その時の階, end: 終わった, won: 勝って終わった, drops: { 物: 数 } }
//   画面は 10 階ごと（10・20・…）と、挑戦が終わった時だけ送る（1 回の頼みで書くのは dgr:<村人> の 1 キー＝D1 に 1 回）
//   照合：階は 1〜100・前に送った階より先・1 階に 1 秒以上・ドロップは進んだ階と大ボスの数でありえる量まで（js/dungeon/floors.js の rollDrop）。1 日 DG_PER_DAY 回まで・大ボスは 1 日 DG_BOSS_DAY 体まで
//     10 階より多く進んだ時は、途中のまとめが届かなかった人。挑戦の名前（始めた時刻の 36 進）からの時間が足りていれば通す
//   { do: 'get' } 読むだけ（最高階・クラス・控え）／{ do: 'job', job } クラスを決める（1 回だけ。もう決めた人には前のクラスを返す）／{ do: 'save', save } 控えだけ預ける
//   save：端末の冒険の持ち物の控え（文字のまま預かるだけ。順位・島コイン・取引には使わない。数は信用しない）
//   管理者（staff）と、config.adventure.on の時の村人みんな
export const DG_PER_DAY = 60, DG_FLOOR_MS = 1000, DG_BOSS_DAY = 2, DG_SAVE_MAX = 12000, DG_JOBS = ['sword', 'knight', 'mage', 'bow', 'cleric', 'hex'];
const advOpen = (cfg) => !!(cfg && cfg.adventure && cfg.adventure.on); // 冒険をみんなに出しているか
// その間に出る数の上限。step：進んだ階・nb：その間の大ボスの数・key：鍵のボス
const DG_KEYDROP = { r_eye: { e_shard: 6, e_tear: 1, e_core: 1, stone: 3 }, r_angel: { a_feather: 6, a_ring: 1, a_core: 1, stone: 3 } };
export function dgDropMax(k, step, nb, key) {
  if (key) return DG_KEYDROP[key][k] || 0;
  if (k === 'stone') return 2 * step + 10 * nb;
  if (k === 'shard') return 8 * step; // 前の画面の物
  if (k === 'hiden') return 2 * nb;
  if (/^b_(fang|wing|slime|sand)$/.test(k)) return 6 * nb;
  if (/^b_(fang|wing|slime|sand)_[rs]$/.test(k) || k === 'ekey' || k === 'akey') return nb;
  return 0;
}
export function dungeonCheck(me, body, nowMs) {
  const run = String((body && body.run) || '').slice(0, 24), mode = body && body.mode, fl = body && body.floor;
  if (!/^[a-z0-9]{4,24}$/.test(run) || !['climb', 'boss'].includes(mode) || !Number.isInteger(fl) || fl < 1 || fl > 100) return { bad: 'bad floor' };
  const last = me.run && me.run.id === run ? me.run : { id: run, fl: 0, at: 0 };
  const step = mode === 'boss' ? 1 : fl - last.fl;
  const key = mode === 'boss' && body.key != null ? (DG_KEYDROP[body.key] ? body.key : 'x') : null;
  if (key === 'x' || (mode === 'boss' && !key && fl % 25)) return { bad: 'bad floor' };
  if (mode === 'climb' && (step < 0 || (step === 0 && !body.end))) return { bad: 'bad floor' };
  if (last.at && step > 0 && nowMs - last.at < step * DG_FLOOR_MS) return { bad: 'bad floor' };
  if (step > 10 && !last.at) { const st = parseInt(run, 36); if (!(st > nowMs - 60 * 86400e3 && st + step * DG_FLOOR_MS <= nowMs)) return { bad: 'bad floor' }; }
  const nb = mode === 'boss' ? 1 : Math.floor(fl / 25) - Math.floor(last.fl / 25);
  const drops = {}, d = body.drops && typeof body.drops === 'object' ? body.drops : {};
  for (const [k, n] of Object.entries(d)) {
    if (!Number.isInteger(n) || n < 0 || n > dgDropMax(k, Math.max(1, step), nb, key)) return { bad: 'bad item' };
    if (n) drops[k] = n;
  }
  return { run, mode, fl, step, drops, key };
}
async function dungeonRec(body, { request, kv, env, v, date, cfg, nowMs, res }) {
  if (!advOpen(cfg) && !(await readJ(kv, 'staff:' + v, null))) return res({ error: 'forbidden' }, 403);
  const me = await readJ(kv, 'dgr:' + v, { top: 0, clears: 0, bag: {}, run: null, d: date, n: 0 });
  const save = body && typeof body.save === 'string' && body.save.length <= DG_SAVE_MAX && body.save[0] === '{' ? body.save : null, act = body && body.do;
  if (act === 'get') return res({ top: me.top || 0, clears: me.clears || 0, job: me.job || null, save: me.save || null });
  // 冒険は村人 Lv（config.adventure.classLv）から（12/13）。公開の life.json の Lv で見る（読めない時・life.json にいない管理者用の村人は通す）。管理者は Lv に関係なく
  { const need = (cfg.adventure && cfg.adventure.classLv) || 5, life = await siteFile(env, 'life', nowMs), L = life && life[v]; if (L && (L.level || 1) < need && !(await readJ(kv, 'staff:' + v, null))) return res({ error: 'lv', need }, 403); }
  if (act === 'job' || act === 'save') {
    if (act === 'job' && !DG_JOBS.includes(body.job)) return res({ error: 'bad op' }, 400);
    if (act === 'job' && me.job) return res({ job: me.job }); // 1 回決めたら変えられない
    const n0 = me.d === date ? me.n || 0 : 0; if (n0 >= DG_PER_DAY) return res({ error: 'limit' }, 429);
    const o = { ...me, d: date, n: n0 + 1, ...(act === 'job' ? { job: body.job } : save ? { save } : {}) };
    await dgPut(kv, v, o);
    return res({ saved: true, job: o.job || null });
  }
  const c = dungeonCheck(me, body, nowMs);
  if (c.bad) return res({ error: c.bad }, 400);
  const n = me.d === date ? me.n || 0 : 0;
  if (n >= DG_PER_DAY) return res({ error: 'limit', top: me.top || 0 }, 429);
  const bd = me.bd && me.bd.d === date ? me.bd.n : 0, big = c.mode === 'boss' && !c.key && body.won === true; // 大ボス（鍵のボスは鍵の数で止まる）
  if (big && bd >= DG_BOSS_DAY) return res({ error: 'limit', top: me.top || 0 }, 429);
  const reached = c.mode === 'climb' ? (body.end && !body.won ? c.fl - 1 : c.fl) : 0;
  const bag = me.bag && typeof me.bag === 'object' ? me.bag : {};
  for (const [k, x] of Object.entries(c.drops)) bag[k] = (bag[k] || 0) + x;
  const up = reached > (me.top || 0), iso = new Date(nowMs).toISOString();
  const out = { ...me, top: Math.max(me.top || 0, reached), ...(up ? { topAt: iso } : {}), clears: (me.clears || 0) + (c.mode === 'climb' && body.end && body.won && c.fl === 100 ? 1 : 0), bag, run: c.mode === 'boss' ? me.run || null : body.end ? null : { id: c.run, fl: c.fl, at: nowMs }, d: date, n: n + 1, ...(big ? { bd: { d: date, n: bd + 1 } } : {}), ...(save ? { save } : {}), at: new Date(nowMs).toISOString() };
  await dgPut(kv, v, out);
  if (up) await dgTopSeen(request, kv, v, out.top, iso, nowMs).catch((e) => console.log('dg top', String(e && e.message || e).slice(0, 200))); // 冒険のランキング：最高の階が上がった時だけ
  return res({ saved: true, top: out.top, clears: out.clears, left: DG_PER_DAY - n - 1 });
}
const dgPut = (kv, v, o) => kv.put('dgr:' + v, JSON.stringify(o));
// 島コインのみんなのランキング（rank.html の「島コイン」）：GET /play/arcade/top?game=coin で読む（表は art:coin の 1 キー。ゲーセンと同じ形）
//   /play/coin（coinApi）で今の枚数を出すたびに coinTopSeen が表を確かめる。書くのは
//     ・上位 COIN_TOP_KEEP 人に入る・出る時、順位の並びが変わる時（すぐ書く）
//     ・並びは同じで枚数だけ変わった時は、表を最後に書いてから COIN_TOP_STALE_MS たってから（書き込みを増やしすぎない）
//   同じ枚数・上位に入らない人は書かない（読むだけ）。管理者用の村人は st: 1（画面は admin と出す）
export const COIN_TOP_KEEP = 50, COIN_TOP_STALE_MS = 5 * 60e3;
// 表に自分の今の枚数を当てる。{ rows, must（並びが変わった） } か、変わらなければ null
export function coinTopRank(rows, row, keep = COIN_TOP_KEEP) {
  const a = (Array.isArray(rows) ? rows : []).filter((r) => r && r.v).slice(0, keep);
  const i = a.findIndex((r) => r.v === row.v);
  if (i >= 0 && a[i].s === row.s && !!a[i].st === !!row.st) return null;
  const b = a.filter((r) => r.v !== row.v);
  if (row.s > 0) b.push(row);
  b.sort((x, y) => y.s - x.s || String(x.at).localeCompare(String(y.at)));
  const out = b.slice(0, keep);
  if (i < 0 && !out.some((r) => r.v === row.v)) return null; // 上位に入らない
  const order = (L) => L.map((r) => r.v).join(',');
  return { rows: out, must: order(out) !== order(a) };
}
// 全員分を作り直す（15 分ごとの cron と、表がまだない時の 1 回）。島コインの数＝公開の life.json の L.coin ＋ まだ毎日の更新に入っていない分（wsPending と同じ）。
//   まだ入っていない分がある人だけ（3 日分の pd:・wk: のキーの一覧から）くわしく数える。ほかの人は life.json の数のまま（読みを増やしすぎない）。
//   管理者用の村人（staff:）は life.json にいないので、いつもくわしく数えて st: 1。書くのは表が変わった時だけ（1 回）
export async function coinTopRebuild(env, kv, nowMs) {
  const cfg = await siteConfig(env, nowMs);
  if (!coinCfg(cfg).on) return null;
  const life = (await siteFile(env, 'life', nowMs)) || {};
  const each = async (prefix, fn) => { let cur; do { const l = await kv.list({ prefix, cursor: cur }); for (const k of l.keys || []) await fn(k.name); cur = l.list_complete ? null : l.cursor; } while (cur); };
  const busy = new Set(), staff = new Set();
  for (let i = 2; i >= 0; i--) { const d = jstDate(nowMs - i * 86400e3); for (const pre of ['pd:', 'wk:']) await each(pre + d + ':', (k) => { const v = k.slice(pre.length + d.length + 1); if (validKey(v)) busy.add(v); }); }
  await each('staff:', (k) => { const v = k.slice(6); if (validKey(v)) { staff.add(v); busy.add(v); } });
  const coins = new Map();
  for (const [v, L] of Object.entries(life)) if (validKey(v) && L && typeof L === 'object') coins.set(v, mkHave(L, null, MK_COIN));
  for (const v of busy) { if (!life[v] && !staff.has(v)) continue; try { const P = await wsPending(kv, env, v, nowMs); coins.set(v, mkHave(simulate(cfg, P.L0, P.gains, P.ops).L, null, MK_COIN)); } catch (e) { /* life.json の数のまま */ } }
  const t = await readJ(kv, 'art:coin', { rows: [] }), old = new Map((Array.isArray(t.rows) ? t.rows : []).filter((r) => r && r.v).map((r) => [r.v, r]));
  const at = new Date(nowMs).toISOString();
  const rows = [...coins].filter(([, s]) => s > 0).map(([v, s]) => ({ v, s, at: old.has(v) && old.get(v).s === s ? old.get(v).at : at, ...(staff.has(v) ? { st: 1 } : {}) }))
    .sort((x, y) => y.s - x.s || String(x.at).localeCompare(String(y.at))).slice(0, COIN_TOP_KEEP);
  const same = t.full && JSON.stringify(rows.map((r) => [r.v, r.s, !!r.st])) === JSON.stringify((t.rows || []).map((r) => [r.v, r.s, !!r.st]));
  const out = { rows, at, full: 1 };
  if (!same) await kv.put('art:coin', JSON.stringify(out));
  return out;
}
async function coinTopSeen(request, kv, v, coin, nowMs) {
  const s = Math.max(0, Math.floor(Number(coin) || 0)), t = await readJ(kv, 'art:coin', { rows: [] });
  const old = (Array.isArray(t.rows) ? t.rows : []).find((r) => r && r.v === v);
  const st = old ? !!old.st : s > 0 && !!(await readJ(kv, 'staff:' + v, null)); // 管理者か読むのは、表に入りそうな人だけ
  const at = new Date(nowMs).toISOString(), next = coinTopRank(t.rows, { v, s, at: old && old.s === s ? old.at : at, ...(st ? { st: 1 } : {}) });
  if (!next) return false;
  if (!next.must && t.at && nowMs - Date.parse(t.at) < COIN_TOP_STALE_MS) return false; // 枚数だけ：少し待つ
  await kv.put('art:coin', JSON.stringify({ rows: next.rows, at, ...(t.full ? { full: 1 } : {}) }));
  const cache = arcCache(); if (cache) await cache.delete(arcTopReq(request, 'coin')).catch(() => {});
  return true;
}

// 冒険のみんなのランキング（rank.html の「冒険」。12/13 本人「ランキングにエンドレス階数のせてほしい」）：通常モードでたどり着いた最高の階（dgr:<村人>.top）の高い順。
//   GET /play/arcade/top?game=dg で読む（表は art:dg の 1 キー。島コインと同じ形）。dungeonRec で top が上がった時だけ dgTopSeen が表を直す（上位に入らない人は書かない）。
//   同じ階なら先に着いた人が上（at＝その階に着いた時。dgr: の topAt）。表がまだない時は dgr: を 1 回だけ読んで作る（dgTopRebuild）。管理者用の村人は st: 1（画面は admin）
export const DG_TOP_KEEP = 50;
export async function dgTopRebuild(kv, nowMs) {
  const each = async (prefix, fn) => { let cur; do { const l = await kv.list({ prefix, cursor: cur }); for (const k of l.keys || []) await fn(k.name); cur = l.list_complete ? null : l.cursor; } while (cur); };
  const staff = new Set(), rows = [], at = new Date(nowMs).toISOString();
  await each('staff:', (k) => { const v = k.slice(6); if (validKey(v)) staff.add(v); });
  await each('dgr:', async (k) => { const v = k.slice(4); if (!validKey(v)) return; const me = await readJ(kv, k, null), s = Math.max(0, Math.floor(Number(me && me.top) || 0)); if (s > 0) rows.push({ v, s, at: String((me && (me.topAt || me.at)) || at), ...(staff.has(v) ? { st: 1 } : {}) }); });
  rows.sort((x, y) => y.s - x.s || String(x.at).localeCompare(String(y.at)));
  const out = { rows: rows.slice(0, DG_TOP_KEEP), at, full: 1 };
  await kv.put('art:dg', JSON.stringify(out));
  return out;
}
export async function dgTopSeen(request, kv, v, top, at, nowMs) {
  const t = await readJ(kv, 'art:dg', null);
  if (!t || !t.full) await dgTopRebuild(kv, nowMs); // はじめの 1 回（いま書いた dgr: も入る）
  else {
    const old = (Array.isArray(t.rows) ? t.rows : []).find((r) => r && r.v === v), s = Math.max(0, Math.floor(Number(top) || 0));
    if (!coinTopRank(t.rows, { v, s, at }, DG_TOP_KEEP)) return false; // 上位に入らない・変わらない：書かない
    const st = old ? !!old.st : !!(await readJ(kv, 'staff:' + v, null));
    const next = coinTopRank(t.rows, { v, s, at, ...(st ? { st: 1 } : {}) }, DG_TOP_KEEP); if (!next) return false;
    await kv.put('art:dg', JSON.stringify({ rows: next.rows, at: new Date(nowMs).toISOString(), full: 1 }));
  }
  const cache = arcCache(); if (cache && request) await cache.delete(arcTopReq(request, 'dg')).catch(() => {});
  return true;
}

// ==== 工房の決まり：ここから（worker.mjs にも同じ物） ====
export const WS_DEF = { perDay: 20, keepDays: 8 };
export const wsCfg = (config) => ({ ...WS_DEF, ...((config && config.workshop) || {}) });
export const WS_TIER_ORDER = ['hand', 'wood', 'stone', 'iron', 'gold', 'diamond'];
// 道具か（wood_axe → { kind: 'axe', tier: 'wood' }）
export function wsTool(item) { const m = /^(?:(wood|stone|iron|gold|diamond)_)?(axe|pickaxe|hoe|shovel|sword|fishing_rod)$/.exec(item || ''); return m ? { kind: m[2], tier: m[1] || 'wood' } : null; }
export const wsItem = (config, item) => (config && config.items && Object.prototype.hasOwnProperty.call(config.items, item) ? config.items[item] : null);
export const wsName = (config, item) => (wsItem(config, item) || {}).name || item;
export const isLegend = (config, item) => (wsItem(config, item) || {}).rarity === 'legend';
// 持ち物に枠はない（12/12 本人）。同じ物は 1 つにまとめ、1 種類 WS_MAX 個まで持てる
export const WS_MAX = 999;
export function countOf(inv, item) { let n = 0; for (const s of inv || []) if (s && s.item === item && !wsTool(s.item)) n += s.n || 0; return n; }
export function invCounts(inv) { const o = {}; for (const s of inv || []) if (s && !wsTool(s.item)) o[s.item] = (o[s.item] || 0) + (s.n || 0); return o; }
// 入れて、入らなかった数（1 種類 WS_MAX 個をこえた分）を返す
const putNew = (inv, o) => { const i = inv.findIndex((s) => !s); if (i >= 0) inv[i] = o; else inv.push(o); };
export function addTo(inv, item, n) {
  if (wsTool(item)) return n;
  const k = Math.max(0, Math.min(n, WS_MAX - countOf(inv, item)));
  if (k > 0) { const s = inv.find((x) => x && x.item === item); if (s) s.n += k; else putNew(inv, { item, n: k }); }
  return n - k;
}
// n 個とる（足りなければ何もしないで false）。うしろの枠から
export function takeFrom(inv, item, n) {
  if (!(n > 0) || countOf(inv, item) < n) return false;
  for (let i = inv.length - 1; i >= 0 && n > 0; i--) { const s = inv[i]; if (s && s.item === item && !wsTool(s.item)) { const k = Math.min(n, s.n); s.n -= k; n -= k; if (!s.n) inv[i] = null; } }
  return true;
}
// 交換の「どれでも」：@fish（魚）・@legend（激レア）
export const WS_GROUPS = { '@fish': '魚（どれでも）', '@legend': '激レア（どれでも）' };
const inGroup = (config, g, item) => (g === '@fish' ? /^fish_/.test(item) : g === '@legend' ? isLegend(config, item) : item === g);
export const groupCount = (config, inv, g) => Object.entries(invCounts(inv)).reduce((a, [k, n]) => a + (inGroup(config, g, k) ? n : 0), 0);
// そのグループで持っている物（多い物から）[[物, 数]]。画面の「えらぶ」にも使う
export const groupItems = (config, inv, g) => Object.entries(invCounts(inv)).filter(([k]) => inGroup(config, g, k)).sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1));
// 「どれでも」の自動の選び方：多い物から n 個 { 物: 数 }
export function groupAuto(config, inv, g, n) {
  const out = {};
  for (const [k, have] of groupItems(config, inv, g)) { if (n <= 0) break; const m = Math.min(n, have); out[k] = m; n -= m; }
  return out;
}
// pick（{ 物: 数 }）があれば、そのグループの分はその通りに出す（合計がちょうど n でないとだめ）。なければ多い物から
function takeGroup(config, inv, g, n, pick = null) {
  if (!g.startsWith('@')) return takeFrom(inv, g, n);
  if (groupCount(config, inv, g) < n) return false;
  const mine = pick ? Object.entries(pick).filter(([k]) => inGroup(config, g, k)) : [];
  const plan = mine.length ? mine : Object.entries(groupAuto(config, inv, g, n));
  if (plan.reduce((a, [, m]) => a + m, 0) !== n) return false;
  for (const [k, m] of plan) if (!takeFrom(inv, k, m)) return false;
  return true;
}

// ---------- 道具を作る（材料は自分の持ち物から。原木 → 板 → 棒は足りない時に自動で） ----------
// counts（{ 物: 数 }）で recipe を作れるか。{ ok, after（使ったあとの数）, missing }
export function craftUse(counts, recipe, CC) {
  const s = { ...counts }, inter = (CC && CC.intermediates) || { planks: { from: { log: 1 }, makes: 4 }, stick: { from: { planks: 2 }, makes: 4 } }, missing = {};
  const take = (it, n) => { const have = s[it] || 0, k = Math.min(have, n); s[it] = have - k; return n - k; };
  let planks = 0, sticks = 0;
  for (const [it, n] of Object.entries(recipe.from || {})) {
    if (it === 'planks') planks += n; else if (it === 'stick') sticks += n;
    else { const left = take(it, n); if (left) missing[it] = (missing[it] || 0) + left; }
  }
  const stLeft = take('stick', sticks);
  if (stLeft) { const b = Math.ceil(stLeft / inter.stick.makes); planks += b * inter.stick.from.planks; s.stick = (s.stick || 0) + b * inter.stick.makes - stLeft; }
  const plLeft = take('planks', planks);
  if (plLeft) { const b = Math.ceil(plLeft / inter.planks.makes), lack = take('log', b * inter.planks.from.log); if (lack) missing.log = (missing.log || 0) + lack; else s.planks = (s.planks || 0) + b * inter.planks.makes - plLeft; }
  for (const k of Object.keys(s)) if (!s[k]) delete s[k];
  return Object.keys(missing).length ? { ok: false, missing } : { ok: true, after: s };
}
// その道具のレシピが開いているか。開いていれば null、まだなら { text, badge, tier }
export function recipeLock(config, key, L) {
  const CC = (config && config.crafting) || {}, r = CC.recipes && CC.recipes[key];
  if (!r) return { text: 'ない道具' };
  const U = wsCfg(config).unlock || {};
  if ((U.start || []).includes(key)) return null;
  const BG = (config && config.badges) || {}, badge = (U.kinds || {})[r.tool], B = BG.list && BG.list[badge], bn = B ? B.name : badge;
  const have = L && L.badges && Number.isInteger(L.badges[badge]) ? L.badges[badge] : -1, names = BG.tierNames || ['銅', '銀', '金', 'ダイヤ'];
  if (r.tier === 'wood') {
    if (((L && L.level) || 1) >= (U.woodLevel || 1) || have >= 0) return null;
    return { text: `Lv${U.woodLevel} か「${bn}」の銅バッジで作れる`, badge, tier: 0, level: U.woodLevel };
  }
  const need = (U.tiers || {})[r.tier];
  if (!Number.isInteger(need)) return { text: '今は作れない' };
  return have >= need ? null : { text: `「${bn}」の${names[need]}バッジで作れる`, badge, tier: need };
}
// バッジ（熟練度）の数（js/combat.js の badgeCount と同じ）と、次の段まで
export function wsBadgeCount(L, stat) { let v = L; for (const p of String(stat).split('.')) v = v == null ? undefined : v[p]; if (Array.isArray(v)) return v.length; if (v && typeof v === 'object') v = v.total; return Math.floor(Number(v) || 0); }
export function badgeNext(config, L) {
  const BG = (config && config.badges) || {}, out = [];
  for (const [id, B] of Object.entries(BG.list || {})) {
    if (B.founder || !Array.isArray(B.tiers)) continue;
    const n = wsBadgeCount(L || {}, B.stat), tier = B.tiers.reduce((t, x, i) => (n >= x ? i : t), -1), next = B.tiers[tier + 1];
    out.push({ id, name: B.name, unit: B.unit || '', note: B.note || '', count: n, tier, next: next ?? null, nextTier: next == null ? null : tier + 1, left: next == null ? 0 : next - n });
  }
  return out;
}

// ---------- トレード（掲示板。出した物は島があずかる。画面 js/play/trade.js・受け口の /play/trade・毎日の更新 tools/market.js） ----------
// 品と数は [[物, 数]]。物は持ち物の物か 'coin'（島コイン。持ち物ではなく L.coin の数。今はまだだれも持っていない）
// 頼みは工房と同じ列（wk:）に積む。持ち物を本当に動かすのは毎日の更新：
//   { t: 'mpost', pid, give, want, to? } 出す（give をあずける。to は指名した相手）
//   { t: 'mtake', pid, pay } 受ける（pay＝募集のほしい物をあずける。朝、押した時刻が早い 1 人だけ入れかえ、ほかの人には返す）
//   { t: 'mcancel', pid } 取り下げ（朝に give を返す）
export const MK_DEF = { open: 3, postPerDay: 5, takePerDay: 5, days: 3, fromDay: 3, kinds: 3, maxN: 999, coinMax: 99999, keepDone: 40 };
export const mkCfg = (config) => ({ ...MK_DEF, ...((config && config.market) || {}) });
export const MK_COIN = 'coin';
export const MK_OPS = ['mpost', 'mtake', 'mcancel'];
export const mkName = (config, it) => (it === MK_COIN ? '島コイン' : wsName(config, it));
// 出せる物か（道具・耐久のある物・noTrade の物・market.deny は出せない。バッジ・称号は持ち物ではないので出せない）
export function mkItemOk(config, it) {
  if (it === MK_COIN) return true;
  const I = typeof it === 'string' ? wsItem(config, it) : null;
  return !!I && !wsTool(it) && !I.noTrade && !I.durability && !(mkCfg(config).deny || []).includes(it);
}
// 品と数の並びが正しいか（1〜kinds 種類・同じ物は 1 回・数は 1〜maxN、コインは 1〜coinMax）。正しければ null、だめならわけ
export function mkListBad(config, list) {
  const K = mkCfg(config), seen = new Set();
  if (!Array.isArray(list) || !list.length || list.length > K.kinds) return '品の数がちがう';
  for (const e of list) {
    if (!Array.isArray(e) || e.length !== 2) return '形がちがう';
    const [it, n] = e;
    if (!mkItemOk(config, it)) return `${typeof it === 'string' ? mkName(config, it).slice(0, 20) : '?'}は出せない`;
    if (seen.has(it)) return '同じ物が 2 回ある';
    seen.add(it);
    if (!Number.isInteger(n) || n < 1 || n > (it === MK_COIN ? K.coinMax : K.maxN)) return '数がちがう';
  }
  return null;
}
export const mkText = (config, list) => (list || []).map(([it, n]) => `${mkName(config, it)}${n > 1 ? ` ${n}` : ''}`).join('・');
export const mkHave = (L, inv, it) => (it === MK_COIN ? Math.max(0, Math.floor(Number(L && L.coin) || 0)) : countOf(inv, it));
// あずける：list を inv（と L.coin）からとる。足りなければ何もとらずに { why }。とれたら { coin: 減るコインの数 }
function mkHold(config, L, inv, list) {
  for (const [it, n] of list) if (mkHave(L, inv, it) < n) return { why: `${mkName(config, it)}が足りない` };
  let coin = 0;
  for (const [it, n] of list) if (it === MK_COIN) coin += n; else takeFrom(inv, it, n);
  return { coin };
}
// 返す・渡す：list を L の持ち物へ入れる（コインは L.coin へ）。入らなかった分 [[物, 数]] を返す
export function mkGive(config, L, list) {
  const over = [];
  L.inv = L.inv || [];
  for (const [it, n] of list || []) {
    if (it === MK_COIN) { L.coin = mkHave(L, null, MK_COIN) + n; continue; }
    const left = addTo(L.inv, it, n);
    if (left) over.push([it, left]);
  }
  return over;
}
// ---------- マーケット（取引所。掲示板の募集のうち ex: 1 の物＝品 1 種類 ⇄ 島コイン。画面 js/play/market.js） ----------
//   出品＝{ give: [[品, n]], want: [['coin', 1 個の値段 × n]] }・買い注文＝{ give: [['coin', 値段 × n]], want: [[品, n]] }。1 個の値段は整数
//   買う・売る（mtake）は 1 件まるごと。毎日の更新（tools/market.js）が、値段の合う出品と買い注文を自動で決める（数が合わなければ残りは並んだまま。値段は先に出ていた方）
//   受け取るコインから手数料（fee）を引く。注文（出す・買う／売る・取り下げ）は 1 日 perDay 回まで。頼みには ex: 1 が付く（受け口が付ける）
//   on：みんなに出す。staff：管理者（staff・localhost の見本）だけに画面を出す
export const EX_DEF = { on: false, staff: true, fee: 0.05, perDay: 3, open: 5, days: 7, maxUnit: 9999, keepDone: 60, keepDays: 30 };
export const exCfg = (config) => ({ ...EX_DEF, ...((config && config.market && config.market.ex) || {}) });
export function exOrder(p) {
  if (!p || !Array.isArray(p.give) || !Array.isArray(p.want) || p.give.length !== 1 || p.want.length !== 1) return null;
  const [g, gn] = p.give[0] || [], [w, wn] = p.want[0] || [];
  const mk = (side, item, n, coin) => (typeof item === 'string' && item !== MK_COIN && Number.isInteger(n) && n > 0 && Number.isInteger(coin) && coin > 0 && coin % n === 0 ? { side, item, n, coin, unit: coin / n } : null);
  if (g !== MK_COIN && w === MK_COIN) return mk('sell', g, gn, wn);
  if (g === MK_COIN && w !== MK_COIN) return mk('buy', w, wn, gn);
  return null;
}
// 注文として正しいか（品 1 種類とコイン・値段は 1〜maxUnit・指名なし）。正しければ null
export function exBad(config, p) {
  const o = exOrder(p);
  if (!o) return 'マーケットの形がちがう';
  if (o.unit > exCfg(config).maxUnit) return '値段が高すぎる';
  if (p.to != null) return 'マーケットは指名できない';
  return null;
}
export const exNet = (config, c) => c - Math.floor(c * exCfg(config).fee); // 受け取るコイン（手数料を引いた後）
// 頼んでよいか（受け口がその場で確かめる）。よければ null、だめならわけ
//   ctx：{ v, me（村人の行。joinedDay）, day（町の今の日）, board（data/market.json の posts）, pend（まだ朝に入っていない自分の頼み）, todayOps（きょう積んだ自分の頼み）, isVillager(key), exOk（マーケットを使える人か） }
//   マーケットの注文（ask.ex か、募集が ex）は、掲示板とは別に数える（同時に ex.open 件・1 日 ex.perDay 回。取り下げも 1 回）
export function mkAskBad(config, ask, ctx) {
  const K = mkCfg(config), X = exCfg(config), board = ctx.board || [], pend = ctx.pend || [], todays = ctx.todayOps || [];
  if (!ctx.me || ctx.me.staff) return '島の村人だけ';
  if (!((ctx.me.joinedDay || 0) + K.fromDay - 1 <= (ctx.day || 0))) return `島に来て ${K.fromDay} 日目から`;
  const cancelled = new Set(pend.filter((o) => o && o.t === 'mcancel').map((o) => o.pid));
  const p = ask.t === 'mpost' ? null : board.find((x) => x.id === ask.pid);
  const ex = ask.t === 'mpost' ? !!ask.ex : !!(p && p.ex);
  if (ex) {
    if (!ctx.exOk) return 'マーケットはまだ準備中';
    if (todays.filter((o) => o && o.ex).length >= X.perDay) return `マーケットの注文は 1 日 ${X.perDay} 回まで`;
  }
  if (ask.t === 'mpost') {
    if (ex) {
      const bad = exBad(config, ask);
      if (bad) return bad;
      const open = board.filter((x) => x.by === ctx.v && x.ex && !cancelled.has(x.id)).length + pend.filter((o) => o && o.t === 'mpost' && o.ex).length;
      return open >= X.open ? `マーケットの注文は同時に ${X.open} 件まで` : null;
    }
    if (ask.to != null) { if (ask.to === ctx.v) return '自分は指名できない'; if (!ctx.isVillager || !ctx.isVillager(ask.to)) return 'いない村人'; }
    const open = board.filter((x) => x.by === ctx.v && !x.ex && !cancelled.has(x.id)).length + pend.filter((o) => o && o.t === 'mpost' && !o.ex).length;
    if (open >= K.open) return `出せるのは同時に ${K.open} 件まで`;
    if (todays.filter((o) => o && o.t === 'mpost' && !o.ex).length >= K.postPerDay) return `出せるのは 1 日 ${K.postPerDay} 件まで`;
    return null;
  }
  if (!p) return 'もうない募集';
  if (ask.t === 'mcancel') return p.by !== ctx.v ? '自分の募集ではない' : cancelled.has(p.id) ? 'もう取り下げた' : null;
  if (ask.t !== 'mtake') return '形がちがう';
  if (p.by === ctx.v) return '自分の募集';
  if (p.to && p.to !== ctx.v) return 'ほかの人への申し込み';
  if (pend.some((o) => o && o.t === 'mtake' && o.pid === p.id)) return 'もう交換を押した';
  if (!ex && todays.filter((o) => o && o.t === 'mtake' && !o.ex).length >= K.takePerDay) return `受けられるのは 1 日 ${K.takePerDay} 件まで`;
  return null;
}

// ---------- 島コイン（config.coin。数えるのは受け口の /play/coin。画面は数を出すだけ。L.coin に入れるのは毎日の更新） ----------
// もらう：ミッション（その日の遊びの回数がとどいたら 1 回ずつ）・お店や施設の仕事（時給 × 働いた時間 ＋ 売れた数 × sale）。1 日にもらえるのは dayMax 枚まで
// 使う：ルーレット（かけた分を出して、当たれば倍）・メダル（price.medal = [島コイン, メダル]）・お薬・ガチャ（着せ替え・インテリア）
// 数はみんな仮。持ち主が決めたら config.coin を書きかえる（ここは書かなかった時の値）
export const COIN_DEF = {
  on: false, dayMax: 300, workMaxH: 3, workStepMin: 15,
  slots: 5, // いつも出しておくミッションの数
  missions: [ // ここから出る（はじめの 5 つは前から）
    { id: 'fish3', name: '釣りを 3 回', stat: 'fish', n: 3, coin: 20 },
    { id: 'treasure', name: '宝探しをする', stat: 'treasure', n: 1, coin: 15 },
    { id: 'chore3', name: 'おてつだいを 3 回', stat: 'chores', n: 3, coin: 15 },
    { id: 'arcade', name: 'ゲーセンで遊ぶ', stat: 'arcade', n: 1, coin: 10 },
    { id: 'fish5', name: '釣りを 5 回', stat: 'fish', n: 5, coin: 30 },
    { id: 'fish1', name: '釣りを 1 回', stat: 'fish', n: 1, coin: 10 },
    { id: 'chore1', name: 'おてつだいを 1 回', stat: 'chores', n: 1, coin: 10 },
    { id: 'chore5', name: 'おてつだいを 5 回', stat: 'chores', n: 5, coin: 25 },
    { id: 'spin3', name: 'ルーレットを 3 回', stat: 'spins', n: 3, coin: 15 },
  ],
  jobs: {
    lemonshop: { name: 'レモンティー屋', hour: 20, sale: 3, sales: [2, 6] },
    bakery: { name: 'パン屋', hour: 20, sale: 3, sales: [2, 6] },
    hospital: { name: '病院', hour: 30, sale: 5, sales: [0, 3] },
    pharmacy: { name: '薬局', hour: 25, sale: 2, sales: [1, 5] },
    arcade: { name: 'ゲームセンター', hour: 20, sale: 1, sales: [3, 10] },
    stadium: { name: '競技場', hour: 20, sale: 2, sales: [1, 6] },
    zoo: { name: '動物園', hour: 20, sale: 2, sales: [1, 6] },
    fishspot: { name: '釣り場', hour: 15, sale: 2, sales: [1, 5] },
    shop: { name: '店', hour: 20, sale: 2, sales: [2, 6] },
    inn: { name: '宿屋', hour: 20, sale: 4, sales: [0, 3] },
    onsen: { name: '温泉', hour: 20, sale: 2, sales: [1, 5] },
    library: { name: '図書館', hour: 15, sale: 0, sales: [0, 0] },
    school: { name: '学校', hour: 15, sale: 0, sales: [0, 0] },
  },
  price: { medal: [100, 10], medicine: 10, gachaLook: 300, gachaRoom: 300, forge: [100, 200, 400] }, // forge：冒険の装備を 作る・★2 へ強化・★3 へ強化（12/12 本人「装備を作る・強化する時もコインがいる」）
  roulette: { min: 1, max: 100, perDay: 50 }, // 1 回に賭ける合計の枚数の幅・1 日に回せる数
  runner: { perRun: 30, perDay: 100, maxSpeed: 16, perM: 0.25 }, // 島ダッシュ：1 回・1 日にもらえる島コイン、1 秒に走れる m・1 m あたりのコインの数の上限（ありえない記録をはねる）
  gacha: { rate: { N: 70, R: 25, SR: 4.2, SSR: 0.8 }, roomRate: { N: 66, R: 28, SR: 5, SSR: 1 }, skinRate: 0.18, dupBack: 20 }, // 段の確率は gacha_test.html と同じ（着せ替え・インテリア）。持っている物が出たら dupBack 枚もどす
};
export function coinCfg(config) {
  const c = (config && config.coin) || {};
  return { ...COIN_DEF, ...c, price: { ...COIN_DEF.price, ...(c.price || {}) }, roulette: { ...COIN_DEF.roulette, ...(c.roulette || {}) }, runner: { ...COIN_DEF.runner, ...(c.runner || {}) }, gacha: { ...COIN_DEF.gacha, ...(c.gacha || {}) }, jobs: c.jobs || COIN_DEF.jobs, missions: c.missions || COIN_DEF.missions };
}
// ミッション（12/10 本人）：いつも 5 つ（day.ms = [{ id, b }]。b はその枠に出た時の回数）。できて島コインを受け取ったら、その枠にすぐ次のミッションがランダムで出る（同じ物がまた出てもよい）。
//   1 日にもらえるのは dayMax（300）枚まで。とどいたら「今日のミッションはおしまい」。はじめの 5 つは一覧の前から（見本・テストで同じになる）
const MS_ONCE = { treasure: 1, arcade: 1 }; // 1 日 1 回しか増えない回数（もう増えない時は次に出さない）
const msVal = (day, st) => (day && day[st] === true ? 1 : Number(day && day[st]) || 0);
export function coinMissionSlots(config, day, rnd = Math.random) {
  const C = coinCfg(config), pool = C.missions, n = C.slots || 5;
  const pick = () => { const ok = pool.filter((m) => !(MS_ONCE[m.stat] && msVal(day, m.stat) >= 1)); const m = ok[Math.floor(rnd() * ok.length)] || pool[0]; return { id: m.id, b: msVal(day, m.stat) }; };
  if (!Array.isArray(day.ms)) day.ms = pool.slice(0, n).map((m) => ({ id: m.id, b: 0 }));
  day.ms = day.ms.filter((s) => s && pool.some((m) => m.id === s.id));
  while (day.ms.length < n) day.ms.push(pick());
  return pick;
}
// 回数がとどいた枠 [{ k, id, name, coin }]（書きかえない）
export function coinMissionsDue(config, day) {
  const C = coinCfg(config), ms = Array.isArray(day && day.ms) ? day.ms : C.missions.slice(0, C.slots || 5).map((m) => ({ id: m.id, b: 0 }));
  if (coinRoom(config, day) <= 0) return [];
  return ms.map((s, k) => { const m = C.missions.find((q) => q.id === s.id); return m && msVal(day, m.stat) - s.b >= m.n ? { k, id: m.id, name: m.name, coin: m.coin } : null; }).filter(Boolean);
}
// とどいた枠の島コインを受け取り（earn(m) がもらえた枚数を返す）、その枠に次のミッションを出す。もらった物 [{ id, name, coin }]
export function coinMissionStep(config, day, earn, rnd = Math.random) {
  const pick = coinMissionSlots(config, day, rnd), out = [];
  for (const d of coinMissionsDue(config, day)) { if (coinRoom(config, day) <= 0) break; const got = earn(d); (day.mis = day.mis || []).push(d.id); out.push({ id: d.id, name: d.name, coin: got }); day.ms[d.k] = pick(); }
  return out;
}
// きょうまだもらえる島コイン（dayMax から、きょうもらった分 day.coinIn を引く）
export const coinRoom = (config, day) => Math.max(0, coinCfg(config).dayMax - (Number(day && day.coinIn) || 0));
// 働いた分：分（min）を workStepMin ごとに切り捨て、1 日 workMaxH 時間まで。売れた数は 1 時間ごとに sales の間（rnd で決める）
export function coinWorkPay(config, job, min, doneMin, rnd) {
  const C = coinCfg(config), J = C.jobs[job];
  if (!J) return null;
  const step = Math.max(1, C.workStepMin), left = Math.max(0, C.workMaxH * 60 - (doneMin || 0));
  const m = Math.min(left, Math.floor(Math.max(0, min) / step) * step);
  const [a, b] = Array.isArray(J.sales) ? J.sales : [0, 0];
  let sold = 0; const hours = m / 60;
  for (let h = 0; h < Math.ceil(hours); h++) { const part = Math.min(1, hours - h); sold += Math.round((a + Math.floor(rnd() * (b - a + 1))) * part); }
  return { min: m, sold, wage: Math.round(J.hour * hours), bonus: sold * (J.sale || 0) };
}
// ガチャ：段（N・R・SR・SSR）を rate で引く
export function coinGachaRank(config, rnd, kind = 'look') {
  const G = coinCfg(config).gacha, R = kind === 'room' ? G.roomRate : G.rate, ks = Object.keys(R); let sum = 0; for (const k of ks) sum += R[k];
  let r = rnd() * sum; for (const k of ks) { r -= R[k]; if (r < 0) return k; } return ks[ks.length - 1];
}
// ルーレット（ゲーセンの台と同じ決まり。js/play/roulette.js）：赤／黒・偶数／奇数・1〜18／19〜36 は 2 倍、数字 1 つは 36 倍。0 は数字だけ
export const RL_RED = [1, 3, 5, 7, 9, 12, 14, 16, 18, 19, 21, 23, 25, 27, 30, 32, 34, 36];
export const RL_TYPES = ['red', 'black', 'even', 'odd', 'low', 'high', 'num'];
export function rlWins(bet, n) {
  const k = bet.type, a = bet.amt;
  if (k === 'num') return n === bet.n ? a * 36 : 0;
  if (n === 0) return 0;
  const red = RL_RED.includes(n), ok = k === 'red' ? red : k === 'black' ? !red : k === 'even' ? n % 2 === 0 : k === 'odd' ? n % 2 === 1 : k === 'low' ? n <= 18 : n >= 19;
  return ok ? a * 2 : 0;
}
// 賭け [{ type, n?, amt }] が正しければ合計の枚数、だめなら 0
export function rlBetsTotal(config, bets) {
  const R = coinCfg(config).roulette;
  if (!Array.isArray(bets) || !bets.length || bets.length > 40) return 0;
  let t = 0;
  for (const b of bets) { if (!b || !RL_TYPES.includes(b.type) || !Number.isInteger(b.amt) || b.amt < 1 || (b.type === 'num' && !(Number.isInteger(b.n) && b.n >= 0 && b.n <= 36))) return 0; t += b.amt; }
  return t >= R.min && t <= R.max ? t : 0;
}
// 回す：0〜36 を rnd で 1 つ。back は払い戻し（賭けた分もふくむ）
export function coinRoulette(config, bets, rnd) {
  const n = Math.min(36, Math.floor(rnd() * 37));
  return { n, back: bets.reduce((s, b) => s + rlWins(b, n), 0) };
}
// その段の中から 1 つ（cat は data/gacha.json：look / room は [id, 名前, 段, 場所]）。着せ替えは skinRate の割合でスキン（その段にあれば）
export function coinGachaPick(config, cat, kind, rank, rnd) {
  const all = ((cat && cat[kind]) || []).filter((x) => Array.isArray(x) && x[2] === rank);
  let list = all;
  if (kind === 'look') { const skins = all.filter((x) => x[3] === 'skin'), rest = all.filter((x) => x[3] !== 'skin'); list = skins.length && rnd() < coinCfg(config).gacha.skinRate ? skins : rest.length ? rest : skins; }
  if (!list.length) return null;
  const x = list[Math.min(list.length - 1, Math.floor(rnd() * list.length))];
  return { id: x[0], name: x[1], rank: x[2], slot: x[3] };
}
export const COIN_SRC = { kuji: '4桁くじ', mission: 'ミッション', work: 'お仕事', roulette: 'ルーレット', medal: 'メダル', medicine: 'お薬', gacha: 'ガチャ', invite: '招待', arcade: 'ゲームセンター', runner: '島ダッシュ', tools: '道具', forge: '冒険の装備', park: '遊園地', super: 'スーパー', onsen: '温泉', care: 'お世話のミッション', login: 'ログインボーナス', pkcup: 'ポーカーの大会' };

// ---------- 1 つの頼み（op）を持ち物に当てる ----------
// op：{ t: 'send', items: [[物, 数]] } チェストへ送る・{ t: 'craft', recipe } 作る・{ t: 'trade', trade, times } 交換・{ t: 'open', got: [物, 数], tier } 宝箱を開けた（中身は受け口が先に決めた）
//     { t: 'gain', items, src } 遊ぶで手に入れた物（受け口が、釣れた時・宝を掘った時・おてつだいをぜんぶした時に積む）。頼みと同じ列に時刻の順で並ぶ
//     防具とストーン：{ t: 'armor', part, mat, holes, aid }・{ t: 'wear' | 'scrap', armor }・{ t: 'socket', armor, hole, stone }・{ t: 'unsocket', armor, hole }・{ t: 'crush', stone }・{ t: 'reroll', stone, lock?, mods }
//     （holes・aid・mods は受け口が決める。gain の stones・open の stone は見つけたストーン）
// L（村人の持ち物 inv・badges・level）を書きかえる（できた時だけ）。store があればチェストへ入れる。{ ok, why?, text?, toStore? }
export function applyOp(config, L, op, store = null) {
  const inv = (L.inv || []).map((s) => (s ? { ...s } : null)), toStore = {};
  const fail = (why) => ({ ok: false, why });
  const nm = (k) => wsName(config, k);
  if (!op || typeof op !== 'object') return fail('形がちがう');
  let text = '', gear = null; // 防具とストーン（L.kit）。さわった時だけ書きもどす
  if (GEAR_OPS.includes(op.t)) {
    gear = gearOf(L);
    const r = applyGear(config, inv, gear, op, L);
    if (!r.ok) return r;
    L.inv = inv; L.kit = gear;
    return { ok: true, text: r.text, toStore };
  }
  const addStones = (list) => { if (!list) return true; if (!Array.isArray(list) || list.length > 4 || !list.every((s) => stoneOk(config, s))) return false; gear = gear || gearOf(L); for (const s of list) gearAddStone(config, gear, s); return true; };
  if (op.t === 'send') {
    const list = Array.isArray(op.items) ? op.items : [];
    if (!list.length || list.length > 12) return fail('形がちがう');
    for (const [it, n] of list) {
      if (!wsItem(config, it) || wsTool(it) || !Number.isInteger(n) || n < 1 || n > 999) return fail('送れない物');
      if (!takeFrom(inv, it, n)) return fail(`${nm(it)}が足りない`);
      toStore[it] = (toStore[it] || 0) + n;
    }
    text = list.map(([it, n]) => `${nm(it)}${n > 1 ? ` ${n} 個` : ''}`).join('・');
  } else if (op.t === 'craft') {
    const CC = (config && config.crafting) || {}, r = CC.recipes && CC.recipes[op.recipe], T = r && wsTool(op.recipe);
    if (!r || !T) return fail('ない道具');
    const lock = recipeLock(config, op.recipe, L);
    if (lock) return fail(lock.text);
    const cur = inv.findIndex((s) => s && wsTool(s.item) && wsTool(s.item).kind === T.kind);
    if (cur >= 0 && WS_TIER_ORDER.indexOf(wsTool(inv[cur].item).tier) >= WS_TIER_ORDER.indexOf(T.tier)) return fail('同じか、もっと良い物を持っている');
    const before = invCounts(inv), p = craftUse(before, r, CC);
    if (!p.ok) return fail('材料が足りない：' + Object.entries(p.missing).map(([k, n]) => `${nm(k)} あと ${n}`).join('・'));
    for (const k of Object.keys(before)) { const d = before[k] - (p.after[k] || 0); if (d > 0) takeFrom(inv, k, d); }
    if (cur >= 0) inv[cur] = null; // 前の道具はなくなる（ロスト。12/14 本人：チェストには入れない）
    for (const [k, n] of Object.entries(p.after)) { const d = n - (before[k] || 0); if (d > 0 && addTo(inv, k, d) > 0) return fail('持ち物がいっぱい'); }
    const dur = ((CC.tiers || {})[T.tier] || {}).durability || 30;
    putNew(inv, { item: op.recipe, dur, max: dur });
    text = nm(op.recipe);
  } else if (op.t === 'trade') {
    const T = (wsCfg(config).trades || []).find((x) => x.id === op.trade), times = op.times == null ? 1 : op.times;
    if (!T) return fail('ない交換');
    if (!Number.isInteger(times) || times < 1 || times > 10) return fail('形がちがう');
    if (T.need) { const have = L.badges && Number.isInteger(L.badges[T.need.badge]) ? L.badges[T.need.badge] : -1; if (have < T.need.tier) return fail('まだ交換できない'); }
    // pick：「どれでも」で何を出すか（{ 物: 数 }。なければ多い物から）
    let pick = null;
    if (op.pick != null) {
      const groups = Object.keys(T.give || {}).filter((g) => g.startsWith('@'));
      const e = op.pick && typeof op.pick === 'object' && !Array.isArray(op.pick) ? Object.entries(op.pick) : null;
      if (!e || !e.length || e.length > 30 || e.some(([k, m]) => !Number.isInteger(m) || m < 1 || m > 999 || !groups.some((g) => inGroup(config, g, k)))) return fail('形がちがう');
      pick = op.pick;
    }
    for (const [g, n] of Object.entries(T.give || {})) if (!takeGroup(config, inv, g, n * times, pick)) return fail(pick && g.startsWith('@') ? `えらんだ${WS_GROUPS[g] || nm(g)}が合わない` : `${WS_GROUPS[g] || nm(g)}が足りない`);
    for (const [it, n] of Object.entries(T.get || {})) {
      if (wsTool(it)) { const dur = ((((config && config.crafting) || {}).tiers || {})[wsTool(it).tier] || {}).durability || 30; for (let k = 0; k < n * times; k++) putNew(inv, { item: it, dur, max: dur }); }
      else if (addTo(inv, it, n * times) > 0) return fail('持ち物がいっぱい');
    }
    text = Object.entries(T.get || {}).map(([it, n]) => `${nm(it)}${n * times > 1 ? ` ${n * times} 個` : ''}`).join('・');
  } else if (op.t === 'gain') { // 遊ぶで手に入れた（釣れた・宝箱をもらった・激レア）。受け口が積む。入らない分は島のチェストへ（できないことはない）
    const list = Array.isArray(op.items) ? op.items : [];
    const sh = op.shards == null ? 0 : op.shards; // ストーンのかけら（冒険で出た分。受け口が数を確かめて積む）
    if (op.shards != null && (!Number.isInteger(sh) || sh < 1 || sh > 200)) return fail('形がちがう');
    if ((!list.length && !(Array.isArray(op.stones) && op.stones.length) && !sh) || list.length > 12) return fail('形がちがう');
    if (!addStones(op.stones)) return fail('形がちがう'); // 遊びで見つけたストーン
    if (sh) { gear = gear || gearOf(L); gear.shards += sh; }
    if (op.spend != null) { const sp = op.spend; if (!Number.isInteger(sp) || sp < 1 || sp > 100) return fail('形がちがう'); gear = gear || gearOf(L); if (gear.shards < sp) return fail(`ストーンのかけらが足りない（あと ${sp - gear.shards} 個）`); gear.shards -= sp; } // ストーンのかけらを使う（10 個でストーン 1 つ。受け口の /shop/dgshard だけが積む）
    for (const [it, n] of list) {
      if (!wsItem(config, it) || wsTool(it) || !Number.isInteger(n) || n < 1 || n > 99) return fail('形がちがう');
      const left = addTo(inv, it, n);
      if (left) toStore[it] = (toStore[it] || 0) + left;
    }
    text = list.map(([it, n]) => `${nm(it)}${n > 1 ? ` ${n} 個` : ''}`).concat((op.stones || []).map(() => 'ストーン'), sh ? [`かけら ${sh} 個`] : []).join('・');
  } else if (op.t === 'eat') { // 村人のお世話（受け口の /play/care だけが積む）：持ち物の食べ物・お薬を 1 つ使う
    const it = op.item, K = careCfg(config);
    if (!(careFood(config, it) || it === K.medicine.item) || !wsItem(config, it)) return fail('形がちがう');
    if (!takeFrom(inv, it, 1)) return fail(`${nm(it)}がない`);
    text = it === K.medicine.item ? `${nm(it)}を飲んだ` : `${nm(it)}を食べた`;
  } else if (op.t === 'open') {
    if (!boxOk(config, op.got)) return fail('中身がちがう');
    if (op.stone != null && !addStones([op.stone])) return fail('中身がちがう');
    if (!takeFrom(inv, 'treasure_box', 1)) return fail('宝箱がない');
    if (addTo(inv, op.got[0], op.got[1]) > 0) return fail('持ち物がいっぱい');
    text = `${nm(op.got[0])}${op.got[1] > 1 ? ` ${op.got[1]} 個` : ''}${op.stone ? '・ストーン' : ''}`;
  } else if (MK_OPS.includes(op.t)) { // トレード：出す・受けるは持ち物からあずける（返す・入れかえは毎日の更新 tools/market.js）
    if (!(typeof op.pid === 'string' && /^[A-Za-z0-9]{4,24}$/.test(op.pid))) return fail('形がちがう');
    if (op.t === 'mcancel') text = 'トレードの取り下げ';
    else {
      const list = op.t === 'mpost' ? op.give : op.pay;
      const bad = mkListBad(config, list) || (op.t === 'mpost' ? mkListBad(config, op.want) : null);
      if (bad) return fail(bad);
      if (op.t === 'mpost' && op.give.some(([it]) => op.want.some(([w]) => w === it))) return fail('出す物とほしい物が同じ');
      if (op.t === 'mpost' && op.ex) { const xb = exBad(config, op); if (xb) return fail(xb); } // マーケットの注文は品 1 種類 ⇄ コイン
      const h = mkHold(config, L, inv, list);
      if (h.why) return fail(h.why);
      if (h.coin) L.coin = mkHave(L, null, MK_COIN) - h.coin;
      text = mkText(config, list);
    }
  } else if (op.t === 'sell') { // 直売所（野菜畑の横・博物館のとなり）：野菜を島コインに。値段は items の price
    const list = Array.isArray(op.items) ? op.items : [];
    if (!gardenCfg(config).on) return fail('直売所はまだ準備中');
    if (!list.length || list.length > 6) return fail('形がちがう');
    let coin = 0;
    for (const [it, n] of list) {
      const price = sellPrice(config, it);
      if (!price || !Number.isInteger(n) || n < 1 || n > 999) return fail('売れない物');
      if (!takeFrom(inv, it, n)) return fail(`${nm(it)}が足りない`);
      coin += price * n;
    }
    L.coin = mkHave(L, null, MK_COIN) + coin;
    text = list.map(([it, n]) => `${nm(it)}${n > 1 ? ` ${n} 個` : ''}`).join('・') + `（島コイン ${coin}）`;
  } else if (op.t === 'own') { // ガチャで出た着せ替え（L.looks）・インテリアの家具（L.furn = { 'F:id': 個数 }。12/10 本人「当たった家具をそのまま渡す」：レシピにせず、そのまま部屋に置ける）。受け口の /play/coin だけが積む
    const id = String(op.item || ''), key = op.kind === 'room' ? 'furn' : op.kind === 'look' ? 'looks' : null;
    if (!key || !/^(L\d{3}|S\d{1,3}|F:[a-z0-9_]{1,40})$/.test(id) || (key === 'furn') !== id.startsWith('F:')) return fail('形がちがう');
    if (key === 'furn') { const f = L.furn && typeof L.furn === 'object' && !Array.isArray(L.furn) ? { ...L.furn } : {}; f[id] = (f[id] | 0) + 1; L.furn = f; } else { const have = Array.isArray(L[key]) ? L[key] : []; if (!have.includes(id)) L[key] = [...have, id]; }
    text = `${key === 'furn' ? '家具' : '着せ替え'}「${String(op.name || id).slice(0, 30)}」`;
  } else if (op.t === 'coin') { // 島コインが増える・減る（受け口の /play/coin だけが積む。減る時は足りるか確かめる）
    const n = op.n;
    if (!Number.isInteger(n) || n === 0 || Math.abs(n) > 100000 || !COIN_SRC[op.src]) return fail('形がちがう');
    const have = mkHave(L, null, MK_COIN);
    if (n < 0 && have < -n) return fail('島コインが足りない');
    L.coin = have + n;
    text = `${COIN_SRC[op.src]}（島コイン ${n > 0 ? '+' : ''}${n}）`;
  } else if (op.t === 'tlv') { // 道具のレベルを 1 つ上げる（島コインと素材を使う）
    const def = toolCfg(config).list.find((x) => x.id === op.tool);
    if (!def) return fail('ない道具');
    const lv = toolLv(L, def.id), c = toolCost(config, def.id, lv);
    if (!c) return fail('もう最高のレベル');
    if (op.lv != null && op.lv !== lv + 1) return fail('もう上がっている');
    const have = mkHave(L, null, MK_COIN);
    if (have < c.coin) return fail(`島コインが あと ${c.coin - have} 枚`);
    for (const [it, n] of c.items) { const h = countOf(inv, it); if (h < n) return fail(`${nm(it)}が あと ${n - h} 個`); }
    for (const [it, n] of c.items) takeFrom(inv, it, n);
    L.coin = have - c.coin; L.tools = { ...(L.tools && typeof L.tools === 'object' && !Array.isArray(L.tools) ? L.tools : {}), [def.id]: lv + 1 };
    text = `${def.name}を Lv${lv + 1} に`;
  } else return fail('形がちがう');
  L.inv = inv;
  if (gear) L.kit = gear;
  if (store) for (const [k, n] of Object.entries(toStore)) store[k] = (store[k] || 0) + n;
  return { ok: true, text, toStore };
}
// 手に入れた物（釣った物・宝箱・激レア）を入れる。入らなかった分 { 物: 数 } を返す（毎日の更新はチェストへ）
export function applyGains(config, L, gains) {
  const over = {};
  L.inv = L.inv || [];
  for (const [it, n] of gains) { if (!wsItem(config, it) || wsTool(it)) continue; const left = addTo(L.inv, it, n); if (left) over[it] = (over[it] || 0) + left; }
  return over;
}
// まだ毎日の更新に入っていない分を足した、今の持ち物（受け口・画面の見本）。ops の順に確かめ、できない物は ok: false
export function simulate(config, L0, gains, ops) {
  const L = { ...L0, inv: (L0.inv || []).map((s) => (s ? { ...s } : null)) };
  if (L0.kit) L.kit = gearOf(L0);
  applyGains(config, L, gains || []);
  const results = (ops || []).map((op) => ({ id: op.id, ...applyOp(config, L, op, null) }));
  return { L, results };
}

// ---------- 宝箱と激レア（抽選は受け口。rnd は 0〜1 を返す関数） ----------
export const boxTiers = (config) => ((wsCfg(config).box || {}).tiers || []);
const pickW = (list, rnd) => { let sum = 0; for (const x of list) sum += x[2] ?? 1; let r = rnd() * sum; for (const x of list) { r -= x[2] ?? 1; if (r < 0) return x; } return list[list.length - 1]; };
export function rollBox(config, rnd) {
  const T = boxTiers(config); let r = rnd(), t = T[T.length - 1];
  for (const x of T) { r -= x.p; if (r < 0) { t = x; break; } }
  const [item, n] = pickW(t.items, rnd);
  return { tier: t.id, item, n };
}
// 帯に並べる物（本当の確率で引いた物。stop の所が当たり）
export function boxStrip(config, rnd, got, len = 44, stop = 37) { const a = []; for (let i = 0; i < len; i++) { const x = i === stop ? got : rollBox(config, rnd); a.push([x.item, x.n, x.tier]); } return a; }
export function boxOk(config, got) { return Array.isArray(got) && boxTiers(config).some((t) => t.items.some(([k, n]) => k === got[0] && n === got[1])); }
export const tierOfItem = (config, item) => { for (const t of boxTiers(config)) if (t.items.some(([k]) => k === item)) return t.id; return isLegend(config, item) ? 'legend' : null; };
// 激レア：釣り（fishP）・宝探し（treasureP）。当たれば物の key、外れは null
export function rollLegend(config, src, rnd, mul = 1) {
  const G = wsCfg(config).legend || {}, p = (src === 'treasure' ? G.treasureP : G.fishP) * mul, list = src === 'treasure' ? G.treasure : G.fish;
  if (!(p > 0) || !Array.isArray(list) || !list.length || rnd() >= p) return null;
  return pickW(list.map(([k, w]) => [k, 1, w]), rnd)[0];
}

// ---------- 防具とストーン ----------
// 防具：頭（かんむり。兜で顔をかくさない）・胴・脚・足 × 革・鎖（丸石）・鉄・金・ダイヤ。材料を集めればいつでも作れる（お金は使わない）。
//   作るたびに穴が 0〜3 個できる（数は受け口が決めて op.holes に入れる。画面は決めない）
// ストーン：防具の穴にはめる。色は宝箱と同じ 5 段。ごくまれにユニーク（ふつうの石に付かないモッドが 1 つ）。モッドは 1〜4 個・同じ石に同じモッドは付かない。
//   値には幅があり、色が上がるほど上限が上がる。同じ系統（攻め・守り・くらし）の石を 3 つはめるとセット効果
// かけら：いらない石を砕くと出る。10 個でモッドをぜんぶ振り直し・15 個で 1 つ固定して振り直し（新しいモッドは受け口が決めて op.mods に入れる）
// 持ち物の L.kit = {（L.gear は鍛冶職人の防具なので別） armor: [{ id, part, mat, holes, st: [石 | null] }], on: { 部位: 防具の id }, stones: [石], shards, sf（かけらの端数） }
//   石 = { id, c: 色, f: 系統（atk・def・life）, m: [[モッド, 値]], u?: [ユニークのモッド, 値] }
// 戦い・敵・ボスはまだないので、攻め・守りは数を持って見せるだけ。くらしのうち live の物は今も効く（受け口と画面で）
export const GEAR_DEF = {
  parts: { head: { name: 'かんむり', n: 3, def: 1 }, chest: { name: 'よろい', n: 5, def: 3 }, legs: { name: 'すねあて', n: 4, def: 2 }, feet: { name: 'くつ', n: 2, def: 1 } },
  mats: { leather: { name: '革', item: 'leather', mul: 1, def: 1 }, chain: { name: '鎖', item: 'cobble', mul: 3, def: 2 }, iron: { name: '鉄', item: 'iron', mul: 1, def: 3 }, gold: { name: '金', item: 'gold', mul: 1, def: 2 }, diamond: { name: 'ダイヤ', item: 'diamond', mul: 1, def: 4 } },
  holes: [0.35, 0.35, 0.22, 0.08],
  colors: [['common', 0.62, 1], ['uncommon', 0.22, 1.35], ['rare', 0.1, 1.75], ['epic', 0.04, 2.25], ['legend', 0.02, 3]],
  modCount: [0.5, 0.3, 0.15, 0.05],
  uniqueP: 0.002,
  drop: { box: 0.08, treasure: 0.1, fish: 0.03 },
  shards: { common: 1, uncommon: 2, rare: 4, epic: 7, legend: 12, unique: 20 },
  reroll: 10, rerollLock: 15, maxArmor: 16, maxStones: 40,
  sets: { atk: [['atk', 8], ['crit', 3]], def: [['hp', 8], ['armor', 8]], life: [['walk', 4], ['shard', 10]] },
};
export const gearCfg = (config) => ({ ...GEAR_DEF, ...(((config && config.workshop) || {}).gear || {}) });
export const GEAR_PARTS = ['head', 'chest', 'legs', 'feet'];
export const GEAR_MATS = ['leather', 'chain', 'iron', 'gold', 'diamond'];
export const GEAR_FAM = { atk: '攻め', def: '守り', life: 'くらし' };
// モッド：[系統, 名前, 下限, 上限（白の時）, 単位, 説明]。u_ はユニークの石だけ（色で上限は変わらない）
export const GEAR_MODS = {
  atk: ['atk', '攻撃力', 2, 6, '%', ''], aspd: ['atk', '攻撃速度', 2, 5, '%', ''], crit: ['atk', '会心率', 1, 4, '%', ''], critd: ['atk', '会心ダメージ', 5, 15, '%', ''],
  multi: ['atk', '連撃', 1, 4, '%', 'たまに 2 回当たる'], mob: ['atk', '敵モブへのダメージ', 3, 8, '%', ''], boss: ['atk', 'ボスへのダメージ', 3, 8, '%', ''],
  hp: ['def', '体力', 2, 6, '%', ''], armor: ['def', '防御', 2, 6, '%', ''], regen: ['def', '自動回復', 1, 3, '', '10 秒ごとに体力が回復'], leech: ['def', '吸収', 1, 3, '%', '与えたダメージの一部で回復'],
  dodge: ['def', '回避', 1, 4, '%', ''], bosshp: ['def', 'ボス戦の体力', 3, 8, '%', ''],
  gather: ['life', '採掘・木こりの速さ', 3, 8, '%', ''], fish: ['life', '釣りで良い物', 2, 6, '%', '激レアが出やすい'], dig: ['life', '宝探しで良い物', 2, 6, '%', '宝箱の段が上がりやすい'],
  walk: ['life', '歩く速さ', 2, 5, '%', ''], xp: ['life', '経験値', 3, 8, '%', ''], chore: ['life', 'おてつだいの報酬', 3, 8, '%', '宝箱がもう 1 つ出ることがある'], shard: ['life', 'かけら', 5, 15, '%', '砕いた時のかけらが増える'],
  u_star: ['atk', '流れ星', 10, 20, '%', '会心のあと、次の一撃も会心'], u_wall: ['def', '不動', 1, 1, '回', '倒れる一撃を 1 日に耐える'],
  u_gold: ['life', '黄金の手', 3, 8, '%', '宝箱の段が 1 つ上がる'], u_find: ['life', '石読み', 20, 50, '%', 'ストーンが見つかりやすい'],
  u_buffs: ['atk', '鼓舞', 6, 10, '%', '自分の強化 1 つごとに攻撃↑'], u_hexd: ['atk', '追い打ち', 8, 12, '%', '敵の弱体 1 つごとに攻撃↑'],
  u_grit: ['def', '踏んばり', 4, 6, '%', '減った体力 1 割ごとに防御↑'], u_bond: ['def', '絆', 5, 8, '%', '戦える仲間 1 人ごとに回復↑'],
};
// 今も効くモッド（くらし）。ほかは戦いができたら効く
export const GEAR_LIVE = ['fish', 'dig', 'walk', 'chore', 'shard', 'u_gold', 'u_find'];
// 戦いだけで出るユニーク（条件で強くなる）。宝箱・宝探しの石には出ない。役職の戦いの石（受け口の /shop/battle・管理者だけ）で出る
export const GEAR_BATTLE_UQ = ['u_buffs', 'u_hexd', 'u_grit', 'u_bond'];
const GID = /^[A-Za-z0-9]{4,24}$/;
const pickI = (ps, rnd) => { let r = rnd(); for (let i = 0; i < ps.length; i++) { r -= ps[i]; if (r < 0) return i; } return ps.length - 1; };
export const armorName = (config, part, mat) => { const G = gearCfg(config); return `${(G.mats[mat] || {}).name || mat}の${(G.parts[part] || {}).name || part}`; };
export const armorIcon = (part, mat) => `armor_${mat}_${part}`;
export const stoneIcon = (s) => (s && s.u ? 'stone_unique' : `stone_${(s && s.c) || 'common'}`);
export function armorCost(config, part, mat) { const G = gearCfg(config), P = G.parts[part], M = G.mats[mat]; return P && M ? { [M.item]: P.n * M.mul } : null; }
export const armorDef = (config, part, mat) => { const G = gearCfg(config); return ((G.parts[part] || {}).def || 0) * ((G.mats[mat] || {}).def || 0); };
const colorMul = (config, c) => { const x = gearCfg(config).colors.find((y) => y[0] === c); return x ? x[2] : 0; };
// そのモッドがその色で取れる幅 [下限, 上限]
export function modRange(config, key, c) { const M = GEAR_MODS[key]; if (!M) return null; if (key.startsWith('u_')) return [M[2], M[3]]; return [M[2], Math.max(M[2], Math.round(M[3] * colorMul(config, c)))]; }
export const modText = (key, v) => { const M = GEAR_MODS[key]; return M ? `${M[1]} +${v}${M[4]}` : key; };
export const holesP = (config) => gearCfg(config).holes;
export function rollHoles(config, rnd) { return pickI(holesP(config), rnd); }
const modVal = (config, key, c, rnd) => { const [a, b] = modRange(config, key, c); return a + Math.min(b - a, Math.floor(rnd() * (b - a + 1))); };
// keep（[[モッド, 値]]）は残し、同じ系統から n 個になるまで足す（同じモッドは付けない）
export function rollMods(config, f, c, n, rnd, keep = []) {
  const out = keep.map((x) => [x[0], x[1]]), pool = Object.keys(GEAR_MODS).filter((k) => !k.startsWith('u_') && GEAR_MODS[k][0] === f && !out.some((x) => x[0] === k));
  while (out.length < n && pool.length) { const k = pool.splice(Math.min(pool.length - 1, Math.floor(rnd() * pool.length)), 1)[0]; out.push([k, modVal(config, k, c, rnd)]); }
  return out;
}
export function rollStone(config, rnd, id) {
  const G = gearCfg(config), c = G.colors[pickI(G.colors.map((x) => x[1]), rnd)][0];
  let f = ['atk', 'def', 'life'][Math.min(2, Math.floor(rnd() * 3))], u = null;
  if (rnd() < G.uniqueP) { const U = Object.keys(GEAR_MODS).filter((k) => k.startsWith('u_') && !GEAR_BATTLE_UQ.includes(k)), k = U[Math.min(U.length - 1, Math.floor(rnd() * U.length))]; f = GEAR_MODS[k][0]; u = [k, modVal(config, k, c, rnd)]; }
  const s = { id, c, f, m: rollMods(config, f, c, 1 + pickI(G.modCount, rnd), rnd) };
  if (u) s.u = u;
  return s;
}
// 戦いの石：色は min 段から（ボスは緑から）。uq の見こみで戦いのユニーク（条件で強くなる）が付く
export function rollBattleStone(config, rnd, id, min = 0, uq = 0.04) {
  const G = gearCfg(config), cs = G.colors.slice(Math.max(0, Math.min(G.colors.length - 1, min))), tot = cs.reduce((a, y) => a + y[1], 0), c = cs[pickI(cs.map((x) => x[1] / tot), rnd)][0];
  if (rnd() < uq) { const k = GEAR_BATTLE_UQ[Math.min(GEAR_BATTLE_UQ.length - 1, Math.floor(rnd() * GEAR_BATTLE_UQ.length))], f = GEAR_MODS[k][0]; return { id, c, f, m: rollMods(config, f, c, 1 + pickI(G.modCount, rnd), rnd), u: [k, modVal(config, k, c, rnd)] }; }
  const s = rollStone(config, rnd, id); s.c = c; s.m = rollMods(config, s.f, c, s.m.length, rnd); if (s.u) s.u = [s.u[0], modVal(config, s.u[0], c, rnd)]; return s;
}
// 振り直し：数はそのまま。lock（モッドの名前）があればそれだけ残す
export function rerollMods(config, s, lock, rnd) { const keep = lock ? s.m.filter((x) => x[0] === lock) : []; return rollMods(config, s.f, s.c, s.m.length, rnd, keep); }
const modsOk = (config, f, c, m) => Array.isArray(m) && m.length >= 1 && m.length <= 4 && new Set(m.map((x) => x && x[0])).size === m.length &&
  m.every((x) => Array.isArray(x) && x.length === 2 && GEAR_MODS[x[0]] && !x[0].startsWith('u_') && GEAR_MODS[x[0]][0] === f && Number.isInteger(x[1]) && x[1] >= modRange(config, x[0], c)[0] && x[1] <= modRange(config, x[0], c)[1]);
export function stoneOk(config, s) {
  if (!s || typeof s !== 'object' || !GID.test(String(s.id)) || !colorMul(config, s.c) || !GEAR_FAM[s.f] || !modsOk(config, s.f, s.c, s.m)) return false;
  if (s.u != null) { const R = Array.isArray(s.u) && String(s.u[0]).startsWith('u_') && GEAR_MODS[s.u[0]] && GEAR_MODS[s.u[0]][0] === s.f ? modRange(config, s.u[0], s.c) : null; if (!R || !Number.isInteger(s.u[1]) || s.u[1] < R[0] || s.u[1] > R[1]) return false; }
  return true;
}
const cleanStone = (s) => { const o = { id: s.id, c: s.c, f: s.f, m: s.m.map((x) => [x[0], x[1]]) }; if (s.u) o.u = [s.u[0], s.u[1]]; return o; };
export function gearOf(L) {
  const g = (L && L.kit) || {};
  return { armor: (g.armor || []).map((a) => ({ ...a, st: (a.st || []).map((s) => (s ? cleanStone(s) : null)) })), on: { ...(g.on || {}) }, stones: (g.stones || []).map(cleanStone), shards: g.shards || 0, sf: g.sf || 0 };
}
// つけている防具の合計（はめた石のモッド・セット効果・守りの数）
export function gearStats(config, gear) {
  const G = gearCfg(config), g = gear || {}, on = g.on || {}, sum = {}, fams = { atk: 0, def: 0, life: 0 }, sets = {};
  let def = 0, n = 0;
  for (const a of g.armor || []) {
    if (!a || on[a.part] !== a.id) continue;
    def += armorDef(config, a.part, a.mat);
    for (const s of a.st || []) { if (!s) continue; n++; fams[s.f] = (fams[s.f] || 0) + 1; for (const [k, v] of s.m || []) sum[k] = (sum[k] || 0) + v; if (s.u) sum[s.u[0]] = (sum[s.u[0]] || 0) + s.u[1]; }
  }
  for (const [f, c] of Object.entries(fams)) { const k = Math.floor(c / 3); if (k) { sets[f] = k; for (const [m, v] of G.sets[f] || []) sum[m] = (sum[m] || 0) + v * k; } }
  return { sum, sets, def, n, fams };
}
// 体に重ねる見た目（js/character.js の setArmor）。{ head: '素材#色', crown: true, body, legs, feet }。つけていない所は入れない
export const GEAR_LOOK = { leather: '#9a6234', chain: '#8e9399', iron: '#d3d8de', gold: '#efb726', diamond: '#45d6cf' };
export function kitLook(L) {
  const g = (L && L.kit) || {}, on = g.on || {}, out = {}, slot = { head: 'head', chest: 'body', legs: 'legs', feet: 'feet' };
  for (const a of g.armor || []) if (a && on[a.part] === a.id && GEAR_LOOK[a.mat] && slot[a.part]) out[slot[a.part]] = a.mat + GEAR_LOOK[a.mat];
  if (out.feet) out.feet = out.feet.replace(/#(w{6})/, (m, h) => '#' + [0, 2, 4].map((i) => Math.round(parseInt(h.slice(i, i + 2), 16) * 0.82).toString(16).padStart(2, '0')).join('')); // くつは少し暗く（すねあてとの境目が見える）
  if (out.head) out.crown = true; // 頭はかんむり（兜で顔と髪をかくさない）
  return out;
}
// 今も効くモッドの倍（上限つき）。例：gearBoost(st, 'walk') → 1.08
const BOOST_CAP = { walk: 30, fish: 100, dig: 60, chore: 60, shard: 200, u_gold: 30, u_find: 200 };
export const gearBoost = (st, key) => 1 + Math.min(BOOST_CAP[key] || 100, (st && st.sum && st.sum[key]) || 0) / 100;
// 宝箱の段を 1 つ上げる（黄金の手・宝探しで良い物）。上の段の物から 1 つ
export function bumpBox(config, g, rnd) { const T = boxTiers(config), i = T.findIndex((x) => x.id === g.tier); if (i < 0 || i >= T.length - 1) return g; const t = T[i + 1], [item, n] = pickW(t.items, rnd); return { tier: t.id, item, n }; }
// 手に入れた石を入れる。いっぱいならかけらにする（なくさない）
function gearAddStone(config, gear, s) { const G = gearCfg(config); if (gear.stones.length < G.maxStones) { gear.stones.push(cleanStone(s)); return 0; } const k = (G.shards[s.c] || 1) + (s.u ? G.shards.unique : 0); gear.shards += k; return k; }
function findStone(gear, id) {
  const i = gear.stones.findIndex((s) => s.id === id); if (i >= 0) return { s: gear.stones[i], i };
  for (const a of gear.armor) { const j = (a.st || []).findIndex((s) => s && s.id === id); if (j >= 0) return { s: a.st[j], a, j }; }
  return null;
}
// 防具とストーンの頼み（applyOp から）。gear を書きかえる。{ ok, why?, text? }
function applyGear(config, inv, gear, op, L) {
  const G = gearCfg(config), fail = (why) => ({ ok: false, why }), nm = (k) => wsName(config, k);
  const arm = (id) => gear.armor.find((a) => a.id === id);
  if (op.t === 'armor') {
    const cost = armorCost(config, op.part, op.mat);
    if (!cost || !Number.isInteger(op.holes) || op.holes < 0 || op.holes >= G.holes.length || !GID.test(String(op.aid)) || arm(op.aid)) return fail('形がちがう');
    if (gear.armor.length >= G.maxArmor) return fail('防具がいっぱい（いらない防具を手放してね）');
    for (const [it, n] of Object.entries(cost)) if (countOf(inv, it) < n) return fail(`材料が足りない：${nm(it)} あと ${n - countOf(inv, it)}`);
    for (const [it, n] of Object.entries(cost)) takeFrom(inv, it, n);
    gear.armor.push({ id: op.aid, part: op.part, mat: op.mat, holes: op.holes, st: Array.from({ length: op.holes }, () => null) });
    if (!arm(gear.on[op.part])) gear.on[op.part] = op.aid; // その部位に何もつけていなければ、すぐつける
    return { ok: true, text: armorName(config, op.part, op.mat) };
  }
  if (op.t === 'wear') { const a = arm(op.armor); if (!a) return fail('ない防具'); gear.on[a.part] = a.id; return { ok: true, text: armorName(config, a.part, a.mat) }; }
  if (op.t === 'scrap') {
    const a = arm(op.armor); if (!a) return fail('ない防具');
    const back = (a.st || []).filter(Boolean);
    if (gear.stones.length + back.length > G.maxStones) return fail('ストーンがいっぱい（先に砕いてね）');
    for (const s of back) gear.stones.push(s);
    gear.armor = gear.armor.filter((x) => x !== a); if (gear.on[a.part] === a.id) delete gear.on[a.part];
    return { ok: true, text: armorName(config, a.part, a.mat) };
  }
  if (op.t === 'socket' || op.t === 'unsocket') {
    const a = arm(op.armor); if (!a) return fail('ない防具');
    if (!Number.isInteger(op.hole) || op.hole < 0 || op.hole >= a.holes) return fail('ない穴');
    const old = a.st[op.hole];
    if (op.t === 'unsocket') { if (!old) return fail('石がない'); if (gear.stones.length >= G.maxStones) return fail('ストーンがいっぱい'); gear.stones.push(old); a.st[op.hole] = null; return { ok: true, text: 'ストーン' }; }
    const i = gear.stones.findIndex((s) => s.id === op.stone); if (i < 0) return fail('ないストーン');
    a.st[op.hole] = gear.stones.splice(i, 1)[0]; if (old) gear.stones.push(old);
    return { ok: true, text: 'ストーン' };
  }
  if (op.t === 'crush') {
    const i = gear.stones.findIndex((s) => s.id === op.stone); if (i < 0) return fail('ないストーン（はめている石は外してから）');
    const s = gear.stones[i], base = (G.shards[s.c] || 1) + (s.u ? G.shards.unique : 0), tot = base * gearBoost(gearStats(config, gear), 'shard') + (gear.sf || 0), got = Math.floor(tot + 1e-9);
    gear.sf = Math.round((tot - got) * 1000) / 1000; gear.shards += got; gear.stones.splice(i, 1);
    return { ok: true, text: `かけら ${got} 個`, got };
  }
  if (op.t === 'reroll') {
    const F = findStone(gear, op.stone); if (!F) return fail('ないストーン');
    const s = F.s, cost = op.lock ? G.rerollLock : G.reroll;
    if (gear.shards < cost) return fail(`かけらが足りない（あと ${cost - gear.shards} 個）`);
    if (op.lock && !s.m.some((x) => x[0] === op.lock)) return fail('ないモッド');
    if (!modsOk(config, s.f, s.c, op.mods) || op.mods.length !== s.m.length) return fail('形がちがう');
    if (op.lock) { const k = s.m.find((x) => x[0] === op.lock); if (!op.mods.some((x) => x[0] === k[0] && x[1] === k[1])) return fail('形がちがう'); }
    s.m = op.mods.map((x) => [x[0], x[1]]); gear.shards -= cost;
    return { ok: true, text: 'ストーン' };
  }
  return fail('形がちがう');
}
export const GEAR_OPS = ['armor', 'wear', 'scrap', 'socket', 'unsocket', 'crush', 'reroll'];

// ---------- 洞窟と探索（config.cave。3 つ目の島＝海の向こうの大きな島 far の山の洞窟） ----------
// 村人が unlockVillagers 人になった日の毎朝の更新で開く（tools/cave.js が state.cave に { open: 開いた日, floor: 開いている一番深い階, prog } を書く）。
// 階は floors の順（地下 1 階 広間 → 2 階 地底湖 → 3 階 鉱脈 → 4 階 溶岩だまり → 5 階 奥の宝の部屋）。みんなの探索度（prog）が need に届くと次の階が開く。
// 自動の採掘：石掘りの何人か（mine.workShare）が洞窟で鉱石を掘る（caveMine）。鉱石はかたまりで出ない：鉄は細い鉱脈で 1〜2 個、金とダイヤはまれに 1 個。
// 遊ぶの探索：1 日 perDay 回。開いている階を 1 つ選び、道を steps 回選ぶ（左の道・まっすぐ・下へ）。道ごとに出来事が 1 つ（鉱石・洞窟の魚（地底湖だけ）・宝箱・魔物・何もない）。
//   魔物は今は運だけ（explore.winP）。負けたらそこで帰り、取った物は半分（切り捨て）持ち帰る。宝箱からはまれに宝の地図。
//   選んだ 3 つの道はまとめて受け口へ送り、受け口が caveRun で決める（画面は結果を見せるだけ）。KV の書き込みは 1 回の探索で 2 回（その日の記録・持ち物）
export const CAVE_PATHS = ['left', 'straight', 'down'];
export const CAVE_PATH_NAME = { left: '左の道', straight: 'まっすぐ', down: '下へ' };
export const CAVE_DEF = {
  enabled: true, unlockVillagers: 200, isle: 'far', perDay: 1, steps: 3,
  floors: [{ name: '広間', need: 100, ores: [['coal', 60], ['iron', 26], ['gold', 2]] }],
  mine: { workShare: 0.25, max: 12, perMiner: 2 },
  progress: { perMiner: 2, perExplorer: 3 },
  explore: {
    paths: { left: { w: { ore: 5, fish: 3, chest: 1, foe: 2, none: 2 } }, straight: { w: { ore: 3, fish: 3, chest: 3, foe: 2, none: 2 } }, down: { w: { ore: 5, fish: 2, chest: 2, foe: 4, none: 1 }, deep: 1 } },
    fish: [['fish_hoshi', 40], ['fish_hotaru', 35], ['fish_tsuki', 25]],
    chest: [['coal', 3, 30], ['iron', 2, 26], ['string', 3, 18], ['bone', 3, 18], ['gold', 1, 6], ['treasure_box', 1, 10]],
    mapP: 0.05,
    foes: [['bat', 'コウモリ', 3], ['slime', 'スライム', 2]],
    winP: [0.82, 0.76, 0.7, 0.62, 0.55],
    drops: { bat: [['string', 1]], slime: [['string', 2]] },
  },
};
export function caveCfg(config) {
  const c = (config && config.cave) || {}, D = CAVE_DEF;
  return { ...D, ...c, floors: Array.isArray(c.floors) && c.floors.length ? c.floors : D.floors, mine: { ...D.mine, ...(c.mine || {}) }, progress: { ...D.progress, ...(c.progress || {}) }, explore: { ...D.explore, ...(c.explore || {}), paths: { ...D.explore.paths, ...((c.explore && c.explore.paths) || {}) } } };
}
export const caveFloorDef = (config, n) => { const F = caveCfg(config).floors; return F[Math.max(0, Math.min(F.length - 1, (n | 0) - 1))]; };
export const caveFloorName = (config, n) => `地下${n}階（${caveFloorDef(config, n).name}）`;
export const caveIsOpen = (cave) => !!(cave && cave.open > 0);
export const caveDeepest = (config, cave) => (caveIsOpen(cave) ? Math.max(1, Math.min(caveCfg(config).floors.length, cave.floor | 0 || 1)) : 0);
// 同じ文字から同じ乱数（受け口は秘密の合言葉と日付・村人を混ぜて作る。画面の見本は Math.random）
export function caveRng(s) {
  let h = 2166136261 >>> 0; s = String(s); for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  let a = h >>> 0;
  return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
// 1 回掘った時の鉱石。deep：下への道（少し深い所の鉱石。階の表の 1 つ下を使う）
export const CAVE_ORE_N = { coal: [1, 3], iron: [1, 2], gold: [1, 1], diamond: [1, 1] };
export function caveMine(config, floor, rnd, deep = 0) {
  const F = caveFloorDef(config, Math.min(caveCfg(config).floors.length, floor + (deep ? 1 : 0)));
  const k = pickW(F.ores.map(([it, w]) => [it, 1, w]), rnd)[0], [a, b] = CAVE_ORE_N[k] || [1, 1];
  return [k, a + Math.min(b - a, Math.floor(rnd() * (b - a + 1)))];
}
export function caveStep(config, floor, choice, rnd) {
  const CV = caveCfg(config), E = CV.explore, F = caveFloorDef(config, floor), P = E.paths[choice] || E.paths.straight;
  const w = Object.entries(P.w || {}).filter(([k, x]) => x > 0 && (k !== 'fish' || F.fish));
  const kind = pickW(w.map(([k, x]) => [k, 1, x]), rnd)[0];
  if (kind === 'ore') return { kind, items: [caveMine(config, floor, rnd, P.deep)] };
  if (kind === 'fish') {
    const it = pickW(E.fish.map(([k, x]) => [k, 1, x]), rnd)[0], sz = ((config && config.fishing && config.fishing.sizes) || {})[it] || { min: 10, max: 30 };
    return { kind, items: [[it, 1]], cm: sz.min + Math.min(sz.max - sz.min, Math.floor(rnd() * (sz.max - sz.min + 1))) };
  }
  if (kind === 'chest') { const g = pickW(E.chest, rnd), items = [[g[0], g[1]]]; if (rnd() < E.mapP) items.push(['treasure_map', 1]); return { kind, items }; }
  if (kind === 'foe') {
    const f = pickW(E.foes.map(([k, nm, x]) => [k, nm, x]), rnd), p = E.winP[Math.min(E.winP.length - 1, floor - 1)] ?? 0.7, win = rnd() < p;
    return { kind, foe: f[0], foeName: f[1], win, items: win ? (E.drops[f[0]] || []).map((x) => [x[0], x[1]]) : [] };
  }
  return { kind: 'none', items: [] };
}
// 探索 1 回：道を順に進む。魔物に負けたらそこで帰り、それまでの物は半分（切り捨て）
export function caveRun(config, floor, path, rnd) {
  const steps = [];
  let lost = false;
  for (const ch of path.slice(0, caveCfg(config).steps)) {
    const s = { path: ch, ...caveStep(config, floor, ch, rnd) };
    steps.push(s);
    if (s.kind === 'foe' && !s.win) { lost = true; break; }
  }
  const sum = {};
  for (const s of steps) for (const [it, n] of s.items) sum[it] = (sum[it] || 0) + n;
  const items = Object.entries(sum).map(([it, n]) => [it, lost ? Math.floor(n / 2) : n]).filter(([, n]) => n > 0);
  return { floor, steps, items, lost };
}
// 送られた探索の形が正しいか（階は開いている階まで・道は steps 個）
export function caveAskOk(config, cave, floor, path) {
  const CV = caveCfg(config);
  if (CV.enabled === false || !caveIsOpen(cave)) return 'closed';
  if (!Number.isInteger(floor) || floor < 1 || floor > caveDeepest(config, cave)) return 'bad floor';
  if (!Array.isArray(path) || path.length !== CV.steps || !path.every((p) => CAVE_PATHS.includes(p))) return 'bad path';
  return null;
}

// ---------- 野菜畑（config.farming.garden。テスト中）：耕す → 種をまく → 水やり → 芽 → 育つ → 実る → 収穫 ----------
// 区画（world.json の garden.plots）は { id, owner, tilled: 耕した日の番号 | null, crop: 野菜 | null, sown: まいた日の番号, wet: [水をやった日の番号] } だけを持つ。
// 見た目の段階は「まいた日から何日たったか」で、その場で決める（毎日書きかえない）。日の番号は日付（日本時間）の通し番号（1970-01-01 が 0）。
// 水をやった日が 2 日あるごとに 1 日早く実る（2 日まで）。季節で育つ日数が変わる（crops の season：その季節の日数の倍率）。
// 耕す・まく・収穫は畑の係（staff）が自分の区画で。水やりはだれでも（1 日 1 区画 1 回）。遊ぶページはまとめて 1 回で受け口へ送る（KV の書き込み 1 回）
export const GARDEN_DEF = {
  on: false, name: '野菜畑', role: '畑の係', perDay: 12, maxOps: 12, ripeKeep: 2, staff: [],
  crops: {
    carrot: { name: 'にんじん', days: 5, yield: [3, 5], season: { winter: 1.2 } },
    turnip: { name: 'かぶ', days: 4, yield: [3, 5], season: { summer: 1.25 } },
    potato: { name: 'じゃがいも', days: 6, yield: [4, 7], season: {} },
    tomato: { name: 'トマト', days: 7, yield: [4, 8], season: { winter: 1.5, autumn: 1.2 } },
    pumpkin: { name: 'かぼちゃ', days: 9, yield: [1, 2], season: { winter: 1.3, spring: 1.15 } },
  },
};
export const gardenCfg = (config) => { const G = ((config && config.farming) || {}).garden || {}; return { ...GARDEN_DEF, ...G, crops: { ...GARDEN_DEF.crops, ...(G.crops || {}) }, staff: Array.isArray(G.staff) ? G.staff : [] }; };
export const GARDEN_OPS = ['till', 'sow', 'water', 'harvest'];
export const GARDEN_OP_NAME = { till: '耕す', sow: '種をまく', water: '水やり', harvest: '収穫' };
export const VEG_STAGE_NAME = { grass: '草', tilled: '耕した', seed: '種', sprout: '芽', grow: '育つ', ripe: '実った' };
export const SEASON_NAME = { spring: '春', summer: '夏', autumn: '秋', winter: '冬' };
export const dayNo = (date) => { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(date || '')); return m ? Math.floor(Date.UTC(+m[1], +m[2] - 1, +m[3]) / 86400e3) : 0; };
export const dateOfNo = (n) => new Date(n * 86400e3).toISOString().slice(0, 10);
export const seasonOf = (date) => { const m = +String(date).slice(5, 7); return m >= 3 && m <= 5 ? 'spring' : m >= 6 && m <= 8 ? 'summer' : m >= 9 && m <= 11 ? 'autumn' : 'winter'; };
export const isStaff = (config, v) => gardenCfg(config).staff.some((s) => s && s.key === v);
export const sellPrice = (config, item) => { const it = wsItem(config, item); return it && Number.isInteger(it.price) && it.price > 0 && Object.prototype.hasOwnProperty.call(gardenCfg(config).crops, item) ? it.price : 0; };
// その季節に育つ日数（まいた日の季節で決める）
export function vegDays(config, crop, season) {
  const C = gardenCfg(config).crops[crop]; if (!C) return 0;
  return Math.max(2, Math.round(C.days * (((C.season || {})[season]) || 1)));
}
// 区画の今の段階：{ st, k（育つの中の 0..1）, age（まいてから何日）, need（実るまでの日数）, wn（水をやった日の数） }
export function vegStage(config, plot, today) {
  if (!plot || !plot.crop) return { st: plot && plot.tilled != null ? 'tilled' : 'grass', k: 0, age: 0, need: 0, wn: 0 };
  const age = Math.max(0, today - (plot.sown | 0));
  const wn = (Array.isArray(plot.wet) ? plot.wet : []).filter((d) => d >= plot.sown && d < today).length; // きょうの水は、あしたから効く
  const need = Math.max(2, vegDays(config, plot.crop, seasonOf(dateOfNo(plot.sown | 0))) - Math.min(2, Math.floor(wn / 2)));
  const sp = Math.max(1, Math.floor(need * 0.34));
  if (age === 0) return { st: 'seed', k: 0, age, need, wn };
  if (age <= sp) return { st: 'sprout', k: age / sp, age, need, wn };
  if (age < need) return { st: 'grow', k: (age - sp) / Math.max(1, need - sp), age, need, wn };
  return { st: 'ripe', k: 1, age, need, wn };
}
// 収穫の数：同じ区画・同じまいた日なら同じ数。よく水をやった区画（実るまでの半分の日数より多く）は 1 つ多い
export function vegYield(config, plot, today) {
  const C = gardenCfg(config).crops[plot.crop] || { yield: [1, 1] }, s = vegStage(config, plot, today), [a, b] = C.yield;
  let h = 2166136261 >>> 0; const str = `${plot.id}|${plot.crop}|${plot.sown}`; for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); }
  return a + ((h >>> 0) % (b - a + 1)) + (s.wn * 2 > s.need ? 1 : 0);
}
// 頼みの形（形がおかしい時は 'bad op'。画面からは来ない形なのでチート疑いに数える）
export function gardenShapeBad(config, ops) {
  const G = gardenCfg(config);
  if (!Array.isArray(ops) || !ops.length || ops.length > G.maxOps) return 'bad op';
  for (const o of ops) {
    if (!o || typeof o !== 'object' || !GARDEN_OPS.includes(o.t) || typeof o.plot !== 'string' || !/^[a-z0-9_]{1,12}$/.test(o.plot)) return 'bad op';
    if (o.t === 'sow' ? !(typeof o.crop === 'string' && Object.prototype.hasOwnProperty.call(G.crops, o.crop)) : o.crop != null) return 'bad op';
  }
  return null;
}
// 頼みを順に当てる（受け口・遊ぶページの見本・毎日の更新で共通）。plots は写しを作って書きかえる。
//   { ok, why?, plots, gains: [[野菜, 数]], acts: [{ t, plot, crop?, n? }] }。できない頼みが 1 つでもあれば ok: false（何も当てない）
export function gardenRun(config, plots0, today, ops, who, { done = 0 } = {}) {
  const G = gardenCfg(config), plots = (plots0 || []).map((p) => ({ ...p, wet: Array.isArray(p.wet) ? p.wet.slice() : [] })), gains = {}, acts = [];
  const fail = (why) => ({ ok: false, why, plots: plots0, gains: [], acts: [] });
  if (!G.on) return fail('野菜畑はまだ準備中');
  if (done + ops.length > G.perDay) return fail(`きょうはあと ${Math.max(0, G.perDay - done)} 回まで`);
  const staff = isStaff(config, who);
  for (const o of ops) {
    const p = plots.find((q) => q.id === o.plot);
    if (!p) return fail('ない区画');
    const s = vegStage(config, p, today), mine = !p.owner || p.owner === who;
    if (o.t !== 'water' && !staff) return fail(`${GARDEN_OP_NAME[o.t]}は${G.role}だけ`);
    if (o.t !== 'water' && !mine) return fail('ほかの係の区画');
    if (o.t === 'till') { if (s.st !== 'grass') return fail('もう耕してある'); p.tilled = today; }
    else if (o.t === 'sow') { if (s.st !== 'tilled') return fail('耕してから種をまく'); p.crop = o.crop; p.sown = today; p.wet = []; }
    else if (o.t === 'water') {
      if (!['seed', 'sprout', 'grow'].includes(s.st)) return fail(s.st === 'ripe' ? 'もう実っている' : '種をまいてから水やり');
      if (p.wet.includes(today)) return fail('きょうはもう水をやった');
      p.wet = [...p.wet, today].slice(-12);
    } else { // harvest
      if (s.st !== 'ripe') return fail('まだ実っていない');
      const n = vegYield(config, p, today);
      gains[p.crop] = (gains[p.crop] || 0) + n;
      acts.push({ t: 'harvest', plot: p.id, crop: p.crop, n });
      p.crop = null; p.sown = null; p.wet = []; p.tilled = today;
      continue;
    }
    acts.push({ t: o.t, plot: p.id, ...(o.t === 'sow' ? { crop: o.crop } : {}) });
  }
  return { ok: true, plots, gains: Object.entries(gains), acts };
}

// ---------- 道具のレベル（テスト。12/11 本人：持ち物とは別の「道具」の欄。画面 js/play/tools.js） ----------
//   L.tools = { rod: 2, axe: 1, ... }（書いていない道具は Lv1）。上げるのは { t: 'tlv', tool, lv? }（lv は上げたあとのレベル。二重押しよけ）
//   上げるのに島コイン（L.coin）と素材（持ち物）を使う。効き目は toolFx：
//     釣りざお＝レア狙いの枠が広く・レアが少し出やすい／斧・つるはし・じょうろ＝おてつだいで素材がおまけ／スコップ＝宝探しで掘れる所が広い
export const TOOL_DEF = {
  max: 5,
  list: [
    { id: 'rod', name: '釣りざお', icon: 'wood_fishing_rod', mat: 'log' },
    { id: 'axe', name: '斧', icon: 'wood_axe', mat: 'log' },
    { id: 'pick', name: 'つるはし', icon: 'wood_pickaxe', mat: 'cobble' },
    { id: 'can', name: 'じょうろ', icon: 'can', mat: 'cobble' },
    { id: 'shovel', name: 'スコップ', icon: 'wood_shovel', mat: 'log' },
  ],
  // cost[n] は Lv(n-1) → Lv n に上げる分：島コイン・道具ごとの素材（mat）の数・ほかの素材
  // 12/11 本人「要求を上げてよい。Lv5 は長く遊んだ人のご褒美」：はじめの案の 2.5 倍くらい・Lv5 は 4 倍
  cost: [null, null, { coin: 250, mat: 25 }, { coin: 600, mat: 50, more: [['iron', 8]] }, { coin: 1500, mat: 80, more: [['gold', 8]] }, { coin: 4000, mat: 150, more: [['diamond', 6]] }],
};
export const toolCfg = (config) => { const c = (config && config.tools) || {}; return { ...TOOL_DEF, ...c, list: c.list || TOOL_DEF.list, cost: c.cost || TOOL_DEF.cost }; };
export const toolLv = (L, id) => { const n = L && L.tools && L.tools[id]; return Number.isInteger(n) && n >= 1 ? n : 1; };
// Lv lv から 1 つ上げる分 { coin, items: [[物, 数]] }。いちばん上なら null
export function toolCost(config, id, lv) {
  const T = toolCfg(config), def = T.list.find((x) => x.id === id), c = T.cost[lv + 1];
  if (!def || lv >= T.max || !c) return null;
  return { coin: c.coin || 0, items: [...(c.mat ? [[def.mat, c.mat]] : []), ...(c.more || [])] };
}
// レベルの効き目（Lv1 は何もなし）
export function toolFx(config, id, lv) {
  const k = Math.max(0, (Number.isInteger(lv) ? lv : 1) - 1);
  if (id === 'rod') return { bar: 1 + 0.1 * k, rare: 1 + 0.2 * k };
  if (id === 'shovel') return { dig: 1 + 0.25 * k };
  return { extra: k };
}
// おてつだいと道具（木＝斧・石＝つるはし・畑＝じょうろ）。おまけの素材
export const TOOL_CHORE = { tree: ['axe', 'log'], rock: ['pick', 'cobble'], field: ['can', 'wheat'] };

// ---------- レア狙いの釣り（テスト。画面 js/play/rarefish.js）：魚は受け口が決める。star が大きいほど暴れる ----------
//   釣りざおのレベルで star 2 以上の重みが増える（toolFx の rare）。ストーンは出さない
export const RARE_FISH = [['fish_kasago', 1, 34], ['fish_tai', 2, 30], ['fish_hoshi', 2, 16], ['fish_maguro', 3, 14], ['fish_same', 4, 6]];
export function rarePick(config, rnd, rodLv = 1) {
  const FC = (config && config.fishing) || {}, src = Array.isArray(FC.rare) ? FC.rare : RARE_FISH, mul = toolFx(config, 'rod', rodLv).rare;
  const list = src.map(([it, star, w]) => [it, star, star >= 2 ? w * mul : w]);
  let sum = 0; for (const x of list) sum += x[2];
  let r = rnd() * sum, pick = list[list.length - 1];
  for (const x of list) { r -= x[2]; if (r < 0) { pick = x; break; } }
  const sz = (FC.sizes || {})[pick[0]] || { min: 20, max: 40 }, min = +sz.min || 0, max = Math.max(min, +sz.max || min), big = sz.bigMax > max && rnd() < 0.06;
  const cm = Math.round(big ? max + (sz.bigMax - max) * Math.pow(rnd(), 1.5) : min + (max - min) * Math.pow(rnd(), 1.6));
  return { item: pick[0], star: pick[1], cm };
}

// ---------- 島ダッシュ（ゲーセン。js/play/runner.js）：取ったコインを島コインに ----------
//   1 回 runner.perRun 枚・1 日 runner.perDay 枚まで（ほかと同じ dayMax の中）。走った距離と時間から、ありえない記録ははねる
export function coinRunnerCheck(config, run) {
  const R = coinCfg(config).runner, d = Number(run && run.dist), s = Number(run && run.sec), c = run && run.coins;
  if (![d, s].every(Number.isFinite) || !Number.isInteger(c) || d < 0 || s <= 0 || s > 3 * 3600 || c < 0) return { ok: false, why: '形がちがう' };
  if (d > s * R.maxSpeed + 5 || c > Math.floor(d * R.perM) + 2) return { ok: false, why: '記録がおかしい' };
  return { ok: true, want: Math.min(c, R.perRun) };
}
export const coinRunnerRoom = (config, day) => Math.max(0, coinCfg(config).runner.perDay - (Number(day && day.runCoin) || 0));

// ---------- 村人のお世話（ためし・管理者だけ。画面 js/care.js・受け口の /play/care） ----------
// ようす：h おなか・r すいみん・c せいけつ・hp たいちょう（0〜100。どれも多いほど良い）・cold 風邪（0/1）・sl 寝かせた時刻・sw 起きる時刻。
// 時間で変わる分は読む時に計算する（careNow）。書くのは世話をした時だけ：その日の記録（pd）の care に、その時の値と時刻（at）を 1 回で書く。
// 食べ物・お薬は持ち物の物（スーパーで島コインで買う＝gain、食べる＝ op eat で 1 つ減る）。トレードにも出せる
export const CARE_DEF = {
  on: false, // 皆に出す時に true（それまでは管理者だけ）
  start: { h: 80, r: 80, c: 80, hp: 90 },
  hungry: 5, hungrySleep: 2,          // おなか：1 時間に減る（起きている・寝ている）
  tired: 4, tiredNight: 9, rest: 14,  // すいみん：昼に起きている・夜に寝かせていない時に減る／寝ている間に戻る
  dirty: 3,                            // せいけつ：1 時間に減る
  low: 25, hurt: 4, heal: 1.5,         // たいちょう：low より下のようす 1 つにつき hurt 減る。みんな low 以上なら heal 戻る
  coldAt: 30, coldHurt: 2, coldSleep: 6, // 風邪：たいちょうが coldAt より下でひく。風邪の間は coldHurt 減る。coldSleep 時間以上寝ると治る
  wakeHour: 7, nap: 2, nightFrom: 21, nightTo: 6, earlyBy: 23, // 夜に寝かせると朝 wakeHour 時まで。昼寝は nap 時間。earlyBy 時までに寝かせたら早寝
  foods: {
    care_onigiri: { price: 15, full: 35 }, care_bread: { price: 12, full: 28 }, care_bento: { price: 40, full: 75, hp: 5 },
    apple: { price: 8, full: 14 }, tomato: { price: 8, full: 14 }, carrot: { price: 6, full: 12 }, egg: { price: 6, full: 12 }, milk: { price: 10, full: 16, hp: 2 },
  },
  medicine: { item: 'care_medicine', price: 30, hp: 20 },
  onsen: { price: 20, hp: 15, rest: 10 },
  buyMax: 5,
  // 値段の動き（スーパー・温泉）：上の price が基準。hours 時間ごとに受け口が 1 回だけ決める（carePriceNext）。
  //   前の区切りに島全体で売れた数が want より多いと上がり・少ないと下がる（±push）＋日替わりのゆれ（±wobble）。前の値と半分ずつまぜてなめらかに。基準の ±swing まで
  move: { hours: 6, swing: 0.3, push: 0.15, wobble: 0.1, want: 4, keep: 8 },
  // ミッション（お世話の分。数は受け口がその日・その週の記録（pd）から数える。受け取る時だけ書く）
  daily: [
    { id: 'd_eat2', name: 'ご飯を 2 回あげる', stat: 'cE', n: 2, coin: 15 },
    { id: 'd_bath', name: '温泉に入れる', stat: 'cB', n: 1, coin: 10 },
    { id: 'd_early', name: '23 時までに寝かせる', stat: 'cS', n: 1, coin: 10 },
    { id: 'd_buy', name: 'スーパーで買い物', stat: 'cBuy', n: 1, coin: 10 },
    { id: 'd_chore3', name: 'お手伝いを 3 回', stat: 'chores', n: 3, coin: 15 },
    { id: 'd_treasure', name: '宝探しで掘る', stat: 'treasure', n: 1, coin: 10 },
  ],
  weekly: [
    { id: 'w_eat', name: 'ご飯を 12 回あげる', stat: 'cE', n: 12, coin: 60 },
    { id: 'w_bath', name: '温泉に 4 回入れる', stat: 'cB', n: 4, coin: 40 },
    { id: 'w_early', name: '早寝を 5 日', stat: 'cS', n: 5, coin: 50 },
    { id: 'w_chore', name: 'お手伝いを 15 回', stat: 'chores', n: 15, coin: 50 },
    { id: 'w_fish', name: '釣りを 15 回', stat: 'fish', n: 15, coin: 40 },
  ],
};
export function careCfg(config) {
  const c = (config && config.care) || {};
  return { ...CARE_DEF, ...c, start: { ...CARE_DEF.start, ...(c.start || {}) }, foods: c.foods || CARE_DEF.foods, medicine: { ...CARE_DEF.medicine, ...(c.medicine || {}) }, onsen: { ...CARE_DEF.onsen, ...(c.onsen || {}) }, move: { ...CARE_DEF.move, ...(c.move || {}) }, daily: c.daily || CARE_DEF.daily, weekly: c.weekly || CARE_DEF.weekly };
}
const cl100 = (x) => Math.max(0, Math.min(100, x));
const jstH = (ms) => ((ms / 3600e3 + 9) % 24 + 24) % 24; // 日本時間の時（小数）
export const careNight = (config, ms) => { const K = careCfg(config), h = jstH(ms); return h >= K.nightFrom || h < K.nightTo; };
// 寝かせた時刻から、起きる時刻（夜は次の朝 wakeHour 時・昼は nap 時間あと）
export function careWakeAt(config, ms) {
  const K = careCfg(config), h = jstH(ms);
  if (!careNight(config, ms) && h >= K.wakeHour) return ms + K.nap * 3600e3;
  const add = (K.wakeHour - h + 24) % 24 || 24;
  return ms + add * 3600e3;
}
// 前の値（S）から nowMs の値を計算する（書かない）。S が無い時は start の値
export function careNow(config, S, nowMs) {
  const K = careCfg(config);
  const s = S && Number.isFinite(S.at) ? { h: +S.h || 0, r: +S.r || 0, c: +S.c || 0, hp: +S.hp || 0, cold: S.cold ? 1 : 0, sl: +S.sl || 0, sw: +S.sw || 0, at: S.at } : { ...K.start, cold: 0, sl: 0, sw: 0, at: nowMs };
  let t = Math.max(s.at, nowMs - 8 * 86400e3);
  const STEP = 10 * 60e3;
  while (t < nowMs) {
    const t1 = Math.min(nowMs, t + STEP), dt = (t1 - t) / 3600e3, mid = (t + t1) / 2;
    const asleep = s.sl && mid < s.sw;
    if (asleep) { s.h -= K.hungrySleep * dt; s.r += K.rest * dt; }
    else { s.h -= K.hungry * dt; s.r -= (careNight(config, mid) ? K.tiredNight : K.tired) * dt; }
    s.c -= K.dirty * dt;
    s.h = cl100(s.h); s.r = cl100(s.r); s.c = cl100(s.c);
    const lows = (s.h < K.low) + (s.r < K.low) + (s.c < K.low);
    s.hp += (lows ? -lows * K.hurt - (s.cold ? K.coldHurt : 0) : asleep ? K.heal * 2 : s.cold ? -K.coldHurt : K.heal) * dt; // ぐっすり寝ている間は風邪でも戻る
    s.hp = cl100(s.hp);
    if (!s.cold && s.hp < K.coldAt) s.cold = 1;
    if (s.sl && t1 >= s.sw) { if ((s.sw - s.sl) / 3600e3 >= K.coldSleep) careCure(K, s); s.sl = 0; s.sw = 0; } // 起きる時刻になった
    t = t1;
  }
  s.at = nowMs;
  return s;
}
// 風邪が治る（すぐまたひかないよう、たいちょうは coldAt＋15 まで戻す）
function careCure(K, s) { if (s.cold) { s.cold = 0; s.hp = Math.max(s.hp, K.coldAt + 15); } }
// 書く形（小数 1 けた）
export const careOut = (s) => ({ at: s.at, h: Math.round(s.h * 10) / 10, r: Math.round(s.r * 10) / 10, c: Math.round(s.c * 10) / 10, hp: Math.round(s.hp * 10) / 10, cold: s.cold ? 1 : 0, ...(s.sl ? { sl: s.sl, sw: s.sw } : {}) });
// 村人が言いたいこと（急ぐ順）。[{ k, text }]
export function careWants(config, s, nowMs) {
  const K = careCfg(config), out = [];
  if (s.sl) return [{ k: 'zzz', text: 'すやすや…' }];
  if (s.cold) out.push({ k: 'cold', text: '風邪ひいたかも…' });
  if (s.h < 35) out.push({ k: 'eat', text: s.h < K.low ? 'お腹ぺこぺこ…' : 'お腹すいた' });
  if (s.r < 30 || (careNight(config, nowMs) && s.r < 70)) out.push({ k: 'sleep', text: '眠い…' });
  if (s.c < 35) out.push({ k: 'bath', text: s.c < K.low ? 'お風呂入りたい！' : 'お風呂入りたい' });
  if (!out.length && s.hp < 60) out.push({ k: 'rest', text: 'ちょっとだるい' });
  return out;
}
export const careFood = (config, item) => careCfg(config).foods[item] || null;
// 世話を 1 つ（s は careNow の後の値）。{ ok, why?, s }。持ち物・島コインの確かめは受け口
export function careDo(config, s0, act, nowMs) {
  const K = careCfg(config), s = { ...s0 }, fail = (why) => ({ ok: false, why });
  const t = act && act.t;
  if (s.sl && t !== 'wake') return fail('寝ています');
  if (t === 'eat') {
    const f = careFood(config, act.item);
    if (!f) return fail('食べられない物');
    if (s.h >= 95) return fail('お腹いっぱい');
    s.h = cl100(s.h + f.full); s.hp = cl100(s.hp + (f.hp || 0));
  } else if (t === 'medicine') {
    if (!s.cold && s.hp >= 80) return fail('元気なので いらない');
    s.hp = cl100(s.hp + K.medicine.hp); careCure(K, s);
  } else if (t === 'onsen') {
    s.c = 100; s.hp = cl100(s.hp + K.onsen.hp); s.r = cl100(s.r + K.onsen.rest); careCure(K, s);
  } else if (t === 'sleep') {
    if (!careNight(config, nowMs) && s.r >= 50) return fail('まだ眠くない');
    s.sl = nowMs; s.sw = careWakeAt(config, nowMs);
  } else if (t === 'wake') {
    if (!s.sl) return fail('起きています');
    if ((nowMs - s.sl) / 3600e3 >= K.coldSleep) careCure(K, s);
    s.sl = 0; s.sw = 0;
  } else return fail('形がちがう');
  s.at = nowMs;
  return { ok: true, s };
}
// 早寝か（その日の earlyBy 時まで・夕方 18 時から）
export const careEarly = (config, ms) => { const h = jstH(ms); return h >= 18 && h < careCfg(config).earlyBy; };
// ミッションの進み：days は [その日の記録（pd）]（daily は今日だけ・weekly はその週の月曜から今日まで）
// ---- 値段の動き ----
// 区切りの番号（日本時間で hours 時間ごと。ずっと増える整数）
export const carePxBlock = (config, ms) => { const H = careCfg(config).move.hours; return Math.floor((ms + 9 * 3600e3) / (H * 3600e3)); };
// 基準の値段 { 物: 値段, onsen: 値段 }
export function careBases(config) {
  const K = careCfg(config), o = {};
  for (const [k, f] of Object.entries(K.foods)) o[k] = f.price;
  o[K.medicine.item] = K.medicine.price; o.onsen = K.onsen.price;
  return o;
}
const pxHash = (s) => { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; };
// 区切り n の値段の表。sold：前の区切りに島全体で売れた数 { 物: 数 }。prev：前の区切りの表（無ければ基準から）
//   返す { n, m: { 物: 倍率 }, p: { 物: 値段 }, h: { 物: [前の値段…, 今の値段] } }
export function carePriceNext(config, n, sold, prev) {
  const M = careCfg(config).move, out = { n, m: {}, p: {}, h: {} };
  for (const [k, base] of Object.entries(careBases(config))) {
    const s = Math.max(0, Number(sold && sold[k]) || 0);
    const d = Math.max(-1, Math.min(1, (s - M.want) / M.want)) * M.push;
    const w = (pxHash(n + ':' + k) / 4294967296 * 2 - 1) * M.wobble;
    const pm = prev && prev.m && Number(prev.m[k]) > 0 ? prev.m[k] : 1;
    const m = Math.max(1 - M.swing, Math.min(1 + M.swing, pm * 0.5 + (1 + d + w) * 0.5));
    out.m[k] = Math.round(m * 1000) / 1000;
    out.p[k] = Math.max(1, Math.round(base * out.m[k]));
    out.h[k] = [...((prev && prev.h && Array.isArray(prev.h[k])) ? prev.h[k] : []), out.p[k]].slice(-M.keep);
  }
  return out;
}
// 表から、物 k の今の値段・きのうの同じ時の値段・向き（1 上がった / -1 下がった / 0）・動き（グラフ用）
export function carePriceOf(config, tbl, k) {
  const M = careCfg(config), base = careBases(config)[k] || 0, per = 24 / M.move.hours;
  const p = tbl && tbl.p && tbl.p[k] ? tbl.p[k] : base, h = tbl && tbl.h && Array.isArray(tbl.h[k]) && tbl.h[k].length ? tbl.h[k] : [p];
  const y = h.length > per ? h[h.length - 1 - per] : base;
  return { price: p, base, y, dir: p > y ? 1 : p < y ? -1 : 0, hist: h };
}
const cmVal = (day, st) => (day && day[st] === true ? 1 : Number(day && day[st]) || 0);
export function careMissions(config, today, week) {
  const K = careCfg(config), got = new Set();
  for (const d of week) for (const id of (d && Array.isArray(d.cmc) ? d.cmc : [])) got.add(id);
  const todayGot = new Set(today && Array.isArray(today.cmc) ? today.cmc : []);
  const row = (m, have, done) => ({ id: m.id, name: m.name, n: m.n, coin: m.coin, have: Math.min(m.n, have), done });
  return {
    daily: K.daily.map((m) => row(m, cmVal(today, m.stat), todayGot.has(m.id))),
    weekly: K.weekly.map((m) => row(m, week.reduce((a, d) => a + cmVal(d, m.stat), 0), got.has(m.id))),
  };
}
// ==== 工房の決まり：ここまで ====

// ---------- 8) 工房（play.html の「持ち物」。決まりは上の「工房の決まり」＝ js/workshop.js の写し。毎日の更新の側は tools/workshop.js） ----------
// サイトは 5) と同じ印で送る：
//   GET  /shop/state … { inv, slots, ops: [{ …頼み, ok, why }], gains: [[物, 数]], left, perDay }（まだ毎日の更新に入っていない分を足した持ち物）
//   POST /shop/do    … { t: 'send', items: [[物, 数]] }（島のチェストへ）| { t: 'craft', recipe } | { t: 'trade', trade, times? }。できるかここで確かめて積む（できない時は 400 と why）
//   POST /box/open   … 宝箱を 1 つ開ける。中身・帯に並べる物・止まる所（stop・offset）はここで決める（画面は合わせて止めるだけ）
// 持ち物はサイトの data/life.json、毎日の更新がもう入れた分は data/workshop.json（applied・seen）から読む（60 秒おぼえておく）。
// 1 日に頼めるのは workshop.perDay 回まで。KV：wk:<日付>:<村人>（8 日で消える）。/play/pull の答えに shop: { 日付: { 村人: [頼み] } }
// 遊びでもらえる物：釣れた物（と、まれに激レア legend.fishP）・宝を掘った時に宝箱 1 つ（と、まれに激レア legend.treasureP）・おてつだいを全部した日に宝箱 1 つ。
//   どれも { t: 'gain', items, src } として頼みと同じ列（wk:）に時刻の順で積む（持ち物に入れるのは毎日の更新。数は perDay に数えない）
const siteFiles = {};
export function _resetSiteFiles() { for (const k of Object.keys(siteFiles)) delete siteFiles[k]; }
async function siteFile(env, name, nowMs) {
  const c = siteFiles[name];
  if (c && nowMs - c.at < 60e3) return c.v;
  try { const r = await fetch(siteOf(env) + '/data/' + name + '.json', { cf: { cacheTtl: 60 } }); if (r.ok) { const v = (await r.json()) || {}; siteFiles[name] = { at: nowMs, v }; return v; } } catch (e) { /* 下へ */ }
  return c ? c.v : null;
}
const wsRnd = (env) => (typeof env._rnd === 'function' ? env._rnd : () => crypto.getRandomValues(new Uint32Array(1))[0] / 4294967296);
// まだ毎日の更新に入っていない頼みと、もらった物（ops）。3 日分（/play/pull と同じ）・時刻の順
async function wsPending(kv, env, v, nowMs) {
  const life = (await siteFile(env, 'life', nowMs)) || {}, ws = (await siteFile(env, 'workshop', nowMs)) || {};
  const sf = life[v] ? null : await readJ(kv, 'staff:' + v, null); // 管理者用の村人は公開の life.json にいない（/staff/put）
  const L0 = life[v] && typeof life[v] === 'object' ? life[v] : sf && sf.life && typeof sf.life === 'object' ? sf.life : { inv: [] };
  const seen = new Set(Array.isArray(ws.seen) ? ws.seen : []), ops = [];
  if (sf && sf.results && typeof sf.results === 'object') for (const id of Object.keys(sf.results)) seen.add(id); // 管理者用の村人：暮らしに当てた分（二重に足さない）
  for (let i = 2; i >= 0; i--) {
    const d = jstDate(nowMs - i * 86400e3);
    const fg = (await gdRead(kv, gdKey(d, v))).gains.filter((g) => g && g.who === v && g.op).map((g) => g.op); // 野菜畑の収穫（自分のキー gd:<日付>:<村人>）
    const list = [...((await readJ(kv, `wk:${d}:${v}`, { ops: [] })).ops || []), ...((await readJ(kv, `pd:${d}:${v}`, {})).gains || []), ...fg].sort(opOrder); // もらった物は pd の gains
    for (const op of list) if (op && !seen.has(op.id)) ops.push(op);
  }
  return { L0, gains: [], ops };
}
// もらった物（釣れた・宝を掘った・おてつだいをぜんぶした・探索）は、その日の記録（pd）の gains に入れる。pd を書く時にいっしょに書くので書き込みは増えない
//   （前は wk:<日付>:<村人> に別に書いていた＝遊び 1 回で 2 回。/play/pull の shop と wsPending は、wk の ops と pd の gains を時刻の順に合わせて読む）
const opOrder = (a, b) => String((a && a.at) || '').localeCompare(String((b && b.at) || ''));
export function dayGain(day, items, src, nowMs, stones = []) {
  const op = { id: rid(), t: 'gain', items, src, at: new Date(nowMs).toISOString() };
  if (stones.length) op.stones = stones;
  (day.gains = day.gains || []).push(op);
  return op;
}
// ---------- 島コイン（config.coin。決まりは「工房の決まり」の中の「島コイン」。数えるのはここだけ。画面は数を出すだけ） ----------
// 増える・減るは { t: 'coin', n, src } として、その日の記録（pd）の gains に積む（pd を書く時にいっしょに書くので、書き込みは増えない）。
// 持っている数は wsPending と simulate（公開の life.json の L.coin ＋ まだ毎日の更新に入っていない分）。もらう分は 1 日 dayMax 枚まで（day.coinIn）
export function dayCoin(day, n, src, nowMs, cfg) {
  if (n > 0) { n = Math.min(n, coinRoom(cfg, day)); if (n <= 0) return null; day.coinIn = (day.coinIn || 0) + n; }
  const op = { id: rid(), t: 'coin', n, src, at: new Date(nowMs).toISOString() };
  (day.gains = day.gains || []).push(op);
  return op;
}
// 回数がとどいたミッションの島コイン（釣り・おてつだい・宝探し・ゲーセンの頼みの中で呼ぶ。同じ pd の書き込みに入る）
export function dayMissions(day, cfg, nowMs) {
  if (!coinCfg(cfg).on) return [];
  const out = [];
  return coinMissionStep(cfg, day, (m) => { const op = dayCoin(day, m.coin, 'mission', nowMs, cfg); return op ? op.n : 0; });
}
async function coinHave(kv, env, v, nowMs, cfg) { const P = await wsPending(kv, env, v, nowMs); return mkHave(simulate(cfg, P.L0, P.gains, P.ops).L, null, MK_COIN); }
//   GET  /play/coin … { coin, day: { coinIn, room, mis, spins, workMin, work }, missions, jobs, price, roulette }
//   POST /play/coin … { t: 'arcade' }（きょうゲーセンで遊んだ：ミッション）| { t: 'roulette', pick: 'red'|'black'|'green', bet }
//                     | { t: 'medal', times }（price.medal の分ずつ）| { t: 'medicine' } | { t: 'gacha', kind: 'look'|'room' }（段はここで引く）
//                     | { t: 'park' }（遊園地の入園：管理者だけ・その日 1 回 PARK_PRICE 枚。day.park）
//                     | { t: 'kuji', act: 'hi'|'buy'|'get' }（4桁くじ。下の KUJI）
//                     | { t: 'work', job, act: 'in'|'out' }（in で時刻を残し、out で 時給 × 時間 ＋ 売れた数 × sale）
// ---------- 4桁くじ（12/27 本人「4桁くじ作成」「作り始めて」。ためし。config.kuji.on が false の間は管理者（staff）だけ） ----------
//   0000〜9999 から番号をえらんで 1 口 price 枚。1 回の抽せんに max 口まで・同じ番号は 1 口だけ。抽せんは hour 時（日本時間）に 1 日 1 回、みんな同じ番号。
//   config.kuji の from が最初・to が最後の抽せんの日。from と to が同じなら 1 回きり（12/27 本人「1月1日で終わり。年末だけの4桁」）。to のあとは買えない・当たりの受け取りは keep 日まで
//   賞（pay）：1等 4 桁ぴったり・2等 下 3 桁・3等 4 つの数字は同じで並びがちがう・4等 下 2 桁。1 口に 1 つだけ（上の賞）。もらえるのは島コインだけ
//   当せん番号は、抽せんの日を秘密の文字と混ぜて決める（kujiNum）。だれが最初に開いても同じ番号になり、抽せんの前はどこにも出さない（返すのも抽せんのあとの日だけ）
//   記録：kj:<村人> ＝ { d: { 抽せんの日: { t: [番号], g: 受け取ったら 1 } }, s: 管理者なら 1 }（買った時・受け取った時に 1 回書く）
//         kjh ＝ { days: [{ d, n, w: [各賞の口数], sold, ppl }] }（抽せんのあと最初に開いた人の時に、1 日 1 回だけ書く。名前は入れない）
//   決まりと計算は js/kuji/rules.js と同じ（tests/kuji_tests.js で同じか確かめる）
export const KUJI_DEF = { price: 10, max: 5, hour: 21, keep: 30, pay: [10000, 1000, 500, 200] };
export function kujiCfg(c) {
  const o = c && typeof c === 'object' ? c : {}, int = (x, a, b, d) => (Number.isInteger(x) && x >= a && x <= b ? x : d);
  return { on: !!o.on, from: /^\d{4}-\d{2}-\d{2}$/.test(o.from || '') ? o.from : '', to: /^\d{4}-\d{2}-\d{2}$/.test(o.to || '') ? o.to : '', price: int(o.price, 1, 1000, KUJI_DEF.price), max: int(o.max, 1, 20, KUJI_DEF.max), hour: int(o.hour, 0, 23, KUJI_DEF.hour), keep: int(o.keep, 3, 60, KUJI_DEF.keep),
    pay: Array.isArray(o.pay) && o.pay.length === 4 && o.pay.every((x) => Number.isInteger(x) && x >= 0 && x <= 100000) ? [...o.pay] : [...KUJI_DEF.pay] };
}
export const kujiOk = (s) => typeof s === 'string' && /^[0-9]{4}$/.test(s);
export function kujiRank(win, n) { // 0 はずれ・1〜4 等
  if (!kujiOk(win) || !kujiOk(n)) return 0;
  if (n === win) return 1;
  if (n.slice(1) === win.slice(1)) return 2;
  if ([...n].sort().join('') === [...win].sort().join('')) return 3;
  return n.slice(2) === win.slice(2) ? 4 : 0;
}
export const kujiAdd = (d, k) => new Date(Date.parse(d + 'T00:00:00Z') + k * 86400e3).toISOString().slice(0, 10);
export const kujiLast = (nowMs, hour) => new Date(nowMs + (9 - hour) * 3600e3).toISOString().slice(0, 10); // いちばん新しい、抽せんが終わった日
export const kujiAt = (d, hour) => Date.parse(d + 'T00:00:00Z') + (hour - 9) * 3600e3; // その日の抽せんの時刻
export const kujiNext = (last, from, to = '') => { const n = kujiAdd(last, 1), d = from && from > n ? from : n; return to && d > to ? '' : d; }; // つぎの抽せんの日（from より前は from の日。それまでに買った分は全部その日に入る。to より後は '' ＝ もう終わり）
async function kujiNum(env, d) { // 秘密の文字が無い時は null（公開しているコードだけで番号がわかってしまうので、くじを開けない）
  const s = env.META_APP_SECRET || env.IG_APP_SECRET;
  return s ? String(parseInt((await sha256Hex(`${s}|kuji|${d}`)).slice(0, 12), 16) % 10000).padStart(4, '0') : null;
}
// 終わった抽せんの一覧（新しい順）。まだ数えていない日があれば、みんなの買った番号を 1 回で読んで数え、kjh に書く（同時に来ても同じ中身になる）
async function kujiHist(kv, env, K, nowMs) {
  const last0 = kujiLast(nowMs, K.hour), last = K.to && K.to < last0 ? K.to : last0, h = await readJ(kv, 'kjh', null), days = h && Array.isArray(h.days) ? h.days : [], miss = [];
  for (let d = last, i = 0; i < (days.length || K.from ? 14 : 1) && !(days[0] && d <= days[0].d) && !(K.from && d < K.from); i++, d = kujiAdd(d, -1)) miss.unshift(d);
  if (!miss.length) return days;
  const rows = [];
  for (const [, x] of kv.scan ? await kv.scan('kj:') : await Promise.all(((await kv.list({ prefix: 'kj:' })).keys || []).map(async (k) => [k.name, await kv.get(k.name)]))) { try { const r = JSON.parse(x); if (r && r.d && !(K.on && r.s)) rows.push(r.d); } catch (e) { /* こわれた記録は数えない */ } }
  for (const d of miss) {
    const n = await kujiNum(env, d), o = { d, n, w: [0, 0, 0, 0], sold: 0, ppl: 0 };
    for (const r of rows) { const T = r[d] && Array.isArray(r[d].t) ? r[d].t : []; if (!T.length) continue; o.ppl++; o.sold += T.length; for (const x of T) { const k = kujiRank(n, x); if (k) o.w[k - 1]++; } }
    days.unshift(o);
  }
  days.length = Math.min(days.length, 30);
  await kv.put('kjh', JSON.stringify({ days }));
  return days;
}
export const PARK_PRICE = 50; // 遊園地の入園（島コイン。js/townevents.js のカードと同じ数）
export const LOGIN_BONUS = 50; // 毎日のログインボーナス（島コイン。js/dailycoin.js の画面と同じ数）
//                     | { t: 'daily' }（ログインボーナス：その日 1 回 LOGIN_BONUS 枚。今は管理者だけ。day.login）
//                     | { t: 'mtower', bet } | { t: 'mtower', act: 'hi' } | { t: 'mtower', act: 'buy', n }（メダルの塔：上の MT。結果はここで引く）
//                     | { t: 'slot', bet } | { t: 'slot', act: 'hi'|'buy' }（島スロット：下の SLOT。当たりとメダルはここで決める）
//                     | { t: 'slot2', bet } | { t: 'slot2', act: 'hi'|'buy'|'forge'|'next'|'lap' }（島スロット 2 台目「秘境ハンター」：下の SLOT2。当たり・戦い・素材はここで決める）
//                     | { t: 'pkcup', act: 'hi'|'join'|'end' }（ポーカーの大会：下の PKC。参加料と順位の島コインはここで決める）
// ---------- メダルの塔（medal.html。12/18 本人：メダルを島コインに。結果はここで決める） ----------
//   POST /play/coin { t: 'mtower', bet }：BET（1〜MT.betMax）をメダルから引き（12/19 から。下の MT_BUY）、1 球の結果（どの段まで上がったか・最後のポケット・×? の倍率）を
//   js/medal/rules.js の DRAW と同じ割合でここで引いて、払い戻しもここで足す。画面は返った結果どおりにボールを導くだけ（画面の報告は使わない）。
//   { t: 'mtower', act: 'hi' }：開いた時に 1 回（島コインの数と、受け口がこの遊びを知っているか）。config.medalPusher.on が false の間は管理者（staff）だけ。
//   1 日 MT.perDay 回まで・続けて打つのは MT.gapMs あける。書くのは mt:<村人> を 1 球 1 回だけ（KV ではなく D1。STORE_MODE）
//   12/19 本人「島コイン100でメダル10」：島コインで直接賭けず、{ act: 'buy', n }（1〜MT_BUY.max 口）で島コイン MT_BUY.coin×n 枚 → メダル MT_BUY.medal×n 枚。
//   メダルの数は mt:<村人>（期限なし。日をまたいでも消えない）に { m: メダル, d: その日（JST）, n: その日に打った数, at: 最後に打った時刻 }。
//   打つ時は BET をメダルから引き、払い戻しもメダルに足す。書くのは mt: を 1 球 1 回だけ（pd は書かない）。メダルを島コインに戻すことはしない（まだ本人に聞いていない）
export const MT = { betMax: 10, perDay: 500, gapMs: 1200 };
export const MT_BUY = { coin: 100, medal: 10, max: 10 };
export const NO_LIMIT_LEFT = 999999; // 管理者（staff）の塔・島スロット・秘境ハンターの「きょうの残り」（上限なし。画面のオートが止まらない数）
// メダルでガチャ（12/19 本人「ガチャとか引けるようにするのはいいと思います」。メダルは島コインに戻さない）：{ act: 'gacha', kind: 'look'|'room' }。
//   中身・段の確率・持ち物への入れ方は島コインのガチャ（t: 'gacha'）と同じ。値段は島コインの値段 ÷ 10（メダル 10 枚 ＝ 島コイン 100 枚）。config.medalPusher.gacha { look, room, dupBack } で変えられる
export function mtGachaPrice(config) {
  const C = coinCfg(config), g = (config && config.medalPusher && config.medalPusher.gacha) || {}, ok = (x, min) => Number.isInteger(x) && x >= min && x <= 100000;
  return { look: ok(g.look, 1) ? g.look : Math.ceil(C.price.gachaLook / 10), room: ok(g.room, 1) ? g.room : Math.ceil(C.price.gachaRoom / 10), dupBack: ok(g.dupBack, 0) ? g.dupBack : Math.round(C.gacha.dupBack / 10) };
}
export const MT_POCKETS = [
  ['up', 'out', 'x1', 'out2', 'x2', 'out', 'x1', 'up', 'out2', 'x1', 'out', 'x2', 'out2', 'out'],
  ['x1', 'x2', 'xq', 'x1', 'x2', 'up', 'x1', 'x2', 'xq', 'x1', 'x2', 'up'],
  ['x3', 'x6', 'hold', 'xq', 'up', 'x3', 'x6', 'xq', 'up'],
  ['x6', 'x12', 'x6', 'x15', 'x6', 'x12', 'x15', 'jp'],
];
export const MT_MULT = { x1: 1, x2: 2, x3: 3, x6: 6, x12: 12, x15: 15, jp: 60 }, MT_XQ = 10, MT_UP0 = 0.125;
export const MT_DRAW = MT_POCKETS.map((ps) => { const N = ps.length, o = {}; for (const c of ps) { const q = c === 'out2' ? 'out' : c; o[q] = (o[q] || 0) + 1 / N; } return o; }).map((o, k) => (k ? { ...o } : { ...o, up: MT_UP0, out: o.out + (o.up - MT_UP0) }));
// JP ルーレット（12/19）：最上段に上がった時に回る。止まる目（jr）もここで引く。目の平均は MT_MULT.jp と同じ（払い戻しは変わらない）
export const MT_JPR = [30, 60, 40, 120, 50, 60]; // 6 面
// 倍率アップのチャンス（12/19 本人「各段でなんか全てが倍率高くなるとか、1段目から関係なく欲しい」）：どの段に入った時も p の割合で、その段の全部のポケットが ×2（x3 の割合で ×3）。
//   ここで引いて bz（段ごとの倍率）で返す。数は config.medalPusher.boost { p, x3 }。増える分だけ 1 段目で当たる割合を下げて、払い戻しは約 90% のまま。
//   js/medal/rules.js の BOOST・boostCfg・drawTab・drawBall と同じ（テストで確かめる）
export const MT_BOOST = { p: 0.1, x3: 0.2 };
export function mtBoostCfg(b) {
  const o = b && typeof b === 'object' ? b : {}, ok = (x) => typeof x === 'number' && Number.isFinite(x);
  return { p: ok(o.p) && o.p >= 0 && o.p <= 0.5 ? o.p : MT_BOOST.p, x3: ok(o.x3) && o.x3 >= 0 && o.x3 <= 1 ? o.x3 : MT_BOOST.x3 };
}
export function mtDrawTab(bo) {
  const b = mtBoostCfg(bo), g = 1 + b.p * (1 + b.x3);
  return MT_DRAW.map((o, k) => { if (k) return { ...o }; const t = { ...o }; let s = 0; for (const c of Object.keys(t)) if (c !== 'out') { t[c] /= g; s += t[c]; } t.out = 1 - s; return t; });
}
export function mtDrawBall(rnd, bo) {
  const b = mtBoostCfg(bo), D = mtDrawTab(b), path = [], bz = D.map(() => 1); let k = 0, jr = -1;
  const roll = (kk) => { const u = rnd(); bz[kk] = u < b.p * b.x3 ? 3 : u < b.p ? 2 : 1; };
  roll(0);
  for (let i = 0; i < 40; i++) {
    let r = rnd(), c = null;
    for (const [q, p] of Object.entries(D[k])) { c = q; if (r < p) break; r -= p; }
    path.push(c);
    if (c === 'up' && k < D.length - 1) { k++; roll(k); if (k === D.length - 1) jr = Math.floor(rnd() * MT_JPR.length); continue; }
    if (c === 'hold') continue;
    break;
  }
  const last = path[path.length - 1], q = last === 'xq' ? 1 + Math.floor(rnd() * MT_XQ) : 0;
  return { path, q, jr, bz, mult: (last === 'xq' ? q : last === 'jp' ? MT_JPR[jr] : MT_MULT[last] || 0) * bz[k] };
}
// ---------- 島スロット「ヤシの実セブン」（slot.html。12/19 本人「スロット作って欲しい。普通の配列をドットにして作って！」） ----------
//   POST /play/coin { t: 'slot', bet }（1〜3 枚）：当たり（小役・ボーナス）をここで引き、かけたメダルを引いて払い出しを足す。画面は返った flag に合わせて止めるだけ。
//   { act: 'hi' }：読むだけ。{ act: 'buy', n }：メダルの塔と同じ（島コイン MT_BUY.coin×n → メダル MT_BUY.medal×n）。
//   メダルは塔と同じ mt:<村人> の m。スロットの数は同じ所の s に { d: その日, n: その日に回した数, at: 最後に回した時刻, bg: ボーナスの残り, bk: 'big'|'reg', rp: リプレイ（次の 1 回がただ）の枚数 }。
//   書くのは mt: を 1 回 1 回だけ。config.slot.on が false の間は管理者（staff）だけ。数（p・pb・pay・games・perDay・gapMs）は config.slot で上書き（js/slot/rules.js の slotCfg と同じ）。
//   SLOT_DEF・slotCfg・slotSpin は js/slot/rules.js の DEF・slotCfg・spin と同じ（テストで確かめる）。払い戻しは確変も入れて平均 96.7%
//   確変（島ラッシュ）：BIG の時に引いて s.kr に残し（画面には返さない）、BIG が終わった回に bt（win＝継続・lose＝終了）と確変の残り ru を返す
export const SLOT_DEF = {
  on: false, perDay: 1000, gapMs: 1500,
  p: { rpl: 8978, bud: 4588, che: 1966, bel: 1311, sui: 524, big: 185, reg: 145 },
  pb: { rpl: 10486, bud: 22938, bel: 1966 },
  pr: { rpl: 8978, bud: 4588, che: 1966, bel: 1311, sui: 524, big: 1311, reg: 655 },
  pay: { bud: 5, che: 2, bel: 8, sui: 10, big: 15, reg: 10 },
  games: { big: 20, reg: 8 },
  rush: { p: 32768, games: 30 },
};
const SLOT_FLAGS = ['rpl', 'bud', 'che', 'bel', 'sui', 'big', 'reg'], slOk = (x, lo, hi) => Number.isInteger(x) && x >= lo && x <= hi;
export function slotCfg(c) {
  const o = c && typeof c === 'object' ? c : {}, D = SLOT_DEF, tab = (src, def) => { const r = {}; let sum = 0; for (const k of SLOT_FLAGS) { const x = src && src[k]; r[k] = slOk(x, 0, 65536) ? x : def[k] || 0; sum += r[k]; } return sum <= 65536 ? r : { ...def }; };
  const pay = {}; for (const k of Object.keys(D.pay)) pay[k] = o.pay && slOk(o.pay[k], 0, 100) ? o.pay[k] : D.pay[k];
  return { on: !!o.on, perDay: slOk(o.perDay, 1, 100000) ? o.perDay : D.perDay, gapMs: slOk(o.gapMs, 0, 60000) ? o.gapMs : D.gapMs, p: tab(o.p, D.p), pb: tab(o.pb, D.pb), pr: tab(o.pr, D.pr), pay,
    games: { big: o.games && slOk(o.games.big, 0, 200) ? o.games.big : D.games.big, reg: o.games && slOk(o.games.reg, 0, 200) ? o.games.reg : D.games.reg },
    rush: { p: o.rush && slOk(o.rush.p, 0, 65536) ? o.rush.p : D.rush.p, games: o.rush && slOk(o.rush.games, 0, 500) ? o.rush.games : D.rush.games } };
}
export function slotSpin(S, st, bet, rnd) {
  const s = { bg: 0, bk: '', rp: 0, ru: 0, kr: 0, ...(st || {}) }, free = s.rp > 0, b = free ? s.rp : bet, inB = s.bg > 0, inR = !inB && s.ru > 0, tab = inB ? S.pb : inR ? S.pr : S.p;
  let r = Math.floor(rnd() * 65536), flag = 'none'; for (const k of SLOT_FLAGS) { const n = tab[k] || 0; if (r < n) { flag = k; break; } r -= n; }
  const sub = flag === 'big' ? (rnd() < 0.5 ? 'r' : 'b') : '', win = (S.pay[flag] || 0) * b;
  let bg = inB ? s.bg - 1 : 0, bk = bg > 0 ? s.bk : '', ru = inR ? s.ru - 1 : s.ru, kr = s.kr ? 1 : 0, bt = '';
  if (flag === 'big' || flag === 'reg') { bg = S.games[flag]; bk = flag; ru = 0; kr = flag === 'big' && rnd() < S.rush.p / 65536 ? 1 : 0; } // 確変はここで引く（BIG が終わるまで画面に返さない）
  else if (inB && bg === 0) { if (s.bk === 'big') { bt = kr ? 'win' : 'lose'; ru = kr ? S.rush.games : 0; } kr = 0; }
  else if (inR && ru === 0) bt = 'out';
  return { flag, sub, bet: b, free, cost: free ? 0 : b, win, rush: inR, bt, st: { bg, bk, rp: flag === 'rpl' ? b : 0, ru, kr } };
}
// ---------- 島スロット 2 台目「秘境ハンター」（仮の名前。slot2.html。12/19 本人「モンスターと戦ったり…」「一旦それでちょっと作ってみて」） ----------
//   POST /play/coin { t: 'slot2', bet }（1〜3 枚）：ふだんは当たりをここで引き、かけたメダルを引いて払い出しを足す。チャンス・ラッシュの間はただ（bet は見ない。入った時の枚数）。
//   { act: 'hi' }：読むだけ。{ act: 'buy', n }：塔と同じ（島コイン MT_BUY.coin×n → メダル MT_BUY.medal×n）。
//   { act: 'forge', slot: 'w'|'a'|'c' }：素材で装備を作る（+0）・強化する（+1〜+3）。{ act: 'next' }：3 つとも +3 なら次の編（段階）へ（装備は作り直し）。
//   メダルは塔・1 台目と同じ mt:<村人> の m。この台の数は同じ所の s2 に { d: その日, n: その日に回したふだんの数, at: 最後に回した時刻, st: 状態（下の slot2Spin）, mat: 素材, zk: 図鑑（倒した数）, ti: 称号, gear: 装備 { s, w, a, c }, lp: 周（二周目から。ないと一周目）, lz: その周の図鑑 }。
//   { act: 'lap' }：管理者だけ。図鑑がそろったら次の周へ（相手が強くなる・星のかけら・真章の装備。払い戻しは一周目とそろえる）。
//   書くのは mt: を 1 回 1 回だけ。config.slot2.on が false の間は管理者（staff）だけ。数は config.slot2 で上書き（js/slot2/rules.js の slot2Cfg と同じ）。
//   SLOT2_DEF・slot2Cfg・slot2Spin・slot2GearP・SLOT2_MON・SLOT2_MAT・slot2GearCost・slot2GearFx は js/slot2/rules.js の DEF・slot2Cfg・spin・gearP・MON・MAT・gearCost・gearFx と同じ（テストで確かめる）。
//   装備は この台の中だけ（12/19 本人「着せ替えはやめて、秘境ハンター内で使える装備に」）。強くなった分はふだんのチャンス・直撃・乱入を減らし、払い戻しは装備によらず約 96.6%（slot2GearP）
export const SLOT2_DEF = {
  on: false, perDay: 1000, gapMs: 1500,
  p: { rpl: 8978, hone: 5243, kiba: 1966, uro: 786, kou: 393, chn: 328, big: 82, pre: 8 },
  pc: { rpl: 6554, hone: 19661, kiba: 13107, uro: 6554, kou: 3277, big: 1311 },
  pr: { rpl: 6554, hone: 19661, kiba: 13107, uro: 6554, kou: 3277, big: 1311 },
  pay: { hone: 2, kiba: 3, uro: 6, kou: 10, chn: 0, big: 15, pre: 15 },
  dmg: { hone: 1, kiba: 2, uro: 3, kou: 4, big: 8 },
  chp: 6, cg: 3,
  hp: [6, 10, 14], life: [2, 4, 7],
  rw: { c: 10, t: [16, 30, 60] },
  tw: [60, 30, 10],
};
export const SLOT2_MON = [['zombie', 0], ['skeleton', 0], ['spider', 0], ['wolf', 0], ['boss', 1], ['b75', 1], ['r_snake', 1], ['b100', 1], ['r_fiend', 2], ['r_yeti', 2], ['r_eye', 2], ['r_angel', 2]];
export const SLOT2_MAT = ['kiba', 'uro', 'kou', 'kin', 'niji', 'hosi']; // hosi（星のかけら）は二周目から
const SL2_GEAR_MAX = 3, SL2_STAGE_MAX = 4, SL2_STAGE_TOP = 5, SL2_SHIFT = [0, 1, 1, 2, 2, 2];
export function slot2NormGear(g) {
  const o = g && typeof g === 'object' ? g : {}, lv = (x) => (Number.isInteger(x) && x >= -1 && x <= SL2_GEAR_MAX ? x : -1);
  return { s: Number.isInteger(o.s) && o.s >= 0 && o.s <= SL2_STAGE_TOP ? o.s : 0, w: lv(o.w), a: lv(o.a), c: lv(o.c) };
}
export function slot2GearCost(s, lv) {
  if (!(lv < SL2_GEAR_MAX)) return null;
  const n = [2, 3, 4, 5][lv + 1];
  if (s >= SL2_STAGE_TOP) return { hosi: n, niji: n };
  const m = SLOT2_MAT[s], up = SLOT2_MAT[Math.min(4, s + 1)];
  if (lv === SL2_GEAR_MAX - 1) return up !== m ? { [m]: n, [up]: 1 } : { [m]: n + 1 };
  return { [m]: n };
}
// 二周目（12/20 本人「二周目を作って」。まず管理者だけ）：js/slot2/rules.js の LAP_MAX・LAP_CAP・normLap・lapCfg と同じ。s2.lp＝今の周（0＝一周目）・s2.lz＝その周で倒した数
const SL2_LAP_MAX = 9, SL2_LAP_CAP = 4;
const slot2NormLap = (x) => (Number.isInteger(x) && x >= 0 && x <= SL2_LAP_MAX ? x : 0);
export function slot2LapCfg(S, lp) {
  const n = Math.min(SL2_LAP_CAP, slot2NormLap(lp));
  if (!n) return S;
  const up = (x, k) => Math.min(99, Math.round(x * (1 + k * n)));
  return { ...S, lp: n, b0: S, hp: S.hp.map((h) => up(h, 0.25)), chp: S.chp + n, rw: { c: S.rw.c, t: S.rw.t.map((x) => Math.min(500, up(x, 0.25))) } };
}
export function slot2GearFx(g) {
  const G = slot2NormGear(g), T = (k) => G.s * 4 + G[k] + 1, tw = T('w'), ta = T('a'), tc = T('c');
  return { s: G.s, tw, ta, tc, cw: tw * 0.015, ba: ta * 0.015, dp: 0.3 + tc * 0.02 };
}
const SL2_FN = ['rpl', 'hone', 'kiba', 'uro', 'kou', 'chn', 'big', 'pre'], SL2_FR = ['rpl', 'hone', 'kiba', 'uro', 'kou', 'big'];
const SL2_ST0 = { md: 'n', b: 0, rp: 0, mon: '', t: -1, hp: 0, mh: 0, lf: 0, ml: 0, g: 0, k: 0 };
const SL2_FX0 = { s: 0, cw: 0, ba: 0, dp: 0.3 };
export function slot2Cfg(c) {
  const o = c && typeof c === 'object' ? c : {}, D = SLOT2_DEF, ok = slOk, okA = (a, n, lo, hi) => Array.isArray(a) && a.length === n && a.every((x) => ok(x, lo, hi));
  const tab = (src, def, keys) => { const r = {}; let sum = 0; for (const k of keys) { const x = src && src[k]; r[k] = ok(x, 0, 65536) ? x : def[k] || 0; sum += r[k]; } return sum <= 65536 ? r : { ...def }; };
  const num = (src, def, lo, hi) => { const r = {}; for (const k of Object.keys(def)) r[k] = src && ok(src[k], lo, hi) ? src[k] : def[k]; return r; };
  const rw = o.rw && typeof o.rw === 'object' ? o.rw : {};
  return {
    on: !!o.on, perDay: ok(o.perDay, 1, 100000) ? o.perDay : D.perDay, gapMs: ok(o.gapMs, 0, 60000) ? o.gapMs : D.gapMs,
    p: tab(o.p, D.p, SL2_FN), pc: tab(o.pc, D.pc, SL2_FR), pr: tab(o.pr, D.pr, SL2_FR),
    pay: num(o.pay, D.pay, 0, 100), dmg: num(o.dmg, D.dmg, 0, 50),
    chp: ok(o.chp, 1, 99) ? o.chp : D.chp, cg: ok(o.cg, 1, 10) ? o.cg : D.cg,
    hp: okA(o.hp, 3, 1, 99) ? o.hp.slice() : D.hp.slice(), life: okA(o.life, 3, 1, 20) ? o.life.slice() : D.life.slice(),
    rw: { c: ok(rw.c, 0, 500) ? rw.c : D.rw.c, t: okA(rw.t, 3, 0, 500) ? rw.t.slice() : D.rw.t.slice() },
    tw: okA(o.tw, 3, 0, 100) && o.tw.reduce((a, x) => a + x, 0) > 0 ? o.tw.slice() : D.tw.slice(),
  };
}
function slot2FightVal(S, tab, h0, l0, cap, E) {
  const cw = E ? E.cw : 0, ba = E ? E.ba : 0;
  const P = {}; let rest = 0; for (const k of SL2_FR) { P[k] = (tab[k] || 0) / 65536; rest += P[k]; } P.none = 1 - rest;
  const memo = new Map();
  const V = (h, l) => {
    if (h <= 0) return [0, 1];
    if (l <= 0) return [0, 0];
    const key = h * 1000 + l; if (memo.has(key)) return memo.get(key);
    let e = 0, w = 0, self = 0;
    const go = (q, h2, l2) => { if (q > 0) { const [e2, w2] = V(h2, l2); e += q * e2; w += q * w2; } };
    for (const f of [...SL2_FR, 'none']) {
      const p = P[f], d = S.dmg[f] || 0, pay = S.pay[f] || 0;
      if (!p) continue;
      e += p * pay;
      if (cap != null) { if (d > 0) { go(p * cw, h - d - 1, l - 1); go(p * (1 - cw), h - d, l - 1); } else go(p, h, l - 1); continue; }
      if (f === 'none') { self += p * ba; go(p * (1 - ba), h, l - 1); continue; }
      if (d === 0) { self += p; continue; }
      go(p * cw, h - d - 1, l); go(p * (1 - cw), h - d, l);
    }
    const r = [e / (1 - self), w / (1 - self)]; memo.set(key, r); return r;
  };
  return V(h0, cap != null ? cap : l0);
}
function slot2Rtp(S, E) {
  const pn = (k) => (S.p[k] || 0) / 65536, tw = S.tw.map((x) => x / (S.tw[0] + S.tw[1] + S.tw[2]));
  const F = [0, 1, 2].map((t) => { const [e, w] = slot2FightVal(S, S.pr, S.hp[t], S.life[t], null, E); return { e, w, v: e + w * S.rw.t[t] }; });
  const A = tw.reduce((a, p, t) => a + p * F[t].v, 0), C = tw.reduce((a, p, t) => a + p * F[t].w, 0), rush = A / (1 - C);
  const [ce, cw] = slot2FightVal(S, S.pc, S.chp, 0, S.cg, E), chance = ce + cw * (S.rw.c + rush), pre = F[2].v + F[2].w * rush;
  const small = pn('rpl') + ['hone', 'kiba', 'uro', 'kou', 'chn', 'big', 'pre'].reduce((a, k) => a + pn(k) * (S.pay[k] || 0), 0);
  const hunt = pn('chn') * chance + pn('big') * rush + pn('pre') * pre;
  return { rtp: small + hunt, small, hunt, rush, chance, pre };
}
export const slot2RtpGear = (S, E) => slot2Rtp({ ...S, p: slot2GearP(S, E) }, E); // テスト用：装備ごとの払い戻し（式）
export function slot2GearP(S, E) {
  if (!S.b0 && (!E || (!(E.cw > 0) && !(E.ba > 0)))) return S.p;
  const r0 = slot2Rtp(S.b0 || S, SL2_FX0), r1 = slot2Rtp(S, E || SL2_FX0), pn = (k) => (S.p[k] || 0) / 65536;
  const X = pn('chn') * (r1.chance + (S.pay.chn || 0)) + pn('big') * (r1.rush + (S.pay.big || 0)) + pn('pre') * (r1.pre + (S.pay.pre || 0));
  const f = (r0.rtp - (r1.rtp - X)) / X, sc = (k) => Math.max(1, Math.round((S.p[k] || 0) * f));
  return { ...S.p, chn: sc('chn'), big: sc('big'), pre: sc('pre') };
}
export function slot2Spin(S, st, bet, rnd, E = SL2_FX0) {
  const s = { ...SL2_ST0, ...(st || {}) }, ev = {}, sg = E.s || 0;
  const drawF = (tab, keys) => { let r = Math.floor(rnd() * 65536); for (const k of keys) { const n = tab[k] || 0; if (r < n) return k; r -= n; } return 'none'; };
  const tierOf = (k) => { const m = SLOT2_MON.find((x) => x[0] === k); return m ? m[1] : 0; };
  const pickTier = () => { const sm = S.tw[0] + S.tw[1] + S.tw[2]; let r = rnd() * sm; for (let t = 0; t < 3; t++) { if (r < S.tw[t]) return t; r -= S.tw[t]; } return 0; };
  const pickMon = (t) => { const tt = Math.min(2, t + (SL2_SHIFT[sg] || 0)), l = SLOT2_MON.filter((m) => m[1] === tt); return l[Math.min(l.length - 1, Math.floor(rnd() * l.length))][0]; };
  const fight = (x, t) => { const mon = pickMon(t); return { ...x, md: 'r', mon, t, hp: S.hp[t], mh: S.hp[t], lf: S.life[t], ml: S.life[t], g: 0 }; };
  if (s.md === 'c' || s.md === 'r') {
    const b = s.b > 0 ? s.b : 1, flag = drawF(s.md === 'c' ? S.pc : S.pr, SL2_FR);
    let d = S.dmg[flag] || 0;
    if (d > 0 && E.cw > 0 && rnd() < E.cw) { d += 1; ev.extra = 1; }
    let win = (S.pay[flag] || 0) * b, n = { ...s };
    n.hp = Math.max(0, s.hp - d); ev.dmg = d;
    if (s.md === 'c') n.g = s.g - 1;
    else if (flag === 'none') { if (E.ba > 0 && rnd() < E.ba) ev.block = 1; else { n.lf = s.lf - 1; ev.atk = 1; } }
    if (n.hp <= 0) {
      const t = s.md === 'c' ? 0 : s.t >= 0 && s.t <= 2 ? s.t : tierOf(s.mon), rw = (s.md === 'c' ? S.rw.c : S.rw.t[t]) * b, m = SLOT2_MAT[Math.min(S.lp > 0 ? 5 : 4, sg + t)];
      win += rw; ev.kill = s.mon; ev.rw = rw; ev.drop = { [m]: 1 + (rnd() < E.dp ? 1 : 0) };
      n = fight({ ...n, k: s.k + 1 }, pickTier()); ev.next = n.mon;
      if (s.md === 'c') ev.start = 'r';
    } else if (s.md === 'c' && n.g <= 0) { ev.esc = 1; n = { ...SL2_ST0 }; }
    else if (s.md === 'r' && n.lf <= 0) { ev.lose = 1; n = { ...SL2_ST0 }; }
    return { flag, sub: '', bet: b, free: true, cost: 0, win, st: n, ev };
  }
  const free = s.rp > 0, b = free ? s.rp : bet, flag = drawF(slot2GearP(S, E), SL2_FN), win = (S.pay[flag] || 0) * b;
  let n = { ...SL2_ST0, rp: flag === 'rpl' ? b : 0 };
  if (flag === 'chn') { const mon = pickMon(0); n = { ...SL2_ST0, md: 'c', b, mon, t: 0, hp: S.chp, mh: S.chp, g: S.cg }; ev.start = 'c'; }
  else if (flag === 'big') { n = fight({ ...SL2_ST0, b }, pickTier()); ev.start = 'r'; }
  else if (flag === 'pre') { n = fight({ ...SL2_ST0, b }, 2); ev.start = 'r'; }
  return { flag, sub: '', bet: b, free, cost: free ? 0 : b, win, st: n, ev };
}
// ---------- ポーカーの大会（poker.html。12/19 本人「大会では参加島コインがあって、後で順位で配布がいいかな。時間ごとにチップ要求増えるように」） ----------
//   POST /play/coin { t: 'pkcup', act: 'hi' }（読むだけ）| { act: 'join' }（参加料 fee を引いて、大会の id と始めた時刻を残す）| { act: 'end', id, rank }（順位で島コインを足す）
//   決まりと数は js/poker/cup.js の CUP_DEF と同じ（config.pokerCup で上書き）。on が false の間は管理者（staff）だけ。
//   ごまかし対策：払うのは受け口が残した大会（id）だけ・1 つの大会に 1 回だけ。順位はたった時間でありえる所まで（pkcRank：N − 順位 人が抜けるには 1 人 minBustSec 秒）。
//   maxMin 分を過ぎた大会は最下位。参加は 1 日 perDay 回。相手が NPC だけ（人が 1 人）の時は solo（参加料の ％。1 位でも 120％）なので、ごまかしても 1 回 +20 枚まで。
//   書くのは pkc:<村人>（期限なし。D1）を参加・終わりで 1 回ずつと、島コインのその日の記録（pd）を払う・受け取る時に 1 回ずつ
export const PKC_DEF = {
  on: false, fee: 100, startChips: 1500, levelSec: 300, npc: 5, perDay: 5, minBustSec: 40, maxMin: 180,
  blinds: [[10, 20], [15, 30], [25, 50], [50, 100], [75, 150], [100, 200], [150, 300], [200, 400], [300, 600], [500, 1000], [700, 1400], [1000, 2000]],
  split: [50, 30, 20], solo: [120, 100, 70, 40, 20, 0],
};
const pkcInt = (v, d, lo, hi) => (Number.isInteger(v) && v >= lo && v <= hi ? v : d);
export function pkcCfg(c) {
  const o = c && typeof c === 'object' ? c : {}, D = PKC_DEF;
  const bl = Array.isArray(o.blinds) && o.blinds.length && o.blinds.every((b) => Array.isArray(b) && Number.isInteger(b[0]) && Number.isInteger(b[1]) && b[0] > 0 && b[1] >= b[0]) ? o.blinds.map((b) => [b[0], b[1]]) : D.blinds.map((b) => b.slice());
  const pc = (a, d) => (Array.isArray(a) && a.length && a.every((x) => Number.isInteger(x) && x >= 0 && x <= 200) ? a.slice() : d.slice());
  let split = pc(o.split, D.split); if (split.reduce((s, x) => s + x, 0) > 100) split = D.split.slice();
  let solo = pc(o.solo, D.solo); if (Math.max(...solo) > 150) solo = D.solo.slice();
  return {
    on: o.on === true, fee: pkcInt(o.fee, D.fee, 1, 10000), startChips: pkcInt(o.startChips, D.startChips, 100, 100000), levelSec: pkcInt(o.levelSec, D.levelSec, 30, 3600),
    npc: pkcInt(o.npc, D.npc, 3, 5), perDay: pkcInt(o.perDay, D.perDay, 1, 50), minBustSec: pkcInt(o.minBustSec, D.minBustSec, 0, 600), maxMin: pkcInt(o.maxMin, D.maxMin, 10, 1440),
    blinds: bl, split, solo,
  };
}
export const pkcSolo = (P, rank) => Math.floor((P.fee * (P.solo[rank - 1] || 0)) / 100);
export function pkcPool(P, humans) {
  const pool = P.fee * humans, out = [];
  for (let k = 0; k < humans; k++) out.push(Math.floor((pool * (P.split[k] || 0)) / 100));
  const paid = out.reduce((s, x) => s + x, 0), want = Math.floor((pool * P.split.slice(0, humans).reduce((s, x) => s + x, 0)) / 100);
  if (humans > 0) out[0] += Math.max(0, want - paid);
  return out;
}
export function pkcRank(P, rank, N, elapsedMs) {
  if (!Number.isInteger(rank) || rank < 1 || rank > N) return N;
  if (elapsedMs > P.maxMin * 60e3) return N;
  const outMax = P.minBustSec > 0 ? Math.floor(elapsedMs / 1000 / P.minBustSec) : N;
  return Math.max(rank, N - outMax, 1);
}
async function coinApi(request, body, { kv, env, v, cfg, nowMs, day, dk, res }) {
  const C = coinCfg(cfg);
  if (!C.on) return res({ error: '島コインはまだ準備中です' }, 403);
  const view = async (extra = {}) => { // own：集めた着せ替えとインテリアのレシピ
    const P = await wsPending(kv, env, v, nowMs), L = simulate(cfg, P.L0, P.gains, P.ops).L, coin = mkHave(L, null, MK_COIN);
    await coinTopSeen(request, kv, v, coin, nowMs).catch(() => {}); // 島コインのみんなのランキング（並びが変わる時などだけ書く）
    return res({ coin, own: { looks: Array.isArray(L.looks) ? L.looks : [], furn: L.furn && typeof L.furn === 'object' && !Array.isArray(L.furn) ? L.furn : {} }, day: { coinIn: day.coinIn || 0, room: coinRoom(cfg, day), mis: day.mis || [], ms: (coinMissionSlots(cfg, day), day.ms), spins: day.spins || 0, workMin: day.workMin || 0, work: day.work || null, park: day.park ? 1 : 0, login: day.login ? 1 : 0 }, missions: C.missions, jobs: C.jobs, price: C.price, roulette: { min: C.roulette.min, max: C.roulette.max, perDay: C.roulette.perDay }, ...extra });
  };
  if (request.method === 'GET') return view();
  const save = () => kv.put(dk, JSON.stringify(day), { expirationTtl: DAY_TTL });
  const pay = async (cost, src) => { const have = await coinHave(kv, env, v, nowMs, cfg); if (have < cost) return false; dayCoin(day, -cost, src, nowMs, cfg); return true; };
  const t = body.t;
  // お仕事・お薬（まだ本番に出さない）：管理者用の村人（staff）だけ
  if ((t === 'work' || t === 'medicine') && !(await readJ(kv, 'staff:' + v, null))) return res({ error: 'forbidden' }, 403);
  if (t === 'arcade') {
    if (day.arcade) return view(); // 1 日 1 回だけ書く
    day.arcade = 1; const got = dayMissions(day, cfg, nowMs); await save(); return view({ missionsGot: got });
  }
  if (t === 'runner') { // 島ダッシュ（テスト）：走り終わりにまとめて 1 回。{ dist（m）, sec（秒）, coins（取った数） }。ありえない記録ははねる
    const ck = coinRunnerCheck(cfg, { dist: body.dist, sec: body.sec, coins: body.coins });
    if (!ck.ok) return res({ error: 'bad op', why: ck.why }, 400);
    if ((day.runs || 0) >= 200) return res({ error: 'limit' }, 429);
    if (coinRunnerRoom(cfg, day) <= 0 && day.arcade) return view({ runner: { got: 0, room: 0 } }); // きょうの島ダッシュの島コインはおしまい：書かない（書き込みを増やさない）
    const want = Math.min(ck.want, coinRunnerRoom(cfg, day)), op = want > 0 ? dayCoin(day, want, 'runner', nowMs, cfg) : null, got = op ? op.n : 0;
    day.runCoin = (day.runCoin || 0) + got; day.runs = (day.runs || 0) + 1;
    if (!day.arcade) day.arcade = 1; // ゲーセンで遊んだ（ミッション）
    const mg = dayMissions(day, cfg, nowMs); await save();
    return view({ runner: { got, room: coinRunnerRoom(cfg, day) }, ...(mg.length ? { missionsGot: mg } : {}) });
  }
  if (t === 'roulette') {
    const bets = (Array.isArray(body.bets) ? body.bets : []).slice(0, 41).map((b) => (b && typeof b === 'object' ? { type: String(b.type || '').slice(0, 8), amt: b.amt, ...(b.type === 'num' ? { n: b.n } : {}) } : null));
    const bet = rlBetsTotal(cfg, bets); // 台と同じ賭け方（赤・黒・偶数・奇数・1〜18・19〜36・数字）。合計は roulette.min〜max
    if (!bet) return res({ error: 'bad op' }, 400);
    if ((day.spins || 0) >= C.roulette.perDay) return res({ error: 'limit' }, 429);
    if (!(await pay(bet, 'roulette'))) return res({ error: '島コインが足りない' }, 400);
    const r = coinRoulette(cfg, bets, wsRnd(env)); // どこに止まるかはここで決める（画面の台はこの数に止める）
    day.spins = (day.spins || 0) + 1;
    if (r.back) dayCoin(day, r.back, 'roulette', nowMs, { ...cfg, coin: { ...C, dayMax: Infinity } }); // 当たりの払い戻しは 1 日の上限に数えない（かけた分から出るので）
    await save(); return view({ spin: r });
  }
  if (t === 'medal') {
    const times = body.times == null ? 1 : body.times, [cost, medals] = C.price.medal;
    if (!Number.isInteger(times) || times < 1 || times > 10) return res({ error: 'bad op' }, 400);
    if (!(await pay(cost * times, 'medal'))) return res({ error: '島コインが足りない' }, 400);
    await save(); return view({ medals: medals * times });
  }
  if (t === 'medicine') {
    if (!(await pay(C.price.medicine, 'medicine'))) return res({ error: '島コインが足りない' }, 400);
    await save(); return view({ medicine: 1 });
  }
  if (t === 'gacha') {
    const kind = body.kind === 'room' ? 'room' : body.kind === 'look' ? 'look' : null;
    if (!kind) return res({ error: 'bad op' }, 400);
    const cat = await siteFile(env, 'gacha', nowMs); // 中身の一覧（data/gacha.json。tools/gacha_catalog.mjs）
    if (!cat || !Array.isArray(cat[kind]) || !cat[kind].length) return res({ error: 'ガチャの準備中です' }, 503);
    if (!(await pay(kind === 'room' ? C.price.gachaRoom : C.price.gachaLook, 'gacha'))) return res({ error: '島コインが足りない' }, 400);
    const rnd = wsRnd(env), rank = coinGachaRank(cfg, rnd, kind), it = coinGachaPick(cfg, cat, kind, rank, rnd) || coinGachaPick(cfg, cat, kind, 'N', rnd); // 段と品はここで決める
    if (!it) return res({ error: 'ガチャの準備中です' }, 503);
    const P = await wsPending(kv, env, v, nowMs), L = simulate(cfg, P.L0, P.gains, [...P.ops, ...(day.gains || []).filter((g) => g && !P.ops.some((o) => o.id === g.id))]).L;
    const dup = kind === 'look' && (Array.isArray(L.looks) ? L.looks : []).includes(it.id); // 家具は何個でも持てる（同じ物が出てもそのまま渡す）
    if (dup) dayCoin(day, C.gacha.dupBack, 'gacha', nowMs, { ...cfg, coin: { ...C, dayMax: Infinity } }); // 持っている物：島コインを少しもどす（1 日の上限に数えない）
    else (day.gains = day.gains || []).push({ id: rid(), t: 'own', kind, item: it.id, name: it.name, at: new Date(nowMs).toISOString() }); // 持ち物に入れるのは毎日の更新（その日の記録といっしょに書くので書き込みは増えない）
    await save(); return view({ gacha: { kind, ...it, dup, back: dup ? C.gacha.dupBack : 0 } });
  }
  if (t === 'forge') { // 冒険の装備を作る・強化する（js/play/gearhub.js）：{ k: 装備の名前, lv: 今の段 0〜2 }。素材と段は端末の中なので、ここでは島コインだけ引く。同じ日に同じ段は 2 回引かない（返事が届かず、もう一度押した時）
    const lv = body.lv, k = String(body.k || ''), key = `${k}:${lv}`;
    if (!/^[a-z0-9]{1,12}_[whcl]$/.test(k) || !Number.isInteger(lv) || !Array.isArray(C.price.forge) || !(C.price.forge[lv] > 0)) return res({ error: 'bad op' }, 400);
    if ((day.forged || []).includes(key)) return view({ forged: key });
    if (!(await pay(C.price.forge[lv], 'forge'))) return res({ error: '島コインが足りない' }, 400);
    (day.forged = day.forged || []).push(key); await save(); return view({ forged: key, paid: C.price.forge[lv] });
  }
  if (t === 'park') { // 遊園地の入園（ためし・管理者だけ）：その日（JST。day は pd:日付:人）の入園券。島コイン PARK_PRICE 枚。同じ日に 2 回は払わない（書かずにそのまま返す）
    if (!(await readJ(kv, 'staff:' + v, null))) return res({ error: 'forbidden' }, 403);
    if (day.park) return view({ park: 1 });
    if (!(await pay(PARK_PRICE, 'park'))) return res({ error: '島コインが足りない' }, 400);
    day.park = 1; await save(); return view({ park: 1, paid: PARK_PRICE });
  }
  if (t === 'daily') { // ログインボーナス（12/13 本人）：ログインした村人がその日（JST。day は pd:日付:人）に初めて開いた時に LOGIN_BONUS 枚。1 日 1 回（day.login で確かめ、2 回目は書かない）。
    //   まず管理者（staff）だけ。みんなには config.coin.loginBonus.on。1 日の上限（dayMax）には数えない
    const LB = { on: false, n: LOGIN_BONUS, ...(C.loginBonus && typeof C.loginBonus === 'object' ? C.loginBonus : {}) };
    const lbOn = LB.on && (!LB.from || new Date(nowMs + 9 * 3600e3).toISOString().slice(0, 10) >= String(LB.from)); // from（JST の日付）から、みんなに
    if (!lbOn && !(await readJ(kv, 'staff:' + v, null))) return res({ error: 'forbidden' }, 403);
    if (day.login) return view({ daily: { got: 0, n: LB.n } });
    const n = Number.isInteger(LB.n) && LB.n > 0 && LB.n <= 1000 ? LB.n : LOGIN_BONUS;
    day.login = 1; const op = dayCoin(day, n, 'login', nowMs, { ...cfg, coin: { ...C, dayMax: Infinity } });
    await save(); return view({ daily: { got: op ? op.n : 0, n } });
  }
  if (t === 'work') {
    const job = String(body.job || '');
    if (!C.jobs[job]) return res({ error: 'bad op' }, 400);
    if (body.act === 'in') { if (day.work) return res({ error: 'もう働いています' }, 400); if ((day.workMin || 0) >= C.workMaxH * 60) return res({ error: 'limit' }, 429); day.work = { job, at: nowMs }; await save(); return view(); }
    if (body.act !== 'out' || !day.work || day.work.job !== job) return res({ error: 'bad op' }, 400);
    const p = coinWorkPay(cfg, job, (nowMs - day.work.at) / 60e3, day.workMin || 0, wsRnd(env));
    day.work = null; day.workMin = (day.workMin || 0) + p.min;
    const op = p.wage + p.bonus > 0 ? dayCoin(day, p.wage + p.bonus, 'work', nowMs, cfg) : null;
    await save(); return view({ work: { ...p, got: op ? op.n : 0 } });
  }
  // 管理者（staff）の塔・島スロット・秘境ハンターは 1 日の回数の上限なし（12/19 本人「管理者だけスロットとか制限回数ないように」）。left はこの大きな数、nolim: 1 を付ける（画面のオートも止まらない）。
  //   書き込みは今までどおり 1 回に 1 つ（D1。KV には書かない）。連打の断り（fast）と、遊び全体の 1 日の書き込みの上限（busy）はそのまま
  if (t === 'mtower') { // メダルの塔（上の MT）
    const mp = cfg && cfg.medalPusher && cfg.medalPusher.on, stf = !!(await readJ(kv, 'staff:' + v, null)); // 管理者は上限なし（下の NO_LIMIT_LEFT）
    if (!mp && !stf) return res({ error: 'forbidden' }, 403);
    const mk = 'mt:' + v, d0 = String(dk).split(':')[1] || '', w0 = await readJ(kv, mk, null), w = { m: 0, d: d0, n: 0, at: 0, ...(w0 && typeof w0 === 'object' ? w0 : {}) };
    if (!Number.isInteger(w.m) || w.m < 0) w.m = 0;
    if (w.d !== d0) { w.d = d0; w.n = 0; } // 打った数はその日（JST）ごと。メダルはそのまま
    const GP = mtGachaPrice(cfg), info = () => ({ betMax: MT.betMax, perDay: MT.perDay, left: stf ? NO_LIMIT_LEFT : Math.max(0, MT.perDay - w.n), ...(stf ? { nolim: 1 } : {}), medals: w.m, buy: MT_BUY, gacha: GP });
    if (body.act === 'hi') return view({ mtower: { ready: 1, ...info() } }); // 読むだけ（書かない）
    if (body.act === 'buy') { // 島コイン → メダル（戻すことはしない）
      const n = body.n == null ? 1 : body.n;
      if (!Number.isInteger(n) || n < 1 || n > MT_BUY.max) return res({ error: 'bad op' }, 400);
      if (!(await pay(MT_BUY.coin * n, 'medal'))) return res({ error: '島コインが足りない' }, 400);
      await save(); w.m += MT_BUY.medal * n; await kv.put(mk, JSON.stringify(w)); // 島コインを引いてから、メダルを足す
      return view({ mtower: { ...info(), bought: MT_BUY.medal * n } });
    }
    if (body.act === 'gacha') { // メダルでガチャ：引く・段と品を決める・持ち物に入れるのは全部ここ
      const kind = body.kind === 'room' ? 'room' : body.kind === 'look' ? 'look' : null;
      if (!kind) return res({ error: 'bad op' }, 400);
      if (w.m < GP[kind]) return res({ error: 'メダルが足りない', mtower: info() }, 400);
      const cat = await siteFile(env, 'gacha', nowMs);
      if (!cat || !Array.isArray(cat[kind]) || !cat[kind].length) return res({ error: 'ガチャの準備中です' }, 503);
      const rnd = wsRnd(env), rank = coinGachaRank(cfg, rnd, kind), it = coinGachaPick(cfg, cat, kind, rank, rnd) || coinGachaPick(cfg, cat, kind, 'N', rnd);
      if (!it) return res({ error: 'ガチャの準備中です' }, 503);
      const P = await wsPending(kv, env, v, nowMs), L = simulate(cfg, P.L0, P.gains, [...P.ops, ...(day.gains || []).filter((g) => g && !P.ops.some((o) => o.id === g.id))]).L;
      const dup = kind === 'look' && (Array.isArray(L.looks) ? L.looks : []).includes(it.id); // 家具は何個でも持てる
      w.m += (dup ? GP.dupBack : 0) - GP[kind]; await kv.put(mk, JSON.stringify(w)); // メダルを引く（持っている着せ替えならメダルを少しもどす）
      if (!dup) { (day.gains = day.gains || []).push({ id: rid(), t: 'own', kind, item: it.id, name: it.name, at: new Date(nowMs).toISOString() }); await save(); } // 持ち物へ（島コインのガチャと同じ入れ方）
      return view({ mtower: { ...info(), gacha: GP, got: { kind, ...it, dup, back: dup ? GP.dupBack : 0, paid: GP[kind] } } });
    }
    const bet = body.bet;
    if (!Number.isInteger(bet) || bet < 1 || bet > MT.betMax) return res({ error: 'bad op' }, 400);
    if (!stf && w.n >= MT.perDay) return res({ error: 'limit' }, 429);
    if (w.at && nowMs - w.at < MT.gapMs) return res({ error: 'fast' }, 429); // 連打
    if (w.m < bet) return res({ error: 'メダルが足りない', mtower: info() }, 400);
    const r = mtDrawBall(wsRnd(env), cfg && cfg.medalPusher && cfg.medalPusher.boost), win = bet * r.mult; // 結果はここで決める（画面はこのとおりにボールを導く）
    w.m += win - bet; w.n += 1; w.at = nowMs; await kv.put(mk, JSON.stringify(w)); // 書くのは mt: を 1 回だけ
    return view({ mtower: { ...info(), bet, path: r.path, q: r.q, jr: r.jr, bz: r.bz, mult: r.mult, win } });
  }
  if (t === 'kuji') { // 4桁くじ（上の KUJI）
    //   { act: 'hi' } 読むだけ｜{ act: 'buy', d: 抽せんの日, nums: ['0123', …] }｜{ act: 'get', d } 当たった島コインを受け取る
    const K = kujiCfg(cfg && cfg.kuji), stf = !!(await readJ(kv, 'staff:' + v, null));
    if (!K.on && !stf) return res({ error: 'forbidden' }, 403);
    if (!(await kujiNum(env, '2000-01-01'))) return res({ error: 'くじの準備中です' }, 503);
    const hist = await kujiHist(kv, env, K, nowMs), last = kujiLast(nowMs, K.hour), next = kujiNext(last, K.from, K.to); // next が '' ＝ くじは終わり
    const uk = 'kj:' + v, u0 = await readJ(kv, uk, null), u = { d: {}, ...(u0 && typeof u0 === 'object' ? u0 : {}), ...(stf ? { s: 1 } : {}) };
    for (const d of Object.keys(u.d)) if (d < kujiAdd(last, -K.keep)) delete u.d[d]; // 受け取れるのは keep 日まで
    const keepU = () => kv.put(uk, JSON.stringify(u), { expirationTtl: (K.keep + 5) * 86400 });
    const mine = async () => { const out = []; for (const d of Object.keys(u.d).sort().reverse()) { if (d > last) continue; const n = await kujiNum(env, d), rk = u.d[d].t.map((x) => kujiRank(n, x)); out.push({ d, n, t: u.d[d].t, rk, sum: rk.reduce((a, r) => a + (r ? K.pay[r - 1] : 0), 0), g: u.d[d].g ? 1 : 0 }); } return out; };
    const kview = async (extra = {}) => view({ kuji: { ready: 1, price: K.price, max: K.max, hour: K.hour, pay: K.pay, now: nowMs, to: K.to, next: next ? { d: next, at: kujiAt(next, K.hour), mine: (u.d[next] || {}).t || [] } : null, hist: hist.filter((x) => !K.from || x.d >= K.from).slice(0, 10), mine: await mine(), ...extra } });
    if (body.act === 'hi') return kview();
    if (body.act === 'buy') {
      const nums = Array.isArray(body.nums) ? body.nums : [], have = (u.d[next] || {}).t || [];
      if (!nums.length || nums.length > K.max || !nums.every(kujiOk) || new Set(nums).size !== nums.length) return res({ error: 'bad op' }, 400);
      if (!next) return res({ error: 'くじは終わりました' }, 409);
      if (body.d !== next) return res({ error: '抽せんの時間をすぎました' }, 409); // 画面で見ていた回が終わった：別の回の分を買わせない
      if (nums.some((n) => have.includes(n))) return res({ error: 'その番号はもう買ってあります' }, 400);
      if (have.length + nums.length > K.max) return res({ error: 'limit' }, 429);
      if (!(await pay(K.price * nums.length, 'kuji'))) return res({ error: '島コインが足りない' }, 400);
      await save(); u.d[next] = { t: [...have, ...nums] };
      try { await keepU(); } catch (e) { day.gains.pop(); await save(); throw e; } // 番号を残せなかった時は、島コインをもどす
      return kview({ bought: nums });
    }
    if (body.act === 'get') {
      const m = (await mine()).find((x) => x.d === body.d);
      if (!m) return res({ error: 'bad op' }, 400);
      if (m.g || !m.sum) return kview({ got: 0 }); // もう受け取った・はずれ：書かない
      u.d[m.d].g = 1; await keepU(); // 先に「受け取った」を書く（同時に 2 回押しても 2 回もらえない）
      (day.gains = day.gains || []).push({ id: rid(), t: 'coin', n: m.sum, src: 'kuji', at: new Date(nowMs).toISOString() }); // 当たりは 1 日にもらえる上限（dayMax・coinIn）に入れない
      try { await save(); } catch (e) { delete u.d[m.d].g; await keepU(); throw e; }
      return kview({ got: m.sum });
    }
    return res({ error: 'bad op' }, 400);
  }
  if (t === 'slot') { // 島スロット（上の SLOT）
    const S = slotCfg(cfg && cfg.slot), stf = !!(await readJ(kv, 'staff:' + v, null)); // 管理者は上限なし
    if (!S.on && !stf) return res({ error: 'forbidden' }, 403);
    const mk = 'mt:' + v, d0 = String(dk).split(':')[1] || '', w0 = await readJ(kv, mk, null), w = { m: 0, d: d0, n: 0, at: 0, ...(w0 && typeof w0 === 'object' ? w0 : {}) };
    if (!Number.isInteger(w.m) || w.m < 0) w.m = 0;
    const s = { d: d0, n: 0, at: 0, bg: 0, bk: '', rp: 0, ru: 0, kr: 0, ...(w.s && typeof w.s === 'object' ? w.s : {}) };
    if (s.d !== d0) { s.d = d0; s.n = 0; } // 回した数はその日（JST）ごと。ボーナスの残り・リプレイはそのまま
    const info = () => ({ betMax: 3, perDay: S.perDay, left: stf ? NO_LIMIT_LEFT : Math.max(0, S.perDay - s.n), ...(stf ? { nolim: 1 } : {}), medals: w.m, buy: MT_BUY, bg: s.bg, bk: s.bk, rp: s.rp, ru: s.ru || 0, rushG: S.rush.games, pay: S.pay, games: S.games }); // kr（確変を引いたか）は返さない
    if (body.act === 'hi') return view({ slot: { ready: 1, ...info() } }); // 読むだけ（書かない）
    if (body.act === 'buy') { // 島コイン → メダル（塔と同じ）
      const n = body.n == null ? 1 : body.n;
      if (!Number.isInteger(n) || n < 1 || n > MT_BUY.max) return res({ error: 'bad op' }, 400);
      if (!(await pay(MT_BUY.coin * n, 'medal'))) return res({ error: '島コインが足りない' }, 400);
      await save(); w.m += MT_BUY.medal * n; await kv.put(mk, JSON.stringify(w));
      return view({ slot: { ...info(), bought: MT_BUY.medal * n } });
    }
    const bet = body.bet;
    if (!Number.isInteger(bet) || bet < 1 || bet > 3) return res({ error: 'bad op' }, 400);
    if (!stf && s.n >= S.perDay) return res({ error: 'limit' }, 429);
    if (s.at && nowMs - s.at < S.gapMs) return res({ error: 'fast' }, 429); // 連打
    if (!(s.rp > 0) && w.m < bet) return res({ error: 'メダルが足りない', slot: info() }, 400);
    const r = slotSpin(S, s, bet, wsRnd(env)); // 当たりはここで決める（画面の報告は使わない）
    w.m += r.win - r.cost; Object.assign(s, r.st); s.n += 1; s.at = nowMs; w.s = s; await kv.put(mk, JSON.stringify(w)); // 書くのは mt: を 1 回だけ
    return view({ slot: { ...info(), flag: r.flag, sub: r.sub, bet: r.bet, free: r.free, win: r.win, bt: r.bt } });
  }
  if (t === 'slot2') { // 島スロット 2 台目「秘境ハンター」（上の SLOT2）
    const S = slot2Cfg(cfg && cfg.slot2), stf = !!(await readJ(kv, 'staff:' + v, null)); // 管理者は上限なし
    if (!S.on && !stf) return res({ error: 'forbidden' }, 403);
    const mk = 'mt:' + v, d0 = String(dk).split(':')[1] || '', w0 = await readJ(kv, mk, null), w = { m: 0, d: d0, n: 0, at: 0, ...(w0 && typeof w0 === 'object' ? w0 : {}) };
    if (!Number.isInteger(w.m) || w.m < 0) w.m = 0;
    const o2 = w.s2 && typeof w.s2 === 'object' ? w.s2 : {}, obj = (x) => (x && typeof x === 'object' && !Array.isArray(x) ? x : {});
    const s = { d: d0, n: 0, at: 0, ...o2, st: { ...SL2_ST0, ...obj(o2.st) }, mat: { ...obj(o2.mat) }, zk: { ...obj(o2.zk) }, ti: Array.isArray(o2.ti) ? o2.ti.slice() : [], gear: slot2NormGear(o2.gear) };
    if (s.d !== d0) { s.d = d0; s.n = 0; } // 回した数はその日（JST）ごと。状態・素材・図鑑はそのまま
    // 二周目（まず管理者だけ）：古いセーブは lp・lz がない → 一周目。管理者でない人は周があっても一周目のまま
    s.lp = slot2NormLap(o2.lp); s.lz = { ...obj(o2.lz) }; const lp = stf ? s.lp : 0, SL = slot2LapCfg(S, lp);
    const lapDone = () => SLOT2_MON.every(([k]) => (lp > 0 ? s.lz : s.zk)[k] > 0);
    const info = () => ({ betMax: 3, perDay: S.perDay, left: stf ? NO_LIMIT_LEFT : Math.max(0, S.perDay - s.n), ...(stf ? { nolim: 1 } : {}), medals: w.m, buy: MT_BUY, st: s.st, mat: s.mat, zk: s.zk, ti: s.ti, gear: s.gear, fx: slot2GearFx(s.gear), ...(lp > 0 ? { lp, lz: s.lz } : {}), cfg: { pay: S.pay, dmg: S.dmg, rw: S.rw, hp: S.hp, life: S.life, chp: S.chp, cg: S.cg } });
    const put = () => { if (!s.lp) { delete s.lp; delete s.lz; } w.s2 = s; return kv.put(mk, JSON.stringify(w)); }; // 一周目の人のセーブの形は今までと同じ
    if (body.act === 'hi') return view({ slot2: { ready: 1, ...info() } }); // 読むだけ（書かない）
    if (body.act === 'buy') { // 島コイン → メダル（塔と同じ）
      const n = body.n == null ? 1 : body.n;
      if (!Number.isInteger(n) || n < 1 || n > MT_BUY.max) return res({ error: 'bad op' }, 400);
      if (!(await pay(MT_BUY.coin * n, 'medal'))) return res({ error: '島コインが足りない' }, 400);
      await save(); w.m += MT_BUY.medal * n; await kv.put(mk, JSON.stringify(w));
      return view({ slot2: { ...info(), bought: MT_BUY.medal * n } });
    }
    if (body.act === 'lap') { // 二周目へ（管理者だけ）：図鑑がそろったら次の周。装備・メダル・素材・図鑑はそのまま、その周の図鑑 lz だけ空に
      if (!stf) return res({ error: 'forbidden' }, 403);
      if (s.st.md === 'c' || s.st.md === 'r') return res({ error: '狩りの途中', slot2: info() }, 400);
      if (!(s.lp < SL2_LAP_MAX && lapDone())) return res({ error: 'まだ進めない', slot2: info() }, 400);
      s.lp += 1; s.lz = {}; await put();
      return view({ slot2: { ...info(), lp: s.lp, lz: s.lz } });
    }
    if (body.act === 'forge' || body.act === 'next') { // 装備：作る・強化する・次の編へ（この台の中だけ。狩りの途中は変えない）
      if (s.st.md === 'c' || s.st.md === 'r') return res({ error: '狩りの途中', slot2: info() }, 400);
      const G = s.gear;
      if (body.act === 'next') {
        if (!(G.s < (lp > 0 ? SL2_STAGE_TOP : SL2_STAGE_MAX) && G.w >= 3 && G.a >= 3 && G.c >= 3)) return res({ error: 'まだ進めない', slot2: info() }, 400); // 真章（星）は二周目から
        s.gear = { s: G.s + 1, w: -1, a: -1, c: -1 };
      } else {
        const k = body.slot; if (!['w', 'a', 'c'].includes(k)) return res({ error: 'bad op' }, 400);
        const cost = slot2GearCost(G.s, G[k]); if (!cost) return res({ error: 'もう最大', slot2: info() }, 400);
        if (!Object.entries(cost).every(([m, n]) => (s.mat[m] | 0) >= n)) return res({ error: '素材が足りない', slot2: info() }, 400);
        for (const [m, n] of Object.entries(cost)) s.mat[m] = (s.mat[m] | 0) - n;
        s.gear = { ...G, [k]: G[k] + 1 };
      }
      await put();
      return view({ slot2: info() });
    }
    const bet = body.bet, inHunt = s.st.md === 'c' || s.st.md === 'r';
    if (!inHunt && (!Number.isInteger(bet) || bet < 1 || bet > 3)) return res({ error: 'bad op' }, 400);
    if (!inHunt && !stf && s.n >= S.perDay) return res({ error: 'limit' }, 429); // 数えるのはふだんの回だけ（狩りの途中では止めない）
    if (s.at && nowMs - s.at < S.gapMs) return res({ error: 'fast' }, 429); // 連打
    if (!inHunt && !(s.st.rp > 0) && w.m < bet) return res({ error: 'メダルが足りない', slot2: info() }, 400);
    const r = slot2Spin(SL, s.st, inHunt ? 1 : bet, wsRnd(env), slot2GearFx(s.gear)); // 当たり・ダメージ・ドロップはここで決める（画面の報告は使わない）。二周目は相手が強い（SL）
    w.m += r.win - r.cost; s.st = r.st; if (!inHunt) s.n += 1; s.at = nowMs;
    if (r.ev.drop) for (const [k, n] of Object.entries(r.ev.drop)) s.mat[k] = (s.mat[k] | 0) + n;
    if (r.ev.kill) { s.zk[r.ev.kill] = (s.zk[r.ev.kill] | 0) + 1; if (!s.ti.includes('t_zukan') && SLOT2_MON.every(([k]) => s.zk[k] > 0)) { s.ti.push('t_zukan'); r.ev.zukan = 1; } } // 図鑑が全部そろったら称号
    if (r.ev.kill && lp > 0) { const was = lapDone(); s.lz[r.ev.kill] = (s.lz[r.ev.kill] | 0) + 1; if (!was && lapDone()) { r.ev.lapz = lp; if (!s.ti.includes('t_lap')) { s.ti.push('t_lap'); r.ev.lapti = 1; } } } // 二周目の図鑑がそろった
    await put(); // 書くのは mt: を 1 回だけ
    return view({ slot2: { ...info(), flag: r.flag, bet: r.bet, free: r.free, win: r.win, ev: r.ev } });
  }
  if (t === 'pkcup') { // ポーカーの大会（上の PKC）
    const P = pkcCfg(cfg && cfg.pokerCup);
    if (!P.on && !(await readJ(kv, 'staff:' + v, null))) return res({ error: 'forbidden' }, 403);
    const ck = 'pkc:' + v, d0 = String(dk).split(':')[1] || '', w0 = await readJ(kv, ck, null), w = { d: d0, n: 0, cur: null, last: null, ...(w0 && typeof w0 === 'object' ? w0 : {}) };
    if (w.d !== d0) { w.d = d0; w.n = 0; } // 参加の数はその日（JST）ごと
    const rules = () => ({ fee: P.fee, startChips: P.startChips, levelSec: P.levelSec, npc: P.npc, blinds: P.blinds, split: P.split, solo: P.solo, perDay: P.perDay, left: Math.max(0, P.perDay - w.n) });
    const live = () => w.cur && nowMs - w.cur.at <= P.maxMin * 60e3;
    const curOut = () => (live() ? { id: w.cur.id, at: w.cur.at, N: w.cur.N, now: nowMs } : null);
    const forfeit = () => { if (w.cur && !live()) { w.last = { id: w.cur.id, rank: w.cur.N, asked: 0, got: 0, N: w.cur.N, at: nowMs }; w.cur = null; return true; } return false; }; // 時間を過ぎて終えなかった大会は最下位（島コインなし）
    if (body.act === 'hi') return view({ pkcup: { ready: 1, ...rules(), cur: curOut(), last: w.last } }); // 読むだけ（書かない）
    if (body.act === 'join') {
      if (live()) return view({ pkcup: { ...rules(), cur: curOut(), again: 1 } }); // 途中で開き直した：同じ大会の続き（二重に払わない）
      forfeit();
      if (w.n >= P.perDay) return res({ error: 'limit' }, 429);
      if (!(await pay(P.fee, 'pkcup'))) return res({ error: '島コインが足りない' }, 400);
      await save(); // 島コインを引いてから、大会の記録を書く
      w.n += 1; w.cur = { id: rid(), at: nowMs, N: P.npc + 1, h: 1 }; await kv.put(ck, JSON.stringify(w));
      return view({ pkcup: { ...rules(), cur: curOut(), paid: P.fee } });
    }
    if (body.act === 'end') {
      if (!w.cur || typeof body.id !== 'string' || body.id !== w.cur.id) return res({ error: 'bad id' }, 400); // 知らない大会・もう終えた大会には払わない
      if (forfeit()) { await kv.put(ck, JSON.stringify(w)); return view({ pkcup: { ...rules(), last: w.last } }); }
      const rank = pkcRank(P, body.rank, w.cur.N, nowMs - w.cur.at), want = w.cur.h > 1 ? pkcPool(P, w.cur.h)[rank - 1] || 0 : pkcSolo(P, rank); // 人が 2 人以上の大会はまだない（h は人の数）
      const op = want > 0 ? dayCoin(day, want, 'pkcup', nowMs, { ...cfg, coin: { ...C, dayMax: Infinity } }) : null; // 参加料から出す分なので 1 日の上限に数えない
      if (op) await save();
      w.last = { id: w.cur.id, rank, asked: Number.isInteger(body.rank) ? body.rank : 0, got: op ? op.n : 0, N: w.cur.N, at: nowMs }; w.cur = null; await kv.put(ck, JSON.stringify(w));
      return view({ pkcup: { ...rules(), last: w.last } });
    }
    return res({ error: 'bad op' }, 400);
  }
  return res({ error: 'bad op' }, 400);
}
// ---------- 村人のお世話（ためし・管理者だけ。決まりは js/workshop.js の CARE_DEF・config.care。画面は js/care.js） ----------
//   GET  /play/care … { care（今の値）, wants, night, coin, have: { 物: 数 }, shop: [{ item, name, price, full }], medicine, onsen, missions: { daily, weekly }, room }
//   POST /play/care … { t: 'buy', item, n } スーパーで買う（島コイン → 持ち物）| { t: 'eat', item } 食べさせる | { t: 'medicine' } お薬 | { t: 'onsen' } 温泉
//                     | { t: 'sleep' } 寝かせる | { t: 'wake' } 起こす | { t: 'claim', id } ミッションの島コインを受け取る
//   書くのは、その日の記録（pd:<日付>:<村人>）を 1 回だけ（島コイン・買った物・食べた物・ようす care・ミッションの数をいっしょに）。
//   時間で変わるようすは書かずに、読む時に前の値（いちばん新しい pd の care）から計算する
export const CARE_BACK = 7; // 前のようすをさがす日数（pd は 8 日で消える）
// 値段の表（cpx:<区切り>）：区切り（6 時間）ごとに、その区切りで最初に来た人の時に 1 回だけ作って書く（1 日 4 回）。あとは読むだけ。
//   売れた数（csold:<区切り>）は買った時・温泉に入った時に足す（1 回 1 書き込み）。値段は受け口が決めるので、画面からごまかせない
const CARE_PX_TTL = 3 * 86400, CARE_PX_BACK = 8;
async function carePrices(kv, cfg, nowMs) {
  const n = carePxBlock(cfg, nowMs), have = await readJ(kv, 'cpx:' + n, null);
  if (have) return have;
  // いちばん新しい表をさがして（だれも来なかった区切りは、売れた数 0 で進める）
  let prev = null, from = n - CARE_PX_BACK;
  for (let i = n - 1; i >= n - CARE_PX_BACK; i--) { const t = await readJ(kv, 'cpx:' + i, null); if (t) { prev = t; from = i; break; } }
  let t = prev;
  for (let i = prev ? from + 1 : n; i <= n; i++) t = carePriceNext(cfg, i, await readJ(kv, 'csold:' + (i - 1), {}), t);
  await kv.put('cpx:' + n, JSON.stringify(t), { expirationTtl: CARE_PX_TTL });
  return t;
}
async function careSold(kv, cfg, nowMs, item, n) {
  const k = 'csold:' + carePxBlock(cfg, nowMs), m = await readJ(kv, k, {});
  m[item] = (m[item] || 0) + n;
  await kv.put(k, JSON.stringify(m), { expirationTtl: CARE_PX_TTL });
}
async function careApi(request, body, { kv, env, v, cfg, nowMs, day, dk, res }) {
  const K = careCfg(cfg);
  if (!K.on && !(await readJ(kv, 'staff:' + v, null))) return res({ error: 'forbidden' }, 403);
  if (!coinCfg(cfg).on) return res({ error: '島コインはまだ準備中です' }, 403);
  const past = [];
  for (let i = 1; i <= CARE_BACK; i++) past.push(await readJ(kv, `pd:${jstDate(nowMs - i * 86400e3)}:${v}`, null));
  const sinceMon = (new Date(nowMs + 9 * 3600e3).getUTCDay() + 6) % 7;
  const prev = day.care || (past.find((d) => d && d.care) || {}).care || null;
  const P = await wsPending(kv, env, v, nowMs);
  const simNow = () => simulate(cfg, P.L0, P.gains, [...P.ops, ...(day.gains || []).filter((g) => g && !P.ops.some((o) => o.id === g.id))]).L;
  const PX = await carePrices(kv, cfg, nowMs), px = (k) => carePriceOf(cfg, PX, k);
  const pxOut = (k) => { const q = px(k); return { price: q.price, base: q.base, y: q.y, dir: q.dir, hist: q.hist }; };
  const counts = (L) => { const o = {}; for (const s of L.inv || []) if (s && s.item && (careFood(cfg, s.item) || s.item === K.medicine.item)) o[s.item] = (o[s.item] || 0) + (s.n || 0); return o; };
  const view = (extra = {}) => {
    const s = careNow(cfg, day.care || prev, nowMs), L = simNow();
    return res({ care: careOut(s), wants: careWants(cfg, s, nowMs), night: careNight(cfg, nowMs) ? 1 : 0, coin: mkHave(L, null, MK_COIN), have: counts(L), room: coinRoom(cfg, day),
      shop: Object.entries(K.foods).map(([item, f]) => ({ item, name: wsName(cfg, item), full: f.full, ...pxOut(item) })), medicine: { item: K.medicine.item, name: wsName(cfg, K.medicine.item), ...pxOut(K.medicine.item) }, onsen: pxOut('onsen'),
      pxNext: (carePxBlock(cfg, nowMs) + 1) * K.move.hours * 3600e3 - 9 * 3600e3,
      missions: careMissions(cfg, day, [day, ...past.slice(0, sinceMon)]), ...extra });
  };
  if (request.method === 'GET') return view();
  const t = body && body.t, at = new Date(nowMs).toISOString();
  const L = simNow(), coin = mkHave(L, null, MK_COIN);
  let s = careNow(cfg, prev, nowMs);
  const doCare = (act) => { const r = careDo(cfg, s, act, nowMs); if (r.ok) s = r.s; return r; };
  const bump = (k) => { day[k] = (day[k] || 0) + 1; };
  if (t === 'buy') {
    const item = String(body.item || ''), n = body.n == null ? 1 : body.n, isMed = item === K.medicine.item, f = careFood(cfg, item);
    if ((!f && !isMed) || !wsItem(cfg, item) || !Number.isInteger(n) || n < 1 || n > K.buyMax) return res({ error: 'bad item' }, 400);
    const cost = px(item).price * n; // 値段は受け口の表から（画面の値段は使わない）
    if (coin < cost) return res({ error: '島コインが足りない' }, 400);
    if (body.price != null && body.price !== px(item).price) return res({ error: '値段が変わりました', price: px(item).price }, 409); // 画面で見た値段と違う時は買わない（区切りをまたいだ時）
    const tryL = { ...L, inv: (L.inv || []).map((x) => (x ? { ...x } : null)) }, r = applyOp(cfg, tryL, { t: 'gain', items: [[item, n]] });
    if (!r.ok || Object.keys(r.toStore || {}).length) return res({ error: '持ち物がいっぱい' }, 400);
    dayCoin(day, -cost, 'super', nowMs, cfg);
    (day.gains = day.gains || []).push({ id: rid(), t: 'gain', items: [[item, n]], src: 'super', at });
    bump('cBuy');
    await careSold(kv, cfg, nowMs, item, n);
  } else if (t === 'eat' || t === 'medicine') {
    const item = t === 'medicine' ? K.medicine.item : String(body.item || '');
    if (t === 'eat' && !careFood(cfg, item)) return res({ error: 'bad item' }, 400);
    if (countOf(L.inv, item) < 1) return res({ error: `${wsName(cfg, item)}を持っていない` }, 400);
    const r = doCare(t === 'eat' ? { t: 'eat', item } : { t: 'medicine' });
    if (!r.ok) return res({ error: r.why }, 400);
    (day.gains = day.gains || []).push({ id: rid(), t: 'eat', item, at });
    bump(t === 'eat' ? 'cE' : 'cMed');
  } else if (t === 'onsen') {
    const op = px('onsen').price;
    if (coin < op) return res({ error: '島コインが足りない' }, 400);
    const r = doCare({ t: 'onsen' });
    if (!r.ok) return res({ error: r.why }, 400);
    dayCoin(day, -op, 'onsen', nowMs, cfg);
    bump('cB');
    await careSold(kv, cfg, nowMs, 'onsen', 1);
  } else if (t === 'sleep' || t === 'wake') {
    const r = doCare({ t });
    if (!r.ok) return res({ error: r.why }, 400);
    if (t === 'sleep' && careEarly(cfg, nowMs)) day.cS = 1; // 早寝（その日 1 回）
  } else if (t === 'claim') {
    const id = String(body.id || ''), M = careMissions(cfg, day, [day, ...past.slice(0, sinceMon)]), m = [...M.daily, ...M.weekly].find((x) => x.id === id);
    if (!m) return res({ error: 'bad op' }, 400);
    if (m.done) return view(); // もう受け取った（書かない）
    if (m.have < m.n) return res({ error: 'まだ届いていない' }, 400);
    if (coinRoom(cfg, day) <= 0) return res({ error: 'きょうの島コインはおしまい（あしたまた受け取れます）' }, 429);
    const op = dayCoin(day, m.coin, 'care', nowMs, cfg);
    (day.cmc = day.cmc || []).push(id);
    day.care = careOut(s); await kv.put(dk, JSON.stringify(day), { expirationTtl: DAY_TTL });
    return view({ claimed: { id, coin: op ? op.n : 0 } });
  } else return res({ error: 'bad op' }, 400);
  day.care = careOut(s);
  await kv.put(dk, JSON.stringify(day), { expirationTtl: DAY_TTL });
  return view({ did: t });
}
// 前の形（wk に積む）。遊びからは使わない
async function wsGain(kv, date, v, items, src, nowMs, stones = []) {
  const k = `wk:${date}:${v}`, m = await readJ(kv, k, { ops: [] });
  const op = { id: rid(), t: 'gain', items, src, at: new Date(nowMs).toISOString() };
  if (stones.length) op.stones = stones;
  (m.ops = m.ops || []).push(op);
  await kv.put(k, JSON.stringify(m), { expirationTtl: DAY_TTL });
}
// 防具をつける・石をはめる・外すは 1 日の回数に数えない（ただし 1 日 WS_FREE_MAX 回まで）
const WS_FREE = ['wear', 'socket', 'unsocket'], WS_FREE_MAX = 80;
// 戦いの石（POST /shop/battle・管理者だけ）：1 日 perDay 回まで・gapMs あけて。src ごとに石の数（n）・いちばん下の色（min）・戦いのユニークの見こみ（uq）
//   照合：勝った・minMs〜maxMs の戦い・敵の体力の合計 minHp〜maxHp・与えたダメージは体力の 0.9〜8 倍・1 秒あたり maxDps まで
const DG_SHARD = { givePerDay: 200, giveAll: 60, stonePerDay: 5, cost: 10, uq: 0.02 }; // ストーンのかけら：1 日に冒険から入れられる数（管理者 givePerDay・村人 giveAll。こえた分は入れずに端末に残る）・作れるストーンの数・1 つに使うかけら・ユニークの割合
const BATTLE_DROP = { perDay: 12, gapMs: 20000, minMs: 15000, maxMs: 3600000, minHp: 100, maxHp: 2000000, maxDps: 20000,
  src: { stage: { n: 1, min: 0, uq: 0.03 }, boss: { n: 1, min: 1, uq: 0.06 }, raid: { n: 2, min: 1, uq: 0.08 }, dungeon: { n: 1, min: 0, uq: 0.05 } } };
const wsAsked = (m) => { const seen = new Set(); return (m.ops || []).filter((o) => o && o.t !== 'gain' && !WS_FREE.includes(o.t) && !MK_OPS.includes(o.t) && (!o.b || (!seen.has(o.b) && seen.add(o.b)))).length; }; // まとめて保存（o.b が同じ）は 1 回と数える // トレードは別に数える（8.5)） // きょう頼んだ数（もらった物は数えない）
const wsFree = (m) => (m.ops || []).filter((o) => o && WS_FREE.includes(o.t)).length;
// 今の防具の合計（くらしのモッドを遊びに効かせる）。読めなければ何もつけていない時と同じ
async function wsStats(kv, env, v, nowMs, cfg) {
  try { const P = await wsPending(kv, env, v, nowMs); return gearStats(cfg, simulate(cfg, P.L0, P.gains, P.ops).L.kit); } catch (e) { return gearStats(cfg, null); }
}
// 今の持ち物（道具のレベル L.tools を見る時）。読めなければ空
async function wsLife(kv, env, v, nowMs, cfg) {
  try { const P = await wsPending(kv, env, v, nowMs); return simulate(cfg, P.L0, P.gains, P.ops).L; } catch (e) { return {}; }
}
// レア狙いの釣りの魚：同じ村人・同じ日・同じ回なら何度聞いても同じ（秘密の文字と混ぜるので、画面からは選べない）。書き込みなしで先に見せられる
async function rareRnd(env, v, date, n) {
  const h = await sha256Hex(`${env.META_APP_SECRET || env.IG_APP_SECRET || 'town'}|rare|${v}|${date}|${n}`);
  let a = parseInt(h.slice(0, 8), 16) >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const wsStone = (cfg, st, src, rnd) => (rnd() < (gearCfg(cfg).drop[src] || 0) * gearBoost(st, 'u_find') ? rollStone(cfg, rnd, rid()) : null);
async function shopApi(path, request, body, { kv, v, date, cfg, nowMs, res, env }) {
  if (path === '/shop/dgshard' && body && body.do === 'forge' && request.method === 'POST') { // 冒険の装備の強化（管理者だけ）：必ずできる。今の画面はここを呼ばない。前の画面が残っている人のためだけ（読むのは staff: の 1 回・書かない）
    if (!(await readJ(kv, 'staff:' + v, null))) return res({ error: 'forbidden' }, 403);
    const id = String(body.id || ''), lv = body.lv;
    if (!/^(boss|b50|b75|b100)_[whcl]$/.test(id) || !(lv === 1 || lv === 2)) return res({ error: 'cannot', why: '形がちがう' }, 400);
    return res({ ok: true, great: false, pity: 0 });
  }
  const W = wsCfg(cfg), k = `wk:${date}:${v}`;
  const P = await wsPending(kv, env, v, nowMs), sim = simulate(cfg, P.L0, P.gains, P.ops);
  const today = await readJ(kv, k, { ops: [] });
  today.ops = today.ops || [];
  const view = () => ({ inv: sim.L.inv, slots: sim.L.inv.length, kit: sim.L.kit || null, tools: sim.L.tools || {}, coin: mkHave(sim.L, null, MK_COIN), ops: P.ops.map((op, i) => ({ ...op, ok: sim.results[i].ok, why: sim.results[i].why || null })), gains: P.gains, left: Math.max(0, W.perDay - wsAsked(today)), perDay: W.perDay });
  if (path === '/shop/state' && request.method === 'GET') return res(view());
  if (request.method !== 'POST') return res({ error: 'method' }, 405);
  let op;
  if (path === '/shop/do') {
    // 1 つの頼みを受け口の形にする（画面が送った穴の数・モッドは使わない）。できない時は Response を返す
    const mk = (body) => {
      let op;
      const t = body.t;
      if (t === 'send' || t === 'sell') op = { t, items: (Array.isArray(body.items) ? body.items : []).slice(0, 12).map((x) => (Array.isArray(x) ? [String(x[0]).slice(0, 40), x[1]] : ['', 0])) }; // sell：直売所（野菜畑）で野菜を島コインに
      else if (t === 'craft') op = { t, recipe: String(body.recipe || '').slice(0, 40) };
      else if (t === 'tlv') op = { t, tool: String(body.tool || '').slice(0, 12), ...(Number.isInteger(body.lv) ? { lv: body.lv } : {}) }; // 道具のレベル（テスト）：島コインと素材は applyOp が確かめる
      else if (t === 'trade') {
        op = { t, trade: String(body.trade || '').slice(0, 40), times: body.times == null ? 1 : body.times };
        // 「どれでも」で出す物（{ 物: 数 }）。正しいかは applyOp が確かめる
        if (body.pick && typeof body.pick === 'object' && !Array.isArray(body.pick)) op.pick = Object.fromEntries(Object.entries(body.pick).slice(0, 30).map(([k, m]) => [String(k).slice(0, 40), m]));
      }
      else if (GEAR_OPS.includes(t)) { // 防具とストーン：穴の数・新しいモッドはここで決める（画面が送った物は使わない）
        const s40 = (x) => String(x == null ? '' : x).slice(0, 40);
        if (t === 'armor') op = { t, part: s40(body.part), mat: s40(body.mat), holes: rollHoles(cfg, wsRnd(env)), aid: rid() };
        else if (t === 'wear' || t === 'scrap') op = { t, armor: s40(body.armor) };
        else if (t === 'socket') op = { t, armor: s40(body.armor), hole: body.hole, stone: s40(body.stone) };
        else if (t === 'unsocket') op = { t, armor: s40(body.armor), hole: body.hole };
        else if (t === 'crush') op = { t, stone: s40(body.stone) };
        else {
          const lock = body.lock ? s40(body.lock) : null, F = gearOf(sim.L), s = [...F.stones, ...F.armor.flatMap((a) => a.st.filter(Boolean))].find((x) => x.id === String(body.stone));
          if (!s) return res({ error: 'cannot', why: 'ないストーン' }, 400);
          op = { t, stone: s.id, mods: rerollMods(cfg, s, lock, wsRnd(env)) };
          if (lock) op.lock = lock;
        }
      } else return res({ error: 'bad op' }, 400);
      return op;
    };
    if (body.t === 'batch') { // ためた変更をまとめて 1 回で：ぜんぶできる時だけ積む（1 つでもだめなら何もしない）。回数は 1 回分
      const list = Array.isArray(body.ops) ? body.ops.slice(0, 12) : [];
      if (!list.length || list.some((x) => !x || typeof x !== 'object' || x.t === 'batch')) return res({ error: 'bad op' }, 400);
      const ops = [];
      for (const x of list) { const o = mk(x); if (o instanceof Response) return o; ops.push(o); }
      const nFree = ops.filter((o) => WS_FREE.includes(o.t)).length, asked = ops.some((o) => !WS_FREE.includes(o.t) && !MK_OPS.includes(o.t));
      if ((asked && wsAsked(today) >= W.perDay) || (nFree && wsFree(today) + nFree > WS_FREE_MAX)) return res({ error: 'limit', left: 0 }, 429);
      const L = { ...sim.L, inv: sim.L.inv.map((s) => (s ? { ...s } : null)) }, rs = [];
      for (const o of ops) { const r = applyOp(cfg, L, o, null); if (!r.ok) return res({ error: 'cannot', why: r.why }, 400); rs.push(r); }
      const bid = rid(), at = new Date(nowMs).toISOString();
      ops.forEach((o, i) => { o.id = rid(); o.at = at; o.b = bid; today.ops.push(o); P.ops.push(o); sim.results.push({ id: o.id, ...rs[i] }); });
      await kv.put(k, JSON.stringify(today), { expirationTtl: DAY_TTL });
      sim.L = L;
      return res({ op: ops[ops.length - 1], text: rs.map((r) => r.text).filter(Boolean).join('・'), ...view() });
    }
    op = mk(body); if (op instanceof Response) return op;
  } else if (path === '/box/open') {
    const rnd = wsRnd(env), stt = gearStats(cfg, sim.L.kit);
    let g = rollBox(cfg, rnd);
    if (stt.sum.u_gold && rnd() < gearBoost(stt, 'u_gold') - 1) g = bumpBox(cfg, g, rnd); // 黄金の手
    op = { t: 'open', got: [g.item, g.n], tier: g.tier };
    const stone = wsStone(cfg, stt, 'box', rnd);
    if (stone) op.stone = stone;
  } else if (path === '/shop/battle') { // 役職・レイド・ダンジョンの戦いで手に入れたストーン（ためし・管理者だけ）。石は受け口が決める（画面が送った石は使わない）
    if (!(await readJ(kv, 'staff:' + v, null))) return res({ error: 'forbidden' }, 403);
    const B = BATTLE_DROP, src = String(body.src || ''), R = B.src[src], ms = body.ms, hp = body.hp, dealt = body.dealt;
    if (!R) return res({ error: 'bad src' }, 400);
    // 戦いの結果の簡単な照合：勝った・かかった時間・敵の体力の合計・与えたダメージの合計がありえる形か
    if (body.won !== true || ![ms, hp, dealt].every(Number.isInteger) || ms < B.minMs || ms > B.maxMs || hp < B.minHp || hp > B.maxHp || dealt < hp * 0.9 || dealt > hp * 8 || dealt / (ms / 1000) > B.maxDps) return res({ error: 'cannot', why: '戦いの結果が合わない' }, 400);
    const done = today.ops.filter((o) => o && o.src === 'battle'), last = done.length ? Date.parse(done[done.length - 1].at) || 0 : 0;
    if (done.length >= B.perDay) return res({ error: 'limit', left: 0 }, 429); // 1 日の上限（記録の数もこれで止まる）
    if (nowMs - last < B.gapMs) return res({ error: 'cannot', why: '少し待ってね' }, 429);
    const rnd = wsRnd(env);
    op = { t: 'gain', items: [], stones: Array.from({ length: R.n }, () => rollBattleStone(cfg, rnd, rid(), R.min, R.uq)), src: 'battle', from: src };
  } else if (path === '/shop/dgshard') { // ストーンのかけら：冒険で出たかけらを持ち物のかけらへ入れる（give。みんなには config.adventure.on）／ここから管理者だけ 持ち物のかけら 10 個でストーン 1 つ（stone）。1 日の上限で止める
    const stf = !!(await readJ(kv, 'staff:' + v, null)); if (!stf && !(body.do === 'give' && advOpen(cfg))) return res({ error: 'forbidden' }, 403);
    const D = DG_SHARD, gmax = stf ? D.givePerDay : D.giveAll, done = today.ops.filter((o) => o && o.src === 'dg'), given = done.reduce((s, o) => s + (o.shards || 0), 0), made = done.filter((o) => o.stones && o.stones.length).length;
    if (body.do === 'give') { const n = Math.min(body.n, gmax - given); if (!Number.isInteger(body.n) || body.n < 1) return res({ error: 'cannot', why: '数がちがう' }, 400); if (n < 1) return res({ error: 'limit', why: 'きょうはここまで（0:00 で戻ります）', left: 0 }, 429); op = { t: 'gain', items: [], shards: n, src: 'dg' }; }
    else if (body.do === 'stone') { if (made >= D.stonePerDay) return res({ error: 'limit', why: 'きょうはここまで（0:00 で戻ります）', left: 0 }, 429); op = { t: 'gain', items: [], stones: [rollBattleStone(cfg, wsRnd(env), rid(), 0, D.uq)], spend: D.cost, src: 'dg' }; }
    else return res({ error: 'bad op' }, 400);
  } else return res({ error: 'not found' }, 404);
  if (op.src !== 'battle' && op.src !== 'dg' && (WS_FREE.includes(op.t) ? wsFree(today) >= WS_FREE_MAX : wsAsked(today) >= W.perDay)) return res({ error: 'limit', left: 0 }, 429);
  const L = { ...sim.L, inv: sim.L.inv.map((s) => (s ? { ...s } : null)) };
  const r = applyOp(cfg, L, op, null);
  if (!r.ok) return res({ error: 'cannot', why: r.why }, 400);
  op.id = rid(); op.at = new Date(nowMs).toISOString();
  today.ops.push(op);
  await kv.put(k, JSON.stringify(today), { expirationTtl: DAY_TTL });
  sim.L = L; P.ops.push(op); sim.results.push({ id: op.id, ...r });
  const out = { op, text: r.text, ...view() };
  if (op.t === 'open') { const rnd = wsRnd(env); out.stop = 37; out.strip = boxStrip(cfg, rnd, { item: op.got[0], n: op.got[1], tier: op.tier }, 44, out.stop); out.offset = Math.round((0.18 + rnd() * 0.64) * 1000) / 1000; }
  return res(out);
}
// ---------- 8.5) トレード（play.html の「トレード」。決まりは「工房の決まり」の中の「トレード」。毎日の更新の側は tools/market.js） ----------
//   POST /play/trade … { do: 'post', give: [[物, 数]], want: [[物, 数]], to?: 村人 } 出す（give はこの時から島があずかる）
//                     | { do: 'take', pid } 受ける（募集のほしい物をあずける。次の朝、押した時刻が早い 1 人だけ入れかわる）
//                     | { do: 'cancel', pid } 取り下げ（次の朝に返る）
//   掲示板は data/market.json（毎日の更新が書く）。村人は data/villagers.json、町の日は data/state.json（60 秒おぼえておく）
//   KV の書き込みは 1 回の頼みで 1 回（工房と同じ wk:<日付>:<村人> に積む）。1 件のトレードで出す・受ける（・取り下げ）の 2〜3 回
async function tradeApi(body, { kv, env, v, date, cfg, nowMs, res }) {
  const k = `wk:${date}:${v}`;
  const [mk, vs, st] = [await siteFile(env, 'market', nowMs), await siteFile(env, 'villagers', nowMs), await siteFile(env, 'state', nowMs)];
  const list = Array.isArray(vs) ? vs : [], me = list.find((x) => x && x.key === v) || null;
  const P = await wsPending(kv, env, v, nowMs), sim = simulate(cfg, P.L0, P.gains, P.ops);
  const today = await readJ(kv, k, { ops: [] });
  today.ops = today.ops || [];
  const L2 = (l) => (Array.isArray(l) ? l.slice(0, 6).map((e) => (Array.isArray(e) ? [String(e[0]).slice(0, 40), e[1]] : ['', 0])) : null);
  let op;
  if (body.do === 'post') { op = { t: 'mpost', pid: rid(), give: L2(body.give), want: L2(body.want) }; if (body.ex) op.ex = 1; else if (body.to != null && body.to !== '') op.to = String(body.to).slice(0, 40); }
  else if (body.do === 'take' || body.do === 'cancel') op = { t: body.do === 'take' ? 'mtake' : 'mcancel', pid: String(body.pid || '').slice(0, 40) };
  else return res({ error: 'bad op' }, 400);
  const board = (mk && Array.isArray(mk.posts) ? mk.posts : []), day = (st && st.day) || 0;
  if (op.t !== 'mpost' && board.some((x) => x && x.id === op.pid && x.ex)) op.ex = 1; // マーケット（取引所）の募集への頼みは、掲示板と別に数える
  const exOk = !!exCfg(cfg).on || (op.ex ? !!(await readJ(kv, 'staff:' + v, null)) : false); // マーケットはまだ管理者だけ（config.market.ex.on でみんなに）
  const bad = mkAskBad(cfg, op, { v, me, day, board, pend: P.ops, todayOps: today.ops, exOk, isVillager: (x) => list.some((y) => y && y.key === x && !y.gone && y.joinedDay <= day) });
  if (bad) return res({ error: 'cannot', why: bad }, /まで$/.test(bad) ? 429 : 400);
  if (op.t === 'mtake') op.pay = board.find((x) => x.id === op.pid).want;
  const L = { ...sim.L, inv: sim.L.inv.map((s) => (s ? { ...s } : null)) };
  const r = applyOp(cfg, L, op, null);
  if (!r.ok) return res({ error: 'cannot', why: r.why }, 400);
  op.id = rid(); op.at = new Date(nowMs).toISOString();
  today.ops.push(op);
  await kv.put(k, JSON.stringify(today), { expirationTtl: DAY_TTL });
  return res({ op, text: r.text, inv: L.inv, slots: L.inv.length });
}
async function pullShop(kv, dates, out, each) {
  out.shop = {};
  for (const d of dates) {
    out.shop[d] = {};
    await each(`wk:${d}:`, async (k) => { out.shop[d][k.slice(4 + d.length)] = (await readJ(kv, k, { ops: [] })).ops || []; });
    for (const [v, day] of Object.entries((out.days && out.days[d]) || {})) { // pd の gains（もらった物）も shop の ops に合わせる（days には残さない）
      if (!day || !Array.isArray(day.gains)) continue;
      if (day.gains.length) out.shop[d][v] = [...(out.shop[d][v] || []), ...day.gains].sort(opOrder);
      delete day.gains;
    }
  }
}

// ---------- テニスの対戦（12/13 からログインした村人みんな。js/tennis/net.js） ----------
// フレンドコード（5 字。0・O・1・I は使わない）か、ランダムで 2 人をつなぐ。試合は WebRTC（端末どうしを直接）で、受け口は「つなぐまでの合図」だけ。
//   WebSocket・Durable Objects は使わず、POST と D1（表 play）だけ。1 試合の呼び出しは数回（試合中は中継の資格の出し直しだけ）
//   POST /tennis/make  { mode: 'friend' | 'random', look, seat } … ログインした村人。部屋を作る（random は待っている部屋があれば、書かずにそこへ入る）→ { code, side, tok, ice, turn }
//   POST /tennis/join  { code, look, seat }              … ログインした村人。コードの部屋に入る（書かない。席は offer を置いた時に取る）→ { code, side: 1, tok, gv, peerLook, ice, turn }
//   POST /tennis/sync  { code, side, tok, gv, sdp, look, seat, wait, until } … sdp を置き（ゲストは offer＝席を取る・ホストは answer）、相手の sdp を受け取る。wait（ミリ秒・最大 25 秒）があれば相手の sdp が来るまで待つ（1 秒ごとに見る）
//     → { now, peer: { look, sdp, bye } }。待っている間は何も書かない（生きているかは、この長く待つ呼び出しが続いていることで分かる）
//   POST /tennis/ice   { code, side, tok, gv }             … 中継（TURN）の資格の出し直し（試合中 8 分ごと。資格の期限は 10 分）。書かない
//   POST /tennis/leave { code, side, tok, gv }             … 抜ける・キャンセル（相手に伝わる）。大会の試合が始まった後なら、抜けた方の負け（ページを閉じた時は sendBeacon）
//   POST /tennis/lost  { code, side, tok, gv }             … 大会の試合で相手と切れた。相手から cutMs 何も来なければ相手の負け（もう一度呼ぶと決める）。両方が言ったら数えない
// キー：tn:<code>（部屋 1 つに 1 行。offer・answer・見た目・抜けた印もここ。1 時間で消える）・tnq（ランダムで待っている部屋。3 分）
//   tnst（スタミナ。全員で 1 行：{ d: 日付, n: きょう始まった試合の数, u: { 村人: [残り, 最後に数えた時刻] } }。つながって試合が始まった時に 1 回だけ書く。
//         回復（6 時間で 1・最大 5）は読む時に計算して、回復のためには書かない。満タンに戻った人は次に書く時に消す。島コインで増やす口はない。r＝{ 部屋: 試合が始まった時刻 }（早勝ちボーナスの試合時間に使う。20 分で消す））
//   tnturn（TURN の今月の送り出し量。5 分に 1 回まで読む）・tnturn:off（950 GB で TURN キーを消した印。消えない）
//   印（tok）は部屋の秘密（key）から作る（sha256。ゲストは村人も入れる）。ゲストの分は書かずに渡せる
// 1 試合の書き込み：make 1（部屋）＋ offer 1 ＋ answer 1 ＋ start 1（きょうの数。つながって試合が始まった時）＝ 4（ランダムは＋1）。呼び出し：make・join・offer（待つ）・ホストの待つ sync・answer・start ＝ 約 6
//   POST /tennis/start { code, side: 0, tok } … つながって試合が始まった（ホストから）。POST /tennis/lobby … いま待っている部屋の数（読むだけ・30 秒置く）
// 1 人はスタミナ制（TN_ST：最大 5・6 時間ごとに 1 回復＝1 日に最大 4 回復。コンピューター戦は数えない）。1 日の試合の数は、書き込みの残りと呼び出しの割り当てから決まる（tnRoomLimit）
// ランキング（Elo 風）：tnrank（全員で 1 行：{ u: { 村人: [点, 試合, 勝ち] }, pd: { 日付: { 'a|b': その日の同じ 2 人の数えた試合 } }, done: [数えた部屋] }）
//   試合が終わったら、ホストが結果を送る → 受け口は書かずに「受け取りの印（rc）」だけ返す → ホストは試合の線でゲストへ → ゲストが自分の見た結果＋印を送る。
//   2 人の結果が合った時だけ、2 人分の点を 1 回で書く（1 試合の書き込みは start と合わせて 2 回）。同じ 2 人は 1 日 TN_RANK.pairPerDay 試合まで点が動く（連戦で稼げない）
//   上位 3 人の見返し：その試合で 3 位以内なら、その人の記録を tnrp:<村人>:<0..3> に預ける（1 人 1 試合・上書き。4 位以下になったら消す）。見られるのは管理者（staff）だけ
//   POST /tennis/result { code, side, tok, gv, w, g, p, rc } … w・g・p はホストから見た向き。POST /tennis/rank … 順位（ログインした人。1 分覚える）
//   POST /tennis/rpup { code, side, tok, gv, z } … 上位 3 人の記録を預ける。POST /tennis/rp { v } … 預けた記録（管理者だけ）
export const TENNIS = { ttl: 3600, qTtl: 180, chars: '23456789ABCDEFGHJKLMNPQRSTUVWXYZ', len: 5, waitMax: 25e3, waitStep: 1000, sigMax: 32000, proto: 2, perPerson: 5, makePerHour: 20, lobbyCache: 30e3, writesPerRoom: 5, callsPerRoom: 10, callShare: 20000, writeReserve: 20000 };
// 中継（Cloudflare Realtime TURN）の上限：資格は 10 分・今月の送り出しが 900 GB で新しい資格を出さない・950 GB で TURN キーを消す（もう作らない）
//   送り出し量は Cloudflare の GraphQL（callsTurnUsageAdaptiveGroups の sum.egressBytes）から。請求の区切りが分からないので、直近 31 日分を多めに数える
//   secret：TURN_KEY_ID・TURN_KEY_API_TOKEN（資格を出す）・CF_API_TOKEN（Account Analytics Read と Realtime/Calls の編集）・CF_ACCOUNT_ID。どれかが無い・集計が読めない時は中継を出さない
export const TN_ST = { max: 5, everyMs: 6 * 3600e3 };
// 今のスタミナ（読む時に計算・書かない）。e＝[残り, 最後に数えた時刻]。ずれ・いじり対策：時刻はすべて受け口の時計。未来の時刻は今として扱う（回復しない側）
export function tnStamina(e, nowMs) {
  let s = Array.isArray(e) ? Math.floor(Number(e[0])) : TN_ST.max, t = Array.isArray(e) ? Number(e[1]) : nowMs;
  if (!Number.isFinite(s)) s = TN_ST.max;
  s = Math.max(0, Math.min(TN_ST.max, s));
  if (!Number.isFinite(t) || t > nowMs) t = nowMs;
  if (s >= TN_ST.max) return { s, t: nowMs, next: 0 };
  const k = Math.floor((nowMs - t) / TN_ST.everyMs), s2 = Math.min(TN_ST.max, s + k);
  if (s2 >= TN_ST.max) return { s: s2, t: nowMs, next: 0 };
  const t2 = t + k * TN_ST.everyMs;
  return { s: s2, t: t2, next: t2 + TN_ST.everyMs - nowMs };
}
const tnStRow = (x, nowMs) => { const d = jstDate(nowMs), o = x && typeof x === 'object' ? x : {}; return { d, n: o.d === d ? Number(o.n) || 0 : 0, u: o.u && typeof o.u === 'object' && !Array.isArray(o.u) ? o.u : {}, r: o.r && typeof o.r === 'object' && !Array.isArray(o.r) ? o.r : {} }; };
export const TN_TURN = { credTtl: 600, refreshMs: 480e3, stopGB: 900, killGB: 950, readEvery: 300e3, msg: '今月は中継が混んでいます' };
// きょう始められる試合の数：書き込みは島の分（writeReserve）を残した残りから・呼び出しは 1 日 10 万回のうちテニスの割り当て（callShare）から
export const tnRoomLimit = (writes, made) => Math.max(0, Math.min(Math.floor(TENNIS.callShare / TENNIS.callsPerRoom), made + Math.floor((PLAY_WRITE_MAX_D1 - TENNIS.writeReserve - writes) / TENNIS.writesPerRoom)));
export const TN_RANK = { fastMax: 0.5, matchMs: 480e3, start: 1000, k: 32, pairPerDay: 3, keepDone: 80, cache: 60e3, top: 10, rpKeep: 3, rpMax: 1200e3, rpChunk: 400e3, rpParts: 3 };
// 早勝ちボーナス：勝った人の上がり分 up に、8 分のうち早く終わるほど足す（最大 up の 50%）。durMs は受け口の時計（試合開始〜結果）。分からない時は 0
export function tnFast(up, durMs) { if (!(up > 0) || !Number.isFinite(durMs) || durMs <= 0) return 0; const f = Math.max(0, Math.min(1, 1 - durMs / TN_RANK.matchMs)); return Math.min(Math.round(up * TN_RANK.fastMax), Math.round(up * TN_RANK.fastMax * f)); }
export function tnElo(ra, rb, sa, k = TN_RANK.k) { return Math.round(k * (sa - 1 / (1 + Math.pow(10, (rb - ra) / 400)))); }
const tnRankRow = (x) => { const o = x && typeof x === 'object' ? x : {}; return { u: o.u && typeof o.u === 'object' && !Array.isArray(o.u) ? o.u : {}, pd: o.pd && typeof o.pd === 'object' ? o.pd : {}, done: Array.isArray(o.done) ? o.done : [] }; };
const tnOrder = (rk) => Object.entries(rk.u).sort((a, b) => (b[1][0] - a[1][0]) || (b[1][2] - a[1][2]) || (a[0] < b[0] ? -1 : 1)).map(([v]) => v);
const tnHash = async (s) => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)))].slice(0, 16).map((x) => x.toString(16).padStart(2, '0')).join('');
// 名前は受け口が持つ村人の表から（本人が送った名前は使わない）。管理者は admin
const tnNames = async (env, nowMs) => { const vs = await siteFile(env, 'villagers', nowMs).catch(() => null), m = {}; for (const x of Array.isArray(vs) ? vs : []) if (x && x.key && !x.hidden) m[x.key] = String(x.display || x.name || '').slice(0, 12); return (v) => (v === '_winter0203' ? 'admin' : m[v] || 'むらびと'); };
// 結果のつじつま：ゲーム 0〜3・ポイント 0〜20。勝ちは 3 ゲーム取った方か、時間切れの時に多い方
const tnScoreOk = (w, g, p) => (w === 0 || w === 1) && [g, p].every((a) => Array.isArray(a) && a.length === 2 && a.every((n) => Number.isInteger(n) && n >= 0)) && g.every((n) => n <= 3) && p.every((n) => n <= 20) && (g[w] === 3 ? g[1 - w] < 3 : g[1 - w] < 3 && ((g[w] - g[1 - w]) || (p[w] - p[1 - w])) > 0);
let tnRankMem = null;
// ---------- テニス大会（土日のポイント制。12/17。config の tnLeague） ----------
//   プレイヤーどうしの「だれかと（ランダム）」の試合だけ数える（コンピューター・フレンドコードは数えない）。
//   数えるのは /tennis/result で 2 人の結果が合った時（ゲストの送信）だけ。片方だけの報告・自分どうし・始まっていない部屋（start なし）・短すぎる試合は数えない。
//   同じ 2 人は 1 日 pairPerDay 試合まで（別のアカウントで稼ぐのを止める）。点は D1 の tn_lg（合計）・tn_lg_m（数えた試合）。KV は使わない
//   on が false の間は管理者（staff）がいる試合だけ、別の記録（s = 'test'）に数える。test.always なら時間外でも試せる
//   開催中（土日の from〜to）は、スタミナを使わない（何回でも対戦できる）
//   途中で抜けた試合（12/19）：抜けた人の負け（byeLose）・残った人の不戦勝（byeWin。番狂わせの +upset なし）。合計は 0 より下にしない。記録は tn_lg_m.ff（抜けた側 0/1）
//     抜けた＝/tennis/leave（キャンセル・ページを閉じた sendBeacon）・つながりが切れたまま戻らない（残った方の /tennis/lost から cutMs、抜けた方から何も来ない）。両方が切れたと言ったら数えない
export const TN_LG_DEF = { on: false, no: 1, days: [], from: '10:00', to: '22:00', win: 5, lose: 2, upset: 2, upsetGap: 100, byeWin: 2, byeLose: -2, cutMs: 60e3, pairPerDay: 3, minSec: 60, top: 10, winners: {}, test: { always: true } };
export const tnLgCfg = (cfg) => { const c = (cfg && cfg.tnLeague) || {}; return { ...TN_LG_DEF, ...c, test: { ...TN_LG_DEF.test, ...(c.test || {}) } }; };
// 開いているか（日本時間）。phase：before（始まる前）・open・between（土曜の夜〜日曜の朝）・end（終わった）・none（日にちなし）
export function tnLgWin(C, nowMs) {
  const d = jstDate(nowMs), hm = new Date(nowMs + 9 * 3600e3).toISOString().slice(11, 16), days = (Array.isArray(C.days) ? C.days : []).filter((x) => typeof x === 'string').slice().sort();
  const open = days.includes(d) && hm >= C.from && hm < C.to;
  if (!days.length) return { open: false, phase: 'none', d };
  const first = days[0], last = days[days.length - 1];
  const phase = open ? 'open' : d > last || (d === last && hm >= C.to) ? 'end' : d < first || (d === first && hm < C.from) ? 'before' : 'between';
  return { open, phase, d };
}
// 1 試合のポイント：勝ち win（レートが upsetGap 以上高い相手に勝つと +upset）・負け lose
export const tnLgPts = (C, win, myRate, oppRate) => (win ? C.win + (oppRate - myRate >= C.upsetGap ? C.upset : 0) : C.lose);
// その人がスタミナなしで対戦できるか（開催中。on でない間は管理者だけ）
const tnLgFree = (C, w, staff) => (C.on ? w.open : staff && (w.open || !!C.test.always));
// 村人ごとに「スタミナなしで対戦できるか」（config に tnLeague が無ければ、だれも false）
async function tnLgFreeOf(env, kv, nowMs, who) {
  const cfg = await siteConfig(env, nowMs).catch(() => null);
  if (!cfg || !cfg.tnLeague) return who.map(() => false);
  const C = tnLgCfg(cfg), W = tnLgWin(C, nowMs), out = [];
  for (const x of who) out.push(tnLgFree(C, W, !C.on && !!(await readJ(kv, 'staff:' + x, null))));
  return out;
}
let tnLgOk = false, tnLgMem = null;
export function _resetTnLeague() { tnLgOk = false; tnLgMem = null; }
async function tnLgTables(db) {
  if (tnLgOk) return;
  await db.prepare('CREATE TABLE IF NOT EXISTS tn_lg (s TEXT, no INTEGER, v TEXT, p INTEGER, n INTEGER, w INTEGER, at INTEGER, PRIMARY KEY (s, no, v)) WITHOUT ROWID').run();
  await db.prepare('CREATE TABLE IF NOT EXISTS tn_lg_m (s TEXT, no INTEGER, code TEXT, d TEXT, pk TEXT, id TEXT, h TEXT, g TEXT, ph INTEGER, pg INTEGER, at INTEGER, PRIMARY KEY (s, no, code)) WITHOUT ROWID').run();
  await db.prepare('CREATE INDEX IF NOT EXISTS tn_lg_m_pair ON tn_lg_m (s, no, d, pk)').run();
  try { await db.prepare('ALTER TABLE tn_lg_m ADD COLUMN ff INTEGER').run(); } catch (e) { /* もう列がある（途中で抜けた側。ふつうの試合は null） */ }
  tnLgOk = true;
}
// 大会の記録の場所（'main'・'test'）か、数えない時は { why }。数えるのはランダムの試合だけ
async function tnLgScope(env, kv, nowMs, room) {
  const cfg = await siteConfig(env, nowMs).catch(() => null); if (!cfg || !cfg.tnLeague) return null; // 大会の設定がない（今までどおり）
  const C = tnLgCfg(cfg), W = tnLgWin(C, nowMs), H = room.host, Gv = room.g && room.g.v;
  if (!env.PLAY_DB) return { why: 'db' };
  let s = null;
  if (C.on) { if (W.open) s = 'main'; } else if ((W.open || C.test.always) && ((await readJ(kv, 'staff:' + H, null)) || (await readJ(kv, 'staff:' + Gv, null)))) s = 'test';
  if (!s) return { why: 'closed' };
  if (room.kind !== 'random') return { why: 'friend' }; // フレンドコードの試合は数えない（相手を選べるので）
  return { s, C, W };
}
// 試合の結果が合った時に呼ぶ。数えたら { p: [ホストの点, ゲストの点] }、数えない時は { why }
//   ff（0/1）：その側が途中で抜けた（不戦勝。短い試合も数える・点は byeWin / byeLose）
async function tnLgCount(env, kv, nowMs, { code, room, w, eh, eg, ff = null }) {
  const sc = await tnLgScope(env, kv, nowMs, room); if (!sc || !sc.s) return sc;
  const { s, C, W } = sc, db = env.PLAY_DB, H = room.host, Gv = room.g.v;
  const t0 = Number((await readJ(kv, 'tnst', null))?.r?.[code]);
  if (!(t0 > 0)) return { why: 'nostart' }; // 受け口が「始まった」を見ていない試合
  const dur = nowMs - t0; if ((ff == null && dur < C.minSec * 1000) || dur > 20 * 60e3) return { why: 'time' }; // 短すぎる・長すぎる試合（途中で抜けたのは短くても数える）
  await tnLgTables(db);
  const pk = [H, Gv].sort().join('|'), id = tnTok();
  const ph = ff == null ? tnLgPts(C, w === 0, eh, eg) : ff === 0 ? C.byeLose : C.byeWin, pg = ff == null ? tnLgPts(C, w === 1, eg, eh) : ff === 1 ? C.byeLose : C.byeWin;
  const up = (v, p, won) => db.prepare('INSERT INTO tn_lg (s, no, v, p, n, w, at) SELECT ?1, ?2, ?3, MAX(0, ?4), 1, ?5, ?6 WHERE EXISTS (SELECT 1 FROM tn_lg_m WHERE s = ?1 AND no = ?2 AND code = ?7 AND id = ?8) ON CONFLICT (s, no, v) DO UPDATE SET p = MAX(0, p + ?4), n = n + 1, w = w + excluded.w, at = excluded.at').bind(s, C.no, v, p, won ? 1 : 0, nowMs, code, id); // 合計は 0 より下にしない
  await db.batch([
    db.prepare('INSERT INTO tn_lg_m (s, no, code, d, pk, id, h, g, ph, pg, at, ff) SELECT ?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?13 WHERE (SELECT COUNT(*) FROM tn_lg_m WHERE s = ?1 AND no = ?2 AND d = ?4 AND pk = ?5) < ?12 ON CONFLICT DO NOTHING').bind(s, C.no, code, W.d, pk, id, H, Gv, ph, pg, nowMs, C.pairPerDay, ff),
    up(H, ph, w === 0), up(Gv, pg, w === 1),
  ]);
  const got = await db.prepare('SELECT id FROM tn_lg_m WHERE s = ?1 AND no = ?2 AND code = ?3').bind(s, C.no, code).first();
  if (!got || got.id !== id) return { why: got ? 'dup' : 'pair' }; // 同じ試合の 2 回目・同じ 2 人の 1 日の上限
  if (typeof kv.n === 'number') kv.n += 3;
  tnLgMem = null;
  return { p: [ph, pg], s };
}
// 大会の試合を途中で抜けた（loser＝0/1）：受け口が決める。数えたら room.ff に印（同じ試合の 2 回目・あとから届いた結果は数えない）。room は呼んだ側が書く
async function tnForfeit(env, kv, nowMs, code, room, loser) {
  if (room.ff || !room.o || !room.a || !room.g || !room.g.v || room.host === room.g.v) return null; // もう決まった・つながる前・自分どうし
  if (tnRankRow(await readJ(kv, 'tnrank', null)).done.includes(code)) return null; // ふつうに結果が出た試合
  const lg = await tnLgCount(env, kv, nowMs, { code, room, w: 1 - loser, eh: 0, eg: 0, ff: loser }).catch(() => null);
  if (!lg || !lg.p) return null;
  room.ff = { l: loser, p: lg.p, at: nowMs };
  return room.ff;
}
const TN_STUN = [{ urls: ['stun:stun.cloudflare.com:3478', 'stun:stun.l.google.com:19302'] }];
let tnU = { at: -1e15, gb: null };
export function _resetTurnUsage() { tnU = { at: -1e15, gb: null }; }
// 今月（直近 31 日）の TURN の送り出し量（GB）。読めなければ null。読むのは 5 分に 1 回まで（メモリと D1 の tnturn に置く）
async function tnUsage(env, kv, nowMs) {
  if (nowMs - tnU.at < TN_TURN.readEvery) return tnU.gb;
  const saved = await readJ(kv, 'tnturn', null);
  if (saved && typeof saved.at === 'number' && nowMs - saved.at < TN_TURN.readEvery) { tnU = { at: saved.at, gb: typeof saved.gb === 'number' ? saved.gb : null }; return tnU.gb; }
  if (!env.CF_API_TOKEN || !env.CF_ACCOUNT_ID) return null;
  let gb = null;
  try {
    const day = (ms) => new Date(ms).toISOString().slice(0, 10);
    const query = 'query($a: String!, $f: Date!, $t: Date!) { viewer { accounts(filter: { accountTag: $a }) { callsTurnUsageAdaptiveGroups(limit: 10000, filter: { date_geq: $f, date_leq: $t }) { sum { egressBytes } } } } }';
    const r = await fetch('https://api.cloudflare.com/client/v4/graphql', { method: 'POST', headers: { Authorization: 'Bearer ' + env.CF_API_TOKEN, 'Content-Type': 'application/json' }, body: JSON.stringify({ query, variables: { a: env.CF_ACCOUNT_ID, f: day(nowMs - 31 * 86400e3), t: day(nowMs + 86400e3) } }) });
    const j = r.ok ? await r.json() : null;
    const acc = j && !(Array.isArray(j.errors) && j.errors.length) && j.data && j.data.viewer && Array.isArray(j.data.viewer.accounts) ? j.data.viewer.accounts[0] : null;
    const rows = acc && acc.callsTurnUsageAdaptiveGroups;
    if (Array.isArray(rows)) gb = rows.reduce((s, x) => s + (Number(x && x.sum && x.sum.egressBytes) || 0), 0) / 1e9; // 1e9 で割る（GiB より多めに数える）
  } catch (e) { gb = null; }
  tnU = { at: nowMs, gb };
  try { await kv.put('tnturn', JSON.stringify(tnU), { expirationTtl: 3600 }); } catch (e) { /* 書けなくても、メモリには置いた */ }
  return gb;
}
// 950 GB：TURN キーそのものを消す（先に印を書くので、消すのに失敗しても資格は出さない。失敗したら 5 分あけて消し直す）
async function tnKill(env, kv, nowMs) {
  let deleted = false;
  try {
    if (env.CF_API_TOKEN && env.CF_ACCOUNT_ID && env.TURN_KEY_ID) {
      await kv.put('tnturn:off', JSON.stringify({ at: nowMs, deleted: false }));
      const r = await fetch(`https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(env.CF_ACCOUNT_ID)}/calls/turn_keys/${encodeURIComponent(env.TURN_KEY_ID)}`, { method: 'DELETE', headers: { Authorization: 'Bearer ' + env.CF_API_TOKEN } });
      deleted = r.ok || r.status === 404;
    }
  } catch (e) { deleted = false; }
  await kv.put('tnturn:off', JSON.stringify({ at: nowMs, deleted }));
}
// ICE：STUN と、上限の内なら TURN の短い期限（10 分）の資格。鍵の値は返事・ログに出さない
async function tnIce(env, kv, nowMs) {
  const stun = (msg) => ({ ice: TN_STUN, turn: false, ...(msg ? { turnMsg: msg } : {}) });
  if (!env.TURN_KEY_ID || !env.TURN_KEY_API_TOKEN) return stun();
  const off = await readJ(kv, 'tnturn:off', null);
  if (off) { if (!off.deleted && nowMs - (off.at || 0) >= TN_TURN.readEvery) await tnKill(env, kv, nowMs); return stun(TN_TURN.msg); }
  const gb = await tnUsage(env, kv, nowMs);
  if (gb == null) return stun(); // 集計が読めない・secret が無い：中継は出さない（安全側）
  if (gb >= TN_TURN.killGB) { await tnKill(env, kv, nowMs); return stun(TN_TURN.msg); }
  if (gb >= TN_TURN.stopGB) return stun(TN_TURN.msg);
  try {
    const r = await fetch(`https://rtc.live.cloudflare.com/v1/turn/keys/${encodeURIComponent(env.TURN_KEY_ID)}/credentials/generate-ice-servers`, { method: 'POST', headers: { Authorization: 'Bearer ' + env.TURN_KEY_API_TOKEN, 'Content-Type': 'application/json' }, body: JSON.stringify({ ttl: TN_TURN.credTtl }) });
    if (!r.ok) return stun();
    const j = await r.json();
    const ice = (Array.isArray(j && j.iceServers) ? j.iceServers : [j && j.iceServers]).filter((x) => x && x.urls).map((x) => ({ ...x, urls: (Array.isArray(x.urls) ? x.urls : [x.urls]).filter((u) => typeof u === 'string' && (/^stun:/.test(u) ? !/:53(\?|$)/.test(u) : /^turn:[^?]*:3478\?transport=udp$/.test(u) || /^turns:[^?]*:443\?transport=tcp$/.test(u))) })).filter((x) => x.urls.length); // 中継は UDP 3478 と TLS 443 の 2 つだけ（候補が増えると合図が大きく・集めるのが遅くなる。53 番は使わない）
    const turn = ice.some((x) => x.urls.some((u) => /^turns?:/.test(u)));
    return ice.length ? { ice, turn, ...(turn ? { refreshMs: TN_TURN.refreshMs } : {}) } : stun();
  } catch (e) { return stun(); }
}
const tnOkCode = (c) => typeof c === 'string' && c.length === TENNIS.len && [...c].every((ch) => TENNIS.chars.includes(ch));
const tnRand = (n) => { const r = new Uint8Array(n); crypto.getRandomValues(r); return r; };
const tnCode = () => [...tnRand(TENNIS.len)].map((x) => TENNIS.chars[x % TENNIS.chars.length]).join(''); // 256 は 32 で割り切れるので片寄らない
const tnTok = () => [...tnRand(16)].map((x) => x.toString(16).padStart(2, '0')).join('');
const tnSide = async (room, side, gv = '') => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(room.key + ':' + side + (side === 1 ? ':' + gv : ''))))].slice(0, 16).map((x) => x.toString(16).padStart(2, '0')).join('');
const tnSeat = (s) => (typeof s === 'string' ? s.replace(/[^0-9a-z]/gi, '').slice(0, 24) : '');
const tnLook = (l) => { if (!l || typeof l !== 'object') return null; const s = JSON.stringify(l); return s.length <= 400 ? JSON.parse(s) : null; };
// 4 位以下になった人の預けた記録を消す（読んでから。無ければ書かない）
async function tnRpDrop(kv, v) { const m = await readJ(kv, `tnrp:${v}:0`, null); if (!m) return; for (let i = 0; i < Math.min(TN_RANK.rpParts, Number(m.n) || 1); i++) await kv.delete(`tnrp:${v}:${i}`); }
// 部屋（tn:<code>）をまとめて読む（D1 を 1 回。書かない）。待っている部屋：だれも入っていない・抜けていない・ホストがまだ待っている長さの内
let tnLobby = { at: 0, n: 0 };
const tnStarted = new Set();
export function _resetTennisMem() { tnLobby = { at: 0, n: 0 }; tnStarted.clear(); tnRankMem = null; }
async function tnRooms(env, nowMs) {
  if (!env.PLAY_DB) return [];
  const r = await env.PLAY_DB.prepare('SELECT k, v, exp FROM play WHERE k >= ?1 AND k < ?2').bind('tn:', 'tn;').all();
  return ((r && r.results) || []).filter((x) => /^tn:[A-Z0-9]{5}$/.test(x.k) && x.v != null && (x.exp == null || x.exp > nowMs)).map((x) => { try { return JSON.parse(x.v); } catch (e) { return null; } }).filter((x) => x && x.key);
}
const tnWaiting = (r, nowMs) => !r.g && !r.bye && nowMs - (r.at || 0) < (r.kind === 'random' ? TENNIS.qTtl * 1000 : 600e3);
export async function tennisApi(request, env, nowMs = Date.now()) {
  const res = (o, s = 200) => cors(env, jsonRes(o, s));
  if (request.method !== 'POST') return res({ error: 'method' }, 405);
  if (storeMode(env) === 'kv') return res({ error: 'off' }, 503); // KV には書かない（1 日 1000 回の枠を守る）
  let body = {};
  try { body = (await request.json()) || {}; } catch (e) { return res({ error: 'bad json' }, 400); }
  const store = await storeOf(env, nowMs);
  const writes = await playWrites(store, nowMs);
  if (writes >= PLAY_WRITE_MAX_D1) return res(BUSY, 429);
  const kv = countingKv(store);
  try { return await tennisCore(new URL(request.url).pathname, body, request, env, kv, nowMs, res, writes); } finally { await addPlayWrites(store, kv.n, nowMs); }
}
async function tennisCore(path, body, request, env, kv, nowMs, res, writes = 0) {
  const rk = (c) => 'tn:' + c, ttl = { expirationTtl: TENNIS.ttl };
  if (path === '/tennis/sync' || path === '/tennis/leave' || path === '/tennis/lost' || path === '/tennis/ice' || path === '/tennis/start' || path === '/tennis/result' || path === '/tennis/rpup') {
    const { code, side, tok } = body;
    if (path !== '/tennis/leave' && body.proto !== TENNIS.proto) return res({ error: 'reload' }, 409); // 画面が古い（前の合図の形）：待ち続けないよう、すぐ断る
    if (!tnOkCode(code) || (side !== 0 && side !== 1) || typeof tok !== 'string') return res({ error: 'bad' }, 400);
    const gv = side === 1 && typeof body.gv === 'string' ? body.gv.slice(0, 64) : '';
    let room = await readJ(kv, rk(code), null);
    if (!room || !room.key || tok !== (await tnSide(room, side, gv))) return res({ error: 'gone' }, 410);
    if (path === '/tennis/leave') { // 同じ人の 2 回目は書かない。30 分残す（作る→やめるの連打も makePerHour で数える）
      if ((room.bye || 0) & (1 << side)) return res({ ok: true });
      room.bye = (room.bye || 0) | (1 << side);
      const ff = (room.bye & (1 << (1 - side))) || (room.cut && room.cut[side]) ? null : await tnForfeit(env, kv, nowMs, code, room, side); // 大会の試合が始まった後に抜けた：抜けた方の負け（相手が先に抜けた・自分が「相手と切れた」と言った後は数えない）
      await kv.put(rk(code), JSON.stringify(room), { expirationTtl: 1800 });
      return res({ ok: true, ...(ff ? { ff: { lose: true, p: ff.p[side] } } : {}) });
    }
    if (path === '/tennis/lost') { // 相手と切れた（大会の試合だけ画面から呼ぶ）。相手から cutMs 何も来なければ相手の負け。両方が言ったら数えない（回線の問題）
      const me = 1 << side, peer = 1 << (1 - side);
      if (room.ff) return res({ ok: true, ff: { win: room.ff.l !== side, p: room.ff.p[side] } });
      if ((room.bye || 0) & (me | peer) || room.kind !== 'random' || !room.g || !room.o || !room.a) return res({ ok: true, end: true }); // 相手は抜けた（数えなかった）・自分が抜けた・大会でない
      const cut = room.cut && typeof room.cut === 'object' ? room.cut : {};
      if (cut[1 - side]) { if (!cut[side]) { room.cut = { ...cut, [side]: nowMs }; await kv.put(rk(code), JSON.stringify(room), { expirationTtl: 1800 }); } return res({ ok: true, end: true, both: true }); } // 両方が言った：印を残して、どちらからもう一度呼ばれても決めない
      if (!cut[side]) { room.cut = { ...cut, [side]: nowMs }; await kv.put(rk(code), JSON.stringify(room), { expirationTtl: 1800 }); return res({ ok: true, wait: tnLgCfg((await siteConfig(env, nowMs).catch(() => null)) || {}).cutMs }); }
      const left = tnLgCfg((await siteConfig(env, nowMs).catch(() => null)) || {}).cutMs - (nowMs - Number(cut[side]));
      if (left > 0) return res({ ok: true, wait: left });
      const ff = await tnForfeit(env, kv, nowMs, code, room, 1 - side);
      if (!ff) return res({ ok: true, end: true });
      await kv.put(rk(code), JSON.stringify(room), { expirationTtl: 1800 });
      return res({ ok: true, ff: { win: true, p: ff.p[side] } });
    }
    if (path === '/tennis/ice') return res({ ...(await tnIce(env, kv, nowMs)) });
    if (path === '/tennis/result') { // 試合の結果（ホスト → 印だけ。ゲスト → 2 人の結果が合えば点を書く）
      if (!room.o || !room.a || !room.g || !room.g.v) return res({ error: 'bad' }, 400);
      if (room.ff) return res({ ok: true, rated: false, why: 'ff' }); // 途中で抜けた試合として、もう決まった
      if (nowMs - room.at < 60e3) return res({ error: 'short' }, 400); // 部屋を作って 1 分たたない結果は数えない
      const w = body.w, g = body.g, p = body.p;
      if (!tnScoreOk(w, g, p)) return res({ error: 'bad score' }, 400);
      const rc = await tnHash(room.key + ':res:' + w + ':' + g.join('-') + ':' + p.join('-'));
      if (side === 0) return res({ rc }); // ホスト：書かない
      if (body.rc !== rc) return res({ error: 'mismatch' }, 409); // ホストの結果とゲストの結果が合わない（どちらかがいじった・ずれた）→ 点は動かさない
      const H = room.host, Gv = room.g.v;
      if (H === Gv) return res({ ok: true, rated: false, why: 'self' }); // 同じ人どうし（管理者の 2 つのタブ）は点にしない
      const rk = tnRankRow(await readJ(kv, 'tnrank', null));
      if (rk.done.includes(code)) return res({ ok: true, rated: false, why: 'dup' });
      const d = jstDate(nowMs), pk = [H, Gv].sort().join('|'); if (!rk.pd[d]) rk.pd = { [d]: {} }; // 前の日の分は消す
      const pn = Number(rk.pd[d][pk]) || 0, before = tnOrder(rk).slice(0, TN_RANK.rpKeep);
      rk.done.push(code); if (rk.done.length > TN_RANK.keepDone) rk.done.splice(0, rk.done.length - TN_RANK.keepDone);
      const ent = (v) => { const e = rk.u[v] || [TN_RANK.start, 0, 0]; return [Number(e[0]) || TN_RANK.start, Number(e[1]) || 0, Number(e[2]) || 0]; };
      const eh = ent(H), eg = ent(Gv);
      let dh = 0;
      if (pn < TN_RANK.pairPerDay) { rk.pd[d][pk] = pn + 1; dh = tnElo(eh[0], eg[0], w === 0 ? 1 : 0); } // 同じ 2 人は 1 日 3 試合まで点が動く
      let fb = 0; // 早勝ち：3 ゲーム取って決まった時だけ（時間切れはなし）。試合時間は受け口が見た「始まった時刻〜今」
      if (dh && g[w] === 3) { const t0 = Number((await readJ(kv, 'tnst', null))?.r?.[code]); fb = t0 > 0 ? tnFast(Math.abs(dh), nowMs - t0) : 0; }
      rk.u[H] = [eh[0] + dh + (w === 0 ? fb : 0), eh[1] + 1, eh[2] + (w === 0 ? 1 : 0)]; rk.u[Gv] = [eg[0] - dh + (w === 1 ? fb : 0), eg[1] + 1, eg[2] + (w === 1 ? 1 : 0)]; // 負けた側は今のまま
      const after = tnOrder(rk).slice(0, TN_RANK.rpKeep);
      await kv.put('tnrank', JSON.stringify(rk)); // 2 人分を 1 回で
      for (const v of before) if (!after.includes(v)) await tnRpDrop(kv, v); // 4 位以下になった人の預けた記録は消す
      tnRankMem = null;
      const lg = await tnLgCount(env, kv, nowMs, { code, room, w, eh: eh[0], eg: eg[0] }).catch(() => null); // テニス大会のポイント（開催中・ランダムの試合だけ）
      return res({ ok: true, rated: pn < TN_RANK.pairPerDay, d: dh, b: fb, up: [after.includes(H), after.includes(Gv)], ...(lg && lg.p ? { lg: lg.p } : {}) });
    }
    if (path === '/tennis/rpup') { // 上位 3 人の記録を預ける（結果を数えた部屋・いま 3 位以内の人だけ。1 人 1 試合・上書き）
      const v = side === 0 ? room.host : room.g && room.g.v;
      const z = typeof body.z === 'string' ? body.z : '';
      if (!v || !z || z.length > TN_RANK.rpMax || !/^[A-Za-z0-9+/=]+$/.test(z)) return res({ error: 'bad' }, 400);
      const rk = tnRankRow(await readJ(kv, 'tnrank', null));
      if (!rk.done.includes(code) || !tnOrder(rk).slice(0, TN_RANK.rpKeep).includes(v)) return res({ error: 'not top' }, 403);
      const ms = JSON.stringify(body.meta && typeof body.meta === 'object' ? body.meta : null), meta = ms.length <= 2000 ? JSON.parse(ms) : null;
      const n = Math.ceil(z.length / TN_RANK.rpChunk); if (n > TN_RANK.rpParts) return res({ error: 'big' }, 413);
      const old = await readJ(kv, `tnrp:${v}:0`, null);
      for (let i = 0; i < n; i++) await kv.put(`tnrp:${v}:${i}`, JSON.stringify(i ? { z: z.slice(i * TN_RANK.rpChunk, (i + 1) * TN_RANK.rpChunk) } : { at: nowMs, n, meta, z: z.slice(0, TN_RANK.rpChunk) })); // D1 の 1 行は 2 MB まで。余裕をみて 40 万字ずつに分ける
      for (let i = n; old && i < (Number(old.n) || 1); i++) await kv.delete(`tnrp:${v}:${i}`);
      tnRankMem = null;
      return res({ ok: true, parts: n });
    }
    if (path === '/tennis/start') { // つながって試合が始まった（ホストから 1 回）：2 人のスタミナを 1 ずつ減らす。書くのはこの 1 回だけ（同じ部屋は 1 回まで）
      if (side !== 0 || !room.o || !room.a || !room.g) return res({ error: 'bad' }, 400);
      if (tnStarted.has(code)) return res({ ok: true });
      const st = tnStRow(await readJ(kv, 'tnst', null), nowMs), who = [...new Set([room.host, room.g.v].filter(Boolean))], cur = who.map((w) => tnStamina(st.u[w], nowMs));
      const free = await tnLgFreeOf(env, kv, nowMs, who); // テニス大会の開催中はスタミナを使わない
      if (cur.some((c, i) => c.s < 1 && !free[i])) return res({ error: 'daily' }, 429); // 部屋をいくつも同時に作って、残り 1 で何試合も始めるのを止める（始める時にもう一度見る）
      tnStarted.add(code); if (tnStarted.size > 500) tnStarted.clear();
      for (const [w, e] of Object.entries(st.u)) if (!who.includes(w) && tnStamina(e, nowMs).s >= TN_ST.max) delete st.u[w]; // 満タンに戻った人は消す（行を小さく）
      for (const [k, t] of Object.entries(st.r)) if (!(nowMs - Number(t) < 20 * 60e3)) delete st.r[k];
      st.r[code] = nowMs; // 試合が始まった時刻（受け口の時計。早勝ちボーナスの試合時間はここから数える。同じ 1 回の書き込みに入れる）
      st.n++; who.forEach((w, i) => { if (free[i]) return; const c = cur[i]; st.u[w] = [c.s - 1, c.s >= TN_ST.max ? nowMs : c.t]; }); // 満タンから減った時は、そこから 6 時間を数える（大会中の人は減らさない）
      await kv.put('tnst', JSON.stringify(st), { expirationTtl: 2 * 86400 }); // 2 日だれも遊ばなければ消える（全員満タン）
      const sc = room.host !== room.g.v ? await tnLgScope(env, kv, nowMs, room).catch(() => null) : null; // 大会の試合か（画面が「抜けると −2」を確かめる・切れた時に /tennis/lost を呼ぶ）
      return res({ ok: true, ...(sc && sc.s ? { lg: { win: sc.C.byeWin, lose: sc.C.byeLose } } : {}) });
    } // 試合中の資格の出し直し（書かない。tnturn は 5 分に 1 回まで）
    if (typeof body.sdp === 'string' && body.sdp.length > TENNIS.sigMax) return res({ error: 'big' }, 413); // 大きすぎる合図は黙って捨てずに断る（捨てると相手が待ち続ける）
    const sdp = typeof body.sdp === 'string' && body.sdp.length <= TENNIS.sigMax ? body.sdp : null;
    if (side === 1) { // ゲスト：offer を置いた人が席を取る（join では書かない）
      const seat = tnSeat(body.seat);
      if (room.g && room.g.seat !== seat) return res({ error: 'full' }, 409);
      if (sdp && !room.o) {
        room.o = sdp; room.g = { seat, look: tnLook(body.look), v: gv }; await kv.put(rk(code), JSON.stringify(room), ttl);
      }
    } else if (sdp && !room.a) { room.a = sdp; await kv.put(rk(code), JSON.stringify(room), ttl); } // ホスト：answer
    const NM = await tnNames(env, nowMs), withNm = (look, who) => (who ? { ...(look || {}), nm: NM(who) } : look || null); // 相手の名前（受け口が島の名前から付ける。画面から送られた名前は使わない）
    const peerOf = (r) => (side === 0 ? { look: withNm(r.g && r.g.look, r.g && r.g.v), sdp: r.o || null, bye: !!((r.bye || 0) & 2) } : { look: withNm(r.h && r.h.look, r.host), sdp: r.a || null, bye: !!((r.bye || 0) & 1) });
    // 待つ（つなぐ間だけ）：相手の sdp が無ければ、来るか相手が抜けるまで 1 秒ごとに見る（読むだけ・書かない）
    const wait = Math.min(TENNIS.waitMax, Math.max(0, Number(body.wait) || 0));
    const done = body.until === 'bye' ? (p) => p.bye : (p) => p.sdp || p.bye; // until: 'bye' … 合図のあと、相手がキャンセルしたかだけを待つ
    let pr = peerOf(room);
    for (let waited = 0; wait > 0 && !done(pr) && waited + TENNIS.waitStep <= wait; waited += TENNIS.waitStep) {
      await new Promise((r) => setTimeout(r, TENNIS.waitStep));
      room = await readJ(kv, rk(code), null);
      if (!room) return res({ error: 'gone' }, 410);
      pr = peerOf(room);
    }
    return res({ now: nowMs, peer: pr });
  }
  if (path !== '/tennis/make' && path !== '/tennis/join' && path !== '/tennis/lobby' && path !== '/tennis/rank' && path !== '/tennis/rp' && path !== '/tennis/cup' && path !== '/tennis/lg') return res({ error: 'not found' }, 404);
  const v = await whoIs(request, env);
  if (!v) return res({ error: 'unknown link' }, 401);
  const staff = !!(await readJ(kv, 'staff:' + v, null));
  if (path === '/tennis/rank') { // 順位はログインした人ならだれでも（1 分覚える）。預けた記録の「見る」は管理者だけに出す。管理者の村人（admin）の行は、管理者にだけ見せる（みんなに見せるかは未定）
    if (!tnRankMem || nowMs - tnRankMem.at >= TN_RANK.cache) {
      const rk = tnRankRow(await readJ(kv, 'tnrank', null)), order = tnOrder(rk), rp = {};
      for (const x of order.slice(0, TN_RANK.rpKeep)) { const m = await readJ(kv, `tnrp:${x}:0`, null); if (m && m.z) rp[x] = m.at || 1; }
      tnRankMem = { at: nowMs, rk, order, rp, nm: await tnNames(env, nowMs) };
    }
    const { rk, rp, nm } = tnRankMem, order = staff ? tnRankMem.order : tnRankMem.order.filter((x) => x !== '_winter0203'), row = (x, i) => { const e = rk.u[x]; return { rk: i + 1, nm: nm(x), r: e[0], g: e[1], w: e[2], ...(staff && rp[x] ? { rp: x } : {}) }; };
    const mi = order.indexOf(v);
    return res({ top: order.slice(0, TN_RANK.top).map(row), me: mi >= 0 ? row(v, mi) : { rk: 0, nm: '', r: TN_RANK.start, g: 0, w: 0 }, n: order.length, staff });
  }
  if (path === '/tennis/rp') { // 上位 3 人の預けた記録（管理者だけ）
    if (!staff) return res({ error: 'forbidden' }, 403);
    const who = typeof body.v === 'string' ? body.v.slice(0, 80) : '';
    const m = who && (await readJ(kv, `tnrp:${who}:0`, null));
    if (!m || !m.z) return res({ error: 'none' }, 404);
    let z = m.z; for (let i = 1; i < (Number(m.n) || 1) && i < TN_RANK.rpParts; i++) { const q = await readJ(kv, `tnrp:${who}:${i}`, null); if (!q || !q.z) return res({ error: 'none' }, 404); z += q.z; }
    return res({ at: m.at, nm: (await tnNames(env, nowMs))(who), meta: m.meta || null, z });
  }
  if (path === '/tennis/cup') { // テニス大会の申し込み（12/13 は管理者だけでテスト。config の tnCup.on でみんなに）。tncup（1 行：{ u: { 村人: 申し込んだ時刻 } }）。見るだけの時は書かない
    const C = ((await siteConfig(env, nowMs)) || {}).tnCup || {};
    if (!staff && !C.on) return res({ error: 'forbidden' }, 403);
    const row = (await readJ(kv, 'tncup', null)) || {}; if (!row.u || typeof row.u !== 'object') row.u = {};
    const act = body.act;
    if ((act === 'join' && !row.u[v]) || (act === 'leave' && row.u[v])) {
      if (act === 'join') { if (Object.keys(row.u).length >= (Number(C.max) || 64)) return res({ error: 'full' }, 409); row.u[v] = nowMs; } else delete row.u[v];
      await kv.put('tncup', JSON.stringify(row));
    }
    const nm = await tnNames(env, nowMs), list = Object.entries(row.u).sort((a, b) => a[1] - b[1]).filter(([k]) => staff || k !== '_winter0203');
    return res({ ok: true, in: !!row.u[v], n: list.length, list: list.map(([k]) => ({ k, nm: nm(k) })), staff }); // k は顔（スキン）を出すため（画面が data/villagers.json と合わせる）
  }
  if (path === '/tennis/lg') { // テニス大会の順位（読むだけ。30 秒覚える）。on でない間は管理者だけ（別の記録 s = 'test'）
    const cfg = (await siteConfig(env, nowMs)) || {}, C = tnLgCfg(cfg), Wn = tnLgWin(C, nowMs);
    if (!C.on && !staff) return res({ error: 'forbidden' }, 403);
    const s = C.on ? 'main' : 'test', db = env.PLAY_DB;
    if (!tnLgMem || tnLgMem.s !== s || tnLgMem.no !== C.no || nowMs - tnLgMem.at >= 30e3) {
      let rows = [];
      if (db) { await tnLgTables(db); rows = ((await db.prepare('SELECT v, p, n, w FROM tn_lg WHERE s = ?1 AND no = ?2 ORDER BY p DESC, w DESC, at ASC').bind(s, C.no).all()).results) || []; }
      tnLgMem = { at: nowMs, s, no: C.no, rows, nm: await tnNames(env, nowMs) };
    }
    const { nm } = tnLgMem, rows = staff ? tnLgMem.rows : tnLgMem.rows.filter((x) => x.v !== '_winter0203'), mi = rows.findIndex((x) => x.v === v);
    const row = (x, i) => ({ rk: i + 1, k: x.v, nm: nm(x.v), p: Number(x.p) || 0, n: Number(x.n) || 0, w: Number(x.w) || 0 });
    return res({ on: !!C.on, no: C.no, days: C.days, from: C.from, to: C.to, open: C.on ? Wn.open : Wn.open || !!C.test.always, phase: Wn.phase, free: tnLgFree(C, Wn, staff), pt: { win: C.win, lose: C.lose, upset: C.upset, upsetGap: C.upsetGap, pairPerDay: C.pairPerDay }, top: rows.slice(0, C.top).map(row), me: mi >= 0 ? row(rows[mi], mi) : null, n: rows.length, staff });
  }
  const day = tnStRow(await readJ(kv, 'tnst', null), nowMs), me = tnStamina(day.u[v], nowMs);
  const [free] = await tnLgFreeOf(env, kv, nowMs, [v]); // テニス大会の開催中（スタミナを使わない）
  if (path === '/tennis/lobby') { // いま相手を待っている部屋の数（読むだけ。受け口のメモリに 30 秒置く）と、自分のスタミナ（読んで計算するだけ）
    if (!(tnLobby.at && nowMs - tnLobby.at < TENNIS.lobbyCache)) tnLobby = { at: nowMs, n: (await tnRooms(env, nowMs)).filter((r) => tnWaiting(r, nowMs)).length };
    return res({ waiting: tnLobby.n, st: me.s, max: TN_ST.max, next: me.next, ...(free ? { free: true } : {}) });
  }
  if (me.s < 1 && !free) return res({ error: 'daily', next: me.next }, 429); // スタミナ切れ（6 時間で 1 回復）。大会中は数えない
  const look = tnLook(body.look);
  const seat = tnSeat(body.seat); // 端末（タブ）ごとの席 ID。管理者は同じアカウントでも席がちがえば対戦できる
  const selfRoom = (hv, hs) => hv === v && (!staff || !seat || !hs || hs === seat);
  const open = (room) => room && room.key && !room.g && !room.bye;
  const join = async (code, room) => res({ code, side: 1, tok: await tnSide(room, 1, v), gv: v, peerLook: { ...((room.h && room.h.look) || {}), nm: (await tnNames(env, nowMs))(room.host) }, proto: TENNIS.proto, ...(await tnIce(env, kv, nowMs)) }); // 書かない
  if (path === '/tennis/join') {
    const code = String(body.code || '');
    if (!tnOkCode(code)) return res({ error: 'bad code' }, 400);
    const room = await readJ(kv, rk(code), null);
    if (!room || room.kind !== 'friend' || room.bye) return res({ error: 'nocode' }, 404);
    if (room.g) return res({ error: 'full' }, 409);
    if (selfRoom(room.host, room.hostSeat)) return res({ error: 'self' }, 409); // 同じ席（同じタブ）からは入れない
    return join(code, room);
  }
  const mode = body.mode === 'random' ? 'random' : 'friend';
  if (mode === 'random') { // 待っている部屋（まだだれも入っていない・3 分以内）があれば入る
    const w = await readJ(kv, 'tnq', null);
    if (w && tnOkCode(w.code) && !selfRoom(w.v, w.seat)) {
      const room = await readJ(kv, rk(w.code), null);
      if (open(room) && nowMs - (room.at || 0) < TENNIS.qTtl * 1000 - 10e3) return join(w.code, room);
    }
  }
  if (day.n >= tnRoomLimit(writes, day.n)) return res({ error: 'limit' }, 429);
  if ((await tnRooms(env, nowMs)).filter((r) => r.host === v && nowMs - (r.at || 0) < 3600e3).length >= TENNIS.makePerHour) return res({ error: 'many' }, 429); // 作るだけの連打（読むだけで数える。1 時間に 20 部屋まで） // 1 日の試合の数（書き込みの残り・呼び出しの割り当てから）
  let code = '';
  for (let i = 0; i < 6 && !code; i++) { const c = tnCode(); if (!(await readJ(kv, rk(c), null))) code = c; }
  if (!code) return res({ error: 'busy' }, 503);
  const room = { kind: mode, host: v, hostSeat: seat, at: nowMs, key: tnTok() + tnTok(), h: { look }, g: null, o: null, a: null, bye: 0 };
  await kv.put(rk(code), JSON.stringify(room), ttl);
  if (mode === 'random') await kv.put('tnq', JSON.stringify({ code, v, seat, at: nowMs }), { expirationTtl: TENNIS.qTtl });
  return res({ code, side: 0, tok: await tnSide(room, 0), proto: TENNIS.proto, ...(await tnIce(env, kv, nowMs)) });
}

export { poll, stats, handleDm, dmQueue, dmDone }; // sweepDm・sweepPick は上で export

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    // ログイン用の ID でつなぐ（4.7)。サイトから）
    if (url.pathname === '/login/id') {
      if (request.method === 'OPTIONS') return cors(env, new Response(null, { status: 204 }));
      if (request.method === 'POST') return loginId(request, env);
      return cors(env, new Response('method not allowed', { status: 405 }));
    }
    // 自分の村人と遊び（サイトから。印で確かめる）
    const playPath = url.pathname === '/me' || url.pathname === '/staff/put' || url.pathname === '/me/settings' || url.pathname.startsWith('/play/') || url.pathname.startsWith('/mail/') || url.pathname.startsWith('/board/') || url.pathname === '/me/decor' || url.pathname.startsWith('/visit/') || url.pathname.startsWith('/shop/') || url.pathname.startsWith('/box/') || url.pathname === '/dm/resend';
    if (playPath && request.method === 'OPTIONS') return cors(env, new Response(null, { status: 204 }));
    if (playPath) return playApi(request, env);
    // テニスの対戦（ためし・管理者だけ）
    if (url.pathname.startsWith('/tennis/')) return request.method === 'OPTIONS' ? cors(env, new Response(null, { status: 204 })) : tennisApi(request, env);
    // Meta の確かめ（Webhook を登録した時に 1 回来る）
    if (request.method === 'GET') {
      const mode = url.searchParams.get('hub.mode'), token = url.searchParams.get('hub.verify_token'), challenge = url.searchParams.get('hub.challenge');
      if (mode === 'subscribe' && env.META_VERIFY_TOKEN && sameText(token || '', env.META_VERIFY_TOKEN)) return new Response(challenge || '', { status: 200, headers: { 'Content-Type': 'text/plain' } });
      if (!mode && url.pathname === '/stats') return stats(env);
      if (!mode && url.pathname === '/dm/queue') return dmQueue(request, env);
      if (!mode) return new Response('はじまり島の受け口です（動いています）', { status: 200, headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
      return new Response('forbidden', { status: 403 });
    }
    if (request.method !== 'POST') return new Response('method not allowed', { status: 405 });
    if (url.pathname === '/dm/done') return dmDone(request, env); // join.yml から（合言葉で確かめる）
    const body = await request.arrayBuffer();
    if (body.byteLength > 1024 * 1024) return new Response('too large', { status: 413 });
    if (!(await verifySignature(request.headers.get('X-Hub-Signature-256'), body, [env.META_APP_SECRET, env.IG_APP_SECRET]))) {
      console.log('署名が合いません（META_APP_SECRET / IG_APP_SECRET を確かめる）');
      return new Response('bad signature', { status: 401 });
    }
    let payload = null;
    try { payload = JSON.parse(new TextDecoder().decode(body)); } catch (e) { return new Response('ok', { status: 200 }); }
    const media = commentMedia(payload);
    // すぐ 200 を返す（Meta は遅いと送り直す）。GitHub に頼むのはそのあと
    if (media.length && env.GH_DISPATCH_TOKEN) ctx.waitUntil(dispatchSoon(env, media, 'webhook'));
    const dms = dmMessages(payload); // DM（messages）。積むのはサイトの config の dm.enabled が true の時だけ
    if (dms.length) ctx.waitUntil(handleDm(env, dms).catch((e) => console.log('DM', String(e && e.message || e).slice(0, 200))));
    return new Response('ok', { status: 200 });
  },
  async scheduled(event, env, ctx) {
    const min = Math.floor(Number((event && event.scheduledTime) || Date.now()) / 60e3);
    // POLL_EVERY_MIN 分（既定 60 分）に 1 回だけ、フォロワー数とコメントの数を読む（2)）
    if (min % pollEveryMin(env) === 0) ctx.waitUntil(poll(env).catch((e) => console.log('poll', String(e && e.message || e).slice(0, 200))));
    // DM_SWEEP が "on" の時だけ、6 時間に 1 回、取りこぼした DM を拾う（4.5)。既定は拾わない）
    if (env.DM_SWEEP === 'on' && min % SWEEP_EVERY_MIN === 0) ctx.waitUntil(sweepDm(env).catch((e) => console.log('DM sweep', String(e && e.message || e).slice(0, 200))));
    // 毎回、順番待ちの返事のうち時刻の来た分を送る（4.6)。上限・間はそちらで守る。インスタの API を使うのは送る時だけ）
    ctx.waitUntil(dmSendDue(env).catch((e) => console.log('DM send', String(e && e.message || e).slice(0, 200))));
    // 1 日 1 回（UTC の 0 時）、D1 の古くなった遊びの記録を消す
    // 15 分に 1 回、島コインのみんなのランキング（art:coin）を全員分から作り直す（変わった時だけ書く）
    if (min % 15 === 0 && (env.TOWN_KV || env.PLAY_DB)) ctx.waitUntil(storeOf(env, Date.now()).then((s) => s && coinTopRebuild(env, s, Date.now())).catch((e) => console.log('coin top', String(e && e.message || e).slice(0, 200))));
    if (min % 1440 === 0) ctx.waitUntil(playCleanup(env).catch((e) => console.log('play cleanup', String(e && e.message || e).slice(0, 200))));
  },
};
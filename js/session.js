// ログインの印（どのページ・テストでも共通。three.js も画面も使わない）。
//   town.idme：新しい「ID でログイン」（login.html → 受け口の POST /login/id）で受け取った印。これがあればいつでもログイン中。
//   town.me  ：前の島の専用のリンク（?me=印）で覚えた印。消さずに残す。
//              config.json の login.oldLinkUntil（日本時間。その分の終わりまで）まではログイン中として使い、すぎたら「ログインしていない」扱い。
//              「前の島でログインしていた人か」（引っ越しの案内を出すか。js/accountnotice.js）の判定にも使う。
//   town.loginById：前の版で ID ログインした端末の印（その時は town.me に ID の印が入っていた）。あれば town.idme に写す（読むたびに 1 回）。
export const OLD_KEY = 'town.me', ID_KEY = 'town.idme', BYID_FLAG = 'town.loginById';
export const validToken = (t) => typeof t === 'string' && /^[A-Za-z0-9]{32}$/.test(t);

// 前のリンクの印が使える最後の時刻（ms。この時刻より前ならログイン中）。書いていない・読めない時は null（前の印は使わない）
export function oldUntilMs(config) {
  const s = String((config && config.login && config.login.oldLinkUntil) || '').trim();
  const m = /^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})$/.exec(s);
  if (!m) return null;
  const ms = Date.parse(`${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}:00+09:00`);
  return Number.isFinite(ms) ? ms + 60e3 : null; // 23:59 なら 23:59:59 まで（次の日の 0:00 から使えない）
}
export const oldLinkOk = (config, now = Date.now()) => { const u = oldUntilMs(config); return u != null && now < u; };
// 期限の日の文字（例「12月11日（金）」）。案内の文に使う
export function oldUntilText(config) {
  const u = oldUntilMs(config);
  if (u == null) return '';
  const d = new Date(u - 60e3 + 9 * 3600e3);
  return `${d.getUTCMonth() + 1}月${d.getUTCDate()}日（${'日月火水木金土'[d.getUTCDay()]}）`;
}

// 端末の印を読む。get(k) は localStorage.getItem、search は location.search（テストでは渡す）
const lsGet = (k) => { try { return localStorage.getItem(k); } catch (e) { return null; } };
const lsSet = (k, v) => { try { localStorage.setItem(k, v); return true; } catch (e) { return false; } };
const lsDel = (k) => { try { localStorage.removeItem(k); } catch (e) { /* なくてもよい */ } };
const curSearch = () => { try { return location.search; } catch (e) { return ''; } };
export function readStore(get = lsGet, search = curSearch(), set = lsSet) {
  let id = get(ID_KEY);
  const stored = get(OLD_KEY), byId = get(BYID_FLAG) === '1';
  // 前の版で ID ログインした端末：town.me の印は ID で受け取った印なので、town.idme に写す（town.me はそのまま）
  if (!validToken(id) && byId && validToken(stored)) { id = stored; if (set) set(ID_KEY, stored); }
  // URL の ?me=（前のリンク）と ?idme=（ID でログインした端末の、ホーム画面のアプリの開き口。js/common.js）
  let urlTok = null, urlId = null;
  try { const q = new URLSearchParams(search || ''); urlTok = q.get('me'); urlId = q.get('idme'); } catch (e) { urlTok = null; }
  if (validToken(urlId)) id = urlId;
  const old = stored; // URL の ?me=（前のリンク）ではログインしない（端末に覚えている印だけ使う）
  return { id: validToken(id) ? id : null, old: validToken(old) ? old : null, byId: byId || validToken(id) };
}
// 今使う印（ID の印 → 期限内なら前のリンクの印 → なし）
export function sessionToken(config, st = readStore(), now = Date.now()) {
  if (st && st.id) return st.id;
  if (st && st.old && oldLinkOk(config, now)) return st.old;
  return null;
}
// どの印でログインしているか：'id' | 'old' | null
export function sessionKind(config, st = readStore(), now = Date.now()) {
  const t = sessionToken(config, st, now);
  return !t ? null : st.id === t ? 'id' : 'old';
}
// 前の島の専用のリンクでログインしていた端末で、まだ新しい ID でログインしていないか（引っ越しの案内を出す相手）
export const hadOldLogin = (st = readStore()) => !!(st && st.old && !st.id && !st.byId);

// 書く・消す
export const saveIdToken = (t) => { if (!validToken(t) || !lsSet(ID_KEY, t)) return false; lsSet(BYID_FLAG, '1'); return true; };
export const saveOldToken = (t) => validToken(t) && lsSet(OLD_KEY, t);
// 受け口が 401 を返した印を忘れる（ID の印だけ。前のリンクの印は判定に使うので残す）
export function dropToken(t) { if (t && lsGet(ID_KEY) === t) { lsDel(ID_KEY); lsDel(BYID_FLAG); } }
// 「この端末から出る」：どちらの印も忘れる
export function forgetAll() { lsDel(ID_KEY); lsDel(OLD_KEY); lsDel(BYID_FLAG); }

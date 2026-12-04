// 町のインスタのアカウント（サイト・tools・受け口・テストで共通。three.js も画面も使わない）。
//   ユーザー名は data/config.json の account の 1 か所だけに書く（"@ユーザー名"。@ はあってもなくてもよい）。
//   プロフィールの URL・町の持ち主（村人にしない・票を数えない名前）・DM の住み方の文の {account} は、ここから作る。
//   アカウントを変える時は config.json の account を書きかえるだけでよい。
export function accountName(cfg) { return String((cfg && cfg.account) || '').trim().replace(/^@+/, ''); }
export function accountHandle(cfg) { const n = accountName(cfg); return n ? '@' + n : ''; }
// プロフィールの URL（config.profileUrl に https:// の URL を書いた時はそちら）
export function profileUrlOf(cfg) {
  const u = String((cfg && cfg.profileUrl) || '');
  if (/^https:\/\//.test(u)) return u;
  const n = accountName(cfg);
  return n ? `https://www.instagram.com/${encodeURIComponent(n)}/` : '';
}
// 文の中の {account} を "@ユーザー名" に（アカウントが空なら「町のアカウント」）
export function fillAccount(text, cfg) { return String(text == null ? '' : text).split('{account}').join(accountHandle(cfg) || '町のアカウント'); }
// 町の持ち主の名前（小文字）：account と joinExclude
export function ownerAccounts(cfg) { return [accountName(cfg), ...(((cfg && cfg.joinExclude) || []))].map((s) => String(s || '').replace(/^@+/, '').toLowerCase()).filter(Boolean); }

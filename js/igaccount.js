// 島の Instagram アカウント。名前は data/config.json の instagram.username の 1 か所だけに書く（@ は付けても付けなくてもよい）。
// 住み方の案内（joinsheet.js）・写真の入れ文字（photomode.js）・投票のボタン（town.js・vote.html）・DM の案内（common.js）・
// アカウントが変わったお知らせ（accountnotice.js）がここから読む。空の間は、アカウントのリンクや名前を出さない。
// tools 側（node）は tools/welcome.js の ownerNames が同じ所を読む（町のアカウントは村人にしない・票に数えない）。
const NAME = /^[A-Za-z0-9._]{1,30}$/; // インスタのユーザー名に使える字

export const igUser = (config) => {
  const u = String((config && config.instagram && config.instagram.username) || '').trim().replace(/^@+/, '');
  return NAME.test(u) ? u : '';
};
export const igAccount = (config) => { const u = igUser(config); return u ? '@' + u : ''; };
export const igProfileUrl = (config) => { const u = igUser(config); return u ? `https://www.instagram.com/${u}/` : ''; };
export const igDmUrl = (config) => { const u = igUser(config); return u ? `https://ig.me/m/${u}` : ''; };
// 文の中の {account} を「@名前」に。名前が空なら ''（案内そのものを出さない）
export const fillAccount = (s, config) => { const a = igAccount(config); return a ? String(s || '').replace(/\{account\}/g, a) : ''; };

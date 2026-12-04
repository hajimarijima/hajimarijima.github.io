// 町のチェストを画面に出すか（data/config.json の chest.show。既定は出さない）。
//   出さない間：島の画面にチェストの模型・名札・押せる所を置かず、押しても開かない（js/town.js）。島のいまの「町のチェスト」の欄・年表の文の「チェスト」も出さない。
//   データ（world.json の chest・受け口・毎日の更新の在庫）は消さずに残す。chest.show を true にすれば今までどおり出る。
export const chestOn = (config) => !!(config && config.chest && config.chest.show === true);
// 年表など、前に書かれた文から「チェスト」を外す（出さない間だけ）
export function chestText(s, on) {
  const t = String(s ?? '');
  if (on) return t;
  return t.replace(/チェストとたき火/g, 'たき火').replace(/町のチェスト・/g, '').replace(/チェスト・/g, '');
}

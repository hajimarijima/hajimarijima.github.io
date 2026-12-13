// 3D の島が開く途中で落ちたかを覚えておき、続けて落ちる端末では 3D をあきらめて軽い表示（島の絵とボタン）にする。
//   古い iPhone のインスタ・LINE の中のブラウザ（WebKit）は、メモリの上限をこえるとページを落として自動で開き直し、
//   2 回目も落ちると「問題が繰り返し起きました」になって開けなくなる。1 回落ちたら、次は 3D を作らずに開く。
//   ・開き始めに印（town3dBoot）を置き、3D が 15 秒動いたら消す（bootOk）。ふつうにページを離れた・裏に回った時も消す。
//   ・次に開いた時に印が残っていたら、前は 3D の途中で落ちた → 落ちた回数（town3dCrash）を 1 つ足す。
//   ・落ちた回数が 1 以上なら、軽い表示。「3D で見る」を押すと回数を消して開き直す（また落ちたら軽い表示にもどる）。3 日たったら回数は消える。
//   ?3d=0 で軽い表示、?3d=1 でいつも 3D（確かめ用）。
const BOOT = 'town3dBoot', CRASH = 'town3dCrash';
const ls = (k, v) => { try { if (v === undefined) return localStorage.getItem(k); if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch (e) { /* 使えない時は何もしない */ } return null; };
const q = new URLSearchParams(location.search).get('3d');
const now = Date.now();
let [n, at] = String(ls(CRASH) || '0|0').split('|').map(Number);
if (!(now - at < 3 * 864e5)) n = 0; // 3 日たったら忘れる
const prev = Number(ls(BOOT)) || 0;
if (prev && now - prev < 10 * 60e3) { n += 1; at = now; } // 前に開いた時、3D ができあがる前に止まった
if (n) ls(CRASH, n + '|' + at); else ls(CRASH, null);
ls(BOOT, null);

export const bootGuard = { crashes: n, fallback: q === '0' || (q !== '1' && n >= 1) };

let armed = false;
// 3D を作り始める時に呼ぶ
export function bootStart() {
  if (armed) return; armed = true;
  ls(BOOT, String(Date.now()));
  const clear = () => ls(BOOT, null);
  addEventListener('pagehide', clear);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') clear(); else if (armed) ls(BOOT, String(Date.now())); });
}
// 3D がしばらく動いた：落ちなかったので、印と回数を消す
export function bootOk() { armed = false; ls(BOOT, null); ls(CRASH, null); }
// 軽い表示から「3D で見る」
export function retry3d() { ls(BOOT, null); ls(CRASH, null); const u = new URL(location.href); u.searchParams.delete('3d'); location.replace(u.href); }

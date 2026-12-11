// アクセサリー（ためし。job_test.html・raid_test.html から読む）
// 仮の見本。作り方・能力はユーザーと決めている途中。決まったらここだけ差しかえる（アイコンは tools/gen_equip_icons.js に 1 行足す → icons/eq_<id>.png）
export const ACCS = [
  { id: 'a_r1', slot: 'acc', kind: 'ring', n: '銀の指輪', c: '#8a96a4', L: {}, m: [['crit', 1]] },
  { id: 'a_r2', slot: 'acc', kind: 'ring', n: '金の指輪', c: '#d8a020', L: {}, m: [['aspd', 2]] },
  { id: 'a_n1', slot: 'acc', kind: 'neck', n: '赤い首かざり', c: '#d83848', L: { gem: 0xe03040 }, m: [['hp', 2]] },
];
// 手に入れる所と確率（ステージの宝箱は 1 箱 1 個：石の代わりにアクセが出る確率）
export const ACC_DROP = { stageMob: 0.15, stageBoss: 0.3, raidWin: 0.5 };
const KEY = 'town.jt.acc'; // 持っているアクセの id の並び（同じ物を 2 つ持てる）
export const accOwned = () => { try { const a = JSON.parse(localStorage.getItem(KEY)); return Array.isArray(a) ? a : []; } catch (e) { return []; } };
export const accAdd = (id) => { const a = accOwned(); a.push(id); try { localStorage.setItem(KEY, JSON.stringify(a)); } catch (e) {} return a; };
export const rollAcc = (rnd = Math.random) => ACCS[Math.min(ACCS.length - 1, Math.floor(rnd() * ACCS.length))];

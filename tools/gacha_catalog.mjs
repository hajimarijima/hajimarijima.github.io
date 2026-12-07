// ガチャの中身の一覧（data/gacha.json）を作る：島コインのガチャ（受け口 /play/coin の gacha）が、ここから 1 つ選ぶ。
//   着せ替え（look）：gacha_test.html の ITEMS（帽子・メガネ・服・首・背中・手・くつ。id は L001〜）とスキン（S0〜）。段とスキンの割合は gacha_test と同じ
//   インテリア（room）：js/room_test_furniture.js の家具（id は F:〜）。出るのは「レシピ」で、持っていると模様替えでその家具を置ける
//   node tools/gacha_catalog.mjs [gacha_test.html] [room_test_furniture.js]
//   （どちらもローカルの絵の見本。見た目を足した・変えた時に流し直す。id は前の物を変えない）
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const GT = process.argv[2] || 'D:/VoiceStudio/town/gacha_test.html', RF = process.argv[3] || 'D:/VoiceStudio/town/js/room_test_furniture.js';

// three.js の代わり（家具の定義を読むだけ。模型は作らない）
const stub = new Proxy(function () {}, { get: (t, k) => (k === Symbol.toPrimitive ? () => 0 : stub), apply: () => stub, construct: () => stub });
globalThis.__THREE_STUB = stub;

// 着せ替え：ITEMS（OUTFITS を含む）と SKIN_N
const html = fs.readFileSync(GT, 'utf8');
const a = html.indexOf('const RANKS'), b = html.indexOf('ITEMS.forEach((it, i) => { it.id');
const sk = (html.match(/const SKIN_N = (\d+);/) || [])[1];
if (a < 0 || b < 0 || !sk) throw new Error('gacha_test.html の ITEMS が見つからない');
const ITEMS = new Function(html.slice(a, b) + '\nITEMS.forEach((it, i) => { it.id = "L" + String(i + 1).padStart(3, "0"); }); return ITEMS;')();
const look = ITEMS.map((it) => [it.id, it.name, it.r, it.slot]);
for (let n = 0; n < +sk; n++) look.push(['S' + n, 'スキン ' + (n + 1), n % 9 === 4 ? 'SR' : 'R', 'skin']);

// インテリア：家具（段の決め方は gacha_test の fRank と同じ）
const src = fs.readFileSync(RF, 'utf8').replace(/^import \* as THREE from 'three';/m, 'const THREE = globalThis.__THREE_STUB;');
const tmp = path.join(ROOT, 'tools', '.furn_tmp.mjs'); fs.writeFileSync(tmp, src);
const M = await import('file://' + tmp.replace(/\\/g, '/') + '?t=' + Date.now()); fs.unlinkSync(tmp);
const fArea = (d) => (d.size ? d.size[0] * d.size[1] : 1);
const fRank = (id) => { const d = M.FURN[id]; if (/arcade|jukebox|piano|aquarium/.test(id)) return 'SSR'; if (/tv|crt|pc|radio|record|telescope|globe|clock|cuckoo|fridge|fireplace|kitchen|stove|ship|anchor|bunk/.test(id) || fArea(d) >= 4) return 'SR'; if (fArea(d) >= 2 || d.place === 'wall' || d.place === 'window' || d.place === 'rug') return 'R'; return 'N'; };
const room = M.FURN_IDS.map((fid) => ['F:' + fid, M.FURN[fid].name, fRank(fid), M.FURN[fid].place || 'free']);

const out = { note: '島コインのガチャの中身（tools/gacha_catalog.mjs が gacha_test.html と js/room_test_furniture.js から作る）。[id, 名前, 段, 場所]', skinRate: 0.18, look, room };
fs.writeFileSync(path.join(ROOT, 'data', 'gacha.json'), JSON.stringify(out) + '\n');
const cnt = (L) => ['N', 'R', 'SR', 'SSR'].map((r) => r + ' ' + L.filter((x) => x[2] === r).length).join('・');
console.log('look', look.length, cnt(look), '/ room', room.length, cnt(room));

// はじまり島の 6 役職の元データ（1 か所だけ）。job_test.html・raid_jobs.js・js/dungeon/rules.js がここを読む。
//   MP はない（技は待ち時間だけで回す。2026-12-11 に MP をなくした）。能力は 6 つ（HP・物攻・魔攻・物防・魔防・素早さ）。
//   key：役職の名前（英字）。name・col（役職の色）・skin（見本の村人のスキン）・role（役わりの言葉）・pas（特性 [名前, 説明]）・set（セット効果 [名前, 効果]）
//   DOM を使わない（受け口・テストからも読む）。
export const JOB_KEYS = ['sword', 'knight', 'mage', 'bow', 'cleric', 'hex'];
export const JOB = {
  sword: { key: 'sword', name: '剣士', col: '#e05a48', skin: 12, role: '前に出て斬り込む', st: { HP: 170, 物攻: 85, 魔攻: 15, 物防: 70, 魔防: 35, 素早さ: 55 },
    pas: ['不屈', '体力が減るほど物攻が上がる'], set: ['剣士セット', '物攻+10%'] },
  knight: { key: 'knight', name: '騎士', col: '#3a7ad8', skin: 21, role: '盾で仲間を守る', st: { HP: 220, 物攻: 55, 魔攻: 45, 物防: 100, 魔防: 65, 素早さ: 30 },
    pas: ['鉄の守り', '体力が多く、物理にとても強い'], set: ['騎士セット', '物防+10%'] },
  mage: { key: 'mage', name: '魔法使い', col: '#8a6ae8', skin: 33, role: '遠くから大きな魔法', st: { HP: 90, 物攻: 20, 魔攻: 100, 物防: 30, 魔防: 80, 素早さ: 55 },
    pas: ['魔力の泉', '魔法を使うたびに次が少し強く'], set: ['魔法使いセット', '魔攻+10%'] },
  bow: { key: 'bow', name: '弓使い', col: '#4cb85c', skin: 57, role: '速く何度も撃つ', st: { HP: 110, 物攻: 80, 魔攻: 25, 物防: 45, 魔防: 40, 素早さ: 95 },
    pas: ['鷹の目', '会心（大ダメージ）が出やすい'], set: ['狩人セット', '素早さ+10%'] },
  cleric: { key: 'cleric', name: '僧侶', col: '#e8b020', skin: 88, role: '回復と守りの支え', st: { HP: 120, 物攻: 30, 魔攻: 75, 物防: 50, 魔防: 90, 素早さ: 50 },
    pas: ['やすらぎ', 'となりの仲間が少しずつ回復'], set: ['天使セット', '回復+10%'] },
  hex: { key: 'hex', name: '呪術師', col: '#7a3aa8', skin: 45, role: '敵を弱らせ、味方を速くする', st: { HP: 105, 物攻: 20, 魔攻: 85, 物防: 40, 魔防: 85, 素早さ: 65 },
    pas: ['呪いの心得', '弱らせた敵へのダメージ+20%'], set: ['呪術師セット', '魔防+10%'] },
};
// 名前から役職を仮に決める（その人の役職の写しがまだ無い時。job_test.html の pickParty と同じ式）
export function jobOfName(key) { let h = 7; for (const c of String(key)) h = (h * 31 + c.charCodeAt(0)) >>> 0; return JOB_KEYS[h % JOB_KEYS.length]; }
// 前は MP を使っていた技の、新しい効き方（MP を回復する → 技の待ちを短く・シールド）
//   cdcut：仲間（party）か自分（self）の技の待ちを、この秒だけ短く。shield：最大 HP のこの割合のシールド
export const NO_MP = {
  rally: { d: 'みんなの待ち短く', cdcut: 4, tg: 'party' },
  mana: { d: '自分の待ち短く', cdcut: 6, tg: 'self' },
  prayer: { d: 'みんなの待ち短く', cdcut: 5, tg: 'party' },
  drain: { d: '吸ってシールド', shield: 0.12 },
  haste: { d: 'みんなの速さ↑' },
};

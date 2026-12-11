// レイド用：job_test.html の職業・技・通常攻撃・アイコンをそのまま写したもの（job_test.html から自動で切り出し。直す時は job_test.html を正にして写し直す）
const JOBS = [
  { key: 'sword', name: '剣士', col: '#e05a48', skin: 12, role: '前に出て斬り込む', st: { HP: 170, MP: 40, 物攻: 85, 魔攻: 15, 物防: 70, 魔防: 35, 素早さ: 55 },
    pas: ['不屈', '体力が減るほど物攻が上がる'], set: ['剣士セット', '物攻+10%'],
    sk: [{ id: 'spin', name: '回転斬り', d: 'まわりを全部斬る', t: '範囲', k: '物', c: 15 }, { id: 'guard', name: '鉄壁のかまえ', d: '仲間のダメージ減', t: '守り', c: 20 },
         { id: 'dash', name: '突進斬り', d: '走って斬り上げ', t: '単体', k: '物', c: 10 }, { id: 'quake', name: '大地割り', d: '跳んで地面を割る', t: '範囲', k: '物', c: 25 }] },
  { key: 'knight', name: '騎士', col: '#3a7ad8', skin: 21, role: '盾で仲間を守る', st: { HP: 220, MP: 50, 物攻: 55, 魔攻: 45, 物防: 100, 魔防: 65, 素早さ: 30 },
    pas: ['鉄の守り', '体力が多く、物理にとても強い'], set: ['騎士セット', '物防+10%'],
    sk: [{ id: 'cover', name: 'かばう', d: '仲間の攻撃を受ける', t: '守り', c: 15 }, { id: 'taunt', name: '挑発', d: 'ボスの攻撃を集める', t: '守り', c: 10 },
         { id: 'bash', name: '盾打ち', d: '殴って気絶させる', t: '単体', k: '物', c: 10 }, { id: 'holyblade', name: '聖剣', d: '光の剣で斬る', t: 'ボス', k: '魔', c: 25 }] },
  { key: 'mage', name: '魔法使い', col: '#8a6ae8', skin: 33, role: '遠くから大きな魔法', st: { HP: 90, MP: 120, 物攻: 20, 魔攻: 100, 物防: 30, 魔防: 80, 素早さ: 55 },
    pas: ['魔力の泉', '魔法を使うたびに次が少し強く'], set: ['魔法使いセット', '魔攻+10%'],
    sk: [{ id: 'fire', name: 'ファイアボール', d: '当たると大爆発', t: '単体', k: '魔', c: 10 }, { id: 'thunder', name: 'いかずち', d: '雷が3回落ちる', t: 'ボス', k: '魔', c: 25 },
         { id: 'ice', name: '氷の槍', d: '凍らせて足止め', t: '範囲', k: '魔', c: 15 }, { id: 'meteor', name: 'メテオ', d: '隕石を落とす', t: '必殺', k: '魔', c: 60 }] },
  { key: 'bow', name: '弓使い', col: '#4cb85c', skin: 57, role: '速く何度も撃つ', st: { HP: 110, MP: 50, 物攻: 80, 魔攻: 25, 物防: 45, 魔防: 40, 素早さ: 95 },
    pas: ['鷹の目', '会心（大ダメージ）が出やすい'], set: ['狩人セット', '素早さ+10%'],
    sk: [{ id: 'triple', name: '三連射', d: '3本つづけて撃つ', t: '単体', k: '物', c: 5 }, { id: 'rain', name: '矢の雨', d: '空から矢がふる', t: '範囲', k: '物', c: 20 },
         { id: 'pierce', name: '貫く矢', d: 'ためて強い一撃', t: '単体', k: '物', c: 15 }, { id: 'leap', name: '跳び撃ち', d: '宙返りして撃つ', t: '単体', k: '物', c: 10 }] },
  { key: 'cleric', name: '僧侶', col: '#e8b020', skin: 88, role: '回復と守りの支え', st: { HP: 120, MP: 100, 物攻: 30, 魔攻: 75, 物防: 50, 魔防: 90, 素早さ: 50 },
    pas: ['やすらぎ', 'となりの仲間が少しずつ回復'], set: ['天使セット', '回復+10%'],
    sk: [{ id: 'heal', name: 'ヒール', d: '弱った仲間を回復', t: '回復', c: 15 }, { id: 'bless', name: '祝福', d: 'みんなの攻撃↑', t: '強化', c: 25 },
         { id: 'allheal', name: '癒しの雨', d: 'みんなを回復', t: '回復', c: 35 }, { id: 'holy', name: '聖なる十字', d: '光の十字で攻撃', t: 'ボス', k: '魔', c: 25 }] },
  { key: 'hex', name: '呪術師', col: '#7a3aa8', skin: 45, role: '敵を弱らせ、味方を速くする', st: { HP: 105, MP: 110, 物攻: 20, 魔攻: 85, 物防: 40, 魔防: 85, 素早さ: 65 },
    pas: ['呪いの心得', '弱らせた敵へのダメージ+20%'], set: ['呪術師セット', '魔防+10%'],
    sk: [{ id: 'cslow', name: '鈍足の呪い', d: '敵の攻撃を遅く', t: '弱体', k: '魔', c: 12, fx: { shape: 'circle', tg: 'boss', base: 25, col: 0x7a8aff, after: ['slow'] } },
         { id: 'cweak', name: '弱化の呪い', d: '敵の攻撃力↓', t: '弱体', k: '魔', c: 12, fx: { shape: 'circle', tg: 'boss', base: 25, col: 0xff6a8a, after: ['weak'] } },
         { id: 'cbreak', name: '鎧くだき', d: '敵の防御↓', t: '弱体', k: '魔', c: 15, fx: { shape: 'pillar', tg: 'boss', base: 40, col: 0xffb040, after: ['brk'] } },
         { id: 'bind', name: '金縛り', d: '敵を止める', t: '弱体', k: '魔', c: 20, fx: { shape: 'circle', tg: 'boss', base: 20, col: 0xd0a0ff, after: ['bind'] } }] },
];

// 技は役職ごとに 12 個。はじめの 4 つは Lv1、あとは役職レベルで覚える。最後の 2 つは「秘伝書」（ボスが落とす）で覚える
// fx：決まった形（飛ぶ玉・空から・斬撃・竜巻・柱・魔法陣・矢・支え）を色と数で組み合わせて動かす
const MORE = {
  sword: [
    { id: 'cross', name: '十字斬り', d: '縦と横に2回斬る', t: '単体', k: '物', c: 12, lv: 3, fx: { shape: 'slash', hits: 2, base: 70, col: 0xffd0a0 } },
    { id: 'wave', name: '剣気の波', d: '飛ぶ斬撃で全部', t: '範囲', k: '物', c: 15, lv: 5, fx: { shape: 'blade', tg: 'all', base: 75, bb: 90, col: 0xffb070, pose: 'raise' } },
    { id: 'rage', name: '気合いだめ', d: '次のスキルが1.6倍', t: '強化', c: 10, lv: 8, fx: { shape: 'support', tg: 'self', eff: { rage: 20 }, col: 0xff6a3a, word: '気合い！' } },
    { id: 'parry', name: '受け流し', d: '次の攻撃を無効', t: '守り', c: 10, lv: 12, fx: { shape: 'support', tg: 'self', eff: { parry: 15 }, col: 0xc8d8ff, word: '受け流し' } },
    { id: 'whirl', name: '旋風剣', d: '竜巻で斬り続ける', t: '範囲', k: '物', c: 25, lv: 16, fx: { shape: 'tornado', tg: 'all', hits: 3, base: 40, bb: 55, col: 0xffe0b0, pose: 'raise' } },
    { id: 'thrust', name: '疾風突き', d: '一瞬で3回突く', t: '単体', k: '物', c: 20, lv: 20, fx: { shape: 'slash', hits: 3, base: 60, col: 0xa0e0ff } },
    { id: 'dragon', name: '竜斬り', d: '炎の大斬撃', t: '必殺', k: '物', c: 35, lv: '秘', fx: { shape: 'pillar', tg: 'all', hits: 2, base: 110, bb: 200, col: 0xff5a2a, pose: 'raise' } },
    { id: 'hyakka', name: '百花繚乱', d: '花の斬撃の嵐', t: '必殺', k: '物', c: 40, lv: '秘', fx: { shape: 'stars', tg: 'all', hits: 14, base: 30, bb: 45, col: 0xff9ac8, size: 0.3, pose: 'raise' } },
  ],
  knight: [
    { id: 'wall', name: '城壁', d: 'みんなの物防↑', t: '強化', c: 20, lv: 3, fx: { shape: 'support', tg: 'party', eff: { guard: 8 }, col: 0xc8a070, word: '物防↑' } },
    { id: 'rush', name: '突撃', d: '盾ごと体当たり', t: '単体', k: '物', c: 15, lv: 5, fx: { shape: 'slash', hits: 1, base: 120, col: 0x8ac8ff, after: ['knock'] } },
    { id: 'mguard', name: '魔法の盾', d: 'みんなの魔防↑', t: '強化', c: 20, lv: 8, fx: { shape: 'support', tg: 'party', eff: { mguard: 8 }, col: 0xb08aff, word: '魔防↑' } },
    { id: 'counter', name: '反撃のかまえ', d: '受けたら斬り返す', t: '守り', c: 15, lv: 12, fx: { shape: 'support', tg: 'self', eff: { counter: 10 }, col: 0xffe0a0, word: '反撃' } },
    { id: 'judge', name: '裁きの光', d: '光が敵に降る', t: '範囲', k: '魔', c: 25, lv: 16, fx: { shape: 'pillar', tg: 'all', base: 80, bb: 110, col: 0xfff0a0, pose: 'raise' } },
    { id: 'rally', name: '鼓舞', d: 'みんなのMP回復', t: '強化', c: 10, lv: 20, fx: { shape: 'support', tg: 'party', eff: { mp: 20 }, col: 0x7ab8ff } },
    { id: 'fortress', name: '不動の城', d: 'しばらく全部無効', t: '必殺', c: 50, lv: '秘', fx: { shape: 'support', tg: 'party', eff: { immune: 6 }, col: 0xffd27a, word: '無敵' } },
    { id: 'lance', name: '聖槍', d: '天から光の槍', t: '必殺', k: '魔', c: 50, lv: '秘', fx: { shape: 'sky', tg: 'boss', hits: 3, base: 150, col: 0xfff6c0, size: 0.6, pose: 'raise' } },
  ],
  mage: [
    { id: 'gale', name: 'かまいたち', d: '風の刃で全体', t: '範囲', k: '魔', c: 12, lv: 3, fx: { shape: 'blade', tg: 'all', base: 60, col: 0x8af0a0 } },
    { id: 'rockfall', name: 'ロックフォール', d: '岩を落とす', t: '単体', k: '魔', c: 15, lv: 5, fx: { shape: 'sky', base: 130, col: 0xb08a6a, size: 0.7 } },
    { id: 'mana', name: 'マナの泉', d: '自分のMP回復', t: '強化', c: 0, lv: 8, fx: { shape: 'support', tg: 'self', eff: { mp: 40 }, col: 0x7ab8ff } },
    { id: 'slow', name: 'スロウ', d: '敵の動きを止める', t: '弱体', k: '魔', c: 15, lv: 12, fx: { shape: 'circle', tg: 'all', base: 20, col: 0xc0a0ff, after: ['stun'] } },
    { id: 'flare', name: 'フレア', d: '大きな火柱', t: '単体', k: '魔', c: 30, lv: 16, fx: { shape: 'pillar', hits: 2, base: 120, col: 0xff7a2a } },
    { id: 'blizzard', name: 'ブリザード', d: '吹雪で全員凍る', t: '範囲', k: '魔', c: 35, lv: 20, fx: { shape: 'tornado', tg: 'all', hits: 1, base: 120, col: 0xd0f0ff, after: ['freeze'] } },
    { id: 'blackhole', name: 'ブラックホール', d: '敵を吸いこむ', t: '必殺', k: '魔', c: 70, lv: '秘', fx: { shape: 'vortex', tg: 'all', hits: 3, base: 70, bb: 120, col: 0xa060ff } },
    { id: 'stardust', name: '星くずの雨', d: '星が降りそそぐ', t: '必殺', k: '魔', c: 80, lv: '秘', fx: { shape: 'stars', tg: 'all', hits: 16, base: 35, bb: 55, col: 0xfff080, size: 0.3 } },
  ],
  bow: [
    { id: 'poison', name: '毒の矢', d: 'じわじわ効く', t: '単体', k: '物', c: 10, lv: 3, fx: { shape: 'arrow', base: 40, col: 0x9a4ae0, after: ['dot'] } },
    { id: 'firearrow', name: '火矢', d: '燃える魔法の矢', t: '単体', k: '魔', c: 12, lv: 5, fx: { shape: 'orb', hits: 2, base: 60, col: 0xff7a3a, size: 0.18 } },
    { id: 'snipe', name: '狙い撃ち', d: '必ず会心になる', t: 'ボス', k: '物', c: 18, lv: 8, fx: { shape: 'arrow', tg: 'boss', base: 90, col: 0xffffff, after: ['crit'] } },
    { id: 'trap', name: 'わな', d: '敵を足止め', t: '弱体', k: '物', c: 10, lv: 12, fx: { shape: 'circle', base: 30, col: 0xc89a55, after: ['stun'] } },
    { id: 'haste', name: '風の加護', d: 'MP回復が2倍', t: '強化', c: 15, lv: 16, fx: { shape: 'support', tg: 'party', eff: { haste: 10 }, col: 0x8af0c0, word: '速さ↑' } },
    { id: 'bombarrow', name: '爆弾矢', d: '当たると爆発', t: '単体', k: '物', c: 22, lv: 20, fx: { shape: 'arrow', base: 110, col: 0xff9a4a, after: ['boom'] } },
    { id: 'storm', name: '嵐の矢', d: '矢の竜巻', t: '必殺', k: '物', c: 45, lv: '秘', fx: { shape: 'tornado', tg: 'all', hits: 4, base: 45, bb: 70, col: 0xc0ffe0 } },
    { id: 'meteorarrow', name: '流星の矢', d: '空から光の矢', t: '必殺', k: '魔', c: 50, lv: '秘', fx: { shape: 'stars', tg: 'all', hits: 12, base: 38, bb: 55, col: 0xa0d8ff, size: 0.2 } },
  ],
  cleric: [
    { id: 'regen', name: 'リジェネ', d: '少しずつ回復', t: '回復', c: 15, lv: 3, fx: { shape: 'support', tg: 'party', eff: { regen: 10 }, col: 0x8affa0, word: 'リジェネ' } },
    { id: 'barrier', name: '光の壁', d: 'みんなの魔防↑', t: '強化', c: 20, lv: 5, fx: { shape: 'support', tg: 'party', eff: { mguard: 8 }, col: 0xfff0a0, word: '魔防↑' } },
    { id: 'smite', name: '光の玉', d: '光の玉を撃つ', t: '単体', k: '魔', c: 10, lv: 8, fx: { shape: 'orb', hits: 2, base: 55, col: 0xfff6b0 } },
    { id: 'prayer', name: '祈り', d: 'みんなのMP回復', t: '強化', c: 20, lv: 12, fx: { shape: 'support', tg: 'party', eff: { mp: 25 }, col: 0x7ab8ff } },
    { id: 'bigheal', name: 'ハイヒール', d: '大きく回復', t: '回復', c: 25, lv: 16, fx: { shape: 'support', tg: 'low', eff: { heal: 120 }, col: 0x8affa0 } },
    { id: 'banish', name: '退魔の光', d: '光の柱で攻撃', t: 'ボス', k: '魔', c: 30, lv: 20, fx: { shape: 'pillar', tg: 'boss', hits: 2, base: 140, col: 0xfff0c0 } },
    { id: 'angelsong', name: '天使の歌', d: 'みんな全回復', t: '必殺', c: 60, lv: '秘', fx: { shape: 'support', tg: 'party', eff: { full: 1, regen: 6 }, col: 0xffe0f0, word: '全回復' } },
    { id: 'grace', name: '女神の加護', d: 'しばらく全部無効', t: '必殺', c: 70, lv: '秘', fx: { shape: 'support', tg: 'party', eff: { immune: 8, buff: 8 }, col: 0xffd0ff, word: '加護' } },
  ],
  hex: [
    { id: 'drain', name: '魂すい', d: '吸ってMP回復', t: '単体', k: '魔', c: 0, lv: 3, fx: { shape: 'orb', hits: 1, base: 55, col: 0x9a4ae0, after: ['mpdrain'] } },
    { id: 'quick', name: '加速の歌', d: 'みんなの攻撃速度↑', t: '強化', c: 20, lv: 5, fx: { shape: 'support', tg: 'party', eff: { quick: 10 }, col: 0x60e0c0, word: '速さ↑' } },
    { id: 'might', name: '力の歌', d: 'みんなの攻撃力↑', t: '強化', c: 20, lv: 8, fx: { shape: 'support', tg: 'party', eff: { buff: 10 }, col: 0xff8a5a, word: '攻撃↑' } },
    { id: 'fog', name: '呪いの霧', d: '敵全部を遅く・弱く', t: '弱体', k: '魔', c: 25, lv: 12, fx: { shape: 'tornado', tg: 'all', hits: 1, base: 40, col: 0x9a7ac0, after: ['slow', 'weak'] } },
    { id: 'ward', name: '守りの歌', d: 'みんなの物防・魔防↑', t: '強化', c: 25, lv: 16, fx: { shape: 'support', tg: 'party', eff: { guard: 6, mguard: 6 }, col: 0x8ab8ff, word: '守り↑' } },
    { id: 'chain', name: '闇の鎖', d: '長く止めて攻撃', t: 'ボス', k: '魔', c: 30, lv: 20, fx: { shape: 'pillar', tg: 'boss', hits: 2, base: 90, col: 0x8a4ac8, after: ['bind', 'brk'] } },
    { id: 'doom', name: '大呪縛', d: '弱体を全部かける', t: '必殺', k: '魔', c: 55, lv: '秘', fx: { shape: 'vortex', tg: 'all', hits: 2, base: 60, bb: 90, col: 0xb060ff, after: ['slow', 'weak', 'brk', 'bind'] } },
    { id: 'requiem', name: '鎮魂の歌', d: 'みんな速く強く', t: '必殺', c: 50, lv: '秘', fx: { shape: 'support', tg: 'party', eff: { quick: 12, buff: 12, regen: 8 }, col: 0xffd0ff, word: '鎮魂の歌' } },
  ],
};
JOBS.forEach((j) => { j.sk.forEach((s) => { s.lv = s.lv || 1; }); j.sk.push(...MORE[j.key]); });
// 通常攻撃：MP を使わない小さな攻撃。技の待ち時間の間もつなげられるよう、役職ごとの短い間かくで撃てる
const ATK = {
  sword: { name: '斬りつけ', k: '物', cd: 2, fx: { shape: 'slash', hits: 1, base: 34, col: 0xfff0d0 } },
  knight: { name: '剣でつく', k: '物', cd: 2.5, fx: { shape: 'slash', hits: 1, base: 30, col: 0xc8e0ff } },
  mage: { name: '魔法の矢', k: '魔', cd: 2.5, fx: { shape: 'orb', hits: 1, base: 32, col: 0xc8a0ff, size: 0.14 } },
  bow: { name: '矢を撃つ', k: '物', cd: 1.5, fx: { shape: 'arrow', base: 26, col: 0xffffff } },
  cleric: { name: '光の粒', k: '魔', cd: 3, fx: { shape: 'orb', hits: 1, base: 24, col: 0xfff6b0, size: 0.12 } },
  hex: { name: '呪いの粒', k: '魔', cd: 2.5, fx: { shape: 'orb', hits: 1, base: 28, col: 0xb070ff, size: 0.13 } },
};
JOBS.forEach((j) => { const a = ATK[j.key]; j.atk = { id: 'atk_' + j.key, name: a.name, d: 'MP を使わない', t: '通常', k: a.k, c: 0, lv: 1, cd: a.cd, fx: a.fx }; });
// 技の待ち時間（秒）。使い終わってから数える。強い技・守りの技ほど長い
const CDX = { fortress: 40, grace: 45, angelsong: 40, immune: 40, rage: 8, parry: 10, counter: 12, guard: 14, cover: 10, taunt: 10, mana: 18, rally: 16, prayer: 18, haste: 20, regen: 14, heal: 5, bigheal: 9, allheal: 14, bless: 16, wall: 16, mguard: 16, barrier: 16, quick: 18, might: 16, ward: 16, requiem: 40, bind: 14, chain: 18, cslow: 8, cweak: 8, cbreak: 9 };
const cdOf = (s) => s.cd ?? CDX[s.id] ?? (s.t === '必殺' ? 25 : Math.max(3, Math.round(2 + s.c / 4)));
const JOBIC = { sword: 'swords', knight: 'shield', mage: 'wand-sparkles', bow: 'crosshair', cleric: 'cross', hex: 'ghost' };
const SKIC = { spin: 'refresh-cw', guard: 'shield-check', dash: 'chevrons-right', quake: 'chevrons-down', fire: 'flame', thunder: 'zap', ice: 'snowflake', meteor: 'orbit', triple: 'arrow-big-right-dash', rain: 'cloud-rain', pierce: 'target', leap: 'undo-2', heal: 'heart-pulse', bless: 'sun', allheal: 'droplets', holy: 'sparkles', cover: 'shield-plus', taunt: 'megaphone', bash: 'shield-alert', holyblade: 'sword' };
Object.assign(SKIC, { // 増やした技のアイコン
  cross: 'x', wave: 'waves', rage: 'flame-kindling', parry: 'shield-half', whirl: 'tornado', thrust: 'zap', dragon: 'flame', hyakka: 'flower',
  wall: 'brick-wall', rush: 'move-right', mguard: 'wand', counter: 'repeat', judge: 'sun', rally: 'flag', fortress: 'castle', lance: 'sword',
  gale: 'wind', rockfall: 'mountain', mana: 'droplet', slow: 'hourglass', flare: 'flame', blizzard: 'snowflake', blackhole: 'circle-dot', stardust: 'star',
  poison: 'skull', firearrow: 'flame', snipe: 'crosshair', trap: 'link', haste: 'wind', bombarrow: 'bomb', storm: 'tornado', meteorarrow: 'star',
  regen: 'heart', barrier: 'shield', smite: 'circle', prayer: 'hand', bigheal: 'heart-pulse', banish: 'sun', angelsong: 'music', grace: 'crown',
  cslow: 'hourglass', cweak: 'trending-down', cbreak: 'shield-off', bind: 'lock', drain: 'droplet', quick: 'fast-forward', might: 'swords', fog: 'cloud-fog', ward: 'shield', chain: 'link', doom: 'skull', requiem: 'music',
});
export { JOBS, ATK, CDX, cdOf, JOBIC, SKIC };

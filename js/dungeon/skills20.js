// 役職ごとの技 20 種類（はじめの 4 つは rules.js の SKILLS。ここは 5 つ目から 16 種類）。DOM を使わない（tests からも読む）。
//   覚える Lv：TREE の順に LV_REQ（1〜4 つ目は Lv1）。覚えていない技は画面で暗く・遠い物は出さない（js/dungeon/climb.js）。
//   特殊な力（rules.js の fight() が使う）：
//     drain：与えたダメージの割合だけ自分が回復 / shield：相手（仲間）に最大 HP の割合のシールド / exec：HP 35% 未満の敵に＋割合
//     pierce：防御と守りを無視 / cleanse：悪い状態を消す / revive：倒れた仲間を HP の割合で起こす（target 'dead'）
//     quick：使ったあとゲージがこの割合から（すぐ次の番）/ bossx：大ボスに＋割合 / dispel：敵のよい状態を消す
//     selfst：自分にかける状態 / gaugeAll：仲間みんなのゲージを＋割合
//   like：見た目（動き・音）を借りる技（js/dungeon/stage3d.js の ANIM）。d は 1 行（12 字まで）
const S = (o) => o;
export const NEW_SKILLS = {
  // ---------- 剣士 ----------
  sw_cross: S({ name: '十字斬り', icon: 'lc:swords#ff8a73', d: '2回すばやく斬る', k: '物', target: 'one', pow: 0.8, hits: 2, cd: 3, like: 'dash' }),
  sw_rend: S({ name: '裂傷斬り', icon: 'lc:droplet#ff8a73', d: '斬って出血させる', k: '物', target: 'one', pow: 0.9, cd: 2, st: [['poison', 3]], like: 'dash' }),
  sw_war: S({ name: '雄たけび', icon: 'lc:megaphone#ff8a73', d: '攻撃↑すぐ動ける', target: 'self', cd: 4, selfst: [['power', 3]], quick: 0.5, like: 'guard' }),
  sw_drain: S({ name: '吸血の刃', icon: 'lc:heart#ff8a73', d: '斬って体力を吸う', k: '物', target: 'one', pow: 1.3, cd: 3, drain: 0.4, like: 'dash' }),
  sw_break: S({ name: '兜割り', icon: 'lc:shield-off#ff8a73', d: '防御を下げる一撃', k: '物', target: 'strong', pow: 1.4, cd: 3, st: [['defdown', 2]], like: 'quake' }),
  sw_whirl: S({ name: '旋風斬り', icon: 'lc:rotate-cw#ff8a73', d: '全体を2回斬る', k: '物', target: 'all', pow: 0.55, hits: 2, cd: 4, like: 'spin' }),
  sw_exec: S({ name: 'とどめの一撃', icon: 'lc:skull#ff8a73', d: '弱った敵に大ダメ', k: '物', target: 'weak', pow: 1.5, cd: 3, exec: 1.0, like: 'dash' }),
  sw_parry: S({ name: '受け流し', icon: 'lc:shield-plus#ff8a73', d: '盾をはって守る', target: 'self', cd: 4, shield: 0.25, selfst: [['guard', 2]], like: 'guard' }),
  sw_charge: S({ name: '闘気解放', icon: 'lc:flame#ff8a73', d: 'みんなの攻撃↑', target: 'allies', cd: 5, st: [['power', 2]], like: 'guard' }),
  sw_quake2: S({ name: '地割れ', icon: 'lc:hammer#ff8a73', d: '全体を鈍足に', k: '物', target: 'all', pow: 0.8, cd: 4, st: [['slow', 2]], like: 'quake' }),
  sw_slayer: S({ name: '竜殺し', icon: 'lc:sword#ffcf5a', d: 'ボスに特大ダメ', k: '物', target: 'strong', pow: 2.0, cd: 5, bossx: 0.5, like: 'quake' }),
  sw_flash: S({ name: '一閃', icon: 'lc:zap#ff8a73', d: '会心が出やすい', k: '物', target: 'one', pow: 1.6, crit: 0.3, cd: 3, quick: 0.4, like: 'dash' }),
  sw_storm: S({ name: '剣の嵐', icon: 'lc:wind#ff8a73', d: '全体を4回斬る', k: '物', target: 'all', pow: 0.45, hits: 4, cd: 5, like: 'spin' }),
  sw_last: S({ name: '背水の陣', icon: 'lc:flame#ff6a5a', d: '攻撃と速さが↑', target: 'self', cd: 6, selfst: [['power', 3], ['haste', 3]], like: 'guard' }),
  sw_pierce: S({ name: '鎧通し', icon: 'lc:crosshair#ff8a73', d: '防御を無視する', k: '物', target: 'strong', pow: 1.5, cd: 3, pierce: true, like: 'dash' }),
  sw_god: S({ name: '天地一閃', icon: 'lc:star#ffcf5a', d: '全体に大技', k: '物', target: 'all', pow: 1.5, crit: 0.2, cd: 6, like: 'quake' }),
  // ---------- 騎士 ----------
  kn_wall: S({ name: '鉄壁の盾', icon: 'lc:shield#7cb8ff', d: 'みんなにシールド', target: 'allies', cd: 4, shield: 0.12, like: 'taunt' }),
  kn_holy: S({ name: '聖なる守り', icon: 'lc:shield-plus#ffcf5a', d: '仲間に厚い盾', target: 'other', cd: 3, shield: 0.3, like: 'cover' }),
  kn_slam: S({ name: '盾突進', icon: 'lc:chevrons-right#7cb8ff', d: '突進して気絶', k: '物', target: 'one', pow: 1.2, cd: 3, st: [['stun', 1, 0.35]], like: 'bash' }),
  kn_rally: S({ name: '号令', icon: 'lc:megaphone#7cb8ff', d: 'みんなの速さ↑', target: 'allies', cd: 5, st: [['haste', 2]], like: 'taunt' }),
  kn_judge: S({ name: '裁きの剣', icon: 'lc:sword#ffcf5a', d: '敵の強化を消す', k: '魔', target: 'strong', pow: 1.5, cd: 4, dispel: true, like: 'holyblade' }),
  kn_vow: S({ name: '守護の誓い', icon: 'lc:shield#ffcf5a', d: '引きつけて盾', target: 'self', cd: 5, shield: 0.3, selfst: [['taunt', 3]], like: 'taunt' }),
  kn_cleanse: S({ name: '清めの光', icon: 'lc:sun#ffcf5a', d: '悪い状態を治す', k: '魔', target: 'allies', heal: 0.4, cd: 4, cleanse: true, like: 'taunt' }),
  kn_counter: S({ name: '反撃のかまえ', icon: 'lc:swords#7cb8ff', d: '守ってすぐ動く', target: 'self', cd: 3, selfst: [['guard', 2]], quick: 0.6, like: 'taunt' }),
  kn_lance: S({ name: '聖槍', icon: 'lc:arrow-up-right#ffcf5a', d: '守りを貫く光', k: '魔', target: 'one', pow: 1.4, cd: 3, pierce: true, like: 'holyblade' }),
  kn_fort: S({ name: '不動の構え', icon: 'lc:lock#7cb8ff', d: '大きなシールド', target: 'self', cd: 6, shield: 0.5, like: 'guard' }),
  kn_heal: S({ name: '騎士の祈り', icon: 'lc:heart#7be08a', d: '弱った仲間を回復', k: '魔', target: 'ally', heal: 1.6, cd: 3, like: 'heal' }),
  kn_break: S({ name: '盾くだき', icon: 'lc:shield-off#7cb8ff', d: '敵の防御↓', k: '物', target: 'strong', pow: 1.0, cd: 3, st: [['defdown', 3]], like: 'bash' }),
  kn_aegis: S({ name: '聖域の守り', icon: 'lc:shield-plus#7cb8ff', d: '全員を守る', target: 'allies', cd: 6, shield: 0.08, st: [['guard', 2]], like: 'taunt' }),
  kn_smite: S({ name: '聖撃', icon: 'lc:cross#ffcf5a', d: 'ボスに強い光', k: '魔', target: 'strong', pow: 2.0, cd: 5, bossx: 0.4, like: 'holyblade' }),
  kn_revive: S({ name: '救いの手', icon: 'lc:heart#ffcf5a', d: '倒れた仲間を起こす', target: 'dead', cd: 6, revive: 0.3, like: 'cover' }),
  kn_dawn: S({ name: '夜明けの剣', icon: 'lc:sun#ffcf5a', d: '全体を光で斬る', k: '魔', target: 'all', pow: 1.2, cd: 6, like: 'holyblade' }),
  // ---------- 魔法使い ----------
  mg_flare: S({ name: 'フレア', icon: 'lc:flame#ff7040', d: '燃やして毒', k: '魔', target: 'one', pow: 1.3, cd: 2, st: [['poison', 2]], like: 'fire' }),
  mg_blizz: S({ name: 'ブリザード', icon: 'lc:snowflake#8fd8ff', d: '全体を凍らせる', k: '魔', target: 'all', pow: 0.8, cd: 4, st: [['slow', 2]], like: 'ice' }),
  mg_chain: S({ name: '連鎖雷', icon: 'lc:zap#ffd84a', d: '雷が敵をつなぐ', k: '魔', target: 'all', pow: 0.5, hits: 2, cd: 4, like: 'thunder' }),
  mg_focus: S({ name: '魔力集中', icon: 'lc:sparkles#b49cff', d: '魔力を高める', target: 'self', cd: 4, selfst: [['power', 2]], quick: 0.6, like: 'bless' }),
  mg_drain: S({ name: '魔力吸収', icon: 'lc:heart#b49cff', d: '吸って体力回復', k: '魔', target: 'one', pow: 1.1, cd: 3, drain: 0.5, like: 'atk_mage' }),
  mg_barrier: S({ name: '魔法障壁', icon: 'lc:shield#b49cff', d: 'みんなにシールド', target: 'allies', cd: 5, shield: 0.1, like: 'bless' }),
  mg_inferno: S({ name: '業火', icon: 'lc:flame#ff5a2a', d: '巨大な火の玉', k: '魔', target: 'strong', pow: 2.2, cd: 5, like: 'fire' }),
  mg_frost: S({ name: '氷結', icon: 'lc:snowflake#8fd8ff', d: '凍らせて止める', k: '魔', target: 'strong', pow: 0.8, cd: 4, st: [['stun', 1, 0.6]], like: 'ice' }),
  mg_spark: S({ name: 'スパーク', icon: 'lc:zap#ffd84a', d: '弱った敵を撃つ', k: '魔', target: 'weak', pow: 1.2, cd: 2, exec: 0.8, like: 'thunder' }),
  mg_haste: S({ name: '加速の呪文', icon: 'lc:wind#8fd8ff', d: 'みんなの速さ↑', target: 'allies', cd: 5, st: [['haste', 2]], like: 'bless' }),
  mg_arcane: S({ name: '魔弾の嵐', icon: 'lc:wand#b49cff', d: '魔弾を5発撃つ', k: '魔', target: 'one', pow: 0.4, hits: 5, cd: 4, like: 'atk_mage' }),
  mg_quake: S({ name: '大地の怒り', icon: 'lc:hammer#d0a070', d: '全体の防御↓', k: '魔', target: 'all', pow: 1.0, cd: 5, st: [['defdown', 1]], like: 'meteor' }),
  mg_dispel: S({ name: '解呪', icon: 'lc:sparkles#ffd84a', d: '敵の強化を消す', k: '魔', target: 'strong', pow: 0.6, cd: 3, dispel: true, like: 'thunder' }),
  mg_nova: S({ name: '星くず', icon: 'lc:star#ffd84a', d: '星が3回ふる', k: '魔', target: 'all', pow: 0.6, hits: 3, cd: 6, like: 'meteor' }),
  mg_time: S({ name: '時の魔法', icon: 'lc:moon#b49cff', d: 'みんなの番が早く', target: 'allies', cd: 6, gaugeAll: 0.5, like: 'bless' }),
  mg_ult: S({ name: '天地崩壊', icon: 'lc:meteor#ff5a2a', d: '最強の大魔法', k: '魔', target: 'all', pow: 1.8, cd: 7, like: 'meteor' }),
  // ---------- 弓使い ----------
  bw_poison: S({ name: '毒矢', icon: 'lc:droplet#86e85a', d: '毒をぬった矢', k: '物', target: 'one', pow: 0.8, cd: 2, st: [['poison', 3]], like: 'triple' }),
  bw_snare: S({ name: '足止めの矢', icon: 'lc:snail#8be08f', d: '敵を鈍足に', k: '物', target: 'strong', pow: 0.7, cd: 3, st: [['slow', 2]], like: 'pierce' }),
  bw_quick: S({ name: '早撃ち', icon: 'lc:wind#8be08f', d: '撃ってすぐ動く', k: '物', target: 'one', pow: 0.9, cd: 2, quick: 0.6, like: 'triple' }),
  bw_eagle: S({ name: '鷹の一矢', icon: 'lc:eye#8be08f', d: '会心がとても出る', k: '物', target: 'weak', pow: 1.4, crit: 0.4, cd: 3, like: 'pierce' }),
  bw_volley: S({ name: '一斉射撃', icon: 'lc:triple#8be08f', d: '全体に2回撃つ', k: '物', target: 'all', pow: 0.45, hits: 2, cd: 3, like: 'rain' }),
  bw_mark: S({ name: '狙いの印', icon: 'lc:crosshair#ffd84a', d: '敵の防御↓', k: '物', target: 'strong', pow: 0.4, cd: 3, st: [['defdown', 3]], like: 'pierce' }),
  bw_heart: S({ name: '心臓撃ち', icon: 'lc:heart#ff8a73', d: '弱った敵を仕留める', k: '物', target: 'weak', pow: 1.4, cd: 4, exec: 1.2, like: 'pierce' }),
  bw_wind: S({ name: '追い風', icon: 'lc:wind#8fd8ff', d: 'みんなの速さ↑', target: 'allies', cd: 5, st: [['haste', 2]], like: 'leap' }),
  bw_burst: S({ name: '炸裂矢', icon: 'lc:flame#ff7040', d: '当たって爆発する', k: '物', target: 'all', pow: 0.9, cd: 4, like: 'rain' }),
  bw_stun: S({ name: '眉間撃ち', icon: 'lc:star#8be08f', d: '撃って気絶させる', k: '物', target: 'one', pow: 0.9, cd: 3, st: [['stun', 1, 0.5]], like: 'pierce' }),
  bw_storm: S({ name: '矢の嵐', icon: 'lc:cloud-rain#8be08f', d: '矢が4回ふる', k: '物', target: 'all', pow: 0.35, hits: 4, cd: 5, like: 'rain' }),
  bw_pierce2: S({ name: '貫通矢', icon: 'lc:arrow-up-right#8be08f', d: '防御を無視する', k: '物', target: 'strong', pow: 1.6, cd: 3, pierce: true, like: 'pierce' }),
  bw_drain: S({ name: '生命の矢', icon: 'lc:heart#7be08a', d: '撃って体力を吸う', k: '物', target: 'one', pow: 1.1, cd: 3, drain: 0.5, like: 'triple' }),
  bw_hunt: S({ name: '大物狩り', icon: 'lc:crosshair#ffcf5a', d: 'ボスに特大ダメ', k: '物', target: 'strong', pow: 1.9, cd: 5, bossx: 0.5, like: 'pierce' }),
  bw_hide: S({ name: '身かわし', icon: 'lc:arrow-big-up#8be08f', d: 'かわして身を守る', target: 'self', cd: 4, shield: 0.3, quick: 0.5, like: 'leap' }),
  bw_star: S({ name: '流星の矢', icon: 'lc:star#ffd84a', d: '光の矢がふる', k: '物', target: 'all', pow: 1.4, crit: 0.2, cd: 6, like: 'rain' }),
  // ---------- 僧侶 ----------
  cl_cure: S({ name: 'キュア', icon: 'lc:heart#7be08a', d: '回復して状態を治す', k: '魔', target: 'ally', heal: 1.6, cd: 2, cleanse: true, like: 'heal' }),
  cl_shield: S({ name: '光の盾', icon: 'lc:shield-plus#ffcf5a', d: '仲間に光の盾', target: 'other', cd: 3, shield: 0.3, like: 'bless' }),
  cl_regen: S({ name: '祈りの風', icon: 'lc:wind#7be08a', d: 'みんなを少し回復', k: '魔', target: 'allies', heal: 0.6, cd: 3, like: 'allheal' }),
  cl_smite: S({ name: '聖光', icon: 'lc:sun#ffcf5a', d: '光で敵を撃つ', k: '魔', target: 'strong', pow: 1.3, cd: 2, like: 'holy' }),
  cl_haste: S({ name: '天の恵み', icon: 'lc:wind#ffcf5a', d: 'みんなの速さ↑', target: 'allies', cd: 5, st: [['haste', 2]], like: 'bless' }),
  cl_revive: S({ name: 'リザレクト', icon: 'lc:sparkles#7be08a', d: '倒れた仲間を起こす', target: 'dead', cd: 5, revive: 0.5, like: 'heal' }),
  cl_barrier: S({ name: '聖なる結界', icon: 'lc:shield#ffcf5a', d: 'みんなにシールド', target: 'allies', cd: 5, shield: 0.15, like: 'bless' }),
  cl_purify: S({ name: '浄化', icon: 'lc:sparkles#ffcf5a', d: '悪い状態を治す', target: 'allies', cd: 4, cleanse: true, like: 'bless' }),
  cl_bigheal: S({ name: 'ハイヒール', icon: 'lc:heart#5ad86e', d: '大きく回復する', k: '魔', target: 'ally', heal: 3.6, cd: 4, like: 'heal' }),
  cl_judge: S({ name: '審判の光', icon: 'lc:cross#ffcf5a', d: '敵の強化を消す', k: '魔', target: 'all', pow: 0.8, cd: 4, dispel: true, like: 'holy' }),
  cl_guard: S({ name: '守護の祈り', icon: 'lc:shield#7be08a', d: '受けるダメージ↓', target: 'allies', cd: 5, st: [['guard', 2]], like: 'bless' }),
  cl_drain: S({ name: '光の恵み', icon: 'lc:sun#7be08a', d: '撃って体力回復', k: '魔', target: 'one', pow: 1.0, cd: 3, drain: 0.8, like: 'atk_cleric' }),
  cl_stun: S({ name: '閃光', icon: 'lc:star#ffcf5a', d: 'まぶしくて気絶', k: '魔', target: 'strong', pow: 0.5, cd: 4, st: [['stun', 1, 0.5]], like: 'holy' }),
  cl_sanct: S({ name: '聖域', icon: 'lc:cloud-rain#5ad86e', d: 'みんなを大回復', k: '魔', target: 'allies', heal: 1.4, cd: 6, like: 'allheal' }),
  cl_time: S({ name: '天使の加護', icon: 'lc:moon#ffcf5a', d: '番を早めて守る', target: 'allies', cd: 6, gaugeAll: 0.35, shield: 0.06, like: 'bless' }),
  cl_god: S({ name: '神の裁き', icon: 'lc:cross#fff0a0', d: '光の柱が落ちる', k: '魔', target: 'all', pow: 1.6, cd: 7, like: 'holy' }),
  // ---------- 呪術師 ----------
  hx_poison: S({ name: '毒の呪い', icon: 'lc:droplet#86e85a', d: '長く毒にする', k: '魔', target: 'strong', pow: 0.4, cd: 2, st: [['poison', 4]], like: 'cslow' }),
  hx_drain: S({ name: '命吸い', icon: 'lc:heart#c08aff', d: '体力を吸いとる', k: '魔', target: 'one', pow: 1.0, cd: 3, drain: 0.6, like: 'atk_hex' }),
  hx_mass: S({ name: '呪いの霧', icon: 'lc:trending-down#c08aff', d: '全体の攻撃↓', k: '魔', target: 'all', pow: 0.4, cd: 4, st: [['atkdown', 2]], like: 'cweak' }),
  hx_rot: S({ name: '腐食', icon: 'lc:shield-off#c08aff', d: '全体の防御↓', k: '魔', target: 'all', pow: 0.4, cd: 4, st: [['defdown', 2]], like: 'cbreak' }),
  hx_doom: S({ name: '死の宣告', icon: 'lc:skull#ff6a5a', d: '弱った敵を倒す', k: '魔', target: 'weak', pow: 1.2, cd: 4, exec: 1.5, like: 'bind' }),
  hx_dispel: S({ name: '呪縛解き', icon: 'lc:lock#c08aff', d: '敵の強化を消す', k: '魔', target: 'strong', pow: 0.5, cd: 3, dispel: true, like: 'cbreak' }),
  hx_fear: S({ name: '恐怖', icon: 'lc:snail#c08aff', d: '全体を鈍足に', k: '魔', target: 'all', pow: 0.2, cd: 4, st: [['slow', 2]], like: 'cslow' }),
  hx_pact: S({ name: '血の契約', icon: 'lc:flame#c08aff', d: '攻撃↑すぐ動く', target: 'self', cd: 4, selfst: [['power', 3]], quick: 0.5, like: 'cweak' }),
  hx_plague: S({ name: '疫病', icon: 'lc:droplet#c08aff', d: '全体を毒にする', k: '魔', target: 'all', pow: 0.3, cd: 5, st: [['poison', 3]], like: 'cslow' }),
  hx_hex: S({ name: '魔封じ', icon: 'lc:lock#ff8aff', d: '敵を止めやすい', k: '魔', target: 'strong', pow: 0.3, cd: 5, st: [['stun', 1, 0.7]], like: 'bind' }),
  hx_soul: S({ name: '魂の鎖', icon: 'lc:web#c08aff', d: 'ボスに強い呪い', k: '魔', target: 'strong', pow: 1.4, cd: 4, bossx: 0.4, like: 'bind' }),
  hx_ward: S({ name: '闇の守り', icon: 'lc:shield#c08aff', d: 'みんなにシールド', target: 'allies', cd: 5, shield: 0.1, like: 'cweak' }),
  hx_shadow: S({ name: '影の刃', icon: 'lc:claw#c08aff', d: '影で3回斬る', k: '魔', target: 'one', pow: 0.5, hits: 3, cd: 3, like: 'atk_hex' }),
  hx_curse: S({ name: '大呪', icon: 'lc:skull#c08aff', d: '攻撃と防御↓', k: '魔', target: 'strong', pow: 0.5, cd: 5, st: [['atkdown', 3], ['defdown', 3]], like: 'cbreak' }),
  hx_reap: S({ name: '死神の鎌', icon: 'lc:moon#c08aff', d: '全体から吸う', k: '魔', target: 'all', pow: 1.0, cd: 6, drain: 0.2, like: 'bind' }),
  hx_end: S({ name: '終焉', icon: 'lc:eye#c08aff', d: '闇がすべてを包む', k: '魔', target: 'all', pow: 1.5, cd: 7, like: 'bind' }),
  // ---------- 足した技（12/12：呼び出し・回復・弱体・守り・修行の型が足りない役職へ。各役職 24 種に） ----------
  //   pet：呼び出し（自分の番のはじめに、呼んだ仲間も攻撃。pet は攻撃の何倍か。selfst の pet の番数だけ）
  sw_spirit: S({ name: '剣霊よび', icon: 'lc:sparkles#ff8a73', d: '剣の霊が一緒に斬る', target: 'self', cd: 5, pet: 0.5, selfst: [['pet', 4]], like: 'guard' }),
  sw_mend: S({ name: '気合いの手当', icon: 'lc:heart#7be08a', d: '自分を回復する', k: '物', target: 'self', heal: 1.4, cd: 4, like: 'guard' }),
  sw_kata: S({ name: '型稽古', icon: 'lc:hammer#ff8a73', d: '守って攻撃↑', target: 'self', cd: 4, selfst: [['power', 2], ['guard', 2]], like: 'guard' }),
  sw_taunt: S({ name: '挑発の構え', icon: 'lc:megaphone#ff8a73', d: '引きつけて守る', target: 'self', cd: 4, selfst: [['taunt', 2], ['guard', 2]], like: 'guard' }),
  kn_steed: S({ name: '聖獣よび', icon: 'lc:sparkles#ffcf5a', d: '聖獣が一緒に戦う', target: 'self', cd: 5, pet: 0.5, selfst: [['pet', 4]], like: 'taunt' }),
  kn_awe: S({ name: '威圧', icon: 'lc:trending-down#7cb8ff', d: '全体の攻撃↓', k: '物', target: 'all', pow: 0.3, cd: 4, st: [['atkdown', 2]], like: 'taunt' }),
  kn_mend: S({ name: '応急手当', icon: 'lc:heart#7be08a', d: 'みんなを少し回復', k: '魔', target: 'allies', heal: 0.5, cd: 4, like: 'heal' }),
  kn_kata: S({ name: '型稽古', icon: 'lc:hammer#7cb8ff', d: '守って攻撃↑', target: 'self', cd: 4, selfst: [['power', 2], ['guard', 2]], like: 'guard' }),
  mg_fam: S({ name: '使い魔よび', icon: 'lc:sparkles#b49cff', d: '使い魔が魔弾を撃つ', target: 'self', cd: 5, pet: 0.55, selfst: [['pet', 4]], like: 'bless' }),
  mg_aqua: S({ name: '癒しの水', icon: 'lc:droplet#7be08a', d: '弱った仲間を回復', k: '魔', target: 'ally', heal: 1.6, cd: 3, like: 'heal' }),
  mg_weak: S({ name: '虚弱の呪文', icon: 'lc:trending-down#b49cff', d: '全体の攻撃↓', k: '魔', target: 'all', pow: 0.3, cd: 4, st: [['atkdown', 2]], like: 'bless' }),
  mg_armor: S({ name: '魔法の鎧', icon: 'lc:shield#b49cff', d: 'みんなの守り↑', target: 'allies', cd: 5, st: [['guard', 2]], like: 'bless' }),
  bw_falcon: S({ name: '鷹よび', icon: 'lc:sparkles#8be08f', d: '鷹が一緒に攻める', target: 'self', cd: 5, pet: 0.5, selfst: [['pet', 4]], like: 'leap' }),
  bw_herb: S({ name: '薬草', icon: 'lc:heart#7be08a', d: '弱った仲間を回復', k: '物', target: 'ally', heal: 1.4, cd: 3, like: 'heal' }),
  bw_trap: S({ name: 'わな', icon: 'lc:lock#8be08f', d: '足止めして止める', k: '物', target: 'strong', pow: 0.5, cd: 4, st: [['slow', 2], ['stun', 1, 0.4]], like: 'pierce' }),
  bw_cheer: S({ name: '援護射撃', icon: 'lc:megaphone#8be08f', d: 'みんなの攻撃↑', target: 'allies', cd: 5, st: [['power', 2]], like: 'leap' }),
  cl_angel: S({ name: '守護天使よび', icon: 'lc:sparkles#ffcf5a', d: '天使が光で攻める', target: 'self', cd: 5, pet: 0.5, selfst: [['pet', 4]], like: 'bless' }),
  cl_weak: S({ name: '戒めの光', icon: 'lc:trending-down#ffcf5a', d: '全体の攻撃↓', k: '魔', target: 'all', pow: 0.3, cd: 4, st: [['atkdown', 2]], like: 'holy' }),
  cl_bell: S({ name: '祝福の鐘', icon: 'lc:sun#ffcf5a', d: 'みんなの攻撃↑', target: 'allies', cd: 5, st: [['power', 2]], like: 'bless' }),
  cl_armor: S({ name: '光の鎧', icon: 'lc:shield#ffcf5a', d: '自分に厚い盾', target: 'self', cd: 4, shield: 0.35, like: 'bless' }),
  hx_imp: S({ name: '小鬼よび', icon: 'lc:sparkles#c08aff', d: '小鬼が一緒に攻める', target: 'self', cd: 5, pet: 0.5, selfst: [['pet', 4]], like: 'cweak' }),
  hx_mend: S({ name: '闇の癒し', icon: 'lc:heart#c08aff', d: 'みんなを少し回復', k: '魔', target: 'allies', heal: 0.5, cd: 4, like: 'cweak' }),
  hx_mirror: S({ name: '呪い返し', icon: 'lc:shield#c08aff', d: '守ってシールド', target: 'self', cd: 4, shield: 0.25, selfst: [['guard', 2]], like: 'cweak' }),
  hx_silence: S({ name: '沈黙', icon: 'lc:lock#c08aff', d: '敵全体の強化を消す', k: '魔', target: 'all', pow: 0.3, cd: 4, dispel: true, like: 'cbreak' }),
};

// 役職ごとの 24 の技（はじめの 4 つは今までの技）。この順に覚える
export const TREE = {
  sword: ['dash', 'spin', 'guard', 'quake', 'sw_kata', 'sw_cross', 'sw_rend', 'sw_mend', 'sw_war', 'sw_drain', 'sw_break', 'sw_taunt', 'sw_whirl', 'sw_exec', 'sw_parry', 'sw_charge', 'sw_spirit', 'sw_quake2', 'sw_slayer', 'sw_flash', 'sw_storm', 'sw_last', 'sw_pierce', 'sw_god'],
  knight: ['bash', 'taunt', 'cover', 'holyblade', 'kn_kata', 'kn_wall', 'kn_holy', 'kn_mend', 'kn_slam', 'kn_rally', 'kn_judge', 'kn_awe', 'kn_vow', 'kn_cleanse', 'kn_counter', 'kn_lance', 'kn_steed', 'kn_fort', 'kn_heal', 'kn_break', 'kn_aegis', 'kn_smite', 'kn_revive', 'kn_dawn'],
  mage: ['fire', 'ice', 'thunder', 'meteor', 'mg_flare', 'mg_aqua', 'mg_blizz', 'mg_chain', 'mg_weak', 'mg_focus', 'mg_drain', 'mg_barrier', 'mg_armor', 'mg_inferno', 'mg_frost', 'mg_spark', 'mg_fam', 'mg_haste', 'mg_arcane', 'mg_quake', 'mg_dispel', 'mg_nova', 'mg_time', 'mg_ult'],
  bow: ['triple', 'pierce', 'rain', 'leap', 'bw_poison', 'bw_herb', 'bw_snare', 'bw_quick', 'bw_trap', 'bw_eagle', 'bw_volley', 'bw_mark', 'bw_cheer', 'bw_heart', 'bw_wind', 'bw_burst', 'bw_falcon', 'bw_stun', 'bw_storm', 'bw_pierce2', 'bw_drain', 'bw_hunt', 'bw_hide', 'bw_star'],
  cleric: ['heal', 'holy', 'bless', 'allheal', 'cl_cure', 'cl_armor', 'cl_shield', 'cl_regen', 'cl_weak', 'cl_smite', 'cl_haste', 'cl_revive', 'cl_bell', 'cl_barrier', 'cl_purify', 'cl_bigheal', 'cl_angel', 'cl_judge', 'cl_guard', 'cl_drain', 'cl_stun', 'cl_sanct', 'cl_time', 'cl_god'],
  hex: ['cweak', 'cbreak', 'cslow', 'bind', 'hx_poison', 'hx_mend', 'hx_drain', 'hx_mass', 'hx_mirror', 'hx_rot', 'hx_doom', 'hx_dispel', 'hx_silence', 'hx_fear', 'hx_pact', 'hx_plague', 'hx_imp', 'hx_hex', 'hx_soul', 'hx_ward', 'hx_shadow', 'hx_curse', 'hx_reap', 'hx_end'],
};
// 覚える Lv（TREE の順。役職 Lv の上限は 50）
export const LV_REQ = [1, 1, 1, 1, 2, 3, 5, 6, 7, 9, 11, 12, 14, 16, 18, 20, 22, 24, 27, 30, 34, 38, 44, 50]; // 24 種（12/12 に 4 つ足した）
export const lvReq = (job, sk) => { const i = (TREE[job] || []).indexOf(sk); return i < 0 ? 99 : LV_REQ[i]; };
export const learned = (job, lv) => (TREE[job] || []).filter((s, i) => LV_REQ[i] <= lv);
// おすすめ（強い順）：覚えている中から上の 2 つを入れる
export const REC = {
  sword: ['sw_god', 'sw_slayer', 'sw_storm', 'sw_whirl', 'sw_flash', 'sw_drain', 'sw_cross', 'dash', 'spin'],
  knight: ['kn_aegis', 'kn_wall', 'kn_vow', 'kn_holy', 'kn_slam', 'taunt', 'bash'],
  mage: ['mg_ult', 'mg_nova', 'mg_inferno', 'mg_chain', 'mg_blizz', 'mg_flare', 'fire', 'ice'],
  bow: ['bw_star', 'bw_hunt', 'bw_storm', 'bw_volley', 'bw_eagle', 'bw_poison', 'triple', 'pierce'],
  cleric: ['cl_sanct', 'cl_bigheal', 'cl_barrier', 'cl_regen', 'cl_cure', 'heal', 'allheal'],
  hex: ['hx_curse', 'hx_soul', 'hx_doom', 'hx_rot', 'hx_mass', 'hx_drain', 'cbreak', 'cweak'],
};
export const recSkills = (job, lv, n = 2) => { const have = learned(job, lv); const out = (REC[job] || []).filter((s) => have.includes(s)).slice(0, n); for (const s of have) if (out.length < n && !out.includes(s)) out.push(s); return out; };

// 敵（大ボス・レイドのボス）の技。見た目に合う技だけ（泥は洞窟のぬしだけ）。動き・飾り・音は js/dungeon/stage3d.js の ANIM と perform()
export const FOE_SKILLS = {
  // 闇の大コウモリ
  kyuuketsu: { name: '吸血', icon: 'lc:heart#c8b0ff', d: 'かみついて吸う', target: 'one', pow: 1.2, cd: 2, drain: 0.5 },
  chouonpa: { name: '超音波', icon: 'lc:wind#c8b0ff', d: '全体を鈍足に', target: 'all', pow: 0.6, cd: 3, st: [['slow', 2]] },
  // 大王スライム
  sl_spit: { name: 'スライム玉', icon: 'lc:droplet#8adf6a', d: 'ねばる玉を飛ばす', target: 'one', pow: 1.0, cd: 0 },
  noshikakari: { name: 'のしかかり', icon: 'lc:hammer#8adf6a', d: '重くのしかかる', target: 'one', pow: 2.0, cd: 3 },
  nenneki: { name: 'ねばねば', icon: 'lc:droplet#8adf6a', d: '全体を鈍足に', target: 'all', pow: 0.5, cd: 3, st: [['slow', 2]] },
  // 深淵のファラオ
  tsue: { name: '杖の一撃', icon: 'lc:wand#e0c060', d: '杖でなぐる', target: 'one', pow: 1.0, cd: 0 },
  ph_ray: { name: '呪いの光', icon: 'lc:eye#e0c060', d: '杖から呪いの光', target: 'strong', pow: 1.6, cd: 3, st: [['atkdown', 2]] },
  noroi_o: { name: '王の呪い', icon: 'lc:skull#e0c060', d: '全体の攻撃↓', target: 'all', pow: 0.6, cd: 3, st: [['atkdown', 2]] },
  sunaarashi: { name: '砂嵐', icon: 'lc:wind#e0c060', d: '全体に砂嵐', target: 'all', pow: 0.9, cd: 3 },
  // 業火の巨人・氷獄の雪鬼
  kk_hit: { name: 'わらの反撃', icon: 'lc:hammer#c8a058', d: 'かかしがはね返す', target: 'one', pow: 0.6, cd: 0 },
  kobushi: { name: 'こぶし', icon: 'lc:hammer#d4d8e4', d: '力いっぱいなぐる', target: 'one', pow: 1.0, cd: 0 },
  kaen: { name: '火炎', icon: 'lc:flame#ff6a1a', d: '全体を焼く', target: 'all', pow: 1.0, cd: 3, st: [['poison', 2]] },
  ot_roar: { name: 'おたけび', icon: 'lc:megaphone#ff6a1a', d: '仲間の攻撃↑', target: 'allies', cd: 4, st: [['power', 2]] },
  hyouga: { name: '氷河', icon: 'lc:snowflake#9ad8ff', d: '全体を凍らせる', target: 'all', pow: 0.8, cd: 3, st: [['slow', 2]] },
  // 毒沼の大蛇
  dokuga2: { name: '大毒牙', icon: 'lc:droplet#86e85a', d: '強い毒のきば', target: 'one', pow: 1.5, cd: 2, st: [['poison', 3]] },
  dokumist: { name: '毒の霧', icon: 'lc:cloud-rain#86e85a', d: '全体を毒にする', target: 'all', pow: 0.4, cd: 3, st: [['poison', 2]] },
  shime: { name: 'しめつけ', icon: 'lc:rotate-cw#86e85a', d: '巻きついて止める', target: 'strong', pow: 1.2, cd: 3, st: [['stun', 1, 0.35]] },
  // 七色の魔眼（と目玉の分身）
  ey_glare: { name: 'にらみの光線', icon: 'lc:eye#ff4a6a', d: '目から光線', target: 'one', pow: 1.0, cd: 0 },
  ey_blink: { name: 'まばたきの呪い', icon: 'lc:moon#c08aff', d: '全体の攻撃↓', target: 'all', pow: 0.5, cd: 3, st: [['atkdown', 2]] },
  ey_stop: { name: '止めの視線', icon: 'lc:lock#c08aff', d: '見つめて動きを止める', target: 'strong', pow: 0.4, cd: 4, st: [['stun', 1, 0.6]] },
  ey_prism: { name: '七色の光', icon: 'lc:sparkles#ffd84a', d: '4色の光の玉', target: 'all', pow: 0.9, cd: 3 },
  // 天翼の守護者（と光の使い）
  an_lance: { name: '光の槍', icon: 'lc:arrow-up-right#fff0a0', d: '光の槍で貫く', target: 'one', pow: 1.1, cd: 0 },
  an_wind: { name: '翼の風', icon: 'lc:wind#fff0a0', d: '羽ばたきの風', target: 'all', pow: 0.9, cd: 3 },
  an_judge: { name: '聖なる裁き', icon: 'lc:sun#fff0a0', d: '天から光の柱', target: 'all', pow: 1.1, cd: 4 },
  an_shield: { name: '光の盾', icon: 'lc:shield#fff0a0', d: '光の盾で守る', target: 'allies', cd: 5, shield: 0.08 },
};

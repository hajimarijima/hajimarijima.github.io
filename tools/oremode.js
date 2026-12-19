'use strict';
// 鉱石を掘った時の持ち方（v.oreMode）。島の倉庫に入れる選び方（'chest'）はなくした（2026-12-11）。
//   掘った鉱石はいつも自分の持ち物（鉱石袋）に入る。前に倉庫を選んだ人（v.oreMode が 'chest' のまま・web の 'storage'）も自分で持つ扱い。
//   村人のデータの oreMode は書きかえずに残す（modeOf がいつも 'keep' を返す）。「鉱石 倉庫」のコメントは読まない。
//   変え方は 2 つ。新しい方が勝つ（v.oreAt に、使った設定の時刻を残す。同じコメント・古い設定は 2 回使わない）。
//   1) コメント「鉱石 自分」「鉱石は自分で持つ」（「鉱石 倉庫」「鉱石：チェスト」は今は読まない。仕事の変更 tools/jobs.js と同じ読み方。「住みたい」のコメントは読まない）
//   2) web の設定（me.html → Worker /me/settings → tools/play.js pull → data/inbox/play.json の settings）。web は 'self' / 'storage' で持つ
//   web の設定の誕生日（birthday 'MM-DD'）もここで入れる（v.profileAt より新しい時だけ。コメントで書いた誕生日と同じ扱い）
const P = require('./people');

const WORDS = ['鉱石', 'こうせき', '鉱物'];
const KEEP_W = ['自分で持つ', '自分', 'じぶん', '持つ', 'もつ', '手持ち', '持ち物'];
const CHEST_W = ['倉庫', 'そうこ', 'チェスト', 'ちぇすと', 'みんな', '島'];
const WEB = { self: 'keep', storage: 'keep' }; // 倉庫（storage）を選んでいた人も自分で持つ
const MODE_JA = { keep: '自分で持つ', chest: '自分で持つ' };
const modeOf = () => 'keep'; // いつも自分で持つ

// 1 つのコメントから 'keep' を読む。なければ（倉庫のコメントも）null
function parseOreMode(text) {
  const t = P.norm(text);
  if (!t) return null;
  for (const w of WORDS) {
    const i = t.indexOf(w);
    if (i < 0) continue;
    const after = t.slice(i + w.length).replace(/^\s*(?:は|を|の|:|=|→|->|ー|、)?\s*/, '').slice(0, 8);
    const hit = (list) => list.some((x) => after.startsWith(x));
    if (hit(KEEP_W)) return 'keep';
    if (hit(CHEST_W)) return null; // 倉庫はなくしたので読まない
  }
  return null;
}

function setMode(S, v, mode, atMs, { day, date, how }) {
  v.oreAt = new Date(atMs).toISOString();
  if (modeOf(v) === mode && v.oreMode) return false;
  const was = v.oreMode ? modeOf(v) : null;
  v.oreMode = mode;
  if (was && S.history) S.history.push({ day, date, type: 'event', kind: 'ore', text: `${v.display}さんが、掘った鉱石を${MODE_JA[mode]}ことにした。`, who: [v.key], how });
  return true;
}

// コメントで変える。戻り値：変えた [{ v, mode }]
function applyOreComments(S, comments, { day = 0, date = '', owners = [] } = {}) {
  const out = [];
  const ex = new Set((owners || []).map((s) => String(s).toLowerCase()));
  const list = (comments || [])
    .filter((c) => c && c.text && !P.isJoin(c.text, S.config && S.config.joinWord))
    .map((c) => ({ c, t: Date.parse(c.timestamp), u: P.commentUser(c), mode: parseOreMode(c.text) }))
    .filter((x) => x.mode && Number.isFinite(x.t) && (x.u.igId || x.u.username) && !ex.has(P.norm(x.u.username).toLowerCase()))
    .sort((a, b) => a.t - b.t);
  for (const x of list) {
    const v = P.findVillager(S.villagers, x.u);
    if (!v || v.left) continue;
    if (v.oreAt && Date.parse(v.oreAt) >= x.t) continue; // もう読んだコメント・もっと新しい設定がある
    if (setMode(S, v, x.mode, x.t, { day, date, how: 'comment' })) out.push({ v, mode: x.mode });
  }
  return out;
}

// play.json の settings（{ 村人の key: { oreMode: 'self'|'storage', oreAt|at, birthday, birthdayAt|at } }）を村人に入れる
function applyPlaySettings(S, settings, { day = 0, date = '' } = {}) {
  const out = { ore: [], birthday: [], food: [], mbti: [], gender: [], look: [], cls: [], chara: [] };
  for (const [k, s] of Object.entries(settings || {})) {
    const v = (S.villagers || []).find((x) => x.key === k);
    if (!v || v.left || !s) continue;
    const oreT = Date.parse(s.oreAt || s.at);
    if (WEB[s.oreMode] && Number.isFinite(oreT) && !(v.oreAt && Date.parse(v.oreAt) >= oreT)) {
      if (setMode(S, v, WEB[s.oreMode], oreT, { day, date, how: 'web' })) out.ore.push({ v, mode: WEB[s.oreMode] });
    }
    const p0 = v.profileAt ? Date.parse(v.profileAt) : NaN; // この人の設定を入れる前の時刻（同じ日に食べ物・MBTI・性別をいっしょに変えても、先に入れた項目で後の項目を捨てないように）
    const bdT = Date.parse(s.birthdayAt || s.at);
    if (/^\d{2}-\d{2}$/.test(s.birthday || '') && Number.isFinite(bdT) && !(v.profileAt && Date.parse(v.profileAt) >= bdT)) {
      if (v.birthday !== s.birthday) { v.birthday = s.birthday; out.birthday.push(v); }
      v.profileAt = new Date(bdT).toISOString();
    }
    // 好きな食べ物・MBTI（自分の村人のページの設定）。コメントで書いた方が新しければそちらを使う（profileAt で比べる。誕生日と同じ）
    const foodT = Date.parse(s.foodAt || s.at);
    if (typeof s.food === 'string' && require('../js/profile-fields.js').inChoices('food', s.food) && Number.isFinite(foodT) && !(p0 > foodT)) {
      if (!v.profile || v.profile.food !== s.food) { v.profile = { ...(v.profile || {}), food: s.food }; out.food.push(v); }
      if (!v.profileAt || Date.parse(v.profileAt) < foodT) v.profileAt = new Date(foodT).toISOString();
    }
    const mbT = Date.parse(s.mbtiAt || s.at);
    if (/^[EI][NS][TF][JP]$/.test(s.mbti || '') && Number.isFinite(mbT) && !(p0 > mbT)) {
      if (v.mbti !== s.mbti) { v.mbti = s.mbti; delete v.mbtiAT; out.mbti.push(v); }
      if (!v.profileAt || Date.parse(v.profileAt) < mbT) v.profileAt = new Date(mbT).toISOString();
    }
    // 性別（遊ぶの画面の設定）。コメントの「性別 〜」より新しい時だけ。スキンの体の種類も DM と同じ決まり（fitGenderSkin）で合わせる
    const gT = Date.parse(s.genderAt || s.at);
    if (['m', 'f', 's'].includes(s.gender) && Number.isFinite(gT) && !(p0 > gT)) {
      let ch = false;
      if (v.gender !== s.gender) { v.gender = s.gender; ch = true; }
      if (P.fitGenderSkin(v)) ch = true;
      if (ch) out.gender.push(v);
      if (!v.profileAt || Date.parse(v.profileAt) < gT) v.profileAt = new Date(gT).toISOString();
    }
    // 見た目を変えた所（自分の村人のページの「見た目を変える」）。服・体の種類・シードは今のまま、opt だけ入れる。{} はもとの見た目に戻す
    //   細かい値の決まりは js/skingen.js の cleanLookOpt（表にない値は絵を作る時に捨てる）。ここでは形だけ見る
    const lkT = Date.parse(s.lookAt || s.at);
    if (s.look && typeof s.look === 'object' && Number.isFinite(lkT) && !(v.lookAt && Date.parse(v.lookAt) >= lkT)) {
      const opt = {};
      for (const [k, x] of Object.entries(s.look)) if (LOOK_KEYS.includes(k) && ((typeof x === 'string' && /^[a-z]{1,10}$/.test(x)) || (Number.isInteger(x) && x >= -1 && x <= 11))) opt[k] = x;
      const base = v.look || { body: v.skinBody || 'none', seed: v.skin || 0 };
      const nw = { body: base.body, seed: base.seed, ...(Object.keys(opt).length ? { opt } : {}) };
      if (JSON.stringify(v.look || null) !== JSON.stringify(nw) && (v.look || nw.opt)) { v.look = nw; out.look.push(v); }
      v.lookAt = new Date(lkT).toISOString();
    }
    // キャラクターを作る（chara.html。受け口の settings.chara）：好きなこと（hobbies）・なりたい職業（wantJob）・ひとこと（message）を村人のプロフィールへ。
    //   一覧（js/choices.json・config.profileFields）にある物だけ。誕生日を公開しない人は bdHidden（村人のページに出さない）
    const ch = s.chara, chT = ch && Date.parse(ch.at);
    if (ch && typeof ch === 'object' && Number.isFinite(chT) && !(v.charaAt && Date.parse(v.charaAt) >= chT)) {
      const PF = require('../js/profile-fields.js');
      const jobs = ((((S.config || {}).profileFields) || []).find((f) => f && f.id === 'wantJob') || {}).options || ['伐採', '採掘', '農業', '漁業', '牧場', '建築', '商い'];
      const hb = (Array.isArray(ch.hobbies) ? ch.hobbies : []).filter((h) => PF.inChoices('hobby', h)).slice(0, 3);
      const p = { ...(v.profile || {}) };
      if (hb.length) { p.hobby = hb[0]; p.hobbies = hb; } else { delete p.hobbies; }
      if (jobs.includes(ch.job)) p.wantJob = ch.job; else delete p.wantJob;
      if (PF.inChoices('message', ch.msg)) p.message = ch.msg;
      v.profile = p;
      if (ch.bdPub === false) v.bdHidden = true; else delete v.bdHidden;
      v.charaAt = new Date(chT).toISOString();
      out.chara.push(v);
    }
    // 冒険のクラス（受け口の dgr: の job。1 回決めたら変わらない）。村人カードとページに出す
    if (typeof s.cls === 'string' && s.cls && v.cls !== s.cls) { v.cls = s.cls; out.cls.push(v); }
  }
  return out;
}
const LOOK_KEYS = ['sk', 'hs', 'hc', 'es', 'ec', 'br', 'la', 'mo', 'ch', 'fa', 'gs', 'gl', 'ht'];

module.exports = { parseOreMode, applyOreComments, applyPlaySettings, modeOf, MODE_JA, WEB };

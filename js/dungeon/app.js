// ダンジョン（dungeon.html・テスト中）：画面。決まりは js/dungeon/rules.js、仲間と敵の絵は js/dungeon/sprites.js。
//   みんなに出すのは config.adventure.on（false の間は管理者と手元だけ。ほかの人は「準備中」の 1 行だけ）。遊びは端末の中（localStorage）。受け口へは 10 階ごとと終わりのまとめだけ（climb.js の report）
//   画面：最初の役職（はじまり島の 6 役職から）→ 出る仲間 → オートバトル → 勝利の表 → 報酬の 3 択（仲間をえらぶ・仲間を強化する）→ 次の戦闘 …
//   （一本道。休憩・宝箱・強敵は決まった番）→ ボス → 踏破。仲間は 4 体まで。技は 2 つの枠に、覚えた技から入れかえて使う
import { nav, esc } from '../common.js';
import { icon } from '../icons.js';
import * as G from './rules.js';
import { spriteOf } from './sprites.js';
import { applyCaveArt } from './cavebg.js';
import { createStage } from './stage3d.js';
import { pix } from './pix.js';
import { lic } from './lic.js';
import { sfx, bgm, unlockSfx, sfxMuted, setSfxMuted } from './sfx.js';
import * as CL from './climb.js'; // 入口（モード 3 つ・役職・技）と「通常」（1→100 階）・「ボス」の画面。run.mode があればこちらの挑戦
import * as FL from './floors.js';

const KEY = 'town.dungeon.run', BEST = 'town.dungeon.best', SPD = 'town.dungeon.spd', MAN = 'town.dungeon.manual';
const root = document.getElementById('dg');
// 管理者（staff）・手元の確かめ（localhost）・config.adventure.on の時のログインした村人だけ遊べる。ほかの人には「準備中」の 1 行と「遊ぶへ」だけ
const OK = await (async () => {
  if (/^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname)) return true;
  try { const { whoami } = await import('../mine.js'); const W = await whoami(); return !!(W && W.me && (W.me.staff || (W.villager && W.config && W.config.adventure && W.config.adventure.on))); } catch (e) { return false; }
})();
nav('dungeon.html');
applyCaveArt(); // 洞窟の壁・床・足場・戦闘の背景のドット絵（js/dungeon/cavebg.js）

const ls = {
  get: (k, d) => { try { const v = JSON.parse(localStorage.getItem(k)); return v ?? d; } catch (e) { return d; } },
  set: (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* 残せなくても遊べる */ } },
};
let run = ls.get(KEY, null);
if (run && ((run.mode ? run.v !== 1 : run.v !== 3) || !run.team.every((m) => G.ALLIES[m.key]))) run = null; // 前の版（遺物・前の役職）が残っていたら始めから
const save = () => ls.set(KEY, run);
let speed = ls.get(SPD, 1) === 2 ? 2 : 1;

// 効果音（js/dungeon/sfx.js）：ボタン・カードを押すと小さな音。右上のボタンで消音（覚えておく）
unlockSfx();
document.addEventListener('click', (e) => { if (e.target.closest('#dgmute')) return; if (e.target.closest('button, .dg-card, .dg-u, .dg-mini')) sfx('tap'); }, true);
const SPK = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M11 4.7a.7.7 0 0 0-1.2-.5L6.4 7.6A1.4 1.4 0 0 1 5.4 8H3a1 1 0 0 0-1 1v6a1 1 0 0 0 1 1h2.4a1.4 1.4 0 0 1 1 .4l3.4 3.4a.7.7 0 0 0 1.2-.5z"/>';
const muteBtn = document.createElement('button');
muteBtn.type = 'button'; muteBtn.id = 'dgmute'; muteBtn.className = 'dg-mute';
const drawMute = () => {
  const m = sfxMuted();
  muteBtn.innerHTML = SPK + (m ? '<line x1="22" x2="16" y1="9" y2="15"/><line x1="16" x2="22" y1="9" y2="15"/></svg>' : '<path d="M16 9a5 5 0 0 1 0 6"/><path d="M19.4 18.4a9 9 0 0 0 0-12.8"/></svg>');
  muteBtn.setAttribute('aria-label', m ? '音を出す' : '音を消す'); muteBtn.title = m ? '音を出す' : '音を消す';
  muteBtn.classList.toggle('off', m);
};
muteBtn.addEventListener('click', () => { setSfxMuted(!sfxMuted()); drawMute(); sfx('tap'); });
drawMute();
if (OK) { const brand = document.querySelector('.site-head .brand'); if (brand) brand.after(muteBtn); else document.body.append(muteBtn); } // 見出しの帯の中（島の名前のとなり）。上に重ねて「自分の村人」を隠さない

// アイコン：Lucide（js/icons.js）、'lc:' は色つきの Lucide の札（js/dungeon/lic.js）、'cx:' は assets/dungeon の線の絵（色は文字の色）、'px:' はドット絵（js/dungeon/pix.js）
export function ic(name, size = 18, cls = '') {
  if (!name) return '';
  if (name.startsWith('px:')) return pix(name.slice(3), size, cls);
  if (name.startsWith('lc:')) { const [n, c] = name.slice(3).split('#'); return lic(n, size, cls, c ? '#' + c : ''); } // 'lc:名前#色'
  if (name.startsWith('cx:')) { const u = `assets/dungeon/${name.slice(3)}.png`; return `<span class="dgi${cls ? ' ' + cls : ''}" style="width:${size}px;height:${size}px;-webkit-mask-image:url(${u});mask-image:url(${u})" aria-hidden="true"></span>`; }
  return icon(name, { size, cls });
}
// 役わりの札（盾・火力・回復・弱体）と、役職の小さなアイコン（役職の色＝島の col）
const roleOf = (k) => G.ROLES[G.ALLIES[k].role];
const roleTag = (k) => `<span class="dg-rtag" style="--rc:${roleOf(k).color}">${roleOf(k).name}</span>`;
const roleBadge = (k, size = 14) => `<span class="dg-rb" style="--rc:${G.ALLIES[k].col}">${ic(G.ALLIES[k].icon, size)}</span>`;
// 仲間・敵の絵（あとで sprites.js が作って入れる）
const spr = (side, key, cls = 'dg-spr') => `<img class="${cls}" data-sp="${side}:${key}" alt="">`;
function hydrate(el = root) {
  for (const img of el.querySelectorAll('img[data-sp]:not([src])')) {
    const [side, key] = img.dataset.sp.split(':');
    const D = side === 'a' ? G.ALLIES[key] : G.ENEMIES[key];
    if (!D) continue;
    spriteOf(D.look, side === 'a' ? 'right' : 'left').then((u) => { img.src = u; }).catch((e) => console.warn('絵', e));
  }
}
const $ = (s, el = root) => el.querySelector(s);
// ドット絵のハート（9×8 点。ふち・赤・暗い赤・光）
const HEART = ['.kk...kk.', 'krrk.krrk', 'kwrrkrrrk', 'krrrrrrdk', '.krrrrdk.', '..krrdk..', '...kdk...', '....k....'];
const HCOL = { k: '#1a0f14', r: '#ff4d5e', d: '#b02236', w: '#ffd9dd' };
const heart = (cls = 'dg-heart') => `<svg class="${cls}" viewBox="0 0 9 8" shape-rendering="crispEdges" aria-hidden="true">${HEART.map((row, y) => [...row].map((c, x) => (HCOL[c] ? `<rect x="${x}" y="${y}" width="1" height="1" fill="${HCOL[c]}"/>` : '')).join('')).join('')}</svg>`;
// HP の色（多い緑 → 黄 → 赤）
const hpCls = (p) => (p > 50 ? 'hi' : p > 25 ? 'mid' : 'lo');
// 太いわくの HP バー：減った所は白く残って、少しおくれて縮む
const hpBar = (hp, mx, sm = false) => { const p = hpPct(hp, mx); return `<span class="dg-hpb${sm ? ' sm' : ''} ${hpCls(p)}"><i class="lag" style="width:${p}%"></i><i class="fill" style="width:${p}%"></i></span>`; };
const hpPct = (hp, mx) => Math.max(0, Math.min(100, (hp / mx) * 100));
const nodeOf = () => (run ? (run.mode ? FL.nodeOf(run) : G.stepOf(run)) : null);
const stars = (lv) => `<span class="dg-star">${'★'.repeat(lv)}<i>${'★'.repeat(G.SKILL_MAX - lv)}</i></span>`;
const memberOf = (uid) => run.team.find((m) => m.uid === uid);

// ---------- 画面の切りかえ ----------
let stage = null; // 戦闘の 3D の舞台（js/dungeon/stage3d.js）
function render() {
  if (stage) { stage.dispose(); stage = null; }
  document.body.classList.remove('dg-inbattle');
  if (OK) bgm(run && run.phase === 'clear' ? 'win' : 'title'); // 曲：選ぶ画面はタイトルの曲、踏破は勝ちの曲
  if (!OK) { root.innerHTML = '<section class="dg-panel dg-soon"><p class="dg-soon1">冒険は準備中です <a href="play.html">遊ぶへ</a></p></section>'; return; }
  if (!run || CL.atHome()) { CL.viewModes(); scrollTo(0, 0); return; } // はじめの画面（続きがあっても、読みこんだ時はここから。「つづきから」で戻る）
  if (run.mode) { CL.view(run); scrollTo(0, 0); return; } // 通常・ボス（js/dungeon/climb.js）
  const V = { prebattle: viewPre, reward: viewReward, rest: viewRest, restup: viewReward, over: viewEnd, clear: viewEnd }[run.phase] || viewPre;
  V();
  hydrate();
  scrollTo(0, 0);
}

// 上の進み具合：一本道の 9 マスとボス。今のマスは光り、終わったマスはチェック。休憩・宝箱・強敵は印
function prog() {
  const n = nodeOf(), cur = n.row;
  let h = '<ol class="dg-prog" aria-label="進み具合">';
  for (let r = 0; r < G.FLOORS; r++) {
    const t = G.STEPS[r], done = r < cur, now = r === cur;
    h += `<li class="${done ? 'done' : now ? 'now' : ''} t-${t}" title="${G.NODE[t].name}">${done ? icon('check', { size: 12 }) : t !== 'battle' ? ic(G.NODE[t].icon, 12) : now ? r + 1 : ''}</li>`;
  }
  h += `<li class="boss${cur === G.FLOORS ? ' now' : ''}">${icon('crown', { size: 16 })}</li></ol>`;
  return h;
}
// 仲間の小さな札（HP つき）
function mini(m, { pick = false, n = 0 } = {}) {
  const mx = G.maxHpOf(m), down = m.hp <= 0;
  return `<button type="button" class="dg-mini${down ? ' down' : ''}${pick ? ' on' : ''}" data-uid="${m.uid}">
    ${pick ? `<span class="dg-pickn">${n}</span>` : ''}<span class="dg-mrole">${roleBadge(m.key, 10)}</span>${spr('a', m.key, 'dg-mspr')}
    <span class="dg-mname">${esc(G.ALLIES[m.key].name)}</span><span class="dg-mlv">Lv${m.lv}</span>
    ${hpBar(m.hp, mx, true)}</button>`;
}
const empties = (n) => Array.from({ length: n }, () => '<span class="dg-mini empty">？</span>').join('');
const teamRow = () => `<div class="dg-row4">${run.team.map((m) => mini(m)).join('')}${empties(G.TEAM_MAX - run.team.length)}</div>`;
function bindTeam(el = root) {
  el.querySelectorAll('.dg-mini[data-uid]').forEach((b) => b.addEventListener('click', () => openUnit(memberOf(b.dataset.uid))));
}

// ---------- 最初の役職をえらぶ（はじまり島の 6 役職。2 行に 3 つずつ） ----------
function viewStart() {
  const best = ls.get(BEST, { row: 0, clears: 0 });
  let sel = G.STARTERS[0];
  root.innerHTML = `<section class="dg-panel dg-start">
    <h1 class="dg-title">${ic('cx:lantern', 28)}<span>冒険</span></h1>
    <p class="dg-lead"><span class="nw">一本道を 9 マス進んで、</span><span class="nw">洞窟のぬしをたおそう。</span></p>
    <p class="dg-best">最高 ${best.row ? best.row + ' マス目' : 'まだなし'}・踏破 ${best.clears} 回</p>
    <h2 class="dg-h">最初のクラスをえらぶ</h2>
    <div class="dg-cards6">${G.STARTERS.map((k) => `<button type="button" class="dg-card" data-k="${k}" style="--jc:${G.ALLIES[k].col}">${roleTag(k)}<span class="dg-art">${spr('a', k)}</span><b>${G.ALLIES[k].name}</b></button>`).join('')}</div>
    <div class="dg-info" id="dginfo"></div>
    <button type="button" class="dg-btn" id="dggo">このクラスで始める</button>
    <p class="dg-quit"><button type="button" class="dg-link" id="dgback">入口へもどる</button></p>
  </section>`;
  $('#dgback').addEventListener('click', render);
  const pick = (k) => { sel = k; root.querySelectorAll('.dg-card').forEach((c) => c.classList.toggle('on', c.dataset.k === k)); $('#dginfo').innerHTML = `<p class="dg-job">${roleBadge(k, 14)}<b>${G.ALLIES[k].name}</b><span>${G.ALLIES[k].job}</span></p>${unitHtml(G.addAlly({ team: [], pick: [], nextUid: 1 }, k, 1), 'a')}`; };
  root.querySelectorAll('.dg-card').forEach((c) => c.addEventListener('click', () => pick(c.dataset.k)));
  pick(sel);
  $('#dggo').addEventListener('click', () => { run = G.newRun(Date.now().toString(36), sel); save(); render(); });
  hydrate();
}

// ---------- 技の能力のカード（i ボタンをタッチ：威力・属性・対象・効果・待ち を 1 行ずつ） ----------
const ELEM = { fire: '火', meteor: '火', ice: '氷', thunder: '雷', holyblade: '光', holy: '光', atk_cleric: '光', bless: '光', heal: '回復', allheal: '回復', atk_hex: '呪い', cslow: '呪い', cweak: '呪い', cbreak: '呪い', bind: '呪い', dokuga: '毒', hoshi: '毒' };
const TGT = { one: '敵 1 体（手動はえらべる）', weak: 'いちばん弱った敵 1 体', strong: 'HP のいちばん多い敵 1 体', all: '敵ぜんぶ', self: '自分', ally: '弱った仲間 1 体', other: '自分の外の仲間 1 体', allies: '仲間ぜんぶ' };
const infoBtn = (k, lv, f) => { const n = f ? G.skillNum(k, lv, f) : 0; return `<button type="button" class="dg-sinfo" data-ik="${k}" data-ilv="${lv}" data-inum="${n || ''}" aria-label="技の能力">${icon('info', { size: 16 })}</button>`; };
function skillCard(k, lv, num) {
  const S = G.SKILLS[k], L = (a, b) => `<p><i>${a}</i>${b}</p>`;
  const pow = S.heal ? `回復 ${num || '-'}` : S.pow ? `${S.k === '魔' ? '魔法' : '物理'} ${num || '-'}${S.hits ? ' ×' + S.hits + ' 回' : ''}` : 'なし';
  let h = `<p class="dg-skn">${ic(S.icon, 16)}<b>${S.name}</b>${lv > 1 ? `<small>★${lv}</small>` : ''}</p>` + L('威力', pow) + L('属性', ELEM[k] || (S.k === '魔' ? '魔法' : S.pow ? '物理' : 'なし')) + L('対象', TGT[S.target] || '-');
  for (const [sk, t, p] of S.st || []) { const T = G.STATUS[sk]; h += L('効果', `${T.name} ${sk === 'stun' ? '次の番' : '相手の番 ' + G.stTurns(t, lv) + ' 回'}${p ? `（${Math.round(p * 100)}%）` : ''}`); }
  if (S.crit) h += L('効果', `会心 +${Math.round(S.crit * 100)}%`);
  h += L('消費', 'なし（MP は使わない）') + L('待ち', S.cd ? `自分の番 ${S.cd + 1} 回に 1 回（使うと ${S.cd} 回休む）` : 'いつでも使える');
  return h;
}
// キャラのカード（戦いの画面で体・札・一覧をタッチ）：名前・Lv・HP・攻撃・防御・スピード・会心率・状態を 1 行ずつ
function cardHtml(f) {
  const L = (a, b) => `<p><i>${a}</i>${b}</p>`, al = f.side === 'a';
  const crit = Math.round((G.CRIT0 + (al && f.key === 'bow' ? G.CRIT_HAWK : 0)) * 100);
  const sp = Math.round(f.spd * (f.st.haste ? 1.4 : 1) * (f.st.slow ? 0.6 : 1));
  const st = Object.keys(f.st).filter((k) => G.STATUS[k]);
  return `<p class="dg-skn">${al ? roleBadge(f.key, 16) : heart()}<b>${f.name}</b>${G.elemIcon(f.el, 14)}<small>Lv${f.lv}</small></p>`
    + L('HP', `${Math.ceil(f.hp)} / ${f.maxHp}`)
    + L('攻撃', al ? `物理 ${Math.round(f.patk)}・魔法 ${Math.round(f.matk)}` : `${Math.round(f.atk)}`)
    + L('防御', al ? `物理 ${f.pdef}・魔法 ${f.mdef}` : 'なし')
    + L('スピード', `${sp}${sp !== f.spd ? `（もとは ${f.spd}）` : ''}`)
    + L('会心率', `${crit}%`)
    + L('状態', st.length ? st.map((k) => `${ic(G.STATUS[k].icon, 14)}${G.STATUS[k].name}`).join('　') : 'ふつう')
    + `<button type="button" class="dg-cmore">${icon('info', { size: 16 })}<span>技を見る</span></button>`;
}
const skpop = document.createElement('div'); skpop.className = 'dg-skpop'; skpop.hidden = true; document.body.append(skpop);
const closeSk = () => { skpop.hidden = true; skpop._b = null; };
document.addEventListener('click', (e) => {
  const b = e.target.closest('.dg-sinfo');
  if (!b) { if (!skpop.hidden && !e.target.closest('.dg-skpop')) closeSk(); return; }
  e.stopPropagation(); e.preventDefault();
  if (skpop._b === b) { closeSk(); return; }
  skpop.innerHTML = skillCard(b.dataset.ik, +b.dataset.ilv || 1, b.dataset.inum); hydrate(skpop);
  skpop.hidden = false; skpop._b = b;
  const r = b.getBoundingClientRect(), w = skpop.offsetWidth, h = skpop.offsetHeight, vw = innerWidth, vh = innerHeight;
  const x = Math.max(6, Math.min(vw - w - 6, r.left + r.width / 2 - w / 2));
  let y = r.bottom + 6; if (y + h > vh - 6) y = r.top - h - 6;
  skpop.style.transform = `translate(${Math.round(x)}px, ${Math.round(Math.max(6, y))}px)`;
}, true);
addEventListener('scroll', closeSk, true);

// 仲間・敵の中身（能力・特性・技）。edit：技の枠を入れかえられる形（チームの仲間の札から開いた時）
function unitHtml(m, side, live = null, edit = null) {
  const D = side === 'a' ? G.ALLIES[m.key] : G.ENEMIES[m.key];
  const f = live || G.makeFighter({ ...m, hp: m.hp ?? null }, side, 1);
  const st = live ? Object.entries(live.st).map(([k, v]) => `<span class="dg-chip">${ic(G.STATUS[k].icon, 16)}${G.STATUS[k].name}${k === 'stun' ? '' : ' あと ' + v.t}</span>`).join('') : '';
  const stats = side === 'a'
    ? `<span>${roleBadge(m.key, 14)}${roleOf(m.key).name}</span><span>${icon('heart', { size: 16 })}HP ${Math.ceil(f.hp)}/${f.maxHp}</span><span>${icon('swords', { size: 16 })}物攻 ${Math.round(f.patk)}</span><span>${ic('px:staff', 16)}魔攻 ${Math.round(f.matk)}</span><span>${ic('cx:zap', 16)}速さ ${Math.round(f.spd)}</span>`
    : `<span>${icon('heart', { size: 16 })}HP ${Math.ceil(f.hp)}/${f.maxHp}</span><span>${icon('swords', { size: 16 })}攻撃 ${Math.round(f.atk)}</span><span>${ic('cx:zap', 16)}速さ ${f.spd}</span>`;
  const row = (k, tag, cls = '', data = '') => {
    const S = G.SKILLS[k], lv = side === 'a' && m.up ? G.skillLv(m, k) : 1, num = G.skillNum(k, lv, f);
    const ls_ = live && live.skills.find((x) => x.k === k), left = ls_ ? ls_.left : null;
    const cd = cls.includes('lock') ? '報酬で覚える' : S.cd ? (left ? `あと ${left} 回` : `${S.cd + 1} 回に 1 回`) : 'いつでも';
    return `<li class="${cls}"${data}><span class="dg-sic">${ic(S.icon, 22)}</span><div><p>${tag}<b>${S.name}</b>${side === 'a' && !cls.includes('lock') && S.cd ? stars(lv) : ''}<span class="dg-cd">${cd}</span></p><small>${S.d}${num ? (S.heal ? `（回復 ${num}）` : `（${S.k === '魔' ? '魔法' : '物理'} ${num}${S.hits ? '×' + S.hits : ''}）`) : ''}</small></div>${infoBtn(k, lv, f)}</li>`;
  };
  let list;
  if (side === 'a') {
    const eq = G.eqOf(m), known = m.known || eq, rest = known.filter((k) => !eq.includes(k));
    list = row(D.atk, '<i class="dg-slot0">通常</i>');
    for (let i = 0; i < G.SLOTS; i++) {
      const k = eq[i], on = edit && edit.slot === i ? ' sel' : '';
      list += k ? row(k, `<i class="dg-slotn">枠${i + 1}</i>`, (edit ? 'pick' : '') + on, edit ? ` data-slot="${i}"` : '') : `<li class="empty${edit ? ' pick' : ''}${on}"${edit ? ` data-slot="${i}"` : ''}><span class="dg-sic"></span><div><p><i class="dg-slotn">枠${i + 1}</i><b>空き</b></p></div></li>`;
    }
    if (rest.length) list += `<li class="dg-lsep">控えの技${edit ? '<small>押して、入れる枠を押す</small>' : ''}</li>` + rest.map((k) => row(k, '', (edit ? 'pick' : '') + (edit && edit.sk === k ? ' sel' : ''), edit ? ` data-sk="${k}"` : '')).join('');
    // まだ覚えていない技は出さない（12/11 本人）。覚えた時に報酬の画面で見せる
  } else list = D.skills.map((k) => row(k, '')).join('');
  return `<div class="dg-uinfo">
    <div class="dg-stats">${stats}</div>
    ${side === 'a' ? `<p class="dg-pas">${ic(D.pasIcon, 20)}<b><i class="dg-pasl">特性 </i>${D.pas[0]}</b><span>${D.pas[1]}</span></p>` : ''}
    ${st ? `<div class="dg-chips">${st}</div>` : ''}
    <ul class="dg-skills">${list}</ul></div>`;
}
// 下から出る詳しいカード
function sheet(html) {
  const el = document.createElement('div'); el.className = 'dg-sheet';
  el.innerHTML = `<div class="dg-sheet-in" role="dialog">${html}<button type="button" class="dg-btn sub dg-close">とじる</button></div>`;
  el.addEventListener('click', (e) => { if (e.target === el || e.target.closest('.dg-close')) { el.remove(); if (el.onClose) el.onClose(); } });
  document.body.append(el); hydrate(el);
  return el;
}
// チームの仲間の札：中身と、技の枠の入れかえ（控えの技を押して、入れる枠を押す。枠を先に押してもよい）
function openUnit(m) {
  if (!m) return;
  const ed = { sk: null, slot: null };
  const el = sheet('<div class="dg-ubody"></div>');
  const draw = () => {
    const body = $('.dg-ubody', el);
    body.innerHTML = `<div class="dg-shead">${spr('a', m.key, 'dg-sspr')}<div><h2>${G.ALLIES[m.key].name}</h2><p>${roleTag(m.key)} Lv${m.lv}</p></div></div>${unitHtml(m, 'a', null, m.known.length > G.SLOTS || G.eqOf(m).length < m.known.length ? ed : null)}`;
    hydrate(body);
    body.querySelectorAll('[data-sk]').forEach((b) => b.addEventListener('click', () => { ed.sk = ed.sk === b.dataset.sk ? null : b.dataset.sk; tryEquip(); }));
    body.querySelectorAll('[data-slot]').forEach((b) => b.addEventListener('click', () => { ed.slot = ed.slot === +b.dataset.slot ? null : +b.dataset.slot; tryEquip(); }));
  };
  const tryEquip = () => {
    if (ed.sk && ed.slot != null) { G.equip(run, m.uid, ed.sk, ed.slot); ed.sk = null; ed.slot = null; save(); }
    draw();
  };
  draw();
  el.onClose = () => { if (run && !['prebattle', 'reward', 'rest', 'restup'].includes(run.phase)) return; render(); };
}
// 新しい技を覚える時、枠がいっぱいなら入れる枠をえらぶ（入れかえた技は控えに残る）
function openSlotChoice(opt, done) {
  const m = memberOf(opt.uid), S = G.SKILLS[opt.sk], eq = G.eqOf(m);
  const el = sheet(`<div class="dg-shead"><span class="dg-bigic">${ic(S.icon, 40)}</span><div><h2>${S.name}</h2><p>${G.ALLIES[m.key].name}が覚える</p></div></div>
    <p class="dg-desc">${S.d}</p>
    <div class="dg-skcard">${skillCard(opt.sk, G.skillLv(m, opt.sk), G.skillNum(opt.sk, G.skillLv(m, opt.sk), G.makeFighter({ ...m, hp: null }, 'a', 1)))}</div>
    <h3 class="dg-h3">入れる枠をえらぶ<small>外した技は控えに残る</small></h3>
    <div class="dg-slotpick">${eq.map((k, i) => `<div class="dg-pkw"><button type="button" class="dg-slotb" data-slot="${i}"><i class="dg-slotn">枠${i + 1}</i><span class="dg-sic">${ic(G.SKILLS[k].icon, 22)}</span><b>${G.SKILLS[k].name}</b><span class="dg-swap">${icon('rotate-cw', { size: 14 })}入れかえ</span></button>${infoBtn(k, G.skillLv(m, k), G.makeFighter({ ...m, hp: null }, 'a', 1))}</div>`).join('')}</div>
    <button type="button" class="dg-btn sub" data-slot="-1">枠に入れず、控えに置く</button>`);
  el.querySelectorAll('[data-slot]').forEach((b) => b.addEventListener('click', () => { el.remove(); done(+b.dataset.slot); }));
}
function quitRun() {
  if (!confirm('この挑戦をやめますか？（仲間はいなくなります）')) return;
  endRun(); run = null; ls.set(KEY, null); render();
}
// 最高記録を残す
function endRun() {
  if (!run) return;
  if (run.mode) return CL.record(run);
  const b = ls.get(BEST, { row: 0, clears: 0 }), n = nodeOf();
  b.row = Math.max(b.row, Math.min(G.FLOORS, n.row + 1));
  if (run.phase === 'clear' && !run.counted) { b.clears++; run.counted = true; }
  ls.set(BEST, b);
}
// 次のマスへ
function next() { G.advance(run); save(); render(); }

// ---------- 戦闘の前：敵を見て、出る仲間（3 体）をえらぶ ----------
function viewPre() {
  G.fixPick(run); save();
  const n = nodeOf(), foes = G.encounter(n.row, n.type, run.seed).filter((e) => !e.reserve); // ボス戦はぬし 1 体だけ見せる（手下は戦いの中で呼ばれる）
  const T = G.NODE[n.type];
  root.innerHTML = `${prog()}<section class="dg-panel">
    <h2 class="dg-h">${ic(T.icon, 22)}<span>${T.name}・${n.type === 'boss' ? '最後' : n.row + 1 + ' マス目'}</span></h2>
    <div class="dg-foes">${foes.map((e) => `<button type="button" class="dg-foe" data-k="${e.key}" data-lv="${e.lv}"><span class="dg-art e">${spr('e', e.key)}</span><b>${G.ENEMIES[e.key].name}</b><small>Lv${e.lv}</small></button>`).join('')}</div>
    <h3 class="dg-h3">出る仲間 <b>${run.pick.length}/${G.FIELD_MAX}</b><small>押して入れかえ・長押しで技</small></h3>
    <div class="dg-row4 pickable">${run.team.map((m) => mini(m, { pick: run.pick.includes(m.uid), n: run.pick.indexOf(m.uid) + 1 })).join('')}${empties(G.TEAM_MAX - run.team.length)}</div>
    <button type="button" class="dg-btn" id="dgfight">${icon('swords', { size: 20 })}<span>たたかう</span></button>
    <p class="dg-quit"><button type="button" class="dg-link" id="dgquit">この挑戦をやめる</button></p>
  </section>`;
  root.querySelectorAll('.dg-mini[data-uid]').forEach((b) => {
    let t = null, long = false;
    b.addEventListener('pointerdown', () => { long = false; t = setTimeout(() => { long = true; openUnit(memberOf(b.dataset.uid)); }, 450); });
    for (const k of ['pointerup', 'pointerleave', 'pointercancel']) b.addEventListener(k, () => clearTimeout(t));
    b.addEventListener('contextmenu', (e) => e.preventDefault());
    b.addEventListener('click', () => { if (long) return; G.togglePick(run, b.dataset.uid); save(); viewPre(); hydrate(); });
  });
  root.querySelectorAll('.dg-foe').forEach((b) => b.addEventListener('click', () => { const k = b.dataset.k; sheet(`<div class="dg-shead">${spr('e', k, 'dg-sspr')}<div><h2>${G.ENEMIES[k].name}</h2><p>Lv${b.dataset.lv}</p></div></div>${unitHtml({ key: k, lv: +b.dataset.lv }, 'e')}`); }));
  $('#dgfight').addEventListener('click', battle);
  $('#dgquit').addEventListener('click', quitRun);
}

// ---------- オートバトル ----------
async function battle() {
  const n = nodeOf();
  if (run.mode) run.like = CL.likeNow(); // いいね応援（今の %）
  const team = G.fieldTeam(run);
  const mk = () => (run.mode ? FL.fighters(run) : { a: team.map((m, i) => G.makeFighter(m, 'a', i)), e: G.encounter(n.row, n.type, run.seed).map((e, i) => G.makeFighter(e, 'e', i)) });
  const show = mk(), sim = mk();
  // 1 番ずつ進める（G.fight）。オートの時は毎回 null を渡す＝G.simulate と同じ結果。手動の時は仲間の番に技と相手を選ぶ
  const gen = G.fight(sim.a, sim.e, { seed: run.mode ? FL.seedOf(run) : run.seed + ':' + run.step + ':' + run.wins });
  let step = gen.next(), res = step.done ? step.value : null;
  const ev = step.value.events;
  let manual = ls.get(MAN, false) === true;
  const live = {}; for (const f of [...show.a, ...show.e]) live[f.id] = f;
  document.body.classList.add('dg-inbattle');
  bgm(n.type === 'boss' ? 'boss' : 'battle');
  // 頭の上の札：Lv・HP の数字（バーの上）・役職のアイコン（仲間）かハート（敵）つきの HP バー・状態。下の .dg-hit は体の所（押すと詳しく）
  const unit = (f) => `<div class="dg-u ${f.side}${G.ENEMIES[f.key] && G.ENEMIES[f.key].boss ? ' boss' : ''}${f.off ? ' off' : ''}" data-id="${f.id}">
      <span class="dg-tag" hidden></span>
      <b class="dg-bname">${G.elemIcon(f.el, 14)}${f.name}</b>
      <div class="dg-uline"><span class="dg-lv">Lv${f.lv}</span><b class="dg-hpt">${Math.ceil(f.hp)}</b></div>
      <div class="dg-ubar">${f.side === 'a' ? roleBadge(f.key, 14) : f.el ? G.elemIcon(f.el, 14) : heart()}${hpBar(f.hp, f.maxHp)}</div>
      <div class="dg-gb"><i></i></div>
      <div class="dg-st"></div>
      <span class="dg-hit"></span>
    </div>`;
  // スマホの縦画面：舞台の下に、仲間（左）と敵（右）の一覧（名前・Lv・HP・状態）。高さいっぱいを使い、頭の上の小さな札を補う
  const rrow = (f, i) => `<div class="dg-r ${f.side}${f.off ? ' off' : ''}" data-id="${f.id}" style="grid-column:${f.side === 'a' ? 1 : 2};grid-row:${i + 1}">
      <p class="dg-rn">${f.side === 'a' ? roleBadge(f.key, 14) : (f.el ? G.elemIcon(f.el, 16) : heart('dg-rheart'))}<b>${f.name}</b>${f.side === 'a' ? G.elemIcon(f.el, 14) : ''}<span class="dg-rlv">Lv${f.lv}</span></p>
      <p class="dg-rh">${hpBar(f.hp, f.maxHp)}<b class="dg-hpt">${Math.ceil(f.hp)}</b></p>
      <div class="dg-gb"><i></i></div>
      <div class="dg-st"></div>
    </div>`;
  root.innerHTML = `<section class="dg-battle${run.mode ? ' hasback' : ''}">${run.mode ? `<button type="button" class="dgc-back dg-bback" id="dgbback">${icon('arrow-left', { size: 18 })}<span>もどる</span></button>` : ''}
    <div class="dg-stage">${[...show.a, ...show.e].map(unit).join('')}</div>
    <div class="dg-roster">${show.a.map(rrow).join('')}${show.e.map(rrow).join('')}</div>
    <div class="dg-pickbar" hidden></div>
    <div class="dg-bbar">${run.mode ? CL.likeLine() : ''}<button type="button" class="dg-bb quit" id="dgstop">${icon('x', { size: 18 })}<span>中止</span></button><button type="button" class="dg-bb man${manual ? ' on' : ''}" id="dgman" aria-pressed="${manual}">${icon('pointer', { size: 18 })}<span>${manual ? '手動' : 'オート'}</span></button><button type="button" class="dg-bb spd${speed === 2 ? ' on' : ''}" id="dgspd" aria-pressed="${speed === 2}">${icon('clock', { size: 18 })}<span>2倍速</span></button></div>
  </section>`;
  scrollTo(0, 0);
  const fitH = () => { const b = $('.dg-battle'); if (b) b.style.setProperty('--dg-top', Math.round(b.getBoundingClientRect().top + scrollY) + 'px'); };
  fitH(); addEventListener('resize', fitH);
  // もどるのボタンとボスの名前が重ならないよう、名前の行だけ右へずらす
  const fitBk = () => { const b = $('#dgbback'), n = root.querySelector('.dg-u.boss .dg-bname'); if (!b || !n) return; const u = n.closest('.dg-u'); u.style.setProperty('--bbk', '0px'); const d = b.getBoundingClientRect().right + 8 - n.getBoundingClientRect().left; if (d > 0) u.style.setProperty('--bbk', Math.ceil(d) + 'px'); };
  requestAnimationFrame(fitBk); addEventListener('resize', fitBk);
  const lookOf = (f) => (f.side === 'a' ? G.ALLIES[f.key] : G.ENEMIES[f.key]).look;
  stage = createStage($('.dg-stage'), [...show.a, ...show.e].map((f) => ({ id: f.id, side: f.side, look: lookOf(f), off: !!f.off })), { speed });
  const st3 = stage;
  root.querySelectorAll('.dg-u').forEach((u) => st3.bindHud(u.dataset.id, u));
  let stop = false;
  $('#dgspd').addEventListener('click', (e) => { speed = speed === 2 ? 1 : 2; ls.set(SPD, speed); st3.speed = speed; e.currentTarget.classList.toggle('on', speed === 2); e.currentTarget.setAttribute('aria-pressed', speed === 2); });
  $('#dgbback')?.addEventListener('click', () => { stop = true; run.phase = 'prebattle'; save(); CL.goHome(); }); // もどる：この戦いはなかったことにして、はじめの画面へ（つづきから同じ階）
  $('#dgstop').addEventListener('click', () => { if (confirm('戦闘を中止すると、この挑戦は終わります。やめますか？')) { stop = true; run.phase = 'over'; endRun(); save(); render(); } });
  // 手動：仲間の番に、下の列で技を選ぶ → 相手を選ぶ技なら、光っている相手（頭の上の札か体）をタッチ
  const pbar = $('.dg-pickbar');
  let picking = null; // { done, k, tg:Set } 選んでいる間だけ
  // 技の列の置き場所：スマホの縦は下の一覧の上にかぶせる（下のボタンのすぐ上）。広い画面は下のボタンの行の左に並べ、ボタンは右へ寄せる（舞台にかぶせない）
  const narrowQ = matchMedia('(max-width: 699px) and (orientation: portrait)');
  const placePick = () => {
    const bb = $('.dg-bbar'), wide = !narrowQ.matches;
    $('.dg-battle').classList.toggle('picking-wide', wide);
    if (!wide) { pbar.style.bottom = (bb?.offsetHeight || 0) + 'px'; pbar.style.right = ''; pbar.style.height = ''; return; }
    const btns = [...bb.children].reduce((w, x) => w + x.offsetWidth + 8, 0);
    pbar.style.bottom = '0px'; pbar.style.height = bb.offsetHeight + 'px'; pbar.style.right = (btns + 12) + 'px';
  };
  addEventListener('resize', () => { if (!pbar.hidden) placePick(); });
  const endPick = (ch) => { if (!picking) return; const p = picking; picking = null; pbar.hidden = true; $('.dg-battle')?.classList.remove('picking-wide'); pbar.innerHTML = ''; root.querySelectorAll('.tgt').forEach((x) => x.classList.remove('tgt')); p.done(ch); };
  const askPick = (q) => new Promise((done) => {
    const f = live[q.u];
    picking = { done, k: null, tg: null };
    const drawSkills = () => {
      root.querySelectorAll('.tgt').forEach((x) => x.classList.remove('tgt'));
      picking.k = null; picking.tg = null;
      // 技は横 1 列。使えない技はボタンごと灰色にして「残り 3」を 1 行で
      pbar.innerHTML = `<p class="dg-pickq">${roleBadge(f.key, 14)}<b>${f.name}</b>の番：技をえらぶ</p><div class="dg-pickrow">${q.skills.map((s) => { const S = G.SKILLS[s.k], m = f.uid && memberOf(f.uid); return `<div class="dg-pkw${s.ready ? '' : ' off'}"><button type="button" class="dg-pk" data-k="${s.k}"${s.ready ? '' : ' disabled'}>${ic(S.icon, 18)}<span>${S.name}</span></button>${s.ready ? '' : `<i class="dg-pkl">残り ${s.left}</i>`}${infoBtn(s.k, m ? G.skillLv(m, s.k) : 1, f)}</div>`; }).join('')}</div>`;
      pbar.querySelectorAll('.dg-pk').forEach((b) => b.addEventListener('click', () => {
        const S = G.SKILLS[b.dataset.k], tt = G.pickTargets(S);
        if (!tt) { endPick({ k: b.dataset.k }); return; }
        const tn = Object.values(live).filter((x) => x.side !== f.side && x.hp > 0 && x.st.taunt);
        const tg = Object.values(live).filter((x) => x.hp > 0 && (tt === 'foe' ? x.side !== f.side && (!tn.length || tn.includes(x)) : x.side === f.side && (S.target !== 'other' || x !== f)));
        picking.k = b.dataset.k; picking.tg = new Set(tg.map((x) => x.id));
        tg.forEach((x) => UU(x.id).forEach((el) => el.classList.add('tgt')));
        pbar.innerHTML = `<p class="dg-pickq">${ic(S.icon, 16)}<b>${S.name}</b>：${tt === 'foe' ? '狙う敵' : '仲間'}をタッチ</p><div class="dg-pickrow one"><button type="button" class="dg-pk back">${icon('arrow-left', { size: 18 })}<span>技にもどる</span></button></div>`;
        pbar.querySelector('.back').addEventListener('click', drawSkills);
      }));
    };
    drawSkills();
    placePick();
    pbar.hidden = false;
  });
  $('#dgman').addEventListener('click', (e) => {
    manual = !manual; ls.set(MAN, manual);
    const b = e.currentTarget; b.classList.toggle('on', manual); b.setAttribute('aria-pressed', manual); b.querySelector('span').textContent = manual ? '手動' : 'オート';
    if (!manual) endPick(null); // 選んでいる途中でオートにしたら、その番からオート
  });
  const onUnit = (id, el) => {
    if (picking) { if (picking.tg && picking.tg.has(id)) endPick({ k: picking.k, v: id }); return; } // 手動で相手を選んでいる間
    openCard(id, el);
  };
  // 体の所の四角（.dg-hit）は、となりの人の体に重なることがあるので、押した所に本当にいる体で決める（呪術師などが押せない時があった）
  root.querySelectorAll('.dg-u, .dg-r').forEach((u) => u.addEventListener('click', (e) => {
    e.stopPropagation();
    let id = u.dataset.id;
    if (e.target.closest('.dg-hit')) { const p = st3.pickAt(e.clientX, e.clientY); if (p && live[p] && live[p].hp > 0 && (!picking || !picking.tg || picking.tg.has(p))) id = p; }
    onUnit(id, U(id) || u);
  }));
  // 体（3D）をタッチ：どのキャラの体かを舞台で調べてカードを出す（札の外の所を押しても出る）
  $('.dg-stage').addEventListener('click', (e) => {
    if (e.target.closest('.dg-u, .dg-stpop, .dg-ccard')) return;
    const id = st3.pickAt(e.clientX, e.clientY); if (!id || !live[id] || live[id].hp <= 0) return;
    onUnit(id, U(id) || e.target);
  });
  // キャラのカード：体・頭の上の札・下の一覧をタッチ → 名前・Lv・HP・攻撃・防御・スピード・会心率・状態を 1 行ずつ。「技を見る」で前の詳しい表
  const ccard = document.createElement('div'); ccard.className = 'dg-stpop dg-ccard'; ccard.hidden = true; $('.dg-battle').append(ccard);
  const closeCard = () => { ccard.hidden = true; ccard.dataset.at = ''; };
  const openCard = (id, el) => {
    if (ccard.dataset.at === id) { closeCard(); return; }
    ccard.innerHTML = cardHtml(live[id]);
    ccard.hidden = false; ccard.dataset.at = id;
    ccard.querySelector('.dg-cmore').addEventListener('click', (e) => { e.stopPropagation(); closeCard(); const f = live[id]; sheet(`<div class="dg-shead">${spr(f.side, f.key, 'dg-sspr')}<div><h2>${f.name}</h2><p>Lv${f.lv}</p></div></div>${unitHtml(f.side === 'a' ? memberOf(f.uid) : { key: f.key, lv: f.lv }, f.side, f)}`); });
    const sr = $('.dg-battle').getBoundingClientRect(), r = el.getBoundingClientRect(), w = ccard.offsetWidth, h = ccard.offsetHeight;
    const x = Math.max(6, Math.min(sr.width - w - 6, r.left - sr.left + r.width / 2 - w / 2));
    let y = r.bottom - sr.top + 6; if (y + h > sr.height - 6) y = r.top - sr.top - h - 6; if (y < 6) y = Math.max(6, Math.min(sr.height - h - 6, r.top - sr.top + r.height / 2 - h / 2));
    ccard.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px)`;
  };
  $('.dg-battle').addEventListener('click', (e) => { if (!ccard.hidden && !e.target.closest('.dg-ccard, .dg-u, .dg-r, .dg-stage')) closeCard(); }, true);
  // 状態のバッジをタッチ：小さなカードに名前・効果・残りのターンを 1 行ずつ（もう一度タッチか、ほかの所で閉じる）
  const stpop = document.createElement('div'); stpop.className = 'dg-stpop'; stpop.hidden = true; $('.dg-battle').append(stpop);
  const closePop = () => { stpop.hidden = true; stpop.dataset.at = ''; };
  root.querySelectorAll('.dg-st').forEach((box) => box.addEventListener('click', (e) => {
    const b = e.target.closest('.dg-sti'); if (!b) return;
    e.stopPropagation();
    const id = box.closest('.dg-u, .dg-r').dataset.id, k = b.dataset.k, at = id + ':' + k;
    if (stpop.dataset.at === at) { closePop(); return; }
    const S = G.STATUS[k], v = live[id].st[k]; if (!S) return;
    stpop.innerHTML = `<p class="dg-stn ${S.good ? 'good' : 'bad'}">${ic(S.icon, 16)}<b>${S.name}</b></p><p>${S.desc}</p><p>${k === 'stun' ? '次の自分の番だけ' : `残り ${v ? v.t : 0} 回（自分の番ごとに減る）`}</p>`;
    stpop.hidden = false; stpop.dataset.at = at;
    const sr = $('.dg-battle').getBoundingClientRect(), r = b.getBoundingClientRect(), w = stpop.offsetWidth, h = stpop.offsetHeight;
    const x = Math.max(6, Math.min(sr.width - w - 6, r.left - sr.left + r.width / 2 - w / 2));
    let y = r.bottom - sr.top + 6; if (y + h > sr.height - 6) y = r.top - sr.top - h - 6;
    stpop.style.transform = `translate(${Math.round(x)}px, ${Math.round(Math.max(6, y))}px)`;
  }));
  $('.dg-battle').addEventListener('click', (e) => { if (!stpop.hidden && !e.target.closest('.dg-sti, .dg-stpop')) closePop(); }, true);
  const U = (id) => root.querySelector(`.dg-u[data-id="${id}"]`), UU = (id) => root.querySelectorAll(`[data-id="${id}"]`);
  const setHp = (f) => { const u = U(f.id); if (!u) return; const b = u.querySelector('.dg-hpb'), p = hpPct(f.hp, f.maxHp) + '%'; b.className = 'dg-hpb ' + hpCls(hpPct(f.hp, f.maxHp)); b.querySelector('.fill').style.width = p; b.querySelector('.lag').style.width = p; u.querySelector('.dg-hpt').textContent = Math.ceil(f.hp); const r = root.querySelector(`.dg-r[data-id="${f.id}"]`); if (r) { const rb = r.querySelector('.dg-hpb'); rb.className = b.className; rb.querySelector('.fill').style.width = p; rb.querySelector('.lag').style.width = p; r.querySelector('.dg-hpt').textContent = Math.ceil(f.hp); } }; // 白い所は CSS でおくれて縮む
  // 状態のバッジ：アイコンと残りのターン（気絶は次の番だけなので数字なし）
  const setSt = (f) => { UU(f.id).forEach((u) => { const box = u.querySelector('.dg-st'); if (box) box.innerHTML = Object.entries(f.st).map(([k, v]) => `<span class="dg-sti ${G.STATUS[k].good ? 'good' : 'bad'}" data-k="${k}">${ic(G.STATUS[k].icon, 14)}${k === 'stun' ? '' : `<b>${v.t}</b>`}</span>`).join(''); }); };
  // 数字：種類で色と出方を変える（物理＝白、魔法＝紫、会心＝金で大きく「会心！」、回復＝緑、毒＝黄緑、守りで減った＝水色に盾）。
  //   同じ人に続けて出る数字は、空いている段に下へずらして重ならない（会心は 2 段ぶん）。はねて上へふわっと消える
  //   出す所は、札の下のまん中から順に（左右・もう 1 段下・札の上）さがして、ほかの人の札・出ている数字・舞台の外にかからない所
  const nums = new Set(); // 出ている数字の場所（画面の座標）
  const float = (id, html, cls) => {
    const u = U(id); if (!u) return;
    const s = document.createElement('span'); s.className = 'dg-num ' + cls;
    s.style.visibility = 'hidden'; s.innerHTML = html; u.append(s);
    const ur = u.getBoundingClientRect(), sr = $('.dg-stage').getBoundingClientRect(), w = s.offsetWidth, h = s.offsetHeight;
    const big = cls.includes('crit') ? 0.4 : 0.25; // はねて大きくなる分
    const box = (dx, dy) => { const x0 = ur.left + s.offsetLeft - w / 2 + dx, y0 = ur.top + s.offsetTop + dy; return { l: x0 - w * big / 2, r: x0 + w * (1 + big / 2), t: y0 - 36, b: y0 + h * (1 + big) }; };
    const cross = (a, b) => a.l < b.r && b.l < a.r && a.t < b.b && b.t < a.b;
    const others = [...root.querySelectorAll('.dg-u:not(.down)')].filter((x) => x !== u).map((x) => { const r = x.getBoundingClientRect(); return { l: r.left, r: r.right, t: r.top, b: r.bottom }; });
    const above = -(s.offsetTop + h * (1 + big) + 6);
    const cand = [];
    for (const dy of [0, 30, above, 60, above - 34]) for (const dx of [0, -28, 28, -56, 56, -84, 84]) cand.push([dx, dy]);
    let pick = null;
    for (const [dx, dy] of cand) {
      const b = box(dx, dy);
      if (b.l < sr.left + 2 || b.r > sr.right - 2 || b.t < sr.top || b.b > sr.bottom - 2) continue;
      if (others.some((o) => cross(b, o)) || [...nums].some((n) => cross(b, n))) continue;
      pick = [dx, dy, b]; break;
    }
    if (!pick) { const b = box(0, 0), dx = b.l < sr.left + 2 ? sr.left + 2 - b.l : b.r > sr.right - 2 ? sr.right - 2 - b.r : 0; pick = [dx, 0, box(dx, 0)]; } // 空きがない時も、舞台の左右からはみ出さない（「ばつぐん！」が切れない）
    s.style.setProperty('--dx', pick[0] + 'px'); s.style.setProperty('--dy', pick[1] + 'px'); s.style.visibility = '';
    nums.add(pick[2]);
    const life = (cls.includes('crit') ? 1.35 : cls.includes('st') ? 1.1 : 1.0) / speed;
    s.style.animationDuration = life + 's';
    setTimeout(() => { s.remove(); nums.delete(pick[2]); }, life * 1000 + 30);
  };
  // 技の結果（当たり・回復・状態・倒れる）をまとめて出す。当たった瞬間に stage3d から呼ばれる
  // 効果音：技ごとの音（魔法・矢・回復・守り・呪い）は最初に当たった時に 1 回。当たりの音は会心だと重く、ボスは「ずしん」
  //   放つ音（弓の弦・火の玉・雷・メテオの落ちる音・魔法陣）は stage3d が動きに合わせて鳴らす
  const CUE = { fire: 'fire_hit', ice: 'ice', meteor: 'meteor', heal: 'heal', allheal: 'heal', bless: 'bless', guard: 'guard', taunt: 'guard', cover: 'guard',
    cweak: 'debuff', cbreak: 'debuff', cslow: 'debuff', bind: 'debuff', tooboe: 'debuff', jinari: 'boss_hit' };
  const ARROW = new Set(['atk_bow', 'triple', 'pierce', 'rain', 'leap', 'hone', 'nerai']); // 矢が刺さる「とすっ」
  const MAGIC = new Set(['atk_mage', 'atk_cleric', 'atk_hex', 'holy', 'holyblade']); // 光・呪いの玉は軽い魔法の当たり
  const QUIET = new Set(['fire', 'thunder', 'ice', 'meteor', 'cweak', 'cbreak', 'cslow', 'bind']); // 技の音だけで、当たりの音を重ねない
  let cur = { k: null, cue: null, boss: false, played: false };
  const hitSnd = () => (cur.boss ? 'boss_hit' : ARROW.has(cur.k) ? 'arrow_hit' : MAGIC.has(cur.k) ? 'mhit' : QUIET.has(cur.k) ? null : 'hit');
  const apply = (r) => {
    if (cur.cue && !cur.played && r.length) { cur.played = true; sfx(cur.cue); }
    for (const e of r) {
      if (e.t === 'hit') {
        const v = live[e.v], guarded = !!(v.st.guard); v.hp = e.hp; setHp(v); st3.hurt(e.v, e.crit);
        const hs = hitSnd();
        if (e.crit) sfx('crit'); else if (guarded) sfx('guard', 0.8); else if (hs) sfx(hs);
        const cls = e.crit ? 'crit' : guarded ? 'blocked' : e.k === '魔' ? 'mag' : 'phys';
        const elb = e.el > 0 ? '<i class="lbl eu">ばつぐん！</i>' : e.el < 0 ? '<i class="lbl ed">いまひとつ</i>' : ''; // 属性の相性（1 行）
        float(e.v, e.crit ? `<i class="lbl">会心！</i>${elb}<b>${e.dmg}</b>` : guarded ? `${elb}${ic('px:shield', 16)}<b>${e.dmg}</b>` : `${elb}<b>${e.dmg}</b>`, cls + (elb ? ' el' : ''));
      } else if (e.t === 'heal') { const v = live[e.v]; v.hp = e.hp; setHp(v); if (e.amt) { float(e.v, `<b>+${e.amt}</b>`, 'heal'); sfx('heal', 0.7); } }
      else if (e.t === 'status') { const v = live[e.v]; v.st[e.k] = { t: e.turns }; setSt(v); if (!G.STATUS[e.k].good) sfx('debuff', 0.8); float(e.v, `${ic(G.STATUS[e.k].icon, 14)}${G.STATUS[e.k].name}`, 'st ' + (G.STATUS[e.k].good ? 'good' : 'bad')); }
      else if (e.t === 'st') { const f = live[e.u]; if (f.hp > 0) { f.st = e.st; setSt(f); } }
      else if (e.t === 'cover') float(e.u, 'かばう', 'st good');
      else if (e.t === 'shield') float(e.v, 'シールド', 'st good'); // 盾の技・紋章（js/dungeon/skills20.js）
      else if (e.t === 'summon') { const v = live[e.v]; v.off = false; v.hp = e.hp; v.st = {}; UU(e.v).forEach((x) => { x.classList.remove('off', 'down'); const b = x.querySelector('.dg-gb i'); if (b) { b.style.transition = 'none'; b.style.width = '0%'; } }); setHp(v); setSt(v); st3.summon(e.v); } // ぬしが呼んだ手下：札と一覧を出して、魔法陣から出す
      else if (e.t === 'down') { const v = live[e.v]; v.hp = 0; v.st = {}; setHp(v); setSt(v); UU(e.v).forEach((x) => { x.classList.add('down'); const b = x.querySelector('.dg-gb i'); if (b) { b.style.transition = 'none'; b.style.width = '0%'; } }); st3.die(e.v); sfx('death', live[e.v].side === 'e' ? 1 : 0.7); }
    }
  };
  const boss = show.e.find((f) => G.ENEMIES[f.key] && G.ENEMIES[f.key].boss);
  if (boss) { sfx('boss_in'); await st3.intro(boss.id); } // ボスの入場：天井から落ちてきて、画面がゆれる（名前の大きな札は出さない）
  for (let i = 0; ; i++) {
    // 見せる所が追いついたら、次の番まで進める（手動の時は仲間の番で技と相手を選ぶ）
    while (i >= ev.length && !res) {
      const ch = manual ? await askPick(step.value) : null;
      if (stop || st3.S.dead) return;
      step = gen.next(ch); if (step.done) res = step.value;
    }
    if (i >= ev.length) break;
    const e = ev[i];
    if (stop || st3.S.dead) return;
    if (e.t === 'turn') {
      const f = live[e.u]; for (const s of f.skills) if (s.left > 0) s.left--;
      // ゲージ：みんなのバーを、この番の時の量までのばす（いっぱいになった人が動く）→ 動く人のバーは 0 にもどす
      const gt = Math.max(0.15, 0.32 / speed);
      if (e.g) for (const [id, v] of Object.entries(e.g)) UU(id).forEach((x) => { const b = x.querySelector('.dg-gb i'); if (b) { b.style.transition = `width ${gt}s linear`; b.style.width = v + '%'; } });
      UU(e.u).forEach((x) => x.querySelector('.dg-gb')?.classList.add('full'));
      await st3.wait(gt * speed);
      UU(e.u).forEach((x) => { const g = x.querySelector('.dg-gb'); if (!g) return; g.classList.remove('full'); const b = g.querySelector('i'); b.style.transition = 'none'; b.style.width = '0%'; });
      root.querySelectorAll('.act').forEach((x) => x.classList.remove('act')); UU(e.u).forEach((x) => x.classList.add('act'));
      st3.setActive(e.u);
      await st3.wait(0.12);
    } else if (e.t === 'skill') {
      // この技の結果（次の番まで）を集めて、動きの当たる所で出す。何回も当てる技は 1 回ずつ
      const r = []; let j = i + 1;
      while (j < ev.length && !['turn', 'round', 'end', 'skill', 'tick', 'stunned'].includes(ev[j].t)) r.push(ev[j++]); // 手下よびの 'summon' もここに入る
      i = j - 1;
      const f = live[e.u], S = G.SKILLS[e.k], s = f.skills.find((x) => x.k === e.k);
      if (s && s.cd > 0) s.left = s.cd + 1;
      cur = { k: e.k, cue: CUE[e.k] || null, boss: !!(G.ENEMIES[f.key] && G.ENEMIES[f.key].boss), played: false };
      const tag = U(e.u)?.querySelector('.dg-tag');
      if (tag) { tag.innerHTML = `${ic(S.icon, 14)}<span>${S.name}</span>`; tag.hidden = false; tag.classList.toggle('sp', s && s.cd > 0); clearTimeout(tag._t); tag._t = setTimeout(() => { tag.hidden = true; }, 1100 / speed); }
      const tg = [...new Set(r.filter((x) => (x.t === 'hit' || x.t === 'heal' || x.t === 'status') && x.v).map((x) => x.v))];
      const groups = [[]]; for (const x of r) { if (x.t === 'hit' && x.n > groups.length - 1) groups.push([]); groups[groups.length - 1].push(x); }
      let gi = 0; const impact = (k) => { const upto = k == null ? groups.length - 1 : Math.min(k, groups.length - 1); while (gi <= upto) apply(groups[gi++]); };
      await st3.perform(e.u, e.k, tg, impact, S.hits || 1);
      await st3.wait(0.1);
    } else if (e.t === 'tick') { const v = live[e.v]; v.hp = e.hp; setHp(v); float(e.v, `${ic('px:poison', 14)}<b>${e.dmg}</b>`, 'poison'); st3.hurt(e.v, false, true); sfx('poison'); await st3.wait(0.35); }
    else if (e.t === 'stunned') { const f = live[e.u]; delete f.st.stun; setSt(f); float(e.u, '気絶', 'st bad'); await st3.wait(0.45); }
    else if (['heal', 'st', 'down', 'status', 'hit', 'cover', 'summon', 'shield'].includes(e.t)) { apply([e]); await st3.wait(e.t === 'heal' ? 0.3 : 0.05); }
    else if (e.t === 'end') { root.querySelectorAll('.act').forEach((x) => x.classList.remove('act')); st3.setActive(null); await st3.settle(); }
  }
  if (stop || st3.S.dead) return;
  if (boss && res.win) { sfx('clear'); await st3.banner(run.mode === 'tower' && run.floor >= FL.FLOOR_MAX ? '踏破！' : '大ボス撃破！'); } else if (res.win) sfx('win');
  await stage.wait(0.4);
  if (stop) return;
  stage.dispose(); stage = null;
  if (run.mode) { CL.after(res); return; } // 通常・ボス：だれが何ダメージ・ドロップ・次の階（js/dungeon/climb.js）
  G.applyBattle(run, res);
  if (run.phase === 'over' || run.phase === 'clear') endRun();
  save();
  viewResult(res);
}

// 勝利・負けの表（与ダメ・防御・回復）
function viewResult(res) {
  document.body.classList.remove('dg-inbattle');
  const al = res.fighters.filter((f) => f.side === 'a');
  const mx = (k) => Math.max(1, ...al.map((f) => f.stats[k]));
  const cell = (f, k, c) => `<td><span class="dg-val">${f.stats[k]}</span><span class="dg-bar ${c}"><i style="width:${(f.stats[k] / mx(k)) * 100}%"></i></span></td>`;
  const win = res.win;
  bgm(win ? 'win' : 'title');
  root.innerHTML = `${prog()}<section class="dg-panel dg-result ${win ? 'win' : 'lose'}">
    <h1 class="dg-big">${win ? (run.phase === 'clear' ? '踏破！' : '勝利') : '力つきた…'}</h1>
    <table class="dg-tbl"><thead><tr><th></th><th>${icon('swords', { size: 18 })}<small>与ダメ</small></th><th>${ic('cx:shield', 18)}<small>防御</small></th><th>${icon('heart', { size: 18 })}<small>回復</small></th></tr></thead>
    <tbody>${al.map((f) => `<tr><th>${spr('a', f.key, 'dg-tspr')}<span>${f.name}</span></th>${cell(f, 'dealt', 'r')}${cell(f, 'blocked', 'b')}${cell(f, 'healed', 'g')}</tr>`).join('')}</tbody></table>
    ${win ? '<p class="dg-note">出た仲間は Lv が 1 上がった</p>' : ''}
    <button type="button" class="dg-btn" id="dgnext">つづける</button>
  </section>`;
  hydrate();
  scrollTo(0, 0);
  $('#dgnext').addEventListener('click', render);
}

// ---------- 報酬の 3 択：仲間をえらぶ（4 体まで）か、仲間を強化する（Lv・技の★・新しい技）。休憩の「鍛える」も同じ形 ----------
function optHtml(o) {
  if (o.type === 'ally') return `<span class="dg-badge ally">仲間</span><span class="dg-art">${spr('a', o.key)}</span><b>${G.ALLIES[o.key].name}</b>${roleTag(o.key)}`;
  const m = memberOf(o.uid), name = G.ALLIES[m.key].name;
  if (o.type === 'lv') return `<span class="dg-badge up">強化</span><span class="dg-art up">${spr('a', m.key, 'dg-uspr')}<span class="dg-uplv">Lv+${o.n}</span></span><b>Lv${m.lv}→${m.lv + o.n}</b><small>${name}</small>`;
  const S = G.SKILLS[o.sk];
  if (o.type === 'learn') return `<span class="dg-badge learn">新しい技</span><span class="dg-art up">${spr('a', m.key, 'dg-uspr')}<span class="dg-upic">${ic(S.icon, 34)}</span></span><b>${S.name}</b><small>${name}</small>`;
  return `<span class="dg-badge up">強化</span><span class="dg-art up">${spr('a', m.key, 'dg-uspr')}<span class="dg-upic">${ic(S.icon, 34)}</span></span><b>${S.name}</b><small>${name}・★+${o.n}</small>`;
}
function optInfo(o) {
  if (o.type === 'ally') return `<h3 class="dg-h3">${G.ALLIES[o.key].name}<small>Lv${o.lv} でチームに加わる</small></h3>${unitHtml(G.addAlly({ team: [], pick: [], nextUid: 1 }, o.key, o.lv), 'a')}`;
  const m = memberOf(o.uid), f = G.makeFighter(m, 'a', 1);
  if (o.type === 'lv') {
    const g = G.makeFighter({ ...m, lv: m.lv + o.n, hp: null }, 'a', 1);
    return `<h3 class="dg-h3">${G.ALLIES[m.key].name}<small>Lv${m.lv} → Lv${m.lv + o.n}</small></h3><p class="dg-desc">HP ${f.maxHp} → <b>${g.maxHp}</b>・物攻 ${Math.round(f.patk)} → <b>${Math.round(g.patk)}</b>・魔攻 ${Math.round(f.matk)} → <b>${Math.round(g.matk)}</b></p>`;
  }
  const S = G.SKILLS[o.sk];
  if (o.type === 'learn') {
    const lv = 1 + (o.n || 0), num = G.skillNum(o.sk, lv, f), full = G.eqOf(m).length >= G.SLOTS;
    return `<h3 class="dg-h3">${G.ALLIES[m.key].name}が覚える<small>${full ? '枠がいっぱい：入れる枠をえらぶ' : 'あいている枠に入る'}</small></h3><p class="dg-desc"><b>${S.name}</b> ${stars(lv)}<br>${S.d}${num ? `（${S.heal ? '回復' : S.k === '魔' ? '魔法' : '物理'} ${num}${S.hits ? '×' + S.hits : ''}）` : ''}</p>`;
  }
  const lv = G.skillLv(m, o.sk), to = Math.min(G.SKILL_MAX, lv + (o.n || 1));
  const a = G.skillNum(o.sk, lv, f), b = G.skillNum(o.sk, to, f);
  return `<h3 class="dg-h3">${G.ALLIES[m.key].name}の${S.name}<small>${stars(lv)} → ${stars(to)}</small></h3><p class="dg-desc">${S.d}${a ? `<br>${S.heal ? '回復' : 'ダメージ'} ${a} → <b>${b}</b>` : ''}${S.st && to >= 3 && lv < 3 ? '<br>効きめが 1 ターン長くなる' : ''}</p>`;
}
function viewReward() {
  const up = run.phase === 'restup';
  if (!run.offer) { run.offer = up ? G.rollUps(run, run.seed + ':' + run.step + ':up') : G.rollReward(run, run.seed + ':' + run.step); save(); }
  const n = nodeOf();
  // 報酬は 1 種類だけ（仲間えらび か 強化えらび）。題でどちらかが分かるように
  const ally = run.offer.some((o) => o.type === 'ally');
  const title = ally ? '仲間えらび' : '強化えらび';
  const sub = ally ? '新しい仲間を 1 体えらぶ' : up ? '鍛える：仲間を 1 つ強化する' : n.type === 'treasure' ? '宝箱：大きく強化する' : n.type === 'elite' ? '強敵の宝：大きく強化する' : '仲間を 1 つ強化する';
  let sel = -1;
  root.innerHTML = `${prog()}<section class="dg-panel">
    <h2 class="dg-h">${ic(ally ? 'gift' : 'hammer', 22)}<span>${title}</span></h2>
    <p class="dg-sub">${sub}</p>
    <div class="dg-cards3">${run.offer.map((o, i) => `<button type="button" class="dg-card opt" data-i="${i}">${optHtml(o)}</button>`).join('')}</div>
    <div class="dg-info" id="dginfo"><p class="dg-sub">カードを押すと中身が出ます</p></div>
    <div class="dg-teambox"><h3 class="dg-h3">チーム <b>${run.team.length}/${G.TEAM_MAX}</b><small>押すと技の入れかえ</small></h3>${teamRow()}</div>
    <button type="button" class="dg-btn" id="dgtake" disabled>えらぶ</button>
    <p class="dg-quit"><button type="button" class="dg-link" id="dgskip">スキップ</button></p>
  </section>`;
  root.querySelectorAll('.dg-card.opt').forEach((c) => c.addEventListener('click', () => {
    sel = +c.dataset.i;
    root.querySelectorAll('.dg-card.opt').forEach((x) => x.classList.toggle('on', x === c));
    $('#dginfo').innerHTML = optInfo(run.offer[sel]); hydrate($('#dginfo'));
    $('#dgtake').disabled = false;
  }));
  bindTeam($('.dg-teambox'));
  $('#dgtake').addEventListener('click', () => {
    if (sel < 0) return;
    const o = run.offer[sel];
    if (G.needSlot(run, o)) openSlotChoice(o, (slot) => { G.takeReward(run, o, slot); next(); });
    else { G.takeReward(run, o); next(); }
  });
  $('#dgskip').addEventListener('click', next);
}

// ---------- 休憩 ----------
function viewRest() {
  root.innerHTML = `${prog()}<section class="dg-panel">
    <h2 class="dg-h">${icon('tent', { size: 22 })}<span>休憩</span></h2>
    <p class="dg-sub">たき火のそばで、どちらか 1 つ</p>
    <div class="dg-cards2">
      <button type="button" class="dg-card big" id="dgrest"><span class="dg-art relic">${icon('heart', { size: 44 })}</span><b>休む</b><small>HP を 40% 回復</small></button>
      <button type="button" class="dg-card big" id="dgtrain"><span class="dg-art relic">${icon('hammer', { size: 44 })}</span><b>鍛える</b><small>仲間を 1 つ強化</small></button>
    </div>
    <div class="dg-teambox"><h3 class="dg-h3">チーム <b>${run.team.length}/${G.TEAM_MAX}</b><small>押すと技の入れかえ</small></h3>${teamRow()}</div>
  </section>`;
  bindTeam($('.dg-teambox'));
  $('#dgrest').addEventListener('click', () => { G.rest(run); next(); });
  $('#dgtrain').addEventListener('click', () => { run.phase = 'restup'; run.offer = null; save(); render(); });
}

// ---------- 終わり（踏破・力つきた） ----------
function viewEnd() {
  const clear = run.phase === 'clear', n = nodeOf();
  root.innerHTML = `${prog()}<section class="dg-panel dg-result ${clear ? 'win' : 'lose'}">
    <h1 class="dg-big">${clear ? '踏破！' : '挑戦おわり'}</h1>
    <p class="dg-lead">${clear ? '洞窟のぬしをたおした！' : `${n.type === 'boss' ? 'ボス' : n.row + 1 + ' マス目'}まで進んだ`}</p>
    <p class="dg-best">勝った戦闘 ${run.wins} 回</p>
    <div class="dg-teambox"><h3 class="dg-h3">チーム</h3>${teamRow()}</div>
    <button type="button" class="dg-btn" id="dgagain">もう一度</button>
  </section>`;
  bindTeam();
  $('#dgagain').addEventListener('click', () => { endRun(); run = null; ls.set(KEY, null); render(); });
}

CL.init({ root, ic, icon, spr, hydrate, sheet, unitHtml, roleBadge, hpBar, esc, ls, getRun: () => run, setRun: (v) => { run = v; }, save: () => (run ? save() : ls.set(KEY, null)), render, battle, startStrong: () => { viewStart(); hydrate(); } });
if (OK) await CL.boot(); // 村人の Lv（クラスをえらべるか）・受け口の控え（端末が空の時だけ）
render();
window.DUNGEON = { get run() { return run; }, set run(v) { run = v; }, get stage() { return stage; }, G, render, battle, openUnit: (uid) => openUnit(memberOf(uid)), save: () => save() }; // 確かめ用

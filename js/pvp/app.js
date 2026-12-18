// 対戦（pvp.html）の入口。管理者（staff）だけ遊べる（手元の確かめ localhost は見本）。ほかの人には「準備中」の 1 行と「遊ぶへ」だけ。
//   自分のキャラは島で持っている物をそのまま読む（新しく作らない）：
//     見た目＝村人のスキン（whoami）・遊ぶで着た防具（js/workshop.js の kitLook）・冒険の装備（js/dungeon/kit.js の forgeLook）・役職の服と武器
//     強さ＝冒険の役職と役職 Lv（town.myjob・town.jobtest）・紋章（town.dg.emb1）・冒険の装備（town.dg.forge）・レイドの装備（town.jt.*）・ストーン（town.dg.playgear）
//   受け口・島コインは使わない（勝ち負けは端末の中だけ）。
import { canPlay } from './rules.js';
import * as K from '../dungeon/kit.js';
import { JOB, JOB_KEYS } from '../jobs/data.js';

const root = document.getElementById('pv');
const local = /^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname);
const ls = (k, d) => { try { const v = JSON.parse(localStorage.getItem(k)); return v ?? d; } catch (e) { return d; } };
const raw = (k) => { try { return localStorage.getItem(k); } catch (e) { return null; } };

let W = null, staff = false;
try { const { whoami } = await import('../mine.js'); W = await whoami(); staff = !!(W && W.me && W.me.staff); } catch (e) { W = null; }
const G = await import('./game.js');
if (!canPlay({ local, staff })) G.showLocked(root);
else G.openPvp(root, { me: await myChar() });

async function myChar() {
  const job = JOB_KEYS.includes(raw('town.myjob')) ? raw('town.myjob') : 'sword';
  const lv = Math.max(1, Math.min(K.LV_MAX, ((ls('town.jobtest', {}) || {}).JL || {})[job] || 10)); // 冒険の myLv と同じ（無い時は 10）
  const fg = K.wornForge(ls('town.dg.forge', {}) || {}, ls('town.dg.forgewear', {}) || {});
  const e = (ls('town.dg.emb1', {}) || {})[job], emb = K.EMB[e] && (!K.EMB[e].job || K.EMB[e].job === job) ? e : null;
  const wear = raw('town.jt.wear'), R = wear && K.RAIDSET[wear], arm = R ? ((ls(R.key, {}) || {}).arm || []) : [];
  const kit = { emb, embStar: emb ? (ls('town.dg.embstar', {}) || {})[emb] | 0 : 0, forge: fg, wear: R ? wear : null, arm, play: ls('town.dg.playgear', null) };
  const v = W && W.villager, skin = v && Number.isFinite(+v.skin) ? +v.skin : JOB[job].skin;
  let playLook = {};
  if (v && W.mode === 'live') { // 遊ぶで着た防具（冒険の syncPlayLook と同じ読み方）
    try {
      const [{ makeStore }, ws] = await Promise.all([import('../play/store.js'), import('../workshop.js')]);
      const store = makeStore(W, {}), s = await store.shop(); if (s) playLook = ws.kitLook({ kit: s.kit });
    } catch (err) { playLook = {}; }
  }
  const wk = Object.keys(fg).find((x) => K.FORGE[x].p === 'w'), tint = wk ? K.FORGE[wk].col(fg[wk]) : null;
  const look = { kind: 'villager', skin, gear: job, armor: { ...playLook, ...K.forgeLook(fg) }, ...(tint ? { tint } : {}) };
  return { name: staff ? 'admin' : 'あなた', job, lv, kit, look }; // 管理者は画面で admin と出す（本当の名前は出さない）
}

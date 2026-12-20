// スロットのオート（12/19 本人「島スロットと秘境ハンター両方ともに、オート機能つけてほしい」）。両方の台で使う。
//   押すと、メダルがある間、今の BET でレバー → 3 つのストップを自動で。もう一度押すと止まる（塔のオートと同じ見た目・止まった理由を 1 行）。
//   ボーナス・確変・継続バトル・狩りのチャンスとラッシュ・編のカットインも、演出が終わるのを待って次へ。装備を作る・次の編へは押さない（本人が決める）。
//   受け口は今と同じ 1 回ずつ。演出のあと AUTO_GAP 秒あけて次を回す（「少し待ってね」と断られたら、間をあけてもう一度）。

// 次を回してよいか。free＝リプレイ（ただ）、hunt＝狩りの間（ただ・1 日の数に数えない）、counts＝1 日の数に数える回か
export function autoNext({ on, medals, bet, left, free = false, hunt = false, counts = true }) {
  if (!on) return { go: false, why: 'off' };
  if (counts && !(left > 0)) return { go: false, why: 'limit' };
  if (!free && !hunt && !(medals >= bet)) return { go: false, why: 'medal' };
  return { go: true, why: '' };
}
export const AUTO_SAY = {
  medal: 'メダルが足りないので<b>オートを止めました</b>',
  limit: 'きょうの回数が終わったので<b>オートを止めました</b>',
  err: 'うまく回せなかったので<b>オートを止めました</b>',
  off: '<b>オートを止めました</b>',
  away: '',
};
export const AUTO_GAP = 0.9; // 止まってから次のレバーまで（秒）
export const AUTO_STOP = [0.8, 0.38]; // レバーから 1 つ目のストップまで・ストップの間（秒）

// 台につなぐ。tick(dt) を毎フレーム呼ぶ（画面が裏の時は visibilitychange で止める）
export function makeAuto({ btn, say, state, pull, press, drawUI }) {
  const A = { on: false, bet: 1, t: 0, idle: 0, retry: 0 };
  const paint = () => { btn.classList.toggle('on', A.on); btn.setAttribute('aria-pressed', A.on ? 'true' : 'false'); btn.lastElementChild.textContent = A.on ? 'オート中' : 'オート'; };
  function off(why) { if (!A.on) return; A.on = false; if (AUTO_SAY[why]) say(AUTO_SAY[why], 3.2); paint(); drawUI(); }
  function check() { const s = state(); return autoNext({ on: A.on, medals: s.medals, bet: A.bet, left: s.left, free: s.free, hunt: s.hunt, counts: s.counts }); }
  btn.onclick = () => {
    if (A.on) { off('off'); return; }
    const s = state(); A.bet = Math.max(1, Math.min(3, s.bet || 1)); A.on = true;
    const a = check(); if (!a.go) { A.on = false; say(a.why === 'limit' ? 'きょうの回数はおしまい' : 'メダルが<b>足りません</b>', 2.6); paint(); return; }
    A.t = 0; A.idle = AUTO_GAP; A.retry = 0; say('<b>オート</b>で回すよ', 2); paint(); drawUI();
  };
  function tick(dt) {
    if (!A.on) return;
    const s = state();
    if (s.spin) { // 回っている：決まった間でストップを左から押す
      A.t += dt; A.idle = 0;
      const n = s.stopped, at = AUTO_STOP[0] + n * AUTO_STOP[1];
      if (n < 3 && A.t >= at) press(s.next);
      return;
    }
    if (A.retry > 0) { A.retry -= dt; return; }
    if (!s.ready) { A.idle = 0; return; } // 演出・戦い・カットインの途中は待つ
    A.idle += dt; if (A.idle < AUTO_GAP) return;
    const a = check(); if (!a.go) { off(a.why); return; }
    A.idle = 0; A.t = 0; if (!pull()) off('medal');
  }
  // 受け口のエラー：少し早かっただけならもう一度、ほかは止める
  function err(e) { if (!A.on) return; if (e && e.code === 'fast') { A.retry = 0.8; return; } off(e && e.code === 'limit' ? 'limit' : e && /メダルが足りない/.test(String(e.code)) ? 'medal' : 'err'); }
  const away = () => off('away');
  document.addEventListener('visibilitychange', () => { if (document.hidden) away(); });
  addEventListener('pagehide', away);
  paint();
  return { tick, err, off, get on() { return A.on; }, get bet() { return A.bet; } };
}
export const AUTO_BTN = '<button type="button" class="sl-auto" aria-pressed="false" aria-label="オート"><i></i><span>オート</span></button>';
export const AUTO_CSS = `
/* オート：塔のオートと同じ見た目（青い面・金のふち・光る点）。オート中は橙に光ったまま */
.sl-app .sl-row .sl-auto{position:relative;flex:none;align-self:stretch;display:flex;align-items:center;gap:5px;padding:0 10px 0 8px;border:3px solid transparent;border-radius:14px;color:#fff;font:900 15px/1 system-ui,sans-serif;white-space:nowrap;cursor:pointer;overflow:hidden;text-shadow:0 2px 0 #0a2a5a,0 0 6px rgba(160,220,255,.7);-webkit-tap-highlight-color:transparent;touch-action:manipulation;
  background:radial-gradient(120% 80% at 50% 18%,#7ac8ff,#2a7ae8 48%,#14489a 100%) padding-box,linear-gradient(#fff2b0,#e8b030 40%,#a06a10 75%,#ffe48a) border-box;box-shadow:0 4px 0 #0a2a5a,0 6px 10px rgba(0,20,60,.35),inset 0 -3px 5px rgba(0,20,80,.45);transition:transform .08s,box-shadow .1s}
.sl-app .sl-auto::before{content:"";position:absolute;left:6%;right:6%;top:2px;height:42%;border-radius:10px 10px 40% 40%/10px 10px 12px 12px;background:linear-gradient(rgba(255,255,255,.7),rgba(255,255,255,.06));pointer-events:none}
.sl-app .sl-auto i{flex:none;width:11px;height:11px;border-radius:50%;background:#9ab0c8;box-shadow:inset 0 1px 2px rgba(0,0,0,.5)}
.sl-app .sl-auto:active{transform:translateY(3px);box-shadow:0 1px 0 #0a2a5a}
.sl-app .sl-auto.on{background:radial-gradient(120% 80% at 50% 18%,#ffe27a,#ff8a1a 48%,#c2400e 100%) padding-box,linear-gradient(#fff2b0,#e8b030 40%,#a06a10 75%,#ffe48a) border-box;text-shadow:0 2px 0 #6a1a04,0 0 8px rgba(255,230,160,.9);animation:slAutoG .8s ease-in-out infinite alternate}
.sl-app .sl-auto.on i{background:radial-gradient(circle at 40% 35%,#fff,#7aff6a 45%,#1aa01a);box-shadow:0 0 8px 2px rgba(120,255,100,.9)}
@keyframes slAutoG{0%{box-shadow:0 4px 0 #6a2004,0 6px 10px rgba(80,30,0,.35)}100%{box-shadow:0 4px 0 #6a2004,0 0 18px 5px rgba(255,170,40,.95)}}
/* ？（表）は上の帯の音ボタンのとなりへ。BET の段は 1 BET・MAX BET・オート */
.sl-app .sl-top .sl-help{font:900 18px/1 system-ui,sans-serif}
`;

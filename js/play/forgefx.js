// 冒険の装備を強くする時の演出（管理者だけ）。結果はもう決まっている（受け口が決めた ok・great）のを見せるだけ
//   装備のアイコンが真ん中に浮く → 足もとの魔法陣が回り、光の粒が集まる → ゲージがゆれて ためる
//   → 成功：枠が 銅→銀→金 に変わって光がはじけ、★が 1 つずつ増える（大成功は金の光があふれる）
//   → 失敗：光がしぼんで やさしい音・「おしい！」。どこを押しても早送り（結果へ）、結果のあとに押すと閉じる
const RUNES = 'ᚠᚢᚦᚨᚱᚲᚷᚹᚺᚾᛁᛃᛇᛈᛉᛊᛏᛒᛖᛗᛚᛜᛞᛟ';
const ring = (r, n, size, off = 0) => Array.from({ length: n }, (_, i) => { const a = (i / n) * Math.PI * 2 + off; return `<text x="${(100 + Math.cos(a) * r).toFixed(1)}" y="${(100 + Math.sin(a) * r).toFixed(1)}" font-size="${size}" transform="rotate(${((a * 180) / Math.PI + 90).toFixed(1)} ${(100 + Math.cos(a) * r).toFixed(1)} ${(100 + Math.sin(a) * r).toFixed(1)})">${RUNES[(i * 7) % RUNES.length]}</text>`; }).join('');
const CIRCLE = `<svg viewBox="0 0 200 200" aria-hidden="true">
  <g class="o"><circle cx="100" cy="100" r="96"/><circle cx="100" cy="100" r="82"/><g class="rn">${ring(89, 24, 9)}</g></g>
  <g class="i"><circle cx="100" cy="100" r="62"/><circle cx="100" cy="100" r="44" stroke-dasharray="3 5"/><g class="rn">${ring(53, 14, 8, 0.2)}</g>
    ${[0, 1, 2, 3, 4, 5].map((k) => { const a = (k / 6) * Math.PI * 2; return `<circle cx="${(100 + Math.cos(a) * 62).toFixed(1)}" cy="${(100 + Math.sin(a) * 62).toFixed(1)}" r="7"/>`; }).join('')}</g>
  <circle class="c" cx="100" cy="100" r="22"/>
</svg>`;
let css = false;
function addCss() {
  if (css) return; css = true;
  const s = document.createElement('style');
  s.textContent = `
.ffx{position:fixed;inset:0;z-index:9999;display:flex;align-items:center;justify-content:center;background:radial-gradient(circle at 50% 40%,rgba(44,32,92,.96),rgba(8,10,24,.98));opacity:0;transition:opacity .25s;-webkit-tap-highlight-color:transparent;user-select:none}
.ffx.on{opacity:1}
.ffx-c{position:relative;width:min(340px,92vw);height:min(560px,88vh);display:flex;flex-direction:column;align-items:center}
.ffx-mc{position:absolute;left:50%;top:44%;width:min(300px,82vw);aspect-ratio:1;transform:translate(-50%,-50%) perspective(500px) rotateX(58deg);filter:drop-shadow(0 0 8px rgba(160,140,255,.9))}
.ffx-mc svg{width:100%;height:100%;overflow:visible}
.ffx-mc circle,.ffx-mc text{fill:none;stroke:#b8a8ff;stroke-width:1.4}.ffx-mc text{fill:#d8ccff;stroke:none;text-anchor:middle;dominant-baseline:middle;font-family:serif}
.ffx-mc .i circle[r="7"]{fill:rgba(184,168,255,.25)}.ffx-mc .c{fill:rgba(200,190,255,.35)}
.ffx-mc .o{transform-origin:100px 100px;animation:ffxSpin 9s linear infinite}.ffx-mc .i{transform-origin:100px 100px;animation:ffxSpin 6s linear infinite reverse}
.ffx.charge .ffx-mc .o{animation-duration:2.4s}.ffx.charge .ffx-mc .i{animation-duration:1.6s}
.ffx.charge .ffx-mc{filter:drop-shadow(0 0 14px rgba(200,180,255,1))}
.ffx.ok .ffx-mc circle,.ffx.ok .ffx-mc text{stroke:#ffe08a}.ffx.ok .ffx-mc text{fill:#fff0b8}.ffx.ok .ffx-mc{filter:drop-shadow(0 0 16px rgba(255,214,90,1))}
.ffx.ng .ffx-mc{opacity:.35;filter:grayscale(.6);transition:opacity .6s,filter .6s}
@keyframes ffxSpin{to{transform:rotate(360deg)}}
.ffx-it{z-index:2;position:absolute;left:50%;top:30%;transform:translate(-50%,-50%);animation:ffxFloat 2.2s ease-in-out infinite}
@keyframes ffxFloat{50%{transform:translate(-50%,calc(-50% - 10px))}}
.ffx-fr{display:flex;align-items:center;justify-content:center;width:104px;height:104px;border-radius:22px;transition:box-shadow .3s,background .3s,transform .3s}
.ffx-fr img{width:76px;height:76px;image-rendering:pixelated;filter:drop-shadow(0 3px 0 rgba(0,0,0,.25))}
.ffx-fr.f1{box-shadow:0 0 0 4px #b8733a,0 0 18px rgba(200,120,60,.6);background:linear-gradient(#fbeee2,#ecd2bc)}
.ffx-fr.f2{box-shadow:0 0 0 4px #a8b4c4,0 0 22px 4px rgba(220,230,245,.9);background:linear-gradient(#fff,#dfe6ef)}
.ffx-fr.f3{box-shadow:0 0 0 4px #e0a820,0 0 30px 8px rgba(255,214,90,1);background:radial-gradient(circle,#fff8d8,#ffe7a0)}
.ffx.charge .ffx-fr{animation:ffxShake .12s linear infinite}
.ffx.ng .ffx-fr{filter:saturate(.4) brightness(.8);transform:scale(.92)}
.ffx.pop .ffx-fr{animation:ffxPop .5s cubic-bezier(.3,1.7,.5,1)}
@keyframes ffxShake{25%{transform:translate(-1.5px,1px)}50%{transform:translate(1.5px,-1px)}75%{transform:translate(-1px,-1.5px)}}
@keyframes ffxPop{0%{transform:scale(.7)}100%{transform:scale(1)}}
.ffx-sp{position:absolute;left:50%;top:30%;width:0;height:0}
.ffx-sp i{position:absolute;left:-4px;top:-4px;width:8px;height:8px;border-radius:50%;background:radial-gradient(circle,#fff,#c8b8ff 60%,transparent 70%);opacity:0}
.ffx.gather .ffx-sp i{animation:ffxIn 1.1s ease-in infinite;animation-delay:var(--d)}
@keyframes ffxIn{0%{opacity:0;transform:rotate(var(--a)) translateX(150px) scale(1.4)}20%{opacity:1}100%{opacity:0;transform:rotate(var(--a)) translateX(10px) scale(.4)}}
.ffx-bs{position:absolute;left:50%;top:30%;width:10px;height:10px;margin:-5px;border-radius:50%;opacity:0;pointer-events:none}
.ffx.ok .ffx-bs{animation:ffxBurst .8s ease-out forwards;background:radial-gradient(circle,#fff 0,#ffe08a 35%,rgba(255,200,80,0) 70%)}
@keyframes ffxBurst{0%{opacity:1;transform:scale(1)}100%{opacity:0;transform:scale(40)}}
.ffx-gold{position:absolute;inset:-20vh -20vw;opacity:0;pointer-events:none;background:radial-gradient(circle at 50% 30%,rgba(255,244,190,1),rgba(255,206,70,.8) 35%,rgba(255,170,40,.25) 70%,rgba(255,170,40,0) 90%)}
.ffx.great .ffx-gold{animation:ffxGold 1.6s ease-out forwards}
@keyframes ffxGold{0%{opacity:0}25%{opacity:1}100%{opacity:.55}}
.ffx-g{position:absolute;left:50%;top:64%;transform:translateX(-50%);width:min(260px,76vw);text-align:center}
.ffx-g p{margin:0 0 6px;color:#fff;font-weight:900;font-size:15px;white-space:nowrap}.ffx-g p em{font-style:normal;color:#ffd34a;margin-left:6px}
.ffx-bar{position:relative;height:14px;border-radius:7px;background:rgba(255,255,255,.15);box-shadow:inset 0 0 0 2px rgba(255,255,255,.35);overflow:hidden}
.ffx-bar b{position:absolute;left:0;top:0;bottom:0;width:0;border-radius:7px;background:linear-gradient(90deg,#8a70ff,#d8c8ff,#fff);transition:width 1.4s cubic-bezier(.4,0,.2,1)}
.ffx.charge .ffx-bar{animation:ffxShake .1s linear infinite}
.ffx.ok .ffx-bar b{background:linear-gradient(90deg,#ffb020,#ffe08a,#fff)}.ffx.ng .ffx-bar b{background:#6a6a80;transition:width .5s}
.ffx-st{position:absolute;left:50%;top:calc(30% + 64px);transform:translateX(-50%);margin:0;padding:0 10px;border-radius:14px;background:rgba(10,8,30,.55);font-size:24px;line-height:32px;z-index:2;letter-spacing:2px;white-space:nowrap;color:#e0a020;text-shadow:0 0 8px rgba(255,210,80,.9)}
.ffx-st span{display:inline-block}.ffx-st span.new{animation:ffxStar .5s cubic-bezier(.3,1.8,.5,1) both}
@keyframes ffxStar{0%{transform:scale(0) rotate(-90deg)}100%{transform:scale(1)}}
.ffx-msg{position:absolute;left:50%;top:75%;transform:translateX(-50%);margin:0;font-size:30px;font-weight:900;white-space:nowrap;color:#fff;opacity:0;text-shadow:0 2px 0 rgba(0,0,0,.4)}
.ffx.done .ffx-msg{opacity:1;animation:ffxPop .45s cubic-bezier(.3,1.7,.5,1)}
.ffx.ok .ffx-msg{color:#ffe08a}.ffx.great .ffx-msg{color:#fff3b0;text-shadow:0 0 12px rgba(255,200,60,1),0 2px 0 rgba(0,0,0,.4)}
.ffx-sub{position:absolute;left:50%;top:84%;transform:translateX(-50%);margin:0;color:#e8e4ff;font-size:14px;white-space:nowrap;opacity:0}.ffx.done .ffx-sub{opacity:1;transition:opacity .4s .2s}
.ffx-tap{position:absolute;left:50%;bottom:0;transform:translateX(-50%);margin:0;color:rgba(255,255,255,.6);font-size:12px;white-space:nowrap}
`;
  document.head.appendChild(s);
}
// o：{ icon（img の src）, from（今の段 1・2）, rate（0〜1）, up（失敗で上がった分 0〜1）, ok, great, next（失敗した時の次の率）, sfx }
export function forgeFx(o) {
  addCss();
  const snd = (n, v = 0.8, r = 1) => { try { o.sfx && o.sfx(n, { vol: v, rate: r }); } catch (e) { /* 音なし */ } };
  const el = document.createElement('div'); el.className = 'ffx'; el.setAttribute('role', 'dialog');
  const stars = (n, add) => Array.from({ length: n }, (_, i) => `<span class="${add && i === n - 1 ? 'new' : ''}">★</span>`).join('');
  el.innerHTML = `<div class="ffx-c"><div class="ffx-gold"></div><div class="ffx-mc">${CIRCLE}</div>
    <div class="ffx-sp">${Array.from({ length: 14 }, (_, i) => `<i style="--a:${Math.round(i * 25.7)}deg;--d:${(i % 7) * 0.15}s"></i>`).join('')}</div><div class="ffx-bs"></div>
    <div class="ffx-it"><span class="ffx-fr f${o.from}"><img alt="" src="${o.icon || ''}"></span></div>
    <p class="ffx-st">${stars(o.from)}</p>
    <div class="ffx-g"><p>成功率 ${Math.round(o.rate * 100)}%${o.up > 0 ? `<em>+${Math.round(o.up * 100)}%</em>` : ''}</p><div class="ffx-bar"><b></b></div></div>
    <p class="ffx-msg"></p><p class="ffx-sub"></p><p class="ffx-tap">タップで早送り</p></div>`;
  document.body.appendChild(el);
  const $ = (s) => el.querySelector(s), T = [], at = (ms, f) => T.push(setTimeout(f, ms));
  let stage = 0, closeR;
  const done = new Promise((r) => { closeR = r; });
  const result = () => {
    if (stage >= 2) return; stage = 2; T.forEach(clearTimeout); T.length = 0;
    el.classList.remove('charge', 'gather');
    const bar = $('.ffx-bar b');
    if (o.ok) {
      el.classList.add('ok', 'pop'); if (o.great) el.classList.add('great');
      bar.style.width = '100%'; $('.ffx-fr').className = 'ffx-fr f' + (o.from + 1);
      snd(o.great ? 'chest-legend-hit' : 'chest-rare', 0.9);
      $('.ffx-st').innerHTML = stars(o.from + 1, true); setTimeout(() => snd('arc-piko', 0.7, 1.2), 260);
      $('.ffx-msg').textContent = o.great ? '大成功！' : '成功！';
      $('.ffx-sub').textContent = `★${o.from + 1} になった`;
    } else {
      el.classList.add('ng'); bar.style.width = Math.round(o.rate * 100 * 0.85) + '%';
      snd('arc-miss', 0.45, 0.85);
      $('.ffx-msg').textContent = 'おしい！';
      $('.ffx-sub').textContent = `装備はそのまま・次は ${Math.round((o.next || o.rate) * 100)}%`;
    }
    el.classList.add('done'); $('.ffx-tap').textContent = 'タップでとじる';
    setTimeout(() => { stage = 3; }, 350);
  };
  el.addEventListener('click', () => { if (stage < 2) result(); else if (stage >= 3) { el.classList.remove('on'); setTimeout(() => { el.remove(); closeR(); }, 250); } });
  requestAnimationFrame(() => el.classList.add('on'));
  at(150, () => { el.classList.add('gather'); snd('chest-swell', 0.7); stage = 1; });
  at(350, () => { $('.ffx-bar b').style.width = Math.round(o.rate * 100) + '%'; });
  at(1500, () => { el.classList.add('charge'); [0, 220, 440, 620, 780].forEach((d, i) => setTimeout(() => stage < 2 && snd('arc-tick', 0.5, 1 + i * 0.1), d)); });
  at(2500, result);
  return done;
}

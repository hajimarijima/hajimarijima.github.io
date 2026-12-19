// 4 文字の突入の字（12/19 本人「こんな感じで 4 文字に」：太い毛筆・赤い面・金に光るふち・下と右への厚み）。両方の台で使う。
//   字の形は images/slot/brush/<言葉の番号>_<0〜3>.webp（Codex で作った毛筆の字。黒い形だけ・まわりは透明）。
//   ここで色を付ける：奥へ伸びる厚み（暗い赤の段）→ 金のふち（光る）→ 赤い面（上が明るい）→ 左上のつや。1 回作れば覚えておく。
export const BRUSH_WORDS = {
  大当確定: 'w1', 島祭突入: 'w2', 入江突入: 'w3', 激熱確定: 'w4', 確変突入: 'w5',
  狩猟開始: 'h1', 討伐成功: 'h2', 連続狩猟: 'h3', 強敵乱入: 'h4',
};
const SZ = 320, PAD = 34; // 1 文字の絵の大きさ（ふち・厚みのぶん余白）
const cache = {};
const load = (src) => new Promise((ok, ng) => { const im = new Image(); im.onload = () => ok(im); im.onerror = ng; im.src = src; });
function tint(mask, paint) { // 形（透明度）に色を流しこむ
  const c = document.createElement('canvas'); c.width = c.height = SZ; const g = c.getContext('2d');
  g.drawImage(mask, 0, 0); g.globalCompositeOperation = 'source-in'; paint(g); return c;
}
function glyph(im) {
  const m = document.createElement('canvas'); m.width = m.height = SZ; const mg = m.getContext('2d');
  const s = SZ - PAD * 2; mg.drawImage(im, PAD - 6, PAD - 8, s, s); // 厚みが右下へ出るので少し左上に置く
  const out = document.createElement('canvas'); out.width = out.height = SZ; const g = out.getContext('2d');
  // 厚み：右下へ 12 段。奥ほど暗い
  const deep = tint(m, (x) => { x.fillStyle = '#4a0604'; x.fillRect(0, 0, SZ, SZ); });
  const side = tint(m, (x) => { const gr = x.createLinearGradient(0, 0, SZ, SZ); gr.addColorStop(0, '#c8780a'); gr.addColorStop(1, '#6a2a02'); x.fillStyle = gr; x.fillRect(0, 0, SZ, SZ); });
  for (let k = 14; k >= 1; k--) g.drawImage(k > 3 ? deep : side, k * 0.9, k * 1.1);
  // 金のふち：まわりに広げて金色に（上は白っぽく光る）
  const gold = tint(m, (x) => { const gr = x.createLinearGradient(0, 0, 0, SZ); gr.addColorStop(0, '#fffbe0'); gr.addColorStop(0.35, '#ffe066'); gr.addColorStop(0.7, '#ffae1a'); gr.addColorStop(1, '#d06a00'); x.fillStyle = gr; x.fillRect(0, 0, SZ, SZ); });
  for (let a = 0; a < 16; a++) { const r = 7, t = a / 16 * Math.PI * 2; g.drawImage(gold, Math.cos(t) * r, Math.sin(t) * r); }
  // 赤い面（上が明るい朱、下は深い赤）＋かすれの明暗
  const face = tint(m, (x) => { const gr = x.createLinearGradient(0, PAD, 0, SZ - PAD); gr.addColorStop(0, '#ff7a4a'); gr.addColorStop(0.3, '#ff2a14'); gr.addColorStop(0.75, '#d00c06'); gr.addColorStop(1, '#8a0402'); x.fillStyle = gr; x.fillRect(0, 0, SZ, SZ);
    x.globalCompositeOperation = 'source-atop'; for (let i = 0; i < 70; i++) { x.fillStyle = `rgba(${i % 2 ? '255,200,160' : '60,0,0'},${0.05 + (i % 5) * 0.012})`; x.beginPath(); x.ellipse((i * 97) % SZ, (i * 61) % SZ, 30 + (i % 7) * 9, 3 + (i % 3) * 2, -0.5, 0, Math.PI * 2); x.fill(); } });
  // 左上のつや：明るい形の上に面を右下へ少しずらして重ね、左上の縁だけ明るく残す
  const fc = tint(m, (x) => { x.fillStyle = '#ffd8b0'; x.fillRect(0, 0, SZ, SZ); });
  { const x = fc.getContext('2d'); x.globalCompositeOperation = 'source-atop'; x.drawImage(face, 2.5, 3); }
  g.drawImage(fc, 0, 0);
  return out.toDataURL('image/png');
}
// 言葉の 4 文字の絵（data URL）。まだなら作り始め、できていなければ null（その間は立体の字で出す）
export function brushWord(word) {
  const id = BRUSH_WORDS[word]; if (!id || typeof document === 'undefined') return null;
  if (!cache[id]) { cache[id] = { urls: null }; Promise.all([0, 1, 2, 3].map((i) => load(`images/slot/brush/${id}_${i}.webp`))).then((ims) => { cache[id].urls = ims.map(glyph); }).catch(() => { /* 絵がなければ立体の字 */ }); }
  return cache[id].urls;
}
export const brushPreload = (words) => { for (const w of words) brushWord(w); };
// 後ろの集中線（赤〜橙・半透明で台が見える）と火の粉
export const brushBack = () => `<i class="bq-ray" aria-hidden="true"></i><span class="bq-sp" aria-hidden="true">${Array.from({ length: 26 }, (_, i) => { const a = (i * 137.5) % 360 * Math.PI / 180, r = 34 + (i * 29) % 30; return `<i style="--x:${(Math.cos(a) * r).toFixed(1)}vmin;--y:${(Math.sin(a) * r).toFixed(1)}vmin;--d:${((i * 0.37) % 1.4).toFixed(2)}s;--s:${2 + (i % 3)}px"></i>`; }).join('')}</span>`;
export const BRUSH_CSS = `
.sl-app .sl-fx .st.q4.bq{--ts:min(42vw,200px);width:calc(var(--ts) * 2.06);height:calc(var(--ts) * 2.02);max-width:none}
.sl-app .sl-fx .st.q4.bq .t3{width:var(--ts);height:var(--ts);font-size:var(--ts);filter:drop-shadow(0 0 .03em #fff6b0) drop-shadow(0 0 .12em rgba(255,140,20,.9)) drop-shadow(0 .04em .06em rgba(0,0,0,.55))}
.sl-app .sl-fx .st.q4.bq .t3 img{display:block;width:100%;height:100%;animation:bqFlash .5s ease-out calc(var(--i) * .24s + .07s) both}
.sl-app .sl-fx .st.q4.bq .t3:nth-child(1){--x:0px;--y:0px;--tf:rotateY(24deg) rotateZ(-7deg)}
.sl-app .sl-fx .st.q4.bq .t3:nth-child(2){--x:calc(var(--ts) * 1.04);--y:calc(var(--ts) * .02);--tf:rotateY(-24deg) rotateZ(7deg)}
.sl-app .sl-fx .st.q4.bq .t3:nth-child(3){--x:calc(var(--ts) * .02);--y:calc(var(--ts) * 1.0);--tf:rotateY(24deg) rotateZ(-5deg)}
.sl-app .sl-fx .st.q4.bq .t3:nth-child(4){--x:calc(var(--ts) * 1.06);--y:calc(var(--ts) * 1.02);--tf:rotateY(-24deg) rotateZ(5deg)}
.sl-app .sl-fx[data-h] .st.q4.bq .t3{animation:slQ4 .3s cubic-bezier(.2,1.5,.4,1) calc(var(--i) * .24s) both}
.sl-app .sl-fx[data-h] .st.q4.bq.end .t3{animation:slQ4 .3s cubic-bezier(.2,1.5,.4,1) calc(var(--i) * .24s) both,bqEnd .6s ease-out both}
@keyframes bqFlash{0%{filter:brightness(2.6) saturate(.6)}35%{filter:brightness(1.7)}100%{filter:none}}
@keyframes bqEnd{0%{filter:drop-shadow(0 0 .03em #fff6b0) drop-shadow(0 0 .12em rgba(255,140,20,.9)) brightness(1)}35%{filter:drop-shadow(0 0 .08em #fff) drop-shadow(0 0 .35em rgba(255,200,60,1)) brightness(1.5)}100%{filter:drop-shadow(0 0 .03em #fff6b0) drop-shadow(0 0 .14em rgba(255,140,20,.95)) brightness(1.05)}}
.sl-fx .bq-ray{position:absolute;left:50%;top:50%;width:200vmax;height:200vmax;margin:-100vmax 0 0 -100vmax;pointer-events:none;background:repeating-conic-gradient(from 3deg,rgba(255,40,16,.5) 0 1.6deg,transparent 1.6deg 5.2deg,rgba(255,150,40,.34) 5.2deg 6.2deg,transparent 6.2deg 11deg);-webkit-mask:radial-gradient(circle,transparent 4vmax,#000 24vmax,rgba(0,0,0,.5) 60vmax,transparent 90vmax);mask:radial-gradient(circle,transparent 4vmax,#000 24vmax,rgba(0,0,0,.5) 60vmax,transparent 90vmax);animation:bqRay 2.8s ease-out both}
@keyframes bqRay{0%{opacity:0;transform:scale(.5) rotate(-6deg)}12%{opacity:1}100%{opacity:.8;transform:scale(1.08) rotate(3deg)}}
.sl-fx .bq-sp{position:absolute;left:50%;top:50%;width:0;height:0;pointer-events:none}
.sl-fx .bq-sp i{position:absolute;width:var(--s);height:var(--s);border-radius:50%;background:#ffe27a;box-shadow:0 0 6px 2px rgba(255,120,20,.9);opacity:0;animation:bqSp 1.3s ease-out var(--d) infinite}
/* 演出の字を読ませる（12/19 本人「〇〇終了の字、裏のブラーが効きすぎて読めない」）：光のもや・ぼかしをやめ、後ろに半透明の暗い帯、字のふちを太く・影をくっきり */
.sl-app .sl-fx .w::before{left:-60vw;right:-60vw;top:-12%;bottom:-12%;border-radius:0;background:linear-gradient(180deg,transparent,rgba(0,0,0,.58) 20%,rgba(0,0,0,.58) 80%,transparent);filter:none;opacity:1;mix-blend-mode:normal;animation:none}
.sl-app .sl-fx::before{opacity:.28}
.sl-app .sl-fx .tx::before,.sl-app .sl-cap::before{filter:none}
.sl-app .sl-fx .w .t3{filter:drop-shadow(0 .05em 0 rgba(0,0,0,.85)) drop-shadow(0 0 .05em #000) drop-shadow(0 0 .18em var(--gl,#fff))}
.sl-app .sl-fx .w .t3 i{-webkit-text-stroke:calc(var(--ts) * .055) var(--dk,#000);paint-order:stroke fill}@keyframes bqSp{0%{transform:translate(0,0) scale(1.4);opacity:0}10%{opacity:1}100%{transform:translate(var(--x),var(--y)) scale(.4);opacity:0}}
`;
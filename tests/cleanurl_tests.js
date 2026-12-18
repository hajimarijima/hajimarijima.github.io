'use strict';
// アドレスに .html を出さない（12/19）：島の中のリンクは .html なし・行き先のページがある（404 なし）・古い .html のリンクも開ける・sw はオフラインでも .html なしで返す
const fs = require('fs');
const path = require('path');
const assert = require('assert');

module.exports = ({ t, ROOT }) => {
  const rootHtml = fs.readdirSync(ROOT).filter((f) => /\.html$/.test(f));
  const SKIP_DIR = new Set(['node_modules', 'video', 'docs', 'data', 'data_archive', 'tools', 'tests', 'i', 'og', '.git', '.github']);
  const files = [];
  (function walk(d, rel) {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      if (e.isDirectory()) { if (!SKIP_DIR.has(e.name) && !e.name.startsWith('.')) walk(path.join(d, e.name), rel + e.name + '/'); }
      else if (/\.(js|html)$/.test(e.name) && e.name !== 'sw.js') files.push(rel + e.name);
    }
  })(ROOT, '');

  t('.html なしのアドレス：どの .html にも、開いたら .html を消してアドレスを .html なしに直す一文がある', () => {
    assert.ok(rootHtml.length > 10);
    for (const f of rootHtml) {
      const s = fs.readFileSync(path.join(ROOT, f), 'utf8');
      assert.ok(/history\.replaceState\(history\.state,'',m\[1\]\+\(m\[2\]\|\|''\)\+location\.search\+location\.hash\)/.test(s), f + ' に .html を消す一文がない');
    }
  });

  t('.html なしのアドレス：島の中のリンク（href・location・window.open）は .html なしで、行き先のページがある（404 なし）', () => {
    const RE = /(?:href=|location\.(?:assign|replace)\(|location\.href\s*=\s*|window\.open\()\s*\\?["']([A-Za-z0-9_./-]*)(?=[?#"'\\])/g;
    const bad = [], miss = [];
    let n = 0;
    for (const f of files) {
      const s = fs.readFileSync(path.join(ROOT, f), 'utf8');
      for (const m of s.matchAll(RE)) {
        const u = m[1];
        if (!u) continue;
        n++;
        if (/\.html$/.test(u)) { bad.push(f + ': ' + u); continue; }
        const p = u.replace(/^\.\//, '');
        const ok = p === '' || p === '.' ? fs.existsSync(path.join(ROOT, 'index.html'))
          : /\.[a-z0-9]+$/i.test(p) ? fs.existsSync(path.join(ROOT, p))
          : fs.existsSync(path.join(ROOT, p + '.html')) || fs.existsSync(path.join(ROOT, p, 'index.html'));
        if (!ok) miss.push(f + ': ' + u);
      }
    }
    assert.ok(n > 50, 'リンクが見つかっていない（' + n + '）');
    assert.deepStrictEqual(bad, [], '.html つきのリンクが残っている');
    assert.deepStrictEqual(miss, [], '行き先のページがない（404）');
  });

  t('.html なしのアドレス：sw はオフラインで /play に play.html・/ に index.html を返す', () => {
    const sw = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
    assert.ok(/url\.pathname\.endsWith\('\/'\) \? url\.pathname \+ 'index\.html' : url\.pathname \+ '\.html'/.test(sw), 'sw に .html なしの受け止めがない');
    assert.ok(/!\/\\\.\[a-z0-9\]\+\$\/i\.test\(url\.pathname\)/.test(sw), '拡張子のある物（画像など）には .html を付けない');
  });

  t('.html なしのアドレス：DM の村人ページのリンクは /i/N（.html なし）', () => {
    const w = fs.readFileSync(path.join(ROOT, 'tools', 'webhook', 'worker.mjs'), 'utf8');
    assert.ok(!/'i\/' \+ [^\n;]*\+ '\.html'/.test(w), 'worker の i/ のリンクに .html が残っている');
  });
};

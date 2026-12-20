// 画面の JS が全部モジュールとして読めるか（12/19：書きまちがい 1 つで遊ぶ・秘境ハンターの画面がまるごと出なくなったため）
const fs = require('fs'), path = require('path'), os = require('os'), { execFileSync } = require('child_process');
module.exports = ({ t, ROOT }) => {
  t('画面の JS（js/ の下すべて）が、ブラウザと同じモジュールの形で読める', () => {
    const bad = [], tmp = path.join(os.tmpdir(), 'town_syntax_check.mjs');
    const walk = (d) => { for (const n of fs.readdirSync(d)) { const p = path.join(d, n); if (fs.statSync(p).isDirectory()) walk(p); else if (n.endsWith('.js')) { fs.copyFileSync(p, tmp); try { execFileSync(process.execPath, ['--check', tmp], { stdio: 'pipe' }); } catch (e) { bad.push(path.relative(ROOT, p) + '：' + String(e.stderr || e.message).split('\n').slice(0, 4).join(' ')); } } } };
    walk(path.join(ROOT, 'js'));
    if (bad.length) throw new Error('読めない JS があります：\n' + bad.join('\n'));
  });
};

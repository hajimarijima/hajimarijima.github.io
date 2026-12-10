// 自由記入の代わりに「選ぶ」言葉（好きな食べ物・趣味・ひとこと・チャット）。一覧は js/choices.json の 1 か所
//   （tools/*.js は require、受け口 tools/webhook/worker.mjs はサイトの /js/choices.json を読む）。
//   一覧にない文（前に自由に書かれた物）は画面に出さない：pick(kind, s) は一覧にある時だけその文、ない時は ''
let C = {};
try {
  if (typeof window === 'undefined' && typeof process !== 'undefined' && process.versions && process.versions.node) {
    const fs = await import('node:fs');
    C = JSON.parse(fs.readFileSync(new URL('./choices.json', import.meta.url), 'utf8'));
  } else {
    const r = await fetch(new URL('./choices.json', import.meta.url));
    if (r.ok) C = await r.json();
  }
} catch (e) { C = {}; } // 読めない時は何も出さない（選べない）
export const CHOICES = C;
export const listOf = (kind) => (Array.isArray(C[kind]) ? C[kind] : []);
export const inChoices = (kind, s) => typeof s === 'string' && listOf(kind).includes(s);
export const pick = (kind, s) => (inChoices(kind, typeof s === 'string' ? s.trim() : s) ? s.trim() : '');

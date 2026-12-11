// ダンジョンの小さなドット絵のアイコン（10×10 点）：役職・状態・技。rules.js のアイコン名 'px:名前' で使う。
//   1 文字が 1 点（. はすき間）。色は PAL。ふちは暗い色で囲み、明るい点と暗い点で立体に見せる
export const PAL = {
  k: '#1a0f14', w: '#ffffff', l: '#dfe5ec', g: '#9aa2ab', d: '#5a6068', y: '#f0c850', o: '#f08a24', r: '#e8303a', R: '#a01a24',
  b: '#4f8fe0', B: '#2a4a9a', c: '#9fd8ff', p: '#b070ff', P: '#5a2a8a', G: '#6ad04a', D: '#2e7a2a', n: '#a06a3a', N: '#5a3a1a', s: '#ffd9a8',
};
export const PIX = {
  sword: ['........kk', '.......klk', '......klwk', '.....klwk.', '..k.klwk..', '..kklwk...', '...yyk....', '..ynyy....', '.nnk.yk...', 'nnk.......'],
  shield: ['.kkkkkkkk.', 'kbbbybbBBk', 'kbcbybbbBk', 'kbbyyyybBk', 'kbbbybbbBk', 'kbbbybbbBk', '.kbbybbBk.', '.kbbbbBBk.', '..kbbBBk..', '...kkkk...'],
  staff: ['......kkk.', '.....korok', '.....krrRk', '......kkk.', '.....knk..', '....knk...', '...knk....', '..knk.....', '.knk......', '.kk.......'],
  skull: ['..kkkkkk..', '.kwwwwwwk.', 'kwwwwwwwlk', 'kwkkwwkkwk', 'kwkpwwkpwk', 'kwwwkkwwlk', '.kwwwwwlk.', '..kwlwlk..', '..kkkkkk..', '..........'],
  holy: ['...kkkk...', '.kkwwwwkk.', '.kwwGGwwk.', 'kwwwGGwwwk', 'kwGGGGGGwk', 'kwGGGGGGwk', 'kwwwGGwwwk', '.kwwGGwwk.', '.kkwwwwkk.', '...kkkk...'],
  bow: ['.kkk......', '.knnk.....', '.k..nk....', '.k...nk...', '.k...nk..y', 'llllllllyy', '.k...nk..y', '.k..nk....', '.knnk.....', '.kkk......'],
  dagger: ['........k.', '.......klk', '......klwk', '.....klwk.', '....klwk..', '..k.kwk...', '..kkkk....', '..nkk.....', '.nnk......', '.kk.......'],
  note: ['....kk....', '....kyk...', '....kyyk..', '....kykyk.', '....kk.kk.', '....k.....', '.kkkk.....', 'kyyyk.....', 'kyyyk.....', '.kkk......'],
  guard: ['.kkkkkkkk.', 'kllllggddk', 'klwllgggdk', 'kllllgggdk', 'kllggggddk', 'klggggdddk', '.kgggdddk.', '.kggdddk..', '..kgddk...', '...kkk....'],
  cover: ['.kkkkkkkk.', 'kccbbbbBBk', 'kcbbwwbbBk', 'kbbbwwbbBk', 'kbbwwwwbBk', 'kbbbwwbbBk', '.kbwbbwBk.', '.kbbbbBBk.', '..kbbBBk..', '...kkkk...'],
  taunt: ['.k........', '.krrrrrk..', '.krrwrrrk.', '.krrwrrRk.', '.krrrrRk..', '.krrwRRk..', '.kkkkkk...', '.k........', '.k........', 'kkk.......'],
  barrier: ['...kkkk...', '.kkywwykk.', '.ky....yk.', 'ky......yk', 'ky..ss..yk', 'ky.ssss.yk', 'ky.ssss.yk', 'kyyyyyyyyk', 'kkkkkkkkkk', '..........'],
  haste: ['..........', 'kk...kk...', 'kck..kck..', '.kck..kck.', '..kck..kck', '..kck..kck', '.kck..kck.', 'kck..kck..', 'kk...kk...', '..........'],
  power: ['....kk....', '...kook...', '..kooyok..', '.koooyook.', 'kkkooyokkk', '...kook...', '...kook...', '...kook...', '...kRRk...', '...kkkk...'],
  atkdown: ['...kkkk...', '...kook...', '...kook...', '...kook...', 'kkkkookkkk', '.koooooRk.', '..kooooRk.', '...koRk...', '....kk....', '..........'],
  defdown: ['.kkkkkkkk.', 'kggglkgddk', 'kglggkgddk', 'kggggkkgdk', 'kgggkkggdk', 'kggkgggddk', '.kggkgddk.', '.kgggkddk.', '..kggddk..', '...kkkk...'],
  poison: ['....kk....', '...kGGk...', '..kGwGGk..', '.kGwGGGGk.', '.kGGGGGDk.', 'kGGGGGGDDk', 'kGGGGGDDDk', '.kGGGDDDk.', '..kkDDkk..', '....kk....'],
  bleed: ['....kk....', '...krrk...', '..krwrrk..', '.krwrrrrk.', '.krrrrrRk.', 'krrrrrrRRk', 'krrrrrRRRk', '.krrrRRRk.', '..kkRRkk..', '....kk....'],
  ice: ['....kk....', '...kcwk...', '.k.kcck.k.', 'kck.kc.kck', '.kckcckck.', '.kckcckck.', 'kck.kc.kck', '.k.kcck.k.', '...kcbk...', '....kk....'],
  meteor: ['.......kk.', '......kyok', '.....kyok.', '..kkkook..', '.knnNkk...', 'knnnnNk...', 'knNnnNk...', 'knnnNNk...', '.kNNNk....', '..kkk.....'],
  slow: ['.kkkkkkkk.', '.kyyyyyyk.', '..kssssk..', '...kssk...', '....kk....', '....kk....', '...k..k...', '..k.ss.k..', '.kyyyyyyk.', '.kkkkkkkk.'],
  stun: ['..kkkkk...', '.kyyyyyk..', 'ky.....yk.', 'ky.kkk.yk.', 'ky.kyk.yk.', 'ky.ky..yk.', 'ky.kyyyk..', 'ky..kkk...', '.kyyyyyyk.', '..kkkkkk..'],
};
// SVG にする（size は表示の大きさ px）
export function pix(name, size = 16, cls = '') {
  const P = PIX[name]; if (!P) return '';
  let r = '';
  P.forEach((row, y) => { for (let x = 0; x < row.length; x++) { const c = PAL[row[x]]; if (c) r += `<rect x="${x}" y="${y}" width="1" height="1" fill="${c}"/>`; } });
  return `<svg class="dgpx${cls ? ' ' + cls : ''}" width="${size}" height="${size}" viewBox="0 0 10 10" shape-rendering="crispEdges" aria-hidden="true">${r}</svg>`;
}

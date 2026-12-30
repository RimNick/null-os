import { mix, type Pen } from './pen';
import type { Unlock } from './unlocks';
import { cross } from './live';

/** One drawable option. `d` draws the front; `back` draws behind the head. */
export type Part = {
  id: string; name: string; u?: Unlock;
  /** `f` is which picture of the loop this is (`live.ts`); 0 is the still one. */
  d?: (p: Pen, f: number) => void;
  back?: (p: Pen, f: number) => void;
  /** What leaves the face: drawn over the hair. */
  over?: (p: Pen, f: number) => void;
  /** Eyes: a thin dark line around them, for colours that skin would swallow. */
  ring?: boolean;
  /** Hats that close around the head: ears and horns stay inside. */
  wraps?: boolean;
  /** Draws itself differently for each picture of the loop. */
  live?: boolean;
  /** Hats: hair above this row is tucked away. */
  clip?: number;
  /** Covers the whole head: hair, brows, eyewear and marks underneath are not drawn. */
  full?: boolean;
  /** Drawn flat: no automatic shading or outline. */
  raw?: boolean;
};

// Head box: x 11–28, y 10–31. Left eye x 14–17, right eye x 22–25, rows 18–21. Mouth x 16–23, rows 26–28. Shoulders from row 33.

/** The head as a rounded shape, lit from the upper left. Called before the features go on. */
const band = (p: Pen, x0 = 11, x1 = 28, y0 = 8, y1 = 32) => {
  const all = [...p.px], s = p.col('s');
  // Only the head itself: ears, neck and horns must not soften its edge.
  for (let y = 0; y < 40; y++) for (let x = 0; x < 40; x++) if (x < x0 || x > x1 || y < y0 || y > y1 || all[y * 40 + x] !== s) p.px[y * 40 + x] = '';
  p.shade({ only: s, skin: true });
  for (let i = 0; i < all.length; i++) if (all[i] && !p.px[i]) p.px[i] = all[i];
};
/** What makes a person's face: shade in the eye sockets, a lit cheek and a soft shadow under the lip. */
const flesh = (p: Pen) => p.rect(14, 17, 4, 1, 'f').rect(22, 17, 4, 1, 'f').rect(14, 22, 3, 1, 'f').rect(23, 22, 3, 1, 'S').rect(13, 24, 3, 1, 'h').rect(12, 23, 3, 1, 'h').rect(17, 28, 5, 1, 'l').rect(18, 29, 5, 1, 'f');
const neck = (p: Pen) => p.rect(16, 29, 8, 6, 'S').rect(16, 32, 8, 3, 's').rect(16, 31, 8, 1, 'z');
const nose = (p: Pen) => p.spr(18, 19, '_lf_/_lf_/_lf_/_hlf/lhlS/_Szz');
const ears = (p: Pen) => p.rect(9, 18, 2, 5, 'h').dot(10, 20, 'S').rect(29, 18, 2, 5, 'S').dot(29, 20, 'z');

export const FACES: Part[] = [
  { id: 'classic', name: 'Classic', d: (p) => { neck(p); ears(p); p.poly([[13, 9], [26, 9], [28, 12], [28, 27], [25, 31], [14, 31], [11, 27], [11, 12]], 's'); band(p); flesh(p); nose(p); } },
  { id: 'round', name: 'Round', d: (p) => { neck(p); ears(p); p.ell(19.5, 20.5, 9.5, 11.5, 's'); band(p, 10, 29); flesh(p); nose(p); } },
  { id: 'square', name: 'Square jaw', d: (p) => { neck(p); ears(p); p.rect(11, 9, 18, 22, 's').cut(11, 9, 1, 1).cut(28, 9, 1, 1); p.rect(13, 30, 14, 2, 's'); band(p); flesh(p); nose(p); p.rect(19, 30, 2, 1, 'S'); } },
  { id: 'long', name: 'Long', d: (p) => { neck(p); ears(p); p.poly([[14, 8], [25, 8], [27, 11], [27, 27], [23, 32], [16, 32], [12, 27], [12, 11]], 's'); band(p, 12, 27); flesh(p); nose(p); } },
  { id: 'sharp', name: 'Sharp', d: (p) => { neck(p); ears(p); p.poly([[13, 9], [26, 9], [28, 12], [28, 23], [21, 32], [18, 32], [11, 23], [11, 12]], 's'); band(p); flesh(p); nose(p); p.line(13, 24, 16, 27, 'S').line(26, 24, 23, 27, 'z'); } },
  { id: 'elf', name: 'Pointed ears', d: (p) => { neck(p); p.poly([[11, 17], [5, 13], [8, 20], [11, 23]], 's').line(7, 15, 10, 19, 'S').poly([[28, 17], [34, 13], [31, 20], [28, 23]], 'S').line(32, 15, 29, 19, 'z'); p.poly([[13, 9], [26, 9], [28, 12], [28, 25], [22, 32], [17, 32], [11, 25], [11, 12]], 's'); band(p); flesh(p); nose(p); } },
  { id: 'android', name: 'Android', u: ['trades', 25], d: (p) => { p.rect(16, 29, 8, 7, 'q').rect(17, 31, 6, 1, 'M').rect(17, 33, 6, 1, 'M'); p.rect(8, 17, 3, 7, 'M').rect(8, 18, 1, 5, 'm').rect(29, 17, 3, 7, 'q'); p.poly([[13, 9], [26, 9], [28, 11], [28, 28], [26, 31], [13, 31], [11, 28], [11, 11]], 's'); band(p); p.line(19, 9, 19, 15, 'S').line(11, 24, 15, 24, 'S').line(15, 24, 15, 31, 'S').line(28, 24, 24, 24, 'z').line(24, 24, 24, 31, 'z').dot(13, 12, 'n').dot(13, 28, 'z').dot(26, 28, 'z').rect(18, 23, 4, 1, 'S'); } },
  { id: 'signal', name: 'Signal screen', u: ['matches', 5], d: (p) => { p.rect(17, 30, 6, 6, 'q'); p.rect(9, 9, 22, 21, 's').rect(9, 9, 22, 1, 'h').rect(9, 9, 1, 21, 'h').rect(30, 9, 1, 21, 'S').rect(9, 29, 22, 1, 'S'); p.rect(11, 11, 18, 17, 'k').rect(12, 12, 16, 15, 'x'); for (let y = 13; y < 27; y += 2) p.rect(12, y, 16, 1, '#132219'); } },
  { id: 'cat', name: 'Cat', u: ['profitable', 15], d: (p) => { neck(p); p.poly([[11, 14], [10, 4], [18, 9]], 's').poly([[28, 14], [29, 4], [21, 9]], 'S').poly([[12, 11], [12, 7], [15, 9]], 'i').poly([[27, 11], [27, 7], [24, 9]], 'I'); p.ell(19.5, 20, 10, 11, 's'); band(p, 9, 30); p.ell(19.5, 26, 5, 4, 'h').spr(18, 23, 'iiii/_ii_').line(7, 23, 12, 24, 'w').line(7, 27, 12, 26, 'w').line(32, 23, 27, 24, 'w').line(32, 27, 27, 26, 'w'); } },
  { id: 'fox', name: 'Fox', u: ['quickWins', 10], d: (p) => { neck(p); p.poly([[11, 14], [8, 2], [18, 9]], 's').poly([[28, 14], [31, 2], [21, 9]], 'S').poly([[11, 10], [10, 6], [14, 9]], 'k').poly([[28, 10], [29, 6], [25, 9]], 'k'); p.poly([[13, 8], [26, 8], [30, 15], [29, 23], [21, 33], [18, 33], [10, 23], [9, 15]], 's'); band(p, 9, 30); p.poly([[11, 23], [16, 24], [19, 29], [18, 32], [13, 27]], 'w').poly([[28, 23], [23, 24], [20, 29], [21, 32], [26, 27]], 'W').spr(18, 23, 'kkkk/_kk_'); } },
  { id: 'frog', name: 'Frog', u: ['longWins', 5], d: (p) => { neck(p); p.ell(15.5, 15, 5, 5, 's').ell(23.5, 15, 5, 5, 's'); p.ell(19.5, 23, 12, 9, 's'); band(p, 8, 31); p.dot(18, 23, 'z').dot(21, 23, 'z').ell(19.5, 30, 6, 1.6, 'h'); } },
  { id: 'lizard', name: 'Lizard', u: ['mirage', 1], d: (p) => { neck(p); for (let i = 0; i < 4; i++) p.poly([[14 + i * 3, 9], [16 + i * 3, 4 + (i % 2)], [18 + i * 3, 9]], 'S'); p.poly([[13, 8], [26, 8], [30, 14], [29, 24], [25, 32], [14, 32], [10, 24], [9, 14]], 's'); band(p, 9, 30); for (const [x, y] of [[13, 12], [17, 11], [22, 12], [26, 13], [12, 25], [15, 29], [25, 28], [27, 24]]) p.spr(x, y, 'S_/_S'); p.dot(18, 24, 'z').dot(21, 24, 'z'); } },
  { id: 'alien', name: 'Visitor', u: ['historical', 10], d: (p) => { p.rect(18, 29, 4, 7, 'S'); p.poly([[14, 7], [25, 7], [30, 12], [30, 19], [22, 32], [17, 32], [9, 19], [9, 12]], 's'); band(p, 9, 30, 6); p.spr(12, 9, 'hhh/h').dot(18, 24, 'z').dot(21, 24, 'z'); } },
  { id: 'skull', name: 'Skull', u: ['swan', 1], d: (p) => { p.rect(17, 30, 6, 6, 'M').rect(17, 32, 6, 1, 'q').rect(17, 34, 6, 1, 'q'); p.poly([[14, 7], [25, 7], [29, 11], [29, 21], [26, 25], [26, 31], [13, 31], [13, 25], [10, 21], [10, 11]], 'w'); p.rect(27, 10, 2, 12, 'W').rect(24, 25, 2, 6, 'W').rect(12, 16, 7, 7, 'k').rect(21, 16, 7, 7, 'k').cut(0, 0, 0, 0).spr(18, 22, '_kk_/kkkk').line(22, 8, 24, 12, 'M').line(24, 12, 23, 14, 'M'); for (let x = 14; x < 26; x += 2) p.rect(x, 28, 1, 3, 'M'); } },
  { id: 'ghost', name: 'Ghost', u: ['phantom', 1], d: (p) => { p.poly([[14, 7], [25, 7], [30, 13], [30, 29], [28, 32], [26, 29], [23, 33], [20, 29], [17, 33], [14, 29], [11, 32], [9, 29], [9, 13]], 's'); band(p, 8, 31, 6, 34); p.px.forEach((c, i) => { if (c) p.px[i] = mix(c, '#eaf4ff', 0.68); }); p.rect(12, 23, 3, 1, '#c3d3ea').rect(25, 23, 3, 1, '#a9bbd6'); } },
  { id: 'bear', name: 'Bear', u: ['bear', 1], d: (p) => { neck(p); p.ell(11, 10, 4, 4, 's').ell(28, 10, 4, 4, 'S').ell(11, 10, 2, 2, 'z').ell(28, 10, 2, 2, 'z'); p.ell(19.5, 20, 11, 12, 's'); band(p, 8, 31); p.ell(19.5, 26.5, 5.5, 4.5, 'h').spr(17, 22, '_kkkk_/_kkkk_/__kk__'); } },
  { id: 'bull', name: 'Bull', u: ['bull', 1], d: (p) => { neck(p); p.poly([[11, 12], [5, 10], [4, 4], [8, 7], [13, 9]], 'y').poly([[28, 12], [34, 10], [35, 4], [31, 7], [26, 9]], 'W').rect(6, 16, 5, 3, 's').rect(29, 16, 5, 3, 'S'); p.poly([[13, 8], [26, 8], [29, 13], [27, 25], [25, 32], [14, 32], [12, 25], [10, 13]], 's'); band(p, 10, 29); p.ell(19.5, 28, 7, 4.5, 'h').rect(15, 26, 2, 2, 'z').rect(23, 26, 2, 2, 'z'); } },
  { id: 'golem', name: 'Stone golem', u: ['rank', 4], d: (p) => { p.rect(15, 29, 10, 7, 'S'); p.poly([[12, 7], [22, 6], [29, 9], [30, 20], [28, 31], [12, 32], [9, 24], [10, 11]], 's'); band(p, 9, 30); p.line(22, 6, 20, 11, 'z').line(20, 11, 23, 14, 'z').line(10, 24, 14, 26, 'z').line(14, 26, 13, 31, 'z').line(29, 22, 25, 25, 'z').rect(12, 16, 16, 2, 'S').rect(18, 22, 4, 3, 'S').rect(18, 24, 4, 1, 'z').dot(26, 28, 'n').dot(27, 29, 'n'); } },
  { id: 'wraith', name: 'NULL wraith', u: ['rank', 8], d: (p) => { p.poly([[13, 7], [26, 7], [30, 12], [29, 26], [22, 34], [17, 34], [10, 26], [9, 12]], 'k'); p.poly([[14, 9], [25, 9], [28, 13], [27, 25], [21, 32], [18, 32], [12, 25], [11, 13]], '#0c1610'); p.line(17, 14, 14, 21, 'N').line(21, 12, 25, 24, '#17301c').rect(17, 34, 6, 3, 'k'); } },
];

/** Eyes: one sprite per eye (4–5 wide), so each look can differ left and right. `v` is the chosen eye colour. */
const eyes = (l: string, r = l, y = 18, x = 14) => (p: Pen) => { p.spr(x, y, l); p.spr(x + 8, y, r); };
export const EYES: Part[] = [
  { id: 'classic', name: 'Classic', d: eyes('wwkk/wwkk/kkkk/kkkk') },
  { id: 'iris', name: 'Clear', d: eyes('kkkk/wvkw/wvkw/_WW_') },
  { id: 'wide', name: 'Wide awake', d: eyes('_ww_/wwvk/wwkk/_ww_') },
  { id: 'calm', name: 'Calm', d: eyes('SSSS/kkkk/wvkw/_SS_') },
  { id: 'sleepy', name: 'Sleepy', d: eyes('____/SSSS/kkkk/wkkw') },
  { id: 'closed', name: 'At peace', d: eyes('____/k__k/_kk_') },
  { id: 'happy', name: 'Smiling', d: eyes('_kk_/k__k') },
  { id: 'wink', name: 'Wink', d: eyes('wwkk/wwkk/kkkk/kkkk', '____/____/kkkk/___k') },
  { id: 'dots', name: 'Dots', d: eyes('____/_kk_/_kk_') },
  { id: 'side', name: 'Side eye', d: eyes('kkkk/wwvk/wwvk/_WW_') },
  { id: 'focus', name: 'Focused', d: eyes('k___/kkk_/wvkk/_ww_', '___k/_kkk/kkvw/_ww_') },
  { id: 'big', name: 'Big shine', d: eyes('kkkkk/kwwvk/kwvvk/kvvwk/_kkk_', 'kkkkk/kwwvk/kwvvk/kvvwk/_kkk_', 17, 13) },
  { id: 'lashes', name: 'Lashes', d: eyes('k_____/_kkkkk/_kwvkw/_kwvkw/__WWW', 'kkkkk_/wvkwk_/wvkwk_/_WWW_', 17, 12) },
  { id: 'tired', name: 'Up all night', u: ['matches', 10], d: eyes('SSSS/kkkk/rvkr/_rr_/zzzz') },
  { id: 'teary', name: 'It went to zero', u: ['trades', 50], live: true, d: (p, f) => { eyes('wwkk/wvkk/kkkk/uuuu')(p); for (const x of [15, 23]) for (const o of [0, 5]) { const y = 22 + Math.floor(cross(f, o, 10, 2)); p.spr(x, y, y > 28 ? '_u' : 'uu/_u'); } } },
  { id: 'cat', ring: true, name: 'Slit', u: ['quickWins', 5], d: eyes('_vv_/vvkv/vvkv/_vv_') },
  { id: 'odd', name: 'Two colours', u: ['comebacks', 1], d: eyes('kkkk/wuUw/wuUw/_WW_', 'kkkk/wgGw/wgGw/_WW_') },
  { id: 'updown', ring: true, name: 'Long and short', u: ['profitable', 40], d: eyes('_nn_/nnnn/_nn_/_nn_', '_rr_/_rr_/rrrr/_rr_') },
  { id: 'hearts', ring: true, name: 'In love with it', u: ['longWins', 10], live: true, d: (p, f) => { const big = f % 16 < 3; for (const x of [13, 21]) p.spr(x, 17, big ? 'r___r/rrwrr/rrrrr/rrrrr/_rrr_/__r__' : 'r___r/rrrrr/rrrrr/_rrr_/__r__'); } },
  { id: 'stars', ring: true, name: 'Starstruck', u: ['wins', 10], d: eyes('__g__/ggggg/_ggg_/_g_g_', '__g__/ggggg/_ggg_/_g_g_', 17, 13) },
  { id: 'coins', ring: true, name: 'Coin eyes', u: ['bank', 2500], live: true, d: (p, f) => { const s = Math.floor(f / 4) % 4; for (const x of [13, 21]) if (s === 0) p.spr(x, 17, '_ggg_/gyGgg/gyGgG/gyGgG/_GGG_'); else if (s === 2) p.rect(x + 2, 17, 1, 5, 'y'); else p.spr(x + 1, 17, '_g_/gyG/gyG/gyG/_G_'); } },
  { id: 'crosses', name: 'Knocked out', u: ['matches', 25], d: eyes('k__k/_kk_/_kk_/k__k') },
  { id: 'spiral', name: 'Dizzy', u: ['blitzWins', 3], live: true, d: (p, f) => { const turnOnce = (r: string) => { const g = r.split('/'); return g.map((_, y) => g.map((__, x) => g[4 - x][y]).join('')).join('/'); }; let l = 'kkkkk/k___k/k_k_k/k_kkk/k____', q = 'kkkkk/k___k/k_k_k/kkk_k/____k'; for (let i = Math.floor(f / 4) % 4; i > 0; i--) { l = turnOnce(l); q = turnOnce(q); } eyes(l, q, 17, 13)(p); } },
  { id: 'glow', ring: true, name: 'Glowing', u: ['amethyst', 5], d: eyes('_vv_/vwwv/vwwv/_vv_') },
  { id: 'hollow', name: 'Hollow', u: ['phantom', 1], d: eyes('kkkkk/kkkkk/kkvkk/kkkkk/_kkk_', 'kkkkk/kkkkk/kkvkk/kkkkk/_kkk_', 17, 13) },
  { id: 'cyber', name: 'Cyber eye', u: ['drills', 25], d: eyes('kkkk/wvkw/wvkw/_WW_', '_mmmm_/mkrrkm/mrwrrm/mkrrkm/_mmmm_') },
  { id: 'candles', ring: true, name: 'Candle eyes', u: ['emerald', 25], d: eyes('_n__/nnn_/nnn_/nnn_/_n__', '__r_/_rrr/_rrr/_rrr/__r_', 17) },
  { id: 'third', name: 'Third eye', u: ['lessons', 12], d: (p) => { eyes('____/k__k/_kk_')(p); p.spr(17, 12, '__kk__/_wvvw_/_wvvw_/__ww__'); } },
  { id: 'laser', name: 'Laser', u: ['gold', 10], live: true, d: (p) => p.rect(13, 17, 6, 5, 'k').rect(21, 17, 6, 5, 'k').rect(14, 18, 4, 3, 'r').rect(22, 18, 4, 3, 'r'), over: (p, f) => { const r = f % 8 < 4 ? 1 : 0; p.poly([[16, 19], [0, 27], [0, 29 + r]], 'r').line(16, 19, 0, 28, 'i').poly([[23, 19], [39, 27], [39, 29 + r]], 'r').line(23, 19, 39, 28, 'i').rect(15, 18, 2, 2, 'w').rect(23, 18, 2, 2, 'w'); } },
  { id: 'slashes', ring: true, name: 'Twin slash', u: ['rank', 6], d: eyes('__nn/_nn_/_nn_/nn__/nn__', '__nn/_nn_/_nn_/nn__/nn__', 17) },
];

export const BROWS: Part[] = [
  { id: 'none', name: 'None' },
  { id: 'soft', name: 'Soft', d: (p) => p.both((q) => q.rect(13, 15, 5, 1, 'b')) },
  { id: 'thick', name: 'Thick', d: (p) => p.both((q) => q.rect(13, 14, 5, 2, 'b').dot(12, 15, 'b')) },
  { id: 'raised', name: 'Raised', d: (p) => p.both((q) => q.spr(13, 13, '_bbb_/b___b')) },
  { id: 'angry', name: 'Angry', d: (p) => p.both((q) => q.spr(12, 14, 'bb____/_bbbb_/___bbb')) },
  { id: 'worried', name: 'Worried', d: (p) => p.both((q) => q.spr(12, 14, '___bbb/_bbbb_/bb____')) },
  { id: 'doubt', name: 'Not convinced', d: (p) => p.rect(13, 16, 5, 1, 'b').spr(22, 13, '_bbbb/b____') },
  { id: 'uni', name: 'One line', u: ['trades', 30], d: (p) => p.rect(13, 15, 14, 2, 'b').cut(19, 16, 2, 1) },
  { id: 'cut', name: 'Slit', u: ['duelWins', 1], d: (p) => p.both((q) => q.rect(12, 14, 6, 2, 'b')).cut(24, 14, 1, 2) },
  { id: 'bushy', name: 'Old hand', u: ['matches', 50], d: (p) => p.both((q) => q.spr(11, 13, '_b_b_b_/bbbbbbb/bb_bbb_')) },
  { id: 'gold', name: 'Gold pair', u: ['gold', 5], d: (p) => p.both((q) => q.rect(13, 14, 5, 2, 'g').rect(13, 15, 5, 1, 'G')) },
];

export const MOUTHS: Part[] = [
  { id: 'flat', name: 'Flat', d: (p) => p.rect(16, 27, 8, 1, 'z') },
  { id: 'smile', name: 'Smile', d: (p) => p.spr(15, 26, 'z________z/_zzzzzzzz_') },
  { id: 'frown', name: 'Frown', d: (p) => p.spr(15, 26, '_zzzzzzzz_/z________z') },
  { id: 'smirk', name: 'Smirk', d: (p) => p.spr(16, 25, '_______zz/______zz/zzzzzz') },
  { id: 'grin', name: 'Grin', d: (p) => p.spr(15, 25, 'kkkkkkkkkk/kwwwwwwwwk/_kwwwwwwk_/__kkkkkk__') },
  { id: 'open', name: 'Open', d: (p) => p.spr(16, 25, '_kkkkkk_/kkkkkkkk/kkrrrrkk/_krrrrk_') },
  { id: 'gasp', name: 'Gasp', d: (p) => p.ell(19.5, 27, 2, 2.4, 'k').dot(19, 28, 'r').dot(20, 28, 'r') },
  { id: 'lips', name: 'Lips', d: (p) => p.spr(16, 25, '_rr__rr_/rrrrrrrr/RRRRRRRR/_rrrrrr_/__rrrr__') },
  { id: 'teeth', name: 'Gritted', d: (p) => p.spr(15, 25, 'kkkkkkkkkk/kwkwkwkwkk/kkkkkkkkkk/kwkwkwkwkk/_kkkkkkkk_') },
  { id: 'tongue', name: 'Tongue out', d: (p) => p.spr(16, 26, 'kkkkkkkk/_kkkkkk_/___iIi__/___iIi__/____i___') },
  { id: 'whistle', name: 'Whistle', d: (p) => p.spr(20, 25, '_zz_/zkkz/_zz_').spr(27, 22, '_ww/_w_/_w_/ww_/ww_') },
  { id: 'gum', name: 'Bubble gum', u: ['matches', 3], d: (p) => p.ell(20, 27.5, 4, 4, 'i').spr(18, 25, 'ww/w').line(22, 30, 24, 28, 'I') },
  { id: 'lolly', name: 'Lollipop', u: ['wins', 3], d: (p) => p.rect(16, 27, 8, 1, 'z').line(23, 27, 28, 29, 'w').ell(30, 29, 2.5, 2.5, 'r').dot(29, 28, 'w').dot(31, 30, 'w') },
  { id: 'braces', name: 'Braces', u: ['lessons', 3], d: (p) => p.spr(15, 25, 'kkkkkkkkkk/kwwwwwwwwk/kumumumumk/_kwwwwwwk_/__kkkkkk__') },
  { id: 'goldtooth', name: 'Gold tooth', u: ['gold', 1], d: (p) => p.spr(15, 25, 'kkkkkkkkkk/kwwggwwwwk/_kwggwwwk_/__kkkkkk__') },
  { id: 'fangs', name: 'Fangs', u: ['streak', 2], d: (p) => p.spr(15, 26, 'kkkkkkkkkk/_ww____ww_/_ww____ww_/__w____w__') },
  { id: 'rose', name: 'Rose', u: ['longWins', 3], d: (p) => p.rect(12, 27, 13, 1, 'N').dot(14, 26, 'N').dot(22, 28, 'N').spr(24, 24, '_rr_r/rRrrr/rrRrr/_rrr_') },
  { id: 'stitched', name: 'Sealed lips', u: ['trades', 100], d: (p) => p.rect(14, 27, 12, 1, 'k').spr(15, 25, 'k__k__k__k/k__k__k__k/__________/k__k__k__k/k__k__k__k') },
  { id: 'grill', name: 'Speaker', u: ['trades', 25], d: (p) => { p.rect(14, 25, 12, 5, 'q'); for (let x = 15; x < 26; x += 2) p.rect(x, 26, 1, 3, 'm'); } },
  { id: 'gem', name: 'Diamond grin', u: ['rank', 5], d: (p) => p.spr(15, 25, 'kkkkkkkkkk/kwtwtwtwtk/_ktwtwtwk_/__kkkkkk__').dot(22, 24, 'w').dot(23, 25, 'w') },
  { id: 'fire', name: 'Fire breath', u: ['streak', 5], live: true, d: (p) => p.rect(16, 26, 7, 3, 'k'), over: (p, f) => { const s = Math.floor(f / 4) % 4, a = [0, 1, 2, 1][s], b = [1, 2, 0, 1][s]; p.poly([[20, 27], [28, 23 - (a >> 1)], [31, 25], [36 + a, 23], [34, 28], [37 + b, 31], [30, 31], [27, 33 + (b >> 1)]], 'o').poly([[22, 27], [28, 26], [31 + a, 28], [27, 30]], 'y').rect(21, 27, 4, 1, 'w'); } },
  { id: 'line', name: 'Chart line', u: ['drills', 10], d: (p) => p.line(13, 29, 16, 26, 'n').line(16, 26, 19, 28, 'n').line(19, 28, 22, 25, 'n').line(22, 25, 27, 23, 'n') },
];

export const BEARDS: Part[] = [
  { id: 'none', name: 'None' },
  { id: 'stubble', name: 'Stubble', raw: true, d: (p) => { for (let y = 24; y <= 30; y++) for (let x = 12; x <= 27; x++) if ((x + y) % 2 === 0 && (y > 27 || x < 15 || x > 24) && !(y === 30 && (x < 14 || x > 25))) p.dot(x, y, 'b'); } },
  { id: 'mustache', name: 'Moustache', d: (p) => p.both((q) => q.spr(14, 24, '__aaaa/aaaaaa/aa____')) },
  { id: 'pencil', name: 'Pencil', d: (p) => p.both((q) => q.rect(15, 25, 4, 1, 'b')) },
  { id: 'handlebar', name: 'Handlebar', d: (p) => p.both((q) => q.spr(11, 22, 'a________/aa_______/_a___aaaa/_aaaaaaaa/__aaaaa__')) },
  { id: 'goatee', name: 'Goatee', d: (p) => p.spr(16, 28, '_aaaaaa_/_aaaaaa_/__aaaa__/__aaaa__/___aa___') },
  { id: 'soul', name: 'Soul patch', d: (p) => p.rect(18, 29, 4, 2, 'a') },
  { id: 'burns', name: 'Sideburns', d: (p) => p.both((q) => q.rect(11, 16, 2, 11, 'a').rect(11, 24, 3, 4, 'a')) },
  { id: 'circle', name: 'Circle beard', d: (p) => { p.rect(15, 24, 10, 7, 'a').cut(16, 26, 8, 3).cut(18, 24, 4, 1); } },
  { id: 'full', name: 'Full', d: (p) => p.poly([[11, 20], [13, 24], [26, 24], [28, 20], [28, 28], [25, 33], [14, 33], [11, 28]], 'a').cut(16, 26, 8, 2) },
  { id: 'long', name: 'Long', u: ['matches', 15], d: (p) => { p.poly([[11, 20], [13, 24], [26, 24], [28, 20], [28, 29], [23, 38], [16, 38], [11, 29]], 'a').cut(16, 26, 8, 2); p.line(17, 31, 18, 36, 'b').line(22, 30, 21, 36, 'b'); } },
  { id: 'braided', name: 'Braided', u: ['teamWins', 3], d: (p) => { p.poly([[11, 21], [13, 24], [26, 24], [28, 21], [27, 30], [12, 30]], 'a').cut(16, 26, 8, 2); p.both((q) => q.spr(14, 31, 'aaa/bab/aaa/ggg/aaa/_a_')); } },
  { id: 'forked', name: 'Forked', u: ['duelWins', 5], d: (p) => { p.poly([[11, 21], [13, 24], [26, 24], [28, 21], [27, 30], [12, 30]], 'a').cut(16, 26, 8, 2); p.both((q) => q.poly([[13, 30], [18, 30], [14, 37]], 'a')); } },
  { id: 'wizard', name: 'Elder', u: ['lessons', 8], d: (p) => { p.poly([[11, 19], [13, 24], [26, 24], [28, 19], [29, 30], [25, 39], [14, 39], [10, 30]], 'a').cut(16, 27, 8, 1); p.both((q) => q.spr(13, 24, '__aaaaa/aaaaaa_/aaa____')); p.line(16, 30, 17, 38, 'b').line(20, 31, 20, 38, 'b').line(24, 30, 23, 38, 'b'); } },
  { id: 'tentacles', name: 'Tentacles', u: ['hydra', 1], d: (p) => { p.rect(12, 25, 16, 5, 'a'); for (const [x, l] of [[12, 7], [16, 10], [20, 9], [24, 10], [27, 6]]) { p.line(x, 29, x + (l % 2 ? 1 : -1), 28 + l, 'a').line(x + 1, 29, x + 1 + (l % 2 ? 1 : -1), 28 + l, 'a').dot(x, 31, 'c').dot(x, 34, 'c'); } } },
  { id: 'flames', name: 'Burning', u: ['streak', 7], d: (p) => p.poly([[11, 21], [14, 25], [25, 25], [28, 21], [29, 29], [26, 34], [25, 31], [22, 38], [20, 33], [17, 37], [14, 31], [13, 34], [10, 29]], 'o').poly([[14, 27], [25, 27], [25, 30], [22, 34], [20, 30], [17, 33], [14, 30]], 'y').cut(16, 26, 8, 2) },
];

export const MARKS: Part[] = [
  { id: 'none', name: 'None' },
  { id: 'freckles', name: 'Freckles', d: (p) => p.spr(12, 23, 'S_S__/_S_S_').spr(23, 23, '_S_S_/S_S__') },
  { id: 'blush', name: 'Blush', d: (p) => p.rect(12, 23, 4, 2, 'r').rect(24, 23, 4, 2, 'r') },
  { id: 'mole', name: 'Beauty spot', d: (p) => p.dot(24, 25, 'k') },
  { id: 'scar', name: 'Scar', d: (p) => p.line(22, 14, 26, 24, 'h').spr(22, 23, '__h/h__') },
  { id: 'plaster', name: 'Plaster', d: (p) => p.spr(17, 22, 'yyyyyy/yGyyGy/yyyyyy') },
  { id: 'paint', name: 'Match paint', u: ['wins', 1], d: (p) => p.both((q) => q.rect(12, 23, 5, 1, 'v').rect(12, 25, 4, 1, 'v')) },
  { id: 'stripe', name: 'Stripe', u: ['duelWins', 3], d: (p) => p.rect(11, 18, 18, 4, 'v').rect(11, 21, 18, 1, 'V') },
  { id: 'half', name: 'Half and half', u: ['comebacks', 3], d: (p) => { for (let y = 9; y < 32; y++) for (let x = 20; x < 29; x++) if (!((y === 9 && x > 25) || (y > 28 && x > 26) || (y === 31 && x > 24))) p.dot(x, y, x > 25 ? 'V' : 'v'); } },
  { id: 'slash', name: 'NULL slashes', u: ['level', 5], d: (p) => p.spr(23, 22, '__n_n/_n_n_/n_n__') },
  { id: 'candle', name: 'Candle tattoo', u: ['trades', 75], d: (p) => p.spr(11, 22, '_N__/nnN_/nnN_/nnN_/_N__') },
  { id: 'tear', name: 'Teardrop', u: ['matches', 20], d: (p) => p.spr(14, 23, 'k/kk') },
  { id: 'star', name: 'Star', u: ['achievements', 6], d: (p) => p.spr(22, 21, '__g__/_ggg_/ggggg/_ggg_/_g_g_') },
  { id: 'circuit', name: 'Circuit lines', u: ['drills', 40], d: (p) => p.line(11, 15, 14, 15, 'n').line(14, 15, 14, 12, 'n').dot(14, 11, 'w').line(11, 24, 13, 26, 'n').line(13, 26, 13, 29, 'n').line(28, 13, 25, 13, 'n').line(25, 13, 25, 11, 'n').line(28, 26, 25, 26, 'n').dot(24, 26, 'w') },
  { id: 'cracks', name: 'Cracked', u: ['swan', 1], d: (p) => p.line(20, 9, 18, 13, 'k').line(18, 13, 21, 15, 'k').line(18, 13, 14, 14, 'k').line(28, 24, 24, 26, 'k').line(24, 26, 25, 30, 'k') },
  { id: 'runes', name: 'Runes', u: ['level', 15], d: (p) => p.spr(18, 11, 'p__p/_pp_/_pp_/p__p').spr(12, 23, 'p_p/_p_/_p_').spr(25, 23, 'p_p/_p_/_p_') },
  { id: 'gold', name: 'Gold veins', u: ['rank', 7], d: (p) => p.line(13, 9, 15, 14, 'g').line(15, 14, 13, 17, 'g').line(28, 17, 25, 24, 'g').line(25, 24, 27, 28, 'g').line(12, 27, 16, 30, 'g').line(15, 14, 19, 12, 'G') },
];

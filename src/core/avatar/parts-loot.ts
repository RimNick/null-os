import type { Pen } from './pen';
import type { Part } from './parts-face';
import type { Unlock } from './unlocks';
import { cross, turn } from './live';

/** Avatar parts that only come from chests (0.3.44). Same pen, light and outline as every other part. */
const u: Unlock = ['chest', 1];
const dot8 = (p: Pen, pts: Array<[number, number, string]>) => { for (const [x, y, t] of pts) p.dot(x, y, t); return p; };

export const LOOT_PARTS = {
  bg: [
    { id: 'warehouse', name: 'Supply room', u, d: (p) => {
      p.rect(0, 0, 40, 40, 'd'); for (let x = 0; x < 40; x += 8) p.rect(x, 0, 1, 40, '#0c130f'); p.rect(0, 9, 40, 2, 'b').rect(0, 11, 40, 1, '#080d0a').rect(0, 25, 40, 2, 'b').rect(0, 27, 40, 1, '#080d0a');
      const box = (x: number, y: number, w: number, h: number, a: string, b: string) => p.rect(x, y, w, h, a).rect(x, y, w, 1, 'c').rect(x, y + h - 1, w, 1, b).rect(x + w - 1, y, 1, h, b).rect(x + Math.floor(w / 2) - 1, y, 2, h, b);
      box(1, 2, 8, 7, 'a', 'b'); box(11, 4, 6, 5, 'b', 'd'); box(28, 1, 10, 8, 'a', 'b'); box(0, 17, 7, 8, 'b', 'd'); box(33, 16, 7, 9, 'a', 'b'); box(1, 32, 9, 8, 'a', 'b'); box(30, 31, 10, 9, 'b', 'd');
      p.rect(18, 0, 5, 2, 'y').rect(17, 2, 7, 1, 'g'); } },
    { id: 'neonalley', name: 'Neon alley', u, d: (p) => {
      p.rect(0, 0, 40, 40, '#120f22'); p.poly([[14, 0], [25, 0], [22, 26], [17, 26]], '#2b2050').poly([[17, 6], [22, 6], [21, 26], [18, 26]], '#4a2f78');
      p.poly([[0, 0], [13, 0], [16, 26], [0, 40]], '#171229').poly([[39, 0], [26, 0], [23, 26], [39, 40]], '#1b1530');
      for (const [x, y] of [[2, 4], [7, 6], [2, 14], [7, 15], [34, 5], [29, 7], [34, 15], [30, 16]]) p.rect(x, y, 3, 4, (x + y) % 3 ? '#2a2145' : '#e6c06a');
      p.rect(9, 9, 3, 10, '#ff5fa8').rect(10, 10, 1, 8, '#ffd0e6').rect(27, 11, 4, 3, '#5fe0c8').rect(28, 12, 2, 1, '#e4fff8').rect(2, 22, 6, 2, '#baff86').rect(33, 24, 6, 2, '#c08bff');
      for (let y = 28; y < 40; y++) p.rect(0, y, 40, 1, y % 2 ? '#1c1636' : '#241b45'); p.rect(8, 30, 5, 1, '#ff5fa8').rect(9, 33, 3, 1, '#a0396d').rect(27, 31, 5, 1, '#5fe0c8').rect(28, 35, 4, 1, '#2c8577'); } },
  ],
  neck: [
    { id: 'vaultkey', name: 'Vault key', u, d: (p) => p.both((q) => q.line(14, 32, 19, 34, 'm')).ell(19.5, 35, 2.5, 2, 'g').dot(19, 35, 'k').dot(20, 35, 'k').rect(19, 37, 2, 3, 'g').rect(21, 38, 1, 1, 'g').dot(18, 34, 'y') },
  ],
  glasses: [
    { id: 'ledlens', name: 'LED lenses', u, d: (p) => p.rect(9, 17, 22, 6, 'a').rect(10, 18, 9, 4, 'k').rect(21, 18, 9, 4, 'k').spr(11, 18, '__v__v_/_vv_vv_/vvv_vvv/_v___v_').spr(22, 18, '__v__v_/_vv_vv_/vvv_vvv/_v___v_').rect(7, 18, 2, 2, 'b').rect(31, 18, 2, 2, 'b') },
  ],
  mask: [
    { id: 'circuitveil', name: 'Circuit veil', u, d: (p) => p.poly([[10, 22], [29, 22], [28, 30], [23, 34], [16, 34], [11, 30]], '#101a15').line(10, 22, 29, 22, 'a').both((q) => q.line(12, 25, 16, 25, 'v').line(16, 25, 18, 28, 'v').line(13, 29, 16, 31, 'v').dot(12, 25, 'w').dot(13, 29, 'w').dot(18, 28, 'w')).line(19, 30, 19, 33, 'v').line(20, 30, 20, 33, 'v') },
  ],
  hat: [
    { id: 'crate', name: 'Cardboard box', u, clip: 14, d: (p) => p.poly([[8, 4], [31, 4], [30, 15], [9, 15]], '#b98955').poly([[8, 4], [1, 7], [3, 10], [9, 7]], '#d3a56e').poly([[31, 4], [38, 7], [36, 10], [30, 7]], '#8f6438').poly([[11, 3], [28, 3], [26, 0], [13, 0]], '#d3a56e').rect(18, 4, 4, 11, '#e6d2a4').rect(24, 9, 5, 1, '#5d3f22').rect(24, 11, 5, 2, '#5d3f22').poly([[13, 7], [15, 10], [11, 10]], '#5d3f22').rect(13, 10, 1, 3, '#5d3f22') },
    { id: 'koi', name: 'Koi hood', u, clip: 16, back: (p) => p.poly([[31, 14], [38, 6], [37, 16], [39, 25], [31, 21]], '#f07a45').line(33, 14, 37, 9, '#ffd0a8').line(33, 18, 38, 22, '#ffd0a8'),
      d: (p) => { p.poly([[8, 16], [7, 9], [12, 3], [19, 1], [27, 3], [32, 9], [31, 16]], 'w').poly([[12, 4], [19, 1], [24, 2], [22, 8], [15, 10], [10, 8]], '#f07a45').poly([[26, 9], [32, 9], [31, 15], [27, 14]], '#f07a45').rect(8, 15, 24, 2, '#f0b48a');
        for (const [x, y] of [[13, 6], [17, 4], [21, 5], [16, 8]]) p.spr(x, y, '_V_/V_V'.replace(/V/g, 'O')); p.ell(10.5, 11, 1.6, 1.6, 'k').dot(10, 10, 'w').ell(28.5, 11, 1.6, 1.6, 'k').dot(28, 10, 'w').line(6, 14, 3, 18, '#f0b48a').line(33, 14, 36, 18, '#f0b48a').poly([[17, 1], [20, -2], [24, 2]], '#f07a45'); } },
    { id: 'crystalcrown', name: 'Crystal crown', u, clip: 11, d: (p) => { p.poly([[8, 14], [6, 4], [11, 9]], 'P').poly([[11, 14], [12, 1], [16, 9]], 'p').poly([[16, 14], [19, -2], [23, 14]], '#d9b6ff').poly([[23, 9], [27, 1], [28, 14]], 'p').poly([[28, 9], [33, 4], [31, 14]], 'P');
      p.rect(8, 12, 24, 3, 'g').rect(8, 12, 24, 1, 'y').rect(8, 14, 24, 1, 'G'); dot8(p, [[13, 4, 'w'], [13, 5, 'w'], [19, 2, 'w'], [19, 3, 'w'], [19, 4, 'w'], [26, 4, 'w'], [8, 7, '#d9b6ff'], [31, 7, '#d9b6ff'], [12, 13, 'n'], [19, 13, 'n'], [20, 13, 'n'], [27, 13, 'n']]); } },
    { id: 'dragonhelm', name: 'Dragon helm', u, clip: 17, back: (p) => p.both((q) => q.poly([[10, 10], [3, 4], [1, -2], [7, 2], [13, 7]], 'g').line(3, 3, 9, 8, 'y').poly([[8, 15], [1, 13], [0, 9], [8, 11]], 'G')),
      d: (p) => { p.poly([[8, 18], [7, 9], [12, 3], [19, 1], [20, 1], [27, 3], [32, 9], [31, 18], [28, 14], [20, 17], [19, 17], [11, 14]], '#1c3a2a').poly([[17, 1], [22, 1], [21, 16], [18, 16]], '#2f6b45').line(19, 0, 19, 14, 'n').line(20, 0, 20, 14, 'N');
        p.both((q) => q.poly([[10, 11], [16, 13], [15, 15], [11, 14]], 'r').dot(13, 13, 'y').dot(14, 13, 'y').line(9, 9, 15, 11, 'g').line(12, 5, 16, 4, '#2f6b45').line(10, 8, 15, 7, '#2f6b45').poly([[8, 17], [10, 22], [11, 17]], 'w')); } },
  ],
  outfit: [
    { id: 'stormplate', name: 'Storm plate', u, d: (p) => { p.both((q) => q.poly([[1, 39], [1, 33], [5, 28], [12, 31], [13, 39]], '#26364a').poly([[1, 32], [5, 27], [11, 30], [5, 31]], '#5d7f9e').line(2, 36, 12, 35, '#5d7f9e').spr(5, 32, '__y/_y_/yyy/_y_/y__'));
      p.poly([[12, 33], [27, 33], [26, 39], [13, 39]], '#334a63').rect(14, 31, 12, 3, '#26364a').rect(14, 31, 12, 1, '#8fb4d0').poly([[17, 35], [22, 35], [20, 39], [19, 39]], 'u').line(19, 35, 19, 38, 'w').line(20, 35, 20, 38, 'w'); } },
  ],
  aura: [
    { id: 'comets', name: 'Comets', u, raw: true, live: true, d: (p, f) => { for (const [x0, y0, n] of [[7, 5, 6], [35, 9, 7], [5, 20, 5], [37, 24, 6], [31, 2, 4]]) { const go = cross(f, 0, 48), x = ((x0 - go + 60) % 48) - 4, y = ((y0 + go + 8) % 48) - 8; for (let i = n; i > 0; i--) p.dot(x + i, y - i, i > n * 0.6 ? 'U' : i > n * 0.3 ? 'u' : '#cfe4ff'); p.rect(x - 1, y, 2, 2, 'w').dot(x - 2, y + 1, 'v'); } } },
    { id: 'blackhole', name: 'Singularity', u, raw: true, live: true, d: (p, f) => {
      for (let y = 0; y < 34; y++) for (let x = 0; x < 40; x++) { const dx = x - 19.5, dy = (y - 15) * 1.02, r = Math.hypot(dx, dy), a = Math.atan2(dy, dx), k = (a + r * 0.32 + Math.PI * 8 - turn(f) / 3) % (Math.PI * 2 / 3);
        if (r > 19.5 || r < 11) continue; if (r < 13) p.dot(x, y, '#05040a'); else if (r < 14) p.dot(x, y, 'w'); else if (r < 15.2) p.dot(x, y, 'g'); else if (k < 0.9 - (r - 15) * 0.12) p.dot(x, y, r < 17 ? 'o' : (x + y) % 2 ? 'P' : 'p'); }
      p.line(0, 17, 6, 16, 'y').line(33, 14, 39, 13, 'y').dot(3, 4, 'w').dot(36, 3, 'w').dot(37, 28, 'w').dot(2, 29, 'w'); } },
  ],
  frame: [
    { id: 'rivets', name: 'Riveted steel', u, raw: true, d: (p) => { p.rect(0, 0, 40, 3, 'M').rect(0, 37, 40, 3, 'q').rect(0, 0, 3, 40, 'M').rect(37, 0, 3, 40, 'q').rect(0, 0, 40, 1, 'm').rect(0, 0, 1, 40, 'm'); p.rect(3, 3, 34, 1, 'k').rect(3, 36, 34, 1, 'k').rect(3, 3, 1, 34, 'k').rect(36, 3, 1, 34, 'k'); for (let i = 1; i < 40; i += 6) p.dot(i, 1, 'w').dot(i + 1, 1, 'k').dot(i, 38, 'm').dot(1, i, 'w').dot(38, i, 'm'); } },
    { id: 'serpent', name: 'Serpent', u, raw: true, live: true, d: (p, f) => {
      const at = (i: number): [number, number] => (i < 38 ? [i + 1, 1] : i < 74 ? [38, i - 36] : i < 111 ? [111 - i, 38] : [1, 149 - i]);
      for (let i = 8; i < 146; i++) { const [x, y] = at(i), w = Math.round(Math.sin(i * 0.55) * 0.9); const v = i < 38 || (i >= 74 && i < 111), X = v ? x : x + w, Y = v ? y + w : y; p.rect(X - 1, Y - 1, 3, 3, (i + 6 - (Math.floor((f * 12) / 32) % 6)) % 6 < 3 ? '#2f8f5f' : '#1d5f42').dot(X, Y, (i + 6 - (Math.floor((f * 12) / 32) % 6)) % 6 < 2 ? 'n' : '#4fbf83'); }
      p.poly([[1, 0], [8, 0], [10, 3], [8, 6], [1, 6]], '#3fae74').dot(7, 1, 'g').dot(7, 4, 'g').line(10, 3, 13, 2, 'r').line(10, 3, 13, 5, 'r').line(1, 0, 7, 0, 'n'); } },
  ],
} satisfies Partial<Record<string, Part[]>>;

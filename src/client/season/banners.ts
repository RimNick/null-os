import type { SeasonBannerId } from '../../core/season/items';
import { digits, nullMark, type Pt, type Px } from '../art/px';
import { bricks } from '../loot/banners';
import { breathe, clamp, embers, frac, GOLD, golden, GOLDS, GREEN, H, metal, ramp, rnd, STEELS, sweep, TAU, twinkle, W, type Art } from '../loot/sheet';

/** Art for the banners only the Seasonal Bank gives (milestones and season-end places), drawn like the chest banners. */
type Tone = readonly string[];
const SILVERS = ramp(9, '#252c29', '#5d6a63', '#a4b2aa', '#e4ece8', '#ffffff'), BRONZES = ramp(9, '#2a140a', '#6b3f22', '#b0714a', '#e0a47c', '#ffe4cc');
/** Half a laurel wreath, leaf by leaf, around (x, y). */
function laurel(p: Px, x: number, y: number, r: number, side: 1 | -1, tone: Tone) {
  const at = (a: number, q: number): Pt => [x + Math.sin(a) * q * side, y + Math.cos(a) * q];
  for (let i = 0; i < 24; i++) { const [a, b] = [at(0.18 + i * 0.105, r), at(0.28 + i * 0.105, r)]; p.line(a[0], a[1], b[0], b[1], tone[4]); }
  for (let i = 0; i < 11; i++) for (const out of [1, -1]) {
    const a = 0.34 + i * 0.215, [lx, ly] = at(a, r), len = r * (0.32 - i * 0.009), dir = Math.atan2(-Math.sin(a), Math.cos(a) * side) + out * side * 0.66, c = Math.cos(dir), s = Math.sin(dir), q = (u: number, v: number): Pt => [lx + c * u - s * v, ly + s * u + c * v];
    p.poly([q(0, 0), q(len * 0.45, -len * 0.27), q(len, 0), q(len * 0.45, len * 0.27)], tone[out > 0 ? 6 : 4]).poly([q(0, 0), q(len * 0.45, -len * 0.27), q(len, 0)], tone[out > 0 ? 7 : 5]).line(lx, ly, q(len * 0.8, 0)[0], q(len * 0.8, 0)[1], tone[2]);
  }
}
/** A gold bar end-on: front, top and right side, with the mark stamped in. */
function bar(p: Px, x: number, y: number, w: number, h: number, dim: number) {
  const g = (i: number) => GOLDS[Math.max(0, Math.min(8, Math.round(i - dim * 3)))], up = 4, d = 3;
  p.poly([[x - 1, y + h + 1], [x + d - 1, y - up - 1], [x + w + 2, y - up - 1], [x + w + 3, y + h + 1]], '#1a0f04');
  p.poly([[x + d, y], [x + w - d, y], [x + w, y + h], [x, y + h]], (u, v) => g(5.6 - ((v - y) / h) * 2 - ((u - x) / w) * 0.8 + ((u + v) % 2) * 0.4)).poly([[x + d + 1, y - up], [x + w, y - up], [x + w - d, y], [x + d, y]], (u) => g(8 - ((u - x) / w) * 1.6)).poly([[x + w - d, y], [x + w, y - up], [x + w + 2, y + h - up + 1], [x + w, y + h]], g(2.4));
  p.rect(x + d, y, w - d * 2, 1, g(8)); p.box(x + w * 0.28, y + h * 0.24, w * 0.44, h * 0.56, g(3)); nullMark(p, x + w * 0.5, y + h * 0.54, 2, g(2));
}
const spot = (p: Px, x: number, top: number, bottom: number, c: string, a: number) => p.beam([[x - top, 0], [x + top, 0], [x + bottom, H], [x - bottom, H]], x, 0, 240, c, a);
const bill = (p: Px, x: number, y: number, f: number) => p.spr(x, y, [['gggggg', 'gwllwg', 'gggggg'], ['_ggggg', 'gwllwg', 'ggggg_'], ['______', 'dddddd', '______'], ['ggggg_', 'gwllwg', '_ggggg']][f], { g: '#4f9a4a', w: '#dcffbe', l: '#8fd86a', d: '#2f6b2f' });

export const SEASON_BANNER_ART: Record<SeasonBannerId, Art> = {
  deposit: ({ p, t, keep }) => {
    const open = [50, 74];
    keep('bg', (k) => {
      k.fill('#0c0906'); const tones = ramp(8, '#1c140c', '#3c2d1b', '#6a5230', '#a08048');
      for (let j = 0; j < 15; j++) for (let i = 0; i < 5; i++) { const x = i * 20, y = j * 14, l = clamp(1.05 - Math.hypot(x + 10 - open[0], (y + 7 - open[1]) * 0.8) / 96) * 5 + rnd(j * 5 + i, 3) * 1.2, g = (q: number) => tones[Math.max(0, Math.min(7, Math.round(l + q)))]; k.rect(x + 1, y + 1, 18, 12, g(0)).rect(x + 1, y + 1, 18, 1, g(2)).rect(x + 1, y + 1, 1, 12, g(1)).rect(x + 1, y + 12, 18, 1, '#0c0906').rect(x + 18, y + 2, 1, 11, g(-1.4)); k.rect(x + 6, y + 3, 8, 3, g(-1.6)).rect(x + 6, y + 3, 8, 1, '#0c0906'); digits(k, x + 7, y + 3, '', g(2)); for (let q = 0; q < 3; q++) k.dot(x + 7 + q * 2.5, y + 4, g(3)); for (const o of [5, 12]) k.rect(x + o, y + 8, 3, 3, g(2)).rect(x + o + 1, y + 9, 1, 2, '#0c0906').dot(x + o, y + 8, g(4)); }
    });
    // Yours swings open, over and over.
    const o = clamp(Math.sin(t * 0.8 + 0.4) * 1.4 + 0.5), x = 41, y = 71; p.rect(x, y - 1, 18, 12, '#1a0f04').rect(x + 1, y, 16, 10, '#4a320e'); p.glow(50, 76, 34 * o + 6, GOLD, 0.95 * o); for (let i = 0; i < 3; i++) p.rect(x + 3 + i * 4, y + 6 - (i % 2), 5, 3, GOLDS[6]).rect(x + 3 + i * 4, y + 6 - (i % 2), 5, 1, GOLDS[8]); p.rect(x + 12, y + 3, 3, 6, '#8fd86a').rect(x + 12, y + 3, 3, 1, '#dcffbe');
    const w = Math.round(18 * (1 - o) + 3); p.rect(x - (o > 0.5 ? w : 0), y - 1 - (o > 0.5 ? 1 : 0), w, 12 + (o > 0.5 ? 2 : 0), '#a08048').rect(x - (o > 0.5 ? w : 0), y - 1, w, 1, '#f0d08a').rect(x + (o > 0.5 ? -w : w - 1), y - 1, 1, 12, '#fff0b8');
    if (o > 0.6) embers(p, t, 18, 14, [GOLD, '#fff6d0'], { x0: 36, x1: 66, y0: 16, y1: 80, speed: 0.4 }); p.beam([[41, 82], [59, 82], [80, H], [20, H]], 50, 78, 120, '#ffd880', 0.4 * o);
    // A lantern swings along the wall, so the brass catches the light.
    sweep(p, t, 6, 0.32, (r, _g, b) => r > 90 && r > b + 30, 0.3, 10, '#ffd880');
  },
  bullion: ({ p, t, keep }) => {
    keep('bg', (k) => {
      k.sky([0, '#2e1d0a'], [0.4, '#6b4818'], [1, '#160d04']); for (let i = 0; i < 9; i++) k.rect(i * 12, 0, 6, 120, '#1c1006', 0.35).rect(i * 12, 0, 1, 120, '#c08a3a', 0.3); k.rect(0, 26, W, 3, '#1c1006').rect(0, 26, W, 1, '#c08a3a'); k.glow(50, 60, 70, '#ffc860', 0.45);
      for (let r = 0; r < 14; r++) { const n = r < 1 ? 2 : r < 3 ? 3 : 4, y = 62 + r * 11.4, w = 25; for (let i = 0; i < n; i++) bar(k, 50 + (i - n / 2) * (w + 1) + (r > 2 ? (r % 2 ? 6 : -6) : 0), y, w - 1, 8, clamp((r - 3) / 13)); }
    });
    sweep(p, t, 3.6, 0.6, golden, 0.5, 9); twinkle(p, t * 1.2, 10, 24, 190, '#fff6d0', 60);
    // New bars drop onto the pile, one by one.
    for (let i = 0; i < 3; i++) { const q = t * 0.55 + i / 3, k = frac(q), n = Math.floor(q) * 3 + i; bar(p, 26 + rnd(n, 25) * 30, k < 0.7 ? -14 + (k / 0.7) ** 2 * 66 : 52 - Math.sin(((k - 0.7) / 0.3) * Math.PI) * 7, 20, 7, 0.1); }
    embers(p, t, 22, 26, ['#ffe39a', '#fff6d0'], { y0: 10, y1: 150, speed: 0.06, a: 0.8 });
  },
  reserve: ({ p, t, keep }) => {
    const x = 48, y = 78;
    keep('bg', (k) => {
      bricks(k, 0, H, 22, 18, ['#16201c', '#1c2723', '#26332d', '#32423a'], '#8aa396', '#070a09', 5, (u, v) => clamp(1 - Math.hypot(u - 50, v - 70) / 130)); for (let i = 0; i < 12; i++) k.rect((i % 2) * 88 + 5, i * 18 + 7, 2, 2, '#7d8d84');
      k.disc(x + 2, y + 4, 47, '#000000', 0.5).ball(x, y, 46, STEELS.slice(1)).ring(x, y, 46, 1, '#c8d6ce'); for (let i = 0; i < 16; i++) { const a = (i / 16) * TAU + 0.1; k.disc(x + Math.cos(a) * 42, y + Math.sin(a) * 42, 2, '#141a17').disc(x + Math.cos(a) * 42 - 0.5, y + Math.sin(a) * 42 - 0.5, 1.5, '#edca77'); } k.disc(x, y, 38, '#120b04');
      const inside = ramp(9, '#4a2f0a', '#a8741e', '#ffc850', '#fff2b8', '#ffffff'); for (let v = -36; v <= 36; v++) for (let u = -36; u <= 36; u++) if (u * u + v * v < 36 * 36) { const d = Math.hypot(u, v + 4) / 37; k.dot(x + u, y + v, inside[Math.max(0, Math.min(8, Math.floor((1 - d) * 9 + ((u * 3 + v * 5) & 3) / 4)))]); }
      // Shelves of gold, right to the back.
      for (const [r, s] of [[10, 0.35], [18, 0.6], [27, 1]] as const) for (const d of [-1, 1]) for (let i = 0; i < 4; i++) { const w = 11 * s, bx = x + d * r - w / 2, by = y + 24 * s - i * 5.4 * s; if (Math.hypot(bx + w / 2 - x, by - y) < 34) k.rect(bx, by, w, 4 * s + 1, '#7a5418').rect(bx, by, w, Math.max(1, 3 * s), '#e2b04e').rect(bx, by, w, 1, '#fff6d0'); }
      k.poly([[x - 30, y + 20], [x + 30, y + 20], [x + 21, y + 30], [x - 21, y + 30]], '#ffdf8a', 0.4);
      // The door, seen from its edge.
      k.ell(95, y, 9, 44, '#0a0e0c').ell(95, y, 8, 43, '#93a29a').ell(97, y, 7, 40, '#53605a').ell(98, y, 5, 34, '#27302c'); for (const o of [-26, -9, 9, 26]) k.rect(82, y + o - 2, 9, 5, '#2a1a06').rect(82, y + o - 1, 9, 3, '#edca77').rect(82, y + o - 1, 9, 1, '#fff6d0');
    });
    const b = breathe(t, 1.3); p.rays(x, y - 2, 12, t * 0.12, 60, '#ffe39a', 0.42 + b * 0.15); p.glow(x, y - 2, 26 + b * 6, '#fff6d0', 0.8).star(x, y - 2, 12 + Math.round(b * 4), '#fff6d0'); p.beam([[x - 26, y + 26], [x + 26, y + 26], [W + 14, H], [-14, H]], x, y, 160, '#ffc850', 0.5);
    embers(p, t, 40, 34, ['#ffe39a', '#ffffff', GOLD], { y0: 30, y1: H, speed: 0.12 }); sweep(p, t, 5.5, 0.3, metal, 0.3, 7, '#ffffff'); for (let i = 0; i < 4; i++) { const k = frac(t * 0.16 + i / 4); bill(p, x - 30 + rnd(i, 36) * 60 + Math.sin(k * 9 + i) * 8, y + 10 + k * 110, Math.floor(t * 6 + i) % 4); }
  },
  s0_champion: ({ p, t, keep }) => {
    keep('bg', (k) => { k.sky([0, '#3c270a'], [0.5, '#6f4a14'], [1, '#140c04']); });
    p.rays(50, 73, 14, t * 0.07, 190, '#ffc850', 0.5); p.glow(50, 73, 54, '#ffe39a', 0.5 + breathe(t, 1.2) * 0.2);
    keep('fg', (k) => {
      laurel(k, 50, 76, 37, 1, GOLDS); laurel(k, 50, 76, 37, -1, GOLDS); nullMark(k, 52, 78, 21, '#2a1a06'); nullMark(k, 50, 76, 21, (u, v) => GOLDS[Math.max(3, Math.min(8, Math.round(8 - (v - 55) / 10 + ((u + v) % 2) * 0.5)))]);
      k.poly([[27, 33], [24, 12], [36, 22], [50, 5], [64, 22], [76, 12], [73, 33]], '#2a1a06').poly([[29, 31], [26, 15], [37, 24], [50, 8], [63, 24], [74, 15], [71, 31]], (u, v) => GOLDS[Math.max(3, Math.min(8, Math.round(4 + ((71 - u) / 45) * 3 + (v < 20 ? 1 : 0) + ((u + v) % 2) * 0.6)))]).rect(28, 31, 44, 7, '#2a1a06').rect(29, 32, 42, 5, '#c99a41').rect(29, 32, 42, 1, '#fff6d0');
      for (const [x, c, l] of [[34, '#c03a4a', '#ff9aa4'], [48, '#5ab83c', '#dcffbe'], [62, '#c03a4a', '#ff9aa4']] as Array<[number, string, string]>) k.rect(x, 33, 5, 3, c).dot(x, 33, l).dot(x + 1, 33, l); for (const [x, y] of [[26, 13], [50, 6], [74, 13]]) k.ball(x, y, 3, GOLDS.slice(4));
      k.rect(0, 124, W, 2, '#fff0b8').rect(0, 126, W, 1, '#6f4f17').rect(0, 129, W, 1, '#c99a41'); for (let i = 0; i < 13; i++) { const x = i * 8 - 2; k.grad(x, 130, 8, 80, [[0, '#8a5f20'], [0.45, '#c08a38'], [1, '#3c270a']], 6, true).rect(x, 130, 1, 80, '#2a1a06').rect(x + 3, 130, 1, 80, '#e8bc64', 0.5); } for (let i = 0; i < 15; i++) k.ell(i * 7.4 - 1, 130, 3, 4, '#edca77').ell(i * 7.4 - 1, 129, 2, 2, '#fff6d0');
      k.poly([[20, 150], [80, 150], [86, 157], [80, 164], [20, 164], [14, 157]], '#2a1a06').poly([[21, 151], [79, 151], [84, 157], [79, 163], [21, 163], [16, 157]], '#c99a41').rect(22, 151, 56, 1, '#fff6d0'); digits(k, 47, 152, '1', '#2a1a06', 2);
    });
    sweep(p, t, 3.4, 0.6, golden, 0.4, 8); for (let i = 0; i < 40; i++) { const k = frac(rnd(i, 45) + t * (0.07 + rnd(i, 46) * 0.06)), f = Math.floor(t * 7 + i * 3) % 4; p.rect(rnd(i, 47) * W + Math.sin(k * 12 + i) * 5, k * 220 - 5, f === 2 ? 1 : 2, f % 2 ? 1 : 2, ['#ffe39a', '#fff6d0', '#baff86', '#c99a41', '#ff9aa4'][i % 5]); } twinkle(p, t * 1.4, 9, 48, 120, '#fff6d0');
  },
  s0_podium: ({ p, t, keep }) => {
    keep('bg', (k) => { k.sky([0, '#0e1512'], [0.55, '#25322c'], [1, '#0a0e0c']); for (let j = 0; j < 5; j++) for (let i = 0; i < 26; i++) { const x = i * 4 + (j % 2) * 2, y = 96 + j * 6; k.disc(x, y, 1.6, ['#1a2420', '#1f2b26', '#26352f'][(i + j) % 3]).rect(x - 2, y + 2, 5, 5, ['#1a2420', '#1f2b26', '#26352f'][(i + j) % 3]); } });
    for (const [x, c, o] of [[17, '#e4ece8', 0], [50, '#ffd880', 1.4], [83, '#ffb890', 2.8]] as const) spot(p, x + Math.sin(t * 0.6 + o) * 7, 4, 17, c, 0.62);
    // Cameras go off in the crowd.
    for (let i = 0; i < 5; i++) { const q = t * 1.3 + rnd(i, 55), k = frac(q), n = Math.floor(q) * 5 + i; if (k < 0.16) p.star(4 + rnd(n, 56) * 92, 96 + rnd(n, 57) * 26, 3, '#ffffff').glow(4 + rnd(n, 56) * 92, 100, 9, '#e8f4ff', 0.6); }
    keep('fg', (k) => {
      laurel(k, 50, 62, 32, 1, SILVERS); laurel(k, 50, 62, 32, -1, SILVERS); nullMark(k, 52, 65, 14, '#0a0e0c'); nullMark(k, 50, 63, 14, (u, v) => SILVERS[Math.max(4, Math.min(8, Math.round(8 - (v - 49) / 9 + ((u + v) % 2) * 0.5)))]);
      const step = (x: number, y: number, w: number, tone: Tone, n: string) => { k.rect(x - 1, y - 1, w + 2, H, '#050807').grad(x, y + 6, w, H - y, [[0, '#46554d'], [0.4, '#2b3731'], [1, '#121815']], 6).rect(x, y + 6, 1, H, '#66776e').rect(x + w - 3, y + 6, 3, H, '#0f1512', 0.6); k.poly([[x + 2, y - 4], [x + w - 2, y - 4], [x + w, y], [x, y]], tone[7]).rect(x, y, w, 5, tone[5]).rect(x, y, w, 1, tone[8]).rect(x, y + 4, w, 1, tone[2]); digits(k, x + w / 2 - 5, y + 17, n, tone[2], 3); digits(k, x + w / 2 - 6, y + 16, n, tone[7], 3); k.box(x + 3, y + 11, w - 6, 26, tone[4]); };
      step(2, 144, 30, SILVERS, '2'); step(68, 153, 30, BRONZES, '3'); step(33, 128, 34, GOLDS, '1');
      for (const [x, y, tone] of [[17, 140, SILVERS], [50, 124, GOLDS], [83, 149, BRONZES]] as const) { k.rect(x - 4, y - 3, 8, 3, tone[3]).rect(x - 3, y - 4, 6, 1, tone[5]).rect(x - 1, y - 8, 2, 4, tone[4]).ball(x, y - 13, 6, tone.slice(3), 6).rect(x - 6, y - 19, 12, 4, tone[7]).rect(x - 6, y - 19, 12, 1, tone[8]).ring(x - 6, y - 14, 3, 1, tone[5]).ring(x + 6, y - 14, 3, 1, tone[5]); }
    });
    sweep(p, t, 4, 0.5, (r, g, b) => r + g + b > 420, 0.4, 7, '#ffffff'); for (let i = 0; i < 26; i++) { const k = frac(rnd(i, 58) + t * 0.09); p.rect(rnd(i, 59) * W + Math.sin(k * 10 + i) * 5, k * 215, Math.floor(t * 6 + i) % 2 ? 2 : 1, 1, ['#e4ece8', '#ffe39a', '#ffc8a4', GREEN][i % 4]); }
  },
  s0_topten: ({ p, t, keep }) => {
    keep('bg', (k) => { k.sky([0, '#1f4a22'], [0.4, '#16331b'], [1, '#060d08']); k.glow(50, 60, 64, '#7fd84a', 0.4); for (let i = 0; i < 21; i++) k.rect(0, i * 10, W, 1, GREEN, 0.06); laurel(k, 50, 62, 34, 1, GOLDS); laurel(k, 50, 62, 34, -1, GOLDS); digits(k, 35, 50, '10', '#1a0f04', 5); });
    const d = (x: number, y: number) => GOLDS[Math.max(4, Math.min(8, Math.round(8 - (y - 48) / 7 + ((x + y) % 2) * 0.5)))];
    keep('ten', (k) => { for (let i = 0; i < 2; i++) [[2, 6, 2, 2, 7], [7, 5, 5, 5, 7]][i].forEach((v, j) => { for (let q = 0; q < 3; q++) if (v & (4 >> q)) for (let a = 0; a < 5; a++) for (let b = 0; b < 5; b++) k.dot(33 + i * 19 + q * 5 + a, 48 + j * 5 + b, d(a, 48 + j * 5 + b)); }); });
    for (let i = 0; i < 10; i++) { const x = 4 + i * 9.4, h = 22 + i * i * 0.92 + Math.sin(t * 1.4 + i * 0.8) * 3, y = 208 - h, top = i === 9, c = top ? ['#c99a41', '#ffe39a', '#7a5418', '#fff6d0'] : ['#5a9a40', '#9fe06c', '#2f5a28', '#dcffbe']; if (top) p.glow(x + 3, y, 16, GOLD, 0.7); p.rect(x - 1, y - 1, 9, h + 2, '#050a06').rect(x, y, 7, h, c[0]).rect(x, y, 2, h, c[1]).rect(x + 6, y, 1, h, c[2]).rect(x, y, 7, 2, c[3]); for (let q = 6; q < h; q += 6) p.rect(x, y + q, 7, 1, c[2], 0.6); const g = frac(t * 0.5 - i * 0.07) * (h + 20); if (g < h) p.rect(x, 208 - g, 7, 2, c[3], 0.8); }
    p.star(89, 100 - Math.round(breathe(t, 2) * 3), 5, '#fff6d0'); sweep(p, t, 4.2, 0.55, golden, 0.4, 8); embers(p, t, 24, 65, [GREEN, '#ffe39a'], { speed: 0.08 });
  },
};

import { cross, fire, LOOP, odd, turn } from './live';
import { mix, SIZE, type Pen } from './pen';
import type { Part } from './parts-face';
import type { Unlock } from './unlocks';

/** Items made to move: they are drawn anew for each of the `LOOP` pictures. Half come from chests, half from playing. */
const u: Unlock = ['chest', 1];
const live = true as const;
const all = (p: Pen, f: (x: number, y: number) => string) => { for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) { const t = f(x, y); if (t) p.dot(x, y, t); } };
const wrap = (v: number, n: number) => ((v % n) + n) % n;
const torso = (p: Pen, t: string, top = 32, wide = 16) => p.poly([[13, top], [26, top], [18 + wide, top + 2], [20 + wide, top + 4], [20 + wide, 39], [19 - wide, 39], [19 - wide, top + 4], [21 - wide, top + 2]], t);
const collar = (p: Pen) => p.ell(19.5, 31, 4, 2, 's');
/** A 3 × 5 lettering for signs, one string of rows for each letter. */
const TYPE: Record<string, string> = { N: 'k_k/kkk/kkk/kkk/k_k', U: 'k_k/k_k/k_k/k_k/kkk', L: 'k__/k__/k__/k__/kkk', B: 'kk_/k_k/kk_/k_k/kk_', Y: 'k_k/k_k/_k_/_k_/_k_', H: 'k_k/k_k/kkk/k_k/k_k', O: 'kkk/k_k/k_k/k_k/kkk', D: 'kk_/k_k/k_k/k_k/kk_', '/': '__k/__k/_k_/k__/k__', ' ': '___/___/___/___/___' };
/** Whether a cell of a running text is lit. `x` counts along the text. */
const lit = (text: string, x: number, y: number) => { const n = text.length * 4, X = wrap(Math.floor(x), n); return X % 4 < 3 && TYPE[text[Math.floor(X / 4)]].split('/')[y]?.[X % 4] === 'k'; };
const candle = (p: Pen, x: number, y: number, h: number, up: boolean) => p.rect(x + 1, y - 2, 1, h + 4, up ? 'N' : 'R').rect(x, y, 3, h, up ? 'n' : 'r').rect(x + 2, y, 1, h, up ? 'N' : 'R');

export const LIVE_PARTS = {
  hat: [
    { id: 'burningcrown', name: 'Burning crown', u, live, clip: 12, d: (p, f) => { fire(p, f, 9, 30, 11, 13); p.poly([[10, 14], [9, 6], [14, 10], [17, 6], [19, 9], [20, 9], [22, 6], [25, 10], [30, 6], [29, 14]], 'g').rect(10, 12, 20, 3, 'G').rect(10, 12, 20, 1, 'y').rect(18, 11, 4, 3, 'r').dot(18, 11, 'w'); } },
    { id: 'saucer', name: 'Saucer', u, live, clip: 9, d: (p, f) => {
      const y = Math.round(Math.sin(turn(f)) * 1); for (let j = 8 + y; j < 15; j++) for (let x = 13 - (j >> 2); x < 27 + (j >> 2); x++) if ((x + j) % 2) p.dot(x, j, '#a7f5c8');
      p.ell(19.5, 3 + y, 5.5, 3.6, '#7fd8e8').dot(17, 1 + y, 'w').dot(18, 1 + y, 'w').ell(19.5, 6 + y, 13, 2.8, 'm').rect(8, 7 + y, 24, 1, 'M'); for (let i = 0; i < 6; i++) p.dot(9 + i * 4.2, 6 + y, (i + Math.floor(f / 2)) % 3 === 0 ? 'y' : 'r'); } },
    { id: 'raincloud', name: 'Rain cloud', u: ['comebacks', 2], live, clip: 7, d: (p, f) => {
      for (let i = 0; i < 9; i++) { const x = 8 + ((i * 11) % 25), y = 8 + cross(f, i * 5, 12, 2); p.line(x, y, x, Math.min(19, y + 2), i % 2 ? 'u' : 'U'); }
      const s = Math.round(Math.sin(turn(f))); p.ell(10 + s, 6, 4.4, 3, 'm').ell(16 + s, 3.6, 4.6, 3.8, 'm').ell(23 + s, 4, 5, 4, 'm').ell(29 + s, 6, 4.4, 3, 'm').rect(9 + s, 6, 21, 2, 'm').rect(8 + s, 8, 23, 1, 'M').line(18 + s, 6, 21 + s, 6, 'M').line(12 + s, 5, 13 + s, 6, 'M'); if (f > 24 && f < 28) p.poly([[21, 8], [18, 13], [20, 13], [18, 17], [23, 11], [21, 11]], 'y'); } },
    { id: 'siren', name: 'Siren', u: ['quickWins', 15], live, clip: 11, d: (p, f) => {
      const on = Math.floor(f / 4) % 2; p.rect(11, 9, 18, 4, 'q').rect(11, 9, 18, 1, 'M').poly([[13, 8], [14, 3], [18, 3], [19, 8]], on ? 'r' : 'R').poly([[20, 8], [21, 3], [25, 3], [26, 8]], on ? 'U' : 'u');
      if (on) p.dot(15, 4, 'w').line(9, 1, 12, 3, 'r').line(8, 5, 11, 5, 'r'); else p.dot(22, 4, 'w').line(30, 1, 27, 3, 'u').line(31, 5, 28, 5, 'u'); } },
    { id: 'tv', name: 'Television', u: ['trades', 200], live, full: true, d: (p, f) => {
      p.line(15, 5, 10, 0, 'm').line(24, 5, 30, 0, 'm').rect(7, 5, 26, 25, 'a').rect(7, 5, 26, 1, 'c').rect(7, 28, 26, 2, 'b').rect(14, 30, 12, 4, 'q').rect(9, 7, 18, 20, '#0a1711').rect(29, 9, 2, 2, 'g').rect(29, 13, 2, 2, 'g').rect(29, 19, 2, 1, 'k').rect(29, 21, 2, 1, 'k').rect(29, 23, 2, 1, 'k');
      if (f >= 28) { for (let y = 8; y < 26; y++) for (let x = 10; x < 26; x++) p.dot(x, y, odd(x * 7 + y * 31, f) > 0.5 ? '#9fb0a6' : '#33433a'); return; }
      const shut = f === 10 || f === 11; p.rect(12, shut ? 14 : 12, 3, shut ? 1 : 4, 'v').rect(21, shut ? 14 : 12, 3, shut ? 1 : 4, 'v'); for (let x = 10; x < 26; x++) p.dot(x, 21 - Math.round(Math.sin(x * 0.7 + turn(f, 2)) * 1.6 + Math.sin(x * 1.9 + turn(f, 1)) * 1), 'v');
      const bar = 8 + (f * 2) % 18; for (let x = 10; x < 26; x++) if (p.px[bar * 40 + x] === '#0a1711') p.dot(x, bar, '#173524'); } },
    { id: 'discoball', name: 'Mirror ball', u, live, full: true, d: (p, f) => {
      p.rect(19, 0, 2, 5, 'M'); for (let y = 4; y < 34; y++) for (let x = 5; x < 35; x++) { const nx = (x - 19.5) / 14.2, ny = (y - 19) / 14.2, r = nx * nx + ny * ny; if (r > 1) continue;
        const w = Math.sqrt(1 - ny * ny), a = Math.asin(Math.max(-1, Math.min(1, nx / w))) * 5.2, b = Math.asin(ny) * 5.2, A = Math.floor(a + (f / LOOP) * 8), B = Math.floor(b), v = odd(wrap(A, 8), B);
        p.dot(x, y, v > 0.86 ? 'w' : v > 0.72 ? ['p', 't', 'i', 'g'][wrap(A + B, 4)] : mix(v > 0.36 ? '#a9b6c4' : '#6d7a8c', nx + ny > 0.35 ? '#141c28' : '#e9f2ff', nx + ny > 0.35 ? 0.42 : nx + ny < -0.7 ? 0.3 : 0)); }
      for (const [x, y, n] of [[8, 9, 0], [29, 7, 11], [31, 25, 21], [11, 28, 26]]) if (Math.abs(wrap(f - n + 16, 32) - 16) < 3) p.spr(x - 2, y - 2, '__w__/__w__/wwwww/__w__/__w__'); } },
  ],
  hair: [
    { id: 'plasma', name: 'Plasma', u, live, d: (p, f) => fire(p, f, 9, 30, 12, 15, ['#f2ecff', '#a98bff', '#5b3fd6'], 4) },
    { id: 'tidal', name: 'Tidal', u: ['longWins', 15], live, d: (p, f) => { for (let x = 9; x < 31; x++) { const h = 5 + 2.2 * Math.sin(x * 0.55 - turn(f)) + 1.4 * Math.sin(x * 1.1 + turn(f, 2)) + Math.max(0, 5 - Math.abs(x - 20) * 0.45), foot = 11 + Math.round(((x - 19.5) / 10.5) ** 2 * 4); for (let j = 0; j < h; j++) p.dot(x, foot - j, j > h - 1.6 ? 'w' : j > h - 3.4 ? 't' : j > 3 ? 'u' : 'U'); } } },
  ],
  eyes: [
    { id: 'embers', name: 'Burning eyes', u, live, d: (p, f) => { p.both((q) => q.rect(13, 18, 5, 4, 'k').rect(14, 19, 3, 2, 'o').dot(15, 19, 'y').dot(15, 20, 'y')); for (const x of [13, 22]) fire(p, f + x, x, x + 4, 17, 6, ['#fff0ae', '#f9a03f', '#d8482f']); } },
    { id: 'ticker', name: 'Trading eyes', u: ['profitable', 75], live, d: (p, f) => { for (const [x0, s] of [[13, 0], [22, 9]] as const) { p.rect(x0, 17, 5, 5, 'k'); for (let i = 0; i < 5; i++) { const h = 1 + Math.round((Math.sin(i * 1.9 + s + turn(f)) + 1) * 1.6); p.rect(x0 + i, 22 - h, 1, h, (i + s) % 3 ? 'n' : 'r'); } } } },
  ],
  glasses: [
    { id: 'marquee', name: 'Sign glasses', u, live, d: (p, f) => { p.rect(8, 15, 24, 9, 'a').rect(9, 16, 22, 7, '#0a1210').rect(7, 17, 1, 3, 'b').rect(32, 17, 1, 3, 'b'); const text = 'BUY // HODL // ', n = text.length * 4; for (let x = 0; x < 22; x++) for (let y = 0; y < 5; y++) if (lit(text, x + (f / LOOP) * n, y)) p.dot(9 + x, 17 + y, 'v'); } },
    { id: 'scanner', name: 'Scanner', u: ['rank', 4], live, d: (p, f) => { p.poly([[8, 16], [31, 16], [31, 20], [27, 22], [12, 22], [8, 20]], 'a').rect(10, 18, 20, 2, 'k'); const at = 19.5 + Math.sin(turn(f)) * 8; for (let x = 10; x < 30; x++) { const d = Math.abs(x - at); if (d < 5) p.rect(x, 18, 1, 2, d < 1.2 ? 'w' : d < 2.6 ? 'v' : 'V'); } } },
  ],
  mask: [
    { id: 'voicebox', name: 'Voice mask', u, live, d: (p, f) => { p.poly([[10, 22], [29, 22], [28, 29], [23, 34], [16, 34], [11, 29]], 'a').rect(13, 24, 14, 7, '#0a1210').line(9, 21, 11, 24, 'b').line(30, 21, 28, 24, 'b'); for (let i = 0; i < 7; i++) { const h = Math.max(0.4, (Math.sin(turn(f, 3) + i * 1.7) + Math.sin(turn(f, 5) + i * 2.9)) * 0.9 + 1.2); p.rect(14 + i * 2, Math.round(27 - h), 1, Math.round(h * 2), i % 3 === 1 ? 'w' : 'v'); } } },
  ],
  outfit: [
    { id: 'moltenplate', name: 'Molten plate', u, live, d: (p, f) => { p.both((q) => q.ell(8, 36, 7, 6, '#2b1a18')); p.rect(12, 32, 16, 8, '#2b1a18').rect(14, 31, 12, 2, '#40241e');
      all(p, (x, y) => { if (y < 30 || !p.has(x, y)) return ''; const v = Math.sin(x * 0.8 + Math.sin(y * 0.9) * 1.6) + Math.sin(y * 1.1 - x * 0.35 + turn(f)); return Math.abs(v) < 0.24 ? '#ffe08a' : Math.abs(v) < 0.5 ? '#ff8a35' : Math.abs(v) < 0.72 ? '#9c3018' : ''; }); } },
    { id: 'starcoat', name: 'Star coat', u, live, d: (p, f) => { torso(p, '#1d1740'); p.poly([[14, 31], [17, 30], [19, 39], [15, 39]], '#33296b').poly([[25, 31], [22, 30], [20, 39], [24, 39]], '#33296b'); collar(p); for (let i = 0; i < 20; i++) { const x = Math.floor(cross(f, i * 9.7, 40, i % 3 ? 1 : 0)), y = 33 + ((i * 5) % 7); if (p.has(x, y) && p.px[y * 40 + x] !== p.col('s')) p.dot(x, y, Math.sin(turn(f, 2) + i * 2) > -0.3 ? (i % 4 ? '#d9d2ff' : 'g') : '#5b4fb0'); } } },
    { id: 'signjacket', name: 'Sign jacket', u: ['level', 18], live, d: (p, f) => { torso(p, 'a'); p.rect(14, 30, 12, 4, 'b'); collar(p); const text = 'NULL // '; p.rect(5, 34, 30, 6, '#0a1210'); for (let x = 0; x < 28; x++) for (let y = 0; y < 5; y++) if (lit(text, x + (f / LOOP) * text.length * 4, y)) p.dot(6 + x, 35 + y, 'v'); } },
    { id: 'holocoat', name: 'Oil-slick coat', u: ['online', 15], live, d: (p, f) => { torso(p, '#5d6f86'); const c = ['#6fb7d8', '#7f8fe0', '#b98ae0', '#e08ab8', '#e0b48a', '#8ad0a8']; all(p, (x, y) => (p.has(x, y) ? c[wrap(Math.floor((x * 0.5 + y + Math.sin(x * 0.4 + turn(f)) * 2) / 3 - (f / LOOP) * 6), 6)] : '')); p.poly([[13, 31], [16, 30], [18, 38], [14, 36]], '#e6ecff').poly([[26, 31], [23, 30], [21, 38], [25, 36]], '#b9c2de'); collar(p); } },
  ],
  neck: [
    { id: 'reactor', name: 'Reactor', u, live, d: (p, f) => { p.both((q) => q.line(13, 32, 17, 35, 'M')).ell(19.5, 36, 3.4, 3.4, 'M').ell(19.5, 36, 2.4, 2.4, '#0f2a33'); const a = turn(f); for (let k = 0; k < 3; k++) p.dot(19.5 + Math.cos(a + k * 2.1) * 1.9, 36 + Math.sin(a + k * 2.1) * 1.9, 't'); p.rect(19, 35, 2, 2, 'w'); } },
    { id: 'heartbeat', name: 'Beating heart', u: ['longWins', 10], live, d: (p, f) => { p.both((q) => q.line(14, 32, 18, 35, 'm')); const big = f % 16 < 3 || (f % 16 > 4 && f % 16 < 7); p.spr(big ? 16 : 17, big ? 33 : 34, big ? '_rr__rr_/rwrrrrrr/rrrrrrrr/_rrrrrr_/__rrrr__/___rr___' : '_r__r_/rwrrrr/rrrrrr/_rrrr_/__rr__'); } },
  ],
  aura: [
    { id: 'fireflies', name: 'Fireflies', u: ['matches', 18], live, raw: true, d: (p, f) => { for (let i = 0; i < 11; i++) { const a = turn(f, i % 2 ? 1 : -1) + i * 2.4, x = (i % 2 ? 4 : 35) + Math.cos(a) * (2 + odd(i) * 3), y = 3 + i * 3 + Math.sin(a * 2) * 2, on = Math.sin(turn(f, 2) + i * 1.9); p.dot(x, y, on > 0.2 ? 'y' : on > -0.4 ? 'v' : 'V'); if (on > 0.6) p.dot(x - 1, y, 'V').dot(x + 1, y, 'V').dot(x, y - 1, 'V').dot(x, y + 1, 'V'); } } },
    { id: 'embers', name: 'Embers', u: ['streak', 3], live, raw: true, d: (p, f) => { fire(p, f, 0, 39, 39, 7); for (let i = 0; i < 22; i++) { const y = 38 - cross(f, i * 7.3, 40, 1), side = i % 2 ? odd(i) * 11 : 39 - odd(i) * 11; p.dot(side + Math.sin(turn(f, 2) + i) * 1.4, y, y > 26 ? 'y' : y > 12 ? 'o' : '#a83c26'); } } },
    { id: 'coinorbit', name: 'Coin orbit', u: ['bank', 3000], live, raw: true, d: (p, f) => { for (let i = 0; i < 6; i++) { const a = turn(f) + (i * Math.PI) / 3, x = 19.5 + Math.cos(a) * 17, y = 15 + Math.sin(a) * 5.5, w = Math.abs(Math.cos(a * 2 + i)); if (w > 0.6) p.spr(x - 2, y - 2, '_ggg_/gyGgG/gyGgG/_GGG_'); else if (w > 0.25) p.spr(x - 1, y - 2, 'gg/yG/yG/GG'); else p.rect(x, y - 2, 1, 4, 'g'); } } },
    { id: 'equalizer', name: 'Sound wall', u: ['blitzWins', 7], live, raw: true, d: (p, f) => { for (let i = 0; i < 10; i++) { const h = 9 + Math.round((Math.sin(turn(f, 2) + i * 1.3) + Math.sin(turn(f, 3) + i * 2.2)) * 6 + 5); for (let j = 0; j < h; j += 2) p.rect(i * 4, 38 - j, 3, 1, j > h - 3 ? 'w' : j > h * 0.6 ? 'v' : 'V'); } } },
    { id: 'livemarket', name: 'Live market', u: ['profitable', 50], live, raw: true, d: (p, f) => { for (const [i, x] of [0, 4, 8, 29, 33, 37].entries()) candle(p, x, Math.round(26 - i * 4.4 + (i % 3 === 2 ? 5 : 0) + Math.sin(turn(f, 1 + (i % 2)) + i * 1.7) * 3), 5 + ((i * 5) % 4), i % 3 !== 2); } },
    { id: 'vortex', name: 'Vortex', u: ['rank', 6], live, raw: true, d: (p, f) => all(p, (x, y) => { const dx = x - 19.5, dy = y - 17, r = Math.hypot(dx, dy); if (r < 9 || r > 21) return ''; const k = wrap(Math.atan2(dy, dx) * 3 + r * 0.55 - turn(f, 1) , Math.PI * 2); return k < 0.7 ? 'w' : k < 1.7 ? 'v' : k < 2.6 ? 'V' : ''; }) },
    { id: 'spotlights', name: 'Spotlights', u: ['wins', 12], live, raw: true, d: (p, f) => { for (const [x0, s] of [[4, 1], [35, -1]] as const) { const a = s * (0.35 + Math.sin(turn(f)) * 0.3); all(p, (x, y) => { const d = Math.abs(x - (x0 + a * (39 - y))), w = 1 + (39 - y) * 0.13; return d < w * 0.45 ? 'y' : d < w && (x + y) % 2 ? 'g' : ''; }); } } },
    { id: 'phoenix', name: 'Phoenix wings', u, live, raw: true, d: (p, f) => { const flap = Math.sin(turn(f, 2)) * 3; p.both((q) => { for (let i = 0; i < 7; i++) { const y1 = 3 + i * 4 + flap * (1 - i / 9), x1 = Math.max(0, i * 0.7); q.line(14, 31 - i, x1, y1, i % 2 ? 'o' : 'r').line(14, 32 - i, x1, y1 + 1, 'o').line(14, 33 - i, x1 + 2, y1 + 3, 'y'); } }); for (let i = 0; i < 9; i++) { const y = 39 - cross(f, i * 6.1, 40); p.dot(i % 2 ? odd(i) * 9 : 39 - odd(i) * 9, y, 'y'); } } },
    { id: 'thunderhead', name: 'Thunderhead', u, live, raw: true, d: (p, f) => { for (let i = 0; i < 9; i++) p.ell(cross(f, i * 9, 54, i % 2 ? 1 : 0) - 7, 3 + (i % 3) * 2.4, 6, 3.4, i % 2 ? '#39465c' : '#53627c'); const hit = f % 16; if (hit < 4) { const x = f < 16 ? 5 : 33, q = f < 16 ? 1 : -1; p.poly([[x, 8], [x + 3 * q, 8], [x + q, 17], [x + 4 * q, 17], [x - q, 31], [x + q, 20], [x - 2 * q, 20]], hit < 2 ? 'w' : 'u'); } } },
    { id: 'hologrid', name: 'Hologram', u, live, raw: true, d: (p, f) => { const scan = (f / LOOP) * 40; all(p, (x, y) => { const r = Math.hypot(x - 19.5, (y - 19) * 0.9); if (r > 20) return ''; const near = wrap(scan - y, 40); if (near < 1) return 'w'; if (near < 7) return (x + y) % 2 ? 'v' : ''; return y % 3 === 0 && x % 2 ? 'V' : ''; }); for (let i = 0; i < 4; i++) p.dot(19.5 + Math.cos(turn(f) + i * 1.57) * 18, 19 + Math.sin(turn(f) + i * 1.57) * 18, 'w'); } },
  ],
  bg: [
    { id: 'tradingfloor', name: 'Live chart', u: ['trades', 90], live, d: (p, f) => { p.rect(0, 0, 40, 40, '#0b1610'); for (let i = 4; i < 40; i += 8) p.rect(0, i, 40, 1, '#14261b'); const by = (f / LOOP) * 40; for (let i = 0; i < 20; i++) { const n = i % 10, x = i * 4 - by, y = 22 - n * 1.2 + Math.sin(n * 1.9) * 7, h = 3 + ((n * 7) % 6); if (x > -4 && x < 40) candle(p, Math.floor(x), Math.round(y), h, n % 3 !== 1); } } },
    { id: 'hyperspace', name: 'Hyperspace', u, live, d: (p, f) => { p.rect(0, 0, 40, 40, '#05070f'); for (let i = 0; i < 46; i++) { const a = odd(i) * 6.283, r = 2 + cross(f, odd(i, 2) * 30, 30, 1 + (i % 2)), l = 1 + r * 0.22; for (let k = 0; k < l; k++) p.dot(19.5 + Math.cos(a) * (r + k), 18 + Math.sin(a) * (r + k), r > 15 ? (i % 4 ? 'w' : 'u') : r > 8 ? '#7f93c4' : '#2b3658'); } } },
    { id: 'firewall', name: 'Firewall', u: ['streak', 9], live, d: (p, f) => { p.rect(0, 0, 40, 40, '#1c0b0c'); fire(p, f + 9, 0, 39, 39, 36, ['#7a2216', '#54180f', '#33100d']); fire(p, f, 0, 39, 39, 24, ['#f9a03f', '#d8482f', '#8c2a1c']); } },
    { id: 'synthwave', name: 'Night drive', u, live, d: (p, f) => { all(p, (_x, y) => (y < 8 ? '#150d33' : y < 15 ? '#2a1450' : y < 21 ? '#53206c' : y < 25 ? '#8c2f78' : '#120a28')); for (let y = 1; y < 25; y++) for (let x = 3; x < 37; x++) if (Math.hypot(x - 19.5, y - 17) < 15.5 && !(y > 13 && (y + Math.floor(f / 4)) % 4 === 0)) p.dot(x, y, y < 8 ? '#ffe08a' : y < 14 ? '#ffb05f' : '#ff6f91'); p.rect(0, 25, 40, 1, '#ff7fd0'); for (let i = 0; i < 6; i++) { const k = (i + (f % 8) / 8) / 6; p.rect(0, 25 + k * k * 15, 40, 1, '#a03aa0'); } for (let i = -5; i <= 5; i++) p.line(19.5 + i * 2, 26, 19.5 + i * 9, 39, '#a03aa0'); } },
    { id: 'aquarium', name: 'Aquarium', u: ['longWins', 9], live, d: (p, f) => { all(p, (x, y) => { const k = Math.sin(x * 0.5 + y * 0.25 + turn(f)); return y < 12 ? (k > 0.6 ? '#3f93a8' : '#2a7088') : y < 26 ? (k > 0.8 ? '#2a7088' : '#1c5470') : '#143c56'; }); for (let i = 0; i < 4; i++) { const x = Math.floor(cross(f, i * 13, 52, 1)) - 7, y = [6, 15, 25, 32][i]; p.spr(x, y, ['o__ooo_/oooowko/o__ooo_', 'g__ggg_/ggggwkg/g__ggg_'][i % 2]); } for (let i = 0; i < 7; i++) p.dot(3 + i * 5.6, 39 - cross(f, i * 7, 40, 1), '#a8e4f0'); for (const x of [2, 6, 33, 37]) for (let y = 30; y < 40; y++) p.dot(x + Math.sin(y * 0.6 + turn(f) + x) * 1.2, y, '#2f8f5f'); } },
  ],
  frame: [
    { id: 'marquee', name: 'Marquee bulbs', u: ['onlineWins', 3], live, raw: true, d: (p, f) => { const ring = (o: number, t: string) => p.rect(o, o, 40 - o * 2, 1, t).rect(o, 39 - o, 40 - o * 2, 1, t).rect(o, o, 1, 40 - o * 2, t).rect(39 - o, o, 1, 40 - o * 2, t); ring(0, 'R'); ring(1, '#3a1218'); ring(2, 'R'); for (let i = 0; i < 38; i++) { const q = i * 4, [x, y] = q < 38 ? [q + 1, 1] : q < 76 ? [38, q - 37] : q < 114 ? [38 - (q - 76), 38] : [1, 38 - (q - 114)]; const on = (i + Math.floor(f / 2)) % 2; p.dot(x, y, on ? 'y' : 'G'); } } },
    { id: 'livewire', name: 'Live wire', u, live, raw: true, d: (p, f) => { for (let i = 0; i < 152; i++) { const side = Math.floor(i / 38), k = i % 38, w = Math.round(Math.sin(i * 0.9 + turn(f, 3)) + Math.sin(i * 2.1 - turn(f, 5))), d = 1 + Math.max(-1, Math.min(2, w)), [x, y] = side === 0 ? [k + 1, d] : side === 1 ? [39 - d, k + 1] : side === 2 ? [38 - k, 39 - d] : [d, 38 - k]; const hot = wrap(i - (f / LOOP) * 152, 38) < 8; p.dot(x, y, hot ? 'w' : 'a'); if (hot) p.dot(side === 1 ? x - 1 : side === 3 ? x + 1 : x, side === 0 ? y + 1 : side === 2 ? y - 1 : y, 'c'); } } },
    { id: 'moltengold', name: 'Molten gold', u, live, raw: true, d: (p, f) => { all(p, (x, y) => { const e = Math.min(x, y, 39 - x, 39 - y), along = x + y, drip = y < 20 && e === y ? 2.6 + Math.max(0, Math.sin(x * 0.9) + Math.sin(x * 0.37 + turn(f))) * 1.5 : 3; if (e >= drip) return ''; const v = Math.sin(along * 0.45 - turn(f, 2)) + Math.sin((x - y) * 0.3 + turn(f)); return v > 1.1 ? '#fffbe0' : v > 0.2 ? 'g' : v > -0.9 ? '#c4933c' : 'G'; }); } },
  ],
} satisfies Partial<Record<string, Part[]>>;

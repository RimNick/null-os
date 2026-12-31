import type { BaseBannerId } from '../../core/cosmetics/items';
import { blend, digits, type Pt, type Px } from '../art/px';
import { breathe, clamp, embers, field, frac, GREEN, H, hill, ramp, rnd, sn, stars, sweep, TAU, twinkle, W, type Art, type Sheet } from './sheet';

/**
 * The five banners everyone can earn, as moving pixel art. A pattern and an accent colour from the Season Track are woven
 * over the picture; without them each banner shows its own motif.
 */
const leaf = (p: Px, x: number, y: number, a: number, r: number, c: string[]) => { const s = Math.sin(a), k = Math.cos(a), q = (u: number, v: number): Pt => [x + k * u - s * v, y + s * u + k * v]; p.poly([q(0, 0), q(r * 0.5, -r * 0.42), q(r * 1.2, 0), q(r * 0.5, r * 0.42)], c[0]).poly([q(0, 0), q(r * 0.5, -r * 0.42), q(r * 1.2, 0)], c[1]); p.line(x, y, q(r, 0)[0], q(r, 0)[1], c[2]); };
const SEEDS = Array.from({ length: 46 }, (_, i): Pt => [((i % 5) + rnd(i, 801) * 0.9) * 22 - 4, (Math.floor(i / 5) + rnd(i, 802)) * 23 - 4]);
let facets: Uint8Array | null = null;
const facetOf = () => { if (!facets) { facets = new Uint8Array(W * H); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { let b = 1e9, n = 0; SEEDS.forEach(([sx, sy], i) => { const d = Math.abs(x - sx) * 0.9 + Math.abs(y - sy) * 0.62 + Math.abs(x - sx + y - sy) * 0.3; if (d < b) { b = d; n = i; } }); facets[y * W + x] = n; } } return facets; };

const OWN: Record<BaseBannerId, (s: Sheet, c: string) => void> = {
  // Volcanic glass: cut faces that take turns catching the light.
  obsidian: ({ p, t, keep }, c) => {
    const f = facetOf(); keep('bg', (k) => { const tones = ramp(7, '#060907', '#111814', '#1f2b25', '#36473e'); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const n = f[y * W + x], e = x + 1 < W && f[y * W + x + 1] !== n, g = y + 1 < H && f[(y + 1) * W + x] !== n, u = (y > 0 && f[(y - 1) * W + x] !== n) || (x > 0 && f[y * W + x - 1] !== n), l = Math.floor(rnd(n, 803) * 4) * 1.35 + ((x - SEEDS[n][0]) * -0.03 + (y - SEEDS[n][1]) * -0.04) + ((x + y) & 1) * 0.5 + 1; k.dot(x, y, e || g ? '#030504' : u ? '#5a7064' : tones[Math.max(0, Math.min(6, Math.floor(l)))]); } });
    const q = frac(t / 6) * 300 - 40; for (let i = 0; i < f.length; i++) { const n = f[i], d = Math.abs(SEEDS[n][0] * 0.8 + SEEDS[n][1] - q), a = (d < 26 ? (1 - d / 26) * 0.34 : 0) + Math.max(0, Math.sin(t * 0.9 + n * 2.4) - 0.86) * 1.2; if (a > 0.04 && ((i + Math.floor(i / W)) & 1 || a > 0.18)) p.dot(i % W, Math.floor(i / W), c, a, true); }
    twinkle(p, t, 7, 804, 150, c);
  },
  // Vines over an old wall, leaves that stir.
  verdant: ({ p, t, keep }, c) => {
    keep('bg', (k) => { k.sky([0, '#1f4a24'], [0.45, '#143019'], [1, '#071009']); for (let j = 0; j < 18; j++) for (let i = -1; i < 7; i++) { const x = i * 17 + (j % 2) * 8, y = j * 12, l = rnd(j * 8 + i, 811); k.rect(x, y, 16, 11, l > 0.6 ? '#23442a' : l > 0.3 ? '#1c3823' : '#18301f').rect(x, y, 16, 1, '#38623c').rect(x, y + 10, 16, 1, '#0e1f13'); } k.glow(50, 60, 64, '#7fd84a', 0.32); });
    p.beam([[16, 0], [52, 0], [96, 200], [36, 200]], 34, 0, 210, '#d8ffb0', 0.3 + breathe(t, 0.7) * 0.1);
    for (let v = 0; v < 6; v++) { const x0 = 4 + v * 18.5, len = 90 + rnd(v, 812) * 110, at = (s: number): Pt => [x0 + Math.sin(s * 0.055 + v * 2) * 8 + Math.sin(t * 0.9 + s * 0.03 + v) * (s / len) * 2.6, s]; for (let s = 0; s < len; s++) { const [x, y] = at(s); p.rect(x, y, 2, 1, '#2c5a26').dot(x, y, '#5a9a3c'); } for (let s = 5; s < len; s += 8) { const [x, y] = at(s), d = (s / 8) % 2 < 1 ? 1 : -1, w = Math.sin(t * 1.4 + s * 0.2 + v) * 0.16; leaf(p, x + 1, y, (d > 0 ? 0.5 : Math.PI - 0.5) + w, 7 + rnd(s + v, 813) * 4, s % 3 ? ['#2f7a34', '#5ab84a', '#a8f07a'] : ['#24642e', '#46983e', '#86d860']); } if (v % 2) { const [x, y] = at(len * 0.45), o = 2.6 + breathe(t, 0.8, v) * 1.6; for (let i = 0; i < 5; i++) { const a = (i / 5) * TAU + 0.3; p.disc(x + Math.cos(a) * o, y + Math.sin(a) * o, 2.4, blend(c, '#ffffff', 0.55)); } p.disc(x, y, 1.6, '#ffd060'); } }
    embers(p, t, 16, 814, [c, '#f0ffd8'], { speed: 0.06, a: 0.8 });
  },
  // The globe on its stand, turning, and the lines of the world.
  meridian: ({ p, t, keep }, c) => {
    keep('bg', (k) => { k.sky([0, '#223a38'], [0.5, '#14221f'], [1, '#070b0a']); for (let i = 1; i < 10; i++) k.rect(i * 10, 0, 1, H, '#b8d0c8', i % 5 ? 0.06 : 0.14); for (let i = 1; i < 21; i++) k.rect(0, i * 10, W, 1, '#b8d0c8', i % 5 ? 0.06 : 0.14); for (let i = 0; i < 10; i++) { k.rect(i * 20 + (i % 2) * 0, 0, 10, 2, '#b8d0c8', 0.5).rect(0, i * 22, 2, 11, '#b8d0c8', 0.5).rect(98, i * 22, 2, 11, '#b8d0c8', 0.5); } k.glow(50, 74, 54, '#8ae0d0', 0.4); k.ring(50, 74, 39, 3, '#6f4f17').ring(50, 74, 39, 1, '#edca77'); for (let i = 0; i < 36; i++) { const a = (i / 36) * TAU; k.dot(50 + Math.cos(a) * 37, 74 + Math.sin(a) * 37, '#fff6d0'); } k.rect(48, 113, 4, 14, '#c99a41').rect(48, 113, 1, 14, '#fff0b8').poly([[34, 132], [42, 126], [58, 126], [66, 132]], '#c99a41').rect(42, 126, 16, 1, '#fff0b8').rect(34, 131, 32, 1, '#6f4f17'); });
    const r = 31; for (let v = -r; v <= r; v++) { const w = Math.sqrt(r * r - v * v); for (let u = -Math.floor(w); u <= w; u++) { const lat = Math.asin(v / r), lon = Math.asin(clamp(u / Math.max(1, w), -1, 1)) + t * 0.35, land = sn(lon * 2 + sn(lat * 3 + 1) * 1.2) + sn(lon * 3.4 + lat * 4) * 0.7 + sn(lat * 6 - lon) * 0.35 > 0.42, l = 0.9 - Math.hypot(u + 11, v + 12) / 46 + ((u + v) & 1) * 0.07, grid = Math.abs(frac((lon / Math.PI) * 6) - 0.5) > 0.46 || Math.abs(frac((lat / Math.PI) * 6) - 0.5) > 0.45; p.dot(50 + u, 74 + v, land ? (l > 0.6 ? '#d0f0a8' : l > 0.36 ? '#7fb868' : l > 0.16 ? '#4a8050' : '#264a38') : l > 0.6 ? '#7ae0e0' : l > 0.36 ? '#2f9aa8' : l > 0.16 ? '#1c6276' : '#0f3648'); if (grid) p.dot(50 + u, 74 + v, c, 0.4); } }
    p.ring(50, 74, 32, 1, '#c8ffff', 0.5); for (let i = 0; i < 3; i++) { const a = t * (0.5 + i * 0.2) + i * 2.1, u = Math.cos(a) * 46, v = Math.sin(a) * 13; if (Math.sin(a) > 0 || Math.abs(u) > 32) { const x = 50 + u * 0.94 - v * 0.3, y = 74 + u * 0.3 + v; p.rect(x - 1, y - 1, 3, 3, c).glow(x, y, 7, c, 0.8); } } digits(p, 8, 14, String(100 + (Math.floor(t * 9) % 80)), '#b8d0c8'); digits(p, 80, 14, '038', '#b8d0c8'); twinkle(p, t, 5, 821, 60);
  },
  // Coals below, and what the fire sends up.
  ember: ({ p, t, keep }, c) => {
    keep('bg', (k) => { k.sky([0, '#2a0f14'], [0.4, '#4a1a1c'], [0.75, '#8a3220'], [1, '#3a100c']); for (let i = 0; i < 8; i++) k.rect(i * 13 + 2, 0, 1, H, '#160608', 0.4); });
    field(p, ['#2a0f14', '#3a1418', '#5a1c1c', '#8f2c1c', '#d8501c', '#ff8a2a', '#ffc04a', '#fff0a8'], (x, y) => { const h = (y - 34) / 176, n = sn(x * 0.09 + sn(y * 0.05 + t * 2.1) * 1.6) * 0.5 + sn(x * 0.17 - y * 0.05 - t * 3) * 0.3 + sn(x * 0.05 + y * 0.09 + t * 4.2) * 0.35, k = h + n * 0.24 * (0.4 + h); return k < 0.1 ? 0 : k * 0.98; });
    for (let i = 0; i < 26; i++) { const x = (i % 9) * 12 + rnd(i, 831) * 7, y = 188 + Math.floor(i / 9) * 9 + rnd(i, 832) * 3, g = breathe(t, 1.6 + rnd(i, 833), i); p.ell(x, y, 8, 5, '#1c0a0a').ell(x - 1, y - 1, 6, 3, g > 0.6 ? '#ff7a2a' : g > 0.3 ? '#b8381c' : '#5a1a18').ell(x - 2, y - 2, 3, 1, g > 0.5 ? '#ffd070' : '#8a3a2a'); }
    embers(p, t, 46, 834, [c, '#ff8a2a', '#fff0a8'], { speed: 0.17, sway: 6, y1: 190 }); embers(p, t, 12, 838, ['#ffd070'], { speed: 0.1, sway: 9, y1: 170 });
  },
  // Curtains of light over a dark sea.
  aurora: ({ p, t, keep }, c) => {
    keep('bg', (k) => { k.sky([0, '#120a2c'], [0.45, '#2a1a58'], [0.72, '#4a2a7a'], [1, '#0c0820']); stars(k, 90, 841, 130); });
    for (let l = 0; l < 3; l++) for (let x = 0; x < W; x++) { const y = 74 + l * 24 + Math.sin(x * 0.05 + t * 0.5 + l * 1.9) * 14 + Math.sin(x * 0.11 - t * 0.4 + l * 3) * 6, f = 0.55 + 0.45 * Math.sin(x * 0.42 + Math.sin(x * 0.08 + t * 0.5) * 4 + l * 2), h = 30 + f * 30; for (let j = 0; j < h; j++) { const a = (1 - j / h) ** 1.4 * (0.3 + f * 0.45) * Math.min(1, j / 3), s = Math.floor(a * 6 + ((x * 3 + j * 5) & 3) / 4) / 6; if (s > 0) p.dot(x, y - j, j < h * 0.4 ? [c, '#8fd0ff', '#ff9ae0'][l] : ['#7a4ae0', '#5a5af0', '#a04ad0'][l], s, true); } }
    keep('land', (k) => { hill(k, 150, 151, ['#1c1240', '#160e34'], 1.5, 2, '#5a3a9a'); hill(k, 162, 154, ['#100a28', '#0c0820'], 1, 2, '#3a2470'); k.rect(0, 172, W, 38, '#0e0a26'); });
    for (let i = 0; i < 60; i++) { const y = 173 + rnd(i, 843) * 36, x = rnd(i, 844) * W + Math.sin(t * 1.3 + i) * 3; p.rect(x, y, 3 + rnd(i, 845) * 11, 1, [c, '#8fd0ff', '#ff9ae0'][i % 3], 0.12 + breathe(t, 1.7, i) * 0.4); } twinkle(p, t, 10, 846, 80);
  },
};
/** A pattern from the Season Track, stitched on in one colour and slowly moving. */
function weave(p: Px, pat: string, t: number, c: string) {
  const lo = 0.5, hi = blend(c, '#ffffff', 0.4);
  if (pat === 'lines') for (let i = -2; i < 13; i++) { const x = i * 14 + frac(t * 0.2) * 14 - 40; p.line(x, H, x + 50, 0, c, i % 3 ? 1 : 2, lo); }
  if (pat === 'grid') { for (let i = 0; i < 7; i++) p.rect(i * 16 + 2, 0, 1, H, c, lo); for (let i = 0; i < 14; i++) p.rect(0, i * 16 + 2, W, 1, c, lo); for (let i = 0; i < 7; i++) for (let j = 0; j < 14; j++) { const a = Math.max(0, Math.sin(t * 1.6 - (i + j) * 0.7)); if (a > 0.3) p.rect(i * 16 + 1, j * 16 + 1, 3, 3, hi, a); } }
  if (pat === 'rays') p.rays(50, 62, 16, t * 0.08, 190, c, 0.55).ring(50, 62, 7, 1, hi).disc(50, 62, 4, hi);
  if (pat === 'waves') for (let i = 0; i < 12; i++) { let o: Pt | null = null; for (let x = 0; x <= W; x += 2) { const q: Pt = [x, 14 + i * 17 + Math.sin(x * 0.08 + t * 1.1 + i * 0.6) * 5]; if (o) p.line(o[0], o[1], q[0], q[1], i % 2 ? c : hi, i % 3 ? 1 : 2, lo + 0.1); o = q; } }
  if (pat === 'chevrons') for (let i = -1; i < 14; i++) { const y = i * 17 + frac(t * 0.35) * 17; for (let j = 0; j < 3; j++) p.path([[0, y + 16 + j], [50, y - 4 + j], [W, y + 16 + j]], j ? c : hi, 1, lo + (i % 2 ? 0 : 0.2)); }
  if (pat === 'circuit') for (let i = 0; i < 10; i++) { const x = 6 + i * 10, y = 60 + (i % 4) * 15, m = 150 - (i % 3) * 30, u = x + (i % 2 ? 6 : -5), q: Pt[] = [[x, H], [x, m], [u, m - 8], [u, y]]; p.path(q, c, 1, 0.7).rect(u - 1, y - 2, 3, 3, hi); const k = frac(t * 0.4 + i * 0.27) * 3, j = Math.min(2, Math.floor(k)), f = k - j; p.rect(q[j][0] + (q[j + 1][0] - q[j][0]) * f - 1, q[j][1] + (q[j + 1][1] - q[j][1]) * f - 1, 2, 3, '#ffffff'); }
  if (pat === 'stars') for (let i = 0; i < 34; i++) { const x = (i * 37) % W, y = frac(((i * 65) % H) / H + t * 0.008 * (1 + (i % 3))) * H, a = 0.4 + 0.6 * breathe(t, 1.4, i * 1.9); p.star(Math.floor(x), Math.floor(y), i % 5 === 0 ? 3 : i % 2, i % 3 ? c : hi, a); }
  if (pat === 'candles') for (let i = 0; i < 12; i++) { const h = 16 + ((i * 37) % 30), y = 186 - i * 12 - h / 2 + Math.sin(t * 1.3 + i * 0.7) * 4, up = i % 4 !== 2; p.rect(5 + i * 8, y - 5, 1, h + 10, c, 0.7).rect(3 + i * 8, y, 5, h, up ? c : blend(c, '#000000', 0.5), 0.85).rect(3 + i * 8, y, 1, h, hi, 0.9).rect(3 + i * 8, y, 5, 1, hi, 0.9); }
}
const TINT: Record<BaseBannerId, string> = { obsidian: '#8ab8a0', verdant: GREEN, meridian: '#b8f0e8', ember: '#ffcf70', aurora: '#bd8aff' };

export function baseBanner(id: BaseBannerId, pattern?: string, accent?: string): Art {
  const c = accent ?? TINT[id], own = !pattern || pattern === 'default';
  return (s) => { OWN[id](s, c); if (accent) s.p.glow(50, 46, 62, accent, 0.34); if (!own) weave(s.p, pattern, s.t, c); sweep(s.p, s.t, 9, 0.12, (r, g, b) => r + g + b > 260, 0.4, 8, '#ffffff'); };
}

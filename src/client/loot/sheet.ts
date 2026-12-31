import { blend, ink, Px, type Pt } from '../art/px';

/**
 * What every banner is drawn with: a sheet of 100 × 210 pixels and a clock. A banner is a pure function of time, so a still
 * banner is the same code with the clock stopped. Parts that never change are drawn once with `keep` and reused.
 */
export const W = 100, H = 210;
export type Sheet = {
  p: Px;
  /** Seconds. */
  t: number;
  /** Draws a part that never changes once, then lays the same pixels down on every later picture. */
  keep: (name: string, draw: (p: Px) => void) => void;
  /** The same for a part that only slides: a strip `w` wide, drawn once, laid down `dx` further and joined end to end. */
  slide: (name: string, w: number, draw: (p: Px) => void, dx: number) => void;
};
export type Art = (s: Sheet) => void;
/** Pictures a second for a banner. Pixel art steps; more would only cost more. */
export const BANNER_FPS = 12;
/** The second that shows a banner at its best when it stands still. */
export const STILL_AT = 1.42;

export const TAU = Math.PI * 2, GREEN = '#baff86', GOLD = '#edca77';
/** Steady 0 to 1 value for thing `i`, the same in every picture. */
export const rnd = (i: number, salt = 0) => { let h = Math.imul(i + 1, 374761393) ^ Math.imul(salt + 11, 668265263); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
export const clamp = (v: number, a = 0, b = 1) => Math.max(a, Math.min(b, v));
/** A slow swell for lights that breathe, 0 to 1. */
export const breathe = (t: number, speed = 1, phase = 0) => 0.5 + 0.5 * Math.sin(t * speed + phase);
export const frac = (v: number) => ((v % 1) + 1) % 1;

/** Keeps the still parts of one drawing between pictures. */
export class Layers {
  private kept = new Map<string, Px>();
  lay(p: Px, name: string, draw: (p: Px) => void) {
    let l = this.kept.get(name);
    if (!l) { l = new Px(p.w, p.h); draw(l); this.kept.set(name, l); }
    const from = l.d, to = p.d; for (let i = 0; i < from.length; i++) if (from[i]) to[i] = from[i];
  }
  slide(p: Px, name: string, w: number, draw: (p: Px) => void, dx: number) {
    let l = this.kept.get(name);
    if (!l) { l = new Px(w, p.h); draw(l); this.kept.set(name, l); }
    const o = ((Math.round(-dx) % w) + w) % w; for (let y = 0; y < p.h; y++) for (let x = 0; x < p.w; x++) { const v = l.d[y * w + ((x + o) % w)]; if (v) p.d[y * p.w + x] = v; }
  }
}
/** One picture of a banner. `shade` darkens the lower half, where names and numbers sit. */
export function drawBanner(art: Art, p: Px, layers: Layers, t: number, shade: boolean) { art({ p, t, keep: (name, draw) => layers.lay(p, name, draw), slide: (name, w, draw, dx) => layers.slide(p, name, w, draw, dx) }); if (shade) p.shade(H * 0.42, 0.78); }

// ---------- things many banners share ----------
export function stars(p: Px, n: number, salt: number, maxY: number, c = '#e8f3ff') { for (let i = 0; i < n; i++) { const y = rnd(i, salt + 2) * maxY; p.dot(rnd(i, salt + 1) * W, y, c, (0.2 + 0.7 * rnd(i, salt + 3)) * (1 - (y / maxY) * 0.7)); } }
export function twinkle(p: Px, t: number, n: number, salt: number, maxY: number, c = '#cfe4ff', y0 = 0) { for (let i = 0; i < n; i++) { const a = Math.max(0, Math.sin(t * (0.6 + rnd(i, salt + 4)) + i * 2.1)) ** 3; if (a > 0.1) p.star(Math.floor(rnd(i, salt + 5) * W), Math.floor(y0 + rnd(i, salt + 6) * (maxY - y0)), a > 0.75 ? 2 : a > 0.4 ? 1 : 0, c, 0.4 + a * 0.6); } }
const SIN = Float32Array.from({ length: 4096 }, (_, i) => Math.sin((i / 4096) * Math.PI * 2));
/** A quick sine from a table, for surfaces worked out pixel by pixel. */
export const sn = (v: number) => SIN[Math.floor(v * 651.8986469) & 4095];
/** Smooth hills, the same every time for one `salt`. */
export const ridge = (x: number, salt: number, rough = 1) => Math.sin(x * 0.042 + salt * 2.3) * 7 + Math.sin(x * 0.094 + salt * 5.1) * 3.5 * rough + Math.sin(x * 0.226 + salt * 1.7) * 1.5 * rough;
/** Ground under a line: a lit edge, then colours that deepen with a pattern between them. */
export function ground(p: Px, f: (x: number) => number, ramp: readonly string[], edge?: string, step = 9) {
  for (let x = 0; x < p.w; x++) { const y0 = Math.round(f(x)); for (let y = Math.max(0, y0); y < p.h; y++) { const k = (y - y0) / step + ((x * 7 + y * 13) % 5) / 5 - 0.4; p.dot(x, y, ramp[Math.min(ramp.length - 1, Math.max(0, Math.floor(k)))]); } if (edge) p.dot(x, y0, edge); }
}
export const hill = (p: Px, y: number, salt: number, ramp: readonly string[], amp = 1, rough = 1, edge?: string) => ground(p, (x) => y + ridge(x, salt, rough) * amp, ramp, edge);
/** A fir with lit branches on the left and shade on the right. */
export function pine(p: Px, x: number, y: number, s: number, dark: string, mid = dark, lit = mid) {
  x = Math.round(x); y = Math.round(y); const n = Math.max(3, Math.round(s)), tier = n < 14 ? 3 : n < 30 ? 5 : 7;
  for (let j = 0; j < n; j++) { const q = j % tier, top = n - (n - j), base = (top - q) * 0.2 + q * (n < 14 ? 0.7 : 0.62) + 0.2, l = Math.round(base + rnd(j + x, 301) * 0.8), r = Math.round(base + rnd(j + x, 302) * 0.8); for (let i = -l; i <= r; i++) p.dot(x + i, y - n + j, q === 0 && Math.abs(i) > 0 && j ? dark : i < l * 0.1 - q * 0.4 && q > 0 ? lit : i > r * 0.35 || q === tier - 1 ? dark : mid); }
  p.rect(x, y, n > 24 ? 2 : 1, 3, dark);
}
/** A cloud of stacked rows: light on top, flat below. */
export function cloud(p: Px, x: number, y: number, w: number, c: string, lit: string, dark: string, salt = 1, a = 1) {
  const n = Math.max(3, Math.round(w / 8));
  for (let i = 0; i < n; i++) { const k = (i + 0.5) / n, r = (0.35 + 0.65 * Math.sin(k * Math.PI)) * w * 0.17 * (0.75 + rnd(i, salt) * 0.5); p.ell(x + (k - 0.5) * w, y - r * 0.55, r * 1.15, r, lit, a); }
  for (let i = 0; i < n; i++) { const k = (i + 0.5) / n, r = (0.35 + 0.65 * Math.sin(k * Math.PI)) * w * 0.17 * (0.75 + rnd(i, salt) * 0.5); p.ell(x + (k - 0.5) * w + 1, y - r * 0.35 + 1, r * 1.05, r * 0.85, c, a); }
  p.rect(x - w * 0.46, y, w * 0.92, 2, dark, a);
}
/** Heaped storm clouds: round puffs, each lit from the top left. */
export function puffs(p: Px, x: number, y: number, w: number, tones: readonly string[], salt = 1) { const n = Math.max(4, Math.round(w / 5)); for (let l = 0; l < 3; l++) for (let i = 0; i < n; i++) { const k = (i + rnd(i, salt + l)) / n - 0.5, r = w * (0.11 + 0.1 * rnd(i, salt + 3 + l)) * (1.15 - Math.abs(k) * 1.3); p.ball(x + k * w * (1.1 - l * 0.1), y + (l - 1) * w * 0.1 + Math.abs(k) * w * 0.12, r * 1.25, tones, r); } }
export function moon(p: Px, x: number, y: number, r: number, ramp: readonly string[], halo: string, a = 0.5) {
  p.glow(x, y, r * 4, halo, a); p.ball(x, y, r, ramp);
  for (const [u, v, k] of [[-0.35, -0.15, 0.26], [0.3, 0.25, 0.2], [0.15, -0.45, 0.13], [-0.1, 0.5, 0.15], [0.5, -0.12, 0.1]]) { const cr = Math.max(1, r * k); p.disc(x + u * r, y + v * r, cr, ramp[Math.max(0, ramp.length - 3)]); if (cr > 1.4) p.disc(x + u * r + 0.8, y + v * r + 0.8, cr - 0.8, ramp[Math.max(0, ramp.length - 2)]); }
}
/** Specks that rise and fade out before they start again. */
export function embers(p: Px, t: number, n: number, salt: number, colors: readonly string[], o: { y0?: number; y1?: number; x0?: number; x1?: number; speed?: number; sway?: number; a?: number } = {}) {
  const y0 = o.y0 ?? 0, y1 = o.y1 ?? H, x0 = o.x0 ?? 0, x1 = o.x1 ?? W;
  for (let i = 0; i < n; i++) { const k = frac(rnd(i, salt) + t * (o.speed ?? 0.12) * (0.5 + rnd(i, salt + 1))), a = Math.sin(k * Math.PI) * (o.a ?? 1), x = x0 + rnd(i, salt + 2) * (x1 - x0) + Math.sin(t * (0.8 + rnd(i, salt + 3)) + i) * (o.sway ?? 3), y = y1 + (y0 - y1) * k; p.dot(x, y, colors[i % colors.length], a, true); if (i % 4 === 0) p.dot(x, y + 1, colors[i % colors.length], a * 0.4, true); }
}
/** A light that crosses everything already drawn that `on` accepts, once every `every` seconds. */
export function sweep(p: Px, t: number, every: number, a: number, on: (r: number, g: number, b: number) => boolean, slope = 0.5, width = 9, c = '#fff6d8') {
  const x = frac(t / every) * (W + H * slope + 80) - 40; if (x < -width || x > W + H * slope + width) return;
  for (let y = 0; y < H; y++) for (let i = -width; i <= width; i++) { const q = Math.round(x - y * slope + i); if (q < 0 || q >= W) continue; const v = p.d[y * W + q]; if (on(v & 255, (v >> 8) & 255, (v >> 16) & 255)) p.dot(q, y, c, a * (Math.abs(i) < width * 0.3 ? 1 : Math.abs(i) < width * 0.65 ? 0.55 : 0.25), true); }
}
/** Bright, warm pixels: gold leaf, brass and bars. */
export const golden = (r: number, g: number, b: number) => r > 120 && g > 80 && r > b + 40;
export const metal = (r: number, g: number, b: number) => r + g + b > 210;
/** Runs a colour function over every pixel of a box. For surfaces that move as a whole. */
export function field(p: Px, ramp: readonly string[], f: (x: number, y: number) => number, y0 = 0, y1 = H) {
  const pal = ramp.map(ink), n = pal.length - 1, B = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
  for (let y = y0; y < y1; y++) for (let x = 0; x < W; x++) { const v = Math.max(0, f(x, y)); p.d[y * W + x] = pal[Math.min(n, Math.floor(Math.min(1, v) * n + (B[(y & 3) * 4 + (x & 3)] + 0.5) / 16))]; }
}
/** Colours from one to another through any number of stops. */
export const ramp = (n: number, ...c: string[]) => Array.from({ length: n }, (_, i) => { const k = (i / (n - 1)) * (c.length - 1), j = Math.min(c.length - 2, Math.floor(k)); return blend(c[j], c[j + 1], k - j); });
export const GOLDS = ramp(9, '#2a1a06', '#6f4f17', '#b98d3f', '#edca77', '#fff6d0');
export const STEELS = ramp(8, '#0b100e', '#27302c', '#53605a', '#93a29a', '#e4ece8');
export type { Pt };

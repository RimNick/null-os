import type { LootBannerId } from '../../core/cosmetics/loot-items';
import { blend, digits, nullMark, type Pt, type Px } from '../art/px';
import { NEW_BANNER_ART } from './banners-more';
import { breathe, clamp, embers, field, frac, golden, GOLD, GOLDS, GREEN, ground, H, hill, metal, moon, pine, puffs, ramp, ridge, rnd, sn, stars, STEELS, sweep, TAU, twinkle, W, type Art } from './sheet';

/** Art for the chest banners (0.3.44), redrawn as moving pixel art after 0.3.68. Original work drawn in code, no image files. */
export { STILL_AT } from './sheet';

/** Bricks in rows, each with its own tone, a lit top edge and a dark joint. */
export function bricks(p: Px, y0: number, y1: number, bw: number, bh: number, tones: readonly string[], lit: string, joint: string, salt = 1, light?: (x: number, y: number) => number) {
  p.rect(0, y0, W, y1 - y0, joint);
  for (let j = 0, y = y0; y < y1; j++, y += bh) for (let i = -1, x = -(j % 2) * (bw >> 1); x < W; i++, x += bw) {
    const k = light ? light(x + bw / 2, y + bh / 2) : 0.4 + rnd(j * 31 + i, salt) * 0.5, c = tones[Math.min(tones.length - 1, Math.max(0, Math.floor((k + (rnd(j * 31 + i, salt) - 0.5) * 0.22) * tones.length)))];
    p.rect(x, y, bw - 1, Math.min(bh - 1, y1 - y), c).rect(x, y, bw - 1, 1, blend(c, lit, 0.3)).rect(x, y + bh - 2, bw - 1, 1, blend(c, joint, 0.45));
    if (rnd(j * 31 + i, salt + 3) > 0.7) p.dot(x + 2 + rnd(i, salt + 4) * (bw - 5), y + 2, blend(c, joint, 0.5));
  }
}
const bolt = (p: Px, x: number, y: number) => p.rect(x, y, 3, 3, '#5d6a63').dot(x, y, '#aab8b0').dot(x + 1, y, '#8a978f').dot(x + 2, y + 2, '#1b221f').rect(x + 3, y + 1, 1, 3, '#0b100e', 0.6);

/** The gold veins of the marble: worked out once, so a glint can run along them. */
const VEINS = (() => {
  const out: Pt[][] = [];
  const grow = (x: number, y: number, a: number, len: number, salt: number, depth: number) => { const pts: Pt[] = [[x, y]]; for (let i = 0; i < len; i++) { a += (rnd(i, salt) - 0.5) * 0.95 + (1.13 - a) * 0.05; x += Math.cos(a) * 3.5; y += Math.sin(a) * 3.5; pts.push([x, y]); if (depth < 3 && rnd(i, salt + 1) > 0.87) grow(x, y, a + (rnd(i, salt + 2) > 0.5 ? 0.8 : -0.8), len * 0.4, salt + i * 3 + 7, depth + 1); } out.push(pts); };
  grow(-4, 10, 0.9, 74, 101, 0); grow(35, -5, 1.3, 70, 141, 0); grow(-4, 105, 0.7, 46, 171, 1); grow(75, -3, 1.7, 40, 211, 1); return out;
})();
/** For each pixel of the lava: how far it is from the nearest crack, and which plate it belongs to. */
let plates: { gap: Float32Array; id: Uint8Array } | null = null;
function crust() {
  if (plates) return plates;
  const seeds = Array.from({ length: 34 }, (_, i): Pt => [((i % 4) + 0.15 + rnd(i, 401) * 0.7 + (Math.floor(i / 4) % 2) * 0.4) * 27 - 6, (Math.floor(i / 4) + rnd(i, 402) * 0.8) * 25 - 5]), gap = new Float32Array(W * H), id = new Uint8Array(W * H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { let a = 1e9, b = 1e9, n = 0; const u = x + Math.sin(y * 0.35) * 1.6, v = y + Math.sin(x * 0.4) * 1.6; seeds.forEach(([sx, sy], i) => { const d = Math.hypot(u - sx, v - sy); if (d < a) { b = a; a = d; n = i; } else if (d < b) b = d; }); gap[y * W + x] = b - a; id[y * W + x] = n; }
  return plates = { gap, id };
}
/** Which pane of the stained glass each pixel is in. */
let panes: Uint8Array | null = null;
const heights = (x: number, y: number) => Math.exp(-(((x - 63) / 31) ** 2 + ((y - 69) / 42) ** 2)) * 1.25 + Math.exp(-(((x - 21) / 25) ** 2 + ((y - 145) / 35) ** 2)) * 0.95 + Math.sin(x * 0.09) * Math.cos(y * 0.054) * 0.13;

export const BANNER_ART: Record<LootBannerId, Art> = {
  slate: ({ p, t, keep }) => {
    keep('bg', (k) => {
      k.fill('#0b0f0d'); const tones = ramp(9, '#141a17', '#2b3530', '#4c5a53', '#76877e');
      for (let i = 0; i < 14; i++) {
        const y = -46 + i * 21, d = 30 + rnd(i, 4) * 12, h = 16 + rnd(i, 5) * 6, tone = 2 + Math.floor(rnd(i, 3) * 4);
        k.poly([[0, y + d], [W, y], [W, y + h], [0, y + d + h]], (x, yy) => { const top = y + d * (1 - x / W), q = (yy - top) / h, grain = rnd(Math.floor((x + yy * 2.4) / 7) + i * 40, Math.floor(yy / 2)); return tones[Math.max(0, Math.min(8, Math.round(tone + 1.6 - q * 3 + (x / W) * 1.4 + (grain - 0.5) * 1.6)))]; });
        k.line(0, y + d, W, y, '#a9bcb2').line(0, y + d + 1, W, y + 1, '#66766d'); k.line(0, y + d + h, W, y + h, '#050706', 2);
        for (let j = 0; j < 5; j++) { const x = rnd(i * 9 + j, 6) * W, yy = y + d * (1 - x / W) + 4 + rnd(i * 9 + j, 7) * (h - 8); k.line(x, yy, x + 4 + rnd(j, 8) * 10, yy - 2 - rnd(j, 8) * 3, '#8fa197', 1, 0.35); }
        if (i % 3 === 1) for (let j = 0; j < 26; j++) { const x = 8 + rnd(i, 9) * 60 + rnd(j, 12) * 24; k.dot(x, y + d * (1 - x / W) - rnd(j, 13) * 2 + 1, j % 3 ? '#3f6b45' : '#6fa35c'); }
      }
    });
    // Water finds its way down between the plates.
    for (let i = 0; i < 6; i++) { const q = t * (0.1 + rnd(i, 21) * 0.08) + rnd(i, 22), k = frac(q), x = Math.floor(rnd(Math.floor(q) * 7 + i, 23) * 94) + 3, y = k * 230 - 10; p.dot(x, y, '#dff3ea').dot(x, y - 1, '#9fc4b4').rect(x, y - 7, 1, 6, '#9fc4b4', 0.28); }
    sweep(p, t, 7, 0.2, (r, g, b) => r + g + b > 200, 0.4, 12, '#dff3ea');
  },
  firstchart: ({ p, t, keep }) => {
    const at = (i: number) => 172 - i * 6.6 - Math.sin(i * 0.9) * 7 + (i > 5 && i < 9 ? 12 : 0);
    keep('bg', (k) => {
      k.sky([0, '#17331f'], [0.5, '#0d1c13'], [1, '#060a08']);
      for (let i = 1; i < 10; i++) k.rect(i * 10, 0, 1, H, GREEN, 0.06); for (let i = 1; i < 21; i++) k.rect(0, i * 10, W, 1, GREEN, i % 5 ? 0.05 : 0.13);
      for (let i = 0; i < 17; i++) { const o = at(i - 1), c = at(i), up = c < o, x = 2 + i * 5.9, a = up ? '#8fdc5c' : '#a8525c', l = up ? '#dcffbe' : '#e08a92', d = up ? '#4c8a34' : '#6b2f38', y = Math.min(o, c), h = Math.max(3, Math.abs(c - o)); k.rect(x + 1.5, y - 4 - rnd(i, 3) * 5, 1, h + 9 + rnd(i, 4) * 6, d); k.rect(x, y, 4, h, a).rect(x, y, 1, h, l).rect(x, y, 4, 1, l).rect(x + 3, y + 1, 1, h - 1, d); }
      for (let i = 0; i < 17; i++) { const v = 5 + rnd(i, 13) * 17; k.rect(2 + i * 5.9, 204 - v, 4, v, '#5a9440', 0.5).rect(2 + i * 5.9, 204 - v, 4, 1, GREEN, 0.7); }
    });
    // The newest candle is still being drawn.
    const y = 60 + Math.sin(t * 1.3) * 5 + Math.sin(t * 3.1) * 2, e = 94;
    p.glow(e, y, 26, GREEN, 0.75); p.rect(e - 2, y, 5, 73 - y, '#baff86').rect(e - 2, y, 1, 73 - y, '#f4ffe9').rect(e, y - 5, 1, 5, '#dcffbe');
    for (let x = (Math.floor(t * 8) % 5) - 5; x < e; x += 5) p.rect(x, y, 3, 1, GREEN, 0.7); p.star(e, y, 2 + Math.round(breathe(t, 5) * 2), GREEN);
    embers(p, t, 16, 30, ['#baff86', '#7fd84a'], { y0: 20, y1: 150, speed: 0.1, a: 0.7 });
  },
  blueprint: ({ p, t, keep }) => {
    const ink2 = '#d5ecff';
    keep('bg', (k) => {
      k.sky([0, '#1d5284'], [0.55, '#143a63'], [1, '#0a1c31']);
      for (let i = 0; i <= 20; i++) k.rect(i * 5, 0, 1, H, '#bfe0ff', i % 5 ? 0.06 : 0.16); for (let i = 0; i <= 42; i++) k.rect(0, i * 5, W, 1, '#bfe0ff', i % 5 ? 0.06 : 0.16);
      for (const r of [43, 40, 16]) k.ring(50, 75, r, 1, ink2, 0.5); for (let i = 0; i < 48; i++) { const a = (i / 48) * TAU, r = i % 4 ? 38 : 35; k.line(50 + Math.cos(a) * r, 75 + Math.sin(a) * r, 50 + Math.cos(a) * 40, 75 + Math.sin(a) * 40, ink2, 1, 0.45); }
      for (let i = 0; i < 100; i += 5) k.rect(i, 75, 3, 1, ink2, 0.5).rect(50, 18 + i * 1.3, 1, 3, ink2, 0.5);
      nullMark(k, 50, 75, 27, '#bfe0ff', 0.12);
      k.rect(22, 131, 56, 1, ink2, 0.8).rect(22, 128, 1, 7, ink2, 0.8).rect(78, 128, 1, 7, ink2, 0.8).rect(7, 47, 1, 57, ink2, 0.8).rect(4, 47, 7, 1, ink2, 0.8).rect(4, 103, 7, 1, ink2, 0.8);
      for (const [x, y, d] of [[24, 131, 1], [76, 131, -1]] as const) k.dot(x, y - 1, ink2).dot(x, y + 1, ink2).dot(x + d, y - 2, ink2).dot(x + d, y + 2, ink2);
      digits(k, 45, 123, '210', ink2); digits(k, 12, 71, '64', ink2);
      k.box(7, 159, 86, 43, ink2, 1, 0.7).rect(7, 173, 86, 1, ink2, 0.7).rect(59, 173, 1, 28, ink2, 0.7).rect(59, 187, 34, 1, ink2, 0.7); nullMark(k, 14, 166, 4, ink2, 0.9);
      for (let i = 0; i < 5; i++) k.rect(11, 178 + i * 5, 20 + rnd(i, 1) * 24, 1, ink2, 0.4); digits(k, 64, 178, '068', ink2); digits(k, 64, 192, '1', ink2);
    });
    // A pen goes over the mark again and again.
    const run: Pt[][] = [-0.5, 0.5].map((d) => [[50 + (d - 0.5) * 27, 102], [50 + (d + 0.12) * 27, 48], [50 + (d + 0.5) * 27, 48], [50 + (d - 0.12) * 27, 102], [50 + (d - 0.5) * 27, 102]]), len = run.map((r) => r.slice(1).reduce((a, q, i) => a + Math.hypot(q[0] - r[i][0], q[1] - r[i][1]), 0));
    let left = clamp(frac(t / 9 + 0.42) * 1.5) * (len[0] + len[1]), pen: Pt | null = null;
    for (const r of run) { for (let i = 1; i < r.length && left > 0; i++) { const [a, b] = [r[i - 1], r[i]], l = Math.hypot(b[0] - a[0], b[1] - a[1]), k = Math.min(1, left / l), to: Pt = [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k]; p.line(a[0], a[1], to[0], to[1], '#ffffff', 2); left -= l; pen = k < 1 ? to : pen; } }
    if (pen) { p.glow(pen[0], pen[1], 12, '#9fd0ff', 0.9); p.poly([[pen[0], pen[1]], [pen[0] + 3, pen[1] - 7], [pen[0] + 14, pen[1] - 22], [pen[0] + 18, pen[1] - 19], [pen[0] + 7, pen[1] - 4]], '#edca77'); p.poly([[pen[0], pen[1]], [pen[0] + 3, pen[1] - 7], [pen[0] + 7, pen[1] - 4]], '#f0dcc0'); p.dot(pen[0], pen[1], '#1b2a3a'); }
    const a = t * 0.5; p.line(50, 75, 50 + Math.cos(a) * 39, 75 + Math.sin(a) * 39, '#bfe0ff', 1, 0.6); p.rect(48 + Math.cos(a) * 41.5, 73 + Math.sin(a) * 41.5, 4, 4, ink2);
  },
  dunes: ({ p, t, keep }) => {
    const f = (i: number, x: number) => [126, 147, 172][i] + Math.sin(x * 0.036 * [1, 1.7, 1.2][i] + [2, 3.4, 2.4][i]) * 11 + Math.sin(x * 0.08 + i * 4) * 3;
    keep('bg', (k) => {
      k.sky([0, '#0e1436'], [0.3, '#35316a'], [0.5, '#8a5a7c'], [0.62, '#e09a70'], [1, '#e09a70']); stars(k, 80, 20, 92); moon(k, 70, 58, 12, ramp(6, '#b98a78', '#eac9a4', '#fff4de'), '#ffdcb4', 0.45);
      for (let x = 0; x < W; x++) { const y = 118 + Math.round(ridge(x, 7, 2) * 0.4); k.rect(x, y, 1, 14, '#a5677a'); }
      const lit = [['#eab083', '#d08c68', '#b06f5a', '#8a5150', '#6b3d48'], ['#c4785f', '#9f5a52', '#7e4349', '#5f3040', '#472338'], ['#8a4a4c', '#6b3743', '#4e2838', '#36192c', '#241022']];
      for (let i = 0; i < 3; i++) for (let x = 0; x < W; x++) { const y0 = Math.round(f(i, x)), s = f(i, x + 1.5) - f(i, x - 1.5); for (let y = y0; y < H; y++) { const rip = Math.sin((y - y0) * 1.05 + Math.sin(x * 0.2 + i) * 1.4 + x * 0.05) > 0.45 ? 1 : 0, q = (y - y0) / 14 + clamp(s * 1.1 + 0.55) * 1.7 + rip * 0.8 + (((x * 5 + y * 3) % 4) / 4 - 0.4); k.dot(x, y, lit[i][Math.max(0, Math.min(4, Math.floor(q)))]); } k.dot(x, y0, s > 0 ? lit[i][1] : '#ffdcae'); }
      // A small camp on the middle dune.
      const cy = Math.round(f(1, 22)); k.poly([[10, cy + 2], [20, cy - 11], [31, cy + 2]], '#5b2c3c').poly([[20, cy - 11], [31, cy + 2], [24, cy + 2]], '#3a1a2c').poly([[17, cy + 2], [20, cy - 6], [23, cy + 2]], '#ffce7a').rect(20, cy - 13, 1, 3, '#2a1020');
      // Three camels on the far crest.
      [58, 70, 82].forEach((x) => k.spr(x, Math.round(f(0, x + 4)) - 7, ['_____xx_', '_xx_xx__', 'xxxxxx__', 'xxxxx___', 'x_x_x___', 'x_x_x___'], { x: '#4a2438' }));
    });
    twinkle(p, t, 9, 24, 60); const cy = f(1, 36), fl = Math.floor(t * 8) % 3; p.glow(36, cy - 2, 22, '#ff9a4a', 0.6 + rnd(Math.floor(t * 8), 3) * 0.2); p.spr(34, cy - 5, [['__y__', '_yy__', '_yoo_', 'ooyoo', '_ooo_'], ['_y___', '_yo__', 'oyyo_', 'ooyoo', '_ooo_'], ['___y_', '__yo_', '_oyyo', 'ooyyo', '_ooo_']][fl], { y: '#fff0a8', o: '#ff8a3c' });
    // Wind lifts sand off the crests.
    for (let i = 0; i < 54; i++) { const l = i % 3, k = frac(rnd(i, 26) + t * (0.12 + rnd(i, 27) * 0.14)), x = k * 120 - 10; p.rect(x, f(l, x) - 1 - rnd(i, 28) * 7 * Math.sin(k * Math.PI), 1 + (i % 3), 1, '#ffd9ae', 0.55 * Math.sin(k * Math.PI)); }
  },
  contour: ({ p, t, keep }) => {
    keep('bg', (k) => {
      const tone = ramp(15, '#0a130e', '#12241a', '#1e3d28', '#336038', '#5c8f49', '#9fc36a'), line = ramp(15, '#24452e', '#4f8a4a', '#a9ec74', '#eaffd2');
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const v = heights(x, y), l = Math.max(0, Math.min(14, Math.floor(v / 0.088))), n = Math.floor(heights(x + 1, y) / 0.088), m = Math.floor(heights(x, y + 1) / 0.088), slope = heights(x + 1, y + 1) - heights(x - 1, y - 1); if (n !== Math.floor(v / 0.088) || m !== Math.floor(v / 0.088)) k.dot(x, y, line[l]); else k.dot(x, y, tone[Math.max(0, Math.min(14, l + (slope > 0.012 ? 1 : slope < -0.012 ? -1 : 0)))]); }
      for (let i = 1; i < 5; i++) k.rect(i * 20, 0, 1, H, '#d6ffba', 0.09); for (let i = 1; i < 11; i++) k.rect(0, i * 20, W, 1, '#d6ffba', 0.09);
      for (let i = 0; i < 26; i++) { const x = 60 + rnd(i, 61) * 36, y = 128 + rnd(i, 62) * 44; k.spr(x, y, ['_g_', 'ggg', '_d_'], { g: '#2f6b3c', d: '#173a22' }); }
      const lake: Pt = [80, 184]; k.ell(lake[0], lake[1], 15, 8, '#1f4e5c').ell(lake[0] - 1, lake[1] - 1, 13, 6, '#2f7384'); digits(k, 74, 94, '840', '#dcffbe'); digits(k, 26, 158, '520', '#dcffbe'); k.ring(12, 14, 8, 1, GOLD, 0.9).poly([[12, 7], [14, 14], [12, 13], [10, 14]], '#ff8a8f').poly([[12, 21], [14, 14], [12, 15], [10, 14]], '#e8efe9');
    });
    const way: Pt[] = [[18, 196], [15, 170], [26, 146], [42, 125], [46, 102], [59, 84], [63, 69]]; let step = 0; const walk = frac(t / 8 + 0.6);
    for (let i = 1; i < way.length; i++) for (let j = 0; j < 14; j++) { const u = (i - 1 + j / 14) / 6, x = way[i - 1][0] + (way[i][0] - way[i - 1][0]) * (j / 14), y = way[i - 1][1] + (way[i][1] - way[i - 1][1]) * (j / 14); if (step++ % 3 < 2) p.dot(x, y, u < walk ? '#fff3c0' : GOLD, u < walk ? 1 : 0.65); if (Math.abs(u - walk) < 0.012) { p.glow(x, y, 9, GOLD, 0.9); p.disc(x, y, 2, '#fff3c0'); } }
    const b = breathe(t, 3); p.ring(63, 69, 4 + b * 5, 1, '#ff8a8f', 1 - b * 0.7); for (let i = -3; i <= 3; i++) p.dot(63 + i, 69 + i, '#ff6f78').dot(63 + i, 69 - i, '#ff6f78').dot(64 + i, 69 + i, '#ff6f78').dot(64 + i, 69 - i, '#ff6f78');
    // Cloud shadows pass over the land.
    for (let i = 0; i < 3; i++) { const x = frac(rnd(i, 66) + t * 0.025) * 170 - 35, y = 30 + i * 62; for (let j = 0; j < 4; j++) p.ell(x + j * 9, y + (j % 2) * 4, 11, 6, '#040806', 0.16); }
  },
  monolith: ({ p, t, keep }) => {
    keep('bg', (k) => {
      k.sky([0, '#08120f'], [0.4, '#1b4335'], [0.6, '#79b47a'], [1, '#79b47a']); stars(k, 60, 30, 90); k.glow(50, 128, 70, '#d5ffb4', 0.6);
      hill(k, 124, 4, ['#3a6650', '#335a47', '#2a4a3b'], 0.6, 2, '#5d9472'); hill(k, 132, 5, ['#234638', '#1d3a2f', '#162d25'], 0.55, 2, '#3a6650');
      ground(k, () => 144, ['#1c3529', '#14271f', '#0e1b16', '#08110e'], '#4d7a5e', 11);
      for (let i = 0; i < 46; i++) { const y = 148 + rnd(i, 31) ** 1.3 * 60; k.rect(rnd(i, 33) * W, y, 3 + rnd(i, 34) * 13, 1, '#8fc49a', 0.12 + rnd(i, 32) * 0.12); }
      k.poly([[33, 146], [70, 144], [90, H], [14, H]], '#030605', 0.72);
      k.poly([[33, 147], [33, 31], [62, 24], [62, 149]], (x, y) => ['#060a09', '#0b1210', '#111a17', '#18241f'][Math.min(3, Math.floor(((62 - x) / 29) * 2 + ((x * 3 + y * 7) % 11 === 0 ? 1.4 : 0) + (y < 60 ? 0.6 : 0)))]);
      k.poly([[62, 24], [70, 30], [70, 145], [62, 149]], (x, y) => ((x + y) % 7 === 0 ? '#3d5e4a' : y < 80 ? '#33503f' : '#22372c'));
      k.line(33, 147, 33, 31, '#a8e88a').line(33, 31, 62, 24, '#e0ffc8').line(62, 24, 70, 30, '#8ac47a').rect(62, 25, 1, 123, '#5d8a66');
      for (let i = 0; i < 7; i++) { const y = 98 + i * 6; for (let j = 0; j < 5; j++) if (rnd(i * 5 + j, 36) > 0.35) k.rect(37 + j * 5, y - j * 0.4, 1 + Math.floor(rnd(i * 5 + j, 37) * 3), 2, '#223a2d'); }
      for (const [x, y, s] of [[24, 152, 4], [78, 153, 5], [86, 150, 3], [15, 158, 5]]) k.poly([[x - s, y + 3], [x - s * 0.4, y - s], [x + s * 0.6, y - s * 0.8], [x + s, y + 3]], '#0c1713').line(x - s * 0.4, y - s, x + s * 0.6, y - s * 0.8, '#7fb487');
    });
    const b = breathe(t, 1.6); p.glow(48, 75, 24 + b * 10, GREEN, 0.35 + b * 0.4); nullMark(p, 48, 75, 10, b > 0.5 ? '#f0ffe0' : '#c8ff9c');
    // The old writing lights up line by line.
    const row = Math.floor(t * 3) % 12; if (row < 7) for (let j = 0; j < 5; j++) if (rnd(row * 5 + j, 36) > 0.35) p.rect(37 + j * 5, 98 + row * 6 - j * 0.4, 1 + Math.floor(rnd(row * 5 + j, 37) * 3), 2, GREEN);
    for (let i = 0; i < 5; i++) { const x = frac(rnd(i, 38) + t * 0.02 * (i % 2 ? 1 : -1)) * 160 - 30; for (let j = 0; j < 3; j++) p.rect(x + j * 7 - i, 140 + i * 4 + j, 30 - j * 5, 1, '#c8ecc8', 0.2); }
    embers(p, t, 14, 39, [GREEN, '#e0ffc8'], { x0: 28, x1: 76, y0: 20, y1: 150, speed: 0.07 }); twinkle(p, t, 6, 35, 60);
  },
  skyline: ({ p, t, keep }) => {
    const lamps: Array<[number, number, string, number]> = [], beacons: Pt[] = [];
    const row = (k: Px | null, base: number, hMin: number, hVar: number, c: [string, string, string], salt: number, lit: number, win: string) => {
      let x = -3; for (let i = 0; x < W; i++) {
        const w = 8 + Math.floor(rnd(i, salt) * 9), h = Math.round(hMin + rnd(i, salt + 1) * hVar), y = base - h;
        k?.rect(x, y, w, H - y, c[1]).rect(x, y, 1, H - y, c[2]).rect(x + w - 2, y, 2, H - y, c[0]).rect(x, y, w, 1, c[2]);
        if (rnd(i, salt + 2) > 0.6) { k?.rect(x + (w >> 1), y - 9, 1, 9, c[1]).rect(x + (w >> 1) - 1, y - 5, 3, 1, c[1]); beacons.push([x + (w >> 1), y - 10]); } else if (rnd(i, salt + 3) > 0.5) k?.rect(x + 2, y - 3, 4, 3, c[0]).rect(x + 2, y - 3, 4, 1, c[2]); else if (rnd(i, salt + 3) > 0.25) k?.poly([[x, y], [x + w / 2, y - 6], [x + w, y]], c[1]);
        for (let yy = y + 3, r = 0; yy < H - 3; yy += 4, r++) for (let xx = x + 2; xx < x + w - 2; xx += 3) { const q = rnd(xx * 7 + yy * 131, salt + 4); if (q < lit) { const col = rnd(xx + yy * 17, 5) > 0.86 ? '#9ad8ff' : win; k?.rect(xx, yy, 2, 2, col).dot(xx, yy + 1, blend(col, c[1], 0.4)); } else if (q < lit + 0.2) k?.rect(xx, yy, 2, 2, c[0]); if (q > 0.985) lamps.push([xx, yy, win, q * 1000]); }
        x += w + 1;
      }
    };
    const all = (k: Px | null) => { row(k, 165, 34, 74, ['#292750', '#322f62', '#454283'], 41, 0.16, '#c79a72'); row(k, 181, 30, 68, ['#15163a', '#1d1f49', '#343872'], 51, 0.26, '#e8b878'); row(k, 212, 22, 56, ['#080919', '#0e1026', '#23284d'], 61, 0.3, '#ffdc98'); };
    keep('bg', (k) => { k.sky([0, '#070b20'], [0.36, '#1d2658'], [0.58, '#73427e'], [0.74, '#e0805e'], [1, '#e0805e']); stars(k, 70, 40, 88); moon(k, 22, 30, 7, ramp(5, '#8a90b8', '#d8dcf4', '#ffffff'), '#aab8ff', 0.35); all(k); });
    all(null); // the same walk again, only to know where the lamps are
    for (const [x, y, c, q] of lamps) if (Math.sin(t * 0.6 + q * 7) > 0) p.rect(x, y, 2, 2, c).glow(x + 1, y + 1, 5, c, 0.4);
    beacons.forEach(([x, y], i) => { const on = frac(t * 0.6 + i * 0.37) < 0.45; p.dot(x, y, on ? '#ff8080' : '#6b2a3a'); if (on) p.glow(x, y, 6, '#ff5a5a', 0.8); });
    const hx = frac(t * 0.035 + 0.35) * 150 - 25, hy = 56 + Math.sin(t * 0.9) * 2; p.spr(hx, hy, [Math.floor(t * 12) % 2 ? 'ddddddd___' : '__ddddd___', '___d______', '_ddwd___d_', 'dddddddddd', '_dddd_____'], { d: '#0a0c1e', w: '#9ad8ff' }, { flip: true }); p.beam([[hx + 7, hy + 5], [hx + 20, hy + 60], [hx - 4, hy + 60]], hx + 7, hy + 5, 70, '#dcecff', 0.35); p.dot(hx + 4, hy + 5, Math.floor(t * 2) % 2 ? '#ff6b6b' : '#5a1f2a');
    p.rect(0, 203, W, 7, '#05060f').rect(0, 203, W, 1, '#2a3060'); for (let i = 0; i < 6; i++) { const d = i % 2 ? 1 : -1, x = frac(rnd(i, 71) + t * d * (0.1 + rnd(i, 72) * 0.06)) * 124 - 12, y = d > 0 ? 207 : 205; p.rect(x, y, 4, 1, d > 0 ? '#fff0c0' : '#ff5a5a').rect(x - d * 6, y, 6, 1, d > 0 ? '#fff0c0' : '#ff5a5a', 0.3); }
  },
  marble: ({ p, t, keep }) => {
    keep('bg', (k) => {
      const tone = ramp(8, '#080a09', '#121614', '#1e2421', '#303834', '#49544e');
      field(k, tone, (x, y) => 0.28 + 0.2 * Math.sin(x * 0.07 + Math.sin(y * 0.05) * 3 + 1) + 0.16 * Math.sin(y * 0.09 - x * 0.04 + Math.sin(x * 0.11) * 2) + (rnd(x + y * W, 5) - 0.5) * 0.08);
      for (let i = 0; i < 9; i++) { const pts: Pt[] = []; let x = rnd(i, 8) * W, y = -4, a = 1.2; for (let j = 0; j < 40; j++) { pts.push([x, y]); a += (rnd(j, 90 + i) - 0.5) * 0.9 + (1.2 - a) * 0.1; x += Math.cos(a) * 5; y += Math.sin(a) * 5; } k.path(pts, '#8d9a93', 1, 0.16); }
      for (const v of VEINS) k.path(v.map(([x, y]) => [x + 1, y + 1] as Pt), '#030403', 1, 0.8); VEINS.forEach((v) => v.forEach(([x, y], i) => { if (i) k.line(v[i - 1][0], v[i - 1][1], x, y, GOLDS[4 + Math.floor(rnd(i, 33) * 4)], v.length > 50 && i < v.length * 0.7 ? 2 : 1); }));
      k.poly([[0, 0], [44, 0], [0, 92]], '#ffffff', 0.05).poly([[56, 0], [64, 0], [0, 134], [0, 117]], '#ffffff', 0.05);
    });
    VEINS.forEach((v, n) => { if (v.length < 12) return; const at = frac(t * 0.11 + n * 0.29) * (v.length + 14); for (let i = 0; i < 9; i++) { const j = Math.floor(at - i); if (j > 0 && j < v.length) p.line(v[j - 1][0], v[j - 1][1], v[j][0], v[j][1], i < 2 ? '#ffffff' : '#fff0b0', 1, 1 - i / 9); } const h = v[Math.floor(at)]; if (h) p.glow(h[0], h[1], 11, GOLD, 0.7); });
    twinkle(p, t, 7, 180, H, GOLD);
  },
  pines: ({ p, t, keep }) => {
    keep('bg', (k) => {
      k.sky([0, '#17393a'], [0.3, '#4f8a80'], [0.47, '#d6e2b8'], [0.56, '#d6e2b8'], [1, '#07100d']); k.glow(29, 90, 54, '#fff3cf', 0.6); k.ball(29, 90, 9, ['#ffe9b0', '#fff6d6', '#ffffff']);
      hill(k, 92, 14, ['#96b8a4'], 1.3, 1.4); hill(k, 100, 17, ['#83a898'], 1, 1);
      [['#6d9a88', '#7dab96', '#93bda4'], ['#46735f', '#558470', '#6d9c82'], ['#285040', '#346250', '#4a7c62'], ['#14332a', '#1c4335', '#2c5c46'], ['#081812', '#0d241b', '#183a2a']].forEach((c, i) => { const y = 106 + i * 23, s = 14 + i * 9; hill(k, y, 9 + i, [c[0]], 0.8); const n = 20 - i * 3; for (let j = 0; j < n; j++) { const x = (j + rnd(j, 60 + i) * 0.8) * (W / n); pine(k, x, y + ridge(x, 9 + i) * 0.8 + 2, s * (0.65 + rnd(j, 70 + i) * 0.6), c[0], c[1], c[2]); } });
    });
    // Fog slides through the valleys, and a flock crosses the light.
    for (let i = 0; i < 4; i++) for (let j = 0; j < 7; j++) { const w = 26 + rnd(j, 80 + i) * 26, x = frac(rnd(j, 84 + i) + t * 0.012 * (i % 2 ? 1 : -1) * (1 + i * 0.3)) * (W + 60) - 50; p.rect(x, 112 + i * 22 + j * 1.6, w, 1, '#e4f0dc', 0.34 - i * 0.06); }
    for (let i = 0; i < 5; i++) { const x = frac(t * 0.028 + 0.55 + i * 0.05) * 140 - 20, y = 46 + (i % 3) * 5 + i * 2 + Math.sin(t + i) * 2, f = Math.floor(t * 5 + i) % 4; p.spr(x, y, [['x___x', '_xxx_'], ['_____', 'xxxxx'], ['__x__', 'xx_xx'], ['_____', 'xxxxx']][f], { x: '#16332c' }); }
    embers(p, t, 12, 88, ['#fff3cf'], { y0: 60, y1: 190, speed: 0.05, a: 0.5 });
  },
  tape: ({ p, t, keep }) => {
    keep('bg', (k) => { k.sky([0, '#12301d'], [0.5, '#0b1a11'], [1, '#050806']); k.glow(50, 60, 80, '#4f9a35', 0.4); for (let i = 0; i < 27; i++) k.rect(0, i * 8, W, 1, GREEN, 0.05); });
    for (let l = 0; l < 3; l++) {
      const n = [13, 8, 5][l], wide = W / n, bw = [2, 4, 7][l], cell = [40, 54, 70][l], up3 = [['#1f3d23', '#2b5530', '#2b5530'], ['#3f7a34', '#5aa445', '#86d060'], ['#5f9a3d', '#a4ec70', '#e8ffd2']][l], dn3 = [['#331c22', '#46272e', '#46272e'], ['#6b333c', '#8f4850', '#b9666f'], ['#7a3a44', '#c86a74', '#ffb4ba']][l];
      for (let i = 0; i < n; i++) { if (l === 2 && i % 2) continue; const off = t * [6, 13, 22][l] * (0.7 + rnd(i, l + 5) * 0.6) + rnd(i, l + 6) * 700, x = Math.round((i + 0.5) * wide + (rnd(i, l + 7) - 0.5) * wide * 0.3);
        for (let j = 0; j <= Math.ceil(H / cell) + 1; j++) { const yy = Math.round((j - 1 + frac(off / cell)) * cell), id = 900 + Math.floor(off / cell) - j, up = rnd(id * 7 + i, l + 8) > 0.28, h = Math.round(cell * (0.22 + rnd(id * 3 + i, 9) * 0.38)), c = up ? up3 : dn3; if (yy > H || yy + h < -8) continue; if (l === 2 && up) p.glow(x, yy + h / 2, 17, GREEN, 0.3); p.rect(x, yy - 6, l ? 1 : 1, h + 12, c[0]).rect(x - (bw >> 1), yy, bw, h, c[1]); if (l) p.rect(x - (bw >> 1), yy, 1, h, c[2]).rect(x - (bw >> 1), yy, bw, 1, c[2]).rect(x - (bw >> 1) + bw - 1, yy + 1, 1, h - 1, c[0]); if (l === 2) p.rect(x - 1, yy + 2, 1, h - 5, c[2], 0.5); } }
    }
    const ly = 62 + Math.round(Math.sin(t * 0.8) * 8); p.rect(0, ly, W, 1, '#e8ffd2', 0.5); p.rect(70, ly - 4, 30, 9, GREEN).dot(69, ly, GREEN); digits(p, 74, ly - 2, String(68000 + Math.floor((Math.sin(t * 0.8) + 1) * 420)), '#0b1a11');
  },
  nightrain: ({ p, t, keep }) => {
    keep('bg', (k) => {
      k.sky([0, '#080f20'], [0.5, '#1a2a4a'], [0.8, '#0f182c'], [1, '#070b14']);
      for (let i = 0; i < 9; i++) { const x = i * 12 - 4, h = 40 + rnd(i, 21) * 50; k.rect(x, 160 - h, 11, h + 10, '#121e38').rect(x, 160 - h, 11, 1, '#1f3054'); }
      for (let i = 0; i < 36; i++) { const y = 46 + rnd(i, 1) ** 0.7 * 118, r = 3 + rnd(i, 2) * 8, c = ['#ffb45e', '#ff6f7d', '#7fd4ff', '#ffe2a6', '#8dff9e', '#c08bff'][i % 6], x = rnd(i, 3) * W; k.disc(x, y, r, c, 0.2 + rnd(i, 4) * 0.25).ring(x, y, r, 1, c, 0.65); if (r > 5) k.rect(x - r * 0.4, y - r * 0.55, r * 0.5, 1, '#ffffff', 0.35); for (let j = 0; j < 4; j++) k.rect(x - r * (0.8 - j * 0.15), 178 + (170 - y) * 0.14 + j * 3, r * (1.6 - j * 0.3), 1, c, 0.35 - j * 0.07); }
      k.rect(0, 170, W, 1, '#38507c', 0.6);
    });
    // Slow traffic behind the glass.
    for (let i = 0; i < 4; i++) { const d = i % 2 ? 1 : -1, x = frac(rnd(i, 16) + t * 0.05 * d) * 150 - 25; for (const o of [0, 9]) p.disc(x + o, 163 + i, 3, d > 0 ? '#ffe9b8' : '#ff4a55', 0.6).glow(x + o, 163 + i, 9, d > 0 ? '#ffe9b8' : '#ff4a55', 0.5); }
    for (let i = 0; i < 46; i++) { const k = frac(rnd(i, 6) + t * (0.9 + rnd(i, 7) * 0.6)), x = rnd(i, 8) * 115 - 5 - k * 7, y = k * 235 - 15; p.line(x, y, x - 1, y + 7, '#c0dcff', 1, 0.24); }
    for (let i = 0; i < 90; i++) { const x = Math.floor(rnd(i, 9) * W), y = Math.floor(rnd(i, 10) * H); p.dot(x, y, '#eaf5ff', 0.8).dot(x + 1, y + 1, '#050a14', 0.5); if (i % 4 === 0) p.rect(x, y, 2, 2, '#a8c8e8', 0.5).dot(x, y, '#ffffff').rect(x, y + 2, 2, 1, '#050a14', 0.6); }
    for (let i = 0; i < 12; i++) { const q = t * (0.04 + rnd(i, 12) * 0.05) + rnd(i, 13), k = frac(q), id = Math.floor(q) * 31 + i, y = (k + Math.sin(k * 21 + i) * 0.014) * 240 - 10, x = Math.round(rnd(id, 14) * W + Math.sin(k * 13 + i) * 1.4); for (let j = 1; j < 34; j++) p.dot(x + (j > 14 && j % 9 < 2 ? 1 : 0), y - j, '#c8e2ff', 0.3 * (1 - j / 34)); p.spr(x - 1, y - 2, ['_a__', 'wba_', 'wbba', 'abba', '_dd_'], { a: '#8fb4dc', b: '#1a2c4c', w: '#ffffff', d: '#dcefff' }); }
  },
  glass: ({ p, t, keep }) => {
    const cx = 50, cy = 73, rings = [9, 23, 39, 58, 84, 118, 170], cols = [['#e8ffd0', '#7fd052', '#2f6b2a'], ['#fff0b8', '#e0a83c', '#7a4f14'], ['#ecd9ff', '#9a5fe0', '#43207a'], ['#ffd6da', '#e0606e', '#7a2230'], ['#d6f0ff', '#4f9ad8', '#1b4a7a']];
    const cell = (x: number, y: number): [number, number, number] => { const d = Math.hypot(x - cx, (y - cy) / 1.05), j = Math.max(0, rings.findIndex((r) => d < r)), a = frac(Math.atan2(y - cy, x - cx) / TAU + (j % 2 ? 1 / 24 : 0)) * 12; return [j, Math.floor(a), d]; };
    if (!panes) { panes = new Uint8Array(W * H); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const [j, i] = cell(x, y); panes[y * W + x] = j * 12 + i; } }
    keep('bg', (k) => { for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const [j, i, d] = cell(x, y), n = cell(x + 1, y), m = cell(x, y + 1), id = j * 12 + i, c = cols[(i % 2 ? j : j + 2) % 5], edge = n[0] !== j || n[1] !== i || m[0] !== j || m[1] !== i, up = cell(x, y - 1), le = cell(x - 1, y); if (edge) { k.dot(x, y, '#0a0c0b'); continue; } const rim = up[0] !== j || up[1] !== i || le[0] !== j || le[1] !== i, tex = rnd(Math.floor(x / 3) + Math.floor(y / 2) * 50, 7) + rnd(id, 81) * 0.8 - 0.4, q = d / 120 + tex * 0.35; k.dot(x, y, rim ? blend(c[0], c[1], clamp(d / 90)) : q < 0.42 ? blend(c[0], c[1], 0.6) : q < 0.85 ? c[1] : q < 1.15 ? blend(c[1], c[2], 0.5) : c[2]); } });
    // Sunlight wanders from pane to pane.
    for (let n = 0; n < 9; n++) { const q = t * 0.35 + n / 9, k = frac(q), id = Math.floor(rnd(Math.floor(q) * 9 + n, 83) * 60), a = Math.sin(k * Math.PI) * 0.42; if (a < 0.06) continue; for (let i = 0; i < panes.length; i++) if (panes[i] === id) { const v = p.d[i]; if ((v & 255) + ((v >> 8) & 255) + ((v >> 16) & 255) > 60) p.dot(i % W, Math.floor(i / W), '#fff6d0', a, true); } }
    p.glow(cx, cy, 34, '#fffbe6', 0.35 + breathe(t, 1.1) * 0.25); p.disc(cx, cy, 9, '#0c120d').ring(cx, cy, 9, 1, GOLD); nullMark(p, cx, cy, 5, '#fff0b8');
    p.beam([[40, 0], [62, 0], [104 + Math.sin(t * 0.3) * 8, H], [30 + Math.sin(t * 0.3) * 8, H]], 50, 0, 260, '#fff6d0', 0.2); embers(p, t, 16, 85, ['#fff6d0'], { speed: 0.05, x0: 30, x1: 90, a: 0.7 });
  },
  summit: ({ p, t, keep }) => {
    const P: Pt = [48, 40];
    keep('bg', (k) => {
      k.sky([0, '#0b1740'], [0.3, '#33558f'], [0.48, '#f0a078'], [0.56, '#ffdca4'], [1, '#ffdca4']); stars(k, 60, 90, 62); k.glow(80, 114, 60, '#fff0c0', 0.6); k.ball(82, 114, 8, ['#ffd890', '#fff0c0', '#ffffff']);
      hill(k, 122, 21, ['#7d8ab8', '#6d7aa8'], 1.4, 2, '#aab4d8'); hill(k, 134, 24, ['#52638f', '#46557f', '#3a486e'], 1.2, 2, '#7d8ab8');
      const left = (y: number) => P[0] - (y - P[1]) * 0.37 - Math.sin(y * 0.21) * 2.4 - (rnd(y >> 2, 3) - 0.5) * 3, right = (y: number) => P[0] + (y - P[1]) * 0.42 + Math.sin(y * 0.17 + 1) * 2.6 + (rnd(y >> 2, 4) - 0.5) * 3, mid = (y: number) => P[0] + Math.sin(y * 0.13) * 3 + (y - P[1]) * 0.05 + (rnd(y >> 1, 5) - 0.5) * 3;
      for (let y = P[1]; y < H; y++) { const l = Math.round(left(y)), r = Math.round(right(y)), m = mid(y); for (let x = l; x <= r; x++) { const lit = x > m, d = y - P[1], snow = d < 26 + Math.sin(x * 0.9) * 6 + rnd(x, 6) * 7 - Math.abs(x - m) * 0.25, u = (x - m) / (d + 14), rib = Math.sin(u * 46 + Math.sin(y * 0.11) * 1.6 + rnd(Math.floor(y / 7), 11) * 1.8), crack = rib * 0.62 + (rnd(Math.floor(x / 3) + Math.floor((y + x * 0.5) / 4) * W, 8) - 0.5) * 0.9; k.dot(x, y, snow ? (lit ? (crack > 0.3 ? '#ffe6cc' : '#fffaf0') : crack > 0.2 ? '#8fa8d8' : '#b8cdf0') : lit ? (crack > 0.45 ? '#ffd0a0' : crack > 0 ? '#d98e70' : crack > -0.4 ? '#a8665c' : '#7a4a54') : crack > 0.5 ? '#4f6296' : crack > 0 ? '#35446f' : crack > -0.4 ? '#26325a' : '#1a2344'); } k.dot(r, y, y < P[1] + 30 ? '#ffffff' : '#ffc896'); }
            hill(k, 188, 27, ['#141c30', '#0d1322', '#080c16'], 0.8, 2, '#34436a'); for (let i = 0; i < 12; i++) pine(k, i * 9 + rnd(i, 9) * 5, 190 + ridge(i * 9, 27, 2) * 0.8 + 4, 10 + rnd(i, 10) * 10, '#060a12', '#0c1424', '#1c2a48');
    });
    const way: Pt[] = [[12, 194], [30, 174], [23, 158], [37, 139], [33, 121], [43, 103], [41, 85], [46, 64], P]; for (let i = 1; i < way.length; i++) for (let j = 0; j < 8; j++) { const u = (i - 1 + j / 8) / 8; if ((i * 8 + j) % 3 < 2) p.dot(way[i - 1][0] + (way[i][0] - way[i - 1][0]) * (j / 8), way[i - 1][1] + (way[i][1] - way[i - 1][1]) * (j / 8), frac(t * 0.14) > u ? '#f0ffe0' : '#8fd85c'); }
    p.glow(P[0], P[1] - 4, 14, GREEN, 0.5 + breathe(t, 2) * 0.3); p.rect(P[0], P[1] - 15, 1, 16, '#e8efe9'); for (let x = 0; x < 11; x++) { const o = Math.round(Math.sin(t * 6 - x * 0.7) * (x / 6)); p.rect(P[0] + 1 + x, P[1] - 15 + o, 1, 6, x % 11 > 8 ? '#6fb83c' : Math.cos(t * 6 - x * 0.7) > 0 ? '#d8ffb8' : '#96e05c'); }
    for (let i = 0; i < 12; i++) { const k = frac(rnd(i, 95) + t * 0.5); p.dot(P[0] + 2 + k * 26, P[1] + 2 + rnd(i, 96) * 8 - k * 4, '#ffffff', (1 - k) * 0.7); }
    for (let i = 0; i < 6; i++) { const x = frac(rnd(i, 92) + t * (0.012 + i * 0.003)) * 180 - 50, y = 136 + i * 8; for (let j = 0; j < 4; j++) p.rect(x + j * 4 + rnd(j, i) * 6, y + j, 38 - j * 6, 1, '#f0e8f0', 0.42); }
  },
  vaultdoor: ({ p, t, keep }) => {
    const x = 50, y = 75, turn = Math.sin(t * 0.5) * 0.9;
    keep('bg', (k) => {
      bricks(k, 0, H, 34, 36, ['#1a211e', '#1f2723', '#252e2a'], '#8a9a92', '#070a09', 4); for (let i = 0; i < 6; i++) for (const bx of [3, 93]) bolt(k, bx, i * 36 + 14);
      k.disc(x + 3, y + 5, 50, '#000000', 0.5); k.ball(x, y, 48, STEELS.slice(1)); k.ring(x, y, 48, 1, '#d8e4de', 0.6); k.disc(x, y, 43, '#0c110f'); k.ball(x, y, 41, STEELS.slice(1, 7));
      for (let i = 0; i < 60; i++) { const a = (i / 60) * TAU, r = i % 5 ? 33 : 35; k.line(x + Math.cos(a) * 31, y + Math.sin(a) * 31, x + Math.cos(a) * r, y + Math.sin(a) * r, i % 5 ? '#141a17' : '#edca77'); }
      k.disc(x, y, 29, '#090d0b').ball(x, y, 28, STEELS.slice(0, 5));
      for (let i = 0; i < 8; i++) { const a = (i / 8) * TAU + 0.2, c = Math.cos(a), s = Math.sin(a), q = (r: number, o: number): Pt => [x + c * r - s * o, y + s * r + c * o]; k.poly([q(36, -4), q(50, -4), q(50, 4), q(36, 4)], '#1c1407').poly([q(36, -3), q(49, -3), q(49, 3), q(36, 3)], (u, v) => { const o = -(u - x) * s + (v - y) * c; return GOLDS[Math.max(2, Math.min(8, Math.round(5 - o * (c - s) * 1.1)))]; }); }
      k.rect(15, 137, 70, 37, '#0a0e0c').grad(16, 138, 68, 35, [[0, '#66756d'], [0.5, '#434f49'], [1, '#27302c']], 6).rect(16, 138, 68, 1, '#a9b8b0').rect(16, 138, 1, 35, '#8a9992'); for (const [bx, by] of [[18, 140], [79, 140], [18, 168], [79, 168]]) bolt(k, bx, by); nullMark(k, 51, 157, 9, '#0c110f'); nullMark(k, 50, 156, 9, (u, v) => GOLDS[Math.min(8, 4 + Math.floor((u + v) % 9 < 4 ? 3 : 1))]);
      k.rect(0, 186, W, 9, '#d8a83c'); for (let i = -1; i < 12; i++) k.poly([[i * 10, 195], [i * 10 + 7, 186], [i * 10 + 12, 186], [i * 10 + 5, 195]], '#15120a'); k.rect(0, 185, W, 1, '#f7dc92').rect(0, 195, W, 2, '#060807');
    });
    for (let i = 0; i < 5; i++) { const a = (i / 5) * TAU + turn, c = Math.cos(a), s = Math.sin(a); p.line(x, y, x + c * 22, y + s * 22, '#1b221f', 5).line(x, y, x + c * 22, y + s * 22, '#93a29a', 3).line(x - 1, y - 1, x + c * 22 - 1, y + s * 22 - 1, '#e4ece8'); p.ball(x + c * 24, y + s * 24, 4, GOLDS.slice(2)); }
    p.ball(x, y, 9, GOLDS.slice(2)).ring(x, y, 9, 1, '#3a2608'); nullMark(p, x, y, 4, '#2a1a06');
    // A lamp shows the lock is live, and light slides over the steel.
    const on = frac(t * 0.8) < 0.5; for (const lx of [27, 72]) { p.rect(lx - 1, 178, 4, 4, '#0a0e0c').rect(lx, 179, 2, 2, on ? GREEN : '#2f5a24'); if (on) p.glow(lx + 1, 180, 9, GREEN, 0.7); } sweep(p, t, 6, 0.3, metal, 0.45, 8, '#ffffff');
  },
  tide: ({ p, t, keep }) => {
    keep('bg', (k) => { k.sky([0, '#060c26'], [0.34, '#183a6c'], [0.53, '#6a9cc4'], [0.54, '#6a9cc4'], [1, '#040914']); stars(k, 90, 120, 104); moon(k, 50, 54, 16, ramp(6, '#7f98c4', '#cfdcf4', '#ffffff'), '#cfe2ff', 0.55); for (let x = 0; x < W; x++) { const h = Math.max(0, 7 - Math.abs(x - 14) * 0.5 + Math.sin(x) * 0.8), r = Math.max(0, 9 - Math.abs(x - 88) * 0.6 + Math.sin(x * 0.8)); k.rect(x, 115 - h, 1, h, '#1b3558').rect(x, 115 - r, 1, r, '#1b3558'); } k.rect(86, 97, 1, 10, '#1b3558'); });
    twinkle(p, t, 12, 130, 95); const lamp = frac(t * 0.25) < 0.4; p.dot(86, 97, lamp ? '#fff0b0' : '#6b6a50'); if (lamp) p.glow(86, 97, 8, '#fff0b0', 0.9);
    field(p, ramp(9, '#040a18', '#0a1c36', '#143a62', '#2a6594', '#6aa6d0', '#e6f4ff'), (x, y) => { const d = (y - 114) / 96, z = 1 / (d + 0.12), u = (x - 50) * z * 0.16, wave = Math.sin(d * 58 - t * 1.4 + Math.sin(u * 1.3 + t * 0.5) * 1.8 + u * 0.5), path = Math.max(0, 1 - Math.abs(x - 50 + Math.sin(y * 0.7 + t * 2) * 3) / (7 + d * 24)); return 0.42 - d * 0.36 + (wave > 0.82 ? 0.24 : wave * 0.08) + (wave > 0.1 ? path * 0.62 : path * 0.12); }, 114);
    // A small boat rides the swell.
    const bx = 22 + Math.sin(t * 0.13) * 8, by = 140 + Math.sin(t * 1.2) * 1.4; p.spr(bx, by - 14, ['____w____', '____ww___', '___wwww__', '___wwww__', '__wwwwww_', '__ddwwww_', '_ddddwwww', '____m____', 'bbbbmbbbb', '_bbbbbbb_', '__bbbbb__'], { w: '#dfe9f8', d: '#93a8cc', m: '#2a1c14', b: '#1a0f0c' }); p.glow(bx + 4, by - 5, 7, '#ffcf80', 0.8); for (let i = 0; i < 4; i++) p.rect(bx + 1 + (i % 2), by - 2 + i * 2, 7 - i, 1, '#ffcf80', 0.4 - i * 0.08);
  },
  forge: ({ p, t, keep }) => {
    const hx = 50, beat = frac(t / 1.6), hit = beat < 0.5 ? Math.max(0, 1 - beat * 6) : 0;
    keep('bg', (k) => {
      bricks(k, 0, 186, 16, 9, ['#160a07', '#24100b', '#3a1a10', '#5a2a16', '#7f3e1c', '#a8561f'], '#ffb060', '#0a0504', 6, (x, y) => clamp(1.02 - Math.hypot((x - 50) / 70, (y - 172) / 130)) * 0.95);
      // Tools on the wall and the mouth of the fire.
      k.rect(4, 30, 92, 3, '#2a140c').rect(4, 30, 92, 1, '#6b3a1e'); for (const [x, l] of [[12, 22], [22, 18], [78, 20], [88, 24]]) k.rect(x, 33, 1, l, '#1b0d08').rect(x + 1, 33, 1, l, '#7a4424').rect(x - 2, 33 + l, 6, 5, '#3f3a38').rect(x - 2, 33 + l, 6, 1, '#8a7a70');
      k.ell(50, 160, 47, 46, '#0a0403').rect(3, 160, 94, 26, '#0a0403'); for (let i = 0; i < 13; i++) { const a = Math.PI + (i / 12) * Math.PI; k.rect(50 + Math.cos(a) * 46 - 3, 160 + Math.sin(a) * 45 - 3, 7, 6, i % 2 ? '#7a4a30' : '#8f5a38').rect(50 + Math.cos(a) * 46 - 3, 160 + Math.sin(a) * 45 - 3, 7, 1, '#d08a54'); }
      k.rect(0, 186, W, 24, '#0c0605'); for (let i = 0; i < 9; i++) k.rect(i * 12, 187, 11, 8, '#1d0f0a').rect(i * 12 - 5, 196, 11, 8, '#170c08').rect(i * 12, 187, 11, 1, '#6b3a1e');
    });
    for (let x = 9; x < 91; x++) { const e = Math.sqrt(Math.max(0, 1 - ((x - 50) / 42) ** 2)), h = e * (20 + 16 * Math.sin(x * 0.3 + t * 4) * Math.sin(x * 0.13 - t * 2.3) + 10 * rnd(x + Math.floor(t * 12) * 101, 3)); for (let y = 0; y < h; y++) { const k = y / h; p.dot(x, 185 - y, k < 0.3 ? '#fff0a8' : k < 0.55 ? '#ffb83c' : k < 0.8 ? '#ff7a26' : '#c23a16'); } }
    p.glow(50, 160, 70, '#ff7a26', 0.35 + rnd(Math.floor(t * 12), 4) * 0.12);
    // The anvil: horn, face, waist, foot.
    p.poly([[14, 158], [30, 154], [84, 154], [84, 162], [66, 166], [60, 178], [70, 186], [32, 186], [42, 178], [36, 166], [26, 164]], '#120d0c').poly([[16, 157], [30, 155], [83, 155], [83, 158], [28, 159]], '#6d625e').rect(30, 154, 54, 1, '#f0cfae').poly([[38, 166], [42, 166], [48, 178], [40, 184], [36, 184], [44, 177]], '#4a3d38');
    p.rect(36, 150, 32, 4, '#ff8a2a').rect(36, 150, 32, 1, '#fff6c8').rect(42, 151, 20, 2, '#ffd060').glow(hx, 151, 24 + hit * 14, '#ffb040', 0.6 + hit * 0.4);
    // The hammer comes down once a beat.
    const lift = beat < 0.12 ? 0 : beat < 0.75 ? Math.sin(((beat - 0.12) / 0.63) * Math.PI * 0.5) : 1 - ((beat - 0.75) / 0.25) ** 2, a = -0.05 - lift * 0.85, q = (r: number, o: number): Pt => [92 + Math.cos(Math.PI + a * -1) * r - Math.sin(Math.PI + a * -1) * o, 147 + Math.sin(Math.PI + a * -1) * r + Math.cos(Math.PI + a * -1) * o];
    p.poly([q(0, -2), q(44, -2), q(44, 1), q(0, 1)], '#7a4424').poly([q(0, 0), q(44, 0), q(44, 1), q(0, 1)], '#c07a44').poly([q(36, -8), q(47, -8), q(47, 7), q(36, 7)], '#2b2725').poly([q(37, -7), q(41, -7), q(41, 6), q(37, 6)], '#8f8580').poly([q(36, -8), q(47, -8), q(47, -6), q(36, -6)], '#ffcf9a');
    for (let i = 0; i < 26; i++) { const k = beat * 2.4; if (k > 1) break; const an = -Math.PI * (0.05 + rnd(i + Math.floor(t / 1.6) * 40, 8) * 0.9), v = 14 + rnd(i, 9) * 44; p.rect(hx + Math.cos(an) * v * k, 150 + Math.sin(an) * v * k + 46 * k * k, i % 3 ? 1 : 2, 1, i % 2 ? '#fff0a8' : '#ffa030', 1 - k * 0.6); }
    embers(p, t, 34, 20, ['#ffb040', '#ff7a26', '#fff0a8'], { y0: 10, y1: 180, speed: 0.2, sway: 5 });
  },
  fireflies: ({ p, t, keep }) => {
    keep('bg', (k) => {
      k.sky([0, '#071a1e'], [0.4, '#12403c'], [0.7, '#1c5a48'], [1, '#04100c']); stars(k, 40, 140, 60); k.glow(54, 88, 56, '#8fe8b0', 0.3);
      for (const [i, c] of [['#184a40', '#1c5548', '#22604f'], ['#0f352c', '#134034', '#1b5040'], ['#08211a', '#0b2a20', '#12382a']].entries()) { const y = 128 + i * 26; for (let j = 0; j < 11 - i * 2; j++) { const x = (j + rnd(j, 150 + i) * 0.7) * (W / (10 - i * 2)); pine(k, x, y + ridge(x, 40 + i) * 0.4 + 4, (34 + i * 20) * (0.7 + rnd(j, 155 + i) * 0.5), c[0], c[1], c[2]); } hill(k, y, 40 + i, [c[0]], 0.4); }
      // An old trunk each side, ferns and mushrooms.
      for (const [x, w] of [[-4, 15], [90, 16]]) { k.rect(x, 0, w, 200, '#050f0c'); for (let y = 0; y < 200; y += 2) k.rect(x + 2 + rnd(y, 7) * (w - 4), y, 1, 2 + rnd(y, 8) * 5, '#123028'); k.rect(x < 0 ? x + w - 1 : x, 0, 1, 200, '#1d4a3c'); }
      ground(k, (x) => 192 + ridge(x, 50) * 0.4, ['#0a1f16', '#06150f', '#030a07'], '#1d4a34', 5); for (let i = 0; i < 40; i++) { const x = rnd(i, 51) * W, h = 3 + rnd(i, 52) * 8; k.line(x, 196, x + (rnd(i, 53) - 0.5) * 7, 196 - h, i % 3 ? '#123a28' : '#1f5a3a'); }
      for (const [x, y] of [[18, 190], [24, 193], [76, 191]]) k.rect(x + 1, y, 2, 5, '#9fd8c0').rect(x - 1, y - 2, 6, 2, '#5fe0c0').rect(x, y - 3, 4, 1, '#c8fff0').glow(x + 2, y - 1, 11, '#5fe0c0', 0.7);
    });
    for (let i = 0; i < 26; i++) { const x = 8 + rnd(i, 141) * 84 + Math.sin(t * (0.3 + rnd(i, 142) * 0.4) + i) * 9, y = 60 + rnd(i, 143) * 134 + Math.cos(t * (0.25 + rnd(i, 144) * 0.3) + i * 2) * 8, a = Math.max(0, Math.sin(t * (0.8 + rnd(i, 145)) + i * 1.7)); p.dot(x, y, '#456b3a'); if (a > 0.1) { p.glow(x, y, 5 + rnd(i, 146) * 7, '#c8ff7a', a * 0.85); p.dot(x, y, a > 0.5 ? '#ffffff' : '#e8ffb0'); if (a > 0.7) p.dot(x + 1, y, '#e8ffb0').dot(x, y + 1, '#e8ffb0'); } }
    for (let j = 0; j < 5; j++) p.rect(frac(rnd(j, 147) + t * 0.015) * 160 - 40, 150 + j * 7, 36, 1, '#9fe0c0', 0.16); twinkle(p, t, 5, 148, 45);
  },
  gilded: ({ p, t, keep }) => {
    const x = 50, y = 118;
    keep('bg', (k) => {
      k.sky([0, '#16241c'], [1, '#070a08']);
      for (let i = 0; i < 24; i++) { const a = Math.PI + (i / 24) * Math.PI, b = a + Math.PI / 24, q = (r: number, g: number): Pt => [x + Math.cos(g) * r, y + Math.sin(g) * r]; k.poly([[x, y], q(170, a), q(170, b)], i % 2 ? '#33301c' : '#0d1410'); if (i % 2) k.poly([q(48, a + 0.03), q(170, a + 0.05), q(170, b - 0.05), q(48, b - 0.03)], '#4a4220'); }
      for (let i = 0; i <= 24; i++) { const a = Math.PI + (i / 24) * Math.PI; k.line(x + Math.cos(a) * 20, y + Math.sin(a) * 20, x + Math.cos(a) * 170, y + Math.sin(a) * 170, i % 4 ? '#8d6b2b' : '#edca77'); }
      for (const [r, w, c] of [[80, 2, '#c99a41'], [77, 1, '#6f4f17'], [50, 3, '#edca77'], [47, 1, '#fff0b8'], [24, 3, '#edca77'], [21, 1, '#8d6b2b']] as const) k.ring(x, y, r, w, c, 1, 1, false, 0.5, 1);
      k.poly(Array.from({ length: 21 }, (_, i): Pt => { const a = Math.PI + (i / 20) * Math.PI; return [x + Math.cos(a) * 20, y + Math.sin(a) * 20]; }), '#1a140a');
      for (let i = 0; i < 12; i++) { const a = Math.PI + ((i + 0.5) / 12) * Math.PI, px = x + Math.cos(a) * 63, py = y + Math.sin(a) * 63, c = Math.cos(a), s = Math.sin(a), q = (r: number, o: number): Pt => [px + c * r - s * o, py + s * r + c * o]; k.poly([q(-7, 0), q(0, -4), q(7, 0), q(0, 4)], '#c99a41').poly([q(-7, 0), q(0, -4), q(7, 0)], '#fff0b8').poly([q(-3, 0), q(0, -2), q(3, 0), q(0, 2)], '#3f9a6a'); }
      nullMark(k, x, y - 9, 7, (u, v) => ((u + v) % 6 < 3 ? '#fff0b8' : '#edca77')); k.rect(0, y, W, 2, '#edca77').rect(0, y, W, 1, '#fff6d0').rect(0, y + 2, W, 1, '#6f4f17').rect(0, y + 5, W, 1, '#c99a41');
      for (let i = 0; i < 7; i++) for (const d of [-1, 1]) { const px = x + d * (5 + i * 7), c = i % 2 ? '#8d6b2b' : '#edca77'; k.line(px, y + 6, px, 165 + i * 6, c).line(px, 165 + i * 6, x, 172 + i * 9.5, c); if (!(i % 2)) k.line(px + d, y + 6, px + d, 165 + i * 6, '#6f4f17'); }
      k.box(2, 2, W - 4, H - 4, '#edca77').box(3, 3, W - 6, H - 6, '#8d6b2b').box(6, 6, W - 12, H - 12, '#8d6b2b'); for (const [cx, cy] of [[2, 2], [92, 2], [2, 202], [92, 202]]) k.rect(cx, cy, 6, 6, '#c99a41').rect(cx + 1, cy + 1, 4, 4, '#1a140a').rect(cx + 2, cy + 2, 2, 2, '#fff0b8');
    });
    // The fan opens and closes in light, stone by stone.
    for (let i = 0; i < 12; i++) { const a = Math.PI + ((i + 0.5) / 12) * Math.PI, l = Math.max(0, Math.sin(t * 1.6 - Math.abs(i - 5.5) * 0.55)) ** 3; if (l > 0.1) { const px = x + Math.cos(a) * 63, py = y + Math.sin(a) * 63; p.glow(px, py, 11, '#9fffc8', l * 0.7).star(px, py, l * 3, '#d8ffe8', l); } }
    p.glow(x, y - 9, 26, '#ffe39a', 0.25 + breathe(t, 1.4) * 0.35); sweep(p, t, 4.5, 0.55, golden, 0.5, 8); twinkle(p, t, 8, 160, H, '#fff0b8');
  },
  crystal: ({ p, t, keep }) => {
    const shard = (k: Px, x: number, y: number, a: number, len: number, w: number) => { const c = Math.sin(a), s = -Math.cos(a), q = (r: number, o: number): Pt => [x + c * r - s * o, y + s * r + c * o], h = len * 0.8; const tone = (cs: string[]) => (u: number, v: number) => { const d = clamp(((u - x) * c + (v - y) * s) / len); return cs[Math.min(cs.length - 1, Math.floor(d * cs.length + ((u + v) % 2) * 0.35))]; };
      k.poly([q(0, -w - 1), q(h, -w - 1), q(len + 1, 0), q(h, w + 1), q(0, w + 1)], '#140829'); k.poly([q(0, -w), q(h, -w), q(len, 0), q(h * 0.94, -w * 0.15), q(0, -w * 0.15)], tone(['#3b1d6e', '#5a32a0', '#8a55d6', '#c49cff'])); k.poly([q(0, -w * 0.15), q(h * 0.94, -w * 0.15), q(len, 0), q(h * 0.97, w * 0.55), q(0, w * 0.55)], tone(['#5b2fa0', '#8a5ad8', '#bf94fa', '#f4e4ff'])); k.poly([q(0, w * 0.55), q(h * 0.97, w * 0.55), q(len, 0), q(h, w), q(0, w)], tone(['#241046', '#3d1f75', '#6a3bb4', '#9a68e8'])); k.path([q(0, -w * 0.15), q(h * 0.94, -w * 0.15), q(len, 0)], '#fbeeff', 1, 0.75); };
    keep('bg', (k) => { k.sky([0, '#12082a'], [0.5, '#43237a'], [1, '#0a0516']); for (let i = 0; i < 40; i++) k.ell(rnd(i, 21) * W, rnd(i, 22) * H, 4 + rnd(i, 23) * 9, 3 + rnd(i, 24) * 5, i % 2 ? '#1a0c36' : '#55309a', 0.25); k.glow(50, 107, 84, '#c08bff', 0.7); });
    p.glow(50, 107, 42 + breathe(t, 1.3) * 12, '#ffe9ff', 0.55 + breathe(t, 1.3) * 0.3);
    keep('shards', (k) => {
      for (let i = 0; i < 15; i++) shard(k, rnd(i, 1) * W, -6, Math.PI + (rnd(i, 2) - 0.5) * 0.7, 18 + rnd(i, 3) * 34, 3 + rnd(i, 4) * 3);
      for (let i = 0; i < 7; i++) { shard(k, -3, 45 + i * 24, Math.PI * 0.42 + (rnd(i, 5) - 0.5) * 0.7, 16 + rnd(i, 6) * 20, 3 + rnd(i, 7) * 3); shard(k, 103, 40 + i * 24, -Math.PI * 0.42 + (rnd(i, 8) - 0.5) * 0.7, 16 + rnd(i, 9) * 20, 3 + rnd(i, 10) * 3); }
      for (const [x, a, l, w] of [[29, -0.32, 65, 6], [73, 0.36, 60, 6], [41, -0.12, 88, 7], [61, 0.14, 80, 7], [51, 0.01, 104, 8], [15, -0.62, 48, 5], [86, 0.66, 46, 5], [34, -0.42, 35, 5], [68, 0.36, 38, 5]]) shard(k, x, 208, a, l, w);
    });
    sweep(p, t, 5, 0.4, (r, _g, b) => b > 150 && r > 110, 0.35, 7, '#ffffff'); twinkle(p, t, 22, 170, H, '#ffd9ff'); embers(p, t, 20, 175, ['#e3c8ff', '#ffffff'], { speed: 0.06, a: 0.8 });
  },
  northern: ({ p, t, keep }) => {
    keep('bg', (k) => { k.sky([0, '#050a1e'], [0.4, '#0d2a40'], [0.72, '#1a5a5a'], [1, '#1a5a5a']); stars(k, 100, 190, 120); });
    for (let l = 0; l < 3; l++) for (let x = 0; x < W; x++) { const y = [78, 100, 58][l] + Math.sin(x * 0.055 + t * 0.35 + l * 2) * 15 + Math.sin(x * 0.12 - t * 0.5 + l) * 6, fold = 0.55 + 0.45 * Math.sin(x * 0.5 + Math.sin(x * 0.09 + t * 0.6) * 5 + l), h = (44 + 20 * Math.sin(x * 0.08 + t * 0.4 + l * 3)) * (0.7 + fold * 0.4), lo = ['#5affb0', '#8fffd0', '#b070ff'][l], hi = ['#5a7aff', '#9a5aff', '#ff6ac0'][l]; for (let j = 0; j < h; j += 1) { const k = j / h, a = (1 - k) ** 1.3 * (0.28 + fold * 0.42) * [1, 0.8, 0.7][l] * Math.min(1, j / 3); const s = Math.floor(a * 6 + ((x * 3 + j * 5) % 4) / 4) / 6; if (s > 0) p.dot(x, y - j, k < 0.45 ? lo : hi, s, true); } }
    twinkle(p, t, 12, 195, 90);
    keep('land', (k) => { hill(k, 146, 52, ['#0f2e34', '#0b242a'], 1.2, 2, '#2f7a78'); for (let i = 0; i < 22; i++) pine(k, i * 4.8 + rnd(i, 197) * 3, 168 + (i % 3), 12 + rnd(i, 198) * 16, '#040d0e', '#071618', '#0f2c2c'); k.rect(0, 169, W, 1, '#8fffd0', 0.5); k.rect(62, 160, 12, 8, '#0c0a08').poly([[60, 161], [68, 154], [76, 161]], '#1b2a2c').rect(66, 163, 3, 3, '#ffcf70').rect(72, 152, 2, 5, '#0c0a08'); });
    // The lake gives the sky back.
    for (let y = 170; y < H; y++) for (let x = 0; x < W; x++) { const u = Math.max(0, Math.min(W - 1, x + Math.round(Math.sin(y * 0.9 + t * 2) * 1.5))), v = p.d[(168 - Math.floor((y - 170) * 2.6)) * W + u]; p.d[y * W + x] = v; if (((y * 7 + Math.floor(x / 9)) % 5) === 0) p.dot(x, y, '#020a10', 0.5); p.dot(x, y, '#031018', 0.38); }
    p.glow(67, 164, 9, '#ffcf70', 0.6); for (let i = 0; i < 6; i++) { const k = frac(t * 0.14 + i / 6); p.dot(73 + Math.sin(k * 5 + i) * 2 + k * 6, 151 - k * 18, '#9fb8b8', (1 - k) * 0.6); }
  },
  thunder: ({ p, t, keep, slide }) => {
    const round = Math.floor(t / 3.2 + 0.565), at = frac(t / 3.2 + 0.565) * 3.2, on = at < 0.55 ? Math.max(0, 1 - at / 0.55) : 0;
    keep('bg', (k) => { k.sky([0, '#0c0a1c'], [0.35, '#2b2650'], [0.75, '#6d649c'], [1, '#6d649c']); });
    if (on) p.glow(55, 40, 90, '#b8a8ff', on * 0.55);
    for (let i = 0; i < 60; i++) { const k = frac(rnd(i, 211) + t * 1.5), x = rnd(i, 212) * 130 - 10 - k * 16, y = 50 + k * 150; p.line(x, y, x - 2, y + 8, '#c8c4f0', 1, 0.3); }
    if (on > 0.05) { let x = 50 + (rnd(round, 213) - 0.5) * 34, y = 48; const pts: Pt[] = [[x, y]], arms: Pt[][] = []; while (y < 176) { x += (rnd(round * 90 + y, 214) - 0.5) * 17; y += 4 + rnd(round * 90 + y, 215) * 9; pts.push([x, Math.min(176, y)]); if (rnd(round * 90 + y, 216) > 0.68) { let ax = x, ay = y; const arm: Pt[] = [[x, y]], d = rnd(y, 217) > 0.5 ? 1 : -1; for (let j = 0; j < 5; j++) { ax += d * (2 + rnd(j + y, 218) * 6); ay += 3 + rnd(j + y, 219) * 7; arm.push([ax, ay]); } arms.push(arm); } }
      p.path(pts, '#8a6cff', 5, on * 0.35, true).path(pts, '#c8b4ff', 3, on); p.path(pts, '#ffffff', 1, 1); arms.forEach((a) => p.path(a, '#c8b4ff', 1, on)); p.glow(pts[pts.length - 1][0], 176, 26, '#c8b4ff', on); }
for (let l = 0; l < 3; l++) { const lit = on > 0.3; slide(`clouds${l}${lit}`, 200, (k) => { for (let i = 0; i < 4; i++) for (const o of [-200, 0, 200]) puffs(k, i * 50 + 25 + o, 4 + l * 14 + (i % 2) * 5, 74, lit ? ['#4a4480', '#7a70b8', '#b8a8f0', '#f0e8ff'] : [['#151228', '#262148', '#3a3468'], ['#1c1836', '#322c5c', '#4f4888'], ['#201c3e', '#3c3570', '#6a62a4', '#8a82c4']][l], 230 + i * 7 + l * 31); }, t * 1.6 * (l + 1)); }
    keep('land', (k) => { hill(k, 176, 55, ['#191534', '#120f28', '#0a0818'], 0.8, 2, '#5d5696'); for (let i = 0; i < 5; i++) { const x = 10 + i * 22; k.rect(x, 158, 1, 22, '#0a0818').rect(x - 4, 160, 9, 1, '#0a0818').rect(x - 3, 164, 7, 1, '#0a0818'); if (i) for (let j = 0; j < 22; j++) k.dot(x - 22 + j, 161 + Math.sin((j / 22) * Math.PI) * 4, '#0a0818'); } });
  },
  warp: ({ p, t, keep }) => {
    keep('bg', (k) => { k.sky([0, '#04051a'], [0.4, '#101a56'], [0.75, '#1a0f44'], [1, '#050414']); k.glow(50, 74, 70, '#3a5aff', 0.55); k.glow(20, 170, 50, '#a03aff', 0.3); });
    for (let i = 0; i < 5; i++) { const k = frac(t * 0.28 + i / 5), r = k * k * 150; p.ring(50, 74, r, 1 + Math.floor(k * 3), i % 2 ? '#5a7aff' : '#a878ff', Math.sin(k * Math.PI) * 0.4, 1, true); }
    for (let i = 0; i < 150; i++) { const a = rnd(i, 231) * TAU, q = frac(rnd(i, 232) + t * (0.35 + rnd(i, 233) * 0.35)), r = 3 + q ** 2.2 * 150, l = 1 + q * q * 26, c = Math.cos(a), s = Math.sin(a), col = ['#ffffff', '#9ab8ff', '#c8a8ff', '#8ff0ff', GREEN][i % 11 === 0 ? 4 : i % 4]; p.line(50 + c * r, 74 + s * r, 50 + c * (r + l), 74 + s * (r + l), col, q > 0.75 && i % 5 === 0 ? 2 : 1, Math.min(1, q * 2.4), true); }
    const b = breathe(t, 7); p.glow(50, 74, 26 + b * 4, '#9ab8ff', 0.95).disc(50, 74, 3 + b, '#ffffff').star(50, 74, 9 + Math.round(b * 4), '#cfe0ff');
    // The nose of the ship: you are flying this.
    p.poly([[0, H], [0, 196], [22, 186], [34, 190], [66, 190], [78, 186], [W, 196], [W, H]], '#0a0c1c').path([[0, 196], [22, 186], [34, 190], [66, 190], [78, 186], [W, 196]], '#6a86ff').rect(36, 194, 28, 9, '#101634').box(36, 194, 28, 9, '#3a56c8'); for (let i = 0; i < 9; i++) { const h = 1 + Math.round(breathe(t * 3, 1.7, i * 1.3) * 5); p.rect(38 + i * 2.8, 201 - h, 2, h, i > 6 ? '#ff8a8f' : '#8ff0ff'); } for (let i = 0; i < 4; i++) p.rect(8 + i * 5, 201, 3, 2, Math.floor(t * 3 + i) % 4 ? '#24408a' : GREEN).rect(74 + i * 5, 201, 3, 2, Math.floor(t * 2 + i) % 3 ? '#24408a' : '#ffcf70');
  },
  molten: ({ p, t }) => {
    const { gap, id } = crust(), hot = ramp(8, '#7a1a08', '#d8431a', '#ff8a26', '#ffd060', '#fffbe0'), rock = ramp(7, '#080404', '#1a0c08', '#301610', '#4a2418');
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const i = y * W + x, g = gap[i], n = id[i], beat = 0.5 + 0.5 * Math.sin(t * 1.5 + y * 0.045 + Math.sin(x * 0.07 + t * 0.4) * 2), wide = 1.7 + beat * 2.4 + (y / H) * 1.2, dith = ((x * 3 + y * 5) % 4) / 4 - 0.4;
      if (g < wide) p.dot(x, y, hot[Math.max(0, Math.min(7, Math.floor((1 - g / wide) * 5 + beat * 2.6 + dith)))]); else { const k = 1 + rnd(n, 405) * 2.4 + (rnd(((x + n * 7) >> 1) + ((y >> 1) + n) * 60, 406) - 0.5) * 2 + (g < wide + 2.5 ? -1 : 0) + ((x + y) % 13 === n % 13 ? 1 : 0); p.dot(x, y, rock[Math.max(0, Math.min(6, Math.floor(k + dith)))]); const heat = clamp(1 - (g - wide) / 6) * beat; if (heat > 0.3 + dith * 0.4) p.dot(x, y, '#c23a16', 0.45 * heat, true); } }
    for (let i = 0; i < 6; i++) { const q = t * 0.5 + rnd(i, 410), k = frac(q), n = Math.floor(q) * 6 + i, x = 8 + rnd(n, 411) * 84, y = 20 + rnd(n, 412) * 170; if (k < 0.4) p.ball(x, y, 1 + k * 7, ['#ff8a26', '#ffd060', '#fffbe0']); else if (k < 0.65) for (let j = 0; j < 7; j++) { const a = (j / 7) * TAU, r = 3 + (k - 0.4) * 34; p.rect(x + Math.cos(a) * r, y + Math.sin(a) * r - 5 * Math.sin(((k - 0.4) / 0.25) * Math.PI), 2, 2, '#ffd060'); } }
    embers(p, t, 40, 415, ['#ffb040', '#ff7a26', '#fff0a8'], { speed: 0.16, sway: 5 });
  },
  horizon: ({ p, t, keep }) => {
    const x = 50, y = 73, tilt = -0.2, hot = ramp(9, '#2a0a30', '#8a2a6a', '#e0603c', '#ffb050', '#fff0b8', '#ffffff');
    /** The glowing disk: bands that turn faster near the hole. The half behind is drawn before the hole, the other half after. */
    const disk = (front: boolean) => { const c = Math.cos(tilt), s = Math.sin(tilt); for (let j = -34; j <= 34; j++) for (let i = -50; i < 50; i++) { const u = i * c + j * s, v = (-i * s + j * c) / 0.2; if (v > 0 !== front) continue; const r = Math.hypot(u, v); if (r < 23 || r > 66) continue; const n = 1 - (r - 23) / 43, a = Math.atan2(v, u) - t * 40 / r, band = 0.5 + 0.28 * Math.sin(r * 0.9 + Math.sin(a * 2) * 1.6) + 0.22 * Math.sin(a * 5 + r * 0.35), k = n * 0.75 + band * 0.42 - 0.12 + (u < 0 ? 0.1 : -0.06), d = ((i * 3 + j * 5) & 3) / 4 / 9; if (k + d * 3 < 0.24) continue; p.dot(x + i, y + j, hot[Math.max(0, Math.min(8, Math.floor((k + d) * 9)))], n < 0.2 ? 0.6 : 1); } };
    keep('bg', (k) => { k.sky([0, '#04030e'], [0.5, '#130a2a'], [1, '#05030c']); for (let i = 0; i < 26; i++) k.glow(rnd(i, 243) * W, rnd(i, 244) * H, 14 + rnd(i, 245) * 22, i % 3 ? '#5a2a9a' : '#2a4a9a', 0.22); stars(k, 130, 246, 230); k.glow(x, y, 62, '#ff8a4a', 0.4); });
    // Stars near the hole are bent around it.
    for (let i = 0; i < 26; i++) { const a = rnd(i, 247) * TAU + t * 0.06, r = 30 + rnd(i, 248) * 34; p.ring(x, y, r, 1, i % 3 ? '#cfd8ff' : '#ffd8b0', 0.45, 1, true, a / TAU, a / TAU + 0.012 + 0.6 / r); }
    disk(false); p.ring(x, y, 22, 2, '#ffb060', 0.8).ring(x, y, 20, 1, '#fffbe0'); p.disc(x, y, 19, '#000000'); p.ring(x, y, 19, 1, '#ff9a4a', 0.35 + breathe(t, 2) * 0.3); disk(true);
    for (const d of [-1, 1]) for (let i = 0; i < 26; i++) { const k = frac(i / 26 + t * 0.5); p.dot(x + d * k * 15 + Math.sin(k * 14 + t * 6) * 2 * k, y + d * (18 + k * 62) * -1, i % 2 ? '#8ab8ff' : '#e8f0ff', (1 - k) * 0.8, true); }
    twinkle(p, t, 9, 249, H, '#cfd8ff', 110);
    // Someone is standing far too close.
    p.poly([[0, H], [0, 188], [20, 183], [46, 190], [74, 184], [W, 191], [W, H]], '#07050f').path([[0, 188], [20, 183], [46, 190], [74, 184], [W, 191]], '#8a4a3a'); p.spr(18, 171, ['_ww_', 'wggw', '_ww_', 'wwww', 'wwww', 'w__w', 'w__w', 'w__w', 'd__d'], { w: '#c8c0d0', g: '#ffb060', d: '#6a6070' });
  },
  nullcore: ({ p, t, keep }) => {
    const x = 50, y = 73, paths: Pt[][] = []; for (let i = 0; i < 6; i++) for (const d of [-1, 1]) for (const v of [-1, 1]) { const a = 14 + i * 6; paths.push([[x + d * (i < 3 ? 22 - i * 5 : 30), y + v * (i < 3 ? 26 + i * 3 : 6 + (i - 3) * 6)], [x + d * a * 0.9, y + v * (40 + i * 3)], [x + d * (a + 4), y + v * (46 + i * 4)], [x + d * (a + 4), v > 0 ? H : 0]]); }
    keep('bg', (k) => {
      k.sky([0, '#0a1f12'], [0.35, '#133a20'], [1, '#040a06']);
      for (let j = 0; j < 27; j++) for (let i = 0; i < 12; i++) { const hx = i * 9 + (j % 2) * 4.5 - 2, hy = j * 8; k.path([[hx - 4, hy + 2], [hx - 4, hy - 2], [hx, hy - 5], [hx + 4, hy - 2]], '#2c5a36', 1, 0.45); }
      for (const q of paths) k.path(q.map(([a, b]) => [a + 1, b + 1] as Pt), '#030805').path(q, '#3f7a42'); for (const q of paths) k.rect(q[1][0] - 1, q[1][1] - 1, 3, 3, '#7fd84a').dot(q[1][0], q[1][1], '#0a1f12');
      for (const [bx, by] of [[6, 30], [86, 118], [8, 150], [84, 22]]) { k.rect(bx, by, 9, 7, '#0a120d').box(bx, by, 9, 7, '#4f8a4a'); for (let i = 0; i < 4; i++) k.dot(bx + 1 + i * 2, by - 1, '#a8c8a0').dot(bx + 1 + i * 2, by + 7, '#a8c8a0'); }
      k.disc(x, y, 34, '#050c08').ring(x, y, 34, 2, '#2f5a38').ring(x, y, 31, 1, '#16301c'); for (let i = 0; i < 36; i++) { const a = (i / 36) * TAU; k.rect(x + Math.cos(a) * 32.5, y + Math.sin(a) * 32.5, 1, 1, '#a8e88a'); }
    });
    paths.forEach((q, i) => { const n = frac(t * 0.45 + rnd(i, 251)) * 3, j = Math.min(2, Math.floor(n)), k = n - j, u = q[j][0] + (q[j + 1][0] - q[j][0]) * k, v = q[j][1] + (q[j + 1][1] - q[j][1]) * k; p.rect(u - 1, v - 1, 2, 2, '#f0ffe0').glow(u, v, 6, GREEN, 0.7); });
    const b = breathe(t, 2.2); p.glow(x, y, 40 + b * 8, GREEN, 0.4 + b * 0.25);
    for (const [r, w, n, sp, c, len] of [[29, 2, 3, 0.09, GREEN, 0.22], [25, 1, 24, -0.05, '#7fd84a', 0.02], [21, 2, 2, -0.16, '#e0ffc8', 0.3], [17, 1, 4, 0.24, GREEN, 0.14]] as const) for (let i = 0; i < n; i++) p.ring(x, y, r, w, c, 1, 1, false, i / n + t * sp, i / n + t * sp + len);
    p.ball(x, y, 14, ['#0a1f12', '#12381e', '#1f5a2c', '#3a8a40']); p.ring(x, y, 14, 1, '#dcffbe'); nullMark(p, x, y, 8, b > 0.5 ? '#ffffff' : '#dcffbe'); embers(p, t, 18, 255, [GREEN, '#e0ffc8'], { speed: 0.1 });
  },
  liquidgold: ({ p, t }) => {
    // Heavy folds that pour over one another: a bright lip, a polished shoulder, then deep shade under the next one.
    field(p, ramp(12, '#2a1604', '#6b4512', '#b07a2a', '#dfae4c', '#ffd978', '#fffbe0'), (x, y) => { const u = x + sn(y * 0.02 + t * 0.3) * 9, v = y * 0.032 + sn(u * 0.045 + t * 0.42) * 0.62 + sn(u * 0.1 - t * 0.33 + y * 0.012) * 0.16 - t * 0.1, s = v - Math.floor(v), n = Math.floor(v), gl = Math.max(0, sn(u * 0.055 + n * 2.1 + t * 0.7)); return s < 0.035 ? 1 : s < 0.07 ? 0.85 : s < 0.3 ? 0.62 + gl * (1 - Math.abs(s - 0.17) * 7) * 0.4 : s < 0.62 ? 0.6 - (s - 0.3) * 0.75 : s < 0.72 ? 0.36 + (0.1 - Math.abs(s - 0.67)) * 1.4 : 0.34 - (s - 0.72) * 1.15; });
    for (let i = 0; i < 5; i++) { const q = t * 0.16 + rnd(i, 261), k = frac(q), n = Math.floor(q) * 5 + i, x = 10 + rnd(n, 262) * 80, y = 10 + rnd(n, 263) * 170 + k * 26, r = Math.sin(k * Math.PI) * (2.5 + rnd(i, 264) * 3); if (r > 1) p.ell(x + 1, y + 2, r + 0.5, r, '#5a3a0c', 0.7).ball(x, y, r, GOLDS.slice(3)).dot(x - r * 0.4, y - r * 0.4, '#ffffff'); }
    twinkle(p, t * 1.3, 16, 265, H, '#fff6c8');
  },
  ...NEW_BANNER_ART,
};

/** The colour a chest banner throws on the room it hangs in. */
export const LOOT_LIGHT: Record<LootBannerId, string> = {
  slate: '#b9c9c0', firstchart: '#a6e87a', blueprint: '#7ab8f0', dunes: '#e09a78', contour: '#a6e87a', monolith: '#a8f08a', skyline: '#c08ad0', marble: '#e8c878', pines: '#9ad8c0', tape: '#a6f070', nightrain: '#7a9ae0',
  glass: '#e8c08a', summit: '#f0b08a', vaultdoor: '#d8c08a', tide: '#8ab8f0', forge: '#ff9a50', fireflies: '#a8e8a0', gilded: '#f0d080', crystal: '#c08aff', northern: '#70e8b8', thunder: '#a89af0', warp: '#8aa8ff', molten: '#ff8a40', horizon: '#ffa868', nullcore: '#a6f070', liquidgold: '#ffd870',
  lanterns: '#ffb060', reef: '#60c8e8', arcade: '#e070e0', cabin: '#a8c8f0', metro: '#80c0d8', windmill: '#f0c070', koi: '#70d0b8', library: '#e8b070', sakura: '#ffa8c8', lighthouse: '#f0d890', clockwork: '#e0b060', jellyfish: '#90a0ff', volcano: '#ff7a40', neonstreet: '#ff70c0', dragon: '#80e0a0', ghostship: '#80e8c8', galaxy: '#b090ff', waterfall: '#80e0c0', liftoff: '#ffb870', bullbear: '#f0c870',
};

import { INK, mix, SIZE, type Pen } from './pen';

/**
 * Moving avatar items. A look is a loop of `LOOP` drawings; drawing 0 is the still picture used beside names, with calm
 * effects and by older code. A part moves by drawing itself differently for each `f` (see `Part.d`), or by one of the
 * light effects below, which run over the finished drawing. Everything must come back to where it began after `LOOP`.
 */
export const LOOP = 32;
/** Drawings a second. The loop takes 3.2 seconds. */
export const LIVE_FPS = 10;
/** Angle for `n` whole turns in one loop. */
export const turn = (f: number, n = 1) => (f / LOOP) * n * Math.PI * 2;
/** A steady number from 0 to 1 for item `i`. */
export const odd = (i: number, salt = 0) => { const n = Math.sin(i * 127.1 + salt * 311.7 + 3.3) * 43758.5453; return n - Math.floor(n); };
/** Position of something that crosses `span` cells `n` times a loop and starts at `from`. */
export const cross = (f: number, from: number, span: number, n = 1) => { const v = (from + (f / LOOP) * span * n) % span; return v < 0 ? v + span : v; };

export type Fx = (p: Pen, f: number) => void;
const each = (p: Pen, fn: (x: number, y: number, c: string) => string | undefined) => {
  for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) { const i = y * SIZE + x, c = p.px[i]; if (c && c[0] === '#' && c !== INK) { const n = fn(x, y, c); if (n) p.px[i] = n; } }
};
const parts = (c: string) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16));
/** Bright and strongly coloured: lamps, screens, gems. */
const vivid = (c: string) => { const v = parts(c), hi = Math.max(...v); return hi > 215 || (hi > 125 && (hi - Math.min(...v)) / hi > 0.35); };
const solid = (c: string) => Math.max(...parts(c)) > 60;

/** A glint that runs over metal or glass once a loop, then rests. */
export const glint = (wide = 3, tint = '#fffbe6'): Fx => (p, f) => { const at = f * 4.4 - 6; each(p, (x, y, c) => { const d = Math.abs(x + y * 0.7 - at); return d < wide && solid(c) ? mix(c, tint, d < wide / 2 ? 0.62 : 0.28) : undefined; }); };
/** Lamps that swell and dim. */
export const pulse = (n = 1, depth = 0.5): Fx => (p, f) => { const k = Math.sin(turn(f, n)); each(p, (_x, _y, c) => (vivid(c) ? mix(c, k > 0 ? '#ffffff' : '#0a120e', Math.abs(k) * depth) : undefined)); };
/** Light that runs along wires and seams. */
export const current = (n = 2, long = 14, dx = 0.6, dy = -1): Fx => (p, f) => each(p, (x, y, c) => { if (!vivid(c)) return; const k = Math.cos(((x - 19.5) * dx * (x < 20 ? -1 : 1) + y * dy) * ((Math.PI * 2) / long) + turn(f, n)); return k > 0.3 ? mix(c, '#ffffff', (k - 0.3) * 0.8) : mix(c, '#06100a', (0.3 - k) * 0.45); });
/** A failing lamp: mostly on, sometimes not. */
export const flicker = (dark = 0.6): Fx => (p, f) => { const off = f === 9 || f === 11 || f === 12 || f === 25; if (off) each(p, (_x, _y, c) => (vivid(c) ? mix(c, '#0a120e', dark) : undefined)); };
/** The colours of the rainbow slide over the item. */
export const iridescent = (share = 0.4, wide = 9): Fx => (p, f) => { const hues = ['#ff8fb8', '#ffd08a', '#c9ff9a', '#7ff0dc', '#8fc0ff', '#cda0ff']; each(p, (x, y, c) => (solid(c) ? mix(c, hues[Math.floor((((x + y * 0.6) / wide) - (f / LOOP) * hues.length + hues.length * 8) % hues.length)], share) : undefined)); };
/** Rows slip sideways now and then, like a bad signal. */
export const glitch: Fx = (p, f) => { if (![6, 7, 18, 27].includes(f)) return; const src = [...p.px]; for (let y = 0; y < SIZE; y++) { const by = odd(Math.floor(y / 3), f) > 0.6 ? (odd(y, f) > 0.5 ? 2 : -2) : 0; if (by) for (let x = 0; x < SIZE; x++) p.px[y * SIZE + x] = src[y * SIZE + Math.max(0, Math.min(SIZE - 1, x + by))]; } };
/** Small stars that come and go on the item itself. */
export const twinkle = (n = 9, tint = '#ffffff'): Fx => (p, f) => { for (let i = 0; i < n; i++) { let x = 0, y = 0, k = 0; do { x = Math.floor(odd(i, k) * SIZE); y = Math.floor(odd(i, k + 50) * SIZE); k++; } while (k < 30 && (!p.has(x, y) || p.px[y * SIZE + x] === INK)); const on = Math.sin(turn(f, 1 + (i % 2)) + i * 2.1); if (on > 0.45 && p.has(x, y)) p.dot(x, y, mix(p.px[y * SIZE + x], tint, on)); } };
const both = (...fx: Fx[]): Fx => (p, f) => { for (const g of fx) g(p, f); };

/** Tongues of fire standing on row `base` from `x0` to `x1`: `high` cells tall, never the same twice in a loop. */
export function fire(p: Pen, f: number, x0: number, x1: number, base: number, high: number, tones: [string, string, string] = ['#fff0ae', '#f9a03f', '#d8482f'], arch = 0) {
  const mid = (x0 + x1) / 2, half = (x1 - x0) / 2 || 1;
  for (let x = x0; x <= x1; x++) {
    const edge = 1 - Math.abs((x - mid) / half) ** 2.4 * 0.55;
    const h = high * edge * (0.58 + 0.2 * Math.sin(x * 1.25 + turn(f, 3)) + 0.16 * Math.sin(x * 2.35 - turn(f, 4)) + 0.12 * Math.sin(x * 0.6 + turn(f, 2)));
    const foot = base + Math.round(arch * ((x - mid) / half) ** 2);
    for (let j = 0; j < h; j++) p.dot(x, foot - j, j < h * 0.36 ? tones[0] : j < h * 0.72 ? tones[1] : tones[2]);
  }
}

/** Light effects on items that hold still otherwise, by "slot:id". Items that redraw themselves are marked `live` where they are drawn. */
export const FX: Record<string, Fx> = {
  // Headwear
  'hat:crown': glint(), 'hat:tiara': both(glint(), twinkle(4)), 'hat:viking': glint(2.4), 'hat:samurai': glint(2.4), 'hat:knight': glint(3), 'hat:laurel': glint(2.6), 'hat:halo': pulse(1, 0.4), 'hat:pirate': glint(2),
  'hat:antenna': pulse(4, 0.55), 'hat:nullcrown': current(2, 16), 'hat:crystalcrown': both(glint(3, '#ffffff'), twinkle(5)), 'hat:dragonhelm': both(pulse(1, 0.35), glint(2.4)), 'hat:darklord': pulse(1, 0.45), 'hat:visorknight': pulse(1, 0.5),
  'hat:cyborg': glint(2.6), 'hat:astronaut': glint(2, '#ffffff'), 'hat:candlehat': pulse(1, 0.35),
  // Hair, eyewear, masks
  'hair:crystal': glint(3, '#ffffff'), 'hair:galaxy': twinkle(16), 'glasses:aviator': glint(2.4), 'glasses:gold': glint(2.4), 'glasses:monocle': glint(2), 'glasses:goggles': glint(2.2), 'glasses:ski': glint(3), 'glasses:deal': glint(2, '#ffffff'),
  'glasses:scouter': flicker(), 'glasses:nightvision': pulse(2, 0.4), 'glasses:chart': current(2, 12, 1, 0), 'glasses:ledlens': pulse(2, 0.55), 'glasses:prism': iridescent(0.55, 5), 'glasses:stars': twinkle(5),
  'mask:circuitveil': current(2, 10), 'mask:phantom': glint(2.4, '#ffffff'), 'mask:robot': glint(2.6),
  // Clothes and neckwear
  'outfit:armor': glint(3), 'outfit:goldsuit': glint(3), 'outfit:dragon': glint(3.4), 'outfit:circuit': current(2, 14), 'outfit:jacketnull': current(1, 18), 'outfit:nullarmor': current(2, 16), 'outfit:stormplate': flicker(0.75), 'outfit:spacesuit': pulse(2, 0.5),
  'outfit:chartshirt': current(1, 12, 1, 0), 'outfit:cloak': pulse(1, 0.4), 'outfit:royal': twinkle(6, '#fff0ae'), 'outfit:medals': glint(2.4),
  'neck:goldchain': glint(2.4), 'neck:gem': both(pulse(1, 0.3), glint(2.2, '#ffffff')), 'neck:slashes': current(2, 9), 'neck:candle': pulse(1, 0.45), 'neck:cup': glint(2.2), 'neck:vaultkey': glint(2.2), 'neck:medal': glint(2.2), 'neck:pearls': glint(2),
  // Eyes and marks
  'eyes:glow': pulse(1, 0.5), 'eyes:candles': pulse(1, 0.45), 'eyes:slashes': current(2, 9), 'eyes:stars': twinkle(4), 'eyes:cyber': flicker(), 'eyes:laser': pulse(4, 0.35), 'mark:circuit': current(2, 12), 'mark:runes': pulse(1, 0.5), 'mark:gold': glint(2.4), 'mark:slash': pulse(1, 0.4),
  // Frames
  'frame:bronze': glint(4), 'frame:silver': glint(4, '#ffffff'), 'frame:gold': glint(4), 'frame:platinum': glint(4, '#ffffff'), 'frame:diamond': both(glint(4, '#ffffff'), twinkle(10)), 'frame:master': both(glint(4), pulse(1, 0.25)), 'frame:null': current(2, 20, 1, 1), 'frame:glitch': glitch, 'frame:rivets': glint(3),
  // Backgrounds
  'bg:bullion': glint(3), 'bg:vault': glint(3), 'bg:circuit': current(2, 16, 1, 1), 'bg:nebula': twinkle(26), 'bg:night': twinkle(18), 'bg:orbiter': twinkle(14), 'bg:eclipse': pulse(1, 0.25), 'bg:office': flicker(0.35), 'bg:neonalley': flicker(0.55), 'bg:lava': pulse(1, 0.35), 'bg:city': twinkle(12, '#ffe9a8'), 'bg:apex': glint(4), 'bg:swamp': twinkle(6, '#baff86'), 'bg:arena': pulse(1, 0.2),
};

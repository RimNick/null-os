/**
 * Pixel pen for avatar parts (0.3.34). Pure TypeScript, no DOM: a part draws on a 40 × 40 layer with colour tokens,
 * and the layer is then shaded and outlined the same way for every part, so hundreds of parts read as one set.
 * The website's portraits are 20 × 20; doubling the grid keeps their look with room for detail.
 */
export const SIZE = 40;
export type Ramp = { light: string; base: string; dark: string; deep: string };

export const INK = '#060a08';
/** Fixed colours, by token. Dye tokens are a (base), b (dark), c (light), d (deep); skin tokens are s, S, h, z. */
const FIXED: Record<string, string> = {
  k: INK, w: '#f0ffe4', W: '#c9d6c6', g: '#edca77', G: '#a27f35', r: '#d0707b', R: '#7a3a44', p: '#c08bff', P: '#6c479c', u: '#7fb4ff', U: '#3f649c',
  t: '#5fe0c8', T: '#2c8577', n: '#baff86', N: '#5f9a3d', o: '#f29a55', O: '#a4552a', m: '#b5beb9', M: '#77837c', q: '#3c4741', y: '#fff0ae', i: '#f5a3c4', I: '#a85a7c', e: '#8a5d3b', E: '#543621', x: '#1a2a20',
};

const clamp = (v: number) => Math.max(0, Math.min(255, Math.round(v)));
const hex = (r: number, g: number, b: number) => `#${[r, g, b].map((v) => clamp(v).toString(16).padStart(2, '0')).join('')}`;
const rgb = (c: string) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16)) as [number, number, number];
/** Mix two #rrggbb colours (k = share of the second). */
export function mix(a: string, b: string, k: number) {
  const x = rgb(a), y = rgb(b);
  return hex(x[0] + (y[0] - x[0]) * k, x[1] + (y[1] - x[1]) * k, x[2] + (y[2] - x[2]) * k);
}
/** Light, base, dark and deep tones of one colour. Shadows lean to the game's dark green, lights to its pale green. */
export const ramp = (base: string): Ramp => ({ light: mix(base, '#f4ffe6', 0.38), base, dark: mix(base, '#0a1710', 0.38), deep: mix(base, '#070d0a', 0.64) });

/** Skin keeps its warmth in the light: a pale green highlight turns dark skin grey. */
export const skinRamp = (base: string): Ramp => ({ light: mix(base, '#ffe6c8', 0.26), base, dark: mix(base, '#160d10', 0.32), deep: mix(base, '#0c0809', 0.58) });

export type Point = [number, number];

export class Pen {
  readonly px: string[] = new Array(SIZE * SIZE).fill('');
  constructor(private dye: Ramp, private skin: Ramp, private accent: Ramp = dye) {}

  /** Token or #hex to a colour. '.' erases. */
  col(t: string): string {
    if (t[0] === '#') return t;
    switch (t) {
      case '.': return '';
      case 'a': return this.dye.base; case 'b': return this.dye.dark; case 'c': return this.dye.light; case 'd': return this.dye.deep;
      case 's': return this.skin.base; case 'S': return this.skin.dark; case 'h': return this.skin.light; case 'z': return this.skin.deep;
      case 'v': return this.accent.base; case 'V': return this.accent.dark;
      default: return FIXED[t] ?? '#ff00ff';
    }
  }
  dot(x: number, y: number, t: string) { x = Math.round(x); y = Math.round(y); if (x >= 0 && y >= 0 && x < SIZE && y < SIZE) this.px[y * SIZE + x] = this.col(t); return this; }
  has(x: number, y: number) { return x >= 0 && y >= 0 && x < SIZE && y < SIZE && this.px[y * SIZE + x] !== ''; }

  rect(x: number, y: number, w: number, h: number, t: string) { for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) this.dot(x + i, y + j, t); return this; }
  ell(cx: number, cy: number, rx: number, ry: number, t: string) {
    for (let y = Math.floor(cy - ry); y <= cy + ry; y++) for (let x = Math.floor(cx - rx); x <= cx + rx; x++) if (((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 <= 1.02) this.dot(x, y, t);
    return this;
  }
  line(x0: number, y0: number, x1: number, y1: number, t: string) {
    const n = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0), 1);
    for (let i = 0; i <= n; i++) this.dot(x0 + ((x1 - x0) * i) / n, y0 + ((y1 - y0) * i) / n, t);
    return this;
  }
  /** Filled polygon, edges included. */
  poly(pts: Point[], t: string) {
    const ys = pts.map((p) => p[1]);
    for (let y = Math.min(...ys); y <= Math.max(...ys); y++) {
      const xs: number[] = [];
      pts.forEach(([x0, y0], i) => { const [x1, y1] = pts[(i + 1) % pts.length]; if (y0 !== y1 && y >= Math.min(y0, y1) && y < Math.max(y0, y1)) xs.push(x0 + ((y - y0) / (y1 - y0)) * (x1 - x0)); });
      xs.sort((a, b) => a - b);
      for (let i = 0; i + 1 < xs.length; i += 2) for (let x = Math.round(xs[i]); x <= Math.round(xs[i + 1]); x++) this.dot(x, y, t);
    }
    pts.forEach(([x0, y0], i) => { const [x1, y1] = pts[(i + 1) % pts.length]; this.line(x0, y0, x1, y1, t); });
    return this;
  }
  /** Sprite rows separated by "/". Spaces and "_" leave the layer alone. */
  spr(x: number, y: number, rows: string) { rows.split('/').forEach((r, j) => [...r].forEach((t, i) => { if (t !== ' ' && t !== '_') this.dot(x + i, y + j, t); })); return this; }
  /** Run a drawing twice, the second time mirrored left to right. */
  both(fn: (p: Pen) => void) {
    const m = new Pen(this.dye, this.skin, this.accent);
    fn(m);
    for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) { const c = m.px[y * SIZE + x]; if (c) { this.px[y * SIZE + x] = c; this.px[y * SIZE + (SIZE - 1 - x)] = c; } }
    return this;
  }
  cut(x: number, y: number, w: number, h: number) { return this.rect(x, y, w, h, '.'); }

  /** Light from the upper left on every flat dye area: a lit top/left edge and a dark bottom/right edge. */
  shade(r: Ramp = this.dye) {
    const src = [...this.px];
    const at = (x: number, y: number) => (x < 0 || y < 0 || x >= SIZE || y >= SIZE ? r.base : src[y * SIZE + x]);
    for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) {
      if (src[y * SIZE + x] !== r.base) continue;
      if (!at(x + 1, y) || !at(x, y + 1) || !at(x + 2, y)) this.px[y * SIZE + x] = r.dark;
      else if (!at(x, y - 1) || !at(x - 1, y)) this.px[y * SIZE + x] = r.light;
    }
    return this;
  }
  /** One-pixel ink outline around the layer. */
  outline(c = INK) {
    const src = [...this.px];
    const on = (x: number, y: number) => x >= 0 && y >= 0 && x < SIZE && y < SIZE && src[y * SIZE + x] !== '';
    for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) if (!on(x, y) && (on(x - 1, y) || on(x + 1, y) || on(x, y - 1) || on(x, y + 1))) this.px[y * SIZE + x] = c;
    return this;
  }
  /** Copy another layer on top of this one. */
  over(l: Pen, from = 0) { for (let i = from * SIZE; i < l.px.length; i++) if (l.px[i]) this.px[i] = l.px[i]; return this; }
}

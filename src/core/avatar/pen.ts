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
/** A brighter step of a colour that keeps its hue: plain mixing with white turns dark dyes grey. */
const lift = (c: string, gain: number, warm: number) => { const [r, g, b] = rgb(c); return mix(hex(r * gain, g * gain, b * gain), '#fff6d8', warm); };
/** Light, base, dark and deep tones of one colour. Shadows lean to the game's dark green, lights to a warm lamp. */
export const ramp = (base: string): Ramp => ({ light: lift(base, 1.22, 0.24), base, dark: mix(base, '#0a1720', 0.38), deep: mix(base, '#070d12', 0.64) });

/** Skin keeps its warmth in the light and turns to wine, not grey, in the shade. */
export const skinRamp = (base: string): Ramp => ({ light: lift(base, 1.14, 0.13), base, dark: mix(base, inShade(base), 0.36), deep: mix(base, inShade(base), 0.66) });

/** One colour in six steps of light, darkest first: 0 and 1 are in shade, 2 is the colour itself, 3 and 4 are lit, 5 is the bright rim. */
const steps = (c: string, shadow: string) => [mix(c, shadow, 0.4), mix(c, shadow, 0.2), c, lift(c, 1.1, 0.07), lift(c, 1.2, 0.15), lift(c, 1.28, 0.3)];
/** Shade on skin is wine red, except on green and blue skin, where that turns to mud. */
const inShade = (c: string) => { const [r, g, b] = rgb(c); return r >= g && r >= b ? '#260d1a' : '#08161c'; };
const known = new Map<string, string[]>();
export function tones(c: string, skin = false): string[] {
  const key = skin ? `s${c}` : c;
  let t = known.get(key);
  if (!t) { if (known.size > 4000) known.clear(); known.set(key, t = steps(c, skin ? inShade(c) : '#0a1420')); }
  return t;
}

export type Point = [number, number];

export class Pen {
  readonly px: string[] = new Array(SIZE * SIZE).fill('');
  constructor(private dye: Ramp, private skin: Ramp, private accent: Ramp = dye) {}

  /** A pen that starts from a finished sheet. */
  static of(px: readonly string[]) { const none = ramp(INK), p = new Pen(none, none); px.forEach((c, i) => { p.px[i] = c; }); return p; }

  /** Token or #hex to a colour. '.' erases. */
  col(t: string): string {
    if (t[0] === '#') return t;
    switch (t) {
      case 'l': return tones(this.skin.base, true)[3]; case 'f': return tones(this.skin.base, true)[1];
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

  /**
   * Light from the upper left, as if the layer were a rounded thing: each area of colour gets up to five steps that follow the shape.
   * Single-pixel lines keep their exact colour, so stitches, wires and sparkles stay crisp. `only` limits it to one colour; `strands` adds a band of shine and fine locks, for hair.
   */
  shade({ only, skin = false, strands = false }: { only?: string; skin?: boolean; strands?: boolean } = {}) {
    const src = [...this.px];
    if (!src.some(Boolean)) return this;
    const lit = volume(src);
    const same = (x: number, y: number, c: string) => x < 0 || y < 0 || x >= SIZE || y >= SIZE || src[y * SIZE + x] === c;
    for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) {
      const i = y * SIZE + x, c = src[i];
      if (!c || c[0] !== '#' || c === INK || (only && c !== only)) continue;
      let area = false;
      for (const dx of [-1, 1]) for (const dy of [-1, 1]) if (same(x + dx, y, c) && same(x, y + dy, c) && same(x + dx, y + dy, c)) area = true;
      if (!area) continue;
      let t = lit[i];
      if (strands) {
        let deep = 0; while (deep < 9 && y - deep > 0 && src[i - (deep + 1) * SIZE]) deep++;
        if (deep >= 2 && deep <= 3 && x < 24 && (x + deep) % 4 !== 0) t = Math.min(4, t + 1);
        else if (deep > 3 && (x * 3 + (y >> 2)) % 5 === 0) t = Math.max(0, t - 1);
      }
      // The rim: the outermost cells that face the lamp.
      if (t >= 3 && ((y > 0 && !src[i - SIZE]) || (x > 0 && !src[i - 1]))) t = 5;
      this.px[i] = tones(c, skin)[t];
    }
    return this;
  }
  /** One-pixel dark outline around the layer. It takes a little of the colour it holds, so hair on skin does not look cut out with a knife. */
  outline(c = INK) {
    const src = [...this.px];
    const at = (x: number, y: number) => (x >= 0 && y >= 0 && x < SIZE && y < SIZE ? src[y * SIZE + x] : '');
    for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) {
      if (at(x, y)) continue;
      const near = at(x, y + 1) || at(x + 1, y) || at(x - 1, y) || at(x, y - 1);
      if (near) this.px[y * SIZE + x] = near[0] === '#' ? mix(near, c, 0.84) : c;
    }
    return this;
  }
  /** A soft shadow on this layer from whatever hangs over it: one or two rows straight below, and a little to the right. */
  under(over: ReadonlyArray<readonly string[]>, rows = 2, skin = false) {
    const on = (x: number, y: number) => x >= 0 && y >= 0 && x < SIZE && over.some((l) => l[y * SIZE + x]);
    const src = [...this.px];
    for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) {
      const i = y * SIZE + x, c = src[i];
      if (!c || c[0] !== '#' || on(x, y)) continue;
      let far = 0;
      for (let d = 1; d <= rows && !far; d++) if (on(x, y - d)) far = d;
      if (!far && on(x - 1, y)) far = rows;
      if (far) this.px[i] = mix(c, skin ? inShade(c) : '#0a1420', far === 1 ? 0.36 : 0.2);
    }
    return this;
  }
  /** Copy another layer on top of this one. */
  over(l: Pen, from = 0) { for (let i = from * SIZE; i < l.px.length; i++) if (l.px[i]) this.px[i] = l.px[i]; return this; }
}

/** Cells the light softens an edge over. */
const REACH = 3;
/** How far the light reaches each cell, 0 to 4: the layer's shape is softened, and its slope then says which way each cell faces. */
function volume(src: readonly string[]): Uint8Array {
  const h = Float32Array.from(src, (c) => (c ? 1 : 0)), n = new Float32Array(SIZE);
  const edge = (v: number) => Math.max(0, Math.min(SIZE - 1, v));
  const at = (a: Float32Array, x: number, y: number) => a[edge(y) * SIZE + edge(x)];
  // Two passes of a running average along every row, then along every column.
  for (let pass = 0; pass < 2; pass++) for (const [step, line] of [[1, SIZE], [SIZE, 1]]) for (let j = 0; j < SIZE; j++) {
    const from = j * line; let sum = 0;
    for (let k = -REACH; k <= REACH; k++) sum += h[from + edge(k) * step];
    for (let i = 0; i < SIZE; i++) { n[i] = sum / (REACH * 2 + 1); sum += h[from + edge(i + REACH + 1) * step] - h[from + edge(i - REACH) * step]; }
    for (let i = 0; i < SIZE; i++) h[from + i * step] = n[i];
  }
  const out = new Uint8Array(src.length);
  for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) {
    const v = (at(h, x + 1, y) - at(h, x - 1, y)) * 0.8 + (at(h, x, y + 1) - at(h, x, y - 1)) * 0.6;
    out[y * SIZE + x] = v > 0.15 ? 4 : v > 0.075 ? 3 : v < -0.15 ? 0 : v < -0.075 ? 1 : 2;
  }
  return out;
}

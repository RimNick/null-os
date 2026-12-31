/**
 * Pixel art drawn in code: one small grid of whole pixels, no smooth edges and few colours. Soft light and fades become a
 * pattern of pixels. Banners (loot/banners.ts) and the win and loss animations (finish) are drawn with it, small, and the
 * screen only enlarges the result, so a moving picture costs a fraction of one drawn at full size. No DOM, so tests can run it.
 */
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map((v) => (v + 0.5) / 16);
/** Steps of strength a light may have. */
const STEPS = 5;
const packed = new Map<string, number>();
/** "#rrggbb" as the number the grid stores (alpha on top, then blue, green, red). */
export function ink(c: string): number {
  let v = packed.get(c);
  if (v === undefined) { const n = parseInt(c.slice(1, 7), 16); v = (0xff000000 | ((n & 255) << 16) | (n & 0xff00) | (n >> 16)) >>> 0; if (packed.size > 4000) packed.clear(); packed.set(c, v); }
  return v;
}
const hex = (v: number) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0');
/** The colour `k` of the way from one to another. */
export const blend = (a: string, b: string, k: number) => { const p = parseInt(a.slice(1), 16), q = parseInt(b.slice(1), 16), m = (s: number) => hex(((p >> s) & 255) * (1 - k) + ((q >> s) & 255) * k); return `#${m(16)}${m(8)}${m(0)}`; };
export type Pt = readonly [number, number];
export type Stops = ReadonlyArray<readonly [number, string]>;

export class Px {
  readonly d: Uint32Array;
  constructor(readonly w: number, readonly h: number) { this.d = new Uint32Array(w * h); }
  private put(i: number, v: number, a: number, add: boolean) {
    const o = this.d[i], r = v & 255, g = (v >> 8) & 255, b = (v >> 16) & 255, R = o & 255, G = (o >> 8) & 255, B = (o >> 16) & 255;
    const nr = add ? Math.min(255, R + r * a) : R + (r - R) * a, ng = add ? Math.min(255, G + g * a) : G + (g - G) * a, nb = add ? Math.min(255, B + b * a) : B + (b - B) * a;
    this.d[i] = (0xff000000 | (nb << 16) | (ng << 8) | nr) >>> 0;
  }
  private row(x0: number, x1: number, y: number, v: number, a: number, add: boolean) {
    if (y < 0 || y >= this.h) return;
    const from = Math.max(0, x0), to = Math.min(this.w, x1), o = y * this.w;
    if (a >= 1 && !add) { if (to > from) this.d.fill(v, o + from, o + to); return; }
    for (let x = from; x < to; x++) this.put(o + x, v, a, add);
  }
  copy(from: Px) { this.d.set(from.d); return this; }
  fill(c: string) { this.d.fill(ink(c)); return this; }
  dot(x: number, y: number, c: string, a = 1, add = false) { x = Math.floor(x); y = Math.floor(y); if (a > 0 && x >= 0 && y >= 0 && x < this.w && y < this.h) { if (a >= 1 && !add) this.d[y * this.w + x] = ink(c); else this.put(y * this.w + x, ink(c), a, add); } return this; }
  rect(x: number, y: number, w: number, h: number, c: string, a = 1, add = false) { if (a <= 0) return this; const v = ink(c), x0 = Math.round(x), x1 = Math.round(x + w), y1 = Math.min(this.h, Math.round(y + h)); for (let i = Math.max(0, Math.round(y)); i < y1; i++) this.row(x0, x1, i, v, a, add); return this; }
  /** A frame one pixel wide (or `t`). */
  box(x: number, y: number, w: number, h: number, c: string, t = 1, a = 1) { return this.rect(x, y, w, t, c, a).rect(x, y + h - t, w, t, c, a).rect(x, y + t, t, h - t * 2, c, a).rect(x + w - t, y + t, t, h - t * 2, c, a); }
  /** A pattern of whole pixels that covers the share `a` of the box. */
  mesh(x: number, y: number, w: number, h: number, c: string, a: number) { const v = ink(c), x0 = Math.max(0, Math.round(x)), x1 = Math.min(this.w, Math.round(x + w)), y1 = Math.min(this.h, Math.round(y + h)); for (let j = Math.max(0, Math.round(y)); j < y1; j++) for (let i = x0; i < x1; i++) if (BAYER[(j & 3) * 4 + (i & 3)] < a) this.d[j * this.w + i] = v; return this; }
  /** Top to bottom through the colours, in `n` steps with a pattern between two steps. `side` runs it left to right. */
  grad(x: number, y: number, w: number, h: number, stops: Stops, n = 14, side = false) {
    const pal = Array.from({ length: n + 1 }, (_, i) => { const k = i / n; let j = 0; while (j < stops.length - 2 && k > stops[j + 1][0]) j++; const [a, p] = stops[j], [b, q] = stops[Math.min(j + 1, stops.length - 1)]; return ink(blend(p, q, b === a ? 1 : Math.max(0, Math.min(1, (k - a) / (b - a))))); });
    x = Math.round(x); y = Math.round(y); w = Math.round(w); h = Math.round(h);
    const x1 = Math.min(this.w, x + w), y1 = Math.min(this.h, y + h), len = Math.max(1, (side ? w : h) - 1);
    for (let j = Math.max(0, y); j < y1; j++) for (let i = Math.max(0, x); i < x1; i++) this.d[j * this.w + i] = pal[Math.min(n, Math.floor(((side ? i - x : j - y) / len) * n + BAYER[(j & 3) * 4 + (i & 3)]))];
    return this;
  }
  sky(...stops: Stops) { return this.grad(0, 0, this.w, this.h, stops, 18); }
  line(x0: number, y0: number, x1: number, y1: number, c: string, t = 1, a = 1, add = false) {
    x0 = Math.round(x0); y0 = Math.round(y0); x1 = Math.round(x1); y1 = Math.round(y1);
    if (Math.abs(x0) + Math.abs(y0) + Math.abs(x1) + Math.abs(y1) > 20000) return this;
    const dx = Math.abs(x1 - x0), dy = -Math.abs(y1 - y0), sx = x0 < x1 ? 1 : -1, sy = y0 < y1 ? 1 : -1, o = t >> 1; let e = dx + dy;
    for (;;) { if (t === 1) this.dot(x0, y0, c, a, add); else this.rect(x0 - o, y0 - o, t, t, c, a, add); if (x0 === x1 && y0 === y1) return this; const e2 = 2 * e; if (e2 >= dy) { e += dy; x0 += sx; } if (e2 <= dx) { e += dx; y0 += sy; } }
  }
  path(pts: readonly Pt[], c: string, t = 1, a = 1, add = false) { for (let i = 1; i < pts.length; i++) this.line(pts[i - 1][0], pts[i - 1][1], pts[i][0], pts[i][1], c, t, a, add); return this; }
  /** A filled shape. `c` may pick a colour for each pixel. */
  poly(pts: readonly Pt[], c: string | ((x: number, y: number) => string), a = 1, add = false) {
    let top = Infinity, end = -Infinity; for (const [, y] of pts) { top = Math.min(top, y); end = Math.max(end, y); }
    const flat = typeof c === 'string' ? ink(c) : 0, xs: number[] = [];
    for (let y = Math.max(0, Math.floor(top)); y <= Math.min(this.h - 1, Math.ceil(end)); y++) {
      xs.length = 0; const m = y + 0.5;
      for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) { const [ax, ay] = pts[j], [bx, by] = pts[i]; if (ay <= m !== by <= m) xs.push(ax + ((m - ay) / (by - ay)) * (bx - ax)); }
      xs.sort((p, q) => p - q);
      for (let i = 0; i + 1 < xs.length; i += 2) { const x0 = Math.round(xs[i]), x1 = Math.round(xs[i + 1]); if (typeof c === 'string') this.row(x0, x1, y, flat, a, add); else for (let x = Math.max(0, x0); x < Math.min(this.w, x1); x++) this.dot(x, y, c(x, y), a, add); }
    }
    return this;
  }
  /** Light inside a shape: a pattern that thins out with the distance from (x, y). */
  beam(pts: readonly Pt[], x: number, y: number, len: number, c: string, a: number) {
    if (a <= 0.01) return this;
    const v = ink(c); let top = Infinity, end = -Infinity; for (const [, q] of pts) { top = Math.min(top, q); end = Math.max(end, q); }
    const xs: number[] = [];
    for (let j = Math.max(0, Math.floor(top)); j <= Math.min(this.h - 1, Math.ceil(end)); j++) {
      xs.length = 0; const m = j + 0.5;
      for (let i = 0, k = pts.length - 1; i < pts.length; k = i++) { const [ax, ay] = pts[k], [bx, by] = pts[i]; if (ay <= m !== by <= m) xs.push(ax + ((m - ay) / (by - ay)) * (bx - ax)); }
      xs.sort((p, q) => p - q);
      for (let i = 0; i + 1 < xs.length; i += 2) for (let q = Math.max(0, Math.round(xs[i])); q < Math.min(this.w, Math.round(xs[i + 1])); q++) this.soft(j * this.w + q, q, j, v, a * Math.max(0, 1 - Math.sqrt((q - x) * (q - x) + (j - y) * (j - y)) / len));
    }
    return this;
  }
  private soft(i: number, x: number, y: number, v: number, a: number) { const s = Math.floor(Math.min(1, a) * STEPS + BAYER[(y & 3) * 4 + (x & 3)]) / STEPS; if (s > 0) this.put(i, v, s, true); }
  ell(x: number, y: number, rx: number, ry: number, c: string, a = 1, add = false) {
    if (rx <= 0 || ry <= 0 || a <= 0) return this; const v = ink(c);
    for (let j = Math.max(0, Math.floor(y - ry)); j <= Math.min(this.h - 1, Math.ceil(y + ry)); j++) { const k = 1 - ((j + 0.5 - y) / ry) ** 2; if (k > 0) { const s = Math.sqrt(k) * rx; this.row(Math.round(x - s), Math.round(x + s), j, v, a, add); } }
    return this;
  }
  disc(x: number, y: number, r: number, c: string, a = 1, add = false) { return this.ell(x, y, r, r, c, a, add); }
  /** A round body lit from the top left through a row of colours, dark to light. */
  ball(x: number, y: number, r: number, ramp: readonly string[], ry = r) {
    for (let j = Math.max(0, Math.floor(y - ry)); j <= Math.min(this.h - 1, Math.ceil(y + ry)); j++) for (let i = Math.max(0, Math.floor(x - r)); i <= Math.min(this.w - 1, Math.ceil(x + r)); i++) {
      const u = (i + 0.5 - x) / r, q = (j + 0.5 - y) / ry; if (u * u + q * q > 1) continue;
      const l = Math.max(0, Math.min(1, 0.95 - Math.sqrt((u + 0.4) * (u + 0.4) + (q + 0.45) * (q + 0.45)) * 0.62));
      this.d[j * this.w + i] = ink(ramp[Math.min(ramp.length - 1, Math.floor(l * (ramp.length - 1) + BAYER[(j & 3) * 4 + (i & 3)]))]);
    }
    return this;
  }
  /** A circle line. `from` and `to` cut it to a part of the turn (0 to 1, from the right, clockwise). */
  ring(x: number, y: number, r: number, t: number, c: string, a = 1, squash = 1, add = false, from = 0, to = 1) {
    if (r <= 0 || a <= 0) return this; const v = ink(c), all = to - from >= 1, ri = Math.max(0, r - t), ry = r * squash, rj = Math.max(0.01, ry - Math.max(1, t * Math.max(squash, 0.5)));
    for (let j = Math.max(0, Math.floor(y - ry)); j <= Math.min(this.h - 1, Math.ceil(y + ry)); j++) {
      const q = j + 0.5 - y, k = 1 - (q / ry) ** 2; if (k <= 0) continue; const out = Math.sqrt(k) * r, n = 1 - (q / rj) ** 2, inn = n > 0 ? Math.sqrt(n) * ri : 0;
      const parts = inn > 0 ? [[Math.round(x - out), Math.min(Math.round(x - inn), Math.round(x))], [Math.max(Math.round(x + inn), Math.round(x)), Math.round(x + out)]] : [[Math.round(x - out), Math.round(x + out)]];
      for (const [p0, p1] of parts) { if (all) this.row(p0, p1, j, v, a, add); else for (let i = Math.max(0, p0); i < Math.min(this.w, p1); i++) { const g = (((Math.atan2(q / squash, i + 0.5 - x) / (Math.PI * 2)) % 1) + 1) % 1, f = ((from % 1) + 1) % 1, s = (g - f + 1) % 1; if (s < to - from) this.put(j * this.w + i, v, a, add); } }
    }
    return this;
  }
  /** Soft light added on top, as a pattern of pixels. */
  glow(x: number, y: number, r: number, c: string, a = 1, squash = 1) {
    if (a <= 0.02 || r < 1) return this; const v = ink(c), ry = r * squash;
    for (let j = Math.max(0, Math.floor(y - ry)); j <= Math.min(this.h - 1, Math.ceil(y + ry)); j++) { const q = ((j + 0.5 - y) / ry) ** 2; if (q >= 1) continue; for (let i = Math.max(0, Math.floor(x - r)); i <= Math.min(this.w - 1, Math.ceil(x + r)); i++) { const u = q + ((i + 0.5 - x) / r) ** 2; if (u < 1) { const k = 1 - Math.sqrt(u); this.soft(j * this.w + i, i, j, v, a * k * k); } } }
    return this;
  }
  /** Rays from a point, turning by `rot`. */
  rays(x: number, y: number, n: number, rot: number, len: number, c: string, a: number) {
    if (a <= 0.01) return this;
    for (let i = 0; i < n; i++) { const b = rot + (i / n) * Math.PI * 2, wd = Math.PI / n / 2; this.beam([[x, y], [x + Math.cos(b - wd) * len, y + Math.sin(b - wd) * len], [x + Math.cos(b + wd) * len, y + Math.sin(b + wd) * len]], x, y, len, c, a); }
    return this;
  }
  /** A picture written as rows of characters; anything not in `pal` is see-through. (x, y) is its top left corner. */
  spr(x: number, y: number, rows: readonly string[], pal: Record<string, string>, o: { flip?: boolean; k?: number; a?: number } = {}) {
    const k = o.k ?? 1; x = Math.round(x); y = Math.round(y);
    for (let j = 0; j < rows.length; j++) { const r = rows[j]; for (let i = 0; i < r.length; i++) { const c = pal[r[o.flip ? r.length - 1 - i : i]]; if (c) this.rect(x + i * k, y + j * k, k, k, c, o.a ?? 1); } }
    return this;
  }
  /** A four-pointed twinkle, `r` pixels long. */
  star(x: number, y: number, r: number, c = '#ffffff', a = 1) { r = Math.round(r); if (r < 0 || a <= 0) return this; this.dot(x, y, '#ffffff', a); for (let i = 1; i <= r; i++) { const f = a * (1 - (i - 1) / (r + 1)); this.dot(x + i, y, c, f).dot(x - i, y, c, f).dot(x, y + i, c, f).dot(x, y - i, c, f); } return this; }
  /** A square picture of `n` colours a side, turned, stretched and faded, never smoothed. `S` is its side on the grid. */
  image(px: Uint32Array, n: number, x: number, y: number, S: number, o: { rot?: number; sx?: number; sy?: number; a?: number; tone?: (v: number, gx: number, gy: number) => number } = {}) {
    const sx = o.sx ?? 1, sy = o.sy ?? 1, a = o.a ?? 1; if (a <= 0.01 || Math.abs(sx) < 0.01 || Math.abs(sy) < 0.01) return this;
    const cs = Math.cos(o.rot ?? 0), sn = Math.sin(o.rot ?? 0), W = S * Math.abs(sx) / 2, H = S * Math.abs(sy) / 2, ex = Math.abs(cs) * W + Math.abs(sn) * H, ey = Math.abs(sn) * W + Math.abs(cs) * H;
    if (!o.rot) { x = Math.round(x - W) + W; y = Math.round(y - H) + H; }
    for (let j = Math.max(0, Math.floor(y - ey)); j <= Math.min(this.h - 1, Math.ceil(y + ey)); j++) for (let i = Math.max(0, Math.floor(x - ex)); i <= Math.min(this.w - 1, Math.ceil(x + ex)); i++) {
      const u = i + 0.5 - x, q = j + 0.5 - y, gx = Math.floor(((u * cs + q * sn) / (S * sx) + 0.5) * n), gy = Math.floor(((q * cs - u * sn) / (S * sy) + 0.5) * n);
      if (gx < 0 || gy < 0 || gx >= n || gy >= n) continue;
      let v = px[gy * n + gx]; if (!v) continue; if (o.tone) v = o.tone(v, gx, gy); if (!v) continue;
      if (a >= 1) this.d[j * this.w + i] = v; else this.put(j * this.w + i, v, a, false);
    }
    return this;
  }
  /** Darkens from row `y` down to the bottom by up to `a`. */
  shade(y: number, a: number, c = '#050806') { const v = ink(c), y0 = Math.max(0, Math.round(y)); for (let j = y0; j < this.h; j++) { const k = Math.min(1, ((j - y0) / (this.h - y0)) * 1.9) * a; for (let i = 0; i < this.w; i++) this.put(j * this.w + i, v, Math.floor(k * 8 + BAYER[(j & 3) * 4 + (i & 3)]) / 8, false); } return this; }
}

/** The two NULL slashes, centred, `r` pixels high each way. */
export function nullMark(p: Px, x: number, y: number, r: number, c: string | ((x: number, y: number) => string), a = 1) { for (const d of [-0.5, 0.5]) p.poly([[x + (d - 0.5) * r, y + r], [x + (d + 0.12) * r, y - r], [x + (d + 0.5) * r, y - r], [x + (d - 0.12) * r, y + r]], c, a); return p; }
const DIGITS: Record<string, number[]> = { '0': [7, 5, 5, 5, 7], '1': [2, 6, 2, 2, 7], '2': [7, 1, 7, 4, 7], '3': [7, 1, 7, 1, 7], '4': [5, 5, 7, 1, 1], '5': [7, 4, 7, 1, 7], '6': [7, 4, 7, 5, 7], '7': [7, 1, 1, 2, 2], '8': [7, 5, 7, 5, 7], '9': [7, 5, 7, 1, 7] };
/** Small numbers, three wide and five high, `k` pixels to a cell. */
export function digits(p: Px, x: number, y: number, text: string, c: string, k = 1) {
  for (const ch of text) { (DIGITS[ch] ?? []).forEach((v, j) => { for (let i = 0; i < 3; i++) if (v & (4 >> i)) p.rect(x + i * k, y + j * k, k, k, c); }); x += 4 * k; }
  return p;
}

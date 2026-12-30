import type { Bar } from './bars';

/**
 * The match graph's candles (0.3.65): cut stones in pixel art, lit from the left. They are worked out cell by cell into a small picture
 * that is shown enlarged, so sixty of them cost one image a frame instead of tens of thousands of little squares.
 */
export const CELL = 2;
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
const rgb = (c: string): [number, number, number] => { const n = /^#[0-9a-f]{6}$/i.test(c) ? parseInt(c.slice(1), 16) : 0xbaff86; return [n >> 16, (n >> 8) & 255, n & 255]; };
const pack = (r: number, g: number, b: number, a = 255) => ((a << 24) | (b << 16) | (g << 8) | r) >>> 0;
/** Seven shades of a colour, dark to light. The dark ones are richer, not just dimmer, and the sixth is the colour itself. */
export function shades(color: string): number[] {
  const c = rgb(color).map((v) => v / 255), dark = [[0.15, 2.8, 0.03], [0.3, 2.8, 0.05], [0.45, 2.7, 0.07], [0.67, 2.4, 0.075], [0.86, 1.7, 0.05], [1, 1, 0]].map(([k, g, cool]) => pack(...(c.map((v, i) => Math.min(255, Math.round((v ** g * k + cool * (i === 2 ? 2.1 : 1)) * 255))) as [number, number, number])));
  return [...dark, pack(...(c.map((v) => Math.round((v + (1 - v) * 0.78) * 255)) as [number, number, number]))];
}
const kept = new Map<string, number[]>();
const shadesOf = (c: string) => { let r = kept.get(c); if (!r) { if (kept.size > 200) kept.clear(); kept.set(c, (r = shades(c))); } return r; };
const EDGE = pack(4, 7, 6);

/** A picture in cells, reused from frame to frame. */
export class Cells {
  w = 0; h = 0; px = new Uint32Array(0);
  private cv: HTMLCanvasElement | null = null; private img: ImageData | null = null;
  /** Start an empty picture for a plot of this size in screen pixels. */
  begin(width: number, height: number) {
    const w = Math.max(1, Math.ceil(width / CELL)), h = Math.max(1, Math.ceil(height / CELL));
    if (w !== this.w || h !== this.h) { this.w = w; this.h = h; this.px = new Uint32Array(w * h); this.img = null; } else this.px.fill(0);
  }
  private box(x: number, y: number, w: number, h: number, c: number) { const x0 = Math.max(0, x), x1 = Math.min(this.w, x + w), y1 = Math.min(this.h, y + h); if (x1 > x0) for (let r = Math.max(0, y); r < y1; r++) this.px.fill(c, r * this.w + x0, r * this.w + x1); }
  /** `gain`: 0 stands back, 1 is part of your trade, 2 is the bar that is still moving. */
  bar(b: Bar, color: string, gain: number) {
    const R = shadesOf(color), w = Math.max(1, Math.round(b.w / CELL)), x0 = Math.round(b.x / CELL - w / 2), top = Math.round(Math.min(b.open, b.close) / CELL), h = Math.max(2, Math.round(Math.abs(b.open - b.close) / CELL)), mid = x0 + Math.floor(w / 2);
    const tone = (v: number) => R[v < 0 ? 0 : v > 6 ? 6 : Math.round(v)], base = 2.45 + gain * 0.95, hi = Math.round(b.high / CELL), lo = Math.round(b.low / CELL), fine = w >= 5;
    for (const [y, n] of [[hi, top - hi], [top + h, lo - top - h]]) if (n > 0) { if (fine) this.box(mid - 1, y, 3, n, EDGE); this.box(mid, y, 1, n, tone(base + 0.6)); this.box(mid, y === hi ? y : y + n - 1, 1, 1, tone(base + 2)); }
    if (!fine) { this.box(x0, top, w, h, tone(base + 0.6)); return; }
    this.box(x0 - 1, top - 1, w + 2, h + 2, EDGE);
    const c = Math.floor(w / 2);
    for (let y = Math.max(0, -top); y < h && top + y < this.h; y++) for (let x = 0; x < w; x++) {
      const X = x0 + x; if (X < 0 || X >= this.w) continue;
      let v = base + (x === 0 ? 1.1 : x === w - 1 ? -1.3 : x === w - 2 ? -0.5 : x === 1 ? 0.25 : 0) + 0.55 - (y / Math.max(1, h - 1)) * 1.5 + (BAYER[(y & 3) * 4 + (x & 3)] / 16 - 0.5) * 0.5;
      if (y === 0) v = base + 2.1 - (x === w - 1 ? 1 : 0); else if (y === h - 1) v = base - 1.3;
      else if (h > 7 && x === 2 && y < 2 + h * 0.34) v = base + 1.7;
      // A tall bar shows its facets, and a bright seam once it is part of your trade.
      if (h > 12 && x > 1 && x < w - 2 && y > 1 && y < h - 2) { const f = (y + Math.abs(x - c) * 2) % 14; if (f < 1) v += 1.3; else if (f > 11) v -= 0.6; if (x === c && gain >= 0.9) v += 0.9; }
      this.px[(top + y) * this.w + X] = tone(v);
    }
  }
  /** Volume as a stack of lamps standing on the floor, `k` 0 to 1 of the tallest. */
  lamps(x: number, w: number, foot: number, k: number, color: string) {
    const R = shadesOf(color), n = Math.max(1, Math.round(k * 13)), W = Math.max(1, Math.round(w / CELL)), x0 = Math.round(x / CELL - W / 2), y0 = Math.round(foot / CELL);
    for (let j = 0; j < n; j++) this.box(x0, y0 - 3 - j * 3, W, 2, ((R[j === n - 1 ? 5 : 3] & 0xffffff) | (Math.round(70 + 110 * (j / 13)) << 24)) >>> 0);
  }
  paint(ctx: CanvasRenderingContext2D) {
    this.cv ??= document.createElement('canvas');
    if (!this.img) { this.cv.width = this.w; this.cv.height = this.h; this.img = new ImageData(new Uint8ClampedArray(this.px.buffer as ArrayBuffer), this.w, this.h); }
    this.cv.getContext('2d')!.putImageData(this.img, 0, 0);
    const smooth = ctx.imageSmoothingEnabled; ctx.imageSmoothingEnabled = false; ctx.drawImage(this.cv, 0, 0, this.w * CELL, this.h * CELL); ctx.imageSmoothingEnabled = smooth;
  }
}

const rgba = (c: string, a: number) => { const [r, g, b] = rgb(c); return `rgba(${r},${g},${b},${a})`; };
/** Light round the bars of your trade and on the land under the price, with a ridge along its top. `pts` are the closes. */
export function drawLand(ctx: CanvasRenderingContext2D, pts: Array<[number, number]>, step: number, foot: number, color: string) {
  if (pts.length < 2) return;
  const [x0] = pts[0], [x1] = pts[pts.length - 1], high = Math.min(...pts.map((p) => p[1]));
  const line = () => { ctx.beginPath(); pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); };
  let g = ctx.createLinearGradient(0, high, 0, foot); g.addColorStop(0, rgba(color, 0.24)); g.addColorStop(0.6, rgba(color, 0.07)); g.addColorStop(1, rgba(color, 0));
  ctx.beginPath(); ctx.moveTo(x0 - step / 2, foot); for (const [x, y] of pts) { ctx.lineTo(x - step / 2, y); ctx.lineTo(x + step / 2, y); } ctx.lineTo(x1 + step / 2, foot); ctx.closePath(); ctx.fillStyle = g; ctx.fill();
  // Past the last bar the land thins out in steps, so it has no wall at the end.
  const [, y1] = pts[pts.length - 1], solid = ctx.globalAlpha; for (let i = 0; i < 7; i++) { ctx.globalAlpha = solid * (1 - (i + 1) / 8); ctx.fillRect(x1 + step / 2 + i * 8, y1, 8, foot - y1); } ctx.globalAlpha = solid;
  const was = ctx.globalCompositeOperation; ctx.globalCompositeOperation = 'lighter';
  for (const [w, a] of [[8, 0.15], [2, 0.65]]) { g = ctx.createLinearGradient(x0, 0, x1, 0); g.addColorStop(0, rgba(color, a * 0.15)); g.addColorStop(0.5, rgba(color, a * 0.4)); g.addColorStop(1, rgba(color, a)); ctx.strokeStyle = g; ctx.lineWidth = w; line(); ctx.stroke(); }
  ctx.globalCompositeOperation = was; ctx.lineWidth = 1;
}
/** The glow a bar of your trade gives off. */
export function drawHalo(ctx: CanvasRenderingContext2D, b: Bar, color: string, size: number) {
  const top = Math.min(b.open, b.close), h = Math.max(4, Math.abs(b.open - b.close));
  for (const [d, a] of [[size * 0.8, 0.08], [size * 0.32, 0.17]]) { ctx.fillStyle = rgba(color, a); ctx.fillRect(b.x - b.w / 2 - d, top - d, b.w + d * 2, h + d * 2); }
}
/** The hot edge of the moving bar and the bright line from it to the price scale. */
export function drawHead(ctx: CanvasRenderingContext2D, x: number, w: number, y: number, right: number, color: string, size = 1) {
  const Y = Math.round(y / CELL) * CELL, g = ctx.createLinearGradient(x, 0, right, 0); g.addColorStop(0, rgba(color, 1)); g.addColorStop(1, rgba(color, 0.45));
  ctx.fillStyle = rgba(color, 0.13); ctx.fillRect(x, Y - 7 * size, right - x, 14 * size); ctx.fillStyle = g; ctx.fillRect(x, Y - size, right - x, 2 * size);
  ctx.fillStyle = rgba(color, 0.4); ctx.fillRect(x - w / 2 - 4, Y - 4 * size, w + 8, 8 * size); ctx.fillStyle = '#ffffff'; ctx.fillRect(x - w / 2 - 2, Y - 2 * size, w + 4, 4 * size);
}

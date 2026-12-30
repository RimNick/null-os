import type { Bar } from './bars';

/**
 * The match graph's candles (0.3.65): plain solid blocks. What they have to say they say by moving: a new one snaps into place, a finished
 * one flashes, and light runs through the bars of your trade.
 */
export const CELL = 2;
const rgb = (c: string): [number, number, number] => { const n = /^#[0-9a-f]{6}$/i.test(c) ? parseInt(c.slice(1), 16) : 0xbaff86; return [n >> 16, (n >> 8) & 255, n & 255]; };
const toward = (c: string, to: [number, number, number], k: number) => { const a = rgb(c); return `rgb(${a.map((v, i) => Math.round(v + (to[i] - v) * k)).join(',')})`; };

/** How long a turn of the bars takes to settle, how long light takes to run through your trade, and how often it sets off (ms). */
export const TURN_MS = 480, RUN_MS = 850, RUN_EVERY = 2600;
/** Width of a new bar: from nothing, a little too wide, then right. */
export const snap = (ms: number) => { if (ms >= 260) return 1; if (ms <= 0) return 0; const k = ms / 260 - 1; return 1 + 3.2 * k * k * k + 2.2 * k * k; };
/** Brightness of the bar that has just finished, 1 to 0. */
export const flash = (ms: number) => (ms < 0 || ms >= TURN_MS ? 0 : (1 - ms / TURN_MS) ** 2);
/** Light on bar `i` of your trade's `n`, `ms` after you got in. The first run waits a moment, so it does not drown in the burst. */
export const run = (i: number, n: number, ms: number) => { const t = ms - 900; if (t < 0 || n < 2) return 0; const at = ((t % RUN_EVERY) / RUN_MS) * (n + 3) - 1.5; return Math.exp(-((i - at) ** 2) / 1.6); };
/** Whether light is running now, so that the graph keeps drawing. */
export const running = (ms: number) => ms >= 900 && (ms - 900) % RUN_EVERY < RUN_MS + 60;

/** One candle. `back` 0 to 1: how far it stands back. `white` 0 to 1: how brightly it is lit. `wide` 1 is its own width. `ring` 0 to 1: a frame of light leaving it. */
export function drawBlock(ctx: CanvasRenderingContext2D, b: Bar, color: string, o: { back: number; white: number; wide: number; ring: number }) {
  const w = Math.max(1, Math.round(b.w * o.wide)), x = Math.round(b.x - w / 2), top = Math.round(Math.min(b.open, b.close)), h = Math.max(3, Math.round(Math.abs(b.open - b.close))), wick = b.w > 26 ? 3 : 2, m = Math.round(b.x - wick / 2);
  ctx.fillStyle = o.white > 0.01 ? toward(color, [255, 255, 255], Math.min(0.9, o.white)) : o.back > 0 ? toward(color, [10, 16, 12], o.back * 0.72) : color;
  if (b.high < top) ctx.fillRect(m, b.high, wick, top - b.high);
  if (b.low > top + h) ctx.fillRect(m, top + h, wick, b.low - top - h);
  ctx.fillRect(x, top, w, h);
  if (o.ring > 0.01) { const d = Math.round(3 + (1 - o.ring) * 11); ctx.strokeStyle = rgba(color, o.ring * 0.75); ctx.lineWidth = 2; ctx.strokeRect(x - d, top - d, w + d * 2, h + d * 2); ctx.lineWidth = 1; }
}
/** How much was traded, as low quiet blocks on the floor, `k` 0 to 1 of the most. */
export function drawVolume(ctx: CanvasRenderingContext2D, x: number, w: number, foot: number, k: number, color: string, most: number) { const h = Math.max(2, Math.round(k * most)); ctx.fillStyle = rgba(color, 0.28); ctx.fillRect(Math.round(x - w / 2), foot - h, w, h); }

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

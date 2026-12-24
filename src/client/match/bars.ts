export type BarColors = { up: string; down: string };
export type Bar = { x: number; w: number; open: number; close: number; high: number; low: number; up: boolean };

/** One bar of the match chart: solid and square, green going up, red going down. `open`, `close`, `high` and `low` are heights on the canvas. */
export function drawBar(ctx: CanvasRenderingContext2D, b: Bar, c: BarColors) {
  const top = Math.min(b.open, b.close), h = Math.max(2.5, Math.abs(b.open - b.close)), wick = Math.max(1.5, Math.round(b.w / 7));
  ctx.fillStyle = b.up ? c.up : c.down;
  ctx.fillRect(b.x - wick / 2, b.high, wick, Math.max(0, top - b.high));
  ctx.fillRect(b.x - wick / 2, top + h, wick, Math.max(0, b.low - top - h));
  ctx.fillRect(b.x - b.w / 2, top, b.w, h);
}

const STROKES = [[9, 0, 0.14], [4, 0, 1], [1.6, 0.75, 1]];

/** One colour along the tube: where (0 at its start, 1 at the live price) and how strong. `color` gets how much white to mix in. */
export type TubeStop = { at: number; color: (white: number) => string };
/**
 * The neon tube lying on the tops of the bars, ending at the live price. `tops` are the heights of the bars' upper ends.
 * One path in three strokes and no blur, so it costs next to nothing.
 */
export function drawTube(ctx: CanvasRenderingContext2D, xs: number[], tops: number[], end: { x: number; y: number }, barW: number, stops: TubeStop[], size: number) {
  const n = tops.length - 1;
  if (n < 1) return;
  // Flat along the top of each bar, and an even bend from one bar to the next.
  const path = new Path2D(), half = barW / 2, up = 1.5 * size;
  path.moveTo(xs[0] - half, tops[0] - up);
  for (let k = 0; k < n; k++) {
    const last = k === n - 1, a = xs[k] + half * 0.5, b = last ? end.x : xs[k + 1] - half * 0.5, ya = tops[k] - up, yb = last ? end.y : tops[k + 1] - up, mid = (a + b) / 2;
    path.lineTo(a, ya); path.bezierCurveTo(mid, ya, mid, yb, b, yb);
  }
  ctx.save();
  ctx.lineJoin = ctx.lineCap = 'round';
  const alpha = ctx.globalAlpha;
  for (const [w, white, strength] of STROKES) {
    const g = ctx.createLinearGradient(xs[0], 0, end.x, 0);
    for (const s of stops) g.addColorStop(Math.max(0, Math.min(1, s.at)), s.color(white));
    ctx.globalAlpha = alpha * strength; ctx.lineWidth = w * size; ctx.strokeStyle = g; ctx.stroke(path);
  }
  ctx.restore();
}

/** The live price: a bright neon edge lying across the moving bar, with a little of its light falling on the bar. */
export function drawEdge(ctx: CanvasRenderingContext2D, x0: number, x1: number, y: number, color: (white: number, a: number) => string, size: number) {
  ctx.save();
  ctx.lineCap = 'round';
  for (const [w, white, strength] of [[17, 0, 0.1], ...STROKES.map(([a, b, c]) => [a * 1.35, b && 1, c * (c < 1 ? 1.6 : 1)])]) {
    ctx.lineWidth = w * size; ctx.strokeStyle = color(white, strength);
    ctx.beginPath(); ctx.moveTo(x0, y); ctx.lineTo(x1, y); ctx.stroke();
  }
  ctx.restore();
}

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

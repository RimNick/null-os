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

/** The bars the wall runs along: their middles, the heights of their upper ends, and their width. The last one is the live bar. */
export type WallPath = { xs: number[]; tops: number[]; barW: number };
/** The light at one bar: its colour with `white` mixed in, and how strong it is (0 to 1). */
export type WallLight = { color: (white: number, alpha: number) => string; power: number };
export const wallEnd = (p: WallPath) => p.xs[p.xs.length - 1] + p.barW / 2;
/** Height of the wall under its bright edge, before scaling. */
export const WALL = 104;
/** The most of the chart's height a wall may take, so small charts are not filled by it. */
export const WALL_SHARE = 0.3;

/**
 * The trail of a light cycle: an upright wall of light behind the bars, with a bright square-cornered edge along their tops.
 * Draw it before the bars, so they stay solid in front of it. No curves and no blur. `until` cuts it off at an x on the way.
 */
export function drawWall(ctx: CanvasRenderingContext2D, p: WallPath, light: (i: number) => WallLight, size: number, height = WALL * size, until = wallEnd(p)) {
  const n = p.xs.length, end = Math.min(until, wallEnd(p)), up = 1.5 * size;
  if (n < 2) return;
  // Whole pixels between the panels, or they would show a seam.
  const from = (i: number) => Math.round(i === 0 ? p.xs[0] - p.barW / 2 : (p.xs[i - 1] + p.xs[i]) / 2);
  const x0 = from(0), lights = p.xs.map((_, i) => light(i));
  if (end <= x0) return;
  ctx.save();
  for (let i = 0; i < n && from(i) < end; i++) {
    const a = from(i), b = Math.min(i === n - 1 ? end : from(i + 1), end), top = p.tops[i] - up, { color, power } = lights[i];
    if (power <= 0.01) continue;
    // Reaches down to the panel next to it, so a steep climb has no holes.
    const foot = Math.max(top + height, p.tops[i - 1] ?? 0, p.tops[i + 1] ?? 0);
    const g = ctx.createLinearGradient(0, top, 0, foot);
    g.addColorStop(0, color(0.1, 0.55 * power)); g.addColorStop(0.4, color(0, 0.3 * power)); g.addColorStop(1, color(0, 0.08 * power));
    ctx.fillStyle = g; ctx.fillRect(a, top, b - a, foot - top);
  }
  const path = new Path2D();
  path.moveTo(x0, p.tops[0] - up);
  for (let i = 1; i < n && from(i) < end; i++) { path.lineTo(from(i), p.tops[i - 1] - up); path.lineTo(from(i), p.tops[i] - up); }
  let last = 0;
  while (last < n - 1 && from(last + 1) < end) last++;
  path.lineTo(end, p.tops[last] - up);
  ctx.lineJoin = 'miter'; ctx.lineCap = 'butt';
  const span = end - x0, base = ctx.globalAlpha;
  for (const [w, white, strength] of STROKES) {
    const g = ctx.createLinearGradient(x0, 0, end, 0);
    for (let i = 0; i <= last; i++) g.addColorStop(Math.max(0, Math.min(1, (p.xs[i] - x0) / span)), lights[i].color(white, lights[i].power));
    ctx.globalAlpha = base * strength; ctx.lineWidth = w * size; ctx.strokeStyle = g; ctx.stroke(path);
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

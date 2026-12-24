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

/** A light at one place: its colour with `white` mixed in, and how strong it is (0 to 1). */
export type Light = { color: (white: number, alpha: number) => string; power: number };

/** Strength down the block, from its top edge to its foot, and out from its sides: taken from the owner's reference picture. */
const BODY = [[0, 1], [0.5, 0.95], [0.66, 0.76], [0.76, 0.56], [0.86, 0.34], [1, 0.03]];
const HALO = 7;
/** How far the soft light around a block reaches, for its size. */
export const haloOf = (h: number) => Math.min(20, h * 0.3);

/**
 * The block of light at the price: a white-hot flat top, solid colour under it that is gone a short way down, straight sides and a
 * tight soft edge. `x` is its left side and `y` its top. The soft edge is a few rounded boxes on top of each other, so there is no blur.
 */
export function drawBlock(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, { color, power }: Light, body = 0) {
  if (power <= 0.01 || w <= 0) return;
  const reach = haloOf(h);
  ctx.save();
  ctx.fillStyle = color(0, 0.075 * power);
  for (let i = 1; i <= HALO; i++) { const r = (reach * i) / HALO; ctx.beginPath(); ctx.roundRect(x - r, y - r, w + r * 2, h * 0.86 + r * 1.5, r); ctx.fill(); }
  const g = ctx.createLinearGradient(0, y, 0, y + h);
  for (const [at, k] of BODY) g.addColorStop(at, color(body, k * power));
  ctx.fillStyle = g; ctx.fillRect(x, y, w, h);
  const line = Math.max(2, Math.round(h * 0.075));
  ctx.fillStyle = color(1, Math.min(1, power * 1.25)); ctx.fillRect(x, y - line / 2, w, line);
  ctx.restore();
}

/** Where the light has been: the middles of the bars, the heights of their upper ends, and their width. */
export type LightPath = { xs: number[]; tops: number[]; barW: number };

/** What the block leaves behind as it moves on: on each bar a short, fading piece of itself. Straight pieces, never a line that winds along. */
export function drawEchoes(ctx: CanvasRenderingContext2D, p: LightPath, light: (i: number) => Light, h: number) {
  ctx.save();
  for (let i = 0; i < p.xs.length; i++) {
    const { color, power } = light(i);
    if (power <= 0.01) continue;
    const x = p.xs[i] - p.barW / 2 - 1, w = p.barW + 2, y = p.tops[i], g = ctx.createLinearGradient(0, y, 0, y + h);
    g.addColorStop(0, color(0, 0.8 * power)); g.addColorStop(1, color(0, 0));
    ctx.fillStyle = g; ctx.fillRect(x, y, w, h);
    ctx.fillStyle = color(0.6, power); ctx.fillRect(x, y - 2, w, 2);
  }
  ctx.restore();
}

/** The older path: one thin, dim, straight-edged line. */
export function drawThread(ctx: CanvasRenderingContext2D, points: Array<[number, number]>, color: string, width: number) {
  if (points.length < 2) return;
  ctx.save();
  ctx.lineJoin = 'miter'; ctx.lineWidth = width; ctx.strokeStyle = color;
  ctx.beginPath(); points.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); ctx.stroke();
  ctx.restore();
}

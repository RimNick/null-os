import type { Rarity } from '../../core/scoring/rarity';
import { drawBlock, drawEchoes, haloOf, type LightPath } from './bars';

/**
 * The rarity trail: after a sale the block of light takes the colour of the trade's rarity, races along the bars like a light cycle
 * and comes to rest at the price you sold at, where it shines and burns out. What it leaves on the bars fades from the oldest end.
 * It is drawn behind the bars, so they stay green and red and nothing is hidden. Colour stays on the block, the pieces it leaves and
 * its sparks: no glow over the chart, no tint on the bars.
 * The picture depends only on the path, the rarity and the time, so nothing has to be kept from frame to frame.
 */
export type TrailLook = {
  color: string;
  /** Bars it reaches back from the sale. */
  bars: number;
  /** From the first spark until it is gone. */
  ms: number;
  /** Size of the block against the live one. */
  size: number;
  /** Strength of the light, 0 to 1. */
  light: number;
  /** How white the middle of the block is, 0 to 1. Its top edge is always white. */
  core: number;
  sparks: number;
  /** Times it flares up again once it is there. */
  waves: number;
};
export const TRAIL_LOOKS: Record<Rarity, TrailLook> = {
  common: { color: '#A0A8B0', bars: 8, ms: 900, size: 0.8, light: 0.8, core: 0, sparks: 0, waves: 0 },
  uncommon: { color: '#00FF88', bars: 14, ms: 1300, size: 0.88, light: 0.86, core: 0, sparks: 14, waves: 0 },
  rare: { color: '#00F0FF', bars: 22, ms: 1800, size: 0.96, light: 0.92, core: 0.05, sparks: 32, waves: 1 },
  epic: { color: '#BD45FF', bars: 32, ms: 2400, size: 1.06, light: 0.95, core: 0.08, sparks: 60, waves: 1 },
  legendary: { color: '#FF9D35', bars: 44, ms: 3200, size: 1.18, light: 0.98, core: 0.12, sparks: 100, waves: 2 },
  mythic: { color: '#FF247C', bars: 60, ms: 4200, size: 1.32, light: 1, core: 0.75, sparks: 160, waves: 3 },
};

/** The bars up to the sale, the price it was sold at and the size of the live block of light. */
export type TrailPath = LightPath & { y: number; block: { w: number; h: number } };

/** No spark gets further above the light than this, so the candles around it stay readable. */
export const SPARK_REACH = 46;

const clamp = (v: number) => Math.max(0, Math.min(1, v));
const smooth = (v: number) => { const t = clamp(v); return t * t * (3 - 2 * t); };
const hex = (a: number) => Math.round(clamp(a) * 255).toString(16).padStart(2, '0');
const whiter = (c: string, k: number) => `#${[1, 3, 5].map((i) => { const v = parseInt(c.slice(i, i + 2), 16); return Math.round(v + (255 - v) * clamp(k)).toString(16).padStart(2, '0'); }).join('')}`;
/** The same "random" number for the same spark on every frame. */
const roll = (i: number, salt: number) => { const v = Math.sin(i * 127.1 + salt * 311.7) * 43758.5453; return v - Math.floor(v); };

/** Where the trail is `t` ms in, along the path from 0 (its far end) to 1 (the sale): the head races there, then the tail follows. */
export function trailAt(look: TrailLook, t: number) {
  const run = Math.min(700, look.ms * 0.34), k = clamp((t - run) / (look.ms - run));
  return { run, head: 1 - (1 - clamp(t / run)) ** 2.4, tail: 0.94 * k ** 1.5, power: look.light * (1 - smooth((k - 0.45) / 0.55)), after: k };
}

/** The bar at `x`. */
function barAt(p: LightPath, x: number) {
  let i = 0;
  while (i < p.xs.length - 1 && x >= (p.xs[i] + p.xs[i + 1]) / 2) i++;
  return i;
}

/**
 * Draws one moment. `calm` leaves out the sparks and flares; `still` also leaves out all movement, so the light only fades.
 * Returns the box it drew in (x, y, width, height), so the caller can wipe just that, or null when there was nothing to draw.
 */
export function drawRarityTrail(ctx: CanvasRenderingContext2D, p: TrailPath, look: TrailLook, t: number, scale = 1, calm = false, still = false): [number, number, number, number] | null {
  const n = p.xs.length - 1;
  if (n < 1 || t < 0 || t >= look.ms) return null;
  const { run, head, tail, power, after } = trailAt(look, t);
  const h = still ? 1 : head, q = still ? 0 : tail, quiet = calm || still;
  const w = p.block.w * Math.min(1.12, look.size), tall = p.block.h * look.size;
  // The front of the block runs from the first bar to its place just past the sale.
  const x0 = p.xs[0] - p.barW / 2, stop = p.xs[n] + p.barW / 2, span = stop + w - x0, front = x0 + span * h;
  const color = (white: number, a: number) => whiter(look.color, white) + hex(a);
  let flare = 0;
  if (!quiet) for (let i = 0; i < look.waves; i++) flare = Math.max(flare, 1 - Math.abs(after - 0.1 - i * 0.17) / 0.07);
  ctx.save();
  drawEchoes(ctx, p, (i) => {
    const s = (p.xs[i] - x0) / span;
    return { color, power: p.xs[i] > front ? 0 : 0.75 * power * clamp((s - q) / 0.4) };
  }, tall * 0.7);
  const y = front >= stop ? p.y : p.tops[barAt(p, front)];
  drawBlock(ctx, front - w, y, w, tall, { color, power }, Math.max(look.core * 0.5, flare * 0.55));
  if (look.core > 0.5) { // white-hot inside
    const g = ctx.createLinearGradient(0, y, 0, y + tall * 0.6);
    g.addColorStop(0, color(1, 0.9 * power)); g.addColorStop(1, color(1, 0));
    ctx.fillStyle = g; ctx.fillRect(front - w, y, w, tall * 0.6);
  }
  // Sparks rise straight up: a third are struck on the way, the rest leave the top of the block while it burns.
  if (!quiet) for (let i = 0; i < look.sparks; i++) {
    const early = i % 3 === 0, s = roll(i, 1);
    const life = 420 + 520 * roll(i, 2), born = early ? run * (1 - (1 - s) ** (1 / 2.4)) : run + (look.ms - run - life) * 0.75 * roll(i, 3);
    const k = (t - born) / life;
    if (k <= 0 || k >= 1) continue;
    const sx = early ? x0 + span * s : stop + w * s, from = early && sx < stop ? p.tops[barAt(p, sx)] : p.y;
    const py = from - 3 * scale - (6 + (SPARK_REACH - 16) * roll(i, 6)) * (1 - (1 - k) ** 2);
    const d = (1.3 + 1.1 * roll(i, 7)) * Math.sqrt(scale * look.size), long = d * (1 + 2.5 * (1 - k));
    ctx.fillStyle = whiter(look.color, i % 3 ? 0.15 : 0.75) + hex(look.light * (1 - k ** 2));
    ctx.fillRect(sx - d / 2, py - long / 2, d, long);
  }
  ctx.restore();
  const m = Math.max(SPARK_REACH + 12, haloOf(tall) + 4), top = Math.min(p.y, ...p.tops) - m, left = x0 - w - m;
  return [left, top, stop + w + m - left, Math.max(p.y, ...p.tops) + tall + m - top];
}

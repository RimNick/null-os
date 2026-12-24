import type { Rarity } from '../../core/scoring/rarity';
import { drawWall, WALL, wallEnd, type WallPath } from './bars';

/**
 * The rarity trail: after a sale a light cycle in the colour of the trade's rarity races along the bars to the sale and leaves an
 * upright wall of light behind it, which burns out from its oldest end. It is drawn behind the bars, so they stay green and red
 * and nothing is hidden. Colour stays on the wall and its sparks: no glow over the chart, no tint on the bars.
 * The picture depends only on the path, the rarity and the time, so nothing has to be kept from frame to frame.
 */
export type TrailLook = {
  color: string;
  /** Bars it reaches back from the sale. */
  bars: number;
  /** From the first spark until it is gone. */
  ms: number;
  /** Thickness of the bright edge against the live trail's. */
  size: number;
  /** Height of the wall against the live trail's. */
  tall: number;
  /** Strength of the light, 0 to 1. */
  light: number;
  /** How white the bright edge is, 0 to 1. */
  core: number;
  sparks: number;
  /** Waves of light that follow the first one. */
  waves: number;
};
export const TRAIL_LOOKS: Record<Rarity, TrailLook> = {
  common: { color: '#A0A8B0', bars: 8, ms: 900, size: 0.95, tall: 0.7, light: 0.6, core: 0.3, sparks: 0, waves: 0 },
  uncommon: { color: '#00FF88', bars: 14, ms: 1300, size: 1.05, tall: 0.85, light: 0.75, core: 0.4, sparks: 14, waves: 0 },
  rare: { color: '#00F0FF', bars: 22, ms: 1800, size: 1.15, tall: 1, light: 0.85, core: 0.5, sparks: 32, waves: 1 },
  epic: { color: '#BD45FF', bars: 32, ms: 2400, size: 1.3, tall: 1.2, light: 0.92, core: 0.5, sparks: 60, waves: 1 },
  legendary: { color: '#FF9D35', bars: 44, ms: 3200, size: 1.45, tall: 1.45, light: 0.97, core: 0.6, sparks: 100, waves: 2 },
  mythic: { color: '#FF247C', bars: 60, ms: 4200, size: 1.65, tall: 1.75, light: 1, core: 1, sparks: 160, waves: 3 },
};

/** No spark gets further above the bright edge than this, so the candles around it stay readable. */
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

/** The bar whose panel lies at `x`. */
function panelAt(p: WallPath, x: number) {
  let i = 0;
  while (i < p.xs.length - 1 && x >= (p.xs[i] + p.xs[i + 1]) / 2) i++;
  return i;
}

/**
 * Draws one moment. `calm` leaves out the sparks and waves; `still` also leaves out all movement, so the wall only fades.
 * `tallest` caps the wall's height.
 * Returns the box it drew in (x, y, width, height), so the caller can wipe just that, or null when there was nothing to draw.
 */
export function drawRarityTrail(ctx: CanvasRenderingContext2D, p: WallPath, look: TrailLook, t: number, scale = 1, calm = false, still = false, tallest = Infinity): [number, number, number, number] | null {
  if (p.xs.length < 2 || t < 0 || t >= look.ms) return null;
  const { run, head, tail, power, after } = trailAt(look, t);
  const h = still ? 1 : head, q = still ? 0 : tail, x0 = p.xs[0] - p.barW / 2, span = wallEnd(p) - x0;
  const quiet = calm || still, size = look.size * scale, height = Math.min(WALL * look.tall * scale, tallest);
  /** The waves: upright bands of light that run through the wall to the sale. */
  const wave = (s: number) => {
    let w = 0;
    if (!quiet) for (let i = 0; i < look.waves; i++) { const at = (after * 1.5 - i * 0.24) * 1.15; if (at > 0 && at < 1.15) w = Math.max(w, 1 - Math.abs(s - at) / 0.07); }
    return w;
  };
  ctx.save();
  drawWall(ctx, p, (i) => {
    const s = clamp((p.xs[i] - x0) / span), w = wave(s);
    return {
      power: power * clamp((s - q) / 0.35) * (0.6 + 0.4 * clamp(1 - (h - s) * 1.4)) * (1 + 0.7 * w),
      color: (white, a) => whiter(look.color, white > 0.5 ? Math.max(look.core, w) : white + w * 0.3) + hex(a),
    };
  }, size, height, x0 + span * h);
  // The cycle itself: one upright stroke of light at the front of the wall, gone soon after it arrives.
  const cycle = still ? 0 : power * (1 - smooth(after * 3));
  if (cycle > 0) {
    const hx = x0 + span * h, top = p.tops[panelAt(p, hx)] - 1.5 * size, g = ctx.createLinearGradient(0, top, 0, top + height);
    const c = whiter(look.color, Math.max(0.6, look.core));
    g.addColorStop(0, c + hex(cycle)); g.addColorStop(1, look.color + hex(0));
    ctx.fillStyle = g; ctx.fillRect(hx - 1.5 * size, top - 3 * size, 3 * size, height + 3 * size);
  }
  // Sparks rise straight up from the edge: a third are struck by the cycle on its way, the rest while the wall burns.
  if (!quiet) for (let i = 0; i < look.sparks; i++) {
    const early = i % 3 === 0, s = early ? roll(i, 1) : 0.35 + 0.65 * roll(i, 1);
    const life = 420 + 520 * roll(i, 2), born = early ? run * (1 - (1 - s) ** (1 / 2.4)) : run + (look.ms - run - life) * 0.75 * roll(i, 3);
    const k = (t - born) / life;
    if (k <= 0 || k >= 1) continue;
    const sx = x0 + span * s, py = p.tops[panelAt(p, sx)] - 2 * size - (6 + (SPARK_REACH - 16) * roll(i, 6)) * (1 - (1 - k) ** 2);
    const w = (1.2 + 1.1 * roll(i, 7)) * Math.sqrt(size), tall = w * (1 + 2.5 * (1 - k));
    ctx.fillStyle = whiter(look.color, i % 3 ? 0.15 : Math.max(0.7, look.core)) + hex(look.light * (1 - k ** 2));
    ctx.fillRect(sx - w / 2, py - tall / 2, w, tall);
  }
  ctx.restore();
  const m = SPARK_REACH + 12, lowest = Math.max(...p.tops), top = Math.min(...p.tops) - m, left = x0 - m;
  return [left, top, span + 2 * m, lowest + height + m - top];
}

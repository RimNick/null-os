import type { Rarity } from '../../core/scoring/rarity';
import { drawTube, type TubeStop } from './bars';

/**
 * The rarity trail: after a sale, energy in the colour of the trade's rarity runs along the neon on the bars, up to the sale,
 * and burns out towards it. It is drawn over the green and red neon, which never changes, so when it fades that is simply what is
 * left. Colour stays on the line and its sparks: no glow over the chart, no tint on the bars.
 * The picture depends only on the path, the rarity and the time, so nothing has to be kept from frame to frame.
 */
export type TrailLook = {
  color: string;
  /** Bars it reaches back from the sale. */
  bars: number;
  /** From the first spark until it is gone. */
  ms: number;
  /** Thickness against the ordinary neon. */
  size: number;
  /** Strength of the light, 0 to 1. */
  light: number;
  /** How white the middle of the line is, 0 to 1. */
  core: number;
  sparks: number;
  /** Waves of light that follow the first one. */
  waves: number;
};
export const TRAIL_LOOKS: Record<Rarity, TrailLook> = {
  common: { color: '#A0A8B0', bars: 8, ms: 900, size: 0.95, light: 0.6, core: 0.3, sparks: 0, waves: 0 },
  uncommon: { color: '#00FF88', bars: 14, ms: 1300, size: 1.05, light: 0.75, core: 0.4, sparks: 14, waves: 0 },
  rare: { color: '#00F0FF', bars: 22, ms: 1800, size: 1.15, light: 0.85, core: 0.5, sparks: 32, waves: 1 },
  epic: { color: '#BD45FF', bars: 32, ms: 2400, size: 1.3, light: 0.92, core: 0.5, sparks: 60, waves: 1 },
  legendary: { color: '#FF9D35', bars: 44, ms: 3200, size: 1.45, light: 0.97, core: 0.6, sparks: 100, waves: 2 },
  mythic: { color: '#FF247C', bars: 60, ms: 4200, size: 1.65, light: 1, core: 1, sparks: 160, waves: 3 },
};

/** The neon on the bars as it lies on the canvas right now: middles and tops of the bars, and where the sale is. */
export type TrailPath = { xs: number[]; tops: number[]; end: { x: number; y: number }; barW: number };

/** No spark gets further from the line than this, so the candles around it stay readable. */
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

/** Height of the neon at `x`: flat on each bar with an even bend to the next, like the tube itself. */
function heightAt(p: TrailPath, x: number) {
  const n = p.xs.length - 1;
  for (let i = 0; i < n; i++) {
    const last = i === n - 1, a = p.xs[i] + p.barW / 4, b = last ? p.end.x : p.xs[i + 1] - p.barW / 4;
    if (x <= a) return p.tops[i];
    if (x < b) return p.tops[i] + ((last ? p.end.y : p.tops[i + 1]) - p.tops[i]) * smooth((x - a) / (b - a));
  }
  return p.end.y;
}

const STOPS = 28;

/**
 * Draws one moment. `calm` leaves out the sparks and waves; `still` also leaves out all movement, so the line only fades.
 * Returns the box it drew in (x, y, width, height), so the caller can wipe just that, or null when there was nothing to draw.
 */
export function drawRarityTrail(ctx: CanvasRenderingContext2D, p: TrailPath, look: TrailLook, t: number, scale = 1, calm = false, still = false): [number, number, number, number] | null {
  const n = p.xs.length - 1;
  if (n < 1 || t < 0 || t >= look.ms) return null;
  const { run, head, tail, power, after } = trailAt(look, t);
  const h = still ? 1 : head, q = still ? 0 : tail, x0 = p.xs[0], span = p.end.x - x0;
  if (span <= 0) return null;
  /** Strength of the light at `s`: full at the head, thinner towards the tail, with the waves running over it. */
  const wave = (s: number) => {
    let w = 0;
    if (!calm && !still) for (let i = 0; i < look.waves; i++) { const at = (after * 1.5 - i * 0.24) * 1.15; if (at > 0 && at < 1.15) w = Math.max(w, 1 - Math.abs(s - at) / 0.09); }
    return Math.max(0, w);
  };
  const strength = (s: number) => (s > h + 1e-6 ? 0 : power * clamp((s - q) / 0.3) ** 0.8 * (0.62 + 0.38 * clamp(1 - (h - s) * 1.4)));
  const stops: TubeStop[] = [];
  const add = (s: number, a = strength(s)) => { const w = wave(s); stops.push({ at: s, color: (white) => whiter(look.color, white ? Math.max(look.core, w * 0.95) : w * 0.35) + hex(a * (1 + w * 0.5)) }); };
  for (let i = 0; i <= STOPS; i++) { const s = i / STOPS; if (s < h) add(s); }
  add(h);
  if (h < 1) { add(Math.min(1, h + 0.004), 0); add(1, 0); } // the head has a clean front
  const size = look.size * scale;
  ctx.save();
  drawTube(ctx, p.xs, p.tops, p.end, p.barW, stops, size);
  // The head itself: a small hot point, only as wide as the line needs.
  const hx = x0 + span * h, hy = heightAt(p, hx) - 1.5 * size;
  if (!still) {
    const r = (2.2 + 1.6 * look.light) * size, spark = power * (1 - smooth(after * 2.2));
    ctx.fillStyle = look.color + hex(spark * 0.3); ctx.beginPath(); ctx.arc(hx, hy, r * 1.9, 0, 7); ctx.fill();
    ctx.fillStyle = whiter(look.color, Math.max(0.6, look.core)) + hex(spark); ctx.beginPath(); ctx.arc(hx, hy, r * 0.8, 0, 7); ctx.fill();
  }
  // Sparks: a third are struck by the head on its way, the rest rise from the line while it burns.
  if (!calm && !still) for (let i = 0; i < look.sparks; i++) {
    const early = i % 3 === 0, s = early ? roll(i, 1) : 0.35 + 0.65 * roll(i, 1);
    const life = 420 + 520 * roll(i, 2), born = early ? run * (1 - (1 - s) ** (1 / 2.4)) : run + (look.ms - run - life) * 0.75 * roll(i, 3);
    const k = (t - born) / life;
    if (k <= 0 || k >= 1) continue;
    const far = 1 - (1 - k) ** 2, sx = x0 + span * s, up = roll(i, 4) < 0.8 ? -1 : 0.5;
    const px = sx - (6 + 22 * roll(i, 5)) * far * scale, py = heightAt(p, sx) + up * (8 + (SPARK_REACH - 12) * roll(i, 6)) * far;
    const d = (1.5 + 1.7 * roll(i, 7)) * Math.sqrt(size) * (1 - k * 0.5);
    ctx.fillStyle = whiter(look.color, i % 3 ? 0.15 : Math.max(0.7, look.core)) + hex(look.light * (1 - k ** 2));
    ctx.fillRect(px - d / 2, py - d / 2, d, d);
  }
  ctx.restore();
  const m = SPARK_REACH + 8, top = Math.min(p.end.y, ...p.tops) - m, bottom = Math.max(p.end.y, ...p.tops) + m, left = x0 - p.barW - m;
  return [left, top, p.end.x + m - left, bottom - top];
}

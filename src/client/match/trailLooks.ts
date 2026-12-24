import type { Rarity } from '../../core/scoring/rarity';
import { drawLight, hex, lightAt, pointAt, trackOf, whiter, type Light, type LightPath } from './light';

/**
 * The rarity trail: after a sale the light runs to the price you sold at in the colour of the trade's rarity. The rarer the trade, the
 * longer the way, the taller and brighter the ribbon, the more sparks and the more often it comes past before it has burnt out.
 * Colour stays on the ribbon and its sparks: no glow over the chart, no tint on the bars.
 */
export type TrailLook = {
  color: string;
  /** Bars it reaches back from the sale. */
  bars: number;
  /** From the first light until the last of it is gone. */
  ms: number;
  /** Time of one pass (ms). */
  pass: number;
  /** Longest the ribbon gets, as a share of the way. It starts short and stretches as the light speeds up. */
  stretch: number;
  runs: number;
  /** Height of the ribbon. */
  height: number;
  /** Thickness of its edge against the live one. */
  size: number;
  /** Strength of the light, 0 to 1. */
  light: number;
  /** How white the edge is, 0 to 1. */
  core: number;
  sparks: number;
};
export const TRAIL_LOOKS: Record<Rarity, TrailLook> = {
  common: { color: '#A0A8B0', bars: 14, ms: 900, pass: 750, stretch: 0.3, runs: 1, height: 34, size: 0.9, light: 0.75, core: 0.5, sparks: 0 },
  uncommon: { color: '#00FF88', bars: 20, ms: 1300, pass: 1030, stretch: 0.4, runs: 1, height: 42, size: 1, light: 0.85, core: 0.6, sparks: 14 },
  rare: { color: '#00F0FF', bars: 28, ms: 1900, pass: 800, stretch: 0.5, runs: 2, height: 50, size: 1.1, light: 0.92, core: 0.7, sparks: 34 },
  epic: { color: '#BD45FF', bars: 36, ms: 2500, pass: 900, stretch: 0.6, runs: 2, height: 60, size: 1.25, light: 0.96, core: 0.7, sparks: 64 },
  legendary: { color: '#FF9D35', bars: 46, ms: 3300, pass: 960, stretch: 0.72, runs: 3, height: 72, size: 1.4, light: 0.98, core: 0.75, sparks: 110 },
  mythic: { color: '#FF247C', bars: 60, ms: 4300, pass: 1050, stretch: 0.85, runs: 4, height: 88, size: 1.65, light: 1, core: 1, sparks: 180 },
};

/** No spark gets further above the edge than this, so the candles around it stay readable. */
export const SPARK_REACH = 46;

/** When its last ribbon has come in, spread over the time it has: the passes follow each other at even distances. */
const gapOf = (l: TrailLook) => (l.runs > 1 ? (l.ms - l.pass * (1 + l.stretch / 1.6)) / (l.runs - 1) : 0);
/** Its lights `t` ms in. */
export function lightsOf(look: TrailLook, t: number, span: number, runs = look.runs): Light[] {
  return Array.from({ length: runs }, (_, i) => lightAt((t - i * gapOf(look)) / look.pass, span, look.stretch)).filter((l): l is Light => !!l);
}

/** The same "random" number for the same spark on every frame. */
const roll = (i: number, salt: number) => { const v = Math.sin(i * 127.1 + salt * 311.7) * 43758.5453; return v - Math.floor(v); };

/** Draws one moment. `calm`: one pass and no sparks. `still`: nothing moves, the whole ribbon only fades. False once it is over. */
export function drawRarityTrail(ctx: CanvasRenderingContext2D, p: LightPath, look: TrailLook, t: number, scale = 1, calm = false, still = false): boolean {
  if (t < 0 || t >= look.ms || p.xs.length < 2) return false;
  const track = trackOf(p), { span } = track;
  const lights = still ? [{ front: span + 41, len: span * 1.6 }] : lightsOf(look, t, span, calm ? 1 : look.runs), fade = still ? 1 - t / look.ms : 1;
  drawLight(ctx, { ...p, colors: p.colors.map(() => look.color) }, track, lights, { height: look.height * scale, size: look.size * scale, light: look.light * fade, core: look.core });
  if (calm || still) return true;
  // The light strikes sparks as it passes. They rise straight up.
  for (let i = 0; i < look.sparks; i++) {
    const s = roll(i, 1) ** 0.7, born = (i % look.runs) * gapOf(look) + look.pass * s ** (1 / 1.6), life = Math.min(look.ms - born, 380 + 480 * roll(i, 2)), k = (t - born) / life;
    if (k <= 0 || k >= 1) continue;
    const from = pointAt(track, span * s), x = from.x, y = from.y - 3 * scale - (8 + (SPARK_REACH - 16) * roll(i, 6)) * (1 - (1 - k) ** 2);
    const d = (1.3 + 1.1 * roll(i, 7)) * Math.sqrt(scale * look.size), long = d * (1 + 3 * (1 - k));
    ctx.fillStyle = whiter(look.color, i % 3 ? 0.15 : 0.75) + hex(look.light * (1 - k ** 2));
    ctx.fillRect(x - d / 2, y - long / 2, d, long);
  }
  return true;
}

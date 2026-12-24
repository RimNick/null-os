import type { Candle } from '../../core/market/types';
import { avatarUrl } from '../components/Avatar';

/** The stretch of market time that counts as "right now" for the glow at the live price. */
const RECENT_MS = 3 * 60_000;
/** Moves over that stretch: where the glow starts to answer, and where it is at its brightest. */
const STILL = 0.003, FULL = 0.04;

/**
 * How fast the price is moving, -1 (falling fast) to 1 (climbing fast). Reads revealed candles only.
 * The steps get wider as it speeds up, so an ordinary climb already shows and a rocket still stands out.
 */
export function paceOf(c: Candle[]): number {
  const last = c[c.length - 1];
  if (!last || c.length < 3) return 0;
  let i = c.length - 2;
  while (i > 0 && last.time - c[i].time < RECENT_MS) i--;
  const move = last.close / c[i].close - 1;
  return Math.sign(move) * Math.min(1, Math.log1p(Math.abs(move) / STILL) / Math.log1p(FULL / STILL));
}

/** Someone else's trade, shown on the chart as their portrait. */
export type RivalMark = { id: string; name: string; avatar: string; time: number; price: number; buy: boolean };

const faces = new Map<string, HTMLImageElement>();
/** The portrait as an image, or null until it has decoded; `ready` then asks for one more frame. */
export function face(code: string, ready: () => void): HTMLImageElement | null {
  let im = faces.get(code);
  if (!im) { im = new Image(); im.onload = ready; im.src = avatarUrl(code); faces.set(code, im); }
  return im.complete && im.naturalWidth ? im : null;
}

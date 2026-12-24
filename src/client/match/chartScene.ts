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

/** Price range on screen. */
export type Range = { lo: number; hi: number };
/**
 * The range to show while a trade is open. It stands still with room above, so the moving bar really travels up and down;
 * only when the prices (`fit`) leave it does it open up in one go. It closes in again if they have become small in it.
 */
export function holdRange(was: Range | null, fit: Range): Range {
  const span = fit.hi - fit.lo;
  if (!was || span < (was.hi - was.lo) * 0.4) return { lo: fit.lo, hi: fit.hi + span * 0.35 };
  if (fit.hi <= was.hi && fit.lo >= was.lo) return was;
  return { lo: fit.lo < was.lo ? fit.lo - span * 0.3 : was.lo, hi: fit.hi > was.hi ? fit.hi + span * 0.6 : was.hi };
}

/** Falls or climbs by this much against its own average of the last few prices count as a clear move. */
const CLEAR = 0.002;
export type Trend = { time: number; close: number; mean: number };
/** Follows the last few prices, one call per new price. */
export const trendAt = (was: Trend | null, time: number, close: number): Trend => (!was || time < was.time ? { time, close, mean: close } : time === was.time && close === was.close ? was : { time, close, mean: was.mean + (close - was.mean) * 0.4 });
/** Is the price going down? A clear move decides; in quiet moments it is the colour of the bar. */
export const isFalling = (t: Trend, open: number) => { const move = t.close / t.mean - 1; return Math.abs(move) > CLEAR ? move < 0 : t.close < open; };

/** Someone else's trade, shown on the chart as their portrait. */
export type RivalMark = { id: string; name: string; avatar: string; time: number; price: number; buy: boolean };

const faces = new Map<string, HTMLImageElement>();
/** The portrait as an image, or null until it has decoded; `ready` then asks for one more frame. */
export function face(code: string, ready: () => void): HTMLImageElement | null {
  let im = faces.get(code);
  if (!im) { im = new Image(); im.onload = ready; im.src = avatarUrl(code); faces.set(code, im); }
  return im.complete && im.naturalWidth ? im : null;
}

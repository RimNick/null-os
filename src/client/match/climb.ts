import { MEGA_WIN_SHARE } from '../../core/match/bounty';
import type { Rarity } from '../../core/scoring/rarity';
import { isEntry, type Fill } from '../../core/trading/types';

/**
 * The climb (0.3.31): how an open trade is coloured by what it is earning right now. This is about size of return only.
 * It is not the trade tier, which also weighs risk and is decided when the trade closes (core/scoring/tiers.ts).
 */
export type Earn = 'loss' | 'even' | 'green' | 'teal' | 'purple' | 'gold';
const STEPS: Array<[Earn, number]> = [['gold', 0.025], ['purple', 0.01], ['teal', 0.004], ['green', 0.0005], ['even', -0.0005]];

/** Colour for a return. `prev` keeps a colour until the return is clearly below its step, so it does not flicker at the edge. */
export function earnOf(ret: number, prev?: Earn): Earn {
  const now = STEPS.find(([, min]) => ret >= min)?.[0] ?? 'loss';
  const held = STEPS.find(([k]) => k === prev);
  return held && held[1] > 0 && ret < held[1] && ret >= held[1] * 0.88 ? held[0] : now;
}
export const earnRank = (e: Earn) => ['loss', 'even', 'green', 'teal', 'purple', 'gold'].indexOf(e);

/** The return that colours a trade: the price move behind it, so a boost makes the money bigger but not the colour cheaper. */
export const plainReturn = (ret: number, boost?: number) => ret / (boost ?? 1);

/** Market time of the buy that opened the current (or, once sold, the latest) holding of a coin. */
export function openedAt(fills: Fill[], symbol: string): number | null {
  let q = 0, at: number | null = null;
  for (const f of fills) {
    if (f.symbol !== symbol) continue;
    if (isEntry(f)) { if (q <= 1e-9) at = f.time; q += f.quantity; } else q = Math.max(0, q - f.quantity);
    if (q <= f.quantity * 1e-6) q = 0;
  }
  return at;
}

/** What the chart needs to draw a climb. */
export type Climb = { id: string; from: number; avg: number; pnl: number; ret: number; earn: Earn; ended: boolean; /** Shorts and boosted trades: "Down 5x". */ tag?: string; /** Once closed: how well it was traded. */ rarity?: Rarity };
export const RARITY_NAME: Record<Rarity, string> = { common: 'Common', uncommon: 'Uncommon', rare: 'Rare', epic: 'Epic', legendary: 'Legendary', mythic: 'Mythic' };

/**
 * How big a finished trade's win is, for the celebration only. It needs both a good return and real money behind it
 * (as a share of the starting capital). `earn` is the colour the trade was showing when it closed, so the two agree; and a tiny position never sets off the big screen. A loss is never a win.
 */
export type WinSize = 'big' | 'gold' | 'mega';
export function winSize(pnl: number, ret: number, startingCapital: number, earn: Earn = earnOf(ret)): WinSize | null {
  const share = pnl / startingCapital;
  if (!(pnl > 0)) return null;
  if (share >= MEGA_WIN_SHARE) return 'mega';
  if (share >= 0.025 || (earn === 'gold' && share >= 0.002)) return 'gold';
  if (share >= 0.01 || (earnRank(earn) >= earnRank('purple') && share >= 0.001)) return 'big';
  return null;
}

/** Colour of a run of winning trades. Looks only: a streak never changes profit, orders or points. */
export const streakEarn = (n: number): Earn => (n >= 5 ? 'gold' : n === 4 ? 'purple' : n === 3 ? 'teal' : 'green');

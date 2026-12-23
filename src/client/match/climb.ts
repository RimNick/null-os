import type { Fill } from '../../core/trading/types';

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

/** Market time of the buy that opened the current (or, once sold, the latest) holding of a coin. */
export function openedAt(fills: Fill[], symbol: string): number | null {
  let q = 0, at: number | null = null;
  for (const f of fills) {
    if (f.symbol !== symbol) continue;
    if (f.side === 'buy') { if (q <= 1e-9) at = f.time; q += f.quantity; } else q = Math.max(0, q - f.quantity);
    if (q <= f.quantity * 1e-6) q = 0;
  }
  return at;
}

/** What the chart needs to draw a climb. */
export type Climb = { id: string; from: number; avg: number; pnl: number; ret: number; earn: Earn; ended: boolean };

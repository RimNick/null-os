import type { MatchResult } from '../match/match';

/** A player's best single trade: the one that made the most paper money. Shown on their card before a match. */
export type BestTrade = { symbol: string; pnl: number; ret: number };

/**
 * The better of `prev` and the best trade of this match. Like achievements, it is for your own trading: a match where
 * the Autopilot traded, or that was left early, changes nothing.
 */
export function betterTrade(prev: BestTrade | undefined, r: Pick<MatchResult, 'autopilot' | 'forfeited'> & { player: { trades: Array<{ symbol: string; netPnl: number; netReturn: number }> } }): BestTrade | undefined {
  if (r.autopilot?.length || r.forfeited) return prev;
  let best = prev;
  for (const t of r.player.trades) if (t.netPnl > (best?.pnl ?? 0)) best = { symbol: t.symbol, pnl: Math.round(t.netPnl * 100) / 100, ret: Math.round(t.netReturn * 1e4) / 1e4 };
  return best;
}

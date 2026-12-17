import type { MatchResult } from '../../core/match/match';
import type { MatchView } from '../net/view';
import type { Candle } from '../../core/market/types';
import { classifyTrade } from '../../core/scoring/tiers';
import { markersFromFills, type ChartMarker } from './Chart';

export type RecapEntry = {
  kind: 'best' | 'worst';
  trade: MatchResult['player']['trades'][number];
  candles: Candle[];
  markers: ChartMarker[];
  sessionOpen: number;
  timeframeSec: number;
};

/**
 * End-of-match recap: your best and worst completed trades shown on the chart of their asset.
 * Built after settlement, so the whole session is already revealed (nothing from the future of a live match).
 */
export function buildRecap(match: MatchView, result: MatchResult): RecapEntry[] {
  const trades = result.player.trades;
  if (!trades.length) return [];
  const sorted = [...trades].sort((a, b) => b.netPnl - a.netPnl);
  const picks: Array<['best' | 'worst', (typeof trades)[number]]> = [['best', sorted[0]]];
  if (sorted.length > 1 && sorted[sorted.length - 1].netPnl < sorted[0].netPnl) picks.push(['worst', sorted[sorted.length - 1]]);
  const m = match.market;
  const tf = 60;
  return picks.map(([kind, trade]) => {
    const all = m.candles(trade.symbol, tf, 1000);
    const from = Math.min(trade.openedTime, m.sessionOpenTime) - 20 * 60_000;
    const candles = all.filter((c) => c.time >= from);
    const tiers = new Map(match.player.account.trades.filter((t) => t.symbol === trade.symbol).map((t) => [t.closedTime, classifyTrade(t)]));
    const markers = markersFromFills(match.player.account.fills, trade.symbol, tiers).filter((f) => f.time >= trade.openedTime && f.time <= trade.closedTime);
    return { kind, trade, candles, markers, sessionOpen: m.sessionOpenTime, timeframeSec: tf };
  });
}

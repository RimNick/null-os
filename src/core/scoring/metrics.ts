import type { CompletedTrade } from '../trading/types';

export type PerformanceMetrics = {
  startingCapital: number;
  finalEquity: number;
  netReturn: number; // fraction
  maxDrawdown: number; // fraction, >= 0
  completedTrades: number;
  winningTrades: number;
  winRate: number | null; // null when no completed trades
  grossProfit: number;
  grossLoss: number; // positive number
  profitFactor: number | null; // null when there were no losing trades
  largestWin: number;
  largestLoss: number;
  feesPaid: number;
  slippagePaid: number;
  executionCostPct: number; // (fees + slippage) / starting capital
  avgExposure: number; // average share of equity held in positions
  maxExposure: number;
  protectedTradeShare: number | null;
};

export function maxDrawdown(curve: number[]): number {
  let peak = -Infinity;
  let dd = 0;
  for (const v of curve) {
    if (v > peak) peak = v;
    if (peak > 0) dd = Math.max(dd, (peak - v) / peak);
  }
  return dd;
}

export function computeMetrics(args: {
  startingCapital: number;
  equityCurve: number[];
  exposureCurve: number[];
  trades: CompletedTrade[];
  feesPaid: number;
  slippagePaid: number;
  finalEquity: number;
}): PerformanceMetrics {
  const { trades } = args;
  const wins = trades.filter((t) => t.netPnl > 0);
  const losses = trades.filter((t) => t.netPnl < 0);
  const grossProfit = wins.reduce((a, t) => a + t.netPnl, 0);
  const grossLoss = -losses.reduce((a, t) => a + t.netPnl, 0);
  const exp = args.exposureCurve;
  return {
    startingCapital: args.startingCapital,
    finalEquity: args.finalEquity,
    netReturn: args.finalEquity / args.startingCapital - 1,
    maxDrawdown: maxDrawdown([...args.equityCurve, args.finalEquity]),
    completedTrades: trades.length,
    winningTrades: wins.length,
    winRate: trades.length ? wins.length / trades.length : null,
    grossProfit,
    grossLoss,
    profitFactor: grossLoss > 0 ? grossProfit / grossLoss : null,
    largestWin: wins.reduce((a, t) => Math.max(a, t.netPnl), 0),
    largestLoss: losses.reduce((a, t) => Math.min(a, t.netPnl), 0),
    feesPaid: args.feesPaid,
    slippagePaid: args.slippagePaid,
    executionCostPct: (args.feesPaid + args.slippagePaid) / args.startingCapital,
    avgExposure: exp.length ? exp.reduce((a, b) => a + b, 0) / exp.length : 0,
    maxExposure: exp.reduce((a, b) => Math.max(a, b), 0),
    protectedTradeShare: trades.length ? trades.filter((t) => t.usedProtectiveOrder).length / trades.length : null,
  };
}

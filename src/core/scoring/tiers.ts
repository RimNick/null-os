import type { CompletedTrade } from '../trading/types';

/** The five approved trade feedback tiers. There is no blue/Sapphire tier. */
export type TradeTier = 'crimson' | 'silver' | 'emerald' | 'amethyst' | 'gold';
export const TRADE_TIERS: TradeTier[] = ['crimson', 'silver', 'emerald', 'amethyst', 'gold'];

/** PROPOSED thresholds. Exact values require simulation and playtesting. */
export type TierConfig = {
  /** |netReturn| within this band is break-even (silver). */
  breakEvenBand: number;
  /** Floor applied to adverse excursion when computing reward-to-adverse ratio. */
  adverseFloor: number;
  amethyst: { minReturn: number; minRatio: number };
  gold: { minReturn: number; minRatio: number };
  /** Trades whose peak cost exceeded this share of equity cannot rise above emerald. */
  maxExposureForHighTiers: number;
};

export const DEFAULT_TIER_CONFIG: TierConfig = {
  breakEvenBand: 0.001,
  adverseFloor: 0.004,
  amethyst: { minReturn: 0.008, minRatio: 1.5 },
  gold: { minReturn: 0.025, minRatio: 3 },
  maxExposureForHighTiers: 0.6,
};

export function riskAdjustedRatio(t: CompletedTrade, cfg: TierConfig = DEFAULT_TIER_CONFIG) {
  return t.netReturn / Math.max(Math.abs(t.maxAdverse), cfg.adverseFloor);
}

export function classifyTrade(trade: CompletedTrade, cfg: TierConfig = DEFAULT_TIER_CONFIG): TradeTier {
  // 0.3.40: a tier rewards the trade, not the boost, so a boosted trade is judged on the price move behind it.
  const t = trade.boost ? { ...trade, netReturn: trade.netReturn / trade.boost, maxAdverse: trade.maxAdverse / trade.boost } : trade;
  if (t.netReturn < -cfg.breakEvenBand) return 'crimson';
  if (t.netReturn <= cfg.breakEvenBand) return 'silver';
  const ratio = riskAdjustedRatio(t, cfg);
  const highAllowed = t.peakExposure <= cfg.maxExposureForHighTiers;
  if (highAllowed && t.netReturn >= cfg.gold.minReturn && ratio >= cfg.gold.minRatio) return 'gold';
  if (highAllowed && t.netReturn >= cfg.amethyst.minReturn && ratio >= cfg.amethyst.minRatio) return 'amethyst';
  return 'emerald';
}

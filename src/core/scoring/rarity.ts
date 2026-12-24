import type { CompletedTrade, Fill } from '../trading/types';

/**
 * How well a finished trade was made, as a rarity (after 0.3.58). It colours the light on the bar the trade closed on and nothing else:
 * no points, money or rewards depend on it. It is not the trade tier (tiers.ts), which picks the sound and the trade's colour in lists.
 */
export type Rarity = 'common' | 'uncommon' | 'rare' | 'epic' | 'legendary' | 'mythic';
export const RARITIES: Rarity[] = ['common', 'uncommon', 'rare', 'epic', 'legendary', 'mythic'];

/** What a trade needs for a rarity. All of it has to hold, so a high score never buys its way past a reckless size. */
type Bar = { score: number; minReturn: number; minRatio: number; /** Most of the account at work at any time, boost included (0.25 at 2x = 0.5). */ maxSize: number };

/** PROPOSED thresholds, like the tiers. Returns and ratios are for the price move behind the trade, without the boost. */
export const RARITY_CONFIG = {
  weights: { reward: 0.35, entry: 0.2, exit: 0.2, execution: 0.1, risk: 0.15 },
  /** A dip smaller than this counts as this, so a trade that never dipped has no endless ratio. */
  adverseFloor: 0.004,
  /** Return and reward for risk at which that part of the score is full. */
  fullReturn: 0.05,
  fullRatio: 6,
  /** Size (boost included) and worst dip: full marks up to the first number, none from the second. */
  size: [0.35, 1] as const,
  dip: [0.01, 0.06] as const,
  /** Smallest stake for epic and up, so a few dollars on a coin that jumps is not a legendary trade. */
  minStake: 0.03,
  bars: {
    uncommon: { score: 40, minReturn: 0.001, minRatio: 0, maxSize: 2 },
    rare: { score: 58, minReturn: 0.005, minRatio: 1, maxSize: 1 },
    epic: { score: 70, minReturn: 0.012, minRatio: 2, maxSize: 0.6 },
    legendary: { score: 85, minReturn: 0.03, minRatio: 4.5, maxSize: 0.5 },
    mythic: { score: 90, minReturn: 0.05, minRatio: 6, maxSize: 0.4 },
  } satisfies Record<Exclude<Rarity, 'common'>, Bar>,
};
export type RarityConfig = typeof RARITY_CONFIG;

export type TradeQuality = {
  rarity: Rarity;
  /** 0 to 100. */
  score: number;
  /** Each 0 to 1. */
  parts: { reward: number; entry: number; exit: number; execution: number; risk: number };
};

const clamp = (v: number) => Math.max(0, Math.min(1, v));
/** 1 up to `a`, falling to 0 at `b`. */
const under = (v: number, [a, b]: readonly [number, number]) => clamp((b - v) / (b - a));

/** What the trade lost to spread and market impact, from its own fills. */
export function slippageOf(t: CompletedTrade, fills: Fill[]): number {
  return fills.reduce((s, f) => (f.symbol === t.symbol && !!f.short === !!t.short && f.time >= t.openedTime && f.time <= t.closedTime ? s + f.slippageCost : s), 0);
}

export function tradeQuality(t: CompletedTrade, slippage = 0, cfg: RarityConfig = RARITY_CONFIG): TradeQuality {
  const boost = t.boost ?? 1;
  const ret = t.netReturn / boost, dip = Math.max(0, -t.maxAdverse / boost), best = Math.max(0, t.maxFavourable / boost, ret);
  const cost = t.entryCost > 0 ? (t.fees + slippage) / t.entryCost / boost : 0;
  const size = t.peakExposure * boost, ratio = ret / Math.max(dip, cfg.adverseFloor);
  const won = Math.max(0, ret);
  // Every trade starts below zero by what it costs to get in and out. That is execution, not a bad entry.
  const ranAgainst = Math.max(0, dip - cost);
  const parts = {
    // Both have to be there: a big win after a big scare, or a safe but tiny one, stays in the middle.
    reward: Math.sqrt(clamp(won / cfg.fullReturn) ** 0.5 * clamp(ratio / cfg.fullRatio)),
    entry: best > 0 ? best / (best + ranAgainst) : 0,
    exit: best > 0 ? clamp(won / best) : 0,
    execution: won > 0 ? won / (won + cost) : 0,
    risk: 0.55 * under(size, cfg.size) + 0.3 * under(dip, cfg.dip) + 0.15 * +t.usedProtectiveOrder,
  };
  const w = cfg.weights;
  const score = 100 * (w.reward * parts.reward + w.entry * parts.entry + w.exit * parts.exit + w.execution * parts.execution + w.risk * parts.risk);
  let rarity: Rarity = 'common';
  if (t.closedBy !== 'wiped') for (const r of ['uncommon', 'rare', 'epic', 'legendary', 'mythic'] as const) {
    const b = cfg.bars[r];
    if (score < b.score || ret < b.minReturn || ratio < b.minRatio || size > b.maxSize || (r !== 'uncommon' && r !== 'rare' && t.peakExposure < cfg.minStake)) break;
    rarity = r;
  }
  return { rarity, score, parts };
}

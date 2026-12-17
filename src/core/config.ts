/**
 * Balancing defaults. Every value here is a PROPOSED playtesting default from
 * the product brief or a prototype assumption, not a permanently validated rule.
 * See docs/GAME_RULES.md and docs/MARKET_ENGINE.md.
 */
export type ExecutionConfig = {
  takerFeeRate: number; // fraction of notional
  makerFeeRate: number;
  /** Multiplier on base spread under normal conditions. */
  spreadMultiplier: number;
  /** Fraction of daily volume assumed to rest within 1% of mid (simulated depth). */
  depthFactor: number;
  /** Market orders larger than this multiple of 1% depth are partially filled (remainder cancelled). */
  maxDepthMultiple: number;
  /** Maximum share of a tick's simulated volume a resting limit order can absorb. */
  maxParticipation: number;
  /** Minimum order notional in USD. */
  minOrderNotional: number;
};

export type MarketConfig = {
  /** Market seconds represented by a single tick. */
  tickSeconds: number;
  /** Market time covered by the live match, in seconds (2h baseline). */
  sessionSeconds: number;
  /** Visible pre-session history in seconds (context for preparation). */
  historySeconds: number;
  /** Multiplier applied to annual volatility to represent an active intraday regime. */
  intradayVolBoost: number;
  /** Expected number of generated market events per live session. */
  expectedEvents: number;
};

export type MatchConfig = {
  startingCapital: number;
  prepSeconds: number;
  /** Real seconds of live trading. */
  matchSeconds: number;
  /** Market acceleration (market seconds per real second). */
  acceleration: number;
  finalPhaseSeconds: number;
  allowLeverage: false;
  allowShortSelling: false;
  market: MarketConfig;
  execution: ExecutionConfig;
};

export const DEFAULT_EXECUTION: ExecutionConfig = {
  takerFeeRate: 0.001,
  makerFeeRate: 0.0005,
  spreadMultiplier: 1,
  depthFactor: 0.0004,
  maxDepthMultiple: 8,
  maxParticipation: 0.2,
  minOrderNotional: 5,
};

export const DEFAULT_MARKET: MarketConfig = {
  tickSeconds: 5,
  sessionSeconds: 2 * 60 * 60,
  historySeconds: 6 * 60 * 60,
  intradayVolBoost: 2.2,
  expectedEvents: 9,
};

export const DEFAULT_MATCH: MatchConfig = {
  startingCapital: 10_000,
  prepSeconds: 60,
  matchSeconds: 15 * 60,
  acceleration: 8,
  finalPhaseSeconds: 60,
  allowLeverage: false,
  allowShortSelling: false,
  market: DEFAULT_MARKET,
  execution: DEFAULT_EXECUTION,
};

/**
 * HISTORICAL MARKET DATA (Binance Public Data replay). PROPOSED defaults.
 * Prices, volumes and timing are genuine; spread, depth and slippage are
 * ESTIMATED from genuine volume and volatility because no historical order book is used.
 */
export type HistoricalExecutionConfig = {
  /** Spread never tighter than this (half-spread, bps). */
  minHalfSpreadBps: number;
  /** Spread never wider than this (half-spread, bps). */
  maxHalfSpreadBps: number;
  /** Liquidity term: coeff / sqrt(daily USD volume in $M). $1M/day -> coeff bps, $100M/day -> coeff/10. */
  volumeSpreadCoeffBps: number;
  /** Volatility term: factor x recent RMS tick return (bps). Widens spreads in crashes and spikes. */
  volatilitySpreadFactor: number;
  /** Ticks used for the recent-volatility estimate. */
  volatilityWindowTicks: number;
  /** No trades for this many ticks marks a quote stale and widens it. */
  staleTicks: number;
  staleSpreadMult: number;
  /** Fraction of (blended) daily USD volume assumed to rest within 1% of mid. */
  depthFactor: number;
  /** Depth shrinks as recent volatility rises: depth / (1 + rmsBps / this). */
  depthStressBps: number;
  /** Weight of the trailing-hour volume (vs pre-session daily volume) in liquidity estimates. */
  rollingWeight: number;
};

export const DEFAULT_HISTORICAL_EXECUTION: HistoricalExecutionConfig = {
  minHalfSpreadBps: 0.5,
  maxHalfSpreadBps: 150,
  volumeSpreadCoeffBps: 8,
  volatilitySpreadFactor: 0.35,
  volatilityWindowTicks: 60,
  staleTicks: 12,
  staleSpreadMult: 1.5,
  depthFactor: 0.01,
  depthStressBps: 25,
  rollingWeight: 0.5,
};

/** Binance spot public fee schedule, regular user (VIP 0) without BNB discount: 0.1% maker and taker. */
export const HISTORICAL_FEES: Pick<ExecutionConfig, 'takerFeeRate' | 'makerFeeRate'> = { takerFeeRate: 0.001, makerFeeRate: 0.001 };

export type HistoricalDataConfig = {
  /** Pre-session history shown for preparation (seconds). Shorter than the synthetic default to keep packs small. */
  historySeconds: number;
  /** Tick resolution of a pack. Source data is 1-second candles; 5 s ticks keep 300+ assets light. 1 is supported. */
  tickSeconds: number;
  /** Earliest date offered for random historical sessions. */
  earliestDate: string;
  /** Days before today that are never used (archives are published with a delay). */
  latestOffsetDays: number;
};

export const DEFAULT_HISTORICAL_DATA: HistoricalDataConfig = {
  historySeconds: 3 * 60 * 60,
  tickSeconds: 5,
  earliestDate: '2021-01-01',
  latestOffsetDays: 3,
};

/** Internal test presets. They keep the 2h market span and change acceleration. */
export const MATCH_LENGTH_PRESETS = {
  standard: { label: 'Standard 15:00 (8×)', matchSeconds: 900, acceleration: 8, prepSeconds: 60 },
  short: { label: 'Dev test 5:00 (24×)', matchSeconds: 300, acceleration: 24, prepSeconds: 20 },
  quick: { label: 'Dev test 2:00 (60×)', matchSeconds: 120, acceleration: 60, prepSeconds: 10 },
} as const;
export type MatchLengthPreset = keyof typeof MATCH_LENGTH_PRESETS;

export function matchConfigFor(preset: MatchLengthPreset): MatchConfig {
  const p = MATCH_LENGTH_PRESETS[preset];
  return {
    ...DEFAULT_MATCH,
    matchSeconds: p.matchSeconds,
    acceleration: p.acceleration,
    prepSeconds: p.prepSeconds,
    market: { ...DEFAULT_MARKET, sessionSeconds: p.matchSeconds * p.acceleration },
  };
}

/** Match config for a historical-data match: same match length, acceleration and LP rules; Binance fee schedule. */
export function historicalMatchConfigFor(preset: MatchLengthPreset, data: HistoricalDataConfig = DEFAULT_HISTORICAL_DATA): MatchConfig {
  const base = matchConfigFor(preset);
  return {
    ...base,
    market: { ...base.market, tickSeconds: data.tickSeconds, historySeconds: data.historySeconds, expectedEvents: 0 },
    execution: { ...base.execution, ...HISTORICAL_FEES },
  };
}

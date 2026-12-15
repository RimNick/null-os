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

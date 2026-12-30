import type { StoryMix } from './market/moves';
import { POT_RULES } from './match/pot';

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

/**
 * 0.3.40 TRADE RULES: which ways of trading a match offers. Every player and bot in a match has the same rules
 * (AGENTS.md rule 6). PROPOSED values.
 */
export type TradeRules = {
  /** Betting on a fall. */
  short: boolean;
  /** Boosts on offer (empty = none). */
  boosts: readonly number[];
  /** Most of an account that may be staked in boosted trades at once, as a fraction of equity. */
  boostShare: number;
  /** A trade cannot open when buying and selling back at once would already cost more than this share of the stake. */
  maxOpenCost: number;
};
/** Ranked and Boss Battles: buy and sell only, as before. */
export const SPOT_RULES: TradeRules = { short: false, boosts: [], boostShare: 0, maxOpenCost: 1 };
/** Everywhere else: Casual, custom lobbies, matches against bots and Personal Trading. */
export const FULL_RULES: TradeRules = { short: true, boosts: [2, 5, 10], boostShare: 0.25, maxOpenCost: 0.3 };
/** Winner Takes All (0.3.52): bigger boosts, and half the account may ride on them. */
export const HIGH_RISK_RULES: TradeRules = { ...FULL_RULES, boosts: [2, 5, 10, 20], boostShare: 0.5 };
export const tradeRulesFor = (mode: string): TradeRules => (mode === 'ranked' || mode === 'boss' ? SPOT_RULES : mode === 'winner' ? HIGH_RISK_RULES : FULL_RULES);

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
  /** 0.3.7: number of Market Events per live session (synthetic only; 0/undefined = none). */
  majorEvents?: number;
  /** Big moves per live session: explosions, fake-outs, crashes and market waves (synthetic only; 0/undefined = none). See market/moves.ts. */
  bigMoves?: number;
  /** Casual scenarios: this exact mix of stories instead of `bigMoves` random ones. */
  stories?: StoryMix;
};

export type BountyConfig = {
  /** Bronze, Silver, Gold and Most Wanted, as fractions of the starting money. */
  worth: [number, number, number, number];
  /** Keep first this long before the bounty pays; no claims in the last `closedSeconds`. */
  holdSeconds: number; closedSeconds: number;
  /** Silver: first for this share of the match, or this many winning trades in a row. */
  silverShare: number; streak: number;
  /** Gold: first for this share of the match, or a Mega win. */
  goldShare: number;
  /** Most Wanted: Gold, and ahead of second by this share of the starting money. */
  farAhead: number;
  /** Short contests anyone can win: how long, what they pay, the profit a 'first to' trade needs, and the least that wins the others. Shares of the starting money. */
  challenge?: { seconds: number; worth: number; target: number; least: number };
  /** A bounty on a trader on a hot streak: this many wins in a row of at least `leastWin`, or one win of `bigWin`. At most `most` at a time. */
  rival?: { worth: number; streak: number; leastWin: number; bigWin: number; most: number };
};

export type MatchConfig = {
  startingCapital: number;
  prepSeconds: number;
  /** Real seconds of live trading. */
  matchSeconds: number;
  /** Market acceleration (market seconds per real second). */
  acceleration: number;
  finalPhaseSeconds: number;
  /** Last Trader Standing (0.3.40): when last place is knocked out. Absent = nobody is. */
  knockout?: { firstSeconds: number; everySeconds: number; /** Each round, hold trades worth this share of your money for this long, or you go out first. */ tradeShare: number; tradeSeconds: number };
  /** The bounty on the leader (0.3.40). Absent = none. See match/bounty.ts. Seconds are real time. */
  bounty?: BountyConfig;
  /** Winner Takes All (0.3.52): finished trades needed to place above anyone who has them. Absent = none. */
  minTrades?: number;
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

/**
 * Match length presets. Standard and Blitz are the two player-facing modes; the dev presets keep the 2h market span and change
 * acceleration (internal testing). PROPOSED values.
 *
 * Blitz (0.3.6, owner request: "the market should be significantly faster than the regular mode"): 5 minutes of trading that
 * replays 4 hours of market at 48× (six times the Standard 8×), with volatility and news frequency turned up for the synthetic
 * market. Every player sees the same faster market; nothing about execution, fees or LP rules changes.
 */
export type MatchLengthPresetDef = {
  label: string;
  /** Short player-facing name (lobby, journal). */
  short: string;
  matchSeconds: number;
  acceleration: number;
  prepSeconds: number;
  /** Shown as a mode choice in the lobby and Personal Trading (dev presets live only in Settings). */
  playerFacing: boolean;
  /** Synthetic market only: multiplier on `intradayVolBoost` (1 = normal). */
  volatilityMult?: number;
  /** Synthetic market only: news events per market hour (default keeps the 2h baseline rate). */
  eventsPerHour?: number;
  /** Synthetic market only (0.3.7): Market Events per match. */
  majorEvents?: number;
  /** Synthetic market only: big moves per match (market/moves.ts). */
  bigMoves?: number;
};

/** 0.3.7 Market Events: balancing numbers (synthetic sessions only). Moves are fractions; durations are ticks. */
export const MAJOR_EVENT_RULES = {
  /** Live-session window where an event may start (fraction of the session), and minimum spacing between events. */
  window: [0.12, 0.8] as [number, number],
  minGap: 0.18,
  flashCrash: { drop: [0.05, 0.1] as [number, number], dropTicks: [12, 30] as [number, number], recover: [0.35, 0.8] as [number, number], recoverTicks: [60, 150] as [number, number] },
  shortSqueeze: { rise: [0.15, 0.32] as [number, number], riseTicks: [24, 60] as [number, number], fade: [0.4, 0.9] as [number, number], fadeTicks: [80, 180] as [number, number] },
  sectorRotation: { up: [0.05, 0.11] as [number, number], down: [0.04, 0.08] as [number, number], ticks: [120, 300] as [number, number] },
  volatilityStorm: { volMult: 3.5, spreadMult: 2, ticks: [90, 200] as [number, number] },
};

export const MATCH_LENGTH_PRESETS = {
  standard: { label: 'Standard 15:00 (8×)', short: 'Standard', matchSeconds: 900, acceleration: 8, prepSeconds: 60, playerFacing: true, majorEvents: 1, bigMoves: 7 },
  blitz: { label: 'Blitz 5:00 (48×)', short: 'Blitz', matchSeconds: 300, acceleration: 48, prepSeconds: 20, playerFacing: true, volatilityMult: 1.25, eventsPerHour: 6, majorEvents: 2, bigMoves: 7 },
  short: { label: 'Dev test 5:00 (24×)', short: '5 minutes', matchSeconds: 300, acceleration: 24, prepSeconds: 20, playerFacing: false, majorEvents: 1, bigMoves: 6 },
  quick: { label: 'Dev test 2:00 (60×)', short: '2 minutes', matchSeconds: 120, acceleration: 60, prepSeconds: 10, playerFacing: false, majorEvents: 1, bigMoves: 6 },
  // 0.3.40: Last Trader Standing always uses its own length: eight traders, first out at 2:00, then one a minute until 8:00.
  standing: { label: 'Last Trader Standing 8:00 (24×)', short: 'Last Trader Standing', matchSeconds: 480, acceleration: 24, prepSeconds: 30, playerFacing: false, volatilityMult: 1.15, majorEvents: 1, bigMoves: 8 },
  // 0.3.52: Winner Takes All has its own length too: ten minutes over four wild market hours.
  winner: { label: 'Winner Takes All 10:00 (24×)', short: 'Winner Takes All', matchSeconds: 600, acceleration: 24, prepSeconds: 30, playerFacing: false, volatilityMult: 1.4, majorEvents: 2, bigMoves: 12 },
} as const satisfies Record<string, MatchLengthPresetDef>;
export type MatchLengthPreset = keyof typeof MATCH_LENGTH_PRESETS;
/** Modes with one fixed shape: eight solo traders and a length of their own, which is never offered elsewhere. The preset has the mode's name. */
export const FIXED_MODES = ['standing', 'winner'] as const;
export type FixedMode = (typeof FIXED_MODES)[number];
export const isFixedMode = (m: unknown): m is FixedMode => (FIXED_MODES as readonly unknown[]).includes(m);
/** 0.3.40: lengths a player can pick. */
export type LengthChoice = Exclude<MatchLengthPreset, FixedMode>;
export const LENGTH_CHOICES = (Object.keys(MATCH_LENGTH_PRESETS) as MatchLengthPreset[]).filter((k): k is LengthChoice => !isFixedMode(k));
export const presetDef = (p: MatchLengthPreset): MatchLengthPresetDef => MATCH_LENGTH_PRESETS[p] ?? MATCH_LENGTH_PRESETS.standard;
/** Market seconds a preset's live session replays. */
export const presetMarketSeconds = (p: MatchLengthPreset) => presetDef(p).matchSeconds * presetDef(p).acceleration;
/** Longest market span any preset needs: historical packs are prepared to cover it. */
export const MAX_PRESET_MARKET_SECONDS = Math.max(...Object.values(MATCH_LENGTH_PRESETS).map((d) => d.matchSeconds * d.acceleration));

/** 0.3.40: when Last Trader Standing knocks out last place. */
export const KNOCKOUT_RULES = { firstSeconds: 120, everySeconds: 60, tradeShare: 0.05, tradeSeconds: 10 };
/** 0.3.40: the bounty on the leader. Short matches move faster, so they get half the waiting times. */
export const BOUNTY_RULES: BountyConfig = { worth: [0.025, 0.05, 0.1, 0.2], holdSeconds: 10, closedSeconds: 30, silverShare: 0.25, streak: 3, goldShare: 0.5, farAhead: 0.15,
  challenge: { seconds: 60, worth: 0.015, target: 0.01, least: 0.001 }, rival: { worth: 0.02, streak: 3, leastWin: 0.0025, bigWin: 0.05, most: 2 } };
export const bountyFor = (matchSeconds: number): BountyConfig => (matchSeconds < 400 ? { ...BOUNTY_RULES, holdSeconds: BOUNTY_RULES.holdSeconds / 2, closedSeconds: BOUNTY_RULES.closedSeconds / 2, challenge: { ...BOUNTY_RULES.challenge!, seconds: BOUNTY_RULES.challenge!.seconds / 2 } } : { ...BOUNTY_RULES });
/** The rules a mode adds to a match config: the bounty in Casual, against bots and Last Trader Standing, and the knockouts. Ranked gets neither. */
export function withModeRules(c: MatchConfig, mode: string): MatchConfig {
  if (mode === 'standing') return { ...c, knockout: { ...KNOCKOUT_RULES }, bounty: bountyFor(c.matchSeconds) };
  if (mode === 'winner') return { ...c, minTrades: POT_RULES.minTrades };
  return mode === 'casual' || mode === 'bots' ? { ...c, bounty: bountyFor(c.matchSeconds) } : c;
}
/** Matches against bots only start at once: a short loading screen and a short look around, which Ready skips. Proposed values. */
export const BOT_MATCH = { prepSeconds: 10 };

export function matchConfigFor(preset: MatchLengthPreset): MatchConfig {
  const p = presetDef(preset);
  const sessionSeconds = p.matchSeconds * p.acceleration;
  const baseRate = DEFAULT_MARKET.expectedEvents / (DEFAULT_MARKET.sessionSeconds / 3600);
  return {
    ...DEFAULT_MATCH,
    matchSeconds: p.matchSeconds,
    acceleration: p.acceleration,
    prepSeconds: p.prepSeconds,
    market: {
      ...DEFAULT_MARKET,
      sessionSeconds,
      intradayVolBoost: DEFAULT_MARKET.intradayVolBoost * (p.volatilityMult ?? 1),
      expectedEvents: p.eventsPerHour === undefined ? DEFAULT_MARKET.expectedEvents : Math.round((p.eventsPerHour ?? baseRate) * (sessionSeconds / 3600)),
      majorEvents: p.majorEvents ?? 0,
      bigMoves: p.bigMoves ?? 0,
    },
  };
}

/** Match config for a historical-data match: same match length, acceleration and LP rules; Binance fee schedule. */
export function historicalMatchConfigFor(preset: MatchLengthPreset, data: HistoricalDataConfig = DEFAULT_HISTORICAL_DATA): MatchConfig {
  const base = matchConfigFor(preset);
  return {
    ...base,
    market: { ...base.market, tickSeconds: data.tickSeconds, historySeconds: data.historySeconds, expectedEvents: 0, majorEvents: 0, bigMoves: 0 },
    execution: { ...base.execution, ...HISTORICAL_FEES },
  };
}

/**
 * Custom lobbies (0.3.6): unranked local matches with your own rules. Never affects LP, rank or the Seasonal Bank.
 * Shorting and boosts are on (0.3.40, see tradeRulesFor).
 */
export type CustomRules = {
  startingCapital: number;
  /** Real minutes of live trading. */
  minutes: number;
  /** Market hours replayed in that time (sets the speed). */
  marketHours: number;
  news: 'off' | 'normal' | 'busy';
  volatility: 'calm' | 'normal' | 'wild';
  prepSeconds: number;
};
export const DEFAULT_CUSTOM_RULES: CustomRules = { startingCapital: 10_000, minutes: 10, marketHours: 2, news: 'normal', volatility: 'normal', prepSeconds: 30 };
export const CUSTOM_LIMITS = { capital: [1_000, 1_000_000], minutes: [2, 30], marketHours: [1, 6], prep: [0, 120] } as const;

export function customMatchConfig(r: CustomRules): MatchConfig {
  const clamp = (x: number, [a, b]: readonly [number, number]) => Math.min(b, Math.max(a, x));
  const minutes = clamp(Math.round(r.minutes), CUSTOM_LIMITS.minutes);
  const hours = clamp(r.marketHours, CUSTOM_LIMITS.marketHours);
  const matchSeconds = minutes * 60;
  const sessionSeconds = Math.round(hours * 3600 / DEFAULT_MARKET.tickSeconds) * DEFAULT_MARKET.tickSeconds;
  const rate = DEFAULT_MARKET.expectedEvents / 2;
  return {
    ...DEFAULT_MATCH,
    startingCapital: clamp(Math.round(r.startingCapital), CUSTOM_LIMITS.capital),
    matchSeconds,
    acceleration: sessionSeconds / matchSeconds,
    prepSeconds: clamp(Math.round(r.prepSeconds), CUSTOM_LIMITS.prep),
    finalPhaseSeconds: Math.min(60, Math.round(matchSeconds / 5)),
    market: {
      ...DEFAULT_MARKET,
      sessionSeconds,
      intradayVolBoost: DEFAULT_MARKET.intradayVolBoost * (r.volatility === 'calm' ? 0.6 : r.volatility === 'wild' ? 1.6 : 1),
      expectedEvents: r.news === 'off' ? 0 : Math.round(rate * hours * (r.news === 'busy' ? 2.5 : 1)),
      majorEvents: r.news === 'off' ? 0 : r.news === 'busy' ? 2 : 1,
      // About one every two real minutes (one a minute when busy), so long and short lobbies feel equally alive.
      bigMoves: r.news === 'off' ? 0 : Math.min(12, Math.max(3, Math.round(minutes * (r.news === 'busy' ? 1 : 0.5)))),
    },
  };
}

/**
 * 0.3.19: a custom lobby on real history. Same cash, length, speed and preparation as `customMatchConfig`, on a
 * historical pack: 5-second ticks, the pack's pre-session history, no news or Market Events (NULL never attaches
 * fictional headlines to genuine moves) and the historical fee schedule. News and volatility settings do not apply.
 */
export function customHistoricalMatchConfig(r: CustomRules, data: HistoricalDataConfig = DEFAULT_HISTORICAL_DATA): MatchConfig {
  const base = customMatchConfig(r);
  return {
    ...base,
    market: { ...base.market, tickSeconds: data.tickSeconds, historySeconds: data.historySeconds, expectedEvents: 0, majorEvents: 0, bigMoves: 0 },
    execution: { ...base.execution, ...HISTORICAL_FEES },
  };
}

/** 0.3.8: simulated-opponent skill by the player's ladder position (0 = lowest rank). Iron plays loose bots, top ranks play disciplined ones. */
export const BOT_SKILL_BY_RANK = { min: 0.25, max: 0.9 };
export function botSkillFor(rankIdx: number, maxIdx: number) {
  const f = maxIdx > 0 ? Math.max(0, Math.min(1, rankIdx / maxIdx)) : 0.5;
  return Math.round((BOT_SKILL_BY_RANK.min + (BOT_SKILL_BY_RANK.max - BOT_SKILL_BY_RANK.min) * f) * 100) / 100;
}

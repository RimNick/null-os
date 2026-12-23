import type { StoryKind } from './moves';

export type Quote = {
  symbol: string;
  mid: number;
  bid: number;
  ask: number;
  /** Half-spread in basis points. */
  halfSpreadBps: number;
  /** Simulated USD volume traded during the most recent tick. */
  tickVolume: number;
  /** Simulated USD depth resting within 1% of mid. */
  depth1Pct: number;
  /** Market time in ms (session clock). */
  time: number;
  /** true when spread/depth are estimated from historical volume and volatility (no historical order book). */
  estimated?: boolean;
  /** Historical sessions: no trades recently, the quote is the last genuine price. */
  stale?: boolean;
};

export type Candle = { time: number; open: number; high: number; low: number; close: number; volume: number };

export type HeadlineKind =
  | 'macro'
  | 'exchange'
  | 'onchain'
  | 'protocol'
  | 'regulation'
  | 'liquidity'
  | 'listing'
  | 'markets';

export type Headline = {
  id: string;
  /** Market time (ms) at which this headline became public. */
  time: number;
  tickIndex: number;
  kind: HeadlineKind;
  title: string;
  body: string;
  symbols: string[];
  source: string;
  /** True for every headline produced by the simulator. Competitive news must be licensed + authentic. */
  fictional: boolean;
  /** 0.3.7: part of a Market Event. 'live' = announced as it starts (neutral, no direction); 'recap' = published once it has ended. */
  major?: 'live' | 'recap';
};

/** 0.3.7 Market Events: rare, larger scripted moves (synthetic sessions only). The type is only named in the recap, after it ends. */
export type MajorEventType = 'flash_crash' | 'short_squeeze' | 'sector_rotation' | 'volatility_storm';

export type MarketEventType =
  | 'crash'
  | 'rally'
  | 'false_breakout'
  | 'liquidity_crisis'
  | 'recovery'
  | 'economic_announcement'
  | 'exchange_development'
  | 'volume_surge'
  | 'noise'
  /** Big moves (see moves.ts). */
  | StoryKind;

/** Public record of an event: only exposed once revealed (i.e. its headline is public). */
export type RevealedEvent = {
  id: string;
  tickIndex: number;
  time: number;
  symbols: string[];
  headlineId: string;
};

export type AssetStats = {
  symbol: string;
  price: number;
  changeSession: number; // fraction since live session open (or since history start before open)
  change1h: number;
  volatility1h: number; // stdev of tick returns over the last hour, scaled to 1h
  volume24h: number;
  marketCap: number;
  halfSpreadBps: number;
};

import type { MarketConfig } from '../config';
import type { Asset } from './assets';
import type { AssetStats, Candle, Headline, MarketEventType, RevealedEvent } from './types';
import type { MarketView } from '../trading/account';
import type { DataProvenance } from '../data/types';

/**
 * The market contract used by LocalMatch, PaperAccount, bots and the client.
 *
 * Implementations:
 *   - SimulatedMarketSession  (synthetic practice; src/core/market/session.ts)
 *   - HistoricalMarketSession (genuine historical data replay; src/core/market/historical.ts)
 *
 * Reveal-only rule: every method returns data up to `tickIndex` only. Nothing
 * may expose a tick that has not been revealed by `advance()`.
 */
export interface MarketSession extends MarketView {
  /** 'synthetic' = generated practice market; 'historical' = genuine recorded market data. */
  readonly kind: 'synthetic' | 'historical';
  readonly provenance: DataProvenance;
  readonly assets: Asset[];
  readonly config: MarketConfig;
  readonly historyTicks: number;
  readonly sessionTicks: number;
  readonly totalTicks: number;
  readonly sessionTick: number;
  readonly isFinished: boolean;
  /** Market time (ms) of the session-open tick. */
  readonly sessionOpenTime: number;
  timeAt(tickIndex: number): number;
  /** Reveal the next tick. Returns headlines that became public on this tick. */
  advance(): Headline[];
  recentPrices(symbol: string, count: number): number[];
  candles(symbol: string, timeframeSeconds: number, limit?: number): Candle[];
  stats(symbol: string): AssetStats;
  headlines(): Headline[];
  revealedEvents(): RevealedEvent[];
  /** Post-settlement only. */
  reviewAnnotations(): Array<RevealedEvent & { type: MarketEventType }>;
  fingerprint(): string;
}

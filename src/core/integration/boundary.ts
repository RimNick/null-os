/**
 * INTEGRATION BOUNDARY between NULL Client, NULL Core and NULL Cloud.
 *
 * The original NULL trading engine and V38 codebase were NOT available when this
 * prototype was written. These interfaces describe what the client needs so the
 * original engine (or a server-authoritative NULL Cloud service) can be plugged
 * in by writing an adapter, without rewriting the UI.
 *
 * Current implementations:
 *   - MarketFeed       -> SimulatedMarketSession (src/core/market/session.ts)
 *   - TradingAccount   -> PaperAccount           (src/core/trading/account.ts)
 *   - MatchAuthority   -> LocalMatch             (src/core/match/match.ts)
 */
import type { AssetStats, Candle, Headline, Quote } from '../market/types';
import type { Asset } from '../market/assets';
import type { CompletedTrade, Fill, Order, OrderRequest, Position, SubmitResult } from '../trading/types';

/** Read-only, reveal-only market data. Must never expose data after `now`. */
export interface MarketFeed {
  readonly assets: Asset[];
  readonly tickIndex: number;
  readonly now: number;
  /** true when prices are simulated rather than licensed historical data. */
  readonly simulated: boolean;
  quote(symbol: string): Quote;
  candles(symbol: string, timeframeSeconds: number, limit?: number): Candle[];
  stats(symbol: string): AssetStats;
  headlines(): Headline[];
}

/** A player's paper-trading account. In ranked play this is a proxy to the server. */
export interface TradingAccount {
  readonly cash: number;
  readonly reserved: number;
  readonly orders: Order[];
  readonly fills: Fill[];
  readonly trades: CompletedTrade[];
  equity(): number;
  unrealizedPnl(): number;
  openPositions(): Position[];
  submit(req: OrderRequest): SubmitResult;
  cancel(orderId: string): boolean;
}

/**
 * Source of truth for a match. Locally: LocalMatch. In production: NULL Cloud,
 * which owns execution, settlement and LP; the client only sends intents.
 */
export interface MatchAuthority {
  readonly phase: 'prep' | 'live' | 'settled';
  submitOrder(req: OrderRequest): SubmitResult;
  cancelOrder(orderId: string): boolean;
}

/**
 * Historical data now plugs in through MarketDataProvider (src/core/data/types.ts) and is replayed by
 * HistoricalMarketSession. This interface remains the shape a NULL Cloud session catalogue would expose:
 * in ranked play the server, not the client, holds the tape and streams revealed ticks only.
 */
export interface HistoricalSessionSource {
  listSessions(): Promise<Array<{ id: string; label: string; assets: number; start: string; end: string; licensed: boolean }>>;
  // load(sessionId) intentionally unspecified until data licensing is decided.
}

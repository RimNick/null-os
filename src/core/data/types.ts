/**
 * Market data provider layer: shared types (pure TypeScript, no Node or DOM).
 *
 * The trading engine (PaperAccount, LocalMatch, scoring) never sees a provider.
 * Providers produce 1-second bar series; the tape builder (tape.ts) turns them
 * into a synchronised HistoricalTape; HistoricalMarketSession replays the tape
 * through the standard MarketSession contract. Adding an exchange means writing
 * a new MarketDataProvider, nothing else.
 */

/** Where the prices in a session come from. Shown in the UI and stored with results. */
export type DataProvenance =
  | {
      kind: 'synthetic';
      label: string;
    }
  | {
      kind: 'historical';
      label: string;
      providerId: string;
      providerName: string;
      /** Market segment, e.g. 'spot'. */
      market: string;
      /** Source resolution of the underlying data, e.g. '1s klines'. */
      sourceResolution: string;
      licence: string;
      attribution: string;
      /** Execution (spread, depth, slippage) is modelled: there is no historical order book. */
      executionModel: 'estimated';
    };

/** One trading pair offered by a provider. */
export type Instrument = {
  providerId: string;
  /** Provider's own symbol, e.g. BTCUSDT. */
  providerSymbol: string;
  /** Asset symbol used in NULL, e.g. BTC. */
  base: string;
  /** Quote currency, e.g. USDT. */
  quote: string;
};

/** Why an instrument is not part of a session. Reported, never silently dropped. */
export type ExclusionReason =
  | 'not_listed_on_date' // no dataset file for one of the days the window touches
  | 'checksum_mismatch'
  | 'download_failed'
  | 'parse_failed'
  | 'no_price_before_open' // first trade after the history window began: no honest opening price
  | 'too_sparse' // too few trades in the window to form a market
  | 'duplicate_base' // another quote currency already supplies this base asset
  | 'leveraged_token'
  | 'stablecoin_or_fiat'
  | 'near_duplicate' // wrapped/staked copy of another asset
  | 'quote_not_allowed'
  | 'limit_reached'; // asset cap configured for the pack

export type Exclusion = { providerSymbol: string; reason: ExclusionReason; detail?: string };

/** UTC window covering pre-session history + live session, on whole seconds. */
export type MarketWindow = {
  /** Inclusive start (ms since epoch, UTC). */
  startMs: number;
  /** Exclusive end (ms since epoch, UTC). */
  endMs: number;
  /** Session open (ms since epoch, UTC). startMs <= openMs < endMs. */
  openMs: number;
};

/**
 * Genuine 1-second bars for one instrument, ordered by time, one row per second
 * that appears in the source. Seconds with no row are gaps (handled by the tape builder).
 */
export type SecondSeries = {
  instrument: Instrument;
  /** Open time of each bar, ms since epoch (normalised from s/ms/µs/ns sources). */
  time: Float64Array;
  open: Float64Array;
  high: Float64Array;
  low: Float64Array;
  close: Float64Array;
  /** Quote-asset volume (USDT etc.). */
  quoteVolume: Float64Array;
  /** Quote volume where the taker was the buyer. */
  takerBuyQuote: Float64Array;
  trades: Float64Array;
  /** Smallest price increment observed in the source text (inferred tick size). */
  priceIncrement: number;
  /** Data-quality counters from parsing. */
  quality: SeriesQuality;
  /** 'klines-1s' or 'aggTrades' (1s bars aggregated from aggregated trades). */
  source: 'klines-1s' | 'aggTrades';
};

export type SeriesQuality = {
  rows: number;
  droppedInvalid: number;
  duplicates: number;
  outOfOrder: number;
  /** Timestamp unit detected in the source. */
  timestampUnit: 's' | 'ms' | 'us' | 'ns' | 'mixed';
};

/** Supplementary, non-price metadata (names, sectors, supply). Never used for prices. */
export type AssetMetadata = {
  symbol: string;
  name?: string;
  sector?: string;
  circulatingSupply?: number;
  /** Provider that supplied this record, e.g. 'coingecko' or 'curated'. */
  source: string;
};

export type ProgressEvent = {
  stage: 'discover' | 'download' | 'verify' | 'parse' | 'build' | 'write' | 'done';
  done: number;
  total: number;
  message?: string;
};

/**
 * A source of genuine historical market data. Implementations live outside NULL Core
 * (they need network and disk), e.g. src/node/market-data/binance.ts.
 */
export interface MarketDataProvider {
  readonly id: string;
  readonly name: string;
  readonly market: string;
  readonly licence: string;
  readonly attribution: string;
  /** Every instrument that is eligible and has data for the whole window. */
  discover(window: MarketWindow, opts?: { signal?: AbortSignal; onProgress?: (p: ProgressEvent) => void }): Promise<{ instruments: Instrument[]; excluded: Exclusion[] }>;
  /** Load (download, verify, cache, parse) 1-second series for the window. */
  loadSeries(
    instruments: Instrument[],
    window: MarketWindow,
    opts?: { signal?: AbortSignal; onProgress?: (p: ProgressEvent) => void },
  ): Promise<{ series: SecondSeries[]; excluded: Exclusion[] }>;
}

/** Supplementary metadata source (e.g. CoinGecko). Optional: sessions work without it. */
export interface MetadataProvider {
  readonly id: string;
  readonly attribution: string;
  lookup(symbols: string[], opts?: { signal?: AbortSignal }): Promise<Map<string, AssetMetadata>>;
}

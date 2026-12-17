import type { AssetMetadata, DataProvenance, Exclusion, MarketWindow, SecondSeries } from './types';

/**
 * HISTORICAL TAPE: genuine market data for every asset, synchronised to one UTC
 * window and one tick grid. Each tick bar is the exact aggregation of the genuine
 * 1-second bars inside it (first open, max high, min low, last close, summed
 * volume). Seconds with no source row are carried forward at the last genuine
 * close with zero volume and flagged; nothing is interpolated or invented.
 *
 * Tick i covers [window.startMs + i*tickSeconds, +tickSeconds). Its close is the
 * price at the END of that interval. Ticks [0, historyTicks) are pre-session
 * history; the close of tick historyTicks-1 is the price at session open.
 */
export type TapeAsset = {
  symbol: string;
  name: string;
  sector: string;
  quote: string;
  providerSymbol: string;
  /** Inferred exchange price increment (from the decimals in the source data). */
  priceIncrement: number;
  /** From supplementary metadata (e.g. CoinGecko). Current supply, not historical: used for an ESTIMATED cap only. */
  circulatingSupply?: number;
  metadataSource: string;
  source: SecondSeries['source'];
  /** Ticks with no genuine source row (carried forward). */
  filledTicks: number;
  droppedInvalidRows: number;
};

/** Public part of a tape: everything a client may know before settlement. The calendar date is NOT here. */
export type TapeHeader = {
  version: 1;
  id: string;
  tickSeconds: number;
  historyTicks: number;
  sessionTicks: number;
  totalTicks: number;
  /** Time of day (ms after UTC midnight) of session open. Lets the UI show a clock without revealing the date. */
  openTimeOfDayMs: number;
  provenance: Extract<DataProvenance, { kind: 'historical' }>;
  assets: TapeAsset[];
};

/** Sealed provenance: revealed only after settlement (it would let players look up the future). */
export type TapeSeal = {
  tapeId: string;
  window: MarketWindow;
  dates: string[];
  excluded: Exclusion[];
  builtAt: string;
};

export type TapeColumns = {
  open: Float64Array; high: Float64Array; low: Float64Array; close: Float64Array;
  quoteVolume: Float32Array; takerBuyQuote: Float32Array; trades: Float32Array;
  /** 1 = no genuine row in this tick (price carried forward). */
  filled: Uint8Array;
};

export type HistoricalTape = { header: TapeHeader; columns: TapeColumns[] };

export type TapeBuildConfig = {
  tickSeconds: number;
  /** An asset whose first genuine bar is later than this after window start is excluded. */
  maxLeadingGapSeconds: number;
  /** Minimum genuine trades during the live session window. */
  minSessionTrades: number;
  /** Optional cap on asset count. Selection uses PRE-SESSION volume only (no future data). */
  maxAssets: number | null;
  /** Symbols always kept when available (the client uses BTC as market reference). */
  required: string[];
};

export const DEFAULT_TAPE_BUILD: TapeBuildConfig = {
  tickSeconds: 5,
  maxLeadingGapSeconds: 300,
  minSessionTrades: 20,
  maxAssets: null,
  required: ['BTC'],
};

function allocColumns(T: number): TapeColumns {
  return {
    open: new Float64Array(T), high: new Float64Array(T), low: new Float64Array(T), close: new Float64Array(T),
    quoteVolume: new Float32Array(T), takerBuyQuote: new Float32Array(T), trades: new Float32Array(T), filled: new Uint8Array(T),
  };
}

/** Aggregate one genuine 1s series onto the tick grid. Returns null + reason if it cannot form an honest market. */
export function aggregateSeries(s: SecondSeries, window: MarketWindow, cfg: TapeBuildConfig): { cols: TapeColumns; filled: number; sessionTrades: number; historyQuoteVolume: number } | { error: Exclusion } {
  const ts = cfg.tickSeconds * 1000;
  const T = Math.round((window.endMs - window.startMs) / ts);
  const H = Math.round((window.openMs - window.startMs) / ts);
  const cols = allocColumns(T);
  let p = 0;
  const n = s.time.length;
  while (p < n && s.time[p] < window.startMs) p++;
  if (p >= n || s.time[p] >= window.openMs) {
    return { error: { providerSymbol: s.instrument.providerSymbol, reason: 'no_price_before_open', detail: p >= n ? 'No data in window' : 'First trade after session open' } };
  }
  if (s.time[p] - window.startMs > cfg.maxLeadingGapSeconds * 1000) {
    return { error: { providerSymbol: s.instrument.providerSymbol, reason: 'no_price_before_open', detail: `First bar ${Math.round((s.time[p] - window.startMs) / 1000)}s after window start` } };
  }
  let last = s.open[p];
  let filled = 0, sessionTrades = 0, historyQuoteVolume = 0;
  for (let i = 0; i < T; i++) {
    const end = window.startMs + (i + 1) * ts;
    let o = NaN, h = -Infinity, l = Infinity, qv = 0, tbq = 0, tr = 0;
    while (p < n && s.time[p] < end) {
      if (Number.isNaN(o)) o = s.open[p];
      if (s.high[p] > h) h = s.high[p];
      if (s.low[p] < l) l = s.low[p];
      last = s.close[p];
      qv += s.quoteVolume[p]; tbq += s.takerBuyQuote[p]; tr += s.trades[p];
      p++;
    }
    if (Number.isNaN(o)) {
      cols.open[i] = cols.high[i] = cols.low[i] = cols.close[i] = last;
      cols.filled[i] = 1;
      filled++;
    } else {
      cols.open[i] = o; cols.high[i] = h; cols.low[i] = l; cols.close[i] = last;
    }
    cols.quoteVolume[i] = qv; cols.takerBuyQuote[i] = tbq; cols.trades[i] = tr;
    if (i >= H) sessionTrades += tr; else historyQuoteVolume += qv;
  }
  if (sessionTrades < cfg.minSessionTrades) {
    return { error: { providerSymbol: s.instrument.providerSymbol, reason: 'too_sparse', detail: `${sessionTrades} trades in session window` } };
  }
  return { cols, filled, sessionTrades, historyQuoteVolume };
}

export function buildTape(input: {
  id: string;
  series: SecondSeries[];
  window: MarketWindow;
  provenance: Extract<DataProvenance, { kind: 'historical' }>;
  metadata?: Map<string, AssetMetadata>;
  config?: Partial<TapeBuildConfig>;
  excluded?: Exclusion[];
  builtAt?: string;
}): { tape: HistoricalTape; seal: TapeSeal } {
  const cfg = { ...DEFAULT_TAPE_BUILD, ...input.config };
  const { window } = input;
  const ts = cfg.tickSeconds * 1000;
  if ((window.endMs - window.startMs) % ts !== 0 || (window.openMs - window.startMs) % ts !== 0) throw new Error('Window must align to the tick grid');
  if (!(window.startMs <= window.openMs && window.openMs < window.endMs)) throw new Error('Invalid window');
  const excluded: Exclusion[] = [...(input.excluded ?? [])];
  type Ok = { s: SecondSeries; cols: TapeColumns; filled: number; hv: number };
  let ok: Ok[] = [];
  for (const s of input.series) {
    const r = aggregateSeries(s, window, cfg);
    if ('error' in r) excluded.push(r.error);
    else ok.push({ s, cols: r.cols, filled: r.filled, hv: r.historyQuoteVolume });
  }
  // Order by pre-session liquidity (known at session open), required symbols first.
  ok.sort((a, b) => Number(cfg.required.includes(b.s.instrument.base)) - Number(cfg.required.includes(a.s.instrument.base)) || b.hv - a.hv || a.s.instrument.base.localeCompare(b.s.instrument.base));
  if (cfg.maxAssets !== null && ok.length > cfg.maxAssets) {
    for (const x of ok.slice(cfg.maxAssets)) excluded.push({ providerSymbol: x.s.instrument.providerSymbol, reason: 'limit_reached', detail: `Asset cap ${cfg.maxAssets}` });
    ok = ok.slice(0, cfg.maxAssets);
  }
  for (const r of cfg.required) {
    if (!ok.some((x) => x.s.instrument.base === r)) throw new Error(`Required asset ${r} has no usable data for this window`);
  }
  const T = Math.round((window.endMs - window.startMs) / ts);
  const H = Math.round((window.openMs - window.startMs) / ts);
  const assets: TapeAsset[] = ok.map(({ s, filled }) => {
    const md = input.metadata?.get(s.instrument.base);
    return {
      symbol: s.instrument.base,
      name: md?.name ?? s.instrument.base,
      sector: md?.sector ?? 'Unclassified',
      quote: s.instrument.quote,
      providerSymbol: s.instrument.providerSymbol,
      priceIncrement: s.priceIncrement,
      circulatingSupply: md?.circulatingSupply,
      metadataSource: md?.source ?? 'none',
      source: s.source,
      filledTicks: filled,
      droppedInvalidRows: s.quality.droppedInvalid,
    };
  });
  const header: TapeHeader = {
    version: 1,
    id: input.id,
    tickSeconds: cfg.tickSeconds,
    historyTicks: H,
    sessionTicks: T - H,
    totalTicks: T,
    openTimeOfDayMs: ((window.openMs % 86_400_000) + 86_400_000) % 86_400_000,
    provenance: input.provenance,
    assets,
  };
  const dates: string[] = [];
  for (let d = Math.floor(window.startMs / 86_400_000) * 86_400_000; d < window.endMs; d += 86_400_000) dates.push(new Date(d).toISOString().slice(0, 10));
  return {
    tape: { header, columns: ok.map((x) => x.cols) },
    seal: { tapeId: input.id, window, dates, excluded, builtAt: input.builtAt ?? new Date(0).toISOString() },
  };
}

// ---------------------------------------------------------------------------
// Binary pack format (portable: Node, Electron renderer, browser)
//   "NULLTAPE" | u32 version | u32 headerBytes | header JSON | pad to 8
//   per asset: open f64[T] high f64[T] low f64[T] close f64[T] qv f32[T] tbq f32[T] trades f32[T] filled u8[T] pad to 8
// ---------------------------------------------------------------------------
const MAGIC = 'NULLTAPE';
const pad8 = (n: number) => (n + 7) & ~7;
const assetBytes = (T: number) => pad8(T * 8 * 4 + T * 4 * 3 + T);

export function encodeTape(tape: HistoricalTape): Uint8Array {
  const header = new TextEncoder().encode(JSON.stringify(tape.header));
  const T = tape.header.totalTicks;
  const headStart = 16;
  const dataStart = pad8(headStart + header.length);
  const out = new Uint8Array(dataStart + assetBytes(T) * tape.columns.length);
  const dv = new DataView(out.buffer);
  for (let i = 0; i < 8; i++) out[i] = MAGIC.charCodeAt(i);
  dv.setUint32(8, 1, true);
  dv.setUint32(12, header.length, true);
  out.set(header, headStart);
  let off = dataStart;
  for (const c of tape.columns) {
    for (const a of [c.open, c.high, c.low, c.close]) { out.set(new Uint8Array(a.buffer, a.byteOffset, a.byteLength), off); off += a.byteLength; }
    for (const a of [c.quoteVolume, c.takerBuyQuote, c.trades]) { out.set(new Uint8Array(a.buffer, a.byteOffset, a.byteLength), off); off += a.byteLength; }
    out.set(c.filled, off);
    off = pad8(off + T);
  }
  return out;
}

export function decodeTape(bytes: Uint8Array): HistoricalTape {
  for (let i = 0; i < 8; i++) if (bytes[i] !== MAGIC.charCodeAt(i)) throw new Error('Not a NULL tape file');
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const version = dv.getUint32(8, true);
  if (version !== 1) throw new Error(`Unsupported tape version ${version}`);
  const hl = dv.getUint32(12, true);
  const header = JSON.parse(new TextDecoder().decode(bytes.subarray(16, 16 + hl))) as TapeHeader;
  const T = header.totalTicks;
  const dataStart = pad8(16 + hl);
  if (bytes.byteLength < dataStart + assetBytes(T) * header.assets.length) throw new Error('Tape file is truncated');
  // Copy into an aligned buffer so typed-array views are valid regardless of the source offset.
  const aligned = bytes.byteOffset % 8 === 0 ? bytes : bytes.slice();
  const buf = aligned.buffer;
  const base = aligned.byteOffset;
  const columns: TapeColumns[] = [];
  let off = base + dataStart;
  for (let a = 0; a < header.assets.length; a++) {
    const f64 = () => { const v = new Float64Array(buf, off, T); off += T * 8; return v; };
    const f32 = () => { const v = new Float32Array(buf, off, T); off += T * 4; return v; };
    const open = f64(), high = f64(), low = f64(), close = f64();
    const quoteVolume = f32(), takerBuyQuote = f32(), trades = f32();
    const filled = new Uint8Array(buf, off, T);
    off = base + pad8(off - base + T);
    columns.push({ open, high, low, close, quoteVolume, takerBuyQuote, trades, filled });
  }
  return { header, columns };
}

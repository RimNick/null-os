import type { Exclusion, Instrument, MarketDataProvider, MarketWindow, ProgressEvent, SecondSeries } from '../../core/data/types';
import { DEFAULT_ELIGIBILITY, selectCandidates, type EligibilityConfig } from '../../core/data/binance/symbols';
import { parseAggTradesCsv, parseChecksumFile, parseKlinesCsv } from '../../core/data/binance/csv';
import { BINANCE_DOWNLOAD_BASES, BINANCE_LISTING_BASE, dailyKey, datesInWindow, parseS3Listing, symbolsPrefix, type BinanceDataset } from '../../core/data/binance/paths';
import { HttpClient, HttpError, mapLimit } from './http';
import { DiskCache } from './cache';
import { readZip, sha256Hex } from './zip';

export class ChecksumMismatchError extends Error {
  constructor(readonly key: string, readonly expected: string, readonly actual: string) {
    super(`Checksum mismatch for ${key}: expected ${expected}, got ${actual}`);
    this.name = 'ChecksumMismatchError';
  }
}

export type BinanceProviderOptions = {
  http?: HttpClient;
  cache: DiskCache;
  downloadBases?: string[];
  listingBase?: string;
  eligibility?: EligibilityConfig;
  /** Build 1s bars from aggTrades when the 1s kline archive is missing. */
  useAggTradesFallback?: boolean;
  /** Only use files already in the cache (offline practice). */
  offline?: boolean;
  symbolListTtlMs?: number;
  discoveryConcurrency?: number;
  downloadConcurrency?: number;
  /** Second pass for assets whose download failed (default true). */
  retryFailedDownloads?: boolean;
};

type Availability = Record<string, { k?: boolean; a?: boolean }>;

/**
 * Binance Public Data (https://data.binance.vision) spot provider.
 *
 * Discovery is automatic: the provider lists every spot symbol in the archive,
 * applies eligibility rules (quote currency, no leveraged tokens/stablecoins),
 * and keeps a symbol only if a daily archive exists for every UTC day the window
 * touches. Delisted pairs that traded on that date are included (no survivorship bias).
 *
 * Every archive is verified against Binance's published SHA-256 .CHECKSUM before use
 * and stored in the cache with its checksum; cached files are re-verified on read.
 */
export class BinancePublicDataProvider implements MarketDataProvider {
  readonly id = 'binance-spot';
  readonly name = 'Binance Public Data';
  readonly market = 'spot';
  readonly licence = 'Binance Vision Dataset Terms (CC BY-NC-SA 4.0, non-commercial; commercial use needs a Binance enterprise data licence)';
  readonly attribution = 'Historical market data: Binance Vision (data.binance.vision), CC BY-NC-SA 4.0';
  readonly http: HttpClient;
  readonly cache: DiskCache;
  private bases: string[];
  private listingBase: string;
  private cfg: EligibilityConfig;
  private aggFallback: boolean;
  private offline: boolean;
  private ttl: number;
  private discC: number;
  private dlC: number;
  /** Which download base answered last (data.binance.vision first, bucket fallback). */
  preferredBase = 0;
  readonly stats = { downloaded: 0, fromCache: 0, checksumFailures: 0, baseFallbacks: 0, retriedOk: 0 };
  /** Retry assets whose download failed once more after the first pass. */
  retryFailed: boolean;

  constructor(opts: BinanceProviderOptions) {
    this.http = opts.http ?? new HttpClient();
    this.cache = opts.cache;
    this.bases = opts.downloadBases ?? BINANCE_DOWNLOAD_BASES;
    this.listingBase = opts.listingBase ?? BINANCE_LISTING_BASE;
    this.cfg = opts.eligibility ?? DEFAULT_ELIGIBILITY;
    this.aggFallback = opts.useAggTradesFallback ?? true;
    this.offline = opts.offline ?? false;
    this.ttl = opts.symbolListTtlMs ?? 24 * 3600_000;
    this.discC = opts.discoveryConcurrency ?? 8;
    this.dlC = opts.downloadConcurrency ?? 4;
    this.retryFailed = opts.retryFailedDownloads ?? true;
  }

  // ---------------------------------------------------------------- listing
  private async listPage(prefix: string, marker: string | null, delimiter: boolean, signal?: AbortSignal) {
    const q = new URLSearchParams({ prefix });
    if (delimiter) q.set('delimiter', '/');
    if (marker) q.set('marker', marker);
    const xml = (await this.http.get(`${this.listingBase}?${q.toString()}`, 'text', { signal })) as string | null;
    if (xml === null) throw new Error('Archive listing unavailable');
    return parseS3Listing(xml);
  }

  /** All spot symbols that have daily archives for a dataset (cached for symbolListTtlMs). */
  async listSymbols(dataset: BinanceDataset = 'klines-1s', signal?: AbortSignal): Promise<string[]> {
    const key = `binance/listing/${dataset}.json`;
    const cached = await this.cache.readText(key);
    const parsed = cached ? (JSON.parse(cached) as { fetchedAt: number; symbols: string[] }) : null;
    if (parsed && (this.offline || Date.now() - parsed.fetchedAt < this.ttl)) return parsed.symbols;
    if (this.offline) throw new Error('Offline and no cached symbol list');
    try {
      const prefix = symbolsPrefix(dataset);
      const symbols: string[] = [];
      let marker: string | null = null;
      for (let page = 0; page < 50; page++) {
        const r = await this.listPage(prefix, marker, true, signal);
        for (const p of r.prefixes) {
          const sym = p.slice(prefix.length).replace(/\/$/, '');
          if (sym) symbols.push(sym);
        }
        if (!r.truncated || !r.nextMarker) break;
        marker = r.nextMarker;
      }
      await this.cache.write(key, JSON.stringify({ fetchedAt: Date.now(), symbols }));
      return symbols;
    } catch (e) {
      if (parsed) return parsed.symbols; // stale cache beats nothing when the network drops
      throw e;
    }
  }

  /** Does a daily archive exist? Results are cached per date (archives are immutable once published). */
  private async exists(dataset: BinanceDataset, symbol: string, date: string, avail: Availability, signal?: AbortSignal): Promise<boolean> {
    const key = dailyKey(dataset, symbol, date);
    // Offline: only archives that are actually in the cache count, whatever was listed earlier.
    if (this.offline) return this.cache.exists(`binance/${key}`);
    const slot = (avail[symbol] ??= {});
    const field = dataset === 'klines-1s' ? 'k' : 'a';
    if (slot[field] !== undefined) return slot[field]!;
    if (await this.cache.exists(`binance/${key}`)) return (slot[field] = true);
    const r = await this.listPage(key, null, false, signal);
    return (slot[field] = r.keys.some((k) => k.key === key));
  }

  async discover(window: MarketWindow, opts: { signal?: AbortSignal; onProgress?: (p: ProgressEvent) => void } = {}) {
    const dates = datesInWindow(window.startMs, window.endMs);
    const symbols = await this.listSymbols('klines-1s', opts.signal);
    const klineSet = new Set(symbols);
    let aggSymbols = new Set<string>();
    if (this.aggFallback) {
      try { aggSymbols = new Set(await this.listSymbols('aggTrades', opts.signal)); } catch { /* fallback unavailable */ }
    }
    const { byBase, excluded } = selectCandidates([...new Set([...symbols, ...aggSymbols])], this.cfg, this.id);
    const avail = new Map<string, Availability>();
    for (const d of dates) {
      const t = await this.cache.readText(`binance/availability/${d}.json`);
      avail.set(d, t ? JSON.parse(t) : {});
    }
    const bases = [...byBase.keys()];
    let done = 0;
    const chosen = await mapLimit(bases, this.discC, async (base) => {
      const cands = byBase.get(base)!;
      let pick: Instrument | null = null;
      for (const c of cands) {
        let all = true;
        for (const d of dates) {
          const a = avail.get(d)!;
          const k = klineSet.has(c.providerSymbol) && (await this.exists('klines-1s', c.providerSymbol, d, a, opts.signal));
          const g = !k && this.aggFallback && aggSymbols.has(c.providerSymbol) && (await this.exists('aggTrades', c.providerSymbol, d, a, opts.signal));
          if (!k && !g) { all = false; break; }
        }
        if (all) { pick = c; break; }
      }
      opts.onProgress?.({ stage: 'discover', done: ++done, total: bases.length, message: base });
      return { base, pick, cands };
    }, opts.signal);
    if (!this.offline) for (const d of dates) await this.cache.write(`binance/availability/${d}.json`, JSON.stringify(avail.get(d)));
    const instruments: Instrument[] = [];
    for (const { pick, cands } of chosen) {
      if (pick) {
        instruments.push(pick);
        for (const c of cands) if (c !== pick) excluded.push({ providerSymbol: c.providerSymbol, reason: 'duplicate_base', detail: `${pick.providerSymbol} preferred` });
      } else {
        for (const c of cands) excluded.push({ providerSymbol: c.providerSymbol, reason: 'not_listed_on_date', detail: dates.join(', ') });
      }
    }
    return { instruments, excluded };
  }

  /**
   * Size in bytes of a 1s kline archive (null if missing). Used to pre-rank assets by
   * the PREVIOUS day's activity when an asset cap is set, so selection never uses
   * information from the session day itself.
   */
  async archiveSize(symbol: string, date: string, signal?: AbortSignal): Promise<number | null> {
    if (this.offline) return null;
    const key = dailyKey('klines-1s', symbol, date);
    const r = await this.listPage(key, null, false, signal);
    return r.keys.find((k) => k.key === key)?.size ?? null;
  }

  get discoveryConcurrency() { return this.discC; }

  // --------------------------------------------------------------- download
  private async getFromBases(path: string, kind: 'text' | 'bytes', signal?: AbortSignal): Promise<string | Uint8Array | null> {
    let lastErr: unknown = null;
    const first = this.preferredBase; // snapshot: other workers may switch the preference meanwhile
    for (let k = 0; k < this.bases.length; k++) {
      const i = (first + k) % this.bases.length;
      try {
        const r = await this.http.get(`${this.bases[i]}/${path}`, kind, { signal });
        if (i !== this.preferredBase) { this.preferredBase = i; this.stats.baseFallbacks++; }
        return r;
      } catch (e) {
        if (signal?.aborted) throw e;
        // 4xx other than 403/429 is an answer from the archive, not a reachability problem.
        if (e instanceof HttpError && e.status !== 403 && e.status !== 429 && e.status < 500) throw e;
        lastErr = e;
      }
    }
    throw lastErr ?? new Error(`Unable to fetch ${path}`);
  }

  /**
   * Return a verified archive, from cache or network. null = archive does not exist.
   * Throws ChecksumMismatchError if the download repeatedly fails verification.
   */
  async fetchVerified(key: string, signal?: AbortSignal): Promise<Uint8Array | null> {
    const cacheKey = `binance/${key}`;
    const [cz, cs] = await Promise.all([this.cache.read(cacheKey), this.cache.readText(`${cacheKey}.CHECKSUM`)]);
    if (cz && cs) {
      const sum = parseChecksumFile(cs);
      if (sum && sha256Hex(cz) === sum.sha256) { this.stats.fromCache++; return cz; }
      await this.cache.remove(cacheKey); // corrupted cache entry: refetch
    }
    if (this.offline) return null;
    const sumText = (await this.getFromBases(`${key}.CHECKSUM`, 'text', signal)) as string | null;
    if (sumText === null) return null;
    const sum = parseChecksumFile(sumText);
    if (!sum) throw new Error(`Unreadable checksum file for ${key}`);
    let lastActual = '';
    for (let attempt = 0; attempt < 2; attempt++) {
      const zip = (await this.getFromBases(key, 'bytes', signal)) as Uint8Array | null;
      if (zip === null) return null;
      lastActual = sha256Hex(zip);
      if (lastActual === sum.sha256) {
        await this.cache.write(cacheKey, zip);
        await this.cache.write(`${cacheKey}.CHECKSUM`, sumText);
        this.stats.downloaded++;
        return zip;
      }
      this.stats.checksumFailures++;
    }
    throw new ChecksumMismatchError(key, sum.sha256, lastActual);
  }

  private async loadDay(inst: Instrument, date: string, window: MarketWindow, signal?: AbortSignal): Promise<SecondSeries | Exclusion> {
    const range = { fromMs: window.startMs, toMs: window.endMs };
    for (const dataset of (this.aggFallback ? ['klines-1s', 'aggTrades'] : ['klines-1s']) as BinanceDataset[]) {
      const key = dailyKey(dataset, inst.providerSymbol, date);
      let zip: Uint8Array | null;
      try {
        zip = await this.fetchVerified(key, signal);
      } catch (e) {
        if (signal?.aborted) throw e;
        if (e instanceof ChecksumMismatchError) return { providerSymbol: inst.providerSymbol, reason: 'checksum_mismatch', detail: key };
        return { providerSymbol: inst.providerSymbol, reason: 'download_failed', detail: `${key}: ${(e as Error).message}` };
      }
      if (!zip) continue;
      try {
        const entries = readZip(zip).filter((e) => e.name.toLowerCase().endsWith('.csv'));
        if (entries.length !== 1) throw new Error(`Expected one CSV, found ${entries.length}`);
        const text = new TextDecoder().decode(entries[0].data);
        return dataset === 'klines-1s' ? parseKlinesCsv(text, inst, range) : parseAggTradesCsv(text, inst, range);
      } catch (e) {
        return { providerSymbol: inst.providerSymbol, reason: 'parse_failed', detail: `${key}: ${(e as Error).message}` };
      }
    }
    return { providerSymbol: inst.providerSymbol, reason: 'not_listed_on_date', detail: date };
  }

  async loadSeries(instruments: Instrument[], window: MarketWindow, opts: { signal?: AbortSignal; onProgress?: (p: ProgressEvent) => void } = {}) {
    const dates = datesInWindow(window.startMs, window.endMs);
    const excluded: Exclusion[] = [];
    const series: SecondSeries[] = [];
    let done = 0;
    const loadOne = async (inst: Instrument): Promise<Exclusion | null> => {
      const days: SecondSeries[] = [];
      for (const d of dates) {
        const r = await this.loadDay(inst, d, window, opts.signal);
        if ('reason' in r) return r;
        days.push(r);
      }
      series.push(concatSeries(days));
      return null;
    };
    const failed: Array<{ inst: Instrument; ex: Exclusion }> = [];
    await mapLimit(instruments, this.dlC, async (inst) => {
      const ex = await loadOne(inst);
      if (ex) {
        // Network hiccups are retried once at the end (archives already verified stay cached).
        if (ex.reason === 'download_failed' && this.retryFailed) failed.push({ inst, ex });
        else excluded.push(ex);
      }
      opts.onProgress?.({ stage: 'download', done: ++done, total: instruments.length, message: inst.providerSymbol });
    }, opts.signal);
    if (failed.length) {
      let rdone = 0;
      await mapLimit(failed, Math.max(1, Math.floor(this.dlC / 2)), async ({ inst }) => {
        const again = await loadOne(inst);
        if (again) excluded.push(again);
        else this.stats.retriedOk++;
        opts.onProgress?.({ stage: 'download', done: ++rdone, total: failed.length, message: `retrying ${inst.providerSymbol}` });
      }, opts.signal);
    }
    series.sort((a, b) => a.instrument.base.localeCompare(b.instrument.base));
    return { series, excluded };
  }
}

/** Join consecutive daily series for one instrument (inputs are each time-sorted and in date order). */
export function concatSeries(days: SecondSeries[]): SecondSeries {
  if (days.length === 1) return days[0];
  const cat = (pick: (s: SecondSeries) => Float64Array) => {
    const out = new Float64Array(days.reduce((n, s) => n + pick(s).length, 0));
    let o = 0;
    for (const s of days) { out.set(pick(s), o); o += pick(s).length; }
    return out;
  };
  const q = days.map((d) => d.quality);
  return {
    instrument: days[0].instrument,
    time: cat((s) => s.time), open: cat((s) => s.open), high: cat((s) => s.high), low: cat((s) => s.low), close: cat((s) => s.close),
    quoteVolume: cat((s) => s.quoteVolume), takerBuyQuote: cat((s) => s.takerBuyQuote), trades: cat((s) => s.trades),
    priceIncrement: Math.min(...days.map((d) => d.priceIncrement)),
    quality: {
      rows: q.reduce((s, x) => s + x.rows, 0),
      droppedInvalid: q.reduce((s, x) => s + x.droppedInvalid, 0),
      duplicates: q.reduce((s, x) => s + x.duplicates, 0),
      outOfOrder: q.reduce((s, x) => s + x.outOfOrder, 0),
      timestampUnit: q.every((x) => x.timestampUnit === q[0].timestampUnit) ? q[0].timestampUnit : 'mixed',
    },
    source: days.some((d) => d.source === 'aggTrades') ? 'aggTrades' : 'klines-1s',
  };
}

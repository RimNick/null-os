import { randomInt } from 'node:crypto';
import type { Exclusion, MarketDataProvider, MarketWindow, MetadataProvider, ProgressEvent } from '../../core/data/types';
import { buildTape, type TapeBuildConfig } from '../../core/data/tape';
import { mergeMetadata } from '../../core/data/sectors';
import { DEFAULT_HISTORICAL_DATA } from '../../core/config';
import { utcDate } from '../../core/data/binance/paths';
import { BinancePublicDataProvider } from './binance';
import { mapLimit } from './http';
import { PackStore, newPackId, type PackSummary } from './packs';

export type WindowRequest =
  /** Exact window (tools/tests). openUtc = 'YYYY-MM-DDTHH:MM' (UTC). */
  | { kind: 'exact'; openUtc: string }
  /** Random date in range; the player is not told which (default for play). */
  | { kind: 'random'; earliest?: string; latestOffsetDays?: number; nowMs?: number };

export type PrepareOptions = {
  provider: MarketDataProvider;
  metadata?: MetadataProvider | null;
  store: PackStore;
  window: WindowRequest;
  /** Live market seconds (15:00 x 8 = 7,200). */
  sessionSeconds: number;
  historySeconds?: number;
  tickSeconds?: number;
  /** Cap on assets (null = every eligible asset). */
  maxAssets?: number | null;
  build?: Partial<TapeBuildConfig>;
  signal?: AbortSignal;
  onProgress?: (p: ProgressEvent) => void;
};

export type PrepareResult = { summary: PackSummary; excluded: Exclusion[]; window: MarketWindow; discovered: number };

/** Resolve a window request to aligned UTC milliseconds. */
export function resolveWindow(req: WindowRequest, sessionSeconds: number, historySeconds: number, tickSeconds: number): MarketWindow {
  const align = 5 * 60_000;
  let openMs: number;
  if (req.kind === 'exact') {
    const m = /^(\d{4}-\d{2}-\d{2})T(\d{2}):(\d{2})$/.exec(req.openUtc);
    if (!m) throw new Error('openUtc must be YYYY-MM-DDTHH:MM (UTC)');
    openMs = Date.parse(`${m[1]}T${m[2]}:${m[3]}:00Z`);
    if (!Number.isFinite(openMs)) throw new Error('Invalid date');
  } else {
    const now = req.nowMs ?? Date.now();
    const earliest = Date.parse(`${req.earliest ?? DEFAULT_HISTORICAL_DATA.earliestDate}T00:00:00Z`);
    const latest = Math.floor(now / 86_400_000) * 86_400_000 - (req.latestOffsetDays ?? DEFAULT_HISTORICAL_DATA.latestOffsetDays) * 86_400_000;
    // Whole window must end before `latest` (archives for recent days may not be published yet).
    const lo = earliest + historySeconds * 1000;
    const hi = latest - sessionSeconds * 1000;
    if (hi <= lo) throw new Error('Date range too small');
    openMs = lo + randomInt(0, Math.floor((hi - lo) / align)) * align;
  }
  if (openMs % (tickSeconds * 1000) !== 0) throw new Error('Session open must align to the tick size');
  return { startMs: openMs - historySeconds * 1000, openMs, endMs: openMs + sessionSeconds * 1000 };
}

/**
 * Prepare an offline historical session pack:
 *   discover eligible pairs -> (optional cap by previous-day activity) -> download + verify
 *   -> parse -> synchronise onto one tick grid -> metadata -> write pack.
 */
export async function prepareHistoricalPack(o: PrepareOptions): Promise<PrepareResult> {
  const historySeconds = o.historySeconds ?? DEFAULT_HISTORICAL_DATA.historySeconds;
  const tickSeconds = o.tickSeconds ?? DEFAULT_HISTORICAL_DATA.tickSeconds;
  const window = resolveWindow(o.window, o.sessionSeconds, historySeconds, tickSeconds);
  const progress = o.onProgress ?? (() => undefined);
  const { instruments: found, excluded } = await o.provider.discover(window, { signal: o.signal, onProgress: progress });
  let instruments = found;
  const maxAssets = o.maxAssets ?? null;
  const required = o.build?.required ?? ['BTC'];
  if (maxAssets !== null && instruments.length > maxAssets && o.provider instanceof BinancePublicDataProvider) {
    // Pre-rank by the PREVIOUS day's archive size (activity proxy known before the session day).
    const prevDay = utcDate(window.startMs - 86_400_000);
    const p = o.provider;
    let done = 0;
    const sizes = await mapLimit(instruments, p.discoveryConcurrency, async (inst) => {
      let size = 0;
      try { size = (await p.archiveSize(inst.providerSymbol, prevDay, o.signal)) ?? 0; } catch { size = 0; }
      progress({ stage: 'discover', done: ++done, total: instruments.length, message: `ranking ${inst.base}` });
      return size;
    }, o.signal);
    const ranked = instruments.map((inst, i) => ({ inst, size: sizes[i] })).sort((a, b) => Number(required.includes(b.inst.base)) - Number(required.includes(a.inst.base)) || b.size - a.size);
    // Download a margin above the cap; the final cut uses pre-session volume from the data itself.
    const keep = Math.min(ranked.length, Math.ceil(maxAssets * 1.2) + required.length);
    for (const r of ranked.slice(keep)) excluded.push({ providerSymbol: r.inst.providerSymbol, reason: 'limit_reached', detail: `Asset cap ${maxAssets} (ranked by previous-day activity)` });
    instruments = ranked.slice(0, keep).map((r) => r.inst);
  }
  const loaded = await o.provider.loadSeries(instruments, window, { signal: o.signal, onProgress: progress });
  excluded.push(...loaded.excluded);
  progress({ stage: 'build', done: 0, total: 1, message: 'Synchronising assets' });
  let supplementary = null;
  if (o.metadata) {
    try { supplementary = await o.metadata.lookup(loaded.series.map((s) => s.instrument.base), { signal: o.signal }); } catch { supplementary = null; }
  }
  const metadata = mergeMetadata(loaded.series.map((s) => s.instrument.base), supplementary);
  const id = newPackId();
  const { tape, seal } = buildTape({
    id,
    series: loaded.series,
    window,
    metadata,
    excluded,
    builtAt: new Date().toISOString(),
    config: { ...o.build, tickSeconds, maxAssets },
    provenance: {
      kind: 'historical',
      label: `Historical market · ${o.provider.name} (${o.provider.market})`,
      providerId: o.provider.id,
      providerName: o.provider.name,
      market: o.provider.market,
      sourceResolution: '1-second candles',
      licence: o.provider.licence,
      attribution: [o.provider.attribution, o.metadata && supplementary?.size ? o.metadata.attribution : null].filter(Boolean).join(' · '),
      executionModel: 'estimated',
    },
  });
  progress({ stage: 'write', done: 0, total: 1 });
  const summary = await o.store.write(tape, seal);
  progress({ stage: 'done', done: 1, total: 1 });
  return { summary, excluded: seal.excluded, window, discovered: found.length };
}

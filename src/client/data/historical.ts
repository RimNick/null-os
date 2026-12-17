import { decodeTape, type HistoricalTape } from '../../core/data/tape';
import { HistoricalMarketSession } from '../../core/market/historical';
import type { MatchConfig } from '../../core/config';

/**
 * Renderer-side access to historical packs. Downloading, checksum verification and
 * caching happen in the desktop main process; in a plain browser this is unavailable.
 */
export const historicalAvailable = () => typeof window !== 'undefined' && !!window.nullData;

/** Electron wraps main-process errors as "Error invoking remote method 'x': Error: msg". Keep only msg. */
export function cleanIpcError(e: unknown): string {
  const raw = e instanceof Error ? e.message : String(e);
  return raw.replace(/^Error invoking remote method '[^']+':\s*/, '').replace(/^(Error|TypeError):\s*/, '');
}

export async function loadTape(packId: string): Promise<HistoricalTape> {
  if (!window.nullData) throw new Error('Historical market data needs the NULL desktop app.');
  let bytes: Uint8Array | ArrayBuffer;
  try { bytes = await window.nullData.load(packId); } catch (e) { throw new Error(cleanIpcError(e)); }
  return decodeTape(bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes as ArrayBuffer));
}

/** Deterministic factory for LocalMatch (same tape => same session; used for crash recovery too). */
export function historicalFactory(tape: HistoricalTape) {
  return (cfg: MatchConfig) => new HistoricalMarketSession(tape, cfg.market, cfg.execution, cfg.matchSeconds * cfg.acceleration);
}

export function formatBytes(n: number) {
  if (n >= 1e9) return `${(n / 1e9).toFixed(2)} GB`;
  if (n >= 1e6) return `${(n / 1e6).toFixed(1)} MB`;
  if (n >= 1e3) return `${(n / 1e3).toFixed(0)} KB`;
  return `${n} B`;
}

export const EXCLUSION_LABELS: Record<string, string> = {
  not_listed_on_date: 'Not trading on that date',
  checksum_mismatch: 'Failed checksum verification',
  download_failed: 'Download failed',
  parse_failed: 'Unreadable data',
  no_price_before_open: 'No price before session open (new listing)',
  too_sparse: 'Too few trades',
  duplicate_base: 'Same asset on another quote currency',
  leveraged_token: 'Leveraged token',
  stablecoin_or_fiat: 'Stablecoin or fiat',
  near_duplicate: 'Wrapped or staked copy',
  quote_not_allowed: 'Unsupported symbol',
  limit_reached: 'Outside asset cap',
};

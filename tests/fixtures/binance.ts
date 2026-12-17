/**
 * TEST FIXTURES ONLY. Generates CSV text in the exact Binance Public Data layout
 * from a deterministic, made-up price path. These are not market data and are never
 * shipped or shown in the game. Live verification against genuine archives is in
 * tests/live-binance.test.ts (opt-in, needs network).
 */
import type { DataProvenance, Instrument, SecondSeries } from '../../src/core/data/types';
import { parseKlinesCsv } from '../../src/core/data/binance/csv';
import { buildTape, type HistoricalTape } from '../../src/core/data/tape';
import { mergeMetadata } from '../../src/core/data/sectors';

export const T0 = Date.UTC(2025, 9, 10, 17, 0, 0); // 17:00 UTC
export const PROV: Extract<DataProvenance, { kind: 'historical' }> = {
  kind: 'historical', label: 'test', providerId: 'binance-spot', providerName: 'Binance Public Data', market: 'spot',
  sourceResolution: '1-second candles', licence: 'test', attribution: 'test', executionModel: 'estimated',
};

export const inst = (base: string, quote = 'USDT'): Instrument => ({ providerId: 'binance-spot', providerSymbol: base + quote, base, quote });

export type FixtureOpts = {
  startMs: number;
  seconds: number;
  price: number;
  /** Price multiplier path: f(secondIndex) -> relative level (1 = start). */
  path?: (i: number) => number;
  /** Quote volume per second. */
  volume?: (i: number) => number;
  unit?: 'ms' | 'us';
  /** Seconds to omit (gaps). */
  gaps?: (i: number) => boolean;
  decimals?: number;
  header?: boolean;
};

export function klineCsv(o: FixtureOpts): string {
  const lines: string[] = [];
  if (o.header) lines.push('open_time,open,high,low,close,volume,close_time,quote_volume,count,taker_buy_volume,taker_buy_quote_volume,ignore');
  const dec = o.decimals ?? 2;
  const path = o.path ?? ((i) => 1 + 0.001 * Math.sin(i / 30));
  const vol = o.volume ?? (() => 1000);
  let prev = o.price * path(0);
  for (let i = 0; i < o.seconds; i++) {
    if (o.gaps?.(i)) continue;
    const c = o.price * path(i);
    const open = prev, close = c;
    const high = Math.max(open, close) * 1.0001, low = Math.min(open, close) * 0.9999;
    const t = o.startMs + i * 1000;
    const ts = o.unit === 'us' ? `${t}000` : `${t}`;
    const cts = o.unit === 'us' ? `${t + 999}999` : `${t + 999}`;
    const q = vol(i);
    const f = (x: number) => x.toFixed(dec) + '0'.repeat(Math.max(0, 8 - dec)); // Binance prints 8 decimals
    lines.push([ts, f(open), f(high), f(low), f(close), (q / c).toFixed(8), cts, q.toFixed(8), q > 0 ? '7' : '0', (q / c / 2).toFixed(8), (q / 2).toFixed(8), '0'].join(','));
    prev = c;
  }
  return lines.join('\n') + '\n';
}

export function series(base: string, o: FixtureOpts): SecondSeries {
  return parseKlinesCsv(klineCsv(o), inst(base));
}

/** Three-asset fixture tape: 30 min history + (seconds-1800) s session, 5 s ticks. sessionPath shapes the live part. */
export function fixtureTape(opts: { sessionPath?: (i: number) => number; seconds?: number } = {}): HistoricalTape {
  const secs = opts.seconds ?? 3600;
  const mk = (base: string, price: number, beta: number, dec = 2): SecondSeries =>
    series(base, { startMs: T0, seconds: secs, price, decimals: dec, path: (i) => (i < 1800 ? 1 + 0.002 * Math.sin(i / 40) * beta : (opts.sessionPath?.(i - 1800) ?? 1) * (1 + 0.002 * Math.sin(i / 40) * beta)), volume: (i) => 2000 + 500 * Math.cos(i / 77) });
  return buildTape({ id: 'fixture1', series: [mk('BTC', 60000, 1), mk('ETH', 3000, 1.2), mk('DOGE', 0.15, 1.6, 5)], window: { startMs: T0, openMs: T0 + 1800_000, endMs: T0 + secs * 1000 }, provenance: PROV, metadata: mergeMetadata(['BTC', 'ETH', 'DOGE'], null) }).tape;
}

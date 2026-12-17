/**
 * LIVE verification against genuine Binance Public Data archives. Opt-in (needs network):
 *   NULL_LIVE_DATA=1 npx vitest run tests/live-binance.test.ts
 * Uses data.binance.vision, falling back to its official S3 bucket endpoint.
 */
import { describe, expect, it } from 'vitest';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { BinancePublicDataProvider, DiskCache, HttpClient, readZip } from '../src/node/market-data';
import { parseAggTradesCsv, parseKlinesCsv } from '../src/core/data/binance/csv';

const live = !!process.env.NULL_LIVE_DATA;
const dir = process.env.NULL_LIVE_CACHE ?? mkdtempSync(join(tmpdir(), 'null-live-'));
const provider = new BinancePublicDataProvider({ cache: new DiskCache(dir), http: new HttpClient({ concurrency: 4 }) });
const inst = (s: string, base: string) => ({ providerId: 'binance-spot', providerSymbol: s, base, quote: 'USDT' });
const csvOf = (zip: Uint8Array) => new TextDecoder().decode(readZip(zip)[0].data);

describe.skipIf(!live)('LIVE: Binance Public Data', () => {
  it('lists thousands of spot symbols automatically', async () => {
    const syms = await provider.listSymbols('klines-1s');
    expect(syms.length).toBeGreaterThan(1500);
    expect(syms).toContain('BTCUSDT');
  }, 120_000);

  it('verifies a genuine 2025 1-second archive (microsecond timestamps) and preserves the 10 Oct 2025 crash', async () => {
    const zip = await provider.fetchVerified('data/spot/daily/klines/BTCUSDT/1s/BTCUSDT-1s-2025-10-10.zip');
    expect(zip).not.toBeNull();
    const s = parseKlinesCsv(csvOf(zip!), inst('BTCUSDT', 'BTC'));
    expect(s.quality.timestampUnit).toBe('us');
    expect(s.time.length).toBe(86400);
    expect(s.time[0]).toBe(Date.UTC(2025, 9, 10));
    expect(s.priceIncrement).toBeCloseTo(0.01, 12);
    let low = Infinity;
    for (let i = 0; i < s.time.length; i++) if (s.time[i] >= Date.UTC(2025, 9, 10, 21) && s.time[i] < Date.UTC(2025, 9, 10, 21, 30)) low = Math.min(low, s.low[i]);
    expect(low).toBeLessThan(105_000); // genuine intraday crash low on Binance spot
  }, 180_000);

  it('verifies a genuine 2024 archive (millisecond timestamps)', async () => {
    const zip = await provider.fetchVerified('data/spot/daily/klines/ETHUSDT/1s/ETHUSDT-1s-2024-03-05.zip');
    const s = parseKlinesCsv(csvOf(zip!), inst('ETHUSDT', 'ETH'));
    expect(s.quality.timestampUnit).toBe('ms');
    expect(s.time[0]).toBe(Date.UTC(2024, 2, 5));
    expect(s.quality.droppedInvalid).toBe(0);
  }, 180_000);

  it('aggTrades rebuilt into 1s bars agree with Binance 1s klines', async () => {
    const date = '2025-10-10';
    const kz = await provider.fetchVerified(`data/spot/daily/klines/ARBUSDT/1s/ARBUSDT-1s-${date}.zip`);
    const az = await provider.fetchVerified(`data/spot/daily/aggTrades/ARBUSDT/ARBUSDT-aggTrades-${date}.zip`);
    const k = parseKlinesCsv(csvOf(kz!), inst('ARBUSDT', 'ARB'));
    const a = parseAggTradesCsv(csvOf(az!), inst('ARBUSDT', 'ARB'));
    const byT = new Map<number, number>();
    for (let i = 0; i < k.time.length; i++) byT.set(k.time[i], i);
    let compared = 0, closeMatch = 0, volErr = 0, volTot = 0;
    for (let i = 0; i < a.time.length; i++) {
      const j = byT.get(a.time[i]);
      if (j === undefined) continue;
      compared++;
      if (Math.abs(a.close[i] - k.close[j]) < 1e-12) closeMatch++;
      volErr += Math.abs(a.quoteVolume[i] - k.quoteVolume[j]);
      volTot += k.quoteVolume[j];
    }
    expect(compared).toBeGreaterThan(10_000);
    expect(closeMatch / compared).toBeGreaterThan(0.99);
    expect(volErr / volTot).toBeLessThan(0.01);
    console.log(JSON.stringify({ compared, closeMatchRate: closeMatch / compared, relativeVolumeError: volErr / volTot }));
  }, 300_000);
});

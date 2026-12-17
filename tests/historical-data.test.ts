import { describe, expect, it } from 'vitest';
import { parseAggTradesCsv, parseChecksumFile, parseKlinesCsv, significantDecimals, timestampUnit, toEpochMs } from '../src/core/data/binance/csv';
import { isLeveragedToken, selectCandidates, splitSymbol } from '../src/core/data/binance/symbols';
import { dailyKey, datesInWindow, parseS3Listing } from '../src/core/data/binance/paths';
import { buildTape, decodeTape, encodeTape } from '../src/core/data/tape';
import { sealTape, FutureDataError } from '../src/core/data/sealed';
import { mergeMetadata } from '../src/core/data/sectors';
import { inst, klineCsv, series, T0, PROV } from './fixtures/binance';

describe('Binance CSV parsing', () => {
  it('detects and normalises s / ms / µs / ns timestamps', () => {
    expect(timestampUnit(1735689600)).toBe('s');
    expect(timestampUnit(1735689600000)).toBe('ms');
    expect(timestampUnit(1735689600000000)).toBe('us');
    expect(timestampUnit(1735689600000000000)).toBe('ns');
    for (const v of [1735689600, 1735689600000, 1735689600000000, 1735689600000000000]) expect(toEpochMs(v)).toBe(1735689600000);
  });

  it('parses pre-2025 millisecond files and 2025+ microsecond files identically', () => {
    const a = parseKlinesCsv(klineCsv({ startMs: T0, seconds: 120, price: 100, unit: 'ms' }), inst('BTC'));
    const b = parseKlinesCsv(klineCsv({ startMs: T0, seconds: 120, price: 100, unit: 'us' }), inst('BTC'));
    expect(a.quality.timestampUnit).toBe('ms');
    expect(b.quality.timestampUnit).toBe('us');
    expect(Array.from(b.time)).toEqual(Array.from(a.time));
    expect(Array.from(b.close)).toEqual(Array.from(a.close));
    expect(a.time[0]).toBe(T0);
  });

  it('skips a header row, drops invalid rows, de-duplicates and re-orders', () => {
    const good = klineCsv({ startMs: T0, seconds: 5, price: 100, header: true }).trim().split('\n');
    const rows = [good[0], good[3], good[1], good[2], good[2], 'garbage,row', good[4].replace(/,(\d+\.\d+),/, ',-1,'), good[5]];
    const s = parseKlinesCsv(rows.join('\n'), inst('BTC'));
    expect(s.time.length).toBe(4);
    expect(s.quality.duplicates).toBe(1);
    expect(s.quality.outOfOrder).toBeGreaterThan(0);
    expect(s.quality.droppedInvalid).toBe(2);
    for (let i = 1; i < s.time.length; i++) expect(s.time[i]).toBeGreaterThan(s.time[i - 1]);
  });

  it('infers the exchange price increment from source decimals', () => {
    expect(significantDecimals('121662.41000000')).toBe(2);
    expect(significantDecimals('0.00000926')).toBe(8);
    expect(significantDecimals('5')).toBe(0);
    expect(series('BTC', { startMs: T0, seconds: 30, price: 100, decimals: 2 }).priceIncrement).toBeCloseTo(0.01, 12);
    expect(series('PEPE', { startMs: T0, seconds: 30, price: 0.00000926, decimals: 8 }).priceIncrement).toBeCloseTo(1e-8, 15);
  });

  it('filters rows to a window', () => {
    const s = parseKlinesCsv(klineCsv({ startMs: T0, seconds: 100, price: 100 }), inst('BTC'), { fromMs: T0 + 10_000, toMs: T0 + 20_000 });
    expect(s.time.length).toBe(10);
    expect(s.time[0]).toBe(T0 + 10_000);
  });

  it('aggregates aggTrades into genuine 1-second bars by exchange sequence', () => {
    const us = (ms: number) => `${ms}123`;
    const csv = [
      `10,100.5,2,1,1,${us(T0 + 200)},True,True`, // seller-initiated
      `12,99.5,1,3,4,${us(T0 + 900)},False,True`, // buyer-initiated, 2 trades
      `11,101.0,1,2,2,${us(T0 + 500)},false,True`, // out of file order
      `12,99.5,1,3,4,${us(T0 + 900)},False,True`, // duplicate id
      `13,102.0,3,5,5,${us(T0 + 2100)},True,True`,
    ].join('\n');
    const s = parseAggTradesCsv(csv, inst('ABC'));
    expect(s.source).toBe('aggTrades');
    expect(Array.from(s.time)).toEqual([T0, T0 + 2000]);
    expect(s.open[0]).toBe(100.5);
    expect(s.close[0]).toBe(99.5); // last by aggregate id, not by file order
    expect(s.high[0]).toBe(101);
    expect(s.low[0]).toBe(99.5);
    expect(s.quoteVolume[0]).toBeCloseTo(100.5 * 2 + 101 + 99.5, 9);
    expect(s.takerBuyQuote[0]).toBeCloseTo(101 + 99.5, 9);
    expect(s.trades[0]).toBe(1 + 2 + 1);
    expect(s.quality.duplicates).toBe(1);
    expect(s.quality.outOfOrder).toBe(1);
  });

  it('parses .CHECKSUM files', () => {
    const r = parseChecksumFile('50B83589D0A44E262C34EE018E7B4D962578524B89CE5635E53B58E3C2BF61F5  BTCUSDT-1s-2025-10-10.zip\n');
    expect(r).toEqual({ sha256: '50b83589d0a44e262c34ee018e7b4d962578524b89ce5635e53b58e3c2bf61f5', fileName: 'BTCUSDT-1s-2025-10-10.zip' });
    expect(parseChecksumFile('not a checksum')).toBeNull();
  });
});

describe('automatic pair eligibility', () => {
  it('recognises leveraged tokens without catching JUP / SUP-style names', () => {
    expect(isLeveragedToken('BTCUP')).toBe(true);
    expect(isLeveragedToken('ETHDOWN')).toBe(true);
    expect(isLeveragedToken('JUP')).toBe(false);
    expect(isLeveragedToken('SUPER')).toBe(false);
    expect(splitSymbol('PEPEFDUSD', ['USDT', 'FDUSD'])).toEqual({ base: 'PEPE', quote: 'FDUSD' });
  });

  it('excludes stablecoins, fiat, leveraged and wrapped copies, and orders quotes by priority', () => {
    const { byBase, excluded } = selectCandidates(['BTCUSDT', 'BTCFDUSD', 'BTCUPUSDT', 'USDCUSDT', 'EURUSDT', 'WBTCUSDT', 'PEPEUSDC', 'ETHBTC', 'DOGEUSDT']);
    expect([...byBase.keys()].sort()).toEqual(['BTC', 'DOGE', 'PEPE']);
    expect(byBase.get('BTC')!.map((i) => i.quote)).toEqual(['USDT', 'FDUSD']);
    const reasons = Object.fromEntries(excluded.map((e) => [e.providerSymbol, e.reason]));
    expect(reasons).toMatchObject({ BTCUPUSDT: 'leveraged_token', USDCUSDT: 'stablecoin_or_fiat', EURUSDT: 'stablecoin_or_fiat', WBTCUSDT: 'near_duplicate' });
  });
});

describe('archive layout helpers', () => {
  it('lists every UTC day a window touches (midnight crossing)', () => {
    expect(datesInWindow(Date.UTC(2025, 0, 1, 22), Date.UTC(2025, 0, 2, 1))).toEqual(['2025-01-01', '2025-01-02']);
    expect(dailyKey('klines-1s', 'BTCUSDT', '2025-10-10')).toBe('data/spot/daily/klines/BTCUSDT/1s/BTCUSDT-1s-2025-10-10.zip');
    expect(dailyKey('aggTrades', 'PEPEUSDT', '2025-10-10')).toBe('data/spot/daily/aggTrades/PEPEUSDT/PEPEUSDT-aggTrades-2025-10-10.zip');
  });

  it('parses S3 listings with prefixes, keys and pagination markers', () => {
    const xml = `<ListBucketResult><IsTruncated>true</IsTruncated><NextMarker>data/spot/daily/klines/DFBUSD/</NextMarker>
      <Contents><Key>a/b.zip</Key><Size>123</Size></Contents><CommonPrefixes><Prefix>data/spot/daily/klines/BTCUSDT/</Prefix></CommonPrefixes>
      <CommonPrefixes><Prefix>data/spot/daily/klines/A&amp;B/</Prefix></CommonPrefixes></ListBucketResult>`;
    const r = parseS3Listing(xml);
    expect(r.truncated).toBe(true);
    expect(r.nextMarker).toBe('data/spot/daily/klines/DFBUSD/');
    expect(r.keys).toEqual([{ key: 'a/b.zip', size: 123 }]);
    expect(r.prefixes).toEqual(['data/spot/daily/klines/BTCUSDT/', 'data/spot/daily/klines/A&B/']);
  });
});

// A 1-hour window: 30 min history + 30 min session, 5 s ticks.
const W = { startMs: T0, openMs: T0 + 1800_000, endMs: T0 + 3600_000 };

describe('tape builder: synchronisation on one tick grid', () => {
  it('aggregates genuine 1s bars exactly and carries gaps forward without inventing prices', () => {
    const btc = series('BTC', { startMs: T0, seconds: 3600, price: 100, gaps: (i) => i >= 600 && i < 620 });
    const { tape } = buildTape({ id: 'abc123', series: [btc], window: W, provenance: PROV });
    const c = tape.columns[0];
    expect(tape.header.totalTicks).toBe(720);
    expect(tape.header.historyTicks).toBe(360);
    // Tick 3 = seconds 15..19.
    const rows = [15, 16, 17, 18, 19];
    expect(c.open[3]).toBe(btc.open[15]);
    expect(c.close[3]).toBe(btc.close[19]);
    expect(c.high[3]).toBe(Math.max(...rows.map((i) => btc.high[i])));
    expect(c.low[3]).toBe(Math.min(...rows.map((i) => btc.low[i])));
    expect(c.quoteVolume[3]).toBeCloseTo(rows.reduce((s, i) => s + btc.quoteVolume[i], 0), 1);
    // Seconds 600..619 missing => ticks 120..123 carried forward at the last genuine close, zero volume, flagged.
    for (const t of [120, 121, 122, 123]) {
      expect(c.filled[t]).toBe(1);
      expect(c.quoteVolume[t]).toBe(0);
      expect(c.close[t]).toBe(c.close[119]);
    }
    expect(c.filled[124]).toBe(0);
    expect(tape.header.assets[0].filledTicks).toBe(4);
  });

  it('aligns every asset to the same window and reports unusable ones', () => {
    const btc = series('BTC', { startMs: T0, seconds: 3600, price: 100 });
    const late = series('NEW', { startMs: T0 + 2000_000, seconds: 1600, price: 1 }); // listed after open
    const gap = series('GAP', { startMs: T0 + 900_000, seconds: 2700, price: 1 }); // first trade 15 min into history
    const thin = series('THIN', { startMs: T0, seconds: 3600, price: 1, volume: () => 0 });
    thin.trades.fill(0);
    const { tape, seal } = buildTape({ id: 'abc123', series: [btc, late, gap, thin], window: W, provenance: PROV });
    expect(tape.header.assets.map((a) => a.symbol)).toEqual(['BTC']);
    const reasons = Object.fromEntries(seal.excluded.map((e) => [e.providerSymbol, e.reason]));
    expect(reasons).toEqual({ NEWUSDT: 'no_price_before_open', GAPUSDT: 'no_price_before_open', THINUSDT: 'too_sparse' });
  });

  it('applies an asset cap using PRE-SESSION volume only (no future information)', () => {
    const btc = series('BTC', { startMs: T0, seconds: 3600, price: 100 });
    // HOT: quiet before open, enormous volume after open. COLD: steady. Cap = 2 keeps BTC + COLD.
    const hot = series('HOT', { startMs: T0, seconds: 3600, price: 1, volume: (i) => (i < 1800 ? 10 : 1e9) });
    const cold = series('COLD', { startMs: T0, seconds: 3600, price: 1, volume: () => 500 });
    const { tape, seal } = buildTape({ id: 'abc123', series: [hot, cold, btc], window: W, provenance: PROV, config: { maxAssets: 2 } });
    expect(tape.header.assets.map((a) => a.symbol)).toEqual(['BTC', 'COLD']);
    expect(seal.excluded.find((e) => e.providerSymbol === 'HOTUSDT')?.reason).toBe('limit_reached');
  });

  it('requires BTC (market reference) and an aligned window', () => {
    const eth = series('ETH', { startMs: T0, seconds: 3600, price: 10 });
    expect(() => buildTape({ id: 'abc123', series: [eth], window: W, provenance: PROV })).toThrow(/Required asset BTC/);
    const btc = series('BTC', { startMs: T0, seconds: 3600, price: 100 });
    expect(() => buildTape({ id: 'abc123', series: [btc], window: { ...W, openMs: W.openMs + 1000 }, provenance: PROV })).toThrow(/align/);
  });

  it('keeps the calendar date out of the public header (sealed separately)', () => {
    const btc = series('BTC', { startMs: T0, seconds: 3600, price: 100 });
    const { tape, seal } = buildTape({ id: 'abc123', series: [btc], window: W, provenance: PROV });
    const json = JSON.stringify(tape.header);
    expect(json).not.toContain('2025');
    expect(json).not.toContain(String(W.openMs));
    expect(tape.header.openTimeOfDayMs).toBe(17.5 * 3600_000);
    expect(seal.window).toEqual(W);
    expect(seal.dates).toEqual(['2025-10-10']);
  });

  it('round-trips through the binary pack format and rejects damaged files', () => {
    const btc = series('BTC', { startMs: T0, seconds: 3600, price: 100 });
    const eth = series('ETH', { startMs: T0, seconds: 3600, price: 10, decimals: 3 });
    const { tape } = buildTape({ id: 'abc123', series: [btc, eth], window: W, provenance: PROV, metadata: mergeMetadata(['BTC', 'ETH'], null) });
    const bytes = encodeTape(tape);
    const back = decodeTape(bytes);
    expect(back.header).toEqual(tape.header);
    for (let a = 0; a < 2; a++) for (const k of ['open', 'high', 'low', 'close', 'quoteVolume', 'trades', 'filled'] as const) expect(Array.from(back.columns[a][k])).toEqual(Array.from(tape.columns[a][k]));
    // Unaligned source buffer still decodes.
    const shifted = new Uint8Array(bytes.length + 3);
    shifted.set(bytes, 3);
    expect(decodeTape(shifted.subarray(3)).columns[1].close[100]).toBe(tape.columns[1].close[100]);
    expect(() => decodeTape(bytes.subarray(0, bytes.length - 100))).toThrow(/truncated/);
    const bad = bytes.slice(); bad[0] = 0;
    expect(() => decodeTape(bad)).toThrow(/Not a NULL tape/);
    expect(back.header.assets[0]).toMatchObject({ symbol: 'BTC', name: 'Bitcoin', sector: 'Major' });
  });
});

describe('sealed tape reader', () => {
  it('refuses any read beyond the revealed tick', () => {
    const btc = series('BTC', { startMs: T0, seconds: 3600, price: 100 });
    const { tape } = buildTape({ id: 'abc123', series: [btc], window: W, provenance: PROV });
    const { reader, revealNext } = sealTape(tape, 10);
    expect(reader.close(0, 10)).toBe(tape.columns[0].close[10]);
    expect(() => reader.close(0, 11)).toThrow(FutureDataError);
    expect(() => reader.quoteVolume(0, 500)).toThrow(FutureDataError);
    revealNext();
    expect(reader.close(0, 11)).toBe(tape.columns[0].close[11]);
    expect(Object.isFrozen(reader)).toBe(true);
    expect(() => { (reader as unknown as { limit: number }).limit = 700; }).toThrow();
  });
});


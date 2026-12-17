import { describe, expect, it, beforeEach } from 'vitest';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { deflateRawSync } from 'node:zlib';
import { createHash } from 'node:crypto';
import {
  BinancePublicDataProvider, CoinGeckoMetadataProvider, DiskCache, HttpClient, PackStore, prepareHistoricalPack, readZip, resolveFromSnapshot,
  resolveWindow, writeZip, normaliseTicker, type FetchLike,
} from '../src/node/market-data';
import { mergeMetadata } from '../src/core/data/sectors';
import { klineCsv, T0 } from './fixtures/binance';

const LIST = 'https://s3-ap-northeast-1.amazonaws.com/data.binance.vision';
const DL = 'https://data.binance.vision';
const enc = (s: string) => new TextEncoder().encode(s);
const zipCsv = (name: string, csv: string) => writeZip([{ name, data: enc(csv) }], (b) => new Uint8Array(deflateRawSync(b)));
const sha = (b: Uint8Array) => createHash('sha256').update(b).digest('hex');

/** In-memory fake of the archive: S3 listing + file downloads, with request logging and fault injection. */
class FakeArchive {
  files = new Map<string, Uint8Array>();
  log: string[] = [];
  downDomains = new Set<string>();
  corrupt = new Set<string>();
  status = new Map<string, number[]>();
  add(key: string, zip: Uint8Array, checksum = sha(zip)) {
    this.files.set(key, zip);
    this.files.set(`${key}.CHECKSUM`, enc(`${checksum}  ${key.split('/').pop()}\n`));
  }
  fetch: FetchLike = async (url) => {
    this.log.push(url);
    const u = new URL(url);
    if (this.downDomains.has(u.host)) throw new TypeError('fetch failed');
    const queued = this.status.get(url);
    if (queued?.length) {
      const st = queued.shift()!;
      return { ok: false, status: st, headers: { get: (h: string) => (h === 'retry-after' ? '0' : null) }, arrayBuffer: async () => new ArrayBuffer(0), text: async () => '' };
    }
    const reply = (body: Uint8Array | null, status = 200) => ({
      ok: status < 400, status, headers: { get: () => null },
      arrayBuffer: async () => (body ? body.slice().buffer : new ArrayBuffer(0)), text: async () => (body ? new TextDecoder().decode(body) : ''),
    });
    if (url.startsWith(LIST) && u.search) {
      const prefix = u.searchParams.get('prefix') ?? '';
      const delim = u.searchParams.get('delimiter');
      const marker = u.searchParams.get('marker') ?? '';
      const keys = [...this.files.keys()].filter((k) => k.startsWith(prefix)).sort();
      if (delim) {
        const prefixes = [...new Set(keys.map((k) => prefix + k.slice(prefix.length).split('/')[0] + '/'))].filter((p) => p > marker).sort();
        const page = prefixes.slice(0, 2); // tiny pages to exercise pagination
        const truncated = prefixes.length > 2;
        return reply(enc(`<ListBucketResult><IsTruncated>${truncated}</IsTruncated>${truncated ? `<NextMarker>${page[1]}</NextMarker>` : ''}${page.map((p) => `<CommonPrefixes><Prefix>${p}</Prefix></CommonPrefixes>`).join('')}</ListBucketResult>`));
      }
      return reply(enc(`<ListBucketResult><IsTruncated>false</IsTruncated>${keys.map((k) => `<Contents><Key>${k}</Key><Size>${this.files.get(k)!.length}</Size></Contents>`).join('')}</ListBucketResult>`));
    }
    const key = url.startsWith(DL) ? url.slice(DL.length + 1) : url.slice(LIST.length + 1);
    const f = this.files.get(key);
    if (!f) return reply(null, 404);
    if (this.corrupt.has(key)) { const c = f.slice(); c[c.length - 30] ^= 0xff; return reply(c); }
    return reply(f);
  };
}

const DATE = '2025-10-10';
const klKey = (s: string) => `data/spot/daily/klines/${s}/1s/${s}-1s-${DATE}.zip`;
const agKey = (s: string) => `data/spot/daily/aggTrades/${s}/${s}-aggTrades-${DATE}.zip`;
const day = (price: number, opts: Partial<Parameters<typeof klineCsv>[0]> = {}) => klineCsv({ startMs: Date.UTC(2025, 9, 10), seconds: 86400, price, unit: 'us', ...opts });

function seedArchive(a: FakeArchive) {
  a.add(klKey('BTCUSDT'), zipCsv('BTCUSDT-1s-2025-10-10.csv', day(60000)));
  a.add(klKey('BTCFDUSD'), zipCsv('BTCFDUSD-1s-2025-10-10.csv', day(60000)));
  a.add(klKey('ETHUSDT'), zipCsv('ETHUSDT-1s-2025-10-10.csv', day(3000)));
  a.add(klKey('PEPEFDUSD'), zipCsv('PEPEFDUSD-1s-2025-10-10.csv', day(0.00001, { decimals: 8 }))); // no USDT pair => FDUSD used
  a.add(`data/spot/daily/klines/LUNAUSDT/1s/LUNAUSDT-1s-2022-05-01.zip`, zipCsv('x.csv', 'x')); // delisted before the date
  a.add(klKey('BTCUPUSDT'), zipCsv('BTCUPUSDT.csv', day(10)));
  a.add(klKey('USDCUSDT'), zipCsv('USDCUSDT.csv', day(1)));
  // ARB: no 1s klines that day, but aggTrades exist => built from aggTrades.
  const agg: string[] = [];
  for (let i = 0; i < 86400; i += 3) agg.push(`${1000 + i},1.${String(5000 + (i % 100)).padStart(4, '0')},10,${i},${i},${Date.UTC(2025, 9, 10) + i * 1000}000,${i % 2 ? 'True' : 'False'},True`);
  a.add(agKey('ARBUSDT'), zipCsv('ARBUSDT-aggTrades-2025-10-10.csv', agg.join('\n')));
}

let archive: FakeArchive;
let cacheDir: string;
const mk = (opts: Partial<ConstructorParameters<typeof BinancePublicDataProvider>[0]> = {}) =>
  new BinancePublicDataProvider({ cache: new DiskCache(cacheDir), http: new HttpClient({ fetch: archive.fetch, sleep: async () => undefined, retries: 1 }), ...opts });
const WINDOW = resolveWindow({ kind: 'exact', openUtc: `${DATE}T12:00` }, 1800, 1800, 5);

const SEEDED = (() => { const a = new FakeArchive(); seedArchive(a); return a.files; })();
beforeEach(() => {
  archive = new FakeArchive();
  archive.files = new Map(SEEDED);
  cacheDir = mkdtempSync(join(tmpdir(), 'null-md-'));
});

describe('zip reader', () => {
  it('round-trips, verifies CRC and refuses unsafe names', () => {
    const z = zipCsv('a.csv', 'hello,world\n');
    expect(new TextDecoder().decode(readZip(z)[0].data)).toBe('hello,world\n');
    const broken = z.slice();
    broken[35] ^= 0xff; // flip a byte in the compressed data
    expect(() => readZip(broken)).toThrow();
    expect(() => readZip(zipCsv('../evil.csv', 'x'))).toThrow(/Unsafe/);
    expect(() => readZip(enc('not a zip at all, definitely not'))).toThrow(/Not a zip/);
  });
});

describe('BinancePublicDataProvider (against an in-memory archive)', () => {
  it('discovers eligible pairs automatically with quote fallback and reasons for every exclusion', async () => {
    const p = mk();
    const r = await p.discover(WINDOW);
    expect(r.instruments.map((i) => i.providerSymbol).sort()).toEqual(['ARBUSDT', 'BTCUSDT', 'ETHUSDT', 'PEPEFDUSD']);
    const reasons = Object.fromEntries(r.excluded.map((e) => [e.providerSymbol, e.reason]));
    expect(reasons).toMatchObject({ BTCFDUSD: 'duplicate_base', LUNAUSDT: 'not_listed_on_date', BTCUPUSDT: 'leveraged_token', USDCUSDT: 'stablecoin_or_fiat' });
  });

  it('downloads, verifies checksums, caches, and then works offline', async () => {
    const p = mk();
    const { instruments } = await p.discover(WINDOW);
    const r = await p.loadSeries(instruments, WINDOW);
    expect(r.excluded).toEqual([]);
    expect(r.series.map((s) => `${s.instrument.base}:${s.source}`)).toEqual(['ARB:aggTrades', 'BTC:klines-1s', 'ETH:klines-1s', 'PEPE:klines-1s']);
    const btc = r.series.find((s) => s.instrument.base === 'BTC')!;
    expect(btc.time[0]).toBe(WINDOW.startMs);
    expect(btc.time.length).toBe((WINDOW.endMs - WINDOW.startMs) / 1000);
    expect(btc.quality.timestampUnit).toBe('us');
    expect(p.stats.downloaded).toBe(4);
    // Second provider instance, offline: everything comes from the verified cache.
    const before = archive.log.length;
    const off = mk({ offline: true });
    const d2 = await off.discover(WINDOW);
    const r2 = await off.loadSeries(d2.instruments, WINDOW);
    expect(archive.log.length).toBe(before);
    expect(r2.series.length).toBe(4);
    expect(off.stats.fromCache).toBe(4);
  });

  it('rejects archives that fail checksum verification, after one retry', async () => {
    archive.corrupt.add(klKey('ETHUSDT'));
    const p = mk();
    const r = await p.loadSeries([{ providerId: 'binance-spot', providerSymbol: 'ETHUSDT', base: 'ETH', quote: 'USDT' }], WINDOW);
    expect(r.series).toEqual([]);
    expect(r.excluded[0]).toMatchObject({ providerSymbol: 'ETHUSDT', reason: 'checksum_mismatch' });
    expect(p.stats.checksumFailures).toBe(2);
    expect(archive.log.filter((u) => u.endsWith('ETHUSDT-1s-2025-10-10.zip')).length).toBe(2);
  });

  it('re-downloads a corrupted cache entry instead of trusting it', async () => {
    const p = mk();
    const inst = [{ providerId: 'binance-spot', providerSymbol: 'BTCUSDT', base: 'BTC', quote: 'USDT' }];
    await p.loadSeries(inst, WINDOW);
    const cache = new DiskCache(cacheDir);
    const z = (await cache.read(`binance/${klKey('BTCUSDT')}`))!;
    z[100] ^= 0xff;
    await cache.write(`binance/${klKey('BTCUSDT')}`, z);
    const p2 = mk();
    const r = await p2.loadSeries(inst, WINDOW);
    expect(r.series.length).toBe(1);
    expect(p2.stats.downloaded).toBe(1);
  });

  it('falls back to the official bucket endpoint when data.binance.vision is unreachable', async () => {
    archive.downDomains.add('data.binance.vision');
    const p = mk();
    const r = await p.loadSeries([{ providerId: 'binance-spot', providerSymbol: 'BTCUSDT', base: 'BTC', quote: 'USDT' }], WINDOW);
    expect(r.series.length).toBe(1);
    expect(p.stats.baseFallbacks).toBe(1);
  });

  it('treats a missing archive as unavailable (not an error) and retries rate limits', async () => {
    const p = mk();
    const r = await p.loadSeries([{ providerId: 'binance-spot', providerSymbol: 'NOPEUSDT', base: 'NOPE', quote: 'USDT' }], WINDOW);
    expect(r.excluded[0].reason).toBe('not_listed_on_date');
    archive.status.set(`${DL}/${klKey('BTCUSDT')}.CHECKSUM`, [429]);
    const r2 = await mk().loadSeries([{ providerId: 'binance-spot', providerSymbol: 'BTCUSDT', base: 'BTC', quote: 'USDT' }], WINDOW);
    expect(r2.series.length).toBe(1);
  });
});

describe('download robustness (0.3.1)', () => {
  it('retries assets whose download failed once more at the end of the pass', async () => {
    const k = `${klKey('ETHUSDT')}.CHECKSUM`;
    archive.status.set(`${DL}/${k}`, [500, 500]);
    archive.status.set(`${LIST}/${k}`, [500, 500]);
    const p = mk();
    const r = await p.loadSeries([
      { providerId: 'binance-spot', providerSymbol: 'BTCUSDT', base: 'BTC', quote: 'USDT' },
      { providerId: 'binance-spot', providerSymbol: 'ETHUSDT', base: 'ETH', quote: 'USDT' },
    ], WINDOW);
    expect(r.excluded).toEqual([]);
    expect(r.series.map((x) => x.instrument.base)).toEqual(['BTC', 'ETH']);
    expect(p.stats.retriedOk).toBe(1);
  });

  it('reports a persistent failure as download_failed after the retry', async () => {
    archive.downDomains.add('data.binance.vision');
    archive.downDomains.add(new URL(LIST).host);
    const r = await mk().loadSeries([{ providerId: 'binance-spot', providerSymbol: 'BTCUSDT', base: 'BTC', quote: 'USDT' }], WINDOW);
    expect(r.series).toEqual([]);
    expect(r.excluded[0].reason).toBe('download_failed');
  });

  it('lists packs newest first and removes leftover temp files', async () => {
    const cache = new DiskCache(cacheDir);
    const store = new PackStore(cache);
    const a = await prepareHistoricalPack({ provider: mk(), store, window: { kind: 'exact', openUtc: `${DATE}T12:00` }, sessionSeconds: 1800, historySeconds: 1800, tickSeconds: 5 });
    await new Promise((res) => setTimeout(res, 5));
    const b = await prepareHistoricalPack({ provider: mk(), store, window: { kind: 'exact', openUtc: `${DATE}T12:00` }, sessionSeconds: 1800, historySeconds: 1800, tickSeconds: 5 });
    expect((await store.list()).map((x) => x.id)).toEqual([b.summary.id, a.summary.id]);
    const { writeFileSync, existsSync } = await import('node:fs');
    const tmp = join(cacheDir, 'packs', `x.tmp-1-abc`);
    writeFileSync(tmp, 'partial');
    expect(await cache.sweepTemp()).toBe(1);
    expect(existsSync(tmp)).toBe(false);
  });
});

describe('prepareHistoricalPack end to end', () => {
  it('builds a synchronised, integrity-checked pack with a sealed date', async () => {
    const cache = new DiskCache(cacheDir);
    const store = new PackStore(cache);
    const r = await prepareHistoricalPack({ provider: mk(), store, window: { kind: 'exact', openUtc: `${DATE}T12:00` }, sessionSeconds: 1800, historySeconds: 1800, tickSeconds: 5 });
    expect(r.summary.assets).toBe(4);
    expect(r.discovered).toBe(4);
    const tape = await store.load(r.summary.id);
    expect(tape.header.assets.map((a) => a.symbol).sort()).toEqual(['ARB', 'BTC', 'ETH', 'PEPE']);
    expect(tape.header.assets[0].symbol).toBe('BTC'); // required reference asset first
    expect(tape.header.assets.find((a) => a.symbol === 'ARB')?.source).toBe('aggTrades');
    expect(tape.header.assets.find((a) => a.symbol === 'PEPE')?.quote).toBe('FDUSD');
    expect(JSON.stringify(await store.list())).not.toContain('2025');
    expect((await store.list())[0].played).toBe(false);
    const seal = await store.unseal(r.summary.id);
    expect(seal.window.openMs).toBe(Date.UTC(2025, 9, 10, 12));
    expect((await store.list())[0].played).toBe(true);
    // Tampering is detected.
    const gz = (await cache.read(`packs/${r.summary.id}/tape.bin.gz`))!;
    const { gunzipSync, gzipSync } = await import('node:zlib');
    const raw = new Uint8Array(gunzipSync(gz));
    raw[raw.length - 10] ^= 1;
    await cache.write(`packs/${r.summary.id}/tape.bin.gz`, gzipSync(raw));
    await expect(store.load(r.summary.id)).rejects.toThrow(/integrity/);
  });

  it('picks random windows inside the allowed range, aligned to 5 minutes', () => {
    for (let i = 0; i < 50; i++) {
      const w = resolveWindow({ kind: 'random', earliest: '2024-01-01', latestOffsetDays: 3, nowMs: Date.UTC(2026, 0, 1) }, 7200, 10800, 5);
      expect(w.startMs).toBeGreaterThanOrEqual(Date.UTC(2024, 0, 1));
      expect(w.endMs).toBeLessThanOrEqual(Date.UTC(2025, 11, 29));
      expect(w.openMs % 300_000).toBe(0);
      expect(w.endMs - w.openMs).toBe(7200_000);
    }
    expect(() => resolveWindow({ kind: 'exact', openUtc: '2025-10-10 12:00' }, 7200, 3600, 5)).toThrow();
  });
});

describe('HttpClient', () => {
  it('bounds concurrency and gives up on non-retryable errors', async () => {
    let active = 0, peak = 0;
    const fetch: FetchLike = async (url) => {
      active++; peak = Math.max(peak, active);
      await new Promise((r) => setTimeout(r, 5));
      active--;
      const status = url.endsWith('/400') ? 400 : 200;
      return { ok: status === 200, status, headers: { get: () => null }, arrayBuffer: async () => new ArrayBuffer(1), text: async () => 'ok' };
    };
    const h = new HttpClient({ fetch, concurrency: 3, sleep: async () => undefined });
    await Promise.all(Array.from({ length: 12 }, (_, i) => h.get(`https://x.test/${i}`, 'text')));
    expect(peak).toBe(3);
    await expect(h.get('https://x.test/400', 'text')).rejects.toThrow(/HTTP 400/);
  });
});

describe('CoinGecko supplementary metadata', () => {
  const snap = {
    fetchedAt: Date.now(),
    coins: [
      { id: 'pepe', symbol: 'pepe', name: 'Pepe', circulating_supply: 420e12, market_cap_rank: 30 },
      { id: 'pepe-fake', symbol: 'pepe', name: 'Pepe Copy', circulating_supply: 1, market_cap_rank: 3000 },
      { id: 'satoshis', symbol: 'sats', name: 'SATS (Ordinals)', circulating_supply: 2.1e15, market_cap_rank: 200 },
      { id: 'arbitrum', symbol: 'arb', name: 'Arbitrum', circulating_supply: 5e9, market_cap_rank: 50 },
    ],
    categories: { 'meme-token': ['pepe', 'satoshis'], 'layer-2': ['arbitrum'] },
  };

  it('resolves ticker collisions by market-cap rank and handles 1000x tickers', () => {
    const m = resolveFromSnapshot(['PEPE', '1000SATS', 'ARB', 'UNKNOWN'], snap);
    expect(m.get('PEPE')).toMatchObject({ name: 'Pepe', sector: 'Meme', circulatingSupply: 420e12, source: 'coingecko' });
    expect(m.get('1000SATS')).toMatchObject({ sector: 'Meme', circulatingSupply: 2.1e12 });
    expect(m.get('ARB')?.sector).toBe('Layer 2');
    expect(m.has('UNKNOWN')).toBe(false);
    expect(normaliseTicker('1MBABYDOGE')).toEqual({ ticker: 'BABYDOGE', multiplier: 1e6 });
  });

  it('falls back to cache, then to curated metadata, when CoinGecko is unreachable', async () => {
    const fetch: FetchLike = async () => { throw new TypeError('fetch failed'); };
    const cache = new DiskCache(cacheDir);
    const cg = new CoinGeckoMetadataProvider({ cache, http: new HttpClient({ fetch, retries: 0, sleep: async () => undefined }), minIntervalMs: 0 });
    expect((await cg.lookup(['BTC'])).size).toBe(0);
    const merged = mergeMetadata(['BTC', 'DOGE', 'ZZZ'], null);
    expect(merged.get('BTC')).toMatchObject({ name: 'Bitcoin', sector: 'Major', source: 'curated' });
    expect(merged.get('DOGE')?.sector).toBe('Meme');
    expect(merged.get('ZZZ')).toMatchObject({ name: 'ZZZ', sector: 'Unclassified', source: 'none' });
    await cache.write('coingecko/snapshot.json', JSON.stringify({ ...snap, fetchedAt: 0 }));
    expect((await cg.lookup(['PEPE'])).get('PEPE')?.name).toBe('Pepe'); // stale cache beats nothing
  });
});

describe('fixture sanity', () => {
  it('fixture CSV uses the real Binance column layout', () => {
    const row = klineCsv({ startMs: T0, seconds: 1, price: 100, unit: 'us' }).trim().split(',');
    expect(row.length).toBe(12);
    expect(row[0]).toHaveLength(16);
  });
});

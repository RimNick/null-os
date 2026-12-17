/**
 * Historical market data tool (Binance Public Data).
 *
 *   npm run data -- discover --open 2025-10-10T20:00
 *   npm run data -- prepare  --open 2025-10-10T20:00 [--max 150] [--tick 5] [--no-coingecko]
 *   npm run data -- prepare  --random [--max 150]
 *   npm run data -- list
 *   npm run data -- reveal <packId>
 *
 * Cache directory: --cache <dir> (default ./.market-data). The desktop app uses %APPDATA%\NULL\market-data.
 */
import {
  BinancePublicDataProvider, CoinGeckoMetadataProvider, DiskCache, HttpClient, PackStore, prepareHistoricalPack, resolveWindow,
} from '../src/node/market-data';
import { DEFAULT_HISTORICAL_DATA, DEFAULT_MATCH } from '../src/core/config';

const args = process.argv.slice(2);
const cmd = args[0];
const opt = (name: string) => { const i = args.indexOf(`--${name}`); return i >= 0 ? args[i + 1] : undefined; };
const flag = (name: string) => args.includes(`--${name}`);
const cache = new DiskCache(opt('cache') ?? '.market-data');
const http = new HttpClient({ concurrency: Number(opt('concurrency') ?? 6) });
const provider = new BinancePublicDataProvider({ cache, http, offline: flag('offline') });
const store = new PackStore(cache);
const sessionSeconds = DEFAULT_MATCH.matchSeconds * DEFAULT_MATCH.acceleration;
const tick = Number(opt('tick') ?? DEFAULT_HISTORICAL_DATA.tickSeconds);
let lastLine = '';
const onProgress = (p: { stage: string; done: number; total: number; message?: string }) => {
  const line = `${p.stage} ${p.done}/${p.total}`;
  if (line !== lastLine && (p.done === p.total || p.done % 25 === 0)) { console.log(`${line} ${p.message ?? ''}`); lastLine = line; }
};

async function main() {
  if (cmd === 'discover') {
    const w = resolveWindow(opt('open') ? { kind: 'exact', openUtc: opt('open')! } : { kind: 'random' }, sessionSeconds, DEFAULT_HISTORICAL_DATA.historySeconds, tick);
    const t0 = Date.now();
    const r = await provider.discover(w, { onProgress });
    const reasons: Record<string, number> = {};
    for (const e of r.excluded) reasons[e.reason] = (reasons[e.reason] ?? 0) + 1;
    console.log(JSON.stringify({ window: { start: new Date(w.startMs).toISOString(), open: new Date(w.openMs).toISOString(), end: new Date(w.endMs).toISOString() }, eligible: r.instruments.length, quotes: r.instruments.reduce((m: Record<string, number>, i) => ((m[i.quote] = (m[i.quote] ?? 0) + 1), m), {}), excluded: reasons, requests: http.requests, seconds: (Date.now() - t0) / 1000, sample: r.instruments.slice(0, 40).map((i) => i.providerSymbol) }, null, 2));
  } else if (cmd === 'prepare') {
    const t0 = Date.now();
    const r = await prepareHistoricalPack({
      provider, store, sessionSeconds, tickSeconds: tick,
      metadata: flag('no-coingecko') ? null : new CoinGeckoMetadataProvider({ cache, apiKey: process.env.COINGECKO_API_KEY }),
      window: opt('open') ? { kind: 'exact', openUtc: opt('open')! } : { kind: 'random' },
      maxAssets: opt('max') ? Number(opt('max')) : null,
      onProgress,
    });
    const reasons: Record<string, number> = {};
    for (const e of r.excluded) reasons[e.reason] = (reasons[e.reason] ?? 0) + 1;
    console.log(JSON.stringify({ summary: r.summary, discovered: r.discovered, excluded: reasons, provider: provider.stats, requests: http.requests, mbDownloaded: +(http.bytes / 1e6).toFixed(1), seconds: (Date.now() - t0) / 1000, window: flag('show-window') ? r.window : 'sealed (use reveal)' }, null, 2));
  } else if (cmd === 'list') {
    console.log(JSON.stringify(await store.list(), null, 2));
  } else if (cmd === 'reveal') {
    const s = await store.unseal(args[1]);
    console.log(JSON.stringify({ ...s, window: { start: new Date(s.window.startMs).toISOString(), open: new Date(s.window.openMs).toISOString(), end: new Date(s.window.endMs).toISOString() }, excluded: s.excluded.length }, null, 2));
  } else {
    console.log('Usage: discover | prepare | list | reveal <id>  (see scripts/market-data.ts)');
  }
}
main().catch((e) => { console.error(e); process.exit(1); });

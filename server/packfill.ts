import { rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { BinancePublicDataProvider, DiskCache, HttpClient, PackStore, prepareHistoricalPack } from '../src/node/market-data';
import { DEFAULT_HISTORICAL_DATA, MAX_PRESET_MARKET_SECONDS } from '../src/core/config';

/**
 * 0.3.23: the server keeps its own supply of real-history packs, so online matches can replay real markets without
 * anyone preparing packs by hand. With PACKS_DIR and AUTO_PACKS set, it downloads random past windows from Binance
 * Public Data in the background, one at a time, until PACKS_DIR holds AUTO_PACKS packs. Raw downloads go to a temporary
 * folder that is emptied after each pack, so only the finished packs (a few MB each) use the persistent disk.
 */
export const PACK_FILL = { betweenPacksMs: 30_000, afterErrorMs: 10 * 60_000, concurrency: 2 };

export function startPackFill(opts: { packsDir: string; target: number; maxAssets: number; onPack: () => Promise<unknown>; log: (m: string) => void }) {
  let stopped = false;
  let timer: ReturnType<typeof setTimeout> | null = null;
  const store = new PackStore(new DiskCache(opts.packsDir));
  const scratch = join(tmpdir(), 'null-pack-fill');
  const next = (ms: number) => { if (!stopped) timer = setTimeout(() => void step(), ms); };
  const step = async () => {
    let have = 0;
    try { have = (await store.list()).length; } catch { have = 0; }
    if (have >= opts.target) { opts.log(`pack fill: ${have} real-history packs ready (target ${opts.target})`); return; }
    const t0 = Date.now();
    try {
      const cache = new DiskCache(scratch);
      const provider = new BinancePublicDataProvider({ cache, http: new HttpClient({ concurrency: PACK_FILL.concurrency }) });
      const r = await prepareHistoricalPack({
        provider, store, sessionSeconds: MAX_PRESET_MARKET_SECONDS, tickSeconds: DEFAULT_HISTORICAL_DATA.tickSeconds,
        metadata: null, window: { kind: 'random' }, maxAssets: opts.maxAssets,
      });
      await opts.onPack();
      opts.log(`pack fill: added real-history pack ${r.summary.id} (${have + 1}/${opts.target}, ${Math.round((Date.now() - t0) / 1000)}s)`);
      next(PACK_FILL.betweenPacksMs);
    } catch (e) {
      opts.log(`pack fill: could not prepare a pack (${(e as Error).message}); retrying in ${PACK_FILL.afterErrorMs / 60_000} min`);
      next(PACK_FILL.afterErrorMs);
    } finally {
      await rm(scratch, { recursive: true, force: true }).catch(() => {});
    }
  };
  next(5_000);
  return { stop() { stopped = true; if (timer) clearTimeout(timer); } };
}

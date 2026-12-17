import { DiskCache, PackStore, type PackSummary } from '../src/node/market-data';
import { HistoricalMarketSession } from '../src/core/market/historical';
import type { HistoricalTape } from '../src/core/data/tape';
import type { MatchConfig } from '../src/core/config';
import type { MarketSession } from '../src/core/market/marketSession';

/**
 * Historical market source for online matches. Every player in a match sees the same
 * pack; the client never receives the tape, only revealed ticks.
 */
export class HistoricalSource {
  private store: PackStore | null;
  private cache = new Map<string, HistoricalTape>();
  packs: PackSummary[] = [];

  constructor(dir: string, private maxAssets: number) {
    this.store = dir ? new PackStore(new DiskCache(dir)) : null;
  }

  async refresh() {
    if (!this.store) return [];
    try { this.packs = await this.store.list(); } catch { this.packs = []; }
    return this.packs;
  }

  get available() { return this.packs.length > 0; }

  async pick(rand: () => number): Promise<{ packId: string; tape: HistoricalTape }> {
    if (!this.store || !this.packs.length) throw new Error('No historical packs on this server.');
    const p = this.packs[Math.floor(rand() * this.packs.length)];
    let tape = this.cache.get(p.id);
    if (!tape) {
      tape = subsetTape(await this.store.load(p.id), this.maxAssets);
      this.cache.set(p.id, tape);
    }
    return { packId: p.id, tape };
  }
}

export const historicalFactory = (tape: HistoricalTape) => (cfg: MatchConfig): MarketSession =>
  new HistoricalMarketSession(tape, cfg.market, cfg.execution, cfg.matchSeconds * cfg.acceleration);

/** Keep the `max` most traded assets, ranked by PRE-SESSION volume only (no future data), always keeping BTC. */
export function subsetTape(tape: HistoricalTape, max: number): HistoricalTape {
  const h = tape.header;
  if (!max || h.assets.length <= max) return tape;
  const vol = tape.columns.map((c) => { let v = 0; for (let t = 0; t < h.historyTicks; t++) v += c.quoteVolume[t]; return v; });
  const order = h.assets.map((_, i) => i).sort((a, b) => (h.assets[b].symbol === 'BTC' ? 1 : 0) - (h.assets[a].symbol === 'BTC' ? 1 : 0) || vol[b] - vol[a]);
  const keep = order.slice(0, max).sort((a, b) => a - b);
  return { header: { ...h, assets: keep.map((i) => h.assets[i]) }, columns: keep.map((i) => tape.columns[i]) };
}

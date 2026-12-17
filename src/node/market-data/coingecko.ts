import type { AssetMetadata, MetadataProvider } from '../../core/data/types';
import type { Sector } from '../../core/market/assets';
import { HttpClient } from './http';
import { DiskCache } from './cache';

/**
 * CoinGecko as a SUPPLEMENTARY metadata provider: names, sector classification and
 * circulating supply. Never used for prices or volumes.
 *
 * - Keyless public API by default; a Demo or Pro key can be supplied (header only,
 *   never logged). Requests are spaced to respect the free-tier rate limit.
 * - Responses are cached on disk (default 7 days); offline, the stale cache is used.
 * - Supply is CURRENT circulating supply: any market cap derived from it for a past
 *   session is an estimate and is labelled so in the UI.
 * - Attribution to CoinGecko is required by its API terms when displaying its data.
 *
 * Category ids below follow CoinGecko's /coins/categories/list naming; they could not
 * be checked live from the development sandbox (host blocked) and are configurable.
 */
export const COINGECKO_SECTOR_CATEGORIES: Array<[Sector, string]> = [
  ['Meme', 'meme-token'],
  ['AI & Compute', 'artificial-intelligence'],
  ['Gaming', 'gaming'],
  ['RWA', 'real-world-assets-rwa'],
  ['Layer 2', 'layer-2'],
  ['DeFi', 'decentralized-finance-defi'],
  ['Infrastructure', 'oracle'],
  ['Layer 1', 'layer-1'],
];

export type CoinGeckoOptions = {
  http?: HttpClient;
  cache: DiskCache;
  apiKey?: string;
  plan?: 'public' | 'demo' | 'pro';
  /** Markets pages of 250 coins by market cap (4 = top 1,000). */
  pages?: number;
  ttlMs?: number;
  minIntervalMs?: number;
  categories?: Array<[Sector, string]>;
  offline?: boolean;
};

type MarketRow = { id: string; symbol: string; name: string; circulating_supply: number | null; market_cap_rank: number | null };
type Snapshot = { fetchedAt: number; coins: MarketRow[]; categories: Record<string, string[]> };

/** Binance multiplier tickers: 1000SATS = 1,000 SATS, 1MBABYDOGE = 1,000,000 BABYDOGE. */
export function normaliseTicker(sym: string): { ticker: string; multiplier: number } {
  const m = /^(1000000|1000|1M)([A-Z0-9]+)$/.exec(sym);
  if (!m || m[2].length < 2) return { ticker: sym, multiplier: 1 };
  return { ticker: m[2], multiplier: m[1] === '1000' ? 1000 : 1_000_000 };
}

export class CoinGeckoMetadataProvider implements MetadataProvider {
  readonly id = 'coingecko';
  readonly attribution = 'Asset metadata: CoinGecko (coingecko.com)';
  private http: HttpClient;
  private cache: DiskCache;
  private opts: Required<Omit<CoinGeckoOptions, 'http' | 'cache' | 'apiKey'>> & { apiKey?: string };
  private lastCall = 0;

  constructor(opts: CoinGeckoOptions) {
    this.http = opts.http ?? new HttpClient({ concurrency: 1 });
    this.cache = opts.cache;
    this.opts = {
      apiKey: opts.apiKey,
      plan: opts.plan ?? (opts.apiKey ? 'demo' : 'public'),
      pages: opts.pages ?? 4,
      ttlMs: opts.ttlMs ?? 7 * 24 * 3600_000,
      minIntervalMs: opts.minIntervalMs ?? 2500,
      categories: opts.categories ?? COINGECKO_SECTOR_CATEGORIES,
      offline: opts.offline ?? false,
    };
  }

  private get base() {
    return this.opts.plan === 'pro' ? 'https://pro-api.coingecko.com/api/v3' : 'https://api.coingecko.com/api/v3';
  }

  private async call(path: string, signal?: AbortSignal): Promise<unknown> {
    const wait = this.lastCall + this.opts.minIntervalMs - Date.now();
    if (wait > 0) await new Promise((r) => setTimeout(r, wait));
    this.lastCall = Date.now();
    const headers: Record<string, string> = { accept: 'application/json' };
    if (this.opts.apiKey) headers[this.opts.plan === 'pro' ? 'x-cg-pro-api-key' : 'x-cg-demo-api-key'] = this.opts.apiKey;
    const t = (await this.http.get(`${this.base}${path}`, 'text', { signal, headers })) as string | null;
    if (t === null) throw new Error(`CoinGecko ${path}: not found`);
    return JSON.parse(t);
  }

  /** Fetch (or load cached) snapshot of top coins and the sector category memberships. */
  async snapshot(signal?: AbortSignal): Promise<Snapshot | null> {
    const key = 'coingecko/snapshot.json';
    const cachedText = await this.cache.readText(key);
    const cached = cachedText ? (JSON.parse(cachedText) as Snapshot) : null;
    if (cached && (this.opts.offline || Date.now() - cached.fetchedAt < this.opts.ttlMs)) return cached;
    if (this.opts.offline) return cached;
    try {
      const coins: MarketRow[] = [];
      for (let page = 1; page <= this.opts.pages; page++) {
        const rows = (await this.call(`/coins/markets?vs_currency=usd&order=market_cap_desc&per_page=250&page=${page}`, signal)) as MarketRow[];
        if (!Array.isArray(rows)) throw new Error('Unexpected CoinGecko markets response');
        coins.push(...rows);
        if (rows.length < 250) break;
      }
      const categories: Record<string, string[]> = {};
      for (const [, cat] of this.opts.categories) {
        try {
          const rows = (await this.call(`/coins/markets?vs_currency=usd&category=${encodeURIComponent(cat)}&order=market_cap_desc&per_page=250&page=1`, signal)) as MarketRow[];
          categories[cat] = Array.isArray(rows) ? rows.map((r) => r.id) : [];
        } catch {
          categories[cat] = [];
        }
      }
      const snap: Snapshot = { fetchedAt: Date.now(), coins, categories };
      await this.cache.write(key, JSON.stringify(snap));
      return snap;
    } catch {
      return cached; // network failure: stale cache (or null => curated fallback)
    }
  }

  async lookup(symbols: string[], opts: { signal?: AbortSignal } = {}): Promise<Map<string, AssetMetadata>> {
    const out = new Map<string, AssetMetadata>();
    const snap = await this.snapshot(opts.signal);
    if (!snap) return out;
    return resolveFromSnapshot(symbols, snap, this.opts.categories);
  }
}

/** Pure resolution step (exported for tests): ticker collisions resolve to the best market-cap rank. */
export function resolveFromSnapshot(symbols: string[], snap: Snapshot, categories: Array<[Sector, string]> = COINGECKO_SECTOR_CATEGORIES): Map<string, AssetMetadata> {
  const out = new Map<string, AssetMetadata>();
  const byTicker = new Map<string, MarketRow>();
  for (const c of snap.coins) {
    const t = c.symbol.toUpperCase();
    const prev = byTicker.get(t);
    if (!prev || (c.market_cap_rank ?? 1e9) < (prev.market_cap_rank ?? 1e9)) byTicker.set(t, c);
  }
  const memberOf = new Map<string, Sector>();
  for (const [sector, cat] of categories) for (const id of snap.categories[cat] ?? []) if (!memberOf.has(id)) memberOf.set(id, sector);
  for (const sym of symbols) {
    const { ticker, multiplier } = normaliseTicker(sym);
    const c = byTicker.get(ticker);
    if (!c) continue;
    out.set(sym, {
      symbol: sym,
      name: multiplier === 1 ? c.name : `${c.name} (×${multiplier.toLocaleString('en-US')})`,
      sector: memberOf.get(c.id),
      circulatingSupply: c.circulating_supply ? c.circulating_supply / multiplier : undefined,
      source: 'coingecko',
    });
  }
  return out;
}

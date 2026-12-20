import type { MarketSession } from '../../core/market/marketSession';
import type { Asset, Sector } from '../../core/market/assets';
import type { AssetStats, Candle, Quote } from '../../core/market/types';
import { DEFAULT_MARKET, DEFAULT_EXECUTION, HISTORICAL_FEES, type ExecutionConfig, type MarketConfig } from '../../core/config';
import type { DataProvenance } from '../../core/data/types';
import { PaperAccount } from '../../core/trading/account';
import { AutopilotRunner, resolveAutopilot, type AutopilotChoice, type Thought } from '../../core/match/autopilot';
import { createRng } from '../../core/rng';
import type { Fill } from '../../core/trading/types';

/**
 * 0.3.22 Developer tab: a MarketSession over Binance's live prices, so NULL's Autopilot models can run on the real
 * market. Ticks are the program's own 5-second polls of the best bid and ask (nothing from the future is ever known:
 * each tick is added only when it happens). The hours before the tab opened are rebuilt from 1-minute candles
 * (12 ticks per minute along open → low/high → close), which is coarser than the live part.
 *
 * Volume per tick is not in the bid/ask poll; it is estimated from Binance's 24h volume. Depth is estimated too.
 */
const TICK = 5;
const KEEP = 12 * 60 * 12; // 12 hours of 5-second ticks
const NAMES: Record<string, [string, Sector, 1 | 2 | 3]> = {
  BTC: ['Bitcoin', 'Major', 1], ETH: ['Ethereum', 'Major', 1], BNB: ['BNB', 'Major', 1], SOL: ['Solana', 'Layer 1', 1], XRP: ['XRP', 'Major', 1],
  DOGE: ['Dogecoin', 'Meme', 2], ADA: ['Cardano', 'Layer 1', 2], TRX: ['TRON', 'Layer 1', 2], LINK: ['Chainlink', 'Infrastructure', 2],
  AVAX: ['Avalanche', 'Layer 1', 2], LTC: ['Litecoin', 'Major', 2], DOT: ['Polkadot', 'Layer 1', 2],
};

export const LIVE_PROVENANCE: Extract<DataProvenance, { kind: 'historical' }> = {
  kind: 'historical', label: 'Binance live prices', providerId: 'binance-live', providerName: 'Binance', market: 'spot',
  sourceResolution: '5-second best bid/ask polls (earlier hours: 1-minute candles)', licence: 'Binance API terms of use', attribution: 'Prices: Binance', executionModel: 'estimated',
};

type Series = { close: number[]; vol: number[]; bid: number; ask: number; vol24h: number };

export class LiveMarket implements MarketSession {
  readonly kind = 'historical' as const;
  readonly provenance = LIVE_PROVENANCE;
  readonly assets: Asset[];
  readonly config: MarketConfig = { ...DEFAULT_MARKET, tickSeconds: TICK, sessionSeconds: 365 * 86400, historySeconds: 0, expectedEvents: 0, majorEvents: 0 } as MarketConfig;
  historyTicks = 0;
  readonly sessionTicks = Number.MAX_SAFE_INTEGER;
  readonly totalTicks = Number.MAX_SAFE_INTEGER;
  readonly isFinished = false;
  sessionOpenTime = Date.now();
  /** Absolute index of the newest tick. */
  tickIndex = -1;
  private base = 0; // absolute index of times[0]
  private times: number[] = [];
  private series = new Map<string, Series>();

  /** volumes (24h, USDT) set liquidity tiers by rank when known: top 5 tier 1, next 15 tier 2, next 30 tier 3, the rest 4 (0.3.25). */
  constructor(symbols: string[], volumes: Record<string, number> = {}) {
    const ranked = symbols.filter((s) => volumes[s] > 0).sort((a, b) => volumes[b] - volumes[a]);
    const byRank = ranked.length >= symbols.length / 2 ? new Map(ranked.map((s, i) => [s, (i < 5 ? 1 : i < 20 ? 2 : i < 50 ? 3 : 4) as 1 | 2 | 3])) : null;
    this.assets = symbols.map((s, i) => {
      const [name, sector, known] = NAMES[s] ?? [s, 'Unclassified' as Sector, 3];
      const tier = byRank ? (byRank.get(s) ?? 4) : known;
      return { symbol: s, name, sector, tier, refPrice: 0, marketCap: 0, dailyVolume: 0, annualVol: 0, baseSpreadBps: 0, beta: 1, sectorLoading: 0, listingAgeDays: NaN, quote: 'USDT', _i: i } as Asset;
    });
    for (const s of symbols) this.series.set(s, { close: [], vol: [], bid: 0, ask: 0, vol24h: 0 });
  }

  get now() { return this.times.length ? this.times[this.times.length - 1] : Date.now(); }
  get sessionTick() { return this.tickIndex - this.historyTicks; }
  get ready() { return this.times.length > 0; }

  /** Rebuild the hours before now from 1-minute candles. Call once, before the first live tick. */
  seed(klines: Record<string, Array<{ time: number; open: number; high: number; low: number; close: number; volume: number }>>) {
    const ref = klines.BTC ?? Object.values(klines)[0] ?? [];
    const minutes = ref.map((k) => k.time);
    const by = new Map<string, Map<number, (typeof ref)[number]>>();
    for (const [s, ks] of Object.entries(klines)) by.set(s, new Map(ks.map((k) => [k.time, k])));
    for (const m of minutes) for (let j = 0; j < 12; j++) this.times.push(m + (j + 1) * TICK * 1000);
    for (const [s, ser] of this.series) {
      const map = by.get(s);
      let last = 0;
      for (const m of minutes) {
        const k = map?.get(m);
        if (!k) { for (let j = 0; j < 12; j++) { ser.close.push(last); ser.vol.push(0); } continue; }
        // Path within the minute: open → nearer extreme → other extreme → close.
        const up = k.close >= k.open;
        const pts = [k.open, up ? k.low : k.high, up ? k.high : k.low, k.close];
        for (let j = 0; j < 12; j++) {
          const x = ((j + 1) / 12) * 3, a = Math.min(2, Math.floor(x)), f = x - a;
          ser.close.push(pts[a] + (pts[a + 1] - pts[a]) * f);
          ser.vol.push((k.volume * k.close) / 12);
        }
        last = k.close;
      }
      // Fill coins that started later with their first known price.
      const first = ser.close.find((x) => x > 0) ?? 0;
      for (let i = 0; i < ser.close.length && ser.close[i] === 0; i++) ser.close[i] = first;
    }
    this.historyTicks = this.times.length;
    this.tickIndex = this.times.length - 1;
    this.sessionOpenTime = this.now;
  }

  /** Add one live tick from a bid/ask poll. Returns false when nothing new arrived. */
  push(quotes: Record<string, { bid: number; ask: number }>, stats: Record<string, { volume24h: number }>, time: number): boolean {
    if (this.times.length && time - this.now < TICK * 1000 * 0.8) return false;
    this.times.push(time);
    for (const [s, ser] of this.series) {
      const q = quotes[s];
      if (q && q.bid > 0 && q.ask > 0) { ser.bid = q.bid; ser.ask = q.ask; }
      if (stats[s]) ser.vol24h = stats[s].volume24h;
      const mid = ser.bid > 0 ? (ser.bid + ser.ask) / 2 : ser.close[ser.close.length - 1] ?? 0;
      ser.close.push(mid);
      ser.vol.push(ser.vol24h / (86400 / TICK));
    }
    this.tickIndex++;
    if (this.times.length > KEEP) {
      const cut = this.times.length - KEEP;
      this.times.splice(0, cut);
      for (const ser of this.series.values()) { ser.close.splice(0, cut); ser.vol.splice(0, cut); }
      this.base += cut;
    }
    return true;
  }

  hasAsset(symbol: string) { return this.series.has(symbol); }
  timeAt(i: number) { return this.times[Math.max(0, Math.min(this.times.length - 1, i - this.base))] ?? 0; }
  advance() { return []; }
  headlines() { return []; }
  revealedEvents() { return []; }
  reviewAnnotations() { return []; }
  fingerprint() { return `live:${this.tickIndex}`; }

  quote(symbol: string): Quote {
    const ser = this.series.get(symbol);
    const last = ser?.close[ser.close.length - 1] ?? 0;
    const bid = ser && ser.bid > 0 ? ser.bid : last, ask = ser && ser.ask > 0 ? ser.ask : last;
    const mid = (bid + ask) / 2;
    return { symbol, mid, bid, ask, halfSpreadBps: mid > 0 ? ((ask - bid) / 2 / mid) * 1e4 : 0, tickVolume: ser?.vol[ser.vol.length - 1] ?? 0, depth1Pct: (ser?.vol24h ?? 0) * 0.02, time: this.now, estimated: true };
  }

  recentPrices(symbol: string, count: number) { const c = this.series.get(symbol)?.close ?? []; return c.slice(Math.max(0, c.length - count)); }

  candles(symbol: string, tf: number, limit = 400): Candle[] {
    const ser = this.series.get(symbol);
    if (!ser) return [];
    const out: Candle[] = [];
    const ms = tf * 1000;
    for (let i = 0; i < ser.close.length; i++) {
      const t = Math.floor((this.times[i] - 1) / ms) * ms, p = ser.close[i];
      const c = out[out.length - 1];
      if (c && c.time === t) { c.high = Math.max(c.high, p); c.low = Math.min(c.low, p); c.close = p; c.volume += ser.vol[i]; }
      else out.push({ time: t, open: c ? c.close : p, high: Math.max(p, c?.close ?? p), low: Math.min(p, c?.close ?? p), close: p, volume: ser.vol[i] });
    }
    return out.slice(-limit);
  }

  stats(symbol: string): AssetStats {
    const ser = this.series.get(symbol)!;
    const c = ser.close, n = c.length, price = c[n - 1] ?? 0;
    const hour = 3600 / TICK;
    const open = c[Math.max(0, this.historyTicks - this.base - 1)] ?? c[0] ?? price;
    const h1 = c[Math.max(0, n - 1 - hour)] ?? price;
    let s = 0, s2 = 0, k = 0;
    for (let i = Math.max(1, n - hour); i < n; i++) { if (!(c[i - 1] > 0)) continue; const r = Math.log(c[i] / c[i - 1]); s += r; s2 += r * r; k++; }
    const sd = k > 1 ? Math.sqrt(Math.max(0, s2 / k - (s / k) ** 2)) : 0;
    return { symbol, price, changeSession: open ? price / open - 1 : 0, change1h: h1 ? price / h1 - 1 : 0, volatility1h: sd * Math.sqrt(hour), volume24h: ser.vol24h, marketCap: 0, halfSpreadBps: this.quote(symbol).halfSpreadBps };
  }
}

/** Binance's standard spot fee, used for every Autopilot paper trade here. */
export const LIVE_EXECUTION: ExecutionConfig = { ...DEFAULT_EXECUTION, ...HISTORICAL_FEES, minOrderNotional: 5 };

/**
 * One Autopilot model running on the live market with its own paper money (default $1,000). Paper-only: it never
 * touches the exchange by itself. When the developer switches "send its trades to Binance" on, the screen forwards
 * each of its fills, scaled to the order cap, through the main process's risk guard (see DevTrading.tsx).
 */
export class LivePilot {
  readonly account: PaperAccount;
  readonly runner: AutopilotRunner;
  readonly thoughts: Thought[] = [];
  private rng = createRng(`dev-autopilot:${Date.now()}`);
  private seq = 0;
  onFill?: (f: Fill) => void;
  constructor(readonly key: string, choice: AutopilotChoice, private readonly market: LiveMarket, capital = 1000) {
    this.account = new PaperAccount(`dev-${key}`, capital, market, LIVE_EXECUTION);
    const model = resolveAutopilot(choice);
    if (!model) throw new Error('Unknown model.');
    this.runner = new AutopilotRunner(model, this.account, (t) => { this.thoughts.push({ ...t, tick: market.tickIndex, time: market.now }); if (this.thoughts.length > 200) this.thoughts.shift(); });
    this.account.onFill = (f) => this.onFill?.(f);
  }
  /** What it knows now: the memory it started with plus every trade it closed since (saved by the Developer tab). */
  learned() { return this.runner.learned(); }
  step() {
    this.account.processTick();
    this.runner.step(this.market, this.rng, this.market.tickIndex, () => `dev-${this.key}-${++this.seq}`);
  }
}

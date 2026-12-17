import type { ExecutionConfig, HistoricalExecutionConfig, MarketConfig } from '../config';
import { DEFAULT_HISTORICAL_EXECUTION } from '../config';
import type { Asset, LiquidityTier, Sector } from './assets';
import { SECTORS } from './assets';
import type { AssetStats, Candle, Headline, MarketEventType, Quote, RevealedEvent } from './types';
import type { MarketSession } from './marketSession';
import type { HistoricalTape, TapeHeader } from '../data/tape';
import { sealTape, type TapeReader } from '../data/sealed';

/** Fixed display date for historical sessions: the real date stays hidden until settlement. */
export const HIDDEN_DATE_EPOCH_MS = Date.UTC(2000, 0, 1);
const SECONDS_PER_YEAR = 365 * 24 * 3600;

/** Liquidity tier from genuine pre-session USD volume (same bands as the simulator's tiers). */
export function tierForVolume(dailyUsd: number): LiquidityTier {
  if (dailyUsd >= 1e9) return 1;
  if (dailyUsd >= 1.5e8) return 2;
  if (dailyUsd >= 3e7) return 3;
  if (dailyUsd >= 6e6) return 4;
  return 5;
}

/**
 * ESTIMATED half-spread (bps). There is no historical order book in Binance Public
 * Data, so the spread is modelled from genuine data: exchange tick size, USD volume
 * and recent volatility. Exported for tests and documentation.
 */
export function estimateHalfSpreadBps(p: {
  price: number; priceIncrement: number; dailyUsd: number; rmsTickReturnBps: number; stale: boolean;
}, cfg: HistoricalExecutionConfig, spreadMultiplier = 1): number {
  const tickFloor = (0.5 * p.priceIncrement / p.price) * 1e4;
  const volumeTerm = cfg.volumeSpreadCoeffBps / Math.sqrt(Math.max(p.dailyUsd, 1e4) / 1e6);
  const volatilityTerm = cfg.volatilitySpreadFactor * p.rmsTickReturnBps;
  let hs = Math.max(tickFloor, volumeTerm, cfg.minHalfSpreadBps) + volatilityTerm;
  if (p.stale) hs *= cfg.staleSpreadMult;
  return Math.min(cfg.maxHalfSpreadBps, hs) * spreadMultiplier;
}

/** ESTIMATED USD depth within 1% of mid, from genuine volume, reduced under stress. */
export function estimateDepth1Pct(dailyUsd: number, rmsTickReturnBps: number, cfg: HistoricalExecutionConfig): number {
  return (cfg.depthFactor * dailyUsd) / (1 + rmsTickReturnBps / cfg.depthStressBps);
}

type Roll = { volHour: number; sq: number; lastTradeTick: number; /** Rolling 1h log-return sums and 24h volume for O(1) stats() with hundreds of assets. */ hSum: number; hSum2: number; hN: number; dayVol: number };

/**
 * Replays a HistoricalTape through the standard MarketSession contract.
 *
 * - Prices, highs/lows and volumes are genuine (aggregated from 1-second candles).
 * - Every read goes through a sealed reader: a tick above the revealed index throws.
 * - Asset statistics fixed at session open (tier, daily volume, volatility, beta)
 *   are computed from pre-session history only.
 * - The calendar date is hidden: the clock shows the genuine time of day on a fixed
 *   placeholder date. The seal (real date) is revealed after settlement.
 * - No headlines: there is no licensed historical news, and fictional headlines must
 *   never be attached to genuine price moves.
 */
export class HistoricalMarketSession implements MarketSession {
  readonly kind = 'historical' as const;
  readonly simulated = false as const;
  readonly provenance: TapeHeader['provenance'];
  readonly header: TapeHeader;
  readonly assets: Asset[];
  readonly config: MarketConfig;
  readonly execution: ExecutionConfig;
  readonly model: HistoricalExecutionConfig;
  readonly historyTicks: number;
  readonly sessionTicks: number;
  readonly totalTicks: number;
  readonly sessionOpenTime: number;
  private reader: TapeReader;
  private revealNext: () => number;
  private bySymbol = new Map<string, number>();
  private rolls: Roll[];
  private hourTicks: number;
  private dayTicks: number;
  /** stats() memo for the current tick (the UI asks for every asset several times per tick). */
  private statsMemo = new Map<number, AssetStats>();
  private statsMemoTick = -1;
  private openDaily: number[];
  private increments: number[];
  private supplies: Array<number | undefined>;

  /**
   * @param sessionSecondsNeeded live market seconds the match needs (matchSeconds x acceleration).
   *   The tape must cover at least this much; extra ticks are never revealed.
   */
  constructor(tape: HistoricalTape, base: MarketConfig, execution: ExecutionConfig, sessionSecondsNeeded: number, model: HistoricalExecutionConfig = DEFAULT_HISTORICAL_EXECUTION) {
    const h = tape.header;
    const ts = h.tickSeconds;
    const needTicks = Math.round(sessionSecondsNeeded / ts);
    if (needTicks > h.sessionTicks) {
      throw new Error(`This historical pack covers ${Math.round((h.sessionTicks * ts) / 60)} market minutes; the selected match length needs ${Math.round(sessionSecondsNeeded / 60)}.`);
    }
    this.header = h;
    this.provenance = h.provenance;
    this.execution = execution;
    this.model = model;
    this.historyTicks = h.historyTicks;
    this.sessionTicks = needTicks;
    this.totalTicks = h.historyTicks + needTicks;
    this.config = { ...base, tickSeconds: ts, sessionSeconds: needTicks * ts, historySeconds: h.historyTicks * ts, expectedEvents: 0 };
    this.sessionOpenTime = HIDDEN_DATE_EPOCH_MS + h.openTimeOfDayMs;
    const sealed = sealTape(tape, h.historyTicks - 1);
    this.reader = sealed.reader;
    this.revealNext = sealed.revealNext;
    this.hourTicks = Math.round(3600 / ts);
    this.dayTicks = Math.round(86400 / ts);
    const H = h.historyTicks;
    const r = this.reader;
    const ticksPerYear = SECONDS_PER_YEAR / ts;
    // Pre-session statistics (ticks < H only).
    const btcIdx = h.assets.findIndex((a) => a.symbol === 'BTC');
    const logRet = (a: number) => { const out: number[] = []; for (let t = 1; t < H; t++) out.push(Math.log(r.close(a, t) / r.close(a, t - 1))); return out; };
    const btcRet = btcIdx >= 0 ? logRet(btcIdx) : null;
    this.openDaily = [];
    this.increments = h.assets.map((a) => a.priceIncrement);
    this.supplies = h.assets.map((a) => a.circulatingSupply);
    this.assets = h.assets.map((a, i) => {
      this.bySymbol.set(a.symbol, i);
      let vol = 0;
      for (let t = 0; t < H; t++) vol += r.quoteVolume(i, t);
      const daily = (vol * 86400) / Math.max(1, H * ts);
      this.openDaily.push(daily);
      const rets = logRet(i);
      const mean = rets.reduce((s, x) => s + x, 0) / Math.max(1, rets.length);
      const variance = rets.reduce((s, x) => s + (x - mean) ** 2, 0) / Math.max(1, rets.length - 1);
      let beta = 1;
      if (btcRet && i !== btcIdx && rets.length > 10) {
        const mb = btcRet.reduce((s, x) => s + x, 0) / btcRet.length;
        let cov = 0, vb = 0;
        for (let k = 0; k < rets.length; k++) { cov += (rets[k] - mean) * (btcRet[k] - mb); vb += (btcRet[k] - mb) ** 2; }
        beta = vb > 0 ? cov / vb : 1;
      }
      const refPrice = r.close(i, H - 1);
      const sector = (SECTORS as string[]).includes(a.sector) ? (a.sector as Sector) : 'Unclassified';
      return {
        symbol: a.symbol,
        name: a.name,
        sector,
        tier: tierForVolume(daily),
        refPrice,
        marketCap: a.circulatingSupply ? a.circulatingSupply * refPrice : 0,
        dailyVolume: daily,
        annualVol: Math.sqrt(Math.max(0, variance) * ticksPerYear),
        baseSpreadBps: 0,
        beta,
        sectorLoading: 0,
        listingAgeDays: NaN,
        quote: a.quote,
      } satisfies Asset;
    });
    this.rolls = this.assets.map((_, i) => {
      let volHour = 0, sq = 0, lastTradeTick = -1;
      for (let t = Math.max(0, H - this.hourTicks); t < H; t++) volHour += r.quoteVolume(i, t);
      for (let t = Math.max(1, H - model.volatilityWindowTicks); t < H; t++) sq += Math.log(r.close(i, t) / r.close(i, t - 1)) ** 2;
      for (let t = H - 1; t >= 0; t--) if (r.trades(i, t) > 0) { lastTradeTick = t; break; }
      const t = H - 1;
      let hSum = 0, hSum2 = 0, hN = 0;
      for (let k = Math.max(1, t - this.hourTicks + 1); k <= t; k++) { const x = Math.log(r.close(i, k) / r.close(i, k - 1)); hSum += x; hSum2 += x * x; hN++; }
      let dayVol = 0;
      for (let k = Math.max(0, t - this.dayTicks + 1); k <= t; k++) dayVol += r.quoteVolume(i, k);
      return { volHour, sq, lastTradeTick, hSum, hSum2, hN, dayVol };
    });
    this.assets.forEach((a, i) => { a.baseSpreadBps = this.quoteAt(i).halfSpreadBps; });
  }

  get tickIndex() { return this.reader.limit; }
  get sessionTick() { return Math.max(0, this.reader.limit - (this.historyTicks - 1)); }
  get isFinished() { return this.reader.limit >= this.totalTicks - 1; }
  timeAt(tickIndex: number) { return this.sessionOpenTime + (tickIndex - (this.historyTicks - 1)) * this.config.tickSeconds * 1000; }
  get now() { return this.timeAt(this.reader.limit); }

  advance(): Headline[] {
    if (this.isFinished) return [];
    const t = this.revealNext();
    const r = this.reader;
    const W = this.model.volatilityWindowTicks;
    for (let i = 0; i < this.rolls.length; i++) {
      const roll = this.rolls[i];
      roll.volHour += r.quoteVolume(i, t);
      if (t - this.hourTicks >= 0) roll.volHour -= r.quoteVolume(i, t - this.hourTicks);
      roll.sq += Math.log(r.close(i, t) / r.close(i, t - 1)) ** 2;
      if (t - W >= 1) roll.sq -= Math.log(r.close(i, t - W) / r.close(i, t - W - 1)) ** 2;
      if (roll.sq < 0) roll.sq = 0; // floating-point guard
      if (r.trades(i, t) > 0) roll.lastTradeTick = t;
      const x = Math.log(r.close(i, t) / r.close(i, t - 1));
      roll.hSum += x; roll.hSum2 += x * x; roll.hN++;
      const drop = t - this.hourTicks;
      if (drop >= 1) { const y = Math.log(r.close(i, drop) / r.close(i, drop - 1)); roll.hSum -= y; roll.hSum2 -= y * y; roll.hN--; }
      roll.dayVol += r.quoteVolume(i, t);
      if (t - this.dayTicks >= 0) roll.dayVol -= r.quoteVolume(i, t - this.dayTicks);
    }
    return [];
  }

  hasAsset(symbol: string) { return this.bySymbol.has(symbol); }

  private idx(symbol: string) {
    const i = this.bySymbol.get(symbol);
    if (i === undefined) throw new Error(`Unknown asset ${symbol}`);
    return i;
  }

  /** Blend of pre-session daily volume and trailing-hour volume (scaled to a day): genuine liquidity changes show up. */
  private liquidity(i: number) {
    const w = this.model.rollingWeight;
    const rollingDaily = this.rolls[i].volHour * 24;
    return (1 - w) * this.openDaily[i] + w * rollingDaily;
  }

  private rmsBps(i: number) {
    return Math.sqrt(this.rolls[i].sq / this.model.volatilityWindowTicks) * 1e4;
  }

  private quoteAt(i: number): Quote {
    const t = this.reader.limit;
    const mid = this.reader.close(i, t);
    const daily = this.liquidity(i);
    const rms = this.rmsBps(i);
    const stale = t - this.rolls[i].lastTradeTick >= this.model.staleTicks;
    const halfSpreadBps = estimateHalfSpreadBps({ price: mid, priceIncrement: this.increments[i], dailyUsd: daily, rmsTickReturnBps: rms, stale }, this.model, this.execution.spreadMultiplier);
    return {
      symbol: this.assets[i].symbol,
      mid,
      bid: mid * (1 - halfSpreadBps / 1e4),
      ask: mid * (1 + halfSpreadBps / 1e4),
      halfSpreadBps,
      tickVolume: this.reader.quoteVolume(i, t),
      depth1Pct: estimateDepth1Pct(daily, rms, this.model),
      time: this.now,
      estimated: true,
      stale,
    };
  }

  quote(symbol: string): Quote { return this.quoteAt(this.idx(symbol)); }

  recentPrices(symbol: string, count: number): number[] {
    const i = this.idx(symbol);
    const end = this.reader.limit;
    const start = Math.max(0, end - count + 1);
    const out: number[] = [];
    for (let t = start; t <= end; t++) out.push(this.reader.close(i, t));
    return out;
  }

  /** Genuine OHLCV candles; buckets aligned to session open; the last candle may be partial. */
  candles(symbol: string, timeframeSeconds: number, limit = 240): Candle[] {
    const i = this.idx(symbol);
    const r = this.reader;
    const per = Math.max(1, Math.round(timeframeSeconds / this.config.tickSeconds));
    const last = r.limit;
    const H = this.historyTicks;
    const firstBucket = Math.max(Math.floor((0 - H) / per), Math.floor((last - H) / per) - limit + 1);
    const out: Candle[] = [];
    const tsMs = this.config.tickSeconds * 1000;
    for (let b = firstBucket; ; b++) {
      const start = Math.max(0, H + b * per);
      if (start > last) break;
      const end = Math.min(last, H + (b + 1) * per - 1);
      let high = -Infinity, low = Infinity, volume = 0;
      for (let t = start; t <= end; t++) {
        const hi = r.high(i, t), lo = r.low(i, t);
        if (hi > high) high = hi;
        if (lo < low) low = lo;
        volume += r.quoteVolume(i, t);
      }
      // Candle time = start of its first tick (session open sits on a boundary).
      out.push({ time: this.timeAt(H + b * per) - tsMs, open: r.open(i, start), high, low, close: r.close(i, end), volume });
    }
    return out.slice(-limit);
  }

  stats(symbol: string): AssetStats {
    const i = this.idx(symbol);
    const r = this.reader;
    const t = r.limit;
    if (this.statsMemoTick !== t) { this.statsMemo.clear(); this.statsMemoTick = t; }
    const memo = this.statsMemo.get(i);
    if (memo) return { ...memo };
    const roll = this.rolls[i];
    const price = r.close(i, t);
    const open = r.close(i, this.historyTicks - 1);
    const p1h = r.close(i, Math.max(0, t - this.hourTicks));
    const n = roll.hN;
    const variance = n > 1 ? roll.hSum2 / n - (roll.hSum / n) ** 2 : 0;
    const avail = Math.min(t + 1, this.dayTicks);
    const supply = this.supplies[i];
    const out: AssetStats = {
      symbol,
      price,
      changeSession: price / open - 1,
      change1h: price / p1h - 1,
      volatility1h: Math.sqrt(Math.max(0, variance) * this.hourTicks),
      volume24h: (Math.max(0, roll.dayVol) * this.dayTicks) / avail,
      marketCap: supply ? supply * price : 0,
      halfSpreadBps: this.quoteAt(i).halfSpreadBps,
    };
    this.statsMemo.set(i, out);
    return { ...out };
  }

  headlines(): Headline[] { return []; }
  revealedEvents(): RevealedEvent[] { return []; }
  reviewAnnotations(): Array<RevealedEvent & { type: MarketEventType }> { return []; }

  fingerprint(): string {
    let h = 0;
    const t = this.reader.limit;
    for (let i = 0; i < this.assets.length; i++) h = (h * 31 + (Math.round(this.reader.close(i, t) * 1e6) % 1000003)) % 2147483647;
    return `${t}:${h}`;
  }
}

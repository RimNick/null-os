import { createRng, type Rng } from '../rng';
import type { ExecutionConfig, MarketConfig } from '../config';
import type { Asset, Sector } from './assets';
import { MULTI_SECTORS, SIM_SECTORS } from './assets';
import type { AssetStats, Candle, Headline, HeadlineKind, MarketEventType, Quote, RevealedEvent } from './types';
import { headlineFor } from './headlines';
import type { MarketSession } from './marketSession';
import type { DataProvenance } from '../data/types';

export const SYNTHETIC_PROVENANCE: DataProvenance = { kind: 'synthetic', label: 'Synthetic practice market (simulated prices, fictional news)' };

const SECONDS_PER_YEAR = 365 * 24 * 3600;
/** Fictional session clock origin. Displayed as a simulated time of day only. */
export const SIM_SESSION_OPEN_MS = Date.UTC(2000, 0, 1, 14, 0, 0);

type Effect = {
  target: { kind: 'market' } | { kind: 'sector'; sector: Sector } | { kind: 'asset'; symbol: string };
  driftPerTick: number;
  ticksRemaining: number;
  volMult: number;
  spreadMult: number;
  depthMult: number;
  volumeMult: number;
  then?: Omit<Effect, 'then'>;
};

type AssetState = {
  asset: Asset;
  idx: number;
  sectorIdx: number;
  logPrice: number;
  sigmaTick: number;
  prices: Float64Array;
  volumes: Float64Array;
  lastTickVolume: number;
};

/**
 * Deterministic, step-wise simulated market session.
 *
 * Future-data protection: prices are generated one tick at a time from a seed.
 * Data for ticks beyond the current index does not exist anywhere in memory,
 * so nothing that reads this object (UI, bots, intelligence) can see the future.
 * Scheduled event effects are private state and never exposed.
 */
export class SimulatedMarketSession implements MarketSession {
  readonly kind = 'synthetic' as const;
  readonly provenance = SYNTHETIC_PROVENANCE;
  readonly sessionOpenTime = SIM_SESSION_OPEN_MS;
  readonly seed: string;
  readonly assets: Asset[];
  readonly config: MarketConfig;
  readonly execution: ExecutionConfig;
  readonly historyTicks: number;
  readonly sessionTicks: number;
  readonly totalTicks: number;
  readonly simulated = true as const;

  private states: AssetState[];
  private bySymbol = new Map<string, AssetState>();
  private rng: Rng;
  private eventRng: Rng;
  private regime = 0;
  private effects: Effect[] = [];
  private _tick = -1;
  private _headlines: Headline[] = [];
  private _events: RevealedEvent[] = [];
  private _eventTypes = new Map<string, MarketEventType>();
  private sessionOpenPrice = new Map<string, number>();
  private eventCounter = 0;

  private readonly sectors: Sector[];
  constructor(seed: string, assets: Asset[], config: MarketConfig, execution: ExecutionConfig) {
    this.seed = seed;
    this.assets = assets;
    this.config = config;
    this.execution = execution;
    this.historyTicks = Math.round(config.historySeconds / config.tickSeconds);
    this.sessionTicks = Math.round(config.sessionSeconds / config.tickSeconds);
    this.totalTicks = this.historyTicks + this.sessionTicks;
    this.rng = createRng(`market:${seed}`);
    this.eventRng = createRng(`events:${seed}`);
    const ticksPerYear = SECONDS_PER_YEAR / config.tickSeconds;
    // Crypto-only universes keep the original sector list (and so the same random sequence); multi-asset ones add three.
    this.sectors = assets.some((a) => MULTI_SECTORS.includes(a.sector)) ? [...SIM_SECTORS, ...MULTI_SECTORS] : SIM_SECTORS;
    const SECTORS = this.sectors;
    this.states = assets.map((asset, idx) => {
      const s: AssetState = {
        asset,
        idx,
        sectorIdx: SECTORS.indexOf(asset.sector),
        logPrice: Math.log(asset.refPrice) + this.rng.normal() * 0.04,
        sigmaTick: (asset.annualVol * config.intradayVolBoost) / Math.sqrt(ticksPerYear),
        prices: new Float64Array(this.totalTicks + 1),
        volumes: new Float64Array(this.totalTicks + 1),
        lastTickVolume: 0,
      };
      this.bySymbol.set(asset.symbol, s);
      return s;
    });
    // Generate visible pre-session history (in the past relative to session open).
    for (let i = 0; i < this.historyTicks; i++) this.step();
    for (const s of this.states) this.sessionOpenPrice.set(s.asset.symbol, Math.exp(s.logPrice));
  }

  /** Index of the latest revealed tick (history included). */
  get tickIndex() {
    return this._tick;
  }
  /** Ticks elapsed in the live session (0 at open). */
  get sessionTick() {
    return Math.max(0, this._tick - (this.historyTicks - 1));
  }
  get isFinished() {
    return this._tick >= this.totalTicks - 1;
  }
  timeAt(tickIndex: number) {
    return SIM_SESSION_OPEN_MS + (tickIndex - (this.historyTicks - 1)) * this.config.tickSeconds * 1000;
  }
  get now() {
    return this.timeAt(this._tick);
  }

  /** Reveal the next tick. Returns headlines that became public on this tick. */
  advance(): Headline[] {
    if (this.isFinished) return [];
    const before = this._headlines.length;
    this.step();
    return this._headlines.slice(before);
  }

  private step() {
    const t = ++this._tick;
    const live = t >= this.historyTicks;
    const rng = this.rng;
    this.maybeSpawnEvent(t, live);

    this.regime = 0.996 * this.regime + 0.04 * rng.normal();
    const regimeMult = Math.exp(Math.max(-0.6, Math.min(0.9, this.regime)));
    const zMarket = rng.normal();
    const zSector = this.sectors.map(() => rng.normal());

    const ticksPerDay = 86400 / this.config.tickSeconds;
    for (const s of this.states) {
      const fx = this.effectFor(s);
      const sigma = s.sigmaTick * regimeMult * fx.volMult;
      const wm = 0.62 * s.asset.beta;
      const ws = 0.45 * s.asset.sectorLoading;
      const wi = Math.sqrt(Math.max(0.15, 1 - 0.62 * 0.62 - ws * ws));
      const z = wm * zMarket + ws * zSector[s.sectorIdx] + wi * rng.normal();
      const drift = fx.drift * (s.asset.sector === 'Major' ? 1 : s.asset.beta);
      const r = sigma * z + drift - 0.5 * sigma * sigma;
      s.logPrice += r;
      const vol =
        (s.asset.dailyVolume / ticksPerDay) * fx.volumeMult * Math.exp(0.45 * rng.normal() - 0.1) * (1 + 40 * Math.abs(r));
      s.prices[t] = Math.exp(s.logPrice);
      s.volumes[t] = vol;
      s.lastTickVolume = vol;
    }
    for (const e of this.effects) e.ticksRemaining--;
    const next: Effect[] = [];
    for (const e of this.effects) {
      if (e.ticksRemaining > 0) next.push(e);
      else if (e.then) next.push({ ...e.then });
    }
    this.effects = next;
  }

  private effectFor(s: AssetState) {
    let drift = 0, volMult = 1, spreadMult = 1, depthMult = 1, volumeMult = 1;
    for (const e of this.effects) {
      const hit =
        e.target.kind === 'market' ||
        (e.target.kind === 'sector' && e.target.sector === s.asset.sector) ||
        (e.target.kind === 'asset' && e.target.symbol === s.asset.symbol);
      if (!hit) continue;
      drift += e.driftPerTick;
      volMult *= e.volMult;
      spreadMult *= e.spreadMult;
      depthMult *= e.depthMult;
      volumeMult *= e.volumeMult;
    }
    return { drift, volMult, spreadMult, depthMult, volumeMult };
  }

  private maybeSpawnEvent(t: number, live: boolean) {
    const r = this.eventRng;
    const p = this.config.expectedEvents / this.sessionTicks;
    if (r.next() >= p) return;
    const types: MarketEventType[] = [
      'crash', 'rally', 'false_breakout', 'liquidity_crisis', 'recovery',
      'economic_announcement', 'exchange_development', 'volume_surge', 'noise', 'noise',
    ];
    let type = r.pick(types);
    // Recoveries only follow a meaningful decline (natural market behaviour, independent of players).
    if (type === 'recovery') {
      const btc = this.bySymbol.get('BTC') ?? this.states[0];
      const ref = this.sessionOpenPrice.get(btc.asset.symbol) ?? btc.prices[Math.max(0, t - 720)];
      const last = Math.exp(btc.logPrice);
      if (!(ref && last / ref < 0.975)) type = 'economic_announcement';
    }
    const asset = this.pickEventAsset(r);
    const sector = asset.asset.sector;
    const base = { volMult: 1, spreadMult: 1, depthMult: 1, volumeMult: 1 };
    const pct = (a: number, b: number) => r.range(a, b) / 100;
    let symbols: string[] = [];
    let kind: HeadlineKind = 'markets';
    const ticks = (a: number, b: number) => r.int(a, b);
    switch (type) {
      case 'crash': {
        const n = ticks(8, 30);
        this.effects.push({ ...base, target: { kind: 'market' }, driftPerTick: Math.log(1 - pct(2.5, 6)) / n, ticksRemaining: n, volMult: 2.4, volumeMult: 3, spreadMult: 1.8, depthMult: 0.5 });
        symbols = ['BTC', 'ETH'];
        kind = 'markets';
        break;
      }
      case 'rally': {
        const n = ticks(10, 40);
        this.effects.push({ ...base, target: { kind: 'market' }, driftPerTick: Math.log(1 + pct(2.5, 6)) / n, ticksRemaining: n, volMult: 1.6, volumeMult: 2.2 });
        symbols = ['BTC', 'ETH'];
        kind = 'macro';
        break;
      }
      case 'false_breakout': {
        const up = pct(4, 10);
        const n1 = ticks(5, 15);
        const n2 = ticks(15, 40);
        this.effects.push({
          ...base, target: { kind: 'asset', symbol: asset.asset.symbol }, driftPerTick: Math.log(1 + up) / n1, ticksRemaining: n1, volMult: 1.5, volumeMult: 3,
          then: { ...base, target: { kind: 'asset', symbol: asset.asset.symbol }, driftPerTick: Math.log(1 / (1 + up * r.range(0.8, 1.15))) / n2, ticksRemaining: n2, volMult: 1.4, volumeMult: 2 },
        });
        symbols = [asset.asset.symbol];
        kind = 'onchain';
        break;
      }
      case 'liquidity_crisis': {
        const n = ticks(60, 200);
        this.effects.push({ ...base, target: { kind: 'sector', sector }, driftPerTick: Math.log(1 + pct(-3, 1)) / n, ticksRemaining: n, volMult: 1.6, spreadMult: 3.5, depthMult: 0.25, volumeMult: 0.5 });
        symbols = this.states.filter((s) => s.asset.sector === sector).slice(0, 4).map((s) => s.asset.symbol);
        kind = 'liquidity';
        break;
      }
      case 'recovery': {
        const n = ticks(30, 90);
        this.effects.push({ ...base, target: { kind: 'market' }, driftPerTick: Math.log(1 + pct(1.5, 4)) / n, ticksRemaining: n, volMult: 1.2, volumeMult: 1.6 });
        symbols = ['BTC'];
        kind = 'markets';
        break;
      }
      case 'economic_announcement': {
        const n = ticks(3, 10);
        const sign = r.next() < 0.5 ? -1 : 1;
        this.effects.push({ ...base, target: { kind: 'market' }, driftPerTick: Math.log(1 + sign * pct(0.8, 3)) / n, ticksRemaining: n, volMult: 2, volumeMult: 2.5 });
        symbols = ['BTC', 'ETH'];
        kind = 'macro';
        break;
      }
      case 'exchange_development': {
        const n = ticks(10, 40);
        const sign = r.next() < 0.5 ? -1 : 1;
        this.effects.push({ ...base, target: { kind: 'sector', sector }, driftPerTick: Math.log(1 + sign * pct(2, 7)) / n, ticksRemaining: n, volMult: 1.5, volumeMult: 2.2 });
        symbols = [asset.asset.symbol];
        kind = r.next() < 0.5 ? 'exchange' : 'listing';
        break;
      }
      case 'volume_surge': {
        const n = ticks(30, 100);
        this.effects.push({ ...base, target: { kind: 'asset', symbol: asset.asset.symbol }, driftPerTick: (r.next() - 0.5) * 0.004, ticksRemaining: n, volMult: 1.5, volumeMult: 5 });
        symbols = [asset.asset.symbol];
        kind = 'onchain';
        break;
      }
      case 'noise': {
        symbols = [asset.asset.symbol];
        kind = r.pick<HeadlineKind>(['protocol', 'regulation', 'onchain', 'exchange']);
        break;
      }
    }
    const id = `${live ? 'e' : 'h'}${++this.eventCounter}`;
    const text = headlineFor(type, kind, symbols, sector, r);
    const headline: Headline = {
      id: `n-${id}`,
      time: this.timeAt(t),
      tickIndex: t,
      kind,
      title: text.title,
      body: text.body,
      symbols,
      source: 'NULL SIM WIRE (fictional)',
      fictional: true,
    };
    this._headlines.push(headline);
    this._events.push({ id, tickIndex: t, time: headline.time, symbols, headlineId: headline.id });
    this._eventTypes.set(id, type);
  }

  private pickEventAsset(r: Rng): AssetState {
    // Weighted toward liquid assets but any asset can be affected.
    // Crypto only: the fictional headline templates are crypto stories (stocks, forex and metals move on the market alone).
    const weights = this.states.map((s) => (s.asset.assetClass ? 0 : 1 / s.asset.tier));
    const total = weights.reduce((a, b) => a + b, 0);
    let x = r.next() * total;
    for (let i = 0; i < this.states.length; i++) {
      x -= weights[i];
      if (x <= 0) return this.states[i];
    }
    return this.states[this.states.length - 1];
  }

  private state(symbol: string): AssetState {
    const s = this.bySymbol.get(symbol);
    if (!s) throw new Error(`Unknown asset ${symbol}`);
    return s;
  }

  hasAsset(symbol: string) {
    return this.bySymbol.has(symbol);
  }

  quote(symbol: string): Quote {
    const s = this.state(symbol);
    const fx = this.effectFor(s);
    const mid = s.prices[this._tick];
    const halfSpreadBps = s.asset.baseSpreadBps * this.execution.spreadMultiplier * fx.spreadMult;
    return {
      symbol,
      mid,
      bid: mid * (1 - halfSpreadBps / 1e4),
      ask: mid * (1 + halfSpreadBps / 1e4),
      halfSpreadBps,
      tickVolume: s.lastTickVolume,
      depth1Pct: s.asset.dailyVolume * this.execution.depthFactor * fx.depthMult,
      time: this.now,
    };
  }

  /** Close prices for revealed ticks only, most recent last. */
  recentPrices(symbol: string, count: number): number[] {
    const s = this.state(symbol);
    const end = this._tick + 1;
    const start = Math.max(0, end - count);
    return Array.from(s.prices.subarray(start, end));
  }

  candles(symbol: string, timeframeSeconds: number, limit = 240): Candle[] {
    const s = this.state(symbol);
    const per = Math.max(1, Math.round(timeframeSeconds / this.config.tickSeconds));
    const out: Candle[] = [];
    const last = this._tick;
    // Align buckets so that a bucket boundary falls on session open.
    const offset = ((this.historyTicks % per) + per) % per;
    let firstBucket = Math.floor((Math.max(0, last - per * limit) - offset) / per);
    for (let b = firstBucket; ; b++) {
      const start = Math.max(0, b * per + offset);
      if (start > last) break;
      const end = Math.min(last, b * per + offset + per - 1);
      if (end < start) continue;
      const prev = start > 0 ? s.prices[start - 1] : s.prices[start];
      let high = Math.max(prev, s.prices[start]);
      let low = Math.min(prev, s.prices[start]);
      let volume = 0;
      for (let i = start; i <= end; i++) {
        const p = s.prices[i];
        if (p > high) high = p;
        if (p < low) low = p;
        volume += s.volumes[i];
      }
      out.push({ time: this.timeAt(b * per + offset), open: prev, high, low, close: s.prices[end], volume });
    }
    return out.slice(-limit);
  }

  stats(symbol: string): AssetStats {
    const s = this.state(symbol);
    const t = this._tick;
    const price = s.prices[t];
    const open = this.sessionOpenPrice.get(symbol) ?? s.prices[0];
    const hourTicks = Math.round(3600 / this.config.tickSeconds);
    const p1h = s.prices[Math.max(0, t - hourTicks)];
    let sum = 0, sum2 = 0, n = 0, vol = 0;
    for (let i = Math.max(1, t - hourTicks + 1); i <= t; i++) {
      const r = Math.log(s.prices[i] / s.prices[i - 1]);
      sum += r; sum2 += r * r; n++;
    }
    const dayTicks = Math.min(t + 1, Math.round(86400 / this.config.tickSeconds));
    for (let i = t - dayTicks + 1; i <= t; i++) vol += s.volumes[i];
    vol *= Math.round(86400 / this.config.tickSeconds) / dayTicks;
    const variance = n > 1 ? sum2 / n - (sum / n) ** 2 : 0;
    return {
      symbol,
      price,
      changeSession: price / open - 1,
      change1h: price / p1h - 1,
      volatility1h: Math.sqrt(Math.max(0, variance) * hourTicks),
      volume24h: vol,
      marketCap: s.asset.marketCap * (price / s.asset.refPrice),
      halfSpreadBps: this.quote(symbol).halfSpreadBps,
    };
  }

  /** Headlines public as of the current tick. */
  headlines(): Headline[] {
    return this._headlines;
  }

  /** Events whose headlines are public (no classification: players interpret the news themselves). */
  revealedEvents(): RevealedEvent[] {
    return this._events;
  }

  /**
   * Post-match annotation of what each revealed event actually was.
   * Only call after settlement (match review); never during a live match.
   */
  reviewAnnotations(): Array<RevealedEvent & { type: MarketEventType }> {
    return this._events.map((e) => ({ ...e, type: this._eventTypes.get(e.id) ?? 'noise' }));
  }

  /** Determinism fingerprint of all revealed prices (used by replay verification). */
  fingerprint(): string {
    let h = 0;
    for (const s of this.states) {
      const p = s.prices[this._tick];
      h = (h * 31 + Math.round(p * 1e6) % 1000003) % 2147483647;
    }
    return `${this._tick}:${h}`;
  }
}

/**
 * CLIENT MIRROR of a server-run market. Implements the MarketSession contract from
 * data streamed by the server (tick frames + bars), so the existing UI, intelligence,
 * review and PaperAccount previews work unchanged in online matches.
 *
 * It only ever holds revealed ticks: the server never sends anything past its tickIndex.
 * advance() is a no-op; the clock moves when the server sends a frame (applyFrame).
 */
import type { MarketConfig } from '../config';
import type { Asset } from '../market/assets';
import type { MarketSession } from '../market/marketSession';
import type { AssetStats, Candle, Headline, MarketEventType, Quote, RevealedEvent } from '../market/types';
import type { DataProvenance } from '../data/types';
import { BAR_STRIDE, FLAG_ESTIMATED, FLAG_STALE, FRAME_STRIDE, type MarketInit } from './protocol';

export class MirrorMarketSession implements MarketSession {
  readonly kind: 'synthetic' | 'historical';
  readonly provenance: DataProvenance;
  readonly assets: Asset[];
  readonly config: MarketConfig;
  readonly historyTicks: number;
  readonly sessionTicks: number;
  readonly totalTicks: number;
  readonly sessionOpenTime: number;
  readonly simulated: boolean;
  private bySymbol = new Map<string, number>();
  /** Per-asset tick bars, indexed by tick: o,h,l,c,v. */
  private bars: Float64Array[];
  /** Earliest tick with a known bar, per asset. */
  private have: number[];
  /** Bars known before missed frames, per asset: they count again once the gap is filled. */
  private before: Array<{ from: number; to: number } | undefined> = [];
  private frame: Float64Array;
  private _tick: number;
  private _headlines: Headline[] = [];
  private _events: RevealedEvent[] = [];
  private _annotations: Array<RevealedEvent & { type: MarketEventType }> = [];
  private requested = new Set<string>();
  /** Called (once per symbol) when a caller asks for bars older than the mirror holds. */
  onNeedHistory?: (symbol: string) => void;

  constructor(init: MarketInit, tickIndex: number, frame: Float64Array) {
    this.kind = init.kind;
    this.simulated = init.kind === 'synthetic';
    this.provenance = init.provenance;
    this.assets = init.assets;
    this.config = init.marketConfig;
    this.historyTicks = init.historyTicks;
    this.sessionTicks = init.sessionTicks;
    this.totalTicks = init.totalTicks;
    this.sessionOpenTime = init.sessionOpenTime;
    this.assets.forEach((a, i) => this.bySymbol.set(a.symbol, i));
    this.bars = this.assets.map(() => new Float64Array(this.totalTicks * BAR_STRIDE));
    this.have = this.assets.map(() => tickIndex + 1);
    this._tick = tickIndex;
    this.frame = frame;
    this.writeFrameBars(tickIndex, frame);
  }

  // ---------------------------------------------------------------- feeding (network layer)
  /** Bars for all assets (layout [asset][tick][BAR_STRIDE]) or for the given symbols. */
  applyBars(barsFrom: number, bars: Float32Array, symbols?: string[]) {
    const idxs = symbols ? symbols.map((s) => this.idx(s)) : this.assets.map((_, i) => i);
    const n = bars.length / BAR_STRIDE / Math.max(1, idxs.length);
    idxs.forEach((ai, k) => {
      const dst = this.bars[ai];
      for (let j = 0; j < n; j++) {
        const t = barsFrom + j;
        if (t > this._tick || t >= this.totalTicks) break;
        const src = (k * n + j) * BAR_STRIDE;
        if (bars[src + 3] <= 0 && t >= this.have[ai]) continue; // never overwrite known data with padding
        for (let f = 0; f < BAR_STRIDE; f++) dst[t * BAR_STRIDE + f] = bars[src + f];
      }
      this.have[ai] = Math.min(this.have[ai], Math.max(0, barsFrom));
      const b = this.before[ai];
      if (b && this.have[ai] <= b.to + 1) { this.have[ai] = Math.min(this.have[ai], b.from); this.before[ai] = undefined; }
    });
  }

  /** Reveal a new tick from the server. */
  applyFrame(tickIndex: number, frame: Float64Array, headlines?: Headline[], events?: RevealedEvent[]) {
    if (tickIndex < this._tick) return;
    // A gap means we missed frames (e.g. reconnect): bars in the gap stay unknown until history is fetched.
    if (tickIndex > this._tick + 1) for (let i = 0; i < this.assets.length; i++) { this.before[i] ??= { from: this.have[i], to: this._tick }; this.have[i] = Math.max(this.have[i], tickIndex); }
    this._tick = tickIndex;
    this.frame = frame;
    this.writeFrameBars(tickIndex, frame);
    if (headlines?.length) this._headlines = [...this._headlines, ...headlines];
    if (events?.length) this._events = [...this._events, ...events];
  }

  setHeadlines(h: Headline[], e: RevealedEvent[]) { this._headlines = [...h]; this._events = [...e]; }
  setAnnotations(a: Array<RevealedEvent & { type: MarketEventType }>) { this._annotations = a; }
  /** Allow a fresh history request for a symbol (after a reconnect). */
  resetRequests() { this.requested.clear(); }

  private writeFrameBars(t: number, frame: Float64Array) {
    for (let i = 0; i < this.assets.length; i++) {
      const o = i * FRAME_STRIDE;
      const d = this.bars[i];
      for (let f = 0; f < BAR_STRIDE; f++) d[t * BAR_STRIDE + f] = frame[o + f];
      if (this.have[i] > t) this.have[i] = t;
    }
  }

  // ---------------------------------------------------------------- MarketSession
  get tickIndex() { return this._tick; }
  get sessionTick() { return Math.max(0, this._tick - (this.historyTicks - 1)); }
  get isFinished() { return this._tick >= this.totalTicks - 1; }
  get now() { return this.timeAt(this._tick); }
  timeAt(tickIndex: number) { return this.sessionOpenTime + (tickIndex - (this.historyTicks - 1)) * this.config.tickSeconds * 1000; }
  advance(): Headline[] { return []; }
  hasAsset(symbol: string) { return this.bySymbol.has(symbol); }

  private idx(symbol: string) {
    const i = this.bySymbol.get(symbol);
    if (i === undefined) throw new Error(`Unknown asset ${symbol}`);
    return i;
  }

  private need(i: number, from: number) {
    if (from >= this.have[i]) return;
    const sym = this.assets[i].symbol;
    if (this.requested.has(sym)) return;
    this.requested.add(sym);
    this.onNeedHistory?.(sym);
  }

  quote(symbol: string): Quote {
    const o = this.idx(symbol) * FRAME_STRIDE;
    const f = this.frame;
    const mid = f[o + 3];
    const flags = f[o + 10];
    const q: Quote = { symbol, mid, bid: f[o + 5], ask: f[o + 6], halfSpreadBps: f[o + 7], tickVolume: f[o + 8], depth1Pct: f[o + 9], time: this.now };
    if (flags & FLAG_ESTIMATED) q.estimated = true;
    if (this.kind === 'historical') q.stale = !!(flags & FLAG_STALE);
    return q;
  }

  stats(symbol: string): AssetStats {
    const o = this.idx(symbol) * FRAME_STRIDE;
    const f = this.frame;
    return { symbol, price: f[o + 3], changeSession: f[o + 11], change1h: f[o + 12], volatility1h: f[o + 13], volume24h: f[o + 14], marketCap: f[o + 15], halfSpreadBps: f[o + 7] };
  }

  recentPrices(symbol: string, count: number): number[] {
    const i = this.idx(symbol);
    const end = this._tick;
    const want = Math.max(0, end - count + 1);
    this.need(i, want);
    const start = Math.max(want, this.have[i]);
    const d = this.bars[i];
    const out: number[] = [];
    for (let t = start; t <= end; t++) out.push(d[t * BAR_STRIDE + 3]);
    return out;
  }

  /** Same bucket alignment as the server sessions: boundaries on session open. */
  candles(symbol: string, timeframeSeconds: number, limit = 240): Candle[] {
    const i = this.idx(symbol);
    const d = this.bars[i];
    const per = Math.max(1, Math.round(timeframeSeconds / this.config.tickSeconds));
    const last = this._tick;
    const H = this.historyTicks;
    const tsMs = this.config.tickSeconds * 1000;
    const shift = this.kind === 'historical' ? -tsMs : 0;
    const firstBucket = Math.max(Math.floor((0 - H) / per), Math.floor((last - H) / per) - limit + 1);
    this.need(i, Math.max(0, H + firstBucket * per));
    const out: Candle[] = [];
    for (let b = firstBucket; ; b++) {
      const start = Math.max(0, this.have[i], H + b * per);
      const bEnd = H + (b + 1) * per - 1;
      if (H + b * per > last) break;
      if (start > Math.min(last, bEnd)) continue;
      const end = Math.min(last, bEnd);
      let high = -Infinity, low = Infinity, volume = 0;
      for (let t = start; t <= end; t++) {
        const hi = d[t * BAR_STRIDE + 1], lo = d[t * BAR_STRIDE + 2];
        if (hi > high) high = hi;
        if (lo < low) low = lo;
        volume += d[t * BAR_STRIDE + 4];
      }
      out.push({ time: this.timeAt(H + b * per) + shift, open: d[start * BAR_STRIDE], high, low, close: d[end * BAR_STRIDE + 3], volume });
    }
    return out.slice(-limit);
  }

  headlines(): Headline[] { return this._headlines; }
  revealedEvents(): RevealedEvent[] { return this._events; }
  reviewAnnotations(): Array<RevealedEvent & { type: MarketEventType }> { return this._annotations; }

  fingerprint(): string {
    let h = 0;
    for (let i = 0; i < this.assets.length; i++) h = (h * 31 + (Math.round(this.frame[i * FRAME_STRIDE + 3] * 1e6) % 1000003)) % 2147483647;
    return `${this._tick}:${h}`;
  }
}

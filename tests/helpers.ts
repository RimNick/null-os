import type { MarketView } from '../src/core/trading/account';
import type { Quote } from '../src/core/market/types';

/** Controllable market for accounting tests. */
export class FakeMarket implements MarketView {
  tickIndex = 0;
  now = 0;
  prices = new Map<string, number>();
  halfSpreadBps = 5;
  depth1Pct = 1_000_000;
  tickVolume = 50_000;
  constructor(prices: Record<string, number>) {
    for (const [k, v] of Object.entries(prices)) this.prices.set(k, v);
  }
  hasAsset(s: string) {
    return this.prices.has(s);
  }
  set(symbol: string, price: number) {
    this.prices.set(symbol, price);
  }
  advance() {
    this.tickIndex++;
    this.now += 5000;
  }
  quote(symbol: string): Quote {
    const mid = this.prices.get(symbol)!;
    return {
      symbol, mid, bid: mid * (1 - this.halfSpreadBps / 1e4), ask: mid * (1 + this.halfSpreadBps / 1e4), halfSpreadBps: this.halfSpreadBps,
      tickVolume: this.tickVolume, depth1Pct: this.depth1Pct, time: this.now,
    };
  }
}
let n = 0;
export const cid = () => `t-${++n}`;

import { describe, expect, it } from 'vitest';
import { SimulatedMarketSession } from '../src/core/market/session';
import { buildUniverse } from '../src/core/market/assets';
import { DEFAULT_EXECUTION, DEFAULT_MARKET } from '../src/core/config';

const make = (seed = 'test') => new SimulatedMarketSession(seed, buildUniverse(), DEFAULT_MARKET, DEFAULT_EXECUTION);

describe('SimulatedMarketSession', () => {
  it('has a broad multi-sector universe (not 5-25 assets)', () => {
    const u = buildUniverse();
    expect(u.length).toBeGreaterThanOrEqual(100);
    expect(new Set(u.map((a) => a.sector)).size).toBe(10);
    expect(new Set(u.map((a) => a.symbol)).size).toBe(u.length);
  });

  it('is deterministic for a seed and differs across seeds', () => {
    const a = make('s1'), b = make('s1'), c = make('s2');
    for (let i = 0; i < 300; i++) { a.advance(); b.advance(); c.advance(); }
    expect(a.fingerprint()).toBe(b.fingerprint());
    expect(a.fingerprint()).not.toBe(c.fingerprint());
    expect(a.headlines().map((h) => h.title)).toEqual(b.headlines().map((h) => h.title));
  });

  it('starts at session open with history revealed and nothing beyond the current tick', () => {
    const m = make();
    expect(m.tickIndex).toBe(m.historyTicks - 1);
    expect(m.sessionTick).toBe(0);
    const candles = m.candles('BTC', 60, 1000);
    expect(candles[candles.length - 1].time).toBeLessThanOrEqual(m.now);
    for (const h of m.headlines()) expect(h.time).toBeLessThanOrEqual(m.now);
    expect(m.recentPrices('BTC', 10_000).length).toBe(m.tickIndex + 1);
  });

  it('never reveals headlines before their time and labels them fictional', () => {
    const m = make('news');
    for (let i = 0; i < m.sessionTicks; i++) {
      m.advance();
      const hs = m.headlines();
      expect(hs[hs.length - 1]?.time ?? 0).toBeLessThanOrEqual(m.now);
    }
    expect(m.isFinished).toBe(true);
    expect(m.headlines().every((h) => h.fictional)).toBe(true);
    expect(m.advance()).toEqual([]);
  });

  it('quotes are internally consistent', () => {
    const m = make();
    for (let i = 0; i < 50; i++) m.advance();
    for (const a of m.assets) {
      const q = m.quote(a.symbol);
      expect(q.bid).toBeLessThan(q.mid);
      expect(q.ask).toBeGreaterThan(q.mid);
      expect(q.depth1Pct).toBeGreaterThan(0);
      expect(Number.isFinite(q.mid) && q.mid > 0).toBe(true);
    }
  });

  it('preserves cross-asset relationships (majors correlated through the market factor)', () => {
    const m = make('corr');
    for (let i = 0; i < m.sessionTicks; i++) m.advance();
    const r = (s: string) => {
      const p = m.recentPrices(s, 3000);
      return p.slice(1).map((x, i) => Math.log(x / p[i]));
    };
    const a = r('BTC'), b = r('ETH');
    const mean = (x: number[]) => x.reduce((s, v) => s + v, 0) / x.length;
    const ma = mean(a), mb = mean(b);
    let cov = 0, va = 0, vb = 0;
    for (let i = 0; i < a.length; i++) { cov += (a[i] - ma) * (b[i] - mb); va += (a[i] - ma) ** 2; vb += (b[i] - mb) ** 2; }
    expect(cov / Math.sqrt(va * vb)).toBeGreaterThan(0.3);
  });

  it('candle timeframes aggregate consistently', () => {
    const m = make();
    for (let i = 0; i < 200; i++) m.advance();
    const c1 = m.candles('ETH', 60, 2000);
    const c5 = m.candles('ETH', 300, 400);
    expect(c5[c5.length - 1].close).toBe(c1[c1.length - 1].close);
    for (const c of c1) { expect(c.high).toBeGreaterThanOrEqual(Math.max(c.open, c.close)); expect(c.low).toBeLessThanOrEqual(Math.min(c.open, c.close)); }
  });
});

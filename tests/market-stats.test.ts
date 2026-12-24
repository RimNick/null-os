import { describe, expect, it } from 'vitest';
import { matchConfigFor } from '../src/core/config';
import { buildUniverse } from '../src/core/market/assets';
import { SimulatedMarketSession } from '../src/core/market/session';

/** The slow way: every sum from scratch, straight from the prices. */
function scratch(m: SimulatedMarketSession, symbol: string) {
  const hour = Math.round(3600 / m.config.tickSeconds), day = Math.round(86400 / m.config.tickSeconds);
  const p = m.recentPrices(symbol, hour + 1), r = p.slice(1).map((x, i) => Math.log(x / p[i]));
  const mean = r.reduce((a, b) => a + b, 0) / r.length, vol = m.candles(symbol, m.config.tickSeconds, day).reduce((a, c) => a + c.volume, 0);
  return { volatility1h: Math.sqrt(Math.max(0, r.reduce((a, b) => a + b * b, 0) / r.length - mean ** 2) * hour), volume24h: (vol * day) / Math.min(m.tickIndex + 1, day) };
}

describe('practice market statistics', () => {
  it('running sums match sums from scratch over a whole match, also when ticks are skipped', () => {
    const c = matchConfigFor('blitz');
    const m = new SimulatedMarketSession('stats', buildUniverse(), c.market, c.execution);
    const symbols = [m.assets[0].symbol, m.assets[m.assets.length - 1].symbol];
    let checked = 0;
    while (!m.isFinished) {
      m.advance();
      if (m.tickIndex % 97 === 0) continue; // nobody asked on this tick
      for (const s of symbols) {
        const got = m.stats(s);
        if (m.tickIndex % 50 !== 0 && !m.isFinished) continue;
        const want = scratch(m, s);
        expect(Math.abs(got.volume24h / want.volume24h - 1)).toBeLessThan(1e-9);
        expect(Math.abs(got.volatility1h - want.volatility1h)).toBeLessThan(1e-9);
        checked++;
      }
    }
    expect(checked).toBeGreaterThan(50);
  });
});

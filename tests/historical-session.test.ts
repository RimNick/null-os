import { describe, expect, it } from 'vitest';
import { HistoricalMarketSession, estimateDepth1Pct, estimateHalfSpreadBps, HIDDEN_DATE_EPOCH_MS, tierForVolume } from '../src/core/market/historical';
import { DEFAULT_HISTORICAL_EXECUTION, historicalMatchConfigFor, matchConfigFor, type MatchConfig } from '../src/core/config';
import { FutureDataError } from '../src/core/data/sealed';
import { LocalMatch } from '../src/core/match/match';
import type { HistoricalTape } from '../src/core/data/tape';
import { fixtureTape } from './fixtures/binance';

/** Tape with a 30 min session; tests use a matching config (225 s match at 8x = 1,800 market seconds). */
const cfgFor = (accel = 8): MatchConfig => {
  const base = historicalMatchConfigFor('standard');
  return { ...base, matchSeconds: 1800 / accel, acceleration: accel, prepSeconds: 5 };
};
const session = (tape: HistoricalTape, cfg = cfgFor()) => new HistoricalMarketSession(tape, cfg.market, cfg.execution, cfg.matchSeconds * cfg.acceleration);

describe('HistoricalMarketSession', () => {
  it('opens at session start with only pre-session history revealed', () => {
    const m = session(fixtureTape());
    expect(m.kind).toBe('historical');
    expect(m.tickIndex).toBe(m.historyTicks - 1);
    expect(m.sessionTick).toBe(0);
    expect(m.recentPrices('BTC', 100_000).length).toBe(m.historyTicks);
    const c = m.candles('BTC', 60, 1000);
    expect(c[c.length - 1].time).toBeLessThan(m.now);
    expect(m.headlines()).toEqual([]);
  });

  it('cannot be made to reveal future ticks through any public member', () => {
    const tape = fixtureTape();
    const m = session(tape);
    // No own property exposes the tape or its columns.
    const seen = new Set<unknown>();
    const scan = (v: unknown, depth: number) => {
      if (!v || typeof v !== 'object' || seen.has(v) || depth > 3) return;
      seen.add(v);
      if (ArrayBuffer.isView(v)) expect((v as Float64Array).length).not.toBe(tape.header.totalTicks);
      for (const x of Object.values(v as Record<string, unknown>)) scan(x, depth + 1);
    };
    scan(m, 0);
    // The reader behind the session refuses future reads.
    const reader = (m as unknown as { reader: { close(a: number, t: number): number } }).reader;
    expect(() => reader.close(0, m.tickIndex + 1)).toThrow(FutureDataError);
    expect(m.recentPrices('BTC', 5).at(-1)).toBe(tape.columns[0].close[m.tickIndex]);
  });

  it('fixes asset statistics from pre-session data only', () => {
    const calm = session(fixtureTape());
    const crash = session(fixtureTape({ sessionPath: (i) => Math.max(0.5, 1 - i / 1800) }));
    const strip = (m: HistoricalMarketSession) => m.assets.map((a) => ({ ...a }));
    expect(strip(crash)).toEqual(strip(calm));
    expect(crash.quote('DOGE')).toEqual(calm.quote('DOGE'));
    expect(crash.stats('ETH')).toEqual(calm.stats('ETH'));
  });

  it('replays the genuine path exactly, including crashes', () => {
    const tape = fixtureTape({ sessionPath: (i) => (i < 600 ? 1 : 0.7) });
    const m = session(tape);
    const open = tape.columns[0].close[m.historyTicks - 1];
    while (!m.isFinished) m.advance();
    const last = tape.columns[0].close[m.totalTicks - 1];
    expect(m.stats('BTC').price).toBe(last);
    expect(m.stats('BTC').changeSession).toBeCloseTo(last / open - 1, 12);
    expect(m.stats('BTC').changeSession).toBeLessThan(-0.25);
    const c15 = m.candles('BTC', 900, 10);
    expect(Math.min(...c15.map((c) => c.low))).toBe(Math.min(...Array.from(tape.columns[0].low.subarray(0, m.totalTicks))));
  });

  it('hides the date but keeps the genuine time of day', () => {
    const m = session(fixtureTape());
    expect(m.sessionOpenTime).toBe(HIDDEN_DATE_EPOCH_MS + 17.5 * 3600_000);
    expect(new Date(m.now).toISOString()).toBe('2000-01-01T17:30:00.000Z');
    m.advance();
    expect(m.now - m.sessionOpenTime).toBe(5000);
  });

  it('marks quotes as estimated and widens spreads under volatility and staleness', () => {
    const m = session(fixtureTape());
    expect(m.quote('BTC').estimated).toBe(true);
    const cfg = DEFAULT_HISTORICAL_EXECUTION;
    const base = { price: 100, priceIncrement: 0.01, dailyUsd: 50e6, rmsTickReturnBps: 1, stale: false };
    const calm = estimateHalfSpreadBps(base, cfg);
    expect(estimateHalfSpreadBps({ ...base, rmsTickReturnBps: 40 }, cfg)).toBeGreaterThan(calm * 3);
    expect(estimateHalfSpreadBps({ ...base, stale: true }, cfg)).toBeCloseTo(calm * cfg.staleSpreadMult, 9);
    expect(estimateHalfSpreadBps({ ...base, dailyUsd: 1e9 }, cfg)).toBeLessThan(calm);
    // Tick-size floor: a coarse increment cannot quote inside half a tick.
    expect(estimateHalfSpreadBps({ ...base, price: 0.001, priceIncrement: 0.0001 }, cfg)).toBeGreaterThanOrEqual(500 > cfg.maxHalfSpreadBps ? cfg.maxHalfSpreadBps : 500);
    expect(estimateHalfSpreadBps({ ...base, rmsTickReturnBps: 1e6 }, cfg)).toBe(cfg.maxHalfSpreadBps);
    expect(estimateDepth1Pct(1e8, 50, cfg)).toBeLessThan(estimateDepth1Pct(1e8, 1, cfg));
    expect(tierForVolume(2e9)).toBe(1);
    expect(tierForVolume(1e6)).toBe(5);
  });

  it('rejects a pack shorter than the selected match length', () => {
    const tape = fixtureTape();
    const cfg = historicalMatchConfigFor('standard'); // needs 7,200 market seconds
    expect(() => new HistoricalMarketSession(tape, cfg.market, cfg.execution, cfg.matchSeconds * cfg.acceleration)).toThrow(/needs 120/);
  });
});

describe('LocalMatch on historical data', () => {
  const setup = (tape: HistoricalTape, cfg = cfgFor()) => ({
    seed: 'hist-test', format: 'solo' as const, config: cfg, playerName: 'Tester',
    marketSource: { kind: 'historical' as const, packId: 'fixture1' },
    marketFactory: (c: MatchConfig) => new HistoricalMarketSession(tape, c.market, c.execution, c.matchSeconds * c.acceleration),
  });

  it('keeps standard 15-minute matches at 8x: 2 market hours, 1 market second per 125 ms', () => {
    const cfg = historicalMatchConfigFor('standard');
    expect(cfg.matchSeconds).toBe(900);
    expect(cfg.acceleration).toBe(8);
    expect(cfg.matchSeconds * cfg.acceleration).toBe(7200);
    expect(cfg.execution.takerFeeRate).toBe(0.001);
    expect(matchConfigFor('standard').matchSeconds).toBe(900);
  });

  it('advances market time at the configured acceleration and settles on time', () => {
    const tape = fixtureTape();
    for (const accel of [8, 24]) {
      const m = new LocalMatch(setup(tape, cfgFor(accel)));
      m.skipPrep();
      m.update((m.config.matchSeconds * 1000) / 2);
      expect(m.market.sessionTick * m.market.config.tickSeconds).toBe(900); // half of 1,800 market seconds
      m.update((m.config.matchSeconds * 1000) / 2);
      expect(m.phase).toBe('settled');
      expect(m.market.isFinished).toBe(true);
    }
  });

  it('labels results as historical, paper trading, with provenance', () => {
    const m = new LocalMatch(setup(fixtureTape()));
    m.skipPrep();
    const r = m.submitOrder({ clientOrderId: 'buy-1', symbol: 'ETH', side: 'buy', type: 'market', quantity: 1 });
    expect(r.ok).toBe(true);
    while (m.phase !== 'settled') m.update(1000);
    const res = m.result!;
    expect(res.simulated).toBe(false);
    expect(res.paperTrading).toBe(true);
    expect(res.provenance.kind).toBe('historical');
    expect(res.marketSource).toEqual({ kind: 'historical', packId: 'fixture1' });
    expect(res.events).toEqual([]);
    for (const c of m.competitors) expect(c.account.checkInvariants()).toEqual([]);
  });

  it('rebuilds identically from the action log (crash recovery)', () => {
    const tape = fixtureTape({ sessionPath: (i) => 1 - i / 6000 });
    const a = new LocalMatch(setup(tape));
    a.skipPrep();
    a.update(20_000);
    a.submitOrder({ clientOrderId: 'x1', symbol: 'DOGE', side: 'buy', type: 'market', quantity: 2000 });
    a.update(40_000);
    const b = LocalMatch.replay(setup(tape), a.actions, a.liveElapsedMs);
    expect(b.market.fingerprint()).toBe(a.market.fingerprint());
    expect(b.player.account.equity()).toBeCloseTo(a.player.account.equity(), 9);
    expect(b.competitors.map((c) => c.account.equity())).toEqual(a.competitors.map((c) => c.account.equity()));
  });

  it('leaves the synthetic simulator unchanged and labelled synthetic', () => {
    const m = new LocalMatch({ seed: 'syn', format: 'solo', config: matchConfigFor('quick'), playerName: 'T' });
    expect(m.market.kind).toBe('synthetic');
    m.skipPrep();
    while (m.phase !== 'settled') m.update(1000);
    expect(m.result!.simulated).toBe(true);
    expect(m.result!.provenance.kind).toBe('synthetic');
  });
});

describe('HistoricalMarketSession performance paths (0.3.1)', () => {
  it('rolling O(1) stats match a brute-force recomputation from history at every tick', () => {
    const tape = fixtureTape({ sessionPath: (i) => 1 + 0.2 * Math.sin(i / 200) });
    const m = session(tape);
    const H = m.historyTicks, hour = 3600 / m.config.tickSeconds;
    let checked = 0;
    while (!m.isFinished) {
      m.advance();
      if (m.tickIndex % 17) continue;
      const t = m.tickIndex;
      tape.header.assets.forEach((a, i) => {
        const c = tape.columns[i];
        let sum = 0, sum2 = 0, n = 0;
        for (let k = Math.max(1, t - hour + 1); k <= t; k++) { const x = Math.log(c.close[k] / c.close[k - 1]); sum += x; sum2 += x * x; n++; }
        let vol = 0;
        for (let k = 0; k <= t; k++) vol += c.quoteVolume[k];
        const st = m.stats(a.symbol);
        expect(st.price).toBe(c.close[t]);
        expect(st.changeSession).toBeCloseTo(c.close[t] / c.close[H - 1] - 1, 12);
        expect(st.volatility1h).toBeCloseTo(Math.sqrt(Math.max(0, sum2 / n - (sum / n) ** 2) * hour), 9);
        expect(st.volume24h / ((vol * 17280) / (t + 1))).toBeCloseTo(1, 9);
        checked++;
      });
    }
    expect(checked).toBeGreaterThan(50);
  });

  it('stats() results are copies: mutating one cannot corrupt the next read', () => {
    const m = session(fixtureTape());
    const a = m.stats('ETH');
    a.price = -1;
    expect(m.stats('ETH').price).toBeGreaterThan(0);
  });
});

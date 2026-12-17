import { describe, expect, it } from 'vitest';
import { rsi, sma, ema, atr, trendAt } from '../src/core/learn/indicators';
import { DRILL_REVEAL, drillTimeframe, entrySignals, gradeDrill, makeDrill, sessionCandles } from '../src/core/learn/drills';
import { SimulatedMarketSession } from '../src/core/market/session';
import { buildUniverse } from '../src/core/market/assets';
import { DEFAULT_EXECUTION, DEFAULT_MARKET } from '../src/core/config';
import { createRng } from '../src/core/rng';
import type { Candle } from '../src/core/market/types';

const line = (xs: number[]): Candle[] => xs.map((c, i) => ({ time: i * 60_000, open: i ? xs[i - 1] : c, high: Math.max(c, i ? xs[i - 1] : c) * 1.001, low: Math.min(c, i ? xs[i - 1] : c) * 0.999, close: c, volume: 100 }));

describe('Academy indicators (0.3.6)', () => {
  it('computes SMA, EMA, RSI and ATR without look-ahead', () => {
    const xs = Array.from({ length: 60 }, (_, i) => 100 + i);
    expect(sma(xs, 5)[4]).toBe(102);
    expect(sma(xs, 5)[3]).toBeNull();
    expect(ema(xs, 10)[9]).toBeCloseTo(104.5);
    expect(rsi(xs)[30]).toBe(100); // only gains
    const a = atr(line(xs));
    expect(a[13]).not.toBeNull();
    // Changing a later value never changes an earlier indicator value.
    const ys = [...xs]; ys[59] = 1;
    expect(rsi(ys)[40]).toBe(rsi(xs)[40]);
    expect(sma(ys, 20)[40]).toBe(sma(xs, 20)[40]);
  });
  it('reads trends', () => {
    expect(trendAt(Array.from({ length: 60 }, (_, i) => 100 + i), 59)).toBe('up');
    expect(trendAt(Array.from({ length: 60 }, (_, i) => 200 - i), 59)).toBe('down');
    expect(trendAt(Array.from({ length: 60 }, () => 100), 59)).toBe('sideways');
  });
  it('a steady uptrend reads as a buy signal; a steady downtrend does not', () => {
    const up = line(Array.from({ length: 60 }, (_, i) => 100 + i * 0.5 + Math.sin(i) * 0.4));
    const down = line(Array.from({ length: 60 }, (_, i) => 200 - i * 0.5 + Math.sin(i) * 0.4));
    expect(entrySignals(up, 59).find((s) => s.key === 'trend')?.lean).toBe(1);
    expect(entrySignals(down, 59).find((s) => s.key === 'trend')?.lean).toBe(-1);
  });
});

describe('Academy drills (0.3.6)', () => {
  const session = new SimulatedMarketSession('drill-test', buildUniverse(), DEFAULT_MARKET, DEFAULT_EXECUTION);
  const total = (DEFAULT_MARKET.historySeconds + DEFAULT_MARKET.sessionSeconds);
  const tf = drillTimeframe(total, DEFAULT_MARKET.tickSeconds);
  const candles = sessionCandles(session, ['BTC', 'ETH', 'SOL'], tf);
  it('builds entry and exit drills with enough history and a reveal window', () => {
    expect(candles.BTC.length).toBeGreaterThanOrEqual(90);
    const rng = createRng('drills');
    for (const kind of ['entry', 'exit'] as const) {
      for (const sym of ['BTC', 'ETH', 'SOL']) {
        const d = makeDrill(candles[sym], sym, kind, rng, 'synthetic', tf, `${kind}-${sym}`)!;
        expect(d).not.toBeNull();
        expect(d.decisionIndex + DRILL_REVEAL).toBeLessThan(d.candles.length);
        expect(d.signals.length).toBeGreaterThan(0);
        if (kind === 'exit') expect(d.entryIndex!).toBeLessThan(d.decisionIndex);
        const actions = kind === 'entry' ? (['buy', 'wait'] as const) : (['hold', 'sell'] as const);
        for (const a of actions) {
          const o = gradeDrill(d, a);
          expect(['good', 'fine', 'poor']).toContain(o.process);
          expect(o.verdict.length).toBeGreaterThan(10);
          if (kind === 'entry') expect(Number.isFinite(o.buyR!)).toBe(true);
        }
        // Agreeing with a clear setup is always graded good.
        if (d.best !== 'either') expect(gradeDrill(d, d.best).process).toBe('good');
      }
    }
  });
  it('signals only use candles up to the decision point', () => {
    const d = makeDrill(candles.ETH, 'ETH', 'entry', createRng('la'), 'synthetic', tf, 'la')!;
    const truncated = d.candles.slice(0, d.decisionIndex + 1);
    expect(entrySignals(truncated, d.decisionIndex)).toEqual(d.signals);
  });
});

import { LocalMatch } from '../src/core/match/match';
import { matchConfigFor } from '../src/core/config';
import { buildCoach } from '../src/core/learn/coach';

describe('Coach (0.3.6)', () => {
  it('reviews a played match: grade, notes, best and worst trades', () => {
    const m = new LocalMatch({ seed: 'coach-1', format: 'solo', config: matchConfigFor('quick'), playerName: 'P' });
    m.skipPrep();
    let k = 0, guard = 0;
    while (m.phase !== 'settled' && guard++ < 10_000) {
      m.update(500);
      if (m.phase === 'live' && guard % 12 === 0) {
        const sym = ['BTC', 'ETH', 'SOL'][k % 3];
        const held = m.player.account.positions.get?.(sym);
        if (held && held.quantity > 0) m.submitOrder({ clientOrderId: `s${k}`, symbol: sym, side: 'sell', type: 'market', quantity: held.quantity });
        else m.submitOrder({ clientOrderId: `b${k}`, symbol: sym, side: 'buy', type: 'market', quantity: sym === 'BTC' ? 0.01 : sym === 'ETH' ? 0.2 : 4 });
        k++;
      }
    }
    const r = m.settle();
    const rep = buildCoach({ trades: r.player.trades, metrics: r.player.metrics, candlesFor: (s) => m.market.candles(s, 60, 10_000) });
    expect(['A', 'B', 'C', 'D']).toContain(rep.grade);
    expect(rep.trades).toHaveLength(r.player.trades.length);
    expect(rep.nextSteps.length).toBeGreaterThan(0);
    if (r.player.trades.some((t) => t.netPnl > 0)) expect(rep.best).not.toBeNull();
  });
  it('a match with no trades says so', () => {
    const m = new LocalMatch({ seed: 'coach-2', format: 'solo', config: matchConfigFor('quick'), playerName: 'P' });
    m.skipPrep();
    while (m.phase !== 'settled') m.update(1000);
    const r = m.settle();
    const rep = buildCoach({ trades: [], metrics: r.player.metrics, candlesFor: (s) => m.market.candles(s, 60, 10_000) });
    expect(rep.improve[0].title).toBe('No trades');
  });
});

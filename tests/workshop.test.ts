import { describe, expect, it } from 'vitest';
import { backtest, backtestOnce, describeStrategy, STRATEGY_TEMPLATES, type StrategySpec } from '../src/core/workshop/strategy';
import { matchConfigFor } from '../src/core/config';

const cfg = matchConfigFor('quick');
const specs: StrategySpec[] = STRATEGY_TEMPLATES.map((t, i) => ({ ...t.spec, id: `t${i}` }));

describe('Workshop backtests (0.3.4)', () => {
  it.each(specs.map((s) => [s.name, s] as const))('%s runs, trades and keeps the books consistent', (_n, spec) => {
    const r = backtestOnce(spec, 'ws-seed-1', cfg);
    expect(r.equityCurve.length).toBeGreaterThan(100);
    expect(Number.isFinite(r.metrics.netReturn)).toBe(true);
    for (const t of r.trades) expect(t.entryCost).toBeGreaterThan(0);
    const last = r.equityCurve[r.equityCurve.length - 1];
    expect(Math.abs(last - r.metrics.finalEquity)).toBeLessThan(r.metrics.startingCapital * 0.05);
  });

  it('is deterministic for the same seed', () => {
    const a = backtestOnce(specs[0], 'same', cfg), b = backtestOnce(specs[0], 'same', cfg);
    expect(a.metrics.netReturn).toBe(b.metrics.netReturn);
    expect(a.trades.length).toBe(b.trades.length);
  });

  it('at least one template trades across a few sessions, and the summary adds up', () => {
    const results = specs.map((s) => backtest(s, cfg, ['a', 'b', 'c']));
    expect(results.some((r) => r.totalTrades > 0)).toBe(true);
    for (const r of results) expect(r.totalTrades).toBe(r.runs.reduce((n, x) => n + x.trades.length, 0));
  });

  it('describes rules in plain language', () => {
    const lines = describeStrategy(specs[0]);
    expect(lines[0]).toMatch(/^Buy /);
    expect(lines.join(' ')).toMatch(/stop-loss/);
  });
});

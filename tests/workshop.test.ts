import { describe, expect, it } from 'vitest';
import { ALL_IN_ROCKET, backtest, backtestOnce, describeStrategy, GREED_NAMES, greedOf, rulesForGreed, STRATEGY_TEMPLATES, testSession, withStyle, type Greed, type StrategySpec } from '../src/core/workshop/strategy';
import { matchConfigFor } from '../src/core/config';
import { sanitizeSpec } from '../src/core/match/autopilot';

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

describe('Simple bot maker (0.3.49)', () => {
  const levels = Object.keys(GREED_NAMES).map(Number) as Greed[];
  const rocket: StrategySpec = { ...ALL_IN_ROCKET, id: 'rocket' };

  it('greed writes ordinary rules, is read back from them, and disappears when one is changed by hand', () => {
    for (const s of specs) for (const g of levels) {
      const bot = { ...s, ...rulesForGreed(s.entry.kind, g) };
      expect(greedOf(bot)).toBe(g);
      expect(greedOf({ ...bot, size: bot.size / 2 + 0.013 })).toBeNull();
    }
    const sizes = levels.map((g) => rulesForGreed('momentum', g).size);
    expect(sizes).toEqual([...sizes].sort((a, b) => a - b));
    expect(sizes[4]).toBe(1);
  });

  it('changing what a bot buys keeps its greed', () => {
    const moved = { ...rocket, ...withStyle(rocket, 'dip') };
    expect(moved.entry.kind).toBe('dip');
    expect(greedOf(moved)).toBe(5);
  });

  it('every simple bot passes the server check unchanged', () => {
    for (const s of [...specs, rocket]) expect(sanitizeSpec(s)).toEqual(s);
    expect(sanitizeSpec({ ...rocket, trailPct: 'x' })).toBeNull();
    expect(sanitizeSpec({ ...rocket, entry: { kind: 'rocket', minutes: 2, pct: 7 } })).toBeNull();
    const { trailPct: _t, ...older } = specs[0];
    expect(sanitizeSpec(older)).toMatchObject({ trailPct: null });
  });

  it('the all-in rocket holds one small coin at a time, with nearly all its money, and catches big climbs', () => {
    const std = matchConfigFor('standard'), t = testSession('meme_mania', 'ws-rocket', std);
    const tiers = new Map(t.market.assets.map((a) => [a.symbol, a.tier]));
    const r = backtestOnce(rocket, 'ws-rocket', t.cfg, t.market);
    expect(r.trades.length).toBeGreaterThan(1);
    expect(r.trades[0].entryCost).toBeGreaterThan(8_000);
    const byOpen = [...r.trades].sort((a, b) => a.openedTime - b.openedTime);
    byOpen.forEach((x, i) => { expect(tiers.get(x.symbol)).toBeGreaterThanOrEqual(3); if (i) expect(x.openedTime).toBeGreaterThanOrEqual(byOpen[i - 1].closedTime); });
    expect(Math.max(...r.trades.map((x) => x.netReturn))).toBeGreaterThan(0.5);
  });

  it('a trend bot notices a cross that happened between two checks', () => {
    const trend = specs.find((s) => s.entry.kind === 'trend')!;
    expect(backtest(trend, matchConfigFor('standard'), ['a', 'b']).totalTrades).toBeGreaterThan(2);
  });
});

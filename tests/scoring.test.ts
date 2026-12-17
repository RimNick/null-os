import { describe, expect, it } from 'vitest';
import { calculateLp, DEFAULT_LP_CONFIG, describeWeights } from '../src/core/scoring/lp';
import { computeMetrics, maxDrawdown } from '../src/core/scoring/metrics';
import { createRng } from '../src/core/rng';
import { classifyTrade } from '../src/core/scoring/tiers';
import { applyLp, STARTING_RANK, rankLabel } from '../src/core/scoring/ranks';
import type { CompletedTrade } from '../src/core/trading/types';

const trade = (over: Partial<CompletedTrade>): CompletedTrade => ({
  id: 't', symbol: 'ETH', openedTick: 0, closedTick: 1, openedTime: 0, closedTime: 1, entryCost: 1000, exitProceeds: 1000, fees: 2,
  netPnl: 0, netReturn: 0, maxAdverse: 0, maxFavourable: 0, avgEntryPrice: 1, avgExitPrice: 1, maxQuantity: 1, peakExposure: 0.1,
  closedBy: 'order', usedProtectiveOrder: false, ...over,
});

const metrics = (over: Partial<Parameters<typeof computeMetrics>[0]> = {}) =>
  computeMetrics({ startingCapital: 10_000, equityCurve: [10_000, 10_100, 10_300], exposureCurve: [0, 0.4, 0.5], trades: [], feesPaid: 10, slippagePaid: 5, finalEquity: 10_300, ...over });

describe('metrics', () => {
  it('computes drawdown, win rate and profit factor', () => {
    expect(maxDrawdown([100, 120, 90, 130])).toBeCloseTo(0.25);
    const m = metrics({ trades: [trade({ netPnl: 100 }), trade({ netPnl: -50 }), trade({ netPnl: 30 })] });
    expect(m.winRate).toBeCloseTo(2 / 3);
    expect(m.profitFactor).toBeCloseTo(130 / 50);
    expect(m.netReturn).toBeCloseTo(0.03);
    expect(metrics().winRate).toBeNull();
    expect(metrics().profitFactor).toBeNull();
  });
});

describe('trade tiers', () => {
  it('uses the five approved tiers', () => {
    expect(classifyTrade(trade({ netReturn: -0.02 }))).toBe('crimson');
    expect(classifyTrade(trade({ netReturn: 0.0005 }))).toBe('silver');
    expect(classifyTrade(trade({ netReturn: 0.004, maxAdverse: -0.01 }))).toBe('emerald');
    expect(classifyTrade(trade({ netReturn: 0.012, maxAdverse: -0.005 }))).toBe('amethyst');
    expect(classifyTrade(trade({ netReturn: 0.04, maxAdverse: -0.006 }))).toBe('gold');
  });
  it('a large profit with deep adverse movement is not gold', () => {
    expect(classifyTrade(trade({ netReturn: 0.05, maxAdverse: -0.06 }))).toBe('emerald');
  });
  it('oversized exposure caps the tier at emerald', () => {
    expect(classifyTrade(trade({ netReturn: 0.05, maxAdverse: -0.004, peakExposure: 0.95 }))).toBe('emerald');
  });
});

describe('LP calculation', () => {
  it('reproduces the brief example structure: strong player gains LP after a team defeat', () => {
    const m = metrics({ equityCurve: [10_000, 10_050, 10_400], finalEquity: 10_400, exposureCurve: [0.5, 0.5] });
    const lp = calculateLp({ metrics: m, trades: [trade({ netPnl: -400, netReturn: -0.4 })], placement: 1, competitors: 8, teamPlacement: 4, teams: 4 });
    const by = Object.fromEntries(lp.modifiers.map((x) => [x.key, x.points]));
    expect(by.placement).toBe(32);
    expect(by.preservation).toBe(6);
    expect(by.oversized).toBe(-2);
    expect(by.team).toBe(-10);
    expect(lp.total).toBe(26);
  });

  it('a poor performer can lose LP after a team victory', () => {
    const m = metrics({ equityCurve: [10_000, 8_000], finalEquity: 8_200, exposureCurve: [0.9] });
    const lp = calculateLp({ metrics: m, trades: [], placement: 10, competitors: 10, teamPlacement: 1, teams: 2 });
    expect(lp.total).toBeLessThan(0);
  });

  it('personal performance is ~80% and team ~20% of attainable positive LP', () => {
    const w = describeWeights();
    expect(w.teamShare).toBeGreaterThan(0.17);
    expect(w.teamShare).toBeLessThan(0.23);
  });

  it('does not penalise ordinary losing trades', () => {
    const m = metrics();
    const lp = calculateLp({ metrics: m, trades: [trade({ netPnl: -100 }), trade({ netPnl: -150 })], placement: 3, competitors: 8, teamPlacement: null, teams: null });
    expect(lp.modifiers.find((x) => x.key === 'oversized')).toBeUndefined();
  });

  it('cannot be farmed by trading frequency (more trades never adds LP)', () => {
    const base = { placement: 2, competitors: 8, teamPlacement: null, teams: null };
    const few = calculateLp({ ...base, metrics: metrics({ feesPaid: 10 }), trades: [trade({ netPnl: 10 })] });
    const many = calculateLp({ ...base, metrics: metrics({ feesPaid: 300, slippagePaid: 100 }), trades: Array.from({ length: 200 }, () => trade({ netPnl: 1 })) });
    expect(many.total).toBeLessThanOrEqual(few.total);
  });

  it('idle capital does not earn capital preservation', () => {
    const m = metrics({ exposureCurve: [0, 0, 0], equityCurve: [10_000], finalEquity: 10_000 });
    const lp = calculateLp({ metrics: m, trades: [], placement: 4, competitors: 8, teamPlacement: null, teams: null });
    expect(lp.modifiers.find((x) => x.key === 'preservation')).toBeUndefined();
  });

  it('is deterministic and clamped', () => {
    const cfg = { ...DEFAULT_LP_CONFIG, clamp: { min: -5, max: 5 } };
    const input = { metrics: metrics(), trades: [], placement: 1, competitors: 8, teamPlacement: 1, teams: 4 };
    const a = calculateLp(input, cfg), b = calculateLp(input, cfg);
    expect(a).toEqual(b);
    expect(a.total).toBe(5);
    expect(a.clamped).toBe(true);
  });
});

describe('LP never rewards a net loss', () => {
  const lossMetrics = (finalEquity: number, curve = [10_000, finalEquity]) =>
    metrics({ equityCurve: curve, finalEquity, exposureCurve: [0.5, 0.5] });

  it('first place with a small loss earns no placement LP (the 0.3.0 "tiny loss wins +32" exploit)', () => {
    const lp = calculateLp({ metrics: lossMetrics(9_990), trades: [], placement: 1, competitors: 8, teamPlacement: null, teams: null });
    expect(lp.modifiers.find((x) => x.key === 'placement')!.points).toBe(0);
    expect(lp.modifiers.find((x) => x.key === 'preservation')).toBeUndefined();
    expect(lp.total).toBeLessThanOrEqual(0);
  });

  it('doing nothing while everyone else loses earns nothing', () => {
    const idle = metrics({ equityCurve: [10_000], finalEquity: 10_000, exposureCurve: [0, 0] });
    const lp = calculateLp({ metrics: idle, trades: [], placement: 1, competitors: 8, teamPlacement: null, teams: null });
    expect(lp.total).toBe(0);
  });

  it('a team victory softens but never turns a personal loss into LP gain', () => {
    const lp = calculateLp({ metrics: lossMetrics(9_950), trades: [], placement: 3, competitors: 10, teamPlacement: 1, teams: 2 });
    expect(lp.modifiers.find((x) => x.key === 'team')!.points).toBe(10);
    expect(lp.total).toBe(0);
    expect(lp.modifiers.find((x) => x.key === 'netloss')).toBeDefined();
  });

  it('a small profit earns scaled placement LP; full LP from the configured return', () => {
    const small = calculateLp({ metrics: lossMetrics(10_010), trades: [], placement: 1, competitors: 8, teamPlacement: null, teams: null });
    const full = calculateLp({ metrics: lossMetrics(10_020), trades: [], placement: 1, competitors: 8, teamPlacement: null, teams: null });
    expect(small.modifiers.find((x) => x.key === 'placement')!.points).toBe(16);
    expect(full.modifiers.find((x) => x.key === 'placement')!.points).toBe(32);
  });

  it('low placements still lose LP whatever the return', () => {
    const lp = calculateLp({ metrics: lossMetrics(10_500), trades: [], placement: 8, competitors: 8, teamPlacement: null, teams: null });
    expect(lp.modifiers.find((x) => x.key === 'placement')!.points).toBe(-16);
  });

  it('fuzz: 5,000 random results never give LP for a net loss, and better placement never gives fewer placement points', () => {
    const rng = createRng('lp-fuzz');
    for (let i = 0; i < 5_000; i++) {
      const competitors = 2 + Math.floor(rng.next() * 9);
      const placement = 1 + Math.floor(rng.next() * competitors);
      const teams = rng.next() < 0.5 ? null : 2 + Math.floor(rng.next() * 3);
      const teamPlacement = teams === null ? null : 1 + Math.floor(rng.next() * teams);
      const finalEquity = 10_000 * (1 + (rng.next() - 0.55) * 0.2);
      const peak = Math.max(10_000, finalEquity) * (1 + rng.next() * 0.05);
      const m = metrics({ equityCurve: [10_000, peak, finalEquity], finalEquity, exposureCurve: [rng.next(), rng.next()], feesPaid: rng.next() * 200, slippagePaid: rng.next() * 100 });
      const trades = Array.from({ length: Math.floor(rng.next() * 4) }, () => trade({ netPnl: (rng.next() - 0.6) * 800 }));
      const lp = calculateLp({ metrics: m, trades, placement, competitors, teamPlacement, teams });
      if (m.netReturn < 0) expect(lp.total).toBeLessThanOrEqual(0);
      if (placement > 1) {
        const better = calculateLp({ metrics: m, trades, placement: placement - 1, competitors, teamPlacement, teams });
        expect(better.modifiers[0].points).toBeGreaterThanOrEqual(lp.modifiers[0].points);
      }
    }
  });
});

describe('ranks', () => {
  it('promotes through divisions and does not drop below Iron IV', () => {
    let r = applyLp(STARTING_RANK, 120);
    expect(rankLabel(r.rank)).toBe('Iron III');
    expect(r.promoted).toBe(true);
    r = applyLp(STARTING_RANK, -30);
    expect(rankLabel(r.rank)).toBe('Iron IV');
    expect(r.rank.lp).toBe(0);
    r = applyLp({ tier: 'Bronze', division: 0, lp: 10 }, -20);
    expect(rankLabel(r.rank)).toBe('Iron I');
    expect(r.demoted).toBe(true);
    r = applyLp({ tier: 'Diamond', division: 3, lp: 90 }, 20);
    expect(rankLabel(r.rank)).toBe('Master');
  });
});

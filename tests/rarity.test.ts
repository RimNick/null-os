import { holdRange, isFalling, trendAt, type Trend } from '../src/client/match/chartScene';
import { awardAt, drawAward, drawRibbon, RIBBON_LOOKS, SPARK_REACH } from '../src/client/match/ribbon';
import { describe, expect, it } from 'vitest';
import { RARITIES, slippageOf, tradeQuality, type Rarity } from '../src/core/scoring/rarity';
import type { CompletedTrade, Fill } from '../src/core/trading/types';

const trade = (over: Partial<CompletedTrade> = {}): CompletedTrade => ({
  id: 't', symbol: 'BTC', openedTick: 0, closedTick: 9, openedTime: 0, closedTime: 9000, entryCost: 2000, exitProceeds: 2120, fees: 4, netPnl: 120, netReturn: 0.06,
  maxAdverse: -0.004, maxFavourable: 0.062, avgEntryPrice: 100, avgExitPrice: 106, maxQuantity: 20, peakExposure: 0.2, closedBy: 'take_profit', usedProtectiveOrder: true, ...over,
});
const rank = (over: Partial<CompletedTrade> = {}, slippage = 1) => RARITIES.indexOf(tradeQuality(trade(over), slippage).rarity);
const at = (r: Rarity) => RARITIES.indexOf(r);

describe('trade rarity', () => {
  it('gives the top rarity to a big, clean, small-sized trade, and steps down from there', () => {
    expect(rank()).toBe(at('mythic'));
    expect(rank({ netReturn: 0.032, maxFavourable: 0.034 })).toBe(at('legendary'));
    expect(rank({ netReturn: 0.015, maxFavourable: 0.018, maxAdverse: -0.005 })).toBe(at('epic'));
    expect(rank({ netReturn: 0.007, maxFavourable: 0.009, maxAdverse: -0.005 })).toBe(at('rare'));
    expect(rank({ netReturn: 0.002, maxFavourable: 0.004, maxAdverse: -0.005 })).toBe(at('uncommon'));
  });

  it('is always common for a loss, a break-even trade or a wipe-out', () => {
    expect(rank({ netReturn: -0.01, maxFavourable: 0.05 })).toBe(0);
    expect(rank({ netReturn: 0.0005 })).toBe(0);
    expect(rank({ closedBy: 'wiped' })).toBe(0);
  });

  it('never rewards size: betting more can only lower it', () => {
    const steps = [0.2, 0.45, 0.55, 0.9, 1.5].map((peakExposure) => rank({ peakExposure }));
    expect(steps).toEqual([...steps].sort((a, b) => b - a));
    expect(rank({ peakExposure: 0.45 })).toBeLessThan(at('mythic'));
    expect(rank({ peakExposure: 0.9 })).toBeLessThanOrEqual(at('rare'));
  });

  it('counts a boost as size and judges the price move without it', () => {
    const boosted = { boost: 10, netReturn: 0.6, maxAdverse: -0.04, maxFavourable: 0.62, fees: 40 };
    expect(rank({ ...boosted, peakExposure: 0.02 })).toBeLessThanOrEqual(at('rare')); // a token stake
    expect(rank({ ...boosted, peakExposure: 0.25 })).toBe(0); // 2.5 times the account
    expect(rank({ boost: 2, netReturn: 0.03, maxFavourable: 0.032, maxAdverse: -0.008 })).toBeLessThanOrEqual(at('epic')); // 1.5% behind it
  });

  it('marks down a deep dip, profit given back and expensive execution', () => {
    const score = (over: Partial<CompletedTrade>, slip = 1) => tradeQuality(trade(over), slip);
    const best = score({});
    expect(score({ maxAdverse: -0.04 }).parts.entry).toBeLessThan(best.parts.entry);
    expect(score({ maxFavourable: 0.15 }).parts.exit).toBeLessThan(best.parts.exit);
    expect(score({}, 60).parts.execution).toBeLessThan(best.parts.execution);
    expect(score({ usedProtectiveOrder: false }).parts.risk).toBeLessThan(best.parts.risk);
    expect(rank({ maxAdverse: -0.04 })).toBeLessThanOrEqual(at('rare'));
  });

  it('takes slippage from the trade\'s own fills only', () => {
    const f = (symbol: string, time: number, slippageCost: number, short?: true) => ({ symbol, time, slippageCost, short }) as Fill;
    expect(slippageOf(trade(), [f('BTC', 0, 1), f('BTC', 9000, 2), f('BTC', 9001, 4), f('ETH', 5, 8), f('BTC', 5, 16, true)])).toBe(3);
  });
});

describe('the moving bar', () => {
  it('holds the scale still while the price moves, opens up when it leaves, and closes in on a small range', () => {
    const start = holdRange(null, { lo: 100, hi: 110 });
    expect(start.hi).toBeGreaterThan(113); // room to climb
    expect(holdRange(start, { lo: 101, hi: 113 })).toBe(start);
    const up = holdRange(start, { lo: 100, hi: 116 }), down = holdRange(start, { lo: 95, hi: 110 });
    expect(up.lo).toBe(100); expect(up.hi).toBeGreaterThan(120);
    expect(down.hi).toBe(start.hi); expect(down.lo).toBeLessThan(93);
    expect(holdRange(up, { lo: 104, hi: 108 }).hi).toBeLessThan(110);
  });

  it('is red in a clear fall and green in a clear climb, and keeps the colour of the bar in between', () => {
    const run = (step: number) => { let t: Trend | null = null; for (let i = 0; i < 6; i++) t = trendAt(t, i, 100 * (1 + step) ** i); return t!; };
    expect(isFalling(run(-0.005), 50)).toBe(true); // falling inside a green bar
    expect(isFalling(run(0.005), 200)).toBe(false); // climbing back inside a red one
    expect(isFalling(run(0.0002), 200)).toBe(true);
    expect(isFalling(run(-0.0002), 50)).toBe(false);
    const t = run(0.01);
    expect(trendAt(t, t.time, t.close)).toBe(t); // drawing again is not a new price
  });
});

describe('ribbon of light', () => {
  /** Records what is filled, in canvas units. */
  const record = () => {
    const boxes: number[][] = [], colors: string[] = [], o: Record<string, unknown> = { globalAlpha: 1, createLinearGradient: () => ({ addColorStop: (s: number, c: string) => { expect(s >= 0 && s <= 1).toBe(true); colors.push(c); } }), fillRect: (...b: number[]) => boxes.push(b) };
    const ctx = new Proxy(o, { get: (t, k) => t[k as string] ?? (() => {}), set: (t, k, v) => { if (k === 'fillStyle' && typeof v === 'string') colors.push(v); t[k as string] = v; return true; } }) as unknown as CanvasRenderingContext2D;
    return { ctx, boxes, colors };
  };

  it('fills the bar from its open to the price at full width, with clean ends, up or down', () => {
    for (const [price, open] of [[40, 100], [100, 40]]) {
      const { ctx, boxes } = record();
      drawRibbon(ctx, { x: 50, w: 20, price, open }, '#baff86');
      expect(boxes[0]).toEqual([40, 40, 20, 60]);
      for (const [, y, , h] of boxes) { expect(y).toBeGreaterThanOrEqual(38); expect(y + h).toBeLessThanOrEqual(102); }
    }
  });

  it('gets longer, brighter, denser and slower with each rarity, in the agreed colours', () => {
    expect(RARITIES.map((r) => RIBBON_LOOKS[r].color)).toEqual(['#A0A8B0', '#00FF88', '#00F0FF', '#BD45FF', '#FF9D35', '#FF247C']);
    for (const k of ['reach', 'light', 'sparks', 'ms', 'size', 'core'] as const) for (let i = 1; i < RARITIES.length; i++) expect(RIBBON_LOOKS[RARITIES[i]][k]).toBeGreaterThan(RIBBON_LOOKS[RARITIES[i - 1]][k]);
    expect(RARITIES.filter((r) => RIBBON_LOOKS[r].core === 1)).toEqual(['mythic']);
  });

  it('stretches out and draws back smoothly, and only fades with reduced motion', () => {
    for (const r of RARITIES) {
      const look = RIBBON_LOOKS[r], at = (t: number) => awardAt(look, t);
      expect(at(0).a).toBe(0); expect(at(look.ms).a).toBeCloseTo(0); expect(at(look.ms).reach).toBeCloseTo(0);
      expect(at(look.ms * 0.5)).toEqual({ a: look.light, reach: look.reach });
      for (let t = 16; t <= look.ms; t += 16) expect(Math.abs(at(t).reach - at(t - 16).reach)).toBeLessThan(look.reach * 0.07);
      expect(awardAt(look, 10, true).reach).toBe(look.reach);
    }
  });

  it('draws valid colours, keeps its sparks close to the bar and ends on time', () => {
    const { ctx, boxes, colors } = record(), bar = { x: 100, w: 20, price: 200, open: 230 };
    for (const r of RARITIES) {
      for (let t = 0; t < RIBBON_LOOKS[r].ms; t += 40) expect(drawAward(ctx, bar, RIBBON_LOOKS[r], t)).toBe(true);
      expect(drawAward(ctx, bar, RIBBON_LOOKS[r], RIBBON_LOOKS[r].ms)).toBe(false);
    }
    expect(colors.filter((c) => !/^#[0-9a-f]{6}([0-9a-f]{2})?$/i.test(c))).toEqual([]);
    for (const [x] of boxes) expect(Math.abs(x - 100)).toBeLessThanOrEqual(10 + SPARK_REACH + 1);
  });
});

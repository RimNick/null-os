import { describe, expect, it } from 'vitest';
import { RARITIES, slippageOf, tradeQuality, type Rarity } from '../src/core/scoring/rarity';
import type { CompletedTrade, Fill } from '../src/core/trading/types';
import { drawRarityTrail, SPARK_REACH, TRAIL_LOOKS, trailAt } from '../src/client/match/trailLooks';
import { drawWall, type WallPath } from '../src/client/match/bars';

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

describe('rarity trail', () => {
  const path: WallPath = { xs: [10, 30, 50, 70, 90], tops: [100, 80, 90, 60, 40], barW: 13 };
  /** Just enough of a canvas to see what gets drawn. */
  const pad = () => {
    const boxes: Array<[number, number, number, number]> = [], colors: string[] = [];
    (globalThis as { Path2D?: unknown }).Path2D ??= class { moveTo() {} lineTo() {} };
    const ctx = { save() {}, restore() {}, stroke() {}, beginPath() {}, arc() {}, fill() {}, globalAlpha: 1, set fillStyle(c: unknown) { if (typeof c === 'string') colors.push(c); },
      fillRect: (x: number, y: number, w: number, h: number) => boxes.push([x, y, w, h]), createLinearGradient: () => ({ addColorStop: (s: number, c: string) => { expect(s).toBeGreaterThanOrEqual(0); expect(s).toBeLessThanOrEqual(1); colors.push(c); } }) };
    return { ctx: ctx as unknown as CanvasRenderingContext2D, boxes, colors };
  };

  it('uses the agreed colours and gets longer, brighter, denser and slower with each rarity', () => {
    expect(RARITIES.map((r) => TRAIL_LOOKS[r].color)).toEqual(['#A0A8B0', '#00FF88', '#00F0FF', '#BD45FF', '#FF9D35', '#FF247C']);
    for (const k of ['bars', 'light', 'sparks', 'ms', 'size', 'tall'] as const) for (let i = 1; i < RARITIES.length; i++) expect(TRAIL_LOOKS[RARITIES[i]][k]).toBeGreaterThan(TRAIL_LOOKS[RARITIES[i - 1]][k]);
    expect(RARITIES.filter((r) => TRAIL_LOOKS[r].core === 1)).toEqual(['mythic']);
  });

  it('runs to the sale, burns out towards it and is gone at the end', () => {
    for (const r of RARITIES) {
      const look = TRAIL_LOOKS[r], a = trailAt(look, 0), b = trailAt(look, look.ms / 2), z = trailAt(look, look.ms);
      expect([a.head, a.tail, z.power]).toEqual([0, 0, 0]);
      expect(b.head).toBe(1);
      expect(z.tail).toBeGreaterThan(b.tail);
      expect(drawRarityTrail(pad().ctx, path, look, look.ms)).toBeNull();
    }
  });

  it('draws valid colours, stays inside the box that gets wiped and never rises far above the bars', () => {
    for (const r of RARITIES) for (let t = 0; t < TRAIL_LOOKS[r].ms; t += 40) {
      const { ctx, boxes, colors } = pad(), [x, y, w, h] = drawRarityTrail(ctx, path, TRAIL_LOOKS[r], t)!;
      expect(colors.filter((c) => !/^#[0-9a-f]{8}$/i.test(c))).toEqual([]);
      for (const [bx, by, bw, bh] of boxes) {
        expect(bx >= x && by >= y && bx + bw <= x + w && by + bh <= y + h).toBe(true);
        expect(by).toBeGreaterThanOrEqual(40 - SPARK_REACH - 10);
      }
    }
  });

  it('is an upright wall under the tops of the bars, without holes or overlaps', () => {
    const { ctx, boxes } = pad();
    drawWall(ctx, path, () => ({ power: 1, color: () => '#ffffffff' }), 1, 20);
    expect(boxes).toHaveLength(path.xs.length);
    boxes.forEach(([x, y, w, h], i) => {
      expect(y).toBe(path.tops[i] - 1.5);
      if (i) expect(x).toBe(boxes[i - 1][0] + boxes[i - 1][2]);
      expect(y + h).toBeGreaterThanOrEqual(Math.max(path.tops[i] + 18.5, path.tops[i - 1] ?? 0, path.tops[i + 1] ?? 0) - 1e-9);
      expect(w).toBeGreaterThan(0);
    });
  });

  it('never takes more height than it is given', () => {
    const { ctx, boxes } = pad(), flat = { ...path, tops: path.tops.map(() => 100) };
    drawRarityTrail(ctx, flat, TRAIL_LOOKS.mythic, 1500, 1, true, true, 40);
    for (const b of boxes) expect(b[3]).toBeLessThanOrEqual(40);
  });

  it('has only the wall with calm effects, and nothing moves with reduced motion', () => {
    const calm = pad(), a = pad(), b = pad();
    drawRarityTrail(calm.ctx, path, TRAIL_LOOKS.mythic, 2000, 1, true);
    expect(calm.boxes.length).toBeLessThanOrEqual(path.xs.length);
    drawRarityTrail(a.ctx, path, TRAIL_LOOKS.mythic, 100, 1, true, true);
    drawRarityTrail(b.ctx, path, TRAIL_LOOKS.mythic, 1500, 1, true, true);
    expect(a.boxes).toEqual(b.boxes);
    expect(drawRarityTrail(pad().ctx, { ...path, xs: [10], tops: [100] }, TRAIL_LOOKS.mythic, 100)).toBeNull();
  });
});

import { describe, expect, it } from 'vitest';
import { RARITIES, slippageOf, tradeQuality, type Rarity } from '../src/core/scoring/rarity';
import type { CompletedTrade, Fill } from '../src/core/trading/types';
import { drawRarityTrail, lightsOf, SPARK_REACH, TRAIL_LOOKS } from '../src/client/match/trailLooks';
import { litAt, moveLights, noteTick, paceNow, pointAt, trackOf, type Light, type LightPath, type Ticks } from '../src/client/match/light';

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

describe('the moving light', () => {
  /** Runs the live light for `ms` at one pace and gives its front and length on every frame. */
  const run = (pace: number, ms: number, from: Light[] = [], span = 900) => { let l = from; const seen: Light[] = []; for (let t = 0; t < ms; t += 16) { l = moveLights(l, 16, span, pace); seen.push(l[l.length - 1]); } return { l, seen }; };
  const longest = (pace: number) => Math.max(...run(pace, 6000, [], 2000).seen.map((l) => l.len));

  it('never stands still, and stretches as it goes', () => {
    const { seen } = run(0, 1200);
    for (let i = 2; i < seen.length; i++) { expect(seen[i].front).toBeGreaterThan(seen[i - 1].front); expect(seen[i].len).toBeGreaterThan(seen[i - 1].len); }
  });

  it('is short when the price is slow and long when it is fast', () => {
    const lens = [0, 0.25, 0.5, 1].map(longest);
    for (let i = 1; i < lens.length; i++) expect(lens[i]).toBeGreaterThan(lens[i - 1] * 1.3);
    expect(lens[3]).toBeGreaterThan(lens[0] * 4);
  });

  it('adapts on the way when the price speeds up or slows down', () => {
    const slow = run(0.1, 800), len = slow.l[0].len, fast = run(1, 200, slow.l), back = run(0, 300, fast.l);
    expect(fast.l[0].len).toBeGreaterThan(len * 2);
    expect(back.l[0].len).toBeLessThan(fast.l[0].len);
  });

  it('reads how fast the price moves right now, up or down', () => {
    const at = (step: number) => { const ticks: Ticks = []; for (let i = 0; i <= 8; i++) noteTick(ticks, i * 625, 100 * (1 + step) ** i); return paceNow(ticks, 5000); };
    expect(at(0)).toBe(0);
    expect(at(0.0004)).toBeGreaterThan(0.2);
    expect(at(0.002)).toBeGreaterThan(at(0.0004) + 0.2);
    expect(at(0.01)).toBe(1);
    expect(at(-0.002)).toBeCloseTo(at(0.002), 1);
    const ticks: Ticks = [];
    [100, 101, 102].forEach((p, i) => noteTick(ticks, i * 625, p));
    expect(paceNow(ticks, 9000)).toBe(0); // the price has stopped
    noteTick(ticks, 9100, 0.5);
    expect(paceNow(ticks, 9100)).toBe(0); // another coin, not a crash
  });

  it('always has a light on the way, and fades from the front to the end of the ribbon', () => {
    for (const pace of [0, 0.5, 1]) for (const l of run(pace, 8000).seen) expect(l).toBeTruthy();
    const at = [100, 80, 60, 40, 20].map((x) => litAt([{ front: 100, len: 80 }], x));
    expect(at[0]).toBe(1); expect(at[4]).toBe(0);
    expect(at).toEqual([...at].sort((a, b) => b - a));
    expect(litAt([{ front: 100, len: 80 }], 101)).toBe(0);
  });
});

describe('rarity trail', () => {
  const path: LightPath = { xs: [10, 30, 50, 70, 90], tops: [100, 80, 90, 60, 40], bodies: [[100, 9], [80, 9], [90, 9], [60, 9], [40, 9]], barW: 13, colors: Array(5).fill('#baff86') };

  it('uses the agreed colours and gets longer, brighter, denser and slower with each rarity', () => {
    expect(RARITIES.map((r) => TRAIL_LOOKS[r].color)).toEqual(['#A0A8B0', '#00FF88', '#00F0FF', '#BD45FF', '#FF9D35', '#FF247C']);
    for (const k of ['bars', 'stretch', 'light', 'sparks', 'ms', 'size', 'height'] as const) for (let i = 1; i < RARITIES.length; i++) expect(TRAIL_LOOKS[RARITIES[i]][k]).toBeGreaterThan(TRAIL_LOOKS[RARITIES[i - 1]][k]);
    expect(RARITIES.filter((r) => TRAIL_LOOKS[r].core === 1)).toEqual(['mythic']);
  });

  it('turns square corners only, and climbs a tall bar at the speed it runs along a flat one', () => {
    const track = trackOf(path);
    let last = pointAt(track, 0);
    for (let at = 1; at <= track.span; at++) {
      const now = pointAt(track, at), dx = Math.abs(now.x - last.x), dy = Math.abs(now.y - last.y);
      expect(dx + dy).toBeCloseTo(1, 5);
      last = now;
    }
    for (const q of track.pieces) expect(q.dx === 0 || q.dy === 0).toBe(true);
    expect(last).toMatchObject({ y: 40, bar: 4 });
  });

  it('is moving for as long as it lasts and has left by the end', () => {
    for (const r of RARITIES) {
      const look = TRAIL_LOOKS[r];
      expect(lightsOf(look, look.ms, 400)).toEqual([]);
      for (let t = 40; t < look.ms * 0.9; t += 40) expect(lightsOf(look, t, 400)).not.toEqual(lightsOf(look, t - 40, 400));
    }
  });

  it('draws valid colours and keeps its sparks close to the bars', () => {
    const boxes: number[][] = [], colors: string[] = [], noop = () => {};
    const gradient = () => ({ addColorStop: (s: number, c: string) => { expect(s >= 0 && s <= 1).toBe(true); colors.push(c); } });
    const ctx = new Proxy({ createLinearGradient: gradient, fillRect: (...b: number[]) => boxes.push(b) } as Record<string, unknown>, { get: (o, k) => o[k as string] ?? noop, set: () => true }) as unknown as CanvasRenderingContext2D;
    const g = globalThis as { document?: unknown }, had = g.document;
    g.document = { createElement: () => ({ getContext: () => ctx }) };
    try {
      for (const r of RARITIES) for (let t = 0; t < TRAIL_LOOKS[r].ms; t += 40) expect(drawRarityTrail(ctx, path, TRAIL_LOOKS[r], t)).toBe(true);
      expect(drawRarityTrail(ctx, path, TRAIL_LOOKS.mythic, TRAIL_LOOKS.mythic.ms)).toBe(false);
    } finally { g.document = had; }
    expect(colors.filter((c) => !/^#[0-9a-f]{8}$/i.test(c))).toEqual([]);
    for (const [, y] of boxes.filter((b) => b[2] < 9)) if (y !== 0) expect(y).toBeGreaterThan(40 - SPARK_REACH - 12);
  });
});

import { describe, expect, it } from 'vitest';
import { LocalMatch, FORMATS } from '../src/core/match/match';
import { matchConfigFor, MAX_PRESET_MARKET_SECONDS, presetMarketSeconds } from '../src/core/config';

function play(m: LocalMatch) {
  m.skipPrep();
  let guard = 0, bought = false;
  while (m.phase !== 'settled' && guard++ < 20_000) {
    m.update(500);
    if (!bought && m.phase === 'live') bought = m.submitOrder({ clientOrderId: 'b1', symbol: 'BTC', side: 'buy', type: 'market', quantity: 0.02 }).ok;
  }
  return m.settle();
}

describe('Blitz mode (0.3.6)', () => {
  it('runs the market much faster than Standard: 5:00 for 4 market hours at 48x', () => {
    const std = matchConfigFor('standard');
    const blitz = matchConfigFor('blitz');
    expect(blitz.matchSeconds).toBe(300);
    expect(blitz.acceleration).toBe(std.acceleration * 6);
    expect(blitz.market.sessionSeconds).toBe(4 * 3600);
    expect(presetMarketSeconds('blitz')).toBe(2 * presetMarketSeconds('standard'));
    expect(MAX_PRESET_MARKET_SECONDS).toBe(4 * 3600);
    expect(blitz.market.intradayVolBoost).toBeGreaterThan(std.market.intradayVolBoost);
    expect(blitz.market.expectedEvents).toBeGreaterThan(std.market.expectedEvents);
    // Same accounting, fees and capital as Standard.
    expect(blitz.execution).toEqual(std.execution);
    expect(blitz.startingCapital).toBe(std.startingCapital);
  });
  it('plays a full Blitz match with intact accounting', () => {
    const m = new LocalMatch({ seed: 'blitz-1', format: 'solo', config: matchConfigFor('blitz'), playerName: 'P' });
    const r = play(m);
    expect(r.competitors).toHaveLength(8);
    for (const c of m.competitors) expect(c.account.checkInvariants()).toEqual([]);
    expect(r.settledTick).toBeGreaterThanOrEqual(Math.round((4 * 3600) / m.market.config.tickSeconds) - 2);
  });
});

describe('2v2 format (0.3.6)', () => {
  it('is two teams of two with a team result', () => {
    expect(FORMATS.twos).toMatchObject({ teams: 2, teamSize: 2, label: '2v2' });
    const m = new LocalMatch({ seed: 'twos-1', format: 'twos', config: matchConfigFor('quick'), playerName: 'P', partyNames: ['Mate'] });
    expect(m.competitors).toHaveLength(4);
    expect(m.competitors.filter((c) => c.teamId === m.player.teamId)).toHaveLength(2);
    const r = play(m);
    expect(r.teams).toHaveLength(2);
    expect(r.player.teamPlacement).not.toBeNull();
    expect(r.player.lp.modifiers.some((x) => x.key === 'team')).toBe(true);
  });
});

import { customMatchConfig, DEFAULT_CUSTOM_RULES } from '../src/core/config';
import { universeFor, buildUniverse, MULTI_ASSET_SPECS } from '../src/core/market/assets';
import { SimulatedMarketSession } from '../src/core/market/session';
import { DEFAULT_EXECUTION, DEFAULT_MARKET } from '../src/core/config';

describe('Custom lobbies (0.3.6)', () => {
  it('turns rules into a match config within limits', () => {
    const c = customMatchConfig({ ...DEFAULT_CUSTOM_RULES, startingCapital: 50_000, minutes: 4, marketHours: 3, news: 'off', volatility: 'wild' });
    expect(c.startingCapital).toBe(50_000);
    expect(c.matchSeconds).toBe(240);
    expect(c.market.sessionSeconds).toBe(3 * 3600);
    expect(c.acceleration).toBeCloseTo(45);
    expect(c.market.expectedEvents).toBe(0);
    expect(c.allowLeverage).toBe(false);
    const clamped = customMatchConfig({ ...DEFAULT_CUSTOM_RULES, startingCapital: 1e12, minutes: 999 });
    expect(clamped.startingCapital).toBe(1_000_000);
    expect(clamped.matchSeconds).toBe(30 * 60);
  });
  it('plays a custom match with a custom capital and coin set, unranked', () => {
    const cfg = customMatchConfig({ ...DEFAULT_CUSTOM_RULES, startingCapital: 2_000, minutes: 2, marketHours: 1, prepSeconds: 0 });
    const m = new LocalMatch({ seed: 'custom-1', format: 'twos', mode: 'custom', config: cfg, playerName: 'P', universe: universeFor({ coinSet: 'majors' }) });
    expect(m.market.assets.every((a) => a.sector === 'Major' || a.tier === 1)).toBe(true);
    expect(m.player.account.startingCapital).toBe(2_000);
    const r = play(m);
    expect(r.mode).toBe('custom');
    for (const c of m.competitors) expect(c.account.checkInvariants()).toEqual([]);
  });
});

describe('Stocks, forex and gold (0.3.6)', () => {
  it('adds non-crypto assets that move less than crypto and never get crypto headlines', () => {
    const u = universeFor({ multiAsset: true });
    expect(u.some((a) => a.symbol === 'XAU')).toBe(true);
    expect(u.some((a) => a.symbol === 'EURUSD')).toBe(true);
    expect(u.some((a) => a.symbol === 'AAPL')).toBe(true);
    const s = new SimulatedMarketSession('multi-1', u, { ...DEFAULT_MARKET, expectedEvents: 30 }, DEFAULT_EXECUTION);
    while (!s.isFinished) s.advance();
    const move = (sym: string) => { const p = s.recentPrices(sym, 1440); return Math.abs(Math.log(p[p.length - 1] / p[0])); };
    const fx = ['EURUSD', 'GBPUSD', 'USDJPY'].map(move).reduce((a, b) => a + b) / 3;
    const crypto = ['SOL', 'AVAX', 'DOT'].map(move).reduce((a, b) => a + b) / 3;
    expect(fx).toBeLessThan(crypto);
    const nonCrypto = new Set(MULTI_ASSET_SPECS.map((a) => a.symbol));
    for (const h of s.headlines()) for (const sym of h.symbols) expect(nonCrypto.has(sym)).toBe(false);
  });
  it('crypto-only sessions are unchanged by the multi-asset code (same prices as a plain universe)', () => {
    const a = new SimulatedMarketSession('same', buildUniverse(), DEFAULT_MARKET, DEFAULT_EXECUTION);
    const b = new SimulatedMarketSession('same', universeFor(), DEFAULT_MARKET, DEFAULT_EXECUTION);
    for (let i = 0; i < 200; i++) { a.advance(); b.advance(); }
    expect(a.fingerprint()).toBe(b.fingerprint());
  });
});

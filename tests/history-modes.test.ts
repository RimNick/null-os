import { describe, expect, it } from 'vitest';
import { HistoricalMarketSession } from '../src/core/market/historical';
import { customHistoricalMatchConfig, customMatchConfig, DEFAULT_CUSTOM_RULES, DEFAULT_HISTORICAL_DATA, HISTORICAL_FEES, type MatchConfig } from '../src/core/config';
import { LocalMatch } from '../src/core/match/match';
import { DEFAULT_SETTINGS } from '../src/client/state/settings';
import { fixtureTape } from './fixtures/binance';

const factory = (tape = fixtureTape({ seconds: 1800 + 3600 })) =>
  (c: MatchConfig) => new HistoricalMarketSession(tape, c.market, c.execution, c.matchSeconds * c.acceleration);

describe('real history in custom lobbies and Personal Trading (0.3.19)', () => {
  it('custom real-history config keeps your cash, length and speed, with no news and historical fees', () => {
    const rules = { ...DEFAULT_CUSTOM_RULES, startingCapital: 50_000, minutes: 6, marketHours: 1, news: 'busy' as const, volatility: 'wild' as const };
    const sim = customMatchConfig(rules);
    const real = customHistoricalMatchConfig(rules);
    expect(real.startingCapital).toBe(50_000);
    expect(real.matchSeconds).toBe(sim.matchSeconds);
    expect(real.acceleration).toBe(sim.acceleration);
    expect(real.matchSeconds * real.acceleration).toBe(3600);
    expect(real.prepSeconds).toBe(sim.prepSeconds);
    expect(real.market.tickSeconds).toBe(DEFAULT_HISTORICAL_DATA.tickSeconds);
    expect(real.market.expectedEvents).toBe(0);
    expect(real.market.majorEvents).toBe(0);
    expect(real.execution.takerFeeRate).toBe(HISTORICAL_FEES.takerFeeRate);
  });

  it('a custom lobby plays a historical pack to the end with opponents, labelled historical and unranked', () => {
    const config = customHistoricalMatchConfig({ ...DEFAULT_CUSTOM_RULES, minutes: 4, marketHours: 1, prepSeconds: 0 });
    const m = new LocalMatch({ seed: 'custom-hist', format: 'solo', mode: 'custom', config, playerName: 'T', partyNames: [], marketSource: { kind: 'historical', packId: 'fixture1' }, marketFactory: factory() });
    expect(m.market.kind).toBe('historical');
    m.skipPrep();
    expect(m.submitOrder({ clientOrderId: 'b1', symbol: 'ETH', side: 'buy', type: 'market', quantity: 1 }).ok).toBe(true);
    while (m.phase !== 'settled') m.update(1000);
    const r = m.result!;
    expect(r.mode).toBe('custom');
    expect(r.provenance.kind).toBe('historical');
    expect(r.simulated).toBe(false);
    expect(r.paperTrading).toBe(true);
    expect(r.events).toEqual([]);
    expect(m.competitors.length).toBeGreaterThan(1);
    for (const c of m.competitors) expect(c.account.checkInvariants()).toEqual([]);
  });

  it('refuses a pack shorter than the chosen market time (the app then falls back to the practice market)', () => {
    const config = customHistoricalMatchConfig({ ...DEFAULT_CUSTOM_RULES, minutes: 10, marketHours: 2 });
    expect(() => new LocalMatch({ seed: 'too-long', format: 'solo', mode: 'custom', config, playerName: 'T', marketSource: { kind: 'historical', packId: 'fixture1' }, marketFactory: factory() })).toThrow(/needs/);
  });

  it('custom lobbies default to real history (no market saved means real history when a pack is ready)', () => {
    expect(DEFAULT_SETTINGS.customRules?.market).toBeUndefined();
  });
});

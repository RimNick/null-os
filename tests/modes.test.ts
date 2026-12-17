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

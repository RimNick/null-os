import { describe, expect, it } from 'vitest';
import { LocalMatch } from '../src/core/match/match';
import { matchConfigFor } from '../src/core/config';
import { applyMatchResult, DEFAULT_PROFILE, seasonBank, CURRENT_SEASON } from '../src/client/state/profile';

const quick = matchConfigFor('quick');

function play(m: LocalMatch, trade = true) {
  m.skipPrep();
  let guard = 0, bought = false;
  while (m.phase !== 'settled' && guard++ < 10_000) {
    m.update(250);
    if (trade && !bought && m.phase === 'live') {
      bought = m.submitOrder({ clientOrderId: 'b1', symbol: 'BTC', side: 'buy', type: 'market', quantity: 0.02 }).ok;
    }
  }
  return m.settle();
}

describe('Personal Trading mode (0.3.4)', () => {
  it('has only the player, settles cleanly and wins on profit', () => {
    const m = new LocalMatch({ seed: 'personal-1', format: 'solo', config: quick, playerName: 'Me', mode: 'personal' });
    expect(m.mode).toBe('personal');
    expect(m.competitors).toHaveLength(1);
    const r = play(m);
    expect(r.mode).toBe('personal');
    expect(r.competitors).toHaveLength(1);
    expect(r.player.placement).toBe(1);
    expect(r.victory).toBe(r.player.metrics.netReturn > 0);
    expect(m.competitors[0].account.checkInvariants()).toEqual([]);
  });

  it('ranked is the default mode', () => {
    const m = new LocalMatch({ seed: 'ranked-1', format: 'solo', config: quick, playerName: 'Me' });
    expect(m.mode).toBe('ranked');
    expect(m.competitors.length).toBeGreaterThan(1);
  });
});

describe('Seasonal Bank (0.3.4)', () => {
  it('adds each match profit (or loss) to the bank, in cents', () => {
    const r1 = play(new LocalMatch({ seed: 'bank-1', format: 'solo', config: quick, playerName: 'Me' }));
    const r2 = play(new LocalMatch({ seed: 'bank-2', format: 'solo', config: quick, playerName: 'Me' }));
    const p1 = applyMatchResult(DEFAULT_PROFILE, r1).profile;
    const p2 = applyMatchResult(p1, r2).profile;
    const profit = (r: typeof r1) => r.player.metrics.finalEquity - r.player.metrics.startingCapital;
    expect(seasonBank(p1)).toBeCloseTo(profit(r1), 2);
    expect(seasonBank(p2)).toBeCloseTo(profit(r1) + profit(r2), 1);
    expect(p2.season.id).toBe(CURRENT_SEASON.id);
    expect(p2.history[0].profit).toBeCloseTo(profit(r2), 2);
    expect(p2.history[0].season).toBe(CURRENT_SEASON.id);
  });

  it('treats a profile without a bank as zero', () => {
    const old = { ...DEFAULT_PROFILE, season: { matches: 3, wins: 1, lpNet: 10, bestReturn: 0.01 } } as typeof DEFAULT_PROFILE;
    expect(seasonBank(old)).toBe(0);
  });
});

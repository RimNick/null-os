import { describe, expect, it } from 'vitest';
import { settleClanWar, CLAN_WAR_RULES, type WarParticipant } from '../src/core/clans/war';

const P = (id: string, clan: 'a' | 'b', warProfit: number, bank: number, matches = 5): WarParticipant => ({ id, name: id, clan, matches, warProfit, bank });

describe('Clan War spoils (0.3.6)', () => {
  it('winners take a share of the losers\u2019 positive Seasonal Banks, split by contribution, and money is conserved', () => {
    const r = settleClanWar([P('a1', 'a', 800, 3000), P('a2', 'a', 200, -100), P('b1', 'b', 100, 4000), P('b2', 'b', -50, 1000), P('b3', 'b', 0, -500)]);
    expect(r.winner).toBe('a');
    expect(r.scoreA).toBe(1000);
    const by = new Map(r.transfers.map((t) => [t.id, t.delta]));
    expect(by.get('b1')).toBe(-400); // 10% of 4000
    expect(by.get('b2')).toBe(-100);
    expect(by.has('b3')).toBe(false); // negative bank gives nothing
    expect(r.pool).toBe(500);
    expect((by.get('a1') ?? 0) + (by.get('a2') ?? 0)).toBeCloseTo(500, 2);
    expect(by.get('a1')!).toBeGreaterThan(by.get('a2')!);
    expect(r.transfers.reduce((a, t) => a + t.delta, 0)).toBeCloseTo(0, 6);
  });
  it('caps each loser\u2019s contribution, ignores non-participants, and a draw moves nothing', () => {
    const r = settleClanWar([P('a1', 'a', 100, 0), P('b1', 'b', 50, 1_000_000), P('b2', 'b', 5000, 9999, 1)]);
    expect(r.winner).toBe('a'); // b2 played too few matches to count
    expect(r.transfers.find((t) => t.id === 'b1')!.delta).toBe(-CLAN_WAR_RULES.spoilsCap);
    expect(r.transfers.some((t) => t.id === 'b2')).toBe(false);
    expect(settleClanWar([P('a', 'a', 10, 100), P('b', 'b', 10, 100)]).winner).toBe('draw');
  });
});

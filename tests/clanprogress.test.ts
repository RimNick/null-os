import { describe, expect, it } from 'vitest';
import { bankMatches, clanLevel, medalFor, type ClanMatch } from '../src/core/clans/progress';

const m = (i: number, victory = false, lp = 0, profit = 10): ClanMatch => ({ at: new Date(Date.UTC(2026, 0, 1, i)).toISOString(), victory, lp, profit });
const since = m(0).at;

describe('clan progress', () => {
  it('counts XP per match, win and LP gained', () => {
    const t = bankMatches(undefined, since, [m(1, true, 20), m(2, false, -15)]);
    expect(t).toMatchObject({ xp: 100 + 100 + 100 + 100, matches: 2, wins: 1, profit: 20 });
  });
  it('never counts a match twice and never drops when old matches leave the history', () => {
    const all = Array.from({ length: 60 }, (_, i) => m(i + 1));
    let t = bankMatches(undefined, since, []);
    for (let n = 1; n <= 60; n++) { const kept = all.slice(Math.max(0, n - 25), n).reverse(); t = bankMatches(t, since, kept); expect(bankMatches(t, since, kept)).toBe(t); }
    expect(t.matches).toBe(60);
    expect(t.xp).toBe(6000);
  });
  it('ignores matches from before the clan existed', () => {
    expect(bankMatches(undefined, m(5).at, [m(1), m(6)]).matches).toBe(1);
  });
  it('levels every 1,000 XP and grades medals', () => {
    expect(clanLevel(2505)).toEqual({ level: 3, into: 505, need: 1000 });
    expect(medalFor(25, [5, 25, 100])).toEqual({ earned: 2, next: 100, progress: 0.25 });
    expect(medalFor(-40, [1000])).toEqual({ earned: 0, next: 1000, progress: 0 });
    expect(medalFor(5000, [1000])).toEqual({ earned: 1, next: null, progress: 1 });
  });
});

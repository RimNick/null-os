import { describe, expect, it } from 'vitest';
import { current, recordMatch, view, claim, weekKey, DAILY, WEEKLY, type MatchContext } from '../src/client/state/challenges';
import { DEFAULT_PROFILE } from '../src/client/state/profile';

const ctx = (o: Partial<MatchContext> = {}): MatchContext => ({ mode: 'ranked', victory: true, placement: 1, competitors: 8, netReturn: 0.05, profit: 500, maxDrawdown: 0.01, tiers: ['gold', 'emerald', 'silver'], pnls: [100, 50, 10], symbols: ['BTC', 'ETH', 'SOL'], blitz: true, ...o });

describe('challenges (0.3.7)', () => {
  it('picks the same 3 daily and 3 weekly for everyone on a day, new ones the next day', () => {
    const d = new Date(2026, 11, 18, 9);
    const a = current(null, d), b = current(null, new Date(2026, 11, 18, 22));
    expect(a.daily.ids).toEqual(b.daily.ids);
    expect(a.daily.ids).toHaveLength(3);
    expect(a.weekly.ids).toHaveLength(3);
    expect(new Set(a.daily.ids).size).toBe(3);
    expect(weekKey(new Date(2026, 11, 18))).toBe('2026-12-14'); // Friday -> Monday
    const days = new Set(Array.from({ length: 7 }, (_, i) => current(null, new Date(2026, 11, 14 + i)).daily.ids.join()));
    expect(days.size).toBeGreaterThan(1);
  });
  it('counts matches, completes once, and claim adds XP once', () => {
    const now = new Date(2026, 11, 18, 9);
    let s = current(null, now);
    // force a known set
    s = { ...s, daily: { ...s.daily, ids: ['d_play2', 'd_emerald', 'd_personal'] }, weekly: { ...s.weekly, ids: ['w_bank', 'w_gold', 'w_clean'] } };
    const r1 = recordMatch(s, ctx(), now);
    expect(r1.completed).toContain(DAILY.find((d) => d.id === 'd_emerald')!.text);
    const r2 = recordMatch(r1.state, ctx({ profit: 600 }), now);
    expect(r2.completed).toContain('Play 2 ranked matches');
    expect(r2.completed).toContain(WEEKLY.find((d) => d.id === 'w_bank')!.text);
    const r3 = recordMatch(r2.state, ctx(), now);
    expect(r3.completed).not.toContain('Play 2 ranked matches');
    const v = view(r3.state, null);
    expect(v.find((x) => x.id === 'd_personal')!.done).toBe(false);
    const c = claim(r3.state, DEFAULT_PROFILE, 'd_play2', null)!;
    expect(c.profile.season.xp).toBe((DEFAULT_PROFILE.season.xp ?? 0) + 100);
    expect(claim(c.state, c.profile, 'd_play2', null)).toBeNull();
    expect(claim(c.state, c.profile, 'd_personal', null)).toBeNull();
  });
  it('a new day resets daily progress but keeps the week', () => {
    const s = recordMatch(current(null, new Date(2026, 11, 18)), ctx(), new Date(2026, 11, 18)).state;
    const next = current(s, new Date(2026, 11, 19));
    expect(next.daily.progress).toEqual({});
    expect(next.weekly).toBe(s.weekly);
  });
});

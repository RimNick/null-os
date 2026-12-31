import { describe, expect, it } from 'vitest';
import { clanLog, pastWars, rivalOf, warAt, weekStart } from '../src/core/clans/hq';
import { bankMatches, type ClanMatch } from '../src/core/clans/progress';

const WEEK = 7 * 86_400_000;
const clan = { name: 'Night Shift', tag: 'NSC', seed: 'NSC-1', createdAt: '2026-11-30T10:00:00.000Z' }; // a Monday
const me = { name: 'Nick', bank: 1000 };
const now = Date.parse('2026-12-30T12:00:00.000Z'); // a Wednesday
const m = (at: string, profit = 100, victory = false, lp = 0): ClanMatch => ({ at: new Date(at).toISOString(), profit, victory, lp });

describe('clan headquarters', () => {
  it('starts every week on Monday, midnight UTC', () => {
    expect(new Date(weekStart(now)).toISOString()).toBe('2026-12-28T00:00:00.000Z');
    for (const t of ['2026-12-28T00:00:00.000Z', '2027-01-03T23:59:59.999Z']) expect(new Date(weekStart(Date.parse(t))).toISOString()).toBe('2026-12-28T00:00:00.000Z');
  });
  it('gives a week the same rival every time, never the clan itself', () => {
    const s = weekStart(now);
    expect(rivalOf(clan, s)).toEqual(rivalOf(clan, s));
    for (let i = 0; i < 60; i++) expect(rivalOf({ ...clan, name: 'Kevin & Associates', tag: 'KEV' }, s + i * WEEK).tag).not.toBe('KEV');
  });
  it('scores the running week from its own matches only', () => {
    const w = warAt(clan, me, [m('2026-12-30T09:00Z', 50), m('2026-12-29T09:00Z', 70), m('2026-12-28T00:00Z', 30), m('2026-12-27T23:59Z', 999)], weekStart(now), now);
    expect(w.matches).toBe(3); expect(w.need).toBe(0); expect(w.res.scoreA).toBe(150);
    expect(w.days.map((d) => d.matches)).toEqual([1, 1, 1, 0, 0, 0, 0]);
    expect(w.days.filter((d) => d.today).map((d) => d.label)).toEqual(['Wed']);
    expect(w.res.scoreB).toBeCloseTo(w.rival.pace * 2.5, 1);
  });
  it('lists finished weeks since founding, newest first, with the rival at its full week', () => {
    const past = pastWars(clan, me, [m('2026-12-22T09:00Z')], now);
    expect(past.map((w) => new Date(w.start).toISOString().slice(0, 10))).toEqual(['2026-12-21', '2026-12-14', '2026-12-07', '2026-11-30']);
    expect(past[0].matches).toBe(1); expect(past[0].msLeft).toBe(0);
    expect(past[0].res.scoreB).toBeCloseTo(past[0].rival.pace * 7, 1);
    expect(pastWars({ ...clan, createdAt: '2026-12-29T10:00:00.000Z' }, me, [], now)).toEqual([]);
  });
  it('leaves out weeks whose matches may have dropped off the history', () => {
    const full = Array.from({ length: 25 }, (_, i) => m(new Date(Date.parse('2026-12-16T00:00Z') + i * 3_600_000).toISOString()));
    expect(pastWars(clan, me, full, now).map((w) => new Date(w.start).toISOString().slice(0, 10))).toEqual(['2026-12-21']);
  });
  it('tells the story back from the totals: matches, levels and medals', () => {
    const h = Array.from({ length: 10 }, (_, i) => m(new Date(Date.parse(clan.createdAt) + (i + 1) * 3_600_000).toISOString(), 120)).reverse();
    const totals = bankMatches(undefined, clan.createdAt, h), log = clanLog(clan.createdAt, totals, h);
    expect(log.filter((e) => e.kind === 'match')).toHaveLength(10);
    expect(log.filter((e) => e.kind === 'level')).toEqual([{ kind: 'level', at: h[0].at, level: 2 }]);
    expect(log.filter((e) => e.kind === 'medal')).toEqual([{ kind: 'medal', at: h[0].at, medal: 'Regulars', tier: 'Bronze' }, { kind: 'medal', at: h[1].at, medal: 'Rainmakers', tier: 'Bronze' }]);
    expect(log[log.length - 1]).toEqual({ kind: 'founded', at: clan.createdAt });
  });
});

import { describe, expect, it } from 'vitest';
import { FORMATS, LocalMatch, type MatchFormat, type MatchMode } from '../src/core/match/match';
import { matchConfigFor } from '../src/core/config';
import { betterTrade } from '../src/core/scoring/bestTrade';
import { applyMatchResult, DEFAULT_PROFILE, type Profile } from '../src/client/state/profile';
import { freshStart, hasFaceOff, planFor, tierOf } from '../src/client/faceoff/plan';

const game = (format: MatchFormat, mode: MatchMode = 'ranked') => new LocalMatch({ seed: 'face', format, mode, twist: null, config: matchConfigFor('quick'), playerName: 'Nick' });
const nick: Profile = { ...DEFAULT_PROFILE, name: 'Nick', rank: { tier: 'Gold', division: 2, lp: 45 }, lifetime: { ...DEFAULT_PROFILE.lifetime, bestTrade: { symbol: 'PEPE', pnl: 2140, ret: 0.86 } } };
const trade = (symbol: string, netPnl: number) => ({ symbol, netPnl, netReturn: netPnl / 1000 });

describe('face-off', () => {
  it('puts everyone on it once, you first, for every format', () => {
    for (const format of Object.keys(FORMATS) as MatchFormat[]) {
      const m = game(format), p = planFor(m, nick), all = [...p.mine.players, ...p.rivals.flatMap((t) => t.players)];
      expect(new Set(all.map((x) => x.id)).size).toBe(m.competitors.length);
      expect(all).toHaveLength(m.competitors.length);
      expect(p.mine.players[0].isYou).toBe(true);
      expect(p.pack).toBe(FORMATS[format].teams > 2);
      expect(p.rivals.length).toBe(format === 'solo' ? 1 : FORMATS[format].teams - 1);
    }
  });
  it('shows your rank and best trade, and makes nothing up for simulated players', () => {
    const p = planFor(game('duel'), nick), [bot] = p.rivals[0].players;
    expect(p.mine.players[0]).toMatchObject({ line: 'Gold II · 45 LP · Lv 1', tier: 'Gold', best: { symbol: 'PEPE' } });
    expect(bot.line).toBe('Simulated player');
    expect([bot.tier, bot.bank, bot.best]).toEqual([undefined, undefined, undefined]);
    expect(p.note).toContain('Simulated market');
  });
  it('is only for matches with opponents, and only from the start of preparation', () => {
    expect(hasFaceOff(game('solo'))).toBe(true);
    expect(hasFaceOff(game('solo', 'personal'))).toBe(false);
    const m = new LocalMatch({ seed: 'x', format: 'solo', mode: 'ranked', config: matchConfigFor('standard'), playerName: 'Nick' });
    expect(freshStart(m)).toBe(true);
    m.update(20_000);
    expect(freshStart(m)).toBe(false);
  });
  it('reads the tier from a rank sent as text', () => {
    expect([tierOf('Gold II'), tierOf('NULL'), tierOf('<b>'), tierOf(undefined)]).toEqual(['Gold', 'NULL', undefined, undefined]);
  });
});

describe('best trade', () => {
  it('keeps the one that made the most, and never a loss', () => {
    const best = betterTrade(undefined, { player: { trades: [trade('ETH', -50), trade('SOL', 120), trade('BTC', 80)] } });
    expect(best).toEqual({ symbol: 'SOL', pnl: 120, ret: 0.12 });
    expect(betterTrade(best, { player: { trades: [trade('BTC', 80)] } })).toBe(best);
    expect(betterTrade(undefined, { player: { trades: [trade('ETH', -50)] } })).toBeUndefined();
  });
  it('does not count matches the Autopilot traded in, or that were left', () => {
    const player = { trades: [trade('SOL', 120)] };
    expect(betterTrade(undefined, { player, autopilot: ['scout'] })).toBeUndefined();
    expect(betterTrade(undefined, { player, forfeited: true })).toBeUndefined();
  });
  it('is saved with the profile after a match', () => {
    const m = game('solo');
    m.skipPrep();
    m.update(1e9);
    const r = m.settle();
    r.player.trades = [{ ...trade('SOL', 120), tier: 'gold' } as never];
    expect(applyMatchResult(DEFAULT_PROFILE, r).profile.lifetime.bestTrade?.symbol).toBe('SOL');
  });
});

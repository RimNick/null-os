import { describe, expect, it } from 'vitest';
import { FORMATS, LocalMatch, type MatchFormat } from '../src/core/match/match';
import { BOT_MATCH, matchConfigFor } from '../src/core/config';

const make = (seed: string, format: MatchFormat = 'solo') => new LocalMatch({ seed, format, mode: 'bots', config: { ...matchConfigFor('quick'), prepSeconds: BOT_MATCH.prepSeconds }, playerName: 'P', marketSource: { kind: 'synthetic' } });
const buy = { clientOrderId: 'b1', symbol: 'BTC', side: 'buy' as const, type: 'market' as const, quantity: 0.02 };

describe('Matches against bots only', () => {
  it('has every other seat filled from the start, in every format', () => {
    for (const f of Object.keys(FORMATS) as MatchFormat[]) {
      const m = make(`bots-${f}`, f);
      expect(m.competitors.length).toBe(FORMATS[f].teams * FORMATS[f].teamSize);
      expect(m.competitors.filter((c) => !c.isPlayer).every((c) => c.isBot)).toBe(true);
    }
  });
  it('plays to a full result that never carries LP, and allows the Autopilot', () => {
    const m = make('bots-play');
    expect(m.autopilotAllowed).toBe(true);
    m.skipPrep();
    expect(m.submitOrder(buy).ok).toBe(true);
    for (let i = 0; m.phase !== 'settled' && i < 2000; i++) m.update(500);
    const r = m.settle();
    expect(r.mode).toBe('bots');
    expect(r.competitors.length).toBe(8);
    expect(r.player.lp.total).toBe(0);
    for (const c of m.competitors) expect(c.account.checkInvariants()).toEqual([]);
  });
  it('is rebuilt exactly after an interruption', () => {
    const m = make('bots-replay');
    m.skipPrep();
    m.submitOrder(buy);
    m.update(20_000);
    const again = LocalMatch.replay(m.setup, m.actions, m.liveElapsedMs);
    expect(again.competitors.map((c) => c.account.equity())).toEqual(m.competitors.map((c) => c.account.equity()));
  });
});

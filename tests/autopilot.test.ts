import { describe, expect, it } from 'vitest';
import { LocalMatch, type MatchSetup } from '../src/core/match/match';
import { matchConfigFor } from '../src/core/config';
import { AUTOPILOT_ORDER } from '../src/core/match/autopilot';

const setup = (seed: string, mode: MatchSetup['mode']): MatchSetup => ({ seed, format: 'solo', mode, config: matchConfigFor('quick'), playerName: 'P' });
const play = (m: LocalMatch, untilMs = Infinity) => { let g = 0; while (m.phase !== 'settled' && m.liveElapsedMs < untilMs && g++ < 50000) m.update(1000); };

describe('Autopilot (0.3.16)', () => {
  it('is refused in ranked matches', () => {
    const m = new LocalMatch(setup('ap-ranked', 'ranked'));
    expect(m.autopilotAllowed).toBe(false);
    expect(m.setAutopilot('aggressive')).toBe(false);
    expect(m.autopilot).toBeNull();
    expect(m.actions).toEqual([]);
  });

  for (const key of AUTOPILOT_ORDER) {
    it(`${key} trades for the player in Personal Trading and explains itself`, () => {
      const m = new LocalMatch(setup(`ap-${key}`, 'personal'));
      expect(m.setAutopilot(key)).toBe(true);
      m.skipPrep();
      play(m);
      const r = m.settle();
      expect(m.player.account.fills.length).toBeGreaterThan(0);
      expect(m.player.account.checkInvariants()).toEqual([]);
      expect(m.thoughts.length).toBeGreaterThan(3);
      expect(m.thoughts.some((t) => t.kind === 'buy')).toBe(true);
      for (let i = 1; i < m.thoughts.length; i++) expect(m.thoughts[i].text).not.toBe(m.thoughts[i - 1].text);
      expect(r.autopilot).toEqual([m.autopilot!.model.label]);
    }, 60000);
  }

  it('works in custom lobbies alongside the opponents', () => {
    const m = new LocalMatch(setup('ap-custom', 'custom'));
    m.skipPrep();
    expect(m.setAutopilot('balanced')).toBe(true);
    play(m);
    for (const c of m.competitors) expect(c.account.checkInvariants()).toEqual([]);
    expect(m.settle().autopilot).toEqual(['Balanced']);
  }, 60000);

  it('is deterministic and rebuilt exactly by crash recovery, including switches', () => {
    const live = new LocalMatch(setup('ap-replay', 'personal'));
    live.skipPrep();
    live.setAutopilot('aggressive');
    play(live, 30_000);
    live.setAutopilot('conservative');
    play(live, 60_000);
    live.setAutopilot(null);
    play(live, 75_000);
    const snapshot = { actions: [...live.actions], elapsed: live.liveElapsedMs };
    const rebuilt = LocalMatch.replay(setup('ap-replay', 'personal'), snapshot.actions, snapshot.elapsed);
    expect(rebuilt.player.account.equity()).toBeCloseTo(live.player.account.equity(), 8);
    expect(rebuilt.player.account.fills.length).toBe(live.player.account.fills.length);
    expect(rebuilt.autopilot).toBeNull();
    play(live); play(rebuilt);
    expect(rebuilt.settle().player.metrics.finalEquity).toBeCloseTo(live.settle().player.metrics.finalEquity, 8);
    expect(live.result!.autopilot).toEqual(['Aggressive', 'Conservative']);
  }, 60000);

  it('leaves no result tag when it was never used', () => {
    const m = new LocalMatch(setup('ap-none', 'personal'));
    m.skipPrep(); play(m);
    expect(m.settle().autopilot).toBeUndefined();
  }, 60000);
});

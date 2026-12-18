import { describe, expect, it } from 'vitest';
import { LocalMatch, type MatchSetup } from '../src/core/match/match';
import { matchConfigFor } from '../src/core/config';
import { AUTOPILOT_ORDER, sanitizeSpec } from '../src/core/match/autopilot';
import { STRATEGY_TEMPLATES, type StrategySpec } from '../src/core/workshop/strategy';
import { Room } from '../server/room';
import type { ServerMsg } from '../src/core/net/protocol';

const setup = (seed: string, mode: MatchSetup['mode']): MatchSetup => ({ seed, format: 'solo', mode, config: matchConfigFor('quick'), playerName: 'P' });
const play = (m: LocalMatch, untilMs = Infinity) => { let g = 0; while (m.phase !== 'settled' && m.liveElapsedMs < untilMs && g++ < 50000) m.update(1000); };

describe('Autopilot (0.3.16)', () => {
  it('is refused in boss battles', () => {
    const m = new LocalMatch(setup('ap-boss', 'boss'));
    expect(m.setAutopilot('balanced')).toBe(false);
  });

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

  it('Casual: same opponents as ranked, Autopilot allowed, profit counts but LP is always 0 (0.3.18)', () => {
    const ranked = new LocalMatch(setup('casual-1', 'ranked'));
    const casual = new LocalMatch(setup('casual-1', 'casual'));
    expect(casual.competitors.length).toBe(ranked.competitors.length);
    expect(casual.setAutopilot('aggressive')).toBe(true);
    casual.skipPrep(); play(casual);
    const r = casual.settle();
    expect(r.mode).toBe('casual');
    expect(r.player.lp).toEqual({ modifiers: [], total: 0, clamped: false });
    expect(r.player.metrics.finalEquity).not.toBe(10_000);
    expect(r.autopilot).toEqual(['Aggressive']);
  }, 60000);

  it('runs a Workshop strategy as the Autopilot, explains it, and replays it exactly (0.3.18)', () => {
    const spec: StrategySpec = { ...STRATEGY_TEMPLATES[0].spec, id: 'mine1', name: 'My momentum', universe: { kind: 'top', count: 15 }, entry: { kind: 'momentum', minutes: 5, pct: 0.4 } };
    const live = new LocalMatch(setup('ws-auto', 'casual'));
    live.skipPrep();
    expect(live.setAutopilot(spec)).toBe(true);
    expect(live.autopilot!.model.key).toBe('custom:mine1');
    play(live, 40_000);
    const rebuilt = LocalMatch.replay(setup('ws-auto', 'casual'), [...live.actions], live.liveElapsedMs);
    expect(rebuilt.player.account.fills.length).toBe(live.player.account.fills.length);
    play(live);
    const r = live.settle();
    expect(live.player.account.fills.length).toBeGreaterThan(0);
    expect(live.player.account.checkInvariants()).toEqual([]);
    expect(live.thoughts.some((t) => t.text.startsWith('My momentum:'))).toBe(true);
    expect(r.autopilot).toEqual(['My momentum']);
  }, 60000);

  it('checks Workshop strategies from untrusted clients', () => {
    const ok = sanitizeSpec({ ...STRATEGY_TEMPLATES[1].spec, id: 'x<y>', name: 'Dip\u0007 bot', size: 7, maxPositions: 99 });
    expect(ok).not.toBeNull();
    expect(ok!.id).toBe('xy');
    expect(ok!.name).toBe('Dip bot');
    expect(ok!.size).toBe(1);
    expect(ok!.maxPositions).toBe(10);
    expect(sanitizeSpec(null)).toBeNull();
    expect(sanitizeSpec({ id: 'a', name: 'b' })).toBeNull();
    expect(sanitizeSpec({ ...STRATEGY_TEMPLATES[3].spec, id: 'a', entry: { kind: 'trend', fast: 50, slow: 10 } })).toBeNull();
    expect(sanitizeSpec({ ...STRATEGY_TEMPLATES[0].spec, id: 'a', entry: { kind: 'hack' } })).toBeNull();
  });

  it('online server: Casual rooms run each player\'s Autopilot and stream its thinking; ranked rooms refuse (0.3.18)', () => {
    const humans = [{ playerId: 'a', name: 'A', seasonBank: 0 }, { playerId: 'b', name: 'B', seasonBank: 0 }];
    const ranked = new Room({ id: 'r', format: 'solo', preset: 'quick', humans, seed: 'room-ap', loopMs: 50, onSettled: () => {} });
    expect(ranked.autopilot('a', 'balanced')).toMatch(/only available in Casual/);
    let settled: Array<{ playerId: string; result: import('../src/core/match/match').MatchResult }> = [];
    const room = new Room({ id: 'c', format: 'solo', preset: 'quick', mode: 'casual', humans, seed: 'room-ap', loopMs: 50, onSettled: (_r, res) => { settled = res; } });
    const msgs = new Map<string, ServerMsg[]>([['a', []], ['b', []]]);
    for (const [p, list] of msgs) room.attach(p, (m) => list.push(m));
    const start = msgs.get('a')!.find((m) => m.t === 'matchStart') as Extract<ServerMsg, { t: 'matchStart' }>;
    expect(start.mode).toBe('casual');
    expect(room.autopilot('a', 'aggressive')).toBeNull();
    expect(room.autopilot('b', { nonsense: true })).toMatch(/not valid/);
    expect(room.autopilot('zz', 'aggressive')).toMatch(/not in this match/);
    room.ready('a'); room.ready('b');
    for (let i = 0; i < 400 && !room.finished; i++) room.loop(1000);
    expect(room.finished).toBe(true);
    const pilotMsgs = msgs.get('a')!.filter((m) => m.t === 'autopilot') as Array<Extract<ServerMsg, { t: 'autopilot' }>>;
    expect(pilotMsgs[0].model?.label).toBe('Aggressive');
    expect(pilotMsgs.flatMap((m) => m.thoughts).length).toBeGreaterThan(3);
    expect(msgs.get('b')!.some((m) => m.t === 'autopilot' && m.model)).toBe(false);
    const ra = settled.find((x) => x.playerId === 'a')!.result, rb = settled.find((x) => x.playerId === 'b')!.result;
    expect(ra.mode).toBe('casual');
    expect(ra.player.lp.total).toBe(0);
    expect(ra.autopilot).toEqual(['Aggressive']);
    expect(rb.autopilot).toBeUndefined();
  }, 60000);
});

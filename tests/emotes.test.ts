import { describe, expect, it } from 'vitest';
import { matchConfigFor, withModeRules } from '../src/core/config';
import { decodeAvatar } from '../src/core/avatar/avatar';
import { EMOTE_RULES, emoteById, emoteFace, EmoteLimiter, EMOTES, type EmoteId } from '../src/core/match/emotes';
import { avatarOr } from '../src/core/avatar/looks';
import { LocalMatch } from '../src/core/match/match';
import type { ServerMsg } from '../src/core/net/protocol';
import { Room } from '../server/room';
import { RIVAL_RULES, RivalryTracker, type Call, type Entrant } from '../src/client/match/rivals';

const LOOK = avatarOr(null, 'Wire Tapper');
const local = (seed: string, mode: 'bots' | 'personal' = 'bots') => new LocalMatch({ seed, format: 'solo', mode, config: withModeRules(matchConfigFor('quick'), mode), playerName: 'Me' });
const finish = (m: LocalMatch) => { while (m.phase !== 'settled') m.update(250); return m.result!; };

describe('emotes', () => {
  it('change only the expression, and every expression exists', () => {
    for (const e of EMOTES) {
      const before = decodeAvatar(LOOK)!, after = decodeAvatar(emoteFace(LOOK, e.id))!;
      expect(after).toEqual({ ...before, ...e.face });
    }
    expect(emoteById('nope')).toBeNull();
    expect(emoteById({})).toBeNull();
  });

  it('are limited: a short rest between two, and a longer one after a burst', () => {
    const l = new EmoteLimiter(), { gapMs, burst, windowMs } = EMOTE_RULES;
    expect(l.take(0)).toBe(true);
    expect(l.take(gapMs - 1)).toBe(false);
    for (let i = 1; i < burst; i++) expect(l.take(i * gapMs)).toBe(true);
    expect(l.take(burst * gapMs)).toBe(false);
    expect(l.waitMs(burst * gapMs)).toBe(windowMs - burst * gapMs);
    expect(l.take(windowMs)).toBe(true);
  });

  it('never change a match: same result with and without them, and bots do use them', () => {
    const quiet = finish(local('emote-same'));
    const m = local('emote-same');
    const seen: string[] = [];
    m.onEmote = (id) => seen.push(id);
    m.skipPrep();
    expect(m.emote('laugh')).toBe(true);
    expect(m.emote('laugh')).toBe(false);
    const loud = finish(m);
    expect(loud.competitors.map((c) => [c.id, c.metrics.finalEquity])).toEqual(quiet.competitors.map((c) => [c.id, c.metrics.finalEquity]));
    expect(seen[0]).toBe('player');
    expect(seen.filter((id) => id !== 'player').length).toBeGreaterThan(1);
    expect(m.actions).toEqual([]);
    expect(m.emote('cry')).toBe(false);
  }, 60000);

  it('do not exist when you play alone, and stop when you leave', () => {
    expect(local('emote-alone', 'personal').emote('laugh')).toBe(false);
    const m = local('emote-leave');
    let n = 0;
    m.onEmote = () => n++;
    m.skipPrep();
    m.forfeit();
    expect(n).toBe(0);
  }, 60000);

  it('online: reach everyone, and the server drops spam and rubbish', () => {
    let on = true;
    const room = new Room({ id: 'r1', format: 'duel', preset: 'quick', seed: 's', loopMs: 50, mode: 'casual', emotesOn: () => on, onSettled: () => {}, humans: [{ playerId: 'a', name: 'Ann', seasonBank: 0 }, { playerId: 'b', name: 'Bo', seasonBank: 0 }] });
    const got: ServerMsg[] = [];
    room.attach('a', () => {});
    room.attach('b', (m) => got.push(m));
    expect(got.find((m) => m.t === 'matchStart')).toMatchObject({ emotes: true });
    expect(room.emote('a', 'cheer')).toBe(true);
    expect(room.emote('a', 'cheer')).toBe(false);
    expect(room.emote('b', 'hack')).toBe(false);
    expect(room.emote('nobody', 'cheer')).toBe(false);
    expect(got.filter((m) => m.t === 'emote')).toEqual([{ t: 'emote', seatId: room.byPlayer.get('a')!.seatId, emote: 'cheer' as EmoteId }]);
    on = false;
    expect(room.emote('b', 'cheer')).toBe(false);
    room.stop();
  });
});

describe('live rivalry', () => {
  const row = (id: string, equity: number): Entrant => ({ id, name: id, equity, mine: id === 'me' });
  /** Plays a list of [time, standings] and returns the call-outs. */
  const run = (steps: [number, Record<string, number>, boolean?][]) => {
    const t = new RivalryTracker(10_000), calls: Call[] = [];
    let now = 0;
    for (const [until, money, busy] of steps) {
      const rows = Object.entries(money).map(([id, e]) => row(id, e)).sort((a, b) => b.equity - a.equity);
      for (; now < until; now += 250) { const { call } = t.step(now, rows, busy); if (call) calls.push(call); }
    }
    return calls;
  };

  it('names who passed you, and who you passed', () => {
    const calls = run([[2000, { Alex: 10_100, me: 10_300, Sam: 9000 }], [15_000, { Alex: 10_500, me: 10_300, Sam: 9000 }], [40_000, { Alex: 10_100, me: 10_300, Sam: 9000 }]]);
    expect(calls.map((c) => [c.kind, c.title])).toEqual([['lostLead', 'Alex took first from you'], ['tookLead', 'You took first from Alex']]);
    expect(calls[0].sub).toBe('$200 to take it back');
    expect(calls[1].sub).toBe('1\u20131, all square');
  });

  it('says when first place is close, once', () => {
    const calls = run([[2000, { Alex: 10_500, me: 10_000 }], [60_000, { Alex: 10_040, me: 10_000 }]]);
    expect(calls.map((c) => c.title)).toEqual(['$40 off first']);
  });

  it('stays quiet for a flicker, and drops a call-out that waited too long', () => {
    expect(run([[2000, { Alex: 10_100, me: 10_300 }], [2750, { Alex: 10_400, me: 10_300 }], [12_000, { Alex: 10_100, me: 10_300 }]])).toEqual([]);
    expect(run([[2000, { Alex: 10_100, me: 10_300 }], [2000 + RIVAL_RULES.settleMs + RIVAL_RULES.staleMs + 1000, { Alex: 10_500, me: 10_300 }, true], [20_000, { Alex: 10_500, me: 10_300 }]])).toEqual([]);
  });

  it('waits for a quiet moment', () => {
    const calls = run([[2000, { Alex: 10_100, me: 10_300 }], [5000, { Alex: 10_500, me: 10_300 }, true], [8000, { Alex: 10_500, me: 10_300 }]]);
    expect(calls).toHaveLength(1);
  });
});

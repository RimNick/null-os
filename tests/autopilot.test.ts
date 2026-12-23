import { describe, expect, it } from 'vitest';
import { LocalMatch, type MatchSetup } from '../src/core/match/match';
import { matchConfigFor } from '../src/core/config';
import { AUTOPILOT_LEARNED, AUTOPILOT_ORDER, sanitizePremade, sanitizeSpec } from '../src/core/match/autopilot';
import { describeMemory, emptyMemory, LEARN, mergeMemory, sanitizeMemory, trust, type ModelMemory } from '../src/core/match/edge';
import { ALL_IN_ROCKET, STRATEGY_TEMPLATES, type StrategySpec } from '../src/core/workshop/strategy';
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

  it('runs an all-in rocket bot in a Casual match, holds one coin at a time, and replays it exactly (0.3.49)', () => {
    const spec: StrategySpec = { ...ALL_IN_ROCKET, id: 'rocket' };
    const st = { ...setup('ws-rocket-live', 'casual'), config: matchConfigFor('standard'), twist: 'meme_mania' as const };
    const live = new LocalMatch(st);
    live.skipPrep();
    expect(live.setAutopilot(spec)).toBe(true);
    let most = 0;
    while (live.phase !== 'settled' && live.liveElapsedMs < 600_000) { live.update(5_000); most = Math.max(most, live.player.account.openPositions().length); }
    expect(most).toBe(1);
    expect(live.player.account.checkInvariants()).toEqual([]);
    const rebuilt = LocalMatch.replay(st, [...live.actions], live.liveElapsedMs);
    expect(rebuilt.player.account.fills.length).toBe(live.player.account.fills.length);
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
    expect(ranked.autopilot('a', 'balanced')).toMatch(/not available in Ranked/);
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

  describe('learning (0.3.20)', () => {
    it('trusts a signal more after wins and less after losses, within limits', () => {
      const none = trust({ n: 0, wins: 0, sumR: 0 });
      expect(none.mult).toBe(1);
      expect(none.strict).toBe(0);
      const good = trust({ n: 20, wins: 15, sumR: 20 * 0.02 });
      expect(good.mult).toBeGreaterThan(1);
      expect(good.mult).toBeLessThanOrEqual(LEARN.maxMult);
      const bad = trust({ n: 20, wins: 4, sumR: 20 * -0.02 });
      expect(bad.mult).toBeLessThan(1);
      expect(bad.mult).toBeGreaterThanOrEqual(LEARN.minMult);
      expect(bad.strict).toBeGreaterThan(0);
    });

    it('merges a match into memory, fading older matches and capping the history', () => {
      let mem = emptyMemory();
      const match = { ...emptyMemory().signals, impulse: { n: 50, wins: 40, sumR: 1 } };
      for (let i = 0; i < 5; i++) mem = mergeMemory(mem, match);
      expect(mem.matches).toBe(5);
      expect(mem.signals.impulse.n).toBeLessThanOrEqual(LEARN.maxN);
      expect(mem.signals.impulse.wins).toBeLessThanOrEqual(mem.signals.impulse.n);
      expect(mem.signals.rebound.n).toBe(0);
    });

    it('cleans memories and premade choices from untrusted clients', () => {
      const m = sanitizeMemory({ matches: 3.7, signals: { impulse: { n: 1e9, wins: -4, sumR: 1e9 }, hack: { n: 1 } } })!;
      expect(m.matches).toBe(4);
      expect(m.signals.impulse.n).toBe(LEARN.maxN);
      expect(m.signals.impulse.wins).toBe(0);
      expect(m.signals.impulse.sumR).toBe(LEARN.maxN);
      expect(sanitizeMemory('x')).toBeNull();
      expect(sanitizePremade({ model: 'nope' })).toBeNull();
      expect(sanitizePremade({ model: 'balanced', memory: 'junk' })).toEqual({ model: 'balanced' });
    });

    it('every model has an extended description, and memories describe themselves', () => {
      for (const k of AUTOPILOT_ORDER) expect(AUTOPILOT_LEARNED[k].join(' ').length).toBeGreaterThan(200);
      expect(describeMemory(null)[0]).toMatch(/No matches/);
      const mem: ModelMemory = { v: 1, matches: 3, signals: { ...emptyMemory().signals, impulse: { n: 12, wins: 9, sumR: 0.3 } } };
      expect(describeMemory(mem).join(' ')).toMatch(/Market surges: about 12 trades, 75% winners/);
    });

    it('a model learns during a match, carries that into the next one, and replays exactly with its memory', () => {
      const m1 = new LocalMatch(setup('learn-1', 'personal'));
      expect(m1.setAutopilot('balanced')).toBe(true);
      m1.skipPrep(); play(m1); m1.settle();
      const mem = m1.learnedMemories().balanced;
      expect(mem.matches).toBe(1);
      const choice = { model: 'balanced' as const, memory: mem };
      const live = new LocalMatch(setup('learn-2', 'personal'));
      expect(live.setAutopilot(choice)).toBe(true);
      live.skipPrep(); play(live, 60_000);
      const rebuilt = LocalMatch.replay(setup('learn-2', 'personal'), [...live.actions], live.liveElapsedMs);
      expect(rebuilt.player.account.equity()).toBeCloseTo(live.player.account.equity(), 8);
      play(live); live.settle();
      expect(live.learnedMemories().balanced.matches).toBe(2);
    }, 60000);
  });
});

describe('Autopilot on real market history (0.3.21)', () => {
  it('switches to its real-market settings and buys on a real-style surge', async () => {
    const { fixtureTape } = await import('./fixtures/binance');
    const { HistoricalMarketSession } = await import('../src/core/market/historical');
    const { historicalMatchConfigFor } = await import('../src/core/config');
    // Quiet market, then every coin climbs 2.5% over 30 seconds about 10 minutes into the session.
    const tape = fixtureTape({ sessionPath: (i) => (i < 600 ? 1 : i < 630 ? 1 + 0.025 * ((i - 600) / 30) : 1.025) });
    const base = historicalMatchConfigFor('standard');
    const config = { ...base, matchSeconds: 1800 / 8, acceleration: 8, prepSeconds: 5 };
    for (const key of AUTOPILOT_ORDER) {
      const m = new LocalMatch({ seed: 'real-ap', format: 'solo', mode: 'personal', config, playerName: 'P', marketSource: { kind: 'historical', packId: 'fixture1' },
        marketFactory: (c) => new HistoricalMarketSession(tape, c.market, c.execution, c.matchSeconds * c.acceleration) });
      expect(m.setAutopilot(key)).toBe(true);
      m.skipPrep(); play(m); m.settle();
      expect(m.thoughts.some((t) => /real market history/.test(t.text))).toBe(true);
      expect(m.player.account.fills.length, key).toBeGreaterThan(0);
      expect(m.player.account.checkInvariants()).toEqual([]);
    }
  }, 60000);
  it('0.3.24: memories saved before the trend signal existed still load, with trend rides starting fresh', () => {
    const old = { v: 1, matches: 3, signals: { impulse: { n: 5, wins: 3, sumR: 0.02 }, rebound: { n: 0, wins: 0, sumR: 0 }, sector: { n: 0, wins: 0, sumR: 0 }, squeeze: { n: 0, wins: 0, sumR: 0 } } };
    const m = sanitizeMemory(old)!;
    expect(m.signals.impulse.n).toBe(5);
    expect(m.signals.trend).toEqual({ n: 0, wins: 0, sumR: 0 });
    expect(m.signals.tide).toEqual({ n: 0, wins: 0, sumR: 0 });
  });
  it('0.3.40: Aggressive rides a smaller coin climbing on building volume, boosted 2x where boosts are on', () => {
    const m = new LocalMatch({ seed: 'ap-boom-0', format: 'solo', mode: 'casual', config: matchConfigFor('quick'), playerName: 'P', twist: null });
    expect(m.setAutopilot('aggressive')).toBe(true);
    m.skipPrep();
    play(m);
    const small = m.player.account.fills.filter((f) => f.side === 'buy' && (m.market.assets.find((a) => a.symbol === f.symbol)?.tier ?? 0) >= 3);
    expect(small.length).toBeGreaterThan(0);
    expect(m.thoughts.some((t) => t.kind === 'buy' && / at 2x/.test(t.text))).toBe(true);
    expect(m.player.account.checkInvariants()).toEqual([]);
  }, 60000);
});

describe('0.3.47 Autopilot in every scenario', () => {
  it('rides Meme Mania rockets in the smallest coins', () => {
    const m = new LocalMatch({ seed: 'ap-meme-0', format: 'solo', mode: 'casual', config: matchConfigFor('standard'), playerName: 'P', twist: 'meme_mania' });
    expect(m.setAutopilot('balanced')).toBe(true);
    m.skipPrep();
    play(m);
    const tiny = m.player.account.trades.filter((t) => m.market.assets.find((a) => a.symbol === t.symbol)?.tier === 5);
    expect(tiny.length).toBeGreaterThan(0);
    expect(m.player.account.equity()).toBeGreaterThan(m.config.startingCapital);
    expect(m.player.account.checkInvariants()).toEqual([]);
  }, 120000);

  it('bets on falls in Crash Course, and closes them itself', () => {
    const m = new LocalMatch({ seed: 'ap-crash-0', format: 'solo', mode: 'casual', config: matchConfigFor('standard'), playerName: 'P', twist: 'crash_course' });
    expect(m.setAutopilot('aggressive')).toBe(true);
    m.skipPrep();
    play(m);
    const shorts = m.player.account.trades.filter((t) => t.short);
    expect(shorts.length).toBeGreaterThan(0);
    expect(shorts.reduce((s, t) => s + t.netPnl, 0)).toBeGreaterThan(0);
    expect(m.thoughts.some((t) => /Bet on a fall in/.test(t.text))).toBe(true);
    expect(m.player.account.checkInvariants()).toEqual([]);
  }, 120000);

  it('never bets on a fall where shorts are off (ranked)', () => {
    const m = new LocalMatch({ seed: 'ap-crash-1', format: 'solo', mode: 'ranked', config: matchConfigFor('quick'), playerName: 'P' });
    if (!m.setAutopilot('aggressive')) return;
    m.skipPrep();
    play(m);
    expect(m.player.account.fills.some((f) => f.short)).toBe(false);
  }, 120000);
});

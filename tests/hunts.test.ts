import { describe, expect, it } from 'vitest';
import { matchConfigFor, withModeRules, type MatchConfig } from '../src/core/config';
import type { Feat, Standing } from '../src/core/match/bounty';
import { HuntTracker } from '../src/core/match/hunts';
import { LocalMatch } from '../src/core/match/match';
import type { ServerMsg } from '../src/core/net/protocol';
import { Room } from '../server/room';
import { tuneConfig } from '../src/core/match/tuning';

const cfg = withModeRules(matchConfigFor('standard'), 'casual'), b = cfg.bounty!;
const perSecond = cfg.acceleration / cfg.market.tickSeconds, total = Math.round(cfg.matchSeconds * perSecond);
type Money = Record<string, number>;
const rig = (config: MatchConfig = cfg, seed = 's') => {
  const t = new HuntTracker(config, total, seed);
  let tick = 0, holder: string | null = null;
  const trades = new Map<string, Feat[]>(), team = new Map<string, number>(), bonus = new Map<string, number>();
  const order = (m: Money): Standing[] => Object.entries(m).map(([id, equity], i) => ({ id, teamId: team.get(id) ?? i, equity, bonus: bonus.get(id) ?? 0, trades: trades.get(id) ?? [] })).sort((x, y) => y.equity - x.equity);
  return { t, team, bonus, lead: (id: string | null) => { holder = id; }, now: () => tick,
    run: (seconds: number, m: Money) => { for (let i = 0; i < Math.ceil(seconds * perSecond); i++) { tick++; t.step(tick, tick, order(m), holder); } },
    trade: (id: string, pnl: number, openedTick = tick) => trades.set(id, [...(trades.get(id) ?? []), { openedTick, closedTick: tick + 1, netPnl: pnl }]) };
};
/** Only one kind of bounty, so the other cannot get in the way. */
const only = (k: 'challenge' | 'rival'): MatchConfig => ({ ...cfg, bounty: { ...b, challenge: undefined, rival: undefined, [k]: b[k] } });
const level = { a: 10_500, b: 10_000, c: 9000 };
/** A rig that has just opened a challenge of this kind. */
const opened = (kind: string) => {
  for (let i = 0; i < 60; i++) { const r = rig(only('challenge'), `k${i}`); r.run(b.challenge!.seconds * 2, level); if (r.t.view().challenge?.kind === kind) return r; }
  throw new Error('no seed gives ' + kind);
};
const rival = (over: Partial<NonNullable<typeof b.rival>> = {}) => rig({ ...only('rival'), bounty: { ...only('rival').bounty!, rival: { ...b.rival!, ...over } } });
const hot = (r: ReturnType<typeof rig>, id: string) => { for (let i = 0; i < 3; i++) r.trade(id, 40); };

describe('challenges anyone can win', () => {
  it('come several times a match, all kinds before any repeats, and never run into the last seconds', () => {
    for (const preset of ['standard', 'blitz', 'standing'] as const) {
      const c = withModeRules(matchConfigFor(preset), preset === 'standing' ? 'standing' : 'casual'), ps = c.acceleration / c.market.tickSeconds, n = Math.round(c.matchSeconds * ps);
      const t = new HuntTracker(c, n, 'x'), seen = new Map<number, string>();
      const order: Standing[] = ['a', 'b'].map((id, i) => ({ id, teamId: i, equity: 10_000, trades: [] }));
      for (let i = 1; i <= n; i++) { t.step(i, i, order, null); const v = t.view().challenge; if (v) { seen.set(v.n, v.kind); expect(i).toBeLessThanOrEqual(n - Math.round(c.bounty!.closedSeconds * ps)); } }
      expect(seen.size).toBeGreaterThanOrEqual(2);
      expect(new Set([...seen.values()].slice(0, 3)).size).toBe(Math.min(3, seen.size));
    }
  });

  it('last place wins best trade; trades opened before the start do not count', () => {
    const r = opened('trade');
    r.trade('a', 900, 1); r.trade('b', 30); r.trade('c', 45);
    r.run(1, level);
    expect(r.t.view().challenge).toMatchObject({ best: 'c', scores: { b: 30, c: 45 }, amount: 150 });
    r.run(b.challenge!.seconds, level);
    expect(r.t.view().challenge).toBeNull();
    expect(r.t.paid).toMatchObject([{ by: 'c', kind: 'trade', amount: 150 }]);
  });

  it('most profit counts from the start of the challenge and leaves bounty money out', () => {
    const r = opened('gain');
    r.bonus.set('a', 1000);
    r.run(b.challenge!.seconds, { a: 11_510, b: 10_000, c: 9060 });
    expect(r.t.paid).toMatchObject([{ by: 'c', kind: 'gain' }]);
  });

  it('the first big win ends it at once', () => {
    const r = opened('first');
    r.trade('b', 90); r.run(1, level);
    expect(r.t.view().challenge).toMatchObject({ target: 100, best: 'b' });
    r.trade('c', 120); r.run(1, level);
    expect(r.t.paid).toMatchObject([{ by: 'c', kind: 'first', amount: 150 }]);
    expect(r.t.view().challenge).toBeNull();
  });

  it('nobody is paid when nobody made anything worth it', () => {
    const r = opened('trade');
    r.trade('b', 4); r.trade('c', -200);
    r.run(b.challenge!.seconds, level);
    expect(r.t.view().challenge).toBeNull();
    expect(r.t.paid).toEqual([]);
  });
});

describe('bounties on rivals', () => {
  const start = { a: 11_000, b: 10_400, c: 10_100 };
  it('three real wins put one on a trader, and passing them for ten seconds pays', () => {
    const r = rival(); r.lead('a');
    hot(r, 'b'); r.run(1, start);
    expect(r.t.view().rivals).toEqual([{ on: 'b', amount: 200, chaser: null, holdMs: 0 }]);
    r.run(b.holdSeconds - 2, { ...start, c: 10_500 });
    expect(r.t.view().rivals[0].chaser).toBe('c');
    r.run(1, start); // fell back: the wait starts over
    r.run(b.holdSeconds - 2, { ...start, c: 10_500 });
    expect(r.t.paid).toEqual([]);
    r.run(3, { ...start, c: 10_500 });
    expect(r.t.paid).toMatchObject([{ by: 'c', from: 'b', kind: 'rival', amount: 200 }]);
    expect(r.t.view().rivals).toEqual([]);
  });

  it('a rival falling past someone who sits still pays nobody', () => {
    const r = rival(); r.lead('a');
    hot(r, 'b'); r.run(1, start);
    r.run(60, { ...start, b: 9900 });
    expect(r.t.paid).toEqual([]);
    r.run(b.holdSeconds + 1, { ...start, b: 9900, c: 10_110 }); // now they earned something themselves
    expect(r.t.paid).toMatchObject([{ by: 'c', from: 'b' }]);
  });

  it('tiny wins do not count, and one Mega win is enough', () => {
    const r = rival(); r.lead('a');
    for (let i = 0; i < 6; i++) r.trade('b', 5);
    r.run(1, start);
    expect(r.t.view().rivals).toEqual([]);
    r.trade('b', 600); r.run(1, start);
    expect(r.t.view().rivals.length).toBe(1);
  });

  it('whoever was already ahead cannot collect, nor can a teammate, and a trader carries one only once', () => {
    const r = rival(); r.lead('a'); r.team.set('b', 1).set('c', 1);
    hot(r, 'b'); r.run(60, start);
    r.run(30, { ...start, c: 10_500 });
    expect(r.t.paid).toEqual([]);
    const s = rival(); s.lead('a');
    hot(s, 'b'); s.run(1, start); s.run(b.holdSeconds + 1, { ...start, c: 10_500 });
    s.run(1, start); hot(s, 'b'); s.run(1, start);
    expect(s.t.paid.length).toBe(1);
    expect(s.t.view().rivals).toEqual([]);
  });

  it('never on the leader or on someone with a loss, and gone when they take first', () => {
    const r = rival(); r.lead('a');
    hot(r, 'a'); hot(r, 'c'); r.run(1, { ...start, c: 9900 });
    expect(r.t.view().rivals).toEqual([]);
    hot(r, 'b'); r.run(1, { ...start, c: 9900 });
    expect(r.t.view().rivals.length).toBe(1);
    r.lead('b'); r.run(1, { ...start, b: 12_000 });
    expect(r.t.view().rivals.some((x) => x.on === 'b')).toBe(false);
    r.run(cfg.matchSeconds, start);
    expect(r.t.view().rivals).toEqual([]);
  });
});

describe('in a match', () => {
  it('every account adds up and an interrupted match rebuilds the same bounties', () => {
    const c = withModeRules(matchConfigFor('blitz'), 'casual');
    const make = () => { const m = new LocalMatch({ seed: 'hunt-1', format: 'solo', mode: 'casual', twist: null, config: c, playerName: 'Me' }); m.skipPrep(); return m; };
    const m = make(); m.update(200_000);
    const again = LocalMatch.replay(m.setup, m.actions, m.liveElapsedMs);
    expect(again.bounty).toEqual(m.bounty);
    const r = m.skipToEnd(), v = m.bounty!;
    expect(v.paid!.length).toBeGreaterThan(0);
    for (const x of m.competitors) {
      const got = [...v.claims, ...v.paid!].filter((p) => p.by === x.id).reduce((a, p) => a + p.amount, 0);
      expect(r.competitors.find((y) => y.id === x.id)!.bounty ?? 0).toBeCloseTo(got, 6);
      expect(x.account.checkInvariants()).toEqual([]);
    }
  }, 60000);

  it('a player who never trades is never paid', () => {
    const c = withModeRules(matchConfigFor('quick'), 'casual');
    for (let i = 0; i < 12; i++) {
      const m = new LocalMatch({ seed: `idle-${i}`, format: 'solo', mode: 'casual', config: c, playerName: 'Me' });
      m.skipPrep();
      expect(m.skipToEnd().player.bounty ?? 0).toBe(0);
    }
  }, 60000);

  it('the admin panel scales or removes them with the leader\'s bounty', () => {
    const t = tuneConfig(cfg, { numbers: { bounty: 200 } }).bounty!;
    expect([t.challenge!.worth, t.rival!.worth]).toEqual([b.challenge!.worth * 2, b.rival!.worth * 2]);
    expect(tuneConfig(cfg, { noBounty: true }).bounty).toBeUndefined();
  });

  it('online rooms stream them to every player', () => {
    const got: ServerMsg[] = [];
    const room = new Room({ id: 'h', format: 'solo', preset: 'blitz', mode: 'casual', humans: [{ playerId: 'a', name: 'A', seasonBank: 0 }], seed: 'room-hunt', loopMs: 50, onSettled: () => {} });
    room.attach('a', (m) => got.push(m)); room.ready('a');
    for (let i = 0; i < 130; i++) room.loop(1000);
    const seen = got.flatMap((m) => (m.t === 'tick' && m.extras?.bounty ? [m.extras.bounty] : []));
    expect(seen.some((v) => v.challenge && v.challenge.leftMs > 0)).toBe(true);
    expect(seen[seen.length - 1].paid!.length).toBeGreaterThan(0);
  }, 60000);
});

import { describe, expect, it } from 'vitest';
import { bountyFor, matchConfigFor, withModeRules, type MatchConfig } from '../src/core/config';
import { BountyTracker, type Standing } from '../src/core/match/bounty';
import { LocalMatch, type MatchResult } from '../src/core/match/match';
import { lastOf, nextKnockoutMs } from '../src/core/match/standing';
import type { ServerMsg } from '../src/core/net/protocol';
import { beats, tallyOf } from '../src/client/finish/tally';
import { Room } from '../server/room';

const standing = () => withModeRules(matchConfigFor('standing'), 'standing');
const play = (seed: string, extra: Partial<MatchConfig> = {}) => { const m = new LocalMatch({ seed, format: 'solo', mode: 'standing', config: { ...standing(), ...extra }, playerName: 'Me' }); m.skipPrep(); return m; };
const buy = (m: LocalMatch, id = 'b1', dollars = 3000) => m.submitOrder({ clientOrderId: id, symbol: 'BTC', side: 'buy', type: 'market', quantity: dollars / m.market.quote('BTC').ask });

describe('Last Trader Standing (0.3.40)', () => {
  it('knocks out one trader at two minutes and one each minute after that, until one is left', () => {
    const m = play('ko-clock');
    const seen: number[] = [];
    let last = 0;
    while (m.phase === 'live') { m.update(250); if (m.outs.length > last) { last = m.outs.length; seen.push(Math.round(m.liveElapsedMs / 1000)); } }
    expect(seen).toEqual([120, 180, 240, 300, 360, 420, 480]);
    expect(m.outs.map((o) => o.place)).toEqual([8, 7, 6, 5, 4, 3, 2]);
    const r = m.result!;
    expect(new Set(r.competitors.map((c) => c.placement)).size).toBe(8);
    for (const o of m.outs) expect(r.competitors.find((c) => c.id === o.id)!.placement).toBe(o.place);
    for (const c of m.competitors) expect(c.account.checkInvariants()).toEqual([]);
    expect(r.player.lp.total).toBe(0);
  }, 60000);

  it('the knockout clock counts to the next one and stops when one is left', () => {
    const c = standing();
    expect(nextKnockoutMs(c, 0, 8)).toBe(120_000);
    expect(nextKnockoutMs(c, 120_000, 7)).toBe(60_000);
    expect(nextKnockoutMs(c, 130_000, 7)).toBe(50_000);
    expect(nextKnockoutMs(c, 130_000, 1)).toBeNull();
    expect(nextKnockoutMs(matchConfigFor('standard'), 0, 8)).toBeNull();
  });

  it('whoever sat the round out goes first, then whoever has the least money', () => {
    const t = (id: string, equity: number, idle = false) => ({ id, equity, idle });
    expect(lastOf([t('a', 9000), t('b', 8000), t('c', 9500)]).id).toBe('b');
    expect(lastOf([t('a', 9000), t('b', 8000), t('c', 12000, true)]).id).toBe('c');
  });

  it('nobody survives by never trading', () => {
    const m = play('ko-idle');
    m.update(130_000);
    expect(m.isOut(m.player.id)).toBe(true);
    expect(m.outs[0]).toMatchObject({ id: m.player.id, place: 8 });
  }, 30000);

  it('a knocked-out player is sold up, cannot trade, and can go straight to the results', () => {
    const m = play('ko-out', { knockout: { ...standing().knockout!, tradeShare: 0.9 } }); // 30% invested does not count here
    m.update(1000);
    expect(buy(m).ok).toBe(true);
    while (!m.isOut(m.player.id) && m.phase === 'live') m.update(1000);
    const { place } = m.outs.find((o) => o.id === m.player.id)!;
    expect(m.player.account.openPositions()).toEqual([]);
    const money = m.player.account.equity();
    expect(buy(m, 'b2').ok).toBe(false);
    const r = m.skipToEnd();
    expect(m.phase).toBe('settled');
    expect(r.player.placement).toBe(place);
    expect(r.forfeited).toBeFalsy();
    expect(r.player.metrics.finalEquity).toBeCloseTo(money, 6);
    expect(r.player.outTick).toBeGreaterThan(0);
  }, 30000);

  it('leaving while still in is a knockout and a forfeit', () => {
    const m = play('ko-leave');
    m.update(1000); buy(m);
    m.update(30_000);
    const r = m.forfeit();
    expect(r.player.placement).toBe(8);
    expect(r.forfeited).toBe(true);
    expect(m.outs.length).toBe(7);
  }, 30000);

  it('an interrupted match rebuilds exactly, knockouts and bounties included', () => {
    const m = play('ko-replay');
    m.update(1000); buy(m);
    m.update(200_000);
    const again = LocalMatch.replay(m.setup, m.actions, m.liveElapsedMs);
    expect(again.outs).toEqual(m.outs);
    expect(again.bounty).toEqual(m.bounty);
    expect(again.competitors.map((c) => c.account.equity())).toEqual(m.competitors.map((c) => c.account.equity()));
    expect(again.skipToEnd().competitors.map((c) => [c.id, c.placement])).toEqual(m.skipToEnd().competitors.map((c) => [c.id, c.placement]));
  }, 60000);

  it('the final tally settles everyone from first knocked out to last standing', () => {
    const r = play('ko-tally').skipToEnd();
    const t = tallyOf(r);
    expect(t.order.map((k) => t.groups.find((g) => g.key === k)!.place)).toEqual([8, 7, 6, 5, 4, 3, 2, 1]);
    for (const g of t.groups) for (const l of g.lines) expect(l.start + l.won - l.lost).toBeCloseTo(l.final, 6);
    expect(beats(t.order).settle.length).toBe(8);
  }, 30000);
});

describe('the bounty on the leader (0.3.40)', () => {
  const cfg = withModeRules(matchConfigFor('standard'), 'casual'), b = cfg.bounty!;
  const perSecond = cfg.acceleration / cfg.market.tickSeconds;
  const total = Math.round(cfg.matchSeconds * perSecond);
  type Money = Record<string, number>;
  const rig = () => {
    const t = new BountyTracker(cfg, total);
    let tick = 0;
    const trades = new Map<string, Array<{ closedTick: number; netPnl: number }>>();
    const team = new Map<string, number>();
    const order = (m: Money): Standing[] => Object.entries(m).map(([id, equity], i) => ({ id, teamId: team.get(id) ?? i, equity, trades: trades.get(id) ?? [] })).sort((x, y) => y.equity - x.equity);
    return { t, team, order, now: () => tick,
      run: (seconds: number, m: Money) => { for (let i = 0; i < Math.ceil(seconds * perSecond); i++) { tick++; t.step(tick, tick, order(m)); } },
      win: (id: string, pnl: number) => trades.set(id, [...(trades.get(id) ?? []), { closedTick: tick, netPnl: pnl }]) };
  };

  it('Ranked, custom and Personal matches have none; Casual and Last Trader Standing do', () => {
    for (const mode of ['ranked', 'custom', 'personal', 'boss']) expect(withModeRules(matchConfigFor('standard'), mode).bounty).toBeUndefined();
    for (const mode of ['casual', 'standing', 'bots']) expect(withModeRules(matchConfigFor('standard'), mode).bounty).toBeDefined();
    const m = new LocalMatch({ seed: 'rk', format: 'solo', mode: 'ranked', config: withModeRules(matchConfigFor('quick'), 'ranked'), playerName: 'Me' });
    m.skipPrep(); m.update(60_000);
    expect(m.bounty).toBeNull();
    expect(bountyFor(300).holdSeconds).toBe(5);
  });

  it('grows from Bronze to Silver, Gold and Most Wanted, and only with a profit', () => {
    const r = rig();
    r.run(60, { a: 9900, b: 9800 });
    expect(r.t.view().level).toBe(0);
    r.run(b.holdSeconds + 1, { a: 10100, b: 9800 });
    expect(r.t.view()).toMatchObject({ holder: 'a', level: 1, amount: 250 });
    r.run(cfg.matchSeconds * b.silverShare, { a: 10100, b: 9800 });
    expect(r.t.view()).toMatchObject({ level: 2, amount: 500 });
    r.run(cfg.matchSeconds * (b.goldShare - b.silverShare), { a: 10100, b: 9800 });
    expect(r.t.view()).toMatchObject({ level: 3, amount: 1000 });
    r.run(1, { a: 12000, b: 9800 });
    expect(r.t.view()).toMatchObject({ level: 4, amount: 2000 });
  });

  it('three wins in a row make it Silver and a Mega win makes it Gold', () => {
    const s = rig();
    s.run(b.holdSeconds + 1, { a: 10300, b: 10000 });
    for (let i = 0; i < 3; i++) s.win('a', 20);
    s.run(1, { a: 10300, b: 10000 });
    expect(s.t.view().level).toBe(2);
    s.win('a', 600);
    s.run(1, { a: 10900, b: 10000 });
    expect(s.t.view().level).toBe(3);
  });

  it('pays only after holding first for ten seconds, then starts again from Bronze', () => {
    const r = rig();
    r.run(300, { a: 10500, b: 10000 });
    r.run(b.holdSeconds - 2, { a: 10500, b: 10600 });
    expect(r.t.claims).toEqual([]);
    expect(r.t.view().challenger).toBe('b');
    r.run(5, { a: 10700, b: 10600 }); // lost it again: the wait starts over
    r.run(b.holdSeconds - 2, { a: 10500, b: 10600 });
    expect(r.t.claims).toEqual([]);
    r.run(3, { a: 10500, b: 10600 });
    expect(r.t.claims).toMatchObject([{ by: 'b', from: 'a', level: 2, amount: 500 }]);
    expect(r.t.view()).toMatchObject({ holder: 'b', level: 1 });
  });

  it('bounty money alone is not a profit: a leader needs one from trading', () => {
    const t = new BountyTracker(cfg, total), order: Standing[] = [{ id: 'a', teamId: 0, equity: 10_200, bonus: 200, trades: [] }, { id: 'b', teamId: 1, equity: 9900, trades: [] }];
    for (let i = 1; i <= 60 * perSecond; i++) t.step(i, i, order);
    expect(t.view().level).toBe(0);
    expect(t.finish(total, order)).toBeNull();
  });

  it('two traders swapping first cannot farm it', () => {
    const r = rig();
    for (let i = 0; i < 12; i++) r.run(20, i % 2 ? { a: 10500, b: 10600 } : { a: 10700, b: 10600 });
    expect(r.t.claims.length).toBe(2);
    expect(new Set(r.t.claims.map((c) => `${c.by}>${c.from}`)).size).toBe(2);
  });

  it('a teammate taking over is not paid', () => {
    const r = rig();
    r.team.set('a', 0).set('b', 0).set('c', 1);
    r.run(60, { a: 10500, b: 10000, c: 9900 });
    r.run(60, { a: 10500, b: 10900, c: 9900 });
    expect(r.t.claims).toEqual([]);
    expect(r.t.view()).toMatchObject({ holder: 'b', level: 1 });
  });

  it('closes for the last 30 seconds, and a leader who holds on collects their own', () => {
    const r = rig();
    r.run(cfg.matchSeconds - b.closedSeconds - 5, { a: 10500, b: 10000 });
    r.run(35, { a: 10500, b: 10900 });
    expect(r.t.claims).toEqual([]);
    expect(r.t.view().closed).toBe(true);
    expect(r.t.finish(r.now(), r.order({ a: 10500, b: 10900 }))).toBeNull();
    const h = rig();
    h.run(cfg.matchSeconds, { a: 10500, b: 10000 });
    expect(h.t.finish(h.now(), h.order({ a: 10500, b: 10000 }))).toMatchObject({ by: 'a', from: 'a', level: 3, amount: 1000 });
  });

  it('the money comes from the game and every account still adds up', () => {
    for (const seed of ['bm-1', 'bm-2']) {
      const m = play(seed);
      const r = m.skipToEnd(), claims = [...m.bounty!.claims, ...m.bounty!.paid!];
      for (const c of m.competitors) {
        const paid = claims.filter((x) => x.by === c.id).reduce((a, x) => a + x.amount, 0);
        expect(r.competitors.find((x) => x.id === c.id)!.bounty ?? 0).toBeCloseTo(paid, 6);
        expect(c.account.checkInvariants()).toEqual([]);
      }
    }
  }, 60000);
});

describe('online rooms', () => {
  it('stream knockouts and the bounty, refuse orders from a knocked-out player, and let them leave without a forfeit', () => {
    let settled: Array<{ playerId: string; result: MatchResult }> = [];
    const humans = [{ playerId: 'a', name: 'A', seasonBank: 0 }, { playerId: 'b', name: 'B', seasonBank: 0 }];
    const room = new Room({ id: 's', format: 'solo', preset: 'standing', mode: 'standing', humans, seed: 'room-ko', loopMs: 50, onSettled: (_r, res) => { settled = res; } });
    const got: ServerMsg[] = [];
    room.attach('a', (m) => got.push(m)); room.attach('b', () => {});
    const start = got.find((m) => m.t === 'matchStart') as Extract<ServerMsg, { t: 'matchStart' }>;
    expect(start).toMatchObject({ mode: 'standing', extras: { outs: [] } });
    room.ready('a'); room.ready('b');
    for (let i = 0; i < 190; i++) room.loop(1000); // both sit out: gone at 2:00 and 3:00
    const ticks = got.filter((m) => m.t === 'tick') as Array<Extract<ServerMsg, { t: 'tick' }>>;
    expect(ticks[ticks.length - 1].extras!.outs.length).toBe(2);
    expect(ticks.some((t) => t.extras!.bounty!.level > 0)).toBe(true);
    const res = room.order('a', { clientOrderId: 'x', symbol: 'BTC', side: 'buy', type: 'market', quantity: 0.01 });
    expect(res.ok).toBe(false);
    const left = room.leave('a')!;
    expect(left.result.forfeited).toBeFalsy();
    expect(left.result.player.placement).toBeGreaterThanOrEqual(7);
    for (let i = 0; i < 400 && !room.finished; i++) room.loop(1000);
    expect(room.finished).toBe(true);
    expect(settled.map((s) => s.playerId)).toEqual(['b']);
  }, 60000);
});

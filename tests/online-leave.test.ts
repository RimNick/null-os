import { describe, expect, it } from 'vitest';
import { Room, type RoomOptions, type SeatResult } from '../server/room';
import { calculateLp, DEFAULT_LP_CONFIG, leaveLpCost } from '../src/core/scoring/lp';
import { applyMatchResult, loadProfile } from '../src/client/state/profile';
import type { ServerMsg } from '../src/core/net/protocol';

function setup(ids: Array<[string, string?]>, o: Partial<RoomOptions>) {
  const settled: SeatResult[][] = [];
  const room = new Room({ id: 'lv', format: 'solo', preset: 'quick', seed: 'leave', loopMs: 50, ...o, humans: ids.map(([id, seatId]) => ({ playerId: id, name: id.toUpperCase(), seasonBank: 0, seatId })), onSettled: (_r, res) => { settled.push(res); } });
  const msgs = new Map<string, ServerMsg[]>();
  for (const [id] of ids) { const l: ServerMsg[] = []; msgs.set(id, l); room.attach(id, (m) => l.push(m)); }
  for (const [id] of ids) room.ready(id);
  room.loop(2000);
  return { room, settled, msgs };
}
const buy = (room: Room, id: string, quantity = 0.05) => expect(room.order(id, { clientOrderId: `${id}-1`, symbol: 'BTC', side: 'buy', type: 'market', quantity }).ok).toBe(true);
const playOut = (room: Room) => { for (let i = 0; i < 2000 && !room.finished; i++) room.loop(1000); expect(room.finished).toBe(true); };

describe('leaving an online match', () => {
  it('ranked solo: the leaver is sold out, last and penalised now; the match goes on and never pays them twice', () => {
    const { room, settled, msgs } = setup([['a'], ['b']], {});
    buy(room, 'a');
    const r = room.leave('a')!;
    expect(r.result.forfeited).toBe(true);
    expect(r.result.victory).toBe(false);
    expect(r.result.player.placement).toBe(8);
    expect(r.result.player.lp.total).toBeLessThanOrEqual(-leaveLpCost(false));
    expect(r.result.player.trades).toHaveLength(1);
    // Nothing about the running match leaks.
    expect(r.result.events).toEqual([]);
    expect(r.result.competitors.filter((c) => c.name !== 'A').every((c) => c.trades.length === 0)).toBe(true);
    expect(room.finished).toBe(false);
    expect(msgs.get('b')!.some((m) => m.t === 'seat' && m.left === true)).toBe(true);
    // Leaving is final.
    expect(room.leave('a')).toBeNull();
    expect(room.attach('a', () => {})).toBe(false);
    expect(room.order('a', { clientOrderId: 'z', symbol: 'BTC', side: 'buy', type: 'market', quantity: 0.01 }).ok).toBe(false);
    expect(room.spectate('a', () => {})).toMatch(/left/);
    const sent = msgs.get('a')!.length;
    playOut(room);
    expect(msgs.get('a')!.length).toBe(sent);
    expect(settled).toHaveLength(1);
    expect(settled[0].map((x) => x.playerId)).toEqual(['b']);
    const b = settled[0][0].result;
    expect(b.forfeited).toBeUndefined();
    expect([r.result.midMatch, b.midMatch]).toEqual([true, undefined]);
    expect(b.competitors.find((c) => c.name === 'A')!.placement).toBe(8);
  });

  it('team: the leaver pays the last-team penalty and only the teammate who stayed gets relief, in Standard and Blitz', () => {
    for (const preset of ['standard', 'blitz'] as const) {
      const { room, settled } = setup([['a', 'player'], ['mate', 'c0-1'], ['x', 'c1-0'], ['y', 'c1-1']], { format: 'twos', preset });
      buy(room, 'a'); buy(room, 'mate', 0.05);
      const r = room.leave('a')!;
      expect(r.result.player.teamPlacement).toBe(2);
      expect(r.result.player.lp.total).toBeLessThanOrEqual(-26);
      expect(r.result.player.lp.modifiers.some((m) => m.key === 'shorthanded')).toBe(false);
      // Make the short-handed team lose for certain: the teammate churns fees.
      for (let i = 0; i < 25; i++) { room.order('mate', { clientOrderId: `s${i}`, symbol: 'BTC', side: i % 2 ? 'buy' : 'sell', type: 'market', quantity: 0.05 }); room.loop(1000); }
      playOut(room);
      const get = (id: string) => settled[0].find((s) => s.playerId === id)!.result.player;
      expect(get('mate').teamPlacement).toBe(2);
      expect(get('mate').lp.total).toBeLessThan(0);
      expect(get('mate').lp.modifiers.some((m) => m.key === 'shorthanded')).toBe(true);
      expect(settled[0].every((s) => s.result.bankRelief === undefined)).toBe(true); // ranked: LP only
      for (const id of ['x', 'y']) expect(get(id).lp.modifiers.some((m) => m.key === 'shorthanded')).toBe(false);
    }
  });

  it('casual team: half of the loss stays off the Seasonal Bank for the teammate who stayed, and only for them', () => {
    const { room, settled } = setup([['a', 'player'], ['mate', 'c0-1'], ['x', 'c1-0'], ['y', 'c1-1']], { format: 'twos', mode: 'casual' });
    buy(room, 'a'); buy(room, 'mate'); buy(room, 'x', 0.001);
    const r = room.leave('a')!;
    expect(r.result.bankRelief).toBeUndefined();
    expect(r.profit).toBeCloseTo(r.result.player.metrics.finalEquity - 10_000, 6);
    for (let i = 0; i < 25; i++) { room.order('mate', { clientOrderId: `s${i}`, symbol: 'BTC', side: i % 2 ? 'buy' : 'sell', type: 'market', quantity: 0.05 }); room.loop(1000); }
    playOut(room);
    const mate = settled[0].find((s) => s.playerId === 'mate')!;
    const loss = mate.result.player.metrics.finalEquity - 10_000;
    expect(mate.result.player.teamPlacement).toBe(2);
    expect(loss).toBeLessThan(0);
    expect(mate.profit).toBeCloseTo(loss / 2, 1);
    expect(mate.result.player.lp.total).toBe(0);
    for (const id of ['x', 'y']) { const s = settled[0].find((q) => q.playerId === id)!; expect(s.result.bankRelief).toBeUndefined(); expect(s.profit).toBeCloseTo(s.result.player.metrics.finalEquity - 10_000, 6); }
  });

  it('1v1: when the opponent has left, ending the match early is a win, not a forfeit', () => {
    const { room, settled } = setup([['p'], ['q']], { format: 'duel' });
    room.leave('p');
    expect(room.finished).toBe(false);
    expect(room.leave('q')).toBeNull(); // paid through the normal settlement
    expect(room.finished).toBe(true);
    expect(settled[0]).toHaveLength(1);
    expect(settled[0][0].result.victory).toBe(true);
    expect(settled[0][0].result.forfeited).toBeUndefined();
  });

  it('casual: no LP, the Autopilot stops, and a room with only bots left closes', () => {
    const { room, settled } = setup([['a']], { mode: 'casual' });
    expect(room.autopilot('a', 'balanced')).toBeNull();
    const r = room.leave('a')!;
    expect(r.result.player.lp.total).toBe(0);
    expect(r.result.forfeited).toBe(true);
    expect(room.match.autopilotOf(r.result.player.id)).toBeNull();
    expect(room.finished).toBe(true);
    expect(settled).toEqual([[]]);
  });

  it('works during preparation, and does not hold up players who are ready', () => {
    const room = new Room({ id: 'pr', format: 'solo', preset: 'quick', seed: 'prep', loopMs: 50, humans: [{ playerId: 'a', name: 'A', seasonBank: 0 }, { playerId: 'b', name: 'B', seasonBank: 0 }], onSettled: () => {} });
    room.attach('a', () => {}); room.attach('b', () => {});
    room.ready('b');
    expect(room.match.phase).toBe('prep');
    expect(room.leave('a')!.result.player.lp.total).toBe(-16);
    expect(room.match.phase).toBe('live');
  });

  it('a match you left earns no XP and no achievements but takes the LP', () => {
    const { room } = setup([['a'], ['b']], {});
    const r = room.leave('a')!.result;
    const p = loadProfile();
    const out = applyMatchResult(p, r);
    expect(out.xp).toBe(0);
    expect(out.newAchievements).toEqual([]);
    expect(out.profile.season.lpNet).toBe(p.season.lpNet + r.player.lp.total);
  });
});

describe('LP rules for leaving', () => {
  const metrics = (netReturn: number) => ({ startingCapital: 10_000, finalEquity: 10_000 * (1 + netReturn), netReturn, maxDrawdown: 0.01, avgExposure: 0.5, executionCostPct: 0.001 }) as Parameters<typeof calculateLp>[0]['metrics'];
  const base = { trades: [], competitors: 8, teams: 4 };
  it('halves only a losing total of a losing team, by the configured share', () => {
    const lose = { ...base, metrics: metrics(-0.01), placement: 7, teamPlacement: 4 };
    const full = calculateLp(lose).total;
    expect(full).toBeLessThan(0);
    expect(calculateLp({ ...lose, shortHanded: true }).total).toBe(full + Math.round(-full / 2));
    expect(calculateLp({ ...lose, shortHanded: true }, { ...DEFAULT_LP_CONFIG, shortHanded: { lossReduction: 0 } }).total).toBe(full);
    const win = { ...base, metrics: metrics(-0.01), placement: 7, teamPlacement: 1 };
    expect(calculateLp({ ...win, shortHanded: true })).toEqual(calculateLp(win));
    const up = { ...base, metrics: metrics(0.05), placement: 1, teamPlacement: 3 };
    expect(calculateLp({ ...up, shortHanded: true })).toEqual(calculateLp(up));
  });
  it('a leaver in profit still loses the full amount and gets no relief', () => {
    expect(calculateLp({ ...base, metrics: metrics(0.05), placement: 8, teamPlacement: 4, left: true, shortHanded: true }).total).toBe(-leaveLpCost(true));
  });
});

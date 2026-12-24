import { describe, expect, it } from 'vitest';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PlayerStore } from '../server/store';
import { Room } from '../server/room';

const result = (...pnls: number[]) => ({ player: { trades: pnls.map((netPnl) => ({ symbol: 'SOL', netPnl, netReturn: netPnl / 1000 })) } });

describe('best trade on the server', () => {
  it('is kept from the server\'s own results and survives a worse match', () => {
    const store = new PlayerStore(mkdtempSync(join(tmpdir(), 'null-best-')), 's0'), { player } = store.create('Nick');
    store.recordTrades(player.id, result(-20));
    expect(store.get(player.id)!.bestTrade).toBeUndefined();
    store.recordTrades(player.id, result(90, 240));
    store.recordTrades(player.id, result(100));
    expect(store.get(player.id)!.bestTrade).toEqual({ symbol: 'SOL', pnl: 240, ret: 0.24 });
    expect(() => store.recordTrades('nobody', result(5))).not.toThrow();
  });
  it('reaches everyone in the match, and bots have none', () => {
    const best = { symbol: 'SOL', pnl: 240, ret: 0.24 };
    const room = new Room({ id: 'm', format: 'duel', preset: 'quick', humans: [{ playerId: 'p', name: 'Nick', seasonBank: 0, best }], seed: 's', loopMs: 50, onSettled: () => {} });
    const seats = room.seatList('someone else');
    expect(seats.find((s) => s.human)!.best).toEqual(best);
    expect(seats.filter((s) => s.isBot).every((s) => s.best === undefined)).toBe(true);
  });
});

import { describe, expect, it } from 'vitest';
import { RIVAL_DELAY_SECONDS, TradeFeed } from '../src/core/match/rivalTrades';
import type { ServerMsg } from '../src/core/net/protocol';
import type { Candle } from '../src/core/market/types';
import { paceOf } from '../src/client/match/chartScene';
import { Room } from '../server/room';

const candle = (i: number, open: number, close: number): Candle => ({ time: i * 60_000, open, close, high: Math.max(open, close), low: Math.min(open, close), volume: 1 });

describe('match look (0.3.51)', () => {
  it('the glow follows how fast the price moves, and only right now', () => {
    const flat = Array.from({ length: 30 }, (_, i) => candle(i, 100, 100));
    const after = (...closes: number[]) => paceOf([...flat, ...closes.map((c, i) => candle(30 + i, closes[i - 1] ?? 100, c))]);
    expect(paceOf(flat)).toBe(0);
    expect(after(100.2)).toBeGreaterThan(0.1);
    expect(after(101)).toBeGreaterThan(after(100.2));
    expect(after(103)).toBeGreaterThan(after(101));
    expect(after(104, 110)).toBe(1);
    expect(after(97)).toBeCloseTo(-after(103), 5);
    expect(after(110, 110, 110, 110, 110)).toBe(0); // a climb that has stopped goes dim
    expect(paceOf([])).toBe(0);
  });

  it('hands out each trade once, and not before its time', () => {
    const fills = [{ id: 'f1', time: 1000, symbol: 'BTC', side: 'buy', price: 10, quantity: 3 }];
    const seats = [{ id: 'a', account: { fills } }] as never;
    const feed = new TradeFeed(), late = 1000 + RIVAL_DELAY_SECONDS * 1000 * 8;
    expect(feed.release(seats, late - 1, 8)).toEqual([]);
    expect(feed.release(seats, late, 8)).toEqual([{ id: 'a:f1', by: 'a', symbol: 'BTC', time: 1000, price: 10, buy: true }]);
    expect(feed.release(seats, late + 9e6, 8)).toEqual([]);
  });

  it('online: the server sends a rival trade only after the delay, without the amount', () => {
    const room = new Room({ id: 'ml', format: 'solo', preset: 'quick', seed: 'look', loopMs: 50, humans: ['a', 'b'].map((p) => ({ playerId: p, name: p, seasonBank: 0 })), onSettled: () => {} });
    const got: ServerMsg[] = [];
    room.attach('a', () => {}); room.attach('b', (m) => got.push(m));
    room.ready('a'); room.ready('b'); room.loop(2000);
    expect(room.order('a', { clientOrderId: 'x1', symbol: 'BTC', side: 'buy', type: 'market', quantity: 0.05 }).ok).toBe(true);
    const me = room.match.competitors.find((c) => c.name === 'a')!;
    const seen = () => got.flatMap((m) => (m.t === 'tick' ? m.trades ?? [] : [])).filter((t) => t.by === me.id);
    for (let t = 0; t < 4000; t += 500) room.loop(500);
    expect(me.account.fills.length).toBeGreaterThan(0);
    expect(seen()).toEqual([]);
    for (let t = 0; t < 3000; t += 500) room.loop(500);
    expect(seen()).toHaveLength(me.account.fills.length);
    expect(Object.keys(seen()[0]).sort()).toEqual(['buy', 'by', 'id', 'price', 'symbol', 'time']);
  });
});

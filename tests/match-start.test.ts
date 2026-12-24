import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { loadConfig } from '../server/config';
import { Hub } from '../server/hub';
import { Room, START_BARS } from '../server/room';
import { encodeBars } from '../src/core/net/frames';
import { browserBase64, toBase64, type MatchStart, type ServerMsg } from '../src/core/net/protocol';

const human = (playerId: string) => ({ playerId, name: playerId, seasonBank: 0 });
const starts = (msgs: ServerMsg[]) => msgs.filter((m): m is MatchStart => m.t === 'matchStart');

describe('starting matches without freezing the server', () => {
  it('writes the same text with Node\'s encoder as the browser way', () => {
    const bytes = Uint8Array.from({ length: 100_001 }, (_, i) => (i * 7919) & 255);
    const part = bytes.subarray(3, 70_000); // a view that does not start at the beginning of its memory
    expect(toBase64(bytes) === browserBase64(bytes) && toBase64(part) === browserBase64(part)).toBe(true);
  });

  it('sends every player the current price history, also after prices moved', () => {
    const room = new Room({ id: 'm', format: 'solo', preset: 'quick', mode: 'casual', humans: [human('a'), human('b')], seed: 'bars', loopMs: 50, onSettled() {} });
    const a: ServerMsg[] = [], b: ServerMsg[] = [];
    const now = () => encodeBars(room.match.market, room.match.market.tickIndex - START_BARS + 1);
    room.attach('a', (m) => a.push(m)); room.attach('b', (m) => b.push(m));
    expect(starts(a)[0].bars === now().bars && starts(b)[0].bars === now().bars).toBe(true);
    room.match.skipPrep();
    room.loop(2000);
    room.attach('b', (m) => b.push(m));
    const again = starts(b)[1];
    expect(again.tickIndex).toBe(room.match.market.tickIndex);
    expect(again.tickIndex).toBeGreaterThan(starts(b)[0].tickIndex);
    expect(again.barsFrom === now().barsFrom && again.bars === now().bars).toBe(true);
  });

  it('sets matches up one at a time, answers others in between, and holds the players meanwhile', async () => {
    const hub = new Hub(loadConfig({ DATA_DIR: mkdtempSync(join(tmpdir(), 'null-start-')), ACCOUNTS: 'optional' }), null, () => {});
    try {
      const ids = ['a', 'b', 'c'].map((n) => hub.store.create(n).player.id);
      const q = { format: 'solo', preset: 'quick', market: 'synthetic', mode: 'casual' } as const;
      const seen: number[] = [];
      const others = setInterval(() => seen.push(hub.rooms.size), 0);
      const started = ids.map((id) => hub.startRoom(q, [id]));
      expect(ids.every((id) => hub.roomOf(id))).toBe(true);
      expect(hub.rooms.size).toBe(0);
      const rooms = await Promise.all(started);
      clearInterval(others);
      expect(new Set(rooms.map((r) => r.id)).size).toBe(3);
      expect(seen.some((n) => n === 1) && seen.some((n) => n === 2)).toBe(true);
      // One that cannot start lets its players go, and does not block the next.
      const bad = hub.startRoom(q, ['nobody']), good = hub.startRoom(q, [hub.store.create('d').player.id]);
      await expect(bad).rejects.toThrow();
      expect(hub.roomOf('nobody')).toBeUndefined();
      expect((await good).id).toBeTruthy();
    } finally { hub.shutdown(); }
  });
});

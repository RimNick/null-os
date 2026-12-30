import { beforeEach, describe, expect, it } from 'vitest';
import type { ClanView } from '../src/core/clans/online';
import { syncClan, type Clan } from '../src/client/state/local';

const store = new Map<string, string>();
(globalThis as { localStorage?: unknown }).localStorage = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) };
const local: Clan = { name: 'Night Shift', tag: 'NSC', color: '#baff86', motto: '', createdAt: '2026-12-01T00:00:00.000Z', seed: 'x' };
const mine = { id: 'clan_1', name: 'Signal Room', tag: 'SIG', color: '#edca77', shape: 'hex', symbol: 'bull', motto: 'Hi', createdAt: '2026-12-02T00:00:00.000Z' } as ClanView;

describe('the clan this device shows', () => {
  beforeEach(() => store.clear());
  it('leaves a clan on this device alone until an online one takes its place', () => {
    expect(syncClan(local, false, undefined)).toBe(local);
    expect(syncClan(local, true, undefined)).toBe(local);
    expect(syncClan(local, true, null)).toBe(local);
    expect(syncClan(local, true, mine)).toMatchObject({ name: 'Signal Room', online: 'clan_1' });
  });
  it('keeps the same object while nothing changes, and through a server that does not answer', () => {
    const now = syncClan(null, true, mine);
    expect(syncClan(now, true, { ...mine })).toBe(now);
    expect(syncClan(now, true, undefined)).toBe(now);
    expect(syncClan(now, true, { ...mine, motto: 'New' })?.motto).toBe('New');
  });
  it('has no clan after leaving, and brings the one on this device back when signed out', () => {
    const now = syncClan(local, true, mine);
    expect(syncClan(now, true, null)).toBeNull();
    expect(syncClan(now, false, undefined)).toEqual(local);
    expect(syncClan(syncClan(null, true, mine), false, undefined)).toBeNull();
  });
});

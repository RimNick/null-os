import { useSyncExternalStore } from 'react';
import { claimDaily, cleanBook, countMatch, dailyView, DAY_MS, makeItem, openChest, type LootBook, type MatchFacts, type Prize, type Rarity, type SpinOutcome } from '../../core/loot/loot';
import { decodeAvatar, DEFAULT_AVATAR, encodeAvatar, type Avatar } from '../../core/avatar/avatar';
import type { BannerId } from '../../core/cosmetics/items';
import { load, save } from '../storage';
import { online, useOnline } from '../net/online';
import { owns, withFinish } from '../state/cosmetics';
import type { Profile } from '../state/profile';

/**
 * WHERE CHESTS ARE KEPT (0.3.43). Connected to a NULL server, the account's book on the server is the real one: the
 * server rolls, and this device only asks. Playing offline there is nobody to ask, so this device keeps its own book, and
 * what comes out of it is owned on this device only. The two never mix.
 */
export type Where = 'account' | 'device';
const KEY = 'null.loot.v1';
const listeners = new Set<() => void>();
let device: LootBook = cleanBook(load<Record<string, unknown>>(KEY, {}));
const setDevice = (b: LootBook) => { device = b; save(KEY, b); listeners.forEach((l) => l()); };
const roll = () => { const u = new Uint32Array(2); crypto.getRandomValues(u); return ((u[0] >>> 5) * 67108864 + (u[1] >>> 6)) / 9007199254740992; };

export type LootState = { where: Where; book: LootBook; /** This device's own book, when the account's is the one in use. */ offline: LootBook | null; /** Milliseconds the server's clock is ahead of this one. */ skew: number; /** Signed in, but the account's chests cannot be reached right now. */ away: boolean };
export function useLoot(): LootState {
  const net = useOnline(), mine = useSyncExternalStore((l) => { listeners.add(l); return () => { listeners.delete(l); }; }, () => device, () => device);
  return net.loot ? { where: 'account', book: net.loot.book, offline: mine, skew: net.loot.skew, away: false } : { where: 'device', book: mine, offline: null, skew: 0, away: !!net.account && net.prefs.enabled };
}
/** Chests and the daily chest waiting, for the number on the menu. */
export const lootBadge = (s: LootState) => Object.values(s.book.chests).reduce((a, b) => a + b, 0) + (dailyView(s.book, Date.now() + s.skew).ready ? 1 : 0);
/** Time until the next daily chest, in words. */
export function untilNextDay(now: number): string { const m = Math.max(1, Math.ceil((DAY_MS - (now % DAY_MS)) / 60_000)); return m >= 60 ? `${Math.floor(m / 60)} h ${m % 60} min` : `${m} min`; }

/** Give an item to this device's profile. The server never takes chest items from here. */
export const gain = (p: Profile, key: string): Profile => ((p.earnedItems ?? []).includes(key) ? p : { ...p, earnedItems: [...(p.earnedItems ?? []), key] });

export async function openOne(where: Where, chest: Rarity, profile: Profile): Promise<Prize> {
  if (where === 'account') { const a = await online.askLoot({ t: 'lootOpen', chest }); if (!a.prize) throw new Error('The server gave no answer.'); return a.prize; }
  const r = openChest(device, chest, (k) => owns(profile, k), roll);
  if (!r) throw new Error('You have no chest of that kind.');
  setDevice(r.book);
  return r.prize;
}
export async function makeOne(where: Where, key: string, profile: Profile): Promise<void> {
  if (where === 'account') { await online.askLoot({ t: 'lootMake', key }); return; }
  const r = makeItem(device, key, (k) => owns(profile, k));
  if (!r) throw new Error('You need more shards for that.');
  setDevice(r.book);
}
export async function collectDaily(where: Where): Promise<Rarity> {
  if (where === 'account') { const a = await online.askLoot({ t: 'lootDaily' }); if (!a.daily) throw new Error('The server gave no answer.'); return a.daily; }
  const r = claimDaily(device, Date.now());
  if (!r) throw new Error('You already collected today\'s chest.');
  setDevice(r.book);
  return r.chest;
}
export type MatchLoot = { outcome: SpinOutcome; where: Where };
/** A match that ran on this device is over. Signed in, only a match against bots counts, and the server decides. */
export async function matchPlayed(m: MatchFacts): Promise<MatchLoot | null> {
  if (online.getSnapshot().loot) {
    if (m.mode !== 'bots') return null;
    const a = await online.askLoot({ t: 'lootMatch', trades: m.trades, seconds: Math.round(m.seconds) });
    return a.spin ? { outcome: a.spin, where: 'account' } : null;
  }
  const r = countMatch(device, m, roll);
  if (!r) return null;
  setDevice(r.book);
  return { outcome: r.outcome, where: 'device' };
}

/** Put on an item that came out of a chest. */
export function wearItem(p: Profile, key: string): Profile {
  const i = key.indexOf(':'), kind = key.slice(0, i), id = key.slice(i + 1);
  if (kind === 'banner') return { ...p, banner: id as BannerId };
  if (kind === 'title') return { ...p, title: id };
  if (kind === 'win' || kind === 'loss') return withFinish(p, kind, id);
  if (!kind.startsWith('avatar.')) return p;
  return { ...p, avatar: encodeAvatar({ ...(decodeAvatar(p.avatar) ?? DEFAULT_AVATAR), [kind.slice(7)]: id } as Avatar) };
}
export function isWorn(p: Profile, key: string): boolean {
  const i = key.indexOf(':'), kind = key.slice(0, i), id = key.slice(i + 1);
  if (kind === 'banner') return p.banner === id;
  if (kind === 'title') return p.title === id;
  if (kind === 'win' || kind === 'loss') return p.finish?.[kind] === id;
  const a = decodeAvatar(p.avatar) as Record<string, string> | null;
  return a?.[kind.slice(7)] === id;
}

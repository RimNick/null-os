import { COSMETICS, COSMETIC_KINDS, cosmetic } from './catalog';
import type { CosmeticsRecord } from './types';

export type { CosmeticItem, CosmeticsRecord } from './types';

export const emptyCosmetics = (): CosmeticsRecord => ({ earned: [], granted: [], blocked: [] });

/**
 * Does a player own this item? Blocked is final, even for something they earn again. `earnedHere` is for unlocks worked
 * out from the profile (rank, Season Track, achievements) that the server does not record itself.
 */
export function ownsItem(key: string, c: CosmeticsRecord | null | undefined, earnedHere = false): boolean {
  if (c?.blocked.includes(key)) return false;
  if (earnedHere || cosmetic(key)?.free) return true;
  if (!c) return false;
  return !!c.all || c.earned.includes(key) || c.granted.includes(key) || c.granted.includes(`${key.split(':')[0]}:*`);
}

export type ItemChange = 'grant' | 'block' | 'reset';

/**
 * Admin change to a player's items. `what` is 'all', a list of item keys, or whole kinds as "kind:*".
 *  grant: they own it (a block is lifted). block: they cannot use it, however they got it. reset: back to what they earned.
 * Returns the new record; throws on an unknown key.
 */
export function changeItems(cur: CosmeticsRecord | null | undefined, change: ItemChange, what: 'all' | string[]): CosmeticsRecord {
  const c = cur ?? emptyCosmetics();
  if (what === 'all') {
    if (change === 'grant') return { earned: c.earned, granted: [], blocked: [], all: true };
    if (change === 'reset') return { earned: c.earned, granted: [], blocked: [] };
    return { earned: c.earned, granted: [], blocked: COSMETICS.filter((x) => !x.fallback).map((x) => x.key) };
  }
  const granted = new Set(c.granted), blocked = new Set(c.blocked);
  let all = c.all;
  for (const w of what) {
    const kind = w.endsWith(':*') ? w.slice(0, -2) : null;
    if (kind !== null ? !COSMETIC_KINDS.includes(kind) : !cosmetic(w)) throw new Error(`Unknown item: ${w}`);
    const keys = kind !== null ? COSMETICS.filter((x) => x.kind === kind).map((x) => x.key) : [w];
    if (change === 'grant') { granted.add(w); for (const k of keys) blocked.delete(k); }
    else if (change === 'block') { granted.delete(w); for (const k of keys) { granted.delete(k); if (!cosmetic(k)!.fallback) blocked.add(k); } }
    else {
      for (const k of keys) blocked.delete(k);
      // Resetting something that came with "everything" or a whole kind keeps the rest of that grant.
      if (all) { all = undefined; for (const k of COSMETIC_KINDS) granted.add(`${k}:*`); }
      const own = `${keys[0].split(':')[0]}:*`;
      if (kind === null && granted.delete(own)) for (const x of COSMETICS) if (`${x.kind}:*` === own) granted.add(x.key);
      granted.delete(w); for (const k of keys) granted.delete(k);
    }
  }
  return { earned: c.earned, granted: [...granted], blocked: [...blocked], ...(all ? { all: true } : {}) };
}

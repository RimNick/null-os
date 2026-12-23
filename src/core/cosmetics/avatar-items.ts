import { COLOR_SLOTS, DEFAULT_AVATAR, DYES, PART_SLOTS, PARTS, SKINS, decodeAvatar, encodeAvatar, type Avatar } from '../avatar/avatar';
import { SERVER_METRICS, unlockMet, unlockText, type Metrics, type Unlock } from '../avatar/unlocks';
import type { CosmeticItem } from './types';

/**
 * Every avatar part, skin and colour as a cosmetic (0.3.34). Keys: "avatar.<slot>:<id>", with "avatar.skin" and
 * "avatar.dye" for colours. The artwork and the unlock live together in src/core/avatar.
 */
type Row = { key: string; kind: string; id: string; name: string; u: Unlock };
const rows: Row[] = [
  ...PART_SLOTS.flatMap((s) => PARTS[s].map((p) => ({ key: `avatar.${s}:${p.id}`, kind: `avatar.${s}`, id: p.id, name: p.name, u: p.u ?? null }))),
  ...SKINS.map((s) => ({ key: `avatar.skin:${s.id}`, kind: 'avatar.skin', id: s.id, name: s.name, u: s.u ?? null })),
  ...DYES.map((s) => ({ key: `avatar.dye:${s.id}`, kind: 'avatar.dye', id: s.id, name: s.name, u: s.u ?? null })),
];
/** Colours in the starting look must stay usable, so the first dye stands in for a blocked one. */
export const FALLBACK_DYE = DYES[0].id;
const fallbackOf = (kind: string) => (kind === 'avatar.dye' ? FALLBACK_DYE : (DEFAULT_AVATAR as Record<string, string>)[kind.slice(7)]);

export const AVATAR_ITEMS: CosmeticItem[] = rows.map((r) => ({ key: r.key, kind: r.kind, name: r.name, how: r.u ? `${unlockText(r.u)}.` : 'Everyone has it.', ...(r.u ? {} : { free: true }), ...(r.id === fallbackOf(r.kind) ? { fallback: true } : {}) }));

export const AVATAR_UNLOCKS: ReadonlyMap<string, Unlock> = new Map(rows.map((r) => [r.key, r.u]));

/** Player icons (removed in 0.3.41) and the avatar backgrounds that took their place. The two free icons need none. */
const OLD_ICONS: Record<string, string> = { 'candle-crown': 'candlecrown', orbit: 'orbiter', ledger: 'ledger', apex: 'apex' };
/** Item keys saved before 0.3.41, with each icon swapped for its background. */
export function withoutIcons(keys: string[]): string[] {
  if (!keys.some((k) => k.startsWith('emblem:'))) return keys;
  return [...new Set(keys.flatMap((k) => {
    if (!k.startsWith('emblem:')) return [k];
    const id = k.slice(7);
    return (id === '*' ? Object.values(OLD_ICONS) : OLD_ICONS[id] ? [OLD_ICONS[id]] : []).map((b) => `avatar.bg:${b}`);
  }))];
}

/** Items whose task is met by these numbers. */
export const unlockedBy = (m: Metrics) => rows.filter((r) => r.u && unlockMet(r.u, m)).map((r) => r.key);
/** Tasks only the server can confirm (online play). A client claiming them is ignored. */
export const serverOnly = (key: string) => { const u = AVATAR_UNLOCKS.get(key); return !!u && SERVER_METRICS.includes(u[0]); };

/** Every item a look uses. */
export const itemsIn = (a: Avatar): string[] => [...new Set([`avatar.skin:${a.skin}`, ...PART_SLOTS.map((s) => `avatar.${s}:${a[s]}`), ...COLOR_SLOTS.map((s) => `avatar.dye:${a[s]}`)])];

/** The same look with anything not owned swapped for the starting option. */
export function onlyOwned(a: Avatar, owns: (key: string) => boolean): Avatar {
  const out = { ...a };
  if (!owns(`avatar.skin:${a.skin}`)) out.skin = DEFAULT_AVATAR.skin;
  for (const s of PART_SLOTS) if (!owns(`avatar.${s}:${a[s]}`)) out[s] = DEFAULT_AVATAR[s];
  for (const s of COLOR_SLOTS) if (!owns(`avatar.dye:${a[s]}`)) out[s] = owns(`avatar.dye:${DEFAULT_AVATAR[s]}`) ? DEFAULT_AVATAR[s] : FALLBACK_DYE;
  return out;
}
/** Clean a code from a client: known parts only, owned parts only. Null when it is not an avatar code. */
export function cleanAvatar(code: unknown, owns: (key: string) => boolean): string | null {
  const a = decodeAvatar(code);
  return a && encodeAvatar(onlyOwned(a, owns));
}

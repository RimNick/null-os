import { cleanAvatar } from '../../core/cosmetics/avatar-items';
import { cosmetic } from '../../core/cosmetics/catalog';
import { cleanFinish, finishDef, type FinishKind, type FinishPair } from '../../core/cosmetics/finish-items';
import { ownsItem } from '../../core/cosmetics/ownership';
import type { CosmeticsRecord } from '../../core/cosmetics/types';
import { rankIndex, RANK_TIERS } from '../../core/scoring/ranks';
import { drillAccuracy, loadAcademy } from './academy';
import { BANNERS, EMBLEMS, isUnlocked, seasonBank, seasonLevel, type Profile } from './profile';
import { EMPTY_STATS, TITLES, unlocked, type TitleCtx } from './progression';

/**
 * WHAT YOU OWN (0.3.32): unlocks worked out from the profile on this device, plus what the server recorded, granted or
 * blocked for the signed-in account. The online service keeps `server` up to date.
 */
let server: CosmeticsRecord | null = null;
export const setCosmetics = (c: CosmeticsRecord | null) => { server = c; };

export function titleCtx(profile: Profile): TitleCtx {
  const a = loadAcademy();
  return { achievements: profile.achievements, stats: { ...EMPTY_STATS, ...(profile.stats ?? {}) }, level: seasonLevel(profile), bank: seasonBank(profile), lessonsDone: Object.keys(a.lessons).length,
    drills: { played: a.drills.played, sound: Math.round((drillAccuracy(a) ?? 0) * a.drills.played) }, lifetimeTrades: profile.lifetime.trades, badges: profile.badges ?? [] };
}

/** Unlocked by this profile's own progress, before anything the server says. */
export function earnedHere(p: Profile, key: string): boolean {
  const i = key.indexOf(':'), kind = key.slice(0, i), id = key.slice(i + 1);
  switch (kind) {
    case 'emblem': { const e = EMBLEMS.find((x) => x.id === id); return !!e && isUnlocked(p, e.unlock); }
    case 'banner': { const b = BANNERS.find((x) => x.id === id); return !!b && isUnlocked(p, b.unlock); }
    case 'pattern': return (unlocked(seasonLevel(p), p.kept).patterns as Set<string>).has(id);
    case 'accent': return (unlocked(seasonLevel(p), p.kept).accents as Set<string>).has(id);
    case 'title': return (p.kept ?? []).includes(key) || (TITLES.find((t) => t.id === id)?.earned(titleCtx(p)) ?? false);
    case 'border': return RANK_TIERS.indexOf(id as (typeof RANK_TIERS)[number]) <= RANK_TIERS.indexOf(p.highestRank.tier) && rankIndex(p.highestRank) >= 0;
    case 'badge': return (p.badges ?? []).includes(id);
    case 'win': case 'loss': { const f = finishDef(kind, id); return !!f && (isUnlocked(p, f.unlock) || (p.earnedItems ?? []).includes(key)); }
    default: return kind.startsWith('avatar.') && (p.earnedItems ?? []).includes(key);
  }
}
export const owns = (p: Profile, key: string, c: CosmeticsRecord | null = server) => ownsItem(key, c, earnedHere(p, key));

/** The win and loss animations that play for this player: their choice, or the starting one for anything not owned. */
export const myFinish = (p: Profile, c: CosmeticsRecord | null = server): FinishPair => cleanFinish(p.finish, (key) => owns(p, key, c));
export const withFinish = (p: Profile, kind: FinishKind, id: string): Profile => ({ ...p, finish: { ...myFinish(p), [kind]: id } });

/** Badges to show: earned ones plus any the NULL team gave, minus blocked ones. */
export function badgesOf(p: Profile, all: string[], c: CosmeticsRecord | null = server): string[] {
  return [...new Set([...(p.badges ?? []), ...all])].filter((id) => (cosmetic(`badge:${id}`) ? owns(p, `badge:${id}`, c) : true));
}

/** Take off anything the player is wearing but no longer owns. Returns the same object when nothing changes. */
export function wearOnlyOwned(p: Profile, c: CosmeticsRecord | null = server): Profile {
  const next: Partial<Profile> = {};
  if (!owns(p, `emblem:${p.emblem}`, c)) next.emblem = 'twin-slash';
  if (!owns(p, `banner:${p.banner}`, c)) next.banner = 'obsidian';
  if (p.pattern && !owns(p, `pattern:${p.pattern}`, c)) next.pattern = 'default';
  if (p.accent && !owns(p, `accent:${p.accent}`, c)) next.accent = 'default';
  if (p.title && !owns(p, `title:${p.title}`, c)) next.title = 'trader';
  if (p.border !== 'auto' && !owns(p, `border:${p.border}`, c)) next.border = 'auto';
  const avatar = p.avatar && cleanAvatar(p.avatar, (key) => owns(p, key, c));
  if (avatar && avatar !== p.avatar) next.avatar = avatar;
  if (p.finish) { const f = myFinish(p, c); if (f.win !== p.finish.win || f.loss !== p.finish.loss) next.finish = f; }
  return Object.keys(next).length ? { ...p, ...next } : p;
}

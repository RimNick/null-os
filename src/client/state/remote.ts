import type { GameSnapshot, QueuedOp, RemoteOp, StatField } from '../../core/remote/remote';
import { decodeAvatar, DEFAULT_AVATAR, encodeAvatar } from '../../core/avatar/avatar';
import { DEFAULT_FINISH } from '../../core/cosmetics/finish-items';
import { STAT_FIELDS } from '../../core/remote/remote';
import { BOSSES } from '../../core/boss/bosses';
import { levelStart } from '../../core/cosmetics/level';
import { COSMETICS } from '../../core/cosmetics/catalog';
import { applyLp, rankIndex } from '../../core/scoring/ranks';
import type { AcademyProgress } from './academy';
import { DEFAULT_ACADEMY } from './academy';
import type { BossRecords } from './bosses';
import { completeAll, current, view, type ChallengeState } from './challenges';
import { earnedHere, myFinish, withFinish } from './cosmetics';
import type { Clan } from './local';
import { load, save } from '../storage';
import { ACHIEVEMENTS, DEFAULT_PROFILE, levelOf, totalXp, type Profile } from './profile';
import { EMPTY_STATS } from './progression';

/** Everything on this device that the NULL team can change from the admin panel (0.3.32). */
export type LocalState = { profile: Profile; challenges: ChallengeState; academy: AcademyProgress; bosses: BossRecords; clan: Clan | null; forgetAutopilot?: boolean };

const setRank = (p: Profile, rank: Profile['rank']): Profile => ({ ...p, rank, highestRank: rankIndex(rank) > rankIndex(p.highestRank) ? rank : p.highestRank });

/** Apply one change. Pure: returns the new state. */
export function applyOp(s: LocalState, o: RemoteOp, lessonIds: string[], now = new Date()): LocalState {
  const p = s.profile, at = now.toISOString();
  switch (o.op) {
    case 'rank': return { ...s, profile: setRank(p, { tier: o.tier, division: o.division, lp: o.lp }) };
    case 'lp': return { ...s, profile: setRank(p, applyLp(p.rank, o.delta).rank) };
    case 'xp': return { ...s, profile: { ...p, totalXp: totalXp(p), season: { ...p.season, xp: o.xp } } };
    case 'playerLevel': return { ...s, profile: { ...p, totalXp: levelStart(o.level) } };
    case 'achievement': {
      const ids = o.id === 'all' ? ACHIEVEMENTS.map((a) => a.id) : [o.id];
      const achievements = { ...p.achievements };
      for (const id of ids) { if (o.on) achievements[id] ??= at; else delete achievements[id]; }
      return { ...s, profile: { ...p, achievements, featured: p.featured.filter((f) => achievements[f]) } };
    }
    case 'equip': {
      const i = o.key.indexOf(':'), kind = o.key.slice(0, i), id = o.key.slice(i + 1);
      if (kind === 'win' || kind === 'loss') return { ...s, profile: withFinish(p, kind, id) };
      return { ...s, profile: { ...p, [kind]: id } as Profile };
    }
    case 'avatar': return { ...s, profile: { ...p, avatar: encodeAvatar({ ...(decodeAvatar(p.avatar) ?? DEFAULT_AVATAR), ...o.look }) } };
    case 'motto': return { ...s, profile: { ...p, motto: o.text } };
    case 'stat': {
      const [group, field, part] = o.field.split('.') as ['season' | 'lifetime' | 'stats', string, string?];
      const base = group === 'stats' ? { ...EMPTY_STATS, ...(p.stats ?? {}) } : p[group];
      const value = part ? { ...(base as unknown as Record<string, Record<string, number> | undefined>)[field], [part]: o.value } : o.value;
      return { ...s, profile: { ...p, [group]: { ...base, [field]: value } } as Profile };
    }
    case 'challenges': {
      const c = current(s.challenges, now);
      const next = o.done ? completeAll(c) : { ...c, daily: { ...c.daily, progress: {}, claimed: [] }, weekly: { ...c.weekly, progress: {}, claimed: [] } };
      return { ...s, challenges: { version: 1, daily: o.period === 'weekly' ? c.daily : next.daily, weekly: o.period === 'daily' ? c.weekly : next.weekly } };
    }
    case 'academy': return { ...s, academy: o.done ? { ...s.academy, lessons: { ...Object.fromEntries(lessonIds.map((id) => [id, at])), ...s.academy.lessons } } : DEFAULT_ACADEMY };
    case 'boss': {
      const bosses = { ...s.bosses };
      for (const id of o.id === 'all' ? BOSSES.map((b) => b.id as string) : [o.id]) {
        if (!o.won) { delete bosses[id]; continue; }
        const r = bosses[id] ?? { attempts: 0, wins: 0, bestReturn: null };
        if (!r.wins) bosses[id] = { ...r, attempts: Math.max(1, r.attempts), wins: 1, firstWinAt: at };
      }
      return { ...s, bosses };
    }
    case 'clan': return { ...s, clan: o.clan ? { motto: '', createdAt: at, seed: `clan-${o.clan.tag}-${now.getTime().toString(36)}`, ...(s.clan ?? {}), ...o.clan } : null };
    case 'autopilot-memory': return { ...s, forgetAutopilot: true };
    case 'reset': return { ...s, profile: o.what === 'season' ? { ...p, totalXp: totalXp(p), season: { ...DEFAULT_PROFILE.season, bank: p.season.bank } } : { ...DEFAULT_PROFILE, name: p.name, avatar: encodeAvatar(DEFAULT_AVATAR), finish: { ...DEFAULT_FINISH }, season: { ...DEFAULT_PROFILE.season, bank: p.season.bank } } };
  }
  return s; // a change from a newer server: leave everything as it is
}

// Applied change ids, so a change the server sends twice (a lost confirmation) is applied once.
const KEY = 'null.remote-applied.v1';
const applied = () => load<{ ids: string[] }>(KEY, { ids: [] }).ids;
export function freshOps(ops: QueuedOp[], done = applied()): QueuedOp[] { return ops.filter((q) => !done.includes(q.id)); }
export function rememberOps(ids: string[]) { save(KEY, { ids: [...applied(), ...ids].slice(-1000) }); }

/** What the admin panel sees of this profile. No journal notes, strategies or settings: only counts. */
export function snapshotOf(s: LocalState, extra: { version: string; strategies: number; personalSessions: number }): GameSnapshot {
  const p = s.profile, st = { ...EMPTY_STATS, ...(p.stats ?? {}) };
  const groups = { ...p, stats: st } as unknown as Record<string, unknown>;
  const stat = (f: StatField) => Number(f.split('.').reduce<unknown>((o, k) => (o as Record<string, unknown> | undefined)?.[k], groups) ?? 0);
  return {
    ...extra, rank: p.rank, highestRank: p.highestRank, xp: p.season.xp ?? 0, level: levelOf(p).level, achievements: Object.keys(p.achievements),
    wearing: { title: p.title ?? 'trader', banner: p.banner, pattern: p.pattern ?? 'default', accent: p.accent ?? 'default', border: p.border, ...myFinish(p) }, motto: p.motto ?? '', badges: p.badges ?? [],
    owned: COSMETICS.filter((c) => !c.free && earnedHere(p, c.key)).map((c) => c.key),
    stats: Object.fromEntries((Object.keys(STAT_FIELDS) as StatField[]).map((f) => [f, stat(f)])),
    challenges: view(s.challenges, s.academy).map((v) => ({ text: v.text, period: v.period, have: v.have, need: v.need, claimed: v.claimed })),
    lessons: Object.keys(s.academy.lessons).length, drills: s.academy.drills.played,
    bosses: Object.fromEntries(Object.entries(s.bosses).map(([id, b]) => [id, { attempts: b.attempts, wins: b.wins }])),
    clan: s.clan ? { name: s.clan.name, tag: s.clan.tag } : null,
  };
}

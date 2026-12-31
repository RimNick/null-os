import { avatarPiece, decodeAvatar, DEFAULT_AVATAR, type Avatar } from '../avatar/avatar';
import { BOSSES } from '../boss/bosses';
import { cosmetic } from '../cosmetics/catalog';
import { ACHIEVEMENTS } from '../cosmetics/items';
import { DIVISIONS, RANK_TIERS, type Rank, type RankTier } from '../scoring/ranks';

/**
 * REMOTE CONTROL (0.3.32): what the admin panel can change on a player's own device, and what the game reports back.
 *
 * Rank, XP, achievements, statistics, challenges, Academy, Boss Battles and the clan live in the player's profile on
 * their device, not on the server. So the server keeps a list of changes per player and sends it when they are online;
 * the game applies each change once and confirms it. A player who is offline gets the changes when they next connect.
 * Real-money trading (the Developer tab) is deliberately not here and must never be added.
 */
export type RemoteOp =
  | { op: 'rank'; tier: RankTier; division: number | null; lp: number }
  | { op: 'lp'; delta: number }
  | { op: 'xp'; xp: number }
  /** 0.3.69: the permanent player level. */
  | { op: 'playerLevel'; level: number }
  | { op: 'achievement'; id: string; on: boolean }
  | { op: 'equip'; key: string }
  /** 0.3.54: put these pieces on their avatar; the rest of the look stays. */
  | { op: 'avatar'; look: Partial<Avatar> }
  | { op: 'motto'; text: string }
  | { op: 'stat'; field: StatField; value: number }
  | { op: 'challenges'; period: 'daily' | 'weekly' | 'both'; done: boolean }
  | { op: 'academy'; done: boolean }
  | { op: 'boss'; id: string; won: boolean }
  | { op: 'clan'; clan: { name: string; tag: string; color: string } | null }
  | { op: 'autopilot-memory' }
  | { op: 'reset'; what: 'season' | 'everything' };
export type QueuedOp = { id: string; at: string; change: RemoteOp };

export const STAT_FIELDS = {
  'season.matches': 'Season matches', 'season.wins': 'Season wins', 'lifetime.matches': 'Lifetime matches', 'lifetime.wins': 'Lifetime wins',
  'lifetime.trades': 'Lifetime trades', 'lifetime.profitableTrades': 'Profitable trades', 'stats.curStreak': 'Current win streak', 'stats.bestStreak': 'Best win streak',
  'stats.longWins': 'Long-hold wins', 'stats.quickWins': 'Quick wins', 'stats.blitzWins': 'Blitz wins', 'stats.blitzMatches': 'Blitz matches', 'stats.historicalMatches': 'Real-history matches',
  'stats.comebacks': 'Comebacks', 'stats.teamWins': 'Team wins',
  // 0.3.54: these decide avatar unlocks.
  'stats.formatWins.duel': '1v1 wins', 'lifetime.tierCounts.gold': 'Gold trades', 'lifetime.tierCounts.amethyst': 'Amethyst trades', 'lifetime.tierCounts.emerald': 'Emerald trades',
} as const;
export type StatField = keyof typeof STAT_FIELDS;
/** The highest player level the panel sets and the server passes on. */
export const MAX_LEVEL = 9999;

/** Kinds a player wears one of. */
export const WORN_KINDS = ['title', 'banner', 'pattern', 'accent', 'border', 'win', 'loss'];

/**
 * The first version whose game knows a change. An older game must never be sent it: the server keeps it until the player
 * has updated. A game says its version shortly after it connects.
 */
export const opNeeds = (o: RemoteOp): string => (o.op === 'playerLevel' ? '0.3.69' : o.op === 'avatar' || (o.op === 'stat' && o.field.split('.').length > 2) ? '0.3.54' : '0.3.32');
export function versionAtLeast(have: string | undefined, need: string): boolean {
  const n = (v: string) => v.split('.').map((x) => parseInt(x, 10) || 0), a = n(have ?? ''), b = n(need);
  for (let i = 0; i < b.length; i++) if ((a[i] ?? 0) !== b[i]) return (a[i] ?? 0) > b[i];
  return true;
}

const int = (v: unknown, min: number, max: number, what: string) => {
  const n = typeof v === 'number' ? v : typeof v === 'string' && v.trim() ? Number(v) : NaN;
  if (!Number.isInteger(n) || n < min || n > max) throw new Error(`${what}: a whole number from ${min.toLocaleString('en-US')} to ${max.toLocaleString('en-US')}.`);
  return n;
};
const NAME = /[^\p{L}\p{N} _.'\-]/gu;

/** Check a change from the panel. Throws with a readable message. */
export function checkOp(raw: unknown): RemoteOp {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  switch (r.op) {
    case 'rank': {
      const tier = r.tier as RankTier;
      if (!RANK_TIERS.includes(tier)) throw new Error('Unknown rank.');
      const apex = RANK_TIERS.indexOf(tier) >= RANK_TIERS.indexOf('Master');
      return { op: 'rank', tier, division: apex ? null : int(r.division, 0, DIVISIONS.length - 1, 'Division'), lp: int(r.lp ?? 0, 0, apex ? 100_000 : 99, 'LP') };
    }
    case 'lp': { const delta = int(r.delta, -5000, 5000, 'LP change'); if (!delta) throw new Error('Enter an LP change that is not 0.'); return { op: 'lp', delta }; }
    case 'xp': return { op: 'xp', xp: int(r.xp, 0, 1_000_000, 'Season XP') };
    case 'playerLevel': return { op: 'playerLevel', level: int(r.level, 1, MAX_LEVEL, 'Player level') };
    case 'achievement':
      if (r.id !== 'all' && !ACHIEVEMENTS.some((a) => a.id === r.id)) throw new Error('Unknown achievement.');
      return { op: 'achievement', id: String(r.id), on: r.on === true };
    case 'equip': {
      const c = typeof r.key === 'string' ? cosmetic(r.key) : undefined;
      if (!c || !WORN_KINDS.includes(c.kind)) throw new Error('That item cannot be put on from here.');
      return { op: 'equip', key: c.key };
    }
    case 'avatar': {
      if (typeof r.code === 'string') {
        const look = r.code === 'default' ? DEFAULT_AVATAR : decodeAvatar(r.code.trim());
        if (!look) throw new Error('That is not an avatar code.');
        return { op: 'avatar', look };
      }
      const look = Object.entries((r.look && typeof r.look === 'object' ? r.look : {}) as Record<string, unknown>);
      if (!look.length || look.some(([slot, id]) => !avatarPiece(slot, id))) throw new Error('Unknown avatar piece.');
      return { op: 'avatar', look: Object.fromEntries(look) as Partial<Avatar> };
    }
    case 'motto': return { op: 'motto', text: String(r.text ?? '').trim().slice(0, 40) };
    case 'stat':
      if (typeof r.field !== 'string' || !Object.hasOwn(STAT_FIELDS, r.field)) throw new Error('Unknown statistic.');
      return { op: 'stat', field: r.field as StatField, value: int(r.value, 0, 1_000_000, STAT_FIELDS[r.field as StatField]) };
    case 'challenges':
      if (r.period !== 'daily' && r.period !== 'weekly' && r.period !== 'both') throw new Error('Unknown challenge period.');
      return { op: 'challenges', period: r.period, done: r.done === true };
    case 'academy': return { op: 'academy', done: r.done === true };
    case 'boss':
      if (r.id !== 'all' && !BOSSES.some((b) => b.id === r.id)) throw new Error('Unknown boss.');
      return { op: 'boss', id: String(r.id), won: r.won === true };
    case 'clan': {
      if (r.clan === null) return { op: 'clan', clan: null };
      const c = (r.clan ?? {}) as Record<string, unknown>;
      const name = String(c.name ?? '').replace(NAME, '').trim().slice(0, 28), tag = String(c.tag ?? '').trim().toUpperCase();
      if (name.length < 3) throw new Error('Clan name: 3 to 28 characters.');
      if (!/^[A-Z0-9]{2,4}$/.test(tag)) throw new Error('Clan tag: 2 to 4 letters or numbers.');
      return { op: 'clan', clan: { name, tag, color: /^#[0-9a-fA-F]{6}$/.test(String(c.color)) ? String(c.color) : '#baff86' } };
    }
    case 'autopilot-memory': return { op: 'autopilot-memory' };
    case 'reset':
      if (r.what !== 'season' && r.what !== 'everything') throw new Error('Unknown reset.');
      return { op: 'reset', what: r.what };
  }
  throw new Error('Unknown change.');
}

/** One line for the change log. */
export function describeOp(o: RemoteOp): string {
  switch (o.op) {
    case 'rank': return `rank set to ${o.tier}${o.division === null ? '' : ` ${DIVISIONS[o.division]}`}, ${o.lp} LP`;
    case 'lp': return `${o.delta > 0 ? '+' : ''}${o.delta} LP`;
    case 'xp': return `season XP set to ${o.xp}`;
    case 'playerLevel': return `player level set to ${o.level}`;
    case 'achievement': return `${o.on ? 'gave' : 'removed'} ${o.id === 'all' ? 'all achievements' : `achievement ${ACHIEVEMENTS.find((a) => a.id === o.id)?.name}`}`;
    case 'equip': return `now wearing ${cosmetic(o.key)?.name} (${o.key})`;
    case 'avatar': return Object.keys(o.look).length > 3 ? 'avatar set to a full look' : `avatar now has ${Object.entries(o.look).map(([k, v]) => `${k} ${v}`).join(', ')}`;
    case 'motto': return o.text ? `motto set to "${o.text}"` : 'motto cleared';
    case 'stat': return `${STAT_FIELDS[o.field]} set to ${o.value}`;
    case 'challenges': return `${o.period === 'both' ? 'daily and weekly' : o.period} challenges ${o.done ? 'completed' : 'reset'}`;
    case 'academy': return o.done ? 'all Academy lessons completed' : 'Academy progress reset';
    case 'boss': return `${o.id === 'all' ? 'every boss' : BOSSES.find((b) => b.id === o.id)?.name} ${o.won ? 'marked beaten' : 'record cleared'}`;
    case 'clan': return o.clan ? `clan set to ${o.clan.name} [${o.clan.tag}]` : 'clan removed';
    case 'autopilot-memory': return 'Autopilot memory cleared';
    case 'reset': return o.what === 'season' ? 'season progress reset' : 'profile reset';
  }
}

// ---------------------------------------------------------------- what the game reports

/** The player's own profile as their game last reported it. Shown in the panel; never used to decide anything. */
export type GameSnapshot = {
  version: string;
  rank: Rank; highestRank: Rank; xp: number; achievements: string[];
  wearing: Record<string, string>; motto: string; badges: string[]; owned: string[];
  stats: Partial<Record<StatField, number>>;
  challenges: Array<{ text: string; period: string; have: number; need: number; claimed: boolean }>;
  lessons: number; drills: number;
  bosses: Record<string, { attempts: number; wins: number }>;
  clan: { name: string; tag: string } | null;
  strategies: number; personalSessions: number;
  /** 0.3.69: player level, also shown to other players. Absent = an older game. */
  level?: number;
};

const str = (v: unknown, max: number) => (typeof v === 'string' ? v.slice(0, max) : '');
const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? Math.round(v * 100) / 100 : 0);
const obj = (v: unknown) => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {});
const list = (v: unknown, max: number) => (Array.isArray(v) ? v.slice(0, max) : []);
const rank = (v: unknown): Rank => {
  const r = obj(v), tier = RANK_TIERS.includes(r.tier as RankTier) ? (r.tier as RankTier) : 'Iron';
  const apex = RANK_TIERS.indexOf(tier) >= RANK_TIERS.indexOf('Master');
  return { tier, division: apex ? null : Math.max(0, Math.min(3, Math.round(num(r.division)))), lp: Math.max(0, Math.min(100_000, Math.round(num(r.lp)))) };
};

/** Keep only known fields of a reported profile, within limits (the client is never trusted). */
export function cleanSnapshot(raw: unknown): GameSnapshot {
  const r = obj(raw), stats = obj(r.stats), bosses = obj(r.bosses), wearing = obj(r.wearing), clan = r.clan ? obj(r.clan) : null;
  return {
    ...(num(r.level) >= 1 ? { level: Math.min(MAX_LEVEL, Math.floor(num(r.level))) } : {}),
    version: str(r.version, 20), rank: rank(r.rank), highestRank: rank(r.highestRank), xp: num(r.xp),
    achievements: list(r.achievements, 200).filter((id) => ACHIEVEMENTS.some((a) => a.id === id)) as string[],
    wearing: Object.fromEntries(WORN_KINDS.map((k) => [k, str(wearing[k], 40)])), motto: str(r.motto, 40),
    badges: list(r.badges, 50).map((b) => str(b, 40)), owned: list(r.owned, 1000).filter((k): k is string => typeof k === 'string' && !!cosmetic(k)),
    stats: Object.fromEntries((Object.keys(STAT_FIELDS) as StatField[]).map((f) => [f, num(stats[f])])),
    challenges: list(r.challenges, 12).map((c) => { const x = obj(c); return { text: str(x.text, 90), period: str(x.period, 10), have: num(x.have), need: num(x.need), claimed: x.claimed === true }; }),
    lessons: num(r.lessons), drills: num(r.drills),
    bosses: Object.fromEntries(BOSSES.filter((b) => bosses[b.id]).map((b) => { const x = obj(bosses[b.id]); return [b.id, { attempts: num(x.attempts), wins: num(x.wins) }]; })),
    clan: clan ? { name: str(clan.name, 28), tag: str(clan.tag, 4) } : null,
    strategies: num(r.strategies), personalSessions: num(r.personalSessions),
  };
}

// ---------------------------------------------------------------- switches
/**
 * Parts of the game that can be switched off from the panel. The server enforces `server` ones for every player;
 * `game` ones are hidden by the game itself, while it is connected.
 */
export const SWITCHES = [
  { id: 'ranked', name: 'Online ranked matches', where: 'server' }, { id: 'casual', name: 'Online casual matches', where: 'server' },
  { id: 'standing', name: 'Online Last Trader Standing', where: 'server' }, { id: 'winner', name: 'Online Winner Takes All', where: 'server' },
  { id: 'autopilot', name: 'Autopilot in online casual', where: 'server' }, { id: 'parties', name: 'Parties', where: 'server' },
  { id: 'spectating', name: 'Watching live matches', where: 'server' }, { id: 'cups', name: 'Clan Cup entry and hosting', where: 'server' },
  { id: 'emotes', name: 'Emotes in online matches', where: 'server' },
  { id: 'friends', name: 'Adding friends', where: 'server' }, { id: 'signups', name: 'New accounts', where: 'server' },
  // 0.3.54
  { id: 'loot', name: 'Chests, rewards wheel and daily chest', where: 'server' }, { id: 'leaderboard', name: 'Global leaderboard', where: 'server' },
  { id: 'rematch', name: 'Rematches', where: 'server' }, { id: 'rivaltrades', name: 'Seeing other players\' trades', where: 'server' },
  { id: 'scenarios', name: 'Casual scenarios', where: 'server' }, { id: 'bounties', name: 'Bounties', where: 'server' },
  { id: 'shorts', name: 'Betting on a fall (shorting)', where: 'server' }, { id: 'boosts', name: 'Boosted trades', where: 'server' },
  { id: 'bosses', name: 'Boss Battles', where: 'game' }, { id: 'personal', name: 'Personal Trading', where: 'game' },
  { id: 'academy', name: 'Academy', where: 'game' }, { id: 'season', name: 'Season Track and challenges', where: 'game' },
  { id: 'workshop', name: 'Workshop', where: 'game' }, { id: 'clans', name: 'Clans', where: 'server' }, { id: 'custom', name: 'Custom lobbies', where: 'game' },
  { id: 'bots', name: 'Matches against bots', where: 'game' },
] as const;
export type SwitchId = (typeof SWITCHES)[number]['id'];

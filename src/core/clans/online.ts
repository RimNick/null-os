import type { CrestShape, CrestSymbol } from './crest';

/**
 * ONLINE CLANS (after 0.3.65): what the server and the game agree on. Real players only. Storage and rules live in server/clans.ts.
 * PROPOSED balancing values (AGENTS.md rule 9): keep them in CLAN_RULES.
 */
export const CLAN_RULES = {
  maxMembers: 50,
  /** Clans on the top list. */
  top: 50,
  log: 40,
  nameMin: 3, nameMax: 28, mottoMax: 60,
};
export type ClanRole = 'founder' | 'officer' | 'member';
export type ClanSort = 'week' | 'season';
export type ClanLook = { name: string; tag: string; motto: string; color: string; shape: CrestShape; symbol: CrestSymbol };
/** One line of the top list. */
export type ClanRow = ClanLook & { id: string; place: number; members: number; /** False: only with an invite code. */ open: boolean; level: number; week: number; season: number; matches: number };
export type ClanMemberView = { callsign: string; role: ClanRole; joinedAt: string; you: boolean; online: boolean; avatar?: string; rank: string | null; week: number; season: number; xp: number; matches: number; wins: number; profit: number };
export type ClanEvent =
  | { kind: 'match'; at: string; who: string; victory: boolean; placement: number; of: number; format: string; profit: number; xp: number }
  | { kind: 'founded' | 'joined' | 'left' | 'removed' | 'officer' | 'member' | 'founder'; at: string; who: string }
  | { kind: 'level'; at: string; level: number }
  | { kind: 'medal'; at: string; medal: string; tier: string };
/** A clan's own page. `code` and `log` are for its members only. */
export type ClanView = ClanRow & { createdAt: string; of: number; totals: { xp: number; matches: number; wins: number; profit: number }; people: ClanMemberView[]; code?: string; log?: ClanEvent[]; myRole?: ClanRole; /** The clan just ahead this week, or the one right behind when you are first. */ race?: ClanRow | null };
export type ClanList = { clans: ClanRow[]; total: number; mine: ClanRow | null };

/** Founders manage everybody, officers manage members. */
export const mayManage = (by: ClanRole, whom: ClanRole) => (by === 'founder' && whom !== 'founder') || (by === 'officer' && whom === 'member');

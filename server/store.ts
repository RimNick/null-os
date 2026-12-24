import { betterTrade, type BestTrade } from '../src/core/scoring/bestTrade';
import { cleanFinish, type FinishPair } from '../src/core/cosmetics/finish-items';
import { createHash, randomBytes } from 'node:crypto';
import { copyFileSync, mkdirSync, readFileSync, renameSync, writeFileSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import type { SeasonBank } from '../src/core/net/protocol';
import type { GameSnapshot, QueuedOp, RemoteOp } from '../src/core/remote/remote';
import { cosmetic } from '../src/core/cosmetics/catalog';
import { cleanAvatar, withoutIcons, unlockedBy } from '../src/core/cosmetics/avatar-items';
import { BOARD, byEarnings, canWinPrize, gapTo, MILESTONES, nextMilestone, prizesFor, seasonName, type BoardRow, type Rival, type SeasonBoard, type Standing } from '../src/core/season/season';
import { isSeasonKey } from '../src/core/season/items';
import { addChests, cleanBook, dayOf, RARITY_ORDER, type LootBook, type Rarity } from '../src/core/loot/loot';
import { DAY_WINDOW_MS, POT_RULES } from '../src/core/match/pot';
import { isLootKey } from '../src/core/cosmetics/loot-items';
import { changeItems, emptyCosmetics, ownsItem, type CosmeticsRecord, type ItemChange } from '../src/core/cosmetics/ownership';

/**
 * Player records and the authoritative Seasonal Bank.
 * Identity is a random token the server issues on first connect (no accounts yet);
 * only its SHA-256 hash is stored. One JSON file, written atomically.
 */
export type PlayerRecord = {
  id: string;
  tokenHash: string;
  name: string;
  createdAt: string;
  lastSeen: string;
  /** `reached`: the milestones already paid out this season. */
  season: { id: string; bank: number; matches: number; reached?: number[] };
  /** Final places of finished seasons, newest first. */
  pastSeasons?: SeasonResult[];
  /** Lifetime online matches (all seasons). */
  matches: number;
  /** Last rank label the client reported (display only; LP is applied client-side in this prototype). */
  rank?: string;
  /** 0.3.10: the last online matches, newest first (at most HISTORY_MAX). */
  history?: MatchRecord[];
  /** 0.3.12: Clan Cup trophies (cosmetic). */
  trophies?: Trophy[];
  /** 0.3.14 developer panel: ban (blocks online play and sign-in), inbox of team messages, bank adjustments. */
  banned?: { reason: string; at: string; until: string | null };
  inbox?: InboxMessage[];
  adjustments?: Array<{ at: string; delta: number; reason: string }>;
  /** 0.3.32: cosmetics earned, and granted or blocked by the admin panel. */
  cosmetics?: CosmeticsRecord;
  /** 0.3.34: avatar code, always limited to owned items. */
  avatar?: string;
  /** 0.3.38: chosen win and loss animations, always limited to owned items. */
  finish?: FinishPair;
  /** 0.3.44: chosen banner. A chest banner only while they own it. */
  banner?: string;
  /** 0.3.56: shows their rank badge in place of their avatar in the lobby. */
  badge?: true;
  /** 0.3.44: chests, shards, wheel and daily chest, and how many matches against bots their game reported today. */
  loot?: LootBook;
  lootReports?: { day: number; count: number; at: number };
  /** Chests given as a reward, newest first. */
  lootGiven?: Array<{ at: string; give: Partial<Record<Rarity, number>>; shards?: number; why: string }>;
  /** 0.3.34: online matches played to the end and won, for the online-only unlocks. */
  online?: { played: number; won: number };
  /** Best single trade in an online match, shown to the others on the match intro. */
  bestTrade?: BestTrade;
  /** 0.3.52 Winner Takes All: the real players met in the last 24 hours. */
  rivals?: Array<{ at: number; id: string }>;
  /** 0.3.32: the profile as the player's game last reported it, and panel changes their game has not applied yet. */
  game?: GameSnapshot & { at: string };
  remote?: QueuedOp[];
  /** 0.3.54, set in the admin panel: not on the leaderboard (so no season prize either), or no emotes. */
  flags?: { hidden?: true; muted?: true; /** Works on NULL: takes no beta spot. */ team?: true };
};
/** 0.3.41: player icons are gone. Records from earlier versions get the avatar background that replaced each one. */
function dropIcons(p: PlayerRecord) {
  const c = p.cosmetics;
  if (c) p.cosmetics = { ...c, earned: withoutIcons(c.earned), granted: withoutIcons(c.granted), blocked: withoutIcons(c.blocked) };
  if (p.remote) p.remote = p.remote.filter((q) => !(q.change.op === 'equip' && q.change.key.startsWith('emblem:')));
}
export const REMOTE_MAX = 200;
export type LootChange = { chests?: Partial<Record<Rarity, number>>; shards?: number; grown?: number; step?: number; dailyReady?: boolean };
export type SeasonResult = { seasonId: string; place: number | null; of: number; net: number };
export type InboxMessage = { id: string; text: string; from: string; at: string; broadcast: boolean; delivered: boolean };
export const INBOX_MAX = 50;
export const isBanned = (p: PlayerRecord | undefined, now = Date.now()) => !!p?.banned && (p.banned.until === null || Date.parse(p.banned.until) > now);
export type Trophy = { cupId: string; cup: string; tag: string; place: 1 | 2 | 3; trophy: 'gold' | 'silver' | 'bronze'; title: string; banner?: string; at: string };
export type MatchRecord = { at: string; format: string; preset: string; placement: number; of: number; profit: number; netReturn: number; /** 0.3.18, absent = ranked. */ mode?: 'casual' | 'standing' | 'winner'; /** 0.3.30: the player left early. */ left?: true };
export const HISTORY_MAX = 20;

type FileShape = { version: 1; players: PlayerRecord[] };
const hash = (token: string) => createHash('sha256').update(token).digest('hex');
const round2 = (x: number) => Math.round(x * 100) / 100;

export class PlayerStore {
  private byId = new Map<string, PlayerRecord>();
  private byToken = new Map<string, PlayerRecord>();
  private file: string;
  private timer: NodeJS.Timeout | null = null;

  constructor(dir: string, private seasonId: string) {
    mkdirSync(dir, { recursive: true });
    this.file = join(dir, 'players.json');
    if (existsSync(this.file)) {
      const data = JSON.parse(readFileSync(this.file, 'utf8')) as FileShape;
      for (const p of data.players) { dropIcons(p); this.byId.set(p.id, p); if (p.tokenHash) this.byToken.set(p.tokenHash, p); }
    }
    this.closeSeasons();
  }

  get size() { return this.byId.size; }

  /** Existing player for a token, or null. Rolls the Seasonal Bank over when the season changed. */
  find(token: string | undefined): PlayerRecord | null {
    if (!token || typeof token !== 'string' || token.length > 200) return null;
    const p = this.byToken.get(hash(token)) ?? null;
    if (p) this.rollSeason(p);
    return p;
  }

  create(name: string): { player: PlayerRecord; token: string } {
    const token = randomBytes(24).toString('base64url');
    const now = new Date().toISOString();
    const player: PlayerRecord = { id: `p_${randomBytes(6).toString('hex')}`, tokenHash: hash(token), name, createdAt: now, lastSeen: now, season: { id: this.seasonId, bank: 0, matches: 0 }, matches: 0 };
    this.byId.set(player.id, player);
    this.byToken.set(player.tokenHash, player);
    this.save();
    return { player, token };
  }

  get(id: string) { return this.byId.get(id); }

  /** Account-linked record: no client token (the account session is the credential). */
  createForAccount(name: string): PlayerRecord {
    const { player } = this.create(name);
    this.byToken.delete(player.tokenHash);
    player.tokenHash = '';
    return player;
  }

  remove(id: string) {
    const p = this.byId.get(id);
    if (!p) return;
    this.byId.delete(id);
    if (p.tokenHash) this.byToken.delete(p.tokenHash);
    this.save();
  }

  touch(p: PlayerRecord, name?: string, rank?: string) {
    p.lastSeen = new Date().toISOString();
    if (name) p.name = name;
    if (rank) p.rank = rank;
    this.save();
  }

  bank(p: PlayerRecord): SeasonBank {
    this.rollSeason(p);
    return { seasonId: p.season.id, net: p.season.bank };
  }

  /** Apply one match's profit (final equity minus starting capital; can be negative). */
  addProfit(id: string, profit: number, rec?: Omit<MatchRecord, 'at' | 'profit'>): SeasonBank | null {
    const p = this.byId.get(id);
    if (!p || !Number.isFinite(profit)) return null;
    this.rollSeason(p);
    p.season.bank = round2(p.season.bank + profit);
    if (!rec?.left) p.season.matches++; // a match you left does not count towards free Championship entry
    p.matches++;
    if (rec) p.history = [{ at: new Date().toISOString(), profit: round2(profit), ...rec }, ...(p.history ?? [])].slice(0, HISTORY_MAX);
    this.save();
    return this.bank(p);
  }

  /** Keep the player's best single trade. */
  recordTrades(id: string, result: Parameters<typeof betterTrade>[1]) {
    const p = this.byId.get(id), best = betterTrade(p?.bestTrade, result);
    if (p && best !== p.bestTrade) { p.bestTrade = best; this.save(); }
  }

  /** 0.3.14 developer panel: add or remove Seasonal Bank paper money, with a reason kept on the record. */
  adjustBank(id: string, delta: number, reason: string): SeasonBank | null {
    const p = this.byId.get(id);
    if (!p || !Number.isFinite(delta) || delta === 0) return null;
    this.rollSeason(p);
    p.season.bank = round2(p.season.bank + delta);
    p.adjustments = [{ at: new Date().toISOString(), delta: round2(delta), reason }, ...(p.adjustments ?? [])].slice(0, 100);
    this.save();
    return this.bank(p);
  }

  // ---------------------------------------------------------------- 0.3.52 Winner Takes All
  /** These players start a match for a pot together. */
  metForPot(ids: string[], now = Date.now()) {
    for (const id of ids) {
      const p = this.byId.get(id);
      if (p) p.rivals = [...(p.rivals ?? []).filter((r) => now - r.at < DAY_WINDOW_MS), ...ids.filter((x) => x !== id).map((x) => ({ at: now, id: x }))];
    }
    this.save();
  }
  /** Whether two players may still meet for a pot today. */
  mayMeetForPot(a: string, b: string, now = Date.now(), perDay = POT_RULES.sameRivalPerDay) {
    return (this.byId.get(a)?.rivals ?? []).filter((r) => r.id === b && now - r.at < DAY_WINDOW_MS).length < perDay;
  }

  all() { return [...this.byId.values()]; }

  // ---------------------------------------------------------------- 0.3.32 admin panel
  queueOp(id: string, change: RemoteOp): QueuedOp {
    const p = this.byId.get(id)!;
    if ((p.remote?.length ?? 0) >= REMOTE_MAX) throw new Error(`${p.name} already has ${REMOTE_MAX} changes waiting. They apply when the player next opens the game.`);
    const q: QueuedOp = { id: `op_${randomBytes(6).toString('hex')}`, at: new Date().toISOString(), change };
    // A full reset covers a look that is still waiting for a newer game, so that look must not arrive after it.
    const waiting = change.op === 'reset' && change.what === 'everything' ? (p.remote ?? []).filter((x) => x.change.op !== 'avatar') : p.remote ?? [];
    p.remote = [...waiting, q];
    this.save();
    return q;
  }
  /** The player's game confirmed these changes (or the panel withdrew them). */
  dropOps(id: string, ids: string[]) {
    const p = this.byId.get(id);
    if (!p?.remote?.length) return 0;
    const before = p.remote.length;
    p.remote = p.remote.filter((q) => !ids.includes(q.id));
    this.save();
    return before - p.remote.length;
  }
  setFlag(id: string, flag: 'hidden' | 'muted' | 'team', on: boolean) {
    const p = this.byId.get(id)!;
    p.flags = { ...p.flags, [flag]: on || undefined };
    this.save();
  }
  clearRivals(id: string) {
    for (const p of this.byId.values()) if (p.rivals?.length) p.rivals = p.id === id ? [] : p.rivals.filter((r) => r.id !== id);
    this.save();
  }
  /**
   * 0.3.54: change a player's chests, shards, wheel or daily chest. Chests and shards are added (or taken, below zero),
   * never past zero; the rest is set. What was given or taken is kept with the reason. Call hub.lootChanged(id) afterwards.
   */
  changeLoot(id: string, c: LootChange, why: string): LootBook | null {
    const p = this.byId.get(id);
    if (!p) return null;
    const b = cleanBook(p.loot), give: Partial<Record<Rarity, number>> = {}, chests = { ...b.chests };
    for (const k of RARITY_ORDER) { const n = Math.max(-b.chests[k], c.chests?.[k] ?? 0); if (n) { chests[k] += n; give[k] = n; } }
    const step = c.step ?? b.daily.step, today = dayOf(Date.now());
    p.loot = cleanBook({ ...b, chests, shards: b.shards + (c.shards ?? 0), grown: c.grown ?? b.grown, daily: { step, last: c.dailyReady ? (step ? today - 1 : 0) : b.daily.last } });
    const shards = p.loot.shards - b.shards;
    if (Object.keys(give).length || shards) p.lootGiven = [{ at: new Date().toISOString(), give, ...(shards ? { shards } : {}), why }, ...(p.lootGiven ?? [])].slice(0, 50);
    this.save();
    return p.loot;
  }
  /** 0.3.54: give a milestone's reward and mark it reached, or make it unreached so that it can be earned again. */
  setMilestone(id: string, at: number, on: boolean): boolean {
    const p = this.byId.get(id), m = MILESTONES.find((x) => x.at === at);
    if (!p || !m) return false;
    this.rollSeason(p);
    const paid = p.season.reached ?? [];
    if (paid.includes(at) === on) return false;
    p.season.reached = on ? [...paid, at].sort((a, b) => a - b) : paid.filter((x) => x !== at);
    if (on) { if (m.chests) this.giveChests(id, m.chests, `Milestone given by the NULL team: $${at.toLocaleString('en-US')}`); if (m.items) this.markEarned(id, m.items); }
    this.save();
    return true;
  }
  removeTrophy(id: string, cupId: string): boolean {
    const p = this.byId.get(id);
    const left = (p?.trophies ?? []).filter((t) => t.cupId !== cupId);
    if (!p || left.length === (p.trophies ?? []).length) return false;
    p.trophies = left; this.save();
    return true;
  }
  /** Set every Seasonal Bank (and season match count) to zero, after saving a copy of all players. Returns the copy's file name. */
  resetBanks(reason: string): string {
    this.flush();
    const copy = `players-before-bank-reset-${new Date().toISOString().replace(/[:.]/g, '-')}.json`;
    copyFileSync(this.file, join(dirname(this.file), copy));
    const at = new Date().toISOString();
    for (const p of this.byId.values()) {
      this.rollSeason(p);
      if (p.season.bank) p.adjustments = [{ at, delta: -p.season.bank, reason }, ...(p.adjustments ?? [])].slice(0, 100);
      // Milestones already paid stay paid, so a reset cannot be used to collect them twice.
      p.season = { id: this.seasonId, bank: 0, matches: 0, ...(p.season.reached ? { reached: p.season.reached } : {}) };
    }
    this.save();
    return copy;
  }

  // ---------------------------------------------------------------- season: milestones, leaderboard, prizes
  /** Pay every milestone the bank has reached and that was not paid yet this season. Returns the new ones. Use hub.payMilestones, which also tells the player. */
  payMilestones(id: string): number[] {
    const p = this.byId.get(id);
    if (!p) return [];
    this.rollSeason(p);
    const paid = p.season.reached ?? [], due = MILESTONES.filter((m) => p.season.bank >= m.at && !paid.includes(m.at));
    if (!due.length) return [];
    // Marked as paid in the same write as the rewards: a crash can neither lose nor repeat one.
    p.season.reached = [...paid, ...due.map((m) => m.at)];
    for (const m of due) { if (m.chests) this.giveChests(id, m.chests, `Seasonal Bank milestone: $${m.at.toLocaleString('en-US')}`); if (m.items) this.markEarned(id, m.items); }
    this.save();
    return due.map((m) => m.at);
  }

  nextMilestone(id: string): number | undefined { const p = this.byId.get(id); return p && nextMilestone(p.season.reached ?? [], p.season.bank)?.at; }

  /** Everyone ranked this season, best first. Bots have no record here, so they can never appear. */
  standings(seasonId = this.seasonId): Standing[] {
    return [...this.byId.values()].filter((p) => p.season.id === seasonId && p.season.matches >= BOARD.minMatches && !isBanned(p) && !p.flags?.hidden)
      .map((p) => ({ id: p.id, name: p.name, net: p.season.bank, matches: p.season.matches })).sort(byEarnings);
  }
  private boardRow = (s: Standing, i: number, you?: string): BoardRow => ({ place: i + 1, name: s.name, net: s.net, matches: s.matches, avatar: this.byId.get(s.id)?.avatar, ...(s.id === you ? { you: true as const } : {}) });

  /** Where a player stands and who is next above them. */
  standingOf(id: string, all = this.standings()): { place: number | null; players: number; ahead: Rival | null } {
    const i = all.findIndex((s) => s.id === id);
    const up = i > 0 ? all[i - 1] : null;
    return { place: i < 0 ? null : i + 1, players: all.length, ahead: up && { place: i, name: up.name, avatar: this.byId.get(up.id)?.avatar, gap: gapTo(up.net, all[i].net) } };
  }

  board(id: string | null, endsAt: string | null): SeasonBoard {
    const all = this.standings(), p = id ? this.byId.get(id) : undefined;
    if (p) this.rollSeason(p);
    const at = p ? all.findIndex((s) => s.id === p.id) : -1, from = Math.max(0, at - 2);
    const { place, ahead } = p ? this.standingOf(p.id, all) : { place: null, ahead: null };
    return {
      season: { id: this.seasonId, name: seasonName(this.seasonId), endsAt }, players: all.length,
      top: all.slice(0, BOARD.top).map((s, i) => this.boardRow(s, i, p?.id)),
      you: p ? { place, net: p.season.bank, matches: p.season.matches, reached: p.season.reached ?? [], ahead, around: at < 0 ? [] : all.slice(from, at + 3).map((s, i) => this.boardRow(s, from + i, p.id)) } : null,
    };
  }

  /**
   * The season id changed since the last start: rank the finished season, pay its prizes, keep everyone's final place,
   * and start fresh. Runs once, before anyone can connect, and is written to disk straight away.
   */
  private closeSeasons() {
    const old = new Set([...this.byId.values()].map((p) => p.season.id).filter((s) => s !== this.seasonId));
    if (!old.size) return;
    copyFileSync(this.file, join(dirname(this.file), `players-end-of-${[...old].join('-').replace(/[^\w-]/g, '')}-${Date.now()}.json`));
    for (const sid of old) {
      const all = this.standings(sid), place = new Map(all.map((s, i) => [s.id, i + 1]));
      // Places for prizes are counted among players who can win one, so nobody blocks a prize without qualifying.
      const winners = new Map(all.filter(canWinPrize).map((s, i) => [s.id, i + 1]));
      for (const p of this.byId.values()) {
        if (p.season.id !== sid) continue;
        if (p.season.matches > 0) {
          const at = place.get(p.id) ?? null, items = winners.has(p.id) ? prizesFor(sid, winners.get(p.id)!) : [];
          p.pastSeasons = [{ seasonId: sid, place: at, of: all.length, net: p.season.bank }, ...(p.pastSeasons ?? [])].slice(0, 20);
          if (items.length) this.markEarned(p.id, items);
          if (at) this.addInbox(p.id, { id: `season_${sid}`, from: 'NULL team', at: new Date().toISOString(), broadcast: false, delivered: false,
            text: `${seasonName(sid)} is over. You finished number ${at} of ${all.length} on the global leaderboard.${items.length ? ' Your prizes are in your Collection.' : ''}` });
        }
        this.rollSeason(p);
      }
    }
    this.flush();
  }

  // ---------------------------------------------------------------- 0.3.32 cosmetics
  cosmeticsOf(id: string): CosmeticsRecord { return this.byId.get(id)?.cosmetics ?? emptyCosmetics(); }

  /** Admin panel only. Throws on an unknown item. Call hub.cosmeticsChanged(id) afterwards. */
  changeItems(id: string, change: ItemChange, what: 'all' | string[]): CosmeticsRecord | null {
    const p = this.byId.get(id);
    if (!p) return null;
    p.cosmetics = changeItems(p.cosmetics, change, what);
    this.save();
    return p.cosmetics;
  }

  /** Record items a player earned by completing a task. Unknown keys are ignored. Returns whether anything changed. */
  markEarned(id: string, keys: string[]): boolean {
    const p = this.byId.get(id);
    if (!p) return false;
    const c = p.cosmetics ?? emptyCosmetics();
    const fresh = [...new Set(keys)].filter((k) => cosmetic(k) && !c.earned.includes(k));
    if (!fresh.length) return false;
    p.cosmetics = { ...c, earned: [...c.earned, ...fresh] };
    this.save();
    return true;
  }

  /** 0.3.34: keep a player's avatar, with anything they do not own swapped out. Returns whether it changed. */
  setAvatar(id: string, code: unknown): boolean {
    const p = this.byId.get(id);
    const next = p && cleanAvatar(code, (key) => ownsItem(key, p.cosmetics));
    if (!p || !next || next === p.avatar) return false;
    p.avatar = next;
    this.save();
    return true;
  }

  /** 0.3.38: keep a player's win and loss animations, with anything they do not own swapped out. Returns whether it changed. */
  setFinish(id: string, raw: unknown): boolean {
    const p = this.byId.get(id);
    if (!p || !raw || typeof raw !== 'object') return false;
    const next = cleanFinish(raw, (key) => ownsItem(key, p.cosmetics));
    if (p.finish?.win === next.win && p.finish.loss === next.loss) return false;
    p.finish = next;
    this.save();
    return true;
  }

  // ---------------------------------------------------------------- 0.3.44 chests
  lootOf(id: string): LootBook { return cleanBook(this.byId.get(id)?.loot); }
  setLoot(id: string, book: LootBook) {
    const p = this.byId.get(id);
    if (!p) return;
    p.loot = book;
    this.save();
  }
  /** Reward chests from the server (never from a client). `why` is kept so support can explain a chest. Call hub.lootChanged(id) afterwards. */
  giveChests(id: string, give: Partial<Record<Rarity, number>>, why: string): LootBook | null {
    const p = this.byId.get(id);
    if (!p) return null;
    p.loot = addChests(cleanBook(p.loot), give);
    p.lootGiven = [{ at: new Date().toISOString(), give, why }, ...(p.lootGiven ?? [])].slice(0, 50);
    this.save();
    return p.loot;
  }
  /** Do they have this item already? A blocked one counts as had, so a chest never gives something they cannot use. */
  hasItem(id: string, key: string): boolean { const c = this.cosmeticsOf(id); return c.blocked.includes(key) || ownsItem(key, c); }

  /** Chest items must be owned on the server; everything else is only stopped by a block. */
  mayShow(id: string, key: string): boolean { const c = this.cosmeticsOf(id); return isLootKey(key) || isSeasonKey(key) ? ownsItem(key, c) : !c.blocked.includes(key); }

  /** Keep the banner a player shows to others. Chest banners must be owned; the rest unlock on the player's own device. */
  setBanner(id: string, raw: unknown): boolean {
    const p = this.byId.get(id), key = `banner:${raw}`;
    if (!p || typeof raw !== 'string' || raw === p.banner || !cosmetic(key)) return false;
    if (!this.mayShow(id, key)) return false;
    p.banner = raw;
    this.save();
    return true;
  }

  /** 0.3.56: rank badge or avatar on a player's lobby card. Returns whether it changed. */
  setBadge(id: string, on: unknown): boolean {
    const p = this.byId.get(id);
    if (!p || typeof on !== 'boolean' || on === !!p.badge) return false;
    p.badge = on || undefined;
    this.save();
    return true;
  }

  /** 0.3.34: count a finished online match and record any item it unlocks. Returns whether something was unlocked. */
  countOnline(id: string, won: boolean): boolean {
    const p = this.byId.get(id);
    if (!p) return false;
    const c = p.online ?? { played: Math.max(0, p.matches - 1), won: 0 };
    p.online = { played: c.played + 1, won: c.won + (won ? 1 : 0) };
    this.save();
    return this.markEarned(id, unlockedBy({ online: p.online.played, onlineWins: p.online.won }));
  }

  addInbox(id: string, m: InboxMessage) {
    const p = this.byId.get(id);
    if (!p) return;
    p.inbox = [m, ...(p.inbox ?? [])].slice(0, INBOX_MAX);
    this.save();
  }

  /** 0.3.12: give a Clan Cup prize once per cup. */
  addTrophy(id: string, t: Trophy) {
    const p = this.byId.get(id);
    if (!p || (p.trophies ?? []).some((x) => x.cupId === t.cupId)) return;
    p.trophies = [t, ...(p.trophies ?? [])];
    this.save();
  }

  private rollSeason(p: PlayerRecord) {
    if (p.season.id !== this.seasonId) p.season = { id: this.seasonId, bank: 0, matches: 0 };
  }

  /** Debounced atomic write. */
  save() {
    if (this.timer) return;
    this.timer = setTimeout(() => { this.timer = null; this.flush(); }, 250);
  }

  flush() {
    if (this.timer) { clearTimeout(this.timer); this.timer = null; }
    const data: FileShape = { version: 1, players: [...this.byId.values()] };
    const tmp = `${this.file}.tmp`;
    writeFileSync(tmp, JSON.stringify(data));
    renameSync(tmp, this.file);
  }
}

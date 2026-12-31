import { randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { CREST_SHAPES, CREST_SYMBOLS, type CrestShape, type CrestSymbol } from '../src/core/clans/crest';
import { TAG } from '../src/core/clans/cup';
import { weekStart } from '../src/core/clans/hq';
import { CLAN_RULES, mayManage, type ClanEvent, type ClanList, type ClanLook, type ClanMemberView, type ClanRole, type ClanRow, type ClanSort, type ClanView } from '../src/core/clans/online';
import { CLAN_MEDALS, MEDAL_TIERS, clanLevel, matchXp, medalFor } from '../src/core/clans/progress';
import { AccountError } from './accounts';

/**
 * ONLINE CLANS on the server: one JSON file, written atomically, like cups.ts. A player is in one clan at most.
 * What a clan earned comes only from matches this server ran and settled, counted from the day a player joined. It stays with the
 * clan when the player leaves. Players are kept by player id and shown by callsign.
 */
type Tally = { matches: number; wins: number; profit: number; xp: number };
type Member = Tally & { playerId: string; role: ClanRole; joinedAt: string; week: Earned<number>; season: Earned<string> };
/** Earnings that start again with every new week or season. `key` says which one they belong to. */
type Earned<K> = { key: K; profit: number };
export type StoredClan = ClanLook & { id: string; createdAt: string; open: boolean; code: string; members: Member[]; totals: Tally; week: Earned<number>; season: Earned<string>; /** Newest first. `who` is a player id. */ log: ClanEvent[] };
type FileShape = { version: 1; clans: StoredClan[] };
export type ClanMatchIn = { victory: boolean; lp: number; profit: number; placement: number; of: number; format: string };
/** What the hub knows about a player, for showing them. */
export type Who = (playerId: string) => { callsign: string; online: boolean; avatar?: string; rank: string | null };

const COLOR = /^#[0-9a-fA-F]{6}$/;
const cents = (x: number) => Math.round(x * 100) / 100;
const zero = (): Tally => ({ matches: 0, wins: 0, profit: 0, xp: 0 });
const text = (v: unknown, max: number) => (typeof v === 'string' ? v.replace(/[^\p{L}\p{N} _.,!?&'’\-]/gu, '').replace(/\s+/g, ' ').trim().slice(0, max) : '');
/** No letters or numbers that look alike. */
const newCode = () => [...randomBytes(8)].map((b) => 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'[b % 31]).join('');

export class ClanStore {
  private clans = new Map<string, StoredClan>();
  /** player id -> clan id */
  private home = new Map<string, string>();
  private file: string;
  private timer: NodeJS.Timeout | null = null;

  constructor(dir: string, private seasonId: string, private now: () => number = Date.now) {
    mkdirSync(dir, { recursive: true });
    this.file = join(dir, 'clans.json');
    if (existsSync(this.file)) for (const c of (JSON.parse(readFileSync(this.file, 'utf8')) as FileShape).clans) { this.clans.set(c.id, c); for (const m of c.members) this.home.set(m.playerId, c.id); }
  }

  get size() { return this.clans.size; }
  of(playerId: string): StoredClan | undefined { const id = this.home.get(playerId); return id ? this.clans.get(id) : undefined; }
  private mine(playerId: string): { clan: StoredClan; me: Member } {
    const clan = this.of(playerId);
    if (!clan) throw new AccountError('You are not in a clan.', 404);
    return { clan, me: clan.members.find((m) => m.playerId === playerId)! };
  }
  private weekly = (e: Earned<number>) => (e.key === weekStart(this.now()) ? e.profit : 0);
  private seasonal = (e: Earned<string>) => (e.key === this.seasonId ? e.profit : 0);

  // ---------------------------------------------------------------- founding, joining, leaving
  private look(b: Record<string, unknown>): Omit<ClanLook, 'name' | 'tag'> {
    return {
      motto: text(b.motto, CLAN_RULES.mottoMax), color: typeof b.color === 'string' && COLOR.test(b.color) ? b.color.toLowerCase() : '#baff86',
      shape: typeof b.shape === 'string' && Object.hasOwn(CREST_SHAPES, b.shape) ? b.shape as CrestShape : 'hex', symbol: typeof b.symbol === 'string' && Object.hasOwn(CREST_SYMBOLS, b.symbol) ? b.symbol as CrestSymbol : 'slash',
    };
  }
  private free(playerId: string) { if (this.home.has(playerId)) throw new AccountError('Leave your clan first. You can be in one at a time.', 409); }
  private seat(clan: StoredClan, playerId: string, role: ClanRole) {
    clan.members.push({ playerId, role, joinedAt: this.iso(), ...zero(), week: { key: 0, profit: 0 }, season: { key: '', profit: 0 } });
    this.home.set(playerId, clan.id);
  }
  private iso() { return new Date(this.now()).toISOString(); }
  private note(clan: StoredClan, ...e: ClanEvent[]) { clan.log = [...e.reverse(), ...clan.log].slice(0, CLAN_RULES.log); }

  create(playerId: string, b: Record<string, unknown>): StoredClan {
    this.free(playerId);
    const name = text(b.name, CLAN_RULES.nameMax), tag = typeof b.tag === 'string' ? b.tag.trim().toUpperCase() : '';
    if (name.length < CLAN_RULES.nameMin) throw new AccountError(`Clan name: ${CLAN_RULES.nameMin} to ${CLAN_RULES.nameMax} characters.`);
    if (!TAG.test(tag)) throw new AccountError('Clan tag: 2 to 4 letters or numbers.');
    for (const c of this.clans.values()) {
      if (c.tag === tag) throw new AccountError(`The tag [${tag}] is taken. Pick another one.`, 409);
      if (c.name.toLowerCase() === name.toLowerCase()) throw new AccountError('A clan with that name already exists.', 409);
    }
    const clan: StoredClan = { id: `clan_${randomBytes(6).toString('hex')}`, name, tag, ...this.look(b), createdAt: this.iso(), open: b.open !== false, code: newCode(), members: [], totals: zero(), week: { key: 0, profit: 0 }, season: { key: '', profit: 0 }, log: [] };
    this.clans.set(clan.id, clan);
    this.seat(clan, playerId, 'founder');
    this.note(clan, { kind: 'founded', at: clan.createdAt, who: playerId });
    this.save();
    return clan;
  }

  /** Into an open clan by its id, or into any clan with its invite code. */
  join(playerId: string, b: Record<string, unknown>): StoredClan {
    this.free(playerId);
    const code = typeof b.code === 'string' ? b.code.toUpperCase().replace(/[^A-Z0-9]/g, '') : '';
    const clan = code ? [...this.clans.values()].find((c) => c.code === code) : this.clans.get(String(b.id));
    if (!clan) throw new AccountError(code ? 'No clan has that invite code. Check it with whoever sent it.' : 'That clan no longer exists.', 404);
    if (!code && !clan.open) throw new AccountError('This clan is invite only. Ask a member for the code.', 403);
    if (clan.members.length >= CLAN_RULES.maxMembers) throw new AccountError(`This clan is full (${CLAN_RULES.maxMembers} members).`, 409);
    this.seat(clan, playerId, 'member');
    this.note(clan, { kind: 'joined', at: this.iso(), who: playerId });
    this.save();
    return clan;
  }

  /** Out of the clan. A founder passes it on to the longest-serving officer, or else member. The last one out ends the clan. */
  leave(playerId: string, kind: 'left' | 'removed' = 'left') {
    const { clan, me } = this.mine(playerId);
    clan.members = clan.members.filter((m) => m !== me);
    this.home.delete(playerId);
    if (!clan.members.length) { this.clans.delete(clan.id); this.save(); return; }
    this.note(clan, { kind, at: this.iso(), who: playerId });
    if (me.role === 'founder') {
      const next = heir(clan.members)!;
      next.role = 'founder';
      this.note(clan, { kind: 'founder', at: this.iso(), who: next.playerId });
    }
    this.save();
  }
  /** The account is gone: so is its place, and its id in the log. */
  forget(playerId: string) {
    if (this.home.has(playerId)) this.leave(playerId);
    for (const c of this.clans.values()) c.log = c.log.filter((e) => !('who' in e) || e.who !== playerId);
    this.save();
  }

  // ---------------------------------------------------------------- running a clan
  edit(playerId: string, b: Record<string, unknown>): StoredClan {
    const { clan, me } = this.mine(playerId);
    if (me.role !== 'founder') throw new AccountError('Only the founder can change the clan.', 403);
    Object.assign(clan, this.look({ ...clan, ...b }));
    if (typeof b.open === 'boolean') clan.open = b.open;
    if (b.newCode === true) clan.code = newCode();
    this.save();
    return clan;
  }
  private other(playerId: string, whom: string | undefined) {
    const { clan, me } = this.mine(playerId), him = clan.members.find((m) => m.playerId === whom);
    if (!him) throw new AccountError('That player is not in your clan.', 404);
    if (!mayManage(me.role, him.role)) throw new AccountError(me.role === 'member' ? 'Only the founder and officers can do that.' : 'You can\'t do that to this member.', 403);
    return { clan, me, him };
  }
  kick(playerId: string, whom: string | undefined) { this.other(playerId, whom); this.leave(whom!, 'removed'); }
  role(playerId: string, whom: string | undefined, role: unknown) {
    const { clan, me, him } = this.other(playerId, whom);
    if (me.role !== 'founder') throw new AccountError('Only the founder can change roles.', 403);
    if (role !== 'founder' && role !== 'officer' && role !== 'member') throw new AccountError('Unknown role.');
    if (him.role === role) return;
    if (role === 'founder') me.role = 'officer';
    him.role = role;
    this.note(clan, { kind: role, at: this.iso(), who: him.playerId });
    this.save();
  }
  /** The NULL team takes a clan down (admin panel). */
  remove(id: unknown): StoredClan {
    const clan = this.clans.get(String(id));
    if (!clan) throw new AccountError('No such clan.', 404);
    for (const m of clan.members) this.home.delete(m.playerId);
    this.clans.delete(clan.id);
    this.save();
    return clan;
  }

  // ---------------------------------------------------------------- matches
  /** One finished online match of a member. */
  record(playerId: string, r: ClanMatchIn) {
    const clan = this.of(playerId);
    if (!clan || !Number.isFinite(r.profit)) return;
    const me = clan.members.find((m) => m.playerId === playerId)!, at = this.iso(), week = weekStart(this.now());
    const xp = matchXp({ at, victory: r.victory, lp: Number.isFinite(r.lp) ? r.lp : 0 });
    const before = { ...clan.totals };
    for (const t of [clan.totals, me]) { t.matches += 1; t.wins += r.victory ? 1 : 0; t.profit = cents(t.profit + r.profit); t.xp += xp; }
    for (const t of [clan, me]) { t.week = { key: week, profit: cents(this.weekly(t.week) + r.profit) }; t.season = { key: this.seasonId, profit: cents(this.seasonal(t.season) + r.profit) }; }
    const news: ClanEvent[] = [{ kind: 'match', at, who: playerId, victory: r.victory, placement: r.placement, of: r.of, format: r.format, profit: cents(r.profit), xp }];
    for (const m of CLAN_MEDALS) {
      // A medal is told once: money can fall below a step and climb over it again.
      const got = medalFor(clan.totals[m.id], m.steps).earned, tier = MEDAL_TIERS[got - 1];
      if (got > medalFor(before[m.id], m.steps).earned && !clan.log.some((e) => e.kind === 'medal' && e.medal === m.name && e.tier === tier)) news.push({ kind: 'medal', at, medal: m.name, tier });
    }
    const level = clanLevel(clan.totals.xp).level;
    if (level > clanLevel(before.xp).level) news.push({ kind: 'level', at, level });
    this.note(clan, ...news);
    this.save();
  }

  // ---------------------------------------------------------------- showing clans
  private ranked(sort: ClanSort): ClanRow[] {
    const rows = [...this.clans.values()].map((c): ClanRow => ({
      id: c.id, name: c.name, tag: c.tag, motto: c.motto, color: c.color, shape: c.shape, symbol: c.symbol, place: 0, members: c.members.length, open: c.open && c.members.length < CLAN_RULES.maxMembers,
      level: clanLevel(c.totals.xp).level, week: this.weekly(c.week), season: this.seasonal(c.season), matches: c.totals.matches,
    }));
    rows.sort((a, b) => b[sort] - a[sort] || b.matches - a.matches || a.name.localeCompare(b.name));
    rows.forEach((r, i) => { r.place = i + 1; });
    return rows;
  }
  list(playerId: string | null, sort: ClanSort, search = ''): ClanList {
    const all = this.ranked(sort), q = search.trim().toLowerCase().slice(0, CLAN_RULES.nameMax), mine = playerId ? this.of(playerId)?.id : undefined;
    return { clans: (q ? all.filter((c) => c.name.toLowerCase().includes(q) || c.tag.toLowerCase().includes(q)) : all).slice(0, CLAN_RULES.top), total: all.length, mine: all.find((c) => c.id === mine) ?? null };
  }
  view(id: unknown, who: Who, playerId: string | null): ClanView {
    const c = this.clans.get(String(id));
    if (!c) throw new AccountError('That clan no longer exists.', 404);
    const all = this.ranked('week'), row = all.find((r) => r.id === c.id)!, me = c.members.find((m) => m.playerId === playerId);
    const people = c.members.map((m): ClanMemberView => ({ ...who(m.playerId), role: m.role, joinedAt: m.joinedAt, you: m === me, week: this.weekly(m.week), season: this.seasonal(m.season), xp: m.xp, matches: m.matches, wins: m.wins, profit: m.profit }))
      .sort((a, b) => b.season - a.season || b.xp - a.xp || a.joinedAt.localeCompare(b.joinedAt));
    return {
      ...row, of: all.length, createdAt: c.createdAt, totals: { ...c.totals }, people,
      ...(me ? { open: c.open, myRole: me.role, code: c.code, race: all[row.place === 1 ? 1 : row.place - 2] ?? null, log: c.log.map((e) => ('who' in e ? { ...e, who: who(e.who).callsign } : e)) } : {}),
    };
  }
  /** For the admin panel. */
  all() { return this.ranked('season'); }

  save() { if (!this.timer) this.timer = setTimeout(() => { this.timer = null; this.flush(); }, 250); }
  flush() {
    if (this.timer) { clearTimeout(this.timer); this.timer = null; }
    const data: FileShape = { version: 1, clans: [...this.clans.values()] }, tmp = `${this.file}.tmp`;
    writeFileSync(tmp, JSON.stringify(data));
    renameSync(tmp, this.file);
  }
}

/** Who takes over when the founder goes: officers before members, then whoever has been there longest. */
function heir(members: Member[]): Member | undefined {
  return [...members].sort((a, b) => Number(b.role === 'officer') - Number(a.role === 'officer') || a.joinedAt.localeCompare(b.joinedAt))[0];
}

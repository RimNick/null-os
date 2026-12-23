import { randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { advanceCup, championshipPayouts, CHAMPIONSHIP_RULES, clanScore, CUP_RULES, cupAwards, recordCupMatch, TAG, type Cup, type CupEntry } from '../src/core/clans/cup';
import { AccountError } from './accounts';

/**
 * CLAN CUPS on the server (0.3.12). Rules live in src/core/clans/cup.ts; this file stores cups (one JSON file, written
 * atomically), checks who may host and enter, and feeds finished online matches into running rounds.
 * Supporter checks happen in api.ts, before anything here is called.
 */
type FileShape = { version: 1; cups: Cup[] };
const COLOR = /^#[0-9a-fA-F]{6}$/;
const NAME = /[^\p{L}\p{N} _.'\-]/gu;
const clean = (v: unknown, max: number) => (typeof v === 'string' ? v.replace(NAME, '').trim().slice(0, max) : '');

/** What the website and the program may see: never member account details beyond callsigns. */
export type PublicCup = Omit<Cup, 'entries' | 'rounds' | 'seed'> & {
  entries: Array<Omit<CupEntry, 'members'> & { members: string[] }>;
  rounds: Array<Omit<Cup['rounds'][number], 'tally'>>;
};

export class CupStore {
  private cups = new Map<string, Cup>();
  private file: string;
  private timer: NodeJS.Timeout | null = null;

  constructor(dir: string) {
    mkdirSync(dir, { recursive: true });
    this.file = join(dir, 'cups.json');
    if (existsSync(this.file)) for (const c of (JSON.parse(readFileSync(this.file, 'utf8')) as FileShape).cups) this.cups.set(c.id, c);
  }

  get(id: unknown) { return typeof id === 'string' ? this.cups.get(id) : undefined; }

  /** Newest first; finished and cancelled cups older than 30 days drop off the list. */
  list(now = Date.now()): Cup[] {
    return [...this.cups.values()]
      .filter((c) => c.status === 'open' || c.status === 'running' || now - Date.parse(c.startsAt) < 30 * 86_400_000)
      .sort((a, b) => b.startsAt.localeCompare(a.startsAt));
  }

  /** Admin only (api.ts checks the secret): the official monthly championship with a cash prize. */
  createChampionship(b: Record<string, unknown>, now = Date.now()): Cup {
    const amount = Number(b.amount);
    if (!Number.isFinite(amount) || amount <= 0 || amount > 1_000_000) throw new AccountError('Prize amount must be a positive number.');
    const currency = typeof b.currency === 'string' && /^[A-Z]{3}$/.test(b.currency) ? b.currency : 'AUD';
    const terms = typeof b.terms === 'string' ? b.terms.trim().slice(0, 4000) : '';
    if (terms.length < 20) throw new AccountError('Add the championship terms (at least 20 characters).');
    const sponsor = clean(b.sponsor, 40) || undefined;
    const cup = this.create({ playerId: 'admin', callsign: 'NULL' }, { ...b, name: b.name ?? `Monthly Clan Championship` }, now, true);
    const label = `${currency === 'AUD' ? 'A$' : currency === 'USD' ? 'US$' : `${currency} `}${amount.toLocaleString('en-AU', { maximumFractionDigits: 2 })}`;
    cup.official = { prize: { amount, currency, label, sponsor }, terms };
    this.save();
    return cup;
  }

  /** Admin: change a cup that has not started (name, size, start time). */
  update(cupId: unknown, b: Record<string, unknown>, now = Date.now()): Cup {
    const cup = this.get(cupId);
    if (!cup) throw new AccountError('No such cup.', 404);
    if (cup.status !== 'open') throw new AccountError('Only cups that have not started can be changed.');
    if (b.name !== undefined) { const n = clean(b.name, 40); if (n.length < 3) throw new AccountError('Cup name: 3 to 40 characters.'); cup.name = n; }
    if (b.size !== undefined) {
      const s = Number(b.size);
      if (!(CUP_RULES.sizes as readonly number[]).includes(s)) throw new AccountError(`Cup size must be ${CUP_RULES.sizes.join(' or ')} clans.`);
      if (cup.entries.length > s) throw new AccountError(`${cup.entries.length} clans are already in; remove some first.`);
      cup.size = s as 4 | 8;
    }
    if (b.startsAt !== undefined) {
      const t = typeof b.startsAt === 'string' ? Date.parse(b.startsAt) : NaN;
      if (!Number.isFinite(t) || t < now) throw new AccountError('Pick a start time in the future.');
      cup.startsAt = new Date(t).toISOString();
    }
    if (cup.official && b.amount !== undefined) {
      const a = Number(b.amount);
      if (!Number.isFinite(a) || a <= 0) throw new AccountError('Prize amount must be positive.');
      cup.official.prize.amount = a;
      const cur = cup.official.prize.currency;
      cup.official.prize.label = `${cur === 'AUD' ? 'A$' : cur === 'USD' ? 'US$' : `${cur} `}${a.toLocaleString('en-AU', { maximumFractionDigits: 2 })}`;
    }
    if (cup.official && typeof b.terms === 'string' && b.terms.trim().length >= 20) cup.official.terms = b.terms.trim().slice(0, 4000);
    this.save();
    return cup;
  }

  /** 0.3.32 admin: start a cup now (hub.tickCups then makes the first round). Needs at least two clans. */
  startNow(cupId: unknown): Cup {
    const cup = this.get(cupId);
    if (!cup) throw new AccountError('No such cup.', 404);
    if (cup.status !== 'open') throw new AccountError('That cup has already started.');
    if (cup.entries.length < 2) throw new AccountError('A cup needs at least two clans to start.');
    cup.startsAt = new Date().toISOString();
    this.save();
    return cup;
  }

  /** Admin: cancel a cup that has not finished. No prizes are given. */
  cancel(cupId: unknown): Cup {
    const cup = this.get(cupId);
    if (!cup) throw new AccountError('No such cup.', 404);
    if (cup.status === 'done' || cup.status === 'cancelled') throw new AccountError('That cup is already over.');
    cup.status = 'cancelled';
    this.save();
    return cup;
  }

  /** Admin: remove a clan before the start. */
  removeEntry(cupId: unknown, tag: unknown): Cup {
    const cup = this.get(cupId);
    if (!cup) throw new AccountError('No such cup.', 404);
    if (cup.status !== 'open') throw new AccountError('Clans can only be removed before the start.');
    const before = cup.entries.length;
    cup.entries = cup.entries.filter((e) => e.tag !== tag);
    if (cup.entries.length === before) throw new AccountError('That clan is not in the cup.', 404);
    this.save();
    return cup;
  }

  all() { return [...this.cups.values()].sort((a, b) => b.startsAt.localeCompare(a.startsAt)); }

  /** Admin: mark a championship payout as paid (after paying it outside the game). */
  markPaid(cupId: unknown, tag: unknown): Cup {
    const cup = this.get(cupId);
    const row = cup?.official?.payouts?.find((p) => p.tag === tag);
    if (!cup || !row) throw new AccountError('No such payout.', 404);
    row.status = 'paid'; row.paidAt = new Date().toISOString();
    this.save();
    return cup;
  }

  create(host: { playerId: string; callsign: string }, b: Record<string, unknown>, now = Date.now(), official = false): Cup {
    const name = clean(b.name, 40);
    if (name.length < 3) throw new AccountError('Give the cup a name (3 to 40 characters).');
    const size = Number(b.size);
    if (!(CUP_RULES.sizes as readonly number[]).includes(size)) throw new AccountError(`Cup size must be ${CUP_RULES.sizes.join(' or ')} clans.`);
    const startsAt = typeof b.startsAt === 'string' ? Date.parse(b.startsAt) : NaN;
    if (!Number.isFinite(startsAt)) throw new AccountError('Pick a start time.');
    if (startsAt < now + CUP_RULES.minLeadMinutes * 60_000) throw new AccountError(`Start at least ${CUP_RULES.minLeadMinutes} minutes from now.`);
    if (startsAt > now + CUP_RULES.maxLeadDays * 86_400_000) throw new AccountError(`Start within ${CUP_RULES.maxLeadDays} days.`);
    const mine = [...this.cups.values()].filter((c) => c.hostId === host.playerId && (c.status === 'open' || c.status === 'running'));
    if (!official && mine.length >= CUP_RULES.maxOpenCupsPerHost) throw new AccountError(`You can host ${CUP_RULES.maxOpenCupsPerHost} cups at a time.`);
    const cup: Cup = {
      id: `cup_${randomBytes(5).toString('hex')}`, name, hostId: host.playerId, hostName: host.callsign, size: size as 4 | 8,
      seed: randomBytes(8).toString('hex'), createdAt: new Date(now).toISOString(), startsAt: new Date(startsAt).toISOString(),
      status: 'open', entries: [], rounds: [],
    };
    this.cups.set(cup.id, cup);
    this.save();
    return cup;
  }

  /** Enter for a clan: a new tag registers the clan (if there is room); an existing tag adds a member to it. */
  enter(playerId: string, b: Record<string, unknown>, who: { supporter: boolean; seasonMatches: number } = { supporter: true, seasonMatches: 0 }): Cup {
    const cup = this.get(b.cupId);
    if (!cup) throw new AccountError('That cup no longer exists.', 404);
    if (cup.official) {
      if (!who.supporter && who.seasonMatches < CHAMPIONSHIP_RULES.freeEntryMatches) throw new AccountError(`Enter as a Supporter, or free after ${CHAMPIONSHIP_RULES.freeEntryMatches} online ranked matches this season (you have ${who.seasonMatches}).`, 403);
      if (b.confirmAge !== true) throw new AccountError(`Prize entrants must be ${CHAMPIONSHIP_RULES.minAge} or older. Confirm your age to enter.`);
      if (b.acceptTerms !== true) throw new AccountError('Accept the championship terms to enter.');
    } else if (!who.supporter) throw new AccountError('Clan Cups are for Supporter subscribers.', 403);
    if (cup.status !== 'open') throw new AccountError('Entries for this cup are closed.');
    const tag = typeof b.tag === 'string' ? b.tag.trim().toUpperCase() : '';
    if (!TAG.test(tag)) throw new AccountError('Clan tag: 2 to 4 letters or numbers.');
    if (cup.entries.some((e) => e.members.includes(playerId))) throw new AccountError('You are already in this cup.');
    const existing = cup.entries.find((e) => e.tag === tag);
    if (existing) {
      if (existing.members.length >= CUP_RULES.maxMembersPerClan) throw new AccountError(`[${tag}] already has ${CUP_RULES.maxMembersPerClan} players in this cup.`);
      existing.members.push(playerId);
    } else {
      if (cup.entries.length >= cup.size) throw new AccountError('This cup is full.');
      const name = clean(b.clanName, 28);
      if (name.length < 3) throw new AccountError('Clan name: 3 to 28 characters.');
      const color = typeof b.color === 'string' && COLOR.test(b.color) ? b.color : '#baff86';
      cup.entries.push({ tag, name, color, members: [playerId], enteredAt: new Date().toISOString() });
    }
    this.save();
    return cup;
  }

  leave(playerId: string, cupId: unknown): Cup {
    const cup = this.get(cupId);
    if (!cup) throw new AccountError('That cup no longer exists.', 404);
    if (cup.status !== 'open') throw new AccountError('The cup has started; you can no longer leave it.');
    for (const e of cup.entries) e.members = e.members.filter((m) => m !== playerId);
    cup.entries = cup.entries.filter((e) => e.members.length > 0);
    this.save();
    return cup;
  }

  /** Feed one finished online match into every running cup the player is in. */
  recordMatch(playerId: string, at: string, profit: number) {
    let hit = false;
    for (const c of this.cups.values()) if (recordCupMatch(c, playerId, at, profit)) hit = true;
    if (hit) this.save();
  }

  /** Advance every cup to `now`; returns the prizes of cups that just finished. */
  tick(now = new Date().toISOString()) {
    const awards: Array<{ cup: Cup; playerId: string; tag: string; prize: ReturnType<typeof cupAwards>[number]['prize'] }> = [];
    let changed = false;
    for (const c of this.cups.values()) {
      if (c.status !== 'open' && c.status !== 'running') continue;
      const r = advanceCup(c, now);
      if (r.changed) changed = true;
      if (r.finished) {
        for (const a of cupAwards(c)) awards.push({ cup: c, ...a });
        if (c.official) c.official.payouts = championshipPayouts(c);
      }
    }
    if (changed) this.save();
    return awards;
  }

  save() {
    if (this.timer) return;
    this.timer = setTimeout(() => { this.timer = null; this.flush(); }, 250);
  }
  flush() {
    if (this.timer) { clearTimeout(this.timer); this.timer = null; }
    const data: FileShape = { version: 1, cups: [...this.cups.values()] };
    const tmp = `${this.file}.tmp`;
    writeFileSync(tmp, JSON.stringify(data));
    renameSync(tmp, this.file);
  }
}

/** Public view: member player ids become callsigns, round tallies become per-clan scores only. */
export function publicCup(c: Cup, callsignOf: (playerId: string) => string): PublicCup {
  const { seed: _seed, ...rest } = c;
  return {
    ...rest,
    entries: c.entries.map((e) => ({ ...e, members: e.members.map(callsignOf) })),
    ...(c.official ? { official: { ...c.official, payouts: c.official.payouts?.map((p) => ({ ...p, members: p.members.map(callsignOf) })) } } : {}),
    // A running round shows live clan scores (the same rule that will settle it); a settled one keeps its result.
    rounds: c.rounds.map(({ tally, ...r }) => (r.settled ? r : {
      ...r,
      pairings: r.pairings.map((p) => {
        const s = (tag: string | null) => { const e = tag ? c.entries.find((x) => x.tag === tag) : undefined; return e ? clanScore(e, tally).score : undefined; };
        return p.a && p.b ? { ...p, scoreA: s(p.a), scoreB: s(p.b) } : p;
      }),
    })),
  };
}

import { createRng } from '../rng';
import { CLAN_MEDALS, MEDAL_TIERS, clanLevel, matchXp, medalFor, type ClanMatch, type ClanTotals } from './progress';
import { CLAN_WAR_RULES, settleClanWar, type WarParticipant, type WarResult } from './war';

/**
 * What the clan headquarters shows: this week's practice war, the weeks before it, and the clan log. Pure, so the page only draws.
 * The rival is simulated (always labelled so on screen) and comes from the clan's own seed, so a week looks the same whenever it is opened.
 */
const DAY = 86_400_000, WEEK = 7 * DAY;
/** The profile keeps this many matches. With fewer than this, nothing has been dropped yet. */
export const HISTORY_KEPT = 25;
export const RIVALS: ReadonlyArray<readonly [string, string]> = [['Bank of Mordor', 'MRDR'], ['Kevin & Associates', 'KEV'], ['The Grand Exchange', 'GEX'], ['Adeptus Economus', 'ADEP'], ['Bank of Noxus', 'NOX'], ['Signal Room', 'SIG'], ['Candle Cult', 'CULT'], ['Margin of Error', 'MOE']];

const cents = (x: number) => Math.round(x * 100) / 100;
/** Monday 00:00 UTC of the week `now` falls in. */
export function weekStart(now: number): number {
  const day = Math.floor(now / DAY);
  return (day - ((day + 3) % 7)) * DAY; // 1 January 1970 was a Thursday
}

export type ClanId = { name: string; tag: string; seed: string };
export type Rival = { name: string; tag: string; /** Simulated profit per day. */ pace: number; bank: number };
export function rivalOf(clan: ClanId, start: number): Rival {
  const rng = createRng(`war:${clan.seed}:${Math.floor(start / WEEK)}`);
  const pool = RIVALS.filter(([n, t]) => n !== clan.name && t !== clan.tag);
  const [name, tag] = pool[rng.int(0, pool.length - 1)];
  const pace = rng.range(150, 900);
  return { name, tag, pace, bank: Math.round(rng.range(1500, 9000)) };
}

export type WarDay = { label: string; profit: number; matches: number; rival: number; today: boolean; future: boolean };
export type War = { start: number; rival: Rival; res: WarResult; days: WarDay[]; matches: number; /** Matches still to play to take part. */ need: number; lead: number; myDelta: number; msLeft: number };

export function warAt(clan: ClanId, me: { name: string; bank: number }, history: ClanMatch[], start: number, now: number): War {
  const rival = rivalOf(clan, start), end = start + WEEK;
  const mine = history.filter((h) => { const t = Date.parse(h.at); return t >= start && t < end; });
  const elapsed = Math.max(0, Math.min(1, (now - start) / WEEK));
  const parts: WarParticipant[] = [
    { id: 'me', name: me.name, clan: 'a', matches: mine.length, warProfit: cents(mine.reduce((a, h) => a + (h.profit ?? 0), 0)), bank: me.bank },
    { id: 'rival', name: rival.name, clan: 'b', matches: 5, warProfit: cents(rival.pace * CLAN_WAR_RULES.durationDays * elapsed), bank: rival.bank },
  ];
  const res = settleClanWar(parts);
  const days = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((label, i) => {
    const a = start + i * DAY, b = a + DAY;
    const own = mine.filter((h) => { const t = Date.parse(h.at); return t >= a && t < b; });
    return { label, profit: cents(own.reduce((s, h) => s + (h.profit ?? 0), 0)), matches: own.length, rival: rival.pace * Math.max(0, Math.min(1, (now - a) / DAY)), today: now >= a && now < b, future: now < a };
  });
  return { start, rival, res, days, matches: mine.length, need: Math.max(0, CLAN_WAR_RULES.minMatches - mine.length), lead: cents(res.scoreA - res.scoreB), myDelta: res.transfers.find((t) => t.id === 'me')?.delta ?? 0, msLeft: Math.max(0, end - now) };
}

/**
 * Finished weeks since the clan was founded, newest first. A week is left out when some of its matches may already have dropped off the
 * end of the history, because its score would be wrong.
 */
export function pastWars(clan: ClanId & { createdAt: string }, me: { name: string; bank: number }, history: ClanMatch[], now: number, most = 4): War[] {
  const from = weekStart(Date.parse(clan.createdAt)), out: War[] = [];
  const oldest = history.length < HISTORY_KEPT ? -Infinity : Math.min(...history.map((h) => Date.parse(h.at)));
  for (let s = weekStart(now) - WEEK; s >= from && s > oldest && out.length < most; s -= WEEK) out.push(warAt(clan, me, history, s, now));
  return out;
}

export type LogEntry<M extends ClanMatch = ClanMatch> =
  | { kind: 'match'; at: string; match: M; xp: number }
  | { kind: 'level'; at: string; level: number }
  | { kind: 'medal'; at: string; medal: string; tier: string }
  | { kind: 'founded'; at: string };

/** The clan's story, newest first: matches, and the level or medal each one brought. Walked back from the banked totals. */
export function clanLog<M extends ClanMatch>(createdAt: string, totals: ClanTotals, history: M[]): LogEntry<M>[] {
  const out: LogEntry<M>[] = [];
  let after = { xp: totals.xp, matches: totals.matches, wins: totals.wins, profit: totals.profit };
  for (const h of history.filter((x) => x.at >= createdAt).sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : 0))) {
    const xp = matchXp(h);
    const before = { xp: after.xp - xp, matches: after.matches - 1, wins: after.wins - (h.victory ? 1 : 0), profit: cents(after.profit - (h.profit ?? 0)) };
    const level = clanLevel(after.xp).level;
    if (level > clanLevel(Math.max(0, before.xp)).level) out.push({ kind: 'level', at: h.at, level });
    for (const m of CLAN_MEDALS) {
      const got = medalFor(after[m.id], m.steps).earned;
      if (got > medalFor(before[m.id], m.steps).earned) out.push({ kind: 'medal', at: h.at, medal: m.name, tier: MEDAL_TIERS[got - 1] });
    }
    out.push({ kind: 'match', at: h.at, match: h, xp });
    after = before;
  }
  // Older matches have left the history, but the founding day has not.
  out.push({ kind: 'founded', at: createdAt });
  return out;
}

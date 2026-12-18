import { createRng } from '../rng';

/**
 * CLAN CUPS (0.3.12): knockout tournaments between clans, for Supporter subscribers.
 * Owner decision 2026-12-18 (AGENTS.md rule 1 exception): entering or hosting a cup needs the optional Supporter
 * subscription. Prizes are trophies, titles and banners only. No cash, no Seasonal Bank transfers, no gameplay edge.
 *
 * How a cup runs:
 *  - A supporter hosts a cup for `size` clans (4 or 8) with a start time. Supporters enter for their clan by tag; up to
 *    `maxMembersPerClan` supporters can play for one clan.
 *  - At the start the bracket is seeded with the cup's own seeded RNG; empty slots are byes.
 *  - Each round lasts `roundHours`. A clan's round score is the summed profit of its best `countTopMembers` members,
 *    counting only members who played at least `minMatchesPerRound` online ranked matches in that round.
 *  - Higher score goes through. A tie goes to the clan that played more matches in the round, then to the higher seed.
 *  - Final: winner is Champion, loser Finalist; semi-final losers are Semi-finalists.
 * PROPOSED balancing values (AGENTS.md rule 9): keep them in CUP_RULES.
 */
export const CUP_RULES = {
  sizes: [4, 8] as const,
  roundHours: 24,
  maxMembersPerClan: 5,
  countTopMembers: 3,
  minMatchesPerRound: 1,
  /** How far ahead a cup may be scheduled, and the shortest notice. */
  maxLeadDays: 14,
  minLeadMinutes: 10,
  maxOpenCupsPerHost: 2,
  /** A cup that reaches its start time with fewer clans than this is cancelled. */
  minClans: 2,
};
export type CupRules = typeof CUP_RULES;

export type CupPrize = { place: 1 | 2 | 3; trophy: 'gold' | 'silver' | 'bronze'; title: string; banner?: string };
export const CUP_PRIZES: Record<1 | 2 | 3, CupPrize> = {
  1: { place: 1, trophy: 'gold', title: 'Cup Champion', banner: 'cup-gold' },
  2: { place: 2, trophy: 'silver', title: 'Cup Finalist' },
  3: { place: 3, trophy: 'bronze', title: 'Cup Semi-finalist' },
};

export type CupEntry = { tag: string; name: string; color: string; members: string[]; enteredAt: string };
export type CupTally = Record<string, { matches: number; profit: number }>;
export type CupPairing = { a: string | null; b: string | null; scoreA?: number; scoreB?: number; winner?: string | null };
export type CupRound = { index: number; startsAt: string; endsAt: string; pairings: CupPairing[]; tally: CupTally; settled: boolean };
/**
 * MONTHLY CLAN CHAMPIONSHIP (0.3.12, owner decision 2026-12-18): an official cup with a cash prize.
 *  - Only the server admin creates it and sets the prize; players can never run cash cups.
 *  - The prize is funded by the operator or a sponsor, never pooled from entry or subscription money.
 *  - Free entry route: Supporters enter, and so does anyone with `freeEntryMatches` online ranked matches this season.
 *  - Every entrant confirms they are 18+ and accepts the terms. The winning clan's players split the prize equally.
 *  - The game records winners and payout status only. Payment happens outside the game, by the operator.
 */
export const CHAMPIONSHIP_RULES = {
  freeEntryMatches: 10,
  minAge: 18,
  /** Share of the prize by place (proposal: winner takes all). */
  split: { 1: 1, 2: 0, 3: 0 } as Record<1 | 2 | 3, number>,
};
export type Official = {
  prize: { amount: number; currency: string; label: string; sponsor?: string };
  terms: string;
  payouts?: Array<{ tag: string; place: 1 | 2 | 3; amount: number; perPlayer: number; members: string[]; status: 'pending' | 'paid'; paidAt?: string }>;
};

/** Payout records for a finished championship (amounts only; money moves outside the game). */
export function championshipPayouts(cup: Cup): NonNullable<Official['payouts']> {
  if (!cup.official || cup.status !== 'done' || !cup.placements) return [];
  return cup.placements.filter((p) => (CHAMPIONSHIP_RULES.split[p.place] ?? 0) > 0).map((p) => {
    const members = cup.entries.find((e) => e.tag === p.tag)?.members ?? [];
    const amount = cents(cup.official!.prize.amount * CHAMPIONSHIP_RULES.split[p.place]);
    return { tag: p.tag, place: p.place, amount, perPlayer: members.length ? Math.floor((amount / members.length) * 100) / 100 : 0, members: [...members], status: 'pending' as const };
  });
}

export type CupStatus = 'open' | 'running' | 'done' | 'cancelled';
export type Cup = {
  id: string; name: string; hostId: string; hostName: string; size: 4 | 8; seed: string;
  createdAt: string; startsAt: string; status: CupStatus;
  entries: CupEntry[]; rounds: CupRound[];
  placements?: Array<{ tag: string; place: 1 | 2 | 3 }>;
  /** Set only on the official monthly championship. */
  official?: Official;
};

export const TAG = /^[A-Z0-9]{2,4}$/;
const cents = (x: number) => Math.round(x * 100) / 100;
const hours = (iso: string, h: number) => new Date(Date.parse(iso) + h * 3_600_000).toISOString();

/** Deterministic seeding: shuffle the entries with the cup's RNG and fill the bracket, byes last. */
export function seedBracket(cup: Pick<Cup, 'seed' | 'size' | 'entries'>): CupPairing[] {
  const rng = createRng(`cup:${cup.seed}`);
  const tags = cup.entries.map((e) => e.tag);
  for (let i = tags.length - 1; i > 0; i--) { const j = Math.floor(rng.next() * (i + 1)); [tags[i], tags[j]] = [tags[j], tags[i]]; }
  // Standard bracket spread so byes face different clans: slot order 0,n-1,1,n-2...
  const slots: Array<string | null> = Array(cup.size).fill(null);
  const order: number[] = [];
  for (let k = 0; k < cup.size / 2; k++) order.push(k * 2);
  for (let k = 0; k < cup.size / 2; k++) order.push(k * 2 + 1);
  tags.forEach((t, i) => { slots[order[i]] = t; });
  const pairings: CupPairing[] = [];
  for (let i = 0; i < cup.size; i += 2) pairings.push({ a: slots[i], b: slots[i + 1] });
  return pairings;
}

/** A clan's score for one round: summed profit of its best `countTopMembers` eligible members. */
export function clanScore(entry: CupEntry, tally: CupTally, rules: CupRules = CUP_RULES): { score: number; matches: number } {
  const rows = entry.members.map((m) => tally[m]).filter((r): r is { matches: number; profit: number } => !!r && r.matches >= rules.minMatchesPerRound);
  const top = rows.map((r) => r.profit).sort((x, y) => y - x).slice(0, rules.countTopMembers);
  return { score: cents(top.reduce((a, b) => a + b, 0)), matches: rows.reduce((a, r) => a + r.matches, 0) };
}

/** Which cup round (if any) a match finished at `at` counts for, for a given player. */
export function roundFor(cup: Cup, playerId: string, at: string): { round: CupRound; tag: string } | null {
  if (cup.status !== 'running') return null;
  const round = cup.rounds.find((r) => !r.settled && at >= r.startsAt && at < r.endsAt);
  if (!round) return null;
  const alive = new Set(round.pairings.flatMap((p) => [p.a, p.b]).filter((x): x is string => !!x));
  const entry = cup.entries.find((e) => alive.has(e.tag) && e.members.includes(playerId));
  return entry ? { round, tag: entry.tag } : null;
}

/** Record one finished online ranked match into the running round. Returns true when it counted. */
export function recordCupMatch(cup: Cup, playerId: string, at: string, profit: number): boolean {
  const hit = roundFor(cup, playerId, at);
  if (!hit || !Number.isFinite(profit)) return false;
  const row = hit.round.tally[playerId] ?? { matches: 0, profit: 0 };
  row.matches += 1; row.profit = cents(row.profit + profit);
  hit.round.tally[playerId] = row;
  return true;
}

/**
 * Move a cup forward to `now`: start it, settle finished rounds, open the next round, crown the winner.
 * Pure apart from mutating `cup`; returns what changed so the caller can award prizes and save.
 */
export function advanceCup(cup: Cup, now: string, rules: CupRules = CUP_RULES): { changed: boolean; finished: boolean } {
  let changed = false;
  if (cup.status === 'open' && now >= cup.startsAt) {
    changed = true;
    if (cup.entries.length < rules.minClans) { cup.status = 'cancelled'; return { changed, finished: false }; }
    cup.status = 'running';
    cup.rounds = [{ index: 0, startsAt: cup.startsAt, endsAt: hours(cup.startsAt, rules.roundHours), pairings: seedBracket(cup), tally: {}, settled: false }];
    resolveByes(cup.rounds[0]);
  }
  while (cup.status === 'running') {
    const round = cup.rounds[cup.rounds.length - 1];
    // A round made only of byes settles at once; otherwise wait for its end.
    const onlyByes = round.pairings.every((p) => !p.a || !p.b);
    if (!onlyByes && now < round.endsAt) break;
    settleRound(cup, round, rules);
    changed = true;
    const winners = round.pairings.map((p) => p.winner ?? null);
    if (winners.length === 1) { finish(cup); return { changed, finished: true }; }
    const next: CupPairing[] = [];
    for (let i = 0; i < winners.length; i += 2) next.push({ a: winners[i], b: winners[i + 1] });
    const startsAt = onlyByes ? round.startsAt : round.endsAt;
    const nr: CupRound = { index: round.index + 1, startsAt, endsAt: hours(startsAt, rules.roundHours), pairings: next, tally: {}, settled: false };
    resolveByes(nr);
    cup.rounds.push(nr);
  }
  return { changed, finished: false };
}

function resolveByes(r: CupRound) {
  for (const p of r.pairings) if (!p.a || !p.b) p.winner = p.a ?? p.b ?? null;
}

function settleRound(cup: Cup, round: CupRound, rules: CupRules) {
  const seedOf = (t: string) => cup.entries.findIndex((e) => e.tag === t);
  for (const p of round.pairings) {
    if (!p.a || !p.b) { p.winner = p.a ?? p.b ?? null; continue; }
    const ea = cup.entries.find((e) => e.tag === p.a)!, eb = cup.entries.find((e) => e.tag === p.b)!;
    const sa = clanScore(ea, round.tally, rules), sb = clanScore(eb, round.tally, rules);
    p.scoreA = sa.score; p.scoreB = sb.score;
    if (sa.score !== sb.score) p.winner = sa.score > sb.score ? p.a : p.b;
    else if (sa.matches !== sb.matches) p.winner = sa.matches > sb.matches ? p.a : p.b;
    else p.winner = seedOf(p.a) <= seedOf(p.b) ? p.a : p.b;
  }
  round.settled = true;
}

function finish(cup: Cup) {
  cup.status = 'done';
  const last = cup.rounds[cup.rounds.length - 1];
  const final = last.pairings[0];
  const out: Array<{ tag: string; place: 1 | 2 | 3 }> = [];
  if (final.winner) out.push({ tag: final.winner, place: 1 });
  const runner = final.winner === final.a ? final.b : final.a;
  if (runner) out.push({ tag: runner, place: 2 });
  const semi = cup.rounds[cup.rounds.length - 2];
  if (semi) for (const p of semi.pairings) { const loser = p.winner === p.a ? p.b : p.a; if (loser) out.push({ tag: loser, place: 3 }); }
  cup.placements = out;
}

/** Prizes for every member of every placed clan. */
export function cupAwards(cup: Cup): Array<{ playerId: string; tag: string; prize: CupPrize }> {
  if (cup.status !== 'done' || !cup.placements) return [];
  return cup.placements.flatMap((pl) => (cup.entries.find((e) => e.tag === pl.tag)?.members ?? []).map((playerId) => ({ playerId, tag: pl.tag, prize: CUP_PRIZES[pl.place] })));
}

export const roundName = (size: number, index: number) => {
  const left = size / 2 ** index;
  return left === 2 ? 'Final' : left === 4 ? 'Semi-finals' : left === 8 ? 'Quarter-finals' : `Round ${index + 1}`;
};

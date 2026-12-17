/**
 * Clan Wars (0.3.6): rules for a week-long war between two clans, and how the Seasonal Bank "spoils" move.
 * PROPOSED balancing values (AGENTS.md rule 9): keep them in CLAN_WAR_RULES.
 *
 *  - Each clan's war score is the sum of its participants' net profit from ranked matches during the war.
 *  - The clan with the higher score wins. A tie (to the cent) is a draw and nothing moves.
 *  - Spoils: every LOSING participant gives `spoilsShare` of their Seasonal Bank, if it is positive, capped at `spoilsCap`.
 *    A participant with a zero or negative bank gives nothing, so nobody is pushed further into the red.
 *  - The pool is split among the WINNING participants in proportion to their positive war profit (players who played but
 *    lost money still share equally in whatever is left after that, through `participationShare`).
 *  - Only participants (at least `minMatches` ranked matches during the war) give or receive.
 * Paper money only: this moves the game's Seasonal Bank score, never real funds.
 */
export const CLAN_WAR_RULES = {
  durationDays: 7,
  minMatches: 3,
  spoilsShare: 0.1,
  spoilsCap: 2_500,
  /** Share of the pool split equally among all winning participants; the rest goes by contribution. */
  participationShare: 0.25,
};
export type ClanWarRules = typeof CLAN_WAR_RULES;

export type WarParticipant = { id: string; name: string; clan: 'a' | 'b'; matches: number; warProfit: number; bank: number };
export type WarTransfer = { id: string; delta: number };
export type WarResult = {
  scoreA: number; scoreB: number;
  winner: 'a' | 'b' | 'draw';
  pool: number;
  transfers: WarTransfer[];
};

const cents = (x: number) => Math.round(x * 100) / 100;

export function settleClanWar(players: WarParticipant[], rules: ClanWarRules = CLAN_WAR_RULES): WarResult {
  const eligible = players.filter((p) => p.matches >= rules.minMatches);
  const score = (c: 'a' | 'b') => cents(eligible.filter((p) => p.clan === c).reduce((a, p) => a + p.warProfit, 0));
  const scoreA = score('a'), scoreB = score('b');
  if (scoreA === scoreB) return { scoreA, scoreB, winner: 'draw', pool: 0, transfers: [] };
  const winner: 'a' | 'b' = scoreA > scoreB ? 'a' : 'b';
  const losers = eligible.filter((p) => p.clan !== winner);
  const winners = eligible.filter((p) => p.clan === winner);
  const transfers: WarTransfer[] = [];
  let pool = 0;
  for (const p of losers) {
    const give = cents(Math.min(rules.spoilsCap, Math.max(0, p.bank) * rules.spoilsShare));
    if (give > 0) { transfers.push({ id: p.id, delta: -give }); pool = cents(pool + give); }
  }
  if (winners.length === 0 || pool === 0) return { scoreA, scoreB, winner, pool: 0, transfers: [] };
  const equalPart = pool * rules.participationShare;
  const contribTotal = winners.reduce((a, p) => a + Math.max(0, p.warProfit), 0);
  const raw = winners.map((p) => ({ id: p.id, v: equalPart / winners.length + (contribTotal > 0 ? (pool - equalPart) * (Math.max(0, p.warProfit) / contribTotal) : (pool - equalPart) / winners.length) }));
  // Round to cents and give any rounding remainder to the top contributor so money is conserved exactly.
  const rounded = raw.map((r) => ({ id: r.id, delta: cents(r.v) }));
  const diff = cents(pool - rounded.reduce((a, r) => a + r.delta, 0));
  if (diff !== 0) { const top = rounded.reduce((a, b) => (b.delta > a.delta ? b : a)); top.delta = cents(top.delta + diff); }
  return { scoreA, scoreB, winner, pool, transfers: [...transfers, ...rounded] };
}

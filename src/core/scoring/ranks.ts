export const RANK_TIERS = ['Iron', 'Bronze', 'Silver', 'Gold', 'Platinum', 'Diamond', 'Master', 'Grandmaster', 'NULL'] as const;
export type RankTier = (typeof RANK_TIERS)[number];
export const DIVISIONS = ['IV', 'III', 'II', 'I'] as const;

export type Rank = { tier: RankTier; division: number | null; lp: number };

/** Tiers with divisions IV..I. */
const DIVISION_TIERS: RankTier[] = ['Iron', 'Bronze', 'Silver', 'Gold', 'Platinum', 'Diamond'];
/** Local prototype threshold. Grandmaster/NULL are population-based in production (NULL ≈ global top 50). */
export const LOCAL_GRANDMASTER_LP = 300;

export const STARTING_RANK: Rank = { tier: 'Iron', division: 0, lp: 0 };

export function rankLabel(r: Rank) {
  return r.division === null ? `${r.tier}` : `${r.tier} ${DIVISIONS[r.division]}`;
}

/** The rank in a label like "Gold II", as other players' ranks arrive online. Null when it names no rank. */
export function parseRank(label?: string): Pick<Rank, 'tier' | 'division'> | null {
  const [name, division] = (label ?? '').split(' '), tier = RANK_TIERS.find((t) => t === name);
  if (!tier) return null;
  const at = (DIVISIONS as readonly string[]).indexOf(division);
  return { tier, division: at < 0 ? null : (at as Rank['division']) };
}

/** Linear ladder index, used for comparisons and "highest rank achieved". */
export function rankIndex(r: Rank): number {
  const t = RANK_TIERS.indexOf(r.tier);
  if (t < DIVISION_TIERS.length) return t * 4 + (r.division ?? 0);
  return DIVISION_TIERS.length * 4 + (t - DIVISION_TIERS.length);
}

export function applyLp(rank: Rank, delta: number): { rank: Rank; promoted: boolean; demoted: boolean } {
  let { tier, division, lp } = rank;
  lp += delta;
  let promoted = false;
  let demoted = false;
  let guard = 0;
  while (guard++ < 50) {
    const tIdx = RANK_TIERS.indexOf(tier);
    if (division !== null) {
      if (lp >= 100) {
        lp -= 100;
        promoted = true;
        if (division < 3) division++;
        else if (tIdx + 1 < DIVISION_TIERS.length) { tier = RANK_TIERS[tIdx + 1]; division = 0; }
        else { tier = 'Master'; division = null; }
        continue;
      }
      if (lp < 0) {
        if (tier === 'Iron' && division === 0) { lp = 0; break; }
        demoted = true;
        lp += 100;
        lp = Math.min(lp, 75);
        if (division > 0) division--;
        else { tier = RANK_TIERS[tIdx - 1]; division = 3; }
        continue;
      }
      break;
    }
    // Apex tiers: LP accumulates without divisions.
    if (tier === 'Master' && lp >= LOCAL_GRANDMASTER_LP) { tier = 'Grandmaster'; promoted = true; continue; }
    if (tier === 'Grandmaster' && lp < LOCAL_GRANDMASTER_LP - 50) { tier = 'Master'; demoted = true; continue; }
    if (tier === 'Master' && lp < 0) { tier = 'Diamond'; division = 3; lp = 75; demoted = true; continue; }
    break;
  }
  return { rank: { tier, division, lp: Math.round(lp) }, promoted, demoted };
}

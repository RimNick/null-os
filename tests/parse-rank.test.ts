import { expect, it } from 'vitest';
import { parseRank, rankLabel, RANK_TIERS } from '../src/core/scoring/ranks';

it('reads back every rank label, and nothing else', () => {
  for (const tier of RANK_TIERS) for (const division of [0, 3, null] as const) expect(parseRank(rankLabel({ tier, division, lp: 0 }))).toEqual({ tier, division });
  for (const no of [undefined, '', 'Online', 'Unranked', 'Golden']) expect(parseRank(no)).toBeNull();
});

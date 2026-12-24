import { describe, expect, it } from 'vitest';
import { divisionBars, rankAura, rankEmblem, rankFrame } from '../src/client/art/rankEmblems';
import { RANK_TIERS } from '../src/core/scoring/ranks';

describe('rank emblems', () => {
  const size = (t: (typeof RANK_TIERS)[number]) => { const e = rankEmblem(t); return [e.halo, e.city, e.body, e.lit, e.drift].flat(); };
  it('gain detail with every tier', () => {
    const counts = RANK_TIERS.map((t) => size(t).length);
    for (let i = 1; i < counts.length; i++) expect(counts[i], RANK_TIERS[i]).toBeGreaterThan(counts[i - 1]);
  });
  it('are drawn from real numbers and colours', () => {
    for (const t of RANK_TIERS) for (const s of [...size(t), ...Object.values(rankFrame(t)).filter(Array.isArray).flat(), ...Object.values(rankAura(t)).filter(Array.isArray).flat(), ...divisionBars(t, 2)]) {
      expect(s.d).not.toMatch(/NaN|undefined|Infinity/);
      expect(s.fill).toMatch(/^(#[0-9a-f]{3,6}|none|url\(#face\))$/);
    }
  });
});

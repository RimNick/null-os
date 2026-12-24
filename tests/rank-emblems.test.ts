import { describe, expect, it } from 'vitest';
import { divisionBars, rankAura, rankEmblem, rankFrame } from '../src/client/art/rankEmblems';
import { RANK_TIERS } from '../src/core/scoring/ranks';

describe('rank emblems', () => {
  const size = (t: (typeof RANK_TIERS)[number]) => { const e = rankEmblem(t); return [e.halo, e.city, e.body, e.lit, e.drift].flat(); };
  it('gain detail with every tier', () => {
    const counts = RANK_TIERS.map((t) => size(t).length);
    for (let i = 1; i < counts.length; i++) expect(counts[i], RANK_TIERS[i]).toBeGreaterThan(counts[i - 1]);
  });
  it('move more with every tier, and nothing that is lit jumps from the wrong foot', () => {
    const moving = RANK_TIERS.map((t) => new Set(size(t).filter((s) => s.move).map((s) => `${s.move!.k}${s.move!.i}`)).size);
    for (let i = 2; i < moving.length; i++) expect(moving[i], RANK_TIERS[i]).toBeGreaterThan(moving[i - 1]);
    for (const t of RANK_TIERS) for (const s of [...size(t), ...rankFrame(t).top, ...rankAura(t).near]) if (s.move?.k === 'bar') expect(typeof s.move.y).toBe('number');
  });
  it('light one division stroke for IV and all four for I', () => { for (const d of [0, 1, 2, 3]) expect(divisionBars('Gold', d).filter((s) => s.move?.k === 'step')).toHaveLength(d + 1); });
  it('are drawn from real numbers and colours', () => {
    for (const t of RANK_TIERS) for (const s of [...size(t), ...Object.values(rankFrame(t)).filter(Array.isArray).flat(), ...Object.values(rankAura(t)).filter(Array.isArray).flat(), ...divisionBars(t, 2)]) {
      expect(s.d).not.toMatch(/NaN|undefined|Infinity/);
      expect(s.fill).toMatch(/^(#[0-9a-f]{3,6}|none|url\(#face\))$/);
    }
  });
});

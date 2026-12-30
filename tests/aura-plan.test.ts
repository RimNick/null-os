import { describe, expect, it } from 'vitest';
import { PARTS } from '../src/core/avatar/avatar';
import { AROUND, boltAt, countOf, pieceAt, PLANS, planOf, wildness, type Motion } from '../src/client/home/auraPlan';

const MOTIONS: Motion[] = ['flame', 'dust', 'petal', 'snow', 'bubble', 'smoke', 'spark', 'drift'];
describe('lobby auras (0.3.65)', () => {
  it('gives every aura something that moves, and no aura nothing', () => {
    expect(planOf('none')).toBeNull();
    for (const a of PARTS.aura) if (a.id !== 'none') expect(planOf(a.id), a.id).not.toBeNull();
    const ids = new Set<string>(PARTS.aura.map((a) => a.id));
    for (const id of Object.keys(PLANS)) expect(ids.has(id), id).toBe(true);
  });
  it('shows more for a rarer aura and fewer on a phone', () => {
    const r = ['common', 'uncommon', 'rare', 'epic', 'legendary'] as const;
    for (const m of MOTIONS) for (let i = 0; i < r.length; i++) {
      if (i) expect(countOf(m, r[i])).toBeGreaterThan(countOf(m, r[i - 1]));
      expect(countOf(m, r[i], true)).toBeLessThan(countOf(m, r[i]));
    }
  });
  it('keeps every piece drawable and in or near the picture, the same each time', () => {
    for (const m of MOTIONS) for (let i = 0; i < 60; i++) for (let t = 20; t < 40; t += 0.37) {
      const p = pieceAt(m, i, t, wildness('legendary'));
      expect(p).toEqual(pieceAt(m, i, t, wildness('legendary')));
      expect(p.x).toBeGreaterThan(-AROUND - 8); expect(p.x).toBeLessThan(40 + AROUND + 8); expect(p.y).toBeGreaterThan(-AROUND - 8); expect(p.y).toBeLessThan(40 + AROUND + 8);
      expect([0, 1, 2, 3]).toContain(p.tone); expect(p.alpha).toBeLessThanOrEqual(1); expect(p.size).toBeGreaterThan(0);
    }
  });
  it('strikes beside the face, never across it', () => {
    for (let n = 0; n < 300; n++) { const pts = boltAt(n); expect(pts.length).toBeGreaterThan(4); for (const [x, y] of pts) if (y > 14 && y < 30) expect(Math.abs(x - 19.5), `strike ${n}`).toBeGreaterThan(6); }
  });
});

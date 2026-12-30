import { describe, expect, it } from 'vitest';
import { placeRead, type Box } from '../src/client/match/readout';

const free = (y: number, h: number, l: number, r: number, bs: Box[]) => bs.every((b) => b[0] >= r || b[2] <= l || b[1] >= y + h || b[3] <= y);

describe('the place of the live profit on the graph', () => {
  it('stays where it is wanted when nothing is there', () => { expect(placeRead(120, null, 60, 300, 400, 30, 400, [[0, 100, 200, 300]])).toBe(120); });
  it('moves just clear of a candle in the way', () => { const c: Box[] = [[350, 100, 370, 200]]; const y = placeRead(150, null, 60, 300, 400, 30, 400, c); expect(free(y, 60, 300, 400, c)).toBe(true); expect(y).toBeLessThanOrEqual(204); });
  it('never covers anything while there is room, and never leaves the graph', () => {
    let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647; let tight = 0;
    for (let k = 0; k < 500; k++) {
      let p = 60 + rnd() * 280; const bars: Box[] = Array.from({ length: 10 }, (_, i) => { const top = p - rnd() * 30, low = p + rnd() * 30; p = Math.min(360, Math.max(40, p + (rnd() - 0.5) * 60)); return [300 + i * 12, top, 312 + i * 12, low]; });
      const y = placeRead(rnd() * 400, rnd() < 0.5 ? null : rnd() * 340, 50, 300, 420, 30, 400, bars);
      expect(y).toBeGreaterThanOrEqual(30); expect(y).toBeLessThanOrEqual(350);
      if (!free(y, 50, 300, 420, bars)) { tight++; for (let t = 30; t <= 350; t++) expect(free(t, 50, 300, 420, bars)).toBe(false); }
    }
    expect(tight).toBeLessThan(50);
  });
  it('stays on its side of the price when both sides are about as near', () => { const c: Box[] = [[300, 180, 400, 220]]; expect(placeRead(171, 224, 60, 300, 400, 30, 400, c)).toBe(224); expect(placeRead(171, 116, 60, 300, 400, 30, 400, c)).toBe(116); });
});

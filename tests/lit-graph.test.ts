import { describe, expect, it } from 'vitest';
import { Cells, shades } from '../src/client/match/litBars';
import { turn, type Mood } from '../src/client/match/graphFx';

const light = (n: number) => (n & 255) * 0.3 + ((n >> 8) & 255) * 0.59 + ((n >> 16) & 255) * 0.11;

describe('the lit match graph', () => {
  it('gets lighter with every shade, in every colour theme', () => {
    for (const c of ['#baff86', '#ff5a62', '#3dffa2', '#ff3d71', '#5ab4f5', '#e69f00', '#ffffff']) {
      const l = shades(c).map(light); expect(l).toHaveLength(7);
      for (let i = 1; i < 7; i++) expect(l[i], `${c} shade ${i}`).toBeGreaterThanOrEqual(l[i - 1]);
    }
  });
  it('draws a bar between its high and its low, and never outside the plot', () => {
    const cells = new Cells(); cells.begin(100, 100);
    cells.bar({ x: 50, w: 16, open: 60, close: 30, high: 20, low: 80, up: true }, '#baff86', 1);
    const rows = [...cells.px].flatMap((v, i) => (v ? [Math.floor(i / cells.w)] : []));
    expect(Math.min(...rows)).toBe(10); expect(Math.max(...rows)).toBe(39);
    for (const b of [{ x: -4, w: 16, open: -900, close: 5000, high: -2000, low: 9000, up: false }, { x: 104, w: 3, open: 50, close: 50, high: 50, low: 50, up: true }]) expect(() => cells.bar(b, '#ff5a62', 2)).not.toThrow();
    expect(cells.px).toHaveLength(2500);
  });
  it('changes mood through dark, and stays put when the price only flickers', () => {
    let m: Mood = { color: '#00ff00', k: 1 }; const seen = new Set<string>(); let least = 1;
    for (let i = 0; i < 40; i++) { const was = m; m = turn(m, '#ff0000', 0.033); seen.add(m.color); least = Math.min(least, m.k); if (m.color !== was.color) expect(m.k).toBe(0); }
    expect([...seen]).toEqual(['#00ff00', '#ff0000']); expect(least).toBe(0); expect(m).toEqual({ color: '#ff0000', k: 1 });
    m = turn(turn(m, '#00ff00', 0.033), '#ff0000', 0.033); expect(m.color).toBe('#ff0000'); expect(m.k).toBeGreaterThan(0.9);
  });
});

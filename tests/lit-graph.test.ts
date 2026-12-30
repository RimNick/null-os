import { describe, expect, it } from 'vitest';
import { flash, run, running, RUN_EVERY, RUN_MS, snap, TURN_MS } from '../src/client/match/litBars';
import { turn, type Mood } from '../src/client/match/graphFx';

describe('the moving match graph', () => {
  it('snaps a new bar open, a little too wide, and leaves it at its own width', () => {
    expect(snap(0)).toBe(0); expect(snap(260)).toBe(1); expect(snap(1e9)).toBe(1);
    const all = Array.from({ length: 26 }, (_, i) => snap(i * 10)); expect(Math.max(...all)).toBeGreaterThan(1.05); expect(Math.max(...all)).toBeLessThan(1.4); expect(Math.min(...all)).toBeGreaterThanOrEqual(0);
  });
  it('flashes a finished bar once and leaves the rest alone', () => { expect(flash(0)).toBe(1); expect(flash(TURN_MS)).toBe(0); expect(flash(-1)).toBe(0); expect(flash(1e9)).toBe(0); });
  it('runs light from the bar you got in on to the newest, and rests in between', () => {
    const n = 12, brightest = (ms: number) => { const v = Array.from({ length: n }, (_, i) => run(i, n, ms)); return v.indexOf(Math.max(...v)); };
    expect(brightest(900 + RUN_MS * 0.12)).toBeLessThan(2); expect(brightest(900 + RUN_MS * 0.85)).toBeGreaterThan(n - 3);
    for (const ms of [0, 500, 900 + RUN_MS + 100, 900 + RUN_EVERY - 1]) { expect(running(ms)).toBe(false); for (let i = 0; i < n; i++) expect(run(i, n, ms)).toBeLessThan(0.1); }
    expect(running(900 + RUN_EVERY + 100)).toBe(true); expect(run(0, 1, 1000)).toBe(0); expect(run(3, n, -1)).toBe(0);
  });
  it('changes mood through dark, and stays put when the price only flickers', () => {
    let m: Mood = { color: '#00ff00', k: 1 }; const seen = new Set<string>(); let least = 1;
    for (let i = 0; i < 40; i++) { const was = m; m = turn(m, '#ff0000', 0.033); seen.add(m.color); least = Math.min(least, m.k); if (m.color !== was.color) expect(m.k).toBe(0); }
    expect([...seen]).toEqual(['#00ff00', '#ff0000']); expect(least).toBe(0); expect(m).toEqual({ color: '#ff0000', k: 1 });
    m = turn(turn(m, '#00ff00', 0.033), '#ff0000', 0.033); expect(m.color).toBe('#ff0000'); expect(m.k).toBeGreaterThan(0.9);
  });
});

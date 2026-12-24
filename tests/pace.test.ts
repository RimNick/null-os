import { describe, expect, it } from 'vitest';
import { Pace } from '../src/client/pace';

/** Runs the clock for `s` seconds on a screen of `hz`, and counts what is drawn in the last second. */
function perSecond(p: Pace, hz: number, s: number, from = 1000) {
  let drawn = 0; const n = Math.round(hz * s);
  for (let i = 1; i <= n; i++) { const hit = p.beat(from + (i * 1000) / hz); if (hit && i > n - hz) drawn++; }
  return drawn;
}

describe('the beat of the scenery', () => {
  it.each([[60, 60], [75, 75], [100, 50], [120, 60], [144, 72], [165, 55], [175, 58], [240, 60]])('on a %i Hz screen draws about %i a second', (hz, want) => {
    expect(Math.abs(perSecond(new Pace(), hz, 3) - want)).toBeLessThanOrEqual(1);
  });
  it('steps evenly', () => {
    const p = new Pace(); perSecond(p, 175, 3);
    const hits: number[] = [];
    for (let i = 1; i <= 90; i++) if (p.beat(4000 + (i * 1000) / 175)) hits.push(i);
    expect(new Set(hits.slice(1).map((h, i) => h - hits[i]))).toEqual(new Set([3]));
  });
  it('a phone draws about 30', () => { expect(perSecond(new Pace(true), 60, 3)).toBe(30); });
  it('halves its work when pictures are being missed, and tries again later', () => {
    const p = new Pace(); perSecond(p, 60, 3);
    let now = 4000;
    for (let i = 0; i < 80; i++) { now += i % 2 ? 1000 / 60 : 1000 / 30; p.beat(now); }
    expect(p.every(now)).toBe(2);
    expect(perSecond(p, 60, 25, now)).toBe(60);
  });
});

import { existsSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { musicLevel, type MusicClock } from '../src/client/audio/matchMusic';
import { layerEntry, MATCH_BAR, MATCH_BEAT, TRACKS } from '../src/client/audio/music';

const at = (elapsed: number, total = 900, over: Partial<MusicClock> = {}): MusicClock => ({
  phase: 'live', mode: 'ranked', liveElapsedMs: elapsed * 1000, liveRemainingMs: (total - elapsed) * 1000,
  inFinalPhase: total - elapsed <= 60, config: { matchSeconds: total, finalPhaseSeconds: 60 }, ...over,
});

describe('match music', () => {
  it('builds with the clock and is fullest in the last minute', () => {
    expect(musicLevel(at(0, 900, { phase: 'prep' }))).toBe(0);
    expect([0, 279, 281, 559, 561, 839, 840, 899].map((s) => musicLevel(at(s)))).toEqual([1, 1, 2, 2, 3, 3, 4, 4]);
  });
  it('never steps back during a match, at any length', () => {
    for (const total of [120, 300, 480, 600, 900]) {
      let last = 0;
      for (let s = 0; s < total; s++) { const n = musicLevel(at(s, total)); expect(n).toBeGreaterThanOrEqual(last); expect(n - last).toBeLessThanOrEqual(1); last = n; }
      expect(last).toBe(4);
    }
  });
  it('keeps Personal Trading at the calm levels', () => {
    for (let s = 0; s < 900; s += 10) expect(musicLevel(at(s, 900, { mode: 'personal' }))).toBeLessThanOrEqual(2);
  });
  it('brings layers in on the beat, with room for the swell before later ones', () => {
    for (const t of [0, 0.3, 5, 17.77, 200.1]) {
      const first = layerEntry(t, 1); expect(first.lift).toBe(false);
      expect(first.at).toBeGreaterThanOrEqual(t); expect(first.at - t).toBeLessThanOrEqual(MATCH_BEAT + 1e-9);
      const later = layerEntry(t, 3); const bars = later.at / MATCH_BAR; expect(later.lift).toBe(true);
      expect(Math.abs(bars - Math.round(bars))).toBeLessThan(1e-9); expect(later.at - t).toBeGreaterThanOrEqual(MATCH_BAR - 1e-9); expect(later.at - t).toBeLessThanOrEqual(2 * MATCH_BAR + 1e-9);
    }
  });
  it('ships every file it plays', () => {
    for (const f of [...Object.values(TRACKS).flatMap((t) => t.files), 'music.match.lift', 'music.match.riser']) expect(existsSync(`public/assets/audio/${f}.ogg`), f).toBe(true);
  });
});

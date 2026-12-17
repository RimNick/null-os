import { describe, expect, it } from 'vitest';
import { LocalMatch } from '../src/core/match/match';
import { botSkillFor, matchConfigFor } from '../src/core/config';
import { BOT_ROSTER, makePersona, STRATEGIES } from '../src/core/match/bots';
import { createRng } from '../src/core/rng';

const run = (seed: string, botSkill: number) => {
  const m = new LocalMatch({ seed, format: 'solo', config: matchConfigFor('quick'), playerName: 'P', botSkill });
  m.skipPrep(); let g = 0; while (m.phase !== 'settled' && g++ < 50000) m.update(1000);
  return m.settle();
};

describe('bots (0.3.8)', () => {
  it('maps rank to skill and keeps persona skill in range', () => {
    expect(botSkillFor(0, 32)).toBe(0.25);
    expect(botSkillFor(32, 32)).toBe(0.9);
    for (let i = 0; i < 50; i++) { const p = makePersona(createRng(`p${i}`), i % 2 ? 1 : 0); expect(p.skill).toBeGreaterThanOrEqual(0); expect(p.skill).toBeLessThanOrEqual(1); }
  });
  it('every roster strategy exists, and matches stay deterministic with a bot skill', () => {
    for (const b of BOT_ROSTER) expect(STRATEGIES[b.strategy]).toBeTruthy();
    const a = run('bots-det', 0.8), b = run('bots-det', 0.8);
    expect(a.competitors.map((c) => c.metrics.finalEquity)).toEqual(b.competitors.map((c) => c.metrics.finalEquity));
    const c = run('bots-det', 0.2);
    expect(c.competitors.map((x) => x.metrics.finalEquity)).not.toEqual(a.competitors.map((x) => x.metrics.finalEquity));
  }, 120000);
});

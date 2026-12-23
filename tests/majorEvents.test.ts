import { describe, expect, it } from 'vitest';
import { matchConfigFor, customMatchConfig, DEFAULT_CUSTOM_RULES, DEFAULT_EXECUTION } from '../src/core/config';
import { SimulatedMarketSession } from '../src/core/market/session';
import { universeFor } from '../src/core/market/assets';

function run(seed: string, preset: 'standard' | 'blitz') {
  // Market Events on their own; big moves (moves.ts) publish the same kind of headline and have their own tests.
  const cfg = matchConfigFor(preset); cfg.market.bigMoves = 0;
  const s = new SimulatedMarketSession(seed, universeFor({ multiAsset: false, coinSet: 'all' }), cfg.market, cfg.execution ?? DEFAULT_EXECUTION);
  const seenAt: Record<string, number> = {};
  while (!s.isFinished) for (const h of s.advance()) seenAt[h.id] = s.tickIndex;
  return { s, seenAt };
}

describe('Market Events (0.3.7)', () => {
  it('standard has one and blitz two, each with a live headline and a later recap', () => {
    for (const [preset, n] of [['standard', 1], ['blitz', 2]] as const) {
      for (const seed of ['a', 'b', 'c']) {
        const { s, seenAt } = run(seed, preset);
        const live = s.headlines().filter((h) => h.major === 'live');
        const recap = s.headlines().filter((h) => h.major === 'recap');
        expect(live.length).toBe(n);
        expect(recap.length).toBe(n);
        for (const h of live) {
          expect(h.tickIndex).toBeGreaterThanOrEqual(s.historyTicks);
          // The live headline never names the event type.
          expect(h.title).not.toMatch(/crash|squeeze|rotation|storm/i);
          const r = recap.find((x) => x.id === `${h.id}-recap`)!;
          expect(r).toBeTruthy();
          expect(seenAt[r.id]).toBeGreaterThan(seenAt[h.id]);
          expect(r.title).toMatch(/Recap/);
        }
      }
    }
  });

  it('is deterministic and off for custom "no news" and historical configs', () => {
    const a = run('det', 'standard').s, b = run('det', 'standard').s;
    expect(a.fingerprint()).toBe(b.fingerprint());
    expect(a.headlines().map((h) => h.title)).toEqual(b.headlines().map((h) => h.title));
    expect(customMatchConfig({ ...DEFAULT_CUSTOM_RULES, news: 'off' }).market.majorEvents).toBe(0);
    expect(customMatchConfig({ ...DEFAULT_CUSTOM_RULES, news: 'busy' }).market.majorEvents).toBe(2);
  });
});

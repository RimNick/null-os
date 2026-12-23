import { describe, expect, it } from 'vitest';
import { customMatchConfig, DEFAULT_CUSTOM_RULES, historicalMatchConfigFor, matchConfigFor } from '../src/core/config';
import { SimulatedMarketSession } from '../src/core/market/session';
import { buildUniverse, universeFor } from '../src/core/market/assets';
import { planStories, type Story } from '../src/core/market/moves';
import { bossById, bossMatchConfig } from '../src/core/boss/bosses';
import { createRng } from '../src/core/rng';
import { runningStories } from '../src/client/match/news';
import { queueMarketFor } from '../server/hub';

const session = (seed: string, preset: 'standard' | 'blitz' = 'standard', bigMoves?: number) => {
  const cfg = matchConfigFor(preset);
  if (bigMoves !== undefined) cfg.market.bigMoves = bigMoves;
  return new SimulatedMarketSession(seed, buildUniverse(), cfg.market, cfg.execution);
};
const stories = (s: SimulatedMarketSession) => (s as unknown as { stories: Story[] }).stories;

describe('big moves (practice market)', () => {
  it('every match gets a mix, and explosions stay occasional', () => {
    const booms: number[] = [];
    for (let i = 0; i < 200; i++) {
      const plan = planStories(createRng(`mix${i}`), 7, buildUniverse(), 4320, 1440);
      const n = (k: Story['kind']) => plan.filter((s) => s.kind === k).length;
      expect(plan.length).toBe(7);
      for (const k of ['fakeout', 'coin_crash', 'market_wave', 'false_rumour'] as const) expect(n(k)).toBeGreaterThanOrEqual(1);
      const coins = plan.flatMap((s) => (s.symbol ? [s.symbol] : []));
      expect(new Set(coins).size).toBe(coins.length);
      booms.push(n('explosion'));
    }
    expect(Math.max(...booms)).toBeLessThanOrEqual(2);
    expect(booms.filter((x) => x === 0).length).toBeGreaterThan(10);
    const avg = booms.reduce((a, b) => a + b, 0) / booms.length;
    expect(avg).toBeGreaterThan(0.9); expect(avg).toBeLessThan(1.4);
  });

  it('explosions really explode and coin crashes really crash', () => {
    for (let i = 0; i < 6; i++) {
      const m = session(`size${i}`);
      while (!m.isFinished) m.advance();
      for (const st of stories(m)) {
        if (!st.symbol) continue;
        const p = m.recentPrices(st.symbol, m.totalTicks).slice(st.startTick - 1, st.endTick + 1);
        if (st.kind === 'explosion') expect(Math.max(...p) / p[0] - 1).toBeGreaterThan(0.3);
        if (st.kind === 'coin_crash') expect(Math.min(...p) / p[0] - 1).toBeLessThan(-0.2);
      }
    }
  });

  it('is the same market for every seat, and leaves the rest of the market untouched', () => {
    const a = session('same'), b = session('same'), off = session('same', 'standard', 0);
    for (const s of [a, b, off]) while (!s.isFinished) s.advance();
    expect(a.fingerprint()).toBe(b.fingerprint());
    // Before the first story begins, prices match a market without big moves exactly.
    const first = Math.min(...stories(a).map((s) => s.startTick));
    for (const sym of ['BTC', 'PEPE', 'WIF']) expect(a.recentPrices(sym, a.totalTicks).slice(0, first)).toEqual(off.recentPrices(sym, off.totalTicks).slice(0, first));
  });

  it('warns before, explains after, and the wording never names the ending', () => {
    for (const preset of ['standard', 'blitz'] as const) for (let i = 0; i < 4; i++) {
      const m = session(`news${i}`, preset);
      const seen: Record<string, number> = {};
      while (!m.isFinished) for (const h of m.advance()) seen[h.id] = m.tickIndex;
      for (const st of stories(m)) {
        const h = m.headlines().find((x) => x.id === `n-${st.id}`)!, recap = m.headlines().find((x) => x.id === `n-${st.id}-recap`)!;
        expect(h.title).not.toMatch(/explo|crash|fake|surge|soar|plunge|rise|fall/i);
        expect(seen[h.id]).toBe(st.headlineTick);
        expect(seen[recap.id]).toBe(st.endTick);
        expect(seen[recap.id]).toBeGreaterThan(seen[h.id]);
      }
      expect(runningStories(m.headlines())).toEqual([]);
    }
  });

  it('never touches real history, bosses or no-news lobbies', () => {
    expect(historicalMatchConfigFor('standard').market.bigMoves).toBe(0);
    expect(bossMatchConfig(bossById('bear')!, 'standard').market.bigMoves).toBe(0);
    expect(customMatchConfig({ ...DEFAULT_CUSTOM_RULES, news: 'off' }).market.bigMoves).toBe(0);
    expect(customMatchConfig({ ...DEFAULT_CUSTOM_RULES, news: 'busy' }).market.bigMoves).toBeGreaterThan(customMatchConfig(DEFAULT_CUSTOM_RULES).market.bigMoves!);
  });

  it('works in a lobby with only big coins', () => {
    const u = universeFor({ coinSet: 'majors' });
    expect(planStories(createRng('majors'), 7, u, 4320, 1440).length).toBeGreaterThanOrEqual(5);
  });

  it('Casual plays the practice market; Ranked keeps real history', () => {
    expect(queueMarketFor('casual', 'historical', 'historical', true)).toBe('synthetic');
    expect(queueMarketFor('ranked', 'historical', 'synthetic', true)).toBe('historical');
  });
});

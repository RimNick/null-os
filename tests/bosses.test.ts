import { describe, expect, it } from 'vitest';
import { LocalMatch, type MatchSetup } from '../src/core/match/match';
import { BOSSES, bossById, bossMatchConfig, type BossDef } from '../src/core/boss/bosses';
import { judgeBoss, judgeCheck } from '../src/core/boss/objective';
import { SimulatedMarketSession } from '../src/core/market/session';
import { buildUniverse } from '../src/core/market/assets';
import { recordBossResult } from '../src/client/state/bosses';

const setup = (boss: BossDef, seed: string, preset: 'standard' | 'quick' = 'quick'): MatchSetup => ({
  seed, format: 'solo', mode: 'boss', boss, config: bossMatchConfig(boss, preset), playerName: 'Tester', marketSource: { kind: 'synthetic' },
});
const play = (s: MatchSetup) => { const m = new LocalMatch(s); m.skipPrep(); m.update(1e9); return m; };

describe('Boss Battles', () => {
  it('defines the eight approved bosses, each with an objective and a trophy', () => {
    expect(BOSSES.map((b) => b.name)).toEqual(['The Bear', 'The Bull', 'The Whale', 'The Phantom', 'The Mirage', 'The Hydra', 'The Black Swan', 'Kevin']);
    for (const b of BOSSES) {
      expect(b.checks.length).toBeGreaterThan(0);
      expect(b.trophy).toBeTruthy();
      expect(bossById(b.id)).toBe(b);
    }
  });

  it('is deterministic: the same seed gives the same market', () => {
    const b = bossById('hydra')!;
    const a = play(setup(b, 'det-1')), c = play(setup(b, 'det-1'));
    expect(a.market.fingerprint()).toBe(c.market.fingerprint());
    expect(a.market.fingerprint()).not.toBe(play(setup(b, 'det-2')).market.fingerprint());
  });

  it('a scenario leaves the unscripted market untouched until it is used', () => {
    const cfg = bossMatchConfig(bossById('bear')!, 'quick').market;
    const plain = new SimulatedMarketSession('same', buildUniverse(), cfg, bossMatchConfig(bossById('bear')!, 'quick').execution);
    const again = new SimulatedMarketSession('same', buildUniverse(), cfg, bossMatchConfig(bossById('bear')!, 'quick').execution, undefined);
    while (!plain.isFinished) { plain.advance(); again.advance(); }
    expect(plain.fingerprint()).toBe(again.fingerprint());
  });

  it('the Bear pulls the market down and the Bull pushes it up', () => {
    const avg = (id: string) => [0, 1, 2, 3].map((i) => play(setup(bossById(id)!, `dir-${i}`, 'standard')).market.stats('BTC').changeSession).reduce((a, b) => a + b, 0) / 4;
    expect(avg('bear')).toBeLessThan(-0.04);
    expect(avg('bull')).toBeGreaterThan(0.04);
  });

  it('boss headlines are fictional and only public once their tick is revealed', () => {
    const m = new LocalMatch(setup(bossById('phantom')!, 'news', 'standard'));
    m.skipPrep();
    const seen = new Set<string>();
    while (!m.market.isFinished) {
      m.update(250);
      for (const h of m.market.headlines()) {
        expect(h.tickIndex).toBeLessThanOrEqual(m.market.tickIndex);
        expect(h.fictional).toBe(true);
        if (h.id.startsWith('n-s')) seen.add(h.id);
      }
      if (m.phase === 'settled') break;
    }
    expect(seen.size).toBe(4); // four phantom breakouts, each announced
  });

  it('Kevin buys BTC and ETH and never sells; you must beat his return', () => {
    const m = play(setup(bossById('kevin')!, 'kev'));
    const kevin = m.competitors.find((c) => c.name === 'Kevin')!;
    expect(m.competitors).toHaveLength(2);
    expect(kevin.account.trades.length).toBeGreaterThan(0);
    expect(kevin.account.trades.every((t) => t.closedBy === 'settlement')).toBe(true);
    expect(new Set(kevin.account.fills.filter((f) => f.side === 'buy').map((f) => f.symbol))).toEqual(new Set(['BTC', 'ETH']));
    const r = m.result!;
    expect(r.boss?.checks[0].label).toBe('Beat Kevin');
    // An idle player finishes flat: wins exactly when Kevin lost money.
    const kevinRet = r.competitors.find((c) => c.name === 'Kevin')!.metrics.netReturn;
    expect(r.victory).toBe(0 > kevinRet);
  });

  it('victory is the boss objective, never the placement', () => {
    for (const b of BOSSES) {
      const r = play(setup(b, `v-${b.id}`)).result!;
      expect(r.mode).toBe('boss');
      expect(r.boss?.id).toBe(b.id);
      expect(r.victory).toBe(r.boss!.won);
      expect(r.boss!.won).toBe(r.boss!.checks.every((c) => c.met));
      // Doing nothing never beats a boss that needs trades or time in the market.
      if (b.checks.some((c) => c.kind === 'minTrades' || c.kind === 'minExposure' || (c.kind === 'minReturn' && c.value > 0))) expect(r.victory).toBe(false);
    }
  });

  it('judges each objective by its threshold', () => {
    const f = { netReturn: 0.02, maxDrawdown: 0.05, completedTrades: 3, avgExposure: 0.5, executionCostPct: 0.004, rivalReturn: 0.03 };
    expect(judgeCheck({ kind: 'minReturn', value: 0.02 }, f).met).toBe(true);
    expect(judgeCheck({ kind: 'maxDrawdown', value: 0.04 }, f).met).toBe(false);
    expect(judgeCheck({ kind: 'minTrades', value: 4 }, f).met).toBe(false);
    expect(judgeCheck({ kind: 'minExposure', value: 0.5 }, f).met).toBe(true);
    expect(judgeCheck({ kind: 'maxCost', value: 0.005 }, f).met).toBe(true);
    expect(judgeCheck({ kind: 'beatRival', rival: 'Kevin' }, f).met).toBe(false);
    expect(judgeBoss([{ kind: 'minReturn', value: 0 }, { kind: 'minTrades', value: 3 }], f).won).toBe(true);
  });

  it('records attempts, wins and the first win (trophy) on this device', () => {
    const r = play(setup(bossById('bear')!, 'rec')).result!;
    const won = { ...r, boss: { ...r.boss!, won: true } };
    const a = recordBossResult({}, r);
    expect(a.records.bear.attempts).toBe(1);
    const b = recordBossResult(a.records, won);
    expect(b.firstWin).toBe(true);
    expect(b.records.bear.wins).toBe(1);
    expect(recordBossResult(b.records, won).firstWin).toBe(false);
  });
});

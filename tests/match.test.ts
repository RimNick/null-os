import { describe, expect, it } from 'vitest';
import { LocalMatch, FORMATS, type MatchFormat } from '../src/core/match/match';
import { matchConfigFor } from '../src/core/config';

const quick = matchConfigFor('quick');

function runToEnd(m: LocalMatch, onLive?: (m: LocalMatch) => void) {
  m.skipPrep();
  let guard = 0;
  while (m.phase !== 'settled' && guard++ < 10_000) {
    m.update(250);
    onLive?.(m);
  }
  return m.settle();
}

describe('LocalMatch', () => {
  it.each(Object.keys(FORMATS) as MatchFormat[])('%s: runs a full match to deterministic settlement', (format) => {
    const m = new LocalMatch({ seed: `fmt-${format}`, format, config: quick, playerName: 'Tester' });
    const f = FORMATS[format];
    expect(m.competitors).toHaveLength(f.teams * f.teamSize);
    const res = runToEnd(m);
    expect(m.market.isFinished).toBe(true);
    expect(res.competitors.map((c) => c.placement).sort((a, b) => a - b)).toEqual(res.competitors.map((_, i) => i + 1));
    expect(res.teams.map((t) => t.placement).sort()).toEqual(res.teams.map((_, i) => i + 1));
    for (const c of m.competitors) {
      expect(c.account.checkInvariants()).toEqual([]);
      expect(c.account.openPositions()).toHaveLength(0);
      expect(c.account.cash).toBeGreaterThanOrEqual(0);
    }
    expect(res.simulated).toBe(true);
    expect(Number.isFinite(res.player.lp.total)).toBe(true);
  });

  it('blocks trading during preparation and after settlement', () => {
    const m = new LocalMatch({ seed: 'prep', format: 'solo', config: quick, playerName: 'P' });
    const r = m.submitOrder({ clientOrderId: 'x', symbol: 'BTC', side: 'buy', type: 'market', quantity: 0.01 });
    expect(r.ok).toBe(false);
    runToEnd(m);
    expect(m.submitOrder({ clientOrderId: 'y', symbol: 'BTC', side: 'buy', type: 'market', quantity: 0.01 }).ok).toBe(false);
  });

  it('player trades flow into results with tiers and the player can gain or lose LP', () => {
    const m = new LocalMatch({ seed: 'player-trades', format: 'duo', config: quick, playerName: 'P' });
    let n = 0;
    const res = runToEnd(m, (mm) => {
      if (mm.phase !== 'live') return;
      n++;
      if (n % 40 === 1) mm.submitOrder({ clientOrderId: `buy-${n}`, symbol: 'ETH', side: 'buy', type: 'market', quantity: 0.3 });
      if (n % 40 === 20) {
        const p = mm.player.account.position('ETH');
        if (p) mm.submitOrder({ clientOrderId: `sell-${n}`, symbol: 'ETH', side: 'sell', type: 'market', quantity: p.quantity });
      }
    });
    expect(res.player.trades.length).toBeGreaterThan(3);
    for (const t of res.player.trades) expect(['crimson', 'silver', 'emerald', 'amethyst', 'gold']).toContain(t.tier);
    expect(res.player.lp.modifiers.some((x) => x.key === 'team')).toBe(true);
  });

  it('recovers a match exactly from seed + action log (crash recovery / verification)', () => {
    const setup = { seed: 'replay', format: 'trio' as const, config: quick, playerName: 'P' };
    const live = new LocalMatch(setup);
    live.skipPrep();
    let n = 0;
    while (live.liveElapsedMs < 60_000) {
      live.update(250);
      n++;
      if (n === 3) live.submitOrder({ clientOrderId: 'a', symbol: 'SOL', side: 'buy', type: 'market', quantity: 10 });
      if (n === 4) live.submitOrder({ clientOrderId: 'b', symbol: 'SOL', side: 'sell', type: 'stop_loss', quantity: 10, triggerPrice: 140 });
      if (n === 50) live.submitOrder({ clientOrderId: 'c', symbol: 'DOGE', side: 'buy', type: 'limit', quantity: 5000, limitPrice: 0.14 });
      if (n === 120) {
        const o = live.player.account.openOrders().find((x) => x.symbol === 'DOGE');
        if (o) live.cancelOrder(o.id);
      }
    }
    const restored = LocalMatch.replay(setup, live.actions, live.liveElapsedMs);
    expect(restored.market.fingerprint()).toBe(live.market.fingerprint());
    for (let i = 0; i < live.competitors.length; i++) {
      expect(restored.competitors[i].account.equity()).toBeCloseTo(live.competitors[i].account.equity(), 9);
      expect(restored.competitors[i].account.fills.length).toBe(live.competitors[i].account.fills.length);
    }
    expect(restored.player.account.orders.map((o) => o.status)).toEqual(live.player.account.orders.map((o) => o.status));
  });

  it('every competitor faces identical market conditions', () => {
    const m = new LocalMatch({ seed: 'same', format: 'solo', config: quick, playerName: 'P' });
    const m2 = new LocalMatch({ seed: 'same', format: 'five', config: quick, playerName: 'Q' });
    m.skipPrep(); m2.skipPrep();
    m.update(30_000); m2.update(30_000);
    expect(m.market.fingerprint()).toBe(m2.market.fingerprint());
  });
});

describe('simulated opponents', () => {
  it('bots sharing a strategy do not trade identically, and party names are not reused by bots', () => {
    const m = new LocalMatch({ seed: 'persona', format: 'five', config: quick, playerName: 'P', partyNames: ['Darth Trader'] });
    expect(m.competitors.filter((c) => c.name === 'Darth Trader')).toHaveLength(1);
    m.skipPrep();
    while (m.phase !== 'settled') m.update(1000);
    const byStrategy = new Map<string, number[]>();
    for (const c of m.competitors) if (c.strategy) byStrategy.set(c.strategy.key, [...(byStrategy.get(c.strategy.key) ?? []), c.account.equity()]);
    for (const eqs of byStrategy.values()) if (eqs.length > 1 && eqs.some((e) => e !== 10_000)) expect(new Set(eqs.map((e) => e.toFixed(6))).size).toBeGreaterThan(1);
  });
});

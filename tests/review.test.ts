import { describe, expect, it } from 'vitest';
import { LocalMatch } from '../src/core/match/match';
import { matchConfigFor } from '../src/core/config';
import { buildReview } from '../src/client/match/review';

describe('post-match review data (0.3.3)', () => {
  const m = new LocalMatch({ seed: 'review', format: 'solo', config: matchConfigFor('quick'), playerName: 'P' });
  m.skipPrep();
  let n = 0;
  while (m.phase !== 'settled') {
    m.update(250);
    if (m.phase !== 'live') continue;
    n++;
    if (n % 40 === 1) m.submitOrder({ clientOrderId: `b-${n}`, symbol: 'ETH', side: 'buy', type: 'market', quantity: 0.5 });
    if (n % 40 === 20) { const p = m.player.account.position('ETH'); if (p) m.submitOrder({ clientOrderId: `s-${n}`, symbol: 'ETH', side: 'sell', type: 'market', quantity: p.quantity }); }
  }
  const res = m.settle();
  const rv = buildReview(m, res);

  it('race shows the top three plus the player, with settled returns that match the standings', () => {
    expect(rv.race.some((r) => r.isPlayer)).toBe(true);
    expect(rv.race.length).toBeLessThanOrEqual(4);
    for (const line of rv.race) {
      const c = res.competitors.find((x) => x.id === line.id)!;
      expect(line.final).toBe(c.metrics.netReturn);
      expect(line.placement).toBe(c.placement);
      expect(line.returns.length).toBeLessThanOrEqual(240);
    }
  });

  it('trade times map onto the equity curve', () => {
    const last = res.playerEquityCurve.length - 1;
    for (const t of res.player.trades) {
      const i = Math.round((t.closedTime - rv.sessionOpen) / rv.sampleMs);
      expect(i).toBeGreaterThanOrEqual(0);
      expect(i).toBeLessThanOrEqual(last + 1);
    }
  });

  it('peak and trough come from the equity curve, and movers have the right sign', () => {
    expect(rv.peak.equity).toBe(Math.max(...res.playerEquityCurve));
    expect(rv.trough.equity).toBe(Math.min(...res.playerEquityCurve));
    if (rv.topGainer) expect(rv.topGainer.change).toBeGreaterThan(0);
    if (rv.topLoser) expect(rv.topLoser.change).toBeLessThan(0);
  });
});

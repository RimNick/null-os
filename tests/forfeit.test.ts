import { describe, expect, it } from 'vitest';
import { LocalMatch } from '../src/core/match/match';
import { matchConfigFor } from '../src/core/config';
import { bossById, bossMatchConfig } from '../src/core/boss/bosses';

const quick = matchConfigFor('quick');
const live = (m: LocalMatch, ms = 20_000) => { m.skipPrep(); m.update(ms); return m; };

describe('Leaving a match from the in-game menu (forfeit)', () => {
  it('ranked: positions are closed, the match plays out for the others, and the player is last and defeated', () => {
    const m = live(new LocalMatch({ seed: 'ff-ranked', format: 'solo', config: quick, playerName: 'Quitter' }));
    const buy = m.submitOrder({ clientOrderId: 'b1', symbol: 'BTC', side: 'buy', type: 'market', quantity: 0.05 });
    expect(buy.ok).toBe(true);
    const r = m.forfeit();
    expect(m.phase).toBe('settled');
    expect(m.market.isFinished).toBe(true);
    expect(m.player.account.openPositions()).toHaveLength(0);
    expect(r.forfeited).toBe(true);
    expect(r.victory).toBe(false);
    expect(r.player.placement).toBe(r.competitors.length);
    expect(m.settle()).toBe(r);
  });

  it('works during preparation too', () => {
    const m = new LocalMatch({ seed: 'ff-prep', format: 'duel', config: quick, playerName: 'Early' });
    const r = m.forfeit();
    expect(r.player.placement).toBe(2);
    expect(r.victory).toBe(false);
  });

  it('Personal Trading ends the session at the current tick', () => {
    const m = live(new LocalMatch({ seed: 'ff-personal', format: 'solo', mode: 'personal', config: quick, playerName: 'Solo' }));
    const t = m.market.tickIndex;
    const r = m.forfeit();
    expect(m.market.tickIndex).toBe(t);
    expect(m.market.isFinished).toBe(false);
    expect(r.competitors).toHaveLength(1);
  });

  it('a boss fight given up is a loss with no trophy', () => {
    const b = bossById('bull')!;
    const m = live(new LocalMatch({ seed: 'ff-boss', format: 'solo', mode: 'boss', boss: b, config: bossMatchConfig(b, 'quick'), playerName: 'P' }));
    const r = m.forfeit();
    expect(r.boss?.won).toBe(false);
    expect(r.victory).toBe(false);
  });

  it('an ordinary match never reports a forfeit', () => {
    const m = live(new LocalMatch({ seed: 'ff-none', format: 'solo', config: quick, playerName: 'Stayer' }), 1e9);
    expect(m.result?.forfeited).toBeUndefined();
  });
});

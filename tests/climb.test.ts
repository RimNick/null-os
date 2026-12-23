import { describe, expect, it } from 'vitest';
import { earnOf, openedAt, streakEarn, winSize } from '../src/client/match/climb';
import type { Fill } from '../src/core/trading/types';

describe('the climb and win celebrations', () => {
  it('steps the colour with the return and holds it just below a step', () => {
    expect([-0.01, 0, 0.001, 0.005, 0.012, 0.03].map((r) => earnOf(r))).toEqual(['loss', 'even', 'green', 'teal', 'purple', 'gold']);
    expect(earnOf(0.0235, 'gold')).toBe('gold');
    expect(earnOf(0.0235)).toBe('purple');
    expect(earnOf(0.02, 'gold')).toBe('purple');
    expect(earnOf(-0.01, 'gold')).toBe('loss');
  });

  it('never celebrates a loss or a break-even trade', () => {
    for (const ret of [-0.2, -0.0001, 0]) expect(winSize(ret * 10_000, ret, 10_000)).toBeNull();
    // A held colour can never turn a losing trade into a win.
    expect(winSize(-5, -0.001, 10_000, 'gold')).toBeNull();
  });

  it('needs real money behind a good return', () => {
    expect(winSize(0.5, 0.05, 10_000)).toBeNull();
    expect(winSize(12, 0.012, 10_000)).toBe('big');
    expect(winSize(30, 0.03, 10_000)).toBe('gold');
    expect(winSize(300, 0.03, 10_000)).toBe('gold');
    expect(winSize(520, 0.06, 10_000)).toBe('mega');
  });

  it('colours streaks on the same ladder', () => {
    expect([2, 3, 4, 5, 9].map(streakEarn)).toEqual(['green', 'teal', 'purple', 'gold', 'gold']);
  });

  it('finds where the current holding was opened', () => {
    const f = (time: number, side: 'buy' | 'sell', quantity: number) => ({ symbol: 'BTC', time, side, quantity }) as Fill;
    expect(openedAt([f(1, 'buy', 1), f(2, 'buy', 1)], 'BTC')).toBe(1);
    expect(openedAt([f(1, 'buy', 1), f(2, 'sell', 1), f(3, 'buy', 2)], 'BTC')).toBe(3);
    expect(openedAt([], 'BTC')).toBeNull();
  });
});

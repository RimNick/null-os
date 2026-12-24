import { describe, expect, it } from 'vitest';
import { price, qty, usd } from '../src/client/format';

describe('grouped numbers', () => {
  it('reads the same as toLocaleString', () => {
    for (const v of [0, 0.005, 1.005, 12.345, 999.995, 1000, 1234.5, 98765.4321, 1e9 + 0.125]) {
      for (const d of [0, 1, 2, 4]) {
        const o = { minimumFractionDigits: d, maximumFractionDigits: d };
        expect(usd(v, d)).toBe('$' + v.toLocaleString('en-US', o));
        expect(usd(-v, d)).toBe((v ? '-' : '') + '$' + v.toLocaleString('en-US', o));
      }
      if (v >= 1000) {
        expect(price(v)).toBe(v.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
        expect(qty(v)).toBe(v.toLocaleString('en-US', { maximumFractionDigits: 0 }));
      }
    }
  });
});

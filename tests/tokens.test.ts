import { describe, expect, it } from 'vitest';
import { EMBLEM_CELLS, emblemPixels, type EmblemId } from '../src/client/art/emblems';
import { readColour, TOKEN_CELLS, tokenPixels } from '../src/client/art/tokens';

const at = (px: Uint8ClampedArray, n: number, x: number, y: number) => [...px.slice((y * n + x) * 4, (y * n + x) * 4 + 4)];

describe('asset badges', () => {
  it('reads both ways a colour is written', () => {
    expect(readColour('#f0a03c')).toEqual([240, 160, 60]);
    expect(readColour('hsl(120 100% 50%)')).toEqual([0, 255, 0]);
  });
  it('has a different outline for each kind of asset, so colour is never the only sign', () => {
    const outline = (s: 'coin' | 'stock' | 'forex' | 'metal') => { const p = tokenPixels(s, '#8090a0', 'A'); let o = ''; for (let i = 3; i < p.length; i += 4) o += p[i] ? '1' : '0'; return o; };
    expect(new Set((['coin', 'stock', 'forex', 'metal'] as const).map(outline)).size).toBe(4);
  });
  it('puts the letter in the middle, in light ink', () => {
    const p = tokenPixels('coin', '#4a7de0', 'I');
    expect(at(p, TOKEN_CELLS, 8, 9)[0]).toBeGreaterThan(180);
    expect(tokenPixels('coin', '#4a7de0', 'B')).not.toEqual(p);
  });
});

describe('news marks', () => {
  it('stay neutral: no green and no red on any of them', () => {
    for (const id of ['globe', 'swap', 'blocks', 'chip', 'court', 'drop', 'bell', 'paper'] as EmblemId[]) {
      const p = emblemPixels(id);
      for (let i = 0; i < EMBLEM_CELLS * EMBLEM_CELLS * 4; i += 4) if (p[i + 3]) {
        const [r, g, b] = [p[i], p[i + 1], p[i + 2]];
        expect(g > r * 1.35 + 20 && g > b * 1.35 + 20, `${id} green ${r},${g},${b}`).toBe(false);
        expect(r > 90 && r > g * 2.4 && r > b * 1.5, `${id} red ${r},${g},${b}`).toBe(false);
      }
    }
  });
});

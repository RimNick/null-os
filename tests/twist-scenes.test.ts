import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { RARITIES, MOODS, TWIST_INTRO, TWISTS } from '../src/core/match/twists';
import { lineUp, SCENES } from '../src/client/twist/scenes';

/** A canvas that draws nothing but refuses what a real one refuses: negative radii and numbers that are not numbers. */
function strictCanvas() {
  const radii: Record<string, number[]> = { arc: [2], ellipse: [2, 3], createRadialGradient: [2, 5] }, bad: string[] = [];
  const state: Record<string, unknown> = { globalAlpha: 1 };
  const ctx: CanvasRenderingContext2D = new Proxy(state, {
    get: (o, k: string) => k in o ? o[k] : (...args: unknown[]) => {
      if (args.some((a) => typeof a === 'number' && !Number.isFinite(a)) || radii[k]?.some((i) => (args[i] as number) < 0)) bad.push(`${k}(${args.join(', ')})`);
      return k === 'measureText' ? { width: 50 } : { addColorStop: (at: number) => { if (!(at >= 0 && at <= 1)) bad.push(`addColorStop(${at})`); } };
    },
    set: (o, k: string, v) => { if (typeof v === 'number' && !Number.isFinite(v)) bad.push(`${k} = ${v}`); o[k] = v; return true; },
  }) as unknown as CanvasRenderingContext2D;
  return { ctx, bad };
}

describe('scenario intros', () => {
  beforeAll(() => { vi.stubGlobal('document', { createElement: () => ({ width: 0, height: 0, getContext: () => strictCanvas().ctx }) }); });
  afterAll(() => { vi.unstubAllGlobals(); });
  // PC with 8, phone upright with 8, a duel, 5v5 and 12 players in trios.
  it.each([[1280, 720, 8], [390, 844, 8], [844, 390, 2], [1280, 720, 10], [960, 540, 12]])('draw every moment at %ix%i with %i players', (w, h, n) => {
    const face = { img: {}, grey: {}, px: Array.from({ length: 576 }, () => '#fff') } as never;
    const line = lineUp(w, h, Array.from({ length: n }, (_, i) => ({ face, name: `P${i}`, me: i === 0, team: i })));
    for (const x of TWISTS) {
      const { ctx, bad } = strictCanvas();
      for (let ms = 0; ms <= TWIST_INTRO.sceneMs[x.rarity]; ms += 25) SCENES[x.id]({ c: ctx, w, h, t: ms / 1000, x: w / 2, y: line.y, S: line.S, seats: line.seats, ground: line.ground, main: RARITIES[x.rarity].color, tone: MOODS[x.mood].glow });
      expect(bad.slice(0, 3), x.id).toEqual([]);
    }
  }, 60_000);
});

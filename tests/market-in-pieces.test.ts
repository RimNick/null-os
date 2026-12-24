import { describe, expect, it } from 'vitest';
import { LocalMatch, type MatchSetup } from '../src/core/match/match';
import { SimulatedMarketSession } from '../src/core/market/session';
import { buildUniverse } from '../src/core/market/assets';
import { matchConfigFor } from '../src/core/config';
import { BOSSES } from '../src/core/boss/bosses';

const setup = (over: Partial<MatchSetup> = {}): MatchSetup => ({ seed: 'pieces', format: 'solo', mode: 'bots', config: matchConfigFor('quick'), playerName: 'Me', partyNames: [], marketSource: { kind: 'synthetic' }, ...over }) as MatchSetup;
const pause = () => Promise.resolve();
const everything = (m: unknown) => JSON.stringify(m, (_k, v) => (v instanceof Map ? [...v] : v instanceof Set ? [...v] : v));

describe('a market made in pieces', () => {
  it('is the same market, now and for the rest of the session', async () => {
    const cfg = matchConfigFor('quick'), args = ['same', buildUniverse(), cfg.market, cfg.execution] as const;
    let pauses = 0;
    const a = new SimulatedMarketSession(...args), b = await SimulatedMarketSession.inPieces(async () => { pauses++; }, ...args, undefined, 0);
    expect(pauses).toBeGreaterThan(100);
    for (let i = 0; i < 200; i++) { a.advance(); b.advance(); }
    expect(everything(b)).toBe(everything(a));
  });
  it('gives the same match, also with a twist, a boss or a stake', async () => {
    const boss = BOSSES[0];
    for (const s of [setup(), setup({ mode: 'casual', seed: 'twisted' }), setup({ mode: 'winner', stake: 2500 }), setup({ mode: 'boss', boss })]) {
      const a = new LocalMatch(s), b = await LocalMatch.prepare(s, pause);
      expect(b.config).toEqual(a.config);
      expect(everything(b.market)).toBe(everything(a.market));
    }
  });
});

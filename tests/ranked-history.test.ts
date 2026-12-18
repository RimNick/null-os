import { describe, expect, it } from 'vitest';
import { rankedMarketFor } from '../server/hub';
import { loadConfig } from '../server/config';
import { DEFAULT_SETTINGS } from '../src/client/state/settings';
import { DEFAULT_ONLINE } from '../src/client/net/online';

describe('ranked plays real history by default (0.3.13)', () => {
  it('server: historical whenever packs exist, whatever the client asks', () => {
    expect(loadConfig({}).rankedMarket).toBe('historical');
    expect(rankedMarketFor('historical', 'synthetic', true)).toBe('historical');
    expect(rankedMarketFor('historical', 'historical', false)).toBe('synthetic');
    expect(loadConfig({ RANKED_MARKET: 'player' }).rankedMarket).toBe('player');
    expect(rankedMarketFor('player', 'synthetic', true)).toBe('synthetic');
    expect(rankedMarketFor('player', 'historical', true)).toBe('historical');
  });
  it('client defaults: local ranked and online prefs start on real history', () => {
    expect(DEFAULT_SETTINGS.marketSource).toBe('historical');
    expect(DEFAULT_ONLINE.market).toBe('historical');
  });
});

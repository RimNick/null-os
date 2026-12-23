import { describe, expect, it } from 'vitest';
import { checkOrderShape, Room } from '../server/room';
import { matchConfigFor } from '../src/core/config';
import { FORMATS, LocalMatch, type MatchMode, type MatchSetup } from '../src/core/match/match';
import { classifyTrade } from '../src/core/scoring/tiers';
import type { ServerMsg } from '../src/core/net/protocol';
import { RemoteMatch } from '../src/client/net/RemoteMatch';
import type { NetClient } from '../src/client/net/connection';
import { closeEverything, closeShare, flip, setTrail, trailOf } from '../src/client/match/actions';
import { cid } from './helpers';

const local = (mode: MatchMode, seed = 'margin') => {
  const setup: MatchSetup = { seed, format: 'solo', config: matchConfigFor('quick'), playerName: 'P', mode };
  const m = new LocalMatch(setup);
  m.skipPrep(); m.update(3000);
  return { m, setup };
};
const down = (quantity = 0.1, boost?: number) => ({ clientOrderId: cid(), symbol: 'BTC', side: 'sell' as const, short: true as const, type: 'market' as const, quantity, ...(boost ? { boost } : {}) });

describe('Shorts and boosts in a match (0.3.40)', () => {
  it('every seat has the same rules: on in Casual, off in Ranked and Boss Battles', () => {
    for (const [mode, on] of [['casual', true], ['custom', true], ['personal', true], ['ranked', false]] as const) {
      const { m } = local(mode);
      expect(m.competitors.every((c) => c.account.rules === m.rules)).toBe(true);
      expect(m.submitOrder(down(0.01)).ok).toBe(on);
    }
  });

  it('bots short and boost in Casual only, and every account stays consistent to the end', () => {
    const used = { casual: 0, ranked: 0 };
    for (const mode of ['casual', 'ranked'] as const) for (let i = 0; i < 3; i++) {
      const { m } = local(mode, `bots-${i}`);
      m.update(1e9);
      expect(m.phase).toBe('settled');
      for (const c of m.competitors) {
        expect(c.account.checkInvariants()).toEqual([]);
        expect(c.account.openPositions()).toEqual([]);
        used[mode] += c.account.trades.filter((t) => t.short || t.boost).length;
      }
    }
    expect(used.casual).toBeGreaterThan(5);
    expect(used.ranked).toBe(0);
  });

  it('crash recovery rebuilds a match with shorts, boosts and trailing stops exactly', () => {
    const { m, setup } = local('casual');
    m.submitOrder(down(0.2, 10));
    expect(setTrail(m, 'BTC', 0.02).ok).toBe(true);
    m.update(5000);
    m.submitOrder({ clientOrderId: cid(), symbol: 'ETH', side: 'buy', type: 'market', quantity: 1, boost: 5 });
    m.update(20_000);
    const again = LocalMatch.replay(setup, m.actions, m.liveElapsedMs);
    expect(again.player.account.exportState()).toEqual(m.player.account.exportState());
  });

  it('one-tap trades: half, flip both ways at the same boost, trailing stop, sell everything', () => {
    const { m } = local('casual');
    const a = m.player.account;
    m.submitOrder(down(0.1, 5));
    const q = a.position('BTC')!.quantity;
    closeShare(m, 'BTC', 0.5);
    expect(a.position('BTC')!.quantity).toBeCloseTo(q / 2, 10);
    setTrail(m, 'BTC', 0.05); setTrail(m, 'BTC', 0.02);
    expect(a.openOrders().length).toBe(1);
    expect(trailOf(m, 'BTC')!.trailPct).toBe(0.02);
    m.submitOrder(down(0.05, 5)); // adding to the trade keeps all of it guarded
    expect(trailOf(m, 'BTC')!.quantity).toBeCloseTo(a.position('BTC')!.quantity, 10);
    expect(flip(m, 'BTC').ok).toBe(true);
    expect(a.position('BTC')).toMatchObject({ boost: 5 });
    expect(a.position('BTC')!.short).toBeUndefined();
    expect(a.openOrders()).toEqual([]);
    expect(flip(m, 'BTC').ok).toBe(true);
    expect(a.position('BTC')).toMatchObject({ boost: 5, short: true });
    m.submitOrder({ clientOrderId: cid(), symbol: 'ETH', side: 'buy', type: 'market', quantity: 1 });
    expect(flip(m, 'ETH').ok).toBe(true);
    expect(a.position('ETH')!.short).toBe(true);
    expect(closeEverything(m).ok).toBe(true);
    expect(a.openPositions()).toEqual([]);
    expect(a.checkInvariants()).toEqual([]);
    expect(flip(local('ranked').m, 'BTC').ok).toBe(false);
  });

  it('a boost does not buy a better trade tier', () => {
    const { m } = local('casual');
    m.submitOrder({ clientOrderId: cid(), symbol: 'BTC', side: 'buy', type: 'market', quantity: 0.1, boost: 10 });
    m.update(4000); closeShare(m, 'BTC', 1);
    const t = m.player.account.trades[0];
    expect(classifyTrade({ ...t, netReturn: 0.05, maxAdverse: -0.01 })).toBe('emerald');
    expect(classifyTrade({ ...t, netReturn: 0.05, maxAdverse: -0.01, boost: undefined })).toBe('gold');
  });
});

describe('Shorts and boosts online (0.3.40)', () => {
  const online = (mode: 'casual' | 'ranked', old = false) => {
    const room = new Room({ id: 'mg', format: 'solo', preset: 'quick', seed: 'margin-online', loopMs: 50, mode, humans: [{ playerId: 'a', name: 'A', seasonBank: 0 }], onSettled: () => {} });
    const on = new Map<string, Array<(m: ServerMsg) => void>>();
    let remote: RemoteMatch | null = null;
    const refused: string[] = [];
    const net = {
      name: 'A', online: true, onStatus: () => () => {},
      on: (t: string, f: (m: ServerMsg) => void) => { on.set(t, [...(on.get(t) ?? []), f]); return () => {}; },
      send: (c: { t: string; req?: unknown; orderId?: string }) => { if (c.t === 'order') { const r = room.order('a', JSON.parse(JSON.stringify(c.req))); if (!r.ok) refused.push(r.error!); } else if (c.t === 'cancel') room.cancel('a', c.orderId); },
    } as unknown as NetClient;
    room.attach('a', (raw) => {
      const msg = JSON.parse(JSON.stringify(raw)) as ServerMsg;
      if (msg.t === 'matchStart' && !remote) { if (old) delete msg.rules; remote = new RemoteMatch(net, msg); } else for (const f of on.get(msg.t) ?? []) f(msg);
    });
    room.ready('a'); room.loop(3000);
    return { room, remote: remote! as RemoteMatch, refused };
  };

  it('the server runs them, and the player sees the server\'s account', () => {
    const { room, remote, refused } = online('casual');
    expect(FORMATS.solo.teams).toBe(remote.competitors.length);
    expect(remote.rules.short).toBe(true);
    expect(remote.submitOrder(down(0.2, 10)).ok).toBe(true);
    expect(setTrail(remote, 'BTC', 0.05).ok).toBe(true);
    room.loop(1000); room.loop(1000);
    const seat = room.match.competitors.find((c) => c.name === 'A')!.account;
    expect(seat.position('BTC')).toMatchObject({ short: true, boost: 10 });
    expect(remote.player.account.exportState()).toEqual(JSON.parse(JSON.stringify(seat.exportState())));
    expect(flip(remote, 'BTC').ok).toBe(true);
    expect(seat.position('BTC')!.short).toBeUndefined();
    expect(closeEverything(remote).ok).toBe(true);
    room.loop(500);
    expect(seat.openPositions()).toEqual([]);
    expect(seat.checkInvariants()).toEqual([]);
    expect(refused).toEqual([]);
  });

  it('are off in online Ranked, and with a server that does not know them', () => {
    const ranked = online('ranked');
    expect(ranked.remote.submitOrder(down(0.01)).ok).toBe(false);
    expect(ranked.refused).toHaveLength(1); // the server refuses it too
    const { remote } = online('casual', true);
    expect(remote.rules.short).toBe(false);
    expect(remote.trailing).toBe(false);
  });

  it('refuses malformed fields', () => {
    const ok = { ...down(1, 5) };
    expect(checkOrderShape(ok)).toBeNull();
    expect(checkOrderShape({ ...ok, short: 'yes' })).toBeTruthy();
    expect(checkOrderShape({ ...ok, boost: '10' })).toBeTruthy();
    expect(checkOrderShape({ ...ok, trailPct: Infinity })).toBeTruthy();
    const { room } = online('casual');
    expect(room.order('a', { ...ok, boost: 1000 }).ok).toBe(false);
    expect(room.order('a', { ...ok, boost: -5 }).ok).toBe(false);
  });
});

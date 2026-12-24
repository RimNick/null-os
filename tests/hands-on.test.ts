import { describe, expect, it } from 'vitest';
import { matchConfigFor } from '../src/core/config';
import { LocalMatch, type MatchMode } from '../src/core/match/match';
import { clearExit, exitOf, fitExits, fitPrice, resultAt, setExit } from '../src/client/match/exits';
import { closeShare } from '../src/client/match/actions';
import { chargeAmount, chargeAt } from '../src/client/match/useCharge';
import { cid } from './helpers';
import { Room } from '../server/room';
import { RemoteMatch } from '../src/client/net/RemoteMatch';
import type { NetClient } from '../src/client/net/connection';
import type { ServerMsg } from '../src/core/net/protocol';

const start = (mode: MatchMode = 'casual', seed = 'hands') => {
  const m = new LocalMatch({ seed, format: 'solo', config: matchConfigFor('quick'), playerName: 'P', mode });
  m.skipPrep(); m.update(3000);
  return m;
};
const buy = (m: LocalMatch, dollars: number) => m.submitOrder({ clientOrderId: cid(), symbol: 'BTC', side: 'buy', type: 'market', quantity: dollars / m.market.quote('BTC').ask });
const short = (m: LocalMatch, dollars: number, boost?: number) => m.submitOrder({ clientOrderId: cid(), symbol: 'BTC', side: 'sell', short: true, type: 'market', ...(boost ? { boost } : {}), quantity: m.player.account.estimateOpen('BTC', true, boost ?? 1, dollars).fillableQty });
const fee = (m: LocalMatch) => m.config.execution.takerFeeRate;

describe('Exits set on the chart', () => {
  it('sets, moves and removes ordinary orders for the whole trade, in ranked too', () => {
    const m = start('ranked'), a = m.player.account;
    expect(setExit(m, 'BTC', 'target', 1e6).ok).toBe(false); // nothing to close yet
    expect(buy(m, 2000).ok).toBe(true);
    const now = a.closePrice(a.position('BTC')!);
    expect(setExit(m, 'BTC', 'target', now * 1.02).ok).toBe(true);
    expect(setExit(m, 'BTC', 'stop', now * 0.98).ok).toBe(true);
    expect(exitOf(m, 'BTC', 'target')).toMatchObject({ type: 'take_profit', side: 'sell', quantity: a.position('BTC')!.quantity });
    expect(setExit(m, 'BTC', 'target', now * 1.03).ok).toBe(true);
    expect(a.openOrders().map((o) => o.type).sort()).toEqual(['stop_loss', 'take_profit']);
    expect(exitOf(m, 'BTC', 'target')!.triggerPrice).toBeCloseTo(now * 1.03);
    expect(clearExit(m, 'BTC', 'stop').ok).toBe(true);
    expect(exitOf(m, 'BTC', 'stop')).toBeNull();
    expect(clearExit(m, 'BTC', 'stop').ok).toBe(false);
  });

  it('refuses a price the market has already passed, and keeps the exit that was there', () => {
    const m = start(), a = m.player.account;
    buy(m, 2000);
    const now = a.closePrice(a.position('BTC')!);
    setExit(m, 'BTC', 'stop', now * 0.98);
    expect(setExit(m, 'BTC', 'stop', now * 1.01).ok).toBe(false);
    expect(setExit(m, 'BTC', 'target', now * 0.99).ok).toBe(false);
    expect(exitOf(m, 'BTC', 'stop')!.triggerPrice).toBeCloseTo(now * 0.98);
  });

  it('grows with the trade when you add to it, and goes when the trade is closed', () => {
    const m = start(), a = m.player.account;
    buy(m, 1000);
    const now = a.closePrice(a.position('BTC')!);
    setExit(m, 'BTC', 'target', now * 1.2);
    buy(m, 3000); fitExits(m, 'BTC');
    expect(exitOf(m, 'BTC', 'target')!.quantity).toBeCloseTo(a.position('BTC')!.quantity);
    expect(exitOf(m, 'BTC', 'target')!.triggerPrice).toBeCloseTo(now * 1.2);
    closeShare(m, 'BTC', 1);
    expect(a.openOrders()).toEqual([]);
    expect(a.checkInvariants()).toEqual([]);
  });

  it('leaves an exit from the trade panel at the size you gave it', () => {
    const m = start(), a = m.player.account;
    buy(m, 1000);
    const p = a.position('BTC')!, half = p.quantity / 2;
    m.submitOrder({ clientOrderId: cid(), symbol: 'BTC', side: 'sell', type: 'stop_loss', quantity: half, triggerPrice: a.closePrice(p) * 0.9 });
    buy(m, 1000); fitExits(m, 'BTC');
    expect(exitOf(m, 'BTC', 'stop')!.quantity).toBe(half);
  });

  it('is the other way round for a bet on a fall', () => {
    const m = start(), a = m.player.account;
    expect(short(m, 1000, 5).ok).toBe(true);
    const p = a.position('BTC')!, now = a.closePrice(p);
    expect(setExit(m, 'BTC', 'target', now * 1.01).ok).toBe(false);
    expect(setExit(m, 'BTC', 'target', now * 0.99).ok).toBe(true);
    expect(setExit(m, 'BTC', 'stop', now * 1.01).ok).toBe(true);
    expect(exitOf(m, 'BTC', 'target')!.side).toBe('buy');
  });

  it('keeps a dragged price on its own side of the market and clear of the wipe-out', () => {
    expect(fitPrice('target', 90, 100, false, null)).toBeGreaterThan(100);
    expect(fitPrice('stop', 110, 100, false, null)).toBeLessThan(100);
    expect(fitPrice('stop', 60, 100, false, 80)).toBeGreaterThan(80);
    expect(fitPrice('target', 110, 100, true, 120)).toBeLessThan(100);
    expect(fitPrice('stop', 150, 100, true, 120)).toBeLessThan(120);
    expect(fitPrice('target', 105, 100, false, null)).toBe(105);
  });

  it('shows about what the trade really pays when it closes there', () => {
    for (const open of [(m: LocalMatch) => buy(m, 2000), (m: LocalMatch) => short(m, 1000, 5)]) {
      const m = start(), a = m.player.account;
      expect(open(m).ok).toBe(true);
      const p = { ...a.position('BTC')! }, said = resultAt(p, a.closePrice(p), fee(m)).pnl;
      closeShare(m, 'BTC', 1);
      expect(Math.abs(a.trades[0].netPnl - said)).toBeLessThan(p.costBasis * 0.01);
      expect(resultAt(p, a.closePrice(p), 0).pnl).toBeCloseTo(a.pnlOf(p));
    }
  });
});

describe('Exits online', () => {
  it('the server holds the same exits, also after moving one and adding to the trade', () => {
    const room = new Room({ id: 'ho', format: 'solo', preset: 'quick', seed: 'hands-online', loopMs: 50, mode: 'ranked', humans: [{ playerId: 'a', name: 'A', seasonBank: 0 }], onSettled: () => {} });
    const on = new Map<string, Array<(m: ServerMsg) => void>>(), refused: string[] = [];
    let remote = null as RemoteMatch | null;
    const net = {
      name: 'A', online: true, onStatus: () => () => {},
      on: (t: string, f: (m: ServerMsg) => void) => { on.set(t, [...(on.get(t) ?? []), f]); return () => {}; },
      send: (c: { t: string; req?: unknown; orderId?: string }) => { if (c.t === 'order') { const r = room.order('a', JSON.parse(JSON.stringify(c.req))); if (!r.ok) refused.push(r.error!); } else if (c.t === 'cancel') room.cancel('a', c.orderId); },
    } as unknown as NetClient;
    room.attach('a', (raw) => { const msg = JSON.parse(JSON.stringify(raw)) as ServerMsg; if (msg.t === 'matchStart' && !remote) remote = new RemoteMatch(net, msg); else for (const f of on.get(msg.t) ?? []) f(msg); });
    room.ready('a'); room.loop(3000);
    const m = remote!, seat = room.match.competitors.find((c) => c.name === 'A')!.account;
    const get = (dollars: number) => m.submitOrder({ clientOrderId: cid(), symbol: 'BTC', side: 'buy', type: 'market', quantity: dollars / m.market.quote('BTC').ask });
    expect(get(1000).ok).toBe(true);
    const now = seat.closePrice(seat.position('BTC')!);
    expect(setExit(m, 'BTC', 'target', now * 1.4).ok).toBe(true);
    expect(setExit(m, 'BTC', 'stop', now * 0.6).ok).toBe(true);
    expect(setExit(m, 'BTC', 'target', now * 1.5).ok).toBe(true);
    get(2000); fitExits(m, 'BTC');
    room.loop(500);
    const held = seat.position('BTC')!.quantity;
    expect(seat.openOrders().map((o) => [o.type, +(o.triggerPrice! / now).toFixed(3), Math.abs(o.quantity / held - 1) < 1e-6]).sort()).toEqual([['stop_loss', 0.6, true], ['take_profit', 1.5, true]]);
    expect(m.player.account.exportState()).toEqual(JSON.parse(JSON.stringify(seat.exportState())));
    expect(refused).toEqual([]);
  });
});

describe('Holding the buy button', () => {
  it('leaves a tap alone, then climbs to exactly the most you can put in', () => {
    expect(chargeAt(0)).toBe(0);
    expect(chargeAt(200)).toBe(0);
    expect(chargeAt(1200)).toBeGreaterThan(0.4);
    expect(chargeAt(60_000)).toBe(1);
    let last = 0;
    for (let k = 0; k <= 1; k += 0.01) { const v = chargeAmount(1000, 9993.37, k); expect(v).toBeGreaterThanOrEqual(last); expect(v).toBeLessThanOrEqual(9993.37); last = v; }
    expect(chargeAmount(1000, 9993.37, 1)).toBe(9993.37);
    expect(chargeAmount(1000, 9993.37, 0)).toBe(1000);
  });
});

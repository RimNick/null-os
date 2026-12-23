import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { mkdtempSync, readdirSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PlayerStore } from '../server/store';
import { startServer } from '../server/index';
import { NetClient } from '../src/client/net/connection';
import { RemoteMatch } from '../src/client/net/RemoteMatch';
import type { ServerMsg } from '../src/core/net/protocol';
import { bankedProfit, LocalMatch, type MatchMode } from '../src/core/match/match';
import { pilotProfit } from '../src/core/match/pilot-share';
import { matchConfigFor } from '../src/core/config';
import { cosmetic } from '../src/core/cosmetics/catalog';
import { autopilotCut, MILESTONES, nextMilestone, SEASON_PRIZES, type SeasonBoard } from '../src/core/season/season';

const dir = () => mkdtempSync(join(tmpdir(), 'null-season-'));
const rec = { format: 'solo', preset: 'standard', placement: 1, of: 8, netReturn: 0.1 };
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
/** A player with `n` finished matches adding up to `net`. */
function player(s: PlayerStore, name: string, net: number, n = 10) {
  const { player: p } = s.create(name);
  for (let i = 0; i < n; i++) s.addProfit(p.id, net / n, rec);
  return p;
}

describe('milestones', () => {
  it('give only items the game knows, in rising order', () => {
    expect(MILESTONES.map((m) => m.at)).toEqual([...MILESTONES.map((m) => m.at)].sort((a, b) => a - b));
    for (const k of [...MILESTONES.flatMap((m) => m.items ?? []), ...Object.values(SEASON_PRIZES).flat().flatMap((t) => t.items)]) expect(cosmetic(k), k).toBeDefined();
  });

  it('are paid once, also after the bank falls and climbs again, and after an admin reset', () => {
    const s = new PlayerStore(dir(), 's0'), p = s.create('Ann').player;
    s.addProfit(p.id, 11_000, rec);
    expect(s.payMilestones(p.id)).toEqual([1_000, 2_500, 5_000, 10_000]);
    expect(p.cosmetics?.earned).toEqual(['title:b_black', 'banner:deposit']);
    expect(p.loot?.chests).toMatchObject({ common: 1, uncommon: 1, rare: 0 });
    s.addProfit(p.id, -10_900, rec);
    expect(s.payMilestones(p.id)).toEqual([]);
    s.addProfit(p.id, 10_900, rec);
    expect(s.payMilestones(p.id)).toEqual([]);
    s.resetBanks('test');
    s.addProfit(p.id, 11_000, rec);
    expect(s.payMilestones(p.id)).toEqual([]);
    expect(p.loot?.chests.common).toBe(1);
    expect(nextMilestone(p.season.reached!, p.season.bank)?.at).toBe(20_000);
    s.flush();
  });
});

describe('global leaderboard', () => {
  it('ranks by earnings, and says who is ahead and by how much', () => {
    const s = new PlayerStore(dir(), 's0');
    const a = player(s, 'Ann', 500), b = player(s, 'Bo', 900), c = player(s, 'Cy', -50);
    s.create('Never played');
    const board = s.board(a.id, null);
    expect(board.top.map((r) => r.name)).toEqual(['Bo', 'Ann', 'Cy']);
    expect(board.you).toMatchObject({ place: 2, ahead: { place: 1, name: 'Bo', gap: 400.01 } });
    expect(s.board(b.id, null).you).toMatchObject({ place: 1, ahead: null });
    // Winning exactly the gap passes them.
    s.addProfit(a.id, 400.01, rec);
    expect(s.standingOf(a.id).place).toBe(1);
    // Banned players drop out, and nothing private is ever sent.
    c.banned = { reason: 'x', at: '', until: null };
    const seen = s.board(null, null);
    expect(seen.players).toBe(2);
    expect(seen.you).toBeNull();
    expect(Object.keys(seen.top[0]).sort()).toEqual(['avatar', 'matches', 'name', 'net', 'place']);
    s.flush();
  });
});

describe('Autopilot profits go into the bank at half', () => {
  const start = (mode: MatchMode, seed: string) => { const m = new LocalMatch({ seed, format: 'solo', config: matchConfigFor('quick'), playerName: 'P', mode }); m.skipPrep(); return m; };

  it('never turns a winning match into a loss, and leaves losses alone', () => {
    expect(autopilotCut(1000, 1000)).toBe(500);
    expect(autopilotCut(1500, 1000)).toBe(500); // 500 of your own counts in full
    expect(autopilotCut(200, 1000)).toBe(100); // you lost 800 yourself: half of what is left
    expect(autopilotCut(-300, 500)).toBe(0);
    expect(autopilotCut(700, -300)).toBe(0);
  });

  it('knows its trades from yours, however they are closed', () => {
    const seen = { up: 0, down: 0 };
    for (let i = 0; i < 12; i++) {
      const m = start('casual', `pilot-${i}`);
      m.setAutopilot('speculative');
      m.update(1e9);
      const r = m.settle(), net = r.player.trades.reduce((a, t) => a + t.netPnl, 0);
      if (!r.player.trades.length) continue;
      // Every trade was the Autopilot's, so its profit is the whole result (bounties are the player's).
      expect(r.autopilotProfit ?? 0).toBeCloseTo(net, 1);
      const whole = r.player.metrics.finalEquity - r.player.metrics.startingCapital;
      if (whole > 0 && net > 0) { seen.up++; expect(bankedProfit(r)).toBeCloseTo(whole - Math.min(whole, net) / 2, 1); } else { seen.down++; expect(bankedProfit(r)).toBeCloseTo(whole, 1); }
      // The match itself is untouched.
      expect(r.player.metrics.finalEquity).toBeCloseTo(m.player.account.equity(), 6);
    }
    expect(seen.up).toBeGreaterThan(0);
    expect(seen.down).toBeGreaterThan(0);
  });

  it('gives you full credit for a trade you opened, also when the Autopilot was on', () => {
    const m = start('casual', 'mine');
    m.update(2000);
    expect(m.submitOrder({ clientOrderId: 'me-1', symbol: 'BTC', side: 'buy', type: 'market', quantity: 0.02 }).ok).toBe(true);
    m.setAutopilot('speculative');
    m.update(1e9);
    const r = m.settle(), a = m.player.account, mine = a.fills.find((f) => a.orders.find((o) => o.id === f.orderId)?.clientOrderId === 'me-1')!;
    const all = pilotProfit(m.player.id, a), others = a.trades.filter((t) => t.symbol !== 'BTC').reduce((x, t) => x + t.netPnl, 0);
    expect(mine).toBeDefined();
    if (!a.fills.some((f) => f.symbol === 'BTC' && f.side === 'buy' && f !== mine)) expect(all).toBeCloseTo(others, 1);
    expect(r.autopilotProfit ?? 0).toBe(all);
  });

  it('changes nothing without the Autopilot, or where there is no bank', () => {
    const own = start('casual', 'own'); own.submitOrder({ clientOrderId: 'x', symbol: 'ETH', side: 'buy', type: 'market', quantity: 1 }); own.update(1e9);
    expect(own.settle().autopilotCut).toBeUndefined();
    const custom = start('custom', 'pilot-1'); custom.setAutopilot('speculative'); custom.update(1e9);
    expect(custom.settle().autopilotCut).toBeUndefined();
  });
});

describe('season end', () => {
  it('pays the top places once, keeps final places, and starts everyone at $0', () => {
    const d = dir(), s = new PlayerStore(d, 's0');
    // The highest total comes from too few matches to win a prize.
    const quick = player(s, 'Quick', 99_999, 2);
    const ps = Array.from({ length: 12 }, (_, i) => player(s, `P${i + 1}`, 12_000 - i * 1000));
    const loser = player(s, 'Down', -5);
    s.flush();
    const t = new PlayerStore(d, 's1');
    const earned = (id: string) => t.get(id)!.cosmetics?.earned ?? [];
    expect(earned(quick.id)).toEqual([]);
    expect(earned(ps[0].id)).toEqual(['banner:s0_champion', 'title:s0_champion', 'banner:s0_podium', 'title:s0_podium', 'banner:s0_topten', 'title:s0_topten', 'title:s0_tophundred']);
    expect(earned(ps[1].id)).not.toContain('banner:s0_champion');
    expect(earned(ps[2].id)).toContain('banner:s0_podium');
    expect(earned(ps[3].id)).not.toContain('banner:s0_podium');
    expect(earned(ps[9].id)).toContain('banner:s0_topten');
    expect(earned(ps[10].id)).toEqual(['title:s0_tophundred']);
    expect(earned(loser.id)).toEqual([]);
    expect(t.get(ps[0].id)!.pastSeasons![0]).toMatchObject({ seasonId: 's0', place: 2, of: 14, net: 12_000 });
    expect(t.get(ps[0].id)!.inbox![0].text).toContain('number 2 of 14');
    expect(t.all().every((p) => p.season.id === 's1' && p.season.bank === 0 && !p.season.reached)).toBe(true);
    // Everything was written straight away, a copy of the old season is kept, and a restart changes nothing.
    const before = readFileSync(join(d, 'players.json'), 'utf8');
    expect(readdirSync(d).some((f) => f.startsWith('players-end-of-s0'))).toBe(true);
    const u = new PlayerStore(d, 's1');
    expect(u.get(ps[0].id)!.inbox).toHaveLength(1);
    expect(readFileSync(join(d, 'players.json'), 'utf8')).toBe(before);
  });
});

describe('on the server', () => {
  let srv: Awaited<ReturnType<typeof startServer>>;
  beforeAll(async () => { srv = await startServer({ PORT: '0', HOST: '127.0.0.1', DATA_DIR: dir(), QUEUE_WAIT_SECONDS: '0.3', ACCEPT_SECONDS: '3', TIME_SCALE: '30', ACCOUNTS: 'optional' }, () => {}); });
  afterAll(async () => { await srv?.close(); });
  const until = async (ok: () => boolean, what: string) => { const t0 = Date.now(); while (!ok()) { if (Date.now() - t0 > 25_000) throw new Error(`timed out: ${what}`); await wait(20); } };
  const getBoard = async (token = '') => (await (await fetch(`http://127.0.0.1:${srv.port}/api/season`, { headers: { authorization: `Bearer ${token}` } })).json()) as SeasonBoard;

  it('a finished online match puts the player on the board, without its bots, and says what changed', async () => {
    const net = new NetClient(`ws://127.0.0.1:${srv.port}/ws`, { name: 'Solo', rank: 'Silver' });
    let result: Extract<ServerMsg, { t: 'result' }> | null = null;
    let match: RemoteMatch | null = null;
    net.on('matchFound', (m) => { net.send({ t: 'accept', matchId: m.matchId }); });
    net.on('matchStart', (m) => { match ??= new RemoteMatch(net, m); match.skipPrep(); });
    net.on('result', (m) => { result = m; });
    // A client cannot claim a bank item for itself.
    net.on('welcome', () => { net.send({ t: 'avatar', earned: ['banner:s0_champion', 'title:b_centralbank'] }); });
    net.connect();
    await until(() => net.online, 'welcome');
    expect((await getBoard()).players).toBe(0);
    net.send({ t: 'queue', format: 'solo', preset: 'quick', mode: 'casual' });
    await until(() => !!result, 'result');
    expect(result!.season).toMatchObject({ place: 1, placeBefore: null, players: 1, ahead: null, reached: [], next: 1_000 });
    const board = await getBoard();
    expect(board.top.map((r) => r.name)).toEqual(['Solo']);
    expect(board.season).toMatchObject({ id: 's0', endsAt: '2027-03-01T00:00:00Z' });
    expect(srv.hub.store.all()[0].cosmetics?.earned ?? []).toEqual([]);
    net.disconnect();
  }, 40_000);
});

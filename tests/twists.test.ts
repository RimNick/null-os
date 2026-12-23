import { describe, expect, it } from 'vitest';
import { LocalMatch, type MatchSetup } from '../src/core/match/match';
import { historicalMatchConfigFor, matchConfigFor, FULL_RULES } from '../src/core/config';
import { drawTwist, introMsOf, MOODS, RARITIES, twistById, TWIST_INTRO, TWISTS, type TwistId, type TwistRarity } from '../src/core/match/twists';
import { Room } from '../server/room';
import type { ServerMsg } from '../src/core/net/protocol';
import { ROLL_STEPS, rollAt, rollOf } from '../src/client/twist/TwistIntro';
import { SCENES } from '../src/client/twist/scenes';
import { CUES } from '../src/client/twist/sounds';

const setup = (over: Partial<MatchSetup> = {}): MatchSetup => ({ seed: 'tw', format: 'solo', mode: 'casual', config: matchConfigFor('quick'), playerName: 'P', ...over });
const play = (m: LocalMatch) => { m.skipPrep(); m.update(1e9); return m; };
/** Price of a coin over the live session, as a multiple of its opening price. */
const path = (m: LocalMatch, sym: string) => { const p = m.market.recentPrices(sym, m.market.sessionTicks + 1); return p.map((x) => x / p[0]); };
const long = (id: TwistId, seed: string) => play(new LocalMatch(setup({ twist: id, seed, config: matchConfigFor('standard') })));

describe('Casual scenarios', () => {
  it('has unique scenarios in every rarity, each with a description, a mood and an intro', () => {
    expect(new Set(TWISTS.map((t) => t.id)).size).toBe(TWISTS.length);
    expect(new Set(TWISTS.map((t) => t.name)).size).toBe(TWISTS.length);
    expect(Object.values(RARITIES).reduce((s, r) => s + r.weight, 0)).toBe(100);
    for (const r of Object.keys(RARITIES)) expect(TWISTS.some((t) => t.rarity === r)).toBe(true);
    for (const t of TWISTS) { expect(t.rule.length).toBeGreaterThan(10); expect(t.tip.length).toBeGreaterThan(10); expect(MOODS[t.mood]).toBeTruthy(); expect(SCENES[t.id]).toBeTypeOf('function'); }
  });

  it('draws rarities at their stated shares, and every scenario comes up', () => {
    const N = 40_000, n: Record<string, number> = {}, seen = new Set<string>();
    for (let i = 0; i < N; i++) { const t = drawTwist(`s${i}`); n[t.rarity] = (n[t.rarity] ?? 0) + 1; seen.add(t.id); }
    for (const [k, r] of Object.entries(RARITIES)) expect(Math.abs((n[k as TwistRarity] / N) * 100 - r.weight)).toBeLessThan(k === 'legendary' || k === 'mythic' ? 0.25 : 1);
    expect(seen.size).toBe(TWISTS.length);
  });

  it('is only for Casual on the practice market', () => {
    for (const mode of ['ranked', 'personal', 'custom', 'boss', undefined] as const) {
      const m = new LocalMatch(setup({ mode, twist: 'happy_hour' }));
      expect(m.twist).toBeNull(); expect(m.introRemainingMs).toBe(0); expect(m.config).toBe(m.setup.config);
    }
    const practice = new LocalMatch(setup({ twist: null }));
    expect(practice.twist).toBeNull();
    const onHistory = new LocalMatch(setup({ marketFactory: () => practice.market }));
    expect(onHistory.twist).toBeNull();
    expect(historicalMatchConfigFor('standard').market.stories).toBeUndefined();
  });

  it('the opening comes before preparation and never costs preparation time', () => {
    const m = new LocalMatch(setup()), len = introMsOf(m.twist), prep = m.config.prepSeconds * 1000;
    expect(m.prepRemainingMs).toBe(prep + len);
    m.update(len - 100);
    expect(m.introRemainingMs).toBe(100);
    m.update(100);
    expect(m.introRemainingMs).toBe(0); expect(m.prepRemainingMs).toBe(prep); expect(m.phase).toBe('prep');
    const skipped = new LocalMatch(setup()); skipped.skipIntro();
    expect(skipped.prepRemainingMs).toBe(prep);
  });

  it('is rebuilt exactly after a crash, and leaves the shared setup untouched', () => {
    const s = setup({ seed: 'replay-me' }), before = JSON.stringify(s.config);
    const live = new LocalMatch(s); live.skipPrep(); live.update(30_000);
    expect(live.submitOrder({ clientOrderId: 'a', symbol: 'ETH', side: 'buy', type: 'market', quantity: 1 }).ok).toBe(true);
    live.update(30_000);
    const again = LocalMatch.replay(s, live.actions, live.liveElapsedMs);
    expect(again.twist).toBe(live.twist);
    expect(again.player.account.equity()).toBe(live.player.account.equity());
    expect(JSON.stringify(s.config)).toBe(before);
    live.update(1e9);
    expect(live.settle().twist).toBe(live.twist!.id);
  });

  it('every scenario plays a whole match with sound accounts', () => {
    for (const t of TWISTS) {
      const m = play(new LocalMatch(setup({ twist: t.id, seed: `full-${t.id}` })));
      expect(m.phase, t.id).toBe('settled');
      for (const c of m.competitors) { expect(c.account.checkInvariants(), t.id).toEqual([]); expect(Number.isFinite(c.account.equity())).toBe(true); }
    }
  }, 60_000);

  it('Happy Hour has no fees and Boost Party offers 20x', () => {
    const hh = play(new LocalMatch(setup({ twist: 'happy_hour' })));
    expect(hh.competitors.some((c) => c.account.fills.length > 0)).toBe(true);
    expect(hh.competitors.every((c) => c.account.feesPaid === 0)).toBe(true);
    const bp = new LocalMatch(setup({ twist: 'boost_party' })); bp.skipPrep(); bp.update(1000);
    expect(bp.rules.boosts).toContain(20); expect(FULL_RULES.boosts).not.toContain(20);
    const px = bp.market.quote('BTC').ask, req = { symbol: 'BTC', side: 'buy' as const, type: 'market' as const, quantity: 4000 * 20 / px, boost: 20 };
    expect(bp.submitOrder({ ...req, clientOrderId: 'b1' }).ok).toBe(true);
    bp.update(1e9);
    expect(bp.player.account.checkInvariants()).toEqual([]);
    expect(bp.player.account.equity()).toBeGreaterThan(0);
    const usual = new LocalMatch(setup({ twist: 'happy_hour' })); usual.skipPrep(); usual.update(1000);
    expect(usual.submitOrder({ ...req, clientOrderId: 'b2' }).ok).toBe(false);
  });

  it('the market does what the scenario says', () => {
    let sunk = 0, risen = 0;
    for (const seed of ['m1', 'm2', 'm3']) {
      const top = (m: LocalMatch) => Math.max(...m.market.assets.map((a) => Math.max(...path(m, a.symbol))));
      expect(top(long('supernova', seed))).toBeGreaterThan(3.5);
      const moon = path(long('moonshot', seed), 'BTC');
      expect(Math.max(...moon)).toBeGreaterThan(1.4); expect(moon[moon.length - 1]).toBeLessThan(Math.max(...moon) * 0.75);
      const swan = path(long('black_swan', seed), 'BTC');
      expect(Math.min(...swan)).toBeLessThan(0.78);
      const sky = path(long('falling_sky', seed), 'BTC'), bull = path(long('bull_run', seed), 'BTC');
      sunk += sky[sky.length - 1] / 3; risen += bull[bull.length - 1] / 3;
    }
    const peak = ['m1', 'm2', 'm3', 'm4', 'm5', 'm6'].map((seed) => { const m = long('one_in_a_million', seed); return m.market.assets.map((x) => path(m, x.symbol)).map((p) => ({ top: Math.max(...p), end: p[p.length - 1] })).sort((x, y) => y.top - x.top)[0]; });
    for (const p of peak) { expect(p.top).toBeGreaterThan(9); expect(p.top).toBeLessThan(26); }
    expect(peak.some((p) => p.end < p.top * 0.3) && peak.some((p) => p.end > p.top * 0.5)).toBe(true); // some crash, some hold
    expect(sunk).toBeLessThan(0.85); expect(risen).toBeGreaterThan(1.1);
  }, 60_000);
});

describe('the scenarios added in 0.3.41', () => {
  const lows = (m: LocalMatch) => m.market.assets.map((a) => { const p = path(m, a.symbol), low = Math.min(...p); return { low, end: p[p.length - 1], top: Math.max(...p) }; });
  it('Zombie Coin buries three coins and brings one back', () => {
    for (const seed of ['z1', 'z2']) { const dead = lows(long('zombie_coin', seed)).filter((p) => p.low < 0.4); expect(dead.length).toBeGreaterThanOrEqual(3); expect(dead.filter((p) => p.end > p.low * 2).length).toBeGreaterThanOrEqual(1); }
  }, 60_000);
  it('Rug Pull leaves several coins at almost nothing', () => { for (const seed of ['z1', 'z2']) expect(lows(long('rug_pull', seed)).filter((p) => p.low < 0.4).length).toBeGreaterThanOrEqual(3); }, 60_000);
  it('Last Minute Madness saves the movement for the end', () => {
    for (const seed of ['z1', 'z2']) {
      const m = long('last_minute', seed), p = path(m, 'BTC'), cut = Math.floor(p.length * (1 - Math.min(1 / 3, 60 / m.config.matchSeconds))) - 1;
      const travel = (x: number[]) => x.slice(1).reduce((q, v, i) => q + Math.abs(v / x[i] - 1), 0) / x.length;
      expect(travel(p.slice(cut))).toBeGreaterThan(travel(p.slice(0, cut)) * 2);
    }
  }, 60_000);
  it('every intro has a scene, and its sounds are in order and inside it', () => {
    for (const t of TWISTS) { expect(typeof SCENES[t.id]).toBe('function'); const at = CUES[t.id].map(([s]) => s); expect(at).toEqual([...at].sort((a, b) => a - b)); expect(Math.max(...at) * 1000).toBeLessThan(TWIST_INTRO.sceneMs[t.rarity]); }
  });
});

describe('Casual scenarios online', () => {
  const room = (mode: 'casual' | 'ranked', seed = 'net-tw') => {
    const humans = ['a', 'b'].map((id) => ({ playerId: id, name: id.toUpperCase(), seasonBank: 0 }));
    const r = new Room({ id: 'pub-1', format: 'solo', preset: 'quick', humans, seed, mode, loopMs: 50, onSettled: () => undefined });
    const starts = humans.map((h) => { let s: ServerMsg | undefined; r.attach(h.playerId, (m) => { if (m.t === 'matchStart') s = m; }); return s as Extract<ServerMsg, { t: 'matchStart' }>; });
    return { r, starts };
  };
  it('sends everyone the same scenario and timing, but never the plan or the seed', () => {
    const { r, starts } = room('casual');
    expect(starts[0].twist).toBe(r.match.twist!.id); expect(starts[1].twist).toBe(starts[0].twist);
    expect(starts[0].prepRemainingMs).toBe(r.match.config.prepSeconds * 1000 + introMsOf(r.match.twist));
    for (const s of starts) { const raw = JSON.stringify({ ...s, frame: '', bars: '' }); expect(raw).not.toContain('net-tw'); expect(raw).not.toContain('"stories"'); expect(raw).not.toContain('beats'); }
  });
  it('Ranked has none', () => { const { starts } = room('ranked'); expect(starts[0].twist).toBeUndefined(); });
});

describe('the roll', () => {
  it('ends on the result, locks its rarity in first, and is the same for everyone', () => {
    for (const t of TWISTS) {
      const roll = rollOf(t, 'x');
      expect(roll[ROLL_STEPS]).toBe(t); expect(roll).toEqual(rollOf(t, 'x'));
      for (const x of roll.slice(ROLL_STEPS - 4, ROLL_STEPS)) t.rarity === 'mythic' ? expect(['epic', 'legendary']).toContain(x.rarity) : expect(x.rarity).toBe(t.rarity);
      for (let i = 1; i < roll.length; i++) expect(roll[i]).not.toBe(roll[i - 1]);
    }
    expect(rollAt(-0.1)).toBe(0); // the first frame's clock can be a hair early
    expect(rollAt(0)).toBe(0); expect(rollAt(1)).toBe(ROLL_STEPS);
  });
  it('an unknown scenario from a newer server is simply not shown', () => { expect(twistById('from_the_future')).toBeUndefined(); });
});

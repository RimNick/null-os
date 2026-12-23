import type { Rng } from '../rng';
import type { MarketSession } from '../market/marketSession';
import type { PaperAccount } from '../trading/account';
import { applySkill, buyWithProtection, fp, mins, ret, say, STRATEGIES, type BotStrategy, type Persona, type Standing, type ThoughtKind } from './bots';
import { botCoins, coinsToBuy, describeStrategy, trailWatcher, type EntryRule, type StrategySpec } from '../workshop/strategy';
import { edgeStrategy, sanitizeMemory, type EdgeConfig, type EdgeStrategy, type ModelMemory } from './edge';

/**
 * AUTOPILOT (0.3.16): the player can hand their own account to one of NULL's trading models.
 * Casual modes only (Personal Trading and custom lobbies). Ranked never allows it, because
 * competitive tools must be equal for everyone (AGENTS.md rule 6); LocalMatch enforces that.
 *
 * Each model is a risk style built from the same strategies the simulated opponents use. It trades
 * through the player's normal PaperAccount with the same fees, spreads and slippage, and it sees only
 * revealed market data. It explains every decision in plain words ("thoughts") while it runs.
 */
export type AutopilotModelKey = 'conservative' | 'balanced' | 'aggressive' | 'speculative';

export type AutopilotModel = {
  /** A premade model's key, or `custom:<id>` for a player's own Workshop strategy. */
  key: string;
  label: string;
  /** One-line description shown in the picker. */
  blurb: string;
  /** Strategies it runs, in order, every tick: the opponents' strategies from bots.ts, or one of its own. */
  strategies: Array<keyof typeof STRATEGIES | BotStrategy>;
  /** Discipline layer (cut losers, bank gains); see BOT_SKILL. 1 = strictest. */
  skill: number;
  /** Bet size multiplier and signal sensitivity (lower k = enters sooner). */
  size: number;
  k: number;
  /** 0.3.18: false for Workshop strategies, which run exactly the player's own rules with no extra risk layer. */
  discipline?: boolean;
  /** 0.3.20: builds fresh strategies (with their own memory) each time the model is switched on; used instead of `strategies`. */
  make?: () => BotStrategy[];
  /** 0.3.20: premade models only. The memory the model started this run with (what it had learned before). */
  memory?: ModelMemory;
};

/**
 * 0.3.18: what the player asks the Autopilot to run: a premade model, or one of their own Workshop strategies
 * (sent in full, so it works the same offline and on the online server). Serializable: stored in the action log.
 */
export type AutopilotChoice = AutopilotModelKey | StrategySpec | PremadeChoice;
/** 0.3.20: a premade model with what it has learned for this player in earlier matches (the client keeps the memory). */
export type PremadeChoice = { model: AutopilotModelKey; memory?: ModelMemory };
export const isPremadeChoice = (c: unknown): c is PremadeChoice => !!c && typeof c === 'object' && typeof (c as PremadeChoice).model === 'string';
/** Checks a premade choice received from a client. Null when the model is unknown; a bad memory is dropped, not fatal. */
export function sanitizePremade(raw: unknown): PremadeChoice | null {
  if (!isPremadeChoice(raw) || !(raw.model in AUTOPILOT_MODELS)) return null;
  const memory = sanitizeMemory(raw.memory);
  return memory ? { model: raw.model, memory } : { model: raw.model };
}

/**
 * Speculative model's own strategy. The opponents' "Speculative microcaps" bot churns tiny coins and pays
 * their wide spreads on every round trip; as a player tool it lost about 20% a match in testing, so this one
 * waits for a stronger move that is still going, trades less, and always sets a stop. Still the riskiest model.
 */
export const HYPE_STRATEGY: BotStrategy = {
  key: 'hype', label: 'Hype rider',
  act(ctx) {
    if (ctx.tick % 12 !== 0) return;
    const { market: m, account: a } = ctx;
    if (a.openPositions().length >= HYPE.maxPositions) { say(ctx, `Speculative: holding ${HYPE.maxPositions} small-coin bets already. Watching them.`); return; }
    const cands = m.assets.filter((x) => x.tier >= HYPE.minTier && !x.assetClass && !a.position(x.symbol))
      .map((x) => ({ s: x.symbol, r: ret(m, x.symbol, HYPE.lookback), now: ret(m, x.symbol, 6), spread: m.quote(x.symbol).halfSpreadBps }))
      .filter((c) => c.spread <= HYPE.maxHalfSpreadBps).sort((x, y) => y.r - x.r);
    const pick = cands.find((c) => c.r > HYPE.minMove * ctx.persona.k && c.now > 0);
    if (pick) {
      say(ctx, `Speculative: small coin ${pick.s} is ${fp(pick.r)} in ${mins(m, HYPE.lookback)} min and still climbing. High risk: going for a ${fp(HYPE.target, 0)} pop with a ${fp(-HYPE.stop, 0)} stop.`, 'idea');
      buyWithProtection(ctx, pick.s, HYPE.size, HYPE.stop, HYPE.target);
    } else if (cands[0]) say(ctx, `Speculative: hottest small coin is ${cands[0].s} at ${fp(cands[0].r)} over ${mins(m, HYPE.lookback)} min. I want ${fp(HYPE.minMove * ctx.persona.k, 1)} and still rising. Waiting.`);
  },
};
/** Balancing proposals (AGENTS.md rule 9). */
export const HYPE = { minTier: 3, lookback: 24, minMove: 0.025, maxHalfSpreadBps: 40, size: 0.2, stop: 0.04, target: 0.08, maxPositions: 2 };

/**
 * 0.3.20: the premade models run the impulse engine (edge.ts) instead of the opponents' strategies, which lost
 * money on average as player tools. Balancing proposals (AGENTS.md rule 9).
 */
export const EDGE_MODELS: Record<AutopilotModelKey, EdgeConfig> = {
  conservative: { label: 'Conservative', maxTier: 1, maxHalfSpreadBps: 6, zUp: 3.5, zDown: 2.5, picks: 4, size: 0.3, maxPositions: 4, trailSigmas: 0.6, trailMin: 0.008, trailMax: 0.025, hardStop: 0.05, holdMinutes: 4, coolMinutes: 5, sector: false, rebound: true, squeeze: true, squeezeMinTier: 3, squeezeMaxTier: 5, squeezeSize: 0.12, squeezeMaxSpreadBps: 90, squeezeTrail: 0.18, squeezeHoldMinutes: 8, squeezeHot: 9, fall: { windowTicks: 6, minZ: 4, minVolume: 4, minDrop: 0.06, minTier: 1, maxTier: 5, maxSpreadBps: 60, size: 0.15, trail: 0.06, holdMinutes: 3, market: true }, tide: { lookMinutes: 3, minZ: 1.5, maxHeld: 1, holdMinutes: 10, size: 0.15, picks: 2 }, real: { squeeze: false, fall: undefined, tide: undefined, windows: [6, 12], zUp: 3, zDown: 3.5, pick: 'laggards', picks: 1, maxPositions: 2, size: 0.15 }, live: { windows: [60, 180], zUp: 5, zDown: 8, pick: 'laggards', holdMinutes: 240, gapMinutes: 30, trailSigmas: 1.5, trailMin: 0.01, trailMax: 0.05, coolMinutes: 30, sector: false, rebound: false, squeeze: false, size: 0.15, picks: 1, maxPositions: 2 } },
  balanced: { label: 'Balanced', maxTier: 2, maxHalfSpreadBps: 8, zUp: 4, zDown: 3.5, picks: 3, size: 0.4, maxPositions: 5, trailSigmas: 1, trailMin: 0.01, trailMax: 0.03, hardStop: 0.06, holdMinutes: 4, coolMinutes: 5, sector: true, rebound: false, squeeze: true, squeezeMinTier: 3, squeezeMaxTier: 5, squeezeSize: 0.2, squeezeMaxSpreadBps: 90, squeezeBoost: 2, squeezeTrail: 0.22, squeezeHoldMinutes: 8, squeezeHot: 9, fall: { windowTicks: 6, minZ: 4, minVolume: 4, minDrop: 0.06, minTier: 1, maxTier: 5, maxSpreadBps: 60, size: 0.2, boost: 2, trail: 0.06, holdMinutes: 3, market: true, slide: { lookMinutes: 5, minZ: 2, maxHeld: 2, picks: 2, size: 0.15, trail: 0.03, holdMinutes: 10 } }, tide: { lookMinutes: 3, minZ: 1.5, maxHeld: 1, holdMinutes: 10, size: 0.25, picks: 2 }, real: { squeeze: false, fall: undefined, squeezeBoost: undefined, tide: undefined, zUp: 3.5, pick: 'laggards', size: 0.15, holdMinutes: 8 }, live: { windows: [60, 180], zUp: 5, zDown: 8, pick: 'laggards', holdMinutes: 240, gapMinutes: 30, trailSigmas: 1.5, trailMin: 0.01, trailMax: 0.05, coolMinutes: 30, sector: false, rebound: false, squeeze: false, size: 0.25, picks: 2, maxPositions: 3 } },
  aggressive: { label: 'Aggressive', maxTier: 2, squeezeMinTier: 3, maxHalfSpreadBps: 14, zUp: 4, zDown: 3.5, picks: 3, size: 0.4, maxPositions: 5, trailSigmas: 0.6, trailMin: 0.012, trailMax: 0.04, hardStop: 0.08, holdMinutes: 6, coolMinutes: 5, sector: false, rebound: true, squeeze: true, squeezeMaxTier: 5, squeezeSize: 0.3, squeezeMaxSpreadBps: 90, squeezeBoost: 2, squeezeTrail: 0.22, squeezeHoldMinutes: 8, squeezeHot: 9, fall: { windowTicks: 6, minZ: 4, minVolume: 4, minDrop: 0.06, minTier: 1, maxTier: 5, maxSpreadBps: 60, size: 0.25, boost: 2, trail: 0.06, holdMinutes: 3, market: true }, tide: { lookMinutes: 3, minZ: 1.5, maxHeld: 1, holdMinutes: 10, size: 0.3, picks: 2 }, real: { squeezeBoost: undefined, fall: undefined, tide: undefined, windows: [6, 12], zUp: 3, zDown: 2.5, pick: 'laggards', picks: 4, size: 0.15, holdMinutes: 15, squeeze: false }, live: { windows: [60, 180], zUp: 5, zDown: 8, pick: 'laggards', holdMinutes: 240, gapMinutes: 30, trailSigmas: 1.5, trailMin: 0.01, trailMax: 0.05, coolMinutes: 30, sector: false, rebound: false, squeeze: false, size: 0.35, picks: 2, maxPositions: 3 } },
  speculative: { label: 'Speculative', maxTier: 3, squeezeMinTier: 3, maxHalfSpreadBps: 35, zUp: 3.5, zDown: 3, picks: 6, size: 0.15, maxPositions: 10, trailSigmas: 0.8, trailMin: 0.02, trailMax: 0.06, hardStop: 0.1, holdMinutes: 8, coolMinutes: 5, sector: true, rebound: true, squeeze: true, squeezeMaxTier: 5, squeezeSize: 0.2, squeezeMaxSpreadBps: 90, squeezeBoost: 2, squeezeTrail: 0.22, squeezeHoldMinutes: 8, squeezeHot: 9, fall: { windowTicks: 6, minZ: 4, minVolume: 4, minDrop: 0.06, minTier: 1, maxTier: 5, maxSpreadBps: 60, size: 0.2, boost: 2, trail: 0.06, holdMinutes: 3, market: true, slide: { lookMinutes: 5, minZ: 2, maxHeld: 2, picks: 2, size: 0.15, trail: 0.03, holdMinutes: 10 } }, real: { squeezeSize: undefined, squeezeBoost: undefined, squeezeMaxTier: undefined, squeezeMaxSpreadBps: undefined, squeezeTrail: undefined, squeezeHoldMinutes: undefined, squeezeHot: undefined, fall: undefined, windows: [6, 12], zDown: 2.5, holdMinutes: 60, maxTier: 4 }, live: { windows: [60, 180], zUp: 5, zDown: 8, pick: 'laggards', holdMinutes: 240, gapMinutes: 30, trailSigmas: 1.5, trailMin: 0.01, trailMax: 0.05, coolMinutes: 30, sector: false, rebound: false, squeeze: false, size: 0.2, picks: 3, maxPositions: 5 } },
};

/**
 * 0.3.20: the extended "What it has learned" description for each premade model (Autopilot panel). What testing
 * taught each model before it ever played with you. Figures are from simulated practice matches (40 Standard and
 * 40 Blitz per model, on sessions the tuning never used) and are labelled as such in the text (AGENTS.md rule 4).
 */
export const AUTOPILOT_LEARNED: Record<AutopilotModelKey, string[]> = {
  conservative: [
    'Learned in testing: most small price wiggles are noise, and paying fees and spreads to trade them loses money. It now sits in cash until the whole market surges far beyond its normal move (3.5 times normal in under 30 seconds), because those surges tended to keep going for a few more minutes.',
    'It only buys the very biggest, cheapest-to-trade coins, spreads each surge across up to 4 of the ones reacting hardest, and sells each one the moment it gives back a small slice of its best price, or after 4 minutes at most. Short holds won more often than long ones.',
    'Its crash shield is the most sensitive of the four: a sharp market-wide drop sends it to cash for 5 minutes. After a deep, fast drop that has clearly turned back up, it buys the rebound.',
    'In simulated practice matches it never saw during tuning, it averaged about +6.7% in a Standard match and +11.2% in Blitz on the 0.3.39 market, with the smallest dips of any model (1% to 2% on average). The old Conservative model averaged −0.2%.',
    'On real market history (0.3.21) it uses separate settings: 30 to 60 second surges of 3 times normal, one small bet at a time, on the coin lagging the surge. In testing on 21 real Binance sessions it traded about 5 times a session and lost about 0.2% a session on average, mostly fees, while holding Bitcoin over the same sessions lost about 0.4%.',
    'In the Developer tab on live Binance prices (0.3.24) it uses slower live settings: only market moves of 5 times normal over 5 to 15 minutes, one small bet on the coin lagging behind, held up to 4 hours, at least 30 minutes between buys. On 7 real days it never saw in tuning it made 7 trades and lost about 0.6% for the week (its match settings made 297 trades and lost 8.4%).',
    'On the practice market (0.3.26) it no longer waits in cash for a sharp surge: when the whole market climbs steadily for 3 minutes it joins with a smaller bet on the 2 coins climbing hardest. In testing this made its first trade come 2 to 3 times sooner with about the same profit. It does not do this on real market history, where joining slow climbs lost money.',
    '0.3.40 (combined update): on the practice market it now also rides exploding smaller coins, using only the chart: a steady climb, higher at every step, on building volume. Small bets, never boosted. In 40 practice matches it never saw in tuning it bought 30 of 35 explosions and averaged about +10.7% in a Standard match (was +7.4%) and +15.0% in Blitz (was +10.2%). It does not do this on real market history.',
    "0.3.47 (scenario update): It now also rides the very smallest coins (Meme Mania's rockets), holds a ride through the dip part-way up (it used to sell at the first small dip and keep about 15% of a rocket, now about a third), gives a rocket that is still making new highs more time, sells a quick pop once it stalls, and skips pops whose volume has already levelled off, the usual sign of a fake-out. Where the match allows it, it bets on falls: a coin collapsing on heavy volume, a market sliding steadily, or the whole market crashing. It keeps some cash free for the next rocket. All of this uses only what a player can see on the chart. None of it happens on real market history or in Ranked. Its bets on a fall are small and never boosted. In 168 Casual matches it never saw in tuning (6 of each of the 27 scenarios, and plain matches) it averaged +42% a match (was +18%) and won 132 (was 96). Meme Mania: +151% (was +4%), with 39 of 42 rockets bought.",
  ],
  balanced: [
    'Learned in testing: the moves worth trading are the rare moments when the whole market, or one whole sector, jumps far beyond its normal noise. It waits for a market surge of 4 times normal, then buys the 3 large coins reacting hardest, holding up to 5 at once.',
    'It also watches each sector (Layer 1, DeFi, Meme and the rest). When one sector moves together while the rest of the market does not, money is usually flowing into it, so it buys that sector\'s leaders.',
    'Every trade has a trailing stop sized to how much that coin normally moves, and a 4-minute limit. Testing showed surges fade fast, so it takes the move and leaves. It skipped crash rebounds: in its tuning they did not pay for this style.',
    'In simulated practice matches it never saw during tuning, it averaged about +7.6% in a Standard match and +10.7% in Blitz on the 0.3.39 market. The old Balanced model averaged −0.6% and made about 31 trades a match, many of them on noise.',
    'On real market history (0.3.21) it uses separate settings: it buys the large coins lagging behind a surge (on real prices they tended to catch up, while the leaders tended to give back) with small bets. In testing on 21 real Binance sessions it traded about 8 times a session and lost about 0.3% a session on average, mostly fees.',
    'In the Developer tab on live Binance prices (0.3.24) it uses slower live settings: only market moves of 5 times normal over 5 to 15 minutes, 2 bets on the coins lagging behind, held up to 4 hours, at least 30 minutes between buys. On 7 real days it never saw in tuning it made 15 trades and lost about 0.9% for the week (its match settings made 630 trades and lost 17%).',
    'On the practice market (0.3.26) it no longer waits in cash for a sharp surge: when the whole market climbs steadily for 3 minutes it joins with a smaller bet on the 2 coins climbing hardest. In testing this made its first trade come 2 to 3 times sooner with about the same profit. It does not do this on real market history, where joining slow climbs lost money.',
    '0.3.40 (combined update): on the practice market it now also rides exploding smaller coins, using only the chart (a steady climb on building volume), boosted 2x where the match allows boosts. In Casual matches with scenarios it never saw in tuning it averaged about +22% a Standard match (was +11%) and won 17 of 30 (was 11). Boosting makes its results swing more, so it finishes first more often but sometimes lower too. It does not do this on real market history.',
    "0.3.47 (scenario update): It now also rides the very smallest coins (Meme Mania's rockets), holds a ride through the dip part-way up (it used to sell at the first small dip and keep about 15% of a rocket, now about a third), gives a rocket that is still making new highs more time, sells a quick pop once it stalls, and skips pops whose volume has already levelled off, the usual sign of a fake-out. Where the match allows it, it bets on falls: a coin collapsing on heavy volume, a market sliding steadily, or the whole market crashing. It keeps some cash free for the next rocket. All of this uses only what a player can see on the chart. None of it happens on real market history or in Ranked. Its rides and bets on a fall are boosted 2x where boosts are on. In 168 Casual matches it never saw in tuning it averaged +99% a match (was +30%) and won 147 (was 109). Meme Mania: +460% (was +4%), with 41 of 42 rockets bought. Fake News: +51% (was −5%).",
  ],
  aggressive: [
    'Learned in testing: it does best with big bets on the clearest moves, not with many small bets. It needs a market surge of 4 times normal, then puts large bets on the 3 coins reacting hardest (up to 5 at once).',
    'It buys crash rebounds: after a deep, fast market drop that turns back up, the coins that fell hardest often bounce hardest. It also rides squeezes, when one coin climbs step after step for minutes on heavy volume, and it ignores one-off spikes, which usually give the gain straight back.',
    'Its trailing stops are tight (testing showed holding through a pullback rarely paid), with a 6-minute limit per trade. Bigger bets mean bigger swings than Balanced.',
    'In simulated practice matches it never saw during tuning, it averaged about +8.8% in a Standard match and +11.7% in Blitz on the 0.3.39 market. The old Aggressive model averaged −4.1% and once fell 24% in a match.',
    'On real market history (0.3.21) it uses separate settings: 30 to 60 second surges of 3 times normal, spread over the 4 coins lagging furthest behind, held up to 15 minutes. In testing on 21 real Binance sessions it traded about 11 times a session and lost about 0.4% a session on average (0.3.20 lost about 0.9%).',
    'In the Developer tab on live Binance prices (0.3.24) it uses slower live settings with the largest bets: only market moves of 5 times normal over 5 to 15 minutes, 2 bets on the coins lagging behind, held up to 4 hours. On 7 real days it never saw in tuning it made 15 trades and lost about 1.3% for the week (its match settings lost 17%).',
    'On the practice market (0.3.26) it no longer waits in cash for a sharp surge: when the whole market climbs steadily for 3 minutes it joins with a smaller bet on the 2 coins climbing hardest. In testing this made its first trade come 2 to 3 times sooner with about the same profit. It does not do this on real market history, where joining slow climbs lost money.',
    '0.3.40 (combined update): on the practice market it now rides exploding smaller coins with big bets, boosted 2x where the match allows boosts, using only the chart (a steady climb on building volume). In Casual matches with scenarios it won 19 of 30 (was 14) and averaged about +31% (was +16%). Fake News, with its many fake-outs, is its worst scenario. In Last Trader Standing the bigger swings mean it is knocked out early a little more often. It does not do this on real market history.',
    "0.3.47 (scenario update): It now also rides the very smallest coins (Meme Mania's rockets), holds a ride through the dip part-way up (it used to sell at the first small dip and keep about 15% of a rocket, now about a third), gives a rocket that is still making new highs more time, sells a quick pop once it stalls, and skips pops whose volume has already levelled off, the usual sign of a fake-out. Where the match allows it, it bets on falls: a coin collapsing on heavy volume, a market sliding steadily, or the whole market crashing. It keeps some cash free for the next rocket. All of this uses only what a player can see on the chart. None of it happens on real market history or in Ranked. Its rides and bets on a fall are boosted 2x where boosts are on, with the biggest bets of the four. In 168 Casual matches it never saw in tuning it averaged +126% a match (was +37%) and won 150 (was 116). Meme Mania: +526% (was +3%). Crash Course: +115% (was +45%). Fake News: +64% (was −3%).",
  ],
  speculative: [
    'Learned in testing: chasing tiny, thinly traded coins loses to their wide spreads, so it now stops at mid-sized coins and skips any coin whose spread is too wide. Instead of one big bet, it spreads small bets across up to 6 coins per move and can hold 10 at once.',
    'It uses every signal: market surges, sector surges, crash rebounds and squeezes, with wider trailing stops than the other models so that its bets have room to move.',
    'It is still the riskiest model: the most trades, the widest swings and the most fees, and sector surges were only around break-even for it in testing.',
    'In simulated practice matches it never saw during tuning, it averaged about +15.2% in a Standard match and +14.4% in Blitz on the 0.3.39 market, mostly by riding exploding coins. The old Speculative model averaged −3.7% and lost money in 52 of 60 matches.',
    'On real market history (0.3.21) it reads 30 to 60 second surges instead of 15-second jumps, which usually reversed on real prices, and lets trades run up to an hour. In testing on 21 real Binance sessions it traded about 12 times a session and lost about 0.2% a session on average (0.3.20 lost about 0.9%).',
    'In the Developer tab on live Binance prices (0.3.24) it uses slower live settings: only market moves of 5 times normal over 5 to 15 minutes, spread over 3 coins lagging behind, held up to 4 hours. On 7 real days it never saw in tuning it made 20 trades and lost about 1.2% for the week (its match settings lost 17%).',
    '0.3.40 (combined update): its explosion rides are now boosted 2x where the match allows boosts. In Casual matches with scenarios it averaged about +17% (was +14%), with a similar finishing place. It does not boost on real market history.',
    "0.3.47 (scenario update): It now also rides the very smallest coins (Meme Mania's rockets), holds a ride through the dip part-way up (it used to sell at the first small dip and keep about 15% of a rocket, now about a third), gives a rocket that is still making new highs more time, sells a quick pop once it stalls, and skips pops whose volume has already levelled off, the usual sign of a fake-out. Where the match allows it, it bets on falls: a coin collapsing on heavy volume, a market sliding steadily, or the whole market crashing. It keeps some cash free for the next rocket. All of this uses only what a player can see on the chart. None of it happens on real market history or in Ranked. It also bets on a market sliding steadily, as in Falling Sky. In 168 Casual matches it never saw in tuning it averaged +93% a match (was +22%) and won 147 (was 99). Meme Mania: +428% (was +2%).",
  ],
};

export const AUTOPILOT_MODELS: Record<AutopilotModelKey, AutopilotModel> = {
  conservative: { key: 'conservative', label: 'Conservative', blurb: 'Waits in cash for big market-wide surges, spreads small bets over the largest coins, and runs from any crash.', strategies: [], skill: 1, size: 1, k: 1, discipline: false, make: () => [edgeStrategy(EDGE_MODELS.conservative)] },
  balanced: { key: 'balanced', label: 'Balanced', blurb: 'Rides strong market and sector surges across several large coins, with a trailing stop on every trade.', strategies: [], skill: 1, size: 1, k: 1, discipline: false, make: () => [edgeStrategy(EDGE_MODELS.balanced)] },
  aggressive: { key: 'aggressive', label: 'Aggressive', blurb: 'Bigger bets on the coins reacting hardest to surges, crash rebounds and squeezes. More swings.', strategies: [], skill: 1, size: 1, k: 1, discipline: false, make: () => [edgeStrategy(EDGE_MODELS.aggressive)] },
  speculative: { key: 'speculative', label: 'Speculative', blurb: 'Spreads many small bets over surging, squeezing and rebounding mid-sized coins. Most trades, widest swings.', strategies: [], skill: 1, size: 1, k: 1, discipline: false, make: () => [edgeStrategy(EDGE_MODELS.speculative)] },
};
export const AUTOPILOT_ORDER: AutopilotModelKey[] = ['conservative', 'balanced', 'aggressive', 'speculative'];

/** A premade model, or a Workshop strategy turned into a model. Null when the choice is not valid. */
export function resolveAutopilot(choice: AutopilotChoice): AutopilotModel | null {
  if (typeof choice === 'string') return AUTOPILOT_MODELS[choice as AutopilotModelKey] ?? null;
  if (isPremadeChoice(choice)) {
    const p = sanitizePremade(choice);
    if (!p) return null;
    const base = AUTOPILOT_MODELS[p.model];
    return p.memory ? { ...base, memory: p.memory, make: () => [edgeStrategy(EDGE_MODELS[p.model], p.memory)] } : base;
  }
  const spec = sanitizeSpec(choice);
  if (!spec) return null;
  return { key: `custom:${spec.id}`, label: spec.name, blurb: `Your own bot. ${describeStrategy(spec).join(' ')}`, strategies: [workshopStrategy(spec)], skill: 1, size: 1, k: 1, discipline: false };
}

const num = (v: unknown, lo: number, hi: number, int = false): number | null => {
  if (typeof v !== 'number' || !Number.isFinite(v)) return null;
  const x = Math.min(hi, Math.max(lo, v));
  return int ? Math.round(x) : x;
};
const optNum = (v: unknown, lo: number, hi: number, int = false): number | null | undefined => (v === null ? null : num(v, lo, hi, int) ?? undefined);

/**
 * Checks and clamps a Workshop strategy received from a client (the online server never trusts the shape).
 * Returns a clean copy, or null when it is not a usable strategy.
 */
export function sanitizeSpec(raw: unknown): StrategySpec | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const id = typeof r.id === 'string' ? r.id.replace(/[^\w-]/g, '').slice(0, 40) : '';
  const name = typeof r.name === 'string' ? r.name.replace(/[\u0000-\u001f]/g, '').trim().slice(0, 40) : '';
  if (!id || !name) return null;
  const u = r.universe as Record<string, unknown> | undefined;
  let universe: StrategySpec['universe'];
  if (u?.kind === 'top') { const c = num(u.count, 1, 60, true); if (c === null) return null; universe = { kind: 'top', count: c }; }
  else if (u?.kind === 'small') universe = { kind: 'small' };
  else if (u?.kind === 'list' && Array.isArray(u.symbols)) {
    const symbols = u.symbols.filter((x): x is string => typeof x === 'string').map((x) => x.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 20)).filter(Boolean).slice(0, 30);
    if (!symbols.length) return null; universe = { kind: 'list', symbols };
  } else return null;
  const e = r.entry as Record<string, unknown> | undefined;
  let entry: EntryRule;
  if (e?.kind === 'momentum' || e?.kind === 'dip') { const m = num(e.minutes, 1, 240), p = num(e.pct, 0.05, 50); if (m === null || p === null) return null; entry = { kind: e.kind, minutes: m, pct: p }; }
  else if (e?.kind === 'breakout') { const m = num(e.minutes, 1, 240); if (m === null) return null; entry = { kind: 'breakout', minutes: m }; }
  else if (e?.kind === 'trend') { const f = num(e.fast, 1, 120), sl = num(e.slow, 2, 240); if (f === null || sl === null || f >= sl) return null; entry = { kind: 'trend', fast: f, slow: sl }; }
  else if (e?.kind === 'rocket') { const m = num(e.minutes, 1, 30), p = num(e.pct, 1, 100), v = num(e.volume, 1, 50); if (m === null || p === null || v === null) return null; entry = { kind: 'rocket', minutes: m, pct: p, volume: v }; }
  else return null;
  const size = num(r.size, 0.01, 1), maxPositions = num(r.maxPositions, 1, 10, true), every = num(r.checkEveryMinutes, 0.5, 60);
  const stopPct = optNum(r.stopPct, 0.1, 50), takeProfitPct = optNum(r.takeProfitPct, 0.1, 1000), maxHoldMinutes = optNum(r.maxHoldMinutes, 1, 600);
  const trailPct = r.trailPct === undefined ? null : optNum(r.trailPct, 0.5, 60);
  if (size === null || maxPositions === null || every === null || stopPct === undefined || takeProfitPct === undefined || maxHoldMinutes === undefined || trailPct === undefined) return null;
  return { id, name, universe, entry, size, maxPositions, stopPct, takeProfitPct, trailPct, maxHoldMinutes, checkEveryMinutes: every };
}

/**
 * A Workshop strategy as a live model: the same rules as its backtest (workshop/strategy.ts backtestOnce),
 * applied tick by tick to the player's account, explaining each check.
 */
export function workshopStrategy(spec: StrategySpec): BotStrategy {
  const opened = new Map<string, number>();
  let symbols: string[] | null = null;
  const trail = trailWatcher(spec.trailPct);
  return {
    key: `custom:${spec.id}`, label: spec.name,
    act(ctx) {
      const { market: m, account: a } = ctx;
      const tpm = 60 / m.config.tickSeconds;
      symbols ??= botCoins(m, spec.universe, true);
      for (const [s, t] of [...opened]) {
        const p = a.position(s);
        // Closed already, or turned into a short or a boosted trade by the player, which is theirs to manage.
        if (!p || p.base !== undefined) { opened.delete(s); trail.forget(s); continue; }
        const why = trail.fell(s, m.quote(s).bid) ? `${s} fell ${spec.trailPct}% from its best price`
          : spec.maxHoldMinutes !== null && m.sessionTick - t >= spec.maxHoldMinutes * tpm ? `held ${s} for ${spec.maxHoldMinutes} minutes, my time limit` : null;
        if (!why) continue;
        for (const o of a.openOrders()) if (o.symbol === s && o.side === 'sell') a.cancel(o.id);
        if (a.submit({ clientOrderId: ctx.nextId(), symbol: s, side: 'sell', type: 'market', quantity: p.quantity }).ok) say(ctx, `${spec.name}: ${why}. Selling.`, 'sell');
        if (a.position(s)) continue; // a small coin could not take it all: sell the rest next tick
        opened.delete(s);
        trail.forget(s);
      }
      const every = Math.max(1, Math.round(spec.checkEveryMinutes * tpm));
      if (m.sessionTick % every !== 0) return;
      if (!symbols.length) { say(ctx, `${spec.name}: none of my coins trade in this market. Nothing to do.`); return; }
      if (opened.size >= spec.maxPositions) { say(ctx, `${spec.name}: holding ${opened.size} of my ${spec.maxPositions} positions. Waiting for one to close.`); return; }
      let fired = 0;
      for (const s of coinsToBuy(m, symbols.filter((x) => !a.position(x)), spec.entry, tpm, every)) {
        if (opened.size >= spec.maxPositions) break;
        fired++;
        say(ctx, `${spec.name}: ${s} ${ruleText(spec.entry)}. My rule fires, buying.`, 'idea');
        const before = a.position(s)?.quantity ?? 0;
        buyWithProtection(ctx, s, spec.size, spec.stopPct === null ? null : spec.stopPct / 100, spec.takeProfitPct === null ? null : spec.takeProfitPct / 100);
        if ((a.position(s)?.quantity ?? 0) > before) opened.set(s, m.sessionTick);
      }
      if (!fired) say(ctx, `${spec.name}: checked ${symbols.length} coin${symbols.length === 1 ? '' : 's'}; none ${ruleText(spec.entry)} right now. Waiting.`);
    },
  };
}

function ruleText(e: EntryRule): string {
  if (e.kind === 'momentum') return `rose at least ${e.pct}% in ${e.minutes} min`;
  if (e.kind === 'dip') return `fell at least ${e.pct}% in ${e.minutes} min`;
  if (e.kind === 'breakout') return `made a new ${e.minutes}-minute high`;
  if (e.kind === 'rocket') return `climbed at least ${e.pct}% in ${e.minutes} min on ${e.volume}× normal volume`;
  return `had its ${e.fast}-min average cross above its ${e.slow}-min average`;
}

/** One line of the model's reasoning. `time` is market time (ms), as shown on the match clock. */
export type Thought = { tick: number; time: number; text: string; kind: ThoughtKind | 'info' };

/** How many thoughts a match keeps (oldest drop off first). */
export const THOUGHT_LIMIT = 200;

/**
 * Runs one model on one account. Deterministic: the same seed, ticks and switches give the same
 * orders, so crash recovery can rebuild an Autopilot match from the action log.
 */
export class AutopilotRunner {
  readonly model: AutopilotModel;
  private readonly persona: Persona;
  private readonly strategies: BotStrategy[];
  private readonly banked = new Set<string>();
  private seenTrades: number;

  constructor(model: AutopilotModel, private readonly account: PaperAccount, private readonly think: (t: Omit<Thought, 'tick' | 'time'>) => void) {
    this.model = model;
    this.persona = { offset: 0, size: this.model.size, k: this.model.k, skill: this.model.skill };
    this.seenTrades = account.trades.length;
    this.strategies = model.make ? model.make() : model.strategies.map((s) => (typeof s === 'string' ? STRATEGIES[s] : s));
  }

  /** Called once per market tick, after the account has processed resting orders. */
  /** 0.3.20: premade models only: what the model knows now (its starting memory plus this run's trades). */
  learned(): ModelMemory | null {
    const s = this.strategies.find((x): x is EdgeStrategy => 'learned' in x);
    return s ? s.learned() : null;
  }

  step(market: MarketSession, rng: Rng, tick: number, nextId: () => string, standing?: Standing) {
    // Narrate stops and targets that the account filled since the last tick.
    const trades = this.account.trades;
    for (; this.seenTrades < trades.length; this.seenTrades++) {
      const t = trades[this.seenTrades];
      if (t.closedBy === 'stop_loss') this.think({ text: `Stop-loss closed ${t.symbol}: ${signed(t.netPnl)} after fees. A planned small loss, not a big one.`, kind: 'sell' });
      else if (t.closedBy === 'take_profit') this.think({ text: `Target hit on ${t.symbol}: ${signed(t.netPnl)} after fees.`, kind: 'sell' });
    }
    const ctx = { market, account: this.account, rng, persona: this.persona, tick, nextId, standing, think: (text: string, kind: ThoughtKind) => this.think({ text, kind }) };
    for (const s of this.strategies) s.act(ctx);
    // Discipline layer, without the deliberate "chase" mistakes that low-skill opponents make.
    if (this.model.discipline !== false) applySkill(ctx, this.banked, false);
  }
}

const signed = (n: number) => `${n >= 0 ? '+' : '−'}$${Math.abs(n).toFixed(2)}`;

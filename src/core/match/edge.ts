import type { MarketSession } from '../market/marketSession';
import type { Sector } from '../market/assets';
import { fp, say, type BotContext, type BotStrategy } from './bots';

/**
 * 0.3.20 STRONGER AUTOPILOT: the "impulse" engine behind the premade Autopilot models.
 *
 * The old models ran the opponents' simple strategies, which churned on noise (about 30 round trips a match,
 * tight stops hit by ordinary wiggles) and lost money on average. This engine trades far less and only on
 * moves that tend to keep going, using revealed prices and volumes only (never headline wording, never the future):
 *
 * - Market impulse: when the whole market jumps far more than its normal noise in a few ticks, it buys the coins
 *   that are reacting hardest and rides the move with a trailing stop.
 * - Crash shield: when the whole market drops that sharply it sells to cash and stays out for a while.
 * - Rebound: after a deep, fast market drop that has clearly turned back up, it buys the bounce.
 * - Sector impulse: the same idea for one sector moving on its own.
 * - Squeeze rider: a single coin climbing steadily for minutes on heavy volume (not a one-burst spike, which
 *   usually gives the gain back).

 * Learning (0.3.20): each model keeps a memory of how each of its signals has paid off, for this player, across
 * matches (ModelMemory) and updates it trade by trade during a match. Signals that keep paying get larger bets;
 * signals that keep losing get smaller bets and a stricter trigger. The memory travels with the Autopilot choice
 * in the action log, so replays and the online server rebuild exactly the same decisions.
 *
 * Each model is one EdgeConfig. Every number is a balancing proposal (AGENTS.md rule 9).
 */
export type EdgeConfig = {
  label: string;
  /** Highest liquidity tier it may buy (1 = deepest). */
  maxTier: number;
  /** Lowest tier for the squeeze rider (it hunts smaller coins). */
  squeezeMinTier: number;
  /** 0.3.40: highest tier, and widest half-spread (bps), for the squeeze rider (defaults: max of maxTier and squeezeMinTier; 1.5 × maxHalfSpreadBps). */
  squeezeMaxTier?: number;
  squeezeMaxSpreadBps?: number;
  /** 0.3.40: share of equity per squeeze ride (default size), and the boost it wants where a match offers boosts. */
  squeezeSize?: number;
  squeezeBoost?: number;
  /** 0.3.47: trailing stop (fraction from the best price) and time limit (market minutes) for squeeze rides; explosions pull back part-way up. */
  squeezeTrail?: number;
  squeezeHoldMinutes?: number;
  /** 0.3.47: volume over the last 6 ticks, and over the 12 ticks before the climb, against normal, that a squeeze needs. */
  squeezeHot?: number;
  squeezePrior?: number;
  /** 0.3.47: bets on a fall where the match allows them (see FallConfig). */
  fall?: FallConfig;
  /** Skip coins whose half-spread is wider than this (basis points). */
  maxHalfSpreadBps: number;
  /** Market-shock threshold in multiples of normal noise for the window. */
  zUp: number;
  zDown: number;
  /** Coins bought per impulse, and share of equity in each. */
  picks: number;
  size: number;
  maxPositions: number;
  /** Trailing stop from the best price since entry, as a multiple of the coin's normal 1-hour move, clamped. */
  trailSigmas: number;
  trailMin: number;
  trailMax: number;
  /** Protective stop-loss order left on the account at entry (stays if the Autopilot is switched off). */
  hardStop: number;
  /** Market minutes to hold an impulse trade at most. */
  holdMinutes: number;
  /** Market minutes to stay out after a crash. */
  coolMinutes: number;
  sector: boolean;
  rebound: boolean;
  squeeze: boolean;
  /** Shock windows in ticks (default EDGE.windows). */
  windows?: number[];
  /** On a surge, buy the coins reacting hardest (leaders) or the ones lagging behind (laggards, which tend to catch up on real markets). */
  pick?: 'leaders' | 'laggards';
  /**
   * 0.3.21: settings used instead on real-history markets. Real prices behave differently from the practice market
   * (big surges are rarer, 15-second jumps usually reverse, laggards catch up), so the same model is tuned separately for them.
   */
  real?: Partial<Omit<EdgeConfig, 'real' | 'live' | 'label'>>;
  /**
   * 0.3.24: settings on top of `real` for the Developer tab's live Binance market, where a model runs around the clock
   * instead of for one match. Tuned to trade far less, because fees are what lost money there.
   */
  live?: Partial<Omit<EdgeConfig, 'real' | 'live' | 'label'>>;
  /** Market minutes to wait after one entry before the next (default 0.5). */
  gapMinutes?: number;
  /**
   * 0.3.24 trend rider: a coin climbing steadily on its own for many minutes, far more than its normal noise, tends to
   * keep climbing for a while (in the practice market coins carry slow trends of their own). Bought with a wide trailing
   * stop and a long time limit, because the big runs are slow.
   */
  trend?: TrendConfig;
  /**
   * 0.3.26 market climb ("tide"): the whole market rising steadily for several minutes, well beyond its normal noise
   * but without one sharp surge. Lets a model join a climbing market early instead of waiting in cash for a surge.
   */
  tide?: TideConfig;
};

/**
 * 0.3.47 bets on a fall: a coin (or the whole market) dropping far beyond its normal noise in a few ticks, on heavy
 * volume, tends to keep falling for a while. Only where the match allows shorts; never on real history by default.
 */
export type FallConfig = {
  /** Ticks the drop is measured over, and how far beyond normal noise it must be (z-score, negative move). */
  windowTicks: number;
  minZ: number;
  /** Volume over the window against the coin's normal volume. */
  minVolume: number;
  minTier: number;
  maxTier: number;
  maxSpreadBps: number;
  size: number;
  boost?: number;
  /** Trailing stop above the lowest price, and the time limit in market minutes. */
  trail: number;
  holdMinutes: number;
  /** Bets on a fall open at once, at most (default 2), so cash stays free for a rocket. */
  maxHeld?: number;
  /** And it must have fallen at least this much (fraction). */
  minDrop: number;
  /** Also bet on a fall in the big coins falling hardest when the crash shield trips, with these settings (defaults: the coin ones, 2 picks). */
  market: boolean;
  marketPicks?: number;
  marketSize?: number;
  marketTrail?: number;
  marketHoldMinutes?: number;
  /** A steady market-wide slide, the mirror of the market climb. */
  slide?: { lookMinutes: number; minZ: number; maxHeld: number; picks: number; size: number; trail: number; holdMinutes: number };
};

export type TideConfig = {
  /** Market minutes the climb is measured over, and how far beyond normal noise it must be. */
  lookMinutes: number;
  minZ: number;
  /** Only while holding fewer than this many positions (so it fills idle time rather than piling on). */
  maxHeld: number;
  size: number;
  picks: number;
  holdMinutes: number;
};

export type TrendConfig = {
  /** Market minutes the climb is measured over. */
  lookMinutes: number;
  /** How far beyond its normal noise the climb must be (z-score of the move, after taking out the market's move). */
  minZ: number;
  /** Highest liquidity tier, and widest half-spread (bps), it may buy for a trend ride. */
  maxTier: number;
  maxSpreadBps: number;
  size: number;
  picks: number;
  /** Trailing stop as a multiple of the coin's normal move over the look window, clamped. */
  trailSigmas: number;
  trailMin: number;
  trailMax: number;
  holdMinutes: number;
};

export type SignalKind = 'impulse' | 'rebound' | 'sector' | 'squeeze' | 'trend' | 'tide' | 'fall';
export const SIGNAL_KINDS: SignalKind[] = ['impulse', 'rebound', 'sector', 'squeeze', 'trend', 'tide', 'fall'];
export const SIGNAL_LABEL: Record<SignalKind, string> = { impulse: 'market surges', rebound: 'crash rebounds', sector: 'sector surges', squeeze: 'squeezes', trend: 'trend rides', tide: 'market climbs', fall: 'bets on a fall' };
export type SignalRecord = { n: number; wins: number; sumR: number };
/** What one model has learned for one player. n and sums decay a little each match so recent matches count more. */
export type ModelMemory = { v: 1; matches: number; signals: Record<SignalKind, SignalRecord> };
export const emptyMemory = (): ModelMemory => ({ v: 1, matches: 0, signals: { impulse: { n: 0, wins: 0, sumR: 0 }, rebound: { n: 0, wins: 0, sumR: 0 }, sector: { n: 0, wins: 0, sumR: 0 }, squeeze: { n: 0, wins: 0, sumR: 0 }, trend: { n: 0, wins: 0, sumR: 0 }, tide: { n: 0, wins: 0, sumR: 0 }, fall: { n: 0, wins: 0, sumR: 0 } } });

/** Learning balance (proposals, AGENTS.md rule 9). */
export const LEARN = {
  /** Pseudo-trades at zero return: how much evidence it takes before a signal's bets change. */
  priorTrades: 6,
  /** Average return per trade that moves the bet size by 100% (before clamping). */
  unit: 0.02,
  minMult: 0.4, maxMult: 1.5,
  /** After this many (decayed) trades with a negative average, the trigger gets stricter by up to strictZ. */
  strictAfter: 4, strictZ: 0.75,
  /** Memory kept from one match to the next (older matches fade). */
  decay: 0.92,
  /** Cap on remembered trades per signal, so a long history can still change. */
  maxN: 60,
};

/** Bet multiplier and extra trigger strictness that a signal's record has earned. */
export function trust(r: SignalRecord): { mult: number; strict: number; mean: number } {
  const mean = r.sumR / (r.n + LEARN.priorTrades);
  const mult = Math.min(LEARN.maxMult, Math.max(LEARN.minMult, 1 + mean / LEARN.unit));
  const strict = r.n >= LEARN.strictAfter && mean < 0 ? Math.min(LEARN.strictZ, (-mean / LEARN.unit) * LEARN.strictZ * 2) : 0;
  return { mult, strict, mean };
}

/** Checks and clamps a memory received from a client (never trust the shape). */
export function sanitizeMemory(raw: unknown): ModelMemory | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const sig = r.signals as Record<string, unknown> | undefined;
  if (!sig || typeof sig !== 'object') return null;
  const fin = (v: unknown, lo: number, hi: number) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : 0);
  const out = emptyMemory();
  out.matches = Math.round(fin(r.matches, 0, 1e6));
  for (const k of SIGNAL_KINDS) {
    const x = sig[k] as Record<string, unknown> | undefined;
    if (!x || typeof x !== 'object') continue;
    const n = fin(x.n, 0, LEARN.maxN);
    out.signals[k] = { n, wins: Math.min(n, fin(x.wins, 0, LEARN.maxN)), sumR: fin(x.sumR, -n, n) };
  }
  return out;
}

/** Fold one match's trades into a memory: older evidence fades by LEARN.decay first. */
export function mergeMemory(prev: ModelMemory, match: Record<SignalKind, SignalRecord>): ModelMemory {
  const out = emptyMemory();
  out.matches = prev.matches + 1;
  for (const k of SIGNAL_KINDS) {
    const p = prev.signals[k], q = match[k];
    let n = p.n * LEARN.decay + q.n, wins = p.wins * LEARN.decay + q.wins, sumR = p.sumR * LEARN.decay + q.sumR;
    if (n > LEARN.maxN) { const f = LEARN.maxN / n; n *= f; wins *= f; sumR *= f; }
    out.signals[k] = { n, wins, sumR };
  }
  return out;
}

export type EdgeStrategy = BotStrategy & {
  /** This match's closed trades by signal (not yet merged into the memory). */
  matchRecord(): Record<SignalKind, SignalRecord>;
  /** The memory it started with plus everything this match taught it. */
  learned(): ModelMemory;
};

export const EDGE = {
  /** Shock windows in ticks (5-second ticks in every NULL market). */
  windows: [3, 6] as const,
  /** Ticks of 1-tick returns used to measure normal noise. */
  noiseTicks: 720,
  noiseRefresh: 60,
  /** Rebound: market fell at least this far from its recent high within reboundTicks, then won back reboundTurn of the drop. */
  reboundDrop: 0.035, reboundTicks: 60, reboundTurn: 0.2,
  /** Squeeze: coin up at least squeezeMove over squeezeTicks, with each third of the window rising, and volume at least squeezeVolume× normal. */
  /** 0.3.47: a squeeze ride given more time keeps this share of its trailing distance. */
  extendTrail: 0.3,
  /** 0.3.47: a squeeze ride with no new high for stallMinutes that is more than stallGive below its best is sold. */
  stallMinutes: 2,
  stallGive: 0.05,
  /** ...and is no more than stallAbove above where it was bought (a rocket resting is usually well above it). */
  stallAbove: 0.1,
  /** ...given only once it is up at least this much from where it was bought. */
  extendGain: 0.2,
  /** 0.3.47: share of the money that trades other than squeeze rides leave in cash, so a rocket can still be bought. */
  rideReserve: 0.3,
  squeezeMove: 0.07, squeezeTicks: 24, squeezeVolume: 2.5, squeezeAgainst: 0.03,
};

/**
 * Market mood: read from the whole market's last hour. Stormy = swinging far more than normal with no direction,
 * where surges are often fake; falling or rising = a clear hourly trend. Proposals (AGENTS.md rule 9).
 */
export const MOOD = { stormRatio: 2.2, stormZ: 1, stormSize: 0.6, trendMove: 0.02, downSize: 1, upSize: 1, everyTicks: 12 };
export type Mood = 'calm' | 'stormy' | 'rising' | 'falling';
const MOOD_TEXT: Record<Mood, string> = { calm: 'calm', stormy: 'stormy (big swings, no direction)', rising: 'rising over the last hour', falling: 'falling over the last hour' };

/**
 * Rival play: late in a match with opponents, bet a little bigger when behind the leader and a little smaller
 * when comfortably in front. Proposals (AGENTS.md rule 9).
 */
export const RIVAL = { lateFrom: 0.6, behindBy: 0.01, behindSize: 1.3, aheadBy: 0.02, aheadSize: 0.7 };

type Held = { entryTick: number; peak: number; trail: number; kind: SignalKind; until: number; short?: boolean; peakTick?: number; px0?: number };

const ln = Math.log;

function stdev(xs: number[]) {
  if (xs.length < 2) return 0;
  let s = 0, s2 = 0;
  for (const x of xs) { s += x; s2 += x * x; }
  const m = s / xs.length;
  return Math.sqrt(Math.max(0, s2 / xs.length - m * m));
}

/** Equal-weight log index of the given coins over the last n+1 ticks (oldest first). */
function indexSeries(m: MarketSession, syms: string[], want: number): number[] {
  // Uses as much history as every coin has, up to `want` ticks (real-history sessions can carry less history than the practice market).
  const raw = syms.map((s) => m.recentPrices(s, want + 1)).filter((p) => p.length >= 2);
  if (!raw.length) return [];
  const n = Math.min(...raw.map((p) => p.length)) - 1;
  const series = raw.map((p) => p.slice(p.length - n - 1));
  const out = new Array<number>(n + 1).fill(0);
  for (const p of series) { const b = ln(p[0]); for (let i = 0; i <= n; i++) out[i] += (ln(p[i]) - b) / series.length; }
  return out;
}

/** Normal 1-tick noise of an index series. */
function noiseOf(ix: number[]): number {
  const n = ix.length - 1;
  if (n < 60) return 0;
  const r: number[] = [];
  for (let i = 1; i <= n; i++) r.push(ix[i] - ix[i - 1]);
  return stdev(r);
}

/** Largest shock z-score (signed by the larger magnitude) across the shock windows, and the matching window. */
function shockZ(ix: number[], sig: number, windows: readonly number[]): { z: number; w: number } {
  const n = ix.length - 1;
  if (!(sig > 0) || n < Math.max(...windows)) return { z: 0, w: 0 };
  let best = { z: 0, w: 0 };
  for (const w of windows) {
    const z = (ix[n] - ix[n - w]) / (sig * Math.sqrt(w));
    if (Math.abs(z) > Math.abs(best.z)) best = { z, w };
  }
  return best;
}

export function edgeStrategy(base: EdgeConfig, memory: ModelMemory = emptyMemory()): EdgeStrategy {
  /** The settings for the market it is trading (practice or real history), chosen on its first tick. */
  let cfg: EdgeConfig = base;
  let windows: readonly number[] = base.windows ?? EDGE.windows;
  let chosen = false;
  const start = sanitizeMemory(memory) ?? emptyMemory();
  const record = emptyMemory().signals;
  /** Live view: the starting memory plus this match's trades so far (no decay inside a match). */
  const live = (k: SignalKind): SignalRecord => ({ n: start.signals[k].n + record[k].n, wins: start.signals[k].wins + record[k].wins, sumR: start.signals[k].sumR + record[k].sumR });
  const kindOf = new Map<string, SignalKind>();
  let seenTrades = -1;
  const held = new Map<string, Held>();
  /** Normal noise per index, re-measured once a market hour's worth of ticks has passed (it changes slowly). */
  const noise = new Map<string, { t: number; sig: number }>();
  const read = (m: MarketSession, key: string, syms: string[], need: number) => {
    const t = m.tickIndex;
    let c = noise.get(key);
    if (!c || t - c.t >= EDGE.noiseRefresh) noise.set(key, (c = { t, sig: noiseOf(indexSeries(m, syms, EDGE.noiseTicks)) }));
    const ix = indexSeries(m, syms, need);
    return { ix, ...shockZ(ix, c.sig, windows) };
  };
  let mood: Mood = 'calm', moodAt = -1e9, lastRival = '';
  let coolUntil = -1;
  let lastScan = -1e9;
  let lastImpulse = -1e9;
  /** The biggest market move seen since the last progress line, so a waiting model can say how close it came. */
  let bestZ = 0;
  /** 0.3.40: coins this model bought boosted (any other boosted trade or short is the player's own). */
  const boosted = new Set<string>(); // also its own bets on a fall
  let gap = 6;
  let lastTrend = -1e9;
  let reboundArmed = -1e9;
  return {
    key: `edge:${base.label}`, label: base.label,
    matchRecord: () => JSON.parse(JSON.stringify(record)),
    learned: () => mergeMemory(start, record),
    act(ctx: BotContext) {
      const { market: m, account: a } = ctx;
      if (!chosen) {
        chosen = true;
        const pv = m.provenance;
        const onLive = !!base.live && pv?.kind === 'historical' && pv.providerId === 'binance-live';
        cfg = m.kind === 'historical' && base.real ? { ...base, ...base.real, ...(onLive ? base.live : {}) } : base;
        windows = cfg.windows ?? EDGE.windows;
        gap = Math.round((cfg.gapMinutes ?? 0.5) * (60 / m.config.tickSeconds));
        if (onLive) say(ctx, `${base.label}: this is the live Binance market and I run around the clock, so I use my live settings: I act only on moves of ${cfg.zUp} times normal over ${windows.map((w) => w * m.config.tickSeconds).join(' or ')} seconds, hold up to ${cfg.holdMinutes} minutes and wait at least ${cfg.gapMinutes ?? 0.5} minutes between buys. Every trade costs fees, so fewer, bigger moves beat many small ones.`, 'scan');
        else if (m.kind === 'historical') say(ctx, `${base.label}: this is real market history. Real prices rarely surge like the practice market, so I use my real-market settings: I act on moves of ${cfg.zUp} times normal over ${windows.map((w) => w * m.config.tickSeconds).join(' or ')} seconds${cfg.pick === 'laggards' ? ', and buy coins that are lagging behind, which tend to catch up' : ''}.`, 'scan');
      }
      // Learn from every trade of ours that closed since the last tick (trailing stop, time limit, stop order or by hand).
      if (seenTrades < 0) seenTrades = a.trades.length;
      for (; seenTrades < a.trades.length; seenTrades++) {
        const tr = a.trades[seenTrades], k = kindOf.get(tr.symbol);
        if (!k) continue;
        kindOf.delete(tr.symbol);
        const before = trust(live(k));
        record[k].n++; record[k].sumR += tr.netReturn; if (tr.netPnl > 0) record[k].wins++;
        const after = trust(live(k));
        const d = after.mult - before.mult;
        if (Math.abs(d) >= 0.02) say(ctx, `${cfg.label}: learned from that ${SIGNAL_LABEL[k].replace(/s$/, '')} trade (${fp(tr.netReturn)} after fees). ${d > 0 ? 'Raising' : 'Cutting'} my bet size on ${SIGNAL_LABEL[k]} to ${Math.round(after.mult * 100)}% of normal${after.strict > 0 ? ` and waiting for ${after.strict.toFixed(1)} more points of move before I act` : ''}.`, 'idea');
      }
      const t = m.tickIndex;
      const tpm = 60 / m.config.tickSeconds;
      const crypto = m.assets.filter((x) => !x.assetClass);
      let tradable = crypto.filter((x) => x.tier <= cfg.maxTier && m.quote(x.symbol).halfSpreadBps <= cfg.maxHalfSpreadBps);
      // 0.3.21: a market can have no coin in its usual tiers (real history ranks tiers by genuine volume), and then the
      // model used to sit out the whole match. Fall back to the cheapest coins to trade instead.
      if (tradable.length < cfg.picks) {
        const have = new Set(tradable.map((x) => x.symbol));
        tradable = [...tradable, ...[...crypto].filter((x) => !have.has(x.symbol)).sort((x, y) => m.quote(x.symbol).halfSpreadBps - m.quote(y.symbol).halfSpreadBps).slice(0, cfg.picks - tradable.length)];
      }
      const majors = crypto.filter((x) => x.tier <= 2).map((x) => x.symbol);
      const name = cfg.label;

      // Forget positions that closed elsewhere (stop order filled, player sold by hand).
      // 0.3.40: or that the player turned into a short or a boosted trade, which is theirs to manage.
      for (const s of [...held.keys()]) { const p = a.position(s); if (!p || (p.base !== undefined && !boosted.has(s))) { held.delete(s); boosted.delete(s); } }

      const sellAll = (s: string, why: string) => {
        const p = a.position(s);
        if (!p) { held.delete(s); return; }
        const side = a.closeSide(p);
        for (const o of a.openOrders()) if (o.symbol === s && o.side === side) a.cancel(o.id);
        const r = a.pnlOf(p) / p.costBasis;
        if (a.submit({ clientOrderId: ctx.nextId(), symbol: s, side, type: 'market', quantity: p.quantity }).ok) say(ctx, `${name}: ${why} ${p.short ? 'Closed my bet on a fall in' : 'Sold'} ${s} (${fp(r)} on the stake before fees).`, p.short ? 'buy' : 'sell');
        held.delete(s); boosted.delete(s);
      };

      const buy = (s: string, share: number, kind: SignalKind, why: string, over?: { trail?: number; holdTicks?: number; boost?: number }): boolean => {
        if (a.position(s) || held.size >= cfg.maxPositions) return false;
        const q = m.quote(s);
        const tr = trust(live(kind));
        let budget = Math.min(a.cash * 0.98, a.equity() * Math.min(0.95, share * tr.mult * moodSize * rivalSize));
        // 0.3.47: keep some cash free for a rocket: other trades leave rideReserve of the money untouched.
        if (cfg.squeeze && kind !== 'squeeze') budget = Math.min(budget, a.cash - a.equity() * EDGE.rideReserve);
        if (budget < 50) return false;
        // 0.3.40: a boosted buy where the match offers boosts (the largest on offer up to what the model wants).
        let boost = over?.boost && over.boost > 1 && a.rules.boosts.length ? Math.max(1, ...a.rules.boosts.filter((b) => b <= over.boost!)) : 1;
        if (boost > 1 && Math.min(budget, a.boostRoom() * 0.98) < 50) boost = 1;
        if (boost > 1) budget = Math.min(budget, a.boostRoom() * 0.98);
        const qty = boost > 1 ? a.estimateOpen(s, false, boost, budget).fillableQty : Math.min(budget / (q.ask * 1.01), a.maxBuyQuantity(s));
        if (!(qty > 0) || (boost === 1 && qty * q.ask < 50)) return false;
        if (!a.submit({ clientOrderId: ctx.nextId(), symbol: s, side: 'buy', type: 'market', quantity: qty, ...(boost > 1 ? { boost } : {}) }).ok) return false;
        const pos = a.position(s);
        if (!pos) return false;
        if (boost > 1) boosted.add(s);
        const stopAt = Math.max(cfg.hardStop, over?.trail ? Math.min(0.5, over.trail * 1.5) : 0);
        a.submit({ clientOrderId: ctx.nextId(), symbol: s, side: 'sell', type: 'stop_loss', quantity: pos.quantity, triggerPrice: q.bid * (1 - (boost > 1 ? Math.min(stopAt, 0.6 / boost) : stopAt)) });
        // Trailing distance scales with how much this coin normally moves in an hour.
        const p = m.recentPrices(s, 721);
        const r: number[] = [];
        for (let i = 1; i < p.length; i++) r.push(ln(p[i] / p[i - 1]));
        const hourly = stdev(r) * Math.sqrt(60 * tpm);
        const trail = over?.trail ?? (kind === 'squeeze' && cfg.squeezeTrail ? cfg.squeezeTrail : Math.min(cfg.trailMax, Math.max(cfg.trailMin, hourly * cfg.trailSigmas)));
        const hold = over?.holdTicks !== undefined ? over.holdTicks : Math.round((kind === 'squeeze' && cfg.squeezeHoldMinutes ? cfg.squeezeHoldMinutes : cfg.holdMinutes * (kind === 'squeeze' ? 0.6 : 1)) * tpm);
        held.set(s, { entryTick: t, peak: q.bid, trail, kind, until: t + hold, px0: q.bid, peakTick: t });
        kindOf.set(s, kind);
        const sizeNote = Math.abs(tr.mult - 1) >= 0.05 ? ` Bet sized at ${Math.round(tr.mult * 100)}% of normal from what ${SIGNAL_LABEL[kind]} have earned me so far.` : '';
        say(ctx, `${name}: ${why} Bought ${s}${boost > 1 ? ` at ${boost}x (a boosted trade: gains and losses count ${boost} times)` : ''} for about $${Math.round(boost > 1 ? pos.costBasis : qty * q.ask).toLocaleString('en-US')}, trailing stop ${fp(-trail, 1)} from its best price.${sizeNote}`, 'buy');
        return true;
      };

      // 0.3.47: a bet on a fall, only where the match allows them. Protected by a stop above the price and a trailing
      // stop above the lowest price reached, both checked every tick like a long.
      const fc = cfg.fall && a.rules.short ? cfg.fall : undefined;
      const short = (s: string, share: number, why: string, trail: number, holdTicks: number): boolean => {
        if (!fc || a.position(s) || held.size >= cfg.maxPositions) return false;
        // Keep room for rides: at most maxHeld bets on a fall open at once.
        if ([...held.values()].filter((h) => h.short).length >= (fc.maxHeld ?? 2)) return false;
        const tr = trust(live('fall'));
        let budget = Math.min(a.cash * 0.95, a.equity() * Math.min(0.95, share * tr.mult * rivalSize));
        if (cfg.squeeze) budget = Math.min(budget, a.cash - a.equity() * EDGE.rideReserve);
        let boost = fc.boost && fc.boost > 1 && a.rules.boosts.length ? Math.max(1, ...a.rules.boosts.filter((b) => b <= fc.boost!)) : 1;
        if (boost > 1 && Math.min(budget, a.boostRoom() * 0.98) < 50) boost = 1;
        if (boost > 1) budget = Math.min(budget, a.boostRoom() * 0.98);
        if (budget < 50) return false;
        const qty = a.estimateOpen(s, true, boost, budget).fillableQty;
        if (!(qty > 0) || !a.submit({ clientOrderId: ctx.nextId(), symbol: s, side: 'sell', type: 'market', quantity: qty, short: true, ...(boost > 1 ? { boost } : {}) }).ok) return false;
        const pos = a.position(s);
        if (!pos) return false;
        boosted.add(s);
        const ask = m.quote(s).ask;
        a.submit({ clientOrderId: ctx.nextId(), symbol: s, side: 'buy', type: 'stop_loss', quantity: pos.quantity, triggerPrice: ask * (1 + Math.min(trail * 1.5, 0.6 / boost)) });
        held.set(s, { entryTick: t, peak: ask, trail, kind: 'fall', until: t + holdTicks, short: true });
        kindOf.set(s, 'fall');
        say(ctx, `${name}: ${why} Bet on a fall in ${s}${boost > 1 ? ` at ${boost}x` : ''} with about $${Math.round(pos.costBasis).toLocaleString('en-US')}: it pays if ${s} keeps falling, and I close it if it bounces ${fp(trail, 1)} off its low.`, 'sell');
        return true;
      };

      // 1. Manage open trades: trailing stop and time limit.
      for (const [s, h] of [...held]) {
        if (h.short) {
          const ask = m.quote(s).ask;
          if (ask < h.peak) h.peak = ask;
          if (ask > h.peak * (1 + h.trail)) { sellAll(s, `${s} bounced ${fp(h.trail, 1)} off its low, so the fall is over.`); continue; }
          if (t >= h.until) sellAll(s, `held my bet on a fall in ${s} for my ${Math.round((h.until - h.entryTick) / tpm)}-minute limit.`);
          continue;
        }
        const bid = m.quote(s).bid;
        if (bid > h.peak) { h.peak = bid; h.peakTick = t; }
        // 0.3.47: a squeeze ride still making new highs when its time is up gets more time; the trailing stop still guards it.
        const entryPx = h.px0 ?? 0;
        if (t >= h.until && h.kind === 'squeeze' && entryPx > 0 && h.peak > entryPx * (1 + EDGE.extendGain) && bid >= h.peak * (1 - Math.max(0.05, h.trail * EDGE.extendTrail) * 0.8)) {
          const more = Math.max(1, Math.round((h.until - h.entryTick) / 2));
          h.until = t + more;
          h.trail = Math.max(0.05, h.trail * EDGE.extendTrail);
          say(ctx, `${name}: ${s} is still making new highs, so I am giving it ${Math.round(more / tpm)} more minutes, with a tighter trailing stop of ${fp(-h.trail, 1)} to keep most of the gain.`, 'idea');
        }
        if (bid < h.peak * (1 - h.trail)) sellAll(s, `${s} gave back ${fp(-h.trail, 1)} from its best price, so the move is over.`);
        // 0.3.47: a squeeze ride that has stopped making new highs for a while and slipped below its best is a pop that is over, not a rocket resting.
        else if (h.kind === 'squeeze' && EDGE.stallMinutes > 0 && h.peakTick !== undefined && t - h.peakTick >= EDGE.stallMinutes * tpm && bid < h.peak * (1 - EDGE.stallGive) && bid < (h.px0 ?? Infinity) * (1 + EDGE.stallAbove)) sellAll(s, `${s} has made no new high for ${EDGE.stallMinutes} minutes and slipped ${fp(bid / h.peak - 1, 1)} from its best, so the pop is over.`);
        else if (t >= h.until) sellAll(s, `held ${s} for my ${Math.round((h.until - h.entryTick) / tpm)}-minute limit; these moves rarely last longer.`);
      }

      // 2. Read the whole market.
      const sh = read(m, 'market', majors, Math.max(EDGE.reboundTicks, EDGE.squeezeTicks, ...windows));
      const ix = sh.ix;
      const n = ix.length - 1;
      if (n < EDGE.reboundTicks) return;

      // Market mood, re-read every minute of market time.
      if (t - moodAt >= MOOD.everyTicks) {
        moodAt = t;
        const hour = Math.round(60 * tpm);
        const long = indexSeries(m, majors, Math.max(hour, EDGE.noiseTicks));
        const was = mood;
        if (long.length > hour) {
          const recent = long.slice(-hour - 1), base = noiseOf(long), now = noiseOf(recent);
          const move = Math.expm1(long[long.length - 1] - long[long.length - 1 - hour]);
          mood = base > 0 && now / base > MOOD.stormRatio && Math.abs(move) < MOOD.trendMove * 2 ? 'stormy' : move < -MOOD.trendMove ? 'falling' : move > MOOD.trendMove ? 'rising' : 'calm';
        }
        if (mood !== was) say(ctx, `${name}: market mood is now ${MOOD_TEXT[mood]}. ${mood === 'stormy' ? `Surges are often fake in a storm: I need a bigger move and bet ${Math.round(MOOD.stormSize * 100)}% of normal.` : mood === 'falling' ? `Betting ${Math.round(MOOD.downSize * 100)}% of normal against the tide.` : mood === 'rising' ? `The tide is with me: betting ${Math.round(MOOD.upSize * 100)}% of normal.` : 'Back to normal bet sizes.'}`, 'risk');
      }
      const moodSize = mood === 'stormy' ? MOOD.stormSize : mood === 'falling' ? MOOD.downSize : mood === 'rising' ? MOOD.upSize : 1;
      const moodZ = mood === 'stormy' ? MOOD.stormZ : 0;

      // Rival play: only with opponents, only late in the match.
      let rivalSize = 1;
      const st = ctx.standing;
      if (st && st.of > 1 && m.sessionTicks > 0 && m.sessionTick / m.sessionTicks >= RIVAL.lateFrom) {
        const mode = st.rank > 1 && st.gap < -RIVAL.behindBy ? 'behind' : st.rank === 1 && st.gap > RIVAL.aheadBy ? 'ahead' : '';
        rivalSize = mode === 'behind' ? RIVAL.behindSize : mode === 'ahead' ? RIVAL.aheadSize : 1;
        if (mode && mode !== lastRival) say(ctx, mode === 'behind' ? `${name}: late in the match and ${fp(st.gap)} behind the leader in ${ordinal(st.rank)} place. Taking a bit more risk: bets at ${Math.round(RIVAL.behindSize * 100)}% of normal.` : `${name}: leading by ${fp(st.gap)} late in the match. Protecting the lead: bets at ${Math.round(RIVAL.aheadSize * 100)}% of normal.`, 'risk');
        lastRival = mode;
      }

      // 2b. 0.3.47 a coin collapsing: a drop far beyond its normal noise in a few ticks, on heavy volume, still at its low.
      if (fc && held.size < cfg.maxPositions && t % 2 === 0) {
        const W = fc.windowTicks;
        for (const x of crypto) {
          if (x.tier < fc.minTier || x.tier > fc.maxTier || a.position(x.symbol) || m.quote(x.symbol).halfSpreadBps > fc.maxSpreadBps) continue;
          const key = `coin:${x.symbol}`;
          let c = noise.get(key);
          if (!c || t - c.t >= EDGE.noiseRefresh) noise.set(key, (c = { t, sig: noiseOf(indexSeries(m, [x.symbol], EDGE.noiseTicks)) }));
          const ixs = indexSeries(m, [x.symbol], W);
          if (ixs.length <= W || !(c.sig > 0)) continue;
          const k = ixs.length - 1, d = ixs[k] - ixs[k - W], z = d / (c.sig * Math.sqrt(W));
          if (z > -fc.minZ * (1 + trust(live('fall')).strict) || Math.expm1(d) > -fc.minDrop) continue;
          if (ixs[k] > Math.min(...ixs.slice(k - W)) + 1e-9) continue;
          const vols = m.candles(x.symbol, m.config.tickSeconds, 240).map((cd) => cd.volume);
          if (vols.length < 60) continue;
          const base = median(vols.slice(0, -W)), recent = vols.slice(-W).reduce((q, v) => q + v, 0) / W;
          if (!(base > 0) || recent / base < fc.minVolume) continue;
          if (short(x.symbol, fc.size, `${x.symbol} has dropped ${fp(Math.expm1(d))} in ${Math.round(W * m.config.tickSeconds)} seconds, ${Math.abs(z).toFixed(1)} times its normal move, on ${(recent / base).toFixed(1)}× its normal volume. Coins that break like that usually keep falling for a while.`, fc.trail, Math.round(fc.holdMinutes * tpm))) break;
        }
      }

      // 2c. 0.3.47 the whole market sliding steadily for several minutes (the mirror of the market climb).
      if (fc?.slide && held.size < cfg.maxPositions && t % 6 === 0 && t >= coolUntil) {
        const sl = fc.slide, L = Math.round(sl.lookMinutes * tpm);
        const lix = indexSeries(m, majors, L);
        const sig = noise.get('market')?.sig ?? 0;
        if (lix.length > L && sig > 0 && [...held.values()].filter((h) => h.short).length < sl.maxHeld) {
          const k = lix.length - 1, z = (lix[k] - lix[k - L]) / (sig * Math.sqrt(L)), mid = lix[k - (L >> 1)];
          if (z < -(sl.minZ + trust(live('fall')).strict) && mid < lix[k - L] && lix[k] < mid) {
            let n2 = 0;
            for (const s of rank(m, majors, L, 'down').slice(0, sl.picks)) if (short(s, sl.size, n2 ? `${s} is falling with it.` : `the whole market has fallen ${fp(Math.expm1(lix[k] - lix[k - L]))} over ${sl.lookMinutes} minutes, steadily, ${Math.abs(z).toFixed(1)} times its normal move.`, sl.trail, Math.round(sl.holdMinutes * tpm))) n2++;
          }
        }
      }

      // 3. Crash shield.
      if (sh.z < -cfg.zDown) {
        if (t >= coolUntil) {
          const out = a.openPositions().filter((p) => !p.short).map((p) => p.symbol).filter((s) => held.has(s));
          say(ctx, `${name}: the whole market just fell ${fp(Math.expm1(ix[n] - ix[n - sh.w]))} in ${sh.w * m.config.tickSeconds} seconds, about ${Math.abs(sh.z).toFixed(1)} times its normal move. Crash shield on: ${out.length ? 'going to cash' : 'staying in cash'} for ${cfg.coolMinutes} minutes.`, 'risk');
          for (const s of out) sellAll(s, 'crash shield.');
          // 0.3.47: and bet on the fall carrying on in the big coins falling hardest.
          if (fc?.market) {
            let n2 = 0;
            for (const s of rank(m, majors, sh.w, 'down').slice(0, fc.marketPicks ?? 2)) if (short(s, fc.marketSize ?? fc.size, n2 ? `${s} is falling with it.` : 'the whole market is crashing.', fc.marketTrail ?? fc.trail, Math.round((fc.marketHoldMinutes ?? fc.holdMinutes) * tpm))) n2++;
          }
        }
        coolUntil = t + Math.round(cfg.coolMinutes * tpm);
        reboundArmed = t;
        return;
      }

      // 4. Rebound after a deep fast drop that has turned back up.
      if (cfg.rebound && n >= EDGE.reboundTicks && t - reboundArmed < EDGE.reboundTicks * 2 && held.size < cfg.maxPositions) {
        const win = ix.slice(n - EDGE.reboundTicks);
        const hi = Math.max(...win.slice(0, win.length >> 1)), lo = Math.min(...win);
        const drop = Math.expm1(lo - hi);
        if (drop < -EDGE.reboundDrop * (1 + trust(live('rebound')).strict) && ix[n] - lo > (hi - lo) * EDGE.reboundTurn && ix[n] > ix[n - 3]) {
          const react = rank(m, tradable.map((x) => x.symbol), Math.round(EDGE.reboundTicks / 2), 'down');
          let bought = 0;
          for (const s of react.slice(0, cfg.picks)) if (buy(s, cfg.size, 'rebound', `the market dropped ${fp(drop)} fast and has started to win it back. Buying the bounce in a coin that fell hard.`)) bought++;
          if (bought) { reboundArmed = -1e9; coolUntil = -1; lastImpulse = t; }
        }
      }
      if (t < coolUntil) {
        if (t - lastScan >= 12 * 6) { lastScan = t; say(ctx, `${name}: crash shield still on for ${Math.ceil((coolUntil - t) / tpm)} more minutes. Waiting in cash.`, 'risk'); }
        return;
      }

      if (sh.z > bestZ) bestZ = sh.z;
      // 5. Market impulse: ride the coins reacting hardest.
      if (sh.z > cfg.zUp + moodZ + trust(live('impulse')).strict && t - lastImpulse > gap && held.size < cfg.maxPositions) {
        const lag = cfg.pick === 'laggards';
        const react = lag ? laggards(m, tradable.map((x) => x.symbol), sh.w) : rank(m, tradable.map((x) => x.symbol), sh.w, 'up');
        let bought = 0;
        const picks = react.slice(0, cfg.picks);
        const which = lag ? 'lagging furthest behind (they tend to catch up)' : 'reacting hardest';
        for (const s of picks) if (buy(s, cfg.size, 'impulse', bought ? `${s} is also ${lag ? 'lagging' : 'reacting hard'}, spreading the bet.` : `the whole market jumped ${fp(Math.expm1(ix[n] - ix[n - sh.w]))} in ${sh.w * m.config.tickSeconds} seconds, ${sh.z.toFixed(1)} times its normal move. Moves like that usually keep going for a while. Buying the ${picks.length > 1 ? `${picks.length} coins` : 'coin'} ${which}, starting with ${s}.`)) bought++;
        if (bought) lastImpulse = t;
      }

      // 6. Sector impulse.
      if (cfg.sector && held.size < cfg.maxPositions && t - lastImpulse > gap) {
        const bySector = new Map<Sector, string[]>();
        for (const x of crypto) if (x.tier <= 3 && x.sector !== 'Major') bySector.set(x.sector, [...(bySector.get(x.sector) ?? []), x.symbol]);
        for (const [sec, syms] of bySector) {
          if (syms.length < 3) continue;
          const z = read(m, sec, syms, Math.max(...windows));
          if (z.z > cfg.zUp + 0.5 + moodZ + trust(live('sector')).strict && z.z > sh.z + 2) {
            const pick = rank(m, syms.filter((s) => tradable.some((x) => x.symbol === s)), z.w, 'up').slice(0, Math.max(1, cfg.picks - 1));
            let bought = 0;
            for (const s of pick) if (buy(s, cfg.size, 'sector', `${sec} coins are moving together, ${z.z.toFixed(1)} times their normal move, while the rest of the market is not. Money is flowing into this sector.`)) bought++;
            if (bought) { lastImpulse = t; break; }
          }
        }
      }

      // 7. Squeeze rider: a steady, heavy-volume climb in one coin.
      if (cfg.squeeze && held.size < cfg.maxPositions && t % 3 === 0) {
        const W = EDGE.squeezeTicks;
        const mkt = n >= W ? Math.expm1(ix[n] - ix[n - W]) : 0;
        for (const x of crypto) {
          if (x.tier < cfg.squeezeMinTier || x.tier > (cfg.squeezeMaxTier ?? Math.max(cfg.maxTier, cfg.squeezeMinTier)) || a.position(x.symbol)) continue;
          if (m.quote(x.symbol).halfSpreadBps > (cfg.squeezeMaxSpreadBps ?? cfg.maxHalfSpreadBps * 1.5)) continue;
          const p = m.recentPrices(x.symbol, W + 1);
          if (p.length < W + 1) continue;
          const move = p[W] / p[0] - 1;
          if (move - mkt < EDGE.squeezeMove * (1 + trust(live('squeeze')).strict)) continue;
          const k = W / 3;
          if (!(p[k] > p[0] && p[2 * k] > p[k] && p[W] > p[2 * k] && p[W] >= Math.max(...p) * (1 - EDGE.squeezeAgainst / 3))) continue;
          const c = m.candles(x.symbol, m.config.tickSeconds, 240);
          const vols = c.map((cd) => cd.volume);
          if (vols.length < 60) continue;
          const base = median(vols.slice(0, -W)), recent = vols.slice(-W).reduce((s, v) => s + v, 0) / W;
          if (!(base > 0) || recent / base < EDGE.squeezeVolume) continue;
          // 0.3.47: a real breakout's volume keeps climbing into the latest ticks; a fake pop's volume has already levelled off.
          if (cfg.squeezeHot && vols.slice(-6).reduce((s, v) => s + v, 0) / 6 / base < cfg.squeezeHot) continue;
          if (cfg.squeezePrior && vols.slice(-W - 12, -W).reduce((s, v) => s + v, 0) / 12 / base < cfg.squeezePrior) continue;
          if (buy(x.symbol, cfg.squeezeSize ?? cfg.size, 'squeeze', `${x.symbol} has climbed ${fp(move)} over ${Math.round(W / tpm)} minutes, step after step, on ${(recent / base).toFixed(1)}× its normal volume. A steady climb like that is a squeeze, not a one-off spike.`, cfg.squeezeBoost ? { boost: cfg.squeezeBoost } : undefined)) break;
        }
      }

      // 8a. Market climb: join a steady market-wide rise.
      const td = cfg.tide;
      if (td && held.size < Math.min(td.maxHeld, cfg.maxPositions) && t % 6 === 0 && t - lastImpulse > gap) {
        const L = Math.round(td.lookMinutes * tpm);
        const lix = indexSeries(m, majors, L);
        const sig = noise.get('market')?.sig ?? 0;
        if (lix.length > L && sig > 0) {
          const k = lix.length - 1;
          const z = (lix[k] - lix[k - L]) / (sig * Math.sqrt(L));
          const mid = lix[k - (L >> 1)];
          if (z > td.minZ + moodZ + trust(live('tide')).strict && mid > lix[k - L] && lix[k] > mid) {
            const pick = rank(m, tradable.map((x) => x.symbol), L, 'up').slice(0, td.picks);
            let bought = 0;
            for (const s of pick) if (buy(s, td.size, 'tide', bought ? `${s} is also climbing with it.` : `the whole market has climbed ${fp(Math.expm1(lix[k] - lix[k - L]))} over ${td.lookMinutes} minutes, steadily, ${z.toFixed(1)} times its normal move. Rather than wait in cash for a sharp surge, I am joining the climb with a smaller bet, starting with ${s}.`, { holdTicks: Math.round(td.holdMinutes * tpm) })) bought++;
            if (bought) lastImpulse = t;
          }
        }
      }

      // 8. Trend rider: a coin climbing steadily on its own, far beyond its normal noise.
      const tc = cfg.trend;
      if (tc && held.size < cfg.maxPositions && t % 6 === 0 && t - lastTrend >= 6) {
        const L = Math.round(tc.lookMinutes * tpm);
        const mk = n >= L ? ix[n] - ix[n - L] : 0;
        const cands: { s: string; z: number; move: number; sig: number }[] = [];
        for (const x of crypto) {
          if (x.tier > tc.maxTier || a.position(x.symbol) || m.quote(x.symbol).halfSpreadBps > tc.maxSpreadBps) continue;
          const p = m.recentPrices(x.symbol, L + 1);
          if (p.length < L + 1 || !(p[0] > 0)) continue;
          let s1 = 0, s2 = 0, hi = 0;
          for (let i = 1; i <= L; i++) { const r = ln(p[i] / p[i - 1]); s1 += r; s2 += r * r; if (p[i] > hi) hi = p[i]; }
          const sig = Math.sqrt(Math.max(0, s2 / L - (s1 / L) ** 2));
          if (!(sig > 0)) continue;
          const own = ln(p[L] / p[0]) - mk * (x.sector === 'Major' ? 1 : x.beta);
          const z = own / (sig * Math.sqrt(L));
          const h = L >> 1, q = L >> 2;
          // Steady: higher at each quarter of the window and still close to its best.
          if (z < tc.minZ + trust(live('trend')).strict || !(p[q] > p[0] && p[h] > p[q] && p[L] > p[h]) || p[L] < hi * (1 - sig * Math.sqrt(L) * 0.5)) continue;
          cands.push({ s: x.symbol, z, move: p[L] / p[0] - 1, sig: sig * Math.sqrt(L) });
        }
        cands.sort((u, v) => v.z - u.z);
        let bought = 0;
        for (const c of cands.slice(0, tc.picks)) {
          const trail = Math.min(tc.trailMax, Math.max(tc.trailMin, c.sig * tc.trailSigmas));
          if (buy(c.s, tc.size, 'trend', `${c.s} has climbed ${fp(c.move)} over the last ${tc.lookMinutes} minutes on its own, step after step, about ${c.z.toFixed(1)} times its normal move. Coins on a run like that tend to keep running for a while, so I am riding it with room to breathe.`, { trail, holdTicks: Math.round(tc.holdMinutes * tpm) })) bought++;
        }
        if (bought) lastTrend = t;
      }

      // Narrate the scan now and then.
      if (t - lastScan >= 12 * 4) {
        lastScan = t;
        const open = [...held.entries()].map(([s, h]) => `${s} ${fp(m.quote(s).bid / h.peak - 1, 1)} from its best`);
        const mins = Math.max(1, Math.round((12 * 4) / tpm));
        const close = bestZ > 0 ? ` Biggest surge in the last ${mins} market minutes: ${bestZ.toFixed(1)} of the ${cfg.zUp} I need (${Math.round((bestZ / cfg.zUp) * 100)}% of the way).` : '';
        const watching = cfg.squeeze ? ' I am also watching smaller coins for a steady climb on building volume.' : '';
        say(ctx, `${name}: market mood ${mood}; move right now is ${sh.z.toFixed(1)} times normal noise (I act above ${cfg.zUp} or below −${cfg.zDown}). ${open.length ? `Riding ${open.join(', ')}.` : `No strong move yet.${close}${watching} Waiting rather than paying fees on noise.`}`);
        bestZ = 0;
      }
    },
  };
}

const ordinal = (n: number) => `${n}${n % 100 >= 11 && n % 100 <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] ?? 'th'}`;

function median(xs: number[]) {
  if (!xs.length) return 0;
  const s = [...xs].sort((a, b) => a - b);
  return s[s.length >> 1];
}

/** Coins ordered by how little they moved over the last w ticks (least first). */
function laggards(m: MarketSession, syms: string[], w: number): string[] {
  return syms
    .map((s) => { const p = m.recentPrices(s, w + 1); return { s, r: p.length > 1 ? p[p.length - 1] / p[0] - 1 : 0 }; })
    .sort((x, y) => x.r - y.r)
    .map((x) => x.s);
}

/** Coins ordered by how hard they moved over the last w ticks (most first), in the given direction. */
function rank(m: MarketSession, syms: string[], w: number, dir: 'up' | 'down'): string[] {
  return syms
    .map((s) => { const p = m.recentPrices(s, w + 1); return { s, r: p.length > 1 ? p[p.length - 1] / p[0] - 1 : 0 }; })
    .sort((x, y) => (dir === 'up' ? y.r - x.r : x.r - y.r))
    .filter((x) => (dir === 'up' ? x.r > 0 : x.r < 0))
    .map((x) => x.s);
}

/** Plain-language lines on what a model's memory says about each signal (for the Autopilot panel). */
export function describeMemory(mem: ModelMemory | null | undefined): string[] {
  if (!mem || mem.matches === 0) return ['No matches with you yet. It starts from its tested defaults and begins adjusting from its first trade.'];
  const out = [`Has played ${mem.matches} match${mem.matches === 1 ? '' : 'es'} with you. Recent matches count more than old ones.`];
  for (const k of SIGNAL_KINDS) {
    const r = mem.signals[k];
    if (r.n < 0.5) continue;
    const tr = trust(r);
    const n = Math.round(r.n), win = Math.round((r.wins / r.n) * 100), avg = r.sumR / r.n;
    const verdict = tr.mult > 1.05 ? `so it now bets ${Math.round(tr.mult * 100)}% of normal on them` : tr.mult < 0.95 ? `so it now bets only ${Math.round(tr.mult * 100)}% of normal on them${tr.strict > 0 ? ' and waits for a bigger move' : ''}` : 'not enough of an edge yet to change its bets';
    out.push(`${SIGNAL_LABEL[k][0].toUpperCase()}${SIGNAL_LABEL[k].slice(1)}: about ${n} trade${n === 1 ? '' : 's'}, ${win}% winners, ${fp(avg)} average after fees, ${verdict}.`);
  }
  if (out.length === 1) out.push('It has not found a trade it liked in those matches yet.');
  return out;
}

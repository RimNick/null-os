import type { Rng } from '../rng';
import type { MarketSession } from '../market/marketSession';
import type { PaperAccount } from '../trading/account';
import { applySkill, buyWithProtection, fp, mins, ret, say, STRATEGIES, type BotStrategy, type Persona, type ThoughtKind } from './bots';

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
  key: AutopilotModelKey;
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
};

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

/** Balancing proposals (AGENTS.md rule 9). */
export const AUTOPILOT_MODELS: Record<AutopilotModelKey, AutopilotModel> = {
  conservative: { key: 'conservative', label: 'Conservative', blurb: 'Holds the biggest coins with wide stops and only adds on clear uptrends.', strategies: ['passive', 'trend'], skill: 1, size: 0.8, k: 1.2 },
  balanced: { key: 'balanced', label: 'Balanced', blurb: 'Follows trends and buys breakouts in large coins, with stops on every trade.', strategies: ['trend', 'breakout'], skill: 0.9, size: 1, k: 1 },
  aggressive: { key: 'aggressive', label: 'Aggressive', blurb: 'Chases fast movers and buys sharp rebounds. Bigger bets, more trades.', strategies: ['momentum', 'bounceHunter'], skill: 0.75, size: 1.25, k: 0.8 },
  speculative: { key: 'speculative', label: 'Speculative', blurb: 'Bets on small, hyped coins for quick pops. Highest risk, widest spreads.', strategies: [HYPE_STRATEGY], skill: 0.6, size: 1, k: 1 },
};
export const AUTOPILOT_ORDER: AutopilotModelKey[] = ['conservative', 'balanced', 'aggressive', 'speculative'];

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
  private readonly banked = new Set<string>();
  private seenTrades: number;

  constructor(key: AutopilotModelKey, private readonly account: PaperAccount, private readonly think: (t: Omit<Thought, 'tick' | 'time'>) => void) {
    this.model = AUTOPILOT_MODELS[key];
    this.persona = { offset: 0, size: this.model.size, k: this.model.k, skill: this.model.skill };
    this.seenTrades = account.trades.length;
  }

  /** Called once per market tick, after the account has processed resting orders. */
  step(market: MarketSession, rng: Rng, tick: number, nextId: () => string) {
    // Narrate stops and targets that the account filled since the last tick.
    const trades = this.account.trades;
    for (; this.seenTrades < trades.length; this.seenTrades++) {
      const t = trades[this.seenTrades];
      if (t.closedBy === 'stop_loss') this.think({ text: `Stop-loss closed ${t.symbol}: ${signed(t.netPnl)} after fees. A planned small loss, not a big one.`, kind: 'sell' });
      else if (t.closedBy === 'take_profit') this.think({ text: `Target hit on ${t.symbol}: ${signed(t.netPnl)} after fees.`, kind: 'sell' });
    }
    const ctx = { market, account: this.account, rng, persona: this.persona, tick, nextId, think: (text: string, kind: ThoughtKind) => this.think({ text, kind }) };
    for (const s of this.model.strategies) (typeof s === 'string' ? STRATEGIES[s] : s).act(ctx);
    // Discipline layer, without the deliberate "chase" mistakes that low-skill opponents make.
    applySkill(ctx, this.banked, false);
  }
}

const signed = (n: number) => `${n >= 0 ? '+' : '−'}$${Math.abs(n).toFixed(2)}`;

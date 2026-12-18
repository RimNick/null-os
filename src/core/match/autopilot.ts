import type { Rng } from '../rng';
import type { MarketSession } from '../market/marketSession';
import type { PaperAccount } from '../trading/account';
import { applySkill, buyWithProtection, fp, mins, ret, say, STRATEGIES, type BotStrategy, type Persona, type ThoughtKind } from './bots';
import { describeStrategy, entrySignal, type EntryRule, type StrategySpec } from '../workshop/strategy';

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
};

/**
 * 0.3.18: what the player asks the Autopilot to run: a premade model, or one of their own Workshop strategies
 * (sent in full, so it works the same offline and on the online server). Serializable: stored in the action log.
 */
export type AutopilotChoice = AutopilotModelKey | StrategySpec;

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

/** A premade model, or a Workshop strategy turned into a model. Null when the choice is not valid. */
export function resolveAutopilot(choice: AutopilotChoice): AutopilotModel | null {
  if (typeof choice === 'string') return AUTOPILOT_MODELS[choice as AutopilotModelKey] ?? null;
  const spec = sanitizeSpec(choice);
  if (!spec) return null;
  return { key: `custom:${spec.id}`, label: spec.name, blurb: `Your Workshop strategy. ${describeStrategy(spec).join(' ')}`, strategies: [workshopStrategy(spec)], skill: 1, size: 1, k: 1, discipline: false };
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
  else if (u?.kind === 'list' && Array.isArray(u.symbols)) {
    const symbols = u.symbols.filter((x): x is string => typeof x === 'string').map((x) => x.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 20)).filter(Boolean).slice(0, 30);
    if (!symbols.length) return null; universe = { kind: 'list', symbols };
  } else return null;
  const e = r.entry as Record<string, unknown> | undefined;
  let entry: EntryRule;
  if (e?.kind === 'momentum' || e?.kind === 'dip') { const m = num(e.minutes, 1, 240), p = num(e.pct, 0.05, 50); if (m === null || p === null) return null; entry = { kind: e.kind, minutes: m, pct: p }; }
  else if (e?.kind === 'breakout') { const m = num(e.minutes, 1, 240); if (m === null) return null; entry = { kind: 'breakout', minutes: m }; }
  else if (e?.kind === 'trend') { const f = num(e.fast, 1, 120), sl = num(e.slow, 2, 240); if (f === null || sl === null || f >= sl) return null; entry = { kind: 'trend', fast: f, slow: sl }; }
  else return null;
  const size = num(r.size, 0.01, 1), maxPositions = num(r.maxPositions, 1, 10, true), every = num(r.checkEveryMinutes, 0.5, 60);
  const stopPct = optNum(r.stopPct, 0.1, 50), takeProfitPct = optNum(r.takeProfitPct, 0.1, 200), maxHoldMinutes = optNum(r.maxHoldMinutes, 1, 600);
  if (size === null || maxPositions === null || every === null || stopPct === undefined || takeProfitPct === undefined || maxHoldMinutes === undefined) return null;
  return { id, name, universe, entry, size, maxPositions, stopPct, takeProfitPct, maxHoldMinutes, checkEveryMinutes: every };
}

/**
 * A Workshop strategy as a live model: the same rules as its backtest (workshop/strategy.ts backtestOnce),
 * applied tick by tick to the player's account, explaining each check.
 */
export function workshopStrategy(spec: StrategySpec): BotStrategy {
  const opened = new Map<string, number>();
  let symbols: string[] | null = null;
  return {
    key: `custom:${spec.id}`, label: spec.name,
    act(ctx) {
      const { market: m, account: a } = ctx;
      const tpm = 60 / m.config.tickSeconds;
      symbols ??= spec.universe.kind === 'top'
        ? [...m.assets].filter((x) => !x.assetClass).sort((x, y) => x.tier - y.tier || m.stats(y.symbol).marketCap - m.stats(x.symbol).marketCap).slice(0, spec.universe.count).map((x) => x.symbol)
        : spec.universe.symbols.filter((x) => m.hasAsset(x));
      for (const s of [...opened.keys()]) if (!a.position(s)) opened.delete(s);
      if (spec.maxHoldMinutes !== null) {
        for (const [s, t] of opened) {
          if (m.sessionTick - t < spec.maxHoldMinutes * tpm) continue;
          for (const o of a.openOrders()) if (o.symbol === s && o.side === 'sell') a.cancel(o.id);
          const p = a.position(s);
          if (p && a.submit({ clientOrderId: ctx.nextId(), symbol: s, side: 'sell', type: 'market', quantity: p.quantity }).ok) say(ctx, `${spec.name}: held ${s} for ${spec.maxHoldMinutes} minutes, my time limit. Selling.`, 'sell');
          opened.delete(s);
        }
      }
      const every = Math.max(1, Math.round(spec.checkEveryMinutes * tpm));
      if (m.sessionTick % every !== 0) return;
      if (!symbols.length) { say(ctx, `${spec.name}: none of my coins trade in this market. Nothing to do.`); return; }
      if (opened.size >= spec.maxPositions) { say(ctx, `${spec.name}: holding ${opened.size} of my ${spec.maxPositions} positions. Waiting for one to close.`); return; }
      let fired = 0;
      for (const s of symbols) {
        if (opened.size >= spec.maxPositions) break;
        if (a.position(s) || !entrySignal(m, s, spec.entry, tpm)) continue;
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
  private readonly banked = new Set<string>();
  private seenTrades: number;

  constructor(model: AutopilotModel, private readonly account: PaperAccount, private readonly think: (t: Omit<Thought, 'tick' | 'time'>) => void) {
    this.model = model;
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
    if (this.model.discipline !== false) applySkill(ctx, this.banked, false);
  }
}

const signed = (n: number) => `${n >= 0 ? '+' : '−'}$${Math.abs(n).toFixed(2)}`;

import { createRng } from '../rng';
import type { MatchConfig } from '../config';
import { buildUniverse, type Asset } from '../market/assets';
import { SimulatedMarketSession } from '../market/session';
import type { Headline, MarketEventType, RevealedEvent } from '../market/types';
import { PaperAccount } from '../trading/account';
import type { CompletedTrade, OrderRequest, SubmitResult } from '../trading/types';
import { computeMetrics, type PerformanceMetrics } from '../scoring/metrics';
import { calculateLp, DEFAULT_LP_CONFIG, type LpConfig, type LpResult } from '../scoring/lp';
import { classifyTrade, DEFAULT_TIER_CONFIG, type TierConfig, type TradeTier } from '../scoring/tiers';
import { BOT_ROSTER, makePersona, STRATEGIES, type BotStrategy, type Persona } from './bots';

export type MatchFormat = 'solo' | 'duo' | 'trio' | 'five';
export const FORMATS: Record<MatchFormat, { label: string; teams: number; teamSize: number; description: string }> = {
  solo: { label: 'Solo', teams: 8, teamSize: 1, description: 'Eight individual competitors' },
  duo: { label: 'Duo', teams: 4, teamSize: 2, description: 'Four teams of two' },
  trio: { label: 'Trio', teams: 4, teamSize: 3, description: 'Four teams of three' },
  five: { label: '5v5', teams: 2, teamSize: 5, description: 'Two teams of five' },
};

export type MatchPhase = 'prep' | 'live' | 'settled';

export type Competitor = {
  id: string;
  name: string;
  isPlayer: boolean;
  /** Every non-player competitor in the local prototype is a simulated bot. */
  isBot: boolean;
  strategy?: BotStrategy;
  teamId: number;
  account: PaperAccount;
  equityCurve: number[];
  exposureCurve: number[];
};

export type PlayerAction =
  | { tick: number; kind: 'submit'; request: OrderRequest }
  | { tick: number; kind: 'cancel'; orderId: string };

export type MatchSetup = {
  seed: string;
  format: MatchFormat;
  config: MatchConfig;
  playerName: string;
  /** Names of party members. In the local prototype they are controlled by simulated strategies. */
  partyNames?: string[];
  lpConfig?: LpConfig;
  tierConfig?: TierConfig;
  universe?: Asset[];
};

export type CompetitorResult = {
  id: string; name: string; isPlayer: boolean; isBot: boolean; teamId: number; strategy?: string;
  metrics: PerformanceMetrics; placement: number; trades: CompletedTrade[];
};
export type TeamResult = { teamId: number; name: string; memberIds: string[]; score: number; placement: number };
export type TradeWithTier = CompletedTrade & { tier: TradeTier };

export type MatchResult = {
  seed: string;
  format: MatchFormat;
  simulated: true;
  competitors: CompetitorResult[];
  teams: TeamResult[];
  player: Omit<CompetitorResult, 'trades'> & { lp: LpResult; trades: TradeWithTier[]; teamPlacement: number | null };
  victory: boolean;
  playerEquityCurve: number[];
  playerExposureCurve: number[];
  events: Array<RevealedEvent & { type: MarketEventType; title: string }>;
  settledTick: number;
};

export const TEAM_NAMES = ['Team Null', 'Kevin & Associates', 'Bank of Mordor', 'The Grand Exchange', 'Adeptus Economus', 'Bank of Noxus', "Kevin's Former Employees", 'Signal Room'];

/**
 * Local match controller (NULL Core). In production this logic runs on NULL Cloud
 * (server-authoritative); the client would only send OrderRequests and receive state.
 *
 * Determinism: seed + player action log fully determines the match, which enables
 * crash recovery (replay) and is the foundation for server-side verification.
 */
export class LocalMatch {
  readonly setup: MatchSetup;
  readonly market: SimulatedMarketSession;
  readonly competitors: Competitor[];
  readonly player: Competitor;
  readonly actions: PlayerAction[] = [];
  phase: MatchPhase = 'prep';
  prepElapsedMs = 0;
  liveElapsedMs = 0;
  result: MatchResult | null = null;
  private botSeq = 0;
  private botRngs = new Map<string, ReturnType<typeof createRng>>();
  private personas = new Map<string, Persona>();
  private readonly tickRealMs: number;
  onHeadlines?: (h: Headline[]) => void;
  onTick?: () => void;

  constructor(setup: MatchSetup) {
    this.setup = setup;
    const cfg = setup.config;
    this.market = new SimulatedMarketSession(setup.seed, setup.universe ?? buildUniverse(), cfg.market, cfg.execution);
    this.tickRealMs = (cfg.market.tickSeconds * 1000) / cfg.acceleration;
    const fmt = FORMATS[setup.format];
    const rng = createRng(`roster:${setup.seed}`);
    const party0 = new Set(setup.partyNames ?? []);
    const roster = BOT_ROSTER.filter((b) => !party0.has(b.name) && b.name !== setup.playerName);
    for (let i = roster.length - 1; i > 0; i--) {
      const j = Math.floor(rng.next() * (i + 1));
      [roster[i], roster[j]] = [roster[j], roster[i]];
    }
    const strategyKeys = Object.keys(STRATEGIES).filter((k) => k !== 'idle');
    this.competitors = [];
    let rosterIdx = 0;
    const party = setup.partyNames ?? [];
    for (let team = 0; team < fmt.teams; team++) {
      for (let slot = 0; slot < fmt.teamSize; slot++) {
        const isPlayer = team === 0 && slot === 0;
        const id = isPlayer ? 'player' : `c${team}-${slot}`;
        let name: string;
        let strategy: BotStrategy | undefined;
        if (isPlayer) name = setup.playerName;
        else {
          const r = roster[rosterIdx++ % roster.length];
          name = team === 0 && party[slot - 1] ? party[slot - 1] : r.name;
          strategy = STRATEGIES[team === 0 && party[slot - 1] ? strategyKeys[(slot + team) % strategyKeys.length] : r.strategy];
        }
        const account = new PaperAccount(id, cfg.startingCapital, this.market, cfg.execution);
        this.competitors.push({ id, name, isPlayer, isBot: !isPlayer, strategy, teamId: team, account, equityCurve: [cfg.startingCapital], exposureCurve: [0] });
        if (!isPlayer) this.botRngs.set(id, createRng(`bot:${setup.seed}:${id}`));
      }
    }
    this.player = this.competitors[0];
  }

  get config() {
    return this.setup.config;
  }
  get prepRemainingMs() {
    return Math.max(0, this.config.prepSeconds * 1000 - this.prepElapsedMs);
  }
  get liveRemainingMs() {
    return Math.max(0, this.config.matchSeconds * 1000 - this.liveElapsedMs);
  }
  get inFinalPhase() {
    return this.phase === 'live' && this.liveRemainingMs <= this.config.finalPhaseSeconds * 1000;
  }
  teamName(teamId: number) {
    return this.setup.format === 'solo' ? this.competitors.find((c) => c.teamId === teamId)!.name : TEAM_NAMES[teamId % TEAM_NAMES.length];
  }

  /** Advance the match clock by real elapsed milliseconds. */
  update(dtMs: number) {
    if (this.phase === 'settled') return;
    if (this.phase === 'prep') {
      this.prepElapsedMs += dtMs;
      if (this.prepElapsedMs < this.config.prepSeconds * 1000) return;
      dtMs = this.prepElapsedMs - this.config.prepSeconds * 1000;
      this.prepElapsedMs = this.config.prepSeconds * 1000;
      this.phase = 'live';
    }
    this.liveElapsedMs = Math.min(this.config.matchSeconds * 1000, this.liveElapsedMs + dtMs);
    const targetTick = Math.min(this.market.sessionTicks, Math.floor(this.liveElapsedMs / this.tickRealMs));
    while (this.market.sessionTick < targetTick && !this.market.isFinished) this.stepTick();
    if (this.liveRemainingMs <= 0) {
      while (!this.market.isFinished) this.stepTick();
      this.settle();
    }
  }

  /** Skip preparation (player chose "Ready"). Only allowed in local matches. */
  skipPrep() {
    if (this.phase === 'prep') this.update(this.prepRemainingMs);
  }

  private stepTick(replayActions?: PlayerAction[]) {
    const headlines = this.market.advance();
    for (const c of this.competitors) c.account.processTick();
    const tick = this.market.tickIndex;
    for (const c of this.competitors) {
      if (!c.strategy) continue;
      let rng = this.botRngs.get(c.id);
      if (!rng) this.botRngs.set(c.id, (rng = createRng(`bot:${this.setup.seed}:${c.id}`)));
      let persona = this.personas.get(c.id);
      if (!persona) this.personas.set(c.id, (persona = makePersona(createRng(`persona:${this.setup.seed}:${c.id}`))));
      c.strategy.act({ market: this.market, account: c.account, rng, persona, tick, nextId: () => `${c.id}-b${++this.botSeq}` });
    }
    if (replayActions) for (const a of replayActions) if (a.tick === tick) this.applyAction(a);
    for (const c of this.competitors) {
      const eq = c.account.equity();
      c.equityCurve.push(eq);
      c.exposureCurve.push(eq > 0 ? c.account.positionValue() / eq : 0);
    }
    if (headlines.length) this.onHeadlines?.(headlines);
    this.onTick?.();
  }

  private applyAction(a: PlayerAction): SubmitResult | boolean {
    if (a.kind === 'submit') return this.player.account.submit(a.request);
    return this.player.account.cancel(a.orderId);
  }

  submitOrder(request: OrderRequest): SubmitResult {
    if (this.phase !== 'live') return { ok: false, error: this.phase === 'prep' ? 'Trading opens when the preparation phase ends.' : 'The match has ended.' };
    const action: PlayerAction = { tick: this.market.tickIndex, kind: 'submit', request };
    const res = this.applyAction(action) as SubmitResult;
    if (res.ok || !res.error.startsWith('Duplicate')) this.actions.push(action);
    return res;
  }

  cancelOrder(orderId: string): boolean {
    if (this.phase !== 'live') return false;
    const action: PlayerAction = { tick: this.market.tickIndex, kind: 'cancel', orderId };
    const ok = this.applyAction(action) as boolean;
    if (ok) this.actions.push(action);
    return ok;
  }

  /** Deterministic settlement. */
  settle(): MatchResult {
    if (this.result) return this.result;
    for (const c of this.competitors) c.account.settle();
    const cfg = this.config;
    const results: CompetitorResult[] = this.competitors.map((c) => ({
      id: c.id, name: c.name, isPlayer: c.isPlayer, isBot: c.isBot, teamId: c.teamId, strategy: c.strategy?.label,
      trades: [...c.account.trades],
      placement: 0,
      metrics: computeMetrics({
        startingCapital: cfg.startingCapital, equityCurve: c.equityCurve, exposureCurve: c.exposureCurve, trades: c.account.trades,
        feesPaid: c.account.feesPaid, slippagePaid: c.account.slippagePaid, finalEquity: c.account.equity(),
      }),
    }));
    const order = [...results].sort((a, b) => b.metrics.netReturn - a.metrics.netReturn || a.metrics.maxDrawdown - b.metrics.maxDrawdown || a.id.localeCompare(b.id));
    order.forEach((r, i) => (r.placement = i + 1));
    const fmt = FORMATS[this.setup.format];
    const teams: TeamResult[] = [];
    for (let t = 0; t < fmt.teams; t++) {
      const members = results.filter((r) => r.teamId === t);
      teams.push({ teamId: t, name: this.teamName(t), memberIds: members.map((m) => m.id), score: members.reduce((a, m) => a + m.metrics.netReturn, 0) / members.length, placement: 0 });
    }
    [...teams].sort((a, b) => b.score - a.score || a.teamId - b.teamId).forEach((t, i) => (t.placement = i + 1));
    const p = results[0];
    const isSolo = this.setup.format === 'solo';
    const teamPlacement = isSolo ? null : teams[0].placement;
    const lp = calculateLp({ metrics: p.metrics, trades: p.trades, placement: p.placement, competitors: results.length, teamPlacement, teams: isSolo ? null : teams.length }, this.setup.lpConfig ?? DEFAULT_LP_CONFIG);
    const tierCfg = this.setup.tierConfig ?? DEFAULT_TIER_CONFIG;
    const titles = new Map(this.market.headlines().map((h) => [h.id, h.title]));
    this.phase = 'settled';
    this.result = {
      seed: this.setup.seed,
      format: this.setup.format,
      simulated: true,
      competitors: results,
      teams,
      player: { ...p, lp, trades: p.trades.map((t) => ({ ...t, tier: classifyTrade(t, tierCfg) })), teamPlacement },
      // PROPOSED victory rule (pending decision): solo = top half; team formats = first place.
      victory: isSolo ? p.placement <= results.length / 2 : teams[0].placement === 1,
      playerEquityCurve: [...this.player.equityCurve, this.player.account.equity()],
      playerExposureCurve: [...this.player.exposureCurve],
      events: this.market.reviewAnnotations().filter((e) => e.tickIndex >= this.market.historyTicks).map((e) => ({ ...e, title: titles.get(e.headlineId) ?? '' })),
      settledTick: this.market.tickIndex,
    };
    return this.result;
  }

  /** Rebuild a match from its seed and player action log up to a live elapsed time (crash recovery). */
  static replay(setup: MatchSetup, actions: PlayerAction[], liveElapsedMs: number): LocalMatch {
    const m = new LocalMatch(setup);
    m.prepElapsedMs = setup.config.prepSeconds * 1000;
    m.phase = 'live';
    const target = Math.min(m.market.sessionTicks, Math.floor(liveElapsedMs / m.tickRealMs));
    // Actions placed at the session-open tick (before any live tick) are applied first.
    for (const a of actions) if (a.tick === m.market.tickIndex) m.applyAction(a);
    while (m.market.sessionTick < target && !m.market.isFinished) m.stepTick(actions);
    m.actions.push(...actions.filter((a) => a.tick <= m.market.tickIndex));
    m.liveElapsedMs = liveElapsedMs;
    return m;
  }
}

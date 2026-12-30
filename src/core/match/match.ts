import type { FinishPair } from '../cosmetics/finish-items';
import { createRng } from '../rng';
import { tradeRulesFor, type MatchConfig, type TradeRules } from '../config';
import { buildUniverse, type Asset } from '../market/assets';
import { SimulatedMarketSession } from '../market/session';
import type { Headline, MarketEventType, RevealedEvent } from '../market/types';
import type { MarketSession } from '../market/marketSession';
import type { DataProvenance } from '../data/types';
import { PaperAccount } from '../trading/account';
import type { CompletedTrade, OrderRequest, SubmitResult } from '../trading/types';
import { computeMetrics, type PerformanceMetrics } from '../scoring/metrics';
import { calculateLp, DEFAULT_LP_CONFIG, type LpConfig, type LpResult } from '../scoring/lp';
import { classifyTrade, DEFAULT_TIER_CONFIG, type TierConfig, type TradeTier } from '../scoring/tiers';
import type { BossDef } from '../boss/bosses';
import { judgeBoss, type CheckResult } from '../boss/objective';
import { applySkill, BOT_ROSTER, makePersona, STRATEGIES, type BotStrategy, type Persona } from './bots';
import { knocksOutAt, lastOf, nextKnockoutMs, ticksOf, type Out } from './standing';
import { BountyTracker, type BountyClaim, type BountyView } from './bounty';
import { HuntTracker } from './hunts';
import { autopilotCut } from '../season/season';
import { pilotOrderId, pilotProfit } from './pilot-share';
import { AutopilotRunner, resolveAutopilot, THOUGHT_LIMIT, type AutopilotChoice, type Thought } from './autopilot';
import type { ModelMemory } from './edge';
import { BotEmoter, EmoteLimiter, type EmoteId } from './emotes';
import { potNow, potResult, type Pot, type PotResult } from './pot';
import { tuneRules, type MatchTuning } from './tuning';
import { drawTwist, introMsOf, twistById, twistScript, type TwistDef, type TwistId } from './twists';

export type MatchFormat = 'solo' | 'duel' | 'twos' | 'duo' | 'trio' | 'five';
export const FORMATS: Record<MatchFormat, { label: string; teams: number; teamSize: number; description: string }> = {
  solo: { label: 'Solo', teams: 8, teamSize: 1, description: 'Eight individual competitors' },
  duel: { label: '1v1', teams: 2, teamSize: 1, description: 'Head to head, one on one' },
  twos: { label: '2v2', teams: 2, teamSize: 2, description: 'Two teams of two' },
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
  /** 0.3.34: avatar code when the player has one (display only). */
  avatar?: string;
  /** 0.3.38: win and loss animations (display only). */
  finish?: FinishPair;
};

export type PlayerAction =
  | { tick: number; kind: 'submit'; request: OrderRequest }
  | { tick: number; kind: 'cancel'; orderId: string }
  /** 0.3.16: switch the player's Autopilot (null = off): a premade model key or, from 0.3.18, a Workshop strategy. */
  | { tick: number; kind: 'autopilot'; model: AutopilotChoice | null };

export type MatchSetup = {
  seed: string;
  format: MatchFormat;
  config: MatchConfig;
  playerName: string;
  /** 0.3.34: the player's avatar code (display only). */
  playerAvatar?: string;
  /** Names of party members. In the local prototype they are controlled by simulated strategies. */
  partyNames?: string[];
  /** Rematch: draw the opponents from this seed instead of `seed`, so the same bots return on a new market. */
  rosterSeed?: string;
  lpConfig?: LpConfig;
  tierConfig?: TierConfig;
  universe?: Asset[];
  /**
   * Market source. Omitted = synthetic simulator built from `seed`. A factory lets
   * historical replays (or any future provider) plug in without touching match logic.
   * Must be deterministic: calling it twice yields identical sessions (crash recovery).
   */
  marketFactory?: (config: MatchConfig) => MarketSession;
  /** 0.3.8: average skill of simulated opponents, 0..1 (default 0.5). The client scales it with the player's rank. */
  botSkill?: number;
  /** Serializable description of the market source, stored with recovery snapshots and results. */
  marketSource?: MarketSourceRef;
  /**
   * 'ranked' (default): a competitive match against the format's opponents.
   * 'personal': Personal Trading, the player alone on the market. Never affects LP or rank.
   */
  mode?: MatchMode;
  /** Winner Takes All: what every trader puts in from their Seasonal Bank. */
  stake?: number;
  /** Boss Battles (mode 'boss'): the boss's scripted market, objective and optional rival. Synthetic market only. */
  boss?: BossDef;
  /** Casual only: play this scenario instead of the one the seed draws, or none (null). For tests and tuning. */
  twist?: TwistId | null;
  /** Online: what the admin panel changed for this match. Never set in ranked, or offline. */
  tuning?: MatchTuning;
};

/** 'custom' (0.3.6): a custom-lobby match. Plays exactly like ranked but never touches LP, rank or the Seasonal Bank. */
/**
 * 'casual' (0.3.18): the same queue, opponents and Seasonal Bank as ranked, but no LP or rank change, and the
 * Autopilot (premade models and Workshop strategies) is allowed.
 */
/** 'standing' (0.3.40): Last Trader Standing. Casual's rules (bank, no LP, Autopilot), Solo only, last place knocked out on a clock.
 * 'bots': an instant match on this device where every other seat is a simulated opponent. Same limits as 'custom': no LP, rank or Seasonal Bank. */
/** 'winner' (0.3.52): Winner Takes All. Solo only, no LP and no Autopilot. The Seasonal Bank moves by the pot (pot.ts), never by the match profit. */
export type MatchMode = 'ranked' | 'casual' | 'standing' | 'winner' | 'personal' | 'custom' | 'boss' | 'bots';

/** Serializable reference to where a match's market comes from. */
export type MarketSourceRef = { kind: 'synthetic' } | { kind: 'historical'; packId: string };

export type CompetitorResult = {
  id: string; name: string; isPlayer: boolean; isBot: boolean; teamId: number; strategy?: string; /** 0.3.34 */ avatar?: string; /** 0.3.38 */ finish?: FinishPair;
  metrics: PerformanceMetrics; placement: number; trades: CompletedTrade[];
  /** 0.3.40: bounties collected in this match (part of the final money). Absent = none. */
  bounty?: number;
  /** 0.3.40 Last Trader Standing: the market tick at which they were knocked out. */
  outTick?: number;
};
export type TeamResult = { teamId: number; name: string; memberIds: string[]; score: number; placement: number };
export type TradeWithTier = CompletedTrade & { tier: TradeTier };

export type MatchResult = {
  seed: string;
  format: MatchFormat;
  /** Absent before 0.3.4 (ranked). */
  mode?: MatchMode;
  /** 0.3.16: Autopilot models that traded for the player in this match (casual modes only). Absent = none. */
  autopilot?: string[];
  /** Paper trading only: always true. */
  paperTrading: true;
  /** true when prices were generated by the simulator; false for genuine historical data. */
  simulated: boolean;
  provenance: DataProvenance;
  marketSource: MarketSourceRef;
  competitors: CompetitorResult[];
  teams: TeamResult[];
  player: Omit<CompetitorResult, 'trades'> & { lp: LpResult; trades: TradeWithTier[]; teamPlacement: number | null };
  victory: boolean;
  playerEquityCurve: number[];
  playerExposureCurve: number[];
  events: Array<RevealedEvent & { type: MarketEventType; title: string }>;
  settledTick: number;
  /** The player left the match early from the in-game menu (always a defeat, last place). */
  forfeited?: true;
  /** 0.3.30: an online match left while it was still running: standings are as of that moment, not final. */
  midMatch?: true;
  /**
   * 0.3.30 Casual team modes: paper money given back to the Seasonal Bank because a teammate left this losing team
   * short (LpConfig.shortHanded, the same share as the ranked LP relief). The match's own profit is unchanged.
   */
  bankRelief?: number;
  /** Net result of the trades the Autopilot opened, and the part of that profit kept off the Seasonal Bank (only where the bank counts). */
  autopilotProfit?: number;
  autopilotCut?: number;
  /** Winner Takes All: the pot, and what it did to this player's Seasonal Bank. */
  pot?: PotResult;
  /** Boss Battles only: which boss, whether it was beaten, and each objective. */
  /** Casual: the scenario this match was played under. */
  twist?: TwistId;
  boss?: { id: string; name: string; trophy: string; won: boolean; checks: CheckResult[] };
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
  readonly market: MarketSession;
  readonly competitors: Competitor[];
  readonly player: Competitor;
  readonly actions: PlayerAction[] = [];
  phase: MatchPhase = 'prep';
  /** Below zero while the scenario's opening plays: preparation starts at 0. */
  prepElapsedMs = 0;
  liveElapsedMs = 0;
  result: MatchResult | null = null;
  private botSeq = 0;
  private botRngs = new Map<string, ReturnType<typeof createRng>>();
  private personas = new Map<string, Persona>();
  private banked = new Map<string, Set<string>>();
  readonly tickRealMs: number;
  /** 0.3.40 Last Trader Standing: who is out, in the order they went. */
  readonly outs: Out[] = [];
  /** Ticks each trader has been in the market this round. */
  private inMarket = new Map<string, number>();
  private readonly bounties: BountyTracker | null;
  private readonly hunts: HuntTracker | null;
  /** 0.3.40: shorts and boosts, the same for every seat. */
  readonly rules: TradeRules;
  /** Casual on the practice market: the scenario everyone plays under (see twists.ts). */
  readonly twist: TwistDef | null;
  /** The setup's config with the scenario applied. */
  readonly config: MatchConfig;
  /** Trailing stops are offered (always here; an older online server does not know them). */
  readonly trailing: boolean = true;
  onHeadlines?: (h: Headline[]) => void;
  onTick?: () => void;
  /** Someone in the match used an emote (the player, or a bot). For show only. */
  onEmote?: (id: string, emote: EmoteId) => void;
  private readonly emoteLimit = new EmoteLimiter();
  private readonly botEmoter: BotEmoter;
  /** 0.3.16 Autopilot, per seat (0.3.18: the online server runs one for each human who turns it on). */
  private pilots = new Map<string, { runner: AutopilotRunner | null; thoughts: Thought[]; added: number; used: Set<string>; seq: number; rng: ReturnType<typeof createRng> | null; learned: Map<string, ModelMemory> }>();

  /** The twist and the final rules a setup leads to. */
  private static plan(setup: MatchSetup) {
    // Real price history is never altered, so scenarios need the practice market.
    const twist = setup.mode !== 'casual' || setup.marketFactory || setup.twist === null ? null : twistById(setup.twist) ?? drawTwist(setup.seed, setup.tuning?.twistsOff);
    const base = twist?.config?.(setup.config) ?? setup.config;
    // Winner Takes All: the stake is the money everyone trades with.
    return { twist, config: setup.mode === 'winner' && setup.stake ? { ...base, startingCapital: setup.stake } : base };
  }
  /** What the practice market of a setup is made from. */
  private static marketParts(setup: MatchSetup) {
    const { twist, config } = LocalMatch.plan(setup), universe = setup.universe ?? buildUniverse();
    return [setup.seed, universe, config.market, config.execution, setup.boss?.scenario ?? (twist ? twistScript(twist, setup.seed, universe, config.matchSeconds) : undefined)] as const;
  }
  /** The same match as `new LocalMatch(setup)`, but the screen keeps moving while its market is made. `pause` lets the screen draw. */
  static async prepare(setup: MatchSetup, pause: () => Promise<void>): Promise<LocalMatch> {
    return new LocalMatch(setup, setup.marketFactory ? undefined : await SimulatedMarketSession.inPieces(pause, ...LocalMatch.marketParts(setup)));
  }

  /** `market` is for `prepare` only: the practice market of this same setup, already made. */
  constructor(setup: MatchSetup, market?: MarketSession) {
    this.setup = setup;
    const { twist, config: cfg } = LocalMatch.plan(setup);
    this.twist = twist;
    this.config = cfg;
    this.prepElapsedMs = -introMsOf(this.twist);
    this.botEmoter = new BotEmoter(setup.seed, cfg.startingCapital);
    const rules = this.twist?.rules ?? tradeRulesFor(setup.mode ?? 'ranked');
    this.rules = setup.tuning ? tuneRules(rules, setup.tuning) : rules;
    this.market = setup.marketFactory ? setup.marketFactory(cfg) : market ?? new SimulatedMarketSession(...LocalMatch.marketParts(setup));
    this.tickRealMs = (this.market.config.tickSeconds * 1000) / cfg.acceleration;
    this.bounties = cfg.bounty ? new BountyTracker(cfg, this.market.sessionTicks) : null;
    this.hunts = cfg.bounty ? new HuntTracker(cfg, this.market.sessionTicks, setup.seed) : null;
    const fmt = FORMATS[setup.format];
    const rng = createRng(`roster:${setup.rosterSeed ?? setup.seed}`);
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
    const personal = setup.mode === 'personal' || setup.mode === 'boss';
    for (let team = 0; team < (personal ? 1 : fmt.teams); team++) {
      for (let slot = 0; slot < (personal ? 1 : fmt.teamSize); slot++) {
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
        const account = new PaperAccount(id, cfg.startingCapital, this.market, cfg.execution, this.rules);
        this.competitors.push({ id, name, isPlayer, isBot: !isPlayer, strategy, teamId: team, account, equityCurve: [cfg.startingCapital], exposureCurve: [0], ...(isPlayer && setup.playerAvatar ? { avatar: setup.playerAvatar } : {}) });
        if (!isPlayer) this.botRngs.set(id, createRng(`bot:${setup.seed}:${id}`));
      }
    }
    // Boss Battles: a rival (Kevin) trades his own $10,000 on his own team.
    if (setup.mode === 'boss' && setup.boss?.rival) {
      const id = 'boss';
      const account = new PaperAccount(id, cfg.startingCapital, this.market, cfg.execution, this.rules);
      this.competitors.push({ id, name: setup.boss.rival.name, isPlayer: false, isBot: true, strategy: setup.boss.rival.strategy, teamId: 1, account, equityCurve: [cfg.startingCapital], exposureCurve: [0] });
      this.botRngs.set(id, createRng(`bot:${setup.seed}:${id}`));
    }
    this.player = this.competitors[0];
  }

  /** Number of teams actually seated (personal and boss modes seat fewer than the format's full count). */
  get teamCount() {
    return this.mode === 'personal' ? 1 : this.mode === 'boss' ? new Set(this.competitors.map((c) => c.teamId)).size : FORMATS[this.setup.format].teams;
  }

  get mode(): MatchMode {
    return this.setup.mode ?? 'ranked';
  }
  get prepRemainingMs() {
    return Math.max(0, this.config.prepSeconds * 1000 - this.prepElapsedMs);
  }
  /** Real time left of the scenario's opening (0 when it is over or there is none). */
  get introRemainingMs() {
    return this.phase === 'prep' ? Math.max(0, -this.prepElapsedMs) : 0;
  }
  /** Local matches only: the player skipped the opening. */
  skipIntro() {
    this.prepElapsedMs = Math.max(0, this.prepElapsedMs);
  }
  get liveRemainingMs() {
    return Math.max(0, this.config.matchSeconds * 1000 - this.liveElapsedMs);
  }
  get inFinalPhase() {
    return this.phase === 'live' && this.liveRemainingMs <= this.config.finalPhaseSeconds * 1000;
  }
  teamName(teamId: number) {
    return FORMATS[this.setup.format].teamSize === 1 ? this.competitors.find((c) => c.teamId === teamId)!.name : TEAM_NAMES[teamId % TEAM_NAMES.length];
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
    while (this.market.sessionTick < targetTick && !this.over) this.stepTick();
    if (this.liveRemainingMs <= 0 || this.oneLeft) {
      while (!this.over) this.stepTick();
      this.settle();
    }
  }

  // ---------------------------------------------------------------- 0.3.40 Last Trader Standing and the bounty
  isOut(id: string) { return this.outs.some((o) => o.id === id); }
  /** Everyone still playing: not knocked out and not gone. */
  private get playing() { return this.competitors.filter((c) => !this.isOut(c.id) && !this.left.has(c.id)); }
  private get oneLeft() { return !!this.config.knockout && this.playing.length <= 1; }
  private get over() { return this.market.isFinished || this.oneLeft; }
  get nextOutMs(): number | null { return this.phase === 'settled' ? null : nextKnockoutMs(this.config, this.liveElapsedMs, this.playing.length); }
  /** Traders who have not traded enough this round: they would go out first. */
  get sittingOut(): string[] {
    const k = this.config.knockout;
    if (!k) return [];
    const need = ticksOf(this.config, k.tradeSeconds);
    return this.playing.filter((c) => (this.inMarket.get(c.id) ?? 0) < need).map((c) => c.id);
  }
  /** Winner Takes All: everyone's money as it is now. What a player who left had stays in it. */
  get pot(): Pot | null {
    if (this.mode !== 'winner' || !this.setup.stake) return null;
    return potNow(this.setup.stake, this.competitors.map((c) => ({ isBot: c.isBot, money: c.account.equity() })));
  }
  get bounty(): BountyView | null { return this.bounties ? { ...this.bounties.view(), ...this.hunts!.view() } : null; }

  /** Out of the match: orders cancelled, everything sold, the place fixed. They keep the money they have left. */
  private knockOut(c: Competitor) {
    this.outs.push({ id: c.id, place: this.playing.length, tick: this.market.tickIndex });
    const p = this.pilots.get(c.id);
    if (p?.runner) { const l = p.runner.learned(); if (l) p.learned.set(p.runner.model.key, l); p.runner = null; }
    c.account.settle();
  }
  private order() { return this.playing.map((c) => ({ id: c.id, teamId: c.teamId, equity: c.account.equity(), bonus: c.account.bonus, trades: c.account.trades })).sort((a, b) => b.equity - a.equity || a.id.localeCompare(b.id)); }
  private pay(claim: Pick<BountyClaim, 'by' | 'amount'> | null) { if (claim) this.competitors.find((c) => c.id === claim.by)!.account.award(claim.amount); }
  private modeRules() {
    if (this.bounties) {
      const order = this.order(), now = this.market.sessionTick, tick = this.market.tickIndex;
      this.pay(this.bounties.step(now, tick, order));
      for (const p of this.hunts!.step(now, tick, order, this.bounties.view().holder)) this.pay(p);
    }
    const k = this.config.knockout;
    if (!k) return;
    for (const c of this.playing) if (c.account.positionValue() >= c.account.equity() * k.tradeShare && c.account.positionValue() > 0) this.inMarket.set(c.id, (this.inMarket.get(c.id) ?? 0) + 1);
    if (this.playing.length > 1 && knocksOutAt(this.config, this.market.sessionTick)) {
      const idle = new Set(this.sittingOut);
      this.knockOut(lastOf(this.playing.map((c) => ({ c, id: c.id, equity: c.account.equity(), idle: idle.has(c.id) }))).c);
      this.inMarket.clear();
    }
  }

  // ---------------------------------------------------------------- emotes
  /** There is someone to see them. */
  get emotesOn() { return this.competitors.length > 1; }
  /** The clock the emote limits run on: it only moves while the match does. */
  private get emoteClock() { return Math.max(0, this.prepElapsedMs) + this.liveElapsedMs; }
  private emoteSeats() { return this.playing.map((c) => ({ id: c.id, isBot: c.isBot, equity: c.account.equity(), trades: c.account.trades })); }
  /** Milliseconds until the player may use another emote (0 = now). */
  get emoteWaitMs() { return this.emoteLimit.waitMs(this.emoteClock); }
  /** The player uses an emote. False when it is too soon, or the match is over. */
  emote(emote: EmoteId): boolean {
    if (!this.emotesOn || this.phase === 'settled' || this.left.has(this.player.id) || !this.emoteLimit.take(this.emoteClock)) return false;
    this.showEmote(this.player.id, emote);
    return true;
  }
  /** Shows a seat's emote to everyone; bots nearby may answer. The online server checks its own limits first. */
  showEmote(seatId: string, emote: EmoteId) {
    this.onEmote?.(seatId, emote);
    if (this.phase === 'live') this.botEmoter.heard(seatId, emote, this.emoteSeats(), this.emoteClock);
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
      if (!c.strategy || this.isOut(c.id)) continue;
      let rng = this.botRngs.get(c.id);
      if (!rng) this.botRngs.set(c.id, (rng = createRng(`bot:${this.setup.seed}:${c.id}`)));
      let persona = this.personas.get(c.id);
      if (!persona) this.personas.set(c.id, (persona = makePersona(createRng(`persona:${this.setup.seed}:${c.id}`), this.setup.botSkill ?? 0.5)));
      const ctx = { market: this.market, account: c.account, rng, persona, tick, nextId: () => `${c.id}-b${++this.botSeq}` };
      c.strategy.act(ctx);
      if (c.strategy.key !== 'idle' && c.strategy.key !== 'passive' && c.strategy.key !== 'kevin') {
        let b = this.banked.get(c.id);
        if (!b) this.banked.set(c.id, (b = new Set()));
        applySkill(ctx, b);
      }
    }
    for (const c of this.competitors) {
      const p = this.pilots.get(c.id);
      if (!p?.runner) continue;
      p.rng ??= createRng(`autopilot:${this.setup.seed}:${c.id}`);
      p.runner.step(this.market, p.rng, tick, () => pilotOrderId(c.id, ++p.seq), this.standingOf(c.id));
    }
    this.modeRules();
    if (replayActions) for (const a of replayActions) if (a.tick === tick) this.applyAction(a);
    for (const c of this.competitors) {
      const eq = c.account.equity();
      c.equityCurve.push(eq);
      c.exposureCurve.push(eq > 0 ? c.account.positionValue() / eq : 0);
    }
    if (headlines.length) this.onHeadlines?.(headlines);
    if (this.onEmote && this.emotesOn) {
      const clock = Math.max(0, this.prepElapsedMs) + this.market.sessionTick * this.tickRealMs;
      for (const e of this.botEmoter.step(clock, this.emoteSeats(), this.config.matchSeconds * 1000 - this.market.sessionTick * this.tickRealMs)) this.onEmote(e.id, e.emote);
    }
    this.onTick?.();
  }

  /** 0.3.20: a seat's place among all competitors by equity (for the Autopilot's rival play). */
  private standingOf(seatId: string) {
    const me = this.competitors.find((c) => c.id === seatId);
    if (!me || this.competitors.length < 2) return undefined;
    const mine = me.account.equity();
    let rank = 1, best = -Infinity;
    for (const c of this.competitors) {
      if (c.id === seatId || this.isOut(c.id)) continue;
      const e = c.account.equity();
      if (e > mine) rank++;
      if (e > best) best = e;
    }
    return { rank, of: this.competitors.length - this.outs.length, gap: mine > 0 ? (mine - best) / mine : 0 };
  }

  private applyAction(a: PlayerAction): SubmitResult | boolean {
    if (a.kind === 'submit') return this.player.account.submit(a.request);
    if (a.kind === 'autopilot') return this.switchAutopilot(this.player.id, a.model, a.tick);
    return this.player.account.cancel(a.orderId);
  }

  /**
   * Casual modes only: Casual, Personal Trading, custom lobbies and bot matches. Ranked tools must be equal for everyone
   * (AGENTS.md rule 6), and boss trophies are earned by hand, so neither ever runs a model.
   */
  get autopilotAllowed() {
    return this.mode === 'casual' || this.mode === 'standing' || this.mode === 'personal' || this.mode === 'custom' || this.mode === 'bots';
  }

  private pilot(seatId: string) {
    let p = this.pilots.get(seatId);
    if (!p) this.pilots.set(seatId, (p = { runner: null, thoughts: [], added: 0, used: new Set(), seq: 0, rng: null, learned: new Map() }));
    return p;
  }
  /** The model running for a seat (default: the local player), or null. */
  autopilotOf(seatId = this.player.id): AutopilotRunner | null { return this.pilots.get(seatId)?.runner ?? null; }
  /** What a seat's Autopilot has been thinking, oldest first (at most THOUGHT_LIMIT). */
  thoughtsOf(seatId = this.player.id): Thought[] { return this.pilots.get(seatId)?.thoughts ?? []; }
  /** How many thoughts a seat has had in total (the server sends only the new ones). */
  thoughtCountOf(seatId: string): number { return this.pilots.get(seatId)?.added ?? 0; }
  get autopilot() { return this.autopilotOf(); }
  get thoughts() { return this.thoughtsOf(); }

  private addThought(seatId: string, t: Thought) {
    const p = this.pilot(seatId), list = p.thoughts;
    const last = list[list.length - 1];
    if (last && last.text === t.text) return; // a model re-checking an unchanged market does not repeat itself
    list.push(t);
    p.added++;
    if (list.length > THOUGHT_LIMIT) list.splice(0, list.length - THOUGHT_LIMIT);
  }

  /**
   * 0.3.20: what each premade model that ran for a seat knows after this match (premade model key -> memory).
   * The client saves it so the model starts the next match where it left off.
   */
  learnedMemories(seatId = this.player.id): Record<string, ModelMemory> {
    const p = this.pilots.get(seatId);
    if (!p) return {};
    const out = Object.fromEntries(p.learned);
    const l = p.runner?.learned();
    if (p.runner && l) out[p.runner.model.key] = l;
    return out;
  }

  private switchAutopilot(seatId: string, choice: AutopilotChoice | null, tick: number): boolean {
    if (!this.autopilotAllowed) return false;
    const comp = this.competitors.find((c) => c.id === seatId);
    if (!comp || comp.strategy || this.isOut(seatId)) return false;
    const model = choice === null ? null : resolveAutopilot(choice);
    if (choice !== null && !model) return false;
    const p = this.pilot(seatId);
    if ((p.runner?.model.key ?? null) === (model?.key ?? null)) return false;
    const was = p.runner?.model.label;
    if (p.runner) { const l = p.runner.learned(); if (l) p.learned.set(p.runner.model.key, l); }
    p.runner = model ? new AutopilotRunner(model, comp.account, (t) => this.addThought(seatId, { ...t, tick: this.market.tickIndex, time: this.market.now })) : null;
    if (model) {
      p.used.add(model.label);
      this.addThought(seatId, { tick, time: this.market.now, kind: 'info', text: `${was ? `Switched from ${was} to` : 'Autopilot on:'} ${model.label}. ${model.blurb} Your coins and orders stay yours; I trade alongside them.` });
    } else this.addThought(seatId, { tick, time: this.market.now, kind: 'info', text: `Autopilot off. ${was ?? 'The model'} stops here. Anything it bought, and its stops and targets, stay in place for you to manage.` });
    return true;
  }

  /**
   * Turn the player's Autopilot on (a premade model or a Workshop strategy) or off (null). Allowed before and during
   * the match in casual modes; recorded in the action log so crash recovery rebuilds the same trades.
   */
  setAutopilot(choice: AutopilotChoice | null): boolean {
    if (this.phase === 'settled' || !this.autopilotAllowed) return false;
    const action: PlayerAction = { tick: this.market.tickIndex, kind: 'autopilot', model: choice };
    const ok = this.switchAutopilot(this.player.id, choice, action.tick);
    if (ok) this.actions.push(action);
    return ok;
  }

  /** 0.3.18 online server: switch any human seat's Autopilot (the server validates the choice; no action log). */
  setAutopilotFor(seatId: string, choice: AutopilotChoice | null): boolean {
    if (this.phase === 'settled') return false;
    return this.switchAutopilot(seatId, choice, this.market.tickIndex);
  }

  submitOrder(request: OrderRequest): SubmitResult {
    if (this.phase !== 'live') return { ok: false, error: this.phase === 'prep' ? 'Trading opens when the preparation phase ends.' : 'The match has ended.' };
    if (this.isOut(this.player.id)) return { ok: false, error: 'You are out of this match.' };
    const action: PlayerAction = { tick: this.market.tickIndex, kind: 'submit', request };
    const res = this.applyAction(action) as SubmitResult;
    if (res.ok || !res.error.startsWith('Duplicate')) this.actions.push(action);
    return res;
  }

  cancelOrder(orderId: string): boolean {
    if (this.phase !== 'live' || this.isOut(this.player.id)) return false;
    const action: PlayerAction = { tick: this.market.tickIndex, kind: 'cancel', orderId };
    const ok = this.applyAction(action) as boolean;
    if (ok) this.actions.push(action);
    return ok;
  }

  private settledBase: { results: CompetitorResult[]; teams: TeamResult[] } | null = null;

  /** Deterministic settlement. */
  /** Seats whose player left early, in the order they left (locally only the player can; online any human seat). */
  readonly left = new Set<string>();
  /** true once the player left the match from the in-game menu (Escape → Leave match). */
  get forfeited() { return this.left.has(this.player.id); }

  /**
   * Leave the match (in-game menu). The player's orders are cancelled and positions closed at the current price.
   * Alone on the market (Personal Trading, Boss Battles without a rival) the session simply ends now.
   * With opponents the rest of the match plays out for them, and a forfeit always places last and is never a victory
   * (PROPOSED rule, so leaving can't dodge a loss).
   */
  forfeit(): MatchResult {
    if (this.result) return this.result;
    this.onEmote = undefined; // the rest of the match plays out at once
    if (this.isOut(this.player.id)) return this.skipToEnd();
    if (this.config.knockout) this.knockOut(this.player);
    this.left.add(this.player.id);
    if (this.phase === 'prep') { this.prepElapsedMs = this.config.prepSeconds * 1000; this.phase = 'live'; }
    this.player.account.settle();
    if (this.competitors.length > 1) while (!this.over) this.stepTick();
    return this.settle();
  }

  /** 0.3.40: knocked out and not staying to watch. The others finish the match at once, and your place stands. */
  skipToEnd(): MatchResult {
    this.onEmote = undefined;
    while (!this.over) this.stepTick();
    return this.settle();
  }

  /**
   * 0.3.30 online server: one seat leaves while the match carries on. Its orders are cancelled, its coins sold and its
   * Autopilot stopped; from here it stays in cash. Returns that player's own result as things stand now, always last
   * and defeated. The match is still running for everyone else, so the result holds no opponents' trades and no market
   * event annotations (AGENTS.md rule 8).
   */
  leaveSeat(seatId: string): MatchResult {
    const comp = this.competitors.find((c) => c.id === seatId);
    if (!comp || this.phase === 'settled' || this.left.has(seatId)) throw new Error(`Seat ${seatId} cannot leave`);
    // Knocked out already: this is no forfeit, they only stop watching.
    if (!this.isOut(seatId)) {
      if (this.config.knockout) this.knockOut(comp);
      this.left.add(seatId);
      const p = this.pilots.get(seatId);
      if (p) p.runner = null;
      comp.account.settle();
    }
    const base = this.tally(seatId);
    const r = this.buildResult(seatId, base);
    return { ...r, midMatch: true, events: [], competitors: r.competitors.map((c) => (c.id === seatId ? c : { ...c, trades: [] })) };
  }

  settle(): MatchResult {
    if (this.result) return this.result;
    for (const c of this.competitors) c.account.settle();
    if (this.bounties) this.pay(this.bounties.finish(this.market.tickIndex, this.order()));
    this.settledBase = this.tally();
    this.phase = 'settled';
    this.result = this.resultFor(this.player.id);
    return this.result;
  }

  /** Standings from the accounts as they are now. Players who left place last (`lastSeat` below all of them). */
  private tally(lastSeat?: string): { results: CompetitorResult[]; teams: TeamResult[] } {
    const cfg = this.config;
    const results: CompetitorResult[] = this.competitors.map((c) => ({
      id: c.id, name: c.name, isPlayer: c.isPlayer, isBot: c.isBot, teamId: c.teamId, strategy: c.strategy?.label, ...(c.avatar ? { avatar: c.avatar } : {}), ...(c.finish ? { finish: c.finish } : {}),
      trades: [...c.account.trades],
      ...(c.account.bonus ? { bounty: c.account.bonus } : {}), ...(this.isOut(c.id) ? { outTick: this.outs.find((o) => o.id === c.id)!.tick } : {}),
      placement: 0,
      metrics: computeMetrics({
        startingCapital: cfg.startingCapital, equityCurve: c.equityCurve, exposureCurve: c.exposureCurve, trades: c.account.trades,
        feesPaid: c.account.feesPaid, slippagePaid: c.account.slippagePaid, finalEquity: c.account.equity(),
      }),
    }));
    const out = (id: string) => this.outs.find((o) => o.id === id)?.place ?? 0; // knocked out: the place is fixed
    const few = (r: CompetitorResult) => Number(r.trades.length < (cfg.minTrades ?? 0)); // too few trades to win
    const order = [...results].sort((a, b) => out(a.id) - out(b.id) || Number(a.id === lastSeat) - Number(b.id === lastSeat) || Number(this.left.has(a.id)) - Number(this.left.has(b.id)) || few(a) - few(b) || b.metrics.netReturn - a.metrics.netReturn || a.metrics.maxDrawdown - b.metrics.maxDrawdown || a.id.localeCompare(b.id));
    order.forEach((r, i) => (r.placement = i + 1));
    const teams: TeamResult[] = [];
    for (let t = 0; t < this.teamCount; t++) {
      const members = results.filter((r) => r.teamId === t);
      teams.push({ teamId: t, name: this.teamName(t), memberIds: members.map((m) => m.id), score: members.reduce((a, m) => a + m.metrics.netReturn, 0) / members.length, placement: 0 });
    }
    [...teams].sort((a, b) => b.score - a.score || a.teamId - b.teamId).forEach((t, i) => (t.placement = i + 1));
    return { results, teams };
  }

  /**
   * The settled result from one competitor's point of view (their LP, placement, victory, curves).
   * Local play uses the player's seat; the online server builds one per human seat.
   */
  resultFor(competitorId: string): MatchResult {
    if (!this.settledBase) this.settle();
    return this.buildResult(competitorId, this.settledBase!);
  }

  private buildResult(competitorId: string, { results: base, teams }: { results: CompetitorResult[]; teams: TeamResult[] }): MatchResult {
    const results = base.map((r) => ({ ...r, isPlayer: r.id === competitorId }));
    const p = results.find((r) => r.id === competitorId);
    const comp = this.competitors.find((c) => c.id === competitorId);
    if (!p || !comp) throw new Error(`Unknown competitor ${competitorId}`);
    const isSolo = FORMATS[this.setup.format].teamSize === 1;
    const myTeam = teams.find((t) => t.teamId === p.teamId)!;
    const left = this.left.has(competitorId);
    // Leaving counts as a defeat in last place, for the team part of the LP too, whatever the team does afterwards.
    const teamPlacement = isSolo ? null : left ? teams.length : myTeam.placement;
    const shortHanded = !isSolo && !left && myTeam.memberIds.some((id) => this.left.has(id));
    // 0.3.18: Casual never awards or takes LP; neither does Last Trader Standing or a match against bots only.
    const lp: LpResult = this.mode === 'casual' || this.mode === 'standing' || this.mode === 'winner' || this.mode === 'bots' ? { modifiers: [], total: 0, clamped: false } : calculateLp({ metrics: p.metrics, trades: p.trades, placement: p.placement, competitors: results.length, teamPlacement, teams: isSolo ? null : teams.length, left, shortHanded }, this.setup.lpConfig ?? DEFAULT_LP_CONFIG);
    const lost = this.config.startingCapital - p.metrics.finalEquity;
    const bankRelief = this.mode === 'casual' && shortHanded && myTeam.placement > 1 && lost > 0
      ? Math.round(lost * (this.setup.lpConfig ?? DEFAULT_LP_CONFIG).shortHanded.lossReduction * 100) / 100 : 0;
    const pilot = this.mode === 'casual' || this.mode === 'standing' ? pilotProfit(competitorId, comp.account) : 0, cut = autopilotCut(-lost, pilot);
    const pot = this.pot;
    const tierCfg = this.setup.tierConfig ?? DEFAULT_TIER_CONFIG;
    const titles = new Map(this.market.headlines().map((h) => [h.id, h.title]));
    const bossDef = this.mode === 'boss' ? this.setup.boss : undefined;
    const rival = bossDef?.rival ? results.find((r) => r.id === 'boss') : undefined;
    const judged = bossDef ? judgeBoss(bossDef.checks, { ...p.metrics, rivalReturn: rival?.metrics.netReturn }) : null;
    return {
      seed: this.setup.seed,
      format: this.setup.format,
      mode: this.mode,
      ...(this.pilots.get(competitorId)?.used.size ? { autopilot: [...this.pilots.get(competitorId)!.used] } : {}),
      ...(this.twist ? { twist: this.twist.id } : {}),
      paperTrading: true,
      simulated: this.market.kind === 'synthetic',
      provenance: this.market.provenance,
      marketSource: this.setup.marketSource ?? { kind: 'synthetic' },
      competitors: results,
      teams,
      player: { ...p, lp, trades: p.trades.map((t) => ({ ...t, tier: classifyTrade(t, tierCfg) })), teamPlacement },
      // PROPOSED victory rule (pending decision): solo = top half; team formats = first place.
      ...(pot ? { pot: potResult(pot, !left && p.placement === 1) } : {}),
      ...(bankRelief ? { bankRelief } : {}),
      ...(pilot ? { autopilotProfit: pilot } : {}), ...(cut ? { autopilotCut: cut } : {}),
      forfeited: left ? true : undefined,
      victory: left ? false : judged ? judged.won : this.mode === 'personal' ? p.metrics.netReturn > 0 : this.config.knockout || this.mode === 'winner' ? p.placement === 1 : isSolo ? p.placement <= results.length / 2 : myTeam.placement === 1,
      playerEquityCurve: [...comp.equityCurve, comp.account.equity()],
      playerExposureCurve: [...comp.exposureCurve],
      events: this.market.reviewAnnotations().filter((e) => e.tickIndex >= this.market.historyTicks).map((e) => ({ ...e, title: titles.get(e.headlineId) ?? '' })),
      settledTick: this.market.tickIndex,
      ...(bossDef && judged ? { boss: { id: bossDef.id, name: bossDef.name, trophy: bossDef.trophy, won: judged.won && !this.forfeited, checks: judged.results } } : {}),
    };
  }

  /** Rebuild a match from its seed and player action log up to a live elapsed time (crash recovery). */
  static replay(setup: MatchSetup, actions: PlayerAction[], liveElapsedMs: number): LocalMatch {
    const m = new LocalMatch(setup);
    m.prepElapsedMs = setup.config.prepSeconds * 1000;
    m.phase = 'live';
    const target = Math.min(m.market.sessionTicks, Math.floor(liveElapsedMs / m.tickRealMs));
    // Actions placed at the session-open tick (before any live tick) are applied first.
    for (const a of actions) if (a.tick === m.market.tickIndex) m.applyAction(a);
    while (m.market.sessionTick < target && !m.over) m.stepTick(actions);
    m.actions.push(...actions.filter((a) => a.tick <= m.market.tickIndex));
    m.liveElapsedMs = liveElapsedMs;
    return m;
  }
}

/** What a match adds to the Seasonal Bank. Winner Takes All: everyone's match money less your stake, or minus the stake. Otherwise its profit or loss, less half of what the Autopilot earned, plus any relief for a short-handed team. */
export const bankedProfit = (r: MatchResult) => r.pot ? r.pot.net : r.player.metrics.finalEquity - r.player.metrics.startingCapital + (r.bankRelief ?? 0) - (r.autopilotCut ?? 0);

import type { BestTrade } from '../src/core/scoring/bestTrade';
import { bankedProfit } from '../src/core/match/match';
import type { FinishPair } from '../src/core/cosmetics/finish-items';
import { LocalMatch, FORMATS, type MatchFormat, type MatchSetup, type Competitor, type MatchResult } from '../src/core/match/match';
import { STRATEGIES } from '../src/core/match/bots';
import { historicalMatchConfigFor, matchConfigFor, withModeRules, type MatchConfig, type MatchLengthPreset } from '../src/core/config';
import type { Headline, RevealedEvent } from '../src/core/market/types';
import type { OrderRequest } from '../src/core/trading/types';
import { encodeBars, encodeFrameB64 } from '../src/core/net/frames';
import { QUEUE_LABEL } from '../src/core/net/protocol';
import type { AccountDelta, AutopilotInfo, MatchExtras, MatchStart, QueueMode, Seat, ServerMsg } from '../src/core/net/protocol';
import { sanitizeSpec, THOUGHT_LIMIT, type AutopilotChoice, type AutopilotModelKey } from '../src/core/match/autopilot';
import { AUTOPILOT_MODELS, isPremadeChoice, sanitizePremade } from '../src/core/match/autopilot';
import type { AccountState } from '../src/core/trading/account';
import { EmoteLimiter, emoteById } from '../src/core/match/emotes';
import { SEEN_TRADES_KEPT, TradeFeed } from '../src/core/match/rivalTrades';
import type { HistoricalTape } from '../src/core/data/tape';
import { historicalFactory } from './markets';
import { tuneConfig, type MatchTuning } from '../src/core/match/tuning';
import { exact } from '../src/core/match/twists';
import { SimulatedMarketSession } from '../src/core/market/session';

/** How many tick bars a (re)joining client gets for every asset; older bars are fetched per symbol on demand. */
export const START_BARS = 800;
const ORDER_TYPES = new Set(['market', 'limit', 'stop_loss', 'take_profit', 'trailing_stop']);

export type Sender = (msg: ServerMsg) => void;
export type HumanEntry = { playerId: string; name: string; rank?: string; seasonBank: number; /** 0.3.34 */ avatar?: string; /** 0.3.44 */ banner?: string; best?: BestTrade; /** 0.3.38 */ finish?: FinishPair; /** 0.3.11: fixed seat (parties). */ seatId?: string };
type SyncTarget = { seatId: string; send: Sender | null; lastAccount: string; sentOrders: Map<string, string>; sentFills: number; sentTrades: number };
type HumanSeat = HumanEntry & SyncTarget & { ready: boolean; orderTimes: number[]; /** 0.3.18 Autopilot sync. */ sentThoughts: number; sentModel: string | null; pilotTimes: number[]; emotes: EmoteLimiter; /** 0.3.30: left the match for good. */ left?: boolean };
/** 0.3.10: a read-only watcher. Sees what the watched seat's owner sees, never sends orders. */
type Spectator = SyncTarget & { playerId: string };
export const SPECTATOR_RULES = { maxPerRoom: 20 };

export type SeatResult = { playerId: string; result: MatchResult; profit: number; curves: Record<string, number[]> };

export type RoomOptions = {
  id: string;
  format: MatchFormat;
  preset: MatchLengthPreset;
  humans: HumanEntry[];
  seed: string;
  /** Rematch: the first match's seed, so the same bots return. */
  rosterSeed?: string;
  historical?: { packId: string; tape: HistoricalTape };
  loopMs: number;
  timeScale?: number;
  /** Overrides the preset's match config (custom servers, tests). */
  config?: MatchConfig;
  /** 0.3.18: 'casual' pays into the Seasonal Bank with no LP and allows the Autopilot. Default ranked. */
  mode?: QueueMode;
  /** Winner Takes All: what each player puts in. */
  stake?: number;
  /** False while the NULL team has emotes switched off. Default on. */
  emotesOn?: () => boolean;
  /** 0.3.54: what the admin panel changed for this match. Ignored in ranked. */
  tuning?: MatchTuning;
  /** 0.3.54: false while players may not see each other's trades. Default on. */
  tradesOn?: () => boolean;
  onSettled: (room: Room, results: SeatResult[]) => void;
  log?: (msg: string) => void;
};

/**
 * 0.3.11: seats for a match made of groups (a party, or one player). Parties go first, largest first, each onto the
 * team with the most free slots when it fits; everyone else takes the usual spread-out order. Returns playerId -> seatId.
 */
export function seatPlan(format: MatchFormat, groups: string[][]): Map<string, string> {
  const f = FORMATS[format];
  const seatId = (team: number, slot: number) => (team === 0 && slot === 0 ? 'player' : `c${team}-${slot}`);
  const free: string[][] = Array.from({ length: f.teams }, (_, t) => Array.from({ length: f.teamSize }, (_, s) => seatId(t, s)));
  const plan = new Map<string, string>();
  const singles: string[] = [];
  for (const g of [...groups].sort((a, b) => b.length - a.length)) {
    if (g.length < 2 || g.length > f.teamSize) { singles.push(...g); continue; }
    const team = free.map((slots, t) => ({ t, n: slots.length })).filter((x) => x.n >= g.length).sort((a, b) => b.n - a.n || a.t - b.t)[0];
    if (!team) { singles.push(...g); continue; }
    for (const pid of g) plan.set(pid, free[team.t].shift()!);
  }
  const used = new Set(plan.values());
  const order = humanSeatOrder(format).filter((id) => !used.has(id));
  for (const pid of singles) { const s = order.shift(); if (s) plan.set(pid, s); }
  return plan;
}

/** Order of seats humans take: one per team first (so humans compete), then second slots, and so on. */
export function humanSeatOrder(format: MatchFormat): string[] {
  const f = FORMATS[format];
  const out: string[] = [];
  for (let slot = 0; slot < f.teamSize; slot++) for (let team = 0; team < f.teams; team++) out.push(team === 0 && slot === 0 ? 'player' : `c${team}-${slot}`);
  return out;
}

/**
 * One authoritative online match. Runs the standard LocalMatch engine on the server:
 * the server clock reveals ticks, every order executes here against the server's
 * market, bots fill empty seats, and settlement/LP come from the same code as local play.
 */
export class Room {
  readonly id: string;
  readonly format: MatchFormat;
  readonly preset: MatchLengthPreset;
  readonly mode: QueueMode;
  readonly match: LocalMatch;
  readonly seats = new Map<string, HumanSeat>();
  readonly byPlayer = new Map<string, HumanSeat>();
  readonly spectators = new Map<string, Spectator>();
  /** Trades the other players may see by now. Only these ever leave the server. */
  private feed = new TradeFeed();
  private timer: NodeJS.Timeout | null = null;
  private last = 0;
  private pendingHeadlines: Headline[] = [];
  private lastEvents = 0;
  private lastPhase: string;
  readonly startedAt = Date.now();
  finished = false;

  /** What the bots were drawn from; a rematch passes it on. */
  get rosterSeed() { return this.opts.rosterSeed ?? this.opts.seed; }

  constructor(private opts: RoomOptions) {
    this.id = opts.id;
    this.format = opts.format;
    this.preset = opts.preset;
    this.mode = opts.mode ?? 'ranked';
    const mode = this.mode;
    const setup: MatchSetup = opts.historical
      ? { seed: opts.seed, format: opts.format, config: opts.config ?? withModeRules(historicalMatchConfigFor(opts.preset), mode), playerName: opts.humans[0]?.name ?? 'Player', rosterSeed: opts.rosterSeed, marketSource: { kind: 'historical', packId: opts.historical.packId }, marketFactory: historicalFactory(opts.historical.tape), mode }
      : { seed: opts.seed, format: opts.format, config: opts.config ?? withModeRules(matchConfigFor(opts.preset), mode), playerName: opts.humans[0]?.name ?? 'Player', rosterSeed: opts.rosterSeed, marketSource: { kind: 'synthetic' }, mode };
    if (opts.stake) setup.stake = opts.stake;
    if (opts.tuning && mode !== 'ranked') {
      setup.config = tuneConfig(setup.config, opts.tuning, FORMATS[opts.format].teams);
      setup.tuning = opts.tuning;
      if (opts.tuning.twist !== undefined) setup.twist = opts.tuning.twist;
    }
    this.match = new LocalMatch(setup);
    const order = humanSeatOrder(opts.format);
    const strategyKeys = Object.keys(STRATEGIES).filter((k) => k !== 'idle');
    const humanNames = new Set(opts.humans.map((h) => h.name.toLowerCase()));
    // Seat 0 is a bot unless a human takes it.
    const seat0 = this.match.competitors[0];
    seat0.isPlayer = false; seat0.isBot = true; seat0.strategy = STRATEGIES[strategyKeys[Math.abs(hashStr(this.rosterSeed)) % strategyKeys.length]];
    seat0.name = 'Atlas';
    const taken = new Set(opts.humans.map((h) => h.seatId).filter(Boolean));
    const free = order.filter((id) => !taken.has(id));
    opts.humans.forEach((h) => {
      const want = h.seatId ?? free.shift();
      const c = this.match.competitors.find((x) => x.id === want)!;
      c.name = h.name; c.avatar = h.avatar; c.finish = h.finish; c.isBot = false; c.isPlayer = false; c.strategy = undefined;
      const seat: HumanSeat = { ...h, seatId: c.id, send: null, ready: false, lastAccount: '', orderTimes: [], sentOrders: new Map(), sentFills: 0, sentTrades: 0, sentThoughts: 0, sentModel: null, pilotTimes: [], emotes: new EmoteLimiter(400) /* a little slack: the client keeps the same limit, and the network bunches messages */ };
      this.seats.set(c.id, seat);
      this.byPlayer.set(h.playerId, seat);
    });
    // Bots never share a name with a human.
    const used = new Set(humanNames);
    for (const c of this.match.competitors) {
      if (!c.isBot) continue;
      let n = c.name, k = 2;
      while (used.has(n.toLowerCase())) n = `${c.name} ${k++}`;
      c.name = n; used.add(n.toLowerCase());
    }
    this.match.onHeadlines = (h) => this.pendingHeadlines.push(...h);
    this.match.onTick = () => this.broadcastTick();
    this.match.onEmote = (seatId, emote) => { if (this.emotesOn) this.toHumans({ t: 'emote', seatId, emote }); };
    this.lastPhase = this.match.phase;
  }

  private get emotesOn() { return this.opts.emotesOn?.() ?? true; }
  private get tradesOn() { return this.opts.tradesOn?.() ?? true; }
  /** A player uses an emote. Unknown ones, and too many too fast, are dropped. */
  emote(playerId: string, raw: unknown): boolean {
    const s = this.byPlayer.get(playerId), e = emoteById(raw);
    if (!s || !e || !this.emotesOn || this.finished || this.match.phase === 'settled' || !s.emotes.take(Date.now())) return false;
    this.match.showEmote(s.seatId, e.id);
    return true;
  }

  private log(m: string) { this.opts.log?.(`[room ${this.id}] ${m}`); }

  start() {
    this.last = performance.now();
    this.timer = setInterval(() => this.loop(), this.opts.loopMs);
    this.log(`started ${this.format}/${this.preset} with ${this.seats.size} human(s), market ${this.match.market.kind}`);
  }

  stop() { if (this.timer) clearInterval(this.timer); this.timer = null; }

  /** Advance by real time. Exposed for tests (pass dt to run faster than real time). */
  loop(dtOverride?: number) {
    if (this.finished) return;
    const now = performance.now();
    const dt = dtOverride ?? (now - this.last) * (this.opts.timeScale ?? 1);
    this.last = now;
    this.match.update(dt);
    if (this.match.phase !== this.lastPhase) {
      this.lastPhase = this.match.phase;
      this.broadcastPhase();
    }
    if (this.match.phase === 'settled') this.finish();
  }

  private competitor(seatId: string): Competitor { return this.match.competitors.find((c) => c.id === seatId)!; }

  seatList(forPlayer?: string): Seat[] {
    return this.match.competitors.map((c) => {
      const h = this.seats.get(c.id);
      return { id: c.id, name: c.name, teamId: c.teamId, isBot: c.isBot, human: !!h, you: !!h && h.playerId === forPlayer, rank: h?.rank, seasonBank: h?.seasonBank, connected: h ? !!h.send : undefined, left: h?.left, avatar: h?.avatar, banner: h?.banner, best: h?.best };
    });
  }

  /** Connect (or reconnect) a player's socket and send them the full current state. */
  attach(playerId: string, send: Sender) {
    const seat = this.byPlayer.get(playerId);
    if (!seat) return false;
    seat.send = send;
    seat.lastAccount = '';
    const start = this.startMessage(seat);
    send(start);
    this.markSent(seat, start.account);
    seat.sentThoughts = this.match.thoughtCountOf(seat.seatId);
    seat.sentModel = this.match.autopilotOf(seat.seatId)?.model.key ?? null;
    this.toHumans({ t: 'seat', seatId: seat.seatId, connected: true });
    return true;
  }

  detach(playerId: string) {
    const seat = this.byPlayer.get(playerId);
    if (!seat || !seat.send) return;
    seat.send = null;
    this.toHumans({ t: 'seat', seatId: seat.seatId, connected: false });
    this.maybeSkipPrep();
  }

  /**
   * 0.3.30: a player leaves for good. Their coins are sold, they place last, and they get their result now; the match
   * goes on for everyone else. When nobody else is left to play against, leaving just ends the match and settles it
   * normally (the last one standing has not forfeited anything). Returns the leaver's result, or null when there is
   * nothing left to pay out here (not in this match, or the match settled through onSettled).
   */
  leave(playerId: string): SeatResult | null {
    const seat = this.byPlayer.get(playerId);
    if (!seat || this.finished) return null;
    if (this.match.competitors.every((c) => c.id === seat.seatId || this.match.left.has(c.id))) { this.finish(); return null; }
    const result = { ...this.match.leaveSeat(seat.seatId), seed: this.id }; // the match goes on, so its seed stays secret
    seat.left = true;
    seat.send = null;
    this.byPlayer.delete(playerId);
    const curves: Record<string, number[]> = {};
    for (const c of this.match.competitors) curves[c.id] = [...c.equityCurve, c.account.equity()];
    this.log(`${seat.name} left the match`);
    this.toHumans({ t: 'seat', seatId: seat.seatId, connected: false, left: true });
    if (this.byPlayer.size) this.maybeSkipPrep();
    else this.finish(); // only bots remain: nobody is waiting for this match
    return { playerId, result, profit: bankedProfit(result), curves };
  }
  /** 0.3.30: this player was in the match and left. */
  get leavers() { return [...this.seats.values()].filter((s) => s.left).map((s) => s.playerId); }
  hasLeft(playerId: string) { return [...this.seats.values()].some((s) => s.left && s.playerId === playerId); }

  /** The price history every (re)joining player gets. The same for all of them on one tick, so it is encoded once. */
  private bars: { tick: number; data: ReturnType<typeof encodeBars> } | null = null;
  private startBars() {
    const mk = this.match.market;
    if (this.bars?.tick !== mk.tickIndex) this.bars = { tick: mk.tickIndex, data: encodeBars(mk, mk.tickIndex - START_BARS + 1) };
    return this.bars.data;
  }

  private startMessage(seat: SyncTarget & { playerId: string }, spectator = false): MatchStart {
    const m = this.match;
    const mk = m.market;
    const bars = this.startBars();
    const curveStart = Math.max(0, m.competitors[0].equityCurve.length - 2000);
    return {
      t: 'matchStart', matchId: this.id, seed: this.id /* never the real seed: it would let a client work out future prices */, format: this.format, preset: this.preset, config: { ...m.config, market: publicMarket(m.config.market) },
      seatId: seat.seatId, seats: this.seatList(seat.playerId),
      teamNames: Array.from({ length: FORMATS[this.format].teams }, (_, t) => m.teamName(t)),
      market: { kind: mk.kind, provenance: mk.provenance, assets: mk.assets, historyTicks: mk.historyTicks, sessionTicks: mk.sessionTicks, totalTicks: mk.totalTicks, sessionOpenTime: mk.sessionOpenTime, marketConfig: publicMarket(mk.config) },
      barsFrom: bars.barsFrom, bars: bars.bars, tickIndex: mk.tickIndex, frame: encodeFrameB64(mk),
      headlines: mk.headlines(), events: mk.revealedEvents(),
      phase: m.phase, prepRemainingMs: m.prepRemainingMs, liveElapsedMs: m.liveElapsedMs,
      account: this.competitor(seat.seatId).account.exportState(),
      equityFrom: curveStart, equity: m.competitors.map((c) => c.equityCurve.slice(curveStart)),
      readyIds: [...this.seats.values()].filter((s) => s.ready).map((s) => s.seatId),
      spectator: spectator || undefined,
      ...(this.emotesOn ? { emotes: true as const } : {}),
      rules: m.rules,
      trades: this.tradesOn ? this.feed.shown.slice(-SEEN_TRADES_KEPT) : [],
      ...(m.twist ? { twist: m.twist.id } : {}),
      ...(m.pot ? { pot: m.pot } : {}),
      ...(this.extras() ? { extras: this.extras() } : {}),
      ...(this.mode !== 'ranked' ? { mode: this.mode, autopilot: spectator ? null : this.pilotInfo(seat.seatId), thoughts: spectator ? [] : this.match.thoughtsOf(seat.seatId) } : {}),
    };
  }

  /** 0.3.40: knockouts and the bounty, for the clients of a match that has them. */
  private extras(): MatchExtras | undefined {
    const m = this.match;
    return m.config.knockout || m.config.bounty ? { outs: m.outs, sittingOut: m.sittingOut, bounty: m.bounty } : undefined;
  }

  private toHumans(msg: ServerMsg) {
    for (const s of this.seats.values()) s.send?.(msg);
    for (const s of this.spectators.values()) s.send?.(msg);
  }

  /** The seat a watcher follows: the best-placed human (bots only if no human is left). */
  private watchSeat(): string {
    const humans = this.match.competitors.filter((c) => this.seats.has(c.id) && !this.match.left.has(c.id) && !this.match.isOut(c.id));
    const pool = humans.length ? humans : this.match.competitors.filter((c) => !this.match.isOut(c.id));
    return pool.reduce((a, b) => (b.account.equity() > a.account.equity() ? b : a)).id;
  }

  /** Start watching. Returns an error message, or null. */
  spectate(playerId: string, send: Sender, seatId?: string): string | null {
    if (this.finished) return 'That match has just ended.';
    if (this.byPlayer.has(playerId)) return 'You are playing in this match.';
    if (this.hasLeft(playerId)) return 'You left this match, so you cannot watch it.';
    if (!this.spectators.has(playerId) && this.spectators.size >= SPECTATOR_RULES.maxPerRoom) return 'That match already has the most watchers it allows.';
    const follow = seatId && this.match.competitors.some((c) => c.id === seatId) ? seatId : this.watchSeat();
    const sp: Spectator = { playerId, seatId: follow, send, lastAccount: '', sentOrders: new Map(), sentFills: 0, sentTrades: 0 };
    this.spectators.set(playerId, sp);
    const start = this.startMessage(sp, true);
    send(start);
    this.markSent(sp, start.account);
    return null;
  }

  unspectate(playerId: string, reason = 'You stopped watching.') {
    const sp = this.spectators.get(playerId);
    if (!sp) return;
    this.spectators.delete(playerId);
    sp.send?.({ t: 'spectateEnd', matchId: this.id, reason, standings: this.standings() });
  }

  standings() {
    return this.match.competitors.map((c) => ({ name: c.name, teamId: c.teamId, equity: Math.round(c.account.equity() * 100) / 100, human: this.seats.has(c.id) }))
      .sort((a, b) => b.equity - a.equity);
  }

  private broadcastTick() {
    const m = this.match;
    this.bars = null;
    const events = m.market.revealedEvents();
    const newEvents = events.length > this.lastEvents ? events.slice(this.lastEvents) : undefined;
    this.lastEvents = events.length;
    // Always released, so trades from while this was off do not all appear when it is back on.
    const seen = this.feed.release(m.competitors, m.market.now, m.config.acceleration);
    const trades = this.tradesOn ? seen : [];
    const msg: ServerMsg = {
      t: 'tick', tickIndex: m.market.tickIndex, frame: encodeFrameB64(m.market),
      headlines: this.pendingHeadlines.length ? this.pendingHeadlines : undefined, events: newEvents as RevealedEvent[] | undefined,
      equity: m.competitors.map((c) => c.equityCurve[c.equityCurve.length - 1]),
      phase: m.phase, liveElapsedMs: m.liveElapsedMs, prepRemainingMs: m.prepRemainingMs, extras: this.extras(), ...(trades.length ? { trades } : {}),
    };
    this.pendingHeadlines = [];
    this.toHumans(msg);
    for (const s of this.seats.values()) { this.syncAccount(s); this.syncPilot(s); }
    for (const s of this.spectators.values()) this.syncAccount(s);
  }

  private pilotInfo(seatId: string): AutopilotInfo | null {
    const r = this.match.autopilotOf(seatId);
    return r ? { key: r.model.key, label: r.model.label, blurb: r.model.blurb } : null;
  }

  /** 0.3.18: send a seat's new Autopilot thoughts (and model changes) since the last sync. */
  private syncPilot(s: HumanSeat, error?: string) {
    if (!s.send || !this.match.autopilotAllowed) return;
    const total = this.match.thoughtCountOf(s.seatId);
    const key = this.match.autopilotOf(s.seatId)?.model.key ?? null;
    if (total === s.sentThoughts && key === s.sentModel && !error) return;
    const list = this.match.thoughtsOf(s.seatId);
    const fresh = list.slice(Math.max(0, list.length - Math.min(THOUGHT_LIMIT, total - s.sentThoughts)));
    s.sentThoughts = total; s.sentModel = key;
    s.send({ t: 'autopilot', model: this.pilotInfo(s.seatId), thoughts: fresh, ...(error ? { error } : {}) });
  }

  /**
   * 0.3.18 Casual only: run a premade model or the player's own Workshop strategy on their seat.
   * The choice is checked here (the client is never trusted): known model key, or a sanitised strategy.
   */
  autopilot(playerId: string, raw: unknown): string | null {
    const s = this.byPlayer.get(playerId);
    if (!s) return 'You are not in this match.';
    if (!this.match.autopilotAllowed) return `Autopilot is not available in ${QUEUE_LABEL[this.mode]} matches.`;
    if (this.match.isOut(s.seatId)) return 'You are out of this match.';
    if (this.match.phase === 'settled') return 'The match has ended.';
    const now = Date.now();
    s.pilotTimes = s.pilotTimes.filter((t) => now - t < 10_000);
    if (s.pilotTimes.length >= 10) return 'Too many Autopilot changes. Wait a few seconds.';
    s.pilotTimes.push(now);
    let choice: AutopilotChoice | null;
    if (raw === null) choice = null;
    else if (typeof raw === 'string' && raw in AUTOPILOT_MODELS) choice = raw as AutopilotModelKey;
    else if (isPremadeChoice(raw)) { const p = sanitizePremade(raw); if (!p) return 'That model is not valid.'; choice = p; }
    else { const spec = sanitizeSpec(raw); if (!spec) return 'That strategy is not valid.'; choice = spec; }
    this.match.setAutopilotFor(s.seatId, choice);
    this.syncPilot(s);
    this.syncAccount(s);
    return null;
  }

  /** Send an Autopilot refusal to one player. */
  autopilotError(playerId: string, error: string) {
    const s = this.byPlayer.get(playerId);
    if (s?.send) s.send({ t: 'autopilot', model: this.pilotInfo(s.seatId), thoughts: [], error });
  }

  private markSent(s: SyncTarget, state: AccountState) {
    s.sentOrders = new Map(state.orders.map((o) => [o.id, JSON.stringify(o)]));
    s.sentFills = state.fills.length;
    s.sentTrades = state.trades.length;
    s.lastAccount = scalarsKey(state);
  }

  /** Send the owner's account when it changed: scalars/positions/cycles in full, orders upserted, fills/trades appended. */
  private syncAccount(s: SyncTarget) {
    if (!s.send) return;
    const state = this.competitor(s.seatId).account.exportState();
    const orders = state.orders.filter((o) => s.sentOrders.get(o.id) !== JSON.stringify(o));
    const key = scalarsKey(state);
    if (key === s.lastAccount && !orders.length && state.fills.length === s.sentFills && state.trades.length === s.sentTrades) return;
    const { orders: _o, fills, trades, ...rest } = state;
    void _o;
    const delta: AccountDelta = { ...rest, orders, ordersLen: state.orders.length, fillsFrom: s.sentFills, fills: fills.slice(s.sentFills), tradesFrom: s.sentTrades, trades: trades.slice(s.sentTrades) };
    for (const o of orders) s.sentOrders.set(o.id, JSON.stringify(o));
    s.sentFills = fills.length; s.sentTrades = trades.length; s.lastAccount = key;
    s.send({ t: 'accountDelta', delta, tickIndex: this.match.market.tickIndex });
  }

  private broadcastPhase() {
    const m = this.match;
    this.toHumans({ t: 'phase', phase: m.phase, liveElapsedMs: m.liveElapsedMs, prepRemainingMs: m.prepRemainingMs, readyIds: [...this.seats.values()].filter((s) => s.ready).map((s) => s.seatId) });
  }

  ready(playerId: string) {
    const s = this.byPlayer.get(playerId);
    if (!s || this.match.phase !== 'prep') return;
    s.ready = true;
    this.broadcastPhase();
    this.maybeSkipPrep();
  }

  /** Preparation ends early once every connected human pressed Ready. */
  private maybeSkipPrep() {
    if (this.match.phase !== 'prep') return;
    const connected = [...this.seats.values()].filter((s) => s.send);
    if (connected.length && connected.every((s) => s.ready)) {
      this.match.skipPrep();
      this.lastPhase = this.match.phase;
      this.broadcastPhase();
    }
  }

  /** Server-side order validation and execution. The client's own preview never counts. */
  order(playerId: string, req: unknown): { ok: boolean; error?: string; clientOrderId: string } {
    const s = this.byPlayer.get(playerId);
    const cid = typeof (req as OrderRequest)?.clientOrderId === 'string' ? (req as OrderRequest).clientOrderId.slice(0, 80) : '';
    if (!s) return { ok: false, error: 'You are not in this match.', clientOrderId: cid };
    const shapeErr = checkOrderShape(req);
    if (shapeErr) return { ok: false, error: shapeErr, clientOrderId: cid };
    if (this.match.phase !== 'live') return { ok: false, error: this.match.phase === 'prep' ? 'Trading opens when the preparation phase ends.' : 'The match has ended.', clientOrderId: cid };
    if (this.match.isOut(s.seatId)) return { ok: false, error: 'You are out of this match.', clientOrderId: cid };
    const now = Date.now();
    s.orderTimes = s.orderTimes.filter((t) => now - t < 10_000);
    if (s.orderTimes.length >= 60) return { ok: false, error: 'Too many orders. Slow down for a few seconds.', clientOrderId: cid };
    s.orderTimes.push(now);
    const r = this.competitor(s.seatId).account.submit(req as OrderRequest);
    this.syncAccount(s);
    return r.ok ? { ok: true, clientOrderId: cid } : { ok: false, error: r.error, clientOrderId: cid };
  }

  cancel(playerId: string, orderId: unknown): boolean {
    const s = this.byPlayer.get(playerId);
    if (!s || typeof orderId !== 'string' || this.match.phase !== 'live' || this.match.isOut(s.seatId)) return false;
    const ok = this.competitor(s.seatId).account.cancel(orderId);
    this.syncAccount(s);
    return ok;
  }

  history(playerId: string, symbol: unknown) {
    const s = this.byPlayer.get(playerId);
    if (!s?.send || typeof symbol !== 'string' || !this.match.market.hasAsset(symbol)) return;
    const b = encodeBars(this.match.market, 0, [symbol]);
    s.send({ t: 'history', symbol, barsFrom: b.barsFrom, bars: b.bars });
  }

  /** 0.3.32 admin panel: end the match now. It settles normally on the current standings. */
  endNow() { this.finish(); }

  /** 0.3.32 admin panel: call the match off. Nobody gets a result, LP or money. */
  callOff(reason: string) {
    if (this.finished) return;
    this.finished = true;
    this.stop();
    for (const id of [...this.spectators.keys()]) this.unspectate(id, reason);
    this.toHumans({ t: 'matchCancelled', reason, requeued: false, matchId: this.id });
    this.log('called off by the NULL team');
  }

  // ---------------------------------------------------------------- 0.3.54 admin panel: a running match
  /** News and price moves only exist on the practice market, and ranked is always left alone. Returns why not, or the market. */
  private practice(): SimulatedMarketSession | string {
    const mk = this.match.market;
    if (this.mode === 'ranked') return 'Ranked matches cannot be changed while they run: LP has to mean the same for everyone.';
    if (!(mk instanceof SimulatedMarketSession)) return 'This match plays real price history, which is never changed.';
    if (this.finished || this.match.phase !== 'live') return 'Trading has not started yet, or the match is over.';
    return mk;
  }
  /** Publish a headline to everyone in the match. It moves no price. Returns an error, or null. */
  addNews(title: string, body: string, symbol: string | null): string | null {
    const mk = this.practice();
    if (typeof mk === 'string') return mk;
    if (symbol && !mk.hasAsset(symbol)) return 'That coin is not in this match.';
    mk.inject({ at: 0, span: 0, move: 0, target: symbol ? { kind: 'symbol', symbol } : { kind: 'market' }, headline: { title, body } });
    return null;
  }
  /** Move one coin, or the whole market (null), by about this much over some seconds of the match. Returns an error, or null. */
  addMove(symbol: string | null, move: number, seconds: number): string | null {
    const mk = this.practice();
    if (typeof mk === 'string') return mk;
    const asset = symbol ? mk.assets.find((a) => a.symbol === symbol) : null;
    if (symbol && !asset) return 'That coin is not in this match.';
    mk.inject({ at: 0, span: (seconds * 1000) / this.match.tickRealMs / mk.sessionTicks, move: asset ? exact(asset, move) : move, vol: 1.4, volume: 5, depth: 3, target: symbol ? { kind: 'symbol', symbol } : { kind: 'market' } });
    return null;
  }
  /** Turn a player's Autopilot off. What it bought stays theirs. */
  stopAutopilot(playerId: string): boolean {
    const s = this.byPlayer.get(playerId);
    if (!s || !this.match.setAutopilotFor(s.seatId, null)) return false;
    this.syncPilot(s); this.syncAccount(s);
    return true;
  }
  /** Start trading now, for everyone. */
  openTrading(): boolean {
    if (this.finished || this.match.phase !== 'prep') return false;
    this.match.skipPrep();
    this.lastPhase = this.match.phase;
    this.broadcastPhase();
    return true;
  }

  /** 0.3.32 admin panel: standings with who is who. */
  overview() {
    return {
      id: this.id, format: this.format, preset: this.preset, mode: this.mode, market: this.match.market.kind, phase: this.match.phase,
      startedAt: new Date(this.startedAt).toISOString(), liveElapsedMs: Math.round(this.match.liveElapsedMs), liveMs: this.match.config.matchSeconds * 1000, spectators: this.spectators.size,
      // 0.3.54
      scenario: this.match.twist ? { name: this.match.twist.name, rule: this.match.twist.rule } : null, pot: this.match.pot, knockedOut: this.match.outs.length, nextOutMs: this.match.nextOutMs,
      coins: this.match.market.kind === 'synthetic' ? this.match.market.assets.map((a) => a.symbol) : [],
      seats: this.match.competitors.map((c) => {
        const h = this.seats.get(c.id);
        return { name: c.name, team: c.teamId, playerId: h && !h.left ? h.playerId : null, human: !!h, left: !!h?.left, connected: !!h?.send, equity: Math.round(c.account.equity() * 100) / 100, trades: c.account.trades.length, out: this.match.isOut(c.id), autopilot: this.match.autopilotOf(c.id)?.model.label ?? null };
      }).sort((a, b) => b.equity - a.equity),
    };
  }

  private finish() {
    if (this.finished) return;
    this.finished = true;
    this.stop();
    const m = this.match;
    m.settle();
    const curves: Record<string, number[]> = {};
    for (const c of m.competitors) curves[c.id] = [...c.equityCurve, c.account.equity()];
    const results = [...this.seats.values()].filter((s) => !s.left).map((s) => {
      const result = m.resultFor(s.seatId);
      return { playerId: s.playerId, result, profit: bankedProfit(result), curves };
    });
    for (const id of [...this.spectators.keys()]) this.unspectate(id, 'The match is over.');
    this.log(`settled: ${results.map((r) => `${this.byPlayer.get(r.playerId)?.name} #${r.result.player.placement} ${r.profit.toFixed(2)}`).join(', ')}`);
    this.opts.onSettled(this, results);
  }
}

export function checkOrderShape(req: unknown): string | null {
  if (!req || typeof req !== 'object') return 'Malformed order.';
  const r = req as Record<string, unknown>;
  if (typeof r.clientOrderId !== 'string' || !r.clientOrderId || r.clientOrderId.length > 80) return 'Missing client order id.';
  if (typeof r.symbol !== 'string' || r.symbol.length > 20) return 'Unknown asset.';
  if (r.side !== 'buy' && r.side !== 'sell') return 'Side must be buy or sell.';
  if (typeof r.type !== 'string' || !ORDER_TYPES.has(r.type)) return 'Unknown order type.';
  if (typeof r.quantity !== 'number' || !Number.isFinite(r.quantity) || r.quantity <= 0) return 'Quantity must be a positive number.';
  for (const k of ['limitPrice', 'triggerPrice', 'trailPct', 'boost']) if (r[k] !== undefined && (typeof r[k] !== 'number' || !Number.isFinite(r[k] as number))) return 'Prices must be numbers.';
  if (r.short !== undefined && r.short !== true) return 'Malformed order.';
  const allowed = new Set(['clientOrderId', 'symbol', 'side', 'type', 'quantity', 'limitPrice', 'triggerPrice', 'trailPct', 'short', 'boost']);
  for (const k of Object.keys(r)) if (!allowed.has(k)) return `Unexpected field ${k}.`;
  return null;
}

/** A scenario's exact mix of stories stays on the server. */
function publicMarket({ stories: _s, ...rest }: MatchConfig['market']): MatchConfig['market'] { void _s; return rest; }

function hashStr(s: string) { let h = 0; for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0; return h; }

function scalarsKey(s: AccountState) {
  return JSON.stringify([s.cash, s.reserved, s.realizedPnl, s.feesPaid, s.slippagePaid, s.positions, s.cycles, s.seq]);
}

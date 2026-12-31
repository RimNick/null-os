/**
 * RemoteMatch: an online match as seen by one client. It has the same members the
 * match screen, order entry, recap and review read from LocalMatch, but every
 * decision is the server's: the clock, prices, fills, balances and the result.
 *
 * Orders are previewed instantly on a mirrored PaperAccount (same engine, same
 * revealed quote) and then replaced by the server's account state when it arrives.
 */
import { FORMATS, type Competitor, type MatchFormat, type MatchPhase, type MatchResult, type MatchSetup } from '../../core/match/match';
import { nextKnockoutMs, type Out } from '../../core/match/standing';
import type { BountyView } from '../../core/match/bounty';
import { potNow, type Pot } from '../../core/match/pot';
import { SPOT_RULES, type MatchConfig, type TradeRules } from '../../core/config';
import type { Headline } from '../../core/market/types';
import { PaperAccount, type AccountState } from '../../core/trading/account';
import type { ExecutionConfig } from '../../core/config';
import type { MarketView } from '../../core/trading/account';
import type { OrderRequest, SubmitResult } from '../../core/trading/types';
import { MirrorMarketSession } from '../../core/net/mirror';
import type { SeasonStep } from '../../core/season/season';
import { applyAccountDelta, b64ToF32, unpackFrame, type AutopilotInfo, type MatchExtras, type MatchStart, type QueueMode, type SeasonBank, type Seat, type ServerMsg } from '../../core/net/protocol';
import { THOUGHT_LIMIT, type AutopilotChoice, type Thought } from '../../core/match/autopilot';
import { twistById, type TwistDef } from '../../core/match/twists';
import type { SpinOutcome } from '../../core/loot/loot';
import { EmoteLimiter, emoteById, type EmoteId } from '../../core/match/emotes';
import type { SeenTrade } from '../../core/match/rivalTrades';
import type { BestTrade } from '../../core/scoring/bestTrade';
import type { NetClient } from './connection';

/** Account of another seat: the server only shares its equity (for the live leaderboard). */
class SeatAccount extends PaperAccount {
  remoteEquity: number | null = null;
  constructor(id: string, cap: number, m: MarketView, cfg: ExecutionConfig, private mine: boolean, rules: TradeRules) { super(id, cap, m, cfg, rules); }
  override equity(): number { return this.mine || this.remoteEquity === null ? super.equity() : this.remoteEquity; }
}

export type RemoteCompetitor = Competitor & { human: boolean; connected?: boolean; left?: boolean; rank?: string; level?: number; seasonBank?: number; banner?: string; best?: BestTrade };

export class RemoteMatch {
  readonly online = true as const;
  /** 0.3.18: 'casual' online matches pay into the Seasonal Bank with no LP and allow the Autopilot. */
  readonly mode: QueueMode;
  /** 0.3.18 Casual: the Autopilot the server runs for this seat, and what it has been thinking. */
  autopilot: { model: AutopilotInfo } | null = null;
  readonly thoughts: Thought[] = [];
  readonly matchId: string;
  readonly setup: MatchSetup & { preset: string };
  readonly market: MirrorMarketSession;
  readonly competitors: RemoteCompetitor[];
  readonly player: RemoteCompetitor;
  readonly actions: never[] = [];
  readonly teamNames: string[];
  /** 0.3.40: from the server. A server that sends none is older: no shorts, boosts or trailing stops. */
  readonly rules: TradeRules;
  readonly trailing: boolean;
  /** 0.3.40 Casual: the server's scenario. Null when there is none, or when this version does not know it. */
  readonly twist: TwistDef | null;
  /** 0.3.40 Last Trader Standing and the bounty, as the server last sent them. */
  outs: Out[] = [];
  sittingOut: string[] = [];
  bounty: BountyView | null = null;
  /** 0.3.51: the others' trades, as the server lets them be seen. Empty on an older server. */
  seenTrades: SeenTrade[] = [];
  phase: MatchPhase;
  prepElapsedMs = 0;
  liveElapsedMs: number;
  result: MatchResult | null = null;
  /** What the match did for the Seasonal Bank milestones and the global leaderboard (absent from older servers). */
  season: SeasonStep | undefined;
  /** 0.3.44: what the rewards wheel gave for this match. */
  loot: SpinOutcome | null = null;
  bank: SeasonBank | null = null;
  profit: number | null = null;
  readyIds = new Set<string>();
  /** 0.3.10: watching, not playing. Orders are refused locally; the server would refuse them too. */
  readonly spectating: boolean;
  /** Set when a watched match ends: final standings from the server. */
  spectateEnd: Extract<ServerMsg, { t: 'spectateEnd' }> | null = null;
  onHeadlines?: (h: Headline[]) => void;
  onTick?: () => void;
  onEmote?: (id: string, emote: EmoteId) => void;
  /** The server passes emotes on (an older one does not). */
  readonly emotesOn: boolean;
  private readonly emoteLimit = new EmoteLimiter();
  /** Server messages worth showing the player (rejected orders, connection changes). */
  onNotice?: (text: string, kind: 'error' | 'info') => void;
  private prepRemaining: number;
  private serverLiveMs: number;
  private notifiedFills = new Set<string>();
  private notifiedTrades = new Set<string>();
  private offs: Array<() => void> = [];

  constructor(readonly net: NetClient, start: MatchStart) {
    this.matchId = start.matchId;
    this.spectating = !!start.spectator;
    this.mode = start.mode ?? 'ranked';
    this.setup = { seed: start.seed, format: start.format, config: start.config, playerName: net.name, partyNames: [], marketSource: start.market.kind === 'historical' ? { kind: 'historical', packId: 'server' } : { kind: 'synthetic' }, preset: start.preset, ...(start.pot ? { stake: start.pot.stake } : {}) };
    this.teamNames = start.teamNames;
    this.market = new MirrorMarketSession(start.market, start.tickIndex, unpackFrame(start.frame));
    this.market.applyBars(start.barsFrom, b64ToF32(start.bars));
    this.market.setHeadlines(start.headlines, start.events);
    this.market.onNeedHistory = (symbol) => { this.net.send({ t: 'history', symbol }); };
    const cfg = start.config;
    this.rules = start.rules ?? SPOT_RULES;
    this.trailing = !!start.rules;
    this.emotesOn = !!start.emotes;
    this.twist = twistById(start.twist) ?? null;
    this.competitors = start.seats.map((s) => this.makeCompetitor(s, cfg, s.id === start.seatId));
    this.player = this.competitors.find((c) => c.id === start.seatId)!;
    this.phase = start.phase;
    this.liveElapsedMs = this.serverLiveMs = start.liveElapsedMs;
    this.prepRemaining = start.prepRemainingMs;
    this.applyStart(start, true);
    this.offs.push(
      net.on('tick', (m) => this.onTickMsg(m)),
      net.on('account', (m) => this.importAccount(m.state)),
      net.on('accountDelta', (m) => { if (this.accountState) this.importAccount(applyAccountDelta(this.accountState, m.delta)); }),
      net.on('phase', (m) => this.onPhase(m)),
      net.on('history', (m) => this.market.applyBars(m.barsFrom, b64ToF32(m.bars), [m.symbol])),
      net.on('matchStart', (m) => { if (m.matchId === this.matchId) this.applyStart(m, false); }),
      net.on('result', (m) => this.onResult(m)),
      net.on('spectateEnd', (m) => { if (m.matchId === this.matchId && this.spectating) { this.spectateEnd = m; this.phase = 'settled'; this.onTick?.(); } }),
      net.on('autopilot', (m) => this.onAutopilot(m)),
      // Your own is already on screen: it shows the moment you press it.
      net.on('emote', (m) => { const e = emoteById(m.emote); if (e && (this.spectating || m.seatId !== this.player.id)) this.onEmote?.(m.seatId, e.id); }),
      net.on('orderAck', (m) => { if (!m.ok && m.error) this.onNotice?.(`Server rejected the order: ${m.error}`, 'error'); }),
      net.on('seat', (m) => { const c = this.competitors.find((x) => x.id === m.seatId); if (c) { c.connected = m.connected; c.left = m.left; } if (c && m.left && this.isOut(c.id)) return; if (c && c !== this.player && m.left) this.onNotice?.(`${c.name} left the match and finishes last.${this.lastStanding ? ' Nobody is left against you: play on, or end the match from the menu.' : ''}`, 'info'); else if (c && c !== this.player) this.onNotice?.(`${c.name} ${m.connected ? 'reconnected' : 'lost connection (their positions stay open)'}.`, 'info'); }),
    );
    const offStatus = net.onStatus((s) => {
      if (s === 'reconnecting') this.onNotice?.('Connection lost. Reconnecting… the match keeps running on the server.', 'error');
    });
    this.offs.push(() => void offStatus());
  }

  private makeCompetitor(s: Seat, cfg: MatchConfig, mine: boolean): RemoteCompetitor {
    const account = new SeatAccount(s.id, cfg.startingCapital, this.market, cfg.execution, mine, this.rules);
    return { id: s.id, name: s.name, isPlayer: mine, isBot: s.isBot, human: s.human, connected: s.connected, left: s.left, rank: s.rank, level: s.level, seasonBank: s.seasonBank, avatar: s.avatar, banner: s.banner, best: s.best, teamId: s.teamId, account, equityCurve: [cfg.startingCapital], exposureCurve: [0] };
  }

  /** Full state from the server: first join, or resync after a reconnect. */
  private applyStart(s: MatchStart, first: boolean) {
    if (!first) {
      this.market.applyFrame(s.tickIndex, unpackFrame(s.frame));
      this.market.applyBars(s.barsFrom, b64ToF32(s.bars));
      this.market.setHeadlines(s.headlines, s.events);
      this.market.resetRequests();
      this.onNotice?.('Reconnected. You are back in the match.', 'info');
    }
    s.seats.forEach((seat, i) => {
      const c = this.competitors.find((x) => x.id === seat.id);
      if (!c) return;
      c.connected = seat.connected;
      c.left = seat.left;
      const eq = s.equity[i] ?? [];
      if (s.equityFrom === 0 && eq.length) c.equityCurve.splice(0, c.equityCurve.length, ...eq);
      else if (eq.length) c.equityCurve.splice(s.equityFrom, c.equityCurve.length, ...eq);
      (c.account as SeatAccount).remoteEquity = eq.length ? eq[eq.length - 1] : null;
    });
    this.phase = s.phase;
    this.serverLiveMs = this.liveElapsedMs = s.liveElapsedMs;
    this.prepRemaining = s.prepRemainingMs;
    this.readyIds = new Set(s.readyIds);
    this.importAccount(s.account, first);
    this.applyExtras(s.extras);
    this.seenTrades = s.trades ?? [];
    if (this.mode !== 'ranked') {
      this.autopilot = s.autopilot ? { model: s.autopilot } : null;
      this.thoughts.splice(0, this.thoughts.length, ...(s.thoughts ?? []));
    }
  }

  private applyExtras(e?: MatchExtras) { if (e) { this.outs = e.outs; this.sittingOut = e.sittingOut; this.bounty = e.bounty; } }
  isOut(id: string) { return this.outs.some((o) => o.id === id); }
  get nextOutMs(): number | null { return this.phase === 'settled' ? null : nextKnockoutMs(this.config, this.liveElapsedMs, this.competitors.filter((c) => !this.isOut(c.id)).length); }

  private onAutopilot(m: Extract<ServerMsg, { t: 'autopilot' }>) {
    this.autopilot = m.model ? { model: m.model } : null;
    this.thoughts.push(...m.thoughts);
    if (this.thoughts.length > THOUGHT_LIMIT) this.thoughts.splice(0, this.thoughts.length - THOUGHT_LIMIT);
    if (m.error) this.onNotice?.(m.error, 'error');
    this.onTick?.();
  }

  /** Casual only, and never while watching. The server runs the model; nothing trades on this computer. */
  get autopilotAllowed() { return (this.mode === 'casual' || this.mode === 'standing') && !this.spectating && !this.isOut(this.player.id); }
  setAutopilot(choice: AutopilotChoice | null): boolean {
    if (!this.autopilotAllowed || this.phase === 'settled') return false;
    if (!this.net.online) { this.onNotice?.('Not connected to the match server. Reconnecting…', 'error'); return false; }
    this.net.send({ t: 'autopilot', choice });
    return true;
  }

  private accountState: AccountState | null = null;
  private importAccount(state: AccountState, silent = false) {
    this.accountState = state;
    const a = this.player.account;
    a.importState(state);
    for (const f of a.fills) if (!this.notifiedFills.has(f.id)) { this.notifiedFills.add(f.id); if (!silent) a.onFill?.(f); }
    for (const t of a.trades) if (!this.notifiedTrades.has(t.id)) { this.notifiedTrades.add(t.id); if (!silent) a.onTradeCompleted?.(t); }
  }

  private onTickMsg(m: Extract<ServerMsg, { t: 'tick' }>) {
    this.market.applyFrame(m.tickIndex, unpackFrame(m.frame), m.headlines, m.events);
    this.competitors.forEach((c, i) => {
      const eq = m.equity[i];
      if (eq === undefined) return;
      (c.account as SeatAccount).remoteEquity = eq;
      c.equityCurve.push(eq);
      const mineEq = c.account.equity();
      c.exposureCurve.push(c === this.player && mineEq > 0 ? c.account.positionValue() / mineEq : 0);
    });
    this.applyExtras(m.extras);
    if (m.trades) this.seenTrades = [...this.seenTrades, ...m.trades].slice(-400);
    this.phase = m.phase;
    this.serverLiveMs = this.liveElapsedMs = Math.max(this.liveElapsedMs, m.liveElapsedMs);
    this.prepRemaining = m.prepRemainingMs;
    if (m.headlines?.length) this.onHeadlines?.(m.headlines);
    this.onTick?.();
  }

  private onPhase(m: Extract<ServerMsg, { t: 'phase' }>) {
    if (m.phase !== 'settled') this.phase = m.phase; // 'settled' waits for the result message
    this.serverLiveMs = this.liveElapsedMs = m.liveElapsedMs;
    this.prepRemaining = m.prepRemainingMs;
    this.readyIds = new Set(m.readyIds);
  }

  private onResult(m: Extract<ServerMsg, { t: 'result' }>) {
    if (this.result) return;
    this.result = m.result;
    this.season = m.season;
    this.loot = m.loot ?? null;
    this.bank = m.bank;
    this.profit = m.profit;
    for (const c of this.competitors) { const curve = m.curves[c.id]; if (curve) c.equityCurve.splice(0, c.equityCurve.length, ...curve.slice(0, -1)); }
    this.market.setAnnotations(m.result.events);
    this.liveElapsedMs = this.config.matchSeconds * 1000;
    this.phase = 'settled';
    this.onTick?.();
  }

  // ---------------------------------------------------------------- LocalMatch-compatible surface
  /** Winner Takes All: everyone's money as the leaderboard shows it. The server settles the real one. */
  get pot(): Pot | null { return this.setup.stake ? potNow(this.setup.stake, this.competitors.map((c) => ({ isBot: c.isBot, money: c.account.equity() }))) : null; }
  get config(): MatchConfig { return this.setup.config; }
  get format(): MatchFormat { return this.setup.format; }
  get prepRemainingMs() { return Math.max(0, this.prepRemaining); }
  /** The server counts the opening as part of the time before trading, so every player sees the roll land together. */
  get introRemainingMs() { return this.phase === 'prep' && this.twist ? Math.max(0, this.prepRemaining - this.config.prepSeconds * 1000) : 0; }
  get liveRemainingMs() { return Math.max(0, this.config.matchSeconds * 1000 - this.liveElapsedMs); }
  get inFinalPhase() { return this.phase === 'live' && this.liveRemainingMs <= this.config.finalPhaseSeconds * 1000; }
  teamName(teamId: number) { return this.teamNames[teamId] ?? `Team ${teamId + 1}`; }
  get teams() { return FORMATS[this.setup.format].teams; }

  /** Local clock interpolation between server messages (the server stays authoritative). */
  update(dtMs: number) {
    if (this.phase === 'prep') this.prepRemaining = Math.max(0, this.prepRemaining - dtMs);
    else if (this.phase === 'live') {
      const tickMs = (this.market.config.tickSeconds * 1000) / this.config.acceleration;
      this.liveElapsedMs = Math.min(this.config.matchSeconds * 1000, this.serverLiveMs + tickMs * 1.5, this.liveElapsedMs + dtMs);
    }
  }

  /** "Ready" ends preparation early only when every connected human is ready. */
  skipPrep() {
    if (this.phase !== 'prep' || this.spectating) return;
    this.net.send({ t: 'ready' });
    this.readyIds.add(this.player.id);
    const humans = this.competitors.filter((c) => c.human && c.connected !== false);
    if (humans.length > 1) this.onNotice?.(`Ready. Waiting for ${humans.filter((c) => !this.readyIds.has(c.id)).map((c) => c.name).join(', ') || 'the server'}…`, 'info');
  }

  submitOrder(req: OrderRequest): SubmitResult {
    if (this.spectating) return { ok: false, error: 'You are watching this match. Orders are off.' };
    if (this.phase !== 'live') return { ok: false, error: this.phase === 'prep' ? 'Trading opens when the preparation phase ends.' : 'The match has ended.' };
    if (this.isOut(this.player.id)) return { ok: false, error: 'You are out of this match.' };
    if (!this.net.online) return { ok: false, error: 'Not connected to the match server. Reconnecting…' };
    const a = this.player.account;
    const predicted = a.submit(req);
    for (const f of a.fills) this.notifiedFills.add(f.id);
    for (const t of a.trades) this.notifiedTrades.add(t.id);
    this.net.send({ t: 'order', req });
    return predicted;
  }

  cancelOrder(orderId: string): boolean {
    if (this.spectating) return false;
    if (this.phase !== 'live' || !this.net.online) return false;
    const ok = this.player.account.cancel(orderId);
    this.net.send({ t: 'cancel', orderId });
    return ok;
  }

  get emoteWaitMs() { return this.emoteLimit.waitMs(performance.now()); }
  emote(emote: EmoteId): boolean {
    if (!this.emotesOn || this.spectating || this.phase === 'settled' || !this.net.online || !this.emoteLimit.take(performance.now())) return false;
    this.net.send({ t: 'emote', emote });
    this.onEmote?.(this.player.id, emote);
    return true;
  }

  /** 0.3.30: every other player has left, so ending the match now is not a forfeit. */
  get lastStanding() { return this.competitors.every((c) => c === this.player || !!c.left); }

  /** 0.3.30: leave for good. The server sells everything and answers with this player's result. */
  leave() {
    if (this.spectating || this.phase === 'settled') return;
    if (!this.net.online) { this.onNotice?.('Not connected to the match server, so you cannot leave yet. Reconnecting…', 'error'); return; }
    this.net.send({ t: 'leave' });
    if (this.leaveTimer) clearTimeout(this.leaveTimer);
    this.leaveTimer = setTimeout(() => { if (!this.result) this.onNotice?.('The server did not let you leave. It may be running an older version.', 'error'); }, 6000);
  }
  private leaveTimer: ReturnType<typeof setTimeout> | null = null;

  settle(): MatchResult {
    if (!this.result) throw new Error('The server has not sent the result yet.');
    return this.result;
  }

  dispose() { if (this.leaveTimer) clearTimeout(this.leaveTimer); for (const o of this.offs) o(); this.offs = []; }
}

import type { MatchConfig } from '../config';
import type { HuntView } from './hunts';

/**
 * The bounty on the leader (0.3.40, rules agreed with the owner). Holding first puts a bounty on you, and what you do in
 * the match makes it bigger: Bronze, Silver, Gold, Most Wanted. Taking first and keeping it for a while pays the bounty and
 * starts it again from nothing; holding first to the end pays the leader their own; nothing can be claimed in the last
 * seconds. The money comes from the game, never from the leader. Sizes never depend on rank, level or cosmetics.
 *
 * Against farming: nobody is paid twice for overtaking the same player, and the trades that raised one bounty never count
 * towards that player's next one.
 */
export type BountyLevel = 0 | 1 | 2 | 3 | 4;
export const BOUNTY_NAMES = ['', 'Bronze', 'Silver', 'Gold', 'Most Wanted'] as const;
export type BountyClaim = { by: string; /** The leader who was overtaken; the same as `by` when they held on to the end. */ from: string; level: BountyLevel; amount: number; tick: number };
export type BountyView = {
  /** Who carries the bounty now, its size and what it is worth (paper dollars). Level 0 = nothing on their head yet. */
  holder: string | null; level: BountyLevel; amount: number;
  /** Someone else is first and has to hold it this much longer to be paid. */
  challenger: string | null; holdMs: number;
  /** The last seconds: no more claims. */
  closed: boolean;
  claims: BountyClaim[];
} & HuntView;
/** A finished trade, as far as the bounty cares. */
export type Feat = { openedTick?: number; closedTick: number; netPnl: number };
/** One trader still in the match, best first. */
export type Standing = { id: string; teamId: number; equity: number; /** Bounty money already in `equity`. */ bonus?: number; trades: readonly Feat[] };

/** A Mega win makes at least this share of the starting money in one trade (also the match screen's Mega win). */
export const MEGA_WIN_SHARE = 0.05;

export class BountyTracker {
  private holder: string | null = null;
  private level: BountyLevel = 0;
  private challenger: string | null = null;
  private held = 0;
  private waited = 0;
  private closed = false;
  readonly claims: BountyClaim[] = [];
  /** Trades up to this tick already counted towards an earlier bounty on this player. */
  private spent = new Map<string, number>();
  private readonly hold: number;
  private readonly closeAt: number;
  private readonly tickMs: number;

  constructor(private readonly config: MatchConfig, private readonly sessionTicks: number) {
    this.tickMs = (config.market.tickSeconds * 1000) / config.acceleration;
    const b = config.bounty!;
    const ticks = (s: number) => Math.max(1, Math.round((s * 1000) / this.tickMs));
    this.hold = ticks(b.holdSeconds);
    this.closeAt = sessionTicks - ticks(b.closedSeconds);
  }

  private get amount() { return this.level ? Math.round(this.config.bounty!.worth[this.level - 1] * this.config.startingCapital * 100) / 100 : 0; }

  view(): BountyView {
    return { holder: this.holder, level: this.level, amount: this.amount, challenger: this.challenger, holdMs: this.challenger ? Math.max(0, (this.hold - this.waited) * this.tickMs) : 0, closed: this.closed, claims: this.claims };
  }

  private crown(id: string | null, held = 0) { this.holder = id; this.level = 0; this.held = held; this.calm(); }
  private calm() { this.challenger = null; this.waited = 0; }

  /** What the leader has earned so far. A bounty only ever grows while the same player holds it. */
  private earned(me: Standing, second: Standing | undefined): BountyLevel {
    const b = this.config.bounty!, cap = this.config.startingCapital;
    if (this.held < this.hold) return 0;
    const from = this.spent.get(me.id) ?? -1;
    let run = 0, streak = false, mega = false;
    for (const t of me.trades) {
      if (t.closedTick <= from) continue;
      run = t.netPnl > 0 ? run + 1 : 0;
      streak ||= run >= b.streak;
      mega ||= t.netPnl >= cap * MEGA_WIN_SHARE;
    }
    const gold = mega || this.held >= this.sessionTicks * b.goldShare;
    if ((gold || this.level >= 3) && second && me.equity - second.equity >= b.farAhead * cap) return 4;
    return gold ? 3 : streak || this.held >= this.sessionTicks * b.silverShare ? 2 : 1;
  }

  /** One market tick. `order` is everyone still playing, best first. Returns the claim to pay, if any. */
  step(sessionTick: number, tick: number, order: Standing[]): BountyClaim | null {
    // Whoever carried it is gone (knocked out or left): it starts again with the next leader.
    if (this.holder && !order.some((s) => s.id === this.holder)) this.crown(null);
    this.closed = sessionTick > this.closeAt;
    if (this.closed) { this.calm(); return null; }
    const top = order[0];
    // First place counts only with a profit from trading (bounty money left out), so nobody leads by not playing.
    if (!top || top.equity - (top.bonus ?? 0) <= this.config.startingCapital) { this.calm(); return null; }
    if (!this.holder) this.crown(top.id);
    if (top.id === this.holder) {
      this.held++;
      this.calm();
      this.level = Math.max(this.level, this.earned(top, order[1])) as BountyLevel;
      return null;
    }
    const old = order.find((s) => s.id === this.holder)!;
    // A teammate taking over carries the same bounty on: nobody is paid by their own team.
    if (old.teamId === top.teamId) { this.holder = top.id; this.calm(); return null; }
    if (this.challenger !== top.id) { this.challenger = top.id; this.waited = 0; }
    if (++this.waited < this.hold) return null;
    const claim: BountyClaim = { by: top.id, from: old.id, level: this.level, amount: this.amount, tick };
    this.spent.set(old.id, tick);
    this.crown(top.id, this.hold);
    if (!claim.level || this.claims.some((c) => c.by === claim.by && c.from === claim.from)) return null;
    this.claims.push(claim);
    return claim;
  }

  /** The match is over: a leader who still holds first collects their own bounty. */
  finish(tick: number, order: Standing[]): BountyClaim | null {
    this.calm();
    this.closed = true;
    if (!this.holder || !this.level || order[0]?.id !== this.holder || order[0].equity - (order[0].bonus ?? 0) <= this.config.startingCapital) return null;
    const claim: BountyClaim = { by: this.holder, from: this.holder, level: this.level, amount: this.amount, tick };
    this.claims.push(claim);
    this.crown(null);
    return claim;
  }
}

import type { MatchConfig } from '../config';
import { createRng } from '../rng';
import type { Standing } from './bounty';

/**
 * Bounties beside the one on the leader (asked for by the owner on 2026-12-30).
 *
 * Challenges: a short contest everyone starts level in, so last place can win it as easily as first. Only what happens
 * inside the window counts: trades opened before it, and bounty money, do not.
 *
 * Hot streaks: a trader who is not carrying the leader's bounty gets one of their own after a run of real wins or a Mega
 * win. Whoever was behind them, makes money and then stays ahead of them for a while collects it. A trader carries
 * one at most once a match, so nobody can farm the same rival, and nobody is paid by their own team. Wins made while
 * carrying the leader's bounty do not count here.
 *
 * All of it is a function of the seed and the market ticks, so an interrupted match rebuilds exactly.
 */
export const CHALLENGES = ['trade', 'gain', 'first'] as const;
export type ChallengeKind = (typeof CHALLENGES)[number];
export type ChallengeView = {
  /** Counts up through the match, so the screen can tell a new one from the last. */
  n: number; kind: ChallengeKind; amount: number; leftMs: number;
  /** 'first' only: the profit one trade has to make. */
  target?: number;
  /** Who is winning, and what everyone who has something has so far (dollars). */
  best: string | null; scores: Record<string, number>;
};
export type RivalBounty = { on: string; amount: number; /** Someone who was behind is ahead, and has to stay there this much longer. */ chaser: string | null; holdMs: number };
export type HuntPay = { by: string; kind: ChallengeKind | 'rival'; /** 'rival': who they passed. */ from?: string; amount: number; tick: number };
/** Added to the bounty view. An older online server sends none of it. */
export type HuntView = { challenge?: ChallengeView | null; rivals?: RivalBounty[]; paid?: HuntPay[] };

type Rival = { on: string; /** Everyone seen behind, with their own money (no bounties) at that moment. */ behind: Map<string, number>; ahead: Map<string, number> };
const own = (s: Standing) => s.equity - (s.bonus ?? 0);
const cents = (x: number) => Math.round(x * 100) / 100;

export class HuntTracker {
  private readonly tickMs: number;
  private readonly starts: number[] = [];
  private readonly kinds: ChallengeKind[] = [];
  private readonly window: number;
  private readonly hold: number;
  private readonly closeAt: number;
  private open: { n: number; endsAt: number; fromTick: number; base: Map<string, number> } | null = null;
  private left = 0;
  private scores: Record<string, number> = {};
  private best: string | null = null;
  private rivals: Rival[] = [];
  private spent = new Map<string, number>();
  /** One each per match, so it stays an event. */
  private had = new Set<string>();
  readonly paid: HuntPay[] = [];

  constructor(private readonly config: MatchConfig, sessionTicks: number, seed: string) {
    this.tickMs = (config.market.tickSeconds * 1000) / config.acceleration;
    const b = config.bounty!, ticks = (s: number) => Math.max(1, Math.round((s * 1000) / this.tickMs));
    this.hold = ticks(b.holdSeconds);
    this.closeAt = sessionTicks - ticks(b.closedSeconds);
    this.window = ticks(b.challenge?.seconds ?? 1);
    if (!b.challenge) return;
    const rng = createRng(`hunts:${seed}`);
    let bag: ChallengeKind[] = [];
    for (let at = this.window * 2; at + this.window <= this.closeAt; at += this.window * 3) {
      if (!bag.length) bag = [...CHALLENGES]; // every kind once before any comes back
      this.starts.push(at);
      this.kinds.push(bag.splice(Math.floor(rng.next() * bag.length), 1)[0]);
    }
  }

  private money(share: number) { return cents(share * this.config.startingCapital); }

  view(): Required<HuntView> {
    const b = this.config.bounty!, o = this.open;
    return {
      challenge: o && { n: o.n, kind: this.kinds[o.n], amount: this.money(b.challenge!.worth), leftMs: this.left * this.tickMs, ...(this.kinds[o.n] === 'first' ? { target: this.money(b.challenge!.target) } : {}), best: this.best, scores: this.scores },
      rivals: this.rivals.map((r) => {
        const [chaser, waited] = [...r.ahead].reduce<[string | null, number]>((a, x) => (x[1] > a[1] ? x : a), [null, 0]);
        return { on: r.on, amount: this.money(b.rival!.worth), chaser, holdMs: chaser ? Math.max(0, (this.hold - waited) * this.tickMs) : 0 };
      }),
      paid: this.paid,
    };
  }

  /** One market tick. `order` is everyone still playing, best first; `holder` carries the leader's bounty. Returns what to pay. */
  step(sessionTick: number, tick: number, order: Standing[], holder: string | null): HuntPay[] {
    const won = [...this.contest(sessionTick, tick, order), ...this.chase(sessionTick, tick, order, holder)];
    this.paid.push(...won);
    return won;
  }

  private contest(sessionTick: number, tick: number, order: Standing[]): HuntPay[] {
    const rule = this.config.bounty!.challenge;
    if (!rule) return [];
    if (!this.open) {
      const n = this.starts.indexOf(sessionTick);
      if (n < 0 || order.length < 2) return [];
      this.open = { n, endsAt: sessionTick + this.window, fromTick: tick, base: new Map(order.map((s) => [s.id, own(s)])) };
      this.left = this.window; this.scores = {}; this.best = null;
      return [];
    }
    const o = this.open, kind = this.kinds[o.n];
    this.left = Math.max(0, o.endsAt - sessionTick);
    this.scores = {}; this.best = null;
    let top = 0;
    for (const s of order) {
      let v = 0;
      if (kind === 'gain') v = own(s) - (o.base.get(s.id) ?? own(s));
      else for (let i = s.trades.length - 1; i >= 0 && s.trades[i].closedTick > o.fromTick; i--) if ((s.trades[i].openedTick ?? -1) >= o.fromTick) v = Math.max(v, s.trades[i].netPnl);
      if ((v = cents(v)) <= 0) continue;
      this.scores[s.id] = v;
      if (v > top) { top = v; this.best = s.id; }
    }
    const need = this.money(kind === 'first' ? rule.target : rule.least);
    const done = kind === 'first' ? top >= need || !this.left : !this.left;
    if (!done) return [];
    this.open = null;
    return this.best && top >= need ? [{ by: this.best, kind, amount: this.money(rule.worth), tick }] : [];
  }

  private chase(sessionTick: number, tick: number, order: Standing[], holder: string | null): HuntPay[] {
    const rule = this.config.bounty!.rival, cap = this.config.startingCapital;
    if (!rule) return [];
    if (sessionTick > this.closeAt) { this.rivals = []; return []; }
    if (holder) this.spent.set(holder, tick); // their wins count towards the leader's bounty
    // Gone, or now first and carrying the leader's bounty instead.
    this.rivals = this.rivals.filter((r) => r.on !== holder && order.some((s) => s.id === r.on));
    const won: HuntPay[] = [];
    for (const r of [...this.rivals]) {
      const at = order.findIndex((s) => s.id === r.on), me = order[at];
      let first: string | null = null;
      order.forEach((s, i) => {
        if (i > at) { if (!r.behind.has(s.id)) r.behind.set(s.id, own(s)); r.ahead.delete(s.id); return; }
        if (i === at || !r.behind.has(s.id) || s.teamId === me.teamId) return;
        // The other trader falling is not enough: they have to have made money since, so nobody collects by sitting still.
        if (own(s) <= r.behind.get(s.id)!) { r.ahead.delete(s.id); return; }
        const waited = (r.ahead.get(s.id) ?? 0) + 1;
        r.ahead.set(s.id, waited);
        if (waited >= this.hold) first ??= s.id;
      });
      for (const id of r.ahead.keys()) if (!order.some((s) => s.id === id)) r.ahead.delete(id);
      if (!first) continue;
      won.push({ by: first, kind: 'rival', from: r.on, amount: this.money(rule.worth), tick });
      this.rivals = this.rivals.filter((x) => x !== r);
    }
    for (const s of order) {
      if (this.rivals.length >= rule.most) break;
      if (s.id === holder || s.id === order[0].id || this.had.has(s.id) || own(s) <= cap) continue;
      const from = this.spent.get(s.id) ?? -1, last = s.trades[s.trades.length - 1];
      if (!last || last.closedTick <= from) continue;
      let run = 0;
      for (let i = s.trades.length - 1; i >= 0 && s.trades[i].closedTick > from && s.trades[i].netPnl >= cap * rule.leastWin; i--) run++;
      if (run < rule.streak && last.netPnl < cap * rule.bigWin) continue;
      this.had.add(s.id);
      const at = order.indexOf(s);
      this.rivals.push({ on: s.id, behind: new Map(order.slice(at + 1).map((x) => [x.id, own(x)])), ahead: new Map() });
    }
    return won;
  }
}

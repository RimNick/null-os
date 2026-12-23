import { ordinal } from '../format';

/**
 * Live rivalry: watches who is just ahead of you and who is catching up, and turns it into short call-outs. Pure logic
 * (no DOM), fed with the same standings the leaderboard shows. In team formats each entrant is a team.
 */
export type Entrant = { id: string; name: string; equity: number; avatar?: string; mine: boolean };
export type CallKind = 'passedYou' | 'lostLead' | 'youPassed' | 'tookLead' | 'closeFirst' | 'chased' | 'newLeader';
export type Call = { id: number; kind: CallKind; who: Entrant; title: string; sub: string; tone: 'up' | 'down' | 'gold' | 'info' };
/** The line that is always there: the rival who matters most right now, and the money between you. */
export type RivalLine = { who: Entrant; ahead: boolean; gap: number; place: number; /** Times you passed them and they passed you. */ you: number; them: number };

/** Proposed numbers, as shares of the starting money and real milliseconds. */
export const RIVAL_RULES = {
  /** A change of places counts once it has lasted this long, so two traders level with each other don't flicker. */
  settleMs: 1200, minGap: 0.0004, stuckMs: 3500,
  /** "You're $40 off first" and "Alex is $25 behind you". They can come back after the gap has opened up again. */
  close: 0.005, chase: 0.0025, rearm: 2.2, gapRestMs: 30_000,
  /** Call-outs: time on screen, rest between two, and how long one may wait for a quiet moment. */
  showMs: 3000, restMs: 4000, staleMs: 4500, pairRestMs: 20_000, /** Changes of first place matter more, so they may repeat sooner. */ leadRestMs: 8000,
  /** The less important ones (someone closing in, a new leader) also need this much quiet before them. */
  minorRestMs: 14_000,
};
const money = (v: number) => `$${Math.max(1, Math.round(v)).toLocaleString('en-US')}`;
type Pair = { side: 'above' | 'below'; flipAt: number | null; you: number; them: number; saidAt: number };
type Waiting = { kind: CallKind; ids: string[]; at: number };
const RANK: Record<CallKind, number> = { lostLead: 6, tookLead: 6, passedYou: 5, youPassed: 4, closeFirst: 3, chased: 2, newLeader: 1 };

export class RivalryTracker {
  private pairs = new Map<string, Pair>();
  private waiting: Waiting | null = null;
  private freeAt = 0;
  private lastAt = -Infinity;
  private seq = 0;
  private leader: { id: string; next: string; since: number } | null = null;
  private armed = { closeFirst: true, chased: true };
  private restUntil = { closeFirst: 0, chased: 0 };
  constructor(private readonly capital: number, private readonly words: { me: string; first: string } = { me: 'you', first: 'You' }) {}

  /** `rows` best first, only those still playing. `busy`: something bigger is on screen, so hold call-outs back. */
  step(now: number, rows: readonly Entrant[], busy = false): { line: RivalLine | null; call: Call | null } {
    const R = RIVAL_RULES, at = rows.findIndex((r) => r.mine), me = rows[at];
    if (!me || rows.length < 2) return { line: null, call: null };
    const above: string[] = [], below: string[] = [];
    let was = 1;
    for (const p of this.pairs.values()) if (p.side === 'above') was++;
    rows.forEach((r, i) => {
      if (r.mine) return;
      const side = i < at ? 'above' as const : 'below' as const;
      const p = this.pairs.get(r.id);
      if (!p) { this.pairs.set(r.id, { side, flipAt: null, you: 0, them: 0, saidAt: -Infinity }); return; }
      if (p.side === side) { p.flipAt = null; return; }
      p.flipAt ??= now;
      const wait = now - p.flipAt;
      if (wait < R.settleMs || (Math.abs(r.equity - me.equity) < this.capital * R.minGap && wait < R.stuckMs)) return;
      p.side = side; p.flipAt = null;
      if (side === 'above') p.them++; else p.you++;
      const forFirst = side === 'above' ? was === 1 : at === 0;
      if (now - p.saidAt < (forFirst ? R.leadRestMs : R.pairRestMs)) return;
      p.saidAt = now;
      (side === 'above' ? above : below).push(r.id);
    });
    for (const id of [...this.pairs.keys()]) if (!rows.some((r) => r.id === id)) this.pairs.delete(id); // out of the match
    const settled = 1 + [...this.pairs.values()].filter((p) => p.side === 'above').length;
    if (above.length) this.offer(was === 1 ? 'lostLead' : 'passedYou', above.reverse(), now);
    if (below.length) this.offer(settled === 1 ? 'tookLead' : 'youPassed', below, now);

    // Gaps worth knowing about.
    const gapUp = at > 0 ? rows[at - 1].equity - me.equity : Infinity, gapDown = at < rows.length - 1 ? me.equity - rows[at + 1].equity : Infinity;
    const gapCall = (kind: 'closeFirst' | 'chased', gap: number, limit: number, id?: string) => {
      if (gap > limit * R.rearm) this.armed[kind] = true;
      if (!id || gap > limit || gap < 1 || !this.armed[kind] || now < this.restUntil[kind]) return;
      this.armed[kind] = false; this.restUntil[kind] = now + R.gapRestMs;
      this.offer(kind, [id], now);
    };
    gapCall('closeFirst', at === 1 && settled === 2 ? gapUp : Infinity, this.capital * R.close, rows[0].id);
    gapCall('chased', gapDown, this.capital * R.chase, rows[at + 1]?.id);

    // The lead changing hands between two others.
    const top = rows[0];
    if (!this.leader) this.leader = { id: top.id, next: top.id, since: now };
    else if (top.id === this.leader.id) this.leader.next = top.id;
    else if (top.id !== this.leader.next) { this.leader.next = top.id; this.leader.since = now; }
    else if (now - this.leader.since >= R.settleMs * 2) { const meIn = top.mine || this.leader.id === me.id; this.leader = { id: top.id, next: top.id, since: now }; if (!meIn && at > 1) this.offer('newLeader', [top.id], now); }

    const rival = at === 0 ? rows[1] : rows[at - 1], pr = this.pairs.get(rival.id);
    return { line: { who: rival, ahead: at > 0, gap: Math.abs(rival.equity - me.equity), place: at + 1, you: pr?.you ?? 0, them: pr?.them ?? 0 }, call: this.release(now, rows, at, busy) };
  }

  private offer(kind: CallKind, ids: string[], now: number) {
    const w = this.waiting;
    if (w && now - w.at < RIVAL_RULES.staleMs && RANK[w.kind] > RANK[kind]) return;
    this.waiting = { kind, ids, at: now };
  }

  /** Says the waiting call-out once the screen is quiet, with the numbers of that moment. Drops it if it is no longer true. */
  private release(now: number, rows: readonly Entrant[], at: number, busy: boolean): Call | null {
    const w = this.waiting, R = RIVAL_RULES;
    if (!w) return null;
    if (now - w.at > R.staleMs) { this.waiting = null; return null; }
    if (busy || now < this.freeAt) return null;
    this.waiting = null;
    const me = rows[at], place = (id: string) => rows.findIndex((r) => r.id === id);
    const up = w.kind === 'passedYou' || w.kind === 'lostLead' || w.kind === 'closeFirst';
    const ids = w.ids.filter((id) => { const i = place(id); return i >= 0 && (w.kind === 'newLeader' ? i === 0 : up ? i < at : i > at); });
    if ((w.kind === 'chased' || w.kind === 'newLeader') && now - this.lastAt < R.minorRestMs) return null;
    if (!ids.length || (w.kind === 'tookLead' && at !== 0) || (w.kind === 'closeFirst' && at !== 1)) return null;
    const apart = Math.abs(rows[place(ids[0])].equity - me.equity);
    if ((w.kind === 'closeFirst' && apart > this.capital * R.close * 1.2) || (w.kind === 'chased' && apart > this.capital * R.chase * 1.4)) return null; // it opened up while waiting
    const who = rows[place(ids[0])], gap = money(Math.abs(who.equity - me.equity)), p = this.pairs.get(who.id)!;
    const { me: you, first: You } = this.words;
    const others = ids.length - 1, n = others ? `${who.name} and ${others} more` : who.name;
    const hi = Math.max(p.you, p.them), lo = Math.min(p.you, p.them);
    const score = !lo || others ? '' : hi === lo ? `${hi}\u2013${lo}, all square` : `${hi}\u2013${lo} to ${p.you > p.them ? you : who.name}`;
    const say = (title: string, sub: string, tone: Call['tone']): Call => { this.lastAt = now; this.freeAt = now + R.showMs + R.restMs; return { id: ++this.seq, kind: w.kind, who, title, sub, tone }; };
    switch (w.kind) {
      case 'lostLead': return say(`${who.name} took first from ${you}`, score || `${gap} to take it back`, 'down');
      case 'passedYou': return say(p.them > 1 && !others ? `${who.name} passed ${you} again` : `${n} just passed ${you}`, score || `Now ${ordinal(at + 1)}, ${gap} behind`, 'down');
      case 'tookLead': return say(others ? `${You} passed ${n}` : `${You} took first from ${who.name}`, score || `${gap} ahead`, 'gold');
      case 'youPassed': return say(`${You} passed ${n}`, score || `Now ${ordinal(at + 1)}, ${gap} ahead`, 'up');
      case 'closeFirst': return say(`${gap} off first`, `${who.name} is right there`, 'gold');
      case 'chased': return say(`${who.name} is closing in`, `Only ${gap} behind ${you}`, 'info');
      case 'newLeader': return say(`${who.name} takes the lead`, `${gap} ahead of ${you}`, 'info');
    }
  }
}

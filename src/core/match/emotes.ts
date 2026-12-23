import { createRng, type Rng } from '../rng';
import { decodeAvatar, encodeAvatar } from '../avatar/avatar';

/**
 * Emotes: a player's own avatar reacts on the leaderboard for everyone in the match. For show only: an emote never
 * changes money, orders, bots' trades or the result, and it is not part of the match's action log.
 */
export type EmoteId = 'laugh' | 'easy' | 'cheer' | 'cash' | 'shock' | 'panic' | 'cry' | 'respect';
export type EmoteDef = {
  id: EmoteId; name: string; /** What the avatar says. */ line: string; tone: 'gold' | 'up' | 'down' | 'info';
  /** The parts that make the expression. Everything else stays the player's own. */
  face: { eyes: string; brows: string; mouth: string };
};
/** In the order of the emote panel, which is also the order of keys 1 to 8. */
export const EMOTES: EmoteDef[] = [
  { id: 'laugh', name: 'Laugh', line: 'Ha ha!', tone: 'gold', face: { eyes: 'happy', brows: 'raised', mouth: 'open' } },
  { id: 'easy', name: 'Too easy', line: 'Too easy', tone: 'gold', face: { eyes: 'wink', brows: 'doubt', mouth: 'tongue' } },
  { id: 'cheer', name: 'Celebrate', line: "Let's go!", tone: 'up', face: { eyes: 'stars', brows: 'raised', mouth: 'grin' } },
  { id: 'cash', name: 'Payday', line: 'Payday!', tone: 'up', face: { eyes: 'coins', brows: 'none', mouth: 'grin' } },
  { id: 'shock', name: 'Shocked', line: 'No way!', tone: 'info', face: { eyes: 'big', brows: 'raised', mouth: 'gasp' } },
  { id: 'panic', name: 'Panic', line: 'Sell! Sell!', tone: 'down', face: { eyes: 'spiral', brows: 'worried', mouth: 'teeth' } },
  { id: 'cry', name: 'Cry', line: 'My money...', tone: 'down', face: { eyes: 'teary', brows: 'worried', mouth: 'frown' } },
  { id: 'respect', name: 'Respect', line: 'Well played', tone: 'info', face: { eyes: 'closed', brows: 'soft', mouth: 'smile' } },
];
const byId = new Map(EMOTES.map((e) => [e.id as string, e]));
/** An emote from anywhere, including other players. Null when it is not one this version knows. */
export const emoteById = (id: unknown): EmoteDef | null => (typeof id === 'string' ? byId.get(id) ?? null : null);

/** The same avatar with the emote's expression. Glasses, masks and hats stay on. */
export function emoteFace(code: string, id: EmoteId): string {
  const a = decodeAvatar(code), e = byId.get(id);
  return a && e ? encodeAvatar({ ...a, ...e.face }) : code;
}

/** Proposed numbers. */
export const EMOTE_RULES = {
  /** Shortest wait between two emotes of one player. */
  gapMs: 2500,
  /** At most this many inside the window; then the panel rests until the oldest has aged out. */
  burst: 4, windowMs: 20_000,
  /** How long one stays on screen. */
  showMs: 2600,
  /** Simulated opponents: rest per bot, and between any two of them. */
  botGapMs: 26_000, botsGapMs: 8000,
};

/** The spam limit for one player. Used by the client, a local match and the server alike. */
export class EmoteLimiter {
  private times: number[] = [];
  constructor(private readonly slackMs = 0) {}
  /** Milliseconds until the next emote is allowed (0 = now). */
  waitMs(now: number): number {
    const r = EMOTE_RULES;
    this.times = this.times.filter((t) => now - t < r.windowMs);
    const last = this.times[this.times.length - 1];
    const gap = last === undefined ? 0 : r.gapMs - (now - last);
    const full = this.times.length >= r.burst ? r.windowMs - (now - this.times[this.times.length - r.burst]) : 0;
    return Math.max(0, gap - this.slackMs, full - this.slackMs);
  }
  /** Takes a turn. False when it is too soon. */
  take(now: number): boolean {
    if (this.waitMs(now) > 0) return false;
    this.times.push(now);
    return true;
  }
}

/** One trader as the bots see them: only what the leaderboard shows, plus their own last finished trade. */
export type EmoteSeat = { id: string; isBot: boolean; equity: number; trades: readonly { netPnl: number; closedBy: string }[] };
type Mood = { rng: Rng; /** 0.2 quiet to 1 chatty. */ chat: number; /** 0 kind to 1 cocky. */ cocky: number; last: number; seen: number };

/**
 * Simulated opponents' emotes: they react to passing, being passed, a big win or loss and to a rival's emote, like a
 * person would, and mostly stay quiet. Uses its own randomness, so their trading is the same with or without it.
 */
export class BotEmoter {
  private moods = new Map<string, Mood>();
  private order: string[] = [];
  private pending: { at: number; id: string; emote: EmoteId }[] = [];
  private lastAny = -Infinity;
  private checked = -Infinity;
  private begun: number | null = null;
  constructor(private readonly seed: string, private readonly capital: number) {}

  private mood(id: string): Mood {
    let m = this.moods.get(id);
    if (!m) { const rng = createRng(`emotes:${this.seed}:${id}`); this.moods.set(id, (m = { rng, chat: rng.range(0.2, 1), cocky: rng.next(), last: -Infinity, seen: 0 })); }
    return m;
  }

  private want(id: string, now: number, chance: number, choices: EmoteId[], delay: [number, number] = [500, 1800]) {
    const m = this.mood(id);
    if (now - m.last < EMOTE_RULES.botGapMs || this.pending.some((p) => p.id === id) || m.rng.next() > chance * m.chat) return;
    this.pending.push({ at: now + m.rng.range(...delay), id, emote: m.rng.pick(choices) });
  }

  /** Someone used an emote: bots next to them on the board may answer. */
  heard(from: string, emote: EmoteId, seats: readonly EmoteSeat[], now: number) {
    const rows = [...seats].sort((a, b) => b.equity - a.equity);
    const at = rows.findIndex((s) => s.id === from);
    if (at < 0) return;
    for (const near of [rows[at - 1], rows[at + 1]]) {
      if (!near?.isBot) continue;
      const cocky = this.mood(near.id).cocky > 0.45, ahead = near === rows[at - 1];
      const answer: EmoteId[] = emote === 'respect' ? ['respect'] : emote === 'cry' || emote === 'panic' ? (cocky ? ['laugh'] : ['respect']) : ahead && cocky ? ['easy', 'laugh'] : ['shock', 'respect'];
      this.want(near.id, now, 0.7, answer, [900, 2400]);
    }
  }

  /** Call as the match clock moves. Returns the emotes that are due now. `left` = real time to the end. */
  step(now: number, seats: readonly EmoteSeat[], left: number): { id: string; emote: EmoteId }[] {
    this.begun ??= now;
    if (now - this.checked >= 900) {
      this.checked = now;
      const rows = [...seats].sort((a, b) => b.equity - a.equity || a.id.localeCompare(b.id)).map((s) => s.id);
      const was = new Map(this.order.map((id, i) => [id, i]));
      const settled = this.order.length > 0 && now - this.begun! > 8000; // the first seconds shuffle everyone
      this.order = rows;
      seats.forEach((s) => {
        if (!s.isBot) return;
        const m = this.mood(s.id), cocky = m.cocky > 0.45;
        const fresh = s.trades.slice(m.seen);
        m.seen = s.trades.length;
        const trade = fresh.reduce<(typeof fresh)[number] | null>((a, b) => (!a || Math.abs(b.netPnl) > Math.abs(a.netPnl) ? b : a), null);
        if (trade && trade.netPnl > this.capital * 0.012) return this.want(s.id, now, 0.75, ['cash', 'cheer']);
        if (trade && (trade.closedBy === 'wiped' || trade.netPnl < -this.capital * 0.012)) return this.want(s.id, now, 0.75, trade.closedBy === 'wiped' ? ['cry'] : ['cry', 'panic']);
        const at = rows.indexOf(s.id), before = was.get(s.id);
        if (!settled || before === undefined || before === at) return;
        if (at === 0) this.want(s.id, now, 0.7, cocky ? ['easy', 'laugh', 'cheer'] : ['cheer']);
        else if (before === 0) this.want(s.id, now, 0.6, cocky ? ['shock'] : ['shock', 'respect']);
        else if (at - before >= 2) this.want(s.id, now, 0.5, ['panic', 'shock']);
        else if (before - at >= 2) this.want(s.id, now, 0.4, cocky ? ['easy', 'laugh'] : ['cheer']);
      });
      if (left < 15_000 && left > 3000 && rows.length > 1 && seats.find((s) => s.id === rows[0])?.isBot) this.want(rows[0], now, 0.25, ['easy', 'cheer']);
    }
    if (!this.pending.length || now - this.lastAny < EMOTE_RULES.botsGapMs) return [];
    const i = this.pending.findIndex((p) => p.at <= now);
    if (i < 0) return [];
    const p = this.pending.splice(i, 1)[0];
    this.pending = this.pending.filter((x) => now - x.at < 4000); // a late reaction makes no sense
    if (!seats.some((s) => s.id === p.id)) return []; // knocked out or gone meanwhile
    this.mood(p.id).last = this.lastAny = now;
    return [{ id: p.id, emote: p.emote }];
  }
}

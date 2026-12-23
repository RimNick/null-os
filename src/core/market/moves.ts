import type { Rng } from '../rng';
import type { Asset } from './assets';

/**
 * BIG MOVES (synthetic practice market only): the mix of good and bad stories that makes a match feel alive.
 *
 * Every single-coin story starts with the same kind of neutral warning (a wire headline plus unusual volume), so the
 * headline alone never says which way it ends, and some rumours come to nothing. The clues are in the chart: before a real explosion volume usually keeps building while
 * the price holds its gains; before a fake-out volume usually jumps first and then dries up; before a crash the price
 * slips while spreads widen. The story's sourcing is a second clue: real moves are usually reported by several desks,
 * false ones usually rest on one unverified post. "Usually" is deliberate: some stories show the wrong clue (`misleading`).
 *
 * The schedule is private state of the session. Clients, bots and the Autopilot only ever see revealed prices,
 * volumes and headlines, and every seat in a match sees the same ones. All numbers are balancing proposals (AGENTS.md rule 9).
 */
export type StoryKind = 'explosion' | 'fakeout' | 'coin_crash' | 'market_wave' | 'false_rumour';

type Range = [number, number];
export const BIG_MOVES = {
  /** Part of the live session where a story's warning may begin. The first and last moments stay quiet. */
  window: [0.04, 0.82] as Range,
  /** Slots left empty on purpose, so a match has calmer stretches. */
  calmSlots: 1,
  /** Chance of 0, 1 or 2 real explosions in a normal match. */
  explosionCount: [0.15, 0.55, 0.3],
  /** Share of stories whose volume pattern, and (drawn separately) whose sourcing, points the wrong way. */
  misleading: 0.2,
  /** Liquidity tiers used for single-coin stories (falls back to the smallest coins a lobby has). */
  tiers: [3, 4] as number[],
  /** Durations are fractions of the live session. */
  warn: { span: [0.045, 0.065] as Range, rise: [0.03, 0.07] as Range },
  explosion: {
    /** Peak gain over the launch price: how likely each band is, and its range. */
    sizes: [{ p: 0.75, gain: [0.6, 1.4] as Range }, { p: 0.2, gain: [1.4, 2.6] as Range }, { p: 0.05, gain: [2.6, 4] as Range }],
    launch: [0.045, 0.075] as Range,
    /** Shake-out dip just before some launches, and the pullback part-way up. */
    shakeout: { p: 0.5, dip: [0.06, 0.12] as Range }, pullback: [0.1, 0.2] as Range,
    /** Share of the gain (in log terms) lost after the top. */
    fade: [0.35, 0.8] as Range, fadeSpan: [0.05, 0.1] as Range,
  },
  fakeout: { pop: [0.07, 0.18] as Range, popSpan: [0.008, 0.014] as Range, drop: [0.18, 0.35] as Range, dropSpan: [0.008, 0.02] as Range,
    /** Share of the drop that lands in the first two ticks: stops slip, so a stop alone does not make every warning worth buying. */
    gap: [0.4, 0.65] as Range },
  crash: {
    slip: [0.03, 0.06] as Range, drop: [0.3, 0.55] as Range, dropSpan: [0.012, 0.03] as Range,
    /** Some crashes win back much of the fall; the rest only twitch. */
    reboundP: 0.5, rebound: [0.5, 0.85] as Range, reboundSpan: [0.04, 0.08] as Range, twitch: [0.05, 0.2] as Range, gap: [0.25, 0.45] as Range,
  },
  /** How rough the path is: each tick's jolt as a multiple of that stretch's average step, and how much of the last offset carries over. */
  rough: { jolt: 1.3, carry: 0.8 },
  wave: { size: [0.05, 0.09] as Range, span: [0.03, 0.06] as Range, back: [0.2, 0.7] as Range, backSpan: [0.05, 0.09] as Range },
};

/** One stretch of a story. `move` is a log return spread over `n` ticks; `volume` ramps from its first to its second value. */
export type StoryLeg = { n: number; move: number; vol: number; volume: Range; spread: number; depth: number };
export type Story = {
  kind: StoryKind;
  /** null = the whole market. */
  symbol: string | null;
  startTick: number;
  headlineTick: number;
  endTick: number;
  legs: StoryLeg[];
  /** Whole-market stories: how strongly each coin takes part. */
  react?: Float64Array;
  /** Roughness around the planned path, one log offset per tick (starts and ends near zero, so it never changes how a story ends). */
  wobble: Float64Array;
  /** The warning reads as confirmed by several desks (true) or as one unverified post. */
  sourced: boolean;
  /** Set when its headline is published. */
  id?: string;
};
/** A chosen mix of stories (Casual scenarios). Only the order, timing and coins stay random. */
export type StoryMix = {
  kinds: StoryKind[];
  /** Liquidity tiers to use instead of BIG_MOVES.tiers. */
  tiers?: number[];
  /** Peak gain of every explosion, instead of BIG_MOVES.explosion.sizes. */
  gain?: Range;
  /** How long an explosion climbs, instead of BIG_MOVES.explosion.launch. */
  launch?: Range;
  /** When every explosion's warning begins, as a fraction of the live session, instead of its slot. */
  explodeAt?: Range;
  /** The climb comes in this many legs with a scary pullback after each, instead of one pullback. */
  pulls?: number;
  /** Chance that an explosion keeps its gains. Otherwise it crashes near the top, losing this share of the gain (in log terms) in one go. */
  holds?: { p: number; crash: Range };
};
export type StoryNow = { drift: number; vol: number; volume: number; spread: number; depth: number };

/** Which stories a match gets: always a mix, in a random order. */
function deck(r: Rng, n: number, mix?: StoryMix): StoryKind[] {
  if (mix) return shuffled(r, [...mix.kinds]);
  const x = r.next(), [p0, p1] = BIG_MOVES.explosionCount;
  const booms = x < p0 ? 0 : x < p0 + p1 ? 1 : 2;
  const out: StoryKind[] = [...Array<StoryKind>(booms).fill('explosion'), 'fakeout', 'coin_crash', 'market_wave', 'false_rumour'];
  while (out.length < n) out.push(r.pick<StoryKind>(['fakeout', 'fakeout', 'coin_crash', 'market_wave']));
  return shuffled(r, out).slice(0, n);
}
function shuffled<T>(r: Rng, xs: T[]): T[] {
  for (let i = xs.length - 1; i > 0; i--) { const j = r.int(0, i); [xs[i], xs[j]] = [xs[j], xs[i]]; }
  return xs;
}

/** Plan every story of a session. Uses only its own random stream, so the rest of the market is unchanged by it. */
export function planStories(r: Rng, count: number, assets: Asset[], historyTicks: number, sessionTicks: number, mix?: StoryMix): Story[] {
  const n = mix ? mix.kinds.length : Math.max(0, Math.floor(count));
  if (!n || sessionTicks < 200) return [];
  const B = BIG_MOVES;
  const span = (x: Range) => Math.max(2, Math.round(r.range(x[0], x[1]) * sessionTicks));
  const crypto = assets.filter((a) => !a.assetClass);
  if (!crypto.length) return [];
  let pool = crypto.filter((a) => (mix?.tiers ?? B.tiers).includes(a.tier));
  if (pool.length < n) pool = [...crypto].sort((a, b) => b.tier - a.tier).slice(0, Math.max(n, 8));
  const symbols = pool.map((a) => a.symbol);
  const takeSymbol = () => (symbols.length ? symbols.splice(r.int(0, symbols.length - 1), 1)[0] : null);

  const slots = n + B.calmSlots;
  const free = Array.from({ length: slots }, (_, i) => i);
  for (let i = 0; i < B.calmSlots; i++) free.splice(r.int(0, free.length - 1), 1);
  const width = (B.window[1] - B.window[0]) / slots;
  const kinds = deck(r, n, mix);

  return kinds.flatMap((kind, i): Story[] => {
    const slotted = B.window[0] + (free[i] + r.range(0.1, 0.9)) * width;
    const startTick = historyTicks + Math.round((kind === 'explosion' && mix?.explodeAt ? r.range(...mix.explodeAt) : slotted) * sessionTicks);
    const symbol = kind === 'market_wave' ? null : takeSymbol();
    if (kind !== 'market_wave' && !symbol) return [];
    const legs: StoryLeg[] = [];
    let headlineTick = startTick;
    let react: Float64Array | undefined;
    /** The shared opening: unusual volume, then a headline part-way through. */
    const warn = (move: number, volume: [Range, Range], spread = 1) => {
      const total = span(B.warn.span), half = total >> 1;
      legs.push({ n: half, move: move * 0.5, vol: 1.2, volume: volume[0], spread, depth: 1.5 }, { n: total - half, move: move * 0.5, vol: 1.2, volume: volume[1], spread, depth: 1.5 });
      headlineTick = startTick + Math.round(total * r.range(0.25, 0.4));
    };
    const building: [Range, Range] = [[1.5, 3], [3, 6]], drying: [Range, Range] = [[2.5, 5], [4, 1.5]];
    switch (kind) {
      case 'explosion': {
        const E = B.explosion;
        warn(Math.log(1 + r.range(...B.warn.rise)), r.next() < B.misleading ? drying : building);
        let x = r.next();
        const band = E.sizes.find((s) => (x -= s.p) <= 0) ?? E.sizes[0];
        const top = Math.log(1 + r.range(...(mix?.gain ?? band.gain)));
        const boom = { vol: 2.2, spread: 1.3, depth: 5 };
        if (r.next() < E.shakeout.p) {
          const dip = Math.log(1 - r.range(...E.shakeout.dip)), k = Math.max(3, Math.round(sessionTicks * 0.006));
          legs.push({ n: k, move: dip, vol: 1.6, volume: [5, 5], spread: 1.3, depth: 2 }, { n: k, move: -dip, vol: 1.6, volume: [5, 7], spread: 1.3, depth: 3 });
        }
        const L = span(mix?.launch ?? E.launch), back = Math.log(1 - r.range(...E.pullback)), first = r.range(0.35, 0.55);
        const a = Math.round(L * 0.4), b = Math.max(2, Math.round(L * 0.15));
        if (mix?.pulls) {
          // Uneven legs, each giving some of it back, so the top is never obvious.
          const cuts = Array.from({ length: mix.pulls }, () => r.range(0.7, 1.3)), sum = cuts.reduce((x, y) => x + y, 0);
          cuts.forEach((cut, k) => {
            const dip = k === cuts.length - 1 ? 0 : Math.log(1 - r.range(...E.pullback)), n = Math.max(4, Math.round((L * cut) / sum));
            legs.push({ n: Math.round(n * 0.78), move: (top * cut) / sum - dip, volume: [8, 12 + k * 2], ...boom });
            if (dip) legs.push({ n: Math.max(2, Math.round(n * 0.22)), move: dip, volume: [12, 8], ...boom });
          });
        } else {
          legs.push({ n: a, move: top * first, volume: [8, 14], ...boom });
          legs.push({ n: b, move: back, volume: [10, 8], ...boom });
          legs.push({ n: Math.max(2, L - a - b), move: top * (1 - first) - back, volume: [10, 18], ...boom });
        }
        legs.push({ n: Math.max(3, Math.round(sessionTicks * 0.008)), move: 0, volume: [14, 10], ...boom });
        if (mix?.holds) {
          const keep = r.next() < mix.holds.p;
          legs.push({ n: span([0.02, 0.05]), move: Math.log(1 - r.range(0.05, 0.12)), volume: [12, 8], ...boom });
          if (keep) legs.push({ n: span([0.1, 0.15]), move: Math.log(1 + r.range(-0.05, 0.12)), volume: [8, 4], ...boom, vol: 1.8 });
          else legs.push({ n: span([0.015, 0.03]), move: -top * r.range(...mix.holds.crash), volume: [18, 14], vol: 2.4, spread: 2, depth: 3 }, { n: span([0.05, 0.08]), move: Math.log(1 + r.range(-0.15, 0.2)), volume: [10, 4], vol: 2, spread: 1.5, depth: 3 });
        } else legs.push({ n: span(E.fadeSpan), move: -top * r.range(...E.fade), volume: [9, 3], vol: 2, spread: 1.5, depth: 3 });
        break;
      }
      case 'fakeout': {
        const F = B.fakeout;
        warn(Math.log(1 + r.range(...B.warn.rise)), r.next() < B.misleading ? building : drying);
        const pop = Math.log(1 + r.range(...F.pop));
        legs.push({ n: span(F.popSpan), move: pop, vol: 1.8, volume: [6, 7], spread: 1.3, depth: 2.5 });
        const fall = Math.log(1 - r.range(...F.drop)) - pop, gap = r.range(...F.gap);
        const rest = { vol: 2, volume: [8, 6] as Range, spread: 2, depth: 1.2 };
        legs.push({ n: 2, move: fall * gap, ...rest }, { n: span(F.dropSpan), move: fall * (1 - gap), ...rest });
        legs.push({ n: span([0.03, 0.06]), move: Math.log(1 + r.range(-0.03, 0.05)), vol: 1.5, volume: [4, 1.5], spread: 1.4, depth: 1 });
        break;
      }
      case 'false_rumour': {
        warn(Math.log(1 + r.range(-0.03, 0.04)), r.next() < B.misleading ? building : drying);
        legs.push({ n: span([0.03, 0.05]), move: Math.log(1 + r.range(-0.04, 0.04)), vol: 1.1, volume: [1.5, 1], spread: 1, depth: 1.2 });
        break;
      }
      case 'coin_crash': {
        const C = B.crash;
        warn(Math.log(1 - r.range(...C.slip)), r.next() < 0.5 ? building : drying, 1.6);
        const drop = Math.log(1 - r.range(...C.drop));
        const gap = r.range(...C.gap), rush = { vol: 2.2, volume: [8, 14] as Range, spread: 2.2, depth: 1.5 };
        legs.push({ n: 2, move: drop * gap, ...rush }, { n: span(C.dropSpan), move: drop * (1 - gap), ...rush });
        legs.push({ n: Math.max(3, Math.round(sessionTicks * 0.01)), move: 0, vol: 2.2, volume: [10, 7], spread: 1.8, depth: 2 });
        const rebounds = r.next() < C.reboundP;
        legs.push({ n: span(C.reboundSpan), move: -drop * r.range(...(rebounds ? C.rebound : C.twitch)), vol: 1.8, volume: rebounds ? [7, 9] : [6, 2], spread: 1.4, depth: 3 });
        break;
      }
      case 'market_wave': {
        const W = B.wave;
        const up = r.next() < 0.5, move = Math.log(1 + (up ? 1 : -1) * r.range(...W.size));
        legs.push({ n: span(W.span), move, vol: 1.5, volume: [2, 3.5], spread: up ? 1.1 : 1.4, depth: up ? 1 : 0.7 });
        legs.push({ n: span(W.backSpan), move: -move * r.range(...W.back), vol: 1.2, volume: [2.5, 1.2], spread: 1.1, depth: 1 });
        react = Float64Array.from(assets, (s) => (s.assetClass ? r.range(0, 0.15) : s.sector === 'Major' ? r.range(0.75, 1.2) : r.range(0.3, 1.8)));
        break;
      }
    }
    const steps = legs.flatMap((l) => Array<number>(l.n).fill(Math.abs(l.move) / l.n));
    const wobble = new Float64Array(steps.length);
    for (let k = 1; k < steps.length - 1; k++) wobble[k] = B.rough.carry * wobble[k - 1] + r.normal() * steps[k] * B.rough.jolt;
    const real = kind === 'explosion' || kind === 'coin_crash' || kind === 'market_wave';
    const sourced = r.next() < B.misleading ? !real : real;
    const last = historyTicks + sessionTicks - 1;
    return [{ kind, symbol, startTick, headlineTick, endTick: Math.min(last, startTick + legs.reduce((s, l) => s + l.n, 0)), legs, wobble, sourced, ...(react ? { react } : {}) }];
  }).sort((a, b) => a.startTick - b.startTick);
}

/** What a story does on a tick, or null outside it. */
export function storyAt(s: Story, tick: number): StoryNow | null {
  let k = tick - s.startTick;
  if (k < 0) return null;
  const jolt = (s.wobble[k] ?? 0) - (s.wobble[k - 1] ?? 0);
  for (const l of s.legs) {
    if (k < l.n) return { drift: l.move / l.n + jolt, vol: l.vol, volume: l.volume[0] + ((l.volume[1] - l.volume[0]) * k) / l.n, spread: l.spread, depth: l.depth };
    k -= l.n;
  }
  return null;
}

/**
 * Headlines that hint without telling. The wording never gives a direction, and every template is used by every kind of
 * story; only the sourcing line leans one way (see `sourced`).
 */
const RUMOURS = [
  'Rumour: {S} is about to announce something big',
  'Large wallets are moving {S}',
  'Traders pile into {S}, nobody knows why',
  '{S} is suddenly everywhere on trading desks',
  'Rumour: a major exchange is reviewing {S}',
  'Unusual orders hit {S}',
];
export function warningHeadline(s: Story, r: Rng): { title: string; body: string } {
  if (!s.symbol) return { title: 'The whole market is starting to move', body: 'Trading desks report heavy orders across all major pairs. No cause has been confirmed.' };
  return {
    title: r.pick(RUMOURS).replace('{S}', s.symbol),
    body: s.sourced ? 'Reported by several trading desks. Watch the volume and the price.' : 'Based on one unverified post. Watch the volume and the price.',
  };
}

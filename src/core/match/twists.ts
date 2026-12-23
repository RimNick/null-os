import { createRng, type Rng } from '../rng';
import { FULL_RULES, type MatchConfig, type TradeRules } from '../config';
import type { Asset } from '../market/assets';
import type { MarketScenario, ScenarioBeat } from '../market/scenario';

/**
 * CASUAL SCENARIOS (0.3.40): every Casual match on the practice market draws one special rule, some far rarer than
 * others. Everyone in the match gets the same one. Ranked, Boss Battles, Personal Trading and custom lobbies never do.
 *
 * The code calls them "twists" because `MarketScenario` is already the scripted market behind Boss Battles, which some
 * twists reuse. A twist only changes the match's config, its trade rules or its market script, before the match starts.
 *
 * Players are told the rule, never the plan: which coin, which moment and which direction stay private to the session.
 * Every number and rarity here is a balancing proposal (AGENTS.md rule 9).
 */
export type TwistRarity = 'common' | 'uncommon' | 'rare' | 'epic' | 'legendary';
export const RARITIES: Record<TwistRarity, { label: string; /** Share of Casual matches, in percent. */ weight: number; /** Main colour of its scenarios, everywhere. */ color: string }> = {
  common: { label: 'Common', weight: 55, color: '#eef2ee' },
  uncommon: { label: 'Uncommon', weight: 28, color: '#5aa9ff' },
  rare: { label: 'Rare', weight: 12, color: '#b57bff' },
  epic: { label: 'Epic', weight: 4, color: '#ff9a3d' },
  legendary: { label: 'Legendary', weight: 1, color: '#ffd45c' },
};
/** Whether a scenario is good or bad news. Shown as a glow, and always as a word and an arrow too. */
export type TwistMood = 'good' | 'bad' | 'either';
export const MOODS: Record<TwistMood, { label: string; icon: string; /** Glow on the left and right (the same unless it could go either way). */ glow: [string, string] }> = {
  good: { label: 'Good news', icon: '▲', glow: ['#4fe08a', '#4fe08a'] },
  bad: { label: 'Bad news', icon: '▼', glow: ['#ff5a5a', '#ff5a5a'] },
  either: { label: 'Could go either way', icon: '▲▼', glow: ['#4fe08a', '#ff5a5a'] },
};

/** The opening every player sees at the same moment: the names roll past, land, and the scenario plays its own intro. */
export const TWIST_INTRO = {
  rollMs: 2800,
  /** The intro after the roll lands: longer for rarer scenarios. */
  sceneMs: { common: 3200, uncommon: 3400, rare: 3800, epic: 4600, legendary: 5200 } as Record<TwistRarity, number>,
};
/** Added in front of the preparation time, so the opening never costs anyone time to prepare or trade. */
export const introMsOf = (t: TwistDef | null) => (t ? TWIST_INTRO.rollMs + TWIST_INTRO.sceneMs[t.rarity] : 0);

export type TwistId =
  | 'double_trouble' | 'rollercoaster' | 'breaking_news' | 'happy_hour'
  | 'moon_season' | 'crash_course' | 'fake_news' | 'bull_run'
  | 'boost_party' | 'falling_sky' | 'whale_wars'
  | 'meme_mania' | 'black_swan'
  | 'supernova' | 'moonshot';

export type TwistDef = {
  id: TwistId;
  name: string;
  rarity: TwistRarity;
  mood: TwistMood;
  /** What is different, in one sentence. */
  rule: string;
  /** How to play it, in one short sentence. */
  tip: string;
  config?: (c: MatchConfig) => MatchConfig;
  rules?: TradeRules;
  /** The market script. Private: it is never sent to a client. */
  script?: (r: Rng, assets: Asset[]) => Omit<MarketScenario, 'id'>;
};

const market = (patch: Partial<MatchConfig['market']>) => (c: MatchConfig): MatchConfig => ({ ...c, market: { ...c.market, ...patch } });
const MARKET = { kind: 'market' } as const;
const many = <T,>(n: number, x: T) => Array<T>(n).fill(x);

export const TWISTS: TwistDef[] = [
  {
    id: 'double_trouble', name: 'Double Trouble', rarity: 'common', mood: 'either',
    rule: 'Prices swing about twice as hard.', tip: 'Smaller trades go a lot further than usual.',
    config: (c) => market({ intradayVolBoost: c.market.intradayVolBoost * 2 })(c),
  },
  {
    id: 'rollercoaster', name: 'Rollercoaster', rarity: 'common', mood: 'either',
    rule: 'The whole market keeps rising and falling in big waves.', tip: 'No wave lasts long. Take your profit before it turns.',
    script: (r) => {
      const beats: ScenarioBeat[] = [];
      let dir = r.next() < 0.5 ? 1 : -1, run = 0;
      for (let i = 0; i < 9; i++) {
        const size = r.range(0.07, 0.12);
        beats.push({ at: 0.03 + i * 0.105, jitter: 0.012, target: MARKET, move: dir > 0 ? size : -size / (1 + size), span: r.range(0.045, 0.075), vol: 1.3, volume: 2 });
        // Usually it turns, sometimes it goes again: at most two waves in a row the same way.
        if (run === 0 && r.next() < 0.25) run = 1; else { dir = -dir; run = 0; }
      }
      return { beats };
    },
  },
  {
    id: 'breaking_news', name: 'Breaking News', rarity: 'common', mood: 'either',
    rule: 'Headlines and rumours never stop.', tip: 'Not every story is true. Let the chart confirm it.',
    config: (c) => market({ expectedEvents: c.market.expectedEvents * 2, majorEvents: 3, bigMoves: 12 })(c),
  },
  {
    id: 'happy_hour', name: 'Happy Hour', rarity: 'common', mood: 'good',
    rule: 'No trading fees for the whole match.', tip: 'Quick trades cost less than ever. Trade away.',
    config: (c) => ({ ...c, execution: { ...c.execution, takerFeeRate: 0, makerFeeRate: 0 } }),
  },
  {
    id: 'moon_season', name: 'Moon Season', rarity: 'uncommon', mood: 'good',
    rule: 'Far more coins explode.', tip: 'Keep some cash free for the next one.',
    config: market({ stories: { kinds: [...many(5, 'explosion' as const), 'fakeout', 'fakeout', 'false_rumour', 'market_wave'] } }),
  },
  {
    id: 'crash_course', name: 'Crash Course', rarity: 'uncommon', mood: 'bad',
    rule: 'Coins keep collapsing.', tip: 'Bet on falls, or buy what bounces.',
    config: market({ stories: { kinds: [...many(6, 'coin_crash' as const), 'explosion', 'fakeout', 'false_rumour'] } }),
  },
  {
    id: 'fake_news', name: 'Fake News', rarity: 'uncommon', mood: 'bad',
    rule: 'Most rumours are traps.', tip: 'The crowd is usually wrong here. Usually.',
    config: market({ stories: { kinds: [...many(6, 'fakeout' as const), ...many(3, 'false_rumour' as const), 'explosion'] } }),
  },
  {
    id: 'bull_run', name: 'Bull Run', rarity: 'uncommon', mood: 'good',
    rule: 'Everything climbs, with nasty sudden dips.', tip: 'A big boost will not survive the dips.',
    script: (r) => ({
      baseline: { move: 0.55, vol: 1.1, volume: 1.4 },
      beats: Array.from({ length: 4 }, (_, i) => {
        const dip = r.range(0.07, 0.13);
        return { at: 0.14 + i * 0.21, jitter: 0.06, target: MARKET, move: -dip, span: r.range(0.008, 0.016), vol: 1.8, volume: 3, spread: 1.5, type: 'crash' as const,
          then: { move: dip * r.range(0.4, 0.9), span: 0.05, vol: 1.2, volume: 1.8 } };
      }),
    }),
  },
  {
    id: 'boost_party', name: 'Boost Party', rarity: 'rare', mood: 'good',
    rule: 'Boosts go up to 20x, with half your money.', tip: 'At 20x, a move of about 5% against you wipes the trade out.',
    rules: { ...FULL_RULES, boosts: [2, 5, 10, 20], boostShare: 0.5 },
  },
  {
    id: 'falling_sky', name: 'Falling Sky', rarity: 'rare', mood: 'bad',
    rule: 'The market sinks all match, with short rallies.', tip: 'Bet on falls, and close them before a rally bites.',
    script: (r) => ({
      baseline: { move: -0.55, vol: 1.15, volume: 1.4 },
      beats: Array.from({ length: 4 }, (_, i) => {
        const up = r.range(0.06, 0.11);
        return { at: 0.16 + i * 0.2, jitter: 0.06, target: MARKET, move: up, span: r.range(0.015, 0.03), vol: 1.5, volume: 2.5, type: 'recovery' as const };
      }),
    }),
  },
  {
    id: 'whale_wars', name: 'Whale Wars', rarity: 'rare', mood: 'either',
    rule: 'A whale keeps throwing one coin up and down.', tip: 'The news names the coin. The next throw could go either way.',
    script: (r, assets) => {
      const pool = assets.filter((a) => !a.assetClass && a.tier === 2);
      const symbol = (pool.length ? pool : assets)[r.int(0, (pool.length ? pool : assets).length - 1)].symbol;
      const beats: ScenarioBeat[] = [];
      let level = 0; // log distance from where the whale started, so the coin stays within reach of both directions
      for (let i = 0; i < 10; i++) {
        const size = r.range(0.18, 0.4);
        const up = level > 0.45 ? false : level < -0.45 ? true : r.next() < 0.5;
        const move = up ? size : -size / (1 + size);
        level += Math.log(1 + move);
        beats.push({ at: 0.05 + i * 0.09, jitter: 0.02, target: { kind: 'symbol', symbol }, move, span: r.range(0.01, 0.03), vol: 2, volume: 8, spread: 1.3, depth: 3,
          ...(i === 0 ? { headline: { title: 'A whale is playing with {sym}', body: 'One huge wallet is behind most of the orders in {sym}. Nobody knows what it will do next.', kind: 'onchain' as const } } : {}) });
      }
      return { beats };
    },
  },
  {
    id: 'meme_mania', name: 'Meme Mania', rarity: 'epic', mood: 'good',
    rule: 'The smallest coins take off one after another.', tip: 'Get in early, get out early. A few of them are duds.',
    config: market({ stories: { kinds: [...many(7, 'explosion' as const), 'fakeout', 'fakeout'], tiers: [5], gain: [1.2, 4] } }),
  },
  {
    id: 'black_swan', name: 'Black Swan', rarity: 'epic', mood: 'bad',
    rule: 'It starts calm. Then the whole market crashes and bounces.', tip: 'Nobody knows when. Decide now what you will do.',
    config: market({ majorEvents: 0, stories: { kinds: ['fakeout', 'false_rumour'] } }),
    script: (r) => {
      const drop = r.range(0.32, 0.45);
      return {
        baseline: { move: 0, vol: 0.8 },
        beats: [{ at: r.range(0.35, 0.72), target: MARKET, move: -drop, span: 0.022, vol: 2.4, volume: 10, spread: 2, depth: 1.5, type: 'crash',
          headline: { title: 'Every market is falling at once', body: 'Sell orders are flooding in on every exchange. No cause has been confirmed.' },
          then: { move: (1 - drop * r.range(0.25, 0.5)) / (1 - drop) - 1, span: 0.12, vol: 1.8, volume: 5, spread: 1.3, depth: 2 } }],
      };
    },
  },
  {
    id: 'supernova', name: 'Supernova', rarity: 'legendary', mood: 'good',
    rule: 'One hidden coin goes up around 10 times over.', tip: 'Every rumour could be the one. Most are not.',
    config: market({ stories: { kinds: ['explosion', 'fakeout', 'fakeout', ...many(4, 'false_rumour' as const)], gain: [8, 11], launch: [0.1, 0.14] } }),
  },
  {
    id: 'moonshot', name: 'Moonshot', rarity: 'legendary', mood: 'either',
    rule: 'Everything rockets together, then falls back to earth.', tip: 'It will end. Get out in time.',
    config: market({ majorEvents: 0, stories: { kinds: ['false_rumour'] } }),
    script: (r) => {
      const climb = r.range(0.38, 0.58), legs = 4, beats: ScenarioBeat[] = [];
      const total = Math.log(1 + r.range(0.7, 1));
      for (let i = 0; i < legs; i++) {
        const shake = r.range(0.03, 0.07);
        beats.push({ at: 0.1 + (climb * i) / legs, target: MARKET, move: Math.exp(total / legs) / (1 - shake) - 1, span: (climb / legs) * 0.8, vol: 1.4, volume: 3 + i, depth: 2,
          then: { move: -shake, span: (climb / legs) * 0.18, vol: 1.6, volume: 3, depth: 2 } });
      }
      beats.push({ at: 0.1 + climb + r.range(0.01, 0.05), target: MARKET, move: Math.exp(-total * r.range(0.85, 1.05)) - 1, span: r.range(0.07, 0.12), vol: 2, volume: 9, spread: 1.6, depth: 2, type: 'crash' });
      return { beats };
    },
  },
];

const BY_ID = new Map(TWISTS.map((t) => [t.id, t]));
/** Undefined for an id this version does not know (a newer server). */
export const twistById = (id: string | null | undefined): TwistDef | undefined => BY_ID.get(id as TwistId);

/** The scenario a match seed draws: first the rarity, then an equal chance for each scenario of that rarity. */
export function drawTwist(seed: string): TwistDef {
  const r = createRng(`casual-scenario:${seed}`);
  const order = Object.keys(RARITIES) as TwistRarity[];
  let x = r.next() * order.reduce((s, k) => s + RARITIES[k].weight, 0);
  const rarity = order.find((k) => (x -= RARITIES[k].weight) < 0) ?? 'common';
  return r.pick(TWISTS.filter((t) => t.rarity === rarity));
}

/** The market script for one match, from its own random stream. */
export function twistScript(t: TwistDef, seed: string, assets: Asset[]): MarketScenario | undefined {
  return t.script && { id: `casual-${t.id}`, ...t.script(createRng(`casual-script:${t.id}:${seed}`), assets) };
}

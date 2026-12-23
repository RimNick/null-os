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
export type TwistRarity = 'common' | 'uncommon' | 'rare' | 'epic' | 'legendary' | 'mythic';
export const RARITIES: Record<TwistRarity, { label: string; /** Share of Casual matches, in percent. */ weight: number; /** Main colour of its scenarios, everywhere. */ color: string }> = {
  common: { label: 'Common', weight: 54.5, color: '#eef2ee' },
  uncommon: { label: 'Uncommon', weight: 28, color: '#5aa9ff' },
  rare: { label: 'Rare', weight: 12, color: '#b57bff' },
  epic: { label: 'Epic', weight: 4, color: '#ff9a3d' },
  legendary: { label: 'Legendary', weight: 1, color: '#ffd45c' },
  mythic: { label: 'Mythic', weight: 0.5, color: '#ff6bd6' },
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
  sceneMs: { common: 3200, uncommon: 3400, rare: 3800, epic: 4600, legendary: 5200, mythic: 6400 } as Record<TwistRarity, number>,
};
/** Added in front of the preparation time, so the opening never costs anyone time to prepare or trade. */
export const introMsOf = (t: TwistDef | null) => (t ? TWIST_INTRO.rollMs + TWIST_INTRO.sceneMs[t.rarity] : 0);

export type TwistId =
  | 'double_trouble' | 'rollercoaster' | 'breaking_news' | 'happy_hour'
  | 'moon_season' | 'crash_course' | 'fake_news' | 'bull_run'
  | 'boost_party' | 'falling_sky' | 'whale_wars'
  | 'meme_mania' | 'black_swan'
  | 'supernova' | 'moonshot'
  // 0.3.43
  | 'last_minute' | 'popcorn' | 'disco_fever'
  | 'musical_chairs' | 'robin_hood' | 'coin_flip' | 'tug_of_war'
  | 'zombie_coin' | 'rug_pull' | 'pinata'
  | 'twin_rockets'
  | 'one_in_a_million';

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
  script?: (r: Rng, assets: Asset[], matchSeconds: number) => Omit<MarketScenario, 'id'>;
};

const market = (patch: Partial<MatchConfig['market']>) => (c: MatchConfig): MatchConfig => ({ ...c, market: { ...c.market, ...patch } });
const MARKET = { kind: 'market' } as const;
const many = <T,>(n: number, x: T) => Array<T>(n).fill(x);
/** Single-coin moves are scaled by how strongly the coin follows the market. This undoes it, so a scripted move is as big as written. */
export const exact = (a: Asset, move: number) => (a.sector === 'Major' ? move : (1 + move) ** (1 / a.beta) - 1);
const only = (a: Asset) => ({ kind: 'symbol', symbol: a.symbol }) as const;
/** `n` different coins from these liquidity tiers (or from every coin, in a lobby that has too few). */
function draw(r: Rng, assets: Asset[], tiers: number[], n: number): Asset[] {
  const coins = assets.filter((a) => !a.assetClass), fit = coins.filter((a) => tiers.includes(a.tier)), pool = [...(fit.length >= n ? fit : coins.length ? coins : assets)], out: Asset[] = [];
  while (out.length < n && pool.length) out.push(...pool.splice(r.int(0, pool.length - 1), 1));
  return out;
}
/** For scenarios whose script is the whole show: only small background news. */
const QUIET = market({ majorEvents: 0, stories: { kinds: ['false_rumour', 'fakeout'] } });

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
    rule: 'One hidden coin goes up around 500%.', tip: 'Every rumour could be the one. Most are not.',
    config: market({ stories: { kinds: ['explosion', 'fakeout', 'fakeout', ...many(4, 'false_rumour' as const)], gain: [4.2, 6], launch: [0.1, 0.14] } }),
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
  // ---------- 0.3.43 ----------
  {
    id: 'last_minute', name: 'Last Minute Madness', rarity: 'common', mood: 'either',
    rule: 'A calm match, until everything goes wild in the final minute.', tip: 'Being in front with a minute left means nothing.',
    config: QUIET,
    script: (r, assets, matchSeconds) => {
      // The final minute, in parts of the session. In very short matches it is at most the last third.
      const last = Math.min(1 / 3, 60 / matchSeconds), from = 1 - last, coins = draw(r, assets, [3, 4], 8);
      let dir = r.next() < 0.5 ? 1 : -1;
      const beats: ScenarioBeat[] = Array.from({ length: 4 }, (_, i) => {
        const size = r.range(0.08, 0.15), up = dir > 0; dir = -dir;
        return { at: from + last * (0.02 + i * 0.24), target: MARKET, move: up ? size : -size / (1 + size), span: last * 0.2, vol: 2.2, volume: 6, spread: 1.2, depth: 2,
          ...(i === 0 ? { headline: { title: 'The final minute, and everything moves at once', body: 'Every desk is trading. Nobody is watching the clock except you.' } } : {}) };
      });
      coins.forEach((a, i) => {
        const up = i % 2 === 0, move = up ? r.range(0.6, 1.4) : -r.range(0.35, 0.6);
        beats.push({ at: from + last * r.range(0.03, 0.5), target: only(a), move: exact(a, move), span: last * r.range(0.12, 0.25), vol: 2, volume: 10, spread: 1.3, depth: 4,
          then: { move: exact(a, up ? -r.range(0.15, 0.45) : r.range(0.1, 0.5)), span: last * 0.2, vol: 2, volume: 7, spread: 1.3, depth: 3 } });
      });
      return { baseline: { move: 0, vol: 0.75 }, beats };
    },
  },
  {
    id: 'popcorn', name: 'Popcorn', rarity: 'common', mood: 'good',
    rule: 'Small coins keep popping, one after another.', tip: 'A pop is over in moments. Grab it or leave it.',
    config: QUIET,
    script: (r, assets) => {
      // Slow at first, then faster and faster, then the last few kernels.
      const n = 30, coins = draw(r, assets, [3, 4, 5], n), when = (x: number) => 0.03 + 0.92 * (x + (0.6 * Math.sin(x * Math.PI * 2)) / (Math.PI * 2));
      return { beats: coins.map((a, i) => ({ at: when((i + 0.5) / n), jitter: 0.015, target: only(a), move: exact(a, r.range(0.2, 0.5)), span: r.range(0.008, 0.018), vol: 1.6, volume: 9, spread: 1.2, depth: 4,
        then: { move: exact(a, -r.range(0.08, 0.24)), span: r.range(0.03, 0.06), vol: 1.4, volume: 4, depth: 3 },
        ...(i === 0 ? { headline: { title: 'Something is popping in the small coins', body: 'One jump after another, with no news behind any of them.' } } : {}) })) };
    },
  },
  {
    id: 'disco_fever', name: 'Disco Fever', rarity: 'common', mood: 'either',
    rule: 'The whole market moves up and down to a beat.', tip: 'Find the rhythm, and watch out when the DJ changes it.',
    config: QUIET,
    script: (r) => {
      const beats: ScenarioBeat[] = [];
      let dir = r.next() < 0.5 ? 1 : -1, step = r.range(0.032, 0.042);
      for (let at = 0.03, i = 0; at < 0.96; at += step, i++) {
        // The DJ: now and then the tempo changes, or a beat goes the same way twice.
        if (i && i % 7 === 0) step = r.range(0.026, 0.05);
        const size = r.range(0.03, 0.05);
        beats.push({ at, target: MARKET, move: dir > 0 ? size : -size / (1 + size), span: step * 0.85, vol: 1.1, volume: 2 });
        if (r.next() > 0.18) dir = -dir;
      }
      return { beats };
    },
  },
  {
    id: 'musical_chairs', name: 'Musical Chairs', rarity: 'uncommon', mood: 'either',
    rule: 'One coin is hot at a time. When the music stops, it drops.', tip: 'The news names the coin. Nobody knows when the music stops.',
    config: QUIET,
    script: (r, assets) => {
      const beats: ScenarioBeat[] = [];
      let at = 0.03;
      for (const a of draw(r, assets, [2, 3], 9)) {
        const play = r.range(0.045, 0.12), up = 0.12 + play * r.range(3, 6.5);
        if (at + play > 0.95) break;
        beats.push({ at, target: only(a), move: exact(a, up), span: play, vol: 1.5, volume: 6, spread: 1.1, depth: 4,
          then: { move: exact(a, 1 / (1 + up * r.range(0.8, 1.15)) - 1), span: 0.008, vol: 2, volume: 12, spread: 1.6, depth: 2 },
          headline: { title: 'The music is playing for {sym}', body: 'Everyone wants a seat on {sym}. It ends when the music stops.', recap: { title: 'The music stopped for {sym}', body: '{sym} got as high as {high} and is now at {move}. The next song starts soon.' } } });
        at += play + r.range(0.018, 0.03);
      }
      return { beats };
    },
  },
  {
    id: 'robin_hood', name: 'Robin Hood', rarity: 'uncommon', mood: 'good',
    rule: 'The big coins get robbed, and the small ones get rich.', tip: 'Look far down the list for the winners.',
    config: QUIET,
    script: (r, assets) => {
      const coins = assets.filter((a) => !a.assetClass), rich = coins.filter((a) => a.tier === 1), poor = draw(r, assets, [4, 5], 16), beats: ScenarioBeat[] = [];
      const raids = 5;
      for (let i = 0; i < raids; i++) {
        const at = 0.06 + i * 0.175 + r.range(-0.02, 0.02), span = r.range(0.03, 0.05), take = r.range(0.05, 0.09);
        rich.forEach((a, k) => beats.push({ at, target: only(a), move: exact(a, -take), span, vol: 1.3, volume: 3, type: 'crash',
          ...(k === 0 ? { headline: { title: `Raid ${i + 1}: money is vanishing from the big coins`, body: 'Somebody is taking from the rich. The small coins seem to know something.' } } : {}) }));
        // The loot goes to a different handful each time.
        for (const a of draw(r, poor, [4, 5], 6)) beats.push({ at: at + span * 0.6, target: only(a), move: exact(a, r.range(0.1, 0.28)), span: r.range(0.03, 0.06), vol: 1.4, volume: 6, depth: 4 });
      }
      return { beats };
    },
  },
  {
    id: 'coin_flip', name: 'Coin Flip', rarity: 'uncommon', mood: 'either',
    rule: 'Seven coin flips. Heads, the market jumps. Tails, it drops.', tip: 'You get a warning before each one. Sitting one out is allowed.',
    config: QUIET,
    script: (r) => ({
      beats: Array.from({ length: 7 }, (_, i) => {
        const size = r.range(0.08, 0.13), heads = r.next() < 0.5, at = 0.08 + i * 0.125 + r.range(-0.015, 0.015);
        return [
          { at, target: MARKET, move: 0, span: 0.022, vol: 0.6, volume: 2, headline: { title: `Flip ${i + 1} of 7: the coin is in the air`, body: 'Heads, the whole market jumps. Tails, it drops. It lands in a moment.', recap: { title: heads ? 'Heads! Up it goes' : 'Tails! Down it goes', body: heads ? 'The coin says up.' : 'The coin says down.' } } },
          { at: at + 0.022, target: MARKET, move: heads ? size : -size / (1 + size), span: 0.012, vol: 2, volume: 8, spread: 1.2, depth: 2, then: { move: heads ? -size * 0.25 : size * 0.25, span: 0.04, vol: 1.2, volume: 3 } },
        ] satisfies ScenarioBeat[];
      }).flat(),
    }),
  },
  {
    id: 'tug_of_war', name: 'Tug of War', rarity: 'uncommon', mood: 'either',
    rule: 'Big coins and small coins pull against each other. One side wins.', tip: 'Pick a side, and be ready to let go of the rope.',
    config: QUIET,
    script: (r, assets) => {
      const coins = assets.filter((a) => !a.assetClass), sides = [coins.filter((a) => a.tier === 1), draw(r, assets, [4, 5], 14)], beats: ScenarioBeat[] = [];
      const pull = (at: number, side: number, size: number, span: number, title?: string) => sides.forEach((team, k) => team.forEach((a, j) => beats.push({ at, target: only(a), move: exact(a, k === side ? size : -size / (1 + size)), span, vol: 1.3, volume: 4, depth: 3,
        ...(title && k === 0 && j === 0 ? { headline: { title, body: 'The big coins are on one end of the rope, the small coins on the other.' } } : {}) })));
      const first = r.int(0, 1);
      for (let i = 0; i < 6; i++) pull(0.05 + i * 0.125 + r.range(-0.015, 0.015), r.next() < 0.75 ? (first + i) % 2 : (first + i + 1) % 2, r.range(0.07, 0.12), r.range(0.05, 0.08), i === 0 ? 'Big coins against small coins: the rope is tight' : undefined);
      pull(0.83, r.int(0, 1), r.range(0.18, 0.28), 0.06, 'One last pull: somebody is about to let go');
      return { beats };
    },
  },
  {
    id: 'zombie_coin', name: 'Zombie Coin', rarity: 'rare', mood: 'good',
    rule: 'Three coins die. One comes back from the dead.', tip: 'All three twitch. Only one gets up and walks.',
    config: QUIET,
    script: (r, assets) => {
      const coins = draw(r, assets, [2, 3], 3), risen = r.int(0, 2), beats: ScenarioBeat[] = [];
      coins.forEach((a, i) => {
        const fall = r.range(0.72, 0.82), at = 0.05 + i * 0.05 + r.range(0, 0.02);
        beats.push({ at, target: only(a), move: exact(a, -fall), span: r.range(0.02, 0.035), vol: 2.2, volume: 14, spread: 1.8, depth: 3, type: 'crash', then: { move: exact(a, -0.1), span: 0.06, vol: 1.2, volume: 3, depth: 2 },
          headline: { title: '{sym} has dropped dead', body: 'The price fell off a cliff and nobody is answering the phone.', recap: { title: '{sym} is buried at {move}', body: 'Rest in peace, {sym}. Probably.' } } });
        // Every grave twitches once or twice.
        for (let k = 0; k < 2; k++) beats.push({ at: 0.27 + k * 0.14 + r.range(0, 0.09), target: only(a), move: exact(a, r.range(0.12, 0.28)), span: 0.012, vol: 1.6, volume: 6, depth: 3, then: { move: exact(a, -r.range(0.12, 0.24)), span: 0.03, vol: 1.4, volume: 3, depth: 2 } });
        const wake = r.range(0.56, 0.68);
        if (i === risen) beats.push(
          { at: wake, target: only(a), move: exact(a, r.range(0.7, 1)), span: 0.07, vol: 1.7, volume: 9, spread: 1.2, depth: 5, then: { move: exact(a, -0.14), span: 0.02, vol: 1.8, volume: 6, depth: 4 }, headline: { title: 'Something is moving in the graveyard', body: 'One of the dead coins has a pulse. Nobody wants to say which.' } },
          { at: wake + 0.092, target: only(a), move: exact(a, r.range(0.8, 1.3)), span: 0.1, vol: 1.9, volume: 14, spread: 1.2, depth: 6, then: { move: exact(a, -r.range(0.05, 0.25)), span: 0.05, vol: 1.6, volume: 6, depth: 4 } });
        else beats.push({ at: wake + 0.03, target: only(a), move: exact(a, 0.2), span: 0.02, vol: 1.6, volume: 7, depth: 3, then: { move: exact(a, -r.range(0.35, 0.55)), span: 0.08, vol: 1.5, volume: 5, depth: 2 } });
      });
      return { beats };
    },
  },
  {
    id: 'rug_pull', name: 'Rug Pull', rarity: 'rare', mood: 'bad',
    rule: 'Coins shoot up, then get pulled to almost nothing.', tip: 'Be early out, or bet on the fall. Never be the last one standing on it.',
    config: QUIET,
    script: (r, assets) => ({
      beats: draw(r, assets, [3, 4], 7).map((a, i) => {
        const up = r.range(0.35, 1.3);
        return { at: 0.04 + i * 0.125, jitter: 0.02, target: only(a), move: exact(a, up), span: r.range(0.03, 0.09), vol: 1.7, volume: 9, spread: 1.2, depth: 4, type: 'crash' as const,
          then: { move: exact(a, -r.range(0.8, 0.92)), span: 0.006, vol: 2.4, volume: 20, spread: 2, depth: 2 },
          headline: { title: 'Everyone is suddenly standing on {sym}', body: 'The team behind {sym} promises great things. The team behind {sym} also just booked flights.', recap: { title: 'The rug is gone: {sym} at {move}', body: '{sym} got as high as {high} before somebody pulled.' } } };
      }),
    }),
  },
  {
    id: 'pinata', name: 'Piñata', rarity: 'rare', mood: 'good',
    rule: 'One coin takes hit after hit. Then it bursts.', tip: 'Every hit hurts, and any hit could be the one that opens it.',
    config: QUIET,
    script: (r, assets) => {
      const beats: ScenarioBeat[] = [];
      draw(r, assets, [3, 4], 2).forEach((a, round) => {
        const hits = r.int(3, 6), from = 0.05 + round * 0.47, gap = 0.048;
        for (let i = 0; i < hits; i++) {
          const hit = r.range(0.09, 0.16);
          beats.push({ at: from + i * gap, jitter: 0.008, target: only(a), move: exact(a, -hit), span: 0.005, vol: 1.6, volume: 9, spread: 1.4, depth: 3, then: { move: exact(a, hit * r.range(0.4, 0.8)), span: 0.03, vol: 1.3, volume: 4, depth: 3 },
            ...(i === 0 ? { headline: { title: '{sym} is hanging from the ceiling', body: 'Somebody found a stick. It could take a few hits, or many.' } } : {}) });
        }
        const open = from + hits * gap;
        beats.push({ at: open, target: only(a), move: exact(a, r.range(1.3, 2.3)), span: 0.03, vol: 2, volume: 18, spread: 1.3, depth: 6, then: { move: exact(a, -r.range(0.3, 0.5)), span: 0.07, vol: 1.8, volume: 7, spread: 1.2, depth: 4 },
          headline: { title: '{sym} bursts open', body: 'Candy everywhere. Get some before it is gone.', recap: { title: '{sym} is empty', body: 'It got as high as {high} and is now at {move}. Somebody sweep the floor.' } } });
      });
      return { beats };
    },
  },
  {
    id: 'twin_rockets', name: 'Twin Rockets', rarity: 'epic', mood: 'either',
    rule: 'Two coins race into space. Only one survives.', tip: 'They look the same until one of them does not.',
    config: QUIET,
    script: (r, assets) => {
      const pair = draw(r, assets, [2, 3], 2), survivor = r.int(0, 1), beats: ScenarioBeat[] = [], split = r.range(0.5, 0.64), start = 0.07, legs = 4;
      pair.forEach((a, i) => {
        const total = Math.log(1 + r.range(1, 1.4)), leg = (split - start) / legs;
        for (let k = 0; k < legs; k++) {
          const dip = r.range(0.05, 0.11);
          beats.push({ at: start + k * leg, target: only(a), move: exact(a, Math.exp(total / legs) / (1 - dip) - 1), span: leg * 0.76, vol: 1.5, volume: 7, depth: 5, then: { move: exact(a, -dip), span: leg * 0.2, vol: 1.6, volume: 5, depth: 4 },
            ...(k === 0 ? { headline: { title: `{sym} is on the launch pad, engine ${i ? 'two' : 'one'}`, body: `Two rockets, ${pair.map((x) => x.symbol).join(' and ')}. Only one of them was built properly.` } } : {}) });
        }
        if (i === survivor) beats.push({ at: split + 0.03, target: only(a), move: exact(a, r.range(0.8, 1.3)), span: 0.2, vol: 1.8, volume: 12, spread: 1.2, depth: 6, then: { move: exact(a, -r.range(0.05, 0.3)), span: 0.08, vol: 1.7, volume: 6, depth: 4 } });
        else beats.push({ at: split, target: only(a), move: exact(a, -r.range(0.8, 0.9)), span: 0.01, vol: 2.4, volume: 20, spread: 2, depth: 3, type: 'crash', then: { move: exact(a, -0.15), span: 0.06, vol: 1.6, volume: 5, depth: 2 }, headline: { title: '{sym} has exploded, and not in the good way', body: 'One rocket left.' } });
      });
      return { beats };
    },
  },
  {
    id: 'one_in_a_million', name: 'One in a Million', rarity: 'mythic', mood: 'either',
    rule: 'One hidden coin climbs 1000% to 2000%.', tip: 'It may hold at the top. It may crash. Nobody knows which.',
    config: market({ majorEvents: 0, stories: { kinds: ['explosion', 'fakeout', ...many(5, 'false_rumour' as const)], gain: [10.5, 18.5], launch: [0.3, 0.38], explodeAt: [0.1, 0.3], pulls: 6, holds: { p: 0.5, crash: [0.75, 0.95] } } }),
  },
];

const BY_ID = new Map(TWISTS.map((t) => [t.id, t]));
/** Undefined for an id this version does not know (a newer server). */
export const twistById = (id: string | null | undefined): TwistDef | undefined => BY_ID.get(id as TwistId);

/** The scenario a match seed draws: first the rarity, then an equal chance for each scenario of that rarity. */
export function drawTwist(seed: string): TwistDef;
/** `off`: scenarios the NULL team switched off. A rarity with none left is skipped; null when all are off. */
export function drawTwist(seed: string, off: readonly TwistId[] | undefined): TwistDef | null;
export function drawTwist(seed: string, off: readonly TwistId[] = []): TwistDef | null {
  const r = createRng(`casual-scenario:${seed}`), on = TWISTS.filter((t) => !off.includes(t.id));
  if (!on.length) return null;
  const order = (Object.keys(RARITIES) as TwistRarity[]).filter((k) => on.some((t) => t.rarity === k));
  let x = r.next() * order.reduce((s, k) => s + RARITIES[k].weight, 0);
  const rarity = order.find((k) => (x -= RARITIES[k].weight) < 0) ?? order[0];
  return r.pick(on.filter((t) => t.rarity === rarity));
}

/** The market script for one match, from its own random stream. */
export function twistScript(t: TwistDef, seed: string, assets: Asset[], matchSeconds: number): MarketScenario | undefined {
  return t.script && { id: `casual-${t.id}`, ...t.script(createRng(`casual-script:${t.id}:${seed}`), assets, matchSeconds) };
}

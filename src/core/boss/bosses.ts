import { matchConfigFor, type MatchConfig, type MatchLengthPreset } from '../config';
import type { MarketScenario } from '../market/scenario';
import type { BotStrategy } from '../match/bots';
import type { BossCheck } from './objective';

/**
 * Boss Battles. One of the four approved game modes (docs/PRODUCT_SPEC.md). Each boss is a scripted
 * market condition on the synthetic practice market, plus an objective. You play it alone (Kevin brings his own
 * portfolio). No LP, no rank, no Seasonal Bank: beating a boss earns its trophy, kept on this device.
 *
 * Every number below (moves, timings, thresholds) is a PROPOSED balancing value for playtesting (AGENTS.md rule 9).
 */
export type BossId = 'bear' | 'bull' | 'whale' | 'phantom' | 'mirage' | 'hydra' | 'swan' | 'kevin';

export type BossDef = {
  id: BossId;
  name: string;
  /** One-line challenge. */
  tagline: string;
  description: string;
  /** How to approach it (shown before the fight). */
  tip: string;
  difficulty: 1 | 2 | 3 | 4 | 5;
  trophy: string;
  /** Accent colour (from the website's boss cards). */
  color: string;
  scenario: MarketScenario;
  checks: BossCheck[];
  /** Kevin: a rival trader who plays alongside you. */
  rival?: { name: string; strategy: BotStrategy };
  /** Number of ordinary fictional news items in the session (the boss's own headlines come on top). */
  newsItems: number;
};

const TOP = ['BTC', 'ETH'];

/** Kevin bought on day one and never sold: BTC and ETH, no stops, holds to the end. */
export const KEVIN_STRATEGY: BotStrategy = {
  key: 'kevin', label: 'Buy and hold (never sells)',
  act(ctx) {
    const { account: a, market: m } = ctx;
    if (a.fills.length > 0 || a.trades.length > 0) return;
    for (const [sym, share] of [['BTC', 0.6], ['ETH', 0.36]] as const) {
      if (!m.hasAsset(sym)) continue;
      const q = m.quote(sym);
      const qty = Math.min((a.equity() * share) / (q.ask * 1.01), a.maxBuyQuantity(sym));
      if (qty * q.ask >= 10) a.submit({ clientOrderId: ctx.nextId(), symbol: sym, side: 'buy', type: 'market', quantity: qty });
    }
  },
};

export const BOSSES: BossDef[] = [
  {
    id: 'bear', name: 'The Bear', color: '#BD737B', difficulty: 2, trophy: 'Hibernation', newsItems: 5,
    tagline: 'Survive a deep decline',
    description: 'Prices slide for the whole session with only brief relief rallies. Protect your capital and find the trades that still work.',
    tip: 'Cash is a position. Trade the relief rallies small and quickly, with a stop on every entry.',
    scenario: {
      id: 'bear',
      baseline: { move: -0.17, vol: 1.15, volume: 1.2 },
      beats: [
        { at: 0.22, jitter: 0.05, target: { kind: 'market' }, move: 0.035, span: 0.05, vol: 1.1, volume: 1.6, type: 'recovery',
          headline: { title: 'Buyers step in after the overnight slide', body: 'Desks report bargain hunting in large-cap coins. Several analysts expect selling to resume.' } },
        { at: 0.5, jitter: 0.05, target: { kind: 'market' }, move: 0.04, span: 0.05, vol: 1.1, volume: 1.6, type: 'recovery' },
        { at: 0.62, jitter: 0.04, target: { kind: 'market' }, move: -0.04, span: 0.04, vol: 1.8, volume: 2.5, spread: 1.6, type: 'crash',
          headline: { title: 'Large holders move coins to exchanges', body: 'On-chain trackers report big transfers of {syms} to exchange wallets.', kind: 'onchain' } },
        { at: 0.78, jitter: 0.04, target: { kind: 'market' }, move: 0.035, span: 0.05, vol: 1.1, volume: 1.5, type: 'recovery' },
      ],
    },
    checks: [{ kind: 'minReturn', value: -0.01 }, { kind: 'maxDrawdown', value: 0.06 }, { kind: 'minTrades', value: 3 }],
  },
  {
    id: 'bull', name: 'The Bull', color: '#EDCA77', difficulty: 2, trophy: 'Eight Seconds', newsItems: 5,
    tagline: 'Ride the rally',
    description: 'A powerful uptrend with violent shakeouts. Stay exposed without getting thrown off.',
    tip: 'Stay invested for most of the session. Wide stops survive shakeouts; tight ones get thrown off.',
    scenario: {
      id: 'bull',
      baseline: { move: 0.13, vol: 1.1, volume: 1.3 },
      beats: [
        { at: 0.2, jitter: 0.05, target: { kind: 'market' }, move: -0.035, span: 0.015, vol: 2, spread: 1.5, volume: 2.5, then: { move: 0.03, span: 0.04 }, type: 'crash',
          headline: { title: 'Leveraged positions liquidated across exchanges', body: 'A wave of forced selling hit {syms}. Funding rates had been high for days.', kind: 'exchange' } },
        { at: 0.48, jitter: 0.05, target: { kind: 'market' }, move: -0.04, span: 0.015, vol: 2.2, spread: 1.6, volume: 2.8, then: { move: 0.035, span: 0.04 }, type: 'crash' },
        { at: 0.74, jitter: 0.05, target: { kind: 'market' }, move: -0.03, span: 0.012, vol: 2, spread: 1.5, volume: 2.5, then: { move: 0.03, span: 0.04 }, type: 'crash',
          headline: { title: 'Profit-taking reported after record inflows', body: 'Some funds trimmed positions in {syms} after a strong week.', kind: 'macro' } },
      ],
    },
    checks: [{ kind: 'minReturn', value: 0.04 }, { kind: 'minExposure', value: 0.5 }],
  },
  {
    id: 'whale', name: 'The Whale', color: '#B5BEB9', difficulty: 3, trophy: 'Deep Water', newsItems: 4,
    tagline: 'Trade in thin water',
    description: 'One wallet moves the whole market. Liquidity vanishes, spreads widen and slippage bites.',
    tip: 'Use limit orders, trade fewer and smaller, and stay away from the coins the whale is pushing around.',
    scenario: {
      id: 'whale',
      baseline: { move: 0, spread: 2.6, depth: 0.3, volume: 0.7 },
      beats: [
        { at: 0.18, jitter: 0.05, target: { kind: 'pick', tiers: [2, 3], count: 1, exclude: TOP }, move: 0.14, span: 0.03, vol: 2, volume: 6, spread: 1.8, then: { move: -0.15, span: 0.05, vol: 1.8, spread: 2, depth: 0.5 }, type: 'false_breakout',
          headline: { title: 'A single wallet is buying {sym} in size', body: 'Trackers see one address accumulating {sym} across several exchanges.', kind: 'onchain' } },
        { at: 0.45, jitter: 0.05, target: { kind: 'market' }, move: -0.03, span: 0.01, vol: 2.4, spread: 2, depth: 0.4, volume: 3, then: { move: 0.025, span: 0.05 }, type: 'liquidity_crisis',
          headline: { title: 'Large sell order sweeps the order books', body: 'A block sale of {syms} filled through several price levels at once.', kind: 'liquidity' } },
        { at: 0.7, jitter: 0.05, target: { kind: 'pick', tiers: [2, 3], count: 1, exclude: TOP }, move: -0.12, span: 0.02, vol: 2, volume: 5, spread: 2, depth: 0.4, then: { move: 0.1, span: 0.06 }, type: 'crash',
          headline: { title: 'Whale wallet moves {sym} to an exchange', body: 'The address that has been active all session just sent a large amount of {sym} to an exchange.', kind: 'onchain' } },
      ],
    },
    checks: [{ kind: 'minReturn', value: 0.005 }, { kind: 'maxCost', value: 0.008 }, { kind: 'minTrades', value: 2 }],
  },
  {
    id: 'phantom', name: 'The Phantom', color: '#BD8AFF', difficulty: 3, trophy: 'Ghost Hunter', newsItems: 4,
    tagline: 'Spot the fake breakout',
    description: 'Price punches through resistance, then vanishes. Tell real moves from traps.',
    tip: 'Wait for a breakout to hold for a few candles before buying, and cut it fast if it slips back under.',
    scenario: {
      id: 'phantom',
      baseline: { move: 0, vol: 0.9 },
      beats: [
        { at: 0.12, jitter: 0.04, target: { kind: 'pick', tiers: [2, 3], count: 1, exclude: TOP }, move: 0.07, span: 0.012, vol: 1.4, volume: 4, then: { move: -0.09, span: 0.035, vol: 1.4, volume: 2 }, type: 'false_breakout',
          headline: { title: '{sym} breaks above its recent range', body: 'Traders are watching whether {sym} can hold above the level it has failed at twice this week.', kind: 'onchain' } },
        { at: 0.32, jitter: 0.04, target: { kind: 'pick', tiers: [1, 2], count: 1, exclude: TOP }, move: 0.06, span: 0.012, vol: 1.4, volume: 4, then: { move: -0.08, span: 0.035, vol: 1.4, volume: 2 }, type: 'false_breakout',
          headline: { title: 'Breakout alert: {sym} at a new session high', body: 'Volume in {sym} is running well above average.', kind: 'onchain' } },
        { at: 0.52, jitter: 0.04, target: { kind: 'pick', tiers: [2, 3], count: 1, exclude: TOP }, move: 0.06, span: 0.02, vol: 1.2, volume: 3, then: { move: 0.05, span: 0.08, vol: 1.1, volume: 2 }, type: 'rally',
          headline: { title: '{sym} pushes through resistance', body: 'Buyers absorbed several large sell orders in {sym}.', kind: 'onchain' } },
        { at: 0.7, jitter: 0.04, target: { kind: 'pick', tiers: [2, 3, 4], count: 2, exclude: TOP }, move: 0.08, span: 0.012, vol: 1.5, volume: 4, then: { move: -0.1, span: 0.035, vol: 1.5, volume: 2 }, type: 'false_breakout',
          headline: { title: '{syms} spike on social media buzz', body: 'Mentions of {syms} jumped in the last hour.', kind: 'onchain' } },
      ],
    },
    checks: [{ kind: 'minReturn', value: 0.01 }, { kind: 'maxDrawdown', value: 0.04 }, { kind: 'minTrades', value: 3 }],
  },
  {
    id: 'mirage', name: 'The Mirage', color: '#7FD8C9', difficulty: 4, trophy: 'Clear Sight', newsItems: 10,
    tagline: 'Signals disagree',
    description: 'Momentum says up, volume says down and the news says both. Weigh the evidence and decide anyway.',
    tip: 'Headlines here contradict each other. Trade what price actually does after the news, not the news itself.',
    scenario: {
      id: 'mirage',
      baseline: { move: 0.01, vol: 1.3, volume: 0.8 },
      beats: [
        { at: 0.15, jitter: 0.04, target: { kind: 'market' }, move: -0.03, span: 0.06, vol: 1.2, type: 'economic_announcement',
          headline: { title: 'Analysts call the top of the cycle', body: 'A widely followed research desk says {syms} momentum is about to turn.', kind: 'macro' } },
        { at: 0.3, jitter: 0.04, target: { kind: 'market' }, move: 0.045, span: 0.08, vol: 1.1, volume: 0.6, type: 'rally',
          headline: { title: 'Exchange volumes fall to a three-month low', body: 'Traders are sitting on their hands across {syms} pairs.', kind: 'exchange' } },
        { at: 0.45, jitter: 0.04, target: { kind: 'pick', tiers: [1, 2], count: 3, exclude: TOP }, move: -0.06, span: 0.05, vol: 1.3, volume: 1.5, type: 'exchange_development',
          headline: { title: 'Developers announce a major upgrade for {sym}', body: 'The release date has been confirmed for later this month.', kind: 'protocol' } },
        { at: 0.62, jitter: 0.04, target: { kind: 'market' }, move: 0.03, span: 0.06, vol: 1.2, type: 'rally',
          headline: { title: 'Regulator opens a review of trading platforms', body: 'Officials say the review covers how {syms} are listed and marketed.', kind: 'regulation' } },
        { at: 0.8, jitter: 0.04, target: { kind: 'pick', tiers: [2, 3], count: 2, exclude: TOP }, move: 0.07, span: 0.06, vol: 1.3, volume: 2, type: 'rally',
          headline: { title: 'Large holders reduce exposure to {syms}', body: 'On-chain data shows coins leaving long-term wallets.', kind: 'onchain' } },
      ],
    },
    checks: [{ kind: 'minReturn', value: 0.015 }, { kind: 'minTrades', value: 3 }],
  },
  {
    id: 'hydra', name: 'The Hydra', color: '#5ED3A0', difficulty: 4, trophy: 'Cut Three', newsItems: 4,
    tagline: 'Three crises at once',
    description: 'Three assets break at the same time. Triage your portfolio before the damage spreads.',
    tip: 'Hold several coins, each with a stop. When three break together, cut the losers first and keep what still works.',
    scenario: {
      id: 'hydra',
      baseline: { move: 0.04, vol: 1 },
      beats: [
        { at: 0.45, jitter: 0.07, target: [{ kind: 'symbol', symbol: 'ETH' }, { kind: 'pick', tiers: [1, 2], count: 2, exclude: TOP }], move: -0.15, span: 0.04, vol: 2.2, volume: 4, spread: 1.8, depth: 0.5, then: { move: -0.05, span: 0.08, vol: 1.5 }, type: 'crash',
          headline: { title: 'Three projects report problems within minutes: {syms}', body: 'An exploit, a delayed withdrawal and a failed upgrade are all being reported at once.', kind: 'protocol' } },
        { at: 0, after: 0.015, target: { kind: 'market' }, move: -0.035, span: 0.04, vol: 1.6, volume: 2, then: { move: 0.03, span: 0.1 }, type: 'crash' },
      ],
    },
    checks: [{ kind: 'minExposure', value: 0.4 }, { kind: 'maxDrawdown', value: 0.06 }, { kind: 'minReturn', value: 0 }, { kind: 'minTrades', value: 2 }],
  },
  {
    id: 'swan', name: 'The Black Swan', color: '#E6F0E8', difficulty: 5, trophy: 'Still Standing', newsItems: 3,
    tagline: 'Nobody saw it coming',
    description: 'Calm for minutes, then a vertical drop with no warning. Survive the shock.',
    tip: 'The calm tempts you into big positions. Stay invested, but always with a stop, and never all in on one coin.',
    scenario: {
      id: 'swan',
      baseline: { move: 0.05, vol: 0.6, volume: 0.8 },
      beats: [
        { at: 0.58, jitter: 0.14, target: { kind: 'market' }, move: -0.22, span: 0.006, vol: 4, spread: 4, depth: 0.15, volume: 8, then: { move: 0.06, span: 0.1, vol: 2, spread: 1.8, depth: 0.5, volume: 3 }, type: 'crash' },
      ],
    },
    checks: [{ kind: 'minExposure', value: 0.35 }, { kind: 'maxDrawdown', value: 0.08 }, { kind: 'minReturn', value: -0.02 }],
  },
  {
    id: 'kevin', name: 'Kevin', color: '#9AA59F', difficulty: 3, trophy: 'Sorry, Kevin', newsItems: 7,
    tagline: 'Beat the benchmark',
    description: 'Kevin bought on day one and never sold. He will not stop talking about it. Beat his returns.',
    tip: 'Kevin holds BTC and ETH all session. To beat him you have to do better than simply holding the market.',
    scenario: {
      id: 'kevin',
      baseline: { move: 0.04, vol: 1.1 },
      beats: [
        { at: 0.35, jitter: 0.08, target: { kind: 'market' }, move: -0.06, span: 0.05, vol: 1.6, volume: 2, then: { move: 0.05, span: 0.12 }, type: 'crash',
          headline: { title: 'Risk desks report heavy selling in {syms}', body: 'Several funds are said to be cutting exposure before the weekend.', kind: 'markets' } },
        { at: 0.75, jitter: 0.06, target: { kind: 'pick', tiers: [2, 3], count: 2, exclude: TOP }, move: 0.1, span: 0.06, vol: 1.3, volume: 3, type: 'rally',
          headline: { title: 'Developer activity jumps for {syms}', body: 'Code commits to both projects doubled this week.', kind: 'protocol' } },
      ],
    },
    checks: [{ kind: 'beatRival', rival: 'Kevin' }],
    rival: { name: 'Kevin', strategy: KEVIN_STRATEGY },
  },
];

export const bossById = (id: string): BossDef | undefined => BOSSES.find((b) => b.id === id);

/** Boss Battles use the normal match lengths (Standard or Blitz) on the practice market, with the boss's own news level and no random Market Events or big moves. */
export function bossMatchConfig(boss: BossDef, preset: MatchLengthPreset): MatchConfig {
  const base = matchConfigFor(preset);
  return { ...base, market: { ...base.market, expectedEvents: boss.newsItems, majorEvents: 0, bigMoves: 0 } };
}

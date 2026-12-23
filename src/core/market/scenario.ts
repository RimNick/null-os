import type { HeadlineKind, MarketEventType } from './types';
import type { LiquidityTier } from './assets';

/**
 * Scripted market scenarios (Boss Battles). A scenario layers deterministic effects on the synthetic
 * simulator. Its schedule is private state of the session: the client only sees the prices it produces and
 * any headline once that headline's tick is revealed. All headlines are fictional and labelled as such.
 */
export type ScenarioShape = {
  /** Total move over the span, as a fraction (-0.1 = a 10% drop). Applied as drift, on top of normal noise. */
  move: number;
  /** Duration as a fraction of the live session (0.05 = 5% of the session). */
  span: number;
  vol?: number;
  spread?: number;
  depth?: number;
  volume?: number;
};

export type ScenarioTarget =
  | { kind: 'market' }
  | { kind: 'symbol'; symbol: string }
  /** `count` different coins picked (seeded) from these liquidity tiers. */
  | { kind: 'pick'; tiers: LiquidityTier[]; count: number; exclude?: string[] };

export type ScenarioBeat = ScenarioShape & {
  /** When it starts, as a fraction of the live session. */
  at: number;
  /** Random shift of `at`, ± this fraction, so a boss is never memorised to the second. */
  jitter?: number;
  /** Instead of `at`: start this long (fraction of the session) after the previous beat actually started. */
  after?: number;
  /** One target, or several hit at the same moment. */
  target: ScenarioTarget | ScenarioTarget[];
  /** What follows straight after (same coins). */
  then?: ScenarioShape;
  /** Optional fictional headline published when the beat starts ({sym} / {syms} are filled in). */
  headline?: { title: string; body: string; kind?: HeadlineKind;
    /** Big news: a banner, and the coin stays marked until the beat (and what follows) is over. `recap` is then published, measured from revealed prices ({move}, {high} and {low} since the start). */
    recap?: { title: string; body: string } };
  /** How the post-match review labels it. */
  type?: MarketEventType;
};

export type MarketScenario = {
  id: string;
  /** Session-long backdrop for the whole market (span is ignored: it lasts the full session). */
  baseline?: Omit<ScenarioShape, 'span'>;
  beats: ScenarioBeat[];
};

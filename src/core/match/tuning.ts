import type { MatchConfig, TradeRules } from '../config';
import type { TwistId } from './twists';

/**
 * MATCH TUNING (0.3.54): what the admin panel can change about new online matches in Casual, Last Trader Standing and
 * Winner Takes All. Pure, so the server applies it once, before a match starts: everyone in a match plays by the same
 * numbers, and a running match keeps the ones it started with. Ranked never uses any of it, so LP always means the same.
 */
export const TUNED_MODES = ['casual', 'standing', 'winner'] as const;
export type TunedMode = (typeof TUNED_MODES)[number];
export const isTunedMode = (m: unknown): m is TunedMode => (TUNED_MODES as readonly unknown[]).includes(m);

/** `min` to `max`, in steps of 1. The percentages are of the game's own value, so 100 changes nothing. */
type Row = { name: string; unit: string; normal: number; min: number; max: number; /** Only this mode has it, or every mode but this one. */ only?: TunedMode; not?: TunedMode };
export type TuneKey = 'volatility' | 'bigMoves' | 'news' | 'fees' | 'bounty' | 'firstSeconds' | 'everySeconds';
export const TUNING: Record<TuneKey, Row> = {
  volatility: { name: 'Price swings', unit: '%', normal: 100, min: 25, max: 300 },
  bigMoves: { name: 'Explosions, crashes and rumours', unit: '%', normal: 100, min: 0, max: 300 },
  news: { name: 'News and market events', unit: '%', normal: 100, min: 0, max: 400 },
  fees: { name: 'Trading fees', unit: '%', normal: 100, min: 0, max: 500 },
  bounty: { name: 'Bounty money', unit: '%', normal: 100, min: 0, max: 500, not: 'winner' },
  firstSeconds: { name: 'First knockout after', unit: 'seconds', normal: 120, min: 30, max: 600, only: 'standing' },
  everySeconds: { name: 'Then one knockout every', unit: 'seconds', normal: 60, min: 15, max: 300, only: 'standing' },
};
export type Tuning = Partial<Record<TuneKey, number>>;
export const tuneKeysFor = (mode: TunedMode): TuneKey[] =>
  (Object.keys(TUNING) as TuneKey[]).filter((k) => (TUNING[k].only ?? mode) === mode && TUNING[k].not !== mode);

/** Everything that shapes one online match besides its format and length. */
export type MatchTuning = {
  numbers?: Tuning;
  /** Casual: play this scenario, or none (null). Undefined = the seed draws one. */
  twist?: TwistId | null;
  twistsOff?: TwistId[];
  noShorts?: boolean;
  noBoosts?: boolean;
  noBounty?: boolean;
};

/** The match's config with the panel's numbers in it. `seats` traders are knocked out one by one until one is left. */
export function tuneConfig(c: MatchConfig, t: MatchTuning, seats = 8): MatchConfig {
  const n = t.numbers ?? {}, share = (k: TuneKey) => (n[k] ?? 100) / 100;
  let { matchSeconds, knockout } = c;
  if (knockout && (n.firstSeconds !== undefined || n.everySeconds !== undefined)) {
    knockout = { ...knockout, firstSeconds: n.firstSeconds ?? knockout.firstSeconds, everySeconds: n.everySeconds ?? knockout.everySeconds };
    matchSeconds = knockout.firstSeconds + knockout.everySeconds * (seats - 2);
  }
  // A longer or shorter match keeps the same amount of news and big moves per minute.
  const longer = matchSeconds / c.matchSeconds, m = c.market;
  const count = (x: number | undefined, k: TuneKey) => (x === undefined ? undefined : Math.round(x * share(k) * longer));
  const bounty = c.bounty && !t.noBounty && share('bounty') > 0 ? { ...c.bounty, worth: c.bounty.worth.map((w) => w * share('bounty')) as typeof c.bounty.worth,
    ...(c.bounty.challenge ? { challenge: { ...c.bounty.challenge, worth: c.bounty.challenge.worth * share('bounty') } } : {}), ...(c.bounty.rival ? { rival: { ...c.bounty.rival, worth: c.bounty.rival.worth * share('bounty') } } : {}) } : undefined;
  return {
    ...c, matchSeconds, knockout, bounty,
    market: {
      ...m, sessionSeconds: matchSeconds === c.matchSeconds ? m.sessionSeconds : matchSeconds * c.acceleration, intradayVolBoost: m.intradayVolBoost * share('volatility'),
      expectedEvents: count(m.expectedEvents, 'news')!, majorEvents: count(m.majorEvents, 'news'), bigMoves: count(m.bigMoves, 'bigMoves'),
    },
    execution: { ...c.execution, takerFeeRate: c.execution.takerFeeRate * share('fees'), makerFeeRate: c.execution.makerFeeRate * share('fees') },
  };
}

/** Shorts and boosts can be switched off, never added: every seat in the match gets the same rules. */
export const tuneRules = (r: TradeRules, t: MatchTuning): TradeRules => ({ ...r, ...(t.noShorts ? { short: false } : {}), ...(t.noBoosts ? { boosts: [], boostShare: 0 } : {}) });

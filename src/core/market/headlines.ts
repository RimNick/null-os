import type { Rng } from '../rng';
import type { HeadlineKind, MarketEventType } from './types';
import type { StoryKind } from './moves';

/**
 * FICTIONAL headline templates for simulated practice sessions only.
 * Wording is deliberately neutral: no bullish/bearish framing words, no colour
 * coding. Several templates are shared across event types and some headlines
 * have no market effect at all, so players must interpret rather than pattern-match.
 */
const SHARED = [
  'Large {S} transfers observed between exchange wallets',
  'Derivatives open interest in {S} shifts during the session',
  '{S} development team publishes technical update',
  'Exchange order books for {S} show changing depth',
  'Analysts discuss positioning across {SEC} assets',
];

/** Big moves write their own headlines (moves.ts). */
export type WireType = Exclude<MarketEventType, StoryKind>;
const BY_TYPE: Record<WireType, string[]> = {
  crash: [
    'Heavy order flow reported across major spot exchanges',
    'Large liquidations recorded on derivatives venues',
    'Market makers report rapid repricing across majors',
  ],
  rally: [
    'Spot volumes rise sharply across major pairs',
    'Large buy-side block trades reported on major venues',
    'Fund flow data released for digital asset products',
  ],
  false_breakout: ['{S} trades through recent range during thin liquidity', 'Unusual {S} activity flagged by on-chain monitors', ...SHARED],
  liquidity_crisis: [
    'Withdrawals temporarily delayed on a mid-size exchange',
    'Market makers widen quotes across {SEC} tokens',
    'Stablecoin liquidity on several venues reported lower',
  ],
  recovery: ['Order book depth returns on major venues', 'Funding rates normalise after volatile period', 'Volumes moderate across majors'],
  economic_announcement: [
    'Central bank releases interest rate statement',
    'Inflation data published ahead of schedule',
    'Employment figures released',
    'Treasury yields move after economic data release',
  ],
  exchange_development: [
    'Major exchange announces changes to {S} trading pairs',
    'Exchange publishes listing review covering {SEC} tokens',
    'Custody provider announces support decision for {S}',
  ],
  volume_surge: ['Trading volume in {S} rises well above recent average', 'Large wallet cluster activity detected for {S}', ...SHARED],
  noise: [
    ...SHARED,
    'Governance proposal opened for {S} community vote',
    'Regulatory consultation paper references {SEC} sector',
    '{S} foundation schedules community call',
  ],
};

const BODY: Record<HeadlineKind, string> = {
  macro: 'A scheduled macroeconomic release has been published. Market participants are assessing the figures.',
  exchange: 'An exchange has published an operational notice. Details and timelines were provided in the original notice.',
  onchain: 'On-chain monitoring services reported the activity. The purpose of the transactions has not been confirmed.',
  protocol: 'The project published technical documentation describing the change. No timeline for further updates was given.',
  regulation: 'A regulatory body published material that references the sector. The material is open for public comment.',
  liquidity: 'Several venues reported changing liquidity conditions. Operators said they are monitoring the situation.',
  listing: 'An exchange published a review of supported trading pairs. Affected users were notified directly.',
  markets: 'Trading desks reported the activity across several venues. Conditions remain under observation.',
};

export function headlineFor(type: WireType, kind: HeadlineKind, symbols: string[], sector: string, r: Rng) {
  const tpl = r.pick(BY_TYPE[type]);
  const title = tpl.replaceAll('{S}', symbols[0] ?? 'BTC').replaceAll('{SEC}', sector);
  const body = `${BODY[kind]} This is a fictional headline generated for a simulated practice session; it is not real news.`;
  return { title, body };
}

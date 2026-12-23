import type { LocalMatch } from '../../core/match/match';
import type { SeasonBank } from '../../core/net/protocol';
import type { SeenTrade } from '../../core/match/rivalTrades';
import type { RemoteMatch } from './RemoteMatch';

/**
 * Everything the match screen, order entry, recap and review read from a match.
 * LocalMatch has it; RemoteMatch must too (checked at compile time below).
 */
export type MatchView = Pick<LocalMatch,
  'setup' | 'market' | 'competitors' | 'player' | 'phase' | 'prepRemainingMs' | 'liveRemainingMs' | 'inFinalPhase' | 'config' | 'teamName' |
  'introRemainingMs' | 'mode' | 'twist' | 'rules' | 'trailing' | 'update' | 'skipPrep' | 'submitOrder' | 'cancelOrder' | 'settle' | 'onTick' | 'onHeadlines' | 'liveElapsedMs' | 'prepElapsedMs' | 'actions' | 'result' | 'outs' | 'isOut' | 'sittingOut' | 'nextOutMs' | 'bounty' | 'pot' | 'emote' | 'emotesOn' | 'emoteWaitMs' | 'onEmote'> & { /** Online: the others' trades as the server releases them. */ seenTrades?: SeenTrade[] };

// Compile-time guarantee that RemoteMatch can stand in for LocalMatch on every screen.
export const asView = (m: RemoteMatch): MatchView => m;

/** Overwrite the local profile's Seasonal Bank with the server's (authoritative) value. */
export function withServerBank<P extends object>(profile: P, bank: SeasonBank): P {
  const cur = (profile as { season?: Record<string, unknown> }).season ?? {};
  return { ...profile, season: { ...cur, id: bank.seasonId, bank: bank.net } };
}
